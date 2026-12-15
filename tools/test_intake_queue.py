"""Focused Chrome smoke test with synthetic handles and simulated publication."""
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
const {SchemeQueue, openIntake} = await import("./intake-queue.js");
const $ = id => document.getElementById(id);
const assert = (ok, message) => { if (!ok) throw Error(message); };
const finish = body => fetch("/result", {method:"POST", body});
window.onunhandledrejection = event => finish(event.reason.stack);
window.onerror = message => finish(message);
try {
  const originalFetch = window.fetch;
  window.fetch = async () => new Response("{}", {status:503});
  const unavailable = await openIntake({id:"missing"}).catch(error => error);
  window.fetch = originalFetch;
  assert(unavailable.message.includes("503"), "manifest HTTP error");
  const inventory = await openIntake({id:"transactions"});
  const row = {path:"first", state:"pending"};
  const writing = inventory.write([row]);
  row.state = "changed";
  assert(!inventory.rows.size, "uncommitted row visible");
  await writing;
  assert(inventory.rows.get("first").state === "pending", "record alias");
  await inventory.write([{path:"second"}, {}]).then(() => assert(false, "invalid key accepted"), () => {});
  assert(!inventory.rows.has("second"), "aborted row visible");
  inventory.close();

  const {installWhiskers} = await import("./whiskers.js");
  const {publishImport, publishMaintenanceState} = await import("./library-storage.js");
  const {digest} = await import("./ui.js");
  const timeout = window.setTimeout;
  let tick, reads = 0, plans = 0, modified = 1;
  window.setTimeout = (fn, ...args) => {
    if (fn.name === "tick") { tick = fn; return; }
    return timeout(fn, ...args);
  };
  ExtractionClient.prototype.planMaintenance = async () => { plans++; return []; };
  const library = {id:"planning", handle:{queryPermission:async () => "granted"},
    dbHandle:{getFile:async () => ({size:1, lastModified:modified,
      arrayBuffer:async () => { reads++; return new ArrayBuffer(1); }})}};
  let now = 0;
  performance.now = () => now;
  const maintenance = installWhiskers({busy:()=>false});
  maintenance.open(library);
  await tick();
  await tick();
  assert(reads === 1 && plans === 1, "idle maintenance reread database");
  modified++;
  await tick();
  assert(reads === 2 && plans === 2, "missed database change");
  now = 16000;
  window.fetch = async () => Response.json({sha256:"a".repeat(64)});
  await tick();
  window.fetch = originalFetch;
  delete performance.now;
  assert(plans === 3, "missed extractor change");
  let release, terminated = false;
  window.setTimeout = fn => { release = fn; };
  const idle = new ExtractionClient();
  idle.worker = {terminate() { terminated = true; }};
  idle.pending.set(1, {});
  idle.releaseWhenIdle();
  assert(!release, "scheduled termination during work");
  idle.pending.clear();
  idle.releaseWhenIdle();
  release();
  assert(terminated && !idle.worker, "idle worker retained");
  release = null;
  const warm = new ExtractionClient(undefined, {keepAlive:true});
  warm.releaseWhenIdle();
  assert(!release, "maintenance VM scheduled for idle termination");
  window.setTimeout = timeout;

  const file = new File(["original"], "test.pdf");
  const sha256 = await digest(file);
  const source = {file, sha256, name:file.name, repository_path:file.name};
  const repo = {getFileHandle:async () => ({getFile:async () => file,
    createWritable:async () => ({abort:async () => {}})})};
  library.handle.getDirectoryHandle = async () => repo;
  library.dbDirectory = {getFileHandle:async () => { throw new DOMException("", "NotFoundError"); }};
  library.files = {repositoryFile:async () => null};
  const client = {prepareLibrary:async () => ({image:new Uint8Array([2]), paths:{[sha256]:file.name}})};
  for (const conflict of [false, true]) {
    const original = new Uint8Array(4 * 65536).fill(8);
    const image = original.slice();
    image[0] = 1;
    image[image.length - 1] = 2;
    let db = new Blob([original]), written = 0, offset = 0, closed = false, aborted = false;
    library.dbHandle = {name:"bank.sqlite", getFile:async () => db, createWritable:async options => {
      assert(options.keepExistingData && options.mode === "exclusive", "unsafe checkpoint stream");
      const staged = original.slice();
      return {
        seek:async pos => { offset = pos; }, truncate:async () => {},
        write:async data => {
          staged.set(data, offset); written += data.length;
          if (conflict) db = new Blob(["external"]);
        },
        abort:async () => { aborted = true; },
        close:async () => { closed = true; db = new Blob([staged]); },
      };
    }};
    const error = await publishMaintenanceState(library, {prepareLibrary:async () => ({image})}, {}, "running").catch(e => e);
    assert(written === 2 * 65536, "unchanged checkpoint chunks rewritten");
    if (conflict) assert(error && aborted && !closed && await db.text() === "external", "external update lost");
    else assert(!error && closed && await digest(db) === await digest(image), "checkpoint publication failed");
  }
  for (const outcome of ["saved", "unchanged", "conflict", "reload"]) {
    let db = new Blob(["before"]), reloads = 0;
    library.reload = async () => { reloads++; if (outcome === "reload") throw Error("offline"); };
    library.dbHandle = {name:"bank.sqlite", getFile:async () => db, createWritable:async () => ({
      write:async () => {}, abort:async () => {}, close:async () => {
        if (outcome !== "unchanged") db = new Blob([new Uint8Array([outcome === "conflict" ? 3 : 2])]);
        if (outcome !== "reload") throw Error("close failed");
      }
    })};
    const result = await publishImport(library, client, source).catch(error => error);
    if (outcome === "saved") assert(result === "" && reloads === 1, "ambiguous commit " + result);
    if (outcome === "reload") assert(typeof result === "string" && result.includes("offline"), "lost save");
    if (outcome === "unchanged" || outcome === "conflict") assert(result instanceof Error && !reloads, "false save");
  }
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
