// Cambridge essay papers that print "Either" and "Or" in the question margin
// (Literature in English): the question's number stands after the word, on the
// same row ("Either 1", "Or 1(b)") or alone on the row below it, and the set
// text two questions share is a centred title over "Either". The words and
// titles are marked on the page's lines here; WrittenLayout reads the marks.
import { centre, union } from "./geometry.js";
// Spanish papers (0488) print "Alternativamente:" and "o". A star or dagger beside
// the number ("*1", "† 2", "1*") marks a question on a printed passage.
const word = /^(Either|Or|EITHER|OR|Alternativamente:|o)(?=\s|$)\s*/;
const first = (value) => /^either$/i.test(value) || value === "Alternativamente:";
const number = /^(?:[*†]\s*)?([1-9]\d?)(?:\s*[*†](?=\s|\(|$))?\s*(\(([a-z])\))?(?=\s|\(|$)/;
// The word and star before a question's number, and the star after it.
export const choiceText = (text) => text.replace(/^\s*(?:(?:Either|Or|EITHER|OR)\s+)?(?:[*†]\s*(?=\d))?/, "").replace(/^(\d{1,2})\s*[*†](?=\s|\(|$)/, "$1");
const bold = (line) => line.spans.some((span) => /^(?:Either|Or)\b/i.test(span.text.trim()) && (span.flags & 16 || /bold/i.test(span.font ?? "")));

// "CONTENTS" over the set texts with their questions and pages is no question's.
export const contentsPage = (lines, width) =>
  Object.values(lines).some((line) => line.text.trim() === "CONTENTS" && line.bbox[1] < 100 && Math.abs(centre(line.bbox)[0] - width / 2) < 30);

// `state.active` is set by the first page that prints the words and holds for
// the rest of the paper: a number at the margin of a printed passage then opens
// nothing.
export function choiceLines(lines, width, state) {
  const entries = Object.entries(lines).filter(([, line]) => line.text.trim());
  const marks = new Map(), words = [];
  const spanish = state.active || entries.some(([, line]) => line.text.trim() === "Alternativamente:");
  const mixed = state.active || entries.some(([, line]) => /^(?:Either|Or)(?=\s|$)/.test(line.text.trim()) && line.bbox[0] <= 75 && bold(line)) ||
    entries.some(([, line]) => /^(?:EITHER\s*)?\*\s*[1-9]\d?(?=\s|$)/.test(line.text.trim()) && line.bbox[0] < 130);
  for (const [key, line] of entries) {
    const match = line.text.trim().match(word);
    const alone = match && /^[Ao]/.test(match[1]);
    // Capitals count only in a paper that prints the words in small letters or
    // stars; elsewhere WrittenLayout reads EITHER and OR. Once the words are seen,
    // one before a number on its own line needs no bold.
    const beside = match && number.test(line.text.trim().slice(match[0].length));
    if (!match || line.bbox[0] > 75 || !(alone || bold(line) || state.active) || (/^(?:EITHER|OR)$/.test(match[1]) && !mixed)) continue;
    // The Spanish words stand alone on their row, "o" only after the other.
    if (alone && (line.text.trim() !== match[1] || (match[1] === "o" && !spanish))) continue;
    const middle = centre(line.bbox)[1], height = line.bbox[3] - line.bbox[1];
    let at = [key, line], found = line.text.trim().slice(match[0].length).match(number);
    if (!found && line.text.trim() === match[1]) {
      // The number beside the word, else at the margin of the next row.
      const after = entries.filter(([, other]) => other !== line && number.test(other.text.trim()));
      at = after.find(([, other]) => Math.abs(centre(other.bbox)[1] - middle) < height / 3 && other.bbox[0] > line.bbox[2] && other.bbox[0] < line.bbox[0] + 80) ??
        after.find(([, other]) => Math.abs(other.bbox[0] - line.bbox[0]) < 4 && other.bbox[1] >= line.bbox[1] + height / 2 && other.bbox[1] < line.bbox[3] + height * (alone ? 3 : 1.5));
      found = at?.[1].text.trim().match(number);
    }
    // A word not in bold, or not known to be, needs the number beside it or a star.
    if (!found || !(alone || bold(line) || beside || /^[*†]/.test(at[1].text.trim()))) continue;
    if (at[0] !== key) marks.set(key, { choice: { drop: true } });
    marks.set(at[0], { choice: { word: match[1], number: found[1], part: found[3] ?? null, label: found[1] + (found[2] ?? "") } });
    words.push([match[1], line]);
  }
  // A starred number in bold at the margin whose word was left out (0488 s19 p4).
  if (state.active || words.length) for (const [key, line] of entries) {
    const found = !marks.has(key) && line.bbox[0] >= 47 && line.bbox[0] <= 53 && line.spans.some((span) => /\d/.test(span.text) && (span.flags & 16 || /bold/i.test(span.font ?? ""))) &&
      /^(?:[*†]\s*\d|\d{1,2}\s*[*†](?=\s|$))/.test(line.text.trim()) && line.text.trim().match(number);
    if (!found) continue;
    marks.set(key, { choice: { word: "Either", number: found[1], part: null, label: found[1] } });
    words.push(["Either", line]);
  }
  if (words.length) state.active = true;
  if (!state.active) return lines;
  for (const [either, line] of words) {
    if (!first(either)) continue;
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
// Forms of a question's number the second reading also knows. state.next is the
// number expected; each opens only in turn, so numbers in a passage open nothing.
// Returns marks by line key.
const japanese = /^問\s*([1-9]\d?)(?!\s*[~～〜\d])/;
const headingNumber = /^(?!(?:Section|Question|Pregunta|Task|Page|Paper|Part|Source|Table|Figure|Text)\b)\p{L}[\p{L}\p{M}]*\s*([1-9])$/iu;
const offered = /^(?:(\p{L}{2,12})\s+)?([1-9])\s*(?=\([a-z]\)\s)/u;
// The cover each speaking card after the first has of its own, "Paper 5 Oral
// Assessment B": its letter, or null. Nothing on it is a card's.
export function cardCover(lines) {
  const found = Object.values(lines).map((line) => line.text.trim().match(/^(?:Paper \d\s+)?Oral Assessment(?:\s+([A-J])(?=\s|$))?/)).find(Boolean);
  return found ? found[1] ?? "" : Object.values(lines).some((line) => line.text.trim() === "READ THESE INSTRUCTIONS FIRST") ? "" : null;
}
function otherNumbers(entries, width, state) {
  // "Pregunta 1", "Task 1" at the margin: WrittenLayout reads the paper by itself.
  state.worded ||= entries.some(([, line]) => line.bbox[0] >= 47 && line.bbox[0] <= 53 && /^(?:Question|Pregunta|Task)\s*1(?:\s*\([a-z]\))?$/.test(line.text.trim()));
  if (state.worded) return new Map();
  const marks = new Map(), rows = [];
  const isBold = (line) => line.spans.some((span) => /\p{L}|\d/u.test(span.text) && (span.flags & 16 || /bold/i.test(span.font ?? "")));
  for (const [key, line] of entries.filter(([, each]) => each.text.trim()).sort(([, a], [, b]) => a.bbox[1] - b.bbox[1])) {
    const middle = centre(line.bbox)[1], row = rows.at(-1);
    if (row && Math.abs(row.middle - middle) < 4) row.items.push({ key, line, text: line.text.trim() });
    else rows.push({ middle, items: [{ key, line, text: line.text.trim() }] });
  }
  for (const row of rows) row.items.sort((a, b) => a.line.bbox[0] - b.line.bbox[0]);
  const open = (item, number, extra = {}) => {
    marks.set(item.key, { choice: { word: null, number: String(number), part: null, label: String(number), ...extra } });
    state.next = number + 1;
  };
  // A speaking test's cards, each a title with its letter ("A  Competition") on
  // the page behind a cover of its own.
  if (state.cards) {
    const letter = state.letter ??= "A";
    const row = rows.find(({ items }) => items[0].line.bbox[1] > 48), item = row?.items[0];
    if (item && (item.text === letter || item.text.startsWith(letter + " ")) && row.items.map(({ text }) => text).join(" ").length < 80)
    {
      marks.set(item.key, { textNumber: state.next++, textLabel: letter, edge: 50 });
      state.letter = String.fromCharCode(letter.charCodeAt(0) + 1);
    }
    return marks;
  }
  const count = () => state.next;
  let before = count();
  for (const [at, { items }] of rows.entries()) {
    // A centred line straight above a question is the set text it is on
    // ("LES MURRAY: from Selected Poems"), not the end of the question before.
    if (at > 1 && count() > before) {
      const title = rows[at - 2].items, box = union(title.map(({ line }) => line.bbox)), text = title.map((each) => each.text).join(" ");
      if (Math.abs(centre(box)[0] - width / 2) < width * 0.05 && box[0] > 80 && box[1] >= 48 && rows[at - 1].middle - centre(box)[1] < 50 &&
          text.length > 3 && !/[.?!)\]]$|^section\b|^\d/i.test(text) && title.every(({ key }) => !marks.has(key)))
        for (const { key } of title) marks.set(key, { textGroup: state.title = state.title?.text === text ? state.title : { text, last: Infinity } });
    }
    before = count();
    const [item] = items, { line, text } = item, left = line.bbox[0];
    if (left > 130) continue;
    // "問1", and "問 | 次の 3~7 の…" over the questions it introduces.
    const asked = text.match(japanese);
    if (asked && left < 56) {
      if (Number(asked[1]) === state.next) open(item, state.next, { prefix: asked[0] });
      continue;
    }
    if (text === "問" && left < 56 && items[1]) {
      const range = items[1].text.match(/([1-9]\d?)\s*[~～〜-]\s*([1-9]\d?)/);
      if (Number(range?.[1]) === state.next) {
        marks.set(item.key, { choice: { drop: true } });
        marks.set(items[1].key, { textGroup: { text: items[1].text, first: state.next, last: Number(range[2]) } });
      }
      continue;
    }
    // "Bölüm 1", "Část 1": a section that is one question of lettered choices.
    const heading = left < 56 && items.length === 1 && isBold(line) && text.match(headingNumber);
    if (heading && Number(heading[1]) === state.next) {
      marks.set(item.key, { textNumber: state.next });
      state.headings = true;
      state.next++;
      continue;
    }
    // "ИЛИ 1 (b) …", or its pieces "NEBO | 1 | (b) …"; "Ya | (a) …".
    const joined = items.map((each) => each.text).join(" "), offer = joined.match(offered);
    if (offer && (Number(offer[2]) === state.next || Number(offer[2]) === state.next - 1)) {
      const number = items.find((each) => each.text.match(/^(?:\p{L}{2,12}\s+)?[1-9](?=\s|\(|$)/u));
      if (number) {
        const label = items.find((each) => each !== number && /^\([a-z]\)/.test(each.text));
        for (const each of items) if (each !== number && each !== label && each.line.bbox[0] < number.line.bbox[0]) marks.set(each.key, { choice: { drop: true } });
        if (label) marks.set(label.key, { edge: 60 });
        const [prefix] = number.text.match(/^(?:\p{L}{2,12}\s+)?[1-9]\s*/u);
        if (Number(offer[2]) === state.next) open(number, state.next, { prefix });
        else marks.set(number.key, label ? { choice: { drop: true } } : { choice: { word: null, number: offer[2], part: null, label: offer[2], strip: prefix.length } });
        marks.get(number.key).edge = 50;
      }
      continue;
    }
    if ((state.headings || /^(?:Either|Or)$/i.test(text)) && items.length === 2 && /^\p{L}{2,12}$/u.test(text) && /^\([a-z]\)\s/.test(items[1].text)) {
      marks.set(item.key, { choice: { drop: true } });
      marks.set(items[1].key, { edge: 60 });
      continue;
    }
    // "Question 1" set further in, or with its first words behind it.
    const named = text.match(/^Question\s*([1-9]\d?)(?:\s*:\s*|(?=$|\s+\p{Lu}))/u);
    if (named && left < 75 && isBold(line) && Number(named[1]) === state.next) {
      open(item, state.next, { prefix: named[0] });
      marks.get(item.key).edge = 50;
      continue;
    }
    // A number in a margin left of the standard one, which then is this paper's.
    const bare = text.match(/^([1-9]\d?)(?=\s|$)/);
    if (bare && left >= 34 && left < 62 && (left < 47 || left > 53) && Number(bare[1]) === state.next && (state.next === 1 || Math.abs(left - state.edge) < 2) && (items[1] || bare[0].length < text.length || isBold(line))) {
      state.edge = left;
      open(item, state.next);
      marks.get(item.key).edge = 50;
      continue;
    }
    if (bare && left >= 47 && left <= 53) {
      const offers = /^(?:Either|Or)$/i.test(items[1]?.text ?? "");
      if (Number(bare[1]) === state.next) state.next++;
      // The copy lost the first question's pages.
      else if (state.next === 1 && /^[23]$/.test(text) && isBold(line) && items[1]) open(item, Number(text));
      else continue;
      // "2 | Either | (a) …".
      if (offers && /^\([a-z]\)\s/.test(items[2]?.text ?? "")) {
        marks.set(items[1].key, { choice: { drop: true } });
        marks.set(items[2].key, { edge: 60 });
      }
    }
  }
  return marks;
}
export function namedLines(source, width, state, raw) {
  state.next ??= 1;
  // A page number that stands low enough to be read as the page's text.
  const pageNumber = (line) => /^\d{1,2}$/.test(line.text.trim()) && line.bbox[3] < 62 && Math.abs(centre(line.bbox)[0] - width / 2) < 12;
  const entries = Object.entries(singleStrike(source, raw)).filter(([, line]) => !pageNumber(line)), marks = new Map();
  const margin = (line) => line.bbox[0] >= 47 && line.bbox[0] <= 55;
  for (const [key, line] of entries) {
    const text = line.text.trim();
    if (scriptTitle.test(text)) marks.set(key, { choice: { drop: true } });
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
  if (!state.active) for (const [key, mark] of otherNumbers(entries, width, state)) if (!marks.has(key)) marks.set(key, mark);
  return Object.fromEntries(entries.map(([key, line]) =>
    [key, { ...line, ...(marks.get(key) ?? (state.active ? { bare: true } : {})) }]));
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
// into Urdu.", "Answer the question." (0486 Paper 3), or one theme to respond to (Art & Design Externally Set Assignment).
export const oneTask = (cover) => /\bTranslate the passage overleaf\b|\bfinal outcome in response to the given theme\b|\bAnswer the question\./.test(cover.replace(/\s+/g, " "));
