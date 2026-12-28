// A worker holds only one paper. Import both engines from their own checkouts;
// the comparison code is identical even for commits predating this runner.
import { createHash } from "node:crypto";
import { readFile, mkdir, rename, writeFile } from "node:fs/promises";
import { join, basename } from "node:path";
import { pathToFileURL } from "node:url";

const digest = data => createHash("sha256").update(data).digest("hex");
const coordinate = /^(?:[xy][0-9]?|left|right|top|bottom|width|height|bbox|box|boxes|cell_boxes|bounds|points|vertices|rect|origin|plot)$/;

function canonical(value, geometry = false) {
  if (typeof value === "number" && geometry) return Math.round(value * 100) / 100;
  if (Array.isArray(value)) return value.map(item => canonical(item, geometry));
  if (!value || typeof value !== "object") return value;
  const result = Object.create(null);
  for (const key of Object.keys(value).sort()) {
    let field = value[key];
    if (typeof field === "string" && (key.endsWith("_json") || (key === "value" && value.format))) {
      try { field = JSON.parse(field); } catch { /* Some native values are plain text. */ }
    }
    result[key] = canonical(field, coordinate.test(key));
  }
  return result;
}
const hash = value => digest(JSON.stringify(canonical(value)));

const engines = new Map();
async function engine(root) {
  if (!engines.has(root)) {
    const load = path => import(pathToFileURL(join(root, path)));
    const { extractDocument } = await load("webui/whiskers/extract.js");
    const { openMupdfEvidence } = await load("webui/whiskers/mupdf-evidence.js");
    const { openSqlite } = await load("webui/sqlite.js");
    const SQL = await openSqlite({ wasm: await readFile(join(root, "webui/vendor/sqlite-wasm-3.55.0/sqlite3.wasm")) });
    const schema = await readFile(join(root, "schema/question_bank.sql"), "utf8");
    const syllabusIndex = JSON.parse(await readFile(join(root, "webui/whiskers/cambridge_syllabi.json"), "utf8"));
    engines.set(root, async (data, filename) => {
      const pages = {};
      const snapshot = await extractDocument(data, filename, {
        schema, syllabusIndex, provider: "mupdf-1.28.6", createDatabase: () => new SQL.Database(),
        createDocument(bytes) {
          const document = openMupdfEvidence(bytes);
          return { ...document, async page(number) {
            const page = await document.page(number);
            pages[number] ??= hash(page.evidence.pageText);
            return page;
          } };
        },
      });
      const { timings, record_times, assets, ...output } = snapshot;
      // Never duplicate large base64 strings in the sorted snapshot or the IPC message.
      output.pictures = assets?.map(({ path, media_type, base64 }) => ({ path, media_type, hash: digest(base64) })) ?? [];
      output.pages = pages;
      return output;
    });
  }
  return engines.get(root);
}

function fingerprints(output) {
  const r = output.records ?? {}, blocks = r.content_block ?? [];
  const payloads = blocks.map(block => JSON.parse(block.payload_json ?? "{}"));
  const parts = {
    pages: output.pages,
    structure: [r.question, r.question_part, r.question_choice],
    text: blocks.map(b => [b.kind, b.plain_text]),
    notation: [r.content_math, payloads.map(p => p.math_layout)],
    typography: payloads.map(p => [p.source_spans, p.typography]),
    tables: blocks.filter(b => b.kind === "table"),
    regions: [r.source_region, r.figure_component, r.native_object_source, r.block_source],
    pictures: output.pictures,
    reason: [output.status, output.errors],
  };
  for (const row of r.native_object ?? []) (parts["native:" + row.format] ??= []).push(row);
  return { whole: hash(output), ok: output.status === "succeeded",
    parts: Object.fromEntries(Object.entries(parts).map(([name, data]) => [name, hash(data)])) };
}

function differences(before, after) {
  const lines = [];
  function walk(a, b, path) {
    if (lines.length >= 30 || a === b) return;
    if (a && b && typeof a === "object" && typeof b === "object" && Array.isArray(a) === Array.isArray(b)) {
      for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
        walk(a[key], b[key], path + "/" + key);
        if (lines.length >= 30) break;
      }
    } else {
      const brief = value => String(JSON.stringify(value)).slice(0, 140);
      lines.push(path.slice(0, 160) + ": " + brief(a) + " → " + brief(b));
    }
  }
  walk(canonical(before), canonical(after), "");
  return lines;
}

async function run({ file, versions, cache, repeat, diff }) {
  const bytes = await readFile(file), filename = basename(file);
  const key = digest(JSON.stringify([filename, digest(bytes)]));
  const results = [];
  let before, lines;
  for (const { root, commit } of versions) {
    const dir = join(cache, commit, key.slice(0, 2)), target = join(dir, key);
    if (!repeat && !diff) {
      try {
        const saved = JSON.parse(await readFile(target, "utf8"));
        if (!saved.whole || !saved.parts || typeof saved.ok !== "boolean") throw Error("Invalid baseline");
        results.push(saved);
        continue;
      } catch (error) { if (error.code !== "ENOENT") throw error; }
    }
    const extract = await engine(root);
    const output = await extract(bytes, filename);
    const result = fingerprints(output);
    results.push(result);
    if (diff) {
      if (before) lines = differences(before, output);
      else before = output;
    } else if (!repeat) {
      await mkdir(dir, { recursive: true });
      const temp = target + "." + process.pid;
      await writeFile(temp, JSON.stringify(result), { mode: 0o600 });
      await rename(temp, target);
    }
  }
  return { results, lines };
}

process.on("message", job => run(job).then(
  result => process.send(result),
  error => process.send({ error: error.code ?? error.name }),
));
