#!/usr/bin/env node
// Hosted/CLI adapter to the same shared kernel used by the browser worker.
// Reconstruct emits a partial model; extract emits a validated API v1 snapshot.
// Neither command merges a bank or claims the migration is complete.
import { readFile } from "node:fs/promises";
import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import { basename } from "node:path";
import { pathToFileURL } from "node:url";
import { openSqlite } from "../webui/sqlite.js";
import { openMupdfEvidence } from "../webui/whiskers/mupdf-evidence.js";
import { reconstructDocument } from "../webui/whiskers/kernel.js";
import { digest, inspectDocument } from "../webui/whiskers/catalogue.js";
import { provider } from "../webui/whiskers/maintenance.js";
import { verifiedPipeline } from "../webui/whiskers/versions.js";
import { extractDocument } from "../webui/whiskers/extract.js";
import { preparePrivateAppend, preparePrivateRevision } from "../webui/whiskers/private-append.js";
import { checks, componentSnapshot } from "../webui/whiskers/versions.js";
import { mathSpans, secondOpinion } from "../webui/whiskers/second-opinion.js";
import { createFormulaReader, FORMULA_MODEL, MODEL_FILES } from "../webui/whiskers/formula-reader.js";
let referenceIndex;
const referenceData = () =>
  (referenceIndex ??= readFile(
    new URL("../webui/whiskers/cambridge_syllabi.json", import.meta.url),
    "utf8",
  ).then(JSON.parse));
const sqliteModule = async () => openSqlite({
  wasm: await readFile(new URL("../webui/vendor/sqlite-wasm-3.55.0/sqlite3.wasm", import.meta.url)),
});

async function extractionAdapters() {
  const [schema, syllabusIndex, SQL] = await Promise.all([
    readFile(new URL("../schema/question_bank.sql", import.meta.url), "utf8"),
    referenceData(),
    sqliteModule(),
  ]);
  return {
    SQL,
    schema,
    syllabusIndex,
    createDatabase: () => new SQL.Database(),
    createDocument: openMupdfEvidence,
    provider: "mupdf-1.28.6",
  };
}

// Bytes in, candidate bytes out. The adapter never accepts a bank path.
export async function prepareBankCandidate(
  image,
  data,
  filename,
  options = {},
) {
  return preparePrivateAppend(
    image,
    data,
    filename,
    await extractionAdapters(),
    options,
  );
}

export async function prepareRevisionCandidate(image, data, filename, options = {}) {
  return preparePrivateRevision(image, data, filename, await extractionAdapters(), options);
}

export async function runDocument(
  data,
  filename,
  { command = "reconstruct", ...options } = {},
) {
  if (!["inspect", "reconstruct", "extract"].includes(command))
    throw new Error(
      "Use inspect, reconstruct or extract; durable bank publication is not implemented.",
    );
  if (command === "extract") {
    return extractDocument(data, filename, await extractionAdapters(), options);
  }
  const sourceHash = await digest(data),
    document = openMupdfEvidence(data);
  try {
    const result =
      command === "inspect"
        ? await inspectDocument(
            data,
            filename,
            {
              readCover: async (_, page = 1) =>
                Object.values((await document.page(page)).evidence.pageText.lines)
                  .map((line) => line.text)
                  .join("\n"),
              syllabusIndex: await referenceData(),
            },
            options,
          )
        : await reconstructDocument(document, filename, () => {}, options);
    return {
      ...result,
      source_sha256: sourceHash,
      evidence_provider: "mupdf-1.28.6",
    };
  } finally {
    await document.close();
  }
}
// The picture reader of the maths second opinion, from the model files in
// directory (default: webui/vendor/models/pix2text-mfr-1.5, or the folder
// named by PEEP_FORMULA_MODEL). null when the files are not there: the check
// is then inactive, which is not an error.
const MODEL_DIRECTORY = new URL(`../webui/vendor/models/${FORMULA_MODEL}/`, import.meta.url);
export async function openFormulaReader({ directory = process.env.PEEP_FORMULA_MODEL, threads = Number(process.env.PEEP_THREADS) || 3 } = {}) {
  const base = directory ? pathToFileURL(directory.replace(/\/?$/, "/")) : MODEL_DIRECTORY;
  let files;
  try {
    files = Object.fromEntries(await Promise.all(MODEL_FILES.map(async (name) => [name, await readFile(new URL(name, base))])));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
  const ort = await import("../webui/vendor/onnxruntime-web-1.31.1/ort.node.min.mjs");
  ort.env.wasm.numThreads = threads;
  return createFormulaReader(ort, files);
}
const SECOND_OPINION = "maths_second_opinion";
// The maths second opinion on one question paper: extract it in memory, read
// its formulas again from the page picture and list where the two differ.
// Nothing is saved and the extraction is not changed.
export async function secondOpinionDocument(data, filename, { reader, ...options } = {}) {
  const provenance = { component: SECOND_OPINION, version: checks[SECOND_OPINION].version, model: FORMULA_MODEL,
    components: componentSnapshot("second_opinion") };
  const own = reader === undefined;
  if (own) reader = await openFormulaReader();
  if (!reader) return { status: "inactive", ...provenance,
    reason: `Maths second opinion is off: no reader model in ${process.env.PEEP_FORMULA_MODEL ?? "webui/vendor/models/" + FORMULA_MODEL} (see webui/vendor/models/README.md).` };
  const started = performance.now();
  let document;
  try {
    const snapshot = await extractDocument(data, filename, await extractionAdapters(), options);
    if (!snapshot.questions?.length) return { status: "not_checked", ...provenance, extraction: snapshot.status,
      reason: "The extraction has no questions to check." };
    document = openMupdfEvidence(data);
    const result = await secondOpinion({ questions: snapshot.questions, spans: mathSpans(snapshot.records), document, read: reader.read });
    return { status: "checked", ...provenance, source_sha256: snapshot.source_sha256, ...result,
      seconds: Math.round(performance.now() - started) / 1000 };
  } finally {
    await document?.close();
    if (own) await reader.close();
  }
}

// A library opened read-only and in pieces, for fn(db); never changed. An open
// library rewrites the file in place when it saves, so a read that overlaps a
// save sees mixed pages: it is retried, and refused if the file keeps changing.
export async function readLibrary(bankPath, fn) {
  const { Database } = await sqliteModule();
  for (let attempt = 1; ; attempt++) {
    const handle = openSync(bankPath, "r");
    const stamp = () => { const { size, mtimeMs } = fstatSync(handle); return `${size}:${mtimeMs}`; };
    const before = stamp();
    const read = (offset, length) => {
      const bytes = new Uint8Array(length);
      readSync(handle, bytes, 0, length, offset);
      return bytes;
    };
    const db = new Database({ size: fstatSync(handle).size, read });
    let result, error;
    try {
      result = fn(db);
    } catch (caught) {
      error = caught;
    } finally {
      db.close();
    }
    const changed = stamp() !== before;
    closeSync(handle);
    if (!changed) {
      if (error) throw error;
      return result;
    }
    if (attempt === 3) throw new Error("The library was saved while it was being read, three times; try again when it is idle.");
  }
}
const records = (result) => (result?.values ?? []).map((row) => Object.fromEntries(result.columns.map((name, i) => [name, row[i]])));
const hasTable = (db, name) => db.exec("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?", [name]).length > 0;
const PAPER_NAME = `(SELECT d.original_filename FROM paper_document pd JOIN document d ON d.id = pd.document_id
  WHERE pd.paper_id = q.paper_id AND d.kind = 'question_paper' ORDER BY d.id LIMIT 1)`;
// The question's board, qualification and syllabus code ("Cambridge IGCSE 0654").
const SYLLABUS = `(SELECT sy.awarding_body || ' ' || sy.qualification || ' ' || sy.code FROM paper_entry e
  JOIN syllabus_edition ed ON ed.id = e.edition_id JOIN syllabus sy ON sy.id = ed.syllabus_id
  WHERE e.paper_id = q.paper_id ORDER BY sy.code LIMIT 1)`;
// The revision the question bank shows (browse-questions.js): the active one,
// else the newest approved, then draft, revision.
const SHOWN_REVISION = `SELECT q.id AS question_id, COALESCE(q.active_revision_id, (SELECT c.id FROM question_revision c
  WHERE c.question_id = q.id AND c.review_state IN ('approved', 'draft')
  ORDER BY c.review_state = 'approved' DESC, c.revision_number DESC LIMIT 1)) AS revision FROM question q`;
// Open problem reports flagged from the question preview (question_flag),
// oldest first.
export function openFlags(bankPath) {
  return readLibrary(bankPath, (db) => {
    if (!hasTable(db, "question_flag")) return [];
    return records(db.exec(`SELECT f.id, f.created_at AS date, ${PAPER_NAME} AS paper, q.printed_label AS question,
        f.view, f.note, f.question_id, f.revision_id
      FROM question_flag f JOIN question q ON q.id = f.question_id
      WHERE f.resolved_at IS NULL ORDER BY f.id`)[0]);
  });
}
// Proof coverage, for a proof bank of fully read figures: every figure of each
// question's shown revision, by kind, as Native draws it (native/chart.js,
// native/flow-graph.js, native/circuit.js, native/logic.js, native/venn.js, native/tree.js, native/molecule.js, native/electrons.js, native/pedigree.js, native/optics.js, native/fields.js, native/waves.js, native/pie.js, native/panels.js, native/chromatogram.js, native/particles.js, native/stem-leaf.js, native/forces.js, native/geometry.js, tables rebuilt from their cells; a figure with no
// native object is "not read"), and its question's proof: flagged (open
// question_flag), checked on the active revision (question_check), changed
// since checked (the check stands on a kept earlier revision, named in
// checked_revision, that the active one differs from), checked on an older
// revision no longer kept, or unchecked. One entry per question with a figure.
export async function proofCoverage(bankPath) {
  const [{ readQuestion }, { chartObject, drawableChart, readSomething }, { flowGraphObject }, { circuitObject }, { logicObject }, { vennObject }, { treeObject }, { moleculeObject }, { electronObject }, { pedigreeObject }, { opticsObject }, { fieldObject }, { waveObject }, { pieObject }, { panelsObject }, { chromatogramObject }, { particlesObject }, { stemLeafObject }, { forcesObject }, { geometryObject }] = await Promise.all([
    import("../webui/browse-questions.js"), import("../webui/native/chart.js"), import("../webui/native/flow-graph.js"), import("../webui/native/circuit.js"), import("../webui/native/logic.js"), import("../webui/native/venn.js"), import("../webui/native/tree.js"), import("../webui/native/molecule.js"), import("../webui/native/electrons.js"), import("../webui/native/pedigree.js"), import("../webui/native/optics.js"), import("../webui/native/fields.js"), import("../webui/native/waves.js"), import("../webui/native/pie.js"), import("../webui/native/panels.js"), import("../webui/native/chromatogram.js"), import("../webui/native/particles.js"), import("../webui/native/stem-leaf.js"), import("../webui/native/forces.js"), import("../webui/native/geometry.js")]);
  const reading = (block) => {
    const native = block.native ?? [], chart = native.find((item) => item.format === "chart");
    if (chart) {
      const object = chartObject(block);
      const drawn = !object ? "not_drawn" : drawableChart(object) ? "fully_read" : readSomething(object) ? "partial" : "not_drawn";
      return { kind: chart.value?.kind ?? "chart", drawn };
    }
    if (native.some((item) => item.format === "flow_graph")) return { kind: "flow_graph", drawn: flowGraphObject(block) ? "fully_read" : "not_drawn" };
    if (native.some((item) => item.format === "netlist.electric")) return { kind: "circuit", drawn: circuitObject(block) ? "fully_read" : "not_drawn" };
    if (native.some((item) => item.format === "netlist.logic")) return { kind: "logic", drawn: logicObject(block) ? "fully_read" : "not_drawn" };
    if (native.some((item) => item.format === "venn")) return { kind: "venn", drawn: vennObject(block) ? "fully_read" : "not_drawn" };
    if (native.some((item) => item.format === "tree")) return { kind: "tree", drawn: treeObject(block) ? "fully_read" : "not_drawn" };
    if (native.some((item) => item.format === "molecule")) return { kind: "molecule", drawn: moleculeObject(block) ? "fully_read" : "not_drawn" };
    if (native.some((item) => item.format === "reaction")) return { kind: "reaction", drawn: moleculeObject(block) ? "fully_read" : "not_drawn" };
    if (native.some((item) => item.format === "electron_diagram")) return { kind: "electrons", drawn: electronObject(block) ? "fully_read" : "not_drawn" };
    if (native.some((item) => item.format === "optics")) return { kind: "ray_diagram", drawn: opticsObject(block) ? "fully_read" : "not_drawn" };
    if (native.some((item) => item.format === "field")) return { kind: "field_diagram", drawn: fieldObject(block) ? "fully_read" : "not_drawn" };
    if (native.some((item) => item.format === "wave")) return { kind: "wave_diagram", drawn: waveObject(block) ? "fully_read" : "not_drawn" };
    if (native.some((item) => item.format === "stem_leaf")) return { kind: "stem_and_leaf_diagram", drawn: stemLeafObject(block) ? "fully_read" : "not_drawn" };
    if (native.some((item) => item.format === "particles")) return { kind: "particle_diagram", drawn: particlesObject(block) ? "fully_read" : "not_drawn" };
    if (native.some((item) => item.format === "chromatogram")) return { kind: "chromatogram", drawn: chromatogramObject(block) ? "fully_read" : "not_drawn" };
    if (native.some((item) => item.format === "panel")) return { kind: "text_box", drawn: panelsObject(block) ? "fully_read" : "not_drawn" };
    if (native.some((item) => item.format === "pie")) return { kind: "pie_chart", drawn: pieObject(block) ? "fully_read" : "not_drawn" };
    if (native.some((item) => item.format === "forces")) return { kind: "force_diagram", drawn: forcesObject(block) ? "fully_read" : "not_drawn" };
    if (native.some((item) => item.format === "geometry")) return { kind: "geometry", drawn: geometryObject(block) ? "fully_read" : "not_drawn" };
    if (native.some((item) => item.format === "pedigree")) return { kind: "pedigree", drawn: pedigreeObject(block) ? "fully_read" : "not_drawn" };
    // A table is fully read only when its native object says so (records.js).
    if (block.kind === "table" || block.table) {
      const complete = native.some((item) => item.format === "table" && item.completeness === "complete");
      return { kind: "table", drawn: !block.table?.cells?.length ? "not_drawn" : complete ? "fully_read" : "partial" };
    }
    if (["figure", "graph"].includes(block.kind) || block.asset) return { kind: "not read", drawn: "not_drawn" };
    return null;
  };
  const figures = (parts) => parts.flatMap((part) => [...part.blocks, ...part.choices.flatMap((choice) => choice.blocks)]
    .map(reading).filter(Boolean).concat(figures(part.parts)));
  return readLibrary(bankPath, (db) => {
    const checks = new Map(), flagged = new Set();
    if (hasTable(db, "question_check"))
      for (const { question_id, revision_id } of records(db.exec("SELECT question_id, revision_id FROM question_check WHERE withdrawn_at IS NULL")[0]))
        checks.set(question_id, [...(checks.get(question_id) ?? []), revision_id]);
    const revisions = new Set(!checks.size ? [] : records(db.exec("SELECT id FROM question_revision WHERE id IN (SELECT revision_id FROM question_check WHERE withdrawn_at IS NULL)")[0]).map(({ id }) => id));
    if (hasTable(db, "question_flag"))
      for (const { question_id } of records(db.exec("SELECT DISTINCT question_id FROM question_flag WHERE resolved_at IS NULL")[0])) flagged.add(question_id);
    const questions = records(db.exec(`SELECT q.id AS question_id, ${PAPER_NAME} AS paper, ${SYLLABUS} AS syllabus, (SELECT MAX(e.exam_year) FROM paper_entry e WHERE e.paper_id = q.paper_id) AS year, q.printed_label AS question,
        s.revision, er.importer_name, er.components_json, er.configuration_json FROM question q JOIN (${SHOWN_REVISION}) s ON s.question_id = q.id
        LEFT JOIN question_revision r ON r.id = s.revision LEFT JOIN extraction_run er ON er.id = r.extraction_run_id WHERE s.revision IN (SELECT p.revision_id
        FROM question_part p JOIN content_block b ON b.part_id = p.id
        WHERE b.kind IN ('figure', 'graph', 'table') OR b.asset_file_id IS NOT NULL) ORDER BY q.id`)[0]);
    const evidence = provider();
    return questions.map(({ importer_name, components_json, configuration_json, ...entry }) => {
      const found = figures(readQuestion(db, entry.revision).parts), checked = checks.get(entry.question_id) ?? [];
      const kept = checked.find((revision) => revision !== entry.revision && revisions.has(revision));
      const proof = flagged.has(entry.question_id) ? "flagged" : checked.includes(entry.revision) ? "checked"
        : kept != null ? "changed_since_checked" : checked.length ? "checked_older" : "unchecked";
      // current: read by today's engine, components and evidence provider
      // (maintenance's test, without glyph assignments).
      const current = !!importer_name && !!verifiedPipeline({ importer_name, components_json, configuration_json }, evidence);
      return { ...entry, current, proof, ...(proof === "changed_since_checked" && { checked_revision: kept }), figures: found };
    }).filter((entry) => entry.figures.length);
  });
}
// The coverage as a plain-text table: figures by kind and how Native draws
// them, then the questions containing each kind by proof (a question with two
// kinds counts in both rows; the total counts it once).
function coverageTable(questions) {
  const DRAWN = ["fully_read", "partial", "not_drawn"], PROOF = ["checked", "changed_since_checked", "checked_older", "flagged", "unchecked"];
  const rows = new Map(), total = { figures: 0, questions: new Set() };
  const row = (kind) => rows.get(kind) ?? rows.set(kind, { figures: 0, questions: new Set(),
    ...Object.fromEntries([...DRAWN, ...PROOF].map((key) => [key, 0])) }).get(kind);
  const totals = row(" total");
  for (const entry of questions) {
    totals[entry.proof]++;
    totals.questions.add(entry.question_id);
    for (const { kind, drawn } of entry.figures) {
      const counts = row(kind);
      counts.figures++, counts[drawn]++, totals.figures++, totals[drawn]++;
      if (!counts.questions.has(entry.question_id)) counts.questions.add(entry.question_id), counts[entry.proof]++;
    }
  }
  const header = ["kind", "figures", "fully read", "partial", "not drawn", "questions", "checked", "changed", "older check", "flagged", "unchecked"];
  const kinds = [...rows.keys()].filter((kind) => kind !== " total")
    .sort((a, b) => (a === "not read") - (b === "not read") || rows.get(b).figures - rows.get(a).figures);
  const lines = [header, ...[...kinds, " total"].map((kind) => {
    const counts = rows.get(kind);
    return [kind.trim(), counts.figures, ...DRAWN.map((key) => counts[key]), counts.questions.size, ...PROOF.map((key) => counts[key])];
  })];
  const widths = header.map((_, i) => Math.max(...lines.map((line) => String(line[i]).length)));
  return lines.map((line) => line.map((cell, i) => (i ? String(cell).padStart(widths[i]) : String(cell).padEnd(widths[i]))).join("  ")).join("\n") + "\n";
}
// The same coverage grouped by keyOf(entry), a list of values shown joined:
// syllabus (board, qualification and code; D12), exam year, or both. compare
// orders the keys; rows tie on most figures first. Figures by how Native
// draws them, questions by proof and on a current revision.
function groupTable(questions, label, keyOf, compare = () => 0) {
  const rows = new Map();
  for (const entry of questions) {
    const key = keyOf(entry).map((value) => value ?? "unknown"), name = key.join(" ");
    const row = rows.get(name) ?? rows.set(name, { key, figures: 0, fully_read: 0, partial: 0, not_drawn: 0, questions: 0, current: 0, checked: 0, flagged: 0 }).get(name);
    row.questions++, row.current += entry.current ? 1 : 0;
    if (entry.proof === "checked" || entry.proof === "flagged") row[entry.proof]++;
    for (const { drawn } of entry.figures) row.figures++, row[drawn]++;
  }
  const header = [label, "figures", "fully read", "partial", "not drawn", "questions", "current", "checked", "flagged"];
  const lines = [header, ...[...rows].sort((a, b) => compare(a[1].key, b[1].key) || b[1].figures - a[1].figures)
    .map(([name, r]) => [name, r.figures, r.fully_read, r.partial, r.not_drawn, r.questions, r.current, r.checked, r.flagged])];
  const widths = header.map((_, i) => Math.max(...lines.map((line) => String(line[i]).length)));
  return lines.map((line) => line.map((cell, i) => (i ? String(cell).padStart(widths[i]) : String(cell).padEnd(widths[i]))).join("  ")).join("\n") + "\n";
}
const newestFirst = (a, b) => String(b).localeCompare(String(a));
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const [command, source, ...extra] = process.argv.slice(2);
    const json = ["coverage", "second-opinion"].includes(command) && extra.length === 1 && extra[0] === "--json";
    if (!source || (extra.length && !json))
      throw new Error(
        "Usage: node tools/whiskers.mjs inspect|reconstruct|extract SOURCE.pdf\n" +
          "       node tools/whiskers.mjs flags LIBRARY/database/bank.sqlite\n" +
          "       node tools/whiskers.mjs coverage LIBRARY/database/bank.sqlite [--json]\n" +
          "       node tools/whiskers.mjs second-opinion SOURCE.pdf [--json]",
      );
    if (command === "flags") {
      for (const flag of await openFlags(source)) process.stdout.write(JSON.stringify(flag) + "\n");
    } else if (command === "coverage") {
      const questions = await proofCoverage(source);
      if (json) for (const entry of questions) process.stdout.write(JSON.stringify(entry) + "\n");
      else process.stdout.write(coverageTable(questions) + "\n" + groupTable(questions, "syllabus", (e) => [e.syllabus])
        + "\n" + groupTable(questions, "year", (e) => [e.year], (a, b) => newestFirst(a[0], b[0]))
        + "\n" + groupTable(questions, "syllabus and year", (e) => [e.syllabus, e.year],
          (a, b) => String(a[0]).localeCompare(String(b[0])) || newestFirst(a[1], b[1])));
    } else if (command === "second-opinion") {
      const result = await secondOpinionDocument(await readFile(source), basename(source));
      if (json) process.stdout.write(JSON.stringify(result) + "\n");
      else if (result.status !== "checked") process.stdout.write(result.reason + "\n");
      else {
        process.stdout.write(`${basename(source)}: ${result.checked} formulas read again, ${result.agreed} agree, ${result.flagged} to check, ${result.slight} slight (kept, not counted), ` +
          `${result.unread} not read; ${result.seconds} s\n`);
        for (const question of result.questions) for (const flag of question.flags)
          process.stdout.write(`Q${question.label}${flag.part && flag.part !== question.label ? " " + flag.part : ""}  page ${flag.page}  ${flag.status}  ${flag.similarity}  block ${flag.block}\n` +
            `    Whiskers: ${flag.whiskers}\n    picture:  ${flag.vision}\n`);
      }
    } else {
      const result = await runDocument(await readFile(source), basename(source), {
        command,
      });
      // Blocks reference one another (owner, chart and flow links); summarise them.
      const brief = (key, value) =>
        (key === "owner" || key === "block") && value && typeof value === "object"
          ? { kind: value.kind, box: value.box }
          : value;
      process.stdout.write(JSON.stringify(result, brief) + "\n");
      if (result.status === "failed") process.exitCode = 1;
    }
  } catch (error) {
    process.stderr.write(error.message + "\n");
    process.exitCode = 1;
  }
}
