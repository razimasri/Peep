// Fraction and directly printed notation rules from cambridge_mcq_math.py,
// using provider-normalized anchors rather than reopening the PDF.
import { cellScripts } from "./inline-math.js";
import { chemicalSpans, isElement, mhchemSource } from "./chemistry.js";
import { quantitySpans, unitOnly } from "./quantities.js";
import { centre, gridRuleTest, union } from "./geometry.js";
import { barOffset, fractionLatex, withinBarSpan } from "./fractions.js";
import { rootLatex, rootOpening } from "./roots.js";
import { bracketSides, braceExtension, fencedLatex } from "./brackets.js";
import { nuclides, nuclearEquation } from "./nuclides.js";
import { isItalic, textRuns } from "./text-styles.js";
import { greekLatex } from "./greek.js";
import {
  blockGlyphs,
  glyphBox,
  mathBounds,
  formulaBlock,
} from "./math-glyphs.js";
import {
  scriptText,
  scriptFragments,
  scriptLatex,
  superscripts,
  subscripts,
  superscript,
  chemicalLatex,
  operatorLatex,
  scriptLineLatex,
  scriptClusters,
} from "./scripts.js";
const normalize = (line) =>
  line.spans
    .map((span) => span.decoded_text ?? span.text)
    .join("")
    .trim();
const width = (rule) => rule[2] - rule[0],
  height = (rule) => rule[3] - rule[1];
const boundsEvidence = (anchors) =>
  anchors.every((glyph) => glyph.ink_bbox) ? "glyph_ink" : "glyph_boxes";
function numericFraction(anchors, rule, baseline, size) {
  const digits = anchors.filter(
    (g) =>
      /^\d$/.test(g.c) &&
      g.size < 0.85 * size &&
      withinBarSpan(rule, g.bbox) &&
      Math.abs(g.origin[1] - baseline) <= 0.65 * size,
  );
  const upper = digits.filter((g) => g.origin[1] < rule[1]),
    lower = digits.filter((g) => g.origin[1] > rule[1]);
  return upper.length === 1 &&
    lower.length === 1 &&
    Math.abs(upper[0].origin[0] - lower[0].origin[0]) <= 1
    ? [upper[0], lower[0]]
    : null;
}
function* fractionChoices(layout, sources, rules) {
  const choices = new Map();
  for (const block of layout)
    if (block.choice && sources.get(block)?.length) {
      if (!choices.has(block.choice)) choices.set(block.choice, []);
      choices.get(block.choice).push([block, sources.get(block)]);
    }
  for (const [choice, items] of choices) {
    const anchors = items
        .flatMap(([, glyphs]) => glyphs)
        .filter((g) => g.c.trim()),
      operator = anchors.find((g) => g.c === "×");
    if (!operator) continue;
    const baseline = operator.origin[1],
      size = operator.size;
    if (anchors.some((g) => Math.abs(g.origin[1] - baseline) > 0.65 * size))
      continue;
    const bars = rules
      .filter(
        (rule) => 2 <= width(rule) && width(rule) <= size && height(rule) < 0.8,
      )
      .flatMap((rule) => {
        const pair = numericFraction(anchors, rule, baseline, size);
        return pair ? [[rule, pair]] : [];
      });
    if (bars.length !== 1) continue;
    const [bar, [top, bottom]] = bars[0];
    const expression = anchors
      .filter((g) => g !== bottom)
      .sort((a, b) => a.origin[0] - b.origin[0])
      .map((g) =>
        g === top
          ? g.c + "⁄" + bottom.c
          : /^\d$/.test(g.c) &&
              g.size < 0.85 * size &&
              g.origin[1] < baseline - 1
            ? superscript(g.c)
            : g.c,
      )
      .join("");
    // Upright words ("½ × force × extension") are prose around a fraction
    // (stackedFractions), not a product of variables.
    const ordered = anchors.filter((g) => g !== bottom).sort((a, b) => a.origin[0] - b.origin[0]),
      word = ordered.some((g, i) => /[A-Za-z]/.test(g.c) && /[A-Za-z]/.test(ordered[i + 1]?.c ?? "") &&
        !(slanted(g) && slanted(ordered[i + 1])));
    if (
      !/^[a-zA-Z\d⁄×()+\-²³]+$/.test(expression) ||
      !/[A-Za-z]/.test(expression) ||
      word
    )
      continue;
    const text = expression.replaceAll("×", " × "),
      latex = operatorLatex(scriptLatex(expression, superscripts, "^")).replace(
        /(\d)⁄(\d)/g,
        (_, a, b) => fractionLatex(a, b),
      );
    yield [
      items.map(([block]) => block),
      formulaBlock(
        choice,
        items.flatMap(([block]) => block.lines),
        anchors,
        text,
        latex,
        [bar],
      ),
    ];
  }
}
function* standaloneFractions(layout, sources, rules) {
  const choices = new Map();
  for (const block of layout) {
    const glyphs = (sources.get(block) ?? []).filter((g) => g.c.trim());
    if (!block.choice || !glyphs.length) continue;
    if (!choices.has(block.choice)) choices.set(block.choice, []);
    choices.get(block.choice).push([block, glyphs]);
  }
  for (const [choice, items] of choices) {
    if (items.length !== 2) continue;
    const [[top, numerator], [bottom, denominator]] = [...items].sort(
      ([a], [b]) => centre(a.box)[1] - centre(b.box)[1],
    );
    // A drawn radical reads "√2": a root of one letter or number.
    const a = numerator.map((g) => g.c).join(""),
      b = denominator.map((g) => g.c).join(""),
      part = /^√?(?:[A-Za-z]|\d+)$/,
      latex = (value) => (value.startsWith("√") ? rootLatex(value.slice(1)) : value);
    if (!part.test(a) || !part.test(b))
      continue;
    const size = Math.max(...[...numerator, ...denominator].map((g) => g.size)),
      upper = Math.max(...numerator.map((g) => g.origin[1])),
      lower = Math.min(...denominator.map((g) => g.origin[1]));
    if (lower - upper <= 0 || lower - upper > 2 * size) continue;
    const bars = rules.filter(
      (rule) =>
        width(rule) > 0 &&
        width(rule) <= 3 * size &&
        height(rule) < 0.8 &&
        upper < rule[1] &&
        rule[1] < lower &&
        [numerator, denominator].every(
          (group) => withinBarSpan(rule, glyphBox(group), 1),
        ),
    );
    if (bars.length !== 1) continue;
    yield [
      [top, bottom],
      formulaBlock(
        choice,
        [...top.lines, ...bottom.lines],
        [...numerator, ...denominator],
        a + "/" + b,
        fractionLatex(latex(a), latex(b)),
        [bars[0]],
      ),
    ];
  }
}
// A stacked fraction whose parts are several glyphs or blocks ("V_out over
// V_in", "1 over (n − 1)"), alone in a choice or between prose pieces on the
// bar's row: "Which expression gives the ratio of V_out/V_in ?".
// Units are printed upright: a "quantity" whose unit letters are italic is a
// coefficient and a variable (2g is twice g, not 2 grams), as on the written
// route (inline-math.js). Fonts without italic evidence keep the quantity.
// An italic symbol before a slash is the quantity of "V / m³", whose unit
// alone stays \pu. A number and its unit share one size: a smaller number
// before letters is a fraction's numerator (3 over 2 before kT), not a quantity.
function uprightQuantities(text, glyphs) {
  const chars = Array.from(text);
  return quantitySpans(text).flatMap((quantity) => {
    const [start, end] = quantity;
    let italic, own;
    try {
      own = rowFragment(glyphs, chars.slice(start, end).join(""), text, start);
      italic = own.some((glyph) => /\p{L}/u.test(glyph.c) && isItalic(glyph));
    } catch {
      return [quantity];
    }
    const digit = own.findIndex((glyph) => /\d/.test(glyph.c)),
      letter = own.findIndex((glyph) => /\p{L}/u.test(glyph.c));
    if (digit >= 0 && digit < letter && own[digit].size < 0.85 * own[letter].size) return [];
    if (!italic) return [quantity];
    const slash = chars.slice(start, end).join("").match(/^(.*\/\s*)(.+)$/u),
      unit = slash && unitOnly(slash[2]);
    return unit ? [[start + Array.from(slash[1]).length, end, unit]] : [];
  });
}
// Formulas, then quantities. A formula lying inside a quantity's unit is that
// unit ("3.0 GeV" is not Ge and V).
function unitFormulas(text, glyphs) {
  const units = uprightQuantities(text, glyphs);
  return [
    ...chemicalSpans(text).filter(([a, b]) => !units.some(([c, d, latex]) => /^\\pu\{[-+]?\d/.test(latex) && c < a && b <= d)),
    ...units,
  ];
}
// A choice's own letter is never part of its content. The layout reads the
// letter line as the bare label: Cambridge prints "A"; a board's option stage
// reads its "A." as "A" (boards/ib/mcq.js optionLines), although the page
// glyphs still hold the full stop.
const choiceLetter = (block, lines) =>
  Boolean(block.choice) && block.lines.length === 1 &&
  lines[block.lines[0]]?.text.trim() === block.choice;
// A part in printed order, glyph by glyph: MuPDF can run "m u" into one
// span whose box covers the bracket printed between them, m(u − v). Each
// glyph keeps its span's decoded reading; a span whose glyphs cannot be
// matched to its text stays whole.
const piecesOf = (lines, raw, id) => {
  const spans = lines[id].spans,
    // Span boxes overlap their neighbours': a glyph belongs to the last span
    // of its font starting at or before it.
    owner = (g) => spans
      .filter((span) => span.font === g.font &&
        g.origin[0] >= span.bbox[0] - 0.1 && g.origin[0] <= span.bbox[2] + 0.1 &&
        g.origin[1] >= span.bbox[1] && g.origin[1] <= span.bbox[3] + 0.1)
      .reduce((best, span) => (!best || span.bbox[0] > best.bbox[0] ? span : best), null),
    owners = new Map((raw[id] ?? []).map((g) => [g, owner(g)]));
  return spans.flatMap((span) => {
    const text = Array.from(span.decoded_text ?? span.text),
      glyphs = (raw[id] ?? []).filter((g) => owners.get(g) === span);
    if (glyphs.length === text.length && (glyphs.length > 1 || glyphs[0]?.radical))
      return glyphs.map((g, i) => ({ ...span, text: text[i], decoded_text: undefined, origin: g.origin, bbox: g.bbox, from: span, radical: g.radical }));
    // A script opening with a space that has no glyph of its own (the raised
    // " 3" after a drawn "−") is its inked glyphs, placed by the first.
    const first = glyphs.find((g) => g.c.trim()),
      full = Math.max(0, ...spans.filter((other) => (other.decoded_text ?? other.text).trim()).map((other) => other.size));
    return /^\s/.test(text.join("")) && first && first.bbox[0] > span.bbox[0] && span.size < full * 0.85 &&
        glyphs.filter((g) => g.c.trim()).length === text.join("").trim().length
      ? [{ ...span, text: text.join("").trimStart(), decoded_text: undefined, origin: first.origin, bbox: [first.bbox[0], ...span.bbox.slice(1)] }]
      : [span];
  });
};
// A blank glyph filled by another line's glyph (the "." printed into the
// space of "8 31", a MathType number set as two text objects) is that
// glyph's place: the blank is dropped. Only a full-size decimal point fills
// a blank; a bracket or letter printed over one keeps its space (m (u − v)).
const placeholders = (pieces) => pieces.filter((piece) => (piece.decoded_text ?? piece.text).trim() ||
  !pieces.some((other) => other.line !== piece.line && /^[.,·]$/.test((other.decoded_text ?? other.text).trim()) &&
    other.size >= piece.size * 0.85 && Math.abs(other.origin[1] - piece.origin[1]) <= piece.size * 0.3 &&
    Math.min(other.bbox[2], piece.bbox[2]) - Math.max(other.bbox[0], piece.bbox[0]) >= (piece.bbox[2] - piece.bbox[0]) * 0.5));
// A drawn radical (radicals.js) covers the glyphs marked radical after it:
// placeholders around them become \sqrt{…} once the part is LaTeX.
// A space inside the radicand ("2gx sin θ") does not end it.
const roots = (spans) => spans.map((span, i) => {
  const next = spans.slice(i + 1).find((other) => (other.decoded_text ?? other.text).trim());
  if (span.text === "√" && span.font === "drawn outline")
    return next?.radical ? { ...span, text: "\uE000" } : span;
  return span.radical && !next?.radical ? { ...span, text: span.text + "\uE001" } : span;
});
// Neighbouring pieces of one span join again (the script "esc" of v_esc).
const rejoin = (spans) => spans.reduce((out, span) => {
  const last = out.at(-1);
  if (last && span.from && last.from === span.from && Boolean(last.radical) === Boolean(span.radical) &&
      // A raised figure after a blank on the line ("V ²") keeps its own height.
      (last.text.trim() || Math.abs(last.origin[1] - span.origin[1]) <= 0.1 * span.size))
    out[out.length - 1] = { ...last, text: last.text + span.text, bbox: union([last.bbox, span.bbox]) };
  else out.push(span);
  return out;
}, []);
// Pieces of a part printed as separate lines on one baseline, at one size:
// upright letters (or digits) with a gap of at least 0.15 em between them,
// neither bringing its own space, are words (numbers) apart ("total" |
// "energy " | "input"); pieces in one style with no such gap are one run (the "–" and
// "6" of a raised ⁻⁶).
const spaced = (spans) => spans.reduce((out, span) => {
  const previous = out.at(-1);
  if (!previous || previous.line === span.line) return [...out, span];
  const size = Math.min(previous.size, span.size),
    before = previous.decoded_text ?? previous.text, after = span.decoded_text ?? span.text,
    level = Math.max(previous.size, span.size) * 0.85 <= size && Math.abs(previous.origin[1] - span.origin[1]) <= size * 0.3,
    gap = span.bbox[0] - previous.bbox[2];
  if (level && gap < size * 0.15 && previous.font === span.font && previous.size === span.size && previous.flags === span.flags &&
      Boolean(previous.radical) === Boolean(span.radical) && before.trim() && after.trim())
    out[out.length - 1] = { ...previous, text: before + after, decoded_text: undefined, bbox: union([previous.bbox, span.bbox]) };
  else if (level && gap >= size * 0.15 && ((/\p{L}$/u.test(before) && /^\p{L}/u.test(after) && ![previous, span].some((piece) => slanted(piece) || piece.flags & 2)) ||
      (/\d$/.test(before) && /^\d/.test(after))))
    out.splice(-1, 1, { ...previous, text: before + " ", decoded_text: undefined }, span);
  else out.push(span);
  return out;
}, []);
function partReading(blocks, lines, raw) {
  const spans = spaced(rejoin(placeholders(blocks.flatMap((block) => block.lines.flatMap((id) => piecesOf(lines, raw, id).map((span) => ({ ...span, line: id }))))).sort((a, b) => a.bbox[0] - b.bbox[0]))),
    text = spans.map((span) => span.decoded_text ?? span.text).join("").replace(/\s+/g, " ").trim(),
    marked = roots(spans),
    plain = marked.map((span) => span.decoded_text ?? span.text).join("").replace(/\s+/g, " ").trim(),
    latex = scriptLineLatex({ spans: marked }, { numbers: true }) ?? operatorLatex(plain).replace(/\s+/g, " ");
  // Neighbouring scripts of one kind in different fonts (a drawn "−" then
  // "3") are one script: 10^{-3}, never the invalid 10^{-}^{3}.
  let joined = latex;
  for (let previous; previous !== joined; ) {
    previous = joined;
    joined = joined.replace(/([\^_])\{([^{}]*)\}\s*\1\{([^{}]*)\}/g, (_, mark, a, b) => mark + "{" + a + b + "}");
  }
  // An abbreviation is a word, its full stops part of it: \text{p.d.}.
  joined = joined.replace(/(?<![A-Za-z\\])(?:[A-Za-z]\.){2,}/g, "\\text{$&}").replace(/\}\((?=\\text)/g, "}\\ (");
  return { text, latex: joined.replace(/\uE000/g, rootOpening("√")).replace(/\uE001/g, "}") };
}
// The extension can occur on either side, but alone identifies neither.
const openingSides = bracketSides.filter((_, index) => index % 2 === 0);
const closingSides = bracketSides.filter((_, index) => index % 2 === 1);
const openingPieces = openingSides.map(side => side.pieces).join("") + braceExtension;
const closingPieces = closingSides.map(side => side.pieces).join("") + braceExtension;

function* stackedFractions(layout, sources, rules, lines, raw, fills = []) {
  const used = new Set();
  const glyphsOf = (block) => sources.get(block) ?? blockGlyphs(block, lines, raw, true);
  const free = (block) => !used.has(block) && block.kind === "text" && !block.owner && glyphsOf(block).length;
  const part = (blocks) => partReading(blocks, lines, raw);
  // Word ends the row with a blank that can belong to the denominator's line
  // and stretches its box up to the row: such a line is placed by its ink.
  const boxes = new Map(), boxOf = (block) => {
    if (!boxes.has(block)) {
      const glyphs = glyphsOf(block), ink = glyphs.filter((g) => g.c.trim());
      boxes.set(block, ink.length && glyphs.some((g) => !g.c.trim() && ink.every((other) => Math.abs(other.origin[1] - g.origin[1]) > 0.4 * other.size))
        ? union(ink.map((g) => g.bbox)) : block.box);
    }
    return boxes.get(block);
  };
  for (const rule of rules) {
    // A wider bar is a ratio of words only when both parts are centred on
    // it and span most of it.
    if (width(rule) < 2 || width(rule) > 400 || height(rule) >= 0.8) continue;
    const near = (block, side) => {
      const box = boxOf(block), h = height(box);
      return withinBarSpan(rule, box, 1) &&
        (side === "up"
          ? box[3] <= rule[1] + 1 && rule[1] - box[3] <= h * 0.8
          : box[1] >= rule[3] - 1 && box[1] - rule[3] <= h * 0.8);
    };
    // A part takes the blocks touching it on its row (a lowered "in" of V_in).
    const grow = (found) => {
      for (let added = true; added; ) {
        added = false;
        for (const block of layout)
          if (free(block) && !found.includes(block) && found.some((other) => {
            const a = boxOf(other), b = boxOf(block), h = Math.min(height(a), height(b));
            return Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > h * 0.3 &&
              Math.max(b[0] - a[2], a[0] - b[2]) <= h * 0.3 &&
              withinBarSpan(rule, b, 1);
          })) {
            found.push(block);
            added = true;
          }
      }
      return found;
    };
    const upper = grow(layout.filter((block) => free(block) && near(block, "up"))),
      lower = grow(layout.filter((block) => free(block) && near(block, "down") && !upper.includes(block)));
    if (upper.some((block) => lower.includes(block))) continue;
    if (!upper.length || !lower.length) continue;
    // The wider part spans most of a wide bar; the other may be narrower,
    // centred under it ("useful energy output + wasted energy output" over
    // "total energy input").
    const centred = (found) => barOffset(rule, union(found.map(boxOf))) <= width(rule) * 0.1,
      spanned = Math.max(...[upper, lower].map((found) => width(union(found.map(boxOf)))));
    if (width(rule) > 80 && !(centred(upper) && centred(lower) && spanned >= width(rule) * 0.6)) continue;
    const choice = upper[0].choice ?? null;
    if ([...upper, ...lower].some((block) => (block.choice ?? null) !== choice)) continue;
    // A part with an unread glyph-sized shape among its pieces (the thin
    // filled minus of 10⁻³) would lose it: not read.
    if ([upper, lower].some((found) => {
      const box = union(found.map(boxOf)), line = Math.max(...found.map((block) => height(block.box)));
      return fills.some((fill) => fill[0] < box[2] && fill[2] > box[0] && fill[1] < box[3] && fill[3] > box[1] &&
        fill[2] - fill[0] <= line && fill[3] - fill[1] <= line);
    }))
      continue;
    const top = part(upper), bottom = part(lower);
    // A decimal point between digits belongs to its number (9.8, 3.3 × 10⁻⁶).
    // Numbers apart with nothing read between them ("6400  1000", an operator
    // drawn as a shape) are not one part; digit groups ("10 044") are. So do
    // the full stops of an abbreviation ("p.d.", "e.m.f.").
    if (!top.text || !bottom.text || !/^[\p{L}\d()+\-−–×√∆ ]+$/u.test((top.text + " " + bottom.text).replace(/(?<=\d)\.(?=\d)/g, "").replace(/(?<!\p{L})(?:\p{L}\.){2,}/gu, "")) ||
        [top.text, bottom.text].some((value) => /\d\s+\d/.test(value.replace(/(?<![\d.])\d{1,3}(?: \d{3})+(?!\d)/g, "N"))))
      continue;
    // A bracket drawn in pieces around the fraction (⎛ ⎜ ⎝ … ⎞ ⎟ ⎠) wraps it,
    // with the script on its closing piece: \left(\frac{\Delta R}{R}\right)^{3}.
    const core = union([...upper, ...lower].map((block) => block.box).concat([rule])),
      size = Math.max(...[...upper, ...lower].flatMap(glyphsOf).map((g) => g.size)),
      plain = (block) => glyphsOf(block).map((g) => g.c).join("").replace(/\s+/g, ""),
      pieces = (set, side) => layout.filter((block) =>
        free(block) && !upper.includes(block) && !lower.includes(block) &&
        (block.choice ?? null) === choice && plain(block) && [...plain(block)].every((c) => set.includes(c)) &&
        block.box[1] >= core[1] - size && block.box[3] <= core[3] + size &&
        (side < 0
          ? block.box[2] <= core[0] + 1 && core[0] - block.box[2] <= size
          : block.box[0] >= core[2] - 1 && block.box[0] - core[2] <= size)),
      opening = pieces(openingPieces, -1),
      closing = pieces(closingPieces, 1),
      fenced = opening.length > 0 && closing.length > 0,
      shut = fenced && union(closing.map((block) => block.box)),
      script = fenced && layout.find((block) =>
        free(block) && ![...upper, ...lower, ...opening, ...closing].includes(block) &&
        (block.choice ?? null) === choice &&
        glyphsOf(block).every((g) => !g.c.trim() || g.size < size * 0.85) &&
        block.box[0] >= shut[2] - 1 && block.box[0] - shut[2] <= 3 &&
        shut[1] - 2 <= block.box[3] && block.box[3] <= (shut[1] + shut[3]) / 2 &&
        /^[\dA-Za-z+\-−]+$/.test(plain(block))),
      delimiter = (blocks, sets) => {
        const chars = blocks.map(plain).join("");
        return sets.find(({ pieces }) => [...pieces].some((c) => chars.includes(c)))?.char ?? null;
      },
      // A radical sign over the whole fraction, on a line of its own (radicals.js).
      sign = layout.find((block) =>
        free(block) && !upper.includes(block) && !lower.includes(block) &&
        (block.choice ?? null) === choice && plain(block) === "√" &&
        glyphsOf(block).some((g) => g.font === "drawn outline") &&
        block.box[2] <= core[0] + 1 && core[0] - block.box[2] <= size &&
        block.box[1] <= core[1] + size * 0.5 && block.box[3] >= core[3] - size * 0.5),
      open = fenced && delimiter(opening, openingSides),
      close = fenced && delimiter(closing, closingSides);
    // Prose on the bar's row joins either side of the fraction.
    const parts = [...upper, ...lower, ...(open && close ? [...opening, ...closing, ...(script ? [script] : [])] : []), ...(sign ? [sign] : [])],
      // A row block's box can reach a part's first glyph (the Δ of 4π ΔR).
      key = (g) => g.c + "@" + g.origin.map((v) => v.toFixed(1)).join(","),
      own = new Set(parts.flatMap(glyphsOf).map(key)),
      inkRight = (block) => Math.max(block.box[0], ...glyphsOf(block).filter((g) => g.c.trim() && !own.has(key(g))).map((g) => g.bbox[2])),
      box = union([...parts.map((block) => block.box), rule]),
      row = (block) =>
        free(block) && !parts.includes(block) && (block.choice ?? null) === choice &&
        !choiceLetter(block, lines) &&
        block.box[1] < rule[1] && rule[1] < block.box[3],
      words = (block) => glyphsOf(block).filter((g) => !own.has(key(g))).map((g) => g.c).join("").trim(),
      // Single letters, numbers and operators either side ("R =") make the
      // whole row one equation: R = \frac{I}{V}. A letter's scripts (the p
      // of Np, the 1 of V₁) are read with it, as in the parts.
      scripted = (block) => glyphsOf(block).some((g) => g.c.trim() && g.size < size * 0.85) &&
        !glyphsOf(block).some((g) => own.has(key(g))),
      symbol = (block) => glyphsOf(block).filter((g) => !own.has(key(g)) && !(scripted(block) && g.size < size * 0.85)).map((g) => g.c).join("").trim(),
      // A change Δ before its letter is one symbol (ΔH =).
      // Italic letters set together are a product of variables (mgh, mv).
      symbolTest = (block) => !block || /^(?:[Δ∆δ]?[A-Za-z\u0370-\u03ff](?![A-Za-z\u0370-\u03ff])|[\d.\s=+\-−–×])+$/u.test(symbol(block)) ||
        (/^[A-Za-z\d.\s=+\-−–×]+$/.test(symbol(block)) && /[A-Za-z]/.test(symbol(block)) &&
          glyphsOf(block).filter((g) => !own.has(key(g)) && /[A-Za-z]/.test(g.c) && !(scripted(block) && g.size < size * 0.85)).every(slanted)),
      // The nearest piece on the left; symbols and operators set as pieces
      // of their own ("g" | "=" before 4π²l over t²) join it while all are symbolic.
      // Bracket pieces (fences, read elsewhere) are passed over.
      nearest = (edge) => layout.filter((block) => row(block) && inkRight(block) <= edge + 1 && edge - inkRight(block) <= height(block.box) * 1.5 &&
          !/^[\u239b-\u23ad\uf0e5-\uf0fe\uf8e5-\uf8fe\s]*$/u.test(words(block)))
        .reduce((a, b) => (!a || inkRight(b) > inkRight(a) ? b : a), null),
      chain = [];
    for (let next = nearest(box[0]); next && !chain.includes(next); next = nearest(next.box[0])) {
      if (chain.length && !(symbolTest(next) && chain.every(symbolTest))) break;
      chain.unshift(next);
    }
    const left = chain.length > 1
        ? { kind: "text", box: union(chain.map((block) => block.box)), lines: chain.flatMap((block) => block.lines), choice, owner: null }
        : chain[0],
      next = layout.find((block) => row(block) && block.box[0] >= box[2] - 1 && block.box[0] - box[2] <= height(block.box) * 1.5),
      // A raised script printed against the end of the piece after the
      // fraction is that piece's (½ mv²).
      power = next && layout.find((block) => free(block) && !parts.includes(block) && block !== next &&
        (block.choice ?? null) === choice && !choiceLetter(block, lines) &&
        glyphsOf(block).every((g) => !g.c.trim() || g.size < size * 0.85) &&
        Math.abs(block.box[0] - inkRight(next)) <= size * 0.3 &&
        block.box[1] < next.box[1] + height(next.box) * 0.5 && block.box[3] < next.box[3] - size * 0.15 && block.box[3] > next.box[1]),
      right = power
        ? { kind: "text", box: union([next.box, power.box]), lines: [...next.lines, ...power.lines], choice, owner: null }
        : next;
    const wrap = open && close,
      bracketed = wrap
        ? open + top.text + "/" + bottom.text + close + (script ? superscript(plain(script)) : "")
        : top.text + "/" + bottom.text,
      fraction = sign ? "√(" + bracketed + ")" : bracketed,
      symbolic = [left, right].every(symbolTest),
      // Prose either side keeps its scripts, for its quantities:
      // Density ($\pu{g cm-3}$) = 10.044/3.70.
      prose = (block) => symbolic || glyphsOf(block).some((g) => own.has(key(g)))
        ? words(block)
        : block.lines.map((id) => scriptText(lines[id]).trim()).join(" "),
      before = left ? chain.map(prose).join(" ") + " " : "",
      after = right ? (/^[.,;:?!]/.test(words(right)) ? "" : " ") + prose(right) : "",
      text = before + fraction + after,
      start = Array.from(before).length,
      members = [...chain, ...parts, ...(power ? [next, power] : [right])].filter(Boolean),
      side = (block, value) => (block && (scripted(block) || /[\u0370-\u03ff∆]/u.test(value)) ? value.replace(/\S.*\S|\S/u, () => part([block]).latex.replace(/ {2,}/g, " ")) : operatorLatex(value)),
      glyphs = (symbolic ? members : parts).flatMap(glyphsOf).filter((g) => g.c.trim()),
      ratio = fractionLatex(top.latex, bottom.latex),
      body = wrap
        ? fencedLatex(open, ratio, close) + (script ? "^{" + plain(script) + "}" : "")
        : ratio,
      latex = sign ? rootLatex(body) : body;
    // A stoichiometric fraction in a reaction row makes the row one mhchem
    // equation: \ce{H2(g) + 1/2 O2(g) -> H2O(l)}.
    const spansOf = (block) => (block ? block.lines.flatMap((id) => lines[id].spans) : []),
      rowText = (block) => (block ? block.lines.map((id) => scriptText(lines[id])).join(" ") : ""),
      reaction = !wrap && !sign && /^\d+$/.test(top.text) && /^\d+$/.test(bottom.text) && (left || right) &&
        /[→⇌]/.test(rowText(left) + rowText(right)) && /[₀-₉]/.test(rowText(left) + rowText(right));
    if (reaction) {
      const base = [...spansOf(left), ...spansOf(right)].reduce((a, b) => (b.size > a.size ? b : a)),
        coefficient = {
          ...base,
          // Spaced from its species ("1/2 O2"), which reactionLatex would
          // close up: \uE002 holds the space.
          text: " " + top.text + "/" + bottom.text + "\uE002",
          decoded_text: undefined,
          flags: base.flags & ~2,
          origin: [rule[0], base.origin[1]],
          bbox: [rule[0], base.bbox[1], rule[2], base.bbox[3]],
        },
        row = [rowText(left), top.text + "/" + bottom.text, rowText(right)].filter(Boolean).join(" "),
        all = members.flatMap(glyphsOf).filter((g) => g.c.trim());
      for (const block of members) used.add(block);
      yield [
        members,
        {
          block: { kind: "equation", box: union(members.map((block) => block.box)), lines: members.flatMap((block) => block.lines), choice, owner: null },
          text: row,
          formulas: [{
            start: 0,
            end: Array.from(row).length,
            latex: reactionLatex({ spans: [...spansOf(left), coefficient, ...spansOf(right)] }).replace(/\uE002\s*/, " "),
            box: mathBounds(all, [rule]),
            font_family: all[0].font.split(",")[0].replace(/MT$/, ""),
            font_size: Math.max(...all.map((g) => g.size)),
            bounds_evidence: boundsEvidence(all),
          }],
        },
      ];
      continue;
    }
    for (const block of members) used.add(block);
    const quantities = [],
      formula = (start, end, latex, chosen) => ({
        start,
        end,
        latex,
        box: mathBounds(chosen),
        font_family: chosen[0].font.split(",")[0],
        font_size: Math.max(...chosen.map((g) => g.size)),
        bounds_evidence: boundsEvidence(chosen),
      });
    for (const [offset, value, blocks] of symbolic ? [] : [[0, before, chain], [Array.from(before + fraction).length + (after.startsWith(" ") ? 1 : 0), after.trimStart(), [right].filter(Boolean)]]) {
      const anchors = blocks.flatMap(glyphsOf).filter((g) => g.c.trim() && !own.has(key(g)));
      for (const [a, b, unit] of value.trim() ? unitFormulas(value, anchors) : [])
        try {
          quantities.push(formula(offset + a, offset + b, unit, rowFragment(anchors, Array.from(value).slice(a, b).join(""), value, a)));
        } catch {}
      // Variables in the prose keep their spans: "velocity $v$ to a velocity".
      // A letter set against another line's letter is part of a word or
      // function name (the l of l|n, ln A), not a variable.
      const touching = (glyph, id) => blocks.some((block) => block.lines.some((other) => other !== id &&
        blockGlyphs({ lines: [other] }, lines, raw).some((g) => /\p{L}/u.test(g.c) &&
          Math.abs(g.origin[1] - glyph.origin[1]) <= glyph.size * 0.3 &&
          (Math.abs(g.bbox[0] - glyph.bbox[2]) <= glyph.size * 0.2 || Math.abs(glyph.bbox[0] - g.bbox[2]) <= glyph.size * 0.2))));
      let at = offset;
      for (const block of blocks) {
        const lineIds = glyphsOf(block).some((g) => own.has(key(g))) ? [] : block.lines;
        if (!lineIds.length) at += Array.from(words(block)).length + 1;
        for (const id of lineIds) {
          const piece = scriptText(lines[id]).trim(),
            ink = blockGlyphs({ lines: [id] }, lines, raw);
          for (const [a, b, latex, chosen] of [...greekMatches(piece, ink), ...variableMatches(lines[id], piece, ink)])
            if (chosen?.length && !quantities.some((other) => other.start < at + b && at + a < other.end) &&
                !chosen.some((glyph) => /\p{L}/u.test(glyph.c) && touching(glyph, id)))
              quantities.push(formula(at + a, at + b, latex, chosen));
          at += Array.from(piece).length + 1;
        }
      }
    }
    yield [
      members,
      {
        block: {
          kind: (left || right) && !symbolic ? "text" : "equation",
          box: union(members.map((block) => block.box)),
          lines: members.flatMap((block) => block.lines),
          choice,
          owner: null,
        },
        text,
        formulas: [{
          start: symbolic ? 0 : start,
          end: symbolic ? Array.from(text).length : start + Array.from(fraction).length,
          latex: symbolic ? side(left, before) + latex + side(right, after) : latex,
          box: mathBounds(glyphs, [rule]),
          font_family: glyphs[0].font.split(",")[0].replace(/MT$/, ""),
          font_size: Math.max(...glyphs.map((g) => g.size)),
          bounds_evidence: boundsEvidence(glyphs),
        }, ...quantities].sort((a, b) => a.start - b.start),
      },
    ];
  }
}
// Halves owned by different figures are not one fraction.
const owned = (a, b) => a.owner && b.owner && a.owner !== b.owner;
function* inlineFractions(layout, sources, rules, lines, raw) {
  const used = new Set();
  for (const rule of rules) {
    if (width(rule) < 2 || width(rule) > 30 || height(rule) >= 0.8) continue;
    const hits = layout
      .filter((block) => !used.has(block) && block.kind === "text")
      .flatMap((block) =>
        (sources.get(block) ?? [])
          .filter(
            (g) =>
              /^[A-Za-z0-9]$/.test(g.c) &&
              withinBarSpan(rule, g.bbox, 1) &&
              Math.abs(g.origin[1] - rule[1]) <= g.size * 1.5,
          )
          .map((g) => [block, g]),
      );
    const upper = hits.filter(([, g]) => g.origin[1] < rule[1]),
      lower = hits.filter(([, g]) => g.origin[1] > rule[1]);
    if (upper.length !== 1 || lower.length !== 1) continue;
    const [top, a] = upper[0],
      [bottom, b] = lower[0];
    if (
      top === bottom ||
      top.choice !== bottom.choice ||
      width(rule) > 2 * Math.max(a.size, b.size)
    )
      continue;
    // One half stands alone (with at most trailing punctuation); the other
    // is fused into the prose line it is printed in.
    // A drawn radical sign before the digit is the half's own (√3 over 4).
    const bare = (block, digit) =>
      sources
        .get(block)
        .filter((g) => g !== digit && g.c.trim())
        .every((g) => (".,;:!?".includes(g.c) && g.origin[0] > digit.origin[0]) || (g.c === "√" && g.origin[0] < digit.origin[0]));
    // Both halves alone are a stacked fraction (stackedFractions).
    let lead = bare(top, a) ? (bare(bottom, b) ? null : "a") : bare(bottom, b) ? "b" : null;
    // Both halves fused, one ending its line and the other opening the next
    // on the row ("mgh – 2" and "1 mv²" of mgh − ½mv²): the line the half
    // ends holds what comes before the fraction, the other what comes after.
    const ink = (block) => sources.get(block).filter((g) => g.c.trim()),
      ends = (block, digit) => ink(block).length > 1 && ink(block).at(-1) === digit,
      opens = (block, digit) => ink(block).length > 1 && ink(block)[0] === digit,
      fused = !lead && (ends(bottom, b) && opens(top, a) ? "a" : ends(top, a) && opens(bottom, b) ? "b" : null);
    lead ||= fused;
    if (!lead) continue;
    const [host, digit, loose, looseDigit] =
      lead === "a" ? [bottom, b, top, a] : [top, a, bottom, b];
    if (owned(host, loose)) continue;
    const remainder = fused ? [] : sources
      .get(loose)
      .filter((g) => g !== looseDigit && g.c.trim());
    const base = sources.get(host),
      at = base.indexOf(digit),
      opening = sources.get(loose),
      from = opening.indexOf(looseDigit);
    // The fused half stands apart in its line; a letter touching it (the R
    // of ΔR) makes the line a part of a stacked fraction, not prose.
    const apart = (g, half = digit) => !g || !g.c.trim() || Math.max(g.bbox[0] - half.bbox[2], half.bbox[0] - g.bbox[2]) >= half.size * 0.1;
    if (!apart(base[at - 1]) || !apart(base[at + 1]) || (fused && !apart(opening[from + 1], looseDigit))) continue;
    const
      prefix = base
        .slice(0, at)
        .map((g) => g.c)
        .join("")
        .trimStart(),
      suffix = base
        .slice(at + 1)
        .map((g) => g.c)
        .join("")
        .trimEnd();
    // A fraction opening a wrapped line continues the stem line above it.
    const above =
      lead === "b" && !prefix
        ? layout.find(
            (block) =>
              !used.has(block) &&
              block !== top &&
              block.kind === "text" &&
              !block.owner &&
              block.choice === host.choice &&
              block.box[3] <= host.box[1] + 1 &&
              host.box[1] - block.box[3] <= height(block.box) * 0.8 &&
              Math.abs(block.box[0] - host.box[0]) <= height(block.box) &&
              !/[.?!:]$/.test(
                (sources.get(block) ?? []).map((g) => g.c).join("").trim(),
              ),
          )
        : null;
    const lead_text = above
      ? (sources.get(above) ?? []).map((g) => g.c).join("").trim() + " "
      : "";
    const text =
      lead_text +
      prefix +
      a.c +
      "/" +
      b.c +
      suffix +
      (fused ? opening.slice(from + 1).map((g) => g.c).join("").trimEnd() : remainder.map((g) => g.c).join(""));
    const anchors = [
        ...base,
        ...sources.get(loose),
        ...(above ? sources.get(above) : []),
      ].filter((g) => g.c.trim()),
      box = union([glyphBox(anchors), rule]);
    const block = {
      kind: "text",
      box,
      lines: [
        ...new Set([
          ...(above ? above.lines : []),
          ...host.lines,
          ...loose.lines,
        ]),
      ],
      choice: host.choice,
      owner: top.owner === bottom.owner ? host.owner : null,
    };
    const start = Array.from(lead_text + prefix).length;
    // A fraction coefficient and the term after it, ending their block, are
    // one formula: ¼I₀, ½mv², ½(mv)² (italic letters, or Greek in a symbol
    // font, and brackets, with smaller scripts), alone in a choice or after
    // algebra, which joins the formula: italic letters, function names and
    // operators (mgh − ½mv², Vt sin θ + ½gt², E = ³⁄₂kT).
    const [termLine, termDigit, termGlyphs] = fused ? [loose.lines[0], looseDigit, opening.slice(from + 1)] : [host.lines[0], digit, base.slice(at + 1)],
      after = termGlyphs.filter((g) => g.c.trim()),
      letter = (g) => /\p{L}/u.test(g.c) && (slanted(g) || (/[\u0370-\u03ff]/u.test(g.c) && /symbol/i.test(g.font))),
      full = after.filter((g) => g.size >= after[0].size * 0.85),
      term = after.length > 0 && (letter(after[0]) || (after[0].c === "(" && after[1] && letter(after[1]))) &&
        full.every((g) => letter(g) || /^[()]$/.test(g.c)) &&
        full.filter((g) => g.c === "(").length === full.filter((g) => g.c === ")").length,
      before = base.slice(0, at).filter((g) => g.c.trim()),
      shape = before.map((g) => (letter(g) || /[\u0370-\u03ff]/u.test(g.c) ? "x" : g.c)).join(""),
      algebra = Boolean(prefix) && letter(before[0]) && /^(?:x|[=+\-−–×]|sin|cos|tan)+$/.test(shape),
      variable = !lead_text && !remainder.length && term && (algebra || (!prefix && host.choice)),
      leading = variable && algebra &&
        scriptLineLatex({ spans: piecesOf(lines, raw, host.lines[0]).filter((span) => span.origin[0] < digit.origin[0] - 0.1) }, { numbers: true })
          // (Its function names, printed upright, are operators: \sin θ.)
          ?.replace(/(?<![\\A-Za-z])(sin|cos|tan)(?![A-Za-z])/g, (name) => (shape.includes(name) ? "\\" + name : name)),
      reading = variable && (!algebra || leading) && scriptLineLatex({ spans: piecesOf(lines, raw, termLine).filter((span) => span.origin[0] > termDigit.origin[0] + 0.1) }, { numbers: true }),
      whole = reading ? [...(leading ? before : []), ...after, a, b] : [a, b];
    if (reading) block.kind = "equation";
    used.add(top);
    used.add(bottom);
    if (above) used.add(above);
    yield [
      above ? [above, top, bottom] : [top, bottom],
      {
        block,
        text,
        formulas: [
          {
            start: reading && leading ? 0 : start,
            end: reading ? Array.from(text).length : start + 3,
            latex: (reading && leading ? leading.replace(/\s+/g, " ") + " " : "") + fractionLatex(a.c, b.c) + (reading ? " " + reading : ""),
            box: mathBounds(whole, [rule]),
            font_family: a.font.split(",")[0].replace(/MT$/, ""),
            font_size: Math.max(a.size, b.size),
            bounds_evidence: boundsEvidence([a, b]),
          },
        ],
      },
    ];
  }
}
function* fencedFractions(layout, sources, rules) {
  const pieces = bracketSides.slice(0, 2).map(side => side.symbol);
  const candidates = layout
    .map((block) => [
      block,
      (sources.get(block) ?? []).filter((g) => g.c.trim()),
    ])
    .filter(([, glyphs]) => glyphs.length);
  const used = new Set();
  for (const [seed, anchors] of candidates) {
    if (
      !seed.choice ||
      anchors.length !== 1 ||
      anchors[0].c !== pieces[0][0] ||
      anchors[0].font !== "Symbol"
    )
      continue;
    const size = anchors[0].size,
      top = seed.box[1];
    const sameChoice = candidates.filter(
      ([block]) =>
        block.choice === seed.choice &&
        top - size / 4 <= block.box[1] &&
        block.box[1] <= top + 2 * size,
    );
    const fences = [];
    for (const spec of pieces) {
      const fence = sameChoice
        .filter(
          ([, glyphs]) =>
            glyphs.length === 1 &&
            glyphs[0].font === "Symbol" &&
            spec.includes(glyphs[0].c),
        )
        .sort(([a], [b]) => a.box[1] - b.box[1]);
      if (
        fence.map(([, glyphs]) => glyphs[0].c).join("") !== spec ||
        Math.max(...fence.map(([block]) => block.box[0])) -
          Math.min(...fence.map(([block]) => block.box[0])) >
          size / 4
      )
        break;
      fences.push(fence);
    }
    if (fences.length !== 2) continue;
    const [left, right] = fences,
      x0 = left[0][0].box[2],
      x1 = right[0][0].box[0];
    const fractions = sameChoice
      .filter(
        ([block, glyphs]) =>
          x0 <= centre(block.box)[0] &&
          centre(block.box)[0] <= x1 &&
          glyphs.every((g) => /^\d$/.test(g.c)),
      )
      .sort(([a], [b]) => a.box[1] - b.box[1]);
    if (fractions.length !== 2) continue;
    const [[upper, numerator], [lower, denominator]] = fractions;
    const bars = rules.filter(
      (rule) =>
        height(rule) <= size / 10 &&
        x0 - 1 <= rule[0] &&
        rule[0] < rule[2] &&
        rule[2] <= x1 + 1 &&
        numerator[0].origin[1] < rule[1] &&
        rule[1] < denominator[0].origin[1] &&
        withinBarSpan(rule, upper.box) && withinBarSpan(rule, lower.box),
    );
    if (bars.length !== 1) continue;
    const unit = candidates.filter(
      ([block, glyphs]) =>
        !used.has(block) &&
        right[0][0].box[2] <= block.box[0] &&
        block.box[0] <= right[0][0].box[2] + size / 2 &&
        Math.abs(glyphs[0].origin[1] - bars[0][1]) <= size / 2 &&
        /^[A-Za-z]{1,3}$/.test(glyphs.map((g) => g.c).join("")),
    );
    if (unit.length > 1) continue;
    const a = numerator.map((g) => g.c).join(""),
      b = denominator.map((g) => g.c).join("");
    let text = "(" + a + "/" + b + ")",
      latex = fencedLatex("(", fractionLatex(a, b), ")");
    if (unit.length) {
      const value = unit[0][1].map((g) => g.c).join("");
      text += " " + value;
      latex += "\\,\\mathrm{" + value + "}";
    }
    const items = [...left, ...right, ...fractions, ...unit];
    if (items.some(([block]) => used.has(block))) continue;
    for (const [block] of items) used.add(block);
    yield [
      items.map(([block]) => block),
      formulaBlock(
        seed.choice,
        items.flatMap(([block]) => block.lines),
        items.flatMap(([, glyphs]) => glyphs),
        text,
        latex,
        [bars[0]],
      ),
    ];
  }
}
// A reaction as one mhchem equation; italic words are variables, kept as maths.
// An italic letter continuing a symbol is the symbol's own (the italic l
// printed in Cl and Al). A bold lone letter is an unknown coefficient, printed
// bold: \ce{$\mathbf{a}$P4O10 + $\mathbf{b}$CaO -> …}.
function reactionLatex(line) {
  const operator = /^[+→⇌⇋←=]$/;
  return "\\ce{" + scriptFragments(line)
    .map(([text, flags], index, fragments) =>
      flags & 16 && /^[A-Za-z]$/.test(text.trim())
        ? text.replace(/[A-Za-z]/, (letter) => "$\\mathbf{" + letter + "}$")
        : flags & 2 && /^\p{L}+$/u.test(text.trim()) &&
      !(text === text.trimStart() && /\p{L}$/u.test(fragments[index - 1]?.[0] ?? "")) &&
      // An element symbol set in italic is the element (iodine's serif I),
      // and a letter in brackets the state symbol, (l).
      !isElement(text.trim()) &&
      !(/^(?:s|l|g|aq)$/.test(text.trim()) && /\($/.test(fragments[index - 1]?.[0] ?? "") && /^\)/.test(fragments[index + 1]?.[0] ?? ""))
        ? text.replace(/[A-Za-z]+/g, (word) => "$\\mathit{" + word + "}$")
        // Spaces at an operator stay: "P4O10 + …", not the ion "P4O10+".
        : (/^\s/.test(text) && (operator.test(text.trim()[0]) || operator.test((fragments[index - 1]?.[0] ?? "").trim().at(-1))) ? " " : "") +
          mhchemSource(text) +
          (/\s$/.test(text) && (operator.test(text.trim().at(-1)) || operator.test((fragments[index + 1]?.[0] ?? "").trim()[0])) ? " " : ""),
    )
    .join("")
    // A charge's number and sign drawn in two fonts are one charge (Mn²⁺).
    .replace(/\^\{(\d+)\}\^\{([+-])\}/g, "^{$1$2}")
    .replace(/\s+/g, " ")
    .trim() + "}";
}
// A chemical equation in text with Unicode scripts: species (coefficient,
// symbols, subscripts, charge, state) or electrons (2e⁻) joined by + and at
// least one arrow. A stray space can precede the charge or state where the
// source draws a letter in another font (the italic l of Al), and a thin or
// no-break space can precede the state ("2N₂O₅ (g)").
const species =
  "(?:\\d+[ \\u2009\\u200a]?)?(?:(?:[A-Z][a-z]?[₀-₉]*|\\((?:[A-Z][a-z]?[₀-₉]*)+\\)[₀-₉]*)+(?:[ \\u2009\\u200a\\u00a0]?[⁰¹²³⁴⁵⁶⁷⁸⁹]*[⁺⁻])?(?:[ \\u2009\\u200a\\u00a0]?\\((?:aq|s|l|g)\\))?|e⁻)";
const equationPattern = new RegExp(
  "(?<![\\p{L}\\p{N}])" + species + "(?:\\s*[+→⇌]\\s*" + species + ")+(?![\\p{L}\\p{N}])",
  "gu",
);
function chemicalEquation(text) {
  for (const match of text.matchAll(equationPattern))
    if (/[→⇌]/.test(match[0]))
      return { text: match[0], start: Array.from(text.slice(0, match.index)).length };
  return null;
}
// An equation in a sentence ("The rate of the reaction 2N₂O₅(g) → … can be
// expressed as") is inline notation: three or more prose words outside it
// (formulas such as NO and the state aq are not words).
function sentenceEquation(text) {
  const equation = chemicalEquation(text);
  if (!equation) return null;
  const chars = Array.from(text), end = equation.start + Array.from(equation.text).length,
    outside = chars.slice(0, equation.start).join("") + " " + chars.slice(end).join("");
  if ((outside.match(/(?<!\p{L})\p{Lu}?\p{Ll}{2,}(?!\p{L})/gu) ?? []).filter((word) => word !== "aq").length < 3) return null;
  return [equation.start, end, chemicalLatex(equation.text.replace(/ +(?=[⁰¹²³⁴⁵⁶⁷⁸⁹]*[⁺⁻])/g, ""))];
}
// An underlined species of a reaction ("the underlined substance") keeps its
// underline: \ce{{\underline{\ce{C2H5OH}}} + O^{2-} -> …}. Each run of
// underlined glyphs names the species token it spells; a coefficient printed
// before it is not underlined: {2\underline{\ce{HCl}}}.
function underlineSpecies(latex, glyphs) {
  if (!latex.startsWith("\\ce{")) return latex;
  const runs = [];
  let current = null;
  for (const glyph of glyphs) {
    if (!glyph.c.trim()) continue;
    if (glyph.underline) {
      if (!current) runs.push((current = []));
      current.push(glyph);
    } else current = null;
  }
  if (!runs.length) return latex;
  const flat = (value) => value.normalize("NFKC").replace(/[\s{}^_]/g, "").replace(/[–−]/g, "-");
  const tokens = latex.slice(4, -1).split(" ");
  for (const run of runs) {
    const spelt = flat(run.map((glyph) => glyph.c).join("")), free = (token) => !/^\{\d*\\underline/.test(token),
      index = tokens.findIndex((token) => free(token) && flat(token) === spelt),
      counted = index < 0 ? tokens.findIndex((token) => free(token) && /^\d+\D/.test(token) && flat(token.replace(/^\d+/, "")) === spelt) : -1;
    if (index >= 0) tokens[index] = "{\\underline{\\ce{" + tokens[index] + "}}}";
    else if (counted >= 0) tokens[counted] = tokens[counted].replace(/^(\d+)(.*)$/, "{$1\\underline{\\ce{$2}}}");
  }
  return "\\ce{" + tokens.join(" ") + "}";
}
// Source glyphs of a fragment, comparing dashes and scripts by their base form.
// A fragment printed more than once in the row ("O₂" also inside "SO₂") is
// the occurrence at the same rank in the text as in the glyphs: text is the
// row's text and position the fragment's start in it (code points). Without
// them, or when the counts disagree, only a unique fragment is placed.
function rowFragment(glyphs, fragment, text, position) {
  const unify = (value) => value.normalize("NFKC").replace(/\s+/gu, "").replace(/[–−]/g, "-");
  const occurrences = (value, needle) => {
    const found = [];
    for (let index = value.indexOf(needle); index >= 0; index = value.indexOf(needle, index + 1)) found.push(index);
    return found;
  };
  const expanded = glyphs.flatMap((glyph) => Array.from(unify(glyph.c), (char) => [char, glyph]));
  const haystack = expanded.map(([char]) => char).join(""),
    needle = unify(fragment),
    places = needle ? occurrences(haystack, needle) : [];
  let start = places.length === 1 ? places[0] : -1;
  if (places.length > 1 && text !== undefined && position !== undefined) {
    const own = occurrences(unify(text), needle),
      rank = own.indexOf(unify(Array.from(text).slice(0, position).join("")).length);
    if (own.length === places.length && rank >= 0) start = places[rank];
  }
  if (start < 0) throw new Error("No unique source for the fragment.");
  const at = Array.from(haystack.slice(0, start)).length;
  return [...new Set(expanded.slice(at, at + Array.from(needle).length).map(([, glyph]) => glyph))];
}
// A line's spans left of x, cutting a span that crosses it by its glyphs.
function spansBefore(line, glyphs, x) {
  return line.spans.flatMap((span) => {
    if (span.bbox[2] <= x + 0.5) return [span];
    if (span.bbox[0] >= x - 0.5) return [];
    const kept = glyphs.filter(
      (glyph) => glyph.origin[0] >= span.bbox[0] - 0.1 && glyph.bbox[2] <= x + 0.5 && glyph.size === span.size,
    );
    return kept.length ? [{ ...span, text: kept.map((glyph) => glyph.c).join(""), decoded_text: undefined }] : [];
  });
}
// An italic lone letter is a variable, with any number printed tight before
// it as its coefficient ("the speed is 2v"), or one upright letter ("nR",
// printed upright n and italic R: \mathrm{n}R). A letter touching other
// letters is part of a word or symbol (the italic l of Cl), not a variable.
// Each match carries its own glyphs: "v" alone is not unique in "vehicle".
function variableMatches(line, text, anchors) {
  const plain = line.spans.map((span) => span.decoded_text ?? span.text).join(""),
    lead = Array.from(plain).length - Array.from(plain.trimStart()).length,
    chars = Array.from(text),
    found = [];
  if (plain.trim() !== text) return found;
  let at = 0;
  for (const span of line.spans) {
    const value = Array.from(span.decoded_text ?? span.text),
      letter = value.findIndex((char) => char.trim());
    at += value.length;
    if (!(span.flags & 2) || span.flags & 16 || value.join("").trim().length !== 1 || !/[A-Za-z]/.test(value[letter]))
      continue;
    const end = at - value.length + letter - lead + 1,
      glyphs = anchors.filter((glyph) => glyph.bbox[0] >= span.bbox[0] - 0.1 && glyph.bbox[2] <= span.bbox[2] + 0.1),
      // Kerned glyphs may overlap the variable's box a little.
      tight = (glyph) =>
        glyph.bbox[0] < span.bbox[0] - 0.5 && glyph.bbox[2] <= span.bbox[0] + glyph.size * 0.3 &&
        span.bbox[0] - glyph.bbox[2] < glyph.size * 0.6;
    let start = end - 1,
      latex = chars[start],
      coefficient = [];
    while (start > 0 && /\d/.test(chars[start - 1])) start--;
    if (start < end - 1) {
      coefficient = anchors.filter((glyph) => /\d/.test(glyph.c) && tight(glyph));
      latex = chars.slice(start, end).join("");
      if (start > 0 && chars[start - 1].trim()) [start, latex, coefficient] = [end - 1, chars[end - 1], []];
    } else if (/[a-z]/.test(chars[start - 1] ?? "") && !/\p{L}/u.test(chars[start - 2] ?? "") && chars[end - 1] !== "l") {
      const before = anchors.filter((glyph) => /[a-z]/.test(glyph.c) && tight(glyph));
      if (before.length === 1) {
        start--;
        coefficient = before;
        latex = "\\mathrm{" + chars[start] + "}" + chars[end - 1];
      }
    }
    if (/\p{L}/u.test(chars[start - 1] ?? "") || /\p{L}/u.test(chars[end] ?? "") || !glyphs.length || start < 0) continue;
    // A Roman numeral in brackets against a word is an oxidation state,
    // chlorate(I), copper(II): not a variable.
    if (/[IVX]/.test(latex) && start === end - 1 && chars[start - 1] === "(" && chars[end] === ")" && /\p{L}/u.test(chars[start - 2] ?? "")) continue;
    found.push([start, end, latex, [...coefficient, ...glyphs]]);
  }
  return found;
}
// Each character of text with the glyph printing it, comparing scripts and
// dashes by their base form; spaces have none. Null when they disagree.
function alignGlyphs(text, glyphs) {
  const unify = (value) => value.normalize("NFKC").replace(/\s+/gu, "").replace(/[–−]/g, "-");
  const printed = glyphs.flatMap((glyph) => Array.from(unify(glyph.c), (char) => [char, glyph]));
  const out = [];
  let at = 0;
  for (const char of Array.from(text)) {
    const base = Array.from(unify(char));
    if (!base.length) {
      out.push(null);
      continue;
    }
    if (base.some((value, index) => printed[at + index]?.[0] !== value)) return null;
    out.push(printed[at][1]);
    at += base.length;
  }
  return out;
}
// A Greek letter printed in a symbol font, or italic, is a variable in prose
// as an italic letter is (variableMatches): α, 2ρ, λ₁, β⁻, with a minus
// sign printed against it (−x₀). Δ or δ before a
// letter is its difference (ΔR), and an italic letter with a script a
// scripted variable (x₀). Greek set in a text font upright is Greek prose.
const greekLetters = "\u0391-\u03a9\u03b1-\u03c9\u03d1\u03d5\u03d6\u00b5";
const greekPattern = new RegExp(
  "(?<![\\p{L}\\p{N}.])([−–-]?)(\\d+(?:\\.\\d+)?)?([Δ∆δ](?=[A-Za-z" + greekLetters + "]))?([" + greekLetters + "A-Za-z])" +
    "([₀-₉ₐₑₒₓₕₖₗₘₙₚₛₜ]+|[⁰-⁹⁺⁻]+|[ \\u2009\\u200a]?⦵)?(?![\\p{L}\\p{N}])",
  "gu",
);
const slanted = isItalic;
function greekMatches(text, glyphs) {
  const found = [], aligned = alignGlyphs(text, glyphs);
  if (!aligned) return found;
  for (const match of text.matchAll(greekPattern)) {
    const [, sign, coefficient = "", difference = "", letter, script = ""] = match,
      start = Array.from(text.slice(0, match.index)).length,
      length = Array.from(match[0]).length,
      own = aligned.slice(start, start + length).filter(Boolean),
      base = aligned[start + Array.from(sign + coefficient + difference).length];
    if (!base || own.length !== Array.from(match[0].replace(/\s+/gu, "")).length) continue;
    const latin = /[A-Za-z]/.test(letter);
    if (latin ? !slanted(base) || (!difference && !script) : !(/symbol/i.test(base.font) || slanted(base))) continue;
    // Ω alone is the ohm; Δ alone the change of what follows ("Δ [O₂]").
    if (/^[ΩΔ]$/.test(letter) && !coefficient && !difference && !script) continue;
    // A script is printed smaller than its letter; the standard-state sign ⦵
    // may be a full-size glyph drawn raised (ChemTimes).
    const standard = script.trim() === "⦵",
      scripts = aligned.slice(start + length - Array.from(script).length, start + length).filter(Boolean);
    if (!standard && scripts.some((glyph) => glyph.size >= base.size * 0.85)) continue;
    const plainScript = script.normalize("NFKC").replace(/[−–]/g, "-");
    const latex = (sign ? "-" : "") + coefficient + (difference ? (difference === "δ" ? "δ " : "Δ ") : "") +
      letter.replace("µ", "μ") +
      (standard ? "^{\\ominus}" : script ? (/^[₀-₉ₐ-ₜ]/.test(script) ? "_{" : "^{") + plainScript + "}" : "");
    found.push([start, start + length, latex, own]);
  }
  return found;
}
// Greek variables in the prose around a formula built from several blocks
// ("changed to ⅔ λ"): each stretch of text outside the formulas is found in
// one block's glyphs and read on its own.
function proseGreek(replacement, inputs, glyphsOf) {
  const { text, formulas } = replacement, chars = Array.from(text),
    unify = (value) => value.normalize("NFKC").replace(/\s+/gu, "").replace(/[–−]/g, "-"),
    edges = [0, ...formulas.toSorted((a, b) => a.start - b.start).flatMap((formula) => [formula.start, formula.end]), chars.length];
  for (let i = 0; i < edges.length; i += 2) {
    const segment = chars.slice(edges[i], edges[i + 1]).join("");
    if (!/[\u0370-\u03ff\u00b5∆]/u.test(segment)) continue;
    for (const block of inputs) {
      const glyphs = glyphsOf(block).filter((glyph) => glyph.c.trim()),
        expanded = glyphs.flatMap((glyph) => Array.from(unify(glyph.c), () => glyph)),
        haystack = glyphs.map((glyph) => unify(glyph.c)).join(""),
        needle = unify(segment),
        at = haystack.indexOf(needle);
      if (!needle || at < 0 || haystack.indexOf(needle, at + 1) >= 0) continue;
      const offset = Array.from(haystack.slice(0, at)).length,
        own = [...new Set(expanded.slice(offset, offset + Array.from(needle).length))];
      for (const [start, end, latex, chosen] of greekMatches(segment, own))
        formulas.push({
          start: edges[i] + start,
          end: edges[i] + end,
          latex,
          box: mathBounds(chosen),
          font_family: chosen[0].font.split(",")[0],
          font_size: Math.max(...chosen.map((g) => g.size)),
          bounds_evidence: boundsEvidence(chosen),
        });
      break;
    }
  }
  formulas.sort((a, b) => a.start - b.start);
}
export function mcqExpressions(layout, lines, raw, paths) {
  // A table cell holding a fraction bar (`fractionCell`, mcq-tables.js) is
  // read from its lines, one piece each, as loose text is. `cellParts`: each
  // piece's cell, a choice table's cell block or a heading of its table.
  const cellParts = new Map(),
    piece = (id, choice, owner, cell) => {
      const part = { kind: "text", box: lines[id].bbox, lines: [id], choice, owner };
      cellParts.set(part, cell);
      return part;
    };
  layout = layout.flatMap((block) => {
    if (!block.fractionCell) return [block];
    if (Array.isArray(block.fractionCell))
      return [block, ...block.fractionCell.flatMap((heading) => heading.ids.map((id) => piece(id, null, block, heading)))];
    return block.owner?.cellBlocks && block.lines.length > 1 ? block.lines.map((id) => piece(id, block.choice, block.owner, block)) : [block];
  });
  // While the fractions are read these blocks are loose (no owner), as the
  // fraction rules expect; `owners` holds the table or figure of each.
  const owners = new Map(layout.filter((block) => cellParts.has(block) || (block.fractionCell === true && block.owner)).map((block) => [block, block.owner])),
    inCell = (block) => owners.has(block);
  for (const block of owners.keys()) block.owner = null;
  const sources = new Map(
    layout
      .filter(
        (block) =>
          block.kind === "text" &&
          !block.owner &&
          block.lines.length === 1 &&
          (!block.choice || normalize(lines[block.lines[0]]) !== block.choice),
      )
      .map((block) => [block, blockGlyphs(block, lines, raw, true)]),
  );
  // Candidate bars: stroked rules, never those of a ruled grid.
  const gridRule = gridRuleTest(paths.map((path) => path.bbox));
  const rules = paths
      .filter((path) => ["s", "fs"].includes(path.type) && !gridRule(path.bbox))
      .map((path) => path.bbox),
    // Filled shapes nothing has read (an operator drawn as a bar).
    fills = paths.filter((path) => path.type === "f").map((path) => path.bbox),
    consumed = new Set(),
    replacements = [],
    made = new Map(),
    rendered = new Map();
  // Unported reaction/nuclide assemblies remain raw, not guessed.
  for (const generator of [
    fencedFractions,
    fractionChoices,
    standaloneFractions,
    inlineFractions,
    stackedFractions,
  ]) {
    for (const [inputs, replacement] of generator(
      layout.filter((block) => !consumed.has(block)),
      sources,
      rules,
      lines,
      raw,
      fills,
    )) {
      if (inputs.some((block) => consumed.has(block))) continue;
      // A formula takes nothing from outside its table, nor from two cells
      // of a choice table; it stays in the table and the cell.
      const owner = owners.get(inputs[0]), cell = cellParts.get(inputs[0]);
      if (inputs.some(inCell)) {
        if (inputs.some((block) => owners.get(block) !== owner || cellParts.get(block) !== cell)) continue;
        replacement.block.owner = owner;
      }
      if (cell) made.set(cell, [...(made.get(cell) ?? []), replacement]);
      for (const block of inputs) consumed.add(block);
      proseGreek(replacement, inputs, (block) => sources.get(block) ?? blockGlyphs(block, lines, raw));
      replacements.push(replacement.block);
      rendered.set(replacement.block, replacement);
    }
  }
  for (const [block, owner] of owners) block.owner = owner;
  // Each such cell, once read: a choice table's cell block gives its place
  // to the formula made of all its lines, or comes back whole; a heading's
  // formula goes into the table's heading (cell_runs), or the table says its
  // maths is unread.
  for (const cell of new Set(cellParts.values())) {
    const parts = [...cellParts].filter(([, own]) => own === cell).map(([part]) => part),
      formula = made.get(cell)?.length === 1 && parts.every((part) => consumed.has(part)) ? made.get(cell)[0] : null,
      table = parts[0].owner;
    if (cell.kind) {
      if (made.has(cell)) {
        const at = table.cellBlocks.findIndex(([, , block]) => block === cell);
        if (formula) {
          table.cellBlocks[at][2] = formula.block;
          table.cells[table.cellBlocks[at][0]][table.cellBlocks[at][1]] = formula.text;
        }
        else table.cellBlocks.splice(at, 1);
        continue;
      }
      layout[layout.indexOf(parts[0])] = cell;
    } else if (formula) {
      table.cells[0][cell.column] = cell.entry.text = formula.text;
      table.cell_runs ??= table.cells.map((row) => row.map(() => null));
      table.cell_runs[0][cell.column] = textRuns(formula.text,
        formula.formulas.map((found) => ({ ...found, latex: greekLatex(found.latex) })));
    } else if (!table.table_reasons.includes("maths")) table.table_reasons.push("maths");
    if (!cell.kind) for (const { block } of made.get(cell) ?? []) {
      replacements.splice(replacements.indexOf(block), 1);
      rendered.delete(block);
    }
    for (const part of parts) {
      consumed.add(part);
      sources.delete(part);
    }
  }
  const byChoice = new Map();
  for (const block of layout)
    if (!consumed.has(block) && sources.get(block)?.length) {
      if (!byChoice.has(block.choice)) byChoice.set(block.choice, []);
      byChoice.get(block.choice).push(block);
    }
  // The layout joins a row's pieces into blocks of several lines ("²⁴Na" |
  // "→" | "²⁴Mg +", a charge on its symbol "H" | "⁺"): a nuclide may stand in
  // them too (²⁴₁₁Na, ²₁H⁺), but nothing else the nuclide reader finds (the
  // ½F of "calculated as ½Fx", which the fraction rules read).
  const rows = new Set();
  for (const block of layout)
    if (!consumed.has(block) && block.kind === "text" && !block.owner && block.choice && block.lines.length > 1 && !sources.has(block)) {
      rows.add(block);
      sources.set(block, blockGlyphs(block, lines, raw, true));
      if (!byChoice.has(block.choice)) byChoice.set(block.choice, []);
      byChoice.get(block.choice).push(block);
    }
  for (const [choice, blocks] of byChoice) {
    const anchors = blocks
        .flatMap((block) => sources.get(block))
        .filter((glyph) => glyph.c.trim()),
      used = new Set();
    // A choice made only of nuclides, "+" and one arrow is one nuclear
    // equation in printed order: \ce{^{238}_{92}U -> ^{234}_{90}Th + ^{4}_{2}\alpha}.
    const equation = nuclearEquation(anchors);
    if (equation) {
      for (const block of blocks) consumed.add(block);
      const result = formulaBlock(choice, blocks.flatMap((block) => block.lines),
        [...anchors].sort((a, b) => a.origin[0] - b.origin[0] || a.origin[1] - b.origin[1]), equation.text, equation.latex);
      replacements.push(result.block);
      rendered.set(result.block, result);
      continue;
    }
    for (const { group, text, latex } of nuclides(anchors)) {
      if ([...group].some((glyph) => used.has(glyph))) continue;
      if (!latex.startsWith("\\ce{") && blocks.some((block) => rows.has(block) && sources.get(block).some((glyph) => group.has(glyph)))) continue;
      for (const glyph of group) used.add(glyph);
      const ids = blocks
        .filter((block) => sources.get(block).some((glyph) => group.has(glyph)))
        .flatMap((block) => block.lines);
      const result = formulaBlock(
        choice,
        ids,
        [...group].sort(
          (a, b) => a.origin[0] - b.origin[0] || a.origin[1] - b.origin[1],
        ),
        text,
        latex,
      );
      replacements.push(result.block);
      rendered.set(result.block, result);
    }
    for (const block of blocks) {
      const original = sources.get(block);
      if (!original.some((glyph) => used.has(glyph))) continue;
      consumed.add(block);
      let fragment = [];
      for (const glyph of [...original, null]) {
        if (glyph && !used.has(glyph)) {
          fragment.push(glyph);
          continue;
        }
        const text = fragment
          .map((g) => g.c)
          .join("")
          .trim();
        if (text) {
          const rest = {
            kind: "text",
            box: glyphBox(fragment.filter((g) => g.c.trim())),
            lines: block.lines,
            choice,
            owner: null,
          };
          replacements.push(rest);
          rendered.set(rest, { text, formulas: [] });
        }
        fragment = [];
      }
    }
  }
  layout = [...layout.filter((block) => !consumed.has(block)), ...replacements];
  const optionCandidates = new Map(
    layout
      .filter(
        (block) =>
          block.choice &&
          !block.owner &&
          block.kind === "text" &&
          block.lines.length === 1,
      )
      .flatMap((block) => {
        const value = scriptText(lines[block.lines[0]]);
        return /^(?:[A-Z][a-z]?|[()0-9₀-₉])+$/.test(value) &&
          /[A-Z]/.test(value) &&
          value !== block.choice
          ? [[block.choice, value]]
          : [];
      }),
  );
  // Four options of element symbols, one with a subscript, are formulas;
  // a symbol that names no element (the G of G₁, a cell-cycle phase) is not.
  const chemicalOptions =
    optionCandidates.size === 4 &&
    [...optionCandidates.values()].some((value) =>
      Array.from(value).some((char) => subscripts.includes(char)),
    ) &&
    [...optionCandidates.values()].every((value) => (value.match(/[A-Z][a-z]?/g) ?? []).every(isElement));
  for (const block of layout) {
    if (rendered.has(block) || block.kind !== "text") continue;
    if (block.lines.length !== 1) {
      // One row under a drawn radical whose scripts are lines of their own
      // (ε₀√2 in a table cell: "ε√2" | "0") is one expression, as a choice
      // of one line is: symbols, digits and operators only, no upright word.
      const inked = block.lines.map((id) => lines[id]).filter((line) => line.spans.some((span) => span.text.trim())),
        sizeOf = (line) => Math.max(...line.spans.filter((span) => span.text.trim()).map((span) => span.size)),
        host = inked.length > 1 ? inked.reduce((a, b) => (sizeOf(b) > sizeOf(a) ? b : a)) : null,
        said = (line) => line.spans.map((span) => span.decoded_text ?? span.text).join("");
      if (host && block.choice && host.spans.some((span) => span.font === "drawn outline") &&
          inked.every((line) => line === host || (sizeOf(line) < sizeOf(host) * 0.85 && /^[\p{L}\d+\-−–]+$/u.test(said(line).trim()) &&
            line.bbox[1] < host.bbox[3] && line.bbox[3] > host.bbox[1] && line.bbox[0] >= host.bbox[0] && line.bbox[2] <= host.bbox[2] + sizeOf(host) * 0.5)) &&
          /^[\p{L}\d\s√×+\-−–=().]+$/u.test(said(host)) &&
          !host.spans.some((span) => !(span.flags & 2) && ((span.decoded_text ?? span.text).match(/[A-Za-z]{2,}/g) ?? []).some((run) => !/^(?:sin|cos|tan|ln|log|exp)$/.test(run)))) {
        const reading = partReading([block], lines, raw), glyphs = blockGlyphs(block, lines, raw).filter((glyph) => glyph.c.trim());
        if (reading.text && reading.latex && glyphs.length) {
          const made = formulaBlock(block.choice, block.lines, glyphs, reading.text, reading.latex);
          block.kind = "equation";
          rendered.set(block, { text: made.text, formulas: made.formulas });
          const place = block.owner?.cellBlocks?.find(([, , cell]) => cell === block);
          if (place) block.owner.cells[place[0]][place[1]] = made.text;
          continue;
        }
      }
      // Pieces of one printed row keep their scripts: "3.0 × 10⁸" + "m s⁻¹ to",
      // and a raised ion charge line joins its formula: "NH₂" + "–" → "NH₂⁻".
      // A piece opening with a superscript continues the symbol before it
      // ("CrO₄" | "²⁻(aq)"); other pieces are separate words.
      const ink = (line) => line.spans.filter((span) => span.text.trim()),
        largest = (line) => ink(line).reduce((a, b) => (b.size > a.size ? b : a)),
        ids = block.lines
          .filter((id) => ink(lines[id]).length)
          .sort((a, b) => lines[a].bbox[0] - lines[b].bbox[0]),
        row = ids.map((id) => lines[id]),
        base = row.length && largest(row[0]);
      let text = "", previous = null;
      for (const line of base ? row : []) {
        const main = largest(line),
          shift = (main.origin[1] - base.origin[1]) / base.size,
          opener = ink(line)[0],
          closer = previous && ink(previous).at(-1),
          // A drawn bond ends a formula piece: no space follows it (CH₃CH=CH…).
          bond = closer?.drawn && /[=≡]$/.test(closer.text.trim()) && opener.bbox[0] - previous.bbox[2] <= base.size * 0.3,
          gap =
            previous &&
            (bond ||
              (opener.size < main.size * 0.85 &&
                (opener.origin[1] - main.origin[1]) / main.size <= -0.12 &&
                line.bbox[0] - previous.bbox[2] <= base.size * 0.15))
              ? ""
              : " ";
        if (Math.abs(shift) < 0.3 && main.size >= base.size * 0.85) {
          const piece = scriptText(line).trim();
          // A lone italic letter set as a piece of its own is a variable:
          // 3 × 10⁵ $G$ (\uE010 marks it until the row's text is final).
          text += (text ? gap : "") + (/^[A-Za-z]$/.test(piece) && ink(line).every((span) => span.flags & 2) ? "\uE010" : "") + piece;
        } else if (shift <= -0.12 && ink(line).every((span) => span.size < base.size * 0.85))
          text += superscript(normalize(line).replace(/[–−]/g, "-"));
        else {
          text = "";
          break;
        }
        previous = line;
      }
      text = text.replace(/ {2,}/g, " ");
      // Text over several rows with scripts of its own ("ΔH⦵reaction is less
      // negative than / ΔH⦵f (PCl₅)") is read as a table's cell is.
      const cell = text ? null : cellScripts(block.lines, lines, raw);
      if (cell?.sure && cell.formulas.length) {
        const own = blockGlyphs(block, lines, raw);
        rendered.set(block, { text: cell.text, formulas: cell.formulas.flatMap(([start, end, latex]) => {
          try {
            const chosen = rowFragment(own, Array.from(cell.text).slice(start, end).join(""), cell.text, start);
            return [{ start, end, latex, box: mathBounds(chosen), font_family: chosen[0].font.split(",")[0],
              font_size: Math.max(...chosen.map((g) => g.size)), bounds_evidence: boundsEvidence(chosen) }];
          } catch { return []; }
        }) });
        const place = block.owner?.cellBlocks?.find(([, , other]) => other === block);
        if (place) block.owner.cells[place[0]][place[1]] = cell.text;
        continue;
      }
      const letters = [];
      for (let at; (at = Array.from(text).indexOf("\uE010")) >= 0; ) {
        text = text.replace("\uE010", "");
        letters.push([at, at + 1, Array.from(text)[at]]);
      }
      const formulas = [];
      // A chemical equation printed inside a sentence is inline notation, and
      // so is each quantity (\pu) outside it.
      const equation = text && chemicalEquation(text),
        spans = equation
          ? [[
              equation.start,
              equation.start + Array.from(equation.text).length,
              // A charge belongs to the symbol before it, across a stray space.
              chemicalLatex(equation.text.replace(/ +(?=[⁰¹²³⁴⁵⁶⁷⁸⁹]*[⁺⁻])/g, "")),
            ]]
          : [];
      const glyphs = ids.flatMap((id) => blockGlyphs({ lines: [id] }, lines, raw));
      for (const quantity of text ? [...unitFormulas(text, glyphs), ...greekMatches(text, glyphs), ...letters] : [])
        if (!spans.some(([a, b]) => quantity[0] < b && a < quantity[1])) spans.push(quantity);
      for (const [start, end, latex, given] of spans.sort((a, b) => a[0] - b[0]))
        try {
          const chosen = given ?? rowFragment(glyphs, Array.from(text).slice(start, end).join(""), text, start);
          formulas.push({
            start,
            end,
            latex: underlineSpecies(latex, chosen),
            box: mathBounds(chosen),
            font_family: chosen[0].font.split(",")[0],
            font_size: Math.max(...chosen.map((g) => g.size)),
            bounds_evidence: boundsEvidence(chosen),
          });
        } catch {}
      if (formulas.length === 1 && formulas[0].start === 0 && formulas[0].end === Array.from(text).length)
        block.kind = "equation";
      if (text) rendered.set(block, { text, formulas });
      continue;
    }
    const line = lines[block.lines[0]],
      text = scriptText(line),
      anchors = blockGlyphs(block, lines, raw),
      matches = [];
    // Notation with letter or symbol scripts (Mr, ΔH⦵c, ∆H o) is one LaTeX
    // line; a quantity or unit closing it is \pu: "ΔH⦵c / kJ mol⁻¹",
    // "∆H o = –92 kJ mol⁻¹". Labels always; other lines when no word is left
    // outside their quantities.
    const units = uprightQuantities(text, anchors),
      closing = units.at(-1)?.[1] === Array.from(text).length ? units.at(-1) : null,
      words = Array.from(text).filter((_, index) => !units.some(([a, b]) => index >= a && index < b)).join("");
    let whole = null;
    if (anchors.length && (block.owner || !/\p{L}{2,}/u.test(words))) {
      if (closing)
        try {
          const left = Math.min(...rowFragment(anchors, Array.from(text).slice(closing[0], closing[1]).join(""), text, closing[0]).map((g) => g.bbox[0]));
          const before = spansBefore(line, raw[block.lines[0]] ?? [], left),
            plainHead = before.map((span) => span.decoded_text ?? span.text).join("").match(/^\s*([Δ∆δ]?)\s*([A-Za-z])\s*(⦵?)\s*=\s*$/),
            // A script-less symbol "∆H =" before the quantity, or "∆H⦵ =" with
            // a full-size standard-state sign.
            head = scriptLineLatex({ spans: before }) ??
              (plainHead ? (plainHead[1] ? (plainHead[1] === "δ" ? "\\delta " : "\\Delta ") : "") + plainHead[2] + (plainHead[3] ? "^{\\ominus}" : "") + " =" : null);
          if (head) whole = head + (/=$/.test(head) ? " " : "\\ ") + closing[2];
        } catch {}
      whole ??= scriptLineLatex(line);
    }
    // A choice printed as one expression under a drawn radical, 2I√(2πα):
    // symbols, digits and operators only, no upright word (italic gx,
    // scripts such as v_esc and function names such as sin are maths).
    const full = Math.max(0, ...line.spans.map((span) => span.size)),
      word = line.spans.some((span) => span.size >= full * 0.85 && !(span.flags & 2) &&
        ((span.decoded_text ?? span.text).match(/[A-Za-z]{2,}/g) ?? []).some((run) => !/^(?:sin|cos|tan|ln|log|exp)$/.test(run)));
    if (!whole && block.choice && anchors.length && line.spans.some((span) => span.font === "drawn outline") &&
        /^[\p{L}\d\s√×+\-−–=().]+$/u.test(text) && !word)
      whole = partReading([block], lines, raw).latex;
    // A choice that is one expression of variables: italic letters, Greek in a
    // symbol font, function names, digits, scripts and operators (2θ,
    // ω x₀ cos ω t). An upright letter (a unit) or word keeps it prose.
    const symbols = anchors.filter((glyph) => /\p{L}/u.test(glyph.c)),
      variable = (glyph) => slanted(glyph) || (/[\u0370-\u03ff\u00b5]/u.test(glyph.c) && /symbol/i.test(glyph.font));
    if (!whole && block.choice && symbols.length && !units.length && /^[\p{L}\d\s×+\-−–=().₀-₉⁰-⁹⁺⁻]+$/u.test(text) &&
        symbols.some(variable) &&
        line.spans.every((span) => span.flags & 2 || ((span.decoded_text ?? span.text).match(/[A-Za-z]+/g) ?? []).every((run) => /^(?:sin|cos|tan|ln|log|exp)$/.test(run))) &&
        symbols.every((glyph) => variable(glyph) || /[A-Za-z]/.test(glyph.c)))
      whole = partReading([block], lines, raw).latex;
    // A label that is a function of one variable alone, an axis's "sin θ":
    // the name upright, the variable slanted or Greek.
    const named = !whole && !block.choice && /^(sin|cos|tan|ln|lg|log|exp)\s*\p{L}$/u.exec(text);
    if (named && symbols.length === named[1].length + 1 && variable(symbols.at(-1)) && !symbols.slice(0, -1).some(slanted))
      whole = partReading([block], lines, raw).latex;
    if (whole) matches.push([0, Array.from(text).length, whole]);
    else if (block.owner) {
      const variables = [...greekMatches(text, anchors), ...variableMatches(line, text, anchors)];
      if (anchors.length && (units.length || variables.length)) matches.push(...units);
      else {
        rendered.set(block, { text, formulas: [] });
        continue;
      }
    }
    const algebra = block.choice
      ? text.match(/^([A-Z])\s*=\s*([A-Z])\s*([×÷−–*/+\-])\s*([A-Z])$/)
      : null;
    if (matches.length);
    else if (algebra)
      matches.push([
        0,
        Array.from(text).length,
        algebra[1] +
          " = " +
          algebra[2] +
          " " +
          operatorLatex(algebra[3]) +
          " " +
          algebra[4],
      ]);
    else if (sentenceEquation(text))
      matches.push(sentenceEquation(text));
    else if (
      (text.includes("→") &&
        Array.from(text).some((char) => subscripts.includes(char))) ||
      // A line that is wholly an equation of charged species and electrons,
      // without subscripts: Al⁺(g) → Al³⁺(g) + 2e⁻.
      chemicalEquation(text)?.text === text.trim()
    ) {
      // A label before the equation ("Step 3:", "vanadium:") stays text.
      const equation = chemicalEquation(text),
        label = equation ? Array.from(text).slice(0, equation.start).join("") : "";
      if (equation && /^\S[^→]*:\s*$/u.test(label))
        matches.push([equation.start, equation.start + Array.from(equation.text).length, "\\ce{" + mhchemSource(equation.text) + "}"]);
      else matches.push([0, Array.from(text).length, reactionLatex(line)]);
    }
    else if (
      chemicalOptions &&
      block.choice &&
      optionCandidates.get(block.choice) === text
    )
      matches.push([0, Array.from(text).length, chemicalLatex(text)]);
    else
      for (const span of unitFormulas(text, anchors))
        if (!matches.some(([a, b]) => span[0] < b && a < span[1])) matches.push(span);
    // Inline symbols with letter scripts in prose: "combustion, ΔH⦵c, of".
    // (One printed several times is read at each, when the text has it as often.)
    const clusters = scriptClusters(line), reached = new Map();
    for (const [cluster, latex] of clusters) {
      const at = text.indexOf(cluster, reached.get(cluster) ?? 0);
      if (at < 0 || text.split(cluster).length - 1 !== clusters.filter(([other]) => other === cluster).length) continue;
      reached.set(cluster, at + cluster.length);
      const start = Array.from(text.slice(0, at)).length,
        end = start + Array.from(cluster).length;
      if (!matches.some(([a, b]) => start < b && a < end)) matches.push([start, end, latex]);
    }
    for (const variable of [...greekMatches(text, anchors), ...variableMatches(line, text, anchors)])
      if (!matches.some(([a, b]) => variable[0] < b && a < variable[1])) matches.push(variable);
    matches.sort((a, b) => a[0] - b[0]);
    // A variable with "=", "<" or ">" and a plain number after it, before a word or a
    // stop, is one formula: "At t = 0 the object is at rest", "If ΔG⦵= 0, then".
    for (const [at, match] of matches.entries()) {
      const [start, end, latex] = match, chars = Array.from(text),
        value = /^\s*([=<>])\s*([-−–]?\d+(?:\.\d+)?)(?=$|[,;)]|\.(?:\s|$)|\s+(?:\p{Ll}{2,}|a\s))/u.exec(chars.slice(end).join(""));
      if (!value || !/^(?:\\Delta ?|[Δ∆] ?)?(?:[A-Za-z\u0391-\u03a9\u03b1-\u03c9]|\\(?!ce\b|pu\b|text\b)[A-Za-z]+ ?)(?:[\^_]\{(?:[^{}]|\{[^{}]*\})*\})*$/.test(latex) || /\p{L}/u.test(chars[start - 1] ?? "")) continue;
      const last = end + Array.from(value[0]).length;
      if (matches[at + 1] && matches[at + 1][0] < last) continue;
      matches[at] = [start, last, latex + value[1] + value[2].replace(/[−–]/, "-")];
    }
    // Two symbols with only "=", "<" or ">" between them are one formula:
    // "between t = 0 and t = 2T".
    for (let at = 0; at + 1 < matches.length; at++) {
      const [start, end, latex] = matches[at], [next, last, other] = matches[at + 1], term = /^(?:\d+(?:\.\d+)?)?(?:[Δ∆] ?)?(?:[A-Za-z\u0391-\u03a9\u03b1-\u03c9]|\\(?!ce\b|pu\b|text\b)[A-Za-z]+ ?)(?:[\^_]\{(?:[^{}]|\{[^{}]*\})*\})*$/,
        sign = /^\s*([=<>])\s*$/.exec(Array.from(text).slice(end, next).join(""));
      // (Not a side of a longer equation: "u_X + u_Y = v_X + v_Y" stays as it is.)
      const signed = /[+\-−–×÷=<>*\/]\s*$/u.test(Array.from(text).slice(0, start).join("")) || /^\s*[+\-−–×÷=<>*\/]/u.test(Array.from(text).slice(last).join(""));
      if (!sign || signed || !term.test(latex) || !term.test(other)) continue;
      matches.splice(at, 2, [start, last, latex + sign[1] + other]);
      at--;
    }
    const formulas = [];
    for (const [start, end, latex, given] of matches) {
      if (!anchors.length) continue;
      let chosen = given;
      if (!chosen) try {
        chosen =
          start === 0 && end === Array.from(text).length
            ? anchors
            : rowFragment(
                anchors,
                Array.from(text).slice(start, end).join(""),
                text,
                start,
              );
      } catch {
        continue;
      }
      const families = new Map();
      for (const glyph of chosen) {
        const name = glyph.font.split(",")[0];
        families.set(name, (families.get(name) ?? 0) + 1);
      }
      formulas.push({
        start,
        end,
        latex: underlineSpecies(latex, chosen),
        box: mathBounds(chosen),
        font_family: [...families].sort((a, b) => b[1] - a[1])[0][0],
        font_size: Math.max(...chosen.map((g) => g.size)),
        bounds_evidence: boundsEvidence(chosen),
      });
    }
    if (
      formulas.length &&
      formulas[0].start === 0 &&
      formulas[0].end === Array.from(text).length
    )
      block.kind = "equation";
    rendered.set(block, { text, formulas });
  }
  // An expression closing with "=" and the expression printed straight after
  // it on its row are one equation: \frac{V_{\text{p}}}{V_{\text{s}}} = \frac{N_{\text{p}}}{N_{\text{s}}}.
  for (const left of [...layout]) {
    const a = rendered.get(left);
    if (!layout.includes(left) || left.kind !== "equation" || left.owner || a?.formulas?.length !== 1 || !/=$/.test(a.formulas[0].latex.trim()) ||
        a.formulas[0].start !== 0 || a.formulas[0].end < Array.from(a.text.trimEnd()).length)
      continue;
    const tall = (block) => block.box[3] - block.box[1],
      right = layout.find((other) => {
        const b = rendered.get(other);
        return other !== left && other.kind === "equation" && !other.owner &&
          (other.choice ?? null) === (left.choice ?? null) && b?.formulas?.length === 1 &&
          b.formulas[0].start === 0 && b.formulas[0].end === Array.from(b.text).length &&
          other.box[0] >= left.box[2] - 1 && other.box[0] - left.box[2] <= Math.min(tall(left), tall(other)) * 0.5 &&
          Math.min(other.box[3], left.box[3]) - Math.max(other.box[1], left.box[1]) > Math.min(tall(left), tall(other)) * 0.5;
      });
    if (!right) continue;
    const b = rendered.get(right),
      text = a.text.trimEnd() + " " + b.text;
    rendered.set(left, {
      text,
      formulas: [{
        ...a.formulas[0],
        start: 0,
        end: Array.from(text).length,
        latex: a.formulas[0].latex.trim() + " " + b.formulas[0].latex,
        box: union([a.formulas[0].box, b.formulas[0].box]),
      }],
    });
    left.lines = [...left.lines, ...right.lines];
    left.box = union([left.box, right.box]);
    layout.splice(layout.indexOf(right), 1);
    rendered.delete(right);
  }
  // A reaction and its enthalpy change printed on one row are one statement:
  // \ce{2H2(g) + CO(g) <=> CH3OH(g)} \qquad \Delta H^{\ominus} = \pu{-92 kJ mol-1}.
  // The enthalpy change may be read as prose with formula spans ($\Delta H$ =
  // $\pu{-49 kJ mol-1}$) or name a value by an upright letter (ΔH = W).
  const statement = (other, b) => {
    if (!/^[Δ∆]/.test(b?.text ?? "") || !b.formulas?.length) return null;
    if (other.kind === "equation" && b.formulas.length === 1) return b.formulas[0].latex;
    if (other.kind !== "text" || b.formulas[0].start !== 0 || !b.text.includes("=")) return null;
    const chars = Array.from(b.text);
    let latex = "", at = 0;
    for (const formula of b.formulas) {
      const gap = chars.slice(at, formula.start).join("");
      if (!/^\s*=?\s*$/.test(gap)) return null;
      latex += (gap.includes("=") ? " = " : gap ? " " : "") + formula.latex;
      at = formula.end;
    }
    const tail = chars.slice(at).join("").match(/^\s*(?:=\s*([A-Z]))?\s*$/);
    return tail ? latex + (tail[1] ? " = \\text{" + tail[1] + "}" : "") : null;
  };
  for (const left of [...layout]) {
    const a = rendered.get(left);
    if (!layout.includes(left) || left.kind !== "equation" || left.owner || a?.formulas?.length !== 1 || !a.formulas[0].latex.startsWith("\\ce{"))
      continue;
    const height = left.box[3] - left.box[1],
      right = layout.find((other) => {
        const b = rendered.get(other);
        return other !== left && !other.owner &&
          (other.choice ?? null) === (left.choice ?? null) && statement(other, b) &&
          other.box[0] >= left.box[2] &&
          Math.min(other.box[3], left.box[3]) - Math.max(other.box[1], left.box[1]) > height * 0.5;
      });
    if (!right) continue;
    const b = rendered.get(right),
      text = a.text + "  " + b.text;
    rendered.set(left, {
      text,
      formulas: [{
        ...a.formulas[0],
        start: 0,
        end: Array.from(text).length,
        latex: a.formulas[0].latex + " \\qquad " + statement(right, b),
        box: union([a.formulas[0].box, ...b.formulas.map((formula) => formula.box)]),
      }],
    });
    left.lines = [...left.lines, ...right.lines];
    left.box = union([left.box, right.box]);
    layout.splice(layout.indexOf(right), 1);
    rendered.delete(right);
  }
  // Text stacked over a drawn arrow of a reaction is its condition:
  // \ce{CH3CHBrCH3 ->[{reagent P}] Q ->[Br2(l)] CH3CHBrCH2Br}.
  for (const block of [...layout]) {
    const a = rendered.get(block);
    if (!layout.includes(block) || block.kind !== "equation" || block.owner || a?.formulas?.length !== 1 || !a.formulas[0].latex.startsWith("\\ce{"))
      continue;
    const arrows = block.lines
      .flatMap((id) => lines[id].spans)
      .filter((span) => span.drawn && /^[→←⇌⇋]\s*$/.test(span.text))
      .sort((p, q) => p.bbox[0] - q.bbox[0]);
    const tokens = [...a.formulas[0].latex.matchAll(/<=>|<-|->/g)];
    if (!arrows.length || arrows.length !== tokens.length) continue;
    const height = block.box[3] - block.box[1],
      taken = [],
      conditions = arrows.map(({ bbox }) => {
        const stack = [];
        let top = bbox[1];
        for (;;) {
          const next = layout.find((other) =>
            other !== block && !other.owner && !taken.includes(other) && !stack.includes(other) &&
            ["text", "equation"].includes(other.kind) && (other.choice ?? null) === (block.choice ?? null) &&
            bbox[0] <= centre(other.box)[0] && centre(other.box)[0] <= bbox[2] &&
            other.box[3] <= top + 1 && top - other.box[3] <= height * 0.6);
          if (!next) break;
          stack.unshift(next);
          top = next.box[1];
        }
        taken.push(...stack);
        // Formulas stay chemistry; runs of words are one text group.
        const parts = [];
        for (const other of stack) {
          const b = rendered.get(other),
            whole = b?.formulas?.length === 1 && b.formulas[0].start === 0 && b.formulas[0].end === Array.from(b.text).length;
          if (whole && b.formulas[0].latex.startsWith("\\ce{")) parts.push({ ce: b.formulas[0].latex.slice(4, -1) });
          // (An enthalpy change with its scripts, ΔH⦵, is maths there.)
          else if (whole && /[_^]/.test(b.formulas[0].latex)) parts.push({ ce: "$" + b.formulas[0].latex + "$" });
          else {
            const words = (b?.text ?? other.lines.map((id) => normalize(lines[id])).join(" ")).trim();
            if (parts.at(-1)?.text) parts.at(-1).text += " " + words;
            else parts.push({ text: words });
          }
        }
        return parts.map((part) => part.ce ?? "{" + part.text + "}").join(" ");
      });
    if (!taken.length) continue;
    let index = 0;
    const latex = a.formulas[0].latex.replace(/<=>|<-|->/g, (arrow) => {
      const condition = conditions[index++];
      return condition ? arrow + "[" + condition + "]" : arrow;
    });
    rendered.set(block, { ...a, formulas: [{ ...a.formulas[0], latex, box: union([a.formulas[0].box, ...taken.map((other) => other.box)]) }] });
    block.lines = [...block.lines, ...taken.flatMap((other) => other.lines)];
    block.box = union([block.box, ...taken.map((other) => other.box)]);
    for (const other of taken) {
      layout.splice(layout.indexOf(other), 1);
      rendered.delete(other);
    }
  }
  const readingPosition = (block) => {
    const group = block.owner ?? block;
    // A choice table reads row by row, each row's cells left to right: a
    // subscript's lower box must not move a cell after its neighbour.
    const row = group.cellBlocks?.length && block !== group
      ? group.cells.findIndex((cells, index) => index && cells[0] === block.choice)
      : -1;
    if (group.cellBlocks?.length && (block === group || row > 0))
      return [Math.round(group.box[1] / 12) * 4, group.box[0], Number(block !== group), row, block.box[0]];
    return ["figure", "graph"].includes(group.kind)
      ? [
          Math.round(group.box[1] / 12) * 4,
          group.box[0],
          Number(Boolean(block.owner)),
          Math.round(centre(block.box)[1] / 3),
          block.box[0],
        ]
      : [Math.round(centre(block.box)[1] / 3), block.box[0], 0, 0, 0];
  };
  // A raised degree sign is \circ (60°, °C after a solidus), never a bare
  // ° in a superscript.
  for (const value of rendered.values())
    for (const formula of value.formulas ?? [])
      formula.latex = formula.latex.replace(/\^\{°\}(?:([CF])(?![A-Za-z]))?/g, (_, unit) => "^{\\circ}" + (unit ? "\\mathrm{" + unit + "}" : ""));
  layout.sort((a, b) => {
    const left = readingPosition(a),
      right = readingPosition(b);
    for (let index = 0; index < left.length; index++)
      if (left[index] !== right[index]) return left[index] - right[index];
    return 0;
  });
  return { blocks: layout, rendered };
}
