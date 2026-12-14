import json
from pathlib import Path
import sys
import unittest

import pymupdf

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'benchmark'))
from importers.cambridge.evidence import page_evidence
from importers.cambridge.mark_scheme import extract_scheme
from importers.cambridge.mcq_layout import scheme_rows
from importers.cambridge.cambridge import get_elements, question_markers
from importers.pdf_structure import content_lines, tagged_rows, visible_drawings
from importers.browser_api import extract_document
from tagged_pdf import tagged_scheme_pdf, tagged_question_pdf


class PDFStructureTests(unittest.TestCase):
    def test_fully_clipped_paths_are_not_considered_visible_drawings(self):
        rect = pymupdf.Rect
        class Page:
            def get_drawings(self, extended=False):
                paths = [
                    {"type": "s", "seqno": 1, "rect": rect(10, 10, 20, 10), "width": 1, "level": 1},
                    {"type": "s", "seqno": 2, "rect": rect(90, 90, 110, 90), "width": 1, "level": 1},
                    {"type": "s", "seqno": 3, "rect": rect(110, 110, 120, 120), "width": 1, "level": 1},
                    {"type": "s", "seqno": 4, "rect": rect(110, 110, 120, 120), "width": 1, "level": 0},
                ]
                return ([{"type": "clip", "level": 0, "scissor": rect(0, 0, 100, 100)}, *paths]
                        if extended else paths)
        self.assertEqual([p["seqno"] for p in visible_drawings(Page())], [1, 2, 4])

    def test_tagged_table_overrides_staggered_geometry_and_keeps_source(self):
        with pymupdf.open(stream=tagged_scheme_pdf(), filetype='pdf') as pdf:
            data = page_evidence(pdf[0])
        self.assertEqual(data['pdf_structure']['status'], 'available')
        self.assertEqual(len(tagged_rows(data)), 3)
        result = extract_scheme([data])
        self.assertEqual([(e['printed_label'], e['answer_text'], e['maximum_marks']) for e in result['entries']],
                         [('1', 'A', 1), ('2', 'method result', 2)])
        self.assertTrue(all(e['rules']['source']['method'] == 'pdf_structure' for e in result['entries']))
        self.assertEqual([(n, a, m) for n, a, m, ids in scheme_rows(data)], [('1', 'A', 1)])
        body = '\n'.join(l['text'] for l in content_lines(data['lines']).values())
        self.assertNotIn('Repeated page', body)
        self.assertIn('Meaningful unclassified artifact', body)
        self.assertIn('Useful ordinary paragraph', body)
        source = '\n'.join(l['text'] for l in data['lines'].values())
        self.assertIn('Repeated page footer', source)
        owned = {k for e in result['entries'] for k in e['rules']['source']['line_ids']}
        unassigned = set(result['unassigned'][0]['line_ids'])
        self.assertEqual(owned | unassigned, set(data['lines']))
        self.assertFalse(owned & unassigned)

    def test_tags_and_excluded_source_persist_in_api(self):
        result = extract_document(tagged_scheme_pdf(), '0654_s25_ms_32.pdf')
        self.assertNotEqual(result['status'], 'failed', result.get('errors'))
        metadata = json.loads(result['records']['document'][0]['metadata_json'])
        self.assertIn('Repeated page footer', json.dumps(metadata['pdf_structure']))
        self.assertIn('pdf_structure', result['runs'][0]['components'])
        self.assertNotIn('Repeated page footer', result['records']['mark_scheme'][0]['general_guidance'])

    def test_untagged_fallback_is_unchanged(self):
        with pymupdf.open() as pdf:
            page = pdf.new_page()
            page.insert_text((50, 100), 'Ordinary content and footer')
            data = page_evidence(page)
        self.assertNotIn('pdf_structure', data)
        self.assertEqual(content_lines(data['lines']), data['lines'])

    def test_unbalanced_tags_do_not_remove_content(self):
        with pymupdf.open(stream=tagged_scheme_pdf(), filetype='pdf') as pdf:
            page = pdf[0]
            stream = page.get_contents()[-1]
            pdf.update_stream(stream, b'/Artifact <</Type /Pagination /Subtype /Footer>> BDC\n' + pdf.xref_stream(stream))
            data = page_evidence(page)
            self.assertEqual(data['pdf_structure']['status'], 'unresolved')
            self.assertEqual(content_lines(data['lines']), data['lines'])

    def test_rotation_and_crop_match_native_coordinates(self):
        with pymupdf.open(stream=tagged_scheme_pdf(), filetype='pdf') as pdf:
            page = pdf[0]
            page.set_cropbox(pymupdf.Rect(10, 20, 580, 820))
            page.set_rotation(90)
            data = page_evidence(page)
            body = '\n'.join(l['text'] for l in content_lines(data['lines']).values())
            self.assertNotIn('Repeated page', body)

    def test_nested_named_pagination_properties(self):
        with pymupdf.open() as pdf:
            page = pdf.new_page()
            page.insert_text((50, 100), 'Nested heading')
            stream = page.get_contents()[-1]
            resource = pdf.xref_get_key(page.xref, 'Resources')[1].split()[0]
            pdf.xref_set_key(int(resource), 'Properties', '<</PageHeader <</Type /Pagination /Subtype /Header>>>>')
            pdf.update_stream(stream, b'/Artifact /PageHeader BDC /Span BMC\n' + pdf.xref_stream(stream) + b'\nEMC EMC')
            data = page_evidence(page)
            self.assertEqual(content_lines(data['lines']), {})
            self.assertEqual(len(data['lines']), 1)

    def test_form_mcids_do_not_acquire_page_tree_ownership(self):
        with pymupdf.open(stream=tagged_scheme_pdf(), filetype='pdf') as source, pymupdf.open() as target:
            page = target.new_page(width=595, height=842)
            page.show_pdf_page(page.rect, source, 0)
            data = page_evidence(page)
            self.assertEqual(tagged_rows(data), [])
            self.assertEqual(data['pdf_structure']['status'], 'available')
            body = '\n'.join(l['text'] for l in content_lines(data['lines']).values())
            self.assertNotIn('Repeated page', body)
            self.assertIn('method result', body)

    def test_tagged_header_cannot_become_a_question_marker(self):
        class NoTables:
            def find_tables(self, table_settings=None):
                return []
        with pymupdf.open() as pdf:
            page = pdf.new_page()
            page.insert_text((49.5, 100), '99', fontname='hebo')
            stream = page.get_contents()[-1]
            pdf.update_stream(stream, b'/Artifact <</Type /Pagination /Subtype /Header>> BDC\n' + pdf.xref_stream(stream) + b'\nEMC')
            page.insert_text((49.5, 200), '1', fontname='hebo')
            page.insert_text((70, 200), 'Question content')
            data = page_evidence(page)
            *_, spans = get_elements(page, NoTables(), data)
            self.assertEqual([s['text'] for s in question_markers(spans)], ['1'])

    def test_tagged_footer_number_does_not_create_a_question(self):
        result = extract_document(tagged_question_pdf(), '0654_m25_qp_12.pdf')
        self.assertNotEqual(result['status'], 'failed', result.get('errors'))
        self.assertEqual(len(result['questions']), 1)
        self.assertEqual(len(result['records']['question']), 1)


if __name__ == '__main__':
    unittest.main()
