// Authoring is independent of the question bank, locally and on Hosted.
import { hostedViewer, request } from "./server-files.js";
import { openSqlite } from "./sqlite.js";

export const AUTHORING_FILE = "authoring.sqlite";
const APPLICATION_ID = 1346715989;
const rows = (db, sql) => db.exec(sql)[0]?.values ?? [];
const lock = operation => navigator.locks.request("peep-authoring-file", operation);

export async function openAuthoring(folder, transfer) {
  const { Database } = await openSqlite();

  async function snapshot() {
    if (hostedViewer) {
      const response = await request("authoring", folder.path);
      const version = response.headers.get("X-Peep-Version");
      return { file: version ? await response.blob() : null, version };
    }
    return { file: await localFile() };
  }

  async function localFile() {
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
      const [collections, verifications] = rows(db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='authoring_library'").length
        ? rows(db, "SELECT collections, verifications FROM authoring_library")[0] ?? [] : [];
      return { publication, draft: JSON.parse(rows(db, "SELECT content FROM exam_draft")[0]?.[0] ?? "null"),
        schemes: { current, open: JSON.parse(open), collections: JSON.parse(collections ?? "[]"), verifications: JSON.parse(verifications ?? "{}"),
          plans: rows(db, "SELECT content FROM teaching_scheme ORDER BY position").map(([content]) => JSON.parse(content)) } };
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
      db.run("INSERT INTO authoring_library VALUES (1, ?, ?)", [JSON.stringify(schemes.collections), JSON.stringify(schemes.verifications)]);
      schemes.plans.forEach((plan, position) => db.run("INSERT INTO teaching_scheme VALUES (?, ?)", [position, JSON.stringify(plan)]));
      db.run("COMMIT");
      if (rows(db, "PRAGMA quick_check")[0]?.[0] !== "ok") throw new Error("The new authoring file failed its integrity check.");
      bytes = db.export();
    } finally { db.close(); }

    const baseline = await snapshot();
    if ((await read(baseline.file))?.publication !== expected)
      throw Object.assign(new Error("The authoring file changed elsewhere. Export your unsaved work before reopening the library."), { name: "AuthoringChanged" });
    if (hostedViewer) {
      const response = await request("authoring", folder.path, {
        method: "PUT", headers: { "X-Peep-Version": baseline.version ?? "missing" }, body: bytes,
      });
      await response.body?.cancel();
      return publication;
    }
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
    const existing = await read((await snapshot()).file);
    if (existing) return existing;
    const initial = await transfer();
    // Let the first browser with legacy work transfer it. Merely opening an
    // empty Hosted authoring workspace must not claim the file.
    if (hostedViewer && !initial.draft && !initial.schemes.plans.length && !initial.schemes.collections.length && !Object.keys(initial.schemes.verifications).length) return initial;
    try { return { ...initial, publication: await publish(initial) }; }
    catch (error) {
      if (!hostedViewer || error.name !== "AuthoringChanged") throw error;
      const winner = await read((await snapshot()).file);
      if (!winner) throw error;
      return winner;
    }
  });
  let publication = state.publication;
  return {
    state,
    save: snapshot => lock(async () => {
      publication = await publish(snapshot, publication);
    }),
  };
}
