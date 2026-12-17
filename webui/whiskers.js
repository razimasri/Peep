import { publishMaintenanceState } from './library-storage.js';
import { publishJsRevision } from './revision-preflight.js';
import { element, setActivityCount } from './ui.js';
import { openSqlite } from './peep-folders.js';
import { readFileSnapshot } from './file-snapshot.js';
import { scan } from './whiskers/maintenance.js';

// One question paper at a time through the JS engine's guarded revision
// activation. A separate named lock prevents two tabs maintaining a library.
export function installWhiskers({ busy, refresh, visible = () => null }) {
  const status = document.getElementById('whiskers-status');
  const toggle = document.getElementById('whiskers-toggle');
  const detail = document.getElementById('whiskers-detail');
  const notice = document.getElementById('whiskers-notice');
  let bank, timer, running = false, paused = false, updated = 0;
  let candidates = [], activity = 'Waiting for library', clock = 0, activeName = '';
  let diagnostic = '', issue = '', renderedFailures = '';
  let planKey, plannedClock;
  let activeId;
  let extracting = false, skippable = false, interruption = '', phaseLabel = '';
  let switchSuspended = false;
  const stopped = [];
  const requests = new Map();
  const skipped = new Set();
  const requestList = document.getElementById('whiskers-requests');
  const accessed = {};
  let controller;
  function render() {
    const changeBank = document.getElementById('change-bank');
    const blocksSwitch = running && (!skippable || !!interruption);
    changeBank.dataset.maintenanceBusy = blocksSwitch ? 'true' : 'false';
    changeBank.disabled = blocksSwitch || changeBank.dataset.intakeBusy === 'true';
    const label = paused ? (running && activeName ? 'Pausing after current document…' : 'Paused') : activity;
    if (status.textContent !== label) status.textContent = label;
    const queued = queuedRequests();
    const rows = [...requests.values()].map(job => job.row);
    if (rows.some((row, index) => requestList.children[index] !== row)) {
      for (const row of rows) requestList.append(row);
    }
    for (const job of requests.values()) {
      const position = queued.indexOf(job);
      if (job.state === 'Running' && job.id === activeId) job.note.textContent = phaseLabel;
      if (position >= 0 && !activeName) job.note.textContent = paused ? 'Queued · Updates paused'
        : position === 0 && running ? phaseLabel || activity : 'Queued';
      job.up.disabled = position <= 0;
      job.down.disabled = position < 0 || position === queued.length - 1;
      job.controls.hidden = position < 0;
    }
    const skip = document.getElementById('whiskers-skip');
    skip.hidden = !activeName;
    skip.disabled = !skippable || !!interruption;
    skip.title = skippable ? 'Skip this file for this library session' : 'Available after the checkpoint and before saving';
    setActivityCount('updates', (activeName ? 1 : 0) + queued.length);
    document.getElementById('whiskers-active').textContent = activeName ? `Processing ${activeName}` : '';
    document.getElementById('whiskers-progress').hidden = !activeName;
    const phase = document.getElementById('whiskers-phase');
    phase.hidden = !activeName && !(running && phaseLabel);
    phase.textContent = phaseLabel || 'Preparing document';
    const ready = candidates.filter(c => !c.manual && !skipped.has(c.document_id) && !c.failure).length;
    const failures = candidates.filter(c => !c.manual && c.failure);
    detail.textContent = [`${updated} updated this session`, ready ? `${ready} automatic updates ready` : '']
      .filter(Boolean).join(' · ');
    const attention = failures.every(c => /\breview\b/i.test(c.failure)) ? 'review' : 'attention';
    notice.hidden = !failures.length && !issue;
    notice.textContent = failures.length
      ? `${failures.length} document${failures.length === 1 ? ' needs' : 's need'} ${attention}. Existing content kept.`
      : issue ? 'Library updates stopped. Existing questions are still available.' : '';
    document.getElementById('whiskers-current').textContent = diagnostic || 'No document is being updated.';
    const error = document.getElementById('whiskers-error');
    error.hidden = !issue;
    error.textContent = issue;
    // Preserve an open disclosure and its contents during progress updates.
    const signature = JSON.stringify(failures.map(c => [c.document_id, c.name, c.failure]));
    if (signature !== renderedFailures) {
      renderedFailures = signature;
      document.getElementById('whiskers-failures').replaceChildren(...failures.map(c => {
        const item = document.createElement('li');
        const name = document.createElement('p');
        name.textContent = c.name;
        const reason = document.createElement('pre');
        reason.textContent = c.failure;
        item.append(name, reason);
        return item;
      }));
    }
    toggle.textContent = paused ? 'Resume' : 'Pause';
    toggle.setAttribute('aria-label', `${paused ? 'Resume' : 'Pause'} library updates`);
    toggle.title = paused ? 'Resume library updates' : 'Pause after the current document finishes';
    toggle.disabled = !bank?.dbHandle;
  }
  toggle.onclick = () => {
    paused = !paused;
    if (!paused) issue = '';
    render();
    if (!paused) schedule(0);
  };
  function schedule(delay = 1500) {
    clearTimeout(timer);
    timer = setTimeout(tick, delay);
  }
  async function run(candidate) {
    activeId = candidate.document_id;
    activeName = candidate.name;
    activity = 'Updating library…';
    phaseLabel = 'Saving extraction checkpoint';
    diagnostic = candidate.name;
    render();
    let stage = 'Starting maintenance checkpoint';
    try {
      await publishMaintenanceState(bank, candidate, 'running');
      const source = bank.documents.find(d => d.id === candidate.document_id && d.sha256 === candidate.sha256);
      if (!source) throw new Error('This document changed. Refresh the catalogue and try again.');
      skippable = true;
      stage = 'Extracting and saving the question paper';
      phaseLabel = 'Extracting document';
      diagnostic = `Updating ${candidate.name}`;
      render();
      controller = new AbortController();
      extracting = true;
      let saved;
      try {
        saved = await publishJsRevision(bank, { ...source, kind: 'question_paper', path: candidate.path,
          size: candidate.size }, candidate.options, controller.signal, visible());
      } finally { extracting = false; controller = undefined; }
      skippable = false;
      interruption = '';
      updated++;
      if (saved.warning) issue = saved.warning;
      try { await refresh(true); }
      catch (error) { issue = 'Saved. Reopen the library to refresh the view. ' + error.message; }
    } catch (error) {
      const name = error.name && error.name !== 'Error' ? `${error.name}: ` : '';
      throw new Error(`${stage}: ${name}${error.message}`, { cause: error });
    }
  }
  function setRequest(job, state, message = '') {
    job.state = state;
    job.note.textContent = [state, message].filter(Boolean).join(' · ');
  }
  const queuedRequests = () => [...requests.values()].filter(job => job.state === 'Queued');
  function move(job, offset) {
    const queued = queuedRequests();
    const index = queued.indexOf(job), other = queued[index + offset];
    if (!other) return;
    const entries = [...requests.entries()];
    const a = entries.findIndex(([id]) => id === job.id), b = entries.findIndex(([id]) => id === other.id);
    [entries[a], entries[b]] = [entries[b], entries[a]];
    requests.clear();
    for (const [id, item] of entries) requests.set(id, item);
    render();
  }
  document.getElementById('whiskers-skip').onclick = () => {
    if (!skippable || interruption) return;
    skipped.add(activeId);
    interruption = 'skip';
    phaseLabel = 'Skipping document';
    if (extracting) controller?.abort();
    render();
  };
  async function plan(jobs = []) {
    let file = await bank.dbHandle.getFile();
    const ids = jobs.map(job => job.id);
    // Access order only matters while there is work to prioritise.
    const signature = () => JSON.stringify([file.size, file.lastModified, ids]);
    if (!ids.length && signature() === planKey && (plannedClock === clock || !candidates.some(c => !c.failure))) {
      return candidates;
    }
    let retry = false;
    const snapshot = await readFileSnapshot(async () => {
      if (retry) file = await bank.dbHandle.getFile();
      retry = true;
      return file;
    }, 'library database', { bytes: true });
    const observed = clock;
    const SQL = await openSqlite();
    const db = new SQL.Database(snapshot);
    let result;
    try {
      db.run('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON');
      result = scan(db, { accessed, requested: ids });
    } finally { db.close(); }
    planKey = ids.length ? undefined : signature();
    plannedClock = observed;
    return result;
  }
  async function tick() {
    if (running || !bank?.dbHandle || paused) return;
    running = true;
    let replan = false;
    phaseLabel = queuedRequests().length ? 'Waiting for the current document' : '';
    render();
    try {
      if (await bank.handle.queryPermission({ mode: 'readwrite' }) !== 'granted') {
        activity = 'Write access required';
        return;
      }
      // Join the same FIFO document lock as intake. An explicit request
      // gets the next safe boundary, even during a long streaming import.
      const manual = queuedRequests().length > 0;
      await navigator.locks.request('peep-whiskers:' + bank.id, { ifAvailable: !manual }, async lock => {
        if (!lock) { activity = 'Extraction running in another tab'; return; }
        if (busy(manual)) { activity = 'Waiting for import'; return; }
        const jobs = queuedRequests();
        phaseLabel = jobs.length ? 'Checking requested documents' : 'Checking library';
        render();
        candidates = await plan(jobs);
        if (jobs.length !== queuedRequests().length || jobs.some((job, i) => queuedRequests()[i] !== job)) {
          activity = 'Updating queue…';
          replan = true;
          return;
        }
        if (paused) return;
        if (busy(jobs.length > 0)) { activity = 'Waiting for import'; return; }
        const byId = new Map(candidates.map(candidate => [candidate.document_id, candidate]));
        const pending = new Map();
        for (const job of jobs) {
          if (requests.get(job.id) !== job || job.state !== 'Queued') continue;
          const target = byId.get(job.id);
          if (target?.sha256 !== job.sha256 || target.failure) {
            setRequest(job, 'Needs attention', target?.failure || 'Document changed or is unavailable.');
            continue;
          }
          if (target.run_id !== job.runId) {
            setRequest(job, 'Already updated', 'A newer extraction was saved while this request was queued.');
            continue;
          }
          pending.set(job.id, job);
        }
        let candidate;
        let request = pending.values().next().value;
        if (request) candidate = byId.get(request.id);
        candidate ??= candidates.find(c => !c.manual && !skipped.has(c.document_id) && !c.failure);
        if (!candidate) {
          activity = candidates.some(c => !c.manual && !skipped.has(c.document_id)) ? 'Needs attention' : 'Up to date for this session';
          return;
        }
        if (request) setRequest(request, 'Running');
        try {
          planKey = undefined;
          await run(candidate);
          if (request) setRequest(request, 'Saved to library');
        } catch (error) {
          skippable = false;
          if (interruption) {
            const reason = interruption;
            interruption = '';
            if (request) {
              if (reason === 'skip') setRequest(request, 'Skipped', 'Skipped for this library session');
              else {
                setRequest(request, 'Queued', 'Stopped to change library');
                requests.delete(request.id);
                requests.set(request.id, request);
              }
            }
            await publishMaintenanceState(bank, candidate, 'interrupted');
            if (reason === 'switch') return;
          } else {
            if (request) setRequest(request, 'Needs attention', error.message);
            if (error.cause?.checkpointUnavailable) throw error;
            await publishMaintenanceState(bank, candidate, 'failed', error.message);
          }
        }
        // Replan once on the next tick, with the latest manual requests.
        replan = true;
        activity = 'Checking remaining updates';
      });
    } catch (error) {
      issue = error.message;
      // Infrastructure failures cannot trigger a busy retry loop.
      paused = true;
    } finally {
      running = false;
      skippable = false;
      activeId = undefined;
      activeName = '';
      phaseLabel = '';
      diagnostic = '';
      render();
      for (const resolve of stopped.splice(0)) resolve();
      const pending = queuedRequests().length || candidates.some(c => !c.manual && !skipped.has(c.document_id) && !c.failure);
      if (!paused) schedule(replan && queuedRequests().length ? 0 : replan || pending ? 1500 : 15000);
    }
  }
  render();
  return {
    open(next) {
      clearTimeout(timer);
      controller?.abort();
      bank = next; paused = false; updated = 0; candidates = [];
      switchSuspended = false;
      planKey = undefined;
      requests.clear(); requestList.replaceChildren();
      skipped.clear(); interruption = '';
      diagnostic = ''; issue = '';
      document.getElementById('whiskers-diagnostics').open = false;
      for (const key of Object.keys(accessed)) delete accessed[key];
      activity = next.dbHandle ? 'Checking library' : 'Read-only library';
      render(); schedule(0);
    },
    request(source) {
      const current = bank?.documents.find(doc => doc.id === source.id && doc.sha256 === source.sha256);
      if (!bank?.dbHandle || !current) {
        return 'Refresh the catalogue and reopen the document before requesting an extraction.';
      }
      if (source.id === activeId) return 'Extraction is already running. See Activity for progress.';
      if (queuedRequests().some(job => job.id === source.id)) return '';
      skipped.delete(source.id);
      requests.get(source.id)?.row.remove();
      const row = element('li', '', 'whiskers-queue-row');
      const summary = element('div', '', 'whiskers-queue-summary');
      const note = element('span', '', 'muted');
      note.setAttribute('role', 'status');
      const controls = element('div', '', 'actions whiskers-queue-controls');
      const up = element('button', '↑');
      const down = element('button', '↓');
      const remove = element('button', '×');
      for (const button of [up, down, remove]) button.type = 'button';
      const job = { id: source.id, sha256: source.sha256, runId: current.runs?.at(-1)?.id ?? null, row, note, controls, up, down };
      up.setAttribute('aria-label', `Move ${source.name} up`);
      down.setAttribute('aria-label', `Move ${source.name} down`);
      remove.setAttribute('aria-label', `Remove ${source.name} from queue`);
      up.title = 'Move up';
      down.title = 'Move down';
      remove.title = 'Remove from queue';
      up.onclick = () => move(job, -1);
      down.onclick = () => move(job, 1);
      remove.onclick = () => {
        if (job.state !== 'Queued') return;
        skipped.add(job.id);
        requests.delete(job.id);
        row.remove();
        render();
      };
      controls.append(up, down, remove);
      summary.append(element('strong', source.name), note);
      row.append(summary, controls);
      requestList.prepend(row);
      requests.set(source.id, job);
      setRequest(job, 'Queued');
      if (activeName) setRequest(job, 'Queued', 'Waiting for ' + activeName);
      render();
      if (!running && !paused) schedule(0);
      return '';
    },
    observe(question) {
      const source = bank?.documents.find(d => d.sha256 === question.original);
      if (source) accessed[source.id] = ++clock;
    },
    canSwitch: () => !running || (skippable && !interruption),
    async prepareSwitch() {
      if (!running) return;
      switchSuspended = !paused;
      paused = true;
      interruption = 'switch';
      phaseLabel = 'Stopping before changing library';
      if (extracting) controller?.abort();
      render();
      await new Promise(resolve => stopped.push(resolve));
    },
    resumeAfterSwitch() {
      if (!switchSuspended) return;
      switchSuspended = false;
      paused = false;
      render();
      schedule(0);
    },
    isBusy: () => running,
  };
}
