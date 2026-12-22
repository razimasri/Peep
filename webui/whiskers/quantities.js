// Physical quantities as mhchem \pu: a number (optionally × 10ⁿ, or a bare
// power of ten) with its unit, marked as one quantity so a reader or an AI
// knows the value and the unit, and a remixer knows what may change.
// \pu{7.2E-8 C} prints 7.2 × 10⁻⁸ C (capital E gives ×); the micro prefix stays
// the micro sign µ, printed upright (\mu would be the Greek variable). A bare
// integer before a capital unit ("2 A") is ambiguous with a label; it is read
// as a quantity, since option letters arrive as their own blocks. Digit
// groups ("36 000") are one number, written without separators.
import { superscripts } from "./scripts.js";

const plain = (value) =>
  Array.from(value, (char) => {
    const index = superscripts.indexOf(char);
    return index < 0 ? char : "0123456789+-"[index];
  }).join("");
const power = "[" + superscripts + "]+",
  // Prefixed SI units, then units that take no prefix here.
  unitToken =
    "(?:(?:[pnµμmcdkMG])?(?:mol|Pa|Hz|eV|Wb|m|g|s|A|J|W|N|V|C|F|Ω|l|L|T)|rad|min|h|K|°C)",
  tokenPower = "(?:⁻?[¹²³⁴])?",
  // Later tokens after a space carry a power or are words (mol, kg), so a
  // single letter after a quantity ("2 m A") is not taken as part of its unit.
  laterToken =
    "(?:" + unitToken + "⁻?[¹²³⁴]|(?:[pnµμmcdkMG])?(?:mol|Pa|Hz|eV|Wb)|rad" + tokenPower + "|[kcdmµμ][gmsAJWNVCF]" + tokenPower + ")",
  // A thin space joins the tokens of one compound unit ("2.0 N s", "kg m²"):
  // typesetters print it inside units, never between a unit and a label.
  thinToken = "[\u2009\u200a\u202f]" + unitToken + tokenPower,
  joined = "(?: ?/ ?" + unitToken + tokenPower + "| " + laterToken + "|[\u2009\u200a\u202f]" + laterToken + "|" + thinToken + ")*",
  pattern = new RegExp(
    "(?<![\\p{L}\\p{N}.,])" +
      "(?:([+–−-]?(?:\\d{1,3}(?:[ \\u2009\\u202f]\\d{3})+|\\d+)(?:\\.\\d+)?)(?:\\s*×\\s*10(" + power + "))?|10(" + power + "))" +
      "[ \\u2009\\u200a]?" +
      "(" + unitToken + tokenPower + joined + ")" +
      "(?![\\p{L}\\p{N}" + superscripts + "])",
    "gu",
  );
// A unit printed alone ("speed / m s⁻¹", "cm³") is notation when it has a power.
const bareUnit = new RegExp(
  "(?<![\\p{L}\\p{N}" + superscripts + "])" + unitToken + tokenPower + joined +
    "(?![\\p{L}\\p{N}" + superscripts + "])",
  "gu",
);
const unitLatex = (unit) =>
  unit
    .replace(/ ?\/ ?/g, "/")
    .replace(/[\u2009\u200a\u202f]/g, " ")
    .replace(/μ/g, "µ")
    .replace(new RegExp("[" + superscripts + "]+", "g"), plain);

// The \pu latex for text that is only a unit ("cm", "m s⁻¹"), else null.
const wholeUnit = new RegExp("^(?:" + bareUnit.source + ")$", "u");
// An answer space's unit printed after it: an SI unit as \pu{…}, a bare
// percentage sign as \% (the chart caption form).
export const answerUnit = (text) => String(text ?? "").trim() === "%" ? "\\%" : unitOnly(text);

export function unitOnly(text) {
  const unit = String(text ?? "").trim();
  return unit && wholeUnit.test(unit) ? "\\pu{" + unitLatex(unit) + "}" : null;
}

// [start, end, latex] in code points for each quantity in text.
export function quantitySpans(text) {
  const quantities = [...text.matchAll(pattern)].map((match) => {
    const [, number, exponent, bare, unit] = match,
      value = number ? number.replace(/^[–−]/, "-").replace(/[ \u2009\u202f]/g, "") + (exponent ? "E" + plain(exponent) : "") : "10^{" + plain(bare) + "}",
      start = Array.from(text.slice(0, match.index)).length;
    return [start, start + Array.from(match[0]).length, "\\pu{" + value + " " + unitLatex(unit) + "}"];
  });
  const units = [...text.matchAll(bareUnit)].flatMap((match) => {
    const start = Array.from(text.slice(0, match.index)).length,
      end = start + Array.from(match[0]).length;
    return new RegExp("[" + superscripts + "]").test(match[0]) &&
      !quantities.some(([a, b]) => start < b && a < end)
      ? [[start, end, "\\pu{" + unitLatex(match[0]) + "}"]]
      : [];
  });
  return [...quantities, ...units].sort((a, b) => a[0] - b[0]);
}

// "time / s" is quantity "time" in unit \pu{s}; null when not that convention.
export function headerQuantity(text) {
  const match = String(text ?? "").trim().match(/^(.*?\p{L}.*?)\s+\/\s+(.+)$/u) ??
    String(text ?? "").trim().match(/^(.*?\p{L}.*?)\/(.+)$/u);
  const unit = match && unitOnly(match[2]);
  return unit ? { quantity: match[1].trim(), unit } : null;
}
