// A search index that lost its mark is repaired a slice with each background save
// (webui/library-listing.js). From this server's hard disk nearly all of that time
// is seeking, so the pages of the next slices are read ahead here, at the lowest
// priority, and the save finds them in memory. Nothing read here is used: the file
// is opened without locks, so that no save waits for it, and may change meanwhile.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const AGAIN = 10 * 60000, AHEAD = 30000, WAIT = 5000;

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
      const own = child = spawn('nice', ['-n', '19', 'ionice', '-c', '3', process.execPath, fileURLToPath(import.meta.url),
        await folder([rel, 'database/bank.sqlite'].filter(Boolean).join('/'))], { stdio:['ignore', 'ignore', 'inherit'] });
      own.library = rel;
      own.on('error', () => {});
      own.on('close', () => { if (child === own) child = undefined; ended = Date.now(); });
    } catch { ended = Date.now(); }
    finally { checking = false; }
  }
  setInterval(check, 5000).unref();
  process.once('exit', stop);
}

const pause = ms => new Promise(done => setTimeout(done, ms));
async function warm(file) {
  const { readRepairStep } = await import('../../webui/question-search.js');
  const url = new URL('file://' + encodeURI(file).replaceAll('?', '%3F').replaceAll('#', '%23') + '?immutable=1');
  let reached = 0, failed = 0;
  while (failed < 5) {
    let db;
    try {
      // Opened again for each round: an unlocked connection never sees a save.
      db = new DatabaseSync(url, { readOnly:true });
      const statement = sql => { const query = db.prepare(sql); query.setReturnArrays(true); return query; };
      const adapter = {
        exec(sql, args = []) { return [{ values:statement(sql).all(...args) }]; },
        execute({ sql, bind, callback }) { for (const row of statement(sql).iterate(...bind)) if (callback(row) === false) break; }
      };
      const search = JSON.parse(adapter.exec("SELECT value FROM library_listing WHERE part='state'")[0].values[0]?.[0] ?? '{}').search;
      if (!search || search.complete !== false) return;
      // Started again from the beginning: so does this.
      if (reached > search.after + AHEAD * 2) reached = 0;
      reached = Math.max(reached, search.after);
      const until = Date.now() + WAIT;
      while (reached < search.after + AHEAD && Date.now() < until) {
        const started = Date.now(), last = readRepairStep(adapter, reached);
        if (last === undefined) return;
        reached = last;
        await pause((Date.now() - started) / 2);
      }
      failed = 0;
      if (reached >= search.after + AHEAD) await pause(WAIT);
    } catch { failed++; await pause(WAIT); }
    finally { db?.close(); }
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await warm(process.argv[2]);
