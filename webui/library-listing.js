// The list a library opens with (readBank's result), stored in the library so
// that opening reads one record: the tables it is derived from lie scattered
// through the whole file. Derived data, never the source: it is used only while
// the file is exactly as the last writer of the list left it.
//
// library_listing rows: 'state' { reader, change_counter, questions?, search? }, 'base' (the whole
// list) and, in id order, one 'delta' per later save (a scoped read). Rows per
// paper would lie as scattered as the tables; a long tail of deltas is folded
// into the base by saveListing.
//
// The base is stored packed (gzip, as base64 text): a large library's list is
// hundreds of megabytes of JSON, and every page of it is a read when they lie
// scattered through the file. A base stored as plain JSON has the id PLAIN and
// is still read; a packed one never has, so readers from before packing find
// no base and read the library.
import { LIST_VERSION, mergeBank, mergeBanks, readBank } from "./browse-questions.js";
import { buildSearchBatch, checkedStart, refreshSearch, repairStart, searchCurrent, trackSearch } from "./question-search.js";
import { SEARCH_SCHEMA } from "./question-search-schema.js";
import { FACTS_VERSION, trackFacts } from "./question-facts.js";
import { gunzipSync, Gzip } from "./vendor/fflate-0.8.4/browser.js";

const STATE = 1;
export const PLAIN = 2;
const PIECE = 0x2000;
// A browser holds at most 2^29 characters in one string, which the list of some
// 300,000 questions reaches. It is written and read a part at a time; the bytes
// stored are those of the one JSON text.
const PART = 1 << 25, ELEMENTS = 2000;
function* jsonParts({ documents, questions, identities }) {
  const encoder = new TextEncoder();
  let before = "{";
  for (const [key, list] of Object.entries({ documents, questions, identities: [...identities] })) {
    before += JSON.stringify(key) + ":[";
    for (let at = 0; at < list.length; at += ELEMENTS) {
      yield encoder.encode(before + JSON.stringify(list.slice(at, at + ELEMENTS)).slice(1, -1));
      before = ",";
    }
    if (list.length) before = "";
    before += "],";
  }
  yield encoder.encode(before.slice(0, -1) + "}");
}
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
function pack(contents) {
  const packed = [], gzip = new Gzip({ level: 4 }, chunk => packed.push(chunk));
  for (const part of jsonParts(contents)) gzip.push(part);
  gzip.push(new Uint8Array(), true);
  const bytes = new Uint8Array(packed.reduce((sum, chunk) => sum + chunk.length, 0));
  let length = 0;
  for (const chunk of packed) { bytes.set(chunk, length); length += chunk.length; }
  const parts = [];
  // A multiple of three bytes at a time, so the pieces of base64 join up.
  for (let at = 0; at < bytes.length; at += PIECE * 3)
    parts.push(btoa(String.fromCharCode.apply(null, bytes.subarray(at, at + PIECE * 3))));
  return parts.join("");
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

// The base's id and the last id of the list's rows. A packed base is stored
// under an id above every row before it, so neither is ever used twice.
const extent = db => rows(db, `SELECT (SELECT id FROM library_listing WHERE part='base'),
  (SELECT max(id) FROM library_listing WHERE part IN ('base', 'delta'))`)[0];

// A persisted browser view needs stronger evidence than a live reader: a
// replacement bank can reuse counters and list row IDs. Trust only a token
// the current uninterrupted listing history still carries.
export function readSinceCache(db, cached, only, limit) {
  const { mark } = cached;
  const trail = current(db)?.cacheTrail;
  if (typeof mark?.cacheToken !== "string" || !Array.isArray(trail) || !trail.includes(mark.cacheToken)) return null;
  const changes = readSince(db, mark, limit);
  if (!changes) return null;
  const contents = mergeBank(withOnly(cached.contents, only), withOnly(changes, only));
  currentNames(db, contents);
  return contents;
}

// A place in the list's record of saves, for changedDocuments; null when the
// list does not account for every save.
export function listingMark(db) {
  const state = current(db);
  if (!state) return null;
  const [base, top] = extent(db);
  return { counter: db.changeCounter(), base, top, cacheToken: state.cacheTrail?.at(-1) };
}

// The documents saved since a mark, or null when that cannot be known: a
// writer that did not keep the list, a plain base (its ids are used again), or
// a list stored again with additions later than the mark folded into it. A
// list stored again straight after the mark changed no document: the mark holds.
function canReadSince(db, mark) {
  if (!mark || !current(db)) return null;
  if (db.changeCounter() === mark.counter) return true;
  const [base] = extent(db);
  if (base == null || base === PLAIN || mark.base == null || mark.base === PLAIN || mark.top == null) return null;
  return base === mark.base || base === mark.top + 1;
}

export function changedDocuments(db, mark) {
  if (!canReadSince(db, mark)) return null;
  if (db.changeCounter() === mark.counter) return [];
  return [...new Set(rows(db, "SELECT value FROM library_listing WHERE part='delta' AND id>? ORDER BY id", [mark.top])
    .flatMap(([value]) => JSON.parse(value).scope.documents))];
}

// What the saves since a mark changed, as one scoped read for mergeBank: the
// list's own record of each save, with nothing read from the library's tables,
// which lie scattered. null as for changedDocuments, or past `limit` saves,
// when the list read whole costs less.
export function readSince(db, mark, limit = Infinity) {
  if (!canReadSince(db, mark)) return null;
  const ids = rows(db, "SELECT id FROM library_listing WHERE part='delta' AND id>? ORDER BY id DESC", [mark.top]);
  if (ids.length > limit) return null;
  const pieces = ids.map(([id]) => JSON.parse(rows(db, "SELECT value FROM library_listing WHERE id=?", [id])[0][0]));
  const scope = name => [...new Set(pieces.flatMap(piece => piece.scope[name] ?? []))];
  const merged = mergeBanks(pieces, () => ({ documents: [], questions: [], identities: [] }));
  return { ...merged, scope: { documents: scope("documents"), papers: scope("papers"),
    vacated: scope("vacated").filter(key => !merged.identities.has(key)) } };
}

// The papers saved since a mark, when they account for all that changed in one
// of the Explorer's trees ("papers" or "points"); otherwise null. The token
// ties the mark to this library and to saves that all kept the list.
export function treeChanges(db, mark, tree) {
  const state = mark && current(db);
  if (!state || ![mark.counter, mark.base, mark.top].every(Number.isSafeInteger)) return null;
  if (typeof mark.cacheToken !== "string" || !state.cacheTrail?.includes(mark.cacheToken)) return null;
  if (!(state.trees?.[tree] <= mark.counter) || !canReadSince(db, mark)) return null;
  return [...new Set(rows(db, "SELECT value FROM library_listing WHERE part='delta' AND id>?", [mark.top])
    .flatMap(([value]) => JSON.parse(value).scope.papers))];
}

// { build, trail: the list's record of its saves } when the library's facts are all
// there and hold every save (question-facts.js); otherwise null. They leave out a
// question without a paper, so a library with one is read from its tables.
export function currentFacts(db) {
  const state = current(db);
  return state?.facts?.version === FACTS_VERSION && state.facts.next === null && state.cacheTrail?.length &&
    !rows(db, "SELECT 1 FROM question WHERE paper_id IS NULL LIMIT 1").length ? { build: state.facts.build, trail: state.cacheTrail } : null;
}

// Inside the transaction that ends a save: its commit advances the counter once.
// trees: for each of the Explorer's trees, the counter of the last save that
// changed more of it than its own papers (trackTrees). Without a trail no mark
// from before is trusted, so none is needed.
function stamp(db, questions, search, previousTrail, delta = false, trees = { papers: 0, points: 0 }, facts) {
  const trail = Array.isArray(previousTrail) ? previousTrail.slice(-60) : [];
  if (delta || !trail.length) trail.push(crypto.randomUUID());
  db.run("INSERT OR REPLACE INTO library_listing (id, part, value) VALUES (?, 'state', ?)",
    [STATE, JSON.stringify({ reader: LIST_VERSION, change_counter: db.nextChangeCounter(), questions, search, cacheTrail: trail, trees, facts })]);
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
    stamp(db, state.questions ?? questionTotal(db), search, undefined, false, undefined, state.facts);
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
    if (state) stamp(db, state.questions, undefined, undefined, false, undefined, state.facts);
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

// { contents, deltas, packed } when the library holds a current list, otherwise
// null. packed: false for a base stored as plain JSON, which saveListing packs.
// report: told { label, value, max } as each step starts. only: the chosen
// syllabuses, for a page that holds just those (keepOnly).
export function readListing(db, report, only) {
  if (!current(db)) return null;
  const base = rows(db, "SELECT id FROM library_listing WHERE part='base'")[0]?.[0];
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
  return { contents, deltas: deltas.length, packed: base !== PLAIN };
}

// The documents of the stored list as they are after every later save, without
// its questions; null when no list describes the library as it is now.
// inflate: (packed text, the bytes the documents end at) → the bytes from the
// start through those (the host's own gunzip, which can stop there).
export async function listedDocuments(db, inflate) {
  if (!current(db)) return null;
  const base = rows(db, "SELECT id FROM library_listing WHERE part='base'")[0]?.[0];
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
// Returns (papers recorded) → the state's `trees`. A save that could not be
// followed counts as changing both.
const TREES = {
  papers: ["syllabus", "syllabus_edition", "syllabus_component", "syllabus_edition_span"],
  points: ["syllabus", "syllabus_edition", "syllabus_node", "syllabus_crosswalk"],
};
const TREE_COLUMNS = { syllabus: ["awarding_body", "code", "title", "qualification"],
  syllabus_edition: ["syllabus_id", "first_exam_year", "last_exam_year"] };
const MOST_TOUCHED = 500;
function trackTrees(db, before) {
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
    const now = db.nextChangeCounter();
    // A table made again during the save took its triggers with it.
    const whole = triggers != null && rows(db, "SELECT count(*) FROM sqlite_temp_schema WHERE type='trigger' AND name GLOB 'peep_tree_*'")[0][0] === triggers;
    if (!whole) return { papers: now, points: now };
    const changed = new Set(rows(db, "SELECT name FROM temp.peep_tree").map(([name]) => name));
    const count = table => rows(db, `SELECT count(*) FROM temp.${table}`)[0][0], recorded = JSON.stringify(papers);
    if (count("peep_placed") > MOST_TOUCHED || rows(db, `SELECT 1 FROM temp.peep_placed
      WHERE id NOT IN (SELECT value FROM json_each(?)) LIMIT 1`, [recorded]).length) changed.add("papers");
    if (count("peep_tagged") > MOST_TOUCHED || rows(db, `SELECT 1 FROM temp.peep_tagged t LEFT JOIN main.question q ON q.id=t.id
      WHERE q.paper_id IS NULL OR q.paper_id NOT IN (SELECT value FROM json_each(?)) LIMIT 1`, [recorded]).length) changed.add("points");
    return Object.fromEntries(Object.keys(TREES).map(tree => [tree, changed.has(tree) ? now : before?.[tree] ?? now]));
  };
}

// Call before a save's first write. Afterwards append({ documents }) records
// what the save changed for those documents, and keep() that it changed nothing
// the list shows. A save that calls neither leaves the list out of date, and the
// next open reads the library instead. Neither can fail the save.
// repair: also check a slice of a search index that lost its mark. Only for the
// background saves of papers, so that no save a person waits for does it.
// checked: a longer slice that Hosted's server has compared (checkedStart).
// facts: the next pieces of the facts, which it has made (prepareFacts).
export function trackListing(db, { repair = false, checked, facts } = {}) {
  const tracked = current(db);
  // A following paper can start from an earlier paper's private pages.
  // Native publication gives both the SAME final counter. Retire the earlier
  // stamp in this private copy before editing: if the delta cannot be written,
  // neither the earlier list nor its count may appear current after publication.
  if (tracked && tracked.change_counter === db.nextChangeCounter())
    db.run("DELETE FROM library_listing WHERE id=?", [STATE]);
  const count = trackQuestionTotal(db, tracked?.questions);
  const treesAfter = tracked && trackTrees(db, tracked.trees);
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
  const finish = scope => {
    if (!tracked) return;
    try {
      db.run("BEGIN IMMEDIATE");
      const delta = scope && readBank(db, scope);
      if (delta) db.run("INSERT INTO library_listing (part, value) VALUES ('delta', ?)", [serialise(delta)]);
      const total = count?.();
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
      stamp(db, total, search, tracked.cacheTrail, Boolean(delta), treesAfter(delta?.scope.papers ?? []), held);
      db.run("COMMIT");
    } catch (error) {
      try { db.run("ROLLBACK"); } catch { /* No transaction was open. */ }
      console.warn("Peep library list not updated: " + error.message);
    }
  };
  return {
    append: finish,
    keep: () => finish(),
  };
}

// Store contents (a full readBank result) as the library's list.
export function saveListing(db, contents) {
  const { search, facts } = current(db) ?? {};
  const value = pack(contents);
  db.run("BEGIN IMMEDIATE");
  // Written before the list it replaces is removed, so that it does not take
  // that one's scattered pages: with few pages free, it lies in one run at the
  // end of the file. Its id is above PLAIN and every row it replaces.
  const [[id]] = rows(db, "SELECT max(coalesce(max(id), 0) + 1, ?) FROM library_listing", [PLAIN + 1]);
  db.run("INSERT INTO library_listing (id, part, value) VALUES (?, 'base', ?)", [id, value]);
  db.run("DELETE FROM library_listing WHERE id<>?", [id]);
  stamp(db, rows(db, "SELECT count(*) FROM question")[0][0], search, undefined, false, undefined, facts);
  db.run("COMMIT");
}
