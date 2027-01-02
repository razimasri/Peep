// Peep Shared: a guest's read-only entrance to the Hosted library, with its own
// port and password. A separate process with no code that writes: it has no
// upload, delete, import, update, export or backup operation to refuse.
// Guests read the newest daily backup of the database (backup.mjs), so they
// neither hold up the importer nor are interrupted by its saves, and any number
// can browse at once. Originals come from the library's repository/.
import { createServer } from 'node:https';
import { createServer as createPlainServer } from 'node:http';
import { createServer as createSocketServer, isIPv6 } from 'node:net';
import { promises as fs, constants } from 'node:fs';
import { join, resolve, sep, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { execFile } from 'node:child_process';
import { timingSafeEqual, createHash } from 'node:crypto';
import { CATALOGUE_REQUEST, validCoverage, validFacts, validMatches, validPlace, validScheme, validStatistics, validTree } from '../../webui/question-place.js';

const config = process.env.PEEP_CONFIG;
if (!config) throw new Error('Launch with tools/hosted/launch-shared.sh');
const setting = async name => (await fs.readFile(join(config, name), 'utf8')).trim();
const root = await fs.realpath(await setting('root'));
const backups = process.env.PEEP_SHARED_BACKUPS;
const name = process.env.PEEP_SHARED_NAME || 'Peep Shared';
const expected = Buffer.from('Basic ' + Buffer.from(`${process.env.PEEP_SHARED_USER || 'guest'}:${await setting('shared-password')}`).toString('base64'));
const namespace = createHash('sha256').update('shared:' + root).digest('hex').slice(0, 24);
const web = fileURLToPath(new URL('../../webui/', import.meta.url));
const schema = fileURLToPath(new URL('../../schema/question_bank.sql', import.meta.url));
const types = { '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css', '.json':'application/json', '.svg':'image/svg+xml', '.png':'image/png', '.wasm':'application/wasm', '.woff2':'font/woff2', '.woff':'font/woff', '.ttf':'font/ttf', '.otf':'font/otf' };
const mediaTypes = { '.mp3':'audio/mpeg' };
const fail = (status, message, name = 'OperationError') => Object.assign(new Error(message), { status, name });
const missing = () => fail(404, 'Entry not found.', 'NotFoundError');
const READ = constants.O_RDONLY | constants.O_NOFOLLOW;
const version = s => `${s.dev}:${s.ino}:${s.size}:${s.mtimeNs}`;

// Every finished backup, newest first. An open page keeps reading the one it
// opened; a page opened later gets the newest. The record beside a copy is
// written once the copy is complete.
let copies = [], copiesRead = 0;
async function databases() {
  if (copies.length && Date.now() - copiesRead < 60000) return copies;
  const names = new Set(await fs.readdir(backups)), found = [];
  for (const file of [...names].filter(n => /^bank \d{4}-.*\.sqlite$/.test(n) && names.has(n.replace(/sqlite$/, 'json'))).sort().reverse()) {
    const path = join(backups, file), s = await fs.lstat(path, { bigint:true }).catch(() => null);
    if (s?.isFile()) found.push({ path, version:version(s), size:s.size, modified:s.mtimeNs / 1000000n });
  }
  copiesRead = Date.now();
  return copies = found;
}
async function database(wanted) {
  const all = await databases(), copy = wanted ? all.find(c => c.version === wanted) : all[0];
  if (copy) return copy;
  throw wanted ? fail(409, 'The library was updated. Reload Peep.', 'NotReadableError') : fail(503, 'No copy of the library is ready yet.');
}

// Only repository/ is visible, and only through real folders and files.
async function original(rel) {
  const parts = rel.split('/');
  if (parts[0] !== 'repository' || rel.includes('\\') || rel.includes('\0') || parts.some(p => !p || p.startsWith('.'))) throw missing();
  let path = root, s;
  for (const part of parts) {
    path = join(path, part);
    s = await fs.lstat(path, { bigint:true });
    if (s.isSymbolicLink()) throw missing();
  }
  return { path, s };
}

async function body(req, limit = 4096) {
  const chunks = []; let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size > limit) throw fail(413, 'Request too large.'); chunks.push(chunk); }
  try { return JSON.parse(Buffer.concat(chunks).toString()); } catch { throw fail(400, 'Invalid request.'); }
}
function json(res, data, status = 200) { res.writeHead(status, { 'Content-Type':'application/json' }); res.end(JSON.stringify(data)); }

// Bounded reads by Hosted's own native SQLite workers, a few at a time.
let reading = 0;
// A reader stopped at its time limit, not for an answer too long or a fault.
const late = error => error.killed && error.code == null;
async function read(req, worker, request, timeout, maxBuffer) {
  const copy = await database(req.headers['x-peep-version'] || 'none');
  if (reading >= 4) throw fail(503, 'Peep Shared is busy. Try again.');
  reading++;
  try {
    const result = await new Promise((done, reject) => {
      const child = execFile(process.execPath, [fileURLToPath(new URL(worker, import.meta.url))],
        { timeout, killSignal:'SIGKILL', maxBuffer }, (error, stdout) => {
          try { if (error) throw error; done(JSON.parse(stdout)); }
          catch { reject(fail(error && late(error) ? 504 : 503, 'Peep Shared could not read that in time.')); }
        });
      child.stdin.on('error', () => {});
      child.stdin.end(JSON.stringify({ file:copy.path, ...request }));
    });
    return result && { ...result, version:copy.version };
  } finally { reading--; }
}
async function search(req, res) {
  const { term, edge = null, reverse = false, count = false, locale } = await body(req);
  if (typeof term !== 'string' || term.length > 256 || !/^.{3}/us.test(term) || term.includes('\0') ||
      (edge !== null && !Number.isSafeInteger(edge)) || typeof reverse !== 'boolean' || typeof count !== 'boolean' ||
      typeof locale !== 'string' || locale.length > 64) throw fail(400, 'Invalid search request.');
  const result = await read(req, 'search-worker.mjs', { term, edge, reverse, count, locale }, 1500, 16 * 1024);
  json(res, result ? { available:true, ...result } : { available:false });
}
// The same requests Hosted's own catalogue operation accepts (server.mjs).
const text = (value, limit) => typeof value === 'string' && value.length <= limit;
const pair = value => Array.isArray(value) && value.length === 2 && value.every(part => text(part, 200));
// Every document's place and state, read once for each copy of the library.
let shown;
async function overview(req, res) {
  const copy = await database(req.headers['x-peep-version']);
  if (shown?.version !== copy.version) {
    const reading = new Promise((done, reject) => {
      const child = execFile(process.execPath, [fileURLToPath(new URL('catalogue-worker.mjs', import.meta.url))],
        { timeout:180000, killSignal:'SIGKILL', maxBuffer:128 * 1024 * 1024, encoding:'buffer' }, (error, stdout) =>
          error ? reject(fail(503, 'Peep Shared could not read the catalogue. Try again in a minute.')) : done(stdout));
      child.stdin.on('error', () => {});
      child.stdin.end(JSON.stringify({ file:copy.path, request:{ operation:'overview' } }));
    });
    const mine = shown = { version:copy.version, reading };
    reading.catch(() => { if (shown === mine) shown = undefined; });
  }
  const data = await shown.reading;
  res.writeHead(200, { 'Content-Type':'application/json', 'Content-Encoding':'gzip', 'Content-Length':data.length }).end(data);
}
// What a scheme of work, or a one-off exam, reads (webui/scheme-questions.js); packed.
async function scheme(req, res, request, version = req.headers['x-peep-version'] || 'none') {
  const copy = await database(version);
  if (reading >= 4) throw fail(503, 'Peep Shared is busy. Try again.');
  reading++;
  try {
    const data = await new Promise((done, reject) => {
      const child = execFile(process.execPath, [fileURLToPath(new URL('catalogue-worker.mjs', import.meta.url))],
        { timeout:55000, killSignal:'SIGKILL', maxBuffer:128 * 1024 * 1024, encoding:'buffer' }, (error, stdout) =>
          error ? reject(fail(late(error) ? 504 : 503, 'Peep Shared could not read these questions.')) : done(stdout));
      child.stdin.on('error', () => {});
      child.stdin.end(JSON.stringify({ file:copy.path, request }));
    });
    res.writeHead(200, { 'Content-Type':'application/json', 'Content-Encoding':'gzip', 'Content-Length':data.length }).end(data);
  } finally { reading--; }
}
async function catalogue(req, res) {
  const request = await body(req, CATALOGUE_REQUEST);
  if (request?.operation === 'overview') return overview(req, res);
  if (request?.operation === 'coverage') {
    if (!validCoverage(request)) throw fail(400, 'Invalid request for the catalogue.');
    return scheme(req, res, { operation:'coverage', syllabus:request.syllabus, groups:request.groups, term:request.term }, req.headers['x-peep-version'] ?? null);
  }
  if (request?.operation === 'scheme' || request?.operation === 'facts') {
    if (!(request.operation === 'scheme' ? validScheme : validFacts)(request)) throw fail(400, 'Invalid request for a scheme of work.');
    return scheme(req, res, request);
  }
  const { operation, snapshot, count, limit, place, move, filters } = request ?? {};
  const valid = ['papers', 'points'].includes(operation) && validTree(request) || operation === 'syllabuses' || operation === 'fileSubjects' ||
    (operation === 'page' && text(snapshot, 100) && typeof count === 'boolean' &&
      (limit == null || (Number.isSafeInteger(limit) && limit > 0 && limit <= 100)) && (place == null || validPlace(place)) &&
      (move == null || ['last','query'].includes(move.direction) ||
        (['next','prev'].includes(move.direction) && Number.isSafeInteger(move.edge)))) ||
    (operation === 'matches' && validMatches(request)) ||
    (operation === 'statistics' && validStatistics(request)) ||
    (operation === 'assets' && filters && text(filters.kind, 64) && text(filters.term, 256) &&
      (filters.before == null || Number.isSafeInteger(filters.before)) &&
      (filters.pairs == null || (Array.isArray(filters.pairs) && filters.pairs.every(pair))));
  if (!valid) throw fail(400, 'Invalid catalogue request.');
  json(res, await read(req, 'catalogue-worker.mjs', { request, plain:true }, operation === 'statistics' ? 55000 : operation === 'matches' ? 8000 : ['papers', 'points'].includes(operation) ? 15000 : 2500, 32 * 1024 * 1024));
}

async function readDatabase(req, res) {
  if (req.headers['x-peep-stat']) {
    const copy = await database();
    res.writeHead(200, { 'X-Peep-Version':copy.version, 'X-Peep-Size':String(copy.size), 'X-Peep-Modified':String(copy.modified) }).end();
    return;
  }
  const copy = await database(req.headers['x-peep-version'] || 'none');
  const range = /^(\d+)-(\d+)$/.exec(req.headers['x-peep-range'] ?? ''), start = Number(range?.[1]), end = Number(range?.[2]);
  if (!range || end <= start || end - start > 64 * 1024 * 1024 || BigInt(end) > copy.size) throw fail(400, 'Invalid range.');
  const h = await fs.open(copy.path, READ);
  try {
    if (version(await h.stat({ bigint:true })) !== copy.version) throw fail(409, 'The library was updated. Reload Peep.', 'NotReadableError');
    res.writeHead(200, { 'Content-Type':'application/octet-stream', 'Content-Length':String(end - start), 'X-Peep-Version':copy.version });
    await pipeline(h.createReadStream({ start, end:end - 1, autoClose:false }), res);
  } finally { await h.close(); }
}

async function readOriginal(req, res, rel, playing) {
  const { path } = await original(rel);
  const type = playing ? mediaTypes[extname(path).toLowerCase()] : 'application/octet-stream';
  if (!type) throw fail(403, 'Only recordings can be played.');
  const h = await fs.open(path, READ);
  try {
    const s = await h.stat({ bigint:true }), size = Number(s.size);
    if (!s.isFile()) throw missing();
    const headers = { 'Content-Type':type, 'X-Peep-Version':version(s), 'X-Peep-Modified':String(s.mtimeNs / 1000000n),
      'Content-Security-Policy':"sandbox; default-src 'none'" };
    let start = 0, end = size - 1, status = 200;
    const range = playing && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    if (playing) headers['Accept-Ranges'] = 'bytes';
    if (range && (range[1] || range[2])) {
      if (range[1]) { start = Number(range[1]); if (range[2]) end = Math.min(end, Number(range[2])); }
      else start = Math.max(0, size - Number(range[2]));
      if (start > end) { res.writeHead(416, { 'Content-Range':`bytes */${size}` }).end(); return; }
      status = 206;
      headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
    }
    headers['Content-Length'] = String(Math.max(0, end - start + 1));
    res.writeHead(status, headers);
    if (end < start) res.end();
    else await pipeline(h.createReadStream({ start, end, autoClose:false }), res);
  } finally { await h.close(); }
}

async function api(req, res, url) {
  const operation = `${req.method} ${url.pathname.slice(5)}`;
  if (operation === 'GET config') return json(res, { namespace, name });
  const rel = url.searchParams.get('path') ?? '';
  if (operation === 'GET media') {
    // <audio> cannot send Peep's headers.
    if (req.headers['sec-fetch-site'] !== 'same-origin' || url.searchParams.get('namespace') !== namespace) throw fail(403, 'Cross-site media request refused.');
    return readOriginal(req, res, rel, true);
  }
  if (req.headers.origin && req.headers.origin !== `https://${req.headers.host}`) throw fail(403, 'Cross-origin request refused.');
  if (req.headers['x-peep-namespace'] !== namespace) throw fail(409, 'The shared library changed. Reload Peep.');
  switch (operation) {
    case 'POST heartbeat': case 'POST release': return json(res, {});
    case 'POST question-search': return search(req, res);
    case 'POST question-catalogue': return catalogue(req, res);
    case 'POST handle': {
      const { kind, create } = await body(req);
      if (create) throw fail(403, 'This library is read only.', 'NotAllowedError');
      const directory = ['', 'database', 'repository'].includes(rel) || (rel !== 'database/bank.sqlite' && (await original(rel)).s.isDirectory());
      if (directory !== (kind === 'directory')) throw fail(400, 'Wrong entry type.', 'TypeMismatchError');
      return json(res, {});
    }
    case 'GET entries': {
      if (!rel) return json(res, ['database','repository'].map(name => ({ name, kind:'directory' })));
      if (rel === 'database') return json(res, [{ name:'bank.sqlite', kind:'file' }]);
      const { path } = await original(rel);
      const entries = (await fs.readdir(path, { withFileTypes:true })).filter(e => !e.name.startsWith('.') && (e.isDirectory() || e.isFile()));
      return json(res, await Promise.all(entries.map(async e => {
        if (e.isDirectory()) return { name:e.name, kind:'directory' };
        const s = await fs.stat(join(path, e.name)).catch(() => null);
        return { name:e.name, kind:'file', ...(s && { size:s.size, modified:Math.floor(s.mtimeMs) }) };
      })));
    }
    case 'GET file': return rel === 'database/bank.sqlite' ? readDatabase(req, res) : readOriginal(req, res, rel, false);
  }
  throw fail(req.method === 'GET' ? 404 : 403, 'This library is read only.', req.method === 'GET' ? 'NotFoundError' : 'NotAllowedError');
}

const guide = 'You are browsing a shared copy of this library, updated daily. Nothing here can change it. Exams you make are kept in this browser only.';
async function page(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') throw fail(405, 'Method not allowed.');
  const path = decodeURIComponent(url.pathname);
  const file = ['/question_bank.sql','/runtime/whiskers/schema.sql'].includes(path) ? schema : resolve(web, '.' + (path.endsWith('/') ? path + 'index.html' : path));
  if (file !== schema && !file.startsWith(resolve(web) + sep)) throw missing();
  let data = await fs.readFile(file);
  if (file === join(web, 'index.html')) data = Buffer.from(data.toString()
    .replace('<html lang="en">', '<html lang="en" class="hosted shared">')
    .replace('<head>', () => '<head><script>globalThis.PEEP_SERVER = true;globalThis.PEEP_HOSTED_SEARCH = true;globalThis.PEEP_HOSTED_CATALOGUE = true;globalThis.PEEP_SHARED = ' +
      JSON.stringify({ name }).replaceAll('<', '\\u003c') + ';</script>')
    .replaceAll('<span class="hosted-label">Hosted</span>', '<span class="hosted-label">Shared</span>')
    .replace(/<p class="hosted-guide">.*?<\/p>/g, `<p class="hosted-guide">${guide}</p>`));
  // Guests are on slower connections: unchanged files are not sent again.
  const tag = `"${createHash('sha256').update(data).digest('base64url').slice(0, 27)}"`;
  res.setHeader('Cache-Control', 'private, no-cache');
  res.setHeader('ETag', tag);
  if (req.headers['if-none-match']?.includes(tag)) { res.writeHead(304).end(); return; }
  res.writeHead(200, { 'Content-Type':types[extname(file)] || 'application/octet-stream' });
  res.end(req.method === 'HEAD' ? undefined : data);
}

// Ten different wrong passwords from one address lock it out for 15 minutes,
// right password or not. A browser repeating one wrong password counts once.
const LIMIT = 10, LOCKED = 15 * 60000, attempts = new Map();
const caller = req => { const ip = (req.socket.remoteAddress ?? '').replace(/^::ffff:/, ''); return isIPv6(ip) ? ip.split(':').slice(0, 4).join(':') : ip; };
function allowed(req, auth) {
  const now = Date.now(), who = caller(req);
  let seen = attempts.get(who);
  if (seen && seen.until < now) { attempts.delete(who); seen = undefined; }
  if (seen?.wrong.size >= LIMIT) return 'locked';
  if (auth.length === expected.length && timingSafeEqual(auth, expected)) return 'yes';
  if (auth.length) {
    if (!seen) {
      if (attempts.size >= 10000) attempts.delete(attempts.keys().next().value);
      attempts.set(who, seen = { wrong:new Set() });
    }
    seen.wrong.add(createHash('sha256').update(auth).digest('base64'));
    seen.until = now + LOCKED;
    if (seen.wrong.size === LIMIT) console.warn('Peep Shared: an address was locked out after repeated wrong passwords.');
  }
  return 'no';
}

async function serve(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-Robots-Tag', 'noindex');
  const auth = Buffer.from(req.headers.authorization || '');
  const login = allowed(req, auth);
  if (login === 'locked') {
    res.writeHead(429, { 'Content-Type':'text/plain; charset=utf-8', 'Retry-After':String(LOCKED / 1000) }).end('Too many wrong passwords. Try again in 15 minutes.');
    return;
  }
  if (login !== 'yes') {
    res.writeHead(401, { 'WWW-Authenticate':'Basic realm="Peep Shared", charset="UTF-8"' }).end('Log in to Peep Shared.');
    return;
  }
  try {
    const url = new URL(req.url, 'https://localhost');
    await (url.pathname.startsWith('/api/') ? api : page)(req, res, url);
  } catch (e) {
    if (res.headersSent) { res.destroy(); return; }
    const gone = ['ENOENT','ENOTDIR','EISDIR'].includes(e.code), status = e.status ?? (gone ? 404 : 500);
    if (status === 500) console.error(e);
    json(res, { message:e.status ? e.message : gone ? 'Entry not found.' : 'Peep Shared could not do that.', name:gone ? 'NotFoundError' : e.name }, status);
  }
}
await database();
const secure = createServer({ key:await fs.readFile(join(config, 'tls.key')), cert:await fs.readFile(join(config, 'tls.crt')) }, serve);
// Someone who types http:// is sent to https:// on the same port.
const plain = createPlainServer((req, res) => {
  const host = req.headers.host ?? '';
  if (!/^[a-z0-9.:[\]-]+$/i.test(host)) { res.writeHead(400).end(); return; }
  res.writeHead(307, { Location:`https://${host}/`, 'Cache-Control':'no-store', Connection:'close' }).end();
});
createSocketServer({ pauseOnConnect:true }, socket => {
  socket.on('error', () => socket.destroy());
  const slow = setTimeout(() => socket.destroy(), 10000);
  socket.once('close', () => clearTimeout(slow));
  socket.once('readable', () => {
    clearTimeout(slow);
    const first = socket.read();
    if (!first) return socket.destroy();
    socket.unshift(first);
    // A TLS connection starts with a handshake record (22).
    (first[0] === 22 ? secure : plain).emit('connection', socket);
  });
}).listen(Number(process.env.PEEP_SHARED_PORT || 9339), process.env.PEEP_SHARED_BIND || '0.0.0.0', () => console.log('Peep Shared ready.'));
