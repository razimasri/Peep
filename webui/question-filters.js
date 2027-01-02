// Filters for the question list: definitions, a matcher and option counts.
// Pure: no DOM. Paper identity filters must all hold for one placement
// (entries[].paper), never combine across a question's placements. Filters
// combine with AND; the options selected in one filter combine with OR.
import { CONTENT, FLAGS } from "./browse-questions.js";
import { demandsOf, detailsOf } from "./question-demands.js";
import { TASKS, tasksOf } from "./question-tasks.js";
import { RATINGS } from "./question-difficulty.js";
import { TAUGHT } from "./teaching-plan.js";
import { languageOf, placementsOf, translationsOf, variantName } from "./paper-versions.js";
import { languageName, paperKey, seriesKey, sessionLabel, syllabusLabel } from "./ui.js";

// Linked study aids, decided from documents as the materials panel does.
export const LINKS = { scheme: 1, report: 2 };

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const yesNo = (read, yes, no) => ({ kind: "set", keys: (question) => [read(question) ? "yes" : "no"],
  option: (key) => key === "yes" ? yes : no, order: ["yes", "no"] });
const flag = (bit, yes, no) => yesNo((question) => question.flags & bit, yes, no);
const link = (bit, yes, no) => yesNo((question) => question.links & bit, yes, no);
const states = { needs_review: "Needs review", succeeded: "Extracted", failed: "Extraction failed", started: "Run unfinished" };
const identity = (index, option) => ({ identity: index, kind: "set", option,
  keys: (entry) => [JSON.stringify(entry.paper[index] ?? null)] });
// Facts read on first use rather than at open (question-explorer.js): until
// question.facts[name] is set the fact is unknown and the question matches no
// option. Their options are known in advance (order), their counts only later.
const known = (question, name) => question.facts?.[name] !== undefined;
const later = (name, read, yes, no) => ({ fact: name, kind: "set", order: ["yes", "no"],
  keys: (question) => known(question, name) ? [read(question.facts[name]) ? "yes" : "no"] : [],
  option: (key) => key === "yes" ? yes : no });
const versions = { current: "Current", unaffected: "Older, unaffected", outdated: "Outdated", provenance: "Unknown version", none: "Not assessed" };

// Use the same evidence as exam suggestions. A mixed question counts once
// under each of its parts' levels, not once for each part.
export function difficultyKeys(questions, facts) {
  const details = detailsOf(facts);
  return questions.map(({ revision, entries }) => {
    const tiers = new Set(entries.map(({ tier }) => tier));
    const asks = demandsOf(details.get(revision), tiers.size === 1 ? [...tiers][0] : null);
    return asks.length ? [...new Set(asks.map(({ level }) => level ?? "unknown"))] : ["unknown"];
  });
}

export function taskKeys(questions, facts) {
  const details = detailsOf(facts);
  return questions.map(({ revision }) => {
    const keys = new Set(tasksOf(details.get(revision)).map(task => task.type));
    return keys.size ? [...keys] : ["unknown"];
  });
}

// Set filters give option keys (strings) for a question or, for identity
// filters, for one placement. Range filters read a number or null and keep
// { min, max, unknown }; unknown names the option for a missing value.
export const FILTERS = [
  { id: "board", name: "Exam board", group: "Paper", ...identity(0, (board) => board ?? "Unknown board") },
  { id: "syllabus", name: "Syllabus", group: "Paper",
    ...identity(1, (code, entry) => code == null ? "Unknown syllabus" : syllabusLabel(entry?.paper[0], code, entry?.title)) },
  { id: "year", name: "Year", group: "Paper", identity: 2, kind: "range", value: (entry) => entry.paper[2] ?? null },
  { id: "session", name: "Session", group: "Paper", ...identity(3, (code, entry) => code == null ? "Unknown session" : sessionLabel(entry?.paper[0], code)) },
  { id: "component", name: "Paper", group: "Paper", ...identity(4, (code, entry) => code == null ? "Unknown paper" : entry?.paper[0] === "IB" ? String(code) : `Paper ${code}`) },
  { id: "variant", name: "Variant", group: "Paper",
    ...identity(5, (code, entry) => code == null ? "Unknown variant" : code === "" ? "No variant"
      : entry?.paper[0] === "IB" ? variantName(entry.paper) : `Variant ${code}`) },
  // Every language a listed question is held in, not only the one shown.
  { id: "language", name: "Available in", group: "Paper", kind: "set",
    keys: (question) => translationsOf(question).length ? translationsOf(question).map(languageOf) : [languageOf(question)],
    option: (key) => key ? languageName(key) : "English or original" },
  { id: "script", name: "Right-to-left script", group: "Paper",
    ...flag(FLAGS.rightToLeft, "Paper with right-to-left script", "Paper without right-to-left script") },
  { id: "withheld", name: "Removed for copyright", group: "Question",
kind: "set", order: ["whole", "parts", "none"],
    keys: (question) => [question.flags & FLAGS.withheld ? "whole" : question.withheld?.length ? "parts" : "none"],
    option: (key) => ({ whole: "Whole question removed", parts: "Some parts removed", none: "Nothing removed" })[key] },
  { id: "type", name: "Type", group: "Question", kind: "set", order: ["choice", "written"],
    keys: (question) => [question.flags & FLAGS.choices ? "choice" : "written"],
    option: (key) => key === "choice" ? "Multiple choice" : "Written" },
  { id: "task", name: "Task type", group: "Question", kind: "set", fact: "task", order: [...Object.keys(TASKS), "unknown"],
    keys: question => question.facts?.task ?? [], option: key => TASKS[key] ?? "Not identified",
    countNote: "From English instructions in any part. A diagram on the page does not imply a drawing task." },
  { id: "difficulty", name: "Difficulty", group: "Question", kind: "set", fact: "difficulty", order: RATINGS,
    keys: (question) => question.facts?.difficulty ?? [], option: (key) => key.charAt(0).toUpperCase() + key.slice(1),
    countNote: "Teacher ratings first, then examiner ratings, then estimates. A written question matches any of its marked parts." },
  { id: "marks", name: "Marks", group: "Question", kind: "range", unknown: "Unknown marks", value: (question) => question.marks ?? null },
  { id: "parts", name: "Parts", group: "Question", kind: "set", order: ["1", "2-3", "4+"],
    keys: (question) => !question.partCount ? [] : [question.partCount === 1 ? "1" : question.partCount <= 3 ? "2-3" : "4+"],
    option: (key) => key === "1" ? "1 part" : key === "2-3" ? "2–3 parts" : "4 or more parts" },
  { id: "section", name: "Section", group: "Question", kind: "set",
    keys: (question) => [question.section?.title ?? ""], option: (key) => key || "No printed section" },
  { id: "figure", name: "Figure", group: "Content", ...flag(FLAGS.figure, "With a figure", "Without a figure") },
  { id: "chart", name: "Chart", group: "Content", ...flag(FLAGS.chart, "With a chart reading", "Without a chart reading") },
  { id: "maths", name: "Maths", group: "Content", ...flag(FLAGS.maths, "With maths", "Without maths") },
  { id: "chemistry", name: "Chemistry", group: "Content", ...flag(FLAGS.chemistry, "With chemistry notation", "Without chemistry notation") },
  { id: "table", name: "Table", group: "Content", ...later("content", (bits) => bits & CONTENT.table, "With a table", "Without a table") },
  { id: "answer", name: "Answer space", group: "Content",
    ...later("content", (bits) => bits & CONTENT.response, "With an answer space", "Without an answer space") },
  // For the open paper of a scheme of work (plan-view.js); without one,
  // question.plan is absent and none of these is offered.
  { id: "taught", name: "Topics", group: "Scheme of work", kind: "set", order: Object.keys(TAUGHT),
    keys: (question) => question.plan ? [question.plan.taught, ...(question.plan.partly ? ["part"] : [])] : [], option: (key) => TAUGHT[key] ?? key },
  { id: "reuse", name: "Use in the scheme", group: "Scheme of work", kind: "set", order: ["no", "yes"],
    keys: (question) => question.plan ? [question.plan.used.length ? "yes" : "no"] : [],
    option: (key) => key === "yes" ? "Used in other material" : "Not used yet" },
  { id: "outside", name: "Syllabus content", group: "Scheme of work", kind: "set", order: ["no", "yes"],
    keys: (question) => question.plan ? [question.plan.outside.length ? "yes" : "no"] : [],
    option: (key) => key === "yes" ? "Parts not in the syllabus now" : "No part known to be outside" },
  { id: "fits", name: "Paper type", group: "Scheme of work", kind: "set", order: ["yes", "no"],
    keys: (question) => question.plan?.fits == null ? [] : [question.plan.fits ? "yes" : "no"],
    option: (key) => key === "yes" ? "A type this paper takes" : "Another type" },
  { id: "status", name: "Extraction", group: "Status", kind: "set", keys: (question) => [question.runState ?? ""],
    option: (key) => states[key] ?? (key || "No extraction run") },
  // The Catalogue's version states of the question paper the shown revision was extracted from.
  { id: "version", name: "Extraction version", group: "Status", fact: "version", kind: "set", order: Object.keys(versions),
    keys: (question) => known(question, "version") ? [question.facts.version] : [], option: (key) => versions[key] ?? key },
  { id: "llm", name: "LLM reading", group: "Status", ...flag(FLAGS.llm, "With an LLM reading", "Without an LLM reading") },
  { id: "human", name: "Human reading", group: "Status", ...later("human", Boolean, "With a Human reading", "Without a Human reading") },
  { id: "scheme", name: "Mark scheme", group: "Status", ...link(LINKS.scheme, "Mark scheme linked", "No mark scheme linked") },
  { id: "report", name: "Examiner report", group: "Status", ...link(LINKS.report, "Examiner report linked", "No examiner report linked") },
];
// The filters that need an open paper of a scheme of work.
export const PLAN_FILTERS = ["taught", "reuse", "outside", "fits"];
export const filterById = new Map(FILTERS.map((filter) => [filter.id, filter]));
// Facts available from a bounded paper-order read, without a plan, listing
// or the deferred content/version checks. The full explorer offers the rest.
export const PAGE_FILTERS = FILTERS.filter(filter => filter.identity != null ||
  ["language", "type", "task", "difficulty", "marks", "parts", "section", "status"].includes(filter.id));
export const canPageFilters = active => Object.keys(active).every(id => PAGE_FILTERS.some(filter => filter.id === id));

const keysOf = (filter, subject) => filter.kind === "range" ? [JSON.stringify(filter.value(subject))] : filter.keys(subject);

export function isActive(filter, state) {
  if (filter.kind === "range") return Boolean(state) && (state.min != null || state.max != null || state.unknown === true);
  return Array.isArray(state) && state.length > 0;
}

// The stored filters that still have the expected shape.
export function validFilters(saved) {
  const result = {};
  if (!saved || typeof saved !== "object") return result;
  const bound = (value) => Number.isFinite(value) ? value : null;
  for (const filter of FILTERS) {
    const state = saved[filter.id];
    const clean = filter.kind === "range"
      ? state && typeof state === "object" && { min: bound(state.min), max: bound(state.max), unknown: Boolean(filter.unknown) && state.unknown === true }
      : Array.isArray(state) && [...new Set(state.filter((key) => typeof key === "string"))];
    if (clean && isActive(filter, clean)) result[filter.id] = clean;
  }
  return result;
}

function test(filter, state) {
  if (filter.kind === "set") {
    const selected = new Set(state);
    return (subject) => filter.keys(subject).some((key) => selected.has(key));
  }
  const { min, max, unknown } = state;
  const ranged = min != null || max != null;
  return (subject) => {
    const value = filter.value(subject);
    if (value == null) return unknown === true;
    return ranged && (min == null || value >= min) && (max == null || value <= max);
  };
}

function compile(active, except) {
  const placement = [], question = [];
  for (const filter of FILTERS) {
    if (filter.id === except || !isActive(filter, active[filter.id])) continue;
    (filter.identity != null ? placement : question).push(test(filter, active[filter.id]));
  }
  const placed = (entry) => placement.every((check) => check(entry));
  return {
    placed,
    passes: (subject) => question.every((check) => check(subject)) &&
      (!placement.length || placementsOf(subject).some(placed)),
    questionOnly: (subject) => question.every((check) => check(subject)),
    empty: !placement.length && !question.length,
  };
}

// A predicate for the active filters: (question) => boolean.
export function matcher(active) {
  const compiled = compile(active);
  return compiled.empty ? () => true : compiled.passes;
}

// How many of questions would match with each option of one filter, given
// the other active filters: Map key → count. One pass over questions.
export function countOptions(questions, active, id) {
  const filter = filterById.get(id);
  const others = compile(active, id);
  const counts = new Map();
  const add = (key) => counts.set(key, (counts.get(key) ?? 0) + 1);
  for (const question of questions) {
    if (filter.identity == null) {
      if (others.passes(question)) for (const key of keysOf(filter, question)) add(key);
      continue;
    }
    if (!others.questionOnly(question)) continue;
    const entries = placementsOf(question).filter(others.placed);
    if (entries.length === 1) for (const key of keysOf(filter, entries[0])) add(key);
    else if (entries.length) for (const key of new Set(entries.flatMap((entry) => keysOf(filter, entry)))) add(key);
  }
  return counts;
}

// Whether some question still lacks the fact a filter reads on first use.
const pendingFact = (filter, questions) => Boolean(filter.fact) && questions.some((question) => !known(question, filter.fact));

// The options present in the library, per filter: Map id → Map key → label,
// in display order. A filter over a fact not yet read lists all its options.
export function collectDomains(questions, definitions, found) {
  for (const filter of definitions) if (!found.has(filter.id)) found.set(filter.id, new Map());
  const note = (filter, subject) => {
    const options = found.get(filter.id);
    for (const key of keysOf(filter, subject)) if (!options.has(key)) options.set(key, optionLabel(filter, key, subject));
  };
  const placements = definitions.filter((filter) => filter.identity != null);
  const own = definitions.filter((filter) => filter.identity == null);
  // A paper's questions share its entries: each is noted once.
  const noted = new Set();
  for (const question of questions) {
    for (const filter of own) note(filter, question);
    for (const entry of placementsOf(question)) {
      if (noted.has(entry)) continue;
      noted.add(entry);
      for (const filter of placements) note(filter, entry);
    }
  }
  return found;
}

export function filterDomains(questions, definitions = FILTERS, found = new Map()) {
  collectDomains(questions, definitions, found);
  for (const filter of definitions) {
    if (pendingFact(filter, questions)) {
      found.set(filter.id, new Map(filter.order.map((key) => [key, filter.option(key)])));
      continue;
    }
    const options = [...found.get(filter.id)];
    if (filter.kind === "range") options.sort(([a], [b]) => a === "null" ? 1 : b === "null" ? -1 : JSON.parse(a) - JSON.parse(b));
    else if (filter.order) options.sort(([a], [b]) => filter.order.indexOf(a) - filter.order.indexOf(b));
    else options.sort(([, a], [, b]) => collator.compare(a, b));
    found.set(filter.id, new Map(options));
  }
  return found;
}

// A label from an option key alone, for a stored option this library lacks;
// a definition without option labels (the Catalogue's) uses the key.
export const keyLabel = (filter, key) => filter.kind === "range" || filter.option ? optionLabel(filter, key) : key;

function optionLabel(filter, key, subject) {
  if (filter.kind === "range") return key === "null" ? filter.unknown ?? "Unknown" : String(JSON.parse(key));
  return filter.option(filter.identity != null ? JSON.parse(key) : key, subject);
}

// question.links: a mark scheme linked to one of its papers; an examiner
// report linked to one of its papers or series (as app.js renderMaterial).
// The paper and series keys of one paper's entries, which its questions share.
const aidKeys = new WeakMap();
function keysOfEntries(entries) {
  let keys = aidKeys.get(entries);
  if (!keys) aidKeys.set(entries, keys = {
    papers: entries.flatMap(({ paper }) => [paperKey(paper), ...(paper.length > 6 ? [paperKey(paper.slice(0, 6))] : [])]),
    series: entries.map(({ paper }) => seriesKey(paper)) });
  return keys;
}
export function linkStudyAids(questions, documents) {
  const schemes = new Set(), reports = new Set(), series = new Set();
  for (const source of documents) {
    if (source.kind === "mark_scheme") for (const key of source.papers) schemes.add(key);
    if (source.kind !== "examiner_report") continue;
    for (const key of source.papers) reports.add(key);
    for (const key of source.series) series.add(key);
  }
  for (const question of questions) {
    // A translation without a scheme of its own uses the English one.
    const own = keysOfEntries(question.entries), placed = keysOfEntries(placementsOf(question));
    const some = (found) => own.papers.some((key) => found.has(key)) || placed.papers.some((key) => found.has(key));
    question.links = (some(schemes) ? LINKS.scheme : 0) |
      (some(reports) || own.series.some((key) => series.has(key)) ? LINKS.report : 0);
  }
}
