// Mark-scheme notation (component scheme_notation).
//
// Step 1: raised and lowered scripts in a marking point's answer and guidance
// cells. Scheme pages are usually landscape through /Rotate 90, and evidence
// stays in unrotated PDF points, so a line of print runs up the unrotated
// page. The notation code reads rows left to right on baselines; rather than
// teach it a second orientation, readingEvidence turns one page's evidence
// into the reading frame and the question-paper cell reader (inline-math.js
// cellScripts) is used on each printed row. Built fractions, roots and
// matrices are not read here yet: a cell holding them keeps its rows in print
// order, as its plain text does.
import { readingFrame, fragmentRows, rowText } from "./scheme-layout.js";
import { superscripts, subscripts } from "./scripts.js";
import { cellScripts } from "./inline-math.js";
import { textRuns } from "./text-styles.js";

// One page's lines, spans, raw glyphs and paths in reading coordinates
// (x along the print, y down the displayed page). Text, fonts, sizes and ids
// are kept; boxes, origins, line directions and path matrices are turned.
// Path segments stay in their own space: the matrix carries the turn. Clip
// descriptions are left as they are. An upright page is returned as given.
export function readingEvidence({ pageText, paths = [] }) {
  const frame = readingFrame(pageText), { rotation, point, box } = frame;
  if (!rotation) return { ...frame, lines: pageText.lines, raw: pageText.raw ?? {}, paths };
  const [ox, oy] = point([0, 0]);
  const vector = ([x, y]) => {
    const [px, py] = point([x, y]);
    return [px - ox, py - oy];
  };
  const lines = Object.fromEntries(Object.entries(pageText.lines).map(([id, line]) => [id, {
    ...line,
    bbox: box(line.bbox),
    ...(line.direction ? { direction: vector(line.direction) } : {}),
    spans: line.spans.map((span) => ({ ...span, bbox: box(span.bbox), ...(span.origin ? { origin: point(span.origin) } : {}) })),
  }]));
  const raw = Object.fromEntries(Object.entries(pageText.raw ?? {}).map(([id, glyphs]) =>
    [id, glyphs.map((glyph) => ({ ...glyph, bbox: box(glyph.bbox), origin: point(glyph.origin) }))]));
  const turned = paths.map((path) => {
    const [a, b, c, d, e, f] = path.matrix ?? [1, 0, 0, 1, 0, 0];
    return {
      ...path,
      matrix: [...vector([a, b]), ...vector([c, d]), ...point([e, f])],
      ...(path.bbox ? { bbox: box(path.bbox) } : {}),
      ...(path.visibleBox ? { visibleBox: box(path.visibleBox) } : {}),
    };
  });
  return { ...frame, lines, raw, paths: turned };
}

const bare = (value) => value.replace(/\s+/g, "");

// The glyphs of each span of a line, in order: raw glyphs carry no span, so
// each span takes glyphs until they spell its decoded text, with the blanks
// after it, and gives them its style flags. Null when the glyphs do not spell
// the spans.
function spanGlyphs(line, glyphs) {
  const result = [];
  let cursor = 0;
  for (const span of line.spans) {
    const target = bare(span.decoded_text ?? span.text ?? ""), own = [];
    let spelt = "";
    while (cursor < glyphs.length && (spelt.length < target.length || !glyphs[cursor].c.trim())) {
      spelt += bare(glyphs[cursor].c);
      // A blank set inside the front half of the glyph before it takes no
      // room: no space. (A wide font box can reach over a real one behind it.)
      const glyph = glyphs[cursor++], before = own.at(-1);
      if (!glyph.c.trim() && before?.c.trim() && glyph.bbox[0] >= before.bbox[0] && glyph.bbox[2] <= before.bbox[2] &&
          glyph.bbox[0] < (before.bbox[0] + before.bbox[2]) / 2) continue;
      own.push({ ...glyph, flags: span.flags ?? 0 });
    }
    if (spelt !== target) return null;
    result.push(own);
  }
  return result;
}

// What a reading must spell: the printed characters, whatever their level.
const printed = (value) => {
  let result = "";
  for (const char of value.replace(/\s+/g, "")) {
    const up = superscripts.indexOf(char), down = subscripts.indexOf(char);
    result += up >= 0 ? "0123456789+-"[up] : down >= 0 ? "0123456789+-"[down] : /[–−‐]/.test(char) ? "-" : char;
  }
  return result;
};

// A word processor lowers a subscript by about a tenth of the text size and
// sets it at two thirds; anything nearer the baseline is not read as one.
const leastShift = 0.07;

// A reader of one cell for a scheme. Given a cell's fragments
// (scheme-layout.js: page, line and span of each), it returns the whole cell
// as runs ({text} and {latex} pieces, as table `cell_runs` are), in the order
// and rows of the cell's plain text; null for an empty cell. Each printed row
// is read for scripts on its own, against its own main size. A row keeps its
// plain text when it is set in one size, when its scripts cannot all be placed
// with certainty, when the reading would not spell what the plain text
// spells, or when part of it was cut out of a span shared with the next column.
export function schemeCellRuns(evidence) {
  const pages = new Map();
  const pageAt = (index) => pages.get(index) ?? pages.set(index, readingEvidence(evidence[index])).get(index);
  const spans = new Map();
  const spansOf = (index, id) => {
    const key = index + ":" + id;
    if (!spans.has(key)) {
      const page = pageAt(index);
      spans.set(key, page.lines[id] ? spanGlyphs(page.lines[id], page.raw[id] ?? []) : null);
    }
    return spans.get(key);
  };
  // Thin level rules of a page, as boxes in reading coordinates.
  const bars = new Map();
  const barsOf = (index) => bars.get(index) ?? bars.set(index, pageAt(index).paths
    .map((path) => path.visibleBox ?? path.bbox)
    .filter((box) => box && box[3] - box[1] <= 1.5 && box[2] - box[0] > 2)).get(index);
  function rowScripts(row) {
    if (row.some((item) => item.split)) return null;
    const lines = {}, raw = {};
    let source = "";
    for (const [index, item] of row.entries()) {
      const glyphs = spansOf(item.page, item.line)?.[item.span], before = row[index - 1];
      if (!glyphs) return null;
      source += (before && item.box[0] - before.box[2] > 0.2 * item.size ? " " : "") +
        glyphs.map((glyph) => glyph.c).join("");
      const id = item.page + ":" + item.line;
      (lines[id] ??= { spans: [] }).spans.push(pageAt(item.page).lines[item.line].spans[item.span]);
      (raw[id] ??= []).push(...glyphs);
    }
    // A smaller glyph standing on a short rule, or hanging under one, is
    // half of a small built fraction (¹⁵⁄₂ set as 15 over a bar over 2, or the
    // ½ of y^½), not a power or an index: left for the fraction readers. The
    // rule is the small glyphs' own when no full-size glyph of the row sits
    // over or under it.
    const glyphs = Object.values(raw).flat().filter((glyph) => glyph.c.trim() && glyph.size > 0),
      main = Math.max(0, ...glyphs.map((glyph) => glyph.size)),
      middle = (glyph) => (glyph.bbox[0] + glyph.bbox[2]) / 2,
      across = (bar, glyph) => bar[0] - 1 <= middle(glyph) && middle(glyph) <= bar[2] + 1,
      small = glyphs.filter((glyph) => glyph.size < 0.85 * main),
      bars = barsOf(row[0].page).filter((bar) => bar[2] - bar[0] < 4 * main &&
        !glyphs.some((glyph) => glyph.size >= 0.85 * main && across(bar, glyph)));
    if (small.some((glyph) => bars.some((bar) => {
      const drop = (bar[1] + bar[3]) / 2 - glyph.origin[1];
      return across(bar, glyph) && drop >= -1.1 * glyph.size && drop <= 0.35 * main;
    }))) return null;
    const read = cellScripts(Object.keys(lines), lines, raw, { shift: leastShift });
    if (!read?.sure || read.text.includes("\n") || printed(read.text) !== printed(rowText(row))) return null;
    // A raised number is a power of what it follows: a letter, a digit or a
    // closing bracket (or, before a capital, a number set before its symbol).
    // After a sign or a comma it is something else, and the row stays plain.
    if (new RegExp("(?:^|[^\\p{L}\\p{N}\\p{M})\\]}′°%" + superscripts + "])[" + superscripts + "]+(?!\\p{Lu})", "u").test(read.text)) return null;
    // A unit or a chemical symbol is printed upright: a quantity or formula
    // read over an italic letter (4C for four capacitances, 0.5T for half a
    // period) is a variable's, and stays text with its scripts. The reading's
    // characters are the row's glyphs from left to right.
    const ink = Object.values(raw).flat().filter((glyph) => glyph.c.trim() && glyph.size > 0).sort((a, b) => a.origin[0] - b.origin[0]),
      marks = Array.from(read.text), places = [];
    marks.forEach((char, index) => { if (char.trim()) places.push(index); });
    const aligned = places.length === ink.length && ink.every((glyph) => Array.from(glyph.c.trim()).length === 1);
    // Working is full of letters that are not units ("24sin30 − 4g", "to 3
    // s.f."), so a quantity also needs a number, and either a script or a
    // printed space before its unit, and no letters running on after it. A
    // letter script whose symbol starts inside a word ("compare x̄A" set
    // tight) is not taken out of the word.
    const slice = (from, to) => marks.slice(from, to).join(""),
      scripted = new RegExp("[" + superscripts + subscripts + "]");
    read.formulas = read.formulas.filter(([start, end, latex]) => {
      if (/^\p{L}/u.test(latex) && /\p{L}$/u.test(slice(0, start))) return false;
      if (!/^\\(?:pu|ce)\{/.test(latex)) return true;
      if (!aligned || places.some((place, index) => place >= start && place < end && ink[index].flags & 2 && /\p{L}/u.test(ink[index].c))) return false;
      if (!latex.startsWith("\\pu{")) return true;
      const printedAs = slice(start, end);
      return /^\\pu\{\d/.test(latex) && (scripted.test(printedAs) || /\d\s+\p{L}/u.test(printedAs)) && !/^\.?\p{L}/u.test(slice(end));
    });
    // A product of units is one unit: a lone upright m, s or K printed a
    // space after a quantity ("3.2 × 10⁷ N s or …") belongs to it. The
    // question-paper reader waits for a clause end there, since in a sentence
    // the letter may be a label; in a scheme's working it is the unit.
    read.formulas = read.formulas.map((formula) => {
      const [start, end, latex] = formula, more = latex.startsWith("\\pu{") && slice(end).match(/^ ([msK])(?![\p{L}\p{N}(])/u),
        glyph = more && ink[places.indexOf(end + 1)];
      return more && glyph && !(glyph.flags & 2) && !new RegExp("^[" + superscripts + subscripts + "]").test(slice(end + 2))
        ? [start, end + 2, latex.slice(0, -1) + " " + more[1] + "}"] : formula;
    });
    // A number printed in groups of three ("33 000 × 10³") is one number: a
    // formula that opens on its last group takes the groups before it.
    const characters = Array.from(read.text);
    read.formulas.forEach((formula, index) => {
      const [start, , latex] = formula,
        groups = /^\d{3}(?!\d)/.test(latex) && characters.slice(read.formulas[index - 1]?.[1] ?? 0, start).join("").match(/(?<![\d.,])\d{1,3}(?: \d{3})* $/)?.[0];
      if (!groups) return;
      formula[0] = start - groups.length;
      formula[2] = groups.replace(/ /g, "\\,") + latex;
    });
    // The cell reader spaces glyphs by the blanks of their own line and by
    // wide gaps; a blank printed in a neighbouring line's span ("−4ac" then
    // " on their"), or a gap between two spans as the plain text spaces
    // them, is a space too, except before a script or inside a formula.
    const spaced = [], added = [];
    source = Array.from(source);
    let at = 0;
    marks.forEach((char, index) => {
      if (char.trim()) {
        let blank = false;
        while (at < source.length && !source[at].trim()) { blank = true; at++; }
        at++;
        if (blank && index && marks[index - 1].trim() && !superscripts.includes(char) && !subscripts.includes(char) &&
            !read.formulas.some(([start, end]) => start < index && index < end)) {
          spaced.push(" ");
          added.push(index);
        }
      }
      spaced.push(char);
    });
    const moved = (index, closing) => index + added.filter((place) => (closing ? place < index : place <= index)).length;
    return { text: spaced.join(""), formulas: read.formulas.map(([start, end, latex]) => [moved(start), moved(end, true), latex]) };
  }
  return (items = []) => {
    if (!items.length) return null;
    const formulas = [];
    let text = "";
    for (const row of fragmentRows(items)) {
      const read = rowScripts(row), start = Array.from(text).length + (text ? 1 : 0);
      text += (text ? "\n" : "") + (read?.text ?? rowText(row));
      for (const [from, to, latex] of read?.formulas ?? []) formulas.push({ start: start + from, end: start + to, latex });
    }
    return textRuns(text, formulas);
  };
}
