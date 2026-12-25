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

// The second reading of a Cambridge paper in which the first found no question
// number: numbers named in words, in other languages, or beside the words of a
// choice. These forms are read only then, so no other paper changes.
// Chinese (0509 Paper 2): "選擇 1", "或者 2" ("choose", "or").
const chineseWord = /^(?:選擇|选择|或者)$/;
const chineseSection = /^第[一二三四]部分$/;
// Arabic (0508, 7184 Paper 2): "القسم 1" ("Section 1") holds the topics (a) to
// (d), one of which is answered; "أو:" ("or") stands between them, and "write
// here the letter of the question you choose" speaks of the whole section.
const arabicSection = /^القسم\s*([1-9])$/;
const arabicOr = /^أو\s*:?$/;
const arabicAnswer = /^اكتب هنا حرف السؤال/;
// "QUESTIONS IN SIMPLIFIED CHARACTERS" repeats the paper in the other script.
const scriptTitle = /^QUESTIONS IN (?:TRADITIONAL|SIMPLIFIED) CHARACTERS$/;
export const scriptHeading = (lines) => Object.values(lines).some((line) => scriptTitle.test(line.text.trim()));
// A page for the answer: "write the number of your question here and answer",
// and the character counts beside its grid.
export const answerPage = (lines, height) => {
  const text = Object.values(lines).filter((line) => line.bbox[1] > 48 && line.bbox[3] < height * 0.94).map((line) => line.text.trim()).filter((item) => /[\p{L}\p{N}]/u.test(item));
  return text.length > 0 && text.every((item) => /^(?:請把所選題號寫在|请把所选题号写在)/.test(item) || /^(?:\d{1,2}|\d{2,3}0)$/.test(item) || /^\[Turn over/.test(item));
};
// Text printed twice for weight (a bold drawn as two strokes) arrives as a line
// repeated, or as a line whose start repeats the end of the line before it in
// the same place: "…中任選一題" and "任選一題，在…".
// The pieces become one line with its glyphs in `raw`.
function singleStrike(lines, raw) {
  const kept = [], result = {};
  for (const [key, line] of Object.entries(lines).sort(([, a], [, b]) => a.bbox[0] - b.bbox[0] || b.bbox[2] - a.bbox[2])) {
    const text = line.text.trim(), size = line.spans[0].size;
    if (!/\p{Script=Han}/u.test(text)) continue;
    const row = kept.filter((other) => Math.abs(other.line.bbox[3] - line.bbox[3]) < 3 && Math.abs(other.line.bbox[1] - line.bbox[1]) < 3);
    if (row.some(({ line: other }) => other.text.trim() === text && Math.abs(other.bbox[0] - line.bbox[0]) < 1.5)) {
      result[key] = null;
      continue;
    }
    const before = row.find(({ line: other }) => {
      const shared = other.bbox[2] - line.bbox[0], length = Math.round(shared / size);
      return length > 0 && length < Array.from(text).length && Math.abs(shared - length * size) < 2 &&
        other.text.trim().endsWith(Array.from(text).slice(0, length).join(""));
    });
    if (!before) {
      kept.push({ key, line });
      continue;
    }
    const { line: other } = before, length = Math.round((other.bbox[2] - line.bbox[0]) / size);
    let cut = length;
    const spans = line.spans.map((span) => {
      const taken = Math.min(cut, Array.from(span.text).length);
      cut -= taken;
      const rest = (value) => Array.from(value).slice(taken).join("");
      return taken ? { ...span, text: rest(span.text), ...(span.decoded_text === undefined ? {} : { decoded_text: rest(span.decoded_text) }) } : span;
    }).filter((span) => span.text);
    before.line = result[before.key] = { ...other, text: other.text.trimEnd() + Array.from(text).slice(length).join(""),
      spans: [...other.spans, ...spans], bbox: union([other.bbox, line.bbox]) };
    if (raw?.[before.key] && raw[key]) raw[before.key] = [...raw[before.key], ...raw[key].filter((glyph) => glyph.c.trim()).slice(length)];
    result[key] = null;
  }
  return Object.fromEntries(Object.entries(lines).flatMap(([key, line]) => result[key] === null ? [] : [[key, result[key] ?? line]]));
}
export function namedLines(source, width, state, raw) {
  // A page number that stands low enough to be read as the page's text.
  const pageNumber = (line) => /^\d{1,2}$/.test(line.text.trim()) && line.bbox[3] < 62 && Math.abs(centre(line.bbox)[0] - width / 2) < 12;
  const entries = Object.entries(singleStrike(source, raw)).filter(([, line]) => !pageNumber(line)), marks = new Map();
  const margin = (line) => line.bbox[0] >= 47 && line.bbox[0] <= 55;
  for (const [key, line] of entries) {
    const text = line.text.trim(), section = text.match(arabicSection);
    if (scriptTitle.test(text) || arabicOr.test(text)) marks.set(key, { choice: { drop: true } });
    else if (section) {
      state.sections = Number(section[1]);
      marks.set(key, { textNumber: state.sections, choosesPart: true });
    }
    else if (arabicAnswer.test(text)) marks.set(key, { wholeQuestion: true });
    else if (margin(line) && chineseSection.test(text)) marks.set(key, { textGroup: { text, last: Infinity } });
    else if (margin(line) && chineseWord.test(text)) {
      const at = entries.find(([, other]) => /^[1-9]\d?$/.test(other.text.trim()) && Math.abs(centre(other.bbox)[1] - centre(line.bbox)[1]) < 4 &&
        other.bbox[0] > line.bbox[2] && other.bbox[0] < 112);
      if (!at) continue;
      state.active = true;
      marks.set(key, { choice: { drop: true } });
      marks.set(at[0], { choice: { word: text, number: at[1].text.trim(), part: null, label: at[1].text.trim() } });
      // The kind of writing over the word ("議論") introduces the question.
      const title = entries.filter(([, other]) => margin(other) && other.bbox[3] <= line.bbox[1] + 2 && line.bbox[1] - other.bbox[3] < 20)
        .sort(([, a], [, b]) => b.bbox[1] - a.bbox[1])[0];
      if (title && /^\p{Script=Han}{2,4}$/u.test(title[1].text.trim()) && !marks.has(title[0])) marks.set(title[0], { introduces: true });
    }
  }
  // Topics with "أو:" between them whose section heading is drawn, not text:
  // the first topic opens the next section.
  if (entries.filter(([, line]) => arabicOr.test(line.text.trim())).length > 1 && !entries.some(([, line]) => arabicSection.test(line.text.trim()))) {
    const first = entries.find(([, line]) => /^\(a\s*[()]/.test(line.text.trim()));
    if (first) marks.set(first[0], { textNumber: state.sections = (state.sections ?? 0) + 1, choosesPart: true });
  }
  return Object.fromEntries(entries.map(([key, line]) => {
    // A hamza drawn apart from its alef gives both: "إايجابيات" for "إيجابيات".
    const read = /[إأ]ا/.test(line.text) ? { spans: line.spans.map((span) => ({ ...span, decoded_text: (span.decoded_text ?? span.text).replace(/([إأ])ا/g, "$1") })) } : {};
    // Dots inside a topic are an omission, not a line to write on.
    if (/^\([a-z]\s*[()]/.test(line.text.trim()) && /\.{4,}/.test(line.text)) {
      const dots = (value) => value.replace(/\.{4,}/g, "…");
      Object.assign(read, { text: dots(line.text), spans: (read.spans ?? line.spans).map((span) => ({ ...span, text: dots(span.text), ...(span.decoded_text === undefined ? {} : { decoded_text: dots(span.decoded_text) }) })) });
    }
    return [key, { ...line, ...read, ...(marks.get(key) ?? (state.active ? { bare: true } : {})) }];
  }));
}

// Why no question was read, for a paper whose questions are not text.
export function unreadableReason(cover, bodies) {
  if (/\bpre[-\u2010\u2011]printed (?:A3 )?question sheets\b/i.test(cover) && bodies.every(({ letters }) => !letters))
    return "This file holds only the cover: the questions are on separate pre-printed sheets, which are not in it.";
  const pictures = bodies.filter(({ letters, images }) => images && letters < 60);
  if (pictures.length >= 2 && bodies.every(({ letters }) => letters < 60))
    return "The questions are pictures of text, not text, and cannot be read.";
  return null;
}
// A paper that is one task without a number: "Translate the passage overleaf
// into Urdu.", or one theme to respond to (Art & Design Externally Set Assignment).
export const oneTask = (cover) => /\bTranslate the passage overleaf\b|\bfinal outcome in response to the given theme\b/.test(cover.replace(/\s+/g, " "));
