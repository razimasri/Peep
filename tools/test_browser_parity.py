"""Production Chromium/Pyodide regression tests, with no remote PDF submission.

Build browser assets first. Install playwright==1.58.0 and its Chromium, or
pass --chrome to use a locally installed Chrome. Results go to generated/.
"""
import argparse
import base64
from collections import Counter
from contextlib import closing
import functools
import hashlib
from http.server import ThreadingHTTPServer
import io
import json
import math
import re
from pathlib import Path
import sqlite3
import sys
import threading
import zipfile
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tests"))
sys.path.insert(0, str(ROOT / "generated/browser-tools"))
from importers.browser_api import extract_document, inspect_document, expand_archive
from synthetic_paper import question_pdf, scheme_pdf, written_pdf, written_scheme_pdf, resource_archive, text_pdf
from test_scheme_lifecycle import structured_question_pdf, historical_scheme_pdf
from tagged_pdf import tagged_scheme_pdf, tagged_question_pdf
from serve_browser import BrowserHandler


class SubpathHandler(BrowserHandler):
    def log_message(self, format, *args):
        pass

    def translate_path(self, path):
        if path.startswith("/Peep/"):
            path = path[len("/Peep"):]
        return super().translate_path(path)


def expect_import_ready(page):
    from playwright.sync_api import expect
    expect(page.locator("#start-import")).to_have_text(re.compile(r"Import [\d,]+ files?"), timeout=120000)
    expect(page.locator("#start-import")).to_have_attribute("aria-busy", "false", timeout=120000)
    expect(page.locator("#start-import")).to_be_enabled(timeout=120000)


def open_import_options(page):
    if page.locator("#import-options").get_attribute("open") is None:
        page.locator("#import-options > summary").click()


def compare(expected, actual, path="result"):
    if type(expected) in (int, float) and type(actual) in (int, float):
        if not math.isclose(expected, actual, rel_tol=0, abs_tol=0.002):
            raise AssertionError(f"{path}: {expected} != {actual}")
    elif isinstance(expected, dict):
        if expected.keys() != actual.keys():
            raise AssertionError(f"{path}: keys differ")
        for key in expected:
            compare(expected[key], actual[key], f"{path}.{key}")
    elif isinstance(expected, list):
        if len(expected) != len(actual):
            raise AssertionError(f"{path}: lengths {len(expected)} != {len(actual)}")
        for index, (left, right) in enumerate(zip(expected, actual)):
            compare(left, right, f"{path}[{index}]")
    elif expected != actual:
        raise AssertionError(f"{path}: {str(expected)[:180]} != {str(actual)[:180]}")


def semantic(result):
    # Environment versions are reported, not compared as extraction revisions.
    return {key: value for key, value in result.items() if key not in {"provenance", "record_times"}}


BANK_NAME = "Science bank"
SCREENSHOTS = True
SAVED_BANK_NAME = "Existing bank"


def write_bank_file(page, path, data, bank=BANK_NAME):
    page.evaluate("""async ({bank, path, data}) => {
      const root = await navigator.storage.getDirectory();
      let folder = await root.getDirectoryHandle(bank, {create: true});
      const parts = path.split('/');
      const filename = parts.pop();
      for (const part of parts) folder = await folder.getDirectoryHandle(part, {create: true});
      const file = await folder.getFileHandle(filename, {create: true});
      const stream = await file.createWritable();
      await stream.write(Uint8Array.from(atob(data), character => character.charCodeAt(0)));
      await stream.close();
    }""", {"bank": bank, "path": path, "data": base64.b64encode(data).decode("ascii")})


def read_bank_file(page, path, bank=BANK_NAME):
    encoded = page.evaluate("""async ([bank, path]) => {
      let folder = await (await navigator.storage.getDirectory()).getDirectoryHandle(bank);
      const parts = path.split("/");
      const name = parts.pop();
      for (const part of parts) folder = await folder.getDirectoryHandle(part);
      const file = await (await folder.getFileHandle(name)).getFile();
      const reader = new FileReader();
      const done = new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.onerror = () => reject(reader.error);
      });
      reader.readAsDataURL(file);
      return done;
    }""", [bank, path])
    return base64.b64decode(encoded, validate=True)


def verify_portable_library(page, folder):
    from importers.identities import part_references
    from presentation import read_question_revision

    database = folder / "database/bank.sqlite"
    database.parent.mkdir(parents=True, exist_ok=True)
    database.write_bytes(read_bank_file(page, "database/bank.sqlite"))
    with closing(sqlite3.connect(database)) as conn:
        assert conn.execute("PRAGMA integrity_check").fetchall() == [("ok",)]
        assert not conn.execute("PRAGMA foreign_key_check").fetchall()
        assert conn.execute("SELECT count(*) FROM question").fetchone() == (2,)
        for relative, sha256, embedded in conn.execute(
                "SELECT f.relative_path, f.sha256, c.content FROM local_file f LEFT JOIN file_content c ON c.file_id=f.id"):
            if embedded is not None:
                assert hashlib.sha256(embedded).hexdigest() == sha256
                continue
            data = read_bank_file(page, "repository/" + relative)
            assert hashlib.sha256(data).hexdigest() == sha256
            target = folder / "repository" / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
        assert not conn.execute("""SELECT 1 FROM part_source ps JOIN source_region sr ON sr.id=ps.region_id
            JOIN question_part pp ON pp.id=ps.part_id JOIN question_revision qr ON qr.id=pp.revision_id
            JOIN extraction_run er ON er.id=qr.extraction_run_id WHERE er.document_id<>sr.document_id""").fetchall()
        for revision, in conn.execute("SELECT id FROM question_revision"):
            assert read_question_revision(conn, revision)["parts"]
            assert part_references(conn, revision)
        assert not conn.execute("SELECT 1 FROM extraction_run WHERE raw_snapshot_file_id IS NOT NULL").fetchall()
        assert not conn.execute("SELECT 1 FROM local_file WHERE relative_path LIKE 'extractions/%'").fetchall()
        assert conn.execute("SELECT count(*) FROM extraction_run").fetchone() == (3,)
        assert conn.execute("SELECT answer_text FROM mark_entry").fetchone() == ("B",)


def saved_bank_fixture(page, output, data, written, scheme):
    sources = [
        (1, "north-2022-a.pdf", "question_paper", data),
        (2, "north-marking.pdf", "mark_scheme", scheme),
        (3, "north-examiner.pdf", "examiner_report", written),
    ]
    saved_bank = output / "saved-bank.sqlite"
    with closing(sqlite3.connect(":memory:")) as database:
        database.executescript((ROOT / "schema/question_bank.sql").read_text(encoding="utf-8"))
        for doc_id, name, kind, contents in sources:
            database.execute("INSERT INTO local_file VALUES (?, ?, ?, 'application/pdf', ?)",
                             (doc_id, hashlib.sha256(contents).hexdigest(), name, len(contents)))
            database.execute("INSERT INTO document (id, file_id, kind, original_filename) VALUES (?, ?, ?, ?)",
                             (doc_id, doc_id, kind, name))
            write_bank_file(page, "repository/" + name, contents, SAVED_BANK_NAME)
        database.executescript("""
            INSERT INTO syllabus VALUES
                (1, 'North Board', 'N102', 'Certificate', 'Biology'),
                (2, 'North Board', 'N303', 'Certificate', 'Physics'),
                (3, 'Coastal Board', 'C201', 'Certificate', 'Geography');
            INSERT INTO syllabus_edition (id, syllabus_id, first_exam_year, last_exam_year, publication_version)
                SELECT id, id, 2022, 2025, 'fixture' FROM syllabus;
            INSERT INTO assessment_format VALUES (1, 'fixture', '1', 'Synthetic assessment');
            INSERT INTO paper (id, exam_year, series_code) VALUES (1, 2022, 'Winter'), (2, 2024, 'Spring');
            INSERT INTO paper_entry (paper_id, edition_id, exam_year, series_code, component_code, variant_code, assessment_format_id)
                VALUES (1, 1, 2022, 'Winter', 'Theory', 'A', 1), (1, 2, 2022, 'Winter', 'Theory', 'A', 1),
                       (2, 1, 2024, 'Spring', 'Applied', 'B', 1);
            INSERT INTO paper_document VALUES (1, 1), (1, 2);
            INSERT INTO series_document VALUES (1, 2022, 'Winter', 3);
            INSERT INTO question (id, origin, paper_id, source_key, printed_label)
                VALUES (100, 'authored', NULL, NULL, NULL), (101, 'paper', 1, 'Q1', '1'), (102, 'paper', 2, 'Q1', '1');
            INSERT INTO question_revision (id, question_id, revision_number) SELECT id, id, 1 FROM question;
            INSERT INTO question_part (id, revision_id, part_path, position, maximum_marks)
                VALUES (100, 100, '', 0, NULL), (101, 101, '', 0, NULL), (102, 102, '', 0, 4);
            INSERT INTO question_part (id, revision_id, parent_id, part_path, position, maximum_marks)
                VALUES (103, 101, 101, '(a)', 0, 1), (104, 101, 101, '(b)', 1, 2);
            INSERT INTO content_block (part_id, position, kind, plain_text)
                VALUES (100, 0, 'text', 'A question from the saved bank.'),
                       (101, 0, 'text', 'Explain an osmosis transfer.'), (102, 0, 'text', 'Describe a spring field study.');
            INSERT INTO mark_scheme (id, authored_revision_id) VALUES (1, 101);
            INSERT INTO mark_entry (id, scheme_id, position, answer_text) VALUES (1, 1, 0, 'Water moves through the membrane.');
            INSERT INTO part_mark_entry VALUES (103, 1, 'approved');

            WITH RECURSIVE numbers(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM numbers WHERE n<160)
            INSERT INTO paper (id, exam_year, series_code) SELECT 1000+n, 2023, 'Autumn' FROM numbers;
            INSERT INTO paper_entry (paper_id, edition_id, exam_year, series_code, component_code, variant_code, assessment_format_id)
                SELECT id, 3, exam_year, series_code, 'Fieldwork', printf('%03d',id-1000), 1 FROM paper WHERE id>1000;
            WITH RECURSIVE numbers(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM numbers WHERE n<20000)
            INSERT INTO question (id, origin, paper_id, source_key, printed_label)
                SELECT 10000+n, 'paper', 1001+(n-1)/125, 'Q'||((n-1)%125+1), ((n-1)%125+1) FROM numbers;
            INSERT INTO question_revision (id, question_id, revision_number) SELECT id, id, 1 FROM question WHERE id>10000;
            INSERT INTO question_part (id, revision_id, part_path, position, maximum_marks)
                SELECT id, id, '', 0, 1 FROM question WHERE id>10000;
            INSERT INTO content_block (part_id, position, kind, plain_text)
                SELECT id, 0, 'text', 'Synthetic fieldwork question '||(id-10000) FROM question WHERE id>10000;
        """)
        saved_bank.write_bytes(database.serialize())
    write_bank_file(page, "database/bank.sqlite", saved_bank.read_bytes(), SAVED_BANK_NAME)


def check_question_explorer(page, output):
    from playwright.sync_api import expect

    tree = page.get_by_role("tree", name="Explorer")
    results = page.get_by_role("listbox", name="Questions")
    group = page.get_by_label("Group questions")
    count = page.locator("#question-count")
    crumbs = page.get_by_role("navigation", name="Question scope")

    def branch(name):
        return tree.get_by_role("treeitem").filter(has=page.get_by_text(name, exact=True))

    def expand(name):
        branch(name).locator("[data-toggle]").click()
        expect(branch(name)).to_have_attribute("aria-expanded", "true")

    expect(count).to_have_text("20,003 questions", timeout=20000)
    expect(page.locator("#question-content")).to_contain_text("A question from the saved bank.")
    expand("North Board")
    expect(count).to_have_text("20,003 questions")
    expect(branch("North Board").locator(".tree-count")).to_have_text("2")
    branch("N303 · Physics").click()
    expect(count).to_have_text("1 question")
    expect(results.get_by_role("option")).to_have_attribute("data-question-key", "saved:101")
    branch("N102 · Biology").click()
    expect(count).to_have_text("2 questions")
    expand("N102 · Biology")
    expect(count).to_have_text("2 questions")
    branch("2022").click()
    expect(count).to_have_text("1 question")
    question = results.get_by_role("option")
    expect(question).to_contain_text("north-2022-a.pdf")
    expect(question).to_contain_text("3 marks")
    expect(question).to_contain_text("osmosis transfer")
    question.click()
    expect(question).to_have_attribute("data-question-key", "saved:101")
    expect(page.locator("#question-content")).to_contain_text("osmosis transfer")
    page.get_by_role("button", name="Mark scheme", exact=True).click()
    expect(page.locator("#material-content")).to_contain_text("Water moves through the membrane")
    page.get_by_role("button", name="Examiner report", exact=True).click()
    expect(page.locator("#material-content")).to_contain_text("north-examiner.pdf")
    page.get_by_role("button", name="Source", exact=True).click()
    locate = page.locator("#material-content").get_by_role("button", name="Locate PDF")
    if locate.count():
        locate.click()
    expect(page.locator("#material-content").get_by_role("link", name="Open PDF")).to_be_visible()

    group.select_option(label="By year")
    expect(branch("N102 · Biology")).to_have_attribute("aria-selected", "true")
    expect(crumbs.get_by_text("N102 · Biology", exact=True)).to_have_attribute("aria-current", "location")
    expect(question).to_have_attribute("data-question-key", "saved:101")
    group.select_option(label="By component")
    expect(page.locator("#scope-carried")).to_be_visible()
    expect(count).to_have_text("1 question")
    branch("Component Theory").click()
    expect(branch("Component Theory")).to_have_attribute("aria-selected", "true")
    expand("Component Theory")
    expand("North Board")
    expand("N102 · Biology")
    expand("2022")
    expand("Winter")
    branch("Variant A").click()
    expect(question).to_have_attribute("data-question-key", "saved:101")
    group.select_option(label="By syllabus")
    expect(branch("Variant A")).to_have_attribute("aria-selected", "true")

    search = page.get_by_role("searchbox", name="Search questions")
    search.fill("spring field")
    expect(count).to_have_text("0 questions")
    expect(page.locator("#no-matches")).to_be_visible()
    whole_bank = page.get_by_role("checkbox", name="Search entire library")
    whole_bank.check()
    expect(count).to_have_text("1 question")
    expect(question).to_have_attribute("data-question-key", "saved:102")
    page.get_by_role("link", name="Catalogue", exact=True).click()
    page.get_by_role("link", name="Questions", exact=True).click()
    expect(search).to_have_value("spring field")
    expect(whole_bank).to_be_checked()
    expect(branch("Variant A")).to_have_attribute("aria-selected", "true")
    search.fill("")
    whole_bank.uncheck()
    expect(question).to_have_attribute("data-question-key", "saved:101")
    expect(group).to_have_value("syllabus")
    page.get_by_role("button", name="Hide explorer").click()
    expect(tree).to_be_hidden()
    page.get_by_role("button", name="Show explorer").click()
    expect(branch("Variant A")).to_have_attribute("aria-selected", "true")
    page.get_by_role("button", name="Hide materials").click()
    expect(page.locator("#question-materials")).to_be_hidden()
    page.get_by_role("button", name="Show materials").click()
    width = page.locator("#question-explorer").bounding_box()["width"]
    divider = page.get_by_role("separator", name="Resize explorer")
    divider.press("ArrowRight")
    assert page.locator("#question-explorer").bounding_box()["width"] > width
    width = page.locator("#question-explorer").bounding_box()["width"]
    bounds = divider.bounding_box()
    x, y = bounds["x"] + bounds["width"] / 2, bounds["y"] + bounds["height"] / 2
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + 20, y)
    page.mouse.up()
    assert page.locator("#question-explorer").bounding_box()["width"] > width
    if SCREENSHOTS:
        page.screenshot(path=str(output / "question-explorer.png"))

    crumbs.get_by_role("button", name="All questions").click()
    branch("Unclassified").click()
    expect(count).to_have_text("1 question")
    expect(page.locator("#question-content")).to_contain_text("A question from the saved bank.")
    crumbs.get_by_role("button", name="All questions").click()
    expect(count).to_have_text("20,003 questions")
    assert results.get_by_role("option").count() < 45
    results.press("End")
    expect(page.locator("#question-content")).to_contain_text("Synthetic fieldwork question 20000")
    assert results.get_by_role("option").count() < 45
    for name in ("Coastal Board", "C201 · Geography", "2023", "Autumn", "Component Fieldwork"):
        expand(name)
    assert tree.get_by_role("treeitem").count() < 55
    tree.press("End")
    active = tree.get_attribute("aria-activedescendant")
    assert active and tree.locator(f"#{active}").count() == 1

    # A future shorter preset can retain a detailed scope without incorrectly
    # treating the nearest broader branch as an equivalent selection.
    assert page.evaluate("""async () => {
      const {createQuestionIndex, hierarchies, paperScope} = await import('./question-hierarchy.js');
      const paper = {paper: ['North Board', 'N102', 2022, 'Winter', 'Theory', 'A']};
      const index = createQuestionIndex([{entries: [paper]}]);
      const scope = paperScope(paper, 'syllabus');
      hierarchies.testShort = {name: 'Short test preset', order: ['board', 'syllabus']};
      try {
        return index.findPath(scope, 'testShort').length === 0 && index.members(scope, 'testShort').length === 1;
      } finally {
        delete hierarchies.testShort;
      }
    }""")


def check_choice_tables(page):
    """Table rows replace duplicate plain choices without hiding richer content."""
    actual = page.evaluate("""async () => {
      const {choiceInTable, nativeTable} = await import('./question-layout.js');
      const text = value => ({kind: 'text', runs: [{text: value}]});
      const table = {cells: [['Option', 'Value', 'Detail'], ['A', 'first', 'second']],
        header_rows: [[{column: 0, text: 'Option'}, {column: 1, text: 'Value'}, {column: 2, text: 'Detail'}]]};
      const blocks = [{table}];
      const choice = {label: 'A', blocks: [text('A'), text('first  second')]};
      const visible = nativeTable(table);
      document.body.append(visible);
      const selectionRows = ['A', 'B', 'C', 'D'].map((label, index) => [label,
        index < 2 ? 'producing organisms with a\\ngreater chance of survival in the wild'
          : 'producing organisms with\\nincreased economic importance',
        index % 2 ? 'plants only' : 'animals and plants']);
      const result = {
        duplicate: choiceInTable(choice, blocks),
        reversedCells: choiceInTable({...choice, blocks: [text('second'), text('first'), text('A')]}, blocks),
        changedCell: choiceInTable({...choice, blocks: [text('second'), text('first extra')]}, blocks),
        repeatedCell: choiceInTable({...choice, blocks: [text('first first')]}, blocks),
        artificialSelection: selectionRows.every(([label, purpose, organisms]) =>
          choiceInTable({label, blocks: [text(organisms), text(purpose.replace(/\\s+/g, ' '))]},
            [{table: {cells: selectionRows}}])),
        different: choiceInTable({...choice, blocks: [text('different')]}, blocks),
        missingTable: choiceInTable(choice, []),
        math: choiceInTable({...choice, blocks: [{kind: 'text', runs: [{text: 'first second', latex: 'x'}]}]}, blocks),
        artwork: choiceInTable({...choice, blocks: [{...text('first second'), asset: {}}]}, blocks),
        row: [...visible.rows[1].cells].map(cell => cell.textContent),
      };
      visible.remove();
      return result;
    }""")
    compare({"duplicate": True, "reversedCells": True, "changedCell": False, "repeatedCell": False,
             "artificialSelection": True,
             "different": False, "missingTable": False,
             "math": False, "artwork": False, "row": ["A", "first", "second"]}, actual)


def switch_library(page, name):
    """Drain background work before switching through the visible folder picker."""
    from playwright.sync_api import expect

    # Both services restart for each opened library. Pause their scheduling so
    # another scan cannot begin between Playwright's click and the switch guard.
    if not page.locator("#activity").is_visible():
        page.locator("#activity-toggle").click()
    maintenance = page.locator("#whiskers-toggle")
    if maintenance.is_enabled() and maintenance.inner_text() == "Pause":
        maintenance.click()
    watcher = page.locator("#pause-watch")
    if watcher.inner_text() == "Pause watching":
        watcher.click()
    page.locator("#close-activity").click()
    change = page.get_by_role("button", name="Change library", exact=True)
    expect(change).to_be_enabled(timeout=120000)
    change.click()
    expect(page.locator("#bank-start")).to_be_visible()
    page.evaluate("name => { window.bankToOpen = name; }", name)
    page.get_by_role("button", name="Choose another folder", exact=True).click()
    expect(page.locator("#bank-name")).to_have_text(name)


def check_workspace(page, output, data, written, scheme, portable):
    from playwright.sync_api import expect

    def pdf(name, contents):
        return {"name": name, "mimeType": "application/pdf", "buffer": contents}

    def navigate(name):
        page.get_by_role("link", name=name, exact=True).click()

    saved_bank_fixture(page, output, data, written, scheme)

    expect(page.get_by_role("heading", name="Open your library")).to_be_visible()
    expect(page.locator("#bank-workspace")).to_be_hidden()
    page.get_by_role("button", name="Open existing library", exact=True).click()
    expect(page.locator("#folder-status")).to_contain_text("does not contain a Peep library")
    page.get_by_role("button", name="Create a library", exact=True).click()
    expect(page.locator("#bank-name")).to_have_text(BANK_NAME)
    expect(page.locator("#question-count")).to_have_text("0 questions")
    expect(page.locator("#bank-empty")).to_contain_text("Copy your source folders or PDFs into Science bank/import")
    archive = portable.parent / "0 Sources"
    archive.mkdir(exist_ok=True)
    for name, contents in [("0654_m25_qp_12.pdf", data), ("0654_m25_ms_12.pdf", scheme), ("corrupt.pdf", b"Not a PDF")]:
        (archive / name).write_bytes(contents)
    page.locator(".toolbar").get_by_role("button", name="Import folder").click()
    with page.expect_file_chooser() as chooser:
        page.get_by_role("button", name="Copy an archive folder").click()
    chooser.value.set_files(str(archive))
    expect(page.locator("#intake-status")).to_contain_text("3 files added")
    expect_import_ready(page)
    with page.expect_file_chooser() as chooser:
        page.get_by_role("button", name="Add a PDF to the folder", exact=True).click()
    chooser.value.set_files(pdf("0654_s25_qp_32.pdf", written))
    expect(page.locator("#intake-status")).to_contain_text("Added import/0654_s25_qp_32.pdf")
    expect_import_ready(page)
    with page.expect_file_chooser() as chooser:
        page.get_by_role("button", name="Add a PDF to the folder", exact=True).click()
    chooser.value.set_files(pdf("0654_s25_qp_32.pdf", b"Different contents"))
    expect(page.locator("#intake-status")).to_contain_text("already exists. Rename the PDF")
    copied = page.evaluate("""async () => {
      const root = await navigator.storage.getDirectory();
      const bank = await root.getDirectoryHandle('Science bank');
      const intake = await bank.getDirectoryHandle('import');
      const handle = await intake.getFileHandle('0654_s25_qp_32.pdf');
      return Array.from(new Uint8Array(await (await handle.getFile()).arrayBuffer()));
    }""")
    compare(list(written), copied, "staged PDF")
    open_import_options(page)
    page.get_by_role("button", name="Process 0654_s25_qp_32.pdf first").click()
    expect(page.get_by_role("button", name="Process 0654_s25_qp_32.pdf first")).to_have_attribute("aria-pressed", "true")
    expect(page.locator("#import-review")).to_contain_text("Could not identify the PDF")
    scheme_picker = page.get_by_label("Mark scheme", exact=True)
    scheme_checkbox = page.get_by_role("checkbox", name="import/0 Sources/0654_m25_ms_12.pdf", exact=True)
    expect(scheme_picker).not_to_have_value("")
    expect(scheme_checkbox).to_be_disabled()
    expect(page.locator("#import-review")).to_contain_text("Included with 0654_m25_qp_12.pdf")
    scheme_picker.select_option(label="Extract paper alone")
    expect(scheme_checkbox).to_be_enabled()
    scheme_picker.select_option(label="0654_m25_ms_12.pdf")
    expect(scheme_checkbox).to_be_disabled()
    page.evaluate("""() => {
      const progress = document.querySelector('#overall-progress');
      window.importProgressSeen = false;
      new MutationObserver(() => {
        if (progress.getClientRects().length && progress.hasAttribute('value') && progress.max > 0) window.importProgressSeen = true;
      }).observe(progress, { attributes: true });
    }""")
    page.locator("#start-import").click()
    expect(page.locator("#activity")).to_be_visible()
    expect(page.locator("#job-list li").first).to_contain_text("0654_s25_qp_32.pdf")
    page.wait_for_function("importProgressSeen")
    expect(page.locator("#batch-status")).to_have_text("Importing documents…")
    # A separate maintenance meter stays mounted while imports own the worker.
    expect(page.locator("#activity progress:visible")).to_have_count(1)
    expect(page.locator("#overall-progress")).to_be_visible()
    expect(page.locator("#whiskers-progress")).to_be_hidden()
    page.locator("#close-activity").click()
    page.wait_for_function("""document.querySelector('#job-list [data-status=failed]') ||
        document.querySelector('#question-count').textContent === '2 questions'""")
    expect(page.locator("#job-list [data-status=failed]")).to_have_count(0)
    expect(page.locator("#question-count")).to_have_text("2 questions", timeout=120000)

    page.get_by_role("button", name="Activity", exact=True).click()
    expect(page.locator("#job-list li.activity-row[data-status='saved'], #job-list li.activity-row[data-status='partial']")).to_have_count(2)
    page.locator("#close-activity").click()
    page.locator("#question-search").fill("temperature")
    expect(page.locator("#question-count")).to_have_text("1 question")
    expect(page.locator("#question-list [aria-current='true']")).to_have_count(1)
    selection = page.locator("#question-list [aria-current='true']").get_attribute("data-question-key")
    expect(page.locator("#material-content")).to_contain_text("B")
    page.get_by_role("button", name="Source", exact=True).click()
    expect(page.locator("#material-content").get_by_role("link", name="Open PDF", exact=False)).to_be_visible()
    navigate("Catalogue")
    expect(page.locator("#catalogue-count")).to_contain_text("3 documents")
    navigate("Questions")
    expect(page.locator("#question-search")).to_have_value("temperature")
    expect(page.locator("#question-list [aria-current='true']")).to_have_attribute("data-question-key", selection)
    expect(page.get_by_role("button", name="Source", exact=True)).to_have_attribute("aria-pressed", "true")
    assert (archive / "0654_m25_qp_12.pdf").read_bytes() == data
    verify_portable_library(page, portable)
    if SCREENSHOTS:
        page.screenshot(path=str(output / "question-bank.png"), full_page=True)

    # A reload creates a new app and worker. The browser bank still opens and
    # original PDFs, results and source links survive independently of the tab.
    page.reload()
    expect(page.locator("#bank-name")).to_have_text(BANK_NAME)
    expect(page.locator("#question-search")).to_have_value("temperature")
    expect(page.locator("#question-count")).to_have_text("1 question")
    page.locator("#question-search").fill("")
    expect(page.locator("#question-count")).to_have_text("2 questions")
    # Reintroduce an exact original after repository publication cleaned intake.
    # Watching prepares a review without opening the modal, and subsequent polls
    # do not repeat Python inspection for unchanged files.
    page.evaluate("""async () => {
      const {ExtractionClient} = await import('./extraction-client.js');
      const inspect = ExtractionClient.prototype.inspect;
      window.inspectionCalls = 0;
      window.checkProgressSeen = false;
      new MutationObserver(() => {
        if (document.getElementById('overall-progress').hasAttribute('value')) window.checkProgressSeen = true;
      }).observe(document.getElementById('overall-progress'), {attributes: true});
      ExtractionClient.prototype.inspect = function (...args) {
        window.inspectionCalls++;
        return inspect.apply(this, args);
      };
    }""")
    write_bank_file(page, "import/0 Sources/0654_m25_qp_12.pdf", data)
    expect(page.locator("#import-review")).to_contain_text("Already in the library", timeout=120000)
    expect(page.locator("#import-dialog")).not_to_have_attribute("open", "")
    assert page.evaluate("inspectionCalls") >= 1
    assert page.evaluate("checkProgressSeen")
    inspected = page.evaluate("inspectionCalls")
    page.wait_for_timeout(11000)
    assert page.evaluate("inspectionCalls") == inspected
    # Pause checks while a second nested file arrives, then resume immediately.
    page.locator("#activity-toggle").click()
    expect(page.locator("#watch-status")).to_contain_text("No new files to import")
    page.locator("#pause-watch").click()
    write_bank_file(page, "import/nested/watched.txt", b"A resource awaiting review")
    page.wait_for_timeout(11000)
    expect(page.locator("#import-review")).not_to_contain_text("watched.txt")
    page.locator("#pause-watch").click()
    expect(page.locator("#import-review")).to_contain_text("watched.txt", timeout=30000)
    assert page.evaluate("inspectionCalls") == inspected + 1
    expect(page.locator("#import-dialog")).not_to_have_attribute("open", "")
    page.evaluate("""async bank => {
      const root = await navigator.storage.getDirectory();
      const folder = await root.getDirectoryHandle(bank);
      const intake = await folder.getDirectoryHandle('import');
      await intake.removeEntry('nested', {recursive: true});
    }""", BANK_NAME)
    expect(page.locator("#import-review")).not_to_contain_text("watched.txt", timeout=30000)
    page.locator("#close-activity").click()
    page.locator(".toolbar").get_by_role("button", name="Import folder").click()
    expect(page.locator("#import-review")).to_contain_text("Already in the library", timeout=120000)
    expect(page.locator("#start-import")).to_be_disabled()
    page.locator("#import-dialog").get_by_role("button", name="Close", exact=True).click()

    # An external SQLite publication refreshes the catalogue without reopening
    # the bank. Restore the original filename before the remaining workflows.
    navigate("Catalogue")
    page.locator("#source-search").fill("")
    original_db = read_bank_file(page, "database/bank.sqlite")
    with closing(sqlite3.connect(":memory:")) as external:
        external.deserialize(original_db)
        external.execute("UPDATE document SET original_filename='externally-renamed.pdf' WHERE original_filename='0654_m25_qp_12.pdf'")
        external.commit()
        write_bank_file(page, "database/bank.sqlite", external.serialize())
    expect(page.locator("#source-list")).to_contain_text("externally-renamed.pdf", timeout=30000)
    write_bank_file(page, "database/bank.sqlite", original_db)
    expect(page.locator("#source-list")).not_to_contain_text("externally-renamed.pdf", timeout=30000)
    navigate("Questions")

    # Opening another bank preserves the SQLite question and excludes imports
    # from the previous folder. The first bank still owns its original results.
    switch_library(page, SAVED_BANK_NAME)
    check_question_explorer(page, output)
    switch_library(page, BANK_NAME)
    expect(page.locator("#question-count")).to_have_text("2 questions")


def check_import_recovery(page):
    import pymupdf
    from playwright.sync_api import expect

    def pause_background_writers():
        # Byte-for-byte rollback checks must not include an unrelated Whiskers
        # checkpoint. Maintenance has its own end-to-end verification tool.
        page.evaluate("""() => {
          for (const id of ['whiskers-toggle', 'pause-watch']) {
            const control = document.getElementById(id);
            if (control.textContent.startsWith('Pause')) control.click();
          }
        }""")
        expect(page.locator('#change-bank')).to_have_attribute('data-maintenance-busy', 'false', timeout=120000)

    pause_background_writers()

    def cover_pdf(name, text):
        with pymupdf.open() as pdf:
            pdf.new_page().insert_text((50, 70), text)
            return {"name": name, "mimeType": "application/pdf", "buffer": pdf.tobytes()}

    broken = cover_pdf("0654_s25_qp_42.pdf", "Cambridge IGCSE\n0654/42\nPaper 4 Theory (Extended)\nMay/June 2025\nQuestion Paper")
    reference = cover_pdf("reference.pdf", "Original reference material for the browser test.")
    write_bank_file(page, "import/" + broken["name"], broken["buffer"])
    write_bank_file(page, "import/" + reference["name"], reference["buffer"])
    button = page.locator(".toolbar").get_by_role("button", name="Import folder")

    def review():
        button.click()
        if not page.get_by_role("checkbox", name="import/reference.pdf", exact=True).count():
            page.get_by_role("button", name="Refresh inventory", exact=True).click()
        # A restart preserves exclusions and failed jobs require explicit retry.
        open_import_options(page)
        reference_check = page.get_by_role("checkbox", name="import/reference.pdf", exact=True)
        expect(reference_check).to_be_enabled(timeout=120000)
        reference_check.check()
        page.get_by_role("checkbox", name="import/" + broken["name"], exact=True).check()
        expect_import_ready(page)

    review()
    # Hold the active file read long enough to click Cancel. The worker and the
    # subsequent retry still execute real extraction.
    page.evaluate("""() => {
      window.originalFileRead = File.prototype.arrayBuffer;
      File.prototype.arrayBuffer = async function () {
        if (this.name === '0654_s25_qp_42.pdf') await new Promise(resolve => { window.releaseFileRead = resolve; });
        return originalFileRead.call(this);
      };
    }""")
    page.locator("#start-import").click()
    expect(page.locator("#job-list [data-status='active']")).to_contain_text(broken["name"])
    expect(page.locator("#job-list [data-status='queued']")).to_contain_text(reference["name"])
    page.wait_for_function("typeof window.releaseFileRead === 'function'")
    page.locator("#close-activity").click()
    page.get_by_role("link", name="Catalogue", exact=True).click()
    expect(page.locator("#catalogue-count")).to_contain_text("3 documents")
    page.get_by_role("link", name="Questions", exact=True).click()
    expect(page.locator("#question-count")).to_have_text("2 questions")
    page.get_by_role("button", name="Activity", exact=True).click()
    page.get_by_role("button", name="Cancel remaining").click()
    page.evaluate("() => { File.prototype.arrayBuffer = originalFileRead; releaseFileRead(); }")
    expect(page.locator("#job-list [data-status='cancelled']")).to_have_count(2)
    expect(page.locator("#question-count")).to_have_text("2 questions")
    page.locator("#job-list [data-status='cancelled']").filter(has_text=broken["name"]).get_by_role("button", name="Review and retry").click()
    expect(page.locator("#import-review")).to_contain_text(broken["name"], timeout=120000)
    page.locator("#import-dialog").get_by_role("button", name="Close", exact=True).click()
    page.locator("#close-activity").click()
    # Denial after review and termination after writing the replacement stream
    # must leave the previously published image byte-for-byte intact.
    baseline = read_bank_file(page, "database/bank.sqlite")
    review()
    page.get_by_role("checkbox", name="import/" + broken["name"], exact=True).uncheck()
    page.evaluate("""() => { FileSystemHandle.prototype.queryPermission = async () => 'denied'; }""")
    page.locator("#start-import").click()
    expect(page.locator("#job-list [data-status=failed]").first).to_contain_text("Write access is required")
    assert read_bank_file(page, "database/bank.sqlite") == baseline
    page.reload()
    expect(page.locator("#bank-name")).to_have_text(BANK_NAME)
    pause_background_writers()
    baseline = read_bank_file(page, "database/bank.sqlite")
    review()
    page.get_by_role("checkbox", name="import/" + broken["name"], exact=True).uncheck()
    page.evaluate("""() => {
      const create = FileSystemFileHandle.prototype.createWritable;
      FileSystemFileHandle.prototype.createWritable = async function(options) {
        const stream = await create.call(this, options);
        if (this.name === 'bank.sqlite') {
          const write = stream.write.bind(stream);
          stream.write = async bytes => { await write(bytes); window.savePending = true; await new Promise(() => {}); };
        }
        return stream;
      };
    }""")
    page.locator("#start-import").click()
    page.wait_for_function("window.savePending")
    page.reload()
    expect(page.locator("#bank-name")).to_have_text(BANK_NAME)
    pause_background_writers()
    assert read_bank_file(page, "database/bank.sqlite") == baseline
    review()
    page.locator("#start-import").click()
    expect(page.locator("#job-list [data-status='failed']")).to_contain_text(broken["name"], timeout=120000)
    expect(page.locator("#job-list [data-status='catalogued']")).to_contain_text(reference["name"])
    expect(page.locator("#question-count")).to_have_text("2 questions")
    page.locator("#job-list [data-status='catalogued']").get_by_role("link", name="View source").click()
    expect(page.locator("#source-list")).to_contain_text("Available")
    expect(page.locator("#source-list").get_by_role("link", name="Open PDF")).to_be_visible()


def check_moving_and_recovery(page, portable, written, result):
    from playwright.sync_api import expect
    from importers.library_folder import add_paper
    from import_paper import import_native

    def open_copy(folder, name):
        for path in folder.rglob("*"):
            if path.is_file():
                write_bank_file(page, path.relative_to(folder).as_posix(), path.read_bytes(), name)
        switch_library(page, name)

    # Append with the native adapter to the exact SQLite file made by the browser.
    with TemporaryDirectory() as scratch:
        archive = Path(scratch)
        source = archive / "0654_s25_qp_33.pdf"
        source.write_bytes(written_pdf(variant="3"))
        assert add_paper(portable, source) == 1
        assert source.is_file()
        # Exercise the actual on-disk folder input used by read-only browsers.
        reader = page.context.new_page()
        try:
            reader.add_init_script("window.showDirectoryPicker = undefined")
            reader.goto(page.url.split("#")[0])
            with reader.expect_file_chooser() as chooser:
                reader.get_by_role("button", name="Open existing library", exact=True).click()
            chooser.value.set_files(str(portable))
            expect(reader.locator("#question-count")).to_have_text("3 questions")
            expect(reader.locator("#save-status")).to_have_text("Read-only copy")
        finally:
            reader.close()
        open_copy(portable, "Moved library")
        expect(page.locator("#question-count")).to_have_text("3 questions")
        page.get_by_role("link", name="Catalogue", exact=True).click()
        expect(page.locator("#source-list")).to_contain_text(source.name)

        native = archive / "native"
        native_source = archive / "0654_m25_qp_12.pdf"
        native_source.write_bytes(question_pdf())
        # Generate an actual native paper in the schema used before ZIP intake.
        from unittest.mock import patch
        old_ddl = (ROOT / "schema/question_bank.sql").read_text(encoding="utf-8")
        old_ddl = old_ddl.replace("'other',\n        'pre_release_material', 'administrative_notice', 'archive', 'resource'", "'other'")
        old_ddl = "".join(line for line in old_ddl.splitlines(keepends=True) if "structure_json" not in line)
        old_schema = archive / "older-schema.sql"
        old_schema.write_text(old_ddl + "\nDROP TABLE document_occurrence; DROP TABLE document_identity;", encoding="utf-8")
        with patch("cambridge_store.SCHEMA", old_schema):
            import_native(native_source, native / "database/bank.sqlite", native / "repository")
        open_copy(native, "Python library")
        expect(page.locator("#question-count")).to_have_text("1 question")

    # Seed the original per-folder IndexedDB format. Drop one component snapshot
    # to ensure recovery preserves unknown provenance rather than recomputing it.
    result["records"]["extraction_run"][0].pop("components_json")
    result["runs"][0]["components"] = {}
    result.pop("record_times")
    page.evaluate("""async ([bytes, result]) => {
      const open = name => new Promise(resolve => { const r = indexedDB.open(name); r.onsuccess = () => resolve(r.result); });
      const db = await open("peep");
      const banks = await new Promise(resolve => {
        const r = db.transaction("settings").objectStore("settings").get("bank-libraries"); r.onsuccess = () => resolve(r.result);
      });
      db.close();
      const id = banks.find(bank => bank.handle.name === "Python library").id;
      const legacy = await new Promise(resolve => {
        const request = indexedDB.open("peep-question-bank:" + id, 1);
        request.onupgradeneeded = () => {
          request.result.createObjectStore("papers", {keyPath:"key"});
          request.result.createObjectStore("documents", {keyPath:"sha256"});
        };
        request.onsuccess = () => resolve(request.result);
      });
      const tx = legacy.transaction(["papers", "documents"], "readwrite");
      const identity = ["Cambridge", "0654", 2025, "s", "3", "2"];
      const key = JSON.stringify(identity), sha256 = result.source_sha256;
      const file = new File([new Uint8Array(bytes)], "0654_s25_qp_32.pdf", {type: "application/pdf"});
      tx.objectStore("documents").add({file, name:file.name, kind:"question_paper", sha256, papers:[key], series:[]});
      tx.objectStore("papers").add({key, sha256, identity, result});
      await new Promise((resolve, reject) => { tx.oncomplete=resolve; tx.onabort=() => reject(tx.error); });
      legacy.close();
    }""", [list(written), result])
    page.reload()
    page.get_by_role("link", name="Settings", exact=True).click()
    recover = page.locator("#copy-earlier-imports")
    recover.click()
    expect(page.locator("#earlier-import-status")).to_contain_text("1 import recovered", timeout=90000)
    recover.click()
    expect(page.locator("#earlier-import-status")).to_contain_text("0 imports recovered", timeout=90000)
    with closing(sqlite3.connect(":memory:")) as db:
        db.deserialize(read_bank_file(page, "database/bank.sqlite", "Python library"))
        assert db.execute("SELECT count(*) FROM question").fetchone() == (2,)
        assert db.execute("SELECT components_json FROM extraction_run ORDER BY id DESC LIMIT 1").fetchone() == ("{}",)
        assert db.execute("SELECT started_at FROM extraction_run ORDER BY id DESC LIMIT 1").fetchone() == ("unknown",)
        assert not db.execute("PRAGMA foreign_key_check").fetchall()
    page.get_by_role("link", name="Questions", exact=True).click()
    expect(page.locator("#question-count")).to_have_text("2 questions")
def check_archive_catalogue(page):
    """Real review/publication, followed by a loose-file duplicate import."""
    from playwright.sync_api import expect
    with closing(sqlite3.connect(':memory:')) as before:
        before.deserialize(read_bank_file(page, 'database/bank.sqlite'))
        document_count = before.execute('SELECT count(*) FROM document').fetchone()[0]
    archive, pre, notice = resource_archive()
    write_bank_file(page, 'import/resources.ZIP', archive)
    button = page.locator('.toolbar').get_by_role('button', name='Import folder')
    button.click()
    page.get_by_role('button', name='Refresh inventory', exact=True).click()
    expect_import_ready(page)
    open_import_options(page)
    expect(page.locator('#import-review')).to_contain_text('import/resources.ZIP!/data/input.csv', timeout=120000)
    for checkbox in page.locator('#import-review input[type=checkbox]:enabled').all():
        checkbox.uncheck()
    for name in ('import/resources.ZIP', 'import/resources.ZIP!/materials/1234_M20_PM_22.PDF',
                 'import/resources.ZIP!/1234_22_M20_PM_NOTICE.pdf', 'import/resources.ZIP!/data/input.csv',
                 'import/resources.ZIP!/extras.zip'):
        page.get_by_role('checkbox', name=name, exact=True).check()
    expect(page.locator('#import-review')).to_contain_text('Administrative notice')
    expect(page.locator('#import-review')).to_contain_text('Pre-release material')
    expect(page.locator('#import-status')).to_contain_text('5 files ready to import')
    page.locator('#start-import').click()
    expect(page.locator('#job-list [data-status=catalogued]').filter(has_text='resources.ZIP!/')).to_have_count(4, timeout=120000)
    # A member can publish its container before the archive's own turn. That
    # turn may then be skipped; verify stored documents rather than job count.
    container = page.locator('#job-list li.activity-row').filter(has=page.get_by_text('import/resources.ZIP', exact=True))
    expect(container).to_have_attribute('data-status', re.compile('^(catalogued|skipped)$'), timeout=120000)
    page.locator('#close-activity').click()
    page.reload()
    self_hash = hashlib.sha256(pre).hexdigest()
    archive_hash = hashlib.sha256(archive).hexdigest()

    def stored_occurrences():
        with closing(sqlite3.connect(":memory:")) as db:
            db.deserialize(read_bank_file(page, "database/bank.sqlite"))
            count = db.execute("SELECT count(*) FROM document").fetchone()[0]
            origins = db.execute("""SELECT parent.sha256, o.member_path, o.source_path
                FROM document_occurrence o JOIN document d ON d.id=o.document_id JOIN local_file f ON f.id=d.file_id
                LEFT JOIN document container ON container.id=o.container_document_id
                LEFT JOIN local_file parent ON parent.id=container.file_id WHERE f.sha256=? ORDER BY o.id""",
                (self_hash,)).fetchall()
            return count, origins

    count, origins = stored_occurrences()
    assert count == document_count + 5, 'Archive publication lost or duplicated a document'
    assert origins == [(archive_hash, "materials/1234_M20_PM_22.PDF", "import/resources.ZIP")]
    write_bank_file(page, 'import/1234_M20_PM_22.PDF', pre)
    button.click()
    expect(page.locator('#import-review')).to_contain_text('Record additional source location', timeout=120000)
    open_import_options(page)
    for checkbox in page.locator('#import-review input[type=checkbox]:enabled').all():
        checkbox.uncheck()
    page.get_by_role('checkbox', name='import/1234_M20_PM_22.PDF', exact=True).check()
    page.locator('#start-import').click()
    expect(page.locator('#job-list [data-status=catalogued]')).to_have_count(1, timeout=120000)
    after_count, after = stored_occurrences()
    assert after_count == count and after == origins + [(None, "", "import/1234_M20_PM_22.PDF")]
    expect(page.locator("#close-activity")).to_be_visible()
    page.locator("#close-activity").click()


def check_identification_corpus(page, corpus, output):
    """Optional private local corpus; never serve or submit sources over HTTP."""
    evidence = []
    paths = sorted(path for path in corpus.rglob('*') if path.is_file())
    for index, path in enumerate(paths):
        data = path.read_bytes()
        expected = inspect_document(data, path.name)
        actual = page.evaluate("""async ({data, filename}) => client.inspect(new File([
          Uint8Array.from(atob(data), char => char.charCodeAt(0))], filename))""",
          {'data': base64.b64encode(data).decode('ascii'), 'filename': path.name})
        compare(expected, actual, path.relative_to(corpus).as_posix())
        if expected['kind'] == 'archive':
            expanded = page.evaluate("""async ({data, filename}) => client.expand(new File([
              Uint8Array.from(atob(data), char => char.charCodeAt(0))], filename))""",
              {'data': base64.b64encode(data).decode('ascii'), 'filename': path.name})
            compare(expand_archive(data, path.name), expanded)
        evidence.append({'path': path.relative_to(corpus).as_posix(), 'inspection': actual})
        if (index + 1) % 100 == 0:
            print(f'Corpus parity {corpus.name}: {index + 1}/{len(paths)}', flush=True)
    report = {'corpus': str(corpus), 'files': len(evidence), 'counts': dict(Counter(row['inspection']['kind'] for row in evidence)),
              'status': 'passed', 'documents': evidence}
    (output / f'corpus-{corpus.name}.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    return {key: value for key, value in report.items() if key != 'documents'}


def check_catalogue_sqlite_reader(page, output):
    from importers.catalogue import ingest_sources
    archive, _, _ = resource_archive()
    source = output / 'synthetic-resources.zip'
    source.write_bytes(archive)
    with closing(sqlite3.connect(':memory:')) as conn:
        conn.executescript((ROOT / 'schema/question_bank.sql').read_text(encoding='utf-8'))
        ingest_sources(conn, output / 'synthetic-repository', [source])
        data = conn.serialize()
    actual = page.evaluate("""async data => {
      const {readBank} = await import('./browse-questions.js');
      const SQL = await window.initSqlJs({locateFile: name => new URL('./vendor/sql.js/' + name, location.href).href});
      const db = new SQL.Database(Uint8Array.from(atob(data), char => char.charCodeAt(0)));
      const bank = readBank(db); db.close();
      return bank.documents.map(source => ({kind: source.kind, media_type: source.media_type,
        papers: source.papers, origins: source.origins}));
    }""", base64.b64encode(data).decode('ascii'))
    if Counter(row['kind'] for row in actual) != Counter({'archive': 2, 'resource': 1, 'pre_release_material': 1, 'administrative_notice': 1}):
        raise AssertionError('Saved SQLite reader dropped non-PDF catalogue sources')
    materials = [row for row in actual if row['kind'] in {'pre_release_material', 'administrative_notice'}]
    if any(not row['origins'][0]['container_sha256'] for row in materials) or materials[0]['papers'] != materials[1]['papers']:
        raise AssertionError('Saved SQLite reader lost archive/component relationships')


def check_late_scheme_publication(page, marking):
    from playwright.sync_api import expect

    def stored():
        with closing(sqlite3.connect(":memory:")) as db:
            db.deserialize(read_bank_file(page, "database/bank.sqlite"))
            return {
                "revisions": db.execute("SELECT * FROM question_revision ORDER BY id").fetchall(),
                "entries": db.execute("SELECT count(*) FROM mark_entry").fetchone()[0],
            }

    before = stored()
    write_bank_file(page, "import/0654_s25_ms_32.pdf", marking)
    page.locator(".toolbar").get_by_role("button", name="Import folder").click()
    expect_import_ready(page)
    page.locator("#start-import").click()
    job = page.locator("#job-list li.activity-row").filter(has_text="0654_s25_ms_32.pdf")
    expect(job).to_have_attribute("data-status", "partial", timeout=120000)
    page.locator("#close-activity").click()
    page.reload()
    after = stored()
    if before["revisions"] != after["revisions"]:
        raise AssertionError("Late scheme publication duplicated or replaced the QP hierarchy")
    if after["entries"] - before["entries"] != 2:
        raise AssertionError("Late scheme extraction did not survive publication/reload")



def check_pending_scheme_publication(page, bank="Python library"):
    """Persist a standalone capture, reload, then align its later question paper."""
    from playwright.sync_api import expect
    def counts():
        with closing(sqlite3.connect(":memory:")) as db:
            db.deserialize(read_bank_file(page, "database/bank.sqlite", bank))
            return tuple(db.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
                         for table in ("question", "mark_entry"))
    before = counts()
    for filename, data in (("0654_s25_ms_34.pdf", written_scheme_pdf(code="0654/34")),
                           ("0654_s25_qp_34.pdf", written_pdf(variant="4"))):
        write_bank_file(page, "import/" + filename, data, bank)
        page.locator(".toolbar").get_by_role("button", name="Import folder").click()
        expect_import_ready(page)
        page.locator("#start-import").click()
        job = page.locator("#job-list li.activity-row").filter(has_text=filename)
        expect(job).to_have_attribute("data-status", "catalogued" if "_ms_" in filename else "partial", timeout=120000)
        page.locator("#close-activity").click()
        page.reload()
        expect(page.locator("#bank-name")).to_have_text(bank)
    after = counts()
    if after != (before[0] + 1, before[1] + 2):
        raise AssertionError("Pending scheme capture was lost or duplicated when its QP arrived")


def main():
    global SCREENSHOTS
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chrome")
    parser.add_argument("--compare-runtime", action="store_true",
                        help="Compare the artwork fixture with CPython for dependency or runtime changes")
    parser.add_argument("--no-screenshots", action="store_true", help="Run programmatic checks without capturing images")
    parser.add_argument('--corpus', action='append', type=Path, default=[], help='Optional private corpus for complete identification parity')
    args = parser.parse_args()
    SCREENSHOTS = not args.no_screenshots
    from playwright.sync_api import sync_playwright
    output = ROOT / "generated/browser-parity"
    output.mkdir(parents=True, exist_ok=True)
    handler = functools.partial(SubpathHandler, directory=str(ROOT / "webui"))
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=args.chrome, headless=True)
            context = browser.new_context(viewport={"width": 1500, "height": 900}, locale="en-US")
            page = context.new_page()
            # Give the native picker a deterministic selection. Chromium's
            # private filesystem supplies real directory and writable handles.
            page.add_init_script("""(() => {
              window.showDirectoryPicker = async () => {
                const root = await navigator.storage.getDirectory();
                return root.getDirectoryHandle(window.bankToOpen || 'Science bank', {create: true});
              };
              FileSystemHandle.prototype.queryPermission = async () => 'granted';
              FileSystemHandle.prototype.requestPermission = async () => 'granted';
            })()""")
            # Any network submission or dependency fallback is a test failure.
            unexpected = []
            def restrict(route):
                request = route.request
                if request.method != "GET" or not request.url.startswith(f"http://127.0.0.1:{server.server_port}/"):
                    unexpected.append(request.url)
                    route.abort()
                else:
                    route.continue_()
            context.route("**/*", restrict)
            page.set_default_timeout(180000)
            page.on("console", lambda message: print("browser:", message.text[:400], flush=True))
            page.on("pageerror", lambda error: print("browser error:", error, flush=True))
            page.goto(f"http://127.0.0.1:{server.server_port}/Peep/")
            check_choice_tables(page)
            page.evaluate("""async () => {
              const {ExtractionClient} = await import('./extraction-client.js');
              window.initializations = 0;
              window.ticks = 0;
              setInterval(() => ++window.ticks, 10);
              window.client = new ExtractionClient(({phase}) => {
                if (phase === 'loading_runtime') ++window.initializations;
                console.log(phase);
              });
            }""")
            evidence = []
            for artwork in (False, True):
                data = question_pdf(artwork=artwork)
                scheme = scheme_pdf()
                actual = page.evaluate("""async ({data, scheme}) => client.extract(
                  new File([new Uint8Array(data)], '0654_m25_qp_12.pdf'),
                  new File([new Uint8Array(scheme)], '0654_m25_ms_12.pdf'))""", {"data": list(data), "scheme": list(scheme)})
                (output / f"browser-{artwork}.json").write_text(json.dumps(actual, indent=2), encoding="utf-8")
                if actual["status"] == "failed":
                    raise AssertionError(actual["errors"])
                assert actual["source_sha256"] == hashlib.sha256(data).hexdigest()
                assert len(actual["questions"]) == 1
                assert actual["records"]["mark_entry"][0]["answer_text"] == "B"
                assert actual["records"]["source_region"]
                assert actual["runs"][0]["components"]["mcq_layout"]["version"] == actual["provenance"]["components"]["mcq_layout"]
                if artwork:
                    assert actual["assets"] and actual["features"]["tables"]["state"] == "present"
                    if args.compare_runtime:
                        native = extract_document(data, "0654_m25_qp_12.pdf", scheme_data=scheme,
                                                  scheme_filename="0654_m25_ms_12.pdf")
                        compare(actual["provenance"]["components"], native["provenance"]["components"])
                        compare(semantic(actual), semantic(native))
                        evidence.append({"runtime_equivalence": "artwork", "status": "passed"})
                evidence.append({"artwork": artwork, "status": "passed", "dependencies": actual["provenance"]["dependencies"]})
            if page.evaluate("initializations") != 1 or page.evaluate("ticks") < 10:
                raise AssertionError("Runtime reuse or UI responsiveness check failed")
            # Check worker classification, transfer integrity and bounded ZIP expansion.
            archive, pre, notice = resource_archive()
            for filename, payload, kind in [
                ("1234_M20_PM_22.PDF", pre, "pre_release_material"),
                ("1234_M20_PM_22_NOTICE.pdf", notice, "administrative_notice"),
                ("wrong.pdf", text_pdf("Unknown resource"), "other"),
                ("1234_m20_qp_12.pdf", pre, "pre_release_material"),
                ("input.csv", b"a,b\n1,2", "resource"),
            ]:
                inspected = page.evaluate("async ({data, filename}) => client.inspect(new File([new Uint8Array(data)], filename))",
                                          {"data": list(payload), "filename": filename})
                assert inspected["kind"] == kind, inspected
                assert inspected["sha256"] == hashlib.sha256(payload).hexdigest()
                if filename == "1234_m20_qp_12.pdf":
                    assert inspected["issue"] and not inspected.get("paper")
            expanded = page.evaluate("async data => client.expand(new File([new Uint8Array(data)], 'resources.ZIP'))", list(archive))
            with zipfile.ZipFile(io.BytesIO(archive)) as original:
                assert Counter(m["member_path"] for m in expanded["members"]) == Counter(original.namelist())
                for member in expanded["members"]:
                    content = original.read(member["member_path"])
                    assert base64.b64decode(member["data_base64"], validate=True) == content
                    assert member["classification"]["sha256"] == hashlib.sha256(content).hexdigest()
            evidence.append({"identification_and_archive": True, "status": "passed"})
            for corpus in args.corpus:
                evidence.append(check_identification_corpus(page, corpus, output))
            # Verify the production route and fixture evidence directly.
            written = written_pdf()
            written_result = page.evaluate("async data => client.extract(new File([new Uint8Array(data)], '0654_s25_qp_32.pdf'))", list(written))
            if written_result["status"] == "failed":
                raise AssertionError(written_result["errors"])
            assert written_result["configuration"]["resolved_path"] == "cambridge/written"
            assert written_result["configuration"]["edition_status"] == "exam_year_only"
            assert "written_layout" in written_result["runs"][0]["components"]
            assert len(written_result["questions"]) == 1
            evidence.append({"written": True, "status": "passed"})
            marking = written_scheme_pdf()
            paired = page.evaluate("""async ({qp, ms}) => client.extract(
                new File([new Uint8Array(qp)], '0654_s25_qp_32.pdf'),
                new File([new Uint8Array(ms)], '0654_s25_ms_32.pdf'))""",
                {"qp": list(written), "ms": list(marking)})
            if paired["status"] != "needs_review":
                raise AssertionError(paired)
            entries = paired["records"]["mark_entry"]
            assert [m["printed_label"] for m in entries] == ["1(a)", "1(b)"]
            assert entries[0]["maximum_marks"] == 2 and "third reason" in entries[0]["answer_text"]
            evidence.append({"written_mark_scheme": True, "status": "passed"})
            tagged = tagged_scheme_pdf()
            actual_tagged = page.evaluate("async data => client.extract(new File([new Uint8Array(data)], '0654_s25_ms_32.pdf'))", list(tagged))
            if actual_tagged["status"] == "failed":
                raise AssertionError(actual_tagged["errors"])
            assert [(m["printed_label"], m["answer_text"], m["maximum_marks"])
                    for m in actual_tagged["records"]["mark_entry"]] == [("1", "A", 1), ("2", "method result", 2)]
            evidence.append({"tagged_tables_and_pagination": True, "status": "passed"})
            tagged_qp = tagged_question_pdf()
            actual_qp = page.evaluate("async data => client.extract(new File([new Uint8Array(data)], '0654_m25_qp_12.pdf'))", list(tagged_qp))
            assert actual_qp["status"] != "failed", actual_qp["errors"]
            if len(actual_qp.get("questions", [])) != 1:
                raise AssertionError("Tagged pagination became a question marker")
            evidence.append({"tagged_pagination_question_boundaries": True, "status": "passed"})
            # Restore canonical envelopes across requests: scheme first, QP
            # later, then an idempotent repeated import with the same bytes.
            browser_source = page.evaluate("async ms => client.extract(new File([new Uint8Array(ms)], '0654_s25_ms_32.pdf'))", list(marking))
            assert not browser_source["questions"]
            assert browser_source["records"]["mark_scheme_alignment"][-1]["state"] == "pending"
            structured = structured_question_pdf()
            actual_incremental = page.evaluate("""async ({qp, ms, prior}) => client.extract(
                new File([new Uint8Array(qp)], '0654_s25_qp_32.pdf'),
                new File([new Uint8Array(ms)], '0654_s25_ms_32.pdf'), {prior_result: prior})""",
                {"qp": list(structured), "ms": list(marking), "prior": browser_source})
            assert len(actual_incremental["records"]["part_mark_entry"]) == 2
            assert actual_incremental["records"]["mark_scheme_alignment"][0]["state"] == "stale"
            if len(actual_incremental["records"]["question"]) != 1 or len(actual_incremental["records"]["mark_scheme"]) != 1:
                raise AssertionError("Incremental imports duplicated the hierarchy or scheme")
            actual_reuse = page.evaluate("""async ({qp, prior}) => client.extract(
                new File([new Uint8Array(qp)], '0654_s25_qp_32.pdf'), null, {prior_result: prior})""",
                {"qp": list(structured), "prior": actual_incremental})
            assert actual_reuse["status"] != "failed", actual_reuse["errors"]
            compare(actual_incremental["records"], actual_reuse["records"], "browser reimport")
            evidence.append({"scheme_first_deferred_alignment_and_reuse": True, "status": "passed"})
            historical = historical_scheme_pdf()
            actual_outline = page.evaluate("""async ({qp, ms}) => client.extract(
                new File([new Uint8Array(qp)], '0654_s25_qp_32.pdf'),
                new File([new Uint8Array(ms)], '0654_s25_ms_32.pdf'))""",
                {"qp": list(structured), "ms": list(historical)})
            a, b, c = actual_outline["records"]["mark_entry"]
            assert a["maximum_marks"] == 2 and "third reason" in a["answer_text"]
            assert "2-" not in a["answer_text"] and "2-" in b["answer_text"]
            assert c["printed_label"] == "1(c)" and "(same)" in c["answer_text"]
            evidence.append({"historical_outline_superscript_and_caps": True, "status": "passed"})
            # Cancellation discards the busy VM. Reinitialization must recover.
            cancelled = page.evaluate("""async () => {
              const pending = client.initialize();
              client.cancel();
              try { await pending; return false; } catch { return true; }
            }""")
            if not cancelled:
                raise AssertionError("Cancellation did not reject the pending request")
            recovered = page.evaluate("client.initialize()")
            compare(actual["provenance"]["components"], recovered["components"])
            if unexpected:
                raise AssertionError(f"Unexpected remote request or PDF submission: {unexpected}")
            page.evaluate("client.cancel()")
            context.route("**/runtime/dependencies.json", lambda route: route.fulfill(status=404, body="missing"))
            failure = page.evaluate("client.initialize().then(() => '', error => error.message)")
            if "Missing browser dependencies" not in failure:
                raise AssertionError(f"Dependency failure was not explicit: {failure}")
            context.unroute("**/runtime/dependencies.json")
            page_errors = []
            page.on("pageerror", lambda error: page_errors.append(str(error)))
            try:
                with TemporaryDirectory() as directory:
                    portable = Path(directory) / "portable"
                    check_workspace(page, output, data, written, scheme, portable)
                    check_import_recovery(page)
                    check_archive_catalogue(page)
                    check_late_scheme_publication(page, marking)
                    check_moving_and_recovery(page, portable, written, written_result)
            except Exception:
                print(page.locator("#job-list .job-state, #job-list .muted").all_text_contents(), flush=True)
                print(page.locator("#import-status").text_content(), flush=True)
                print("Library switch:", page.locator("#change-bank").evaluate("el => ({disabled: el.disabled, ...el.dataset})"), flush=True)
                print("Whiskers:", page.locator("#whiskers-status").text_content(), flush=True)
                print("Folder:", page.locator("#folder-status").text_content(), flush=True)
                raise
            for legacy in ("folder-tools.html", "python-extraction.html"):
                page.goto(f"http://127.0.0.1:{server.server_port}/Peep/{legacy}")
                page.wait_for_url("**/Peep/#questions")
                page.get_by_role("heading", level=1, name="Questions", exact=True).wait_for()
            context.route("**/runtime/dependencies.json", lambda route: route.fulfill(status=404, body="missing"))
            page.reload()
            page.get_by_role("link", name="Settings", exact=True).click()
            page.locator("#check-runtime").click()
            page.wait_for_function("document.querySelector('#runtime-status').textContent.includes('Missing browser dependencies')")
            page.get_by_role("link", name="Questions", exact=True).click()
            if page.locator("#question-count").inner_text() != "2 questions" or page_errors:
                raise AssertionError(f"Browser bank did not survive a dependency failure: {page_errors}")
            if unexpected:
                raise AssertionError(f"Unexpected remote request or PDF submission: {unexpected}")
            context.unroute("**/runtime/dependencies.json")
            check_catalogue_sqlite_reader(page, output)
            check_pending_scheme_publication(page)
            evidence.append({'late_scheme_publication_and_reload': True, 'status': 'passed'})
            evidence.append({'archive_publication_and_loose_duplicate': True, 'status': 'passed'})
            (output / "evidence.json").write_text(json.dumps(evidence, indent=2))
            browser.close()
            print("Browser extraction, UI, database portability and recovery passed.")
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
