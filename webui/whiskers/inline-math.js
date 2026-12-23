// Inline notation in written question text: nuclides, standard form, units with
// powers and scripted variables. Each block keeps its plain text; a formula span
// says how those characters are typeset.
import { union, within } from "./geometry.js";
import { nuclides, nuclearEquation } from "./nuclides.js";
import { superscripts, subscripts, scriptText, scriptClusters, standardState } from "./scripts.js";
import { chemicalSpans, isElement, mhchem } from "./chemistry.js";
import { textRuns, isItalic } from "./text-styles.js";
import { quantitySpans, unitOnly } from "./quantities.js";

// One spelling for scripts and for the dashes printed as minus signs.
const plain = (char) => {
  if (/[–−]/.test(char)) return "-";
  const index = Math.max(superscripts.indexOf(char), subscripts.indexOf(char));
  return index < 0 ? char : "0123456789+-"[index];
};
const italic = isItalic;
function letters(text, span) {
  if (span.flags & 16 || /bold/i.test(span.font ?? ""))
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
export function joinNuclides(page, raw, parts) {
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
  money = new RegExp("(?<![\\p{L}\\d.,])\\$\\s?" + number + "(?![\\d])", "gu"),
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
export function inlineQuantities(value, glyphs, spans = []) {
  // Chemistry first, so a formula is never read as a quantity or a variable;
  // but a unit is not a formula: "1.105 GeV", "in GeV c⁻²", not \ce{GeV}.
  const measured = quantitySpans(value),
    chemistry = chemicalSpans(value).filter(([a, b]) => !unitOnly(Array.from(value).slice(a, b).join("")) &&
      !measured.some(([c, d, latex]) => /^\\pu\{[-+]?\d/.test(latex) && c < a && b <= d));
  const matches = [
    ...[...value.matchAll(quantity)].map((match) => [
      match,
      (match[1] ? match[1] + " \\times " : "") + "10" + power(match[2]),
    ]),
    // A number with its unit is one \pu quantity (quantities.js).
    ...measured.map(([start, end, latex]) => {
      const index = Array.from(value).slice(0, start).join("").length;
      return [{ index, 0: Array.from(value).slice(start, end).join("") }, latex, true];
    }),
    ...[...value.matchAll(money)].map((match) => [match, "\\$" + match[1]]),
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
  return formulas.concat(matches.flatMap(([match, latex, isUnit]) => {
    const start = Array.from(value.slice(0, match.index)).length,
      end = start + Array.from(match[0]).length,
      own = chars.slice(start, end).flatMap(({ glyph }) => glyph ?? []);
    // Units are printed upright; an italic m or s is a variable. A lone bold
    // letter in text that is not bold names a matrix (A²), not a unit; a
    // bold unit after its number stays one (1944 km/h²). A match without
    // glyphs lies in an existing formula.
    const bold = (glyph) => /bold/i.test(glyph?.font ?? ""),
      around = [chars.slice(0, start).findLast(({ glyph }) => glyph)?.glyph, chars.slice(end).find(({ glyph }) => glyph)?.glyph]
        .filter(Boolean),
      letter = own.filter((glyph) => /[A-Za-z]/.test(glyph.c));
    if (!own.length || (isUnit && (own.some(isItalic) ||
        (letter.length === 1 && !own.some((glyph) => /\d/.test(glyph.c) && glyph.size >= letter[0].size * 0.85) &&
          bold(letter[0]) && around.length && !around.some(bold)))))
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
    const base = line.spans[index - 1],
      span = line.spans[index],
      script = spans[index].trimEnd();
    // A raised number on a bold capital is a matrix power (A², B⁴).
    const power = base && /^\d{1,2}$/.test(script) && /bold/i.test(base.font ?? "") && /(?<!\p{L})[A-Z]$/u.test(before);
    if (!base || !(power || /^[A-Za-z]{1,8}$/.test(script))) continue;
    const size = base.size,
      drop = (span.origin[1] - base.origin[1]) / size,
      gap = (span.bbox[0] - base.bbox[2]) / size;
    if (
      !(span.size >= size * 0.5 && span.size < size * 0.85) ||
      Math.abs(gap) > 0.15 ||
      Math.abs(drop) < 0.12 ||
      Math.abs(drop) > 0.6
    )
      continue;
    const symbol = before.match(/(?<!\p{L})[A-Za-z\u0391-\u03c9]$/u)?.[0],
      number =
        drop < 0 && !power ? spans[index - 1].match(/(?<![\d.])\d+$/)?.[0] : null;
    if (!symbol && !number) continue;
    if (power ? drop > 0 : drop < 0 && (!italic(span) || script.length > 1)) continue;
    const printed = symbol ?? number,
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
        (symbol ? letters(symbol, base) : number) +
        (drop > 0 ? "_" : "^") +
        "{" +
        (power ? script : letters(script, span)) +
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
    if (!previous || !texts[index].trim() || !standardState(span, before)) continue;
    let k = index - 1;
    while (k >= 0 && !texts[k].trim()) k--;
    const base = line.spans[k];
    if (!base) continue;
    const size = base.size,
      raise = (base.origin[1] - span.origin[1]) / size,
      padded = previous !== base || /\s$/.test(texts[k]);
    if (!(span.size >= size * 0.5 && span.size < size * 0.85) || raise < 0.12 || raise > 0.6 ||
        (padded ? span.bbox[0] > previous.bbox[2] - size * 0.02 : span.bbox[0] - base.bbox[2] > size * 0.15))
      continue;
    const symbol = before.trimEnd().match(/([Δ∆]?)([EHGSU])$/u),
      end = before.replace(/\s/gu, "").length,
      printed = symbol[0].length;
    const baseGlyphs = glyphs.filter((glyph) => glyph.c.trim() && Math.abs(glyph.origin[1] - base.origin[1]) < size * 0.05 &&
      glyph.origin[0] < span.origin[0]);
    // A lowered label after the sign or under it is its subscript, upright
    // as scriptClusters sets it: E⦵cell, ΔH⦵f.
    const label = line.spans[index + 1], drop = label && (label.origin[1] - base.origin[1]) / size,
      named = label && /^[A-Za-z0-9]{1,4}$/.test(texts[index + 1]) && label.size >= size * 0.5 && label.size < size * 0.85 &&
        drop >= 0.12 && drop <= 0.6 && label.bbox[0] >= span.bbox[0] - size * 0.05 && label.bbox[0] <= span.bbox[2] + size * 0.15;
    found.push({
      start: end - printed,
      end: end + texts[index].replace(/\s/gu, "").length + (named ? texts[index + 1].length : 0),
      latex: (symbol[1] ? "\\Delta " : "") + symbol[2] + "^{\\ominus}" + (named ? "_{\\text{" + texts[index + 1] + "}}" : ""),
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
    if (symbol.subarray(a, b + 1).includes(1)) return crossed;
    if (!functions.test(all.slice(a, b + 1))) return false;
    if (!ended && !labelled) return true;
    i = step > 0 ? b + 1 : a - 1;
  }
}
// A lone italic letter in prose is a variable: "the speed of the car is v",
// "at time t = 0", "the number density n of". Italic is the glyph's own
// evidence (an outline reading, else its font). Not a variable: an italic
// word or a letter beside one (emphasis), a bold letter, a letter touching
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
function italicVariables(line, glyphs) {
  const texts = line.spans.map((span) => span.decoded_text ?? span.text),
    ink = line.spans.filter((span, index) => texts[index].trim()),
    found = [];
  if (!ink.length) return found;
  const main = ink.reduce((a, b) => (b.size > a.size ? b : a)),
    bold = (span) => Boolean(span.flags & 16) || /bold/i.test(span.font ?? ""),
    word = (index) => index >= 0 && index < texts.length && italic(line.spans[index]) && /\p{L}{2,}/u.test(texts[index]),
    inside = (span) => (glyph) => glyph.bbox[0] >= span.bbox[0] - 0.5 && glyph.bbox[2] <= span.bbox[2] + 0.5 &&
      Math.abs(glyph.origin[1] - span.origin[1]) < span.size * 0.2;
  // Symbols that make an expression: italic letter runs (y, kx) and Greek
  // letters other than the unit signs Ω and μ.
  const all = texts.join(""), symbol = new Uint8Array(all.length);
  let offset = 0;
  texts.forEach((text, index) => {
    const span = line.spans[index], value = text.trim().replace(/[.,;:]$/, ""), at = offset + text.indexOf(value);
    offset += text.length;
    if (/^[A-Za-z]{1,3}$/.test(value) && !bold(span) && span.size >= main.size * 0.85) {
      const own = glyphs.filter((glyph) => /[A-Za-z]/.test(glyph.c) && inside(span)(glyph));
      if (italic(span) || (own.length && own.every(isItalic))) symbol.fill(1, at, at + value.length);
    }
    for (let i = 0; i < text.length; i++)
      if (/[\u0391-\u03a8\u03b1-\u03bb\u03bd-\u03c9]/u.test(text[i])) symbol[offset - text.length + i] = 1;
  });
  const joined = (from, step, labelled) => joinedTerm(all, symbol, from, step, labelled);
  let before = "";
  for (let index = 0; index < texts.length; before += texts[index++]) {
    // The letter, with the punctuation its italic run may hold ("R,").
    const span = line.spans[index], printed = texts[index].trim(), value = printed[0];
    if (!/^[A-Za-z][.,;:]?$/.test(printed) || bold(span) || span.size < main.size * 0.85) continue;
    const own = glyphs.filter((glyph) => glyph.c === value && inside(span)(glyph));
    if (own.length !== 1 || !isItalic(own[0])) continue;
    const previous = before + texts[index].match(/^\s*/)[0],
      after = texts[index].slice(previous.length - before.length + 1) + texts.slice(index + 1).join("");
    // Emphasis or a label: an italic word beside it, across spaces and the
    // brackets around the letter (the italic label "Answer(a)").
    const skip = (text) => !text.trim() || /^[()[\]]+$/.test(text);
    let k = index - 1;
    while (k >= 0 && skip(texts[k])) k--;
    let m = index + 1;
    while (m < texts.length && skip(texts[m])) m++;
    if (word(k) || word(m)) continue;
    // Scripts set against it: digits and signs, smaller, raised or lowered.
    let latex = value, scripts = "", last = index;
    for (let next = index + 1; printed.length === 1 && next < texts.length; next++) {
      const script = line.spans[next], piece = texts[next].trim();
      const shift = (span.origin[1] - script.origin[1]) / span.size;
      if (!/^[0-9+\-–−]+$/.test(piece) || /\s$/.test(texts[next - 1]) || script.size >= span.size * 0.85 ||
          Math.abs(shift) < 0.12 || Math.abs(shift) > 0.6 || script.bbox[0] - line.spans[next - 1].bbox[2] > span.size * 0.15)
        break;
      latex += (shift > 0 ? "^{" : "_{") + piece.replace(/[–−]/g, "-") + "}";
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
    if (!lead && /(?:[\p{L}\p{N}]|\p{L}['’ʼ′])$/u.test(previous)) continue;
    if (/\$$/.test(previous.slice(0, previous.length - lead.length))) continue;
    if (/^[aI]$/.test(value) && !scripts && !lead &&
        !/[=+×÷<>≤≥⩽⩾\/(\-–−]\s*$/.test(previous) && !/^\s*(?:[=+×÷<>≤≥⩽⩾\/)\-–−,.;:]|(?:and|or)\b)/.test(scripts ? tail : after))
      continue;
    const first = before.length + texts[index].match(/^\s*/)[0].length;
    // A quantity set over its unit keeps its variable inside a function: lg
    // (L / 10³⁰ W).
    const labelled = /^[\s)]*\//.test((scripts ? tail : after).slice(state.length));
    if (joined(first - lead.length - 1, -1, labelled) ||
        joined(first + 1 + texts.slice(index + 1, last + 1).join("").length + state.length, 1, labelled))
      continue;
    const end = before.replace(/\s/gu, "").length + 1 + scripts.length + (state ? 1 : 0);
    found.push({
      start: end - 1 - scripts.length - (state ? 1 : 0) - lead.length,
      end,
      latex: (lead ? (/[Δ∆]/.test(lead) ? "\\Delta " : lead === "δ" ? "\\delta " : lead) : "") + latex,
      box: union([...own.map((glyph) => glyph.bbox), ...line.spans.slice(index + 1, last + 1).map((piece) => piece.bbox)]),
      font_family: span.font,
      font_size: span.size,
      bounds_evidence: "glyph_boxes",
      variable: true,
    });
  }
  // Its symbols, by their places without spaces, so that the line's
  // neighbours can see them (placeLineItems).
  for (let i = 0, place = 0; i < all.length; i++) {
    if (symbol[i] && !symbol[i - 1]) found.push({ start: place, end: place, mark: true });
    if (!/\s/u.test(all[i])) {
      place++;
      if (symbol[i]) found.at(-1).end = place;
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
export function inlineNotation(blocks, lines, raw, text, formulas) {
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
      ),
    );
    unplaced += placeLineItems(block, lines, raw, text, formulas,
      (line, glyphs) => [...lineScripts(line, glyphs), ...standardStates(line, glyphs)]);
  }
  return unplaced;
}
// Lone italic variables, last: script runs and case fractions (scripts.js,
// written-math.js) claim their letters first (x^{\frac{1}{2}}, e^{2t}).
export function inlineVariables(blocks, lines, raw, text, formulas) {
  for (const block of blocks)
    if (block.kind === "text") placeLineItems(block, lines, raw, text, formulas, italicVariables);
}
// Place what detect finds on each source line of a block into the block's
// stored text; returns how many non-variable items could not be placed.
function placeLineItems(block, lines, raw, text, formulas, detect) {
  const found = [];
  let source = "";
  for (const id of block.lines) {
    if (!lines[id]) continue;
    for (const item of detect(lines[id], raw[id] ?? [])) {
      // A built-up expression already owns its scripts. Its reading order
      // need not match concatenated source lines (e.g. summation limits).
      if (item.box && formulas.get(block)?.some((span) => within(span.box, item.box))) continue;
      found.push({
        ...item,
        start: item.start + source.length,
        end: item.end + source.length,
      });
    }
    source += lines[id].spans
      .map((span) => span.decoded_text ?? span.text)
      .join("")
      .replace(/\s/gu, "")
      .replace(/[–−]/g, "-");
  }
  if (!found.length) return 0;
  // Match the stored text to its source exactly, ignoring only spacing and
  // scripts already converted to Unicode.
  const places = Array.from(text.get(block) ?? "")
    .map((char, index) => [plain(char), index])
    .filter(([char]) => char.trim());
  const stored = places.map(([char]) => char).join(""),
    at = source.indexOf(stored);
  if (!stored || (at >= 0 && source.indexOf(stored, at + 1) >= 0))
    return found.filter((item) => !item.variable && !item.mark).length;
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
    for (const [left, right] of [[1, 1], [0, 1], [1, 0]])
      for (let size = left && right ? 2 : 3; size <= 8; size++) {
        const from = item.start - size * left;
        if (from < 0 || item.end + size * right > source.length) break;
        const index = occurs(source.slice(from, item.end + size * right));
        if (index >= 0) return index + item.start - from;
        if (index === -1) break;
      }
    return -1;
  };
  let unplaced = 0;
  const placed = [], variables = new Set(), marks = [];
  for (const item of found) {
    const first = at >= 0 ? item.start - at : locate(item),
      last = first + item.end - item.start - 1;
    // A variable outside the stored text belongs to another block.
    if (first < 0 || last >= places.length) {
      if (at < 0 && !item.variable && !item.mark) unplaced++;
      continue;
    }
    if (item.mark) {
      marks.push([places[first][1], places[last][1] + 1]);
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
  const value = text.get(block) ?? "", symbol = new Uint8Array(value.length);
  for (const span of variables) symbol.fill(1, span.start, span.end);
  for (const [from, to] of marks) symbol.fill(1, from, to);
  for (let i = 0; i < value.length; i++)
    if (/[\u0391-\u03a8\u03b1-\u03bb\u03bd-\u03c9]/u.test(value[i])) symbol[i] = 1;
  const labelled = (span) => /^[\s)]*\//.test(value.slice(span.end));
  addSpans(formulas, block, placed.filter((span) => !variables.has(span) ||
    !(joinedTerm(value, symbol, span.start - 1, -1, labelled(span)) || joinedTerm(value, symbol, span.end, 1, labelled(span)))));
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
// cannot spell is inside a formula.
export function cellScripts(ids, lines, raw) {
  const unsure = { sure: false },
    glyphs = ids.flatMap((id) => (raw[id] ?? []).map((glyph, index) => ({ ...glyph, line: id, index }))),
    ink = glyphs.filter((glyph) => glyph.c.trim() && glyph.size > 0);
  if (!ink.length) return null;
  const main = Math.max(...ink.map((glyph) => glyph.size));
  if (Math.min(...ink.map((glyph) => glyph.size)) >= 0.85 * main) return null;
  // The glyphs must spell the decoded lines (nothing read only on the page).
  const bare = (value) => value.replace(/\s+/g, "");
  if (ids.some((id) => bare((raw[id] ?? []).map((glyph) => glyph.c).join("")) !==
      bare(lines[id].spans.map((span) => span.decoded_text ?? span.text).join(""))))
    return unsure;
  const rows = [];
  for (const glyph of ink.filter((g) => g.size >= 0.85 * main).sort((a, b) => a.origin[1] - b.origin[1])) {
    const row = rows.at(-1);
    if (row && glyph.origin[1] - row.y <= 0.25 * main) row.glyphs.push(glyph);
    else rows.push({ y: glyph.origin[1], glyphs: [glyph] });
  }
  for (const glyph of ink.filter((g) => g.size < 0.85 * main)) {
    const near = rows.filter((row) => row.y - glyph.origin[1] >= -0.55 * main && row.y - glyph.origin[1] <= 0.75 * main),
      shift = near.length === 1 ? near[0].y - glyph.origin[1] : 0;
    if (near.length !== 1 || Math.abs(shift) < Math.max(1.1, 0.1 * main) || glyph.size < 0.45 * main) return unsure;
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
      if (new Set(run.map((glyph) => glyph.script)).size > 1) return unsure;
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
        const attached = glyph.script && !previous.script && glyph.bbox[0] - previous.bbox[2] <= 0.2 * main;
        if (!attached && (between || glyph.bbox[0] - previous.bbox[2] > 0.25 * main)) spans.at(-1).text += " ";
      }
      const kind = glyph.script ?? "main";
      if (spans.at(-1)?.kind === kind) spans.at(-1).text += glyph.c;
      else spans.push({ kind, text: glyph.c, size: kind === "main" ? main : glyph.size,
        origin: [glyph.origin[0], kind === "main" ? row.y : glyph.origin[1]], flags: glyph.flags ?? 0 });
    });
    const line = { spans },
      value = scriptText(line),
      offset = Array.from(texts.join("\n")).length + (texts.length ? 1 : 0);
    let from = 0;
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
  let nuclides = 0;
  for (const match of text.matchAll(new RegExp("(?<![\\p{L}\\p{N}])[" + superscripts.slice(0, 10) + "]+([A-Z][a-z]?)(?:[" + superscripts.slice(0, 10) + "]*[⁺⁻])?(?![\\p{Ll}" + superscripts + "])", "gu")))
    if (isElement(match[1]) && add([at(match.index), at(match.index) + Array.from(match[0]).length, mhchem(match[0])])) nuclides++;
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
  return { text, formulas, sure: covered >= letters && nuclides >= prescripts && found.length >= letters };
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
