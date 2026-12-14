"""Control points may overshoot the visible nerve-cell-style artwork."""
import unittest
import pymupdf

from importers.cambridge.mcq_layout import graphic_blocks, path_bounds


class CurveBoundsTests(unittest.TestCase):
    def test_stroke_width_is_included_in_figure_bounds(self):
        path = {"bbox": (20, 20, 80, 80), "type": "fs", "width": 2, "items": []}
        self.assertEqual(path_bounds(path), (19, 19, 81, 81))
        self.assertEqual(graphic_blocks((0, 0, 100, 100), [path], [], {}, False)[0].box,
                         (19, 19, 81, 81))

    def test_compound_path_includes_line_endpoint_missing_from_reported_bounds(self):
        path = {"bbox": (20, 20, 80, 80), "type": "s", "items": [
            ("c", pymupdf.Point(20, 40), pymupdf.Point(30, 20),
             pymupdf.Point(60, 20), pymupdf.Point(80, 40)),
            ("l", pymupdf.Point(50, 75), pymupdf.Point(50, 95)),
        ]}
        self.assertEqual(path_bounds(path), (20, 20, 80, 95))
        self.assertEqual(graphic_blocks((0, 0, 100, 120), [path], [], {}, False)[0].box,
                         (20, 20, 80, 95))

    def figures(self, box):
        return graphic_blocks((40, 60, 555, 420),
                              [{"bbox": box, "type": "f", "items": []}], [], {}, False)

    def test_control_point_above_question_does_not_discard_drawing(self):
        figures = self.figures((65, 54, 502, 272))
        self.assertEqual(len(figures), 1)
        self.assertEqual(figures[0].box, (65, 60, 502, 272))

    def test_drawing_centred_in_previous_question_is_excluded(self):
        self.assertEqual(self.figures((65, 5, 502, 80)), [])


if __name__ == "__main__":
    unittest.main()
