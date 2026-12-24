// Canonical UnicodeRegistry precedence ported at 1ba451e.
// Default data is exported from unicode_map.py; never ship local observations.
import { digest } from "./catalogue.js";

export function unicodeRegistry(defaults, annotations = []) {
  const seen = new Set(),
    replacements = new Map();
  for (const row of annotations) {
    const code =
      typeof row.code === "number"
        ? row.code
        : Number.parseInt(row.code.replace(/^U\+/, ""), 16);
    if (!Number.isInteger(code) || code < 0 || code > 0x10ffff)
      throw new Error("Invalid Unicode annotation code.");
    const key = JSON.stringify([row.font, code]);
    if (seen.has(key))
      throw new Error("Duplicate Unicode annotation for " + key);
    seen.add(key);
    if (
      ["true", "yes", "1"].includes(
        String(row.confirmed).trim().toLowerCase(),
      ) &&
      row.replacement &&
      row.font &&
      !row.font.split("+").at(-1).startsWith("AllAndNone")
    ) {
      replacements.set(key, {
        font: row.font,
        code,
        replacement: row.replacement,
      });
    }
  }
  // Asked for nearly every character several times; the tables never change.
  const known = new Map();
  function normalise(text, font) {
    let read = known.get(font);
    if (!read) known.set(font, read = new Map());
    let value = read.get(text);
    if (value === undefined) read.set(text, value = lookUp(text, font));
    return value;
  }
  function lookUp(text, font) {
    // A subset prefix or a style suffix ("MMGreekItalic,Italic") names the
    // same encoding.
    const base = font?.replace(/^(?:[A-Z]{6}\+)+/, "").replace(/,.*$/, "");
    if (base && base !== font && defaults[base] && !defaults[font]) font = base;
    return Array.from(
      text,
      (char) =>
        replacements.get(JSON.stringify([font, char.codePointAt(0)]))
          ?.replacement ??
        defaults[font]?.[char] ??
        char,
    ).join("");
  }
  const csvField = (value) =>
    /[",\r\n]/.test(value) ? '"' + value.replaceAll('"', '""') + '"' : value;
  return {
    normalise,
    spanText: (span) => span.decoded_text ?? normalise(span.text, span.font),
    async fingerprint() {
      if (!replacements.size) return null;
      const rows = [...replacements.values()].sort((a, b) => {
        // Python compares Unicode code points, not locale-dependent collation.
        const left = Array.from(a.font, (c) => c.codePointAt(0));
        const right = Array.from(b.font, (c) => c.codePointAt(0));
        for (let i = 0; i < Math.min(left.length, right.length); i++) {
          if (left[i] !== right[i]) return left[i] - right[i];
        }
        return left.length - right.length || a.code - b.code;
      });
      const csv =
        "font,code,replacement,confirmed\n" +
        rows
          .map(
            (row) =>
              [
                row.font,
                "U+" + row.code.toString(16).toUpperCase().padStart(4, "0"),
                row.replacement,
                "yes",
              ]
                .map(csvField)
                .join(",") + "\n",
          )
          .join("");
      return digest(new TextEncoder().encode(csv));
    },
  };
}
