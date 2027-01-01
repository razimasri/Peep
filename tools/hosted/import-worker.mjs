// A private headless renderer runs the same intake, SQLite and Whiskers workers
// as Web. It has no desktop, published ports, host mounts or login credentials.
import { createServer } from 'node:http';
import { randomUUID, createHash } from 'node:crypto';
import { availableParallelism, totalmem } from 'node:os';
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { keepProgress, progressFile } from './progress-file.mjs';
import { showTimings } from '../../webui/hosted-performance.js';

// Hard-disk publication and read-back can legitimately take minutes with
// no visible progress. Give all active stages a full hour before restarting.
const STALLED_STAGE_SECONDS = 3600;

export function importWorker(serve) {
  const server = createHash('sha256').update(process.env.PEEP_CONFIG ?? '').digest('hex').slice(0, 16);
  // A restart cannot stop the previous importer reliably (systemd ends the
  // server, and its docker stop with it). Any importer container that exists as
  // this server starts belongs to an earlier server and can no longer reach it.
  // Listed now, before this server can start its own.
  // Each server labels its importers with its config folder, so a second
  // Hosted (a test server) never removes another's.
  try {
    const stale = execFileSync('docker', ['ps', '-a', '--filter', 'name=^peep-import-', '--format', '{{.ID}} {{.Label "peep.server"}}'], { encoding:'utf8' })
      .split('\n').filter(Boolean).map(line => line.split(' ')).filter(([, owner]) => owner === server).map(([id]) => id);
    if (stale.length) spawn('docker', ['rm', '-f', ...stale], { stdio:'ignore' }).unref();
  } catch { /* Docker unavailable: starting the importer reports it */ }
  let job, child, listener, lastReport, status, revision = 0, reopenSince, lastRestart = 0;
  const progress = progressFile(process.env.PEEP_CONFIG);
  const token = randomUUID();
  const cookie = 'peepWorker=' + randomUUID();
  const failed = message => { status = { error: message }; };
  // A stopped importer, or a page that cannot open the library, is started
  // again by itself after these waits (minutes), then left for a person. Any
  // save begins the count again, so one bad document cannot loop it for ever.
  const RETRY = [1, 5, 15, 30, 60];
  let failures = 0, failedAt;
  // The importer's browser is new at every start, so the page's own notes of
  // what it had started are lost with it. The files it was reading when it
  // died or stopped reporting are kept here instead, by library, beside
  // import-checked.jsonl. A file in flight at two such stops in a row is set
  // aside: the page leaves it unread (webui/hosted-aside.js), so a document
  // that kills the page stops the importer twice and no more. It stays aside
  // until the engine's versions change or a person retries it.
  const flightFile = join(process.env.PEEP_CONFIG ?? '', 'import-in-flight.json');
  let flights = {};
  try { flights = JSON.parse(readFileSync(flightFile, 'utf8')); } catch { /* None yet. */ }
  if (!flights || typeof flights !== 'object' || Array.isArray(flights)) flights = {};
  const flight = path => Array.isArray(flights[path]?.last) && Array.isArray(flights[path].aside) ? flights[path] : flights[path] = { last:[], aside:[] };
  const asideKeys = path => flight(path).aside.map(file => file.key);
  function keepFlights() {
    try { writeFileSync(flightFile + '.new', JSON.stringify(flights), { mode:0o600 }); renameSync(flightFile + '.new', flightFile); }
    catch (error) { console.error('Could not keep the importer’s files in flight: ' + error.message); }
  }
  let reading = [], readingRevision = -1, stageProgress;
  function noteStage(value) {
    const { stage, seconds, writing } = value.workers ?? {};
    if (!(value.busy || value.starting || writing) || !stage || stage === 'Idle' ||
        stage === 'Paused' || !Number.isFinite(seconds) || seconds < 0) {
      stageProgress = undefined;
      return;
    }
    const imports = value.sources?.imports, updates = value.sources?.updates;
    const { papers, schemes, updates: updated, readings } = value.output ?? {};
    const progress = JSON.stringify([imports?.done, imports?.total, updates?.remaining,
      papers, schemes, updated, readings, readingRevision, value.timings?.at(-1)?.id, revision]);
    const now = performance.now();
    const since = stageProgress?.stage === stage && seconds >= stageProgress.seconds &&
      progress === stageProgress.progress ? stageProgress.since : now;
    stageProgress = { stage, seconds, progress, since };
  }
  function noteReading(value) {
    if (!Number.isSafeInteger(value.readingRevision) || value.readingRevision < readingRevision ||
        !Array.isArray(value.reading)) return;
    readingRevision = value.readingRevision;
    reading = value.reading.filter(file => typeof file?.key === 'string');
    const engine = value.engine, record = flight(job.path);
    if (typeof engine === 'string' && engine && record.engine !== engine) {
      const held = record.aside.length + record.last.length;
      Object.assign(record, { engine, last:[], aside:[] });
      if (held) released();
    }
  }
  // The page died or stopped reporting: use the last acknowledged active set.
  function died() {
    // A stop with nothing in flight says nothing about any file.
    if (!reading.length) return;
    const record = flight(job.path);
    for (const { key, name } of reading) if (record.last.includes(key) && !record.aside.some(file => file.key === key)) {
      record.aside.push({ key, name:String(name ?? '').slice(0, 1024), at:new Date().toISOString() });
      console.error(`Hosted importer stopped twice in a row while reading ${String(name).slice(0, 1024)}; setting the file aside.`);
    }
    record.last = reading.map(file => file.key);
    keepFlights();
  }
  // Files taken back from aside: the page is told, and looks at its folder again.
  function released() { job.aside = asideKeys(job.path); job.scan++; keepFlights(); }
  function stop() {
    listener?.close();
    if (child && child.exitCode === null) {
      spawn('docker',['stop','--time=5','peep-import-' + job.id],{stdio:'ignore'}).unref();
    }
  }
  async function start(path, force = false) {
    if (!force && job && job.path === path && !status?.error && Date.now()-lastReport < 90000) return;
    if (job && job.path !== path && !status?.error && (!status?.paused || status.busy))
      throw Object.assign(new Error('Pause Hosted activity and wait for the current document before switching libraries.'), {status:409});
    if (!force) { failures = 0; failedAt = undefined; }
    stop();
    // Reserve two logical CPUs for the host and one GiB per active PDF worker.
    const workers = Math.max(1, Math.min(availableParallelism() - 2, Math.floor(totalmem() / 2**30) - 2));
    job = { path, id:randomUUID(), paused:false, scan:0, workers, aside:asideKeys(path) };
    reading = [];
    readingRevision = -1;
    stageProgress = undefined;
    status = { starting:true }; lastReport = Date.now(); reopenSince = undefined;
    const current = job;
    listener = createServer((req,res) => {
      if (current !== job || !listener.listening || req.headers.host !== '127.0.0.1:' + listener.address().port) { res.writeHead(403).end(); return; }
      if (req.url === '/' + token) {
        res.writeHead(303, { Location:'/', 'Set-Cookie':cookie + '; Path=/; HttpOnly; SameSite=Strict', 'Referrer-Policy':'no-referrer' }).end(); return;
      }
      if (req.headers.cookie !== cookie) { res.writeHead(403).end(); return; }
      req.worker = current;
      serve(req,res);
    });
    await new Promise((resolve,reject) => listener.once('error',reject).listen(0,'127.0.0.1',resolve));
    const url = 'http://127.0.0.1:' + listener.address().port + '/' + token;
    child = spawn('docker', ['run','--rm','--name','peep-import-' + job.id,'--label','peep.server=' + server,'--init','--network=host','--user=911:1000',
      '--cap-drop=ALL','--security-opt=no-new-privileges','--shm-size=2g',
      // The image's 1024 soft limit is exhausted by Chromium's worker pools and shared memory.
      '--ulimit=nofile=65536:65536','-e','HOME=/tmp',
      '--entrypoint=/usr/lib/chromium/chromium','lscr.io/linuxserver/chromium:latest',
      '--headless','--no-sandbox','--disable-gpu','--disable-background-networking',
      '--disable-background-timer-throttling','--disable-renderer-backgrounding',
      '--user-data-dir=/tmp/peep-worker',url], {stdio:['ignore','ignore','pipe']});
    child.stderr.on('data', data => {
      const line = data.toString().replaceAll(token,'[private]');
      if (!/dbus|bus.cc|ssl_client_socket/.test(line)) console.error(line.slice(0,500));
    });
    child.on('error', () => { if (current === job) failed('Cannot launch the Hosted worker. Check Docker.'); });
    child.on('exit', code => { if (current === job) { died(); failed('Hosted worker stopped (' + code + '). Refresh the import folder to restart.'); } });
  }
  // Nobody is at the importer's page to act on what it asks for. A hung page
  // stops reporting without exiting: restart it after five silent minutes. A
  // page that needs its library reopened (a publication it could not reload)
  // is restarted after a minute, which reopens it, at most every ten minutes.
  function restart(message) {
    const { path, priority, paused, viewed, exam, approved, confirm } = job;
    console.error(message);
    lastRestart = Date.now();
    start(path, true).then(() => { job.paused = paused; if (priority !== undefined) job.priority = priority; if (viewed) job.viewed = viewed; if (exam) job.exam = exam; if (approved) job.approved = approved; if (confirm) job.confirm = confirm; },
      () => failed('Hosted worker is not responding and could not be restarted.'));
  }
  setInterval(() => {
    if (!job) return;
    if (status?.error) {
      failedAt ??= Date.now();
      if (failures < RETRY.length && Date.now() - failedAt >= RETRY[failures] * 60000) {
        failures++; failedAt = undefined;
        restart(`Hosted importer failed (${status.error}) Restarting it, attempt ${failures} of ${RETRY.length}.`);
      }
      return;
    }
    failedAt = undefined;
    if (Date.now() - lastReport >= 300000) { died(); restart('Hosted importer stopped reporting; restarting it.'); }
    else if (reopenSince && Date.now() - reopenSince >= 60000 && Date.now() - lastRestart >= 600000)
      restart('Hosted importer needs its library reopened; restarting it.');
    else if (!reopenSince && stageProgress?.seconds >= STALLED_STAGE_SECONDS &&
             performance.now() - stageProgress.since >= STALLED_STAGE_SECONDS * 1000) {
      const files = reading.map(({ name }) => String(name ?? '').slice(0, 1024));
      died();
      restart(`Hosted importer made no progress for an hour at ${JSON.stringify(stageProgress.stage)}; restarting. Files in flight: ${JSON.stringify(files)}.`);
    }
  }, 60000).unref();
  process.once('SIGTERM', () => { stop(); process.exit(); });
  return {
    start,
    get job() { return job; },
    reading: noteReading,
    report(value) {
      noteReading(value);
      noteStage(value);
      showTimings(value); // Each finished save, and each budget exceeded, once in the server's log.
      status = value; lastReport = Date.now();
      keepProgress(progress, { ...value, requestedPause:job.paused });
      // Logged once per stall: why the page stopped (intake.js stopForReopen).
      if (value?.reopen && !reopenSince)
        console.error('Hosted importer stopped for a reopen: ' + String(value.reopenReason ?? 'no reason reported').slice(0, 2000));
      reopenSince = value?.reopen ? reopenSince ?? Date.now() : undefined;
    },
    // A person asked for a file set aside to be tried again.
    retry(key) {
      const record = flight(job.path), kept = record.aside.filter(file => file.key !== key);
      if (kept.length === record.aside.length) return;
      record.aside = kept;
      record.last = record.last.filter(previous => previous !== key);
      released();
    },
    changed() { revision++; failures = 0; },
    // The library was replaced under the importer: open it again.
    reopen(message) { if (job) restart(message); },
    state(path) {
      if (!job || path !== job.path) return { inactive:true };
      return { ...status, revision, age:Date.now()-lastReport, requestedPause:job.paused, aside:flight(path).aside.map(({ key, name }) => ({ key, name })),
        ...(status?.error ? { error:status.error + (failures < RETRY.length ? ` Peep tries again by itself within ${RETRY[failures] + 1} minutes.`
          : ` Peep tried ${RETRY.length} times and stopped.`) }
          : Date.now()-lastReport > 90000 ? { error:'Hosted worker is not responding. Check the server.' } : {}) };
    }
  };
}
