// The list a library opens with, in pieces (library-listing.js says whether it
// is current). They lie in listing_piece: kind 'documents' by 500 document IDs,
// 'questions' by 250 paper IDs, derived and never authoritative. Opening reads
// them all; a save writes only what it changed.
//
// A piece, and each later addition to it, is packed JSON: { ids: the documents
// or papers it covers, items: [as readBank gives them] }. An addition takes the
// place of all that earlier rows have of its IDs; one that was deleted is
// covered and has no item. Of a document's runs only the latest is kept. A
// question without a paper is in slot 0, which its whole piece alone gives.
import { readBank, readSources } from "./browse-questions.js";
import { rows } from "./question-rows.js";
import { gunzipSync, gzipSync, strFromU8, strToU8 } from "./vendor/fflate-0.8.4/browser.js";

// Bump for any change to how pieces are kept. What they hold follows LIST_VERSION.
const PIECES_VERSION = "pieces-v1";
const KINDS = {
  documents: { span: 500, table: "document", of: ({ id }) => id },
  questions: { span: 250, table: "paper", of: ({ paper }) => paper },
};
const ORDER = Object.keys(KINDS);

const slotOf = (kind, id) => Math.floor((id ?? 0) / KINDS[kind].span);
const pack = (value) => gzipSync(strToU8(JSON.stringify(value)), { level: 6 });
const unpack = (bytes) => JSON.parse(strFromU8(gunzipSync(bytes)));
const list = (values) => JSON.stringify([...values]);
const lastSlot = (db, kind) => slotOf(kind, rows(db, `SELECT max(id) FROM ${KINDS[kind].table}`)[0][0]);
const numberOf = (item) => item.id ?? Number(item.key.slice(6));
const sorted = (items) => items.sort((a, b) => numberOf(a) - numberOf(b));
const brief = (source) => {
  const latest = source.runs?.at(-1);
  if (!latest) return source;
  const { diagnostics, ...run } = latest;
  return { ...source, runs: [run] };
};

// state: what the library's list says of its pieces, { version, build, next }.
// next: [kind, slot] of the first piece not made yet, null when all are.
export const noPieces = () => ({ version: PIECES_VERSION, build: crypto.randomUUID(), next: [ORDER[0], 0] });
const known = (state) => state?.version === PIECES_VERSION;
export const piecesComplete = (state) => known(state) && state.next === null;
const made = ({ next }, kind, slot = Infinity) => next === null || ORDER.indexOf(kind) < ORDER.indexOf(next[0]) || kind === next[0] && slot < next[1];

function slotItems(db, kind, slot) {
  const { span, table } = KINDS[kind];
  const ids = rows(db, `SELECT id FROM ${table} WHERE id>=? AND id<?`, [slot * span, (slot + 1) * span]).map(([id]) => id);
  const items = kind === "documents" ? readSources(db, { documents: ids, selectedPapers: [] }).contents.documents.map(brief)
    : readBank(db, { documents: [], selectedPapers: ids, unplaced: slot === 0 }).questions;
  return { ids, items };
}

// The next pieces to make, read from the file as it is, for a save on that very
// file to store: { build, from, pieces: [[kind, slot, packed]], next }. Null when none are left.
export const nextList = (state) => known(state) ? state.next : null;
export function prepareList(db, state, { from = nextList(state), until = Infinity, most = 1, bytes = Infinity } = {}) {
  if (from === null) return null;
  const pieces = [];
  let next = from, size = 0;
  do {
    const [kind, slot] = next, value = pack(slotItems(db, kind, slot)), following = ORDER[ORDER.indexOf(kind) + 1];
    pieces.push([kind, slot, value]);
    size += value.length;
    next = slot < lastSlot(db, kind) ? [kind, slot + 1] : following ? [following, 0] : null;
  } while (next && pieces.length < most && size < bytes && performance.now() < until);
  return { build: state.build, from, pieces, next };
}

function store(db, kind, slot, whole, value) {
  db.insert("INSERT INTO listing_piece (kind, slot, whole, value) VALUES (?, ?, ?, ?)", [kind, slot, whole, value]);
  return rows(db, "SELECT last_insert_rowid()")[0][0];
}
// Made anew before the earlier rows go, so that the number of a row of the list
// is never given again while a record of its save can name it (readChanges).
function replace(db, kind, slot, value) {
  const id = store(db, kind, slot, 1, value);
  db.run("DELETE FROM listing_piece WHERE kind=? AND slot=? AND id<?", [kind, slot, id]);
}
const merged = (kind, pieces) => pieces.reduce((items, { ids, items: later }) => {
  const covered = new Set(ids);
  return items.filter((item) => !covered.has(KINDS[kind].of(item))).concat(later);
}, []);
const valuesOf = (db, ids) => rows(db, "SELECT value FROM listing_piece WHERE id IN (SELECT value FROM json_each(?)) ORDER BY id", [list(ids)]).map(([value]) => unpack(value));
const rowsOf = (db, kind, slot) => rows(db, "SELECT id FROM listing_piece WHERE kind=? AND slot=? ORDER BY id", [kind, slot]).map(([id]) => id);

// Inside a save: offered pieces (prepareList on this same file) are stored, and
// what the save changed (a scoped read) is added to the pieces made so far.
// most: the additions a piece may have before they are worked into it, at most
// one piece in a save. Returns { list: the new state, pieces: [[kind, slot, row]] }.
export function updatePieces(db, state, { offered, delta, most }) {
  const taken = offered?.build === state.build && list(offered.from) === list(state.next ?? []);
  if (taken) {
    state = { ...state, next: offered.next };
    for (const [kind, slot, value] of offered.pieces) {
      replace(db, kind, slot, value);
      if (made(state, kind)) db.run("DELETE FROM listing_piece WHERE kind=? AND slot>?", [kind, slot]);
    }
  }
  const pieces = [];
  let fullest;
  for (const kind of delta ? ORDER : []) {
    const { of } = KINDS[kind], changed = new Map();
    for (const id of delta.scope[kind === "documents" ? "documents" : "papers"]) {
      const slot = slotOf(kind, id);
      if (made(state, kind, slot)) (changed.get(slot) ?? changed.set(slot, { ids: [], items: [] }).get(slot)).ids.push(id);
    }
    const covered = new Set([...changed.values()].flatMap(({ ids }) => ids));
    for (const item of delta[kind]) if (covered.has(of(item))) changed.get(slotOf(kind, of(item))).items.push(kind === "documents" ? brief(item) : item);
    for (const [slot, value] of changed) {
      const held = rowsOf(db, kind, slot).length;
      // IDs past the last piece begin one of their own.
      pieces.push([kind, slot, store(db, kind, slot, held ? 0 : 1, pack(value))]);
      if (held > most && !(fullest?.held >= held)) fullest = { kind, slot, held };
    }
  }
  if (fullest) replace(db, fullest.kind, fullest.slot, pack({ items: merged(fullest.kind, valuesOf(db, rowsOf(db, fullest.kind, fullest.slot))) }));
  return { list: state, pieces };
}

// Every piece at once, from a full readBank result.
export function storePieces(db, contents) {
  for (const kind of ORDER) {
    const slots = Array.from({ length: lastSlot(db, kind) + 1 }, () => []);
    for (const item of contents[kind]) slots[slotOf(kind, KINDS[kind].of(item))].push(kind === "documents" ? brief(item) : item);
    for (const [slot, items] of slots.entries()) { replace(db, kind, slot, pack({ items })); slots[slot] = null; }
    db.run("DELETE FROM listing_piece WHERE kind=? AND slot>=?", [kind, slots.length]);
  }
  return { ...noPieces(), next: null };
}

// All the documents, or questions, in the order of their IDs; null while their
// pieces are still being made. keep: which to hold; the rest is let go piece by piece.
export function readPieces(db, state, kind, keep) {
  if (!known(state) || !made(state, kind)) return null;
  const slots = new Map(), found = [];
  for (const [slot, id] of rows(db, "SELECT slot, id FROM listing_piece WHERE kind=? ORDER BY slot, id", [kind])) (slots.get(slot) ?? slots.set(slot, []).get(slot)).push(id);
  for (const ids of slots.values()) for (const item of merged(kind, valuesOf(db, ids))) if (!keep || keep(item)) found.push(item);
  return sorted(found);
}

// These documents, or these papers' questions. recorded: the rows the saves that
// changed them wrote ([[kind, slot, row]]), which alone are read while all of a
// piece's are still there; undefined when a save's rows are not known.
export function readChanges(db, kind, ids, recorded) {
  const wanted = new Set(ids), found = [];
  for (const slot of new Set([...wanted].map((id) => slotOf(kind, id)))) {
    const held = rowsOf(db, kind, slot), named = recorded?.filter((each) => each[0] === kind && each[1] === slot).map(([, , id]) => id);
    const there = new Set(held), own = named?.length && named.every((id) => there.has(id));
    for (const item of merged(kind, valuesOf(db, own ? named : held))) if (wanted.has(KINDS[kind].of(item))) found.push(item);
  }
  return sorted(found);
}
