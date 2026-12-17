// Variables with printed letter scripts become inline LaTeX. The block keeps its
// plain text; a formula span says how those characters are typeset.
import { union } from "./geometry.js";
import { superscripts, subscripts } from "./scripts.js";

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
// Returns how many recognised variables could not be placed in their text.
export function inlineVariables(blocks, lines, raw, text, formulas) {
  let unplaced = 0;
  for (const block of blocks) {
    if (block.kind !== "text") continue;
    const found = [];
    let source = "";
    for (const id of block.lines) {
      if (!lines[id]) continue;
      for (const item of lineScripts(lines[id], raw[id] ?? []))
        found.push({
          ...item,
          start: item.start + source.length,
          end: item.end + source.length,
        });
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
    const spans = [...(formulas.get(block) ?? [])];
    for (const item of found) {
      const first = item.start - at,
        last = item.end - at - 1;
      // A variable outside the stored text belongs to another block.
      if (first < 0 || last >= places.length) continue;
      const start = places[first][1],
        end = places[last][1] + 1;
      if (!spans.some((span) => span.start < end && start < span.end))
        spans.push({ ...item, start, end });
    }
    if (spans.length)
      formulas.set(
        block,
        spans.sort((a, b) => a.start - b.start),
      );
  }
  return unplaced;
}
