// Browser host of library-merge.js. Reads the other library's database (from a
// folder, or unpacked from a ZIP into the browser's private file storage) and
// prepares changed pages of the open one. It saves nothing itself.
import { mergeNotes, mergeSome, openMerge, previewMerge } from "./library-merge.js";
import { fileSource, openSqlite } from "./sqlite.js";
import { trackListing } from "./library-listing.js";
import { zipStream } from "./zip-reader.js";
import { crc32 } from "./zip-writer.js";

let source, reference, SQLite;

// other: { file } or { zip, entry }; area: this merge's temporary folder.
async function open({ other, area, schema }, report) {
  SQLite = await openSqlite();
  reference = new SQLite.Database();
  reference.run(schema);
  if (other.file) { source = new SQLite.Database(fileSource(other.file), { cacheBytes: 64 << 20 }); return; }
  const directory = await (await navigator.storage.getDirectory()).getDirectoryHandle(area, { create: true });
  const handle = await (await directory.getFileHandle("bank", { create: true })).createSyncAccessHandle();
  handle.truncate(0);
  let size = 0, crc = 0;
  for (const reader = (await zipStream(other.zip, other.entry)).getReader(); ;) {
    const { done, value: bytes } = await reader.read();
    if (done) break;
    if (size + bytes.length > other.entry.size) throw new Error("The database in this ZIP file is damaged.");
    if (handle.write(bytes, { at: size }) !== bytes.length) throw new Error("This browser has no room to unpack the other library. Free some disk space and try again.");
    crc = crc32(bytes, crc);
    size += bytes.length;
    report({ label: "Unpacking the other library", value: size, max: other.entry.size, unit: "bytes" });
  }
  if (size !== other.entry.size || crc !== other.entry.crc) throw new Error("The database in this ZIP file is damaged.");
  source = new SQLite.Database({ storage: { size: () => handle.getSize(), truncate() {}, write() { throw new Error("The other library is only read."); },
    read: (bytes, at) => handle.read(bytes, { at }) } });
}

function withLibrary(file, operation) {
  const db = new SQLite.Database(fileSource(file), { cacheBytes: 32 << 20 });
  try {
    const listing = trackListing(db);
    openMerge(db, source.name, reference);
    return operation(db, listing);
  } finally { db.close(); }
}

const operations = {
  open,
  preview: ({ file }, report) => withLibrary(file, (db) => previewMerge(db, source, (label) => report({ label, value: 0, max: 1 }))),
  // One save's worth of additions, as changed pages.
  add: ({ file, skip, limit }, report) => withLibrary(file, (db, listing) => {
    const result = mergeSome(db, { skip, limit, report: ({ done, waiting }) => report({ done, waiting }) });
    db.run("DETACH DATABASE src");
    if (result.documents.length) listing.append({ documents: result.documents }); else listing.keep();
    return { ...result, changes: db.changes() };
  }),
  // The flags and checks of the other library, in one save.
  notes: ({ file }) => withLibrary(file, (db, listing) => {
    const result = mergeNotes(db, source);
    db.run("DETACH DATABASE src");
    listing.keep();
    return { ...result, changes: db.changes() };
  }),
};

self.onmessage = async ({ data: { id, type, ...request } }) => {
  try { postMessage({ id, result: await operations[type](request, (progress) => postMessage({ id, progress })) }); }
  catch (error) { postMessage({ id, error: { name: error.name, message: error.message } }); }
};
