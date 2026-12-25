// Merge another library into the open one. Both number their rows from 1, so
// records are matched by identity (file hash, paper identity, source key), never
// by row ID, and every copied row gets a new ID. What the open library holds is
// never replaced or removed: a merge only adds, and lists what it held back.
//
// db: the open library (its changes stay in memory until the host saves them),
// with the other library attached as "src". Nothing is remembered between
// calls: each one works out again what is still missing, so a merge can stop
// anywhere and be repeated.
import { chooseContent, chooseEvidence, copyTables, idSets, LEFT_OUT, sourceTables, within } from "./library-rows.js";
import { alike } from "./syllabus-points.js";
import { addMissingTables } from "./whiskers/private-append.js";
import { linkSchemeEntries } from "./whiskers/scheme-links.js";
import { shownReading } from "./whiskers/reconciliation.js";

const rows = (db, sql, params) => db.exec(sql, params)[0]?.values ?? [];
const value = (db, sql, params) => rows(db, sql, params)[0]?.[0];
const list = (ids) => "(" + [...ids].map(Number).join(",") + ")";
const has = (db, schema, table, column) => rows(db, `PRAGMA ${schema}.table_info("${table}")`).some((row) => !column || row[1] === column);
const group = (pairs) => {
  const found = new Map();
  for (const [key, item] of pairs) found.get(key)?.push(item) ?? found.set(key, [item]);
  return found;
};

// Attach the other library and bring this one's tables up to date (in memory).
export function openMerge(db, source, reference) {
  db.run("PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON; PRAGMA cache_size=-65536");
  db.run("ATTACH DATABASE ? AS src", [source]);
  for (const table of ["local_file", "file_content", "document", "document_identity", "paper", "paper_entry", "paper_document", "question"])
    if (!has(db, "src", table)) throw new Error("This is not a Peep library, or it was made by a version of Peep too old to merge. Open it in Peep and let it update first.");
  db.run("BEGIN IMMEDIATE");
  addMissingTables(db, reference);
  db.run("COMMIT");
  const known = new Set();
  copyTables({ copy: (name) => known.add(name) });
  for (const name of ["local_file", "file_content", "content_block", ...Object.keys(LEFT_OUT)]) known.add(name);
  const undecided = rows(db, "SELECT name FROM src.sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'").map(([name]) => name).filter((name) => !known.has(name));
  if (undecided.length) throw new Error(`This version of Peep does not know how to merge: ${undecided.join(", ")}. Update Peep first.`);
}

// board, code, year, series, component, variant and language as one key.
const identity = (columns) => columns.map((column) => `${column}`).join(" || char(31) || ");
const entryKey = (db, schema) => identity(["y.awarding_body", "y.code", "pe.exam_year", "pe.series_code", "pe.component_code", "pe.variant_code",
  has(db, schema, "paper_entry", "language") ? "pe.language" : "''"]);
const documentKey = (db, schema, t) => identity(["awarding_body", "syllabus_code", "exam_year", "series_code", "component", "variant"].map((name) => `${t}.${name}`)
  .concat(has(db, schema, "document_identity", "language") ? `${t}.language` : "''"));
const entries = (db, schema) => `SELECT pe.paper_id AS paper, pe.edition_id AS edition, ${entryKey(db, schema)} AS k, y.awarding_body || ' ' || y.code AS syllabus
  FROM ${schema}.paper_entry pe JOIN ${schema}.syllabus_edition e ON e.id = pe.edition_id JOIN ${schema}.syllabus y ON y.id = e.syllabus_id`;

// What each paper and document of the other library is to this one.
// units: work still to do. held: what only a person can decide.
export function planMerge(db) {
  db.run(`DROP TABLE IF EXISTS temp.same_; DROP TABLE IF EXISTS temp.here_; DROP TABLE IF EXISTS temp.there_; DROP TABLE IF EXISTS temp.identity_;
    CREATE TEMP TABLE same_ AS SELECT sd.id AS old, md.id AS new FROM src.document sd JOIN src.local_file sf ON sf.id = sd.file_id
      CROSS JOIN main.local_file mf ON mf.sha256 = sf.sha256 JOIN main.document md ON md.file_id = mf.id;
    CREATE UNIQUE INDEX temp.same_old ON same_(old);
    CREATE TEMP TABLE here_ AS ${entries(db, "main")}; CREATE INDEX temp.here_key ON here_(k);
    CREATE TEMP TABLE there_ AS ${entries(db, "src")};
    CREATE TEMP TABLE identity_ AS SELECT i.document_id AS document, ${documentKey(db, "main", "i")} AS k FROM main.document_identity i;
    CREATE INDEX temp.identity_key ON identity_(k, document)`);
  const same = new Map(rows(db, "SELECT old, new FROM temp.same_"));
  const documents = new Map(rows(db, `SELECT d.id, d.kind, d.original_filename, f.relative_path, f.byte_count, f.sha256 FROM src.document d JOIN src.local_file f ON f.id = d.file_id`)
    .map(([id, kind, name, path, bytes, sha256]) => [id, { id, kind, name, path, bytes, sha256 }]));
  const taken = new Set(rows(db, `SELECT d.id FROM src.document d JOIN src.local_file sf ON sf.id = d.file_id
    CROSS JOIN main.local_file mf ON mf.relative_path = sf.relative_path WHERE mf.sha256 <> sf.sha256`).map(([id]) => id));
  // A document of the same kind for the same paper or series, with other bytes.
  const rival = new Set(rows(db, `SELECT DISTINCT d.id FROM src.document d JOIN src.document_identity i ON i.document_id = d.id
    JOIN temp.identity_ h ON h.k = ${documentKey(db, "src", "i")} JOIN main.document m ON m.id = h.document AND m.kind = d.kind
      AND json_extract(m.metadata_json, '$.type') IS json_extract(d.metadata_json, '$.type')
    WHERE d.kind <> 'question_paper' AND d.id NOT IN (SELECT old FROM temp.same_)`).map(([id]) => id));
  // Known documents that serve a further syllabus in the other library.
  const wider = new Set(rows(db, `SELECT DISTINCT i.document_id FROM src.document_identity i JOIN temp.same_ s ON s.old = i.document_id
    WHERE NOT EXISTS (SELECT 1 FROM temp.identity_ h WHERE h.k = ${documentKey(db, "src", "i")} AND h.document = s.new)`).map(([id]) => id));

  const held = [], units = [], paired = [];
  const reason = (id) => taken.has(id) ? "a different file is already stored under its name"
    : rival.has(id) ? "this library has a different file for the same paper or series" : "";
  const papersOf = group(rows(db, "SELECT paper_id, document_id FROM src.paper_document"));
  const byDocument = group(rows(db, `SELECT DISTINCT p.paper_id, h.paper_id FROM src.paper_document p JOIN src.document d ON d.id = p.document_id AND d.kind = 'question_paper'
    JOIN temp.same_ s ON s.old = d.id JOIN main.paper_document h ON h.document_id = s.new`));
  const byEntry = group(rows(db, "SELECT DISTINCT t.paper, h.paper FROM temp.there_ t JOIN temp.here_ h ON h.k = t.k"));
  const extraEntries = group(rows(db, "SELECT t.paper, t.syllabus FROM temp.there_ t WHERE NOT EXISTS (SELECT 1 FROM temp.here_ h WHERE h.k = t.k)"));
  const counts = (schema) => new Map(rows(db, `SELECT paper_id, count(*) FROM ${schema}.question WHERE paper_id IS NOT NULL GROUP BY 1`));
  const theirs = counts("src"), ours = counts("main"), inPaper = new Set();
  for (const [paper] of rows(db, "SELECT id FROM src.paper ORDER BY id")) {
    const files = papersOf.get(paper) ?? [], questions = theirs.get(paper) ?? 0;
    files.forEach((id) => inPaper.add(id));
    const matches = new Set([...byDocument.get(paper) ?? [], ...byEntry.get(paper) ?? []]);
    const title = documents.get(files.find((id) => documents.get(id).kind === "question_paper") ?? files[0])?.name ?? "Paper " + paper;
    if (!matches.size) {
      const problem = files.filter((id) => !same.has(id)).map(reason).find(Boolean);
      if (problem) held.push({ title, reason: problem });
      else units.push({ key: "p" + paper, paper, documents: files, fresh: files.filter((id) => !same.has(id)), questions });
      continue;
    }
    if (matches.size > 1) { held.push({ title, reason: "it matches more than one paper in this library" }); continue; }
    if (!byDocument.has(paper)) { held.push({ title, reason: "this library has a different file for the same paper" }); continue; }
    const into = [...matches][0], fresh = [];
    for (const id of files) {
      if (same.has(id)) continue;
      const problem = reason(id);
      if (problem) held.push({ title: documents.get(id).name, reason: problem }); else fresh.push(id);
    }
    const syllabuses = extraEntries.get(paper) ?? [], adopt = questions > 0 && !ours.get(into);
    paired.push([paper, into]);
    if (fresh.length || syllabuses.length || adopt || files.some((id) => wider.has(id)))
      units.push({ key: "p" + paper, paper, into, adopt, documents: files.filter((id) => same.has(id) || fresh.includes(id)), fresh, entries: syllabuses.length, questions: adopt ? questions : 0 });
  }
  for (const { id, name } of documents.values()) {
    if (inPaper.has(id) || (same.has(id) && !wider.has(id))) continue;
    const problem = same.has(id) ? "" : reason(id);
    if (problem) held.push({ title: name, reason: problem });
    else units.push({ key: "d" + id, documents: [id], fresh: same.has(id) ? [] : [id], questions: 0 });
  }
  // Topic lists this library lacks, or holds without topics.
  const syllabuses = has(db, "src", "syllabus_node") ? rows(db, `SELECT e.id FROM src.syllabus_edition e JOIN src.syllabus y ON y.id = e.syllabus_id
    WHERE EXISTS (SELECT 1 FROM src.syllabus_node n WHERE n.edition_id = e.id) AND NOT EXISTS (SELECT 1 FROM main.syllabus my
      JOIN main.syllabus_edition me ON me.syllabus_id = my.id JOIN main.syllabus_node mn ON mn.edition_id = me.id
      WHERE my.awarding_body = y.awarding_body AND my.code = y.code AND me.first_exam_year = e.first_exam_year
        AND me.last_exam_year = e.last_exam_year AND me.publication_version = e.publication_version)`) : [];
  units.unshift(...syllabuses.map(([edition]) => ({ key: "s" + edition, edition, documents: [], fresh: [], questions: 0 })));
  return { units, held, paired, documents, same };
}

// The revision a question shows (as readQuestions chooses it).
const shown = (schema, q) => `coalesce(${q}.active_revision_id, (SELECT r.id FROM ${schema}.question_revision r WHERE r.question_id = ${q}.id
      AND r.review_state IN ('approved', 'draft') ORDER BY r.review_state = 'approved' DESC, r.revision_number DESC LIMIT 1))`;
function pairPapers(db, paired) {
  db.run("DROP TABLE IF EXISTS temp.pair_; CREATE TEMP TABLE pair_ (old INTEGER PRIMARY KEY, new INTEGER)");
  for (let i = 0; i < paired.length; i += 500)
    db.run(`INSERT INTO temp.pair_ VALUES ${paired.slice(i, i + 500).map(([old, now]) => `(${Number(old)},${Number(now)})`)}`);
}

// A person's open flags and standing checks, for questions both libraries hold.
// One already here is known by its question and time, also once it was resolved
// or withdrawn. A check says a reading is right, so it needs the same reading
// here; a flag comes without its reading when that differs.
// theirs: the other library, opened by itself. differ: checks left out.
function findNotes(db, theirs) {
  const from = `FROM temp.pair_ k JOIN src.question sq ON sq.paper_id = k.old JOIN main.question mq ON mq.paper_id = k.new AND mq.source_key = sq.source_key`;
  const same = (old, now) => { try { return old != null && now != null && shownReading(theirs, old) === shownReading(db, now); } catch { return false; } };
  const flags = !has(db, "src", "question_flag") ? [] : rows(db, `SELECT mq.id, f.revision_id, ${shown("main", "mq")}, f.view, f.note, f.created_at ${from}
    JOIN src.question_flag f ON f.question_id = sq.id WHERE f.resolved_at IS NULL AND NOT EXISTS (SELECT 1 FROM main.question_flag m
      WHERE m.question_id = mq.id AND m.created_at = f.created_at AND m.view = f.view AND m.note = f.note) ORDER BY f.id`)
    .map(([question, old, now, ...rest]) => [question, same(old, now) ? now : null, ...rest]);
  const checks = !has(db, "src", "question_check") ? [] : rows(db, `SELECT mq.id, c.revision_id, ${shown("main", "mq")}, max(c.created_at) ${from}
    JOIN src.question_check c ON c.question_id = sq.id WHERE c.withdrawn_at IS NULL AND NOT EXISTS (SELECT 1 FROM main.question_check m
      WHERE m.question_id = mq.id AND (m.created_at = c.created_at OR (m.withdrawn_at IS NULL AND m.revision_id = ${shown("main", "mq")})))
    GROUP BY mq.id, c.revision_id`);
  const right = checks.filter(([, old, now]) => same(old, now));
  return { flags, checks: right.map(([question, , now, created]) => [question, now, created]), differ: checks.length - right.length };
}

// Add those notes, once the papers are in.
export function mergeNotes(db, theirs) {
  pairPapers(db, planMerge(db).paired);
  const { flags, checks, differ } = findNotes(db, theirs);
  db.run("BEGIN IMMEDIATE");
  for (const flag of flags) db.run("INSERT INTO main.question_flag (question_id, revision_id, view, note, created_at) VALUES (?, ?, ?, ?, ?)", flag);
  for (const check of checks) db.run("INSERT INTO main.question_check (question_id, revision_id, created_at) VALUES (?, ?, ?)", check);
  db.run("COMMIT");
  return { flags: flags.length, checks: checks.length, differ };
}

// The preview: what a merge would add, keep and hold back.
export function previewMerge(db, theirs, report = () => {}) {
  report("Comparing papers and documents");
  const { units, held, paired, documents, same } = planMerge(db);
  report("Comparing questions");
  const sum = (count) => units.reduce((total, unit) => total + count(unit), 0);
  // Questions both libraries hold: is what they show the same text?
  pairPapers(db, paired);
  const text = (schema, q) => `(SELECT group_concat(plain_text, char(10)) FROM (SELECT b.plain_text FROM ${schema}.question_part p JOIN ${schema}.content_block b ON b.part_id = p.id
    WHERE p.revision_id = ${shown(schema, q)}
    ORDER BY p.part_path, b.choice_id, b.position))`;
  const [different, papers] = rows(db, `SELECT count(*), count(DISTINCT sq.paper_id) FROM temp.pair_ k JOIN src.question sq ON sq.paper_id = k.old
    JOIN main.question mq ON mq.paper_id = k.new AND mq.source_key = sq.source_key WHERE ${text("src", "sq")} IS NOT ${text("main", "mq")}`)[0];
  const absent = value(db, `SELECT count(*) FROM temp.pair_ k JOIN src.question sq ON sq.paper_id = k.old
    WHERE EXISTS (SELECT 1 FROM main.question WHERE paper_id = k.new) AND NOT EXISTS (SELECT 1 FROM main.question mq WHERE mq.paper_id = k.new AND mq.source_key = sq.source_key)`);
  const glyphs = has(db, "src", "glyph_assignment") ? rows(db, `SELECT count(*) FILTER (WHERE m.key IS NULL), count(*) FILTER (WHERE m.text <> g.text)
    FROM src.glyph_assignment g LEFT JOIN main.glyph_assignment m ON m.key = g.key`)[0] : [0, 0];
  // Flags and checks: those on papers held by both, and those that come with new papers.
  const notes = findNotes(db, theirs), arriving = list(units.filter((unit) => unit.paper && (!unit.into || unit.adopt)).map((unit) => unit.paper));
  const coming = (table, open) => has(db, "src", table) ? value(db, `SELECT count(*) FROM src.${table} n JOIN src.question q ON q.id = n.question_id WHERE n.${open} IS NULL AND q.paper_id IN ${arriving}`) : 0;
  const left = Object.entries(LEFT_OUT).filter(([name, label]) => label && !["question_flag", "question_check"].includes(name) && has(db, "src", name) && value(db, `SELECT EXISTS (SELECT 1 FROM src."${name}")`)).map(([, label]) => label);
  const registered = new Map(rows(db, "SELECT d.id, f.relative_path FROM main.document d JOIN main.local_file f ON f.id = d.file_id"));
  const fresh = units.flatMap((unit) => unit.fresh);
  return { units: units.length, held, left, flags: notes.flags.length + coming("question_flag", "resolved_at"), checks: notes.checks.length + coming("question_check", "withdrawn_at"),
    add: { papers: units.filter((unit) => unit.paper && !unit.into).length, questions: sum((unit) => unit.questions), documents: fresh.length,
      entries: sum((unit) => unit.entries ?? 0), syllabuses: units.filter((unit) => unit.edition).length, glyphs: units.length ? glyphs[0] : 0 },
    same: { papers: paired.length, documents: same.size }, different, differentPapers: papers, absent, glyphsDiffer: glyphs[1],
    // Originals: of new documents, and of known ones this library may have lost.
    originals: fresh.map((id) => documents.get(id)).map(({ path, sha256, bytes }) => ({ path, sha256, bytes })),
    known: [...same].map(([old, now]) => ({ path: documents.get(old).path, into: registered.get(now), sha256: documents.get(old).sha256, bytes: documents.get(old).bytes })) };
}

// The table each column refers to by row ID, from the declared foreign keys. A
// composite key is followed to the ID it stands for.
function references(db) {
  const keys = new Map(), found = new Map();
  const keysOf = (table) => keys.get(table) ?? keys.set(table, rows(db, `PRAGMA main.foreign_key_list("${table}")`).map((row) => ({ parent: row[2], from: row[3], to: row[4] ?? "id" }))).get(table);
  function target(table, column) {
    const name = table + "." + column;
    if (found.has(name)) return found.get(name);
    found.set(name, null);
    for (const { parent, from, to } of keysOf(table)) {
      if (from !== column) continue;
      const result = to === "id" ? parent : target(parent, to);
      if (result) { found.set(name, result); break; }
    }
    return found.get(name);
  }
  return target;
}

const SETS = ["paper_", "document_", "question_", "revision_", "part_", "block_", "object_", "resource_", "scheme_", "entry_", "run_", "edition_", "node_", "newnode_",
  "crosswalk_", "tag_", "derivation_", "region_", "asset_", "file_", "known_", "unit_"];
// Rows kept only with a record this merge adds; a known record keeps its own.
const WITH_NEW = { file_content: ["file_id", "local_file"], document_occurrence: ["document_id", "document"], document_cover_code: ["document_id", "document"] };

// Add some units in one transaction. Returns the changed documents and the
// figures kept as files, which the host copies before it saves.
function addUnits(db, units, target) {
  const run = (sql, params) => db.run(sql, params);
  const set = idSets(db), present = sourceTables(db);
  for (const name of SETS) { run(`CREATE TEMP TABLE IF NOT EXISTS "${name}" (id INTEGER PRIMARY KEY)`); run(`DELETE FROM temp."${name}"`); }
  for (const [name] of rows(db, "SELECT name FROM temp.sqlite_schema WHERE type='table' AND name LIKE 'map\\_%' ESCAPE '\\'")) run(`DROP TABLE temp."${name}"`);
  const mapped = new Set();
  const map = (table) => { if (!mapped.has(table)) { mapped.add(table); run(`CREATE TEMP TABLE "map_${table}" (old INTEGER PRIMARY KEY, new INTEGER NOT NULL, fresh INTEGER NOT NULL)`); } };
  // Rows both libraries hold. query: [their ID, our ID].
  const match = (table, query) => { map(table); run(`INSERT OR IGNORE INTO temp."map_${table}" SELECT old, new, 0 FROM (${query})`); };
  const from = (values) => `SELECT column1 FROM (VALUES ${[...values].map((id) => `(${Number(id)})`)})`;
  const put = (name, ids) => { for (let i = 0; i < ids.length; i += 400) set(name, from(ids.slice(i, i + 400))); };

  put("paper_", units.filter((unit) => unit.paper && !unit.into).map((unit) => unit.paper));
  put("known_", units.filter((unit) => unit.into).map((unit) => unit.paper));
  put("unit_", units.flatMap((unit) => unit.documents));
  put("document_", units.flatMap((unit) => unit.fresh));
  const adopting = units.filter((unit) => unit.adopt).map((unit) => unit.paper);
  set("question_", `SELECT id FROM src.question WHERE paper_id IN (SELECT id FROM temp.paper_) OR paper_id IN ${list(adopting)}`);
  match("paper", units.filter((unit) => unit.into).map((unit) => `SELECT ${Number(unit.paper)} AS old, ${Number(unit.into)} AS new`).join(" UNION ALL ") || "SELECT 0 AS old, 0 AS new WHERE 0");

  // A known mark scheme that already has a reading here keeps only that one.
  chooseContent({ set, present, withoutSchemes: `SELECT m.id FROM src.mark_scheme m JOIN src.extraction_run r ON r.id = m.extraction_run_id
    JOIN temp.same_ s ON s.old = r.document_id JOIN main.extraction_run mr ON mr.document_id = s.new JOIN main.mark_scheme mm ON mm.extraction_run_id = mr.id` });

  // Syllabuses and editions by what is printed; topics by their address. Peep
  // may have made that up, so the label must agree too, or without one the wording.
  const missingEntry = `EXISTS (SELECT 1 FROM temp.there_ x WHERE x.paper = t.paper_id AND x.edition = t.edition_id AND NOT EXISTS (SELECT 1 FROM temp.here_ h WHERE h.k = x.k))`;
  set("edition_", `SELECT edition_id FROM src.paper_entry WHERE paper_id IN (SELECT id FROM temp.paper_)
    UNION SELECT t.edition_id FROM src.paper_entry t WHERE t.paper_id IN (SELECT id FROM temp.known_) AND ${missingEntry}
    UNION SELECT edition_id FROM src.series_document WHERE document_id IN (SELECT id FROM temp.unit_)`);
  put("edition_", units.filter((unit) => unit.edition).map((unit) => unit.edition));
  // The editions whose points the questions are tagged with; papers are filed under others.
  if (present.has("part_syllabus_tag")) set("edition_", `SELECT n.edition_id FROM temp.question_ k CROSS JOIN src.part_syllabus_tag t ON t.question_id = k.id
    JOIN src.syllabus_node n ON n.id = t.node_id WHERE t.review_state <> 'superseded'`);
  match("syllabus", "SELECT s.id AS old, m.id AS new FROM src.syllabus s JOIN main.syllabus m ON m.awarding_body = s.awarding_body AND m.code = s.code");
  match("syllabus_edition", `SELECT s.id AS old, m.id AS new FROM src.syllabus_edition s JOIN temp.map_syllabus y ON y.old = s.syllabus_id JOIN main.syllabus_edition m ON m.syllabus_id = y.new
    AND m.first_exam_year = s.first_exam_year AND m.last_exam_year = s.last_exam_year AND m.publication_version = s.publication_version WHERE s.id IN (SELECT id FROM temp.edition_)`);
  const twins = rows(db, `SELECT s.id, m.id, s.printed_label, m.printed_label, coalesce(s.outcome_text, s.title), coalesce(m.outcome_text, m.title)
    FROM src.syllabus_node s JOIN temp.map_syllabus_edition e ON e.old = s.edition_id JOIN main.syllabus_node m ON m.edition_id = e.new AND m.node_key = s.node_key`)
    .filter(([, , theirs, ours, said, says]) => theirs === ours && (ours != null || alike(said, says) > 0.6));
  map("syllabus_node");
  for (const [old, now] of twins) run(`INSERT INTO temp.map_syllabus_node VALUES (?, ?, 0)`, [old, now]);
  // An edition with topics here keeps its own list; one without takes the other's.
  set("newnode_", `SELECT id FROM src.syllabus_node WHERE edition_id IN (SELECT id FROM temp.edition_) AND edition_id NOT IN
    (SELECT e.old FROM temp.map_syllabus_edition e WHERE EXISTS (SELECT 1 FROM main.syllabus_node n WHERE n.edition_id = e.new))`);
  set("node_", "SELECT id FROM temp.newnode_ UNION SELECT old FROM temp.map_syllabus_node");
  set("document_", "SELECT document_id FROM src.syllabus_edition WHERE id IN (SELECT id FROM temp.edition_) AND id NOT IN (SELECT old FROM temp.map_syllabus_edition)");
  chooseEvidence({ set, present, newDocuments: "SELECT id FROM temp.document_ WHERE id NOT IN (SELECT old FROM temp.same_)" });

  match("document", "SELECT old, new FROM temp.same_");
  set("file_", "SELECT file_id FROM src.document WHERE id IN (SELECT id FROM temp.unit_)");
  match("local_file", "SELECT s.id AS old, m.id AS new FROM temp.file_ k JOIN src.local_file s ON s.id = k.id CROSS JOIN main.local_file m ON m.sha256 = s.sha256");
  match("concept", "SELECT s.id AS old, m.id AS new FROM src.concept s JOIN main.concept m ON m.concept_key = s.concept_key");
  match("assessment_format", "SELECT s.id AS old, m.id AS new FROM src.assessment_format s JOIN main.assessment_format m ON m.format_key = s.format_key AND m.format_revision = s.format_revision");
  match("derivation_run", `SELECT s.id AS old, min(m.id) AS new FROM temp.derivation_ k JOIN src.derivation_run s ON s.id = k.id JOIN main.derivation_run m ON m.created_at = s.created_at
    AND m.purpose = s.purpose AND m.producer_kind = s.producer_kind AND m.producer_ref = s.producer_ref AND m.model_ref IS s.model_ref
    AND m.prompt_sha256 IS s.prompt_sha256 AND m.configuration_json = s.configuration_json GROUP BY s.id`);

  match("extraction_run", `SELECT s.id AS old, min(m.id) AS new FROM temp.run_ k JOIN src.extraction_run s ON s.id = k.id JOIN temp.same_ d ON d.old = s.document_id
    JOIN main.extraction_run m ON m.document_id = d.new AND m.importer_name = s.importer_name AND m.importer_version = s.importer_version
      AND m.started_at = s.started_at AND m.components_json = s.components_json AND m.configuration_json = s.configuration_json GROUP BY s.id`);

  const calls = [], copy = (table, where, options = {}) => { if (present.has(table)) calls.push({ table, where, ...options }); };
  for (const [table, column, name] of [["local_file", "id", "file_"], ["file_content", "file_id", "asset_"], ["content_block", "id", "block_"]]) copy(table, within(column, name));
  copyTables({ only: { series_document: within("edition_id", "edition_") }, copy(table, where, options) {
    // Machine alignment records may name rows inside their JSON; they are made again.
    if (table === "mark_scheme_alignment") return;
    // A known document may gain an identity, a page or a series, never lose one.
    if (table === "document_identity") where = `${where} OR ${within("document_id", "unit_")}`;
    if (table === "series_document") where = `(${where}) OR (${within("document_id", "unit_")} AND ${within("edition_id", "edition_")})`;
    copy(table, where, { ...options, ignore: options?.ignore || ["document_identity", "document_page", "series_document", "paper_document", "syllabus_node_concept"].includes(table) });
  } });
  copy("paper_document", `(${within("paper_id", "known_")} OR ${within("paper_id", "paper_")}) AND ${within("document_id", "unit_")}`, { ignore: true });
  copy("paper_entry", `${within("paper_id", "known_")} AND ${missingEntry}`);

  // New IDs first, so rows can refer to each other in any order.
  const info = new Map();
  for (const { table, where } of calls) {
    if (info.has(table)) continue;
    const own = new Set(rows(db, `PRAGMA src.table_info("${table}")`).map((row) => row[1]));
    const all = rows(db, `PRAGMA main.table_info("${table}")`), keyed = all.some((row) => row[1] === "id" && row[5] === 1);
    info.set(table, { keyed, columns: all.map((row) => row[1]).filter((column) => own.has(column)) });
    if (!keyed) continue;
    map(table);
    run(`INSERT INTO temp."map_${table}" SELECT t.id, (SELECT coalesce(max(id), 0) FROM main."${table}") + row_number() OVER (ORDER BY t.id), 1
      FROM src."${table}" t WHERE (${where}) AND t.id NOT IN (SELECT old FROM temp."map_${table}")`);
  }
  // Checked when the transaction ends. A reference to a row that was not copied
  // becomes -1 and fails there, so a gap can never be saved.
  run("PRAGMA defer_foreign_keys=ON");
  for (const { table, where, changes = {}, ignore } of calls) {
    const { keyed, columns } = info.get(table);
    const cells = columns.map((column) => {
      const cell = changes[column] ?? `t."${column}"`, parent = keyed && column === "id" ? table : target(table, column);
      if (!parent) return cell;
      map(parent);
      return `CASE WHEN (${cell}) IS NOT NULL THEN coalesce((SELECT new FROM temp."map_${parent}" WHERE old = (${cell})), -1) END`;
    });
    const [column, parent] = WITH_NEW[table] ?? [];
    const extra = keyed ? ` AND t.id IN (SELECT old FROM temp."map_${table}" WHERE fresh)` : column ? ` AND t."${column}" IN (SELECT old FROM temp."map_${parent}" WHERE fresh)` : "";
    run(`INSERT ${ignore ? "OR IGNORE " : ""}INTO main."${table}" (${columns.map((name) => `"${name}"`)}) SELECT ${cells} FROM src."${table}" t WHERE (${where})${extra}`);
  }
  // Answers and questions that did not arrive together are linked by label.
  for (const unit of units)
    if (unit.into ? unit.fresh.length || unit.adopt : unit.paper && unit.fresh.length < unit.documents.length)
      linkSchemeEntries(db, unit.into ?? value(db, "SELECT new FROM temp.map_paper WHERE old = ?", [unit.paper]));

  const documents = rows(db, `SELECT new FROM temp.map_document WHERE old IN (SELECT id FROM temp.document_ UNION SELECT id FROM temp.unit_)
    UNION SELECT document_id FROM main.paper_document WHERE paper_id IN ${list(units.map((unit) => unit.into).filter(Boolean))}`).map(([id]) => id);
  const figures = rows(db, `SELECT f.relative_path, f.sha256, f.byte_count FROM temp.map_local_file m JOIN src.local_file f ON f.id = m.old
    WHERE m.old IN (SELECT id FROM temp.asset_) AND m.old NOT IN (SELECT file_id FROM src.file_content)`).map(([path, sha256, bytes]) => ({ path, sha256, bytes }));
  return { documents, figures };
}

// Add units until about `limit` bytes of pages have changed. skip: units that
// failed before. Returns what was added, for one save, and how many units remain.
export function mergeSome(db, { skip = [], limit, report = () => {} }) {
  const plan = planMerge(db), target = references(db), skipped = new Set(skip);
  const queue = plan.units.filter((unit) => !skipped.has(unit.key)), waiting = queue.length;
  const documents = new Set(), figures = new Map(), failed = [], added = { papers: 0, questions: 0, documents: 0, entries: 0, syllabuses: 0 };
  const attempt = (units) => {
    db.run("BEGIN IMMEDIATE");
    try {
      const result = addUnits(db, units, target);
      // Documents added here (a syllabus with its topics) are known from now on.
      db.run("INSERT OR IGNORE INTO temp.same_ SELECT old, new FROM temp.map_document WHERE new IN (SELECT id FROM main.document)");
      db.run("COMMIT");
      result.documents.forEach((id) => documents.add(id));
      result.figures.forEach((figure) => figures.set(figure.path, figure));
      for (const unit of units) {
        if (unit.edition) added.syllabuses++; else if (unit.paper && !unit.into) added.papers++;
        added.questions += unit.questions; added.documents += unit.fresh.length; added.entries += unit.entries ?? 0;
      }
    } catch (error) {
      try { db.run("ROLLBACK"); } catch { /* A failed commit may have ended it. */ }
      if (error.name === "LibraryChanged") throw error;
      // One paper that does not fit must not stop the rest.
      if (units.length > 1) for (const unit of units) attempt([unit]);
      else failed.push({ key: units[0].key, title: plan.documents.get(units[0].fresh[0] ?? units[0].documents[0])?.name ?? "Topic list", reason: /CONSTRAINT/.test(error.message) ? "its records are damaged or incomplete in the other library" : error.message });
    }
  };
  let at = 0;
  while (at < queue.length && db.changedBytes() < limit) {
    attempt(queue.slice(at, at += 25));
    report({ done: Math.min(at, waiting), waiting });
  }
  return { documents: [...documents], figures: [...figures.values()], failed, added, remaining: Math.max(0, queue.length - at) };
}
