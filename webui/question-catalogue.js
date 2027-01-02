import { enrichQuestionPage, placeWhere, readQuestionPage } from "./browse-questions.js";
import { placesReady } from "./document-places.js";
import { hasQuestionSearch, listingMark, placesState, questionTotal, shownState, treeChanges } from "./library-listing.js";
import { MOST_QUESTIONS } from "./question-place.js";
import { readPaperTotals, readPointTotals, treeReady } from "./tree-counts.js";
import { searchClause } from "./question-search.js";
import { rows } from "./question-rows.js";
import { liveTags, paperNames, tagTree, tagWords } from "./syllabus-tags.js";

export function readSyllabusDirectory(db) {
  return rows(db, `SELECT s.awarding_body, s.code, s.title, s.qualification, count(DISTINCT pe.paper_id)
    FROM syllabus s CROSS JOIN syllabus_edition e ON e.syllabus_id=s.id
    CROSS JOIN paper_entry pe ON pe.edition_id=e.id GROUP BY s.id ORDER BY 1, 2`)
    .map(([board, code, title, qualification, papers]) => ({ board, code, title, qualification, papers }));
}

// The Explorer's tree over a paged library. open: the codes of the syllabuses whose
// papers are shown; the others are given as totals (tree-counts.js readPaperTotals),
// with mark: the state of the library they were read from, and names: paperNames().
// since: the mark of an earlier such answer. When the saves since changed nothing of
// it, { same: true, mark }, unless more is open now; and names only if they may have
// changed. Until the totals are all there, every paper is given (readPaperTree;
// whole: since is the mark of such an answer).
export function readPapers(db, { open = [], since, more, whole }) {
  if (!treeReady(shownState(db), "papers")) return readPaperTree(db, whole ? since : undefined);
  const mark = listingMark(db), changed = treeChanges(db, since, "papers");
  if (changed?.length === 0 && !more && !whole) return { same: true, mark };
  return { mark, ...(changed ? {} : { names: paperNames(db) }), ...readPaperTotals(db, open) };
}
// The same for its points (tree-counts.js readPointTotals). open: { editions, stretch,
// points, known: the editions whose tags the earlier answer held }. Where no paper saved
// since is tagged in one of these, the counts alone: { counts, kept: true, mark }; an
// edition's own tells whether a tag there is gone.
export function readPoints(db, { open = {}, since, more, whole }) {
  if (!treeReady(shownState(db), "points")) return readPointTree(db, whole ? since : undefined);
  const mark = listingMark(db), papers = !more && !whole ? treeChanges(db, since, "points") : null;
  if (papers?.length === 0) return { same: true, mark };
  if (!papers || rows(db, `SELECT 1 FROM json_each(?) w CROSS JOIN library_count c ON c.kind='tagged' AND c.place>=printf('%012d',w.value)||char(10) AND c.place<printf('%012d',w.value)||char(11)
      WHERE CAST(substr(c.place,14) AS INTEGER) IN (SELECT value FROM json_each(?)) LIMIT 1`, [JSON.stringify(papers), JSON.stringify([...open.editions ?? [], ...open.stretch ?? [], ...open.known ?? []])]).length)
    return { mark, ...readPointTotals(db, open) };
  return { mark, kept: true, counts: readPointTotals(db, {}).counts };
}

// Every paper with questions:
// { syllabuses: [[board, code, title, qualification]], names: paperNames(),
//   papers: [[paper ID, its place in syllabuses, year, session, component, variant, questions]],
//   mark: the state of the library it was read from }.
// since: the mark of an earlier answer. Where the saves since account for all
// that changed, only those papers are given, with changed: [paper ID], those
// no longer there among them, and no names, which are as they were.
export function readPaperTree(db, since) {
  const changed = treeChanges(db, since, "papers"), mark = listingMark(db), only = JSON.stringify(changed);
  if (changed && !changed.length) return { changed, syllabuses: [], papers: [], mark };
  const within = (column, word) => changed ? `${word} ${column} IN (SELECT value FROM json_each(?))` : "", args = changed ? [only] : [];
  const syllabuses = [], places = new Map();
  for (const [id, ...syllabus] of rows(db, `SELECT id, awarding_body, code, title, qualification FROM syllabus ${changed ? `WHERE id IN (SELECT e.syllabus_id
      FROM paper_entry pe JOIN syllabus_edition e ON e.id=pe.edition_id ${within("pe.paper_id", "WHERE")})` : ""}`, args))
    places.set(id, syllabuses.push(syllabus) - 1);
  const counts = new Map(rows(db, `SELECT paper_id, count(*) FROM question WHERE paper_id IS NOT NULL ${within("paper_id", "AND")} GROUP BY paper_id`, args));
  const papers = rows(db, `SELECT pe.paper_id, e.syllabus_id, pe.exam_year, pe.series_code, pe.component_code, pe.variant_code
    FROM paper_entry pe JOIN syllabus_edition e ON e.id=pe.edition_id ${within("pe.paper_id", "WHERE")} ORDER BY pe.paper_id`, args)
    .filter(([paper]) => counts.has(paper))
    .map(([paper, syllabus, ...rest]) => [paper, places.get(syllabus), ...rest, counts.get(paper)]);
  return { syllabuses, papers, mark, ...(changed ? { changed } : { names: paperNames(db) }) };
}

// tagTree with its mark. since: as above; then only the tags of the questions in
// the papers saved since, with changed: [question ID].
export function readPointTree(db, since) {
  const papers = treeChanges(db, since, "points"), mark = listingMark(db);
  if (!papers) return { ...tagTree(db), mark };
  const changed = papers.length ? rows(db, "SELECT id FROM question WHERE paper_id IN (SELECT value FROM json_each(?))", [JSON.stringify(papers)]).map(([id]) => id) : [];
  return { changed, tags: changed.length ? liveTags(db, changed) : [], mark };
}

// All placement sources used by readSources, including legacy banks without
// document_identity. Keep the matching paper IDs even for missing originals.
export function subjectDocuments(db) {
  const identities = rows(db, "SELECT 1 FROM sqlite_schema WHERE name='document_identity'").length;
  return `WITH wanted(board, code) AS (
          SELECT json_extract(value,'$[0]'), json_extract(value,'$[1]') FROM json_each(?))
        ${identities ? `SELECT i.document_id FROM document_identity i JOIN wanted w ON w.board=i.awarding_body AND w.code=i.syllabus_code UNION` : ""}
        SELECT pd.document_id FROM syllabus s JOIN wanted w ON w.board=s.awarding_body AND w.code=s.code
          JOIN syllabus_edition e ON e.syllabus_id=s.id JOIN paper_entry pe ON pe.edition_id=e.id
          JOIN paper_document pd ON pd.paper_id=pe.paper_id
        UNION SELECT sd.document_id FROM syllabus s JOIN wanted w ON w.board=s.awarding_body AND w.code=s.code
          JOIN syllabus_edition e ON e.syllabus_id=s.id JOIN series_document sd ON sd.edition_id=e.id
        UNION SELECT e.document_id FROM syllabus s JOIN wanted w ON w.board=s.awarding_body AND w.code=s.code
          JOIN syllabus_edition e ON e.syllabus_id=s.id`;
}

export function readFileSubjects(db) {
  const extra = rows(db, "SELECT 1 FROM sqlite_schema WHERE name='document_identity'").length
    ? `UNION ALL SELECT i.awarding_body, i.syllabus_code, '' FROM
        (SELECT DISTINCT awarding_body, syllabus_code FROM document_identity) i
        WHERE NOT EXISTS (SELECT 1 FROM syllabus s WHERE s.awarding_body=i.awarding_body AND s.code=i.syllabus_code)` : "";
  return rows(db, `SELECT awarding_body, code, title FROM syllabus ${extra} ORDER BY 1, 2`)
    .map(([board, code, title]) => ({ board, code, title }));
}

export function readAssetPage(db, { pairs, kind, before, term }) {
  // Files listed by more than their kind have a short index of their own, once it is full.
  const listed = ["recording", "source_pdf"].includes(kind) && placesReady(placesState(db));
  const where = [], params = [];
  if (before) { where.push("d.id < ?"); params.push(before); }
  if (term) { where.push("instr(lower(d.original_filename), lower(?)) > 0"); params.push(term); }
  if (listed) { where.push("d.id IN (SELECT document_id FROM document_place WHERE listed=?)"); params.push(kind); }
  else if (kind === "recording") where.push("f.media_type LIKE 'audio/%'");
  else if (kind === "source_pdf") where.push("d.kind IN ('resource','pre_release_material') AND f.media_type='application/pdf'");
  else if (kind) { where.push("d.kind=?"); params.push(kind); }
  if (pairs) {
    where.push(`d.id IN (${subjectDocuments(db)})`);
    params.push(JSON.stringify(pairs));
  }
  // Literal substring search cannot seek by prefix. Scan the small covering
  // index, not metadata, and fetch payloads only for the requested page.
  const filenames = term && !kind && !pairs && rows(db,
    "SELECT 1 FROM sqlite_schema WHERE type='index' AND name='document_filenames'").length;
  const audio = kind === "recording";
  return rows(db, `WITH page AS MATERIALIZED (
    SELECT d.id FROM document d ${filenames ? "INDEXED BY document_filenames" : ""}
    ${!listed && (audio || kind === "source_pdf") ? "JOIN local_file f ON f.id=d.file_id" : ""}
    ${where.length ? "WHERE " + where.join(" AND ") : ""}
    ORDER BY d.id DESC LIMIT 51)
    SELECT d.id, d.original_filename, f.sha256, f.relative_path, f.media_type, d.kind,
      CASE WHEN f.media_type LIKE 'audio/%' THEN json_extract(d.metadata_json, '$.confirmation.heard.alignment.status') END,
      CASE WHEN f.media_type LIKE 'audio/%' THEN json_array_length(d.metadata_json, '$.confirmation.heard.alignment.spans') END
    FROM page CROSS JOIN document d ON d.id=page.id JOIN local_file f ON f.id=d.file_id
    ORDER BY d.id DESC`, params).map(([id, name, sha256, path, media_type, kind, alignment, spans]) =>
      ({ id, name, sha256, path, media_type, kind, alignment, spans, saved: true }));
}

// Exact counts and ranks of a branch come from its papers, never from
// a scan of question content across the bank.
// The questions of a place whose words hold a term, by ID: from the word index,
// or while that is not current from the wording, as queryWindow reads it. null
// for another locale, too many, or after 4 seconds, which leaves it to queryWindow.
export function readMatches(db, { place, term, locale }) {
  if (locale !== Intl.DateTimeFormat().resolvedOptions().locale) return null;
  if (!hasQuestionSearch(db)) {
    const ids = [], until = performance.now() + 4000;
    for (let after; after !== null;) {
      if (performance.now() > until) return null;
      const page = readQuestionPage(db, "matches", { limit: 100, after, place });
      enrichQuestionPage(db, page, { scan: true, wording: true });
      const words = new Map(tagWords(db, page.rows.map(({ id }) => id)));
      for (const { id, search } of page.rows) if ((search + (words.get(id) ?? "")).includes(term)) ids.push(id);
      after = page.next;
    }
    return ids.length > MOST_QUESTIONS ? null : ids;
  }
  const { sql, params } = placeWhere(db, place), { predicate, args } = searchClause(term);
  // +: the words are looked up first, not each question of the place among them.
  const ids = rows(db, `SELECT rowid FROM question_search WHERE +rowid IN (SELECT id FROM question WHERE ${sql})
    AND ${predicate} ORDER BY rowid LIMIT ${MOST_QUESTIONS + 1}`, [...params, ...args]).flat();
  return ids.length > MOST_QUESTIONS ? null : ids;
}

export function readCataloguePage(db, { snapshot, limit, move, aroundId, after, before, last, count, place }) {
  const position = { limit, aroundId, after, before, last, place };
  if (move?.direction === "last") position.last = true;
  if (move?.direction === "prev" || move?.direction === "next")
    position[move.direction === "prev" ? "before" : "after"] = { snapshot, id:move.edge };
  let page = readQuestionPage(db, snapshot, position);
  if (count || place) {
    const placed = place && placeWhere(db, place);
    const scope = placed ? ` WHERE ${placed.sql}` : "";
    const total = placed ? rows(db, `SELECT count(*) FROM question${scope}`, placed.params)[0][0] : questionTotal(db);
    if (move && total && !page.rows.length)
      page = readQuestionPage(db, snapshot, { limit, last:move.direction === "next", place });
    const start = !page.prev ? 0 : !page.next ? total - page.rows.length :
      rows(db, `SELECT count(*) FROM question${scope}${scope ? " AND" : " WHERE"} id < ?`,
        [...(placed?.params ?? []), page.rows[0].id])[0][0];
    if (!start) page.prev = null;
    if (start + page.rows.length === total) page.next = null;
    Object.assign(page, { total, start });
    if (place && move) page.bankTotal = questionTotal(db);
  }
  return enrichQuestionPage(db, page);
}

// Reads that stand by themselves, whichever save they meet.
const LONG_READS = ["scheme", "facts", "statistics"], TREES = ["papers", "points"];
// A read the server could not finish in its time. The browser does not start it
// over: the same read over the network takes far longer and holds saves back.
const tooSlow = (operation) => Object.assign(new Error(operation === "statistics"
  ? "The server could not count this many questions in time. Choose a syllabus or year first, or try again: a second try is often quicker."
  : "The server took too long to read this. A second try is often quicker."), { name: "TooSlow" });
// again: the second try of a tree, which the server's memory now partly holds.
export async function hostedCatalogue(remote, operation, again = false) {
  if (!remote || !new URLSearchParams(globalThis.location?.search).has("hostedCatalogue")) return null;
  const suffix = /(?:^|\/)database\/bank\.sqlite$/;
  if (!suffix.test(remote.path)) return null;
  try {
    const response = await fetch("/api/question-catalogue?path=" + encodeURIComponent(remote.path.replace(suffix, "")), {
      method: "POST",
      headers: { "X-Peep-Client": remote.client, "X-Peep-Namespace": remote.namespace ?? "",
        "X-Peep-Version": remote.version, "Content-Type": "application/json" },
      body: JSON.stringify(operation),
      signal: AbortSignal.timeout(operation.operation === "matches" ? 10000 : TREES.includes(operation.operation) ? 20000 : LONG_READS.includes(operation.operation) ? 60000 : 4000)
    });
    if (response.status === 409) {
      const error = await response.json();
      if (error.name === "LibraryChanged") throw Object.assign(new Error(error.message), { name: error.name });
      return null;
    }
    if (!response.ok) {
      const slow = response.status === 504;
      await response.body?.cancel();
      if (slow) throw tooSlow(operation.operation);
      return null;
    }
    const result = await response.json();
    return result?.version === remote.version || LONG_READS.includes(operation.operation) ? result : null;
  } catch (error) {
    if (error.name === "LibraryChanged") throw error;
    const tree = TREES.includes(operation.operation);
    if (["TooSlow", "TimeoutError"].includes(error.name) && (tree || LONG_READS.includes(operation.operation))) {
      if (tree && !again) return hostedCatalogue(remote, operation, true);
      throw tooSlow(operation.operation);
    }
    return null;
  }
}
