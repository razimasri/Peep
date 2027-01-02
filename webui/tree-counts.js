// What the Explorer's two trees open with, kept by the save that changes a paper
// (library-listing.js), so that opening a tree costs totals and opening a syllabus
// costs that syllabus (roadmap/growth.md, Part B). All in library_count:
//
// By exam paper. 'paper' has a row for each paper with questions, 'papers' the same
// added up. Their place names the syllabus years the paper belongs to,
// [[syllabus ID, year], …]: a paper of two syllabuses counts once in a branch that
// holds both. Their value is the number of questions.
//
// By syllabus points. 'tagged' has up to three rows for a paper and an edition,
// 'points' the same added up. Their place is the edition's ID and which tags count:
// all, confident (none proposed below CONFIDENT) or weak (only those, waiting for a
// person). Their value is the number of questions tagged in the edition, or in
// another whose point is linked to one of its own (question-points.js).
//
// A paper's rows begin with its ID. state, in library_listing's 'state' row: for
// each tree { version, next: the paper the slices go on after, null when all have
// their rows, again: whether to go through all once more then, full: whether they
// all had them once }. Rows being made again are shown meanwhile.
import { rows } from "./question-rows.js";
import { CONFIDENT } from "./question-points.js";
import { facetsOf } from "./syllabus-points.js";
import { liveTags } from "./syllabus-tags.js";

// Increment when a row would read differently.
const VERSION = 1;
const SLICE = 500;
const list = values => JSON.stringify([...values]);
const GIVEN = "(SELECT value FROM json_each(?))";
const startOf = paper => String(paper).padStart(12, "0");
export const treeReady = (state, tree) => state?.[tree]?.version === VERSION && state[tree].full === true;
// Where the filling of either goes on, or null when both are done.
export const treesLeft = state => {
  const left = Object.keys(TREES).map(tree => state?.[tree]?.version === VERSION ? state[tree].next : -1);
  return left.every(next => next === null) ? null : left.join();
};

// [[paper, place, value], …] of these papers as the library now is.
function papersOf(db, papers) {
  const counts = new Map(rows(db, `SELECT paper_id, count(*) FROM question WHERE paper_id IN ${GIVEN} GROUP BY paper_id`, [list(papers)])), groups = new Map();
  for (const [paper, syllabus, year] of rows(db, `SELECT DISTINCT pe.paper_id, e.syllabus_id, pe.exam_year FROM json_each(?) w CROSS JOIN paper_entry pe ON pe.paper_id=w.value
      CROSS JOIN syllabus_edition e ON e.id=pe.edition_id ORDER BY 1, 2, 3`, [list(papers)]))
    if (counts.has(paper)) groups.set(paper, [...(groups.get(paper) ?? []), [syllabus, year]]);
  return [...groups].map(([paper, places]) => [paper, JSON.stringify(places), counts.get(paper)]);
}
function pointsOf(db, papers) {
  const questions = new Map(rows(db, `SELECT id, paper_id FROM question WHERE paper_id IN ${GIVEN}`, [list(papers)]));
  const tags = liveTags(db, [...questions.keys()]);
  if (!tags.length) return [];
  const nodes = list(new Set(tags.map(([, node]) => node))), linked = new Map();
  const editions = new Map(rows(db, `SELECT id, edition_id FROM syllabus_node WHERE id IN ${GIVEN}`, [nodes]));
  for (const [node, edition] of linksOf(db, nodes)) linked.set(node, (linked.get(node) ?? new Set()).add(edition));
  const found = new Map(), count = (question, edition, which) => {
    const key = [questions.get(question), edition, which].join("\n");
    found.set(key, (found.get(key) ?? new Set()).add(question));
  };
  for (const [question, node, confidence, waiting] of tags) {
    for (const edition of [editions.get(node), ...linked.get(node) ?? []]) {
      count(question, edition, "all");
      if (confidence == null || confidence >= CONFIDENT) count(question, edition, "confident");
    }
    if (waiting != null && waiting < CONFIDENT) count(question, editions.get(node), "weak");
  }
  return [...found].map(([key, each]) => { const [paper, ...place] = key.split("\n"); return [Number(paper), place.join("\n"), each.size]; });
}
// The editions of the points these are linked to: [[point, edition], …].
const linksOf = (db, nodes) => rows(db, `SELECT c.source_node_id, n.edition_id FROM json_each(?1) w CROSS JOIN syllabus_crosswalk c ON c.source_node_id=w.value
    CROSS JOIN syllabus_node n ON n.id=c.target_node_id WHERE c.review_state IN ('proposed', 'approved')
  UNION SELECT c.target_node_id, n.edition_id FROM json_each(?1) w CROSS JOIN syllabus_crosswalk c ON c.target_node_id=w.value
    CROSS JOIN syllabus_node n ON n.id=c.source_node_id WHERE c.review_state IN ('proposed', 'approved')`, [nodes]);
const TREES = { papers: { row: "paper", total: "papers", of: papersOf }, points: { row: "tagged", total: "points", of: pointsOf } };

// Rewrites these papers' rows, and the totals by what that changed.
function write(db, { row, total, of }, papers) {
  const before = rows(db, `SELECT c.place, c.value FROM json_each(?) w CROSS JOIN library_count c ON c.kind=? AND c.place>=w.value||char(10) AND c.place<w.value||char(11)`,
    [list(papers.map(startOf)), row]);
  const after = of(db, papers).map(([paper, place, value]) => [`${startOf(paper)}\n${place}`, value]);
  const held = new Map(before), now = new Map(after), sums = new Map();
  const add = (place, value) => { const at = place.slice(place.indexOf("\n") + 1); sums.set(at, (sums.get(at) ?? 0) + value); };
  for (const [place, value] of before) if (now.get(place) !== value) add(place, -value);
  const added = after.filter(([place, value]) => held.get(place) !== value);
  for (const [place, value] of added) add(place, value);
  const gone = before.filter(([place]) => !now.has(place)).map(([place]) => place);
  if (gone.length) db.run(`DELETE FROM library_count WHERE kind=? AND place IN ${GIVEN}`, [row, list(gone)]);
  const put = (kind, entries, change) => entries.length && db.run(`INSERT INTO library_count (kind, place, value) SELECT ?, value->>0, value->>1 FROM json_each(?) WHERE true
    ON CONFLICT (kind, place) DO UPDATE SET value=${change}`, [kind, JSON.stringify(entries)]);
  put(row, added, "excluded.value");
  const changed = [...sums].filter(([, value]) => value);
  put(total, changed, "value+excluded.value");
  if (changed.length) db.run(`DELETE FROM library_count WHERE kind=? AND value=0 AND place IN ${GIVEN}`, [total, list(changed.map(([place]) => place))]);
}

// Inside the transaction that ends a save. changed: for each tree the papers the
// save changed, or null when it cannot name them all, or changed the points or
// links themselves: then all are gone through again. seconds: how long a
// background save may go on with that. Returns the new state.
export function updateTrees(db, state, changed, seconds = 0) {
  if (!rows(db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='library_count'").length) return undefined;
  const until = performance.now() + seconds * 1000, next = {};
  for (const [name, tree] of Object.entries(TREES)) {
    let at = state?.[name]?.version === VERSION ? state[name] : seconds ? { version: VERSION, next: 0 } : undefined;
    if (!at) continue;
    // Slices under way go on, and through all once more: begun again at each such save they might never end.
    if (!changed[name]) at = at.next === null ? { ...at, next: 0 } : { ...at, again: true };
    else if (changed[name].length) write(db, tree, changed[name]);
    while (seconds && at.next !== null) {
      const to = at.next + SLICE;
      const ids = new Set([...rows(db, "SELECT id FROM paper WHERE id>? AND id<=?", [at.next, to]).map(([id]) => id),
        ...rows(db, "SELECT place FROM library_count WHERE kind=? AND place>=? AND place<?", [tree.row, startOf(at.next + 1), startOf(to + 1)]).map(([place]) => Number(place.slice(0, 12)))]);
      if (ids.size) write(db, tree, [...ids]);
      const last = Math.max(rows(db, "SELECT max(id) FROM paper")[0][0] ?? 0, Number(rows(db, "SELECT max(place) FROM library_count WHERE kind=?", [tree.row])[0][0]?.slice(0, 12) ?? 0));
      at = to < last ? { ...at, next: to } : { version: VERSION, next: at.again ? 0 : null, full: true };
      if (performance.now() >= until) break;
    }
    next[name] = at;
  }
  return next;
}

// --- What the Explorer reads (question-catalogue.js) ---
// { syllabuses: [[board, code, title, qualification]], opened: [code],
//   totals: [[[[place in syllabuses, year], …], questions], …], without the opened syllabuses' papers,
//   papers: [[paper ID, place in syllabuses, year, session, component, variant, questions]] of theirs }.
export function readPaperTotals(db, codes) {
  const syllabuses = [], places = new Map(), open = new Set(codes), opened = [];
  for (const [id, ...syllabus] of rows(db, "SELECT id, awarding_body, code, title, qualification FROM syllabus")) {
    places.set(id, syllabuses.push(syllabus) - 1);
    if (open.has(syllabus[1])) opened.push(id);
  }
  const own = new Set(opened), totals = rows(db, "SELECT place, value FROM library_count WHERE kind='papers'").map(([place, value]) => [JSON.parse(place), value])
    .filter(([groups]) => !groups.some(([syllabus]) => own.has(syllabus))).map(([groups, value]) => [groups.map(([syllabus, year]) => [places.get(syllabus), year]), value]);
  const papers = !opened.length ? [] : rows(db, `WITH own AS MATERIALIZED (SELECT DISTINCT pe.paper_id FROM json_each(?) w CROSS JOIN syllabus_edition e ON e.syllabus_id=w.value
        CROSS JOIN paper_entry pe ON pe.edition_id=e.id)
      SELECT pe.paper_id, e.syllabus_id, pe.exam_year, pe.series_code, pe.component_code, pe.variant_code, c.value FROM own o
        CROSS JOIN library_count c ON c.kind='paper' AND c.place>=printf('%012d',o.paper_id)||char(10) AND c.place<printf('%012d',o.paper_id)||char(11)
        CROSS JOIN paper_entry pe ON pe.paper_id=o.paper_id CROSS JOIN syllabus_edition e ON e.id=pe.edition_id ORDER BY pe.paper_id`, [list(opened)])
    .map(([paper, syllabus, ...rest]) => [paper, places.get(syllabus), ...rest]);
  return { syllabuses, totals, papers, opened: [...open] };
}

// open: { editions, stretch: [edition ID], points: [point ID, whose editions are meant] }.
// As tagTree gives them, for the opened editions alone: their points, the points
// linked to those, and the live tags on both; for stretch also all points and tags of
// the editions linked to them. And
// { counts: [[id, board, code, title, first exam year, last, all, confident, weak]], every edition with tagged questions,
//   opened, stretched: [edition ID], related: [edition ID], those opened with content linked to another syllabus's }.
export function readPointTotals(db, { editions = [], stretch = [], points = [] }) {
  const sums = new Map();
  for (const [place, value] of rows(db, "SELECT place, value FROM library_count WHERE kind='points'")) {
    const [edition, which] = place.split("\n");
    sums.set(Number(edition), { ...sums.get(Number(edition)), [which]: value });
  }
  const counts = rows(db, `SELECT e.id, s.awarding_body, s.code, s.title, e.first_exam_year, e.last_exam_year FROM syllabus_edition e
      JOIN syllabus s ON s.id=e.syllabus_id WHERE e.id IN ${GIVEN} ORDER BY 2, 3, 5`, [list(sums.keys())])
    .map(edition => [...edition, ...["all", "confident", "weak"].map(which => sums.get(edition[0])[which] ?? 0)]);
  const known = new Set(counts.map(([id]) => id)), stretched = stretch.filter(id => known.has(id));
  const opened = [...new Set([...editions, ...stretched, ...points.length ? rows(db, `SELECT DISTINCT edition_id FROM syllabus_node WHERE id IN ${GIVEN}`, [list(points)]).flat() : []])].filter(id => known.has(id));
  const empty = { counts, opened, stretched, related: [], editions: [], points: [], tags: [], links: [] };
  if (!opened.length) return empty;
  const nodesOf = ids => rows(db, `SELECT id, edition_id, parent_id, kind, printed_label, title FROM syllabus_node WHERE edition_id IN ${GIVEN} ORDER BY edition_id, position, id`, [list(ids)]);
  const own = nodesOf(opened), mine = list(own.map(([id]) => id)), links = [], others = new Map();
  // What is tagged with a linked point counts for the point itself.
  for (const [from, to, edition] of rows(db, `SELECT c.source_node_id, c.target_node_id, n.edition_id FROM json_each(?1) w CROSS JOIN syllabus_crosswalk c ON c.target_node_id=w.value
        CROSS JOIN syllabus_node n ON n.id=c.source_node_id WHERE c.review_state IN ('proposed', 'approved')
      UNION SELECT c.target_node_id, c.source_node_id, n.edition_id FROM json_each(?1) w CROSS JOIN syllabus_crosswalk c ON c.source_node_id=w.value
        CROSS JOIN syllabus_node n ON n.id=c.target_node_id WHERE c.review_state IN ('proposed', 'approved')`, [mine])) {
    links.push([from, to]);
    others.set(from, edition);
  }
  const editionOf = new Map(own.map(([id, edition]) => [id, edition]));
  const held = new Set(opened), all = new Map(own.map(node => [node[0], node]));
  // What a linked point is about, what stands above it tells.
  for (let more = [...others.keys()].filter(id => !all.has(id)); more.length;) {
    for (const node of rows(db, `SELECT id, edition_id, parent_id, kind, printed_label, title FROM syllabus_node WHERE id IN ${GIVEN}`, [list(more)])) all.set(node[0], node);
    more = [...new Set(more.map(id => all.get(id)?.[2]).filter(id => id != null && !all.has(id)))];
  }
  const facets = facetsOf([...all.values()].map(([id, , parent, kind]) => ({ id, parent, kind }))), related = new Map();
  const syllabus = new Map(counts.map(([id, board, code]) => [id, `${board}\n${code}`]));
  for (const [from, to] of links) {
    const target = editionOf.get(to), source = others.get(from);
    if (facets.get(from) === "content" && facets.get(to) === "content" && syllabus.has(source) && syllabus.get(source) !== syllabus.get(target))
      related.set(target, (related.get(target) ?? new Set()).add(source));
  }
  const sources = [...new Set(stretched.flatMap(id => [...related.get(id) ?? []]))].filter(id => !held.has(id)), whole = nodesOf(sources);
  for (const node of whole) all.set(node[0], node);
  const tags = rows(db, `SELECT question_id, node_id, max(confidence), min(CASE WHEN review_state='proposed' THEN confidence END) FROM json_each(?) w
      CROSS JOIN part_syllabus_tag t ON t.node_id=w.value WHERE t.review_state IN ('proposed', 'approved') GROUP BY 1, 2`,
    [list([...own, ...whole].map(([id]) => id).concat([...others.keys()].filter(id => !held.has(others.get(id)) && !sources.includes(others.get(id)))))]);
  return { ...empty, related: [...related.keys()], editions: counts.filter(([id]) => held.has(id) || sources.includes(id)).map(edition => edition.slice(0, 6)),
    points: [...all.values()], tags, links };
}
