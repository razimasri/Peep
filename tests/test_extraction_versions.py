"""Provenance persistence, legacy migration and dependency planning."""
from contextlib import closing
from dataclasses import replace
from pathlib import Path
import sqlite3
import sys
from tempfile import TemporaryDirectory
import unittest

import pymupdf

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "benchmark"))
from import_cambridge_mcq import Importer, extract_mcq
from import_cambridge_written import import_written
from importers.extraction_versions import (
    COMPONENTS, Component, applicable, assess, ensure_provenance_schema,
    required_components, run_provenance, snapshot,
)
from importers.maintenance import inspect_run

SCHEMA = (ROOT / "schema/question_bank.sql").read_text(encoding="utf-8")


class VersionTests(unittest.TestCase):
    def test_pipeline_snapshots_and_selective_invalidation(self):
        saved = snapshot("mcq")
        self.assertEqual(required_components(saved, "mcq"), ())
        registry = dict(COMPONENTS)
        registry["mcq_notation"] = replace(registry["mcq_notation"], version=COMPONENTS["mcq_notation"].version + 2)
        self.assertEqual(required_components(saved, "mcq", registry), ("mcq_notation", "mcq_typography"))
        self.assertEqual(assess(saved, "mcq", registry)["mcq_notation"]["revisions_behind"], 2)
        registry = dict(COMPONENTS)
        registry["mcq_layout"] = replace(registry["mcq_layout"], version=COMPONENTS["mcq_layout"].version + 1)
        self.assertEqual(set(required_components(saved, "mcq", registry)),
                         {"mcq_layout", "mcq_notation", "mcq_artwork", "mcq_typography"})
        self.assertEqual(required_components(snapshot("written"), "written", registry), ())

    def test_capture_changes_do_not_invalidate_semantics(self):
        registry = dict(COMPONENTS)
        registry["figure_capture"] = Component(COMPONENTS["figure_capture"].version + 1)
        self.assertEqual(set(required_components(snapshot("mcq"), "mcq", registry)),
                         {"figure_capture", "mcq_artwork"})
        registry["glyphs"] = Component(2)
        states = assess(snapshot("written"), "written", registry)
        self.assertTrue(states["written_artwork"]["stale"])
        self.assertFalse(states["metadata"]["stale"])

    def test_unknown_partial_future_and_dependency_changes(self):
        self.assertTrue(all(x["unknown"] and x["revisions_behind"] is None
                            for x in assess({}, "mcq").values()))
        saved = snapshot("mcq")
        del saved["glyphs"]
        self.assertTrue(assess(saved, "mcq")["mcq_artwork"]["stale"])
        saved = snapshot("mcq")
        saved["metadata"]["version"] = 99
        self.assertTrue(assess(saved, "mcq")["metadata"]["incompatible"])
        registry = dict(COMPONENTS)
        registry["mcq_notation"] = Component(dependencies=("mcq_layout",))
        self.assertEqual(required_components(snapshot("mcq"), "mcq", registry), ("mcq_notation", "mcq_typography"))
        registry["metadata"] = Component(dependencies=("classification",))
        with self.assertRaises(ValueError):
            applicable("mcq", registry)

    def test_legacy_migration_is_additive_idempotent_and_transactional(self):
        legacy = SCHEMA.replace("    components_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(components_json)),\n", "")
        with closing(sqlite3.connect(":memory:")) as conn:
            conn.executescript(legacy)
            conn.execute("INSERT INTO local_file VALUES (1, ?, 'source.pdf', 'application/pdf', 1)", ("a" * 64,))
            conn.execute("INSERT INTO document (id,file_id,kind,original_filename) VALUES (1,1,'question_paper','source.pdf')")
            conn.execute("""INSERT INTO extraction_run
                (id,document_id,importer_name,importer_version,profile_key,profile_version,state)
                VALUES (1,1,'old','10','old','10','succeeded')""")
            conn.commit()
            self.assertEqual(run_provenance(conn, 1), {})
            before = conn.iterdump()
            before = list(before)
            conn.execute("BEGIN")
            ensure_provenance_schema(conn)
            ensure_provenance_schema(conn)
            self.assertEqual(run_provenance(conn, 1), {})
            self.assertTrue(inspect_run(conn, 1, "mcq").components)
            conn.rollback()
            self.assertEqual(list(conn.iterdump()), before)
            ensure_provenance_schema(conn)
            self.assertEqual(run_provenance(conn, 1), {})
            with self.assertRaises(sqlite3.IntegrityError):
                conn.execute("UPDATE extraction_run SET components_json='invalid'")

    def test_registered_runs_persist_applicable_components_and_roundtrip(self):
        with TemporaryDirectory() as folder, closing(sqlite3.connect(":memory:")) as conn:
            conn.executescript(SCHEMA)
            root = Path(folder)
            store = Importer(conn, root / "repository")
            paper = store.insert("paper", exam_year=2025, series_code="m")
            metadata = {"syllabus": ["0654"], "session": "m", "year": "25", "type": "qp", "paper": "1", "timezone": "2"}
            for kind, pipeline in (("question_paper", "mcq"), ("mark_scheme", "mark_scheme")):
                source = root / f"{kind}.pdf"
                source.write_bytes(kind.encode())
                _, run = store.register(source, kind, paper, {**metadata, "type": "ms" if pipeline == "mark_scheme" else "qp"},
                                        [{"printed_label": None, "width": 595, "height": 842, "rotation": 0, "lines": {}}])
                store.finish(run)
                self.assertEqual(run_provenance(conn, run), snapshot(pipeline))
            conn.commit()
            with closing(sqlite3.connect(root / "copy.sqlite")) as copy:
                conn.backup(copy)
                self.assertEqual(copy.execute("SELECT components_json FROM extraction_run").fetchall(),
                                 conn.execute("SELECT components_json FROM extraction_run").fetchall())

    def test_real_written_import_records_revision_provenance(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            source = root / "0654_m25_qp_32.pdf"
            with pymupdf.open() as pdf:
                page = pdf.new_page()
                page.insert_text((50, 70), "Cambridge IGCSE\n0654/32\nPaper 3 Theory (Core)\nFebruary/March 2025\nQuestion Paper\nThe total mark for this paper is 1.")
                page = pdf.new_page()
                page.insert_text((50, 70), "1 State a reason. [1]")
                pdf.save(source)
            database = root / "bank.sqlite"
            import_written(source, database, root / "repository", (2025, 2027))
            with closing(sqlite3.connect(database)) as conn:
                run = conn.execute("SELECT extraction_run_id FROM question_revision").fetchone()[0]
                self.assertEqual(run_provenance(conn, run), snapshot("written"))
                self.assertEqual(inspect_run(conn, run, "written").components, ())
                self.assertEqual(conn.execute("PRAGMA foreign_key_check").fetchall(), [])

    def test_written_calculator_and_investigation_cover_headings(self):
        headings = ((1, "Non-calculator", "Core"), (2, "Non-calculator", "Extended"),
                    (3, "Calculator", "Core"), (4, "Calculator", "Extended"),
                    (5, "Investigation", "Core"), (6, "Investigation and Modelling", "Extended"))
        with TemporaryDirectory() as folder:
            root = Path(folder)
            for number, heading, tier in headings:
                with self.subTest(heading=heading, tier=tier):
                    source = root / f"0607_m25_qp_{number}2.pdf"
                    with pymupdf.open() as pdf:
                        page = pdf.new_page()
                        page.insert_text((50, 70), f"Cambridge IGCSE\n0607/{number}2\nPaper {number} {heading} ({tier})\nFebruary/March 2025\nQuestion Paper\nThe total mark for this paper is 1.")
                        page = pdf.new_page()
                        page.insert_text((50, 70), "1 State a reason. [1]")
                        pdf.save(source)
                    database = root / f"{number}.sqlite"
                    import_written(source, database, root / f"repository-{number}", (2025, 2025))
                    with closing(sqlite3.connect(database)) as conn:
                        self.assertEqual(conn.execute("SELECT tier FROM paper_entry").fetchone()[0], tier.lower())
                        self.assertEqual(conn.execute("SELECT COUNT(*) FROM question").fetchone()[0], 1)

    def test_real_mcq_import_links_blocks_to_provenance(self):
        with TemporaryDirectory() as folder, closing(sqlite3.connect(":memory:")) as conn:
            root = Path(folder)
            source = root / "0654_m25_qp_12.pdf"
            with pymupdf.open() as pdf:
                page = pdf.new_page()
                page.insert_text((50, 70), "Cambridge IGCSE\n0654/12\nPaper 1 Multiple Choice (Core)\nFebruary/March 2025\nQuestion Paper\nThe total mark for this paper is 1.")
                page = pdf.new_page()
                page.insert_text((49, 70), "1", fontname="hebo")
                page.insert_text((65, 70), "Which answer is correct?")
                for i, choice in enumerate("ABCD"):
                    page.insert_text((65, 100 + 30 * i), choice, fontname="hebo")
                    page.insert_text((90, 100 + 30 * i), f"Answer {choice}")
                pdf.save(source)
            conn.executescript(SCHEMA)
            self.assertEqual(extract_mcq(conn, source, root / "repository", (2025, 2027)), (1, 4))
            runs = conn.execute("""SELECT DISTINCT r.extraction_run_id FROM content_block b
                JOIN question_part p ON p.id=b.part_id
                JOIN question_revision r ON r.id=p.revision_id""").fetchall()
            self.assertEqual(len(runs), 1)
            self.assertEqual(run_provenance(conn, runs[0][0]), snapshot("mcq"))


if __name__ == "__main__":
    unittest.main()
