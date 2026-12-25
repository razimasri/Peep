// The maths second opinion shown in the question. Where Peep left a formula in
// pieces (a flag of kind lead, whiskers/second-opinion.js), the second reading
// stands in their place when the question is read for display. The extraction
// is not changed: this works on the parts readQuestion returned, and no view
// needs to know of it but for the mark on the run (second).
//
// A wrong formula that looks right is worse than visible pieces, so a reading
// is laid over only when every piece is found exactly where the flag says, the
// symbols of the pieces are the reading's (sameSymbols) and the fractions, roots
// and matrices Peep has stand in it (keepsParts).
// Whether it typesets, and what a person chose, is the host's to say. No DOM.
import { tokens } from "./whiskers/latex-compare.js";

/** What the second reading of a run found for one question's revision, without the slight differences. */
export function mathsFlags(run, question, revision) {
  if (!run?.diagnostics_json || !Number.isInteger(revision)) return [];
  try {
    const opinion = JSON.parse(run.diagnostics_json).find((entry) => entry?.second_opinion)?.second_opinion;
    // Slight differences are stored for the record but are not something to check.
    return (opinion?.questions?.find((entry) => entry.question === question && entry.revision === revision)?.flags ?? [])
      .filter((flag) => flag.status !== "slight");
  } catch { return []; }
}

/** The second reading in commands the typesetter has: the reader writes a few it lacks, and frames one formula as a row of several. */
export function secondLatex(flag) {
  let text = flag.vision.replace(/\\(sl|lefteqn|ensuremath)(?![a-zA-Z])/g, "").replace(/\\fbox(?![a-zA-Z])/g, "\\boxed")
    .replace(/\\underbar(?![a-zA-Z])/g, "\\underline").replace(/\\pounds(?![a-zA-Z])/g, "£").replace(/\\slash(?![a-zA-Z])/g, "/")
    // Its tightened spaces set letters over each other, and a script within a script comes out tiny.
    .replace(/(?<!\\)\\!/g, "").replace(/([_^])\s*\{\s*\\(?:mathrm|mathbf|boldsymbol)\s*\{\s*(?:\{\s*\}\s*)?\1\s*(\{[^{}]*\}|[^\s{}\\])\s*\}\s*\}/g, "$1 $2")
    .replace(/([_^])\s*\{\s*(?:\{\s*\}\s*)?\1\s*(\{[^{}]*\}|[^\s{}\\])\s*\}/g, "$1 $2").trim();
  for (let before = ""; before !== text;) {
    before = text;
    text = text.replace(/^\\begin\s*\{(aligned|cases|array)\}((?:(?!\\begin\s*\{\1\}|\\\\|&)[^])*)(?:\\\\\s*)?\\end\s*\{\1\}$/, "$2").trim();
    if (/^\{(?:[^{}\\]|\\[^]|\{(?:[^{}\\]|\\[^]|\{(?:[^{}\\]|\\[^]|\{(?:[^{}\\]|\\[^]|\{[^{}]*\})*\})*\})*\})*\}$/.test(text)) text = text.slice(1, -1).trim();
  }
  return text;
}

// Marks a reading spells its own way.
const LAYOUT = new Set(["{", "}", "^", "_", ",", ".", ";", "\\frac", "\\begin", "\\end", "\\\\"]);
// Signs that pieces may lack, for fonts call them by other names: a reading may add them, but not drop them.
const LOST = new Set(["(", ")", "[", "]", "\\lcurl", "\\rcurl", "|", ":", "\\sqrt", "\\int", "\\sum", "\\prod", "\\overline", "\\times", "\\cdot", "\\infty", "\\circ"]);
const OPEN = new Set(["(", "[", "\\lcurl"]), CLOSED = new Set([")", "]", "\\rcurl"]);
const SURD = /\\surd(?![a-zA-Z])/g;
function tally(latex) {
  const symbols = new Map(), lost = new Map(), layout = new Map();
  let open = 0, stacked = false;
  // tokens() takes one bracket for another, and a matrix's name for letters.
  const spelled = latex.replace(/\\end\s*\{cases\}/g, "").replace(/\\(?:\{|lbrace(?![a-zA-Z])|begin\s*\{cases\})/g, "\\lcurl ").replace(/\\(?:\}|rbrace(?![a-zA-Z]))/g, "\\rcurl ").replace(SURD, "\\sqrt");
  for (const token of tokens(spelled).join(" ").replace(/\\(begin|end) (?:\{ )?m a t r i x(?: \})?/g, "\\$1").split(" ")) {
    const kind = LAYOUT.has(token) ? layout : LOST.has(token) ? lost : symbols;
    if (token) kind.set(token, (kind.get(token) ?? 0) + 1);
    open += OPEN.has(token) ? 1 : CLOSED.has(token) ? -1 : 0;
    // Rows that no bracket holds together are several lines, not one formula.
    stacked ||= token === "\\\\" && open <= 0;
  }
  return { symbols, lost, layout, open, stacked };
}
const decimals = (text) => text.match(/\d\.(?=\d)/g)?.length ?? 0;
/**
 * Whether a reading holds the same symbols as the pieces, each as often. Only
 * what pieces lose (an integral, a root, a bracket, a bar, ×) may be extra; a
 * plus, a relation, a prime, a dot or a stroke may not.
 */
export function sameSymbols(pieces, reading) {
  const ours = tally(pieces), theirs = tally(reading);
  const same = (a, b) => a.size === b.size && [...a].every(([token, count]) => b.get(token) === count);
  // A bracket the pieces lack the other half of was left in the text beside them.
  if (theirs.stacked || (ours.open !== 0 && theirs.open === 0)) return false;
  if ([...ours.lost].some(([token, count]) => (theirs.lost.get(token) ?? 0) < count)) return false;
  // A symbol Peep could not read is one of the signs the reading adds.
  const added = [...theirs.lost.values()].reduce((sum, count) => sum + count, 0) - [...ours.lost.values()].reduce((sum, count) => sum + count, 0);
  if ((ours.symbols.get("\ufffd") ?? 0) > added) return false;
  ours.symbols.delete("\ufffd");
  // The decimal points the pieces have, or one of a point they hold apart.
  const points = decimals(reading.replace(/[\s{}]/g, ""));
  if (points < decimals(pieces) || points >= pieces.split(".").length) return false;
  return ours.symbols.size > 0 && same(ours.symbols, theirs.symbols);
}

// Whether a reading makes a formula of the pieces: a fraction, a script or a
// root they lack. What it only sets in a row, apart from each other, is as it
// should be where it is (HO at its bond, the lengths of two sides, a letter
// before its answer).
function builds(pieces, reading) {
  const ours = tally(pieces), theirs = tally(reading);
  return ["\\frac", "^", "_"].some((token) => (theirs.layout.get(token) ?? 0) > (ours.layout.get(token) ?? 0)) ||
    (theirs.lost.get("\\sqrt") ?? 0) > (ours.lost.get("\\sqrt") ?? 0);
}

// The parts of a formula: what stands over a fraction's bar, under one, in a
// root, with the power set against it (√y² may be of y²), and in a matrix.
function partsOf(latex) {
  const list = tokens(latex.replace(SURD, "\\sqrt")), found = [];
  // An argument is a group, a bracket (√(1 + x)), a number or one token.
  const argument = (at) => {
    let end = at, depth = 0;
    do depth += "{(".includes(list[end]) ? 1 : "})".includes(list[end]) ? -1 : 0; while (++end < list.length && depth > 0);
    if (/^\d$/.test(list[at] ?? "")) while (/^[\d.]$/.test(list[end] ?? "")) end++;
    return end;
  };
  const add = (place, at) => {
    let end = argument(at), after = end;
    while (/^[_^]$/.test(list[after] ?? "")) after = argument(after + 1);
    const symbols = tally(list.slice(at, end).join(" ")).symbols;
    if (symbols.size) found.push({ place, symbols, scripts: tally(list.slice(end, after).join(" ")).symbols });
    return end;
  };
  list.forEach((token, at) => {
    if (token === "\\sqrt") add("root", list[at + 1] === "[" ? list.indexOf("]", at) + 1 : at + 1);
    if (token === "\\frac") add("under", add("over", at + 1));
    if (token === "\\begin") found.push({ place: "matrix", symbols: tally(list.slice(at, list.indexOf("\\end", at)).join(" ")).symbols, scripts: new Map() });
  });
  return found;
}
// A root sign Peep left as a character, with more after it than one number,
// letter or bracket: only the bar in the print says how far it reaches, and the
// reader often has it wrong (√7 + 22).
const LOOSE_ROOT = /√\s*(?:(?:\d+(?:\.\d+)?(?!\d)|\p{L}|\\[a-zA-Z]+(?![a-zA-Z]))(?:\s*\^\s*(?:\{(?:[^{}]|\{[^{}]*\})*\}|[^\s{]))?\s*(?=[^\s)\]}=<>,.;:^])|\((?:[^()]|\([^()]*\))*\)\s*[\^+−–-])/u;
/**
 * Whether a reading keeps the fractions, roots and matrices Peep has: each
 * stands in it, longer only by what other pieces hold (√3 + a is not √(3 + a),
 * nor ½π 1/(2π), though they have the same symbols), a matrix as it is.
 */
function keepsParts(pieces, reading) {
  const theirs = partsOf(reading), count = (symbols, token) => symbols.get(token) ?? 0;
  return pieces.every((piece, at) => {
    if (LOOSE_ROOT.test(piece)) return false;
    const others = tally(pieces.filter((_, other) => other !== at).join(" ")).symbols;
    return partsOf(piece).every(({ place, symbols, scripts }) => theirs.some((part) => part.place === place &&
      [...symbols].every(([token, least]) => count(part.symbols, token) >= least) &&
      [...part.symbols].every(([token, most]) => most - count(symbols, token) - count(scripts, token) <= (place === "matrix" ? 0 : count(others, token)))));
  });
}

const characters = (text) => Array.from(text ?? "");
const words = (block) => block.printed ?? "";
const unread = (text) => text.split("\ufffd").length - 1;

// The runs of a block between two places of its text, or null when a formula
// lies across one of them.
function cut(block, from, to) {
  const spans = new Map((block.math_spans ?? []).map(([start, end]) => [start, end])), runs = [];
  let at = 0;
  for (const run of block.runs ?? []) {
    const text = characters(run.text), end = run.latex != null ? spans.get(at) : at + text.length;
    if (end == null) return null;
    const first = Math.max(from, at), last = Math.min(to, end);
    if (first < last) {
      if (run.latex != null) {
        if (first > at || last < end) return null;
        runs.push(run);
      } else {
        const piece = text.slice(first - at, last - at).join(""), skipped = unread(text.slice(0, first - at).join(""));
        runs.push({ ...run, text: piece, ...(run.symbols ? { symbols: run.symbols.slice(skipped, skipped + unread(piece)) } : {}) });
      }
    }
    at = end;
  }
  return at === characters(words(block)).length ? runs : null;
}
// A run's type styles (typography, matched by the run's whole text), for the shorter run left of it.
function restyle(block, from, to) {
  const styles = [];
  let at = 0;
  const spans = new Map((block.math_spans ?? []).map(([start, end]) => [start, end]));
  for (const run of block.runs ?? []) {
    const length = characters(run.text).length, end = run.latex != null ? spans.get(at) : at + length;
    const first = Math.max(from, at) - at, last = Math.min(to, end) - at;
    if (run.latex == null && first < last && (first > 0 || last < length))
      for (const style of (block.typography ?? []).filter(({ text }) => text === run.text)) {
        let place = 0;
        const pieces = (style.runs ?? []).flatMap((piece) => {
          const text = characters(piece.text), kept = text.slice(Math.max(0, first - place), Math.max(0, last - place)).join("");
          place += text.length;
          return kept ? [{ ...piece, text: kept }] : [];
        });
        styles.push({ ...style, text: characters(run.text).slice(first, last).join(""), runs: pieces });
      }
    at = end;
  }
  return styles;
}

const union = (boxes) => [Math.min(...boxes.map((box) => box[0])), Math.min(...boxes.map((box) => box[1])),
  Math.max(...boxes.map((box) => box[2])), Math.max(...boxes.map((box) => box[3]))];
const inside = ([x0, y0, x1, y1], box) => (x0 + x1) / 2 > box[0] && (x0 + x1) / 2 < box[2] && (y0 + y1) / 2 > box[1] && (y0 + y1) / 2 < box[3];
const BAR = 4; // pt: a picture no taller is a fraction bar or the like
const STOP = /[.,;:]$/;
// What the pieces say, as LaTeX: raised and lowered characters are scripts.
const source = (runs) => runs.map(({ latex, text }) => latex != null ? ` ${latex} `
  : text.replace(/[{}$%]/g, "\\$&").replace(/∛/g, "3√").replace(/∜/g, "4√").replace(/…/g, "\\ldots ")
    .replace(/([⁰¹²³⁴-⁹]+)⁄([₀-₉]+)/gu, "\\frac{$1}{$2}").replace(/[⁰¹²³⁴-⁹⁺⁻⁼ⁿⁱ]+(?![^{}]*\})/gu, "^{$&}").replace(/[₀-₉₊₋₌ₐ-ₜᵢ-ᵥ]+(?![^{}]*\})/gu, "_{$&}").normalize("NFKC")).join("");

// Where one reading goes, or null when it cannot: { flag, pieces, bars, figure, home, latex, stop }.
function plan(flag, blocks, held) {
  if (flag.kind !== "lead" || !flag.pieces?.length) return null;
  // Everything else inside the formula. A bar Peep took for a picture goes with
  // the pieces; anything more would be left beside the reading, so it stays off.
  const own = new Set(flag.pieces.map(({ block }) => block)), bars = [];
  for (const [id, { block }] of blocks) {
    const region = own.has(id) ? null : (block.regions ?? []).find(({ page, box }) => page === flag.page - 1 && inside(box, flag.box));
    if (!region) continue;
    if (!block.asset || region.box[3] - region.box[1] > BAR || !/\\(?:c?frac|over|sqrt|root|surd|overline|bar)(?![a-zA-Z])/.test(flag.vision)) return null;
    bars.push(block);
  }
  // The figure a block labels. Labels of one figure are laid over in it, unless
  // a native reading of the figure (a chart, a circuit) uses them.
  const owners = (id) => [...blocks.values()].map(({ block }) => block).filter((block) => !bars.includes(block) && block.components?.some((component) => component.block_id === id));
  const [figure, other] = new Set(flag.pieces.flatMap(({ block }) => owners(block)));
  if (figure && (other || flag.pieces.some(({ block }) => !owners(block).length) || figure.native?.some(({ format }) => format !== "labelled_figure"))) return null;
  const pieces = [];
  for (const { block: id, start, end } of flag.pieces) {
    const found = blocks.get(id), text = found && characters(words(found.block));
    // Not what a person has corrected or noted.
    if (!found || !["text", "equation"].includes(found.block.kind) || found.block.asset || held.has(id) ||
        found.block.changed_by_human || found.block.excluded_by_human || !(start >= 0 && start < end && end <= text.length)) return null;
    const runs = cut(found.block, start, end);
    if (!runs || !cut(found.block, 0, start) || !cut(found.block, end, text.length)) return null;
    pieces.push({ ...found, start, end, runs, text: text.slice(start, end).join("").trim(),
      whole: !text.slice(0, start).join("").trim() && !text.slice(end).join("").trim() });
  }
  // The text the check read is still the text there.
  if (pieces.map(({ text }) => text).join(" | ").slice(0, 240) !== flag.whiskers) return null;
  let latex = secondLatex(flag);
  const written = pieces.map(({ runs }) => source(runs)), whole = written.join(" ");
  if (!sameSymbols(whole, latex) || !keepsParts(written, latex) || ((figure || /\\q?quad(?![a-zA-Z])/.test(latex)) && !builds(whole, latex))) return null;
  // The reader sees bold too often, and a bold letter is a vector or a matrix:
  // where the letters' fonts have names and none is a bold one, none is bold.
  const fonts = pieces.flatMap(({ block }) => (block.source_spans ?? []).filter(({ text }) => /\p{L}/u.test(text ?? "")).map(({ font }) => font ?? ""));
  if (fonts.length && fonts.every((font) => /Arial|Helvetica|Times|Symbol/i.test(font) && !/bold|black|heavy/i.test(font)))
    latex = latex.replace(/\\(?:mathbf|boldsymbol|bm|pmb|bf)(?![a-zA-Z])\s*/g, "");
  // The formula stands where its longest piece does, in a sentence when one of them is in a sentence.
  const partial = pieces.filter(({ whole }) => !whole);
  if (figure && partial.length) return null;
  const home = (partial.length ? partial : pieces).reduce((most, piece) => piece.text.length > most.text.length ? piece : most);
  // The sentence's stop is Peep's, wherever its piece stood, and is not part of the
  // formula. The dot of an empty bracket (\right.) is no stop.
  const spelled = latex.replace(/\\(?:left|right)\s*\./g, "\\|").replace(/(?:\\[,;:! ]|\s)+$/, "");
  const stops = pieces.flatMap(({ text }) => STOP.exec(text) ?? []), last = STOP.exec(spelled)?.[0];
  if (last) latex = latex.replace(/(?:\\[,;:! ]|\s)*[.,;:](?:\\[,;:! ]|\s)*$/, "");
  const stop = stops.includes(last) ? last : stops.findLast((sign) => !spelled.includes(sign)) ?? "";
  return { flag, pieces, bars, figure, home, latex, stop };
}

/**
 * The parts of a question with its second readings laid over.
 * @param parts as readQuestion gives them; not changed
 * @param flags mathsFlags' for the revision shown; the caller leaves out those a person
 *   chose the pieces for, and any whose reading does not typeset
 * @param held ids of blocks to leave as they are
 * @returns { parts, laid }: laid gives each flag whose reading is shown the LaTeX shown. A
 *   block with a reading has it as a run { latex, second: true } and names the
 *   blocks it stands for in covers.
 */
export function laySecondReadings(parts, flags, held = new Set()) {
  const blocks = new Map(), changes = new Map(), laid = new Map(), taken = new Map();
  const index = (list, inChoice) => list.forEach((block) => blocks.set(block.id, { block, list, inChoice }));
  const walk = (parts) => parts.forEach((part) => {
    index(part.blocks, false);
    for (const choice of part.choices) index(choice.blocks, true);
    walk(part.parts);
  });
  walk(parts);
  const plans = flags.map((flag) => plan(flag, blocks, held)).filter(Boolean);
  // Two readings of one stretch: neither is laid over.
  const clash = (a, b) => a !== b && a.pieces.some((one) => b.pieces.some((two) => one.block === two.block && one.start < two.end && two.start < one.end));
  // Nor is one that would leave a choice empty.
  const emptied = ({ pieces, home }) => pieces.some(({ list, inChoice }) => inChoice && list !== home.list &&
    list.every((block) => pieces.some((piece) => piece.whole && piece.block === block)));
  for (const found of plans) {
    if (plans.some((other) => clash(found, other)) || emptied(found)) continue;
    laid.set(found.flag, found.latex);
    for (const bar of found.bars) changes.set(bar, null);
    for (const piece of found.pieces)
      (taken.get(piece.block) ?? taken.set(piece.block, []).get(piece.block)).push({ ...piece, found });
  }
  for (const [block, pieces] of taken) {
    const text = characters(words(block)), next = { ...block, runs: [], printed: "", math_spans: [], typography: [...(block.typography ?? [])] };
    const add = (runs, from, spans) => {
      const shift = characters(next.printed).length - from;
      next.runs.push(...runs);
      next.math_spans.push(...spans.map(([start, end, ...rest]) => [start + shift, end + shift, ...rest]));
    };
    let at = 0;
    for (const { start, end, found } of [...pieces.sort((a, b) => a.start - b.start), { start: text.length, end: text.length }]) {
      // One blank where a stretch went, none at the ends.
      let from = at;
      while (from < start && !text[from].trim() && (!next.printed || /\s$/.test(next.printed))) from++;
      const kept = text.slice(from, start).join("");
      add(cut(block, from, start), from, (block.math_spans ?? []).filter(([a, b]) => a >= from && b <= start));
      next.typography.push(...restyle(block, from, start));
      next.printed += kept;
      at = end;
      if (found?.home.block !== block || found.home.start !== start) continue;
      // A displayed formula has its stop inside it, or the stop would stand on a line of its own.
      const display = found.home.whole && !found.figure, latex = display && found.stop ? `${found.latex} ${found.stop}` : found.latex;
      const printed = found.pieces.map(({ text }) => text).join(" "), length = characters(next.printed).length;
      next.math_spans.push([length, length + characters(printed).length, latex, "second_reading"]);
      next.runs.push({ latex, second: true });
      next.printed += printed;
      if (found.stop && !display) next.runs.push({ text: found.stop }), next.printed += found.stop;
      next.covers = [...(next.covers ?? []), ...found.pieces.map(({ block }) => block.id)];
      if (found.home.whole) {
        // A formula of its own takes the place of all its pieces.
        const regions = found.pieces.flatMap(({ block }) => block.regions ?? []), [first] = block.regions ?? [];
        const box = first && union(regions.filter(({ page }) => page === first.page).map(({ box }) => box));
        if (first) next.regions = [{ ...first, box }];
        next.source_spans = found.pieces.flatMap(({ block }) => block.source_spans ?? []);
        if (display) next.kind = "equation";
        else {
          // One label of the figure, over the room its pieces had.
          const figure = changes.get(found.figure) ?? found.figure, gone = new Set(found.pieces.map(({ block }) => block.id).filter((id) => id !== block.id));
          next.spatial_runs = next.runs;
          changes.set(found.figure, { ...figure, components: figure.components.filter(({ block_id }) => !gone.has(block_id))
            .map((component) => component.block_id === block.id ? { ...component, region: { ...component.region, box } } : component) });
        }
      }
    }
    changes.set(block, next.printed.trim() ? next : null);
  }
  const redo = (list) => list.some((block) => changes.has(block)) ? list.flatMap((block) => changes.has(block) ? changes.get(block) ?? [] : [block]) : list;
  const lay = (parts) => parts.map((part) => ({ ...part, blocks: redo(part.blocks),
    choices: part.choices.map((choice) => ({ ...choice, blocks: redo(choice.blocks) })), parts: lay(part.parts) }));
  return { parts: laid.size ? lay(parts) : parts, laid };
}
