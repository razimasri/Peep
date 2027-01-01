// What a scheme of work reads (webui/scheme-questions.js), taken from the newest
// backup where the library has not changed since. The questions of one syllabus
// lie scattered through the whole library: minutes of seeking on a hard disk,
// seconds on a backup drive. The library itself is asked only for the tags and
// points, which papers have changed, and those papers; then it is released, so
// that no save waits for the rest.
// A label edited in place (a question's review state, a file's name) can be as
// old as the backup, where the list's record of that save is gone.
import { readBank } from '../../webui/browse-questions.js';
import { currentNames } from '../../webui/library-listing.js';
import { rows } from '../../webui/question-rows.js';
import { performanceOf } from '../../webui/question-performance.js';
import { schemePapers, suggestionFacts as readFacts, topicTags } from '../../webui/scheme-questions.js';
import { outsideMarks, tagWords } from '../../webui/syllabus-tags.js';

const list = values => JSON.stringify([...values]);
const last = (db, table) => rows(db, `SELECT max(id) FROM ${table}`)[0][0] ?? 0;
// Whether the backup is of this library's own past: not of a library since
// replaced by an earlier backup, whose numbers were then given again.
function isPast(live, old) {
  const file = "SELECT d.id, d.original_filename, f.sha256 FROM document d JOIN local_file f ON f.id=d.file_id WHERE d.id=?", at = last(old, 'document');
  return at > 0 && list(rows(live, file, [at])) === list(rows(old, file, [at])) && last(live, 'question_revision') >= last(old, 'question_revision');
}
// Each paper as far as a change would show: its questions with the version in
// use, its places and its documents.
function states(db, papers) {
  const found = new Map(papers.map(id => [id, []]));
  for (const sql of ['SELECT paper_id, id, active_revision_id FROM question WHERE paper_id IN (SELECT value FROM json_each(?)) ORDER BY paper_id, id',
    'SELECT * FROM paper_entry WHERE paper_id IN (SELECT value FROM json_each(?)) ORDER BY paper_id, edition_id, exam_year, series_code, component_code, variant_code, language',
    'SELECT * FROM paper_document WHERE paper_id IN (SELECT value FROM json_each(?)) ORDER BY paper_id, document_id'])
    for (const row of rows(db, sql, [list(papers)])) found.get(row[0]).push(row.slice(1));
  return new Map([...found].map(([id, state]) => [id, JSON.stringify(state)]));
}

// The papers of the library's saves since the backup, by the list's record of
// them; null when that does not reach back to it.
function savedSince(live, old) {
  const has = db => rows(db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='listing_save'").length;
  const [id, token] = has(old) && rows(old, 'SELECT id, token FROM listing_save ORDER BY id DESC LIMIT 1')[0] || [];
  if (token && has(live) && rows(live, 'SELECT token FROM listing_save WHERE id=?', [id])[0]?.[0] === token)
    return rows(live, "SELECT json_extract(changed_json, '$.papers') FROM listing_save WHERE id>?", [id]).flatMap(([ids]) => JSON.parse(ids));
  // A backup from before that record: each save then added to an old base.
  if (token || !rows(live, "SELECT 1 FROM library_listing WHERE part='base'").length) return null;
  return rows(live, "SELECT json_extract(value, '$.scope.papers') FROM library_listing WHERE part='delta' AND id>?", [last(old, 'library_listing')]).flatMap(([ids]) => JSON.parse(ids ?? '[]'));
}

export function schemeQuestions({ live, old, release }, request) {
  const saved = isPast(live, old) && savedSince(live, old);
  if (!saved) return null;
  let retagged = [];
  const tags = topicTags(live, request, {
    // The index names every tag without its row, which only a new one needs.
    tagsOf(db, points) {
      const named = `SELECT id, node_id, review_state, question_id FROM part_syllabus_tag WHERE node_id IN (SELECT value FROM json_each(?)) AND review_state IN ('proposed', 'approved')`;
      const now = rows(db, named, [list(points)]).map(row => [row[0], row.join()]), before = new Map(rows(old, named, [list(points)]).map(row => [row[0], row.join()]));
      const same = now.filter(([id, name]) => before.get(id) === name).map(([id]) => id), kept = new Set(same);
      const fresh = now.filter(([id]) => !kept.has(id)).map(([id]) => id);
      retagged = [...fresh, ...[...before.keys()].filter(id => !kept.has(id))];
      const read = 'SELECT question_id, node_id, relation, part_path FROM part_syllabus_tag WHERE id IN (SELECT value FROM json_each(?))';
      return [...new Map([...rows(old, read, [list(same)]), ...rows(db, read, [list(fresh)])].map(row => [row.join('\n'), row])).values()];
    },
    outsideOf: (db, wanted) => outsideMarks(retagged.length || last(db, 'derivation_run') !== last(old, 'derivation_run') ? db : old, wanted) });
  const papers = schemePapers(live, request, tags), now = states(live, papers), before = states(old, papers);
  const changed = new Set(papers.filter(id => now.get(id) !== before.get(id)));
  const touch = ids => { for (const id of ids) if (now.has(id)) changed.add(id); };
  // Versions not in use yet, and what the list has recorded of its saves.
  touch(rows(live, 'SELECT DISTINCT q.paper_id FROM question_revision r JOIN question q ON q.id=r.question_id WHERE r.id>?', [last(old, 'question_revision')]).map(([id]) => id));
  touch(saved);
  const read = (db, ids) => ids.length ? readBank(db, { documents:[], selectedPapers:ids }) : { documents:[], questions:[] };
  const numbers = ({ questions }) => questions.map(({ key }) => Number(key.slice(6)));
  const later = read(live, [...changed]), moved = new Set(rows(live, 'SELECT question_id FROM part_syllabus_tag WHERE id IN (SELECT value FROM json_each(?))', [list(retagged)]).map(([id]) => id));
  const names = db => rows(db, 'SELECT awarding_body, code, title FROM syllabus');
  const renamed = names(live), mine = new Set(papers);
  const newWords = tagWords(live, [...new Set([...numbers(later), ...moved])]);
  release();

  const earlier = read(old, papers.filter(id => !changed.has(id)));
  const questions = [...earlier.questions, ...later.questions].filter(({ paper }) => mine.has(paper)).sort((a, b) => Number(a.key.slice(6)) - Number(b.key.slice(6)));
  currentNames({ exec:() => [{ values:renamed }] }, { questions });
  const fresh = new Set([...numbers(later), ...moved]);
  return { tags, questions, documents:[...new Map([...earlier.documents, ...later.documents].map(each => [each.id, each])).values()],
    words:[...tagWords(old, numbers(earlier).filter(id => !fresh.has(id))), ...newWords] };
}

// A version's content is never edited: what the backup has of it still holds.
export function suggestionFacts({ live, old, release }, { revisions }) {
  if (!isPast(live, old)) return null;
  const top = last(old, 'question_revision'), later = readFacts(live, { revisions:revisions.filter(id => id > top) });
  // Ratings belong to the question and can change without a new revision.
  const prior = revisions.filter(id => id <= top), ratings = [...performanceOf(live, prior)];
  release();
  const earlier = readFacts(old, { revisions:prior });
  earlier.performance = ratings;
  return Object.fromEntries(Object.keys(later).map(name => [name, [...earlier[name], ...later[name]]]));
}
