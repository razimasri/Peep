import { ExtractionClient } from './extraction-client.js';
import { publishImport, publishMaintenanceState } from './library-storage.js';
import { digest, setActivityCount, setActivityProgress } from './ui.js';
import { savedExtraction } from './peep-folders.js';

// One document at a time in the existing canonical Python execution worker.
// A separate named lock prevents two tabs maintaining the same library.
export function installWhiskers({ busy, refresh }) {
  const status = document.getElementById('whiskers-status');
  const toggle = document.getElementById('whiskers-toggle');
  const detail = document.getElementById('whiskers-detail');
  const notice = document.getElementById('whiskers-notice');
  let bank, timer, running = false, paused = false, updated = 0;
  let candidates = [], activity = 'Waiting for library', clock = 0, activeName = '';
  let diagnostic = '', issue = '', renderedFailures = '';
  let planned = false;
  let lastSourceCheck = -Infinity;
  const accessed = {};
  const client = new ExtractionClient(({ phase }) => {
    if (!running) return;
    diagnostic = [activeName, phase.replaceAll('_', ' ')].filter(Boolean).join(' · ');
    render();
  });
  function render() {
    const changeBank = document.getElementById('change-bank');
    changeBank.dataset.maintenanceBusy = running ? 'true' : 'false';
    changeBank.disabled = running || changeBank.dataset.intakeBusy === 'true';
    const label = paused ? (running && activeName ? 'Pausing after current document…' : 'Paused') : activity;
    if (status.textContent !== label) status.textContent = label;
    setActivityCount('updates', activeName ? 1 : 0);
    setActivityProgress('updates', { completed: updated, total: updated + candidates.length,
      active: !paused && !issue && (Boolean(activeName) || candidates.some(c => !c.failure && !c.blocked) || (!planned && running)),
      indeterminate: !planned && running });
    const failures = candidates.filter(c => c.failure);
    detail.textContent = `${candidates.length} remaining · ${updated} updated this session`;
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
    if (planned) {
      activity = 'New extractor found. Checking library…';
      planned = false;
      render();
    }
  }
  async function original(source) {
    const file = bank.matches.get(source.sha256) ?? await bank.files.repositoryFile(source.path);
    if (!file || await digest(file) !== source.sha256) throw new Error(`Original missing or changed: ${source.name}`);
    return { ...source, repository_path: source.path,
      // Source filenames, rather than repository collision suffixes, drive routing.
      file: new File([file], source.name, { type: 'application/pdf' }), origins: [] };
  }
  async function run(candidate) {
    activeName = candidate.name;
    activity = 'Updating library…';
    diagnostic = candidate.name;
    render();
    await publishMaintenanceState(bank, client, candidate, 'running');
    if (candidate.action === 'align') {
      diagnostic = `Aligning ${candidate.name}`;
      render();
      await publishMaintenanceState(bank, client, candidate, 'align');
      updated++;
      await refresh();
      return;
    }
    let source = await original(bank.documents.find(d => d.id === candidate.document_id));
    let scheme = null, prior = null, options = candidate.options;
    if (candidate.kind === 'mark_scheme') {
      // The existing incremental MCQ path reuses the saved QP instead of
      // extracting it again. No browser extraction rules or substitute parser.
      const qp = bank.documents.find(d => candidate.dependencies.includes(d.id));
      if (qp) {
        prior = await savedExtraction(bank, client, qp);
        if (!prior) throw new Error('Question-paper extraction needs review before scheme maintenance.');
        scheme = source;
        source = await original(qp);
        options = { prior_result: prior, ...(candidate.pipeline === 'mark_scheme' ? { scheme_pipeline: 'mark_scheme' } : {}) };
      } else if (candidate.pipeline === 'mark_scheme') {
        throw new Error('MCQ scheme needs a question-paper extraction in the library.');
      }
    }
    diagnostic = `Updating ${candidate.name}`;
    render();
    const result = await client.extract(source.file, scheme?.file ?? null, options);
    const pendingScheme = candidate.kind === 'mark_scheme' && result.status === 'needs_review' &&
      result.runs?.every(run => run.state === 'succeeded');
    if (result.status !== 'succeeded' && !pendingScheme) {
      const reasons = (result.runs ?? []).flatMap(run => run.diagnostics ?? []).slice(0, 5)
        .map(item => [item.question ? `Question ${item.question}` : '', item.reason ?? item.kind ?? JSON.stringify(item)]
          .filter(Boolean).join(': '));
      throw new Error(result.errors?.map(e => e.message).join('; ') ||
        `Replacement requires extraction review.${reasons.length ? ' ' + reasons.join('; ') : ''}`);
    }
    diagnostic = `Saving ${candidate.name}`;
    render();
    await publishImport(bank, client, source, { result }, scheme, () => false, [], prior?.records ?? null, candidate);
    updated++;
    await refresh();
  }
  async function tick() {
    if (running || !bank?.dbHandle) return;
    if (paused) return;
    if (await bank.handle.queryPermission({ mode: 'readwrite' }) !== 'granted') {
      activity = 'Write access required'; render(); schedule(10000); return;
    }
    running = true;
    if (!planned) activity = 'Checking library…';
    render();
    try {
      await navigator.locks.request('peep-whiskers:' + bank.id, { ifAvailable: true }, async lock => {
        if (!lock) { activity = 'Working in another tab'; return; }
        await checkExtractor();
        if (paused) return;
        candidates = await client.planMaintenance(await (await bank.dbHandle.getFile()).arrayBuffer(), accessed);
        planned = true;
        if (paused) return;
        const candidate = candidates.find(c => !c.failure && !c.blocked);
        if (!candidate) {
          activity = candidates.length ? 'Needs attention' : 'Up to date';
          return;
        }
        if (busy()) { activity = 'Waiting for import'; return; }
        try { await run(candidate); }
        catch (error) {
          candidate.failure = error.message;
          await publishMaintenanceState(bank, client, candidate, 'failed', error.message);
        }
        candidates = await client.planMaintenance(await (await bank.dbHandle.getFile()).arrayBuffer(), accessed);
        activity = candidates.some(c => !c.failure && !c.blocked) ? 'Updating library…'
          : candidates.length ? 'Needs attention' : 'Up to date';
      });
    } catch (error) {
      issue = error.message;
      // Infrastructure failures cannot trigger a busy retry loop.
      paused = true;
    } finally {
      running = false;
      activeName = '';
      diagnostic = '';
      render();
      schedule(candidates.some(c => !c.failure && !c.blocked) ? 1500 : 15000);
    }
  }
  render();
  return {
    open(next) {
      clearTimeout(timer);
      client.cancel();
      bank = next; paused = false; updated = 0; candidates = [];
      planned = false;
      diagnostic = ''; issue = '';
      document.getElementById('whiskers-diagnostics').open = false;
      for (const key of Object.keys(accessed)) delete accessed[key];
      activity = next.dbHandle ? 'Checking library' : 'Read-only library';
      render(); schedule();
    },
    observe(question) {
      const source = bank?.documents.find(d => d.sha256 === question.original);
      if (source) accessed[source.id] = ++clock;
    },
    isBusy: () => running,
  };
}
