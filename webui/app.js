import { hostedViewTiming } from "./hosted-view-timing.js";
import { assetRecut } from "./asset-recut.js";
import { assetView } from "./asset-view.js";
﻿import { createCatalogue, documentStates } from "./catalogue.js";
import { setPaperNames } from "./question-hierarchy.js";
import { withTags } from "./question-points.js";
import { questionSearchText } from "./browse-questions.js";
import { createExamStore } from "./exam-store.js";
import { createExamMaker } from "./exam-maker.js";
import { createSourceDiscovery } from "./source-discovery.js";
import { createQuestionRenderer } from "./question-renderer.js";
import { inspectReading } from "./question-comparison.js";
import { partPathName } from "./exam-parts.js";
import { renderScopePreview } from "./scope-preview.js";
import { groupCodeParagraphs, markSecondReadings } from "./question-typography.js";
import { laySecondReadings, mathsFlags, secondLatex } from "./second-reading.js";
import { sourcesOf } from "./catalogue-overview.js";
import { hostedViewer, request, sharedViewer, withHostedWriter, installHostedUpdate, serverFiles, serverMediaURL } from "./server-files.js";
import { setPreviewFont } from "./preview-font.js";
import { installMathCopy, mathElement, mathML, setMathFont } from "./math.js";
import { textWithSymbols } from "./unread-symbol.js";
import { spatialQuestion } from "./question-layout.js";
import { serialiseQuestion } from "./question-serialise.js";
import { applyHumanHints, applyNativeVerdicts, mergeCorrections } from "./human-hints.js";
﻿import { createQuestionExplorer, initialBranch, initialPage } from "./question-explorer.js";
import { tasksOf, taskLabel } from "./question-tasks.js";
import { difficultyKeys, taskKeys, linkStudyAids } from "./question-filters.js";
import { demandsOf, LEVELS } from "./question-demands.js";
import { chooseLanguage, chooseVariant, languageOf, listVersions, placementsOf, translationsOf, variantName, variantsOf } from "./paper-versions.js";
import { ExtractionClient } from "./extraction-client.js?v=question-debug-pdf";
import { manageSavedBank, findOriginal, importEntries } from "./peep-folders.js";
import { activity } from "./activity.js";
import { installImport } from "./intake.js";
import { currentRun, installWhiskers } from "./whiskers.js";
import { installLlmSettings } from "./llm-settings.js";
import { installSyllabusDialog } from "./syllabus-dialog.js";
import { createSyllabusView } from "./syllabus-view.js";
import { chooseSyllabuses, markOf, pairKey, readChoice, showWorkingSet, writeChoice } from "./syllabus-chooser.js";
import { boardLabel, boardValue, paperScope } from "./question-hierarchy.js";
import { pins } from "./syllabus-marks.js";
import { createPlanView } from "./plan-view.js";
import { installExportDialog } from "./export-dialog.js";
import { installMergeDialog } from "./merge-dialog.js";
import { installHeldCompare, installHeldUpdates } from "./held-updates.js";
import { installBackupDialog } from "./backup-dialog.js";
import { createSuko } from "./suko-tutor.js";
import { createDock, pruneLayout, sameShape } from "./dock.js";
import { developerMode } from "./development-engine.js";
import { busy, tick } from "./busy.js";
import { trayAdd, trayRemove } from "./tray.js";
import { createReportView } from "./report-view.js";
import { createThresholdView } from "./threshold-view.js";
import { button, diagnosticDetails, digest, element, extractionRecordDetails, icon, languageName, paperKey, paperLabel } from "./ui.js";

function reportPageFailure(event) {
  const cause = event.reason ?? event.error ?? event.message;
  activity.failure(String(cause?.message ?? cause ?? "Unknown error"));
}
window.addEventListener("error", reportPageFailure);
window.addEventListener("unhandledrejection", reportPageFailure);

const $ = (id) => document.getElementById(id);
const hosted = document.documentElement.classList.contains("hosted");
if (hosted) $("bank-start").querySelector("a").target = "_blank";
const suko = createSuko({ bank: () => saved });
installMathCopy($("question-detail"));
const databaseClient = new ExtractionClient();
const views = [...document.querySelectorAll("[data-workspace-view]")];
const sourceURLs = new WeakMap();
let saved;
let catalogue;
let documents = [];
let questions = [];
// The questions the list shows: each once, whatever languages it is held in.
let listed = [];
let selected;
let questionDetail;
let loaded = false;
let storageError = "";
let refreshSequence = 0;
let renderSequence = 0;
let currentComponentVersions;
let componentVersionsPromise;
let shownWorkspace;
const changes = typeof BroadcastChannel === "function" ? new BroadcastChannel("peep-question-bank") : null;

// Examiner reports and Grade thresholds: series documents, each in its own workspace.
const seriesViews = {};
function renderSeriesView(name) {
  seriesViews[name] ??= (name === "reports" ? createReportView : createThresholdView)({ getBank: () => saved, client: databaseClient, sourceControl,
    ratingsChanged });
  void seriesViews[name].render();
}

// Developer review (Review workspace): questions waiting for a person to
// compare Paper and Native, from the library (reviewQueue). Selecting one
// opens it in the Questions preview, where the debugger checks or flags it.
const seriesNames = { s: "June", w: "November", m: "March", may: "May", nov: "November", y: "specimen" };
async function renderReview() {
  const lists = $("review-lists"), count = $("review-count"), bank = saved;
  if (!bank?.reviewQueue) {
    count.textContent = "";
    lists.replaceChildren(element("p", "Open a library folder to see questions waiting for review.", "empty-state"));
    return;
  }
  count.textContent = "Loading…";
  let queue;
  const reading = lists.reading = {};
  try { queue = await bank.reviewQueue(); } catch (error) {
    if (lists.reading !== reading) return;
    count.textContent = "";
    lists.replaceChildren(element("p", "Could not read the review queue: " + (error?.message ?? error), "empty-state"));
    return;
  }
  if (bank !== saved || lists.reading !== reading) return;
  showReview(bank, queue, reading);
}
// The queue read so far; Show more adds the next papers' questions.
function showReview(bank, queue, reading) {
  const lists = $("review-lists"), count = $("review-count"), partial = queue.after != null ? "+" : "";
  const section = (title, note, items, detail, more = "") => {
    const box = element("section", "", "review-group");
    box.append(element("h2", `${title} (${items.length}${more})`), element("p", note, "muted"));
    if (!items.length) { box.append(element("p", "None.", "empty-state")); return box; }
    const list = element("ol", "", "review-list");
    for (const entry of items) {
      const session = [seriesNames[entry.series] ?? entry.series, entry.year].filter(Boolean).join(" ");
      const open = button(`${entry.paper ?? "Question " + entry.question} · Q${entry.label ?? "?"}`, () => void openReview(entry.question, open));
      const row = element("li");
      row.append(open, element("span", " " + [entry.syllabus, session, detail(entry)].filter(Boolean).join(" · "), "muted"));
      list.append(row);
    }
    box.append(list);
    return box;
  };
  const circuits = queue.charts.filter(entry => /\b(?:circuit|logic|venn|tree|molecule|electrons|pedigree|optics|geometry|forces|field|wave|pie|panel|chromatogram|particles|stem_leaf)\b/.test(entry.kind));
  const charts = queue.charts.filter(entry => entry.kind.split(",").some(kind => !["circuit", "logic", "venn", "tree", "molecule", "electrons", "pedigree", "optics", "geometry", "forces", "field", "wave", "pie", "panel", "chromatogram", "particles", "stem_leaf"].includes(kind)));
  count.textContent = `${queue.charts.length}${partial} to judge`;
  const more = element("p", "", "review-more muted"), next = button("Show more", async () => {
    next.disabled = true;
    try {
      const page = await bank.reviewQueue(queue.after);
      if (bank !== saved || lists.reading !== reading) return;
      const top = lists.closest(".work-view")?.scrollTop;
      showReview(bank, { ...queue, ...page, charts: [...queue.charts, ...page.charts] }, reading);
      if (top != null) lists.closest(".work-view").scrollTop = top;
      lists.querySelector(".review-more button")?.focus({ preventScroll: true });
    } catch (error) {
      next.disabled = false;
      notify(`Could not read more of the review queue. ${error.message}`);
    }
  });
  if (partial) more.append(next, ` Read so far: ${queue.charts.length.toLocaleString()} questions, down to ${queue.year}.`);
  lists.replaceChildren(
    section("Charts to judge", "Complete chart readings on the revision each question shows, not yet checked or flagged. Cambridge IGCSE and IB DP first, newest first.", charts, e => e.kind, partial),
    section("Diagrams to judge", "Complete circuit, logic gate, Venn diagram, probability tree, displayed formula, electron diagram, pedigree, ray diagram, field diagram, wave diagram, pie chart, stem-and-leaf diagram, particle diagram, text box, chromatogram, force diagram and geometry figure readings, in the same order. Compare the symbols, lines, names and values with Paper.", circuits, e => /\boptics\b/.test(e.kind) ? "ray diagram" : /\bfield\b/.test(e.kind) ? "field diagram" : /\bwave\b/.test(e.kind) ? "wave diagram" : /\bpie\b/.test(e.kind) ? "pie chart" : /\bpanel\b/.test(e.kind) ? "text box" : /\bchromatogram\b/.test(e.kind) ? "chromatogram" : /\bparticles\b/.test(e.kind) ? "particle diagram" : /\bstem_leaf\b/.test(e.kind) ? "stem-and-leaf diagram" : /\bforces\b/.test(e.kind) ? "force diagram" : /\bgeometry\b/.test(e.kind) ? "geometry figure" : /\bpedigree\b/.test(e.kind) ? "pedigree" : /\belectrons\b/.test(e.kind) ? "electron diagram" : /\bmolecule\b/.test(e.kind) ? "displayed formula" : /\btree\b/.test(e.kind) ? "probability tree" : /\bvenn\b/.test(e.kind) ? "Venn diagram" : /\blogic\b/.test(e.kind) ? "logic gates" : "circuit", partial),
    ...(partial ? [more] : []),
    section("Flagged", "Open problem reports, newest first.", queue.flagged, e => e.note),
    section("Checked", "Standing checks: Native matched Paper on the checked revision.", queue.checked, e => e.created));
}
async function openReview(id, control) {
  control.disabled = true;
  try {
    const listed = () => questions.find(item => item.key === `saved:${id}`);
    let question = listed();
    if (!question && hostedViewer && saved?.window) question = await pagedQuestion(id);
    else if (!question) { await includeQuestions({ questions: [id] }); question = listed(); }
    if (!question) { notify("This question is not in the current library list."); return; }
    navigate("questions");
    dock.open("preview");
    explorer.inspect(question);
  } catch (error) { notify(`The question could not be read. ${error.message}`);
  } finally { control.disabled = false; }
}
// One question of a Hosted library that is not on the page shown, with its paper's files.
async function pagedQuestion(id) {
  const bank = saved, { documents: sources, questions: found } = await bank.paperQuestions({ questions: [id] });
  if (bank !== saved) return undefined;
  const names = new Map(sources.map(source => [source.sha256, source]));
  for (const question of found) describe(question, names.get(question.original));
  linkStudyAids(found, sources);
  bank.examSources = [...new Map([...bank.examSources ?? [], ...sources].map(source => [source.sha256, source])).values()];
  return found.find(({ key }) => key === `saved:${id}`);
}

function navigate(view) {
  if (location.hash !== `#${view}`) location.hash = view;
  showView(view, true);
}

// The address shown; only Syllabuses has levels ("syllabus/<board>/<code>/…").
let shownRoute;
function showView(route, focus = false) {
  const view = route === "assets" ? "sources" : route.split("/")[0];
  const coverage = route === "sources/coverage";
  const timing = hostedViewTiming("switch workspace");
  shownRoute = route;
  // Hosted opens an exam beside a page of the library.
  if (view === "assessments" && pagedExam()) void examPart();
  else if (view === "plan" && pagedExam()) { /* the page reads its questions itself */ }
  else if (saved?.window && ((!hostedViewer && coverage) || ["assessments", "plan"].includes(view))) {
    void fullIndex().then(ready => {
      timing?.mark("subject_selection_and_load");
      timing?.finish(ready && location.hash === "#" + route ? "ready to show" : "not shown", { workspace: view });
      if (location.hash === "#" + route) {
        if (ready) showView(route, focus);
        else navigate(coverage ? "sources" : "questions");
      }
    });
    return;
  }
  const planning = view === "assessments";
  const active = planning ? $("questions") : views.find((section) => section.dataset.workspaceView === view) ?? views[0];
  const name = planning ? view : active.dataset.workspaceView;
  if (planning !== (shownWorkspace === "assessments")) {
    $("questions-title").textContent = planning ? "Assessments" : "Questions";
    $("questions").classList.toggle("planning", planning);
    $("exam-planner").hidden = !planning;
    dock.useLayout(planning ? "peep:exam-layout" : "peep:layout", planning ? examLayout : layoutPresets[0].layout);
    explorer.setPlanning(planning);
    if (planning) { planView.enter(); exam.render(); }
    else exam.close();
  }
  shownWorkspace = name;
  for (const section of views) section.hidden = section !== active;
  for (const link of document.querySelectorAll("[data-view]")) {
    if (link.dataset.view === name) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  if (name === "syllabus") syllabusView.open(route);
  if (name === "plan") planView.open();
  const heading = active.querySelector("h1");
  document.title = `${hosted ? "Peep Hosted" : "Peep"} · ${heading.textContent}`;
  if (name === "sources") {
    $("assets").hidden = coverage;
    $("catalogue-coverage").hidden = !coverage;
    $("coverage-link").setAttribute("aria-current", coverage ? "page" : "false");
    $("files-link").setAttribute("aria-current", coverage ? "false" : "page");
    if (coverage) renderSources();
    else void assets.open();
  }
  if (name === "reports" || name === "thresholds") renderSeriesView(name);
  if (name === "review") void renderReview();
  if (focus) heading.focus({ preventScroll: true });
  timing?.mark("show_shell");
  timing?.finish("shell shown", { workspace: name });
}

function currentRoute(event) {
  const route = location.hash.slice(1);
  if (route !== "view" && (!event || route !== shownRoute)) showView(route, Boolean(event));
}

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

// The words of the syllabus points each question is tagged with (syllabus-tags.js
// tagWords), by question: search finds a question by them too. Read after each
// load of the list, which is rebuilt only when they have changed.
let tagWords = new Map(), tagWordsOf = null, tagWordsSize = -1, tagRead = 0;
async function readTagWords() {
  const bank = saved, read = ++tagRead;
  if (!bank?.syllabusTagWords || bank.window || globalThis.PEEP_WORKER) return;
  const ids = bank.only ? questions.map(({ key }) => Number(key.slice(6))) : undefined;
  let found, names, tree;
  try {
    found = await bank.syllabusTagWords(ids);
    names = await bank.paperNames?.() ?? [];
    tree = await bank.syllabusTagTree?.(ids) ?? null;
  } catch { return; }
  if (bank !== saved || read !== tagRead) return;
  // The names saved syllabuses give their papers, for the Explorer's branches.
  const renamed = setPaperNames(names);
  const size = found.reduce((sum, [, words]) => sum + words.length, found.length);
  const same = tagWordsOf === bank && (size === tagWordsSize || (!found.length && !tagWords.size));
  if (!same) [tagWords, tagWordsOf, tagWordsSize] = [new Map(found.map(([id, words]) => [`saved:${id}`, words])), bank, size];
  if (renamed || !same) rebuildBank(true);
  // The Explorer's By syllabus tree.
  explorer.setTags(tree);
}

// What lists show of a question beside its record.
function describe(question, source) {
  if (question.ownSearch !== undefined) return;
  question.name = source?.name ?? "";
  const text = question.text.replace(/\s+/g, " ").trim();
  question.snippet = text.length > 165 ? text.slice(0, 165).trimEnd() + "…" : text;
  question.ownSearch = questionSearchText(question, text);
}

let sourceRows, savedSources;
function rebuildBank(tagged = false) {
  if (tagWordsOf !== saved) [tagWords, tagWordsOf, tagWordsSize] = [new Map(), saved, -1];
  if (!savedSources || sourceRows !== saved.documents) {
    sourceRows = saved.documents;
    savedSources = new Map(sourceRows?.map(source => [source.sha256, source]));
    documents = [...savedSources.values()].sort((a, b) => a.name.localeCompare(b.name));
  }
  $("source-tools").hidden = !savedSources.size && !saved.window;
  $("add-pdfs").hidden = Boolean(saved.window);
  // Nobody looks at the headless importer's page, and it works from the sources
  // alone: the questions, their search text and the explorer took most of the
  // 4 GB that the page and all its workers share.
  if (globalThis.PEEP_WORKER) {
    saved.questions = [];
    $("bank-loading").hidden = true;
    return;
  }
  questions = saved.questions ?? [];
  const total = saved.window?.bankTotal ?? saved.window?.total ?? questions.length;
  for (const question of questions) {
    // A question kept through a reload of other papers has these already: the
    // library gives a new record for every question of a paper that changed.
    // listVersions adds its translations' text to search, so that starts from
    // the question's own each time.
    describe(question, savedSources.get(question.original));
    question.search = question.ownSearch + (tagWords.get(question.key) ?? "");
  }
  listed = saved.window ? questions : listVersions(questions);
  if (!saved.window) {
    linkStudyAids(questions, documents);
    planView.load(questions);
    exam.load(questions);
  } else if (shownWorkspace === "assessments" && pagedExam() && !(examStore.schemes.open ? schemeSets : examPapers).has(saved)) void examPart();
  else if (shownWorkspace === "plan" && pagedExam() && !schemeSets.has(saved)) void planView.open(true);
  $("bank-name").textContent = saved?.name ?? "";
  drawWorkingSet();
  if (saved?.only && !directories.has(saved)) void directoryOf(saved).catch(() => {});
  $("bank-loading").hidden = loaded || total > 0;
  $("bank-empty").hidden = !loaded || total > 0;
  $("empty-title").textContent = storageError ? "Library access issue" : "Your library is empty";
  $("empty-copy").textContent = storageError ? "See the library status above."
    : saved?.id ? `Copy your source folders or PDFs into ${saved.name}/import. Peep imports them automatically.`
    : "This library is open for browsing. Open it with direct folder access to import questions.";
  $("question-workbench").hidden = $("layout-menu").hidden = !total;
  if (saved.window) explorer.loadPage(saved.window);
  else explorer.load(listed);
  if (!loaded && !total) $("question-count").textContent = "";
  if (!$("sources").hidden && !$("catalogue-coverage").hidden) {
    if (saved.window && !hostedViewer) navigate("sources");
    else renderSources();
  }
  if (!$("sources").hidden && !$("assets").hidden) void assets.open();
  if (!$("syllabus-view").hidden) syllabusView.questionsChanged();
  if (shownWorkspace === "reports" || shownWorkspace === "thresholds") renderSeriesView(shownWorkspace);
  if (!tagged) void readTagWords();
}

async function refreshLibrary(full = false) {
  // The questions already shown stay, dimmed, under a line that is indeterminate
  // unless the library is read in full (no current stored list), which reports its steps.
  const work = busy($("question-results"), { label: "Reloading the library…", dim: true });
  try {
    return await reloadLibrary(({ label, value, max }) => work.update({ label: `Reloading the library: ${label}…`, value, max }), full);
  } finally {
    work.done();
  }
}

async function reloadLibrary(progress, full) {
  const sequence = ++refreshSequence;
  const bank = saved;
  let times;
  try {
    await bank.reload(undefined, undefined, undefined, progress, full);
    if (sequence !== refreshSequence || bank !== saved) return;
    times = bank.reloadTimes;
    storageError = bank.storageIssue ?? "";
  } catch (error) {
    if (sequence !== refreshSequence || bank !== saved) return;
    storageError = `Could not refresh the library. ${error.message}`;
  }
  if (storageError) notify(storageError);
  loaded = true;
  const rebuilding = performance.now();
  if (times?.unchanged && !storageError) {
    // A save outside this working set can still change tags or other panels.
    void readTagWords();
    if (!$("sources").hidden && !$("assets").hidden) void assets.open();
    if (!$("syllabus-view").hidden) void syllabusView.reload();
    if (shownWorkspace === "reports" || shownWorkspace === "thresholds") renderSeriesView(shownWorkspace);
  } else rebuildBank();
  // A slow reload says where its time went.
  const rebuild = Math.round(performance.now() - rebuilding);
  if (times && times.read + rebuild > 1000)
    console.info(`[Peep timing] library reload | ms: read=${times.read} accept=${times.accept} attach=${times.attach} merge=${times.merge} rebuild=${rebuild} | detail: attempts=${times.attempts} documents=${times.changed}`);
  return !storageError;
}

// A partial page must never supply filter domains, placements or exam drafts.
// Coalesce typing and navigation while switching to the complete reader.
let expanding;
// Local folders can expand to a working set. Hosted expands to the whole
// library only when a workspace or control needs the complete index.
async function fullIndex() {
  const bank = saved;
  if (!bank?.window) return Boolean(bank);
  if (expanding?.bank !== bank) {
    expanding = { bank, ready: (async () => {
      if (hostedViewer) {
        await refreshLibrary({ only: null });
        return;
      }
      const choice = await askSyllabuses(bank);
      if (choice && bank === saved && await openSyllabuses(bank, choice) && bank.only) await includeRefs(examStore.refs());
    })().catch(error => notify(`The question index could not be opened. ${error.message}`)).finally(() => {
      if (expanding?.bank === bank) expanding = null;
    }) };
  }
  await expanding.ready;
  return bank === saved && !bank.window;
}
// An exam on Hosted needs only its own papers' questions, not the whole library's,
// which takes most of a minute to read. A paper of a scheme of work needs those
// the scheme can say anything of (schemeQuestions).
const pagedExam = () => Boolean(hostedViewer && saved?.window);
const examPart = refs => pagedExam() && examStore.schemes.open ? schemeQuestions({ refs }) : examQuestions(refs);
// The questions of the schemes in use, by library, as a full load gives them:
// { needs, file, at, asked, sources, questions, words, tags }. Imports save every
// few seconds, so a set is kept a while after the library has changed, and
// used until its successor has been read.
const schemeSets = new WeakMap(), schemeReads = new WeakMap(), SCHEME_AGE = 5 * 60000;
// Whether a set has the questions and tags these needs name.
const schemeCovers = (has, needs) => { const named = list => list.map(pair => JSON.stringify(pair)), syllabuses = named(has.syllabuses), all = [...syllabuses, ...named(has.also)];
  return named(needs.syllabuses).every(name => syllabuses.includes(name)) && named(needs.also).every(name => all.includes(name)); };
const refIds = ({ key, id, origin }) => [origin?.original, Number(/^saved:(\d+)$/.exec(key ?? id)?.[1]) || null].filter(Boolean);
function takeScheme(bank, set) {
  const names = new Map(set.sources.map(source => [source.sha256, source]));
  for (const question of set.questions) {
    describe(question, names.get(question.original));
    question.search = question.ownSearch + (set.words.get(question.key) ?? "");
    for (const id of refIds({ key: question.key, origin: question })) set.asked.add(id);
  }
  schemeSets.set(bank, set);
  const list = listVersions(set.questions);
  linkStudyAids(set.questions, set.sources);
  bank.examSources = [...new Map([...bank.examSources ?? [], ...set.sources].map(source => [source.sha256, source])).values()];
  planView.load(set.questions);
  exam.load(set.questions);
  explorer.setOwn({ questions: set.questions, list });
}
// Reads them, unless they are held. refs: questions about to be used that may be
// among no scheme's; plan: a scheme about to be opened.
async function schemeQuestions({ refs = [], plan } = {}) {
  const bank = saved;
  if (!bank?.window) return Boolean(bank);
  const wanted = [...examStore.refs(), ...refs], needs = planView.needs(plan);
  const held = schemeSets.get(bank), same = Boolean(held && schemeCovers(held.needs, needs)), reading = schemeReads.get(bank);
  if (!same && reading && schemeCovers(reading.needs, needs)) return await reading.work.catch(() => false) && bank === saved && schemeQuestions({ refs, plan });
  const lacks = wanted.filter(ref => !same || !refIds(ref).some(id => held.asked.has(id)));
  const request = list => ({ questions: list.flatMap(refIds).filter(Number.isSafeInteger), originals: [...new Set(list.map(({ origin }) => origin?.original).filter(Boolean))] });
  const work = same ? null : busy($(shownWorkspace === "plan" ? "plan-body" : "question-results"), { label: "Reading the scheme’s questions…" });
  try {
    if (same) {
      if (lacks.length) {
        const found = await bank.paperQuestions(request(lacks));
        if (bank !== saved || schemeSets.get(bank) !== held) return bank === saved && schemeQuestions({ refs, plan });
        if (!bank.window) return true;
        const papers = new Set(held.questions.map(({ paper }) => paper));
        takeScheme(bank, { ...held, asked: new Set([...held.asked, ...lacks.flatMap(refIds)]),
          sources: [...new Map([...held.sources, ...found.documents].map(source => [source.sha256, source])).values()],
          questions: [...held.questions, ...found.questions.filter(({ paper }) => !papers.has(paper))] });
      }
      if (held.file === bank.loadedFile || Date.now() - held.at < SCHEME_AGE || schemeReads.has(bank)) return true;
    }
    const file = bank.loadedFile;
    const entry = { needs, work: bank.schemeQuestions({ ...needs, ...request(wanted) }).then(({ tags, documents: sources, questions, words }) => {
      if (bank !== saved) return false;
      // Another plan's were asked for meanwhile, or the whole library was read.
      if (schemeReads.get(bank) !== entry) return schemeReads.get(bank)?.work ?? true;
      if (!bank.window) return true;
      takeScheme(bank, { needs, file, at: Date.now(), asked: new Set(wanted.flatMap(refIds)), sources, questions, tags,
        words: new Map(words.map(([id, each]) => [`saved:${id}`, each])) });
      return true;
    }).finally(() => { if (schemeReads.get(bank) === entry) schemeReads.delete(bank); }) };
    schemeReads.set(bank, entry);
    // A set held already serves until then.
    if (same) { entry.work.catch(error => console.warn("The scheme's questions could not be read again.", error.message)); return true; }
    return await entry.work;
  } catch (error) {
    if (bank === saved) notify(`The scheme's questions could not be read. ${error.message}`);
    return false;
  } finally { work?.done(); }
}
// The exam's papers read so far, by library: { file, sources, questions }.
const examPapers = new WeakMap();
// refs: questions about to join the exam, beside those already in it. Without
// any, papers read before the library's last save are read again.
async function examQuestions(refs = []) {
  const bank = saved;
  if (!bank?.window) return Boolean(bank);
  const file = bank.loadedFile, before = examPapers.get(bank);
  const held = before && (refs.length || before.file === file) ? before.questions : [];
  const keys = new Set(held.map(({ key }) => key)), originals = new Set(held.map(({ original }) => original));
  let kept = [];
  try { kept = examStore.readDraft()?.refs ?? []; } catch { /* the planner says so */ }
  const wanted = [...kept, ...refs].filter(({ key, id, origin }) => !keys.has(key ?? id) && !originals.has(origin?.original));
  const work = !before && wanted.length ? busy($("exam-track"), { label: "Reading the exam’s questions…" }) : null;
  try {
    const { documents: sources, questions: found } = await bank.paperQuestions({
      questions: wanted.map(({ key, id }) => Number(/^saved:(\d+)$/.exec(key ?? id)?.[1])).filter(Boolean),
      originals: [...new Set(wanted.map(({ origin }) => origin?.original).filter(Boolean))] });
    if (bank !== saved) return false;
    if (!bank.window) return true;
    const names = new Map(sources.map(source => [source.sha256, source]));
    for (const question of found) describe(question, names.get(question.original));
    linkStudyAids(found, sources);
    // Another question may have been added meanwhile: keep its paper too.
    const others = examPapers.get(bank), papers = new Set(found.map(({ paper }) => paper)), read = new Set(found.map(({ original }) => original));
    const all = [...(others?.questions ?? []).filter(({ paper, original }) => !papers.has(paper) && !read.has(original)), ...found];
    // The papers' own files, which this page of the library may not hold.
    bank.examSources = [...new Map([...others?.sources ?? [], ...sources].map(source => [source.sha256, source])).values()];
    examPapers.set(bank, { file: held.length ? before.file : file, sources: bank.examSources, questions: all });
    exam.load(all);
    return true;
  } catch (error) {
    if (bank === saved) notify(`The exam's questions could not be read. ${error.message}`);
    return false;
  } finally { work?.done(); }
}
// Keep one directory per accepted file. A replacement may add new subjects.
const directories = new WeakMap();
function directoryOf(bank) {
  if (!directories.has(bank) || directories.get(bank).file !== bank.loadedFile) {
    const reading = bank.syllabusDirectory();
    reading.file = bank.loadedFile;
    directories.set(bank, reading);
    reading.then(found => {
      reading.found = found;
      if (bank === saved && directories.get(bank) === reading) drawWorkingSet();
    }, () => { if (directories.get(bank) === reading) directories.delete(bank); });
  }
  return directories.get(bank);
}
// The papers the Explorer's tree is drawn from while the library is paged, as
// question-hierarchy.js reads questions: one entry for each paper, with its count,
// of the syllabuses opened, and for the others one for the papers of the same
// syllabus years. Its value: { papers, opened: the opened codes, or null for all }.
const paperTrees = new WeakMap();
const paperTreeOf = (bank, codes = []) => treeOf(paperTrees, bank, { codes }, async (held, open, more) => {
  const answer = await bank.paperTree({ since: held?.mark, open: open.codes, more, whole: Boolean(held) && !held.value.opened });
  const { syllabuses, papers, names, changed, mark } = answer;
  if (answer.same) return { ...held, mark };
  if (names) setPaperNames(names);
  if (answer.totals) {
    const key = JSON.stringify([syllabuses, answer.totals, papers, answer.opened]);
    if (key === held?.key && !names) return { ...held, mark };
    const entry = (at, paper) => { const [board, code, title, qualification] = syllabuses[at]; return { paper: [board, code, ...paper], title, qualification }; };
    const found = new Map();
    for (const [id, at, ...paper] of papers) {
      const count = paper.pop();
      if (!found.has(id)) found.set(id, { key: `paper:${id}`, count, entries: [] });
      found.get(id).entries.push(entry(at, paper));
    }
    return { mark, key, value: { opened: new Set(answer.opened), papers: [...found.values(),
      ...answer.totals.map(([years, count], index) => ({ key: `papers:${index}`, count, unread: true, entries: years.map(([at, year]) => entry(at, [year])) }))] } };
  }
  // Until the library has its totals: every paper, or those saved since.
  const found = new Map(changed && held.found), shown = () => JSON.stringify(changed?.map((id) => found.get(id) ?? null));
  const before = shown();
  for (const id of changed ?? []) found.delete(id);
  for (const [id, at, year, session, component, variant, count] of papers) {
    const [board, code, title, qualification] = syllabuses[at];
    if (!found.has(id)) found.set(id, { key: `paper:${id}`, count, entries: [] });
    found.get(id).entries.push({ paper: [board, code, year, session, component, variant], title, qualification });
  }
  if (changed && shown() === before) return { ...held, mark };
  return { mark, found, value: { opened: null, papers: [...found].sort(([a], [b]) => a - b).map(([, paper]) => paper) } };
});
// The By syllabus tree's points and tags, of the editions opened (tree-counts.js
// readPointTotals), or of all until the library has its totals.
const pointTrees = new WeakMap();
const pointTreeOf = (bank, wanted) => treeOf(pointTrees, bank, wanted, async (held, open, more) => {
  const before = held?.value, known = before?.counts && before.editions.map(([id]) => id);
  const answer = await bank.pointTree({ since: held?.mark, open: { ...open, known }, more, whole: Boolean(before) && !before.counts });
  const { mark } = answer, next = (value) => ({ mark, value });
  if (answer.same) return next(before);
  if (answer.kept) {
    const own = (counts) => JSON.stringify(counts.filter(([id]) => known.includes(id)));
    if (own(answer.counts) === own(before.counts))
      return next(JSON.stringify(answer.counts) === JSON.stringify(before.counts) ? before : { ...before, counts: answer.counts });
  } else if (!answer.changed) {
    delete answer.mark;
    return next(before && JSON.stringify(answer) === JSON.stringify(before) ? before : answer);
  } else {
    const value = withTags(before, answer);
    if (value) return next(value);
  }
  const { mark: read, ...value } = await bank.pointTree({ open });
  return { mark: read, value };
});
// A tree is read once for each state of the library and of what is opened in it,
// and is the same object when the saves since changed nothing of it. wanted: lists
// of what must be open, which stays open. read(held, open, more): the last
// { mark, value }, all that is open, whether that is more than it held → the next.
function treeOf(trees, bank, wanted, read) {
  if (!trees.has(bank)) trees.set(bank, { open: {} });
  const tree = trees.get(bank);
  for (const [name, values] of Object.entries(wanted)) tree.open[name] = [...new Set([...tree.open[name] ?? [], ...values])];
  const open = { ...tree.open }, size = Object.values(open).flat().length;
  if (!tree.reading || tree.file !== bank.loadedFile || tree.size !== size) {
    const reading = read(tree.held, open, Boolean(tree.held) && tree.held.size !== size).then((held) => {
      if (tree.reading === reading) tree.held = { ...held, size };
      return held.value;
    });
    tree.size = size;
    [tree.reading, tree.file] = [reading, bank.loadedFile];
    reading.catch(() => { if (tree.reading === reading) tree.reading = undefined; });
  }
  return tree.reading;
}
function askSyllabuses(bank) {
  return chooseSyllabuses(directoryOf(bank), bank.only ?? []);
}
async function openSyllabuses(bank, choice) {
  if (!await refreshLibrary({ only: choice.only ?? null })) return false;
  if (bank.id && pagedChoice == null) writeChoice(bank.id, choice);
  drawWorkingSet();
  return bank === saved;
}
async function changeSyllabuses() {
  const bank = saved;
  try {
    const choice = await askSyllabuses(bank);
    if (choice && bank === saved) await openSyllabuses(bank, choice);
  } catch (error) { notify(`The syllabuses could not be opened. ${error.message}`); }
}
function drawWorkingSet() {
  if (!hostedViewer)
    showWorkingSet($("working-set"), saved?.only, saved?.id && !saved.window && readChoice(saved.id)?.all, directories.get(saved)?.found, () => void changeSyllabuses());
  $("entire-bank-label").textContent = saved?.only ? "Search all open syllabuses" : "Search entire library";
}
// Opens these syllabuses beside those held: [[board, code], …].
async function includeSyllabuses(pairs) {
  const bank = saved;
  if (!bank?.partial) return true;
  if (hostedViewer) return fullIndex();
  const held = bank.only ?? readChoice(bank.id)?.only ?? [], known = new Set(held.map(pairKey));
  const more = [...new Map(pairs.map(pair => [pairKey(pair), pair])).values()].filter(pair => !known.has(pairKey(pair)));
  if (!more.length && !bank.window) return true;
  return openSyllabuses(bank, { only: [...held, ...more] });
}
// The syllabuses of questions that are wanted but not held: by question ID, or
// by the original's hash. One of several a question is listed under will do.
async function includeQuestions(request) {
  const bank = saved;
  if (!bank?.partial || !(request.questions?.length || request.originals?.length)) return true;
  if (hostedViewer) return fullIndex();
  const found = new Map();
  for (const [each, board, code] of await bank.syllabusesOf(request)) found.set(each, [...(found.get(each) ?? []), [board, code]]);
  if (bank !== saved) return false;
  const wanted = new Map((bank.only ?? readChoice(bank.id)?.only ?? []).map(pair => [pairKey(pair), pair]));
  for (const pairs of found.values()) if (!pairs.some(pair => wanted.has(pairKey(pair)))) wanted.set(pairKey(pairs[0]), pairs[0]);
  return includeSyllabuses([...wanted.values()]);
}
const includeRefs = refs => includeQuestions({ originals: [...new Set(refs.map(({ origin }) => origin?.original).filter(Boolean))],
  questions: refs.filter(({ origin }) => !origin?.original).map(({ key }) => Number(/^saved:(\d+)$/.exec(key)?.[1])).filter(Boolean) });
// After opening: the starred syllabuses and the kept place's when none were
// chosen yet, and those the exams and schemes kept in this browser use.
async function settleSyllabuses(bank) {
  if (hostedViewer || !bank.partial || pagedChoice != null || !bank.id) return;
  try {
    const directory = await directoryOf(bank);
    if (bank !== saved) return;
    if (!bank.only && !readChoice(bank.id) && !expanding) {
      const kept = explorer.savedSyllabus();
      const own = directory.filter(each => pins.has(markOf(each)) || (kept && each.code === kept.code && boardValue(each.board, each.qualification) === kept.board));
      if (!own.length) return;
      await openSyllabuses(bank, { only: own.map(({ board, code }) => [board, code]) });
    }
    if (bank !== saved || !bank.only) return;
    await includeRefs(examStore.refs());
  } catch (error) { if (bank === saved) notify(`The syllabuses could not be opened. ${error.message}`); }
}
// The Syllabuses page also lists those that are not open.
function allSyllabuses() {
  const open = explorer.syllabuses(), known = new Set(open.map(({ key }) => key));
  if (!saved?.partial) return open;
  return [...open, ...(directories.get(saved)?.found ?? []).filter(each => !known.has(markOf(each))).map(each => {
    const path = paperScope({ paper: [each.board, each.code], title: each.title, qualification: each.qualification }, "syllabus").slice(0, 2);
    return { key: markOf(each), board: path[0].value, boardLabel: boardLabel(each.board, each.qualification), code: each.code, label: path[1].label,
      questions: null, papers: each.papers, path, pair: [each.board, each.code] };
  })];
}

async function fetchPage(direction, query, preview) {
  const bank = saved;
  const work = busy($("question-results"), { label: "Loading questions…" });
  const timing = hostedViewTiming("load question page");
  let firstPreview = false, outcome = "discarded", rows;
  try {
    const page = await bank.page(direction, query, ({ preview: partial, ...progress }) => {
      if (bank !== saved) return;
      work.update(progress);
      if (partial && partial.snapshot === bank.window?.snapshot && preview) {
        if (!firstPreview) timing?.mark("first_partial");
        firstPreview = true;
        preview(partial);
      }
    });
    if (page && bank === saved) {
      outcome = "ready";
      rows = page.rows.length;
      return page;
    }
  } catch (error) {
    if (bank !== saved || error.name === "AbortError") return;
    outcome = "failed";
    if (error.name === "LibraryChanged" && bank.dbHandle) await refreshLibrary();
    else {
      notify("Could not load questions. " + error.message);
      return null;
    }
  } finally {
    work.done();
    timing?.mark(firstPreview ? "remaining_page_work" : "page_work");
    timing?.finish(outcome, { direction, rows });
  }
}

let indexedBank, indexedDocuments, sourceIndex;
function existing(items) {
  const bank = saved;
  if (bank.partial) return bank.lookupSources(items).then(indexSources);
  if (indexedBank === bank && indexedDocuments === bank.documents) return sourceIndex;
  indexedBank = bank;
  indexedDocuments = bank.documents;
  return sourceIndex = indexSources(bank);
}

function indexSources({ documents, identities }) {
  return {
    originals: new Map(documents.map(source => [source.sha256, source])),
    hashes: new Set(documents.map((source) => source.sha256)),
    origins: new Map(documents.map((source) => [source.sha256, source.origins ?? []])),
    // A catalogued question paper intake may still extract. Kept mark schemes
    // and reports have no run either, but their bytes are only ever duplicates.
    reusable: new Set(documents.filter((source) => source.kind === "question_paper" && (!source.state || source.state === "failed")
      && !source.papers.some((key) => identities.has(key))).map((source) => source.sha256)),
    keys: identities,
  };
}


async function showPaper(key) {
  if (hostedViewer && saved?.window) {
    try {
      // A paper the tree lacks may have been saved since the tree was read.
      const code = JSON.parse(key)[1];
      let read = await explorer.treeRead(code);
      const bank = saved, changed = async () => Boolean(bank.dbHandle) &&
        (await bank.dbHandle.getFile()).peepRemote?.version !== bank.loadedFile.peepRemote?.version;
      if (!read || (!explorer.hasPaper(key) && await changed())) {
        if (!await refreshLibrary() || bank !== saved) return;
        read = await explorer.treeRead(code);
      }
      if (!read) return notify("The library's papers could not be read. Try again in a minute.");
    } catch (error) { return notify(error.message); }
  } else if (saved?.partial && !explorer.hasPaper(key)) {
    try { if (!await includeSyllabuses([JSON.parse(key).slice(0, 2)])) return; } catch (error) { return notify(error.message); }
  }
  navigate("questions");
  if (!explorer.showPaper(key)) notify("This paper has no questions in the current library.");
}

async function showSources(name) {
  if (hostedViewer) { navigate("sources"); return assets.find(name); }
  if (saved?.window && !await fullIndex()) return;
  catalogue?.clearFilters();
  $("source-search").value = name;
  $("catalogue-view").value = "list";
  renderSources(true);
  navigate("sources/coverage");
}

function originalURL(file, page = null) {
  if (!sourceURLs.has(file)) {
    sourceURLs.set(file, URL.createObjectURL(new Blob([file], { type: file.type || "application/pdf" })));
  }
  return sourceURLs.get(file) + (page ? `#page=${page}` : "");
}

// Open the original in a tab (or a tab opened during the click), or save a
// non-PDF resource under its own name.
function openOriginal(file, page, download, view = null) {
  const url = originalURL(file, page);
  if (download) {
    view?.close();
    const link = element("a");
    link.href = url;
    link.download = download;
    link.click();
  } else if (view) view.location.href = url;
  else window.open(url, "_blank");
}

// The saved part chosen in the main view's part selector, or null for the whole question.
function focusedPartId() {
  let items = questionDetail?.detail?.parts, part = null;
  for (const index of renderer.focusedPart.split("/").slice(1)) { part = items?.[Number(index)]; items = part?.parts; }
  return part?.id ?? null;
}

// The Debugger popup holds one session at a time, pinned to the question (and
// revision) or mark scheme it was opened for: selecting another question leaves
// it alone, since it holds unsaved correction drafts. Minimising keeps the
// session as a tab in the tray. Closing the popup, opening another session or
// changing library ends it through endDebugger, the one path that saves those drafts.
const debuggerBox = $("debugger-box");
const debuggerTitle = $("debugger-title");
const debuggerBody = debuggerBox.querySelector(".debugger-body");
let debugSession = null, debugOpening = false, debugSaving = false, debugEnding = Promise.resolve();

function showDebugger() {
  trayRemove("debugger");
  if (!debuggerBox.open) debuggerBox.show();
  $("debugger-minimise").focus({ preventScroll: true });
}
function minimiseDebugger() {
  if (!debuggerBox.open) return;
  debuggerBox.close();
  trayAdd("debugger", { label: debuggerTitle.textContent.split(" · ")[0], title: `Restore the debugger: ${debuggerTitle.textContent}`,
    icon: "debugger", restore: showDebugger });
}
$("debugger-minimise").onclick = minimiseDebugger;
$("debugger-close").onclick = () => { void endDebugger(); };

function debuggerIdle() {
  debuggerTitle.textContent = "Debugger";
  debuggerBox.classList.remove("debugging");
  debuggerBody.replaceChildren(element("p", "Open the debugger from a question's Source box.", "muted"));
}
debuggerIdle();

// Ends the open session, if any, and resolves once its corrections are saved
// (or failed to save). Its inspection is closed exactly once, here.
function endDebugger() {
  const session = debugSession;
  if (!session) return debugEnding;
  debugSession = null;
  session.live = false;
  session.work?.done();
  session.developerSwitch?.remove();
  session.urls.forEach(url => URL.revokeObjectURL(url));
  debuggerIdle();
  debuggerBox.close();
  trayRemove("debugger");
  return debugEnding = saveDebuggerCorrections(session);
}

// Saves a closed session's corrections. On failure they stay in this tab and a
// tray tab tries again, so closing the debugger never loses them.
function saveDebuggerCorrections(session) {
  trayRemove("debugger-unsaved");
  debugSaving = true;
  notify("Saving debugger corrections…");
  return Promise.resolve().then(() => session.inspection?.close() ?? false).then(stored => {
    notify(stored ? "Debugger corrections saved to the library." : "");
    // Saved corrections add a Human version: show its toggle if that question is still shown.
    if ((stored || session.correctionsSaved) && session.bank === saved && session.question
      && questionDetail?.question.key === session.question.key) void preview(questionDetail.question);
  }, error => {
    const reason = /SQLITE_IOERR|NotReadable/i.test(error.message) ? "the library could not be read while saving" : error.message;
    notify(`Debugger corrections not saved yet: ${reason}. They are kept; use “Save corrections” at the bottom right to try again.`);
    if (session.bank === saved) trayAdd("debugger-unsaved", { label: "Save corrections", icon: "debugger",
      title: "Try again to save the debugger corrections to the library", restore: () => { debugEnding = saveDebuggerCorrections(session); } });
  }).finally(() => { debugSaving = false; });
}

// Starts a session in the Debugger popup, ending the current one first. The same
// session is only brought forward; clicks while one starts are ignored.
async function openDebugger(key, title, control, load) {
  if (debugSession?.key === key) { showDebugger(); return; }
  if (debugOpening) return;
  debugOpening = true;
  control.disabled = true;
  const bank = saved;
  const ending = endDebugger();
  // The previous session's corrections may take a while to save: show the
  // popup now rather than after they are stored.
  if (debugSaving) {
    debuggerTitle.textContent = title;
    debuggerBody.replaceChildren(element("p", "Saving the previous debugger corrections…", "muted"));
    showDebugger();
  }
  try {
    await ending;
  } finally {
    debugOpening = false;
  }
  if (bank !== saved) {
    control.disabled = false;
    debuggerIdle();
    debuggerBox.close();
    return;
  }
  // A later click may supersede this session while it loads: the load then
  // stops at its next live() check and never writes into the box.
  const session = { key, bank, live: true, urls: [], inspection: null, developerSwitch: null, question: null, correctionsSaved: false };
  debugSession = session;
  debuggerTitle.textContent = title;
  debuggerBox.classList.add("debugging");
  const status = element("p", "Loading the original…");
  status.setAttribute("role", "status");
  debuggerBody.replaceChildren(status);
  // The status line above already announces each phase; endDebugger also ends this.
  const work = session.work = busy(debuggerBox, { label: status.textContent, announce: false,
    skeleton: { into: debuggerBody, kind: "page" } });
  showDebugger();
  try {
    await load(session, status, work);
  } catch (error) {
    if (session.live) status.textContent = `Could not open the question: ${error.message}`;
  } finally {
    control.disabled = false;
    work.done();
  }
}

function debuggerOverlayControl(source, question, originalPage) {
  const bank = saved;
  // Mark schemes open in the same debugger with the scheme role set, read live
  // by the engine (schemes are not yet published), at this question's group.
  const scheme = source.kind === "mark_scheme";
  if (!bank || !source.id || (!scheme && (source.kind !== "question_paper" || !question?.revision))) return;
  if (sharedViewer) return;
  if (!developerMode) return button("Enable debugger", () => {
    if (intake.isBusy()) { notify("Finish the current import before enabling the debugger."); return; }
    const url = new URL(location.href); url.searchParams.set("developer", "1"); location.assign(url);
  });
  const wrap = element("div", "", "source-link actions-inline");
  const label = scheme ? `Debug how this mark scheme was read${question ? ` (question ${question.label})` : ""}`
    : `Fix how question ${question.label} was read`;
  const key = scheme ? `scheme:${source.id}:${question?.label ?? ""}` : `question:${question.key}:${question.revision}`;
  const title = scheme ? `${source.name} · how Peep read the mark scheme` : `Question ${question.label} · how Peep read it`;
  const header = debuggerBox.querySelector(".debugger-header");
  const control = button("", () => openDebugger(key, title, control, async (session, status, work) => {
    const body = debuggerBody;
    const openedView = $("question-view").hidden || !nativeOn() ? "paper" : "native";
    const live = () => session.live;
    const step = (text, value = null, max = null) => {
      if (!live()) return;
      status.textContent = text;
      work.update({ label: text, value, max });
    };
    const showSwitch = (developerSwitch) => {
      session.developerSwitch = developerSwitch;
      header.insertBefore(developerSwitch, header.querySelector(".debugger-controls"));
    };
    session.question = scheme ? null : question;
    const original = (async () => {
      const file = source.file ?? bank.matches.get(source.sha256) ?? await findOriginal(bank, source);
      if (!file) throw new Error("The original isn’t included in this library.");
      return file;
    })();
    const file = await original;
    const { pdfjsInspection } = await import("./pdfjs-inspection.js");
    if (!live()) return;
    step("Checking the original…");
    if (await digest(file) !== source.sha256) throw new Error("Original PDF does not match the saved source.");
    if (!live()) return;
    if (scheme) {
      step("Reading the mark scheme…");
      const { previewSchemeRevision, schemePage } = await import("./scheme-debug.js");
      const preview = await previewSchemeRevision(file, source.id, (page, pages) => {
        step(`Reading the mark scheme: page ${page} of ${pages}`, page, pages);
      });
      if (!live()) return;
      const inspection = session.inspection = pdfjsInspection(file, schemePage(preview, question?.label) ?? 1, preview, { roleSet: "mark_scheme" });
      showSwitch(inspection.developerSwitch);
      body.append(inspection.panel,
        diagnosticDetails("Scheme capture issues (live preview, not saved)", preview.scheme.issues ?? []));
      status.textContent = "";
      return;
    }
    step("Reading the saved extraction…");
    const revision = await bank.readDebugRevision(source.id, question.revision);
    if (!live()) return;
    // The developer's queue: the debugger files this question's entry and
    // shows what the queue says about the question.
    const asked = { sha256: source.sha256, question: question.label ?? null };
    const agentQueue = bank.dbDirectory ? {
      async read() {
        const { readAgentReports, questionReports } = await import("./agent-reports.js");
        return questionReports(await readAgentReports(bank), asked);
      },
      async file(report, options) {
        const { agentReportEntry, writeAgentReport, questionReports } = await import("./agent-reports.js");
        try {
          return questionReports(await writeAgentReport(bank, agentReportEntry({ ...report, question: asked.question }), options), asked);
        } catch (error) {
          // A closed debugger has nowhere of its own to say so.
          if (!live()) notify("Could not file the debugger report for the developer: " + error.message);
          throw error;
        }
      },
    } : null;
    // The question's flag and check, saved as the question page saves them and
    // against the revision and view the debugger was opened on.
    const id = savedQuestionId(question);
    const questionControls = bank.dbHandle && Number.isInteger(id) ? {
      flags: () => bank.questionFlags(id),
      async flag(note) {
        const { publishQuestionFlag } = await import("./library-storage.js");
        await publishQuestionFlag(bank, { question: id, revision: question.revision, view: openedView, note });
        void refreshFlags(bank, question);
        return openedView;
      },
      async clearFlags() {
        const { publishQuestionFlag } = await import("./library-storage.js");
        await publishQuestionFlag(bank, { question: id, clear: true });
        void refreshFlags(bank, question);
      },
      async checks() {
        const { current, text, title } = checkWording(await bank.questionChecks(id), question.revision, "Everything right ✓");
        return { current: Boolean(current), text, title };
      },
      async check(withdraw) {
        const { publishQuestionCheck } = await import("./library-storage.js");
        await publishQuestionCheck(bank, { question: id, revision: question.revision, withdraw });
        // The page's own check, when it shows this question with one.
        if (questionDetail?.question.key === question.key && !$("question-check").hidden)
          void refreshChecks(bank, question, questionDetail.chosen?.revision ?? questionDetail.question.revision);
      },
    } : null;
    const inspection = session.inspection = pdfjsInspection(file, originalPage, revision, { readAsset: path => bank.files.repositoryFile(path),
      startPart: focusedPartId(), agentQueue, questionControls,
      saveCorrections: async record => {
        const { publishHumanCorrection } = await import("./library-storage.js");
        await publishHumanCorrection(bank, { ...record, document: source.id, revision: question.revision });
        session.correctionsSaved = true;
        explorer.forget("human");
      } });
    showSwitch(inspection.developerSwitch);
    body.append(inspection.panel);
    // The page is in place: the placeholder goes; saved content and glyphs follow below it.
    work.done();
    if (revision) {
      const preview = element("details", "", "dev-only");
      const content = element("div", "", "question-content");
      preview.append(element("summary", "Saved question content"), content);
      const report = JSON.parse(revision.run.diagnostics_json ?? "[]");
      const diagnostics = diagnosticDetails("Saved run diagnostics and missing evidence", report);
      diagnostics.classList.add("dev-only");
      body.append(preview, diagnostics);
      if (report.some(entry => entry.glyphs?.length)) {
        const [{ glyphAssigner }, assignments] = await Promise.all([import("./debug-glyphs.js"),
          bank.glyphAssignments().catch(() => ({}))]);
        const assigner = live() && glyphAssigner(report, {
          assignments,
          show: (page, box) => inspection.show(page, box),
          assign: bank.dbHandle ? async (glyph, text) => {
            const { publishGlyphAssignment } = await import("./library-storage.js");
            await publishGlyphAssignment(bank, { key: glyph.key, text, document: source.id, page: glyph.page });
            whiskers.request(source);
          } : null,
        });
        if (assigner) body.insertBefore(assigner, diagnostics);
      }
      if (!live()) return;
      if (!revision.parts.length) content.textContent = "No saved parts for this revision.";
      renderParts(revision.parts, content, async ({ path, media_type }) => {
        const asset = await bank.files.repositoryFile(path);
        if (!live() || !asset) return null;
        const url = URL.createObjectURL(new Blob([asset], { type: media_type }));
        session.urls.push(url);
        return url;
      }, null);
      groupCodeParagraphs(content);
    }
    status.textContent = "";
  }));
  control.replaceChildren(icon("debugger"));
  control.className = "icon-button source-debug-button";
  control.setAttribute("aria-label", label);
  control.title = label;
  wrap.append(control);
  return wrap;
}

// The box (or Catalogue workbench) that shows a control's waits (busy.js).
const boxOf = (node) => node.closest("[data-material-box], .debugger-box, .catalogue-workbench, .preview-box");

function sourceControl(source, page = null, question = null) {
  const isPdf = !source.media_type || source.media_type === "application/pdf";
  const label = isPdf ? (page ? `Open PDF · page ${page}` : "Open PDF") : "Open resource";
  const file = source.file ?? saved?.matches.get(source.sha256);
  const download = isPdf ? null : source.name;
  if (!file && (!source.saved || !saved)) return element("span", "Original unavailable", "muted");
  const bank = saved;
  const wrap = element("div", "", "source-link actions-inline");
  // One control: find the original on demand, then open it. The window opens
  // during the click so the browser does not block it while matching runs.
  let found = file;
  const check = button("", async () => {
    if (found) { openOriginal(found, page, download); return; }
    check.disabled = true;
    state.textContent = "";
    const view = isPdf ? window.open("", "_blank") : null;
    const work = busy(boxOf(wrap), { label: `Looking for ${source.name}…` });
    try {
      const match = await findOriginal(bank, source);
      if (match) {
        found = match;
        openOriginal(match, page, download, view);
      } else {
        view?.close();
        state.textContent = "The original isn’t included in this library. If you have it, use Find missing originals in the catalogue.";
      }
    } catch (error) {
      view?.close();
      state.textContent = `Could not locate ${source.name}: ${error.name}: ${error.message}`;
    } finally {
      check.disabled = false;
      work.done();
    }
  });
  check.replaceChildren(icon("open-external"));
  check.className = "icon-button source-open-button";
  check.setAttribute("aria-label", label);
  check.title = label;
  const state = element("span", "", "muted");
  state.setAttribute("role", "status");
  wrap.append(check, state);
  const debug = debuggerOverlayControl(source, question, page);
  if (debug) wrap.append(debug);
  return wrap;
}

// Find this paper's mark scheme in the library folder by its Cambridge name
// (…_qp_… → …_ms_…) and import it as a source of the paper, without extraction.
// Reports whether it worked. Web discovery waits for an LLM route.
function schemeFinder(papers, paperKeys) {
  const names = [...new Set(papers.map((paper) => paper.name).filter((name) => /_qp_/i.test(name))
    .map((name) => name.replace(/_qp_/i, "_ms_").toLowerCase()))];
  const bank = saved;
  if (!names.length || !bank) return null;
  const wrap = element("div", "", "source-link actions-inline");
  const state = element("span", "", "muted");
  state.setAttribute("role", "status");
  const label = "Find and import the mark scheme from this library's folder";
  const find = button("", async () => {
    find.disabled = true;
    let result = null;
    // The status beside the button announces each step; the box line follows it.
    const work = busy(boxOf(wrap), { label: "Looking in the library folder…", announce: false });
    try {
      state.textContent = "Looking in the library folder…";
      const wanted = (file) => names.includes(file.name.toLowerCase());
      // The folder as listed when the library opened, then import/ as it is now.
      let found = bank.pdfs.find(wanted);
      let path = found?.webkitRelativePath || found?.name;
      if (!found && bank.handle) {
        state.textContent = "Looking in import/…";
        work.update({ label: state.textContent });
        for await (const entry of importEntries(bank)) if (wanted(entry.file)) { found = entry.file; path = entry.path; break; }
      }
      if (!found) { result = `Not found: no ${names.join(" or ")} in this library's folder.`; return; }
      if (bank !== saved) return;
      const hash = await digest(found);
      if ((await existing([{ sha256: hash }])).hashes.has(hash)) {
        result = `${path} is already in the library but is not linked to this paper. Check its identity in the catalogue.`;
        return;
      }
      const { publishSchemeSource } = await import("./library-storage.js");
      const report = (text) => { state.textContent = text; work.update({ label: text }); };
      const saved_ = await documentTurn(bank, report, () => {
        report(`Importing ${path}…`);
        return publishSchemeSource(bank, found, { sourcePath: path, paperKeys });
      });
      result = `Imported ${found.name}: ${answerSummary(saved_.summary)} (stored as repository/${saved_.path}).`;
      notify(result);
      await publishChange(true);
    } catch (error) {
      result = `Import failed: ${error.message}`;
    } finally {
      find.disabled = false;
      work.done();
      if (result) state.textContent = result;
    }
  });
  find.replaceChildren(icon("search"));
  find.className = "icon-button source-open-button";
  find.setAttribute("aria-label", label);
  find.title = label;
  wrap.append(find, state);
  return wrap;
}

function sourceState(source) {
  if (source.state === "succeeded") return "Extracted";
  if (source.state === "needs_review") return "Review required";
  if (source.state === "failed") return "Extraction failed";
  if (source.state === "started") return "Run unfinished";
  return "Source only";
}

// The last explicit re-extraction. Its Revert lasts until a page refresh, a
// library change or the next successful re-extraction.
let extractionWork, lastExtraction;
const extractionControls = new Set();

// "30 answers, 30 linked to questions; not matched: 4(c)".
function answerSummary(summary) {
  if (!summary) return "kept as a source; no answers could be read from its layout yet";
  const missing = summary.unlinked ?? [];
  return `${summary.entries} ${summary.entries === 1 ? "answer" : "answers"}, ${summary.linked} linked to questions` +
    (missing.length ? `; not matched: ${missing.slice(0, 8).join(", ")}${missing.length > 8 ? "…" : ""}` : "");
}

// Explicit document work takes its turn on the same queue as imports and
// re-extraction (one document at a time) and goes ahead of the background
// updater, as Re-extract does.
async function documentTurn(bank, report, run) {
  try {
    if (whiskers.isBusy()) {
      report("Stopping the background update…");
      await whiskers.prepareSwitch("Making way for your request");
    }
    report("Waiting for the current import or extraction…");
    return await navigator.locks.request("peep-whiskers:" + bank.id, run);
  } finally {
    whiskers.resumeAfterSwitch();
  }
}

// Read a saved mark scheme's answers again (replacing only Peep's earlier
// reading of it) and report how many were linked to the paper's questions.
function schemeExtractionControl(source) {
  if (!saved?.dbHandle || source.kind !== "mark_scheme" || !source.saved) return;
  const bank = saved;
  const wrap = element("div", "", "actions");
  const status = element("span", "", "muted");
  status.setAttribute("role", "status");
  const label = source.state ? "Re-extract answers" : "Extract answers";
  const extract = button("", async () => {
    extract.disabled = true;
    let message;
    // Phases only, no reliable count: an indeterminate line; the status beside it announces them.
    const work = busy(boxOf(wrap), { label: "Finding the original…", announce: false });
    const report = (text) => { status.textContent = text; work.update({ label: text }); };
    try {
      const file = source.file ?? bank.matches.get(source.sha256) ?? await findOriginal(bank, source);
      if (!file) throw new Error("The original isn’t included in this library. If you have it, use Find missing originals in the catalogue.");
      const { publishSchemeExtraction } = await import("./library-storage.js");
      const result = await documentTurn(bank, report, () => {
        report("Reading the mark scheme…");
        return publishSchemeExtraction(bank, source, file);
      });
      message = `Extracted ${source.name}: ${answerSummary(result.summary)}.`;
      notify(message);
      await publishChange(true);
    } catch (error) {
      message = `Answer extraction failed: ${error.message}`;
    } finally {
      extract.disabled = false;
      work.done();
      if (message) status.textContent = message;
    }
  });
  extract.append(icon("re-extract"));
  extract.className = "icon-button";
  extract.setAttribute("aria-label", label);
  extract.title = label;
  wrap.append(extract, status);
  return wrap;
}

function extractionControl(source) {
  if (!saved?.dbHandle || source.kind !== "question_paper") return;
  const bank = saved;
  const wrap = element("div", "", "actions");
  const extract = button("", () => updateExtraction(bank, source, false, boxOf(wrap)));
  extract.append(icon("re-extract"));
  extract.className = "icon-button";
  extract.setAttribute("aria-label", "Re-extract");
  extract.title = "Re-extract";
  const revert = button("Revert", () => updateExtraction(bank, source, true, boxOf(wrap)));
  const status = element("span", "", "muted");
  status.setAttribute("role", "status");
  const copy = button("Copy details", async () => {
    const details = extractionWork?.details;
    if (!details) return;
    await navigator.clipboard.writeText(details);
    copy.textContent = "Copied";
    tick(copy);
    setTimeout(() => { copy.textContent = "Copy details"; }, 1500);
  });
  wrap.append(extract, revert, status, copy);
  function paint() {
    const work = extractionWork?.bank === bank && extractionWork.source === source.id ? extractionWork : null;
    extract.disabled = revert.disabled = Boolean(extractionWork?.running);
    revert.hidden = !(lastExtraction?.bank === bank && lastExtraction.source === source.id);
    status.textContent = work?.message ?? "";
    copy.hidden = !work?.details;
  }
  extractionControls.add({ wrap, paint });
  paint();
  return wrap;
}

function paintExtraction() {
  for (const control of extractionControls)
    if (control.wrap.isConnected) control.paint(); else extractionControls.delete(control);
}

// box: where the request was made (Source box or Catalogue), which shows the line.
async function updateExtraction(bank, source, undo, box = null) {
  if (extractionWork?.running || bank !== saved || bank.closed) return;
  const work = extractionWork = { bank, source: source.id, running: true, message: undo ? "Reverting…" : "Re-extracting…" };
  // Re-extraction reports phases but no reliable percentage: an indeterminate
  // line labelled with the phase; the status beside the buttons announces it.
  const line = busy(box, { label: work.message, announce: false });
  paintExtraction();
  const times = [];
  function phase(name) {
    times.push([name, performance.now()]);
    work.message = name + "…";
    line.update({ label: work.message });
    paintExtraction();
  }
  function duration() {
    const end = performance.now();
    const seconds = (from, to) => ((to - from) / 1000).toFixed(1) + " s";
    return times.length ? ` ${seconds(times[0][1], end)} (${times.map(([name, start], i) =>
      name.toLowerCase() + " " + seconds(start, times[i + 1]?.[1] ?? end)).join(", ")})` : "";
  }
  try {
    const { replaceJsRevision, revertJsRevision } = await import("./revision-preflight.js");
    // An explicit request goes ahead of the background updater.
    if (whiskers.isBusy()) {
      phase("Stopping the background update");
      await whiskers.prepareSwitch("Making way for your request");
    }
    if (hostedViewer) phase("Waiting for the Ubuntu importer to finish the current document");
    const result = await withHostedWriter(bank, () => undo
      ? revertJsRevision(bank, lastExtraction.proof) : replaceJsRevision(bank, source, phase));
    lastExtraction = undo || result.verification.removedQuestions ? undefined : { bank, source: source.id, proof: result.verification };
    work.message = result.warning ?? (undo ? "Reverted to the previous extraction." : "Re-extracted and saved." + duration());
    if (bank === saved && !result.warning) {
      // This was asked for, so show the new revision instead of the pinned one.
      if (questionDetail?.question.original === source.sha256) questionDetail = undefined;
      await publishChange(true);
    }
  } catch (error) {
    work.message = (undo ? "Not reverted. " : "Not replaced. ") + error.message;
    const causes = [];
    for (let cause = error.cause; cause && causes.length < 5; cause = cause.cause)
      causes.push(`Cause: ${cause.name ?? "Error"}: ${cause.message ?? cause}`);
    work.details = [
      `Peep ${undo ? "revert" : "re-extract"} failed`,
      `Source: ${source.name} (${source.sha256})`,
      `Time: ${new Date().toISOString()}`,
      `Error: ${error.name}: ${error.message}`,
      ...causes,
      `Phases:${duration() || " none"}`,
      `Stack: ${error.stack ?? "unavailable"}`,
    ].join("\n");
  } finally {
    work.running = false;
    line.done();
    whiskers.resumeAfterSwitch();
    paintExtraction();
  }
}

// Hosted's catalogue holds every document, whatever the Questions workspace
// shows, in the small form the server keeps (catalogue-overview.js).
// Once the library keeps its totals (document-places.js) those come first, and a
// syllabus's documents when it is opened.
const askCatalogue = async (bank, question) => (await request("question-catalogue", bank.handle.path, { method: "POST",
  headers: { "Content-Type": "application/json" }, body: JSON.stringify(question) })).json();
async function readCatalogue(bank) {
  const { coverage } = await askCatalogue(bank, { operation: "coverage" });
  return coverage ? { coverage } : sourcesOf(await askCatalogue(bank, { operation: "overview" }));
}
async function readCataloguePlaces(bank, wanted) {
  const found = await askCatalogue(bank, { operation: "coverage", ...wanted });
  if (!found.documents) throw new Error("The library is counting its documents again. Choose Refresh catalogue.");
  return found;
}

function renderSources(refresh = false) {
  catalogue ??= createCatalogue({ getBank: () => saved, getDocuments: () => documents, sourceControl, extractionControl,
    loadSources: hostedViewer ? readCatalogue : undefined, loadPlaces: readCataloguePlaces,
    discoveryControl: (placement, kind) => sourceDiscovery.control(placement, kind),
    showPaper, hasPaper: key => Boolean(hostedViewer && saved?.window) || explorer.hasPaper(key),
    getReferences: placements => databaseClient.catalogueReferences(placements),
    getComponentVersions: ensureComponentVersions, removeDuplicates: null });
  // Hosted saves all the time: its catalogue keeps its own pace (catalogue.js open).
  if (refresh && !hostedViewer) void catalogue.refresh();
  else catalogue.open();
}

const renderer = createQuestionRenderer({
  $, preview, applyPreviewFont, readReading, savedQuestionId: question => savedQuestionId(question),
  get renderSequence() { return renderSequence; },
  get saved() { return saved; },
  get documents() { return documents; },
  get questionDetail() { return questionDetail; },
  get exam() { return exam; },
  get selected() { return selected; },
  get previewFontSelection() { return previewFontSelection; },
});
const { renderParts, renderPartControls, renderViewSwitch, renderExamItem, appendAnswers,
  sectionInstruction, humanSummary, nativeOn } = renderer;

let imageURLs = [];
let observedQuestionFont = null;
// The interpretation chosen per question: Peep's, an LLM's or a person's. The
// default order is LLM, Peep, Human. Each alternative is tinted more strongly
// the newer it is than the one shown, and fades the older it is.
const shownVersion = new Map();
const VERSION_NAMES = { peep: "Peep", llm: "LLM", human: "Human" };
const savedTime = at => Date.parse(String(at ?? "").replace(" ", "T") + (/[zZ]|[+-]\d\d:?\d\d$/.test(at ?? "") ? "" : "Z"));
function renderVersions(question, versions, chosen) {
  const bar = $("question-versions");
  bar.hidden = versions.length < 2;
  const shownAt = savedTime(chosen?.at);
  bar.replaceChildren(...versions.map(version => {
    const choice = button(VERSION_NAMES[version.kind], () => { shownVersion.set(question.key, version.kind); void preview(question); });
    choice.setAttribute("aria-pressed", String(version === chosen));
    let age = "";
    const at = savedTime(version.at);
    if (version !== chosen && Number.isFinite(at) && Number.isFinite(shownAt)) {
      const days = (at - shownAt) / 864e5;
      // Same day, a week, a month or more on a log scale.
      const scale = Math.min(1, Math.log10(1 + Math.abs(days)) / Math.log10(31));
      choice.style.setProperty("--recency", String(days >= 0 ? 0.45 + 0.55 * scale : 0.45 - 0.35 * scale));
      choice.classList.add("version-alternative");
      age = days >= 0 ? "newer than the version shown" : "older than the version shown";
      choice.setAttribute("aria-label", `${VERSION_NAMES[version.kind]}, ${age}`);
    }
    choice.title = [(version.kind === "human" ? "Corrections saved from the debugger " : "Saved ") + (version.at ?? ""), age]
      .filter(Boolean).join(" · ");
    return choice;
  }));
}
// The preview's More menu (copy buttons and font): under its button, or above
// it when there is more room there, scrolling inside rather than leaving the window.
$("question-more-menu").addEventListener("beforetoggle", (event) => {
  if (event.newState !== "open") return;
  const rect = $("question-more").getBoundingClientRect();
  const { clientWidth: width, clientHeight: height } = document.documentElement;
  const below = height - rect.bottom - 12, above = rect.top - 12;
  const down = below >= 160 || below >= above;
  Object.assign(event.currentTarget.style, { right: `${Math.max(8, width - rect.right)}px`,
    top: down ? `${rect.bottom + 4}px` : "", bottom: down ? "" : `${height - rect.top + 4}px`,
    maxHeight: `${Math.max(0, down ? below : above)}px` });
});
$("question-more-menu").addEventListener("toggle", (event) => {
  if (event.newState === "open") event.currentTarget.querySelector("button:not([hidden]), input:checked")?.focus();
});
// The shown interpretation as structured data for an LLM (schema/native-formats.md).
$("question-copy-llm").addEventListener("click", async () => {
  const shown = questionDetail;
  if (!shown?.detail?.parts?.length) return;
  const control = $("question-copy-llm");
  const envelope = serialiseQuestion({ ...shown,
    papers: shown.question.entries.map(({ paper, title }) => paperLabel(paper, title)) });
  try {
    await navigator.clipboard.writeText(JSON.stringify(envelope, null, 2));
    control.textContent = "Copied";
    tick(control);
  } catch (error) {
    control.textContent = "Copy failed";
    control.title = error.message;
  }
  setTimeout(() => { control.textContent = "Copy for LLM"; }, 1500);
});
// Re-extract this paper: queued as the next document in the shared
// one-at-a-time slot (between import documents, never interrupting one),
// through maintenance's guarded activation, so its holds for review and the
// pinned visible revision apply. Activity shows its progress and result.
$("question-reextract").addEventListener("click", () => {
  const control = $("question-reextract");
  const source = documents.find(doc => doc.kind === "question_paper" && doc.sha256 === questionDetail?.question.original);
  if (!source) return;
  let label = "Queued: see Activity", message = "";
  if (currentRun(source)) {
    label = "Already up to date";
    message = "This paper was last extracted by the current version of Peep.";
  } else if ((message = whiskers.request(source))) label = "Not queued";
  control.textContent = label;
  control.title = message || "Re-extraction is queued. Activity shows its progress.";
  if (!message) {
    $("question-more-menu").hidePopover();
    setActivity(true);
  }
  setTimeout(() => { control.textContent = "Re-extract this paper"; }, 2500);
});
// Problem reports (question_flag) for the developer: the menu and the meta
// line say when the shown question already has open reports.
const savedQuestionId = (question) => Number(/^saved:(\d+)$/.exec(question?.key ?? "")?.[1] ?? NaN);
function showFlags(flags) {
  const control = $("question-flag"), meta = $("question-meta");
  const summary = flags.map(({ created, view, note }) => `${created} · ${view}${note ? `: ${note}` : ""}`).join("\n");
  control.textContent = flags.length ? `Flagged (${flags.length}) · add another…` : "Flag a problem…";
  control.title = flags.length ? summary : "Report that this question looks wrong, for the developer to fix";
  $("question-unflag").hidden = control.hidden || !flags.length;
  meta.querySelector(".question-flagged")?.remove();
  if (!flags.length) return;
  const mark = element("span", `${meta.textContent ? " · " : ""}Flagged`, "question-flagged");
  mark.title = summary;
  meta.append(mark);
}
function ratingsChanged() {
  explorer.forget("difficulty");
  planView.ratingsChanged();
  exam.ratingsChanged();
}

// A teacher rates the whole question. Reset removes only that judgement,
// so newer examiner evidence is used even if it arrived after the rating.
$("question-difficulty").onclick = () => {
  const bank = saved, shown = questionDetail;
  if (!bank?.dbHandle || !shown || shown.question.key !== selected) return;
  const { question, detail, chosen } = shown, performance = detail.performance ?? [];
  const expected = performance.find(row => row.teacher), tiers = new Set(question.entries.map(entry => entry.tier));
  const automatic = demandsOf({ ...detail, performance: performance.filter(row => !row.teacher) },
    tiers.size === 1 ? [...tiers][0] : null);
  const levels = [...new Set(automatic.map(({ level }) => level ?? "unknown"))].join(", ") || "unknown";
  const dialog = element("dialog"), header = element("header", "", "panel-header"), body = element("div", "", "dialog-body");
  dialog.setAttribute("aria-label", "Rate difficulty");
  const cancel = button("Cancel", () => dialog.close());
  header.append(element("h2", "Rate difficulty · Question " + question.label), cancel);
  const label = element("label", "Difficulty "), select = element("select");
  select.add(new Option("Automatic · " + levels, ""));
  for (const level of LEVELS) select.add(new Option(level[0].toUpperCase() + level.slice(1), level));
  select.value = expected?.rating ?? "";
  label.append(select);
  const reason = element("label", "Reason (optional) "), note = element("textarea");
  note.maxLength = 600;
  note.value = expected && expected.quote !== "Teacher judgement" ? expected.quote : "";
  reason.append(note);
  const status = element("p", "", "muted");
  status.setAttribute("role", "status");
  const save = button("Save rating", async () => {
    if (saved !== bank) return dialog.close();
    save.disabled = cancel.disabled = select.disabled = note.disabled = true;
    status.textContent = "Saving…";
    let published;
    try {
      const { publishQuestionPerformance } = await import("./library-storage.js");
      published = await publishQuestionPerformance(bank, { teacher: {
        question: savedQuestionId(question), revision: chosen?.revision ?? question.revision, original: question.original,
        rating: select.value || null, note: note.value, expected,
      } });
    } catch (error) {
      status.textContent = "Could not save the rating. " + error.message;
      cancel.disabled = select.disabled = false;
      update();
      return;
    }
    dialog.close();
    if (saved !== bank) return;
    if (questionDetail === shown) {
      detail.performance = published.summary.performance;
      showPerformance(detail.performance);
    }
    ratingsChanged();
  });
  save.className = "primary";
  function update() {
    reason.hidden = note.disabled = !select.value;
    save.disabled = !select.value && !expected;
    save.textContent = !select.value && expected ? "Clear teacher rating" : "Save rating";
  }
  select.onchange = update;
  update();
  body.append(element("p", "Your rating applies to the whole question and its parts in this library. Automatic restores the examiner ratings and estimates.", "muted"),
    label, reason, status, save);
  dialog.append(header, body);
  dialog.oncancel = event => { if (cancel.disabled) event.preventDefault(); };
  dialog.onclose = () => dialog.remove();
  $("question-more-menu").hidePopover();
  document.body.append(dialog);
  dialog.showModal();
};

// Keep teacher judgements separate from the examiner's words and figures.
function showPerformance(performance = []) {
  const meta = $("question-meta");
  for (const mark of meta.querySelectorAll(".question-performance")) mark.remove();
  const named = path => path.split("/").filter(Boolean).map(part => `(${part})`).join("");
  const percentage = ({ percent, bound }) =>
    `${{ about: "about ", at_least: "at least ", at_most: "at most " }[bound] ?? ""}${percent}%`;
  // Each report may describe a different cohort. Never combine their option shares.
  const groups = new Map();
  for (const finding of performance) {
    if (finding.teacher) {
      const mark = element("span", `${meta.textContent ? " · " : ""}Teacher: ${finding.rating}`, "question-performance");
      mark.title = finding.quote;
      meta.append(mark);
      continue;
    }
    const key = `${finding.document}:${finding.path}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(finding);
  }
  for (const findings of groups.values()) {
    const label = named(findings[0].path);
    const rating = findings.find(each => each.measure === "rating");
    const right = findings.find(each => each.measure === "correct");
    const options = findings.filter(each => each.measure === "option").sort((a, b) => a.option.localeCompare(b.option));
    const summary = [rating?.rating, right && `${percentage(right)} right`,
      options.length && "Chose " + options.map(each => `${each.option}: ${percentage(each)}`).join(", ")].filter(Boolean);
    if (!summary.length) continue;
    const mark = element("span", `${meta.textContent ? " · " : ""}Examiners: ${label ? label + " " : ""}${summary.join(", ")}`, "question-performance");
    mark.title = [...new Set(findings.map(({ quote, by }) => `“${quote}”${by === "ai" ? " (judged by AI)" : ""}`))].join("\n");
    meta.append(mark);
  }
}
async function refreshFlags(bank, question, sequence = renderSequence) {
  const flags = await bank.questionFlags(savedQuestionId(question)).catch(() => []);
  if (sequence === renderSequence && bank === saved && selected === question.key) showFlags(flags);
}
let flagTarget;
$("question-flag").addEventListener("click", () => {
  const question = questionDetail?.question;
  if (!saved?.dbHandle || question?.key !== selected) return;
  const view = $("question-view").hidden || !nativeOn() ? "paper" : "native";
  flagTarget = { bank: saved, question, view, revision: questionDetail.chosen?.revision ?? question.revision };
  $("question-more-menu").hidePopover();
  $("flag-view").textContent = view === "paper" ? "Paper" : renderer.nativeView === "live" ? "Live (recorded as Native)" : "Native";
  $("flag-note").value = "";
  $("flag-status").textContent = "";
  $("flag-submit").disabled = false;
  $("flag-dialog").showModal();
});
$("flag-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const { bank, question, view, revision } = flagTarget ?? {};
  if (!bank) return;
  $("flag-submit").disabled = true;
  $("flag-status").textContent = "Saving…";
  try {
    const { publishQuestionFlag } = await import("./library-storage.js");
    await publishQuestionFlag(bank, { question: savedQuestionId(question), revision, view, note: $("flag-note").value.trim() });
    $("flag-dialog").close();
    await refreshFlags(bank, question);
  } catch (error) {
    $("flag-status").textContent = `Could not save the flag. ${error.message}`;
    $("flag-submit").disabled = false;
  }
});
$("flag-dialog").addEventListener("close", () => { flagTarget = undefined; $("question-more").focus(); });
$("question-unflag").addEventListener("click", async () => {
  const control = $("question-unflag"), bank = saved, question = questionDetail?.question;
  if (!bank?.dbHandle || question?.key !== selected) return;
  control.disabled = true;
  try {
    const { publishQuestionFlag } = await import("./library-storage.js");
    await publishQuestionFlag(bank, { question: savedQuestionId(question), clear: true });
    await refreshFlags(bank, question);
    $("question-more-menu").hidePopover();
  } catch (error) {
    control.textContent = "Could not clear";
    control.title = error.message;
    setTimeout(() => { control.textContent = "Clear flag"; control.title = "Mark this question's open problem reports as dealt with"; }, 2500);
  } finally { control.disabled = false; }
});
// Checks that a question looks right in Native (question_check), for a proof
// bank: offered with the Paper | Native switch and recorded against the
// revision shown. The meta line says when that revision is checked.
let checkState;
// How a revision's check reads, here and in the debugger (which names the
// unchecked state its own way).
function checkWording(checks, revision, unchecked = "Looks right in Native ✓") {
  const current = checks.find(check => check.revision === revision);
  // A check on another revision still in the library: that reading was kept
  // because this one differs from it. One whose revision is gone predates that.
  const changed = !current && checks.find(check => check.kept);
  return { current,
    text: current ? "Checked right · undo" : changed ? "Changed since checked · check again"
      : checks.length ? "Checked on an older reading · check again" : unchecked,
    title: current ? `Checked ${current.created} on this reading. Undo withdraws the check.`
      : changed ? `Checked ${changed.created} on an earlier reading, which this one differs from. Compare Native with Paper again to check this one.`
      : checks.length ? `Checked ${checks[0].created} on an older reading. Compare Native with Paper again to check this one.`
      : "Record that this question's graphs, tables and figures look right in Native beside Paper" };
}
// Maths to check: formulas of the shown reading that Peep's second reading,
// from the page picture, read differently (the run diagnostic written by
// whiskers/second-opinion.js). A quiet marker in the meta line opens the list;
// a check that the question reads right (question_check) clears it. Where Peep
// had left a formula in pieces the question shows the second reading
// (layOver, second-reading.js), unless the person chose the pieces there.
function mathsToCheck(revision) {
  const { question, detail } = questionDetail ?? {};
  return question?.key === selected ? mathsFlags(detail?.run, savedQuestionId(question), revision) : [];
}
// The second readings laid over a question's reading, and the LaTeX of each by
// flag: able could be shown, laid are. A reading that does not typeset is neither.
async function layOver(detail, question, revision, hints) {
  const flags = [];
  for (const flag of mathsFlags(detail.run, savedQuestionId(question), revision))
    if (flag.pieces && await mathML(secondLatex(flag)).then(() => true, () => false)) flags.push(flag);
  if (!flags.length) return detail;
  // What a person corrected or noted on a block stands on Peep's own text.
  const held = new Set((hints ?? []).map(hint => hint.block));
  const able = laySecondReadings(detail.parts, flags, held).laid;
  const { parts, laid } = laySecondReadings(detail.parts, flags.filter(flag => able.has(flag) && flag.choice !== "pieces"), held);
  // Flags are read again from the run each time: known by what they cover.
  const known = readings => new Map([...readings].map(([flag, latex]) => [JSON.stringify(flag.pieces), latex]));
  return { ...detail, parts, second: { able: known(able), laid: known(laid) } };
}
function showMathsFlags(revision, checked) {
  const meta = $("question-meta");
  meta.querySelector(".question-maths")?.remove();
  markSecondReadings($("question-content"), checked);
  const flags = checked ? [] : mathsToCheck(revision);
  if (!flags.length) return;
  const mark = element("span", meta.textContent ? " · " : "", "question-maths");
  const open = button(`Maths to check (${flags.length})`, () => openMathsFlags(flags, revision));
  open.title = "A second reading of this question’s maths, from the picture of the page, differs. Open to compare.";
  mark.append(open);
  meta.append(mark);
}
function openMathsFlags(flags, revision) {
  const bank = saved, question = questionDetail?.question, list = $("maths-list");
  const source = documents.find(doc => doc.kind === "question_paper" && doc.sha256 === question?.original);
  const cell = (caption, content) => {
    const figure = element("figure");
    figure.append(element("figcaption", caption, "muted"), content);
    return figure;
  };
  const formula = (latex, display = true, symbols = null) => {
    try { return mathElement(latex, { display, symbols }); }
    catch { return element("code", latex); }
  };
  // Where each flagged block stands: its part's full name (c/i, not i) and the block.
  const places = new Map();
  const place = (parts) => parts.forEach((part) => {
    const path = part.path ? partPathName(part.path) : "", name = path && !path.startsWith("Part ") ? `Part ${path}` : path;
    for (const block of part.blocks) for (const id of [block.id, ...block.covers ?? []]) places.set(id, { name, block });
    for (const choice of part.choices) for (const block of choice.blocks) for (const id of [block.id, ...block.covers ?? []])
      places.set(id, { name: `${name ? `${name} · ` : ""}choice ${choice.label}`, block });
    place(part.parts);
  });
  place(questionDetail?.detail?.parts ?? []);
  // Maths left as text holds the block's own formulas as LaTeX between spaces:
  // those are typeset, and the rest stands as Peep has it.
  // Newer checks store that text in runs, and need no such search.
  const plainText = ({ whiskers, block, runs }) => {
    if (runs) {
      const shown = element("span");
      shown.append(...runs.map(({ latex, text, symbols }) => latex == null ? textWithSymbols(text, symbols) : formula(latex, false, symbols)));
      return shown;
    }
    const known = [...new Set((places.get(block)?.block.runs ?? []).flatMap((run) => run.latex ?? []))].sort((a, b) => b.length - a.length)
      .map((latex) => latex.replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&"));
    const shown = element("span");
    shown.append(...(known.length ? whiskers.split(new RegExp(`(?<=^|\\s)(${known.join("|")})(?=\\s|$)`)) : [whiskers])
      .map((piece, index) => index % 2 ? mathElement(piece) : piece));
    return shown;
  };
  // Which of the two a formula left in pieces shows in the question.
  const readingChoice = (flag) => {
    if (!flag.pieces) return null;
    const { able, laid } = questionDetail?.detail?.second ?? {}, cover = JSON.stringify(flag.pieces);
    const line = element("div", "", "maths-choice"), shown = laid?.has(cover);
    line.append(element("span", shown ? "The question now shows the second reading." : able?.has(cover) ? "The question now shows Peep’s pieces."
      : "The question shows Peep’s pieces: the second reading does not match them closely enough to stand in for them."));
    if (!able?.has(cover) || !bank?.dbHandle) return line;
    const tabs = element("div", "", "tabs");
    tabs.setAttribute("role", "group");
    tabs.setAttribute("aria-label", "Show in the question");
    tabs.append(...[["second", "Second reading"], ["pieces", "Peep’s pieces"]].map(([choice, name]) => {
      const control = button(name, () => void choose(flag, choice, control));
      control.setAttribute("aria-pressed", String(shown === (choice === "second")));
      return control;
    }));
    line.append(tabs);
    return line;
  };
  async function choose(flag, choice, control) {
    if (control.getAttribute("aria-pressed") === "true") return;
    const at = [...list.children].indexOf(control.closest("article"));
    for (const each of list.querySelectorAll(".maths-choice button")) each.disabled = true;
    $("maths-status").textContent = "Saving…";
    try {
      const { publishReadingChoice } = await import("./library-storage.js");
      await publishReadingChoice(bank, { question: savedQuestionId(question), revision, flag: { page: flag.page, box: flag.box }, choice });
      if (bank !== saved || questionDetail?.question.key !== question.key) return;
      await preview(question);
      if (bank !== saved || questionDetail?.question.key !== question.key || !$("maths-dialog").open) return;
      openMathsFlags(mathsToCheck(revision), revision);
      list.children[at]?.querySelector('.maths-choice [aria-pressed="true"]')?.focus();
    } catch (error) {
      $("maths-status").textContent = "Could not save the choice. " + error.message;
      for (const each of list.querySelectorAll(".maths-choice button")) each.disabled = false;
    }
  }
  list.replaceChildren(...flags.map(flag => {
    const row = element("article");
    const printed = element("span", source?.path ? "Loading…" : "The original isn’t included in this library.", "muted");
    const part = places.has(flag.block) ? places.get(flag.block).name : flag.part ? `Part ${flag.part}` : "";
    row.append(element("p", `${part ? `${part} · page` : "Page"} ${flag.page} · ${flag.kind === "lead" ? "a formula left in pieces" : flag.kind === "text" && !flag.runs?.some(({ latex }) => latex != null) ? "maths left as plain text"
      : flag.status === "minor" ? "the readings differ slightly" : "the readings differ"}`, "muted"),
    cell("Printed", printed),
    cell(flag.kind === "lead" ? "Peep’s reading (the pieces)" : "Peep’s reading", flag.runs || flag.kind === "text" ? plainText(flag) : flag.kind === "span" ? formula(flag.whiskers) : element("span", flag.whiskers)),
    // As the question shows it, or would.
    cell("Second reading (may be wrong)", formula(questionDetail?.detail?.second?.able.get(JSON.stringify(flag.pieces)) ?? secondLatex(flag))));
    const choice = readingChoice(flag);
    if (choice) row.append(choice);
    // The stored box ends at the ink: a little paper round it keeps the picture's frame off the formula.
    if (source?.path) import("./page-picture.js")
      .then(({ regionPicture }) => regionPicture(source.sha256, () => bank.files.repositoryFile(source.path), flag.page - 1,
        flag.box.map((edge, index) => index < 2 ? edge - 2 : edge + 2)))
      .then(picture => {
        picture.setAttribute("role", "img");
        picture.setAttribute("aria-label", "The formula as printed");
        printed.replaceWith(picture);
      }).catch(error => { printed.textContent = error.message; });
    return row;
  }));
  $("maths-status").textContent = "";
  $("maths-checked").hidden = !(bank?.dbHandle && Number.isInteger(savedQuestionId(question)));
  $("maths-checked").onclick = async () => {
    const control = $("maths-checked");
    control.disabled = true;
    try {
      const { publishQuestionCheck } = await import("./library-storage.js");
      await publishQuestionCheck(bank, { question: savedQuestionId(question), revision, withdraw: false });
      await refreshChecks(bank, question, revision);
      $("maths-dialog").close();
      // The marker that opened the list is gone: focus stays in the question.
      $("question-title").querySelector("button")?.focus();
    } catch (error) { $("maths-status").textContent = "Could not save the check. " + error.message; }
    finally { control.disabled = false; }
  };
  if (!$("maths-dialog").open) $("maths-dialog").showModal();
}
function showChecks(checks, revision) {
  const control = $("question-check"), meta = $("question-meta");
  const { current, text, title } = checkWording(checks, revision);
  checkState = { revision, current: Boolean(current) };
  control.textContent = text;
  control.title = title;
  showMathsFlags(revision, Boolean(current));
  meta.querySelector(".question-checked")?.remove();
  if (!current) return;
  const mark = element("span", `${meta.textContent ? " · " : ""}Checked`, "question-checked");
  mark.title = `Looks right in Native: checked ${current.created}`;
  meta.append(mark);
}
// The question's syllabus tags under it, with a person's Accept and Reject
// (question-tag-review.js). A verdict changes search and the By syllabus tree.
async function refreshTags(bank, question, sequence = renderSequence) {
  const id = savedQuestionId(question), [board, code] = question.entries[0]?.paper ?? [];
  const { tags, outside, taggable } = await bank.questionTags(id, board, code).catch(() => ({ tags: [], outside: [], taggable: false }));
  if (sequence !== renderSequence || bank !== saved || selected !== question.key) return;
  const { showQuestionTags, openTagPicker } = await import("./question-tag-review.js");
  const save = async (review) => {
    const { publishTagReview } = await import("./library-storage.js");
    await publishTagReview(bank, { question: id, ...review });
    await refreshTags(bank, question);
    void readTagWords();
  };
  showQuestionTags($("question-tags"), tags, { outside, partName: partPathName, review: !bank.dbHandle ? null : (verdicts) => save({ verdicts }),
    add: !taggable ? null : async () => {
      // The parts as read now, and any a tag already names.
      const paths = new Set([""]);
      (function walk(list) { for (const part of list ?? []) { if (part.path) paths.add(part.path); walk(part.parts); } })(questionDetail?.detail?.parts);
      for (const tag of tags) paths.add(tag.part);
      openTagPicker({ parts: [...paths], choices: await bank.pointChoices(board, code), partName: partPathName, save: (tag) => save({ add: [tag] }) });
    } });
}
async function refreshChecks(bank, question, revision, sequence = renderSequence) {
  const checks = await bank.questionChecks(savedQuestionId(question)).catch(() => []);
  if (sequence === renderSequence && bank === saved && selected === question.key) showChecks(checks, revision);
}
// By syllabus: accept together every confident proposal on the ticked points
// and below them. Proposals under 0.6 stay for a person to read one by one.
$("accept-ticked").addEventListener("click", async () => {
  const control = $("accept-ticked"), bank = saved, points = explorer.ticks(), label = control.textContent;
  if (!points.length || control.disabled) return;
  const say = (text) => { control.textContent = text; setTimeout(() => { control.textContent = label; control.disabled = false; }, 4000); };
  control.disabled = true;
  if (!bank?.dbHandle) return say("This library is read only.");
  try {
    const { tags, questions } = await bank.proposedBelow(points, 0.6);
    const total = tags.reduce((sum, [, count]) => sum + count, 0), names = { ai: "by AI", rule: "by rule", import: "imported", crosswalk: "from a linked syllabus", manual: "by a person" };
    if (!total) return say("Nothing to accept here.");
    if (!window.confirm(`Accept ${total.toLocaleString()} proposed tag${total === 1 ? "" : "s"} on ${questions.toLocaleString()} question${questions === 1 ? "" : "s"}?\n\n`
      + `${tags.map(([origin, count]) => `${count.toLocaleString()} ${names[origin] ?? origin}`).join(", ")}, on the ticked points and the points below them. `
      + "Proposals below 60% stay to review. Each can still be rejected under its question.")) { control.disabled = false; return; }
    control.textContent = "Saving…";
    const { publishTagReview } = await import("./library-storage.js");
    await publishTagReview(bank, { accept: { points, least: 0.6 } });
    void readTagWords();
    if (questionDetail && questionDetail.question?.key === selected && bank === saved) void refreshTags(bank, questionDetail.question);
    say(`Accepted ${total.toLocaleString()}.`);
  } catch (error) { say("Could not save. " + error.message); }
});
$("question-check").addEventListener("click", async () => {
  const control = $("question-check"), bank = saved, question = questionDetail?.question;
  const revision = questionDetail?.chosen?.revision ?? question?.revision;
  if (!bank?.dbHandle || question?.key !== selected || checkState?.revision !== revision) return;
  const withdraw = checkState.current;
  control.disabled = true;
  control.textContent = "Saving…";
  try {
    const { publishQuestionCheck } = await import("./library-storage.js");
    await publishQuestionCheck(bank, { question: savedQuestionId(question), revision, withdraw });
    await refreshChecks(bank, question, revision);
    $("question-more-menu").hidePopover();
  } catch (error) {
    control.textContent = `${withdraw ? "Could not undo the check" : "Could not save the check"}. ${error.message}`;
    setTimeout(() => void refreshChecks(bank, question, revision), 4000);
  } finally { control.disabled = false; }
});
// The question as shown, as portable HTML: blob-backed figures become data
// URLs so the paste does not depend on this tab; MathML keeps its TeX.
// A paste has no Peep stylesheet: carry each element's rendered layout and
// typography as inline style, then drop classes and internal data. Inherited
// properties are written only where they change from the parent.
const COPY_INHERITED = ["font-family", "font-size", "font-weight", "font-style", "line-height", "color",
  "text-align", "white-space", "font-variant-numeric"];
const COPY_LAYOUT = {
  display: ["inline", "block"], "grid-template-columns": ["none"], "column-gap": ["normal", "0px"], "row-gap": ["normal", "0px"],
  "align-items": ["normal"], "justify-content": ["normal"], "vertical-align": ["baseline"],
  "margin-top": ["0px"], "margin-bottom": ["0px"], "margin-left": ["0px"], "margin-right": ["0px"],
  "padding-top": ["0px"], "padding-bottom": ["0px"], "padding-left": ["0px"], "padding-right": ["0px"],
  "border-top": [], "border-bottom": [], "border-left": [], "border-right": [],
  "max-width": ["none"], width: [], height: [], transform: ["none"], "transform-origin": [], "text-decoration-line": ["none"],
};
function inlineComputedStyles(source, copy) {
  const sources = [source, ...source.querySelectorAll("*")], copies = [copy, ...copy.querySelectorAll("*")];
  const styles = sources.map(node => getComputedStyle(node));
  const index = new Map(sources.map((node, i) => [node, i]));
  sources.forEach((node, i) => {
    const style = styles[i], parent = styles[index.get(node.parentElement)] ?? null, target = copies[i];
    // Typeset SVG is positioned by its own attributes; only its root needs layout.
    if (node.namespaceURI === "http://www.w3.org/2000/svg" && node.localName !== "svg") return;
    const declarations = [];
    for (const name of COPY_INHERITED) {
      const value = style.getPropertyValue(name);
      if (!parent || parent.getPropertyValue(name) !== value) declarations.push(`${name}:${value}`);
    }
    for (const [name, defaults] of Object.entries(COPY_LAYOUT)) {
      const value = style.getPropertyValue(name);
      if (name.startsWith("border-") && /^0px|none/.test(value)) continue;
      if ((name === "width" || name === "height") && !["svg", "img", "image", "foreignObject"].includes(node.localName)) continue;
      if ((name === "transform-origin") && style.transform === "none") continue;
      if (!defaults.includes(value)) declarations.push(`${name}:${value}`);
    }
    if (declarations.length) target.setAttribute("style", declarations.join(";"));
    target.removeAttribute("class");
    for (const key of Object.keys(target.dataset ?? {})) if (key !== "latex") delete target.dataset[key];
  });
}
$("question-copy-html").addEventListener("click", async () => {
  const control = $("question-copy-html");
  const source = $("question-content");
  if (!questionDetail?.detail?.parts?.length) return;
  try {
    const copy = source.cloneNode(true);
    const overlays = [...copy.querySelectorAll(".math-source, .second-reading-note")];
    // Copies carry no note that a second reading is unchecked, as print and files do not.
    copy.querySelectorAll(".second-reading").forEach(mark => mark.removeAttribute("title"));
    inlineComputedStyles(source, copy);
    // The transparent LaTeX over each formula serves selection only.
    overlays.forEach(overlay => overlay.remove());
    const asData = async url => {
      const blob = await (await fetch(url)).blob();
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
    };
    for (const img of copy.querySelectorAll("img[src^='blob:']")) img.src = await asData(img.src);
    for (const image of copy.querySelectorAll("image[href^='blob:']")) image.setAttribute("href", await asData(image.getAttribute("href")));
    copy.querySelectorAll("figcaption").forEach(caption => { if (/^Loading figure/.test(caption.textContent)) caption.remove(); });
    // Formulas paste as their self-contained SVG. MathJax's hidden MathML copy
    // is hidden only by its stylesheet, which a paste does not carry.
    copy.querySelectorAll("mjx-assistive-mml").forEach(mathml => mathml.remove());
    copy.querySelectorAll(".native-type-tag").forEach(tag => tag.remove());
    const wrapper = element("article");
    // The printed section heading and its response key belong to the question, so they travel with it.
    const section = $("question-section");
    const sectionCopy = [];
    if (!section.hidden) {
      const details = section.cloneNode(true);
      details.open = true;
      sectionCopy.push(details);
    }
    // Where the question comes from, so a pasted copy can be traced to its paper and reading.
    const { question, detail, chosen } = questionDetail;
    const original = documents.find(source => source.sha256 === question.original);
    const provenance = [
      question.entries[0]?.title,
      original && `Source: ${original.name}${detail.page ? `, page ${detail.page}` : ""}`,
      `Question ID: ${question.key.replace(/^saved:/, "")}`,
      question.revision != null && `Revision: ${chosen?.revision ?? question.revision}${chosen?.kind ? ` (${chosen.kind})` : ""}`,
      question.reviewState && `Review: ${question.reviewState}`,
    ].filter(Boolean).map(line => element("p", line));
    wrapper.append(element("h2", $("question-title").textContent), element("p", $("question-paper").textContent), ...provenance, ...sectionCopy, ...copy.childNodes);
    const html = wrapper.outerHTML;
    // Copy HTML copies the markup itself, never a rendered rich-text copy or an
    // innerText fallback: every paste target receives the HTML source.
    await navigator.clipboard.writeText(html);
    control.textContent = "Copied";
    tick(control);
  } catch (error) {
    control.textContent = "Copy failed";
    control.title = error.message;
  }
  setTimeout(() => { control.textContent = "Copy HTML"; }, 1500);
});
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
  $("question-content").querySelectorAll(".math").forEach(formula => setMathFont(formula, previewFontSelection, observedQuestionFont ?? (formula.closest(".figure-label") ? "sans-serif" : null)));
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
let scopeWork;
function clearPreview() {
  clearInspection?.();
  scopeWork?.abort();
  $("scope-preview").replaceChildren();
  selected = undefined;
  renderer.showExamParts = renderer.requestedItem = null;
  exam.select(null);
  renderSequence++;
  endPreviewWork();
  for (const url of imageURLs) URL.revokeObjectURL(url);
  imageURLs = [];
  questionDetail = undefined;
  renderer.focusedPart = "";
  $("question-paper").textContent = "";
  $("question-section").hidden = true;
  $("question-versions").hidden = true;
  $("question-copy-llm").hidden = $("question-copy-html").hidden = true;
  $("question-parts").replaceChildren();
  $("question-content").replaceChildren();
  renderer.clearRedraws();
  suko.reset();
  renderMaterials();
}

// The Preview box and the study aids that depend on the question wait while it
// is read: placeholders after a short delay, never a percentage (the reads
// report none). A newer preview or clearPreview ends the older one's work.
let previewWork = [];
function endPreviewWork() {
  for (const work of previewWork) work.done();
  previewWork = [];
}

async function preview(question) {
  // Start the new placeholders before ending the old ones, so a placeholder
  // already shown carries over and older content never shows through.
  const earlier = previewWork;
  const work = previewWork = [busy($("question-preview-box"), { label: `Loading question ${question.label}…`,
    skeleton: { into: $("question-content"), kind: "preview" } }),
  ...["mark_scheme", "source"].filter((kind) => dock.isVisible(kind)).map((kind) => busy(materialBox(kind), { label: "Loading study aids…",
    announce: false, skeleton: { into: materialBox(kind).querySelector(".material-content"), kind: "text" } }))];
  for (const item of earlier) item.done();
  try {
    await renderPreview(question);
  } finally {
    for (const item of work) item.done();
  }
}

// The other versions of the shown question's paper: its translations, and an IB
// paper's regions, time zones, options or booklets. A list appears only for a choice.
function renderPaperVersions(question) {
  const picker = (id, options, change) => {
    const select = $(id);
    select.hidden = options.length < 2;
    select.replaceChildren(...options.map(({ name, current }, index) => new Option(name, index, current, current)));
    select.onchange = () => change(options[Number(select.value)]);
  };
  const indexed = !saved?.window;
  picker("question-language", indexed ? translationsOf(question).map((other) => ({ other, name: languageName(languageOf(other)), current: other.key === question.key })) : [],
    ({ other }) => {
      chooseLanguage(languageOf(other));
      // Preview it first: the list then keeps the selection while it changes language.
      explorer.inspect(other);
      listed = listVersions(questions);
      explorer.load(listed);
    });
  picker("question-variant", indexed ? variantsOf(question, listed).map(({ paper, question: other }) => ({ paper, other, name: variantName(paper),
    current: paper[5] === placementsOf(question)[0].paper[5] })) : [],
    ({ paper, other }) => {
      chooseVariant(paper);
      explorer.openVersion(other);
      explorer.load(listed);
    });
}

let clearInspection;
async function renderPreview(question) {
  clearInspection?.();
  scopeWork?.abort();
  $("scope-preview").replaceChildren();
  renderer.showExamParts = null;
  if (renderer.requestedItem?.question.key !== question.key) renderer.requestedItem = null;
  exam.select(question.key);
  // Keep the visible revision pinned until another question is selected.
  if (questionDetail?.question.key === question.key) question = questionDetail.question;
  if (selected !== question.key) renderer.focusedPart = "";
  if (selected !== question.key) $("question-preview").scrollTop = 0;
  selected = question.key;
  $("question-title").textContent = `Question ${question.label}`;
  $("question-paper").textContent = question.entries.map(({ paper, title }) => paperLabel(paper, title)).join(" / ") || question.name;
  renderPaperVersions(question);
  $("question-preview").querySelector(".question-tasks")?.remove();
  $("question-meta").textContent = [
    question.entries[0]?.title, question.reviewState === "draft" ? "Draft" : question.reviewState === "approved" ? "Approved" : "",
    question.runState === "needs_review" ? "Extraction needs review" : "",
  ].filter(Boolean).join(" · ");
  // The printed section and its instruction stay in view while reading the question.
  $("question-section").hidden = !question.section;
  $("question-section-title").textContent = question.section?.title ?? "";
  sectionInstruction($("question-section-instruction"), question.section?.instruction ?? "");
  $("question-section-instruction").hidden = !question.section?.instruction;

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
  renderer.clearRedraws();
  $("question-parts").replaceChildren();
  $("question-versions").hidden = true;
  $("question-view").hidden = true;
  $("question-copy-llm").hidden = $("question-copy-html").hidden = true;
  $("question-reextract").hidden = true;
  // In developer mode the debugger holds the flag controls; the Flagged mark stays.
  const flaggable = saved?.dbHandle && Number.isInteger(savedQuestionId(question));
  $("question-flag").hidden = developerMode || !flaggable;
  showFlags([]);
  if (flaggable) void refreshFlags(saved, question, sequence);
  $("question-check").hidden = true;
  $("question-difficulty").hidden = true;
  showChecks([], null);
  $("question-tags").hidden = true;
  if (saved?.questionTags && Number.isInteger(savedQuestionId(question))) void refreshTags(saved, question, sequence);
  try {
    const bank = saved;
    if (bank.window) {
      const related = await bank.relatedSources(question);
      if (sequence !== renderSequence || bank !== saved) return;
      if (bank.window) documents = related.sort((a, b) => a.name.localeCompare(b.name));
    }
    const original = documents.find(doc => doc.kind === "question_paper" && doc.sha256 === question.original);
    $("question-reextract").hidden = !(bank.dbHandle && original);
    whiskers.observe(question, original);
    const versions = question.revision == null ? [] : await bank.interpretations(question.revision).catch(() => []);
    if (sequence !== renderSequence || bank !== saved) return;
    const chosen = versions.find(version => version.kind === shownVersion.get(question.key)) ?? versions[0];
    renderVersions(question, versions, chosen);
    const { detail, hints } = await readReading(bank, question, chosen, versions);
    const placed = new Map();
    for (const hint of hints ?? []) if (hint.block != null) placed.set(hint.block, [...placed.get(hint.block) ?? [], hint]);
    if (sequence !== renderSequence || bank !== saved) return;
    renderer.humanNotes = placed;
    if (hints) content.append(humanSummary(chosen, hints));
    // A translation without linked answers shows those of the English question.
    const english = detail.answers?.length || !languageOf(question) ? null : translationsOf(question).find((other) => !languageOf(other));
    const borrowed = english?.revision == null ? null : (await bank.readQuestion(english.revision).catch(() => null))?.answers;
    if (sequence !== renderSequence || bank !== saved) return;
    questionDetail = { question, detail, chosen, versions, hints, borrowed };
    renderViewSwitch(detail);
    showPerformance(detail.performance);
    const tasks = tasksOf(detail);
    if (tasks.length) {
      const info = element("details", "", "question-tasks");
      info.append(element("summary", "Task types · " + [...new Set(tasks.map(task => taskLabel({ type: task.type })))].join(", ")));
      for (const task of tasks) info.append(element("p", taskLabel(task) + " — “" + task.evidence + "”"));
      content.before(info);
    }
    const shown = chosen?.revision ?? question.revision;
    $("question-difficulty").hidden = !(bank.dbHandle && !sharedViewer && question.original &&
      Number.isInteger(savedQuestionId(question)) && Number.isInteger(shown));
    $("question-check").hidden = !(bank.dbHandle && Number.isInteger(savedQuestionId(question)) &&
      Number.isInteger(shown) && !$("question-view").hidden);
    if (!$("question-check").hidden || mathsToCheck(shown).length) void refreshChecks(bank, question, shown, sequence);
    $("question-copy-llm").hidden = $("question-copy-html").hidden = !detail.parts.length;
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
      renderPartControls(detail.parts);
      clearInspection = inspectReading($("question-inspection"), { question, detail, content, bank, original });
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
  renderMaterials();
}

// Peep's reading also honours a person's verdicts on native readings (and
// nothing else of theirs) when the corrections were made against the revision
// shown; ones made on an older extraction wait for a fresh judgement. An LLM's
// reading is never marked. The question and exam views use the same rule.
async function readReading(bank, question, chosen, versions) {
  const { detail, hints } = await readDetail(bank, question, chosen, versions);
  return { detail: await layOver(detail, question, chosen?.revision ?? question.revision, hints), hints };
}
async function readDetail(bank, question, chosen, versions) {
  const detail = spatialQuestion(await bank.readQuestion(chosen?.revision ?? question.revision));
  if (chosen?.kind === "peep") {
    const human = versions.find(version => version.kind === "human" && version.revision === chosen.revision);
    // Peep's reading still opens when the corrections cannot be read.
    const rows = human && await bank.correction(human.ids).catch(() => null);
    if (rows) applyNativeVerdicts(detail, mergeCorrections(rows));
  }
  if (chosen?.kind !== "human") return { detail, hints: null };
  return applyHumanHints(detail, mergeCorrections(await bank.correction(chosen.ids)));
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

// Study aids render only into a shown box, and again when one is shown.
// Examiner reports and grade thresholds have their own workspaces, not a box here.
const materialKinds = ["mark_scheme", "source", "suko"];
const materialBox = (kind) => document.querySelector(`[data-material-box="${kind}"]`);

function renderMaterials() {
  for (const kind of materialKinds) if (dock.isVisible(kind)) renderMaterial(kind);
}

// A recording plays from its repository original without being read whole: Web
// through a File-backed object URL (released when the panel is drawn again),
// Hosted through ranged requests. "Open resource" still saves the original.
const playerURLs = new Map();
function recordingPlayer(kind, source) {
  const wrap = element("div", "", "material-player");
  const audio = document.createElement("audio");
  const note = element("p", "", "muted");
  if (!audio.canPlayType(source.media_type)) {
    wrap.append(element("p", "This browser cannot play this recording. Use Open resource to save the original.", "muted"));
    return wrap;
  }
  audio.controls = true;
  audio.preload = "metadata";
  audio.onerror = () => { note.textContent = "The recording could not be played. Use Open resource to save the original."; };
  wrap.append(audio, note);
  const bank = saved;
  void (async () => {
    if (serverFiles) return serverMediaURL(bank.handle, source.path);
    const file = await bank?.files.repositoryFile(source.path);
    if (!file || file.size !== source.size) return null;
    const url = URL.createObjectURL(file);
    playerURLs.get(kind)?.push(url) ?? playerURLs.set(kind, [url]);
    return url;
  })().then((url) => {
    if (url) audio.src = url;
    else note.textContent = "The original isn’t included in this library, or has changed. If you have it, use Find missing originals in the catalogue.";
  }, (error) => { note.textContent = `Could not open the recording: ${error.message}`; });
  return wrap;
}

function renderMaterial(kind) {
  const panel = materialBox(kind).querySelector(".material-content");
  panel.replaceChildren();
  for (const url of playerURLs.get(kind) ?? []) URL.revokeObjectURL(url);
  playerURLs.delete(kind);
  if (!questionDetail) {
    panel.append(element("p", "Select a question to see its study aids.", "muted"));
    return;
  }
  const { question, detail } = questionDetail;
  if (kind === "suko") {
    panel.append(suko.render(questionDetail));
    return;
  }
  const paperIds = question.entries.map(({ paper }) => paperKey(paper));
  const associated = (source) => source.papers.some((key) => paperIds.includes(key));
  const showSources = (sources, page = null, includeState = false, debugQuestion = null) => {
    for (const source of sources) {
      const item = element("div", "", "material-source");
      item.append(element("p", source.name));
      if (includeState) item.append(element("p", sourceState(source), "muted"));
      if (source.media_type?.startsWith("audio/")) item.append(recordingPlayer(kind, source));
      const tools = element("div", "", "source-name-row");
      tools.append(sourceControl(source, page, debugQuestion));
      const extraction = extractionControl(source) ?? schemeExtractionControl(source);
      if (extraction) tools.append(extraction);
      item.append(tools);
      panel.append(item);
    }
  };
  if (kind === "source") {
    const original = documents.find((source) => source.sha256 === question.original);
    const sources = original ? [original] : documents.filter((source) => source.kind === "question_paper" && associated(source));
    if (sources.length) showSources(sources, original ? detail.page : null, false, original ? question : null);
    else panel.append(element("p", "No original is linked to this question.", "muted"));
    // Source material (IB case studies, pre-released statements) serves every
    // time zone of its paper: its identity has no variant. An insert, a booklet,
    // Cambridge pre-release material or an erratum serves the paper its cover prints.
    const anyZone = question.entries.map(({ paper }) => paperKey([...paper.slice(0, 5), ""]));
    const exact = question.entries.map(({ paper }) => paperKey(paper));
    showSources(documents.filter((source) => (source.kind === "pre_release_material" && source.papers.some((key) => anyZone.includes(key))) ||
      (["resource", "pre_release_material", "erratum"].includes(source.kind) && source.papers.some((key) => exact.includes(key)))));
    if (detail.run) {
      const { profile_key, importer_version, components_json, diagnostics_json } = detail.run;
      const recordReport = {
        profile: profile_key, importer: detail.run.importer_name, importer_version, components: JSON.parse(components_json ?? "{}"),
        diagnostics: JSON.parse(diagnostics_json),
      };
      const record = extractionRecordDetails("Extraction record", recordReport, currentComponentVersions);
      if (!currentComponentVersions) {
        void ensureComponentVersions().then(() => {
          if (questionDetail?.detail === detail && dock.isVisible("source")) renderMaterial("source");
        }).catch(() => {});
      }
      panel.append(record);
    }
    return;
  }
  let schemes = documents.filter((source) => source.kind === "mark_scheme" && associated(source));
  const originals = languageOf(question) ? placementsOf(question).map(({ paper }) => paperKey(paper.slice(0, 6))) : [];
  const borrowed = questionDetail.borrowed ?? [];
  if (originals.length && (borrowed.length || !schemes.length)) {
    const english = documents.filter((source) => source.kind === "mark_scheme" && source.papers.some((key) => originals.includes(key)));
    if (borrowed.length || english.length) {
      panel.append(element("p", `This is the English mark scheme. The library has no ${languageName(question.entries[0].paper[6])} ${schemes.length ? "answers linked to this question" : "mark scheme for this paper"}.`, "borrowed-scheme"));
      schemes = [...schemes, ...english];
    }
  }
  appendAnswers(detail.answers?.length ? detail : { answers: borrowed }, panel);
  if (!detail.answers?.length && !borrowed.length) {
    const message = schemes.some((source) => source.state === "failed") ? "Mark scheme extraction failed."
      : schemes.some((source) => ["succeeded", "needs_review"].includes(source.state)) ? "No extracted answer is linked to this question."
      : schemes.length ? "A source is available. Its answers have yet to be extracted for this question."
      : "No mark scheme is linked to this paper.";
    panel.append(element("p", message, "muted"));
  }
  if (!schemes.length) {
    const finder = schemeFinder(documents.filter((source) => source.kind === "question_paper" && associated(source)), paperIds);
    if (finder) panel.append(finder);
  }
  showSources(schemes, null, false, question);
}

async function publishChange(alreadyLoaded = false) {
  if (saved?.id) changes?.postMessage(saved.id);
  // The headless importer reads the refreshed bank directly. Rebuilding the
  // search snippets, explorer and exam views is only useful for a viewer.
  if (alreadyLoaded && globalThis.PEEP_WORKER) return;
  if (alreadyLoaded) rebuildBank();
  else await refreshLibrary();
}

const intake = installImport({ existing, openActivity: setActivity, showPaper, showSources,
  bank: () => saved, refresh: () => publishChange(true), blocked: () => !$("bank-start").hidden,
  async reload() {
    const refreshed = await refreshLibrary();
    if (refreshed && !$("sources").hidden && !$("catalogue-coverage").hidden) renderSources(true);
    return refreshed;
  },
  maintenanceActive: () => whiskers.isBusy(), maintenanceReopen: () => whiskers.reopenReason(), readingSaved: () => syllabusView.reload() });
const sourceDiscovery = createSourceDiscovery({ getBank: () => saved, staged: () => intake.watch() });
$("developer-mode").checked = developerMode;
$("developer-routing").hidden = !developerMode;
$("review-link").hidden = !developerMode;
$("developer-mode").onchange = async () => {
  if (intake.isBusy()) {
    $("developer-mode").checked = developerMode;
    notify("Finish the current import before changing developer mode."); return;
  }
  // The reload would drop an open Debugger session's corrections: save them first.
  $("developer-mode").disabled = true;
  await endDebugger();
  const url = new URL(location.href);
  if ($("developer-mode").checked) url.searchParams.set("developer", "1");
  else url.searchParams.set("developer", "0");
  location.assign(url);
};
const single = (id) => ({ type: "tabs", boxes: [id], active: id });
const dockBoxes = [
  { id: "explorer", element: $("question-explorer"), home: [[null, "left"]] },
  { id: "results", element: $("question-results"), home: [["explorer", "right"], [null, "left"]] },
  { id: "preview", element: $("question-preview-box"), home: [["results", "right"], ["explorer", "right"], [null, "right"]] },
  ...materialKinds.map((id) => ({ id, element: materialBox(id), icon: materialBox(id).querySelector("h2 .icon"),
    home: [...materialKinds.map((kind) => [kind, "center"]), ["preview", "right"], [null, "right"]] })),
];
// Built-in arrangements offered under Boxes; Browse is the default layout.
const layoutPresets = [
  { name: "Browse", title: "Explorer | Questions | Preview | study aids", layout: { type: "row",
    children: [single("explorer"), single("results"), single("preview"), { type: "tabs", boxes: materialKinds, active: "mark_scheme" }],
    sizes: [245, 305, 700, 360] } },
  { name: "Read", title: "Preview | Mark scheme", layout: { type: "row", children: [single("preview"), single("mark_scheme")], sizes: [700, 460] } },
  { name: "Review", title: "Questions | Preview | Source above Mark scheme", layout: { type: "row", children: [single("results"), single("preview"),
    { type: "column", children: [single("source"), single("mark_scheme")], sizes: [1, 1] }], sizes: [305, 700, 460] } },
];
const examLayout = { type: "row", children: [single("explorer"), single("results"), single("preview")], sizes: [230, 330, 600] };
const dock = createDock({
  root: $("question-workbench"),
  storageKey: "peep:layout",
  version: 1,
  fill: "preview",
  narrow: "(max-width: 41rem)",
  emptyText: "All boxes are closed. Open one from Boxes.",
  boxes: dockBoxes,
  layout: layoutPresets[0].layout,
  onVisibility(id, shown) { if (shown && materialKinds.includes(id)) renderMaterial(id); },
});
// Named layouts the user saved: a browser preference like peep:layout.
const LAYOUTS_KEY = "peep:layouts", LAYOUTS_VERSION = 1, LAYOUT_LIMIT = 12;
// The list as stored, which save, replace and delete rewrite: a layout naming a
// box not registered now (such as the Debugger, a dock box until it became a popup) is kept.
function storedLayouts() {
  try {
    const stored = JSON.parse(localStorage.getItem(LAYOUTS_KEY));
    if (stored?.version === LAYOUTS_VERSION && Array.isArray(stored.layouts)) {
      return stored.layouts.filter((entry) => typeof entry?.name === "string" && entry.name.trim());
    }
  } catch {}
  return [];
}
// The layouts to offer, without unregistered boxes; one left with no box is not offered.
function savedLayouts() {
  const ids = dockBoxes.map(({ id }) => id);
  return storedLayouts().flatMap(({ name, layout }) => {
    const pruned = pruneLayout(layout, ids);
    return pruned ? [{ name, layout: pruned }] : [];
  });
}
function storeLayouts(layouts) {
  try { localStorage.setItem(LAYOUTS_KEY, JSON.stringify({ version: LAYOUTS_VERSION, layouts })); return true; } catch { return false; }
}
// Arrangements match regardless of sizes and of which stacked tab is in front.
const arrangement = (node) => !node ? null
  : node.type === "tabs" ? { ...node, active: node.boxes[0] } : { ...node, children: node.children.map(arrangement) };
const sameName = (a, b) => a.toLocaleLowerCase() === b.toLocaleLowerCase();
dock.boxesMenu($("layout-menu"), () => {
  const current = dock.layout();
  const layouts = [...layoutPresets, ...savedLayouts().map((entry) => ({ ...entry, saved: true }))];
  const match = layouts.find(({ layout }) => sameShape(arrangement(layout), arrangement(current)));
  return [
    ...layouts.map((entry) => ({ label: entry.name, title: entry.title, radio: true, checked: entry === match,
      action: () => dock.apply(entry.layout),
      remove: entry.saved && { label: `Delete layout ${entry.name}`,
        action: () => storeLayouts(storedLayouts().filter(({ name }) => name !== entry.name)) } })),
    { label: "Save current layout as…", disabled: !current, action: openLayoutDialog },
  ];
});
let replacingLayout = "";
function resetLayoutDialog() {
  replacingLayout = "";
  $("layout-status").textContent = "";
  $("layout-save").textContent = "Save layout";
}
function openLayoutDialog() {
  $("layout-name").value = "";
  resetLayoutDialog();
  $("layout-dialog").showModal();
}
$("layout-name").addEventListener("input", resetLayoutDialog);
$("layout-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = $("layout-name").value.trim(), layout = dock.layout(), status = $("layout-status");
  const layouts = storedLayouts();
  const existing = layouts.findIndex((entry) => sameName(entry.name, name));
  if (!name) { status.textContent = "Enter a name for this layout."; return; }
  if (!layout) { status.textContent = "Open at least one box before saving a layout."; return; }
  if (layoutPresets.some((preset) => sameName(preset.name, name))) {
    status.textContent = `${name} is a built-in layout. Choose another name.`; return;
  }
  if (existing < 0 && layouts.length >= LAYOUT_LIMIT) {
    status.textContent = `You can keep up to ${LAYOUT_LIMIT} layouts. Delete one from Boxes before saving another.`; return;
  }
  if (existing >= 0 && !sameName(replacingLayout, name)) {
    replacingLayout = name;
    status.textContent = `A layout named ${layouts[existing].name} already exists. Select Replace layout to replace it.`;
    $("layout-save").textContent = "Replace layout";
    return;
  }
  if (existing >= 0) layouts[existing] = { name, layout };
  else layouts.push({ name, layout });
  if (!storeLayouts(layouts)) { status.textContent = "This browser could not store the layout."; return; }
  $("layout-dialog").close();
});
$("layout-dialog").addEventListener("close", () => $("layout-menu").focus());
// List filter facts read on first use (question-filters.js): one value per question.
const revisionsOf = (list) => list.map(({ revision }) => revision).filter((revision) => revision != null);
const bankWith = (method) => {
  if (!saved?.[method]) throw new Error("This library cannot be read for it.");
  return saved;
};
function previewScope(path, ordinals, list) {
  $("question-preview").scrollTop = 0;
  scopeWork = new AbortController();
  renderScopePreview($("scope-preview"), saved, path, ordinals, list, sourceControl, scopeWork.signal);
}

// ?paged=1 also searches and filters page by page: it reads every question each time.
const pagedChoice = new URLSearchParams(location.search).get("paged");
// Hosted can search a page at a time without opting out of syllabus selection.
const pagedQueries = pagedChoice === "1" || (hostedViewer && pagedChoice == null);
async function instructionFacts(list, keys) {
    const bank = bankWith("suggestionFacts"), step = bank.window ? 2000 : 200, levels = [];
    for (let at = 0; at < list.length; at += step) {
      if (saved !== bank) throw new Error("The library changed.");
      const batch = list.slice(at, at + step);
      levels.push(...keys(batch, await bank.suggestionFacts(revisionsOf(batch))));
    }
    return levels;
}
const explorer = createQuestionExplorer({ pagedQueries,
  statistics(request) {
    const bank = saved;
    return { bank, items: [...exam.items()], read: (deep, progress) => bank.statistics({ ...request, deep }, progress) };
  },
  preview, previewScope, clearPreview, fullIndex, fetchPage, pagedTree: hostedViewer ? (codes) => paperTreeOf(saved, codes) : undefined,
  pagedPoints: hostedViewer ? (open) => pointTreeOf(saved, open) : undefined, readOnly: sharedViewer,
  strange: { plan: row => planView.strange(row), types: () => planView.strangeTypes() },
  treeChanged: () => { if (!$("syllabus-view").hidden) syllabusView.questionsChanged(); }, showResults: () => dock.open("results"), facts: {
  async content(list) {
    const bits = new Map(await bankWith("contentFacts").contentFacts(revisionsOf(list)));
    return list.map(({ revision }) => bits.get(revision) ?? 0);
  },
  task: list => instructionFacts(list, taskKeys),
  difficulty: list => instructionFacts(list, difficultyKeys),
  async human(list) {
    const found = new Set(await bankWith("humanReadings").humanReadings(revisionsOf(list)));
    return list.map(({ revision }) => found.has(revision));
  },
  // The Catalogue's states for the question paper the shown revision was
  // extracted from. The planner assesses only PDF question papers.
  async version(list) {
    const bank = bankWith("assessVersions"), started = performance.now();
    const assessments = new Map((await bank.assessVersions()).map((candidate) => [candidate.document_id, candidate]));
    console.log(`Peep extraction versions assessed: ${((performance.now() - started) / 1000).toFixed(1)} s`);
    const sources = new Map(bank.documents.map((source) => [source.id, source]));
    return list.map(({ document }) => {
      const source = sources.get(document);
      if (source?.kind !== "question_paper" || source.media_type !== "application/pdf") return "none";
      const states = documentStates(source, assessments.get(source.id));
      return states.includes("unaffected") ? "unaffected" : states.includes("outdated") ? "outdated" : states.includes("provenance") ? "provenance" : "current";
    });
  },
} });
$("coverage-syllabuses-label").hidden = $("coverage-choose").hidden = hostedViewer;
$("coverage-choose").onclick = changeSyllabuses;
const assets = assetView({ bank: () => saved, sourceControl,
  recut: assetRecut({ bank: () => saved, original: findOriginal }) });
const examStore = createExamStore({ status(message) {
  $("exam-storage").textContent = message;
  const status = $("plan-authoring-status");
  if (status) status.textContent = message;
  if (message.startsWith("Not saved:")) notify(message);
} });
const exam = createExamMaker({
  ready: refs => pagedExam() ? examPart(refs) : fullIndex(), include: refs => pagedExam() ? true : includeRefs(refs),
  bank: () => saved,
  examStore,
  renderItem: renderExamItem,
  reading: id => shownVersion.get(id),
  inUse: papers => whiskers.observeExam(papers),
  selectedRevision: key => questionDetail?.question.key === key ? questionDetail.chosen?.revision : undefined,
  inspect(item) {
    const { question, reading } = item;
    dock.open("preview");
    renderer.requestedItem = item;
    const changed = shownVersion.get(question.key) !== reading;
    if (reading) shownVersion.set(question.key, reading);
    else shownVersion.delete(question.key);
    const same = selected === question.key;
    explorer.inspect(question);
    if (same && changed) void preview(question);
    else if (same && renderer.showExamParts) {
      renderer.showExamParts(item);
      renderer.requestedItem = null;
    }
  },
});
const syllabusView = createSyllabusView({ getBank: () => saved, explorer: { ...explorer, syllabuses: allSyllabuses,
  directory: directoryOf, include: ({ pair }) => {
    if (!hostedViewer || !saved?.window) return includeSyllabuses([pair]);
    explorer.openScope(allSyllabuses().find(({ pair: other }) => other && pairKey(other) === pairKey(pair)).path);
    navigate("questions");
  },
  async openScope(path) {
    if (hostedViewer && saved?.window) return explorer.openScope(path);
    const shut = allSyllabuses().find(({ questions, path: at }) => questions == null && at[0].value === path[0]?.value && at[1].value === path[1]?.value);
    if (!shut || await includeSyllabuses([shut.pair])) explorer.openScope(path);
  } }, openQuestions: () => navigate("questions") });
const planView = createPlanView({ examStore, getBank: () => saved, exam, explorer, openAssessments: () => navigate("assessments"),
  include: refs => pagedExam() ? schemeQuestions({ refs }) : includeRefs(refs),
  ready: plan => pagedExam() ? schemeQuestions({ plan }) : true,
  source: () => pagedExam() ? schemeSets.get(saved)?.tags : saved.loadedFile,
  // The page reads its questions with the tags, for these syllabuses.
  tagsOf: async syllabuses => {
    const bank = saved;
    if (!pagedExam()) return bank.topicTags(syllabuses);
    if (!await schemeQuestions()) throw new Error("The scheme's questions could not be read.");
    const { editions, points, tags, outside, objectives } = schemeSets.get(bank).tags, asked = new Set(syllabuses.map(pair => JSON.stringify(pair)));
    const own = editions.filter(([, board, code]) => asked.has(JSON.stringify([board, code]))), ids = new Set(own.map(([id]) => id));
    const kept = points.filter(([, edition]) => ids.has(edition)), known = new Set(kept.map(([id]) => id));
    return { editions: own, points: kept, tags: tags.filter(([, point]) => known.has(point)), outside, objectives };
  } });
examStore.onPaperChanged(planView.paperChanged);
window.addEventListener("hashchange", currentRoute);
currentRoute();
installLlmSettings();
installHostedUpdate();
installSyllabusDialog(() => saved, () => syllabusView.reload());
$("syllabus-add").onclick = () => $("add-syllabus").click();
installExportDialog(() => saved);
const showBackups = installBackupDialog(() => saved, notify);
installMergeDialog(() => saved, async () => {
  await publishChange();
  if (!$("sources").hidden && !$("catalogue-coverage").hidden) renderSources(true);
});
// Maintenance yields to imports, but takes one turn after every few imported documents.
const MAINTENANCE_TURN = 5;
let maintenanceTurnAt = 0;
const visibleQuestion = () => questionDetail?.question.origin === "saved" ? { bank: saved, key: questionDetail.question.key,
  revision: questionDetail.question.revision } : null;
const whiskers = installWhiskers({
  busy: manual => (!manual && intake.hasWork()), refresh: publishChange, pool: intake.maintenancePool,
  turn: { due: () => intake.hasWork() && intake.documentsFinished() - maintenanceTurnAt >= MAINTENANCE_TURN,
    take: () => { maintenanceTurnAt = intake.documentsFinished(); } },
  visible: visibleQuestion,
});
const approveHeld = keys => hostedViewer ? intake.approveHeld(keys) : whiskers.approve(keys);
installHeldUpdates(approveHeld);
// Reads the library and the paper's original; saves nothing.
installHeldCompare(approveHeld, async (update, name) => {
  const bank = saved;
  if (!bank?.dbHandle || !bank.files) throw new Error("Open the library first.");
  const [library, original] = await Promise.all([bank.dbHandle.getFile(), bank.files.repositoryFile(update.path)]);
  if (!original) throw new Error("The original isn’t included in this library.");
  return new ExtractionClient().compareHeld(library, new File([original], name), update.options ?? {});
});
manageSavedBank({
  notify,
  // A large library opens at a page of its questions; the rest is loaded when a
  // search, filter, tree or workspace needs it. ?paged=0 always loads everything.
  paging: !globalThis.PEEP_WORKER && pagedChoice !== "0"
    ? { start(id) {
        // On Hosted a saved search may not hold the workspace closed: the
        // explorer reapplies it after the page opens. The branch kept from
        // the last visit costs no more than the first page of everything.
        if (hostedViewer) return { page: initialBranch(id) };
        if (pagedChoice === "1") return { page: initialPage(id, true) ?? {} };
        const choice = id && readChoice(id);
        return choice?.all ? {} : choice ? { only: choice.only } : { page: initialPage(id, pagedQueries) ?? {} };
      }, above: pagedQueries ? 0 : 20000, anchor: explorer.anchor, visible: visibleQuestion } : null,
  // The importer's page shows nobody its library, so it holds none of it.
  lookup: Boolean(globalThis.PEEP_WORKER),
  canSwitch: () => !intake.isBusy() && whiskers.canSwitch(),
  // Save the debugger's corrections while the current library is still open.
  prepareSwitch: async () => {
    await examStore.flush();
    if (examStore.failed && !confirm("Authoring changes are not saved. Leave this library anyway?")) return false;
    await endDebugger();
    await whiskers.prepareSwitch();
  },
  returnToBank: () => { whiskers.resumeAfterSwitch(); navigate("questions"); },
  changed: async (bank, keepSelection, timing) => {
    if (!keepSelection) {
      if (debugSession && debugSession.bank !== bank) void endDebugger();
      await intake.reset();
      timing?.mark("reset_intake");
      activity.open(Boolean(bank.handle && bank.dbHandle));
      if (!$("activity").hidden) setActivity(false);
      selected = undefined;
      documents = [];
      sourceRows = savedSources = undefined;
      indexedBank = indexedDocuments = sourceIndex = undefined;
      $("source-search").value = "";
      catalogue?.clearFilters("type");
      timing?.mark("reset_views");
      await examStore.openBank(bank, Boolean(bank.handle && !globalThis.PEEP_WORKER && !sharedViewer));
      timing?.mark("open_authoring");
      exam.openBank();
      planView.openBank();
      explorer.openBank(bank.id);
      notify("");
      loaded = true;
      $("save-status").textContent = bank.handle && !sharedViewer ? "Library open" : "Read-only copy";
      storageError = "";
    }
    // Unsaved debugger corrections belong to the library they were made in.
    if (saved?.id !== bank.id) trayRemove("debugger-unsaved");
    saved = bank;
    if (!keepSelection) whiskers.open(bank);
    if (!keepSelection) intake.watch();
    document.querySelectorAll("[data-import]").forEach((control) => { control.hidden = !bank.id || sharedViewer; });
    $("add-syllabus").hidden = $("syllabus-add").hidden = !bank.handle || sharedViewer;
    $("export-library").hidden = !bank.handle || sharedViewer;
    $("merge-library").hidden = !bank.dbHandle;
    if (!keepSelection) void showBackups(bank);
    rebuildBank();
    timing?.mark("rebuild_questions");
    if (!keepSelection) void settleSyllabuses(bank);
    if (!keepSelection && examStore.problem) notify(examStore.problem);
    else if (bank.storageIssue) notify(bank.storageIssue);
  },
});
// intake.js sets "Import complete" only once its imports have been published:
// that, and nothing else, earns the sidebar a brief tick. The tick's own
// insertion and removal are not changes of the status.
new MutationObserver((records) => {
  const own = records.every(({ type, addedNodes, removedNodes }) => type === "childList"
    && [...addedNodes, ...removedNodes].every((node) => node.classList?.contains("confirm-tick")));
  if (!own && $("save-status").textContent === "Import complete") tick($("save-status"));
}).observe($("save-status"), { childList: true, characterData: true, subtree: true });
if (changes) changes.onmessage = ({ data }) => { if (data === saved?.id) void refreshLibrary(); };
window.addEventListener("pageshow", ({ persisted }) => { if (persisted && saved) void refreshLibrary(); });

