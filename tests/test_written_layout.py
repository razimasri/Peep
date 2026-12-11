import unittest

from importers.cambridge.layout_common import Block
from importers.cambridge.written_layout import Part, figure_windows, line_blocks


class WrittenLayoutTests(unittest.TestCase):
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
