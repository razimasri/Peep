// Inline notation in written question text: nuclides, standard form, units with
// powers and scripted variables. Each block keeps its plain text; a formula span
// says how those characters are typeset.
import { union, within } from "./geometry.js";
import { nuclides } from "./nuclides.js";
import { superscripts, subscripts, scriptText, scriptClusters, standardState } from "./scripts.js";
import { chemicalSpans, isElement, mhchem } from "./chemistry.js";
import { textRuns } from "./text-styles.js";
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
// \ce{^{238}_{92}U -> ^{$x$}_{90}Th + ^{4}_{2}\alpha}. Only when every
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
export function inlineQuantities(value, glyphs) {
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
    // Formulas are printed upright; italic letters are variables. Chemistry
    // papers print the l of Cl and Al as an italic script l, telling it from
    // I and 1: after an upright capital it completes the element symbol.
    const variable = (glyph, index) => /italic|oblique/i.test(glyph.font) &&
      !(glyph.c === "l" && own[index - 1] && !/italic|oblique/i.test(own[index - 1].font) && isElement(own[index - 1].c + "l"));
    return own.length && !own.some(variable) ? [formulaSpan(start, end, latex, own)] : [];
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
    found.push({
      start: end - printed,
      end: end + texts[index].replace(/\s/gu, "").length,
      latex: (symbol[1] ? "\\Delta " : "") + symbol[2] + "^{\\ominus}",
      box: union([...(baseGlyphs.length ? baseGlyphs.slice(-printed).map((glyph) => glyph.bbox) : [base.bbox]), span.bbox]),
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
      for (const item of [...lineScripts(lines[id], raw[id] ?? []), ...standardStates(lines[id], raw[id] ?? [])]) {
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
