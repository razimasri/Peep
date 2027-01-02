// The list a library opens with (readBank's result), stored in the library so
// that opening reads one record: the tables it is derived from lie scattered
// through the whole file. Derived data, never the source: it is used only while
// the file is exactly as the last writer of the list left it.
//
// The list itself lies in listing_piece (listing-pieces.js), and listing_save has
// a row for each recent save: { documents, papers, vacated, trees, pieces }, the IDs
// it changed (the first may say what state it came `from`). Its token names one place in this library's history, which a copy put
// in the library's place cannot know. library_listing's 'state' row is JSON:
//   reader, change_counter: the version and the file the list is valid for
//   questions, search, facts: the count, the search index, question-facts.js
//   save: the last row of listing_save
//   list: the pieces, and which is to be made next
//   work: how far the table of what waits to be read again is judged (whiskers/work.js)
//
// Before the pieces, the whole list was one 'base' row of library_listing (gzip, as
// base64 text; plain JSON under the id PLAIN) and each later save a 'delta', a scoped
// read. While a library's pieces are still being made the base is read, and deltas
// are added to it; the save that stores the last piece removes it, and later ones its
// deltas. A base is therefore there only while it holds: a writer or reader from that
// time, whose state has no `save`, would trust it.
import { LIST_VERSION, mergeBank, mergeBanks, paperEntries, readBank } from "./browse-questions.js";
import { noPieces, piecesComplete, readChanges, readPieces, storePieces, updatePieces } from "./listing-pieces.js";
import { buildSearchBatch, checkedStart, refreshSearch, repairStart, searchCurrent, trackSearch } from "./question-search.js";
import { SEARCH_SCHEMA } from "./question-search-schema.js";
import { FACTS_VERSION, trackFacts } from "./question-facts.js";
import { updatePlaces } from "./document-places.js";
import { updateTrees } from "./tree-counts.js";
import { judgedAll, standingsOf, updateWork } from "./whiskers/work.js";
import { paperKey } from "./ui.js";
import { gunzipSync } from "./vendor/fflate-0.8.4/browser.js";

const STATE = 1;
const PLAIN = 2;
const PIECE = 0x2000;
// A browser holds at most 2^29 characters in one string, which an old base
// reaches at some 300,000 questions. It is read a part at a time.
const PART = 1 << 25;
// Saves a page or a kept answer can have missed and still catch up on.
const SAVES = 10000;
// Papers past which an Explorer tree is as well read whole.
const MOST_CHANGED = 2000;
// Additions to a piece before they are worked into it: with a background save,
// and with one a person waits for.
const ADDITIONS = 25, MOST_ADDITIONS = 100;
// What of a list belongs to the chosen syllabuses: only is [[board, code], …].
// Catalogue coverage follows the working set. Duplicate checks query the library.
export function keepOnly(only) {
  const chosen = new Set(only.map(([board, code]) => board + "\n" + code)), in_ = paper => chosen.has(paper[0] + "\n" + paper[1]);
  return { questions: ({ entries }) => entries.some(({ paper }) => in_(paper)), documents: ({ placements }) => (placements ?? []).some(in_) };
}
export function withOnly(contents, only) {
  if (!only) return contents;
  const keep = keepOnly(only);
  const selected = new Set(only.map(pair => JSON.stringify(pair)));
  const identities = new Set();
  for (const key of contents.identities) if (selected.has(JSON.stringify(JSON.parse(key).slice(0, 2)))) identities.add(key);
  return { ...contents, identities, questions: contents.questions.filter(keep.questions), documents: contents.documents.filter(keep.documents) };
}
// The value of a JSON object whose every value is a list, from its bytes.
// keep: by list name, which elements to hold; the rest is let go part by part.
function parseLists(bytes, keep) {
  const decoder = new TextDecoder(), result = {};
  const text = (from, to) => decoder.decode(bytes.subarray(from, to));
  let at = 0;
  // The end of the string that starts at `from`.
  const pastString = from => {
    let end = from + 1;
    for (; end < bytes.length && bytes[end] !== 34; end++) if (bytes[end] === 92) end++;
    if (end >= bytes.length) throw new Error("The library's stored list is damaged.");
    return end + 1;
  };
  const expect = code => { if (bytes[at++] !== code) throw new Error("The library's stored list is damaged."); };
  expect(123);
  for (;;) {
    const keyEnd = pastString(at), name = JSON.parse(text(at, keyEnd)), list = result[name] = [], wanted = keep?.[name];
    at = keyEnd;
    expect(58); expect(91);
    const take = (from, to) => { for (const element of JSON.parse("[" + text(from, to) + "]")) if (!wanted || wanted(element)) list.push(element); };
    let from = at, depth = 1;
    while (depth) {
      const code = bytes[at];
      if (code === 34) { at = pastString(at); continue; }
      if (code === 123 || code === 91) depth++;
      else if (code === 125 || code === 93) depth--;
      else if (code === 44 && depth === 1 && at - from >= PART) { take(from, at); from = at + 1; }
      else if (code === undefined) throw new Error("The library's stored list is damaged.");
      at++;
    }
    take(from, at - 1);
    if (bytes[at] === 125) return result;
    expect(44);
  }
}
function unpack(value, keep) {
  const bytes = new Uint8Array(Math.floor(value.length / 4) * 3);
  let length = 0;
  for (let at = 0; at < value.length; at += PIECE * 4) {
    const binary = atob(value.slice(at, at + PIECE * 4));
    for (let i = 0; i < binary.length; i++) bytes[length++] = binary.charCodeAt(i);
  }
  return parseLists(gunzipSync(bytes.subarray(0, length)), keep);
}
const rows = (db, sql, params) => db.exec(sql, params)[0]?.values ?? [];
const serialise = ({ documents, questions, identities, scope }) =>
  JSON.stringify({ documents, questions, identities: [...identities], scope });

// State of the stored list if it describes this file: written by this reader, and no
// change committed since, by anyone (Database.changeCounter).
function current(db) {
  const counter = db.changeCounter?.();
  if (counter == null || !rows(db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='library_listing'").length) return null;
  try {
    const state = JSON.parse(rows(db, "SELECT value FROM library_listing WHERE id=? AND part='state'", [STATE])[0]?.[0] ?? "null");
    return state?.reader === LIST_VERSION && state.change_counter === counter ? state : null;
  } catch (error) {
    if (error.name === "LibraryChanged") throw error;
    return null;
  }
}

// Never inspect the base or deltas to open a page. Older writers omit the
// count when they stamp a save, so an older or untracked save falls back.
export function questionTotal(db) {
  const total = current(db)?.questions;
  if (Number.isSafeInteger(total) && total >= 0) return total;
  return rows(db, "SELECT count(*) FROM question")[0][0];
}

// The id of an old base, or null.
const oldBase = db => rows(db, "SELECT id FROM library_listing WHERE part='base'")[0]?.[0] ?? null;

// Whether a list describes this file: whole, or as far as it is made.
export const hasListing = db => Boolean(current(db));
const keysOf = entries => new Set([...entries.values()].flat().map(({ paper }) => paperKey(paper)));

// A view a browser kept needs no more than a live one: the mark's token is in
// the record of saves only while that leads from the view to this file.
export function readSinceCache(db, cached, only, limit) {
  const changes = readSince(db, cached.mark, limit);
  if (!changes) return null;
  const contents = mergeBank(withOnly(cached.contents, only), withOnly(changes, only));
  currentNames(db, contents);
  return contents;
}

// A place in the record of saves, for changedDocuments; null when the list
// does not account for every save. Without `save` in a library that has no record
// yet: such a mark holds until its first save, and through that.
const unrecorded = ({ change_counter, cacheTrail }) => ({ counter: change_counter, cacheToken: cacheTrail?.at(-1) });
export function listingMark(db) {
  const state = current(db);
  if (!state) return null;
  if (state.save == null) return unrecorded(state);
  return { counter: db.changeCounter(), save: state.save, cacheToken: rows(db, "SELECT token FROM listing_save WHERE id=?", [state.save])[0][0] };
}

// What each save since a mark changed, oldest first, or null when that cannot
// be known: a writer that did not keep the list, another library, or a mark
// from before the record starts.
const isSave = (db, { save, cacheToken } = {}) => Number.isSafeInteger(save) && typeof cacheToken === "string" &&
  rows(db, "SELECT token FROM listing_save WHERE id=?", [save])[0]?.[0] === cacheToken;
function savesSince(db, mark) {
  const state = mark && current(db);
  if (!state) return null;
  const after = id => rows(db, "SELECT changed_json FROM listing_save WHERE id>? ORDER BY id", [id]).map(([value]) => JSON.parse(value));
  if (mark.save != null) return state.save != null && isSave(db, mark) ? after(mark.save) : null;
  const same = from => typeof from?.cacheToken === "string" && from.counter === mark.counter && from.cacheToken === mark.cacheToken;
  if (state.save == null) return same(unrecorded(state)) ? [] : null;
  return same(JSON.parse(rows(db, "SELECT changed_json FROM listing_save ORDER BY id LIMIT 1")[0][0]).from) ? after(0) : null;
}
const all = (saves, name) => [...new Set(saves.flatMap(save => save[name] ?? []))];

export function changedDocuments(db, mark) {
  const saves = savesSince(db, mark);
  return saves && all(saves, "documents");
}

// The same with the documents given a maths second reading or whose update
// failed, which changes nothing of the list but what waits for them.
export function changedWork(db, mark) {
  const saves = savesSince(db, mark);
  return saves && [...new Set([...all(saves, "documents"), ...all(saves, "opinions"), ...all(saves, "work")])];
}
// How far what waits to be read again is known (whiskers/work.js), or undefined.
export const workState = (db) => current(db)?.work;
// How far the documents' places are filled (document-places.js).
export const placesState = (db) => current(db)?.places;
// The same of the counts the Explorer's trees open with (tree-counts.js).
export const shownState = (db) => current(db)?.shown;

// What the saves since a mark changed, as one scoped read for mergeBank, from
// the list and not from the library's tables, which lie scattered. null as for
// changedDocuments, or past `limit` saves, when the list read whole costs less.
export function readSince(db, mark, limit = Infinity) {
  const saves = savesSince(db, mark)?.filter(({ documents, papers, vacated }) => documents.length || papers.length || vacated?.length);
  if (!saves || saves.length > limit) return null;
  const documents = all(saves, "documents"), papers = all(saves, "papers"), state = current(db);
  let found;
  if (piecesComplete(state.list)) {
    const recorded = saves.every(({ pieces }) => pieces) ? saves.flatMap(({ pieces }) => pieces) : undefined;
    found = { documents: readChanges(db, "documents", documents, recorded), questions: readChanges(db, "questions", papers, recorded) };
  } else if (oldBase(db) != null && saves.every(({ delta }) => delta)) {
    const deltas = saves.map(({ delta }) => JSON.parse(rows(db, "SELECT value FROM library_listing WHERE id=?", [delta])[0][0]));
    found = mergeBanks(deltas.reverse(), () => ({ documents: [], questions: [], identities: [] }));
  } else found = readBank(db, { documents, selectedPapers: papers });
  const identities = keysOf(paperEntries(db, papers.join() || "NULL"));
  return { documents: found.documents, questions: found.questions, identities,
    scope: { documents, papers, vacated: all(saves, "vacated").filter(key => !identities.has(key)) } };
}

// The papers saved since a mark, when they account for all that changed in one
// of the Explorer's trees ("papers" or "points"); otherwise null.
export function treeChanges(db, mark, tree) {
  const saves = savesSince(db, mark);
  if (!saves || saves.some(({ trees }) => trees?.includes(tree))) return null;
  const papers = all(saves, "papers");
  return papers.length > MOST_CHANGED ? null : papers;
}

// { build, mark, holds: whether an earlier mark leads to this file } when the
// library's facts are all there and hold every save (question-facts.js); otherwise
// null. They leave out a question without a paper, so a library with one is read
// from its tables.
export function currentFacts(db) {
  const facts = current(db)?.facts, mark = facts?.version === FACTS_VERSION && facts.next === null ? listingMark(db) : null;
  return mark && !rows(db, "SELECT 1 FROM question WHERE paper_id IS NULL LIMIT 1").length
    ? { build: facts.build, mark, holds: earlier => isSave(db, earlier) } : null;
}

// Inside the transaction that ends a save: its commit advances the counter once.
// changed: what listing_save keeps of it, nothing for a save that changed nothing
// of the list. fresh: the saves before it are not accounted for. A library that
// has no listing_save yet keeps the old form of the state.
const hasTable = (db, name) => rows(db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?", [name]).length > 0;
function stamp(db, { questions, search, facts, list, save, work, places, shown }, changed = {}, fresh = false) {
  const state = { reader: LIST_VERSION, change_counter: db.nextChangeCounter(), questions, search, facts, work, places, shown };
  if (hasTable(db, "listing_save") && hasTable(db, "listing_piece")) {
    if (fresh || save == null) db.run("DELETE FROM listing_save");
    db.run("INSERT INTO listing_save (token, changed_json) VALUES (?, ?)", [crypto.randomUUID(), JSON.stringify({ documents: [], papers: [], ...changed })]);
    const [[id]] = rows(db, "SELECT last_insert_rowid()");
    db.run("DELETE FROM listing_save WHERE id<=?", [id - SAVES]);
    Object.assign(state, { save: id, list: list ?? noPieces() });
  } else state.cacheTrail = [crypto.randomUUID()];
  db.run("INSERT OR REPLACE INTO library_listing (id, part, value) VALUES (?, 'state', ?)", [STATE, JSON.stringify(state)]);
}
const removeBase = db => { if (oldBase(db) != null) db.near(() => db.run("DELETE FROM library_listing WHERE part='base'")); };
function removeDeltas(db) {
  const deltas = rows(db, "SELECT id FROM library_listing WHERE part='delta' ORDER BY id LIMIT 100").map(([id]) => id);
  if (deltas.length) db.run("DELETE FROM library_listing WHERE id IN (SELECT value FROM json_each(?))", [JSON.stringify(deltas)]);
}

// Up to 3,000 questions, or a second's work, inside the save that carries it.
function repairSearch(db, search) {
  const until = performance.now() + 1000;
  db.run("SAVEPOINT search_repair");
  try {
    let next = search ?? repairStart(db);
    for (let i = 0; next && !next.complete && i < 30 && (!i || performance.now() < until); i++) next = buildSearchBatch(db, next);
    return next;
  } catch (error) {
    if (error.name === "LibraryChanged") throw error;
    db.run("ROLLBACK TO search_repair");
    console.warn("Peep search index not repaired: " + error.message);
    return search;
  } finally { db.run("RELEASE search_repair"); }
}

export function hasQuestionSearch(db) {
  return searchCurrent(db, current(db)?.search);
}

// Explicit developer operation on a private database only. The caller must
// publish against the same baseline before requesting another batch.
export function indexQuestionBatch(db, batches = 1) {
  if (!Number.isInteger(batches) || batches < 1 || batches > 10)
    throw new RangeError("Prepare between one and ten search batches per publication.");
  const state = current(db);
  if (!state) throw new Error("Refresh the stored listing before building the search index.");
  if (searchCurrent(db, state.search)) return state.search;
  db.run("BEGIN IMMEDIATE");
  try {
    // Keep only one 100-question slice in JS. Grouping a few slices lets
    // SQLite write shared pages once and advances the native stamp once.
    let search = state.search;
    for (let i = 0; i < batches; i++) {
      search = buildSearchBatch(db, search);
      if (search.complete) break;
    }
    stamp(db, { ...state, questions: state.questions ?? questionTotal(db), search });
    db.run("COMMIT");
    return search;
  } catch (error) {
    db.run("ROLLBACK");
    throw error;
  }
}

// Explicit rollback for a copy that must be handed to a pre-index writer.
// Validate the virtual table AND its shadow tables before asking FTS5 to
// remove them. An unfamiliar schema is not ours to discard.
export function removeQuestionSearch(db, Database) {
  const definitions = source => rows(source, `SELECT type, name, tbl_name, sql FROM sqlite_schema
    WHERE name='question_search' OR name GLOB 'question_search_*'
       OR tbl_name='question_search' OR tbl_name GLOB 'question_search_*'
    ORDER BY type, name`);
  const present = definitions(db);
  if (!present.length) return false;
  const reference = new Database();
  try {
    reference.run(SEARCH_SCHEMA);
    if (JSON.stringify(present) !== JSON.stringify(definitions(reference)))
      throw new Error("Unrecognised search schema. The index was not removed.");
  } finally { reference.close(); }
  const state = current(db);
  db.run("BEGIN IMMEDIATE");
  try {
    db.run("DROP TABLE main.question_search");
    if (definitions(db).length) throw new Error("Incomplete search index removal.");
    if (state) stamp(db, { ...state, search: undefined });
    db.run("COMMIT");
    return true;
  } catch (error) {
    db.run("ROLLBACK");
    throw error;
  }
}

// A save that renames a syllabus records only its own paper; the questions of
// the syllabus's other papers take the present name from the library.
export function currentNames(db, { questions }) {
  const names = new Map(rows(db, "SELECT awarding_body, code, title FROM syllabus")
    .map(([board, code, title]) => [`${board}\n${code}`, title]));
  for (const { entries } of questions)
    for (const entry of entries) entry.title = names.get(`${entry.paper[0]}\n${entry.paper[1]}`) ?? entry.title;
}

// { contents, packed } when the library holds a current list, otherwise null.
// packed: false for one in the old form, which saveListing stores in pieces.
// report: told { label, value, max } as each step starts. only: the chosen
// syllabuses, for a page that holds just those (keepOnly).
export function readListing(db, report, only) {
  const state = current(db);
  if (!state) return null;
  if (piecesComplete(state.list)) {
    const started = performance.now(), keep = only && keepOnly(only);
    const read = (kind, label, value) => {
      report?.({ label, value, max: 3 });
      return db.near ? db.near(() => readPieces(db, state.list, kind, keep?.[kind])) : readPieces(db, state.list, kind, keep?.[kind]);
    };
    const documents = read("documents", "its documents", 0), questions = read("questions", "its questions", 1);
    report?.({ label: "showing the questions", value: 2, max: 3 });
    const contents = withOnly({ documents, questions, identities: keysOf(paperEntries(db)) }, only);
    currentNames(db, contents);
    console.log(`Peep library list read in ${((performance.now() - started) / 1000).toFixed(1)} s`);
    return { contents, packed: true };
  }
  const base = oldBase(db);
  if (base == null) return null;
  const timings = [];
  let last = performance.now(), step = 0;
  const starting = (label, done) => {
    const now = performance.now();
    if (done) timings.push(`${done} ${((now - last) / 1000).toFixed(1)} s`);
    last = now;
    if (label) report?.({ label, value: step++, max: 4 });
  };
  const value = id => rows(db, "SELECT value FROM library_listing WHERE id=?", [id])[0][0];
  const read = (id, packed) => {
    const text = value(id);
    if (packed) starting("unpacking its list", "list read");
    const piece = packed ? unpack(text, only && keepOnly(only)) : JSON.parse(text);
    // Lists stored before diagnostics were left out still carry them. Dropped
    // here rather than by a new LIST_VERSION, which would have every library
    // read in full; the next saveListing stores the list without them.
    for (const source of piece.documents)
      if (source.runs?.some(run => run.diagnostics)) source.runs = source.runs.map(({ diagnostics, ...run }) => run);
    return piece;
  };
  // One addition in memory at a time: together they can outweigh the list.
  const deltas = rows(db, "SELECT id FROM library_listing WHERE part='delta' ORDER BY id DESC");
  function* newestFirst() { for (const [id] of deltas) yield read(id); }
  starting("its list");
  // The base is one long record whose pages lie far apart, a few together:
  // large pieces (Database.scan) would fetch many times what the record holds.
  // Where they do lie together they are out of order: Database.near.
  const contents = withOnly(mergeBanks(newestFirst(), () => {
    const piece = db.near(() => read(base, base !== PLAIN));
    starting("later saves", base === PLAIN ? "list read" : "unpacked");
    return piece;
  }), only);
  currentNames(db, contents);
  starting("showing the questions", "later saves merged");
  console.log(`Peep library list read: ${timings.join(", ")}`);
  return { contents, packed: false };
}

// The documents of the list's pieces; null while those are still being made.
export function storedDocuments(db) {
  const state = current(db);
  return state && readPieces(db, state.list, "documents");
}

// The documents of the stored list as they are after every later save, without
// its questions; null when no list describes the library as it is now.
// Read from the pieces, or from an old base.
// inflate: (packed text, the bytes the documents end at) → the bytes from the
// start through those (the host's own gunzip, which can stop there).
export async function listedDocuments(db, inflate) {
  const stored = storedDocuments(db);
  if (stored) return stored;
  const state = current(db), base = state && oldBase(db);
  if (base == null || base === PLAIN) return null;
  const bytes = await inflate(rows(db, "SELECT value FROM library_listing WHERE id=?", [base])[0][0], '],"questions":[');
  const closed = new Uint8Array(bytes.length + 1);
  closed.set(bytes);
  closed[bytes.length] = 125;
  const { documents } = parseLists(closed);
  const none = { questions: [], identities: [] };
  const later = rows(db, "SELECT value FROM library_listing WHERE part='delta' ORDER BY id DESC").map(([value]) => {
    const { documents, scope } = JSON.parse(value);
    return { documents, scope, ...none };
  });
  return mergeBanks(later, () => ({ documents, ...none })).documents;
}

// Count actual changes on the private writer connection, not the number of
// questions in a delta (which also includes unchanged siblings). Temporary
// triggers roll back with the edit and never enter the published schema.
// REPLACE can silently delete a conflicting row: discard the count rather
// than assume a conflicting insert or an identity rewrite is an addition.
function trackQuestionTotal(db, total) {
  if (!Number.isSafeInteger(total) || total < 0) return;
  try {
    db.run(`CREATE TEMP TABLE IF NOT EXISTS peep_total (n INTEGER NOT NULL);
      DELETE FROM temp.peep_total;
      CREATE TEMP TRIGGER IF NOT EXISTS peep_count_conflict BEFORE INSERT ON main.question
        WHEN EXISTS (SELECT 1 FROM question WHERE id=NEW.id)
          OR EXISTS (SELECT 1 FROM question WHERE paper_id=NEW.paper_id AND source_key=NEW.source_key)
        BEGIN DELETE FROM peep_total; END;
      CREATE TEMP TRIGGER IF NOT EXISTS peep_count_rekey BEFORE UPDATE OF id, paper_id, source_key ON main.question
        WHEN OLD.id IS NOT NEW.id OR OLD.paper_id IS NOT NEW.paper_id OR OLD.source_key IS NOT NEW.source_key
        BEGIN DELETE FROM peep_total; END;
      CREATE TEMP TRIGGER IF NOT EXISTS peep_count_insert AFTER INSERT ON main.question
        BEGIN UPDATE peep_total SET n=n+1; END;
      CREATE TEMP TRIGGER IF NOT EXISTS peep_count_delete AFTER DELETE ON main.question
        BEGIN UPDATE peep_total SET n=n-1; END;`);
    db.run("INSERT INTO temp.peep_total VALUES (?)", [total]);
    return () => rows(db, "SELECT n FROM temp.peep_total")[0]?.[0];
  } catch (error) {
    console.warn("Peep question count not tracked: " + error.message);
  }
}

// What a save changes in the Explorer's trees beyond the papers it records: a
// syllabus or its points, or the tags or place of a question of another paper.
// Returns (papers recorded) → { trees: those it changed more of, papers: for each tree
// the papers whose counts it can have changed (tree-counts.js), null for any }. A save
// that could not be followed counts as changing both.
const TREES = {
  papers: ["syllabus", "syllabus_edition", "syllabus_component", "syllabus_edition_span"],
  points: ["syllabus", "syllabus_edition", "syllabus_node", "syllabus_crosswalk"],
};
const TREE_COLUMNS = { syllabus: ["awarding_body", "code", "title", "qualification"],
  syllabus_edition: ["syllabus_id", "first_exam_year", "last_exam_year"] };
// Of these, what changes the counts of papers it does not name: a name or a new
// point changes none, and a point or edition that goes takes its tags or papers along.
const TREE_COUNTS = { papers: { syllabus_edition: ["syllabus_id"] },
  points: { syllabus_node: ["edition_id"], syllabus_crosswalk: ["source_node_id", "target_node_id", "review_state"] } };
const MOST_TOUCHED = 500;
function trackTrees(db) {
  let triggers = 0;
  const watch = (table, action, statement, condition = "") => {
    db.run(`CREATE TEMP TRIGGER IF NOT EXISTS peep_tree_${triggers++} AFTER ${action} ON main.${table} ${condition} BEGIN ${statement} END`);
  };
  try {
    db.run(`CREATE TEMP TABLE IF NOT EXISTS peep_tree(name TEXT PRIMARY KEY);
      CREATE TEMP TABLE IF NOT EXISTS peep_tagged(id INTEGER PRIMARY KEY);
      CREATE TEMP TABLE IF NOT EXISTS peep_placed(id INTEGER PRIMARY KEY);
      DELETE FROM temp.peep_tree; DELETE FROM temp.peep_tagged; DELETE FROM temp.peep_placed;`);
    for (const [tree, tables] of Object.entries(TREES)) for (const table of tables) {
      const columns = TREE_COLUMNS[table], changed = `INSERT INTO peep_tree VALUES ('${tree}') ON CONFLICT DO NOTHING;`;
      // A syllabus or edition just added shows nothing until a paper or tag uses it.
      if (!columns) watch(table, "INSERT", changed);
      watch(table, "DELETE", changed);
      watch(table, "UPDATE", changed, columns && "WHEN " + columns.map(name => `OLD.${name} IS NOT NEW.${name}`).join(" OR "));
    }
    for (const [tree, tables] of Object.entries(TREE_COUNTS)) for (const [table, columns] of Object.entries(tables)) {
      const changed = `INSERT INTO peep_tree VALUES ('${tree} counts') ON CONFLICT DO NOTHING;`;
      watch(table, "UPDATE", changed, "WHEN " + columns.map(name => `OLD.${name} IS NOT NEW.${name}`).join(" OR "));
      if (table === "syllabus_crosswalk") { watch(table, "INSERT", changed); watch(table, "DELETE", changed); }
    }
    // One past the most is a sign that there were more, as in trackSearch.
    const touch = (into, table, column, columns) => {
      const room = `(SELECT count(*) FROM ${into}) <= ${MOST_TOUCHED}`;
      const add = side => `INSERT INTO ${into} SELECT ${side}.${column} WHERE ${side}.${column} IS NOT NULL ON CONFLICT DO NOTHING;`;
      watch(table, "INSERT", add("NEW"), "WHEN " + room);
      watch(table, "DELETE", add("OLD"), "WHEN " + room);
      watch(table, "UPDATE", add("OLD") + add("NEW"), `WHEN ${room} AND (${columns.map(name => `OLD.${name} IS NOT NEW.${name}`).join(" OR ")})`);
    };
    touch("peep_tagged", "part_syllabus_tag", "question_id", ["question_id", "node_id", "review_state", "confidence"]);
    touch("peep_placed", "question", "paper_id", ["paper_id"]);
    touch("peep_placed", "paper_entry", "paper_id", ["paper_id", "edition_id", "exam_year", "series_code", "component_code", "variant_code"]);
  } catch (error) {
    console.warn("Peep tree changes not tracked: " + error.message);
    triggers = null;
  }
  return papers => {
    // A table made again during the save took its triggers with it.
    const whole = triggers != null && rows(db, "SELECT count(*) FROM sqlite_temp_schema WHERE type='trigger' AND name GLOB 'peep_tree_*'")[0][0] === triggers;
    if (!whole) return { trees: Object.keys(TREES), papers: { papers: null, points: null } };
    const found = new Set(rows(db, "SELECT name FROM temp.peep_tree").map(([name]) => name)), changed = new Set(Object.keys(TREES).filter(tree => found.has(tree)));
    const count = table => rows(db, `SELECT count(*) FROM temp.${table}`)[0][0], recorded = JSON.stringify(papers);
    if (count("peep_placed") > MOST_TOUCHED || rows(db, `SELECT 1 FROM temp.peep_placed
      WHERE id NOT IN (SELECT value FROM json_each(?)) LIMIT 1`, [recorded]).length) changed.add("papers");
    if (count("peep_tagged") > MOST_TOUCHED || rows(db, `SELECT 1 FROM temp.peep_tagged t LEFT JOIN main.question q ON q.id=t.id
      WHERE q.paper_id IS NULL OR q.paper_id NOT IN (SELECT value FROM json_each(?)) LIMIT 1`, [recorded]).length) changed.add("points");
    // A question that is gone is known by its paper, as one placed elsewhere.
    const placed = count("peep_placed") <= MOST_TOUCHED && [...new Set([...papers, ...rows(db, "SELECT id FROM temp.peep_placed").flat()])];
    const tagged = placed && count("peep_tagged") <= MOST_TOUCHED && [...new Set([...placed, ...rows(db, `SELECT DISTINCT q.paper_id FROM temp.peep_tagged t
      CROSS JOIN main.question q ON q.id=t.id WHERE q.paper_id IS NOT NULL`).flat()])];
    return { trees: [...changed], papers: { papers: !found.has("papers counts") && placed || null, points: !found.has("points counts") && tagged || null } };
  };
}

// Call before a save's first write. Afterwards append({ documents }) records
// what the save changed for those documents, and keep() that it changed nothing
// the list shows. A save that calls neither leaves the list out of date, and the
// next open reads the library instead. Neither can fail the save.
// repair: also check a slice of a search index that lost its mark. Only for the
// background saves of papers, so that no save a person waits for does it.
// checked: a longer slice that Hosted's server has compared (checkedStart).
// facts, list: the next pieces of each, which it has made (prepareFacts, prepareList).
// seconds: how long what waits to be read again may be judged further (whiskers/work.js).
// step(name, ms): told how long each part took, for the log of a save.
export function trackListing(db, { repair = false, checked, facts, list, seconds = repair ? 0.2 : 0, step } = {}) {
  let lapFrom = performance.now();
  const lap = name => {
    const now = performance.now();
    if (step && name) step(name, now - lapFrom);
    lapFrom = now;
  };
  const tracked = current(db);
  // A following paper can start from an earlier paper's private pages.
  // Native publication gives both the SAME final counter. Retire the earlier
  // stamp in this private copy before editing: if the delta cannot be written,
  // neither the earlier list nor its count may appear current after publication.
  if (tracked && tracked.change_counter === db.nextChangeCounter())
    db.run("DELETE FROM library_listing WHERE id=?", [STATE]);
  const count = trackQuestionTotal(db, tracked?.questions);
  const treesAfter = tracked && trackTrees(db);
  let factsAfter;
  try { factsAfter = tracked && trackFacts(db, tracked.facts, facts); }
  catch (error) {
    if (error.name === "LibraryChanged") throw error;
    console.warn("Peep question facts not tracked: " + error.message);
  }
  let updateSearch, start;
  try {
    start = tracked && checkedStart(db, tracked.search, checked);
    updateSearch = trackSearch(db, start ?? tracked?.search);
  }
  catch (error) {
    if (error.name === "LibraryChanged") throw error;
    console.warn("Peep search index not tracked: " + error.message);
  }
  lap("list before");
  const finish = (scope, noted) => {
    if (!tracked) return;
    lap();
    try {
      db.run("BEGIN IMMEDIATE");
      const delta = scope && readBank(db, scope);
      lap("list read");
      const changed = delta && { ...delta.scope };
      let pieces = tracked.save == null ? undefined : tracked.list;
      if (pieces) {
        db.run("SAVEPOINT list_update");
        try {
          const whole = piecesComplete(pieces), updated = updatePieces(db, pieces, { offered: list, delta, most: repair ? ADDITIONS : MOST_ADDITIONS });
          pieces = updated.list;
          if (delta && whole) changed.pieces = updated.pieces;
        } catch (error) {
          if (error.name === "LibraryChanged") throw error;
          db.run("ROLLBACK TO list_update");
          pieces = undefined;
          console.warn("Peep library list begun again: " + error.message);
        }
        db.run("RELEASE list_update");
      }
      if (piecesComplete(pieces)) { removeBase(db); if (repair) removeDeltas(db); }
      else if (delta && oldBase(db) != null) {
        db.run("INSERT INTO library_listing (part, value) VALUES ('delta', ?)", [serialise(delta)]);
        changed.delta = rows(db, "SELECT last_insert_rowid()")[0][0];
      }
      lap("list pieces");
      const total = count?.();
      lap("list count");
      let search;
      // An ambiguous replacement may also have silently removed an indexed
      // ID. Never carry the search stamp forward if count tracking failed.
      if (updateSearch && total != null) {
        db.run("SAVEPOINT search_update");
        try {
          search = updateSearch(delta);
          if (search && start) refreshSearch(db, checked.stale);
        }
        catch (error) {
          if (error.name === "LibraryChanged") throw error;
          db.run("ROLLBACK TO search_update");
          console.warn("Peep search index invalidated: " + error.message);
        }
        db.run("RELEASE search_update");
      }
      if (repair && !(search && start) && total != null && !search?.complete) search = repairSearch(db, search);
      lap("list search");
      let held;
      if (factsAfter) {
        db.run("SAVEPOINT facts_update");
        try { held = factsAfter(delta?.scope.papers ?? []); }
        catch (error) {
          if (error.name === "LibraryChanged") throw error;
          db.run("ROLLBACK TO facts_update");
          held = undefined;
          console.warn("Peep question facts not updated: " + error.message);
        }
        db.run("RELEASE facts_update");
      }
      lap("list facts");
      let work, places;
      const standings = new Map();
      db.run("SAVEPOINT work_update");
      try { work = updateWork(db, tracked.work, { documents: [...delta?.scope.documents ?? [], ...noted?.opinions ?? [], ...noted?.work ?? []], pieces, seconds, standings }); }
      catch (error) {
        if (error.name === "LibraryChanged") throw error;
        db.run("ROLLBACK TO work_update");
        standings.clear();
        console.warn("Peep updates are looked for again from the start: " + error.message);
      }
      db.run("RELEASE work_update");
      lap("list work");
      db.run("SAVEPOINT places_update");
      try {
        places = updatePlaces(db, tracked.places, { documents: delta?.scope.documents, papers: delta?.scope.papers, sources: delta?.documents, standings, pieces, seconds,
          ...(work && judgedAll(db, work) && { judge: ids => standingsOf(db, ids) }) });
      } catch (error) {
        if (error.name === "LibraryChanged") throw error;
        db.run("ROLLBACK TO places_update");
        console.warn("Peep coverage is counted again from the start: " + error.message);
      }
      db.run("RELEASE places_update");
      lap("list places");
      const { trees, papers: counted } = treesAfter(delta?.scope.papers ?? []);
      let shown;
      db.run("SAVEPOINT trees_update");
      // Filled last, so that what waits to be read is known as soon as before.
      try { shown = updateTrees(db, tracked.shown, counted, work && judgedAll(db, work) && places?.next === null ? seconds : 0); }
      catch (error) {
        if (error.name === "LibraryChanged") throw error;
        db.run("ROLLBACK TO trees_update");
        console.warn("Peep Explorer counts are made again from the start: " + error.message);
      }
      db.run("RELEASE trees_update");
      stamp(db, { questions: total, search, facts: held, list: pieces, save: tracked.save, work, places, shown }, { ...changed, ...noted, ...(trees.length && { trees }), ...(tracked.save == null && { from: unrecorded(tracked) }) });
      db.run("COMMIT");
      lap("list trees and stamp");
    } catch (error) {
      try { db.run("ROLLBACK"); } catch { /* No transaction was open. */ }
      console.warn("Peep library list not updated: " + error.message);
    }
  };
  return {
    append: scope => finish(scope),
    // noted: what else to record of the save ({ opinions } or { work }, for changedWork).
    keep: noted => finish(undefined, noted),
  };
}

const countQuestions = db => rows(db, "SELECT count(*) FROM question")[0][0];
// Store contents (a full readBank result) as the library's list.
export function saveListing(db, contents) {
  const state = current(db);
  db.run("BEGIN IMMEDIATE");
  const list = storePieces(db, contents);
  db.run("DELETE FROM library_listing WHERE part<>'state'");
  stamp(db, { ...state, questions: countQuestions(db), list }, {}, !state);
  db.run("COMMIT");
}

// A list for a library that has none that is current, its pieces to be made by
// later saves: for Hosted's importer, which never holds the whole list.
export function beginListing(db) {
  if (current(db) || !hasTable(db, "listing_save")) return false;
  db.run("BEGIN IMMEDIATE");
  removeBase(db);
  stamp(db, { questions: countQuestions(db) }, {}, true);
  db.run("COMMIT");
  return true;
}
