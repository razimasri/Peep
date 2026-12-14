"""Focused Chrome smoke test with synthetic handles and no extraction or publication."""
import argparse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import subprocess
import tempfile
import threading
from queue import Queue

ROOT = Path(__file__).resolve().parents[1] / "webui"
RESULT = Queue()
SCRIPT = """
<script>window.onunhandledrejection = event => fetch("/result", {method:"POST", body:String(event.reason)});window.onerror = message => fetch("/result", {method:"POST", body:message});</script>
<script type="module">
const {installImport} = await import("./python-extraction.js");
const {ExtractionClient} = await import("./extraction-client.js");
const {SchemeQueue} = await import("./intake-queue.js");
const $ = id => document.getElementById(id);
const assert = (ok, message) => { if (!ok) throw Error(message); };
const finish = body => fetch("/result", {method:"POST", body});
window.onunhandledrejection = event => finish(event.reason.stack);
window.onerror = message => finish(message);
try {
  const queue = new SchemeQueue();
  for (let i = 0; i < 250; i++) {
    assert(!queue.take([{classification:{kind:"mark_scheme",paper:[i]}}], new Set(), false).length, "early scheme");
  }
  for (let i = 249; i >= 0; i--) {
    const ready = queue.take([{classification:{kind:"question_paper",paper:[i]}}], new Set(), false);
    assert(ready.length === 2 && ready[1].classification.paper[0] === i, "pairing");
  }
  assert(!queue.waiting.size, "orphan schemes");
  let checks = 0, count = 500, changed = -1, seen = 0;
  ExtractionClient.prototype.inspect = async file => {
    checks++;
    return {kind:"other", sha256:file.name};
  };
  const folder = {async *values() {
    seen = 0;
    for (let i = 0; i < count; i++) {
      seen++;
      yield {name:i+".pdf", getFile:async () => new File([], i+".pdf", {lastModified:i === changed ? 2 : 1})};
    }
  }};
  const bank = {id:"test", name:"test", handle:{getDirectoryHandle:async () => folder}, documents:[]};
  const index = {hashes:new Set(), origins:new Map(), reusable:new Set(), keys:new Set(), schemes:async () => []};
  const intake = installImport({bank:()=>bank, existing:()=>index, blocked:()=>false, openActivity:()=>{}});
  const wait = async test => {
    for (let i=0; i<3000; i++) {
      if (test()) return;
      await new Promise(r => setTimeout(r, 10));
    }
    throw Error("timeout " + $("watch-status").textContent);
  };
  const scan = async () => {
    $("refresh-import").click();
    await wait(() => !intake.isBusy());
    assert(!$("queue-warning").textContent, "cache unavailable");
  };
  await scan();
  assert(checks === count && $("import-review").children.length === 50, "bounded review " + checks);
  $("review-next").click();
  assert($("review-page").textContent.startsWith("51"), "page");
  $("import-review").querySelector("input").click();
  intake.reset();
  count--; changed = 1;
  await scan();
  assert(checks === 501 && $("start-import").textContent.includes("498"), "restart/delta " + checks + $("start-import").textContent);
  intake.reset();
  $("refresh-import").click();
  $("start-import").click();
  await wait(() => $("job-list").children.length > 0);
  assert(seen < count, "extraction waited for discovery");
  $("pause-import").click();
  await new Promise(r => setTimeout(r, 100));
  const before = $("queue-summary").textContent;
  await new Promise(r => setTimeout(r, 100));
  assert(before === $("queue-summary").textContent, "pause");
  $("pause-import").click();
  await wait(() => before !== $("queue-summary").textContent);
  $("cancel-import").click();
  await wait(() => !intake.isBusy());
  assert($("job-list").children.length <= 40, "bounded activity");
  assert($("job-list").textContent.includes("Write access"), "diagnostic");
  intake.reset();
  await scan();
  assert($("import-review").textContent.includes("Write access"), "failure recovery");
  assert(checks === 501, "cancelled work was reinspected");
  await finish("ok");
} catch (error) { await finish(error.stack); }
</script>
"""


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, *args):
        pass

    extensions_map = {".js": "text/javascript"}

    def do_GET(self):
        if self.path == "/runtime/source-manifest.json":
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'{"sha256":"test-runtime"}')
            return
        if self.path != "/":
            return super().do_GET()
        html = (ROOT / "index.html").read_text(encoding="utf8")
        html = html.replace('<script type="module" src="./app.js"></script>', SCRIPT)
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.end_headers()
        self.wfile.write(html.encode())

    def do_POST(self):
        RESULT.put(self.rfile.read(int(self.headers["Content-Length"])).decode())
        self.send_response(204)
        self.end_headers()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--chrome", default="C:/Program Files/Google/Chrome/Application/chrome.exe")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile, ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        with subprocess.Popen([args.chrome, "--headless", "--disable-gpu", "--no-first-run",
                               "--user-data-dir=" + profile, f"http://127.0.0.1:{server.server_port}/"]) as browser:
            try:
                result = RESULT.get(timeout=20)
                assert result == "ok", result
                print("Import queue smoke test passed")
            finally:
                browser.terminate()
                server.shutdown()
