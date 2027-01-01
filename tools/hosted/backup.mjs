// Backups of a Hosted library's database: every question, figure, mark scheme
// and note Peep has saved; and, separately and weekly, of its original papers
// (originals-worker.mjs). A database backup is an ordinary bank.sqlite, taken while the importer keeps saving (snapshot.mjs)
// and kept only after it passes its check (backup-worker.mjs). Older ones are
// removed after that, never before. The folder comes from the server's own
// configuration (backup-root), so a browser cannot choose where files go.
import { promises as fs, constants } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const HOUR = 3600 * 1000, NAME = /^bank \d{4}-\d\d-\d\d \d\d-\d\d-\d\d$/;
// Originals: weekly, the last four. Unchanged files are shared between them.
const ORIGINALS = /^originals \d{4}-\d\d-\d\d \d\d-\d\d-\d\d$/, WEEK = 168 * HOUR, KEEP_ORIGINALS = 4;
const EVERY = [0, 6, 24, 168], KEEP = [3, 7, 14, 30];
const dated = () => new Date().toISOString().slice(0, 19).replace('T', ' ').replaceAll(':', '-');

// bank(rel): a library's database file. recover(file): finishes an interrupted
// save. busy(): the server is updating. replaced(rel): a restore is in place.
export async function backups({ config, root, snapshots, serial, stamp, version: fileVersion, fail, bank, recover, busy, replaced }) {
  const settingsFile = join(config, 'backups.json');
  // Per library path: { every (hours, 0 = off), keep, checked, failed } for the
  // database; { originals (weekly or not), originalsChecked, originalsFailed }.
  const saved = JSON.parse(await fs.readFile(settingsFile, 'utf8').catch(() => '{}'));
  async function remember(rel, change) {
    saved[rel] = { every:0, keep:7, ...saved[rel], ...change };
    await fs.writeFile(settingsFile, JSON.stringify(saved), { mode:0o600 });
  }
  let job;
  const running = () => job && !job.ended;

  async function area(rel) {
    const base = (await fs.readFile(join(config, 'backup-root'), 'utf8').catch(() => '')).trim();
    if (!base) return;
    const library = join(root, rel);
    return { base, folder:join(base, `${basename(library)}-${createHash('sha256').update(library).digest('hex').slice(0, 8)}`) };
  }
  // Finished backups, newest first. The record is written last, so a file without one never passed.
  async function list(folder) {
    const names = (await fs.readdir(folder).catch(() => [])).filter(name => name.endsWith('.json') && NAME.test(name.slice(0, -5))).sort().reverse();
    const found = await Promise.all(names.map(async name => {
      const id = name.slice(0, -5);
      try {
        const record = JSON.parse(await fs.readFile(join(folder, name), 'utf8'));
        if ((await fs.stat(join(folder, id + '.sqlite'))).size !== record.size) return null;
        if (record.authoringSize != null && (await fs.stat(join(folder, id + '.authoring.sqlite'))).size !== record.authoringSize) return null;
        return { id, ...record };
      } catch { return null; }
    }));
    return found.filter(Boolean);
  }
  async function listOriginals(folder) {
    const names = (await fs.readdir(folder).catch(() => [])).filter(name => name.endsWith('.json') && ORIGINALS.test(name.slice(0, -5))).sort().reverse();
    const found = await Promise.all(names.map(async name => {
      const id = name.slice(0, -5);
      try { return (await fs.stat(join(folder, id))).isDirectory() ? { id, ...JSON.parse(await fs.readFile(join(folder, name), 'utf8')) } : null; }
      catch { return null; }
    }));
    return found.filter(Boolean);
  }
  const check = (current, file, open) => new Promise((resolve, reject) => {
    const worker = current.worker = new Worker(new URL('./backup-worker.mjs', import.meta.url), { workerData:{ file, open } });
    worker.on('message', resolve);
    worker.on('error', reject);
    worker.on('exit', () => reject(new Error('The check stopped.')));
  });
  async function room(folder, size) {
    const { bavail, bsize } = await fs.statfs(folder);
    if (bavail * bsize < size + 2 ** 30) throw new Error(`${Math.ceil(size / 2 ** 30 + 1)} GiB of free space is needed in ${folder}.`);
  }
  async function sync(path) { const h = await fs.open(path, 'r'); try { await h.sync(); } finally { await h.close(); } }

  const authoringPath = bankFile => join(dirname(dirname(bankFile)), 'authoring.sqlite');
  const missing = error => { if (error.code !== 'ENOENT') throw error; return null; };

  async function copy(current, live) {
    const { rel, file } = current, place = await area(rel);
    if (!place) throw new Error('No backup folder is set on the server.');
    // The folder itself must exist: a missing one can be a drive that is not mounted.
    if (!(await fs.stat(place.base).catch(() => null))?.isDirectory()) throw new Error(`The backup folder ${place.base} is missing. Check that its drive is connected.`);
    await fs.mkdir(place.folder, { recursive:true, mode:0o700 });
    for (const name of await fs.readdir(place.folder)) if (name.startsWith('.unfinished-')) await fs.rm(join(place.folder, name), { recursive:true, force:true });
    await room(place.folder, (await fs.stat(file)).size);
    const partial = join(place.folder, '.unfinished-' + randomUUID());
    const partialAuthoring = partial + '.authoring.sqlite';
    try {
      await serial(() => recover(file));
      const version = await snapshots.take(file, partial, { live, report:progress => { current.progress = progress; } });
      const created = new Date().toISOString();
      current.progress = { label:'Checking the copy', value:0, max:1 };
      await sync(partial);
      const { damage, ...held } = await check(current, partial, true);
      live();
      if (damage) {
        console.error('Hosted backup, integrity check:', damage);
        throw new Error('The database did not pass its check and may be damaged. This copy was not kept; earlier backups are untouched and can be restored.');
      }
      const id = 'bank ' + dated(), size = (await fs.stat(partial)).size;
      // Authoring is published by rename. Reading one open handle captures
      // either whole revision without waiting for another library save.
      const authoring = await fs.open(authoringPath(file), constants.O_RDONLY | constants.O_NOFOLLOW).catch(missing);
      let authoringVersion = null, authoringSize;
      if (authoring) {
        try {
          const bytes = await authoring.readFile();
          authoringVersion = fileVersion(await authoring.stat({ bigint:true }));
          authoringSize = bytes.length;
          await fs.writeFile(partialAuthoring, bytes, { flag:'wx', mode:0o600 });
          await sync(partialAuthoring);
        } finally { await authoring.close(); }
        await fs.rename(partialAuthoring, join(place.folder, id + '.authoring.sqlite'));
      }
      live();
      await fs.rename(partial, join(place.folder, id + '.sqlite'));
      await fs.writeFile(join(place.folder, id + '.json'), JSON.stringify({ created, scheduled:Boolean(current.scheduled), size, version, authoringVersion, authoringSize, ...held }), { mode:0o600 });
      await sync(place.folder);
      await remember(rel, { checked:created, failed:undefined });
      for (const old of (await list(place.folder)).slice(saved[rel].keep)) for (const end of ['.json', '.sqlite', '.authoring.sqlite']) await fs.rm(join(place.folder, old.id + end), { force:true });
      current.done = id;
    } finally { await fs.rm(partial, { force:true }); await fs.rm(partialAuthoring, { force:true }); }
  }

  async function restore(current, live) {
    const { rel, file } = current, { folder } = await area(rel) ?? {};
    const chosen = folder && (await list(folder)).find(({ id }) => id === current.id);
    if (!chosen) throw new Error('This backup is no longer there.');
    await room(dirname(file), chosen.size);
    // The server hides and refuses names of this form, so nobody opens it early.
    const partial = join(dirname(file), '.peep-write-' + randomUUID());
    try {
      const source = await fs.open(join(folder, chosen.id + '.sqlite'), constants.O_RDONLY | constants.O_NOFOLLOW), out = await fs.open(partial, 'wx', 0o600);
      try {
        let done = 0;
        for await (const bytes of source.createReadStream({ highWaterMark:8 * 1024 * 1024, autoClose:false })) {
          live();
          await out.writeFile(bytes);
          done += bytes.length;
          current.progress = { label:'Copying the backup into the library', value:done, max:chosen.size, unit:'bytes' };
        }
        await out.chmod((await fs.stat(file)).mode & 0o777);
        await out.sync();
      } finally { await out.close(); await source.close(); }
      current.progress = { label:'Checking the copy', value:0, max:1 };
      if ((await check(current, partial, false)).sha256 !== chosen.sha256) throw new Error('The backup has changed since it was made, so it was not used.');
      live();
      await serial(async () => {
        await recover(file);
        for (const suffix of ['-wal', '-journal', '-shm']) if (await fs.lstat(file + suffix).catch(() => null)) throw new Error('Close the library in the other application first.');
        // The present database stays beside the restored one; there is a bank.sqlite at every moment.
        current.kept = `bank before restore ${dated()}.sqlite`;
        await fs.link(file, join(dirname(file), current.kept));
        await fs.rename(partial, file);
        await snapshots.wrote(file);
        await sync(dirname(file));
      });
      current.restored = chosen.id;
      await remember(rel, { failed:undefined });
      replaced(rel);
    } finally { await fs.rm(partial, { force:true }); }
  }

  const originalsWork = (current, workerData) => new Promise((resolve, reject) => {
    const worker = current.worker = new Worker(new URL('./originals-worker.mjs', import.meta.url), { workerData });
    worker.on('message', ({ progress, result }) => { if (progress) current.progress = progress; else resolve(result); });
    worker.on('error', reject);
    worker.on('exit', () => reject(new Error('The copy of the originals stopped.')));
  });
  // The database backup says which originals belong to the library, so it must be recent.
  async function recent(current, live) {
    const { folder } = await area(current.rel) ?? {};
    const newest = async () => (await list(folder))[0];
    let database = folder && await newest();
    if (!database || Date.now() - Date.parse(database.created) > HOUR) { await copy(current, live); database = await newest(); }
    live();
    return { folder:(await area(current.rel)).folder, bank:join((await area(current.rel)).folder, database.id + '.sqlite'), repository:join(dirname(dirname(current.file)), 'repository') };
  }
  async function copyOriginals(current, live) {
    const { folder, bank, repository } = await recent(current, live), [previous] = await listOriginals(folder);
    const partial = join(folder, '.unfinished-' + randomUUID());
    current.done = undefined;
    current.progress = { label:'Looking for new papers', value:0, max:1 };
    try {
      await fs.mkdir(partial, { mode:0o700 });
      const result = await originalsWork(current, { task:'back', repository, target:partial, bank, previous:previous && join(folder, previous.id), suspect:previous?.damaged });
      live();
      await promisify(execFile)('sync', ['-f', partial]);
      const id = 'originals ' + dated(), created = new Date().toISOString();
      await fs.rename(partial, join(folder, id));
      await fs.writeFile(join(folder, id + '.json'), JSON.stringify({ created, scheduled:Boolean(current.scheduled), ...result }), { mode:0o600 });
      await sync(folder);
      await remember(current.rel, { originalsChecked:created, originalsFailed:undefined });
      for (const old of (await listOriginals(folder)).slice(KEEP_ORIGINALS)) {
        await fs.rm(join(folder, old.id + '.json'), { force:true });
        await fs.rm(join(folder, old.id), { recursive:true, force:true });
      }
      current.done = id;
    } finally { await fs.rm(partial, { recursive:true, force:true }); }
  }
  async function returnOriginals(current, live) {
    const { folder, bank, repository } = await recent(current, live), [previous] = await listOriginals(folder);
    if (!previous) throw new Error('There is no backup of the originals yet.');
    current.done = undefined;
    current.returned = await originalsWork(current, { task:'return', repository, previous:join(folder, previous.id), bank });
  }

  async function start(rel, work, more = {}) {
    if (running()) throw fail(409, 'A backup or restore is already running.');
    const current = job = { rel, progress:{ label:'Starting', value:0, max:1 }, ...more };
    const live = () => { if (current.cancelled) throw new Error('Cancelled.'); };
    try { current.file = await bank(rel); } catch (error) { current.ended = true; throw error; }
    void work(current, live).catch(async error => {
      if (current.cancelled) return;
      current.error = error.code === 'ENOSPC' ? 'The disk is full.' : error.message;
      console.error('Hosted backup:', error);
      // A failed backup stays visible until one succeeds.
      const failure = { at:new Date().toISOString(), message:current.error };
      if (work === copy) await remember(rel, { failed:failure }).catch(() => {});
      if (work === copyOriginals) await remember(rel, { originalsFailed:failure }).catch(() => {});
    }).finally(() => { current.ended = true; });
  }

  async function scheduled() {
    // A failed one is tried again after an hour.
    const due = (span, checked, failed) => Date.now() - Date.parse(checked ?? 0) >= span && !(failed && Date.now() - Date.parse(failed.at) < HOUR);
    for (const [rel, { every, checked, failed, originals, originalsChecked, originalsFailed }] of Object.entries(saved)) {
      if (running() || await busy()) return;
      if (!every || !due(every * HOUR, checked, failed)) {
        if (originals && due(WEEK, originalsChecked, originalsFailed) && await area(rel) && await bank(rel).catch(() => null)) await start(rel, copyOriginals, { scheduled:true });
        continue;
      }
      const place = await area(rel), file = await bank(rel).catch(() => null);
      if (!place || !file) continue;
      // Nothing saved since the last one: it still stands.
      const latest = (await list(place.folder))[0];
      const authoringVersion = await stamp(authoringPath(file)).catch(missing);
      if (!failed && latest && latest.version === await stamp(file) && (latest.authoringVersion ?? null) === authoringVersion)
        await remember(rel, { checked:new Date().toISOString() });
      else await start(rel, copy, { scheduled:true });
    }
  }
  setInterval(() => void scheduled().catch(error => console.error('Hosted backup:', error)), 60000).unref();

  return {
    async act(rel, { action, id, every, keep, originals }) {
      if (action === 'start') await start(rel, copy);
      else if (action === 'originals') await start(rel, copyOriginals);
      else if (action === 'return') await start(rel, returnOriginals);
      else if (action === 'restore') {
        if (!NAME.test(id ?? '')) throw fail(400, 'Invalid backup.');
        await start(rel, restore, { id });
      } else if (action === 'cancel') { if (running() && job.rel === rel) { job.cancelled = true; await job.worker?.terminate(); } }
      else if (action === 'settings') {
        if (!EVERY.includes(every) || !KEEP.includes(keep) || typeof originals !== 'boolean') throw fail(400, 'Invalid backup settings.');
        await bank(rel);
        await remember(rel, { every, keep, originals });
      } else throw fail(400, 'Unknown backup operation.');
    },
    // The newest finished backup's database, or nothing; latest: and when it was made.
    async latest(rel) {
      const folder = (await area(rel))?.folder, last = folder && (await list(folder))[0];
      return last && { file:join(folder, last.id + '.sqlite'), created:last.created };
    },
    async newest(rel) { return (await this.latest(rel))?.file; },
    async state(rel) {
      const place = await area(rel), { every = 0, keep = 7, checked, failed, originals = false, originalsFailed } = saved[rel] ?? {};
      const mine = job?.rel === rel ? job : undefined;
      const [here, there] = await Promise.all([dirname(await bank(rel)), place?.base].map(path => path ? fs.stat(path).catch(() => null) : null));
      return { folder:place?.folder, sameDisk:Boolean(here && there && here.dev === there.dev), every, keep, checked, failed, originals, originalsFailed,
        originalBackups:place ? (await listOriginals(place.folder)).map(({ damaged, missing, ...shown }) => ({ ...shown, damaged:damaged.length, missing:missing.length, examples:[...damaged, ...missing].slice(0, 5) })) : [],
        backups:place ? (await list(place.folder)).map(({ version, sha256, ...shown }) => shown) : [],
        ...(mine ? { running:running(), progress:mine.progress, error:mine.error, done:mine.done, restored:mine.restored, kept:mine.kept, returned:mine.returned } : {}) };
    },
  };
}
