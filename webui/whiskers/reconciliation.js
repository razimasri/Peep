// Private QP subset of importers/maintenance.py: validate_replacement and
// reuse_record. Review candidates alone never authorize activation.
import { readQuestion } from "../question-rows.js";
import { nameSyllabus, rows } from "./records.js";
import { SCHEME_IMPORTER } from "./scheme-links.js";
import { verifiedPipeline, versions } from "./versions.js";

function hold(message) {
  const error = new Error(message);
  error.name = "RevisionHeld";
  throw error;
}

// Figure bytes in older libraries are most of the file and are only ever
// deleted. Unless this connection did so, their stored pages are untouched and
// are left out; every other table and index is checked on each save.
const figuresRemoved = new WeakSet();
export function soundDatabase(db) {
  const ok = check => JSON.stringify(db.exec(check)[0]?.values) === '[["ok"]]';
  return db.scan(() => {
    if (figuresRemoved.has(db) || !rows(db, "SELECT 1 FROM file_content LIMIT 1").length) return ok("PRAGMA integrity_check");
    return rows(db, "SELECT name FROM main.sqlite_schema WHERE type='table' AND name<>'file_content'")
      .every(({ name }) => ok(`PRAGMA integrity_check("${name}")`));
  });
}

export function revisionTarget(db, hash, filename) {
  const matches = rows(db, `SELECT d.id,d.original_filename,pd.paper_id
    FROM local_file f JOIN document d ON d.file_id=f.id
    JOIN paper_document pd ON pd.document_id=d.id
    WHERE f.sha256=? AND d.kind='question_paper'`, [hash]);
  if (matches.length !== 1 || matches[0].original_filename !== filename)
    hold("Expected one previously extracted question paper with the same original.");
  const { id: documentId, paper_id: paperId } = matches[0];
  // A shared paper's other original (0581 beside 0580) is kept unextracted.
  // CROSS JOIN keeps SQLite on this paper's documents: otherwise it goes through
  // every question paper of the library, some 1,700 reads each time.
  if (rows(db, `SELECT 1 FROM paper_document pd CROSS JOIN document d ON d.id=pd.document_id
    WHERE pd.paper_id=? AND d.kind='question_paper' AND d.id<>? AND NOT (
      coalesce(json_array_length(d.metadata_json,'$.syllabus'),0)>1 AND
      NOT EXISTS (SELECT 1 FROM extraction_run er WHERE er.document_id=d.id)) LIMIT 1`, [paperId, documentId]).length)
    hold("Competing question-paper originals require review.");
  // The baseline is the newest Peep machine draft. LLM, human, approved and
  // manual revisions sit beside it and never hold re-extraction (D1); when one
  // of them is active, it stays active.
  const questions = rows(db, `SELECT q.id,q.source_key,q.printed_label,q.origin,q.active_revision_id,
    r.id AS previous,r.review_state,er.document_id,er.state,
    json_extract(er.configuration_json,'$.manual_revert') IS NOT NULL AS reverted,
    (SELECT max(revision_number) FROM question_revision WHERE question_id=q.id) AS revision_number,
    (SELECT ${PEEP_REVISION.replaceAll("{r}", "a")} FROM question_revision a WHERE a.id=q.active_revision_id) AS active_peep
    FROM question q LEFT JOIN question_revision r ON r.id=(
      SELECT id FROM question_revision p WHERE p.question_id=q.id AND ${PEEP_REVISION.replaceAll("{r}", "p")}
      ORDER BY p.revision_number DESC LIMIT 1)
    LEFT JOIN extraction_run er ON er.id=r.extraction_run_id WHERE q.paper_id=?`, [paperId]);
  for (const q of questions) {
    q.keepActive = q.active_revision_id != null && !q.active_peep;
    // A reverted run stays in history as the newest revision. The active one is
    // then the deliberate baseline, not an unexplained pin.
    if (q.reverted && q.active_revision_id != null && q.active_peep) q.previous = q.active_revision_id;
  }
  if (questions.some(q => q.origin !== "paper" || q.review_state !== "draft"))
    hold("Only existing draft paper questions can be reconciled.");
  if (!questions.length || questions.some(q => q.document_id !== documentId ||
      !["succeeded", "needs_review"].includes(q.state) ||
      (q.active_revision_id != null && !q.keepActive && q.active_revision_id !== q.previous)))
    hold("Missing, competing or pinned question revisions require review.");

  // Annotations cannot yet follow a new revision, so they still hold; syllabus
  // tags are on the question itself and stay. LLM, human and approved
  // revisions, and the bases LLM work read, are kept by pruneRevisions instead.
  // Check all history, not just the displayed draft.
  if (rows(db, `SELECT 1 FROM question q JOIN question_revision r ON r.question_id=q.id
    LEFT JOIN question_part p ON p.revision_id=r.id WHERE q.paper_id=? AND (
      EXISTS (SELECT 1 FROM mark_scheme WHERE ${authoredOnly(db)}authored_revision_id=r.id) OR
      EXISTS (SELECT 1 FROM exemplar_target WHERE part_id=p.id) OR
      EXISTS (SELECT 1 FROM part_mark_entry WHERE part_id=p.id AND review_state='approved'))
    LIMIT 1`, [paperId]).length)
    hold("Annotation or approved scheme mapping requires review.");
  return { documentId, paperId, questions };
}

// mark_scheme has no index on authored_revision_id, and reading the table for
// it costs hundreds of library reads. Its CHECK makes an authored scheme one
// without a run, which the run index finds. A library whose table was made
// without that CHECK still reads the table.
function authoredOnly(db) {
  return rows(db, `SELECT 1 FROM main.sqlite_schema WHERE type='table' AND name='mark_scheme'
    AND instr(sql, '(extraction_run_id IS NULL) <> (authored_revision_id IS NULL)')`).length ? "extraction_run_id IS NULL AND " : "";
}

// Undo one replacement in an open private image. Only pointers move: both
// revisions stay, and the run records that its result was rejected.
export function revertActivation(db, proof) {
  if (proof.removedQuestions) hold("The paper's questions changed with this extraction, so the previous ones were not kept.");
  db.run("PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF; BEGIN IMMEDIATE");
  for (const link of proof.revisions) {
    if (link.keepActive) continue;
    db.run("UPDATE question SET active_revision_id=? WHERE id=? AND active_revision_id=?",
      [link.previousRevisionId, link.questionId, link.candidateRevisionId]);
    if (db.getRowsModified() !== 1) hold("This paper changed after it was re-extracted.");
  }
  db.run("UPDATE extraction_run SET configuration_json=json_set(configuration_json,'$.manual_revert',json('true')) WHERE id=?",
    [proof.runId]);
  // Enforcement is on, so a bad pointer fails as it is written.
  if (db.getRowsModified() !== 1) throw new Error("Revert failed library validation.");
  db.run("COMMIT");
}

// Keep one version back. Call on a private image holding a validated candidate,
// before activation: each question retains its candidate, the revision it
// replaces, any base of saved human corrections and any revision a person
// checked right. Older content, and regions and figures only it used, are removed;
// extraction_run rows stay as the record of what ran. The caller has already
// held papers with approved, annotated, derived or scheme-linked revisions.
// Returns the paths of figure files the library no longer refers to; the host
// deletes them after the database is saved.
export function pruneRevisions(db, proof) {
  // Deleting parents with enforcement on scans unindexed children per row.
  // The caller runs foreign_key_check on the complete image before saving it.
  db.run("PRAGMA foreign_keys=OFF; PRAGMA trusted_schema=OFF; BEGIN IMMEDIATE");
  db.run("CREATE TEMP TABLE old_revision(id INTEGER PRIMARY KEY)");
  const keep = " AND " + PEEP_REVISION.replaceAll("{r}", "question_revision") + " AND " + KEEP_DERIVATION_BASES +
    (hasCorrections(db) ? " AND " + KEEP_CORRECTION_BASES : "") + (hasChecks(db) ? " AND id NOT IN " + CHECKED : "");
  for (const link of proof.revisions)
    db.run("INSERT INTO old_revision SELECT id FROM question_revision WHERE question_id=? AND id NOT IN (?,?,?)" + keep,
      [link.questionId, link.candidateRevisionId, link.previousRevisionId, link.activeRevisionId ?? link.previousRevisionId]);
  // Questions the new reading does not have (replaceableQuestions) go whole.
  const removed = proof.removedQuestions ?? [];
  for (const id of removed) {
    db.run("UPDATE question SET active_revision_id=NULL WHERE id=?", [id]);
    db.run("INSERT INTO old_revision SELECT id FROM question_revision WHERE question_id=?", [id]);
  }
  let figures = [];
  if (rows(db, "SELECT 1 FROM old_revision LIMIT 1").length) {
    const parts = "(SELECT id FROM old_part)", blocks = "(SELECT id FROM old_block)";
    db.run(`CREATE TEMP TABLE old_part AS SELECT id FROM question_part WHERE revision_id IN (SELECT id FROM old_revision);
      CREATE TEMP TABLE old_block AS SELECT id,asset_file_id FROM content_block WHERE part_id IN ${parts};
      CREATE TEMP TABLE old_object AS SELECT id FROM native_object WHERE block_id IN ${blocks};
      CREATE TEMP TABLE old_region AS
        SELECT region_id AS id FROM part_source WHERE part_id IN ${parts}
        UNION SELECT region_id FROM native_object_source WHERE object_id IN (SELECT id FROM old_object)
        UNION SELECT region_id FROM block_source WHERE block_id IN ${blocks}
        UNION SELECT source_region_id FROM content_math WHERE block_id IN ${blocks}
        UNION SELECT source_region_id FROM figure_component WHERE figure_block_id IN ${blocks}
        UNION SELECT source_region_id FROM figure_replay WHERE figure_block_id IN ${blocks};
      CREATE TEMP TABLE old_file AS
        SELECT asset_file_id AS id FROM old_block WHERE asset_file_id IS NOT NULL
        UNION SELECT asset_file_id FROM figure_component WHERE figure_block_id IN ${blocks} AND asset_file_id IS NOT NULL
        UNION SELECT asset_file_id FROM figure_replay WHERE figure_block_id IN ${blocks};
      DELETE FROM content_intent WHERE part_id IN ${parts};
      DELETE FROM native_link WHERE object_id IN (SELECT id FROM old_object);
      DELETE FROM native_object_source WHERE object_id IN (SELECT id FROM old_object);
      DELETE FROM native_object WHERE id IN (SELECT id FROM old_object);
      DELETE FROM figure_replay WHERE figure_block_id IN ${blocks};
      DELETE FROM figure_component WHERE figure_block_id IN ${blocks};
      DELETE FROM content_math WHERE block_id IN ${blocks};
      DELETE FROM block_source WHERE block_id IN ${blocks};
      DELETE FROM content_block WHERE id IN ${blocks};
      DELETE FROM question_choice WHERE part_id IN ${parts};
      DELETE FROM part_source WHERE part_id IN ${parts};
      DELETE FROM part_resource WHERE part_id IN ${parts};
      DELETE FROM part_mark_entry WHERE part_id IN ${parts} AND review_state='proposed';
      DELETE FROM question_part WHERE id IN ${parts};
      DELETE FROM question_revision WHERE id IN (SELECT id FROM old_revision)`);
    // Regions and files can be shared, so check every column that refers to them.
    const tables = rows(db, "SELECT name FROM main.sqlite_schema WHERE type='table'").map(row => row.name);
    const references = (parent) => tables.flatMap(name =>
      rows(db, `PRAGMA main.foreign_key_list("${name}")`)
        .filter(key => key.table === parent && (key.to ?? "id") === "id").map(key => [name, key.from]));
    const unused = (parent, outer, skip = "") => references(parent).filter(([name]) => name !== skip)
      .map(([name, from]) => ` AND NOT EXISTS (SELECT 1 FROM main."${name}" WHERE "${from}"=${outer}.id)`).join("");
    db.run("DELETE FROM source_region WHERE id IN (SELECT id FROM old_region)" + unused("source_region", "source_region"));
    // Only captured figures; never originals or other repository files. Each
    // is looked up by its ID: the list of all figures reads every file row.
    db.run(`DELETE FROM old_file WHERE id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM local_file f
        WHERE f.id=old_file.id AND f.media_type LIKE 'image/%' AND f.relative_path LIKE 'assets/figures/%');
      DELETE FROM old_file WHERE NOT (1${unused("local_file", "old_file", "file_content")})`);
    figures = rows(db, `SELECT relative_path AS path FROM local_file WHERE id IN (SELECT id FROM old_file)
      AND NOT EXISTS (SELECT 1 FROM file_content WHERE file_id=local_file.id)`).map(row => row.path);
    for (const [parent, deleted] of [["question_revision", "old_revision"], ["question_part", "old_part"], ["content_block", "old_block"]])
      for (const [name, from] of references(parent))
        if (rows(db, `SELECT 1 FROM main."${name}" WHERE ${name === "mark_scheme" && from === "authored_revision_id" ? authoredOnly(db) : ""}"${from}" IN (SELECT id FROM ${deleted}) LIMIT 1`).length)
          throw new Error(`Removing old revisions would leave ${name}.${from} pointing at deleted rows.`);
    for (const id of removed) {
      // Read from examiner reports, and read again from them.
      if (tables.includes("question_performance")) db.run(`DELETE FROM question_performance WHERE question_id=?
        AND NOT EXISTS (SELECT 1 FROM derivation_run d WHERE d.id=question_performance.derivation_run_id AND d.producer_kind='human')`, [id]);
      for (const [name, from] of references("question"))
        if (rows(db, `SELECT 1 FROM main."${name}" WHERE "${from}"=? LIMIT 1`, [id]).length)
          throw new Error(`Removing a question would leave ${name}.${from} pointing at it.`);
      db.run("DELETE FROM question WHERE id=?", [id]);
    }
    db.run("DELETE FROM file_content WHERE file_id IN (SELECT id FROM old_file)");
    if (db.getRowsModified()) figuresRemoved.add(db);
    db.run(`DELETE FROM local_file WHERE id IN (SELECT id FROM old_file);
      DROP TABLE old_file; DROP TABLE old_region; DROP TABLE old_object; DROP TABLE old_block; DROP TABLE old_part`);
  }
  db.run("DROP TABLE old_revision; COMMIT; PRAGMA foreign_keys=ON");
  return figures;
}

// Peep machine drafts, the only revisions pruning may delete. LLM, AI-document,
// human, approved and manual revisions are kept (schema/native-formats.md, D1).
const PEEP_REVISION = `({r}.extraction_run_id IS NOT NULL AND {r}.derivation_run_id IS NULL
  AND {r}.review_state IN ('draft','superseded'))`;
// Revisions whose parts an LLM derivation read: the base of that LLM work.
const KEEP_DERIVATION_BASES = `id NOT IN (SELECT p.revision_id FROM derivation_input d
  JOIN question_part p ON p.id=d.part_id)`;

// The revisions a person's saved debugger corrections were made against. A
// debugger session covers every question of one extraction run, but
// question_revision_id names only the question it was opened from, so every
// Peep revision of a run a correction refers to is kept, plus that id (legacy
// rows may lack the run). The corrections are a diff over that base, so it is
// kept with them and re-extraction is never blocked by them
// (schema/native-formats.md, D1). Callers apply it to Peep drafts only.
const KEEP_CORRECTION_BASES = `id NOT IN (SELECT question_revision_id FROM human_correction
    WHERE question_revision_id IS NOT NULL)
  AND (extraction_run_id IS NULL OR extraction_run_id NOT IN (SELECT extraction_run_id FROM human_correction
    WHERE extraction_run_id IS NOT NULL))`;
const hasCorrections = db => rows(db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='human_correction'").length > 0;
function correctionBases(db, paperId) {
  if (!hasCorrections(db)) return [];
  return rows(db, `SELECT r.id FROM question_revision r JOIN question q ON q.id=r.question_id
    WHERE q.paper_id=? AND (r.id IN (SELECT question_revision_id FROM human_correction)
      OR (r.derivation_run_id IS NULL AND r.extraction_run_id IN
        (SELECT extraction_run_id FROM human_correction WHERE extraction_run_id IS NOT NULL)))`,
    [paperId]).map(row => row.id);
}
// Revisions pruning never deletes: everything but Peep drafts, LLM bases and
// revisions checked right.
function protectedRevisions(db, paperId) {
  return rows(db, `SELECT r.id FROM question_revision r JOIN question q ON q.id=r.question_id
    WHERE q.paper_id=? AND (NOT ${PEEP_REVISION.replaceAll("{r}", "r")} OR r.id IN (SELECT p.revision_id FROM derivation_input d JOIN question_part p ON p.id=d.part_id)
      ${hasChecks(db) ? "OR r.id IN " + CHECKED : ""})`,
    [paperId]).map(row => row.id);
}

// A revision a person checked right in Native (question_check) is an anchor:
// it is kept while the check stands on it, so a later reading that differs can
// be compared with it. Older banks have no such table.
const CHECKED = "(SELECT revision_id FROM question_check WHERE withdrawn_at IS NULL AND revision_id IS NOT NULL)";
const hasChecks = db => rows(db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='question_check'").length > 0;

// What a revision shows, as text to compare: readQuestion's parts (labels,
// marks, blocks with their text, notation, tables, answer spaces, source
// regions, native objects and figures) and choices, with row ids replaced by
// reading order. A figure file's path stands for its content: local_file holds
// one row per content hash. The run (provenance) and the mark-scheme answers
// (linked to one revision at a time) are left out. Everything else counts, so
// a doubtful difference reads as changed.
export function shownReading(db, revision) {
  const { parts } = readQuestion(db, revision);
  const order = new Map();
  const each = (list, visit) => list.forEach(part => { visit(part, [...part.blocks, ...part.choices.flatMap(choice => choice.blocks)]); each(part.parts, visit); });
  each(parts, (part, blocks) => blocks.forEach(block => order.set(block.id, order.size)));
  const place = item => { if (item.block_id != null) item.block_id = order.get(item.block_id) ?? "row " + item.block_id; };
  each(parts, (part, blocks) => {
    delete part.id; delete part.parentId;
    part.intent?.forEach(place);
    for (const block of blocks) {
      delete block.id;
      block.native?.forEach(object => object.links.forEach(place));
      block.components?.forEach(place);
    }
  });
  return JSON.stringify(parts);
}

// A standing check follows a reading that did not change. Call inside the
// activation transaction, after pruning: where a question's new Peep revision
// shows exactly what an earlier checked one did, the check moves to it and the
// earlier revision is released to the next prune; otherwise the check stays on
// the kept earlier revision, which says the reading changed since it was
// checked. Checks on LLM, human, approved and manual revisions never move. A
// reading that cannot be read counts as changed: a check never stops an update.
export function carryChecks(db, proof) {
  if (!hasChecks(db)) return;
  const read = revision => { try { return shownReading(db, revision); } catch { return null; } };
  for (const link of proof.revisions) {
    const checked = rows(db, `SELECT DISTINCT r.id FROM question_check c JOIN question_revision r ON r.id=c.revision_id
      WHERE c.question_id=? AND c.withdrawn_at IS NULL AND r.question_id=c.question_id AND r.id<>?
        AND ${PEEP_REVISION.replaceAll("{r}", "r")}`, [link.questionId, link.candidateRevisionId]);
    if (!checked.length) continue;
    const reading = read(link.candidateRevisionId);
    for (const { id } of checked)
      if (reading != null && read(id) === reading)
        db.run("UPDATE question_check SET revision_id=? WHERE question_id=? AND revision_id=? AND withdrawn_at IS NULL",
          [link.candidateRevisionId, link.questionId, id]);
  }
}

// retained: the replaced revisions and correction bases, the only earlier
// content an activated image keeps.
function revisionHistory(db, target, excludedRun, retained) {
  const revisions = rows(db, `SELECT r.* FROM question_revision r JOIN question q ON q.id=r.question_id
    WHERE q.paper_id=? AND r.extraction_run_id IS NOT ? ORDER BY r.id`, [target.paperId, excludedRun])
    .filter(row => !retained || retained.has(row.id));
  const runs = rows(db, "SELECT * FROM extraction_run WHERE document_id=? AND id IS NOT ? ORDER BY id",
    [target.documentId, excludedRun]);
  return JSON.stringify([revisions, runs]);
}

// What a replacement must preserve, read before anything is changed. Holding
// these facts avoids keeping a second copy of the library for comparison.
export function revisionBaseline(db, source) {
  const target = revisionTarget(db, source.sha256, source.name);
  if (target.documentId !== source.id ||
      !rows(db, `SELECT 1 FROM document d JOIN local_file f ON d.file_id=f.id
        WHERE d.id=? AND f.relative_path=? AND f.byte_count=?`, [source.id, source.path, source.size]).length)
    hold("Original or extraction history changed.");
  // Answers read by the JS scheme importer are relinked by label after
  // activation (scheme-links.js). Anything else linked to this paper's schemes
  // (other engines' scheme runs, alignment records, links a person reviewed)
  // still needs alignment support, so it is held.
  if (rows(db, `SELECT 1 FROM paper_document pd JOIN document d ON d.id=pd.document_id
      JOIN extraction_run er ON er.document_id=d.id
      WHERE pd.paper_id=? AND d.kind='mark_scheme' AND er.importer_name<>'${SCHEME_IMPORTER}'
    UNION ALL SELECT 1 FROM mark_scheme_alignment WHERE paper_id=?
    UNION ALL SELECT 1 FROM part_mark_entry pm JOIN question_part p ON p.id=pm.part_id
      JOIN question_revision r ON r.id=p.revision_id JOIN question q ON q.id=r.question_id
      JOIN mark_entry m ON m.id=pm.entry_id JOIN mark_scheme ms ON ms.id=m.scheme_id
      LEFT JOIN extraction_run er ON er.id=ms.extraction_run_id
      WHERE q.paper_id=? AND (pm.review_state<>'proposed' OR er.importer_name IS NOT '${SCHEME_IMPORTER}') LIMIT 1`,
    [target.paperId, target.paperId, target.paperId]).length)
    hold("Linked scheme work requires alignment support before activation.");
  return {
    target,
    // A new run's ID is above every earlier one. Reading them all would visit
    // the whole table's index for each paper.
    lastRun: rows(db, "SELECT max(id) AS id FROM extraction_run")[0].id,
    history: revisionHistory(db, target, null,
      new Set([...target.questions.map(q => q.previous), ...correctionBases(db, target.paperId),
        ...protectedRevisions(db, target.paperId)])),
  };
}

// After reconcile changed which questions the paper has: the facts to preserve
// are then those of the questions that stay.
export function followQuestions(before, target) {
  if (!target.removed) return;
  const [revisions, runs] = JSON.parse(before.history);
  before.history = JSON.stringify([revisions.filter(row => !target.removed.includes(row.question_id)), runs]);
  before.target = target;
}

// A different set of questions replaces the saved one only where nothing but
// Peep's own reading would be lost and the marks bear the new one out: they add
// up to the printed total or, where a candidate chooses, every question carries
// the same marks and a whole number of them makes the total. The host adds what
// the library cannot know, the exam being made (revision-preflight.js).
function replaceableQuestions(db, target, records) {
  const { documentId, paperId, questions } = target;
  const held = "Question split, merge or empty capture requires review.";
  if (!target.activating || !records.question.length || !records.content_block.length ||
      records.question_revision.length !== records.question.length ||
      new Set(records.question.map(q => q.source_key)).size !== records.question.length) hold(held);
  const total = records.paper[0].maximum_marks;
  const marks = records.question_revision.map(r => records.question_part
    .filter(p => p.revision_id === r.id && p.parent_id == null)
    .reduce((sum, p) => p.maximum_marks == null ? NaN : sum + p.maximum_marks, 0));
  const sum = marks.reduce((a, b) => a + b, 0);
  const choice = marks[0] > 1 && marks.every(m => m === marks[0]) && sum > total && total % marks[0] === 0;
  // A person who approved this update has seen the marks (reviewed: "approved").
  if (!target.approved && (!(total > 0) || !(sum === total || choice)))
    hold(held + " The new questions' marks do not make the paper's total.");
  // Approved, Peep's own unreviewed tags stay with their questions, as in the
  // unchanged case; a question that would go may carry none.
  const stay = new Set(records.question.map(q => q.source_key));
  const going = questions.filter(q => !stay.has(q.source_key)).map(q => q.id);
  if (questions.some(q => q.keepActive || q.reverted) || personalWork(db, documentId, paperId, !target.approved) ||
      going.length && rows(db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='part_syllabus_tag'").length &&
      rows(db, `SELECT 1 FROM part_syllabus_tag WHERE question_id IN (${going.map(() => "?").join(",")}) LIMIT 1`, going).length)
    hold(held + " The saved questions are tagged, flagged, checked or edited.");
}

// Whether a paper's questions carry anything but Peep's own reading of this
// document: tags, flags, checks, corrections, LLM, human or approved revisions,
// or a choice between two readings. peepTags: false leaves out tags Peep's
// taggers proposed and nobody has reviewed.
function personalWork(db, documentId, paperId, peepTags = true) {
  const table = name => rows(db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?", [name]).length > 0;
  return correctionBases(db, paperId).length > 0 || protectedRevisions(db, paperId).length > 0 ||
    table("question_performance") && rows(db, `SELECT 1 FROM question q JOIN question_performance p ON p.question_id=q.id
      JOIN derivation_run d ON d.id=p.derivation_run_id WHERE q.paper_id=? AND d.producer_kind='human' LIMIT 1`, [paperId]).length > 0 ||
    ["part_syllabus_tag", "question_flag", "question_check"].some(name => table(name) &&
      rows(db, `SELECT 1 FROM ${name} WHERE question_id IN (SELECT id FROM question WHERE paper_id=?)${
        name === "part_syllabus_tag" && !peepTags ? " AND NOT (origin IN ('ai','rule') AND review_state IN ('proposed','superseded'))" : ""} LIMIT 1`, [paperId]).length) ||
    hasCorrections(db) && rows(db, "SELECT 1 FROM human_correction WHERE document_id=? LIMIT 1", [documentId]).length > 0 ||
    rows(db, `SELECT 1 FROM extraction_run WHERE document_id=? AND diagnostics_json LIKE '%"second_opinion"%'
      AND diagnostics_json LIKE '%"choice":%' LIMIT 1`, [documentId]).length > 0;
}

// The questions of a paper whose original is no question paper
// (misfiled-documents.js), when they may go with it: its only question paper is
// this document and nothing but Peep's reading would be lost. Else null.
export function removableQuestions(db, documentId, paperId) {
  if (rows(db, `SELECT 1 FROM paper_document pd CROSS JOIN document d ON d.id=pd.document_id
      WHERE pd.paper_id=? AND d.id<>? AND d.kind<>'mark_scheme' LIMIT 1`, [paperId, documentId]).length) return null;
  if (personalWork(db, documentId, paperId)) return null;
  if (rows(db, `SELECT 1 FROM question q JOIN question_revision r ON r.question_id=q.id
      LEFT JOIN question_part p ON p.revision_id=r.id WHERE q.paper_id=? AND (q.origin<>'paper' OR
        EXISTS (SELECT 1 FROM mark_scheme WHERE ${authoredOnly(db)}authored_revision_id=r.id) OR
        EXISTS (SELECT 1 FROM exemplar_target WHERE part_id=p.id) OR
        EXISTS (SELECT 1 FROM part_mark_entry WHERE part_id=p.id AND review_state<>'proposed')) LIMIT 1`, [paperId]).length) return null;
  return rows(db, "SELECT id FROM question WHERE paper_id=? ORDER BY id", [paperId]).map(({ id }) => id);
}

// Checks the stored replacement against the facts read before it was made.
export function checkRevision(proposed, before, proof, status, source, activated, reviewed = false) {
  const { target, history } = before;
  if (!(proof.runId > before.lastRun)) hold("Original or extraction history changed.");
  const [run] = rows(proposed, "SELECT * FROM extraction_run WHERE id=? AND document_id=?",
    [proof.runId, source.id]);
  if (!run || run.state !== status || !run.profile_key || run.profile_key !== proof.profile ||
      run.profile_version !== "1" || run.importer_version !== "1" ||
      proof.provider !== "mupdf-" + versions().dependencies["MuPDF.js"] ||
      !proof.pipeline || verifiedPipeline(run, proof.provider) !== proof.pipeline)
    hold("Replacement run or provenance does not match the candidate.");

  const next = rows(proposed, `SELECT q.id,q.paper_id,q.origin,q.source_key,q.printed_label,q.active_revision_id,
      r.id AS revision,r.revision_number,r.review_state,r.derivation_run_id
    FROM question_revision r JOIN question q ON q.id=r.question_id
    WHERE r.extraction_run_id=?`, [run.id]);
  const mappings = new Map(proof.revisions.map(m => [m.questionId, m]));
  const byQuestion = new Map(next.map(r => [r.id, r]));
  const count = target.questions.length;
  if (proof.questionCount !== count || proof.revisions.length !== count || next.length !== count ||
      target.questions.some(q => {
        const link = mappings.get(q.id), row = byQuestion.get(q.id);
        return !link || !row || link.previousRevisionId !== q.previous ||
          row.paper_id !== target.paperId || row.origin !== q.origin ||
          row.active_revision_id !== (activated && !q.keepActive ? row.revision : q.active_revision_id ?? q.previous) ||
          row.revision !== link.candidateRevisionId ||
          row.revision_number !== q.revision_number + 1 || row.review_state !== "draft" ||
          row.derivation_run_id !== null || row.source_key !== q.source_key ||
          row.printed_label !== q.printed_label;
      })) hold("Active question revisions or proposed mappings changed.");
  if (run.state !== "succeeded" && !(reviewed && run.state === "needs_review"))
    hold("Replacement requires extraction review; previous content kept.");
  if (activated) {
    const active = revisionTarget(proposed, source.sha256, source.name);
    if (active.documentId !== target.documentId || active.paperId !== target.paperId ||
        active.questions.length !== count || revisionHistory(proposed, target, run.id) !== history)
      hold("Activated paper or prior revision history changed.");
  }
}

export function reconcile(db, target, records) {
  const { documentId, paperId } = target;
  let { questions } = target;
  const [paper] = records.paper;
  const [format] = records.assessment_format;
  const placements = rows(db, `SELECT p.maximum_marks,pe.*,se.syllabus_id,se.first_exam_year,
      se.last_exam_year,se.publication_version,s.awarding_body,s.code,a.format_key,a.format_revision
    FROM paper p JOIN paper_entry pe ON pe.paper_id=p.id
    JOIN syllabus_edition se ON se.id=pe.edition_id JOIN syllabus s ON s.id=se.syllabus_id
    JOIN assessment_format a ON a.id=pe.assessment_format_id WHERE p.id=?`, [paperId]);
  const same = (a, b, keys) => keys.every(key => a[key] === b[key]);
  // One placement per syllabus (a paper shared by 0580/0581 has two), matched by code.
  const incoming = records.paper_entry.map(entry => {
    const edition = records.syllabus_edition.find(row => row.id === entry.edition_id);
    return { entry, edition, syllabus: records.syllabus.find(row => row.id === edition?.syllabus_id) };
  });
  const matched = placements.map(old => [old, incoming.find(({ syllabus }) => syllabus && same(old, syllabus, ["awarding_body", "code"]))]);
  if (!placements.length || placements.length !== incoming.length || records.paper.length !== 1 || records.paper_document.length !== 1 ||
      new Set(matched.map(([, next]) => next)).size !== placements.length ||
      matched.some(([old, next]) => !next || !next.edition ||
        !same(old, next.entry, ["exam_year", "series_code", "component_code", "variant_code", "tier", "language"]) ||
        !same(old, format, ["format_key", "format_revision"]) ||
        !same(old, next.edition, ["first_exam_year", "last_exam_year"]) ||
        (old.publication_version !== next.edition.publication_version &&
          ![old.publication_version, next.edition.publication_version].every(v => ["1", "unverified"].includes(v))) ||
        (old.maximum_marks != null && paper.maximum_marks != null && old.maximum_marks !== paper.maximum_marks)))
    hold("Paper placement, edition, format or marks changed.");
  for (const [old, next] of matched) nameSyllabus(db, old.syllabus_id, next.syllabus);
  const pages = rows(db, "SELECT * FROM document_page WHERE document_id=? ORDER BY page_index", [documentId]);
  if (pages.length !== records.document_page.length || pages.some((page, i) =>
    !same(page, records.document_page[i], ["page_index", "printed_label", "width_pt", "height_pt", "rotation"])))
    hold("Document page geometry changed.");
  const covers = rows(db, "SELECT * FROM document_cover_code WHERE document_id=?", [documentId]);
  if (covers.length !== records.document_cover_code.length ||
      covers.some(c => !records.document_cover_code.some(n => n.printed_code === c.printed_code)))
    hold("Document cover codes changed.");
  // Resources belong to the paper, not a revision. Reuse exact matches only.
  const resources = rows(db, "SELECT * FROM paper_resource WHERE paper_id=?", [paperId]);
  const resourceIds = new Map();
  // Sections are read again with every extraction: a paper may gain new ones.
  const shared = (list) => list.filter(resource => resource.kind !== "section");
  if (shared(resources).length !== shared(records.paper_resource).length) hold("Shared paper resources changed.");
  const regions = new Map(records.source_region.map(r => [r.id, r]));
  const letters = text => text?.replace(/\s+/g, "") ?? null;
  const lastId = () => rows(db, "SELECT last_insert_rowid() AS id")[0].id;
  for (const resource of records.paper_resource) {
    const links = records.resource_source.filter(link => link.resource_id === resource.id);
    const placed = resources.filter(oldResource => {
      if (!same(oldResource, resource, ["kind", "title"]) || letters(oldResource.plain_text) !== letters(resource.plain_text)) return false;
      const stored = rows(db, `SELECT rs.position,s.* FROM resource_source rs
        JOIN source_region s ON s.id=rs.region_id WHERE rs.resource_id=?`, [oldResource.id]);
      return links.length && stored.length === links.length && stored.every(s =>
        s.document_id === documentId && links.some(link => link.position === s.position &&
          same(s, regions.get(link.region_id), ["page_index", "x0", "y0", "x1", "y1"])));
    });
    // The same text from the same place, spaced otherwise, is the same resource:
    // it takes the new spacing ("Cl −" read as "Cl−").
    const exact = placed.filter(oldResource => oldResource.plain_text === resource.plain_text);
    const matches = exact.length || resource.kind === "section" ? exact : placed;
    if (!exact.length && matches.length === 1)
      db.run("UPDATE paper_resource SET plain_text=? WHERE id=?", [resource.plain_text, matches[0].id]);
    if (resource.kind === "section" && !matches.length) {
      db.run("INSERT INTO paper_resource (paper_id,kind,title,plain_text) VALUES (?,?,?,?)",
        [paperId, resource.kind, resource.title, resource.plain_text]);
      const id = lastId();
      for (const link of links) {
        const region = regions.get(link.region_id);
        db.run("INSERT INTO source_region (document_id,page_index,x0,y0,x1,y1) VALUES (?,?,?,?,?,?)",
          [documentId, region.page_index, region.x0, region.y0, region.x1, region.y1]);
        db.run("INSERT INTO resource_source (resource_id,position,region_id) VALUES (?,?,?)",
          [id, link.position, lastId()]);
      }
      resourceIds.set(resource.id, id);
      continue;
    }
    if (matches.length !== 1 || [...resourceIds.values()].includes(matches[0].id))
      hold("Shared resource identity or source geometry changed.");
    resourceIds.set(resource.id, matches[0].id);
  }

  const byKey = new Map(questions.map(q => [q.source_key, q]));
  const mapped = new Map();
  const changed = questions.length !== records.question.length || records.question.some(q => !byKey.has(q.source_key));
  if (changed) {
    replaceableQuestions(db, target, records);
    const stay = new Set(records.question.map(q => q.source_key));
    target.removed = questions.filter(q => !stay.has(q.source_key)).map(q => q.id);
    questions = target.questions = questions.filter(q => stay.has(q.source_key));
  } else if (records.question_revision.length !== questions.length || !records.content_block.length)
    hold("Question split, merge or empty capture requires review.");
  // Neither is held back by its parts or choices: the user asked, or the
  // question's extent itself is what changed.
  const replace = target.reviewed || changed;
  // Approved among many: a paper with a person's own work waits for a look of its own.
  if (target.approved && personalWork(db, documentId, paperId, false))
    hold("Someone tagged, flagged, checked or edited this paper's questions.");
  const added = [];
  for (const q of records.question) {
    const prior = byKey.get(q.source_key);
    if (!prior && changed) {
      db.run("INSERT INTO question (origin,paper_id,source_key,printed_label) VALUES (?,?,?,?)",
        [q.origin, paperId, q.source_key, q.printed_label]);
      const id = lastId();
      added.push({ id, source_key: q.source_key, printed_label: q.printed_label, origin: q.origin,
        active_revision_id: null, previous: null, revision_number: 0, keepActive: false });
      mapped.set(q.id, id);
      continue;
    }
    if (!prior || !same(prior, q, ["printed_label", "origin"])) hold("Question identity changed.");
    const revision = records.question_revision.find(r => r.question_id === q.id);
    if (!revision) hold("Missing question revision.");
    const parts = rows(db, `SELECT p.part_path,p.printed_label,parent.part_path AS parent
      FROM question_part p LEFT JOIN question_part parent ON parent.id=p.parent_id WHERE p.revision_id=?`,
      [prior.previous]);
    const incoming = records.question_part.filter(p => p.revision_id === revision.id);
    const paths = new Map(incoming.map(p => [p.id, p.part_path]));
    if (!replace && (!parts.length || parts.length !== incoming.length || parts.some(p => !incoming.some(n =>
      same(p, n, ["part_path", "printed_label"]) && p.parent === (n.parent_id == null ? null : paths.get(n.parent_id))))))
      hold("Question part split, merge or hierarchy change requires review.");
    const choices = rows(db, `SELECT p.part_path,c.label,c.position FROM question_choice c
      JOIN question_part p ON p.id=c.part_id WHERE p.revision_id=?`, [prior.previous]);
    const proposed = records.question_choice.filter(c => paths.has(c.part_id));
    // Choices are revision-local; an explicit re-extraction may replace them.
    if (!replace && (choices.length !== proposed.length || choices.some(c => !proposed.some(n =>
      c.part_path === paths.get(n.part_id) && same(c, n, ["label", "position"])))))
      hold("Choice identities changed; explicit review required.");
    mapped.set(q.id, prior.id);
  }
  // The browser otherwise falls back to the newest draft when active is NULL.
  for (const q of questions) {
    if (q.active_revision_id == null)
      db.run("UPDATE question SET active_revision_id=? WHERE id=?", [q.previous, q.id]);
  }
  questions.push(...added);
  return new Map([
    ["document", new Map([[records.document[0].id, documentId]])],
    ["paper", new Map([[paper.id, paperId]])], ["question", mapped],
    ["paper_resource", resourceIds], ["resource_source", new Map()],
    ...["document_page", "document_cover_code", "syllabus", "syllabus_edition",
      "assessment_format", "paper_entry", "paper_document"].map(table => [table, new Map()]),
  ]);
}
