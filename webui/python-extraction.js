import { openIntake, SchemeQueue } from "./intake-queue.js";
import { ExtractionClient } from "./extraction-client.js";
import { browserEngine, jsImport, developerMode } from "./development-engine.js";
import { publishImport, publishInitialJsAppend } from "./library-storage.js";
import { copyToImport, importEntries } from "./peep-folders.js";
import { newestFirst } from "./intake-order.js";
import { button, diagnosticDetails, digest, documentTypes, element, paperKey, paperLabel, seriesKey, setActivityCount, setActivityProgress } from "./ui.js";

const $ = (id) => document.getElementById(id);
const phases = {
  native_extraction: "Extracting with local Python",
  loading_runtime: "Starting Python runtime",
  loading_dependencies: "Waiting for extraction dependencies",
  ready: "Python runtime ready",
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
    $("inventory-summary").textContent = total || entries.length
      ? entries.length + " discovered · " + identified + " identified · " + checkFailures + " check failures · " + omitted + " excluded"
        + (restored ? " · " + restored + " reused checks" : "")
      : "";
    const waiting = checking ? 0 : review.filter((item) => item.classification && !item.blocked).length;
    $("watch-summary").textContent = checking ? ` · ${completed.toLocaleString()} of ${total.toLocaleString()} checked`
      : waiting ? ` · ${waiting} to review` : "";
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
    if (checking || working === "scan") {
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
  }, { engine: browserEngine });

  const checkClients = Array.from({ length: 2 }, () => new ExtractionClient(({ phase }) => {
    if (checking && !completed) reportCheck(checkMessage(phase));
  }, { engine: browserEngine }));
  function checkMessage(phase) {
    const progress = discovery ? `Discovering · ${entries.length} files found · ${completed} checked` : `Checked ${completed.toLocaleString()} of ${total.toLocaleString()} files`;
    const queued = Math.max(0, batchSize - done - Number(Boolean(active)));
    return `${progress}${phase && completed === 0 ? ' · ' + (phases[phase] ?? phase) : ''}${streaming ? ` · ${queued} queued` : ''}${active ? ' · importing ' + active.document.file.name : ''}`;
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
    document.querySelectorAll("[data-import]").forEach((control) => {
      control.disabled = kind === "import" || kind === "diagnostics";
    });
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
    $("import-location").textContent = `Import from ${getBank().name}/import.`;
    if (jsImport) $("import-location").textContent += " JavaScript alpha · standalone question papers only; extraction requires review.";
    if (!dialog.open) dialog.showModal();
  }

  function updateStart() {
    const selected = review.filter((item) => item.include);
    const keys = selected.filter((item) => item.classification.route && item.classification.kind === "question_paper" && !item.provenanceOnly).map((item) => paperKey(item.classification.paper));
    const conflict = new Set(keys).size < keys.length;
    const attachments = new Map(selected.filter((item) => item.scheme).map((item) => [item.scheme.sha256, item]));
    const count = new Set([...selected.map((item) => item.sha256), ...attachments.keys()]).size;
    for (const item of visible) {
      if (!item.checkbox) continue;
      const attachedTo = attachments.get(item.sha256);
      item.checkbox.checked = Boolean(attachedTo) || item.include;
      item.checkbox.disabled = Boolean(working || attachedTo);
      item.status.textContent = attachedTo ? `Included with ${attachedTo.file.name}` : item.summary;
      if (item.priority) {
        const first = priorityPath === item.path;
        item.priority.textContent = first ? "First in queue" : "Process first";
        item.priority.setAttribute("aria-pressed", first);
        item.priority.disabled = Boolean(working);
      }
    }
    const reviewBusy = ["review", "scan"].includes(working);
    const start = $("start-import");
    start.setAttribute("aria-busy", reviewBusy ? "true" : "false");
    start.disabled = reopenRequired || streaming || importRequested || (working ? !reviewBusy : !selected.length || conflict);
    start.textContent = importRequested ? "Import queued" : count ? `Import ${count.toLocaleString()} ${count === 1 ? 'file' : 'files'}` : "Import all";
    if (jsImport) start.textContent += " · JS alpha";
    if (!working && review.length) {
      const skipped = review.filter(item => !item.include && !attachments.has(item.sha256)).length;
      $("import-status").textContent = conflict ? "Choose one version of each duplicated paper in Files and options."
        : `${count ? `${count.toLocaleString()} ${count === 1 ? 'file' : 'files'} ready to import` : 'No new files to import'}${skipped ? ` · ${skipped.toLocaleString()} skipped` : ''}.`;
      if (conflict) $("import-options").open = true;
    }
    renderCheckSummary();
  }

  function startWhenReady() {
    if (!importRequested) return;
    importRequested = false;
    updateStart();
    if (!$("start-import").disabled) void startImport();
  }

  function renderReview() {
    const list = $("import-review");
    list.replaceChildren();
    for (const item of visible) {
      delete item.checkbox;
      delete item.status;
      delete item.priority;
    }
    page = Math.max(0, Math.min(page, Math.ceil(review.length / 50) - 1));
    $("review-page").textContent = review.length ? (page * 50 + 1) + "-" + Math.min(review.length, page * 50 + 50) + " of " + review.length : "";
    $("review-prev").disabled = !page;
    $("review-next").disabled = (page + 1) * 50 >= review.length;
    visible = review.slice(page * 50, page * 50 + 50);
    for (const item of visible) {
      const row = element("li", "", "import-row");
      const selectable = item.classification && !item.blocked;
      const title = element(selectable ? "label" : "div", "", "review-file");
      const identity = item.classification?.paper;
      const type = documentTypes[item.classification?.kind];
      const description = [type, paperLabel(identity)].filter(Boolean).join(" · ");
      const reference = item.classification?.syllabus_reference;
      item.summary = [description, reference?.subject, reference?.component?.name, reference?.advisory, item.message].filter(Boolean).join(" · ");
      item.status = element("p", item.summary, "muted");
      item.status.id = `import-document-note-${list.childElementCount + 1}`;
      if (selectable) {
        const check = element("input");
        check.type = "checkbox";
        check.setAttribute("aria-describedby", item.status.id);
        check.onchange = () => {
          item.include = check.checked;
          if (item.record) {
            item.record.excluded = !item.include;
            if (item.include) delete item.record.failure;
            void checkpoint([item]);
          }
          if (!item.include && priorityPath === item.path) priorityPath = undefined;
          updateStart();
        };
        title.append(check);
        item.checkbox = check;
      }
      title.append(element("strong", item.path ?? item.file.name));
      row.append(title, item.status);
      const original = item.blocked && review.find(other => other !== item && other.sha256 === item.sha256 &&
        other.path?.startsWith("import/") && !other.path.includes("!/") && !other.blocked);
      const savedOriginal = item.blocked && getBank()?.documents?.find(source => source.sha256 === item.sha256);
      if (item.blocked && item.sha256 && (original || savedOriginal) && item.path?.startsWith("import/") && !item.path.includes("!/") && !working) {
        const remove = button("Remove identical copy", async () => {
          const keptName = original?.path ?? `library original ${savedOriginal.name}`;
          if (!window.confirm(`Remove ${item.path}?\n\nKeep ${keptName}. Both files will be checked again before removal.`)) return;
          remove.disabled = true;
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
            remove.disabled = false;
          }
        });
        row.append(remove);
      }
      if (selectable) {
        item.priority = button("Process first", () => {
          priorityPath = priorityPath === item.path ? undefined : item.path;
          if (priorityPath) {
            item.include = true;
            if (item.record) {
              item.record.excluded = false;
              delete item.record.failure;
              void checkpoint([item]);
            }
          }
          updateStart();
        });
        item.priority.setAttribute("aria-label", `Process ${item.file.name} first`);
        item.priority.className = "import-priority";
        row.append(item.priority);
      }

      if (item.schemes?.length) {
        const picker = element("div", "", "scheme-picker");
        const label = element("label", "Mark scheme");
        const select = element("select");
        select.id = `import-mark-scheme-${list.childElementCount + 1}`;
        label.htmlFor = select.id;
        select.disabled = Boolean(working);
        select.append(new Option("Extract paper alone", ""));
        for (const scheme of item.schemes) select.append(new Option(scheme.file.name, scheme.sha256));
        select.value = item.scheme?.sha256 ?? "";
        select.onchange = () => {
          item.scheme = item.schemes.find((scheme) => scheme.sha256 === select.value);
          if (item.record) {
            item.record.scheme = select.value;
            void checkpoint([item]);
          }
          updateStart();
        };
        picker.append(label, select);
        row.append(picker);
      }
      list.append(row);
    }
    updateStart();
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
      item.include = !item.blocked && !item.record?.excluded && !item.record?.failure;
      const prior = previous.get(item.path);
      if (!item.blocked && !item.record?.failure && prior?.sha256 === item.sha256 && !prior.blocked) item.include = prior.include;
      item.message = item.record?.failure ?? (duplicate ? "Already in the library or this selection"
        : item.classification.readable === false ? issue ?? "Unreadable source"
        : item.blocked ? "This paper identity already exists with a different original"
        : issue ?? (item.provenanceOnly ? "Record additional source location (same file content)"
          : route ? (kind === "mark_scheme" ? "Extract marking information" : bank.reusable.has(item.sha256) ? "Extract questions from catalogued source" : "Extract questions") : "Keep as source"));
    }
    if (jsImport) {
      for (const item of eligible) {
        if (!item.classification || supportedPaper(item)) continue;
        item.blocked = true;
        item.include = false;
        item.message = "Held: JavaScript import requires a verified standalone question paper.";
      }
    }
    const groups = new Map();
    for (const item of eligible) {
      if (!item.classification?.route || item.classification.kind !== "question_paper" || item.blocked || item.provenanceOnly) continue;
      const key = paperKey(item.classification.paper);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    }
    const availableSchemes = jsImport ? [] : [
      ...eligible.filter((item) => item.classification?.kind === "mark_scheme" && item.classification.paper && !item.blocked),
      ...await bank.schemes(groups),
    ];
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
          item.message = "Multiple originals match this paper. Choose one.";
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
          if (!jsImport && item.classification.kind === "archive" && !item.containers?.length) {
            try {
              // Keep the container bytes available even after successful intake
              // publication removes the original filesystem entry.
              item.file = new File([await item.file.arrayBuffer()], item.file.name, { type: "application/zip" });
              const expanded = await checker.expand(item.file, options);
              // Expanded bytes belong only to this review, never the persistent queue.
              item.classification.archive_state = "expanded";
              for (const member of expanded.members) {
                const data = Uint8Array.from(atob(member.data_base64), (char) => char.charCodeAt(0));
                eligible.push({ file: new File([data], member.filename, { type: member.classification.media_type }),
                  path: `${item.path}!/${member.member_path}`, classification: member.classification,
                  containers: [item], origins: [{ ...member.origin, source_path: item.path, identification: member.classification }] });
              }
            } catch (error) {
              item.classification.archive_state = "rejected";
              item.classification.issue = `Archive expansion rejected. ${error.message} The original can be kept for reference.`;
            }
          }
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
        $("save-status").textContent = failed || needsReview || checkErrors
          ? "Import needs attention" : batchSize ? "Import complete" : "No files imported";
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
        reportCheck(reopenRequired ? "Reopen the library before continuing." : "Document check cancelled. Automatic checks paused.");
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
    fingerprint = undefined;
    const selected = [job.document, job.scheme].filter(Boolean);
    for (const item of selected) if (item.record) delete item.record.failure;
    void checkDocuments(selected, job.scheme?.sha256 ?? "");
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
    setActivityCount("imports", running ? remaining : Number(checking));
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
        job.retryButton = button("Review and retry", () => retry(job));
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
    if (jsImport && (!supportedPaper(document) || scheme)) {
      job.state = "held";
      job.message = "Only standalone initial question papers are supported.";
      return;
    }
    let source = catalogueRecord(document);
    let publicationScheme = scheme ? catalogueRecord(scheme) : null;
    const bank = existing();
    const key = paperKey(document.classification.paper);
    if (alreadyHasSource(document, bank) || (!document.provenanceOnly && document.classification.kind === "question_paper" && document.classification.route && bank.keys.has(key))) {
      job.state = jsImport ? "held" : "skipped";
      job.message = "This source or paper is already in the library.";
      return;
    }

    if (jsImport) {
      appendController = new AbortController();
      job.message = "Extracting and saving with JavaScript";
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
      return;
    }

    let paper;
    let priorRecords;
    if (document.classification.route && !document.provenanceOnly) {
      const priorPaper = document.classification.kind === "mark_scheme" ? await bank.paperRecord(key) : null;
      const priorResult = priorPaper?.result ?? scheme?.extraction_result;
      priorRecords = priorResult?.records;
      const mcqScheme = priorPaper && priorResult.records.extraction_run.some(run =>
        run.importer_name.includes('mcq'));
      let extractionFile = document.file;
      let schemeFile = scheme?.file;
      if (mcqScheme) {
        // A scheme can arrive in a later checked batch. Reuse the saved QP
        // through the canonical incremental MCQ path rather than recapturing it.
        const original = getBank().documents.find(doc => doc.sha256 === priorPaper.sha256);
        const file = original && (getBank().matches.get(original.sha256) ?? await getBank().files.repositoryFile(original.path));
        if (!file) throw new Error('The saved question-paper original is unavailable.');
        publicationScheme = source;
        extractionFile = new File([file], original.name, { type: 'application/pdf' });
        schemeFile = document.file;
        source = { ...original, file: extractionFile, repository_path: original.path, origins: [] };
      }
      const result = await client.extract(extractionFile, schemeFile,
        { ...job.options, ...(priorResult ? { prior_result: priorResult } : {}),
          ...(mcqScheme ? { scheme_pipeline: 'mark_scheme' } : {}) });
      job.result = result;
      if (interrupted) return;
      if (result.status === "failed" || (!result.questions?.length && document.classification.kind !== "mark_scheme")) {
        const message = result.errors?.map(({ message }) => message).join(" ");
        await publishImport(getBank(), mcqScheme ? publicationScheme : source, null, null, () => interrupted,
          (document.containers ?? []).map(catalogueRecord), null, null, {
            importer_name: document.classification.route?.includes('mcq') ? 'cambridge-heuristic-mcq' : 'cambridge-heuristic-written',
            diagnostics: result.errors?.length ? result.errors : [{ reason: 'No questions were extracted.' }],
            configuration: job.options,
          });
        await refresh();
        throw new Error(message || "No questions were extracted. Check the source and its paper identity.");
      }
      if (result.source_sha256 !== source.sha256) throw new Error("The paper changed after import review. Choose it again.");
      if (scheme && !result.records.local_file.some((file) => file.sha256 === scheme.sha256)) {
        throw new Error("The mark scheme changed after import review. Choose it again.");
      }
      if (result.questions?.length) {
        paper = priorPaper
          ? { ...priorPaper, result, scheme: document.sha256, expected_result: priorPaper.result }
          : { key, sha256: source.sha256, scheme: scheme?.sha256, identity: document.classification.paper, result };
      } else {
        source.extraction_result = result;
      }
    }

    job.message = "Saving to the library";
    renderActivity();
    const containers = [...new Set([...(document.containers ?? []), ...(scheme?.containers ?? [])])].map(catalogueRecord);
    const warning = await publishImport(getBank(), source, paper, publicationScheme,
      () => interrupted, containers, priorRecords);
    job.state = !paper ? "catalogued" : paper.result.status === "needs_review" ? "partial" : "saved";
    job.message = (!paper ? "Source saved in repository." : `${paper.result.questions.length} questions saved; originals saved in repository.`) + warning;
    try { await refresh(); }
    catch (error) { job.message += " Reopen the library to refresh the view. " + error.message; }
  }

  function stopForReopen() {
    reopenRequired = interrupted = true;
    importRequested = false;
    cancelWorkers();
  }

  async function startImport({ incremental = false, finalChunk = true } = {}) {
    if (reopenRequired) return;
    if ((!incremental && $("start-import").disabled) || blocked()) return;
    const selected = review.filter(item => item.include);
    if (!selected.length) return;
    const assignedSchemes = new Set(selected.flatMap((item) => item.scheme ? [item.scheme.sha256] : []));
    const batch = selected.filter((item) => !assignedSchemes.has(item.sha256)).sort(newestFirst).map((document) => ({
      document, scheme: document.scheme, options, state: "queued", message: "Waiting to start",
    }));
    if (priorityPath) {
      const first = batch.findIndex(({ document, scheme }) => document.path === priorityPath || scheme?.path === priorityPath);
      if (first > 0) batch.unshift(...batch.splice(first, 1));
    }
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
    $("import-status").textContent = "";
    dialog.close();
    interrupted = false;
    setWorking("import");
    $("batch-status").textContent = "Importing documents…";
    $("save-status").textContent = "Import in progress";
    if (!incremental || batchSize === batch.length) openActivity(true);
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
        if (jsImport && error.name === "PublicationUnknown") {
          job.state = "unknown";
          job.message = error.message;
          stopForReopen();
        } else if (jsImport && error.name === "AppendHeld") {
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
        try { inventory = jsImport ? await openIntake({ id: "dev-js:" + bank.id }, "javascript") : await openIntake(bank); }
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

  $("review-prev").onclick = () => { page--; renderReview(); };
  $("review-next").onclick = () => { page++; renderReview(); };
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
  $("pause-watch").onclick = () => {
    paused = !paused;
    $("pause-watch").textContent = paused ? "Resume watching" : "Pause watching";
    if (paused) clearTimeout(timer);
    else scheduleCheck(0);
    $("watch-status").textContent = paused ? "Automatic checks paused. Current work will finish." : "Watching the library for changes.";
  };
  $("review-intake").onclick = openImport;
  $("import-options").addEventListener('toggle', () => { if ($("import-options").open) renderReview(); });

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
      if (stagedPath !== path) priorityPath = undefined;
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
      $("intake-status").textContent = `${copied} files added. Original archive preserved.`;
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
  $("start-import").onclick = () => {
    if (["review", "scan"].includes(working)) {
      importRequested = true;
      updateStart();
      return;
    }
    void startImport();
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
  if (jsImport) $("check-runtime").closest("section").querySelector("p").textContent =
    "Inspect JavaScript component versions. Python maintenance and recovery are unavailable.";
  $("check-runtime").onclick = async () => {
    setWorking("diagnostics");
    $("runtime-status").textContent = "Checking browser runtime…";
    $("runtime-versions").hidden = true;
    try {
      const versions = await client.initialize();
      $("runtime-status").textContent = jsImport ? "JavaScript component versions loaded." : "Python runtime ready.";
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
    isForegroundBusy: () => importRequested || streaming || (Boolean(working) && working !== 'scan' && !(working === 'review' && backgroundReview)),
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
      $("pause-watch").textContent = "Pause watching";
      $("watch-status").textContent = "Watching the library for changes.";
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
      $("import-options").open = false;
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
