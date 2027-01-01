// A search index that lost its mark is repaired a slice with each background save
// (webui/library-listing.js). From a hard disk nearly all of that time is seeking,
// and the importer's browser reads the library a request at a time, so this server
// does two things for it:
// - warm: the pages of the questions next in line are read ahead, at the lowest
//   priority. Nothing read is used; it only has to be in memory.
// - check: just before a save, the next questions are compared, and the save
//   refreshes those found out of date.
// The question facts (webui/question-facts.js) are made the same way, before the
// index is repaired: the next pieces are read ahead, then made for the save to store.
// Both open the file without locks, so that no save waits for them. The server
// discards a check during which the file changed.
import { execFile, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const AGAIN = 3 * 60000, AHEAD = 60000, WAIT = 5000;
// A check's bounds: time, and what the save then has to refresh or store.
const CHECK = 1500, STALE = 300, PIECES = 8;
const self = fileURLToPath(import.meta.url);

// { checked: { from, state, stale } } or { facts }, or null: nothing to do, or no answer in time.
export const readyParts = file => new Promise(done => execFile(process.execPath, [self, 'check', file],
  { timeout:CHECK * 3, killSignal:'SIGKILL', maxBuffer:16 << 20 }, (error, stdout) => {
    try { done(error ? null : JSON.parse(stdout)); } catch { done(null); }
  }));

export function searchWarmer({ folder, active }) {
  let child, ended = 0, checking = false;
  const stop = () => child?.kill();
  async function check() {
    if (checking) return;
    checking = true;
    try {
      const rel = active();
      if (child && child.library !== rel) stop();
      if (rel === undefined || child || Date.now() - ended < AGAIN) return;
      const own = child = spawn('nice', ['-n', '19', 'ionice', '-c', '3', process.execPath, self, 'warm',
        await folder([rel, 'database/bank.sqlite'].filter(Boolean).join('/'))], { stdio:['ignore', 'ignore', 'inherit'] });
      own.library = rel;
      own.on('error', () => {});
      own.on('close', () => { if (child === own) child = undefined; ended = Date.now(); });
    } catch { ended = Date.now(); }
    finally { checking = false; }
  }
  setInterval(check, 5000).unref();
  process.once('exit', stop);
  // It runs for as long as there are facts to make or an index to repair.
  return { running:() => Boolean(child) };
}

let FACTS_VERSION;
const pause = ms => new Promise(done => setTimeout(done, ms));
function open(file) {
  const db = new DatabaseSync(new URL('file://' + encodeURI(file).replaceAll('?', '%3F').replaceAll('#', '%23') + '?immutable=1'), { readOnly:true });
  const statement = sql => { const query = db.prepare(sql); query.setReturnArrays(true); return query; };
  const adapter = {
    exec(sql, args = []) { return [{ values:statement(sql).all(...args) }]; },
    execute({ sql, bind, callback }) { for (const row of statement(sql).iterate(...bind)) if (callback(row) === false) break; }
  };
  const state = JSON.parse(adapter.exec("SELECT value FROM library_listing WHERE part='state'")[0].values[0]?.[0] ?? '{}');
  return { db, adapter, search:state.search, facts:state.facts };
}
// Piece by piece, no more than two ahead of what is stored.
async function warmFacts(file, prepareFacts) {
  let made = -1, failed = 0;
  while (failed < 5) {
    let db;
    try {
      const opened = open(file), next = opened.facts?.version === FACTS_VERSION ? opened.facts.next : 0;
      db = opened.db;
      if (next === null) return;
      if (made > next + 2) made = next - 1;
      const slot = Math.max(made + 1, next), ahead = slot <= next + 2;
      if (ahead) { prepareFacts(opened.adapter, { version:FACTS_VERSION, next:slot }); made = slot; }
      failed = 0;
      await pause(ahead ? 200 : WAIT);
    } catch { failed++; await pause(WAIT); }
    finally { db?.close(); }
  }
}
async function warm(file, checkSearchBatch) {
  let reached = 0, failed = 0, end = false;
  while (failed < 5) {
    let db;
    try {
      // Opened again for each round: an unlocked connection never sees a save.
      const opened = open(file), { adapter, search } = opened;
      db = opened.db;
      if (!search || search.complete !== false) return;
      // Started again from the beginning: so does this.
      if (reached > search.after + AHEAD * 2) { reached = 0; end = false; }
      reached = Math.max(reached, search.after);
      const until = Date.now() + WAIT;
      while (!end && reached < search.after + AHEAD && Date.now() < until) {
        const started = Date.now(), { state } = checkSearchBatch(adapter, { after:reached });
        end = state.complete;
        reached = state.after ?? reached;
        await pause((Date.now() - started) / 2);
      }
      failed = 0;
      if (end || reached >= search.after + AHEAD) await pause(WAIT);
    } catch { failed++; await pause(WAIT); }
    finally { db?.close(); }
  }
}
function check(file, checkSearchBatch, prepareFacts) {
  const { adapter, search, facts } = open(file), made = prepareFacts(adapter, facts, { until:performance.now() + CHECK, most:PIECES });
  if (made) return { facts:{ ...made, pieces:made.pieces.map(([slot, value]) => [slot, Buffer.from(value).toString('base64')]) } };
  if (search?.complete) return null;
  const from = search?.after ?? 0, stale = [], until = Date.now() + CHECK;
  let state = { after:from };
  do {
    const step = checkSearchBatch(adapter, state);
    state = step.state;
    stale.push(...step.stale);
  } while (!state.complete && stale.length < STALE && Date.now() < until);
  return { checked:{ from, state, stale } };
}
if (process.argv[1] === self) {
  const { FACTS_VERSION:version, prepareFacts } = await import('../../webui/question-facts.js');
  FACTS_VERSION = version;
  const { checkSearchBatch } = await import('../../webui/question-search.js');
  const [, , mode, file] = process.argv;
  if (mode === 'warm') { await warmFacts(file, prepareFacts); await warm(file, checkSearchBatch); }
  else console.log(JSON.stringify(check(file, checkSearchBatch, prepareFacts)));
}
