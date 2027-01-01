import { examAudio, readClips } from "./exam-audio.js";
import { coverageMatrix } from "./exam-coverage.js";
import { createBalance } from "./exam-balance.js";
import { createTimeline } from "./exam-timeline.js";
import { openCollections } from "./question-collections.js";
import { createExamPreview, examTotals } from "./exam-preview.js";
import { defaults } from "./exam-style.js";
import { saveFile } from "./exam-files.js";
import { examFile, matchRefs, readExamFile, referenceMatcher } from "./exam-save.js";
import { partNames, partSelection } from "./exam-parts.js";
import { paperPace } from "./exam-timing.js";
import { sharedMarks } from "./question-summary.js";
import { paperLabel } from "./ui.js";

const $ = id => document.getElementById(id);

const itemId = (key, paths) => JSON.stringify([key, ...paths]);

// changed: told the items after each change, for a paper of a scheme of work.
// ready(refs): the library's questions, or at least the exam's and these, are loaded.
export function createExamMaker({ inspect, reading, selectedRevision, renderItem, bank, ready, include, examStore, inUse }) {
  const title = $("exam-title"), add = $("exam-add"), open = $("exam-open");
  const track = $("exam-track"), storage = $("exam-storage");
  const saveButton = $("exam-save"), loadButton = $("exam-load"), picker = $("exam-file");
  let settings = { ...defaults };
  const audioButton = $("exam-audio");
  const audio = examAudio({ bank, title: () => title.value.trim() || "Exam", items: () => items, clips: () => readClips(settings.audioClips),
    save(clips) { settings = { ...settings, audioClips: clips }; update(); } });
  audioButton.onclick = async () => {
    if (bank()?.window && !await ready()) return;
    if (bank()) await audio.open();
  };
  const preview = createExamPreview({ changed: () => save(), bank, examStore, getVersions: () => planned?.getVersions?.(),
    moveQuestion(order, from, slot) {
      // A background reload can replace the items while the preview is open.
      if (items.length !== order.length || items.some((item, i) => item !== order[i])) return false;
      move(from, slot);
      return true;
    },
  });
  const previewAdd = $("exam-preview-add");
  const paces = new Map();
  const checking = new WeakMap();
  let choice, dragging;
  let selected, items = [], questions = new Map();
  // The open paper of a scheme of work (plan-view.js), which keeps its own
  // questions; otherwise the draft of this browser is shown.
  let planned = null, match = ref => ref;
  const balancePanel = document.createElement("details");
  track.before(balancePanel);
  const balance = createBalance(balancePanel, { read: revision => bank().readQuestion(revision),
    coverage: items => coverageMatrix(bank(), items),
    topics: ids => bank().examTopics?.(ids) ?? [] });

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
    if (!item.pinUnavailable && revision === item.revision && item.savedMarks != null) return item.savedMarks;
    if (revision === item.question.revision && !item.paths.length) return item.question.marks;
    const detail = await source.readQuestion(revision);
    return partSelection(detail.parts, item.paths).marks;
  }

  // Drafts contain references only. Re-resolve against the open library after
  // each refresh, retaining the position of any question that disappeared.
  function resolve(ref) {
    const { id, key = id, reading, paths = [], marks, savedMarks = marks, revision, pin, layout, origin } =
      examStore.local || ref.origin ? match(ref) : ref;
    const question = questions.get(key);
    const pinUnavailable = revision != null && Boolean(origin) && (pin?.bank !== bank()?.id || pin?.key !== key);
    const item = { id: itemId(key, paths), key, reading, paths, question, revision, pin, pinUnavailable, layout, origin };
    if (!question) return { ...item, marks: null, savedMarks, source: origin?.source ? `Unavailable: ${origin.source}` : "Unavailable", excerpt: "Question not in this library or not uniquely identified" };
    const paper = question.name || paperLabel(question.entries[0]?.paper, question.entries[0]?.title) || "Unclassified";
    item.source = `Q${question.label}${partNames(paths)} · ${paper}`;
    item.excerpt = paths.length ? partNames(paths) : question.snippet;
    if (revision != null && (pinUnavailable || revision !== question.revision)) {
      // Keep the pin and its marks together on save and reload. The current
      // revision's marks are for display only, never saved against the old ID.
      item.savedMarks = savedMarks ?? null;
      item.checkingMarks = true;
      item.marks = null;
      checking.set(item, checkMarks(bank(), item).catch(error => {
        if (items.includes(item)) console.warn("Could not check exam marks.", error.message);
        return null;
      }).then(value => {
        item.checkingMarks = false;
        item.marks = value;
        if (item.displayRevision != null && (item.pinUnavailable || item.displayRevision !== item.revision))
          item.excerpt = "Saved revision unavailable · Current version";
        fillPaperShare(item);
        if (items.includes(item)) render();
      }));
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

  function reference(key, revision, selection) {
    const question = questions.get(key);
    const origin = question.original || examStore.local ? { original: question.original, label: String(question.label), source: question.name } : undefined;
    return { key, revision, reading: reading(key), ...selection, origin, pin: { bank: bank()?.id, key } };
  }
  function picked(key, revision, selection) {
    return resolve(reference(key, revision, selection));
  }

  // History is transient and belongs only to the open paper. Clone references
  // and layout choices, never the loaded question data or the source library.
  const undo = $("exam-undo"), redo = $("exam-redo");
  let past = [], future = [], current, transaction, typing = false;
  function snapshot() {
    const refs = items.map(({ id, key = id, reading, paths, marks, savedMarks = marks, revision, pin, layout, origin }) =>
      ({ key, reading, paths, marks: savedMarks, revision, pin, layout, origin }));
    return structuredClone({ title: title.value, refs, settings });
  }
  function historyButtons() {
    undo.disabled = !past.length || Boolean(transaction);
    redo.disabled = !future.length || Boolean(transaction);
  }
  function resetHistory() {
    past = []; future = [];
    current = snapshot();
    transaction = null;
    typing = false;
    historyButtons();
  }
  function save(mergeTitle = false) {
    if (transaction) return;
    const next = snapshot();
    if (current && JSON.stringify(current) !== JSON.stringify(next)) {
      if (!mergeTitle || !typing) past.push(current);
      if (past.length > 50) past.shift();
      future = [];
    }
    typing = mergeTitle;
    current = next;
    historyButtons();
    publish(next);
  }
  function publish(draft) {
    if (planned) {
      storage.textContent = planned.save(draft);
      return;
    }
    if (examStore.draftKey) storage.textContent = examStore.saveDraft(draft);
  }
  function restore(from, to) {
    if (!from.length || transaction) return;
    to.push(current);
    current = from.pop();
    typing = false;
    show(structuredClone(current));
    publish(current);
    historyButtons();
    render();
  }
  undo.onclick = () => restore(past, future);
  redo.onclick = () => restore(future, past);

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
    audioButton.hidden = !(examStore.authoringReady || (!examStore.local && examStore.draftKey));
    saveButton.disabled = !items.length && !settings.audioClips?.length;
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
    storage.textContent = examStore.note || examStore.location;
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
    if (revision == null || !questions.has(key)) return;
    const id = itemId(key, selection.paths);
    const existing = items.findIndex(item => item.id === id);
    if (existing >= 0) return move(existing, slot);
    items.splice(slot, 0, picked(key, revision, selection));
    update(slot);
  }

  $("question-list").addEventListener("dragstart", event => {
    const row = event.target.closest("[data-question-key]");
    if (!row?.draggable || $("exam-planner").hidden) return;
    event.dataTransfer.effectAllowed = "copy";
    event.dataTransfer.setData("application/x-peep-question", row.dataset.questionKey);
  });
  title.oninput = () => save(true);
  title.onblur = () => { typing = false; };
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
    if (bank()?.window && !await ready([{ key }])) return;
    if (key === selected && selection) insert(key, items.length, selection);
  };
  async function loadRefs(refs) {
    const source = bank(), paper = planned;
    if (source?.window && !await ready(refs)) throw new Error("Could not load these questions.");
    await include(refs);
    if (bank() !== source || paper !== planned) throw new Error("The library or exam changed.");
  }
  let collections;
  $("question-collections").onclick = $("collect-question").onclick = () => {
    collections = openCollections({ store: examStore, selected,
      async lookup(refs) {
        await loadRefs(refs);
        return refs.map(ref => questions.get(ref.origin ? match(ref).key : ref.key));
      },
      inspect(question) { inspect({ question, paths: [], key: question.key, revision: question.revision }); },
      append(questions) {
        const before = items.length, have = new Set(items.map(item => item.id));
        for (const { key, revision } of questions) {
          const id = itemId(key, []);
          if (have.has(id)) continue;
          have.add(id);
          items.push(resolve({ ...reference(key, revision, { paths: [] }), reading: undefined }));
        }
        if (items.length > before) update(before);
        return items.length - before;
      },
    });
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
      if (source?.window && !await ready(exam.refs)) throw new Error("The library could not be read in full.");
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
  open.onclick = async () => {
    if (bank()?.window && !await ready()) return;
    if (items.length) preview.open(title.value.trim(), items, renderItem, settings, planned?.sections, planned?.targets?.());
  };

  return {
    render,
    drag,
    async transaction(run) {
      if (transaction) return;
      const active = transaction = {};
      historyButtons();
      try { return await run(); }
      finally {
        if (transaction === active) {
          transaction = null;
          save();
        }
      }
    },
    async resolveRefs(refs) {
      const source = bank();
      await loadRefs(refs);
      const resolved = refs.map(resolve);
      await Promise.all(resolved.flatMap(item => [checking.get(item), item.question && paces.get(item.question.original ?? item.question.paper ?? item.key)]));
      if (bank() !== source) throw new Error("The library changed.");
      return resolved;
    },
    ratingsChanged() {
      balance.clear();
      balance.update(items);
    },
    choose(selection) {
      choice = selection;
      render();
    },
    openBank() {
      collections?.close();
      audio.close();
      preview.close();
      questions.clear();
      match = ref => ref;
      paces.clear();
      balance.clear();
      planned = selected = null;
      showDraft();
      resetHistory();
    },
    // Show a paper of a scheme of work, { draft, save(draft) → a note, sections(items)
    // → { at: section index per item, headings: titles by section or null }
    // or null for a single section }, or
    // with null the browser's own draft again.
    openPaper(paper) {
      collections?.close();
      audio.close();
      preview.close();
      planned = paper;
      if (paper) {
        show(paper.draft);
        storage.textContent = examStore.local ? examStore.note || examStore.location : "Saved in the scheme of work";
      } else showDraft();
      resetHistory();
      render();
    },
    items: () => items,
    // Pin the exact reading whose marks and demands the version builder used.
    referenceFor: ({ key, revision, paths = [], marks }) => reference(key, revision, { paths, marks }),
    // Put one question in the place of another: { key, paths, marks } as append takes.
    replace(index, { key, paths = [], marks }) {
      const revision = selectedRevision(key) ?? questions.get(key)?.revision;
      if (revision == null || !questions.has(key) || !items[index]) return;
      items[index] = picked(key, revision, { paths, ...(paths.length ? { marks } : {}) });
      update(index);
    },
    // Show a question of the exam in the preview, and take some out.
    select(index) { if (items[index]?.question) inspect(items[index]); },
    remove(indexes) {
      items = items.filter((_, index) => !indexes.includes(index));
      update();
    },
    // The questions in another order, given as their positions now.
    reorder(order) {
      if (order.length !== items.length) return;
      items = order.map(index => items[index]);
      update();
    },
    // chosen: [{ key, paths, marks, at }], paths and marks for parts of a question
    // only; at: the position now of the question to put it before, or none for the end.
    append(chosen) {
      const now = [...items], place = at => { const next = now[at]; return next ? items.indexOf(next) : items.length; };
      for (const { key, paths = [], marks, at } of chosen) {
        const revision = selectedRevision(key) ?? questions.get(key)?.revision, id = itemId(key, paths);
        if (revision != null && questions.has(key) && !items.some(item => item.id === id)) items.splice(place(at), 0, picked(key, revision, { paths, ...(paths.length ? { marks } : {}) }));
      }
      update(items.length - 1);
    },
    load(list) {
      questions = new Map(list.map(question => [question.key, question]));
      let matcher;
      match = ref => (matcher ??= referenceMatcher(questions))(ref);
      items = items.map(resolve);
      render();
    },
    select(id) {
      choice = null;
      $("exam-pick").hidden = true;
      selected = id;
      render();
    },
    close() { audio.close(); preview.close(); },
  };
}
