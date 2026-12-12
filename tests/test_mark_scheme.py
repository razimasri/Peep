import json
from pathlib import Path
import sqlite3
import sys
import unittest

import pymupdf

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from importers.browser_api import extract_document
from importers.cambridge.evidence import page_evidence
from importers.cambridge.mark_scheme import extract_scheme
from synthetic_paper import written_pdf, written_scheme_pdf


class MarkSchemeTests(unittest.TestCase):
    def capture(self, data):
        with pymupdf.open(stream=data, filetype="pdf") as pdf:
            return extract_scheme([page_evidence(p) for p in pdf])

    def test_group_cap_guidance_and_non_scalar_allocation(self):
        result = self.capture(written_scheme_pdf())
        a, b = result["entries"]
        self.assertEqual(a["maximum_marks"], 2)
        self.assertIn("third reason", a["answer_text"])
        self.assertIn("max 1", a["guidance_text"])
        self.assertEqual(a["rules"]["kind"], "marking_group")
        self.assertIn("marking_logic_not_interpreted", a["rules"]["unresolved"])
        self.assertIsNone(b["maximum_marks"])
        self.assertEqual(b["rules"]["allocation_text"], "M1")
        self.assertIn("dependent", b["guidance_text"])

    def test_every_source_line_is_owned_or_explicitly_unassigned(self):
        result = self.capture(written_scheme_pdf())
        owned = [(e["rules"]["source"]["page_index"], k) for e in result["entries"]
                 for k in e["rules"]["source"]["line_ids"]]
        unassigned = [(u["page_index"], k) for u in result["unassigned"] for k in u["line_ids"]]
        expected = {(p, k) for p, page in enumerate(result["pages"]) for k in page["lines"]}
        self.assertEqual(set(owned) | set(unassigned), expected)
        self.assertFalse(set(owned) & set(unassigned))
        self.assertEqual(len(owned), len(set(owned)))

    def test_unknown_layout_preserves_rubric(self):
        result = self.capture(written_scheme_pdf(table=False))
        self.assertEqual(result["variant"], "unresolved_source")
        self.assertFalse(result["entries"])
        self.assertIn("sustained argument", json.dumps(result["pages"]))
        self.assertTrue(result["issues"])

    def test_paired_kernel_storage_and_exact_provenance(self):
        result = extract_document(written_pdf(), "0654_s25_qp_32.pdf",
                                  scheme_data=written_scheme_pdf(), scheme_filename="0654_s25_ms_32.pdf")
        self.assertEqual(result["status"], "needs_review", result["errors"])
        self.assertEqual(result["features"]["mark_scheme"]["state"], "present")
        self.assertEqual(len(result["records"]["mark_entry"]), 2)
        self.assertFalse(result["records"]["part_mark_entry"])
        scheme_run = result["runs"][-1]
        self.assertIn("written_scheme", scheme_run["components"])
        self.assertNotIn("mcq_scheme", scheme_run["components"])
        structure = json.loads(result["records"]["mark_scheme"][0]["structure_json"])
        self.assertEqual(len(structure["pages"]), 2)

    def test_pair_mismatch_fails(self):
        result = extract_document(written_pdf(), "0654_s25_qp_32.pdf",
                                  scheme_data=written_scheme_pdf(code="0654/33"), scheme_filename="0654_s25_ms_33.pdf")
        self.assertEqual(result["status"], "failed")


if __name__ == "__main__":
    unittest.main()
