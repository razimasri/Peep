import { SHOWN_REVISION } from "../shown-revision.js";
// Whiskers maintenance planner: question papers whose latest run was not
// produced by the current JS engine, components and evidence provider.
// Read-only; scheduling and publication belong to the browser host.
import { rows } from "./records.js";
import { checks, componentSnapshot, verifiedPipeline, versions } from "./versions.js";
import { SECOND_OPINION_MODEL } from "./second-opinion.js";
import { readQuestion } from "../question-rows.js";
import { drawnShapeKey, shippedReading } from "./glyph-identity.js";
import { keepDecisions, storedOpinion } from "./opinion-decisions.js";
import { SCHEME_IMPORTER } from "./scheme-links.js";
import { seriesRank } from "../series-rank.js";

// Publisher behaviour, separate from component provenance. Changing this
// permits one new attempt for replacements rejected by an older activator.
export const ACTIVATION_REVISION = 2;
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

// Keys a run looked up whose effective reading has since changed. Drawn shapes
// have no reading by key: compared, their paper was read again without end.
export function changedGlyphInputs(config, assignments) {
  return Object.entries(config.glyph_inputs ?? {})
    .filter(([key, text]) => !drawnShapeKey(key) && effectiveReading(key, assignments) !== text).map(([key]) => key);
}

// A reverted update means the current engine got something wrong, so automatic
// updates stop for the whole library. They resume when that paper's pipeline
// changes version or the paper is explicitly re-extracted.
export function revertedUpdate(assessments) {
  for (const { reverted, name } of assessments.values()) if (reverted) return name;
  return "";
}

// Every question paper and mark scheme maintenance could read again, by
// document ID, compared with the current engine. It depends only on the
// library's documents, runs and glyph assignments, so a host may keep it
// between plans: previous with documents assesses only those again.
// listed: the sources of the library's stored list (browse-questions.js), which
// already hold each document's latest run; the runs themselves lie scattered
// through the file. With listed, documents are those the list is too old for.
export function assess(db, { documents, previous, listed } = {}) {
  const assignments = glyphAssignments(db), assessments = new Map(previous);
  const only = documents?.map(Number).join(",");
  for (const id of documents ?? []) assessments.delete(id);
  const whole = !documents || Boolean(listed), series = newestSeries(db, whole ? undefined : only), reviewed = reviewedRuns(db, whole);
  const add = (doc, run) => {
    const found = doc.kind === "mark_scheme" ? assessScheme(db, doc, run, assignments, reviewed) : assessPaper(doc, run, assignments);
    if (found) assessments.set(doc.id, { document_id: doc.id, run_id: run?.id ?? null, kind: doc.kind, name: doc.name,
      sha256: doc.sha256, path: doc.path, size: doc.size, exam_year: 0, exam_series: 0, ...series.get(doc.id), ...found });
  };
  if (listed) {
    const stale = new Set(documents);
    for (const { id, kind, name, sha256, path, size, media_type, runs } of listed) {
      if (stale.has(id) || !["question_paper", "mark_scheme"].includes(kind) || media_type !== "application/pdf") continue;
      const run = runs?.at(-1);
      add({ id, kind, name, sha256, path, size }, run && { id: run.id, importer_name: run.importer, state: run.state,
        components_json: JSON.stringify(run.components), configuration_json: JSON.stringify(run.configuration) });
    }
    if (!stale.size) return assessments;
  }
  // Batch latest-run lookups without holding the whole library's run JSON.
  // Diagnostics are large and not used when planning.
  const docs = rows(db, `SELECT d.id,d.kind,d.original_filename AS name,f.sha256,f.relative_path AS path,f.byte_count AS size
      FROM document d JOIN local_file f ON f.id=d.file_id
      WHERE d.kind IN ('question_paper','mark_scheme') AND f.media_type='application/pdf'${documents ? ` AND d.id IN (${only})` : ""} ORDER BY d.id`);
  for (let start = 0; start < docs.length; start += 100) {
    const batch = docs.slice(start, start + 100);
    const latest = new Map(rows(db, `SELECT document_id,id,importer_name,components_json,configuration_json,state
      FROM extraction_run WHERE id IN (SELECT (SELECT max(id) FROM extraction_run WHERE document_id=w.value)
        FROM json_each(?) w)`, [JSON.stringify(batch.map(doc => doc.id))]).map(run => [run.document_id, run]));
    for (const doc of batch) add(doc, latest.get(doc.id));
  }
  return assessments;
}

// The newest series each document serves, by document ID.
function newestSeries(db, only) {
  const newest = new Map();
  for (const { id, exam_year, series_code } of rows(db, `SELECT pd.document_id AS id,p.exam_year,p.series_code
      FROM paper_document pd CROSS JOIN paper p ON p.id=pd.paper_id${only != null ? ` WHERE pd.document_id IN (${only})` : ""}`)) {
    const exam_series = seriesRank(series_code), known = newest.get(id);
    if (!known || exam_year > known.exam_year || (exam_year === known.exam_year && exam_series > known.exam_series)) newest.set(id, { exam_year, exam_series });
  }
  return newest;
}

const REVIEWED = `EXISTS (SELECT 1 FROM mark_scheme_alignment a WHERE a.scheme_id=ms.id) OR
      EXISTS (SELECT 1 FROM part_mark_entry pm JOIN mark_entry m ON m.id=pm.entry_id
        WHERE m.scheme_id=ms.id AND pm.review_state<>'proposed')`;
// Whether a person has reviewed or aligned a scheme reading. For the whole
// library the reviewed links are found in one pass.
function reviewedRuns(db, whole) {
  if (!whole) return id => rows(db, `SELECT 1 FROM mark_scheme ms WHERE ms.extraction_run_id=? AND (${REVIEWED}) LIMIT 1`, [id]).length > 0;
  const runs = new Set(rows(db, `SELECT ms.extraction_run_id AS id FROM mark_scheme ms WHERE ms.id IN (SELECT scheme_id FROM mark_scheme_alignment
    UNION SELECT m.scheme_id FROM part_mark_entry pm JOIN mark_entry m ON m.id=pm.entry_id WHERE pm.review_state<>'proposed')`).map(({ id }) => id));
  return id => runs.has(id);
}

// due: automatic updates read it again; otherwise only an explicit request does.
function assessPaper(doc, run, assignments) {
  const engine = versions(), evidence = provider();
  const config = run ? JSON.parse(run.configuration_json || "{}") : {};
  const glyphChanges = changedGlyphInputs(config, assignments);
  const verified = Boolean(run && verifiedPipeline(run, evidence));
  const current = run?.state === "succeeded" && verified && !glyphChanges.length;
  const options = Object.fromEntries(["router_path", "edition", "component"].filter(k => k in config).map(k => [k, config[k]]));
  const signature = JSON.stringify([ACTIVATION_REVISION, doc.sha256, run?.id ?? null,
    engine.engine, engine.engine_revision, engine.components, evidence, options,
    ...(glyphChanges.length ? [glyphChanges.map(key => [key, effectiveReading(key, assignments)])] : [])]);
  // Only JS runs have comparable component revisions; others are unknown.
  const unknown = config.engine !== engine.engine;
  const stored = unknown ? {} : JSON.parse(run.components_json || "{}");
  // A run from newer engine code than this planner (Peep changed while open:
  // extraction workers load fresh code, this worker does not) is not out of
  // date. Re-extracting it would repeat the same paper indefinitely.
  const newer = !unknown && (config.engine_revision > engine.engine_revision ||
    Object.entries(stored).some(([name, value]) => value?.version > (engine.components[name] ?? 0)));
  const components = Object.entries(engine.components)
    .filter(([name, version]) => unknown || (stored[name] && stored[name].version !== version))
    .map(([name]) => name);
  if (glyphChanges.length && !components.includes("glyphs")) components.push("glyphs");
  const distance = unknown ? 0 : Math.max(0, ...components.map(n => engine.components[n] - (stored[n]?.version ?? engine.components[n])));
  return { due: Boolean(run) && !current && !newer, reverted: verified && config.manual_revert != null,
    unknown, components, distance, engine: config.engine ?? "python", options, signature };
}

// Every path a document is known by: its library path and those it was
// imported from, by document ID. Like assess, a host may keep it between
// plans: previous with documents reads only those again.
// listed: as for assess; the list's sources hold these paths already.
export function documentPaths(db, { documents, previous, listed } = {}) {
  if (listed) {
    const stale = new Set(documents);
    previous = listed.filter(({ id }) => !stale.has(id))
      .map(({ id, path, origins }) => [id, [...new Set([path, ...origins.map(origin => origin.source_path)])]]);
    if (!stale.size) return new Map(previous);
  }
  const paths = new Map(previous), only = documents?.map(Number).join(",");
  for (const id of documents ?? []) paths.delete(id);
  for (const { id, path } of rows(db, `SELECT d.id, f.relative_path AS path FROM document d
      JOIN local_file f ON f.id=d.file_id${documents ? ` WHERE d.id IN (${only})` : ""}
      UNION SELECT document_id, source_path FROM document_occurrence${documents ? ` WHERE document_id IN (${only})` : ""}`))
    paths.set(id, [...paths.get(id) ?? [], path]);
  return paths;
}

// Newest exam series first, then recent access, then document order.
// requested: document IDs to include even when current (explicit re-extraction).
// attempts: the host's unfinished attempts, by document ID. Older libraries may
// also hold them as 'running' rows.
// paths: documentPaths kept by the host; read here when priorities need it.
export function scan(db, { accessed = {}, requested = [], attempts = {}, priority = [], viewed = [] } = {}, assessments = assess(db), paths) {
  const requestedIds = new Set(requested);
  const pending = [];
  for (const [id, item] of assessments) if (item.due || requestedIds.has(id)) pending.push(id);
  const jobs = new Map(pending.length && hasTable(db, "whiskers_job")
    ? rows(db, `SELECT document_id, signature, state, attempts, message FROM whiskers_job
        WHERE document_id IN (SELECT value FROM json_each(?)) AND state IN ('failed','running')`,
        [JSON.stringify(pending)]).map(j => [j.document_id, j]) : []);
  const candidates = [];
  for (const id of pending) {
    const { due, reverted, ...found } = assessments.get(id);
    const manual = requestedIds.has(id);
    const { signature } = found, job = jobs.get(found.document_id), begun = attempts[found.document_id];
    let failure = "";
    if (job?.signature === signature && job.state === "failed") failure = job.message || "Failed.";
    if ((job?.signature === signature && job.state === "running" && job.attempts >= 2) ||
        (begun?.signature === signature && begun.count >= 2))
      failure = "Interrupted twice; automatic retries stopped.";
    if (manual) failure = "";
    candidates.push({ ...found, failure, manual });
  }
  const recency = c => accessed[String(c.document_id)] ?? 0;
  // Prioritised folders (Activity's import priority, latest choice first) match
  // a document's library path or any path it was imported from.
  const ranks = new Map();
  if (priority.length) for (const [id, known] of paths ?? documentPaths(db)) for (const path of known) {
    const index = priority.findIndex(prefix => path === prefix || path?.startsWith(prefix + "/"));
    if (index >= 0 && index < (ranks.get(id) ?? Infinity)) ranks.set(id, index);
  }
  // Papers in use (viewed, or in the exam being made) and their mark schemes
  // come before prioritised folders.
  const inUse = new Map();
  if (viewed.length) for (const { sha256, id } of rows(db, `SELECT f.sha256, d.id FROM local_file f JOIN document d ON d.file_id=f.id
        WHERE f.sha256 IN (${viewed.map(() => "?").join(",")})
      UNION SELECT f.sha256, other.document_id FROM local_file f JOIN document d ON d.file_id=f.id
        JOIN paper_document pd ON pd.document_id=d.id JOIN paper_document other ON other.paper_id=pd.paper_id
        JOIN document scheme ON scheme.id=other.document_id AND scheme.kind='mark_scheme'
        WHERE f.sha256 IN (${viewed.map(() => "?").join(",")})`, [...viewed, ...viewed])) {
    const place = viewed.indexOf(sha256) - viewed.length;
    if (place < (inUse.get(id) ?? 0)) inUse.set(id, place);
  }
  const rank = c => inUse.get(c.document_id) ?? ranks.get(c.document_id) ?? priority.length;
  const order = (a, b) => rank(a) - rank(b) || b.exam_year - a.exam_year || b.exam_series - a.exam_series || recency(b) - recency(a) || a.document_id - b.document_id;
  // Mark schemes follow every question paper: a scheme links to its paper's
  // current parts, so it is read again after them. Those of papers in use
  // follow only the papers in use.
  const papers = candidates.filter(c => c.kind !== "mark_scheme"), schemes = candidates.filter(c => c.kind === "mark_scheme");
  const used = c => inUse.has(c.document_id), rest = c => !used(c);
  papers.sort(order); schemes.sort(order);
  return [...papers.filter(used), ...schemes.filter(used), ...papers.filter(rest), ...schemes.filter(rest)];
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
function assessScheme(db, doc, latest, assignments, reviewed) {
  const engine = versions(), evidence = provider();
  // A Cambridge scheme saved as a source with nothing read (levels-only
  // schemes before levels were linked: 8670 P4) is read once like a stale one.
  const sourceOnly = !latest && rows(db, "SELECT 1 FROM document_identity WHERE document_id=? AND awarding_body='Cambridge'", [doc.id]).length > 0;
  if (!sourceOnly && (!latest || latest.importer_name !== SCHEME_IMPORTER)) return null;
  const run = latest ?? { id: null, components_json: null, configuration_json: "{}" };
  const config = JSON.parse(run.configuration_json || "{}");
  const route = config.resolved_path ?? "cambridge/scheme";
  if (route !== "cambridge/scheme" && route !== "ib/scheme") return null;
  const glyphChanges = changedGlyphInputs(config, assignments);
  const stored = JSON.parse(run.components_json || "{}");
  const reader = route === "cambridge/scheme" ? componentSnapshot("scheme") : ibSchemeSnapshot(stored);
  const current = run.components_json === (reader ? JSON.stringify(reader) : null) &&
    config.evidence_provider === evidence && !glyphChanges.length;
  // Newer engine code than this planner (see assessPaper) is not out of date.
  const newer = Object.entries(stored).some(([name, value]) => value?.version > (engine.components[name] ?? 0));
  if (run.id != null && reviewed(run.id)) return null;
  const signature = JSON.stringify([SCHEME_ACTIVATION_REVISION, doc.sha256, run.id, engine.engine,
    reader ?? Object.keys(stored), evidence,
    ...(glyphChanges.length ? [glyphChanges.map(key => [key, assignments[key] ?? null])] : [])]);
  const components = Object.keys(reader ?? stored)
    .filter(name => stored[name]?.version !== engine.components[name]);
  if (glyphChanges.length && !components.includes("glyphs")) components.push("glyphs");
  return { due: !current && !newer, unknown: false, components,
    distance: Math.max(0, ...components.map(n => engine.components[n] - (stored[n]?.version ?? engine.components[n]))),
    engine: config.engine, options: {}, signature };
}

// Records a failed job in an open, writable image, after checking that the
// candidate still matches a fresh scan of the same image.
export function recordFailure(db, candidate, message) {
  db.run(JOB_SCHEMA);
  const current = scan(db, { requested: candidate.manual ? [candidate.document_id] : [] },
    assess(db, { documents: [candidate.document_id] }))
    .find(c => c.document_id === candidate.document_id);
  if (!current || current.signature !== candidate.signature)
    throw new Error("Maintenance inputs changed; scan again.");
  const [old] = rows(db, "SELECT signature,attempts FROM whiskers_job WHERE document_id=?", [candidate.document_id]);
  const attempts = (old?.signature === candidate.signature ? old.attempts : 0) + 1;
  db.run("INSERT OR REPLACE INTO whiskers_job VALUES (?,?,'failed',?,?)",
    [candidate.document_id, candidate.signature, attempts, message]);
}

// --- Maths second opinion (second-opinion.js) ---
// A check of finished extractions, planned after everything else: question
// papers whose latest run is current and has no second opinion for this check
// version, reader model and source. The result (or failure) is one entry of
// that run's diagnostics, so a signature is never repeated automatically, and
// a re-extraction, being a new run, is checked again.
export const SECOND_OPINION = "maths_second_opinion";
export const opinionProvenance = (signature) => ({ component: SECOND_OPINION, version: checks[SECOND_OPINION].version,
  model: SECOND_OPINION_MODEL, components: componentSnapshot("second_opinion"), signature });
const opinionSignature = (sha256, run) => JSON.stringify([SECOND_OPINION, checks[SECOND_OPINION].version, SECOND_OPINION_MODEL, sha256, run]);

// Newest exam series first. { candidates: the first `limit`, remaining: all still to check }.
export function opinionScan(db, assessments = assess(db), limit = 12) {
  const latest = new Map(rows(db, `SELECT id, CASE WHEN diagnostics_json LIKE '%"second_opinion"%' THEN diagnostics_json END AS noted
    FROM extraction_run WHERE id IN (SELECT max(id) FROM extraction_run GROUP BY document_id) AND state='succeeded'`).map((run) => [run.id, run]));
  const waiting = [];
  for (const found of assessments.values()) {
    const run = latest.get(found.run_id);
    if (found.kind !== "question_paper" || found.due || found.unknown || !run) continue;
    const signature = opinionSignature(found.sha256, found.run_id);
    if (run.noted && storedOpinion(run.noted)?.signature === signature) continue;
    waiting.push({ document_id: found.document_id, run_id: found.run_id, name: found.name, path: found.path, sha256: found.sha256,
      exam_year: found.exam_year, exam_series: found.exam_series, signature });
  }
  waiting.sort((a, b) => b.exam_year - a.exam_year || b.exam_series - a.exam_series || a.document_id - b.document_id);
  return { candidates: waiting.slice(0, limit), remaining: waiting.length };
}

// What the check reads of one run: each question's shown revision, when this
// run made it, and the formula spans with their source regions.
export function opinionInput(db, candidate) {
  const questions = rows(db, `SELECT q.id, q.printed_label AS label, r.id AS revision FROM question_revision r
    JOIN question q ON q.id=r.question_id WHERE r.extraction_run_id=? AND r.id=${SHOWN_REVISION} ORDER BY q.id`, [candidate.run_id])
    .map((question) => ({ ...question, parts: readQuestion(db, question.revision).parts }));
  const blocks = [];
  const walk = (parts) => parts.forEach((part) => {
    blocks.push(...part.blocks.map((block) => block.id), ...part.choices.flatMap((choice) => choice.blocks.map((block) => block.id)));
    walk(part.parts);
  });
  for (const question of questions) walk(question.parts);
  const spans = [];
  for (let from = 0; from < blocks.length; from += 500)
    spans.push(...rows(db, `SELECT m.block_id AS block, m.char_start AS start, m.char_end AS end, m.latex, s.page_index AS page,
        s.x0, s.y0, s.x1, s.y1 FROM content_math m JOIN source_region s ON s.id=m.source_region_id
      WHERE m.block_id IN (${blocks.slice(from, from + 500).join(",")}) ORDER BY m.block_id, m.char_start`)
      .map(({ x0, y0, x1, y1, ...span }) => ({ ...span, box: [x0, y0, x1, y1] })));
  return { questions, spans };
}

// Stores second opinions in an open, writable image: entries [{ run_id, signature, diagnostic }].
// A run that has gone, or is no longer its document's latest, is passed over.
// What a person decided about the earlier check of the run is kept (keepDecisions).
export function recordOpinions(db, entries) {
  let stored = 0;
  for (const { run_id, diagnostic } of entries) {
    const [run] = rows(db, `SELECT r.diagnostics_json, f.sha256 FROM extraction_run r JOIN document d ON d.id=r.document_id
      JOIN local_file f ON f.id=d.file_id WHERE r.id=? AND r.id=(SELECT max(id) FROM extraction_run
      WHERE document_id=(SELECT document_id FROM extraction_run WHERE id=?))`, [run_id, run_id]);
    // The entry names the paper it read: never stored against another paper's run.
    if (!run || JSON.parse(diagnostic?.second_opinion?.signature ?? "[]")[3] !== run.sha256) continue;
    const diagnostics = JSON.parse(run.diagnostics_json || "[]").filter((entry) => !entry?.second_opinion);
    const kept = keepDecisions(db, diagnostic, storedOpinion(run.diagnostics_json));
    db.run("UPDATE extraction_run SET diagnostics_json=? WHERE id=?", [JSON.stringify([...diagnostics, kept]), run_id]);
    stored++;
  }
  return stored;
}
