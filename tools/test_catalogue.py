"""Chromium catalogue regressions; optional read-only copies of local libraries.

Run tools/build_browser.py first. Private data stays in temporary browser storage
and ignored generated/ screenshots, never in the served directory or commits.
"""
import argparse
import base64
from contextlib import closing
import functools
import re
from http.server import ThreadingHTTPServer
from pathlib import Path
import shutil
import sqlite3
import sys
import threading
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'generated/browser-tools'))
from playwright.sync_api import expect, sync_playwright
from serve_browser import BrowserHandler


class QuietHandler(BrowserHandler):
    def log_message(self, *_):
        pass


def fixture():
    with closing(sqlite3.connect(':memory:')) as db:
        db.executescript((ROOT / 'schema/question_bank.sql').read_text(encoding='utf-8'))
        db.execute("INSERT INTO syllabus VALUES (1,'Board','X101','Test','Historical syllabus')")
        db.execute("INSERT INTO syllabus_edition VALUES (1,1,2010,2015,'old',NULL,NULL)")
        db.execute("INSERT INTO syllabus_edition VALUES (2,1,2020,2025,'new',NULL,NULL)")
        db.execute("INSERT INTO assessment_format VALUES (1,'test','1','Test format')")
        for paper, edition, year, component in [(1, 1, 2012, 'A'), (2, 2, 2024, 'Z'), (3, 2, 2024, 'B')]:
            db.execute("INSERT INTO paper VALUES (?,?,'s',NULL)", (paper, year))
            db.execute("INSERT INTO paper_entry VALUES (?,?,?,'s',?,'',1,NULL)", (paper, edition, year, component))
        kinds = ['question_paper', 'question_paper', 'mark_scheme', 'examiner_report', 'grade_threshold', 'syllabus', 'resource', 'question_paper']
        for doc, kind in enumerate(kinds, 1):
            db.execute("INSERT INTO local_file VALUES (?,?,?,'application/pdf',1)", (doc, f'{doc:064x}', f'{doc}.pdf'))
            db.execute("INSERT INTO document VALUES (?,?,?,?, '{}')", (doc, doc, kind, f'{kind}-{doc}.pdf'))
        for paper, doc in [(1, 1), (2, 2), (2, 3), (2, 8)]:
            db.execute("INSERT INTO paper_document VALUES (?,?)", (paper, doc))
        # Redundant session membership must not clone component originals.
        for doc in [2, 3, 4, 8]:
            db.execute("INSERT INTO series_document VALUES (2,2024,'s',?)", (doc,))
        db.execute("UPDATE syllabus_edition SET document_id=6 WHERE id=2")
        for doc, year, session, component in [(2, 2024, 's', 'Z'), (3, 2024, 's', 'Z'), (4, 2024, 's', ''), (5, 2024, '', '')]:
            db.execute("INSERT INTO document_identity VALUES (?,'Board','X101',?,?,?,'')", (doc, year, session, component))
        # Multiple identities of an unextracted combined resource must survive.
        for component in ['Z', 'B']:
            db.execute("INSERT INTO document_identity VALUES (7,'Board','X101',2024,'s',?,'')", (component,))
        for run, doc, state in [(1, 1, 'succeeded'), (2, 2, 'failed'), (3, 3, 'started')]:
            db.execute("""INSERT INTO extraction_run
                (id,document_id,importer_name,importer_version,profile_key,profile_version,state,diagnostics_json)
                VALUES (?,?,'fixture','7','test','1',?,'[{"message":"Fixture diagnostic"}]')""", (run, doc, state))
        db.commit()
        return db.serialize()


def check_model(page):
    actual = page.evaluate("""async data => {
      const {readBank} = await import('./browse-questions.js');
      const {coverageRows, documentStates} = await import('./catalogue.js');
      const SQL = await window.initSqlJs({locateFile: name => './vendor/sql.js/' + name});
      const db = new SQL.Database(Uint8Array.from(atob(data), c => c.charCodeAt(0)));
      const bank = readBank(db);
      const rows = coverageRows(bank.documents, bank.identities);
      const paper = rows.find(r => r.placement[4] === 'Z');
      const missing = rows.find(r => r.placement[4] === 'B');
      const result = {
        placements: bank.documents.map(d => [d.id, d.placements.length]),
        scopes: rows.map(r => r.placement),
        duplicated: paper.states.get('question_paper').includes('duplicated'),
        failed: paper.states.get('question_paper').includes('failed'),
        pending: paper.states.get('mark_scheme').includes('pending'),
        missing: missing.states.get('question_paper'),
        unknown: missing.states.get('examiner_report'),
        history: bank.documents[0].runs[0],
        outdated: documentStates(bank.documents[0], {unknown: false}),
        unknownVersion: documentStates(bank.documents[0], {unknown: true, distance: 0}),
      };
      db.close(); return result;
    }""", base64.b64encode(fixture()).decode('ascii'))
    assert dict(actual['placements']) == {1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 2, 8: 1}, actual
    assert len(actual['scopes']) == 6, actual
    assert actual['duplicated'] and actual['failed'] and actual['pending'], actual
    assert actual['missing'] == ['missing'] and actual['unknown'] == ['unknown'], actual
    assert actual['history']['version'] == '7' and actual['history']['diagnostics'], actual
    assert 'outdated' in actual['outdated'] and 'outdated' not in actual['unknownVersion'], actual
    assert 'provenance' in actual['unknownVersion'], actual
    # Historical components are observed independently, never extrapolated.
    assert not any(p[2] == 2012 and p[4] in ['Z', 'B'] for p in actual['scopes']), actual
    with closing(sqlite3.connect(':memory:')) as legacy:
        legacy.deserialize(fixture())
        legacy.execute('DROP TABLE document_identity')
        legacy.execute('DROP TABLE document_occurrence')
        legacy.execute('ALTER TABLE extraction_run DROP COLUMN components_json')
        legacy.commit()
        old = page.evaluate("""async data => {
          const {readBank} = await import('./browse-questions.js');
          const SQL = await window.initSqlJs({locateFile: name => './vendor/sql.js/' + name});
          const db = new SQL.Database(Uint8Array.from(atob(data), c => c.charCodeAt(0)));
          const bank = readBank(db); db.close();
          return {count: bank.documents.length, components: bank.documents[0].runs[0].components,
            original: bank.documents[0].placements[0], unclassified: bank.documents[6].placements};
        }""", base64.b64encode(legacy.serialize()).decode('ascii'))
    assert old['count'] == 8 and old['components'] == {}, old
    assert old['original'][4] == 'A' and old['unclassified'] == [], old
    print('Synthetic metadata, historical scopes and status regressions passed.', flush=True)


def open_snapshot(page, url, folder):
    page.goto(url)
    with page.expect_file_chooser() as chooser:
        page.get_by_role('button', name='Open existing library', exact=True).click()
    chooser.value.set_files(str(folder))
    expect(page.locator('#save-status')).to_have_text('Read-only copy', timeout=60000)
    page.get_by_role('link', name='Catalogue', exact=True).click()
    expect(page.locator('#catalogue-matrix')).to_be_visible(timeout=180000)


def check_fixture_ui(context, url):
    with TemporaryDirectory(prefix='peep-catalogue-fixture-') as temporary:
        folder = Path(temporary) / 'Metadata fixture'
        (folder / 'database').mkdir(parents=True)
        (folder / 'database/bank.sqlite').write_bytes(fixture())
        page = context.new_page()
        page.add_init_script('window.showDirectoryPicker = undefined')
        open_snapshot(page, url, folder)
        expect(page.locator('#refresh-catalogue')).to_be_enabled(timeout=180000)
        expect(page.locator('#catalogue-version-status')).to_be_empty()
        page.locator('#catalogue-view').select_option('year')
        page.locator('#catalogue-year').select_option('2012')
        expect(page.locator('.coverage-year > h2')).to_have_text('2012')
        page.locator('#catalogue-year').select_option('')
        page.locator('#catalogue-view').select_option('matrix')
        page.locator('#source-filter').select_option('examiner_report')
        expect(page.locator('.coverage-shared .coverage-cell')).to_have_count(1)
        expect(page.locator('.coverage-shared')).to_contain_text('Component N/A')
        page.locator('#source-filter').select_option('syllabus')
        expect(page.locator('.coverage-shared .coverage-cell')).to_have_count(1)
        expect(page.locator('.coverage-shared')).to_contain_text('2020–2025')
        page.locator('#source-filter').select_option('grade_threshold')
        expect(page.locator('.coverage-shared .coverage-cell')).to_have_count(1)
        page.locator('#source-filter').select_option('question_paper')
        page.locator('#catalogue-status').select_option('missing')
        expect(page.locator('#catalogue-matrix .coverage-cell')).to_have_count(1)
        page.locator('#catalogue-matrix .coverage-cell').click()
        expect(page.locator('#catalogue-inspector')).to_contain_text('recorded paper entry')
        page.locator('#catalogue-status').select_option('')
        # A historical component projected into a different observed year is
        # explicitly unknown, never a missing paper or an invented obligation.
        unknown = page.locator('.coverage-unknown[aria-label*="2012"][aria-label*=" / B "]')
        expect(unknown).to_have_count(1)
        unknown.click()
        expect(page.locator('#catalogue-inspector')).to_contain_text('Coverage unknown')
        page.locator('#catalogue-inspector').get_by_role('button', name='Close inspector').click()
        expect(unknown).to_be_focused()
        page.close()
        failed = context.new_page()
        failed.add_init_script('window.showDirectoryPicker = undefined')
        failed.route('**/runtime/dependencies.json', lambda route: route.fulfill(status=404, body='unavailable'))
        open_snapshot(failed, url, folder)
        expect(failed.locator('#catalogue-version-status')).to_contain_text('Version check unavailable', timeout=180000)
        expect(failed.get_by_role('button', name='Outdated content unavailable')).to_be_disabled()
        expect(failed.locator('#catalogue-matrix .coverage-failed').first).to_be_visible()
        failed.close()
    print('Shared scopes, missing versus unknown, keyboard return and version-check failure passed.', flush=True)


def check_library(context, url, path):
    # Reading/serializing through SQLite includes committed WAL content without
    # opening the user's library for writes. Originals are copied, never moved.
    with TemporaryDirectory(prefix='peep-catalogue-') as temporary, closing(sqlite3.connect(path.resolve().as_uri() + '?mode=ro', uri=True)) as db:
        folder = Path(temporary) / 'Catalogue test'
        (folder / 'database').mkdir(parents=True)
        with closing(sqlite3.connect(':memory:')) as snapshot:
            db.backup(snapshot)
            snapshot.execute('PRAGMA journal_mode=DELETE')
            # Legacy banks keep originals externally. Give the disposable
            # snapshot the current blob table and exercise Locate PDF below.
            snapshot.execute('CREATE TABLE IF NOT EXISTS file_content (file_id INTEGER PRIMARY KEY REFERENCES local_file(id), content BLOB NOT NULL) STRICT')
            (folder / 'database/bank.sqlite').write_bytes(snapshot.serialize())
        original = db.execute("SELECT f.relative_path FROM document d JOIN local_file f ON f.id=d.file_id WHERE d.kind='question_paper' ORDER BY d.id LIMIT 1").fetchone()
        original_copied = False
        if original:
            source = path.parent.parent / 'repository' / original[0]
            if source.is_file():
                destination = folder / 'repository' / original[0]
                destination.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(source, destination)
                original_copied = True
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.add_init_script('window.showDirectoryPicker = undefined')
        open_snapshot(page, url, folder)
        expect(page.locator('#refresh-catalogue')).to_be_enabled(timeout=180000)
        expect(page.locator('#catalogue-version-status')).to_be_empty()
        codes = [row[0] for row in db.execute('SELECT code FROM syllabus ORDER BY code')]
        for code in codes:
            page.locator('#catalogue-syllabus').select_option(label=f'Cambridge {code}')
            expect(page.locator('#coverage-body h2').first).to_contain_text(code)
            if code in ('0478', '0654'):
                page.locator('.coverage-reference summary').click()
                expect(page.locator('.coverage-reference')).to_contain_text('2027 june · zone 3')
                page.locator('.coverage-reference summary').click()
            page.locator('#source-filter').select_option('question_paper')
            cell = page.locator('#catalogue-matrix .coverage-cell').filter(has_text='Extracted').first
            cell.click()
            expect(page.locator('#catalogue-inspector')).to_be_visible()
            expect(page.locator('#catalogue-inspector')).to_contain_text('Extractor:')
            expect(cell).to_have_attribute('aria-pressed', 'true')
            page.locator('#catalogue-inspector').get_by_text('Versions, diagnostics and history', exact=True).first.click()
            history = page.locator('#catalogue-inspector details').filter(has_text='Versions, diagnostics and history').first
            expect(history.locator('pre')).to_be_visible()
            page.get_by_role('link', name='Questions', exact=True).click()
            page.get_by_role('link', name='Catalogue', exact=True).click()
            expect(page.locator('#catalogue-syllabus')).to_have_value(f'Cambridge {code}')
            expect(page.locator('#source-filter')).to_have_value('question_paper')
            expect(history.locator('pre')).to_be_visible()
            page.locator('#catalogue-view').select_option('list')
            expect(page.locator('#catalogue-table')).to_be_visible()
            expect(page.locator('#catalogue-matrix')).to_be_hidden()
            page.locator('#catalogue-view').select_option('matrix')
            print(f'{code}: matrix, inspector, history, secondary list and navigation passed.', flush=True)
        page.locator('#catalogue-syllabus').select_option('')
        page.locator('#source-filter').select_option('')
        for value in ['incomplete', 'failed', 'outdated', 'missing', 'duplicated', 'unknown']:
            page.locator('#catalogue-status').select_option(value)
            assert page.locator('#catalogue-count').inner_text(), value
        page.locator('#catalogue-status').select_option('')
        if original_copied:
            page.locator('#source-search').fill(Path(original[0]).name)
            page.locator('#catalogue-matrix .coverage-cell').filter(has_text='Available').first.click()
            inspector = page.locator('#catalogue-inspector')
            inspector.get_by_role('button', name='Locate PDF', exact=True).first.click()
            expect(inspector.get_by_role('link', name='Open PDF', exact=True).first).to_have_attribute('href', re.compile('^blob:'))
        page.locator('#source-search').fill('')
        if page.locator('#catalogue-inspector').is_visible():
            page.locator('#catalogue-inspector').get_by_role('button', name='Close inspector').click()
        output = ROOT / 'generated/catalogue'
        output.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(output / f'{path.stem}-matrix.png'), full_page=False)
        assert page.evaluate('document.documentElement.scrollHeight <= Math.max(innerHeight, document.getElementById("sources").getBoundingClientRect().bottom + scrollY) + 40'), 'Offscreen cells expanded the page'
        page.set_viewport_size({'width': 800, 'height': 900})
        assert page.locator('#catalogue-matrix').is_visible()
        assert not errors, errors
        page.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--chrome', default='C:/Program Files/Google/Chrome/Application/chrome.exe')
    parser.add_argument('--library', action='append', type=Path, default=[])
    args = parser.parse_args()
    server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(QuietHandler, directory=str(ROOT / 'webui')))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{server.server_port}/'
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=args.chrome)
            context = browser.new_context(viewport={'width': 1500, 'height': 1000})
            context.route('**/*', lambda route: route.continue_() if route.request.url.startswith(url) else route.abort())
            page = context.new_page()
            page.goto(url)
            check_model(page)
            page.close()
            check_fixture_ui(context, url)
            for library in args.library:
                check_library(context, url, library)
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == '__main__':
    main()
