// Cambridge essay papers that print "Either" and "Or" in the question margin
// (Literature in English): the question's number stands after the word, on the
// same row ("Either 1", "Or 1(b)") or alone on the row below it, and the set
// text two questions share is a centred title over "Either". The words and
// titles are marked on the page's lines here; WrittenLayout reads the marks.
import { centre, union } from "./geometry.js";
const word = /^(Either|Or)(?=\s|$)\s*/;
const number = /^([1-9]\d?)\s*(\(([a-z])\))?(?=\s|\(|$)/;
const bold = (line) => line.spans.some((span) => /^(?:Either|Or)\b/.test(span.text.trim()) && (span.flags & 16 || /bold/i.test(span.font ?? "")));

// "CONTENTS" over the set texts with their questions and pages is no question's.
export const contentsPage = (lines, width) =>
  Object.values(lines).some((line) => line.text.trim() === "CONTENTS" && line.bbox[1] < 100 && Math.abs(centre(line.bbox)[0] - width / 2) < 30);

// `state.active` is set by the first page that prints the words and holds for
// the rest of the paper: a number at the margin of a printed passage then opens
// nothing.
export function choiceLines(lines, width, state) {
  const entries = Object.entries(lines).filter(([, line]) => line.text.trim());
  const marks = new Map(), words = [];
  for (const [key, line] of entries) {
    const match = line.text.trim().match(word);
    if (!match || line.bbox[0] < 47 || line.bbox[0] > 62 || !bold(line)) continue;
    const middle = centre(line.bbox)[1], height = line.bbox[3] - line.bbox[1];
    let at = [key, line], found = line.text.trim().slice(match[0].length).match(number);
    if (!found && line.text.trim() === match[1]) {
      // The number beside the word, else at the margin of the next row.
      const after = entries.filter(([, other]) => other !== line && number.test(other.text.trim()));
      at = after.find(([, other]) => Math.abs(centre(other.bbox)[1] - middle) < height / 3 && other.bbox[0] > line.bbox[2] && other.bbox[0] < 112) ??
        after.find(([, other]) => Math.abs(other.bbox[0] - line.bbox[0]) < 4 && other.bbox[1] >= line.bbox[1] + height / 2 && other.bbox[1] < line.bbox[3] + height * 1.5);
      found = at?.[1].text.trim().match(number);
    }
    if (!found) continue;
    if (at[0] !== key) marks.set(key, { choice: { drop: true } });
    marks.set(at[0], { choice: { word: match[1], number: found[1], part: found[3] ?? null, label: found[1] + (found[2] ?? "") } });
    words.push([match[1], line]);
  }
  if (words.length) state.active = true;
  if (!state.active) return lines;
  for (const [either, line] of words) {
    if (either !== "Either") continue;
    // The centred rows over "Either", nearest first: the set text is the last
    // of them that is no sentence and no section's name.
    const above = entries.map(([key, other]) => ({ key, line: other }))
      .filter(({ line: other }) => other.bbox[1] >= 48 && other.bbox[3] <= line.bbox[1] + 4)
      .sort((a, b) => b.line.bbox[1] - a.line.bbox[1]);
    let edge = line.bbox[1];
    const rows = [];
    for (const item of above) {
      const box = item.line.bbox, row = rows.at(-1);
      if (row && Math.abs(box[1] - row.box[1]) < 4) {
        row.items.push(item);
        row.box = union([row.box, box]);
        continue;
      }
      if (row && Math.abs(centre(row.box)[0] - width / 2) >= width * 0.05) break;
      if (edge - box[3] > (box[3] - box[1]) * 2) break;
      rows.push({ box: [...box], items: [item] });
      edge = box[1];
    }
    const title = rows.find(({ box, items }) => {
      const text = items.map(({ line: other }) => other.text.trim()).join(" ");
      return Math.abs(centre(box)[0] - width / 2) < width * 0.05 && box[0] > 80 && !/[.?!]$/.test(text) && !/^section\b/i.test(text);
    });
    if (!title) continue;
    const items = title.items.sort((a, b) => a.line.bbox[0] - b.line.bbox[0]);
    const group = { text: items.map(({ line: other }) => other.text.trim()).join(" ").replace(/\s+/g, " "), last: Infinity };
    for (const { key } of items) marks.set(key, { textGroup: group });
  }
  return Object.fromEntries(Object.entries(lines).map(([key, line]) =>
    [key, marks.has(key) ? { ...line, ...marks.get(key) } : { ...line, bare: true }]));
}
