import { ExtractionClient } from "./extraction-client.js";
import { publishImport } from "./library-storage.js";
import { copyToImport, importEntries } from "./peep-folders.js";
import { button, documentTypes, downloadResult, element, paperKey, paperLabel, seriesKey } from "./ui.js";

const $ = (id) => document.getElementById(id);
const phases = {
  loading_runtime: "Starting Python runtime",
  loading_dependencies: "Waiting for extraction dependencies",
  ready: "Python runtime ready",
  classifying: "Reading document identity",
  extracting: "Extracting questions",
  serializing: "Preparing structured results",
};
const stateLabels = {
  queued: "Queued", active: "In progress", saved: "Imported", partial: "Partial · Review required",
  catalogued: "Added to catalogue", failed: "Failed", cancelled: "Cancelled", skipped: "Skipped",
};

function catalogueRecord({ file, classification, sha256 }) {
  return {
    file, sha256, name: file.name, kind: classification.kind,
    papers: classification.paper ? [paperKey(classification.paper)] : [],
    series: classification.series ? [seriesKey(classification.series)] : [],
  };
}

function alreadyHasSource(item, bank) {
  return bank.hashes.has(item.sha256) && !(item.classification.route && bank.reusable.has(item.sha256));
}

export function installImport({ bank: getBank, existing, refresh, openActivity, showPaper, showSources, blocked }) {
  const dialog = $("import-dialog");
  const jobs = [];
  let entries = [];
  let review = [];
  let options;
  let working;
  let interrupted = false;
  let active;
  let preferredScheme;
  let priorityPath;
  let stagedPath;
  let pendingCopy;

  const client = new ExtractionClient(({ phase }) => {
    const message = phases[phase];
    if (working === "review") $("import-status").textContent = message;
    if (working === "diagnostics") $("runtime-status").textContent = message;
    if (working === "import" && active) {
      active.message = message;
      $("batch-status").textContent = `${active.document.file.name} · ${message}`;
      $("job-announcement").textContent = $("batch-status").textContent;
      renderActivity();
    }
  });

  function setWorking(kind) {
    working = kind;
    $("cancel-review").hidden = kind !== "review";
    $("cancel-review").disabled = false;
    for (const id of ["refresh-import", "add-archive", "add-import-pdf", "allow-import-write"]) {
      $(id).disabled = Boolean(kind);
    }
    document.querySelectorAll("[data-import]").forEach((control) => {
      control.disabled = kind === "import" || kind === "diagnostics";
    });
    $("check-runtime").disabled = Boolean(kind);
    updateStart();
    renderActivity();
  }

  function openImport() {
    $("import-location").textContent = `Copy your source folders or PDFs into ${getBank().name}/import. Peep checks all PDFs in that folder and its subfolders.`;
    if (!dialog.open) dialog.showModal();
  }

  function updateStart() {
    const selected = review.filter((item) => item.include);
    const keys = selected.filter((item) => item.classification.route).map((item) => paperKey(item.classification.paper));
    const conflict = new Set(keys).size < keys.length;
    const attachments = new Map(selected.filter((item) => item.scheme).map((item) => [item.scheme.sha256, item]));
    const count = review.filter((item) => item.include || attachments.has(item.sha256)).length;
    for (const item of review) {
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
    $("start-import").disabled = Boolean(working) || !selected.length || conflict;
    if (!working && review.length) {
      $("import-status").textContent = conflict ? "Select one source per paper identity."
        : count ? `${count} selected for import.` : "No documents selected for import.";
    }
  }

  function renderReview() {
    const list = $("import-review");
    list.replaceChildren();
    for (const item of review) {
      const row = element("li", "", "import-row");
      const selectable = item.classification && !item.blocked;
      const title = element(selectable ? "label" : "div", "", "review-file");
      const identity = item.classification?.paper;
      const type = documentTypes[item.classification?.kind];
      const description = [type, paperLabel(identity)].filter(Boolean).join(" · ");
      item.summary = [description, item.message].filter(Boolean).join(" · ");
      item.status = element("p", item.summary, "muted");
      item.status.id = `import-document-note-${list.childElementCount + 1}`;
      if (selectable) {
        const check = element("input");
        check.type = "checkbox";
        check.setAttribute("aria-describedby", item.status.id);
        check.onchange = () => {
          item.include = check.checked;
          if (!item.include && priorityPath === item.path) priorityPath = undefined;
          updateStart();
        };
        title.append(check);
        item.checkbox = check;
      }
      title.append(element("strong", item.path ?? item.file.name));
      row.append(title, item.status);
      if (selectable && item.path === stagedPath) {
        item.priority = button("Process first", () => {
          priorityPath = priorityPath === item.path ? undefined : item.path;
          if (priorityPath) item.include = true;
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
          updateStart();
        };
        picker.append(label, select);
        row.append(picker);
      }
      list.append(row);
    }
    updateStart();
  }

  async function checkDocuments(next, defaultScheme = null, rememberChoices = false) {
    openImport();
    if (working) {
      $("import-status").textContent = "Wait for the current operation to finish.";
      return;
    }
    const previous = rememberChoices ? new Map(review.map((item) => [item.path, item])) : new Map();
    entries = next;
    preferredScheme = defaultScheme;
    review = [];
    renderReview();
    $("retry-review").hidden = true;
    if (!entries.length) {
      $("import-status").textContent = "The import folder is empty.";
      return;
    }
    const submissions = entries.map(({ file, path }) => ({ file, path }));
    const eligible = submissions.filter(({ file }) => /\.pdf$/i.test(file.name) || file.type === "application/pdf");
    if (!eligible.length) {
      review = submissions.map((item) => ({ ...item, message: "Unsupported file type. Add a PDF to the import folder." }));
      renderReview();
      $("import-status").textContent = "No PDFs selected.";
      return;
    }
    options = { router_path: $("router-path").value };
    interrupted = false;
    setWorking("review");
    $("import-status").textContent = "Checking extraction runtime…";
    try {
      await client.initialize();
      for (const [index, item] of eligible.entries()) {
        if (interrupted) return;
        $("import-status").textContent = `Checking ${index + 1} of ${eligible.length} · ${item.file.name}`;
        try {
          item.classification = await client.inspect(item.file, options);
          item.sha256 = item.classification.sha256;
        } catch (error) {
          item.message = `Could not identify the PDF. ${error.message}`;
        }
      }
      if (interrupted) return;

      const bank = existing();
      const preferredOriginals = new Map();
      for (const item of eligible) {
        if (!item.classification) continue;
        const prior = preferredOriginals.get(item.sha256);
        if (!prior || (!prior.classification.route && item.classification.route)) preferredOriginals.set(item.sha256, item);
      }
      for (const item of eligible) {
        if (!item.classification) continue;
        const { route, kind, issue, paper } = item.classification;
        const duplicate = preferredOriginals.get(item.sha256) !== item || alreadyHasSource(item, bank);
        item.blocked = duplicate || (route && bank.keys.has(paperKey(paper)));
        item.include = !item.blocked && kind !== "other" && !issue;
        const prior = previous.get(item.path);
        if (!item.blocked && prior?.sha256 === item.sha256 && !prior.blocked) item.include = prior.include;
        item.message = duplicate ? "Already in the library or this selection"
          : item.blocked ? "This paper identity already exists with a different original"
          : issue ?? (route ? (bank.reusable.has(item.sha256) ? "Extract questions from catalogued source" : "Extract questions") : "Keep as source");
      }
      const groups = new Map();
      for (const item of submissions) {
        if (!eligible.includes(item)) item.message = "Unsupported file type. Choose a PDF.";
        if (!item.classification?.route || item.blocked) continue;
        const key = paperKey(item.classification.paper);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(item);
      }
      const availableSchemes = [
        ...eligible.filter((item) => item.classification?.kind === "mark_scheme" && !item.blocked),
        ...await bank.schemes(groups),
      ];
      for (const [key, papers] of groups) {
        for (const item of papers) {
          if (papers.length > 1) {
            item.include = false;
            item.message = "Multiple originals match this paper. Choose one.";
          }
          if (item.classification.route !== "cambridge/mcq") continue;
          item.schemes = availableSchemes.filter((scheme) => paperKey(scheme.classification.paper) === key);
          const prior = previous.get(item.path);
          if (prior?.sha256 === item.sha256 && prior.schemes?.length) {
            item.scheme = item.schemes.find((scheme) => scheme.sha256 === prior.scheme?.sha256);
          } else if (defaultScheme === null && item.schemes.length === 1) {
            item.scheme = item.schemes[0];
          }
          if (defaultScheme) item.scheme = item.schemes.find((scheme) => scheme.sha256 === defaultScheme);
        }
      }
      review = submissions;
    } catch (error) {
      if (!interrupted) $("import-status").textContent = error.message;
      $("retry-review").hidden = false;
    } finally {
      if (interrupted) {
        $("import-status").textContent = "Document check cancelled.";
        $("retry-review").hidden = false;
      }
      setWorking(undefined);
      renderReview();
    }
  }

  function retry(job) {
    const selected = [job.document, job.scheme].filter(Boolean);
    void checkDocuments(selected, job.scheme?.sha256 ?? "");
  }

  function renderActivity() {
    $("activity-empty").hidden = Boolean(jobs.length);
    const inProgress = jobs.filter((job) => ["active", "queued"].includes(job.state)).length;
    $("active-count").hidden = !inProgress;
    $("active-count").textContent = inProgress;
    $("activity-controls").hidden = working !== "import";
    $("cancel-import").disabled = interrupted;
    for (const job of jobs) {
      job.row.dataset.status = job.state;
      job.status.textContent = stateLabels[job.state];
      job.note.textContent = job.message;
      if (job.retryButton) job.retryButton.disabled = Boolean(working);
      if (job.renderedState === job.state) continue;
      job.renderedState = job.state;
      const actions = job.actions;
      actions.replaceChildren();
      if (job.result?.questions?.length && ["saved", "partial"].includes(job.state)) {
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
      if (job.state === "failed" || job.state === "cancelled") {
        job.retryButton = button("Review and retry", () => retry(job));
        job.retryButton.disabled = Boolean(working);
        actions.append(job.retryButton);
      }
      if (job.result) {
        const diagnostics = element("details");
        diagnostics.append(element("summary", "Extraction diagnostics"));
        const data = job.result.runs ?? job.result.errors;
        diagnostics.append(element("pre", JSON.stringify(data, null, 2)));
        actions.append(diagnostics, button("Download extraction JSON", () => downloadResult(job.document.file.name, job.result)));
      }
      actions.hidden = !actions.childElementCount;
    }
  }

  async function runJob(job) {
    const { document, scheme } = job;
    const source = catalogueRecord(document);
    const bank = existing();
    const key = paperKey(document.classification.paper);
    if (alreadyHasSource(document, bank) || (document.classification.route && bank.keys.has(key))) {
      job.state = "skipped";
      job.message = "This source or paper is already in the library.";
      return;
    }

    let paper;
    if (document.classification.route) {
      const result = await client.extract(document.file, scheme?.file, job.options);
      job.result = result;
      if (interrupted) return;
      if (result.status === "failed" || !result.questions?.length) {
        const message = result.errors?.map(({ message }) => message).join(" ");
        throw new Error(message || "No questions were extracted. Check the source and its paper identity.");
      }
      if (result.source_sha256 !== source.sha256) throw new Error("The paper changed after import review. Choose it again.");
      if (scheme && !result.records.local_file.some((file) => file.sha256 === scheme.sha256)) {
        throw new Error("The mark scheme changed after import review. Choose it again.");
      }
      paper = { key, sha256: source.sha256, scheme: scheme?.sha256, identity: document.classification.paper, result };
    }

    job.message = "Saving to the library";
    $("batch-status").textContent = job.message;
    $("save-status").textContent = job.message;
    renderActivity();
    await publishImport(getBank(), client, source, paper, scheme ? catalogueRecord(scheme) : null, () => interrupted);
    $("save-status").textContent = "Saved to library";
    job.state = !paper ? "catalogued" : paper.result.status === "needs_review" ? "partial" : "saved";
    job.message = !paper ? "Original PDF saved." : `${paper.result.questions.length} questions saved.`;
    await refresh();
  }

  async function startImport() {
    if ($("start-import").disabled || blocked()) return;
    const selected = review.filter((item) => item.include);
    const assignedSchemes = new Set(selected.flatMap((item) => item.scheme ? [item.scheme.sha256] : []));
    const batch = selected.filter((item) => !assignedSchemes.has(item.sha256)).map((document) => ({
      document, scheme: document.scheme, options, state: "queued", message: "Waiting to start",
    }));
    if (priorityPath) {
      const first = batch.findIndex(({ document, scheme }) => document.path === priorityPath || scheme?.path === priorityPath);
      if (first > 0) batch.unshift(...batch.splice(first, 1));
    }
    $("job-list").prepend(...batch.map((job) => {
      job.row = element("li", "", "activity-row");
      job.status = element("span", "", "job-state");
      job.note = element("p", "", "muted");
      job.actions = element("div", "", "actions");
      job.row.append(element("strong", job.document.path ?? job.document.file.name), job.status, job.note, job.actions);
      return job.row;
    }));
    jobs.unshift(...batch);
    review = [];
    entries = [];
    priorityPath = undefined;
    stagedPath = undefined;
    renderReview();
    $("import-status").textContent = "";
    dialog.close();
    interrupted = false;
    setWorking("import");
    openActivity(true);
    for (const job of batch) {
      if (interrupted) break;
      active = job;
      job.state = "active";
      job.message = job.document.classification.route ? "Preparing document" : "Catalogue only";
      $("batch-status").textContent = `${job.document.file.name} · ${job.message}`;
      renderActivity();
      try {
        await runJob(job);
      } catch (error) {
        $("save-status").textContent = interrupted ? "Save cancelled" : "Import failed. See Activity";
        if (!interrupted) {
          job.state = error.name === "ConstraintError" ? "skipped" : "failed";
          job.message = error.name === "ConstraintError" ? "Already imported in another tab."
            : error.name === "QuotaExceededError" ? "Browser storage is full. Free some space and retry." : error.message;
          if (job.scheme && job.state === "failed") job.message += " You can retry with the paper alone.";
        }
      }
      if (!interrupted) $("job-announcement").textContent = `${job.document.file.name} · ${stateLabels[job.state]}`;
    }
    for (const job of batch) {
      if (["active", "queued"].includes(job.state)) {
        job.state = "cancelled";
        job.message = "Stopped before publication.";
      }
    }
    if (interrupted) $("job-announcement").textContent = "Import cancelled. Completed documents are available in the library.";
    active = undefined;
    setWorking(undefined);
  }

  async function scanImport() {
    openImport();
    if (working || blocked()) return;
    setWorking("scan");
    $("import-status").textContent = "Reading the import folder…";
    try {
      const found = [];
      for await (const entry of importEntries(getBank())) found.push(entry);
      found.sort((a, b) => a.path.localeCompare(b.path));
      setWorking(undefined);
      await checkDocuments(found, null, true);
    } catch (error) {
      entries = [];
      review = [];
      setWorking(undefined);
      renderReview();
      $("import-status").textContent = `Could not read the import folder. ${error.message}`;
    }
  }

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
    const files = [...event.target.files].filter((file) => /\.pdf$/i.test(file.name));
    event.target.value = "";
    if (working || blocked()) return;
    if (!files.length) { $("intake-status").textContent = "The selected folder contains no PDFs."; return; }
    setWorking("copy");
    let copied = 0;
    try {
      for (const [index, file] of files.entries()) {
        $("intake-status").textContent = `Copying archive PDF ${index + 1} of ${files.length}`;
        const directories = file.webkitRelativePath.split("/").slice(0, -1);
        if ((await copyToImport(getBank(), file, directories)).added) copied++;
      }
      $("intake-status").textContent = `${copied} PDFs added. Original archive preserved.`;
    } catch (error) { $("intake-status").textContent = `${copied} PDFs added before copying stopped. ${error.message}`; }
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
      if (!entries.length && !working) void scanImport();
    };
  });
  $("retry-review").onclick = () => void checkDocuments(entries, preferredScheme);
  $("cancel-review").onclick = () => {
    interrupted = true;
    $("cancel-review").disabled = true;
    $("import-status").textContent = "Cancelling document check…";
    client.cancel();
  };
  $("start-import").onclick = () => void startImport();
  $("cancel-import").onclick = () => {
    interrupted = true;
    $("cancel-import").disabled = true;
    $("batch-status").textContent = "Cancelling unfinished work…";
    client.cancel();
  };
  $("check-runtime").onclick = async () => {
    setWorking("diagnostics");
    $("runtime-status").textContent = "Checking browser runtime…";
    $("runtime-versions").hidden = true;
    try {
      const versions = await client.initialize();
      $("runtime-status").textContent = "Python runtime ready.";
      $("runtime-versions").textContent = JSON.stringify(versions, null, 2);
      $("runtime-versions").hidden = false;
    } catch (error) {
      $("runtime-status").textContent = error.message;
    } finally {
      setWorking(undefined);
    }
  };
  return {
    isBusy: () => Boolean(working),
    reset() {
      entries = [];
      review = [];
      jobs.length = 0;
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
