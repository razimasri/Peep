"""Focused Whiskers safety, scheduling and durable replacement checks."""
from contextlib import closing
import json
from pathlib import Path
import sqlite3
import unittest
from unittest.mock import patch
from importers.browser_api import extract_document
from importers.extraction_versions import COMPONENTS
from importers.library import LibrarySession, append_import, prepare_image
from importers.maintenance import scan, record_failure, plan_image, current_candidate
from synthetic_paper import question_pdf, scheme_pdf, written_pdf
from test_scheme_lifecycle import structured_question_pdf, historical_scheme_pdf
from tagged_pdf import tagged_question_pdf

SCHEMA = Path(__file__).resolve().parents[1] / 'schema/question_bank.sql'


class MaintenanceTests(unittest.TestCase):
    def test_newer_year_precedes_old_access_and_revision_distance(self):
        conn, _ = self.bank()
        old = scan(conn)[0]
        with conn:
            file = conn.execute("INSERT INTO local_file(sha256,relative_path,media_type,byte_count) VALUES (?,?,?,?)",
                                ('a' * 64, 'newer.pdf', 'application/pdf', 1)).lastrowid
            doc = conn.execute("INSERT INTO document(file_id,kind,original_filename) VALUES (?,'question_paper','0654_m26_qp_12.pdf')", (file,)).lastrowid
            paper = conn.execute("INSERT INTO paper(exam_year,series_code) VALUES (2026,'m')").lastrowid
            conn.execute('INSERT INTO paper_document VALUES (?,?)', (paper, doc))
            conn.execute("INSERT INTO extraction_run(document_id,importer_name,importer_version,profile_key,profile_version,state) VALUES (?,'cambridge-heuristic-mcq','1','test','1','succeeded')", (doc,))
        candidates = scan(conn, {str(old['document_id']): 999})
        self.assertEqual([c['exam_year'] for c in candidates], [2026, 2025])
        self.assertEqual(candidates[0]['document_id'], doc)

    @classmethod
    def setUpClass(cls):
        cls.qp = question_pdf()
        cls.ms = scheme_pdf()
        cls.result = extract_document(cls.qp, '0654_m25_qp_12.pdf')
        cls.pair = extract_document(cls.qp, '0654_m25_qp_12.pdf', scheme_data=cls.ms, scheme_filename='0654_m25_ms_12.pdf')
        assert cls.result['status'] == 'succeeded', cls.result['errors']

    def bank(self, pair=False):
        conn = sqlite3.connect(':memory:')
        self.addCleanup(conn.close)
        conn.executescript(SCHEMA.read_text(encoding='utf-8'))
        result = self.pair if pair else self.result
        sources = [{'sha256': f['sha256']} for f in result['records']['local_file'] if f['media_type'] == 'application/pdf']
        with conn:
            append_import(conn, result['records'], sources, record_times=result['record_times'])
            conn.execute("UPDATE extraction_run SET components_json='{}'")
        return conn, sources

    def test_targeted_plan_includes_required_paper_but_not_unrelated_schemes(self):
        conn, _ = self.bank(pair=True)
        ids = {c['kind']: c['document_id'] for c in scan(conn)}
        paper, scheme = ids['question_paper'], ids['mark_scheme']
        plan = plan_image(conn.serialize(), requested=[scheme])
        self.assertEqual(plan, scan(conn, requested=[scheme]))
        self.assertTrue(next(c for c in plan if c['manual'])['blocked'])
        # A full scan would parse this unrelated invalid run configuration.
        conn.execute("UPDATE extraction_run SET configuration_json='[]' WHERE document_id=?", (scheme,))
        candidate, = plan_image(conn.serialize(), requested=[paper])
        self.assertEqual(candidate['document_id'], paper)
        self.assertEqual(current_candidate(conn, candidate), candidate)

    def test_session_reuse_external_change_and_unpublished_checkpoint(self):
        conn, _ = self.bank()
        original = conn.serialize()
        with closing(LibrarySession()) as session:
            session.load(original)
            before = session.digest
            connection = session.conn
            session.load(None, before)
            candidate, = session.plan({}, [])
            checkpoint, _ = session.prepare(dict(maintenance_failure=dict(candidate=candidate, state="running")))
            self.assertIs(session.conn, connection)
            self.assertNotEqual(before, session.digest)
            with self.assertRaisesRegex(ValueError, 'expired'):
                session.load(None, before)
            # Failed filesystem publication leaves the old image authoritative.
            session.load(original)
            self.assertEqual(before, session.digest)
            self.assertIsNot(connection, session.conn)
            with self.assertRaisesRegex(ValueError, 'hash mismatch'):
                session.load(checkpoint, before)
            session.load(checkpoint)
            self.assertEqual(session.conn.execute("SELECT state FROM whiskers_job").fetchone(), ('running',))
            with self.assertRaisesRegex(ValueError, 'inputs changed'):
                session.prepare(dict(maintenance_failure=dict(candidate=dict(candidate, signature='stale'))))
            self.assertIsNone(session.conn)
            self.assertIsNone(session.digest)
            session.load(original)
            self.assertEqual(session.plan({}, []), [candidate])

    def test_success_retains_ids_and_old_revisions_and_survives_reopen(self):
        conn, sources = self.bank()
        candidate = scan(conn)[0]
        self.assertIn('edition', candidate['options'])
        original = conn.execute('SELECT id FROM question').fetchall()
        with conn:
            record_failure(conn, candidate, state='running')
            append_import(conn, self.result['records'], sources, maintenance=candidate)
        self.assertEqual(conn.execute('SELECT id FROM question').fetchall(), original)
        self.assertEqual(conn.execute('SELECT count(*) FROM question_revision').fetchone()[0], 2)
        self.assertEqual(conn.execute('SELECT count(*) FROM paper_entry').fetchone()[0], 1)
        self.assertEqual(scan(conn), [])
        image = conn.serialize()
        with closing(sqlite3.connect(':memory:')) as reopened:
            reopened.deserialize(image)
            self.assertEqual(scan(reopened), [])
            self.assertFalse(reopened.execute('PRAGMA foreign_key_check').fetchall())
            self.assertEqual(reopened.execute('SELECT state FROM whiskers_job').fetchone()[0], 'succeeded')
        with self.assertRaisesRegex(ValueError, 'inputs changed'):
            with conn:
                append_import(conn, self.result['records'], sources, maintenance=candidate)

    def test_requested_reextraction_retries_failed_checkpoint_and_retains_history(self):
        conn, sources = self.bank()
        original = scan(conn)[0]
        document_id = original['document_id']
        with conn:
            record_failure(conn, original, 'Original unavailable')
        self.assertEqual(scan(conn)[0]['failure'], 'Original unavailable')
        retry = scan(conn, requested=[document_id])[0]
        with conn:
            record_failure(conn, retry, state='running')
            append_import(conn, self.result['records'], sources, maintenance=retry)
        self.assertEqual(scan(conn), [])

        current = scan(conn, requested=[document_id])[0]
        self.assertNotEqual(current['signature'], retry['signature'])
        self.assertEqual(current['action'], 'extract')
        with conn:
            record_failure(conn, current, state='running')
            append_import(conn, self.result['records'], sources, maintenance=current)
        self.assertEqual(conn.execute('SELECT count(*) FROM question').fetchone(), (1,))
        self.assertEqual(conn.execute('SELECT count(*) FROM question_revision').fetchone(), (3,))
        self.assertEqual(scan(conn), [])

    def test_dependencies_unknown_and_failure_checkpoint(self):
        conn, sources = self.bank(pair=True)
        candidates = scan(conn)
        self.assertTrue(all(c['unknown'] for c in candidates))
        qp = next(c for c in candidates if c['kind'] == 'question_paper')
        ms = next(c for c in candidates if c['kind'] == 'mark_scheme')
        self.assertTrue(ms['blocked'])
        with conn:
            record_failure(conn, qp, state='running')
            record_failure(conn, qp, 'bad original')
        self.assertEqual(next(c for c in scan(conn) if c['kind'] == 'question_paper')['failure'], 'bad original')
        with self.assertRaisesRegex(ValueError, 'failed'):
            with conn:
                record_failure(conn, qp, state='running')

    def test_validation_failure_keeps_original_image(self):
        conn, sources = self.bank()
        with conn:
            conn.execute("UPDATE question_revision SET review_state='approved'")
        before = conn.serialize()
        candidate = scan(conn)[0]
        with self.assertRaisesRegex(ValueError, 'Approved'):
            prepare_image(before, dict(records=self.result['records'], sources=sources, maintenance=candidate))
        self.assertEqual(before, conn.serialize())

    def test_incremental_mcq_scheme_uses_existing_qp(self):
        result = extract_document(self.qp, '0654_m25_qp_12.pdf', scheme_data=self.ms,
            scheme_filename='0654_m25_ms_12.pdf', prior_result=self.result, scheme_pipeline='mark_scheme')
        self.assertEqual(result['status'], 'succeeded', result['errors'])
        self.assertEqual(len(result['records']['question_revision']), 1)
        self.assertIn('mcq_scheme', result['runs'][-1]['components'])
        conn, sources = self.bank(pair=True)
        with conn:
            conn.execute("UPDATE syllabus_edition SET publication_version='unverified'")
            conn.execute('INSERT INTO paper(exam_year,series_code,maximum_marks) SELECT exam_year,series_code,maximum_marks FROM paper')
        qp = next(c for c in scan(conn) if c['kind'] == 'question_paper')
        with conn:
            record_failure(conn, qp, state='running')
            append_import(conn, self.result['records'], sources[:1], maintenance=qp)
        ms = scan(conn)[0]
        with conn:
            record_failure(conn, ms, state='running')
            append_import(conn, result['records'], sources, prior_records=self.result['records'], maintenance=ms)
        self.assertEqual(scan(conn), [])
        self.assertEqual(conn.execute('SELECT count(*) FROM question_revision').fetchone()[0], 2)
        self.assertEqual(conn.execute('SELECT count(*) FROM part_mark_entry l JOIN question_part p ON p.id=l.part_id JOIN question q ON q.active_revision_id=p.revision_id').fetchone()[0], 1)

    def test_tagged_paper_scheme_reuses_identity_and_keeps_structure_evidence(self):
        qp = tagged_question_pdf()
        prior = extract_document(qp, '0654_m25_qp_12.pdf')
        result = extract_document(qp, '0654_m25_qp_12.pdf', scheme_data=self.ms,
            scheme_filename='0654_m25_ms_12.pdf', prior_result=prior, scheme_pipeline='mark_scheme')
        self.assertEqual(result['status'], 'succeeded', result['errors'])
        self.assertEqual(len(result['records']['paper_entry']), 1)
        self.assertEqual(len(result['records']['question_revision']), 1)
        metadata = json.loads(next(d for d in result['records']['document'] if d['kind'] == 'question_paper')['metadata_json'])
        self.assertIn('pdf_structure', metadata)
        self.assertEqual(len(result['records']['part_mark_entry']), 1)

    def test_alignment_revision_updates_without_pdf_recapture(self):
        from importers.maintenance import realign
        result = extract_document(structured_question_pdf(), '0654_s25_qp_32.pdf',
            scheme_data=historical_scheme_pdf(), scheme_filename='0654_s25_ms_32.pdf')
        self.assertNotEqual(result['status'], 'failed', result['errors'])
        with closing(sqlite3.connect(':memory:')) as conn:
            conn.executescript(SCHEMA.read_text(encoding='utf-8'))
            with conn:
                append_import(conn, result['records'], [{'sha256': f['sha256']} for f in result['records']['local_file'] if f['media_type'] == 'application/pdf'])
                conn.execute("UPDATE mark_scheme_alignment SET components_json='{}'")
            candidates = scan(conn)
            self.assertEqual(len(candidates), 1)
            self.assertEqual(candidates[0]['action'], 'align')
            runs = conn.execute('SELECT count(*) FROM extraction_run').fetchone()[0]
            with conn:
                record_failure(conn, candidates[0], state='running')
                realign(conn, candidates[0])
            self.assertEqual(scan(conn), [])
            self.assertEqual(conn.execute('SELECT count(*) FROM extraction_run').fetchone()[0], runs)

    def test_access_priority_distance_future_versions_and_interruption_bound(self):
        conn, sources = self.bank()
        written = extract_document(written_pdf(), '0654_s25_qp_32.pdf')
        with conn:
            append_import(conn, written['records'], [{'sha256': written['source_sha256']}])
            for run, raw in conn.execute('SELECT id,components_json FROM extraction_run').fetchall():
                provenance = json.loads(raw) if raw != '{}' else json.loads(self.result['records']['extraction_run'][0]['components_json'])
                provenance['classification']['version'] = COMPONENTS['classification'].version - (4 - run)
                conn.execute('UPDATE extraction_run SET components_json=? WHERE id=?', (json.dumps(provenance), run))
        by_distance = scan(conn)
        self.assertEqual([c['distance'] for c in by_distance], [3, 2])
        accessed = by_distance[1]
        self.assertEqual(scan(conn, {str(accessed['document_id']): 10})[0]['document_id'], accessed['document_id'])
        with conn:
            record_failure(conn, accessed, state='running')
            record_failure(conn, accessed, state='running')
        self.assertIn('Interrupted twice', next(c for c in scan(conn) if c['document_id'] == accessed['document_id'])['failure'])
        with self.assertRaisesRegex(ValueError, 'failed'):
            with conn:
                record_failure(conn, accessed, state='running')
        with conn:
            provenance = json.loads(conn.execute('SELECT components_json FROM extraction_run WHERE id=1').fetchone()[0])
            provenance['glyphs']['version'] = 999
            conn.execute('UPDATE extraction_run SET components_json=? WHERE id=1', (json.dumps(provenance),))
        self.assertIn('newer', next(c for c in scan(conn) if c['run_id'] == 1)['failure'])

    def test_local_publication_placeholder_preserves_placement_and_retries_old_activator_failure(self):
        conn, sources = self.bank()
        with conn:
            conn.execute("UPDATE syllabus_edition SET publication_version='unverified'")
            with patch('importers.maintenance.ACTIVATION_REVISION', 1):
                old = scan(conn)[0]
                record_failure(conn, old, 'Paper placement changed; explicit review required.')
        candidate = scan(conn)[0]
        self.assertFalse(candidate['failure'])
        self.assertNotEqual(candidate['signature'], old['signature'])
        with conn:
            record_failure(conn, candidate, state='running')
            append_import(conn, self.result['records'], sources, maintenance=candidate)
        self.assertEqual(scan(conn), [])
        self.assertEqual(conn.execute('SELECT count(*) FROM paper_entry').fetchone(), (1,))
        self.assertEqual(conn.execute('SELECT publication_version FROM syllabus_edition').fetchall(), [('unverified',)])

    def test_absent_mark_total_is_not_a_paper_identity_change(self):
        from importers.maintenance import reuse_record
        conn, _ = self.bank()
        candidate = scan(conn)[0]
        with conn:
            conn.execute('UPDATE paper SET maximum_marks=40')
            self.assertEqual(reuse_record(conn, 'paper', {'exam_year': 2025, 'series_code': 'm', 'maximum_marks': None}, candidate), 1)
        self.assertEqual(conn.execute('SELECT maximum_marks FROM paper').fetchone(), (40,))
        with self.assertRaisesRegex(ValueError, 'mark total changed'):
            reuse_record(conn, 'paper', {'exam_year': 2025, 'series_code': 'm', 'maximum_marks': 80}, candidate)
        with self.assertRaisesRegex(ValueError, 'identity changed'):
            reuse_record(conn, 'paper', {'exam_year': 2024, 'series_code': 'm', 'maximum_marks': 40}, candidate)


if __name__ == '__main__':
    unittest.main()


