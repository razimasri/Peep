"""Exercise Whiskers in Chromium on a working copy, never the input library.

Pass --database and --repository for private populated libraries. Optional second
library gives a second real outdated document for pause/reopen/resume checks.
Artifacts and the final portable copy stay under generated/whiskers-browser/.
"""
import argparse
import functools
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import shutil
import sqlite3
import sys
import threading

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / 'tests'), str(ROOT / 'generated/pdf-structure-tools')]
from serve_browser import BrowserHandler
from test_browser_parity import write_bank_file, read_bank_file
from importers.library import TABLES, append_import
from importers.maintenance import scan

BANK = 'Whiskers working copy'


class QuietHandler(BrowserHandler):
    def log_message(self, format, *args):
        pass


def main():
    parser = argparse.ArgumentParser(__doc__)
    parser.add_argument('--database', type=Path, required=True)
    parser.add_argument('--repository', type=Path, required=True)
    parser.add_argument('--second-database', type=Path)
    parser.add_argument('--second-repository', type=Path)
    parser.add_argument('--chrome', default='C:/Program Files/Google/Chrome/Application/chrome.exe')
    parser.add_argument('--legacy-regression', action='store_true', help='Reproduce placeholder-edition failures and a slow background import check on the copy.')
    args = parser.parse_args()
    output = ROOT / 'generated/whiskers-browser'
    output.mkdir(parents=True, exist_ok=True)
    copy = output / 'library'
    copy.mkdir(exist_ok=True)
    (copy / 'database').mkdir(exist_ok=True)
    database = copy / 'database/bank.sqlite'
    shutil.copyfile(args.database, database)
    repository = copy / 'repository'
    repository.mkdir(exist_ok=True)
    conn = sqlite3.connect(database)
    for relative, in conn.execute('SELECT relative_path FROM local_file'):
        target = repository / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(args.repository / relative, target)
    if args.second_database:
        other = sqlite3.connect(args.second_database)
        records = {}
        for table in TABLES:
            if other.execute('SELECT 1 FROM sqlite_schema WHERE name=?', (table,)).fetchone():
                cur = other.execute(f'SELECT * FROM "{table}"')
                records[table] = [dict(zip([c[0] for c in cur.description], r)) for r in cur]
        sources = [{'sha256': r['sha256']} for r in records['local_file'] if r['media_type'] == 'application/pdf']
        with conn:
            paths = append_import(conn, records, sources)
        for row in records['local_file']:
            target = repository / paths[row['sha256']]
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(args.second_repository / row['relative_path'], target)
        other.close()
    if args.legacy_regression:
        from importers.maintenance import record_failure
        from unittest.mock import patch
        with conn, patch('importers.maintenance.ACTIVATION_REVISION', 1):
            conn.execute("UPDATE syllabus_edition SET publication_version='unverified' WHERE publication_version='1'")
            for candidate in scan(conn):
                record_failure(conn, candidate, 'Paper placement changed; explicit review required.')
    initial = scan(conn)
    assert len(initial) >= 1, 'Input must contain genuinely outdated extractions.'
    initial_questions = conn.execute('SELECT id FROM question ORDER BY id').fetchall()
    initial_revisions = conn.execute('SELECT count(*) FROM question_revision').fetchone()[0]
    initial_placements = conn.execute('SELECT count(*) FROM paper_entry').fetchone()[0]
    conn.close()
    handler = functools.partial(QuietHandler, directory=str(ROOT / 'webui'))
    server = ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    from playwright.sync_api import sync_playwright
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=args.chrome, headless=True)
            context = browser.new_context(viewport={'width': 1500, 'height': 900})
            page = context.new_page()
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.add_init_script("""window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Whiskers working copy');
                FileSystemHandle.prototype.queryPermission = async () => 'granted';
                FileSystemHandle.prototype.requestPermission = async () => 'granted';""")
            page.goto(f'http://127.0.0.1:{server.server_port}/')
            if args.legacy_regression:
                page.evaluate("""async () => {
                  const {ExtractionClient} = await import('./extraction-client.js');
                  const inspect = ExtractionClient.prototype.inspect;
                  ExtractionClient.prototype.inspect = async function (...args) {
                    window.backgroundCheckActive = true;
                    await new Promise(resolve => setTimeout(resolve, 30000));
                    try { return await inspect.apply(this, args); }
                    finally { window.backgroundCheckActive = false; }
                  };
                }""")
            for path in [database, *repository.rglob('*')]:
                if path.is_file():
                    write_bank_file(page, path.relative_to(copy).as_posix(), path.read_bytes(), BANK)
            if args.legacy_regression:
                write_bank_file(page, 'import/pending-resource.txt', b'A reference awaiting review.', BANK)
            page.locator('#load-bank').click()
            page.locator('#question-list [role=option]').first.wait_for(timeout=30000)
            # Pause after the first job starts; it may finish, then no next job.
            page.wait_for_function("document.querySelector('#whiskers-status').textContent.includes('Updating') || document.querySelector('#whiskers-status').textContent.includes('extracting') || document.querySelector('#whiskers-status').textContent.includes('Saving') || document.querySelector('#whiskers-status').textContent.includes('Paused')", timeout=180000)
            if args.legacy_regression:
                assert page.evaluate('window.backgroundCheckActive === true'), 'Maintenance waited for the background import check.'
            page.locator('#activity-toggle').click()
            page.locator('#whiskers-toggle').click()
            page.locator('#close-activity').click()
            page.locator('#question-list [role=option]').first.click()
            pinned = page.locator('#question-content').inner_text()
            page.get_by_role('link', name='Source catalogue', exact=True).click()
            page.get_by_role('link', name='Questions', exact=True).click()
            page.wait_for_function("document.querySelector('#whiskers-detail').textContent.includes('1 updated this session') || !document.querySelector('#whiskers-notice').hidden", timeout=240000)
            assert '1 updated this session' in page.locator('#whiskers-detail').text_content(), page.locator('.whiskers').text_content()
            assert page.locator('#question-content').inner_text() == pinned, 'Visible revision changed during maintenance.'
            page.screenshot(path=str(output / 'browsing-after-first-update.png'))
            midway = read_bank_file(page, 'database/bank.sqlite', BANK)
            (output / 'after-first.sqlite').write_bytes(midway)
            page.reload()
            # Granted remembered handles reconnect automatically. Wait for the
            # workspace, avoiding a click racing the automatic reconnect.
            page.locator('#bank-workspace').wait_for(state='visible', timeout=30000)
            page.wait_for_function("document.querySelector('#whiskers-status').textContent.includes('Up to date') || document.querySelector('#whiskers-status').textContent.includes('Needs attention') || document.querySelector('#whiskers-status').textContent.includes('Paused')", timeout=240000)
            final_status = page.locator('.whiskers').text_content()
            assert 'Up to date' in final_status, final_status
            page.screenshot(path=str(output / 'reopened-up-to-date.png'))
            database.write_bytes(read_bank_file(page, 'database/bank.sqlite', BANK))
            conn = sqlite3.connect(database)
            assert scan(conn) == []
            assert conn.execute('SELECT id FROM question ORDER BY id').fetchall() == initial_questions
            assert conn.execute('SELECT count(*) FROM question_revision').fetchone()[0] > initial_revisions
            assert conn.execute('SELECT count(*) FROM paper_entry').fetchone()[0] == initial_placements
            assert not conn.execute('PRAGMA foreign_key_check').fetchall()
            for relative, in conn.execute('SELECT relative_path FROM local_file'):
                target = repository / relative
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(read_bank_file(page, 'repository/' + relative, BANK))
            assert not errors, errors
            evidence = {'initial_outdated': [(c['name'], c['unknown'], c['distance']) for c in initial],
                'questions_preserved': len(initial_questions), 'remaining_after_first': len(scan(sqlite3.connect(output / 'after-first.sqlite'))),
                'remaining_after_reopen': len(scan(conn)), 'status': final_status, 'browser_errors': errors}
            (output / 'evidence.json').write_text(json.dumps(evidence, indent=2))
            conn.close()
            browser.close()
            print(json.dumps(evidence, indent=2))
    finally:
        server.shutdown()
        server.server_close()


if __name__ == '__main__':
    main()
