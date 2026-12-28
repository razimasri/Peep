// Inline notation in written question text: nuclides, standard form, units with
// powers and scripted variables. Each block keeps its plain text; a formula span
// says how those characters are typeset.
import { union, within } from "./geometry.js";
import { overlapsBar } from "./fractions.js";
import { nuclides, nuclearEquation } from "./nuclides.js";
import { superscripts, subscripts, scriptText, scriptClusters, standardState, mathFunctions, functionLatex, largest } from "./scripts.js";
import { rootLatex, rootOpening } from "./roots.js";
import { bracketLatex } from "./brackets.js";
import { chemicalSpans, chemicalFormula, indexedElement, isElement, mhchem } from "./chemistry.js";
import { textRuns, isItalic, isBold } from "./text-styles.js";
import { quantitySpans, unitOnly, variablesBeforeUnits } from "./quantities.js";
import { matchingBlocks } from "./sequence-matcher.js";

// One spelling for scripts and for the dashes printed as minus signs.
const plain = (char) => {
  if (/[–−]/.test(char)) return "-";
  const index = Math.max(superscripts.indexOf(char), subscripts.indexOf(char));
  return index < 0 ? char : "0123456789+-"[index];
};
const italic = isItalic;
function letters(text, span) {
  if (isBold(span))
    return "\\mathbf{" + text + "}";
  if (!italic(span)) return "\\mathrm{" + text + "}";
  return text.length === 1 ? text : "\\mathit{" + text + "}";
}
// The stored text's characters with their source glyphs, or null when the text
// cannot be matched to its source exactly once. Characters of the given formula
// spans, and the glyphs inside their boxes, are left out of the match (a
// joined nuclide is set from glyphs of other lines).
function placeGlyphs(value, glyphs, spans = []) {
  const source = glyphs
      .filter((glyph) => glyph.c.trim() && !spans.some((span) => within(span.box, glyph.bbox)))
      .flatMap((glyph) => Array.from(glyph.c, (c) => [plain(c), glyph])),
    chars = Array.from(value, (c) => ({ c, glyph: null })),
    printed = chars.filter(({ c }, index) => c.trim() && !spans.some((span) => span.start <= index && index < span.end));
  const needle = printed.map(({ c }) => plain(c)),
    starts = [];
  for (let at = 0; at + needle.length <= source.length; at++)
    if (needle.every((c, index) => c === source[at + index][0]))
      starts.push(at);
  if (!needle.length || starts.length !== 1) return null;
  printed.forEach((char, index) => (char.glyph = source[starts[0] + index][1]));
  return chars;
}
// The same, for text that does not match its source in one piece (scripts
// set as lines of their own stand elsewhere in the glyph order; "⁻¹" is
// stored where "-1" was printed): characters in stretches of two or more
// that align with the source in order are placed, the rest have no glyph.
function alignGlyphs(value, glyphs, spans = []) {
  const source = glyphs
      .filter((glyph) => glyph.c.trim() && !spans.some((span) => within(span.box, glyph.bbox)))
      .flatMap((glyph) => Array.from(glyph.c, (c) => [plain(c), glyph])),
    chars = Array.from(value, (c) => ({ c, glyph: null })),
    printed = chars.filter(({ c }, index) => c.trim() && !spans.some((span) => span.start <= index && index < span.end));
  if (!printed.length || !source.length) return null;
  for (const { a, b, size } of matchingBlocks(printed.map(({ c }) => plain(c)), source.map(([c]) => c)))
    if (size >= 2) for (let k = 0; k < size; k++) printed[a + k].glyph = source[b + k][1];
  return chars;
}
const formulaSpan = (start, end, latex, glyphs) => ({
  start,
  end,
  latex,
  box: union(glyphs.map((glyph) => glyph.bbox)),
  font_family: glyphs.at(-1).font,
  font_size: Math.max(...glyphs.map((glyph) => glyph.size)),
  bounds_evidence: "glyph_boxes",
});
// A nuclide's stacked numbers arrive as separate lines, which also cuts the
// sentence around them. Join the pieces and typeset the nuclide in place.
// (Numbers with a fraction's bar between them are no nuclide's: the ½e of
// t = ½e^{½t} is no electron.)
export function joinNuclides(page, raw, parts, bars = []) {
  const barred = (group) => {
    const size = Math.max(...[...group].map((glyph) => glyph.size)), scripts = [...group].filter((glyph) => glyph.size < 0.85 * size);
    return bars.some((bar) => scripts.some((above) => above.origin[1] <= bar[1] + 0.1 * size && overlapsBar(bar, above.bbox) && bar[1] - above.origin[1] < 0.5 * size &&
      scripts.some((below) => overlapsBar(bar, below.bbox) && below.origin[1] > bar[3] + 0.2 * size && below.origin[1] - bar[3] < size)));
  };
  for (const part of parts) {
    const blocks = part.blocks.get(page) ?? [],
      text = part.text_overrides,
      placed = new Map(),
      changed = new Set();
    for (const block of blocks) {
      if (block.kind !== "text" || block.owner || part.formulas.has(block))
        continue;
      const chars = placeGlyphs(
        text.get(block) ?? "",
        block.lines.flatMap((id) => raw[id] ?? []),
      );
      if (chars) placed.set(block, chars);
    }
    const glyphs = new Set(
      [...placed.values()].flat().flatMap(({ glyph }) => glyph ?? []),
    );
    for (const { group, text: name, latex } of [...nuclides([...glyphs])]) {
      if (latex.startsWith("\\ce{^") && barred(group)) continue;
      const pieces = [];
      for (const [block, chars] of placed) {
        const owned = chars.flatMap(({ glyph }, index) =>
          group.has(glyph) ? [index] : [],
        );
        if (!owned.length) continue;
        const first = owned[0],
          last = owned.at(-1);
        pieces.push({
          block,
          before: chars.slice(0, first),
          after: chars.slice(last + 1),
          mixed: chars
            .slice(first, last + 1)
            .some(
              ({ c, glyph, formula }) =>
                c.trim() && (formula || !group.has(glyph)),
            ),
        });
      }
      const printed = (chars) => chars.some(({ c }) => c.trim()),
        before = pieces.filter((piece) => printed(piece.before)),
        after = pieces.filter((piece) => printed(piece.after));
      if (
        !pieces.length ||
        pieces.some((piece) => piece.mixed) ||
        before.length > 1 ||
        after.length > 1
      )
        continue;
      const formula = { latex, glyphs: [...group] },
        owner = (before[0] ?? after[0] ?? pieces[0]).block,
        joined = pieces.map((piece) => piece.block);
      // A word space around the nuclide unless the text is set tight against
      // it on its row ("nuclide ¹³¹₅₄Xe is", "(²³⁵₉₂U)").
      const box = union([...group].map((glyph) => glyph.bbox)),
        spaced = (glyph, gap) => !glyph || gap > 0.15 * glyph.size ||
          Math.min(glyph.bbox[3], box[3]) - Math.max(glyph.bbox[1], box[1]) <= 0,
        last = before[0]?.before.at(-1), next = after[0]?.after[0],
        open = last?.c.trim() && spaced(last.glyph, box[0] - last.glyph?.bbox[2]),
        close = next?.c.trim() && spaced(next.glyph, next.glyph?.bbox[0] - box[2]);
      placed.set(owner, [
        ...(before[0]?.before ?? []),
        ...(open ? [{ c: " ", glyph: null }] : []),
        ...Array.from(name, (c) => ({ c, glyph: null, formula })),
        ...(close ? [{ c: " ", glyph: null }] : []),
        ...(after[0]?.after ?? []),
      ]);
      owner.box = union(joined.map((block) => block.box));
      owner.lines = [
        ...new Set([
          ...owner.lines,
          ...joined
            .filter((block) => block !== after[0]?.block)
            .flatMap((block) => block.lines),
          ...(after[0]?.block.lines ?? []),
        ]),
      ];
      changed.add(owner);
      for (const block of joined) {
        if (block === owner) continue;
        blocks.splice(blocks.indexOf(block), 1);
        text.delete(block);
        placed.delete(block);
        changed.delete(block);
      }
    }
    for (const block of changed) {
      const chars = placed.get(block),
        spans = new Map();
      chars.forEach(({ formula }, index) => {
        if (!formula) return;
        if (!spans.has(formula)) spans.set(formula, [index, index]);
        spans.get(formula)[1] = index + 1;
      });
      text.set(block, chars.map(({ c }) => c).join(""));
      part.formulas.set(
        block,
        [...spans].map(([{ latex, glyphs: own }, [start, end]]) =>
          formulaSpan(start, end, latex, own),
        ),
      );
    }
  }
}
// A row of nuclides joined by "+" and one arrow (a nuclear equation) is one
// mhchem equation in printed order (nuclides.js nuclearEquation):
// \ce{^{238}_{92}U -> ^{$x$}_{90}Th + ^{4}_{2}\alpha}. Only when every
// glyph of the row's pieces is a term's or an operator's.
export function joinNuclideEquations(page, raw, parts) {
  for (const part of parts) {
    const blocks = part.blocks.get(page) ?? [],
      text = part.text_overrides,
      free = (block) => block.kind === "text" && !block.owner && !block.choice && text.has(block);
    for (const seed of [...blocks]) {
      if (!blocks.includes(seed) || !free(seed) || !part.formulas.get(seed)?.some((span) => span.latex.startsWith("\\ce{^{")))
        continue;
      const overlap = (a, b) =>
        Math.min(a.box[3], b.box[3]) - Math.max(a.box[1], b.box[1]) >
        0.5 * Math.min(a.box[3] - a.box[1], b.box[3] - b.box[1]);
      const row = blocks.filter((block) => free(block) && overlap(seed, block));
      const glyphs = row.flatMap((block) => block.lines.flatMap((id) => raw[id] ?? [])).filter((glyph) => glyph.c.trim());
      const equation = nuclearEquation(glyphs);
      if (!equation) continue;
      const { text: value, latex } = equation;
      const [first, ...rest] = row.sort((a, b) => a.box[0] - b.box[0]);
      first.kind = "equation";
      first.lines = row.flatMap((block) => block.lines);
      first.box = union(row.map((block) => block.box));
      text.set(first, value);
      part.formulas.set(first, [formulaSpan(0, Array.from(value).length, latex, glyphs)]);
      for (const block of rest) {
        blocks.splice(blocks.indexOf(block), 1);
        text.delete(block);
        part.formulas.delete(block);
      }
    }
  }
}
const powers = "[" + superscripts + "]+",
  quantity = new RegExp(
    "(?<![\\d.])(?:(\\d+(?:\\.\\d+)?)\\s*×\\s*)?10(" + powers + ")",
    "gu",
  ),
  number = "(\\d+(?:\\.\\d+)?)",
  // Money or a percentage: values a remix alters (units: quantities.js).
  // An amount's thousands groups, set apart by a space, are inside it
  // ($56 000 is \$56\,000).
  money = new RegExp("(?<![\\p{L}\\d.,])\\$\\s?(\\d{1,3}(?:[ \\u2009\\u202f]\\d{3})+(?!\\d|\\.\\d)|\\d+(?:\\.\\d+)?)(?![\\d])", "gu"),
  percent = new RegExp("(?<![\\p{L}\\d.,])" + number + "\\s?%", "gu");
const power = (value) => "^{" + Array.from(value, plain).join("") + "}";
// A word equation's symbolic side: numbers, operators and one-letter symbols
// (optionally Δ-prefixed) around a final "=", or a symbol before the first "=".
// A match that starts inside a longer expression is not a word equation.
const term = "(?:\\d+(?:\\.\\d+)?|[Δδ]?[A-Za-z\u0391-\u03c9](?![\\p{L}\\d]))",
  expression = term + "(?:\\s*[×÷+\\-−–/]\\s*" + term + ")*",
  rightSide = new RegExp("(?:(?<![\\p{L}\\d])" + expression + "\\s*)?=\\s*" + expression + "\\s*$", "u"),
  leftSide = new RegExp("^\\s*" + expression + "(?=\\s*=)", "u");
const equationLatex = (text) =>
  text
    .trim()
    .replace(/\s+/g, " ")
    .replace(/×/g, "\\times ")
    .replace(/÷/g, "\\div ")
    .replace(/[−–]/g, "-")
    .replace(/Δ/g, "\\Delta ")
    .replace(/δ/g, "\\delta ")
    .replace(/\s+(?=\s)|\s+$/g, "");
// Quantities already printed in order in their text: powers of ten, numbers
// with units (with or without powers), money and percentages.
export function inlineQuantities(value, glyphs, spans = [], context = "") {
  // Chemistry first, so a formula is never read as a quantity or a variable;
  // but a unit is not a formula: "1.105 GeV", "in GeV c⁻²", not \ce{GeV}.
  // (An italic letter tight before a unit under a negative power is a
  // variable: "vms⁻¹" is v and m s⁻¹.)
  const tight = /\p{L}{2}⁻/u.test(value) ? placeGlyphs(value, glyphs) ?? (spans.length ? placeGlyphs(value, glyphs, spans) : null) : null,
    variables = tight ? variablesBeforeUnits(value, (k) => (tight[k].glyph ? isItalic(tight[k].glyph) : null)) : new Set(),
    // The variable and its unit are one formula: v\,\pu{m s-1}.
    // (One letter to the power −1 is a function's inverse, no unit, before a
    // bracket or where the question's text applies that letter to a bracket:
    // "g⁻¹ (15)", "which graph represents h⁻¹" after "y = h(x)".)
    inverse = ([start, end, latex]) => {
      const letter = /^\\pu\{([A-Za-z])-1\}$/.exec(latex)?.[1];
      return Boolean(letter) && (/^\s*\(/.test(Array.from(value).slice(end).join("")) ||
        new RegExp("(?<![\\p{L}\\p{N}])" + letter + "(?:⁻¹)?\\(", "u").test(value + "\n" + context));
    },
    measured = quantitySpans(value, variables).filter((span) => !inverse(span)).map(([start, end, latex]) => {
      let from = start;
      while (variables.has(from - 1)) from--;
      return from < start ? [from, end, Array.from(value).slice(from, start).join("") + "\\," + latex, start - from] : [start, end, latex, 0];
    }),
    chemistry = chemicalSpans(value, context).filter(([a, b]) => !unitOnly(Array.from(value).slice(a, b).join("")) &&
      !measured.some(([c, d, latex]) => /^\\pu\{[-+]?\d/.test(latex) && c < a && b <= d));
  const matches = [
    ...[...value.matchAll(quantity)].map((match) => [
      match,
      (match[1] ? match[1] + " \\times " : "") + "10" + power(match[2]),
    ]),
    // A number with its unit is one \pu quantity (quantities.js).
    ...measured.map(([start, end, latex, lead]) => {
      const index = Array.from(value).slice(0, start).join("").length;
      return [{ index, 0: Array.from(value).slice(start, end).join("") }, latex, true, lead];
    }),
    ...[...value.matchAll(money)].map((match) => [match, "\\$" + match[1].replace(/[ \u2009\u202f]/g, "\\,")]),
    ...[...value.matchAll(percent)].map((match) => [match, match[1] + "\\%"]),
    ...[value.match(rightSide), value.match(leftSide)]
      .filter((match) => {
        if (!match) return false;
        const before = value.slice(0, match.index);
        return (
          /[\p{L}]{2}/u.test(before + value.slice(match.index + match[0].length)) &&
          !/\S$/.test(before) &&
          !/[×÷+\-−–/=]\s*$/.test(before)
        );
      })
      .map((match) => [match, equationLatex(match[0])]),
  ];
  // A power of ten inside a quantity belongs to the quantity.
  const spanOf = ([match]) => [match.index, match.index + match[0].length],
    units = matches.filter((entry) => entry[2]).map(spanOf);
  for (let index = matches.length - 1; index >= 0; index--) {
    const [a, b] = spanOf(matches[index]);
    if (!matches[index][2] && units.some(([c, d]) => a < d && c < b)) matches.splice(index, 1);
  }
  const chars = matches.length || chemistry.length
    ? placeGlyphs(value, glyphs) ?? (spans.length ? placeGlyphs(value, glyphs, spans) : null) : null;
  if (!chars) return [];
  const formulas = chemistry.flatMap(([start, end, latex]) => {
    const piece = chars.slice(start, end), own = piece.flatMap(({ glyph }) => glyph ?? []);
    // Formulas are printed upright; italic letters are variables. Chemistry
    // papers print the l of Cl and Al as an italic script l, telling it from
    // I and 1: after an upright capital it completes the element symbol. A
    // ligand abbreviation in brackets may be set italic too ([Ni(en)₃]²⁺):
    // the formula pattern admits a lowercase group only as a ligand.
    const ligand = new Set(), printed = piece.map(({ c }) => c).join("");
    for (const match of printed.matchAll(/\(([a-z]+)\)/g))
      piece.slice(match.index + 1, match.index + 1 + match[1].length).forEach(({ glyph }) => glyph && ligand.add(glyph));
    const variable = (glyph, index) => isItalic(glyph) && !ligand.has(glyph) &&
      !(glyph.c === "l" && own[index - 1] && !isItalic(own[index - 1]) && isElement(own[index - 1].c + "l"));
    return own.length && !own.some(variable) ? [formulaSpan(start, end, latex, own)] : [];
  });
  return formulas.concat(matches.flatMap(([match, latex, isUnit, lead = 0]) => {
    const start = Array.from(value.slice(0, match.index)).length,
      end = start + Array.from(match[0]).length,
      // (Without the variable set before the unit, which is italic.)
      own = chars.slice(start + lead, end).flatMap(({ glyph }) => glyph ?? []);
    // Units are printed upright; an italic m or s is a variable. A lone bold
    // letter in text that is not bold names a matrix (A²), not a unit; a
    // bold unit after its number stays one (1944 km/h²), but a bold letter
    // after a number that is not bold is the matrix it multiplies (5A). A
    // match without glyphs lies in an existing formula.
    const bold = (glyph) => isBold(glyph),
      around = [chars.slice(0, start).findLast(({ glyph }) => glyph)?.glyph, chars.slice(end).find(({ glyph }) => glyph)?.glyph]
        .filter(Boolean),
      letter = own.filter((glyph) => /[A-Za-z]/.test(glyph.c));
    if (!own.length || (isUnit && (own.some(isItalic) ||
        (letter.length === 1 && bold(letter[0]) &&
          (own.some((glyph) => /\d/.test(glyph.c) && glyph.size >= letter[0].size * 0.85)
            ? !own.some((glyph) => /\d/.test(glyph.c) && bold(glyph))
            : around.length && !around.some(bold))))))
      return [];
    return [formulaSpan(start, end, latex, own)];
  }));
}
// A smaller letter set directly against its base, off the baseline. Lowered
// letters name a variable; raised ones are exponents only when italic, so
// ordinals and marks stay text. Returns non-space character offsets in the line.
function lineScripts(line, glyphs) {
  const spans = line.spans.map((span) => span.decoded_text ?? span.text),
    found = [];
  let before = "";
  for (let index = 0; index < spans.length; before += spans[index++]) {
    // A space set under the script (F D for F_D) is padding: the base is the
    // span before it.
    // So is a blank set at script size before the script (ΔH, a small
    // space, a lowered "latt").
    const blank = index > 1 && !spans[index - 1].trim() && spans[index - 2].trim() ? line.spans[index - 1] : null,
      padded = Boolean(blank) && (/^[A-Z]$/.test(spans[index].trimEnd())
        ? line.spans[index].bbox[0] < blank.bbox[2] - 0.1 * blank.size
        : blank.size < 0.85 * line.spans[index - 2].size && line.spans[index].bbox[0] < blank.bbox[2] + 0.05 * blank.size),
      base = line.spans[index - (padded ? 2 : 1)],
      span = line.spans[index],
      script = spans[index].trimEnd();
    if (padded) before = before.trimEnd();
    // The space may close the base's own span ("l " and a lowered "max" set
    // inside it): the base then ends at its last inked glyph.
    let edge = base?.bbox[2];
    if (!padded && base && /\S[ \u2009\u200a\u202f]$/.test(spans[index - 1]) && span.bbox[0] < base.bbox[2] - 0.1 * base.size) {
      const inked = glyphs.filter((glyph) => glyph.c.trim() && Math.abs(glyph.origin[1] - base.origin[1]) < base.size * 0.05 &&
        glyph.origin[0] >= base.bbox[0] - 0.1 && glyph.origin[0] < span.origin[0]);
      if (inked.length) {
        edge = Math.max(...inked.map((glyph) => glyph.bbox[2]));
        before = before.trimEnd();
      }
    }
    // A function of one letter raised on an upright e is its exponent: the
    // upright name, then its italic letter at the same size and level
    // (e^{cos x}).
    const argument = line.spans[index + 1], letter = (spans[index + 1] ?? "").trim();
    if (base && span.bbox && argument?.bbox && mathFunctions.includes(script) && !italic(span) && !italic(base) && /(?<!\p{L})e$/u.test(before) &&
        /^[A-Za-z\u03b1-\u03c9]$/u.test(letter) && italic(argument) && !/^\s/.test(spans[index]) &&
        span.size >= base.size * 0.5 && span.size < base.size * 0.85 && Math.abs(argument.size - span.size) < 0.1 * base.size &&
        Math.abs(argument.origin[1] - span.origin[1]) < 0.1 * base.size && base.origin[1] - span.origin[1] >= 0.12 * base.size &&
        base.origin[1] - span.origin[1] <= 0.6 * base.size && Math.abs(span.bbox[0] - edge) <= 0.15 * base.size) {
      const end = before.replace(/\s/gu, "").length;
      found.push({
        start: end - 1, end: end + script.length + letter.length,
        latex: "\\mathrm{e}^{" + functionLatex(script) + letter + "}",
        box: union([base.bbox, span.bbox, argument.bbox].filter(Boolean)),
        font_family: base.font, font_size: base.size, bounds_evidence: "glyph_boxes",
      });
      continue;
    }
    // A raised number on a bold capital is a matrix power (A², B⁴).
    const power = base && /^\d{1,2}$/.test(script) && isBold(base) && /(?<!\p{L})[A-Z]$/u.test(before);
    // A raised Greek letter is an exponent whatever its font (the α of 2e^α).
    const greek = /^[\u03b1-\u03c9]$/u.test(script);
    // A lowered ∞ is a subscript as a letter is (the final titre V_∞).
    const endless = script === "∞";
    if (!base || !(power || greek || endless || /^[A-Za-z]{1,8}$/.test(script))) continue;
    const size = base.size,
      drop = (span.origin[1] - base.origin[1]) / size,
      gap = (span.bbox[0] - edge) / size;
    if (
      !(span.size >= size * 0.5 && span.size < size * 0.85) ||
      gap > 0.15 ||
      // A lowered capital may stand inside its base's wide font box (θ_R).
      gap < (drop > 0 && /^[A-Z]$/.test(script) ? -0.3 : -0.15) ||
      Math.abs(drop) < 0.12 ||
      Math.abs(drop) > 0.6
    )
      continue;
    // The symbol: a letter that ends no word, with its Δ (Δθ_S); or the last
    // of two or three italic letters, a product of symbols, before a lowered
    // capital (BT_P).
    const symbol = before.match(/(?<!\p{L})Δ?[A-Za-z\u0391-\u03c9]$/u)?.[0] ??
        (drop > 0 && /^[A-Z]$/.test(script) && italic(base) && /(?<!\p{L})[A-Za-z]{2,3}$/.test(spans[index - 1]) ? before.at(-1)
          // (Or the last of two italic letters under one raised italic
          // letter, its exponent: the v of kvⁿ.)
          : drop < 0 && /^[a-z]$/.test(script) && italic(span) && italic(base) && /(?<!\p{L})[A-Za-z]{2}$/.test(spans[index - 1]) ? before.at(-1) : undefined),
      number =
        drop < 0 && !power ? spans[index - 1].match(/(?<![\d.])\d+$/)?.[0] : null;
    // A logarithm's base: one italic letter lowered on an upright "log"
    // (log_p X, log_Y X).
    const log = drop > 0 && !symbol && /^[A-Za-z]$/.test(script) && italic(span) && !italic(base) && /(?<!\p{L})log$/u.test(before) ? "log" : null;
    if (!symbol && !number && !log) continue;
    if (power ? drop > 0 : endless ? drop < 0 : drop < 0 && !greek && (!italic(span) || script.length > 1)) continue;
    const printed = symbol ?? number ?? log,
      end = before.replace(/\s/gu, "").length;
    const baseGlyphs = glyphs.filter(
      (glyph) =>
        glyph.c.trim() &&
        Math.abs(glyph.origin[1] - base.origin[1]) < size * 0.05 &&
        glyph.origin[0] < span.origin[0],
    );
    found.push({
      start: end - printed.length,
      end: end + script.length,
      latex:
        (log ? "\\log " : symbol ? (symbol.length > 1 ? "\\Delta " : "") + (/^[\u0391-\u03c9]$/u.test(symbol.at(-1)) ? symbol.at(-1) : letters(symbol.at(-1), base)) : number) +
        (drop > 0 ? "_" : "^") +
        "{" +
        (power ? script : endless ? "\\infty" : letters(script, span)) +
        "}",
      box: union([
        ...(baseGlyphs.length
          ? baseGlyphs.slice(-printed.length).map((glyph) => glyph.bbox)
          : [base.bbox]),
        span.bbox,
      ]),
      font_family: base.font,
      font_size: size,
      bounds_evidence: "glyph_boxes",
    });
  }
  return found;
}
// The standard-state sign on a symbol in prose, "its E⦵ value", "ΔS⦵ =",
// "S⦵ Si(s)" (scripts.js standardState): the raised sign sits against the
// symbol or inside the space after it, which is padding. Offsets as lineScripts.
function standardStates(line, glyphs) {
  const texts = line.spans.map((span) => span.decoded_text ?? span.text),
    found = [];
  let before = "";
  for (let index = 0; index < texts.length; before += texts[index++]) {
    const span = line.spans[index], previous = line.spans[index - 1];
    // The sign set over its label, the label first in the source: "E", "cell", "o".
    // (The sign is always its symbol's superscript: owner's ruling, 2026-12-28.)
    const name = previous ? texts[index - 1].trim() : "", ahead = previous ? before.slice(0, before.length - texts[index - 1].length) : "";
    if (previous && texts[index].trim() && /^[A-Za-z0-9]{1,4}$/.test(name) && standardState(span, ahead) && span.bbox[0] <= previous.bbox[2] + 0.5) {
      let b = index - 2;
      while (b >= 0 && !texts[b].trim()) b--;
      const base = line.spans[b], size = base?.size, symbol = ahead.trimEnd().match(/([Δ∆]?)([EHGSU])$/u);
      if (base && symbol && previous.size < size * 0.85 && span.size < size * 0.85 && previous.origin[1] - base.origin[1] >= 0.12 * size &&
          base.origin[1] - span.origin[1] >= 0.12 * size && previous.bbox[0] - base.bbox[2] <= size * 0.35) {
        const end = ahead.replace(/\s/gu, "").length;
        found.push({
          start: end - symbol[0].length,
          end: end + name.length + texts[index].replace(/\s/gu, "").length,
          latex: (symbol[1] ? "\\Delta " : "") + symbol[2] + "^{\\ominus}_{\\text{" + name + "}}",
          box: union([base.bbox, previous.bbox, span.bbox]),
          font_family: base.font,
          font_size: size,
          bounds_evidence: "glyph_boxes",
        });
        continue;
      }
    }
    if (!previous || !texts[index].trim() || !standardState(span, before)) continue;
    let k = index - 1;
    while (k >= 0 && !texts[k].trim()) k--;
    const base = line.spans[k];
    if (!base) continue;
    // A span opening with a space at the script's size takes the space's
    // origin, on the baseline (" o" after S): the sign's own glyph tells
    // its rise, and that space is the padding.
    const lead = /^\s/.test(texts[index]), sign = texts[index].trim()[0],
      ink = lead ? glyphs.find((glyph) => glyph.c === sign && glyph.bbox[0] >= span.bbox[0] - 0.5 && glyph.bbox[2] <= span.bbox[2] + 0.5 &&
        glyph.origin[1] <= span.origin[1] + 0.5 && span.origin[1] - glyph.origin[1] < base.size) : null;
    const size = base.size,
      raise = (base.origin[1] - (ink ?? span).origin[1]) / size,
      padded = previous !== base || /\s$/.test(texts[k]);
    if (!(span.size >= size * 0.5 && span.size < size * 0.85) || raise < 0.12 || raise > 0.75 ||
        (ink ? ink.bbox[0] - base.bbox[2] > size * 0.3
          // (Inside the padding space, or right at its end within a third
          // of an em of the symbol: "ΔH", a space, "⦵" and its label f.)
          : padded ? span.bbox[0] > previous.bbox[2] - size * 0.02 && !(span.bbox[0] <= previous.bbox[2] + size * 0.08 && span.bbox[0] - base.bbox[2] <= size * 0.35)
            // (A sign drawn as a shape keeps no padding space: up to a third of an em.)
            : span.bbox[0] - base.bbox[2] > size * (span.drawn ? 0.35 : 0.15)))
      continue;
    const symbol = before.trimEnd().match(/([Δ∆]?)([EHGSU])$/u),
      end = before.replace(/\s/gu, "").length,
      printed = symbol[0].length;
    const baseGlyphs = glyphs.filter((glyph) => glyph.c.trim() && Math.abs(glyph.origin[1] - base.origin[1]) < size * 0.05 &&
      glyph.origin[0] < span.origin[0]);
    // A lowered label after the sign or under it is its subscript, upright
    // as scriptClusters sets it: E⦵cell, ΔH⦵f.
    const label = line.spans[index + 1], drop = label && (label.origin[1] - base.origin[1]) / size,
      under = (texts[index + 1] ?? "").trim(),
      named = label && /^[A-Za-z0-9]{1,4}$/.test(under) && label.size >= size * 0.5 && label.size < size * 0.85 &&
        drop >= 0.12 && drop <= 0.6 && label.bbox[0] >= Math.min(span.bbox[0], base.bbox[2]) - size * 0.1 && label.bbox[0] <= span.bbox[2] + size * 0.15;
    found.push({
      start: end - printed,
      end: end + texts[index].replace(/\s/gu, "").length + (named ? under.length : 0),
      latex: (symbol[1] ? "\\Delta " : "") + symbol[2] + "^{\\ominus}" + (named ? "_{\\text{" + under + "}}" : ""),
      box: union([...(baseGlyphs.length ? baseGlyphs.slice(-printed).map((glyph) => glyph.bbox) : [base.bbox]), span.bbox,
        ...(named ? [label.bbox] : [])]),
      font_family: base.font,
      font_size: size,
      bounds_evidence: "glyph_boxes",
    });
  }
  return found;
}
// Joined to another symbol by an operator, across numbers, degrees, spaces
// and function names (1 − cos 2θ); the letters reached continue the
// expression when they hold a symbol (iy, kx), not when they are a word.
// Any maths sign is an operator, and so are a ratio's colon (w : x) and an
// unread glyph (� or a misread "!" for ±).
// Within one side of a relation, a sign joining it to a number ("(3a + 2)
// cm", "sin(x − 30°)") or a function name applied to it or beside it ("sin
// x", "R sin(x − α)") also makes it a term of an expression. A relation,
// comma, semicolon or full stop ends the side ("t = 0", "x ≥ 0" stay
// variables), and so does a slash, which sets a unit ("t / s", "x / 10⁻²
// m", whose raised −2 is not a sign and a number).
// all is the text and symbol marks its symbols; from is the first character
// beside the letter and step the direction.
const operator = /[\p{Sm}\-–()[\]\/|!:\ufffd]/u,
  sign = /[+\-–−×÷·*±∓\ufffd]/u,
  side = /[=<>≤≥⩽⩾≠≈≡∝,;\/]/u,
  between = (char) => operator.test(char) || /[\s\d.,°]/.test(char) || superscripts.includes(char) || subscripts.includes(char),
  functions = /^(?:sin|cos|tan|sec|cosec|csc|cot|sinh|cosh|tanh|sech|cosech|coth|arcsin|arccos|arctan|arsinh|arcosh|artanh|ln|log|lg|exp|arg)$/;
function joinedTerm(all, symbol, from, step, labelled = false) {
  let i = from, crossed = false, signed = false, ended = false;
  for (;;) {
    for (; i >= 0 && i < all.length && between(all[i]); i += step) {
      const char = all[i];
      crossed ||= operator.test(char);
      if (side.test(char) || (char === "." && !/\d/.test(all[i + step] ?? ""))) ended = true;
      else if (!ended && sign.test(char)) signed = true;
      else if (!ended && signed && /\d/.test(char)) return true;
    }
    if (i < 0 || i >= all.length) return false;
    let a = i, b = i;
    while (a > 0 && /\p{L}/u.test(all[a - 1])) a--;
    while (b + 1 < all.length && /\p{L}/u.test(all[b + 1])) b++;
    // (A letter joined to a word by a hyphen names something with it, the y of "θ (y-axis)", and joins nothing.)
    if (symbol.subarray(a, b + 1).includes(1)) return crossed && !(a === b && /^[-\u2010\u2011]\p{L}{2}/u.test(all.slice(b + 1, b + 4)));
    if (!functions.test(all.slice(a, b + 1))) return false;
    if (!ended && !labelled) return true;
    i = step > 0 ? b + 1 : a - 1;
  }
}
// A lone italic letter in prose is a variable: "the speed of the car is v",
// "at time t = 0", "the number density n of". Italic is the glyph's own
// evidence (an outline reading, else its font). Not a variable: an italic
// word or a letter beside one (emphasis), a bold letter (but a lone bold
// upright lowercase letter is a vector, \mathbf{p}), a letter touching
// other letters, a script-size letter (lineScripts reads those). Its digit
// scripts (E₀, v²), a coefficient printed tight before it (2t) and a Δ or δ
// tight before it (Δs) are part of it. A lone italic a or I may be the
// article or pronoun in italic prose, so it needs maths beside it: a script,
// a coefficient, Δ, an operator or bracket, or punctuation or a conjunction
// after it ("a, b and c", "the constants a and b"). A letter joined by an
// operator to another italic letter, by a sign to a number, or to a function
// name is part of an expression ("y = kx − 4", "f(x)", "(3a + 2) cm",
// "sin x"); the expression is left whole for the maths rows, not set one
// letter at a time.
function italicVariables(line, glyphs, bars = new Map(), arrows = new Map(), row = "") {
  // A font that sets a whole line as one run keeps no run for a Greek letter
  // standing alone in it ("at an angle θ to the vertical"): the letter is a
  // run of its own there too, where the run's glyphs spell its text.
  const lone = /(?<![\p{L}\p{N}⁰¹²³⁴-⁹⁺⁻])[\u03b1-\u03c9](?![\p{L}\p{N}⁰¹²³⁴-⁹⁺⁻])/gu;
  line = { ...line, spans: line.spans.flatMap((span) => {
    const text = span.decoded_text ?? span.text, at = [...text.matchAll(lone)].map((match) => match.index);
    if (!at.length || text.trim().length < 2 || /[^\u0000-\uffff]/u.test(text)) return [span];
    const own = glyphs.filter((glyph) => glyph.bbox[0] >= span.bbox[0] - 0.5 && glyph.bbox[2] <= span.bbox[2] + 0.5 &&
      Math.abs(glyph.origin[1] - span.origin[1]) < span.size * 0.2).sort((a, b) => a.bbox[0] - b.bbox[0]);
    if (own.map((glyph) => glyph.decoded ?? glyph.c).join("") !== text) return [span];
    const cuts = [...new Set([0, ...at.flatMap((i) => [i, i + 1]), text.length])];
    return cuts.slice(0, -1).flatMap((from, k) => {
      const to = cuts[k + 1], part = text.slice(from, to), ink = own.slice(from, to).filter((glyph) => glyph.c.trim());
      if (!part) return [];
      const box = ink.length ? union(ink.map((glyph) => glyph.bbox)) : [own[from].bbox[0], span.bbox[1], own[to - 1].bbox[2], span.bbox[3]];
      return [{ ...span, text: part, decoded_text: part, bbox: [box[0], span.bbox[1], box[2], span.bbox[3]] }];
    });
  }) };
  const texts = line.spans.map((span) => span.decoded_text ?? span.text),
    ink = line.spans.filter((span, index) => texts[index].trim()),
    found = [];
  if (!ink.length) return found;
  // (Enlarged bars and brackets in a line of words set no size: scripts.js.)
  const main = largest(ink),
    bold = (span) => isBold(span),
    word = (index) => index >= 0 && index < texts.length && italic(line.spans[index]) && /\p{L}{2,}/u.test(texts[index]),
    boldWord = (index) => index >= 0 && index < texts.length && bold(line.spans[index]) && /\p{L}{2,}/u.test(texts[index]),
    inside = (span) => (glyph) => glyph.bbox[0] >= span.bbox[0] - 0.5 && glyph.bbox[2] <= span.bbox[2] + 0.5 &&
      Math.abs(glyph.origin[1] - span.origin[1]) < span.size * 0.2;
  // Symbols that make an expression: italic letter runs (y, kx) and Greek
  // letters other than the unit signs Ω and μ.
  // A letter under a mean's bar carries its LaTeX to the expression pass.
  const all = texts.join(""), symbol = new Uint8Array(all.length), decor = [];
  let offset = 0;
  // Bold capitals (upright, or slanted as IB prints them) in a line that is not bold are matrices where one
  // of them stands against a relation, a coefficient or a power (3A − 2B, XC = D,
  // C⁻¹); then every such capital of the line is one ("the matrix X such
  // that XB⁻¹ = A"). Not a label in brackets, nor beside a bold word.
  // (A slanted font must be named bold: some plain ones are flagged so, the
  // Helvetica-Oblique of ΔU = q + w.)
  const matrixRun = (index) => {
    const span = line.spans[index], value = texts[index].trim().replace(/[.,;:]$/, "");
    // (Up to three: the product PDP of PDP⁻¹.)
    return /^[A-Z]{1,3}$/.test(value) && bold(span) && (!italic(span) || /bold/i.test(span.font)) && span.size >= main.size * 0.85 && !boldWord(index - 1) && !boldWord(index + 1) &&
      !(/\(\s*$/.test(texts[index - 1] ?? "") && /^\s*\)/.test(texts[index + 1] ?? ""));
  };
  const matrices = texts.some((text, index) => {
    if (!matrixRun(index)) return false;
    const at = texts.slice(0, index).join("").length, lead = all.slice(0, at).trimEnd().at(-1) ?? "", tail = all.slice(at + text.length).trimStart()[0] ?? "",
      next = line.spans[index + 1], raised = next && next.size < 0.85 * line.spans[index].size && line.spans[index].origin[1] - next.origin[1] > 0.12 * line.spans[index].size &&
        /^[–−-]?\d$/.test(texts[index + 1].trim());
    // (An "=" needs both its sides on the line: "molecular formula of L ="
    // before an answer line names a compound.)
    const rest = all.slice(at + text.length).trimStart().slice(1).replace(/\[\d+\]|[\s.…_]/g, "");
    return raised || tail === "⁻" || lead === "=" || (tail === "=" && Boolean(rest)) || (/\d/.test(lead) && !/\s$/.test(all.slice(0, at)) && !bold(line.spans[index - 1] ?? {}));
  }) && ink.some((span) => !bold(span));
  texts.forEach((text, index) => {
    const span = line.spans[index], value = text.trim().replace(/[.,;:]$/, ""), at = offset + text.indexOf(value);
    offset += text.length;
    if (/^[A-Za-z]{1,3}$/.test(value) && !bold(span) && span.size >= main.size * 0.85) {
      const own = glyphs.filter((glyph) => /[A-Za-z]/.test(glyph.c) && inside(span)(glyph));
      if (italic(span) || (own.length && own.every(isItalic))) {
        symbol.fill(1, at, at + value.length);
        if (own.length === value.length)
          own.forEach((glyph, k) => { if (bars.has(glyph)) decor[at + k] = "\\bar{" + value[k] + "}"; });
      }
    }
    // A lone bold upright lowercase letter is a vector (p, i, j, k), unless
    // it is a label in brackets ("(a)") or beside a bold word (a heading).
    else if (/^[a-z]$/.test(value) && bold(span) && !italic(span) && span.size >= main.size * 0.85) {
      const own = glyphs.filter((glyph) => glyph.c === value && inside(span)(glyph));
      if (own.length === 1 && !isItalic(own[0]) && !boldWord(index - 1) && !boldWord(index + 1) &&
          !(/\(\s*$/.test(texts[index - 1] ?? "") && /^\s*\)/.test(texts[index + 1] ?? ""))) {
        symbol[at] = 1;
        decor[at] = "\\mathbf{" + value + "}";
      }
    }
    if (matrices && matrixRun(index))
      for (let k = 0; k < value.length; k++) {
        symbol[at + k] = 1;
        decor[at + k] = "\\mathbf{" + value[k] + "}";
      }
    // An upright i set tight before an italic letter, after a sign, is the
    // imaginary unit of that term: the i of "x + iy". (The sign may be the
    // source line before it on the row, where each piece is a line: row.)
    if (text.trim() === "i" && !symbol[at] && !bold(span) && !italic(span) && span.size >= main.size * 0.85 && !/\s$/.test(text) &&
        /[=+(\-–−]\s*$/.test(row + all.slice(0, at)) && /^[A-Za-z]$/.test((texts[index + 1] ?? "").trim()) && italic(line.spans[index + 1]) &&
        !/^\s/.test(texts[index + 1])) {
      const own = glyphs.filter((glyph) => glyph.c === "i" && inside(span)(glyph));
      if (own.length === 1 && !isItalic(own[0])) {
        symbol[at] = 1;
        decor[at] = "\\mathrm{i}";
      }
    }
    // An upright i set tight after a number that a sign leads, with no letter
    // or figure after it, is the imaginary unit of that term: "−1 + 7i", "3 + 4i.".
    if (!bold(span) && !italic(span) && span.size >= main.size * 0.85)
      for (const match of text.matchAll(/(\d+)i(?![\p{L}\p{N}])/gu)) {
        const from = offset - text.length + match.index, to = from + match[1].length;
        if (symbol[to] || !/[+\-–−]\s*$/.test(row + all.slice(0, from))) continue;
        const own = glyphs.filter((glyph) => glyph.c === "i" && inside(span)(glyph) && !isItalic(glyph));
        if (own.length !== [...text.matchAll(/i/g)].length) continue;
        symbol[to] = 1;
        decor[to] = "\\mathrm{i}";
      }
    for (let i = 0; i < text.length; i++)
      if (/[\u0391-\u03a8\u03b1-\u03bb\u03bd-\u03c9]/u.test(text[i])) symbol[offset - text.length + i] = 1;
  });
  // Capitals that are exactly the letters under one drawn vector arrow
  // (written-math.js vectorArrows), with no letter touching them, are a
  // vector, \overrightarrow{AB}, though its font may not show them italic:
  // an answer or part line ("AB =", "(d) QP") that a display does not take.
  // The line's glyphs must spell its text.
  const visible = glyphs.filter((glyph) => glyph.c.trim()), flat = all.replace(/\s/gu, "");
  const touching = (a, b) => a && b && /\p{L}/u.test(a.c) && /\p{L}/u.test(b.c) && b.bbox[0] - a.bbox[2] < 0.15 * b.size;
  for (const path of visible.map((glyph) => arrows.get(glyph)).filter((path, k, list) => path && list.indexOf(path) === k)) {
    const under = visible.filter((glyph) => arrows.get(glyph) === path), first = visible.indexOf(under[0]), end = first + under.length;
    if (visible.map((glyph) => glyph.c).join("") !== flat || visible.slice(first, end).some((glyph) => arrows.get(glyph) !== path) ||
        [...arrows.values()].filter((other) => other === path).length !== under.length || !under.every((glyph) => /^[A-Z]$/.test(glyph.c)) ||
        touching(visible[first - 1], under[0]) || touching(under.at(-1), visible[end])) continue;
    const span = line.spans.find((span) => inside(span)(under[0])) ?? main;
    found.push({ start: first, end, latex: "\\overrightarrow{" + flat.slice(first, end) + "}", box: union(under.map((glyph) => glyph.bbox)),
      font_family: span.font, font_size: span.size, bounds_evidence: "glyph_boxes", variable: true });
  }
  const joined = (from, step, labelled) => joinedTerm(all, symbol, from, step, labelled);
  let before = "";
  for (let index = 0; index < texts.length; before += texts[index++]) {
    // The letter, with the punctuation its italic run may hold ("R,").
    const span = line.spans[index], printed = texts[index].trim(), value = printed[0],
      vector = decor[before.length + texts[index].match(/^\s*/)[0].length]?.startsWith("\\mathbf{");
    // A Greek letter set as a run of its own names a quantity too, whatever its
    // font shows of its slant ("the temperature θ of the hot water", "with
    // mean μ"): not the name of a ray, particle or bond ("α-particles", "β
    // decay", "a π bond", "alpha (α) particles", "sigma (σ) and pi (π)
    // bonds"). A μ tight before its unit is refused below with every letter
    // that touches a word.
    const greek = /^[\u03b1-\u03c9][.,;:]?$/u.test(printed);
    if (!(greek || /^[A-Za-z][.,;:]?$/.test(printed)) || (bold(span) && !vector) || span.size < main.size * 0.85) continue;
    const own = glyphs.filter((glyph) => (glyph.decoded ?? glyph.c) === value && inside(span)(glyph));
    if (own.length !== 1 || (!vector && !greek && !isItalic(own[0]))) continue;
    if (greek && /^\s*(?:[-\u2010\u2011\u2013]\s*\p{L}|[+\-–−⁺⁻]?\s*(?:particles?|radiation|rays?|decay|emission|emitters?|sources?|waves?|bonds?|helix|helices|sheets?|cells?|carbons?|chains?|glucose|amylase|globin|tubulin|carotene|blockers?|orbitals?|electrons?|subunits?|phase)\b)/iu
      .test((texts[index].slice(texts[index].indexOf(value) + 1) + texts.slice(index + 1).join("")).replace(/^\s*\)/, "")) ||
        (greek && /\b(?:alpha|beta|gamma|delta|sigma|pi)\s*\(\s*$/i.test(before + texts[index].slice(0, texts[index].indexOf(value))))) continue;
    // A mean's bar over it (x̄, written-math.js meanBars) makes it maths, as
    // does a spacing macron (¯) printed just before it and set over it.
    const macron = /¯$/.test(before + texts[index].match(/^\s*/)[0]) ? glyphs.find((glyph) => glyph.c === "¯" &&
      Math.min(glyph.bbox[2], own[0].bbox[2]) - Math.max(glyph.bbox[0], own[0].bbox[0]) >= 0.5 * (own[0].bbox[2] - own[0].bbox[0])) : null;
    const barred = bars.has(own[0]) || Boolean(macron);
    const previous = before + texts[index].match(/^\s*/)[0],
      after = texts[index].slice(previous.length - before.length + 1) + texts.slice(index + 1).join("");
    // Emphasis or a label: an italic word beside it, across spaces and the
    // brackets around the letter (the italic label "Answer(a)").
    const skip = (text) => !text.trim() || /^[()[\]]+$/.test(text);
    let k = index - 1;
    while (k >= 0 && skip(texts[k])) k--;
    let m = index + 1;
    while (m < texts.length && skip(texts[m])) m++;
    if (!barred && !vector && (word(k) || word(m))) continue;
    // Scripts set against it: digits and signs, smaller, raised or lowered.
    let latex = barred ? "\\bar{" + value + "}" : vector ? "\\mathbf{" + value + "}" : value, scripts = "", last = index, sided = "";
    for (let next = index + 1; printed.length === 1 && next < texts.length; next++) {
      const script = line.spans[next], piece = texts[next].trim();
      const shift = (span.origin[1] - script.origin[1]) / span.size;
      // (The letter's own trailing space is padding where the script starts
      // inside it: the "l " and lowered 0 of l₀.)
      const padded = next === index + 1 && /\S[ \u2009\u200a\u202f]$/.test(texts[index]) && script.bbox[0] < span.bbox[2] - 0.1 * span.size;
      if (!/^[0-9+\-–−]+$/.test(piece) || (/\s$/.test(texts[next - 1]) && !padded) || script.size >= span.size * 0.85 ||
          Math.abs(shift) < 0.12 || Math.abs(shift) > 0.6 || script.bbox[0] - line.spans[next - 1].bbox[2] > span.size * 0.15)
        break;
      // A script set in two runs on one side (the "−" and the "1" of b⁻¹,
      // in two fonts) is one script: never b^{-}^{1}.
      const side = shift > 0 ? "^{" : "_{";
      latex = last > index && side === sided ? latex.slice(0, -1) + piece.replace(/[–−]/g, "-") + "}" : latex + side + piece.replace(/[–−]/g, "-") + "}";
      sided = side;
      scripts += piece;
      last = next;
    }
    // A standard-state sign printed after it, as a character (ΔS⦵, ΔH ⦵).
    const tail = texts.slice(last + 1).join(""),
      state = (scripts ? tail : after).match(/^[ \u2009\u200a\u202f]?⦵/u)?.[0] ?? "",
      next = (scripts ? tail : after).slice(state.length)[0] ?? "";
    if (/[\p{L}\p{N}]/u.test(next)) continue;
    if (state) latex += "^{\\ominus}";
    // A coefficient or difference sign printed tight before it, full size on
    // its baseline (a raised ¹ of tan⁻¹ x is no coefficient).
    let lead = previous.match(/(?<![\p{L}\p{N}.,])(\d+|[Δδ∆])$/u)?.[1] ?? "";
    if (lead) {
      const left = glyphs.filter((glyph) => glyph.c.trim() && glyph.bbox[2] <= own[0].bbox[0] + span.size * 0.1 &&
        Math.abs(glyph.origin[1] - own[0].origin[1]) < span.size * 0.05 && glyph.size >= span.size * 0.85)
        .sort((a, b) => b.bbox[2] - a.bbox[2]).slice(0, Array.from(lead).length);
      if (left.map((glyph) => glyph.decoded ?? glyph.c).reverse().join("") !== lead || own[0].bbox[0] - left[0].bbox[2] > span.size * 0.15)
        lead = "";
    }
    // A letter touching a word, or joined to one by an apostrophe or prime
    // (the s of "Examiner′s"), is part of it. After a currency sign ("$x",
    // "$2x") a formula would set its delimiter against the sign.
    if (!lead && /(?:[\p{L}\p{N}]|\p{L}['’ʼ′])$/u.test(macron ? previous.slice(0, -1) : previous)) continue;
    if (/\$$/.test(previous.slice(0, previous.length - lead.length))) continue;
    if (/^[aI]$/.test(value) && !barred && !scripts && !lead &&
        !/[=+×÷<>≤≥⩽⩾\/(\-–−]\s*$/.test(previous) && !/^\s*(?:[=+×÷<>≤≥⩽⩾\/)\-–−,.;:]|(?:and|or)\b)/.test(scripts ? tail : after))
      continue;
    const first = before.length + texts[index].match(/^\s*/)[0].length;
    // A quantity set over its unit keeps its variable inside a function: lg
    // (L / 10³⁰ W).
    const labelled = /^[\s)]*\//.test((scripts ? tail : after).slice(state.length));
    if (joined(first - lead.length - (macron ? 1 : 0) - 1, -1, labelled) ||
        joined(first + 1 + texts.slice(index + 1, last + 1).join("").length + state.length, 1, labelled))
      continue;
    const end = before.replace(/\s/gu, "").length + 1 + scripts.length + (state ? 1 : 0);
    found.push({
      start: end - 1 - scripts.length - (state ? 1 : 0) - lead.length - (macron ? 1 : 0),
      end,
      latex: (lead ? (/[Δ∆]/.test(lead) ? "\\Delta " : lead === "δ" ? "\\delta " : lead) : "") + latex,
      box: union([...own.map((glyph) => glyph.bbox), ...line.spans.slice(index + 1, last + 1).map((piece) => piece.bbox),
        ...(macron ? [macron.bbox] : [])]),
      font_family: span.font,
      font_size: span.size,
      bounds_evidence: "glyph_boxes",
      variable: true,
    });
  }
  // Its symbols, by their places without spaces, so that the line's
  // neighbours can see them (placeLineItems).
  const owner = texts.flatMap((text, index) => Array.from({ length: text.length }, () => line.spans[index]));
  for (let i = 0, place = 0; i < all.length; i++) {
    if (symbol[i] && (!symbol[i - 1] || decor[i] || decor[i - 1]))
      found.push({ start: place, end: place, mark: true, box: owner[i].bbox, font_family: owner[i].font, font_size: owner[i].size,
        ...(decor[i] ? { latex: decor[i] } : {}) });
    if (!/\s/u.test(all[i])) {
      place++;
      if (symbol[i]) Object.assign(found.at(-1), { end: place, box: union([found.at(-1).box, owner[i].bbox]) });
    }
  }
  return found;
}
function addSpans(formulas, block, found) {
  const spans = [...(formulas.get(block) ?? [])];
  for (const item of found)
    if (!spans.some((span) => span.start < item.end && item.start < span.end))
      spans.push(item);
  if (spans.length)
    formulas.set(
      block,
      spans.sort((a, b) => a.start - b.start),
    );
}
// Overlay notation that is already in its block's text. Returns how many
// recognised variables could not be placed.
export function inlineNotation(blocks, lines, raw, text, formulas, context = "") {
  let unplaced = 0;
  for (const block of blocks) {
    if (block.kind !== "text") continue;
    addSpans(
      formulas,
      block,
      inlineQuantities(
        text.get(block) ?? "",
        block.lines.flatMap((id) => raw[id] ?? []),
        formulas.get(block) ?? [],
        context,
      ),
    );
    unplaced += placeLineItems(block, lines, raw, text, formulas,
      (line, glyphs) => [...lineScripts(line, glyphs), ...standardStates(line, glyphs)]);
  }
  return unplaced;
}
// Lone italic variables, last: script runs and case fractions (scripts.js,
// written-math.js) claim their letters first (x^{\frac{1}{2}}, e^{2t}).
export function inlineVariables(blocks, lines, raw, text, formulas, bars = new Map(), arrows = new Map()) {
  for (const block of blocks)
    if (block.kind === "text") {
      placeLineItems(block, lines, raw, text, formulas, (line, glyphs, row) => italicVariables(line, glyphs, bars, arrows, row));
      variableText.set(block, text.get(block) ?? "");
    }
}
// Each block's text as inline variables read it, before the row order.
const variableText = new WeakMap();
// An expression in prose is one formula: "the equation x² − 2x = 6",
// "y = 3x − 1", "6 + 4x − x²". Read on the text as it is stored, after the
// row order (written-math.js inlineRowOrder). A run is the longest stretch of
// the block's symbols (italic letter runs and Greek letters of its source
// lines, the variables already set), numbers, signs and relations, balanced
// brackets, Unicode scripts, a letter before its bracket (f(x)) and function
// names. A word, a comma, a full stop or a bracket left open ends it. It is a
// formula when it holds a symbol and an operator after its first term, and
// when nothing mathematical it cannot read (a built-up formula, a root over
// more than a number, a slash, a prime) touches either end: then the join is
// not certain and the run is left as it was.
// A function's name printed upright before its bracket (f(x), g⁻¹(x), E(X))
// is written upright, whichever reader made the formula: a single letter
// before "(" (and its scripts or primes) whose every glyph inside the
// formula's box is upright and not bold.
const namedHead = /(^|[^A-Za-z\\{])([A-Za-z])(?=(?:\^\{-1\}|\^\{\\prime\}|'+|′+)?\()/g;
export function uprightFunctionNames(blocks, raw, formulas) {
  for (const block of blocks) {
    const spans = formulas.get(block);
    if (!spans?.length) continue;
    const glyphs = (block.lines ?? []).flatMap((id) => raw[id] ?? []).filter((glyph) => glyph.c?.trim());
    for (const span of spans) {
      if (!span.box || !span.latex || /\\(?:pu|ce)\{/.test(span.latex) || !namedHead.test(span.latex)) continue;
      namedHead.lastIndex = 0;
      const [x0, y0, x1, y1] = span.box,
        own = glyphs.filter(({ bbox }) => (bbox[0] + bbox[2]) / 2 >= x0 && (bbox[0] + bbox[2]) / 2 <= x1 && (bbox[1] + bbox[3]) / 2 >= y0 && (bbox[1] + bbox[3]) / 2 <= y1);
      span.latex = span.latex.replace(namedHead, (whole, before, letter) => {
        // (A box may hold only part of its formula, the x of f⁻¹(x): the
        // letter is then looked for on its row, just before the box.)
        const named = (glyph) => (glyph.decoded ?? glyph.c) === letter,
          near = glyphs.filter((glyph) => named(glyph) && (glyph.bbox[1] + glyph.bbox[3]) / 2 >= y0 && (glyph.bbox[1] + glyph.bbox[3]) / 2 <= y1 &&
            glyph.bbox[2] <= x1 && glyph.bbox[0] >= x0 - 3 * (y1 - y0));
        const set = own.some(named) ? own.filter(named) : near;
        return set.length && set.every((glyph) => !isItalic(glyph) && !isBold(glyph)) ? before + "\\mathrm{" + letter + "}" : whole;
      });
    }
  }
}
// A formula set off its comma or stop by less than a space (a hair's
// padding after a root's bar, "log_p √X ,") takes the padding: the mark
// follows it directly.
export function tightStops(blocks, raw, text, formulas) {
  for (const block of blocks) {
    const spans = formulas.get(block), chars = Array.from(text.get(block) ?? "");
    if (block.kind !== "text" || !spans?.length) continue;
    const glyphs = (block.lines ?? []).flatMap((id) => raw[id] ?? []).filter((glyph) => glyph.c?.trim());
    for (const span of spans) {
      if (!span.box || chars[span.end] !== " " || !/^[,.;:]$/.test(chars[span.end + 1] ?? "") || (chars[span.end + 2] ?? " ").trim() ||
          spans.some((other) => other !== span && other.start <= span.end + 1 && other.end > span.end)) continue;
      const [, y0, x1, y1] = span.box,
        mark = glyphs.filter((glyph) => glyph.c === chars[span.end + 1] && glyph.bbox[0] >= x1 - 0.5 && glyph.origin[1] > y0 && glyph.origin[1] < y1 + 0.3 * glyph.size)
          .sort((a, b) => a.bbox[0] - b.bbox[0])[0];
      if (mark && mark.bbox[0] - x1 < 0.24 * mark.size && !glyphs.some((glyph) => glyph !== mark && glyph.bbox[0] >= x1 - 0.5 && glyph.bbox[2] <= mark.bbox[0] + 0.5 &&
          glyph.origin[1] > y0 && glyph.origin[1] < y1 + 0.3 * glyph.size)) span.end += 1;
    }
  }
}
export function inlineExpressions(blocks, lines, raw, text, formulas, bars = new Map(), arrows = new Map()) {
  const detect = (line, glyphs, row) => italicVariables(line, glyphs, bars, arrows, row);
  for (const block of blocks) {
    if (block.kind !== "text") continue;
    const direct = locateLineItems(block, lines, raw, text, formulas, detect);
    let { located, places } = direct;
    const read = variableText.get(block), value = text.get(block) ?? "";
    if (read !== undefined && read !== value) {
      const carried = carryMarks(locateLineItems(block, lines, raw, new Map([[block, read]]), formulas, detect), value),
        count = (list) => list?.filter(({ item }) => item.mark).length ?? 0;
      if (count(carried.located) >= count(located)) ({ located, places } = carried);
    }
    located = loneSymbols(direct, located ?? [], places ?? direct.places, value,
      block.lines.map((id) => (lines[id]?.spans ?? []).map((span) => span.decoded_text ?? span.text).join("")).join(" "));
    places ??= direct.places;
    // (A drawn root is maths with no symbol under it: √42.)
    if (!located?.length && !/[√∛∜]/.test(value) && !setSign.test(value) && !/ℝ/u.test(value) && !functionOfNumber.test(value) && !functionValue.test(value) && !/(?<![\p{L}\p{N}])[fgh]⁻¹|\([fgh]{2,3}\)⁻¹/u.test(value) &&
        !(/[|⏐]/u.test(value) && (formulas.get(block) ?? []).some((span) => vectorSpan.test(span.latex))) &&
        // (Or a symbol already set that "=" and a number follow: "At t = 0 the object is at rest".)
        !(formulas.get(block) ?? []).some((span) => termSpan.test(span.latex) && /^\s*=\s*[-−–]?\d/u.test(value.slice(span.end)))) continue;
    const marks = (located ?? []).filter(({ item }) => item.mark)
      .map(({ item, first, last }) => ({ ...item, start: places[first][1], end: places[last][1] + 1 }));
    const spans = formulas.get(block) ?? [],
      made = expressionSpans(text.get(block) ?? "", marks, spans, block.lines.flatMap((id) => raw[id] ?? []),
        Object.entries(raw).filter(([id]) => !block.lines.some((line) => String(line) === id)).flatMap(([, glyphs]) => glyphs));
    if (!made.length) continue;
    // A unit after the expression, set apart by one space before a word or a
    // stop, is part of the quantity (owner's ruling, 2026-12-27):
    // "radius $(2+\sqrt{3}) \ \pu{m}$ and volume", "$kv^{2} \ \pu{N}$ where".
    for (const span of made) {
      const rest = Array.from(value).slice(span.end).join(""), unit = /^ (\p{L}{1,3})(?= \p{Ll}{2,}|[,.;]|$)/u.exec(rest), read = unit && unitOnly(unit[1]);
      // (Or a unit already set, tight or a space after a closing bracket: "π(16 + 9√3)m³".)
      const set = !read && /\)$/.test(Array.from(value).slice(0, span.end).join("")) &&
        spans.find((other) => /^\\pu\{[^{}\d][^{}]*\}$/.test(other.latex) && other.start >= span.end && other.start <= span.end + 1 && !/\S/.test(Array.from(value).slice(span.end, other.start).join("")));
      if (set) {
        span.latex += " \\ " + set.latex;
        span.end = set.end;
        span.swallowed.push(set);
        continue;
      }
      if (!read || spans.some((other) => other.start < span.end + 1 + unit[1].length && other.end > span.end && !span.swallowed.includes(other))) continue;
      span.latex += " \\ " + read;
      span.end += 1 + Array.from(unit[1]).length;
    }
    const swallowed = new Set(made.flatMap((span) => span.swallowed));
    formulas.set(block, [...spans.filter((span) => !swallowed.has(span)), ...made.map(({ swallowed, ...span }) => span)]
      .sort((a, b) => a.start - b.start));
  }
}
// A row set in glyph order from interleaved source lines keeps no source
// neighbours around its letters (4x³ − 12x² read from "4 − 12" and a line of
// its own holding "x³ x²"). A symbol whose letters stand alone as a symbol
// at every such place on the block's source lines, and stand alone in the
// stored text exactly as often, is a symbol at each of those places.
function loneSymbols({ found, source }, located, places, value, spaced) {
  if (!found || !places) return located;
  const lone = (chars, letters) => {
    const at = [];
    for (let i = 0; i < chars.length;) {
      if (!/\p{L}/u.test(chars[i])) { i++; continue; }
      let j = i;
      while (j < chars.length && /\p{L}/u.test(chars[j])) j++;
      if (chars.slice(i, j).join("") === letters) at.push([i, j]);
      i = j;
    }
    return at;
  };
  const groups = new Map();
  for (const item of found)
    if (item.mark) {
      const letters = source.slice(item.start, item.end);
      groups.set(letters, [...(groups.get(letters) ?? []), item]);
    }
  const chars = Array.from(value), have = new Set(located.filter(({ item }) => item.mark).map(({ first }) => first)),
    index = new Map(places.map(([, at], k) => [at, k])), out = [...located];
  for (const [letters, items] of groups) {
    if (!/^\p{L}+$/u.test(letters) || new Set(items.map((item) => item.latex)).size > 1) continue;
    const there = lone(chars, letters);
    if (there.length !== items.length || lone(Array.from(spaced), letters).length !== items.length) continue;
    for (const [from, to] of there) {
      const first = index.get(from), last = index.get(to - 1);
      if (first !== undefined && last === first + to - from - 1 && !have.has(first)) out.push({ item: items[0], first, last });
    }
  }
  return out;
}
// The row order (written-math.js inlineRowOrder) moves characters within a
// row after inline variables ("x 3 - x³" set as "3x - x³", the 1 of f⁻¹
// drawn before its sign), so a block's symbols located on the text as
// variables read it are carried to the same occurrence of their letters in
// the text now. A letter whose count differs between the two, or a symbol
// run no longer side by side, is dropped.
function carryMarks({ located, places }, value) {
  if (!located?.length) return {};
  const now = Array.from(value).map((char, index) => [plain(char), index]).filter(([char]) => char.trim()),
    seen = (list) => {
      const count = new Map();
      return list.map(([char]) => {
        const rank = count.get(char) ?? 0;
        count.set(char, rank + 1);
        return rank;
      });
    },
    ranks = seen(places), positions = new Map();
  now.forEach(([char], k) => positions.set(char, [...(positions.get(char) ?? []), k]));
  const total = (list, char) => list.filter(([other]) => other === char).length,
    carry = (k) => (total(places, places[k][0]) === total(now, places[k][0]) ? positions.get(places[k][0])[ranks[k]] : -1);
  const carried = located.filter(({ item }) => item.mark).flatMap(({ item, first, last }) => {
    const to = Array.from({ length: last - first + 1 }, (_, k) => carry(first + k));
    return to.every((at, k) => at >= 0 && (!k || at === to[k - 1] + 1)) ? [{ item, first: to[0], last: to.at(-1) }] : [];
  });
  return { located: carried, places: now };
}
// A function's name before a number, a formula with no variable: tan 60°.
const functionOfNumber = new RegExp("(?<!\\p{L})(?:" + functions.source.slice(4, -2) + ") ?\\d", "u");
// A function f, g or h, or some of them composed, applied to a number: gf(3).
const functionValue = /(?<![\p{L}\p{N}])[fgh]{1,3}\(-?\d/u, valueHead = /^(?:[fgh]|\\mathrm\{[fgh]{2,3}\})$/;
const standardForm = /^\d+(?:\.\d+)? ?\\times ?10\^\{[+-]?\d+\}$/;
const vectorSpan = /^\\overrightarrow\{[A-Z]{1,3}\}$/;
const composed = /^\\mathrm\{[fgh]{2,3}\}$/, functionStart = new RegExp("^(?:" + functions.source.slice(4, -2).split("|").sort((a, b) => b.length - a.length).join("|") + ")"),
  nameLatex = (name) => (mathFunctions.includes(name) ? functionLatex(name) : "\\operatorname{" + name + "}");
const expressionOperators = {
  "+": "+", "-": "-", "−": "-", "–": "-", "=": "=", "<": "<", ">": ">", "×": "\\times ", "÷": "\\div ",
  "±": "\\pm ", "≤": "\\le ", "≥": "\\ge ", "⩽": "\\leqslant ", "⩾": "\\geqslant ", "≠": "\\neq ", "↦": "\\mapsto ",
  "∪": "\\cup ", "∩": "\\cap ", "∈": "\\in ", "∉": "\\notin ", "⊂": "\\subset ", "⊆": "\\subseteq ", "⊄": "\\not\\subset ", "⊈": "\\nsubseteq ",
};
// Set notation: the signs that make a line's capitals sets, and the number
// sets.
const setSign = /[∪∩∈∉⊂⊆⊄⊈]/u, numberSets = { "ℝ": "R", "ℤ": "Z", "ℕ": "N", "ℚ": "Q", "ℂ": "C" };
// A span already set for one symbol and its scripts (x, 2t, x^{2},
// R_{\text{f}}, \mathrm{e}^{rx}, \mathrm{G}_{X}, \bar{x}).
// (Or a Greek letter: \lambda, \Pi_{1}.)
const termSpan = /^(?:\d+)?(?:[A-Za-z\u0391-\u03a9\u03b1-\u03c9]|\\(?:mathrm|bar|mathbf)\{[A-Za-z]\}|\\(?:alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|vartheta|iota|kappa|lambda|mu|nu|xi|pi|rho|sigma|tau|upsilon|phi|varphi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Xi|Pi|Sigma|Upsilon|Phi|Psi|Omega)(?![A-Za-z]) ?)(?:[\^_]\{(?:[^{}]|\{[^{}]*\})*\})*$/;
// (Or a number to a decimal power, 7^{0.3}, which no Unicode script writes.)
const numberPower = /^\d+(?:\.\d+)?\^\{[+-]?\d+\.\d+\}$/, singleTerm = (latex) => termSpan.test(latex) || numberPower.test(latex);
// A span built up from a fraction or a root (\frac{1}{3}, \frac{dy}{dx},
// \sqrt{3}) holding only notation a run can be joined to: its LaTeX, a √
// over the digits after it in a fraction's part set as \sqrt, or null.
const greekNames = new Set(["alpha", "beta", "gamma", "delta", "epsilon", "varepsilon", "zeta", "eta", "theta",
  "vartheta", "iota", "kappa", "lambda", "mu", "nu", "xi", "pi", "rho", "sigma", "tau", "upsilon", "phi", "varphi",
  "chi", "psi", "omega", "Gamma", "Delta", "Theta", "Lambda", "Xi", "Pi", "Sigma", "Upsilon", "Phi", "Psi", "Omega"]),
  builtCommands = new Set(["frac", "sqrt", "mathrm", "times", "div", "pm", "le", "ge", "leqslant", "geqslant", "neq",
    "cdot", "circ", ...greekNames, ...mathFunctions]);
const topLevel = (latex) => {
  let flat = latex;
  while (/\{[^{}]*\}/.test(flat)) flat = flat.replace(/\{[^{}]*\}/g, "");
  return flat;
};
function builtLatex(latex) {
  if (!/\\(?:frac|sqrt)(?![A-Za-z])/.test(latex)) return null;
  const set = latex.replace(/√(\d+)(?![\d.(\p{L}])/gu, rootLatex("$1"));
  if ([...set.matchAll(/\\([A-Za-z]+|.)/g)].some(([, name]) => !builtCommands.has(name))) return null;
  return /^[\w\s+\-=<>()[\]|.,'{}^_\p{Script=Greek}]*$/u.test(set.replace(/\\(?:[A-Za-z]+|.)/g, "")) ? set : null;
}
// The scripts (^, _) set at the top level of a latex string: for a term
// span, those already on its one symbol.
const scriptKinds = (latex) => {
  const kinds = new Set();
  let depth = 0;
  for (const c of latex) {
    if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (!depth && (c === "^" || c === "_")) kinds.add(c);
  }
  return kinds;
};
// Whether latex is sound to emit: balanced braces and no nucleus with two
// superscripts or two subscripts (\mathrm{e}^{x}^{2}).
function scriptsSound(latex) {
  const stack = [{ kinds: new Set(), argument: false }];
  let argument = false;
  const atom = () => {
    if (argument) argument = false;
    else stack.at(-1).kinds.clear();
  };
  for (let i = 0; i < latex.length; i++) {
    const c = latex[i];
    if (c === "\\") {
      const command = /^\\(?:[A-Za-z]+|.)/.exec(latex.slice(i))?.[0] ?? "\\";
      i += command.length - 1;
      atom();
    } else if (c === "^" || c === "_") {
      if (argument || stack.at(-1).kinds.has(c)) return false;
      stack.at(-1).kinds.add(c);
      argument = true;
    } else if (c === "{") {
      stack.push({ kinds: new Set(), argument });
      argument = false;
    } else if (c === "}") {
      if (stack.length === 1) return false;
      if (!stack.pop().argument) stack.at(-1).kinds.clear();
    } else if (!/\s/u.test(c)) atom();
  }
  return stack.length === 1 && !argument;
}
// others: the glyphs of the page's other lines.
function expressionSpans(value, marks, spans, glyphs, others = []) {
  const chars = Array.from(value), n = chars.length,
    // (Placed for drawn roots only: a looser placing serves them.)
    placed = placeGlyphs(value, glyphs, spans) ?? (/[√∛∜]/.test(value) ? alignGlyphs(value, glyphs, spans) : null),
    symbol = symbolMask(chars, marks.map((mark) => [mark.start, mark.end])),
    starts = new Map(spans.map((span) => [span.start, span])),
    covered = new Uint8Array(n);
  for (const span of spans) covered.fill(1, span.start, span.end);
  // Letters whose symbol carries its own LaTeX (\bar{t}).
  const decorated = new Map(marks.filter((mark) => mark.latex && mark.end === mark.start + 1).map((mark) => [mark.start, mark.latex])),
    letters = (from, word) => Array.from(word, (c, k) => decorated.get(from + k) ?? c).join("");
  // What a drawn root's overbar covers, read as an expression: numbers,
  // symbols, signs between terms, balanced brackets and scripts on a term
  // ({latex, symbol}), or null.
  // Where the radicand of the drawn sign at character `at` ends (before
  // `limit`), or null: the characters after it whose glyphs radicals.js
  // marked and that lie left of the end of its overbar, and a script
  // character set tight after one of them that could not be placed, when
  // each such script is a marked glyph under the bar that no character took
  // (the ² of √(x² + y²) set as lines of their own).
  const taken = new Set(placed?.map((char) => char.glyph).filter(Boolean)),
    spare = glyphs.filter((glyph) => glyph.radical && glyph.c.trim() && !taken.has(glyph) && !spans.some((span) => within(span.box, glyph.bbox))),
    middle = (glyph) => (glyph.bbox[0] + glyph.bbox[2]) / 2;
  const rootEnd = (at, limit) => {
    const sign = placed?.[at]?.glyph;
    if (sign?.font !== "drawn outline") return null;
    const under = (glyph) => glyph.radical && middle(glyph) > sign.bbox[0] && (sign.extent == null || middle(glyph) < sign.extent + 0.5);
    let end = at + 1;
    const loose = [];
    for (let k = at + 1; k < limit; k++) {
      const glyph = placed[k]?.glyph, span = starts.get(k);
      // (A formula already read under the bar, the 7^{0.3} of √(25 − 7^{0.3} × 1.5).)
      if (span?.box && singleTerm(span.latex) && span.box[0] > sign.bbox[0] && sign.extent != null && span.box[2] < sign.extent + 0.5) {
        k = span.end - 1;
        end = span.end;
        continue;
      }
      if (covered[k]) break;
      if (/\s/u.test(chars[k])) continue;
      if (glyph ? under(glyph) : end === k && end > at + 1 && (superscripts.includes(chars[k]) || subscripts.includes(chars[k]))) {
        if (!glyph) loose.push(plain(chars[k]));
        end = k + 1;
      } else break;
    }
    const unplaced = spare.filter((glyph) => under(glyph) && glyph.bbox[3] > sign.bbox[1] && glyph.bbox[1] < sign.bbox[3]).map((glyph) => plain(glyph.c));
    return end > at + 1 && loose.sort().join("") === unplaced.sort().join("") ? end : null;
  };
  const radicand = (from, to) => {
    let latex = "", last = "open", depth = 0, held = false;
    for (let k = from; k < to; k++) {
      const d = chars[k], span = starts.get(k);
      if (/\s/u.test(d)) continue;
      if (span) {
        if (!["open", "operator"].includes(last) || span.end > to || !singleTerm(span.latex)) return null;
        latex += span.latex;
        last = /[\^_]\{/.test(span.latex) ? "script" : "term";
        held = true;
        k = span.end - 1;
      } else if (/\d/.test(d) || (d === "." && /\d/.test(chars[k + 1] ?? "") && last === "term")) {
        if (last === "script" || last === "close") return null;
        latex += d;
        last = "term";
      } else if (/\p{L}/u.test(d)) {
        if (!symbol[k] || last === "script") return null;
        latex += decorated.get(k) ?? d;
        last = "term";
        held = true;
      } else if (superscripts.includes(d) || subscripts.includes(d)) {
        if (!["term", "close"].includes(last)) return null;
        const set = superscripts.includes(d) ? superscripts : subscripts;
        let m = k;
        while (m < to && set.includes(chars[m])) m++;
        latex += (set === superscripts ? "^" : "_") + "{" + chars.slice(k, m).map(plain).join("") + "}";
        k = m - 1;
        last = "script";
      } else if (last === "term" && (d === "…" || (d === "." && chars[k + 1] === "." && chars[k + 2] === "."))) {
        // A decimal that runs on (√(6 + 2.4494...)).
        latex += "\\ldots ";
        if (d === ".") k += 2;
      } else if (d === "√") {
        // A root under the root (√(k + √k)): what its own overbar covers.
        const stop = last === "script" || last === "close" ? null : rootEnd(k, to), inner = stop && radicand(k + 1, stop);
        if (!inner) return null;
        latex += rootLatex(inner.latex);
        held ||= inner.symbol;
        last = "term";
        k = stop - 1;
      } else if (d in expressionOperators) {
        if (!["term", "close", "script"].includes(last)) return null;
        latex += expressionOperators[d];
        last = "operator";
      } else if ("([".includes(d)) {
        if (!["open", "operator"].includes(last)) return null;
        depth++;
        latex += d;
        last = "open";
      } else if (")]".includes(d)) {
        if (!depth-- || !["term", "close", "script"].includes(last)) return null;
        latex += d;
        last = "close";
      } else return null;
    }
    return latex && !depth && ["term", "close", "script"].includes(last) ? { latex: latex.trim(), symbol: held } : null;
  };
  // Whether ink of another line stands under the drawn sign at `at`.
  const crossed = (at, end) => {
    const sign = placed[at].glyph.bbox, right = placed[at].glyph.extent ?? placed[end - 1]?.glyph?.bbox?.[2] ?? sign[2],
      inside = (box) => box && (box[0] + box[2]) / 2 > sign[0] && (box[0] + box[2]) / 2 < right &&
        (box[1] + box[3]) / 2 > sign[1] && (box[1] + box[3]) / 2 < sign[3];
    return others.some((glyph) => glyph.c?.trim() && inside(glyph.bbox));
  };
  const indexed = (at) => Boolean(placed?.[at]?.glyph?.rootIndex && chars[at + 1] === "√");
  // Whether a mapping's colon, its variable and its arrow follow `at`.
  const mapping = (at) => /^\s*:\s*\S{1,2}\s*↦/u.test(chars.slice(at, at + 12).join(""));
  // In a line with set signs: whether a letter stands beside one, past
  // brackets and primes ((A ∪ B)′ ∩ C, x ∈ ℝ), or names a set given by its
  // rule (U = {x | …}).
  const sets = setSign.test(value) || /\{\s*[A-Za-z]\s*[|:][^{}]*\}/u.test(value), builder = /^\{\s*[A-Za-z]\s*[|:][^{}]*\}/u,
    ruled = (at) => builder.test(chars.slice(at).join("")) && !/[A-Za-z]{2}/.test(chars.slice(at, chars.indexOf("}", at)).join("")),
    beside = (from, to) => {
      let a = from - 1, b = to;
      while (/[\s()'′ʹ]/u.test(chars[a] ?? "")) a--;
      while (/[\s()'′ʹ]/u.test(chars[b] ?? "")) b++;
      const equal = /^\s*=\s*(?=\{)/u.exec(chars.slice(to).join(""));
      return setSign.test(chars[a] ?? "") || setSign.test(chars[b] ?? "") || Boolean(equal && ruled(to + equal[0].length));
    },
    lastInk = () => tokens.findLast((made) => made.kind !== "space");
  const tokens = [];
  let bars = 0, ruling = 0;
  for (let i = 0; i < n;) {
    const span = starts.get(i), c = chars[i];
    let j = i + 1, token;
    const take = (test) => {
      while (j < n && !covered[j] && test(chars[j], j)) j++;
      return chars.slice(i, j).join("");
    };
    if (span) {
      j = span.end;
      const built = singleTerm(span.latex) ? null : builtLatex(span.latex);
      // (A logarithm with its base, \log _{p}, is a function's name.)
      token = /^\\log _\{[A-Za-z]\}$/.test(span.latex) ? { kind: "function", latex: span.latex + " ", span }
        : singleTerm(span.latex) ? { kind: "term", latex: span.latex, symbol: termSpan.test(span.latex), span }
        // A number in standard form already set is one number of the run: T = 9.3 × 10⁻¹⁰ × β.
        : standardForm.test(span.latex) ? { kind: "term", latex: span.latex, built: true, span }
        // A number set with its "=" joins the symbol before it: Σx² = 5663.5.
        : /^= ?[-+]?\d+(?:\.\d+)?$/.test(span.latex) ? { kind: "term", latex: span.latex, built: true, joined: true, span }
        // A vector under its arrow between modulus bars is their one term: |AB|.
        : vectorSpan.test(span.latex) && "|⏐".includes(chars[i - 1] ?? "") && /^\s*[|⏐]/u.test(chars.slice(span.end, span.end + 3).join(""))
          ? { kind: "term", latex: span.latex, symbol: true, span, vector: true }
        // A built-up span is one term of the run, a symbol when it holds a
        // letter (\frac{dy}{dx}, \frac{1}{2}\pi), a number otherwise.
        : built ? { kind: "term", latex: built, built: true, span, joined: /[=<>+-]|\\(?:le|ge|leqslant|geqslant|neq|times|div|pm)(?![A-Za-z])/.test(topLevel(built)),
          symbol: /[A-Za-z\p{Script=Greek}]/u.test(built.replace(/\\([A-Za-z]+)/g, (word, name) => (greekNames.has(name) ? "α" : ""))) }
        // A unit alone after a closing bracket ends the run: π(16 + 9√3)m³.
        : /^\\pu\{[^{}\d][^{}]*\}$/.test(span.latex) && /\) ?$/.test(chars.slice(Math.max(0, i - 2), i).join("")) ? { kind: "stop" }
        : { kind: "unread" };
    } else if (covered[i]) token = { kind: "unread" };
    else if (/\s/u.test(c)) token = { kind: "space" };
    else if (c in numberSets) token = { kind: "term", latex: "\\mathbb{" + numberSets[c] + "}", numbers: true };
    else if (c === "∅" || (sets && c === "Ø")) token = { kind: "term", latex: "\\varnothing " };
    // A set given by its rule: {x | x ∈ ℝ, −4 < x ⩽ 1}.
    else if (sets && c === "{" && ruled(i)) {
      ruling = 1;
      token = { kind: "open", latex: bracketLatex(c) };
    } else if (ruling && c === "}") {
      ruling = 0;
      token = { kind: "close", latex: bracketLatex(c) };
    } else if (ruling === 1 && /[|:]/.test(c)) {
      ruling = 2;
      token = { kind: "operator", latex: c === "|" ? "\\mid " : ":", char: c };
    } else if (ruling && c === ",") token = { kind: "operator", latex: ",\\ ", char: c };
    // A complement's prime: A′, (A ∪ B)′ (an apostrophe in some papers).
    else if (sets && /['′ʹ]/.test(c) && ["term", "close"].includes(lastInk()?.kind) && lastInk().end >= i - 1 &&
      (lastInk().kind === "close" || /^(?:[A-Z]{1,2}|\\mathrm\{[A-Z]{1,2}\})$/.test(lastInk().latex))) token = { kind: "script", latex: "^{\\prime}" };
    // A mapping between number sets: T : ℝ⁴ → ℝ³.
    else if ((c === ":" && /^\s*[ℝℤℕℚℂ]/u.test(chars.slice(j, j + 4).join("")) || (c === "→" && /^\s*[ℝℤℕℚℂ]/u.test(chars.slice(j, j + 4).join("")))) &&
      ["term", "script"].includes(lastInk()?.kind)) token = { kind: "operator", latex: c === ":" ? ":" : "\\to ", char: c };
    // A bold 0 in a line of matrices or vectors, the zero one: A² − αA + βI = 0.
    else if (c === "0" && !/[\d.]/.test(chars[i - 1] ?? "") && !/[\d.]/.test(chars[j] ?? "") && placed?.[i]?.glyph && isBold(placed[i].glyph) &&
      Array.from(decorated.values()).some((latex) => latex.startsWith("\\mathbf{")) && lastInk()?.relation) token = { kind: "term", latex: "\\mathbf{0}" };
    else if (/\d/.test(c))
      token = { kind: "term", latex: take((d, k) => /\d/.test(d) || (d === "." && /\d/.test(chars[k + 1] ?? ""))) };
    else if (/\p{L}/u.test(c)) {
      const word = take((d) => /\p{L}/u.test(d)),
        name = word.match(functionStart)?.[0];
      // A mapping's name before its colon (f : x ↦ 2x² − 3) is part of the
      // mapping, upright as printed.
      // The argument of a logarithm with its base, one or two italic letters
      // after it or in its bracket (\log _{p}Y = 6, \log _{p}(XY)), is a term.
      const back = tokens.filter((made) => made.kind !== "space"), head = back.at(-1)?.kind === "open" ? back.at(-2) : back.at(-1),
        argument = head?.kind === "function" && Boolean(head.span) && /^[A-Za-z]{1,2}$/.test(word) &&
          Array.from({ length: j - i }, (_, k) => placed?.[i + k]?.glyph).every((glyph) => glyph && isItalic(glyph));
      if (argument) token = { kind: "term", latex: word, symbol: true };
      else if (/^[A-Za-z]$/.test(word) && mapping(j)) token = { kind: "term", latex: symbol[i] ? letters(i, word) : "\\mathrm{" + word + "}", symbol: true };
      else if (symbol.subarray(i, j).every(Boolean)) token = { kind: "term", latex: letters(i, word), symbol: true };
      else if ((sets && /^(?:[A-Z]{1,2}|[a-z])$/.test(word) && beside(i, j)) || (/^[A-Z]$/.test(word) && /^\s*:\s*ℝ/u.test(chars.slice(j, j + 6).join("")))) {
        const own = Array.from({ length: j - i }, (_, k) => placed?.[i + k]?.glyph);
        token = { kind: "term", latex: own.every((glyph) => glyph && !isItalic(glyph)) ? "\\mathrm{" + word + "}" : word, symbol: true };
      }
      // (The number of elements, n (A ∪ B).)
      else if (sets && word === "n" && /^ \(/.test(chars.slice(j, j + 2).join(""))) token = { kind: "term", latex: word, head: true };
      else if (name === word) token = { kind: "function", latex: nameLatex(word) };
      // An upright i after a sign and before a function's name is the
      // imaginary unit: cos θ + i sin θ.
      else if (word === "i" && back.at(-1)?.kind === "operator" && !back.at(-1).relation &&
        functions.test(/^\s*(\p{L}+)/u.exec(chars.slice(j, j + 8).join(""))?.[1] ?? "")) token = { kind: "term", latex: "\\mathrm{i}" };
      // So is one set tight after a bracket holding a number or a root: 1 − (2√6)i.
      else if (word === "i" && back.at(-1)?.kind === "close" && back.at(-1).end === i && back.at(-2)?.kind === "term" && (back.at(-2).root || /^[\d.]+$/.test(back.at(-2).latex)) &&
        back.some((made) => made.kind === "operator")) token = { kind: "term", latex: "\\mathrm{i}" };
      // (An inverse function may stand a space off its bracket: g⁻¹ (15).)
      else if (word.length === 1 && /^(?:[⁰¹²³⁴-⁹⁺⁻]*|⁻¹ )\(/u.test(chars.slice(j, j + 4).join(""))) token = { kind: "term", latex: word, head: true };
      // The inverse of f, g or h named alone, upright: "the function f⁻¹".
      else if (/^[fgh]$/.test(word) && !symbol[i] && /^⁻¹(?:[fgh]{1,2}\(|(?![\p{L}\p{N}(⁰¹²³⁴-⁹]))/u.test(chars.slice(j, j + 5).join(""))) token = { kind: "term", latex: "\\mathrm{" + word + "}", head: true, inverse: true };
      // Functions composed in brackets before the inverse sign: (gf)⁻¹(x).
      else if (/^[fgh]{2,3}$/.test(word) && chars[i - 1] === "(" && chars.slice(j, j + 4).join("") === ")⁻¹(" && !symbol.subarray(i, j).some(Boolean))
        token = { kind: "term", latex: "\\mathrm{" + word + "}", head: true };
      // Functions composed, upright before their bracket: fg(x), gff(x).
      else if (/^[fgh]{2,3}$/.test(word) && chars[j] === "(") token = { kind: "term", latex: "\\mathrm{" + word + "}", head: true };
      // Upright Var set tight before its bracket is the variance: Var(X).
      else if (word === "Var" && chars[j] === "(" && !symbol.subarray(i, j).some(Boolean))
        token = { kind: "function", latex: "\\operatorname{Var}", head: true };
      // A function name set tight against its symbol (cotx). One against a
      // letter that is not a symbol, or a word applied to a bracket (gf(x)),
      // is not read.
      else if (name && symbol.subarray(i + name.length, j).every(Boolean)) {
        tokens.push({ kind: "function", latex: nameLatex(name), start: i, end: i + name.length });
        token = { kind: "term", latex: letters(i + name.length, word.slice(name.length)), symbol: true };
        i += name.length;
      // (A lone letter set apart by spaces is a word of its own, a unit: "(2+√3) m and volume".)
      } else if ((name && word.length === name.length + 1) || chars[j] === "(" ||
          (word.length === 1 && !(chars[i - 1] === " " && /^(?: |[,.;]|$)/.test(chars[j] ?? "")))) token = { kind: "unread" };
      else token = { kind: "word" };
    } else if ((superscripts.includes(c) || subscripts.includes(c)) && !indexed(i)) {
      const set = superscripts.includes(c) ? superscripts : subscripts, mark = set === superscripts ? "^" : "_";
      token = { kind: "script", latex: mark + "{" + Array.from(take((d) => set.includes(d)), plain).join("") + "}" };
      // A script on a symbol that already has one of its kind (the ² of e
      // with its raised x, printed e^{x²}) is not read: whether it nests
      // in the first is not certain.
      const kinds = new Set();
      for (let k = tokens.length - 1, at = i; k >= 0 && tokens[k].end === at; at = tokens[k--].start) {
        if (tokens[k].kind === "script") kinds.add(tokens[k].latex[0]);
        else {
          if (tokens[k].span) for (const kind of scriptKinds(tokens[k].latex)) kinds.add(kind);
          break;
        }
      }
      if (kinds.has(mark)) token = { kind: "unread" };
    } else if (c === "°") token = { kind: "script", latex: "^{\\circ}" };
    // An ellipsis stands for the terms left out: (r + 1)(r + 2)…(r + 9).
    // So does a symbol no reader could name (unread-symbols.js), as itself.
    else if (c === "…" || c === "⋯" || /[\ufdd0-\ufdef]/.test(c)) token = { kind: "term", latex: c === "…" ? "\\ldots " : c === "⋯" ? "\\cdots " : c };
    else if (c in expressionOperators)
      token = { kind: "operator", latex: expressionOperators[c], relation: /[=<>≤≥⩽⩾≠↦∈∉⊂⊆⊄⊈]/u.test(c), dash: /[-–−]/.test(c), char: c };
    else if (c === ":" && mapping(i) && tokens.findLast((made) => made.kind !== "space")?.kind === "term") token = { kind: "operator", latex: ":", char: c };
    // Modulus bars around what a sign or the run's start is followed by
    // (x ↦ |x² − 8x + 7|) open and close as brackets do.
    // (A bar may be printed with the extension piece ⏐, U+23D0.)
    else if ("|⏐".includes(c) && bars) {
      bars--;
      token = { kind: "close", latex: "|" };
    } else if ("|⏐".includes(c) && ["operator", "stop", "word", undefined].includes(tokens.findLast((made) => made.kind !== "space")?.kind) &&
        /^[^|⏐.,;?]*[\p{L}\d)⁰¹²³⁴-⁹]\s*[|⏐]/u.test(chars.slice(j).join(""))) {
      bars++;
      token = { kind: "open", latex: "|" };
    } else if ("([".includes(c)) token = { kind: "open", latex: c };
    else if (")]".includes(c)) token = { kind: "close", latex: c };
    // A root's index in its sign (∛x) or standing before it (⁶√x) is the
    // drawn sign's (radicals.js).
    else if ("∛∜".includes(c) || indexed(i)) {
      const at = indexed(i) ? i + 1 : i, end = placed?.[at]?.glyph?.font === "drawn outline" ? rootEnd(at, n) : null, under = end && !crossed(at, end) ? radicand(at + 1, end) : null;
      token = under ? { kind: "term", latex: rootOpening(chars[at], placed[at - 1]?.glyph) + under.latex + "}", symbol: under.symbol, root: true } : { kind: "unread" };
      j = under ? end : at + 1;
    } else if (c === "√") {
      // A root over a number alone (√3); any other extent is not certain,
      // unless the radical is drawn: radicals.js marks the characters under
      // its overbar, so √5x is \sqrt{5}x, and a drawn root over more than
      // letters and digits (√1 + x² under one overbar) is \sqrt{1+x^{2}}
      // when what is under it reads as an expression and no ink of another
      // line sits under it (the ² of √(x² + 16) set as a line of its own).
      const drawn = placed?.[i]?.glyph?.font === "drawn outline", reach = drawn ? rootEnd(i, n) : null,
        digits = take((d, k) => drawn ? k < reach && Boolean(placed[k]?.glyph?.radical) && /[\p{L}\d]/u.test(d) : /\d/.test(d)).slice(1),
        alone = digits && (drawn ? j === reach : !/[\p{L}\d.(]/u.test(chars[j] ?? ""));
      // A term span set tight after a sign with no bar drawn (the 3W of
      // √3W) has only its number under the sign.
      const next = !drawn && !digits && starts.get(j), lead = next && termSpan.test(next.latex) && /^\d+(?=[A-Za-z\\])/.exec(next.latex);
      let under = null;
      if (drawn && !alone && reach) {
        under = crossed(i, reach) ? null : radicand(i + 1, reach);
        if (under) j = reach;
      }
      if (lead) {
        token = { kind: "term", latex: rootLatex(lead[0]) + next.latex.slice(lead[0].length), symbol: true, root: true, span: next };
        j = next.end;
      } else token = under ? { kind: "term", latex: rootLatex(under.latex), symbol: under.symbol, root: true }
        : alone ? { kind: "term", latex: rootLatex(digits), root: true } : { kind: "unread" };
    } else if (c === "," && /^\s*\d/.test(chars.slice(j, j + 3).join(""))) {
      // (A comma before a number is not read, unless a space follows it and
      // the number is the coefficient of a symbol, the next term of a list:
      // "i + 9j, 5i − 3j and k(i + 3j)".)
      let k = j;
      while (/\s/u.test(chars[k] ?? "")) k++;
      const spaced = k > j;
      while (/[\d.]/.test(chars[k] ?? "")) k++;
      token = { kind: spaced && symbol[k] ? "stop" : "unread" };
    }
    else token = { kind: /[,.;?"“”‘’]/.test(c) ? "stop" : "unread" };
    tokens.push({ ...token, start: i, end: j });
    i = j;
  }
  const made = [], runs = [];
  // Runs between the words and marks that end them, then cut where a
  // bracket does not balance inside the run. A bracket closing a prose
  // aside ends the run before it; one set tight against what follows it,
  // or an opening one tight against either side, may belong to more maths.
  const tight = (token) => (token && token.kind !== "space" ? "unread" : "stop");
  const balanced = (run, left, right) => {
    const open = [];
    for (let k = 0; k < run.length; k++) {
      if (run[k].kind === "open") open.push(k);
      else if (run[k].kind === "close") {
        if (open.length && "([".indexOf(run[open.at(-1)].latex) === ")]".indexOf(run[k].latex)) open.pop();
        else return (balanced(run.slice(0, k), left, "stop"), balanced(run.slice(k + 1), tight(run[k + 1]), right));
      }
    }
    if (open.length)
      return (balanced(run.slice(0, open[0]), left, tight(run[open[0] - 1])), balanced(run.slice(open[0] + 1), tight(run[open[0] + 1]), right));
    // Two statements on one row (f(x) = 2x − 5   g(x) = x²): between two
    // relations, terms set side by side across a space are not a product.
    const relations = run.flatMap((token, k) => (token.relation ? [k] : []));
    for (let depth = 0, k = relations[0] + 1; relations.length > 1 && k < relations.at(-1); k++) {
      depth += run[k].kind === "open" ? 1 : run[k].kind === "close" ? -1 : 0;
      if (depth || run[k].kind !== "space" || !["term", "close", "script"].includes(run[k - 1].kind)) continue;
      let m = k;
      while (run[m].kind === "space") m++;
      if (["term", "open", "function"].includes(run[m].kind) && !(/^[\d.]+$/.test(run[k - 1].latex) && /^\d/.test(run[m].latex ?? "")))
        return (balanced(run.slice(0, k), left, "stop"), balanced(run.slice(m), "stop", right));
    }
    // Numbers side by side across a space are two numbers (which 4 4x + 5),
    // unless each further one is a group of three digits (1 560 000); a
    // number after a letter across a space is no coefficient (5y Y 60).
    for (let k = 1; k < run.length - 1; k++) {
      if (run[k].kind !== "space") continue;
      let m = k;
      while (run[m]?.kind === "space") m++;
      const before = run[k - 1].kind === "term" && !run[k - 1].span ? run[k - 1].latex : "";
      if (run[m] && /^(?:\d+(?:\\,\d{3})*(?:\.\d+)?|.*\p{L})$/u.test(before) && /^\d/.test(run[m].latex ?? "") && run[m].kind === "term" && !run[m].span) {
        if (/^\d+(?:\\,\d{3})*$/.test(run[k - 1].latex) && /^\d{3}$/.test(run[m].latex) && run[m + 1]?.kind !== "term") {
          run = [...run.slice(0, k - 1), { ...run[k - 1], latex: run[k - 1].latex + "\\," + run[m].latex, end: run[m].end }, ...run.slice(m + 1)];
          k -= 1;
          continue;
        }
        return (balanced(run.slice(0, k), left, "unread"), balanced(run.slice(m), "unread", right));
      }
    }
    runs.push({ run, left, right });
  };
  // A word set tight against a run (θfor, 2eθ, gf(x)) may belong to it,
  // except after its closing bracket ((2x + 1)is).
  const edge = (k, side) => {
    const token = tokens[k];
    if (!token) return "stop";
    if (token.kind !== "word") return token.kind;
    const beside = tokens[side === "left" ? k + 1 : k - 1];
    return beside && beside.kind !== "space" && !(side === "right" && (beside.kind === "close" || beside.numbers)) ? "unread" : "word";
  };
  let begin = 0;
  tokens.forEach((token, k) => {
    if (!["word", "stop", "unread"].includes(token.kind)) return;
    balanced(tokens.slice(begin, k), edge(begin - 1, "left"), edge(k, "right"));
    begin = k + 1;
  });
  balanced(tokens.slice(begin), edge(begin - 1, "left"), "stop");
  // Products of symbols that stand with a script somewhere in the block.
  const scriptedProducts = new Set(runs.flatMap(({ run }) => run.flatMap((token, k) =>
    token.kind === "term" && token.symbol && !token.span && /^\p{L}{2,3}$/u.test(token.latex) && run[k + 1]?.kind === "script" ? [token.latex] : [])));
  for (let { run, left, right } of runs) {
    let a = 0, b = run.length;
    while (a < b && run[a].kind === "space") a++;
    while (b > a && run[b - 1].kind === "space") b--;
    // The "=" before an answer line or the bracket of a list ("A ∩ B = {")
    // is left to the text.
    if (b - a > 2 && run[b - 1].char === "=" && run[b - 2].kind === "space" && run.some((token) => /[∪∩]/u.test(token.char ?? ""))) {
      for (b -= 2; run[b - 1].kind === "space"; b--);
      right = "stop";
    }
    // So is the "=" that ends an answer's line after a function's value: "f⁻¹(x) =".
    else if (b - a > 2 && run[b - 1].char === "=" && right === "stop" && run[a].kind === "term" && run[a].head && tokens.at(-1) === run[b - 1]) {
      for (b -= 1; run[b - 1].kind === "space"; b--);
    }
    const body = run.slice(a, b), ink = body.filter((token) => token.kind !== "space");
    // It must start with a term, a bracket, a function or a sign before
    // one, end with a term, bracket or script, and set each script on
    // something; otherwise the expression runs on past what was read. A
    // sign set tight before the run leads it after punctuation, and after a
    // prose word when it is a minus or ± and an operator follows the run's
    // first term ("the vector −ai + 2j + 4k"); a dash there joins prose
    // unless a number and an inequality follow it ("satisfy –2 < x ⩽ 2"), and
    // a word holding symbols is maths the run cannot read (z² − 2piz − q).
    let before = tokens.indexOf(body[0]) - 1;
    while (tokens[before]?.kind === "space") before--;
    const leads = body[1] && body[1].kind !== "space" && ink[0].kind === "operator" &&
      ((left === "stop" && /^[+-]$/.test(ink[0].latex)) ||
        (left === "word" && (/^[−±-]$/.test(ink[0].char) || (ink[0].char === "–" && /^[\d.]+$/.test(ink[1].latex) && /[<≤⩽>≥⩾]/u.test(ink[2]?.char ?? ""))) &&
          ink.slice(2).some((token) => token.kind === "operator") &&
          !symbol.subarray(tokens[before].start, tokens[before].end).some(Boolean)));
    if (!ink.length || ["operator", "function"].includes(ink.at(-1).kind) || ink[0].kind === "script" ||
        (ink[0].kind === "operator" && !leads))
      continue;
    if (ink.some((token, k) => token.kind === "script" && !["term", "close", "function", "script"].includes(ink[k - 1]?.kind))) continue;
    // A symbol, or a letter set before its bracket, applied to a bracket set
    // tight after it (and its scripts) is a function's value and needs no
    // operator: f⁻¹(x), \mathrm{G}_{X}(t), \operatorname{Var}(X), cot(kπ); a symbol
    // must be in it somewhere.
    let open = 1;
    while (ink[open]?.kind === "script") open++;
    // (Functions composed after an inverse: g⁻¹f(x). Or in brackets under one: (gf)⁻¹(x).)
    const bracketed = ink[0].kind === "open" && ink[1]?.head && ink[2]?.kind === "close" && ink[3]?.kind === "script";
    if (bracketed) for (open = 3; ink[open]?.kind === "script"; open++);
    else while (ink[0].head && ink[open]?.kind === "term" && ink[open].head && ink[open].start === ink[open - 1].end)
      for (open++; ink[open]?.kind === "script"; open++);
    let depth = 0, shut = -1;
    for (let k = open; k < ink.length && shut < 0; k++)
      if (ink[k].kind === "open") depth++;
      else if (ink[k].kind === "close" && !--depth) shut = k;
    const applied = (bracketed || (ink[0].kind === "term" && (ink[0].symbol || ink[0].head) && (termSpan.test(ink[0].latex) || composed.test(ink[0].latex)) && !/^\d/.test(ink[0].latex)) ||
        ink[0].kind === "function") &&
      ink[open]?.kind === "open" && ink[open].start === ink[open - 1].end && shut === ink.length - 1 &&
      ink.slice(open + 1, shut).some((token) => token.kind === "term");
    // A root alone is maths by itself: a drawn one over an expression
    // (√1 + x²), or one over a number (√3, √3W).
    // So is a number before two or three italic letters, a product of
    // symbols and no unit (modulus of elasticity 5mg, read 5 × m × g).
    const product = ink.length === 2 && ink.every((token) => token.kind === "term" && !token.span) &&
      /^\d+(?:\.\d+)?$/.test(ink[0].latex) && ink[1].symbol && /^[A-Za-z]{2,3}$/.test(ink[1].latex);
    // So is a root ending terms set against it (6v√(v + 9), 2√3), with at
    // most one space, before the root (a list "√3   2   π" is no product).
    const rooted = ink.some((token) => token.root),
      spaces = body.filter((token) => token.kind === "space"),
      gapWidth = spaces.reduce((sum, space) => sum + space.end - space.start, 0),
      coefficient = ink.length > 1 && ink.at(-1).root && ink.slice(0, -1).every((token) => token.kind === "term" && !token.root) &&
        (!spaces.length || (body.at(-2) === spaces.at(-1) && spaces.every((space, k) => space === body[body.length - 1 - spaces.length + k]) &&
          (gapWidth === 1 ||
          // (Two spaces where a drawn sign stands in the room left for it: 7  √3.)
          (gapWidth === 2 && placed?.[ink.at(-1).start]?.glyph?.font === "drawn outline"))));
    // So is a logarithm with its base before its one term (\log _{Y}X).
    // (Or before its bracket: \log _{p}(XY).)
    const logged = ink[0].kind === "function" && Boolean(ink[0].span) && ((ink.length === 2 && ink[1].kind === "term") ||
      (ink[1]?.kind === "open" && shut === ink.length - 1 && ink.slice(2, -1).some((token) => token.kind === "term")));
    // So is a function's name before its one argument, a symbol with its
    // coefficient (sec x, lg p, 2 cos 3θ, ln tan ½x), or such functions side
    // by side (sec⁴x tan²x).
    const kinds = ink.map((token) => token.kind === "function" && !token.head ? "f" : token.kind === "script" ? "s"
      : token.kind !== "term" ? "-" : token.symbol ? "y" : /^[\d.]+$|^\\frac/.test(token.latex) ? "n" : "-").join("");
    // (Or a number, with its degree sign: tan 60°, ln 2.)
    const valued = /^n?(?:fs*)+ns*$/.test(kinds), named = valued || /^n?y?(?:(?:fs*)+n?ys*)+$/.test(kinds);
    // (The modulus of a vector: |AB| with its arrow.)
    const modulus = ink.length === 3 && ink[1].vector && ink[0].latex === "|" && ink[2].latex === "|";
    // So is one symbol with its scripts, where they hold a figure or a letter
    // (β⁻¹ beside α⁻¹, ar⁻¹; never the charge of "β⁻ decay").
    const powered = ink.length > 1 && ink[0].kind === "term" && (ink[0].symbol || ink[0].inverse) && !ink[0].span && ink.slice(1).every((token) => token.kind === "script" && /[\dA-Za-z]/.test(token.latex.replace(/\\[A-Za-z]+/g, "")));
    // So is a product with a script in it, set tight with no sign: 0.40A₀, (3a²c³)⁴, kv².
    const tight = body.every((token) => token.kind !== "space"),
      monomial = tight && ink.length > 2 && ink.some((token) => token.symbol) && ink.some((token) => token.kind === "script" && /[\dA-Za-z]/.test(token.latex.replace(/\\[A-Za-z]+/g, ""))) &&
        ink.every((token) => (token.kind === "term" && !token.span && !token.root && (token.symbol || /^[\d.]+$/.test(token.latex))) || token.kind === "script" || (["open", "close"].includes(token.kind) && "()".includes(token.latex)));
    // So is a product of symbols with a Greek letter among them (nπ), which no word holds,
    // and one that stands with a script elsewhere in the block (ar beside ar⁻¹).
    const lettered = ink.length === 1 && ink[0].kind === "term" && ink[0].symbol && !ink[0].span && /^\p{L}{2,3}$/u.test(ink[0].latex) &&
      ((/\p{Script=Greek}/u.test(ink[0].latex) && /[A-Za-z]/.test(ink[0].latex)) || scriptedProducts.has(ink[0].latex));
    const whole = applied || product || coefficient || logged || named || modulus || powered || monomial || lettered || (ink.length === 1 && ink[0].root);
    // (A built span may open with the relation: the "= ½" of tₙ₊₁ = ½e^{½tₙ}.)
    const related = ink.slice(1).some((token) => token.built && /^\s*=/.test(token.latex));
    // (Or f, g or h set before its bracket, of a number: gf(3), "gf(2) = 11".)
    const headed = ink[0].kind === "term" && ink[0].head && valueHead.test(ink[0].latex) && ink[1]?.kind === "open" && ink[1].start === ink[0].end;
    if ((!ink.some((token) => token.symbol) && !rooted && !valued && !headed && !(powered && ink[0].inverse) && !(applied && bracketed)) ||
        (!whole && !related && !ink.slice(1).some((token) => token.kind === "operator"))) continue;
    // A dash tight between letters joins words (the x-y plane), and a
    // hyphen tight after a letter a name (I-123), unless another operator
    // makes the run a formula.
    const hyphen = (k) => body[k].dash && /\p{L}$/u.test(body[k - 1]?.latex ?? "") &&
      (/^\p{L}/u.test(body[k + 1]?.latex ?? "") || (body[k].char === "-" && /^\d/.test(body[k + 1]?.latex ?? "")));
    if (!whole && !related && body.every((token, k) => token.kind !== "operator" || hyphen(k))) continue;
    // Two letters joined by a dash alone name a range or a pair (the x – y
    // plane, A–B).
    if (ink.length === 3 && ink[1].dash && [ink[0], ink[2]].every((token) => /^\p{L}$/u.test(token.latex))) continue;
    // Something unread touching it: the join is not certain.
    if (left === "unread" || right === "unread") continue;
    // A built-up span is joined to the run by a sign or relation beside it
    // (y = \frac{1}{3}x + 1, 5\frac{dx}{dt} = …) or in it ($y = \frac{9}{4}$x²
    // − 12x), not only set beside it. (A function's argument is: tan ½x,
    // cot(\frac{1}{14}k\pi).)
    const argued = (k) => {
      if (ink[--k]?.kind === "open") k--;
      while (ink[k]?.kind === "script") k--;
      return ink[k]?.kind === "function";
    };
    if (ink.some((token, k) => token.built && !token.joined && ink[k - 1]?.kind !== "operator" && ink[k + 1]?.kind !== "operator" && !argued(k))) continue;
    const start = body[0].start, end = body.at(-1).end,
      // A micro sign among its symbols is the Greek letter (µ(3i + j)).
      latex = ink.map((token) => token.latex).join("").trim().replace(/\u00b5/g, "\u03bc");
    if (!scriptsSound(latex)) continue;
    // Bounds: the run's glyphs where they occur once in the block, else
    // its symbols'.
    const wanted = Array.from(chars.slice(start, end).join("").replace(/\s/gu, ""), plain).join(""),
      ink2 = glyphs.filter((glyph) => glyph.c.trim()),
      flat = ink2.flatMap((glyph) => Array.from(glyph.c, (c) => [plain(c), glyph])),
      string = flat.map(([c]) => c).join(""),
      found = string.indexOf(wanted);
    // (A run with a root has its characters placed: √42 printed twice.)
    // (So has one symbol with scripts printed in another source line: f⁻¹.)
    const set = (rooted || powered) && placed ? placed.slice(start, end).filter((char) => char.c.trim()) : [];
    let own = found >= 0 && string.indexOf(wanted, found + 1) < 0 ? flat.slice(found, found + wanted.length).map(([, glyph]) => glyph)
      : set.length && set.every((char) => char.glyph) ? set.map((char) => char.glyph) : [];
    // (The figure of f⁻¹ may be a source line after the sentence, "f- exists.1":
    // the letter and sign where they occur once, then the raised figure beside the sign.)
    const scriptFigure = !own.length && powered && ink[0].inverse ? /^(\D+)(\d)$/.exec(wanted) : null;
    if (scriptFigure) {
      const at = string.indexOf(scriptFigure[1]), head = at >= 0 && string.indexOf(scriptFigure[1], at + 1) < 0 ? flat.slice(at, at + scriptFigure[1].length).map(([, glyph]) => glyph) : [],
        sign = head.at(-1), figure = sign && ink2.filter((glyph) => glyph.c === scriptFigure[2] && glyph.size <= sign.size * 1.05 && glyph.size < head[0].size * 0.85 &&
          glyph.bbox[0] >= sign.bbox[2] - 1 && glyph.bbox[0] - sign.bbox[2] < head[0].size * 0.5 && glyph.bbox[3] > sign.bbox[1] && glyph.bbox[1] < sign.bbox[3]);
      if (figure?.length === 1) own = [...head, figure[0]];
    }
    // A small number set as plain text is a piece of something built up (the
    // 9 of a stacked ⁹⁄₄ beside y =); one inside a span taken in is that
    // span's script (the 1 of u_{n+1}).
    const printed = [], scripted = [];
    for (let k = start; k < end; k++) {
      if (/\s/u.test(chars[k])) continue;
      printed.push(chars[k]);
      scripted.push(body.some((token) => token.span && token.start <= k && k < token.end));
    }
    // (Tall bars and brackets set no size: 16 pt bars round |2x + 10|.)
    const size = Math.max(0, ...own.filter((glyph) => !/^[|()[\]]$/.test(glyph.c)).map((glyph) => glyph.size));
    if (own.some((glyph, k) => !scripted[k] && glyph.size < size * 0.85 && /\d/.test(printed[k]))) continue;
    const boxes = own.length ? [...own.map((glyph) => glyph.bbox), ...body.filter((token) => token.built).map((token) => token.span.box).filter(Boolean)]
      : [...marks.filter((mark) => mark.start >= start && mark.end <= end), ...body.filter((token) => token.span).map((token) => token.span)]
        .map((item) => item.box).filter(Boolean);
    if (!boxes.length) continue;
    const font = own.at(-1) ?? marks.find((mark) => mark.start >= start && mark.end <= end) ?? body.find((token) => token.span)?.span;
    made.push({
      start, end, latex,
      box: union(boxes),
      font_family: font.font ?? font.font_family,
      font_size: own.length ? Math.max(...own.map((glyph) => glyph.size)) : font.font_size,
      bounds_evidence: "glyph_boxes",
      swallowed: spans.filter((span) => span.start >= start && span.end <= end),
    });
  }
  return made;
}
// Where what detect finds on each source line of a block falls in the
// block's stored text: {located: [{item, first, last}] by the stored text's
// printed characters, places: [character, index in the text]}, or
// {unplaced} with how many non-variable items could not be placed.
function locateLineItems(block, lines, raw, text, formulas, detect) {
  const found = [];
  let source = "", before = null;
  for (const id of block.lines) {
    if (!lines[id]) continue;
    // The source line before this one on the same printed row, if any.
    const here = lines[id].spans[0], last = before?.spans.at(-1),
      row = here && last && Math.abs(here.origin[1] - last.origin[1]) < 0.5 && before.bbox[2] <= lines[id].bbox[0] + 0.5 &&
        lines[id].bbox[0] - before.bbox[2] < here.size
        ? before.spans.map((span) => span.decoded_text ?? span.text).join("") : "";
    before = lines[id];
    for (const item of detect(lines[id], raw[id] ?? [], row)) {
      // A built-up expression already owns its scripts. Its reading order
      // need not match concatenated source lines (e.g. summation limits).
      if (!item.mark && formulas.get(block)?.some((span) => within(span.box, item.box))) continue;
      found.push({
        ...item,
        start: item.start + source.length,
        end: item.end + source.length,
        opens: item.start === 0 ? source.length : -1,
      });
    }
    source += lines[id].spans
      .map((span) => span.decoded_text ?? span.text)
      .join("")
      .replace(/\s/gu, "")
      .replace(/[–−]/g, "-");
  }
  if (!found.length) return { unplaced: 0 };
  // Match the stored text to its source exactly, ignoring only spacing and
  // scripts already converted to Unicode.
  const places = Array.from(text.get(block) ?? "")
    .map((char, index) => [plain(char), index])
    .filter(([char]) => char.trim());
  const stored = places.map(([char]) => char).join(""),
    at = source.indexOf(stored);
  if (!stored || (at >= 0 && source.indexOf(stored, at + 1) >= 0))
    return { unplaced: found.filter((item) => !item.variable && !item.mark).length };
  // Where structure rewrote part of the text (a stacked fraction set as π/4,
  // a display drawn from several source lines), each item is found by its
  // source neighbours instead: the shortest stretch around it that occurs
  // exactly once in the stored text, or failing that the stretch before or
  // after it. Its own characters must be unchanged.
  const occurs = (piece) => {
    const index = stored.indexOf(piece);
    return index >= 0 && stored.indexOf(piece, index + 1) < 0 ? index : index < 0 ? -1 : -2;
  };
  const locate = (item) => {
    // An item that opens a source line opens the stored text with the
    // character after it (the V_L of "V_L = ……", its dots dropped and a
    // value printed on them joined: "VL= 1.7"; the value may be an earlier
    // source line, "2.3" set above the dots of "l₀ = ……").
    if (item.opens === item.start && item.end < source.length && stored.startsWith(source.slice(item.start, item.end + 1))) return 0;
    for (const [left, right] of [[1, 1], [0, 1], [1, 0]])
      for (let size = 2; size <= 8; size++) {
        const from = item.start - size * left;
        if (from < 0 || item.end + size * right > source.length) break;
        const index = occurs(source.slice(from, item.end + size * right));
        if (index >= 0) return index + item.start - from;
        if (index === -1) break;
      }
    return -1;
  };
  let unplaced = 0;
  const located = [];
  for (const item of found) {
    const first = at >= 0 ? item.start - at : locate(item),
      last = first + item.end - item.start - 1;
    // A variable outside the stored text belongs to another block.
    if (first >= 0 && last < places.length) located.push({ item, first, last });
    else if (at < 0 && !item.variable && !item.mark) unplaced++;
  }
  return { located, places, unplaced, found, source };
}
// The symbols of a block's stored text: its italic letter runs (marks) and
// variables, and Greek letters.
function symbolMask(value, ranges) {
  const symbol = new Uint8Array(value.length);
  for (const [from, to] of ranges) symbol.fill(1, from, to);
  for (let i = 0; i < value.length; i++)
    if (/[\u0391-\u03a8\u03b1-\u03bb\u03bd-\u03c9]/u.test(value[i])) symbol[i] = 1;
  return symbol;
}
// Place what detect finds on each source line of a block into the block's
// stored text; returns how many non-variable items could not be placed.
function placeLineItems(block, lines, raw, text, formulas, detect) {
  const { located, places, unplaced } = locateLineItems(block, lines, raw, text, formulas, detect);
  if (!located) return unplaced;
  const placed = [], variables = new Set(), marks = [];
  for (const { item, first, last } of located) {
    if (item.mark) {
      // A letter inside a formula already set is that formula's (the
      // script X of \mathrm{G}_{X}(t)), not a sibling of the variables.
      const from = places[first][1], to = places[last][1] + 1;
      if (!formulas.get(block)?.some((span) => span.start <= from && to <= span.end)) marks.push([from, to]);
      continue;
    }
    const { variable, ...span } = item;
    // A variable's scripts already set as Unicode in the text (x², S₂).
    let end = places[last][1] + 1;
    if (variable)
      for (const [set, mark] of [[superscripts, "^"], [subscripts, "_"]]) {
        const run = Array.from(text.get(block).slice(end)).findIndex((char) => !set.includes(char)),
          length = run < 0 ? text.get(block).length - end : run;
        if (!length) continue;
        span.latex += mark + "{" + Array.from(text.get(block).slice(end, end + length), plain).join("") + "}";
        end += length;
      }
    placed.push({
      ...span,
      start: places[first][1],
      end,
    });
    if (variable) variables.add(placed.at(-1));
  }
  // Each source line is read alone, but one row may be printed as several
  // (a display between its words, a polynomial set in pieces). Read across
  // them in the stored text, a variable joined to a number, a function name
  // or another variable is a term of the expression there too and stays
  // plain like its siblings ("x − 2 is a factor", "2x − 5", "arg v").
  const value = text.get(block) ?? "",
    symbol = symbolMask(value, [...[...variables].map((span) => [span.start, span.end]), ...marks]);
  const labelled = (span) => /^[\s)]*\//.test(value.slice(span.end));
  // (A point's name before the bracket of its coordinates, the first a
  // formula already set, is no term of that formula: "B (π/4, 7)".)
  const built = formulas.get(block) ?? [],
    named = (span) => /^[A-Z]$/.test(value.slice(span.start, span.end)) &&
      built.some((other) => other.start > span.end && /^\s*\($/.test(value.slice(span.end, other.start)) && /^\s*,/.test(value.slice(other.end)));
  // (Nor is the vector an answer line asks for a product with its label: "Answer(b) FG =".)
  const answers = (span) => span.latex.startsWith("\\overrightarrow") && /Answer\s*(?:\([a-z]+\)\s*)+$/.test(value.slice(0, span.start));
  addSpans(formulas, block, placed.filter((span) => !variables.has(span) ||
    !((!answers(span) && joinedTerm(value, symbol, span.start - 1, -1, labelled(span))) || (!named(span) && joinedTerm(value, symbol, span.end, 1, labelled(span))))));
  return unplaced;
}

// Scripts in a table cell. Cells are plain strings, so the detector reads
// 4.87 × 10²⁴ as "4.87 × 1024" and C₂H₄ as "C H\n2 4". Here the cell's glyphs
// are set in rows on the baselines of its main-size text; a smaller glyph is a
// superscript when raised against the one row it overlaps, a subscript when
// lowered. Digit and sign scripts become Unicode scripts in the text (as
// scriptText does for prose), and notation is read from that text as in prose:
// chemistry (\ce), quantities with units (\pu), powers of ten, letter scripts
// (scriptClusters: R_{\text{f}}) and a mass number before an element
// (\ce{^{79}Br}). Null when the cell is set in one size; otherwise
// {text, formulas, sure}. sure only when every smaller glyph sits on one row,
// clearly raised or lowered and against a base, and every script the text
// cannot spell is inside a formula. `shift` (mark schemes) is the least
// baseline shift of a script as a share of the main size, in place of the
// larger of 1.1 pt and a tenth: a word processor lowers a subscript by less.
export function cellScripts(ids, lines, raw, { shift: least = null } = {}) {
  const unsure = { sure: false },
    glyphs = ids.flatMap((id) => (raw[id] ?? []).map((glyph, index) => ({ ...glyph, line: id, index }))),
    all = glyphs.filter((glyph) => glyph.c.trim() && glyph.size > 0);
  let ink = all;
  if (!ink.length) return null;
  const main = Math.max(...ink.map((glyph) => glyph.size));
  if (Math.min(...ink.map((glyph) => glyph.size)) >= 0.85 * main) return null;
  // The glyphs must spell the decoded lines (nothing read only on the page).
  const bare = (value) => value.replace(/\s+/g, "");
  if (ids.some((id) => bare((raw[id] ?? []).map((glyph) => glyph.c).join("")) !==
      bare(lines[id].spans.map((span) => span.decoded_text ?? span.text).join(""))))
    return unsure;
  // A nuclide with both its numbers (¹₀n, ²₁H) is one symbol of its row.
  const whole = [];
  for (const { group, text, latex } of nuclides(ink)) {
    const members = [...group], base = members.reduce((a, b) => (b.size > a.size ? b : a));
    if (!latex.startsWith("\\ce{^") || !members.every((glyph) => ink.includes(glyph))) continue;
    const box = members.map((glyph) => glyph.bbox);
    const symbol = { ...base, c: text, latex, origin: [Math.min(...members.map((glyph) => glyph.origin[0])), base.origin[1]],
      bbox: [Math.min(...box.map((b) => b[0])), base.bbox[1], Math.max(...box.map((b) => b[2])), base.bbox[3]] };
    ink = [...ink.filter((glyph) => !group.has(glyph)), symbol];
    whole.push(symbol);
  }
  const symbols = [];
  const rows = [];
  for (const glyph of ink.filter((g) => g.size >= 0.85 * main).sort((a, b) => a.origin[1] - b.origin[1])) {
    const row = rows.at(-1);
    if (row && glyph.origin[1] - row.y <= 0.25 * main) row.glyphs.push(glyph);
    else rows.push({ y: glyph.origin[1], glyphs: [glyph] });
  }
  for (const glyph of ink.filter((g) => g.size < 0.85 * main)) {
    const near = rows.filter((row) => row.y - glyph.origin[1] >= -0.55 * main && row.y - glyph.origin[1] <= 0.75 * main),
      shift = near.length === 1 ? near[0].y - glyph.origin[1] : 0;
    if (near.length !== 1 || Math.abs(shift) < (least ? least * main : Math.max(1.1, 0.1 * main)) || glyph.size < 0.45 * main) return unsure;
    glyph.script = shift > 0 ? "sup" : "sub";
    near[0].glyphs.push(glyph);
  }
  const texts = [];
  let letters = 0, prescripts = 0;
  const found = [];
  for (const row of rows) {
    const sorted = row.glyphs.sort((a, b) => a.origin[0] - b.origin[0]);
    // Each run of scripts has one kind and a base: the glyph before it, or for
    // a superscript the glyph after it (a mass number before its element).
    for (let start = 0; start < sorted.length; start++) {
      if (!sorted[start].script) continue;
      let end = start;
      while (end + 1 < sorted.length && sorted[end + 1].script) end++;
      const run = sorted.slice(start, end + 1),
        before = sorted[start - 1],
        after = sorted[end + 1];
      // (The standard-state sign may start a hair right of the label under it,
      // and be typed as a small o after H, G, S, E or U: it leads its run.)
      const state = run.findIndex((glyph) => glyph.script === "sup" && (glyph.c === "⦵" || (glyph.c === "o" && /^[HGSEU]$/.test(before?.c ?? ""))));
      if (state > 0 && run.slice(0, state).every((glyph) => glyph.script === "sub") && run[state].bbox[0] - run[0].bbox[0] < 0.3 * main) {
        const [sign] = run.splice(state, 1);
        sign.origin = [run[0].origin[0] - 0.01, sign.origin[1]];
        run.unshift(sign);
        sorted.splice(start, run.length, ...run);
      }
      // (The standard-state sign and the label under it are one symbol's scripts: ΔH⦵f.)
      const label = (run[0].c === "⦵" || (run[0].c === "o" && /^[HGSEU]$/.test(before?.c ?? ""))) && run[0].script === "sup" && run.length > 1 ? run.slice(1) : run;
      if (new Set(label.map((glyph) => glyph.script)).size > 1 || (label !== run && label[0].script !== "sub")) return unsure;
      if (!/^[\d+\-–−]+$/.test(run.map((glyph) => glyph.c).join("").trim())) letters++;
      if (before && run[0].bbox[0] - before.bbox[2] <= 0.3 * main) { /* base before */ }
      else if (run[0].script === "sup" && after && after.bbox[0] - run.at(-1).bbox[2] <= 0.3 * main) prescripts++;
      else return unsure;
      start = end;
    }
    // The row as one line of spans for the prose script readers.
    const spans = [];
    sorted.forEach((glyph, index) => {
      const previous = sorted[index - 1];
      if (previous) {
        const between = previous.line === glyph.line &&
          raw[glyph.line].slice(Math.min(previous.index, glyph.index) + 1, Math.max(previous.index, glyph.index))
            .some((other) => !other.c.trim());
        // A script sits against its base, whatever spacing the PDF put between.
        // (The standard-state sign is always its symbol's superscript, however far it is set: owner's ruling, 2026-12-28.)
        const attached = glyph.script && !previous.script && (glyph.bbox[0] - previous.bbox[2] <= 0.2 * main || (glyph.script === "sup" && glyph.c === "⦵"));
        if (!attached && (between || glyph.bbox[0] - previous.bbox[2] > 0.25 * main)) spans.at(-1).text += " ";
      }
      const kind = glyph.script ?? "main";
      if (spans.at(-1)?.kind === kind) spans.at(-1).text += glyph.c;
      else spans.push({ kind, text: glyph.c, size: kind === "main" ? main : glyph.size,
        // A script placed by a smaller shift is still one to the line readers.
        origin: [glyph.origin[0], kind === "main" ? row.y
          : least ? row.y + (kind === "sup" ? Math.min(glyph.origin[1] - row.y, -1.2) : Math.max(glyph.origin[1] - row.y, 1.2)) : glyph.origin[1]],
        flags: glyph.flags ?? 0 });
    });
    const line = { spans },
      value = scriptText(line),
      offset = Array.from(texts.join("\n")).length + (texts.length ? 1 : 0);
    let from = 0;
    for (const { c, latex } of sorted.filter((glyph) => whole.includes(glyph))) {
      const at = value.indexOf(c, from);
      if (at < 0) return unsure;
      symbols.push([offset + Array.from(value.slice(0, at)).length, offset + Array.from(value.slice(0, at) + c).length, latex]);
      from = at + c.length;
    }
    from = 0;
    for (const [printed, latex] of scriptClusters(line)) {
      const at = value.indexOf(printed, from);
      if (at < 0) continue;
      const start = offset + Array.from(value.slice(0, at)).length;
      found.push([start, start + Array.from(printed).length, latex, "letters"]);
      from = at + printed.length;
    }
    texts.push(value);
  }
  const text = texts.join("\n"),
    at = (index) => Array.from(text.slice(0, index)).length,
    formulas = [];
  const add = ([start, end, latex]) => {
    if (formulas.some(([a, b]) => a < end && start < b)) return false;
    formulas.push([start, end, latex]);
    return true;
  };
  symbols.forEach(add);
  let masses = 0;
  for (const match of text.matchAll(new RegExp("(?<![\\p{L}\\p{N}])[" + superscripts.slice(0, 10) + "]+([A-Z][a-z]?)(?:[" + superscripts.slice(0, 10) + "]*[⁺⁻])?(?![\\p{Ll}" + superscripts + "])", "gu")))
    if (isElement(match[1]) && add([at(match.index), at(match.index) + Array.from(match[0]).length, mhchem(match[0])])) masses++;
  chemicalSpans(text).forEach(add);
  const units = quantitySpans(text);
  units.forEach(add);
  for (const match of text.matchAll(quantity)) {
    const start = at(match.index), end = start + Array.from(match[0]).length;
    if (!units.some(([a, b]) => a < end && start < b))
      add([start, end, (match[1] ? match[1] + " \\times " : "") + "10" + power(match[2])]);
  }
  let covered = 0;
  for (const item of found)
    if (add(item) || formulas.some(([a, b]) => a <= item[0] && item[1] <= b)) covered++;
  formulas.sort((a, b) => a[0] - b[0]);
  return { text, formulas, sure: covered >= letters && masses >= prescripts && found.length >= letters };
}
// cellScripts for every cell of a table, from a matrix of the line ids of the
// cells set in more than one size (empty for the others):
// the cells' new text (null where unchanged), their runs (`cell_runs`, null
// where the text needs no formula; null overall when no cell does), and which
// cells are set in more than one size but could not be read with certainty.
export function tableScripts(cellLines, lines, raw) {
  let any = false;
  const read = cellLines.map((row) => row.map((ids) => (ids?.length ? cellScripts(ids, lines, raw) : null)));
  const runs = read.map((row) => row.map((cell) => {
    if (!cell?.sure || !cell.formulas.length) return null;
    any = true;
    return textRuns(cell.text, cell.formulas.map(([start, end, latex]) => ({ start, end, latex })));
  }));
  return {
    texts: read.map((row) => row.map((cell) => (cell?.sure ? cell.text : null))),
    runs: any ? runs : null,
    // Cells given lines are those the caller found in more than one size.
    unsure: read.map((row, i) => row.map((cell, j) => Boolean(cellLines[i][j]?.length && !cell?.sure))),
  };
}

// A raised or lowered figure is never left in text as a Unicode character
// (owner's ruling, 2026-12-28: "always use real maths expressions"): what no
// earlier rule set as a formula is set here, last, where it is one of
//  - a number to a power, with the number it multiplies: 0.5³, 4.0 × 10⁻³;
//  - a whole chemical formula, ion, electron or nuclide: CH₃, Mg²⁺, 2e⁻, ¹H;
//  - a unit with its power: m⁻¹;
//  - one to three letters with one script, upright or italic as printed:
//    x², mv², sp², S₁, β⁻.
// A pair of brackets round it and a stop after it stay text. Anything else
// (a script with nothing before it, a broken piece) is left as it is.
const RAISED = "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ", LOWERED = "₀₁₂₃₄₅₆₇₈₉₊₋", LEVEL = "0123456789+-n";
const levelled = (run, set) => Array.from(run, (c) => LEVEL[set.indexOf(c)]).join("");
export function plainScripts(value, glyphs, spans, box, notes = new Set()) {
  const chars = Array.from(value), found = [], taken = (a, b) => spans.some((span) => span.start < b && a < span.end);
  if (!chars.some((c) => RAISED.includes(c) || LOWERED.includes(c))) return found;
  // A span whose own glyphs are not known takes its block's box and font.
  const face = { font_family: glyphs.at(0)?.font ?? "", font_size: glyphs.at(0)?.size ?? 0 };
  const placed = alignGlyphs(value, glyphs, spans), chemistry = spans.some((span) => /\\ce\{/.test(span.latex));
  for (let a = 0; a < chars.length; a++) {
    if (!chars[a].trim()) continue;
    let b = a;
    while (b < chars.length && chars[b].trim()) b++;
    let from = a, to = b;
    a = b;
    while (to > from && /[.,;:?]/.test(chars[to - 1])) to--;
    while (to > from && /[→⟶⇌+=]/u.test(chars[from])) from++;
    while (to - from > 2 && ((chars[from] === "(" && chars[to - 1] === ")") || (chars[from] === "[" && chars[to - 1] === "]")) &&
        !/[()[\]]/.test(chars.slice(from + 1, to - 1).join(""))) { from++; to--; }
    const token = chars.slice(from, to).join("");
    if (!Array.from(token).some((c) => RAISED.includes(c) || LOWERED.includes(c)) || taken(from, to)) continue;
    const own = (placed ?? []).slice(from, to).flatMap(({ glyph }) => glyph ?? []);
    // A footnote's mark is not a power: a raised figure that opens a note on
    // the page (notes), one after a year, and one after an upright word of
    // two or three letters ("war²"), which only a unit or an orbital ("sp²")
    // carries as a power.
    const mark = /[¹²³⁴-⁹]+$/u.exec(token)?.[0];
    if (mark && (notes.has(mark) || /^(?:1[0-9]|20)\d\d[¹²³⁴-⁹]$/u.test(token))) continue;
    let latex = null;
    const power = /^([-−]?\d[\d.]*)([⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ]+)$/u.exec(token), scripted = /^(\p{L}{1,3})([⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ]+)$|^(\p{L}{1,4})([₀₁₂₃₄₅₆₇₈₉₊₋]+)$/u.exec(token)?.filter((part) => part !== undefined);
    if (power) {
      latex = power[1].replace("−", "-") + "^{" + levelled(power[2], RAISED) + "}";
      const lead = /(?<![\p{L}\p{N}.,])([-−]?\d[\d.]*) × $/u.exec(chars.slice(0, from).join(""));
      if (lead && !taken(from - Array.from(lead[0]).length, from)) {
        latex = lead[1].replace("−", "-") + " \\times " + latex;
        from -= Array.from(lead[0]).length;
      }
    } else if (chemicalFormula(token) && (!indexedElement(token) || chemistry)) latex = chemicalFormula(token);
    else if (unitOnly(token) && !own.some(isItalic)) latex = unitOnly(token);
    else if (scripted) {
      const base = (placed ?? []).slice(from, from + Array.from(scripted[1]).length).map(({ glyph }) => glyph), raised = RAISED.includes(Array.from(scripted[2])[0]),
        script = (raised ? "^{" : "_{") + levelled(scripted[2], raised ? RAISED : LOWERED) + "}";
      if (base.length && base.every(Boolean) ? base.every(isItalic) : scripted[1].length === 1) latex = scripted[1] + script;
      // (A Greek letter is set as it is; a bare sign after a small upright
      // letter is a piece of a script that broke off, left as text: "m⁻".)
      else if (/^[\u03b1-\u03c9]$/u.test(scripted[1])) latex = scripted[1] + script;
      else if (/^[⁺⁻]$/u.test(scripted[2]) && /^\p{Ll}+$/u.test(scripted[1])) latex = null;
      else if (base.length && base.every(Boolean) && (!raised || scripted[1].length === 1 || /^d?sp$/.test(scripted[1]))) latex = (base.every(isBold) ? "\\mathbf{" : "\\mathrm{") + scripted[1] + "}" + script;
    }
    if (!latex) continue;
    const seen = (placed ?? []).slice(from, to).flatMap(({ glyph }) => glyph ?? []);
    if (!seen.length && !box) continue;
    found.push(seen.length ? formulaSpan(from, to, latex, seen) : { start: from, end: to, latex, box, ...face, bounds_evidence: "glyph_boxes" });
    // A plain number listed before a power is one of the same list (owner's
    // ruling, 2026-12-28): "$0.5$, $0.5^{3}$ and $0.5^{5}$".
    for (let at = from; power;) {
      const listed = /(?<![\p{L}\p{N}.,])(\d[\d.]*)(?:, | and )$/u.exec(chars.slice(0, at).join(""));
      if (!listed) break;
      const start = at - Array.from(listed[0]).length, end = start + listed[1].length, glyphs = (placed ?? []).slice(start, end).flatMap(({ glyph }) => glyph ?? []);
      if (taken(start, end) || found.some((span) => span.start < end && start < span.end) || (!glyphs.length && !box)) break;
      found.push(glyphs.length ? formulaSpan(start, end, listed[1], glyphs) : { start, end, latex: listed[1], box, ...face, bounds_evidence: "glyph_boxes" });
      at = start;
    }
  }
  // (`plain`: the text says the same in Unicode figures, so a table's cell still reads right.)
  return found.map((span) => ({ ...span, plain: true }));
}
