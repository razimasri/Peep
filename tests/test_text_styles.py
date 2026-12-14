"""Font evidence survives canonical extraction, with semantic text untouched."""
import unittest
import sys
from io import BytesIO
from pathlib import Path
import pymupdf
import pdfplumber
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'benchmark'))
from importers.cambridge.evidence import fixed_pitch_evidence, page_evidence
from importers.text_styles import capture_typography


def span(text, font='Arial', flags=0):
    return {'text': text, 'font': font, 'flags': flags, 'size': 11, 'bbox': [0, 0, 100, 11]}


class TextStylesTests(unittest.TestCase):
    def test_source_text_matrix_preserves_shear_without_inventing_it(self):
        with pymupdf.open() as pdf:
            page = pdf.new_page()
            point = pymupdf.Point(80, 80)
            page.insert_text(point, '10', morph=(point, pymupdf.Matrix(1, 0, .6, 1, 0, 0)))
            page.insert_text((80, 110), 'ordinary')
            data = pdf.tobytes()
        with pymupdf.open(stream=data, filetype='pdf') as pdf, pdfplumber.open(BytesIO(data)) as plumber:
            lines = list(page_evidence(pdf[0], plumber.pages[0])['lines'].values())
        tilted, ordinary = lines
        matrix = tilted['spans'][0]['text_matrix']
        self.assertAlmostEqual(matrix[2] / matrix[3], .6, places=2)
        self.assertAlmostEqual(ordinary['spans'][0]['text_matrix'][2], 0)
        evidence, _ = capture_typography([('1', tilted)], '10')
        self.assertEqual(evidence[0]['text_matrix'], matrix)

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

    def test_generic_families_preserve_mixed_spans_and_unknowns(self):
        raw = [span('Sans ', 'Arial'), span('serif ', 'TimesNewRoman', 4),
               span('code ', 'Courier', 8), span('unknown', 'Anonymous')]
        _, styles = capture_typography([('1', {'spans': raw})], 'Sans serif code unknown')
        runs = styles[0]['runs']
        self.assertEqual([r.get('font_family') for r in runs],
                         ['sans-serif', 'serif', 'monospace', None])

    def test_anonymous_fixed_pitch_from_pdf_glyphs_and_split_symbols(self):
        with pymupdf.open() as pdf:
            page = pdf.new_page()
            page.insert_text((50, 50), '08     INPUT Items[Count]', fontname='cour')
            page.insert_text((50, 80), 'A proportional sentence varies widely.', fontname='helv')
            lines = list(page_evidence(page)['lines'].values())
        code, prose = lines
        self.assertIsNotNone(code['spans'][0].get('fixed_pitch'))
        self.assertNotIn('fixed_pitch', prose['spans'][0])
        # Reproduce a merged anonymous font and a short, separate symbol span.
        first = code['spans'][0]
        first['font'] = 'AllAndNone'
        symbol = span(' <- 2', 'AllAndNone', 4)
        code['spans'].append(symbol)
        text = first['text'] + symbol['text']
        evidence, mappings = capture_typography([('1', code)], text)
        self.assertIn('fixed_pitch', evidence[0])
        self.assertTrue(mappings[0]['code_line'])
        self.assertTrue(all(run.get('monospace') for run in mappings[0]['runs']))
        self.assertEqual(''.join(run['text'] for run in mappings[0]['runs']), text)
        self.assertEqual(fixed_pitch_evidence([{'c': 'x', 'origin': (i, 0)} for i in range(20)]), None)

    def test_uneven_or_insufficient_glyph_origins_do_not_imply_fixed_width(self):
        chars = [{'c': c, 'origin': (x, 0)} for c, x in zip('abcdefghi', (0, 2, 6, 7, 11, 13, 18, 20, 25))]
        self.assertIsNone(fixed_pitch_evidence(chars))
        self.assertIsNone(fixed_pitch_evidence(chars[:5]))
        numeric = [{'c': c, 'origin': (i * 6, 0)} for i, c in enumerate('1234567890')]
        self.assertIsNone(fixed_pitch_evidence(numeric))

    def test_font_change_does_not_by_itself_mean_fixed_width(self):
        raw = [span('Body text ', 'Arial'), span('a different face', 'Georgia')]
        _, mappings = capture_typography([('1', {'spans': raw})], 'Body text a different face')
        self.assertEqual([r.get('font_family') for r in mappings[0]['runs']], ['sans-serif', 'serif'])
        self.assertFalse(mappings[0].get('code_line', False))
        self.assertFalse(any(r.get('monospace') for r in mappings[0]['runs']))

    def test_distinct_unknown_faces_remain_distinct_in_canonical_runs(self):
        raw = [span('First ', 'UnknownFaceOne'), span('second', 'UnknownFaceTwo')]
        evidence, mappings = capture_typography([('1', {'spans': raw})], 'First second')
        self.assertEqual([r['source_font'] for r in mappings[0]['runs']],
                         ['UnknownFaceOne', 'UnknownFaceTwo'])
        self.assertEqual([s['font'] for s in evidence], ['UnknownFaceOne', 'UnknownFaceTwo'])
        self.assertTrue(all('font_family' not in r for r in mappings[0]['runs']))

    def test_unmatched_or_unknown_evidence_is_not_invented(self):
        self.assertEqual(capture_typography([], 'new text')[1], [{'text': 'new text', 'runs': [{'text': 'new text'}]}])
        source, styles = capture_typography([('1', {'spans': [span('anonymous', 'AllAndNone', 4)]})], 'anonymous')
        self.assertEqual(source[0]['font'], 'AllAndNone')
        self.assertFalse(styles[0]['runs'][0]['bold'])
        self.assertNotIn('font_family', styles[0]['runs'][0])


if __name__ == '__main__':
    unittest.main()
