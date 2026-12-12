"""Real headless Chromium/Pyodide parity test, with no remote PDF submission.

Build browser assets first. Install playwright==1.58.0 and its Chromium, or
pass --chrome to use a locally installed Chrome. Results go to generated/.
"""
import argparse
from contextlib import closing
import functools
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
from importers.browser_api import extract_document
from synthetic_paper import question_pdf, scheme_pdf, written_pdf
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


def check_workspace(page, output, data, written, scheme):
    from playwright.sync_api import expect

    def pdf(name, contents):
        return {"name": name, "mimeType": "application/pdf", "buffer": contents}

    def navigate(name):
        page.get_by_role("link", name=name, exact=True).click()

    def open_database(path):
        page.get_by_role("button", name="Open saved bank", exact=True).click()
        with page.expect_file_chooser() as chooser:
            page.get_by_role("button", name="Open database", exact=True).click()
        chooser.value.set_files(path)

    empty_bank = output / "empty-bank.sqlite"
    saved_bank = output / "saved-bank.sqlite"
    with closing(sqlite3.connect(":memory:")) as database:
        database.executescript((ROOT / "schema/question_bank.sql").read_text(encoding="utf-8"))
        empty_bank.write_bytes(database.serialize())
        database.executescript("""
            INSERT INTO question (id, origin) VALUES (100, 'authored');
            INSERT INTO question_revision (id, question_id, revision_number) VALUES (100, 100, 1);
            INSERT INTO question_part (id, revision_id, part_path, position) VALUES (100, 100, '', 0);
            INSERT INTO content_block (part_id, position, kind, plain_text)
            VALUES (100, 0, 'text', 'A question from the saved bank.');
        """)
        saved_bank.write_bytes(database.serialize())

    expect(page.locator("#bank-empty")).to_be_visible()
    open_database(empty_bank)
    expect(page.locator("#bank-name")).to_contain_text(empty_bank.name)
    expect(page.locator("#question-count")).to_have_text("0 questions")
    expect(page.locator("#bank-empty")).to_be_visible()
    open_database(saved_bank)
    expect(page.locator("#question-content")).to_contain_text("A question from the saved bank.")
    page.locator(".toolbar").get_by_role("button", name="Import documents").click()
    paper = pdf("0654_m25_qp_12.pdf", data)
    with page.expect_file_chooser() as chooser:
        page.get_by_role("button", name="Choose files", exact=True).click()
    chooser.value.set_files([
        paper, pdf("0654_s25_qp_32.pdf", written), pdf("0654_m25_ms_12.pdf", scheme),
        pdf("corrupt.pdf", b"Not a PDF"),
    ])
    expect(page.locator("#start-import")).to_be_enabled(timeout=120000)
    expect(page.locator("#import-review")).to_contain_text("Could not identify the PDF")
    scheme_picker = page.get_by_label("Mark scheme", exact=True)
    scheme_checkbox = page.get_by_role("checkbox", name="0654_m25_ms_12.pdf", exact=True)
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
    page.wait_for_function("visibleImportPhases.some(message => message.includes('Extracting questions'))")
    page.locator("#close-activity").click()
    expect(page.locator("#question-content")).to_contain_text("A question from the saved bank.")
    expect(page.locator("#question-count")).to_have_text("3 questions", timeout=120000)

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
    page.screenshot(path=str(output / "question-bank.png"), full_page=True)

    # A reload creates a new app and worker. The browser bank still opens and
    # original PDFs, results and source links survive independently of the tab.
    page.reload()
    expect(page.locator("#question-count")).to_have_text("2 questions")
    page.locator(".toolbar").get_by_role("button", name="Import documents").click()
    page.locator("#import-files").set_input_files(paper)
    expect(page.locator("#import-review")).to_contain_text("Already in the bank", timeout=120000)
    expect(page.locator("#start-import")).to_be_disabled()
    page.locator("#import-dialog").get_by_role("button", name="Close", exact=True).click()


def check_import_recovery(page):
    import pymupdf
    from playwright.sync_api import expect

    def cover_pdf(name, text):
        with pymupdf.open() as pdf:
            pdf.new_page().insert_text((50, 70), text)
            return {"name": name, "mimeType": "application/pdf", "buffer": pdf.tobytes()}

    broken = cover_pdf("0654_s25_qp_42.pdf", "Cambridge IGCSE\n0654/42\nPaper 4 Theory (Extended)\nMay/June 2025\nQuestion Paper")
    reference = cover_pdf("reference.pdf", "Original reference material for the browser test.")
    button = page.locator(".toolbar").get_by_role("button", name="Import documents")

    def review():
        button.click()
        page.locator("#import-files").set_input_files([broken, reference])
        expect(page.locator("#start-import")).to_be_enabled(timeout=120000)
        page.get_by_role("checkbox", name="reference.pdf", exact=True).check()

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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chrome")
    args = parser.parse_args()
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
            context = browser.new_context()
            page = context.new_page()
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
            # Compare written extraction outside the registry through the same kernel.
            written = written_pdf()
            expected = extract_document(written, "0654_s25_qp_32.pdf")
            written_result = page.evaluate("async data => client.extract(new File([new Uint8Array(data)], '0654_s25_qp_32.pdf'))", list(written))
            if written_result["status"] == "failed":
                raise AssertionError(written_result["errors"])
            compare(semantic(expected), semantic(written_result))
            compare(expected["provenance"]["components"], written_result["provenance"]["components"])
            evidence.append({"written": True, "status": "passed"})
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
            (output / "evidence.json").write_text(json.dumps(evidence, indent=2))
            browser.close()
            print("Native/browser parity, visible UI, runtime reuse and recovery passed.")
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
