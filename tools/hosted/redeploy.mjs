// Local operator only. Use the normal authenticated API and never print credentials.
import { readFileSync } from 'node:fs';
import { request } from 'node:https';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

const config = join(process.env.XDG_CONFIG_HOME || join(homedir(),'.config'),'peep-hosted');
const read = name => readFileSync(join(config,name),'utf8').trim();
const auth = (process.env.PEEP_USER || 'node') + ':' + read('password');
// An update started from Hosted settings runs as the session the server reserved for it.
const inApp = Boolean(process.env.PEEP_UPDATE_CLIENT);
const headers = { 'X-Peep-Client':process.env.PEEP_UPDATE_CLIENT || randomUUID() };
const port = Number(process.env.PEEP_PORT || 8000);
const ca = read('tls.crt');
const path = encodeURIComponent(process.env.PEEP_LIBRARY_PATH || '');
function api(endpoint, data) {
  return new Promise((resolve,reject) => {
    const req = request({ hostname:'127.0.0.1', port, ca, auth, headers,
      path:'/api/'+endpoint+'?path='+path, method:data ? 'POST':'GET' }, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try {
          const value = JSON.parse(body);
          if (res.statusCode !== 200) throw new Error(value.message || 'Hosted API error '+res.statusCode);
          resolve(value);
        } catch (error) { reject(error); }
      });
    });
    req.on('error',reject);
    req.setTimeout(30000, () => req.destroy(new Error('Hosted API timed out.')));
    req.end(data && JSON.stringify(data));
  });
}
const run = (command,...args) => execFileSync(command,args,{stdio:'inherit'});
const pause = paused => api('jobs',{action:'pause',paused});
async function connect() {
  headers['X-Peep-Namespace'] = (await api('config')).namespace;
}
async function restore() {
  await connect();
  let state = await api('jobs',{action:'watch'});
  for (let n=0; state.starting && n<120; n++) {
    await wait(1000);
    state = await api('jobs');
  }
  // This update paused the importer, and the new server restored that pause.
  // Only called when it was running before the update.
  if (!state.inactive) await pause(false);
  if (state.error || state.inactive || state.starting) throw new Error(state.error || 'Check Hosted Activity: worker not ready.');
  console.log('Ubuntu importer connected:',state.summary);
}
let resume = false, stopped = false, claimed = false;
try {
  await connect();
  let state = await api('jobs');
  claimed = true;
  if (state.inactive && !inApp) throw new Error('No worker at this path. Open the intended library first or set PEEP_LIBRARY_PATH to its relative folder.');
  if (state.inactive) console.log('No importer running. Restarting.');
  else {
    if (state.error) throw new Error(state.error);
    resume = !state.requestedPause;
    if (resume) await pause(true);
    console.log('Waiting for a safe pause…');
    for (let n=0; n<300; n++) {
      state = await api('jobs');
      if (state.error || !state.requestedPause) throw new Error(state.error || 'Pause cancelled.');
      if (state.paused && !state.busy) break;
      await wait(1000);
    }
    if (!state.paused || state.busy) throw new Error('Importer still busy. No changes deployed.');
  }
  run('systemctl','--user','stop','peep-web.service');
  stopped = true;
  try {
    run('git','merge','--ff-only',process.argv[2]);
  } finally {
    run('bash','tools/hosted/launch.sh');
  }
  if (resume) await restore();
  else console.log('Previously paused. Reopen the library when ready to resume.');
  console.log('Hosted updated. Refresh your browser.');
} catch (error) {
  console.error(error.message);
  if (resume && !stopped) await pause(false).catch(() => console.error('Check Pause in Activity.'));
  if (stopped) console.error('Check the service and reopen the library to resume if necessary.');
  process.exitCode = 1;
} finally {
  if (claimed) await api('release',{}).catch(() => {});
}
