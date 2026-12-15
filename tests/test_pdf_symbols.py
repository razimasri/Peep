from hashlib import sha256
from io import BytesIO
from pathlib import Path
import sys
import unittest
from unittest.mock import patch
from types import SimpleNamespace

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "benchmark"))
from pdf_symbols import SUBSET_FONT, cff_symbol_ids, decoded_spans, symbol_ids
from cambridge_notation import script_text
from importers.cambridge.layout_common import normalize


class PdfSymbolTests(unittest.TestCase):
    def test_same_encoded_character_can_have_different_outlines(self):
        source = "rr11\ue001\ue001"
        chars = [(ord(ch), gid, (i, 10), ()) for i, (ch, gid) in
                 enumerate(zip(source, [2, 3, 4, 5, 6, 7]))]
        span = {"font": SUBSET_FONT, "origin": (0, 10),
                "chars": [{"origin": origin, "c": chr(code)} for code, _, origin, _ in chars]}
        page = SimpleNamespace(
            get_fonts=lambda full: [(8, "cid", "Type0", SUBSET_FONT)],
            parent=SimpleNamespace(extract_font=lambda ref: (None, None, None, b"font")),
            get_texttrace=lambda: [{"font": SUBSET_FONT, "chars": chars}],
            get_text=lambda *args, **kwargs: {"blocks": [{"lines": [{"spans": [span]}]}]})
        with patch("pdf_symbols.cff_symbol_ids", return_value={3: "\u03c0", 5: "<", 6: "\u00d7"}):
            self.assertEqual(decoded_spans(page, SUBSET_FONT), {(0, 10): "r\u03c01<\u00d7\ue001"})

    def test_cff_mapping_uses_glyph_program_not_printable_character_name(self):
        program = [680, 34, 533, "hstem", 74, 532, "vstem", 570, 34, "rmoveto",
                   36, 36, -230, 230, 230, 230, -36, 36, -230, -230, -230, 231,
                   -36, -36, 230, -231, -230, -230, 36, -36, 230, 230, "rlineto", "endchar"]
        def glyph(ops):
            return SimpleNamespace(program=ops, decompile=lambda: None)
        font = SimpleNamespace(charset=[".notdef", "numbersign", "other"],
                               CharStrings={".notdef": glyph([]), "numbersign": glyph(program),
                                            "other": glyph(["endchar"])})
        with patch("pdf_symbols.CFFFontSet") as cff:
            cff.return_value.fontNames = ["embedded"]
            cff.return_value.__getitem__.return_value = font
            self.assertEqual(cff_symbol_ids(b"font"), {1: "\u00d7"})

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
