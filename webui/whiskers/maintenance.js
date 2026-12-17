// Whiskers maintenance planner: question papers whose latest run was not
// produced by the current JS engine, components and evidence provider.
// Read-only; scheduling and publication belong to the browser host.
import { rows } from "./records.js";
import { verifiedPipeline, versions } from "./versions.js";

// Publisher behaviour, separate from component provenance. Changing this
// permits one new attempt for replacements rejected by an older activator.
export const ACTIVATION_REVISION = 1;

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

// Newest exam years first, then recent access, then document order.
// requested: document IDs to include even when current (explicit re-extraction).
export function scan(db, { accessed = {}, requested = [] } = {}) {
  const jobs = new Map(hasTable(db, "whiskers_job")
    ? rows(db, "SELECT * FROM whiskers_job").map(j => [j.document_id, j]) : []);
  const engine = versions(), evidence = provider();
  const candidates = [];
  for (const doc of rows(db, `SELECT d.id,d.original_filename AS name,f.sha256,f.relative_path AS path,f.byte_count AS size
      FROM document d JOIN local_file f ON f.id=d.file_id
      WHERE d.kind='question_paper' AND f.media_type='application/pdf' ORDER BY d.id`)) {
    const [run] = rows(db, "SELECT * FROM extraction_run WHERE document_id=? ORDER BY id DESC LIMIT 1", [doc.id]);
    const manual = requested.includes(doc.id);
    if (!run && !manual) continue;
    const current = run?.state === "succeeded" && verifiedPipeline(run, evidence);
    if (current && !manual) continue;
    const config = run ? JSON.parse(run.configuration_json || "{}") : {};
    const options = Object.fromEntries(["router_path", "edition"].filter(k => k in config).map(k => [k, config[k]]));
    const signature = JSON.stringify([ACTIVATION_REVISION, doc.sha256, run?.id ?? null,
      engine.engine, engine.engine_revision, engine.components, evidence, options]);
    const job = jobs.get(doc.id);
    let failure = "";
    if (job?.signature === signature && job.state === "failed") failure = job.message || "Failed.";
    if (job?.signature === signature && job.state === "running" && job.attempts >= 2)
      failure = "Interrupted twice; automatic retries stopped.";
    if (manual) failure = "";
    const year = rows(db, `SELECT max(exam_year) AS y FROM paper WHERE id IN
      (SELECT paper_id FROM paper_document WHERE document_id=?)`, [doc.id])[0]?.y ?? 0;
    // Only JS runs have comparable component revisions; others are unknown.
    const unknown = config.engine !== engine.engine;
    const stored = unknown ? {} : JSON.parse(run.components_json || "{}");
    const components = Object.entries(engine.components)
      .filter(([name, version]) => unknown || (stored[name] && stored[name].version !== version))
      .map(([name]) => name);
    const distance = unknown ? 0 : Math.max(0, ...components.map(n => engine.components[n] - stored[n].version));
    candidates.push({ document_id: doc.id, run_id: run?.id ?? null, kind: "question_paper",
      unknown, components, distance,
      name: doc.name, sha256: doc.sha256, path: doc.path, size: doc.size,
      engine: config.engine ?? "python", options, signature, failure, exam_year: year, manual });
  }
  const recency = c => accessed[String(c.document_id)] ?? 0;
  return candidates.sort((a, b) => b.exam_year - a.exam_year || recency(b) - recency(a) ||
    a.document_id - b.document_id);
}

// Applies one job checkpoint to an open, writable image. The caller verifies
// the candidate still matches a fresh scan of the same image first.
export function recordJob(db, candidate, state, message = "") {
  db.run(JOB_SCHEMA);
  const current = scan(db, { requested: candidate.manual ? [candidate.document_id] : [] })
    .find(c => c.document_id === candidate.document_id);
  if (!current || current.signature !== candidate.signature)
    throw new Error("Maintenance inputs changed; scan again.");
  if (state === "interrupted") {
    // A deliberate preemption is not a crash or a failed attempt.
    db.run("DELETE FROM whiskers_job WHERE document_id=? AND signature=? AND state='running'",
      [candidate.document_id, candidate.signature]);
    return;
  }
  const [old] = rows(db, "SELECT signature,attempts FROM whiskers_job WHERE document_id=?", [candidate.document_id]);
  let attempts = old?.signature === candidate.signature ? old.attempts : 0;
  if (state === "running") {
    if (current.failure) throw new Error("Maintenance job has failed; request it explicitly to retry.");
    attempts++;
  }
  db.run("INSERT OR REPLACE INTO whiskers_job VALUES (?,?,?,?,?)",
    [candidate.document_id, candidate.signature, state, attempts, message]);
}
