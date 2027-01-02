import { maintenancePool } from "./hosted-maintenance.js";
import { ASIDE_MESSAGE, engineId, importKey, isAside, readingSnapshot, setAside, whileReading } from "./hosted-aside.js";
import { beginJob, endJob, measuredStage, timingReports, stage } from "./hosted-performance.js";
import { pathParts } from "./bank-files.js";
import { hostedViewer, sharedViewer, request } from "./server-files.js";
import { openIntake, SchemeQueue } from "./intake-queue.js";
import { ExtractionClient } from "./extraction-client.js";
import { developerMode } from "./development-engine.js";
import { databaseWriting, publicationStage, prepareSchemeAhead, publishInitialJsAppend, publishMaterialIntake, publishSchemeIntake, publishSharedOriginal } from "./library-storage.js";
import { copyToImport, importEntries } from "./peep-folders.js";
import { buildImportTree, renderImportTree, renderWaiting } from "./import-tree.js";
import { addPriority, approvedUpdates, examDocuments, newestFirst, priorityChanges, prioritisedOrder, readPriority, setApprovedUpdates, setExamDocuments, setPriority, setViewed, updateFolders, viewedDocuments } from "./intake-order.js";
import { activity, openPdf, pdfNameLink } from "./activity.js";
import { failureStands, versions } from "./whiskers/versions.js";
import { boardIdentificationStamp } from "./whiskers/board-identification.js";
import { createImportViewer } from "./intake-viewer.js";
import { alreadyHasSource, catalogueRecord, category, confirmedRecording, prepareReview, recordingClaim,
  sharedOriginal, supportedMaterial, supportedPaper, supportedScheme, waitsFor } from "./intake-review.js";
import { setAside as moveToRejected } from "./set-aside.js";
import { isArchive, takeOut } from "./open-archives.js";
import { unusable, webFolders } from "./unusable-files.js";
import { groupWaiting, waitingText } from "./waiting-reasons.js";
import { isReading, isTags, readingIntake } from "./syllabus-intake.js";
import { recordingCheck } from "./recording-check.js";
import { button, digest, element, paperKey } from "./ui.js";
import { hasPapers } from "./whiskers/served-papers.js";
const $ = (id) => document.getElementById(id);
const phases = {
  ready: "Extraction engine ready",
  classifying: "Reading document identity",
  extracting: "Extracting document",
  serializing: "Preparing structured results",
};

// readingSaved: called when syllabus readings of the import folder were saved;
// resolves once a page that shows them has read them.
// The files the Hosted importer has checked, kept by the server (tools/hosted/checked-files.mjs).
const keptChecks = {
  read: async () => (await (await request("checked")).text()).split("\n").filter(Boolean).map(line => JSON.parse(line)),
  write: (rows, removed) => request("checked", "", { method: "POST", body: JSON.stringify({ rows, removed }) }),
};

export function installImport({ bank: getBank, existing, refresh, reload, openActivity, showPaper, showSources, blocked, maintenanceActive = () => false, maintenanceReopen = () => "", readingSaved = () => {} }) {
  // reopenReason: the document and message that stopped the import, reported
  // by Hosted's importer so its server can log why it needed a reopen.
  let appendController, reopenRequired = false, reopenReason;
  const dialog = $("import-dialog");
  const problems = new Map();
  let entries = [];
  let review = [];
  let options;
  // A streamed publication is still part of its check: read-ahead may be
  // running and the library must stay busy between successive batches.
  let phase = "idle";
  const isBusy = () => phase !== "idle";
  const isPublishing = () => phase === "import" || phase === "stream-import";
  const isStreaming = () => phase === "stream" || phase === "background-stream" || phase === "stream-import";
  const isChecking = () => phase === "review" || phase === "background-review" || isStreaming();
  let discoveryWalks = false;
  // Recordings Hosted heard and matched, by path: they need not wait for the
  // walk to reach their folder (tools/hosted/listener.mjs).
  const matched = new Map();
  // Newest exam first over the whole import folder. Threshold sheets take
  // seconds and every year of them makes the history, so they come before the papers.
  // Syllabus readings are not documents: they have turns of their own.
  const discover = (bank, known = () => false) => importEntries(bank, () => { incomplete = true; },
    path => readings.claims(path) || known(path), /_gt\.pdf$/i, () => interrupted);
  const checkBatchSize = 16;
  let interrupted = false;
  // The extraction worker could not start (Peep not being served, a module that
  // does not load). That says nothing about a document: stop the scan without
  // recording verdicts, and let the folder check retry on its backoff. A
  // library another program keeps locked (LibraryBusy) stops it the same way.
  let hostFault;
  const workerLoadMessage = "Extraction worker failed to load.";
  function stopForHostFault(error) {
    hostFault ??= error;
    interrupted = true;
  }
  let active;
  // The import batch in progress, for the folder tree's order of what comes next.
  let upcoming = [], batchAt = 0;
  // Starts extracting the paper that will next use the slot of the job at this place.
  let refill = () => {};
  let preferredScheme;
  let pendingCopy;
  let timer;
  let paused = false;
  // scanned: the last folder scan finished, so its summary is complete.
  let fingerprint, scanned = false, skipping = false, needsReview = 0;
  let databaseStamp;
  let inventory, discovery, incomplete = false;
  let restored = 0;
  let lastCheckPaint = 0;
  let batchSize = 0, done = 0, failed = 0, skipped = 0, started = 0;
  // Documents finished since the page opened, across batches.
  let finished = 0;
  let warning = "";
  const cacheWarning = () => { warning = "This browser cannot remember checked files, so each visit rechecks the folder."; };
  async function checkpoint(items, removed = []) {
    if (!inventory || (!items.length && !removed.length)) return;
    const rows = items.map(item => item.record).filter(Boolean);
    try { await inventory.write(rows, removed); }
    catch { cacheWarning(); }
  }
  const readings = readingIntake({ getBank, rows: () => inventory?.rows, remember: checkpoint, looked: showReadings,
    stopped: () => phase === "reset" });
  let importRequested = false;
  let identified = 0, checkFailures = 0, omitted = 0;
  let completed = 0;
  let total = 0;
  let failures = 0;
  const inspections = new Map();
  const engineStamp = JSON.stringify(versions().components);
  const stamp = (file) => JSON.stringify([file.size, file.lastModified]);
  // Hosted: a file's name in the server's record of files in flight (hosted-aside.js),
  // and the files being checked now.
  const asideKey = (item) => importKey(item.path, stamp(item.file));
  const readImport = (item, read) => whileReading(asideKey(item), item.path, read);
  // Other boards' identification revisions (IB, later AP, Pearson...) stay outside
  // the queue's runtime stamp so that they never re-check Cambridge files: a saved
  // check of a file not verified as Cambridge is reused only while every board's
  // revision is unchanged (whiskers/board-identification.js).
  const boardsCurrent = (record) => record.boards === boardIdentificationStamp ||
    ((record.classification?.board ?? "Cambridge") === "Cambridge" && record.classification?.validation?.state === "verified");

  function reportCheck(message) {
    if ($("import-status").textContent !== message) $("import-status").textContent = $("import-status").title = message;
    const progress = $("import-progress");
    progress.hidden = !isChecking() && phase !== "scan";
    progress.max = Math.max(total, 1);
    if (isChecking() && total && !discovery) progress.value = completed;
    else progress.removeAttribute("value");
    reportActivity();
  }

  let generation = 0, remoteState;
  const viewer = createImportViewer({ getBank, reload, readingSaved, show(state) {
    remoteState = state;
    showRemote();
  } });
  const { remote } = viewer;
  // Hosted: the importer reports its priority and waiting folders; choices are sent back to it.
  function showRemote() {
    if (!remoteState) return;
    const recordings = remoteState.recordings ?? [];
    showRemoteRecordings(recordings);
    const reported = remoteState?.hostedPriority;
    const waiting = recordings.slice(0, 20).map((item) => ({ key: "confirm:" + item.path, name: item.path, note: item.message,
      actions: [{ label: "Confirm", run: () => remote("confirm", [{ path: item.path, sha256: item.sha256 }]) },
        { label: "Check", run: () => { openActivity(false); recordingsToCheck.open(item.path); } }] }));
    // Files the server set aside after the importer stopped twice while reading them.
    const aside = (remoteState.aside ?? []).map((file) => ({ key: "aside:" + file.key, name: file.name, note: ASIDE_MESSAGE,
      actions: [{ label: "Try again", run: () => remote("retry", file.key) }] }));
    activity.remote(remoteState, reported && priorityRowsFor(reported.chosen, reported.pending, (list) => {
      reported.chosen = list;
      showRemote();
      void remote("priority", list);
    }), [...aside, ...waiting], aside.length + recordings.length);
  }
  const recordingsToCheck = recordingCheck({
    audio: (item) => item.file ?? waitingFile(item.path),
    original: (path) => getBank().files.repositoryFile(path),
    confirm: (items) => hostedViewer ? remote("confirm", items.map(({ path, sha256 }) => ({ path, sha256 })))
      : confirmRecordings(review.filter((item) => items.some(({ path }) => path === item.path))),
  });
  $("import-confirm-check").onclick = () => recordingsToCheck.open();
  // What the check needs to know of a recording waiting in the import folder.
  const waitingRecording = ({ path, sha256, message, classification }) => ({ path, sha256, message,
    metadata: classification.metadata, qualification: classification.syllabus_reference?.qualification });
  // Opens a recording still in the import folder, to hear it before confirming.
  async function waitingFile(path) {
    let folder = getBank().handle;
    const parts = pathParts(path, true), name = parts.pop();
    for (const part of parts) folder = await folder.getDirectoryHandle(part);
    return (await folder.getFileHandle(name)).getFile();
  }
  // Hosted: recordings waiting in the importer's review, confirmed from here.
  // The importer applies a confirmation only to the same path and bytes.
  function showRemoteRecordings(list) {
    recordingsToCheck.update(list);
    const send = (items) => void remote("confirm", items.map(({ path, sha256 }) => ({ path, sha256 })));
    renderRows("import-confirm", "Recordings to confirm", list.slice(0, listLimit), list.length, (item) => {
      const row = element("li", "", "import-row");
      const name = element("strong");
      name.append(pdfNameLink(item.path, () => waitingFile(item.path), "audio/mpeg"));
      row.append(name, element("p", item.message, "muted"), button("Check", () => recordingsToCheck.open(item.path)), button("Confirm", () => send([item])));
      return row;
    });
    // One whose sound speaks against its name is confirmed only by itself.
    const sure = list.filter((item) => !item.doubt), all = $("import-confirm-all");
    all.hidden = sure.length < 2;
    all.textContent = `Confirm all ${sure.length.toLocaleString()}`;
    all.onclick = () => send(sure);
  }
  const checkInterval = () => entries.length >= 1000 ? 600000 : 10000;
  function scheduleCheck(delay = 10000) {
    if (hostedViewer || phase === "reset") return;
    clearTimeout(timer);
    if (paused || !getBank()?.handle) return;
    timer = setTimeout(async () => {
      // A long queue of updates must not push the next folder check back by minutes.
      // Import outranks library updates: the scan only reads the import folder
      // and must not wait for maintenance; publication still takes the shared lock.
      if (isBusy() || blocked()) { scheduleCheck(1000); return; }
      const sequence = generation;
      const more = await scanImport(true);
      if (sequence !== generation) return;
      // A failed scan retries on its own backoff, not the large-folder interval.
      scheduleCheck(more ? 0 : failures ? Math.min(120000, 10000 * 2 ** failures) : checkInterval());
    }, delay);
  }

  const client = new ExtractionClient(({ phase: stage }) => {
    const message = phases[stage];
    if (isChecking() && !isPublishing()) reportCheck(checkMessage());
    if (phase === "diagnostics") $("runtime-status").textContent = message;
    if (isPublishing() && active) {
      active.message = message;
      renderActivity();
    }
  });

  // Leave CPU for browsing. MuPDF and SQLite each have a heap per extractor;
  // use conservative limits when the browser doesn't report device capacity.
  const cores = navigator.hardwareConcurrency || 4;
  const memory = navigator.deviceMemory || 4;
  const budget = globalThis.PEEP_WORKER?.workers;
  const checkAhead = budget ? (budget >= 8 ? 2 : 1) : (cores >= 8 ? 2 : 1);
  const width = budget ? Math.max(1, budget - checkAhead)
    : Math.max(1, Math.min(4, Math.floor(cores / 2), Math.floor(memory / 2)));
  const extractors = Array.from({ length: width }, () => new ExtractionClient(undefined, { keepAlive: true }));
  // Hosted's readers for updates may be as many as the whole budget: the permits
  // (extraction-client.js) keep all that runs at once within it, so what checking
  // imports does not use, updates do.
  const maintenance = globalThis.PEEP_WORKER ? maintenancePool(budget ?? width, () => recordSave("updates")) : null;
  const preparing = new Set();
  const checkClients = Array.from({ length: budget || width }, () => new ExtractionClient(() => {
    if (isChecking() && !completed) reportCheck(checkMessage());
  }));
  function checkMessage() {
    const fresh = Math.max(0, completed - restored);
    const scan = !entries.length ? "Scanning the import folder" : discovery ? `Scanning the import folder · ${entries.length.toLocaleString()} files found`
      : `Scanning the import folder · ${completed.toLocaleString()} of ${total.toLocaleString()} files`;
    return `${scan}${fresh ? ` · ${fresh.toLocaleString()} newly identified` : ""}${active ? " · importing " + active.document.file.name : ""}`;
  }
  function cancelWorkers() {
    appendController?.abort();
    client.cancel();
    for (const checker of checkClients) checker.cancel();
    for (const extractor of extractors) extractor.cancel();
  }

  function cancelSpeculation() {
    for (const extractor of extractors) {
      if (!active?.began || extractor !== active.slot.client) extractor.cancel();
    }
  }

  function setPhase(next) {
    // A retiring check must not reopen intake while reset waits for it.
    if (phase === "reset") return;
    phase = next;
    renderPhase();
  }

  function renderPhase() {
    const changeBank = $("change-bank");
    changeBank.dataset.intakeBusy = String(isBusy());
    changeBank.disabled = isBusy() || changeBank.dataset.maintenanceBusy === "true";
    for (const id of ["refresh-import", "add-archive", "add-import-pdf", "allow-import-write"]) {
      $(id).disabled = isBusy();
    }
    $("check-runtime").disabled = isBusy();
    if (!isChecking() && phase !== "scan") {
      $("import-progress").hidden = true;
    }
    updateStart();
    renderActivity();
  }

  function openImport() {
    $("import-location").textContent = `Peep imports question papers from ${getBank().name}/import automatically while it is open. Add PDFs here or copy them into that folder.`;
    if (!dialog.open) dialog.showModal();
  }

  function updateStart() { renderSummary(); }
  function renderReview() { renderSummary(); }

  function startWhenReady() {
    if (!importRequested) return;
    importRequested = false;
    if (!interrupted && review.some(item => item.include)) return startImport();
  }

  function renderRows(id, label, items, total, make) {
    const box = $(id + "-box");
    box.hidden = !total;
    $(id + "-title").textContent = `${label} (${total.toLocaleString()})`;
    const list = $(id);
    list.replaceChildren(...items.map(make));
    if (total > items.length) list.append(element("li", `…and ${(total - items.length).toLocaleString()} more in the import folder.`, "muted"));
  }

  // Removes a copy from the import folder once the file kept in its place (another
  // import file, or the library's original) and the copy both still hash as
  // recorded. Otherwise both files stay and this throws.
  async function removeChecked(item, original, savedOriginal) {
    const bank = getBank();
    async function resolve(path) {
      const parts = pathParts(path, true);
      if (parts.shift() !== "import" || !parts.length) throw new Error("Invalid import path.");
      let dir = await bank.handle.getDirectoryHandle("import");
      const name = parts.pop();
      for (const part of parts) dir = await dir.getDirectoryHandle(part);
      return { dir, name, file: await (await dir.getFileHandle(name)).getFile() };
    }
    const kept = original ? (await resolve(original.path)).file : await bank.files.repositoryFile(savedOriginal.path);
    const copy = await resolve(item.path);
    if (!kept || await digest(kept) !== item.sha256 || await digest(copy.file) !== item.sha256) throw new Error("The retained original is unavailable or a file changed. Both files were kept.");
    await copy.dir.removeEntry(copy.name);
  }

  // During an automatic import, a file whose exact bytes the library already
  // holds (item.stored) leaves the import folder by itself, whether or not this
  // place was recorded (owner, 28 December 2026). Its name does not matter:
  // equal hashes are enough. Files inside archives stay.
  async function clearStoredCopies(items) {
    for (const item of items) {
      if (interrupted) return;
      if (!item.stored || !item.sha256 || !item.path?.startsWith("import/") || item.path.includes("!/")) continue;
      try {
        await removeChecked(item, null, item.stored);
        item.removed = true;
        console.info(`Removed ${item.path}: the library already holds it as ${item.stored.path}.`);
      } catch (error) {
        // It stays listed under "Already in library", with its button.
        if (error.name !== "NotFoundError") console.warn(`Kept ${item.path}: ${error.message}`);
      }
    }
  }

  // What Peep can never use (unusable-files.js) leaves the import folder for
  // rejected/ (set-aside.js). Where this host cannot move files it stays, with
  // its reason. paths: the files found so far.
  async function setAsideUnusable(items, paths) {
    const folders = webFolders(paths);
    for (const item of items) {
      if (interrupted) return;
      if (item.removed || item.excluded || (item.duplicate && item.classification?.media_type === "application/pdf") || !item.path?.startsWith("import/") || item.path.includes("!/")) continue;
      const reason = unusable({ ...item, error: item.classification ? null : item.record?.error }, folders);
      if (!reason) continue;
      try {
        const to = await moveToRejected(getBank().handle, { path: item.path, sha256: item.sha256 ?? await digest(item.file) }, reason);
        if (!to) return;
        item.removed = true;
        inventory?.rows.delete(item.path);
        activity.finish({ key: "import:" + item.path, name: item.path, note: `${reason}. Moved to ${to}.` }, "moved to rejected");
      } catch (error) {
        if (error.name !== "NotFoundError") console.warn(`Kept ${item.path}: ${error.message}`);
      }
    }
  }

  async function placeFree(path) {
    try {
      const parts = pathParts(path), name = parts.pop();
      let folder = await getBank().handle.getDirectoryHandle("repository");
      for (const part of parts) folder = await folder.getDirectoryHandle(part);
      await folder.getFileHandle(name);
      return false;
    } catch (error) { return error.name === "NotFoundError"; }
  }

  // Archives checked for the first time under these rules (open-archives.js).
  // What was found is kept with the file's check, so each is opened once.
  async function openArchives(items, reader) {
    const opened = [];
    for (const item of items) {
      if (interrupted) break;
      if (!isArchive(item) || item.classification.opened || item.removed || item.duplicate || item.excluded ||
          !item.path?.startsWith("import/")) continue;
      let result;
      try {
        result = await takeOut(getBank(), item, { read: (file) => readImport(item, () => reader.openArchive(file, options)),
          known: async (documents) => (await existing(documents)).hashes });
      } catch (error) {
        if (interrupted || phase === "reset") break;
        if (error.name === "WorkerLoadError" || error.name === "LibraryBusy") { stopForHostFault(error); break; }
        result = { error: error.message };
      }
      item.classification.opened = result;
      if (item.record) item.record.classification = { ...item.record.classification, opened: result };
      if (item.unsupported) item.message = waitingText(item.classification);
      opened.push(item);
      if (result.error || result.left) continue;
      try {
        const reason = `${item.classification.bundle ? "A file of several papers" : "An archive"} whose documents are all taken out or already in the library`;
        const to = await moveToRejected(getBank().handle, { path: item.path, sha256: item.sha256 }, reason);
        if (!to) continue;
        item.removed = true;
        inventory?.rows.delete(item.path);
        activity.finish({ key: "import:" + item.path, name: item.path,
          note: `${result.written} of its ${result.taken} documents taken out to import; the library has the rest. Moved to ${to}.` }, item.classification.bundle ? "papers separated" : "archive opened");
      } catch (error) {
        if (error.name !== "NotFoundError") console.warn(`Kept ${item.path}: ${error.message}`);
      }
    }
    await checkpoint(opened.filter((item) => !item.removed));
  }

  async function removeCopy(item, original, savedOriginal, control) {
    const keptName = original?.path ?? `library original ${savedOriginal.name}`;
    if (!window.confirm(`Remove ${item.path}?\n\nKeep ${keptName}. Both files will be checked again before removal.`)) return;
    control.disabled = true;
    try {
      await removeChecked(item, original, savedOriginal);
      fingerprint = undefined;
      reportCheck(`Removed ${item.path}. Kept ${keptName}.`);
      await scanImport();
    } catch (error) {
      reportCheck(`Could not remove duplicate: ${error.message}`);
      control.disabled = false;
    }
  }

  // Retry one file: forget its failure or exclusion, then check and import it alone.
  async function importOnly(item) {
    const sequence = generation;
    for (const record of [inventory?.rows.get(item.path), item.record]) {
      if (!record) continue;
      delete record.failure;
      delete record.error;
      record.excluded = false;
    }
    if (isReading(item.path)) { await scanImport(true); return; }
    for (const [key, value] of inspections) if (value.error && JSON.parse(key)[0] === item.path) inspections.delete(key);
    fingerprint = undefined;
    importRequested = true;
    await checkDocuments([{ path: item.path, file: item.file, containers: item.containers, component: item.component }], null, false, true);
    if (sequence === generation) await scanImport(true);
  }

  // Remember the confirmation with this file's check, then import it. atFor:
  // when the person decided (Hosted relays the time the server received it).
  // heardFor: what Hosted heard, when it and not a person decided (tools/hosted/listener.mjs).
  async function confirmRecordings(items, atFor = () => new Date().toISOString(), heardFor = () => undefined) {
    const sequence = generation;
    for (const item of items) {
      if (!recordingClaim(item) || item.rival) continue;
      const confirmed = { paper: paperKey(item.classification.paper), at: atFor(item), heard: heardFor(item) };
      item.confirmed = confirmed;
      for (const record of [inventory?.rows.get(item.path), item.record]) if (record) record.confirmed = confirmed;
    }
    await checkpoint(items);
    // An import under way takes them with its next batch.
    if (sequence !== generation || isChecking()) return;
    fingerprint = undefined;
    importRequested = true;
    await scanImport(true);
  }

  function nameLink(item) {
    const name = element("strong");
    const label = item.path ?? item.file?.name ?? "Unnamed file";
    name.append(item.file ? pdfNameLink(label, async () => item.file, item.classification?.media_type === "audio/mpeg" ? "audio/mpeg"
      : isReading(label) ? "application/json" : undefined) : label);
    return name;
  }

  // Progress per top-level import folder (A-Level, IGCSE, …): distinct
  // question papers found there against those already in the library.
  function renderCoverage() {
    const keys = getBank()?.keys ?? new Set();
    const folders = new Map();
    for (const item of review) {
      const paper = item.classification?.paper;
      if (item.classification?.kind !== "question_paper" || !paper || !item.path?.startsWith("import/")) continue;
      const name = item.path.split("/")[1] ?? "import";
      const folder = folders.get(name) ?? folders.set(name, { papers: new Map(), syllabi: new Map() }).get(name);
      const key = paperKey(paper), stored = keys.has(key);
      folder.papers.set(key, folder.papers.get(key) || stored);
      folder.syllabi.set(paper[1], folder.syllabi.get(paper[1]) || stored);
    }
    const body = $("import-coverage").tBodies[0];
    body.replaceChildren(...[...folders].sort(([a], [b]) => a.localeCompare(b)).map(([name, folder]) => {
      const done = map => [...map.values()].filter(Boolean).length;
      const papers = done(folder.papers);
      const row = element("tr");
      row.append(element("th", name), element("td", `${done(folder.syllabi).toLocaleString()} / ${folder.syllabi.size.toLocaleString()}`),
        element("td", `${papers.toLocaleString()} / ${folder.papers.size.toLocaleString()}`),
        element("td", (folder.papers.size - papers).toLocaleString()));
      row.firstChild.setAttribute("scope", "row");
      return row;
    }));
    $("import-coverage").hidden = !folders.size;
  }

  // The files that stay without being a problem or a duplicate, by reason.
  // Reported several times a second over thousands of files: worked out every two seconds at most.
  let waitingNow = [], waitingAt = -Infinity, waitingReview;
  function waitingGroups() {
    if (waitingReview === review && performance.now() - waitingAt < 2000) return waitingNow;
    waitingNow = groupWaiting(review.flatMap((item) => {
      const why = item.path && !item.excluded && waitsFor(item);
      return why ? [{ path: item.path, ...why }] : [];
    }));
    waitingAt = performance.now();
    waitingReview = review;
    return waitingNow;
  }
  // Every file of one reason. Hosted's viewer does not run the import: the
  // importer keeps the list in the library (publishAttention).
  activity.waitingFiles = async (reason) => {
    let groups = waitingNow;
    if (hostedViewer) {
      const folder = await getBank().handle.getDirectoryHandle("database");
      groups = JSON.parse(await (await (await folder.getFileHandle("attention.json")).getFile()).text()).waiting ?? [];
    }
    return groups.find((group) => group.reason === reason)?.files ?? [];
  };
  const listLimit = 100;
  function renderSummary() {
    const counts = { ready: 0, confirm: 0, attention: 0, waiting: 0, duplicate: 0, unsupported: 0 };
    const lists = { confirm: [], attention: [], duplicate: [] };
    // Failures from this batch are listed until the next scan picks them up.
    const reviewed = new Set(review.map(item => item.path));
    for (const [path, job] of problems) {
      if (reviewed.has(path)) continue;
      counts.attention++;
      if (lists.attention.length < listLimit) lists.attention.push({ ...job.document, message: job.message });
    }
    for (const item of review) {
      const kind = category(item);
      counts[kind]++;
      if (lists[kind] && lists[kind].length < listLimit) lists[kind].push(item);
    }
    const importing = isPublishing() ? Math.max(0, batchSize - done) : 0;
    const summary = $("import-summary");
    summary.replaceChildren();
    for (const [label, value] of [
      ["Imported", Math.max(0, done - failed - skipped)], ["Importing", importing],
      [paused ? "Ready, paused" : "Ready", counts.ready], ["To confirm", counts.confirm], ["Needs attention", counts.attention],
      ["Waiting for their question paper", counts.waiting],
      ["Already in library", counts.duplicate], ["Not importable yet", counts.unsupported],
    ]) {
      if (!value) continue;
      const cell = element("div");
      cell.append(element("dt", label), element("dd", value.toLocaleString()));
      summary.append(cell);
    }
    const idle = !isBusy();
    if (!hostedViewer) renderRows("import-confirm", "Recordings to confirm", lists.confirm, counts.confirm, (item) => {
      const row = element("li", "", "import-row");
      row.append(nameLink(item), element("p", item.message, "muted"));
      row.append(button("Check", () => recordingsToCheck.open(item.path)));
      if (idle) row.append(button("Confirm", () => void confirmRecordings([item])));
      return row;
    });
    const all = $("import-confirm-all");
    if (!hostedViewer) {
      recordingsToCheck.update(review.filter((item) => item.awaiting).map((item) => ({ ...waitingRecording(item), file: item.file })), idle);
      all.hidden = !idle || counts.confirm < 2;
      all.textContent = `Confirm all ${counts.confirm.toLocaleString()}`;
      all.onclick = () => void confirmRecordings(review.filter((item) => item.awaiting));
    }
    renderRows("import-attention", "Needs attention", lists.attention, counts.attention, (item) => {
      const row = element("li", "", "import-row");
      row.append(nameLink(item), element("p", item.message ?? "Could not identify this file.", "muted"));
      if (!isBusy() && !paused) {
        for (const action of componentAction(item, item.message)) row.append(button(action.label, action.run));
        row.append(button(item.conflict ? "Import this copy" : "Try again", () => void importOnly(item)));
      }
      return row;
    });
    renderRows("import-duplicate", "Already in library", lists.duplicate, counts.duplicate, (item) => {
      const row = element("li", "", "import-row");
      row.append(nameLink(item), element("p", item.message, "muted"));
      const original = review.find(other => other !== item && other.sha256 === item.sha256 &&
        other.path?.startsWith("import/") && !other.path.includes("!/") && !other.blocked);
      const savedOriginal = getBank()?.partial ? item.savedOriginal :
        getBank()?.documents?.find(source => source.sha256 === item.sha256);
      if (item.sha256 && (original || savedOriginal) && item.path?.startsWith("import/") && !item.path.includes("!/") && !isBusy()) {
        const remove = button("Remove this copy", () => void removeCopy(item, original, savedOriginal, remove));
        row.append(remove);
      }
      return row;
    });
    renderCoverage();
    const staying = waitingGroups(), stay = staying.reduce((sum, { files }) => sum + files.length, 0);
    $("import-unsupported-box").hidden = !stay;
    $("import-unsupported-title").textContent = `Why files wait (${stay.toLocaleString()})`;
    renderWaiting($("import-unsupported"), staying.map((group) => ({ ...group, count: group.files.length })), activity.waitingFiles);
    if (!isBusy() && (fingerprint || scanned)) {
      $("import-status").textContent = counts.ready && paused
        ? `${counts.ready.toLocaleString()} ${counts.ready === 1 ? "document is" : "documents are"} ready. Resume activity to import.`
        : entries.length ? "Up to date. New PDFs in the import folder are imported automatically."
        : "The import folder is empty. Add PDFs to import them.";
    }
    reportActivity();
  }

  // A retry can check just one file, outside the scheduled folder scan.
  // Join both entry points before closing the old library. Cancelling a
  // worker alone cannot stop an outstanding directory read or checkpoint.
  const pendingChecks = new Set();
  function trackedCheck(run) {
    return async (...args) => {
      if (phase === "reset" || blocked()) return;
      const task = run(...args);
      pendingChecks.add(task);
      try { return await task; }
      finally { pendingChecks.delete(task); }
    };
  }

  const checkDocuments = trackedCheck(async (next, defaultScheme = null, rememberChoices = false, background = false) => {
    if (isBusy()) {
      $("import-status").textContent = "Wait for the current operation to finish.";
      return;
    }
    interrupted = scanned = false;
    const previous = rememberChoices ? new Map(review.map((item) => [item.path, item])) : new Map();
    const scanning = Boolean(discovery);
    entries = [...next];
    preferredScheme = defaultScheme;
    review = [];
    renderReview();
    $("retry-review").hidden = true;
    if (!entries.length && !discovery) {
      reportCheck("The import folder is empty. Watching for new files.");
      await startWhenReady();
      return true;
    }
    const eligible = entries.map(item => ({ ...item, attempted: false }));
    let checkErrors = false;
    options = { router_path: $("router-path").value };
    interrupted = false;
    hostFault = undefined;
    restored = identified = checkFailures = omitted = completed = 0;
    total = eligible.length;
    const streamPhase = background ? "background-stream" : "stream";
    setPhase(background ? "background-review" : "review");
    reportCheck(checkMessage());
    try {
      const schemes = new SchemeQueue();
      const pending = [];
      const deferred = [];
      async function inspectItem(item, checker) {
        const cacheKey = JSON.stringify([item.path, stamp(item.file), options.router_path]);
        // Hosted: a file the server set aside is not read; the viewer lists it.
        if (isAside(asideKey(item))) { item.aside = true; item.message = ASIDE_MESSAGE; }
        else try {
          const old = inventory?.rows.get(item.path);
          if (inventory && !item.containers) {
            item.record = old?.key === cacheKey && old.runtime === inventory.sha256 && boardsCurrent(old)
              ? { ...old } : { key: cacheKey, path: item.path, runtime: inventory.sha256, boards: boardIdentificationStamp, state: "pending" };
            // A failure is tried once more when a component that reads its kind has changed.
            if (item.record.failure && item.record.failureEngine !== engineStamp && !failureStands(item.record.failureEngine, item.record.classification?.kind)) {
              delete item.record.failure;
              delete item.record.failureEngine;
            }
            // A fault of the program is no verdict on the file: tried again at every start until it is gone.
            if (/ is not defined$| is not a function$|^Cannot read properties of /.test(item.record.failure ?? "")) {
              delete item.record.failure;
              delete item.record.failureEngine;
            }
            // Its place in the library was taken by a file since filed elsewhere (misfiled.js).
            const place = /^Another original is already stored at (.+)\.$/.exec(item.record.failure ?? "")?.[1];
            if (place && await placeFree(place)) {
              delete item.record.failure;
              delete item.record.failureEngine;
            }
            // Earlier builds stored a worker that failed to load as this file's verdict.
            if (item.record.error?.startsWith(workerLoadMessage)) delete item.record.error;
          }
          // An archive not opened yet is looked at again: it may be a PDF under that name.
          if (item.record?.classification?.kind === "archive" && !item.record.classification.opened) delete item.record.classification;
          let cached = inspections.get(cacheKey) ?? (item.record?.classification ? item.record : null);
          if (cached?.classification) restored++;
          if (cached?.error || item.record?.error) throw new Error(cached?.error ?? item.record.error);
          item.classification = structuredClone(cached?.classification ?? item.classification ??
            await readImport(item, () => checker.inspect(item.file, options)));
          if (!cached) {
            cached = { classification: structuredClone(item.classification) };
            if (!item.record && !item.containers) inspections.set(cacheKey, cached);
          }
          if (item.record) item.record.classification = cached.classification;
          identified++;
          item.sha256 = item.classification.sha256;
          item.origins ??= [{ source_path: item.path, original_filename: item.file.name, identification: item.classification }];
        } catch (error) {
          if (phase === "reset") return;
          if (error.name === "WorkerLoadError" || error.name === "LibraryBusy") { stopForHostFault(error); return; }
          checkErrors = true;
          if (!interrupted) {
            checkFailures++;
            if (item.record) item.record.error = error.message;
            else inspections.set(cacheKey, { error: error.message });
          }
          item.message = `Could not identify the PDF. ${error.message}`;
        }
        completed++;
        total = eligible.length;
        if (completed === total || performance.now() - lastCheckPaint >= 150) {
          lastCheckPaint = performance.now();
          reportCheck(checkMessage());
        }
      }
      let seenPriority = priorityChanges();
      const fetched = new Set();
      async function checkChunk(start) {
        // A changed priority re-walks what is not yet discovered and reorders
        // what is discovered but not yet checked.
        if (seenPriority !== priorityChanges()) {
          seenPriority = priorityChanges();
          if (discovery && discoveryWalks) {
            const seen = new Set(eligible.map(item => item.path));
            discovery = discover(getBank(), path => seen.has(path));
          }
          const tail = eligible.splice(start);
          tail.sort(prioritisedOrder(readPriority(getBank().id)));
          eligible.push(...tail);
        }
        // Always leaves the walk half of the batch.
        const early = [...matched.keys()].filter(path => !fetched.has(path)).slice(0, checkBatchSize / 2);
        const known = early.length ? new Set(eligible.map(item => item.path)) : undefined;
        for (const path of early) {
          if (interrupted) break;
          fetched.add(path);
          if (known.has(path)) continue;
          // Gone when already imported; any other error leaves it to the walk.
          const file = await waitingFile(path).catch(error => { if (error.name !== "NotFoundError") fetched.delete(path); matched.delete(path); });
          if (!file) continue;
          entries.push({ path, file });
          eligible.splice(start, 0, { path, file });
        }
        while (discovery && !interrupted && eligible.length < start + checkBatchSize) {
          const next = await discovery.next();
          if (interrupted) break;
          if (next.done) { discovery = undefined; break; }
          if (fetched.has(next.value.path)) continue;
          entries.push(next.value);
          eligible.push({ ...next.value });
        }
        total = eligible.length;
        const end = Math.min(start + checkBatchSize, eligible.length);
        let cursor = start;
        // Read-ahead overlaps the heavier extraction pool.
        const checkers = isStreaming() ? checkClients.slice(0, checkAhead) : checkClients;
        const results = await Promise.allSettled(checkers.map(async checker => {
          while (!interrupted && cursor < end) {
            const item = eligible[cursor++];
            await inspectItem(item, checker);
          }
        }));
        if (phase === "reset") return end;
        // A rejected lane must not leave siblings writing into the next check.
        const rejected = results.find(result => result.status === "rejected");
        if (rejected) throw rejected.reason;
        await checkpoint(eligible.slice(start, end).filter(({ record }) => {
          if (!record) return false;
          const prior = inventory.rows.get(record.path);
          return !prior || prior.key !== record.key || prior.runtime !== record.runtime || prior.boards !== record.boards ||
            prior.error !== record.error || (!prior.classification && record.classification);
        }));
        return end;
      }
      let offset = 0;
      let chunk = checkChunk(0);
      while (!interrupted) {
        const end = await chunk;
        if (interrupted) break;
        for (; offset < end; offset++) pending.push(eligible[offset]);
        // Recordings confirmed since they were set aside.
        for (let i = deferred.length - 1; i >= 0; i--) if (confirmedRecording(deferred[i]) && deferred[i].awaiting) pending.push(...deferred.splice(i, 1));
        const finished = !discovery && end >= eligible.length;
        if (importRequested || isStreaming() || finished) {
          const approved = importRequested || isStreaming();
          let index = await existing(pending);
          if (interrupted) break;
          const ready = approved ? schemes.take(pending, index.keys, finished) : pending;
          // A newly available paper can release schemes from an earlier batch.
          if (getBank().partial && ready !== pending) {
            const checked = new Set(pending);
            if (ready.some(item => !checked.has(item))) index = await existing(ready);
          }
          review = prepareReview(ready, previous, defaultScheme, index, getBank().partial);
          if (interrupted) break;
          if (approved) {
            await clearStoredCopies(ready);
            await setAsideUnusable(ready, eligible.map((item) => item.path));
            await openArchives(ready, checkClients[0]);
            if (interrupted) break;
            review = review.filter(item => !item.removed);
          }
          // The summary covers the whole scan so far, not just this batch.
          if (approved) review = [...deferred, ...review];
          if (approved) {
            pending.length = 0;
            if (!isStreaming()) {
              resetBatch();
              for (const checker of checkClients.slice(checkAhead)) checker.cancel();
              setPhase(streamPhase);
            }
            importRequested = false;
            // One bounded read ahead, including discovery. Always join on cancellation.
            const ahead = finished || budget === 1 ? null : checkChunk(offset).then(end => ({ end }), error => ({ error }));
            let result;
            try {
              await startImport({ incremental: true, finalChunk: finished });
              if (!finished && !interrupted) await readingTurn();
              for (const item of ready) if (!item.attempted && !item.removed) deferred.push(item);
              if (phase !== streamPhase) setPhase(streamPhase);
            } finally {
              if (ahead) result = await ahead;
            }
            if (result?.error) throw result.error;
            if (result) chunk = result.end;
          }
        }
        if (finished || interrupted) break;
        if (!isStreaming() || budget === 1) chunk = checkChunk(offset);
      }
      if (interrupted) {
        if (isStreaming()) review = deferred;
        return;
      }
      if (isStreaming()) {
        review = deferred;
        omitted = deferred.length;
        // Confirmed after the last batch: the next look at the folder takes them.
        if (deferred.some(item => item.awaiting && confirmedRecording(item))) fingerprint = undefined;
        if (batchSize) $("save-status").textContent = failed || needsReview ? "Import needs attention" : "Import complete";
      } else omitted = review.filter(item => !item.include && item.classification).length;
      if (!entries.length) reportCheck("The import folder is empty. Watching for new files.");
      if (scanning && inspections.size) {
        const liveKeys = new Set(entries.map(item => JSON.stringify([item.path, stamp(item.file), options.router_path])));
        for (const key of inspections.keys()) if (!liveKeys.has(key)) inspections.delete(key);
      }
      // A listing with vanished entries is partial: keep the cache of unseen files.
      if (inventory && scanning && !incomplete) {
        const live = new Set(entries.map(item => item.path));
        const removed = [...inventory.rows.keys()].filter(path => !live.has(path) && !isReading(path));
        for (let i = 0; i < removed.length && !interrupted; i += 512) await checkpoint([], removed.slice(i, i + 512));
      }
      if (checkErrors) {
        $("retry-review").hidden = false;
      }
      scanned = true;
      return true;
    } catch (error) {
      if (!interrupted) {
        reportCheck(`Document check failed. ${error.message}`);
        fingerprint = undefined;
        failures++;
      }
      $("retry-review").hidden = false;
    } finally {
      for (const checker of checkClients) checker.cancel();
      for (const extractor of extractors) extractor.cancel();
      discovery = undefined;
      if (interrupted) {
        fingerprint = undefined;
        reportCheck(reopenRequired ? "Reopen the library before continuing."
          : hostFault ? `${hostFault.message} No file was marked. ${hostFault.name === "LibraryBusy" ? "The" : "Check that Peep is still being served; the"} import will retry automatically.`
          : "Paused. Resume activity to continue importing.");
        if (hostFault && !reopenRequired) {
          failures++;
          $("retry-review").hidden = false;
        }
        hostFault = undefined;
      }
      setPhase("idle");
      renderReview();
      if (!interrupted && review.length) reportCheck($("import-status").textContent);
      await startWhenReady();
    }
  });

  function resetBatch() {
    batchSize = done = failed = skipped = needsReview = 0;
    started = performance.now();
  }

  function retryAction(item, label = "Try again") {
    return { label, disabled: isBusy() || paused || reopenRequired, run: () => importOnly(item) };
  }

  // Folders of files still waiting, from the discovered list (not a new listing),
  // recomputed only when the list, progress or priority changes.
  let foldersKey = "", folders = [];
  const doneStates = new Set(["saved", "partial", "skipped", "held", "failed", "unknown"]);
  function pendingFolders() {
    const key = [entries.length, done, priorityChanges(), review.length].join(":");
    if (key === foldersKey) return folders;
    foldersKey = key;
    const counts = new Map();
    for (const { path } of entries) {
      const row = inventory?.rows.get(path);
      const slash = path.lastIndexOf("/");
      if (slash <= "import".length || path.includes("!/") || row?.excluded || doneStates.has(row?.state)) continue;
      const folder = path.slice(0, slash);
      counts.set(folder, (counts.get(folder) ?? 0) + 1);
    }
    for (const [folder, count] of updateFolders()) counts.set(folder, (counts.get(folder) ?? 0) + count);
    folders = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    return folders;
  }
  let priorityQuery = "";
  const priorityNote = (text) => { $("priority-message").textContent = text; $("priority-message").hidden = !text; };
  $("priority-find").addEventListener("input", (event) => {
    priorityQuery = event.target.value.trim().toLowerCase();
    if (hostedViewer) showRemote(); else renderActivity();
  });
  $("priority-choose").addEventListener("click", async () => {
    const bank = getBank();
    if (!bank?.handle || !window.showDirectoryPicker) return priorityNote("This browser cannot choose a folder here. Use Find a folder.");
    priorityNote("");
    try {
      const importHandle = await bank.handle.getDirectoryHandle("import").catch(() => bank.handle);
      const picked = await window.showDirectoryPicker({ startIn: importHandle, id: "peep-priority" });
      const segments = await bank.handle.resolve(picked);
      if (!segments?.length) return priorityNote("Choose a folder inside this library.");
      const folder = segments.join("/");
      // Hosted: the importer keeps the priority; send it the new choice.
      if (hostedViewer) {
        const reported = remoteState?.hostedPriority;
        const list = [folder, ...(reported?.chosen ?? []).filter(other => other !== folder)];
        if (reported) { reported.chosen = list; showRemote(); }
        return void remote("priority", list);
      }
      addPriority(bank.id, folder);
      renderActivity();
    } catch (error) {
      if (error?.name !== "AbortError") priorityNote("Could not use that folder.");
    }
  });
  function priorityRows() {
    const id = getBank()?.id;
    if (!id) return [];
    return priorityRowsFor(readPriority(id), pendingFolders(), (list) => { setPriority(id, list); renderActivity(); });
  }
  function priorityRowsFor(chosen, folders, set) {
    const pending = folders.filter(([folder]) => !chosen.includes(folder) && folder.toLowerCase().includes(priorityQuery));
    return [
      ...chosen.map(path => ({ key: "priority:" + path, name: path, note: "Prioritised: its files import and update first.",
        actions: [{ label: "Clear", title: `Clear priority for ${path}`, run: () => set(chosen.filter(other => other !== path)) }] })),
      ...pending.slice(0, priorityQuery ? 20 : 8).map(([folder, count]) => ({ key: "folder:" + folder, name: folder,
        note: `${count.toLocaleString()} ${count === 1 ? "file" : "files"} waiting to import or update`,
        actions: [{ label: "Prioritise", title: `Prioritise ${folder}`, run: () => set([folder, ...chosen.filter(other => other !== folder)]) }] })),
    ];
  }

  // The import/ folder tree in Activity, rebuilt only when discovery, progress,
  // problems or priority change, at most a few times a second (discovery adds
  // files one by one), and only while Activity is open.
  const treeExpanded = new Set(["import"]);
  let treeKey = "", treeActive, treeBuilt = 0, treeTimer;
  new MutationObserver(() => { if (!$("activity").hidden) renderImportFolder(); })
    .observe($("activity"), { attributes: true, attributeFilter: ["hidden"] });
  function fileState(path, reviewed, extracting) {
    if (extracting.has(path)) return "importing";
    if (problems.has(path)) return "attention";
    const row = inventory?.rows.get(path);
    const item = reviewed.get(path);
    if (["saved", "partial"].includes(row?.state)) return "imported";
    if (row?.state === "skipped" || item?.duplicate) return "library";
    if (row?.failure || row?.error || (item && !item.include && category(item) === "attention")) return "attention";
    if (row?.excluded || item?.unsupported || row?.state === "held") return "waiting";
    return "queued";
  }
  function renderImportFolder() {
    const bank = getBank();
    const section = $("activity-import-tree");
    section.hidden = !entries.length;
    if (!entries.length) return;
    const key = [bank?.id, entries.length, done, problems.size, review.length, active?.document.path, active?.message, preparing.size, priorityChanges(), phase, paused, reopenRequired, batchAt, upcoming.length, skipping, Boolean(appendController)].join(":");
    if (key === treeKey || $("activity").hidden) return;
    const wait = treeBuilt + 400 - performance.now();
    if (wait > 0 && active?.document.path === treeActive) {
      treeTimer ??= setTimeout(() => { treeTimer = undefined; renderImportFolder(); }, wait);
      return;
    }
    treeKey = key;
    treeBuilt = performance.now();
    const extracting = new Set([active, ...preparing].filter(Boolean).map((job) => job.document.path));
    const reviewed = new Map(review.map((item) => [item.path, item]));
    // Open the folders down to the current document once, when it changes.
    const current = active?.document.path;
    if (current && current !== treeActive) {
      const parts = current.split("/");
      for (let index = 1; index < parts.length; index++) treeExpanded.add(parts.slice(0, index).join("/"));
    }
    treeActive = current;
    const order = new Map();
    for (const job of upcoming.slice(batchAt + 1)) if (job.state === "queued") order.set(job.document.path, order.size + 1);
    const files = entries.filter(({ path }) => !path.includes("!/"))
      .map((entry) => ({ path: entry.path, entry, state: fileState(entry.path, reviewed, extracting), order: order.get(entry.path),
        note: (entry.path === current ? active.message : undefined) ?? problems.get(entry.path)?.message ?? inventory?.rows.get(entry.path)?.failure ??
          (waitsFor(reviewed.get(entry.path) ?? {}) ? reviewed.get(entry.path).message : undefined) }));
    renderImportTree($("activity-import-tree-list"), buildImportTree(files), {
      expanded: treeExpanded,
      prioritised: bank?.id ? readPriority(bank.id) : [],
      prioritise: bank?.id && ((path) => { addPriority(bank.id, path); renderActivity(); }),
      fileActions: (file) => {
        const item = reviewed.get(file.path) ?? problems.get(file.path)?.document ?? file.entry;
        const actions = [{ label: "Open PDF", run: () => openPdf(async () => item.file ?? file.entry.file) }];
        const paper = inventory?.rows.get(file.path)?.classification?.paper ?? item.classification?.paper;
        if (paper && ["imported", "library"].includes(file.state))
          actions.unshift({ label: "Browse questions", run() { openActivity(false); showPaper(paperKey(paper)); } });
        if (file.path === current) actions.unshift({ label: "Skip", disabled: !appendController || skipping, run: skipActive });
        if (file.state === "attention") actions.unshift(retryAction(item, item.conflict ? "Import this copy" : "Try again"));
        return actions.map(({ label, disabled, run }) => {
          const control = button(label, () => Promise.resolve(run()).catch((error) => { control.title = error.message; }));
          control.setAttribute("aria-label", `${label}: ${file.path}`);
          control.disabled = Boolean(disabled);
          return control;
        });
      },
    });
  }

  function reportActivity() {
    renderImportFolder();
    const running = isPublishing() || isStreaming();
    const left = running ? Math.max(0, batchSize - done) : 0;
    const elapsed = (performance.now() - started) / 60000;
    const scanning = (isChecking() && (Boolean(discovery) || completed < total)) || (phase === "scan" && !fingerprint);
    // A paper's reason may be the engine's own words; a reading's is written to be read.
    const failedRow = ([path, job]) => ({
      key: "import:" + path, name: path,
      note: job.state === "failed" && !isReading(path) ? "Could not import this file. It is still in the import folder." : job.message,
      detail: job.state === "failed" && !isReading(path) ? job.message : "",
      actions: [...componentAction(job.document, job.message), retryAction(job.document),
        isReading(path) ? { label: "Open reading", run: () => openPdf(async () => job.document.file, "application/json") }
          : { label: "Open PDF", run: () => openPdf(async () => job.document.file) }],
    });
    const failedJobs = [...problems].reverse();
    const attention = failedJobs.filter(([path]) => !isReading(path)).map(failedRow);
    let attentionTotal = problems.size;
    for (const item of review) {
      if (item.excluded || item.aside || category(item) !== "attention" || problems.has(item.path)) continue;
      attentionTotal++;
      if (attention.length >= 20) continue;
      const failure = item.record?.failure;
      attention.push({ key: "import:" + item.path, name: item.path,
        note: failure ? "Could not import this file earlier. It is still in the import folder." : item.message ?? "Could not identify this file.",
        detail: failure, actions: [...componentAction(item, failure), retryAction(item, item.conflict ? "Import this copy" : "Try again"),
          { label: "Open PDF", run: () => openPdf(async () => item.file) }] });
    }
    // Recordings waiting for confirmation. The Hosted importer leaves them out:
    // its viewer lists them with confirmations relayed through the server.
    if (!globalThis.PEEP_WORKER) {
      const idle = !isBusy();
      for (const item of review) {
        if (!item.awaiting) continue;
        attentionTotal++;
        if (attention.length >= 20) continue;
        attention.push({ key: "confirm:" + item.path, name: item.path, note: item.message,
          actions: [{ label: "Confirm", disabled: !idle, run: () => confirmRecordings([item]) },
            { label: "Review", run: () => { openActivity(false); openImport(); } }] });
      }
    }
    // Below the papers, which a folder of readings must not push out of the list.
    attention.push(...failedJobs.filter(([path]) => isReading(path)).map(failedRow));
    const ahead = preparing.size - Number(preparing.has(active));
    activity.report("imports", {
      now: active && { key: "import:" + active.document.path, name: active.document.path,
        note: active.message + (ahead && !paused ? ` · Extracting ${ahead} more in parallel` : ""),
        waiting: !active.began, actions: [{ label: "Skip", disabled: !appendController || skipping, run: skipActive }] },
      busy: isBusy(), scanning, total: batchSize, done,
      eta: !isChecking() && done >= 3 && left ? Math.ceil(left * elapsed / done) : 0,
      remaining: left - Number(Boolean(active)) + review.filter(item => item.include).length + (isStreaming() ? readings.left() : 0),
      waiting: waitingGroups().map(({ reason, help, files }) => ({ reason, help, count: files.length })),
      // The import folder tree lists documents only.
      attention, attentionTotal, treeShown: Boolean(entries.length) && !isReading(active?.document.path ?? ""),
      priority: priorityRows(), priorityTools: Boolean(getBank()?.handle),
      warning: reopenRequired ? "Reopen the library to continue importing." : warning,
    });
    publishAttention();
  }
  function renderActivity() { reportActivity(); }

  // Development aid: on the local server (tools/serve.mjs), keep the full
  // "Needs attention" list in the library's database/attention.json for an
  // agent. The intake cache holds errors and failures across scans; the
  // current review adds conflicts and unreadable files.
  // Library updates that failed are listed beside them, under "updates".
  let attentionTimer, attentionSent = "", attentionOff = sharedViewer || location.hostname !== "localhost" && location.hostname !== "127.0.0.1";
  function publishAttention() {
    if (attentionOff || attentionTimer || phase === "reset") return;
    attentionTimer = setTimeout(async () => {
      attentionTimer = undefined;
      // Snapshot the library with its rows, not when the timer was queued:
      // reset renders idle just before the application installs the new bank.
      const bank = getBank(), sequence = generation;
      if (phase === "reset" || !bank?.dbDirectory) return;
      const files = new Map();
      const add = (path, entry) => { if (path && !files.has(path)) files.set(path, { path, ...entry }); };
      for (const [path, job] of problems) add(path, { message: job.message, state: job.state });
      for (const [path, row] of inventory?.rows ?? []) {
        if (row.excluded || !(row.error || row.failure)) continue;
        add(path, { message: row.failure ?? `Could not identify the PDF. ${row.error}`, state: row.failure ? row.state : "unidentified",
          identification: row.classification && { kind: row.classification.kind, route: row.classification.route, paper: row.classification.paper } });
      }
      for (const item of review) {
        if (item.excluded || category(item) !== "attention") continue;
        add(item.path, { message: item.record?.failure ?? item.message, state: item.conflict ? "conflict" : "attention",
          identification: item.classification && { kind: item.classification.kind, route: item.classification.route, paper: item.classification.paper } });
      }
      const list = [...files.values()].sort((a, b) => a.path.localeCompare(b.path));
      const waiting = waitingGroups(), updates = activity.updateProblems();
      const body = JSON.stringify({ library: bank.name, files: list, updates, waiting });
      if (body === attentionSent) return;
      try {
        if (await bank.handle.queryPermission({ mode: "readwrite" }) !== "granted") return;
        if (sequence !== generation || bank !== getBank()) return;
        // A switch during the write must not relabel the old library's file
        // or suppress the first report for the new library.
        const writer = await (await bank.dbDirectory.getFileHandle("attention.json", { create: true })).createWritable();
        await writer.write(JSON.stringify({ updated: new Date().toISOString(), library: bank.name,
          note: "Paths are relative to the library folder. Clicking Try again in Peep clears an entry.",
          count: list.length, files: list, updates, waiting }, null, 2));
        await writer.close();
        if (sequence === generation && bank === getBank()) attentionSent = body;
      } catch { /* A sync client may hold the file; the next change tries again. */ }
    }, 3000);
  }

  activity.updatesReported = publishAttention;

  const missingComponent = /cover must identify a supported written component/i;
  function componentAction(item, message) {
    if (!missingComponent.test(message ?? "")) return [];
    return [{ label: "Assign component", disabled: isBusy() || paused || reopenRequired,
      run: () => assignComponent(item, message) }];
  }

  // The cover names no component: the reviewer supplies one, and the correction
  // goes to the clipboard so the rule can be taught from it.
  async function assignComponent(item, message) {
    const form = $("component-form"), status = $("component-status"), submit = $("component-submit");
    const paper = item.classification?.paper;
    $("component-file").replaceChildren(item.file ? pdfNameLink(item.path, async () => item.file) : item.path);
    $("component-name").value = paper?.[4] ? "Paper " + paper[4] : "";
    $("component-tier").value = "core";
    $("component-copy").hidden = true;
    status.textContent = "Reading the cover…";
    submit.disabled = true;
    $("component-dialog").showModal();
    let cover = "";
    try {
      const { readCover } = await import("./whiskers/pdfjs-source.js");
      cover = (await readCover(new Uint8Array(await item.file.arrayBuffer()))).replace(/\s+/g, " ").trim().slice(0, 600);
      status.textContent = "";
    } catch (error) { status.textContent = "Could not read the cover text: " + error.message; }
    submit.disabled = false;
    form.onsubmit = async (event) => {
      event.preventDefault();
      const component = { description: $("component-name").value.trim(), tier: $("component-tier").value };
      if (!component.description) { status.textContent = "Enter the component name printed on the paper."; return; }
      const text = componentCorrection(item, message, cover, component);
      try {
        await navigator.clipboard.writeText(text);
        status.textContent = "Correction copied.";
      } catch {
        // Keep the text available to copy by hand.
        $("component-copy").value = text;
        $("component-copy").hidden = false;
        status.textContent = "Could not copy automatically. Copy the correction below, then close this window.";
        submit.disabled = true;
        item.component = component;
        void importOnly(item);
        return;
      }
      $("component-dialog").close();
      item.component = component;
      void importOnly(item);
    };
  }

  function componentCorrection(item, message, cover, component) {
    const identity = item.classification?.paper;
    return [
      "## Peep extraction correction: component not identified from the cover",
      "",
      `- **File:** ${item.path}`,
      `- **SHA-256:** ${item.sha256 ?? "unknown"}`,
      `- **Identity:** ${identity ? JSON.stringify(identity) : "unknown"}`,
      `- **Engine message:** ${message}`,
      `- **Reviewer assignment:** component "${component.description}", tier ${component.tier}`,
      `- **Cover text (page 1):** ${cover || "unavailable"}`,
      `- **Owning rule:** classification, paper format (\`paperFormat\` in \`webui/whiskers/records.js\`)`,
      `- **Engine:** ${JSON.stringify(versions().components)}`,
      "",
      "Teach the cover rule to recognise this wording, or record that the cover prints no component.",
    ].join("\n");
  }

  function skipActive() {
    if (!appendController || skipping) return;
    skipping = true;
    active.message = "Skipping";
    appendController.abort();
    reportActivity();
  }

  const savedCounts = { papers: 0, schemes: 0, updates: 0, readings: 0 };
  const recentSaves = [];
  let lastSave;
  function recordSave(kind) {
    savedCounts[kind]++;
    lastSave = performance.now();
    recentSaves.push(lastSave);
  }
  function finishJob(job) {
    const path = job.document.path;
    if (globalThis.PEEP_WORKER && ["saved", "partial"].includes(job.state))
      recordSave(isReading(path) ? "readings" : supportedScheme(job.document) ? "schemes" : "papers");
    problems.delete(path);
    // A scheme waiting for its paper is not a problem; it is tried again later.
    if (["failed", "held", "unknown"].includes(job.state) && !job.waiting) { problems.set(path, job); return; }
    const actions = job.appended ? [{ label: "Browse questions", run() {
      openActivity(false);
      showPaper(paperKey(job.document.classification.paper));
    } }] : [];
    activity.finish({ key: "import:" + path, name: path, actions,
      note: [job.message, job.state === "partial" ? "Review recommended." : "",
        job.document.component ? `Component assigned by you: ${job.document.component.description}.` : ""].filter(Boolean).join(" ") },
    job.waiting ? "waiting" : job.state === "skipped" ? "skipped" : "imported");
  }

  // The jobs straight behind this one that can share its save, one at a time
  // as the save asks for them (library-storage.js saveRoom). follower(next)
  // gives what the save needs of a job, or nothing: the group ends there. A
  // worker is free once its document is prepared (joined, and this job's own at
  // the first call): it starts the file that follows in its slot, so a group
  // can outgrow the workers.
  function joining(followers, follower) {
    let at = batchAt, ended = false;
    return async () => {
      if (at === batchAt) refill(at);
      const next = upcoming[++at], place = at;
      if (ended || !next || interrupted || skipping || next.state !== "queued" || next.document.record?.excluded) return void (ended = true);
      const found = await follower(next);
      if (!found) return void (ended = true);
      followers.push(Object.assign(found, { job: next, joined: () => refill(place) }));
      return found;
    };
  }

  // Schemes already read whose papers the library holds.
  function schemeFollower(job) {
    const hashes = new Set([job.document.sha256]);
    return async (next) => {
      if (!next.slot.prepared || next.scheme || !supportedScheme(next.document) || hashes.has(next.document.sha256)) return;
      const bank = await existing([next.document]);
      if (alreadyHasSource(next.document, bank) || !hasPapers(next.document.classification.paper, (paper) => bank.keys.has(paperKey(paper)))) return;
      hashes.add(next.document.sha256);
      return { file: next.document.file, intakePath: next.document.path, slot: next.slot };
    };
  }

  function applyScheme(job, saved) {
    const summary = saved.summary;
    job.state = saved.warning || !summary || summary.unlinked?.length ? "partial" : "saved";
    job.message = "Mark scheme saved" + (summary ? `: ${summary.entries ?? 0} answer groups, ${summary.linked ?? 0} linked.` : " as a source; no answers were read.") +
      (saved.warning ? " " + saved.warning : "");
  }

  async function runSchemeJob(job) {
    const { document } = job;
    const bank = await existing([document]);
    if (alreadyHasSource(document, bank)) {
      job.state = "held";
      job.message = "This source is already in the library.";
      return;
    }
    if (!hasPapers(document.classification.paper, (paper) => bank.keys.has(paperKey(paper)))) {
      // Not a failure: the scheme stays in the import folder and is tried
      // again once its question paper has been imported.
      job.state = "held";
      job.waiting = true;
      job.message = "Waiting for its question paper to be imported.";
      return;
    }
    job.began = true;
    job.message = "Reading marking information";
    renderActivity();
    // Chosen once this scheme is read, when more are ready.
    const followers = [], gather = joining(followers, schemeFollower(job));
    let saved;
    try { saved = await publishSchemeIntake(getBank(), document.file, document.path, job.slot, gather); }
    finally {
      for (const follower of followers) {
        follower.job.groupSaved = follower.saved;
        follower.job.groupUnknown = follower.unknown;
      }
    }
    applyScheme(job, saved);
    try { stage("refresh"); await refresh(); }
    catch (error) {
      job.state = "partial";
      job.message += " Reopen the library to refresh the view. " + error.message;
      stopForReopen(job);
    }
  }

  async function runSharedJob(job) {
    job.began = true;
    job.message = "Keeping as another original of its paper";
    renderActivity();
    const saved = await publishSharedOriginal(getBank(), job.document.file, job.document.path, globalThis.PEEP_WORKER ? job.slot : undefined);
    job.state = saved.warning ? "partial" : "saved";
    job.message = "Kept as another original of its paper (shared by two syllabi)." + (saved.warning ? " " + saved.warning : "");
    try { stage("refresh"); await refresh(); }
    catch (error) {
      job.state = "partial";
      job.message += " Reopen the library to refresh the view. " + error.message;
      stopForReopen(job);
    }
  }

  async function runMaterialJob(job) {
    const { document } = job;
    if (alreadyHasSource(document, await existing([document]))) {
      job.state = "held";
      job.message = "This source is already in the library.";
      return;
    }
    job.began = true;
    job.message = "Keeping source material";
    renderActivity();
    const followers = [], gather = joining(followers, materialFollower(job));
    let saved;
    try {
      saved = await publishMaterialIntake(getBank(), document.file, document.path, identifiedMaterial(document), job.slot, gather);
    } finally {
      for (const follower of followers) {
        follower.job.groupSaved = follower.saved;
        follower.job.groupUnknown = follower.unknown;
      }
    }
    applyMaterial(job, saved);
    try { stage("refresh"); await refresh(); }
    catch (error) {
      job.state = "partial";
      job.message += " Reopen the library to refresh the view. " + error.message;
      stopForReopen(job);
    }
  }

  // The intake check, with a recording's confirmation.
  function identifiedMaterial(document) {
    const confirmed = document.confirmed ?? document.record?.confirmed;
    return recordingClaim(document) && confirmed
      ? { ...document.classification, confirmation: confirmed.heard
          ? { evidence: confirmed.heard.papers?.fits ? "recording matched to question paper and mark scheme" : confirmed.heard.transcript ? "opening matched to transcript" : "announcement names the paper", by: "Peep", at: confirmed.at, heard: confirmed.heard }
          : { evidence: "filename", by: "library user", at: confirmed.at } } : document.classification;
  }

  // Source material, read as it joins.
  function materialFollower(job) {
    const hashes = new Set([job.document.sha256]);
    return async ({ document, scheme, slot }) => {
      if (scheme || supportedScheme(document) || !supportedMaterial(document) || hashes.has(document.sha256)) return;
      if (alreadyHasSource(document, await existing([document]))) return;
      hashes.add(document.sha256);
      return { file: document.file, intakePath: document.path, identified: identifiedMaterial(document), slot };
    };
  }

  function applyMaterial(job, saved) {
    job.state = saved.warning ? "partial" : "saved";
    const kind = job.document.classification.kind;
    job.message = (kind === "grade_threshold" ? "Grade thresholds saved for their series." : kind === "examiner_report" ? "Examiner report saved for its series."
      : identifiedMaterial(job.document).confirmation?.heard ? "Recording saved: what was heard at its start matched its paper."
      : "Source material saved for its paper.")
      + (saved.warning ? " " + saved.warning : "");
  }

  // Whether a queued job could be saved as a plain new paper: runJob's own
  // conditions, also asked of the papers behind the one being saved.
  async function plainPaper({ document, scheme }) {
    if (scheme || supportedScheme(document) || supportedMaterial(document) || !supportedPaper(document)) return null;
    const bank = await existing([document]);
    if (sharedOriginal(document, bank)) return null;
    const key = paperKey(document.classification.paper);
    if (alreadyHasSource(document, bank) || (!document.provenanceOnly && document.classification.kind === "question_paper" && document.classification.route && bank.keys.has(key))) return null;
    return key;
  }

  // Papers already extracted. Two papers of one identity or one file never
  // share a save: the second is judged against the library on its own turn.
  function paperFollower(job, key) {
    const keys = new Set([key]), hashes = new Set([job.document.sha256]);
    return async (next) => {
      if (!next.slot.prepared) return;
      const nextKey = await plainPaper(next);
      if (nextKey == null || keys.has(nextKey) || hashes.has(next.document.sha256)) return;
      keys.add(nextKey);
      hashes.add(next.document.sha256);
      return { client: next.slot.client, source: catalogueRecord(next.document), options: next.options };
    };
  }

  function applySaved(job, saved) {
    job.appended = saved.reloaded;
    job.state = saved.warning || saved.extractionStatus === "needs_review" ? "partial" : "saved";
    job.message = `${saved.verification.questionCount} questions saved.` + (saved.warning ? " " + saved.warning : "");
  }

  async function runJob(job) {
    const { document, scheme } = job;
    // Saved already, with the paper before it; only its result is still to be recorded.
    if (job.groupSaved || job.groupUnknown) {
      job.began = true;
      if (job.groupUnknown) throw job.groupUnknown;
      if (supportedScheme(document) && !scheme) applyScheme(job, job.groupSaved);
      else if (supportedMaterial(document)) applyMaterial(job, job.groupSaved);
      else {
        applySaved(job, job.groupSaved);
        if (!job.groupSaved.reloaded) stopForReopen(job);
      }
      return;
    }
    if (supportedScheme(document) && !scheme) return runSchemeJob(job);
    if (supportedMaterial(document)) return runMaterialJob(job);
    if (!supportedPaper(document) || scheme) {
      job.state = "held";
      job.message = "Only standalone initial question papers are supported.";
      return;
    }
    const source = catalogueRecord(document);
    const bank = await existing([document]);
    // Its twin may have been saved earlier in this batch.
    if (sharedOriginal(document, bank)) return runSharedJob(job);
    const key = paperKey(document.classification.paper);
    if (alreadyHasSource(document, bank) || (!document.provenanceOnly && document.classification.kind === "question_paper" && document.classification.route && bank.keys.has(key))) {
      job.state = "held";
      job.message = "This source or paper is already in the library.";
      return;
    }
    appendController = new AbortController();
    job.began = true;
    job.message = "Extracting and saving";
    renderActivity();
    // Chosen once this paper's own extraction is done, when more are ready.
    const followers = [], gather = joining(followers, paperFollower(job, key));
    try {
      let saved;
      try { saved = await publishInitialJsAppend(getBank(), source, job.options, appendController.signal, job.slot, gather); }
      finally {
        for (const follower of followers) {
          follower.job.groupSaved = follower.saved;
          follower.job.groupUnknown = follower.unknown;
        }
      }
      applySaved(job, saved);
      if (!saved.reloaded) stopForReopen(job);
      else {
        try { stage("refresh"); await refresh(); }
        catch (error) {
          job.state = "partial";
          job.message += " Reopen the library to refresh the view. " + error.message;
          stopForReopen(job);
        }
      }
    } finally { appendController = undefined; }
  }

  function stopForReopen(job, cause) {
    reopenRequired = interrupted = true;
    reopenReason = `${job.document.path}: ${job.state}: ${job.message}${cause ? ` (${cause.name}: ${cause.message})` : ""}`;
    importRequested = false;
    cancelWorkers();
  }

  async function startImport({ incremental = false, finalChunk = true } = {}) {
    if (reopenRequired) return;
    if (blocked()) return;
    const selected = review.filter(item => item.include);
    if (!selected.length) return;
    maintenance?.yieldToIntake();
    const assignedSchemes = new Set(selected.flatMap((item) => item.scheme ? [item.scheme.sha256] : []));
    // Papers before schemes, so a scheme finds a paper from the same batch.
    const isScheme = (item) => item.classification?.kind === "mark_scheme";
    const batch = selected.filter((item) => !assignedSchemes.has(item.sha256))
      .sort((a, b) => isScheme(a) - isScheme(b) || prioritisedOrder(readPriority(getBank().id))(a, b)).map((document, index) => ({
      document, scheme: document.scheme, state: "queued", message: "Waiting to start",
      slot: { client: extractors[index % width] },
      options: document.component ? { ...options, component: document.component } : options,
    }));
    if (!incremental) {
      resetBatch();
      omitted = review.filter(item => !item.include && item.classification && !assignedSchemes.has(item.sha256)).length;
    }
    batchSize += batch.length;
    // Keep what is not being imported on view; the batch is tracked as jobs.
    review = review.filter(item => !item.include);
    fingerprint = undefined;
    renderReview();
    // A pause that arrived since the check must survive into this batch.
    if (!incremental) interrupted = false;
    const returnPhase = phase;
    setPhase(incremental ? "stream-import" : "import");
    $("save-status").textContent = "Import in progress";
    try {
      await importBatch(batch);
    } finally {
      // Streaming batches reuse their workers until checkDocuments finishes.
      if (!incremental) for (const extractor of extractors) extractor.cancel();
    }
    if (reopenRequired) $("job-announcement").textContent = "Import stopped. Reopen the library before continuing.";
    else if (hostFault && !isChecking()) {
      // Outside a scan nothing else reports it; the next folder check retries.
      $("job-announcement").textContent = `${hostFault.message} The remaining files are still in the import folder.`;
      hostFault = undefined;
    }
    else if (!interrupted && (!isChecking() || finalChunk)) $("job-announcement").textContent = "Import finished. Results are available in Activity.";
    $("save-status").textContent = interrupted && !reopenRequired ? "Import paused"
      : failed || needsReview || reopenRequired ? "Import needs attention" : isChecking() && !finalChunk ? "Import in progress" : "Import complete";
    active = undefined;
    setPhase(returnPhase);
  }

  async function importBatch(batch) {
    upcoming = batch;
    batchAt = 0;
    // The first paper follows the normal path. Other workers only extract
    // independent snapshots; each slot is refilled after its turn to publish.
    const glyphs = width > 1 && batch.length > 1 ? await getBank().glyphAssignments().catch(() => null) : null;
    function prepareAhead(job) {
      // A slot refilled early, when its paper joined a save, is not filled twice.
      if (!job || interrupted || job.slot.ready) return;
      const scheme = supportedScheme(job.document) && !job.scheme;
      if (!glyphs || (!scheme && !supportedPaper(job.document))) return;
      const started = performance.now();
      preparing.add(job);
      async function prepare() {
        if (scheme) await prepareSchemeAhead(job.document.file, job.slot, glyphs);
        else {
          const index = getBank().partial ? await existing([job.document]) : existing();
          if (sharedOriginal(job.document, index) || interrupted) return;
          await job.slot.client.preExtractAppend(job.document.file, job.options, glyphs);
        }
        job.slot.prepared = true;
      }
      job.slot.ready = readImport(job.document, prepare)
        // A stale File or failed worker isn't an import failure. Retry from
        // the verified intake copy during this paper's normal turn.
        // One stopped by the time limit would only take as long again: it fails then.
        .catch((error) => {
          if (error.name === "TimeLimit") job.slot.timedOut = error;
          job.slot.client.cancel();
        })
        .finally(() => {
          job.slot.prepMs = Math.round(performance.now() - started);
          preparing.delete(job);
          if (active) renderActivity();
        });
    }
    for (let i = 1; i < width; i++) prepareAhead(batch[i]);
    let seenPriority = priorityChanges();
    refill = at => prepareAhead(batch[at + width]);
    for (const [index, job] of batch.entries()) {
      // A paper saved with the one before it is recorded even after a pause.
      const recorded = job.groupSaved || job.groupUnknown;
      if (interrupted && !recorded) break;
      // A changed priority reorders only jobs not yet being prepared; the
      // positions keep their extraction slots.
      if (seenPriority !== priorityChanges()) {
        seenPriority = priorityChanges();
        // Slots refilled early (a paper that joined a save) are being prepared too.
        let from = index + width;
        while (batch[from]?.slot.ready) from++;
        const tail = batch.slice(from);
        if (tail.length > 1) {
          const slots = tail.map(item => item.slot), order = prioritisedOrder(readPriority(getBank().id));
          const scheme = (item) => item.document.classification?.kind === "mark_scheme";
          tail.sort((a, b) => scheme(a) - scheme(b) || order(a.document, b.document));
          tail.forEach((item, k) => { item.slot = slots[k]; });
          batch.splice(from, tail.length, ...tail);
        }
      }
      active = job;
      batchAt = index;
      job.state = "active";
      job.message = job.document.classification.route ? "Preparing document" : "Catalogue only";
      renderActivity();
      try {
        // Join the maintenance document lock before rechecking the live bank.
        if (maintenanceActive()) {
          job.message = "Waiting for the current library update";
          renderActivity();
        }
        const waiting = performance.now();
        await navigator.locks.request("peep-whiskers:" + getBank().id, async () => {
          if (interrupted && !recorded) return;
          beginJob(supportedScheme(job.document) ? "import scheme" : "import paper", job.document.file.name,
            { lock: performance.now() - waiting });
          try {
            if (recorded) await runJob(job);
            else await readImport(job.document, () => runJob(job));
          }
          finally { endJob(job.state === "active" ? "error" : job.state); }
        });
      } catch (error) {
        if (error.name === "PublicationUnknown") {
          job.state = "unknown";
          job.message = error.message;
          stopForReopen(job, error.cause);
        } else if (error.name === "AppendHeld") {
          job.state = "held";
          job.message = error.message;
        } else if (["WorkerLoadError", "LibraryBusy"].includes(error.name)) {
          // Not this paper's failure: it stays in the import folder for the retry.
          stopForHostFault(error);
        } else if (skipping) {
          job.state = "skipped";
          job.message = "You skipped this file. It is still in the import folder.";
          if (job.document.record) job.document.record.excluded = true;
        } else if (!interrupted || paused) {
          job.state = error.name === "ConstraintError" ? "skipped" : "failed";
          job.message = error.name === "ConstraintError" ? "Already imported in another tab."
            : error.name === "QuotaExceededError" ? "Browser storage is full. Free some space and retry." : error.message;
          if (job.scheme && job.state === "failed") job.message += " You can retry with the paper alone.";
        }
      }
      if (!job.began) {
        job.slot.client.cancel();
        await job.slot.ready;
      }
      prepareAhead(batch[index + width]);
      skipping = false;
      if (job.state !== "active") {
        done++;
        finished++;
        if (["failed", "unknown"].includes(job.state)) failed++;
        if (job.state === "held") { skipped++; if (!job.waiting) needsReview++; }
        if (job.state === "partial") needsReview++;
        if (job.state === "skipped") skipped++;
        for (const item of [job.document, job.scheme]) {
          if (!item) continue;
          item.attempted = true;
          if (item.record) {
            item.record.failure = ["failed", "held", "unknown"].includes(job.state) && !job.waiting ? job.message : undefined;
            item.record.failureEngine = item.record.failure ? engineStamp : undefined;
            item.record.state = job.state;
          }
        }
        await checkpoint([job.document, job.scheme].filter(Boolean));
        finishJob(job);
      }
      active = undefined;
      renderActivity();
    }
    upcoming = [];
  }

  // Syllabus readings after a look at the folder: refusals that stand are
  // problems like a paper's, and a notice that waits for its syllabus is told once.
  const readingsTold = new Set();
  function showReadings() {
    for (const path of [...problems.keys()].filter(isReading)) problems.delete(path);
    for (const reading of readings.refused()) problems.set(reading.path, { document: reading, state: "failed", message: reading.record.failure });
    for (const reading of readings.waiting()) {
      if (readingsTold.has(reading.path)) continue;
      readingsTold.add(reading.path);
      finishJob({ document: reading, state: "held", waiting: true, message: isTags(reading.path) ? "Waiting for the syllabus it names to be saved." : "Waiting for the syllabus it updates to be saved." });
    }
    renderReview();
  }

  // Save the next syllabus reading as a job of its own. False when there is none
  // or it was left for a later look (syllabus-intake.js).
  async function saveReading() {
    const reading = interrupted ? undefined : readings.take();
    if (!reading) return false;
    const job = active = { document: reading, state: "active", slot: {},
      message: maintenanceActive() ? "Waiting for the current library update" : "Preparing document" };
    batchSize = isStreaming() ? batchSize + 1 : done + 1 + readings.left();
    setPhase(isStreaming() ? "stream-import" : "import");
    const waiting = performance.now();
    try {
      await navigator.locks.request("peep-whiskers:" + getBank().id, async () => {
        if (interrupted) return;
        job.began = true;
        job.message = isTags(reading.path) ? "Checking and saving syllabus tags or links" : "Checking and saving a syllabus reading";
        renderActivity();
        beginJob("import reading", reading.file.name, { lock: performance.now() - waiting });
        try {
          const saved = await readings.save(reading);
          if (saved) Object.assign(job, { state: "saved", message: saved });
        } finally { endJob(job.state === "saved" ? "saved" : "not saved"); }
      });
    } catch (error) {
      job.message = error.message;
      if (error.name === "PublicationUnknown") {
        job.state = "unknown";
        stopForReopen(job);
      } else {
        job.state = "failed";
        readings.refuse(reading, error.message);
      }
    }
    active = undefined;
    if (job.state === "active") { batchSize--; return false; }
    done++;
    finished++;
    if (job.state !== "saved") failed++;
    reading.record.state = job.state;
    await checkpoint([reading]);
    finishJob(job);
    renderActivity();
    return true;
  }

  // Between two groups of files of a long import: one reading a minute at most.
  // The import lists the folder once, so it is looked at again for new readings.
  let readingAt = -Infinity, lookedAt = -Infinity;
  async function readingTurn() {
    if (performance.now() - lookedAt > 600000) { lookedAt = performance.now(); void readings.look(); }
    if (performance.now() - readingAt < 60000) return;
    if (await saveReading()) void readingSaved();
    readingAt = performance.now();
  }

  // With the folder's papers done: its readings, one after another until the
  // folder is due to be checked again. True when that ended them.
  async function saveReadings() {
    const free = () => !hostedViewer && !isBusy() && !blocked() && !interrupted && !paused && !reopenRequired;
    if (!free() || !readings.any()) return false;
    await readings.look();
    if (!free() || !readings.left()) return false;
    const until = performance.now() + checkInterval();
    resetBatch();
    $("save-status").textContent = "Import in progress";
    // One left for later is followed by the next. Three in a row: the library is in use.
    let tries = 3;
    while (tries && readings.left() && performance.now() < until) tries = await saveReading() ? 3 : tries - 1;
    if (done > failed) void readingSaved();
    $("save-status").textContent = interrupted && !reopenRequired ? "Import paused"
      : failed || reopenRequired ? "Import needs attention" : "Import complete";
    setPhase("idle");
    return Boolean(tries && readings.left());
  }

  // One check of the import folder: its documents, then its syllabus readings.
  const scanLocal = trackedCheck(async (background) => {
    await scanDocuments(background);
    return saveReadings();
  });

  async function scanImport(background = false) {
    if (phase === "reset" || blocked()) return;
    if (!background) openImport();
    if (!hostedViewer) return scanLocal(background);
    // Viewer requests own no local workers. A slow response must neither
    // delay a library switch nor send a scan command to the next library.
    const sequence = generation;
    await remote("watch");
    if (sequence === generation) await remote("scan");
  }

  async function scanDocuments(background) {
    if (reopenRequired) { reportCheck("Reopen the library before continuing."); return; }
    if (isBusy() || blocked()) return;
    interrupted = false;
    setPhase("scan");
    // Quiet polling leaves the last review summary visible until work changes.
    if (!background || !fingerprint) reportCheck("Reading the import folder…");
    try {
      const bank = getBank();
      if (bank.dbHandle) {
        const nextStamp = stamp(await bank.dbHandle.getFile());
        // Saves from this tab already refreshed their papers; only reload for outside changes.
        const loaded = bank.loadedFile && stamp(bank.loadedFile);
        if (databaseStamp !== undefined && databaseStamp !== nextStamp && loaded !== nextStamp) {
          if (await reload() === false) throw new Error("Could not refresh the library database.");
        }
        databaseStamp = nextStamp;
      }
      if (!inventory) {
        // Hosted's importer keeps its checks with the server: its own browser is new at every start.
        try { inventory = await openIntake({ id: "dev-js:" + bank.id }, globalThis.PEEP_WORKER ? keptChecks : undefined); }
        catch { cacheWarning(); }
      }
      if (interrupted) { setPhase("idle"); return; }
      const signature = JSON.stringify([databaseStamp, $("router-path").value]);
      if (background && fingerprint === signature && !importRequested) {
        const unchanged = new Map(entries.map(item => [item.path, stamp(item.file)]));
        const found = [];
        let changed = false;
        incomplete = false;
        for await (const entry of discover(bank)) {
          if (interrupted) { setPhase("idle"); return; }
          if (unchanged.get(entry.path) !== stamp(entry.file)) changed = true;
          found.push(entry);
        }
        if (interrupted) { setPhase("idle"); return; }
        if (!changed && found.length === entries.length && !importRequested) {
          setPhase("idle");
          return;
        }
        discovery = found.values();
        discoveryWalks = false;
      } else {
        incomplete = false;
        discovery = discover(bank);
        discoveryWalks = true;
      }
      fingerprint = signature;
      importRequested = !paused;
      setPhase("idle");
      if (await checkDocuments([], null, true, background)) failures = 0;
    } catch (error) {
      entries = [];
      review = [];
      setPhase("idle");
      renderReview();
      fingerprint = undefined;
      failures++;
      importRequested = false;
      reportCheck(`Could not read the library. ${error.message} Will retry automatically.`);
      updateStart();
    }
  }

  activity.onPause((value) => {
    if (hostedViewer) { void remote("pause",value); return; }
    paused = value;
    if (paused) {
      clearTimeout(timer);
      importRequested = false;
      // Finish only the current document. Speculative work is disposable.
      if (isChecking() || isPublishing() || phase === "scan") interrupted = true;
      cancelSpeculation();
    } else if (isChecking() && !interrupted) importRequested = true;
    else {
      fingerprint = undefined;
      scheduleCheck(0);
    }
    renderSummary();
  });

  async function stagePdf(file, requestAccess = false) {
    if (!file || isBusy() || blocked()) return;
    const bank = getBank();
    setPhase("copy");
    $("intake-status").textContent = `Adding ${file.name} to the import folder…`;
    let copied = false;
    try {
      const permission = requestAccess ? await bank.handle.requestPermission({ mode: "readwrite" })
        : await bank.handle.queryPermission({ mode: "readwrite" });
      if (permission !== "granted") {
        pendingCopy = file;
        $("allow-import-write").hidden = false;
        $("intake-status").textContent = `Allow write access to copy ${file.name} into the import folder.`;
        return;
      }
      const { path, added } = await copyToImport(bank, file);
      $("intake-status").textContent = added ? `Added ${path}.`
        : `${path} is already in the folder.`;
      pendingCopy = undefined;
      $("allow-import-write").hidden = true;
      copied = true;
    } catch (error) {
      $("intake-status").textContent = `Could not add ${file.name}. ${error.message}`;
    } finally {
      setPhase("idle");
    }
    if (copied) await scanImport();
  }

  $("refresh-import").onclick = () => void scanImport();
  $("add-archive").onclick = () => $("archive-files").click();
  $("archive-files").onchange = async (event) => {
    const files = [...event.target.files].sort((a, b) => newestFirst(
      { path: a.webkitRelativePath || a.name }, { path: b.webkitRelativePath || b.name }));
    event.target.value = "";
    if (isBusy() || blocked()) return;
    if (!files.length) { $("intake-status").textContent = "The selected folder contains no files."; return; }
    setPhase("copy");
    let copied = 0;
    try {
      for (const [index, file] of files.entries()) {
        $("intake-status").textContent = `Copying archive file ${index + 1} of ${files.length}`;
        const directories = file.webkitRelativePath.split("/").slice(0, -1);
        if ((await copyToImport(getBank(), file, directories)).added) copied++;
      }
      $("intake-status").textContent = `${copied} files added. They will be imported automatically.`;
    } catch (error) { $("intake-status").textContent = `${copied} files added before copying stopped. ${error.message}`; }
    finally { setPhase("idle"); }
    await scanImport();
  };
  $("add-import-pdf").onclick = () => $("import-pdf").click();
  $("allow-import-write").onclick = () => void stagePdf(pendingCopy, true);
  $("import-pdf").onchange = (event) => {
    const [file] = event.target.files;
    event.target.value = "";
    if (!file) return;
    pendingCopy = undefined;
    $("allow-import-write").hidden = true;
    void stagePdf(file);
  };
  document.querySelectorAll("[data-import]").forEach((trigger) => {
    trigger.onclick = () => {
      openImport();
      if (blocked()) { $("import-status").textContent = "Wait for earlier imports to finish copying."; return; }
      if ((!entries.length || interrupted || !fingerprint) && !isBusy()) void scanImport();
    };
  });
  $("retry-review").onclick = () => {
    if (inventory) {
      for (const [path, row] of inventory.rows) if (row.error) inventory.rows.delete(path);
    }
    for (const [key, value] of inspections) if (value.error) inspections.delete(key);
    if (interrupted || !fingerprint) void scanImport();
    else void checkDocuments(entries, preferredScheme, true);
  };
  $("check-runtime").onclick = async () => {
    setPhase("diagnostics");
    $("runtime-status").textContent = "Checking browser runtime…";
    $("runtime-versions").hidden = true;
    try {
      const versions = await client.initialize();
      $("runtime-status").textContent = "Component versions loaded.";
      $("runtime-versions").textContent = JSON.stringify(versions, null, 2);
      $("runtime-versions").hidden = !developerMode;
    } catch (error) {
      $("runtime-status").textContent = error.message;
    } finally {
      setPhase("idle");
    }
  };
  if (globalThis.PEEP_WORKER) {
    // Record concurrency just before a client goes idle, including bursts
    // entirely between reports. One timestamp per level bounds the history.
    const pdfClients = [...extractors, ...maintenance.clients];
    const clients = [...checkClients, ...pdfClients];
    const lastBusy = new Map();
    for (const client of clients) client.onIdle = () => {
      lastBusy.set(clients.filter(item => item.pending.size).length, performance.now());
    };
    let scan = 0, stageKey, stageStart;
    const report = async () => {
      try {
        const ready = Boolean(getBank()?.handle);
        const snapshot = activity.snapshot();
        const update = snapshot.sources.updates.now;
        const updates = maintenance.queue;
        const workers = {
          total: globalThis.PEEP_WORKER.workers ?? width + checkAhead,
          checking: checkClients.filter(client => client.pending.size).length,
          extracting: pdfClients.filter(client => client.pending.size).length,
          writing: databaseWriting,
          prepared: updates.filter(item => item.prepared).length +
            (interrupted ? 0 : upcoming.slice(batchAt + 1, batchAt + width).filter(job => job.slot.prepared).length),
          stage: measuredStage() || publicationStage || update?.note || (active?.state === "active" ? active.message :
            maintenanceActive() ? "Library maintenance" : paused ? "Paused" :
            discovery ? "Scanning" : isChecking() ? "Checking files" : isBusy() ? "Importing" : "Idle")
        };
        workers.peak = workers.checking + workers.extracting;
        const cutoff = performance.now() - 30000;
        for (const [count, time] of lastBusy) if (time >= cutoff) workers.peak = Math.max(workers.peak, count);
        const now = performance.now();
        const key = JSON.stringify([update?.key ?? active?.document.path, workers.stage]);
        if (key !== stageKey) { stageKey = key; stageStart = now; }
        workers.seconds = Math.floor((now - stageStart) / 1000);
        while (recentSaves.length && recentSaves[0] < now - 300000) recentSaves.shift();
        const output = { ...savedCounts, recent: recentSaves.length,
          last: lastSave == null ? null : Math.floor((now - lastSave) / 1000) };
        const queue = interrupted ? [] : upcoming.slice(batchAt + 1, batchAt + 9).map(job => ({
          key: job.document.path, name: job.document.path,
          note: job.slot.prepared ? "Ready to save" : preparing.has(job) ? "Preparing" : "Waiting"
        }));
        if (!queue.length) queue.push(...updates);
        const recordings = review.filter(item => item.awaiting).slice(0, 200)
          .map(waitingRecording);
        const state = { ...snapshot, workers, output, queue, recordings, engine: await engineId, ...readingSnapshot(), timings:timingReports, timingSession:globalThis.PEEP_WORKER.id,
          busy: isBusy() || maintenanceActive(), reopen:reopenRequired || Boolean(maintenanceReopen()), reopenReason:reopenReason ?? (maintenanceReopen() || undefined),
          starting:!ready, summary:[$("activity-headline").textContent, $("activity-note").textContent].join(" · "),
          error:!ready && !$("load-bank").disabled ? $("folder-status").textContent : "",
          hostedPriority:ready ? { chosen:readPriority(getBank().id), pending:pendingFolders().slice(0, 500) } : undefined };
        const body = JSON.stringify(state,(key,value) => ["actions","priority"].includes(key) ? undefined : value);
        const command = await (await request("report","",{method:"POST",body})).json();
        if (ready) {
          activity.setPaused(command.paused);
          const id = getBank().id;
          if (Array.isArray(command.priority) && JSON.stringify(command.priority) !== JSON.stringify(readPriority(id))) setPriority(id, command.priority);
          if (Array.isArray(command.viewed) && JSON.stringify(command.viewed) !== JSON.stringify(viewedDocuments())) setViewed(command.viewed);
          if (Array.isArray(command.exam) && JSON.stringify(command.exam) !== JSON.stringify(examDocuments())) setExamDocuments(command.exam);
          if (JSON.stringify(command.approved ?? []) !== JSON.stringify(approvedUpdates())) setApprovedUpdates(command.approved ?? []);
          // A file taken back from aside is found by a new look at the folder.
          if (setAside(command.aside)) fingerprint = undefined;
          if (command.scan !== scan && !isBusy() && !paused) { scan = command.scan; scheduleCheck(0); }
          // Confirmations from the viewer: only a waiting recording with the same path and bytes.
          const decided = Array.isArray(command.confirm) ? command.confirm : [];
          const match = (item) => decided.find(c => c.path === item.path && c.sha256 === item.sha256);
          const confirming = review.filter(item => item.awaiting && !item.confirmed && match(item));
          for (const { path, heard } of decided) if (heard) matched.set(path, heard);
          if (confirming.length && (isStreaming() || !isBusy())) void confirmRecordings(confirming, item => match(item).at, item => match(item).heard);
        }
      } catch (error) { console.warn(error.message); }
      finally { setTimeout(report,1500); }
    };
    setTimeout(report,500);
  }
  return {
    isBusy,
    // Hosted: held updates the person approved, for the importer (whiskers.js approve).
    approveHeld: keys => remote("approve", keys),
    // Any import work, including background checks and ready papers waiting
    // between batches; maintenance yields to it.
    hasWork: () => isBusy() || (!paused && review.some(item => item.include)),
    maintenancePool: maintenance,
    documentsFinished: () => finished,
    watch() {
      if (sharedViewer) return; // Nothing is imported here.
      if (hostedViewer) return viewer.watch();
      scheduleCheck(0);
    },
    async reset() {
      viewer.reset();
      generation++;
      clearTimeout(timer);
      phase = "reset";
      interrupted = true;
      importRequested = false;
      // Do not abort publication: finish the active document and account
      // for every follower already saved with it. Discard speculative work.
      for (const checker of checkClients) checker.cancel();
      cancelSpeculation();
      await Promise.allSettled(pendingChecks);
      cancelWorkers();
      await Promise.allSettled([...preparing].map(job => job.slot.ready));
      await readings.reset();
      clearTimeout(treeTimer);
      clearTimeout(attentionTimer);
      treeTimer = attentionTimer = undefined;
      treeKey = foldersKey = attentionSent = "";
      remoteState = undefined;
      savedCounts.papers = savedCounts.schemes = savedCounts.updates = savedCounts.readings = recentSaves.length = 0;
      lastSave = undefined;
      reopenRequired = false;
      reopenReason = undefined;
      discovery = undefined;
      interrupted = false;
      matched.clear();
      paused = false;
      fingerprint = undefined;
      databaseStamp = undefined;
      identified = checkFailures = omitted = total = completed = failures = 0;
      inspections.clear();
      entries = [];
      review = [];
      problems.clear();
      readingsTold.clear();
      readingAt = lookedAt = -Infinity;
      scanned = skipping = false;
      resetBatch();
      inventory?.close();
      inventory = undefined;
      warning = "";
      importRequested = false;
      pendingCopy = undefined;
      $("intake-status").textContent = "";
      $("import-status").textContent = "";
      $("retry-review").hidden = true;
      $("allow-import-write").hidden = true;
      phase = "idle";
      renderPhase();
    },
  };
}
