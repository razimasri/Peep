// Multiple-choice papers that head each question with a label word
// ("Question 3") instead of a bare number: English listening papers from 2024.
// Their options are three or four, each with a printed tick box, or one list
// of lettered statements (A–H) shared by several questions; a bold line above
// a question introduces the questions from there on, and marks are printed.
import { centre, union, within } from "./geometry.js";

const contains = (outer, inner) =>
  outer[0] <= inner[0] && outer[1] <= inner[1] && inner[2] <= outer[2] && inner[3] <= outer[3];
const text = (line) => line.spans.map((span) => span.decoded_text ?? span.text).join("").replace(/\s+/g, " ").trim();
const inked = (line) => line.spans.filter((span) => span.text.trim());
const byRow = (a, b) => a.bbox[1] - b.bbox[1] || a.bbox[0] - b.bbox[0];

// A label word and a number leading a line at the question margin, carrying on
// from the last question read. The marker keeps the printed words, which
// questionLines takes off the line, and names the number in `label`. Papers in
// other languages print their own word ("Vraag 3"): it counts when it stands
// alone on its line in bold, and `line` is then no part of the question.
export function labelledMarkers(lines, last) {
  const found = [];
  const leads = Object.values(lines).map((line) => ({ line, span: inked(line)[0] }))
    .filter(({ span }) => span && span.bbox[0] > 48 && span.bbox[0] < 53)
    .sort((a, b) => byRow(a.span, b.span));
  for (const { line, span } of leads) {
    const english = /^Question\s+([1-9]\d*)$/.exec(span.text.trim());
    const number = english?.[1] ?? (inked(line).every(({ flags }) => flags & 16) ? /^[\p{L}\p{M}\u200c\u200d]+ ([1-9]\d*)$/u.exec(text(line))?.[1] : null);
    if (Number(number) === last + found.length + 1) found.push(english ? { ...span, label: number } : { ...span, text: text(line), bbox: line.bbox, label: number, line });
  }
  // Arabic is set from the right: its bare number stands at the right margin.
  if (!found.length)
    for (const [span] of Object.values(lines).map(inked).filter(([span]) => span?.bbox[2] > 538 && span.bbox[2] < 556 && span.flags & 16)
      .sort(([a], [b]) => byRow(a, b))) {
      const number = /^[1-9]\d*$/.exec(span.text.trim())?.[0];
      if (Number(number) === last + found.length + 1) found.push({ ...span, label: number, mirrored: true });
    }
  return found;
}
// The option letters leading lines: A, B, C … without a gap. Three letters
// are a set of three, five a set to tick two of; anything else is left to the
// usual four.
const letterLeads = (lines) => lines.filter((line) => /^[A-Z]$/.test(inked(line)[0]?.text.trim() ?? "") && inked(line)[0].flags & 16);
const run = (letters) => {
  let count = 0;
  while (letters.has(String.fromCharCode(65 + count))) count++;
  return Array.from({ length: count }, (_, index) => String.fromCharCode(65 + index)).join("");
};
export function optionLabels(lines) {
  const labels = run(new Set(letterLeads(Object.values(lines)).map((line) => inked(line)[0].text.trim())));
  return [3, 5].includes(labels.length) ? labels : "ABCD";
}
// Shared material above the questions of a page: `introductions`, bold prose
// at the question margin directly above a question, and `options`, a column of
// three or more lettered statements above the first question.
export function labelledPage(lines, markers) {
  const all = Object.values(lines).sort(byRow), introductions = [];
  for (const marker of markers) {
    const own = [];
    let below = marker.bbox;
    for (const line of all.filter((line) => line.bbox[3] <= marker.bbox[1] + 1).reverse()) {
      if (Math.abs(line.bbox[0] - marker.bbox[0]) > 3 || below[1] - line.bbox[3] > line.bbox[3] - line.bbox[1] ||
        !inked(line).every((span) => span.flags & 16)) break;
      own.unshift(line);
      below = line.bbox;
    }
    if ((own.map(text).join(" ").match(/\p{L}+/gu) ?? []).length >= 3)
      introductions.push({ role: "introduction", line: own[0], lines: own });
  }
  const above = all.filter((line) => line.bbox[3] <= markers[0].bbox[1]),
    letters = letterLeads(above),
    column = letters.filter((line) => Math.abs(line.bbox[0] - letters[0].bbox[0]) <= 3),
    labels = run(new Set(column.map((line) => inked(line)[0].text.trim())));
  let options = null;
  if (labels.length >= 3 && labels.length === column.length && column.every((line, index) => inked(line)[0].text.trim() === labels[index]))
    options = { role: "options", line: column[0], labels, lines: above.filter((line) => line.bbox[3] > column[0].bbox[1] + 1) };
  return { introductions, options: options ?? listBelow(all, markers.at(-1)) };
}
// A list of five or more lettered statements printed below the questions that
// share it, with the bold heading above it. No single question has that many.
function listBelow(all, last) {
  const letters = letterLeads(all.filter((line) => line.bbox[1] >= last.bbox[3])),
    labels = run(new Set(letters.map((line) => inked(line)[0].text.trim())));
  if (labels.length < 5 || labels.length !== letters.length ||
    !letters.every((line, index) => inked(line)[0].text.trim() === labels[index] && Math.abs(inked(line)[0].bbox[0] - inked(letters[0])[0].bbox[0]) <= 3)) return null;
  const above = all.filter((line) => line.bbox[1] >= last.bbox[3] && line.bbox[3] <= letters[0].bbox[1] + 1).at(-1),
    first = above && inked(above).every((span) => span.flags & 16) ? above : letters[0];
  return { role: "options", below: true, line: first, labels, lines: all.filter((line) => line.bbox[1] >= first.bbox[1] - 1) };
}
// What only answers the question on paper: a mark, a question or section
// total, a dotted answer line, and a pause in the recording. The mark is returned for the question.
export function answerFurniture(lines) {
  const kept = {};
  let marks = null;
  for (const [id, line] of Object.entries(lines)) {
    const value = text(line), mark = /^[[\]](\d+)[[\]]$/.exec(value)?.[1];
    if (mark) marks = Number(mark);
    else if (!/^(?:\[Total:?\s*\d+\]|\[\p{Script=Arabic}+(?::\s*\d+)?\]|\p{Cc}+)$/iu.test(value) && !/^[.…\s]{4,}$/.test(value)) kept[id] = line;
  }
  return { lines: kept, marks };
}
// Empty stroked squares of one size, 8–30 pt across, one for every option
// letter: on the letter's row, or directly beneath it. Returned only when each
// letter has its own, so a square drawn inside a picture is never one.
// mirrored: a page set from the right has the square left of its letter.
export function tickBoxes(drawings, lines, markers, mirrored = false) {
  const square = ([x0, y0, x1, y1]) => Math.min(x1 - x0, y1 - y0) >= 8 && Math.max(x1 - x0, y1 - y0) <= 30 &&
    Math.abs(x1 - x0 - y1 + y0) <= 0.15 * Math.max(x1 - x0, y1 - y0);
  const squares = [...drawings.filter(({ type, items }) => type === "s" && items.length === 1 && items[0][0] === "re").map((path) => ({ bbox: path.bbox, paths: [path] })),
    ...fourSides(drawings)].filter(({ bbox }) => square(bbox) && !Object.values(lines).some((line) => /[^\s\p{Cc}]/u.test(text(line)) && within(bbox, line.bbox)));
  const found = [];
  for (const [, letter] of Object.values(markers)) {
    const [x, y] = centre(letter), height = letter[3] - letter[1];
    const own = squares.filter(({ bbox }) =>
      ((mirrored ? bbox[2] <= letter[0] : bbox[0] >= letter[2]) && bbox[1] <= y && y <= bbox[3]) ||
      (bbox[0] <= x && x <= bbox[2] && bbox[1] >= letter[3] - 1 && bbox[1] - letter[3] <= 2 * height));
    if (own.length !== 1 || found.includes(own[0])) return [];
    found.push(own[0]);
  }
  const widths = found.map(({ bbox }) => bbox[2] - bbox[0]);
  return Math.max(...widths) - Math.min(...widths) <= 1 ? found.flatMap(({ paths }) => paths) : [];
}
// Squares ruled as four separate lines: a top, with the two sides and the
// bottom that meet its ends.
function fourSides(drawings) {
  const rules = drawings.filter(({ type, items, bbox }) => type === "s" && items.length === 1 && items[0][0] === "l" &&
    Math.max(bbox[2] - bbox[0], bbox[3] - bbox[1]) <= 30);
  const near = (a, b) => Math.abs(a - b) <= 1.5;
  const flat = rules.filter(({ bbox }) => bbox[3] - bbox[1] <= 1), upright = rules.filter(({ bbox }) => bbox[2] - bbox[0] <= 1);
  return flat.flatMap((top) => {
    const [x0, y0, x1] = top.bbox, side = (x) => upright.find(({ bbox }) => near(bbox[0], x) && near(bbox[1], y0));
    const left = side(x0), right = side(x1), bottom = left && right && flat.find(({ bbox }) => near(bbox[0], x0) && near(bbox[2], x1) && near(bbox[1], left.bbox[3]) && bbox[1] > y0 + 5);
    return bottom ? [{ bbox: [x0, y0, x1, bottom.bbox[3]], paths: [top, left, right, bottom] }] : [];
  });
}
// Picture options: one ruled frame of one size standing directly above each
// option letter. Everything drawn, painted or lettered inside a frame is that
// option's picture, whatever its own bounds (a drawing may touch the frame,
// run under it, or join its neighbour). Null unless every letter has one.
export function framedPictures(drawings, markers) {
  const frames = drawings.filter(({ type, items, bbox }) => type === "s" && items.length === 1 && items[0][0] === "re" &&
    Math.min(bbox[2] - bbox[0], bbox[3] - bbox[1]) > 30);
  const pictures = [];
  for (const [choice, [, letter]] of Object.entries(markers)) {
    const x = centre(letter)[0], height = letter[3] - letter[1];
    const own = frames.filter(({ bbox }) => bbox[0] <= x && x <= bbox[2] && bbox[3] <= letter[1] + 1 && letter[1] - bbox[3] <= 2 * height)
      .sort((a, b) => (b.bbox[2] - b.bbox[0]) * (b.bbox[3] - b.bbox[1]) - (a.bbox[2] - a.bbox[0]) * (a.bbox[3] - a.bbox[1]))[0];
    if (!own) return null;
    const pad = (own.width ?? 0) / 2 + 0.75, [x0, y0, x1, y1] = own.bbox;
    pictures.push({ choice, frame: own.bbox, box: [x0 - pad, y0 - pad, x1 + pad, y1 + pad] });
  }
  const spread = (axis) => {
    const sizes = pictures.map(({ frame }) => frame[axis + 2] - frame[axis]);
    return Math.max(...sizes) - Math.min(...sizes);
  };
  return pictures.length && spread(0) <= 2 && spread(1) <= 2 ? pictures : null;
}
// What is not a picture's: drawings touching no frame, neither directly nor
// through other drawings. A picture's own drawing often runs on past its frame,
// where the page hides it, so what continues out of a frame stays the picture's.
export function outsidePictures(drawings, pictures) {
  const box = (drawing) => drawing.visibleBox ?? drawing.bbox;
  const touches = (a, b) => a[0] <= b[2] + 1 && b[0] <= a[2] + 1 && a[1] <= b[3] + 1 && b[1] <= a[3] + 1;
  let reached = pictures.map((picture) => picture.box), left = drawings;
  while (reached.length) {
    const next = left.filter((drawing) => reached.some((other) => touches(other, box(drawing))));
    left = left.filter((drawing) => !next.includes(drawing));
    reached = next.map(box).filter((own) => !pictures.some((picture) => contains(picture.box, own)));
  }
  return left;
}
// The picture printed with a section's instructions, above its first question
// (top: where that question, or what introduces it, starts): the drawings
// there, when they are more than a rule or a mark.
export function sectionPicture(drawings, images, heading, top) {
  const own = [...drawings, ...images].filter(({ bbox }) => bbox[1] >= heading[3] && bbox[3] <= top);
  if (!own.length) return null;
  const box = union(own.map(({ bbox }) => bbox));
  return Math.min(box[2] - box[0], box[3] - box[1]) > 30
    ? { role: "picture", line: { bbox: box, spans: [] }, lines: [], box: [box[0] - 1.25, box[1] - 1.25, box[2] + 1.25, box[3] + 1.25] }
    : null;
}
// The frames ruled round a list's statements: lines and rectangles only.
export const isFrame = ({ type, items, bbox }) => type === "s" &&
  (items.every((item) => item[0] === "re") || Math.min(bbox[2] - bbox[0], bbox[3] - bbox[1]) <= 2);
