// Port of importers/text_styles.py and presentation._runs at 1ba451e.
import { matchingBlocks } from "./sequence-matcher.js";

// Whether a glyph record or a span is italic: flagged so, named so, or (a
// glyph in a merged font, which keeps no style) drawn leaning
// (mupdf-evidence.js sets glyph.italic from the outline).
export const isItalic = (item) =>
  item.italic ?? (Boolean(item.flags & 2) || /italic|oblique/i.test(item.font ?? ""));

// Whether a glyph record or a span is bold: flagged so, named so, or (a glyph
// of a converted subset, whose name tells no style) of a face known by its
// widths (mupdf-evidence.js sets glyph.bold from the font).
export const isBold = (item) =>
  item?.bold ?? (Boolean(item?.flags & 16) || /bold/i.test(item?.font ?? ""));

export function fontFamily(font, flags) {
  const name = font.toLowerCase();
  if (!name || name === "allandnone") return null;
  if (flags & 8 || /courier|mono|consolas|typewriter/.test(name))
    return "monospace";
  if (/sans|arial|helvetica|calibri|verdana/.test(name)) return "sans-serif";
  if (flags & 4 || /times|serif|georgia|garamond/.test(name)) return "serif";
  return null;
}

// Which cells of a table are printed bold, from the source lines of each cell
// (a matrix of line ids aligned with the table's cells). A cell is bold only
// when every span of text in it is; null when no cell is, so plain tables
// store nothing.
export function boldCells(cellLines, lines) {
  let any = false;
  const matrix = cellLines.map((row) =>
    row.map((ids) => {
      const spans = (ids ?? [])
        .flatMap((id) => lines[id]?.spans ?? [])
        .filter((span) => (span.decoded_text ?? span.text ?? "").trim());
      const bold =
        spans.length > 0 &&
        spans.every(
          (span) =>
            Boolean((span.flags ?? 0) & 16) || /bold/i.test(span.font ?? ""),
        );
      any ||= bold;
      return bold;
    }),
  );
  return any ? matrix : null;
}

export function textRuns(text, formulas = [], prose = false) {
  const characters = Array.from(text),
    runs = [];
  function append(value) {
    if (!value) return;
    if (prose)
      value = value
        .replace(/\r\n/g, "\n")
        .split(/\n[ \t]*\n/)
        .map((paragraph) => paragraph.replace(/\n/g, " "))
        .join("\n\n");
    runs.push({ text: value });
  }
  let position = 0;
  for (const { start, end, latex } of formulas) {
    if (
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      position > start ||
      start >= end ||
      end > characters.length
    ) {
      throw new Error("Invalid or overlapping math span " + start + ":" + end);
    }
    append(characters.slice(position, start).join(""));
    runs.push({ latex });
    position = end;
  }
  append(characters.slice(position).join(""));
  return runs;
}

export function captureTypography(
  lines,
  text,
  formulas = [],
  { prose = true } = {},
) {
  const evidence = [],
    characters = [],
    styles = [];
  for (const [lineId, line] of lines) {
    const fixedFonts = new Set(
      line.spans.filter((span) => span.fixed_pitch).map((span) => span.font),
    );
    for (const span of line.spans) {
      const saved = { line_id: lineId };
      for (const key of [
        "text",
        "font",
        "flags",
        "size",
        "bbox",
        "fixed_pitch",
        "text_matrix",
        "style_ranges",
        "decoded_text",
      ]) {
        if (key in span) saved[key] = span[key];
      }
      // Turned writing (an axis title up its axis, a slanted name) keeps its
      // direction as a text matrix, y up; level writing records none.
      const [dx, dy] = line.direction ?? [1, 0], turned = span.size > 0 && Math.abs(dy) > 0.01;
      if (!saved.text_matrix && turned) saved.text_matrix = [dx, -dy, dy, dx].map((v) => Math.round(v * span.size * 1000) / 1000 || 0);
      evidence.push(saved);
      const raw = span.decoded_text ?? span.text;
      let value = raw.trim();
      if (/^\s/u.test(raw)) value = " " + value;
      if (/\s$/u.test(raw)) value += " ";
      const font = (span.font ?? "").toLowerCase(),
        flags = span.flags ?? 0;
      const style = {
        bold: Boolean(flags & 16) || font.includes("bold"),
        italic: isItalic(span),
        monospace:
          Boolean(flags & 8) || /courier|mono|consolas|typewriter/.test(font),
      };
      if (span.font) style.source_font = span.font;
      const enoughText =
        Array.from(raw).length >= 8 &&
        new Set(Array.from(raw).filter((c) => c.trim())).size >= 5;
      const measured =
        span.fixed_pitch || (fixedFonts.has(span.font) && !enoughText);
      const family = measured ? "monospace" : fontFamily(font, flags);
      if (family) style.font_family = family;
      if (family === "monospace") style.monospace = true;
      const rawCharacters = Array.from(raw),
        rawStyles = rawCharacters.map(() => ({ ...style }));
      for (const fragment of span.style_ranges ?? []) {
        if (rawCharacters.length !== Array.from(span.text).length) continue;
        const { start, end } = fragment;
        if (
          !Number.isInteger(start) ||
          !Number.isInteger(end) ||
          start < 0 ||
          start >= end ||
          end > rawCharacters.length
        )
          continue;
        for (let position = start; position < end; position++) {
          for (const key of ["bold", "italic", "monospace", "font_family"]) {
            if (key in fragment) rawStyles[position][key] = fragment[key];
          }
        }
      }
      const valueCharacters = Array.from(value),
        valueStyles = valueCharacters.map(() => ({ ...style }));
      for (const match of matchingBlocks(rawCharacters, valueCharacters)) {
        for (let offset = 0; offset < match.size; offset++)
          valueStyles[match.b + offset] = rawStyles[match.a + offset];
      }
      characters.push(...valueCharacters);
      styles.push(...valueStyles);
    }
    characters.push("\n");
    styles.push({});
  }
  const mappings = [],
    sourceStyles = styles.filter(
      (style, index) => characters[index].trim() && Object.keys(style).length,
    );
  for (const normalizeProse of prose ? [false, true] : [false]) {
    for (const run of textRuns(text, formulas, normalizeProse)) {
      if (!run.text) continue;
      const value = Array.from(run.text),
        assigned = value.map(() => ({}));
      for (const match of matchingBlocks(characters, value)) {
        for (let offset = 0; offset < match.size; offset++)
          assigned[match.b + offset] = styles[match.a + offset];
      }
      const runs = [];
      for (let index = 0; index < value.length; index++) {
        const style = assigned[index],
          last = runs.at(-1);
        if (
          last &&
          Object.keys(last).length === Object.keys(style).length + 1 &&
          Object.entries(style).every(([key, value]) => last[key] === value)
        )
          last.text += value[index];
        else runs.push({ text: value[index], ...style });
      }
      const mapping = { text: run.text, runs };
      if (sourceStyles.length && sourceStyles.every((style) => style.monospace))
        mapping.code_line = true;
      if (
        !mappings.some(
          (saved) => JSON.stringify(saved) === JSON.stringify(mapping),
        )
      )
        mappings.push(mapping);
    }
  }
  return { evidence, mappings };
}
