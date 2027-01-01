// Runs one library export off the server's main thread (exporter.mjs), on a
// backup of the database or a private snapshot of it (own), which alone is
// removed after use. Originals are read from the library folder.
import { workerData, parentPort } from 'node:worker_threads';
import { openSync, readSync, writeSync, fstatSync, ftruncateSync, closeSync, constants, promises as fs } from 'node:fs';
import { join } from 'node:path';
import { openSqlite } from '../../webui/sqlite.js';
import { exportLibrary, exportSummary } from '../../webui/library-export.js';

const { snapshot, own, library, directory, zip, schema, selection, folder } = workerData;
// SQLite looks for browser storage in any worker; this one has none.
globalThis.location ??= { href:'http://localhost/?opfs-disable&opfs-wl-disable' };
const wasm = await fs.readFile(new URL('../../webui/vendor/sqlite-wasm-3.55.0/sqlite3.wasm', import.meta.url));
const { Database } = await openSqlite({ wasm });
function fill(fd, bytes, at) {
  let done = 0;
  while (done < bytes.length) {
    const count = readSync(fd, bytes, done, bytes.length - done, at + done);
    if (!count) break;
    done += count;
  }
  return done;
}
function put(fd, bytes, at) {
  for (let done = 0; done < bytes.length;) done += writeSync(fd, bytes, done, bytes.length - done, at + done);
}
const bank = openSync(snapshot, constants.O_RDONLY | constants.O_NOFOLLOW);
const source = { size: fstatSync(bank).size, read(at, length) {
  const bytes = new Uint8Array(length);
  return bytes.subarray(0, fill(bank, bytes, at));
} };
// The new database and its compressed form, which is no larger. The ZIP is
// checked once its size is known (sizing).
async function room() {
  parentPort.postMessage({ progress:{ label:'Choosing papers and documents', value:0, max:1 } });
  const db = new Database(source);
  let databaseBytes;
  try { ({ databaseBytes } = exportSummary(db, selection, source.size)); } finally { db.close(); }
  const { bavail, bsize } = await fs.statfs(directory), needed = databaseBytes * 2 + 2 ** 30;
  if (bavail * bsize < needed) throw new Error(`The server needs ${Math.ceil(needed / 2 ** 30)} GiB of free temporary space for this export.`);
}
const out = await fs.open(zip, 'wx', 0o600);
let last = 0, label;
try {
  await room();
  const result = await exportLibrary({
    Database, schema, folder, source,
    async temporary(name) {
      const fd = openSync(join(directory, name), 'wx+', 0o600);
      let size = 0;
      return { size: () => size, read: (bytes, at) => fill(fd, bytes, at),
        write(bytes, at) { put(fd, bytes, at); size = Math.max(size, at + bytes.length); },
        truncate(length) { ftruncateSync(fd, length); size = length; } };
    },
    async released() { closeSync(bank); if (own) await fs.unlink(snapshot); },
    async repositoryFile(path) {
      if (path.startsWith('/') || path.split('/').some(part => !part || part === '.' || part === '..')) throw new Error('Invalid repository path.');
      try {
        // As pathFor in server.mjs: no symbolic link on the way.
        let current = join(library, 'repository');
        for (const part of ['', ...path.split('/')]) {
          current = join(current, part);
          if ((await fs.lstat(current)).isSymbolicLink()) return null;
        }
        const handle = await fs.open(current, constants.O_RDONLY | constants.O_NOFOLLOW);
        try { return new Uint8Array(await handle.readFile()); } finally { await handle.close(); }
      } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
    },
    async sizing(bytes) {
      const { bavail, bsize } = await fs.statfs(directory);
      if (bavail * bsize < bytes * 1.01 + 2 ** 30) throw new Error(`The server needs ${(bytes / 2 ** 30).toFixed(1)} GiB of free space for this ZIP.`);
    },
    async sink(bytes) { await out.appendFile(bytes); },
    report(progress) {
      if (progress.label === label && Date.now() - last < 250) return;
      label = progress.label; last = Date.now();
      parentPort.postMessage({ progress });
    },
  }, selection);
  await out.sync();
  parentPort.postMessage({ result });
} catch (error) {
  parentPort.postMessage({ error: error.code === 'ENOSPC' ? 'The server ran out of disk space for this export.' : error.message });
} finally { await out.close(); }
