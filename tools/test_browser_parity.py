"""Real headless Chromium/Pyodide parity test, with no remote PDF submission.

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
import json
import math
from pathlib import Path
import sqlite3
import sys
import threading

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tests"))
sys.path.insert(0, str(ROOT / "generated/browser-tools"))
from importers.browser_api import extract_document, inspect_document, expand_archive
from synthetic_paper import question_pdf, scheme_pdf, written_pdf, written_scheme_pdf, resource_archive, text_pdf
from test_scheme_lifecycle import structured_question_pdf, historical_scheme_pdf
from serve_browser import BrowserHandler


class SubpathHandler(BrowserHandler):
    def log_message(self, format, *args):
        pass

    def translate_path(self, path):
        if path.startswith("/Peep/"):
            path = path[len("/Peep"):]
        return super().translate_path(path)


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
    return {key: value for key, value in result.items() if key != "provenance"}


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
    page.locator("#material-content").get_by_role("button", name="Locate PDF").click()
    expect(page.locator("#material-content").get_by_role("link", name="Open PDF")).to_be_visible()

    group.select_option(label="By year")
    expect(branch("N102 · Biology")).to_have_attribute("aria-selected", "true")
    expect(crumbs.get_by_text("N102 · Biology", exact=True)).to_have_attribute("aria-current", "location")
    expect(question).to_have_attribute("data-question-key", "saved:101")
    group.select_option(label="By component")
    expect(page.locator("#scope-carried")).to_be_visible()
    expect(count).to_have_text("1 question")
    branch("North Board").locator("[data-toggle]").click()
    expand("N102 · Biology")
    expand("Component Theory")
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
    whole_bank = page.get_by_role("checkbox", name="Search entire bank")
    whole_bank.check()
    expect(count).to_have_text("1 question")
    expect(question).to_have_attribute("data-question-key", "saved:102")
    page.get_by_role("link", name="Source catalogue", exact=True).click()
    page.get_by_role("link", name="Question bank", exact=True).click()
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


def check_workspace(page, output, data, written, scheme):
    from playwright.sync_api import expect

    def pdf(name, contents):
        return {"name": name, "mimeType": "application/pdf", "buffer": contents}

    def navigate(name):
        page.get_by_role("link", name=name, exact=True).click()

    saved_bank_fixture(page, output, data, written, scheme)

    expect(page.get_by_role("heading", name="Open your question bank")).to_be_visible()
    expect(page.locator("#bank-workspace")).to_be_hidden()
    page.get_by_role("button", name="Open existing bank", exact=True).click()
    expect(page.locator("#folder-status")).to_contain_text("does not contain a Peep database")
    page.get_by_role("button", name="Create a bank", exact=True).click()
    expect(page.locator("#bank-name")).to_have_text(BANK_NAME)
    expect(page.locator("#question-count")).to_have_text("0 questions")
    expect(page.locator("#bank-empty")).to_contain_text("Move your source folders or PDFs into Science bank/import")
    write_bank_file(page, "import/0 Sources/0654_m25_qp_12.pdf", data)
    write_bank_file(page, "import/0 Sources/0654_m25_ms_12.pdf", scheme)
    write_bank_file(page, "import/0 Sources/corrupt.pdf", b"Not a PDF")
    page.locator(".toolbar").get_by_role("button", name="Import folder").click()
    expect(page.locator("#start-import")).to_be_enabled(timeout=120000)
    with page.expect_file_chooser() as chooser:
        page.get_by_role("button", name="Add a PDF to the folder", exact=True).click()
    chooser.value.set_files(pdf("0654_s25_qp_32.pdf", written))
    expect(page.locator("#intake-status")).to_contain_text("Added import/0654_s25_qp_32.pdf")
    expect(page.locator("#start-import")).to_be_enabled(timeout=120000)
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
      const status = document.querySelector('#batch-status');
      window.visibleImportPhases = [];
      new MutationObserver(() => {
        if (status.getClientRects().length) visibleImportPhases.push(status.textContent);
      }).observe(status, { childList: true });
    }""")
    page.locator("#start-import").click()
    expect(page.locator("#activity")).to_be_visible()
    expect(page.locator("#job-list li").first).to_contain_text("0654_s25_qp_32.pdf")
    page.wait_for_function("visibleImportPhases.some(message => message.includes('Extracting document'))")
    page.locator("#close-activity").click()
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
    navigate("Source catalogue")
    expect(page.locator("#catalogue-count")).to_have_text("3 documents")
    navigate("Question bank")
    expect(page.locator("#question-search")).to_have_value("temperature")
    expect(page.locator("#question-list [aria-current='true']")).to_have_attribute("data-question-key", selection)
    expect(page.get_by_role("button", name="Source", exact=True)).to_have_attribute("aria-pressed", "true")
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
    write_bank_file(page, "import/0 Sources/0654_m25_qp_12.pdf", data)
    page.locator(".toolbar").get_by_role("button", name="Import folder").click()
    expect(page.locator("#import-review")).to_contain_text("Already in the bank", timeout=120000)
    expect(page.locator("#start-import")).to_be_disabled()
    page.locator("#import-dialog").get_by_role("button", name="Close", exact=True).click()

    # Opening another bank preserves the SQLite question and excludes imports
    # from the previous folder. The first bank still owns its original results.
    page.get_by_role("button", name="Change bank", exact=True).click()
    page.evaluate("name => { window.bankToOpen = name; }", SAVED_BANK_NAME)
    page.get_by_role("button", name="Choose another folder", exact=True).click()
    expect(page.locator("#bank-name")).to_have_text(SAVED_BANK_NAME)
    check_question_explorer(page, output)
    page.get_by_role("button", name="Change bank", exact=True).click()
    page.evaluate("name => { window.bankToOpen = name; }", BANK_NAME)
    page.get_by_role("button", name="Choose another folder", exact=True).click()
    expect(page.locator("#question-count")).to_have_text("2 questions")


def check_import_recovery(page):
    import pymupdf
    from playwright.sync_api import expect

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
            page.get_by_role("button", name="Check for new PDFs", exact=True).click()
        expect(page.locator("#start-import")).to_be_enabled(timeout=120000)
        page.get_by_role("checkbox", name="import/reference.pdf", exact=True).check()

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
    page.get_by_role("link", name="Source catalogue", exact=True).click()
    expect(page.locator("#catalogue-count")).to_have_text("3 documents")
    page.get_by_role("link", name="Question bank", exact=True).click()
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
    review()
    page.locator("#start-import").click()
    expect(page.locator("#job-list [data-status='failed']")).to_contain_text(broken["name"], timeout=120000)
    expect(page.locator("#job-list [data-status='catalogued']")).to_contain_text(reference["name"])
    expect(page.locator("#question-count")).to_have_text("2 questions")
    page.locator("#job-list [data-status='catalogued']").get_by_role("link", name="View source").click()
    expect(page.locator("#source-list")).to_contain_text("Source only")
    expect(page.locator("#source-list").get_by_role("link", name="Open PDF")).to_be_visible()


def check_archive_catalogue(page):
    """Real review/publication, followed by a loose-file duplicate import."""
    from playwright.sync_api import expect
    archive, pre, notice = resource_archive()
    write_bank_file(page, 'import/resources.ZIP', archive)
    button = page.locator('.toolbar').get_by_role('button', name='Import folder')
    button.click()
    page.get_by_role('button', name='Check for new PDFs', exact=True).click()
    expect(page.locator('#start-import')).to_be_enabled(timeout=120000)
    expect(page.locator('#import-review')).to_contain_text('import/resources.ZIP!/data/input.csv', timeout=120000)
    for checkbox in page.locator('#import-review input[type=checkbox]:enabled').all():
        checkbox.uncheck()
    for name in ('import/resources.ZIP', 'import/resources.ZIP!/materials/1234_M20_PM_22.PDF',
                 'import/resources.ZIP!/1234_22_M20_PM_NOTICE.pdf', 'import/resources.ZIP!/data/input.csv',
                 'import/resources.ZIP!/extras.zip'):
        page.get_by_role('checkbox', name=name, exact=True).check()
    expect(page.locator('#import-review')).to_contain_text('Administrative notice')
    expect(page.locator('#import-review')).to_contain_text('Pre-release material')
    expect(page.locator('#import-status')).to_contain_text('5 selected for import')
    page.locator('#start-import').click()
    expect(page.locator('#job-list [data-status=catalogued]').filter(has_text='resources.ZIP')).to_have_count(5, timeout=120000)
    page.locator('#close-activity').click()
    page.reload()
    # Inspect the active database without assuming the generated bank ID.
    snapshot = page.evaluate("""async () => {
      const names = await indexedDB.databases();
      const found = [];
      for (const {name} of names.filter(({name}) => name.startsWith('peep-question-bank:'))) {
        const db = await new Promise((resolve, reject) => { const request = indexedDB.open(name); request.onsuccess = () => resolve(request.result); request.onerror = reject; });
        const rows = await new Promise((resolve, reject) => { const tx = db.transaction('documents'); const request = tx.objectStore('documents').getAll(); tx.oncomplete = () => resolve(request.result); tx.onabort = reject; });
        db.close();
        if (rows.some(row => row.name === 'resources.ZIP')) found.push({name, rows});
      }
      if (found.length !== 1) throw new Error('Cannot identify catalogue test bank');
      return found[0];
    }""")
    material = next(row for row in snapshot['rows'] if row['name'] == '1234_M20_PM_22.PDF')
    self_hash = inspect_document(pre, '1234_M20_PM_22.PDF')['sha256']
    if material['sha256'] != self_hash or len(material['origins']) != 1:
        raise AssertionError('Archive provenance was not persisted')
    archive_hash = inspect_document(archive, 'resources.ZIP')['sha256']
    if material['origins'][0]['container_sha256'] != archive_hash:
        raise AssertionError('Archive membership lost')
    write_bank_file(page, 'import/1234_M20_PM_22.PDF', pre)
    button.click()
    expect(page.locator('#import-review')).to_contain_text('Record additional source location', timeout=120000)
    for checkbox in page.locator('#import-review input[type=checkbox]:enabled').all():
        checkbox.uncheck()
    page.get_by_role('checkbox', name='import/1234_M20_PM_22.PDF', exact=True).check()
    page.locator('#start-import').click()
    expect(page.locator('#job-list [data-status=catalogued]')).to_have_count(1, timeout=120000)
    saved = page.evaluate("""async ({name, sha}) => {
      const db = await new Promise(resolve => { const request = indexedDB.open(name); request.onsuccess = () => resolve(request.result); });
      const rows = await new Promise(resolve => { const tx = db.transaction('documents'); const request = tx.objectStore('documents').getAll(); tx.oncomplete = () => resolve(request.result); });
      db.close(); return rows;
    }""", {'name': snapshot['name'], 'sha': self_hash})
    if len(saved) != len(snapshot['rows']) or len(next(row for row in saved if row['sha256'] == self_hash)['origins']) != 2:
        raise AssertionError('Loose duplicate added bytes or lost source provenance')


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
        return page.evaluate("""async () => {
          const found = [];
          for (const {name} of await indexedDB.databases()) {
            if (!name.startsWith('peep-question-bank:')) continue;
            const db = await new Promise(resolve => { const r = indexedDB.open(name); r.onsuccess = () => resolve(r.result); });
            const papers = await new Promise(resolve => { const tx = db.transaction('papers'); const r = tx.objectStore('papers').getAll(); tx.oncomplete = () => resolve(r.result); });
            db.close();
            for (const paper of papers) if (paper.result.records.document.some(d => d.original_filename === '0654_s25_qp_32.pdf'))
              found.push({paper, count: papers.length});
          }
          if (found.length !== 1) throw new Error('Cannot identify late-scheme test paper');
          return found[0];
        }""")

    before = stored()
    write_bank_file(page, "import/0654_s25_ms_32.pdf", marking)
    page.locator(".toolbar").get_by_role("button", name="Import folder").click()
    expect(page.locator("#start-import")).to_be_enabled(timeout=120000)
    page.locator("#start-import").click()
    job = page.locator("#job-list li.activity-row").filter(has_text="0654_s25_ms_32.pdf")
    expect(job).to_have_attribute("data-status", "partial", timeout=120000)
    page.locator("#close-activity").click()
    page.reload()
    after = stored()
    if before["count"] != after["count"] or before["paper"]["result"]["records"]["question_revision"] != after["paper"]["result"]["records"]["question_revision"]:
        raise AssertionError("Late scheme publication duplicated or replaced the QP hierarchy")
    if len(after["paper"]["result"]["records"]["mark_entry"]) != 2:
        raise AssertionError("Late scheme extraction did not survive publication/reload")


def main():
    global SCREENSHOTS
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chrome")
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
                native = extract_document(data, "0654_m25_qp_12.pdf", scheme_data=scheme, scheme_filename="0654_m25_ms_12.pdf")
                actual = page.evaluate("""async ({data, scheme}) => client.extract(
                  new File([new Uint8Array(data)], '0654_m25_qp_12.pdf'),
                  new File([new Uint8Array(scheme)], '0654_m25_ms_12.pdf'))""", {"data": list(data), "scheme": list(scheme)})
                (output / f"native-{artwork}.json").write_text(json.dumps(native, indent=2), encoding="utf-8")
                (output / f"browser-{artwork}.json").write_text(json.dumps(actual, indent=2), encoding="utf-8")
                if actual["status"] == "failed":
                    raise AssertionError(actual["errors"])
                compare(native["provenance"]["components"], actual["provenance"]["components"])
                compare(semantic(native), semantic(actual))
                evidence.append({"artwork": artwork, "status": "passed", "dependencies": actual["provenance"]["dependencies"]})
            if page.evaluate("initializations") != 1 or page.evaluate("ticks") < 10:
                raise AssertionError("Runtime reuse or UI responsiveness check failed")
            # Compare source inspection and bounded archive expansion as well as
            # extraction. All fixtures are original synthetic content.
            archive, pre, notice = resource_archive()
            for filename, payload in [('1234_M20_PM_22.PDF', pre),
                                      ('1234_M20_PM_22_NOTICE.pdf', notice),
                                      ('wrong.pdf', text_pdf('Unknown resource')),
                                      ('1234_m20_qp_12.pdf', pre), ('input.csv', b'a,b\n1,2')]:
                expected = inspect_document(payload, filename)
                actual_inspection = page.evaluate("async ({data, filename}) => client.inspect(new File([new Uint8Array(data)], filename))",
                                                  {'data': list(payload), 'filename': filename})
                compare(expected, actual_inspection)
            actual_archive = page.evaluate("async data => client.expand(new File([new Uint8Array(data)], 'resources.ZIP'))", list(archive))
            compare(expand_archive(archive, 'resources.ZIP'), actual_archive)
            evidence.append({'identification_and_archive': True, 'status': 'passed'})
            for corpus in args.corpus:
                evidence.append(check_identification_corpus(page, corpus, output))
            # Compare written extraction outside the registry through the same kernel.
            written = written_pdf()
            expected = extract_document(written, "0654_s25_qp_32.pdf")
            written_result = page.evaluate("async data => client.extract(new File([new Uint8Array(data)], '0654_s25_qp_32.pdf'))", list(written))
            if written_result["status"] == "failed":
                raise AssertionError(written_result["errors"])
            compare(semantic(expected), semantic(written_result))
            compare(expected["provenance"]["components"], written_result["provenance"]["components"])
            evidence.append({"written": True, "status": "passed"})
            marking = written_scheme_pdf()
            expected = extract_document(written, "0654_s25_qp_32.pdf", scheme_data=marking,
                                        scheme_filename="0654_s25_ms_32.pdf")
            paired = page.evaluate("""async ({qp, ms}) => client.extract(
                new File([new Uint8Array(qp)], '0654_s25_qp_32.pdf'),
                new File([new Uint8Array(ms)], '0654_s25_ms_32.pdf'))""",
                {"qp": list(written), "ms": list(marking)})
            if paired["status"] != "needs_review":
                raise AssertionError(paired)
            compare(semantic(expected), semantic(paired))
            evidence.append({"written_mark_scheme": True, "status": "passed"})
            # Restore canonical envelopes across requests: scheme first, QP
            # later, then an idempotent repeated import with the same bytes.
            source_only = extract_document(marking, "0654_s25_ms_32.pdf")
            browser_source = page.evaluate("async ms => client.extract(new File([new Uint8Array(ms)], '0654_s25_ms_32.pdf'))", list(marking))
            compare(semantic(source_only), semantic(browser_source))
            structured = structured_question_pdf()
            expected = extract_document(structured, "0654_s25_qp_32.pdf", scheme_data=marking,
                                        scheme_filename="0654_s25_ms_32.pdf", prior_result=source_only)
            actual_incremental = page.evaluate("""async ({qp, ms, prior}) => client.extract(
                new File([new Uint8Array(qp)], '0654_s25_qp_32.pdf'),
                new File([new Uint8Array(ms)], '0654_s25_ms_32.pdf'), {prior_result: prior})""",
                {"qp": list(structured), "ms": list(marking), "prior": browser_source})
            compare(semantic(expected), semantic(actual_incremental))
            if len(actual_incremental["records"]["question"]) != 1 or len(actual_incremental["records"]["mark_scheme"]) != 1:
                raise AssertionError("Incremental imports duplicated the hierarchy or scheme")
            expected_reuse = extract_document(structured, "0654_s25_qp_32.pdf", prior_result=expected)
            actual_reuse = page.evaluate("""async ({qp, prior}) => client.extract(
                new File([new Uint8Array(qp)], '0654_s25_qp_32.pdf'), null, {prior_result: prior})""",
                {"qp": list(structured), "prior": actual_incremental})
            compare(semantic(expected_reuse), semantic(actual_reuse))
            evidence.append({"scheme_first_deferred_alignment_and_reuse": True, "status": "passed"})
            historical = historical_scheme_pdf()
            expected_outline = extract_document(structured, "0654_s25_qp_32.pdf", scheme_data=historical,
                                                scheme_filename="0654_s25_ms_32.pdf")
            actual_outline = page.evaluate("""async ({qp, ms}) => client.extract(
                new File([new Uint8Array(qp)], '0654_s25_qp_32.pdf'),
                new File([new Uint8Array(ms)], '0654_s25_ms_32.pdf'))""",
                {"qp": list(structured), "ms": list(historical)})
            compare(semantic(expected_outline), semantic(actual_outline))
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
            check_workspace(page, output, data, written, scheme)
            check_import_recovery(page)
            for legacy in ("folder-tools.html", "python-extraction.html"):
                page.goto(f"http://127.0.0.1:{server.server_port}/Peep/{legacy}")
                page.wait_for_url("**/Peep/#questions")
                page.get_by_role("heading", name="Question bank", exact=True).wait_for()
            context.route("**/runtime/dependencies.json", lambda route: route.fulfill(status=404, body="missing"))
            page.reload()
            page.get_by_role("link", name="Settings", exact=True).click()
            page.locator("#check-runtime").click()
            page.wait_for_function("document.querySelector('#runtime-status').textContent.includes('Missing browser dependencies')")
            page.get_by_role("link", name="Question bank", exact=True).click()
            if page.locator("#question-count").inner_text() != "2 questions" or page_errors:
                raise AssertionError(f"Browser bank did not survive a dependency failure: {page_errors}")
            if unexpected:
                raise AssertionError(f"Unexpected remote request or PDF submission: {unexpected}")
            context.unroute("**/runtime/dependencies.json")
            check_archive_catalogue(page)
            check_catalogue_sqlite_reader(page, output)
            check_late_scheme_publication(page, marking)
            evidence.append({'late_scheme_publication_and_reload': True, 'status': 'passed'})
            evidence.append({'archive_publication_and_loose_duplicate': True, 'status': 'passed'})
            (output / "evidence.json").write_text(json.dumps(evidence, indent=2))
            browser.close()
            print("Native/browser parity, visible UI, runtime reuse and recovery passed.")
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
