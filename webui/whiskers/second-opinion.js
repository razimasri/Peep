// Maths second opinion: double-entry bookkeeping for extracted maths.
// Whiskers stays the source of truth. A picture reader (formula-reader.js)
// reads the same printed region independently, and each place where the two
// differ is listed for a person to check. Nothing here changes extracted
// content, and the second reading is never offered as the answer.
//
// Two kinds of check:
//  - span: a formula Whiskers read (content_math), cropped at its source
//    region. Bare quantities and formulas of fewer than three tokens are not
//    checked: they were never wrong in the trial that chose this reader.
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

/** A formula worth a second reading: not a bare quantity, at least three tokens. */
export const riskySpan = (latex) => !/^\\pu\{[^{}]*\}$/.test(latex.trim()) && tokens(latex).length >= 3;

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
  if (/^[\p{L}]{2,}[.,:;]?$/u.test(text) && !(block.runs ?? []).some((run) => run.latex != null)) return false;
  return /[\p{L}\p{N}\p{Sm}()[\]{}|\-–\u239b-\u23ae⁰¹²³⁴-⁹⁺⁻ⁿ₀-₉]/u.test(text);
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
function inkCrop(image, box, pad = 1.5) {
  const { width, height, data } = image, [left, top] = image.box;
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
    if (x0 > 0 && column(x0 - 1, y0, y1)) x0--, changed = true;
    if (x1 < width - 1 && column(x1 + 1, y0, y1)) x1++, changed = true;
    if (y0 > 0 && row(y0 - 1, x0, x1)) y0--, changed = true;
    if (y1 < height - 1 && row(y1 + 1, x0, x1)) y1++, changed = true;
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

// Where a span is printed. Its stored region can cover only some of its
// characters (the italic ones), so the span is found among the page's
// characters: the gap between the prose before and after it on its line, else
// the characters aligned with it, at the height of its stored region. null
// when it cannot be placed.
function spanBox(check, characters) {
  if (check.alone) return { box: check.within };
  const [bx0, by0, bx1, by1] = check.within, [from, to] = check.span, printed = Array.from(check.printed);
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
  const places = printed.flatMap((character, index) => character.trim() ? [index] : []), found = new Map();
  for (const { a, b, size } of matchingBlocks(places.map((index) => plain(printed[index])), here.map((character) => character.c)))
    for (let k = 0; k < size; k++) found.set(places[a + k], here[b + k]);
  // The stored region says which line (or fraction rows) the span is on, but
  // it can take in the line above or below as well (a bracket font's boxes
  // are tall). A character the alignment gives to other text of the block is
  // never the span's; one it gives to nothing may be (a numerator, an index).
  const elsewhere = new Set([...found].filter(([index]) => index < from || index >= to).map(([, character]) => character));
  const level = (character) => character && !elsewhere.has(character) &&
    middle(character)[1] > check.box[1] - 1 && middle(character)[1] < check.box[3] + 1;
  const hit = [], bounds = (list) => union(list.map((character) => character.box));
  for (let index = from; index < to; index++) if (level(found.get(index))) hit.push(found.get(index));
  const own = places.filter((index) => index >= from && index < to).length;
  let before, after;
  for (let index = from - 1; index > Math.max(-1, from - 4) && !before; index--) before = found.get(index);
  for (let index = to; index < Math.min(printed.length, to + 3) && !after; index++) after = found.get(index);
  const beside = (character) => !character || (middle(character)[1] > check.box[1] - 1 && middle(character)[1] < check.box[3] + 1);
  // A tall region also reaches lines of other blocks, whose characters match
  // nothing here. A line the span is not on, which carries on just past the
  // span's width, is running text; a numerator or a limit stops with the span.
  const ownLines = new Set([...hit, before, after].filter(Boolean).map((character) => lines.get(character)));
  const within = (left, right) => {
    const running = new Set(here.filter((character) => {
      const [x] = middle(character);
      return !ownLines.has(lines.get(character)) && ((x < left && x > left - 0.6 * em) || (x > right && x < right + 0.6 * em));
    }).map((character) => lines.get(character)));
    return here.filter((character) => level(character) && !running.has(lines.get(character)) &&
      middle(character)[0] >= left - 0.5 && middle(character)[0] <= right + 0.5);
  };
  if (beside(before) && beside(after) && (hit.length || before || after) &&
      (before || from === 0) && (after || to >= check.printed.trimEnd().length)) {
    const left = before ? before.box[2] : bx0 - 1, right = after ? after.box[0] : bx1 + 1;
    const chosen = right > left ? within(left, right) : [];
    // Between its neighbours the span's width is known exactly.
    if (chosen.length) return { box: bounds(chosen), exact: Boolean(before && after) };
  }
  if (!hit.length || hit.length < 0.4 * own) return null;
  const [left, , right] = bounds(hit);
  return { box: bounds([...hit, ...within(left - 0.5, right + 0.5)]) };
}

/** The picture a check is read from, and the page region it covers. */
export async function cropCheck(document, check, characters) {
  let box = check.box;
  if (check.kind === "span") {
    // The characters give the span's lines. Its stored region can be several
    // lines tall, and helps only with the width: all of it when the width is
    // not known exactly, else no more than a drawn bar or bracket at an end
    // (a modulus bar is a line, not a character).
    const placed = spanBox(check, characters);
    if (!placed) return null;
    const reach = placed.exact ? 8 : Infinity;
    const left = placed.box[0] - check.box[0], right = check.box[2] - placed.box[2];
    box = check.alone ? placed.box : [placed.box[0] - (left > 0 && left <= reach ? left : 0), placed.box[1],
      placed.box[2] + (right > 0 && right <= reach ? right : 0), placed.box[3]];
  }
  const [growX, growY] = check.grow, [x0, y0, x1, y1] = box;
  const image = await document.renderRegion(check.page + 1, [Math.max(0, x0 - growX), Math.max(0, y0 - growY), x1 + growX, y1 + growY], SCALE);
  return inkCrop(image, box);
}

// The picture reader's own habits, not differences in what is printed: a rule
// in the crop read as an underline or overline, a sans-serif 0 read as O,
// letter case in sans-serif faces, + read as a dagger, $ read as a section
// sign; and brackets that stand just outside a span.
function habits(latex, other) {
  let text = latex.replace(/\\dagger(?![a-zA-Z])/g, "+").replace(/\\S(?![a-zA-Z])/g, "\\$");
  for (const rule of ["underline", "underbar", "overline"])
    if (!other.includes("\\" + rule)) text = text.replace(new RegExp("\\\\" + rule + "(?![a-zA-Z])", "g"), "");
  return tokens(text).map((token) => /^[A-Za-z]$/.test(token) ? token.toLowerCase().replace("o", "0") : token);
}

/** How a second reading compares with Whiskers': { status, similarity }. */
export function compare(check, vision) {
  if (check.kind === "lead") {
    const found = coverage(vision, check.text);
    return { status: found >= 0.95 ? "agree" : "lead", similarity: found };
  }
  if (normalise(check.whiskers) === normalise(vision)) return { status: "agree", similarity: 1 };
  const ours = habits(check.whiskers, vision), theirs = habits(vision, check.whiskers);
  if (ours.join(" ") === theirs.join(" ")) return { status: "agree", similarity: 1, habit: true };
  // Brackets printed round the span, outside it, come into its crop.
  const wrapped = theirs.length === ours.length + 2 && ["()", "[]", "||"].includes(theirs[0] + theirs.at(-1));
  if (wrapped && theirs.slice(1, -1).join(" ") === ours.join(" ")) return { status: "agree", similarity: 1, habit: true };
  const similarity = tokenSimilarity(tokens(check.whiskers), tokens(vision));
  return { status: similarity >= 0.8 ? "minor" : "disagree", similarity };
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
  const result = { model: SECOND_OPINION_MODEL, checked: 0, agreed: 0, unread: 0, flagged: 0, questions: [] };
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
    result.flagged += entry.flags.length;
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
