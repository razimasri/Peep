from pathlib import Path
import sys
import unittest
import pymupdf
from unittest.mock import patch
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "benchmark"))
from importers.cambridge.layout_common import Block
from importers.cambridge.evidence import split_offset_digits
from importers.cambridge.written_layout import Part
from written_notation import (assignment_arrows, embedded_nuclides, embedded_radicals,
                              join_raised_powers, split_arithmetic, stacked_numeric_fractions)


class WrittenNotationTests(unittest.TestCase):
    def test_fraction_between_prose_and_punctuation(self):
        for suffix in (" .", "  ."):
            with self.subTest(suffix=suffix):
                part = Part("1", "")
                lines = {}
                for i, spans in enumerate([
                        [("The chance is ", 10, 80, 20, 11), ("10", 82, 90, 24, 8)],
                        [("1", 84, 88, 15, 8), (suffix, 91, 97, 20, 11)]]):
                    lines[i] = {"spans": [dict(text=t, font="Demo", size=size, origin=(x, y),
                                                bbox=(x, y-size*.8, end, y+size*.2))
                                           for t, x, end, y, size in spans]}
                    block = Block("text", (spans[0][1], 9, spans[-1][2], 26), (i,))
                    part.blocks[0].append(block)
                    part.text_overrides[id(block)] = "".join(s[0] for s in spans)
                bar = {"rect": pymupdf.Rect(81, 17, 91, 17.4), "seqno": 1}
                self.assertEqual(stacked_numeric_fractions(SimpleNamespace(number=0), lines, {1: part}, []), set())
                self.assertEqual(len(part.blocks[0]), 2)
                self.assertEqual(stacked_numeric_fractions(SimpleNamespace(number=0), lines, {1: part}, [bar]), {1})
                block, = part.blocks[0]
                self.assertEqual(part.text_overrides[id(block)], "The chance is 1/10.")
                self.assertEqual(part.formulas[id(block)][0][:3], (14, 18, r"\frac{1}{10}"))

    def test_unit_power_and_separately_painted_quantity(self):
        blocks = [Block("text", box, (i,)) for i, box in enumerate(
            [(10, 12, 40, 22), (20, 12, 25, 22), (41, 10, 65, 22)])]
        text = dict(zip(map(id, blocks), ["a cm", "1", "²grid."]))
        lines = {i: {"bbox": b.box, "spans": [{"origin": (b.box[0], y), "size": size, "text": value}]}
                 for i, (b, y, size, value) in enumerate(zip(blocks, [20, 20, 16], [10, 10, 7],
                                                            ["a cm", "1", "2"]))}
        glyphs = {blocks[0].box: [(c, (x, 12, x + 5, 22)) for c, x in zip("acm", [10, 28, 35])]}
        join_raised_powers(blocks, lines, glyphs, text)
        base, = blocks
        self.assertEqual(text[id(base)], "a 1 cm² grid.")
        self.assertEqual(set(text), {id(base)})
        self.assertEqual(base.lines, (0, 1, 2))
        self.assertEqual(base.box, (10, 10, 65, 22))

    def test_power_requires_small_raised_adjacent_digits(self):
        for x, y, size, expected in [(21, 16, 7, "x¹²"), (21, 20, 7, "x"),
                                     (21, 16, 10, "x"), (26, 16, 7, "x"), (21, 24, 7, "x")]:
            with self.subTest(x=x, y=y, size=size):
                base = Block("text", (15, 12, 20, 22), (0,))
                power = Block("text", (x, y-6, x+7, y+1), (1,))
                lines = {0: {"spans": [{"origin": (15, 20), "size": 10, "text": "x"}]},
                         1: {"spans": [{"origin": (x, y), "size": size, "text": "12"}]}}
                text = {id(base): "x", id(power): "12"}
                blocks = [power, base]
                join_raised_powers(blocks, lines, {}, text)
                self.assertEqual(text[id(base)], expected)
                self.assertEqual(len(blocks), 2 if expected == "x" else 1)

    def test_narrow_fraction_next_to_separate_integer(self):
        spans = [{"text": "1", "origin": (10, 20), "size": 8},
                 {"text": " 3", "origin": (14, 25), "size": 11}]
        chars = [{"c": c, "bbox": (x, y-6, x+4, y+1), "origin": (x, y)}
                 for c, x, y in [("1", 10, 20), (" ", 14, 25), ("3", 40, 25)]]
        numerator, integer = split_offset_digits({"spans": spans}, chars)
        self.assertEqual(integer["bbox"], (40, 19, 44, 26))
        part = Part("8", "")
        lines = {0: numerator, 1: integer, 2: {"text": "3", "bbox": (10, 23, 14, 30),
                                               "spans": [{"origin": (10, 29), "size": 8}]}}
        for key, line in lines.items():
            block = Block("text", line["bbox"], (key,))
            part.blocks[0].append(block)
            part.text_overrides[id(block)] = line["text"]
        path = {"rect": pymupdf.Rect(9.5, 22, 14.5, 22.4), "seqno": 1}
        stacked_numeric_fractions(SimpleNamespace(number=0), lines, {1: part}, [path])
        self.assertEqual([part.text_overrides[id(b)] for b in part.blocks[0]], ["3", "1/3"])

    def test_interleaved_operators_follow_printed_positions(self):
        part = Part("7", "")
        lines = {}
        for key, tokens in enumerate([[(10, "-")], [(18, "6")], [(34, "-"), (50, "+")],
                                      [(42, "3")], [(58, "7")], [(74, "2")], [(82, ".")],
                                      [(26, "#")], [(66, "#")]]):
            spans = [dict(text=value, font="AllAndNone", size=11, origin=(x, 90),
                          bbox=(x, 80, x + 6, 92)) for x, value in tokens]
            if spans[0]["text"] == "#":
                spans[0]["decoded_text"] = "\u00d7"
            lines[key] = {"spans": spans}
            block = Block("text", (tokens[0][0], 80, tokens[-1][0] + 6, 92), (key,))
            part.blocks[0].append(block)
            part.text_overrides[id(block)] = "".join(s.get("decoded_text", s["text"]) for s in spans)
        bracket = Block("text", (48, 80, 50, 92), (99,))
        lines[99] = {"spans": [{"font": "AllAndNone", "text": ")"}]}
        part.text_overrides[id(bracket)] = ")"
        part.blocks[0].append(bracket)
        split_arithmetic(SimpleNamespace(number=0), lines, {1: part})
        self.assertFalse(part.formulas)
        part.blocks[0].remove(bracket)
        # The browser can group both operators into a single PDF span.
        glyphs = {}
        for block in part.blocks[0]:
            line = lines[block.lines[0]]
            line["bbox"] = block.box
            glyphs[block.box] = [(s.get("decoded_text", s["text"]), s["bbox"], s["origin"],
                                  s["font"], s["size"]) for s in line["spans"]]
        lines[2]["spans"] = [dict(lines[2]["spans"][0], text="- +", bbox=lines[2]["bbox"])]
        part.text_overrides[id(part.blocks[0][2])] = "- +"
        split_arithmetic(SimpleNamespace(number=0), lines, {1: part}, glyphs)
        punctuation, equation = part.blocks[0]
        self.assertEqual(part.text_overrides[id(punctuation)], ".")
        self.assertEqual(part.formulas[id(equation)][0][2], r"-6 \times -3+7 \times 2")
        self.assertEqual(equation.box, (10, 80, 80, 92))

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
