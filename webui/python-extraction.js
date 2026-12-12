import { ExtractionClient } from "./extraction-client.js";
import { saveImport } from "./browser-bank.js";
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

export function installImport({ existing, refresh, openActivity, showPaper, showSources }) {
  const dialog = $("import-dialog");
  const jobs = [];
  let entries = [];
  let review = [];
  let options;
  let working;
  let interrupted = false;
  let active;
  let preferredScheme;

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
    for (const id of ["choose-files", "choose-folder"]) {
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
        check.onchange = () => { item.include = check.checked; updateStart(); };
        title.append(check);
        item.checkbox = check;
      }
      title.append(element("strong", item.path ?? item.file.name));
      row.append(title, item.status);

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

  async function checkDocuments(next, defaultScheme = null) {
    openImport();
    if (working) {
      $("import-status").textContent = "Wait for the current operation to finish.";
      return;
    }
    entries = next;
    preferredScheme = defaultScheme;
    review = [];
    renderReview();
    $("retry-review").hidden = true;
    if (!entries.length) {
      $("import-status").textContent = "This folder has no documents to import.";
      return;
    }
    const submissions = entries.map(({ file, path }) => ({ file, path }));
    const eligible = submissions.filter(({ file }) => /\.pdf$/i.test(file.name) || file.type === "application/pdf");
    if (!eligible.length) {
      review = submissions.map((item) => ({ ...item, message: "Unsupported file type. Choose a PDF." }));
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
        item.message = duplicate ? "Already in the bank or this selection"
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
        ...bank.schemes,
      ];
      for (const [key, papers] of groups) {
        for (const item of papers) {
          if (papers.length > 1) {
            item.include = false;
            item.message = "Multiple originals match this paper. Choose one.";
          }
          if (item.classification.route !== "cambridge/mcq") continue;
          item.schemes = availableSchemes.filter((scheme) => paperKey(scheme.classification.paper) === key);
          if (defaultScheme === null && item.schemes.length === 1) item.scheme = item.schemes[0];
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
      job.message = "This source or paper is already in the bank.";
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

    job.message = "Saving to the browser bank";
    renderActivity();
    await saveImport(source, paper, scheme ? catalogueRecord(scheme) : null);
    job.state = !paper ? "catalogued" : paper.result.status === "needs_review" ? "partial" : "saved";
    job.message = !paper ? "Original PDF saved." : `${paper.result.questions.length} questions saved.`;
    await refresh();
  }

  async function startImport() {
    if ($("start-import").disabled) return;
    const selected = review.filter((item) => item.include);
    const assignedSchemes = new Set(selected.flatMap((item) => item.scheme ? [item.scheme.sha256] : []));
    const batch = selected.filter((item) => !assignedSchemes.has(item.sha256)).map((document) => ({
      document, scheme: document.scheme, options, state: "queued", message: "Waiting to start",
    }));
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
    if (interrupted) $("job-announcement").textContent = "Import cancelled. Completed documents are available in the bank.";
    active = undefined;
    setWorking(undefined);
  }

  $("choose-files").onclick = () => $("import-files").click();
  $("choose-folder").onclick = () => $("import-folder").click();
  for (const id of ["import-files", "import-folder"]) {
    $(id).onchange = (event) => {
      const selected = [...event.target.files].map((file) => ({ file, path: file.webkitRelativePath || file.name }));
      event.target.value = "";
      if (selected.length) void checkDocuments(selected);
    };
  }
  document.querySelectorAll("[data-import]").forEach((trigger) => { trigger.onclick = openImport; });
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
  return (files) => void checkDocuments(files);
}
