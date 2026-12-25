// The maths second opinion shown in the question. Where Peep left a formula in
// pieces (a flag of kind lead, whiskers/second-opinion.js), the second reading
// stands in their place when the question is read for display. The extraction
// is not changed: this works on the parts readQuestion returned, and no view
// needs to know of it but for the mark on the run (second).
//
// A wrong formula that looks right is worse than visible pieces, so a reading
// is laid over only when every piece is found exactly where the flag says and
// the letters, digits and signs of the pieces are the reading's (sameSymbols).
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
    .replace(/\\underbar(?![a-zA-Z])/g, "\\underline").replace(/\\pounds(?![a-zA-Z])/g, "£").replace(/\\slash(?![a-zA-Z])/g, "/").trim();
  for (let before = ""; before !== text;) {
    before = text;
    text = text.replace(/^\\begin\s*\{(aligned|cases|array)\}((?:(?!\\begin\s*\{\1\}|\\\\|&)[^])*)(?:\\\\\s*)?\\end\s*\{\1\}$/, "$2").trim();
    if (/^\{(?:[^{}\\]|\\[^]|\{(?:[^{}\\]|\\[^]|\{(?:[^{}\\]|\\[^]|\{(?:[^{}\\]|\\[^]|\{[^{}]*\})*\})*\})*\})*\}$/.test(text)) text = text.slice(1, -1).trim();
  }
  return text;
}

const NAMED = /^\\(?:alpha|beta|gamma|delta|epsilon|zeta|eta|theta|iota|kappa|lambda|mu|nu|xi|pi|rho|sigma|tau|upsilon|phi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Xi|Pi|Upsilon|Phi|Psi|Omega)$/;
const SIGN = /^(?:[-+=<>]|\\(?:leq|geq|neq|approx|equiv|pm|mp|div|cap|cup|in|rightarrow))$/;
function tally(latex) {
  const letters = new Map(), signs = new Map();
  let open = 0;
  // A matrix's own name is no letter of it.
  for (const token of tokens(latex).join(" ").replace(/\\(?:begin|end) (?:\{ )?m a t r i x(?: \})?/g, "").split(" ")) {
    const kind = /^[\p{L}\p{N}]$/u.test(token) || NAMED.test(token) ? letters : SIGN.test(token) ? signs : null;
    kind?.set(token, (kind.get(token) ?? 0) + 1);
    open += "([".includes(token[0] ?? " ") ? 1 : ")]".includes(token[0] ?? " ") ? -1 : 0;
  }
  return { letters, signs, open };
}
/**
 * Whether a reading holds the same letters and digits as the pieces, and every
 * sign they hold. What pieces lose (an integral, a root, a bracket, a bar, ×)
 * may be extra; a plus, a minus or a relation may not.
 */
export function sameSymbols(pieces, reading) {
  const ours = tally(pieces), theirs = tally(reading);
  const same = (a, b) => a.size === b.size && [...a].every(([token, count]) => b.get(token) === count);
  // A bracket the pieces lack the other half of was left in the text beside them.
  const paired = ({ open }) => open === 0;
  return ours.letters.size > 0 && (paired(ours) || !paired(theirs)) && same(ours.letters, theirs.letters) && same(ours.signs, theirs.signs);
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
const source = (runs) => runs.map(({ latex, text }) => latex != null ? ` ${latex} `
  : text.normalize("NFKC").replace(/∛/g, "3√").replace(/∜/g, "4√").replace(/[{}$%]/g, "\\$&")).join("");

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
  if (!sameSymbols(pieces.map(({ runs }) => source(runs)).join(" "), latex)) return null;
  // The formula stands where its longest piece does, in a sentence when one of them is in a sentence.
  const partial = pieces.filter(({ whole }) => !whole);
  if (figure && partial.length) return null;
  const home = (partial.length ? partial : pieces).reduce((most, piece) => piece.text.length > most.text.length ? piece : most);
  // The sentence's stop is Peep's, wherever its piece stood, and is not part of the formula.
  const stops = pieces.flatMap(({ text }) => STOP.exec(text) ?? []), last = STOP.exec(latex.replace(/(?:\\[,;:! ]|\s)+$/, ""))?.[0];
  if (last) latex = latex.replace(/(?:\\[,;:! ]|\s)*[.,;:](?:\\[,;:! ]|\s)*$/, "");
  const stop = stops.includes(last) ? last : stops.findLast((sign) => !latex.includes(sign)) ?? "";
  return { flag, pieces, bars, figure, home, latex, stop };
}

/**
 * The parts of a question with its second readings laid over.
 * @param parts as readQuestion gives them; not changed
 * @param flags mathsFlags' for the revision shown; the caller leaves out those a person
 *   chose the pieces for, and any whose reading does not typeset
 * @param held ids of blocks to leave as they are
 * @returns { parts, laid }: laid holds the flags whose reading is shown. A
 *   block with a reading has it as a run { latex, second: true } and names the
 *   blocks it stands for in covers.
 */
export function laySecondReadings(parts, flags, held = new Set()) {
  const blocks = new Map(), changes = new Map(), laid = new Set(), taken = new Map();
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
    laid.add(found.flag);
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
