"""Font evidence survives canonical extraction, with semantic text untouched."""
import unittest
from importers.text_styles import capture_typography


def span(text, font='Arial', flags=0):
    return {'text': text, 'font': font, 'flags': flags, 'size': 11, 'bbox': [0, 0, 100, 11]}


class TextStylesTests(unittest.TestCase):
    def test_source_spans_and_mixed_emphasis(self):
        raw = [span('(a) Give '), span('three', 'Arial-Bold', 16), span(' examples.')]
        source, styles = capture_typography([('1', {'spans': raw})], 'Give three examples.')
        self.assertEqual(source[1]['font'], 'Arial-Bold')
        self.assertEqual(source[0]['text'], '(a) Give ')
        self.assertEqual(''.join(r['text'] for r in styles[0]['runs']), 'Give three examples.')
        self.assertTrue(next(r for r in styles[0]['runs'] if r['text'] == 'three')['bold'])

    def test_code_and_italic(self):
        _, styles = capture_typography([('1', {'spans': [span('01     INPUT X', 'Courier', 8)]})], '01     INPUT X')
        self.assertTrue(all(r.get('monospace') for r in styles[0]['runs']))
        _, styles = capture_typography([('1', {'spans': [span('italic', 'Arial-Italic', 2)]})], 'italic')
        self.assertTrue(styles[0]['runs'][0]['italic'])

    def test_math_offsets_and_soft_breaks(self):
        lines = [('1', {'spans': [span('Find x value', 'Arial-Bold', 16)]}),
                 ('2', {'spans': [span('now.')]})]
        _, styles = capture_typography(lines, 'Find x value\nnow.', [(5, 6, 'x', None, None, None)])
        self.assertIn(' value now.', [s['text'] for s in styles])
        self.assertIn(' value\nnow.', [s['text'] for s in styles])
        self.assertNotIn('x', [s['text'] for s in styles])

    def test_unmatched_or_unknown_evidence_is_not_invented(self):
        self.assertEqual(capture_typography([], 'new text')[1], [{'text': 'new text', 'runs': [{'text': 'new text'}]}])
        source, styles = capture_typography([('1', {'spans': [span('anonymous', 'AllAndNone', 4)]})], 'anonymous')
        self.assertEqual(source[0]['font'], 'AllAndNone')
        self.assertFalse(styles[0]['runs'][0]['bold'])


if __name__ == '__main__':
    unittest.main()
