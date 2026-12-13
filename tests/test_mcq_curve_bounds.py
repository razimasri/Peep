"""Control points may overshoot the visible nerve-cell-style artwork."""
import unittest

from importers.cambridge.mcq_layout import graphic_blocks


class CurveBoundsTests(unittest.TestCase):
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
