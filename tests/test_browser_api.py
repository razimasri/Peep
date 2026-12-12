from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from importers.browser_api import extract_document, versions
from synthetic_paper import question_pdf, scheme_pdf, written_pdf


class BrowserApiTests(unittest.TestCase):
    def test_written_outside_registry_uses_shared_kernel(self):
        result = extract_document(written_pdf(), "0654_s25_qp_32.pdf")
        self.assertNotEqual(result["status"], "failed", result["errors"])
        self.assertEqual(result["configuration"]["resolved_path"], "cambridge/written")
        self.assertEqual(result["configuration"]["edition_status"], "exam_year_only")
        self.assertEqual(result["records"]["syllabus_edition"][0]["publication_version"], "unverified")
        self.assertIn("written_layout", result["runs"][0]["components"])

    def test_native_adapter_uses_same_kernel_and_provenance(self):
        from tempfile import TemporaryDirectory
        from contextlib import closing
        import json
        import sqlite3
        from import_paper import import_native
        data = written_pdf()
        expected = extract_document(data, "0654_s25_qp_32.pdf")
        with TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / "0654_s25_qp_32.pdf"
            source.write_bytes(data)
            import_native(source, root / "bank.sqlite", root / "repository")
            with closing(sqlite3.connect(root / "bank.sqlite")) as conn:
                run = conn.execute("SELECT configuration_json,components_json FROM extraction_run").fetchone()
                self.assertEqual(json.loads(run[0]), expected["configuration"])
                self.assertEqual(json.loads(run[1]), expected["runs"][0]["components"])

    def test_router_override_is_recorded_and_bad_path_fails(self):
        result = extract_document(question_pdf(), "0654_m25_qp_12.pdf", router_path="cambridge/mcq")
        self.assertNotEqual(result["status"], "failed", result["errors"])
        self.assertEqual(result["configuration"]["router_path"], "cambridge/mcq")
        result = extract_document(question_pdf(), "0654_m25_qp_12.pdf", router_path="missing/path")
        self.assertEqual(result["status"], "failed")

    def test_actual_engine_returns_structured_results_and_provenance(self):
        phases = []
        result = extract_document(question_pdf(), "0654_m25_qp_12.pdf", progress=phases.append)
        self.assertIn(result["status"], {"succeeded", "needs_review"}, result["errors"])
        self.assertEqual(result["api_version"], 1)
        self.assertEqual(len(result["questions"]), 1)
        self.assertEqual(result["features"]["tables"]["state"], "absent")
        self.assertEqual(result["features"]["mark_scheme"]["state"], "not_extracted")
        self.assertEqual(result["features"]["syllabus"]["state"], "not_extracted")
        self.assertEqual(result["runs"][0]["components"]["mcq_layout"]["version"], versions()["components"]["mcq_layout"])
        self.assertEqual(phases, ["classifying", "extracting", "serializing"])

    def test_artwork_tables_and_scheme_use_existing_importer(self):
        result = extract_document(question_pdf(artwork=True), "0654_m25_qp_12.pdf",
                                  scheme_data=scheme_pdf(), scheme_filename="0654_m25_ms_12.pdf")
        self.assertNotEqual(result["status"], "failed", result["errors"])
        self.assertEqual(result["features"]["mark_scheme"]["state"], "present")
        self.assertEqual(result["records"]["mark_entry"][0]["answer_text"], "B")
        self.assertTrue(result["assets"])
        self.assertEqual(result["features"]["tables"]["state"], "present")
        self.assertTrue(result["records"]["source_region"])

    def test_errors_are_explicit_and_paths_rejected(self):
        result = extract_document(b"not a pdf", "0654_m25_qp_12.pdf")
        self.assertEqual(result["status"], "failed")
        self.assertEqual(result["features"]["questions"]["state"], "failed")
        self.assertEqual(result["errors"][0]["code"], "extraction_failed")
        result = extract_document(question_pdf(), "../0654_m25_qp_12.pdf")
        self.assertEqual(result["status"], "failed")
