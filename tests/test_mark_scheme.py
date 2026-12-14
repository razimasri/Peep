import json
from pathlib import Path
import sqlite3
import sys
import unittest
from unittest.mock import patch

import pymupdf

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from importers.browser_api import extract_document
from importers.cambridge.evidence import page_evidence
from importers.cambridge.mark_scheme import extract_scheme, ensure_scheme_schema, marking_code_legend, reading_coordinates
from synthetic_paper import written_pdf, written_scheme_pdf


class MarkSchemeTests(unittest.TestCase):
    def test_code_meaning_requires_scheme_legend(self):
        with pymupdf.open() as pdf:
            page = pdf.new_page()
            page.insert_text((40, 80), 'A marks')
            page.insert_text((140, 80), 'Final answer marks for correct final answers')
            page.insert_text((40, 100), 'C marks')
            page.insert_text((140, 100), 'Compensatory marks for partial credit')
            legend = marking_code_legend([page_evidence(page)])
        self.assertEqual(legend['A']['role'], 'final_answer')
        self.assertEqual(legend['C']['role'], 'compensatory')
        self.assertNotIn('B', legend)
        self.assertEqual(len(legend['C']['source']['line_ids']), 2)

    def test_quarter_turn_uses_native_dimensions(self):
        line = {"text": "answer", "bbox": (10, 700, 30, 750),
                "spans": [{"text": "answer", "bbox": (10, 700, 30, 750), "origin": (10, 700)}]}
        page = {"width": 595, "height": 842, "rotation": 90, "lines": {"1": line}}
        displayed = reading_coordinates(page)
        self.assertEqual((displayed["width"], displayed["height"]), (842, 595))
        self.assertEqual(displayed["lines"]["1"]["bbox"], (92, 10, 142, 30))
        self.assertEqual(line["bbox"], (10, 700, 30, 750))
        page["rotation"] = 270
        displayed = reading_coordinates(page)
        self.assertEqual(displayed["lines"]["1"]["bbox"], (700, 565, 750, 585))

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

    def test_allocation_and_rubric_in_one_pdf_span(self):
        with pymupdf.open() as pdf:
            page = pdf.new_page()
            for x, text in ((50, "Question"), (180, "Answer"), (350, "Marks"), (450, "Partial Marks")):
                page.insert_text((x, 70), text)
            page.insert_text((60, 105), "1(a)")
            page.insert_text((120, 105), "correct result")
            page.insert_text((360, 105), "2 B1")
            page.insert_text((405, 105), "for correct method")
            page.insert_text((60, 140), "1(b)")
            page.insert_text((120, 140), "follow through result")
            page.insert_text((360, 140), "1 FT")
            page.insert_text((405, 140), "their earlier answer")
            result = extract_scheme([page_evidence(page)])
        a, b = result["entries"]
        self.assertEqual(a["maximum_marks"], 2)
        self.assertEqual(a["guidance_text"], "B1 for correct method")
        self.assertEqual(b["maximum_marks"], 1)
        self.assertEqual(b["guidance_text"], "FT their earlier answer")

    def test_incomplete_tags_preserve_continuations_and_codes(self):
        with pymupdf.open() as pdf:
            page = pdf.new_page()
            for x, text in ((50, "Question"), (180, "Answer"), (350, "Marks")):
                page.insert_text((x, 70), text)
            for x, y, text in ((60, 105, "1(a)"), (120, 105, "correct result"), (360, 105, "A3"),
                               (120, 130, "partial method"), (360, 130, "(C2)"),
                               (60, 155, "1(b)"), (120, 155, "first point"), (360, 155, "B1"),
                               (120, 180, "second point"), (360, 180, "B1")):
                page.insert_text((x, y), text)
            evidence = page_evidence(page)
            by_text = {v['text'].strip(): k for k, v in evidence['lines'].items()}
            rows = [{"values": {"question": "1(a)", "answer": "correct result", "marks": "A3"},
                     "line_ids": [by_text['1(a)'], by_text['correct result'], by_text['A3']]},
                    {"values": {"question": "1(b)", "answer": "first point", "marks": "B1"},
                     "line_ids": [by_text['1(b)'], by_text['first point'], by_text['B1']]}]
            with patch('importers.cambridge.mark_scheme.answer_table_rows', return_value=rows):
                result = extract_scheme([evidence])
        a, b = result['entries']
        self.assertIn('partial method', a['answer_text'])
        self.assertIn('second point', b['answer_text'])
        codes = a['rules']['semantics']['rules'][0]
        self.assertEqual([c['role'] for c in codes['codes']], ['unknown', 'unknown'])
        self.assertTrue(codes['codes'][1]['parenthesized'])
        self.assertEqual(codes['combination'], 'unresolved')
        self.assertIn('marking_logic_not_interpreted', a['rules']['unresolved'])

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

    def test_rotated_pdf_uses_reading_coordinates_but_retains_source(self):
        with pymupdf.open(stream=written_scheme_pdf(), filetype="pdf") as original:
            # Imitate the historical landscape construction: content is quarter
            # turned in native coordinates and page rotation restores reading.
            with pymupdf.open() as rotated:
                for source in original:
                    page = rotated.new_page(width=source.rect.height, height=source.rect.width)
                    page.show_pdf_page(page.rect, original, source.number, rotate=90)
                    page.set_rotation(90)
                evidence = [page_evidence(p) for p in rotated]
                actual = extract_scheme(evidence)
        self.assertEqual([e["printed_label"] for e in actual["entries"]], ["1(a)", "1(b)"])
        self.assertEqual(actual["entries"][0]["maximum_marks"], 2)
        self.assertEqual(actual["pages"], evidence)
        self.assertEqual(actual["pages"][1]["rotation"], 90)
        for entry in actual["entries"]:
            x0, y0, x1, y1 = entry["bbox"]
            self.assertTrue(0 <= x0 < x1 <= evidence[1]["width"])
            self.assertTrue(0 <= y0 < y1 <= evidence[1]["height"])

    def test_legacy_structure_migration_preserves_unknown_and_rolls_back(self):
        with sqlite3.connect(":memory:") as conn:
            conn.execute("CREATE TABLE mark_scheme(id INTEGER PRIMARY KEY, general_guidance TEXT)")
            conn.execute("INSERT INTO mark_scheme VALUES(1, 'legacy guidance')")
            conn.commit()
            conn.execute("BEGIN")
            ensure_scheme_schema(conn)
            ensure_scheme_schema(conn)
            self.assertEqual(conn.execute("SELECT general_guidance, structure_json FROM mark_scheme").fetchone(),
                             ("legacy guidance", "{}"))
            conn.rollback()
            self.assertNotIn("structure_json", {r[1] for r in conn.execute("PRAGMA table_info(mark_scheme)")})


if __name__ == "__main__":
    unittest.main()
