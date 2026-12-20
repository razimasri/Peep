// The only holder of the open library database. Pages ask it questions; small
// edits are prepared here and returned as changed pages for the host to save.
import { fileSource, openSqlite } from "./sqlite.js";
import { readBank, readQuestion } from "./browse-questions.js";
import { glyphAssignments, recordFailure, revertedUpdate, scan } from "./whiskers/maintenance.js";
import { revertActivation } from "./whiskers/reconciliation.js";
import { addMissingTables } from "./whiskers/private-append.js";
import { saveSchemeEntries } from "./whiskers/scheme-links.js";
// SQLite's own clock is not used: the on-demand file reader provides none.
const timestamp = () => new Date().toISOString().replace("T", " ").slice(0, 19);

let current, staged;
const sameFile = (a, b) => a.size === b.size && a.lastModified === b.lastModified;
const rows = (db, sql, params) => db.exec(sql, params)[0]?.values ?? [];

async function openFile(file, cacheBytes) {
  const { Database } = await openSqlite();
  const db = new Database(fileSource(file), { cacheBytes });
  try { db.run("PRAGMA trusted_schema=OFF"); } catch (error) { db.close(); throw error; }
  return { db, file };
}
async function openReader(file) {
  const opened = await openFile(file, 32 << 20);
  opened.db.run("PRAGMA query_only=ON");
  return opened;
}
function replace(next) {
  current?.db.close();
  current = next;
}
async function edit(file, change) {
  const { db } = await openFile(file);
  try {
    change(db);
    return db.changes();
  } finally { db.close(); }
}

const operations = {
  // Staged until accepted, so the previous view keeps answering meanwhile.
  async open({ file, scope }) {
    staged?.db.close();
    staged = undefined;
    const started = performance.now();
    const next = await openReader(file);
    try {
      if (!rows(next.db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='file_content'").length)
        throw new Error("This library uses an older format. Create a new library and re-import the sources.");
      const contents = readBank(next.db, scope);
      console.log(`Peep library opened in ${((performance.now() - started) / 1000).toFixed(1)} s (${contents.questions.length} questions)`);
      staged = next;
      return contents;
    } catch (error) { next.db.close(); throw error; }
  },
  accept({ pin }) {
    if (!staged) throw new Error("Reload superseded.");
    if (pin) {
      const owner = rows(staged.db, "SELECT question_id FROM question_revision WHERE id=?", [pin.revision])[0]?.[0];
      if (owner == null || pin.key !== "saved:" + owner)
        throw new Error("The visible question revision no longer matches this library.");
      readQuestion(staged.db, pin.revision);
    }
    replace(staged);
    staged = undefined;
  },
  // Same contents as far as the view is concerned, in a newly saved file.
  async rebase({ file }) { replace(await openReader(file)); },
  question: ({ revision, document }) => readQuestion(current.db, revision, document),
  // Figures stored in the database by older libraries.
  asset({ path }) {
    const value = rows(current.db, `SELECT f.media_type,c.content FROM local_file f
      JOIN file_content c ON c.file_id=f.id WHERE f.relative_path=?`, [path])[0];
    return value ? { mediaType: value[0], image: value[1] } : null;
  },
  async plan({ file, options }) {
    const opened = file && !sameFile(file, current.file) ? await openReader(file) : current;
    try { return { reverted: revertedUpdate(opened.db), candidates: scan(opened.db, options) }; }
    finally { if (opened !== current) opened.db.close(); }
  },
  revert: ({ file, proof }) => edit(file, db => revertActivation(db, proof)),
  fail: ({ file, candidate, message }) => edit(file, db => {
    db.run("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE");
    // Enforcement is on, so a bad reference fails as it is written.
    recordFailure(db, candidate, message);
    db.run("COMMIT");
  }),
  // Peep's, an LLM's and a person's reading of one question, in default order:
  // LLM, Peep, then Human, whose corrections are hints rather than a finished
  // reading (schema/native-formats.md, D2).
  // Revisions carry Peep's (extraction run) and an LLM's (AI derivation run);
  // a person's is the latest debugger corrections saved for the question's paper.
  interpretations({ revision }) {
    const db = current.db;
    const found = rows(db, `SELECT r.question_id, er.document_id FROM question_revision r
      LEFT JOIN extraction_run er ON er.id=r.extraction_run_id WHERE r.id=?`, [revision])[0];
    if (!found) return [];
    const [question, document] = found, result = [];
    const latest = (kind, where) => {
      const row = rows(db, `SELECT r.id, coalesce(d.created_at, r.created_at) FROM question_revision r
        LEFT JOIN derivation_run d ON d.id=r.derivation_run_id
        WHERE r.question_id=? AND r.review_state NOT IN ('rejected','superseded') AND ${where}
        ORDER BY r.id=? DESC, r.id DESC LIMIT 1`, [question, revision])[0];
      if (row) result.push({ kind, revision: row[0], at: row[1] });
    };
    latest("peep", "r.extraction_run_id IS NOT NULL AND r.derivation_run_id IS NULL");
    latest("llm", "d.producer_kind='ai'");
    if (document != null && rows(db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='human_correction'").length) {
      const row = rows(db, `SELECT h.question_revision_id, d.created_at, h.report FROM human_correction h
        JOIN derivation_run d ON d.id=h.derivation_run_id WHERE h.document_id=? ORDER BY h.id DESC LIMIT 1`, [document])[0];
      if (row) result.push({ kind: "human", revision: row[0], at: row[1], report: row[2] });
    }
    const priority = ["llm", "peep", "human"];
    return result.sort((a, b) => priority.indexOf(a.kind) - priority.indexOf(b.kind));
  },
  // A person's debugger corrections, kept as a human derivation run. Changes no
  // revision. A later save from the same debugger session replaces the earlier.
  async correct({ file, schema, record }) {
    const { Database } = await openSqlite();
    const reference = new Database();
    try {
      reference.run(schema);
      return await edit(file, db => {
        db.run("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE");
        addMissingTables(db, reference);
        for (const [run] of rows(db, `SELECT id FROM derivation_run WHERE producer_kind='human'
            AND purpose='extraction-correction' AND json_extract(configuration_json,'$.session')=?`, [record.session])) {
          db.run("DELETE FROM human_correction WHERE derivation_run_id=?", [run]);
          db.run("DELETE FROM derivation_run WHERE id=?", [run]);
        }
        db.run(`INSERT INTO derivation_run (purpose, producer_kind, producer_ref, configuration_json)
          VALUES ('extraction-correction', 'human', 'peep-debugger', json_object('session', ?))`, [record.session]);
        const run = rows(db, "SELECT last_insert_rowid()")[0][0];
        db.run(`INSERT INTO human_correction (derivation_run_id, document_id, extraction_run_id, question_revision_id, report, corrections_json)
          VALUES (?, ?, ?, ?, ?, ?)`, [run, record.document, record.run ?? null, record.revision ?? null, record.report, record.corrections]);
        db.run("COMMIT");
      });
    } finally { reference.close(); }
  },
  // A verified source document kept without extraction (v1: mark schemes),
  // attached to its paper already in the library. One transaction; it refuses
  // an original already in the library and a paper the library does not hold.
  async catalogueSource({ file, schema, source }) {
    const { sha256, size, path, kind, filename, metadata, identification, sourcePath, paper } = source;
    let summary = null;
    if (kind !== "mark_scheme") throw new Error("Only mark schemes can be kept as sources here.");
    if (!/^[0-9a-f]{64}$/.test(sha256 ?? "") || !Number.isSafeInteger(size) || size < 0) throw new Error("Invalid original.");
    const { Database } = await openSqlite();
    const reference = new Database();
    try {
      reference.run(schema);
      return await edit(file, db => {
        db.run("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE");
        addMissingTables(db, reference);
        if (rows(db, "SELECT 1 FROM local_file WHERE sha256=?", [sha256]).length)
          throw new Error("This original is already in the library.");
        if (rows(db, "SELECT 1 FROM local_file WHERE relative_path=?", [path]).length)
          throw new Error("Another original is already stored at " + path + ".");
        const [board, code, year, series, component, variant] = paper;
        const papers = rows(db, `SELECT DISTINCT pe.paper_id FROM paper_entry pe
          JOIN syllabus_edition se ON se.id=pe.edition_id JOIN syllabus s ON s.id=se.syllabus_id
          WHERE s.awarding_body=? AND s.code=? AND pe.exam_year=? AND pe.series_code=? AND pe.component_code=? AND pe.variant_code=?`,
          [board, code, year, series, component, variant ?? ""]);
        if (papers.length !== 1) throw new Error(papers.length ? "More than one paper matches this mark scheme." : "Its question paper is not in the library.");
        db.run("INSERT INTO local_file (sha256, relative_path, media_type, byte_count) VALUES (?, ?, 'application/pdf', ?)", [sha256, path, size]);
        const fileId = rows(db, "SELECT last_insert_rowid()")[0][0];
        db.run("INSERT INTO document (file_id, kind, original_filename, metadata_json) VALUES (?, ?, ?, ?)",
          [fileId, kind, filename, JSON.stringify(metadata ?? {})]);
        const documentId = rows(db, "SELECT last_insert_rowid()")[0][0];
        db.run(`INSERT INTO document_occurrence (document_id, original_filename, source_path, member_path, identification_json)
          VALUES (?, ?, ?, '', ?)`, [documentId, filename, sourcePath ?? "", JSON.stringify(identification ?? {})]);
        db.run("INSERT INTO document_identity VALUES (?,?,?,?,?,?,?)", [documentId, board, code, year, series, component, variant ?? ""]);
        db.run("INSERT INTO paper_document (paper_id, document_id) VALUES (?, ?)", [papers[0][0], documentId]);
        // Answers read from the scheme (answer keys or written groups), linked
        // to the paper's questions by label.
        if (source.scheme?.entries?.length) summary = saveSchemeEntries(db, documentId, papers[0][0], source.scheme, timestamp());
        if (rows(db, "PRAGMA foreign_key_check").length) throw new Error("The new source failed foreign-key validation.");
        db.run("COMMIT");
      }).then((changes) => Object.assign(changes, { summary }));
    } finally { reference.close(); }
  },
  // Read answers again for a mark scheme already in the library, replacing only
  // this importer's earlier reading of it.
  async extractScheme({ file, schema, documentId, sha256, scheme }) {
    if (!scheme?.entries?.length) throw new Error("No answers were read from this mark scheme.");
    const { Database } = await openSqlite();
    const reference = new Database();
    let summary;
    try {
      reference.run(schema);
      return await edit(file, db => {
        db.run("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE");
        addMissingTables(db, reference);
        if (!rows(db, `SELECT 1 FROM document d JOIN local_file f ON f.id=d.file_id
            WHERE d.id=? AND d.kind='mark_scheme' AND f.sha256=?`, [documentId, sha256]).length)
          throw new Error("This mark scheme is no longer in the library as it was.");
        const papers = rows(db, "SELECT paper_id FROM paper_document WHERE document_id=?", [documentId]);
        if (papers.length !== 1) throw new Error(papers.length ? "This mark scheme is linked to more than one paper." : "This mark scheme is not linked to a paper.");
        summary = saveSchemeEntries(db, documentId, papers[0][0], scheme, timestamp());
        if (rows(db, "PRAGMA foreign_key_check").length) throw new Error("The answers failed foreign-key validation.");
        db.run("COMMIT");
      }).then((changes) => Object.assign(changes, { summary }));
    } finally { reference.close(); }
  },
  // Confirmed glyph readings, by assignment key.
  glyphAssignments: () => glyphAssignments(current.db),
  // A person's reading of one glyph (text) or its removal (text null). It is an
  // input of every later extraction; maintenance updates the affected papers.
  async assignGlyph({ file, schema, assignment: { key, text, document, page } }) {
    if (!/^(outline:[0-9a-f]{64}|name:[^/]+\/.+)$/.test(key ?? "")) throw new Error("This glyph has no assignment key.");
    if (text != null && !(Array.from(text).length >= 1 && Array.from(text).length <= 4 && !/[\p{Cc}\p{Co}\uFFFD]/u.test(text)))
      throw new Error("Enter one to four printable characters.");
    const { Database } = await openSqlite();
    const reference = new Database();
    try {
      reference.run(schema);
      return await edit(file, db => {
        db.run("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE");
        addMissingTables(db, reference);
        if (text == null) db.run("DELETE FROM glyph_assignment WHERE key=?", [key]);
        else db.run(`INSERT INTO glyph_assignment (key, text, example_document_id, example_page) VALUES (?, ?, ?, ?)
          ON CONFLICT(key) DO UPDATE SET text=excluded.text, example_document_id=excluded.example_document_id,
          example_page=excluded.example_page, assigned_at=CURRENT_TIMESTAMP`, [key, text, document ?? null, page ?? null]);
        db.run("COMMIT");
      });
    } finally { reference.close(); }
  },
  async create({ schema }) {
    const { Database } = await openSqlite();
    const db = new Database();
    try {
      db.run(schema);
      return db.export();
    } finally { db.close(); }
  },
};

let queue = Promise.resolve();
self.onmessage = ({ data: { id, type, ...request } }) => {
  queue = queue.then(async () => {
    try { postMessage({ id, result: await operations[type](request) }); }
    catch (error) { postMessage({ id, error: { name: error.name, message: error.message } }); }
  });
};
