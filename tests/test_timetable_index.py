import unittest

from tools.index_cambridge_timetables import merge, observations


class TimetableIndexTests(unittest.TestCase):
    def pages(self, year, label):
        return [f'Cambridge Final Exam Timetable June {year}\nAdministrative zone 3 (UK)\nVersion 1',
                f'Syllabus/Component\nCode\nDuration\nSession\nIG\nExample ({label})\n0123/01\n1h 30m\nAM',
                'Syllabus/Component\nCode\nDuration\nDate\nExample\n0123/01']

    def test_historical_labels_are_scoped_and_reimport_is_idempotent(self):
        index = {'0123': {'editions': [], 'timetable_observations': []}}
        for year, label in [(2027, 'Practical'), (2010, 'Listening'), (2010, 'Listening')]:
            merge(index, observations(self.pages(year, label), f'{year}.pdf', '2026-12-14'))
        rows = index['0123']['timetable_observations']
        self.assertEqual([(o['exam_year'], o['component_descriptor']) for o in rows],
                         [(2027, 'Practical'), (2010, 'Listening')])
        self.assertEqual(rows[1]['component_code'], '01')
        self.assertEqual(rows[1]['source']['pdf_page'], 2)
        self.assertEqual(rows[1]['region'], 'UK')
        self.assertFalse(index['0123']['editions'])

    def test_conflicting_indexes_stop_the_import(self):
        pages = self.pages(2027, 'Core')
        pages[-1] = pages[-1].replace('0123/01', '0123/02')
        with self.assertRaisesRegex(ValueError, 'disagree'):
            observations(pages, 'test.pdf', '2026-12-14')
