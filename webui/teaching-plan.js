// A scheme of work: what is taught with what, in order, and the exams, class
// material and revision set along the way. Pure: no DOM, no storage.
//
// plan   { id, title, steps }            steps are units in teaching order, and tests between them
// step   { id, title, when, topics, sets }
// test   a step with { kind: "test", units, without }: it covers the topics of the units with
//        those ids, except the topic ids in without, and its own topics besides
// topic  { board, code, first, key, label, title }   first: the edition's first exam year; any
//        point of the syllabus, holding all below it
// set    { id, kind, title, scope, topics, papers }  kind: series, class or revision; topics: the
//        points chosen, where scope is some
// paper  { id, title, minutes, takes, refs, settings }   refs as an exam draft keeps them
// takes  what the paper is made of, at least one { marks, like }: so many marks (null: any) of
//        one type of question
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
export const SCOPES = { step: "this unit", taught: "everything up to here", some: "chosen points" };
// How a question's topics stand at a point in the plan.
export const TAUGHT = { now: "In this unit or test", earlier: "Taught earlier or left out", later: "Includes topics not taught yet",
  part: "Only some parts fit", outside: "Topics not in the scheme", unknown: "Topics not known" };

const text = (value, limit = 200) => typeof value === "string" ? value.slice(0, limit) : "";
const number = value => Number.isFinite(value) && value > 0 ? value : null;
const list = value => Array.isArray(value) ? value : [];
export const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export const makeTake = (like = null, marks = null) => ({ marks: number(marks), like });
export const makePaper = (title, { minutes, takes = [makeTake()] } = {}) => ({ id: newId(), title, minutes: number(minutes), takes, refs: [], settings: null });
export const makeSet = (kind, title, papers, scope = KINDS[kind].scope) => ({ id: newId(), kind, title, scope, topics: [], papers });
export const marksOf = paper => paper.takes.reduce((sum, { marks }) => sum + (marks ?? 0), 0) || null;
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
const cleanTopics = topics => list(topics).filter(topic => ["board", "code", "key", "title"].every(name => typeof topic?.[name] === "string") && Number.isInteger(topic.first))
  .map(({ board, code, first, key, label, title }) => ({ board, code, first, key, label: text(label), title }));
// A paper kept before it could mix types had one type and its marks.
function cleanTakes(paper) {
  const takes = list(paper?.takes).map(take => makeTake(cleanLike(take?.like), take?.marks));
  return takes.length ? takes : [makeTake(cleanLike(paper?.like), paper?.marks)];
}
const validRef = ref => typeof ref?.key === "string" && (ref.paths == null || (Array.isArray(ref.paths) && ref.paths.every(path => typeof path === "string")));

// A stored or opened plan with everything the page relies on present.
export function cleanPlan(plan) {
  return { id: text(plan?.id, 40) || newId(), title: text(plan?.title), steps: list(plan?.steps).map(step => ({
    id: text(step?.id, 40) || newId(), title: text(step?.title), when: text(step?.when),
    ...(step?.kind === "test" ? { kind: "test", units: strings(step.units), without: strings(step.without) } : {}),
    topics: cleanTopics(step?.topics),
    sets: list(step?.sets).filter(set => Object.hasOwn(KINDS, set?.kind)).map(set => ({
      id: text(set.id, 40) || newId(), kind: set.kind, title: text(set.title), topics: cleanTopics(set.topics),
      scope: step.kind === "test" ? (set.scope === "some" ? "some" : "step") : Object.hasOwn(SCOPES, set.scope) ? set.scope : KINDS[set.kind].scope,
      papers: list(set.papers).map(paper => ({ id: text(paper?.id, 40) || newId(), title: text(paper?.title), minutes: number(paper?.minutes), takes: cleanTakes(paper),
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
// The topics that alone count for a test, or for material on chosen points; null
// for material that covers its unit or all taught by then.
export const coverOf = (plan, step, set) => set.scope === "some" ? set.topics : isTest(step) ? topicsAt(plan, step) : null;
export const syllabusOf = ({ board, code }) => JSON.stringify([board, code]);
const same = (a, b) => (a ?? "").replace(/\s+/g, " ").trim().toLocaleLowerCase() === (b ?? "").replace(/\s+/g, " ").trim().toLocaleLowerCase();

// What each question's tags say about the topics of a plan. tags: as the library
// worker's topicTags gives them, { editions: [[id, board, code, first]],
// points: [[id, edition, key, parent, title, whether a heading]],
// tags: [[question, point, relation, part path]] }. cover: { index, topics }, what a test
// or chosen points at that step cover, if it is their standing that is asked.
// Returns question id → [{ part, places, title, syllabus, needed }], one per tag:
// places, the steps that teach it or a point above it, nearest first, as
// { step (its position), topic, cover (whether it is the cover, not a unit) }
// (none: not in the plan); title, of the heading it stands under.
// A tag on another edition of a syllabus counts where both editions have the
// point, or one above it, under the same address and title.
export function placeTopics(plan, { editions, points, tags }, cover = null) {
  const placed = new Map();
  const place = (topic, step, isCover) => {
    const id = topicId(topic);
    if (!placed.has(id)) placed.set(id, { topic, places: [] });
    placed.get(id).places.push({ step, topic: id, cover: isCover });
  };
  plan.steps.forEach((step, index) => { if (!isTest(step)) for (const topic of step.topics) place(topic, index, false); });
  for (const topic of cover?.topics ?? []) place(topic, cover.index, true);
  // The editions the plan was written from, by syllabus.
  const used = new Map();
  for (const { topic } of placed.values()) used.set(syllabusOf(topic), (used.get(syllabusOf(topic)) ?? new Set()).add(topic.first));
  const edition = new Map(editions.map(([id, board, code, first]) => [id, { board, code, first }]));
  const point = new Map(points.map(([id, of, key, parent, title, heading]) => [id, { edition: edition.get(of), key, parent, title, heading }]));
  const titles = new Map([...point.values()].map(({ edition: of, key, title }) => [topicId({ ...of, key }), title]));
  const stands = new Map();
  function standing(id) {
    if (stands.has(id)) return stands.get(id);
    const own = point.get(id), found = { places: [], plan: false, title: "" };
    stands.set(id, found);
    let heading = own;
    while (heading && !heading.heading) heading = point.get(heading.parent);
    const firsts = heading?.edition && used.get(syllabusOf(own.edition));
    if (!firsts) return found;
    found.title = heading.title;
    for (const first of firsts.has(own.edition.first) ? [own.edition.first] : firsts) {
      const holds = point => first === own.edition.first || same(titles.get(topicId({ ...own.edition, first, key: point.key })), point.title);
      if (!holds(heading)) continue;
      found.plan = true;
      for (let at = own; at; at = point.get(at.parent)) {
        const hit = holds(at) && placed.get(topicId({ ...own.edition, first, key: at.key }));
        if (hit) found.places.push(...hit.places);
      }
      if (found.places.length) break;
    }
    return found;
  }
  const questions = new Map();
  for (const [question, id, relation, part = ""] of tags) {
    const { plan: known, places, title } = standing(id);
    if (!known) continue;
    if (!questions.has(question)) questions.set(question, []);
    questions.get(question).push({ part, places, title, syllabus: syllabusOf(point.get(id).edition), needed: relation === "primary" || relation === "combination" });
  }
  return questions;
}

// How one question stands at a step: { taught (a key of TAUGHT), topics (the
// plan's topics it is on), missing (titles of those not taught by then) }. A
// question tagged in two syllabuses is judged by the one that fits best. covered:
// the places come with a cover, and only a question wholly on it is "now".
export function standingAt(found, index, covered = false) {
  if (!found?.length) return { taught: "unknown", topics: [], missing: [] };
  const order = ["now", "earlier", "later", "outside"];
  return [...new Set(found.map(({ syllabus }) => syllabus))].map(syllabus => {
    const all = found.filter(tag => tag.syllabus === syllabus), needed = all.filter(tag => tag.needed), judged = needed.length ? needed : all;
    const isHere = place => covered ? place.cover : place.step === index, here = tag => tag.places.some(isHere);
    const reached = judged.filter(tag => tag.places.some(({ step }) => step <= index));
    const missing = [...new Set(judged.filter(tag => !reached.includes(tag)).map(({ title }) => title))];
    const taught = !judged.some(({ places }) => places.length) ? "outside" : missing.length ? "later"
      : (covered ? reached.every(here) : reached.some(here)) ? "now" : "earlier";
    return { taught, missing, topics: [...new Set(reached.flatMap(({ places }) => places.filter(place => covered ? place.cover : place.step <= index).map(({ topic }) => topic)))] };
  }).sort((a, b) => order.indexOf(a.taught) - order.indexOf(b.taught))[0];
}
// The parts of each question on content that a plan's edition does not have:
// question id → [{ part, topic, partly }]. outside: syllabus-tags.js outsideMarks,
// whose marks count for the edition they name and those after it.
export function outsideOf(plan, outside = []) {
  const latest = new Map(), found = new Map();
  for (const step of plan.steps) for (const { topics } of [step, ...step.sets]) for (const topic of topics)
    latest.set(syllabusOf(topic), Math.max(latest.get(syllabusOf(topic)) ?? 0, topic.first));
  for (const { question, part, topic, partly, first, ...syllabus } of outside)
    if (latest.get(syllabusOf(syllabus)) >= first) found.set(question, [...(found.get(question) ?? []), { part, topic, partly }]);
  return found;
}
// Those that a paper has, when it takes only the parts at these paths ([]: all).
export const outsideIn = (marks, paths) => (marks ?? []).filter(({ part }) => !paths?.length || !part || paths.some(path => related(path, part)));
// Whether one part path is the other, or above or below it.
const related = (a, b) => a === b || a.startsWith(b + "/") || b.startsWith(a + "/");
// What the tags say of the parts at these paths alone ([]: the whole question).
export const onParts = (found, paths) => !paths?.length ? found
  : (found ?? []).filter(({ part }) => part && paths.some(path => related(part, path)));
// The parts of a question that fit though all of it does not: the paths of the
// largest parts in which every tagged part fits by itself and none is on content
// outside the syllabus. A tag on the whole question says nothing of a part.
export function partsThatFit(found, outside, fits) {
  if (outside.some(({ part }) => !part)) return [];
  const paths = [...new Set([...(found ?? []), ...outside].map(({ part }) => part))].filter(Boolean);
  const good = new Set(paths.filter(path => !outside.some(({ part }) => part === path) && fits(found.filter(({ part }) => part === path))));
  const within = above => {
    const below = paths.filter(path => !above || path.startsWith(above + "/"));
    return [...new Set(below.map(path => path.split("/").slice(0, above ? above.split("/").length + 1 : 1).join("/")))].sort()
      .flatMap(path => paths.every(other => other !== path && !other.startsWith(path + "/") || good.has(other)) ? [path] : within(path));
  };
  return within("");
}
// The marks of the parts at these paths, or null when some are not known. marks:
// path → the marks printed on it or null, for every part of the question.
export function marksAt(marks, paths) {
  let sum = 0;
  for (const path of paths) {
    const own = marks.get(path) ?? null, below = [...marks.keys()].filter(other => other.startsWith(path + "/") && !other.slice(path.length + 1).includes("/"));
    const known = own ?? (below.length ? marksAt(marks, below) : null);
    if (known == null) return null;
    sum += known;
  }
  return sum;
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
// How far a paper's questions fill what it takes. chosen: [{ marks, takes }],
// takes the numbers of those each question fits. Each counts once, first where
// marks are still wanted. Returns the marks held for each take.
export function filled(paper, chosen) {
  const held = paper.takes.map(() => 0);
  for (const { marks, takes } of chosen) {
    const at = takes.find(index => paper.takes[index].marks == null || held[index] < paper.takes[index].marks) ?? takes[0];
    if (at != null) held[at] += marks ?? 0;
  }
  return held;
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

// Which totals up to `most` some of these marks add up to.
function totals(marks, most) {
  const reach = new Uint8Array(most + 1);
  reach[0] = 1;
  for (const each of marks) for (let sum = most; sum >= each; sum--) if (reach[sum - each]) reach[sum] = 1;
  return reach;
}

// Questions for a paper from a list: up to `count`, or whole questions that come
// as near as they can to `marks`. Spread evenly over the topics, from as many
// source papers as possible, none used elsewhere or alike. Parts of a question
// (a candidate with paths) come only where whole questions do not reach, and
// questions with parts outside the syllabus after those. Exams take the newest
// papers first, class and revision material the oldest, which leaves recent
// papers for the exams.
export function suggest(candidates, { count = Infinity, marks = null, kind, chosen = [] }) {
  const topics = new Map(), sources = new Map(), taken = new Set();
  const year = question => Math.max(0, ...question.entries.map(({ paper }) => Number(paper[2]) || 0));
  const alike = question => wordingOf(question) ?? question.key;
  const rank = question => question.plan.outside?.length ? 2 : question.paths?.length ? 1 : 0;
  const take = question => {
    for (const topic of question.plan?.topics ?? []) topics.set(topic, (topics.get(topic) ?? 0) + 1);
    sources.set(question.paper, (sources.get(question.paper) ?? 0) + 1);
    taken.add(question.key).add(alike(question));
  };
  chosen.forEach(take);
  const newest = kind === "series" ? -1 : 1, picked = [], seen = new Set();
  // Of questions alike, the one from the paper wanted first.
  let left = candidates.filter(question => !taken.has(question.key) && !taken.has(alike(question)) && (marks == null || Number.isInteger(question.marks) && question.marks > 0))
    .sort((a, b) => newest * (year(a) - year(b))).filter(question => !seen.has(alike(question)) && seen.add(alike(question)));
  let wanted = null;
  if (marks != null && left.length) {
    const most = Math.max(marks * 2, Math.min(...left.map(question => question.marks))), reach = totals(left.map(question => question.marks), most);
    for (let sum = 1; sum <= most; sum++) if (reach[sum] && (wanted == null || Math.abs(sum - marks) < Math.abs(wanted - marks))) wanted = sum;
    for (const most of [0, 1]) {
      const within = left.filter(question => rank(question) <= most);
      if (totals(within.map(question => question.marks), wanted)[wanted]) { left = within; break; }
    }
  }
  while (left.length && picked.length < count && wanted !== 0) {
    const score = new Map(left.map(question => [question, [rank(question), Math.min(...question.plan.topics.map(topic => topics.get(topic) ?? 0)), sources.get(question.paper) ?? 0, newest * year(question)]]));
    left.sort((a, b) => { const x = score.get(a), y = score.get(b), at = x.findIndex((value, index) => value !== y[index]); return at < 0 ? 0 : x[at] - y[at]; });
    // The best question that still lets the rest reach the marks wanted.
    const best = marks == null ? left[0] : left.find(question => question.marks <= wanted &&
      totals(left.filter(other => other !== question).map(other => other.marks), wanted)[wanted - question.marks]);
    if (!best) break;
    take(best);
    picked.push(best);
    left = left.filter(question => question !== best);
    if (marks != null) wanted -= best.marks;
  }
  return picked;
}
