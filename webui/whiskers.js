import { ExtractionClient } from './extraction-client.js';
import { publishImport, publishMaintenanceState } from './library-storage.js';
import { jsImport } from './development-engine.js';
import { element, setActivityCount } from './ui.js';
import { savedExtraction } from './peep-folders.js';
import { originalSnapshot } from './bank-files.js';
import { readFileSnapshot } from './file-snapshot.js';

// One document at a time in the existing canonical Python execution worker.
// A separate named lock prevents two tabs maintaining the same library.
export function installWhiskers({ busy, refresh }) {
  const status = document.getElementById('whiskers-status');
  const toggle = document.getElementById('whiskers-toggle');
  if (jsImport) {
    const message = 'Maintenance and re-extraction are unavailable in JavaScript development mode.';
    status.textContent = message;
    toggle.disabled = true;
    return {
      open() {}, observe() {}, prepareSwitch() {}, resumeAfterSwitch() {},
      request: () => message, isBusy: () => false, canSwitch: () => true,
    };
  }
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
  let lastSourceCheck = -Infinity;
  const accessed = {};
  const client = new ExtractionClient(({ phase }) => {
    if (!running || interruption) return;
    phaseLabel = ({ native_extraction: 'Extracting with local Python',
      loading_runtime: 'Loading extraction engine', loading_dependencies: 'Loading extraction tools',
      ready: activeName ? 'Preparing document' : 'Planning library updates',
      classifying: 'Identifying document', extracting: 'Extracting document',
      serializing: 'Preparing extracted content' })[phase] || phase.replaceAll('_', ' ');
    diagnostic = [activeName, phase.replaceAll('_', ' ')].filter(Boolean).join(' · ');
    render();
  }, { keepAlive: true });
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
    const ready = candidates.filter(c => !c.manual && !skipped.has(c.document_id) && !c.failure && !c.blocked).length;
    const waiting = candidates.filter(c => !c.manual && !c.failure && c.blocked).length;
    const failures = candidates.filter(c => !c.manual && c.failure);
    detail.textContent = [`${updated} updated this session`, ready ? `${ready} automatic updates ready` : '',
      waiting ? `${waiting} waiting for question papers` : ''].filter(Boolean).join(' · ');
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
  async function checkExtractor() {
    if (performance.now() - lastSourceCheck < 15000) return;
    lastSourceCheck = performance.now();
    let sha256;
    try {
      const response = await fetch(new URL('./runtime/source-manifest.json', import.meta.url), {
        cache: 'no-cache', signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) return;
      ({ sha256 } = await response.json());
    } catch {
      // A temporary network failure can use the currently loaded extractor.
      return;
    }
    if (!/^[a-f0-9]{64}$/.test(sha256) || sha256 === client.sourceHash) return;
    client.cancel();
    client.sourceHash = sha256;
    if (planKey) {
      activity = 'New extractor found. Checking library…';
      planKey = undefined;
      render();
    }
  }
  async function original(source) {
    const file = await originalSnapshot(bank, source);
    return { ...source, repository_path: source.path,
      // Source filenames, rather than repository collision suffixes, drive routing.
      file: new File([file], source.name, { type: 'application/pdf' }), origins: [] };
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
      if (candidate.action === 'align') {
        stage = 'Aligning the mark scheme';
        diagnostic = `Aligning ${candidate.name}`;
        render();
        await publishMaintenanceState(bank, candidate, 'align');
        updated++;
        await refresh();
        return;
      }
      skippable = true;
      render();
      const checkSkipped = () => { if (interruption === 'skip' || interruption === 'switch') throw new Error('Stopped by user.'); };
      const sourceDocument = bank.documents.find(d => d.id === candidate.document_id && d.sha256 === candidate.sha256);
      if (!sourceDocument) throw new Error('This document changed. Refresh the catalogue and try again.');
      stage = 'Reading the original PDF';
      phaseLabel = stage;
      render();
      let source = await original(sourceDocument);
      checkSkipped();
      let scheme = null, prior = null, options = candidate.options;
      if (candidate.kind === 'mark_scheme') {
        // The existing incremental MCQ path reuses the saved QP instead of
        // extracting it again. No browser extraction rules or substitute parser.
        const qp = bank.documents.find(d => candidate.dependencies.includes(d.id));
        if (qp) {
          stage = 'Reading the saved question paper';
          prior = await savedExtraction(bank, qp);
          checkSkipped();
          if (!prior) throw new Error('Question-paper extraction needs review before scheme maintenance.');
          scheme = source;
          stage = 'Reading the original question paper';
          source = await original(qp);
          checkSkipped();
          const mcq = candidate.pipeline === 'mark_scheme' || (!candidate.pipeline &&
            Object.hasOwn(qp.runs?.at(-1)?.components ?? {}, 'mcq_layout'));
          options = { ...options, prior_result: prior, ...(mcq ? { scheme_pipeline: 'mark_scheme' } : {}) };
        } else if (candidate.pipeline === 'mark_scheme') {
          throw new Error('MCQ scheme needs a question-paper extraction in the library.');
        }
      }
      diagnostic = `Updating ${candidate.name}`;
      render();
      let result;
      extracting = true;
      render();
      stage = 'Extracting the document';
      try { result = await client.extract(source.file, scheme?.file ?? null, options); }
      finally { extracting = false; }
      checkSkipped();
      const pendingScheme = candidate.kind === 'mark_scheme' && result.status === 'needs_review' &&
        result.runs?.every(run => run.state === 'succeeded');
      if (result.status !== 'succeeded' && !pendingScheme) {
        const reasons = (result.runs ?? []).flatMap(run => run.diagnostics ?? []).slice(0, 5)
          .map(item => [item.question ? `Question ${item.question}` : '', item.reason ?? item.kind ?? JSON.stringify(item)]
            .filter(Boolean).join(': '));
        throw new Error(result.errors?.map(e => [e.type, e.message].filter(Boolean).join(': ')).join('; ') ||
          `Replacement requires extraction review.${reasons.length ? ' ' + reasons.join('; ') : ''}`);
      }
      diagnostic = `Saving ${candidate.name}`;
      skippable = false;
      phaseLabel = 'Saving to library';
      render();
      stage = 'Saving the extraction';
      const warning = await publishImport(bank, source, { result }, scheme, () => false, [], prior?.records ?? null, candidate);
      updated++;
      if (warning) issue = warning;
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
    if (extracting) client.cancel('Skipped by user.');
    render();
  };
  async function plan(jobs = []) {
    let file = await bank.dbHandle.getFile();
    const ids = jobs.map(job => job.id);
    // Access order only matters while there is work to prioritise.
    const signature = () => JSON.stringify([file.size, file.lastModified, client.sourceHash, ids]);
    if (!ids.length && signature() === planKey && (plannedClock === clock || !candidates.some(c => !c.failure && !c.blocked))) {
      return candidates;
    }
    let retry = false;
    const snapshot = await readFileSnapshot(async () => {
      if (retry) file = await bank.dbHandle.getFile();
      retry = true;
      return file;
    }, 'library database', { bytes: true });
    const observed = clock;
    const result = await bank.databaseClient.planMaintenance(snapshot, accessed, ids);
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
        phaseLabel = 'Checking extraction engine';
        render();
        await checkExtractor();
        if (paused) return;
        const jobs = queuedRequests();
        phaseLabel = jobs.length ? 'Checking requested documents and dependencies' : 'Checking library';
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
        let request;
        for (const job of pending.values()) {
          const target = byId.get(job.id);
          if (!target.blocked && !target.dependencies.some(id => pending.has(id))) {
            candidate = target;
            request = job;
            break;
          }
          candidate = target.dependencies.map(id => byId.get(id)).find(dep =>
            dep && !skipped.has(dep.document_id) && !dep.failure && !dep.blocked && (!dep.manual || pending.has(dep.document_id)));
          if (candidate) {
            request = pending.get(candidate.document_id);
            setRequest(job, 'Queued', 'Waiting for question paper');
            break;
          }
          setRequest(job, 'Needs attention', 'Its question paper was skipped or needs attention. Update the paper, then request the scheme again.');
        }
        candidate ??= candidates.find(c => !c.manual && !skipped.has(c.document_id) && !c.failure && !c.blocked);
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
      const pending = queuedRequests().length || candidates.some(c => !c.manual && !skipped.has(c.document_id) && !c.failure && !c.blocked);
      if (!paused) schedule(replan && queuedRequests().length ? 0 : replan || pending ? 1500 : 15000);
    }
  }
  render();
  return {
    open(next) {
      clearTimeout(timer);
      client.cancel();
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
      if (extracting) client.cancel('Stopping to change library.');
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
