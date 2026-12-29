import { createBalance } from "./exam-balance.js";
import { createTimeline } from "./exam-timeline.js";
import { createExamPreview, examTotals } from "./exam-preview.js";
import { defaults } from "./exam-style.js";
import { saveFile } from "./exam-files.js";
import { examFile, matchRefs, readExamFile } from "./exam-save.js";
import { partNames, partSelection } from "./exam-parts.js";
import { paperPace } from "./exam-timing.js";
import { sharedMarks } from "./question-summary.js";
import { paperLabel } from "./ui.js";

const $ = id => document.getElementById(id);

const itemId = (key, paths) => JSON.stringify([key, ...paths]);

// changed: told the items after each change, for a paper of a scheme of work.
export function createExamMaker({ inspect, reading, selectedRevision, renderItem, bank, fullIndex, include, examStore, inUse }) {
  const title = $("exam-title"), add = $("exam-add"), open = $("exam-open");
  const track = $("exam-track"), storage = $("exam-storage");
  const saveButton = $("exam-save"), loadButton = $("exam-load"), picker = $("exam-file");
  let settings = { ...defaults };
  const preview = createExamPreview({ changed: () => save(), bank });
  const previewAdd = $("exam-preview-add");
  const paces = new Map();
  let choice, dragging;
  let selected, items = [], questions = new Map();
  // The open paper of a scheme of work (plan-view.js), which keeps its own
  // questions; otherwise the draft of this browser is shown.
  let planned = null;
  const balancePanel = document.createElement("details");
  track.before(balancePanel);
  const balance = createBalance(balancePanel, { read: revision => bank().readQuestion(revision) });

  const timeline = createTimeline(track, {
    onInsert(id, slot) {
      if (dragging && id === dragging.id) insert(dragging.key, slot, dragging.selection);
      else insert(id, slot);
    },
    onMove: move,
    onRemove(index) {
      items.splice(index, 1);
      update();
    },
    onSelect(id) {
      const item = items.find(entry => entry.id === id);
      if (item?.question) inspect(item);
    },
  });

  function paperShare(question, paperMarks) {
    if (question.paper == null) return null;
    return sharedMarks([...questions.values()].filter(other => other.paper === question.paper), paperMarks);
  }

  function fillPaperShare(item) {
    if (item.displayRevision != null && item.marks == null && item.pace && !item.paths.length) {
      item.marks = paperShare(item.question, item.pace.marks);
    }
  }

  // The list describes the current revision, not necessarily the saved one.
  // Only look up older pins. A missing part must not earn its old marks.
  async function checkMarks(source, item) {
    const revision = await source.examRevision(item);
    item.displayRevision = revision;
    if (revision == null) return null;
    if (revision === item.revision && item.savedMarks != null) return item.savedMarks;
    if (revision === item.question.revision && !item.paths.length) return item.question.marks;
    const detail = await source.readQuestion(revision);
    return partSelection(detail.parts, item.paths).marks;
  }

  // Drafts contain references only. Re-resolve against the open library after
  // each refresh, retaining the position of any question that disappeared.
  function resolve({ id, key = id, reading, paths = [], marks, savedMarks = marks, revision, layout, origin }) {
    const question = questions.get(key);
    const item = { id: itemId(key, paths), key, reading, paths, question, revision, layout, origin };
    if (!question) return { ...item, marks: null, source: origin?.source ? `Unavailable: ${origin.source}` : "Unavailable", excerpt: origin ? "Question not in this library" : "Question no longer in library" };
    const paper = question.name || paperLabel(question.entries[0]?.paper, question.entries[0]?.title) || "Unclassified";
    item.source = `Q${question.label}${partNames(paths)} · ${paper}`;
    item.excerpt = paths.length ? partNames(paths) : question.snippet;
    if (revision != null && revision !== question.revision) {
      // Keep the pin and its marks together on save and reload. The current
      // revision's marks are for display only, never saved against the old ID.
      item.savedMarks = savedMarks ?? null;
      item.checkingMarks = true;
      item.marks = null;
      checkMarks(bank(), item).catch(error => {
        if (items.includes(item)) console.warn("Could not check exam marks.", error.message);
        return null;
      }).then(value => {
        if (!items.includes(item)) return;
        item.checkingMarks = false;
        item.marks = value;
        fillPaperShare(item);
        render();
      });
    } else {
      item.displayRevision = question.revision;
      const known = revision == null ? null : savedMarks;
      item.marks = paths.length ? known : known ?? question.marks;
    }
    const paperId = question.original ?? question.paper ?? key;
    if (!paces.has(paperId)) paces.set(paperId, paperPace(bank(), question).catch(() => null));
    paces.get(paperId).then(pace => {
      item.pace = pace;
      if (!item.checkingMarks) fillPaperShare(item);
      if (items.includes(item)) item.marks == null ? renderTotals() : render();
      preview.refreshTotals();
    });
    return item;
  }

  function save() {
    const refs = items.map(({ key, reading, paths, marks, savedMarks = marks, revision, layout, origin }) =>
      ({ key, reading, paths, marks: savedMarks, revision, layout, origin }));
    if (planned) {
      storage.textContent = planned.save({ title: title.value, refs, settings });
      return;
    }
    if (examStore.draftKey) storage.textContent = examStore.saveDraft({ title: title.value, refs, settings });
  }

  function renderTotals() {
    const count = items.length;
    $("exam-total").textContent = `${count} question${count === 1 ? "" : "s"} · ${examTotals(items)}`;
    $("exam-total").title = items.map(item => item.source + ": " + (item.pace
      ? `${item.pace.marks} marks in ${item.pace.minutes} min` : "Paper pace unavailable")).join("\n");
  }

  // Automatic updates take the exam's papers first. Questions not found yet
  // (the library's list is still being read) say nothing of the exam, nor does
  // an empty one unless it held papers: another tab may be making one.
  let announced = false;
  function announcePapers() {
    const papers = items.map(item => item.question?.original).filter(Boolean);
    if (!papers.length && (items.length || !announced)) return;
    announced = papers.length > 0;
    inUse(papers);
  }

  function render() {
    announcePapers();
    const paths = choice?.paths ?? [];
    const current = itemId(selected, paths);
    const included = items.some(item => item.id === current);
    previewAdd.textContent = included ? "In exam" : "Add to exam";
    previewAdd.disabled = !choice || included;
    $("exam-selection").textContent = paths.length ? `${partNames(paths)} · ${choice.marks ?? "?"} marks` : "";
    if ($("exam-planner").hidden) return;
    renderTotals();
    add.textContent = included ? "In exam" : "Add selected";
    add.disabled = previewAdd.disabled;
    const checking = items.some(item => item.checkingMarks);
    open.disabled = !items.length || checking;
    saveButton.disabled = !items.length;
    timeline.render(items, current);
    balance.update(items);
    examStore.announcePaper(items);
  }

  function show(draft) {
    title.value = draft?.title ?? "";
    settings = { ...defaults, ...draft?.settings };
    items = (Array.isArray(draft?.refs) ? draft.refs : []).filter(ref => typeof (ref?.key ?? ref?.id) === "string" &&
      (ref.paths == null || (Array.isArray(ref.paths) && ref.paths.every(path => typeof path === "string"))));
    if (questions.size) items = items.map(resolve);
  }
  function showDraft() {
    show(null);
    storage.textContent = examStore.draftKey ? "Browser draft" : "This tab only";
    try { if (examStore.draftKey) show(examStore.readDraft()); }
    catch { storage.textContent = "Could not read browser draft"; }
  }

  function update(index) {
    save();
    render();
    if (index != null) track.querySelectorAll("li")[index]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  function move(from, slot) {
    const index = slot > from ? slot - 1 : slot;
    const [item] = items.splice(from, 1);
    items.splice(index, 0, item);
    update(index);
  }

  function insert(key, slot, selection = { paths: [] }) {
    const revision = selectedRevision(key) ?? questions.get(key)?.revision;
    if (revision == null) return;
    const id = itemId(key, selection.paths);
    const existing = items.findIndex(item => item.id === id);
    if (existing >= 0) return move(existing, slot);
    items.splice(slot, 0, resolve({ key, revision, reading: reading(key), ...selection }));
    update(slot);
  }

  $("question-list").addEventListener("dragstart", event => {
    const row = event.target.closest("[data-question-key]");
    if (!row?.draggable || $("exam-planner").hidden) return;
    event.dataTransfer.effectAllowed = "copy";
    event.dataTransfer.setData("application/x-peep-question", row.dataset.questionKey);
  });
  title.oninput = save;
  function drag(event, selection) {
    if (!selection || $("exam-planner").hidden) return event.preventDefault();
    dragging = { key: selected, selection, id: itemId(selected, selection.paths) };
    event.dataTransfer.effectAllowed = "copy";
    event.dataTransfer.setData("application/x-peep-question", dragging.id);
  }
  $("question-detail").addEventListener("dragend", () => { dragging = null; });
  previewAdd.ondragstart = event => drag(event, choice);
  previewAdd.title = "Add the whole question or selected parts. In Assessments, drag to choose a position.";
  add.onclick = previewAdd.onclick = async () => {
    const key = selected, selection = choice;
    if (bank()?.window && !await fullIndex()) return;
    if (key === selected && selection) insert(key, items.length, selection);
  };
  saveButton.onclick = () => {
    const name = title.value.trim();
    saveFile(examFile(name, items, settings), name || "Exam", "peep-exam.json");
    storage.textContent = "File saved to your downloads";
  };
  loadButton.onclick = () => picker.click();
  picker.onchange = async () => {
    const [file] = picker.files, library = examStore.draftKey, source = bank();
    picker.value = "";
    if (!file) return;
    try {
      const exam = readExamFile(await file.text());
      if (source?.window && !await fullIndex()) throw new Error("The library could not be read in full.");
      await include(exam.refs);
      if (library !== examStore.draftKey || !bank()) return;
      if (items.length && !confirm(`Replace the exam in the planner (${items.length} question${items.length === 1 ? "" : "s"}) with ${file.name}?\n\nSave the current one to a file first if you want to keep it.`)) return;
      title.value = exam.title;
      settings = exam.settings;
      items = matchRefs(exam.refs, questions).map(resolve);
      update();
      const missing = items.filter(item => !item.question).length, unmarked = items.filter(item => item.question && item.paths.length && !item.checkingMarks && item.marks == null).length;
      storage.textContent = [`Opened ${file.name}`, missing && `${missing} not in this library`,
        unmarked && `${unmarked} with parts to choose again for their marks`].filter(Boolean).join(" · ");
    } catch (error) {
      storage.textContent = `Could not open ${file.name}. ${error.message}`;
    }
  };
  open.onclick = () => preview.open(title.value.trim(), items, renderItem, settings);

  return {
    render,
    drag,
    choose(selection) {
      choice = selection;
      render();
    },
    openBank() {
      preview.close();
      questions.clear();
      paces.clear();
      balance.clear();
      planned = selected = null;
      showDraft();
    },
    // Show a paper of a scheme of work, { draft, save(draft) → a note }, or
    // with null the browser's own draft again.
    openPaper(paper) {
      preview.close();
      planned = paper;
      if (paper) {
        show(paper.draft);
        storage.textContent = "Saved in the scheme of work";
      } else showDraft();
      render();
    },
    items: () => items,
    // Put one question in the place of another: { key, paths, marks } as append takes.
    replace(index, { key, paths = [], marks }) {
      const revision = selectedRevision(key) ?? questions.get(key)?.revision;
      if (revision == null || !items[index]) return;
      items[index] = resolve({ key, revision, reading: reading(key), paths, ...(paths.length ? { marks } : {}) });
      update(index);
    },
    // chosen: [{ key, paths, marks }], paths and marks for parts of a question only.
    append(chosen) {
      for (const { key, paths = [], marks } of chosen) {
        const revision = selectedRevision(key) ?? questions.get(key)?.revision, id = itemId(key, paths);
        if (revision != null && !items.some(item => item.id === id)) items.push(resolve({ key, revision, reading: reading(key), paths, ...(paths.length ? { marks } : {}) }));
      }
      update(items.length - 1);
    },
    load(list) {
      questions = new Map(list.map(question => [question.key, question]));
      items = items.map(resolve);
      render();
    },
    select(id) {
      choice = null;
      $("exam-pick").hidden = true;
      selected = id;
      render();
    },
    close: preview.close,
  };
}
