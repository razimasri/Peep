"""Real headless Chromium/Pyodide parity test, with no remote PDF submission.

Build browser assets first. Install playwright==1.58.0 and its Chromium, or
pass --chrome to use a locally installed Chrome. Results go to generated/.
"""
import argparse
import functools
from http.server import ThreadingHTTPServer
import json
import math
from pathlib import Path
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
            # Exercise the real multi-paper homepage, including optional mark schemes.
            page.locator('.sidebar nav [data-view="papers"]').click()
            awaitable = {"name": "0654_m25_qp_12.pdf", "mimeType": "application/pdf", "buffer": data}
            page.locator("#paper").set_input_files([awaitable, {"name": "0654_s25_qp_32.pdf", "mimeType": "application/pdf", "buffer": written}])
            page.locator("#scheme").set_input_files({"name": "0654_m25_ms_12.pdf", "mimeType": "application/pdf", "buffer": scheme})
            page.locator("#run").click()
            page.wait_for_function("document.querySelectorAll('.paper-result').length === 2 && !document.querySelector('#run').disabled")
            if page.locator('.paper-result[data-status="failed"]').count():
                raise AssertionError(page.locator('#results').inner_text())
            if not page.locator('#download-results').is_visible():
                raise AssertionError("Results download is missing")
            page.screenshot(path=str(output / "extraction.png"), full_page=True)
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
            (output / "evidence.json").write_text(json.dumps(evidence, indent=2))
            browser.close()
            print("Native/browser parity, visible UI, runtime reuse and recovery passed.")
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
