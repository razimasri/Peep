const questionData = [
  { id: "motion", subject: "Physics", topic: "Motion", marks: 2, title: "Average speed", prompt: "A cyclist travels 150 m in 30 s. Calculate the cyclist’s average speed.", answer: "5 m/s. Divide distance by time: 150 m ÷ 30 s." },
  { id: "force", subject: "Physics", topic: "Forces", marks: 3, title: "Resultant force", prompt: "A trolley has a mass of 12 kg. Its acceleration is 2.5 m/s². Calculate the resultant force on the trolley.", answer: "30 N. Use F = ma, so F = 12 × 2.5." },
  { id: "energy", subject: "Physics", topic: "Energy", marks: 2, title: "Energy on a swing", prompt: "Describe how gravitational potential energy and kinetic energy change as a swing moves down towards its lowest point.", answer: "Gravitational potential energy decreases and kinetic energy increases." },
  { id: "salt", subject: "Chemistry", topic: "Separation", marks: 1, title: "Separating sand and salt", prompt: "A mixture of sand and salt is stirred into water. Which method removes the sand from the mixture?", choices: ["Evaporation", "Filtration", "Crystallisation", "Chromatography"], answer: "B. Filtration. Sand remains on the filter paper while the dissolved salt passes through." },
  { id: "indicator", subject: "Chemistry", topic: "Acids and bases", marks: 1, title: "Testing an acid", prompt: "What colour does blue litmus paper turn when dipped into an acidic solution?", answer: "Red." },
  { id: "leaf", subject: "Biology", topic: "Photosynthesis", marks: 1, title: "Gas uptake in a leaf", prompt: "In bright light, a plant photosynthesises faster than it respires. Which gas is taken in overall by its leaves?", choices: ["Carbon dioxide", "Nitrogen", "Oxygen", "Water vapour"], answer: "A. Carbon dioxide." },
  { id: "osmosis", subject: "Biology", topic: "Cells", marks: 2, title: "Movement of water", prompt: "Describe what is meant by osmosis.", answer: "The net movement of water through a partially permeable membrane, from higher to lower water potential." },
];
const papers = [
  { id: "mechanics", title: "Mechanics · Motion and forces", subject: "Physics", year: 2025, questions: ["motion", "force", "energy"] },
  { id: "matter", title: "Matter · Separation and acids", subject: "Chemistry", year: 2024, questions: ["salt", "indicator"] },
  { id: "plants", title: "Living systems · Plants and cells", subject: "Biology", year: 2025, questions: ["leaf", "osmosis"] },
];
const icons = {
  desk: '<path d="m3 10 9-7 9 7v10H3z"/><path d="M9 20v-6h6v6"/>',
  paper: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v5h4M9 12h6m-6 4h5"/>',
  question: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9.5 9a2.5 2.5 0 0 1 5 0c0 2-2.5 2-2.5 4m0 4h.01"/>',
  set: '<rect x="5" y="6" width="15" height="15" rx="2"/><path d="M3 17V5a2 2 0 0 1 2-2h12M9 11h7m-7 5h5"/>',
  note: '<path d="M5 4h14v12l-4 4H5zM15 20v-4h4M8 8h8m-8 4h6"/>',
  folder: '<path d="M3 6h7l2 2h9v11H3z"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  back: '<path d="M19 12H5m6-6-6 6 6 6"/>',
  pin: '<path d="m9 4 11 7-3 1-2 4-6-4 4-2zM11 14l-5 6"/>',
  layers: '<path d="m3 9 9-5 9 5-9 5zM3 13l9 5 9-5M3 17l9 5 9-5"/>',
};
const icon = (name) => `<svg viewBox="0 0 24 24" class="icon" aria-hidden="true">${icons[name]}</svg>`;
const escape = (text) => String(text).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const question = (id) => questionData.find((item) => item.id === id);
const paperFor = (id) => papers.find((paper) => paper.questions.includes(id));
const subjects = [...new Set(papers.map(({ subject }) => subject))].sort();
const years = [...new Set(papers.map(({ year }) => year))].sort((a, b) => b - a);
const state = {
  view: "desk", folder: "Sample workspace", paper: "mechanics", paperPage: 0, paperQuestion: "motion",
  paperTab: "extract", question: "motion", query: "", subject: "", year: "",
  questionQuery: "", questionSubject: "", saved: new Set(["motion", "salt", "leaf"]),
  sets: [{ id: 1, title: "Science starter", questions: ["motion", "salt", "leaf"] }],
  setId: 1, notes: [{ id: 1, questionId: "motion", text: "Ask for the units as part of the answer." }],
  nextId: 2,
};
const view = document.querySelector("#view");
const dialog = document.querySelector("#workflow-dialog");
const announcement = document.querySelector("#announce");
const folderPicker = document.querySelector("#mock-folder-picker");

for (const target of document.querySelectorAll("[data-icon]")) target.outerHTML = icon(target.dataset.icon);

function heading(title, detail, actions = "") {
  return `<header class="page-heading"><div><h1>${title}</h1>${detail ? `<p>${detail}</p>` : ""}</div><div class="page-actions">${actions}</div></header>`;
}

function options(values, selected, label) {
  return `<option value="">${label}</option>` + values.map((value) =>
    `<option${String(value) === selected ? " selected" : ""}>${value}</option>`).join("");
}

function setButton(id) {
  return `<button type="button" data-action="add-to-set" data-id="${id}">${icon("plus")}Add to set</button>`;
}

function desk() {
  const topics = new Set([...state.saved].map((id) => question(id).topic));
  const metrics = [
    ["paper", "papers", papers.length, "Sample papers"],
    ["question", "questions", state.saved.size, "Saved questions"],
    ["set", "sets", state.sets.length, "Question sets"],
    ["layers", "questions", topics.size, "Topics"],
  ];
  const recent = papers.map((paper) => `
    <li><button class="recent-item" type="button" data-action="open-paper" data-id="${paper.id}">
      ${icon("paper")}<span>${paper.title}<span class="meta">${paper.subject} · ${paper.year} · ${paper.questions.length} questions</span></span>
      <span class="row-arrow">${icon("arrow")}</span>
    </button></li>`).join("");
  const pinned = state.sets[0];
  return heading("Welcome back, teacher.", "What shall we work on today?") + `
    <section class="stats" aria-label="Workspace totals">${metrics.map(([, page, count, label]) =>
      `<button type="button" class="panel stat" data-view="${page}"><span><strong>${count}</strong>${label}</span><span class="stat-arrow">${icon("arrow")}</span></button>`).join("")}</section>
    <div class="desk-grid"><section><header class="list-heading"><h2>Recent papers</h2><button class="quiet" type="button" data-view="papers">All papers ${icon("arrow")}</button></header>
      <ul class="panel recent-list">${recent}</ul></section>
      <aside class="sticky pinned"><p class="meta">Pinned set ${icon("pin")}</p><h2>${escape(pinned.title)}</h2><p>${pinned.questions.length} questions</p><button class="quiet" type="button" data-view="sets">Open set ${icon("arrow")}</button></aside></div>`;
}

function paperLibrary() {
  const query = state.query.trim().toLowerCase();
  const filtered = papers.filter((paper) => (!state.subject || paper.subject === state.subject) &&
    (!state.year || String(paper.year) === state.year) &&
    `${paper.title} ${paper.subject} ${paper.year}`.toLowerCase().includes(query));
  return heading("Papers", "Browse the sample exam papers in this workspace.") + `
    <div class="panel">
      <div class="panel-heading"><div class="filters">
        <label>Subject <select data-filter="subject">${options(subjects, state.subject, "All subjects")}</select></label>
        <label>Year <select data-filter="year">${options(years, state.year, "All years")}</select></label>
        ${query ? `<button type="button" data-action="clear-search">Clear search</button>` : ""}
      </div><span class="meta">${filtered.length} ${filtered.length === 1 ? "paper" : "papers"}</span></div>
      ${filtered.length ? `<div class="table-scroll"><table><thead><tr><th scope="col">Paper</th><th scope="col">Subject</th><th scope="col">Year</th><th scope="col">Questions</th></tr></thead>
      <tbody>${filtered.map((paper) => `<tr><td><button class="quiet" type="button" data-action="open-paper" data-id="${paper.id}">${icon("paper")}${paper.title}</button></td><td>${paper.subject}</td><td>${paper.year}</td><td>${paper.questions.length}</td></tr>`).join("")}</tbody></table></div>` : '<p class="empty">No sample papers match those filters.</p>'}
    </div>`;
}

function paperSheet(paper, ids, active, interactive = true) {
  return `<div class="sheet">
    <header><strong>${paper.subject}</strong><small>Sample exam sheet</small></header>
    ${ids.map((id) => {
      const item = question(id);
      const number = paper.questions.indexOf(id) + 1;
      const prompt = `<span class="question-number">${number}</span><span class="prompt">${item.prompt}</span><span class="paper-marks">[${item.marks}]</span>`;
      return `<div class="sheet-question"${id === active ? " data-active" : ""}>
        ${interactive ? `<button type="button" data-action="paper-question" data-id="${id}">${prompt}</button>` : `<div class="sheet-line">${prompt}</div>`}
        ${item.choices ? `<ol type="A">${item.choices.map((choice) => `<li>${choice}</li>`).join("")}</ol>` : ""}
      </div>`;
    }).join("")}
  </div>`;
}

function paperView() {
  const paper = papers.find(({ id }) => id === state.paper);
  const selection = question(state.paperQuestion);
  const totalPages = Math.ceil(paper.questions.length / 2);
  const visible = paper.questions.slice(state.paperPage * 2, (state.paperPage + 1) * 2);
  const label = (id) => paper.questions.indexOf(id) + 1;
  let sideContent;
  if (state.paperTab === "marks") {
    sideContent = `<h2>Mark scheme</h2><p class="meta">Question ${label(selection.id)} · ${selection.marks} marks</p><p>${selection.answer}</p>`;
  } else if (state.paperTab === "notes") {
    sideContent = `<h2>My notes</h2><p class="meta">Question ${label(selection.id)}</p><div class="sticky paper-note">${noteFields(selection.id)}</div>`;
  } else {
    sideContent = `<h2>Detected questions (${visible.length})</h2><div class="index-list detected-list">${visible.map((id) => `
      <button type="button" data-action="paper-question" data-id="${id}"${id === selection.id ? ' aria-current="true"' : ""}>
        <span class="question-number">${label(id)}</span><span>${question(id).prompt}<small class="meta">${state.saved.has(id) ? "Saved" : `${question(id).marks} marks`}</small></span>
      </button>`).join("")}</div>
      <button class="primary extract-action" type="button" data-action="extract" data-id="${paper.id}">Extract questions (${paper.questions.length})</button>`;
  }
  const tabs = [["extract", "Extract", "question"], ["marks", "Mark scheme", "paper"], ["notes", "Notes", "note"]];
  return `<section class="panel document-panel" aria-labelledby="paper-title">
    <header class="document-header">
      <button class="quiet" type="button" data-view="papers">${icon("back")}Back to papers</button>
      <h1 id="paper-title">${paper.title}</h1>
      <div class="document-pages">
        <span class="meta">Page ${state.paperPage + 1} of ${totalPages}</span>
        <button type="button" aria-label="Previous page" data-action="paper-page" data-id="-1"${state.paperPage === 0 ? " disabled" : ""}>‹</button>
        <button type="button" aria-label="Next page" data-action="paper-page" data-id="1"${state.paperPage + 1 === totalPages ? " disabled" : ""}>›</button>
      </div>
    </header>
    <div class="paper-workbench">
      <nav class="paper-tools" aria-label="Paper tools">${tabs.map(([id, label, symbol]) => `<button type="button" data-action="paper-tab" data-id="${id}" aria-pressed="${state.paperTab === id}">${icon(symbol)}${label}</button>`).join("")}</nav>
      <section class="paper-desk" aria-label="Sample paper preview">${paperSheet(paper, visible, selection.id)}</section>
      <aside class="extract-panel">${sideContent}</aside>
    </div></section>`;
}

const extractionSteps = ["Reading paper", "Analysing layout", "Detecting questions", "Linking answers", "Organising questions"];

function extractionView() {
  const paper = papers.find(({ id }) => id === state.paper);
  return `<section class="panel document-panel" aria-labelledby="processing-title">
    <header class="document-header processing-header">
      <div><h1 id="processing-title">Processing sample paper…</h1><p class="meta">${paper.title}</p></div>
      <button class="quiet" type="button" data-action="cancel-extraction">Cancel</button>
    </header>
    <div class="paper-workbench processing-workbench">
      <ol class="stage-list">${extractionSteps.map((step) => `<li><span aria-hidden="true"></span>${step}</li>`).join("")}</ol>
      <section class="paper-desk" aria-label="Sample paper being processed">${paperSheet(paper, paper.questions.slice(0, 2), paper.questions[0], false)}</section>
      <aside class="extract-panel"><div class="detected-summary"><h2>Detected so far</h2>
        <p>Questions <strong id="detected-questions">0</strong></p>
        <p>Answers <strong id="detected-answers">0</strong></p></div>
      </aside>
    </div>
    <div class="processing-progress"><progress max="100" value="0" aria-label="Mock extraction progress"></progress><span id="progress-percent">0%</span><span class="visually-hidden" id="extract-step" role="status"></span></div>
  </section>`;
}

function questions() {
  const query = state.questionQuery.trim().toLowerCase();
  const list = questionData.filter((item) => state.saved.has(item.id) && (!state.questionSubject || item.subject === state.questionSubject) &&
    `${item.title} ${item.prompt} ${item.topic}`.toLowerCase().includes(query));
  const selected = list.find(({ id }) => id === state.question) ?? list[0];
  return heading("Questions", "Find and review the questions you’ve collected.") + `
    <div class="split">
      <section class="panel">
        <form id="question-search" class="panel-heading filters" role="search">
          <label>Find a question <input type="search" name="query" value="${escape(state.questionQuery)}"></label>
          <label>Subject <select data-filter="questionSubject">${options(subjects, state.questionSubject, "All subjects")}</select></label>
          <button type="submit">Search</button>
        </form>
        <div class="index-list" aria-label="Saved questions">${list.map((item) =>
          `<button type="button" data-action="question" data-id="${item.id}"${item.id === selected.id ? ' aria-current="true"' : ""}>${item.title}<span class="meta">${item.subject} · ${item.topic}</span></button>`).join("")}</div>
      </section>
      <article class="panel question-detail">${selected ? `
        <p class="meta question-meta">${selected.subject} · ${selected.topic} · ${selected.marks} ${selected.marks === 1 ? "mark" : "marks"}</p>
        <h2>${selected.prompt}</h2>
        ${selected.choices ? `<ol class="choice-list">${selected.choices.map((choice, i) => `<li><span class="choice-letter">${"ABCD"[i]}</span>${choice}</li>`).join("")}</ol>` : ""}
        <details><summary>Show answer</summary><p>${selected.answer}</p></details>
        <div class="actions">${setButton(selected.id)}<button class="quiet" type="button" data-action="open-question-source" data-id="${selected.id}">${icon("paper")}View source page</button></div>
      ` : '<p>No questions match those filters.</p>'}</article>
    </div>`;
}

function sets() {
  const selected = state.sets.find(({ id }) => id === state.setId) ?? state.sets[0];
  return heading("Sets", "Collect questions for a lesson or revision activity.", `<button class="primary" type="button" data-action="new-set">${icon("plus")}New set</button>`) + `
    <div class="split"><div class="panel index-list" aria-label="Question sets">${state.sets.map((set) =>
      `<button type="button" data-action="select-set" data-id="${set.id}"${set.id === selected.id ? ' aria-current="true"' : ""}>${escape(set.title)}<span class="meta">${set.questions.length} questions</span></button>`).join("")}</div>
    <section class="panel"><header class="panel-heading"><div><h2>${escape(selected.title)}</h2><span class="meta">${selected.questions.length} questions</span></div><button type="button" data-view="questions">Find questions</button></header>
    <div class="set-container">${selected.questions.length ? selected.questions.map((id, index) => {
      const item = question(id);
      return `<div class="set-row"><span class="question-number">${index + 1}</span>
        <button class="quiet" type="button" data-action="question" data-id="${id}">${item.title}</button>
        <span class="meta">${item.marks} ${item.marks === 1 ? "mark" : "marks"}</span>
        <button type="button" aria-label="Move ${item.title} up" data-action="move-question" data-id="${index}"${!index ? " disabled" : ""}>↑</button>
        <button type="button" aria-label="Remove ${item.title}" data-action="remove-question" data-id="${id}">×</button></div>`;
    }).join("") : '<p class="empty">Add questions from the question browser.</p>'}</div></section></div>`;
}

function noteFields(questionId) {
  const item = state.notes.find((note) => note.questionId === questionId);
  return `<form class="note-form" data-question="${questionId}"><label for="note-${questionId}">Your note</label>
    <textarea id="note-${questionId}" name="note" rows="4" required>${escape(item?.text ?? "")}</textarea>
    <button type="submit">Save note</button></form>`;
}

function notes() {
  return heading("Notes", "Keep reminders alongside the questions they belong to.") + `
    <div class="notes-panel">${state.notes.length ? state.notes.map((note) => `<article class="sticky">
      <p class="meta">${icon("note")}${question(note.questionId).subject}</p><h2>${question(note.questionId).title}</h2>
      ${noteFields(note.questionId)}</article>`).join("") : '<p class="empty">Open a sample paper to add a note to a question.</p>'}</div>`;
}

const pages = { desk, papers: paperLibrary, paper: paperView, processing: extractionView, questions, sets, notes };

function render(focus = false) {
  view.innerHTML = pages[state.view]();
  for (const button of document.querySelectorAll(".sidebar nav [data-view]")) {
    if (button.dataset.view === (["paper", "processing"].includes(state.view) ? "papers" : state.view)) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  document.querySelector("#folder-label").textContent = state.folder;
  if (focus) view.focus();
}

function navigate(page) {
  if (state.view === "processing" && extractionFrame !== undefined) {
    cancelAnimationFrame(extractionFrame);
    extractionFrame = undefined;
  }
  state.view = page;
  render(true);
}

function openPaper(id, questionId) {
  state.paper = id;
  const paper = papers.find((item) => item.id === id);
  state.paperQuestion = questionId ?? paper.questions[0];
  state.paperPage = Math.floor(paper.questions.indexOf(state.paperQuestion) / 2);
  state.paperTab = "extract";
  navigate("paper");
}

function showDialog(title, contents) {
  dialog.innerHTML = `<h2 id="dialog-title">${title}</h2>${contents}`;
  dialog.showModal();
}

let extractionFrame;
function runMockExtraction(id) {
  const paper = papers.find((item) => item.id === id);
  const duration = 2200;
  navigate("processing");
  const started = performance.now();
  const stages = [...view.querySelectorAll(".stage-list li")];
  const bar = view.querySelector("progress");
  const percent = view.querySelector("#progress-percent");
  const status = view.querySelector("#extract-step");
  const detectedQuestions = view.querySelector("#detected-questions");
  const detectedAnswers = view.querySelector("#detected-answers");
  let lastStage = -1;
  function tick(now) {
    const progress = Math.min(1, (now - started) / duration);
    const stage = Math.min(stages.length - 1, Math.floor(progress * stages.length));
    bar.value = progress * 100;
    percent.textContent = `${Math.round(progress * 100)}%`;
    if (stage !== lastStage) {
      stages.forEach((item, index) => {
        item.toggleAttribute("data-active", index === stage);
        item.toggleAttribute("data-done", index < stage);
      });
      status.textContent = extractionSteps[stage];
      detectedQuestions.textContent = stage >= 2 ? paper.questions.length : 0;
      detectedAnswers.textContent = stage >= 3 ? paper.questions.length : 0;
      lastStage = stage;
    }
    if (progress < 1) {
      extractionFrame = requestAnimationFrame(tick);
      return;
    }
    const added = paper.questions.filter((questionId) => !state.saved.has(questionId));
    for (const questionId of added) state.saved.add(questionId);
    extractionFrame = undefined;
    state.question = added[0] ?? paper.questions[0];
    state.questionQuery = "";
    state.questionSubject = "";
    navigate("questions");
    announcement.textContent = added.length ? `${added.length} sample questions added.` : "These sample questions were already saved.";
    view.querySelector(".page-heading").insertAdjacentHTML("afterend", `<p class="status-inline" role="status">${announcement.textContent}</p>`);
  }
  extractionFrame = requestAnimationFrame(tick);
}

document.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-view], button[data-action]");
  if (!button) return;
  if (button.dataset.view) {
    navigate(button.dataset.view);
    return;
  }
  const { action, id } = button.dataset;
  switch (action) {
    case "folder":
      folderPicker.click();
      break;
    case "add-papers":
      showDialog("Add papers", '<p>Try the workflow with a sample paper, or open a folder to name your mock workspace.</p><div class="actions"><button class="primary" type="button" data-action="sample-papers">Browse sample papers</button><button type="button" data-action="add-folder">Choose folder</button><button class="quiet" type="button" data-action="close-dialog">Cancel</button></div>');
      break;
    case "sample-papers":
      dialog.close();
      navigate("papers");
      break;
    case "add-folder":
      dialog.close();
      folderPicker.click();
      break;
    case "close-dialog":
      dialog.close();
      break;
    case "cancel-extraction":
      navigate("paper");
      break;
    case "clear-search":
      state.query = "";
      document.querySelector("#desk-search").value = "";
      render(true);
      break;
    case "open-paper":
      openPaper(id);
      break;
    case "paper-question":
      state.paperQuestion = id;
      render();
      view.querySelector(`.sheet-question button[data-id="${id}"]`)?.focus();
      break;
    case "paper-page": {
      const paper = papers.find((item) => item.id === state.paper);
      state.paperPage += Number(id);
      state.paperQuestion = paper.questions[state.paperPage * 2];
      render(true);
      break;
    }
    case "paper-tab":
      state.paperTab = id;
      render();
      view.querySelector(`button[data-action="paper-tab"][data-id="${id}"]`)?.focus();
      break;
    case "open-question-source":
      openPaper(paperFor(id).id, id);
      break;
    case "extract":
      runMockExtraction(id);
      break;
    case "question":
      if (state.view === "sets") {
        state.questionSubject = "";
        state.questionQuery = "";
      }
      state.question = id;
      navigate("questions");
      break;
    case "new-set":
      showDialog("New question set", '<form id="new-set-form"><label for="set-name">Set name</label><input id="set-name" name="title" maxlength="80" required autofocus><div class="actions"><button class="primary" type="submit">Create set</button><button type="button" data-action="close-dialog">Cancel</button></div></form>');
      break;
    case "add-to-set":
      showDialog("Add question to a set", `<form id="save-to-set" data-question="${id}"><label for="set-picker">Question set</label>
        <select id="set-picker" name="set">${state.sets.map((set) => `<option value="${set.id}">${escape(set.title)}</option>`).join("")}</select>
        <div class="actions"><button class="primary" type="submit">Add question</button><button type="button" data-action="close-dialog">Cancel</button></div></form>`);
      break;
    case "select-set":
      state.setId = Number(id);
      render(true);
      break;
    case "move-question": {
      const list = state.sets.find((set) => set.id === state.setId).questions;
      const index = Number(id);
      [list[index - 1], list[index]] = [list[index], list[index - 1]];
      render(true);
      break;
    }
    case "remove-question": {
      const set = state.sets.find((item) => item.id === state.setId);
      set.questions = set.questions.filter((questionId) => questionId !== id);
      render(true);
      break;
    }
  }
});

document.addEventListener("submit", (event) => {
  const form = event.target;
  const data = new FormData(form);
  event.preventDefault();
  if (form.id === "global-search") {
    state.query = document.querySelector("#desk-search").value;
    navigate("papers");
  } else if (form.id === "question-search") {
    state.questionQuery = String(data.get("query"));
    render(true);
  } else if (form.id === "new-set-form") {
    const title = String(data.get("title")).trim();
    if (!title) {
      form.elements.title.setCustomValidity("Enter a set name.");
      form.elements.title.reportValidity();
      return;
    }
    state.setId = state.nextId++;
    state.sets.push({ id: state.setId, title, questions: [] });
    dialog.close();
    navigate("sets");
  } else if (form.id === "save-to-set") {
    const set = state.sets.find(({ id }) => id === Number(data.get("set")));
    if (!set.questions.includes(form.dataset.question)) set.questions.push(form.dataset.question);
    state.setId = set.id;
    dialog.close();
    navigate("sets");
  } else if (form.classList.contains("note-form")) {
    const questionId = form.dataset.question;
    const text = String(data.get("note")).trim();
    if (!text) return;
    const existing = state.notes.find((note) => note.questionId === questionId);
    if (existing) existing.text = text;
    else state.notes.push({ id: state.nextId++, questionId, text });
    announcement.textContent = "Sample note saved.";
    form.querySelector("button").textContent = "Note saved";
  }
});

document.addEventListener("change", (event) => {
  const filter = event.target.dataset.filter;
  if (!filter) return;
  if (filter === "questionSubject") state.questionQuery = view.querySelector('[name="query"]').value;
  state[filter] = event.target.value;
  render();
  view.querySelector(`select[data-filter="${filter}"]`)?.focus();
});

document.addEventListener("input", (event) => {
  if (event.target.name === "title") event.target.setCustomValidity("");
  if (event.target.name === "note") event.target.form.querySelector("button").textContent = "Save note";
});

folderPicker.addEventListener("change", () => {
  const [first] = folderPicker.files;
  if (first) {
    state.folder = first.webkitRelativePath.split("/")[0] || "Selected folder";
    navigate("desk");
  }
  folderPicker.value = "";
});

render();
