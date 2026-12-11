from hashlib import sha256
from io import BytesIO
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "benchmark"))
from pdf_symbols import symbol_ids
from cambridge_notation import script_text
from importers.cambridge.layout_common import normalize


class PdfSymbolTests(unittest.TestCase):
    def test_decoded_symbol_supplies_both_table_and_choice_text(self):
        line = {"spans": [{"text": "\x16", "decoded_text": "\u2713", "font": "MonotypeSorts",
                           "flags": 0, "size": 11, "origin": (0, 10)}]}
        self.assertEqual(normalize(line), "\u2713")
        self.assertEqual(script_text(line), "\u2713")

    def test_outline_survives_subset_glyph_renumbering(self):
        points = ((0, 0), (100, 100), (0, 100))
        outline = points, (2,), (1, 1, 1)
        digest = sha256(repr(outline).encode("ascii")).hexdigest()
        pen = TTGlyphPen(None)
        pen.moveTo(points[0])
        pen.lineTo(points[1])
        pen.lineTo(points[2])
        pen.closePath()
        symbols = {
            ".notdef": TTGlyphPen(None).glyph(),
            "padding": TTGlyphPen(None).glyph(),
            "mark": pen.glyph(),
        }
        with patch.dict("pdf_symbols.SYMBOL_OUTLINES", {digest: "\u2713"}, clear=True):
            for order, expected in [
                ([".notdef", "mark", "padding"], 1),
                ([".notdef", "padding", "mark"], 2),
            ]:
                font = FontBuilder(1000, isTTF=True)
                font.setupGlyphOrder(order)
                font.setupGlyf(symbols)
                font.setupHorizontalMetrics({name: (500, 0) for name in order})
                font.setupHorizontalHeader(ascent=800, descent=-200)
                data = BytesIO()
                font.save(data)
                self.assertEqual(symbol_ids(data.getvalue()), {expected: "\u2713"})
