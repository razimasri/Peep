// What a scheme of work reads of the library (plan-view.js). Hosted reads it in
// native SQLite (tools/hosted/catalogue-worker.mjs), the browser in its worker.
import { readBank } from "./browse-questions.js";
import { performanceOf } from "./question-performance.js";
import { rows } from "./question-rows.js";
import { HEADINGS, facetsOf } from "./syllabus-points.js";
import { outsideMarks, tagWords } from "./syllabus-tags.js";

// For a scheme of work: which points the library's questions are tagged with,
// in every edition of the given syllabuses, each [board, code]; and the
// content of those editions, with whether each point is a heading. Rejected
// tags are left out. outside: the parts on content a syllabus does not have
// (outsideMarks). objectives: the assessment objective each tagged part is
// chiefly about, as the topmost one its tag is under: [[question, part, address]].
// tagsOf, outsideOf: for a host that knows a quicker way to the same rows
// (tools/hosted/scheme-from-backup.mjs); tagsOf is given the points, by ID.
export function topicTags(db, { syllabuses }, { tagsOf = pointTags, outsideOf = outsideMarks } = {}) {
  const editions = rows(db, `SELECT e.id, s.awarding_body, s.code, e.first_exam_year FROM syllabus_edition e JOIN syllabus s ON s.id=e.syllabus_id
    WHERE EXISTS (SELECT 1 FROM json_each(?) w WHERE json_extract(w.value, '$[0]')=s.awarding_body AND json_extract(w.value, '$[1]')=s.code)
      AND EXISTS (SELECT 1 FROM syllabus_node n WHERE n.edition_id=e.id)`, [JSON.stringify(syllabuses)]);
  const ids = JSON.stringify(editions.map(([id]) => id));
  const nodes = rows(db, "SELECT id, edition_id, parent_id, node_key, kind, coalesce(title, outcome_text) FROM syllabus_node WHERE edition_id IN (SELECT value FROM json_each(?))", [ids])
    .map(([id, edition, parent, key, kind, title]) => ({ id, edition, parent, key, kind, title }));
  const facets = facetsOf(nodes), isContent = (id) => facets.get(id) === "content";
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const objective = (id) => { let node = byId.get(id); while (facets.get(node.parent) === "objective") node = byId.get(node.parent); return node.key; };
  const tagged = tagsOf(db, nodes.map(({ id }) => id));
  return { editions, points: nodes.filter(({ id }) => isContent(id)).map(({ id, edition, key, parent, kind, title }) => [id, edition, key, parent, title, HEADINGS.includes(kind)]),
    tags: tagged.filter(([, node]) => isContent(node)), outside: outsideOf(db, { syllabuses }),
    objectives: [...new Set(tagged.filter(([, node, relation]) => facets.get(node) === "objective" && ["primary", "combination"].includes(relation))
      .map(([question, node, , part]) => JSON.stringify([question, part, objective(node)])))].map((each) => JSON.parse(each)) };
}
function pointTags(db, points) {
  return rows(db, "SELECT 1 FROM pragma_table_info('part_syllabus_tag') WHERE name='question_id'").length ? rows(db, `SELECT DISTINCT question_id, node_id, relation, part_path
    FROM part_syllabus_tag WHERE node_id IN (SELECT value FROM json_each(?)) AND review_state IN ('proposed', 'approved')`, [JSON.stringify(points)]) : [];
}
// What question-demands.js detailsOf reads of the given revisions: { parts:
// [[id, revision, path, marks or null]], blocks: [[part, choice, its label, kind, text]] }.
export function suggestionFacts(db, { revisions }) {
  const chosen = JSON.stringify(revisions), own = "SELECT id FROM question_part WHERE revision_id IN (SELECT value FROM json_each(?))";
  return { performance: [...performanceOf(db, revisions)],
    parts: rows(db, `SELECT id, revision_id, part_path, maximum_marks FROM question_part WHERE revision_id IN (SELECT value FROM json_each(?)) ORDER BY revision_id, part_path`, [chosen]),
    blocks: [...rows(db, `SELECT part_id, NULL, NULL, kind, plain_text FROM content_block WHERE part_id IN (${own}) AND choice_id IS NULL AND kind<>'response_space' ORDER BY part_id, position`, [chosen]),
      ...rows(db, `SELECT c.part_id, c.id, c.label, b.kind, b.plain_text FROM question_choice c JOIN content_block b ON b.choice_id=c.id WHERE c.part_id IN (${own}) ORDER BY c.part_id, c.position, b.position`, [chosen])] };
}
// The questions a scheme can say anything of, as open gives them, while the page
// holds one page of the library: those of its syllabuses' papers and of papers
// with a question tagged in them, and those of the papers of the given questions
// (by ID, or by their original's hash). syllabuses: those its topics are from;
// also: others its papers take questions of; each [board, code].
// words: the syllabus points' words each is found by (tagWords).
export function schemeQuestions(db, request) {
  const tags = topicTags(db, request), papers = schemePapers(db, request, tags);
  const found = papers.length ? readBank(db, { documents: [], selectedPapers: papers }) : { documents: [], questions: [] };
  return { tags, documents: found.documents, questions: found.questions, words: tagWords(db, found.questions.map(({ key }) => Number(key.slice(6)))) };
}
// The papers those questions are of.
export function schemePapers(db, { syllabuses, also = [], questions = [], originals = [] }, tags) {
  const all = JSON.stringify([...syllabuses, ...also]);
  const editions = `SELECT e.id FROM syllabus s JOIN syllabus_edition e ON e.syllabus_id=s.id
    WHERE EXISTS (SELECT 1 FROM json_each(?) w WHERE json_extract(w.value, '$[0]')=s.awarding_body AND json_extract(w.value, '$[1]')=s.code)`;
  const tagged = [...new Set([...tags.tags.map(([question]) => question), ...tags.outside.map(({ question }) => question), ...questions])];
  return rows(db, `SELECT paper_id FROM paper_entry WHERE edition_id IN (${editions})
    UNION SELECT paper_id FROM question WHERE paper_id IS NOT NULL AND id IN (SELECT value FROM json_each(?))
    UNION SELECT pd.paper_id FROM local_file f JOIN document d ON d.file_id=f.id JOIN paper_document pd ON pd.document_id=d.id
      WHERE f.sha256 IN (SELECT value FROM json_each(?))`, [all, JSON.stringify(tagged), JSON.stringify(originals)]).map(([id]) => id);
}
