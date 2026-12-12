from pathlib import Path
import sys
import unittest
from unittest.mock import Mock

import pymupdf

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "benchmark"))
from extract_0654_m25 import page_evidence
from render_0654_m25_overlay import Paint, mixed_font_glyphs, original_typography, paint_native_run, paint_text


class OverlayTests(unittest.TestCase):
    def test_mirrored_text_and_upside_down_text_keep_distinct_transforms(self):
        with pymupdf.open() as pdf:
            page = pdf.new_page()
            mirrored = pymupdf.Point(80, 60)
            rotated = pymupdf.Point(120, 60)
            page.insert_text(mirrored, "+", morph=(mirrored, pymupdf.Matrix(-1, 1)))
            page.insert_text(rotated, "-", morph=(rotated, pymupdf.Matrix(-1, -1)))
            typography = original_typography(page)
            for line in page_evidence(page)["lines"].values():
                item = Paint(line["bbox"], line["text"], line["text"], "text", "figure_label")
                fonts = Mock()
                paint_text(page, item, [line], typography, fonts, 0, set())
                self.assertEqual(fonts.paint.call_args.kwargs["direction"], (-1, 0))
                self.assertEqual(fonts.paint.call_args.kwargs["reflected"], line["text"] == "+")

    def test_mixed_font_keeps_original_glyph_per_position(self):
        # Model a PDF mapping two glyph IDs to the same Unicode letter.
        page = Mock()
        page.get_texttrace.return_value = [
            {"dir": (1, 0), "font": "Helvetica", "size": 11,
             "chars": [(ord("h"), 73, (10, 20), ()), (ord("h"), 74, (40, 20), ())]},
        ]
        page.get_fonts.return_value = [(5, "", "", "Helvetica")]
        page.parent.extract_font.return_value = ("Helvetica", "", "", pymupdf.Font("helv").buffer)
        native = mixed_font_glyphs(page)
        first = native["Helvetica", "h", 10, 20]
        second = native["Helvetica", "h", 40, 20]
        self.assertNotEqual(len(first[1]), len(second[1]))
        with pymupdf.open() as pdf:
            overlay = pdf.new_page()
            paint_native_run(overlay, (first, second), (0, 0, 1), 0)
            self.assertTrue(overlay.get_drawings())

    def test_unit_after_answer_dots_uses_its_own_source_anchor(self):
        prefix = "pressure = ............"
        unit = "N / m2"
        with pymupdf.open() as pdf:
            page = pdf.new_page()
            page.insert_text((30, 60), prefix + unit, fontsize=11)
            line, = page_evidence(page)["lines"].values()
            start = 30 + pymupdf.get_text_length(prefix, fontsize=11)
            item = Paint((start, 45, line["bbox"][2], 64), unit, line["text"], "text", "question")
            fonts = Mock()
            paint_text(page, item, [line], original_typography(page), fonts, 0, set())
        position, text = fonts.paint.call_args_list[0].args[1:3]
        self.assertEqual(text, "N")
        self.assertAlmostEqual(position[0], start, places=2)
