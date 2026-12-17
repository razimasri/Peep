import { openIntake, SchemeQueue } from "./intake-queue.js";
import { ExtractionClient } from "./extraction-client.js";
import { developerMode } from "./development-engine.js";
import { publishInitialJsAppend } from "./library-storage.js";
import { copyToImport, importEntries } from "./peep-folders.js";
import { newestFirst } from "./intake-order.js";
import { button, diagnosticDetails, digest, documentTypes, element, paperKey, paperLabel, seriesKey, setActivityCount, setActivityProgress } from "./ui.js";

const $ = (id) => document.getElementById(id);
const phases = {
  ready: "Extraction engine ready",
  classifying: "Reading document identity",
  extracting: "Extracting document",
  serializing: "Preparing structured results",
};
const stateLabels = {
  held: "Held for review", unknown: "Save unconfirmed",
  queued: "Queued", active: "In progress", saved: "Imported", partial: "Partial · Review required",
  catalogued: "Added to catalogue", failed: "Failed", cancelled: "Cancelled", skipped: "Skipped",
};

const originKey = (origin) => JSON.stringify([origin.source_path, origin.container_sha256 ?? null, origin.member_path ?? "", origin.original_filename]);

function catalogueRecord({ file, classification, sha256, path, origins = [], containers = [] }) {
  return {
    file, sha256, name: file.name, kind: classification.kind,
    intake_path: containers.length ? undefined : path, repository_path: classification.repository_path,
    media_type: classification.media_type, identification: classification, origins,
    papers: classification.paper ? [paperKey(classification.paper)] : [],
    series: classification.series ? [seriesKey(classification.series)] : [],
  };
}

function alreadyHasSource(item, bank) {
  if (item.provenanceOnly) return false;
  return bank.hashes.has(item.sha256) && !(item.classification.route && bank.reusable.has(item.sha256));
}

export function installImport({ bank: getBank, existing, refresh, reload, openActivity, showPaper, showSources, blocked, maintenanceActive = () => false }) {
  let appendController, reopenRequired = false;
  function supportedPaper(item) {
    const c = item.classification;
    return c?.identification_engine === "whiskers-js" && c.kind === "question_paper" &&
      c.validation?.state === "verified" && c.paper && ["cambridge/mcq", "cambridge/written"].includes(c.route) &&
      !item.containers?.length && !item.provenanceOnly && !item.scheme;
  }
  const dialog = $("import-dialog");
  const jobs = [];
  let entries = [];
  let review = [];
  let options;
  let working;
  let backgroundReview = false;
  let checking = false;
  let streaming = false;
  const checkBatchSize = 16;
  let interrupted = false;
  let active;
  let preferredScheme;
  let priorityPath;
  let stagedPath;
  let pendingCopy;
  let timer;
  let paused = false;
  let fingerprint, pauseTime, needsReview = 0;
  let databaseStamp;
  let inventory, discovery, resume, page = 0;
  let visible = [];
  let restored = 0;
  let lastCheckPaint = 0;
  let batchSize = 0, done = 0, failed = 0, skipped = 0, started = 0;
  const groups = new Map();
  const cacheWarning = () => {
    $("queue-warning").textContent = "Browser queue unavailable. Recheck the folder after restarting.";
  };
  async function checkpoint(items, removed = []) {
    if (!inventory || (!items.length && !removed.length)) return;
    const rows = items.map(item => item.record).filter(Boolean);
    try { await inventory.write(rows, removed); }
    catch { cacheWarning(); }
  }
  let importRequested = false;
  let identified = 0, checkFailures = 0, omitted = 0;
  let completed = 0;
  let total = 0;
  let failures = 0;
  const inspections = new Map();
  const stamp = (file) => JSON.stringify([file.size, file.lastModified]);

  function renderCheckSummary() {
    const importing = Math.max(0, batchSize - done);
    $("watch-summary").textContent = importing ? ` · ${importing.toLocaleString()} importing` : "";
  }

  function reportCheck(message) {
    if ($("import-status").textContent !== message) $("import-status").textContent = message;
    if ($("watch-status").textContent !== message) $("watch-status").textContent = message;
    renderCheckSummary();
    const progress = $("import-progress");
    progress.hidden = !checking && working !== "scan";
    progress.max = Math.max(total, 1);
    if (checking && total && !discovery) progress.value = completed;
    else progress.removeAttribute("value");
    if ((checking || working === "scan") && !backgroundReview) {
      setActivityProgress("checks", { completed: Math.min(completed, total), total,
        active: true, indeterminate: !total || Boolean(discovery) });
    }
  }

  function scheduleCheck(delay = 10000) {
    clearTimeout(timer);
    if (paused || !getBank()?.handle) return;
    timer = setTimeout(async () => {
      if (!working && !blocked() && !maintenanceActive()) await scanImport(true);
      scheduleCheck(Math.max(entries.length >= 1000 ? 600000 : 10000, Math.min(120000, 10000 * 2 ** failures)));
    }, delay);
  }

  const client = new ExtractionClient(({ phase }) => {
    const message = phases[phase];
    if (checking && working === "review") reportCheck(checkMessage());
    if (working === "diagnostics") $("runtime-status").textContent = message;
    if (working === "import" && active) {
      active.message = message;
      renderActivity();
    }
  });

  const checkClients = Array.from({ length: 2 }, () => new ExtractionClient(({ phase }) => {
    if (checking && !completed) reportCheck(checkMessage(phase));
  }));
  function checkMessage() {
    const fresh = Math.max(0, completed - restored);
    const scan = discovery ? `Scanning the import folder · ${entries.length.toLocaleString()} files found`
      : `Scanning the import folder · ${completed.toLocaleString()} of ${total.toLocaleString()} files`;
    return `${scan}${fresh ? ` · ${fresh.toLocaleString()} newly identified` : ""}${active ? " · importing " + active.document.file.name : ""}`;
  }
  function cancelWorkers() {
    appendController?.abort();
    client.cancel();
    for (const checker of checkClients) checker.cancel();
  }

  function setWorking(kind) {
    working = kind;
    const changeBank = $("change-bank");
    changeBank.dataset.intakeBusy = kind || checking ? "true" : "false";
    changeBank.disabled = Boolean(kind) || checking || changeBank.dataset.maintenanceBusy === "true";
    $("cancel-review").hidden = !["review", "scan"].includes(kind);
    $("cancel-review").disabled = false;
    for (const id of ["refresh-import", "add-archive", "add-import-pdf", "allow-import-write"]) {
      $(id).disabled = Boolean(kind);
    }
    $("check-runtime").disabled = Boolean(kind);
    if (!checking && !["review", "scan"].includes(kind)) {
      $("import-progress").hidden = true;
      setActivityProgress("checks", { active: false, indeterminate: false });
    }
    renderCheckSummary();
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
    if (review.some(item => item.include)) void startImport();
  }

  function category(item) {
    if (item.include) return "ready";
    if (!item.classification || item.record?.failure || item.conflict || item.excluded || item.classification.readable === false) return "attention";
    if (item.duplicate) return "duplicate";
    if (item.unsupported) return "unsupported";
    return "attention";
  }

  function renderRows(id, label, items, total, make) {
    const box = $(id + "-box");
    box.hidden = !total;
    $(id + "-title").textContent = `${label} (${total.toLocaleString()})`;
    const list = $(id);
    list.replaceChildren(...items.map(make));
    if (total > items.length) list.append(element("li", `…and ${(total - items.length).toLocaleString()} more in the import folder.`, "muted"));
  }

  async function removeCopy(item, original, savedOriginal, control) {
    const keptName = original?.path ?? `library original ${savedOriginal.name}`;
    if (!window.confirm(`Remove ${item.path}?\n\nKeep ${keptName}. Both files will be checked again before removal.`)) return;
    control.disabled = true;
    try {
      const bank = getBank();
      async function resolve(path) {
        const parts = path.split("/");
        if (parts.shift() !== "import" || parts.some(part => !part || part === "." || part === ".." || /[\\:]/.test(part))) throw new Error("Invalid import path.");
        let dir = await bank.handle.getDirectoryHandle("import");
        const name = parts.pop();
        for (const part of parts) dir = await dir.getDirectoryHandle(part);
        return { dir, name, file: await (await dir.getFileHandle(name)).getFile() };
      }
      const kept = original ? (await resolve(original.path)).file : await bank.files.repositoryFile(savedOriginal.path);
      const copy = await resolve(item.path);
      if (!kept || await digest(kept) !== item.sha256 || await digest(copy.file) !== item.sha256) throw new Error("The retained original is unavailable or a file changed. Both files were kept.");
      await copy.dir.removeEntry(copy.name);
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
    for (const record of [inventory?.rows.get(item.path), item.record]) {
      if (!record) continue;
      delete record.failure;
      delete record.error;
      record.excluded = false;
    }
    for (const [key, value] of inspections) if (value.error && JSON.parse(key)[0] === item.path) inspections.delete(key);
    fingerprint = undefined;
    importRequested = true;
    await checkDocuments([{ path: item.path, file: item.file, containers: item.containers }]);
    await scanImport(true);
  }

  const listLimit = 100;
  function renderSummary() {
    const counts = { ready: 0, attention: 0, duplicate: 0, unsupported: 0 };
    const lists = { attention: [], duplicate: [] };
    const types = new Map();
    for (const item of review) {
      const kind = category(item);
      counts[kind]++;
      if (lists[kind] && lists[kind].length < listLimit) lists[kind].push(item);
      if (kind === "unsupported") {
        const type = documentTypes[item.classification.kind] ?? "Unidentified documents";
        types.set(type, (types.get(type) ?? 0) + 1);
      }
    }
    const importing = Math.max(0, batchSize - done);
    const summary = $("import-summary");
    summary.replaceChildren();
    for (const [label, value] of [
      ["Imported", Math.max(0, done - failed - skipped)], ["Importing", importing],
      [paused ? "Ready, paused" : "Ready", counts.ready], ["Needs attention", counts.attention + failed],
      ["Already in library", counts.duplicate], ["Not importable yet", counts.unsupported],
    ]) {
      if (!value) continue;
      const cell = element("div");
      cell.append(element("dt", label), element("dd", value.toLocaleString()));
      summary.append(cell);
    }
    renderRows("import-attention", "Needs attention", lists.attention, counts.attention, (item) => {
      const row = element("li", "", "import-row");
      row.append(element("strong", item.path ?? item.file.name),
        element("p", item.message ?? "Could not identify this file.", "muted"));
      if (!working && !checking) row.append(button(item.conflict ? "Import this copy" : "Try again", () => void importOnly(item)));
      return row;
    });
    renderRows("import-duplicate", "Already in library", lists.duplicate, counts.duplicate, (item) => {
      const row = element("li", "", "import-row");
      row.append(element("strong", item.path ?? item.file.name), element("p", item.message, "muted"));
      const original = review.find(other => other !== item && other.sha256 === item.sha256 &&
        other.path?.startsWith("import/") && !other.path.includes("!/") && !other.blocked);
      const savedOriginal = getBank()?.documents?.find(source => source.sha256 === item.sha256);
      if (item.sha256 && (original || savedOriginal) && item.path?.startsWith("import/") && !item.path.includes("!/") && !working && !checking) {
        const remove = button("Remove this copy", () => void removeCopy(item, original, savedOriginal, remove));
        row.append(remove);
      }
      return row;
    });
    $("import-unsupported-box").hidden = !counts.unsupported;
    $("import-unsupported-title").textContent = `Not importable yet (${counts.unsupported.toLocaleString()})`;
    $("import-unsupported").replaceChildren(...[...types].map(([type, count]) => element("li", `${type}: ${count.toLocaleString()}`)));
    if (!working && !checking && fingerprint) {
      $("import-status").textContent = counts.ready && paused
        ? `${counts.ready.toLocaleString()} ${counts.ready === 1 ? "document is" : "documents are"} ready. Automatic import is paused.`
        : entries.length ? "Up to date. New PDFs in the import folder are imported automatically."
        : "The import folder is empty. Add PDFs to import them.";
    }
    renderCheckSummary();
  }

  async function prepareReview(eligible, previous, defaultScheme) {
    const bank = existing();
    const preferredOriginals = new Map();
    for (const item of eligible) {
      if (!item.classification) continue;
      const prior = preferredOriginals.get(item.sha256);
      if (!prior || (prior.classification.issue && !item.classification.issue)
          || (!prior.classification.route && item.classification.route)) preferredOriginals.set(item.sha256, item);
    }
    for (const item of eligible) {
      if (!item.classification) continue;
      const preferred = preferredOriginals.get(item.sha256);
      if (preferred === item) continue;
      preferred.origins = [...new Map([...preferred.origins, ...item.origins].map((origin) => [originKey(origin), origin])).values()];
      preferred.containers = [...new Set([...(preferred.containers ?? []), ...(item.containers ?? [])])];
    }
    for (const item of eligible) {
      if (!item.classification) continue;
      const { route, kind, issue, paper } = item.classification;
      const savedOrigins = new Set((bank.origins.get(item.sha256) ?? []).map(originKey));
      item.provenanceOnly = alreadyHasSource(item, bank) && item.origins.some((origin) => !savedOrigins.has(originKey(origin)));
      const duplicate = preferredOriginals.get(item.sha256) !== item || alreadyHasSource(item, bank);
      item.blocked = duplicate || item.classification.readable === false || (!item.provenanceOnly && route && kind === "question_paper" && bank.keys.has(paperKey(paper)));
      item.excluded = !item.blocked && Boolean(item.record?.excluded);
      item.duplicate = duplicate || (item.blocked && item.classification.readable !== false);
      item.include = !item.blocked && !item.excluded && !item.record?.failure;
      item.message = item.record?.failure ?? (item.excluded ? "Excluded in an earlier review." : duplicate ? "Already in the library or this selection"
        : item.classification.readable === false ? issue ?? "Unreadable source"
        : item.blocked ? "This paper identity already exists with a different original"
        : issue ?? (item.provenanceOnly ? "Record additional source location (same file content)"
          : route ? (kind === "mark_scheme" ? "Extract marking information" : bank.reusable.has(item.sha256) ? "Extract questions from catalogued source" : "Extract questions") : "Keep as source"));
    }
    for (const item of eligible) {
      if (!item.classification || supportedPaper(item)) continue;
      item.blocked = true;
      item.include = false;
      if (!item.duplicate && !item.record?.failure && item.classification.readable !== false) {
        item.unsupported = true;
        item.message = "Not importable yet: only verified standalone question papers are supported.";
      }
    }
    const groups = new Map();
    for (const item of eligible) {
      if (!item.classification?.route || item.classification.kind !== "question_paper" || item.blocked || item.provenanceOnly) continue;
      const key = paperKey(item.classification.paper);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    }
    // Scheme pairing returns with the JS scheme pipeline.
    const availableSchemes = [];
    const byPaper = new Map();
    for (const scheme of availableSchemes) {
      const key = paperKey(scheme.classification.paper);
      if (!byPaper.has(key)) byPaper.set(key, []);
      byPaper.get(key).push(scheme);
    }
    for (const [key, papers] of groups) {
      for (const item of papers) {
        if (papers.length > 1) {
          item.include = false;
          item.conflict = true;
          item.message = "Several files match this paper. Choose the copy to import.";
        }
        if (!["cambridge/mcq", "cambridge/written"].includes(item.classification.route)) continue;
        item.schemes = (byPaper.get(key) ?? []).filter(scheme => !scheme.record?.failure && !scheme.record?.excluded);
        const prior = previous.get(item.path);
        if (prior?.sha256 === item.sha256 && prior.schemes?.length) {
          item.scheme = item.schemes.find((scheme) => scheme.sha256 === prior.scheme?.sha256);
        } else if (defaultScheme === null && item.schemes.length === 1) {
          item.scheme = item.schemes[0];
        }
        if (item.record?.scheme !== undefined) {
          item.scheme = item.schemes.find(scheme => scheme.sha256 === item.record.scheme);
        }
        if (defaultScheme) item.scheme = item.schemes.find((scheme) => scheme.sha256 === defaultScheme);
      }
    }
    review = eligible;
  }

  async function checkDocuments(next, defaultScheme = null, rememberChoices = false, background = false) {
    if (!background) openImport();
    if (working || checking) {
      $("import-status").textContent = "Wait for the current operation to finish.";
      return;
    }
    interrupted = false;
    const previous = rememberChoices ? new Map(review.map((item) => [item.path, item])) : new Map();
    const scanning = Boolean(discovery);
    entries = [...next];
    preferredScheme = defaultScheme;
    review = [];
    renderReview();
    $("retry-review").hidden = true;
    if (!entries.length && !discovery) {
      setActivityProgress("checks", { completed: 0, total: 0, active: false, indeterminate: false });
      reportCheck("The import folder is empty. Watching for new files.");
      startWhenReady();
      return true;
    }
    const eligible = entries.map(item => ({ ...item, attempted: false }));
    let checkErrors = false;
    options = { router_path: $("router-path").value };
    interrupted = false;
    restored = identified = checkFailures = omitted = completed = 0;
    total = eligible.length;
    backgroundReview = background;
    checking = true;
    setWorking("review");
    reportCheck(checkMessage());
    try {
      const schemes = new SchemeQueue();
      const pending = [];
      const deferred = [];
      async function inspectItem(item, checker) {
        const cacheKey = JSON.stringify([item.path, stamp(item.file), options.router_path]);
        try {
          const old = inventory?.rows.get(item.path);
          if (inventory && !item.containers) {
            item.record = old?.key === cacheKey && old.runtime === inventory.sha256
              ? { ...old } : { key: cacheKey, path: item.path, runtime: inventory.sha256, state: "pending" };
          }
          let cached = inspections.get(cacheKey) ?? (item.record?.classification ? item.record : null);
          if (cached?.classification) restored++;
          if (cached?.error || item.record?.error) throw new Error(cached?.error ?? item.record.error);
          item.classification = structuredClone(cached?.classification ?? item.classification ?? await checker.inspect(item.file, options));
          if (!cached) {
            cached = { classification: structuredClone(item.classification) };
            if (!item.record && !item.containers) inspections.set(cacheKey, cached);
          }
          if (item.record) item.record.classification = cached.classification;
          identified++;
          item.sha256 = item.classification.sha256;
          item.origins ??= [{ source_path: item.path, original_filename: item.file.name, identification: item.classification }];
        } catch (error) {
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
      async function checkChunk(start) {
        while (discovery && !interrupted && eligible.length < start + checkBatchSize) {
          const next = await discovery.next();
          if (next.done) { discovery = undefined; break; }
          entries.push(next.value);
          eligible.push({ ...next.value });
        }
        total = eligible.length;
        const end = Math.min(start + checkBatchSize, eligible.length);
        let cursor = start;
        await Promise.all(checkClients.map(async checker => {
          while (!interrupted && cursor < end) {
            const item = eligible[cursor++];
            await inspectItem(item, checker);
          }
        }));
        await checkpoint(eligible.slice(start, end).filter(({ record }) => {
          if (!record) return false;
          const prior = inventory.rows.get(record.path);
          return !prior || prior.key !== record.key || prior.runtime !== record.runtime ||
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
        const finished = !discovery && end >= eligible.length;
        if (importRequested || streaming || finished) {
          const approved = importRequested || streaming;
          const ready = approved ? schemes.take(pending, existing().keys, finished) : pending;
          await prepareReview(ready, previous, defaultScheme);
          if (interrupted) break;
          if (approved) {
            pending.length = 0;
            if (!streaming) resetBatch();
            streaming = true;
            importRequested = false;
            // One bounded read ahead, including discovery. Always join on cancellation.
            const ahead = finished ? null : checkChunk(offset).then(end => ({ end }), error => ({ error }));
            await startImport({ incremental: true, finalChunk: finished });
            for (const item of ready) if (!item.attempted) deferred.push(item);
            setWorking("review");
            if (ahead) {
              const result = await ahead;
              if (result.error) throw result.error;
              chunk = result.end;
            }
          }
        }
        if (finished) break;
        if (!streaming) chunk = checkChunk(offset);
      }
      if (interrupted) return;
      if (streaming) {
        review = deferred;
        omitted = deferred.length;
        if (batchSize) $("save-status").textContent = failed || needsReview ? "Import needs attention" : "Import complete";
      } else omitted = review.filter(item => !item.include && item.classification).length;
      if (!entries.length) reportCheck("The import folder is empty. Watching for new files.");
      if (scanning && inspections.size) {
        const liveKeys = new Set(entries.map(item => JSON.stringify([item.path, stamp(item.file), options.router_path])));
        for (const key of inspections.keys()) if (!liveKeys.has(key)) inspections.delete(key);
      }
      if (inventory && scanning) {
        const live = new Set(entries.map(item => item.path));
        const removed = [...inventory.rows.keys()].filter(path => !live.has(path));
        for (let i = 0; i < removed.length; i += 512) await checkpoint([], removed.slice(i, i + 512));
      }
      if (checkErrors) {
        $("retry-review").hidden = false;
      }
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
      discovery = undefined;
      checking = false;
      streaming = false;
      if (pauseTime) $("pause-import").click();
      if (interrupted) {
        fingerprint = undefined;
        reportCheck(reopenRequired ? "Reopen the library before continuing." : "Scan stopped. Automatic import paused.");
        $("retry-review").hidden = false;
      }
      setWorking(undefined);
      renderReview();
      backgroundReview = false;
      if (!interrupted && review.length) reportCheck($("import-status").textContent);
      startWhenReady();
    }
  }

  function retry(job) {
    void importOnly(job.document);
  }

  function resetBatch() {
    batchSize = done = failed = skipped = needsReview = 0;
    started = performance.now();
    groups.clear();
    $("queue-summary").textContent = "";
    $("queue-breakdown").replaceChildren();
  }

  function groupFor(item) {
    const { kind, paper, series } = item.classification;
    const key = [paper?.[1] ?? series?.[1] ?? "Other", documentTypes[kind] ?? kind].join(" · ");
    if (!groups.has(key)) groups.set(key, { key, total: 0, finished: 0, failed: 0 });
    return groups.get(key);
  }

  function showGroups() {
    if (!$("queue-groups").open) return;
    const list = $("queue-breakdown");
    list.replaceChildren();
    for (const group of groups.values()) {
      list.append(element("li", group.key + " · " + group.finished + "/" + group.total + " processed · " + group.failed + " failed"));
    }
  }

  function addActivity(job) {
    job.row = element("li", "", "activity-row");
    job.status = element("span", "", "job-state");
    job.note = element("p", "", "muted");
    job.actions = element("div", "", "actions");
    job.row.append(element("strong", job.document.path ?? job.document.file.name), job.status, job.note, job.actions);
    $("job-list").prepend(job.row);
    jobs.unshift(job);
    if (jobs.length > 40) {
      const old = jobs.pop();
      old.row.remove();
      for (const url of old.sourceURLs?.values() ?? []) URL.revokeObjectURL(url);
    }
  }

  function renderActivity() {
    if (checking && streaming) reportCheck(checkMessage());
    $("activity-empty").hidden = Boolean(jobs.length);
    const running = working === "import" || streaming;
    const remaining = Math.max(0, batchSize - done);
    setActivityCount("imports", running ? remaining : 0);
    renderSummary();
    if (batchSize) {
      setActivityProgress("imports", { completed: done, total: batchSize, active: running, indeterminate: false });
      const elapsed = ((pauseTime ?? performance.now()) - started) / 60000;
      const rate = running && done >= 3 && elapsed > 0 ? done / elapsed : 0;
      const eta = rate && remaining && running && !checking ? " · ~" + Math.ceil(remaining / rate) + " min left" : "";
      $("queue-summary").textContent = [
        (running ? remaining - Number(Boolean(active)) : 0) + " queued",
        Number(Boolean(active)) + " processing", (done - failed - skipped) + " completed",
        skipped + " skipped", failed + " failed",
      ].join(" · ") + (rate ? " · " + rate.toFixed(1) + " jobs/min" : "") + eta;
    }
    $("activity-controls").hidden = !running;
    if (running) {
      $("batch-status").textContent = pauseTime ? (active ? "Pausing after this document" : "Paused") : active ? "Importing documents…" : "Waiting for checked files";
      if (active) active.note.textContent = active.message;
    }
    $("cancel-import").disabled = interrupted;
    for (const job of jobs) {
      if (job.retryButton) job.retryButton.disabled = Boolean(working) || checking;
      if (job.renderedState === job.state) continue;
      job.row.dataset.status = job.state;
      job.status.textContent = stateLabels[job.state];
      job.note.textContent = job.state === "active" ? "Importing…" : job.message;
      job.renderedState = job.state;
      const actions = job.actions;
      actions.replaceChildren();
      if ((job.result?.questions?.length || job.appended) && ["saved", "partial"].includes(job.state)) {
        const link = element("a", "Browse questions");
        link.href = "#questions";
        link.onclick = (event) => {
          event.preventDefault();
          openActivity(false);
          showPaper(paperKey(job.document.classification.paper));
        };
        actions.append(link);
      }
      if (job.state === "catalogued") {
        const link = element("a", "View source");
        link.href = "#sources";
        link.onclick = (event) => {
          event.preventDefault();
          openActivity(false);
          showSources(job.document.file.name);
        };
        actions.append(link);
      }
      if (job.state === "failed") {
        for (const [source, label] of [[job.document, "Open file"], [job.scheme, "Open mark scheme"]]) {
          if (!source?.file) continue;
          const isPdf = source.classification.media_type === "application/pdf";
          job.sourceURLs ??= new Map();
          if (!job.sourceURLs.has(source.file)) {
            const type = isPdf ? "application/pdf" : "application/octet-stream";
            job.sourceURLs.set(source.file, URL.createObjectURL(source.file.slice(0, source.file.size, type)));
          }
          const link = element("a", isPdf ? label : "Download original");
          link.href = job.sourceURLs.get(source.file);
          if (isPdf) {
            link.target = "_blank";
            link.rel = "noopener";
          } else link.download = source.file.name;
          actions.append(link);
        }
      }
      if (job.state === "failed" || job.state === "cancelled") {
        job.retryButton = button("Try again", () => retry(job));
        job.retryButton.disabled = Boolean(working) || checking;
        actions.append(job.retryButton);
      }
      if (job.result) {
        actions.append(diagnosticDetails("Extraction diagnostics", {
          source: job.document.file.name,
          mark_scheme: job.scheme?.file?.name ?? null,
          paper: job.document.classification.paper ?? null,
          runs: job.result.runs ?? [],
          errors: job.result.errors ?? [],
        }));
      }
      actions.hidden = !actions.childElementCount;
    }
  }

  async function runJob(job) {
    const { document, scheme } = job;
    if (!supportedPaper(document) || scheme) {
      job.state = "held";
      job.message = "Only standalone initial question papers are supported.";
      return;
    }
    const source = catalogueRecord(document);
    const bank = existing();
    const key = paperKey(document.classification.paper);
    if (alreadyHasSource(document, bank) || (!document.provenanceOnly && document.classification.kind === "question_paper" && document.classification.route && bank.keys.has(key))) {
      job.state = "held";
      job.message = "This source or paper is already in the library.";
      return;
    }
    appendController = new AbortController();
    job.message = "Extracting and saving";
    renderActivity();
    try {
      const saved = await publishInitialJsAppend(getBank(), source, job.options, appendController.signal);
      job.appended = saved.reloaded;
      job.state = saved.warning || saved.extractionStatus === "needs_review" ? "partial" : "saved";
      job.message = `${saved.verification.questionCount} questions saved.` + (saved.warning ? " " + saved.warning : "");
      if (!saved.reloaded) stopForReopen();
      else {
        try { await refresh(); }
        catch (error) {
          job.state = "partial";
          job.message += " Reopen the library to refresh the view. " + error.message;
          stopForReopen();
        }
      }
    } finally { appendController = undefined; }
  }

  function stopForReopen() {
    reopenRequired = interrupted = true;
    importRequested = false;
    cancelWorkers();
  }

  async function startImport({ incremental = false, finalChunk = true } = {}) {
    if (reopenRequired) return;
    if (blocked()) return;
    const selected = review.filter(item => item.include);
    if (!selected.length) return;
    const assignedSchemes = new Set(selected.flatMap((item) => item.scheme ? [item.scheme.sha256] : []));
    const batch = selected.filter((item) => !assignedSchemes.has(item.sha256)).sort(newestFirst).map((document) => ({
      document, scheme: document.scheme, options, state: "queued", message: "Waiting to start",
    }));
    if (!incremental) {
      resetBatch();
      omitted = review.filter(item => !item.include && item.classification && !assignedSchemes.has(item.sha256)).length;
    }
    batchSize += batch.length;
    for (const job of batch) groupFor(job.document).total++;
    showGroups();
    review = [];
    fingerprint = undefined;
    priorityPath = undefined;
    stagedPath = undefined;
    renderReview();
    interrupted = false;
    setWorking("import");
    $("batch-status").textContent = "Importing documents…";
    $("save-status").textContent = "Import in progress";
    for (const [index, job] of batch.entries()) {
      if (pauseTime) await new Promise(resolve => { resume = resolve; });
      if (interrupted) break;
      active = job;
      $("queue-next").textContent = batch[index + 1] ? "Next · " + batch[index + 1].document.path : "";
      const next = batch[index + 1];
      if (next) addActivity(next);
      if (!job.row) addActivity(job);
      else $("job-list").prepend(job.row);
      job.state = "active";
      job.message = job.document.classification.route ? "Preparing document" : "Catalogue only";
      renderActivity();
      try {
        // Join the maintenance document lock before rechecking the live bank.
        if (maintenanceActive()) {
          job.message = "Waiting for the current library update";
          renderActivity();
        }
        await navigator.locks.request("peep-whiskers:" + getBank().id, async () => {
          if (!interrupted) await runJob(job);
        });
      } catch (error) {
        if (error.name === "PublicationUnknown") {
          job.state = "unknown";
          job.message = error.message;
          stopForReopen();
        } else if (error.name === "AppendHeld") {
          job.state = "held";
          job.message = error.message;
        } else if (!interrupted) {
          job.state = error.name === "ConstraintError" ? "skipped" : "failed";
          job.message = error.name === "ConstraintError" ? "Already imported in another tab."
            : error.name === "QuotaExceededError" ? "Browser storage is full. Free some space and retry." : error.message;
          if (job.scheme && job.state === "failed") job.message += " You can retry with the paper alone.";
        }
      }
      if (job.state === "active") {
        job.state = "cancelled";
        job.message = "Stopped before publication.";
      } else {
        done++;
        const group = groupFor(job.document);
        group.finished++;
        if (["failed", "unknown"].includes(job.state)) { failed++; group.failed++; }
        if (job.state === "held") { skipped++; needsReview++; }
        if (job.state === "partial") needsReview++;
        if (job.state === "skipped") skipped++;
        showGroups();
        for (const item of [job.document, job.scheme]) {
          if (!item) continue;
          item.attempted = true;
          if (item.record) {
            item.record.failure = ["failed", "held", "unknown"].includes(job.state) ? job.message : undefined;
            item.record.state = job.state;
          }
        }
        await checkpoint([job.document, job.scheme].filter(Boolean));
      }
      active = undefined;
      renderActivity();
      // Diagnostics have been rendered. Release potentially large question trees.
      delete job.result;
    }
    if (interrupted) {
      for (const pending of jobs) {
        if (pending.state !== "queued") continue;
        pending.state = "cancelled";
        pending.message = "Stopped before publication.";
      }
    }
    $("queue-next").textContent = "";
    if (pauseTime && !incremental) $("pause-import").click();
    if (reopenRequired) $("job-announcement").textContent = "Import stopped. Reopen the library before continuing.";
    else if (interrupted) $("job-announcement").textContent = "Import cancelled. Completed documents are available in the library.";
    else $("job-announcement").textContent = checking && !finalChunk ? "Importing checked files while document checks continue." : "Import finished. Results are available in Activity.";
    $("save-status").textContent = failed || needsReview || interrupted
      ? "Import needs attention" : checking && !finalChunk ? "Import in progress" : "Import complete";
    active = undefined;
    setWorking(undefined);
  }

  async function scanImport(background = false) {
    if (!background) openImport();
    if (reopenRequired) { reportCheck("Reopen the library before continuing."); return; }
    if (working || checking || blocked()) return;
    interrupted = false;
    setWorking("scan");
    // Quiet polling leaves the last review summary visible until work changes.
    if (!background || !fingerprint) reportCheck("Reading the import folder…");
    try {
      const bank = getBank();
      if (bank.dbHandle) {
        const nextStamp = stamp(await bank.dbHandle.getFile());
        if (databaseStamp !== undefined && databaseStamp !== nextStamp) {
          if (await reload() === false) throw new Error("Could not refresh the library database.");
        }
        databaseStamp = nextStamp;
      }
      if (!inventory) {
        try { inventory = await openIntake({ id: "dev-js:" + bank.id }); }
        catch { cacheWarning(); }
      }
      if (interrupted) { setWorking(undefined); return; }
      const signature = JSON.stringify([databaseStamp, $("router-path").value]);
      if (background && fingerprint === signature && !importRequested) {
        const unchanged = new Map(entries.map(item => [item.path, stamp(item.file)]));
        const found = [];
        let changed = false;
        for await (const entry of importEntries(bank)) {
          if (interrupted) { setWorking(undefined); return; }
          if (unchanged.get(entry.path) !== stamp(entry.file)) changed = true;
          found.push(entry);
        }
        if (!changed && found.length === entries.length && !importRequested) {
          setWorking(undefined);
          return;
        }
        discovery = found.values();
      } else discovery = importEntries(bank);
      fingerprint = signature;
      importRequested = !paused;
      setWorking(undefined);
      if (await checkDocuments([], null, true, background)) failures = 0;
    } catch (error) {
      entries = [];
      review = [];
      setWorking(undefined);
      renderReview();
      fingerprint = undefined;
      failures++;
      importRequested = false;
      reportCheck(`Could not read the library. ${error.message} Will retry automatically.`);
      updateStart();
    }
  }

  $("queue-groups").ontoggle = showGroups;
  $("pause-import").onclick = () => {
    if (pauseTime) {
      started += performance.now() - pauseTime;
      pauseTime = undefined;
      resume?.();
      resume = undefined;
    } else pauseTime = performance.now();
    $("pause-import").textContent = pauseTime ? "Resume" : "Pause";
    renderActivity();
  };
  function setPaused(value) {
    paused = value;
    for (const id of ["pause-watch", "pause-auto-import"]) $(id).textContent = paused ? "Resume automatic import" : "Pause automatic import";
    if (paused) clearTimeout(timer);
    else scheduleCheck(0);
    $("watch-status").textContent = paused ? "Automatic import paused. Current work will finish." : "Watching the import folder.";
    renderSummary();
  }
  $("pause-watch").onclick = $("pause-auto-import").onclick = () => setPaused(!paused);
  $("review-intake").onclick = openImport;

  async function stagePdf(file, requestAccess = false) {
    if (!file || working || blocked()) return;
    const bank = getBank();
    setWorking("copy");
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
      stagedPath = path;
      $("intake-status").textContent = added ? `Added ${path}.`
        : `${path} is already in the folder.`;
      pendingCopy = undefined;
      $("allow-import-write").hidden = true;
      copied = true;
    } catch (error) {
      $("intake-status").textContent = `Could not add ${file.name}. ${error.message}`;
    } finally {
      setWorking(undefined);
    }
    if (copied) await scanImport();
  }

  $("refresh-import").onclick = () => void scanImport();
  $("add-archive").onclick = () => $("archive-files").click();
  $("archive-files").onchange = async (event) => {
    const files = [...event.target.files].sort((a, b) => newestFirst(
      { path: a.webkitRelativePath || a.name }, { path: b.webkitRelativePath || b.name }));
    event.target.value = "";
    if (working || checking || blocked()) return;
    if (!files.length) { $("intake-status").textContent = "The selected folder contains no files."; return; }
    setWorking("copy");
    let copied = 0;
    try {
      for (const [index, file] of files.entries()) {
        $("intake-status").textContent = `Copying archive file ${index + 1} of ${files.length}`;
        const directories = file.webkitRelativePath.split("/").slice(0, -1);
        if ((await copyToImport(getBank(), file, directories)).added) copied++;
      }
      $("intake-status").textContent = `${copied} files added. They will be imported automatically.`;
    } catch (error) { $("intake-status").textContent = `${copied} files added before copying stopped. ${error.message}`; }
    finally { setWorking(undefined); }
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
      if ((!entries.length || interrupted || !fingerprint) && !working) void scanImport();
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
  $("cancel-review").onclick = () => {
    importRequested = false;
    if (!paused) $("pause-watch").click();
    if (pauseTime) $("pause-import").click();
    interrupted = true;
    $("cancel-review").disabled = true;
    $("import-status").textContent = "Cancelling document check…";
    cancelWorkers();
  };
  $("cancel-import").onclick = () => {
    importRequested = false;
    if (!paused) $("pause-watch").click();
    if (pauseTime) $("pause-import").click();
    interrupted = true;
    $("cancel-import").disabled = true;
    $("batch-status").textContent = "Cancelling unfinished work…";
    cancelWorkers();
  };
  $("check-runtime").onclick = async () => {
    setWorking("diagnostics");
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
      setWorking(undefined);
    }
  };
  return {
    isBusy: () => Boolean(working) || checking || streaming,
    isForegroundBusy: () => (streaming && batchSize > done) || (Boolean(working) && working !== 'scan' && !(working === 'review' && backgroundReview)),
    watch() {
      $("library-watch").hidden = !getBank()?.handle;
      scheduleCheck(0);
    },
    reset() {
      reopenRequired = false;
      clearTimeout(timer);
      cancelWorkers();
      for (const checker of checkClients) checker.cancel();
      discovery = undefined;
      checking = false; streaming = false;
      paused = false;
      fingerprint = undefined;
      databaseStamp = undefined;
      identified = checkFailures = omitted = total = completed = failures = 0;
      inspections.clear();
      for (const id of ["pause-watch", "pause-auto-import"]) $(id).textContent = "Pause automatic import";
      $("watch-status").textContent = "Watching the import folder.";
      entries = [];
      review = [];
      for (const job of jobs) {
        for (const url of job.sourceURLs?.values() ?? []) URL.revokeObjectURL(url);
      }
      jobs.length = 0;
      resetBatch();
      inventory?.close();
      inventory = undefined;
      $("queue-warning").textContent = "";
      importRequested = false;
      setActivityProgress(null);
      priorityPath = undefined;
      stagedPath = undefined;
      pendingCopy = undefined;
      $("job-list").replaceChildren();
      $("intake-status").textContent = "";
      $("import-status").textContent = "";
      $("retry-review").hidden = true;
      $("allow-import-write").hidden = true;
      renderReview();
      renderActivity();
    },
  };
}
