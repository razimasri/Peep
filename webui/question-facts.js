// What the filters and Statistics count by, kept as one short row for each
// question so that neither reads the library's tables question by question. It
// lies in listing_piece as kind 'facts', one piece for each 250 papers, derived
// and never authoritative; library-listing.js says whether it is current. No
// wording and no names: those a reader looks up, so renaming changes no piece.
//
// A piece, and each later addition to it, is packed JSON:
// { papers: [[paper, [[question, revision, document, run state, choices, marks,
//     how the marks are known, parts answered, section, difficulty levels, parts, task types]]]],
//   tags: [[question, [[point, part, relation, state, confidence]]]] }
// A later entry for a paper, or for a question's tags, takes the earlier one's place.
import { enrichQuestionPage, FLAGS, paperEntries, placeWhere, readQuestionIds } from "./browse-questions.js";
import { difficultyKeys, taskKeys } from "./question-filters.js";
import { rows } from "./question-rows.js";
import { searchIds } from "./question-search.js";
import { suggestionFacts } from "./scheme-questions.js";
import { markReader } from "./statistics-marks.js";
import { gunzipSync, gzipSync, strFromU8, strToU8 } from "./vendor/fflate-0.8.4/browser.js";

// Bump for any change to these rows or to the rules they are worked out by:
// marks, sections, parts and difficulty. Every piece is then made again.
export const FACTS_VERSION = "facts-v3";
const SLOT = 250, ADDITIONS = 25;
// Papers, and questions with changed tags, that one save brings up to date itself.
const MOST_PAPERS = 1000, MOST_TAGGED = 20000, MOST_RECORDED = 300;
// Marks as printed; shared from the paper's total, as the list and Statistics
// both do; or only the list does, by the paper's recorded format.
const PRINTED = 0, SHARED = 1, LISTED = 2;

const slotOf = (paper) => Math.floor(paper / SLOT);
const pack = (value) => gzipSync(strToU8(JSON.stringify(value)), { level: 6 });
const unpack = (bytes) => JSON.parse(strFromU8(gunzipSync(bytes)));
const list = (values) => JSON.stringify([...values]);

// The rows of these papers' questions, by the same readers as the question list.
function paperFacts(db, papers) {
  const found = new Map(papers.map((id) => [id, []])), marks = markReader(db);
  const ids = rows(db, "SELECT id FROM question WHERE paper_id IN (SELECT value FROM json_each(?)) ORDER BY id", [list(papers)]).map(([id]) => id);
  const part = ({ path, marks, parts }) => parts.length ? [path, marks, parts.map(part)] : [path, marks];
  for (let at = 0; at < ids.length; at += 100) {
    const page = { rows: readQuestionIds(db, ids.slice(at, at + 100)) };
    enrichQuestionPage(db, page, { scan: true });
    const evidence = suggestionFacts(db, { revisions: page.rows.map((row) => row.revision).filter(Number.isSafeInteger) });
    const levels = difficultyKeys(page.rows, evidence), tasks = taskKeys(page.rows, evidence);
    const counted = page.rows.map(({ id, paper, revision, flags }) => ({ id, paper, revision, choice: Boolean(flags & FLAGS.choices) }));
    marks(counted);
    for (const [i, row] of page.rows.entries()) {
      const same = counted[i].marks === row.marks || counted[i].marks == null && row.marks == null;
      found.get(row.paper).push([row.id, row.revision, row.document, row.runState, counted[i].choice ? 1 : 0, row.marks ?? null,
        !same ? LISTED : counted[i].inferred ? SHARED : PRINTED, row.partCount, row.section?.title ?? null, levels[i], counted[i].parts.map(part), tasks[i]]);
    }
  }
  return [...found];
}
// The live tags of these questions, in the order they were made; [] for one that has none.
function questionTags(db, questions) {
  const found = new Map([...questions].map((id) => [id, []]));
  if (rows(db, "SELECT 1 FROM pragma_table_info('part_syllabus_tag') WHERE name='question_id'").length)
    for (const [question, ...tag] of rows(db, `SELECT t.question_id, t.node_id, t.part_path, t.relation, t.review_state, t.confidence
        FROM json_each(?) w CROSS JOIN part_syllabus_tag t ON t.question_id=w.value
        WHERE t.review_state IN ('proposed', 'approved') ORDER BY t.question_id, t.id`, [list(questions)])) found.get(question).push(tag);
  return [...found];
}
function slotFacts(db, slot) {
  const papers = rows(db, "SELECT id FROM paper WHERE id>=? AND id<?", [slot * SLOT, (slot + 1) * SLOT]).map(([id]) => id);
  const facts = paperFacts(db, papers).filter(([, questions]) => questions.length);
  return { papers: facts, tags: questionTags(db, facts.flatMap(([, questions]) => questions.map(([id]) => id))).filter(([, tags]) => tags.length) };
}
function merged(pieces) {
  const papers = new Map(), tags = new Map();
  for (const piece of pieces) {
    for (const [id, questions] of piece.papers) papers.set(id, questions);
    for (const [id, each] of piece.tags) tags.set(id, each);
  }
  return { papers, tags };
}

// The next piece to make, read from the file as it is, for a save on that very
// file to store: { version, from, pieces: [[slot, packed]], next: null at the end }.
// Those that follow one another are joined (tools/hosted/search-repair.mjs).
// state: what the library's list says of its facts, if anything.
export const nextFacts = (state) => state?.version === FACTS_VERSION ? state.next : 0;
export function prepareFacts(db, state, { from = nextFacts(state) } = {}) {
  if (from === null) return null;
  const last = slotOf(rows(db, "SELECT max(id) FROM paper")[0][0] ?? 0);
  return { version: FACTS_VERSION, from, pieces: [[from, pack(slotFacts(db, from))]], next: from < last ? from + 1 : null };
}

// Which tables' changes alter a question's facts, and how each leads to its paper.
const ofQuestion = (id) => `SELECT paper_id FROM question WHERE id=${id} AND paper_id IS NOT NULL`;
const ofRevision = (id) => `SELECT q.paper_id FROM question_revision r JOIN question q ON q.id=r.question_id WHERE r.id=${id} AND q.paper_id IS NOT NULL`;
const WATCHED = [
  ["question", (side) => `SELECT ${side}.paper_id WHERE ${side}.paper_id IS NOT NULL`, ["paper_id", "active_revision_id"]],
  ["question_revision", (side) => ofQuestion(`${side}.question_id`), ["question_id", "review_state", "extraction_run_id"]],
  ["question_part", (side) => ofRevision(`${side}.revision_id`), ["maximum_marks", "part_path", "parent_id"]],
  ["part_resource", (side) => `SELECT q.paper_id FROM question_part p JOIN question_revision r ON r.id=p.revision_id JOIN question q ON q.id=r.question_id
    WHERE p.id=${side}.part_id AND q.paper_id IS NOT NULL`, ["part_id", "resource_id"]],
  ["paper_resource", (side) => `SELECT ${side}.paper_id WHERE ${side}.paper_id IS NOT NULL`, ["paper_id", "kind", "title"]],
  ["paper_entry", (side) => `SELECT ${side}.paper_id`, ["paper_id", "tier"]],
  ["paper", (side) => `SELECT ${side}.id`, ["id", "maximum_marks"]],
  ["question_performance", (side) => ofQuestion(`${side}.question_id`), null],
];
const columnsOf = (db, table) => rows(db, "SELECT name FROM pragma_table_info(?)", [table]).map(([name]) => name);
// The temporary triggers that note what a save changes, as far as the library has the tables.
function watchers(db) {
  const found = [];
  const watch = (table, into, select, columns) => {
    const held = columnsOf(db, table);
    if (!held.length) return;
    const add = (side) => `INSERT OR IGNORE INTO ${into} ${select(side)};`, changed = (columns ?? held).filter((name) => held.includes(name));
    for (const [action, sides] of [["INSERT", ["NEW"]], ["DELETE", ["OLD"]], ["UPDATE", ["OLD", "NEW"]]])
      found.push(`CREATE TEMP TRIGGER IF NOT EXISTS peep_facts_${table}_${action} AFTER ${action} ON main.${table}
        ${action === "UPDATE" ? "WHEN " + changed.map((name) => `OLD.${name} IS NOT NEW.${name}`).join(" OR ") : ""}
        BEGIN ${sides.map(add).join(" ")} END`);
  };
  for (const [table, select, columns] of WATCHED) watch(table, "facts_paper", select, columns);
  if (columnsOf(db, "part_syllabus_tag").includes("question_id"))
    watch("part_syllabus_tag", "facts_tagged", (side) => `SELECT ${side}.question_id`, ["question_id", "node_id", "part_path", "relation", "review_state", "confidence"]);
  return found;
}

// Call before a save's first write. state: what the list says of its facts.
// prepared: prepareFacts on this same file. Returns, for the save's end,
// (papers it recorded) → the new state, undefined when the facts must be made
// again from the start: a later prepareFacts then does so.
export function trackFacts(db, state, prepared) {
  const held = state?.version === FACTS_VERSION ? state : undefined;
  const offered = prepared?.version === FACTS_VERSION && prepared.from === (held ? held.next : 0) ? prepared : undefined;
  if (!held && !offered) return () => undefined;
  db.run(`CREATE TEMP TABLE IF NOT EXISTS facts_paper(id INTEGER PRIMARY KEY); CREATE TEMP TABLE IF NOT EXISTS facts_tagged(id INTEGER PRIMARY KEY);
    DELETE FROM temp.facts_paper; DELETE FROM temp.facts_tagged;`);
  for (const trigger of watchers(db)) db.run(trigger);
  return (recorded) => {
    if (!columnsOf(db, "listing_piece").length) return undefined;
    // A table made again, or added, during the save was not followed.
    if (rows(db, "SELECT count(*) FROM sqlite_temp_schema WHERE type='trigger' AND name GLOB 'peep_facts_*'")[0][0] !== watchers(db).length) return undefined;
    const noted = (name) => rows(db, `SELECT id FROM temp.${name} ORDER BY id`).map(([id]) => id);
    const papers = new Set(noted("facts_paper")), tagged = noted("facts_tagged");
    if (recorded.length <= MOST_RECORDED) for (const id of recorded) papers.add(id);
    if (papers.size > MOST_PAPERS || tagged.length > MOST_TAGGED) return undefined;
    const store = (slot, whole, value) => db.insert("INSERT INTO listing_piece (kind, slot, whole, value) VALUES ('facts', ?, ?, ?)", [slot, whole, value]);
    if (offered && !held) db.run("DELETE FROM listing_piece WHERE kind='facts'");
    for (const [slot, value] of offered?.pieces ?? []) store(slot, 1, value);
    const next = offered ? offered.next : held.next, made = (slot) => next === null || slot < next;
    const changed = new Map(), at = (slot) => changed.get(slot) ?? changed.set(slot, { papers: [], questions: [] }).get(slot);
    for (const id of papers) if (made(slotOf(id))) at(slotOf(id)).papers.push(id);
    for (const [id, paper] of tagged.length ? rows(db, "SELECT id, paper_id FROM question WHERE paper_id IS NOT NULL AND id IN (SELECT value FROM json_each(?))", [list(tagged)]) : [])
      if (made(slotOf(paper))) at(slotOf(paper)).questions.push(id);
    let fullest;
    for (const [slot, { papers, questions }] of changed) {
      const later = rows(db, "SELECT count(*), max(whole) FROM listing_piece WHERE kind='facts' AND slot=?", [slot])[0];
      // Papers past the last piece begin one of their own.
      if (!later[1]) { store(slot, 1, pack(slotFacts(db, slot))); continue; }
      store(slot, 0, pack({ papers: paperFacts(db, papers), tags: questionTags(db, questions) }));
      if (later[0] > ADDITIONS && !(fullest?.count >= later[0])) fullest = { slot, count: later[0] };
    }
    if (fullest) fold(db, fullest.slot, store);
    // build: made from the start again, rows can take the numbers of earlier ones.
    return { version: FACTS_VERSION, build: held?.build ?? crypto.randomUUID(), next };
  };
}
// One piece with its additions worked in, for a fixed cost however large the library.
function fold(db, slot, store) {
  const held = rows(db, "SELECT id, value FROM listing_piece WHERE kind='facts' AND slot=? ORDER BY id", [slot]);
  const { papers, tags } = merged(held.map(([, value]) => unpack(value)));
  const questions = new Set([...papers.values()].flat().map(([id]) => id));
  store(slot, 1, pack({ papers: [...papers].filter(([, each]) => each.length), tags: [...tags].filter(([id, each]) => each.length && questions.has(id)) }));
  db.run("DELETE FROM listing_piece WHERE id IN (SELECT value FROM json_each(?))", [list(held.map(([id]) => id))]);
}

// The packed rows read last, so that after a save only its additions are read.
// Kept only while the list's own record leads from that state to this one.
let kept = { build: undefined, mark: undefined, values: new Map() };
function storedValues(db, { build, mark, holds }, slots) {
  const held = build === kept.build && holds(kept.mark) ? kept.values : new Map();
  const found = new Map(), missing = [], all = new Set();
  for (const [slot, id] of rows(db, "SELECT slot, id FROM listing_piece WHERE kind='facts' ORDER BY slot, id")) {
    all.add(id);
    if (slots && !slots.has(slot)) continue;
    (found.get(slot) ?? found.set(slot, []).get(slot)).push(id);
    if (!held.has(id)) missing.push(id);
  }
  for (let at = 0; at < missing.length; at += 50)
    for (const [id, value] of rows(db, "SELECT id, value FROM listing_piece WHERE id IN (SELECT value FROM json_each(?))", [list(missing.slice(at, at + 50))])) held.set(id, value);
  for (const id of held.keys()) if (!all.has(id)) held.delete(id);
  kept = { build, mark, values: held };
  return [...found].map(([, ids]) => ids.map((id) => held.get(id)));
}

// The questions of a place, a piece at a time, as the filters and Statistics
// take them. facts: from library-listing.js currentFacts. term: a search of
// three letters or more; a question not found by it has found: false.
export function* factQuestions(db, facts, { place, term } = {}) {
  const found = term ? new Set(searchIds(db, term)) : null;
  const { except, questions: only, ...branch } = place ?? {}, left = new Set(except), chosen = only && new Set(only);
  let papers = null;
  if (Object.keys(branch).length) {
    const { sql, params } = placeWhere(db, branch);
    papers = new Set(rows(db, `SELECT DISTINCT paper_id FROM paper_entry WHERE ${sql}`, params).map(([id]) => id));
  }
  const identities = paperEntries(db), sections = new Map();
  const section = (title) => sections.get(title) ?? sections.set(title, { title }).get(title);
  for (const values of storedValues(db, facts, papers && new Set([...papers].map(slotOf)))) {
    const piece = merged(values.map(unpack)), questions = [];
    for (const [paper, held] of piece.papers) {
      if (papers && !papers.has(paper)) continue;
      const entries = identities.get(paper) ?? [];
      for (const [id, revision, document, runState, choice, marks, known, partCount, title, difficulty, parts, task] of held) {
        if (left.has(id) || chosen && !chosen.has(id)) continue;
        questions.push({ id, paper, revision, document, runState, choice: Boolean(choice), flags: choice ? FLAGS.choices : 0, marks, partCount,
          section: title == null ? null : section(title), entries, facts: { difficulty, task }, found: !found || found.has(id),
          // As Statistics counts marks.
          counted: known === LISTED ? null : marks, inferred: known === SHARED, parts, tags: piece.tags.get(id) ?? [] });
      }
    }
    yield questions;
  }
}
