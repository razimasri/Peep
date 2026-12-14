"""Library identities, conflict rollback and reference-only source promotion."""
from contextlib import closing
import hashlib
import json
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
import unittest

from importers.browser_api import extract_document
from importers.identities import part_references
from importers.library import append_import, prepare_image
from importers.library_folder import add_paper, find_database
from synthetic_paper import question_pdf, scheme_pdf, written_pdf

SCHEMA = Path(__file__).resolve().parents[1] / "schema/question_bank.sql"


class LibraryTests(unittest.TestCase):
    def test_import_stores_figure_bytes_in_database(self):
        import base64
        pdf = question_pdf(artwork=True)
        result = extract_document(pdf, '0654_m25_qp_12.pdf')
        self.assertNotEqual(result['status'], 'failed', result['errors'])
        digest = hashlib.sha256(pdf).hexdigest()
        blobs = {}
        for asset in result['assets']:
            data = base64.b64decode(asset['base64'])
            blobs[hashlib.sha256(data).hexdigest()] = asset['base64']
        sources = [dict(sha256=digest, relative_path='source.pdf', media_type='application/pdf',
                        byte_count=len(pdf), name='0654_m25_qp_12.pdf', kind='question_paper', intake={})]
        with sqlite3.connect(':memory:') as conn:
            conn.executescript(SCHEMA.read_text(encoding='utf-8'))
            image, _ = prepare_image(conn.serialize(), dict(records=result['records'], sources=sources, file_blobs=blobs))
            conn.deserialize(image)
            rows = conn.execute('SELECT f.sha256,c.content FROM local_file f JOIN file_content c ON c.file_id=f.id').fetchall()
            self.assertEqual(len(rows), len(blobs))
            self.assertNotIn(digest, dict(rows))
            self.assertTrue(all(hashlib.sha256(data).hexdigest() == sha for sha, data in rows))

    def test_written_paper_reuses_existing_syllabus_from_prior_result(self):
        prior = extract_document(question_pdf(), '0654_m25_qp_12.pdf')
        self.assertNotEqual(prior['status'], 'failed', prior['errors'])
        result = extract_document(written_pdf(), '0654_s25_qp_32.pdf', prior_result=prior)
        self.assertNotEqual(result['status'], 'failed', result['errors'])
        self.assertEqual(len(result['records']['syllabus']), 1)
        self.assertEqual(len(result['records']['paper']), 2)
        self.assertEqual(result['records']['syllabus_edition'][0], prior['records']['syllabus_edition'][0])

    def test_append_preserves_approved_content_and_archive(self):
        with TemporaryDirectory() as directory:
            folder = Path(directory)
            database = folder / "database/bank.sqlite"
            database.parent.mkdir()
            with closing(sqlite3.connect(database)) as conn:
                conn.executescript(SCHEMA.read_text(encoding="utf-8"))
            first = folder / "0654_m25_qp_12.pdf"
            first.write_bytes(question_pdf())
            self.assertEqual(add_paper(folder, first), 1)
            with closing(sqlite3.connect(database)) as conn, conn:
                conn.execute("UPDATE question_revision SET review_state='approved' WHERE id=1")
                conn.execute("UPDATE question SET active_revision_id=1 WHERE id=1")
                conn.execute("INSERT INTO concept VALUES (1,'independent','skill','Reading','')")
                conn.execute("""INSERT INTO exemplar_target VALUES
                             (1,1,NULL,'selected','reviewed reasoning','reviewed minimality','approved')""")
                original_refs = part_references(conn, 1)
            second = folder / "0654_s25_qp_32.pdf"
            second.write_bytes(written_pdf())
            self.assertEqual(add_paper(folder, second), 1)
            with self.assertRaisesRegex(ValueError, "already has an extraction"):
                add_paper(folder, first)
            with closing(sqlite3.connect(database)) as conn:
                self.assertEqual(conn.execute("SELECT count(*) FROM extraction_run").fetchone(), (2,))
                self.assertEqual(conn.execute("SELECT review_state FROM exemplar_target WHERE part_id=1").fetchone(), ("approved",))
                self.assertEqual(conn.execute("SELECT active_revision_id FROM question WHERE id=1").fetchone(), (1,))
                self.assertEqual(original_refs, part_references(conn, 1))
                self.assertEqual(next(iter(original_refs.values())).source_sha256, hashlib.sha256(first.read_bytes()).hexdigest())
                self.assertFalse(conn.execute("PRAGMA foreign_key_check").fetchall())
            self.assertTrue(second.is_file())

    def test_scheme_catalogued_before_paper_keeps_document_identity(self):
        qp, ms = question_pdf(), scheme_pdf()
        result = extract_document(qp, "0654_m25_qp_12.pdf", scheme_data=ms, scheme_filename="0654_m25_ms_12.pdf")
        sha = hashlib.sha256(ms).hexdigest()
        source = dict(sha256=sha, relative_path="originals/scheme.pdf", name="0654_m25_ms_12.pdf",
                      byte_count=len(ms), kind="mark_scheme", media_type="application/pdf",
                      intake={"papers": [json.dumps(["Cambridge", "0654", 2025, "m", "1", "2"])]})
        with closing(sqlite3.connect(":memory:")) as conn:
            conn.executescript(SCHEMA.read_text(encoding="utf-8"))
            with conn:
                append_import(conn, None, [source])
            with conn:
                paths = append_import(conn, result["records"], [source, {"sha256": result["source_sha256"]}],
                                      record_times=result["record_times"])
            self.assertEqual(paths[sha], "originals/scheme.pdf")
            self.assertEqual(conn.execute("SELECT document_id FROM extraction_run WHERE document_id=1").fetchone(), (1,))
            self.assertEqual(conn.execute("SELECT count(*) FROM document").fetchone(), (2,))
            self.assertEqual(conn.execute("SELECT answer_text FROM mark_entry").fetchone(), ("B",))
            self.assertEqual(conn.execute("""SELECT DISTINCT sr.document_id FROM mark_entry_source ms
                JOIN source_region sr ON sr.id=ms.region_id""").fetchall(), [(1,)])
            self.assertEqual(conn.execute("""SELECT DISTINCT sr.document_id FROM part_source ps
                JOIN source_region sr ON sr.id=ps.region_id""").fetchall(), [(2,)])
            self.assertFalse(conn.execute("PRAGMA foreign_key_check").fetchall())

    def test_legacy_database_resolution_ignores_intake(self):
        with TemporaryDirectory() as directory:
            folder = Path(directory)
            (folder / "import").mkdir()
            (folder / "import/foreign.db").touch()
            self.assertEqual(find_database(folder), folder / "database/bank.sqlite")
            legacy = folder / "my-library.db"
            legacy.touch()
            self.assertEqual(find_database(folder), legacy)

    def test_incremental_scheme_publication_preserves_question_ids(self):
        from synthetic_paper import written_scheme_pdf
        qp = extract_document(written_pdf(), "0654_s25_qp_32.pdf")
        late = extract_document(written_scheme_pdf(), "0654_s25_ms_32.pdf", prior_result=qp)
        self.assertNotEqual(late["status"], "failed", late["errors"])
        def sources(result):
            return [dict(sha256=f["sha256"], byte_count=f["byte_count"], relative_path=f["relative_path"],
                         media_type=f["media_type"], name=str(i), kind="other", intake={})
                    for i, f in enumerate(result["records"]["local_file"]) if f["media_type"] == "application/pdf"]
        with closing(sqlite3.connect(":memory:")) as conn:
            conn.execute("PRAGMA foreign_keys=ON")
            conn.executescript(SCHEMA.read_text(encoding="utf-8"))
            # Offset IDs with an unrelated paper to exercise all remapped references.
            first = extract_document(question_pdf(), "0654_m25_qp_12.pdf")
            with conn:
                append_import(conn, first["records"], sources(first))
                append_import(conn, qp["records"], sources(qp))
            before = conn.execute("SELECT * FROM question_revision").fetchall()
            with conn:
                append_import(conn, late["records"], sources(late), prior_records=qp["records"])
            self.assertEqual(before, conn.execute("SELECT * FROM question_revision").fetchall())
            self.assertEqual(conn.execute("SELECT count(*) FROM mark_entry").fetchone(), (2,))
            self.assertFalse(conn.execute("PRAGMA foreign_key_check").fetchall())
            raw = conn.execute("SELECT inputs_json,result_json FROM mark_scheme_alignment WHERE state <> 'stale'").fetchone()
            inputs, result = map(json.loads, raw)
            self.assertEqual(inputs["paper_id"], conn.execute("SELECT paper_id FROM question WHERE id=2").fetchone()[0])
            for link in result["links"]:
                self.assertIsNotNone(conn.execute("SELECT 1 FROM part_mark_entry WHERE part_id=? AND entry_id=?",
                                                 (link["part_id"], link["entry_id"])).fetchone())
            with conn:
                conn.execute("UPDATE question_revision SET review_state='approved' WHERE id=2")
            with self.assertRaisesRegex(ValueError, "changed in the library"):
                with conn:
                    append_import(conn, late["records"], sources(late), prior_records=qp["records"])

    def test_pending_scheme_publication_then_question_paper(self):
        from synthetic_paper import written_scheme_pdf
        pending = extract_document(written_scheme_pdf(), "0654_s25_ms_32.pdf")
        paired = extract_document(written_pdf(), "0654_s25_qp_32.pdf", prior_result=pending)
        self.assertNotEqual(paired["status"], "failed", paired["errors"])
        def sources(result):
            return [dict(sha256=f["sha256"], byte_count=f["byte_count"], relative_path=f["relative_path"],
                         media_type=f["media_type"], name=str(i), kind="other", intake={})
                    for i, f in enumerate(result["records"]["local_file"]) if f["media_type"] == "application/pdf"]
        with closing(sqlite3.connect(":memory:")) as conn:
            conn.execute("PRAGMA foreign_keys=ON")
            conn.executescript(SCHEMA.read_text(encoding="utf-8"))
            with conn:
                append_import(conn, pending["records"], sources(pending))
            with conn:
                append_import(conn, paired["records"], sources(paired), prior_records=pending["records"])
            self.assertEqual(conn.execute("SELECT count(*) FROM mark_entry").fetchone(), (2,))
            self.assertEqual(conn.execute("SELECT count(*) FROM question").fetchone(), (1,))
            self.assertFalse(conn.execute("PRAGMA foreign_key_check").fetchall())
