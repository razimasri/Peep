// A search index that lost its mark is repaired a slice with each background save
// (webui/library-listing.js). From a hard disk nearly all of that time is seeking,
// and the importer's browser reads the library a request at a time, so this server
// does two things for it:
// - warm: the pages of the questions next in line are read ahead, at the lowest
//   priority. Nothing read is used; it only has to be in memory.
// - check: just before a save, the next questions are compared, and the save
//   refreshes those found out of date.
// The question facts (webui/question-facts.js) and then the stored list
// (webui/listing-pieces.js) are made the same way, before the index is repaired:
// the next pieces are read ahead, then made for the save to store.
// Both open the file without locks, so that no save waits for them. The server
// discards a check during which the file changed.
import { execFile, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const AGAIN = 3 * 60000, AHEAD = 60000, WAIT = 5000;
// A check's bounds: time, and what the save then has to refresh or store.
const CHECK = 1500, STALE = 300, PIECES = 8, BYTES = 4e6;
const self = fileURLToPath(import.meta.url);

// { checked: { from, state, stale } }, { facts } or { list }, or null: nothing to do, or nothing ready in time.
// A read from the disk cannot be cut short, only the process making it. So it gives each
// step on a line of its own, and those finished by then are kept.
export const readyParts = file => new Promise(done => execFile(process.execPath, [self, 'check', file],
  { timeout:CHECK * 3, killSignal:'SIGKILL', maxBuffer:16 << 20 }, (_error, stdout) => {
    try { done(joined(stdout.split('\n').slice(0, -1).map(line => JSON.parse(line)))); } catch { done(null); }
  }));
// Steps that follow one another, all of one part, as one.
function joined(steps) {
  if (!steps.length) return null;
  const [part] = Object.keys(steps[0]), own = part === 'checked' ? 'stale' : 'pieces', each = steps.map(step => step[part]);
  return { [part]:{ ...each.at(-1), from:each[0].from, [own]:each.flatMap(step => step[own]) } };
}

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
  // It runs for as long as there are pieces to make or an index to repair.
  return { running:() => Boolean(child) };
}

const pause = ms => new Promise(done => setTimeout(done, ms));
function open(file) {
  const db = new DatabaseSync(new URL('file://' + encodeURI(file).replaceAll('?', '%3F').replaceAll('#', '%23') + '?immutable=1'), { readOnly:true });
  const statement = sql => { const query = db.prepare(sql); query.setReturnArrays(true); return query; };
  const adapter = {
    exec(sql, args = []) { return [{ values:statement(sql).all(...args) }]; },
    execute({ sql, bind, callback }) { for (const row of statement(sql).iterate(...bind)) if (callback(row) === false) break; }
  };
  const state = JSON.parse(adapter.exec("SELECT value FROM library_listing WHERE part='state'")[0].values[0]?.[0] ?? '{}');
  return { db, adapter, search:state.search, facts:state.facts, list:state.list };
}
// Piece by piece, no more than two ahead of what is stored. part: 'facts' or 'list'.
async function warmPieces(file, part, { next, prepare }) {
  // What follows each piece read ahead, by its place.
  const after = new Map();
  let failed = 0;
  while (failed < 5) {
    let db;
    try {
      const opened = open(file);
      db = opened.db;
      let at = next(opened[part]), ahead = 0;
      if (at === null) return;
      while (ahead < 3 && at !== null && after.has(JSON.stringify(at))) { at = after.get(JSON.stringify(at)); ahead++; }
      const more = ahead < 3 && at !== null;
      if (more) {
        const made = prepare(opened.adapter, opened[part], { from:at });
        // The save that stores the list's last piece removes the old form of it.
        if (made.next === null && part === 'list') opened.adapter.exec("SELECT value FROM library_listing WHERE part='base'");
        after.set(JSON.stringify(at), made.next);
      }
      failed = 0;
      await pause(more ? 200 : WAIT);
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
function check(file, checkSearchBatch, prepares, answer) {
  const opened = open(file), { adapter, search } = opened, until = Date.now() + CHECK;
  for (const [part, { next, prepare }] of Object.entries(prepares)) {
    let from = next(opened[part]), count = 0, size = 0;
    if (from === null) continue;
    do {
      const made = prepare(adapter, opened[part], { from });
      const pieces = made.pieces.map(piece => [...piece.slice(0, -1), Buffer.from(piece.at(-1)).toString('base64')]);
      answer({ [part]:{ ...made, pieces } });
      from = made.next;
      count++;
      size += made.pieces[0].at(-1).length;
    } while (from !== null && count < PIECES && size < BYTES && Date.now() < until);
    return;
  }
  if (search?.complete) return;
  let state = { after:search?.after ?? 0 }, count = 0;
  do {
    const from = state.after, step = checkSearchBatch(adapter, state);
    answer({ checked:{ from, ...step } });
    state = step.state;
    count += step.stale.length;
  } while (!state.complete && count < STALE && Date.now() < until);
}
if (process.argv[1] === self) {
  // Only the answers go to the server.
  const print = console.log, answer = value => print(JSON.stringify(value));
  console.log = () => {};
  const { nextFacts, prepareFacts } = await import('../../webui/question-facts.js');
  const { nextList, prepareList } = await import('../../webui/listing-pieces.js');
  const { checkSearchBatch } = await import('../../webui/question-search.js');
  const [, , mode, file] = process.argv, prepares = { facts:{ next:nextFacts, prepare:prepareFacts }, list:{ next:nextList, prepare:prepareList } };
  if (mode === 'warm') {
    for (const [part, each] of Object.entries(prepares)) await warmPieces(file, part, each);
    await warm(file, checkSearchBatch);
  } else check(file, checkSearchBatch, prepares, answer);
}
