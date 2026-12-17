import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { spawn } from "node:child_process";
import { once } from "node:events";

const [work, browser, baselinePath, ...papers] = process.argv.slice(2);
const baseline = JSON.parse(fs.readFileSync(baselinePath, "utf8").replace(/^\uFEFF/, ""));
if (papers.length !== baseline.files.length ||
    papers.some((file, index) => path.basename(file) !== baseline.files[index].name)) {
  throw new Error("Pass the same PDFs in the same order as the Python baseline.");
}
const profile = fs.mkdtempSync(path.join(tmpdir(), "whiskers-pdfjs-"));
let finish;
const done = new Promise(resolve => { finish = resolve; });
const server = http.createServer(async (req, res) => {
  if (req.url === "/result" && req.method === "POST") {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    res.end(); finish(JSON.parse(raw)); return;
  }
  if (req.url === "/") {
    res.setHeader("Content-Type", "text/html");
    res.end('<script type="module" src="/runner.js"></script>'); return;
  }
  if (req.url === "/runner.js") {
    res.setHeader("Content-Type", "text/javascript");
    res.end("const refs = " + JSON.stringify(baseline.files) + ";\n(" + run.toString() + ")();"); return;
  }
  let file;
  if (["/pdfjs-evidence.js", "/whiskers/document.js", "/whiskers/tables.js", "/whiskers/text-evidence.js", "/whiskers/typography.js", "/whiskers/geometry.js", "/whiskers/unicode.js", "/whiskers/unicode-defaults.js", "/whiskers/catalogue.js", "/whiskers/identification.js", "/whiskers/page-text.js"].includes(req.url)) file = path.join(work, "webui", req.url);
  else if (/^\/vendor\/pdfjs-6\.5\.438\/pdf(?:\.worker)?\.min\.mjs$/.test(req.url)) file = path.join(work, "webui", req.url);
  else if (/^\/paper\/\d+$/.test(req.url)) file = papers[Number(req.url.split("/").pop())];
  if (!file) { res.writeHead(404).end(); return; }
  res.setHeader("Content-Type", file.endsWith(".pdf") ? "application/pdf" : "text/javascript");
  fs.createReadStream(file).on("error", () => res.end()).pipe(res);
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const edge = spawn(browser, [
  "--headless=new", "--no-first-run", "--disable-background-networking",
  "--user-data-dir=" + profile, "http://127.0.0.1:" + server.address().port,
], { windowsHide: true, stdio: "ignore" });
const timer = setTimeout(() => finish({ error: "Browser benchmark timed out" }), 60000);
try {
  const output = await Promise.race([done, once(edge, "exit").then(([code]) => ({ error: "Edge exited: " + code }))]);
  console.log(JSON.stringify(output));
  if (output.error) process.exitCode = 1;
} finally {
  clearTimeout(timer);
  edge.kill();
  server.close();
}

async function run() {
  try {
    const inputs = await Promise.all(refs.map(async (_, i) => new Uint8Array(await (await fetch("/paper/" + i)).arrayBuffer())));
    const start = performance.now();
    const { openPdfjsEvidence } = await import("/pdfjs-evidence.js");
    const loaded = performance.now();
    const coldTask = await openPdfjsEvidence(inputs[0].slice());
    const firstOpen = performance.now() - loaded;
    await coldTask.close();
    const files = [];
    for (let i = 0; i < inputs.length; i++) {
      const rounds = [];
      const matches = {};
      for (let r = 0; r < 3; r++) {
        const data = inputs[i].slice();
        const canvas = document.createElement("canvas");
        const start = performance.now();
        const pdf = await openPdfjsEvidence(data, () => canvas);
        const open = performance.now() - start;
        const pages = [];
        for (let n = 1; n <= pdf.pageCount; n++) {
          const tick = performance.now();
          const page = await pdf.page(n);
          const { evidence } = page;
          const ms = performance.now() - tick;
          const tableStart = performance.now();
          const tables = page.tables().tables;
          pages.push({
            ms, render: evidence.timings.renderAndObserveMs, tableMs: performance.now() - tableStart,
            tables: tables.map(t => [t.bbox, t.cells.length, t.values]),
            glyphs: evidence.textRuns.reduce((sum, run) => sum + run.glyphs.length, 0),
            sourceGlyphs: evidence.textRuns.reduce((sum, run) => sum + run.source.filter(g => typeof g !== "number").length, 0),
            paths: evidence.paths.length, images: evidence.images.length,
            outlines: Object.keys(evidence.outlines).length, bounds: evidence.operations.filter(op => op.bbox).length,
            tagged: Boolean(evidence.pdfStructure), missing: evidence.missing,
          });
          if (!r && refs[i].points?.[n]) {
            const glyphs = evidence.textRuns.flatMap(run => run.glyphs.map(g => g.origin));
            let within = 0;
            for (const [x, y] of refs[i].points[n]) {
              if (glyphs.some(([a, b]) => Math.hypot(a - x, b - y) < 0.5)) within++;
            }
            matches[n] = [within, refs[i].points[n].length];
          }
          pdf.release(n);
        }
        const total = open + pages.reduce((sum, p) => sum + p.ms, 0);
        rounds.push({ open, pages, total });
        await pdf.close();
      }
      files.push({ name: refs[i].name, rounds, matches });
    }
    await fetch("/result", { method: "POST", body: JSON.stringify({ importMs: loaded - start, firstOpen, files, userAgent: navigator.userAgent }) });
  } catch (error) {
    await fetch("/result", { method: "POST", body: JSON.stringify({ error: error.stack }) });
  }
}
