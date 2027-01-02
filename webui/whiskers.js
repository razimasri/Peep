import { beginJob, detail, endJob, stage as timingStage } from "./hosted-performance.js";
import { hostedViewer, sharedViewer, request as hostedRequest, withHostedWriter } from './server-files.js';
import { publishMaintenanceFailure, publishSchemeExtraction, publishSame, publishSecondOpinions, publishWork } from './library-storage.js';
import { approveJsRevision, publishJsRevision } from './revision-preflight.js';
import { activity as panel, openPdf } from './activity.js';
import { verifiedPipeline, versions } from './whiskers/versions.js';
import { approvedUpdates, documentsInUse, examDocuments, noteViewed, readPriority, setApprovedUpdates, setExamDocuments, setUpdateFolders } from './intake-order.js';
import { APPROVED_KEPT, opinionProvenance } from './whiskers/maintenance.js';
import { opinionDiagnostic } from './whiskers/second-opinion.js';
import { createMathsChecker } from './maths-check.js';
import { asideUpdates, asideVersion, isAside, opinionKey, updateKey, whileReading } from './hosted-aside.js';

// Attempts in progress, per library. A transient note is not worth a library
// save each time. An entry left behind means the tab stopped mid-update.
const attemptKey = id => 'peep-whiskers-attempts:' + id;
function readAttempts(id) {
  try { return JSON.parse(localStorage.getItem(attemptKey(id))) ?? {}; } catch { return {}; }
}
function noteAttempt(id, candidate, started) {
  const attempts = readAttempts(id), old = attempts[candidate.document_id];
  if (started) attempts[candidate.document_id] = { signature: candidate.signature,
    count: (old?.signature === candidate.signature ? old.count : 0) + 1 };
  else delete attempts[candidate.document_id];
  try { localStorage.setItem(attemptKey(id), JSON.stringify(attempts)); } catch {}
}

// A save whose outcome could not be read back (library-storage.js): it must not
// be repeated before the library is reopened.
function unknownSave(error) {
  for (let at = error; at; at = at.cause) if (at.name === 'PublicationUnknown') return true;
  return false;
}
// Minutes before updates try again after an unexpected error; the last repeats.
// A reading by new versions that gave the stored output: only noted (whiskers/reading-same.js).
const SAME_NOTE = 'Read again: nothing changed.';
const RETRY_MINUTES = [1, 5, 15, 30];

// Whether a paper's latest listed run is the current engine's, components'
// and evidence provider's (maintenance.js scan, without its glyph check).
export function currentRun(source) {
  const run = source?.runs?.at(-1);
  return run?.state === 'succeeded' && Boolean(verifiedPipeline({ importer_name: run.importer,
    configuration_json: JSON.stringify(run.configuration ?? {}), components_json: JSON.stringify(run.components ?? {}) },
  'mupdf-' + versions().dependencies['MuPDF.js']));
}

// One question paper at a time through the JS engine's guarded revision
// activation. A separate named lock prevents two tabs maintaining a library.
// busy(manual): maintenance yields (imports have work). turn: during imports,
// due() says one maintenance job may run between import documents; take()
// spends it.
export function installWhiskers({ busy, refresh, pool, visible = () => null, turn = { due: () => false, take() {} } }) {
  let bank, timer, running = false, paused = false;
  // Set after an unexpected error, until updates try again (retryAt) or
  // someone chooses to continue.
  let stalled = false, retryTimer, retryAt;
  // Such errors since the last completed update, the latest of them, and how
  // many each document met: at the second it is passed over.
  let setbacks = 0, lastSetback = '';
  const faults = new Map();
  // Set by a save with an unknown outcome. Only open() clears it.
  let mustReopen = false;
  // Name of a reverted paper; automatic updates wait while it is set.
  let reverted = '';
  // Counts of the last plan (work.js planWork).
  let counts;
  // Of the documents to read again, those requested or approved and the first of
  // the others (automatic); waiting counts all of those, failures and heldUpdates
  // are what a person is shown (work.js planWork).
  let candidates = [], waiting = 0, failures = [], heldUpdates = [], planned = false, blockedBy = '', activeName = '', activeRequested = false;
  let issue = '';
  let planKey;
  // Attempts in a row that another program's changes to the library interrupted.
  let disturbed = 0;
  // Another program holds the library's lock (Hosted). Nothing was saved and
  // no document is at fault: leave updates for a while, without stalling them.
  const libraryBusy = error => !unknownSave(error) && [error?.name, error?.cause?.name].includes('LibraryBusy');
  const busyDelay = 30000;
  let activeId;
  let extracting = false, skippable = false, interruption = '', phaseLabel = '';
  let switchSuspended = false;
  const stopped = [];
  const requests = new Map();
  const skipped = new Set();
  // Automatic readings of each document since the library was opened.
  const rereads = new Map();
  const withoutOriginal = new Set();
  const problems = new Map();
  // What this session read again, and how much of it gave the stored output.
  const tally = { read: 0, same: 0 };
  let controller;
  // checking: new versions have not been held against every document yet. unchecked:
  // which papers were read a second time is not known for all of them.
  // uncounted: how far the documents' places are filled (document-places.js), null when
  // they all are; a save that got no further is not repeated.
  // checkedLast: the last turn went to the check, so this one reads.
  let checkedLast = false;
  // For the log: when the last turn ended, and where this turn's time before its save went.
  let turnEnded = 0, turnNote = {};
  let checking = false, unchecked = false, begun = false, unbegun = 0, uncounted = null, countedFrom;
  // How far the last plan found these to be (work.js planWork, library-worker.js plan).
  let judged = null, filled;
  // The maths second opinion (whiskers/second-opinion.js): one paper at a time, in
  // a worker of its own beside updates and imports (readMaths), and saved several
  // papers together between their saves. reading: the paper being read, for Activity.
  let opinions = { candidates: [], remaining: 0 }, reading, readingMaths = false;
  // Set when the check cannot run here (no reader model) or its save failed.
  let opinionOff = '';
  const unsavedOpinions = [], opinionsDone = new Set(), opinionsSkipped = new Set(), opinionTries = new Map();
  const checker = createMathsChecker();
  // By run: a paper updated since is read again.
  const opinionSettled = c => opinionsDone.has(c.run_id) || opinionsSkipped.has(c.run_id);
  const opinionsLeft = () => Math.max(0, opinions.remaining - opinions.candidates.filter(opinionSettled).length);
  const nextOpinion = () => opinions.candidates.find(c => !opinionSettled(c) && !isAside(opinionKey(c.signature)));
  // Saved when this plan's papers are read, or every ten minutes.
  const opinionsReady = () => !opinionOff && unsavedOpinions.length > 0 &&
    (!reading && !nextOpinion() || unsavedOpinions[0].at < Date.now() - 600000);
  // Automatic updates still to make, as far as this page knows since the plan.
  const automaticLeft = () => Math.max(0, waiting - candidates.filter(c => c.automatic && skipped.has(c.document_id)).length);
  const updatesLeft = () => automaticLeft() > 0 || candidates.some(c => c.approved && !skipped.has(c.document_id));
  function render() {
    const changeBank = document.getElementById('change-bank');
    const blocksSwitch = running && (!skippable || !!interruption);
    changeBank.dataset.maintenanceBusy = blocksSwitch ? 'true' : 'false';
    changeBank.disabled = blocksSwitch || changeBank.dataset.intakeBusy === 'true';
    const queued = queuedRequests();
    const approved = candidates.filter(awaitsApproved);
    const requested = new Set([activeId, ...queued.map(job => job.id), ...approved.map(c => c.document_id)]);
    // File names in the library, as a list of held updates gives them.
    const held = heldUpdates.filter(c => !requested.has(c.document_id)).map(({ document_id, file, key, path, options }) => ({ document_id, file, key, path, options }));
    const failed = new Map([...problems].filter(([id]) => !requested.has(id)));
    for (const { document_id: id, name, message } of failures)
      if (!requested.has(id) && !failed.has(id)) failed.set(id, { name, message });
    const attention = [...failed].map(([id, { name, message }]) => ({
      key: 'update:' + id, name,
      note: faults.get(id) >= 2 && skipped.has(id) ? 'Passed over until the library is reopened: updating it stopped library updates twice. Existing questions are kept.'
        : message.startsWith(APPROVED_KEPT) ? 'Approved, but not replaced. Details say why. Existing questions are kept.'
        : /\breview\b/i.test(message) ? 'The new extraction needs review. Existing questions are kept.'
        : 'Could not update this paper. Existing questions are kept.',
      detail: message,
      actions: [{ label: 'Try again', disabled: paused, run: () => retry(id) },
        { label: 'Open PDF', run: () => openPdf(() => originalFile(id)) }],
    }));
    if (issue) attention.unshift({
      key: 'update-issue', name: mustReopen ? 'Library updates stopped' : stalled ? 'Library updates are waiting after a problem' : 'A library update needs checking',
      note: mustReopen ? 'It is not known whether the last save was completed. Reopen the library to continue.' : 'Existing questions are still available.',
      retryAt: stalled && !mustReopen ? retryAt : undefined, detail: issue,
      actions: mustReopen ? [] : [{ label: stalled ? 'Try again now' : 'Dismiss', disabled: stalled && paused, run: clearIssue }],
    });
    // A paper outside every declared scope changed: the scope is wrong (scopes.js).
    for (const { document_id, name, from, parts } of counts?.sample.wrong ?? []) attention.push({
      key: 'scope:' + document_id, name,
      note: 'Changed by an update that should not have reached it. Papers like it may need reading again: report this to the developer.',
      detail: `Changed: ${parts.join(', ')}. From: ${Object.entries(from ?? {}).map(([part, version]) => part + ' ' + version).join(', ')}.`, actions: [],
    });
    panel.report('updates', {
      now: activeName ? { key: 'update:' + activeId, name: activeName, note: phaseLabel, requested: activeRequested,
        actions: [{ label: 'Skip', disabled: !skippable || !!interruption, run: skipActive }] } : undefined,
      beside: reading && { key: 'maths:' + reading.id, name: reading.name, note: reading.note,
        actions: [{ label: 'Skip', disabled: reading.skipped, run: reading.skip }] },
      requests: queued.map((job, index) => ({ key: 'update:' + job.id, name: job.name, note: job.note, actions: [
        { label: '↑', title: `Move ${job.name} up`, disabled: !index, run: () => move(job, -1) },
        { label: '↓', title: `Move ${job.name} down`, disabled: index === queued.length - 1, run: () => move(job, 1) },
        { label: '×', title: `Remove ${job.name} from the queue`, run: () => remove(job) },
      ] })),
      remaining: reverted ? 0 : automaticLeft() - candidates.filter(c => c.automatic && requested.has(c.document_id) &&
        !skipped.has(c.document_id)).length,
      attention, attentionTotal: attention.length, approved: approved.length, held,
      // For a monitor (tools/hosted/progress.mjs).
      progress: planned ? { judged, filled, counts: counts && { expected: counts.expected, known: counts.known, unaffected: counts.unaffected }, held: held.length, read: tally.read, same: tally.same,
        maths: { left: opinionsLeft(), unsaved: unsavedOpinions.length, off: opinionOff, since: reading?.since } } : undefined,
      checking: running && !planned || checking, blocked: stalled || !!blockedBy,
      status: blockedBy || (stalled ? 'Library updates are waiting after a problem. See Needs attention.' : reverted ? `Automatic updates are off because ${reverted} was reverted.`
        : approved.length ? `Approved updates waiting: ${approved.length.toLocaleString()}.`
        : withoutOriginal.size ? `Not updated, because the original isn’t included in this library: ${withoutOriginal.size} ${withoutOriginal.size === 1 ? 'document' : 'documents'}.`
        : countsNote() || opinionOff || (opinionsLeft() ? `Maths to read a second time: ${opinionsLeft()} ${opinionsLeft() === 1 ? 'paper' : 'papers'}.` : '')),
    });
  }
  // The same counts as tools/update-preview.mjs.
  function countsNote() {
    if (!counts?.due) return '';
    const n = value => value.toLocaleString();
    return `${n(counts.due)} ${counts.due === 1 ? 'document' : 'documents'} to read again. ` +
      (counts.known ? `Expected to change: about ${n(counts.expected)} of ${n(counts.known)}${counts.unknown ? `; unknown for ${n(counts.unknown)}` : ''}. ` : 'How many will change is unknown. ') +
      (counts.unaffected ? `Older but unaffected, so not read again: ${n(counts.unaffected)}. ` : '') +
      (counts.sample.waiting || counts.sample.done ? `Safety sample: ${counts.sample.done} of ${counts.sample.done + counts.sample.waiting} read.` : '');
  }
  // A person's approval goes before automatic updates, like a request.
  const awaitsApproved = c => c.approved && c.document_id !== activeId && !skipped.has(c.document_id);
  const held = () => paused || stalled || switchSuspended;
  panel.onPause(value => {
    paused = value;
    if (paused) { pool?.releaseIdle(); render(); }
    else clearIssue();
  });
  function clearIssue() {
    if (mustReopen) return;
    clearTimeout(retryTimer);
    issue = '';
    stalled = false;
    render();
    if (!held()) schedule(0);
  }
  // An unexpected error, met while updating candidate if one was chosen. The
  // others behind it still get their turn: updates wait, then go on by themselves.
  function setback(error, candidate) {
    issue = lastSetback = error.message;
    stalled = true;
    clearTimeout(retryTimer);
    if (unknownSave(error)) {
      // The reason goes to Hosted's log; the message alone never says why.
      let root = error;
      while (root.cause) root = root.cause;
      if (root !== error) lastSetback += ` (${root.name}: ${root.message})`;
      mustReopen = true;
      return;
    }
    if (candidate) {
      const id = candidate.document_id, count = (faults.get(id) ?? 0) + 1;
      faults.set(id, count);
      if (count >= 2) {
        fail(id, candidate.name, error.message);
        skipped.add(id);
      }
    }
    const wait = RETRY_MINUTES[Math.min(setbacks++, RETRY_MINUTES.length - 1)] * 60000;
    retryAt = Date.now() + wait;
    retryTimer = setTimeout(clearIssue, wait);
  }
  function sourceById(id) {
    return bank?.partial ? bank.source(id) : bank?.documents.find(doc => doc.id === id);
  }
  async function originalFile(id) {
    const owner = bank, source = await sourceById(id);
    return source && owner.files.repositoryFile(source.path);
  }
  async function retry(id) {
    const owner = bank, source = await sourceById(id);
    if (owner !== bank) return;
    const message = source ? request(source) : 'This document is no longer in the library.';
    if (message) throw new Error(message);
  }
  function schedule(delay = 1500) {
    if (globalThis.PEEP_SERVER && !globalThis.PEEP_WORKER && !queuedRequests().length) return;
    clearTimeout(timer);
    timer = setTimeout(tick, delay);
  }
  const updated = (item) => {
    tally.read++;
    if (item.note === SAME_NOTE) tally.same++;
    panel.finish(item, 'updated');
  };
  const answersNote = saved => saved.summary?.same ? SAME_NOTE : `Answers updated (${saved.summary?.entries ?? 0} groups, ${saved.summary?.linked ?? 0} linked).`;
  // followers: the next documents already read, saved with this one (tick).
  async function run(candidate, slot, followers) {
    activeId = candidate.document_id;
    activeName = candidate.name;
    phaseLabel = 'Preparing';
    render();
    let stage = 'Checking the saved document';
    try {
      const source = await sourceById(candidate.document_id);
      if (!source || source.sha256 !== candidate.sha256) throw new Error('This document changed. Refresh the catalogue and try again.');
      if (slot?.ready) {
        phaseLabel = 'Waiting for PDF preparation';
        render();
        timingStage("waitPDF");
        await slot.ready;
        detail({ ahead: slot.prepMs });
        if (slot.timedOut) throw slot.timedOut;
      }
      timingStage("original");
      if (candidate.kind === 'mark_scheme') {
        // A scheme reading is short and not abortable; it is not skippable.
        stage = 'Reading and saving the mark scheme';
        phaseLabel = 'Reading marking information';
        render();
        const file = await bank.files.repositoryFile(candidate.path);
        if (!file) throw new Error('The original isn’t included in this library.');
        const saved = await publishSchemeExtraction(bank, source, file, slot, followers);
        problems.delete(candidate.document_id);
        updated({ key: 'update:' + candidate.document_id, name: candidate.name,
          note: answersNote(saved) });
        try { timingStage("refresh"); await refresh(true); }
        catch (error) { issue = 'Saved. Reopen the library to refresh the view. ' + error.message; }
        return;
      }
      skippable = true;
      stage = 'Extracting and saving the question paper';
      phaseLabel = 'Extracting and saving questions';
      render();
      controller = new AbortController();
      extracting = true;
      let saved;
      try {
        saved = await (candidate.approved ? approveJsRevision : publishJsRevision)(bank, { ...source, kind: 'question_paper', path: candidate.path,
          size: candidate.size }, candidate.options, controller.signal, visible, slot?.client, followers);
      } finally { extracting = false; controller = undefined; }
      skippable = false;
      interruption = '';
      problems.delete(candidate.document_id);
      updated({ key: 'update:' + candidate.document_id, name: candidate.name, note: candidate.approved ? 'Approved update saved.' : saved.same ? SAME_NOTE : 'Questions updated.' });
      if (saved.warning) issue = saved.warning;
      try { timingStage("refresh"); await refresh(true); }
      catch (error) { issue = 'Saved. Reopen the library to refresh the view. ' + error.message; }
    } catch (error) {
      const name = error.name && error.name !== 'Error' ? `${error.name}: ` : '';
      throw new Error(`${candidate.approved ? APPROVED_KEPT : stage}: ${name}${error.message}`, { cause: error });
    }
  }
  function fail(id, name, message) {
    requests.delete(id);
    problems.set(id, { name, message });
  }
  function settle(id, name, note, outcome) {
    requests.delete(id);
    panel.finish({ key: 'update:' + id, name, note }, outcome);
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
  function remove(job) {
    if (job.state !== 'Queued') return;
    skipped.add(job.id);
    requests.delete(job.id);
    render();
  }
  function skipActive() {
    if (!skippable || interruption) return;
    skipped.add(activeId);
    interruption = 'skip';
    phaseLabel = 'Skipping document';
    if (extracting) controller?.abort();
    render();
  }
  // How many automatic updates a plan names. More while none of those named has its original.
  const AHEAD = 60;
  let ahead = AHEAD;
  async function plan(jobs = []) {
    const file = await bank.dbHandle.getFile();
    const ids = jobs.map(job => job.id);
    // How many papers to name for a second reading: those passed over do not take the place of others.
    const wantOpinions = opinionOff ? 0 : 12 + opinionsSkipped.size;
    const signature = () => JSON.stringify([file.size, file.lastModified, ids, readPriority(bank.id), documentsInUse(), wantOpinions, asideVersion(), approvedUpdates()]);
    if (!ids.length && signature() === planKey) return candidates;
    const result = await bank.plan(file, { requested: ids, attempts: readAttempts(bank.id), priority: readPriority(bank.id), viewed: documentsInUse(), opinions: wantOpinions,
      approved: approvedUpdates(), skipped: [...skipped], aside: asideUpdates(), limit: ahead });
    reverted = result.reverted;
    counts = result.counts;
    opinions = result.opinions ?? { candidates: [], remaining: 0 };
    planKey = ids.length ? undefined : signature();
    ({ waiting, failures, held: heldUpdates, checking, unchecked, begun, uncounted, judged, filled } = result);
    if (result.folders) setUpdateFolders(result.folders);
    return result.candidates;
  }
  // Papers read ahead whose reading gave the stored output, noted in one save.
  // False when another program holds or changed the library: they are read again.
  async function saveSame(found, planMs, lock) {
    phaseLabel = 'Noting papers read again without change';
    render();
    beginJob('update paper', `${found.length} unchanged`, { lock }, planMs);
    let saved = false;
    try {
      // quiet: how long the save waited for the readers' questions to end.
      let quiet = 0;
      const kept = new Set(await publishSame(bank, found.map(({ note }) => note), async () => {
        const since = performance.now();
        try { return await pool.quiet(); } finally { quiet = Math.round(performance.now() - since); }
      }, detail));
      saved = true;
      for (const { candidate } of found) {
        // Noted or not, three times is enough: it waits for the library to be reopened.
        const count = (rereads.get(candidate.document_id) ?? 0) + 1;
        rereads.set(candidate.document_id, count);
        if (count >= 3) skipped.add(candidate.document_id);
        if (!kept.has(candidate.document_id)) continue;
        problems.delete(candidate.document_id);
        pool.saved();
        updated({ key: 'update:' + candidate.document_id, name: candidate.name, note: SAME_NOTE });
      }
      detail({ papers: kept.size, waiting: pool.differing.length, quiet, ...turnNote, compared: `${pool.compared.same} same, ${pool.compared.differs} differ, ${pool.compared.failed} failed, ${pool.compared.again} again` });
    } catch (error) {
      if (unknownSave(error)) throw error;
      if (!(libraryBusy(error) || error.cause?.name === 'LibraryChanged')) throw error;
      return false;
    } finally {
      planKey = undefined;
      endJob(saved ? 'saved' : 'not saved');
    }
    return true;
  }
  // The second readings made so far, in one save. False when another program
  // holds or changed the library: they are kept for the next try.
  async function saveOpinions(planMs, lock) {
    const entries = unsavedOpinions.slice();
    phaseLabel = 'Saving the second readings';
    render();
    beginJob('second readings', `${entries.length} ${entries.length === 1 ? 'paper' : 'papers'}`, { lock }, planMs);
    let saved = false;
    try {
      await publishSecondOpinions(bank, entries);
      saved = true;
      unsavedOpinions.splice(0, entries.length);
    } catch (error) {
      if (unknownSave(error)) throw error;
      if (libraryBusy(error) || error.cause?.name === 'LibraryChanged') return false;
      // The check is an extra: its failure never stops updates.
      opinionOff = 'Maths second reading stopped: ' + error.message;
    } finally {
      planKey = undefined;
      endJob(saved ? 'saved' : 'not saved');
    }
    return true;
  }
  // A save that only judges further what waits.
  async function advance(planMs, lock) {
    // Begun twice and still not there: wait, as after any other error.
    if (begun) unbegun = 0;
    else if (unbegun++ >= 2) { unbegun = 0; throw new Error('The list of documents to update could not be made.'); }
    beginJob('find updates', bank.name ?? '', { lock }, planMs);
    planKey = undefined;
    let saved = false;
    try { await publishWork(bank); saved = true; }
    finally { endJob(saved ? 'saved' : 'not saved'); }
  }
  // Papers' maths read a second time, one after another, while updates and imports
  // go on: it holds neither their lock nor their workers, and its save is made by
  // tick. A pause or another library ends the paper being read; it stays waiting.
  async function readMaths() {
    // On Hosted only the importer reads, as it alone updates.
    if (readingMaths || globalThis.PEEP_SERVER && !globalThis.PEEP_WORKER) return;
    const library = bank;
    const goesOn = () => bank === library && planned && !held() && !reverted && !opinionOff;
    if (!goesOn() || !nextOpinion() && !unsavedOpinions.length) return;
    readingMaths = true;
    try {
      // One tab at a time, until what it read is saved: another would read the same papers.
      await navigator.locks.request('peep-maths:' + library.id, { ifAvailable: true }, async lock => {
        if (!lock) return;
        while (goesOn()) {
          const candidate = nextOpinion();
          let wait = 0;
          if (candidate) {
            wait = await readOpinion(library, candidate);
            if (bank === library && opinionsReady() && !held()) schedule(0);
          // What was read waits for its save, then the next papers for the plan after it.
          } else if (unsavedOpinions.length || planKey === undefined) wait = 2000;
          else break;
          if (wait) await new Promise(resolve => setTimeout(resolve, wait));
        }
      });
    } catch (error) {
      if (bank === library) opinionOff = 'Maths second reading stopped: ' + error.message;
    } finally {
      readingMaths = false;
      checker.release();
      render();
      // The library opened meanwhile found this one still ending.
      if (bank !== library) void readMaths();
    }
  }
  // Returns how long to wait before the next paper.
  async function readOpinion(library, candidate) {
    const job = reading = { id: candidate.document_id, name: candidate.name, note: 'Reading the maths a second time', since: Date.now(), skipped: false,
      skip() { job.skipped = true; opinionsSkipped.add(candidate.run_id); render(); } };
    const ended = () => bank !== library || paused || switchSuspended || mustReopen || job.skipped;
    let watch;
    render();
    try {
      if (!await library.files.hasOriginal(candidate.path)) { opinionsSkipped.add(candidate.run_id); return 0; }
      const file = await library.files.repositoryFile(candidate.path);
      const data = new Uint8Array(await file.arrayBuffer());
      const input = await library.opinionInput(await library.dbHandle.getFile(), candidate);
      if (ended()) return 0;
      // Watched by the clock, not by the formula: one can take many seconds.
      watch = setInterval(() => { if (ended()) checker.stop(); }, 250);
      let result;
      try {
        result = await whileReading(opinionKey(candidate.signature), candidate.name, () =>
          checker.check({ data, questions: input.questions, spans: input.spans }, (done, total) => {
            job.note = `Reading the maths a second time (${done + 1} of ${total})`;
            render();
          }));
      } catch (error) {
        if (error.host) throw error;
        result = { error: error.message };
      }
      if (ended()) return 0;
      if (result === null) {
        opinionOff = 'Maths is not read a second time here: no reader model is installed.';
        return 0;
      }
      if (result.stopped) return 0;
      const revisions = new Map(input.questions.map(question => [question.id, question.revision]));
      unsavedOpinions.push({ run_id: candidate.run_id, at: Date.now(), diagnostic: opinionDiagnostic(result.error ? result
        : { ...result, questions: result.questions.map(question => ({ ...question, revision: revisions.get(question.question) })) },
      opinionProvenance(candidate.signature)) });
      opinionsDone.add(candidate.run_id);
      const marked = (result.questions ?? []).filter(question => question.flags.some(flag => flag.status !== 'slight')).length;
      panel.finish({ key: 'maths:' + candidate.document_id, name: candidate.name, note: result.error ? 'The maths could not be read a second time.'
        : marked ? `Maths to check in ${marked} ${marked === 1 ? 'question' : 'questions'}.` : 'Maths read the same a second time.' }, 'maths checked');
      return 0;
    } catch (error) {
      if (bank !== library) return 0;
      if (libraryBusy(error)) return busyDelay;
      if (error.host) { opinionOff = 'Maths second reading stopped: ' + error.message; return 0; }
      // The paper or the library could not be read just now, for example while it
      // was saved. Three times is enough until the library is opened again.
      const tries = (opinionTries.get(candidate.run_id) ?? 0) + 1;
      opinionTries.set(candidate.run_id, tries);
      if (tries >= 3) {
        opinionsSkipped.add(candidate.run_id);
        console.warn(`${candidate.name}: its maths was not read a second time. ${error.message}`);
      }
      return 2000;
    } finally {
      clearInterval(watch);
      if (reading === job) reading = undefined;
      render();
    }
  }
  async function tick() {
    if (running || !bank?.dbHandle || held()) return;
    running = true;
    let replan = false, completed = false, locked = false, noted = false, updating;
    const started = performance.now();
    turnNote = { idle: turnEnded ? Math.round(started - turnEnded) : 0 };
    phaseLabel = queuedRequests().length ? 'Waiting for the current document' : '';
    render();
    try {
      if (await bank.handle.queryPermission({ mode: 'readwrite' }) !== 'granted') {
        blockedBy = 'Peep needs write access to update this library.';
        return;
      }
      // Join the same FIFO document lock as intake. An explicit request
      // gets the next safe boundary, even during a long streaming import.
      const manual = queuedRequests().length > 0 || candidates.some(awaitsApproved);
      // A due turn queues for the lock like a request: after the current
      // import document, before the next.
      const due = !manual && turn.due();
      await withHostedWriter(bank, () => navigator.locks.request('peep-whiskers:' + bank.id, { ifAvailable: !manual && !due }, async lock => {
        // A hosted viewer leaves updates to the server importer; another viewer tab is not a conflict.
        if (!lock) { blockedBy = globalThis.PEEP_SERVER ? '' : 'Another tab is updating this library.'; return; }
        blockedBy = '';
        if (busy(manual || due)) return;
        const jobs = queuedRequests();
        phaseLabel = jobs.length ? 'Checking requested documents' : 'Checking library';
        render();
        const planning = performance.now();
        candidates = await plan(jobs);
        const planMs = performance.now() - planning;
        planned = true;
        if (jobs.length !== queuedRequests().length || jobs.some((job, i) => queuedRequests()[i] !== job)) {
          replan = true;
          return;
        }
        if (held()) return;
        if (busy(manual || due)) return;
        if (due) turn.take();
        // New versions are held against the whole library in slices, in turn with the
        // reading of what is already known to wait: a new version never stops that
        // (roadmap/growth.md, Part E). What a person asked for does not wait either.
        if (checking && !jobs.length && !candidates.some(awaitsApproved) && !held()) {
          const waits = candidates.some(candidate => candidate.automatic && !skipped.has(candidate.document_id));
          if (!waits || !checkedLast) {
            checkedLast = true;
            phaseLabel = 'Finding documents to update';
            render();
            await advance(planMs, planning - started);
            replan = true;
            return;
          }
          checkedLast = false;
        }
        // What the pool read ahead and found unchanged is noted in one save; its
        // workers go on with the plan meanwhile.
        if (pool && !jobs.length && !reverted && !candidates.some(awaitsApproved)) {
          const fed = candidates.filter(candidate => candidate.automatic && !candidate.approved && !skipped.has(candidate.document_id));
          // During imports too all workers but one read ahead: the updates' turns are few then, and each notes what it can.
          await pool.feed(bank, fed, Infinity);
          turnNote.read = pool.read;
          // The first is waited for: unchanged, it is noted here with the others
          // ready, and only one that differs goes on to a save of its own.
          if (fed.length && !pool.notes) {
            phaseLabel = 'Reading ahead';
            render();
            const waited = performance.now();
            await Promise.resolve(pool.settle(fed[0].document_id)).catch(() => {});
            await pool.settleAll(3000);
            const comparing = performance.now();
            phaseLabel = 'Comparing with the stored readings';
            render();
            await pool.compare(bank);
            Object.assign(turnNote, { wait: Math.round(comparing - waited), comparing: Math.round(performance.now() - comparing) });
          } else if (pool.left) await pool.compare(bank);
          // Papers that differ hold their workers until saved: with three waiting, this turn is theirs.
          let found = pool.differing.length >= 3 ? [] : pool.takeNotes();
          if (found.length) {
            if (await saveSame(found, planMs, planning - started)) replan = noted = true;
            else locked = true;
            // The readers went on during that save: what they found unchanged is noted
            // in this turn too, round after round.
            // Not while an import or a person waits, and not past half a minute.
            const until = performance.now() + 30000;
            for (let round = 2; !locked && pool.queue.length && !held() && !interruption && !queuedRequests().length && !busy(false) && performance.now() < until; round++) {
              turnNote = { round, read: pool.read };
              const waited = performance.now();
              phaseLabel = 'Reading ahead';
              render();
              // The readers ask by themselves (hosted-maintenance.js): the saver only waits for a few notes.
              await pool.gather(4, 3000);
              turnNote.wait = Math.round(performance.now() - waited);
              found = pool.differing.length >= 3 ? [] : pool.takeNotes();
              if (!found.length) break;
              if (!await saveSame(found, 0, 0)) locked = true;
            }
            return;
          }
        }
        // Between two updates, and as a due turn between imports.
        if (opinionsReady() && !jobs.length && !candidates.some(awaitsApproved)) {
          if (await saveOpinions(planMs, planning - started)) replan = true;
          else locked = true;
          return;
        }
        const byId = new Map(candidates.map(candidate => [candidate.document_id, candidate]));
        const pending = new Map();
        for (const job of jobs) {
          if (requests.get(job.id) !== job || job.state !== 'Queued') continue;
          const target = byId.get(job.id);
          if (target?.sha256 !== job.sha256) {
            fail(job.id, job.name, 'Document changed or is unavailable.');
            continue;
          }
          if (target.run_id !== job.runId) {
            settle(job.id, job.name, 'Already updated while it was queued.', 'updated');
            continue;
          }
          pending.set(job.id, job);
        }
        let candidate;
        let request = pending.values().next().value;
        if (request) candidate = byId.get(request.id);
        // One already read ahead and found to differ goes first: the others like it join its save.
        else if (!reverted) candidate = pool?.differing.map(id => byId.get(id)).find(c => c && !c.manual && !skipped.has(c.document_id));
        // A paper whose original is not in the folder (an exported library may
        // leave originals out) cannot be read again: passed over, not failed.
        while (!reverted && !candidate) {
          for (const c of candidates) {
            if (c.manual || skipped.has(c.document_id) || pool?.isNoted(c.document_id)) continue;
            if (await bank.files.hasOriginal(c.path)) { candidate = c; break; }
            skipped.add(c.document_id);
            withoutOriginal.add(c.document_id);
          }
          if (candidate || pool?.notes || !automaticLeft() || held()) break;
          ahead = Math.min(ahead * 4, 3200);
          planKey = undefined;
          candidates = await plan();
        }
        ahead = AHEAD;
        if (!candidate) {
          // All that is planned was read ahead without change: the next turn notes it.
          if (pool?.notes) { replan = true; return; }
          pool?.releaseIdle();
          const counting = uncounted !== null && uncounted !== countedFrom;
          if ((unchecked && !opinionOff || counting) && !jobs.length && !held()) {
            countedFrom = uncounted;
            await advance(planMs, planning - started);
            replan = true;
          }
          return;
        }
        if (request) request.state = 'Running';
        activeRequested = Boolean(request || candidate.approved);
        updating = candidate;
        const { id } = bank;
        beginJob(candidate.kind === "mark_scheme" ? "update scheme" : "update paper", candidate.name,
          { lock: planning - started }, planMs);
        try {
          planKey = undefined;
          noteAttempt(id, candidate, true);
          // Only look ahead at eligible automatic jobs. A new plan always
          // decides the next activation; never reuse database changes.
          let slot, followers;
          const group = [], next = [];
          if (candidate.approved) pool?.releaseIdle();
          else if (pool) {
            const limit = Math.min(pool.clients.length - 1, busy(false) ? 1 : Infinity);
            if (!reverted && limit) for (const item of candidates) {
              if (item === candidate || item.manual || skipped.has(item.document_id) || pool.isNoted(item.document_id)) continue;
              if (!await bank.files.hasOriginal(item.path)) continue;
              next.push(item);
              if (next.length === limit) break;
            }
            slot = pool.take(bank, candidate, next);
            detail({ worker: slot.warm ? "warm" : "cold", ...turnNote, compared: `${pool.compared.same} same, ${pool.compared.differs} differ, ${pool.compared.failed} failed, ${pool.compared.again} again`,
              ...(pool.compared.error && { compareError: pool.compared.error }) });
            // Documents read meanwhile join this save, as long as nobody waits
            // for the library. Each frees its worker for the next in the plan.
            const library = bank, planned = new Set([candidate, ...next]);
            const further = reverted || busy(false) ? [] : candidates.filter(c => !planned.has(c) && !c.manual && !skipped.has(c.document_id));
            if (!request && !reverted) followers = async () => {
              if (held() || interruption || queuedRequests().length || bank !== library) return;
              const joined = pool.join(candidate.kind);
              if (!joined) return;
              const { document_id, sha256, path, size, options } = joined.candidate;
              const joining = async () => {
                while (further.length && !held() && !interruption) {
                  const c = further.shift();
                  if (await library.files.hasOriginal(c.path)) return void pool.readAhead(library, c);
                }
              };
              const follower = { slot: joined, client: joined.client, options, joined: () => { pool.returned(joined); refills.push(joining()); } };
              const source = await sourceById(document_id);
              if (source?.sha256 !== sha256) return;
              if (joined.candidate.kind === 'mark_scheme') {
                const file = await library.files.repositoryFile(path);
                if (!file) return;
                Object.assign(follower, { source, file });
              } else follower.source = { ...source, kind: 'question_paper', path, size };
              group.push(follower);
              return follower;
            };
          }
          const refills = [];
          try { await whileReading(updateKey(candidate.sha256), candidate.name, () => run(candidate, slot, followers)); }
          finally { await Promise.all(refills); }
          completed = true;
          candidate.approved = false;
          disturbed = setbacks = 0;
          faults.delete(candidate.document_id);
          // Still due after three automatic readings: reading it again settles
          // nothing, and it would keep its place before every other document.
          const reread = candidate => {
            const count = (rereads.get(candidate.document_id) ?? 0) + 1;
            rereads.set(candidate.document_id, count);
            if (count >= 3) {
              skipped.add(candidate.document_id);
              console.warn(`${candidate.name} was read again ${count} times and is left until the library is reopened.`);
            }
          };
          if (!request) reread(candidate);
          for (const { saved, slot: { candidate: follower } } of group) {
            // One left out of the save is planned again.
            if (!saved) continue;
            problems.delete(follower.document_id);
            pool.saved();
            reread(follower);
            updated({ key: 'update:' + follower.document_id, name: follower.name,
              note: saved.same ? SAME_NOTE : follower.kind === 'mark_scheme' ? answersNote(saved) : 'Questions updated.' });
          }
          noteAttempt(id, candidate, false);
          if (request) requests.delete(request.id);
        } catch (error) {
          skippable = false;
          if (unknownSave(error)) {
            interruption = '';
            noteAttempt(id, candidate, false);
            if (request) request.state = 'Queued';
            throw error;
          }
          if (interruption) {
            const reason = interruption;
            interruption = '';
            if (reason === 'skip') settle(candidate.document_id, candidate.name, 'Skipped until the library is reopened.', 'skipped');
            else if (request) {
              request.state = 'Queued';
              requests.delete(request.id);
              requests.set(request.id, request);
            }
            // A deliberate stop is not a crash or a failed attempt.
            noteAttempt(id, candidate, false);
            if (reason === 'switch') return;
          } else if (libraryBusy(error)) {
            locked = true;
            noteAttempt(id, candidate, false);
            if (request) request.state = 'Queued';
          } else if (error.cause?.name === 'LibraryChanged' && ++disturbed < 4) {
            // Another program, such as a sync client, touched the library.
            noteAttempt(id, candidate, false);
            if (request) request.state = 'Queued';
          } else if (error.cause?.name === 'LibraryChanged') {
            noteAttempt(id, candidate, false);
            if (request) request.state = 'Queued';
            disturbed = 0;
            throw error;
          } else {
            fail(candidate.document_id, candidate.name, error.message);
            timingStage("recordFailure");
            // Unrecorded, the document is planned again and records it then.
            try { await publishMaintenanceFailure(bank, candidate, error.message); }
            catch (failure) {
              if (!libraryBusy(failure)) throw failure;
              locked = true;
            }
            noteAttempt(id, candidate, false);
          }
        } finally {
          pool?.finish(completed);
          endJob(completed ? "saved" : "not updated");
        }
        // Replan once on the next tick, with the latest manual requests.
        replan = true;
      }));
    } catch (error) {
      if (libraryBusy(error)) locked = true;
      else setback(error, updating);
    } finally {
      if (locked) blockedBy = 'Another program is using this library. Updates will continue shortly.';
      running = false;
      turnEnded = performance.now();
      skippable = false;
      activeId = undefined;
      activeName = '';
      activeRequested = false;
      phaseLabel = '';
      render();
      for (const resolve of stopped.splice(0)) resolve();
      const pending = queuedRequests().length || !reverted && updatesLeft();
      if (held()) pool?.releaseIdle();
      else {
        // A completed Hosted update can advance immediately. Keep the normal
        // backoff for contention, failures, idle checks and competing intake.
        const advance = pool && (completed || noted) && pending && !busy(false);
        schedule(locked ? busyDelay : advance || (replan && queuedRequests().length) ? 0 : replan || pending ? 1500 : 15000);
        void readMaths();
      }
    }
  }
  function request(source) {
    // In paged mode the panel already fetched this document. The planner
    // checks the requested hash and run against the current bank before use.
    const current = bank?.partial ? source : bank?.documents.find(doc => doc.id === source.id && doc.sha256 === source.sha256);
    if (!bank?.dbHandle || !current) {
      return 'Refresh the catalogue and reopen the document before requesting an extraction.';
    }
    if (source.id === activeId) return 'Extraction is already running. See Activity for progress.';
    if (queuedRequests().some(job => job.id === source.id)) return '';
    skipped.delete(source.id);
    withoutOriginal.delete(source.id);
    problems.delete(source.id);
    requests.set(source.id, { id: source.id, name: source.name, sha256: source.sha256,
      runId: current.runs?.at(-1)?.id ?? null, state: 'Queued', note: 'Requested by you' });
    render();
    if (!running && !held()) schedule(0);
    return '';
  }
  render();
  return {
    open(next) {
      clearTimeout(timer);
      if (!globalThis.PEEP_WORKER) setApprovedUpdates([]);
      controller?.abort();
      pool?.releaseIdle();
      bank = next; paused = stalled = planned = mustReopen = false; candidates = []; waiting = 0; failures = []; heldUpdates = [];
      clearTimeout(retryTimer);
      setbacks = 0; lastSetback = ''; faults.clear();
      switchSuspended = false;
      reverted = '';
      counts = undefined;
      planKey = undefined;
      requests.clear(); problems.clear();
      skipped.clear(); rereads.clear(); withoutOriginal.clear(); interruption = '';
      issue = ''; blockedBy = '';
      opinions = { candidates: [], remaining: 0 }; opinionOff = ''; reading = undefined;
      unsavedOpinions.length = 0; opinionsDone.clear(); opinionsSkipped.clear(); opinionTries.clear();
      checking = unchecked = false;
      uncounted = null;
      judged = null;
      filled = undefined;
      countedFrom = undefined;
      render(); schedule(0);
    },
    request,
    // Held updates to save although held (held-updates.js); an empty list
    // withdraws those still waiting.
    approve(keys) {
      setApprovedUpdates(keys.length ? [...new Set([...keys, ...approvedUpdates()])] : []);
      planKey = undefined;
      if (!running && !held()) schedule(0);
    },
    observe(question, source) {
      source ??= bank?.documents?.find(d => d.sha256 === question.original);
      const sha256 = source?.sha256 ?? question?.original;
      if (!sha256) return;
      noteViewed(sha256);
      if (hostedViewer && !sharedViewer && bank?.handle?.path != null) void hostedRequest('jobs', bank.handle.path,
        { method: 'POST', body: JSON.stringify({ action: 'viewed', sha256 }) }).catch(() => {});
    },
    // The original papers (sha256) of the exam being made.
    observeExam(list) {
      const next = [...new Set(list)].slice(0, 100);
      if (JSON.stringify(next) === JSON.stringify(examDocuments())) return;
      setExamDocuments(next);
      if (hostedViewer && !sharedViewer && bank?.handle?.path != null) void hostedRequest('jobs', bank.handle.path,
        { method: 'POST', body: JSON.stringify({ action: 'exam', documents: next }) }).catch(() => {});
    },
    canSwitch: () => !running || (skippable && !interruption),
    // Stops background work at a safe point: an extraction is abandoned and
    // stays due, a save in progress finishes first.
    async prepareSwitch(label = 'Stopping before changing library') {
      pool?.releaseIdle();
      if (!running) return;
      switchSuspended = true;
      interruption = 'switch';
      phaseLabel = label;
      if (extracting) controller?.abort();
      render();
      await new Promise(resolve => stopped.push(resolve));
    },
    resumeAfterSwitch() {
      if (!switchSuspended) return;
      switchSuspended = false;
      render();
      if (!held()) schedule(0);
    },
    isBusy: () => running,
    // Hosted's importer: why its library must be opened anew, which its server
    // does; also after three tries in a row that failed. Empty otherwise.
    reopenReason: () => mustReopen || setbacks > 3 ? 'Library updates: ' + lastSetback : '',
  };
}
