// The list a library opens with (readBank's result), stored in the library so
// that opening reads one record: the tables it is derived from lie scattered
// through the whole file. Derived data, never the source: it is used only while
// the file is exactly as the last writer of the list left it.
//
// library_listing rows: 'state' { reader, change_counter }, 'base' (the whole
// list) and, in id order, one 'delta' per later save (a scoped read). Rows per
// paper would lie as scattered as the tables; a long tail of deltas is folded
// into the base by saveListing.
import { LIST_VERSION, mergeBanks, readBank } from "./browse-questions.js";

const STATE = 1, BASE = 2;
const rows = (db, sql, params) => db.exec(sql, params)[0]?.values ?? [];
const serialise = ({ documents, questions, identities, scope }) =>
  JSON.stringify({ documents, questions, identities: [...identities], scope });

// Whether the stored list describes this file: written by this reader, and no
// change committed since, by anyone (Database.changeCounter).
function current(db) {
  const counter = db.changeCounter?.();
  if (counter == null || !rows(db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='library_listing'").length) return false;
  try {
    const state = JSON.parse(rows(db, "SELECT value FROM library_listing WHERE id=?", [STATE])[0]?.[0] ?? "null");
    return state?.reader === LIST_VERSION && state.change_counter === counter;
  } catch { return false; }
}

const lastDelta = db => rows(db, "SELECT id, value FROM library_listing WHERE part='delta' ORDER BY id DESC LIMIT 1")[0];

// A place in the list's record of saves, for changedDocuments; null when the
// list does not account for every save.
export function listingMark(db) {
  if (!current(db)) return null;
  const [id, value] = lastDelta(db) ?? [];
  return { counter: db.changeCounter(), id, value };
}

// The documents saved since a mark, or null when that cannot be known: a
// writer that did not keep the list, or the list was stored again, which
// removes the marked addition.
export function changedDocuments(db, mark) {
  if (!mark || !current(db)) return null;
  if (db.changeCounter() === mark.counter) return [];
  if (mark.id == null ||
      rows(db, "SELECT value FROM library_listing WHERE id=? AND part='delta'", [mark.id])[0]?.[0] !== mark.value) return null;
  return [...new Set(rows(db, "SELECT value FROM library_listing WHERE part='delta' AND id>? ORDER BY id", [mark.id])
    .flatMap(([value]) => JSON.parse(value).scope.documents))];
}

// Inside the transaction that ends a save: its commit advances the counter once.
function stamp(db) {
  db.run("INSERT OR REPLACE INTO library_listing (id, part, value) VALUES (?, 'state', ?)",
    [STATE, JSON.stringify({ reader: LIST_VERSION, change_counter: db.nextChangeCounter() })]);
}

// { contents, deltas } when the library holds a current list, otherwise null.
export function readListing(db) {
  if (!current(db)) return null;
  if (!rows(db, "SELECT 1 FROM library_listing WHERE id=?", [BASE]).length) return null;
  const read = id => {
    const piece = JSON.parse(rows(db, "SELECT value FROM library_listing WHERE id=?", [id])[0][0]);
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
  // The base is one long record whose pages are not in file order: read in large pieces.
  return { contents: mergeBanks(newestFirst(), () => db.scan(() => read(BASE))), deltas: deltas.length };
}

// Call before a save's first write. Afterwards append({ documents }) records
// what the save changed for those documents, and keep() that it changed nothing
// the list shows. A save that calls neither leaves the list out of date, and the
// next open reads the library instead. Neither can fail the save.
export function trackListing(db) {
  const tracked = current(db);
  const finish = add => {
    if (!tracked) return;
    try {
      db.run("BEGIN IMMEDIATE");
      add?.();
      stamp(db);
      db.run("COMMIT");
    } catch (error) {
      try { db.run("ROLLBACK"); } catch { /* No transaction was open. */ }
      console.warn("Peep library list not updated: " + error.message);
    }
  };
  return {
    append: scope => finish(() => db.run("INSERT INTO library_listing (part, value) VALUES ('delta', ?)", [serialise(readBank(db, scope))])),
    keep: () => finish(),
  };
}

// Store contents (a full readBank result) as the library's list.
export function saveListing(db, contents) {
  db.scan(() => {
    db.run("BEGIN IMMEDIATE");
    db.run("DELETE FROM library_listing");
    db.run("INSERT INTO library_listing (id, part, value) VALUES (?, 'base', ?)", [BASE, serialise(contents)]);
    stamp(db);
    db.run("COMMIT");
  });
}
