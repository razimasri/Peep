from pathlib import Path
import sys
import unittest
from unittest.mock import patch

import pymupdf

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "benchmark"))
from cambridge_mcq_math import annotated_reactions, fenced_fraction_choices, inline_fractions, split_offset_diagram_glyphs, standalone_fraction_choices
from importers.cambridge.layout_common import Block
from importers.cambridge.mcq_layout import arrowhead_owner, choice_captions, choice_connectors, illustrated_choice_table, leader_owner, link_multiline_labels, link_unscaled_axis_caption, question_layout, question_lines, table_drawing


class McqLayoutTests(unittest.TestCase):
    def test_offset_diagram_characters_keep_separate_positions(self):
        figure = Block("figure", (10, 10, 100, 100))
        block = Block("text", (20, 20, 42, 38), ("1",), "A", figure)
        lines = {"1": {"bbox": block.box}}
        glyphs = {block.box: [("H", (20, 20, 28, 31), (20, 29), "Arial", 11),
                              (" ", (28, 20, 35, 31), (28, 29), "Arial", 11),
                              ("n", (35, 25, 41, 36), (35, 34), "Arial", 11)]}
        rendered = {}
        result = split_offset_diagram_glyphs([block], lines, glyphs, rendered)
        self.assertEqual([rendered[id(item)][0] for item in result], ["H", "n"])
        self.assertEqual([item.box for item in result], [glyphs[block.box][0][1], glyphs[block.box][2][1]])
        self.assertTrue(all(item.owner is figure for item in result))

    def test_long_leader_connects_label_to_its_figure(self):
        figure = Block("figure", (220, 430, 369, 538))
        label = (371, 477, 462, 488)
        path = {"type": "s", "items": [("l", pymupdf.Point(294, 486), pymupdf.Point(369, 482))]}
        self.assertIs(leader_owner(label, [figure], [path]), figure)

    def test_reaction_keeps_arrow_conditions_with_equation(self):
        p = pymupdf.Point
        entries = [("6CO₂ + H₂O", (10, 50, 75, 62)), ("X + O₂", (150, 50, 200, 62)),
                   ("light", (105, 37, 125, 49)), ("chlorophyll", (94, 63, 136, 75))]
        lines = {str(i): {"spans": [{"text": value, "font": "Arial", "size": 11,
                                     "origin": (box[0], box[3]), "flags": 0}]}
                 for i, (value, box) in enumerate(entries)}
        blocks = [Block("text", box, (str(i),)) for i, (_, box) in enumerate(entries)]
        sources = {id(block): [(value, box, (box[0], box[3]), "Arial", 11)]
                   for block, (value, box) in zip(blocks, entries)}
        paths = [{"type": "s", "rect": pymupdf.Rect(75, 56, 145, 56),
                  "items": [("l", p(75, 56), p(145, 56))]},
                 {"type": "f", "rect": pymupdf.Rect(143, 53, 150, 59),
                  "items": [("l", p(143, 53), p(150, 56)), ("l", p(150, 56), p(143, 59)),
                            ("l", p(143, 59), p(143, 53))]}]
        with patch("cambridge_mcq_math.formula_block", return_value=("equation", "record")) as formula:
            result = list(annotated_reactions(None, blocks, lines, sources, paths))
        self.assertEqual(len(result), 1)
        self.assertIn(r"\xrightarrow[\text{chlorophyll}]{\text{light}}", formula.call_args.args[5])
        self.assertEqual(list(annotated_reactions(None, blocks, lines, sources, paths[:1])), [])

    def test_inline_fraction_preserves_prose_and_punctuation(self):
        top = Block("text", (40, 10, 52, 21), ("1",))
        bottom = Block("text", (0, 15, 46, 35), ("2",))
        sources = {id(top): [("v", (40, 10, 44, 21), (40, 20), "Arial", 11),
                            (".", (48, 10, 52, 21), (48, 20), "Arial", 11)],
                   id(bottom): [("x", (0, 15, 5, 26), (0, 25), "Arial", 11),
                                (" ", (5, 15, 8, 26), (5, 25), "Arial", 11),
                                ("2", (40, 24, 46, 35), (40, 33), "Arial", 11)]}
        with patch("cambridge_mcq_math.math_bounds", return_value=(40, 10, 46, 35)):
            result = list(inline_fractions(None, [top, bottom], sources, [pymupdf.Rect(39, 22, 47, 22)]))
        self.assertEqual(result[0][1][1][0], "x v/2.")
        self.assertEqual(result[0][1][1][1][0][:3], (2, 5, r"\frac{v}{2}"))

    def test_centred_continuation_is_one_figure_label(self):
        figure = Block("figure", (220, 270, 350, 380))
        first = Block("text", (154, 376, 222, 387), ("1",), owner=figure)
        second = Block("text", (165, 390, 211, 401), ("2",))
        lines = {"1": {"spans": [{"text": "magnetic field", "font": "Arial"}]},
                 "2": {"spans": [{"text": "into page", "font": "Arial"}]}}
        blocks = [figure, first, second]
        link_multiline_labels(figure, blocks, lines)
        self.assertEqual(len(blocks), 2)
        self.assertEqual(blocks[1].lines, ("1", "2"))
        self.assertIs(blocks[1].owner, figure)

    def test_standalone_fraction_requires_a_rule_between_the_glyphs(self):
        upper = Block("text", (10, 10, 18, 21), ("1",), "A")
        lower = Block("text", (11, 24, 17, 35), ("2",), "A")
        sources = {id(upper): [("R", upper.box, (10, 20), "Arial", 11)],
                   id(lower): [("4", lower.box, (11, 33), "Arial", 11)]}
        with patch("cambridge_mcq_math.formula_block", return_value=("equation", "record")) as formula:
            result = list(standalone_fraction_choices(None, [upper, lower], sources,
                                                      [pymupdf.Rect(9, 22, 19, 22)]))
            self.assertEqual(result[0][0], [upper, lower])
            self.assertEqual(formula.call_args.args[4:6], ("R/4", r"\frac{R}{4}"))
            self.assertEqual(list(standalone_fraction_choices(None, [upper, lower], sources, [])), [])

    def test_left_aligned_caption_continues_from_owned_first_line(self):
        figure = Block("figure", (235, 404, 415, 512))
        lines = {i: {"spans": [{"text": word, "font": "Arial"}]}
                 for i, word in enumerate(("volume of", "oxygen", "produced"))}
        blocks = [Block("text", (180, 434 + 13*i, right, 445 + 13*i), (i,))
                  for i, right in enumerate((227, 215, 226))]
        blocks[0].owner = figure
        link_multiline_labels(figure, blocks, lines)
        self.assertEqual([b.lines for b in blocks], [(0, 1, 2)])
        self.assertIs(blocks[0].owner, figure)

    def test_unscaled_graph_links_multiline_axis_title(self):
        figure = Block("figure", (230, 515, 435, 680))
        words = [("oxygen", (161, 557, 197, 568)),
                 ("concentration", (161, 570, 227, 581)),
                 ("of the water", (161, 584, 219, 595))]
        lines = {str(i): {"spans": [{"text": text, "font": "Arial"}]} for i, (text, _) in enumerate(words)}
        blocks = [Block("text", box, (str(i),)) for i, (_, box) in enumerate(words)]
        p = pymupdf.Point
        paths = [{"type": "s", "items": [("l", p(235, 524), p(235, 653)),
                                          ("l", p(235, 653), p(427, 653))]}]
        link_unscaled_axis_caption(figure, blocks, lines, paths)
        self.assertEqual(figure.kind, "graph")
        self.assertTrue(all(block.owner is figure for block in blocks))

    def test_leader_beside_second_line_anchors_an_indented_label(self):
        def line(text, box):
            return {"text": text, "bbox": box, "direction": (1, 0),
                    "spans": [{"text": text, "font": "Arial", "flags": 0, "bbox": box}]}

        lines = {
            "stem": line("The diagram shows the mixture.", (71, 244, 350, 257)),
            "top": line("unreacted", (165, 317, 214, 328)),
            "bottom": line("copper oxide", (165, 330, 243, 342)),
        }
        figure = Block("figure", (246, 270, 349, 351))
        point = pymupdf.Point
        leader = {"type": "s", "items": [("l", point(247, 337), point(288, 348))]}
        with patch("importers.cambridge.mcq_layout.graphic_blocks", return_value=[figure]):
            attached, _ = question_layout((40, 240, 550, 360), lines, [leader], [], [])
            detached, _ = question_layout((40, 240, 550, 360), lines, [], [], [])
        self.assertEqual([b.lines for b in attached if b.owner is figure], [("top", "bottom")])
        self.assertFalse(any(b.owner is figure for b in detached))

    def test_question_aligned_sentences_do_not_become_figure_labels(self):
        def line(text, box):
            return {"text": text, "bbox": box, "direction": (1, 0),
                    "spans": [{"text": text, "font": "Arial", "flags": 0, "bbox": box}]}
        lines = {
            "stem": line("The diagram represents a wave.", (70, 62, 228, 75)),
            "label": line("2.0 cm", (142, 95, 174, 106)),
            "unit": line("a.c.", (180, 110, 205, 121)),
        }
        figure = Block("figure", (174, 60, 446, 164))
        with patch("importers.cambridge.mcq_layout.graphic_blocks", return_value=[figure]):
            blocks, _ = question_layout((40, 50, 550, 250), lines, [], [], [])
        owners = {b.lines[0]: b.owner for b in blocks if b.lines}
        self.assertIsNone(owners["stem"])
        self.assertIs(owners["label"], figure)
        self.assertIs(owners["unit"], figure)

    def test_question_content_bounds_exclude_leading_space_after_number(self):
        marker = {"text": "13", "size": 11, "bbox": (10, 10, 20, 21)}
        spans = [{"text": "13", "bbox": (10, 10, 20, 21), "size": 11},
                 {"text": " Question", "bbox": (20, 10, 90, 21), "size": 11}]
        line = {"text": "13 Question", "bbox": (10, 10, 90, 21), "spans": spans}
        glyphs = {(10, 10, 90, 21): [
            ('1', (10, 10, 15, 21), (10, 20), 'Arial', 11),
            (' ', (20, 10, 23, 21), (20, 20), 'Arial', 11),
            ('Q', (29, 10, 37, 21), (29, 20), 'Arial', 11),
            ('n', (85, 10, 90, 21), (85, 20), 'Arial', 11)]}
        result = question_lines({'1': line}, (0, 0, 100, 30), marker, glyphs)
        self.assertEqual(result['1']['content_box'], (29, 10, 90, 21))
        self.assertEqual(result['1']['bbox'], (10, 10, 90, 21))

    def test_label_beside_filled_arrowhead_belongs_to_figure(self):
        figure = Block("figure", (20, 20, 100, 80))
        a, b, tip = pymupdf.Point(90, 45), pymupdf.Point(90, 55), pymupdf.Point(100, 50)
        paths = [{"type": "f", "items": [("l", a, tip), ("l", tip, b), ("l", b, a)]}]
        self.assertIs(arrowhead_owner((103, 45, 150, 55), [figure], paths), figure)
        self.assertIsNone(arrowhead_owner((115, 45, 160, 55), [figure], paths))

    def test_table_edge_rule_just_outside_detected_grid(self):
        grid = (10, 10, 100, 100)
        self.assertTrue(table_drawing(grid, {"bbox": (101.5, 20, 102, 40)}))
        self.assertFalse(table_drawing(grid, {"bbox": (101.5, 20, 106, 40)}))
        self.assertFalse(table_drawing(grid, {"bbox": (104, 20, 104.5, 40)}))

    def test_centred_caption_lines_below_option_figure_stay_together(self):
        figure = Block("figure", (10, 20, 100, 90), choice="A")
        markers = {"A": ("a", (50, 5, 60, 15))}
        lines = {"1": {"bbox": (25, 100, 85, 110)},
                 "2": {"bbox": (20, 112, 90, 122)}}
        assigned = set()
        captions = choice_captions([figure], lines, markers, assigned)
        self.assertEqual(captions[0].lines, ("1", "2"))
        self.assertIsNone(captions[0].owner)
        self.assertEqual(assigned, {"1", "2"})
        lines["2"]["bbox"] = (120, 112, 190, 122)
        self.assertEqual(choice_captions([figure], lines, markers, set()), [])

    def test_choice_table_retains_cell_artwork_and_labels(self):
        table = {"bbox": (0, 0, 100, 100), "cell_boxes": [[(0, 0, 50, 50), (50, 0, 100, 50)]]}
        line = {"bbox": (60, 20, 68, 30)}
        markers = {"A": ("a", (5, 20, 10, 30))}
        drawings = [{"bbox": (65, 32, 80, 32)}]
        figure, labels = illustrated_choice_table(table, markers, {"h": line}, drawings, [])
        self.assertEqual(figure.kind, "figure")
        self.assertIs(labels[0].owner, figure)
        self.assertEqual(labels[0].choice, "A")
        self.assertIsNone(illustrated_choice_table(table, markers, {"h": line},
                                                [{"bbox": (50, 0, 50, 50)}], []))

    def test_terminal_legal_footer_is_removed_at_its_printed_scale(self):
        def line(value, top, size):
            return {"text": value, "bbox": (50, top, 200, top + size),
                    "spans": [{"text": value, "size": size, "flags": 0, "bbox": (50, top, 200, top + size)}]}

        lines = {
            "1": line("Permission to reproduce items can be requested.", 100, 11),
            "2": line("Permission to reproduce items is acknowledged.", 700, 7),
            "3": line("The publisher provides further details.", 709, 7),
        }
        marker = {"text": "12", "size": 11, "bbox": (50, 60, 56, 71)}
        self.assertEqual(list(question_lines(lines, (40, 55, 300, 780), marker)), ["1"])

    def test_arrow_chain_retains_connectors_across_choice_slots(self):
        markers = {letter: (letter, (x, 10, x + 8, 20))
                   for letter, x in zip("ABC", (10, 60, 110))}
        labels = [Block("text", (x, 25, x + 16, 35), (str(x),), letter)
                  for letter, x in zip(markers, (10, 60, 110))]
        paths = []
        for x in (30, 80):
            paths.extend([
                {"type": "s", "bbox": (x, 30, x + 22, 30), "items": [("l",)]},
                {"type": "f", "bbox": (x + 20, 28, x + 25, 32), "items": [("l",)] * 3},
            ])
        self.assertEqual(choice_connectors(labels, paths, markers).box, (10, 25, 126, 35))
        self.assertIsNone(choice_connectors(labels, paths[:-1], markers))

    def test_outside_label_links_through_one_segment_of_a_compound_path(self):
        figure = Block("figure", (50, 35, 90, 80))
        label = (5, 50, 40, 60)
        paths = [{"type": "s", "items": [
            ("l", pymupdf.Point(70, 70), pymupdf.Point(62, 74)),
            ("l", pymupdf.Point(42, 55), pymupdf.Point(54, 57)),
        ]}]
        self.assertIs(leader_owner(label, [figure], paths), figure)
        self.assertIsNone(leader_owner((5, 20, 40, 30), [figure], paths))

    def test_fenced_fraction_owns_the_unit_by_geometry(self):
        layout = []
        sources = {}

        def add(text, choice, x, y, width, font="Arial"):
            box = (x, y - 8, x + width, y + 2)
            block = Block("text", box, (str(len(layout)),), choice)
            layout.append(block)
            sources[id(block)] = [(char, box, (x, y), font, 11) for char in text]

        for x, chars in ((20, "\uf8eb\uf8ec\uf8ed"), (43, "\uf8f6\uf8f7\uf8f8")):
            for y, char in zip((15, 22, 30), chars):
                add(char, "A", x, y, 3, "Symbol")
        add("6", "A", 32, 15, 5)
        add("330", "A", 26, 30, 15)
        add("s ", "B", 48, 22, 5)
        with patch("cambridge_mcq_math.formula_block", return_value=("equation", "record")) as render:
            result = list(fenced_fraction_choices(None, layout, sources, [pymupdf.Rect(25, 21, 42, 21)]))
        self.assertEqual(result[0][0][-1].choice, "B")
        self.assertEqual(render.call_args.args[1], "A")
        self.assertEqual(render.call_args.args[4], "(6/330) s")
        self.assertEqual(render.call_args.args[5], r"\left(\frac{6}{330}\right)\,\mathrm{s}")
