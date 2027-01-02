// The Explorer's By syllabus tree: each syllabus with tagged questions, what its
// points are about (content, objectives, command words…), then the points as
// the syllabus nests them. A branch holds the questions tagged with it or with
// anything below it. Pure: no DOM, no database. Shaped like the index of
// question-hierarchy.js so that the Explorer draws both alike.
import { facetsOf } from "./syllabus-points.js";
import { scopeKey } from "./question-hierarchy.js";
import { translationsOf } from "./paper-versions.js";
import { syllabusLabel } from "./ui.js";

export const POINTS = "points";
// Tags Peep proposes below this confidence are left out by "Confident tags only".
export const CONFIDENT = 0.6;
const GROUPS = { content: "Content", objective: "Assessment objectives", command_term: "Command words", skill: "Skills",
  nature_of_science: "Nature of science", knowledge: "Knowledge", concept: "Key concepts", text: "Set texts", language: "Language" };

const union = (lists) => lists.length === 1 ? lists[0] : [...new Set(lists.flat())].sort((a, b) => a - b);

// A scope made of ticked points: [{ dimension: "ticks", value: [point ids], label }].
export const ticksOf = (path) => path[0]?.dimension === "ticks" ? path[0].value : [];
export const isPointScope = (path) => ["ticks", "edition", "stretch"].includes(path[0]?.dimension);

// What of the tree must be read where these branches (keys: scopeKey) are expanded
// and this scope is selected: { editions, stretch: [edition ID], points: [point ID] }.
export function openPoints(expanded, scope) {
  const found = { edition: new Set(), stretch: new Set() };
  const root = scopeKey([]), keys = expanded instanceof Set && expanded.has(root) ? expanded : [];
  for (const key of keys) {
    let fields;
    try { fields = JSON.parse(key); } catch { continue; }
    if (Array.isArray(fields) && fields.length === 1) found[fields[0]?.[0]]?.add(fields[0][1]);
  }
  found[scope[0]?.dimension]?.add(scope[0].value);
  return { editions: [...found.edition], stretch: [...found.stretch], points: ticksOf(scope) };
}

// The points and tags after later saves, which gave the tags of the questions
// they changed: { changed: [question ID], tags }. The same data when nothing did;
// null when a tag is for an edition that had none, whose points and links it lacks.
export function withTags(data, { changed, tags }) {
  if (!changed.length) return data;
  const again = new Set(changed), before = data.tags.filter(([question]) => again.has(question));
  if (JSON.stringify(before) === JSON.stringify(tags)) return data;
  const editionOf = new Map(data.points.map(([id, edition]) => [id, edition]));
  const tagged = new Set(data.tags.map(([, point]) => editionOf.get(point)));
  if (tags.some(([, point]) => !editionOf.has(point) || !tagged.has(editionOf.get(point)))) return null;
  return { ...data, tags: [...data.tags.filter(([question]) => !again.has(question)), ...tags].sort(([a, p], [b, q]) => a - b || p - q) };
}

// data: what the library worker's syllabusTagTree gives, or its pointTree, which has
// the points and tags of the opened editions alone. Then an edition not opened is
// a branch with its count and unread, and an opened one's possible stretch is
// unread, without a count, until that is opened too. questions: the list's
// questions, whose place in it is their ordinal.
// confident: leave out proposals below 0.6. weak: only those, while they wait
// for a person, on the point they were proposed for (links carry nothing).
export function createPointIndex(questions, data, confident = false, weak = false) {
  const ordinalOf = new Map();
  for (const [ordinal, question] of questions.entries()) {
    ordinalOf.set(question.key, ordinal);
    // A translation's tags find its original, which is the one listed.
    for (const other of translationsOf(question)) ordinalOf.set(other.key, ordinal);
  }
  const points = new Map((data?.points ?? []).map(([id, edition, parent, kind, printed, title]) =>
    [id, { id, edition, parent, kind, printed, title, own: new Set(), below: [] }]));
  const facets = facetsOf([...points.values()]);
  const directContent = new Map();
  for (const point of points.values()) points.get(point.parent)?.below.push(point);
  for (const [question, id, confidence, waiting] of data?.tags ?? []) {
    const ordinal = ordinalOf.get(`saved:${question}`), point = points.get(id);
    if (ordinal == null || !point) continue;
    if (weak ? !(waiting != null && waiting < CONFIDENT) : confident && confidence != null && confidence < CONFIDENT) continue;
    point.own.add(ordinal);
    if (!weak && facets.get(id) === "content") {
      if (!directContent.has(point.edition)) directContent.set(point.edition, new Set());
      directContent.get(point.edition).add(ordinal);
    }
  }
  // A link carries the questions tagged with one point to another, one step only.
  const related = new Map();
  const carried = (weak ? [] : data?.links ?? []).map(([from, to]) => {
    const source = points.get(from), target = points.get(to);
    if (source && target && facets.get(from) === "content" && facets.get(to) === "content") {
      if (!related.has(target.edition)) related.set(target.edition, new Set());
      related.get(target.edition).add(source.edition);
    }
    return [target, [...source?.own ?? []]];
  });
  for (const [point, ordinals] of carried) for (const ordinal of point ? ordinals : []) point.own.add(ordinal);
  const membersOf = (point) => point.members ??= union([[...point.own].sort((a, b) => a - b), ...point.below.map(membersOf)]);
  const label = ({ printed, title }) => !printed || title.startsWith(printed) ? title : `${printed} ${title}`;

  const node = (path, members, more = {}) => ({ key: scopeKey(path), path, members, label: path.at(-1)?.label ?? "All questions", ...more });
  const pointNode = (path, point) => node([...path, { dimension: "point", value: point.id, label: label(point) }], membersOf(point),
    { point: point.id, facet: facets.get(point.id), opens: point.below.some((below) => membersOf(below).length), source: point });
  const tagged = (list) => list.filter((point) => membersOf(point).length);

  const root = node([], questions.map((_, index) => index), { opens: true });
  const pathOf = ([id, board, code, title, first, last]) => [{ dimension: "edition", value: id,
    label: `${board === "IB" ? "IB " : ""}${syllabusLabel(board, code, title)} · ${last && last !== first ? `${first}–${last}` : String(first)}` }];
  const editions = (data?.editions ?? []).map((described) => {
    const [id, board, code] = described;
    const tops = tagged([...points.values()].filter((point) => point.edition === id && point.parent == null));
    const path = pathOf(described);
    const edition = node(path, union(tops.map(membersOf).concat([[]])), { opens: true, id, board, code });
    edition.children = Object.entries(GROUPS).map(([facet, name]) => {
      const group = tops.filter((point) => facets.get(point.id) === facet);
      const groupPath = [...path, { dimension: "facet", value: facet, label: name }];
      const branch = node(groupPath, union(group.map(membersOf).concat([[]])), { opens: true });
      branch.children = group.map((point) => pointNode(groupPath, point));
      return branch;
    }).filter((branch) => branch.children.length);
    return edition;
  });
  const opened = data?.counts && new Set(data.opened), read = new Map(editions.map((edition) => [edition.id, edition]));
  root.children = !opened ? editions.filter((edition) => edition.members.length) : data.counts.flatMap((described) => {
    const count = described[weak ? 8 : confident ? 7 : 6];
    return opened.has(described[0]) ? [read.get(described[0])].filter((edition) => edition?.members.length)
      : count ? [node(pathOf(described), [], { opens: true, unread: true, count })] : [];
  });

  const stretchOf = (target) => [{ dimension: "stretch", value: target.id, label: "Possible stretch for " + target.label }];
  // Keep possible stretch separate from the syllabus counts and tick scopes.
  // Only direct content tags qualify as sources. A shared objective does not
  // establish coverage, and a different edition of the same syllabus isn't a sister.
  for (const target of editions) {
    const waits = opened && !data.stretched.includes(target.id);
    if (weak || (opened && !opened.has(target.id))) continue;
    if (waits) {
      if (data.related.includes(target.id)) root.children.push(node(stretchOf(target), [], { opens: true, unread: true, count: null }));
      continue;
    }
    const sources = related.get(target.id);
    if (!sources) continue;
    const covered = new Set(target.children.find((branch) => branch.path.at(-1).value === "content")?.members);
    const path = stretchOf(target);
    const children = [];
    for (const source of editions) {
      if (!sources.has(source.id) || (source.board === target.board && source.code === target.code)) continue;
      const members = [...directContent.get(source.id) ?? []].filter((ordinal) => !covered.has(ordinal)).sort((a, b) => a - b);
      if (members.length) children.push(node([...path, { dimension: "source", value: source.id, label: "Tagged in " + source.label }], members));
    }
    if (children.length || opened) root.children.push(node(path, union(children.map((child) => child.members).concat([[]])), { opens: children.length > 0, children }));
  }

  function children(branch) {
    if (!branch.children) branch.children = branch.source ? tagged(branch.source.below).map((point) => pointNode(branch.path, point)) : [];
    return branch.children;
  }

  function findPath(path) {
    const ancestors = [root];
    for (const { dimension, value } of path) {
      const child = children(ancestors.at(-1)).find((each) => each.path.at(-1).dimension === dimension && each.path.at(-1).value === value);
      if (!child) return [];
      ancestors.push(child);
    }
    return ancestors;
  }

  // Ticked points: any of those about the same thing (two content points), and
  // all of the things ticked (that content and that objective).
  function ticked(ids) {
    const groups = new Map();
    for (const id of ids) {
      const point = points.get(id);
      if (point) groups.set(facets.get(id), [...(groups.get(facets.get(id)) ?? []), membersOf(point)]);
    }
    let found;
    for (const lists of groups.values()) {
      const any = new Set(lists.flat());
      found = found ? found.filter((ordinal) => any.has(ordinal)) : [...any].sort((a, b) => a - b);
    }
    return found ?? [];
  }

  return { root: () => root, children, findPath,
    members: (path) => path[0]?.dimension === "ticks" ? ticked(path[0].value) : findPath(path).at(-1)?.members ?? [],
    // What a scope of these ticks is called.
    tickLabel(ids) {
      const known = ids.map((id) => points.get(id)).filter(Boolean);
      return known.length === 1 ? label(known[0]) : `${ids.length} syllabus points`;
    },
    empty: !root.children.length };
}
