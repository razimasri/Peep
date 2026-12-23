// Whiskers maintenance planner: question papers whose latest run was not
// produced by the current JS engine, components and evidence provider.
// Read-only; scheduling and publication belong to the browser host.
import { rows } from "./records.js";
import { componentSnapshot, verifiedPipeline, versions } from "./versions.js";
import { shippedReading } from "./glyph-identity.js";
import { SCHEME_IMPORTER } from "./scheme-links.js";

// Publisher behaviour, separate from component provenance. Changing this
// permits one new attempt for replacements rejected by an older activator.
export const ACTIVATION_REVISION = 1;
// 2: revision 1 failed every mark scheme on an undeclared name.
const SCHEME_ACTIVATION_REVISION = 2;

// Text must match the stored DDL that bank validation compares exactly.
export const JOB_SCHEMA = `CREATE TABLE IF NOT EXISTS whiskers_job (
        document_id INTEGER PRIMARY KEY REFERENCES document(id),
        signature TEXT NOT NULL,
        state TEXT NOT NULL CHECK(state IN ('running','failed','succeeded')),
        attempts INTEGER NOT NULL,
        message TEXT NOT NULL DEFAULT ''
    ) STRICT`;

export const provider = () => "mupdf-" + versions().dependencies["MuPDF.js"];

const hasTable = (db, name) =>
  rows(db, "SELECT 1 FROM sqlite_schema WHERE name=?", [name]).length > 0;

// Confirmed human readings of glyphs (debugger glyph assigner), by key.
export function glyphAssignments(db) {
  return hasTable(db, "glyph_assignment")
    ? Object.fromEntries(rows(db, "SELECT key,text FROM glyph_assignment").map(r => [r.key, r.text]))
    : {};
}

// The reading identify would apply now: library assignment, else shipped entry.
export const effectiveReading = (key, assignments) => assignments[key] ?? shippedReading(key) ?? null;

// Keys a run looked up whose effective reading has since changed.
export function changedGlyphInputs(config, assignments) {
  return Object.entries(config.glyph_inputs ?? {})
    .filter(([key, text]) => effectiveReading(key, assignments) !== text).map(([key]) => key);
}

// A reverted update means the current engine got something wrong, so automatic
// updates stop for the whole library. They resume when that paper's pipeline
// changes version or the paper is explicitly re-extracted.
export function revertedUpdate(db) {
  const evidence = provider();
  return rows(db, `SELECT d.original_filename AS name,er.* FROM extraction_run er JOIN document d ON d.id=er.document_id
      WHERE er.id=(SELECT max(id) FROM extraction_run WHERE document_id=d.id)
        AND json_extract(er.configuration_json,'$.manual_revert') IS NOT NULL`)
    .find(run => verifiedPipeline(run, evidence))?.name ?? "";
}

// Newest exam years first, then recent access, then document order.
// requested: document IDs to include even when current (explicit re-extraction).
// attempts: the host's unfinished attempts, by document ID. Older libraries may
// also hold them as 'running' rows.
export function scan(db, { accessed = {}, requested = [], attempts = {}, priority = [], viewed = [] } = {}) {
  const jobs = new Map(hasTable(db, "whiskers_job")
    ? rows(db, "SELECT * FROM whiskers_job").map(j => [j.document_id, j]) : []);
  const engine = versions(), evidence = provider(), assignments = glyphAssignments(db);
  const candidates = [];
  for (const doc of rows(db, `SELECT d.id,d.original_filename AS name,f.sha256,f.relative_path AS path,f.byte_count AS size
      FROM document d JOIN local_file f ON f.id=d.file_id
      WHERE d.kind='question_paper' AND f.media_type='application/pdf' ORDER BY d.id`)) {
    const [run] = rows(db, "SELECT * FROM extraction_run WHERE document_id=? ORDER BY id DESC LIMIT 1", [doc.id]);
    const manual = requested.includes(doc.id);
    if (!run && !manual) continue;
    const config = run ? JSON.parse(run.configuration_json || "{}") : {};
    const glyphChanges = changedGlyphInputs(config, assignments);
    const current = run?.state === "succeeded" && verifiedPipeline(run, evidence) && !glyphChanges.length;
    if (current && !manual) continue;
    const options = Object.fromEntries(["router_path", "edition", "component"].filter(k => k in config).map(k => [k, config[k]]));
    const signature = JSON.stringify([ACTIVATION_REVISION, doc.sha256, run?.id ?? null,
      engine.engine, engine.engine_revision, engine.components, evidence, options,
      ...(glyphChanges.length ? [glyphChanges.map(key => [key, effectiveReading(key, assignments)])] : [])]);
    const job = jobs.get(doc.id);
    let failure = "";
    if (job?.signature === signature && job.state === "failed") failure = job.message || "Failed.";
    const begun = attempts[doc.id];
    if ((job?.signature === signature && job.state === "running" && job.attempts >= 2) ||
        (begun?.signature === signature && begun.count >= 2))
      failure = "Interrupted twice; automatic retries stopped.";
    if (manual) failure = "";
    const year = rows(db, `SELECT max(exam_year) AS y FROM paper WHERE id IN
      (SELECT paper_id FROM paper_document WHERE document_id=?)`, [doc.id])[0]?.y ?? 0;
    // Only JS runs have comparable component revisions; others are unknown.
    const unknown = config.engine !== engine.engine;
    const stored = unknown ? {} : JSON.parse(run.components_json || "{}");
    // A run from newer engine code than this planner (Peep changed while open:
    // extraction workers load fresh code, this worker does not) is not out of
    // date. Re-extracting it would repeat the same paper indefinitely.
    if (!unknown && !manual && (config.engine_revision > engine.engine_revision ||
        Object.entries(stored).some(([name, value]) => value?.version > (engine.components[name] ?? 0)))) continue;
    const components = Object.entries(engine.components)
      .filter(([name, version]) => unknown || (stored[name] && stored[name].version !== version))
      .map(([name]) => name);
    if (glyphChanges.length && !components.includes("glyphs")) components.push("glyphs");
    const distance = unknown ? 0 : Math.max(0, ...components.map(n => engine.components[n] - (stored[n]?.version ?? engine.components[n])));
    candidates.push({ document_id: doc.id, run_id: run?.id ?? null, kind: "question_paper",
      unknown, components, distance,
      name: doc.name, sha256: doc.sha256, path: doc.path, size: doc.size,
      engine: config.engine ?? "python", options, signature, failure, exam_year: year, manual });
  }
  const recency = c => accessed[String(c.document_id)] ?? 0;
  // Prioritised folders (Activity's import priority, latest choice first) match
  // a document's library path or any path it was imported from.
  const ranks = new Map();
  if (priority.length) for (const { id, path } of rows(db, `SELECT d.id, f.relative_path AS path FROM document d
      JOIN local_file f ON f.id=d.file_id UNION SELECT document_id, source_path FROM document_occurrence`)) {
    const index = priority.findIndex(prefix => path === prefix || path?.startsWith(prefix + "/"));
    if (index >= 0 && index < (ranks.get(id) ?? Infinity)) ranks.set(id, index);
  }
  // Recently viewed papers come before prioritised folders.
  const rank = c => {
    const seen = viewed.indexOf(c.sha256);
    return seen >= 0 ? seen - viewed.length : ranks.get(c.document_id) ?? priority.length;
  };
  const order = (a, b) => rank(a) - rank(b) || b.exam_year - a.exam_year || recency(b) - recency(a) || a.document_id - b.document_id;
  // Mark schemes follow every question paper: a scheme links to its paper's
  // current parts, so it is read again after them.
  return [...candidates.sort(order), ...staleSchemes(db, { jobs, attempts, requested, evidence, assignments }).sort(order)];
}

// An IB scheme is read by one of several readers (answer key, tables,
// Mathematics, text), each its own pipeline; a run is matched to its reader by
// the components it records. null: no current reader uses that set.
const IB_SCHEME_PIPELINES = ["ib_scheme", "ib_markscheme", "ib_maths_markscheme", "ib_text_markscheme"];
function ibSchemeSnapshot(stored) {
  const names = JSON.stringify(Object.keys(stored).sort());
  const pipeline = IB_SCHEME_PIPELINES.find(name => JSON.stringify(Object.keys(componentSnapshot(name)).sort()) === names);
  return pipeline ? componentSnapshot(pipeline) : null;
}

// Mark schemes whose latest Whiskers reading predates the current scheme
// pipeline, evidence provider or glyph assignments. Only this importer's own
// readings are renewed, and never once a person has reviewed one of its links
// or aligned it (saveSchemeEntries would refuse).
function staleSchemes(db, { jobs, attempts, requested, evidence, assignments }) {
  const engine = versions();
  const schemes = [];
  for (const doc of rows(db, `SELECT d.id,d.original_filename AS name,f.sha256,f.relative_path AS path,f.byte_count AS size
      FROM document d JOIN local_file f ON f.id=d.file_id
      WHERE d.kind='mark_scheme' AND f.media_type='application/pdf' ORDER BY d.id`)) {
    const [latest] = rows(db, "SELECT * FROM extraction_run WHERE document_id=? ORDER BY id DESC LIMIT 1", [doc.id]);
    // A Cambridge scheme saved as a source with nothing read (levels-only
    // schemes before levels were linked: 8670 P4) is read once like a stale one.
    const sourceOnly = !latest && rows(db, "SELECT 1 FROM document_identity WHERE document_id=? AND awarding_body='Cambridge'", [doc.id]).length > 0;
    if (!sourceOnly && (!latest || latest.importer_name !== SCHEME_IMPORTER)) continue;
    const run = latest ?? { id: null, components_json: null, configuration_json: "{}" };
    const config = JSON.parse(run.configuration_json || "{}");
    const route = config.resolved_path ?? "cambridge/scheme";
    if (route !== "cambridge/scheme" && route !== "ib/scheme") continue;
    const manual = requested.includes(doc.id);
    const glyphChanges = changedGlyphInputs(config, assignments);
    const stored = JSON.parse(run.components_json || "{}");
    const reader = route === "cambridge/scheme" ? componentSnapshot("scheme") : ibSchemeSnapshot(stored);
    const current = reader ? JSON.stringify(reader) : null;
    if (!manual && run.components_json === current && config.evidence_provider === evidence && !glyphChanges.length) continue;
    // Newer engine code than this planner (see scan) is not out of date.
    if (!manual && Object.entries(stored).some(([name, value]) => value?.version > (engine.components[name] ?? 0))) continue;
    const reviewed = run.id != null && rows(db, `SELECT 1 FROM mark_scheme ms WHERE ms.extraction_run_id=? AND (
        EXISTS (SELECT 1 FROM mark_scheme_alignment a WHERE a.scheme_id=ms.id) OR
        EXISTS (SELECT 1 FROM part_mark_entry pm JOIN mark_entry m ON m.id=pm.entry_id
          WHERE m.scheme_id=ms.id AND pm.review_state<>'proposed')) LIMIT 1`, [run.id]).length;
    if (reviewed) continue;
    const signature = JSON.stringify([SCHEME_ACTIVATION_REVISION, doc.sha256, run.id, engine.engine,
      reader ?? Object.keys(stored), evidence,
      ...(glyphChanges.length ? [glyphChanges.map(key => [key, assignments[key] ?? null])] : [])]);
    const job = jobs.get(doc.id), begun = attempts[doc.id];
    let failure = job?.signature === signature && job.state === "failed" ? job.message || "Failed." : "";
    if ((job?.signature === signature && job.state === "running" && job.attempts >= 2) ||
        (begun?.signature === signature && begun.count >= 2))
      failure = "Interrupted twice; automatic retries stopped.";
    if (manual) failure = "";
    const components = Object.keys(reader ?? stored)
      .filter(name => stored[name]?.version !== engine.components[name]);
    if (glyphChanges.length && !components.includes("glyphs")) components.push("glyphs");
    const year = rows(db, `SELECT max(exam_year) AS y FROM paper WHERE id IN
      (SELECT paper_id FROM paper_document WHERE document_id=?)`, [doc.id])[0]?.y ?? 0;
    schemes.push({ document_id: doc.id, run_id: run.id, kind: "mark_scheme", unknown: false, components,
      distance: Math.max(0, ...components.map(n => engine.components[n] - (stored[n]?.version ?? engine.components[n]))),
      name: doc.name, sha256: doc.sha256, path: doc.path, size: doc.size, engine: config.engine,
      options: {}, signature, failure, exam_year: year, manual });
  }
  return schemes;
}

// Records a failed job in an open, writable image, after checking that the
// candidate still matches a fresh scan of the same image.
export function recordFailure(db, candidate, message) {
  db.run(JOB_SCHEMA);
  const current = scan(db, { requested: candidate.manual ? [candidate.document_id] : [] })
    .find(c => c.document_id === candidate.document_id);
  if (!current || current.signature !== candidate.signature)
    throw new Error("Maintenance inputs changed; scan again.");
  const [old] = rows(db, "SELECT signature,attempts FROM whiskers_job WHERE document_id=?", [candidate.document_id]);
  const attempts = (old?.signature === candidate.signature ? old.attempts : 0) + 1;
  db.run("INSERT OR REPLACE INTO whiskers_job VALUES (?,?,'failed',?,?)",
    [candidate.document_id, candidate.signature, attempts, message]);
}
