import { loadBrowserBank, saveImport } from "./browser-bank.js";
import { manageSavedBank, findOriginal } from "./peep-folders.js";
import { installImport } from "./python-extraction.js";
import { button, documentTypes, downloadResult, element, paperKey, paperLabel, seriesKey } from "./ui.js";

const $ = (id) => document.getElementById(id);
const views = [...document.querySelectorAll("[data-workspace-view]")];
const questionPageSize = 20;
const sourceURLs = new WeakMap();
let saved;
let browser = { papers: [], documents: [] };
let documents = [];
let questions = [];
let filtered = [];
let selected;
let questionDetail;
let offset = 0;
let material = "mark_scheme";
let loaded = false;
let storageError = "";
let refreshSequence = 0;
let renderSequence = 0;
let earlierImports;
let copyingEarlierImports = false;
const changes = typeof BroadcastChannel === "function" ? new BroadcastChannel("peep-question-bank") : null;

function navigate(view) {
  if (location.hash !== `#${view}`) location.hash = view;
  showView(view, true);
}

function showView(view, focus = false) {
  const active = views.find((section) => section.dataset.workspaceView === view) ?? views[0];
  const name = active.dataset.workspaceView;
  for (const section of views) section.hidden = section !== active;
  for (const link of document.querySelectorAll("[data-view]")) {
    if (link.dataset.view === name) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  const heading = active.querySelector("h1");
  document.title = `Peep · ${heading.textContent}`;
  if (focus) heading.focus({ preventScroll: true });
}

function currentRoute(event) {
  if (location.hash !== "#view") showView(location.hash.slice(1), Boolean(event));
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

function fillOptions(select, data, empty) {
  const chosen = select.value;
  select.replaceChildren(new Option(empty, ""), ...[...data].sort((a, b) => a[1].localeCompare(b[1])).map(([value, label]) => new Option(label, value)));
  select.value = data.has(chosen) ? chosen : "";
}

function collectParts(parts) {
  return parts.flatMap((part) => [part, ...collectParts(part.parts)]);
}

function blockText(block) {
  const runs = block.runs.map((run) => run.text ?? run.latex ?? "").join("");
  return [runs, ...(block.table?.cells?.flat() ?? [])].filter(Boolean).join(" ");
}

function browserQuestions(paper) {
  const records = paper.result.records;
  const syllabuses = new Map(records.syllabus.map((item) => [item.id, item]));
  const editions = new Map(records.syllabus_edition.map((item) => [item.id, item]));
  const parts = new Map(records.question_part.map((part) => [part.id, part]));
  const regions = new Map(records.source_region.map((region) => [region.id, region]));
  const marks = new Map(records.mark_entry.map((mark) => [mark.id, mark]));
  const runs = new Map(records.extraction_run.map((run) => [run.id, run]));
  const revisions = new Map(records.question_revision.map((rev) => [rev.id, rev]));
  const questionRows = new Map(records.question.map((row) => [row.id, row]));
  const pages = new Map();
  for (const source of records.part_source) {
    const part = parts.get(source.part_id);
    const page = regions.get(source.region_id)?.page_index;
    if (page != null) pages.set(part.revision_id, Math.min(pages.get(part.revision_id) ?? page, page));
  }
  const answers = new Map();
  for (const link of records.part_mark_entry) {
    if (link.review_state === "rejected") continue;
    const part = parts.get(link.part_id);
    const mark = marks.get(link.entry_id);
    if (!answers.has(part.revision_id)) answers.set(part.revision_id, []);
    answers.get(part.revision_id).push({
      part: part.part_path, text: mark.answer_text, guidance: mark.guidance_text, marks: mark.maximum_marks, review: link.review_state,
    });
  }
  const entriesByPaper = new Map();
  for (const entry of records.paper_entry) {
    const syllabus = syllabuses.get(editions.get(entry.edition_id)?.syllabus_id);
    if (!syllabus) continue;
    if (!entriesByPaper.has(entry.paper_id)) entriesByPaper.set(entry.paper_id, []);
    entriesByPaper.get(entry.paper_id).push({
      paper: [syllabus.awarding_body, syllabus.code, entry.exam_year, entry.series_code, entry.component_code, entry.variant_code],
      title: syllabus.title,
    });
  }
  return paper.result.questions.map((question) => {
    const entries = entriesByPaper.get(questionRows.get(question.id)?.paper_id) ?? [{ paper: paper.identity }];
    const runState = runs.get(revisions.get(question.revision_id)?.extraction_run_id)?.state;
    const text = collectParts(question.parts).flatMap((part) => [
      ...part.blocks, ...part.choices.flatMap((choice) => choice.blocks),
    ]).map(blockText).join(" ");
    const page = pages.get(question.revision_id);
    return {
      key: `web:${paper.key}:${question.id}`, label: question.label ?? question.id, origin: "browser",
      entries, text, original: paper.sha256, scheme: paper.scheme, reviewState: question.review_state, runState,
      detail: { parts: question.parts, answers: answers.get(question.revision_id) ?? [], page: page == null ? null : page + 1 },
      result: paper.result,
    };
  });
}

function rebuildBank() {
  const savedSources = new Map(saved?.documents.map((source) => [source.sha256, source]) ?? []);
  const importedPapers = new Map(browser.papers.map((paper) => [paper.sha256, paper.result.status]));
  const importedSchemes = new Map(browser.papers.filter((paper) => paper.scheme).map((paper) => [paper.scheme,
    paper.result.runs?.find((run) => {
      const row = paper.result.records.extraction_run.find((item) => item.id === run.id);
      const doc = paper.result.records.document.find((item) => item.id === row?.document_id);
      return doc?.kind === "mark_scheme";
    })?.state,
  ]));
  for (const source of browser.documents) {
    const prior = savedSources.get(source.sha256);
    savedSources.set(source.sha256, {
      ...source, papers: [...new Set([...(prior?.papers ?? []), ...source.papers])],
      series: [...new Set([...(prior?.series ?? []), ...source.series])],
      state: importedPapers.get(source.sha256) ?? importedSchemes.get(source.sha256) ?? prior?.state,
    });
  }
  documents = [...savedSources.values()].sort((a, b) => a.name.localeCompare(b.name));
  questions = [...(saved?.questions ?? []), ...browser.papers.flatMap(browserQuestions)];
  for (const question of questions) {
    const source = savedSources.get(question.original);
    question.name = source?.name ?? "";
    question.search = [question.name, question.label, `Question ${question.label}`, question.text,
      ...question.entries.map((entry) => `${entry.title ?? ""} ${paperLabel(entry.paper)}`)].join(" ").toLocaleLowerCase();
  }
  $("bank-name").textContent = saved?.name ?? "";
  const syllabuses = new Map();
  for (const question of questions) {
    for (const { paper, title } of question.entries) {
      const key = JSON.stringify(paper.slice(0, 2));
      if (title || !syllabuses.has(key)) syllabuses.set(key, title ? `${paper[1]} · ${title}` : paper[1]);
    }
  }
  fillOptions($("syllabus-filter"), syllabuses, "All syllabuses");
  refreshQuestions();
  renderSources();
}

async function refreshBrowserBank() {
  const sequence = ++refreshSequence;
  const id = saved?.id;
  try {
    const data = id ? await loadBrowserBank(id) : { papers: [], documents: [] };
    if (sequence !== refreshSequence) return;
    browser = data;
    storageError = saved?.storageIssue ?? "";
    if (storageError) notify(storageError);
  } catch (error) {
    if (sequence !== refreshSequence) return;
    storageError = `Could not access the browser bank. ${error.message}`;
    notify(storageError);
  }
  loaded = true;
  rebuildBank();
}

function existing() {
  const protectedOriginals = new Set([
    ...(saved?.documents.map((source) => source.sha256) ?? []), ...browser.papers.map((paper) => paper.sha256),
    ...browser.papers.map((paper) => paper.scheme).filter(Boolean),
  ]);
  return {
    hashes: new Set(documents.map((source) => source.sha256)),
    origins: new Map(documents.map((source) => [source.sha256, source.origins ?? []])),
    reusable: new Set(browser.documents.filter((source) => !protectedOriginals.has(source.sha256)).map((source) => source.sha256)),
    keys: new Set([...(saved?.identities ?? []), ...browser.papers.map((paper) => paper.key)]),
    schemes: browser.documents.filter((source) => source.kind === "mark_scheme" && source.papers.length).map((source) => ({
      ...source, classification: { kind: source.kind, paper: JSON.parse(source.papers[0]), series: JSON.parse(source.series[0]) },
    })),
  };
}

function refreshQuestions(resetPage = false) {
  if (resetPage) offset = 0;
  const syllabus = $("syllabus-filter").value;
  const matchSyllabus = ({ paper }) => !syllabus || JSON.stringify(paper.slice(0, 2)) === syllabus;
  const bySyllabus = questions.filter((question) => !syllabus || question.entries.some(matchSyllabus));
  const papers = new Map(bySyllabus.flatMap((question) => question.entries.filter(matchSyllabus)
    .map(({ paper }) => [paperKey(paper), paperLabel(paper)])));
  fillOptions($("paper-filter"), papers, "All papers");
  const paper = $("paper-filter").value;
  const term = $("question-search").value.toLocaleLowerCase().trim();
  filtered = bySyllabus.filter((question) => (!paper || question.entries.some((item) => paperKey(item.paper) === paper))
    && question.search.includes(term));

  $("bank-loading").hidden = loaded || questions.length > 0;
  $("bank-empty").hidden = !loaded || questions.length > 0;
  $("empty-title").textContent = storageError ? "Browser bank unavailable" : "Your question bank is empty";
  $("empty-copy").textContent = storageError ? "Existing SQLite questions can still be browsed."
    : saved?.id ? `Move your source folders or PDFs into ${saved.name}/import, then choose Import folder.`
    : "This bank is open for browsing. Open it with direct folder access to import questions.";
  $("no-matches").hidden = !questions.length || filtered.length > 0;
  $("question-filters").hidden = !questions.length;
  $("question-count").textContent = loaded || questions.length ? `${filtered.length} ${filtered.length === 1 ? "question" : "questions"}` : "";
  $("question-workbench").hidden = !filtered.length;
  if (!filtered.length) {
    renderSequence++;
    for (const url of imageURLs) URL.revokeObjectURL(url);
    imageURLs = [];
    questionDetail = undefined;
    $("question-list").replaceChildren();
    $("question-content").replaceChildren();
    $("material-content").replaceChildren();
    return;
  }

  offset = Math.min(offset, Math.floor((filtered.length - 1) / questionPageSize) * questionPageSize);
  const page = filtered.slice(offset, offset + questionPageSize);
  const chosen = page.find((question) => question.key === selected) ?? page[0];
  $("question-list").replaceChildren(...page.map((question) => {
    const label = `Question ${question.label}`;
    const item = element("li");
    const control = button(label, () => preview(question));
    control.dataset.questionKey = question.key;
    control.append(element("span", paperLabel(question.entries[0]?.paper) || "Saved question", "muted"));
    item.append(control);
    return item;
  }));
  $("question-pagination").hidden = filtered.length <= questionPageSize;
  $("previous-questions").disabled = offset === 0;
  $("next-questions").disabled = offset + page.length === filtered.length;
  $("question-range").textContent = `${offset + 1}–${offset + page.length}`;
  preview(chosen);
}

function setPage(delta) {
  offset += delta * questionPageSize;
  refreshQuestions();
  $("question-list").querySelector('[aria-current="true"]')?.focus();
}

$("previous-questions").onclick = () => setPage(-1);
$("next-questions").onclick = () => setPage(1);
$("question-search").oninput = () => refreshQuestions(true);
$("syllabus-filter").onchange = () => refreshQuestions(true);
$("paper-filter").onchange = () => refreshQuestions(true);

function showPaper(key) {
  if (!questions.some((question) => question.entries.some(({ paper }) => paperKey(paper) === key))) {
    notify("This paper has no questions in the current bank.");
    navigate("questions");
    return;
  }
  $("syllabus-filter").value = "";
  $("question-search").value = "";
  refreshQuestions(true);
  $("paper-filter").value = key;
  refreshQuestions(true);
  navigate("questions");
}

function showSources(name) {
  $("source-filter").value = "";
  $("source-search").value = name;
  renderSources();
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

function sourceControl(source, page = null) {
  const isPdf = !source.media_type || source.media_type === "application/pdf";
  const label = isPdf ? (page ? `Open PDF · page ${page}` : "Open PDF") : "Open resource";
  const file = source.file ?? saved?.matches.get(source.sha256);
  if (file) {
    const link = pdfLink(file, label, page);
    if (!isPdf) link.download = source.name;
    return link;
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
        wrap.replaceChildren(link);
        link.focus();
      } else {
        state.textContent = "Original unavailable. Use Find missing originals in the catalogue.";
      }
    } catch (error) {
      state.textContent = error.message;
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
  return source.saved ? "No extraction recorded" : "Source only";
}

function renderSources() {
  fillOptions($("source-filter"), new Map(Object.entries(documentTypes)), "All document types");
  const term = $("source-search").value.toLocaleLowerCase().trim();
  const kind = $("source-filter").value;
  const matches = documents.filter((source) => (!kind || source.kind === kind) && source.name.toLocaleLowerCase().includes(term));
  $("catalogue-count").textContent = `${matches.length} ${matches.length === 1 ? "document" : "documents"}`;
  $("catalogue-empty").hidden = matches.length > 0;
  $("catalogue-empty").textContent = documents.length ? "No source documents match these filters." : "Imported and linked source documents appear here.";
  $("catalogue-table").hidden = !matches.length;
  $("source-list").replaceChildren(...matches.map((source) => {
    const row = element("tr");
    const name = element("th", source.name);
    name.scope = "row";
    const key = source.kind === "question_paper" && source.papers.find((item) =>
      questions.some((question) => question.entries.some(({ paper }) => paperKey(paper) === item)));
    if (key) {
      const link = element("a", "Browse questions", "source-paper-link");
      link.href = "#questions";
      link.onclick = (event) => { event.preventDefault(); showPaper(key); };
      name.append(link);
    }
    const original = element("td");
    original.append(sourceControl(source));
    row.append(name, element("td", documentTypes[source.kind] ?? "Other document"), element("td", sourceState(source)), original);
    return row;
  }));
}
$("source-filter").onchange = renderSources;
$("source-search").oninput = renderSources;

const safeImages = new Set(["image/svg+xml", "image/png", "image/jpeg", "image/webp", "image/gif"]);
function addBlocks(blocks, parent, image, sequence) {
  for (const block of blocks) {
    if (block.runs.length) {
      const paragraph = element("p");
      for (const { text, latex } of block.runs) {
        paragraph.append(latex != null ? element("span", latex, "math") : document.createTextNode(text ?? ""));
      }
      parent.append(paragraph);
    }
    if (block.table) {
      const table = element("table");
      const body = element("tbody");
      const headerRows = Array.isArray(block.table.header_rows) ? block.table.header_rows.length : 0;
      block.table.cells.forEach((cells, index) => {
        const row = element("tr");
        for (const value of cells) row.append(element(index < headerRows ? "th" : "td", value ?? ""));
        body.append(row);
      });
      table.append(body);
      const wrap = element("div", "", "table-scroll question-table");
      wrap.append(table);
      parent.append(wrap);
    }
    if (block.asset && safeImages.has(block.asset.media_type)) {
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

function renderParts(parts, parent, image, sequence) {
  for (const part of parts) {
    const section = element("section", "", "question-part");
    if (part.path) section.append(element("h3", part.path));
    if (part.marks != null) section.append(element("p", `${part.marks} ${part.marks === 1 ? "mark" : "marks"}`, "part-marks muted"));
    addBlocks(part.blocks, section, image, sequence);
    if (part.choices.length) {
      const choices = element("ul", "", "choice-list");
      for (const choice of part.choices) {
        const item = element("li");
        const content = element("div");
        addBlocks(choice.blocks, content, image, sequence);
        item.append(element("strong", choice.label, "choice-label"), content);
        choices.append(item);
      }
      section.append(choices);
    }
    renderParts(part.parts, section, image, sequence);
    parent.append(section);
  }
}

let imageURLs = [];
function preview(question) {
  if (selected !== question.key) $("question-preview").scrollTop = 0;
  selected = question.key;
  for (const control of $("question-list").querySelectorAll("button")) {
    if (control.dataset.questionKey === selected) control.setAttribute("aria-current", "true");
    else control.removeAttribute("aria-current");
  }
  $("question-title").textContent = `Question ${question.label}`;
  $("question-paper").textContent = question.entries.map(({ paper }) => paperLabel(paper)).join(" / ") || question.name;
  $("question-meta").textContent = [
    question.entries[0]?.title, question.reviewState === "draft" ? "Draft" : question.reviewState === "approved" ? "Approved" : "",
    question.runState === "needs_review" ? "Extraction needs review" : "",
  ].filter(Boolean).join(" · ");

  const content = $("question-content");
  const sequence = ++renderSequence;
  for (const url of imageURLs) URL.revokeObjectURL(url);
  imageURLs = [];
  content.replaceChildren();
  try {
    const bank = saved;
    const detail = question.detail ?? bank.readQuestion(question.revision);
    questionDetail = { question, detail };
    if (detail.parts.length) {
      const assets = new Map(question.result?.assets?.map((asset) => [asset.path, asset]) ?? []);
      renderParts(detail.parts, content, async ({ path, media_type }) => {
        if (question.origin === "browser") {
          const asset = assets.get(path);
          return asset && asset.media_type === media_type ? `data:${media_type};base64,${asset.base64}` : null;
        }
        const file = await bank.files.repositoryFile(path);
        if (!file || sequence !== renderSequence) return null;
        const url = URL.createObjectURL(new Blob([file], { type: media_type }));
        imageURLs.push(url);
        return url;
      }, sequence);
    } else {
      const status = question.runState === "failed" ? "Question extraction failed."
        : question.revision == null ? "No question revision is available." : "No question content is recorded for this revision.";
      content.append(element("p", status, "muted"));
    }
  } catch (error) {
    questionDetail = { question, detail: {} };
    content.append(element("p", `Could not read this question. ${error.message}`, "muted"));
  }
  renderMaterial();
}

function renderMaterial() {
  const panel = $("material-content");
  panel.replaceChildren();
  if (!questionDetail) return;
  const { question, detail } = questionDetail;
  const paperIds = question.entries.map(({ paper }) => paperKey(paper));
  const series = question.entries.map(({ paper }) => seriesKey(paper));
  const associated = (source) => source.papers.some((key) => paperIds.includes(key));
  const showSources = (sources, page = null, includeState = false) => {
    for (const source of sources) {
      const item = element("div", "", "material-source");
      item.append(element("p", source.name));
      if (includeState) item.append(element("p", sourceState(source), "muted"));
      item.append(sourceControl(source, page));
      panel.append(item);
    }
  };
  if (material === "source") {
    const original = documents.find((source) => source.sha256 === question.original);
    const sources = original ? [original] : documents.filter((source) => source.kind === "question_paper" && associated(source));
    if (sources.length) showSources(sources, original ? detail.page : null);
    else panel.append(element("p", "No original is linked to this question.", "muted"));
    if (question.result) {
      const diagnostics = element("details");
      diagnostics.append(element("summary", "Extraction record"), element("p", question.result.profile, "muted"),
        button("Download extraction JSON", () => downloadResult(question.name || "peep-extraction", question.result)));
      panel.append(diagnostics);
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
  const schemes = documents.filter((source) => source.kind === "mark_scheme" && (source.sha256 === question.scheme || associated(source)));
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
    const state = question.result?.features?.mark_scheme?.state;
    const message = state === "failed" || schemes.some((source) => source.state === "failed") ? "Mark scheme extraction failed."
      : state === "absent" ? "No mark scheme content was found in the submitted source."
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

async function publishChange() {
  if (saved?.id) changes?.postMessage(saved.id);
  await refreshBrowserBank();
}

const intake = installImport({ existing, openActivity: setActivity, showPaper, showSources,
  bank: () => saved, refresh: publishChange, blocked: () => copyingEarlierImports });
manageSavedBank({
  notify,
  canSwitch: () => !intake.isBusy() && !copyingEarlierImports,
  returnToBank: () => navigate("questions"),
  changed: (bank, keepSelection) => {
    if (!keepSelection) {
      intake.reset();
      if (!$("activity").hidden) setActivity(false);
      selected = undefined;
      offset = 0;
      $("question-search").value = "";
      $("source-search").value = "";
      $("syllabus-filter").value = "";
      $("paper-filter").value = "";
      $("source-filter").value = "";
      notify("");
      browser = { papers: [], documents: [] };
      loaded = false;
      storageError = "";
    }
    saved = bank;
    document.querySelectorAll("[data-import]").forEach((control) => { control.hidden = !bank.id; });
    $("source-tools").hidden = !saved.documents.length;
    $("earlier-imports").hidden = !saved.id || !earlierImports?.documents.length;
    $("earlier-import-status").textContent = "";
    rebuildBank();
    if (!keepSelection) void refreshBrowserBank();
  },
});
if (changes) changes.onmessage = ({ data }) => { if (data === saved?.id) void refreshBrowserBank(); };
window.addEventListener("pageshow", ({ persisted }) => { if (persisted && saved) void refreshBrowserBank(); });

void loadBrowserBank().then((legacy) => {
  earlierImports = legacy;
  $("earlier-imports").hidden = !saved?.id || !legacy.documents.length;
}).catch(() => {});

$("copy-earlier-imports").onclick = async () => {
  if (!saved?.id || !earlierImports || copyingEarlierImports) return;
  const status = $("earlier-import-status");
  if (intake.isBusy()) { status.textContent = "Finish the current import before copying earlier imports."; return; }
  copyingEarlierImports = true;
  $("copy-earlier-imports").disabled = true;
  status.textContent = `Copying earlier imports to ${saved.name}…`;
  const { hashes, keys } = existing();
  const originals = new Map(earlierImports.documents.map((source) => [source.sha256, source]));
  const paperHashes = new Set(earlierImports.papers.map((paper) => paper.sha256));
  try {
    let count = 0;
    for (const paper of earlierImports.papers) {
      if (keys.has(paper.key) || hashes.has(paper.sha256)) continue;
      await saveImport(saved.id, originals.get(paper.sha256), paper, originals.get(paper.scheme));
      hashes.add(paper.sha256);
      if (paper.scheme) hashes.add(paper.scheme);
      count++;
    }
    for (const source of earlierImports.documents) {
      if (hashes.has(source.sha256) || paperHashes.has(source.sha256)) continue;
      await saveImport(saved.id, source);
      count++;
    }
    status.textContent = count ? `Earlier imports copied to ${saved.name}.` : "This bank already has the available earlier imports.";
  } catch (error) {
    status.textContent = `Could not copy all earlier imports. ${error.message}`;
  } finally {
    await publishChange();
    copyingEarlierImports = false;
    $("copy-earlier-imports").disabled = false;
  }
};
