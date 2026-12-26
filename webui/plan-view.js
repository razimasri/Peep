// The Scheme of work page, and the open paper of a scheme in Assessments.
// A scheme says what is taught with what, in order, and holds the exams, class
// material and revision set along the way (teaching-plan.js). It is kept in this
// browser for each library, as the exam draft is, and can be saved to a file.
import { fileRefs, matchRefs, readRefs, readSettings } from "./exam-save.js";
import { saveFile } from "./exam-files.js";
import { paperTitle } from "./syllabus-projection.js";
import { pins, syllabusMark } from "./syllabus-marks.js";
import { boardValue } from "./question-hierarchy.js";
import { KINDS, SCOPES, cleanPlan, copyPlan, findPaper, coverTopics, inScope, isTest, likeness, makePaper, makePlan, makeSet, makeStep, makeTest, newId, paperName, papersOf,
  placeTopics, standingAt, stepName, suggest, syllabusOf, topicId, topicsAt, unitTopics, usage, wordingOf } from "./teaching-plan.js";
import { button, element, icon, syllabusLabel } from "./ui.js";

const $ = id => document.getElementById(id);
const FILE = "peep-scheme", VERSION = 2; // 2: tests across units, and the type of question a paper takes
const plural = (count, one, many = one + "s") => `${count.toLocaleString()} ${count === 1 ? one : many}`;
const choiceName = { choice: "Multiple choice", written: "Written" };
const likeName = like => like.type ? choiceName[like.type].toLowerCase() : `${like.code} Paper ${like.components.join(" or ")}`;
const topicName = ({ label, title }) => label && !title.startsWith(label) ? `${label} ${title}` : title;

// exam: the exam maker's openPaper, items and append. explorer: planChanged and listed.
export function createPlanView({ getBank, exam, explorer, openAssessments }) {
  const view = $("plan-body"), actions = $("plan-actions"), banner = $("exam-plan");
  let storageKey = null, store = { current: null, open: null, plans: [] }, problem = "", note = "";
  let questions = new Map(), unsaved = false; // unsaved: only this tab has the last change
  // What the library's tags say, for the syllabuses in `of`.
  let tags = null, reading = null;
  // Syllabus editions, and the content of those looked at, for one saved reading of the library.
  let editions = null, contents = new Map(), editionsOf = null;
  // The step whose topics are being chosen, and the parts of that list left open.
  let picking = null, pickEdition = null, addingSeries = null;
  const unfolded = new Set();

  // ---- Keeping the schemes ----
  function read() {
    if (!storageKey) return;
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      store = { current: saved?.current ?? null, open: saved?.open ?? null, plans: (Array.isArray(saved?.plans) ? saved.plans : []).map(cleanPlan) };
    } catch { problem = "The schemes kept in this browser could not be read."; }
  }
  // Another tab may have saved since: change what is stored now, not a copy.
  function change(edit) {
    if (!unsaved) read();
    const result = edit(store);
    if (storageKey) try { localStorage.setItem(storageKey, JSON.stringify(store)); note = ""; unsaved = false; }
    catch { unsaved = true; note = "This browser could not keep the last change. Save the scheme to a file."; }
    return result;
  }
  const current = () => store.plans.find(plan => plan.id === store.current) ?? store.plans[0] ?? null;
  const openPlace = () => { const plan = store.open && store.plans.find(({ id }) => id === store.open.plan), place = plan && findPaper(plan, store.open.paper); return place ? { plan, ...place } : null; };
  const editPlan = edit => change(({ plans }) => { const plan = plans.find(({ id }) => id === shown); return plan && edit(plan); });
  const editStep = (id, edit) => editPlan(plan => { const index = plan.steps.findIndex(step => step.id === id); return index >= 0 && edit(plan.steps[index], index, plan); });
  const editSet = (id, edit) => editPlan(plan => { for (const step of plan.steps) { const set = step.sets.find(set => set.id === id); if (set) return edit(set, step, plan); } });
  let shown = null;

  window.addEventListener("storage", event => {
    if (event.key !== storageKey || !storageKey) return;
    read();
    if (!$("plan-view").hidden && !view.contains(document.activeElement)) render();
  });

  // ---- What the library says ----
  // Tags are read once for a scheme's syllabuses, and again after a save when a
  // paper or the page is opened.
  async function readTags(plan) {
    const bank = getBank(), syllabuses = [...new Set(plan.steps.flatMap(step => step.topics.map(syllabusOf)))].sort();
    if (!syllabuses.length || !bank?.topicTags) return tags = null;
    const of = JSON.stringify(syllabuses), from = bank.loadedFile;
    if (tags?.bank === bank && tags.of === of && tags.from === from) return tags;
    if (reading?.bank === bank && reading.of === of && reading.from === from) return reading.work;
    const work = bank.topicTags(syllabuses.map(name => JSON.parse(name))).then(found => {
      if (getBank() === bank) tags = { bank, of, from, found };
      return tags;
    }, () => tags).finally(() => { if (reading?.work === work) reading = null; });
    reading = { bank, of, from, work };
    return work;
  }
  const topicsOf = plan => tags?.found ? placeTopics(plan, tags.found) : new Map();
  const idOf = key => Number(key.slice(6)); // "saved:<id>"

  // Mark every question for the open paper: how its topics stand by then, and
  // which other papers of the scheme have it.
  function annotate() {
    const place = openPlace();
    if (!place) { for (const question of questions.values()) delete question.plan; return; }
    const fits = likeness(place.paper.like, questions), topics = topicsOf(place.plan), uses = usage(place.plan, questions, place.paper.id);
    for (const question of questions.values())
      question.plan = { ...standingAt(topics.get(idOf(question.key)), place.index, isTest(place.step)), used: uses(question).map(paperName),
        ...(fits ? { fits: fits(question) } : {}) };
  }

  // ---- The open paper, in Assessments ----
  function bind() {
    const place = openPlace();
    if (!place) return exam.openPaper(null);
    const { plan, paper } = place;
    exam.openPaper({
      draft: paper,
      save: draft => change(({ plans }) => {
        const at = plans.find(({ id }) => id === plan.id), found = at && findPaper(at, paper.id);
        if (!found) return "This paper is no longer in the scheme. Save it to a file to keep it.";
        Object.assign(found.paper, { title: draft.title, refs: draft.refs, settings: { ...draft.settings } });
        return "Saved in the scheme of work";
      }) + (note ? ` · ${note}` : ""),
    });
  }
  async function openPaper(plan, id) {
    message = "";
    change(store => { store.open = { plan: plan.id, paper: id }; });
    annotate();
    bind();
    openAssessments();
    const bank = getBank();
    await readTags(plan);
    if (bank !== getBank() || store.open?.paper !== id) return;
    annotate();
    const { set, paper } = openPlace(), scope = set.scope === "step" ? ["now"] : ["now", "earlier"];
    const known = [...questions.values()].some(question => scope.includes(question.plan.taught));
    const like = paper.like && [...questions.values()].some(question => question.plan.fits && (!known || scope.includes(question.plan.taught)));
    if (paper.like && !like) message = `No ${likeName(paper.like)} question on these topics is known, so the list shows every type.`;
    explorer.planChanged({ reuse: ["no"], ...(known ? { taught: scope } : {}), ...(like ? { fits: ["yes"] } : {}) });
    drawBanner(exam.items());
  }
  function leave() {
    change(store => { store.open = null; });
    annotate();
    bind();
    explorer.planChanged({});
    drawBanner([]);
  }

  function drawBanner(items) {
    const place = openPlace();
    banner.hidden = !place;
    if (!place) return banner.replaceChildren();
    const { plan, step, set, paper } = place, where = element("a", `${plan.title || "Scheme of work"} · ${paperName(place)}`);
    where.href = "#plan";
    const aim = [paper.marks && `${paper.marks} marks`, paper.minutes && `${paper.minutes} min`].filter(Boolean).join(" in ");
    const facts = element("span", `Covers ${isTest(step) ? "the topics of this test" : SCOPES[set.scope]}${paper.like ? ` · takes ${likeName(paper.like)} questions` : ""}${aim ? ` · aim: ${aim}` : ""}`, "muted");
    const count = element("input"), label = element("label", "Questions "), add = button("Suggest from the list", () => {
      const chosen = exam.items().map(item => item.question).filter(Boolean), have = new Set(chosen.map(({ key }) => key));
      const candidates = explorer.listed().filter(question => question.plan && !have.has(question.key) && !question.plan.used.length &&
        question.revision != null && inScope(question.plan.taught, set.scope));
      const picked = suggest(candidates, { count: Math.min(100, Math.max(1, Number(count.value) || 1)), kind: set.kind, chosen });
      message = !picked.length ? "No unused question in the list is tagged with these topics. Widen the list, or add questions by hand."
        : `Added ${plural(picked.length, "question")}${picked.length < count.value ? ", the most this list can give" : ""}, spread over ${plural(new Set(picked.flatMap(question => question.plan.topics)).size, "topic")}. Remove or replace any of them.`;
      if (picked.length) exam.append(picked.map(({ key }) => key));
      else drawBanner(exam.items());
    });
    count.type = "number"; count.min = 1; count.max = 100; count.value = banner.querySelector("input")?.value ?? 10;
    label.append(count);
    add.title = "Adds unused questions from the list above, spread evenly over the topics taught. Filter the list first to choose their type or syllabus.";
    const said = element("span", message, "plan-said");
    said.setAttribute("role", "status");
    const close = button("Leave this paper", leave);
    close.title = "Go back to the exam that belongs to no scheme. This paper stays in the scheme.";
    const warnings = element("div", "", "plan-warnings");
    const named = (test, words) => { const found = items.flatMap((item, index) => item.question?.plan && test(item.question.plan) ? [`Q${index + 1} (${words(item.question.plan)})`] : []);
      return found.slice(0, 6).join(", ") + (found.length > 6 ? ` and ${found.length - 6} more` : ""); };
    const reused = named(plan => plan.used.length, plan => plan.used.join("; ")), early = named(plan => plan.missing.length && plan.taught === "later", plan => plan.missing.join(", "));
    const left = isTest(step) && named(plan => plan.taught === "earlier", () => "left out of this test");
    if (left) warnings.append(element("p", `On topics this test leaves out: ${left.replaceAll(" (left out of this test)", "")}`));
    if (reused) warnings.append(element("p", `Also used elsewhere: ${reused}`));
    if (early) warnings.append(element("p", `Not taught by then: ${early}`));
    banner.replaceChildren(icon("plan"), where, facts, label, add, close, said, ...(warnings.childElementCount ? [warnings] : []));
  }
  // What the banner was drawn for, and what the last suggestion did.
  let bannerFor = null, message = "";
  function paperChanged(items) {
    const next = JSON.stringify([store.open, items.map(item => [item.id, item.question?.plan?.taught, item.question?.plan?.used])]);
    if (next === bannerFor) return;
    bannerFor = next;
    drawBanner(items);
    message = "";
  }

  // ---- The page ----
  async function readEditions() {
    const bank = getBank();
    if (!bank?.syllabusEditions || editionsOf?.bank === bank && editionsOf.from === bank.loadedFile) return;
    editionsOf = { bank, from: bank.loadedFile };
    const found = await bank.syllabusEditions();
    if (getBank() !== bank) return;
    if (editions?.reading !== found.reading || editions.bank !== bank) contents = new Map();
    editions = { bank, reading: found.reading, list: found.editions.filter(({ topics }) => topics) };
  }
  // An edition's headings, in order: { id, key, label, title, above, below }.
  async function contentOf(edition) {
    if (contents.has(edition.id)) return contents.get(edition.id);
    const { nodes, makeup } = await getBank().syllabusEdition({ editions: [edition.id] });
    const headings = new Map(nodes.filter(node => node.address && node.facet === "content" && ["discipline", "topic"].includes(node.kind) && !node.withdrawn)
      .map(({ id, parent, address, label, title }) => [id, { key: address, label: label ?? "", title, parent, below: [] }]));
    const roots = [];
    for (const heading of headings.values()) { heading.above = headings.get(heading.parent) ?? null; (heading.above?.below ?? roots).push(heading); }
    const content = { edition, roots, headings: [...headings.values()], makeup };
    contents.set(edition.id, content);
    return content;
  }
  const editionName = edition => `${syllabusLabel(edition.board, edition.code, edition.title)} (${edition.last && edition.last !== edition.first ? `${edition.first}–${edition.last}` : `from ${edition.first}`})`;
  const editionOf = topic => editions?.list.find(({ board, code, first }) => board === topic.board && code === topic.code && first === topic.first);
  const usedEditions = plan => [...new Set(plan.steps.flatMap(step => step.topics.map(editionOf)))].filter(Boolean);

  let drawing = 0;
  // Read what the page needs, then draw it; what is known already is drawn at once.
  async function open() {
    const run = ++drawing;
    read();
    shown = current()?.id ?? null;
    render();
    try {
      await readEditions();
      const plan = current();
      if (plan) await Promise.all([readTags(plan), ...usedEditions(plan).map(contentOf)]);
    } catch (cause) { note = `The saved syllabuses could not be read: ${cause.message}`; }
    if (run === drawing && !$("plan-view").hidden && !typing()) render();
  }
  const typing = () => view.contains(document.activeElement) && document.activeElement.matches('input[type="text"]');

  function field(value, label, save, className = "") {
    const input = element("input", "", className);
    input.type = "text"; input.value = value; input.placeholder = label; input.maxLength = 160;
    input.setAttribute("aria-label", label);
    input.oninput = () => save(input.value);
    return input;
  }
  function select(options, value, label, save) {
    const node = element("select");
    for (const [key, name] of options) node.append(new Option(name, key, false, key === value));
    node.setAttribute("aria-label", label);
    node.onchange = () => { save(node.value); render(); };
    return node;
  }
  function act(label, run, title, focus) {
    const node = button(label, async () => { await run(); render(); });
    if (title) { node.title = title; node.setAttribute("aria-label", title); }
    node.dataset.focus = focus ?? title ?? label;
    return node;
  }
  const small = node => { node.classList.add("plan-small"); return node; };
  const questionCount = papers => papers.reduce((sum, paper) => sum + paper.refs.length, 0);
  const agree = (count, what) => !count || confirm(`Remove ${what}? ${plural(count, "chosen question")} will be lost from the scheme.`);

  function render() {
    const plan = store.plans.find(({ id }) => id === shown) ?? current(), focus = document.activeElement?.dataset?.focus, inside = view.contains(document.activeElement);
    shown = plan?.id ?? null;
    const lists = [...view.querySelectorAll("[data-scroll]")].map(node => [node.dataset.scroll, node.scrollTop]);
    drawActions(plan);
    const notices = [problem, note].filter(Boolean).map(text => element("p", text, "notice"));
    if (!plan) {
      const empty = element("div", "", "empty-state");
      empty.append(element("p", "Set out what you teach, unit by unit. Then make exams, class material and revision from what has been taught, without using a question twice by accident."),
        act("New scheme", create));
      view.replaceChildren(...notices, empty);
      return;
    }
    const topics = topicsOf(plan), steps = element("ol", "", "plan-steps");
    plan.steps.forEach((step, index) => steps.append(drawStep(plan, step, index, topics)));
    const more = element("div", "", "plan-add");
    more.append(act("Add a unit", () => editPlan(plan => { plan.steps.push(makeStep(`Unit ${plan.steps.filter(step => !isTest(step)).length + 1}`)); })),
      act("Add a test on several units", () => editPlan(plan => {
        const test = makeTest(plan.steps.some(isTest) ? "Test" : "End-of-year test", plan);
        plan.steps.push(test);
        addingSeries = test.id;
      }), "Add a test that covers whole units, such as an end-of-year exam"));
    const title = field(plan.title, "Name of the scheme, such as Year 10 Science", value => { editPlan(plan => { plan.title = value; }); }, "plan-title");
    view.replaceChildren(...notices, title, steps, more, ...drawCheck(plan), element("p", storageKey
      ? "Kept in this browser. Save it to a file to keep a copy or move it." : "This library was opened without a place to keep schemes. Save to a file before you close this tab.", "muted"));
    for (const [name, top] of lists) { const node = view.querySelector(`[data-scroll="${CSS.escape(name)}"]`); if (node) node.scrollTop = top; }
    if (inside && focus) view.querySelector(`[data-focus="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
  }

  function create() { change(store => { const plan = makePlan(""); store.plans.push(plan); store.current = shown = plan.id; }); picking = null; }
  function drawActions(plan) {
    const picker = element("input");
    picker.type = "file"; picker.accept = ".json,application/json"; picker.hidden = true;
    picker.onchange = async () => {
      const [file] = picker.files, key = storageKey, bank = getBank();
      if (!file) return;
      try {
        const opened = JSON.parse(await file.text());
        if (opened?.format !== FILE) throw new Error("This is not a scheme of work saved by Peep.");
        if (!(opened.version <= VERSION)) throw new Error("This scheme was saved by a newer version of Peep.");
        if (key !== storageKey || bank !== getBank()) return;
        const plan = cleanPlan(opened.plan);
        plan.id = newId();
        for (const { paper } of papersOf(plan)) { paper.refs = matchRefs(readRefs(paper.refs), questions); paper.settings &&= readSettings(paper.settings); }
        const missing = [...papersOf(plan)].flatMap(({ paper }) => paper.refs).filter(ref => !questions.has(ref.key)).length;
        change(store => { store.plans.push(plan); store.current = shown = plan.id; });
        if (missing) note = `${plural(missing, "question")} of ${file.name} ${missing === 1 ? "is" : "are"} not in this library.`;
        await open();
      } catch (error) { note = `Could not open ${file.name}. ${error instanceof SyntaxError ? "This is not a scheme of work saved by Peep." : error.message}`; render(); }
    };
    const pickFile = button("Open file…", () => picker.click());
    const others = store.plans.length > 1 ? [select(store.plans.map(({ id, title }, index) => [id, title || `Untitled scheme ${index + 1}`]), plan.id, "Scheme shown",
      id => { change(store => { store.current = shown = id; }); picking = addingSeries = null; void open(); })] : [];
    actions.replaceChildren(...others, act("New scheme", create), pickFile, picker, ...(plan ? [
      button("Save to file", () => {
        const copy = structuredClone(plan);
        for (const { paper } of papersOf(copy)) paper.refs = fileRefs(paper.refs.map(ref => ({ ...ref, question: questions.get(ref.key), source: questions.get(ref.key)?.name })));
        saveFile(new Blob([JSON.stringify({ format: FILE, version: VERSION, plan: copy }, null, 2)], { type: "application/json" }), plan.title || "Scheme of work", "peep-scheme.json");
      }),
      act("Copy without questions", () => change(store => { const copy = copyPlan(store.plans.find(({ id }) => id === plan.id)); store.plans.push(copy); store.current = shown = copy.id; }), "Copy the units and papers, without their questions, for another year or class"),
      act("Delete", () => {
        if (!confirm(`Delete ${plan.title || "this scheme"} and everything in it? Save it to a file first if you may want it again.`)) return;
        const wasOpen = store.open?.plan === plan.id;
        change(store => { store.plans = store.plans.filter(({ id }) => id !== plan.id); store.current = store.plans[0]?.id ?? null; if (wasOpen) store.open = null; });
        shown = store.current;
        if (wasOpen) closed();
      }, "Delete this scheme"),
    ] : []));
  }
  // The open paper went with what was removed: Assessments shows its own draft again.
  function closed() { annotate(); bind(); explorer.planChanged({}); drawBanner([]); }
  const closeIfGone = () => { if (store.open && !openPlace()) { change(store => { store.open = null; }); closed(); } };

  function drawStep(plan, step, index, topics) {
    const test = isTest(step), name = stepName(plan, step), item = element("li", "", test ? "plan-step plan-test" : "plan-step"), head = element("div", "", "plan-step-head"), last = plan.steps.length - 1;
    const shift = by => () => editStep(step.id, (_, at, plan) => { const [moved] = plan.steps.splice(at, 1); plan.steps.splice(at + by, 0, moved); });
    const up = small(act("↑", shift(-1), `${test ? "Move" : "Teach"} ${name} earlier`)), down = small(act("↓", shift(1), `${test ? "Move" : "Teach"} ${name} later`));
    up.disabled = !index; down.disabled = index === last;
    head.append(element("span", test ? "Test" : String(plan.steps.slice(0, index + 1).filter(step => !isTest(step)).length), "plan-number"),
      field(step.title, test ? "Name of the test" : "Name of the unit", value => { editStep(step.id, step => { step.title = value; }); }, "plan-step-title"),
      field(step.when, "When (optional), such as Term 1, weeks 1–4", value => { editStep(step.id, step => { step.when = value; }); }, "plan-when"), up, down,
      small(act("×", () => {
        if (!agree(questionCount(step.sets.flatMap(({ papers }) => papers)), name)) return;
        editPlan(plan => {
          plan.steps = plan.steps.filter(({ id }) => id !== step.id);
          for (const test of plan.steps.filter(isTest)) test.units = test.units.filter(id => id !== step.id);
        });
        closeIfGone();
      }, `Remove ${name}`)));
    const covered = topicsAt(plan, step), chips = element("div", "", "plan-topics"), several = new Set(plan.steps.flatMap(step => step.topics.map(syllabusOf))).size > 1;
    for (const topic of covered) {
      const chip = element("span", `${several ? topic.code + " " : ""}${topicName(topic)}`, "plan-topic"), before = !test && plan.steps.slice(0, index).find(step => !isTest(step) && step.topics.some(other => topicId(other) === topicId(topic)));
      if (before) chip.append(element("small", `again, after ${stepName(plan, before)}`));
      if (test && step.topics.includes(topic)) chip.append(element("small", "added"));
      chip.append(small(act("×", () => editStep(step.id, (step, at, plan) => coverTopics(plan, step, topicsAt(plan, step).filter(other => topicId(other) !== topicId(topic)))), `${test ? "Leave out" : "Remove"} ${topicName(topic)}`)));
      chips.append(chip);
    }
    for (const topic of test ? unitTopics(plan, step).filter(topic => step.without.includes(topicId(topic))) : []) {
      const chip = element("span", `${several ? topic.code + " " : ""}${topicName(topic)}`, "plan-topic plan-without");
      chip.append(small(act("Put back", () => editStep(step.id, step => { step.without = step.without.filter(id => id !== topicId(topic)); }), `Put back ${topicName(topic)}`)));
      chips.append(chip);
    }
    const choose = act(picking === step.id ? "Done choosing" : covered.length ? "Change topics…" : "Choose topics…", () => { picking = picking === step.id ? null : step.id; }, "", `topics:${step.id}`);
    choose.setAttribute("aria-expanded", String(picking === step.id));
    chips.append(choose);
    item.append(head, ...(test ? [drawUnits(plan, step, index), drawTopics(step, covered, chips)] : [chips]));
    if (picking === step.id) item.append(drawPicker(plan, step));
    for (const set of step.sets) item.append(drawSet(plan, step, set, index, topics));
    const add = element("div", "", "plan-add");
    add.append(element("span", test ? "For this test, add" : "After this unit, add", "muted"),
      act("Class material", () => addSet(step, "class", "Worksheet"), "", `class:${step.id}`), act("Revision", () => addSet(step, "revision", "Revision"), "", `revision:${step.id}`),
      act(test ? "Exam papers…" : "Exam series…", () => { addingSeries = addingSeries === step.id ? null : step.id; }, "", `series:${step.id}`));
    item.append(add);
    if (addingSeries === step.id) item.append(drawSeriesForm(plan, step));
    return item;
  }
  // The units a test covers: those before it, and any chosen that now come later.
  function drawUnits(plan, step, index) {
    const row = element("div", "", "plan-units");
    row.append(element("span", "Covers", "muted"));
    plan.steps.forEach((unit, at) => {
      const chosen = step.units.includes(unit.id);
      if (isTest(unit) || at > index && !chosen) return;
      const label = element("label", "", "check"), check = element("input");
      check.type = "checkbox"; check.checked = chosen; check.dataset.focus = `unit:${step.id}:${unit.id}`;
      check.onchange = () => {
        editStep(step.id, step => { step.units = step.units.filter(id => id !== unit.id); if (check.checked) step.units.push(unit.id); });
        render();
        void readTags(current()).then(() => { if (!$("plan-view").hidden && !typing()) render(); });
      };
      label.append(check, stepName(plan, unit));
      if (at > index) label.append(element("small", "taught after this test"));
      row.append(label);
    });
    if (row.childElementCount === 1) row.append(element("span", "No unit comes before this test yet."));
    return row;
  }
  // A test can cover many topics: folded, with what was changed from its units.
  function drawTopics(step, covered, chips) {
    const fold = element("details"), added = covered.filter(topic => step.topics.includes(topic)).length, id = "topics:" + step.id;
    const left = covered.length - added, out = unitTopics(store.plans.find(({ id }) => id === shown), step).length - left;
    fold.append(element("summary", [`${plural(covered.length, "topic")}`, out && `${out} left out`, added && `${added} added`].filter(Boolean).join(" · ")), chips);
    fold.open = unfolded.has(id) || picking === step.id;
    fold.ontoggle = () => { if (fold.open) unfolded.add(id); else unfolded.delete(id); };
    return fold;
  }
  const addSet = (step, kind, title, papers = [makePaper(title)]) => editStep(step.id, step => {
    const same = step.sets.filter(set => set.kind === kind).length, name = same && title ? `${title} ${same + 1}` : title;
    if (papers.length === 1 && papers[0].title === title) papers[0].title = name;
    step.sets.push(makeSet(kind, name, papers));
  });

  // The topics of one edition with a box each. A ticked topic holds all below it;
  // clearing one of those leaves its neighbours ticked.
  function drawPicker(plan, step) {
    const box = element("div", "", "plan-picker");
    if (!editions) { box.append(element("p", "Reading saved syllabuses…", "muted")); return box; }
    if (!editions.list.length) { box.append(element("p", "No saved syllabus has topics yet. Add one under Syllabuses.")); return box; }
    const pinned = edition => pins.has(syllabusMark(boardValue(edition.board, edition.qualification), edition.code));
    const covered = topicsAt(plan, step), latest = covered.at(-1) ?? plan.steps.findLast(step => step.topics.length)?.topics.at(-1);
    const list = [...editions.list].sort((a, b) => pinned(b) - pinned(a));
    const edition = list.find(({ id }) => id === pickEdition) ?? (latest && editionOf(latest)) ?? list[0], content = contents.get(edition.id);
    const chooser = element("label", "Syllabus ");
    chooser.append(select(list.map(edition => [String(edition.id), editionName(edition)]), String(edition.id), "Syllabus", id => { pickEdition = Number(id); }));
    box.append(chooser);
    if (!content) {
      box.append(element("p", "Reading its topics…", "muted"));
      contentOf(edition).then(() => { if (picking === step.id && !$("plan-view").hidden && !typing()) render(); }, cause => { note = `The topics could not be read: ${cause.message}`; picking = null; render(); });
      return box;
    }
    const asTopic = ({ key, label, title }) => ({ board: edition.board, code: edition.code, first: edition.first, key, label, title });
    const here = new Set(covered.map(topicId)), elsewhere = new Map();
    plan.steps.forEach(other => { if (other.id !== step.id && !isTest(other)) for (const topic of other.topics) elsewhere.set(topicId(topic), [...(elsewhere.get(topicId(topic)) ?? []), stepName(plan, other)]); });
    const under = heading => [heading, ...heading.below.flatMap(under)];
    const branch = (headings, held) => {
      const rows = element("ul");
      for (const heading of headings) {
        const id = topicId(asTopic(heading)), row = element("li"), label = element("label", "", "check"), check = element("input"), places = elsewhere.get(id);
        check.type = "checkbox"; check.checked = held || here.has(id); check.dataset.focus = "pick:" + id;
        check.onchange = () => {
          editStep(step.id, (step, at, plan) => {
            const inside = new Set(under(heading).map(each => topicId(asTopic(each))));
            let topics = topicsAt(plan, step).filter(topic => !inside.has(topicId(topic)));
            if (check.checked) topics.push(asTopic(heading));
            else {
              // A heading above that holds it gives way to the rest of what it holds.
              const path = [heading], holds = each => topics.some(topic => topicId(topic) === topicId(asTopic(each)));
              while (path.at(-1).above) path.push(path.at(-1).above);
              const top = path.findLastIndex(holds);
              if (top > 0) {
                const opened = path.slice(1, top + 1), gone = new Set(opened.map(each => topicId(asTopic(each))));
                topics = topics.filter(topic => !gone.has(topicId(topic)));
                for (const each of opened.flatMap(({ below }) => below)) if (!path.includes(each) && !holds(each)) topics.push(asTopic(each));
              }
            }
            const order = new Map(content.headings.map((each, index) => [topicId(asTopic(each)), index]));
            const mine = topics.filter(topic => order.has(topicId(topic))).sort((a, b) => order.get(topicId(a)) - order.get(topicId(b)));
            coverTopics(plan, step, [...topics.filter(topic => !order.has(topicId(topic))), ...mine]);
          });
          render();
          void readTags(current()).then(() => { if (!$("plan-view").hidden && !typing()) render(); });
        };
        label.append(check, topicName(heading));
        if (places) label.append(element("small", places.join(", ")));
        if (heading.below.length) {
          const fold = element("details"), summary = element("summary");
          fold.open = unfolded.has(id) || !heading.above;
          fold.ontoggle = () => { if (fold.open) unfolded.add(id); else unfolded.delete(id); };
          summary.append(label);
          fold.append(summary, branch(heading.below, held || here.has(id)));
          row.append(fold);
        } else row.append(label);
        rows.append(row);
      }
      return rows;
    };
    const tree = element("div", "", "plan-picker-tree");
    tree.dataset.scroll = `picker:${edition.id}`;
    tree.append(branch(content.roots, false));
    box.append(tree);
    return box;
  }

  // Papers for a new exam series: one blank paper, or those a syllabus route takes.
  function drawSeriesForm(plan, step) {
    const form = element("div", "", "plan-picker"), choices = [{ name: "One blank paper", papers: () => [makePaper("Paper 1")] }];
    for (const edition of usedEditions(plan)) {
      const makeup = contents.get(edition.id)?.makeup;
      if (!makeup) continue;
      const top = makeup.components.filter(({ parent }) => parent == null);
      const paper = parts => makePaper(parts.map(paperTitle).join(" or "), { marks: parts.every(({ marks }) => marks === parts[0].marks) ? parts[0].marks : null,
        minutes: parts.every(({ duration }) => duration === parts[0].duration) ? parts[0].duration : null,
        like: { board: edition.board, code: edition.code, components: parts.map(({ code }) => code) } });
      const routes = makeup.routes.length ? makeup.routes : top.length ? [{ title: "all papers", members: top.map(({ code }) => ({ code })) }] : [];
      for (const route of routes) {
        const groups = new Map();
        for (const { code, group } of route.members) { const part = top.find(component => component.code === code); if (part) groups.set(group || code, [...(groups.get(group || code) ?? []), part]); }
        if (groups.size) choices.push({ name: `${syllabusLabel(edition.board, edition.code, edition.title)}: ${route.title} (${plural(groups.size, "paper")})`, papers: () => [...groups.values()].map(paper) });
      }
    }
    const title = element("input"), papers = element("select"), name = element("label", "Name "), made = element("label", "Papers ");
    title.type = "text"; title.value = isTest(step) ? "Exam papers" : "End-of-unit exam"; title.maxLength = 160;
    choices.forEach((choice, index) => papers.append(new Option(choice.name, index)));
    name.append(title); made.append(papers);
    form.append(name, made, act(isTest(step) ? "Add papers" : "Add series", () => { addSet(step, "series", title.value.trim() || "Exam", choices[papers.value].papers()); addingSeries = null; }), act("Cancel", () => { addingSeries = null; }));
    return form;
  }

  // The type of question a paper takes: any, a format, or like a paper of a
  // syllabus the scheme uses. Only the list and what is suggested follow it.
  function drawLike(plan, set, paper) {
    const options = new Map([["", "Any type"], ...Object.entries(choiceName).map(([type, name]) => [JSON.stringify({ type }), name])]);
    for (const edition of usedEditions(plan)) for (const part of contents.get(edition.id)?.makeup?.components.filter(({ parent }) => parent == null) ?? [])
      options.set(JSON.stringify({ board: edition.board, code: edition.code, components: [part.code] }), `Like ${edition.code} ${paperTitle(part)}`);
    const own = paper.like ? JSON.stringify(paper.like) : "";
    if (!options.has(own)) options.set(own, `Like ${likeName(paper.like)}`);
    const label = element("label", "Questions ", "muted");
    label.append(select([...options], own, `Type of question for ${paper.title || "this paper"}`, value => { editSet(set.id, set => { set.papers.find(({ id }) => id === paper.id).like = value ? JSON.parse(value) : null; }); }));
    return label;
  }

  function drawSet(plan, step, set, index, topics) {
    const test = isTest(step), box = element("section", "", "plan-set"), head = element("div", "", "plan-set-head");
    head.append(element("strong", KINDS[set.kind].name), field(set.title, "Name", value => { editSet(set.id, set => { if (set.papers.length === 1 && set.papers[0].title === set.title) set.papers[0].title = value; set.title = value; }); }));
    const covers = element("label", "Covers ", "muted");
    covers.append(select(Object.entries(SCOPES), set.scope, "What it covers", scope => { editSet(set.id, set => { set.scope = scope; }); }));
    const after = element("label", test ? "For " : "After ", "muted");
    after.append(select(plan.steps.map(step => [step.id, stepName(plan, step)]), step.id, "Which unit it follows, or which test it is for", to => {
      editSet(set.id, (set, from, plan) => { const into = plan.steps.find(({ id }) => id === to);
        from.sets.splice(from.sets.indexOf(set), 1); into.sets.push(set);
        if (isTest(into) || isTest(from)) set.scope = isTest(into) ? "step" : KINDS[set.kind].scope;
      });
    }));
    head.append(...(test ? [] : [covers]), after, small(act("×", () => {
      if (!agree(questionCount(set.papers), set.title || "this")) return;
      editSet(set.id, (set, step) => { step.sets.splice(step.sets.indexOf(set), 1); });
      closeIfGone();
    }, `Remove ${set.title || KINDS[set.kind].name}`)));
    const rows = element("ul", "", "plan-papers"), inPlan = new Set((set.scope === "step" ? [step] : plan.steps.slice(0, index + 1).filter(step => !isTest(step))).flatMap(step => topicsAt(plan, step).map(topicId)));
    for (const paper of set.papers) {
      const row = element("li"), found = paper.refs.map(ref => questions.get(ref.key)).filter(Boolean);
      if (set.papers.length > 1 || set.kind === "series") row.append(field(paper.title, "Name of the paper", value => { editSet(set.id, set => { set.papers.find(({ id }) => id === paper.id).title = value; }); }));
      const stands = found.map(question => standingAt(topics.get(idOf(question.key)), index, test)), covered = new Set(stands.flatMap(({ topics }) => topics).filter(id => inPlan.has(id)));
      const uses = usage(plan, questions, paper.id), again = found.filter(question => uses(question).length).length, early = stands.filter(({ taught }) => taught === "later").length, unknown = stands.filter(({ taught }) => taught === "unknown").length;
      const facts = [paper.refs.length ? plural(paper.refs.length, "question") : "No questions yet", paper.marks && `aim ${paper.marks} marks`, paper.minutes && `${paper.minutes} min`,
        paper.refs.length && inPlan.size && `${covered.size} of ${plural(inPlan.size, "topic")}`, unknown && `topics not known for ${unknown}`].filter(Boolean).join(" · ");
      row.append(element("span", facts, "muted"));
      const warn = [again && `${again} also used elsewhere`, early && `${early} with topics not taught by then`, test && stands.some(({ taught }) => taught === "earlier") && `${stands.filter(({ taught }) => taught === "earlier").length} on topics this test leaves out`, paper.refs.length > found.length && questions.size && `${paper.refs.length - found.length} not in this library`].filter(Boolean).join(" · ");
      if (warn) row.append(element("span", warn, "plan-warning"));
      const openIt = button(paper.refs.length ? "Open" : "Choose questions", () => void openPaper(store.plans.find(({ id }) => id === plan.id), paper.id));
      row.append(drawLike(plan, set, paper), openIt);
      if (set.papers.length > 1) row.append(small(act("×", () => {
        if (!agree(paper.refs.length, paper.title || "this paper")) return;
        editSet(set.id, set => { set.papers = set.papers.filter(({ id }) => id !== paper.id); });
        closeIfGone();
      }, `Remove ${paper.title || "this paper"}`)));
      rows.append(row);
    }
    box.append(head, rows);
    if (set.kind === "series") box.append(small(act("Add a paper", () => editSet(set.id, set => { set.papers.push(makePaper(`Paper ${set.papers.length + 1}`)); }), "", `paper:${set.id}`)));
    return box;
  }

  // The whole scheme: questions used more than once, and topics in no unit.
  function drawCheck(plan) {
    const blocks = [], places = [...papersOf(plan)], uses = usage(plan, questions), seen = new Set(), repeats = [];
    for (const { paper } of places) for (const ref of paper.refs) {
      const question = questions.get(ref.key), mark = question ? wordingOf(question) ?? ref.key : null;
      if (!question || seen.has(mark)) continue;
      seen.add(mark);
      const where = uses(question);
      if (where.length > 1) repeats.push([question, where]);
    }
    if (places.some(({ paper }) => paper.refs.length)) {
      const list = element("ul");
      for (const [question, where] of repeats) list.append(element("li", `Question ${question.label}, ${question.name || "source unknown"}: ${where.map(paperName).join("; ")}`));
      blocks.push(element("h2", "Questions used more than once"), repeats.length ? list : element("p", "None. The same wording in another paper counts too."));
    }
    const placed = new Set(plan.steps.filter(step => !isTest(step)).flatMap(step => step.topics.map(topicId)));
    for (const edition of usedEditions(plan)) {
      const content = contents.get(edition.id);
      if (!content) continue;
      const isPlaced = heading => heading && (placed.has(topicId({ ...edition, key: heading.key })) || isPlaced(heading.above));
      const left = content.headings.filter(heading => !heading.below.length && !isPlaced(heading));
      const fold = element("details", "", "plan-left"), list = element("ul");
      fold.append(element("summary", left.length ? `${plural(left.length, "topic")} of ${editionName(edition)} in no unit yet` : `Every topic of ${editionName(edition)} is in a unit`));
      for (const heading of left) list.append(element("li", topicName(heading)));
      if (left.length) fold.append(list);
      blocks.push(fold);
    }
    return blocks;
  }

  return {
    open, paperChanged,
    openBank(id) {
      storageKey = id ? "peep:schemes:" + id : null;
      store = { current: null, open: null, plans: [] };
      problem = note = "";
      unsaved = false;
      questions = new Map();
      tags = reading = editions = editionsOf = picking = pickEdition = addingSeries = bannerFor = shown = null;
      contents = new Map();
      read();
      if (openPlace()) bind();
      drawBanner([]);
    },
    // The library's questions, on every load of the list and before it is shown.
    load(list) {
      questions = new Map(list.map(question => [question.key, question]));
      annotate();
      const place = openPlace();
      if (place && !tags) void readTags(place.plan).then(found => { if (found) { annotate(); explorer.planChanged(); drawBanner(exam.items()); } });
      if (!$("plan-view").hidden) void open();
    },
    // Assessments is shown: the scheme may have changed since.
    enter() {
      if (!openPlace()) return;
      annotate();
      explorer.planChanged();
    },
  };
}
