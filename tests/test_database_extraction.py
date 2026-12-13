"""SQLite is sufficient for diagnostics, incremental capture and maintenance."""
from contextlib import closing
import json
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
import unittest

from importers.browser_api import extract_document
from importers.library import append_import, document_result
from importers.maintenance import scan, record_failure
from unittest.mock import patch
from dataclasses import replace
from synthetic_paper import question_pdf, scheme_pdf

SCHEMA = Path(__file__).resolve().parents[1] / 'schema/question_bank.sql'


class DatabaseExtractionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.qp = question_pdf()
        cls.result = extract_document(cls.qp, '0654_m25_qp_12.pdf')

    def bank(self):
        conn = sqlite3.connect(':memory:')
        self.addCleanup(conn.close)
        conn.executescript(SCHEMA.read_text(encoding='utf-8'))
        return conn

    def sources(self, result):
        return [{'sha256': r['sha256']} for r in result['records']['local_file'] if r['media_type'] == 'application/pdf']

    def test_incremental_scheme_reads_sqlite_without_snapshot_files(self):
        conn = self.bank()
        with conn:
            append_import(conn, self.result['records'], self.sources(self.result), record_times=self.result['record_times'])
        doc = conn.execute('SELECT id FROM document').fetchone()[0]
        before = conn.serialize()
        prior = document_result(before, doc)
        self.assertEqual(before, conn.serialize())
        self.assertFalse(prior['assets'])
        self.assertTrue(all(r['raw_snapshot_file_id'] is None for r in prior['records']['extraction_run']))
        result = extract_document(self.qp, '0654_m25_qp_12.pdf', scheme_data=scheme_pdf(),
                                  scheme_filename='0654_m25_ms_12.pdf', prior_result=prior, scheme_pipeline='mark_scheme')
        self.assertEqual(result['status'], 'succeeded', result['errors'])
        with conn:
            append_import(conn, result['records'], self.sources(result), prior_records=prior['records'], record_times=result['record_times'])
        self.assertEqual(conn.execute('SELECT count(*) FROM question').fetchone(), (1,))
        self.assertEqual(conn.execute('SELECT answer_text FROM mark_entry').fetchone(), ('B',))
        self.assertFalse(conn.execute("SELECT 1 FROM local_file WHERE relative_path LIKE 'extractions/%'").fetchall())
        self.assertFalse(conn.execute('PRAGMA foreign_key_check').fetchall())

    def test_legacy_snapshot_is_preserved_but_not_needed(self):
        conn = self.bank()
        legacy = dict(sha256='a' * 64, relative_path='extractions/legacy.json', media_type='application/json', byte_count=10)
        with conn:
            append_import(conn, self.result['records'], self.sources(self.result))
            cursor = conn.execute('INSERT INTO local_file(sha256,relative_path,media_type,byte_count) VALUES (?,?,?,?)',
                                  tuple(legacy[k] for k in ('sha256', 'relative_path', 'media_type', 'byte_count')))
            conn.execute('UPDATE extraction_run SET raw_snapshot_file_id=?', (cursor.lastrowid,))
        prior = document_result(conn.serialize(), 1)
        self.assertFalse(any(f['relative_path'].endswith('.json') for f in prior['records']['local_file']))
        self.assertEqual(conn.execute('SELECT raw_snapshot_file_id FROM extraction_run').fetchone()[0],
                         conn.execute("SELECT id FROM local_file WHERE relative_path='extractions/legacy.json'").fetchone()[0])

    def test_partial_capture_remains_discoverable_after_component_improvement(self):
        from importers.extraction_versions import COMPONENTS
        conn = self.bank()
        with conn:
            append_import(conn, self.result['records'], self.sources(self.result))
            conn.execute("UPDATE extraction_run SET state='needs_review', diagnostics_json='[{\"reason\":\"incomplete choices\"}]'")
        self.assertEqual(document_result(conn.serialize(), 1)['status'], 'needs_review')
        with patch.dict(COMPONENTS, mcq_layout=replace(COMPONENTS['mcq_layout'], version=COMPONENTS['mcq_layout'].version + 1)):
            candidate = scan(conn)[0]
            self.assertIn('mcq_layout', candidate['components'])
            self.assertFalse(candidate['failure'])

    def test_failed_capture_is_durable_and_can_get_first_questions(self):
        conn = self.bank()
        source = dict(sha256=self.result['source_sha256'], relative_path='originals/0654_m25_qp_12.pdf',
                      media_type='application/pdf', byte_count=len(self.qp), name='0654_m25_qp_12.pdf',
                      kind='question_paper', intake={})
        with conn:
            append_import(conn, None, [source], failure=dict(importer_name='cambridge-heuristic-mcq',
                          diagnostics=[{'reason': 'No questions detected'}], configuration={'edition': [2025, 2025]}))
        candidate = scan(conn)[0]
        self.assertEqual(candidate['pipeline'], 'mcq')
        self.assertEqual(json.loads(conn.execute('SELECT diagnostics_json FROM extraction_run').fetchone()[0])[0]['reason'], 'No questions detected')
        with conn:
            record_failure(conn, candidate, state='running')
            append_import(conn, self.result['records'], self.sources(self.result), maintenance=candidate)
        self.assertEqual(conn.execute('SELECT count(*) FROM question').fetchone(), (1,))
        self.assertEqual(conn.execute('SELECT state FROM extraction_run ORDER BY id').fetchall(), [('failed',), ('succeeded',)])
        self.assertEqual(scan(conn), [])
        self.assertFalse(conn.execute('PRAGMA foreign_key_check').fetchall())

    def test_scheme_maintenance_uses_current_database_question_revision(self):
        conn = self.bank()
        ms = scheme_pdf()
        pair = extract_document(self.qp, '0654_m25_qp_12.pdf', scheme_data=ms, scheme_filename='0654_m25_ms_12.pdf')
        with conn:
            append_import(conn, pair['records'], self.sources(pair))
            conn.execute("UPDATE extraction_run SET components_json='{}'")
        qp = next(c for c in scan(conn) if c['kind'] == 'question_paper')
        with conn:
            append_import(conn, self.result['records'], self.sources(self.result), maintenance=qp)
        prior = document_result(conn.serialize(), qp['document_id'])
        self.assertEqual(len(prior['records']['question_revision']), 1)
        self.assertEqual(prior['records']['question_revision'][0]['revision_number'], 2)
        result = extract_document(self.qp, '0654_m25_qp_12.pdf', scheme_data=ms,
                                  scheme_filename='0654_m25_ms_12.pdf', prior_result=prior, scheme_pipeline='mark_scheme')
        self.assertEqual(result['status'], 'succeeded', result['errors'])
        candidate = next(c for c in scan(conn) if c['kind'] == 'mark_scheme')
        with conn:
            append_import(conn, result['records'], self.sources(result), prior_records=prior['records'], maintenance=candidate)
        self.assertEqual(scan(conn), [])
        self.assertEqual(conn.execute('SELECT count(*) FROM question_revision').fetchone(), (2,))
        self.assertFalse(conn.execute('PRAGMA foreign_key_check').fetchall())

    def test_native_folder_writes_sources_and_assets_only(self):
        from importers.library_folder import add_paper
        with TemporaryDirectory() as temporary:
            folder = Path(temporary)
            (folder / 'database').mkdir()
            with closing(sqlite3.connect(folder / 'database/bank.sqlite')) as conn:
                conn.executescript(SCHEMA.read_text(encoding='utf-8'))
            source = folder / '0654_m25_qp_12.pdf'
            source.write_bytes(self.qp)
            add_paper(folder, source)
            self.assertFalse(list((folder / 'repository').rglob('*.json')))
            self.assertEqual(source.read_bytes(), self.qp)

    def test_asset_projection_preserves_versions_and_run_times(self):
        qp = question_pdf(artwork=True)
        original = extract_document(qp, '0654_m25_qp_12.pdf')
        conn = self.bank()
        with conn:
            append_import(conn, original['records'], self.sources(original), record_times=original['record_times'])
        prior = document_result(conn.serialize(), 1)
        self.assertTrue(prior['assets'])
        assets = {a['path']: a for a in original['assets']}
        for asset in prior['assets']:
            asset['base64'] = assets[asset['path']]['base64']
        result = extract_document(qp, '0654_m25_qp_12.pdf', scheme_data=scheme_pdf(),
                                  scheme_filename='0654_m25_ms_12.pdf', prior_result=prior, scheme_pipeline='mark_scheme')
        if result['status'] == 'failed':
            self.fail(result['errors'])
        self.assertEqual(prior['records']['extraction_run'][0]['components_json'], original['records']['extraction_run'][0]['components_json'])
        self.assertEqual(result['record_times']['extraction_run']['1'], prior['record_times']['extraction_run']['1'])

    def test_native_failure_preserves_source_and_database_diagnostics(self):
        from importers.library_folder import add_paper
        with TemporaryDirectory() as temporary:
            folder = Path(temporary)
            (folder / 'database').mkdir()
            database = folder / 'database/bank.sqlite'
            with closing(sqlite3.connect(database)) as conn:
                conn.executescript(SCHEMA.read_text(encoding='utf-8'))
            source = folder / '0654_m25_qp_12.pdf'
            source.write_bytes(self.qp)
            with patch('importers.library_folder.extract_document', return_value={
                    'status': 'failed', 'errors': [{'message': 'Synthetic extraction failure'}]}):
                with self.assertRaisesRegex(ValueError, 'Synthetic extraction failure'):
                    add_paper(folder, source)
            with closing(sqlite3.connect(database)) as conn:
                self.assertEqual(conn.execute('SELECT state FROM extraction_run').fetchone(), ('failed',))
                self.assertEqual(scan(conn)[0]['pipeline'], 'mcq')
                relative = conn.execute('SELECT relative_path FROM local_file').fetchone()[0]
                self.assertEqual((folder / 'repository' / relative).read_bytes(), self.qp)
            self.assertEqual(source.read_bytes(), self.qp)


if __name__ == '__main__':
    unittest.main()
