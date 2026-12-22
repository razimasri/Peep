// Local Peep: serves webui/ on this computer only, uncached, so a reload shows the latest edit.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { sourceApi } from "./source-discovery.mjs";

const root = fileURLToPath(new URL("../webui/", import.meta.url));
const port = Number(process.argv[2]) || 4173;
const hosted = process.argv.includes("--hosted");
const schema = fileURLToPath(new URL("../schema/question_bank.sql", import.meta.url));
const schemaCopies = new Set(["/question_bank.sql", "/runtime/whiskers/schema.sql"]);
// The AI reading contract (schema/ai-document), served for the syllabus dialog.
const contract = new Map(["prompt.txt", "response.schema.json"].map((name) => ["/ai-document/" + name, fileURLToPath(new URL("../schema/ai-document/" + name, import.meta.url))]));
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png",
  ".wasm": "application/wasm", ".woff2": "font/woff2", ".woff": "font/woff", ".sql": "text/plain; charset=utf-8", ".txt": "text/plain; charset=utf-8" };

// The hosted mount is read-only. Both schema URLs already resolve to source below.
if (!hosted) execFileSync(process.execPath, [fileURLToPath(new URL("build_whiskers.mjs", import.meta.url))], { stdio: "inherit" });
createServer(async (request, response) => {
  try {
    if (await sourceApi(request, response, new URL(request.url, "http://localhost"))) return;
    const path = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    // Copies of the canonical schema are served from the source so they never go stale.
    const file = schemaCopies.has(path) ? schema : contract.get(path) ?? resolve(join(root, path.endsWith("/") ? path + "index.html" : path));
    if (file !== schema && !contract.has(path) && !file.startsWith(resolve(root) + sep)) throw new Error("Outside webui");
    let body = await readFile(file);
    if (hosted && file === join(root, "index.html")) {
      body = body.toString("utf8").replace('<html lang="en">', '<html lang="en" class="hosted">');
    }
    response.writeHead(200, { "Content-Type": types[extname(file).toLowerCase()] ?? "application/octet-stream", "Cache-Control": "no-store" });
    response.end(body);
  } catch {
    response.writeHead(404, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
    response.end("Not found");
  }
}).on("error", error => {
  console.error(error.code === "EADDRINUSE" ? `Port ${port} is in use. Peep may already be running at http://localhost:${port}/` : error.message);
  process.exit(1);
}).listen(port, "127.0.0.1", () => console.log(`Peep is running at http://localhost:${port}/  (Ctrl+C to stop)`));
