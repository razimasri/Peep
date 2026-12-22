// Source-anchor helpers from cambridge_notation.py and store_paper12_math.py.
import { union } from "./geometry.js";
// A raw glyph starting at or past its line's right edge and reaching beyond
// it is the next line's: MuPDF can list the "×" that opens one line in the
// raw glyphs of the numerator "1 " before it as well.
export function blockGlyphs(block, lines, raw, spaces = false) {
  return block.lines.flatMap((number) => {
    const line = lines[number],
      left = (line.content_box ?? line.bbox)[0] - 0.1,
      right = line.bbox[2];
    return (raw[number] ?? []).filter(
      (glyph) => glyph.origin[0] >= left && (spaces || glyph.c.trim()) &&
        !(glyph.bbox[0] >= right - 0.05 && glyph.bbox[2] > right + 0.05),
    );
  });
}
export const glyphBox = (glyphs) => union(glyphs.map((glyph) => glyph.bbox));
export const mathBounds = (glyphs, extras = []) =>
  union([...glyphs.map((glyph) => glyph.ink_bbox ?? glyph.bbox), ...extras]);
const compact = (value) => value.normalize("NFKC").replace(/\s+/gu, "");
export function glyphsForFragment(glyphs, selected) {
  const expanded = glyphs.flatMap((glyph) =>
    Array.from(compact(glyph.c), (char) => [char, glyph]),
  );
  const needle = compact(selected),
    haystack = expanded.map(([char]) => char).join("");
  const start = haystack.indexOf(needle);
  if (start < 0 || haystack.indexOf(needle, start + 1) >= 0)
    throw new Error(
      "Could not uniquely anchor notation fragment in the source glyphs.",
    );
  const at = Array.from(haystack.slice(0, start)).length;
  return expanded
    .slice(at, at + Array.from(needle).length)
    .map(([, glyph]) => glyph);
}
export function formulaBlock(choice, ids, anchors, text, latex, extras = []) {
  const box = union([glyphBox(anchors), ...extras]);
  const font = anchors.reduce((a, b) => {
    const latinA = /^[A-Za-z]+$/.test(a.c),
      latinB = /^[A-Za-z]+$/.test(b.c);
    return Number(latinB) > Number(latinA) ||
      (latinA === latinB && b.size > a.size)
      ? b
      : a;
  });
  const block = {
    kind: "equation",
    box,
    lines: [...new Set(ids)],
    choice,
    owner: null,
  };
  const formulas = [
    {
      start: 0,
      end: Array.from(text).length,
      latex,
      box: mathBounds(anchors, extras),
      font_family: font.font.split(",")[0].replace(/MT$/, ""),
      font_size: font.size,
      bounds_evidence: anchors.every((glyph) => glyph.ink_bbox)
        ? "glyph_ink"
        : "glyph_boxes",
    },
  ];
  return { block, text, formulas };
}
