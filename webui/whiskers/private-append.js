// Private, standalone question-paper subset of importers/library.py.
// No filesystem handles or caller-supplied record sets enter this boundary.
import { assess, glyphAssignments, mix } from "./maintenance.js";
import { questionChange, recordQuestionChange, sameChange } from "./change-metrics.js";
import { outputFingerprint } from "./fingerprint.js";
import { fingerprintOf, hasSame, keepFingerprint, noteSame, sameNote } from "./reading-same.js";
import { rows, insert, nameSyllabus, repairBarcodeNames } from "./records.js";
import { checkBasename, digest, isSourcePath } from "./catalogue.js";
import { extractDocument } from "./extract.js";
import { verifiedPipeline } from "./versions.js";
import { carryChecks, checkRevision, followQuestions, pruneRevisions, reconcile, revisionBaseline, revisionTarget, shownReading } from "./reconciliation.js";
import { carryDecisions } from "./opinion-decisions.js";
import { joinWaitingSchemes, linkSchemeEntries } from "./scheme-links.js";
import { SEARCH_SCHEMA } from "../question-search-schema.js";

// Content-addressed, so a path always names the same bytes.
const FIGURE_PATH = /^assets\/figures\/[0-9a-f]{64}\.svg$/;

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
  "native_object",
  "native_object_source",
  "native_link",
  "content_intent",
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

// Inserts and updates run with foreign-key enforcement on, so SQLite rejects a
// bad reference as it is written; pruneRevisions, the one step that deletes with
// enforcement off, checks the references to what it deleted. A whole-library
// foreign_key_check or integrity_check here would reread the entire file on
// every save.
function validate(db) {
  if (rows(db, "PRAGMA foreign_keys")[0]?.foreign_keys !== 1)
    throw new Error("Foreign-key enforcement was off while the library changed.");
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

// Only tables that hold none of an older bank's data: they are created empty.
const ADDED_TABLES = ["human_correction", "glyph_assignment", "native_object", "native_object_source", "native_link", "content_intent",
  "document_import_batch", "document_import_source", "syllabus_node_projection", "library_listing", "listing_piece", "listing_save", "question_flag", "question_check", "question_performance",
  "syllabus_edition_span", "syllabus_content_set", "syllabus_track", "syllabus_track_content_set", "syllabus_node_content_set",
  "syllabus_node_detail", "syllabus_component", "syllabus_route", "syllabus_route_component", "syllabus_weighting",
  "syllabus_weighting_objective", "syllabus_other", "syllabus_relation", "syllabus_lineage",
  "reading_group", "document_work", "library_count", "document_place", "reading_same"];
export function addMissingTables(db, reference) {
  migrateBankSchema(db, reference);
  for (const name of ADDED_TABLES) {
    if (rows(db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?", [name]).length) continue;
    const sql = rows(reference, "SELECT sql FROM sqlite_schema WHERE type='table' AND name=?", [name])[0]?.sql;
    if (!sql) continue;
    db.run(sql);
    for (const index of rows(reference, "SELECT sql FROM sqlite_schema WHERE type IN ('index','trigger') AND tbl_name=? AND sql IS NOT NULL", [name]))
      db.run(index.sql);
  }
  addLanguageColumns(db, reference);
  reviseSyllabusTables(db, reference);
  repairIbIdentities(db);
}
const definition = (database, name) =>
  rows(database, "SELECT sql FROM sqlite_schema WHERE type='table' AND name=?", [name])[0]?.sql.replaceAll("\r\n", "\n");
const bankVersion = (db) => rows(db, "PRAGMA user_version")[0].user_version;

export function migrateBankSchema(db, reference) {
  const version = bankVersion(db);
  const target = bankVersion(reference);
  if (version > target || target > 1) hold("Unsupported question-bank schema version. Update Peep first.");
  if (version === target) return;

  // Version 1 makes the former lazy maintenance table part of the bank.
  // Existing job rows stay in place; never label an unexpected definition v1.
  const current = definition(db, "whiskers_job");
  const wanted = definition(reference, "whiskers_job");
  if (!wanted || (current && current !== wanted))
    hold("Unsupported maintenance job table. No schema migration was performed.");
  if (!current) db.run(wanted);
  db.run("PRAGMA user_version = 1");
}

// Appends before IB identification recorded every paper's document identity as
// Cambridge, filing IB papers under a Cambridge key. Such a row is corrected when
// its document belongs to an IB paper entered under the same syllabus code.
function repairIbIdentities(db) {
  const misfiled = `awarding_body='Cambridge' AND EXISTS (SELECT 1 FROM paper_document pd
    JOIN paper_entry pe ON pe.paper_id=pd.paper_id JOIN syllabus_edition se ON se.id=pe.edition_id
    JOIN syllabus s ON s.id=se.syllabus_id
    WHERE pd.document_id=document_identity.document_id AND s.awarding_body='IB' AND s.code=document_identity.syllabus_code)`;
  db.run(`UPDATE OR IGNORE document_identity SET awarding_body='IB' WHERE ${misfiled}`);
  // A row the IB identity already covers is a duplicate.
  db.run(`DELETE FROM document_identity WHERE ${misfiled}`);
}
// Banks made before translated papers lack the language column (in both primary
// keys) of these tables. SQLite cannot change a primary key in place, so each is
// rebuilt once: its rows are kept in a temporary table, the table is recreated
// from the canonical definition and every row returns as the original ('').
// Nothing references either table. Runs on the in-memory copy that is
// published atomically, so a failure changes nothing.
const LANGUAGE_TABLES = ["document_identity", "paper_entry"];
function addLanguageColumns(db, reference) {
  const rebuilt = [];
  for (const name of LANGUAGE_TABLES) {
    const current = definition(db, name), wanted = definition(reference, name);
    if (!current || !wanted || current === wanted) continue;
    // Only the exact legacy definition is rebuilt; anything else stays unsupported.
    const legacy = wanted.replace(",\n    language TEXT NOT NULL DEFAULT ''", "").replace(", language)", ")");
    if (current !== legacy) continue;
    const columns = rows(db, `PRAGMA table_info("${name}")`).map((column) => `"${column.name}"`).join(",");
    const count = rows(db, `SELECT count(*) AS n FROM "${name}"`)[0].n;
    db.run(`DROP TABLE IF EXISTS temp."legacy_${name}"`);
    db.run(`CREATE TEMP TABLE "legacy_${name}" AS SELECT ${columns} FROM main."${name}"`);
    db.run(`DROP TABLE main."${name}"`);
    db.run(wanted);
    db.run(`INSERT INTO main."${name}" (${columns}) SELECT ${columns} FROM temp."legacy_${name}"`);
    db.run(`DROP TABLE temp."legacy_${name}"`);
    if (rows(db, `SELECT count(*) AS n FROM main."${name}" WHERE language=''`)[0].n !== count)
      hold("Could not upgrade the bank schema for translated papers.");
    rebuilt.push(name);
  }
  if (!rebuilt.length) return;
  // Indexes dropped with the old tables are recreated from the canonical schema.
  for (const name of rebuilt)
    for (const index of rows(reference, "SELECT sql FROM sqlite_schema WHERE type='index' AND tbl_name=? AND sql IS NOT NULL", [name]))
      db.run(index.sql);
  if (rebuilt.some((name) => rows(db, `PRAGMA foreign_key_check("${name}")`).length) ||
      rows(db, "PRAGMA integrity_check")[0]?.integrity_check !== "ok")
    hold("Could not upgrade the bank schema for translated papers.");
}
// Tables changed when a syllabus's points took addresses, each as the pieces of
// its definition: now, before. All but the tags only allow more, or gain
// columns at the end, so their stored definition is rewritten and their rows
// stay as they are; nothing here reads through the library.
const RELATIONS = ["'primary', 'supporting', 'alternative', 'combination'", "'primary', 'supporting'"];
const REVISED = {
  derivation_run: [["('human', 'ai', 'rule')", "('human', 'ai')"]],
  syllabus_node: [["(kind <> '')", `(kind IN (
        'discipline', 'topic', 'outcome', 'assessment_objective', 'skill'
    ))`]],
  syllabus_edition_span: [[`,
    publication_version TEXT,
    batch_id INTEGER REFERENCES document_import_batch(id)`, ""]],
  syllabus_weighting: [[`
    route_id INTEGER REFERENCES syllabus_route(id),`, ""]],
  part_syllabus_tag: [
    RELATIONS,
    [`question_id INTEGER NOT NULL REFERENCES question(id),
    part_path TEXT NOT NULL DEFAULT '',`, "part_id INTEGER NOT NULL REFERENCES question_part(id),"],
    ["'ai', 'rule', 'crosswalk'", "'ai', 'crosswalk'"],
    [`
    read_sha256 TEXT CHECK (length(read_sha256) = 64 AND read_sha256 NOT GLOB '*[^0-9a-f]*'),`, ""],
    ["origin NOT IN ('ai', 'rule')", "origin <> 'ai'"],
  ],
};
// Tags that already name the question and gained relations since: more is
// allowed, so the definition alone is rewritten.
const WIDENED = { part_syllabus_tag: [RELATIONS] };
function reviseSyllabusTables(db, reference) {
  // Only the exact earlier definition is changed; anything else stays unsupported.
  const earlier = (revisions) => Object.entries(revisions).filter(([name, pieces]) => {
    const current = definition(db, name), wanted = definition(reference, name);
    return current && wanted && current !== wanted && current === pieces.reduce((sql, [now, before]) => sql.replace(now, before), wanted);
  }).map(([name]) => name);
  const widened = earlier(WIDENED), due = [...earlier(REVISED), ...widened];
  if (!due.length) return;
  const kept = due.filter((name) => name !== "part_syllabus_tag" || widened.includes(name));
  if (kept.length) redefine(db, reference, kept);
  if (kept.length < due.length) moveTags(db, reference);
  for (const name of due) {
    const indexes = (database) => rows(database, "SELECT name, sql FROM sqlite_schema WHERE type='index' AND tbl_name=? AND sql IS NOT NULL", [name]);
    for (const index of indexes(db)) db.run(`DROP INDEX "${index.name}"`);
    for (const index of indexes(reference)) db.run(index.sql);
    if (rows(db, `PRAGMA integrity_check("${name}")`)[0]?.integrity_check !== "ok") hold("Could not upgrade the bank schema for syllabuses.");
  }
}
// A tag was on a part of one revision; it is now on the question and the part's
// path. Several for one part and point leave one standing: the approved, else the newest.
function moveTags(db, reference) {
  const count = (table) => rows(db, `SELECT count(*) AS n FROM ${table}`)[0].n;
  const same = "id, node_id, relation, origin, derivation_run_id, crosswalk_id, rationale, reviewed_by, confidence";
  db.run("DROP TABLE IF EXISTS temp.legacy_tag");
  db.run("CREATE TEMP TABLE legacy_tag AS SELECT * FROM main.part_syllabus_tag");
  db.run("DROP TABLE main.part_syllabus_tag");
  db.run(definition(reference, "part_syllabus_tag"));
  db.run(`INSERT INTO main.part_syllabus_tag (question_id, part_path, review_state, ${same})
    SELECT question_id, part_path, CASE WHEN row_number() OVER (PARTITION BY question_id, part_path, node_id
      ORDER BY review_state='superseded', review_state<>'approved', id DESC)=1 THEN review_state ELSE 'superseded' END, ${same}
    FROM (SELECT t.*, r.question_id, p.part_path FROM temp.legacy_tag t JOIN question_part p ON p.id=t.part_id JOIN question_revision r ON r.id=p.revision_id)`);
  if (count("main.part_syllabus_tag") !== count("temp.legacy_tag")) hold("Could not upgrade the bank schema for syllabus tags.");
  db.run("DROP TABLE temp.legacy_tag");
}
// Give tables the canonical definition without touching their rows, which must
// already satisfy it.
function redefine(db, reference, names) {
  const version = rows(db, "PRAGMA schema_version")[0].schema_version;
  db.run("PRAGMA writable_schema=ON");
  try {
    for (const name of names) db.run("UPDATE sqlite_schema SET sql=? WHERE type='table' AND name=?", [definition(reference, name), name]);
    db.run(`PRAGMA schema_version=${version + 1}`);
  } finally {
    db.run("PRAGMA writable_schema=OFF");
  }
}
// Banks made before figure captions existed differ only in figure_component's
// CHECK constraints, which the new definition loosens. SQLite allows such a
// change by rewriting the stored definition; existing rows stay valid. Runs on
// the in-memory copy that is published atomically, so a failure changes nothing.
const CAPTIONLESS = [
  ["('vector', 'raster', 'label')", "('vector', 'raster', 'label', 'caption')"],
  ["(kind = 'label' AND label_block_id", "(kind IN ('label', 'caption') AND label_block_id"],
];
// Indexes follow the canonical schema: missing ones are built, retired ones
// dropped. Indexes hold no data of their own, so either is always safe.
export function syncIndexes(db, reference) {
  const indexes = (database) => new Map(rows(database,
    "SELECT name,sql FROM sqlite_schema WHERE type='index' AND sql IS NOT NULL").map(({ name, sql }) => [name, sql]));
  const wantedIndexes = indexes(reference), presentIndexes = indexes(db);
  for (const name of presentIndexes.keys()) if (!wantedIndexes.has(name)) db.run(`DROP INDEX "${name}"`);
  for (const [name, sql] of wantedIndexes) if (!presentIndexes.has(name)) db.run(sql);
}
function upgradeSchema(db, reference) {
  // Tables added to the canonical schema since the bank was made start empty.
  addMissingTables(db, reference);
  syncIndexes(db, reference);
  const current = definition(db, "figure_component"), wanted = definition(reference, "figure_component");
  if (!current || !wanted || current === wanted) return;
  if (CAPTIONLESS.reduce((sql, [from, to]) => sql.replace(from, to), current) !== wanted) return;
  redefine(db, reference, ["figure_component"]);
  if (rows(db, "PRAGMA integrity_check")[0]?.integrity_check !== "ok") hold("Could not upgrade the bank schema for figure captions.");
}

// The check is the same for every paper of an import, and its repairs read
// through the library. Once it has passed and changed nothing, it is skipped
// for as long as the same library (known by its first file) holds the same
// definitions. A check that changed something runs again until its save lands.
let passed;
const checkedState = (db, schema) => JSON.stringify([schema, bankVersion(db), definitions(db),
  rows(db, "SELECT sha256 FROM local_file ORDER BY id LIMIT 1")[0]?.sha256 ?? null]);
const totalChanges = (db) => rows(db, "SELECT total_changes() AS n")[0].n;

function requireSchema(db, SQL, schema) {
  const before = checkedState(db, schema);
  if (before === passed) return;
  const changes = totalChanges(db);
  const reference = new SQL.Database();
  try {
    reference.run(schema);
    upgradeSchema(db, reference);
    // Do not install the optional search index on import. Compare its
    // actual definitions to the same SQLite build's own, not a name prefix.
    if (definition(db, "question_search")) reference.run(SEARCH_SCHEMA);
    if (
      JSON.stringify(definitions(reference)) !== JSON.stringify(definitions(db))
    ) {
      hold("Unsupported or legacy bank schema. No migration was performed.");
    }
    passed = totalChanges(db) === changes && checkedState(db, schema) === before ? before : undefined;
  } finally {
    reference.close();
  }
}

// The same upkeep for a host that records a source without extracting it
// (library-worker.js catalogueSource), skipped the same way: once it changed
// nothing, not again while the library and both sets of definitions stay the same.
let upkept;
export function upkeepSchema(db, reference, indexes = false) {
  const state = JSON.stringify([indexes, bankVersion(reference), bankVersion(db), definitions(reference), definitions(db),
    rows(db, "SELECT sha256 FROM local_file ORDER BY id LIMIT 1")[0]?.sha256 ?? null]);
  if (state === upkept) return;
  const changes = totalChanges(db);
  addMissingTables(db, reference);
  if (indexes) syncIndexes(db, reference);
  upkept = totalChanges(db) === changes ? state : undefined;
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
        "AND pe.exam_year=? AND pe.series_code=? AND pe.component_code=? AND pe.variant_code=? AND pe.language=?",
      [
        row.edition_id,
        row.exam_year,
        row.series_code,
        row.component_code,
        row.variant_code,
        row.language ?? "",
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
    if (existing) {
      if (table === "syllabus") nameSyllabus(db, existing.id, row);
      return existing.id;
    }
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
  // One entry per syllabus: a cover shared by two syllabi (0580/0581) enters
  // its one paper under each printed code.
  const entryCodes = records.paper_entry.map((entry) => {
    const edition = records.syllabus_edition.find((row) => row.id === entry.edition_id);
    return records.syllabus.find((row) => row.id === edition?.syllabus_id)?.code;
  });
  const printedCodes = JSON.parse(records.document[0]?.metadata_json ?? "{}")?.syllabus ?? [];
  if (
    records.document.length !== 1 ||
    !records.paper_entry.length ||
    (records.paper_entry.length > 1 &&
      (records.paper.length !== 1 ||
        JSON.stringify(entryCodes) !== JSON.stringify(printedCodes) ||
        new Set(entryCodes).size !== entryCodes.length)) ||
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
  if (!isSourcePath(original[0].relative_path, metadata))
    throw new Error("Source path does not match its identity.");
  const assets = new Map(result.assets.map((asset) => [asset.path, asset]));
  repairBarcodeNames(db);
  const ids = target ? reconcile(db, target, records) : new Map(),
    paths = Object.create(null),
    figures = [];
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
          // Figure bytes live in the database, so the database alone carries
          // every question; originals can be located again later. Figures a
          // library saved as repository files stay readable and are moved in
          // here when an extraction uses them again.
          const stored = rows(db, "SELECT content=? AS same FROM file_content WHERE file_id=?", [bytes, newId])[0];
          if (stored && !stored.same) throw new Error("Stored asset conflicts with extraction.");
          if (!stored) {
            if (!FIGURE_PATH.test(file.relative_path)) throw new Error("Unexpected figure path.");
            db.run("INSERT INTO file_content(file_id,content) VALUES (?,?)", [newId, bytes]);
          }
        }
      } else newId = appendRow(db, table, row);
      if (id != null) mapped.set(id, newId);
    }
  }
  const documentId = ids.get("document").get(records.document[0].id);
  if (target) return { documentId, paths, figures, runId: ids.get("extraction_run").get(records.extraction_run[0].id) };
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
  for (const code of records.paper_entry.length > 1 ? metadata.syllabus : [metadata.syllabus[0]])
    db.run("INSERT OR IGNORE INTO document_identity " +
      "(document_id,awarding_body,syllabus_code,exam_year,series_code,component,variant,language) VALUES (?,?,?,?,?,?,?,?)", [
      documentId,
      records.syllabus[0].awarding_body,
      code,
      2000 + Number(metadata.year),
      metadata.session,
      metadata.paper,
      records.paper_entry[0].variant_code,
      metadata.language ?? "",
    ]);
  joinWaitingSchemes(db, documentId, ids.get("paper").get(records.paper[0].id));
  return { documentId, paths, figures };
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
        row.active_revision_id !== (target ? prior.get(row.id)?.active_revision_id ?? prior.get(row.id)?.previous : null) ||
        row.review_state !== "draft" || row.revision_number !== (target ? prior.get(row.id)?.revision_number + 1 : 1) ||
        row.derivation_run_id !== null)) {
    hold("Expected new draft revisions only; existing content must not be replaced.");
  }
  const proof = { runId: run.id, provider, pipeline, profile: run.profile_key, questionCount: count };
  if (target) proof.revisions = revisions.map(row => ({
    questionId: row.id, previousRevisionId: prior.get(row.id).previous, candidateRevisionId: row.revision,
    activeRevisionId: row.active_revision_id, keepActive: prior.get(row.id).keepActive,
  }));
  if (target?.removed) proof.removedQuestions = target.removed;
  return proof;
}

export function preparePrivateAppend(image, data, filename, adapters, options = {}) {
  return prepareCandidate(image, data, filename, adapters, options, false);
}

export function extractWithGlyphs(data, filename, adapters, options, glyphs) {
  return extractDocument(data, filename, {
    ...adapters,
    createDocument: (pdf) => adapters.createDocument(pdf, { glyphAssignments: glyphs }),
    // Publication uses the relational records, not the duplicate display tree.
    displayTree: false,
  }, options);
}

// Extract ahead without opening the library. Only this closure can supply the
// snapshot to prepareCandidate; no caller-provided records cross the boundary.
export async function preExtractAppend(data, filename, adapters, options, glyphs, revision = false) {
  const snapshot = await extractWithGlyphs(data, filename, adapters, options, glyphs);
  const hash = snapshot.source_sha256 ?? await digest(data);
  const inputs = JSON.stringify([filename, options, glyphs]);
  return (image, pdf, name, currentAdapters, settings, reviewed, check = false) =>
    prepareCandidate(image, pdf, name, currentAdapters, settings, revision, revision ? { reviewed: false, check } : null,
      { snapshot, hash, inputs });
}

export function preparePrivateRevision(image, data, filename, adapters, options = {}) {
  return prepareCandidate(image, data, filename, adapters, options, true);
}

// Internal PDF-in/image-out boundary only: no caller-supplied candidates,
// browser dispatch, filesystem writes or publication permission.
// reviewed: an explicit user request may also activate a needs_review result.
// "approved": one of many held updates a person approved together.
export function preparePrivateRevisionActivation(image, data, filename, adapters, options = {}, reviewed = false) {
  return prepareCandidate(image, data, filename, adapters, options, true, { reviewed });
}

// Make the checked replacement active in the same open private image.
function activateRevision(db, proof, target, reviewed) {
  const removedFigures = pruneRevisions(db, proof);
  db.run("PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF; BEGIN IMMEDIATE");
  for (const link of proof.revisions) {
    // An active LLM, human or approved revision stays active (D1).
    if (link.keepActive) continue;
    db.run(`UPDATE question SET active_revision_id=? WHERE id=? AND active_revision_id IS ?
      AND EXISTS (SELECT 1 FROM question_revision r JOIN extraction_run er ON er.id=r.extraction_run_id
        WHERE r.id=? AND r.question_id=question.id AND r.review_state='draft'
          AND er.id=? AND (er.state='succeeded' OR (? AND er.state='needs_review')))`,
    [link.candidateRevisionId, link.questionId, link.previousRevisionId, link.candidateRevisionId, proof.runId, reviewed ? 1 : 0]);
    if (db.getRowsModified() !== 1) throw new Error("Revision activation compare-and-set failed.");
  }
  if (reviewed)
    db.run("UPDATE extraction_run SET configuration_json=json_set(configuration_json,'$.manual_replacement',json(?)) WHERE id=?",
      [JSON.stringify({ action: reviewed === "approved" ? "approve_held_update" : "replace_saved_extraction" }), proof.runId]);
  const active = rows(db, "SELECT id,active_revision_id FROM question WHERE paper_id=?", [target.paperId]);
  const expected = new Map(proof.revisions.map(link =>
    [link.questionId, link.keepActive ? link.activeRevisionId : link.candidateRevisionId]));
  if (active.length !== expected.size || active.some(q => q.active_revision_id !== expected.get(q.id)))
    throw new Error("Revision activation pointer validation failed.");
  // What a person decided about its maths, and a check that a question looks
  // right, follow an unchanged reading.
  carryDecisions(db, proof, shownReading);
  carryChecks(db, proof);
  // Answers from the paper's mark scheme follow the new reading by label.
  linkSchemeEntries(db, target.paperId);
  validate(db);
  db.run("COMMIT");
  return removedFigures;
}

// What a paper holds beside its questions that a reading may change.
const aroundOf = (db, { documentId, paperId }) => JSON.stringify([
  rows(db, "SELECT metadata_json FROM document WHERE id=?", [documentId]),
  rows(db, "SELECT kind,title,plain_text FROM paper_resource WHERE paper_id=? ORDER BY id", [paperId]),
  rows(db, "SELECT count(*) AS n FROM question WHERE paper_id=?", [paperId])]);
const runOutput = (db, id) => {
  const [run] = rows(db, "SELECT state,profile_key,importer_name,diagnostics_json,json_extract(configuration_json,'$.resolved_path') AS route FROM extraction_run WHERE id=?", [id]);
  // Second readings are added to a run's diagnostics after it is saved.
  return JSON.stringify({ ...run, diagnostics_json: JSON.parse(run.diagnostics_json || "[]").filter((entry) => !entry?.second_opinion) });
};
const sameRun = (db, a, b) => runOutput(db, a) === runOutput(db, b);
// The run a new reading may turn out to repeat: the paper's latest, Peep's own,
// succeeded and not reverted, and the newest machine draft of every question.
function sameBase(db, target) {
  const [latest] = rows(db, "SELECT id,state,configuration_json FROM extraction_run WHERE document_id=? ORDER BY id DESC LIMIT 1", [target.documentId]);
  const config = JSON.parse(latest?.configuration_json || "{}"), drafts = target.questions.map((q) => q.previous);
  if (!latest || latest.state !== "succeeded" || config.engine !== "whiskers-js" || config.manual_revert != null ||
      !drafts.length || drafts.some((id) => id == null) ||
      rows(db, "SELECT 1 FROM question_revision WHERE id IN (SELECT value FROM json_each(?)) AND extraction_run_id IS NOT ? LIMIT 1", [JSON.stringify(drafts), latest.id]).length) return null;
  return { run: latest.id, around: aroundOf(db, target) };
}

async function prepareCandidate(
  image,
  data,
  filename,
  adapters,
  options,
  revision,
  activation = null,
  prepared = null,
) {
  if (
    !(image instanceof Uint8Array ? image.length : image?.read) ||
    !(data instanceof Uint8Array)
  ) {
    throw new Error("An existing library and a standalone PDF are required.");
  }
  if (
    Object.keys(options).some(
      (key) => !["router_path", "edition", "component"].includes(key),
    )
  ) {
    hold(
      "Only router_path, edition and component are supported for private question-paper candidates.",
    );
  }
  const { SQL, schema } = adapters;
  checkBasename(filename);
  const size = data.byteLength;
  const hash = await digest(data);
  const db = new SQL.Database(image);
  // Timing for each re-extraction step, shown in the browser console.
  let last = performance.now();
  const steps = [];
  const mark = (step) => {
    const now = performance.now();
    steps.push(`${step} ${((now - last) / 1000).toFixed(1)} s`);
    adapters.onStep?.(step, now - last);
    last = now;
  };
  try {
    db.run("PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF");
    // The host's stored list of the library, told at the end what this save
    // changed; taken before the first write, while the list can still be checked.
    const listing = adapters.listing?.(db);
    requireSchema(db, SQL, schema);
    mark("schema check");
    const existingSource = rows(db, "SELECT relative_path FROM local_file WHERE sha256=?", [hash])[0];
    const target = revision ? revisionTarget(db, hash, filename) : null;
    // An explicit request may change the part hierarchy; Revert restores the previous one.
    if (target) Object.assign(target, { reviewed: Boolean(activation?.reviewed), approved: activation?.reviewed === "approved", activating: Boolean(activation) });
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
    const source = activation && { id: target.documentId, name: filename, sha256: hash,
      path: existingSource?.relative_path, size };
    const before = activation && revisionBaseline(db, source);
    // The revisions this one replaces, and whether a declared scope had ruled
    // the paper out: then nothing should change (scopes.js).
    const replaced = target?.questions.map(q => q.previous);
    const outside = Boolean(activation && assess(db, { documents: [target.documentId] }).get(target.documentId)?.unaffected);
    mark("baseline");
    // The library's confirmed glyph readings are an input of every extraction.
    const glyphs = glyphAssignments(db);
    const reuse = prepared?.hash === hash && prepared.inputs === JSON.stringify([filename, options, glyphs]);
    const snapshot = reuse ? prepared.snapshot : await extractWithGlyphs(data, filename, adapters, options, glyphs);
    mark(reuse ? "pre-extracted" : "extraction");
    const fingerprint = await outputFingerprint(snapshot);
    // An automatic update whose output is the stored run's is noted beside that
    // run and not saved again (reading-same.js): by the run's code where it has
    // one, else by comparing the two once they are both stored, which is undone.
    const base = activation && !activation.reviewed && snapshot.status === "succeeded" && hasSame(db) ? sameBase(db, target) : null;
    const known = base && fingerprintOf(db, base.run);
    // check: nothing is saved here. The answer is the note itself, for a save of
    // many (maintenance.js recordSame), or that the reading differs.
    const check = Boolean(activation?.check), differs = { status: "differs", extractionStatus: snapshot.status };
    const same = (change) => {
      const reading = snapshot.records.extraction_run[0];
      const note = sameNote(reading, change ?? sameChange(db, base.run, JSON.parse(reading.components_json), outside));
      if (check) return { status: "private_revision_same", same: true, note: { document_id: target.documentId, sha256: hash, run: base.run, fingerprint,
        compared: known === undefined, glyphs: mix(JSON.stringify(glyphs)), ...note } };
      db.run("BEGIN IMMEDIATE");
      noteSame(db, base.run, fingerprint, note);
      db.run("COMMIT");
      mark("same");
      // Its questions are as they were: only the document's own entry is read again.
      listing?.append({ documents: [target.documentId], selectedPapers: [] });
      mark("library list");
      const saved = image instanceof Uint8Array ? { image: db.export() } : { changes: db.changes() };
      console.log(`Peep re-extract ${filename}: ${steps.join(", ")}`);
      return { documentId: target.documentId, paths: { [hash]: existingSource.relative_path }, figures: [], removedFigures: [], ...saved, same: true,
        verification: { runId: base.run, provider: adapters.provider, sourceSha256: hash, sourcePath: existingSource.relative_path, existingSource: true, sourceSize: size },
        status: "private_revision_same", extractionStatus: snapshot.status,
        publication: { eligible: false, state: "not_attempted", reason: "The same output as the stored reading; only noted." } };
    };
    if (known === fingerprint) return same();
    if (check && (!base || known !== undefined)) return differs;
    db.run("BEGIN IMMEDIATE");
    const appended = await appendSnapshot(db, snapshot, hash, size, filename, target);
    mark("append");
    const run = validateAppend(db, appended.documentId, snapshot, adapters.provider, target, appended.runId);
    if (!activation) validate(db);
    if (base && known === undefined) {
      let change = null;
      try { change = questionChange(db, run.runId, replaced, outside); }
      catch (error) { console.warn("The new reading was not compared with the stored one.", error); }
      if (change && !change.parts.length && sameRun(db, base.run, run.runId) && base.around === aroundOf(db, target)) {
        db.run("ROLLBACK");
        mark("compare");
        return same(change);
      }
    }
    if (check) { db.run("ROLLBACK"); return differs; }
    keepFingerprint(db, run.runId, fingerprint);
    db.run("COMMIT");
    mark("validate");
    if (activation) {
      followQuestions(before, target);
      checkRevision(db, before, run, snapshot.status, source, false, activation.reviewed);
      mark("check before activation");
      // A record for planning only: failing to make it never stops the save.
      try { recordQuestionChange(db, run.runId, replaced, outside); }
      catch (error) { console.warn("What this extraction changed was not recorded.", error); }
      mark("compare");
      appended.removedFigures = activateRevision(db, run, target, activation.reviewed);
      mark("activate");
    }
    if (activation) checkRevision(db, before, run, snapshot.status, source, true, activation.reviewed);
    mark("check after activation");
    if (Number.isSafeInteger(appended.documentId)) listing?.append({ documents: [appended.documentId] });
    mark("library list");
    const saved = image instanceof Uint8Array ? { image: db.export() } : { changes: db.changes() };
    mark("changed pages");
    console.log(`Peep re-extract ${filename}: ${steps.join(", ")}`);
    return {
      ...appended,
      // A library read in pieces returns only the pages to save.
      ...saved,
      verification: {
        ...run,
        sourceSha256: hash,
        sourcePath: appended.paths[hash],
        existingSource: Boolean(existingSource),
        sourceSize: size,
      },
      status: activation ? "private_revision_activated" : revision ? "revision_candidate" : "candidate",
      extractionStatus: snapshot.status,
      publication: {
        eligible: false,
        state: "not_attempted",
        reason: activation ? "Private activation only; not saved." : revision ? "Private revision for review only. Previous revisions remain active." : "Private append candidate only.",
      },
    };
  } finally {
    // Closing an uncommitted private connection rolls back every partial row.
    db.close();
  }
}
