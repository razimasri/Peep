// Sections of a multiple-choice paper. A "Section B" heading above a page's
// first question opens a section; its instructions apply to every question
// until the next heading. Multiple-completion sections print a response key
// (A "1, 2 and 3 only are correct", B …): there the key defines each question's
// choices A–D, which are not printed per question. Pages that repeat the key
// as a reminder add nothing.
import { union } from "./geometry.js";

const text = (line) =>
  line.spans
    .map((span) => span.decoded_text ?? span.text)
    .join("")
    .replace(/\s+/g, " ")
    .trim();

// The key grid: a row of the four letters A–D alone, and below each letter
// its cell lines (by nearest column), down to the next full-width line.
function responseKey(lines) {
  const letters = lines.filter((line) => /^[A-D]$/.test(text(line)));
  const row = letters.filter((line) => letters.filter((other) => Math.abs(other.bbox[1] - line.bbox[1]) < 3).length === 4);
  if (row.length !== 4) return null;
  const header = row.sort((a, b) => a.bbox[0] - b.bbox[0]),
    top = Math.max(...header.map((line) => line.bbox[3])),
    centres = header.map((line) => (line.bbox[0] + line.bbox[2]) / 2),
    pitch = (centres[3] - centres[0]) / 3,
    cells = header.map(() => []);
  const below = lines
    .filter((line) => line.bbox[1] >= top - 1)
    .sort((a, b) => a.bbox[1] - b.bbox[1] || a.bbox[0] - b.bbox[0]);
  let bottom = top;
  for (const line of below) {
    const centre = (line.bbox[0] + line.bbox[2]) / 2,
      column = centres.reduce((best, x, index) => (Math.abs(x - centre) < Math.abs(centres[best] - centre) ? index : best), 0);
    // A line wider than a column, or far from every column, ends the grid.
    if (line.bbox[2] - line.bbox[0] > pitch || Math.abs(centres[column] - centre) > pitch / 2) break;
    if (line.bbox[1] - bottom > 20) break;
    cells[column].push(line);
    bottom = Math.max(bottom, line.bbox[3]);
  }
  if (cells.some((cell) => !cell.length)) return null;
  return {
    choices: header.map((line, index) => ({
      label: text(line),
      text: cells[index].map(text).join(" "),
      box: union([line.bbox, ...cells[index].map((cell) => cell.bbox)]),
    })),
    lines: new Set([...header, ...cells.flat()]),
  };
}

// The section heading, instructions and key printed above a page's first
// question (lines: the page's content lines; top: the first marker's top).
// labelled: a paper of labelled questions (mcq-labelled.js) also names its
// sections "Exercise 2", prints its instructions in separate paragraphs, and
// may end them with a centred bold title.
export function sectionPreamble(lines, top, labelled = false) {
  const above = Object.values(lines)
    .filter((line) => line.bbox[3] <= top - 2 && text(line))
    .sort((a, b) => a.bbox[1] - b.bbox[1] || a.bbox[0] - b.bbox[0]);
  const heading = above.find((line) => (labelled ? /^(?:Section [A-Z]|Exercise \d+)$/ : /^Section [A-Z]$/).test(text(line)));
  const key = responseKey(above);
  if (!heading) return key ? { heading: null, key } : null;
  const body = above.filter((line) => line.bbox[1] > heading.bbox[1] && !/^\d+$/.test(text(line)));
  const instruction = [],
    keyLines = key?.lines ?? new Set();
  let keyed = false, title = null, previous = null;
  const last = body.at(-1);
  if (labelled && last && last.bbox[0] > Math.min(...body.map((line) => line.bbox[0])) + 20 &&
    last.spans.every((span) => !span.text.trim() || span.flags & 16)) title = text(last);
  for (const line of body) {
    if (title && line === last) continue;
    if (labelled && previous && line.bbox[1] - previous.bbox[3] > (line.bbox[3] - line.bbox[1]) * 0.3) instruction.push("\n");
    previous = line;
    if (keyLines.has(line)) {
      // One line per response, "A<tab>1, 2 and 3 only are correct": readable as
      // text, and drawn as the printed key table by the viewer.
      if (!keyed) instruction.push("\n" + key.choices.map(({ label, text: value }) => `${label}\t${value}`).join("\n") + "\n");
      keyed = true;
    } else instruction.push(text(line));
  }
  return {
    heading: text(heading),
    headingBox: heading.bbox,
    title,
    instruction,
    key,
    box: union([heading.bbox, ...body.map((line) => line.bbox)]),
  };
}
