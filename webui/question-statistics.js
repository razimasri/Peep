// Statistics cover the same selection as Questions. Keep one batch of
// question facts; no question text or per-question readings leave the worker.
import { FLAGS, placeWhere } from "./browse-questions.js";
import { factsAnswer, queryWindow } from "./question-window.js";
import { shownRevision } from "./shown-revision.js";
import { currentFacts } from "./library-listing.js";
import { factQuestions } from "./question-facts.js";
import { canPageFilters, matcher, validFilters } from "./question-filters.js";
import { aboutOf, examTopics, factTopics } from "./syllabus-tags.js";
import { createHistory } from "./statistics-history.js";
import { markReader, allocateMarks } from "./statistics-marks.js";

export async function questionStatistics(db, { query, list, deep = false }, progress = () => {}) {
  const types = new Map(), topics = new Map(), papers = new Set(), nodes = new Map(), places = new Map();
  const history = createHistory(db), readMarks = markReader(db);
  const demand = deep ? (await import("./statistics-demand.js")).createDemand(db, history) : null;
  let total = 0, batch = [], marks = 0, unknown = 0, inferred = 0, tagged = 0, approved = 0;
  function count(groups, name, { paper, choice }) {
    if (!groups.has(name)) groups.set(name, { name, count: 0, choices: 0, marks: 0, papers: new Set() });
    const row = groups.get(name);
    row.count++;
    if (choice) row.choices++;
    if (paper != null) row.papers.add(paper);
    return row;
  }
  // stored: the batch comes from the facts, with its marks and tags.
  function flush(stored = false) {
    if (!batch.length) return;
    const byId = new Map();
    for (const tag of stored ? factTopics(db, batch, nodes, places) : examTopics(db, batch.map(row => row.id), nodes)) {
      if (!byId.has(tag.question)) byId.set(tag.question, []);
      byId.get(tag.question).push(tag.topic ? { ...tag, topic: tag.code + " · " + tag.topic } : tag);
    }
    if (!stored) readMarks(batch);
    for (const row of batch) {
      total++;
      if (row.paper != null) papers.add(row.paper);
      if (row.marks == null) unknown++;
      else marks += row.marks;
      if (row.inferred) inferred++;
      count(types, row.choice ? "Multiple choice" : "Written", row).marks += row.marks ?? 0;
      row.tags = byId.get(row.id) ?? [];
      row.names = aboutOf({ paths: [] }, row.tags, "topic");
      if (row.names.length) {
        tagged++;
        if (row.names.every(name => row.tags.some(tag => tag.topic === name && tag.state === "approved"))) approved++;
      }
      for (const name of row.names.length ? row.names : ["Untagged"]) count(topics, name, row);
      allocateMarks(row, (name, amount) => { topics.get(name).marks += amount; });
      history.add(row);
    }
    demand?.batch(batch);
    batch = [];
    progress({ label: "Counting questions", value: total });
  }
  function add([id, paper, choice, revision]) {
    batch.push({ id, paper, choice: Boolean(choice), revision });
    if (batch.length >= (deep ? 500 : 2000)) flush();
  }
  // Styles and difficulty read the questions' wording, which the facts do not hold.
  const term = query?.search.trim().toLocaleLowerCase();
  const stored = !list && !deep && canPageFilters(query.filters) && factsAnswer(db, term) ? currentFacts(db) : null;
  if (list) {
    // The full explorer has already applied its filters and joined translations.
    for (const row of list) add(row);
  } else if (stored) {
    const matches = matcher(validFilters(query.filters));
    const nested = ([path, marks, parts = []]) => ({ path, marks, parts: parts.map(nested) });
    for (const questions of factQuestions(db, stored, { place: query.place, term })) {
      batch = questions.filter(row => row.found && matches(row)).map(({ id, paper, choice, revision, counted, inferred, parts, tags }) =>
        ({ id, paper, choice, revision, marks: counted, inferred, parts: parts.map(nested), tags }));
      flush(true);
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  } else if (query.search.trim() || Object.keys(query.filters).length) {
    await queryWindow({ db, snapshot: "statistics" }, { query }, progress, () => false, false,
      rows => { for (const row of rows) add([row.id, row.paper, row.flags & FLAGS.choices, row.revision]); });
  } else {
    const where = placeWhere(db, query.place ?? {}, "q.");
    db.execute({ sql: `SELECT q.id, q.paper_id, EXISTS (
      SELECT 1 FROM question_part p JOIN question_choice c ON c.part_id=p.id
      WHERE p.revision_id=r.id), r.id FROM question q
      LEFT JOIN question_revision r ON r.id=${shownRevision("", "q", true)} WHERE ${where.sql}`,
      bind: where.params, rowMode: "array", callback: add });
  }
  flush();
  const ranked = groups => [...groups.values()].map(row => ({ ...row, papers: row.papers.size }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, undefined, { numeric: true }));
  return { total, papers: papers.size, types: ranked(types), topics: ranked(topics), marks, unknown, inferred,
    tagged, approved, history: history.finish(), demand: demand?.finish() };
}
