"""Shared historical font and raster-paint regressions, without corpus PDFs."""
from pathlib import Path
import sys
import unittest
from unittest.mock import Mock
from xml.etree import ElementTree as ET

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'benchmark'))
from importers.cambridge.cambridge import question_markers
from importers.cambridge.mcq_layout import choice_markers, question_lines
from pdf_vectors import vector_page
from retained_svg import Raster, capture_region
from importers.cambridge.written_layout import WrittenLayout
from importers.browser_api import extract_document
from importers.cambridge.evidence import split_offset_digits
from synthetic_paper import question_pdf, written_pdf, scheme_pdf
import pymupdf


def line(text, x, y, flags=4):
    span = dict(text=text, bbox=(x, y, x + 7, y + 11), flags=flags, size=11, font='Arial')
    return dict(text=text, bbox=span['bbox'], spans=[span])


class HistoricalExtractionTests(unittest.TestCase):
    def test_offset_digits_are_separate_source_lines(self):
        item = line('00', 10, 20)
        chars = [{'c': '0', 'bbox': (10, 20, 16, 31), 'origin': (10, 28)},
                 {'c': '0', 'bbox': (18, 28, 24, 39), 'origin': (18, 36)}]
        pieces = split_offset_digits(item, chars)
        self.assertEqual([p['text'] for p in pieces], ['0', '0'])
        self.assertEqual([p['bbox'] for p in pieces], [(10, 20, 16, 31), (18, 28, 24, 39)])
        chars[1]['origin'] = (18, 29)
        self.assertEqual(split_offset_digits(item, chars), [item])

    def test_rotated_mcq_keeps_content_and_original_orientation(self):
        data = question_pdf(artwork=True)
        expected = extract_document(data, '0654_m25_qp_12.pdf')
        self.assertEqual(expected['status'], 'succeeded', expected['errors'])
        for rotation in (90, 180, 270):
            with self.subTest(rotation=rotation), pymupdf.open(stream=data, filetype='pdf') as pdf:
                for page in pdf:
                    page.set_rotation(rotation)
                rotated = pdf.tobytes()
            actual = extract_document(rotated, '0654_m25_qp_12.pdf')
            self.assertEqual(actual['status'], 'succeeded', actual['errors'])
            for table in ('question_part', 'question_choice', 'content_block', 'content_math', 'figure_replay'):
                self.assertEqual(expected['records'][table], actual['records'][table], table)
            self.assertEqual({p['rotation'] for p in actual['records']['document_page']}, {rotation})
            self.assertEqual([(p['width_pt'], p['height_pt']) for p in actual['records']['document_page']],
                             [(p['width_pt'], p['height_pt']) for p in expected['records']['document_page']])

    def test_rotated_written_page_does_not_reject_capture(self):
        data = written_pdf()
        expected = extract_document(data, '0654_s25_qp_32.pdf')
        with pymupdf.open(stream=data, filetype='pdf') as pdf:
            pdf[1].set_rotation(90)
            rotated = pdf.tobytes()
        actual = extract_document(rotated, '0654_s25_qp_32.pdf')
        self.assertEqual(actual['status'], expected['status'], actual['errors'])
        self.assertEqual(actual['records']['question_part'], expected['records']['question_part'])
        self.assertEqual(actual['records']['content_block'], expected['records']['content_block'])

    def test_rotated_scheme_does_not_reject_the_question_paper(self):
        with pymupdf.open(stream=scheme_pdf(), filetype='pdf') as pdf:
            for page in pdf:
                page.set_rotation(90)
            scheme = pdf.tobytes()
        result = extract_document(question_pdf(), '0654_m25_qp_12.pdf', scheme_data=scheme,
                                  scheme_filename='0654_m25_ms_12.pdf')
        self.assertEqual(result['status'], 'succeeded', result['errors'])
        self.assertEqual([r['answer_text'] for r in result['records']['mark_entry']], ['B'])

    def test_separate_mark_allocations_in_one_part_are_added(self):
        lines = {0: line('1 Explain.', 49.6, 65), 1: line('[1]', 530, 100),
                 2: line('Describe.', 113, 125), 3: line('[2]', 530, 150)}
        model = WrittenLayout()
        model.page(1, dict(lines=lines, width=595, height=842), {})
        self.assertEqual(model.parts['1', ''].marks, 3)

    def test_number_gutter_does_not_require_font_weight(self):
        lines = {1: line('1', 49.6, 65), 2: line('2', 113, 90), 3: line('3', 49.6, 320)}
        markers = question_markers([v['spans'][0] for v in lines.values()])
        self.assertEqual([m['text'] for m in markers], ['1', '3'])
        self.assertEqual(list(question_lines(lines, (40, 60, 555, 300), markers[0])), [2])

    def test_weightless_choices_ignore_unaligned_diagram_letters(self):
        lines = {i: line(key, 70 + i * 100, 280) for i, key in enumerate('ABCD')}
        lines[5] = line('A', 244, 118)
        lines[6] = line('A', 346, 118)
        self.assertEqual(set(choice_markers(lines)), set('ABCD'))
        self.assertEqual(choice_markers(lines)['A'][0], 0)

    def test_many_carbon_labels_do_not_hide_a_unique_choice_column(self):
        lines = {i: line(key, 82, 280 + i * 21) for i, key in enumerate('ABCD')}
        lines.update({i + 4: line('C', 180 + (i % 4) * 25, 100 + (i // 4) * 20) for i in range(24)})
        self.assertEqual(set(choice_markers(lines)), set('ABCD'))
        self.assertEqual(choice_markers(lines)['C'][0], 2)

    def test_bold_choices_survive_repeated_regular_diagram_letters(self):
        lines = {i: line(key, 70 + i * 100, 280, 20) for i, key in enumerate('ABCD')}
        lines[5] = line('C', 244, 118)
        self.assertEqual(set(choice_markers(lines)), set('ABCD'))

    def test_overprinted_bold_choice_is_one_marker(self):
        lines = {0: line('A', 100, 100, 20), 1: line('B', 130, 130, 20),
                 2: line('C', 100, 160, 20), 3: line('D', 70, 130, 20),
                 4: line('B', 130, 130, 20)}
        self.assertEqual(set(choice_markers(lines)), set('ABCD'))
        lines[4] = line('B', 140, 130, 20)
        self.assertNotIn('B', choice_markers(lines))

    def test_ambiguous_weightless_sets_require_review(self):
        lines = {i: line(key, 70 + i * 100, 280) for i, key in enumerate('ABCD')}
        lines.update({i + 4: line(key, 70 + i * 100, 320) for i, key in enumerate('ABCD')})
        self.assertEqual(choice_markers(lines), {})

    def test_legacy_control_references_in_text_do_not_break_artwork(self):
        page = Mock()
        page.get_svg_image.return_value = '<svg><text><tspan>&#x0013;</tspan></text><path d="M 1 1 L 2 2"/></svg>'
        self.assertEqual([n.tag for n in vector_page(page)], ['path'])

    def test_reused_image_keeps_placement_and_manifest(self):
        root = ET.fromstring('<svg xmlns:xlink="http://www.w3.org/1999/xlink"><defs><image id="im" width="10" height="5"/></defs><use xlink:href="#im" x="20" y="30"/></svg>')
        raster = Raster((20, 30, 30, 35), b'one', 'image/png')
        svg, paints = capture_region(root, (19, 29, 31, 36), [raster])
        self.assertIsNotNone(svg)
        self.assertEqual([p['kind'] for p in paints], ['raster'])
        self.assertEqual(paints[0]['source_bounds'], list(raster.box))

    def test_full_paint_bounds_match_clipped_evidence(self):
        root = ET.fromstring('<svg><image x="10" y="20" width="40" height="20"/></svg>')
        raster = Raster((15, 22, 35, 30), b'one', 'image/png', (10, 20, 50, 40))
        svg, paints = capture_region(root, (10, 20, 50, 40), [raster])
        self.assertIsNotNone(svg)
        self.assertEqual(paints[0]['source_bounds'], list(raster.box))

    def test_nearby_distinct_images_use_closest_source_geometry(self):
        root = ET.fromstring('<svg><image x="10" y="20" width="10" height="5"/></svg>')
        first = Raster((10, 20, 20, 25), b'one', 'image/png')
        second = Raster((10.8, 20, 20.8, 25), b'two', 'image/png')
        svg, paints = capture_region(root, (9, 19, 22, 26), [first, second])
        self.assertEqual(len(paints), 1)
        self.assertIn(first.uri().encode(), svg)
        self.assertNotIn(second.uri().encode(), svg)


if __name__ == '__main__':
    unittest.main()
