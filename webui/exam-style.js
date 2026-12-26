// Exam styles: how a rendered question's number, part labels, marks and answer
// space are set out. Styles are visual only. Wording, marks, figures and order
// stay as printed, so any question can be shown in either board's style.
import { element } from "./ui.js";

export const styles = { own: "Each board's own", cambridge: "Cambridge", ib: "IB" };
export const defaults = { style: "own", basis: "printed", paper: "A4", margin: 18, text: 11, space: 1, newPage: false,
  reading: "standard", fields: [], time: "", instructions: "", boundaries: true };
// Lines a student fills in at the top of the paper.
export const fields = { name: "Name", class: "Class", date: "Date", mark: "Mark" };
export const papers = { A4: [210, 297], Letter: [215.9, 279.4] };

// The style an item is set in: the exam's, or that of the question's own board.
export const styleOf = (settings, item) => settings.style !== "own" ? settings.style
  : item.question?.entries?.[0]?.paper?.[0] === "IB" ? "ib" : "cambridge";

// Drawn, circled or completed on the question itself: no writing lines.
const answeredInPlace = /(?:^|[.,;:]\s+)(?:on\s+(?:the|fig)|complete|draw|sketch|plot|label|shade|circle|tick|underline|join|mark|measure|use\s+the\s+grid)\b/i;
// Worked out in steps, or answered after "energy =": the student needs room to
// show the working, whatever the original left.
const workedOut = /(?:^|[.,;:]\s+)(?:calculate|determine|work\s+out|show\s+that|estimate)\b/i, answerAfter = /^[^.?!]{1,70}=/;
const workingLines = (marks) => marks + 2;
const longest = 20, longestPrinted = 60;
// Height of a line in each style, in mm (exam-preview.css).
const pitch = { cambridge: 8.5, ib: 7.6 };

const own = (part, selector) => [...part.children].filter(node => node.matches(selector));
const lines = (count) => Array.from({ length: count }, () => element("div", "", "answer-line"));

// Printed answer rows at the end of a part. Plain dotted lines are replaced by
// the style's own; a row with a label or unit ("tension = … N") is kept. Plain
// lines may also stand before text that leads on to the next part: the answer
// space then goes there, before the returned `after`.
function printedAnswers(part) {
  const kept = [], all = [], plain = [...part.children].filter(node => node.matches(".question-answer-row") && !node.textContent.trim() && !node.querySelector(".question-answer-box, svg"));
  const after = plain.at(-1)?.nextElementSibling;
  if (after && !after.matches(".question-answer-row, .question-answer-marks, .part-marks")) {
    let node = after.previousElementSibling;
    while (node && plain.includes(node)) { const before = node.previousElementSibling; node.remove(); node = before; }
    return { rows: kept, all, after };
  }
  for (let node = part.lastElementChild; node;) {
    const before = node.previousElementSibling;
    if (node.matches(".part-marks")) { node = before; continue; }
    const row = node.matches(".question-answer-marks") ? node.firstElementChild : node;
    if (!row.matches(".question-answer-row") || row.querySelector(".question-answer-box")) break;
    if ([...row.querySelectorAll(".question-answer-label")].some(label => label.textContent.trim() || label.querySelector("svg"))) kept.unshift(row);
    all.unshift(row);
    row.remove();
    if (node !== row) node.remove();
    node = before;
  }
  return { rows: kept, all, after: null };
}

// printed: the room the original left, { lines, blank, final }, or null to
// estimate it from the marks and the wording.
function stylePart(part, style, factor, printed) {
  const marksNode = part.querySelector(":scope > .part-marks, :scope > .question-answer-marks > .part-marks");
  const marks = marksNode && Number(marksNode.textContent.replace(/\D/g, ""));
  if (own(part, ".choice-list").length) { marksNode?.remove(); return; }
  if (marksNode == null) return;
  if (own(part, ".question-part").length) {
    // The subparts carry the marks; a sum beside them would be counted twice.
    if (part.querySelector(".question-part .part-marks, .question-part .marked-text")) marksNode.remove();
    return;
  }
  const words = own(part, "p").map(node => node.textContent.trim()).join(" ");
  const { rows, all, after } = printedAnswers(part);
  marksNode.remove();
  if (printed?.final && !rows.length) {
    const row = element("div", "", "question-answer-row");
    row.append(element("span", "", "question-answer-line"));
    rows.push(row);
  }
  const inPlace = !/\bworking space\b/i.test(words) && answeredInPlace.test(words) || (!rows.length && !words && own(part, ".question-table, .question-answer-row, .question-fill-paragraph").length > 0);
  // Open working is kept open in Cambridge style and ruled in an IB box.
  const open = printed && Math.round(printed.blank / pitch[style]);
  const given = printed ? Math.min(longestPrinted, Math.round((printed.lines + open) * factor)) : factor === 0 || (inPlace && factor <= 1) ? 0 : Math.max(1, Math.min(longest, Math.round((style === "ib" ? 2 * marks : rows.length ? 1.5 * marks + 1 : 1.5 * marks + .5) * factor)));
  // "gain in energy = … J" set as a sentence: its working goes above it.
  const ending = !after && !rows.length && part.lastElementChild?.matches(".question-fill-paragraph") && answerAfter.test(part.lastElementChild.textContent.trim()) ? part.lastElementChild : null;
  const working = marks > 0 && workedOut.test(words) && (rows.length > 0 || ending) ? Math.round(workingLines(marks) * factor) : 0;
  // "Reason 1 …" with lines of its own below: a set answer keeps its order.
  const set = rows.length > 0 && all.indexOf(rows[0]) < all.findLastIndex(row => !rows.includes(row));
  const setRows = () => {
    const nodes = Array.from({ length: Math.round((open ?? 0) * factor) }, () => element("div", "", style === "ib" ? "answer-line" : "answer-line answer-blank"));
    for (let at = 0; at < all.length;) {
      if (rows.includes(all[at])) { nodes.push(all[at++]); continue; }
      let run = 0;
      while (at < all.length && !rows.includes(all[at])) { run++; at++; }
      nodes.push(...lines(Math.round(run * factor)));
    }
    return nodes;
  };
  const wanted = Math.max(given, working);
  const last = after ? after.previousElementSibling : part.lastElementChild;
  const place = (node) => { part.insertBefore(node, after); return node; };
  if (style === "ib") {
    // Marks stand to the right of the question's last line, above a ruled box.
    // A table or figure that ends the part keeps them on the wording before it.
    let text = last;
    while (text && !text.matches("p")) text = text.previousElementSibling;
    const host = text ?? place(element("p", "", "marks-only"));
    host.classList.add("marked-text");
    host.append(marksNode);
    if (!wanted && !rows.length) return;
    const box = element("div", "", "answer-space answer-box");
    if (set) box.classList.add("answer-set");
    box.append(...set ? setRows() : [...lines(wanted), ...rows]);
    place(box);
    return;
  }
  // The marks end the last answer line.
  const space = element("div", "", "answer-space");
  if (set) {
    space.classList.add("answer-set");
    space.append(...setRows());
    const final = element("div", "", "answer-end");
    final.append(space.lastElementChild, marksNode);
    space.append(final);
    place(space);
    return;
  }
  space.dataset.marks = marks;
  if (working) space.dataset.working = "";
  const ruled = lines(wanted);
  const blank = working && wanted > given ? wanted - (printed ? Math.min(given, Math.round(printed.lines * factor)) : 0) : printed ? Math.round(wanted * open / Math.max(1, printed.lines + open)) : rows.length ? wanted : 0;
  for (const line of ruled.slice(0, blank)) line.classList.add("answer-blank");
  space.append(...ruled);
  const end = rows.pop() ?? (wanted > blank ? space.lastElementChild : null);
  space.append(...rows);
  const final = element("div", "", "answer-end");
  if (end) final.append(end);
  final.append(marksNode);
  if (ending && wanted) {
    space.replaceChildren(...ruled.map(line => { line.classList.add("answer-blank"); return line; }));
    ending.before(space);
    ending.classList.add("marked-text");
    ending.append(marksNode);
    return;
  }
  if (!end && last?.matches("p")) { last.classList.add("marked-text"); last.append(marksNode); return; }
  space.append(final);
  place(space);
}

// A number and its unit stay on one line, as do "Fig. 2.1" and "Question 4".
const units = "(?:°|%|[munkMGTpcdµμ]?(?:m|s|g|A|V|W|J|N|C|F|K|Hz|Pa|T|Wb|Ω|mol|eV|l|L)|min|h|kg|cm|mm|km|years?|marks?|hours?|minutes?|seconds?)";
const glued = [[new RegExp(`(\\d) (?=${units}(?![\\p{L}\\d]))`, "gu"), "$1\u00a0"], [/\b(Figs?\.?|Table|Question|Part|Text|Source|page|line|lines) (?=[\dA-Z(])/g, "$1\u00a0"], [/([$£€]) (?=\d)/g, "$1\u00a0"]];
function glue(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.parentElement.closest("svg, .math, pre, code")) continue;
    let text = node.data;
    for (const [pattern, next] of glued) text = text.replace(pattern, next);
    if (text !== node.data) node.data = text;
  }
}

const marksOf = (part) => Number(part.querySelector(":scope > .part-marks, :scope > .question-answer-marks > .part-marks")?.textContent.replace(/\D/g, "")) || 0;

// IB mathematics prints one box under all the parts. Cambridge style answers
// each part where it stands, so the box's lines are shared out by marks.
function shareBox(parts, spaces) {
  let waiting = [];
  for (const part of parts.filter(marksOf)) {
    const space = spaces.get(part);
    if (!space || space.blank || space.final || part.querySelector(".question-answer-label")) { waiting = []; continue; }
    if (!space.lines) { if (!answeredInPlace.test(part.textContent)) waiting.push(part); continue; }
    if (waiting.length && space.lines >= 6) {
      const group = [...waiting, part], total = group.reduce((sum, each) => sum + marksOf(each), 0);
      for (const each of group) spaces.set(each, { ...space, lines: Math.max(2, Math.round(space.lines * marksOf(each) / total)) });
    }
    waiting = [];
  }
}

// Sets one freshly rendered question in a style.
export function styleQuestion(section, item, style, factor, basis) {
  section.dataset.style = style;
  const parts = [...section.querySelectorAll(".question-part")];
  const marked = parts.filter(part => part.querySelector(":scope > .part-marks, :scope > .question-answer-marks > .part-marks")).length;
  const spaces = new Map(parts.map(part => [part, basis === "printed" && part.dataset.space ? JSON.parse(part.dataset.space) : null]));
  if (style === "cambridge") shareBox(parts, spaces);
  for (const part of parts) stylePart(part, style, factor, spaces.get(part));
  glue(section);
  if (marked < 2 || !Number.isFinite(item.marks)) return;
  // Printed totals already in the text are not repeated.
  if (/\[(?:Maximum mark|Total)/i.test(section.textContent)) return;
  const total = element("p", style === "ib" ? `[Maximum mark: ${item.marks}]` : `[Total: ${item.marks}]`, "exam-total-marks");
  const entry = section.querySelector(".exam-preview-entry");
  style === "ib" ? entry.prepend(total) : entry.append(total);
}
