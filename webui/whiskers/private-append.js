// Private, standalone question-paper subset of importers/library.py.
// No filesystem handles or caller-supplied record sets enter this boundary.
import { rows, insert } from "./records.js";
import { checkBasename, digest, sourcePath } from "./catalogue.js";
import { extractDocument } from "./extract.js";
import { verifiedPipeline } from "./versions.js";
import { checkActivatedRevision, checkRevisionActivation, reconcile, revisionTarget } from "./reconciliation.js";

const order = [
  "local_file",
  "document",
  "document_page",
  "source_region",
  "document_cover_code",
  "syllabus",
  "syllabus_edition",
  "assessment_format",
  "paper",
  "paper_entry",
  "paper_document",
  "extraction_run",
  "question",
  "question_revision",
  "question_part",
  "question_choice",
  "content_block",
  "content_math",
  "figure_component",
  "figure_replay",
  "part_source",
  "block_source",
  "paper_resource",
  "resource_source",
  "part_resource",
];
const lookups = {
  syllabus: ["awarding_body", "code"],
  syllabus_edition: [
    "syllabus_id",
    "first_exam_year",
    "last_exam_year",
    "publication_version",
  ],
  assessment_format: ["format_key", "format_revision"],
};

function hold(message) {
  const error = new Error(message);
  error.name = "AppendHeld";
  throw error;
}

function validate(db) {
  if (
    rows(db, "PRAGMA foreign_key_check").length ||
    JSON.stringify(db.exec("PRAGMA integrity_check")[0]?.values) !== '[["ok"]]'
  ) {
    throw new Error("Bank integrity or foreign-key validation failed.");
  }
}

function definitions(db) {
  return rows(
    db,
    "SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY type,name",
  ).map((row) => [
    row.type,
    row.name,
    row.tbl_name,
    row.sql.replaceAll("\r\n", "\n"),
  ]);
}

function requireSchema(db, SQL, schema) {
  const reference = new SQL.Database();
  try {
    reference.run(schema);
    // The reference library creates this auxiliary table on first maintenance.
    if (
      rows(db, "SELECT 1 FROM sqlite_schema WHERE name='whiskers_job'").length
    ) {
      reference.run(
        "CREATE TABLE whiskers_job (\n        document_id INTEGER PRIMARY KEY REFERENCES document(id),\n        signature TEXT NOT NULL,\n        state TEXT NOT NULL CHECK(state IN ('running','failed','succeeded')),\n        attempts INTEGER NOT NULL,\n        message TEXT NOT NULL DEFAULT ''\n    ) STRICT",
      );
    }
    if (
      JSON.stringify(definitions(reference)) !== JSON.stringify(definitions(db))
    ) {
      hold("Unsupported or legacy bank schema. No migration was performed.");
    }
  } finally {
    reference.close();
  }
}

function registerFile(db, row) {
  const existing = rows(db, "SELECT * FROM local_file WHERE sha256=?", [
    row.sha256,
  ])[0];
  if (existing) {
    if (
      existing.byte_count !== row.byte_count ||
      existing.media_type !== row.media_type
    ) {
      throw new Error("Inconsistent file metadata for the same checksum.");
    }
    return existing;
  }
  const path = row.relative_path;
  let suffix = 1;
  while (
    rows(db, "SELECT 1 FROM local_file WHERE relative_path=?", [
      row.relative_path,
    ]).length
  ) {
    row.relative_path = path.replace(/(\.[^./]+)$/, "-" + ++suffix + "$1");
    if (row.relative_path === path)
      throw new Error("Cannot disambiguate file path.");
  }
  return { ...row, id: insert(db, "local_file", row) };
}

function appendRow(db, table, row) {
  if (table === "document") {
    const prior = rows(db, "SELECT * FROM document WHERE file_id=?", [
      row.file_id,
    ])[0];
    if (prior) {
      if (!["other", row.kind].includes(prior.kind))
        hold("Original already has another document kind.");
      if (
        rows(db, "SELECT 1 FROM extraction_run WHERE document_id=?", [prior.id])
          .length ||
        rows(db, "SELECT 1 FROM paper_document WHERE document_id=?", [prior.id])
          .length
      ) {
        hold(
          "Existing extraction or paper link: revision replacement and protected content are held for review.",
        );
      }
      const metadata = JSON.parse(prior.metadata_json);
      if (!metadata || typeof metadata !== "object" || Array.isArray(metadata))
        hold("Unsupported catalogue metadata.");
      db.run("UPDATE document SET kind=?,metadata_json=? WHERE id=?", [
        row.kind,
        JSON.stringify({ ...metadata, ...JSON.parse(row.metadata_json) }),
        prior.id,
      ]);
      return prior.id;
    }
  }
  if (table === "paper_entry") {
    const duplicate = rows(
      db,
      "SELECT 1 FROM paper_entry pe JOIN syllabus_edition se ON se.id=pe.edition_id " +
        "WHERE se.syllabus_id=(SELECT syllabus_id FROM syllabus_edition WHERE id=?) " +
        "AND pe.exam_year=? AND pe.series_code=? AND pe.component_code=? AND pe.variant_code=?",
      [
        row.edition_id,
        row.exam_year,
        row.series_code,
        row.component_code,
        row.variant_code,
      ],
    );
    if (duplicate.length)
      hold(
        "Existing paper identity: all revision replacements are held for review.",
      );
  }
  const keys = lookups[table];
  if (keys) {
    const where = keys.map((key) => key + "=?").join(" AND ");
    const existing = rows(
      db,
      "SELECT id FROM " + table + " WHERE " + where,
      keys.map((key) => row[key]),
    )[0];
    if (existing) return existing.id;
  }
  return insert(db, table, row);
}

async function appendSnapshot(db, result, hash, size, filename, target) {
  const records = result.records;
  if (
    result.api_version !== 1 ||
    !["succeeded", "needs_review"].includes(result.status) ||
    result.provenance?.engine !== "whiskers-js" ||
    !records?.question?.length
  ) {
    throw new Error(
      result.errors?.[0]?.message ??
        "Expected a fresh JS question-paper snapshot.",
    );
  }
  for (const [table, entries] of Object.entries(records)) {
    if (entries.length && !order.includes(table))
      hold("Unsupported populated table: " + table);
  }
  if (
    records.document.length !== 1 ||
    records.paper_entry.length !== 1 ||
    records.extraction_run.length !== 1 ||
    records.question_revision.some(
      (row) =>
        row.review_state !== "draft" ||
        row.revision_number !== 1 ||
        row.derivation_run_id != null,
    )
  ) {
    hold("Only new, standalone draft question papers can be appended.");
  }
  const original = records.local_file.filter(
    (row) => row.media_type === "application/pdf",
  );
  if (
    original.length !== 1 ||
    original[0].sha256 !== hash ||
    result.source_sha256 !== hash ||
    original[0].byte_count !== size ||
    records.document[0].file_id !== original[0].id ||
    records.document[0].kind !== "question_paper" ||
    records.document[0].original_filename !== filename
  ) {
    throw new Error("Original PDF does not match the extraction.");
  }
  const metadata = JSON.parse(records.document[0].metadata_json);
  if (original[0].relative_path !== sourcePath(metadata))
    throw new Error("Source path does not match its identity.");
  const assets = new Map(result.assets.map((asset) => [asset.path, asset]));
  const ids = target ? reconcile(db, target, records) : new Map(),
    paths = Object.create(null);
  const prior = new Map(target?.questions.map(q => [q.id, q]));
  const reusedRegions = new Set(target && [
    ...records.document_cover_code.map(c => c.source_region_id),
    ...records.resource_source.map(link => link.region_id),
  ]);
  for (const table of order) {
    if (ids.has(table) || !records[table]?.length) continue;
    const references = new Map(
      rows(db, 'PRAGMA foreign_key_list("' + table + '")')
        .filter((key) => key.to === "id")
        .map((key) => [key.from, key.table]),
    );
    if (table === "source_region") references.set("document_id", "document");
    const mapped = new Map();
    ids.set(table, mapped);
    for (const originalRow of records[table]) {
      const { id, ...row } = originalRow;
      if (table === "source_region" && reusedRegions.has(id)) continue;
      if (id != null && mapped.has(id))
        throw new Error("Duplicate snapshot ID in " + table);
      if (table === "question" && row.active_revision_id != null)
        hold("Active revision changes are unsupported.");
      if (table === "extraction_run" || table === "question_revision") {
        const field = table === "extraction_run" ? "started_at" : "created_at";
        row[field] = result.record_times[table][id] ?? "unknown";
      }
      for (const [column, target] of references) {
        if (row[column] == null) continue;
        const resolved = ids.get(target)?.get(row[column]);
        if (resolved == null)
          throw new Error("Unmapped reference: " + table + "." + column);
        row[column] = resolved;
      }
      if (target && table === "question_revision")
        row.revision_number = prior.get(row.question_id).revision_number + 1;
      let newId;
      if (table === "local_file") {
        const asset = assets.get(row.relative_path);
        const file = registerFile(db, row);
        newId = file.id;
        paths[row.sha256] = file.relative_path;
        if (row.media_type !== "application/pdf") {
          if (!asset || asset.media_type !== row.media_type)
            throw new Error("Missing extraction asset.");
          const bytes = Uint8Array.from(atob(asset.base64), (c) =>
            c.charCodeAt(0),
          );
          if (
            bytes.length !== row.byte_count ||
            (await digest(bytes)) !== row.sha256
          )
            throw new Error("Invalid asset content.");
          db.run(
            "INSERT OR IGNORE INTO file_content(file_id,content) VALUES (?,?)",
            [newId, bytes],
          );
          if (
            !rows(
              db,
              "SELECT 1 FROM file_content WHERE file_id=? AND content=?",
              [newId, bytes],
            ).length
          ) {
            throw new Error("Stored asset conflicts with extraction.");
          }
        }
      } else newId = appendRow(db, table, row);
      if (id != null) mapped.set(id, newId);
    }
  }
  const documentId = ids.get("document").get(records.document[0].id);
  if (target) return { documentId, paths, runId: ids.get("extraction_run").get(records.extraction_run[0].id) };
  // This entry point receives a basename, not an intake path or ZIP member.
  db.run(
    "INSERT OR IGNORE INTO document_occurrence " +
      "(document_id,original_filename,source_path,member_path,identification_json) VALUES (?,?,?, '',?)",
    [
      documentId,
      filename,
      "",
      JSON.stringify({
        kind: "question_paper",
        sha256: hash,
        metadata,
        validation: { state: "verified", issues: [] },
        identification_engine: "whiskers-js",
        identification_components: {
          metadata: result.provenance.components.metadata,
        },
      }),
    ],
  );
  db.run("INSERT OR IGNORE INTO document_identity VALUES (?,?,?,?,?,?,?)", [
    documentId,
    "Cambridge",
    metadata.syllabus[0],
    2000 + Number(metadata.year),
    metadata.session,
    metadata.paper,
    metadata.timezone ?? "",
  ]);
  return { documentId, paths };
}

// Initial appends create new questions. Review candidates must instead
// reference exactly the prior questions and leave their old revisions visible.
function validateAppend(db, documentId, snapshot, provider, target, runId) {
  const runs = rows(db, "SELECT * FROM extraction_run WHERE document_id=?" + (target ? " AND id=?" : ""),
    target ? [documentId, runId] : [documentId]);
  if (runs.length !== 1) hold("Expected a single new extraction run.");
  const run = runs[0];
  const pipeline = verifiedPipeline(run, provider);
  if (!pipeline || run.state !== snapshot.status || run.profile_key !== snapshot.profile) {
    hold("Appended extraction provenance is missing or inconsistent.");
  }
  const revisions = rows(db,
    "SELECT q.id,q.origin,q.active_revision_id,r.id AS revision,r.review_state,r.revision_number,r.derivation_run_id " +
    "FROM paper_document pd JOIN question q ON q.paper_id=pd.paper_id " +
    "JOIN question_revision r ON r.question_id=q.id AND r.extraction_run_id=? WHERE pd.document_id=?",
    [run.id, documentId]);
  const count = snapshot.records.question.length;
  const prior = new Map(target?.questions.map(q => [q.id, q]));
  if (revisions.length !== count || new Set(revisions.map(row => row.id)).size !== count ||
      revisions.some(row => row.origin !== "paper" ||
        row.active_revision_id !== (target ? prior.get(row.id)?.previous : null) ||
        row.review_state !== "draft" || row.revision_number !== (target ? prior.get(row.id)?.revision_number + 1 : 1) ||
        row.derivation_run_id !== null)) {
    hold("Expected new draft revisions only; existing content must not be replaced.");
  }
  const proof = { runId: run.id, provider, pipeline, profile: run.profile_key, questionCount: count };
  if (target) proof.revisions = revisions.map(row => ({
    questionId: row.id, previousRevisionId: row.active_revision_id, candidateRevisionId: row.revision,
  }));
  return proof;
}

export function preparePrivateAppend(image, data, filename, adapters, options = {}) {
  return prepareCandidate(image, data, filename, adapters, options, false);
}

export function preparePrivateRevision(image, data, filename, adapters, options = {}) {
  return prepareCandidate(image, data, filename, adapters, options, true);
}

// Internal PDF-in/image-out boundary only: no caller-supplied candidates,
// browser dispatch, filesystem writes or publication permission.
export async function preparePrivateRevisionActivation(image, data, filename, adapters, options = {}) {
  const baseline = new Uint8Array(image);
  const candidate = await preparePrivateRevision(baseline, data, filename, adapters, options);
  const proof = candidate.verification;
  const source = {
    id: candidate.documentId, name: filename, sha256: proof.sourceSha256,
    path: proof.sourcePath, size: proof.sourceSize,
  };
  const target = checkRevisionActivation(adapters.SQL, baseline, candidate, source);
  const db = new adapters.SQL.Database(candidate.image);
  let activated;
  try {
    db.run("PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF; BEGIN IMMEDIATE");
    for (const link of proof.revisions) {
      db.run(`UPDATE question SET active_revision_id=? WHERE id=? AND active_revision_id=?
        AND EXISTS (SELECT 1 FROM question_revision r JOIN extraction_run er ON er.id=r.extraction_run_id
          WHERE r.id=? AND r.question_id=question.id AND r.review_state='draft'
            AND er.id=? AND er.state='succeeded')`,
      [link.candidateRevisionId, link.questionId, link.previousRevisionId, link.candidateRevisionId, proof.runId]);
      if (db.getRowsModified() !== 1) throw new Error("Revision activation compare-and-set failed.");
    }
    const active = rows(db, "SELECT id,active_revision_id FROM question WHERE paper_id=?", [target.paperId]);
    const expected = new Map(proof.revisions.map(link => [link.questionId, link.candidateRevisionId]));
    if (active.length !== expected.size || active.some(q => q.active_revision_id !== expected.get(q.id)))
      throw new Error("Revision activation pointer validation failed.");
    validate(db);
    db.run("COMMIT");
    activated = db.export();
  } finally {
    // Any failed update/check discards the entire private transaction.
    db.close();
  }
  const result = {
    ...candidate, image: activated, status: "private_revision_activated",
    verification: { ...proof, candidateSha256: await digest(activated) },
    publication: { eligible: false, state: "not_attempted", reason: "Private activation only; not saved." },
  };
  checkActivatedRevision(adapters.SQL, baseline, result, source);
  return result;
}

async function prepareCandidate(
  image,
  data,
  filename,
  adapters,
  options,
  revision,
) {
  if (
    !(image instanceof Uint8Array) ||
    !image.length ||
    !(data instanceof Uint8Array)
  ) {
    throw new Error("Existing bank bytes and a standalone PDF are required.");
  }
  if (
    Object.keys(options).some(
      (key) => !["router_path", "edition"].includes(key),
    )
  ) {
    hold(
      "Only router_path and edition are supported for private question-paper candidates.",
    );
  }
  const { SQL, schema } = adapters;
  checkBasename(filename);
  const size = data.byteLength;
  const baseline = new Uint8Array(image);
  const [hash, baselineSha256] = await Promise.all([digest(data), digest(baseline)]);
  const db = new SQL.Database(baseline);
  try {
    db.run("PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF");
    requireSchema(db, SQL, schema);
    validate(db);
    const existingSource = rows(db, "SELECT relative_path FROM local_file WHERE sha256=?", [hash])[0];
    const target = revision ? revisionTarget(db, hash, filename) : null;
    if (!revision &&
      rows(
        db,
        "SELECT 1 FROM document d JOIN local_file f ON f.id=d.file_id " +
          "JOIN extraction_run er ON er.document_id=d.id WHERE f.sha256=? LIMIT 1",
        [hash],
      ).length
    ) {
      hold(
        "Original already extracted. Replacements, including protected revisions, are held for review.",
      );
    }
    const snapshot = await extractDocument(data, filename, adapters, options);
    db.run("BEGIN IMMEDIATE");
    const appended = await appendSnapshot(db, snapshot, hash, size, filename, target);
    const run = validateAppend(db, appended.documentId, snapshot, adapters.provider, target, appended.runId);
    validate(db);
    db.run("COMMIT");
    const candidate = db.export();
    return {
      ...appended,
      image: candidate,
      verification: {
        ...run,
        baselineSha256,
        candidateSha256: await digest(candidate),
        sourceSha256: hash,
        sourcePath: appended.paths[hash],
        existingSource: Boolean(existingSource),
        sourceSize: size,
      },
      status: revision ? "revision_candidate" : "candidate",
      extractionStatus: snapshot.status,
      publication: {
        eligible: false,
        state: "not_attempted",
        reason: revision ? "Private revision for review only. Previous revisions remain active." : "Private append candidate only.",
      },
    };
  } finally {
    // Closing an uncommitted private connection rolls back every partial row.
    db.close();
  }
}
