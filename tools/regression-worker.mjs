// A worker holds only one paper. Import both engines from their own checkouts;
// the comparison code is identical even for commits predating this runner.
import { createHash } from "node:crypto";
import { readFile, mkdir, rename, writeFile } from "node:fs/promises";
import { join, basename } from "node:path";
import { pathToFileURL } from "node:url";
import { countLooks } from "./regression-looks.mjs";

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

async function engine(root, seen) {
  const load = path => import(pathToFileURL(join(root, path)));
  const { extractDocument } = await load("webui/whiskers/extract.js");
  const { openMupdfEvidence } = await load("webui/whiskers/mupdf-evidence.js");
  const { openSqlite } = await load("webui/sqlite.js");
  const SQL = await openSqlite({ wasm: await readFile(join(root, "webui/vendor/sqlite-wasm-3.55.0/sqlite3.wasm")) });
  const schema = await readFile(join(root, "schema/question_bank.sql"), "utf8");
  const syllabusIndex = JSON.parse(await readFile(join(root, "webui/whiskers/cambridge_syllabi.json"), "utf8"));
  return async (data, filename) => {
    const pages = {};
    const snapshot = await extractDocument(data, filename, {
      schema, syllabusIndex, provider: "mupdf-1.28.6", createDatabase: () => new SQL.Database(),
      createDocument(bytes) {
        const document = openMupdfEvidence(bytes);
        return { ...document, async page(number) {
          const page = await document.page(number);
          seen?.(page.evidence);
          pages[number] ??= hash(page.evidence.pageText);
          return page;
        } };
      },
    });
    const { timings, record_times, assets, provenance, ...output } = snapshot;
    // A table a newer schema adds is no output until something is in it.
    for (const [name, list] of Object.entries(output.records ?? {})) if (!list.length) delete output.records[name];
    // What update scopes ask of a paper (whiskers/run-state.js), from this output.
    const run = output.records?.extraction_run?.[0], stored = JSON.parse(run?.configuration_json ?? "{}");
    const kinds = (output.records?.content_block ?? []).map(block => block.kind);
    const entries = output.records?.paper_entry ?? [], unique = list => [...new Set(list)].filter(value => value != null && value !== "");
    Object.defineProperty(output, "scope", { enumerable: false, value: run && {
      pipeline: run.importer_name.replace(/^whiskers-js-/, ""),
      facts: { role: "question_paper", route: stored.resolved_path, board: unique(output.records.syllabus.map(row => row.awarding_body)),
        syllabus: unique(output.records.syllabus.map(row => row.code)), year: unique(entries.map(row => row.exam_year)),
        series: unique(entries.map(row => row.series_code)), component: unique(entries.map(row => row.component_code)),
        figures: kinds.filter(kind => ["figure", "graph", "matching"].includes(kind)).length, tables: kinds.filter(kind => kind === "table").length,
        formats: Object.fromEntries((output.records.native_object ?? []).map(row => [row.format, 1])),
        diagnostics: JSON.parse(run.diagnostics_json).map(({ reason }) => reason), glyphs: Object.keys(stored.glyph_inputs ?? {}),
        tried: stored.facts?.tried, fonts: stored.facts?.fonts } } });
    // Versions and facts are provenance: a bump alone changes no output.
    delete output.configuration?.facts;
    delete stored.facts;
    if (run) { delete run.components_json; run.configuration_json = JSON.stringify(stored); }
    for (const each of output.runs ?? []) delete each.components;
    // Never duplicate large base64 strings in the sorted snapshot or the IPC message.
    output.pictures = assets?.map(({ path, media_type, base64 }) => ({ path, media_type, hash: digest(base64) })) ?? [];
    output.pages = pages;
    return output;
  };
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
    diagnostics: output.diagnostics ?? null,
  };
  for (const row of r.native_object ?? []) (parts["native:" + row.format] ??= []).push(row);
  return { whole: hash(output), ok: output.status === "succeeded", scope: output.scope ?? null,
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

async function run({ file, version: { root, commit }, cache, repeat, diff, before, looks }) {
  const bytes = await readFile(file), filename = basename(file);
  const key = digest(JSON.stringify([filename, digest(bytes)]));
  if (looks) {
    await countLooks(root, looks.target, looks.limit, async (seen) => (await engine(root, seen))(bytes, filename));
    return { key };
  }
  const dir = join(cache, commit, key.slice(0, 2)), target = join(dir, key);
  if (!repeat && !diff) {
    try {
      const hashes = JSON.parse(await readFile(target, "utf8"));
      if (!hashes.whole || !hashes.parts || typeof hashes.ok !== "boolean") throw Error("Invalid baseline");
      const { measurement, ...fingerprint } = hashes;
      return { key, hashes: fingerprint, cached: true, measurement };
    } catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  const extract = await engine(root);
  const started = performance.now();
  const output = await extract(bytes, filename);
  // One fresh process per paper. Take RSS before comparison or IPC can
  // inflate it. Timing includes page and picture hashing, not engine load.
  const measurement = {
    elapsed_ms: Math.round(performance.now() - started),
    peak_rss_kib: process.resourceUsage().maxRSS,
  };
  const hashes = fingerprints(output);
  if (diff) return before ? { key, hashes, measurement, lines: differences(before, output) } : { key, hashes, measurement, before: output };
  if (!repeat) {
    await mkdir(dir, { recursive: true });
    const temp = target + "." + process.pid;
    await writeFile(temp, JSON.stringify({ ...hashes, measurement }), { mode: 0o600 });
    await rename(temp, target);
  }
  return { key, hashes, measurement };
}

process.once("message", job => run(job).then(
  result => process.send(result),
  error => process.send({ error: error.code ?? error.name }),
));
