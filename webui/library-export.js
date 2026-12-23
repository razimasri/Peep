// Export part of a library: a new database holding only the rows the chosen
// syllabuses need, streamed with its figures and (optionally) originals into a
// ZIP of an ordinary library folder. Host-neutral: the browser worker
// (library-export-worker.js) and the Hosted server (tools/hosted/export-worker.mjs)
// supply the files. Nothing is ever copied whole and then deleted.
import { ZipWriter, crc32 } from "./zip-writer.js";

// Documents that may be shared. Everything else a chosen syllabus owns
// (confidential instructions, notices, archives, unidentified files) stays out:
// roadmap/materials.md keeps restricted material out of exports by default.
const SHARED = ["question_paper", "mark_scheme", "examiner_report", "grade_threshold", "erratum", "syllabus", "pre_release_material"];
// Resources: inserts, transcripts and confirmed recordings only.
const RESOURCES = ["in", "qr", "sf", "su"];

// Tables that are never copied, and why. A table named neither here nor in
// copyRows stops the export: new tables need a decision, not a default.
const LEFT_OUT = {
  human_correction: "Debugger corrections and page captures",
  question_flag: "Flags and their notes",
  question_check: "“Looks right” checks",
  document_import_batch: "Syllabus reading files, with their reviewer and AI endpoint",
  document_import_source: "", syllabus_node_projection: "",
  whiskers_job: "Update failure messages",
  library_listing: "", // Derived; Peep builds it again.
};

const quote = value => "'" + String(value).replaceAll("'", "''") + "'";

// { syllabuses: [[board, code]…], from, to, originals }, checked: it reaches SQL.
export function checkSelection({ syllabuses, from, to, originals } = {}) {
  if (!Array.isArray(syllabuses) || !syllabuses.length || syllabuses.length > 2000 ||
      syllabuses.some(pair => !Array.isArray(pair) || pair.length !== 2 || pair.some(value => typeof value !== "string" || !value || value.length > 200 || value.includes("\0"))))
    throw new Error("Choose at least one syllabus.");
  const year = (value, open) => {
    if (value == null || value === open) return open;
    if (!Number.isInteger(value) || value < 1900 || value > 2200) throw new Error("Enter exam years as four digits.");
    return value;
  };
  const range = { from: year(from, 0), to: year(to, 9999) };
  if (range.from > range.to) throw new Error("The first exam year is after the last.");
  return { syllabuses, ...range, originals: Boolean(originals) };
}

const chosen = ({ syllabuses }, board, code) =>
  `(${board}, ${code}) IN (VALUES ${syllabuses.map(pair => `(${pair.map(quote).join(",")})`).join(",")})`;
const years = ({ from, to }, column) => `${column} BETWEEN ${from} AND ${to}`;
const editionsOf = (s, selection) => `SELECT e.id FROM ${s}.syllabus_edition e JOIN ${s}.syllabus y ON y.id = e.syllabus_id
  WHERE ${chosen(selection, "y.awarding_body", "y.code")}`;
const papersOf = (s, selection) => `SELECT DISTINCT pe.paper_id AS id FROM ${s}.paper_entry pe
  WHERE pe.edition_id IN (${editionsOf(s, selection)}) AND ${years(selection, "pe.exam_year")}`;
// Every document of those papers, series and editions, shareable or not.
const documentsOf = (s, selection, papers) => `SELECT document_id AS id FROM ${s}.paper_document WHERE paper_id IN (${papers})
  UNION SELECT i.document_id FROM ${s}.document_identity i
    WHERE ${chosen(selection, "i.awarding_body", "i.syllabus_code")} AND ${years(selection, "i.exam_year")}
  UNION SELECT sd.document_id FROM ${s}.series_document sd
    WHERE sd.edition_id IN (${editionsOf(s, selection)}) AND ${years(selection, "sd.exam_year")}
  UNION SELECT e.document_id FROM ${s}.syllabus_edition e WHERE e.document_id IS NOT NULL
    AND e.id IN (${editionsOf(s, selection)}) AND e.first_exam_year <= ${selection.to} AND e.last_exam_year >= ${selection.from}`;
const shareable = `(d.kind IN (${SHARED.map(quote)}) OR
  (d.kind = 'resource' AND json_extract(d.metadata_json, '$.type') IN (${RESOURCES.map(quote)})))`;

const rows = (db, sql, params) => db.exec(sql, params)[0]?.values ?? [];
const value = (db, sql, params) => rows(db, sql, params)[0]?.[0];

// The syllabuses a library can export, with their papers and exam years.
export function exportChoices(db) {
  const found = new Map();
  for (const [board, code, title, qualification, papers, first, last] of rows(db, `
      SELECT y.awarding_body, y.code, y.title, y.qualification, count(DISTINCT pe.paper_id), min(pe.exam_year), max(pe.exam_year)
      FROM syllabus y JOIN syllabus_edition e ON e.syllabus_id = y.id JOIN paper_entry pe ON pe.edition_id = e.id
      GROUP BY y.id ORDER BY y.awarding_body, y.code`))
    found.set(JSON.stringify([board, code]), { board, code, title, qualification, papers, first, last });
  // Syllabuses known only from reports, thresholds or other sources so far.
  for (const [board, code, first, last] of rows(db, `SELECT awarding_body, syllabus_code, min(exam_year), max(exam_year)
      FROM document_identity GROUP BY 1, 2`)) {
    const key = JSON.stringify([board, code]);
    if (!found.has(key)) found.set(key, { board, code, title: "", qualification: "", papers: 0, first, last });
  }
  const order = ({ board, qualification, code }) => [board, qualification || "\uffff", code].join("\n");
  return [...found.values()].sort((a, b) => order(a) < order(b) ? -1 : 1);
}

// What an export would hold, from the open library. Counts and the originals'
// size are exact; the size of questions and figures is a share of the database,
// because measuring it would read every chosen question.
export function exportSummary(db, request, databaseBytes) {
  const selection = checkSelection(request);
  const papers = papersOf("main", selection);
  const [questions, all] = rows(db, `SELECT (SELECT count(*) FROM question WHERE paper_id IN (${papers})), (SELECT count(*) FROM question)`)[0];
  const documents = documentsOf("main", selection, papers);
  const [count, bytes] = rows(db, `SELECT count(*), coalesce(sum(f.byte_count), 0) FROM document d JOIN local_file f ON f.id = d.file_id
    WHERE d.id IN (${documents}) AND ${shareable}`)[0];
  return { papers: value(db, `SELECT count(*) FROM (${papers})`), questions, documents: count, originalBytes: bytes,
    databaseBytes: all ? Math.round(databaseBytes * questions / all) : 0,
    restricted: rows(db, `SELECT d.kind, count(*) FROM document d WHERE d.id IN (${documents}) AND NOT ${shareable} GROUP BY d.kind`) };
}

// Text that names a place on someone's computer. A folder name may hold spaces,
// so a match runs to the line's last slash; a text that begins with one goes whole.
const LOCAL_PATH = /(?:file:\/\/\/?|(?<![A-Za-z0-9.:\/])\/(?=(?:home|Users|mnt|media|tmp|var|root|opt|srv|data|libraries|Volumes|run|workspace)\/)|\b[A-Za-z]:[\\/](?=[^\\/])|\\\\(?=[\w.-]+\\))(?:[^"'<>|\n]*[\\/])?[^"'\s<>|)\]]*/g;
function withoutPaths(node) {
  if (typeof node === "string") {
    const cleaned = node.replace(LOCAL_PATH, "[local path removed]");
    return cleaned.startsWith("[local path removed]") && !node.startsWith("[local") ? "[local path removed]" : cleaned;
  }
  if (Array.isArray(node)) return node.map(withoutPaths);
  if (node && typeof node === "object") return Object.fromEntries(Object.entries(node).map(([key, item]) => [key, withoutPaths(item)]));
  return node;
}
// A derivation run's settings may also name the AI server it was sent to.
function withoutEndpoints(node) {
  if (typeof node === "string") return node.replace(/\b(?:https?|wss?):\/\/[^"'\s<>]+/gi, "[address removed]");
  if (Array.isArray(node)) return node.map(withoutEndpoints);
  if (node && typeof node === "object") return Object.fromEntries(Object.entries(node)
    .filter(([key]) => !/endpoint|host|url|address|api_?key|token$|secret|password|user|session/i.test(key)).map(([key, item]) => [key, withoutEndpoints(item)]));
  return node;
}
// Operational text only. Question and answer text is never touched: a computer
// science paper may well print a path.
const OPERATIONAL = [["extraction_run", "configuration_json"], ["extraction_run", "diagnostics_json"], ["document", "metadata_json"],
  ["document_occurrence", "identification_json"], ["derivation_run", "configuration_json"], ["mark_scheme_alignment", "inputs_json"],
  ["mark_scheme_alignment", "result_json"]];
const SUSPECT = ["%file:/%", "%/home/%", "%/Users/%", "%/mnt/%", "%/media/%", "%/tmp/%", "%/var/%", "%/root/%", "%/opt/%", "%/srv/%",
  "%/data/%", "%/libraries/%", "%/Volumes/%", "%/run/%", "%/workspace/%", "%:\\%", "%:/%", "%\\\\%"];

// out: an empty Database that writes to temporary storage. source: the name of
// an open Database on the library (sqlite.js), attached for reading.
function copyRows(out, source, schema, selection, reference, report) {
  const run = (sql, params) => out.run(sql, params);
  reference.run(schema);
  const definitions = type => rows(reference, `SELECT name, sql FROM sqlite_schema WHERE sql IS NOT NULL AND type IN (${type}) ORDER BY rowid`);
  run("PRAGMA foreign_keys=OFF; PRAGMA cache_size=-65536; PRAGMA trusted_schema=OFF; PRAGMA synchronous=OFF");
  // Text removed below must not survive in a page's unused bytes.
  run("PRAGMA secure_delete=ON");
  run("ATTACH DATABASE ? AS src", [source]);
  const present = new Set(rows(out, "SELECT name FROM src.sqlite_schema WHERE type='table'").map(([name]) => name));
  run("BEGIN");
  for (const [, sql] of definitions("'table','view'")) run(sql);

  const copied = new Set();
  // Rows of one table, by ID where it has one so the source is read in order.
  // changes: { column: expression } for the few columns that are not copied as they are.
  function copy(name, where, { changes = {}, ignore = false } = {}) {
    copied.add(name);
    if (!present.has(name)) return 0;
    const own = new Set(rows(out, `PRAGMA src.table_info("${name}")`).map(row => row[1]));
    const columns = rows(out, `PRAGMA main.table_info("${name}")`).map(row => row[1]).filter(column => own.has(column));
    run(`INSERT ${ignore ? "OR IGNORE " : ""}INTO main."${name}" (${columns.map(column => `"${column}"`)})
      SELECT ${columns.map(column => changes[column] ?? `t."${column}"`)} FROM src."${name}" t WHERE ${where}`);
    return out.getRowsModified();
  }
  const set = (name, sql) => run(`CREATE TEMP TABLE IF NOT EXISTS "${name}" (id INTEGER PRIMARY KEY); 
    WITH chosen_(id) AS (${sql}) INSERT OR IGNORE INTO temp."${name}" SELECT id FROM chosen_ WHERE id IS NOT NULL`);
  const within = (column, name) => `t."${column}" IN (SELECT id FROM temp."${name}")`;
  const has = (name, sql) => present.has(name) ? sql : "SELECT NULL WHERE 0";

  report({ label: "Choosing papers and documents", value: 0, max: 1 });
  set("paper_", papersOf("src", selection));
  const all = documentsOf("src", selection, "SELECT id FROM temp.paper_");
  set("document_", `SELECT d.id FROM src.document d WHERE d.id IN (${all}) AND ${shareable}`);
  const restricted = rows(out, `SELECT d.kind, count(*) FROM src.document d WHERE d.id IN (${all}) AND NOT ${shareable} GROUP BY d.kind`);
  set("question_", "SELECT id FROM src.question WHERE paper_id IN (SELECT id FROM temp.paper_)");

  // The revision each question shows (as readQuestions chooses it), and the
  // other reading the Peep / LLM switch offers. Older revisions stay behind.
  set("revision_", `SELECT coalesce(q.active_revision_id,
      (SELECT id FROM src.question_revision WHERE question_id = q.id AND review_state = 'approved' ORDER BY revision_number DESC LIMIT 1),
      (SELECT id FROM src.question_revision WHERE question_id = q.id AND review_state = 'draft' ORDER BY revision_number DESC LIMIT 1))
    FROM src.question q JOIN temp.question_ k ON k.id = q.id`);
  set("revision_", `SELECT max(r.id) FROM temp.question_ k JOIN src.question_revision r ON r.question_id = k.id
    JOIN src.derivation_run d ON d.id = r.derivation_run_id
    WHERE d.producer_kind = 'ai' AND r.review_state NOT IN ('rejected','superseded') GROUP BY k.id`);
  set("revision_", `SELECT max(r.id) FROM temp.revision_ v JOIN src.question_revision s ON s.id = v.id AND s.derivation_run_id IS NOT NULL
    JOIN src.question_revision r ON r.question_id = s.question_id AND r.extraction_run_id IS NOT NULL AND r.derivation_run_id IS NULL
    WHERE r.review_state NOT IN ('rejected','superseded') GROUP BY s.question_id`);
  set("part_", "SELECT p.id FROM temp.revision_ v JOIN src.question_part p ON p.revision_id = v.id");
  set("block_", "SELECT b.id FROM temp.part_ p JOIN src.content_block b ON b.part_id = p.id");
  set("object_", has("native_object", "SELECT o.id FROM temp.block_ b JOIN src.native_object o ON o.block_id = b.id"));
  set("resource_", "SELECT id FROM src.paper_resource WHERE paper_id IN (SELECT id FROM temp.paper_)");

  // Mark schemes: the latest reading of each included document, and any an
  // included part is linked to.
  set("scheme_", `SELECT max(m.id) FROM src.mark_scheme m JOIN src.extraction_run r ON r.id = m.extraction_run_id
      WHERE r.document_id IN (SELECT id FROM temp.document_) GROUP BY r.document_id
    UNION SELECT m.id FROM src.mark_scheme m WHERE m.authored_revision_id IN (SELECT id FROM temp.revision_)
    UNION SELECT e.scheme_id FROM temp.part_ p JOIN src.part_mark_entry l ON l.part_id = p.id JOIN src.mark_entry e ON e.id = l.entry_id`);
  set("entry_", "SELECT e.id FROM temp.scheme_ s JOIN src.mark_entry e ON e.scheme_id = s.id");
  // Runs behind that content, and each document's latest, which its status shows.
  set("run_", `SELECT extraction_run_id FROM src.question_revision WHERE id IN (SELECT id FROM temp.revision_) AND extraction_run_id IS NOT NULL
    UNION SELECT extraction_run_id FROM src.mark_scheme WHERE id IN (SELECT id FROM temp.scheme_) AND extraction_run_id IS NOT NULL
    UNION SELECT max(r.id) FROM temp.document_ d JOIN src.extraction_run r ON r.document_id = d.id GROUP BY d.id`);
  set("document_", "SELECT document_id FROM src.extraction_run WHERE id IN (SELECT id FROM temp.run_)");

  set("edition_", `SELECT pe.edition_id FROM src.paper_entry pe WHERE pe.paper_id IN (SELECT id FROM temp.paper_)
      AND pe.edition_id IN (${editionsOf("src", selection)})
    UNION SELECT e.id FROM src.syllabus_edition e WHERE e.id IN (${editionsOf("src", selection)})
      AND e.first_exam_year <= ${selection.to} AND e.last_exam_year >= ${selection.from}`);
  set("node_", "SELECT id FROM src.syllabus_node WHERE edition_id IN (SELECT id FROM temp.edition_)");
  set("crosswalk_", "SELECT id FROM src.syllabus_crosswalk WHERE source_node_id IN (SELECT id FROM temp.node_) AND target_node_id IN (SELECT id FROM temp.node_)");
  set("tag_", `SELECT t.id FROM temp.part_ p JOIN src.part_syllabus_tag t ON t.part_id = p.id WHERE t.node_id IN (SELECT id FROM temp.node_)
    AND (t.crosswalk_id IS NULL OR t.crosswalk_id IN (SELECT id FROM temp.crosswalk_))`);
  set("derivation_", `SELECT derivation_run_id FROM src.question_revision WHERE id IN (SELECT id FROM temp.revision_) AND derivation_run_id IS NOT NULL
    UNION SELECT derivation_run_id FROM src.part_syllabus_tag WHERE id IN (SELECT id FROM temp.tag_) AND derivation_run_id IS NOT NULL
    UNION SELECT derivation_run_id FROM src.syllabus_crosswalk WHERE id IN (SELECT id FROM temp.crosswalk_) AND derivation_run_id IS NOT NULL`);

  report({ label: "Finding figures and page regions", value: 0, max: 1 });
  set("region_", `SELECT x.region_id FROM temp.part_ k JOIN src.part_source x ON x.part_id = k.id
    UNION SELECT x.region_id FROM temp.block_ k JOIN src.block_source x ON x.block_id = k.id
    UNION SELECT x.source_region_id FROM temp.block_ k JOIN src.content_math x ON x.block_id = k.id
    UNION SELECT x.source_region_id FROM temp.block_ k JOIN src.figure_component x ON x.figure_block_id = k.id
    UNION SELECT x.source_region_id FROM temp.block_ k JOIN src.figure_replay x ON x.figure_block_id = k.id
    UNION SELECT x.region_id FROM temp.resource_ k JOIN src.resource_source x ON x.resource_id = k.id
    UNION SELECT x.region_id FROM temp.entry_ k JOIN src.mark_entry_source x ON x.entry_id = k.id
    UNION SELECT source_region_id FROM src.document_cover_code WHERE document_id IN (SELECT id FROM temp.document_) AND source_region_id IS NOT NULL
    UNION SELECT source_region_id FROM src.syllabus_node WHERE id IN (SELECT id FROM temp.node_) AND source_region_id IS NOT NULL
    UNION SELECT evidence_region_id FROM src.syllabus_crosswalk WHERE id IN (SELECT id FROM temp.crosswalk_) AND evidence_region_id IS NOT NULL`);
  if (present.has("native_object_source")) set("region_", "SELECT x.region_id FROM temp.object_ k JOIN src.native_object_source x ON x.object_id = k.id");
  if (present.has("content_intent")) set("region_", "SELECT x.evidence_region_id FROM temp.part_ k JOIN src.content_intent x ON x.part_id = k.id WHERE x.evidence_region_id IS NOT NULL");
  // A region's page belongs to a document, which must come too.
  set("document_", "SELECT DISTINCT document_id FROM src.source_region WHERE id IN (SELECT id FROM temp.region_)");
  set("asset_", `SELECT asset_file_id FROM src.content_block WHERE id IN (SELECT id FROM temp.block_) AND asset_file_id IS NOT NULL
    UNION SELECT asset_file_id FROM src.figure_component WHERE figure_block_id IN (SELECT id FROM temp.block_) AND asset_file_id IS NOT NULL
    UNION SELECT asset_file_id FROM src.figure_replay WHERE figure_block_id IN (SELECT id FROM temp.block_)`);
  set("file_", "SELECT file_id FROM src.document WHERE id IN (SELECT id FROM temp.document_) UNION SELECT id FROM temp.asset_");

  const total = value(out, `SELECT (SELECT count(*) FROM temp.asset_) + (SELECT count(*) FROM temp.block_)`);
  let done = 0;
  // A large table in ID order, a batch at a time, so progress is real.
  function copyBatches(name, column, keys, label, size) {
    const last = `SELECT max(id), count(*) FROM (SELECT id FROM temp."${keys}" WHERE id > ? ORDER BY id LIMIT ${size})`;
    for (let from = -1; ;) {
      const [to, count] = rows(out, last, [from])[0];
      if (!count) break;
      copy(name, `t."${column}" IN (SELECT id FROM temp."${keys}" WHERE id > ${from} AND id <= ${to})`);
      report({ label, value: done += count, max: total });
      from = to;
    }
    copied.add(name);
  }
  copy("local_file", within("id", "file_"));
  copyBatches("file_content", "file_id", "asset_", "Copying figures", 200);
  copyBatches("content_block", "id", "block_", "Copying questions", 2000);
  report({ label: "Copying answers, links and sources", value: total, max: total });
  copy("document", within("id", "document_"));
  // Where the file came from on this computer is not shared; its name is.
  copy("document_occurrence", within("document_id", "document_"), { ignore: true,
    changes: { source_path: "''", container_document_id: "NULL", member_path: "''" } });
  copy("document_identity", `${within("document_id", "document_")} AND ${chosen(selection, "t.awarding_body", "t.syllabus_code")} AND ${years(selection, "t.exam_year")}`);
  copy("document_page", within("document_id", "document_"));
  copy("source_region", within("id", "region_"));
  copy("document_cover_code", within("document_id", "document_"));
  copy("syllabus", `t.id IN (SELECT syllabus_id FROM src.syllabus_edition WHERE id IN (SELECT id FROM temp.edition_))`);
  copy("syllabus_edition", within("id", "edition_"), { changes: {
    document_id: "CASE WHEN t.document_id IN (SELECT id FROM temp.document_) THEN t.document_id END",
    source_url: "CASE WHEN t.source_url LIKE 'http%' THEN t.source_url END" } });
  copy("syllabus_node", within("id", "node_"));
  copy("concept", `t.id IN (SELECT concept_id FROM src.syllabus_node_concept WHERE node_id IN (SELECT id FROM temp.node_)
    UNION SELECT concept_id FROM src.exemplar_target WHERE part_id IN (SELECT id FROM temp.part_))`);
  copy("syllabus_node_concept", within("node_id", "node_"));
  copy("syllabus_crosswalk", within("id", "crosswalk_"), { changes: { reviewed_by: "NULL" } });
  copy("assessment_format", "t.id IN (SELECT assessment_format_id FROM src.paper_entry WHERE paper_id IN (SELECT id FROM temp.paper_))");
  copy("paper", within("id", "paper_"));
  // A cross-listed paper keeps only its entries under the chosen syllabuses.
  copy("paper_entry", `${within("paper_id", "paper_")} AND ${within("edition_id", "edition_")}`);
  const otherEntries = value(out, `SELECT count(*) FROM src.paper_entry t WHERE ${within("paper_id", "paper_")} AND NOT ${within("edition_id", "edition_")}`);
  copy("paper_document", `${within("paper_id", "paper_")} AND ${within("document_id", "document_")}`);
  copy("series_document", `${within("edition_id", "edition_")} AND ${within("document_id", "document_")} AND ${years(selection, "t.exam_year")}`);
  copy("extraction_run", within("id", "run_"), { changes: { raw_snapshot_file_id: "NULL" } });
  // The producer and model stay; a producer named by a server address does not.
  copy("derivation_run", within("id", "derivation_"), { changes: { producer_ref:
    "CASE WHEN t.producer_ref GLOB '*[.:/@]*' THEN 'removed-on-export' ELSE t.producer_ref END",
    prompt_template_ref: "CASE WHEN t.prompt_template_ref GLOB '/*' OR t.prompt_template_ref GLOB '*:[/\\]*' THEN 'removed-on-export' ELSE t.prompt_template_ref END" } });
  for (const [id, text] of rows(out, "SELECT id, configuration_json FROM main.derivation_run"))
    run("UPDATE main.derivation_run SET configuration_json=? WHERE id=?", [JSON.stringify(withoutEndpoints(JSON.parse(text))), id]);
  copy("question", within("id", "question_"));
  copy("question_revision", within("id", "revision_"));
  copy("question_part", within("id", "part_"));
  copy("part_source", within("part_id", "part_"));
  copy("question_choice", within("part_id", "part_"));
  copy("block_source", within("block_id", "block_"));
  copy("content_math", within("block_id", "block_"));
  copy("figure_component", within("figure_block_id", "block_"));
  copy("figure_replay", within("figure_block_id", "block_"));
  copy("paper_resource", within("id", "resource_"));
  copy("resource_source", within("resource_id", "resource_"));
  copy("part_resource", within("part_id", "part_"));
  copy("mark_scheme", within("id", "scheme_"));
  copy("mark_entry", within("id", "entry_"));
  copy("mark_entry_source", within("entry_id", "entry_"));
  copy("part_mark_entry", within("part_id", "part_"));
  copy("mark_scheme_alignment", `${within("scheme_id", "scheme_")} AND (t.paper_id IS NULL OR ${within("paper_id", "paper_")})`);
  copy("derivation_input", `${within("run_id", "derivation_")} AND ${within("part_id", "part_")}`);
  // Symbol readings the exported runs looked up: without them these papers
  // would count as outdated. When and where each was made is not shared.
  copy("glyph_assignment", `t.key IN (SELECT g.key FROM src.extraction_run r, json_each(r.configuration_json, '$.glyph_inputs') g
    WHERE r.id IN (SELECT id FROM temp.run_))`, { changes: { example_document_id: "NULL", example_page: "NULL", assigned_at: "'unknown'" } });
  copy("native_object", within("id", "object_"));
  copy("native_object_source", within("object_id", "object_"));
  copy("native_link", within("object_id", "object_"));
  copy("content_intent", within("part_id", "part_"));
  copy("part_syllabus_tag", within("id", "tag_"), { changes: { reviewed_by: "NULL", rationale: "CASE WHEN t.origin <> 'manual' THEN t.rationale END" } });
  copy("exemplar_target", within("part_id", "part_"), { changes: {
    reference_node_id: "CASE WHEN t.reference_node_id IN (SELECT id FROM temp.node_) THEN t.reference_node_id END" } });

  const undecided = [...new Set([...present, ...definitions("'table'").map(([name]) => name)])]
    .filter(name => !copied.has(name) && !(name in LEFT_OUT) && !name.startsWith("sqlite_"));
  if (undecided.length) throw new Error(`This version of Peep does not know how to export: ${undecided.join(", ")}. Nothing was exported.`);

  for (const [table, column] of OPERATIONAL) {
    for (const [id, text] of rows(out, `SELECT rowid, "${column}" FROM main."${table}" WHERE ${SUSPECT.map(pattern => `"${column}" LIKE ${quote(pattern)}`).join(" OR ")}`)) {
      const cleaned = JSON.stringify(withoutPaths(JSON.parse(text)));
      if (cleaned.includes("[local path removed]")) run(`UPDATE main."${table}" SET "${column}"=? WHERE rowid=?`, [cleaned, id]);
    }
  }
  const left = [];
  for (const [name, label] of Object.entries(LEFT_OUT)) {
    const count = label && present.has(name) ? value(out, `SELECT count(*) FROM src."${name}"`) : 0;
    if (count) left.push(label);
  }
  // Figures an older library keeps as files in repository/.
  const loose = rows(out, `SELECT relative_path, byte_count, sha256 FROM main.local_file WHERE id IN (SELECT id FROM temp.asset_)
    AND id NOT IN (SELECT file_id FROM main.file_content) ORDER BY id`);
  run("COMMIT");
  run("DETACH DATABASE src");

  report({ label: "Checking the new library", value: 0, max: 3 });
  for (const [, sql] of definitions("'index','trigger'")) run(sql);
  report({ label: "Checking the new library", value: 1, max: 3 });
  const broken = rows(out, "PRAGMA foreign_key_check");
  if (broken.length) throw new Error(`The exported rows do not fit together (${broken[0][0]} → ${broken[0][2]}). Nothing was exported.`);
  report({ label: "Checking the new library", value: 2, max: 3 });
  if (value(out, "PRAGMA integrity_check") !== "ok") throw new Error("The exported database failed its integrity check. Nothing was exported.");
  const originals = rows(out, `SELECT f.relative_path, f.byte_count, f.sha256 FROM main.document d JOIN main.local_file f ON f.id = d.file_id
    WHERE ${shareable} ORDER BY f.relative_path`);
  const count = name => value(out, `SELECT count(*) FROM main."${name}"`);
  return { loose, originals, summary: { papers: count("paper"), questions: count("question"), documents: count("document"),
    figures: count("file_content") + loose.length, schemes: count("mark_scheme"), restricted, left, otherEntries } };
}

const hex = bytes => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");

// host: { Database, schema, source: { size, read }, temporary(name): storage as in
//   sqlite.js StoredFile plus { discard() }, repositoryFile(path): bytes or null,
//   released(): the library file is no longer needed, sink(bytes): async, folder, report }
// Resolves with what the ZIP holds. The caller removes the ZIP after a failure.
export async function exportLibrary(host, request) {
  const selection = checkSelection(request);
  const { Database, schema, report } = host;
  const storage = await host.temporary("bank"), packed = await host.temporary("packed");
  let library, reference, out, contents;
  try {
    library = new Database(host.source, { cacheBytes: 64 << 20 });
    reference = new Database();
    out = new Database({ storage });
    contents = copyRows(out, library.name, schema, selection, reference, report);
  } finally { out?.close(); reference?.close(); library?.close(); }
  await host.released?.();

  const size = storage.size(), piece = 4 << 20;
  function* pieces(from, length) {
    for (let at = 0; at < length; at += piece) {
      const bytes = new Uint8Array(Math.min(piece, length - at));
      if (from.read(bytes, at) !== bytes.length) throw new Error("Temporary export storage could not be read.");
      yield bytes;
    }
  }
  // Deflated to temporary storage first, so its size is known before it is written.
  let crc = 0, compressed = 0, read = 0;
  const deflate = new CompressionStream("deflate-raw"), input = deflate.writable.getWriter();
  const feeding = (async () => {
    for (const bytes of pieces(storage, size)) {
      crc = crc32(bytes, crc);
      await input.write(bytes);
      report({ label: "Compressing the new library", value: read += bytes.length, max: size, unit: "bytes" });
    }
    await input.close();
  })();
  feeding.catch(() => {});
  for (const reader = deflate.readable.getReader(); ;) {
    const { done, value: bytes } = await reader.read();
    if (done) break;
    packed.write(bytes, compressed);
    compressed += bytes.length;
  }
  await feeding;

  const { summary } = contents, folder = host.folder;
  const files = [...contents.loose.map(file => [...file, true]), ...(selection.originals ? contents.originals : [])];
  const bytesTotal = compressed + files.reduce((sum, file) => sum + file[1], 0);
  await host.sizing?.(bytesTotal);
  let written = 0;
  const zip = new ZipWriter(async bytes => {
    await host.sink(bytes);
    report({ label: "Writing the ZIP", value: Math.min(written += bytes.length, bytesTotal), max: bytesTotal, unit: "bytes" });
  });
  await zip.directory(folder);
  await zip.directory(folder + "/database");
  await zip.add(folder + "/database/bank.sqlite", { size, crc, compressed }, pieces(packed, compressed));
  await zip.directory(folder + "/import");
  await zip.directory(folder + "/repository");
  const missing = [];
  let originals = 0, originalBytes = 0;
  for (const [path, , sha256, figure] of files) {
    // One original at a time, checked against its recorded hash.
    const bytes = await host.repositoryFile(path);
    if (!bytes || hex(await crypto.subtle.digest("SHA-256", bytes)) !== sha256) {
      if (figure) throw new Error(`A figure is missing or changed in the library: ${path}. Nothing was exported.`);
      missing.push(path);
      continue;
    }
    await zip.add(`${folder}/repository/${path}`, { size: bytes.length, crc: crc32(bytes) }, [bytes]);
    if (!figure) { originals++; originalBytes += bytes.length; }
  }
  return { ...summary, originals, originalBytes, missing, databaseBytes: size, zipBytes: await zip.finish() };
}

// "Peep Cambridge 0580, 0620 2019-2024", without characters a file name cannot hold.
export function exportName(request) {
  const { syllabuses, from, to } = checkSelection(request);
  const codes = syllabuses.map(([, code]) => code);
  const range = from && to < 9999 ? (from === to ? ` ${from}` : ` ${from}-${to}`) : from ? ` from ${from}` : to < 9999 ? ` to ${to}` : "";
  return ("Peep " + (codes.length > 4 ? `${codes.slice(0, 3).join(" ")} and ${codes.length - 3} more` : codes.join(" ")) + range)
    .replace(/[^\p{L}\p{N} _.-]+/gu, "-").replace(/[. ]+$/, "");
}
