// Pinned and hidden syllabuses, kept in this browser for every library and
// shared by the explorer tree and the Syllabuses page. A syllabus is its board
// and code together, so two boards sharing a code stay apart; a board alone can
// be hidden. The board is the explorer's value (question-hierarchy.js).
// Hiding only tidies lists: hidden questions stay in every count and search.
const PINS_KEY = "peep:pinned-syllabi", HIDDEN_KEY = "peep:hidden-branches";
function savedKeys(name) {
  try { return new Set((JSON.parse(localStorage.getItem(name)) ?? []).filter((key) => typeof key === "string")); } catch { return new Set(); }
}
export const pins = savedKeys(PINS_KEY), hidden = savedKeys(HIDDEN_KEY);
export const syllabusMark = (board, code) => JSON.stringify([board ?? null, code]);
export const boardMark = (board) => JSON.stringify([board]);

function save() {
  try {
    localStorage.setItem(PINS_KEY, JSON.stringify([...pins]));
    localStorage.setItem(HIDDEN_KEY, JSON.stringify([...hidden]));
  } catch {}
}
// A pinned syllabus is never hidden: choosing one undoes the other.
function toggle(set, other, key) {
  if (!set.delete(key)) { set.add(key); other.delete(key); }
  save();
}
export const togglePin = (key) => toggle(pins, hidden, key);
export const toggleHidden = (key) => toggle(hidden, pins, key);
