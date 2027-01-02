// The Scheme of work page, and the open paper of a scheme in Assessments.
// A scheme says what is taught with what, in order, and holds the exams, class
// material and revision set along the way (teaching-plan.js). It is kept in this
// browser for each library, as the exam draft is, and can be saved to a file.
import { TASKS, tasksOf, taskLabel } from "./question-tasks.js";
import { compareExams, coverageMatrix } from "./exam-coverage.js";
import { parallelPapers, pacePreference, structureOf } from "./exam-generation.js";
import { DIMENSIONS, FOLLOW, aimsOf, blend, cleanMix, groupFinder, redistribute, sharesOf } from "./exam-mix.js";
import { fileRefs, matchRefs, readRefs, readSettings } from "./exam-save.js";
import { saveFile } from "./exam-files.js";
import { partNames } from "./exam-parts.js";
import { paperTitle } from "./syllabus-projection.js";
import { pins, syllabusMark } from "./syllabus-marks.js";
import { boardValue } from "./question-hierarchy.js";
import { KINDS, SCOPES, cleanPlan, copyPlan, coverOf, filled, findPaper, coverTopics, inScope, isTest, likeness, makePaper, makePlan, makeSet, makeSingle, makeStep, makeTake, makeTest, marksAt, marksOf, newId, paperName, papersOf, sectionName, sectionsOf,
  onParts, outsideIn, outsideOf, partsThatFit, placeTopics, standingAt, stepName, syllabusOf, topicId, topicsAt, unitTopics, usage, wordingOf } from "./teaching-plan.js";
import { drawYear } from "./plan-year.js";
import { LEVEL_MIX, alternative, repeatedSkills, skillsOf, suggest, swapChoices } from "./question-choice.js";
import { duplicateIndex } from "./question-duplicates.js";
import { LEVELS, demandsOf, detailsOf } from "./question-demands.js";
import { mathElement } from "./math.js";
import { FLAGS } from "./browse-questions.js";
import { button, element, icon, syllabusLabel } from "./ui.js";

const $ = id => document.getElementById(id);
const FILE = "peep-scheme", VERSION = 7; // 7: task constraints and parallel versions. 6: the year view, and questions kept. 5: the sections of a paper, each with its own topics. 4: the make-up of a paper. 2: tests across units. 3: chosen points, and papers of several types of question
const plural = (count, one, many = one + "s") => `${count.toLocaleString()} ${count === 1 ? one : many}`;
const choiceName = { choice: "Multiple choice", written: "Written" };
const likeName = like => !like ? "any type" : like.type ? choiceName[like.type].toLowerCase() : `${like.code} Paper ${like.components.join(" or ")}`;
const takeName = ({ like, topics, task, taskMarks }) => likeName(like) + (task ? " · " + taskLabel({ type: task, marks: taskMarks }) : "") + (topics ? ` on ${short(topicName(topics[0]))}${topics.length > 1 ? ` and ${topics.length - 1} more` : ""}` : "");
const topicName = ({ label, title }) => label && !title.startsWith(label) ? `${label} ${title}` : title;
// A point's words keep LaTeX inside \(…\), which is typeset; elsewhere it is left out.
const typeset = words => words.split(/\\\(([\s\S]*?)\\\)/).map((part, index) => index % 2 ? mathElement(part) : part);
const short = given => { const words = given.replace(/\\\([\s\S]*?\\\)/g, "…"); return words.length > 70 ? words.slice(0, 68).trimEnd() + "…" : words; };
const timeText = minutes => `${minutes} minutes`; // as printed under Time allowed

// exam: the exam maker's openPaper, items and append. explorer: planChanged and listed.
// ready(): the questions a scheme can say anything of are loaded (load), or could
// not be. source(): what they and the tags were read from. tagsOf(syllabuses): topicTags.
export function createPlanView({ examStore, getBank, exam, explorer, include, openAssessments, ready, source, tagsOf }) {
  const view = $("plan-body"), actions = $("plan-actions"), banner = $("exam-plan");
  const { read, change } = examStore;
  // Guided mode asks for the kind of exam and its structure before its questions;
  // Classic shows the pages as they were. Kept for this browser.
  const start = $("exam-start");
  let started = false; // the exam in the planner was chosen from the first page
  const guided = () => { try { return localStorage.getItem("peep:mode") !== "classic"; } catch { return true; } };
  function modeSwitch() {
    const box = element("span", "", "mode-switch");
    box.setAttribute("role", "group"); box.setAttribute("aria-label", "How the pages are laid out");
    for (const [name, label, title] of [["guided", "Guided", "Asks what you are making and its structure first"], ["classic", "Classic", "Every control at once, as before"]]) {
      const each = button(label, () => { try { localStorage.setItem("peep:mode", name); } catch { /* this visit only is not kept */ } drawStart(); if (!$("plan-view").hidden) render(); drawBanner(exam.items()); });
      each.title = title; each.dataset.focus = "mode:" + name;
      each.setAttribute("aria-pressed", String(guided() === (name === "guided")));
      box.append(each);
    }
    return box;
  }
  const examName = plan => plan.title || "Untitled exam";
  const showPlan = id => { change(store => { store.current = id; }); shown = id; if ($("plan-view").hidden) location.hash = "#plan"; else void open(); };
  // The first page of Assessments: a test of a scheme of work, or a one-off exam.
  function drawStart() {
    const show = guided() && !openPlace() && !started && $("questions").classList.contains("planning");
    $("questions").classList.toggle("starting", show);
    start.hidden = !show;
    $("exam-mode").replaceChildren(modeSwitch());
    if (!show) return start.replaceChildren();
    read();
    const row = (name, facts, ...actions) => { const item = element("li"), words = element("span", name); words.append(element("small", facts)); item.append(words, ...actions); return item; };
    const factsOf = paper => [paper.refs.length ? plural(paper.refs.length, "question") : "no questions yet", marksOf(paper) && plural(marksOf(paper), "mark")].filter(Boolean).join(" · ");
    const schemes = examStore.schemes.plans.filter(plan => !plan.single), singles = examStore.schemes.plans.filter(plan => plan.single && !plan.template);
    const fromScheme = element("section", "", "start-card"), oneOff = element("section", "", "start-card"), cards = element("div", "", "start-cards");
    fromScheme.append(element("h3", "A test from your scheme of work"),
      element("p", "For tests, class material and revision that follow what you teach. Peep knows what has been taught by then and keeps a question from being used twice in the year.", "muted"));
    const toScheme = button(schemes.length ? "Open the scheme of work" : "Set up a scheme of work", () => showPlan(schemes.find(({ id }) => id === examStore.schemes.current)?.id ?? schemes[0]?.id ?? null));
    if (!singles.length || schemes.length) toScheme.classList.add("primary");
    fromScheme.append(toScheme);
    const papers = schemes.flatMap(plan => [...papersOf(plan)].map(place => ({ plan, ...place })));
    if (papers.length) {
      const list = element("ul");
      for (const place of papers.slice(0, 8)) list.append(row(`${place.plan.title || "Scheme of work"} · ${paperName(place)}`, factsOf(place.paper),
        small(button(place.paper.refs.length ? "Open" : "Choose questions", () => void openPaper(place.plan, place.paper.id)))));
      if (papers.length > 8) list.append(row(`and ${papers.length - 8} more`, "in the scheme of work"));
      fromScheme.append(list);
    }
    oneOff.append(element("h3", "A one-off exam"),
      element("p", "For an exam that stands alone. Choose its topics and structure, then pick questions. You can avoid questions from other saved exams.", "muted"));
    const begin = button("Start a one-off exam", () => { const plan = makeSingle(); change(store => { store.plans.push(plan); }); picking = plan.steps[0].id; showPlan(plan.id); });
    if (!schemes.length && singles.length) begin.classList.add("primary");
    oneOff.append(begin);
    const templates = examStore.schemes.plans.filter(plan => plan.template);
    if (templates.length) {
      const library = element("details"), list = element("ul");
      library.append(element("summary", `Exam templates (${templates.length})`), list);
      for (const template of templates) {
        const paper = template.steps[0]?.sets[0]?.papers[0];
        if (paper) list.append(row(examName(template), [plural(template.steps[0].topics.length, "topic"), plural(marksOf(paper) ?? 0, "mark")].join(" · "),
          small(button("Use template", () => useTemplate(template.id))), small(button("Edit", () => showPlan(template.id)))));
      }
      oneOff.append(library);
    }
    if (singles.length) {
      const list = element("ul");
      for (const plan of singles.slice().reverse()) { const paper = plan.steps[0]?.sets[0]?.papers[0];
        if (paper) list.append(row(examName(plan), factsOf(paper), small(button("Structure", () => showPlan(plan.id))), small(button(paper.refs.length ? "Open" : "Choose questions", () => void openPaper(plan, paper.id))))); }
      oneOff.append(list);
      if (list.children.length > 8) {
        const more = small(button("Show all exams", () => { for (const item of list.children) item.hidden = false; more.remove(); }));
        for (const item of [...list.children].slice(8)) item.hidden = true;
        oneOff.append(more);
      }
    }
    cards.append(fromScheme, oneOff);
    let kept = 0;
    try { kept = examStore.readDraft()?.refs?.length ?? 0; } catch { /* the planner says so */ }
    const more = element("p", "", "start-more muted");
    more.append(kept ? `The exam planner also holds an exam of ${plural(kept, "question")} made without a structure. ` : "", small(button(kept ? "Continue it" : "Use the exam planner without a structure", () => { started = true; drawStart(); })));
    start.replaceChildren(element("h2", "What would you like to make?"), cards, more);
  }
  let questions = new Map();
  // What the library's tags say, for the syllabuses in `of`.
  let tags = null, reading = null;
  // Syllabus editions, and the content of those looked at, for one saved reading of the library.
  let editions = null, contents = new Map(), editionsOf = null;
  // The step whose topics are being chosen, and the parts of that list left open.
  let picking = null, pickEdition = null, addingSeries = null, failedContent = null;
  const yearState = { selected: null, editing: false };
  const unfolded = new Set(), folds = new Map(); // folds: a heading being chosen from → whether open
  let likes = new Map(); // likeness, by type, for the questions loaded

  const small = node => { node.classList.add("plan-small"); return node; };

  // ---- Keeping the schemes ----
  const current = () => examStore.schemes.plans.find(plan => plan.id === examStore.schemes.current) ?? examStore.schemes.plans.find(plan => !plan.single) ?? null;
  const openPlace = () => { const plan = examStore.schemes.open && examStore.schemes.plans.find(({ id }) => id === examStore.schemes.open.plan), place = plan && findPaper(plan, examStore.schemes.open.paper); return place ? { plan, ...place } : null; };
  const editPlan = edit => change(({ plans }) => { const plan = plans.find(({ id }) => id === shown); return plan && edit(plan); });
  const editStep = (id, edit) => editPlan(plan => { const index = plan.steps.findIndex(step => step.id === id); return index >= 0 && edit(plan.steps[index], index, plan); });
  const editSet = (id, edit) => editPlan(plan => { for (const step of plan.steps) { const set = step.sets.find(set => set.id === id); if (set) return edit(set, step, plan); } });
  let shown = null;

  examStore.onSchemesChanged(() => {
    if (!$("plan-view").hidden && !view.contains(document.activeElement)) render();
  });

  // ---- What the library says ----
  // Tags are read once for a scheme's syllabuses, and again after a save when a
  // paper or the page is opened.
  const syllabusesOf = plan => [...new Set(plan.steps.flatMap(step => [step, ...step.sets].flatMap(({ topics }) => topics.map(syllabusOf))))].sort();
  async function readTags(plan) {
    const bank = getBank(), syllabuses = syllabusesOf(plan);
    if (!syllabuses.length || !bank?.topicTags) return tags = null;
    const of = JSON.stringify(syllabuses), from = source();
    if (tags?.bank === bank && tags.of === of && tags.from === from) return tags;
    if (reading?.bank === bank && reading.of === of && reading.from === from) return reading.work;
    const work = tagsOf(syllabuses.map(name => JSON.parse(name))).then(found => {
      if (getBank() === bank) tags = { bank, of, from, found };
      return tags;
    }, () => tags).finally(() => { if (reading?.work === work) reading = null; });
    reading = { bank, of, from, work };
    return work;
  }
  const topicsOf = (plan, cover) => tags?.found ? placeTopics(plan, tags.found, cover) : new Map();
  function likenessOf(like) {
    const name = JSON.stringify(like);
    if (!likes.has(name)) likes.set(name, likeness(like, questions));
    return likes.get(name);
  }
  // The numbers of what a paper takes that a question fits.
  // What the tags say of each question given only the topics of one take, and
  // whether a question, or the parts taken of it, is wholly on those.
  let narrowed = new Map(), narrowedOf = null;
  function tagsFor(topics) {
    if (narrowedOf !== tags?.found) { narrowed = new Map(); narrowedOf = tags?.found; }
    const name = JSON.stringify(topics.map(topicId));
    if (!narrowed.has(name)) narrowed.set(name, tags?.found ? placeTopics({ steps: [] }, tags.found, { index: 0, topics }) : new Map());
    return narrowed.get(name);
  }
  const wholly = found => standingAt(found, 0, true).taught === "now";
  const matchesTask = (take, question, paths) => !take.task || tasksOf(facts.get(question.revision), paths).some(task =>
    task.type === take.task && (!take.taskMarks || task.marks === take.taskMarks));
  const takesFor = (paper, question, paths = question.paths) => paper.takes.flatMap((take, index) => {
    const { like, topics } = take;
    return (likenessOf(like)?.(question) ?? true) && matchesTask(take, question, paths) &&
          (!topics || wholly(onParts(tagsFor(topics).get(idOf(question.key)), paths))) ? [index] : [];
  });
  const sectioned = (paper, items) => sectionsOf(paper, items.map(({ question, paths, marks }) => ({ marks, takes: question ? takesFor(paper, question, paths) : [] })));
  // Whether a take could use a question, whole or some parts of it.
  const usable = ({ like, topics }, question, gone) => { const found = topics && tagsFor(topics).get(idOf(question.key));
    return (likenessOf(like)?.(question) ?? true) && (!topics || wholly(found) || Boolean(found) && partsThatFit(found, gone, wholly).length > 0); };
  const idOf = key => Number(key.slice(6)); // "saved:<id>"
  // Parts whose content the board removed for copyright, as parts outside the paper.
  const heldOf = question => (question.withheld ?? []).map(part => ({ part }));
  // History is what the teacher still has in this library, not a claim that
  // an exam was sat. The present scheme's own material is checked separately.
  let history = [];
  function otherExams(place) {
    const saved = [];
    for (const plan of examStore.schemes.plans) {
      if (plan.id === place.plan.id || plan.template) continue;
      for (const other of papersOf(plan)) if (other.set.kind === "series" && other.paper.refs.length)
        saved.push({ ...other, historyName: plan.single ? examName(plan) : `${plan.title || "Scheme of work"} · ${paperName(other)}` });
    }
    let draft;
    try { draft = examStore.readDraft(); } catch { /* The planner reports an unreadable draft. */ }
    if (draft?.refs?.length) saved.push({ paper: draft, historyName: draft.title || "Exam planner draft" });
    return saved;
  }
  function historyControl({ paper, plan }) {
    const label = element("label"), input = element("input");
    input.type = "checkbox";
    input.checked = paper.excludeHistory !== false;
    input.onchange = () => {
      change(({ plans }) => {
        const active = plans.find(other => other.id === plan.id);
        const found = active && findPaper(active, paper.id);
        if (found) found.paper.excludeHistory = input.checked;
      });
      annotate();
      explorer.planChanged();
      drawBanner(exam.items());
    };
    label.append(input, ` Avoid other saved exams (${history.length})`);
    label.title = "Exclude questions and matching wording from other schemes’ exams, one-off exams and the planner draft in this library. Material in this scheme is always checked. Manually chosen repeats are flagged, not removed.";
    return label;
  }
  // How a question stands that is none of those loaded, given what the list
  // shows of it: not tagged for the scheme, nor of its syllabuses' papers.
  // Its wording is compared by its beginning, as far as the list has it.
  let elsewhere = null;
  function strange(row) {
    const place = openPlace(), words = (row.snippet ?? "").toLocaleLowerCase().replace(/…$/, "").trim(), whole = standingAt(null, 0);
    if (place && elsewhere?.of !== place.paper) elsewhere = { of: place.paper, used: [...papersOf(place.plan), ...place.paper.excludeHistory === false ? [] : history].filter(({ paper }) => paper.id !== place.paper.id)
      .flatMap(other => other.paper.refs.flatMap(({ key }) => questions.has(key) && wordingOf(questions.get(key)) ? [[wordingOf(questions.get(key)), paperName(other)]] : [])) };
    const used = !place || words.length < 20 ? [] : elsewhere.used.filter(([wording]) => row.snippet.endsWith("…") ? wording.startsWith(words) : wording === words).map(([, name]) => name);
    return { ...whole, tags: [], used: [...new Set(used)], outside: [], parts: [], partly: false, on: () => whole, ...(strangeTypes() ? { fits: strangeTypes().includes(row.flags & FLAGS.choices ? "choice" : "written") } : {}) };
  }
  // The types of such questions that the open paper takes, or null when it takes any.
  function strangeTypes() {
    const takes = (openPlace()?.paper.takes ?? []).filter(({ topics }) => !topics); // on topics: only tagged questions
    return takes.every(({ like }) => like) ? [...new Set(takes.flatMap(({ like }) => like.type ?? []))] : null;
  }

  // Mark every question for the open paper: how its topics stand by then, and
  // which other papers of the scheme have it.
  function annotate() {
    const place = openPlace();
    elsewhere = null;
    history = place ? otherExams(place) : [];
    if (!place) { for (const question of questions.values()) delete question.plan; return; }
    const { plan, step, set, paper, index } = place, cover = coverOf(plan, step, set), any = paper.takes.some(({ like, topics }) => !like && !topics);
    const topics = topicsOf(plan, cover && { index, topics: cover }), uses = usage(plan, questions, paper.id, paper.excludeHistory === false ? [] : history), outside = outsideOf(plan, tags?.found?.outside);
    const stands = found => standingAt(found, index, Boolean(cover)), fits = found => inScope(stands(found).taught, set.scope);
    for (const question of questions.values()) {
      const found = topics.get(idOf(question.key)), gone = outside.get(idOf(question.key)) ?? [], whole = stands(found), lost = [...gone, ...heldOf(question)];
      // Parts to take where the whole does not fit, has parts outside the syllabus or parts whose content was removed.
      const parts = found && (lost.length || !inScope(whole.taught, set.scope)) ? partsThatFit(found, lost, fits) : [];
      question.plan = { ...whole, tags: found ?? [], used: uses(question).map(paperName), outside: gone, parts, partly: parts.length > 0 && !inScope(whole.taught, set.scope),
        // How it stands when only the parts at these paths are taken.
        on: paths => paths?.length ? stands(onParts(found, paths)) : whole,
        ...(any ? {} : { fits: paper.takes.some(take => usable(take, question, lost)) }) };
    }
  }

  // ---- The open paper, in Assessments ----
  function headingsFor(paper, items) {
    if (!paper || paper.takes.length < 2) return null;
    const { at, ordered } = sectioned(paper, items);
    const sums = paper.takes.map(() => 0);
    items.forEach((item, i) => { sums[at[i]] += item.marks ?? 0; });
    const headings = ordered ? sums.map((sum, index) =>
      `${sectionName(paper, index)}${sum ? ` [${plural(sum, "mark")}]` : ""}`) : null;
    return { at, headings };
  }

  // Versions are linked when the teacher accepts them, never by a similar
  // filename or title. Deleting one removes it from the next comparison.
  function siblings(paper) {
    if (!paper?.versionGroup) return [];
    return examStore.schemes.plans.flatMap(plan => [...papersOf(plan)].map(place => place.paper))
      .filter(other => other.id !== paper.id && other.versionGroup === paper.versionGroup);
  }
  function versionSettings(paper) {
    const settings = readSettings(paper.settings);
    if (!settings.time && paper.minutes) settings.time = timeText(paper.minutes);
    return settings;
  }
  async function linkedVersions(paper) {
    const linked = siblings(paper);
    if (!linked.length) return [];
    const items = await exam.resolveRefs(linked.flatMap(other => other.refs));
    if (openPlace()?.paper.id !== paper.id) throw new Error("The open paper changed.");
    if (linked.some(other => other.takes.some(take => take.task)))
      await readFacts(items.flatMap(item => item.question ? [item.question] : []));
    let at = 0;
    return linked.map(other => {
      const start = at;
      at += other.refs.length;
      return { title: other.title || "Untitled exam", items: items.slice(start, at), settings: versionSettings(other),
        sections: list => headingsFor(other, list) };
    });
  }

  function bind() {
    const place = openPlace();
    if (!place) return exam.openPaper(null);
    const { plan, paper } = place;
    exam.openPaper({
      targets() {
        const current = openPlace()?.paper;
        if (!current || current.id !== paper.id || !current.takes.every(take => take.marks)) return null;
        return { marks: marksOf(current), sections: current.takes.length > 1 ? current.takes.map(take => take.marks) : null };
      },
      sections: items => headingsFor(openPlace()?.paper, items),
      getVersions: () => linkedVersions(openPlace()?.paper),
      draft: { ...paper, settings: { ...paper.settings, time: paper.settings?.time || (paper.minutes ? timeText(paper.minutes) : "") } },
      save: draft => change(({ plans }) => {
        const at = plans.find(({ id }) => id === plan.id), found = at && findPaper(at, paper.id);
        if (!found) return "This paper is no longer in the scheme. Save it to a file to keep it.";
        Object.assign(found.paper, { title: draft.title, refs: draft.refs, settings: { ...draft.settings } });
        return examStore.local ? "Scheme paper" : "Saved in the scheme of work";
      }) + (examStore.note ? ` · ${examStore.note}` : ""),
    });
  }
  async function openPaper(plan, id) {
    const from = getBank();
    await ready(plan);
    if (from !== getBank() || !examStore.schemes.plans.some(each => each.id === plan.id && findPaper(each, id))) return;
    message = "";
    change(store => { store.open = { plan: plan.id, paper: id }; });
    annotate();
    bind();
    drawStart();
    openAssessments();
    const bank = getBank();
    await readTags(plan);
    if (bank !== getBank() || examStore.schemes.open?.paper !== id) return;
    annotate();
    const { set, paper } = openPlace(), scope = set.scope === "taught" ? ["now", "earlier"] : ["now"];
    const known = [...questions.values()].some(question => (scope.includes(question.plan.taught) || question.plan.partly));
    const typed = paper.takes.every(({ like }) => like), like = typed && [...questions.values()].some(question => question.plan.fits && (!known || scope.includes(question.plan.taught) || question.plan.partly));
    if (typed && !like) message = `No question of the types this paper takes is known on these topics, so the list shows every type.`;
    explorer.planChanged({ reuse: ["no"], ...(known ? { taught: [...scope, "part"] } : {}), ...(like ? { fits: ["yes"] } : {}) });
    drawBanner(exam.items());
  }
  function leave() {
    change(store => { store.open = null; });
    started = false;
    annotate();
    bind();
    explorer.planChanged({});
    drawBanner([]);
    drawStart();
  }

  // What the parts of questions ask for (question-demands.js), kept by revision.
  let facts = new Map();
  async function readFacts(list) {
    const bank = getBank(), missing = [...new Set(list.map(({ revision }) => revision))].filter(revision => revision != null && !facts.has(revision));
    const from = facts;
    const step = bank?.window ? 2000 : 200; // Hosted reads them itself: fewer, longer requests
    for (let at = 0; at < missing.length && bank?.suggestionFacts; at += step)
      for (const [revision, detail] of detailsOf(await bank.suggestionFacts(missing.slice(at, at + step)))) from.set(revision, detail);
    return bank === getBank() && from === facts;
  }
  // The skills a question asks for, or those of the parts taken of it.
  // groupOf: a point → the topic of the paper's make-up it is under.
  const asks = (question, tags = question.plan?.tags ?? [], groupOf) => {
    const tiers = new Set(question.entries.map(({ tier }) => tier)), aims = objectivesBy().get(idOf(question.key)) ?? [];
    return skillsOf(demandsOf(facts.get(question.revision), tiers.size === 1 ? [...tiers][0] : null, question.paths), path => {
      const own = path ? onParts(tags, [path]) : tags;
      return own.length ? own : tags.filter(({ part }) => !part);
    }, question.marks, { groupOf, objectivesOn(path) { const own = path ? onParts(aims, [path]) : aims; return [...new Set((own.length ? own : aims.filter(({ part }) => !part)).map(({ key }) => key))]; } });
  };
  // The assessment objectives the library's tags give, by question.
  let objectivesFrom = null, objectives = new Map();
  function objectivesBy() {
    if (objectivesFrom !== tags?.found) {
      objectivesFrom = tags?.found; objectives = new Map();
      for (const [question, part, key] of tags?.found?.objectives ?? []) objectives.set(question, [...(objectives.get(question) ?? []), { part, key }]);
    }
    return objectives;
  }

  // ---- The make-up of a paper (exam-mix.js) ----
  // The topics its marks are shared over: those it covers, or where that is one
  // alone, the headings under it. Each { id, code, key, name }.
  function mixTopics(plan, step, set, index) {
    const covered = coveredBy(plan, step, set, index), all = [...new Map(covered.map(topic => [topicId(topic), topic])).values()];
    const below = all.length === 1 ? contents.get(editionOf(all[0])?.id)?.headings.find(({ key }) => key === all[0].key)?.below.filter(({ point }) => !point) ?? [] : [];
    return (below.length > 1 ? below.map(heading => ({ ...all[0], key: heading.key, label: heading.label, title: heading.title })) : all)
      .map(topic => ({ id: topicId(topic), code: topic.code, key: topic.key, name: topicName(topic) }));
  }
  const coveredBy = (plan, step, set, index) => coverOf(plan, step, set) ?? (set.scope === "step" ? step.topics : plan.steps.slice(0, index + 1).filter(step => !isTest(step)).flatMap(({ topics }) => topics));
  // The usual make-up of such a paper: { name: { shares, from } }. Objectives come
  // from the syllabus where it weighs them by paper; the rest from the questions
  // of the last three years of the same type.
  let usualBy = new Map(), usualOf = null;
  function usualMix(plan, paper, groups) {
    if (usualOf !== tags?.found) { usualBy = new Map(); usualOf = tags?.found; }
    const key = JSON.stringify([plan.id, paper.takes, groups.map(({ id }) => id)]);
    if (!usualBy.has(key)) usualBy.set(key, readUsual(plan, paper, groups).catch(cause => { usualBy.delete(key); throw cause; }));
    return usualBy.get(key);
  }
  async function readUsual(plan, paper, groups) {
    await readEditions();
    await Promise.all(usedEditions(plan).map(contentOf));
    const placed = topicsOf(plan), groupOf = groupFinder(groups), found = Object.fromEntries(Object.keys(DIMENSIONS).map(name => [name, { parts: [], from: new Set() }]));
    const syllabuses = new Set(plan.steps.flatMap(step => [step, ...step.sets].flatMap(({ topics }) => topics.map(syllabusOf))));
    const near = ({ code, key }, topic) => Boolean(groupFinder([{ id: 1, code: topic.code, key: topic.key }])(`${code} ${key}`) ?? groupFinder([{ id: 1, code, key }])(`${topic.code} ${topic.key}`));
    for (const { like, marks, topics } of paper.takes) {
      const own = topics && new Set(groups.filter(group => topics.some(topic => near(group, topic))).map(({ id }) => id));
      const fits = likenessOf(like), year = question => Math.max(0, ...question.entries.filter(({ paper: [board, code] }) => syllabuses.has(syllabusOf({ board, code }))).map(({ paper }) => Number(paper[2]) || 0));
      const alike = [...questions.values()].filter(question => question.revision != null && year(question) && (fits?.(question) ?? true));
      const last = alike.reduce((most, question) => Math.max(most, year(question)), 0), first = last - 2;
      const recent = alike.filter(question => year(question) >= first).sort((a, b) => year(b) - year(a)).slice(0, 600);
      await readFacts(recent);
      const skills = recent.flatMap(question => asks(question, placed.get(idOf(question.key)) ?? [], groupOf)), weight = marks ?? 10;
      for (const name of Object.keys(DIMENSIONS)) {
        const set = name === "objective" ? syllabusAims(plan, like) : null, { shares, known } = set ?? sharesOf(name === "topic" && own ? skills.map(skill => ({ ...skill, groups: skill.groups.filter(id => own.has(id)) })) : skills, name);
        if (!shares.size) { if (name === "topic" && own?.size) found.topic.parts.push([new Map([...own].map(id => [id, 1 / own.size])), weight]); continue; }
        found[name].parts.push([shares, weight]);
        found[name].from.add(set ? set.from : `${likeName(like) === "any type" ? "all papers" : likeName(like)}, ${first}–${last} (${plural(Math.round(known), "mark")})`);
      }
    }
    if (!found.level.parts.length) { found.level.parts.push([new Map(Object.entries(LEVEL_MIX)), 1]); found.level.from.add("no recent papers: a general mix"); }
    // A topic no recent paper has still gets a share.
    if (groups.length > 1) found.topic.parts.push([new Map(groups.map(({ id }) => [id, 1 / groups.length])), found.topic.parts.reduce((sum, [, weight]) => sum + weight, 0) * .1 || 1]);
    return Object.fromEntries(Object.entries(found).map(([name, { parts, from }]) => [name, { shares: parts.length ? blend(parts) : new Map(), from: [...from].join("; ") }]));
  }
  // The weight of each objective that the newest edition used gives these papers.
  function syllabusAims(plan, like) {
    if (!like?.components) return null;
    const edition = usedEditions(plan).filter(({ board, code }) => board === like.board && code === like.code).sort((a, b) => b.first - a.first)[0], content = contents.get(edition?.id);
    if (!content?.makeup) return null;
    const each = like.components.map(code => {
      const part = content.makeup.components.find(component => component.parent == null && component.code === code), shares = new Map();
      for (const { component, objectives, percentage } of content.makeup.weightings) if (part && component === part.id && objectives.length === 1 && content.objectives.has(objectives[0]))
        shares.set(content.objectives.get(objectives[0]).key, percentage / 100);
      const total = [...shares.values()].reduce((sum, share) => sum + share, 0);
      return total ? new Map([...shares].map(([key, share]) => [key, share / total])) : null;
    });
    return each.every(Boolean) ? { shares: blend(each.map(shares => [shares, 1])), known: 1, from: `${edition.code} syllabus ${edition.first}${edition.last && edition.last !== edition.first ? `–${edition.last}` : ""}` } : null;
  }
  // What the suggestions follow: the usual make-up with the teacher's changes.
  async function aimsFor(plan, step, set, index, paper) {
    const groups = mixTopics(plan, step, set, index), usual = await usualMix(plan, paper, groups);
    return { groupOf: groupFinder(groups), aims: Object.fromEntries(Object.keys(DIMENSIONS).map(name => [name,
      { shares: name === "topic" && groups.length < 2 ? new Map() : aimsOf(usual[name].shares, paper.mix?.[name]?.aims), follow: paper.mix?.[name]?.follow ?? 1 }])) };
  }

  // The make-up as a fold: for each share the aim, which can be changed, and what
  // the questions chosen come to.
  const made = new Map();
  function drawMix(plan, step, set, index, paper, where = "page") {
    const fold = element("details", "", "plan-mix"), summary = element("summary"), body = element("div", "", "plan-mix-body"), id = `mix:${where}:${paper.id}`;
    const paperNow = () => findPaper(examStore.schemes.plans.find(({ id }) => id === plan.id) ?? plan, paper.id)?.paper ?? paper;
    const title = () => { summary.textContent = `Make-up${paperNow().mix ? " · changed from the usual" : ""}`; };
    const save = edit => {
      change(({ plans }) => {
        const owner = plans.find(each => each.id === plan.id), at = owner && findPaper(owner, paper.id)?.paper;
        if (!at) return;
        const mix = structuredClone(at.mix ?? {});
        edit(mix);
        at.mix = cleanMix(mix);
      });
      title();
    };
    async function fill() {
      if (!made.has(id)) body.replaceChildren(element("p", "Reading the syllabus and recent papers…", "muted"));
      try {
        await readTags(plan);
        const place = findPaper(plan, paper.id), groups = mixTopics(plan, step, set, index), usual = await usualMix(plan, paper, groups);
        const placed = topicsOf(plan, coverOf(plan, step, set) && { index, topics: coverOf(plan, step, set) }), groupOf = groupFinder(groups);
        const chosen = paper.refs.flatMap(({ key, paths, marks }) => { const question = questions.get(key); return question ? [{ ...question, paths, marks: paths?.length ? marks : question.marks ?? marks }] : []; });
        await readFacts(chosen);
        if (!fold.isConnected || !place) return;
        const skills = chosen.flatMap(question => asks(question, placed.get(idOf(question.key)) ?? [], groupOf)), names = new Map(groups.map(({ id, name }) => [id, name]));
        const objectives = new Map([...contents.values()].flatMap(content => [...content.objectives.values()].map(({ key, title }) => [key, title])));
        body.replaceChildren(...Object.entries(DIMENSIONS).flatMap(([name, heading]) => {
          const base = name === "topic" && groups.length < 2 ? new Map() : usual[name].shares, now = sharesOf(skills, name).shares;
          if (!base.size) return [];
          const word = key => name === "topic" ? names.get(key) ?? key : name === "objective" ? `${key} ${short(objectives.get(key) ?? "")}` : key[0].toUpperCase() + key.slice(1);
          const own = () => paperNow().mix?.[name]?.aims ?? {}, order = name === "topic" ? groups.map(({ id }) => id) : name === "level" ? LEVELS : name === "objective" ? [...base.keys()].sort() : [...new Set([...[...base].sort((a, b) => b[1] - a[1]).map(([key]) => key), ...now.keys()])];
          // Rare terms are one line, unless set or in the paper.
          const shown = order.filter(key => name !== "command" || base.get(key) >= .03 || Object.hasOwn(own(), key) || now.has(key)), rows = [];
          const box = element("section", "", "plan-mix-part"), head = element("div", "", "plan-mix-head"), table = element("table");
          const refresh = () => { const aims = aimsOf(base, own()); for (const [key, input, slider] of rows) {
              input.placeholder = String(Math.round((aims.get(key) ?? 0) * 100));
              if (slider) slider.value = input.placeholder;
            } reset.hidden = !Object.keys(own()).length;
            total.textContent = (sum => sum > 100 ? `These add up to ${sum}%, so each is scaled down.` : "")(Object.values(own()).reduce((all, value) => all + value, 0)); };
          const reset = button("Usual values", () => { save(mix => { if (mix[name]) mix[name].aims = {}; }); for (const [, input] of rows) input.value = ""; refresh(); }), total = element("p", "", "plan-warning");
          const follow = element("select");
          for (const [value, label] of Object.entries(FOLLOW)) follow.append(new Option(label, value, false, Number(value) === (paperNow().mix?.[name]?.follow ?? 1)));
          follow.setAttribute("aria-label", `How suggestions treat ${heading.toLowerCase()}`);
          follow.onchange = () => save(mix => { mix[name] = { aims: {}, ...mix[name], follow: Number(follow.value) }; });
          head.append(element("strong", heading), follow, small(reset));
          const top = table.insertRow();
          for (const label of ["", "Aim %", "Now %"]) top.append(element("th", label));
          for (const key of [...shown, ...order.filter(key => !shown.includes(key))]) {
            const row = table.insertRow(), input = element("input", "", "plan-amount");
            input.type = "number"; input.min = 0; input.max = 100; input.value = own()[key] ?? "";
            input.setAttribute("aria-label", `${heading}: ${word(key)}, percent of the marks`);
            input.oninput = () => { const value = input.value === "" ? null : Math.min(100, Math.max(0, Number(input.value) || 0));
              save(mix => { mix[name] = { follow: 1, ...mix[name], aims: { ...mix[name]?.aims } }; if (value == null) delete mix[name].aims[key]; else mix[name].aims[key] = value; }); refresh(); };
            const slider = name === "topic" && order.length <= 200 ? element("input") : null;
            if (slider) {
              slider.type = "range"; slider.min = 0; slider.max = 100;
              slider.setAttribute("aria-label", `Redistribute topic marks: ${word(key)}`);
              let initial;
              slider.oninput = () => {
                initial ??= aimsOf(base, own());
                const aims = redistribute(initial, base, key, Number(slider.value));
                for (const [other, amount, bar] of rows) amount.value = bar.value = aims[other];
              };
              // Only one authoring save for a drag, not one per pointer movement.
              slider.onchange = () => {
                const aims = redistribute(initial ?? aimsOf(base, own()), base, key, Number(slider.value));
                initial = null;
                save(mix => { mix.topic = { follow: 1, ...mix.topic, aims }; });
                refresh();
              };
            }
            rows.push([key, input, slider]);
            row.hidden = !shown.includes(key);
            row.insertCell().append(...typeset(word(key)));
            if (slider) row.cells[0].append(slider);
            row.insertCell().append(input); row.insertCell().textContent = skills.length ? Math.round((now.get(key) ?? 0) * 100) : "–";
          }
          const rare = order.length - shown.length, more = small(button(`Show ${plural(rare, "rarer term")}`, () => { for (const row of table.rows) row.hidden = false; more.remove(); }));
          box.append(head, table, ...(rare ? [more] : []), total, element("p", `Usual values: ${usual[name].from}.`, "muted"));
          refresh();
          return [box];
        }));
        if (!body.childElementCount) body.replaceChildren(element("p", "Choose topics from a saved syllabus first.", "muted"));
        made.set(id, [...body.childNodes]);
      } catch (cause) { body.replaceChildren(element("p", `The make-up could not be read: ${cause.message}`, "muted")); }
    }
    title();
    // Until it is read again, what it last showed keeps its place.
    if (made.has(id)) body.append(...made.get(id));
    fold.append(summary, body);
    fold.open = folds.get(id) ?? false;
    let filled = false;
    const show = () => { if (fold.open && !filled) { filled = true; void fill(); } };
    fold.ontoggle = () => { folds.set(id, fold.open); show(); };
    if (fold.open) queueMicrotask(show);
    return fold;
  }

  // An item of the paper as such a question.
  const asTaken = ({ question, paths, marks }) => ({ ...question, paths, marks });
  // What the list offers a paper, whose items are given: take → whole questions,
  // or the parts of them that fit. null when the paper or the library has changed.
  async function offersFor(set, paper, items) {
    const have = duplicateIndex(items.map(item => item.question ?? { key: item.key }));
    const candidates = explorer.listed().filter(question => question.plan && !question.plan.used.length &&
      question.revision != null && !(question.flags & FLAGS.withheld) && (inScope(question.plan.taught, set.scope) || question.plan.partly) && !have.has(question));
    if (!await readFacts([...candidates, ...items.flatMap(({ question }) => question ?? [])]).catch(() => true) || examStore.schemes.open?.paper !== paper.id) return null;
    return take => candidates.filter(question => usable(take, question, [...question.plan.outside, ...heldOf(question)])).flatMap(question => {
      const lost = [...question.plan.outside, ...heldOf(question)];
      // Where only parts fit, those parts stand for the question.
      const own = take.topics && tagsFor(take.topics).get(idOf(question.key)), whole = own && wholly(own);
      const { parts, partly } = !own ? question.plan : { partly: !whole, parts: whole && !lost.length ? [] : partsThatFit(own, lost, wholly) }, known = new Map(facts.get(question.revision)?.parts.map(({ path, marks }) => [path, marks]));
      const marks = parts.every(path => known.has(path)) ? marksAt(known, parts) : null;
      if (parts.length && marks) return [{ ...question, paths: parts, marks, plan: { ...question.plan, ...question.plan.on(parts), outside: [] } }];
      // A question with removed parts goes in only as the parts that do not rely on them.
      return partly || heldOf(question).length ? [] : [question];
    }).filter(question => matchesTask(take, question, question.paths));
  }

  // "13 of 20 marks 0654 Paper 4" for each part of a paper with marks set.
  const aims = (paper, chosen) => { const held = filled(paper, chosen);
    return paper.takes.flatMap((take, index) => { const { marks, like, topics, task } = take; const name = paper.takes.length > 1 ? sectionName(paper, index) + ": " : "";
      return marks ? [`${name}${held[index]} of ${plural(marks, "mark")}${like || topics || task ? ` from ${takeName(take)}` : ""}`] : like || topics || task ? [`${name}takes ${takeName(take)}`] : []; }); };
  // Add questions to the open paper up to what each section takes. wanted: how
  // many, for a section without marks; avoid: keys of questions not to bring back.
  async function fillPaper(place, wanted = 10, avoid = new Set()) {
    const { plan, step, set, paper, index: at } = place;
    const start = [...exam.items()], held = start.filter(item => item.question), chosen = held.map(asTaken);
    const offers = await offersFor(set, paper, held), current = openPlace()?.paper ?? paper, follow = offers && await aimsFor(plan, step, set, at, current).catch(() => null);
    if (!offers || examStore.schemes.open?.paper !== paper.id) return;
    if (start.length !== exam.items().length || start.some((item, i) => exam.items()[i] !== item)) {
      message = "The exam changed during selection. No suggestions added. Try again.";
      return drawBanner(exam.items());
    }
    const wants = { asks: question => asks(question, undefined, follow?.groupOf), whole: marksOf(paper),
      pace: pacePreference(contents, current.minutes, marksOf(current)), ...(follow ? { aims: follow.aims } : {}) };
    const before = filled(paper, held.map(({ question, paths, marks }) => ({ marks, takes: takesFor(paper, question, paths) }))), picked = [], misses = [];
    paper.takes.forEach((take, index) => {
      const { marks } = take;
      if (marks && before[index] >= marks) return;
      const fit = offers(take).filter(({ key }) => !picked.some(other => other.key === key));
      const choose = from => suggest(from, { ...(marks ? { marks: marks - before[index] } : { count: Math.min(100, Math.max(1, Number(wanted) || 1)) }), kind: set.kind, chosen: [...chosen, ...picked], ...wants });
      const sum = list => list.reduce((sum, question) => sum + (question.marks ?? 0), 0);
      // Those just taken out come back only where the others fall short.
      let found = choose(fit.filter(({ key }) => !avoid.has(key)));
      if (avoid.size && marks && before[index] + sum(found) !== marks) { const all = choose(fit); if (Math.abs(before[index] + sum(all) - marks) < Math.abs(before[index] + sum(found) - marks)) found = all; }
      const now = before[index] + found.reduce((sum, question) => sum + (question.marks ?? 0), 0);
      if (marks && now !== marks) misses.push(`${takeName(take)} ${found.length ? "comes to" : "stays at"} ${now} of ${marks} marks`);
      else if (!marks && found.length < wanted) misses.push(`the list had only ${found.length} for ${takeName(take)}`);
      // Before the first question of a later section.
      const later = sectioned(paper, exam.items()).at.findIndex(at => at > index);
      picked.push(...found.map(question => ({ ...question, at: later < 0 ? undefined : later })));
    });
    const inPart = picked.filter(({ paths }) => paths?.length).length, narrowed = explorer.narrowing();
    const total = picked.reduce((sum, question) => sum + (question.marks ?? 0), 0);
    message = !picked.length && paper.takes.every(({ marks }, index) => marks && before[index] >= marks) ? "This paper has all its marks. Remove a question to have another suggested."
      : !picked.length ? `No unused question in the list fits, whole or in part. ${narrowed.length ? `The list is narrowed by ${narrowed.join(", ")}: widen it` : "Choose more points or another type of question"}, or add questions by hand.`
      : `Added ${plural(picked.length, "question")}${inPart ? ` (${inPart === picked.length ? "only" : `${inPart} with only`} the parts that fit)` : ""}, ${plural(total, "mark")}, on ${plural(new Set(picked.flatMap(question => question.plan.topics)).size, set.scope === "some" ? "point" : "topic")}${misses.length ? `; ${misses.join("; ")}` : ""}. Remove or replace any of them.`;
    if (picked.length) exam.append(picked.map(({ key, paths, marks, at }) => ({ key, paths, marks, at })));
    else drawBanner(exam.items());
  }
  function drawBanner(items) {
    const place = openPlace(), cards = guided() && Boolean(place);
    $("exam-planner").classList.toggle("paper-cards", cards);
    banner.classList.toggle("paper-view", cards);
    banner.hidden = !place;
    if (cards) return drawPaper(items, place);
    if (!place) return banner.replaceChildren();
    const { plan, step, set, paper, index: at } = place, where = element("a", plan.single ? examName(plan) : `${plan.title || "Scheme of work"} · ${paperName(place)}`);
    where.href = "#plan"; where.title = plan.single ? "Its topics and sections" : "The scheme of work";
    where.onclick = () => { change(store => { store.current = plan.id; }); };
    const summary = element("span", [`Covers ${set.scope === "some" ? plural(set.topics.length, "chosen point") : plan.single ? "its topics" : isTest(step) ? "the topics of this test" : SCOPES[set.scope]}`,
      ...aims(paper, items.filter(({ question }) => question).map(({ question, paths, marks }) => ({ marks, takes: takesFor(paper, question, paths) }))), paper.minutes && `${paper.minutes} min`].filter(Boolean).join(" · "), "muted");
    const count = element("input"), label = element("label", "Questions "), open = paper.takes.some(({ marks }) => !marks);
    const add = button("Suggest questions", async () => { add.disabled = true; await fillPaper(place, count.value); add.disabled = false; });
    count.type = "number"; count.min = 1; count.max = 100; count.value = banner.querySelector("input[type=number]")?.value ?? 10;
    label.append(count);
    add.title = "Adds unused questions from the list above, up to the marks set for each type: spread over topics and syllabus points, with a mix of command terms and difficulty, and without asking for the same skill twice where it can. Where whole questions do not do, it takes the parts that fit.";
    const said = element("span", message, "plan-said");
    said.setAttribute("role", "status");
    const close = button("Leave this paper", leave);
    close.title = "Go back to the exam that belongs to no scheme. This paper stays in the scheme.";
    const warnings = element("div", "", "plan-warnings");
    const named = (test, words) => { const found = items.flatMap((item, index) => { const plan = item.question?.plan && { ...item.question.plan, ...item.question.plan.on(item.paths) }; return plan && test(plan) ? [`Q${index + 1} (${words(plan)})`] : []; });
      return found.slice(0, 6).join(", ") + (found.length > 6 ? ` and ${found.length - 6} more` : ""); };
    const reused = named(plan => plan.used.length, plan => plan.used.join("; ")), early = named(plan => plan.missing.length && plan.taught === "later", plan => plan.missing.join(", "));
    const left = coverOf(plan, step, set) && named(plan => plan.taught === "earlier", () => "left out");
    if (left) warnings.append(element("p", `Partly or wholly on what this leaves out: ${left.replaceAll(" (left out)", "")}`));
    const gone = items.flatMap(({ question, paths }, index) => { const marks = outsideIn(question?.plan?.outside, paths);
      return marks.length ? [`Q${index + 1} (${marks.map(({ part, topic, partly }) => `${part ? `${partNames([part])}: ` : ""}${partly ? "partly " : ""}${topic}`).join("; ")})`] : []; });
    if (gone.length) warnings.append(element("p", `Not in the syllabus now: ${gone.slice(0, 6).join(", ")}${gone.length > 6 ? ` and ${gone.length - 6} more` : ""}`));
    if (reused) warnings.append(element("p", `Also used elsewhere: ${reused}`));
    const sections = paper.takes.length > 1 ? sectioned(paper, items) : null;
    if (sections && !sections.ordered) {
      const line = element("p", "The questions are not in the order of the sections, so the exam shows no section headings. ");
      line.append(small(button("Put them in order", () => exam.reorder(sections.at.map((at, index) => [at, index]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, index]) => index)))));
      warnings.append(line);
    }
    if (early) warnings.append(element("p", `Not taught by then: ${early}`));
    banner.replaceChildren(icon("plan"), where, summary, ...(open ? [label] : []), add, close, said, warnings, drawMix(plan, step, set, at, { ...paper, refs: items.map(({ key, paths, marks }) => ({ key, paths, marks })) }, "paper"));
    void drawRepeats(items, place, warnings);
    add.before(historyControl(place));
  }
  // ---- Guided: the open paper as cards by section, with a check list ----
  let swapping = null; // the item whose alternatives are shown
  const topicsOn = (question, paths) => [...new Set(onParts(question.plan?.tags ?? [], paths).sort((a, b) => b.needed - a.needed).map(({ title }) => title))].filter(Boolean);
  // "State · Explain" and the level most of its marks are at, once its parts are read.
  function demandOf(question) {
    const skills = facts.has(question.revision) ? asks(question) : [], levels = new Map();
    for (const { level, marks } of skills) if (level) levels.set(level, (levels.get(level) ?? 0) + marks);
    const commands = [...new Set(skills.map(({ command }) => command).filter(Boolean))].map(word => word[0].toUpperCase() + word.slice(1));
    return [commands.slice(0, 3).join(" · "), [...levels].sort((a, b) => b[1] - a[1])[0]?.[0]].filter(Boolean);
  }
  const chip = words => element("span", short(words), "plan-topic");
  // Up to three questions to put in the place of one: of its marks, or near them.
  async function alternativesFor(place, items, index) {
    const { plan, step, set, paper, index: at } = place, item = items[index];
    const offers = await offersFor(set, paper, items), follow = offers && await aimsFor(plan, step, set, at, paper).catch(() => null);
    if (!offers) return null;
    const section = sectioned(paper, items).at[index], pool = offers(paper.takes[section]);
    const rest = items.filter((other, at) => at !== index && other.question).map(asTaken);
    const options = { kind: set.kind, asks: question => asks(question, undefined, follow?.groupOf), whole: marksOf(paper), ...(follow ? { aims: follow.aims } : {}) };
    return swapChoices(pool, asTaken(item), rest, options);
  }
  function drawPaper(items, place) {
    const { plan, step, set, paper, index: at } = place, sections = sectioned(paper, items), several = paper.takes.length > 1 && sections.ordered;
    const kept = new Set(paper.kept), total = items.reduce((sum, { marks }) => sum + (marks ?? 0), 0), wanted = marksOf(paper);
    const held = paper.takes.map((_, index) => items.reduce((sum, item, at) => sum + (sections.at[at] === index ? item.marks ?? 0 : 0), 0));
    const lacking = paper.takes.some(({ marks }, index) => marks && held[index] < marks) || !items.length;
    const redraw = () => drawBanner(exam.items());
    const working = async (node, run) => { node.disabled = true; try { await run(); } finally { node.disabled = false; } };
    // The head: what it is, how far it has come, and the next step.
    const head = element("div", "", "paper-head"), where = element("a", plan.single ? examName(plan) : `${plan.title || "Scheme of work"} · ${paperName(place)}`);
    where.href = "#plan"; where.title = "Its topics and sections";
    where.onclick = () => { change(store => { store.current = plan.id; }); };
    const sums = element("strong", [`${total}${wanted ? ` of ${wanted}` : ""} marks`, plural(items.length, "question"), paper.minutes && `${paper.minutes} min`].filter(Boolean).join(" · "));
    const build = button(items.length ? "Fill the gaps" : "Build it for me", () => working(build, () => fillPaper(place)));
    build.title = "Adds unused questions up to the marks of each section, following the make-up and avoiding repeated skills";
    if (lacking) build.classList.add("primary");
    const again = button("Rebuild", () => working(again, async () => {
      const now = exam.items(), out = now.flatMap((item, index) => kept.has(item.key) ? [] : [index]);
      if (!out.length || !confirm(`Replace the ${plural(out.length, "question")} not kept with others?`)) return;
      await exam.transaction(async () => {
        exam.remove(out);
        await fillPaper(openPlace() ?? place, 10, new Set(out.map(index => now[index].key)));
      });
    }));
    again.title = "Takes out every question not kept and chooses others";
    const close = button("Leave this paper", leave), said = element("span", message, "plan-said");
    said.setAttribute("role", "status");
    head.append(icon("plan"), where, sums, ...(lacking ? [build] : []), ...(items.length ? [again, button("Versions…", versionsDialog)] : []),
      button("Save template…", () => saveTemplate(openPlace())), close, said);

    // The questions, by section.
    const list = element("div", "", "paper-list"), fresh = [];
    const card = (item, index) => {
      const box = element("article", "", "paper-card"), body = element("button", "", "paper-card-body"), tags = element("div", "", "paper-card-tags"), acts = element("div", "", "paper-card-acts");
      body.type = "button"; body.title = "Show this question";
      body.onclick = () => exam.select(index);
      body.append(element("span", item.question?.snippet && item.paths?.length ? `${partNames(item.paths)} of: ${item.question.snippet}` : item.excerpt ?? "", "paper-card-words"), element("small", item.source ?? ""));
      if (item.question) {
        for (const title of topicsOn(item.question, item.paths).slice(0, 2)) tags.append(chip(title));
        fresh.push(() => {
          for (const words of demandOf(asTaken(item))) tags.append(chip(words));
          for (const task of tasksOf(facts.get(item.displayRevision ?? item.question.revision), item.paths)) {
            const named = chip(taskLabel(task));
            named.title = task.evidence;
            tags.append(named);
          }
        });
        const swap = button("Swap", () => { swapping = swapping === item.id ? null : item.id; redraw(); }), keep = button(kept.has(item.key) ? "Kept" : "Keep", () => {
          change(({ plans }) => { const found = findPaper(plans.find(({ id }) => id === plan.id), paper.id)?.paper; if (found) found.kept = kept.has(item.key) ? found.kept.filter(key => key !== item.key) : [...found.kept, item.key]; });
          redraw();
        });
        swap.title = "See other questions that could take its place"; swap.setAttribute("aria-expanded", String(swapping === item.id));
        keep.title = "A kept question stays when the paper is rebuilt"; keep.setAttribute("aria-pressed", String(kept.has(item.key)));
        acts.append(swap, keep);
      }
      const move = by => { const order = items.map((_, at) => at); order.splice(index + by, 0, order.splice(index, 1)[0]); exam.reorder(order); };
      const up = button("↑", () => move(-1)), down = button("↓", () => move(1)), out = button("×", () => exam.remove([index]));
      up.title = "Move earlier"; down.title = "Move later"; out.title = "Take out of the paper"; up.disabled = !index; down.disabled = index === items.length - 1;
      for (const each of [up, down, out]) each.setAttribute("aria-label", `${each.title}: question ${index + 1}`);
      acts.append(up, down, out);
      for (const each of acts.children) small(each);
      const side = element("div", "", "paper-card-side");
      side.append(element("strong", item.marks == null ? "marks ?" : plural(item.marks, "mark")), acts);
      box.append(element("span", String(index + 1), "paper-card-number"), body, side, tags);
      if (kept.has(item.key)) box.classList.add("kept");
      if (swapping === item.id && item.question) {
        const others = element("div", "", "paper-swap");
        others.append(element("p", "Looking for other questions…", "muted"));
        box.append(others);
        void alternativesFor(place, items, index).then(found => {
          if (!others.isConnected) return;
          if (!found?.length) return others.replaceChildren(element("p", "No unused question in the list could take its place. Widen the list above, or choose more topics.", "muted"));
          others.replaceChildren(element("p", `Alternatives for question ${index + 1}, ranked by marks, topic and difficulty:`, "muted"), ...found.map(({ question, reasons }) => {
            const other = element("div", "", "paper-other"), use = button("Use this", () => { swapping = null; message = `Question ${index + 1} swapped.`; exam.replace(index, question); }), about = element("div", "", "paper-card-tags");
            for (const words of [...reasons, ...topicsOn(question, question.paths).slice(0, 2), ...demandOf(question)]) about.append(chip(words));
            const words = element("span", question.paths?.length ? `${partNames(question.paths)} of: ${question.snippet ?? ""}` : question.snippet ?? "", "paper-card-words");
            other.append(words, element("small", `Q${question.label} · ${question.name ?? ""} · ${plural(question.marks, "mark")}${question.marks === item.marks ? "" : ` (now ${item.marks})`}`), about, small(use));
            return other;
          }));
        }, () => others.replaceChildren(element("p", "Other questions could not be read.", "muted")));
      }
      return box;
    };
    const meter = (have, want) => { const bar = element("span", "", "paper-meter"), fill = element("i"); fill.style.width = `${Math.min(100, want ? have / want * 100 : 100)}%`; if (want && have !== want) bar.classList.add("off"); bar.append(fill); return bar; };
    paper.takes.forEach((take, index) => {
      if (!several && index) return;
      const have = several ? held[index] : total, want = several ? take.marks : wanted, title = element("div", "", "paper-section");
      title.append(element("strong", several ? sectionName(paper, index) : "Questions"), meter(have, want), element("span", want ? `${have} of ${plural(want, "mark")}` : plural(have, "mark"), "muted"));
      if (several) title.append(element("span", takeName(take), "muted"));
      list.append(title);
      items.forEach((item, at) => { if (!several || sections.at[at] === index) list.append(card(item, at)); });
      if (want && have < want) {
        const gap = element("div", "", "paper-gap"), fill = button("Fill this gap", () => working(fill, () => fillPaper(place)));
        gap.append(`${plural(want - have, "mark")} to go · `, small(fill), " · or add questions from the list above");
        list.append(gap);
      }
    });

    // The checks, in sentences.
    const single = plan.single, checks = element("ul", "", "paper-checks"), number = index => `Question ${index + 1}`;
    const say = (fine, words, label, run) => { const line = element("li", "", fine ? "fine" : "mind"); line.append(element("span", fine ? "✓" : "!", "paper-dot"), element("span", words)); if (label) line.append(small(button(label, run))); checks.append(line); return line; };
    if (!items.length) say(false, "No questions yet. Build it, or add questions from the list above.");
    paper.takes.forEach((take, index) => { const want = take.marks, have = several ? held[index] : total, name = several ? sectionName(paper, index) : "The paper";
      if ((several || !index) && (several ? want : wanted) && items.length) { const aim = several ? want : wanted;
        if (have < aim) say(false, `${name} needs ${plural(aim - have, "more mark")}.`, "Fill it", () => fillPaper(place));
        else if (have > aim) say(false, `${name} has ${plural(have - aim, "mark")} more than planned.`); } });
    if (items.length && wanted && total === wanted && paper.takes.every(({ marks }, index) => !several || !marks || held[index] === marks)) say(true, several ? "Every section has its marks." : "The paper has its marks.");
    if (paper.takes.length > 1 && !sections.ordered) say(false, "The questions are not in the order of the sections, so no section headings are printed.", "Put them in order",
      () => exam.reorder(sections.at.map((at, index) => [at, index]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, index]) => index)));
    const standing = items.map(item => item.question?.plan && { ...item.question.plan, ...item.question.plan.on(item.paths), gone: outsideIn(item.question.plan.outside, item.paths) });
    const each = (test, words, limit = 3) => { const found = standing.flatMap((plan, index) => plan && test(plan) ? [index] : []); for (const index of found.slice(0, limit)) say(false, words(standing[index], index)); if (found.length > limit) say(false, `And ${found.length - limit} more like it.`); return found.length; };
    const lost = items.filter(({ question }) => !question).length, unknown = standing.filter(plan => plan?.taught === "unknown").length;
    if (lost) say(false, `${plural(lost, "question")} of this paper ${lost === 1 ? "is" : "are"} not in this library.`);
    if (items.length && (!plan.single || paper.excludeHistory !== false && history.length) &&
      !each(plan => plan.used.length, (plan, index) => `${number(index)} is also in ${plan.used.join(" and ")}.`))
      say(true, "No reuse found in the material checked.");
    const early = each(plan => plan.taught === "later", (plan, index) => `${number(index)} includes topics not taught by then: ${plan.missing.join(", ")}.`);
    const left = coverOf(plan, step, set) ? each(plan => plan.taught === "earlier" || plan.taught === "outside", (plan, index) => `${number(index)} is partly or wholly on topics ${single ? "this exam is not on" : "this leaves out"}.`) : 0;
    if (unknown) say(false, `The topics of ${plural(unknown, "question")} are not known, so they cannot be checked.`);
    if (items.length && tags?.found && !early && !left && unknown < items.length) say(true, plan.single ? "Every question checked is on the exam's topics." : "Everything checked here is taught by then.");
    if (items.length && tags?.found && !each(plan => plan.gone.length, (plan, index) => `${number(index)} has content no longer in the syllabus: ${plan.gone.map(({ topic }) => topic).join("; ")}.`)) say(true, "No question is marked as outside the current syllabus.");
    const side = element("div", "", "paper-side"), title = element("h3", "Check");
    side.append(title, checks, drawMix(plan, step, set, at, { ...paper, refs: items.map(({ key, paths, marks }) => ({ key, paths, marks })) }, "paper"));
    const cols = element("div", "", "paper-cols");
    cols.append(list, side);
    banner.replaceChildren(head, cols);
    head.append(historyControl(place));
    if (items.length) head.append(button("Coverage…", () => coverageMatrix(getBank(), [...exam.items()])));
    if (siblings(paper).length) head.append(button("Compare versions…", () => compareExams(getBank(),
      { title: paper.title || examName(plan), items: [...exam.items()], settings: versionSettings(paper) }, () => linkedVersions(paper))));

    // What needs the questions' parts read: their demands, and skills asked twice.
    const known = items.flatMap((item, index) => item.question?.plan ? [{ item, index }] : []);
    const taskCheck = paper.takes.some(take => take.task);
    const missingFacts = taskCheck && known.some(({ item }) => !facts.has(item.question.revision));
    void readFacts(known.map(({ item }) => item.question)).catch(() => false).then(read => {
      if (!cols.isConnected) return;
      if (!read) { if (taskCheck) say(false, "Task instructions could not be checked."); return; }
      if (missingFacts && known.every(({ item }) => facts.has(item.question.revision))) return redraw();
      if (taskCheck) for (const { item, index } of known) {
        const take = paper.takes[sections.at[index]];
        if (take.task && !matchesTask(take, item.question, item.paths)) say(false, `Question ${index + 1}: no matching ${taskLabel({ type: take.task, marks: take.taskMarks })} identified.`);
      }
      for (const add of fresh) add();
      const pairs = known.length > 1 ? repeatedSkills(known.map(({ item }) => asks(asTaken(item)))) : [];
      const titles = new Map((tags?.found?.points ?? []).map(([, , key, , title]) => [key, title]));
      for (const { a, b, skills, point } of pairs.slice(0, 4)) { const key = point.replace(/^\S+ /, ""), later = known[b];
        say(false, `${number(known[a].index)} and ${number(later.index)} both ask students to ${skills[0].command ?? "work"} on ${key} ${short(titles.get(key) ?? "")}.`, `Swap question ${later.index + 1}`, () => { swapping = later.item.id; redraw(); }); }
      if (known.length > 1 && !pairs.length) say(true, "No skill is asked for twice.");
    });
  }

  // Questions of the paper that ask for the same skill, each with an exchange.
  async function drawRepeats(items, { plan, step, set, paper, index: position }, warnings) {
    const known = items.flatMap((item, index) => item.question?.plan ? [{ item, index }] : []);
    if (known.length < 2 || !await readFacts(known.map(({ item }) => item.question)).catch(() => false) || !warnings.isConnected) return;
    const pairs = repeatedSkills(known.map(({ item }) => asks(asTaken(item))));
    if (!pairs.length) return;
    const titles = new Map((tags?.found?.points ?? []).map(([, , key, , title]) => [key, title])), name = (at, skill) => `Q${known[at].index + 1}${skill.path ? partNames([skill.path]) : ""}`;
    const line = element("p", "The same skill twice: ");
    line.append(pairs.slice(0, 4).map(({ a, b, skills, point }) => { const key = point.replace(/^\S+ /, ""), title = titles.get(key) ?? "";
      return `${name(a, skills[0])} and ${name(b, skills[1])} (${skills[0].command ? skills[0].command + ", " : ""}${key} ${short(title)})`; }).join("; ") + (pairs.length > 4 ? ` and ${pairs.length - 4} more` : "") + ". ");
    for (const at of [...new Set(pairs.map(({ b }) => b))].slice(0, 3)) {
      const { item, index } = known[at], swap = button(`Exchange Q${index + 1}`, async () => {
        swap.disabled = true;
        const offers = await offersFor(set, paper, items), old = asTaken(item), follow = await aimsFor(plan, step, set, position, openPlace()?.paper ?? paper).catch(() => null);
        if (!offers || !banner.contains(swap)) return;
        const fits = takesFor(paper, item.question, item.paths), found = alternative([...new Map(fits.flatMap(take => offers(paper.takes[take])).map(question => [question.key, question])).values()], old,
          known.filter(other => other.item !== item).map(({ item }) => asTaken(item)), { kind: set.kind, asks: question => asks(question, undefined, follow?.groupOf), whole: marksOf(paper), ...(follow ? { aims: follow.aims } : {}) });
        message = found ? `Q${index + 1} exchanged for ${found.paths?.length ? "parts of " : ""}another question of ${plural(old.marks, "mark")}.` : `No question of ${plural(old.marks, "mark")} in the list repeats less than Q${index + 1}.`;
        if (found) exam.replace(index, found); else drawBanner(exam.items());
      });
      swap.title = "Put a question of the same marks in its place, one that repeats less of what the others ask for";
      line.append(small(swap), " ");
    }
    warnings.append(line);
  }
  // What the banner was drawn for, and what the last suggestion did.
  let bannerFor = null, message = "";
  function paperChanged(items) {
    const next = JSON.stringify([examStore.schemes.open, items.map(item => [item.id, item.marks, item.question?.plan?.on(item.paths).taught, item.question?.plan?.used, item.question?.plan?.outside])]);
    if (next === bannerFor) return;
    bannerFor = next;
    drawBanner(items);
    message = "";
  }

  // ---- The page ----
  async function readEditions() {
    const bank = getBank();
    if (!bank?.syllabusEditions) return;
    if (editionsOf?.bank === bank && editionsOf.from === bank.loadedFile) return editionsOf.work;
    const asked = editionsOf = { bank, from: bank.loadedFile };
    asked.work = readEditionList(bank).catch(cause => { if (editionsOf === asked) editionsOf = null; throw cause; });
    return asked.work;
  }
  async function readEditionList(bank) {
    const found = await patiently(() => bank.syllabusEditions(editions?.bank === bank ? editions.reading : undefined));
    if (getBank() !== bank || !found.editions) return;
    // After another reading is saved, what is held stays in use until read again:
    // on a slow disk that takes long, and most of it has not changed.
    if (editions?.bank !== bank) contents = new Map();
    else if (editions.reading !== found.reading) for (const [id, { edition }] of contents) void readContent(edition).catch(() => {});
    editions = { bank, reading: found.reading, list: found.editions.filter(({ topics }) => topics) };
  }
  // An edition's content, in order: { key, label, title, point, above, below }.
  // point: a statement or an item of one, not a heading.
  // A save that lands during a read stops it (LibraryChanged): while papers are
  // imported one lands every few seconds, so the read is asked again.
  async function patiently(read, tries = 8) {
    for (let turn = 1; ; turn++) {
      try { return await read(); }
      catch (cause) { if (turn >= tries || !["LibraryChanged", "AbortError"].includes(cause?.name)) throw cause; }
    }
  }
  const contentReads = new Map();
  function contentOf(edition) {
    if (contents.has(edition.id)) return Promise.resolve(contents.get(edition.id));
    return readContent(edition);
  }
  function readContent(edition) {
    const bank = getBank(), held = contentReads.get(edition.id);
    if (held?.bank === bank) return held.work;
    const work = takeContent(bank, edition).finally(() => { if (contentReads.get(edition.id)?.work === work) contentReads.delete(edition.id); });
    contentReads.set(edition.id, { bank, work });
    return work;
  }
  async function takeContent(bank, edition) {
    const { nodes, makeup } = await patiently(() => bank.syllabusEdition({ editions: [edition.id] }));
    if (getBank() !== bank) throw new Error("Another library was opened.");
    const headings = new Map(nodes.filter(node => node.address && node.facet === "content" && !node.withdrawn)
      .map(({ id, parent, kind, address, label, title, text }) => { const point = !["discipline", "topic"].includes(kind);
        return [id, { key: address, label: point ? address : label ?? "", title: title ?? text ?? "", point, parent, below: [] }]; }));
    const roots = [];
    for (const heading of headings.values()) { heading.above = headings.get(heading.parent) ?? null; (heading.above?.below ?? roots).push(heading); }
    // Assessment objectives by node, each as the topmost it is under.
    const aims = new Map(nodes.filter(({ facet }) => facet === "objective").map(node => [node.id, node])), objectives = new Map();
    for (const node of aims.values()) { let top = node; while (aims.has(top.parent)) top = aims.get(top.parent); objectives.set(node.id, { key: top.address, title: top.title ?? top.text ?? "" }); }
    const content = { edition, roots, headings: [...headings.values()], makeup, objectives };
    contents.set(edition.id, content);
    return content;
  }
  const editionName = edition => `${syllabusLabel(edition.board, edition.code, edition.title)} (${edition.last && edition.last !== edition.first ? `${edition.first}–${edition.last}` : `from ${edition.first}`})`;
  const editionOf = topic => editions?.list.find(({ board, code, first }) => board === topic.board && code === topic.code && first === topic.first);
  const usedEditions = plan => [...new Set(plan.steps.flatMap(step => step.topics.map(editionOf)))].filter(Boolean);

  let drawing = 0;
  // Read what the page needs, then draw it; what is known already is drawn at once.
  // quiet: the page is in view already, and is drawn again only for what is new.
  let drawnOf = null;
  const known = () => [questions, tags?.found, editions, contents, contents.size, examStore.note, examStore.schemes.current];
  async function open(quiet = false) {
    const run = ++drawing;
    read();
    if (!quiet || !view.childElementCount) { shown = current()?.id ?? null; render(); }
    const draw = () => { if (run === drawing && !$("plan-view").hidden && known().some((each, index) => each !== drawnOf?.[index])) { if (typing()) due = true; else render(); } };
    // The syllabuses give the topics and the papers to choose from. They are soon
    // read; what the questions are tagged with can take long, or fail.
    try {
      await readEditions();
      const plan = current();
      if (plan) await Promise.all(usedEditions(plan).map(contentOf));
      draw();
    } catch (cause) { examStore.note = `The saved syllabuses could not be read: ${cause.message}`; }
    try {
      await ready();
      const plan = current();
      if (plan) await readTags(plan);
    } catch (cause) { examStore.note = `The questions' topics could not be read: ${cause.message}`; }
    draw();
  }
  // A field in use is not drawn again until it is left.
  let due = false;
  const typing = () => view.contains(document.activeElement) && document.activeElement.matches('input[type="text"], input[type="number"], select');
  view.addEventListener("focusout", () => { if (due) setTimeout(() => { if (due && !typing() && !$("plan-view").hidden) render(); }, 300); });

  function field(value, label, save, className = "") {
    const input = element("input", "", className);
    input.type = "text"; input.value = value; input.placeholder = label; input.maxLength = 160;
    input.setAttribute("aria-label", label);
    input.oninput = () => save(input.value);
    return input;
  }
  // Kept as it is typed; the page is not drawn again, so moving on keeps its place.
  function amount(value, label, save, focus) {
    const input = element("input", "", "plan-amount");
    input.type = "number"; input.min = 1; input.max = 999; input.value = value ?? ""; input.dataset.focus = focus;
    input.setAttribute("aria-label", label);
    input.oninput = () => save(Number(input.value) > 0 ? Math.round(Number(input.value)) : null);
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
  const questionCount = papers => papers.reduce((sum, paper) => sum + paper.refs.length, 0);
  const agree = (count, what) => !count || confirm(`Remove ${what}? ${plural(count, "chosen question")} will be lost from the scheme.`);

  function render() {
    due = false;
    drawnOf = known();
    const scrolled = []; for (let node = view; node; node = node.parentElement) if (node.scrollTop) scrolled.push([node, node.scrollTop]);
    const plan = examStore.schemes.plans.find(({ id }) => id === shown) ?? current(), focus = document.activeElement?.dataset?.focus, inside = view.contains(document.activeElement);
    shown = plan?.id ?? null;
    const lists = [...view.querySelectorAll("[data-scroll]")].map(node => [node.dataset.scroll, node.scrollTop]);
    drawActions(plan);
    const notices = [examStore.problem, !examStore.local && examStore.note].filter(Boolean).map(text => element("p", text, "notice"));
    if (examStore.local) {
      const status = element("p", examStore.note || examStore.location, "muted");
      status.id = "plan-authoring-status";
      status.setAttribute("role", "status");
      notices.push(status);
    }
    $("plan-page-title").textContent = plan?.template ? "Exam template" : plan?.single ? "Exam structure" : "Scheme of work";
    const settle = () => {
      for (const [name, top] of lists) { const node = view.querySelector(`[data-scroll="${CSS.escape(name)}"]`); if (node) node.scrollTop = top; }
      if (inside && focus) (view.querySelector(`[data-focus="${CSS.escape(focus)}"]`) ?? actions.querySelector(`[data-focus="${CSS.escape(focus)}"]`))?.focus({ preventScroll: true });
      for (const [node, top] of scrolled) node.scrollTop = top;
    };
    if (plan?.single) { view.replaceChildren(...notices, ...drawSingle(plan)); return settle(); }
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
    const year = drawYear(plan, yearState, { name: step => stepName(plan, step), drawn: render, editStep,
      edit: change => editPlan(plan => { const next = change(plan.calendar); if (next === null) delete plan.calendar; else if (next) plan.calendar = next; }),
      go: id => document.getElementById("step-" + id)?.scrollIntoView({ behavior: "smooth", block: "start" }) });
    view.replaceChildren(...notices, title, year, steps, more, ...drawCheck(plan), ...(!examStore.local ? [element("p", examStore.schemesKey
      ? "Kept in this browser. Save it to a file to keep a copy or move it." : "This library was opened without a place to keep schemes. Save to a file before you close this tab.", "muted")] : []));
    settle();
  }

  // A one-off exam: what it is on and how it is made up, before its questions.
  // A template or a parallel version is its own one-off structure. Never
  // overwrite a source exam, and never inherit its question or audio links.
  function useTemplate(id) {
    const source = examStore.schemes.plans.find(plan => plan.id === id && plan.template);
    if (!source) return;
    const step = source.steps[0], copy = structureOf(step.sets[0].papers[0], step.topics, examName(source) + " (copy)");
    change(store => store.plans.push(copy));
    picking = null;
    showPlan(copy.id);
  }

  function saveTemplate(place) {
    const { plan, step, set, index, paper } = place;
    const name = prompt("Name this reusable exam structure. Questions, covers, inserts and recordings are not copied.",
      paper.title || plan.title || "Exam template")?.trim();
    if (!name) return;
    const template = structureOf(paper, coveredBy(plan, step, set, index), name.slice(0, 160));
    template.template = true;
    change(store => store.plans.push(template));
    if ($("plan-view").hidden) {
      message = examStore.note || "Template added to Assessments → Exam templates.";
      drawBanner(exam.items());
    } else showPlan(template.id);
  }

  function versionsDialog() {
    const place = openPlace(), bank = getBank(), items = [...exam.items()];
    if (!place || !items.length) return;
    const { plan, step, set, index, paper } = place;
    const dialog = element("dialog"), body = element("div", "", "dialog-body"), header = element("header", "", "panel-header");
    dialog.setAttribute("aria-label", "Parallel exam versions");
    const title = paper.title || plan.title || "Exam";
    header.append(element("h2", "Parallel exam versions"), button("Close", () => dialog.close()));
    const count = element("select"), label = element("label", "Make ");
    count.add(new Option("Version B", 1));
    count.add(new Option("Versions B and C", 2));
    label.append(count);
    const status = element("p", "", "muted"), result = element("div"), actions = element("div", "", "actions");
    status.setAttribute("role", "status");
    const same = () => dialog.open && bank === getBank() && openPlace()?.paper.id === paper.id &&
      exam.items().length === items.length && items.every((item, i) => exam.items()[i] === item);
    const build = button("Find replacements", async () => {
      result.replaceChildren();
      if (!same()) { status.textContent = "The exam changed. Open Versions again."; return; }
      if (items.some(item => !item.question || !item.marks || item.checkingMarks || item.displayRevision !== item.question.revision)) {
        status.textContent = "Check that every question is available, current and has known marks first.";
        return;
      }
      count.disabled = build.disabled = true;
      status.textContent = "Comparing replacements from the filtered question list…";
      try {
        const offers = await offersFor(set, paper, items);
        if (!offers || !same()) throw new Error("The exam or library changed. Open Versions again.");
        const groups = groupFinder(mixTopics(plan, step, set, index));
        const { at, ordered } = sectioned(paper, items);
        if (!ordered) throw new Error("Put the sections in order before generating versions.");
        const { versions, missing } = parallelPapers({ items, sections: at, pools: paper.takes.map(take => offers(take)),
          asks: question => asks(question, undefined, groups), count: Number(count.value) });
        if (!versions) throw new Error(`Could not fill Question ${missing} without reuse. Widen the filters or try fewer versions. Nothing was added.`);
        const copies = versions.map((version, i) => {
          const copy = structureOf(paper, coveredBy(plan, step, set, index), title.slice(0, 145) + " · Version " + "BC"[i]);
          copy.steps[0].sets[0].papers[0].refs = version.map(({ question }) => exam.referenceFor(question));
          return copy;
        });
        status.textContent = "Same marks and question type in each slot. Check the proposed matches; difficulty may be estimated or unknown.";
        versions.forEach((version, i) => {
          const details = element("details"), list = element("ol");
          const similar = version.filter(match => match.level >= .999).length;
          details.append(element("summary", `${copies[i].title} · ${similar}/${items.length} with matching difficulty`), list);
          for (const { question, topic, level } of version) list.append(element("li",
            [question.name, `Q${question.label}`, question.paths?.length && partNames(question.paths), plural(question.marks, "mark"),
              topic < .999 && (topic ? "partial topic match" : "topic unverified"), level < .999 && "difficulty differs or unknown"].filter(Boolean).join(" · ")));
          result.append(details);
        });
        const accept = button("Add to one-off exams", async () => {
          if (!same()) { status.textContent = "The exam changed. Open Versions again."; return; }
          accept.disabled = build.disabled = count.disabled = true;
          change(store => {
            const owner = store.plans.find(p => p.id === plan.id), source = owner && findPaper(owner, paper.id)?.paper;
            if (!source) throw new Error("The original exam is no longer available.");
            source.versionGroup ??= newId();
            for (const copy of copies) copy.steps[0].sets[0].papers[0].versionGroup = source.versionGroup;
            store.plans.push(...copies);
          });
          await examStore.flush();
          if (!dialog.open || bank !== getBank()) return;
          annotate();
          explorer.planChanged();
          drawBanner(exam.items());
          status.textContent = examStore.note || "Added to Assessments. The original exam has not changed.";
          result.replaceChildren(...copies.map(copy => button("Open " + copy.title, () => {
            dialog.close();
            void openPaper(copy, copy.steps[0].sets[0].papers[0].id);
          })));
        });
        accept.className = "primary";
        result.append(accept);
      } catch (error) { status.textContent = error.message; }
      finally { count.disabled = build.disabled = false; }
    });
    count.onchange = () => { result.replaceChildren(); status.textContent = ""; };
    actions.append(label, build);
    body.append(element("p", `Use “${title}” as version A. Replace every question, including kept ones, with different questions on similar topics. Reattach any needed inserts and audio separately.`),
      actions, status, result);
    dialog.append(header, body);
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
  }

  function drawSingle(plan) {
    const step = plan.steps[0], set = step?.sets[0], paper = set?.papers[0];
    if (!paper) return [element("p", "This exam has lost its paper. Delete it and start another.", "notice")];
    const strip = element("ol", "", "guide-steps");
    ["Structure", "Questions", "Preview and print"].forEach((name, index) => { const item = element("li", `${index + 1} · ${name}`); if (!index) item.setAttribute("aria-current", "step"); strip.append(item); });
    const title = field(plan.title, "Name of the exam, such as Year 10 Physics quiz", value => { editPlan(plan => { plan.title = value; const set = plan.steps[0].sets[0]; set.title = set.papers[0].title = value; }); }, "plan-title");
    const on = element("section", "", "plan-step guide-block"), made = element("section", "", "plan-step guide-block"), chips = element("div", "", "plan-topics");
    on.append(element("h2", "What is it on?"), element("p", "Choose topics, or single points, of a saved syllabus. Suggestions and the checks on the paper go by them.", "muted"));
    for (const topic of step.topics) {
      const chip = element("span", short(topicName(topic)), "plan-topic");
      chip.title = topicName(topic);
      chip.append(small(act("×", () => editStep(step.id, step => { step.topics = step.topics.filter(other => topicId(other) !== topicId(topic)); }), `Remove ${topicName(topic)}`)));
      chips.append(chip);
    }
    const choose = act(picking === step.id ? "Done choosing" : step.topics.length ? "Change topics…" : "Choose topics…", () => { picking = picking === step.id ? null : step.id; }, "", `topics:${step.id}`);
    choose.setAttribute("aria-expanded", String(picking === step.id));
    chips.append(choose);
    on.append(chips);
    if (picking === step.id) on.append(drawPicker(plan, { id: step.id, topics: step.topics, save: topics => editStep(step.id, step => { step.topics = topics; }) }));
    made.append(element("h2", "How is it made up?"), element("p", "Set the marks, the type of question and the time. Divide it into sections for parts of different kinds, each with topics of its own.", "muted"),
      drawTakes(plan, set, paper, change => editSet(set.id, set => change(set.papers[0])), () => {}, step.topics), drawMix(plan, step, set, 0, paper));
    const next = button(paper.refs.length ? `Open its ${plural(paper.refs.length, "question")} →` : "Next: choose questions →", () => void openPaper(examStore.schemes.plans.find(({ id }) => id === plan.id), paper.id));
    next.classList.add("primary");
    const foot = element("div", "", "guide-next");
    const latest = () => examStore.schemes.plans.find(each => each.id === plan.id);
    if (plan.template) {
      next.textContent = "Use template →";
      next.onclick = () => useTemplate(plan.id);
    } else {
      if (!paper.refs.length && step.topics.length) {
        const generate = button("Generate exam", async () => {
          const current = latest(), source = current?.steps[0].sets[0].papers[0];
          if (!source || source.refs.length) return;
          if (source.takes.some(take => !Number.isInteger(take.marks) || take.marks < 1 || take.marks > 999)) {
            messageBox.textContent = "Set the marks for each section (1–999) before generating.";
            return;
          }
          generate.disabled = true;
          messageBox.textContent = "Reading the selected topics…";
          try {
            await openPaper(current, source.id);
            const place = openPlace();
            if (place?.paper.id !== source.id || exam.items().length) return;
            message = "Generating the exam from the filtered list…";
            drawBanner([]);
            await fillPaper(place);
          } catch (error) {
            messageBox.textContent = message = "Could not generate the exam. " + error.message;
            if (openPlace()?.paper.id === source.id) drawBanner(exam.items());
          } finally { generate.disabled = false; }
        });
        const messageBox = element("span", "", "muted");
        messageBox.setAttribute("role", "status");
        generate.className = "primary";
        next.classList.remove("primary");
        next.textContent = "Choose manually →";
        foot.append(generate, messageBox);
      }
      foot.append(button("Save template…", () => {
        const source = latest();
        if (source) saveTemplate({ plan: source, ...findPaper(source, paper.id) });
      }));
    }
    foot.append(next);
    if (!step.topics.length) foot.append(element("span", "Without topics Peep cannot suggest questions. You can still add them by hand.", "muted"));
    return [strip, title, on, made, foot];
  }

  function create() { change(store => { const plan = makePlan(""); store.plans.push(plan); store.current = shown = plan.id; }); picking = null; }
  function drawActions(plan) {
    const picker = element("input");
    picker.type = "file"; picker.accept = ".json,application/json"; picker.hidden = true;
    picker.onchange = async () => {
      const [file] = picker.files, key = examStore.schemesKey, bank = getBank();
      if (!file) return;
      try {
        const opened = JSON.parse(await file.text());
        if (opened?.format !== FILE) throw new Error("This is not a scheme of work saved by Peep.");
        if (!(opened.version <= VERSION)) throw new Error("This scheme was saved by a newer version of Peep.");
        if (key !== examStore.schemesKey || bank !== getBank()) return;
        const plan = cleanPlan(opened.plan);
        plan.id = newId();
        await include([...papersOf(plan)].flatMap(({ paper }) => readRefs(paper.refs)));
        if (key !== examStore.schemesKey || bank !== getBank()) return;
        for (const { paper } of papersOf(plan)) { delete paper.versionGroup; paper.refs = matchRefs(readRefs(paper.refs), questions); paper.settings &&= readSettings(paper.settings); }
        const missing = [...papersOf(plan)].flatMap(({ paper }) => paper.refs).filter(ref => !questions.has(ref.key)).length;
        change(store => { store.plans.push(plan); store.current = shown = plan.id; });
        if (missing) examStore.note = `${plural(missing, "question")} of ${file.name} ${missing === 1 ? "is" : "are"} not in this library.`;
        await open();
      } catch (error) { examStore.note = `Could not open ${file.name}. ${error instanceof SyntaxError ? "This is not a scheme of work saved by Peep." : error.message}`; render(); }
    };
    const pickFile = button("Open file…", () => picker.click());
    const listed = examStore.schemes.plans.filter(each => !each.single || each.id === plan?.id);
    const others = listed.length > 1 ? [select(listed.map(({ id, title, single }, index) => [id, single ? `One-off exam: ${title || "untitled"}` : title || `Untitled scheme ${index + 1}`]), plan.id, "Scheme shown",
      id => { change(store => { store.current = shown = id; }); picking = addingSeries = null; void open(); })] : [];
    actions.replaceChildren(modeSwitch(), ...others, act("New scheme", create), pickFile, picker, ...(plan ? [
      button("Save to file", () => {
        const copy = structuredClone(plan);
        for (const { paper } of papersOf(copy)) paper.refs = fileRefs(paper.refs.map(ref => ({ ...ref, question: questions.get(ref.key), source: questions.get(ref.key)?.name })));
        saveFile(new Blob([JSON.stringify({ format: FILE, version: VERSION, plan: copy }, null, 2)], { type: "application/json" }), plan.title || "Scheme of work", "peep-scheme.json");
      }),
      act("Copy without questions", () => change(store => { const copy = copyPlan(store.plans.find(({ id }) => id === plan.id)); store.plans.push(copy); store.current = shown = copy.id; }), "Copy the units and papers, without their questions, for another year or class"),
      act("Delete", () => {
        if (!confirm(`Delete ${plan.title || "this scheme"} and everything in it? Save it to a file first if you may want it again.`)) return;
        const wasOpen = examStore.schemes.open?.plan === plan.id;
        change(store => { store.plans = store.plans.filter(({ id }) => id !== plan.id); store.current = store.plans.find(each => !each.single)?.id ?? null; if (wasOpen) store.open = null; });
        shown = examStore.schemes.current;
        if (wasOpen) closed();
      }, "Delete this scheme"),
    ] : []));
    // A one-off exam has no scheme to add to or copy.
    if (plan?.single) {
      for (const node of [...actions.children]) if (["New scheme", "Open file…", "Copy without questions"].includes(node.textContent)) node.remove();
      const back = element("a", "← All exams");
      back.href = "#assessments";
      back.onclick = () => { if (openPlace()) leave(); };
      actions.prepend(back);
    }
  }
  // The open paper went with what was removed: Assessments shows its own draft again.
  function closed() { annotate(); bind(); explorer.planChanged({}); drawBanner([]); drawStart(); }
  const closeIfGone = () => { if (examStore.schemes.open && !openPlace()) { change(store => { store.open = null; }); closed(); } };

  function drawStep(plan, step, index, topics) {
    const test = isTest(step), name = stepName(plan, step), item = Object.assign(element("li", "", test ? "plan-step plan-test" : "plan-step"), { id: "step-" + step.id }), head = element("div", "", "plan-step-head"), last = plan.steps.length - 1;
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
      const chip = element("span", `${several ? topic.code + " " : ""}${short(topicName(topic))}`, "plan-topic"), before = !test && plan.steps.slice(0, index).find(step => !isTest(step) && step.topics.some(other => topicId(other) === topicId(topic)));
      chip.title = topicName(topic);
      if (before) chip.append(element("small", `again, after ${stepName(plan, before)}`));
      if (test && step.topics.includes(topic)) chip.append(element("small", "added"));
      chip.append(small(act("×", () => editStep(step.id, (step, at, plan) => coverTopics(plan, step, topicsAt(plan, step).filter(other => topicId(other) !== topicId(topic)))), `${test ? "Leave out" : "Remove"} ${topicName(topic)}`)));
      chips.append(chip);
    }
    for (const topic of test ? unitTopics(plan, step).filter(topic => step.without.includes(topicId(topic))) : []) {
      const chip = element("span", `${several ? topic.code + " " : ""}${short(topicName(topic))}`, "plan-topic plan-without");
      chip.append(small(act("Put back", () => editStep(step.id, step => { step.without = step.without.filter(id => id !== topicId(topic)); }), `Put back ${topicName(topic)}`)));
      chips.append(chip);
    }
    const choose = act(picking === step.id ? "Done choosing" : covered.length ? "Change topics…" : "Choose topics…", () => { picking = picking === step.id ? null : step.id; }, "", `topics:${step.id}`);
    choose.setAttribute("aria-expanded", String(picking === step.id));
    chips.append(choose);
    item.append(head, ...(test ? [drawUnits(plan, step, index), drawTopics(step, covered, chips)] : [chips]));
    if (picking === step.id) item.append(drawPicker(plan, { id: step.id, topics: covered, save: topics => editStep(step.id, (step, at, plan) => coverTopics(plan, step, topics)) }));
    for (const set of step.sets) item.append(drawSet(plan, step, set, index, topics));
    const add = element("div", "", "plan-add");
    add.append(element("span", test ? "For this test, add" : "For this unit, add", "muted"),
      act("Class material", () => addSet(step, "class", "Worksheet"), "", `class:${step.id}`), act("Revision", () => addSet(step, "revision", "Revision"), "", `revision:${step.id}`),
      act(test ? "Exam papers…" : "Test or exam series…", () => { addingSeries = addingSeries === step.id ? null : step.id; }, "", `series:${step.id}`));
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
    const left = covered.length - added, out = unitTopics(examStore.schemes.plans.find(({ id }) => id === shown), step).length - left;
    fold.append(element("summary", [`${plural(covered.length, "topic")}`, out && `${out} left out`, added && `${added} added`].filter(Boolean).join(" · ")), chips);
    fold.open = unfolded.has(id) || picking === step.id;
    fold.ontoggle = () => { if (fold.open) unfolded.add(id); else unfolded.delete(id); };
    return fold;
  }
  const addSet = (step, kind, title, papers = [makePaper(title)], scope) => editStep(step.id, (step, at, plan) => {
    const same = step.sets.filter(set => set.kind === kind).length, name = same && title ? `${title} ${same + 1}` : title;
    if (papers.length === 1 && papers[0].title === title) papers[0].title = name;
    const set = makeSet(kind, name, papers, isTest(step) && scope !== "some" ? "step" : scope);
    if (scope === "some") { set.topics = [...topicsAt(plan, step)]; picking = set.id; }
    step.sets.push(set);
  });

  // The content of one edition with a box each. A ticked topic holds all below it;
  // clearing one of those leaves its neighbours ticked. target: { id, topics
  // (those ticked), save(topics), within (offer only these and what they hold) }.
  function drawPicker(plan, target) {
    const box = element("div", "", "plan-picker");
    if (!editions) { box.append(element("p", "Reading saved syllabuses…", "muted")); return box; }
    if (!editions.list.length) { box.append(element("p", "No saved syllabus has topics yet. Add one under Syllabuses.")); return box; }
    const pinned = edition => pins.has(syllabusMark(boardValue(edition.board, edition.qualification), edition.code));
    const { within } = target, latest = target.topics.at(-1) ?? within?.at(-1) ?? plan.steps.findLast(step => step.topics.length)?.topics.at(-1);
    if (within && !within.length) { box.append(element("p", "Choose the topics of this unit first.")); return box; }
    const offered = within && new Set(within.map(editionOf)), list = editions.list.filter(edition => !offered || offered.has(edition)).sort((a, b) => pinned(b) - pinned(a));
    if (!list.length) { box.append(element("p", "The syllabus of these topics is not saved in this library.")); return box; }
    const edition = list.find(({ id }) => id === pickEdition) ?? (latest && editionOf(latest)) ?? list[0], content = contents.get(edition.id);
    const chooser = element("label", "Syllabus ");
    chooser.append(select(list.map(edition => [String(edition.id), editionName(edition)]), String(edition.id), "Syllabus", id => { pickEdition = Number(id); }));
    box.append(chooser);
    if (!content && failedContent?.id === edition.id) {
      const again = element("p", `The topics could not be read: ${failedContent.words} `, "notice");
      again.append(act("Try again", () => { failedContent = null; }));
      box.append(again);
      return box;
    }
    if (!content) {
      box.append(element("p", "Reading its topics…", "muted"));
      contentOf(edition).then(() => { if (picking === target.id && !$("plan-view").hidden && !typing()) render(); }, cause => { failedContent = { id: edition.id, words: cause.message }; if (picking === target.id && !$("plan-view").hidden) render(); });
      return box;
    }
    const asTopic = ({ key, label, title }) => ({ board: edition.board, code: edition.code, first: edition.first, key, label, title });
    const idOf = heading => topicId(asTopic(heading)), here = new Set(target.topics.map(topicId)), offer = within && new Set(within.map(topicId)), elsewhere = new Map();
    // Headings with something ticked, or offered, further down.
    const above = ids => new Set(content.headings.filter(heading => ids.has(idOf(heading))).flatMap(heading => { const path = []; for (let up = heading.above; up; up = up.above) path.push(idOf(up)); return path; }));
    const partly = above(here), towards = offer && above(offer);
    if (!within) plan.steps.forEach(other => { if (other.id !== target.id && !isTest(other)) for (const topic of other.topics) elsewhere.set(topicId(topic), [...(elsewhere.get(topicId(topic)) ?? []), stepName(plan, other)]); });
    const under = heading => [heading, ...heading.below.flatMap(under)];
    const branch = (headings, held, inside) => {
      const rows = element("ul");
      for (const heading of headings) {
        const id = idOf(heading), offered = inside || !offer || offer.has(id);
        if (!offered && !towards.has(id)) continue;
        const row = element("li"), label = element("label", "", "check"), check = element("input"), places = elsewhere.get(id);
        check.type = "checkbox"; check.checked = held || here.has(id); check.indeterminate = !check.checked && partly.has(id); check.disabled = !offered; check.dataset.focus = "pick:" + id;
        check.onchange = () => {
          const inside = new Set(under(heading).map(idOf));
          let topics = target.topics.filter(topic => !inside.has(topicId(topic)));
          if (check.checked) topics.push(asTopic(heading));
          else {
            // A heading above that holds it gives way to the rest of what it holds.
            const path = [heading], holds = each => topics.some(topic => topicId(topic) === idOf(each));
            while (path.at(-1).above) path.push(path.at(-1).above);
            const top = path.findLastIndex(holds);
            if (top > 0) {
              const opened = path.slice(1, top + 1), gone = new Set(opened.map(idOf));
              topics = topics.filter(topic => !gone.has(topicId(topic)));
              for (const each of opened.flatMap(({ below }) => below)) if (!path.includes(each) && !holds(each)) topics.push(asTopic(each));
            }
          }
          const order = new Map(content.headings.map((each, index) => [idOf(each), index]));
          const mine = topics.filter(topic => order.has(topicId(topic))).sort((a, b) => order.get(topicId(a)) - order.get(topicId(b)));
          target.save([...topics.filter(topic => !order.has(topicId(topic))), ...mine]);
          render();
          void readTags(current()).then(() => { if (!$("plan-view").hidden && !typing()) render(); });
        };
        label.append(check, ...typeset(topicName(heading)));
        if (places) label.append(element("small", places.join(", ")));
        if (heading.below.length) {
          const fold = element("details"), summary = element("summary"), name = `${within ? target.id : ""}:${id}`;
          // A syllabus has over a thousand points: a fold is filled when opened.
          const fill = () => { if (fold.open && fold.childElementCount === 1) fold.append(branch(heading.below, held || here.has(id), inside || Boolean(offer?.has(id)))); };
          fold.open = folds.get(name) ?? (!heading.above || Boolean(towards?.has(id) || offer?.has(id)));
          fold.ontoggle = () => { folds.set(name, fold.open); fill(); };
          summary.append(label);
          fold.append(summary);
          fill();
          row.append(fold);
        } else row.append(label);
        rows.append(row);
      }
      return rows;
    };
    const tree = element("div", "", "plan-picker-tree");
    tree.dataset.scroll = `picker:${target.id}:${edition.id}`;
    tree.append(branch(content.roots, false, false));
    box.append(tree);
    return box;
  }

  const scopesOf = step => Object.entries(SCOPES).filter(([key]) => !isTest(step) || key !== "taught").map(([key, words]) => [key, key === "step" && isTest(step) ? "this test" : words]);
  // Papers for a new exam series: one blank paper, or those a syllabus route takes.
  function drawSeriesForm(plan, step) {
    const form = element("div", "", "plan-picker"), choices = [{ name: "One paper, marks and types set below", papers: name => [makePaper(name)] }], test = isTest(step);
    for (const edition of usedEditions(plan)) {
      const makeup = contents.get(edition.id)?.makeup;
      if (!makeup) continue;
      const top = makeup.components.filter(({ parent }) => parent == null);
      const paper = parts => makePaper(parts.map(paperTitle).join(" or "), { minutes: parts.every(({ duration }) => duration === parts[0].duration) ? parts[0].duration : null,
        takes: [makeTake({ board: edition.board, code: edition.code, components: parts.map(({ code }) => code) }, parts.every(({ marks }) => marks === parts[0].marks) ? parts[0].marks : null)] });
      const routes = makeup.routes.length ? makeup.routes : top.length ? [{ title: "all papers", members: top.map(({ code }) => ({ code })) }] : [];
      for (const route of routes) {
        const groups = new Map();
        for (const { code, group } of route.members) { const part = top.find(component => component.code === code); if (part) groups.set(group || code, [...(groups.get(group || code) ?? []), part]); }
        if (groups.size) choices.push({ name: `${syllabusLabel(edition.board, edition.code, edition.title)}: ${route.title} (${plural(groups.size, "paper")})`, papers: () => [...groups.values()].map(paper) });
      }
    }
    const title = element("input"), papers = element("select"), name = element("label", "Name "), made = element("label", "Papers "), covers = element("label", "Covers ");
    const scope = element("select");
    for (const [key, words] of scopesOf(step)) scope.append(new Option(words, key, false, key === (test ? "step" : KINDS.series.scope)));
    covers.append(scope);
    title.type = "text"; title.value = test ? "Exam papers" : "Unit test"; title.maxLength = 160;
    choices.forEach((choice, index) => papers.append(new Option(choice.name, index)));
    name.append(title); made.append(papers);
    form.append(name, covers, made, act("Add", () => { const named = title.value.trim() || "Exam"; addSet(step, "series", named, choices[papers.value].papers(named), scope.value); addingSeries = null; }), act("Cancel", () => { addingSeries = null; }));
    return form;
  }

  // What a paper is made of, a line for each type of question: so many marks from
  // any type, a format, or a paper of a syllabus the scheme uses; where there are
  // several sections, their names and on which topics of those covered; and its time.
  function drawTakes(plan, set, paper, edit, changed, covered) {
    const box = element("div", "", "plan-takes"), options = new Map([["", "any type"], ...Object.entries(choiceName).map(([type, name]) => [JSON.stringify({ type }), name.toLowerCase()])]);
    const parts = new Map();
    for (const edition of usedEditions(plan)) for (const part of contents.get(edition.id)?.makeup?.components.filter(({ parent }) => parent == null) ?? []) {
      const key = JSON.stringify({ board: edition.board, code: edition.code, components: [part.code] });
      parts.set(key, part);
      options.set(key, `${edition.code} ${paperTitle(part)}`);
    }
    // The time the real papers give these marks, offered while none is set.
    const usual = takes => { const each = takes.map(({ marks, like }) => {
      const paces = new Set((like?.components ?? []).map(code => { const part = parts.get(JSON.stringify({ ...like, components: [code] })); return part?.marks && part.duration ? part.duration / part.marks : null; }));
      return marks && paces.size === 1 && !paces.has(null) ? marks * [...paces][0] : null;
    });
      return each.includes(null) ? "" : String(Math.round(each.reduce((sum, value) => sum + value, 0))); };
    const time = amount(paper.minutes, `Minutes for ${paper.title || "this paper"}`, minutes => edit(paper => {
      if (paper.settings && (!paper.settings.time || paper.settings.time === timeText(paper.minutes))) paper.settings.time = minutes ? timeText(minutes) : "";
      paper.minutes = minutes;
    }), `time:${paper.id}`);
    time.placeholder = usual(paper.takes);
    let picker = null;
    if (paper.takes.length > 1) box.classList.add("plan-sections");
    paper.takes.forEach(({ title, marks, like, topics, task, taskMarks }, index) => {
      const line = element("div", "", "plan-take"), own = like ? JSON.stringify(like) : "", choices = new Map(options);
      if (!choices.has(own)) choices.set(own, likeName(like));
      if (paper.takes.length > 1) line.append(field(title, sectionName({ takes: paper.takes.map(take => ({ ...take, title: "" })) }, index), value => { edit(paper => { paper.takes[index].title = value; }); }, "plan-section"));
      line.append(amount(marks, `Marks from ${likeName(like)}`, value => { const now = edit(paper => { paper.takes[index].marks = value; return paper; }); if (now) time.placeholder = usual(now.takes); changed(); }, `marks:${paper.id}:${index}`), "marks from",
        select([...choices], own, `Type of question for ${paper.title || "this paper"}`, value => edit(paper => { paper.takes[index].like = value ? JSON.parse(value) : null; })));
      const taskChoice = element("label", "Task ");
      taskChoice.append(select([["", "Any task"], ...Object.entries(TASKS)], task ?? "", "Required task in section " + (index + 1),
        value => edit(paper => { const section = paper.takes[index]; section.task = value; section.taskMarks = null; })));
      line.append(taskChoice);
      if (task) {
        const exact = amount(taskMarks, "Marks on the task itself, not the whole question",
          value => edit(paper => { paper.takes[index].taskMarks = value; }), `task-marks:${paper.id}:${index}`);
        exact.placeholder = "Any";
        line.append(exact, "marks on task");
      }
      if (topics || paper.takes.length > 1 && covered.length) {
        const id = `take:${paper.id}:${index}`, choosing = picking === id;
        const choose = small(act(choosing ? "Done choosing" : topics ? `${short(topicName(topics[0]))}${topics.length > 1 ? ` and ${topics.length - 1} more` : ""}` : "all topics", () => { picking = choosing ? null : id; }, `Choose the topics of the marks from ${likeName(like)}`, id));
        choose.setAttribute("aria-expanded", String(choosing));
        if (topics) choose.title = topics.map(topicName).join("; ");
        line.append("on", choose);
        if (choosing) picker = drawPicker(plan, { id, topics: topics ?? [], within: covered, save: topics => edit(paper => { paper.takes[index].topics = topics.length ? topics : null; }) });
      }
      if (index) line.append(small(act("↑", () => { picking = null; edit(paper => { const [moved] = paper.takes.splice(index, 1); paper.takes.splice(index - 1, 0, moved); }); }, `Move ${sectionName(paper, index)} up`)));
      if (paper.takes.length > 1) line.append(small(act("×", () => { picking = null; edit(paper => { paper.takes.splice(index, 1); }); }, `Remove ${sectionName(paper, index)}`)));
      box.append(line);
    });
    const allowed = element("label", "Time ");
    allowed.append(time, " min");
    box.append(small(act(paper.takes.length > 1 ? "Add a section" : "Divide into sections", () => edit(paper => { paper.takes.push(makeTake()); }), "", `take:${paper.id}`)), allowed, ...(picker ? [picker] : []));
    if (paper.takes.some(take => take.task)) box.append(element("p", "Task type is inferred from the instructions. Task marks apply to that part; the section total includes the rest of each selected question.", "muted"));
    return box;
  }

  function drawSet(plan, step, set, index, topics) {
    const test = isTest(step), cover = coverOf(plan, step, set), box = element("section", "", "plan-set"), head = element("div", "", "plan-set-head");
    head.append(element("strong", set.kind === "series" && set.papers.length === 1 ? "Test" : KINDS[set.kind].name), field(set.title, "Name", value => { editSet(set.id, set => { if (set.papers.length === 1 && set.papers[0].title === set.title) set.papers[0].title = value; set.title = value; }); }));
    const covers = element("label", "Covers ", "muted");
    covers.append(select(scopesOf(step), set.scope, "What it covers", scope => { editSet(set.id, (set, step, plan) => {
      if (scope === "some" && !set.topics.length) set.topics = [...topicsAt(plan, step)];
      set.scope = scope;
    }); if (scope === "some") picking = set.id; }));
    const after = element("label", test ? "For " : "In ", "muted");
    after.append(select(plan.steps.map(step => [step.id, stepName(plan, step)]), step.id, "Which unit or test it belongs to", to => {
      editSet(set.id, (set, from, plan) => {
        const into = plan.steps.find(({ id }) => id === to);
        from.sets.splice(from.sets.indexOf(set), 1); into.sets.push(set);
        if (set.scope !== "some" && (isTest(into) || isTest(from))) set.scope = isTest(into) ? "step" : KINDS[set.kind].scope;
      });
    }));
    head.append(covers, after, small(act("×", () => {
      if (!agree(questionCount(set.papers), set.title || "this")) return;
      editSet(set.id, (set, step) => { step.sets.splice(step.sets.indexOf(set), 1); });
      closeIfGone();
    }, `Remove ${set.title || KINDS[set.kind].name}`)));
    box.append(head);
    if (set.scope === "some") {
      const row = element("div", "", "plan-topics"), choosing = picking === set.id;
      const toggle = act(choosing ? "Done choosing" : "Choose points…", () => { picking = choosing ? null : set.id; }, "", `points:${set.id}`);
      toggle.setAttribute("aria-expanded", String(choosing));
      for (const topic of set.topics.slice(0, 12)) { const chip = element("span", short(topicName(topic)), "plan-topic plan-point"); chip.title = topicName(topic); row.append(chip); }
      if (set.topics.length > 12) row.append(element("span", `and ${set.topics.length - 12} more`, "muted"));
      row.append(toggle);
      box.append(row);
      if (choosing) box.append(drawPicker(plan, { id: set.id, topics: set.topics, save: topics => editSet(set.id, set => { set.topics = topics; }),
        within: test ? topicsAt(plan, step) : [...step.topics, ...plan.steps.slice(0, index).filter(step => !isTest(step)).flatMap(({ topics }) => topics)] }));
    }
    const outside = outsideOf(plan, tags?.found?.outside), rows = element("ul", "", "plan-papers"), inPlan = new Set(coveredBy(plan, step, set, index).map(topicId));
    if (cover && set.papers.some(({ refs }) => refs.length)) topics = topicsOf(plan, { index, topics: cover });
    for (const paper of set.papers) {
      const row = element("li"), top = element("div", "", "plan-paper"), found = paper.refs.flatMap(ref => { const question = questions.get(ref.key); return question ? [{ question, paths: ref.paths, marks: ref.paths?.length ? ref.marks : question.marks ?? ref.marks }] : []; });
      const edit = change => editSet(set.id, set => { const at = set.papers.find(({ id }) => id === paper.id); return at && change(at); });
      if (set.papers.length > 1) top.append(field(paper.title, "Name of the paper", value => { edit(paper => { paper.title = value; }); }));
      const stands = found.map(({ question, paths }) => standingAt(onParts(topics.get(idOf(question.key)), paths), index, Boolean(cover))), covered = new Set(stands.flatMap(({ topics }) => topics).filter(id => inPlan.has(id)));
      const uses = usage(plan, questions, paper.id), again = found.filter(({ question }) => uses(question).length).length, standing = name => stands.filter(({ taught }) => taught === name).length;
      const gone = paper.refs.filter(({ key, paths }) => questions.has(key) && outsideIn(outside.get(idOf(key)), paths).length).length;
      const early = standing("later"), unknown = standing("unknown"), left = cover ? standing("earlier") : 0;
      const facts = element("span", "", "muted"), chosen = paper.refs.length ? found.map(({ question, paths, marks }) => ({ marks, takes: takesFor(paper, question, paths) })) : [];
      const describe = () => { const now = findPaper(examStore.schemes.plans.find(({ id }) => id === plan.id), paper.id)?.paper ?? paper, total = marksOf(now);
        facts.textContent = (paper.refs.length ? [plural(paper.refs.length, "question"), ...aims(now, chosen).filter(words => / of /.test(words)),
          inPlan.size && `${covered.size} of ${plural(inPlan.size, set.scope === "some" ? "point" : "topic")}`, unknown && `topics not known for ${unknown}`] : ["No questions yet", total && plural(total, "mark")]).filter(Boolean).join(" · "); };
      describe();
      top.append(facts);
      const warn = [again && `${again} also used elsewhere`, early && `${early} with topics not taught by then`, left && `${left} on what this leaves out`, gone && `${gone} not wholly in the syllabus now`, questions.size && paper.refs.length > found.length && `${paper.refs.length - found.length} not in this library`].filter(Boolean).join(" · ");
      if (warn) top.append(element("span", warn, "plan-warning"));
      top.append(button(paper.refs.length ? "Open" : "Choose questions", () => void openPaper(examStore.schemes.plans.find(({ id }) => id === plan.id), paper.id)));
      if (set.papers.length > 1) top.append(small(act("×", () => {
        if (!agree(paper.refs.length, paper.title || "this paper")) return;
        editSet(set.id, set => { set.papers = set.papers.filter(({ id }) => id !== paper.id); });
        closeIfGone();
      }, `Remove ${paper.title || "this paper"}`)));
      row.append(top, drawTakes(plan, set, paper, edit, describe, coveredBy(plan, step, set, index)), drawMix(plan, step, set, index, paper));
      rows.append(row);
    }
    box.append(rows);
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
      const holdsPlaced = heading => placed.has(topicId({ ...edition, key: heading.key })) || heading.below.some(holdsPlaced);
      const left = content.headings.filter(heading => !heading.point && heading.below.every(({ point }) => point) && !isPlaced(heading) && !holdsPlaced(heading));
      const fold = element("details", "", "plan-left"), list = element("ul");
      fold.append(element("summary", left.length ? `${plural(left.length, "topic")} of ${editionName(edition)} in no unit yet` : `Every topic of ${editionName(edition)} is in a unit`));
      for (const heading of left) list.append(element("li", topicName(heading)));
      if (left.length) fold.append(list);
      blocks.push(fold);
    }
    return blocks;
  }

  return {
    open, paperChanged, strange, strangeTypes,
    ratingsChanged() {
      facts = new Map();
      usualBy.clear();
      if (openPlace()) drawBanner(exam.items());
    },
    // The syllabuses whose questions the scheme on the page, the one of the open
    // paper and one about to be opened need: those of their topics, and others
    // their papers take questions of.
    needs(opening) {
      const plans = [...new Set([opening, openPlace()?.plan, current()].filter(Boolean))], syllabuses = [...new Set(plans.flatMap(syllabusesOf))].sort();
      const also = [...new Set(plans.flatMap(plan => [...papersOf(plan)].flatMap(({ paper }) => paper.takes.flatMap(({ like }) => like?.components ? [syllabusOf(like)] : []))))].filter(name => !syllabuses.includes(name)).sort();
      return { syllabuses: syllabuses.map(name => JSON.parse(name)), also: also.map(name => JSON.parse(name)) };
    },
    openBank() {
      questions = new Map();
      likes = new Map();
      folds.clear(); made.clear();
      facts = new Map();
      tags = reading = editions = editionsOf = picking = pickEdition = addingSeries = bannerFor = shown = null;
      contents = new Map();
      read();
      started = false;
      if (openPlace()) bind();
      drawBanner([]);
      drawStart();
    },
    // The library's questions, on every load of the list and before it is shown.
    load(list) {
      questions = new Map(list.map(question => [question.key, question]));
      likes = new Map();
      examStore.matchSchemes(questions);
      annotate();
      const place = openPlace();
      if (place && !tags) void readTags(place.plan).then(found => { if (found) { annotate(); explorer.planChanged(); drawBanner(exam.items()); } });
      if (!$("plan-view").hidden) void open(true);
    },
    // Assessments is shown: the scheme may have changed since.
    enter() {
      drawStart();
      if (!openPlace()) return;
      annotate();
      explorer.planChanged();
    },
  };
}
