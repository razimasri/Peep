// A scheme of work: what is taught with what, in order, and the exams, class
// material and revision set along the way. Pure: no DOM, no storage.
//
// plan   { id, title, steps }            steps are units in teaching order, and tests between them
// step   { id, title, when, topics, sets }
// test   a step with { kind: "test", units, without }: it covers the topics of the units with
//        those ids, except the topic ids in without, and its own topics besides
// topic  { board, code, first, key, label, title }   first: the edition's first exam year
// set    { id, kind, title, scope, papers }          kind: series, class or revision
// paper  { id, title, marks, minutes, like, refs, settings }   refs as an exam draft keeps them
// like   the type of question it takes: null (any), { type: "choice" or "written" }, or
//        { board, code, components } for questions like those of these papers of a syllabus
//
// It describes a teacher's plan and never changes the syllabus or the library.
// Nothing here is a rule: a repeat or an untaught topic is shown, not refused.

import { FLAGS } from "./browse-questions.js";

export const KINDS = {
  class: { name: "Class material", scope: "step" },
  revision: { name: "Revision", scope: "taught" },
  series: { name: "Exam series", scope: "taught" },
};
// A test's material always covers the test's topics (step).
export const SCOPES = { step: "this unit", taught: "everything up to here" };
// How a question's topics stand at a point in the plan.
export const TAUGHT = { now: "In this unit or test", earlier: "Taught earlier", later: "Includes topics not taught yet",
  outside: "Topics not in the scheme", unknown: "Topics not known" };

const text = (value, limit = 200) => typeof value === "string" ? value.slice(0, limit) : "";
const number = value => Number.isFinite(value) && value > 0 ? value : null;
const list = value => Array.isArray(value) ? value : [];
export const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export const makePaper = (title, { marks, minutes, like = null } = {}) => ({ id: newId(), title, marks: number(marks), minutes: number(minutes), like, refs: [], settings: null });
export const makeSet = (kind, title, papers) => ({ id: newId(), kind, title, scope: KINDS[kind].scope, papers });
export const makeStep = title => ({ id: newId(), title, when: "", topics: [], sets: [] });
export const isTest = step => step.kind === "test";
// A test on every unit of the plan so far.
export const makeTest = (title, plan) => ({ ...makeStep(title), kind: "test", units: plan.steps.filter(step => !isTest(step)).map(({ id }) => id), without: [] });
export const makePlan = title => ({ id: newId(), title, steps: [makeStep("Unit 1")] });

const strings = value => list(value).filter(each => typeof each === "string");
function cleanLike(like) {
  if (like?.type === "choice" || like?.type === "written") return { type: like.type };
  const components = strings(like?.components);
  return typeof like?.board === "string" && typeof like.code === "string" && components.length ? { board: like.board, code: like.code, components } : null;
}
const validRef = ref => typeof ref?.key === "string" && (ref.paths == null || (Array.isArray(ref.paths) && ref.paths.every(path => typeof path === "string")));

// A stored or opened plan with everything the page relies on present.
export function cleanPlan(plan) {
  return { id: text(plan?.id, 40) || newId(), title: text(plan?.title), steps: list(plan?.steps).map(step => ({
    id: text(step?.id, 40) || newId(), title: text(step?.title), when: text(step?.when),
    ...(step?.kind === "test" ? { kind: "test", units: strings(step.units), without: strings(step.without) } : {}),
    topics: list(step?.topics).filter(topic => ["board", "code", "key", "title"].every(name => typeof topic?.[name] === "string") && Number.isInteger(topic.first))
      .map(({ board, code, first, key, label, title }) => ({ board, code, first, key, label: text(label), title })),
    sets: list(step?.sets).filter(set => Object.hasOwn(KINDS, set?.kind)).map(set => ({
      id: text(set.id, 40) || newId(), kind: set.kind, title: text(set.title), scope: step.kind === "test" ? "step" : Object.hasOwn(SCOPES, set.scope) ? set.scope : KINDS[set.kind].scope,
      papers: list(set.papers).map(paper => ({ id: text(paper?.id, 40) || newId(), title: text(paper?.title), marks: number(paper?.marks), minutes: number(paper?.minutes), like: cleanLike(paper?.like),
        refs: list(paper?.refs).filter(validRef), settings: paper?.settings && typeof paper.settings === "object" ? paper.settings : null })),
    })),
  })) };
}

// The plan with new ids throughout and no questions: next year's starting point.
export function copyPlan(plan) {
  const copy = cleanPlan(plan);
  copy.id = newId();
  copy.title = `${plan.title || "Scheme of work"} (copy)`;
  const ids = new Map(copy.steps.map(({ id }) => [id, newId()]));
  for (const step of copy.steps) {
    step.id = ids.get(step.id);
    if (isTest(step)) step.units = step.units.filter(id => ids.has(id)).map(id => ids.get(id));
    for (const set of step.sets) { set.id = newId(); for (const paper of set.papers) { paper.id = newId(); paper.refs = []; } }
  }
  return copy;
}

// "Unit 2" for the second unit without a name; tests are not counted.
export const stepName = (plan, step) => step.title || (isTest(step) ? "Test" : `Unit ${plan.steps.filter(other => !isTest(other)).indexOf(step) + 1}`);
export function* papersOf(plan) {
  for (const [index, step] of plan.steps.entries()) for (const set of step.sets) for (const paper of set.papers) yield { index, step, set, paper };
}
export const findPaper = (plan, id) => [...papersOf(plan)].find(({ paper }) => paper.id === id) ?? null;
export function paperName({ step, set, paper }) {
  const own = set.papers.length > 1 || paper.title && paper.title !== set.title ? paper.title : "";
  return [step.title, set.title || KINDS[set.kind].name, own].filter(Boolean).join(" · ");
}

export const topicId = ({ board, code, first, key }) => JSON.stringify([board, code, first, key]);
// The topics of a test's units, each once, and those a step covers.
export function unitTopics(plan, test) {
  const found = new Map();
  for (const step of plan.steps) if (!isTest(step) && test.units.includes(step.id)) for (const topic of step.topics) found.set(topicId(topic), topic);
  return [...found.values()];
}
export function topicsAt(plan, step) {
  if (!isTest(step)) return step.topics;
  const from = unitTopics(plan, step).filter(topic => !step.without.includes(topicId(topic))), have = new Set(from.map(topicId));
  return [...from, ...step.topics.filter(topic => !have.has(topicId(topic)))];
}
// Make a step cover these topics. A test keeps only what differs from its units,
// so a later change to a unit still reaches it.
export function coverTopics(plan, step, topics) {
  if (!isTest(step)) { step.topics = topics; return; }
  const from = new Set(unitTopics(plan, step).map(topicId)), wanted = new Set(topics.map(topicId));
  step.without = [...from].filter(id => !wanted.has(id));
  step.topics = topics.filter(topic => !from.has(topicId(topic)));
}
export const syllabusOf = ({ board, code }) => JSON.stringify([board, code]);
const same = (a, b) => (a ?? "").replace(/\s+/g, " ").trim().toLocaleLowerCase() === (b ?? "").replace(/\s+/g, " ").trim().toLocaleLowerCase();

// What each question's tags say about the topics of a plan. tags: as the library
// worker's topicTags gives them, { editions: [[id, board, code, first]],
// headings: [[id, edition, key, parent, title]], tags: [[question, heading, relation]] }.
// Returns question id → [{ places, title, syllabus, needed }], one per tagged topic:
// places, the steps that have it or a topic above it, nearest first, as
// { step (its position), test, topic } (none: not in the plan).
// A tag on another edition of a syllabus counts where both editions have the
// topic under the same address and title.
export function placeTopics(plan, { editions, headings, tags }) {
  const placed = new Map();
  plan.steps.forEach((step, index) => { for (const topic of topicsAt(plan, step)) {
    const id = topicId(topic);
    if (!placed.has(id)) placed.set(id, { topic, places: [] });
    placed.get(id).places.push({ step: index, test: isTest(step), topic: id });
  } });
  // The editions the plan was written from, by syllabus.
  const used = new Map();
  for (const { topic } of placed.values()) used.set(syllabusOf(topic), (used.get(syllabusOf(topic)) ?? new Set()).add(topic.first));
  const edition = new Map(editions.map(([id, board, code, first]) => [id, { board, code, first }]));
  const heading = new Map(headings.map(([id, of, key, parent, title]) => [id, { edition: edition.get(of), key, parent, title }]));
  const titles = new Map([...heading.values()].map(({ edition: of, key, title }) => [topicId({ ...of, key }), title]));
  const stands = new Map();
  function standing(id) {
    if (stands.has(id)) return stands.get(id);
    const own = heading.get(id), found = { places: [], plan: false, title: own?.title };
    const firsts = own?.edition && used.get(syllabusOf(own.edition));
    if (firsts) for (const first of firsts.has(own.edition.first) ? [own.edition.first] : firsts) {
      const holds = point => first === own.edition.first || same(titles.get(topicId({ ...own.edition, first, key: point.key })), point.title);
      if (!holds(own)) continue;
      found.plan = true;
      for (let point = own; point; point = heading.get(point.parent)) {
        const hit = holds(point) && placed.get(topicId({ ...own.edition, first, key: point.key }));
        if (hit) found.places.push(...hit.places);
      }
      if (found.places.length) break;
    }
    stands.set(id, found);
    return found;
  }
  const questions = new Map();
  for (const [question, id, relation] of tags) {
    const { plan: known, places, title } = standing(id);
    if (!known) continue;
    if (!questions.has(question)) questions.set(question, []);
    questions.get(question).push({ places, title, syllabus: syllabusOf(heading.get(id).edition), needed: relation === "primary" || relation === "combination" });
  }
  return questions;
}

// How one question stands at a step: { taught (a key of TAUGHT), topics (the
// plan's topics it is on), missing (titles of those not taught by then) }. A
// question tagged in two syllabuses is judged by the one that fits best. test:
// the step is a test, where only a question wholly on its topics is "now".
export function standingAt(found, index, test = false) {
  if (!found?.length) return { taught: "unknown", topics: [], missing: [] };
  const order = ["now", "earlier", "later", "outside"];
  return [...new Set(found.map(({ syllabus }) => syllabus))].map(syllabus => {
    const all = found.filter(tag => tag.syllabus === syllabus), needed = all.filter(tag => tag.needed), judged = needed.length ? needed : all;
    // Another test teaches nothing.
    const placesOf = tag => tag.places.filter(place => !place.test || place.step === index);
    const here = tag => placesOf(tag).some(({ step }) => step === index);
    const reached = judged.filter(tag => placesOf(tag).some(({ step }) => step <= index));
    const missing = [...new Set(judged.filter(tag => !reached.includes(tag)).map(({ title }) => title))];
    const taught = !judged.some(tag => placesOf(tag).length) ? "outside" : missing.length ? "later"
      : (test ? reached.every(here) : reached.some(here)) ? "now" : "earlier";
    return { taught, missing, topics: [...new Set(reached.flatMap(tag => placesOf(tag).filter(({ step }) => test ? step === index : step <= index).map(({ topic }) => topic)))] };
  }).sort((a, b) => order.indexOf(a.taught) - order.indexOf(b.taught))[0];
}
export const inScope = (taught, scope) => taught === "now" || (scope === "taught" && taught === "earlier");

// Whether a question is of the type a paper takes: a test for one question, or
// null when any will do. A syllabus renumbers its papers over the years, so a
// question from Paper 2 is like Paper 2 only if its paper had the format and
// the tier that Paper 2 has in the newest year held.
export function likeness(like, questions) {
  if (!like) return null;
  if (like.type) return question => Boolean(question.flags & FLAGS.choices) === (like.type === "choice");
  const ours = ({ paper: [board, code, , , component] }) => board === like.board && code === like.code &&
    like.components.some(wanted => component === wanted || component?.startsWith(wanted) && /^[A-Z]$/.test(component.slice(wanted.length)));
  // By component: a paper of its own can have changed when another did not.
  const newest = new Map();
  for (const question of questions.values()) for (const entry of question.entries) if (ours(entry)) {
    const [, , year, , component] = entry.paper, known = newest.get(component);
    if (!known || year > known.year) newest.set(component, { year, formats: new Set([entry.format]), tiers: new Set([entry.tier]) });
    else if (year === known.year) { known.formats.add(entry.format); known.tiers.add(entry.tier); }
  }
  return question => question.entries.some(entry => {
    if (!ours(entry)) return false;
    const { formats, tiers } = newest.get(entry.paper[4]);
    return formats.has(entry.format) && (entry.tier == null || tiers.has(entry.tier) || tiers.has(null));
  });
}

const wordings = new WeakMap();
// The same words from another paper (a question set at both tiers, or in a twin
// syllabus) count as the same question. Too short to compare: null.
export function wordingOf(question) {
  if (!wordings.has(question)) {
    const words = (question.text ?? "").toLocaleLowerCase().replace(/\s+/g, " ").trim();
    wordings.set(question, words.length >= 20 ? words : null);
  }
  return wordings.get(question);
}

// Where a plan's questions are used: a lookup from a question to the papers
// that have it or its wording, leaving out the paper with the id `except`.
export function usage(plan, questions, except) {
  const uses = new Map();
  const add = (mark, place) => { if (mark) uses.set(mark, [...(uses.get(mark) ?? []), place]); };
  for (const place of papersOf(plan)) if (place.paper.id !== except) {
    const marks = new Set(place.paper.refs.flatMap(({ key }) => [key, questions.has(key) && wordingOf(questions.get(key)) && "text:" + wordingOf(questions.get(key))]));
    for (const mark of marks) add(mark, place);
  }
  return question => {
    const wording = wordingOf(question);
    return [...new Set([...(uses.get(question.key) ?? []), ...(wording ? uses.get("text:" + wording) ?? [] : [])])];
  };
}

// Questions for a paper from a list: up to `count`, spread evenly over the
// topics, from as many source papers as possible, none used elsewhere or alike.
// Exams take the newest papers first, class and revision material the oldest,
// which leaves recent papers for the exams.
export function suggest(candidates, { count, kind, chosen = [] }) {
  const topics = new Map(), sources = new Map(), taken = new Set();
  const year = question => Math.max(0, ...question.entries.map(({ paper }) => Number(paper[2]) || 0));
  const take = question => {
    for (const topic of question.plan?.topics ?? []) topics.set(topic, (topics.get(topic) ?? 0) + 1);
    sources.set(question.paper, (sources.get(question.paper) ?? 0) + 1);
    taken.add(question.key).add(wordingOf(question) ?? question.key);
  };
  chosen.forEach(take);
  const newest = kind === "series" ? -1 : 1, picked = [], left = [...candidates];
  while (picked.length < count) {
    let best = null, score = null;
    for (const question of left) {
      if (taken.has(question.key) || taken.has(wordingOf(question))) continue;
      const own = [Math.min(...question.plan.topics.map(topic => topics.get(topic) ?? 0)), sources.get(question.paper) ?? 0, newest * year(question)];
      const at = score ? own.findIndex((value, index) => value !== score[index]) : 0;
      if (!score || (at >= 0 && own[at] < score[at])) { best = question; score = own; }
    }
    if (!best) break;
    take(best);
    picked.push(best);
  }
  return picked;
}
