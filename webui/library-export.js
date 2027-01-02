// Export part of a library: a new database holding only the rows the chosen
// syllabuses need, streamed with its figures and (optionally) originals into a
// ZIP of an ordinary library folder. Host-neutral: the browser worker
// (library-export-worker.js) and the Hosted server (tools/hosted/export-worker.mjs)
// supply the files. Nothing is ever copied whole and then deleted.
import { chooseContent, chooseEvidence, copyTables, idSets, LEFT_OUT, sourceTables, within } from "./library-rows.js";
import { readCoverage } from "./document-places.js";
import { placesState } from "./library-listing.js";
import { ZipWriter, crc32 } from "./zip-writer.js";

// Documents that may be shared. Everything else a chosen syllabus owns
// (confidential instructions, notices, archives, unidentified files) stays out:
// roadmap/materials.md keeps restricted material out of exports by default.
const SHARED = ["question_paper", "mark_scheme", "examiner_report", "grade_threshold", "erratum", "syllabus", "pre_release_material"];
// Resources: inserts, IB booklets, transcripts and confirmed recordings only.
const RESOURCES = ["in", "resource", "qr", "sf", "su"];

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

// The papers recorded in a scope that looks so there: one without a question paper of
// its own, and its question papers that have been read (several in an IB scope, by language).
const papersIn = look => (look.startsWith("+") ? 1 : 0) + (/(?:^|\|)question_paper:([^|]*)/.exec(look)?.[1].split(",").filter(word => /[xr]/.test(word)).length ?? 0);
// The syllabuses a library can export, with their papers and exam years.
export function exportChoices(db) {
  const found = new Map();
  for (const [board, code, title, qualification, papers, first, last] of readTotals(db) ?? rows(db, `
      SELECT y.awarding_body, y.code, y.title, y.qualification, count(DISTINCT pe.paper_id), min(pe.exam_year), max(pe.exam_year)
      FROM syllabus y JOIN syllabus_edition e ON e.syllabus_id = y.id JOIN paper_entry pe ON pe.edition_id = e.id
      GROUP BY y.id
      -- Syllabuses known only from reports, thresholds or other sources so far.
      UNION ALL SELECT awarding_body, syllabus_code, '', '', 0, min(exam_year), max(exam_year) FROM document_identity GROUP BY 1, 2`)) {
    const key = JSON.stringify([board, code]);
    if (!found.has(key)) found.set(key, { board, code, title, qualification, papers, first, last });
  }
  const order = ({ board, qualification, code }) => [board, qualification || "\uffff", code].join("\n");
  return [...found.values()].sort((a, b) => order(a) < order(b) ? -1 : 1);
}
// The same from the totals the Catalogue's coverage opens with (document-places.js),
// or null while the library has none.
function readTotals(db) {
  const totals = readCoverage(db, placesState(db));
  if (!totals) return null;
  const names = new Map(rows(db, "SELECT awarding_body, code, title, qualification FROM syllabus").map(([board, code, ...name]) => [`${board}\n${code}`, name])), found = new Map();
  for (const [place, count] of totals) {
    const [board, code, year, , component, , , , look] = place.split("\n"), key = `${board}\n${code}`;
    if (!code) continue;
    const entry = found.get(key) ?? found.set(key, { papers: 0, years: [], others: [] }).get(key), recorded = component === "1" ? papersIn(look) : 0;
    entry.papers += count * recorded;
    if (Number(year)) entry[recorded ? "years" : "others"].push(Number(year));
  }
  return [...found].map(([key, { papers, years, others }]) => {
    const span = papers ? years : others;
    return [...key.split("\n"), ...(names.get(key) ?? ["", ""]), papers, span.length ? Math.min(...span) : null, span.length ? Math.max(...span) : null];
  });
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
  const present = sourceTables(out);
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
  const set = idSets(out);

  report({ label: "Choosing papers and documents", value: 0, max: 1 });
  set("paper_", papersOf("src", selection));
  const all = documentsOf("src", selection, "SELECT id FROM temp.paper_");
  set("document_", `SELECT d.id FROM src.document d WHERE d.id IN (${all}) AND ${shareable}`);
  const restricted = rows(out, `SELECT d.kind, count(*) FROM src.document d WHERE d.id IN (${all}) AND NOT ${shareable} GROUP BY d.kind`);
  set("question_", "SELECT id FROM src.question WHERE paper_id IN (SELECT id FROM temp.paper_)");

  chooseContent({ set, present });
  set("edition_", `SELECT pe.edition_id FROM src.paper_entry pe WHERE pe.paper_id IN (SELECT id FROM temp.paper_)
      AND pe.edition_id IN (${editionsOf("src", selection)})
    UNION SELECT e.id FROM src.syllabus_edition e WHERE e.id IN (${editionsOf("src", selection)})
      AND e.first_exam_year <= ${selection.to} AND e.last_exam_year >= ${selection.from}`);
  set("node_", "SELECT id FROM src.syllabus_node WHERE edition_id IN (SELECT id FROM temp.edition_)");
  set("newnode_", "SELECT id FROM temp.node_");
  report({ label: "Finding figures and page regions", value: 0, max: 1 });
  chooseEvidence({ set, present });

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
  copyTables({ copy, sharing: true, only: {
    document_identity: `${chosen(selection, "t.awarding_body", "t.syllabus_code")} AND ${years(selection, "t.exam_year")}`,
    // A cross-listed paper keeps only its entries under the chosen syllabuses.
    paper_entry: within("edition_id", "edition_"),
    series_document: `${within("edition_id", "edition_")} AND ${years(selection, "t.exam_year")}` } });
  for (const [id, text] of rows(out, "SELECT id, configuration_json FROM main.derivation_run"))
    run("UPDATE main.derivation_run SET configuration_json=? WHERE id=?", [JSON.stringify(withoutEndpoints(JSON.parse(text))), id]);
  const otherEntries = value(out, `SELECT count(*) FROM src.paper_entry t WHERE ${within("paper_id", "paper_")} AND NOT ${within("edition_id", "edition_")}`);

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
  run(`PRAGMA main.user_version = ${value(reference, "PRAGMA user_version")}`);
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
