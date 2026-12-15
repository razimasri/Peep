import unittest

from pymupdf import Point, Quad

from importers.cambridge.layout_common import Block
from importers.cambridge.written_layout import (
    Part, WrittenLayout, body_line, examiner_margin, figure_windows, inline_artwork, line_blocks, path_bounds,
    coordinate_grid, grid_labels, link_scale_notes, number_line_labels, page_artwork, raster_answer_lines, store_group,
)


class WrittenLayoutTests(unittest.TestCase):
    def test_consumed_text_and_math_cannot_supply_later_figure_labels(self):
        part = Part("8", "")
        earlier, removed = Block("text", (10, 10, 20, 20)), Block("text", (12, 8, 16, 10))
        part.blocks[0].append(earlier)
        part.blocks[1].append(removed)
        part.text_overrides.update({id(earlier): "Keep", id(removed): "1"})
        part.formulas[id(removed)] = ["retired"]
        part.blocks[1].clear()
        part.discard_removed_content()
        self.assertEqual(part.text_overrides, {id(earlier): "Keep"})
        self.assertFalse(part.formulas)

    def test_grid_artwork_survives_table_detection(self):
        class Table:
            bbox = (100, 100, 200, 200)
            cells = [(x, y, x+20, y+20) for x in range(100, 200, 20)
                     for y in range(100, 200, 20)]

            def extract(self):
                return [[heading] + [''] * 4] + [[''] * 5 for _ in range(4)]

        class Page:
            number = 0
            def get_image_info(self): return []
            def find_tables(self): return [Table()]

        for heading, shade, kind in [('', .82, 'figure'), ('Time', .82, 'table'),
                                     ('', 1, 'table')]:
            with self.subTest(heading=heading, shade=shade):
                part = Part('5', 'b')
                paths = [dict(seqno=1, type='f', fill=(shade,) * 3,
                              rect=(100, 100, 120.4, 120), items=[])]
                page_artwork(Page(), Page(), [(48, part)], {}, paths)
                self.assertEqual([block.kind for block in part.blocks[0]], [kind])
                self.assertEqual(part.blocks[0][0].box, Table.bbox)

        part = Part('10', '')
        quad = Quad((100, 200), (200, 200), (160, 120), (200, 120))
        paths = [dict(seqno=2, type='s', rect=quad.rect, items=[('qu', quad)])]
        page_artwork(Page(), Page(), [(48, part)], {}, paths)
        self.assertEqual([block.kind for block in part.blocks[0]], ['figure'])

    def test_small_coordinate_grid_keeps_axes_and_labels_as_one_graph(self):
        class Table:
            bbox = (100, 100, 220, 160)
            def extract(self):
                return [[None, None, '3', None], [None, 'B', '2', None], [None, None, '1', None]]
        class Page:
            number = 0
            def get_image_info(self): return []
            def find_tables(self): return [Table()]
        part = Part('12', '')
        examples = [('y', (155, 83, 160, 95)), ('x', (224, 153, 229, 165)),
                    ('3', (150, 104, 156, 116)), ('2', (150, 124, 156, 136)),
                    ('1', (150, 144, 156, 156)), ('B', (120, 120, 127, 132)),
                    ('−1', (120, 159, 130, 171)), ('Write down the coordinates.', (70, 190, 230, 202))]
        for value, box in examples:
            block = Block('text', box)
            part.blocks[0].append(block)
            part.text_overrides[id(block)] = value
        rows = Table().extract()
        self.assertTrue(coordinate_grid(Table.bbox, rows, part.blocks[0], part.text_overrides))
        self.assertFalse(coordinate_grid(Table.bbox, rows, part.blocks[0][2:], part.text_overrides))
        paths = [{'seqno': 1, 'type': 's', 'rect': (95, 160, 226, 160), 'items': []},
                 {'seqno': 2, 'type': 's', 'rect': (160, 90, 160, 165), 'items': []}]
        page_artwork(Page(), Page(), [(48, part)], {}, paths)
        graphs = [b for b in part.blocks[0] if b.kind == 'graph']
        self.assertEqual(len(graphs), 1)
        self.assertFalse(any(b.kind in ('figure', 'table') for b in part.blocks[0]))
        self.assertTrue(all(b.owner is graphs[0] for b in part.blocks[0][:7]))
        self.assertIsNone(part.blocks[0][7].owner)

    def test_number_line_tick_labels_are_linked_with_geometry_guards(self):
        part = Part('1', '')
        labels = [Block('text', (x, 112, x + 6, 124)) for x in (70, 110, 150, 190)]
        prose = Block('text', (60, 140, 200, 152))
        part.blocks[0] = labels + [prose]
        part.text_overrides = {id(b): str(i) for i, b in enumerate(labels)}
        part.text_overrides[id(prose)] = 'Explain the answer.'
        box = (50, 100, 220, 110)
        self.assertEqual(number_line_labels(box, part.blocks[0], part.text_overrides), labels)
        store_group(part, 0, box, [None], 'figure')
        figure = part.blocks[0][-1]
        self.assertTrue(all(label.owner is figure for label in labels))
        self.assertIsNone(prose.owner)
        for label in labels:
            label.owner = None
        self.assertEqual(number_line_labels((50, 50, 220, 110), labels, part.text_overrides), [])
        labels[-1].box = (215, 112, 221, 124)
        self.assertEqual(number_line_labels(box, labels, part.text_overrides), [])

    def test_captioned_label_blanks_retain_their_source_position(self):
        class Page:
            number = 0
            def get_image_info(self):
                return []
            def find_tables(self):
                return []

        part = Part("1", "")
        blank = Block("response_space", (202, 122, 280, 138))
        caption = Block("text", (120, 210, 160, 225))
        part.blocks[0] = [blank, caption]
        part.text_overrides[id(caption)] = "Fig. 1.1"
        path = {"seqno": 1, "type": "s", "rect": (90, 100, 200, 180), "items": []}
        page_artwork(Page(), Page(), [(48, part)], {}, [path])
        self.assertIs(blank.owner, part.blocks[0][-1])
        self.assertEqual(blank.owner.box, (89, 99, 281, 181))
        self.assertIsNone(caption.owner)

    def test_grid_owns_ticks_and_axis_titles_not_question_prose(self):
        graph = (123, 421, 520, 648)
        examples = [
            ("80", (106, 412, 118, 430)), ("40", (106, 525, 118, 543)),
            ("speed", (66, 504, 96, 522)), ("m / s", (71, 517, 92, 535)),
            ("0", (120, 648, 126, 666)), ("60", (457, 648, 469, 666)),
            ("time / s", (307, 664, 339, 682)),
            ("Draw a graph.", (118, 369, 500, 387)),
        ]
        blocks = [Block("text", box, (str(i),)) for i, (_, box) in enumerate(examples)]
        values = {id(block): value for block, (value, _) in zip(blocks, examples)}
        self.assertEqual({b.lines for b in grid_labels(graph, blocks, values)},
                         {b.lines for b in blocks[:-1]})

    def test_axis_title_continuation_and_extended_arrows(self):
        class Table:
            bbox = (180, 100, 480, 400)
            def extract(self): return [[None] * 12 for _ in range(12)]
        class Page:
            number = 0
            def get_image_info(self): return []
            def find_tables(self): return [Table()]
        part = Part('15', '')
        entries = [('50', (163, 120, 175, 135)), ('40', (163, 180, 175, 195)),
                   ('Mathematics', (90, 230, 153, 245)), ('score', (90, 244, 115, 259)),
                   ('10', (225, 401, 237, 416)), ('20', (285, 401, 297, 416)),
                   ('English score', (270, 417, 340, 432)),
                   ('Explain your answer.', (70, 450, 250, 465))]
        for value, box in entries:
            block = Block('text', box)
            part.blocks[0].append(block)
            part.text_overrides[id(block)] = value
        paths = [{'seqno': 1, 'type': 's', 'rect': (180, 90, 180, 400), 'items': []},
                 {'seqno': 2, 'type': 'f', 'rect': (176, 85, 184, 94), 'items': []},
                 {'seqno': 3, 'type': 's', 'rect': (180, 400, 490, 400), 'items': []},
                 {'seqno': 4, 'type': 'f', 'rect': (488, 396, 498, 404), 'items': []}]
        page_artwork(Page(), Page(), [(48, part)], {}, paths)
        graph, = [b for b in part.blocks[0] if b.kind == 'graph']
        self.assertIs(part.blocks[0][2].owner, graph)
        self.assertIs(part.blocks[0][3].owner, graph)
        self.assertIs(part.blocks[0][4].owner, graph)
        self.assertIs(part.blocks[0][5].owner, graph)
        self.assertIsNone(part.blocks[0][7].owner)
        self.assertLess(graph.box[1], 85)
        self.assertGreater(graph.box[2], 498)
        self.assertFalse(any(b.kind == 'figure' for b in part.blocks[0]))

    def test_table_answer_leaders_are_not_duplicated_outside_table(self):
        class Table:
            bbox = (50, 100, 300, 160)
            def extract(self):
                return [["value", "........."]]

        class PlumberPage:
            def find_tables(self):
                return [Table()]

        class Page:
            number = 0
            def get_image_info(self):
                return []

        part = Part("1", "a")
        inside = Block("response_space", (100, 110, 140, 120), ("1",))
        outside = Block("response_space", (310, 110, 350, 120), ("1",))
        part.blocks[0] = [inside, outside]
        lines = {"1": {"bbox": (100, 110, 140, 120), "text": ".........",
                       "spans": [{"text": ".........", "font": "Arial"}]}}
        page_artwork(Page(), PlumberPage(), [(48, part)], lines, [])
        self.assertEqual([block.kind for block in part.blocks[0]], ["response_space", "table"])
        self.assertIs(part.blocks[0][0], outside)
        self.assertEqual(part.blocks[0][1].cells[0][1], ".........")

    def test_copyright_footer_does_not_extend_the_last_question(self):
        lines = {}
        for index, (text, y) in enumerate([
            ("1 Give one reason.", 65), ("State how you know.", 680),
            ("Copyright Acknowledgements:", 710), ("Question 2 Photograph", 725),
            ("Publisher information continues here.", 747),
        ]):
            lines[index] = {"bbox": (50, y, 200, y + 8), "text": text,
                            "spans": [{"text": text, "font": "Arial"}]}
        layout = WrittenLayout()
        layout.page(1, {"width": 595, "height": 842, "lines": lines}, {})
        self.assertEqual(list(layout.parts["1", ""].text_overrides.values()),
                         ["Give one reason.", "State how you know."])

    def test_raster_answer_blanks_on_the_same_row_stay_separate(self):
        images = [{"bbox": (x, 279, x + 3.1, 280.5)}
                  for offset in (70, 190) for x in range(offset, offset + 30, 3)]
        images += [{"bbox": (40, 279, 43, 280.5)}, {"bbox": (60, 260, 200, 300)}]
        runs = list(raster_answer_lines(images))
        self.assertEqual([[index for index, _ in run] for run in runs],
                         [list(range(10)), list(range(10, 20))])

    def test_examiner_heading_identifies_the_margin_rule(self):
        data = {"width": 600, "height": 840, "lines": {
            str(i): {"text": word, "bbox": (546, 65 + i * 9, 573, 74 + i * 9)}
            for i, word in enumerate(("For", "Examiner's", "Use"))
        }}
        paths = [{"rect": (510, 61, 510, 772)}, {"rect": (530, 60, 530, 120)}]
        self.assertEqual(examiner_margin(data, paths), 510)
        data["lines"].clear()
        self.assertIsNone(examiner_margin(data, paths))

    def test_page_turn_text_is_not_question_content(self):
        box = (100, 600, 280, 612)
        self.assertFalse(body_line({"bbox": box, "text": "Please turn over for Question 4."}))
        self.assertFalse(body_line({"bbox": box, "text": "Question 8 starts on page 16."}))
        self.assertTrue(body_line({"bbox": box, "text": "Turn over the card to read its label."}))

    def test_examiner_heading_is_excluded_without_a_margin_rule(self):
        lines = {}
        for index, (text, x, y) in enumerate([
            ("For Examiner’s Use:", 100, 60), ("For", 530, 60), ("Examiner's", 530, 70),
            ("Use", 530, 80), ("For", 90, 115), ("Use the graph.", 90, 130),
        ]):
            lines[index] = {"bbox": (x, y, x + 50, y + 10), "text": text,
                            "spans": [{"text": text, "font": "Arial"}]}
        _, body = WrittenLayout().page(1, {"width": 595, "height": 842, "lines": lines}, {})
        self.assertEqual([line["text"] for line in body.values()], ["For", "Use the graph."])

    def test_curve_bounds_use_painted_extrema(self):
        path = {"items": [("c", Point(0, 100), Point(0, 20), Point(40, 20), Point(40, 100))]}
        self.assertEqual(path_bounds(path), (0, 40, 40, 100))

    def test_short_artwork_between_text_fragments_is_inline(self):
        prefix = Block("text", (100, 70, 125, 81))
        suffix = Block("text", (148, 70, 170, 81))
        self.assertTrue(inline_artwork((126, 74, 147, 78), [prefix, suffix]))
        self.assertFalse(inline_artwork((126, 74, 147, 78), [prefix]))

    def test_leader_links_external_multiline_label_to_figure(self):
        part = Part("1", "a")
        first = Block("text", (109, 62, 155, 72))
        second = Block("text", (109, 74, 143, 84))
        stem = Block("text", (109, 93, 153, 103))
        for block, value in [(first, "upper part of"), (second, "the object"), (stem, "State its mass.")]:
            part.blocks[0].append(block)
            part.text_overrides[id(block)] = value
        store_group(part, 0, (50, 50, 106, 90), [None], "figure", [(Point(80, 60), Point(106, 67))])
        self.assertIs(first.owner, part.blocks[0][-1])
        self.assertIs(second.owner, first.owner)
        self.assertIsNone(stem.owner)

    def test_dimension_labels_and_scale_note_stay_with_figure(self):
        part = Part("4", "")
        entries = [((230, 298, 264, 313), "12 cm"), ((125, 356, 146, 371), "6 cm"),
                   ((309, 361, 336, 376), "10 cm"), ((193, 417, 215, 432), "4 cm"),
                   ((430, 330, 474, 345), "NOT TO"), ((430, 344, 467, 359), "SCALE"),
                   ((72, 448, 253, 463), "Find the perimeter of this quadrilateral.")]
        for box, value in entries:
            block = Block("text", box)
            part.blocks[0].append(block)
            part.text_overrides[id(block)] = value
        store_group(part, 0, (151, 314, 352, 415), [None], "figure")
        link_scale_notes(part.blocks[0], part.text_overrides)
        figure = part.blocks[0][-1]
        self.assertTrue(all(block.owner is figure for block in part.blocks[0][:6]))
        self.assertIsNone(part.blocks[0][6].owner)

    def test_scale_note_without_dimensions_and_ambiguous_figures(self):
        note = Block('text', (180, 100, 225, 112))
        tail = Block('text', (180, 111, 220, 123))
        figure = Block('figure', (40, 95, 150, 180))
        values = {id(note): 'NOT TO', id(tail): 'SCALE'}
        link_scale_notes([note, tail, figure], values)
        self.assertIs(note.owner, figure)
        self.assertIs(tail.owner, figure)
        note.owner = tail.owner = None
        other = Block('figure', (255, 95, 365, 180))
        link_scale_notes([note, tail, figure, other], values)
        self.assertIsNone(note.owner)
        self.assertIsNone(tail.owner)
        combined = Block('text', (180, 100, 250, 112))
        link_scale_notes([combined, figure], {id(combined): 'Not to scale'})
        self.assertIs(combined.owner, figure)
        combined.owner = None
        combined.choice = 'A'
        figure.choice = 'B'
        link_scale_notes([combined, figure], {id(combined): 'Not to scale'})
        self.assertIsNone(combined.owner)

    def test_supply_label_is_inside_its_caption_window(self):
        part = Part("8", "")
        for y, text in [(60, "Fig. 8.1 shows the circuit."), (85, "6 V d.c."),
                        (98, "supply"), (290, "Fig. 8.1")]:
            block = Block("text", (100, y, 230, y + 10))
            part.blocks[0].append(block)
            part.text_overrides[id(block)] = text
        self.assertEqual(figure_windows(part, 0), [(70, 290, "figure")])

    def test_identical_blanks_use_distinct_source_glyphs(self):
        text = "...... + ......"
        line_box = (0, 0, len(text), 2)
        glyphs = [(character, (x, 0, x + 1, 2)) for x, character in enumerate(text)]
        blocks = line_blocks("9", {"bbox": line_box}, text, {line_box: glyphs}, True)
        self.assertEqual(
            [(block.kind, block.box, value) for block, value in blocks],
            [
                ("response_space", (0, 0, 6, 2), ""),
                ("text", (7, 0, 8, 2), "+"),
                ("response_space", (9, 0, 15, 2), ""),
            ],
        )

    def test_sentence_period_after_leader_remains_text(self):
        text = 'Base ........ . Next sentence.'
        box = (0, 0, len(text), 2)
        glyphs = [(character, (x, 0, x + 1, 2)) for x, character in enumerate(text)]
        blocks = line_blocks('1', {'bbox': box}, text, {box: glyphs}, True)
        self.assertEqual([(block.kind, value) for block, value in blocks],
                         [('text', 'Base'), ('response_space', ''), ('text', '. Next sentence.')])
