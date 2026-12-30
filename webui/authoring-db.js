// The local folder owns authoring.sqlite. Never open a question bank for writing.
import { openSqlite } from "./sqlite.js";

export const AUTHORING_FILE = "authoring.sqlite";
const APPLICATION_ID = 1346715989;
const rows = (db, sql) => db.exec(sql)[0]?.values ?? [];
const lock = operation => navigator.locks.request("peep-authoring-file", operation);

export async function openAuthoring(folder, transfer) {
  const { Database } = await openSqlite();

  async function file() {
    try { return await (await folder.getFileHandle(AUTHORING_FILE)).getFile(); }
    catch (error) { if (error.name !== "NotFoundError") throw error; }
  }

  async function read(snapshot) {
    if (!snapshot?.size) return null;
    const db = new Database(new Uint8Array(await snapshot.arrayBuffer()));
    try {
      if (rows(db, "PRAGMA application_id")[0]?.[0] !== APPLICATION_ID)
        throw new Error("This is not a Peep authoring file.");
      if (rows(db, "PRAGMA user_version")[0]?.[0] !== 1)
        throw new Error("This version of Peep cannot open that authoring file.");
      const [publication, current, open] = rows(db, "SELECT publication, current_scheme, open_paper FROM authoring_state")[0] ?? [];
      if (!publication) throw new Error("The authoring file has no saved state.");
      return { publication, draft: JSON.parse(rows(db, "SELECT content FROM exam_draft")[0]?.[0] ?? "null"),
        schemes: { current, open: JSON.parse(open), plans: rows(db, "SELECT content FROM teaching_scheme ORDER BY position").map(([content]) => JSON.parse(content)) } };
    } finally { db.close(); }
  }

  let schema;
  async function publish({ draft, schemes }, expected) {
    schema ??= await fetch(new URL("./authoring.sql", import.meta.url)).then(response => {
      if (!response.ok) throw new Error("Could not load the authoring schema.");
      return response.text();
    });
    const publication = crypto.randomUUID();
    const db = new Database();
    let bytes;
    try {
      db.run(schema);
      db.run("BEGIN");
      db.run("INSERT INTO authoring_state VALUES (1, ?, ?, ?)",
        [publication, schemes.current, schemes.open == null ? null : JSON.stringify(schemes.open)]);
      if (draft) db.run("INSERT INTO exam_draft VALUES (1, ?)", [JSON.stringify(draft)]);
      schemes.plans.forEach((plan, position) => db.run("INSERT INTO teaching_scheme VALUES (?, ?)", [position, JSON.stringify(plan)]));
      db.run("COMMIT");
      if (rows(db, "PRAGMA quick_check")[0]?.[0] !== "ok") throw new Error("The new authoring file failed its integrity check.");
      bytes = db.export();
    } finally { db.close(); }

    if ((await read(await file()))?.publication !== expected)
      throw new Error("The authoring file changed elsewhere. Export your unsaved work before reopening the library.");
    const target = await folder.getFileHandle(AUTHORING_FILE, { create: true });
    const writable = await target.createWritable({ mode: "exclusive" });
    try {
      // Check again once this writer owns the file.
      if ((await read(await target.getFile()))?.publication !== expected)
        throw new Error("The authoring file changed elsewhere.");
      await writable.write(bytes);
      if ((await read(await target.getFile()))?.publication !== expected)
        throw new Error("The authoring file changed while the save was being prepared.");
      await writable.close();
    } catch (error) {
      await writable.abort().catch(() => {});
      throw error;
    }
    const saved = new Uint8Array(await (await target.getFile()).arrayBuffer());
    if (saved.length !== bytes.length || !saved.every((byte, index) => byte === bytes[index]))
      throw new Error("Could not verify the saved authoring file.");
    return publication;
  }

  const state = await lock(async () => {
    const existing = await read(await file());
    if (existing) return existing;
    const initial = await transfer();
    return { ...initial, publication: await publish(initial) };
  });
  let publication = state.publication;
  return {
    state,
    save: snapshot => lock(async () => {
      publication = await publish(snapshot, publication);
    }),
  };
}
