// Based on canonical unicode_map.py at 1ba451e, plus reviewed font encodings.
import { symbolLatin, symbolPrivate } from "./glyph-names.js";
const mtExtra = { "\uf083": "\u21cc", "\uf06f": "\u00b0", "\uf065": "\u2299" };
export default {
  // Word maps SymbolMT glyphs to their Symbol codes: "q" prints θ, "W" Ω.
  "SymbolMT": { ...symbolLatin, ...symbolPrivate },
  // SymbolEP is Word's Symbol face under another name, mapped the same way.
  "SymbolEP": { ...symbolLatin, ...symbolPrivate },
  // MathMagic maths fonts print their symbols as Latin codes. Readings from
  // rendered 9231 papers (glyph-outlines.js lists the shapes and where).
  "MMGreekItalic": { "a": "α", "b": "β", "c": "γ", "d": "δ", "i": "θ", "m": "λ", "n": "μ", "P": "Π", "z": "φ", "~": "ω" },
  "MMGreek": { "r": "π" },
  "MMRelation": { "G": "⩽", "H": "⩾", ".": "≈", "/": "≡" },
  "MMNegate": { "!": "≠" },
  "MMBinary": { "#": "×" },
  "MMArrow": { "\"": "→" },
  "MMExtra": { "1": "<", "2": ">" },
  "MMVariable": { "/": "∑", "y": "∫" },
  "MMEtc": { "3": "∞", "f": "…" },
  // Extensible brackets in printable character slots, one pair per size.
  "MMVariableA": { "^": "(", "`": "(", "b": "(", "e": "(", "f": "(", "h": ")", "j": ")", "l": ")", "o": ")", "p": ")", "*": "{" },
  // U+F09F is Wingdings' round bullet, U+F0A7 its small square. Adobe's
  // "Wingdings-Regular" subset gives the same bullet glyph the code "y" (IB
  // Business management May 2024 P2 and ITGS November 2012 P1, rendered).
  "Wingdings": {
    "\uf09f": "•",
    "\uf0a7": "▪",
    // The arrows of the schemes ("PCl5 → ...", 9701_s22_ms_21 p9, rendered).
    "\uf0e0": "→",
    "\uf0e1": "←",
    "": "✓",
    "ü": "✓",
    "": "✗",
    "û": "✗"
  },
  "Wingdings-Regular": {
    "\uf09f": "•",
    "\uf0a7": "▪",
    "y": "•",
    "": "✓",
    "ü": "✓",
    "": "✗",
    "û": "✗"
  },
  "Wingdings2": {
    "": "✓",
    "": "✗"
  },
  // A font named Symbol whose ToUnicode gives private-use Symbol codes
  // (U+F072 prints ρ, U+F0E6 the bracket piece ⎛): only private-use codes are
  // mapped, which are never text (Cambridge 9702 s25 Paper 12 Q4 and Q14).
  "Symbol": symbolPrivate,
  // MathType's MT Extra prints these private-use codes: ⇌ in equilibria, a
  // raised degree ring and the Sun's ⊙ (rendered in IB Chemistry and Physics
  // papers, 2012-2025; glyph-outlines.js lists the shapes and where).
  "MT-Extra": mtExtra,
  // Euclid Math One prints script capitals at private-use codes: U+F052 is
  // the script R of "x ∈ ℛ" and U+F0A0 a blank (9709_s23_ms_13 p11,
  // rendered). Only the codes seen are mapped; awaiting the owner's
  // confirmation.
  "EuclidMathOne": { "\uf052": "\u211b", "\uf0a0": " " },
  // Euclid Math Two prints the slanted "at most" at U+F084 (9231_s24_ms_43
  // p14, rendered: "1.27 ⩽ μ_Y − μ_X ⩽ 2.53"). Only the code seen; awaiting
  // the owner's confirmation.
  "EuclidMathTwo": { "\uf084": "\u2a7d" },
  "MTExtraTiger": mtExtra,
};
