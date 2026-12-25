// Maths second opinion: double-entry bookkeeping for extracted maths.
// Whiskers stays the source of truth. A picture reader (formula-reader.js)
// reads the same printed region independently, and each place where the two
// differ is listed for a person to check. Nothing here changes extracted
// content, and the second reading is never offered as the answer.
//
// Two kinds of check:
//  - span: a formula Whiskers read (content_math), cropped at its source
//    region. Bare quantities and formulas of fewer than three tokens are not
//    checked: they were never wrong in the trial that chose this reader. Nor
//    are money amounts, percentages and nuclides, which the reader misreads.
//    One holding a symbol Whiskers could not read (U+FFFD) always is, and any
//    other reading of it is something to check.
//  - text: maths Whiskers left as plain text (an equals sign, a root, a
//    raised or lowered character, an unread symbol), cropped where that
//    text stands in its line and compared like a span.
//  - lead: pieces of a formula left as separate tiny blocks (a display broken
//    up, a stray denominator, loose modulus bars), read as one crop and
//    compared with the text Whiskers printed there.
import { coverage, normalise, tokens, tokenSimilarity } from "./latex-compare.js";
import { matchingBlocks } from "./sequence-matcher.js";
import { FORMULA_MODEL } from "./formula-reader.js";

export const SECOND_OPINION_MODEL = FORMULA_MODEL;
const SCALE = 4; // crop pixels a point
const INK = 170; // darker than this is ink
const TINY = 6; // characters: a block this short may be a piece of a formula
const FIGURE = 2500; // pt²: a figure or table larger than this owns the labels near it

const boxOf = (block) => block.regions?.[0]?.box;
const pageOf = (block) => block.regions?.[0]?.page;
const textOf = (block) => (block.runs ?? []).map((run) => run.latex ?? run.text ?? "").join(" ") || block.printed || "";
const overlaps = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
const union = (boxes) => [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])),
  Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];
const round = (box) => box.map((value) => Math.round(value * 100) / 100);

// What the picture reader is not asked: it reads formulas, and misreads a
// money amount ($ as a blackboard S), a percentage (% as a root over o) and a
// nuclide's stacked numbers too often for its reading to mean anything.
const amount = (latex) => /^(\\\$|[$£€])?\d[\d.,]*(\\%|%)?$/.test(latex.replace(/\\[,;:! ]|\s/g, ""));
const nuclide = (latex) => /\\ce\s*\{/.test(latex) && /\^\{\d+\}\s*_\{-?\d+\}|_\{-?\d+\}\s*\^\{\d+\}/.test(latex);

const UNREAD = "\ufffd";

/** A formula worth a second reading: an unread symbol, or not a bare quantity, amount or nuclide and at least three tokens. */
export const riskySpan = (latex) => latex.includes(UNREAD) || !/^\\pu\{[^{}]*\}$/.test(latex.trim()) && !amount(latex) && !nuclide(latex) && tokens(latex).length >= 3;

/** The formula spans of an extraction snapshot's records, as the checks take them. */
export function mathSpans(records) {
  const regions = new Map((records.source_region ?? []).map((region) => [region.id, region]));
  return (records.content_math ?? []).flatMap((span) => {
    const region = regions.get(span.source_region_id);
    return region ? [{ block: span.block_id, start: span.char_start, end: span.char_end, latex: span.latex, page: region.page_index,
      box: [region.x0, region.y0, region.x1, region.y1] }] : [];
  });
}

// A tiny block that may be a piece of a formula: not a part label, a mark, a
// bullet or a plain word.
function piece(block) {
  if (block.kind !== "text" && block.kind !== "equation") return false;
  const text = (block.printed ?? "").trim();
  if (!text || text.length > TINY || !boxOf(block)) return false;
  if (/^\[\d+\]$/.test(text) || /^\(?[a-z]\)$/.test(text) || /^\(?[ivx]+\)$/.test(text)) return false;
  if (/^\p{L}{2,}( \p{L}+)*[.,:;]?$/u.test(text) && !(block.runs ?? []).some((run) => run.latex != null)) return false;
  return /[\p{L}\p{N}\p{Sm}()[\]{}|\-–\u239b-\u23ae⁰¹²³⁴-⁹⁺⁻ⁿ₀-₉]/u.test(text);
}

// Maths left as plain text in a block: [{ start, end, text }]. A word with an
// equals sign, a root, a raised or lowered character, or an unread symbol is the seed; it
// takes in the short words, numbers and formulas beside it and stops at
// ordinary words. What Whiskers already reads as one formula is a span's.
const SEED = /[=√^_⁰¹²³⁴-⁹⁺⁻⁼ⁿ₀-₉\ufffd]/u;
// A unit or an ion with its index on the line (cm3, dm–3, Fe2+): a script that was flattened.
const FLAT = /^\(?[A-Za-z]{1,2}[–−-]?\d[+–−-]?[).,;]?$/u;
// Plain text as LaTeX would write it: raised and lowered characters as scripts.
const RAISED = "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱ", LOWERED = "₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎", LEVEL = "0123456789+-=()ni";
function scripted(text) {
  const level = (run, set) => [...run].map((char) => LEVEL[set.indexOf(char)]).join("");
  return text.replace(/[⁰¹²³⁴-⁹⁺⁻⁼⁽⁾ⁿⁱ]+/gu, (run) => `^{${level(run, RAISED)}}`).replace(/[₀-₉₊₋₌₍₎]+/gu, (run) => `_{${level(run, LOWERED)}}`)
    .replace(/[〈⟨\u2329]/gu, "\\langle ").replace(/[〉⟩\u232a]/gu, "\\rangle ").replace(/ℝ/gu, "\\mathbb{R}").replace(/[→↦]/gu, "\\to ").replace(/\\mapsto(?![a-zA-Z])/g, "\\to ")
    .replace(/∫/gu, "\\int ").replace(/√/gu, "\\sqrt ").replace(/\u2011/gu, "-");
}
function plainMaths(block, spans) {
  const printed = block.printed ?? "", words = [...printed.matchAll(/\S+/gu)].map((match) => ({ start: match.index, end: match.index + match[0].length, text: match[0] }));
  const inSpan = (word) => spans.some((span) => word.start < span.end && word.end > span.start);
  const wholly = (word) => spans.some((span) => word.start >= span.start && word.end <= span.end);
  // An ordinary short word (is, in, or) is prose: it ends a stretch, as a longer word does.
  const stop = (word) => /^(an|as|at|be|by|if|in|is|it|of|on|or|so|to|we)$/i.test(word.text) && !inSpan(word);
  const glue = (word) => inSpan(word) || !(/\p{L}{3}/u.test(word.text) || stop(word));
  const groups = [];
  for (const [k, word] of words.entries()) {
    if (!(SEED.test(word.text) || FLAT.test(word.text)) || wholly(word)) continue;
    let from = k, to = k;
    while (from > 0 && k - from < 12 && glue(words[from - 1])) from--;
    while (to < words.length - 1 && to - k < 12 && glue(words[to + 1])) to++;
    // "is a" before the stretch: the article is not a letter of it.
    if (from < k && from > 0 && words[from].text === "a" && stop(words[from - 1])) from++;
    const last = groups.at(-1);
    if (last && from <= last.to) last.to = Math.max(last.to, to);
    else groups.push({ from, to });
  }
  return groups.map(({ from, to }) => {
    const start = words[from].start, end = words[to].end - (/[.,;:]$/.test(words[to].text) && words[to].text.length > 1 ? 1 : 0);
    // Whiskers' reading of the stretch: its formulas as it wrote them, the rest as printed.
    let text = "", loose = "", at = start;
    for (const span of spans.filter((span) => span.start >= start && span.end <= end).sort((a, b) => a.start - b.start)) {
      loose += printed.slice(at, span.start);
      text += printed.slice(at, span.start) + " " + span.latex + " ";
      at = span.end;
    }
    loose += printed.slice(at, end);
    // Punctuation alone outside the formulas is no maths left as text.
    return /[\p{L}\p{N}=√⁰¹²³⁴-⁹⁺⁻⁼ⁿ₀-₉\ufffd]/u.test(loose) ? { start, end, text: (text + printed.slice(at, end)).trim() } : null;
  }).filter(Boolean);
}

/** Every check of one question: [{ kind, part, block, page, box, whiskers, text, grow }]. */
export function planChecks(question, spans) {
  const checks = [], lists = [], art = new Map();
  const walk = (parts) => {
    for (const part of parts ?? []) {
      lists.push({ part: part.label ?? "", blocks: part.blocks ?? [] });
      for (const choice of part.choices ?? []) lists.push({ part: (part.label ?? "") + (choice.label ?? ""), blocks: choice.blocks ?? [] });
      walk(part.parts);
    }
  };
  walk(question.parts);
  for (const { blocks } of lists)
    for (const block of blocks) {
      const box = boxOf(block);
      if (box && ["figure", "graph", "table"].includes(block.kind) && (box[2] - box[0]) * (box[3] - box[1]) > FIGURE)
        (art.get(pageOf(block)) ?? art.set(pageOf(block), []).get(pageOf(block))).push([box[0] - 10, box[1] - 10, box[2] + 10, box[3] + 10]);
    }
  for (const { part, blocks } of lists) {
    for (const block of blocks)
      for (const span of spans.get(block.id) ?? [])
        if (riskySpan(span.latex) && span.box[2] > span.box[0] && span.box[3] > span.box[1])
          checks.push({ kind: "span", part, block: block.id, page: span.page, box: span.box, whiskers: span.latex, grow: [4, 3],
            printed: block.printed ?? "", span: [span.start, span.end], within: boxOf(block) ?? span.box,
            alone: (spans.get(block.id) ?? []).length === 1 && (block.runs ?? []).every((run) => run.latex != null || !(run.text ?? "").trim()) });
    for (const block of blocks) {
      if ((block.kind !== "text" && block.kind !== "equation") || !boxOf(block)) continue;
      for (const stretch of plainMaths(block, spans.get(block.id) ?? []))
        if (riskySpan(stretch.text) && !/\.{4}|…{2}/.test(stretch.text))
          checks.push({ kind: "text", part, block: block.id, page: pageOf(block), box: boxOf(block), whiskers: stretch.text, grow: [4, 3],
            printed: block.printed, span: [stretch.start, stretch.end], within: boxOf(block), alone: false });
    }
    // Pieces touching one another are one formula; the lines they sit in or
    // against (hosts) give the crop its context.
    const written = blocks.filter((block) => (block.kind === "text" || block.kind === "equation") && boxOf(block));
    const pieces = written.filter(piece), group = new Map(pieces.map((block) => [block, block]));
    const find = (block) => {
      while (group.get(block) !== block) block = group.get(block);
      return block;
    };
    const touches = (a, b) => pageOf(a) === pageOf(b) && overlaps([boxOf(a)[0] - 6, boxOf(a)[1] - 1, boxOf(a)[2] + 6, boxOf(a)[3] + 1], boxOf(b));
    for (const [i, a] of pieces.entries()) for (const b of pieces.slice(i + 1)) if (touches(a, b)) group.set(find(a), find(b));
    const clusters = new Map();
    for (const block of pieces) (clusters.get(find(block)) ?? clusters.set(find(block), []).get(find(block))).push(block);
    for (const members of clusters.values()) {
      const page = pageOf(members[0]), core = union(members.map(boxOf));
      const hosts = written.filter((block) => !pieces.includes(block) && members.some((member) => {
        const middle = (boxOf(member)[1] + boxOf(member)[3]) / 2;
        return touches(member, block) && middle > boxOf(block)[1] - 4 && middle < boxOf(block)[3] + 4;
      }));
      if (members.length + hosts.length < 2) continue;
      // Hosts lend the crop what lies within reach of the pieces, not their whole line.
      const reach = Math.max(8, core[3] - core[1]);
      const window = [core[0] - 40, core[1] - reach, core[2] + 40, core[3] + reach];
      const box = union([core, ...hosts.map((host) => boxOf(host)).map((host) =>
        [Math.max(host[0], window[0]), Math.max(host[1], window[1]), Math.min(host[2], window[2]), Math.min(host[3], window[3])])]);
      if (box[3] - box[1] > 80 || box[2] - box[0] > 400 || (art.get(page) ?? []).some((figure) => overlaps(core, figure))) continue;
      const involved = blocks.filter((block) => members.includes(block) || hosts.includes(block));
      checks.push({ kind: "lead", part, block: members[0].id, page, box,
        whiskers: members.map((block) => block.printed.trim()).join(" | ").slice(0, 240),
        text: involved.map(textOf).join(" "), grow: [20, 10] });
    }
  }
  return checks;
}

// The crop of a box: grown while ink touches its edges, so cut glyphs,
// fraction bars and radicals are completed, then trimmed and padded with white.
function inkCrop(image, box, reach = [Infinity, Infinity], pad = 1.5) {
  const { width, height, data } = image, [left, top] = image.box;
  // How far the crop may grow beyond its box, in pixels of the picture.
  const least = [Math.max(0, Math.floor((box[0] - reach[0] - left) * SCALE)), Math.max(0, Math.floor((box[1] - reach[1] - top) * SCALE))];
  const most = [Math.min(width - 1, Math.floor((box[2] + reach[0] - left) * SCALE)), Math.min(height - 1, Math.floor((box[3] + reach[1] - top) * SCALE))];
  const ink = (x, y) => data[y * width + x] < INK;
  const row = (y, x0, x1) => { for (let x = x0; x <= x1; x++) if (ink(x, y)) return true; return false; };
  const column = (x, y0, y1) => { for (let y = y0; y <= y1; y++) if (ink(x, y)) return true; return false; };
  let x0 = Math.max(0, Math.floor((box[0] - left) * SCALE)), y0 = Math.max(0, Math.floor((box[1] - top) * SCALE));
  let x1 = Math.min(width - 1, Math.floor((box[2] - left) * SCALE)), y1 = Math.min(height - 1, Math.floor((box[3] - top) * SCALE));
  if (x1 < x0 || y1 < y0) return null;
  // A thin band of ink on the top or bottom edge, cut off from the rest by
  // blank rows, is the next line's descenders or ascenders: start inside the gap.
  const inked = [], tall = y1 - y0 + 1, base = y0;
  for (let y = y0; y <= y1; y++) if (row(y, x0, x1)) inked.push(y - base);
  const gaps = inked.slice(1).map((y, k) => [inked[k], y]).filter(([above, below]) => below - above > 3);
  if (gaps.length && inked[0] === 0 && gaps[0][0] + 1 <= 0.2 * tall) y0 = base + gaps[0][0] + 2;
  if (gaps.length && inked.at(-1) === tall - 1 && tall - gaps.at(-1)[1] <= 0.2 * tall) y1 = base + gaps.at(-1)[1] - 2;
  for (let changed = true; changed;) {
    changed = false;
    if (x0 > least[0] && column(x0 - 1, y0, y1)) x0--, changed = true;
    if (x1 < most[0] && column(x1 + 1, y0, y1)) x1++, changed = true;
    if (y0 > least[1] && row(y0 - 1, x0, x1)) y0--, changed = true;
    if (y1 < most[1] && row(y1 + 1, x0, x1)) y1++, changed = true;
  }
  while (y0 < y1 && !row(y0, x0, x1)) y0++;
  while (y1 > y0 && !row(y1, x0, x1)) y1--;
  while (x0 < x1 && !column(x0, y0, y1)) x0++;
  while (x1 > x0 && !column(x1, y0, y1)) x1--;
  if (!row(y0, x0, x1)) return null; // nothing printed there
  const margin = Math.floor(pad * SCALE), w = x1 - x0 + 1 + 2 * margin, h = y1 - y0 + 1 + 2 * margin;
  const out = new Uint8Array(w * h).fill(255);
  for (let y = y0; y <= y1; y++) out.set(data.subarray(y * width + x0, y * width + x1 + 1), (y - y0 + margin) * w + margin);
  return { width: w, height: h, data: out,
    box: round([left + x0 / SCALE, top + y0 / SCALE, left + (x1 + 1) / SCALE, top + (y1 + 1) / SCALE]) };
}

// Ink that is not the formula's: anything joined to ink at the edge of a
// picture drawn FAR beyond the formula runs on well past it (a diagram's
// line or axis through a label, a table rule, a bar the formula sits under).
// It is taken out, so the reader is shown the formula's own ink.
const FAR = 12; // points
function clearForeign(image) {
  const { width, height, data } = image, stack = [];
  const take = (x, y) => {
    if (x < 0 || y < 0 || x >= width || y >= height || data[y * width + x] >= INK) return;
    data[y * width + x] = 255;
    stack.push(x, y);
  };
  for (let x = 0; x < width; x++) take(x, 0), take(x, height - 1);
  for (let y = 0; y < height; y++) take(0, y), take(width - 1, y);
  while (stack.length) {
    const y = stack.pop(), x = stack.pop();
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) take(x + dx, y + dy);
  }
  return image;
}

// The dots of an answer line (a row of full stops) are not part of a formula
// that is printed on or beside it: they are taken out of the picture too.
function clearLeaders(image, characters) {
  const { width, height, data } = image, [left, top] = image.box, right = left + width / SCALE, bottom = top + height / SCALE;
  const dots = characters.filter(({ c, box }) => (c === "." || c === "…") && box[2] > left && box[0] < right && box[3] > top && box[1] < bottom);
  for (const dot of dots) {
    const beside = dots.filter((other) => other !== dot && Math.abs(other.box[3] - dot.box[3]) < 0.5 && Math.abs(other.box[0] - dot.box[0]) < 15);
    if (beside.length < 3) continue;
    const x0 = Math.max(0, Math.floor((dot.box[0] - left) * SCALE) - 1), x1 = Math.min(width - 1, Math.ceil((dot.box[2] - left) * SCALE) + 1);
    // A full stop sits on the baseline: only the foot of its box is cleared.
    const y0 = Math.max(0, Math.floor((dot.box[3] - 0.45 * dot.size - top) * SCALE)), y1 = Math.min(height - 1, Math.ceil((dot.box[3] - top) * SCALE));
    for (let y = y0; y <= y1; y++) data.fill(255, y * width + x0, y * width + x1 + 1);
  }
  return image;
}

// Other lines' characters come into a crop where lines are set close (a
// descender above an exponent): their boxes are cleared, except where one of
// the span's own characters stands.
function clearOthers(image, others, own) {
  const { width, height, data } = image, [left, top] = image.box;
  const pixels = (box) => [Math.max(0, Math.floor((box[0] - left) * SCALE)), Math.max(0, Math.floor((box[1] - top) * SCALE)),
    Math.min(width - 1, Math.ceil((box[2] - left) * SCALE)), Math.min(height - 1, Math.ceil((box[3] - top) * SCALE))];
  const kept = own.map(pixels);
  for (const [x0, y0, x1, y1] of others.map(pixels))
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++)
      if (!kept.some(([a, b, c, d]) => x >= a && x <= c && y >= b && y <= d)) data[y * width + x] = 255;
  return image;
}

// One comparable character: scripts as their digits, every dash a hyphen.
const SCRIPTS = "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿ₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎", PLAIN = "0123456789+-=()n0123456789+-=()";
const plain = (character) => PLAIN[SCRIPTS.indexOf(character)] ?? ({ "−": "-", "–": "-", "‐": "-" })[character] ?? character;

/**
 * The printed characters of a page, in drawing order: [{ c, box, size }]. A
 * box is the character's width on its own line: from its baseline up 0.8 of
 * its size and down a quarter. Font boxes can be several lines tall (bracket
 * and extension fonts), which would bring the next line into a crop.
 */
export function pageCharacters(evidence) {
  return evidence.textRuns.flatMap((run) => run.glyphs.flatMap((glyph) => {
    const c = Array.from(glyph.text ?? "")[0];
    return c?.trim() && glyph.bbox ? [{ c: plain(c), size: run.size,
      box: [glyph.bbox[0], glyph.origin[1] - 0.8 * run.size, glyph.bbox[2], glyph.origin[1] + 0.25 * run.size] }] : [];
  }));
}

// Where a span is printed: its characters' box, or null when it cannot be
// placed. Two sources, neither enough alone. The alignment of the block's
// printed text with the page's characters finds the span's neighbours, and
// between them its width is exact; it goes astray where text repeats or is
// stacked. The stored region is where Whiskers says the span is; it can be
// too tall (a bracket font's boxes take in the next line), too narrow (only
// the italic characters) or belong to an earlier copy of the same formula. So
// the neighbours are believed when what lies between them is about as long
// as the span, and the region otherwise, when the alignment bears it out.
function spanBox(check, characters) {
  if (check.alone) return { box: check.within };
  const [bx0, by0, bx1, by1] = check.within, [from, to] = check.span, printed = Array.from(check.printed);
  const [rx0, ry0, rx1, ry1] = check.box;
  const middle = ({ box }) => [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
  const here = characters.filter((character) => {
    const [x, y] = middle(character);
    return x >= bx0 - 2 && x <= bx1 + 2 && y >= by0 - 2 && y <= by1 + 2;
  });
  if (!here.length) return null;
  // Reading order: fonts are drawn in turn, so drawing order is not it. Lines
  // by height (a script stays with its line), then left to right.
  here.sort((a, b) => middle(a)[1] - middle(b)[1]);
  let line = 0, last = null;
  const em = Math.max(...here.map((character) => character.size));
  const lines = new Map(here.map((character) => {
    const y = middle(character)[1];
    if (last != null && y - last > 0.45 * em) line++;
    last = y;
    return [character, line];
  }));
  here.sort((a, b) => lines.get(a) - lines.get(b) || middle(a)[0] - middle(b)[0]);
  // A line of prose: a dozen characters or more with no wide gap, or any
  // line with a word in it (three letters set together). The numerators of a
  // display, a matrix row or a limit are few, set apart, and not words.
  const prose = new Set();
  for (let from = 0, to = 1; from < here.length; from = to++) {
    let widest = 0, letters = /\p{L}/u.test(here[from].c) ? 1 : 0, word = false;
    for (; to < here.length && lines.get(here[to]) === lines.get(here[from]); to++) {
      const gap = here[to].box[0] - here[to - 1].box[2];
      widest = Math.max(widest, gap);
      letters = /\p{L}/u.test(here[to].c) ? (gap <= 0.25 * em ? letters + 1 : 1) : 0;
      if (letters >= 3) word = true;
    }
    if (word || (to - from >= 12 && widest <= 1.5 * em)) prose.add(lines.get(here[from]));
  }
  const places = printed.flatMap((character, index) => character.trim() ? [index] : []), found = new Map();
  for (const { a, b, size } of matchingBlocks(places.map((index) => plain(printed[index])), here.map((character) => character.c)))
    for (let k = 0; k < size; k++) found.set(places[a + k], here[b + k]);
  const own = places.filter((index) => index >= from && index < to).length;
  const bounds = (list) => union(list.map((character) => character.box));
  // A placement: the chosen characters' box, and the block's characters on
  // other lines, whose ink is not the span's wherever it reaches.
  const placed = ({ chosen, running }, exact) => ({ box: bounds(chosen), exact, own: chosen.map((character) => character.box),
    others: here.filter((character) => running.has(lines.get(character))).map((character) => character.box) });
  // The characters between left and right on the given rows. A line of prose
  // the span is not on, which carries on just past that width, is running
  // text: another line of the paragraph, not a row of the formula.
  const between = (left, right, top, bottom, on) => {
    const running = new Set(here.filter((character) => {
      const [x] = middle(character), at = lines.get(character);
      return !on.has(at) && prose.has(at) && ((x < left && x > left - 0.8 * em) || (x > right && x < right + 0.8 * em));
    }).map((character) => lines.get(character)));
    return { running, chosen: here.filter((character) => {
      const [x, y] = middle(character);
      return y > top && y < bottom && !running.has(lines.get(character)) && x >= left - 0.5 && x <= right + 0.5;
    }) };
  };
  const rows = (character) => middle(character)[1] > ry0 - 1 && middle(character)[1] < ry1 + 1;
  // The neighbours: the nearest characters found before and after the span.
  let before, after;
  for (let index = from - 1; index > Math.max(-1, from - 4) && !before; index--) before = found.get(index);
  for (let index = to; index < Math.min(printed.length, to + 3) && !after; index++) after = found.get(index);
  // Nothing before the span, or nothing but closing punctuation after it
  // (which a comparison ignores), is the edge of the block.
  const first = !printed.slice(0, from).join("").trim(), final = /^[\s.,;:]*$/.test(printed.slice(to).join(""));
  if (after && final && before && lines.get(before) !== lines.get(after)) after = undefined;
  let [near, far] = [before, after];
  if (near && far && lines.get(near) !== lines.get(far)) {
    // The span begins or ends a line: its own characters say which.
    const mine = new Map();
    for (let index = from; index < to; index++) if (found.has(index)) mine.set(lines.get(found.get(index)), (mine.get(lines.get(found.get(index))) ?? 0) + 1);
    const most = [...mine].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (most === lines.get(far)) near = undefined;
    else if (most === lines.get(near)) far = undefined;
  }
  if ((near || first || (before && !near)) && (far || final || (after && !far)) && (near || far || (first && final && found.size)) &&
      (!near || !far || lines.get(near) === lines.get(far))) {
    // With no neighbour at all the span is the block's whole text.
    const beside = near ?? far ?? [...found.values()][0], left = near ? near.box[2] : bx0 - 1, right = far ? far.box[0] : bx1 + 1;
    // The region's rows when it is on this line; else a line's reach above and below.
    const y = middle(beside)[1], regional = y > ry0 - 1 && y < ry1 + 1;
    const got = right > left ? between(left, right, regional ? ry0 - 1 : y - 1.3 * em, regional ? ry1 + 1 : y + 1.3 * em, new Set([lines.get(beside)])) : { chosen: [] };
    if (got.chosen.length >= 0.5 * own && got.chosen.length <= 1.6 * own + 3) return placed(got, Boolean(near && far));
  }
  // Plain text has no region of its own to fall back on.
  if (check.kind === "text") return null;
  // The region, when the span's own characters or a neighbour are found at it.
  const hit = [];
  for (let index = from; index < to; index++) {
    const character = found.get(index);
    if (character && rows(character) && middle(character)[0] > rx0 - 1.5 && middle(character)[0] < rx1 + 1.5) hit.push(character);
  }
  if (before && !(rows(before) && before.box[2] < (rx0 + rx1) / 2)) before = undefined;
  if (after && !(rows(after) && after.box[0] > (rx0 + rx1) / 2)) after = undefined;
  const on = new Set([...hit, before, after].filter(Boolean).map((character) => lines.get(character)));
  if (!on.size) return null;
  const got = between(before ? before.box[2] : rx0 - 1, after ? after.box[0] : rx1 + 1, ry0 - 1, ry1 + 1, on);
  return got.chosen.length ? placed(got, false) : null;
}

/** The picture a check is read from, and the page region it covers. */
export async function cropCheck(document, check, characters) {
  let box = check.box, others = [], own = [];
  if (check.kind !== "lead") {
    // The characters give the span's lines. Its stored region can be several
    // lines tall, and helps only with the width: all of it when the width is
    // not known exactly, else no more than a drawn bar or bracket at an end
    // (a modulus bar is a line, not a character).
    const placed = spanBox(check, characters);
    if (!placed) return null;
    ({ others = [], own = [] } = placed);
    const reach = placed.exact ? 8 : Infinity;
    const left = placed.box[0] - check.box[0], right = check.box[2] - placed.box[2];
    box = check.alone || check.kind === "text" ? placed.box : [placed.box[0] - (left > 0 && left <= reach ? left : 0), placed.box[1],
      placed.box[2] + (right > 0 && right <= reach ? right : 0), placed.box[3]];
  }
  const [growX, growY] = check.grow, [x0, y0, x1, y1] = box;
  if (check.kind !== "lead") {
    const image = await document.renderRegion(check.page + 1, [Math.max(0, x0 - FAR), Math.max(0, y0 - FAR), x1 + FAR, y1 + FAR], SCALE);
    return inkCrop(clearLeaders(clearOthers(clearForeign(image), others, own), characters), box, check.grow);
  }
  const image = await document.renderRegion(check.page + 1, [Math.max(0, x0 - growX), Math.max(0, y0 - growY), x1 + growX, y1 + growY], SCALE);
  return inkCrop(image, box);
}

// The picture reader's own spellings, not differences in what is printed:
// + read as a dagger, $ as a section sign or a blackboard S; where Whiskers
// has a vector arrow, the arrow read as a bar or not at all; where Whiskers
// has "at most", the sign read as "much less".
function respell(latex, ours) {
  let text = latex.replace(/\\dagger(?![a-zA-Z])/g, "+").replace(/\\S(?![a-zA-Z])/g, "\\$")
    .replace(/\\mathbb\s*\{\s*S\s*([^{}]*)\}/g, "\\$$$1");
  if (/\\(overrightarrow|vec)(?![a-zA-Z])/.test(ours)) text = text.replace(/\\(overrightarrow|vec|overline|bar)(?![a-zA-Z])/g, "");
  if (/\\(leq|leqslant|le)(?![a-zA-Z])|[≤⩽]/.test(ours)) text = text.replace(/\\ll(?![a-zA-Z])/g, "\\leq");
  if (/\\(geq|geqslant|ge)(?![a-zA-Z])|[≥⩾]/.test(ours)) text = text.replace(/\\gg(?![a-zA-Z])/g, "\\geq");
  return text;
}
// And its habits: a rule, an arc or a frame in the crop read as an underline,
// overline, brace or box; a sans-serif 0 read as O, letter case in sans-serif
// faces and with it l and I, which are one stroke there.
function habits(latex, other) {
  let text = latex;
  for (const rule of ["underline", "underbar", "overline", "underbrace", "overbrace", "fbox", "boxed", "cal", "mathcal"])
    if (!other.includes("\\" + rule)) text = text.replace(new RegExp("\\\\" + rule + "(?![a-zA-Z])", "g"), "");
  return tokens(text).map((token) => /^[A-Za-z]$/.test(token) ? token.toLowerCase().replace("o", "0").replace("l", "i") : token);
}

/** How a second reading compares with Whiskers': { status, similarity }. */
export function compare(check, vision) {
  if (check.kind === "lead") {
    const found = coverage(vision, check.text);
    return { status: found >= 0.95 ? "agree" : "lead", similarity: found };
  }
  if (normalise(check.whiskers) === normalise(vision)) return { status: "agree", similarity: 1 };
  if (check.kind === "text" && normalise(scripted(check.whiskers)) === normalise(scripted(vision))) return { status: "agree", similarity: 1 };
  // A label read as a script of nothing (^{a+1}) is the label.
  const plain = check.kind === "text" ? scripted : (text) => text;
  const whiskers = plain(respell(check.whiskers, check.whiskers)), reading = plain(respell(vision, check.whiskers).replace(/^\s*[\^_]\s*(?=\{)/, ""));
  const ours = habits(whiskers, reading), theirs = habits(reading, whiskers);
  if (ours.join(" ") === theirs.join(" ")) return { status: "agree", similarity: 1, habit: true };
  // Brackets printed round the span, outside it, come into its crop.
  const wrapped = theirs.length === ours.length + 2 && ["()", "[]", "||"].includes(theirs[0] + theirs.at(-1));
  if (wrapped && theirs.slice(1, -1).join(" ") === ours.join(" ")) return { status: "agree", similarity: 1, habit: true };
  // So does one bracket of a pair the span sits inside, when the span's own brackets pair up.
  const depth = (list, open, close) => list.reduce((sum, token) => sum + (token === open ? 1 : token === close ? -1 : 0), 0);
  const paired = [["(", ")"], ["[", "]"]].every(([open, close]) => depth(ours, open, close) === 0);
  if (paired && theirs.length === ours.length + 1 &&
      (([")", "]"].includes(theirs.at(-1)) && theirs.slice(0, -1).join(" ") === ours.join(" ")) ||
       (["(", "["].includes(theirs[0]) && theirs.slice(1).join(" ") === ours.join(" "))))
    return { status: "agree", similarity: 1, habit: true };
  // And a closing bracket of the span's own that the reading leaves off its end is the crop's edge, not the print.
  if (paired && ours.length === theirs.length + 1 && [")", "]"].includes(ours.at(-1)) && ours.slice(0, -1).join(" ") === theirs.join(" "))
    return { status: "agree", similarity: 1, habit: true };
  const similarity = tokenSimilarity(tokens(whiskers), tokens(reading));
  if (similarity < 0.8) return { status: "disagree", similarity };
  // A small difference is worth a person's look when Whiskers' reading is
  // visibly unfinished or the picture has something inside the formula that
  // the reading lacks (a lost exponent, sign or bracket). Any other small
  // difference is far more often the reader's own slip (one glyph for
  // another, a neighbour at the crop's edge): it is kept, but not counted.
  return { status: check.whiskers.includes(UNREAD) || unfinished(ours) || lacking(ours, theirs) ? "minor" : "slight", similarity };
}
// A reading with a bracket left open, an empty pair of brackets, or an operator at its end.
function unfinished(list) {
  const depth = (open, close) => list.reduce((sum, token) => sum + (token === open ? 1 : token === close ? -1 : 0), 0);
  return depth("(", ")") !== 0 || depth("[", "]") !== 0 || ["+", "-", "=", "^", "_", "\\times"].includes(list.at(-1)) ||
    list.some((token, k) => (token === "(" && list[k + 1] === ")") || ((token === "+" || token === "-") && list[k + 1] === "}"));
}
// Every token of ours is in theirs, in order, and theirs has more between them.
function lacking(ours, theirs) {
  const blocks = matchingBlocks(ours, theirs).filter((block) => block.size);
  if (!blocks.length || blocks.reduce((sum, block) => sum + block.size, 0) !== ours.length) return false;
  return blocks.at(-1).b + blocks.at(-1).size - blocks[0].b > ours.length;
}

/**
 * The second opinion on one document.
 * @param questions [{ id, label, parts }] as browse-questions.js readQuestion gives parts
 * @param spans [{ block, start, latex, page, box }]: the formula spans with their source regions
 * @param document an evidence document with renderRegion (mupdf-evidence.js)
 * @param read (picture) => { latex, capped }: the picture reader
 * @param progress (done, total) => false to stop early; the result then has stopped: true
 * @returns per question, the flagged items; agreeing items are counted only.
 */
export async function secondOpinion({ questions, spans, document, read, progress = () => {} }) {
  const byBlock = new Map();
  for (const span of spans) (byBlock.get(span.block) ?? byBlock.set(span.block, []).get(span.block)).push(span);
  const entries = questions.map((question) => ({ question: question.id, label: question.label, checked: 0, agreed: 0, unread: 0, flags: [] }));
  // Page by page, so each page is read and drawn from once.
  const checks = questions.flatMap((question, index) => planChecks(question, byBlock).map((check, order) => ({ ...check, index, order })))
    .sort((a, b) => a.page - b.page || a.index - b.index || a.order - b.order);
  const result = { model: SECOND_OPINION_MODEL, checked: 0, agreed: 0, unread: 0, flagged: 0, slight: 0, questions: [] };
  let reading = 0, held = null, characters = [];
  for (const [done, check] of checks.entries()) {
    // The host may stop the check here (a person asked for something else).
    if (await progress(done, checks.length) === false) {
      result.stopped = true;
      break;
    }
    if (held !== check.page) {
      if (held != null) document.release(held + 1);
      held = check.page;
      characters = pageCharacters((await document.page(held + 1)).evidence);
    }
    const entry = entries[check.index], crop = await cropCheck(document, check, characters);
    const started = performance.now();
    const seen = crop && await read(crop);
    reading += performance.now() - started;
    // A span that cannot be placed, a crop with nothing in it or a reading
    // that ran on without ending is unverified: neither agreement nor a difference.
    if (!seen || seen.capped || !seen.latex) {
      entry.unread++;
      continue;
    }
    entry.checked++;
    const { status, similarity } = compare(check, seen.latex);
    if (status === "agree") entry.agreed++;
    else entry.flags.push({ kind: check.kind, status, part: check.part, block: check.block, page: check.page + 1, box: crop.box,
      whiskers: check.whiskers, vision: seen.latex, similarity: Math.round(similarity * 1000) / 1000, order: check.order });
  }
  if (held != null) document.release(held + 1);
  for (const entry of entries) {
    entry.flags = entry.flags.sort((a, b) => a.order - b.order).map(({ order, ...flag }) => flag);
    for (const key of ["checked", "agreed", "unread"]) result[key] += entry[key];
    // Slight differences are kept with the flags but are not something to check.
    result.flagged += entry.flags.filter((flag) => flag.status !== "slight").length;
    result.slight += entry.flags.filter((flag) => flag.status === "slight").length;
    if (entry.checked || entry.unread) result.questions.push(entry);
  }
  result.reading_seconds = Math.round(reading) / 1000;
  return result;
}

/**
 * The run diagnostic a second opinion is stored as: one entry of the checked
 * run's diagnostics, replaced when the check is made again. result is
 * secondOpinion's (its questions carrying their revision), or { error }.
 */
export function opinionDiagnostic(result, provenance) {
  const { error, questions = [], reading_seconds, ...counts } = result;
  return {
    reason: error ? "The maths could not be read a second time: " + error
      : counts.flagged ? `Maths to check: ${counts.flagged} of ${counts.checked} formulas read differently from the page picture.`
        : `The maths read the same a second time (${counts.checked} formulas).`,
    second_opinion: { ...provenance, state: error ? "failed" : "checked", ...counts,
      // Only questions with something to check are kept; the rest are counted above.
      questions: questions.filter((question) => question.flags.length) },
  };
}
