"""Synthetic regressions for source recognition, validation and safe ingestion."""
from contextlib import closing
from dataclasses import replace
import io
import json
from pathlib import Path
import sqlite3
import stat
import sys
from tempfile import TemporaryDirectory
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from importers.cambridge.cambridge import meta_data_check, parse_file_name, parse_first_page
from importers.cambridge.identification import identify_document
from importers.browser_api import inspect_document as browser_inspect
from importers.catalogue import ArchiveLimits, expand_archive, ingest_sources, inspect_document, _member_path
from importers.catalogue_schema import migrate_catalogue_schema
from synthetic_paper import text_pdf, resource_archive


class IdentificationTests(unittest.TestCase):
    def test_typography_default_follows_syllabus_across_papers(self):
        from importers.browser_api import catalogue_references
        placements = [['Cambridge', '0607', 2024, 'm', '1', '2'],
                      ['Cambridge', '0607', 2024, 'm', '1', '1'],
                      ['Cambridge', '0607', 2025, 'm', '1', '2'],
                      ['Cambridge', '0654', 2024, 'm', '1', '2']]
        references = catalogue_references(placements)['references']
        self.assertTrue(all(item['typography']['base_family'] == 'serif' for item in references[:3]))
        self.assertEqual(references[0]['typography']['source_font'], 'TimesNewRomanPSMT')
        self.assertNotIn('typography', references[3])

    def test_reference_is_optional_and_advisory(self):
        from importers.cambridge.cambridge import set_exam_data
        for code in ('9999', '0478'):
            cover = f'Cambridge IGCSE\n{code}/92\nPaper 9 Theory\nMay/June 2025\nQUESTION PAPER'
            result = inspect_document(text_pdf(cover), f'{code}_s25_qp_92.pdf')
            self.assertEqual(result['validation']['state'], 'verified')
            exam = set_exam_data(result['metadata'])
            if code == '9999':
                self.assertEqual(exam.subject, [code])
                self.assertNotIn('syllabus_reference', result)
            else:
                self.assertIn('Check paper 9', result['syllabus_reference']['advisory'])

    def test_reference_respects_edition_and_exact_timetable_scope(self):
        from importers.browser_api import catalogue_references
        result = catalogue_references([
            ['Cambridge', '0478', 2012, 's', '1', '2'],
            ['Cambridge', '0478', 2025, 's', '1', '2'],
            ['Cambridge', '0607', 2027, 's', '1', '2'],
            ['Cambridge', '0607', 2027, 'w', '1', '2']])
        old, current, observed, other = result['references']
        uk = [o for o in result['timetables']['0607'] if o.get('region') == 'UK' and o['exam_year'] == 2027]
        self.assertEqual(sorted(o['component_code'] for o in uk), ['11', '21', '31', '41', '51', '61'])
        self.assertEqual({o['zone'] for o in observed['timetable']}, {'4', '5'})
        self.assertNotIn('edition', old)
        self.assertEqual(current['component']['max_marks'], 75)
        self.assertEqual(observed['timetable'][0]['component_code'], '12')
        self.assertNotIn('edition', observed)
        self.assertNotIn('timetable', other)

    def test_threshold_syllabus_is_a_list_in_both_cover_layouts(self):
        for heading in ('Cambridge IGCSE Computing (1234)', 'Cambridge International Examinations\n1234 Computing'):
            cover = heading + '\nGrade thresholds taken for Syllabus 1234 (Computing) in the May/June 2015 examination.'
            for name in ('1234_s15_gt.pdf', '1234_s15_0_0_gt.pdf', '1234_S15_GT.PDF'):
                with self.subTest(name=name, heading=heading):
                    self.assertTrue(meta_data_check(name, cover)[0])
                    self.assertEqual(parse_first_page(cover)['syllabus'], ['1234'])

    def test_pre_release_heading_outranks_generic_instructions(self):
        cover = 'Cambridge IGCSE\n1234/22\nPaper 2 Programming\nMarch 2018\nPRE-RELEASE MATERIAL\nREAD THESE INSTRUCTIONS FIRST'
        for name in ('1234_m18_pre_22.pdf', '1234_m18_pm_22.pdf', '1234_m18_2_2_pm.pdf'):
            result = inspect_document(text_pdf(cover), name)
            self.assertEqual(result['kind'], 'pre_release_material')
            self.assertEqual(result['validation']['state'], 'verified')
            self.assertNotIn('route', result)
            self.assertEqual(result['extraction']['state'], 'not_attempted')

    def test_specimen_roles_and_exam_year_not_copyright(self):
        for token, heading, role in (('sp', 'SPECIMEN PAPER', 'qp'), ('sm', 'SPECIMEN MARK SCHEME', 'ms'),
                                     ('spm', 'SPECIMEN PRE-RELEASE MATERIAL', 'pm')):
            cover = f'Copyright UCLES 2012\nCambridge IGCSE\n1234/01\nPaper 1 Theory\nFor examination from 2015\n{heading}\nREAD THESE INSTRUCTIONS FIRST'
            self.assertTrue(meta_data_check(f'1234_y15_{token}_1.pdf', cover)[0])
            result = inspect_document(text_pdf(cover), f'1234_y15_{token}_1.pdf')
            self.assertEqual(result['metadata']['type'], role)
            self.assertEqual(result['paper'], ['Cambridge', '1234', 2015, 'y', '1', ''])
            self.assertTrue(result['specimen'])
            self.assertNotIn('route', result)
        cover = 'Cambridge IGCSE\n1234/01\nFor examination from 2023\nMARK SCHEME\nSpecimen\nCopyright UCLES 2020'
        result = identify_document('595596-2023-specimen-paper-1-mark-scheme.pdf', cover)
        self.assertEqual(result['validation']['state'], 'verified')
        self.assertEqual(result['metadata']['year'], '23')

    def test_descriptive_name_validates_only_explicit_claims(self):
        cover = 'Cambridge IGCSE\n1234/01\nFor examination from 2015\nSPECIMEN MARK SCHEME'
        self.assertTrue(meta_data_check('166855-2015-paper-1-specimen-paper-markscheme.pdf', cover)[0])
        for name in ('166855-2016-paper-1-specimen-paper-markscheme.pdf',
                     '166855-2015-paper-2-specimen-paper-markscheme.pdf'):
            self.assertFalse(meta_data_check(name, cover)[0])

    def test_content_recognition_survives_validation_failure(self):
        cover = 'Cambridge IGCSE\n1234/12\nMarch 2018\nQuestion Paper'
        for filename in ('9999_m18_qp_12.pdf', '1234_s18_qp_12.pdf', '1234_m19_qp_12.pdf',
                         '1234_m18_qp_22.pdf', '1234_m18_ms_12.pdf'):
            result = inspect_document(text_pdf(cover), filename)
            self.assertEqual(result['kind'], 'question_paper')
            self.assertEqual(result['validation']['state'], 'unverified')
            self.assertNotIn('paper', result)
            self.assertNotIn('route', result)
        self.assertFalse(meta_data_check('1234_m18_qp_12.pdf', 'Copyright UCLES 2018\n1234/12\nQuestion Paper')[0])

    def test_alternative_names_and_case_insensitive_matching(self):
        for role, heading in (('qp', 'Question Paper'), ('ms', 'MARK SCHEME')):
            cover = f'Cambridge IGCSE\n1234/12\nMarch 2018\n{heading}'
            self.assertEqual(meta_data_check(f'1234_M18_1_2_{role.upper()}.PDF', cover),
                             meta_data_check(f'1234_m18_{role}_12.pdf', cover))
        cover = 'Cambridge IGCSE\n1234 Computing November 2017\nPrincipal Examiner Report for Teachers\nPaper 1234/12'
        self.assertTrue(meta_data_check('1234_w17_0_0_er.pdf', cover)[0])
        self.assertTrue(meta_data_check('1234_w17_er (1).pdf', cover)[0])
        self.assertIsNone(parse_file_name('1234_w17_qp_12_unexpected.pdf'))
        self.assertIsNone(parse_file_name('1234_w17_ms_1+2+3.pdf'))

    def test_printed_code_spacing_and_specimen_confidential_instructions(self):
        cover = 'Cambridge IGCSE\n1234 / 23\nMay / June 2015\nMARK SCHEME'
        self.assertTrue(meta_data_check('1234_s15_ms_23.pdf', cover)[0])
        cover = 'Cambridge IGCSE\n1234/05\nFor examination from 2019\nSPECIMEN CONFIDENTIAL INSTRUCTIONS'
        result = identify_document('336645-2019-specimen-paper-5-confidential-instructions.pdf', cover)
        self.assertEqual(result['kind'], 'confidential_instructions')
        self.assertEqual(result['validation']['state'], 'verified')

    def test_heading_references_do_not_reclassify_a_mark_scheme(self):
        cover = ('Cambridge IGCSE\n1234/22\nMarch 2020\nMARK SCHEME\nIMPORTANT NOTICE\n'
                 'Mark schemes should be read with the Principal Examiner\nReport for Teachers and the pre-release material.')
        self.assertTrue(meta_data_check('1234_m20_ms_22.pdf', cover)[0])

    def test_notice_uses_content_and_shares_component_with_material(self):
        data, pre, notice = resource_archive()
        a = inspect_document(pre, '1234_M20_PM_22.PDF')
        b = inspect_document(notice, '1234_M20_PM_22_NOTICE.pdf')
        self.assertEqual(b['kind'], 'administrative_notice')
        self.assertEqual(a['paper'], b['paper'])
        self.assertEqual(b['validation']['state'], 'verified')
        mislabeled = inspect_document(notice, '1234_m20_pm_22.pdf')
        self.assertEqual(mislabeled['kind'], 'administrative_notice')
        self.assertEqual(mislabeled['validation']['state'], 'unverified')
        self.assertNotIn('route', mislabeled)
        # An unexpected member name is not a requirement to rename the original.
        self.assertEqual(inspect_document(pre, '1234_22_PRE_2020.pdf')['validation']['state'], 'verified')

    def test_local_and_browser_use_the_same_inspection_function(self):
        self.assertIs(browser_inspect, inspect_document)
        result = inspect_document(b'a,b\n1,2', 'data.csv')
        self.assertEqual(result['kind'], 'resource')
        self.assertEqual(result['capability']['state'], 'unsupported')
        self.assertNotIn('route', result)


class ArchiveTests(unittest.TestCase):
    def archive(self, entries, compression=zipfile.ZIP_DEFLATED):
        output = io.BytesIO()
        with zipfile.ZipFile(output, 'w', compression) as archive:
            for name, data in entries:
                archive.writestr(name, data)
        return output.getvalue()

    def test_mixed_archive_keeps_paths_and_nested_container_without_recursion(self):
        archive, pre, notice = resource_archive()
        result = expand_archive(archive, 'resources.ZIP')
        self.assertEqual([row['classification']['kind'] for row in result['members']],
                         ['pre_release_material', 'administrative_notice', 'resource', 'archive'])
        self.assertEqual(result['members'][0]['origin']['container_sha256'], result['sha256'])
        self.assertEqual(result['members'][0]['member_path'], 'materials/1234_M20_PM_22.PDF')
        self.assertFalse(result['nested_expansion'])

    def test_unsafe_paths_and_links_rejected_before_any_expansion(self):
        for name in ('../evil.pdf', '/evil.pdf', 'C:/evil.pdf', 'dir\\evil.pdf', './evil.pdf',
                     'a//evil.pdf', 'a/../../evil.pdf', 'CON.txt', 'dir/evil. ', 'a\x01.pdf'):
            with self.subTest(name=name), self.assertRaises(ValueError):
                data = self.archive([('safe.csv', b'hello'), (name, b'x')])
                # The Windows writer normalises backslashes. Restore the raw
                # archive name in both headers to exercise hostile input.
                if '\\' in name:
                    data = data.replace(name.replace('\\', '/').encode(), name.encode())
                expand_archive(data, 'bad.zip')
        for mode in (stat.S_IFLNK, stat.S_IFIFO):
            entry = zipfile.ZipInfo('link')
            entry.create_system = 3
            entry.external_attr = (mode | 0o777) << 16
            with self.assertRaises(ValueError):
                expand_archive(self.archive([(entry, b'target')]), 'bad.zip')
        entry = zipfile.ZipInfo('bad\x00suffix.pdf')
        with self.assertRaises(ValueError):
            _member_path(entry, ArchiveLimits())

    def test_expansion_limits_and_duplicate_member_paths(self):
        data = self.archive([('a.txt', b'abc'), ('b.txt', b'def')])
        for changes in ({'compressed_bytes': 1}, {'members': 1}, {'member_bytes': 2},
                        {'expanded_bytes': 5}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                expand_archive(data, 'large.zip', limits=replace(ArchiveLimits(), **changes))
        for names in (['a.txt', 'a.txt'], ['a.txt', 'A.TXT']):
            with self.assertRaises(ValueError):
                expand_archive(self.archive([(name, b'x') for name in names]), 'bad.zip')
        with self.assertRaises(ValueError):
            expand_archive(self.archive([('a.txt', b'x' * 10000)]), 'bomb.zip',
                           limits=replace(ArchiveLimits(), compression_ratio=2))
        with self.assertRaises(ValueError):
            expand_archive(self.archive([('a/b/c.txt', b'x')]), 'deep.zip', limits=replace(ArchiveLimits(), path_depth=2))
        with self.assertRaises(ValueError):
            expand_archive(self.archive([('a.txt', b'x')], zipfile.ZIP_BZIP2), 'bad.zip')
        with self.assertRaises(zipfile.BadZipFile):
            expand_archive(b'not a ZIP', 'bad.zip')

    def test_encrypted_flags_and_crc_fail_closed(self):
        data = bytearray(self.archive([('data.txt', b'unique payload')], zipfile.ZIP_STORED))
        encrypted = bytearray(data)
        central = encrypted.index(b'PK\x01\x02')
        encrypted[6] |= 1
        encrypted[central + 8] |= 1
        with self.assertRaises(ValueError):
            expand_archive(encrypted, 'encrypted.zip')
        start = data.index(b'unique payload')
        data[start] ^= 1
        with self.assertRaises(zipfile.BadZipFile):
            expand_archive(data, 'corrupt.zip')

    def test_native_ingestion_deduplicates_loose_member_and_retains_occurrences(self):
        archive, pre, notice = resource_archive()
        with TemporaryDirectory() as directory, closing(sqlite3.connect(':memory:')) as conn:
            root = Path(directory)
            conn.executescript((ROOT / 'schema/question_bank.sql').read_text(encoding='utf-8'))
            source = root / 'resources.zip'
            source.write_bytes(archive)
            loose = root / '1234_M20_PM_22.PDF'
            loose.write_bytes(pre)
            with conn:
                ingest_sources(conn, root / 'library', [source])
                ingest_sources(conn, root / 'library', [loose, source])
            self.assertEqual(conn.execute('SELECT count(*) FROM document').fetchone()[0], 5)
            self.assertEqual(conn.execute('SELECT count(*) FROM document_occurrence').fetchone()[0], 6)
            self.assertEqual(conn.execute('SELECT count(*) FROM extraction_run').fetchone()[0], 0)
            rows = conn.execute('SELECT component, variant FROM document_identity ORDER BY document_id').fetchall()
            self.assertEqual(rows, [('2', '2'), ('2', '2')])
            self.assertEqual(conn.execute('PRAGMA foreign_key_check').fetchall(), [])
            self.assertTrue(source.exists())
            self.assertTrue(loose.exists())

    def test_rejected_archive_retained_and_transaction_rollback_is_honoured(self):
        with TemporaryDirectory() as directory, closing(sqlite3.connect(':memory:')) as conn:
            root = Path(directory)
            conn.executescript((ROOT / 'schema/question_bank.sql').read_text(encoding='utf-8'))
            source = root / 'unsafe.zip'
            source.write_bytes(self.archive([('../escape.txt', b'bad')]))
            ingest_sources(conn, root / 'library', [source])
            row = conn.execute('SELECT kind,metadata_json FROM document').fetchone()
            self.assertEqual(row[0], 'archive')
            self.assertEqual(json.loads(row[1])['archive_state'], 'rejected')
            conn.rollback()
            self.assertEqual(conn.execute('SELECT count(*) FROM document').fetchone()[0], 0)
            self.assertFalse((root / 'escape.txt').exists())

    def test_loose_first_preserves_original_name_when_archive_arrives(self):
        _, pre, _ = resource_archive()
        with TemporaryDirectory() as directory, closing(sqlite3.connect(':memory:')) as conn:
            root = Path(directory)
            conn.executescript((ROOT / 'schema/question_bank.sql').read_text(encoding='utf-8'))
            loose = root / 'original-name.pdf'
            loose.write_bytes(pre)
            archive = root / 'bundle.zip'
            archive.write_bytes(self.archive([('different-name.pdf', pre)]))
            ingest_sources(conn, root / 'library', [loose, archive])
            self.assertEqual(conn.execute('SELECT count(*) FROM document').fetchone()[0], 2)
            self.assertEqual(conn.execute('SELECT original_filename FROM document WHERE kind=?', ('pre_release_material',)).fetchone()[0], loose.name)
            self.assertEqual(conn.execute('SELECT count(*) FROM document_occurrence').fetchone()[0], 3)

    def test_native_retains_archive_with_invalid_deflate_stream(self):
        data = bytearray(self.archive([('data.txt', b'payload')]))
        data[30 + len('data.txt')] = 7  # Reserved DEFLATE block type.
        with TemporaryDirectory() as directory, closing(sqlite3.connect(':memory:')) as conn:
            root = Path(directory)
            conn.executescript((ROOT / 'schema/question_bank.sql').read_text(encoding='utf-8'))
            source = root / 'corrupt.zip'
            source.write_bytes(data)
            ingest_sources(conn, root / 'library', [source])
            rows = conn.execute('SELECT kind,metadata_json FROM document').fetchall()
            self.assertEqual(len(rows), 1)
            self.assertEqual(rows[0][0], 'archive')
            self.assertEqual(json.loads(rows[0][1])['archive_state'], 'rejected')

    def test_existing_bank_migration_preserves_references_and_unknown_provenance(self):
        schema = (ROOT / 'schema/question_bank.sql').read_text(encoding='utf-8')
        legacy = schema.replace(
            "'confidential_instructions', 'erratum', 'syllabus', 'other',\n        'pre_release_material', 'administrative_notice', 'archive', 'resource'",
            "'confidential_instructions', 'erratum', 'syllabus', 'other'")
        with closing(sqlite3.connect(':memory:')) as conn:
            conn.executescript(legacy)
            conn.execute('DROP TABLE document_occurrence')
            conn.execute('DROP TABLE document_identity')
            conn.execute("INSERT INTO local_file VALUES (1, ?, 'old.pdf', 'application/pdf', 1)", ('a' * 64,))
            conn.execute("INSERT INTO document VALUES (7,1,'other','original.pdf','{}')")
            conn.execute('INSERT INTO document_page VALUES (7,0,NULL,600,800,0)')
            conn.commit()
            migrate_catalogue_schema(conn)
            migrate_catalogue_schema(conn)
            self.assertEqual(conn.execute('SELECT * FROM document').fetchall(), [(7, 1, 'other', 'original.pdf', '{}')])
            self.assertEqual(conn.execute('SELECT document_id FROM document_page').fetchall(), [(7,)])
            self.assertEqual(conn.execute('PRAGMA foreign_keys').fetchone()[0], 1)
            self.assertEqual(conn.execute('PRAGMA foreign_key_check').fetchall(), [])
            self.assertEqual(conn.execute('SELECT count(*) FROM document_occurrence').fetchone()[0], 0)
