// The only holder of the open library database. Pages ask it questions; small
// edits are prepared here and returned as changed pages for the host to save.
import { fileSource, openSqlite } from "./sqlite.js";
import { readBank, readQuestion } from "./browse-questions.js";
import { recordFailure, revertedUpdate, scan } from "./whiskers/maintenance.js";
import { revertActivation } from "./whiskers/reconciliation.js";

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
  async open({ file }) {
    staged?.db.close();
    staged = undefined;
    const started = performance.now();
    const next = await openReader(file);
    try {
      if (!rows(next.db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='file_content'").length)
        throw new Error("This library uses an older format. Create a new library and re-import the sources.");
      const contents = readBank(next.db);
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
