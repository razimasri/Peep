// The syllabuses a large library is opened with. The page holds only their
// questions and documents (library-worker.js open, only); the choice is kept in
// this browser for each library.
import { boardLabel, boardValue } from "./question-hierarchy.js";
import { pins, syllabusMark } from "./syllabus-marks.js";
import { button, element, syllabusLabel } from "./ui.js";

const storageKey = id => "peep:syllabuses:" + id;
// null: never chosen. { all: true }, or { only: [[board, code], …] }.
export function readChoice(id) {
  try {
    const kept = JSON.parse(localStorage.getItem(storageKey(id)));
    if (kept?.all === true) return { all: true };
    const only = Array.isArray(kept?.only) ? kept.only.filter(pair => Array.isArray(pair) && pair.length === 2 && pair.every(each => typeof each === "string")) : [];
    return only.length ? { only } : null;
  } catch { return null; }
}
export function writeChoice(id, choice) {
  try { localStorage.setItem(storageKey(id), JSON.stringify(choice)); } catch { /* it lasts for this page */ }
}
export const pairKey = ([board, code]) => JSON.stringify([board, code]);
export const markOf = ({ board, code, qualification }) => syllabusMark(boardValue(board, qualification), code);

// The syllabuses of a directory ([{ board, code, title, qualification, papers }])
// with tick boxes, by board, those picked and starred first. picked: a set of
// pairKey, kept up to date; changed: called after each tick; open: called with
// the pair whose name is chosen, or none for names that only tick.
// { nodes, narrow(text) }.
export function syllabusList(directory, picked, changed, open) {
  const rows = [], groups = new Map();
  const group = (key, name) => {
    if (!groups.has(key)) {
      const node = element("fieldset");
      node.append(element("legend", name));
      groups.set(key, node);
    }
    return groups.get(key);
  };
  const own = new Set(directory.filter(each => pins.has(markOf(each)) || picked.has(pairKey([each.board, each.code]))));
  const codes = new Intl.Collator(undefined, { numeric: true });
  for (const each of [...directory].sort((a, b) => own.has(b) - own.has(a) || a.board.localeCompare(b.board) || codes.compare(a.code, b.code))) {
    const pair = [each.board, each.code], key = pairKey(pair), name = syllabusLabel(each.board, each.code, each.title);
    const row = element(open ? "div" : "label", "", "syllabus-choice"), box = Object.assign(element("input"), { type: "checkbox", checked: picked.has(key) });
    box.onchange = () => { if (box.checked) picked.add(key); else picked.delete(key); changed(); };
    if (open) box.setAttribute("aria-label", "Tick " + name);
    row.append(box, " ", open ? button(name, () => open(pair)) : name, " ", element("span", `${each.papers.toLocaleString()} paper${each.papers === 1 ? "" : "s"}`, "muted"));
    rows.push({ row, text: `${name} ${each.board}`.toLocaleLowerCase() });
    (own.has(each) ? group("own", "Chosen and starred") : group(boardValue(each.board, each.qualification), boardLabel(each.board, each.qualification))).append(row);
  }
  return { nodes: [...groups.values()], narrow(text) {
    const words = text.trim().toLocaleLowerCase().split(/\s+/);
    for (const { row, text: own } of rows) row.hidden = !words.every(word => own.includes(word));
    for (const node of groups.values()) node.hidden = ![...node.querySelectorAll(".syllabus-choice")].some(row => !row.hidden);
  } };
}

// directory: [{ board, code, title, qualification, papers }]; chosen: pairs.
// Resolves to a choice as readChoice gives it, or null when cancelled.
export async function chooseSyllabuses(reading, chosen = []) {
  const dialog = document.getElementById("syllabuses-dialog"), list = document.getElementById("syllabuses-list");
  const find = document.getElementById("syllabuses-find"), open = document.getElementById("syllabuses-open");
  const all = document.getElementById("syllabuses-all");
  open.disabled = all.disabled = find.disabled = true;
  find.value = "";
  list.textContent = "Reading syllabuses…";
  open.textContent = "Open";
  const cancelled = new Promise(resolve => { dialog.onclose = () => resolve(null); });
  dialog.showModal();
  let directory;
  try { directory = await Promise.race([reading, cancelled]); }
  catch (error) { dialog.close(); throw error; }
  if (!directory || !dialog.open) return null;
  all.disabled = find.disabled = false;
  const picked = new Set(chosen.map(pairKey));
  const count = () => {
    open.disabled = !picked.size;
    open.textContent = picked.size > 1 ? `Open ${picked.size} syllabuses` : "Open";
  };
  const choices = syllabusList(directory, picked, count);
  list.replaceChildren(...choices.nodes);
  find.value = "";
  find.oninput = () => choices.narrow(find.value);
  count();
  return new Promise(resolve => {
    let result = null;
    open.onclick = () => { result = { only: [...picked].map(key => JSON.parse(key)) }; dialog.close(); };
    all.onclick = () => { result = { all: true }; dialog.close(); };
    dialog.onclose = () => resolve(result);
    find.focus();
  });
}

// The line that says what the page holds. all: everything, by choice.
export function showWorkingSet(host, only, all, directory, change) {
  host.hidden = !only && !all;
  if (host.hidden) return;
  const names = all && !only ? ["All syllabuses open"] : only.map(([board, code]) => {
    const known = directory?.find(each => each.board === board && each.code === code);
    return known ? syllabusLabel(board, code, known.title) : code;
  });
  const line = element("span", names.length > 2 ? `${names.length} syllabuses open` : names.join(", "), "muted");
  line.title = names.join("\n");
  host.replaceChildren(line, button("Syllabuses…", change));
}
