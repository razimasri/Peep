// Chemistry in mhchem notation, Peep's one convention for it: \ce{H2SO4},
// \ce{SO4^2-}, \ce{2H2 + O2 -> 2H2O}, \ce{^{16}_{8}O}. A formula marked this way
// says "chemistry" to every later reader, which plain \mathrm{H}_{2}\mathrm{O}
// cannot. Detection in prose favours precision: a missed formula stays text, a
// false one would teach later readers that V₁ or "In" is chemistry.

import { ceParticles } from "./greek.js";
const ELEMENTS = new Set(("H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn " +
  "Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd " +
  "Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf " +
  "Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og").split(" "));
// Elements printed alone with a subscript that are molecules, not physics symbols.
// F₂ and I₂ are left out: physics uses them for forces and currents.
const MOLECULES = new Set(["H2", "N2", "O2", "O3", "Cl2", "Br2", "S8", "P4"]);
const SUB = "₀₁₂₃₄₅₆₇₈₉", SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const digits = (text, from) => Array.from(text, (c) => (from.includes(c) ? String(from.indexOf(c)) : c)).join("");

// mhchem source for chemistry written with Unicode or plain scripts; the
// particle symbols α, β, γ are bare commands (\ce{^{4}_{2}\alpha}).
export function mhchemSource(text) {
  const source = text
    .trim()
    // A printed blank (an omitted product) is a gap, not mhchem subscripts.
    .replace(/_{3,}/g, (run) => "$\\underline{\\hspace{" + Math.round(run.length * 0.3) + "em}}$")
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]*[⁺⁻]|[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (run) =>
      "^{" + digits(run, SUP).replace("⁺", "+").replace("⁻", "-") + "}")
    // Digits alone are mhchem's own subscripts; letters or signs need braces (CₙH₂ₙ₊₂).
    .replace(/[₀₁₂₃₄₅₆₇₈₉ₙₓ₊₋]+/g, (run) => {
      const value = digits(run, SUB).replace(/ₙ/g, "n").replace(/ₓ/g, "x").replace(/₊/g, "+").replace(/₋/g, "-");
      return /^\d+$/.test(value) ? value : "_{" + value + "}";
    })
    .replace(/\s*(?:→|⟶|⟹)\s*/g, " -> ")
    .replace(/\s*(?:⇌|⇄|⥂|⥄)\s*/g, " <=> ")
    .replace(/\s*←\s*/g, " <- ")
    .replace(/\s*[·•]\s*/g, "*")
    .replace(/≡/g, "#")
    .replace(/[−–]/g, "-")
    .replace(/×/g, "$\\times$")
    .replace(/\s+/g, " ");
  return ceParticles(source);
}
export const mhchem = (text) => "\\ce{" + mhchemSource(text) + "}";

// One formula: an optional coefficient, element units (or bracketed groups) with
// subscripts, hydrate parts, then an optional charge and state symbol. A thin
// space before the state is typesetting padding (2ICl (g)); a full space is
// not, since "mass of Mg (g)" names a unit.
const unit = "(?:[A-Z][a-z]?|\\((?:[A-Z][a-z]?[₀-₉]*)+\\))[₀-₉]*";
// Bonds join units inside a structural formula: CH₃CH=CHCH₃, HC≡CH.
const formula = "\\d*(?:" + unit + ")+(?:[=≡](?:" + unit + ")+)*(?:[·•]\\d*(?:" + unit + ")+)*(?:[⁰¹²³⁴⁵⁶⁷⁸⁹]*[⁺⁻])?(?:[\\u2009\\u202f]?\\((?:s|l|g|aq)\\))?";
const token = new RegExp("(?<![\\p{L}\\p{N}_])" + formula + "(?![\\p{L}\\p{N}_])", "gu");
// A complex: a formula in square brackets with its charge outside them,
// [Co(H₂O)₆]²⁺, [CoCl₄]²⁻(aq). Inside, a bracketed ligand may be one of the
// usual lowercase abbreviations ([Ni(en)₃]²⁺). A bracket without a signed
// charge after it is a concentration ([NO₂]², k[CO]) and stays as it is,
// unless it holds a metal with a bracketed ligand: a neutral complex,
// [Pt(NH₃)₂Cl₂], [Cr(H₂O)₃(OH)₃]. A space between the parts inside the
// brackets or before the closing one is a typesetting gap.
const LIGANDS = ["en", "edta", "ox", "py", "bpy", "bipy", "phen"];
const NONMETALS = new Set("H He B C N O F Ne Si P S Cl Ar As Se Br Kr Te I Xe At Rn".split(" "));
const part = "(?:" + unit + "|\\((?:" + LIGANDS.join("|") + ")\\)[₀-₉]*)", gap = "[ \\u2009\\u200a\\u202f]?";
const complexIon = new RegExp("(?<![\\p{L}\\p{N}_\\]])\\d*\\[" + part + "(?:" + gap + part + ")*" + gap +
  "\\]((?:[⁰¹²³⁴⁵⁶⁷⁸⁹]*[⁺⁻])?)(?:\\((?:s|l|g|aq)\\))?(?![\\p{L}\\p{N}_])", "gu");
const neutral = (inside) => {
  const metal = inside.match(/^[A-Z][a-z]?/)?.[0];
  return ELEMENTS.has(metal) && !NONMETALS.has(metal) && inside.includes("(");
};
const joiner = /^\s*(\+|→|⟶|⇌|⇄)\s*$/u;
// An electron in a half-equation (Fe³⁺ + e⁻ → Fe²⁺, 2e⁻) belongs to the
// equation but is never chemistry on its own.
const electron = /(?<![\p{L}\p{N}_])\d*e⁻(?![\p{L}\p{N}_])/gu;

// Whether a token names only real elements, and whether it is clearly chemistry.
// Whether a symbol names an element (a mass number before it is a nuclide).
export const isElement = (symbol) => ELEMENTS.has(symbol);
// An R opening a formula is its alkyl group (RCOOH, RCOONa): the rest decides.
const alkyl = (text) => text.replace(/^(\d*)R(?=[A-Z])/, "$1");
const real = (text) => { const symbols = alkyl(text).match(/[A-Z][a-z]?/g) ?? []; return symbols.length > 0 && symbols.every((s) => ELEMENTS.has(s)); };
function chemical(text) {
  const body = alkyl(text).replace(/^\d+/, "").replace(/[\u2009\u202f]?\((?:s|l|g|aq)\)$/, "");
  const symbols = body.match(/[A-Z][a-z]?/g) ?? [];
  if (!real(body)) return false;
  if (/^[A-Z]{2,}s$/.test(text)) return false; // CDs, PCs, CFCs: plural abbreviations
  if (/[⁺⁻]/.test(body) || /\((?:s|l|g|aq)\)$/.test(text)) return true;
  const runs = body.match(/[₀-₉]+/g) ?? [];
  if (runs.some((run) => run === "₀" || run === "₁")) return false; // v₀, V₁: physics
  if (runs.length) return symbols.length > 1 || MOLECULES.has(digits(body, SUB));
  // Unscripted: at least two elements, one of them a two-letter symbol (NaCl, HCl, MgO).
  return symbols.length > 1 && symbols.some((s) => s.length === 2);
}

// Chemistry in a line of prose: [start, end, latex] in code points. An equation
// (formulas joined by + and an arrow, one of them clearly chemistry) is one span,
// so Fe + S → FeS counts although Fe and S alone would not.
export function chemicalSpans(value, context = "") {
  const complexes = [...value.matchAll(complexIon)]
    .filter((m) => real(m[0].replace(/[\u2009\u202f]?\((?:s|l|g|aq)\)$/, "")) &&
      (m[1] || neutral(m[0].slice(m[0].indexOf("[") + 1))))
    .map((m) => ({ index: m.index, end: m.index + m[0].length, strong: true }));
  // A molecule's symbol that the same text, or the rest of its question
  // (context), also numbers otherwise is one of a series of labels (pins P₁,
  // P₂, P₃ and P₄), not phosphorus.
  const series = (text) => {
    const [, symbol, index] = text.match(/^([A-Z][a-z]?)([₀-₉]+)$/) ?? [];
    return symbol !== undefined && [...(value + "\n" + context).matchAll(new RegExp("(?<![\\p{L}\\p{N}_])" + symbol + "([₀-₉]+)(?![\\p{L}\\p{N}_])", "gu"))]
      .some((m) => m[1] !== index && !MOLECULES.has(digits(symbol + m[1], SUB)));
  };
  const found = [...value.matchAll(token)].filter((m) => real(m[0].replace(/[\u2009\u202f]?\((?:s|l|g|aq)\)$/, "")))
    .map((m) => ({ index: m.index, end: m.index + m[0].length, strong: chemical(m[0]) && !series(m[0]) }))
    .filter((m) => !complexes.some((c) => m.index < c.end && c.index < m.end))
    .concat(complexes, [...value.matchAll(electron)].map((m) => ({ index: m.index, end: m.index + m[0].length, strong: false })))
    .sort((a, b) => a.index - b.index);
  const spans = [], add = (start, end) => spans.push([Array.from(value.slice(0, start)).length,
    Array.from(value.slice(0, end)).length, mhchem(value.slice(start, end).replace(/\[[^\]]*\]/g, (inside) => inside.replace(/[ \u2009\u200a\u202f]+/g, ""))
      .replace(/(?<=[^\s+→⟶⇌⇄])[\u2009\u202f]\((s|l|g|aq)\)/gu, "($1)"))]);
  for (let i = 0; i < found.length; i++) {
    let j = i, arrow = false;
    while (j + 1 < found.length) {
      const between = value.slice(found[j].end, found[j + 1].index).match(joiner);
      if (!between) break;
      arrow ||= between[1] !== "+";
      j++;
    }
    const chain = found.slice(i, j + 1);
    if (arrow && chain.some((f) => f.strong)) { add(chain[0].index, chain.at(-1).end); i = j; }
    else if (found[i].strong) add(found[i].index, found[i].end);
  }
  return spans;
}

// The mhchem latex for text that is one whole formula, complex, electron or
// nuclide of real elements (CH₃, [F₂], 2e⁻, ¹H), else null. Unlike
// chemicalSpans it does not ask whether the formula is clearly chemistry:
// the caller has decided that already.
const wholeFormula = new RegExp("^(?:" + formula + ")$", "u"), wholeComplex = new RegExp("^" + complexIon.source.replace(/^\(\?<![^)]*\)/, "").replace(/\(\?![^)]*\)$/, "") + "$", "u");
export function chemicalFormula(text) {
  if (/^\d*e⁻$/.test(text)) return mhchem(text);
  const nuclide = /^[⁰¹²³⁴⁵⁶⁷⁸⁹]+([A-Z][a-z]?)$/.exec(text);
  if (nuclide) return ELEMENTS.has(nuclide[1]) ? mhchem(text) : null;
  const state = /[\u2009\u202f]?\((?:s|l|g|aq)\)$/;
  // (A lone capital that is no element stands for one: X(NO₃)₂, QCO₃, CDCl₃, D₂O.)
  const symbols = alkyl(text.replace(state, "")).match(/[A-Z][a-z]?/g) ?? [], known = symbols.filter((symbol) => ELEMENTS.has(symbol));
  if (!(wholeFormula.test(text) || wholeComplex.test(text)) || !known.length || symbols.some((symbol) => !ELEMENTS.has(symbol) && symbol.length > 1) ||
      // (One such letter, and no more of it than of elements: SRAS₁ and YXE₂ are labels.)
      new Set(symbols.filter((symbol) => !ELEMENTS.has(symbol))).size > 1 || symbols.length > 2 * known.length) return null;
  return mhchem(text);
}
/** One element with an index and nothing else (S₁, F₂): a label in physics, a molecule in chemistry. */
export const indexedElement = (text) => /^[A-Z][a-z]?[₀-₉]+$/.test(text) && !MOLECULES.has(digits(text, SUB));
