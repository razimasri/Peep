// Inline notation in written question text: nuclides, standard form, units with
// powers and scripted variables. Each block keeps its plain text; a formula span
// says how those characters are typeset.
import { union, within } from "./geometry.js";
import { nuclides } from "./nuclides.js";
import { superscripts, subscripts } from "./scripts.js";
import { chemicalSpans } from "./chemistry.js";
import { quantitySpans } from "./quantities.js";

// One spelling for scripts and for the dashes printed as minus signs.
const plain = (char) => {
  if (/[–−]/.test(char)) return "-";
  const index = Math.max(superscripts.indexOf(char), subscripts.indexOf(char));
  return index < 0 ? char : "0123456789+-"[index];
};
const italic = (span) =>
  Boolean(span.flags & 2) || /italic|oblique/i.test(span.font ?? "");
function letters(text, span) {
  if (span.flags & 16 || /bold/i.test(span.font ?? ""))
    return "\\mathbf{" + text + "}";
  if (!italic(span)) return "\\mathrm{" + text + "}";
  return text.length === 1 ? text : "\\mathit{" + text + "}";
}
// The stored text's characters with their source glyphs, or null when the text
// cannot be matched to its source exactly once.
function placeGlyphs(value, glyphs) {
  const source = glyphs
      .filter((glyph) => glyph.c.trim())
      .flatMap((glyph) => Array.from(glyph.c, (c) => [plain(c), glyph])),
    chars = Array.from(value, (c) => ({ c, glyph: null })),
    printed = chars.filter(({ c }) => c.trim());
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
      placed.set(owner, [
        ...(before[0]?.before ?? []),
        ...Array.from(name, (c) => ({ c, glyph: null, formula })),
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
// mhchem equation, built from the nuclide groups in printed order:
// \ce{^{238}_{92}U -> ^{$x$}_{90}Th + ^{4}_{2}$\alpha$}. Only when every
// glyph of the row's pieces is a nuclide's or an operator's.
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
      const found = [...nuclides(glyphs)],
        members = new Set(found.flatMap(({ group }) => [...group])),
        operators = glyphs.filter((glyph) => !members.has(glyph));
      if (found.length < 2 || operators.some((glyph) => !/^[+→]$/.test(glyph.c)) ||
        operators.filter((glyph) => glyph.c === "→").length !== 1)
        continue;
      const left = (item) => item.group ? Math.min(...[...item.group].map((glyph) => glyph.bbox[0])) : item.bbox[0],
        items = [...found, ...operators].sort((a, b) => left(a) - left(b));
      if (!items.every((item, index) => Boolean(item.group) === (index % 2 === 0)) || items.length % 2 === 0)
        continue;
      const value = items.map((item) => item.group ? item.text : item.c).join(" "),
        latex = "\\ce{" + items.map((item) =>
          item.group ? item.latex.slice(4, -1) : item.c === "→" ? "->" : "+").join(" ") + "}";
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
function inlineQuantities(value, glyphs) {
  // Chemistry first, so a formula is never read as a quantity or a variable.
  const chemistry = chemicalSpans(value);
  const matches = [
    ...[...value.matchAll(quantity)].map((match) => [
      match,
      (match[1] ? match[1] + " \\times " : "") + "10" + power(match[2]),
    ]),
    // A number with its unit is one \pu quantity (quantities.js).
    ...quantitySpans(value).map(([start, end, latex]) => {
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
  const chars = matches.length || chemistry.length ? placeGlyphs(value, glyphs) : null;
  if (!chars) return [];
  const formulas = chemistry.flatMap(([start, end, latex]) => {
    const own = chars.slice(start, end).flatMap(({ glyph }) => glyph ?? []);
    // Formulas are printed upright; italic letters are variables.
    return own.length && !own.some((glyph) => /italic|oblique/i.test(glyph.font)) ? [formulaSpan(start, end, latex, own)] : [];
  });
  return formulas.concat(matches.flatMap(([match, latex, isUnit]) => {
    const start = Array.from(value.slice(0, match.index)).length,
      end = start + Array.from(match[0]).length,
      own = chars.slice(start, end).flatMap(({ glyph }) => glyph ?? []);
    // Units are printed upright; an italic m or s is a variable.
    if (isUnit && own.some((glyph) => /italic|oblique/i.test(glyph.font)))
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
    if (!base || !/^[A-Za-z]{1,8}$/.test(script)) continue;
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
        drop < 0 ? spans[index - 1].match(/(?<![\d.])\d+$/)?.[0] : null;
    if (!symbol && !number) continue;
    if (drop < 0 && (!italic(span) || script.length > 1)) continue;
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
        letters(script, span) +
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
      ),
    );
    const found = [];
    let source = "";
    for (const id of block.lines) {
      if (!lines[id]) continue;
      for (const item of lineScripts(lines[id], raw[id] ?? [])) {
        // A built-up expression already owns its scripts. Its reading order
        // need not match concatenated source lines (e.g. summation limits).
        if (formulas.get(block)?.some((span) => within(span.box, item.box))) continue;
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
    if (!found.length) continue;
    // Match the stored text to its source exactly, ignoring only spacing and
    // scripts already converted to Unicode.
    const places = Array.from(text.get(block) ?? "")
      .map((char, index) => [plain(char), index])
      .filter(([char]) => char.trim());
    const stored = places.map(([char]) => char).join(""),
      at = source.indexOf(stored);
    if (!stored || at < 0 || source.indexOf(stored, at + 1) >= 0) {
      unplaced += found.length;
      continue;
    }
    const variables = [];
    for (const item of found) {
      const first = item.start - at,
        last = item.end - at - 1;
      // A variable outside the stored text belongs to another block.
      if (first < 0 || last >= places.length) continue;
      variables.push({
        ...item,
        start: places[first][1],
        end: places[last][1] + 1,
      });
    }
    addSpans(formulas, block, variables);
  }
  return unplaced;
}
