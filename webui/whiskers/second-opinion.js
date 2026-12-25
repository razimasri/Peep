// Maths second opinion: double-entry bookkeeping for extracted maths.
// Whiskers stays the source of truth. A picture reader (formula-reader.js)
// reads the same printed region independently, and each place where the two
// differ is listed for a person to check. Nothing here changes extracted
// content. Over a formula left in pieces the question shows the second reading,
// marked as unchecked (../second-reading.js); pieces says what it covers.
//
// One check is one whole printed formula (formula-regions.js), compared with
// everything Whiskers wrote in that place. A formula is worth a check for:
//  - a formula Whiskers read (content_math). Bare quantities and formulas of
//    fewer than three tokens are not checked: they were never wrong in the
//    trial that chose this reader. Nor are money amounts, percentages and
//    nuclides, which the reader misreads. One holding a symbol Whiskers could
//    not read (U+FFFD) always is, and any other reading of it is to check.
//  - maths Whiskers left as plain text: an equals sign, a root or a raised or
//    lowered character or an unread symbol among short words.
//  - a tiny block that may be a piece of a formula (a display broken up, a
//    stray denominator, loose modulus bars).
// The check's kind says what Whiskers wrote there: span (one formula), lead
// (pieces in several blocks) or text (anything else).
import { coverage, normalise, tokens, tokenSimilarity } from "./latex-compare.js";
import { formulaRegions, plain, SCALE, wordy } from "./formula-regions.js";
import { matchingBlocks } from "./sequence-matcher.js";
import { FORMULA_MODEL } from "./formula-reader.js";
import { placeSymbols } from "./unread-symbols.js";

export const SECOND_OPINION_MODEL = FORMULA_MODEL;
const TINY = 6; // characters: a block this short may be a piece of a formula
const FIGURE = 2500; // pt²: a figure or table larger than this owns the labels near it

const boxOf = (block) => block.regions?.[0]?.box;
const pageOf = (block) => block.regions?.[0]?.page;
const overlaps = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
const union = (boxes) => [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])),
  Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];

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
    .replace(/∫/gu, "\\int ").replace(/√\s*(\d+(?:\.\d+)?|\p{L})/gu, "\\sqrt{$1}").replace(/√/gu, "\\sqrt ").replace(/\u2011/gu, "-");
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

// What a question's blocks say where: its written content by part (and choice).
function partLists(question, index) {
  const lists = [];
  const walk = (parts) => {
    for (const part of parts ?? []) {
      lists.push({ index, part: part.label ?? "", blocks: part.blocks ?? [] });
      for (const choice of part.choices ?? []) lists.push({ index, part: (part.label ?? "") + (choice.label ?? ""), blocks: choice.blocks ?? [] });
      walk(part.parts);
    }
  };
  walk(question.parts);
  return lists;
}
const written = (block) => (block.kind === "text" || block.kind === "equation") && boxOf(block);

// What makes a formula worth a second reading, by page: Map(page → [{ kind, list, block, start, end, box }]).
function seedChecks(lists, spans) {
  const pages = new Map();
  const add = (page, seed) => (pages.get(page) ?? pages.set(page, []).get(page)).push(seed);
  for (const list of lists)
    for (const block of list.blocks) {
      const own = spans.get(block.id) ?? [];
      for (const span of own)
        if (riskySpan(span.latex) && span.box[2] > span.box[0] && span.box[3] > span.box[1])
          add(span.page, { kind: "span", list, block, start: span.start, end: span.end, box: span.box });
      if (!written(block)) continue;
      for (const stretch of plainMaths(block, own))
        if (riskySpan(stretch.text) && !/\.{4}|…{2}/.test(stretch.text)) add(pageOf(block), { kind: "text", list, block, start: stretch.start, end: stretch.end });
      if (piece(block)) add(pageOf(block), { kind: "lead", list, block, start: 0, end: Infinity, box: boxOf(block) });
    }
  return pages;
}

const centre = (box) => [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
const holds = (box, [x, y], slack = 0) => x >= box[0] - slack && x <= box[2] + slack && y >= box[1] - slack && y <= box[3] + slack;

// Which printed character of the page each character of a block's text is:
// Map(index in the text → character). Fonts are drawn in turn, so drawing
// order is not reading order: lines by height (a script stays with its line),
// then left to right.
function alignBlock(block, characters, spans) {
  const box = boxOf(block), here = characters.filter((character) => holds(box, centre(character.box), 2)), found = new Map();
  if (!here.length) return found;
  const y = ({ box }) => (box[1] + box[3]) / 2, em = Math.max(...here.map(({ size }) => size)), lines = new Map();
  let line = 0, last = null;
  for (const character of here.sort((a, b) => y(a) - y(b))) {
    if (last != null && y(character) - last > 0.45 * em) line++;
    last = y(character);
    lines.set(character, line);
  }
  here.sort((a, b) => lines.get(a) - lines.get(b) || a.box[0] - b.box[0]);
  const printed = Array.from(block.printed ?? ""), places = printed.flatMap((character, index) => character.trim() ? [index] : []);
  for (const { a, b, size } of matchingBlocks(places.map((index) => plain(printed[index])), here.map(({ c }) => c.replace(/[\ufdd0-\ufdef]/, UNREAD))))
    for (let k = 0; k < size; k++) found.set(places[a + k], here[b + k]);
  // A formula has a place of its own, which tells it from its like elsewhere in the block.
  for (const span of spans) {
    const inside = here.filter((character) => holds(span.box, centre(character.box), 1)), own = places.filter((index) => index >= span.start && index < span.end);
    const match = matchingBlocks(own.map((index) => plain(printed[index])), inside.map(({ c }) => c)).filter(({ size }) => size);
    if (!match.length || own.some((index) => found.has(index) && holds(span.box, centre(found.get(index).box), 3))) continue;
    for (const index of own) found.delete(index);
    for (const { a, b, size } of match) for (let k = 0; k < size; k++) found.set(own[a + k], inside[b + k]);
  }
  return found;
}

// What Whiskers wrote of a region in one block: { start, runs: [{ text } or
// { latex }], printed }, or null. The stretch of the block's text with the
// most of its characters inside the region and the fewest outside it.
function writtenIn(region, block, spans, found) {
  const printed = Array.from(block.printed ?? ""), atoms = [];
  const score = (index) => found.has(index) ? region.characters.has(found.get(index)) ? 1 : -1 : 0;
  for (let index = 0; index < printed.length;) {
    const span = spans.find((span) => span.start === index && span.end > index);
    let sum = 0;
    for (let k = index; k < (span?.end ?? index + 1); k++) sum += score(k);
    if (span && !sum && ![...Array(span.end - span.start).keys()].some((k) => found.has(span.start + k)))
      sum = holds(region.box, centre(span.box), 1) ? 0.5 : 0;
    atoms.push({ start: index, end: span?.end ?? index + 1, span, sum, blank: !span && !printed[index].trim() });
    index = atoms.at(-1).end;
  }
  let best = null, from = 0, sum = 0;
  for (const [k, atom] of atoms.entries()) {
    if (sum <= 0) from = k, sum = 0;
    sum += atom.sum;
    if (atom.sum > 0 && sum > (best?.sum ?? 0)) best = { sum, from, to: k };
  }
  if (!best) return null;
  let { from: first, to } = best;
  while (atoms[first].sum <= 0) first++;
  // Characters no one could place belong to the word they stand in.
  while (first > 0 && !atoms[first - 1].blank && atoms[first - 1].sum === 0) first--;
  while (to < atoms.length - 1 && !atoms[to + 1].blank && atoms[to + 1].sum === 0) to++;
  // Nor do whole words beside the stretch, while the region has characters no text accounts for (a letter
  // the page's font calls by another name).
  const known = new Set(found.values()), box = boxOf(block);
  let spare = [...region.characters].filter((character) => !known.has(character) && holds(box, centre(character.box), 2)).length;
  for (const side of [-1, 1]) {
    let at = side < 0 ? first : to, count = 0;
    while (atoms[at + side]?.blank || (atoms[at + side]?.sum === 0 && !atoms[at + side].span && !/\p{L}{3}/u.test(wordAt(atoms, at + side, printed)))) {
      at += side;
      if (atoms[at].blank) continue;
      if (++count > spare) break;
      if (side < 0) first = at; else to = at;
    }
    spare -= Math.min(spare, count);
  }
  // The block's unread symbols, in reading order, stay with their characters.
  const all = placeSymbols(atoms.map(({ start, end, span }) => span ? { latex: span.latex } : { text: printed.slice(start, end).join("") }), (block.runs ?? []).flatMap(({ symbols }) => symbols ?? []));
  const runs = [];
  for (const { latex, text, symbols = [] } of all.slice(first, to + 1)) {
    if (latex != null || runs.at(-1)?.text == null) runs.push({ ...(latex != null ? { latex } : { text }), ...(symbols.length ? { symbols } : {}) });
    else {
      runs.at(-1).text += text;
      if (symbols.length) runs.at(-1).symbols = [...(runs.at(-1).symbols ?? []), ...symbols];
    }
  }
  let start = atoms[first].start, end = atoms[to].end;
  // Blanks round the stretch are nobody's: a piece that is all its block says is the whole block.
  if (!printed.slice(0, start).join("").trim() && !printed.slice(end).join("").trim()) start = 0, end = printed.length;
  return { block, runs, start, end, printed: printed.slice(start, end).join("").trim() };
}
// Signs of the region (∫, ×, a tall bracket) that could not be placed: fonts
// call such glyphs by other names. Either a block of signs alone inside the
// region, or the sign a line of the sentence begins or ends with, when the
// region has a character there that no block accounts for (claimed: those some do).
function signIn(region, block, found, claimed) {
  if (!written(block)) return null;
  const printed = Array.from(block.printed ?? ""), text = printed.join("").trim();
  const sign = (text) => text && text.length <= TINY && !/[\p{L}\p{N}\ufffd]/u.test(text);
  if (!found.size && sign(text)) return holds(region.box, centre(boxOf(block)), 1) ? { block, runs: [{ text }], start: 0, end: printed.length, printed: text } : null;
  if (![...region.characters].some((character) => !claimed.has(character) && holds(boxOf(block), centre(character.box), 2))) return null;
  const [, lead, first] = /^(\s*)(\S*)/u.exec(printed.join("")), [, last, tail] = /(\S*)(\s*)$/u.exec(printed.join(""));
  for (const [word, start] of [[first, lead.length], [last, printed.length - tail.length - Array.from(last).length]]) {
    const end = start + Array.from(word).length;
    if (sign(word) && /[^.,;:]/.test(word) && ![...Array(end - start).keys()].some((k) => found.has(start + k))) return { block, runs: [{ text: word }], start, end, printed: word };
  }
  return null;
}
function wordAt(atoms, at, printed) {
  let from = at, to = at;
  while (from > 0 && !atoms[from - 1].blank) from--;
  while (to < atoms.length - 1 && !atoms[to + 1].blank) to++;
  return printed.slice(atoms[from].start, atoms[to].end).join("");
}
// The runs as one string; as LaTeX, the signs that LaTeX reads as its own are escaped in the plain text.
const joined = (runs, escaped) => runs.map(({ latex, text }) => latex != null ? ` ${latex} ` : escaped ? text.replace(/[{}$%]/g, "\\$&") : text).join("").trim();

// The checks of a page, one for each printed formula: every seed's region, and
// what Whiskers wrote inside it in reading order.
function planPage(page, seeds, spans, lists, regions) {
  const home = new Map(regions.regions.flatMap((region) => [...region.characters].map((character) => [character, region])));
  const aligned = new Map(), checks = [];
  const align = (block) => aligned.get(block) ?? aligned.set(block, alignBlock(block, regions.characters, spans.get(block.id) ?? [])).get(block);
  let groups = []; // { list, regions, frame, seeds }
  let lost = 0;
  for (const seed of seeds) {
    const { block, list, box } = seed, found = align(block), votes = new Map(), length = Math.min(seed.end, (block.printed ?? "").length);
    const own = [...Array(Math.max(0, length - seed.start)).keys()].flatMap((k) => found.get(seed.start + k) ?? []);
    // The alignment and the stored region bear each other out, or each stands alone.
    const near = box ? own.filter((character) => holds(box, centre(character.box), 3)) : own;
    const there = near.length || !box ? [] : regions.characters.filter((character) => holds(box, centre(character.box)));
    const text = Array.from(block.printed ?? "").slice(seed.start, length).filter((c) => c.trim()).map(plain);
    const like = (list) => list.filter(({ c }) => text.includes(c.replace(/[\ufdd0-\ufdef]/, UNREAD))).length / Math.max(list.length, text.length, 1);
    for (const character of near.length ? near : like(there) > like(own) || !own.length ? there : own)
      votes.set(home.get(character), (votes.get(home.get(character)) ?? 0) + 1);
    for (const region of votes.keys()) if (!region?.maths) votes.delete(region); // a word of the sentence
    if (!votes.size) {
      if (seed.kind !== "lead") lost++;
      continue;
    }
    // A stray character on another line is the alignment's mistake.
    const main = [...votes].sort((a, b) => b[1] - a[1])[0], high = ({ box }) => box[3] - box[1];
    const beside = (region) => Math.min(region.box[3], main[0].box[3]) - Math.max(region.box[1], main[0].box[1]) > 0.3 * Math.min(high(region), high(main[0]));
    const chosen = [...votes].filter(([region, count]) => beside(region) || count >= 0.25 * main[1]).map(([region]) => region);
    if (seed.kind !== "span" || chosen.length === 1) {
      for (const region of chosen) groups.push({ list, regions: [region], seeds: [seed] });
      continue;
    }
    // One formula to Whiskers, several on the page: rows of a ruled drawing, or a formula set wide.
    const boxes = chosen.map((region) => region.box), area = union(boxes), frame = regions.ruled(boxes);
    if (frame && frame[2] - frame[0] < 420 && frame[3] - frame[1] < 330) groups.push({ list, regions: chosen, frame, seeds: [seed] });
    else if (boxes.sort((a, b) => a[1] - b[1]).every((row, k) => !k || row[1] - Math.max(...boxes.slice(0, k).map((above) => above[3])) < 8) && area[3] - area[1] < 80) groups.push({ list, regions: chosen, seeds: [seed] });
    else groups.push({ list, regions: [chosen.sort((a, b) => votes.get(b) - votes.get(a))[0]], seeds: [seed] });
  }
  // Seeds of one region, or of regions printed over one another, are one check.
  const placed = (group) => ({ ...group, region: group.regions.length > 1 || group.frame ? regions.join(group.regions, group.frame) : group.regions[0] });
  const shared = (a, b) => {
    const across = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), down = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
    return across > 0 && down > 0 && across * down > 0.1 * Math.min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1]));
  };
  groups = groups.map(placed);
  for (let k = 0; k < groups.length; k++)
    for (let j = k + 1; j < groups.length; j++) {
      const a = groups[k], b = groups[j];
      if (!a.regions.some((region) => b.regions.includes(region)) && !shared(a.region.box, b.region.box)) continue;
      groups[k] = placed({ list: a.list, regions: [...new Set([...a.regions, ...b.regions])], frame: a.frame ?? b.frame, seeds: [...a.seeds, ...b.seeds] });
      groups.splice(j, 1);
      j = k;
    }
  const figures = lists.flatMap(({ blocks }) => blocks.filter((block) => pageOf(block) === page && boxOf(block) && ["figure", "graph", "table"].includes(block.kind)).map(boxOf))
    .filter((box) => (box[2] - box[0]) * (box[3] - box[1]) > FIGURE).map((box) => [box[0] - 10, box[1] - 10, box[2] + 10, box[3] + 10]);
  for (const { region, seeds, frame } of groups) {
    const kinds = new Set(seeds.map(({ kind }) => kind));
    const wrote = (region) => {
      // A formula's pieces may have gone to different parts: it is the part's that has most of it.
      const near = lists.filter((list) => seeds.some((seed) => seed.list === list)).map((list) => ({ list, blocks: list.blocks.filter((block) => boxOf(block) && pageOf(block) === page && overlaps(boxOf(block), region.box)) }));
      const claimed = new Set(near.flatMap(({ blocks }) => blocks.flatMap((block) => [...align(block).values()])));
      const pieces = near.flatMap(({ list, blocks }) => blocks.flatMap((block) => writtenIn(region, block, spans.get(block.id) ?? [], align(block)) ?? signIn(region, block, align(block), claimed) ?? [])
        .map((piece) => ({ ...piece, list })));
      if (!pieces.length) return null;
      // The sentence's stop or comma after it is not the formula's.
      const ending = pieces.at(-1).runs, last = ending.at(-1);
      if (last.text != null && !/^[.,;:]$/.test(last.text)) last.text = last.text.replace(/(?<=\S)[.,;:]$/, "");
      else if (ending.length > 1 && last.text != null) ending.pop();
      const { list } = pieces.reduce((most, piece) => piece.printed.length > most.printed.length ? piece : most);
      const runs = pieces.flatMap(({ runs }, k) => k ? [{ text: " " }, ...runs] : runs), text = joined(runs, true);
      const loose = runs.map(({ text }) => text ?? "").join(""), formulas = runs.filter(({ latex }) => latex != null);
      const kind = pieces.filter(({ printed }) => /[^\s.,;:]/.test(printed)).length > 1 && !frame ? "lead"
        : formulas.length === 1 && !/[\p{L}\p{N}=√+\-−–⁰¹²³⁴-⁹⁺⁻⁼ⁿ₀-₉]/u.test(loose) ? "span" : "text";
      return { kind, region, text, index: list.index, part: list.part, block: pieces.find((piece) => piece.list === list).block.id,
        pieces: kind === "lead" ? pieces.map(({ block, start, end }) => ({ block: block.id, start, end })) : null,
        whiskers: kind === "lead" ? pieces.map(({ printed }) => printed).join(" | ").slice(0, 240) : kind === "span" ? formulas[0].latex : joined(runs),
        runs: kind === "span" && !formulas[0].symbols ? null : pieces.flatMap(({ runs }, k) => k ? [{ text: " | " }, ...runs] : runs) };
    };
    const check = wrote(region), seeded = kinds.has("span") || kinds.has("text");
    if (!check) {
      if (seeded) lost++;
      continue;
    }
    if (check.kind === "lead" ? !/[\p{L}\p{N}]/u.test(check.text) || (!seeded && figures.some((figure) => overlaps(region.box, figure)))
      // A lone piece is no formula; an answer's frame, x = ( ....... , ....... ), is cut at its answer line.
      : !seeded || !riskySpan(check.text) || /\($/.test(check.text)) continue;
    checks.push({ ...check, page, core: region.core && wrote(regions.region(region.core)) });
  }
  return { checks, lost };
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
  // The thin space of 19 854 200, read as a stop or a comma.
  if (/\d(?:\\,|\s)\d{3}(?!\d)/.test(ours)) text = text.replace(/(?<=\d)\s*(?:\\,|[.,~])\s*(?=(?:\d\s*){3}(?![\d\s]*\d))/g, " ").replace(/(?<=\d)\s*[.,~]\s*(?=(?:\d\s*){3}[.,~\s])/g, " ");
  // A colon after a script, read as a degree sign and a colon.
  if (!/°|\\circ/.test(ours)) text = text.replace(/\^\s*\{\s*[º°]\s*\}\s*(?=:)/g, "");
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

// The reading as it is stored and shown: without the font switches, spacing
// runs, phantoms and one-row arrays the reader writes for layout, some of
// which no typesetter here knows, and, for a formula cropped out of a
// sentence, without a sentence's word at either end.
export function tidy(latex, words = false, ours = "") {
  // Signs it has no letter for: a sans-serif % and a €.
  const signs = /%/.test(ours) ? latex.replace(/\\gamma\s*_\s*\{\s*(?:\\mathrm\s*\{\s*o\s*\}|o|0)\s*\}/g, "\\%") : /€/.test(ours) ? latex.replace(/\\(?:epsilon|in|mathcal\s*\{\s*E\s*\})(?![a-zA-Z])/g, "€") : latex;
  let text = signs.replace(/\\(?:sl|sf|tt|sc|it|cal|displaystyle|textstyle)(?![a-zA-Z])\s*/g, "").replace(/\\l(?![a-zA-Z])/g, "l").replace(/[_^]\s*\{\s*(?:\\[hv]?phantom\s*\{[^{}]*\}\s*)*\}/g, "")
    .replace(/\\begin\s*\{array\}\s*\{[^{}]*\}((?:(?!\\begin|\\end|\\\\)[^])*)(?:\\\\\s*)?\\end\s*\{array\}/g, (_, row) => row.replace(/(?<!\\)&/g, " "))
    .replace(/(?:\\(?:q?quad(?![a-zA-Z])|[,:;!])\s*){3,}/g, "\\quad ");
  // A word Whiskers has there too is the formula's own.
  const known = ours.replace(/\s/g, "").toLowerCase().replaceAll("l", "i");
  const word = (body) => wordy(body.replace(/[\s~]/g, "")) && !(body.replace(/[\s~]/g, "").match(/\p{L}{3,}/gu) ?? []).some((run) => known.includes(run.toLowerCase().replaceAll("l", "i")));
  for (let before = ""; !words && before !== text;) {
    before = text;
    text = text.replace(/^\s*(?:\\(?:mathrm|text|textrm|operatorname)\s*)\{([^{}]*)\}/, (all, body) => word(body) ? "" : all)
      .replace(/\\(?:mathrm|text|textrm|operatorname)\s*\{([^{}]*)\}[\s.,;:]*$/, (all, body) => word(body) ? "" : all)
      .replace(/^\s*(?:\\(?:quad|[,:;! ])\s*)+|(?:\s*\\(?:quad|[,:;! ]))+\s*$/g, "");
  }
  // A drawing's reading may stop part way: its last whole row ends it.
  const open = [...text.matchAll(/\\(begin|end)\s*\{([a-z]+\*?)\}/g)].reduce((open, [, end, name]) => end === "end" ? open.slice(0, -1) : [...open, name], []);
  if (open.length) text = text.slice(0, Math.max(text.lastIndexOf("\\\\"), 0)) + open.reverse().map((name) => ` \\end{${name}}`).join("");
  return text.trim() || latex;
}

/** How a second reading compares with Whiskers': { status, similarity }. */
export function compare(check, vision) {
  if (check.kind === "lead") {
    const found = Math.max(coverage(vision, check.text), coverage(vision, scripted(check.text)));
    return { status: found >= 0.95 ? "agree" : "lead", similarity: found };
  }
  const written = check.kind === "text" ? check.text : check.whiskers;
  if (normalise(written) === normalise(vision)) return { status: "agree", similarity: 1 };
  if (check.kind === "text" && normalise(scripted(written)) === normalise(scripted(vision))) return { status: "agree", similarity: 1 };
  // A label read as a script of nothing (^{a+1}) is the label.
  const plain = check.kind === "text" ? scripted : (text) => text;
  const whiskers = plain(respell(written, written)), reading = plain(respell(vision, written).replace(/^\s*[\^_]\s*(?=\{)/, ""));
  const ours = habits(whiskers, reading), theirs = habits(reading, whiskers);
  if (ours.join(" ") === theirs.join(" ")) return { status: "agree", similarity: 1, habit: true };
  // A quantity's unit (v m s⁻¹) read as the letter's subscript.
  if (/^\s*\p{L}(?:\\,|~|\s)*(?:\\pu\s*\{|(?:[kcm]?m|[kM]?[NJWVg]|s)(?![\p{L}]))/u.test(written) && theirs[1] === "_") {
    const level = (list) => list.filter((token) => !["_", "{", "}"].includes(token)).join(" ");
    if (level(ours) === level(theirs)) return { status: "agree", similarity: 1, habit: true };
  }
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
  // The same characters, some of them raised or lowered in one reading only: p_{I₂}(g), p_{I₂(g)}.
  const flat = (list) => list.filter((token) => !["_", "^", "{", "}"].includes(token)).join(" ");
  if (similarity < 0.8) return { status: "disagree", similarity };
  // A small difference is worth a person's look when Whiskers' reading is
  // visibly unfinished or the picture has something inside the formula that
  // the reading lacks (a lost exponent, sign or bracket). Any other small
  // difference is far more often the reader's own slip (one glyph for
  // another, a neighbour at the crop's edge): it is kept, but not counted.
  return { status: check.whiskers.includes(UNREAD) || flat(ours) === flat(theirs) || unfinished(ours) || lacking(ours, theirs) ? "minor" : "slight", similarity };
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
  const lists = questions.flatMap(partLists), pages = [...seedChecks(lists, byBlock)].sort(([a], [b]) => a - b);
  const result = { model: SECOND_OPINION_MODEL, checked: 0, agreed: 0, unread: 0, flagged: 0, slight: 0, questions: [] };
  // Page by page, so each page is read and drawn once. Until a page is laid
  // out its seeds stand for the formulas they will make.
  let reading = 0, done = 0, total = pages.reduce((sum, [, seeds]) => sum + seeds.length, 0);
  for (const [page, seeds] of pages) {
    if (await progress(done, total) === false) result.stopped = true;
    if (result.stopped) break;
    const { evidence } = await document.page(page + 1), blocks = lists.flatMap((list) => list.blocks.filter((block) => boxOf(block) && pageOf(block) === page).map((block) => ({ list, box: boxOf(block) })))
      .sort((a, b) => (a.box[2] - a.box[0]) * (a.box[3] - a.box[1]) - (b.box[2] - b.box[0]) * (b.box[3] - b.box[1]));
    const image = await document.renderRegion(page + 1, [0, 0, evidence.width, evidence.height], SCALE);
    const regions = formulaRegions(image, evidence, (word) => blocks.find(({ box }) => holds(box, centre(word.box)))?.list ?? null);
    const checks = [];
    for (const [index, entry] of entries.entries()) {
      const planned = planPage(page, seeds.filter(({ list }) => list.index === index), byBlock, lists.filter((list) => list.index === index), regions);
      checks.push(...planned.checks);
      // A formula that cannot be placed on the page is unverified: neither agreement nor a difference.
      entry.unread += planned.lost;
    }
    total += checks.length - seeds.length;
    for (const check of checks) {
      // The host may stop the check here (a person asked for something else).
      if (await progress(done++, total) === false) {
        result.stopped = true;
        break;
      }
      const entry = entries[check.index], started = performance.now();
      const look = async (check) => {
        const crop = regions.picture(check.region), seen = crop && await read(crop);
        // A picture with nothing in it, or a reading that ran on without ending, is unverified too.
        if (!seen || !seen.latex || (seen.capped && !check.region.whole) || /(?:\\qquad\s*){6}/.test(seen.latex)) return null;
        const vision = tidy(seen.latex, check.region.words || check.region.whole, check.text);
        return { box: crop.box, vision, ...compare(check, vision) };
      };
      // A formula that had to take the rest of its line is read alone first: agreement there settles it.
      let seen = check.core && await look(check.core);
      if (seen?.status !== "agree") seen = await look(check);
      reading += performance.now() - started;
      if (!seen) {
        entry.unread++;
        continue;
      }
      entry.checked++;
      const { box, vision, status, similarity } = seen;
      if (status === "agree") entry.agreed++;
      else entry.flags.push({ kind: check.kind, status, part: check.part, block: check.block, page: page + 1, box,
        whiskers: check.whiskers, vision, similarity: Math.round(similarity * 1000) / 1000, ...(check.runs ? { runs: check.runs } : {}), ...(check.pieces ? { pieces: check.pieces } : {}) });
    }
    document.release(page + 1);
  }
  for (const entry of entries) {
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
