// Static JS alpha: no Python, npm install, or generated Python distribution.
import { readFile, writeFile, mkdir, copyFile, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve, dirname, join } from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== "--mupdf-source"))
  throw new Error("Usage: node tools/build_alpha.mjs [--mupdf-source ARCHIVE]");
const hash = data => createHash("sha256").update(data).digest("hex");
const sourceHash = "dc85000640a45d90ca9b77b061f6ca67cce0c4d4fbecf8819647baf573eef101";
const sourceUrl = "https://mupdf.com/downloads/archive/mupdf-1.28.6-source.tar.gz";
const license = await readFile(join(root, "LICENSE"));
if (!license.equals(await readFile(join(root, "webui/vendor/mupdf-1.28.6/LICENSE"))))
  throw new Error("Alpha redistribution requires the approved AGPL-3.0-or-later LICENSE.");
const files = execFileSync("git", ["ls-files", "-z", "--", "webui"], { cwd: root, encoding: "utf8" })
  .split("\0").filter(path => path && !path.startsWith("webui/runtime/"));
const canonical = await readFile(join(root, "schema/question_bank.sql"));
const digests = {};
for (const path of files) digests[path.slice(6)] = hash(await readFile(join(root, path)));
digests["question_bank.sql"] = hash(canonical);
digests["runtime/whiskers/schema.sql"] = hash(canonical);
const commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
const release = commit + "-" + hash(JSON.stringify(digests)).slice(0, 12);
const dest = join(root, "generated/pages");
await mkdir(dest, { recursive: true });
for (const path of files) {
  const target = join(dest, path.slice(6));
  await mkdir(dirname(target), { recursive: true }); await copyFile(join(root, path), target);
}
await mkdir(join(dest, "runtime/whiskers"), { recursive: true });
await writeFile(join(dest, "question_bank.sql"), canonical);
await writeFile(join(dest, "runtime/whiskers/schema.sql"), canonical);
await writeFile(join(dest, "LICENSE"), license);
const sourceDir = join(dest, "source"); await mkdir(sourceDir, { recursive: true });
let mupdfSource;
if (args.length) mupdfSource = await readFile(resolve(args[1]));
else {
  const response = await fetch(sourceUrl);
  if (!response.ok) throw new Error("Cannot download corresponding MuPDF source: HTTP " + response.status);
  mupdfSource = Buffer.from(await response.arrayBuffer());
}
if (hash(mupdfSource) !== sourceHash) throw new Error("MuPDF source checksum mismatch.");
await writeFile(join(sourceDir, "mupdf-1.28.6-source.tar.gz"), mupdfSource);
const wasm = await readFile(join(dest, "vendor/mupdf-1.28.6/dist/mupdf-wasm.wasm"));
if (hash(wasm) !== "931bc5fd7bda904582289e4f1428d0c89d95a90d2bba0be99a773cdbb446e027")
  throw new Error("MuPDF WASM differs from the documented unmodified package.");
// The deployment checkout is clean. This archive is the exact public commit,
// including build instructions, notices, canonical schema and font sources.
execFileSync("git", ["archive", "--format=tar.gz", "--output=" + join(sourceDir, "peep.tar.gz"), commit], { cwd: root });
for (const required of ["js-extraction-bootstrap.js", "js-extraction-worker.js", "debug-corrections.js",
  "library-worker.js", "vendor/sqlite-wasm-3.55.0/sqlite3.mjs", "vendor/sqlite-wasm-3.55.0/sqlite3.wasm", "vendor/sqlite-wasm-3.55.0/LICENSE.md",
  "vendor/mupdf-1.28.6/dist/mupdf.js", "vendor/mupdf-1.28.6/dist/mupdf-wasm.js",
  "vendor/mupdf-1.28.6/LICENSE", "vendor/mupdf-1.28.6/PEEP-SOURCE.md",
  "vendor/pdfjs-6.5.438/pdf.worker.min.mjs", "vendor/pdfjs-6.5.438/LICENSE",
  "vendor/fflate-0.8.2/LICENSE", "vendor/lucide-1.94.0/LICENSE", "vendor/mathjax-4.1.3/LICENSE", "vendor/mathjax-4.1.3/tex-svg-nofont.js", "vendor/stix-two/OFL.txt",
  "vendor/nimbus-mono-ps/LICENSE", "vendor/nimbus-mono-ps/COPYING",
  "vendor/peep-exam-sans/Licence.txt", "whiskers/cambridge_syllabi.json", "whiskers/board_syllabi.json"]) {
  if (!(await stat(join(dest, required))).isFile()) throw new Error("Missing required alpha asset: " + required);
}
await writeFile(join(dest, "alpha-build.json"), JSON.stringify({ version: "0.6.0-alpha", commit, release, engine: "javascript",
  schemaSha256: hash(canonical), mupdfSource: { url: sourceUrl, sha256: sourceHash }, assets: digests }, null, 2));
// GitHub Pages serves this for retired release URLs, including stale launchers.
await writeFile(join(dest, "404.html"), `<!doctype html><html lang="en"><meta charset="utf-8"><title>Page not found · Peep</title>
<p>Page not found. <a href="/Peep/">Open Peep</a>.</p>
<script>
const url = new URL(location.href);
if (/^\\/Peep\\/releases\\/[a-f0-9]{40}-[a-f0-9]{12}(?:\\/(?:index\\.html)?)?$/i.test(url.pathname)) {
  url.pathname = "/Peep/";
  url.searchParams.set("recovered", ${JSON.stringify(commit.slice(0, 12))});
  location.replace(url);
}
</script></html>`);
await writeFile(join(dest, ".nojekyll"), "");
console.log(JSON.stringify({ site: dest, release, commit, engine: "javascript", assets: files.length }));
