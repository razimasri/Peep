// Read a bounded catalogue request in native SQLite, off the server thread.
import { closeSync, constants, openSync, readFileSync, readSync, renameSync, writeFileSync } from 'node:fs';
import { createGunzip, gunzipSync, gzipSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { readAssetPage, readCataloguePage, readFileSubjects, readMatches, readPaperTree, readPointTree, readSyllabusDirectory } from '../../webui/question-catalogue.js';
import { schemeQuestions, suggestionFacts } from '../../webui/scheme-questions.js';
import { serverBudget } from '../../webui/budgets.js';

const { file, request, keep, backup, plain } = JSON.parse(readFileSync(0, 'utf8'));
// The reads of this process so far, by the system's own count; none where it keeps none.
function reads() {
  try {
    const count = name => Number(new RegExp(`^${name}: (\\d+)`, 'm').exec(readFileSync('/proc/self/io', 'utf8'))[1]);
    return { reads:count('syscr'), bytes:count('rchar') };
  } catch { return { reads:0, bytes:0 }; }
}
const before = reads();
const header = Buffer.alloc(4);
const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW);
try {
  if (readSync(fd, header, 0, header.length, 24) !== header.length) throw new Error('Incomplete SQLite header');
} finally { closeSync(fd); }
const db = new DatabaseSync(file, { readOnly:true });
const adapter = { changeCounter:() => header.readUInt32BE(), ...reader(db) };
function reader(db) {
  const statement = sql => { const query = db.prepare(sql); query.setReturnArrays(true); return query; };
  return {
    exec(sql, args = []) {
      const query = statement(sql), values = query.all(...args);
      return [{ columns:query.columns().map(column => column.name), values }];
    },
    execute({ sql, bind, callback }) {
      for (const row of statement(sql).iterate(...bind)) if (callback(row) === false) break;
    }
  };
}
// The stored list's bytes through `end`'s first character.
async function inflate(text, end) {
  const gunzip = createGunzip({ chunkSize:1 << 20 }), parts = [];
  let length = 0, tail = Buffer.alloc(0);
  gunzip.end(Buffer.from(text, 'base64'));
  for await (const chunk of gunzip) {
    const seam = Buffer.concat([tail, chunk]), at = seam.indexOf(end);
    parts.push(chunk);
    if (at >= 0) return Buffer.concat(parts, length - tail.length + at + 1);
    length += chunk.length;
    tail = seam.subarray(-end.length + 1);
  }
  throw new Error('The stored list has no documents.');
}
// Every document's place and state. keep: the file the last one is kept in.
async function overview() {
  const { papersWithoutOriginal, readOverview } = await import('../../webui/catalogue-overview.js');
  let kept;
  if (keep) try { kept = JSON.parse(gunzipSync(readFileSync(keep))); } catch { /* none kept yet, or not readable: read anew */ }
  const found = await readOverview(adapter, kept, inflate);
  if (keep && !(kept?.key === found.key && kept.mark?.counter === found.mark?.counter)) {
    const written = `${keep}.${process.pid}`;
    writeFileSync(written, gzipSync(JSON.stringify(found), { level:3 }), { mode:0o600 });
    renameSync(written, keep);
  }
  return gzipSync(JSON.stringify({ documents:found.documents, standings:found.standings,
    missing:papersWithoutOriginal(adapter, found.documents) }), { level:3 });
}
// What a scheme of work asks, mostly from the newest backup where there is one
// (scheme-from-backup.mjs), otherwise from the library alone.
async function scheme(fromBackup, fromLibrary) {
  let found;
  if (backup) {
    let old;
    try {
      const read = (await import('./scheme-from-backup.mjs'))[fromBackup];
      old = new DatabaseSync(backup, { readOnly:true });
      old.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON');
      found = read({ live:adapter, old:reader(old), release:() => db.exec('COMMIT') }, request);
    } catch (error) {
      console.error('The backup was not used: ' + error.message);
      if (!db.isTransaction) db.exec('BEGIN');
    } finally { old?.close(); }
  }
  return found ?? fromLibrary(adapter, request);
}
// Coverage as its totals, or the documents of a syllabus, of syllabus years or under a
// name (webui/document-places.js). null while the library's table is being filled.
async function coverage() {
  const { findPlaces, placesReady, readCoverage, readPlaces } = await import('../../webui/document-places.js');
  const { placesState } = await import('../../webui/library-listing.js');
  const state = placesState(adapter), { syllabus, groups, term } = request;
  const found = !syllabus && !groups && term == null ? { coverage:readCoverage(adapter, state) } : !placesReady(state) ? { coverage:null } :
    term == null ? readPlaces(adapter, { syllabus, groups }) : findPlaces(adapter, term);
  return gzipSync(JSON.stringify(found), { level:3 });
}
async function statistics() {
  const { questionStatistics } = await import('../../webui/question-statistics.js');
  const { query, locale } = request;
  // A search with different locale rules must run in the browser instead.
  const result = query.search && locale !== Intl.DateTimeFormat().resolvedOptions().locale ? {} :
    { statistics:await questionStatistics(adapter, { query, deep: request.deep === true }) };
  const json = JSON.stringify(result);
  return plain ? json : gzipSync(json, { level:3 });
}
const LONG = { overview, coverage, statistics, scheme:async () => gzipSync(JSON.stringify({ scheme:await scheme('schemeQuestions', schemeQuestions) }), { level:3 }),
  facts:async () => gzipSync(JSON.stringify({ facts:await scheme('suggestionFacts', suggestionFacts) }), { level:3 }) };
function read() {
  if (request.operation === 'syllabuses') return { syllabuses:readSyllabusDirectory(adapter) };
  if (request.operation === 'papers') return { tree:readPaperTree(adapter, request.since) };
  if (request.operation === 'matches') return { ids:readMatches(adapter, request) };
  if (request.operation === 'points') return { points:readPointTree(adapter, request.since) };
  if (request.operation === 'fileSubjects') return { subjects:readFileSubjects(adapter) };
  if (request.operation === 'assets') return { assets:readAssetPage(adapter, request.filters) };
  return { page:readCataloguePage(adapter, request) };
}
try {
  db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; PRAGMA busy_timeout=' + (LONG[request.operation] ? 5000 : 0) + '; BEGIN');
  if (LONG[request.operation]) {
    // Only the answer goes to the server's reader; what is said meanwhile goes to its log.
    console.log = console.error;
    const data = await LONG[request.operation]();
    await new Promise(done => process.stdout.write(data, done));
  }
  else console.log(JSON.stringify(read()));
  const after = reads(), over = serverBudget(request.operation, { reads:after.reads - before.reads, bytes:after.bytes - before.bytes });
  if (over) console.error(over);
} finally { db.close(); }
