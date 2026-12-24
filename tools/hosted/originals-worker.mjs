// Copies a library's originals (repository/) into one dated backup folder, or
// puts missing ones back, off the server's main thread (backup.mjs). Each
// backup folder is complete: a file unchanged since the previous backup is a
// hard link to it, so it takes no more room. Paths and checksums come from the
// newest database backup, never from the live database.
import { workerData, parentPort } from 'node:worker_threads';
import { promises as fs, createReadStream, createWriteStream } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { dirname, join } from 'node:path';

const { task, repository, target, previous, suspect = [], bank } = workerData;
const absent = error => { if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error; return null; };
const file = async path => { const s = await fs.lstat(path).catch(absent); return s?.isFile() ? s : null; };

let recorded;
{
  const { DatabaseSync } = await import('node:sqlite');
  const database = new DatabaseSync(bank, { readOnly:true });
  try { recorded = new Map(database.prepare('SELECT f.relative_path AS path, f.sha256 FROM local_file f JOIN document d ON d.file_id = f.id').all().map(row => [row.path, row.sha256])); }
  finally { database.close(); }
}
// Every regular file below a folder, as [relative path, stat]. Links and unfinished writes are left out.
async function* walk(folder, path = '') {
  for (const entry of await fs.readdir(join(folder, path), { withFileTypes:true }).catch(absent) ?? []) {
    if (entry.name.startsWith('.peep-write-')) continue;
    const name = path ? path + '/' + entry.name : entry.name;
    if (entry.isDirectory()) yield* walk(folder, name);
    else if (entry.isFile()) { const s = await file(join(folder, name)); if (s) yield [name, s]; }
  }
}
// Copies one file, keeping its date, and returns its checksum.
async function copy(from, to, s) {
  const hash = createHash('sha256');
  await fs.mkdir(dirname(to), { recursive:true, mode:0o700 });
  await pipeline(createReadStream(from), new Transform({ transform(bytes, _, next) { hash.update(bytes); next(null, bytes); } }), createWriteStream(to, { flags:'wx', mode:0o600 }));
  await fs.utimes(to, s.atimeMs / 1000, s.mtimeMs / 1000);
  return hash.digest('hex');
}
async function sum(path) { const hash = createHash('sha256'); await pipeline(createReadStream(path), hash); return hash.digest('hex'); }
async function link(from, to) { await fs.mkdir(dirname(to), { recursive:true, mode:0o700 }); await fs.link(from, to); }
let last = 0;
function report(label, value, max) {
  if (Date.now() - last < 250) return;
  last = Date.now();
  parentPort.postMessage({ progress:{ label, value, max, unit:'bytes' } });
}

async function back() {
  if (!await fs.stat(repository).catch(absent)) throw new Error('The library’s folder of originals is missing.');
  const files = [], recheck = new Set(suspect);
  let max = 0, done = 0, needed = 2 ** 30;
  for await (const [path, s] of walk(repository)) {
    // One found damaged last time is read again, whatever its date.
    const old = previous && !recheck.has(path) && await file(join(previous, path));
    const same = Boolean(old) && old.size === s.size && Math.abs(old.mtimeMs - s.mtimeMs) < 5;
    files.push([path, s, same]); max += s.size;
    if (!same) needed += s.size;
  }
  const { bavail, bsize } = await fs.statfs(target);
  if (bavail * bsize < needed) throw new Error(`${Math.ceil(needed / 2 ** 30)} GiB of free space is needed in the backup folder.`);
  const result = { files:0, bytes:0, added:0, addedBytes:0, damaged:[], missing:[], kept:0 }, held = new Set();
  // The previous backup's copy of a file that is damaged or gone from the library.
  async function keep(path, sha256) {
    const old = previous && join(previous, path), s = old && await file(old);
    if (!s || await sum(old) !== sha256) return false;
    await link(old, join(target, path));
    result.kept++; result.files++; result.bytes += s.size; held.add(path);
    return true;
  }
  for (const [path, s, same] of files) {
    const to = join(target, path);
    if (same) await link(join(previous, path), to);
    else {
      let sha256;
      // Moved by the library since it was listed.
      try { sha256 = await copy(join(repository, path), to, s); } catch (error) { absent(error); done += s.size; continue; }
      const expected = recorded.get(path);
      if (expected && expected !== sha256) {
        result.damaged.push(path);
        if (previous && await file(join(previous, path))) {
          await fs.rename(to, to + '.new');
          if (await keep(path, expected)) { await fs.rm(to + '.new'); done += s.size; continue; }
          await fs.rename(to + '.new', to);
        }
      }
      result.added++; result.addedBytes += s.size;
    }
    held.add(path); result.files++; result.bytes += s.size;
    report('Copying the original papers', done += s.size, max);
  }
  for (const [path, sha256] of recorded) if (!held.has(path) && !await file(join(repository, path))) {
    result.missing.push(path);
    await keep(path, sha256);
  }
  // An empty folder means the drive or path is wrong, not that every paper went.
  if (!result.files && recorded.size) throw new Error('No originals were found in the library.');
  return result;
}

// Only files the library lists and does not have; nothing is overwritten.
async function putBack() {
  const result = { returned:0, unavailable:0 };
  let done = 0;
  for (const [path, sha256] of recorded) {
    report('Looking for missing papers', ++done, recorded.size);
    const to = join(repository, path);
    if (await fs.lstat(to).catch(absent)) continue;
    const from = join(previous, path), s = await file(from), partial = join(dirname(to), '.peep-write-' + randomUUID());
    if (!s) { result.unavailable++; continue; }
    try {
      if (await copy(from, partial, s) !== sha256) { result.unavailable++; continue; }
      // Fails rather than replaces, should the library save this file meanwhile.
      await fs.link(partial, to);
      result.returned++;
    } catch (error) { if (error.code !== 'EEXIST') throw error; }
    finally { await fs.rm(partial, { force:true }); }
  }
  return result;
}
parentPort.postMessage({ result:await (task === 'back' ? back : putBack)() });
