// Where every document belongs and how it stands: a row for each place of each
// document (document_place), sorted by place, and from them the totals the
// Catalogue's coverage opens with (library_count, kind 'coverage'). Kept by the
// save that changes a document, so that opening coverage costs totals and
// opening a syllabus costs that syllabus (roadmap/growth.md, Part B).
//
// A total is the number of scopes (a paper of one series, or what is shared by a
// series or an edition) of one syllabus and year that look alike: the same kinds
// of document in the same states. Its place is the scope's without the paper, and
// its look: "+" when a paper is recorded there, then each kind with a word of
// letters for each document, "!" when they are different originals for one place.
//
// state, in library_listing's 'state' row: { version, next: the document the
// slices that fill the table go on after, null when all have their rows }.
import { readSources } from "./browse-questions.js";
import { piecesComplete, readChanges } from "./listing-pieces.js";
import { rows } from "./question-rows.js";

// Increment when a row or a total would read differently.
const VERSION = 1;
const SLICE = 500;
const list = values => JSON.stringify([...values]);
export const hasPlaces = db => rows(db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='document_place'").length > 0;
export const placesReady = state => state?.version === VERSION && state.next === null;
// Where the filling goes on, or null when it is done.
export const placesLeft = state => state?.version === VERSION ? state.next : -1;

// A document's state, a letter each: of its latest run (x extracted, g started,
// f failed, r needs review), d found in several places of an import, and of
// maintenance (standing: f failed, p versions unknown, o to read again, u older
// but unaffected). "~": the document is counted at an earlier place already.
const RUNS = { succeeded: "x", started: "g", failed: "f", needs_review: "r" };
export const standingOf = ({ due, unaffected, unknown, distance }, failure) =>
  due ? (failure ? "f" : "") + (unknown ? "p" : "") + (!unknown || distance > 0 ? "o" : "") : unaffected ? "u" : "";
const COLUMNS = ["board", "code", "year", "series", "component", "variant", "edition", "first_year", "last_year", "kind", "document_id",
  "name", "sha256", "run_state", "standing", "repeated", "listed", "facts_json"];
const LISTED = ({ kind, media_type }) => media_type?.startsWith("audio/") ? "recording"
  : ["resource", "pre_release_material"].includes(kind) && media_type === "application/pdf" ? "source_pdf" : null;

function rowsOf(source, standing) {
  const latest = source.runs?.at(-1), { id, kind, name, sha256, size, path, media_type } = source;
  const facts = JSON.stringify([size, path, media_type, source.origins?.length ?? 0, [...new Set(source.formats)], latest ? `${latest.importer} ${latest.version}` : null]);
  const run = (RUNS[source.state] ?? "") + (source.origins?.length > 1 ? "d" : "");
  return (source.placements?.length ? source.placements : [[]]).map(([board, code, year, series, component, variant, edition, first, last], at) =>
    [board ?? "", code ?? "", year ?? 0, series ?? "", component ?? "", variant ?? "", edition ?? "", first ?? 0, last ?? 0, kind, id, name, sha256, run, standing, at ? 1 : 0,
      at ? null : LISTED(source), facts]);
}
const groupOf = ([board, code, year]) => JSON.stringify([board, code, year]);
const same = (a, b) => a.length === b.length && a.every((value, at) => value === b[at]);

// Rewrites these documents' rows. sources: those that exist, as the library's list
// gives them. standings: by document; one not named keeps what its row says.
// Returns the syllabus years touched.
function place(db, ids, sources, standings) {
  const before = new Map(ids.map(id => [id, []])), touched = new Set(), gone = [], added = [];
  for (const row of rows(db, `SELECT ${COLUMNS} FROM document_place WHERE document_id IN (SELECT value FROM json_each(?)) ORDER BY document_id, repeated`, [list(ids)])) before.get(row[10]).push(row);
  const found = new Map(sources.map(source => [source.id, source])), ordered = entries => entries.map(row => JSON.stringify(row)).sort();
  for (const [id, old] of before) {
    const source = found.get(id), next = source ? rowsOf(source, standings.get(id) ?? old[0]?.[14] ?? "") : [];
    if (same(ordered(old), ordered(next))) continue;
    if (old.length) gone.push(id);
    added.push(...next);
    for (const row of [...old, ...next]) touched.add(groupOf(row));
  }
  if (gone.length) db.run("DELETE FROM document_place WHERE document_id IN (SELECT value FROM json_each(?))", [list(gone)]);
  if (added.length) db.run(`INSERT INTO document_place (${COLUMNS}) SELECT ${COLUMNS.map((_, at) => `value->>${at}`)} FROM json_each(?)`, [JSON.stringify(added)]);
  return touched;
}
// The same where only maintenance's view of a document changed.
function stand(db, standings) {
  const changed = rows(db, `SELECT DISTINCT p.document_id FROM json_each(?) w CROSS JOIN document_place p ON p.document_id=w.value->>0 WHERE p.standing<>w.value->>1`,
    [list(standings)]).map(([id]) => id);
  if (!changed.length) return [];
  db.run("UPDATE document_place SET standing=w.value->>1 FROM json_each(?) w WHERE document_id=w.value->>0", [list(changed.map(id => [id, standings.get(id)]))]);
  return rows(db, "SELECT DISTINCT board,code,year FROM document_place WHERE document_id IN (SELECT value FROM json_each(?))", [list(changed)]).map(groupOf);
}

// Papers the library records in these syllabus years without a question paper of their own.
function missingIn(db, groups) {
  return rows(db, `WITH wanted AS MATERIALIZED (SELECT value->>0 AS board, value->>1 AS code, value->>2 AS year FROM json_each(?))
    SELECT DISTINCT w.board, w.code, w.year, pe.series_code, pe.component_code, pe.variant_code
    FROM wanted w CROSS JOIN syllabus s ON s.awarding_body=w.board AND s.code=w.code CROSS JOIN syllabus_edition e ON e.syllabus_id=s.id
    CROSS JOIN paper_entry pe ON pe.edition_id=e.id AND pe.exam_year=w.year
    WHERE NOT EXISTS (SELECT 1 FROM document_place p WHERE p.board=w.board AND p.code=w.code AND p.year=w.year AND p.series=pe.series_code
      AND p.component=pe.component_code AND p.variant=pe.variant_code AND p.kind='question_paper')`, [`[${[...groups].join(",")}]`]);
}
const inGroups = groups => [`FROM json_each(?) w CROSS JOIN document_place p ON p.board=w.value->>0 AND p.code=w.value->>1 AND p.year=w.value->>2`, [`[${[...groups].join(",")}]`]];

// The totals of these syllabus years, anew from their rows.
function count(db, groups) {
  if (!groups.size) return;
  const scopes = new Map(), at = place => {
    const key = place.join("\n");
    return scopes.get(key) ?? scopes.set(key, { place, kinds: new Map(), expected: false }).get(key);
  };
  const [from, params] = inGroups(groups);
  for (const row of rows(db, `SELECT p.board,p.code,p.year,p.series,p.component,p.variant,p.edition,p.first_year,p.last_year,p.kind,p.sha256,p.run_state||p.standing||CASE p.repeated WHEN 1 THEN '~' ELSE '' END ${from}`, params)) {
    const { kinds } = at(row.slice(0, 9)), [kind, sha256, letters] = row.slice(9);
    if (!kinds.has(kind)) kinds.set(kind, { originals: new Set(), words: [] });
    kinds.get(kind).originals.add(sha256);
    kinds.get(kind).words.push(letters);
  }
  for (const paper of missingIn(db, groups)) at([...paper, "", 0, 0]).expected = true;
  const totals = new Map();
  for (const { place: [board, code, year, series, component, , edition, first, last], kinds, expected } of scopes.values()) {
    const look = (expected ? "+" : "") + [...kinds].map(([kind, { originals, words }]) => `${kind}:${words.sort().join(",")}${originals.size > 1 ? "!" : ""}`).sort().join("|");
    const key = [board, code, year, series, component ? 1 : 0, edition, first, last, look].join("\n");
    totals.set(key, (totals.get(key) ?? 0) + 1);
  }
  const ranges = [...groups].map(group => { const start = JSON.parse(group).join("\n"); return [start + "\n", start + "\v"]; });
  db.run(`DELETE FROM library_count WHERE rowid IN (SELECT c.rowid FROM json_each(?) w CROSS JOIN library_count c ON c.kind='coverage' AND c.place>=w.value->>0 AND c.place<w.value->>1)`, [JSON.stringify(ranges)]);
  db.run("INSERT INTO library_count (kind, place, value) SELECT 'coverage', value->>0, value->>1 FROM json_each(?)", [list(totals)]);
}

// Inside the transaction that ends a save (library-listing.js). documents, papers:
// those it changed. sources: the documents as they now are. standings: what
// maintenance now says of documents (whiskers/work.js). judge(ids): the same asked
// for; absent while that is not known for all. pieces: the stored list's state,
// which the slices read instead of the library's scattered tables. seconds: how long a background save
// may go on filling the table. Returns the new state.
export function updatePlaces(db, state, { documents = [], papers = [], sources = [], standings = new Map(), judge, pieces, seconds = 0 } = {}) {
  if (!hasPlaces(db)) return undefined;
  let at = state?.version === VERSION ? state : undefined;
  if (!at && !(judge && seconds)) return undefined;
  at ??= { version: VERSION, next: 0 };
  // Documents the slices have yet to reach are left to them.
  const reached = id => at.next === null || id <= at.next, touched = new Set();
  const note = groups => { for (const group of groups) touched.add(group); };
  const ids = documents.filter(reached), given = new Set(ids), later = new Map([...standings].filter(([id]) => reached(id) && !given.has(id)));
  if (ids.length) note(place(db, ids, sources, standings));
  if (later.size) note(stand(db, later));
  if (papers.length) note(rows(db, `SELECT DISTINCT s.awarding_body,s.code,pe.exam_year FROM paper_entry pe JOIN syllabus_edition e ON e.id=pe.edition_id
    JOIN syllabus s ON s.id=e.syllabus_id WHERE pe.paper_id IN (SELECT value FROM json_each(?))`, [list(papers)]).map(groupOf));
  const until = performance.now() + seconds * 1000;
  while (seconds && judge && at.next !== null) {
    const to = (Math.floor((at.next + 1) / SLICE) + 1) * SLICE - 1;
    const within = (table, id) => rows(db, `SELECT DISTINCT ${id} FROM ${table} WHERE ${id}>? AND ${id}<=?`, [at.next, to]).map(([id]) => id);
    const slice = [...new Set([...within("document", "id"), ...within("document_place", "document_id")])];
    if (slice.length) note(place(db, slice, piecesComplete(pieces) ? readChanges(db, "documents", slice)
      : readSources(db, { documents: slice, selectedPapers: [] }).contents.documents, judge(slice)));
    at = { ...at, next: to < (rows(db, "SELECT max(id) FROM document")[0][0] ?? 0) ? to : null };
    if (performance.now() >= until) break;
  }
  count(db, touched);
  return at;
}

// --- What the Catalogue reads (catalogue.js) ---
const PLACED = "p.board,p.code,p.year,p.series,p.component,p.variant,p.edition,p.first_year,p.last_year,p.document_id,p.kind,p.name,p.sha256,p.run_state,p.standing,p.facts_json";
// [[its place and look, number of scopes], …], or null while the table is not full.
export const readCoverage = (db, state) => hasPlaces(db) && placesReady(state)
  ? rows(db, "SELECT place, value FROM library_count WHERE kind='coverage'") : null;

// The documents of a syllabus (syllabus: [board, code]) or of some syllabus years
// (groups: [[board, code, year], …]), each with its places there and no others:
// { documents: [row, …], missing: [[board, code, year, series, component, variant], …] }.
export function readPlaces(db, { syllabus, groups }) {
  const wanted = new Set((syllabus ? rows(db, "SELECT DISTINCT year FROM document_place WHERE board=? AND code=?", syllabus).map(([year]) => [...syllabus, year])
    .concat(rows(db, `SELECT DISTINCT ?,?,pe.exam_year FROM syllabus s CROSS JOIN syllabus_edition e ON e.syllabus_id=s.id CROSS JOIN paper_entry pe ON pe.edition_id=e.id
      WHERE s.awarding_body=? AND s.code=?`, [...syllabus, ...syllabus])) : groups).map(groupOf));
  const [from, params] = inGroups(wanted);
  return { documents: rows(db, `SELECT ${PLACED} ${from}`, params),
    missing: missingIn(db, wanted) };
}
// The same of the scopes that hold a document whose filename has a term, the newest
// documents first. more: whether there are others.
export const MOST_FOUND = 1000;
export function findPlaces(db, term) {
  const ids = rows(db, `SELECT id FROM document INDEXED BY document_filenames WHERE instr(lower(original_filename), lower(?))>0 ORDER BY id DESC LIMIT ${MOST_FOUND + 1}`, [term]).map(([id]) => id);
  const scopes = new Map(rows(db, "SELECT DISTINCT board,code,year,series,component,variant,edition FROM document_place WHERE document_id IN (SELECT value FROM json_each(?))", [list(ids.slice(0, MOST_FOUND))])
    .map(scope => [JSON.stringify(scope.slice(0, 6)), scope]));
  return { documents: rows(db, `SELECT ${PLACED} FROM json_each(?) w CROSS JOIN document_place p ON p.board=w.value->>0 AND p.code=w.value->>1 AND p.year=w.value->>2
      AND p.series=w.value->>3 AND p.component=w.value->>4 AND p.variant=w.value->>5 AND p.edition=w.value->>6`, [list(scopes.values())]),
    missing: missingIn(db, new Set([...scopes.values()].map(groupOf))).filter(paper => scopes.has(JSON.stringify(paper))), more: ids.length > MOST_FOUND };
}
