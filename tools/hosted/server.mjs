import { pipeline } from 'node:stream/promises';
import { importWorker } from './import-worker.mjs';
import { exporter } from './exporter.mjs';
import { snapshots } from './snapshot.mjs';
import { backups } from './backup.mjs';
import { listener } from './listener.mjs';
import { newlyOver } from '../../webui/budgets.js';
import { readyParts, searchWarmer } from './search-repair.mjs';
import { checkedFiles } from './checked-files.mjs';
import { CATALOGUE_REQUEST, validFacts, validMatches, validPlace, validScheme, validStatistics } from '../../webui/question-place.js';
import { setAside } from './set-aside.mjs';
// Direct LAN UI: authenticated HTTPS and a confined filesystem adapter.
import { createServer } from 'node:https';
import { promises as fs, constants } from 'node:fs';
import { dirname, resolve, join, sep, extname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID, timingSafeEqual, createHash } from 'node:crypto';
import { execFile } from 'node:child_process';

const writer = process.env.PEEP_SQLITE_WRITER;
const config = process.env.PEEP_CONFIG;
if (!config) throw new Error('Launch with tools/hosted/launch.sh');
const root = await fs.realpath((await fs.readFile(join(config, 'root'), 'utf8')).trim());
const password = (await fs.readFile(join(config, 'password'), 'utf8')).trim();
const username = process.env.PEEP_USER || 'node';
const web = fileURLToPath(new URL('../../webui/', import.meta.url));
const schema = fileURLToPath(new URL('../../schema/question_bank.sql', import.meta.url));
// The AI reading contract (schema/ai-document), served for the syllabus dialog.
const contract = new Map(['prompt.txt','response.schema.json'].map(name => ['/ai-document/'+name, fileURLToPath(new URL('../../schema/ai-document/'+name, import.meta.url))]));
const namespace = createHash('sha256').update(root).digest('hex').slice(0, 24);
const expected = Buffer.from('Basic ' + Buffer.from(`${username}:${password}`).toString('base64'));
const types = { '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css', '.json':'application/json', '.svg':'image/svg+xml', '.png':'image/png', '.wasm':'application/wasm', '.woff2':'font/woff2', '.woff':'font/woff', '.sql':'text/plain', '.txt':'text/plain; charset=utf-8' };
let owner, lastSeen = 0;
// An in-app update runs as its own user unit so it survives stopping this service.
const repo = fileURLToPath(new URL('../../', import.meta.url));
const updateLog = join(config, 'update.log'), updateClient = join(config, 'update-client');
const checked = checkedFiles(config);
// Import priority per library path, kept across importer and server restarts.
const priorityFile = join(config, 'priority.json');
const savedPriority = async () => JSON.parse(await fs.readFile(priorityFile, 'utf8').catch(() => '{}'));
// The library the importer works on, and whether it is paused, so a restart
// (an update, a crash, a reboot) resumes it without waiting for a browser.
const importerFile = join(config, 'importer.json');
const rememberImporter = () => worker.job && fs.writeFile(importerFile, JSON.stringify({ path:worker.job.path, paused:worker.job.paused,
  viewed:worker.job.viewed, exam:worker.job.exam, approved:worker.job.approved }), { mode:0o600 })
  .catch(e => console.error('Could not remember the importer: ' + e.message));
const started = Date.now();
let updater, updateWatch;
const updating = () => new Promise(done => execFile('systemctl', ['--user','is-active','--quiet','peep-update'], error => done(!error)));
async function startUpdate() {
  if (updater || await updating()) throw fail(409, 'An update is already running.');
  const token = randomUUID();
  const env = { PATH:process.env.PATH, XDG_CONFIG_HOME:dirname(config), PEEP_UPDATE_CLIENT:token,
    PEEP_PORT:process.env.PEEP_PORT, PEEP_BIND:process.env.PEEP_BIND, PEEP_USER:username, PEEP_LIBRARY_PATH:worker.job?.path ?? '' };
  await new Promise((done, reject) => execFile('systemd-run', ['--user','--unit=peep-update','--collect',
    ...Object.entries(env).filter(([,v]) => v !== undefined).map(([k,v]) => `--setenv=${k}=${v}`),
    'bash','-c','cd "$1" && exec bash tools/hosted/update.sh --restart >"$0" 2>&1', updateLog, repo],
    error => error ? reject(fail(500, 'Could not start the update. Check systemd-run.')) : done()));
  await fs.writeFile(updateClient, token, { mode:0o600 });
  // The update's own session now owns the library; browsers wait until it ends.
  updater = owner = token; lastSeen = Date.now();
  watchUpdate();
}
function watchUpdate() {
  clearInterval(updateWatch);
  updateWatch = setInterval(async () => {
    if (await updating()) return;
    clearInterval(updateWatch);
    if (owner === updater) owner = undefined;
    updater = undefined;
    await fs.rm(updateClient, { force:true });
  }, 5000);
}
// A server restarted by the update keeps browsers waiting until it resumes imports.
if (await updating()) {
  updater = (await fs.readFile(updateClient, 'utf8').catch(() => '')).trim() || undefined;
  if (updater) watchUpdate();
}
const fail = (status, message, name = 'OperationError') => Object.assign(new Error(message), { status, name });
function claim(req) {
  if (req.worker) {
    if (req.worker !== worker.job) throw fail(409, 'Worker superseded.');
    return;
  }
  const client = req.headers['x-peep-client'];
  if (!/^[a-f0-9-]{36}$/.test(client || '')) throw fail(400, 'Missing browser session. Reload Peep.');
  if (updater && client !== updater) throw fail(503, 'Hosted is updating. Peep reloads when the server is back.', 'InvalidStateError');
  if (owner && owner !== client && Date.now() - lastSeen < 120000) throw fail(409, 'This server library is open in another tab, browser or device, or was until moments ago. Close it there, or wait two minutes after closing it, then retry.', 'InvalidStateError');
  owner = client; lastSeen = Date.now();
}
function relative(value) {
  if (typeof value !== 'string' || value.includes('\\') || value.includes('\0') || value.startsWith('/') || value.split('/').some(p => p === '..' || p === '.' || p.startsWith('.peep-write-'))) throw fail(400, 'Invalid library path.');
  return value;
}
async function pathFor(value, missing = false) {
  const rel = relative(value);
  let current = root;
  const parts = rel.split('/').filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    current = join(current, parts[i]);
    try {
      const stat = await fs.lstat(current);
      if (stat.isSymbolicLink()) throw fail(403, 'Symbolic links are not accessible from Hosted.');
    } catch (e) {
      if (e.code === 'ENOENT' && missing && i === parts.length - 1) return current;
      throw e;
    }
  }
  return current;
}
const version = s => `${s.dev}:${s.ino}:${s.size}:${s.mtimeNs}:${s.ctimeNs}`;
async function stamp(path) { return version(await fs.stat(path, { bigint:true })); }

// Correlate a lock refusal with a later commit of the SAME patch. Don't
// retain patch bytes, hash ordinary saves, or assume the next save is a retry.
const blocked = new Map();
function logContention(file, baseline, patch, actor, error, stderr) {
  const previous = blocked.get(file);
  if (error?.code !== 4 && !previous) return;
  const digest = createHash('sha256').update(baseline).update(patch).digest('hex');
  const id = digest.slice(0, 16);
  if (error?.code === 4) {
    if (!previous && blocked.size >= 32) blocked.delete(blocked.keys().next().value);
    blocked.set(file, digest);
    console.warn(`Hosted SQLite: ${stderr.trim()} (${actor}, patch ${id}, not committed)`);
  } else if (!error) {
    blocked.delete(file);
    console.info(`Hosted SQLite: ${actor} committed patch ${id} after contention (${
      previous === digest ? 'same patch' : 'different from ' + previous.slice(0, 16)})`);
  }
}

// The helper runs one native SQLite transaction in its own process. No
// other process in Hosted opens this inode for writing during the transaction.
function nativeWrite(file, baseline, patch, actor) {
  return new Promise((resolve, reject) => {
    const child = execFile(writer, [file, baseline], (error, stdout, stderr) => {
      if (patch) logContention(file, baseline, patch, actor, error, stderr);
      if (!error) { resolve(stdout.trim()); return; }
      if (error.code !== 4 || !patch) console.error("Hosted SQLite:", patch ? "publication" : "recovery", stderr.trim() || error.code);
      if (error.code === 2) reject(fail(409, "Library changed before commit.", "LibraryChanged"));
      // Not a change: nothing was written, and the same save may be sent again.
      else if (error.code === 4) reject(fail(409, "The library is in use by another program.", "LibraryBusy"));
      else reject(fail(500, "SQLite could not publish the library. Check the Hosted server log."));
    });
    child.stdin.on("error", error => {
      // An early rejection also closes the pipe. The exit code above gives
      // the reason; a short stream can never pass the helper's framing checks.
      if (error.code !== "EPIPE") reject(error);
    });
    child.stdin.end(patch);
  });
}

async function recoverIfNeeded(file) {
  const journal = await fs.lstat(file + '-journal').catch(e => {
    if (e.code !== 'ENOENT') throw e;
  });
  if (!journal) return;
  if (!journal.isFile() || journal.nlink !== 1 || (await fs.lstat(file)).nlink !== 1)
    throw fail(409, "Cannot safely recover this SQLite journal.");
  for (const suffix of ['-wal','-shm']) {
    try { await fs.lstat(file + suffix); throw fail(409, "Library is in use."); }
    catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  await nativeWrite(file, 'recover');
  await copies.wrote(file);
  // A cold or externally held journal is still a conflict.
  try { await fs.lstat(file + '-journal'); throw fail(409, "Close the other SQLite writer and reopen the library."); }
  catch (e) { if (e.code !== 'ENOENT') throw e; }
}

async function body(req, limit = 512 * 1024 * 1024) {
  const chunks = []; let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size > limit) throw fail(413, 'File exceeds the 512 MiB transfer limit.'); chunks.push(chunk); }
  return Buffer.concat(chunks);
}
function json(res, data, status = 200) { res.writeHead(status, { 'Content-Type':'application/json' }); res.end(JSON.stringify(data)); }
// Only one filesystem mutation is in flight, including compare-and-replace.
let tail = Promise.resolve();
function serial(operation) { const result = tail.then(operation); tail = result.catch(() => {}); return result; }

// Prototype only. No arbitrary SQL or access to the authoritative scan.
let searchPending = false;
const hostedSearchEnabled = process.env.PEEP_HOSTED_SEARCH !== '0';
async function hostedSearch(req, res, rel) {
  if (searchPending) {
    console.log('Hosted search: busy');
    throw fail(503, 'Hosted search is busy. Use the local reader.');
  }
  const started = performance.now();
  let queued, outcome = 'unavailable';
  searchPending = true;
  try {
    const baseline = req.headers['x-peep-version'];
    const { term, edge = null, reverse = false, count = false, locale } = JSON.parse((await body(req, 4096)).toString());
    if (typeof baseline !== 'string' || typeof term !== 'string' || term.length > 256 ||
        !/^.{3}/us.test(term) || term.includes('\0') || (edge !== null && !Number.isSafeInteger(edge)) ||
        typeof reverse !== 'boolean' || typeof count !== 'boolean' || typeof locale !== 'string' || locale.length > 64)
      throw fail(400, 'Invalid search request.');
    const waiting = performance.now();
    await serial(async () => {
      queued = Math.round(performance.now() - waiting);
      const file = await pathFor([rel, 'database/bank.sqlite'].filter(Boolean).join('/'));
      if (await stamp(file) !== baseline)
        throw fail(409, 'The library changed. Reopen it.', 'LibraryChanged');
      // Do not run recovery or open a WAL database through this read path.
      for (const suffix of ['-wal', '-shm', '-journal']) {
        if (await fs.lstat(file + suffix).catch(error => {
          if (error.code !== 'ENOENT') throw error;
        })) return json(res, { available:false });
      }
      const result = await new Promise((resolve, reject) => {
        // A process deadline also releases the SQLite read lock if a query
        // is still executing inside native code.
        const child = execFile(process.execPath, [fileURLToPath(new URL('search-worker.mjs', import.meta.url))],
          { timeout:1500, killSignal:'SIGKILL', maxBuffer:16 * 1024 }, (error, stdout) => {
          if (error) return reject(fail(503, 'Hosted search unavailable. Use the local reader.'));
          try { resolve(JSON.parse(stdout)); }
          catch { reject(fail(503, 'Hosted search unavailable. Use the local reader.')); }
        });
        child.stdin.on('error', () => {});
        child.stdin.end(JSON.stringify({ file, term, edge, reverse, count, locale }));
      });
      if (await stamp(file) !== baseline)
        throw fail(409, 'The library changed. Reopen it.', 'LibraryChanged');
      if (result) outcome = 'ok';
      return json(res, result ? { available:true, version:baseline, ...result } : { available:false });
    });
  } catch (error) {
    outcome = error.name === 'LibraryChanged' ? 'stale' : String(error.status || 500);
    throw error;
  } finally {
    searchPending = false;
    console.log(`Hosted search: ${outcome}, total=${Math.round(performance.now() - started)}ms, gate wait=${queued ?? '-'}ms`);
  }
}
// The browser asks for bounded catalogue rows, not raw SQLite pages. Keep
// the native transaction short; a writer can proceed as soon as it closes.
let cataloguePending = false;
// Every document's place and state, for the Catalogue (catalogue-overview.js),
// and what a scheme of work reads (scheme-questions.js).
// It stands by itself, so it needs no version and holds up no other request:
// its reader takes SQLite's own shared lock, and a save it meets is sent again.
// The last one is kept in the configuration folder, never in the library.
const overviews = new Map();
// What a reader says of the budget it went over (webui/budgets.js).
function noteBudget(stderr) {
  for (const line of stderr.toString().split('\n')) if (line.startsWith('[Peep budget]') && newlyOver(line)) console.warn(line);
}
// A reader stopped at its time limit, not for an answer too long or a fault.
const late = error => error.killed && error.code == null;
// Nor is the list the importer plans from (webui/planning-list.js).
const KEPT = { overview:'catalogue-', planning:'planning-' };
function longData(rel, request) {
  const key = JSON.stringify([rel, request]);
  if (!overviews.has(key)) {
    const reading = (async () => {
      const file = await pathFor([rel, 'database/bank.sqlite'].filter(Boolean).join('/'));
      const keep = KEPT[request.operation] ? join(config, KEPT[request.operation] + createHash('sha256').update(root + '\n' + rel).digest('hex').slice(0, 16) + '.json.gz') : undefined;
      const old = keep || request.operation === 'statistics' ? undefined : await backup.newest(rel).catch(() => undefined);
      return new Promise((resolve, reject) => {
        const child = execFile(process.execPath, [fileURLToPath(new URL('catalogue-worker.mjs', import.meta.url))],
          { timeout:request.operation === 'planning' ? 600000 : keep ? 180000 : 55000, killSignal:'SIGKILL', maxBuffer:128 * 1024 * 1024, encoding:'buffer' }, (error, stdout, stderr) => {
          noteBudget(stderr);
          if (!error) return resolve(stdout);
          console.error(`Hosted catalogue ${request.operation}: ` + (stderr.toString().trim().slice(-500) || error.message));
          if (!keep && late(error)) return reject(fail(504, 'The server could not read these questions in time.'));
          reject(fail(503, keep ? 'The server could not read the catalogue. Try Refresh catalogue in a minute.' : 'The server could not read these questions.'));
        });
        child.stdin.on('error', () => {});
        child.stdin.end(JSON.stringify({ file, keep, backup:old, request }));
      });
    })();
    overviews.set(key, reading);
    reading.catch(() => {}).finally(() => overviews.delete(key));
  }
  return overviews.get(key);
}
// Kept up to date while the importer works, so that its next start has few saves to add.
setInterval(() => { if (worker.job && !worker.job.paused && !updater) longData(worker.job.path, { operation:'planning' }).catch(() => {}); }, 3600000).unref();
async function longRead(res, rel, request) {
  const data = await longData(rel, request);
  res.writeHead(200, { 'Content-Type':'application/json', 'Content-Encoding':'gzip', 'Content-Length':data.length });
  res.end(data);
}
// For the importer, before it prepares a save: the next pieces of the question
// facts, or the next questions of a search index under repair, made ready here. Read without locks or the publication gate,
// so nobody waits for it; a file that changed meanwhile gives no answer.
async function searchRepair(req, res, rel) {
  const baseline = req.headers['x-peep-version'], file = await pathFor([rel, 'database/bank.sqlite'].filter(Boolean).join('/'));
  const same = async () => await stamp(file) === baseline && !(await fs.lstat(file + '-journal').catch(() => null));
  const ready = repairing.running() && await same() ? await readyParts(file) : null;
  return json(res, ready && await same() ? ready : {});
}
async function hostedCatalogue(req, res, rel) {
  const baseline = req.headers['x-peep-version'];
  const query = JSON.parse((await body(req, CATALOGUE_REQUEST)).toString());
  if (query?.operation === 'overview') return longRead(res, rel, { operation:'overview' });
  if (query?.operation === 'statistics') {
    if (!validStatistics(query)) throw fail(400, 'Invalid question statistics request.');
    return longRead(res, rel, query);
  }
  if (query?.operation === 'scheme' || query?.operation === 'facts') {
    if (!(query.operation === 'scheme' ? validScheme : validFacts)(query)) throw fail(400, 'Invalid request for a scheme of work.');
    return longRead(res, rel, query);
  }
  if (typeof baseline !== 'string' || !query || !['page', 'papers', 'points', 'matches', 'syllabuses', 'assets', 'fileSubjects'].includes(query.operation))
    throw fail(400, 'Invalid catalogue request.');
  if (query.operation === 'page' && (
      typeof query.snapshot !== 'string' || query.snapshot.length > 100 || typeof query.count !== 'boolean' ||
      (query.limit != null && (!Number.isSafeInteger(query.limit) || query.limit < 1 || query.limit > 100)) ||
      (query.place != null && !validPlace(query.place)) ||
      (query.move != null && (!['next', 'prev', 'last', 'query'].includes(query.move.direction) ||
        (['next', 'prev'].includes(query.move.direction) && !Number.isSafeInteger(query.move.edge))))))
    throw fail(400, 'Invalid catalogue page.');
  if (query.operation === 'matches' && !validMatches(query)) throw fail(400, 'Invalid catalogue search.');
  if (query.operation === 'assets') {
    const filters = query.filters;
    if (!filters || typeof filters.kind !== 'string' || filters.kind.length > 64 ||
        typeof filters.term !== 'string' || filters.term.length > 256 ||
        (filters.before != null && !Number.isSafeInteger(filters.before)) ||
        (filters.pairs != null && (!Array.isArray(filters.pairs) ||
          filters.pairs.some(pair => !Array.isArray(pair) || pair.length !== 2 ||
            pair.some(value => typeof value !== 'string' || value.length > 200)))))
      throw fail(400, 'Invalid file catalogue filters.');
  }
  if (cataloguePending) throw fail(503, 'Hosted catalogue is busy.');
  cataloguePending = true;
  try {
    await serial(async () => {
      const file = await pathFor([rel, 'database/bank.sqlite'].filter(Boolean).join('/'));
      if (await stamp(file) !== baseline)
        throw fail(409, 'The library changed. Reopen it.', 'LibraryChanged');
      for (const suffix of ['-wal', '-shm', '-journal']) {
        if (await fs.lstat(file + suffix).catch(error => {
          if (error.code !== 'ENOENT') throw error;
        })) throw fail(503, 'Hosted catalogue cannot read this snapshot.');
      }
      const result = await new Promise((resolve, reject) => {
        const child = execFile(process.execPath, [fileURLToPath(new URL('catalogue-worker.mjs', import.meta.url))],
          { timeout:query.operation === 'matches' ? 8000 : ['papers', 'points'].includes(query.operation) ? 15000 : 2500, killSignal:'SIGKILL', maxBuffer:32 * 1024 * 1024 }, (error, stdout, stderr) => {
          noteBudget(stderr);
          if (error) return reject(late(error) ? fail(504, 'The server could not read this in time.') : fail(503, 'Hosted catalogue unavailable.'));
          try { resolve(JSON.parse(stdout)); }
          catch { reject(fail(503, 'Hosted catalogue unavailable.')); }
        });
        child.stdin.on('error', () => {});
        child.stdin.end(JSON.stringify({ file, request:query }));
      });
      if (await stamp(file) !== baseline)
        throw fail(409, 'The library changed. Reopen it.', 'LibraryChanged');
      return json(res, { ...result, version:baseline });
    });
  } finally { cataloguePending = false; }
}

// A viewer reads the library database in pieces of one version, so the importer
// must not publish under it. Each viewer range read extends a short lease;
// importer publication waits for the lease to lapse (up to a bound, so a viewer
// cannot stall imports indefinitely) and rechecks it inside the gate.
const READ_LEASE = 5000, READ_LEASE_LIMIT = 120000;
let readLease = 0;
const publishesBank = (req, url) => req.worker && req.method === 'PUT' && url.pathname === '/api/file' && basename(url.searchParams.get('path') ?? '') === 'bank.sqlite';
async function publication(req, res, url) {
  const deadline = Date.now() + READ_LEASE_LIMIT;
  for (;;) {
    while (Date.now() < Math.min(readLease, deadline)) await new Promise(resolve => setTimeout(resolve, Math.min(readLease, deadline) - Date.now()));
    const done = await serial(async () => {
      if (Date.now() < readLease && Date.now() < deadline) return false;
      await api(req, res, url);
      return true;
    });
    if (done) return;
  }
}
// Media originals for <audio>, which cannot send Peep's headers: the browser's
// own Sec-Fetch-Site must say same-origin, and the client and namespace come in
// the query. Read-only, a repository media file only, with standard ranges so
// the player seeks without reading the whole file.
const mediaTypes = { '.mp3':'audio/mpeg' };
async function media(req, res, url) {
  if (req.headers['sec-fetch-site'] !== 'same-origin') throw fail(403, 'Cross-site media request refused.');
  if (url.searchParams.get('namespace') !== namespace) throw fail(409, 'Server library root changed. Reload Peep.');
  claim({ headers:{ 'x-peep-client':url.searchParams.get('client') } });
  const rel = relative(url.searchParams.get('path') ?? '');
  const type = mediaTypes[extname(rel).toLowerCase()];
  if (!type || !/(^|\/)repository\//.test(rel)) throw fail(403, 'Only media originals in a library repository can be played.');
  const h = await fs.open(await pathFor(rel), constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const s = await h.stat();
    if (!s.isFile()) throw fail(400, 'Not a file.');
    const headers = { 'Content-Type':type, 'Accept-Ranges':'bytes', 'Content-Disposition':'inline', 'Content-Security-Policy':"sandbox; default-src 'none'" };
    let start = 0, end = s.size - 1, status = 200;
    // One range; any other form is ignored and the whole file is sent.
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    if (range && (range[1] || range[2])) {
      if (range[1]) { start = Number(range[1]); if (range[2]) end = Math.min(end, Number(range[2])); }
      else start = Math.max(0, s.size - Number(range[2]));
      if (start > end) { res.writeHead(416, { 'Content-Range':`bytes */${s.size}` }).end(); return; }
      status = 206;
      headers['Content-Range'] = `bytes ${start}-${end}/${s.size}`;
    }
    headers['Content-Length'] = String(Math.max(0, end - start + 1));
    res.writeHead(status, headers);
    if (end < start) { res.end(); return; }
    await pipeline(h.createReadStream({ start, end, autoClose:false }), res);
  } finally { await h.close(); }
}
const copies = snapshots({ serial, stamp });
// Exporting part of a library (exporter.mjs). Never through the write gate:
// the export itself takes turns in it.
const exports = await exporter({ area:join(config, 'exports'), schema:await fs.readFile(schema, 'utf8'), snapshots:copies, fail,
  latest:rel => backup.latest(rel) });
// Copies of a library's database (backup.mjs), made now or on a schedule. As
// exports, never through the write gate.
const backup = await backups({ config, root, snapshots:copies, serial, stamp, version, fail,
  bank:rel => pathFor([rel, 'database/bank.sqlite'].filter(Boolean).join('/')),
  recover:file => recoverIfNeeded(file), busy:async () => Boolean(updater) || await updating(),
  replaced(rel) { if (worker.job?.path === rel) worker.reopen('Hosted library restored from a backup; restarting the importer.'); } });
async function exportFile(req, res, url) {
  // A download link cannot send Peep's headers: checked as media is.
  if (req.headers['sec-fetch-site'] !== 'same-origin') throw fail(403, 'Cross-site download refused.');
  if (url.searchParams.get('namespace') !== namespace) throw fail(409, 'Server library root changed. Reload Peep.');
  claim({ headers:{ 'x-peep-client':url.searchParams.get('client') } });
  const { path, name } = exports.file(url.searchParams.get('id'));
  const h = await fs.open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    res.writeHead(200, { 'Content-Type':'application/zip', 'Content-Length':String((await h.stat()).size),
      'Content-Disposition':`attachment; filename*=UTF-8''${encodeURIComponent(name)}` });
    await pipeline(h.createReadStream({ autoClose:false }), res);
  } finally { await h.close(); }
}
// Authoring is a small, whole-file save, independent of the bank's gate and
// the viewer lease. This queue covers only the final compare and rename.
let authoringTail = Promise.resolve();
async function authoring(req, res, rel) {
  await pathFor([rel, 'database/bank.sqlite'].filter(Boolean).join('/'));
  const file = await pathFor([rel, 'authoring.sqlite'].filter(Boolean).join('/'), true);
  if (req.method === 'GET') {
    const handle = await fs.open(file, constants.O_RDONLY | constants.O_NOFOLLOW)
      .catch(error => { if (error.code !== 'ENOENT') throw error; });
    if (!handle) return res.writeHead(204).end();
    try {
      const data = await handle.readFile();
      return res.writeHead(200, { 'Content-Type':'application/octet-stream',
        'X-Peep-Version':version(await handle.stat({ bigint:true })) }).end(data);
    } finally { await handle.close(); }
  }
  if (req.method !== 'PUT') throw fail(405, 'Method not allowed.');
  const baseline = req.headers['x-peep-version'];
  const data = await body(req, 64 * 1024 * 1024);
  if (data.length < 100 || data.subarray(0, 16).toString() !== 'SQLite format 3\0' ||
      data.readUInt32BE(60) !== 1 || data.readUInt32BE(68) !== 1346715989)
    throw fail(400, 'Expected a Peep authoring v1 database.');
  const tmp = join(dirname(file), '.peep-write-' + randomUUID());
  try {
    const handle = await fs.open(tmp, 'wx', 0o600);
    try { await handle.writeFile(data); await handle.sync(); } finally { await handle.close(); }
    const publish = authoringTail.then(async () => {
      if (updater) throw fail(503, 'Hosted is updating. Retry after it reopens.');
      const current = await stamp(file).catch(error => {
        if (error.code === 'ENOENT') return 'missing';
        throw error;
      });
      if (current !== baseline)
        throw fail(409, 'The authoring file changed elsewhere. Export your unsaved work before reopening the library.', 'AuthoringChanged');
      await fs.rename(tmp, file);
      if (!(await fs.readFile(file)).equals(data)) throw fail(500, 'Could not verify saved authoring.');
      const dir = await fs.open(dirname(file), 'r');
      try { await dir.sync(); } finally { await dir.close(); }
    });
    authoringTail = publish.catch(() => {});
    await publish;
    return json(res, {});
  } finally { await fs.rm(tmp, { force:true }); }
}

async function api(req, res, url) {
  if (url.pathname === '/api/config' && req.method === 'GET') return json(res, { namespace, name:basename(root) });
  if (!req.worker && url.pathname === '/api/media' && req.method === 'GET') return media(req, res, url);
  if (!req.worker && url.pathname === '/api/export/file' && req.method === 'GET') return exportFile(req, res, url);
  // Custom header plus strict Origin validation prevent cross-site filesystem requests.
  const origin = req.headers.origin;
  if (!req.worker && origin && origin !== `https://${req.headers.host}`) throw fail(403, 'Cross-origin request refused.');
  if (req.headers['x-peep-namespace'] !== namespace) throw fail(409, 'Server library root changed. Reload Peep.');
  if (!req.worker && url.pathname === '/api/release' && req.method === 'POST') {
    if (owner === req.headers['x-peep-client']) owner = undefined;
    return json(res,{});
  }
  if (req.worker && ['/api/report', '/api/reading'].includes(url.pathname) && req.method === 'POST') {
    const value = JSON.parse((await body(req, 1024 * 1024)).toString());
    claim(req); // The worker may have been replaced while receiving the body.
    if (url.pathname === '/api/reading') {
      worker.reading(value);
      return json(res, {});
    }
    worker.report(value);
    return json(res, { ...worker.job, confirm:hearing.confirmations(worker.job.path, worker.job.confirm) });
  }
  if (req.worker && url.pathname === '/api/planning' && req.method === 'GET') return longRead(res, worker.job.path, { operation:'planning' });
  // The importer's browser is new at every start: the files it has checked are
  // kept here, or each start would read them all again.
  if (req.worker && url.pathname === '/api/checked') {
    claim(req);
    if (req.method === 'GET') {
      res.writeHead(200, { 'Content-Type':'application/x-ndjson' });
      return res.end(await checked.read(worker.job.path));
    }
    if (req.method === 'POST') {
      const { path } = worker.job, { rows, removed } = JSON.parse((await body(req, 64 * 1024 * 1024)).toString());
      if (!Array.isArray(rows) || !Array.isArray(removed)) throw fail(400, 'Invalid checks.');
      await checked.write(path, rows, removed);
      return json(res, {});
    }
  }
  if (!req.worker && url.pathname === '/api/update') {
    if (req.method === 'POST') { claim(req); await startUpdate(); }
    const log = await fs.readFile(updateLog, 'utf8').catch(() => '');
    return json(res, { active:Boolean(updater) || await updating(), started, log:log.slice(-4000) });
  }
  if (!req.worker && url.pathname === '/api/authoring')
    return authoring(req, res, relative(url.searchParams.get('path') ?? ''));
  claim(req);
  if (url.pathname === '/api/heartbeat' && req.method === 'POST') return json(res, {});
  const rel = relative(url.searchParams.get('path') ?? '');
  if (hostedSearchEnabled && !req.worker &&
      url.pathname === '/api/question-search' && req.method === 'POST')
    return hostedSearch(req, res, rel);
  if (req.worker && url.pathname === '/api/search-repair' && req.method === 'POST') return searchRepair(req, res, rel);
  if (!req.worker && url.pathname === '/api/question-catalogue' && req.method === 'POST')
    return hostedCatalogue(req, res, rel);
  if (url.pathname === '/api/export' && !req.worker) {
    if (req.method === 'POST') await exports.start(rel, await pathFor([rel, 'database/bank.sqlite'].filter(Boolean).join('/')), await pathFor(rel), JSON.parse((await body(req, 1024 * 1024)).toString()));
    else if (req.method === 'DELETE') await exports.clear();
    return json(res, await exports.state(rel));
  }
  if (url.pathname === '/api/backups' && !req.worker) {
    if (req.method === 'POST') await backup.act(rel, JSON.parse((await body(req, 4096)).toString()));
    return json(res, await backup.state(rel));
  }
  // A copy of the library's database beside it, taken inside the write gate
  // before a merge (webui/merge-dialog.js).
  if (url.pathname === '/api/backup' && !req.worker && req.method === 'POST') {
    const file = await pathFor([rel, 'database/bank.sqlite'].filter(Boolean).join('/'));
    await recoverIfNeeded(file);
    const { bavail, bsize } = await fs.statfs(dirname(file));
    if (bavail * bsize < (await fs.stat(file)).size + 2 ** 30) throw fail(507, 'The server has no room for a copy of this library’s database.');
    const name = `bank before merge ${new Date().toISOString().slice(0, 19).replace('T', ' ').replaceAll(':', '-')}.sqlite`, target = join(dirname(file), name);
    try { await fs.copyFile(file, target, constants.COPYFILE_FICLONE | constants.COPYFILE_EXCL); }
    catch (error) { if (error.code !== 'EEXIST') await fs.unlink(target).catch(() => {}); throw error; }
    return json(res, { name });
  }
  if (url.pathname === '/api/jobs' && !req.worker) {
    if (req.method === 'POST') {
      const { action, paused, priority, sha256, documents, recordings, updates, key } = JSON.parse((await body(req,256 * 1024)).toString());
      if (action === 'watch') {
        const db = await pathFor([rel, 'database/bank.sqlite'].filter(Boolean).join('/'));
        if (!(await fs.stat(db)).isFile()) throw fail(400,'Choose a Peep library.');
        await worker.start(rel);
        if (worker.job?.path === rel && worker.job.priority === undefined) {
          const saved = (await savedPriority())[rel];
          if (Array.isArray(saved)) worker.job.priority = saved;
        }
        await rememberImporter();
      } else if (worker.job?.path === rel) {
        if (action === 'pause') { worker.job.paused = Boolean(paused); await rememberImporter(); }
        if (action === 'scan') worker.job.scan++;
        // A file set aside after stopping the importer twice is read again.
        if (action === 'retry') {
          if (typeof key !== 'string') throw fail(400, 'Invalid file.');
          worker.retry(key);
        }
        // The paper being viewed is updated first; relayed to the importer with each report.
        if (action === 'viewed') {
          if (!/^[0-9a-f]{64}$/.test(sha256 ?? '')) throw fail(400, 'Invalid document.');
          worker.job.viewed = [sha256, ...(worker.job.viewed ?? []).filter(other => other !== sha256)].slice(0, 20);
          await rememberImporter();
        }
        // So are the papers of the exam being made, after the ones viewed.
        if (action === 'exam') {
          if (!Array.isArray(documents) || documents.length > 100 || documents.some(d => !/^[0-9a-f]{64}$/.test(d))) throw fail(400, 'Invalid documents.');
          worker.job.exam = documents;
          await rememberImporter();
        }
        // Held updates the person approved (whiskers.js heldKey); none withdraws those waiting.
        if (action === 'approve') {
          if (!Array.isArray(updates) || updates.length > 2000 || updates.some(u => !/^\d{1,12}:\d{1,12}:\d{1,12}$/.test(u))) throw fail(400, 'Invalid updates.');
          worker.job.approved = updates.length ? [...new Set([...updates, ...(worker.job.approved ?? [])])].slice(0, 2000) : [];
          await rememberImporter();
        }
        // Import priority lives in the importer's browser; the viewer's choice is relayed with each report.
        if (action === 'priority') {
          if (!Array.isArray(priority) || priority.length > 100 || priority.some(p => typeof p !== 'string' || p.length > 1024)) throw fail(400, 'Invalid import priority.');
          worker.job.priority = priority;
          await fs.writeFile(priorityFile, JSON.stringify({ ...await savedPriority(), [rel]:priority }), { mode:0o600 });
        }
        // Recording confirmations are relayed to the importer, which applies each only to
        // a waiting recording with the same import path and bytes.
        if (action === 'confirm') {
          if (!Array.isArray(recordings) || !recordings.length || recordings.length > 200
            || recordings.some(r => typeof r?.path !== 'string' || !r.path.startsWith('import/') || r.path.length > 1024 || !/^[0-9a-f]{64}$/.test(r.sha256 ?? ''))) throw fail(400, 'Invalid recordings.');
          const at = new Date().toISOString(), chosen = recordings.map(({ path, sha256 }) => ({ path, sha256, at }));
          worker.job.confirm = [...chosen, ...(worker.job.confirm ?? []).filter(old => !chosen.some(c => c.path === old.path))].slice(0, 200);
        }
      }
    }
    const state = worker.state(rel);
    return json(res, { ...state, recordings:hearing.describe(rel, state.recordings) });
  }
  if (url.pathname === '/api/entries' && req.method === 'GET') {
    const dir = await pathFor(rel);
    let entries = await fs.readdir(dir, { withFileTypes:true });
    if (writer && basename(dir) === 'database' && entries.some(entry => entry.name === 'bank.sqlite-journal')) {
      await recoverIfNeeded(await pathFor(rel + '/bank.sqlite'));
      entries = await fs.readdir(dir, { withFileTypes:true });
    }
    // Files carry size and modification time (as X-Peep-Modified gives it), so discovery need not download them.
    return json(res, await Promise.all(entries.filter(e => !e.isSymbolicLink() && !e.name.startsWith('.peep-write-') && (e.isDirectory() || e.isFile())).map(async e => {
      if (e.isDirectory()) return { name:e.name, kind:'directory' };
      const s = await fs.stat(join(dir, e.name), { bigint:true }).catch(() => null);
      return s ? { name:e.name, kind:'file', size:Number(s.size), modified:Number(s.mtimeNs / 1000000n) } : { name:e.name, kind:'file' };
    })));
  }
  if (url.pathname === '/api/handle' && req.method === 'POST') {
    const options = JSON.parse((await body(req, 4096)).toString());
    const file = await pathFor(rel, !!options.create);
    if (options.create) {
      if (!rel) throw fail(400, 'Choose a child folder.');
      if (options.kind === 'directory') await fs.mkdir(file).catch(e => { if (e.code !== 'EEXIST') throw e; });
      else { const h = await fs.open(file, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY, 0o600).catch(e => { if (e.code !== 'EEXIST') throw e; }); await h?.close(); }
    }
    const s = await fs.lstat(file);
    if (s.isSymbolicLink() || (options.kind === 'directory' ? !s.isDirectory() : !s.isFile())) throw fail(400, 'Wrong entry type.', 'TypeMismatchError');
    return json(res, {});
  }
  if (url.pathname === '/api/file' && req.method === 'GET') {
    const file = await pathFor(rel);
    if (writer && basename(file) === 'bank.sqlite') await recoverIfNeeded(file);
    const h = await fs.open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const s = await h.stat({ bigint:true });
      if (!s.isFile()) throw fail(400, 'Not a file.');
      if (req.headers['x-peep-cached'] === version(s)) { res.writeHead(204).end(); return; }
      // The library database is read in pieces: a stat, then ranges of the version the reader holds.
      if (req.headers['x-peep-stat']) {
        res.writeHead(200, { 'X-Peep-Version':version(s), 'X-Peep-Size':String(s.size), 'X-Peep-Modified':String(Number(s.mtimeNs / 1000000n)) }).end();
        return;
      }
      const range = /^(\d+)-(\d+)$/.exec(req.headers['x-peep-range'] ?? '');
      if (req.headers['x-peep-range'] !== undefined) {
        if (!req.worker && basename(file) === 'bank.sqlite') readLease = Date.now() + READ_LEASE;
        if (req.headers['x-peep-version'] !== version(s)) throw fail(409, 'The library changed. Reopen it.', 'NotReadableError');
        const start = Number(range?.[1]), end = Number(range?.[2]);
        if (!range || end < start || end - start > 64 * 1024 * 1024 || BigInt(end) > s.size) throw fail(400, 'Invalid range.');
        const data = Buffer.alloc(end - start);
        let read = 0;
        while (read < data.length) {
          const { bytesRead } = await h.read(data, read, data.length - read, start + read);
          if (!bytesRead) break;
          read += bytesRead;
        }
        if (read !== data.length || version(await h.stat({ bigint:true })) !== version(s)) throw fail(409, 'The library changed while reading. Reopen it.', 'NotReadableError');
        res.writeHead(200, { 'Content-Type':'application/octet-stream', 'X-Peep-Version':version(s) }).end(data);
        return;
      }
      if (s.size > 16n * 1024n * 1024n) {
        res.writeHead(200, { 'Content-Type':'application/octet-stream', 'Content-Length':String(s.size),
          'X-Peep-Version':version(s), 'X-Peep-Modified':String(s.mtimeNs / 1000000n) });
        const stream = h.createReadStream({autoClose:false});
        await pipeline(stream,res);
        return;
      }
      const data = await h.readFile();
      if (version(await h.stat({ bigint:true })) !== version(s)) throw fail(409, 'File changed while reading. Retry.', 'NotReadableError');
      res.writeHead(200, { 'Content-Type':'application/octet-stream', 'X-Peep-Version':version(s), 'X-Peep-Modified':String(Number(s.mtimeNs / 1000000n)) }); res.end(data);
    } finally { await h.close(); }
    return;
  }
  if (url.pathname === '/api/file' && req.method === 'PUT') {
    const data = await body(req);
    const file = await pathFor(rel);
    const baseline = req.headers['x-peep-version'];
    if (!baseline || await stamp(file) !== baseline) throw fail(409, 'File changed before publication. Reopen the library and retry.', 'LibraryChanged');
    if (basename(file) === 'bank.sqlite') for (const suffix of ['-wal','-journal','-shm']) {
      try { await fs.lstat(file + suffix); throw fail(409, 'Close the library in the other application before saving.'); }
      catch(e) { if (e.code !== 'ENOENT') throw e; }
    }
    if (req.headers['x-peep-patch'] === 'sqlite-v1') {
      // The importer writes only its own library; a viewer, the one it has open.
      // Copying the whole file for a viewer's save took minutes on a hard disk.
      // Reject a mismatched request instead of retrying it as a PUT.
      if (!writer || !/(^|\/)database\/bank\.sqlite$/.test(rel) ||
          (req.worker && rel !== [req.worker.path, 'database/bank.sqlite'].filter(Boolean).join('/')))
        throw fail(403, 'Native publication is restricted to a library database.');
      claim(req);
      let timing;
      try { timing = await nativeWrite(file, baseline, data, req.worker ? 'importer' : 'viewer'); }
      // Refused before anything was written (409), or unknown: an export copies again.
      catch (error) { if (error.status !== 409) await copies.wrote(file); throw error; }
      await copies.wrote(file, data);
      if (req.worker) worker.changed();
      res.setHeader('Server-Timing', timing);
      return json(res, {});
    }
    const tmp = join(dirname(file), '.peep-write-' + randomUUID());
    try {
      const patch = req.headers['x-peep-patch'] === '1';
      const copyStart = performance.now();
      if (patch) await fs.copyFile(file,tmp,constants.COPYFILE_FICLONE | constants.COPYFILE_EXCL);
      const copied = performance.now();
      const h = await fs.open(tmp, patch ? 'r+' : 'wx', (await fs.stat(file)).mode & 0o777);
      try {
        if (req.headers['x-peep-patch'] === '1') {
          const length = data.readUInt32BE(0);
          const { ranges, size } = JSON.parse(data.subarray(4,4+length).toString());
          if (!Number.isSafeInteger(size) || size < 0 || size > (await fs.stat(file)).size + data.length) throw fail(400,'Invalid database size.');

          let at = 4 + length;
          for (const [offset,count] of ranges) {
            if (![offset,count].every(n => Number.isSafeInteger(n) && n >= 0) || offset+count > size || at+count > data.length) throw fail(400,'Invalid database range.');
            let written = 0;
            while (written < count) {
              const result = await h.write(data,at+written,count-written,offset+written);
              if (!result.bytesWritten) throw fail(500,'Incomplete database write.');
              written += result.bytesWritten;
            }
            at += count;
          }
          if (at !== data.length) throw fail(400,'Invalid database patch.');
          await h.truncate(size);
        } else await h.writeFile(data);
        const syncStart = performance.now();
        await h.sync();
        if (patch && req.worker) {
          const durations = { copy: copied - copyStart, write: syncStart - copied, sync: performance.now() - syncStart };
          res.setHeader("Server-Timing", Object.entries(durations).map(([key, ms]) => key + ";dur=" + Math.round(ms)).join(", "));
        }
      } finally { await h.close(); }
      if (await stamp(file) !== baseline) throw fail(409, 'File changed during publication.', 'LibraryChanged');
      claim(req);
      await fs.rename(tmp, file);
      await copies.wrote(file);
      if (req.worker && basename(file) === 'bank.sqlite') worker.changed();
      const dir = await fs.open(dirname(file), 'r'); try { await dir.sync(); } finally { await dir.close(); }
    } finally { await fs.unlink(tmp).catch(() => {}); }
    return json(res, {});
  }
  // A file the importer can never use: from import/ to rejected/, recorded there.
  if (url.pathname === '/api/aside' && req.method === 'POST') {
    claim(req);
    return json(res, await setAside(pathFor, rel, JSON.parse((await body(req, 4096)).toString())));
  }
  if (url.pathname === '/api/entry' && req.method === 'DELETE') {
    if (!rel) throw fail(403, 'Cannot delete the library root.');
    const file = await pathFor(rel);
    const s = await fs.lstat(file);
    // Deliberately no recursive removal of server folders.
    // Intake prunes import folders upwards and stops at the first non-empty one: expected, not a server fault.
    if (s.isDirectory()) await fs.rmdir(file).catch(e => { throw e.code === 'ENOTEMPTY' ? fail(409, 'Folder is not empty.', 'InvalidModificationError') : e; });
    else await fs.unlink(file);
    return json(res, {});
  }
  throw fail(404, 'Unknown server operation.');
}
async function serve(req, res) {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','same-origin');
  const auth = Buffer.from(req.headers.authorization || '');
  if (!req.worker && (auth.length !== expected.length || !timingSafeEqual(auth, expected))) { res.writeHead(401, { 'WWW-Authenticate':'Basic realm="Peep", charset="UTF-8"' }); res.end('Log in to Peep.'); return; }
  try {
    const url = new URL(req.url, 'https://localhost');
    if (url.pathname.startsWith('/api/')) {
      // Raw file streams don't take SQLite locks. Hold our publication
      // gate through the last byte, including directory-sidecar checks.
      const name = basename(url.searchParams.get('path') ?? '');
      const snapshot = writer && ((url.pathname === '/api/file' && name === 'bank.sqlite') ||
        (url.pathname === '/api/entries' && name === 'database'));
      if ((req.method === 'GET' && !snapshot) || ['/api/heartbeat','/api/report','/api/export','/api/backups','/api/question-search','/api/question-catalogue','/api/search-repair','/api/authoring'].includes(url.pathname)) await api(req,res,url);
      else if (publishesBank(req, url)) await publication(req, res, url);
      else await serial(() => api(req,res,url));
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw fail(405, 'Method not allowed.');
    const path = decodeURIComponent(url.pathname);
    const file = ['/question_bank.sql','/runtime/whiskers/schema.sql'].includes(path) ? schema : contract.get(path) ?? resolve(web, '.' + (path.endsWith('/') ? path+'index.html' : path));
    if (file !== schema && !contract.has(path) && !file.startsWith(resolve(web) + sep)) throw fail(403, 'Outside application.');
    let data = await fs.readFile(file);
    if (file === join(web,'index.html')) data = Buffer.from(data.toString().replace('<html lang="en">','<html lang="en" class="hosted">')
      .replace('<head>', '<head><script>globalThis.PEEP_SERVER = true;globalThis.PEEP_WORKER = ' +
        JSON.stringify(req.worker ?? null).replaceAll('<','\\u003c') + ';globalThis.PEEP_NATIVE_SQLITE = ' + Boolean(writer) +
        ';globalThis.PEEP_HOSTED_SEARCH = ' + (hostedSearchEnabled && !req.worker) +
        ';globalThis.PEEP_HOSTED_CATALOGUE = ' + !req.worker + ';</script>')
      .replace(/<p class="hosted-guide">.*?<\/p>/g, '<p class="hosted-guide">Imports run on Ubuntu. Once files are copied, you can close this tab and return to Activity later.</p>'));
    res.writeHead(200, { 'Content-Type':types[extname(file)] || 'application/octet-stream' }); res.end(req.method === 'HEAD' ? undefined : data);
  } catch(e) {
    if (res.headersSent) { res.destroy(); return; }
    const name = e.code === 'ENOENT' ? 'NotFoundError' : e.code === 'ENOTEMPTY' ? 'InvalidModificationError' : e.name;
    json(res, { message:e.status ? e.message : e.code === 'ENOENT' ? 'Entry not found.' : 'Server operation failed. Check folder permissions and server logs.', name }, e.status || (e.code === 'ENOENT' ? 404 : 500));
    if (!e.status && e.code !== 'ENOENT') console.error(e);
  }
}
const worker = importWorker(serve);
// Recordings are heard for the library being imported, never while a person has it paused.
const hearing = await listener({ config, folder:rel => pathFor(rel),
  active:() => worker.job && !worker.job.paused && !updater && !worker.state(worker.job.path).error ? worker.job.path : undefined });
const repairing = searchWarmer({ folder:rel => pathFor(rel), active:() => worker.job && !worker.job.paused && !updater ? worker.job.path : undefined });
const server = createServer({ key:await fs.readFile(join(config,'tls.key')), cert:await fs.readFile(join(config,'tls.crt')) }, serve);
server.listen(Number(process.env.PEEP_PORT || 8000), process.env.PEEP_BIND || '0.0.0.0', () => console.log('Peep direct HTTPS UI ready.'));
// An update restarts the importer itself once the server is back.
if (!updater) try {
  const saved = JSON.parse(await fs.readFile(importerFile, 'utf8').catch(() => 'null'));
  if (typeof saved?.path === 'string' && (await fs.stat(await pathFor([saved.path, 'database/bank.sqlite'].filter(Boolean).join('/')))).isFile()) {
    await worker.start(relative(saved.path));
    worker.job.paused = Boolean(saved.paused);
    if (Array.isArray(saved.viewed)) worker.job.viewed = saved.viewed;
    if (Array.isArray(saved.exam)) worker.job.exam = saved.exam;
    if (Array.isArray(saved.approved)) worker.job.approved = saved.approved;
    const priority = (await savedPriority())[saved.path];
    if (Array.isArray(priority)) worker.job.priority = priority;
    console.log('Resumed the importer for the last library.');
  }
} catch (e) { console.error('Could not resume the importer: ' + e.message); }
