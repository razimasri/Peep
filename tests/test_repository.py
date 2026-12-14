"""Check repository publication and intake cleanup using temporary files."""
from pathlib import Path
from contextlib import closing
import sqlite3
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "benchmark"))
from local_store import LocalStore, finish_sources
from import_cambridge_mcq import import_mcq

SCHEMA = Path(__file__).resolve().parents[1] / "schema/question_bank.sql"
METADATA = {"syllabus": ["0654"], "session": "m", "year": "26", "type": "qp",
            "paper": "1", "timezone": "2"}


class RepositoryTests(unittest.TestCase):
    def test_canonical_name_versions_and_duplicate_repair(self):
        with TemporaryDirectory() as folder, closing(sqlite3.connect(":memory:")) as conn:
            conn.executescript(SCHEMA.read_text(encoding="utf-8"))
            library = Path(folder)
            store = LocalStore(conn, library)
            first = store.source_file(METADATA, b"first")
            second = store.source_file(METADATA, b"second")
            paths = conn.execute("SELECT relative_path FROM local_file ORDER BY id").fetchall()
            self.assertEqual(paths, [("Cambridge/IGCSE/0654/2026/0654_m26_qp_12.pdf",),
                                     ("Cambridge/IGCSE/0654/2026/0654_m26_qp_12-2.pdf",)])
            self.assertNotEqual(first, second)
            (library / paths[0][0]).unlink()
            self.assertEqual(store.source_file(METADATA, b"first"), first)
            self.assertEqual((library / paths[0][0]).read_bytes(), b"first")

    def test_archive_preserved_and_managed_intake_cleaned_after_database_publish(self):
        with TemporaryDirectory() as folder:
            bank = Path(folder)
            intake = bank / "input.pdf"
            intake.write_bytes(b"synthetic source")
            database, library = bank / "bank.sqlite", bank / "repository"

            def extract(conn, source, target, edition, **kwargs):
                self.assertTrue(intake.exists())
                self.assertFalse(database.exists())
                LocalStore(conn, target).source_file(METADATA, source.read_bytes())
                return 1, 4

            with patch("import_cambridge_mcq.extract_mcq", side_effect=extract):
                import_mcq(intake, database, library, (2025, 2027))
            self.assertEqual(intake.read_bytes(), b"synthetic source")
            self.assertTrue(database.is_file())
            managed = bank / "import"
            managed.mkdir()
            staged = managed / "archive" / "2026" / intake.name
            staged.parent.mkdir(parents=True)
            retained = managed / "archive" / "notes.txt"
            retained.write_text("Keep this file", encoding="utf-8")
            staged.write_bytes(intake.read_bytes())
            finish_sources(database, library, [staged, intake], intake=managed)
            self.assertFalse(staged.exists())
            self.assertFalse(staged.parent.exists())
            self.assertTrue(retained.exists())
            retained.unlink()
            staged.parent.mkdir()
            staged.write_bytes(intake.read_bytes())
            finish_sources(database, library, [staged], intake=managed)
            self.assertFalse((managed / "archive").exists())
            self.assertTrue(managed.is_dir())
            self.assertTrue(intake.exists())
            saved = next(library.rglob("*.pdf"))
            finish_sources(database, library, [saved])
            self.assertTrue(saved.exists())

    def test_failed_database_publish_keeps_intake(self):
        with TemporaryDirectory() as folder:
            bank = Path(folder)
            source = bank / "input.pdf"
            source.write_bytes(b"source")

            def extract(conn, source, target, edition, **kwargs):
                LocalStore(conn, target).source_file(METADATA, source.read_bytes())
                return 1, 4

            with patch("import_cambridge_mcq.extract_mcq", side_effect=extract), \
                    patch.object(Path, "replace", side_effect=OSError("publish failed")):
                with self.assertRaises(OSError):
                    import_mcq(source, bank / "bank.sqlite", bank / "repository", (2025, 2027))
            self.assertEqual(source.read_bytes(), b"source")

    def test_corrupt_repository_copy_keeps_intake(self):
        with TemporaryDirectory() as folder:
            bank = Path(folder)
            source, database, library = bank / "input.pdf", bank / "bank.sqlite", bank / "repository"
            source.write_bytes(b"source")
            with closing(sqlite3.connect(database)) as conn, conn:
                conn.executescript(SCHEMA.read_text(encoding="utf-8"))
                LocalStore(conn, library).source_file(METADATA, b"source")
            next(library.rglob("*.pdf")).write_bytes(b"damaged")
            with self.assertRaises(RuntimeError):
                finish_sources(database, library, [source])
            self.assertEqual(source.read_bytes(), b"source")
