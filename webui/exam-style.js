// Exam styles: how a rendered question's number, part labels, marks and answer
// space are set out. Styles are visual only. Wording, marks, figures and order
// stay as printed, so any question can be shown in either board's style.
import { element } from "./ui.js";

export const styles = { own: "Each board's own", cambridge: "Cambridge", ib: "IB" };
export const defaults = { style: "own", paper: "A4", margin: 18, text: 11, space: 1, newPage: false };
export const papers = { A4: [210, 297], Letter: [215.9, 279.4] };

// The style an item is set in: the exam's, or that of the question's own board.
export const styleOf = (settings, item) => settings.style !== "own" ? settings.style
  : item.question?.entries?.[0]?.paper?.[0] === "IB" ? "ib" : "cambridge";

// Drawn, circled or completed on the question itself: no writing lines.
const answeredInPlace = /(?:^|[.,;:]\s+)(?:on\s+(?:the|fig)|complete|draw|sketch|plot|label|shade|circle|tick|underline|join|mark|measure|use\s+the\s+grid)\b/i;
const longest = 20;

const own = (part, selector) => [...part.children].filter(node => node.matches(selector));
const lines = (count) => Array.from({ length: count }, () => element("div", "", "answer-line"));

// Printed answer rows at the end of a part. Plain dotted lines are replaced by
// the style's own; a row with a label or unit ("tension = … N") is kept. Plain
// lines may also stand before text that leads on to the next part: the answer
// space then goes there, before the returned `after`.
function printedAnswers(part) {
  const kept = [], plain = [...part.children].filter(node => node.matches(".question-answer-row") && !node.textContent.trim() && !node.querySelector(".question-answer-box, svg"));
  const after = plain.at(-1)?.nextElementSibling;
  if (after && !after.matches(".question-answer-row, .question-answer-marks, .part-marks")) {
    let node = after.previousElementSibling;
    while (node && plain.includes(node)) { const before = node.previousElementSibling; node.remove(); node = before; }
    return { rows: kept, after };
  }
  for (let node = part.lastElementChild; node;) {
    const before = node.previousElementSibling;
    if (node.matches(".part-marks")) { node = before; continue; }
    const row = node.matches(".question-answer-marks") ? node.firstElementChild : node;
    if (!row.matches(".question-answer-row") || row.querySelector(".question-answer-box")) break;
    if ([...row.querySelectorAll(".question-answer-label")].some(label => label.textContent.trim() || label.querySelector("svg"))) kept.unshift(row);
    row.remove();
    if (node !== row) node.remove();
    node = before;
  }
  return { rows: kept, after: null };
}

function stylePart(part, style, factor) {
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
  const { rows, after } = printedAnswers(part);
  marksNode.remove();
  const inPlace = !/\bworking space\b/i.test(words) && answeredInPlace.test(words) || (!rows.length && !words && own(part, ".question-table, .question-answer-row, .question-fill-paragraph").length > 0);
  const wanted = factor === 0 || (inPlace && factor <= 1) ? 0 : Math.max(1, Math.min(longest, Math.round((style === "ib" ? 2 * marks : rows.length ? 1.5 * marks + 1 : 1.5 * marks + .5) * factor)));
  const last = after ? after.previousElementSibling : part.lastElementChild;
  const place = (node) => { part.insertBefore(node, after); return node; };
  if (style === "ib") {
    // Marks stand to the right of the question's last line, above a ruled box.
    const host = last?.matches("p") ? last : place(element("p", "", "marks-only"));
    host.classList.add("marked-text");
    host.append(marksNode);
    if (!wanted && !rows.length) return;
    const box = element("div", "", "answer-space answer-box");
    box.append(...lines(wanted), ...rows);
    place(box);
    return;
  }
  // The marks end the last answer line.
  const space = element("div", "", "answer-space");
  if (rows.length) {
    for (let left = wanted; left > 0; left--) space.append(element("div", "", "answer-line answer-blank"));
  } else space.append(...lines(wanted));
  const end = rows.pop() ?? (wanted ? space.lastElementChild : null);
  space.append(...rows);
  const final = element("div", "", "answer-end");
  if (end) final.append(end);
  final.append(marksNode);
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

// Sets one freshly rendered question in a style.
export function styleQuestion(section, item, style, factor) {
  section.dataset.style = style;
  const parts = [...section.querySelectorAll(".question-part")];
  const marked = parts.filter(part => part.querySelector(":scope > .part-marks, :scope > .question-answer-marks > .part-marks")).length;
  for (const part of parts) stylePart(part, style, factor);
  glue(section);
  if (marked < 2 || !Number.isFinite(item.marks)) return;
  // Printed totals already in the text are not repeated.
  if (/\[(?:Maximum mark|Total)/i.test(section.textContent)) return;
  const total = element("p", style === "ib" ? `[Maximum mark: ${item.marks}]` : `[Total: ${item.marks}]`, "exam-total-marks");
  const entry = section.querySelector(".exam-preview-entry");
  style === "ib" ? entry.prepend(total) : entry.append(total);
}
