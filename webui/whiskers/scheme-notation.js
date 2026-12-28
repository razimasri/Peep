// Mark-scheme notation (component scheme_notation).
//
// Scheme pages are usually landscape through /Rotate 90, and evidence stays
// in unrotated PDF points, so a line of print runs up the unrotated page. The
// notation code reads rows left to right on baselines; rather than teach it a
// second orientation, readingEvidence turns one page's evidence into the
// reading frame and the question-paper readers are used on it.
//
// A cell is read in this order, each stage only where it reads everything it
// touches, else the cell falls back to the one before:
//   0. bands (scheme-blocks.js): the cell is cut into bands of print, and a
//      band of built maths is read whole from its glyphs and drawn rules; the
//      other bands keep the reading of the stages below. Tried first; where
//      no band is read this way the cell is read by stages 1 to 3 alone;
//   1. scripts: each printed row by itself (inline-math.js cellScripts);
//   2. displays: the display reader (written-display.js displayRows) on the
//      cell's own lines, glyphs and paths: fractions, roots, sums, integrals
//      and matrices it can build. Scheme words inside a formula are taken out
//      again as text by their upright style;
//   3. composition, for rows no display took: a stacked fraction on a drawn
//      bar and tall brackets in pieces are set into the row they stand in.
// The question-paper fraction and inline stages (written-math.js) are bound
// to part and block structures a scheme cell does not have, so stage 3 is a
// small reader of its own over the same evidence.
import { readingFrame, fragmentRows, rowText } from "./scheme-layout.js";
import { barOffset, fractionLatex, withinBarSpan } from "./fractions.js";
import { rootLatex } from "./roots.js";
import { bracketSides } from "./brackets.js";
import { superscripts, subscripts, mathFunctions, functionLatex, operatorLatex, scriptLatex } from "./scripts.js";
import { cellScripts } from "./inline-math.js";
import { textRuns, isItalic } from "./text-styles.js";
import { displayRows } from "./written-display.js";
import { greekLatex } from "./greek.js";
import { elements, bands, readBand, drawnRadical, drawnRules } from "./scheme-blocks.js";

// The fallback cell reader accepts only round and square Unicode stacks.
const cellSides = bracketSides.filter(side => !side.brace);
const pieceSet = cellSides.map(side => side.pieces).join("");

// One page's lines, spans, raw glyphs and paths in reading coordinates
// (x along the print, y down the displayed page). Text, fonts, sizes and ids
// are kept; boxes, origins, line directions and path matrices are turned.
// Path segments stay in their own space: the matrix carries the turn. Clip
// descriptions are left as they are. An upright page is returned as given.
export function readingEvidence({ pageText, paths = [], images = [] }) {
  const frame = readingFrame(pageText), { rotation, point, box } = frame;
  // Signs drawn as small pictures (the adapter's `ink`), in reading coordinates.
  const inks = images.flatMap((image) => image.ink ?? []).map((ink) => ({ ...ink, box: rotation ? box(ink.box) : ink.box, turned: Boolean(rotation) }));
  // Every other picture's box (a figure set in a cell), in reading coordinates.
  const pictures = images.filter((image) => !image.ink && (image.visibleBox ?? image.bbox)).map((image) => (rotation ? box(image.visibleBox ?? image.bbox) : image.visibleBox ?? image.bbox));
  if (!rotation) return { ...frame, lines: pageText.lines, raw: pageText.raw ?? {}, paths, inks, pictures };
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
    [id, glyphs.map((glyph) => ({ ...glyph, bbox: box(glyph.bbox), origin: point(glyph.origin), ...(glyph.radicand ? { radicand: box(glyph.radicand) } : {}) }))]));
  const turned = paths.map((path) => {
    const [a, b, c, d, e, f] = path.matrix ?? [1, 0, 0, 1, 0, 0];
    return {
      ...path,
      matrix: [...vector([a, b]), ...vector([c, d]), ...point([e, f])],
      ...(path.bbox ? { bbox: box(path.bbox) } : {}),
      ...(path.visibleBox ? { visibleBox: box(path.visibleBox) } : {}),
    };
  });
  return { ...frame, lines, raw, paths: turned, inks, pictures };
}

const bare = (value) => value.replace(/\s+/g, "");

// The glyphs of each span of a line, in order: raw glyphs carry no span, so
// each span takes glyphs until they spell its decoded text, with the blanks
// after it, and gives them its style flags. Null when the glyphs do not spell
// the spans.
export function spanGlyphs(line, glyphs) {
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

const slantedInk = (path) => {
  let last = null;
  return (path.segments ?? []).some(([op, ...v]) => {
    const from = last;
    last = v.length >= 2 ? v.slice(-2) : last;
    return op === "C" || op === "Q" || (op === "L" && from && Math.abs(v[0] - from[0]) > 0.5 && Math.abs(v[1] - from[1]) > 0.5);
  });
};
const union = (boxes) => boxes.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);

// LaTeX that is whole: braces, environments and \\left … \\right closed.
function sound(latex) {
  let depth = 0;
  for (const char of latex.replace(/\\[{}]/g, "")) {
    if (char === "{") depth++;
    if (char === "}" && --depth < 0) return false;
  }
  return !depth && (latex.match(/\\begin\{/g) ?? []).length === (latex.match(/\\end\{/g) ?? []).length &&
    (latex.match(/\\left(?![a-z])/g) ?? []).length === (latex.match(/\\right(?![a-z])/g) ?? []).length;
}

// What a scheme says about an answer, printed among its maths: these are
// words, never products of variables. "their" is printed in italic.
const schemeWords = ["their", "nfww", "awrt", "seen", "isw", "ISW", "soi", "SOI", "cao", "CAO", "www", "WWW", "dep", "and", "for",
  "oe", "OE", "or", "OR", "to", "FT", "ft", "AG"];
const uprightNames = new Set(mathFunctions);

// The words printed inside a formula's box, from its glyphs: runs of letters
// set together in one style. Null when an upright run is neither a scheme
// word nor a function name (a unit, a word of a sentence): not maths this
// reader can set.
function formulaWords(glyphs) {
  const found = [], rows = [];
  for (const glyph of [...glyphs].sort((a, b) => a.origin[0] - b.origin[0])) {
    const row = rows.find((other) => Math.abs(other[0].origin[1] - glyph.origin[1]) < 0.1 * glyph.size && Math.abs(other[0].size - glyph.size) < 0.5);
    if (row) row.push(glyph);
    else rows.push([glyph]);
  }
  for (const row of rows) {
    let run = [];
    const close = () => {
      let word = run.map((glyph) => glyph.c).join("");
      const upright = !isItalic(run[0] ?? {});
      // "their" set against the letter it qualifies ("theirA").
      if (!upright && /^their\p{L}{1,2}$/u.test(word)) word = "their";
      if (run.length > 1 && (schemeWords.includes(word) && (upright || word === "their"))) found.push({ word, x: run[0].origin[0], y: run[0].origin[1] });
      else if (run.length > 1 && upright && !uprightNames.has(word) && !/^\p{Lu}+$/u.test(word)) found.push(null);
      run = [];
    };
    for (const [index, glyph] of row.entries()) {
      const before = run.at(-1);
      // An upright unit symbol after a number ("100Ω", "12.6W", "57°C") is
      // not a variable: the formula would set it as one.
      if (/^[VWCNJAKTFHΩ\u2126]$/.test(glyph.c) && !isItalic(glyph) && !/bold/i.test(glyph.font ?? "") && (/^[\d°]$/.test(row[index - 1]?.c ?? "") ||
           (row[index - 1]?.c === "(" && row[index + 1]?.c === ")" && row.slice(Math.max(0, index - 3), index - 1).some((other) => /\d/.test(other.c)))) &&
          !/^\p{L}$/u.test(row[index + 1]?.c ?? "")) found.push(null);
      if (!/^[A-Za-z]$/.test(glyph.c) || (before && (glyph.bbox[0] - before.bbox[2] > 0.25 * glyph.size || isItalic(glyph) !== isItalic(before)))) close();
      if (/^[A-Za-z]$/.test(glyph.c)) run.push(glyph);
    }
    close();
  }
  return found.includes(null) ? null : found;
}

// A formula that ends in a unit letter printed a space after its number ("(h =) 39 m", "(= 0.025601 u)"), or in a
// bracketed one after a bracketed number ("(4.001505) (u)"): the letter is a unit, upright, no variable.
function unitTail(part, printedAs) {
  const unit = "[mgsNJWVAKCTFHLu\u03a9]", bare = printedAs.match(new RegExp("\\d (" + unit + ")(\\)?)$", "u")), boxed = !bare && printedAs.match(new RegExp("\\d\\) ?\\((" + unit + ")\\)$", "u")),
    found = bare ?? boxed, tail = found && (bare ? found[1] + found[2] : "(" + found[1] + ")");
  return found && part.endsWith(tail) && /\d\)?$/.test(part.slice(0, -tail.length)) ? part.slice(0, -tail.length) + "\\," + tail.replace(found[1], "\\mathrm{" + found[1] + "}") : part;
}

// A formula with scheme words in it, as pieces: a word outside every brace
// and bracket parts the formula and stands between the parts as text; one
// inside (a numerator's "their") is set as \\text. Null when the words
// cannot be found one for one in the LaTeX and in the formula's text.
function partWords(latex, text, words) {
  if (!words.length) return [{ latex: unitTail(latex, text.trim()), text }];
  const names = [...new Set(words.map(({ word }) => word))].sort((a, b) => b.length - a.length),
    count = (value, name) => value.split(name).length - 1;
  // Words in the LaTeX outside its commands, in order.
  const hits = [];
  let depth = 0, fence = 0;
  for (let at = 0; at < latex.length;) {
    const command = latex.slice(at).match(/^\\(?:[A-Za-z]+|.)/)?.[0];
    if (command) {
      if (command === "\\left" || command === "\\begin") fence++;
      if (command === "\\right" || command === "\\end") fence--;
      // An environment's name is no word.
      at += command.length + (/^\\(?:begin|end)$/.test(command) ? (latex.slice(at + command.length).match(/^\{[^}]*\}/)?.[0].length ?? 0) : 0);
      continue;
    }
    if (latex[at] === "{") depth++;
    if (latex[at] === "}") depth--;
    const name = names.find((value) => latex.startsWith(value, at));
    if (name) {
      hits.push({ name, at, open: !depth && !fence });
      at += name.length;
    } else at++;
  }
  for (const name of names) {
    const wanted = words.filter(({ word }) => word === name).length;
    if (hits.filter((hit) => hit.name === name).length !== wanted || count(text, name) !== wanted) return null;
  }
  const places = [];
  for (let at = 0; at < text.length;) {
    const name = names.find((value) => text.startsWith(value, at));
    if (name) places.push(at);
    at += name ? name.length : 1;
  }
  if (places.length !== hits.length) return null;
  const pieces = [];
  let from = 0, textFrom = 0, held = "";
  const close = (to, textTo) => {
    let part = (held + latex.slice(from, to)).trim();
    const printedAs = text.slice(textFrom, textTo).trim();
    held = "";
    part = unitTail(part, printedAs);
    if (!part) return true;
    if (!sound(part)) return false;
    pieces.push(/[\p{L}\p{N}\\]/u.test(part) ? { latex: part, text: printedAs } : { text: printedAs });
    return true;
  };
  for (const [index, hit] of hits.entries()) {
    if (hit.open) {
      if (!close(hit.at, places[index])) return null;
      pieces.push({ text: hit.name, word: true });
      textFrom = places[index] + hit.name.length;
    } else held += latex.slice(from, hit.at) + "\\text{ " + hit.name + " }";
    from = hit.at + hit.name.length;
  }
  return close(latex.length, text.length) ? pieces : null;
}

// How many letters and figures a run shows as scripts: raised or lowered characters of its text, or what stands in the
// scripts of its LaTeX (a command is one sign, a style none).
function scriptMarks({ text = "", latex = null }) {
  if (latex == null) return Array.from(text).filter((char) => superscripts.includes(char) || subscripts.includes(char)).length;
  let count = 0;
  for (let at = 0; at < latex.length; at++) {
    if (!/^[\^_]\{/.test(latex.slice(at, at + 2))) continue;
    let end = at + 2;
    for (let depth = 1; end < latex.length && depth; end++) depth += latex[end] === "{" ? 1 : latex[end] === "}" ? -1 : 0;
    count += (latex.slice(at + 2, end - 1).replace(/\\(?:text|mathrm|mathbf|frac|tfrac|sqrt|left|right|operatorname)(?![a-z])/g, "").replace(/\\[A-Za-z]+/g, "x").match(/[\p{L}\p{N}]/gu) ?? []).length;
    at = end - 1;
  }
  return count;
}

// What a reading must spell: the printed characters, whatever their level.
const printed = (value) => {
  let result = "";
  for (const char of value.replace(/\s+/g, "")) {
    const up = superscripts.indexOf(char), down = subscripts.indexOf(char);
    result += up >= 0 ? "0123456789+-"[up] : down >= 0 ? "0123456789+-"[down] : /[–−‐\u2012]/.test(char) ? "-" : char;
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
      small = glyphs.filter((glyph) => glyph.size < 0.85 * main),
      bars = barsOf(row[0].page).filter((bar) => bar[2] - bar[0] < 4 * main &&
        !glyphs.some((glyph) => glyph.size >= 0.85 * main && withinBarSpan(bar, glyph.bbox, 1)));
    if (small.some((glyph) => bars.some((bar) => {
      const drop = (bar[1] + bar[3]) / 2 - glyph.origin[1];
      return withinBarSpan(bar, glyph.bbox, 1) && drop >= -1.1 * glyph.size && drop <= 0.35 * main;
    }))) return null;
    // (A small figure dash is a charge's minus, as the en dash is: Cl‒.)
    for (const id of Object.keys(raw)) {
      if (!raw[id].some((glyph) => glyph.c === "\u2012" && glyph.size < 0.85 * main)) continue;
      raw[id] = raw[id].map((glyph) => (glyph.c === "\u2012" && glyph.size < 0.85 * main ? { ...glyph, c: "\u2013" } : glyph));
      const small = (span) => (span.size ?? main) < 0.85 * main, swap = (text) => text?.replace(/\u2012/g, "\u2013");
      lines[id] = { spans: lines[id].spans.map((span) => (small(span) ? { ...span, text: swap(span.text), ...(span.decoded_text != null ? { decoded_text: swap(span.decoded_text) } : {}) } : span)) };
    }
    // A short run of small print set on the baseline straight after a letter, a figure or a closing bracket is a
    // subscript told by its size alone (ΔH sol, MgF 2 in a sans face): it is given a subscript's place. A blank of
    // script size before a raised or lowered sign is padding (Cl ⁻).
    for (const id of Object.keys(raw)) {
      const list = raw[id], little = (glyph) => glyph && glyph.c.trim() && glyph.size < 0.8 * main;
      if (!list.some(little)) continue;
      const out = [];
      for (let at = 0; at < list.length; at++) {
        const glyph = list[at];
        if (!glyph.c.trim() && glyph.size < 0.85 * main && little(list[at + 1]) && /^[+\-\u2013\u2212]$/.test(list[at + 1].c)) continue;
        let end = at;
        while (little(list[end]) && /^[\p{L}\p{N}]$/u.test(list[end].c)) end++;
        const before = list[at - 1], flat = (other) => Math.abs(other.origin[1] - before.origin[1]) < 0.03 * main;
        if (end > at && end - at <= 4 && before && before.size >= 0.85 * main && /^[\p{L}\p{N})\]]$/u.test(before.c) && list.slice(at, end).every(flat) && !little(list[end])) {
          for (; at < end; at++) out.push({ ...list[at], origin: [list[at].origin[0], list[at].origin[1] + 0.15 * main] });
          at--;
          continue;
        }
        out.push(glyph);
      }
      raw[id] = out;
    }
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
    // Italic letters printed tight after a formula's closing figure are its variables ("v² = u² + 2as with"), no word.
    read.formulas = read.formulas.map((formula) => {
      const [start, end, latex] = formula, tail = aligned && !/^\\(?:pu|ce)\{/.test(latex) && /\d$/.test(latex) && slice(end).match(/^(\p{L}{1,3})(?=\s|$)/u);
      if (!tail) return formula;
      const letters = Array.from(tail[1]).map((char, at) => ink[places.indexOf(end + at)]);
      return letters.every((glyph, at) => glyph && glyph.c === Array.from(tail[1])[at] && glyph.flags & 2) ? [start, end + letters.length, latex + tail[1]] : formula;
    });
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
  // Built maths of a cell (fractions, roots, integrals, tall brackets,
  // matrices), read by the question-paper display reader on the cell's own
  // lines, glyphs and the rules drawn inside it: no table, no labels.
  function cellDisplays(items) {
    if (items.some((item) => item.split)) return [];
    const found = [];
    for (const index of new Set(items.map((item) => item.page))) {
      const page = pageAt(index), own = items.filter((item) => item.page === index), lines = {}, raw = {};
      for (const item of [...own].sort((a, b) => a.span - b.span)) {
        const glyphs = spansOf(index, item.line)?.[item.span], source = page.lines[item.line];
        if (!glyphs) return [];
        const line = lines[item.line] ??= { ...source, spans: [] };
        line.spans.push(source.spans[item.span]);
        (raw[item.line] ??= []).push(...glyphs);
      }
      for (const line of Object.values(lines)) {
        line.bbox = union(line.spans.map((span) => span.bbox));
        line.text = line.spans.map((span) => span.decoded_text ?? span.text ?? "").join("");
      }
      const cell = union(own.map((item) => item.box)),
        paths = page.paths.filter((path) => path.bbox && path.bbox[0] >= cell[0] - 3 && path.bbox[2] <= cell[2] + 3 &&
          path.bbox[1] >= cell[1] - 2 && path.bbox[3] <= cell[3] + 2);
      for (const display of displayRows(Object.entries(lines), raw, paths)) {
        const ids = new Set(display.ids.map(String));
        found.push({ ...display, page: index, ids, glyphs: [...ids].flatMap((id) => raw[id] ?? []).filter((glyph) => glyph.c.trim()) });
      }
    }
    return found;
  }
  // A condition printed a space after an expression ("k(3x − 5)²  k ≠ 9", one letter that is not some value) is no
  // factor of it: a formula of its own.
  function conditioned(pieces, display) {
    return pieces?.flatMap((piece) => {
      const [, head, condition] = piece.latex?.match(/^(.*[)}\]\d])\s*(\p{L}\\neq ?[-\d.]+)$/u) ?? [];
      if (!head || /[=<>]|\\(?:le|ge|neq|approx|equiv)\b/.test(head)) return [piece];
      const row = [...display.glyphs].sort((a, b) => a.origin[0] - b.origin[0]),
        apart = row.some((glyph, at) => at > 1 && glyph.c === "≠" && row[at - 1].c === condition[0] && row[at - 1].bbox[0] - row[at - 2].bbox[2] > 0.25 * glyph.size);
      return apart ? [{ latex: head }, { text: " " }, { latex: condition }] : [piece];
    });
  }
  // A display as pieces in order: its prose as text, its formulas as LaTeX,
  // scheme words taken out of the formulas. Null when a formula holds words
  // this reader cannot set.
  function displayPieces(display) {
    const characters = Array.from(display.text), pieces = [];
    let at = 0;
    for (const formula of [...display.formulas].sort((a, b) => a.start - b.start)) {
      if (formula.start < at || !sound(formula.latex)) return null;
      const [x0, y0, x1, y1] = formula.box ?? display.box,
        inside = display.glyphs.filter((glyph) => {
          const x = (glyph.bbox[0] + glyph.bbox[2]) / 2, y = (glyph.bbox[1] + glyph.bbox[3]) / 2;
          return x >= x0 - 0.5 && x <= x1 + 0.5 && y >= y0 - 0.5 && y <= y1 + 0.5;
        }),
        words = formulaWords(inside);
      // Two statements set apart on one line ("t = k   s = …") are not one
      // formula: a wide gap between a letter or digit and the next (a
      // matrix sets its entries apart).
      let reach = -Infinity, before = null;
      for (const glyph of formula.latex.includes("\\begin{") ? [] : [...inside].sort((a, b) => a.bbox[0] - b.bbox[0])) {
        // (Two italic letters a word space apart are two statements' too.)
        if (before && /[\p{L}\p{N}]/u.test(before.c) && /[\p{L}\p{N}]/u.test(glyph.c) &&
            glyph.bbox[0] - reach > (/\p{L}/u.test(before.c) && /\p{L}/u.test(glyph.c) && isItalic(before) && isItalic(glyph) && Math.abs(before.origin[1] - glyph.origin[1]) < 0.5 ? 0.25 : 0.7) * glyph.size) return null;
        if (glyph.bbox[2] > reach) { reach = glyph.bbox[2]; before = glyph; }
      }
      // (Where the last letter stands a space after a figure, upright, the printed text says so: a unit's place.)
      const order = inside.filter((glyph) => glyph.c.trim()).sort((a, b) => a.bbox[0] - b.bbox[0]), last = order.findLast((glyph) => /\p{L}/u.test(glyph.c)), ahead = order[order.indexOf(last) - 1],
        apart = last && ahead && /^\d$/.test(ahead.c) && !isItalic(last) && last.bbox[0] - ahead.bbox[2] > 0.18 * last.size && Math.abs(last.origin[1] - ahead.origin[1]) < 0.5;
      const printedAs = characters.slice(formula.start, formula.end).join(""), parts = words && partWords(formula.latex, apart ? printedAs.replace(/(\d)(\p{L}\)?\s*)$/u, "$1 $2") : printedAs, words);
      if (!parts) return null;
      pieces.push({ text: characters.slice(at, formula.start).join("") }, ...parts);
      at = formula.end;
      // Italic letters printed tight after a formula's closing figure are its variables ("v² = u² + 2as with"), no word.
      const closing = order.at(-1), chain = [];
      if (closing && /^\d$/.test(closing.c) && parts.at(-1)?.latex != null && /\d$/.test(parts.at(-1).latex)) {
        for (const glyph of display.glyphs.filter((other) => other.c.trim() && other.bbox[0] >= closing.bbox[2] - 0.5 && Math.abs(other.origin[1] - closing.origin[1]) < 0.5).sort((a, b) => a.bbox[0] - b.bbox[0])) {
          if (glyph.bbox[0] - (chain.at(-1) ?? closing).bbox[2] > 0.15 * closing.size || !/^\p{L}$/u.test(glyph.c) || !isItalic(glyph)) break;
          chain.push(glyph);
        }
        const letters = chain.map((glyph) => glyph.c).join(""), rest = characters.slice(at).join(""), lead = rest.length - rest.trimStart().length;
        if (chain.length && chain.length <= 3 && rest.trimStart().startsWith(letters) && !/^\p{L}/u.test(rest.trimStart().slice(letters.length))) {
          parts.at(-1).latex += letters;
          at += lead + Array.from(letters).length;
        }
      }
    }
    pieces.push({ text: characters.slice(at).join("") });
    return pieces.filter((piece) => piece.latex || piece.text);
  }
  // Prose beside a formula is spaced as the plain text spaces it: the
  // display reader spaces by glyph gaps, the plain text by spans and their
  // blanks ("and b", "oe isw"). `plain` is the plain text of the rows the
  // display stands for; a raised or lowered character may sit in another of
  // those rows, so it is looked for with and without the scripts.
  function respaced(value, plain) {
    const marks = [], gaps = [];
    let gap = false;
    for (const char of plain) {
      if (!char.trim()) { gap = true; continue; }
      marks.push(printed(char));
      gaps.push(gap);
      gap = false;
    }
    const own = Array.from(value).filter((char) => char.trim()),
      script = (char) => superscripts.includes(char) || subscripts.includes(char);
    for (const dropped of [false, true]) {
      const wanted = own.filter((char) => !dropped || !script(char)).map(printed);
      if (!wanted.length) break;
      for (let start = 0; start + wanted.length <= marks.length; start++) {
        if (!wanted.every((char, index) => marks[start + index] === char)) continue;
        let result = "", index = 0;
        for (const char of own) {
          if (dropped && script(char)) { result += char; continue; }
          result += (index && gaps[start + index] ? " " : "") + char;
          index++;
        }
        return (/^\s/.test(value) ? " " : "") + result + (/\s$/.test(value) ? " " : "");
      }
    }
    return value.replace(/\s+/g, " ");
  }
  // (A span cut between two columns has no glyphs of its own here.)
  // The size most of a cell is printed in (a tall bracket is larger).
  const mainSize = (items) => {
    const sizes = new Map();
    for (const item of items) sizes.set(Math.round(item.size * 2) / 2, (sizes.get(Math.round(item.size * 2) / 2) ?? 0) + item.text.trim().length);
    return [...sizes].sort((a, b) => b[1] - a[1])[0][0];
  };
  const glyphsOf = (item) => (item.split ? null : spansOf(item.page, item.line)?.[item.span]?.filter((glyph) => glyph.c.trim()) ?? null),
    baselineOf = (item) => pageAt(item.page).lines[item.line].spans[item.span].origin?.[1] ?? item.box[3];
  // The top or bottom of a plain fraction as LaTeX: one row of numbers,
  // letters, signs and round brackets, with its powers and scheme words.
  // Null for anything else (a root, a relation, a quantity, a second level).
  function partLatex(list) {
    const rows = fragmentRows(list);
    if (rows.length !== 1) return null;
    // Spans may overlap ("k n( −1)" for k(n − 1)): a part not read for
    // scripts is its glyphs from left to right, which must be of one size.
    const read = rowScripts(rows[0]), glyphs = list.flatMap((item) => glyphsOf(item) ?? []).sort((a, b) => a.bbox[0] - b.bbox[0]),
      text = read?.text ?? glyphs.map((glyph) => glyph.c).join(""), words = formulaWords(glyphs);
    if (!read && glyphs.some((glyph) => Math.abs(glyph.size - glyphs[0].size) > 0.5)) return null;
    if (read?.formulas.length || !words || !new RegExp("^[\\p{L}\\p{N}\\s+\\-−–×÷±().," + superscripts + subscripts + "]+$", "u").test(text)) return null;
    const names = [...new Set(words.map(({ word }) => word))].sort((a, b) => b.length - a.length);
    let latex = text;
    for (const [index, name] of names.entries()) {
      if (latex.split(name).length - 1 !== words.filter(({ word }) => word === name).length) return null;
      latex = latex.replaceAll(name, String.fromCodePoint(0xe100 + index));
    }
    latex = latex.replace(new RegExp("(?<![A-Za-z])(" + mathFunctions.join("|") + ")(?![a-z])", "g"), (name) => functionLatex(name));
    latex = greekLatex(operatorLatex(scriptLatex(scriptLatex(latex, superscripts, "^"), subscripts, "_")).replaceAll("±", "\\pm "));
    names.forEach((name, index) => { latex = latex.replaceAll(String.fromCodePoint(0xe100 + index), "\\text{ " + name + " }"); });
    return sound(latex) ? latex.trim() : null;
  }
  // Plain fractions among the spans no display read: a short level rule with
  // spans centred over it and under it, each wholly within its width. Null
  // when a span lies across a rule's end or belongs to two rules (a fraction
  // inside a fraction, a root's bar): nothing is read then.
  function cellFractions(free) {
    const found = [];
    for (const index of new Set(free.map((item) => item.page))) {
      const own = free.filter((item) => item.page === index).map((item) => {
        // A span cut between two columns is known by its part's box only,
        // and is no part of a fraction.
        if (item.split) return { item, ink: item.box, y: baselineOf(item), cut: true };
        const glyphs = glyphsOf(item);
        return glyphs?.length ? { item, ink: union(glyphs.map((glyph) => glyph.bbox)), y: baselineOf(item) } : null;
      });
      if (own.includes(null)) return null;
      if (!own.length) continue;
      const cell = union(own.map(({ ink }) => ink)), seen = [], largest = Math.max(...own.map(({ item }) => item.size));
      for (const bar of barsOf(index)) {
        if (bar[0] < cell[0] - 3 || bar[2] > cell[2] + 3 || bar[1] < cell[1] - 2 || bar[3] > cell[3] + 2) continue;
        if (seen.some((other) => other.every((value, k) => Math.abs(value - bar[k]) < 0.6))) continue;
        seen.push(bar);
        const y = (bar[1] + bar[3]) / 2, middle = (bar[0] + bar[2]) / 2, sides = [[], []];
        let across = false;
        for (const { item, ink, y: baseline, cut } of own) {
          const size = item.size, side = baseline >= y - size - 1 && baseline <= y + 0.5 ? 0 : baseline > y + 0.45 * size && baseline <= y + 1.35 * size ? 1 : -1;
          if (ink[2] <= bar[0] || ink[0] >= bar[2]) continue;
          // A script set apart over or under the bar's span (the ² of d²y)
          // belongs to the fraction and was not placed.
          if (side < 0 && item.size < 0.85 * largest && baseline >= y - 2 * largest && baseline <= y + 1.6 * largest) across = true;
          if (side < 0) continue;
          if (cut || ink[0] < bar[0] - 0.15 * size || ink[2] > bar[2] + 0.15 * size) across = true;
          else sides[side].push({ item, ink });
        }
        // A rule with print on one side only (a root's bar, an underline,
        // half a fraction) is structure this reader has not read.
        if (!sides[0].length && !sides[1].length) continue;
        if (across || !sides[0].length || !sides[1].length) return null;
        const centred = (side) => {
          const box = union(side.map(({ ink }) => ink));
          return barOffset(bar, box) <= 0.2 * (bar[2] - bar[0]) + 1;
        };
        const parts = sides.map((side) => partLatex(side.map(({ item }) => item)));
        if (!centred(sides[0]) || !centred(sides[1]) || parts.includes(null)) return null;
        found.push({
          page: index, x: middle, y, items: sides.flat().map(({ item }) => item), size: Math.max(...sides.flat().map(({ item }) => item.size)),
          top: Math.min(...sides[0].map(({ ink }) => ink[1])), bottom: Math.max(...sides[1].map(({ item }) => baselineOf(item))),
          latex: fractionLatex(parts[0], parts[1]),
        });
      }
    }
    const taken = found.flatMap((fraction) => fraction.items);
    return new Set(taken).size === taken.length ? found : null;
  }
  // Tall brackets set in pieces (⎛ ⎜ ⎝) among the spans no display read:
  // each column of pieces with its top and bottom, and a raised number or
  // letter set against a closing column's top (its power). Null when a
  // column is incomplete or a span mixes an end piece with other print.
  function cellBrackets(free) {
    const columns = [], only = new Set();
    for (const item of free) {
      if (item.split && !/[\u239b-\u23ae\u2320\u2321]/.test(item.text)) continue;
      const glyphs = glyphsOf(item);
      if (!glyphs) return null;
      // A brace or an integral set in pieces is structure not read here.
      if (glyphs.some((glyph) => /[\u23a7-\u23ae\u2320\u2321]/.test(glyph.c))) return null;
      const pieces = glyphs.filter((glyph) => pieceSet.includes(glyph.c));
      if (!pieces.length) continue;
      if (pieces.length === glyphs.length) only.add(item);
      else if (pieces.some((glyph) => pieceSet.indexOf(glyph.c) % 3 !== 1)) return null;
      for (const glyph of pieces) {
        const kind = Math.floor(pieceSet.indexOf(glyph.c) / 3),
          column = columns.find((other) => other.page === item.page && other.kind === kind && Math.abs(other.x - glyph.bbox[0]) < 1.5);
        if (column) column.pieces.push({ glyph, item });
        else columns.push({ page: item.page, kind, x: glyph.bbox[0], pieces: [{ glyph, item }] });
      }
    }
    for (const column of columns) {
      column.pieces.sort((a, b) => a.glyph.bbox[1] - b.glyph.bbox[1]);
      const first = column.pieces[0].glyph, last = column.pieces.at(-1).glyph;
      if (pieceSet.indexOf(first.c) % 3 !== 0 || pieceSet.indexOf(last.c) % 3 !== 2) return null;
      Object.assign(column, {
        top: first.bbox[1], bottom: last.bbox[3], right: Math.max(...column.pieces.map(({ glyph }) => glyph.bbox[2])),
        size: first.size, char: cellSides[column.kind].char, middle: column.pieces.find(({ item }) => !only.has(item)) ?? null, power: null,
      });
    }
    // An opening column and the closing column it reaches are a pair.
    columns.sort((x, y) => x.x - y.x);
    for (const column of columns.filter((value) => value.kind % 2 === 0)) {
      const close = columns.find((other) => other.page === column.page && other.kind === column.kind + 1 && other.x > column.x && !other.open &&
        Math.min(other.bottom, column.bottom) - Math.max(other.top, column.top) > 0.5 * (column.bottom - column.top));
      if (!close) return null;
      close.open = column;
      column.close = close;
    }
    if (columns.some((column) => column.kind % 2 && !column.open)) return null;
    for (const column of columns.filter((value) => value.kind % 2)) {
      const power = free.filter((item) => !only.has(item) && item.page === column.page && item.box[0] >= column.x + 0.2 * column.size &&
        item.box[0] <= column.right + 0.6 * column.size && baselineOf(item) > column.top - 0.5 * column.size &&
        baselineOf(item) < (column.top + column.bottom) / 2 - 0.2 * column.size && /^[\p{L}\p{N}+\-−–[\]]{1,6}$/u.test(item.text.trim()));
      if (power.length === 1) column.power = power[0];
    }
    return { columns, only };
  }
  // The cell's lines in order: displays for the rows they read, every other
  // row read for its scripts, each plain fraction set into the row whose
  // maths axis its bar lies on and each tall bracket into the row it stands
  // around. Null when one of them has no certain place.
  function compose(items, displays, fractions, brackets, merge) {
    const parts = new Set([...fractions.flatMap((fraction) => fraction.items), ...(brackets?.only ?? []),
        ...(brackets?.columns ?? []).flatMap((column) => column.power ?? [])]),
      rows = fragmentRows(items.filter((item) => !parts.has(item))),
      holders = (row) => [...new Set(row.map((item) => displays.find(({ display }) => display.page === item.page && display.ids.has(String(item.line)))))].filter(Boolean),
      baseline = (row) => Math.max(...row.map(baselineOf)), sizeOf = (row) => Math.max(...row.map((item) => item.size)),
      lines = [], placed = new Set(), hosts = new Map(), alone = [], merged = new Set(),
      main = mainSize(items);
    // A power set over a tall bracket stands on a row of its own above the
    // print it belongs to ("2" over "(x − a) + …"): the small row joins the
    // row under it, where it is read as a raised number.
    for (let index = 0; merge && index + 1 < rows.length; index++) {
      const row = rows[index], below = rows[index + 1], above = rows[index - 1], drop = baseline(below) - baseline(row);
      // Not a row of lowered numbers under the row before it, and not over
      // the top of a bracket set in pieces.
      if ([...row, ...below].some((item) => item.split)) continue;
      if ((above && above[0].page === row[0].page && baseline(row) - baseline(above) < 0.6 * main) || /[\u239b-\u23ae]/.test(rowText(below))) continue;
      if (!row.every((item) => item.size < 0.85 * main) || below.every((item) => item.size < 0.85 * main) || holders(row).length || holders(below).length ||
          below[0].page !== row[0].page || drop < 0.25 * main || drop > 1.2 * main || !/^[\p{N}+\-−–]{1,4}$/u.test(rowText(row).replace(/\s/g, ""))) continue;
      below.push(...row);
      below.sort((a, b) => a.box[0] - b.box[0]);
      rows.splice(index--, 1);
      merged.add(below);
    }
    const host = (row, value) => hosts.set(row, [...(hosts.get(row) ?? []), value]);
    for (const fraction of fractions) {
      const row = rows.find((other) => other[0].page === fraction.page && !holders(other).length &&
        baseline(other) - 0.05 * sizeOf(other) > fraction.y && baseline(other) - 0.5 * sizeOf(other) <= fraction.y);
      // The bar of a fraction in a power lies higher, and finds no row; a
      // row of small print (a power's own sign) is no place for one.
      if (row && sizeOf(row) < 0.85 * main) return null;
      // One with no row of its own stands alone on its lines.
      if (!row && rows.some((other) => other[0].page === fraction.page && other.some((item) => baselineOf(item) + 0.2 * item.size > fraction.top && baselineOf(item) - item.size < fraction.bottom))) return null;
      if (row) host(row, { x: fraction.x, latex: fraction.latex });
      else alone.push(fraction);
    }
    for (const column of brackets?.columns ?? []) {
      // A pair stands around one row: the row of what is printed between its
      // columns, or, around a fraction alone, the row its middle lies on.
      const open = column.open ?? column, close = open.close, axis = (open.top + open.bottom) / 2,
        inside = rows.filter((other) => other.some((item) => item.page === open.page && (item.box[0] + item.box[2]) / 2 > open.x && (item.box[0] + item.box[2]) / 2 < close.x &&
          baselineOf(item) > open.top - 0.2 * open.size && baselineOf(item) < open.bottom + 0.2 * open.size)),
        near = rows.filter((other) => other[0].page === open.page && Math.abs(baseline(other) - 0.3 * sizeOf(other) - axis) < 0.75 * sizeOf(other)),
        row = inside.length === 1 ? inside[0] : !inside.length && near.length === 1 ? near[0] : null;
      if (!row || holders(row).length || (column.middle && !row.includes(column.middle.item))) return null;
      const power = column.power?.text.trim() ?? "",
        raised = /^[\d+\-−–]+$/.test(power) ? Array.from(power, (char) => superscripts["0123456789+-".indexOf(char.replace(/[−–]/, "-"))]).join("") : power && "^" + power;
      host(row, { x: column.x, char: column.char + raised, closes: column.kind % 2 === 1, glyph: column.middle?.glyph ?? null });
    }
    rows.forEach((row, order) => {
      const held = holders(row);
      for (const value of held.filter((other) => !placed.has(other)).sort((a, b) => a.display.box[0] - b.display.box[0])) {
        placed.add(value);
        const plain = rows.filter((other) => holders(other).includes(value)).map(rowText).join("\n"), line = [];
        value.pieces.forEach((piece, index) => {
          if (piece.latex != null) return line.push({ latex: piece.latex });
          // Words stand clear of the formulas beside them.
          const before = value.pieces[index - 1], after = value.pieces[index + 1];
          let text = piece.word ? piece.text : respaced(piece.text, plain);
          if (before?.latex != null && /^[\p{L}\p{N}(\[]/u.test(text)) text = " " + text;
          if (after?.latex != null && /[\p{L}\p{N})\],;:]$/u.test(text)) text += " ";
          if (piece.word && before?.word) text = " " + text;
          line.push({ text });
        });
        if (line[0]?.latex == null) line[0].text = line[0].text.replace(/^\s+/, "");
        if (line.at(-1)?.latex == null) line.at(-1).text = line.at(-1).text.replace(/\s+$/, "");
        lines.push({ order, x: value.display.box[0], runs: line });
      }
      if (held.length) return;
      const read = rowScripts(row), characters = Array.from(read?.text ?? rowText(row)),
        formulas = (read?.formulas ?? []).map(([start, end, latex]) => ({ start, end, latex })), own = hosts.get(row) ?? [];
      if (!own.length && !merged.has(row)) return lines.push({ order, x: row[0].box[0], runs: textRuns(characters.join(""), formulas) });
      // The row's characters are its glyphs from left to right: what is set
      // into it goes between the characters its place lies between, a
      // closing bracket against the character before it.
      if (row.some((item) => item.split)) return lines.push(null);
      const glyphs = row.flatMap((item) => glyphsOf(item) ?? []).sort((a, b) => a.bbox[0] - b.bbox[0]), marks = [];
      characters.forEach((char, index) => { if (char.trim()) marks.push(index); });
      // Overlapping spans may be out of order in the text ("−×4" for −4×,
      // "sec (12 − x)" for sec²(1 − x)): the row is then its glyphs from
      // left to right, a raised or lowered number as a script.
      if ((merged.has(row) && !read) || glyphs.length !== marks.length || glyphs.some((glyph, index) => printed(glyph.c) !== printed(characters[marks[index]]))) {
        const level = baseline(row);
        let text = "", last = null;
        for (const glyph of row.flatMap((item) => spansOf(item.page, item.line)?.[item.span] ?? []).sort((a, b) => a.bbox[0] - b.bbox[0])) {
          if (!glyph.c.trim()) { if (last) text = text.replace(/ ?$/, " "); continue; }
          if (last && !text.endsWith(" ") && glyph.bbox[0] - last.bbox[2] > 0.25 * main) text += " ";
          const shift = glyph.size < 0.85 * main ? (glyph.origin[1] - level) / main : 0, at = "0123456789+-".indexOf(glyph.c.replace(/[−–]/, "-"));
          // A small glyph on or under a short rule is half a small fraction.
          const middle = (glyph.bbox[0] + glyph.bbox[2]) / 2,
            halved = Math.abs(shift) >= 0.12 && barsOf(row[0].page).some((bar) => bar[2] - bar[0] < 4 * main && bar[0] - 1 <= middle && middle <= bar[2] + 1 &&
              (bar[1] + bar[3]) / 2 - glyph.origin[1] >= -1.1 * glyph.size && (bar[1] + bar[3]) / 2 - glyph.origin[1] <= 0.35 * main);
          // Scripts side by side on two levels are stacked (the 1 and 2
          // of a half set without a bar): not a number.
          const stacked = Math.abs(shift) >= 0.12 && last?.script && Math.abs(last.origin[1] - glyph.origin[1]) > 0.1 * main;
          if (halved || stacked || (Math.abs(shift) >= 0.12 && at < 0)) return lines.push(null);
          text += Math.abs(shift) >= 0.12 ? (shift > 0 ? subscripts : superscripts)[at] : glyph.c;
          last = { ...glyph, script: Math.abs(shift) >= 0.12 };
        }
        characters.splice(0, characters.length, ...Array.from(text.trim()));
        formulas.length = 0;
        marks.length = 0;
        characters.forEach((char, index) => { if (char.trim()) marks.push(index); });
        if (read || glyphs.length !== marks.length) return lines.push(null);
      }
      const events = [];
      for (const value of own.filter((other) => other.glyph)) {
        const at = marks[glyphs.indexOf(value.glyph)];
        if (at == null || characters[at] !== value.glyph.c) return lines.push(null);
        characters[at] = value.char;
      }
      const set = own.filter((other) => !other.glyph).sort((a, b) => a.x - b.x)
        .map((value) => ({ ...value, slot: glyphs.filter((glyph) => (glyph.bbox[0] + glyph.bbox[2]) / 2 < value.x).length }));
      for (const [index, value] of set.entries()) {
        const early = set.slice(0, index + 1).filter((other) => other.slot === value.slot).every((other) => other.closes),
          at = early ? (value.slot ? marks[value.slot - 1] + 1 : 0) : marks[value.slot] ?? characters.length;
        if (formulas.some(({ start, end }) => start < at && at < end)) return lines.push(null);
        events.push({ at, value });
      }
      const out = [], moved = [];
      for (let index = 0; index <= characters.length; index++) {
        for (const { value } of events.filter((event) => event.at === index)) {
          if (value.latex == null) { out.push(...Array.from(value.char).map((char) => ({ char, closer: value.closes }))); continue; }
          if (out.length && out.at(-1).char?.trim() && !/[(\[]/.test(out.at(-1).char)) out.push({ char: " " });
          out.push({ char: "\ue000", latex: value.latex });
        }
        if (out.at(-1)?.closer && /[\p{L}\p{N}]/u.test(characters[index] ?? "")) out.push({ char: " " });
        moved.push(out.length);
        if (index === characters.length) break;
        if (out.at(-1)?.latex != null && characters[index].trim() && !/[)\],.;:]/.test(characters[index])) out.push({ char: " " }), moved[index] = out.length;
        out.push({ char: characters[index] });
      }
      const all = [...formulas.map(({ start, end, latex }) => ({ start: moved[start], end: moved[end - 1] + 1, latex })),
        ...out.flatMap((token, index) => (token.latex != null ? [{ start: index, end: index + 1, latex: token.latex }] : []))];
      lines.push({ order, x: row[0].box[0], runs: textRuns(out.map((token) => token.char).join(""), all.sort((a, b) => a.start - b.start)) });
    });
    if (lines.includes(null)) return null;
    for (const fraction of alone) {
      const next = rows.findIndex((row) => row[0].page > fraction.page || (row[0].page === fraction.page && baseline(row) > fraction.y));
      lines.push({ order: (next < 0 ? rows.length : next) - 0.5, x: fraction.x, runs: [{ latex: fraction.latex }], alone: fraction });
    }
    const runs = [];
    lines.sort((a, b) => a.order - b.order || a.x - b.x).forEach((line, index) => {
      // Fractions standing alone side by side are one line.
      const before = lines[index - 1], joined = before?.alone && line.alone && before.alone.page === line.alone.page && Math.abs(before.alone.y - line.alone.y) < 1;
      for (const run of [...(index ? [{ text: joined ? " " : "\n" }] : []), ...line.runs]) {
        if (run.latex == null && runs.at(-1) && runs.at(-1).latex == null) runs.at(-1).text += run.text;
        else if (run.latex != null || run.text) runs.push(run.latex != null ? { latex: run.latex } : { text: run.text });
      }
    });
    return runs;
  }
  // Level rules of a page, each stroke apart.
  const rules = new Map();
  const rulesOf = (index) => rules.get(index) ?? rules.set(index, pageAt(index).paths.flatMap(drawnRules)).get(index);
  // Upright rules of a page: the sides of a table's cells.
  const borders = new Map();
  const bordersOf = (index) => borders.get(index) ?? borders.set(index, pageAt(index).paths.map((path) => path.visibleBox ?? path.bbox)
    .filter((box) => box && box[2] - box[0] <= 1.5 && box[3] - box[1] > 6)).get(index);
  // A rule close under upright words is their underline: a fraction's bar stands a third of the print's size and more
  // under what it carries, an underline a sixth.
  const underlines = (rule, glyphs) => {
    const over = glyphs.filter((glyph) => !glyph.closed && (glyph.x0 + glyph.x1) / 2 > rule.x0 - 1 && (glyph.x0 + glyph.x1) / 2 < rule.x1 + 1 && glyph.base <= rule.y + 0.5 && rule.y - glyph.base < 0.24 * glyph.size)
      .sort((p, q) => p.x0 - q.x0), print = over.map((glyph, at) => (at && (glyph.gap || glyph.x0 - over[at - 1].x1 > 0.14 * glyph.size) ? " " : "") + (glyph.italic ? "\u0001" : glyph.c)).join("");
    return (print.match(/\p{L}{2,}/gu) ?? []).some((word) => !uprightNames.has(word) && (word.length > 2 || schemeWords.includes(word) || /^(?:if|of|is|in|at|on|by|no|as)$/.test(word)));
  };
  // Drawn radical signs of a page, in reading coordinates.
  const radicals = new Map();
  const radicalsOf = (index) => radicals.get(index) ?? radicals.set(index, pageAt(index).paths.map(drawnRadical).filter(Boolean)
    .filter((radical, at, all) => all.findIndex((other) => Math.abs(other.end - radical.end) < 1 && Math.abs(other.top - radical.top) < 1 && Math.abs(other.start - radical.start) < 1) === at)).get(index);
  // The cell by its bands (scheme-blocks.js): a band of built maths is read
  // from its glyphs, every other band keeps the reading of its rows. Null
  // when no band was read that way.
  const arrowed = (ink) => {
    const heights = ink.columns.map((column) => (column ? column[1] - column[0] : 0)), shaft = heights.slice(0, 8);
    return !ink.turned && ink.box[2] - ink.box[0] > 3 * (ink.box[3] - ink.box[1]) && shaft.every((height) => height > 0 && height <= 0.45) &&
      Math.max(heights[10], heights[11]) >= 0.8;
  };
  // A relation sign drawn as a picture, known by its shape (awaiting the
  // owner's confirmation): a wedge closing to a third of its height at one
  // end is the slanted "at least" or "at most"; a thin wave, risen at the
  // left and sunk at the right, is the tilde.
  const drawnSign = (ink) => {
    if (ink.turned || ink.columns.some((column) => !column)) return null;
    const wide = ink.box[2] - ink.box[0], high = ink.box[3] - ink.box[1], heights = ink.columns.map(([top, bottom]) => bottom - top);
    if (wide > 0.6 * high && wide < 1.1 * high && high > 5) {
      const even = (list) => list.every((height, at) => !at || height <= list[at - 1] + 0.02) && list[0] >= 0.95 && list.at(-1) > 0.25 && list.at(-1) < 0.45 &&
        ink.columns.every(([top, bottom]) => Math.abs(top + bottom - 1) < 0.08);
      if (even(heights)) return "\u2a7e";
      if (even([...heights].reverse())) return "\u2a7d";
    }
    // A level stroke over a plus is the minus-or-plus, one under it the plus-or-minus: the plus's bar reaches as far
    // as the stroke at both sides, its stem to the other end in the middle only. The double-struck R stands on two
    // full stems, its leg running out to the right (awaiting the owner's confirmation).
    if (wide > 0.75 * high && wide < 1.2 * high && high > 5) {
      const sides = [0, 1, 2, 3, 8, 9, 10, 11].map((at) => ink.columns[at]), foot = (level) => (level > 0.5 ? 1 : 0),
        crossed = (level, end) => sides.every((column) => Math.abs(column[end] - level) < 0.04) && [5, 6].some((at) => Math.abs(ink.columns[at][end] - foot(level)) < 0.04);
      if (ink.columns.every(([top]) => top <= 0.04) && sides[0][1] > 0.55 && sides[0][1] < 0.72 && crossed(sides[0][1], 1)) return "\u2213";
      if (ink.columns.every(([, bottom]) => bottom >= 0.96) && sides[0][0] > 0.28 && sides[0][0] < 0.45 && crossed(sides[0][0], 0)) return "\u00b1";
      if (ink.columns.slice(0, 6).every(([top, bottom]) => top <= 0.02 && bottom >= 0.98) && ink.columns[6][0] <= 0.02 && ink.columns[6][1] > 0.7 && ink.columns[6][1] < 0.85 &&
          ink.columns[7][1] > ink.columns[6][1] && ink.columns[7][1] < 0.96 && ink.columns.slice(8).every(([top, bottom], at, list) => bottom >= 0.98 && (!at || top >= list[at - 1][0])) && ink.columns[11][0] > 0.85) return "\u211d";
    }
    if (wide > 3.5 * high && wide < 6 * high && wide > 3 && heights.reduce((sum, height) => sum + height, 0) <= 0.75 * heights.length &&
        Math.max(...ink.columns.slice(2, 5).map((column) => column[1])) <= 0.65 && Math.min(...ink.columns.slice(7, 10).map((column) => column[0])) >= 0.35) return "\u223c";
    return null;
  };
  // Drawn signs of a cell that its runs do not show: a plain row never shows
  // a drawn root, arrow or other small picture, and silence would pass the
  // row off as complete. The runs then end with a note in words.
  // (The pictures the band reader gave a place in the cell it last read.)
  let taken = { arrows: 0, others: 0 };
  function noted(items, runs) {
    if (!runs?.length) return runs;
    let roots = 0, arrows = 0, others = 0;
    // (What each root's bar and each arrow covers, where that is print of one line.)
    const covered = { roots: [], arrows: [] }, order = [];
    for (const index of new Set(items.map((item) => item.page))) {
      const own = items.filter((item) => item.page === index), cell = union(own.map((item) => item.box)),
        inside = (x0, y0, x1, y1) => x0 >= cell[0] - 8 && x1 <= cell[2] + 8 && y0 >= cell[1] - 2 && y1 <= cell[3] + 2,
        glyphs = own.flatMap((item) => (item.split ? [] : glyphsOf(item) ?? [])).filter((glyph) => glyph.c.trim()),
        under = (x0, x1, y0, y1) => {
          const list = glyphs.filter((glyph) => (glyph.bbox[0] + glyph.bbox[2]) / 2 > x0 && (glyph.bbox[0] + glyph.bbox[2]) / 2 < x1 && glyph.origin[1] > y0 && glyph.origin[1] < y1).sort((a, b) => a.bbox[0] - b.bbox[0]);
          return list.length && list.every((glyph) => Math.abs(glyph.origin[1] - list[0].origin[1]) < 0.5 && Math.abs(glyph.size - list[0].size) < 0.5) ? { text: list.map((glyph) => glyph.c).join(""), first: list[0] } : null;
        };
      // (The cell's glyphs in reading order: row by row, each from left to right.)
      for (const row of fragmentRows(own)) order.push(...row.flatMap((item) => (item.split ? [] : glyphsOf(item) ?? [])).filter((glyph) => glyph.c.trim()).sort((a, b) => a.bbox[0] - b.bbox[0]));
      for (const radical of radicalsOf(index).filter((value) => inside(value.left, value.top, value.end, value.bottom))) {
        roots += 1;
        covered.roots.push(under(radical.start - 0.5, radical.end + 0.5, radical.top, radical.bottom + 0.35 * mainSize(items)));
      }
      for (const ink of (pageAt(index).inks ?? []).filter((value) => inside(value.box[0], value.box[1], value.box[2] - 2 * mainSize(items), value.box[3]))) {
        if (!arrowed(ink)) { others += 1; continue; }
        arrows += 1;
        covered.arrows.push(under(ink.box[0] - 1, ink.box[2] + 1, ink.box[3], ink.box[3] + 1.2 * mainSize(items)));
      }
    }
    if (!roots && !arrows && !others) return runs;
    const shown = (pattern) => runs.reduce((n, run) => n + ((run.latex ?? run.text).match(pattern)?.length ?? 0), 0);
    let lost = { roots: roots - shown(/\\sqrt|\\surd|[\u221a\u221b\u221c]/g), arrows: arrows - taken.arrows };
    // A sign the runs do not show is set where its ink is: what it covers, printed once in the cell's plain text
    // (or once for each such sign), is wrapped there, so that a plain row never reads as other maths
    // ("s = 150" for s = √150). Only a sign with no such place is left to the note at the end.
    const place = (kind, wrap) => {
      const all = covered[kind];
      if (lost[kind] !== all.length || !all.length) return;
      for (const value of new Set(all.filter(Boolean).map((found) => found.text))) {
        const escaped = Array.from(value, (char) => char.replace(/[.*+?^${}()|[\]\\\/]/g, "\\$&")).join("\\s*"),
          edge = /^[\p{L}\p{N}]/u.test(value) ? "(?<![\\p{L}\\p{N}.])" : "", close = /[\p{L}\p{N}]$/u.test(value) ? "(?![\\p{L}\\p{N}]|\\.\\d)" : "",
          pattern = new RegExp(edge + escaped + close, "gu"), same = all.filter((other) => other?.text === value), wanted = same.length,
          printed = runs.reduce((n, run) => n + (run.latex == null ? run.text.match(pattern)?.length ?? 0 : 0), 0);
        // (Printed more often than it is covered: the covered ones are told by their turn among the cell's glyphs, where the runs print them all.)
        let turns = null;
        if (printed !== wanted) {
          const starts = [...order.map((glyph) => glyph.c).join("\u0001").matchAll(new RegExp(edge + Array.from(value, (char) => char.replace(/[.*+?^${}()|[\]\\\/]/g, "\\$&")).join("\u0001") + close, "gu"))]
            .map((match) => match.index / 2);
          if (starts.length !== printed || order.some((glyph) => Array.from(glyph.c).length !== 1)) continue;
          turns = new Set(same.map((found) => starts.indexOf(order.indexOf(found.first))));
          if (turns.has(-1) || turns.size !== wanted) continue;
        }
        let turn = -1;
        runs = runs.flatMap((run) => {
          if (run.latex != null) return [run];
          const out = [];
          let at = 0;
          for (const match of run.text.matchAll(pattern)) {
            turn += 1;
            if (turns && !turns.has(turn)) continue;
            if (match.index > at) out.push({ text: run.text.slice(at, match.index) });
            out.push(wrap(match[0].replace(/\s+/g, "")));
            at = match.index + match[0].length;
          }
          if (at < run.text.length) out.push({ text: run.text.slice(at) });
          return out;
        });
        lost[kind] -= wanted;
      }
    };
    const simple = (value) => /^[\p{L}\p{N}.+\-\u2212\u00d7 ]+$/u.test(value);
    place("roots", (value) => (simple(value) ? { latex: rootLatex(value.replace(/\u2212/g, "-").replace(/\u00d7/g, "\\times ")) } : { text: "\u221a(" + value + ")" }));
    place("arrows", (value) => (/^[A-Za-z]{1,3}$/.test(value) ? { latex: "\\overrightarrow{" + value + "}" } : { text: "[arrow over: " + value + "]" }));
    const missing = [[lost.roots, "root sign", "root signs"], [lost.arrows, "arrow over letters", "arrows over letters"], [others - taken.others, "small drawn mark", "small drawn marks"]].filter(([count]) => count > 0);
    if (!missing.length) return runs;
    return [...runs, { text: " [not read here: " + missing.map(([count, one, many]) => (["a", "two", "three"][count - 1] ?? "several") + " " + (count > 1 ? many : one)).join(", ") + "]" }];
  }
  function banded(items, displays) {
    const main = mainSize(items), out = [], used = { arrows: 0, others: 0 };
    let gained = false;
    for (const index of [...new Set(items.map((item) => item.page))].sort((a, b) => a - b)) {
      const own = items.filter((item) => item.page === index), glyphs = [];
      for (const item of own) {
        // A span cut between two columns: its glyphs are those in its part's box.
        // Where a line's text is not what its glyphs spell (text replaced
        // by the document's own reading), a line of one span is its glyphs.
        const whole = pageAt(index).lines[item.line]?.spans.length === 1 ? pageAt(index).raw[item.line] : null;
        const list = (spansOf(index, item.line)?.[item.span] ?? whole)
          ?.filter((glyph) => !item.split || ((glyph.bbox[0] + glyph.bbox[2]) / 2 > item.box[0] - 0.5 && (glyph.bbox[0] + glyph.bbox[2]) / 2 < item.box[2] + 0.5));
        if (!list?.some((glyph) => glyph.c.trim())) {
          // A span cut between two columns holds its place, unread.
          glyphs.push({ c: item.text, x0: item.box[0], x1: item.box[2], base: baselineOf(item), size: item.size, box: item.box, item, closed: true });
          continue;
        }
        let gap = /^\s/.test(item.text);
        for (const glyph of list) {
          if (!glyph.c.trim()) { gap = true; continue; }
          glyphs.push({ c: glyph.c, x0: glyph.bbox[0], x1: glyph.bbox[2], base: glyph.origin[1], size: glyph.size, italic: isItalic(glyph),
            bold: /bold/i.test(glyph.font ?? ""), extra: /MT ?Extra/i.test(glyph.font ?? ""), box: glyph.bbox, gap, item,
            ...(glyph.font === "drawn outline" ? { sign: glyph.radicand ?? (glyph.extent != null ? [glyph.bbox[2], glyph.bbox[1], glyph.extent, glyph.bbox[3]] : true) } : {}), ...(glyph.radical ? { under: true } : {}) });
          gap = false;
        }
      }
      // Symbol's overline piece set alone just before a letter is that letter's bar (x̄); in a row of them, or after a root sign, it is the root's.
      for (const piece of glyphs.filter((glyph) => glyph.c === "\uf8e5")) {
        const beside = (other) => other !== piece && Math.abs(other.base - piece.base) < 1 && other.x0 - piece.x1 > -1 && other.x0 - piece.x1 < 0.15 * piece.size,
          before = glyphs.find((other) => other !== piece && Math.abs(other.base - piece.base) < 1 && piece.x0 - other.x1 > -1 && piece.x0 - other.x1 < 0.15 * piece.size),
          letter = glyphs.find((other) => beside(other) && /^\p{L}$/u.test(other.c));
        if (!letter || (before && /^[\uf8e5\u221a]$/u.test(before.c))) continue;
        letter.over = true;
        glyphs.splice(glyphs.indexOf(piece), 1);
      }
      // A space of the running text standing just before a glyph of another line (two formulas set in a sentence).
      const blanks = Object.entries(pageAt(index).raw).flatMap(([id, list]) => list.filter((glyph) => !glyph.c.trim() && glyph.bbox).map((glyph) => ({ id, glyph })));
      for (const glyph of glyphs) {
        if (glyph.closed) continue;
        glyph.spaced = blanks.some((blank) => blank.id !== String(glyph.item.line) && Math.abs(blank.glyph.origin[1] - glyph.base) < 2 &&
          blank.glyph.bbox[2] > glyph.x0 - 2 && blank.glyph.bbox[2] < glyph.x0 + 1.5 && blank.glyph.bbox[0] < glyph.x0 - 1.5);
      }
      const cell = union(glyphs.map((glyph) => glyph.box)), inside = (x0, y0, x1, y1) => x0 >= cell[0] - 8 && x1 <= cell[2] + 8 && y0 >= cell[1] - 2 && y1 <= cell[3] + 2;
      const rules = [];
      for (const bar of rulesOf(index)) {
        if (!inside(...bar) || rules.some((other) => Math.abs(other.x0 - bar[0]) < 0.6 && Math.abs(other.x1 - bar[2]) < 0.6 && Math.abs(other.y - (bar[1] + bar[3]) / 2) < 0.6)) continue;
        // (A rule that ends on an upright one is a table's border inside the cell, no fraction's bar.)
        if (bordersOf(index).some((side) => side[1] <= bar[1] + 1 && side[3] >= bar[3] - 1 && [bar[0], bar[2]].some((x) => x > side[0] - 0.6 && x < side[2] + 0.6))) continue;
        const rule = { x0: bar[0], x1: bar[2], y: (bar[1] + bar[3]) / 2 };
        if (!underlines(rule, glyphs)) rules.push(rule);
      }
      const roots = radicalsOf(index).filter((radical) => inside(radical.left, radical.top, radical.end, radical.bottom));
      // A short rule drawn close over one letter, with no print just over it, is that letter's bar (x̄), also in a sentence.
      for (const rule of [...rules]) {
        // (A root's overbar is the root's.)
        if (roots.some((radical) => Math.abs(rule.y - radical.top) <= 1.5 && rule.x0 >= radical.start - 1.5 && rule.x1 <= radical.end + 1.5) ||
          glyphs.some((glyph) => glyph.c === "√" && Math.abs(glyph.x1 - rule.x0) < 2.5 && rule.y < glyph.base && rule.y > glyph.base - 1.6 * glyph.size)) continue;
        const under = glyphs.filter((glyph) => !glyph.closed && (glyph.x0 + glyph.x1) / 2 > rule.x0 - 1 && (glyph.x0 + glyph.x1) / 2 < rule.x1 + 1 && glyph.base > rule.y && glyph.base - rule.y < 1.2 * glyph.size),
          [letter] = under, wide = rule.x1 - rule.x0;
        if (under.length !== 1 || !/^\p{L}$/u.test(letter.c) || !letter.italic || wide > 0.9 * letter.size || Math.abs(rule.x0 + rule.x1 - letter.x0 - letter.x1) > 0.5 * letter.size || letter.base - rule.y < 0.5 * letter.size ||
          glyphs.some((glyph) => glyph !== letter && glyph.x1 > rule.x0 - 0.5 && glyph.x0 < rule.x1 + 0.5 && glyph.base <= rule.y + 0.5 && rule.y - glyph.base < 0.8 * glyph.size)) continue;
        letter.over = true;
        rules.splice(rules.indexOf(rule), 1);
      }
      // A filled radical arrives as a "√" glyph (radicals.js) and its path is
      // gone: it carries the box its overbar covers, or else the glyphs
      // under it are marked.
      for (const [at, glyph] of glyphs.entries()) {
        if (!glyph.sign || glyph.c !== "√" || roots.some((radical) => (glyph.x0 + glyph.x1) / 2 > radical.left - 1 && (glyph.x0 + glyph.x1) / 2 < radical.start + 2 && radical.top < glyph.base && radical.bottom > glyph.base - glyph.size)) continue;
        if (glyph.sign !== true) { roots.push({ left: glyph.box[0], start: glyph.sign[0], end: glyph.sign[2], top: glyph.sign[1], bottom: glyph.sign[3] }); continue; }
        let last = at;
        while (glyphs[last + 1]?.under && glyphs[last + 1].item.line === glyph.item.line) last += 1;
        if (last > at) roots.push({ left: glyph.box[0], start: glyph.box[2], end: Math.max(...glyphs.slice(at + 1, last + 1).map((other) => other.x1)), top: glyph.box[1], bottom: glyph.box[3] });
      }
      // Upright strokes drawn in pairs inside the cell (a determinant's or a modulus's).
      // (Two strokes drawn as one path are two.)
      const strokesOf = (path) => {
        const moves = (path.segments ?? []).filter(([op]) => op === "M").length;
        if (path.paint !== "stroke" || moves < 2 || path.segments.length !== 2 * moves || path.segments.some(([op], at) => op !== "ML"[at % 2])) return [path.visibleBox ?? path.bbox];
        const [a, b, c, d, e, f] = path.matrix ?? [1, 0, 0, 1, 0, 0], at = ([, x, y]) => [a * x + c * y + e, b * x + d * y + f];
        return path.segments.flatMap((segment, k) => {
          if (k % 2) return [];
          const [x0, y0] = at(segment), [x1, y1] = at(path.segments[k + 1]);
          return [[Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)]];
        });
      };
      const upright = pageAt(index).paths.flatMap(strokesOf)
        .filter((box) => box && box[2] - box[0] <= 1.5 && box[3] - box[1] > 1.2 * main && box[0] >= cell[0] - 6 && box[2] <= cell[2] + 6 && box[1] >= cell[1] - 0.4 * main && box[3] <= cell[3] + 0.4 * main);
      // (A stroke that meets a level rule at its end is a side of a table's cell.)
      const cornered = (box) => barsOf(index).some((bar) => bar[0] < box[2] + 1 && bar[2] > box[0] - 1 && [box[1], box[3]].some((y) => bar[1] < y + 1 && bar[3] > y - 1));
      // What stands right of such a side starts the next entry of a table set inside the cell, whatever the white between.
      const sides = bordersOf(index).filter((box) => box[0] > cell[0] && box[2] < cell[2] && cornered(box));
      for (const glyph of sides.length ? glyphs : []) {
        const wall = Math.max(...sides.filter((box) => box[2] < glyph.x0 + 1 && box[1] < glyph.base && box[3] > glyph.base - 0.7 * glyph.size).map((box) => box[2]));
        if (Number.isFinite(wall)) glyph.wall = wall;
      }
      const stems = upright.filter((box) => !cornered(box) && upright.filter((other) => Math.abs(other[1] - box[1]) < 1 && Math.abs(other[3] - box[3]) < 1).length === 2 &&
        upright.some((other) => other !== box && Math.abs(other[1] - box[1]) < 1 && Math.abs(other[3] - box[3]) < 1 && Math.abs(other[0] - box[0]) > 2 &&
          glyphs.some((glyph) => glyph.x0 > Math.min(box[0], other[0]) && glyph.x1 < Math.max(box[2], other[2]) && glyph.base > box[1] && glyph.base < box[3] + 2) &&
          // (Each stroke hugs what the pair holds: a table's own rules stand off the print at one side at least.)
          [Math.min(box[0], other[0]), Math.max(box[2], other[2])].every((x, side) => glyphs.some((glyph) => glyph.base > box[1] && glyph.base < box[3] + 2 &&
            (side ? x - glyph.x1 : glyph.x0 - x) > -1 && (side ? x - glyph.x1 : glyph.x0 - x) < 1.5 * main))))
        .map((box) => ({ c: "|", stem: true, count: 0, x0: box[0], x1: box[2], top: box[1], bottom: box[3], base: box[3], size: main }));
      // A vector's arrow drawn as a picture, known by its shape: a thin shaft
      // with a head at its right end (awaiting the owner's confirmation).
      // Any other small picture in the cell is drawn ink this reader cannot name.
      // (A row's closing dots stand a little beyond its last letter.)
      const pictures = (pageAt(index).inks ?? []).filter((ink) => inside(ink.box[0], ink.box[1], ink.box[2] - 2 * main, ink.box[3]));
      const drawnArrows = pictures.filter(arrowed)
        .map((ink) => ({ c: "\u2192", arrow: true, count: 0, x0: ink.box[0], x1: ink.box[2], base: ink.box[3], size: main, box: ink.box }));
      // A dot drawn as a picture, by its place against the print beside it: over a letter it is the letter's
      // (a rate, ẋ); at mid-height a product's, on the line a stop; three in a row are an ellipsis
      // (awaiting the owner's confirmation).
      const dots = [];
      for (const ink of pictures.filter((value) => !arrowed(value) && !value.turned)) {
        const [x0, y0, x1, y1] = ink.box, wide = x1 - x0, high = y1 - y0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
        const sign = drawnSign(ink);
        if (!sign && (wide > 0.35 * main || high > 0.35 * main || wide > 1.6 * high || high > 1.6 * wide)) continue;
        const beside = glyphs.filter((glyph) => !glyph.closed && glyph.size >= 0.8 * main && cy > glyph.base - (sign ? 0.6 : 1.1) * glyph.size && cy < glyph.base + (sign ? -0.05 : 0.3) * glyph.size)
          .sort((p, q) => Math.max(p.x0 - cx, cx - p.x1, 0) - Math.max(q.x0 - cx, cx - q.x1, 0))[0];
        if (!beside || Math.max(beside.x0 - cx, cx - beside.x1, 0) > 1.5 * main) continue;
        const rise = (beside.base - cy) / beside.size;
        if (sign) { if (rise > 0.05 && rise < 0.6) dots.push({ ink, c: sign, whole: true, x0, x1, base: beside.base, size: beside.size }); continue; }
        // (Over a figure it marks a recurring decimal.)
        if (rise > 0.5 && cx > beside.x0 - 0.1 * beside.size && cx < beside.x1 + 0.25 * beside.size && /^[\p{L}\d]$/u.test(beside.c)) { beside.dotted = (beside.dotted ?? 0) + 1; dots.push({ ink, mark: true }); }
        else if (rise <= 0.5) dots.push({ ink, c: rise < 0.12 ? "." : "\u22c5", x0, x1, base: beside.base, size: beside.size });
      }
      const drawnDots = [];
      for (const dot of dots.filter((value) => !value.mark).sort((p, q) => p.x0 - q.x0)) {
        const last = drawnDots.at(-1);
        if (last && !dot.whole && last.like === dot.c && dot.x0 - last.x1 < 0.6 * main && last.n < 3) { last.x1 = dot.x1; last.n += 1; last.c = last.n === 3 ? (dot.c === "." ? "\u2026" : "\u22ef") : last.c; }
        else drawnDots.push({ c: dot.c, like: dot.c, n: 1, drawn: true, count: 0, x0: dot.x0, x1: dot.x1, base: dot.base, size: dot.size, box: dot.ink.box });
      }
      // (Two dots in a row are no sign this reader knows: they stay unread.)
      const dotted = drawnDots.filter((dot) => dot.n !== 2);
      // (Where the arrows are drawn, the shafts spelt in the text are the same arrows: the pictures are in place.)
      // (So are a private font's pieces printed on a drawn arrow's own level.)
      // (And a private code printed where a small picture is drawn is that picture's place in the text.)
      const placed = (glyph) => /^[\uf000-\uf8ff\ufffd]$/u.test(glyph.c) && pictures.some((ink) => glyph.x0 < ink.box[2] + 1 && glyph.x1 > ink.box[0] - 1 && glyph.base > ink.box[1] - 0.2 * main && glyph.base - glyph.size < ink.box[3]);
      const printed = (drawnArrows.length ? glyphs.filter((glyph) => !/^[\uf075\uf072]$/u.test(glyph.c) &&
        !(/^[\uf000-\uf8ff]$/u.test(glyph.c) && drawnArrows.some((arrow) => Math.abs(glyph.base - arrow.base) < 0.25 * main && glyph.x1 > arrow.x0 - main && glyph.x0 < arrow.x1 + 4 * main))) : glyphs)
        .filter((glyph) => !placed(glyph));
      const strips = bands([...elements([...printed, ...drawnArrows, ...dotted]), ...stems], rules, roots, main), seen = new Map();
      for (const [at, strip] of strips.entries()) for (const el of strip.els) {
        if (el.stem || el.arrow || el.drawn) continue;
        if (seen.has(el.item) && seen.get(el.item) !== at) return null;
        seen.set(el.item, at);
      }
      // A band is read when it holds structure; a display the display reader
      // built gives way only when every band it stands in was read.
      // A band of plain rows is read this way too where its rows lose their
      // scripts: it prints small raised or lowered figures and the row
      // reading gives none back ("A = 106" for 10⁶).
      // A band's size is the cell's, but where most of a short cell is scripts its own largest letters'.
      const sizeOf = (strip) => {
        const top = Math.max(0, ...strip.els.filter((el) => !el.stem && /[\p{L}\p{N}]/u.test(el.c)).map((el) => el.size));
        return main < 0.8 * top ? top : main;
      };
      const flat = (strip, at) => {
        const list = own.filter((item) => seen.get(item) === at);
        // (A row with a drawn dot: only here does the dot have a place.)
        if (strip.els.some((el) => el.dotted || el.drawn || el.over)) return true;
        // A piece of a line set inside another piece of it (a comma between two letters of one span): the row
        // reading puts it after that piece; here every glyph is in its place.
        const inset = list.some((item) => list.some((other) => other !== item && item.box[0] > other.box[0] + 1 && item.box[2] < other.box[2] - 1 && Math.abs(baselineOf(item) - baselineOf(other)) < 2));
        // (A row that holds two statements set apart: two operands with white between them wider than a product's, and an "=" on each side.
        // It needs no small print: "2lg x = lg 3   lg x = 2lg 3".)
        const S = sizeOf(strip), minor = strip.els.filter((el) => el.size < 0.8 * S && /[\p{L}\p{N}]/u.test(el.c)), row = strip.els.filter((el) => !el.stem).sort((p, q) => p.x0 - q.x0),
          operand = (el) => /^[\p{L}\p{N}]$/u.test(el.c), equals = row.filter((el) => /^[=<>\u2264\u2265\u2a7d\u2a7e]$/.test(el.c)),
          two = row.some((el, at) => at && operand(el) && operand(row[at - 1]) && el.x0 - row[at - 1].x1 > 0.33 * S && Math.abs(el.base - row[at - 1].base) < 0.5 &&
            equals.some((sign) => sign.x1 < row[at - 1].x0) && equals.some((sign) => sign.x0 > el.x1));
        if (!inset && !two && !minor.length) return false;
        if (inset && !displays.some(({ display }) => display.page === index && list.some((item) => display.ids.has(String(item.line))))) return true;
        if (two) return true;
        // (A count of selections, its number raised before C or P, is read here with both its scripts.)
        // (No power of what is printed before it: its small print starts clear of that and holds no sign.)
        if (strip.els.some((el) => {
          if (!/^[CP]$/.test(el.c) || el.stem) return false;
          const small = strip.els.filter((other) => other.size < 0.8 * el.size && other.base < el.base - 0.2 * el.size && other.base > el.base - 0.7 * el.size && other.x1 <= el.x0 + 0.5).sort((a, b) => b.x0 - a.x0), run = [];
          for (const other of small) { if ((run.at(-1)?.x0 ?? el.x0) - other.x1 > 0.3 * el.size) break; run.push(other); }
          return run.length && run.every((other) => /^\d$/.test(other.c)) &&
            !strip.els.some((before) => before.size >= 0.8 * el.size && Math.abs(before.base - el.base) < 0.2 * el.size && run.at(-1).x0 - before.x1 > -0.5 && run.at(-1).x0 - before.x1 < 0.12 * el.size);
        })) return true;
        // (A unit's or a formula's figures are its reader's.)
        const lost = (runs) => !runs.some((run) => /^\\(?:pu|ce)\{/.test(run.latex ?? "")) && runs.reduce((n, run) => n + scriptMarks(run), 0) < minor.length;
        const standing = displays.filter(({ display }) => display.page === index && list.some((item) => display.ids.has(String(item.line))));
        if (standing.length) {
          // (A display that stands in this band alone and shows fewer of its small letters and figures as scripts than are printed: "H0" for H\u2080.)
          if (own.some((item) => seen.get(item) !== at && standing.some(({ display }) => display.ids.has(String(item.line))))) return false;
          const shown = minor.length ? compose(list, displays, [], null, true) ?? compose(list, displays, [], null, false) : null;
          return Boolean(shown) && lost(shown);
        }
        // (Two formulas with the text's space between them are read here, where they are told apart.)
        if (strip.els.some((el) => el.spaced)) return true;
        const runs = compose(list, displays, [], null, true) ?? compose(list, displays, [], null, false);
        // (Or shows fewer of its small letters and figures as scripts than are printed: the A and B of \u03bc_A = \u03bc_B on a line of their own.)
        if (runs && lost(runs)) return true;
        // (Or leaves a small figure or letter as a row of its own: a subscript parted from its symbol.)
        if (runs && /(?:^|\n)\s*[\p{L}\p{N}]{1,2}\s*(?:\n|$)/u.test(runs.map((run) => (run.latex != null ? "\u27e6" : run.text)).join(""))) return true;
        // (Or sets upright letters with their power as words ("Ab" to the x), or reads half a line of working and leaves
        // the rest as text beside it, with no word, unit or chemical formula in the line: the line is one formula, read here.)
        // (A raised number before C or P is a count of selections, never an isotope: read here with its subscript.)
        if (runs && runs.some((run) => run.latex != null && /\\ce\{\^\{\d+\}[CP]\}/.test(run.latex))) return true;
        if (runs && runs.some((run) => run.latex != null && /\\text\{[^}]*\}\^\{\\text/.test(run.latex))) return true;
        // (A function's name and a Greek letter are no word.)
        const bare = (text) => text.replace(/(?:cosec|sinh|cosh|tanh|sin|cos|tan|sec|cot|log|exp|ln)(?![a-z])|[\u0370-\u03ff]/g, " ");
        if (runs && runs.some((run) => run.latex != null) && runs.some((run) => run.latex == null && (/[=\u00d7\/+]/.test(run.text) && /\d/.test(run.text) || bare(run.text) !== run.text)) &&
            !runs.some((run) => (run.latex == null ? /\p{L}{3,}|\[\s*\p{L}/u.test(bare(run.text)) : /^\\(?:pu|ce)\{/.test(run.latex)))) return true;
        return !runs || runs.every((run) => run.latex == null && !/[\u00b2\u00b3\u00b9\u2070-\u209f]/.test(run.text));
      };
      // Slanted or curved ink that is no radical (a sign the reader does not
      // know, a sketch): a band it stands in is not read, or it would be lost.
      const stray = pageAt(index).paths.filter(slantedInk).map((path) => path.visibleBox ?? path.bbox)
        .filter((box) => box && box[3] - box[1] > 0.9 * main && inside(...box) &&
          !roots.some((radical) => box[0] >= radical.left - 3 && box[2] <= radical.end + 3 && box[1] >= radical.top - 3 && box[3] <= radical.bottom + 3) &&
          !upright.includes(box));
      const marked = (strip) => {
        const inked = strip.els.filter((el) => !el.stem), x0 = Math.min(...inked.map((el) => el.x0)), x1 = Math.max(...inked.map((el) => el.x1));
        // (Ink reaching well beyond the band is a sketch beside its labels.)
        return stray.some((box) => box[2] > x0 && box[0] < x1 && box[1] > strip.top - 0.5 * main && box[3] < strip.bottom + 0.5 * main);
      };
      const read = strips.map((strip, at) => {
        if (strip.els.some((el) => el.closed) || marked(strip)) return null;
        const scripted = !strip.structural && flat(strip, at), pieces = strip.structural || scripted ? readBand(strip, sizeOf(strip)) : null;
        if (scripted && pieces?.some((piece) => piece.latex != null && /[\^_]\{[^{}]*\\text/.test(piece.latex))) return null;
        return pieces && !pieces.some((piece) => piece.latex != null && (!piece.latex || !sound(piece.latex))) ? pieces.filter((piece) => piece.latex != null || piece.text) : null;
      });
      const held = displays.filter(({ display }) => display.page === index).map((value) =>
        // (A code whose place a small picture took stands in no band.)
        [...new Set(own.filter((item) => value.display.ids.has(String(item.line)) && seen.has(item)).map((item) => seen.get(item)))]);
      for (let again = true; again;) {
        again = false;
        for (const at of held) if (at.some((band) => read[band]) && at.some((band) => !read[band])) { for (const band of at) read[band] = null; again = true; }
      }
      let chunk = [];
      const flush = () => {
        if (!chunk.length) return true;
        const list = own.filter((item) => chunk.includes(seen.get(item)));
        chunk = [];
        if (!list.length) return true;
        const runs = compose(list, displays, [], null, true) ?? compose(list, displays, [], null, false);
        if (!runs) return false;
        out.push(runs);
        return true;
      };
      for (const [at] of strips.entries()) {
        if (!read[at]) { chunk.push(at); continue; }
        if (!flush()) return null;
        out.push(read[at]);
        for (const el of strips[at].els) { if (el.arrow) used.arrows += 1; else if (el.drawn) used.others += el.n; else if (el.dotted) used.others += el.dotted; }
        gained = true;
      }
      if (!flush()) return null;
    }
    if (!gained) return null;
    taken = used;
    const runs = [];
    out.forEach((line, index) => {
      for (const run of [...(index ? [{ text: "\n" }] : []), ...line]) {
        if (run.latex == null && runs.at(-1) && runs.at(-1).latex == null) runs.at(-1).text += run.text;
        else if (run.latex != null || run.text) runs.push(run.latex != null ? { latex: run.latex } : { text: run.text });
      }
    });
    return runs;
  }
  // A figure in a ruled cell: a picture, a sketch (slanted or curved ink that
  // is no root, larger than a formula's signs) or an axis with ticks. Its box
  // with the ink that meets it, or null. `cell` is { page, box } in the
  // page's reading coordinates.
  const figures = new Map();
  function figureIn(cell, size = 11) {
    if (!cell?.box?.every(Number.isFinite)) return null;
    const key = cell.page + ":" + cell.box.map(Math.round).join(",");
    if (figures.has(key)) return figures.get(key);
    const page = pageAt(cell.page), [x0, y0, x1, y1] = cell.box,
      // (Inside the cell, and no border of it.)
      // (The cell's sides are its print's column, inside the ruled border by the padding: a picture may fill that too.)
      within = (box, pad = 1) => box && box[0] >= x0 - pad && box[2] <= x1 + pad && box[1] >= y0 - 1 && box[3] <= y1 + 1 &&
        !(box[3] - box[1] <= 1.5 && box[2] - box[0] > 0.95 * (x1 - x0)) && !(box[2] - box[0] <= 1.5 && box[3] - box[1] > 0.95 * (y1 - y0)),
      // (A picture standing where a small mask does is that mask's paint.)
      found = (page.pictures ?? []).filter((box) => within(box, 6) && box[2] - box[0] > 20 && box[3] - box[1] > 20 &&
        !(page.inks ?? []).some((ink) => ink.box[0] >= box[0] - 1 && ink.box[2] <= box[2] + 1 && ink.box[1] >= box[1] - 1 && ink.box[3] <= box[3] + 1)),
      paths = page.paths.map((path) => ({ path, box: path.visibleBox ?? path.bbox })).filter(({ box }) => within(box)),
      roots = [...radicalsOf(cell.page).map((radical) => [radical.left, radical.top, radical.end, radical.bottom]),
        ...Object.values(page.raw).flat().filter((glyph) => glyph.font === "drawn outline").map((glyph) => (glyph.radicand ? union([glyph.bbox, glyph.radicand]) : glyph.bbox))],
      sketch = paths.filter(({ path, box }) => slantedInk(path) && !roots.some((root) => box[0] >= root[0] - 3 && box[2] <= root[2] + 3 && box[1] >= root[1] - 3 && box[3] <= root[3] + 3));
    if (sketch.some(({ box }) => box[2] - box[0] > 2.5 * size && box[3] - box[1] > 2.5 * size)) found.push(...sketch.map(({ box }) => box));
    // (Or a curve drawn in pieces: three or more that touch, together that large.)
    else {
      const left = sketch.map(({ box }) => box);
      while (left.length) {
        const group = [left.pop()];
        for (let grew = true; grew;) {
          grew = false;
          for (let at = left.length - 1; at >= 0; at--) {
            if (group.some((box) => left[at][0] <= box[2] + 1 && left[at][2] >= box[0] - 1 && left[at][1] <= box[3] + 1 && left[at][3] >= box[1] - 1)) { group.push(...left.splice(at, 1)); grew = true; }
          }
        }
        const whole = union(group);
        if (group.length >= 3 && whole[2] - whole[0] > 2.5 * size && whole[3] - whole[1] > 2.5 * size) found.push(...group);
      }
    }
    const strokes = paths.flatMap(({ path }) => {
      const [a, b, c, d, e, f] = path.matrix ?? [1, 0, 0, 1, 0, 0], list = [];
      let last = null, first = null;
      for (const [op, ...v] of path.segments ?? []) {
        const point = op === "Z" ? first : v.length >= 2 ? [a * v.at(-2) + c * v.at(-1) + e, b * v.at(-2) + d * v.at(-1) + f] : null;
        if ((op === "L" || op === "Z") && last && point) list.push([Math.min(last[0], point[0]), Math.min(last[1], point[1]), Math.max(last[0], point[0]), Math.max(last[1], point[1])]);
        if (op === "M") first = point;
        last = point;
      }
      return list;
    });
    for (const axis of strokes.filter((box) => box[3] - box[1] <= 1.5 && box[2] - box[0] > 8 * size)) {
      const ticks = strokes.filter((box) => box[2] - box[0] <= 1.5 && box[3] - box[1] > 1.5 && box[3] - box[1] < size &&
        box[0] >= axis[0] - 1 && box[2] <= axis[2] + 1 && box[1] <= axis[3] + 1.5 && box[3] >= axis[1] - 1.5 &&
        // (A table's upright rule drawn in pieces runs on beyond the piece.)
        !strokes.some((other) => other[2] - other[0] <= 1.5 && Math.abs(other[0] - box[0]) <= 1 && other[1] <= box[3] + 1.5 && other[3] >= box[1] - 1.5 &&
          (other[1] < box[1] - 1 || other[3] > box[3] + 1)));
      if (new Set(ticks.map((box) => Math.round(box[0] / 2))).size >= 4) found.push(axis, ...ticks);
    }
    let box = found.length ? union(found) : null;
    for (let again = Boolean(box); again;) {
      again = false;
      for (const other of paths) {
        if (other.box[2] < box[0] - 2 || other.box[0] > box[2] + 2 || other.box[3] < box[1] - 2 || other.box[1] > box[3] + 2) continue;
        const grown = union([box, other.box]);
        if (grown.some((value, at) => value !== box[at])) { box = grown; again = true; }
      }
    }
    figures.set(key, box);
    return box;
  }
  // The cell's runs. Where its ruled cell holds a figure, the figure's loose
  // labels (short pieces standing in or just beside it) are left out, and the
  // runs end with a note: the figure itself is not read.
  // (Where l and I share a shape the text gives "In2" for ln 2: before a figure or a bracket, with no space, it is the function.)
  const logs = (runs) => runs?.map((run) => (run.latex == null && /(?:^|[^\p{L}])In[\d(]/u.test(run.text) ? { ...run, text: run.text.replace(/(^|[^\p{L}])In(?=[\d(])/gu, "$1ln") } : run)) ?? runs;
  // A function's name stands apart from what is printed before and after it: "k ln(2x + 3)", "ln A", "2 sin 8x".
  const named = (runs) => runs?.map((run) => (run.latex != null ? run : { ...run, text: run.text
    .replace(/(^|[^\p{L}])((?:\d|\p{L}|\d\p{L}|\))?)(ln|lg|sin|cos|tan|sec|cosec|cot)(?=[(\d\p{Lu}\u0370-\u03ff]|[xyz](?!\p{L}))/gu, (_, edge, factor, name) => edge + factor + (factor || edge === ")" ? " " : "") + name + "\u0001")
    .replace(/\u0001(?=\()/gu, "").replace(/\u0001/gu, " ") }));
  // A sentence broken only because its next word had no room left in the
  // column runs on: the printed line's end is a space. A line that had room
  // for the next word was ended on purpose.
  const flowing = (runs, items, cell) => {
    if (!runs || !cell?.box?.every(Number.isFinite)) return runs;
    const rows = fragmentRows(items), wraps = [];
    rows.forEach((row, at) => {
      // (The parts of a fraction set in the next line are rows of their own above it.)
      const next = (rows.slice(at + 1, at + 4).find((other) => Math.abs(other[0].box[0] - row[0].box[0]) < 1.5 * row[0].size) ?? rows[at + 1])?.[0], last = row.at(-1), word = next?.text.trim().match(/^\S+/)?.[0], end = rowText(row).match(/\S+$/)?.[0];
      if (!word || !end || next.page !== last.page || /[.;:]$/.test(end) || !/^[\p{Ll}\d(]/u.test(word)) return;
      // (Another way to a mark, "or M1 for …", keeps its own line.)
      if (/^or\s+(?:[MABC]\d|SC|for\b)/.test(rowText(rows.find((other) => other[0] === next)))) return;
      const width = (next.box[2] - next.box[0]) * word.length / next.text.trim().length;
      if (last.box[2] + 0.2 * last.size + width > cell.box[2]) wraps.push([end, word]);
    });
    // (Words that end and open lines more often than they wrap, "oe" and "or", prove nothing.)
    const breaks = rows.flatMap((row, at) => (rows[at + 1] ? [[rowText(row).match(/\S+$/)?.[0], rows[at + 1][0].text.trim().match(/^\S+/)?.[0]].join("\n")] : []));
    for (const pair of [...wraps]) if (breaks.filter((other) => other === pair.join("\n")).length > wraps.filter((other) => other.join("\n") === pair.join("\n")).length) wraps.splice(wraps.indexOf(pair), 1);
    return runs.map((run) => {
      if (run.latex != null || !run.text.includes("\n")) return run;
      const lines = run.text.split("\n");
      return { ...run, text: lines.reduce((text, line, at) => text + (wraps.some(([end, word]) => (lines[at - 1].trim() ? lines[at - 1].trimEnd().endsWith(end) : false) &&
        (line.trimStart() ? line.trimStart().startsWith(word) : false)) ? " " : "\n") + line) };
    });
  };
  const reader = (items = [], cell = null) => named(logs(flowing(cellReader(items, cell), items, cell)));
  const cellReader = (items, cell) => {
    const main = items.length ? mainSize(items) : 11, box = figureIn(cell, main);
    if (!box) return cellRuns(items);
    // (A label is a whole printed row of short pieces, none a word of the sentence or a mark's code.)
    const pad = 1.2 * main, label = (item) => {
      const text = item.text.trim(), cx = (item.box[0] + item.box[2]) / 2, cy = (item.box[1] + item.box[3]) / 2;
      return item.page === cell.page && cx > box[0] - pad && cx < box[2] + pad && cy > box[1] - pad && cy < box[3] + pad &&
        text.length <= 24 && text.split(/\s+/).every((token) => token.length <= 6 && !/^\p{L}{4,}$/u.test(token) && !/^[MABCE]\d$/.test(token));
    };
    // (Short print set into a line of the sentence, just over or under it within its width, is that line's: the parts of a fraction.)
    const rowsOf = fragmentRows(items), sentence = rowsOf.filter((row) => !row.every(label)), middle = (row) => (row[0].box[1] + row[0].box[3]) / 2,
      held = (row) => sentence.some((line) => Math.abs(middle(line) - middle(row)) < 0.8 * main && row[0].box[0] > line[0].box[0] && row.at(-1).box[2] < line.at(-1).box[2]);
    const labels = new Set(rowsOf.filter((row) => row.every(label) && !held(row)).flat());
    const kept = items.filter((item) => !labels.has(item)), runs = cellRuns(kept);
    if (kept.length && !runs) return null;
    return [...(runs ?? []), { text: (runs?.length ? " " : "") + "[figure: not read here]" }];
  };
  reader.figure = (cell) => Boolean(figureIn(cell));
  return reader;
  function cellRuns(items = []) {
    if (!items.length) return null;
    const rows = fragmentRows(items);
    // A display stands for the rows whose every span it read; one that read
    // part of a row is not used, and its rows are read on their own.
    let displays = cellDisplays(items).map((display) => ({ display, pieces: conditioned(displayPieces(display), display) })).filter(({ pieces }) => pieces);
    const holders = (row) => row.map((item) => displays.find(({ display }) => display.page === item.page && display.ids.has(String(item.line))));
    for (let again = true; again;) {
      again = false;
      for (const row of rows) {
        const held = holders(row);
        // A row of one printed line with a quantity or a letter subscript
        // in it keeps that reading ("(R = 4.22 × 10⁷ m)" with its unit,
        // "f_o": the display reader sets neither).
        const alone = held[0] && held.every((value) => value === held[0]) &&
          rows.filter((other) => holders(other).includes(held[0])).length === 1 &&
          rowScripts(row)?.formulas.some(([, , latex]) => /^\\(?:pu|ce)\{|_\{/.test(latex));
        if ((held.some(Boolean) && !held.every(Boolean)) || alone) {
          displays = displays.filter((value) => !held.includes(value));
          again = true;
        }
      }
    }
    const free = items.filter((item) => !displays.some(({ display }) => display.page === item.page && display.ids.has(String(item.line)))),
      fractions = cellFractions(free), brackets = fractions && cellBrackets(free),
      // Where brackets in pieces cannot be placed, what they hold stays plain.
      pieces = free.some((item) => /[\u239b-\u23ae\u2320\u2321]/.test(item.text));
    const read = (found, around) => compose(items, displays, found, around, true) ?? compose(items, displays, found, around, false);
    taken = { arrows: 0, others: 0 };
    return noted(items, banded(items, displays) ?? (brackets?.columns.length ? read(fractions, brackets) : null) ??
      (fractions?.length && !pieces ? read(fractions, null) : null) ?? read([], null));
  }
}
