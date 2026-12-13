"""Synthetic ownership regressions for unequal-width option drawings."""
import unittest

from importers.cambridge.mcq_layout import graphic_blocks


class ChoiceArtworkGrowthTests(unittest.TestCase):
    def figures(self, boxes):
        markers = {key: (i, (x - 3, 0, x + 3, 10))
                   for i, (key, x) in enumerate(zip("ABCD", (30, 100, 170, 240)))}
        paths = [{"bbox": box, "type": "f", "items": []} for box in boxes]
        return graphic_blocks((0, 0, 310, 100), paths, [], markers, True)

    def test_long_drawings_cross_nominal_columns_without_clipping(self):
        boxes = [(15, 20, 45, 55), (55, 30, 145, 40),
                 (160, 25, 180, 50), (195, 20, 300, 60)]
        figures = self.figures(boxes)
        self.assertEqual([(f.choice, f.box) for f in figures], list(zip("ABCD", boxes)))

    def test_nearby_disconnected_detail_stays_with_its_drawing(self):
        boxes = [(15, 20, 45, 55), (55, 30, 145, 40),
                 (160, 25, 180, 50), (195, 20, 285, 60), (289, 25, 300, 55)]
        figures = self.figures(boxes)
        self.assertEqual(len(figures), 4)
        self.assertEqual(figures[-1].box, (195, 20, 300, 60))

    def test_extra_unassociated_cluster_keeps_existing_fallback(self):
        figures = self.figures([(15, 20, 45, 55), (55, 30, 145, 40),
                                (160, 25, 180, 50), (195, 20, 260, 60), (280, 20, 300, 40)])
        self.assertEqual(len(figures), 4)
        self.assertEqual(figures[1].box[2], 135)


if __name__ == "__main__":
    unittest.main()
