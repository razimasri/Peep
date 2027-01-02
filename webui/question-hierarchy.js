// Dimensions are projections of stored placements. A question can contribute
// multiple complete placements (for example, papers listed in two syllabuses).
import { placementsOf, translationsOf, variantName, variantRank } from "./paper-versions.js";
import { paperKey, sessionLabel, syllabusLabel } from "./ui.js";

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const byLabel = (a, b) => collator.compare(a.label, b.label);

// Cambridge IGCSE and A Level are separate qualifications under one board.
const qualifications = { IGCSE: "IGCSE", AS_A_LEVEL: "International AS & A Level", O_LEVEL: "O Level" };

// The board branch a syllabus of this awarding body and qualification sits under.
export const boardValue = (body, qualification) => body == null ? null : [body, qualifications[qualification] ?? qualification].filter(Boolean).join(" ");
// Readers look for the level first: "AS & A Level · Cambridge".
export function boardLabel(body, qualification) {
  const level = (qualifications[qualification] ?? qualification)?.replace(/^International /, "");
  return level ? `${level} · ${body}` : body;
}

// What a paper is called: "Paper 2", with the name its syllabus gives it for
// that exam year where one is saved ("Paper 2 · Multiple Choice (Extended)").
// An IB paper code tells its level: "HP1" is "Paper 1 (HL)".
const LEVELS = { H: "HL", S: "SL", B: "HL and SL" };
let paperNames = new Map(), paperNamesKey = "[]";
export function paperTitle([board, syllabus, year, , code]) {
  const named = paperNames.get(`${board}\n${syllabus}\n${code}`)?.find(([first, last]) => year >= first && year <= (last ?? Infinity))?.[2];
  const ib = board === "IB" && /^([HSB])P(\d.*)$/.exec(code);
  if (board === "IB") return named && !/^paper\b/i.test(named) ? `${code} · ${named}` : named || (ib ? `Paper ${ib[2]} (${LEVELS[ib[1]]})` : String(code));
  return named && !/^paper\b/i.test(named) ? `Paper ${code} · ${named}` : named || `Paper ${code}`;
}
// names: [[board, syllabus code, first exam year, last or null, paper code, name]],
// as the library worker's paperNames gives them. True when they changed, and
// the labels worked out from the earlier ones are forgotten.
export function setPaperNames(names) {
  const key = JSON.stringify(names);
  if (key === paperNamesKey) return false;
  paperNamesKey = key;
  paperNames = new Map();
  for (const [board, syllabus, first, last, code, name] of names) {
    const at = `${board}\n${syllabus}\n${code}`;
    paperNames.set(at, [...(paperNames.get(at) ?? []), [first, last, name]]);
  }
  descriptors = new WeakMap();
  return true;
}

const dimensions = {
  board: {
    title: "Exam board",
    value: ({ paper, qualification }) => boardValue(paper[0], qualification),
    label: (code, { paper, qualification }) => boardLabel(paper[0], qualification),
  },
  syllabus: {
    title: "Syllabus", value: ({ paper }) => paper[1],
    label: (code, placement) => syllabusLabel(placement.paper[0], code, placement.title),
  },
  year: { title: "Year", value: ({ paper }) => paper[2], sort: (a, b) => byLabel(b, a) },
  session: { title: "Session", value: ({ paper }) => paper[3], label: (code, { paper }) => sessionLabel(paper[0], code) },
  component: { title: "Paper", value: ({ paper }) => paper[4], label: (code, { paper }) => paperTitle(paper) },
  variant: { title: "Variant", value: ({ paper }) => paper[5], label: (code, { paper }) => code === "" ? "No variant" : paper[0] === "IB" ? variantName(paper) : `Variant ${code}` },
};

// Both groupings browse exam papers; the keys are the ones browsers have stored.
export const hierarchies = {
  syllabus: { name: "By exam paper", order: ["board", "syllabus", "year", "session", "component", "variant"] },
  year: { name: "By year", order: ["year", "board", "syllabus", "session", "component", "variant"] },
};

// The fields below a syllabus year, and the codes of the syllabuses whose papers a
// tree with these branches expanded (keys: scopeKey) or this scope selected shows.
const PAPER_FIELDS = ["session", "component", "variant"];
export function openSyllabuses(expanded, scope) {
  const codes = new Set(), add = (fields) => {
    const at = (name) => fields.find(([dimension]) => dimension === name)?.[1];
    if (at("board") != null && at("year") != null && at("syllabus") != null) codes.add(at("syllabus"));
  };
  for (const key of expanded) {
    let fields;
    try { fields = JSON.parse(key); } catch { continue; /* More, at the end of a list */ }
    if (Array.isArray(fields) && fields.length >= 3 && fields.every((_, index) => expanded.has(JSON.stringify(fields.slice(0, index))))) add(fields);
  }
  if (scope.some(({ dimension }) => PAPER_FIELDS.includes(dimension))) add(scope.map(({ dimension, value }) => [dimension, value]));
  return [...codes].slice(0, 200);
}

const unclassified = { dimension: "unclassified", value: null, label: "Unclassified" };
export const scopeKey = (path) => JSON.stringify(path.map(({ dimension, value }) => [dimension, value]));

function facet(dimension, placement) {
  const definition = dimensions[dimension];
  const value = definition.value(placement) ?? null;
  const label = value == null ? `Unknown ${definition.title.toLowerCase()}`
    : definition.label?.(value, placement) ?? String(value);
  return { dimension, value, label };
}

export function paperScope(placement, hierarchy) {
  return hierarchies[hierarchy].order.map((dimension) => facet(dimension, placement));
}

// A placement's facets depend on the placement alone, and a paper's questions
// share theirs through every reload that leaves the paper as it was.
let descriptors = new WeakMap();

// A question with unread stands for the papers of some syllabus years, whose
// sessions and papers are not known yet: children() has none below such a year.
export function createQuestionIndex(questions) {
  // Keep one placement object per distinct metadata path and compact postings
  // in question order. Tree branches and their postings are computed on demand.
  const placements = new Map();
  const papers = new Map();
  const dimensionNames = Object.keys(dimensions);
  for (const [ordinal, question] of questions.entries()) {
    const entries = placementsOf(question);
    for (const entry of entries.length ? entries : [null]) {
      let descriptor = entry && descriptors.get(entry);
      if (entry && !descriptor) {
        const fields = Object.fromEntries(dimensionNames.map((dimension) => [dimension, facet(dimension, entry)]));
        descriptor = { fields, key: scopeKey(Object.values(fields)), identity: paperKey(entry.paper.slice(0, 6)) };
        descriptors.set(entry, descriptor);
      }
      if (descriptor && !question.unread && !papers.has(descriptor.identity)) papers.set(descriptor.identity, entry);
      const key = (descriptor?.key ?? "") + (question.unread ? ":unread" : "");
      let placement = placements.get(key);
      if (!placement) {
        placement = { fields: descriptor?.fields, ordinals: [], unread: question.unread };
        placements.set(key, placement);
      }
      if (placement.ordinals.at(-1) !== ordinal) placement.ordinals.push(ordinal);
    }
    // A translation is found at its original's placement.
    for (const { entries: [own] } of translationsOf(question)) {
      const identity = paperKey(own.paper.slice(0, 6));
      if (!papers.has(identity)) papers.set(identity, entries[0]);
    }
  }
  const all = [...placements.values()];
  const ordinals = questions.map((_, index) => index);
  const roots = new Map();

  function makeNode(path, groups, members) {
    return { key: scopeKey(path), path, groups, members, label: path.at(-1)?.label ?? "All questions" };
  }

  function membersOf(groups) {
    if (!groups.length) return [];
    if (groups.length === 1) return groups[0].ordinals;
    const members = new Set();
    for (const group of groups) for (const ordinal of group.ordinals) members.add(ordinal);
    return [...members].sort((a, b) => a - b);
  }

  function root(hierarchy) {
    if (!roots.has(hierarchy)) roots.set(hierarchy, makeNode([], all, ordinals));
    return roots.get(hierarchy);
  }

  function children(node, hierarchy) {
    if (node.children) return node.children;
    const dimension = hierarchies[hierarchy].order[node.path.length];
    if (!dimension || node.path[0]?.dimension === "unclassified") return [];
    if (PAPER_FIELDS.includes(dimension) && node.groups.some(({ unread }) => unread)) return [];
    const buckets = new Map();
    for (const group of node.groups) {
      const field = group.fields?.[dimension] ?? unclassified;
      const key = scopeKey([field]);
      if (!buckets.has(key)) buckets.set(key, { field, groups: [] });
      buckets.get(key).groups.push(group);
    }
    const sort = dimensions[dimension].sort ?? byLabel;
    const classified = [];
    let other;
    for (const { field, groups } of buckets.values()) {
      const child = makeNode([...node.path, field], groups, membersOf(groups));
      if (field.dimension === "unclassified") other = child;
      else classified.push(child);
    }
    classified.sort(sort);
    // An IB paper's version that suits the reader comes first (paper-versions.js).
    if (dimension === "variant") {
      const rank = new Map(classified.map((child) => {
        const at = (name) => child.path.find((field) => field.dimension === name)?.value;
        const [board] = String(at("board") ?? "").split(" ");
        return [child, variantRank([board, at("syllabus"), at("year"), at("session"), at("component"), at("variant")])];
      }));
      classified.sort((a, b) => rank.get(a) - rank.get(b));
    }
    node.children = other ? [...classified, other] : classified;
    return node.children;
  }

  function findPath(path, hierarchy) {
    if (!path.length) return [root(hierarchy)];
    const order = hierarchies[hierarchy].order;
    const ordered = path[0].dimension === "unclassified" ? path
      : order.slice(0, path.length).map((dimension) => path.find((field) => field.dimension === dimension));
    if (ordered.length !== path.length || ordered.includes(undefined)) return [];
    const ancestors = [root(hierarchy)];
    for (const { dimension, value } of ordered) {
      const child = children(ancestors.at(-1), hierarchy).find((node) => {
        const field = node.path.at(-1);
        return field.dimension === dimension && field.value === value;
      });
      if (!child) return [];
      ancestors.push(child);
    }
    return ancestors;
  }

  function members(path, hierarchy) {
    const branch = findPath(path, hierarchy).at(-1);
    if (branch) return branch.members;
    return membersOf(all.filter(({ fields }) => path.every(({ dimension, value }) => {
      if (dimension === "unclassified") return !fields;
      return fields?.[dimension]?.value === value;
    })));
  }

  return { questions, root, children, findPath, members,
    paper: (key) => key ? papers.get(paperKey(JSON.parse(key).slice(0, 6))) : undefined };
}

export function hasChildren(node, hierarchy) {
  return node.path[0]?.dimension !== "unclassified" && node.path.length < hierarchies[hierarchy].order.length
    && node.groups.length > 0;
}
