// Physical quantities as mhchem \pu: a number (optionally × 10ⁿ, or a bare
// power of ten) with its unit, marked as one quantity so a reader or an AI
// knows the value and the unit, and a remixer knows what may change.
// \pu{7.2E-8 C} prints 7.2 × 10⁻⁸ C (capital E gives ×); the micro prefix stays
// the micro sign µ, printed upright (\mu would be the Greek variable). A bare
// integer before a capital unit ("2 A") is ambiguous with a label; it is read
// as a quantity, since option letters arrive as their own blocks. Digit
// groups ("36 000") are one number, written without separators. The ohm sign
// U+2126 is the unit Ω; a sign set apart from its number directly after a
// relation ("ΔH = – 49 kJ mol⁻¹") is the number's sign, since a binary minus
// needs a left operand. Electron orbitals ("4s", "1s²": one digit printed tight
// against s) and a symbol directly followed by a bracket ("2A(g)", a species
// and its state) are not quantities.
import { superscripts } from "./scripts.js";

const plain = (value) =>
  Array.from(value, (char) => {
    const index = superscripts.indexOf(char);
    return index < 0 ? char : "0123456789+-"[index];
  }).join("");
const power = "[" + superscripts + "]+",
  // Prefixed SI units, then units that take no prefix here.
  unitToken =
    "(?:(?:[pnµμmcdkMG])?(?:mol|Pa|Hz|eV|Wb|m|g|s|A|J|W|N|V|C|F|Ω|\u2126|l|L|T)|rad|min|h|K|°C|dB)",
  // (Negative powers run on to ⁻¹²: the mol² dm⁻⁶ of an ionic product.)
  tokenPower = "(?:⁻¹[⁰¹²]|⁻?[¹²³⁴]|⁻[⁵⁶⁷⁸⁹])?",
  // Later tokens after a space carry a power or are words (mol, kg), so a
  // single letter after a quantity ("2 m A") is not taken as part of its unit.
  laterToken =
    "(?:" + unitToken + "(?:⁻¹[⁰¹²]|⁻?[¹²³⁴]|⁻[⁵⁶⁷⁸⁹])|(?:[pnµμmcdkMG])?(?:mol|Pa|Hz|eV|Wb)|rad" + tokenPower + "|[kcdmµμ][gmsAJWNVCF]" + tokenPower + ")",
  // A bare one-letter unit after a space is a factor of the compound when
  // another unit follows it ("kg m s⁻¹", "kg m / s"), or, for m, s and K, when
  // the text or clause ends after it ("2.6 N m", "6.3 × 10⁻²² N s.",
  // "kg⁻¹ m⁻¹ s² K"): a label or variable letter is followed by more words.
  space = "[ \\u2009\\u200a\\u202f]",
  clauseEnd = "[.,;:?!)\\]]|\\s*$",
  singleToken =
    " (?:m|s|g|A|J|W|N|V|C|T|K|Ω|\u2126)(?=" + space + laterToken + "| ?/ ?(?:" + unitToken + "|\\()" +
    "|" + space + "[msK](?:" + clauseEnd + "))" + "| [msK](?=" + clauseEnd + ")",
  // A unit group in brackets after a slash: "J / (kg °C)".
  groupToken = " ?/ ?\\(" + unitToken + tokenPower + "(?:" + space + unitToken + tokenPower + ")*\\)",
  // A thin space joins the tokens of one compound unit ("2.0 N s", "kg m²"):
  // typesetters print it inside units, never between a unit and a label.
  thinToken = "[\\u2009\\u200a\\u202f]" + unitToken + tokenPower,
  // A unit set against the one before it under a negative power ("kmh⁻¹").
  gluedToken = unitToken + "⁻[¹²³⁴]",
  joined = "(?:" + groupToken + "| ?/ ?" + unitToken + tokenPower + "| " + laterToken + "|[\\u2009\\u200a\\u202f]" + laterToken + "|" + thinToken + "|" + singleToken + "|" + gluedToken + ")*",
  number = "(?:\\d{1,3}(?:[ \\u2009\\u202f]\\d{3})+|\\d+)(?:\\.\\d+)?",
  // A value with its uncertainty, bracketed or not: "(0.80 ± 0.02) mm",
  // "1.50 ± 0.05 m" (\pu{(0.80 \pm 0.02) mm}); \pu cannot add a power of ten.
  uncertain = "\\([+–−-]?" + number + " ?± ?" + number + "\\)(?!\\s*×)|" + number + " ?± ?" + number + "(?!\\s*×)",
  pattern = new RegExp(
    "(?<![\\p{L}\\p{N}.,])" +
      "(?:(" + uncertain + "|(?:[+–−-]|(?<=[=≈≤≥<>] ?)[+–−-] )?" + number + ")(?:\\s*×\\s*10(" + power + "))?|10(" + power + "))" +
      // A space, thin space or narrow no-break space before the unit.
      "[ \\u2009\\u200a\\u202f]?" +
      "(" + unitToken + tokenPower + joined + ")" +
      "(?![\\p{L}\\p{N}(" + superscripts + "])",
    "gu",
  );
// An electron orbital: one digit printed tight against s, with an optional
// electron count ("4s", "1s²"), not seconds.
const orbital = new RegExp("^[1-7]s[" + superscripts.slice(0, 10) + "]*$", "u");
// Printed tight, a year ending in 0 before s is a decade ("the 1970s"), a whole
// number that opens with 0 is a code ("seat 035C"), and a capital after the
// number a reference names is its letter ("Fig. 4A", "Figs 6A, 6B and 6C").
const decade = /^(?:1\d|20)\d0s$/, code = /^0\d+\p{L}/u,
  tightLetter = /^\d{1,3}[A-Z]$/,
  reference = /(?<!\p{L})(?:Fig(?:ure)?|Table|Photo(?:graph)?|Map|Source|Question|Resource|Extract|Diagram|Chart|Item|Document|Text|Section)s?\.?\s+(?:\d{1,3}[A-Z]\s*(?:,|and|or|to|[&–-])\s*)*$/iu;
// A whole number before a lone capital counts letters where the same text
// counts another in the plural ("at least 2 Os and at least 1 T").
const letterCount = /^\d{1,2} [A-Z]$/, counted = /(?<![\p{L}\p{N}.,])\d{1,2} [A-Z]s(?!\p{L})/u;
const named = ({ 0: match, index, input }) => decade.test(match) || code.test(match) ||
  (tightLetter.test(match) && reference.test(input.slice(0, index))) ||
  (letterCount.test(match) && counted.test(input));
// A unit printed alone ("speed / m s⁻¹", "cm³") is notation when it has a power;
// one directly followed by a bracket is a function ("g⁻¹(x)", an inverse).
const bareUnit = new RegExp(
  "(?<![\\p{L}\\p{N}" + superscripts + "])" + unitToken + tokenPower + joined +
    "(?![\\p{L}\\p{N}(" + superscripts + "])",
  "gu",
);
// After a word, one capital to the power −1 is as printed ("Find A⁻¹", a
// matrix's inverse), not a unit as it is after a solidus ("1/I / A⁻¹").
const inverse = /^[A-Z]⁻¹$/u;
// Unit symbols printed together before a negative power are a compound by
// convention: "kmh⁻¹" is km h⁻¹, and "ms⁻¹" is m s⁻¹ (a rate per millisecond
// is not written ms⁻¹; the space is often only a kern, or not set at all).
// Any other run that is one unit stays one ("mm⁻¹", "mol⁻¹"); "ms" with no
// power stays the millisecond.
const singleUnit = new RegExp("^" + unitToken + "$", "u"),
  unitPair = new RegExp("^(" + unitToken + ")(" + unitToken + ")$", "u");
const separated = (unit) =>
  unit
    .replace(/(?<![\p{L}°])[\p{L}°]+(?=⁻)/gu, (run) =>
      run === "ms" ? "m s" : singleUnit.test(run) ? run : run.match(unitPair)?.slice(1).join(" ") ?? run)
    .replace(new RegExp("([" + superscripts + "])(?=[\\p{L}°])", "gu"), "$1 ");
const unitLatex = (unit) =>
  separated(unit)
    .replace(/ ?\/ ?/g, "/")
    .replace(/[\u2009\u200a\u202f]/g, " ")
    .replace(/μ/g, "µ")
    .replace(/\u2126/g, "Ω")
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

// Where italic letters stand tight before upright letters that run on to a
// negative power (the v of "vms⁻¹", printed v m s⁻¹ with a kern for its
// space): variables, not letters of the unit. italic(index): whether the
// character at a code-point index of text is an italic letter (null when
// its glyph is not known). Returns the indexes of those variables.
export function variablesBeforeUnits(text, italic) {
  const chars = Array.from(text), found = new Set();
  for (let a = 0; a < chars.length; a++) {
    if (!/\p{L}/u.test(chars[a]) || /\p{L}/u.test(chars[a - 1] ?? "")) continue;
    let b = a;
    while (b < chars.length && /\p{L}/u.test(chars[b])) b++;
    if (chars[b] !== "⁻" || b - a < 2) continue;
    let s = a;
    while (s < b && italic(s) === true) s++;
    if (s === a || s === b) continue;
    let upright = true;
    for (let k = s; k < b; k++) upright &&= italic(k) === false;
    if (upright && wholeUnit.test(chars.slice(s, b).join("") + "⁻¹")) for (let k = a; k < s; k++) found.add(k);
  }
  return found;
}

// [start, end, latex] in code points for each quantity in text. variables:
// code-point indexes of letters that are no part of a unit
// (variablesBeforeUnits); a unit may start right after one.
export function quantitySpans(text, variables = null) {
  if (variables?.size) text = Array.from(text, (c, i) => (variables.has(i) ? "\u0001" : c)).join("");
  const quantities = [...text.matchAll(pattern)].filter((match) => !orbital.test(match[0]) && !named(match)).map((match) => {
    const [, number, exponent, bare, unit] = match,
      value = number ? number.replace(/[ \u2009\u202f]/g, "").replace(/^(\(?)[–−]/, "$1-").replace("±", " \\pm ") + (exponent ? "E" + plain(exponent) : "") : "10^{" + plain(bare) + "}",
      start = Array.from(text.slice(0, match.index)).length;
    // (A number under a root is the root's, not the unit's: 40√2 m s⁻¹.)
    if (/[√∛∜]$/.test(text.slice(0, match.index)))
      return [start + Array.from(match[0]).length - Array.from(unit).length, start + Array.from(match[0]).length, "\\pu{" + unitLatex(unit) + "}"];
    return [start, start + Array.from(match[0]).length, "\\pu{" + value + " " + unitLatex(unit) + "}"];
  });
  const units = [...text.matchAll(bareUnit)].flatMap((match) => {
    const start = Array.from(text.slice(0, match.index)).length,
      end = start + Array.from(match[0]).length;
    return new RegExp("[" + superscripts + "]").test(match[0]) &&
      !(inverse.test(match[0]) && /\p{L}{2}\s+$/u.test(text.slice(0, match.index))) &&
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
