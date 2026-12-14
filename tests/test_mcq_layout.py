from pathlib import Path
import sys
import unittest
from unittest.mock import patch

import pymupdf

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "benchmark"))
from cambridge_mcq_math import fenced_fraction_choices
from importers.cambridge.layout_common import Block
from importers.cambridge.mcq_layout import arrowhead_owner, choice_captions, choice_connectors, illustrated_choice_table, leader_owner, question_layout, question_lines, table_drawing


class McqLayoutTests(unittest.TestCase):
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
