import { SHOWN_REVISION } from "./shown-revision.js";
// Syllabus tags from a file (schema/ai-document, Tags): which points of a saved
// syllabus a question part is about. A file names papers, questions and points
// as any library knows them; this module places each tag in the library it is
// given and saves those it can as proposals. Pure: no DOM; the database arrives
// from the library worker (importSyllabusTags) or a Node tool.

import { facetsOf } from "./syllabus-points.js";

export const TAG_CONTRACT = "peep.syllabus-tags";
export const RELATIONS = ["primary", "supporting", "alternative", "combination"];
// A file's producer, as the origin of its tags.
const ORIGINS = { ai: "ai", rule: "rule", human: "manual" };
export const PURPOSE = "syllabus-tagging";

const rows = (db, sql, params) => db.exec(sql, params)[0]?.values ?? [];
const one = (db, sql, params) => rows(db, sql, params)[0];
const hasTable = (db, name) => rows(db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?", [name]).length > 0;
const text = (value) => typeof value === "string" || typeof value === "number" ? String(value) : "";

// The file as an object; throws what makes all of it unusable.
export function readTagFile(source) {
  let file;
  try { file = JSON.parse(source); } catch { throw new Error("This tags file is not valid JSON."); }
  const { contract, version, producer, tags, outside } = file ?? {};
  if (contract !== TAG_CONTRACT || version !== 1) throw new Error(`This is not a tags file Peep can read (contract "${TAG_CONTRACT}", version 1).`);
  if (!ORIGINS[producer?.kind] || !text(producer.ref)) throw new Error("The tags file does not say what made it: producer.kind (ai, rule or human) and producer.ref.");
  if (producer.kind === "ai" && !(text(producer.model) && /^[0-9a-f]{64}$/.test(producer.prompt_sha256 ?? "")))
    throw new Error("Tags made by a model need producer.model and producer.prompt_sha256.");
  if (!Array.isArray(tags) || !tags.length) throw new Error("The tags file holds no tags.");
  if (outside !== undefined && !(Array.isArray(outside) && outside.every((mark) => mark?.paper && text(mark.question) && typeof (mark.part_path ?? "") === "string" &&
    mark.syllabus?.board && text(mark.syllabus.code) && Number.isInteger(mark.syllabus.first_exam_year) && typeof mark.topic === "string" && mark.topic.trim())))
    throw new Error("In a tags file, each entry of outside needs a paper, a question, a syllabus and a topic.");
  return file;
}

// The saved editions a file's tags name, as { board, code, first }.
export function tagEditions(file) {
  const found = new Map();
  for (const { syllabus } of file.tags)
    if (syllabus) found.set(JSON.stringify([syllabus.board, syllabus.code, syllabus.first_exam_year]),
      { board: syllabus.board, code: text(syllabus.code), first: Number(syllabus.first_exam_year) });
  return [...found.values()];
}

export { SHOWN_REVISION } from "./shown-revision.js";

// The words of one part as [text, ...], in reading order: its own, then each
// answer option's. Spacing is not part of them.
export function partWords(db, part) {
  return [...rows(db, "SELECT plain_text FROM content_block WHERE part_id=? AND choice_id IS NULL ORDER BY position", [part]),
    ...rows(db, `SELECT b.plain_text FROM question_choice c JOIN content_block b ON b.choice_id=c.id WHERE c.part_id=? ORDER BY c.position, b.position`, [part])]
    .map(([words]) => (words ?? "").replace(/\s+/g, " ").trim()).filter(Boolean);
}
// What a tag on a part was judged on: the words of the part and of every part
// below it, so '' is the whole question.
function judgedWords(db, part) {
  return JSON.stringify(rows(db, `WITH RECURSIVE below(id) AS (SELECT ? UNION ALL SELECT p.id FROM question_part p JOIN below b ON p.parent_id=b.id)
    SELECT p.id, p.part_path FROM below JOIN question_part p ON p.id=below.id ORDER BY p.part_path`, [part])
    .map(([id, path]) => [path, ...partWords(db, id)]));
}

// The question a file's entry names, as { question } or { reason } for none.
// once: (key, look) keeps what was looked up.
const questionFinder = (db, once) => (item) => {
  const { paper } = item ?? {};
  if (Number.isInteger(item?.question_id)) {
    const question = one(db, "SELECT id FROM question WHERE id=?", [item.question_id])?.[0];
    return question ? { question } : { reason: "The library has no question with this number." };
  }
  if (!paper || !text(item.question)) return { reason: "The tag names no paper and question." };
  const entry = [paper.board, text(paper.code), Number(paper.year), text(paper.series), text(paper.paper), text(paper.variant), text(paper.language)];
  const papers = once("paper " + JSON.stringify(entry), () => rows(db, `SELECT DISTINCT pe.paper_id FROM paper_entry pe
    JOIN syllabus_edition e ON e.id=pe.edition_id JOIN syllabus s ON s.id=e.syllabus_id WHERE s.awarding_body=? AND s.code=?
      AND pe.exam_year=? AND pe.series_code=? AND pe.component_code=? AND pe.variant_code=? AND pe.language=?`, entry));
  if (papers.length !== 1) return { reason: papers.length ? "More than one paper in the library answers to this." : "The paper is not in the library." };
  const found = once(`question ${papers[0][0]} ${item.question}`, () => {
    const keyed = rows(db, "SELECT id FROM question WHERE paper_id=? AND source_key=?", [papers[0][0], text(item.question)]);
    return keyed.length ? keyed : rows(db, "SELECT id FROM question WHERE paper_id=? AND printed_label=?", [papers[0][0], text(item.question)]);
  });
  if (found.length !== 1) return { reason: found.length ? "More than one question of the paper has this label; name it by its source key." : "The paper has no such question in the library." };
  return { question: found[0][0] };
};

// Place every tag of a file in this library. placed: { question, path, node,
// relation, confidence, rationale, words } of those that can be saved; unplaced:
// { tag (its number in the file, from 1), name, reason } of the others.
export function placeTags(db, file) {
  const placed = [], unplaced = [], cache = new Map();
  const once = (key, look) => { if (!cache.has(key)) cache.set(key, look()); return cache.get(key); };
  const find = questionFinder(db, once), editions = hasTable(db, "syllabus_edition_span");
  file.tags.forEach((tag, index) => {
    const { paper, syllabus } = tag ?? {}, path = tag?.part_path ?? "", confidence = tag?.confidence ?? null;
    const name = [paper ? [paper.code, paper.year, paper.series, paper.paper, paper.variant].map(text).filter(Boolean).join(" ") : tag?.question_id != null ? "question " + tag.question_id : "",
      text(tag?.question) && "question " + tag.question, path && "part " + path, text(tag?.address) && "point " + tag.address].filter(Boolean).join(", ");
    const refuse = (reason) => { unplaced.push({ tag: index + 1, name, reason }); };
    if (!RELATIONS.includes(tag?.relation)) return refuse(`The relation must be one of ${RELATIONS.join(", ")}.`);
    if (typeof path !== "string") return refuse("The part path must be text.");
    if (confidence !== null && !(typeof confidence === "number" && confidence >= 0 && confidence <= 1)) return refuse("The confidence must be a number from 0 to 1.");
    if (tag.rationale != null && typeof tag.rationale !== "string") return refuse("The rationale must be text.");

    const { question, reason } = find(tag);
    if (reason) return refuse(reason);
    const part = once(`part ${question} ${path}`, () => one(db, `SELECT p.id FROM question q JOIN question_part p ON p.revision_id=${SHOWN_REVISION} AND p.part_path=?
      WHERE q.id=?`, [path, question])?.[0]);
    if (!part) return refuse("The question as it is shown has no such part.");

    if (!syllabus || !text(tag.address)) return refuse("The tag names no syllabus and address.");
    const identity = [syllabus.board, text(syllabus.code), Number(syllabus.first_exam_year)];
    const edition = editions && once("edition " + JSON.stringify(identity), () => one(db, `SELECT sp.edition_id FROM syllabus_edition_span sp
      JOIN syllabus_edition e ON e.id=sp.edition_id JOIN syllabus s ON s.id=e.syllabus_id
      WHERE s.awarding_body=? AND s.code=? AND sp.first_exam_year=?`, identity)?.[0]);
    if (!edition) return refuse("This edition of the syllabus is not saved in the library.");
    const point = once(`point ${edition} ${tag.address}`, () => one(db, `SELECT n.id, coalesce(d.batch_id < sp.batch_id, 0) FROM syllabus_node n
      JOIN syllabus_edition_span sp ON sp.edition_id=n.edition_id LEFT JOIN syllabus_node_detail d ON d.node_id=n.id
      WHERE n.edition_id=? AND n.node_key=?`, [edition, text(tag.address)]));
    if (!point) return refuse("The edition has no point with this address.");
    if (point[1]) return refuse("The syllabus has withdrawn this point.");
    placed.push({ question, path, node: point[0], relation: tag.relation, confidence, rationale: tag.rationale ?? null,
      words: once("words " + part, () => judgedWords(db, part)) });
  });
  return { placed, unplaced };
}

// Save what placeTags placed, each as a proposal of the file's one derivation
// run. A tag already live for its question part and point is left alone, so a
// file saved twice changes nothing (already). fingerprints: words -> SHA-256.
export function saveTags(db, { file, sha256, placed, unplaced, fingerprints, createdAt }) {
  const { producer } = file, digest = `json_extract(configuration_json, '$.file_sha256')`;
  let run = one(db, `SELECT id, json_extract(configuration_json, '$.unplaced') FROM derivation_run WHERE purpose=? AND ${digest}=?`, [PURPOSE, sha256]);
  const fresh = placed.filter(({ question, path, node }, index) =>
    placed.findIndex((other) => other.question === question && other.path === path && other.node === node) === index &&
    !one(db, "SELECT 1 FROM part_syllabus_tag WHERE question_id=? AND part_path=? AND node_id=? AND review_state<>'superseded'", [question, path, node]));
  const summary = { added: fresh.length, present: placed.length - fresh.length, unplaced, already: !placed.length || (Boolean(run) && !fresh.length && run[1] === unplaced.length) };
  if (summary.already) return summary;
  const configuration = JSON.stringify({ contract: TAG_CONTRACT, version: file.version, file_sha256: sha256, tags: file.tags.length, unplaced: unplaced.length,
    ...(file.outside?.length ? { outside: file.outside.map(({ paper, question, part_path, syllabus, topic, partly }) =>
      ({ paper, question: text(question), part_path: part_path ?? "", syllabus, topic: topic.trim(), partly: partly === true })) } : {}) });
  if (run) db.run("UPDATE derivation_run SET configuration_json=? WHERE id=?", [configuration, run[0]]);
  else {
    db.run(`INSERT INTO derivation_run (purpose, producer_kind, producer_ref, model_ref, prompt_sha256, configuration_json, created_at) VALUES (?,?,?,?,?,?,?)`,
      [PURPOSE, producer.kind, text(producer.ref), producer.model ?? null, producer.prompt_sha256 ?? null, configuration, createdAt]);
    run = one(db, "SELECT last_insert_rowid()");
  }
  for (const { question, path, node, relation, confidence, rationale, words } of fresh)
    db.run(`INSERT INTO part_syllabus_tag (question_id, part_path, node_id, relation, origin, derivation_run_id, review_state, rationale, confidence, read_sha256)
      VALUES (?,?,?,?,?,?,'proposed',?,?,?)`, [question, path, node, relation, ORIGINS[producer.kind], run[0], rationale, confidence, fingerprints.get(words)]);
  return summary;
}

// The parts on content a syllabus does not have, from the outside lists of saved
// tag files: [{ question, part, board, code, first, topic, partly }]. first: the
// first exam year of the edition it is not in; partly: the part also tests
// something that edition has. They stay in the file's derivation run under the
// names the file gives, which hold in any library. syllabuses: [[board, code]],
// or question: its id. Of several files on one part the last saved counts, and
// none does where a person has accepted a tag for content of that syllabus on
// a part marked as wholly outside it.
export function outsideMarks(db, { syllabuses = null, question = null }) {
  if (!hasTable(db, "derivation_run") || !one(db, "SELECT 1 FROM pragma_table_info('part_syllabus_tag') WHERE name='question_id'")) return [];
  const papers = question == null ? null : JSON.stringify(rows(db, `SELECT s.awarding_body, s.code, pe.exam_year, pe.series_code, pe.component_code, pe.variant_code
    FROM question q JOIN paper_entry pe ON pe.paper_id=q.paper_id JOIN syllabus_edition e ON e.id=pe.edition_id JOIN syllabus s ON s.id=e.syllabus_id WHERE q.id=?`, [question]));
  const field = (path) => `json_extract(m.value, '$.${path}')`;
  const named = rows(db, `SELECT m.value FROM derivation_run d JOIN json_each(d.configuration_json, '$.outside') m WHERE d.purpose=?
    AND EXISTS (SELECT 1 FROM json_each(?) w WHERE ${papers
      ? ["board", "code", "year", "series", "paper", "variant"].map((name, at) => `CAST(json_extract(w.value, '$[${at}]') AS TEXT)=CAST(${field("paper." + name)} AS TEXT)`).join(" AND ")
      : `json_extract(w.value, '$[0]')=${field("syllabus.board")} AND json_extract(w.value, '$[1]')=CAST(${field("syllabus.code")} AS TEXT)`})
    ORDER BY d.id DESC`, [PURPOSE, papers ?? JSON.stringify(syllabuses)]).map(([mark]) => JSON.parse(mark));
  const cache = new Map(), once = (key, look) => { if (!cache.has(key)) cache.set(key, look()); return cache.get(key); };
  const find = questionFinder(db, once), marks = new Map();
  for (const mark of named) {
    const { question: id } = find(mark);
    if (id == null || (question != null && id !== question)) continue;
    const { board, code, first_exam_year: first } = mark.syllabus, key = JSON.stringify([id, mark.part_path, board, text(code)]);
    if (!marks.has(key)) marks.set(key, { question: id, part: mark.part_path, board, code: text(code), first, topic: mark.topic, partly: mark.partly });
  }
  if (!marks.size) return [];
  const accepted = new Map(), content = new Map();
  for (const [id, part, node, board, code] of rows(db, `SELECT t.question_id, t.part_path, t.node_id, s.awarding_body, s.code FROM part_syllabus_tag t
      JOIN syllabus_node n ON n.id=t.node_id JOIN syllabus_edition e ON e.id=n.edition_id JOIN syllabus s ON s.id=e.syllabus_id
      WHERE t.review_state='approved' AND t.question_id IN (SELECT value FROM json_each(?))`, [JSON.stringify([...new Set([...marks.values()].map((mark) => mark.question))])])) {
    const key = JSON.stringify([id, part, board, code]);
    accepted.set(key, [...(accepted.get(key) ?? []), node]);
  }
  const isContent = (node) => {
    if (!content.has(node)) content.set(node, facetsOf(rows(db, `WITH RECURSIVE up(id, parent_id, kind) AS (SELECT id, parent_id, kind FROM syllabus_node WHERE id=?
      UNION ALL SELECT n.id, n.parent_id, n.kind FROM syllabus_node n JOIN up ON n.id=up.parent_id) SELECT id, parent_id, kind FROM up`, [node])
      .map(([id, parent, kind]) => ({ id, parent, kind }))).get(node) === "content");
    return content.get(node);
  };
  return [...marks].filter(([key, { partly }]) => partly || !accepted.get(key)?.some(isContent)).map(([, mark]) => mark);
}

// Which of these tag and link files (syllabus-links.js), by the digest of their text, are saved with every tag placed.
export function savedTagFiles(db, digests) {
  if (!hasTable(db, "derivation_run")) return [];
  return rows(db, `SELECT json_extract(configuration_json, '$.file_sha256') FROM derivation_run WHERE purpose IN (?, 'syllabus-linking')
    AND json_extract(configuration_json, '$.unplaced')=0 AND json_extract(configuration_json, '$.file_sha256') IN (SELECT value FROM json_each(?))`,
  [PURPOSE, JSON.stringify(digests)]).map(([sha256]) => sha256);
}

// What each tagged question is tagged with, in words, for the list's search:
// [[question id, words]], lower case. A point gives its address and words and
// the address and title of each point above it, so a question is found by its
// topic, its statement or its objective though its own text names none of them.
// Rejected and superseded tags are left out.
export function tagWords(db, questionIds) {
  if (!one(db, "SELECT 1 FROM pragma_table_info('part_syllabus_tag') WHERE name='question_id'")) return [];
  const tags = rows(db, `SELECT DISTINCT question_id, node_id FROM part_syllabus_tag
    WHERE review_state IN ('proposed', 'approved')
    ${questionIds ? "AND review_state <> 'superseded' AND question_id IN (SELECT value FROM json_each(?))" : ""}
    ORDER BY question_id, node_id`, questionIds ? [JSON.stringify(questionIds)] : []);
  if (!tags.length) return [];
  // Fetch only tagged nodes and their ancestors for a bounded question batch.
  const points = new Map(rows(db, `SELECT id, parent_id, node_key, coalesce(title, ''), coalesce(outcome_text, '') FROM syllabus_node
    WHERE ${questionIds ? `id IN (WITH RECURSIVE path(id) AS (
      SELECT value FROM json_each(?) UNION SELECT n.parent_id FROM syllabus_node n JOIN path ON n.id=path.id
    ) SELECT id FROM path)` : "edition_id IN (SELECT DISTINCT n.edition_id FROM part_syllabus_tag t JOIN syllabus_node n ON n.id=t.node_id)"}`,
    questionIds ? [JSON.stringify([...new Set(tags.map(([, point]) => point))])] : [])
    .map(([id, parent, key, title, text]) => [id, { parent, key, title, text }]));
  const words = new Map(), wordsOf = (id) => {
    if (words.has(id)) return words.get(id);
    const { parent, key, title, text } = points.get(id), above = [];
    for (let up = points.get(parent); up; up = points.get(up.parent)) above.push(`${up.key} ${up.title}`);
    const own = ` ${key} ${text.startsWith(title) ? text : `${title} ${text}`} ${above.join(" ")}`.replace(/\s+/g, " ").toLocaleLowerCase();
    words.set(id, own);
    return own;
  };
  const found = new Map();
  for (const [question, point] of tags)
    if (points.has(point)) found.set(question, (found.get(question) ?? "") + wordsOf(point));
  return [...found];
}

// The name each saved syllabus gives its papers, for the years it is examined:
// [[board, syllabus code, first exam year, last or null, paper code, name]].
export function paperNames(db) {
  if (!one(db, "SELECT 1 FROM sqlite_schema WHERE name='syllabus_component'") || !one(db, "SELECT 1 FROM sqlite_schema WHERE name='syllabus_edition_span'")) return [];
  return rows(db, `SELECT s.awarding_body, s.code, sp.first_exam_year, sp.last_exam_year, c.component_code, c.title
    FROM syllabus_component c JOIN syllabus_edition_span sp ON sp.edition_id=c.edition_id
    JOIN syllabus_edition e ON e.id=c.edition_id JOIN syllabus s ON s.id=e.syllabus_id
    WHERE c.parent_component_id IS NULL AND coalesce(c.title, '')<>'' ORDER BY 1, 2, 3, 5`);
}

// The live tags of every question, or of these, as tagTree gives them.
export const liveTags = (db, questionIds) => rows(db, `SELECT question_id, node_id, max(confidence), min(CASE WHEN review_state='proposed' THEN confidence END) FROM part_syllabus_tag t
  WHERE review_state IN ('proposed', 'approved') ${questionIds ? "AND t.question_id IN (SELECT value FROM json_each(?))" : ""} GROUP BY 1, 2`,
  questionIds ? [JSON.stringify(questionIds)] : []);

// For the Explorer's By syllabus view: every edition with tagged questions or
// linked to one that has (syllabus-links.js), its points in printed order, the
// live tags and the live links that carry a question from one point to another.
// A link [from, to] says a question about the first can be used for the
// second. Every live link carries both ways, whatever its relation: a teacher
// wants each question that can serve a point, and how closely the two points
// agree stays on the link for later analysis.
// { editions: [[id, board, code, title, first exam year, last]],
//   points: [[id, edition, parent, kind, printed label, title]],
//   tags: [[question id, point id, confidence or null, the lowest confidence still proposed or null]], links: [[from point id, to point id]] }
export function tagTree(db, questionIds) {
  if (!one(db, "SELECT 1 FROM pragma_table_info('part_syllabus_tag') WHERE name='question_id'")) return { editions: [], points: [], tags: [], links: [] };
  const scope = questionIds ? "AND t.question_id IN (SELECT value FROM json_each(?))" : "";
  const args = questionIds ? [JSON.stringify(questionIds)] : [];
  const direct = `SELECT DISTINCT n.edition_id FROM part_syllabus_tag t JOIN syllabus_node n ON n.id=t.node_id
    ${questionIds ? "WHERE t.review_state IN ('proposed', 'approved') " + scope : ""}`;
  const live = hasTable(db, "syllabus_crosswalk") ? rows(db, `SELECT c.source_node_id, c.target_node_id, c.relation, a.edition_id, b.edition_id
    FROM syllabus_crosswalk c JOIN syllabus_node a ON a.id=c.source_node_id JOIN syllabus_node b ON b.id=c.target_node_id
    WHERE c.review_state IN ('proposed', 'approved')`) : [];
  const has = new Set(rows(db, direct, args).map(([id]) => id)), reached = new Set(), links = [];
  for (const [from, to, , fromEdition, toEdition] of live) {
    if (has.has(fromEdition)) { links.push([from, to]); reached.add(toEdition); }
    if (has.has(toEdition)) { links.push([to, from]); reached.add(fromEdition); }
  }
  const tagged = `SELECT value FROM json_each('${JSON.stringify([...new Set([...has, ...reached])])}')`;
  return {
    links,
    editions: rows(db, `SELECT e.id, s.awarding_body, s.code, s.title, e.first_exam_year, e.last_exam_year FROM syllabus_edition e
      JOIN syllabus s ON s.id=e.syllabus_id WHERE e.id IN (${tagged}) ORDER BY 2, 3, 5`),
    points: rows(db, `SELECT id, edition_id, parent_id, kind, printed_label, title FROM syllabus_node
      WHERE edition_id IN (${tagged}) ORDER BY edition_id, position, id`),
    tags: liveTags(db, questionIds),
  };
}

// The live tags of one question, for the person who reviews them, in part order:
// [{ id, part, state, relation, origin, confidence, rationale, kind, label, text,
//    above: titles from the top down, syllabus }]. Superseded tags are left out.
export function questionTags(db, question) {
  if (!one(db, "SELECT 1 FROM pragma_table_info('part_syllabus_tag') WHERE name='question_id'")) return [];
  const point = (id) => one(db, "SELECT parent_id, printed_label, title, kind FROM syllabus_node WHERE id=?", [id]);
  const named = (printed, title) => !printed || title.startsWith(printed) ? title : `${printed} ${title}`;
  return rows(db, `SELECT t.id, t.part_path, t.review_state, t.relation, t.origin, t.confidence, t.rationale, n.kind, n.printed_label, n.title,
      n.outcome_text, n.parent_id, s.awarding_body, s.code, e.first_exam_year, e.last_exam_year
    FROM part_syllabus_tag t JOIN syllabus_node n ON n.id=t.node_id JOIN syllabus_edition e ON e.id=n.edition_id JOIN syllabus s ON s.id=e.syllabus_id
    WHERE t.question_id=? AND t.review_state<>'superseded' ORDER BY t.part_path, n.position, t.id`, [question])
    .map(([id, part, state, relation, origin, confidence, rationale, kind, printed, title, text, parent, board, code, first, last]) => {
      const above = [];
      for (let up = parent && point(parent); up; up = up[0] && point(up[0])) above.unshift(named(up[1], up[2]));
      return { id, part, state, relation, origin, confidence, rationale, kind, label: named(printed, title), text: text && text !== title ? text : null, above,
        syllabus: `${board} ${code} · ${last && last !== first ? `${first}–${last}` : first}` };
    });
}

// What questions are about, for the balance of an exam: for each tag not rejected
// { question, part, code, relation, confidence } with either { subject, topic },
// the discipline (Biology) and the topic right below it, or { objective }.
export function examTopics(db, questions, known = new Map()) {
  if (!one(db, "SELECT 1 FROM pragma_table_info('part_syllabus_tag') WHERE name='question_id'")) return [];
  return topicsOf(db, rows(db, `SELECT t.question_id, t.part_path, t.relation, t.confidence, t.node_id, s.code, e.id, t.review_state FROM json_each(?) w
      CROSS JOIN part_syllabus_tag t ON t.question_id=w.value CROSS JOIN syllabus_node n ON n.id=t.node_id
      CROSS JOIN syllabus_edition e ON e.id=n.edition_id CROSS JOIN syllabus s ON s.id=e.syllabus_id
      WHERE t.review_state<>'superseded' AND t.review_state<>'rejected'`, [JSON.stringify(questions)]), known);
}
function topicsOf(db, tags, known) {
  const point = (id) => {
    if (!known.has(id)) known.set(id, one(db, "SELECT parent_id, kind, node_key, title FROM syllabus_node WHERE id=?", [id]));
    return known.get(id);
  };
  const name = ([, , key, title]) => title.startsWith(key) ? title : `${key} ${title}`;
  return tags.flatMap(([question, part, relation, confidence, node, code, edition, state]) => {
    const line = [];
    for (let up = point(node); up; up = up[0] && point(up[0])) line.unshift(up);
    const tag = { question, part, code, relation, confidence, edition, state, point: name(line.at(-1)) }, [top, next] = line;
    if (top[1] === "assessment_objective") return [{ ...tag, objective: name(top) }];
    if (top[1] === "discipline") return [{ ...tag, subject: top[3], topic: name(next ?? top) }];
    return top[1] === "topic" ? [{ ...tag, topic: name(top) }] : [];
  });
}
// examTopics for questions of question-facts.js, whose tags name their points
// by ID alone: [{ id, tags: [[point, part, relation, state, confidence]] }].
// known, places: Maps that one caller keeps between calls.
export function factTopics(db, questions, known, places) {
  const wanted = new Set(questions.flatMap(({ tags }) => tags.map(([node]) => node)).filter((node) => !places.has(node)));
  if (wanted.size) {
    // The points and all above them at once, not a lookup for each.
    for (const [id, parent, kind, key, title, code, edition] of rows(db, `WITH RECURSIVE line(id) AS (
        SELECT value FROM json_each(?) UNION SELECT n.parent_id FROM line JOIN syllabus_node n ON n.id=line.id WHERE n.parent_id IS NOT NULL)
        SELECT n.id, n.parent_id, n.kind, n.node_key, n.title, s.code, e.id FROM line JOIN syllabus_node n ON n.id=line.id
        JOIN syllabus_edition e ON e.id=n.edition_id JOIN syllabus s ON s.id=e.syllabus_id`, [JSON.stringify([...wanted])])) {
      known.set(id, [parent, kind, key, title]);
      places.set(id, [code, edition]);
    }
  }
  return topicsOf(db, questions.flatMap(({ id, tags }) => tags.filter(([node]) => places.has(node))
    .map(([node, part, relation, state, confidence]) => [id, part, relation, confidence, node, ...places.get(node), state])), known);
}

// A person's verdict on tags of one question: [{ id, state }], state 'approved',
// 'rejected' or 'proposed' (the verdict withdrawn). Returns how many changed.
export function reviewTags(db, question, verdicts) {
  let changed = 0;
  for (const { id, state } of verdicts) {
    if (!["approved", "rejected", "proposed"].includes(state)) throw new Error("Unknown verdict on a tag.");
    const now = one(db, "SELECT review_state FROM part_syllabus_tag WHERE id=? AND question_id=?", [id, question])?.[0];
    if (!now || now === "superseded") throw new Error("This tag is no longer in the library. Open the question again.");
    if (now === state) continue;
    db.run("UPDATE part_syllabus_tag SET review_state=?, reviewed_by=? WHERE id=?", [state, state === "proposed" ? null : "person", id]);
    changed++;
  }
  return changed;
}

// Accepting many proposals at once: every proposal on the given points and the
// points below them whose confidence is at least `least` (a tag with no stated
// confidence, such as a rule's, counts as certain). proposedBelow counts them
// by who proposed them; acceptBelow accepts them and says how many.
const BELOW = (points) => `WITH RECURSIVE below(id, edition_id) AS (
  SELECT id, edition_id FROM syllabus_node WHERE id IN (SELECT value FROM json_each('${JSON.stringify(points.map(Number).filter(Number.isInteger))}'))
  UNION SELECT n.id, n.edition_id FROM below b JOIN syllabus_node n ON n.edition_id=b.edition_id AND n.parent_id=b.id)`;
const WAITING = "review_state='proposed' AND coalesce(confidence, 1)>=? AND node_id IN (SELECT id FROM below)";
export const proposedBelow = (db, points, least) => ({
  tags: rows(db, `${BELOW(points)} SELECT origin, count(*) FROM part_syllabus_tag WHERE ${WAITING} GROUP BY 1`, [least]),
  questions: one(db, `${BELOW(points)} SELECT count(DISTINCT question_id) FROM part_syllabus_tag WHERE ${WAITING}`, [least])?.[0] ?? 0,
});
export function acceptBelow(db, points, least) {
  const count = one(db, `${BELOW(points)} SELECT count(*) FROM part_syllabus_tag WHERE ${WAITING}`, [least])?.[0] ?? 0;
  db.run(`${BELOW(points)} UPDATE part_syllabus_tag SET review_state='approved', reviewed_by='person, together' WHERE ${WAITING}`, [least]);
  return count;
}

// The points a person can tag a question of this syllabus with: every saved
// edition of it, and its points in printed order. The edition questions are
// already tagged with comes first, so that one syllabus's tags stay together;
// then the newest.
// { editions: [[id, first exam year, last]], points: [[id, edition, parent, kind, printed label, title]] }
export function pointChoices(db, board, code) {
  if (!one(db, "SELECT 1 FROM sqlite_schema WHERE name='syllabus_node'")) return { editions: [], points: [] };
  const editions = rows(db, `SELECT e.id, e.first_exam_year, e.last_exam_year FROM syllabus_edition e JOIN syllabus s ON s.id=e.syllabus_id
    WHERE s.awarding_body=? AND s.code=? AND EXISTS (SELECT 1 FROM syllabus_node n WHERE n.edition_id=e.id)
    ORDER BY EXISTS (SELECT 1 FROM part_syllabus_tag t JOIN syllabus_node n ON n.id=t.node_id WHERE n.edition_id=e.id) DESC, 2 DESC`, [board, String(code)]);
  return { editions, points: editions.flatMap(([id]) => rows(db, `SELECT id, edition_id, parent_id, kind, printed_label, title FROM syllabus_node
    WHERE edition_id=? ORDER BY position, id`, [id])) };
}

// A person's own tags on one question: [{ part, node, relation }], saved as
// accepted. A tag already there for the part and point is accepted instead,
// with the relation now given.
export function addTags(db, question, tags) {
  if (!one(db, "SELECT 1 FROM question WHERE id=?", [question])) throw new Error("This question is not saved in the library.");
  for (const { part, node, relation } of tags) {
    if (!["primary", "supporting", "alternative", "combination"].includes(relation) || typeof part !== "string") throw new Error("This tag cannot be saved as given.");
    if (!one(db, "SELECT 1 FROM syllabus_node WHERE id=?", [node])) throw new Error("This syllabus point is no longer in the library.");
    const live = one(db, "SELECT id FROM part_syllabus_tag WHERE question_id=? AND part_path=? AND node_id=? AND review_state<>'superseded'", [question, part, node]);
    if (live) db.run("UPDATE part_syllabus_tag SET review_state='approved', relation=?, reviewed_by='person' WHERE id=?", [relation, live[0]]);
    else db.run(`INSERT INTO part_syllabus_tag (question_id, part_path, node_id, relation, origin, review_state, reviewed_by)
      VALUES (?,?,?,?,'manual','approved','person')`, [question, part, node, relation]);
  }
}

// What an item is about: the values of `name` (subject, topic or objective) in the
// tags of the parts taken, or in those of the whole question where they have none.
// The tags that say what it is chiefly about count; without any, the surest one.
export function aboutOf(item, tags, name) {
  const given = tags.filter(tag => tag[name]), whole = given.filter(({ part }) => !part);
  const own = item.paths.length ? given.filter(({ part }) => part && item.paths.some(path => part === path || part.startsWith(path + "/") || path.startsWith(part + "/"))) : given;
  const from = own.length ? own : whole, chief = from.filter(({ relation }) => relation === "primary");
  const chosen = chief.length ? chief : [...from].sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0)).slice(0, 1);
  return [...new Set(chosen.map(tag => tag[name]))];
}
