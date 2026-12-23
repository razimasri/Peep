// Exports part of a Hosted library (webui/library-export.js) while the importer
// keeps saving to it. The database is copied to private temporary storage in
// small pieces, each read inside the server's own write gate, and pages that a
// save changes meanwhile are copied again; the last pass runs in the gate, so
// the copy equals one saved version. Plain reads only: SQLite never opens the
// live file and no lock is taken, so a save waits for one piece at most.
import { promises as fs, constants } from 'node:fs';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { randomUUID } from 'node:crypto';
import { checkSelection, exportName } from '../../webui/library-export.js';

const PIECE = 8 * 1024 * 1024, KEEP = 12 * 3600 * 1000;

// Page ranges of a sqlite-v1 patch (databasePatch in webui/server-files.js).
function patchedRanges(patch) {
  const ranges = [];
  let at = 12;
  for (let left = patch.readUInt32BE(8); left; left--) {
    const length = patch.readUInt32BE(at + 8);
    ranges.push([Number(patch.readBigUInt64BE(at)), length]);
    at += 12 + length;
  }
  return ranges;
}

// serial: the server's write gate. stamp(path): a file's version. fail: an HTTP error.
export async function exporter({ area, schema, serial, stamp, fail }) {
  // Nothing survives a restart: a partial or forgotten export is only disk space.
  await fs.rm(area, { recursive:true, force:true });
  let job;
  const live = current => { if (current !== job || current.cancelled) throw Object.assign(new Error('Export cancelled.'), { name:'AbortError' }); };

  async function snapshot(current, target) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const copy = current.copy = { dirty:[], stale:false };
      const source = await serial(async () => {
        copy.version = await stamp(current.file);
        return fs.open(current.file, constants.O_RDONLY | constants.O_NOFOLLOW);
      });
      const out = await fs.open(target, 'w', 0o600);
      try {
        // Runs inside the gate. False when the file is no longer the one being copied.
        const sound = async () => !copy.stale && await stamp(current.file) === copy.version;
        async function piece(offset, length) {
          const bytes = Buffer.allocUnsafe(length);
          let done = 0;
          while (done < length) {
            const { bytesRead } = await source.read(bytes, done, length - done, offset + done);
            if (!bytesRead) break;
            done += bytesRead;
          }
          return bytes.subarray(0, done);
        }
        const write = async (bytes, offset) => {
          for (let done = 0; done < bytes.length;) done += (await out.write(bytes, done, bytes.length - done, offset + done)).bytesWritten;
        };
        const { size } = await source.stat();
        let ok = true;
        for (let at = 0; ok && at < size; at += PIECE) {
          live(current);
          const bytes = await serial(async () => (ok = await sound()) && piece(at, Math.min(PIECE, size - at)));
          if (ok) await write(bytes, at);
          current.progress = { label:'Copying the library without stopping imports', value:Math.min(at + PIECE, size), max:size, unit:'bytes' };
        }
        // Copy what saves changed; the last few MiB inside the gate.
        while (ok) {
          live(current);
          const done = await serial(async () => {
            if (!(ok = await sound())) return false;
            const { size:end } = await source.stat();
            for (let budget = PIECE; budget > 0 && copy.dirty.length;) {
              const [offset, length] = copy.dirty.shift(), count = Math.min(length, budget, Math.max(0, end - offset));
              if (count) await write(await piece(offset, count), offset);
              if (count < length && offset + count < end) copy.dirty.unshift([offset + count, length - count]);
              budget -= count;
            }
            if (copy.dirty.length) return false;
            await out.truncate(end);
            return true;
          });
          if (done) return;
        }
      } finally { await out.close(); await source.close(); current.copy = undefined; }
    }
    throw new Error('The library kept being replaced while it was copied. Try again.');
  }

  async function run(current) {
    const { directory } = current;
    try {
      await fs.rm(area, { recursive:true, force:true });
      await fs.mkdir(directory, { recursive:true, mode:0o700 });
      // The copy, the new database and its compressed form, at their largest.
      const { bavail, bsize } = await fs.statfs(directory), { size } = await fs.stat(current.file);
      if (bavail * bsize < size * 3 + 2 ** 30) throw new Error(`The server needs ${Math.ceil(size * 3 / 2 ** 30 + 1)} GiB of free temporary space for this export.`);
      const copy = join(directory, 'snapshot');
      await snapshot(current, copy);
      live(current);
      current.zip = join(directory, 'export.zip');
      current.result = await new Promise((resolve, reject) => {
        const worker = current.worker = new Worker(new URL('./export-worker.mjs', import.meta.url), { workerData:{
          snapshot:copy, library:current.library, directory, zip:current.zip, schema, selection:current.selection, folder:current.name } });
        worker.on('message', ({ progress, result, error }) => {
          if (progress) current.progress = progress;
          else if (result) resolve(result);
          else reject(new Error(error));
        });
        worker.on('error', reject);
        worker.on('exit', () => reject(new Error('The export stopped.')));
      });
      live(current);
      for (const name of ['bank', 'packed']) await fs.rm(join(directory, name), { force:true });
      current.expires = setTimeout(() => { if (job === current) void clear(); }, KEEP).unref();
    } catch (error) {
      if (!current.cancelled) { current.error = error.message; console.error('Hosted export:', error.message); }
      await fs.rm(directory, { recursive:true, force:true }).catch(() => {});
    }
  }
  async function clear() {
    const current = job;
    if (!current) return;
    job = undefined;
    current.cancelled = true;
    clearTimeout(current.expires);
    await current.worker?.terminate();
    await current.running;
    await fs.rm(current.directory, { recursive:true, force:true });
  }
  return {
    // One export at a time; a finished one is replaced.
    async start(path, file, library, request) {
      let selection, name;
      try { selection = checkSelection(request); name = exportName(request); }
      catch (error) { throw fail(400, error.message); }
      if (job && !job.result && !job.error) throw fail(409, 'An export is already running.');
      await clear();
      const current = job = { id:randomUUID(), path, file, library, selection, name, progress:{ label:'Starting', value:0, max:1 } };
      current.directory = join(area, current.id);
      current.running = run(current);
    },
    state(path) {
      if (!job || job.path !== path) return { none:true };
      const { id, name, progress, result, error } = job;
      return { id, name, progress, result, error };
    },
    clear,
    // The finished ZIP, for the server to send.
    file(id) {
      if (!job?.result || job.id !== id) throw fail(404, 'This export is no longer on the server. Export it again.');
      return { path:job.zip, name:job.name + '.zip' };
    },
    // The server reports every write to a library database, inside the gate.
    async wrote(file, patch) {
      const copy = job?.file === file && job.copy;
      if (!copy) return;
      if (!patch) { copy.stale = true; return; }
      copy.dirty.push(...patchedRanges(patch));
      copy.version = await stamp(file);
    },
  };
}
