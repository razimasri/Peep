// A private headless renderer runs the same intake, SQLite and Whiskers workers
// as Web. It has no desktop, published ports, host mounts or login credentials.
import { createServer } from 'node:http';
import { randomUUID, createHash } from 'node:crypto';
import { availableParallelism, totalmem } from 'node:os';
import { spawn, execFileSync } from 'node:child_process';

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
  const token = randomUUID();
  const cookie = 'peepWorker=' + randomUUID();
  const failed = message => { status = { error: message }; };
  // A stopped importer, or a page that cannot open the library, is started
  // again by itself after these waits (minutes), then left for a person. Any
  // save begins the count again, so one bad document cannot loop it for ever.
  const RETRY = [1, 5, 15, 30, 60];
  let failures = 0, failedAt;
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
    job = { path, id:randomUUID(), paused:false, scan:0, workers };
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
    child.on('exit', code => { if (current === job) failed('Hosted worker stopped (' + code + '). Refresh the import folder to restart.'); });
  }
  // Nobody is at the importer's page to act on what it asks for. A hung page
  // stops reporting without exiting: restart it after five silent minutes. A
  // page that needs its library reopened (a publication it could not reload)
  // is restarted after a minute, which reopens it, at most every ten minutes.
  function restart(message) {
    const { path, priority, paused, viewed, confirm } = job;
    console.error(message);
    lastRestart = Date.now();
    start(path, true).then(() => { job.paused = paused; if (priority !== undefined) job.priority = priority; if (viewed) job.viewed = viewed; if (confirm) job.confirm = confirm; },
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
    if (Date.now() - lastReport >= 300000) restart('Hosted importer stopped reporting; restarting it.');
    else if (reopenSince && Date.now() - reopenSince >= 60000 && Date.now() - lastRestart >= 600000)
      restart('Hosted importer needs its library reopened; restarting it.');
  }, 60000).unref();
  process.once('SIGTERM', () => { stop(); process.exit(); });
  return {
    start,
    get job() { return job; },
    report(value) {
      status = value; lastReport = Date.now();
      // Logged once per stall: why the page stopped (intake.js stopForReopen).
      if (value?.reopen && !reopenSince)
        console.error('Hosted importer stopped for a reopen: ' + String(value.reopenReason ?? 'no reason reported').slice(0, 2000));
      reopenSince = value?.reopen ? reopenSince ?? Date.now() : undefined;
    },
    changed() { revision++; failures = 0; },
    // The library was replaced under the importer: open it again.
    reopen(message) { if (job) restart(message); },
    state(path) {
      if (!job || path !== job.path) return { inactive:true };
      return { ...status, revision, age:Date.now()-lastReport, requestedPause:job.paused,
        ...(status?.error ? { error:status.error + (failures < RETRY.length ? ` Peep tries again by itself within ${RETRY[failures] + 1} minutes.`
          : ` Peep tried ${RETRY.length} times and stopped.`) }
          : Date.now()-lastReport > 90000 ? { error:'Hosted worker is not responding. Check the server.' } : {}) };
    }
  };
}
