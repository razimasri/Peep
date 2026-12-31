// Count a question once per main topic and a paper once per row. Keep IDs
// only for the current batch and sets of distinct papers, not question text.
import { FLAGS, placeWhere } from "./browse-questions.js";
import { queryWindow } from "./question-window.js";
import { shownRevision } from "./shown-revision.js";
import { aboutOf, examTopics } from "./syllabus-tags.js";

export async function questionStatistics(db, { query, list }, progress = () => {}) {
  const types = new Map(), topics = new Map(), papers = new Set(), nodes = new Map();
  let total = 0, batch = [];
  function count(groups, name, paper, choice) {
    if (!groups.has(name)) groups.set(name, { name, count: 0, choices: 0, papers: new Set() });
    const row = groups.get(name);
    row.count++;
    if (choice) row.choices++;
    if (paper != null) row.papers.add(paper);
  }
  function flush() {
    if (!batch.length) return;
    const byId = new Map();
    for (const tag of examTopics(db, batch.map(([id]) => id), nodes)) {
      if (!tag.topic) continue;
      if (!byId.has(tag.question)) byId.set(tag.question, []);
      byId.get(tag.question).push({ ...tag, topic: tag.code + " · " + tag.topic });
    }
    for (const [id, paper, choice] of batch) {
      total++;
      if (paper != null) papers.add(paper);
      count(types, choice ? "Multiple choice" : "Written", paper, choice);
      const names = aboutOf({ paths: [] }, byId.get(id) ?? [], "topic");
      for (const name of names.length ? names : ["Untagged"]) count(topics, name, paper, choice);
    }
    batch = [];
    progress({ label: "Counting questions", value: total });
  }
  function add(row) {
    batch.push(row);
    if (batch.length >= 2000) flush();
  }
  if (list) {
    // The full explorer has already applied its filters and joined translations.
    for (const row of list) add(row);
  } else if (query.search.trim() || Object.keys(query.filters).length) {
    // Use the same matcher as the results, including difficulty and search scope.
    await queryWindow({ db, snapshot: "statistics" }, { query }, progress, () => false, false,
      rows => { for (const row of rows) add([row.id, row.paper, row.flags & FLAGS.choices]); });
  } else {
    // No filter needs the text, section or marks. Read just the displayed
    // revision's choice flag, using the same definition as the Type filter.
    const where = placeWhere(db, query.place ?? {}, "q.");
    db.execute({ sql: `SELECT q.id, q.paper_id, EXISTS (
      SELECT 1 FROM question_part p JOIN question_choice c ON c.part_id=p.id
      WHERE p.revision_id=${shownRevision("", "q", true)}) FROM question q WHERE ${where.sql}`,
      bind: where.params, rowMode: "array", callback: add });
  }
  flush();
  const ranked = groups => [...groups.values()].map(row => ({ ...row, papers: row.papers.size }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, undefined, { numeric: true }));
  return { total, papers: papers.size, types: ranked(types), topics: ranked(topics) };
}
