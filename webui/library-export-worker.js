// Browser host of library-export.js: reads the open library's file, builds the
// new database in the browser's private file storage and streams the ZIP into
// the file the person chose.
import { exportLibrary } from "./library-export.js";
import { fileSource, openSqlite } from "./sqlite.js";

let cancelled = false, allowWriting;
// The page may stop this worker outright until it agrees that writing starts;
// stopping it later would leave an unfinished file beside the ZIP.
const mayWrite = new Promise(resolve => { allowWriting = resolve; });

async function start({ file, repository, target, schema, selection, folder, area }) {
  const { Database } = await openSqlite();
  const directory = await (await navigator.storage.getDirectory()).getDirectoryHandle(area, { create: true });
  const open = [];
  let zip;
  const temporary = async name => {
    const handle = await (await directory.getFileHandle(name, { create: true })).createSyncAccessHandle();
    handle.truncate(0);
    open.push(handle);
    return {
      size: () => handle.getSize(), truncate: size => handle.truncate(size),
      read: (bytes, at) => handle.read(bytes, { at }),
      write(bytes, at) {
        if (handle.write(bytes, { at }) !== bytes.length) throw new Error("This browser has no room left for the export. Free some disk space and try again.");
      },
    };
  };
  try {
    const result = await exportLibrary({
      Database, schema, folder, temporary, source: fileSource(file),
      report: progress => postMessage({ progress }),
      released: () => postMessage({ released: true }),
      async repositoryFile(path) {
        const parts = path.split("/");
        try {
          let place = repository;
          if (!place) return null;
          for (const part of parts.slice(0, -1)) place = await place.getDirectoryHandle(part);
          return new Uint8Array(await (await (await place.getFileHandle(parts.at(-1))).getFile()).arrayBuffer());
        } catch (error) { if (error.name === "NotFoundError") return null; throw error; }
      },
      async sink(bytes) {
        await mayWrite;
        if (cancelled) throw new DOMException("Export cancelled.", "AbortError");
        zip ??= await target.createWritable();
        await zip.write(bytes);
      },
    }, selection);
    if (cancelled) throw new DOMException("Export cancelled.", "AbortError");
    await zip.close();
    return result;
  } catch (error) {
    await zip?.abort().catch(() => {});
    throw error;
  } finally { for (const handle of open) handle.close(); }
}

self.onmessage = async ({ data }) => {
  if (data.cancel) { cancelled = true; return; }
  if (data.write) { allowWriting(); return; }
  try { postMessage({ result: await start(data) }); }
  catch (error) { postMessage({ error: { name: error.name, message: error.message } }); }
};
