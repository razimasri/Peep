from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from importers.browser_api import extract_document, versions
from synthetic_paper import question_pdf, scheme_pdf


class BrowserApiTests(unittest.TestCase):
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
