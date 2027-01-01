// Recordings waiting for confirmation are heard on this server, at the lowest
// priority and one at a time, and compared with their paper's printed transcript
// (listen-worker.mjs), or its question paper and mark scheme. A clear match is confirmed to the importer as a person's
// Confirm is; anything else still waits, with what was heard beside it.
import { promises as fs } from 'node:fs';
import { execFile, spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const AGAIN = 30 * 60000, GROUP = 40, GROUP_WAIT = 15 * 60000;

export async function listener({ config, folder, active }) {
  const file = join(config, 'listening.json');
  // By library path, then by path in it. Lost, it is only heard again.
  const findings = JSON.parse(await fs.readFile(file, 'utf8').catch(() => '{}'));
  let program, model, child, ended = 0, grouped = Date.now(), turn = 0, saving = Promise.resolve();
  const save = () => { saving = saving.then(() => fs.writeFile(file + '.new', JSON.stringify(findings), { mode:0o600 })).then(() => fs.rename(file + '.new', file))
    .catch(error => console.error('Could not remember the recordings heard: ' + error.message)); };
  // The importer looks through its folder again after each confirmation, so matches are passed on in groups.
  const passed = new Set();
  const matches = rel => Object.entries(findings[rel] ?? {}).filter(([, found]) => found.result === 'match');
  const pass = rel => { grouped = Date.now(); for (const [at] of matches(rel)) passed.add(rel + '\n' + at); };
  for (const rel of Object.keys(findings)) pass(rel);

  // Built after the server is up: without it, recordings simply wait for a person.
  execFile('nice', ['-n', '19', 'bash', fileURLToPath(new URL('build-listener.sh', import.meta.url))], { maxBuffer:64 * 1024 * 1024 }, (error, stdout, stderr) => {
    if (error) { console.error('Recordings are not heard: ' + (stderr.trim().split('\n').at(-1) || error.message)); return; }
    [program, model] = stdout.trim().split('\n');
    check();
  });

  function stop() {
    if (child) child.stopped = true;
    if (child?.pid) try { process.kill(-child.pid, 'SIGTERM'); } catch { /* Already gone. */ }
  }
  function start(rel, root) {
    const threads = Math.max(2, Math.floor(availableParallelism() / 3));
    const own = child = spawn('nice', ['-n', '19', 'ionice', '-c', '3', process.execPath, fileURLToPath(new URL('listen-worker.mjs', import.meta.url)), root, program, model, String(threads)],
      { detached:true, stdio:['pipe', 'pipe', 'ignore'] });
    own.library = rel;
    const known = findings[rel] ??= {};
    own.on('error', error => console.error('Recordings are not heard: ' + error.message));
    own.stdin.on('error', () => {});
    own.stdin.end(JSON.stringify(known));
    createInterface({ input:own.stdout }).on('line', line => {
      let found;
      try { found = JSON.parse(line); } catch { return; }
      if (found.seen) {
        const seen = new Set(found.seen);
        for (const at of Object.keys(known)) if (!seen.has(at)) delete known[at];
      } else {
        const { at, ...rest } = found;
        known[at] = { ...rest, heard_at:new Date().toISOString() };
      }
      save();
      if (matches(rel).filter(([at]) => !passed.has(rel + '\n' + at)).length >= GROUP || Date.now() - grouped >= GROUP_WAIT) pass(rel);
    });
    own.on('close', () => { if (child !== own) return; child = undefined; ended = own.stopped ? 0 : Date.now(); pass(rel); });
  }
  let checking = false;
  async function check() {
    if (checking) return;
    checking = true;
    try {
      const rel = active();
      if (child && child.library !== rel) stop();
      if (rel === undefined || child || !program || Date.now() - ended < AGAIN) return;
      start(rel, await folder(rel));
    } catch (error) { console.error('Recordings are not heard: ' + error.message); ended = Date.now(); }
    finally { checking = false; }
  }
  setInterval(check, 5000).unref();
  process.once('exit', stop);

  return {
    // For the importer's next report: a person's confirmations, then some of the matches in turn.
    confirmations(rel, chosen = []) {
      const ready = matches(rel).filter(([at]) => passed.has(rel + '\n' + at) && !chosen.some(item => item.path === at));
      if (!ready.length) return chosen;
      const from = turn++ * GROUP % (Math.ceil(ready.length / GROUP) * GROUP);
      return [...chosen, ...ready.slice(from, from + GROUP).map(([path, { sha256, heard_at, rules, transcript, score, next, next_score, same, announcement, opening, alignment, papers }]) =>
        ({ path, sha256, at:heard_at, heard:{ engine:'whisper.cpp 1.9.6', model:'whisper-base', rules, transcript, score, next, next_score, same, announcement, opening, alignment, papers } }))];
    },
    // For the viewer: what was heard, beside each recording still waiting.
    describe(rel, recordings) {
      const known = findings[rel] ?? {};
      return recordings?.map(item => {
        const found = known[item.path];
        if (!found || found.sha256 !== item.sha256) return item;
        const { announcement, opening, score, next, next_score } = found;
        item = { ...item, heard:{ announcement, opening, score, next, next_score } };
        const quote = found.announcement || found.opening, heard = quote ? ` Peep heard: “${quote.slice(0, 160)}…”` : '';
        if (found.result === 'match') return { ...item, message:`${item.message} ${found.papers?.fits ? 'What is heard fits its question paper and mark scheme' : found.transcript ? 'Its opening matches the printed transcript' : 'Its announcement names the same paper'}, so Peep imports it by itself.` };
        if (found.result === 'contradicts') return { ...item, doubt:true, message:`${item.message} The recording says “${found.against}”, which does not fit its name.${heard}` };
        if (found.result === 'unclear') return { ...item, doubt:found.next_score > found.score || Boolean(found.papers?.closer),
          message:`${item.message} ${found.next_score > found.score && !found.papers?.closer ? `Its opening is closer to the transcript of ${found.next}.`
            : found.papers?.closer ? `What is heard fits the question paper of ${found.papers.closer} better.`
            : found.score == null ? 'Its announcement does not say clearly which paper it is for.' : 'Its opening did not clearly match the printed transcript.'}${heard}` };
        return item;
      });
    },
  };
}
