import { createCatalogue } from "./catalogue.js";
import { appendTextFlow } from "./text-flow.js";
import { appendResponseRow, appendResponseParagraph, appendPartMarks } from "./response-flow.js";
import { appendBlockRuns, groupCodeParagraphs } from "./question-typography.js";
import { setPreviewFont } from "./preview-font.js";
import { appendFigureRow } from "./figure-flow.js";
import { compositionContext, planContent } from "./question-composition.js";
import { installMathCopy, setMathFont } from "./math.js";
import { choiceInTable, choiceIsComposed, compositeFigure, nativeTable, spatialQuestion } from "./question-layout.js";
﻿import { createQuestionExplorer } from "./question-explorer.js";
import { legacyRecords, legacyDocument, legacyCount } from "./browser-bank.js";
import { publishImport, publishRemovedDocuments } from "./library-storage.js";
import { ExtractionClient } from "./extraction-client.js?v=question-debug-pdf";
import { manageSavedBank, findOriginal, savedExtraction } from "./peep-folders.js";
import { installImport } from "./python-extraction.js";
import { installWhiskers } from "./whiskers.js";
import { button, diagnosticDetails, digest, element, extractionRecordDetails, paperKey, paperLabel, seriesKey } from "./ui.js";

const $ = (id) => document.getElementById(id);
installMathCopy($("question-detail"));
const databaseClient = new ExtractionClient();
const views = [...document.querySelectorAll("[data-workspace-view]")];
const sourceURLs = new WeakMap();
let saved;
let catalogue;
let documents = [];
let questions = [];
let selected;
let questionDetail;
let material = "mark_scheme";
let loaded = false;
let storageError = "";
let refreshSequence = 0;
let renderSequence = 0;
let currentComponentVersions;
let componentVersionsPromise;
let shownWorkspace;
let copyingEarlierImports = false;
const changes = typeof BroadcastChannel === "function" ? new BroadcastChannel("peep-question-bank") : null;

function navigate(view) {
  if (location.hash !== `#${view}`) location.hash = view;
  showView(view, true);
}

function showView(view, focus = false) {
  const active = views.find((section) => section.dataset.workspaceView === view) ?? views[0];
  const name = active.dataset.workspaceView;
  shownWorkspace = name;
  for (const section of views) section.hidden = section !== active;
  for (const link of document.querySelectorAll("[data-view]")) {
    if (link.dataset.view === name) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  const heading = active.querySelector("h1");
  document.title = `Peep · ${heading.textContent}`;
  if (name === "sources") renderSources();
  if (focus) heading.focus({ preventScroll: true });
}

function currentRoute(event) {
  const route = location.hash.slice(1);
  if (route !== "view" && (!event || route !== shownWorkspace)) showView(route, Boolean(event));
}
window.addEventListener("hashchange", currentRoute);
currentRoute();

document.querySelectorAll("[data-close-dialog]").forEach((control) => {
  control.onclick = () => control.closest("dialog").close();
});

function setActivity(open) {
  $("activity").hidden = !open;
  $("activity-toggle").setAttribute("aria-expanded", open);
  $(open ? "activity-title" : "activity-toggle").focus();
}
$("activity-toggle").onclick = () => setActivity($("activity").hidden);
$("close-activity").onclick = () => setActivity(false);
$("activity").onkeydown = (event) => { if (event.key === "Escape") setActivity(false); };

function notify(message) {
  $("bank-status").textContent = message;
  $("bank-status").hidden = !message;
}

function rebuildBank() {
  const savedSources = new Map(saved.documents.map((source) => [source.sha256, source]));
  documents = [...savedSources.values()].sort((a, b) => a.name.localeCompare(b.name));
  questions = saved.questions;
  for (const question of questions) {
    const source = savedSources.get(question.original);
    question.name = source?.name ?? "";
    const text = question.text.replace(/\s+/g, " ").trim();
    question.snippet = text.length > 165 ? text.slice(0, 165).trimEnd() + "…" : text;
    question.search = [question.name, `Question ${question.label}`, text,
      ...question.entries.map((entry) => [entry.paper[0], entry.title, paperLabel(entry.paper)].filter(Boolean).join(" "))]
      .join(" ").toLocaleLowerCase();
  }
  $("bank-name").textContent = saved?.name ?? "";
  $("bank-loading").hidden = loaded || questions.length > 0;
  $("bank-empty").hidden = !loaded || questions.length > 0;
  $("empty-title").textContent = storageError ? "Library access issue" : "Your library is empty";
  $("empty-copy").textContent = storageError ? "See the library status above."
    : saved?.id ? `Copy your source folders or PDFs into ${saved.name}/import, then choose Import folder.`
    : "This library is open for browsing. Open it with direct folder access to import questions.";
  $("question-navigation").hidden = !questions.length;
  $("question-workbench").hidden = !questions.length;
  explorer.load(questions);
  if (!loaded && !questions.length) $("question-count").textContent = "";
  if (!$("sources").hidden) renderSources();
}

async function refreshLibrary() {
  const sequence = ++refreshSequence;
  const bank = saved;
  try {
    await bank.reload();
    if (sequence !== refreshSequence || bank !== saved) return;
    storageError = bank.storageIssue ?? "";
  } catch (error) {
    if (sequence !== refreshSequence || bank !== saved) return;
    storageError = `Could not refresh the library. ${error.message}`;
  }
  if (storageError) notify(storageError);
  loaded = true;
  rebuildBank();
  return !storageError;
}

let indexedBank, indexedDocuments, sourceIndex;
function existing() {
  const bank = saved;
  if (indexedBank === bank && indexedDocuments === bank.documents) return sourceIndex;
  indexedBank = bank;
  indexedDocuments = bank.documents;
  const documents = bank.documents;
  const schemesByPaper = new Map();
  for (const doc of documents) {
    if (doc.kind !== "mark_scheme") continue;
    for (const key of doc.papers) {
      if (!schemesByPaper.has(key)) schemesByPaper.set(key, []);
      schemesByPaper.get(key).push(doc);
    }
  }
  return sourceIndex = {
    hashes: new Set(documents.map((source) => source.sha256)),
    origins: new Map(documents.map((source) => [source.sha256, source.origins ?? []])),
    reusable: new Set(documents.filter((source) => (!source.state || source.state === "failed") && !source.papers.some((key) =>
      source.kind === "question_paper" && bank.identities.has(key))).map((source) => source.sha256)),
    keys: bank.identities,
    async paperRecord(key) {
      const source = bank.documents.find(doc => doc.kind === "question_paper" && doc.papers.includes(key));
      if (!source?.state || !bank.dbHandle) return null;
      const result = await savedResult(bank, source);
      if (!result) return null;
      return { key, sha256: source.sha256, identity: JSON.parse(key), result };
    },
    async schemes(paperGroups) {
      const results = [];
      for (const source of new Set([...paperGroups.keys()].flatMap(key => schemesByPaper.get(key) ?? []))) {
        const file = bank.matches.get(source.sha256) ?? await bank.files.repositoryFile(source.path);
        if (!file) continue;
        for (const key of new Set(source.papers.filter((key) => paperGroups.has(key)))) {
          const paper = JSON.parse(key);
          results.push({ ...source, file: new File([file], source.name, {type: "application/pdf"}),
            classification: { kind: source.kind, paper, series: paper.slice(0, 4) },
            extraction_result: source.state && bank.dbHandle ? await savedResult(bank, source) : null });
        }
      }
      return results;
    },
  };
}

async function savedResult(bank, source) {
  return savedExtraction(bank, source);
}

function showPaper(key) {
  navigate("questions");
  if (!explorer.showPaper(key)) notify("This paper has no questions in the current library.");
}

function showSources(name) {
  $("source-filter").value = "";
  $("source-search").value = name;
  $("catalogue-view").value = "list";
  $("catalogue-status").value = "";
  $("catalogue-syllabus").value = "";
  $("catalogue-year").value = "";
  renderSources(true);
  navigate("sources");
}

function pdfLink(file, label, page = null) {
  if (!sourceURLs.has(file)) {
    sourceURLs.set(file, URL.createObjectURL(new Blob([file], { type: file.type || "application/pdf" })));
  }
  const link = element("a", label);
  link.href = sourceURLs.get(file) + (page ? `#page=${page}` : "");
  link.target = "_blank";
  link.rel = "noopener";
  return link;
}

async function drawDebuggerVector(context, bank, asset, box, scale) {
  const file = await bank.files.repositoryFile(asset.path);
  if (!file) throw new Error(`Saved SVG unavailable: ${asset.path}`);
  const url = URL.createObjectURL(new Blob([file], { type: "image/svg+xml" }));
  try {
    const svg = new Image();
    svg.src = url;
    await svg.decode();
    const [x0, y0, x1, y1] = box;
    const width = (x1 - x0) * scale, height = (y1 - y0) * scale;
    if (width <= 0 || height <= 0) return;
    const overlay = element("canvas");
    overlay.width = Math.ceil(width);
    overlay.height = Math.ceil(height);
    const ink = overlay.getContext("2d");
    ink.drawImage(svg, 0, 0, overlay.width, overlay.height);
    ink.globalCompositeOperation = "source-in";
    ink.fillStyle = "#f06400";
    ink.fillRect(0, 0, overlay.width, overlay.height);
    context.drawImage(overlay, x0 * scale, y0 * scale, width, height);
  } finally { URL.revokeObjectURL(url); }
}

function debuggerOverlayControl(source, question) {
  const bank = saved;
  if (source.kind !== "question_paper" || !bank || !source.id || !question?.revision) return;
  const wrap = element("div", "", "source-link actions-inline");
  const label = `Show debugger for question ${question.label}`;
  const control = button("\u{1F41B}", async () => {
    control.disabled = true;
    const dialog = element("dialog", "", "debugger-dialog");
    dialog.setAttribute("aria-label", label);
    const header = element("header", "", "panel-header");
    header.append(element("h2", `Debugger · question ${question.label}`), button("Close", () => dialog.close()));
    const state = element("div", "", "dialog-body");
    state.setAttribute("role", "status");
    state.textContent = "Loading debugger…";
    dialog.append(header, state);
    document.body.append(dialog);
    dialog.addEventListener("close", () => dialog.remove(), { once: true });
    dialog.showModal();
    try {
      let file = source.file ?? bank?.matches.get(source.sha256);
      if (!file && bank) file = await findOriginal(bank, source);
      if (!file) throw new Error("Original unavailable.");
      const detail = await bank.readQuestion(question.revision);
      const regions = [];
      const vectors = new Map();
      function addVector(asset, region) {
        if (asset?.media_type !== "image/svg+xml" || region?.document !== source.id) return;
        vectors.set(JSON.stringify([asset.path, region.page, region.box]), { asset, ...region });
      }
      function collect(parts) {
        for (const part of parts) {
          for (const block of [...part.blocks, ...part.choices.flatMap(choice => choice.blocks)]) {
            for (const region of block.regions ?? []) {
              if (region.document === source.id) regions.push(region);
            }
            const components = (block.components ?? []).filter(component =>
              component.kind === "vector" && component.asset?.media_type === "image/svg+xml");
            for (const { asset, region } of components) addVector(asset, region);
            if (!components.length && block.regions?.length === 1) addVector(block.asset, block.regions[0]);
          }
          collect(part.parts);
        }
      }
      collect(detail.parts);
      const pages = [...new Set([...regions, ...vectors.values()].map(region => region.page))].sort((a, b) => a - b);
      if (!pages.length) throw new Error("No saved source regions for this question.");
      const pdfjs = await import("./vendor/pdfjs-6.5.438/pdf.min.mjs");
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdfjs-6.5.438/pdf.worker.min.mjs", import.meta.url).href;
      const loadingTask = pdfjs.getDocument({ data: await file.arrayBuffer() });
      try {
        const pdf = await loadingTask.promise;
        const view = element("div");
        const failures = [];
        const scale = 1.5;
        for (const index of pages) {
          if (!dialog.open) return;
          const page = await pdf.getPage(index + 1);
          const viewport = page.getViewport({ scale, rotation: 0 });
          const canvas = element("canvas");
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          canvas.style.maxWidth = "100%";
          canvas.style.height = "auto";
          const context = canvas.getContext("2d");
          await page.render({ canvasContext: context, viewport }).promise;
          context.strokeStyle = "#cc3300";
          context.lineWidth = 1.5;
          for (const { box: [x0, y0, x1, y1] } of regions.filter(region => region.page === index)) {
            context.strokeRect(x0 * scale, y0 * scale, (x1 - x0) * scale, (y1 - y0) * scale);
          }
          for (const { asset, box, page } of vectors.values()) {
            if (page !== index) continue;
            try { await drawDebuggerVector(context, bank, asset, box, scale); }
            catch (error) { failures.push(error.message); }
          }
          view.append(element("p", `Page ${index + 1}`), canvas);
        }
        const legend = vectors.size
          ? "Captured SVG artwork is redrawn in orange."
          : "No captured SVG artwork is stored for this question.";
        view.prepend(element("p", legend));
        for (const message of failures) view.prepend(element("p", `Could not redraw SVG: ${message}`));
        state.replaceChildren(view);
      } finally {
        await loadingTask.destroy();
      }
    } catch (error) {
      state.textContent = `Could not load debugger: ${error.message}`;
    } finally {
      control.disabled = false;
    }
  });
  control.setAttribute("aria-label", label);
  control.title = label;
  wrap.append(control);
  return wrap;
}

function sourceControl(source, page = null, question = null) {
  const isPdf = !source.media_type || source.media_type === "application/pdf";
  const label = isPdf ? (page ? `Open PDF · page ${page}` : "Open PDF") : "Open resource";
  const file = source.file ?? saved?.matches.get(source.sha256);
  if (file) {
    const wrap = element("div", "", "source-link actions-inline");
    const link = pdfLink(file, label, page);
    if (!isPdf) link.download = source.name;
    wrap.append(link);
    const debuggerOverlay = debuggerOverlayControl(source, question);
    if (debuggerOverlay) wrap.append(debuggerOverlay);
    return wrap;
  }
  if (!source.saved || !saved) return element("span", "Original unavailable", "muted");
  const bank = saved;
  const wrap = element("div", "", "source-link");
  const check = button(isPdf ? "Locate PDF" : "Locate original", async () => {
    check.disabled = true;
    state.textContent = "Matching original…";
    try {
      const match = await findOriginal(bank, source);
      if (match) {
        const link = pdfLink(match, label, page);
        if (!isPdf) link.download = source.name;
        wrap.classList.add("actions-inline");
        wrap.replaceChildren(link);
        const debuggerOverlay = debuggerOverlayControl(source, question);
        if (debuggerOverlay) wrap.append(debuggerOverlay);
        link.focus();
      } else {
        state.textContent = "Original unavailable. Use Find missing originals in the catalogue.";
      }
    } catch (error) {
      state.textContent = `Could not locate ${source.name}: ${error.name}: ${error.message}`;
    } finally {
      check.disabled = false;
    }
  });
  const state = element("span", "", "muted");
  state.setAttribute("role", "status");
  wrap.append(check, state);
  return wrap;
}

function sourceState(source) {
  if (source.state === "succeeded") return "Extracted";
  if (source.state === "needs_review") return "Review required";
  if (source.state === "failed") return "Extraction failed";
  if (source.state === "started") return "Run unfinished";
  return "Source only";
}

function extractionControl(source) {
  if (!saved?.dbHandle || source.media_type !== "application/pdf" ||
      !["question_paper", "mark_scheme"].includes(source.kind)) return;
  const actions = element("div", "", "actions");
  const message = element("span", "", "muted");
  message.setAttribute("role", "status");
  const hasCapture = source.runs?.some(run => ["succeeded", "needs_review"].includes(run.state));
  const label = hasCapture ? "Re-extract" : "Extract";
  const control = button(label, () => {
    message.textContent = whiskers.request(source);
    if (!message.textContent) setActivity(true);
  });
  control.setAttribute("aria-label", `${label} ${source.name}`);
  actions.append(control, message);
  return actions;
}

function renderSources(refresh = false) {
  catalogue ??= createCatalogue({ getBank: () => saved, getDocuments: () => documents, sourceControl, extractionControl,
    showPaper, hasPaper: key => explorer.hasPaper(key),
    getReferences: placements => databaseClient.catalogueReferences(placements),
    removeDuplicates: async ({ keepId, removeIds, hashes }) => {
      await publishRemovedDocuments(saved, keepId, removeIds, hashes);
      await refreshLibrary();
    } });
  if (refresh) void catalogue.refresh();
  else catalogue.open();
}

const safeImages = new Set(["image/svg+xml", "image/png", "image/jpeg", "image/webp", "image/gif"]);
function addBlocks(blocks, parent, image, sequence, context) {
  const plan = planContent(blocks, context);
  const responseReference = plan.reference;
  blocks = plan.items;
  for (let index = 0; index < blocks.length; index++) {
    const block = blocks[index];
    if (block.kind === "figure_row") { appendFigureRow(block, parent, (item, cell) => addBlocks([item], cell, image, sequence, context)); continue; }
    if (block.kind === "response_row") { appendResponseRow(block, parent, responseReference); continue; }
    if (block.kind === "response_paragraph") { appendResponseParagraph(block, parent); continue; }
    if (context.hidden.has(block.id)) continue;
    if (!block.table && compositeFigure(block, parent, context.blocks, image, () => sequence === renderSequence)) continue;
    if (["text", "equation"].includes(block.kind) && !block.asset && !block.table && block.runs.length) {
      const text = [block];
      while (index + 1 < blocks.length) {
        const next = blocks[index + 1];
        if (context.hidden.has(next.id) || !["text", "equation"].includes(next.kind) || next.asset || next.table || !next.runs.length) break;
        text.push(next); index++;
      }
      appendTextFlow(text, parent, blocks.filter(b => !context.hidden.has(b.id) && ["text", "equation"].includes(b.kind)));
      continue;
    }
    if (!block.table && block.runs.length) {
      const paragraph = element("p");
      appendBlockRuns(paragraph, block, {inline:block.kind !== 'equation'});
      parent.append(paragraph);
    }
    if (block.table) {
      const table = nativeTable(block.table);
      const wrap = element("div", "", "table-scroll question-table");
      wrap.append(table);
      parent.append(wrap);
    }
    if (!block.table && block.asset && safeImages.has(block.asset.media_type)) {
      const figure = element("figure");
      const fallback = element("figcaption", "Loading figure…");
      figure.append(fallback);
      parent.append(figure);
      void image(block.asset).then((url) => {
        if (sequence !== renderSequence) return;
        if (!url) { fallback.textContent = "Figure unavailable. See the original PDF."; return; }
        const img = element("img");
        img.alt = "Figure from the question paper";
        img.onerror = () => { fallback.textContent = "Figure unavailable. See the original PDF."; figure.replaceChildren(fallback); };
        img.src = url;
        figure.replaceChildren(img);
      }).catch(() => { fallback.textContent = "Figure unavailable. See the original PDF."; });
    } else if (!block.runs.length && !block.table && ["figure", "graph", "table", "matching", "equation"].includes(block.kind)) {
      parent.append(element("p", "See the original PDF for this item.", "muted"));
    }
  }
}

function renderParts(parts, parent, image, sequence, context) {
  if (!context) {
    context = compositionContext(parts, safeImages);
  }
  for (const part of parts) {
    const section = element("section", "", "question-part");
    if (part.path) {
      const label = (part.label || part.path.split("/").at(-1)).replace(/^\(|\)$/g, "");
      section.append(element("span", `(${label})`, "part-label"));
      section.classList.add("labelled-part");
    }
    addBlocks(part.blocks, section, image, sequence, context);
    const visibleChoices = part.choices.filter(choice => !choiceIsComposed(choice, context.hidden) && !choiceInTable(choice,
      part.blocks.filter(block => !context.hidden.has(block.id))));
    if (visibleChoices.length) {
      const choices = element("ul", "", "choice-list");
      for (const choice of visibleChoices) {
        const item = element("li");
        const content = element("div");
        // Remove separate printed markers before text-flow joins source rows.
        // Geometry may sort the marker after its answer rather than before it.
        const blocks = choice.blocks.filter(block => !(choice.blocks.length > 1 &&
          block.kind === "text" && block.runs.every(run => !run.latex) &&
          block.runs.map(run => run.text || "").join("").trim() === choice.label.trim()));
        addBlocks(blocks, content, image, sequence, context);
        item.append(element("strong", choice.label, "choice-label"), content);
        choices.append(item);
      }
      section.append(choices);
    }
    renderParts(part.parts, section, image, sequence, context);
    if (part.marks != null) appendPartMarks(section, part.marks);
    parent.append(section);
  }
}

let imageURLs = [];
let observedQuestionFont = null;
const previewFontReferences = new Map();
function previewReferences(placements) {
  const key = JSON.stringify(placements);
  if (!previewFontReferences.has(key)) {
    const pending = databaseClient.catalogueReferences(placements).catch(error => {
      previewFontReferences.delete(key);
      throw error;
    });
    previewFontReferences.set(key, pending);
  }
  return previewFontReferences.get(key);
}
let previewFontSelection = 'auto';
function applyPreviewFont() {
  setPreviewFont($("question-content"), previewFontSelection, observedQuestionFont);
  $("question-content").querySelectorAll(".math").forEach(formula => setMathFont(formula, previewFontSelection, observedQuestionFont));
  const control = $("question-font");
  control.dataset.selection = previewFontSelection;
  control.dataset.autoFont = observedQuestionFont || 'sans-serif';
  control.querySelector(`input[value="${previewFontSelection}"]`).checked = true;
}
$("question-font").addEventListener("change", event => {
  if (event.target.name !== 'question-font') return;
  previewFontSelection = event.target.value;
  applyPreviewFont();
});
function clearPreview() {
  renderSequence++;
  for (const url of imageURLs) URL.revokeObjectURL(url);
  imageURLs = [];
  questionDetail = undefined;
  $("question-content").replaceChildren();
  $("material-content").replaceChildren(element("p", "Select a question to see related material.", "muted"));
}

async function preview(question) {
  whiskers.observe(question);
  // Keep the visible revision pinned until another question is selected.
  if (questionDetail?.question.key === question.key) question = questionDetail.question;
  if (selected !== question.key) $("question-preview").scrollTop = 0;
  selected = question.key;
  $("question-title").textContent = `Question ${question.label}`;
  $("question-paper").textContent = question.entries.map(({ paper }) => paperLabel(paper)).join(" / ") || question.name;
  $("question-meta").textContent = [
    question.entries[0]?.title, question.reviewState === "draft" ? "Draft" : question.reviewState === "approved" ? "Approved" : "",
    question.runState === "needs_review" ? "Extraction needs review" : "",
  ].filter(Boolean).join(" · ");

  const content = $("question-content");
  const sequence = ++renderSequence;
  observedQuestionFont = null;
  applyPreviewFont();
  const placements = question.entries.map(({paper}) => paper);
  if (placements.length) void previewReferences(placements).then(result => {
    if (sequence !== renderSequence) return;
    const families = new Set((result.references ?? []).map(r => r?.typography?.base_family).filter(f => f === 'serif' || f === 'sans-serif'));
    observedQuestionFont = families.size === 1 ? [...families][0] : null;
    applyPreviewFont();
  }).catch(() => {});
  for (const url of imageURLs) URL.revokeObjectURL(url);
  imageURLs = [];
  content.replaceChildren();
  try {
    const bank = saved;
    const detail = spatialQuestion(await bank.readQuestion(question.revision));
    if (sequence !== renderSequence || bank !== saved) return;
    questionDetail = { question, detail };
    if (detail.parts.length) {
      renderParts(detail.parts, content, async ({ path, media_type }) => {
        const file = await bank.files.repositoryFile(path);
        if (!file || sequence !== renderSequence) return null;
        const url = URL.createObjectURL(new Blob([file], { type: media_type }));
        imageURLs.push(url);
        return url;
      }, sequence);
      groupCodeParagraphs(content);
      applyPreviewFont();
    } else {
      const status = question.runState === "failed" ? "Question extraction failed."
        : question.revision == null ? "No question revision is available." : "No question content is recorded for this revision.";
      content.append(element("p", status, "muted"));
    }
  } catch (error) {
    if (sequence !== renderSequence) return;
    questionDetail = { question, detail: {} };
    content.append(element("p", `Could not read this question. ${error.message}`, "muted"));
  }
  renderMaterial();
}

function ensureComponentVersions() {
  if (currentComponentVersions) return Promise.resolve(currentComponentVersions);
  if (!componentVersionsPromise) {
    componentVersionsPromise = databaseClient.versions().then((result) => {
      currentComponentVersions = result.components ?? {};
      return currentComponentVersions;
    }).catch((error) => {
      componentVersionsPromise = undefined;
      throw error;
    });
  }
  return componentVersionsPromise;
}

function renderMaterial() {
  const panel = $("material-content");
  panel.replaceChildren();
  if (!questionDetail) return;
  const { question, detail } = questionDetail;
  const paperIds = question.entries.map(({ paper }) => paperKey(paper));
  const series = question.entries.map(({ paper }) => seriesKey(paper));
  const associated = (source) => source.papers.some((key) => paperIds.includes(key));
  const showSources = (sources, page = null, includeState = false, debugQuestion = null) => {
    for (const source of sources) {
      const item = element("div", "", "material-source");
      item.append(element("p", source.name));
      if (includeState) item.append(element("p", sourceState(source), "muted"));
      item.append(sourceControl(source, page, debugQuestion));
      const extraction = extractionControl(source);
      if (extraction) item.append(extraction);
      panel.append(item);
    }
  };
  if (material === "source") {
    const original = documents.find((source) => source.sha256 === question.original);
    const sources = original ? [original] : documents.filter((source) => source.kind === "question_paper" && associated(source));
    if (sources.length) showSources(sources, original ? detail.page : null, false, original ? question : null);
    else panel.append(element("p", "No original is linked to this question.", "muted"));
    if (detail.run) {
      const { profile_key, importer_version, components_json, diagnostics_json } = detail.run;
      const recordReport = {
        profile: profile_key, importer_version, components: JSON.parse(components_json ?? "{}"),
        diagnostics: JSON.parse(diagnostics_json),
      };
      const record = extractionRecordDetails("Extraction record", recordReport, currentComponentVersions);
      if (!currentComponentVersions) {
        void ensureComponentVersions().then(() => {
          if (questionDetail?.detail === detail) renderMaterial();
        }).catch(() => {});
      }
      panel.append(record);
    }
    return;
  }
  if (material === "examiner_report") {
    const reports = documents.filter((source) => source.kind === material &&
      (associated(source) || source.series.some((key) => series.includes(key))));
    if (reports.length) showSources(reports, null, true);
    else panel.append(element("p", "No examiner report is linked to this paper or series.", "muted"));
    return;
  }
  const schemes = documents.filter((source) => source.kind === "mark_scheme" && associated(source));
  for (const answer of detail.answers ?? []) {
    const section = element("section", "", "answer-entry");
    if (answer.part) section.append(element("h3", answer.part));
    if (answer.text) section.append(element("p", answer.text));
    if (answer.guidance) section.append(element("p", answer.guidance));
    if (answer.marks != null) section.append(element("p", `${answer.marks} ${answer.marks === 1 ? "mark" : "marks"}`, "muted"));
    if (answer.review === "proposed") section.append(element("p", "Proposed answer link", "muted"));
    panel.append(section);
  }
  if (!detail.answers?.length) {
    const message = schemes.some((source) => source.state === "failed") ? "Mark scheme extraction failed."
      : schemes.some((source) => ["succeeded", "needs_review"].includes(source.state)) ? "No extracted answer is linked to this question."
      : schemes.length ? "A source is available. Its answers have yet to be extracted for this question."
      : "No mark scheme is linked to this paper.";
    panel.append(element("p", message, "muted"));
  }
  showSources(schemes);
}

document.querySelectorAll("[data-material]").forEach((control) => {
  control.onclick = () => {
    material = control.dataset.material;
    for (const tab of document.querySelectorAll("[data-material]")) tab.setAttribute("aria-pressed", tab === control);
    renderMaterial();
  };
});

async function publishChange(alreadyLoaded = false) {
  if (saved?.id) changes?.postMessage(saved.id);
  if (alreadyLoaded) rebuildBank();
  else await refreshLibrary();
}

const intake = installImport({ existing, openActivity: setActivity, showPaper, showSources,
  bank: () => saved, refresh: () => publishChange(true), blocked: () => copyingEarlierImports,
  async reload() {
    const refreshed = await refreshLibrary();
    if (refreshed && !$("sources").hidden) renderSources(true);
    return refreshed;
  },
  maintenanceActive: () => whiskers.isBusy() });
const explorer = createQuestionExplorer({ preview, clearPreview });
const whiskers = installWhiskers({
  busy: manual => copyingEarlierImports || (!manual && intake.isForegroundBusy()), refresh: publishChange,
});
manageSavedBank({
  notify,
  canSwitch: () => !intake.isBusy() && !copyingEarlierImports && whiskers.canSwitch(),
  prepareSwitch: () => whiskers.prepareSwitch(),
  returnToBank: () => { whiskers.resumeAfterSwitch(); navigate("questions"); },
  changed: (bank, keepSelection) => {
    if (!keepSelection) {
      intake.reset();
      if (!$("activity").hidden) setActivity(false);
      selected = undefined;
      $("source-search").value = "";
      $("source-filter").value = "";
      explorer.openBank(bank.id);
      notify("");
      loaded = true;
      $("save-status").textContent = bank.handle ? "Library open" : "Read-only copy";
      storageError = "";
    }
    saved = bank;
    if (!keepSelection) whiskers.open(bank);
    if (!keepSelection) intake.watch();
    document.querySelectorAll("[data-import]").forEach((control) => { control.hidden = !bank.id; });
    $("source-tools").hidden = !saved.documents.length;
    if (!keepSelection) {
      $("earlier-imports").hidden = true;
      if (bank.handle) void Promise.all([legacyCount(bank.id), legacyCount()]).then(async (counts) => {
        if (bank === saved && counts.some(Boolean)) {
          $("earlier-imports").hidden = false;
          const count = counts.reduce((a, b) => a + b, 0);
          $("earlier-import-info").textContent = `${count.toLocaleString()} ${count === 1 ? 'source record remains' : 'source records remain'} from earlier Peep sessions in this browser profile. This storage is separate from this library folder. Deleting or recreating the folder does not remove it. Copy these records only if you want to recover that earlier work; the browser originals will be kept.`;
          $("earlier-import-files").replaceChildren();
          const names = [];
          for (const id of [bank.id, undefined]) {
            let shown = 0;
            for await (const source of legacyRecords(id, 'documents')) {
              names.push(source.name ?? source.sha256);
              if (++shown >= 5) break;
            }
          }
          if (bank === saved) $("earlier-import-files").replaceChildren(...names.map(name => element('li', name)));
        }
      }).catch((error) => {
        if (bank === saved) {
          $("earlier-imports").hidden = false;
          $("earlier-import-info").textContent = 'Could not inspect older storage in this browser profile. ' + error.message;
        }
      });
    }
    $("earlier-import-status").textContent = "";
    rebuildBank();
    if (bank.storageIssue) notify(bank.storageIssue);
  },
});
if (changes) changes.onmessage = ({ data }) => { if (data === saved?.id) void refreshLibrary(); };
window.addEventListener("pageshow", ({ persisted }) => { if (persisted && saved) void refreshLibrary(); });

async function legacyContainers(id, sources) {
  const hashes = new Set(sources.filter(Boolean).flatMap((doc) => (doc.origins ?? []).map((origin) => origin.container_sha256)).filter(Boolean));
  const containers = [];
  for (const hash of hashes) {
    const original = await legacyDocument(id, hash);
    if (original) containers.push(original);
  }
  return containers;
}

$("copy-earlier-imports").onclick = async () => {
  if (!saved?.handle || copyingEarlierImports) return;
  const status = $("earlier-import-status");
  if (intake.isBusy()) { status.textContent = "Finish the current import before recovering earlier imports."; return; }
  copyingEarlierImports = true;
  $("copy-earlier-imports").disabled = true;
  async function recover(...args) {
    const warning = await publishImport(saved, ...args);
    count++;
    if (warning) issues.push(warning);
    try { await publishChange(true); }
    catch (error) { issues.push("Saved. Reopen the library to refresh the view. " + error.message); }
  }
  let count = 0;
  const issues = [];
  try {
    for (const id of [saved.id, undefined]) {
      const paired = new Set();
      for await (const paper of legacyRecords(id, "papers")) {
        paired.add(paper.sha256);
        if (paper.scheme) paired.add(paper.scheme);
        const source = await legacyDocument(id, paper.sha256);
        status.textContent = "Recovering " + (source?.name ?? paper.key);
        try {
          if (saved.documents.some((doc) => doc.sha256 === paper.sha256 && doc.state)) continue;
          if (!source) throw new Error("Missing original paper.");
          const scheme = await legacyDocument(id, paper.scheme);
          await recover(source, paper, scheme, undefined, await legacyContainers(id, [source, scheme]));
        } catch (error) { issues.push(status.textContent + ": " + error.message); }
      }
      for await (const source of legacyRecords(id, "documents")) {
        if (paired.has(source.sha256)) continue;
        const prior = saved.documents.find((doc) => doc.sha256 === source.sha256);
        if (prior && (source.origins ?? []).every((origin) => prior.origins.some((stored) =>
          stored.source_path === origin.source_path && stored.member_path === (origin.member_path ?? "") &&
          stored.container_sha256 === origin.container_sha256 && stored.original_filename === origin.original_filename))) continue;
        try {
          await recover(source, null, null, undefined, await legacyContainers(id, [source]));
        } catch (error) { issues.push(source.name + ": " + error.message); }
      }
    }
    status.textContent = `${count} ${count === 1 ? "import" : "imports"} recovered. Earlier browser records retained. ${issues.join(" ")}`;
  } catch (error) { status.textContent = "Recovery stopped. " + error.message; }
  finally {
    copyingEarlierImports = false;
    $("copy-earlier-imports").disabled = false;
  }
};
