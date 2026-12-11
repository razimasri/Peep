"""Smoke checks for the import and deployment entry points."""
from pathlib import Path
import sqlite3
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "benchmark"))
from import_cambridge_mcq import Importer, extract_mcq, extract_pair
from import_peep_folder import import_folder
from importers.routing import identify


class BaselineTests(unittest.TestCase):
    def test_published_schema_matches_canonical_schema(self):
        canonical = (ROOT / "schema/question_bank.sql").read_text(encoding="utf-8")
        served = (ROOT / "webui/question_bank.sql").read_text(encoding="utf-8")
        self.assertEqual(served, canonical)
        with sqlite3.connect(":memory:") as db:
            db.executescript(served)
            self.assertEqual(db.execute("PRAGMA integrity_check").fetchall(), [("ok",)])
            self.assertEqual(db.execute("PRAGMA foreign_key_check").fetchall(), [])

    def test_mcq_profiles_and_folder_entry_points(self):
        cover = ("Cambridge IGCSE\n0654/12\nPaper 1 Multiple Choice (Core)\n"
                 "February/March 2025\nAnswer on the question paper.\nThe total mark for this paper is 40.")
        profile = identify("0654_m25_qp_12.pdf", cover)
        self.assertEqual(profile.extractor, "mcq")
        self.assertTrue(all(callable(entry) for entry in (extract_mcq, extract_pair, import_folder)))
        with sqlite3.connect(":memory:") as db:
            db.executescript((ROOT / "schema/question_bank.sql").read_text(encoding="utf-8"))
            store = Importer(db, ROOT)
            metadata = {"syllabus": ["0654"], "session": "m", "year": "25", "paper": "1", "timezone": "2"}
            _, maximum = store.paper(metadata, cover, profile.edition)
            store.paper({**metadata, "paper": "2"}, cover.replace("(Core)", "(Extended)"), profile.edition)
            self.assertEqual(maximum, 40)
            self.assertEqual(db.execute("SELECT tier FROM paper_entry ORDER BY paper_id").fetchall(),
                             [("core",), ("extended",)])
            for table in ("syllabus", "syllabus_edition", "assessment_format"):
                self.assertEqual(db.execute(f"SELECT count(*) FROM {table}").fetchone()[0], 1)


if __name__ == "__main__":
    unittest.main()
