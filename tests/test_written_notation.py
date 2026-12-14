from pathlib import Path
import sys
import unittest
import pymupdf
from unittest.mock import patch
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "benchmark"))
from importers.cambridge.layout_common import Block
from importers.cambridge.written_layout import Part
from written_notation import assignment_arrows, embedded_nuclides, embedded_radicals, stacked_numeric_fractions


class WrittenNotationTests(unittest.TestCase):
    def test_fraction_bar_joins_positioned_numeric_expression(self):
        part = Part("8", "")
        lines = {}
        for index, (value, x, baseline) in enumerate([
                ("-", 119, 420), ("5", 128, 420), ("\u00d7", 135, 420),
                ("9", 143, 420), ("-", 127, 432), ("3", 136, 432)]):
            key = str(index)
            box = (x, baseline - 11, x + 6, baseline + 3)
            block = Block("text", box, (key,))
            part.blocks[0].append(block)
            part.text_overrides[id(block)] = value
            lines[key] = {"spans": [{"origin": (x, baseline), "size": 11}]}
        path = {"rect": pymupdf.Rect(118, 423, 150, 423.5), "seqno": 7}
        self.assertEqual(stacked_numeric_fractions(SimpleNamespace(number=0), lines, {1: part}, [path]), {7})
        equation, = part.blocks[0]
        self.assertEqual(part.formulas[id(equation)][0][2], r"\frac{-5 \times 9}{-3}")

    def test_drawn_radical_attaches_to_digits_and_consumes_paths(self):
        part = Part("2", "")
        block = Block("text", (70, 90, 150, 105), ("line",))
        part.blocks[0] = [block]
        part.text_overrides[id(block)] = "Value of 81."
        def path(seq, points):
            return {"seqno": seq, "type": "s", "items": [
                ("l", pymupdf.Point(a), pymupdf.Point(b)) for a, b in zip(points, points[1:])]}
        paths = [path(1, [(120, 98), (121, 97), (123, 103)]),
                 path(2, [(123, 103), (127, 93), (140, 93)])]
        glyphs = [("8", (128, 95, 133, 104), (128, 102), "Times", 11),
                  ("1", (133, 95, 138, 104), (133, 102), "Times", 11)]
        with patch("written_notation.block_glyphs", return_value=glyphs):
            excluded = embedded_radicals(SimpleNamespace(number=0), {}, {}, {1: part}, paths)
        self.assertEqual(excluded, {1, 2})
        self.assertEqual(part.text_overrides[id(block)], "Value of \u221a81.")
        self.assertEqual(part.formulas[id(block)][0][:3], (9, 12, r"\sqrt{81}"))

    def test_numbered_assignment_preserves_statement_order(self):
        part = Part("6", "")
        prefix = Block("text", (70, 90, 125, 101), ("left",))
        suffix = Block("text", (145, 90, 160, 101), ("right",))
        part.blocks[0] = [prefix, suffix]
        part.text_overrides = {id(prefix): "04 Total", id(suffix): "0"}
        points = [(128, 96), (132, 93), (132, 95.5), (142, 95.5),
                  (142, 96.5), (132, 96.5), (132, 99), (128, 96)]
        path = {"rect": pymupdf.Rect(128, 93, 142, 99), "type": "f", "seqno": 7,
                "items": [("l", pymupdf.Point(a), pymupdf.Point(b)) for a, b in zip(points, points[1:])]}
        self.assertEqual(assignment_arrows(SimpleNamespace(number=0), [(48, part)], [path]), {7})
        statement, = part.blocks[0]
        self.assertEqual(part.text_overrides[id(statement)], "04 Total ← 0")
        self.assertEqual(statement.lines, ("left", "right"))
        self.assertEqual(part.formulas[id(statement)][0][:3], (9, 10, r"\leftarrow"))

    def test_mass_number_above_question_can_be_recovered(self):
        mass_box, body_box = (0, 10, 8, 18), (0, 14, 28, 28)
        lines = {"mass": {"bbox": mass_box, "text": "90"}, "body": {"bbox": body_box, "text": "38Sr is"}}

        def glyph(char, x, baseline, width, size):
            return char, (x, baseline - size, x + width, baseline), (x, baseline), "Arial", size

        glyphs = {
            mass_box: [glyph("9", 0, 17, 4, 8), glyph("0", 4, 17, 4, 8)],
            body_box: [glyph("3", 0, 27, 4, 8), glyph("8", 4, 27, 4, 8),
                       glyph("S", 8, 22, 6, 11), glyph("r", 14, 22, 4, 11),
                       glyph(" ", 18, 22, 3, 11), glyph("i", 21, 22, 2, 11),
                       glyph("s", 23, 22, 5, 11)],
        }
        part = Part("11", "a")
        part.blocks[0].append(Block("text", body_box, ("body",)))
        with patch("written_notation.math_bounds", return_value=(0, 10, 18, 28)):
            embedded_nuclides(SimpleNamespace(number=0), lines, glyphs, {"a": part})

        equation, prose = part.blocks[0]
        self.assertEqual(equation.lines, ("body", "mass"))
        self.assertEqual(part.formulas[id(equation)][0][2], r"{}^{90}_{38}\mathrm{Sr}")
        self.assertEqual(part.text_overrides[id(prose)], "is")
