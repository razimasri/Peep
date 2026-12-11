from pathlib import Path
import sys
import unittest
from unittest.mock import patch
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "benchmark"))
from importers.cambridge.layout_common import Block
from importers.cambridge.written_layout import Part
from written_notation import embedded_nuclides


class WrittenNotationTests(unittest.TestCase):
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
