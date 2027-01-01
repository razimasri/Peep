// Exports part of a Hosted library (webui/library-export.js) while the importer
// keeps saving to it: from the newest backup, or where there is none, or today's
// changes are asked for, from a private copy of the whole database (snapshot.mjs).
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { randomUUID } from 'node:crypto';
import { checkSelection, exportName } from '../../webui/library-export.js';

const KEEP = 12 * 3600 * 1000;

// snapshots: snapshot.mjs. fail: an HTTP error. latest(path): the newest backup, { file, created }.
export async function exporter({ area, schema, snapshots, fail, latest }) {
  // Nothing survives a restart: a partial or forgotten export is only disk space.
  await fs.rm(area, { recursive:true, force:true });
  let job;
  const live = current => { if (current !== job || current.cancelled) throw Object.assign(new Error('Export cancelled.'), { name:'AbortError' }); };

  async function run(current) {
    const { directory } = current;
    try {
      await fs.rm(area, { recursive:true, force:true });
      await fs.mkdir(directory, { recursive:true, mode:0o700 });
      const kept = current.fresh ? undefined : await latest(current.path).catch(() => undefined);
      current.from = kept?.created;
      const copy = kept?.file ?? join(directory, 'snapshot');
      if (!kept) {
        // The worker checks the room for what was chosen.
        const { bavail, bsize } = await fs.statfs(directory), { size } = await fs.stat(current.file);
        if (bavail * bsize < size + 2 ** 30) throw new Error(`The server needs ${Math.ceil(size / 2 ** 30 + 1)} GiB of free temporary space to copy this library first.`);
        await snapshots.take(current.file, copy, { live:() => live(current), report:progress => { current.progress = progress; } });
      }
      live(current);
      current.zip = join(directory, 'export.zip');
      current.result = await new Promise((resolve, reject) => {
        const worker = current.worker = new Worker(new URL('./export-worker.mjs', import.meta.url), { workerData:{
          snapshot:copy, own:!kept, library:current.library, directory, zip:current.zip, schema, selection:current.selection, folder:current.name } });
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
      const current = job = { id:randomUUID(), path, file, library, selection, name, fresh:request.fresh === true, progress:{ label:'Starting', value:0, max:1 } };
      current.directory = join(area, current.id);
      current.running = run(current);
    },
    // from: when the backup exported from was made; backup: the newest one now.
    async state(path) {
      const backup = (await latest(path).catch(() => undefined))?.created;
      if (!job || job.path !== path) return { none:true, backup };
      const { id, name, progress, result, error, from } = job;
      return { id, name, progress, result, error, from, backup };
    },
    clear,
    // The finished ZIP, for the server to send.
    file(id) {
      if (!job?.result || job.id !== id) throw fail(404, 'This export is no longer on the server. Export it again.');
      return { path:job.zip, name:job.name + '.zip' };
    },
  };
}
