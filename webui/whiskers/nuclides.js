// Geometric nuclide identifiers from cambridge_notation.py at 1ba451e.
// A nuclide is a base (an element symbol or a letter standing for one, or a
// particle: α, and upright p, n, e, β, γ) with a mass number above-left and an
// atomic number below-left, both smaller than the base. A script may hold
// letters and signs set at its size (ᵃ_b n, ⁰₋₁e, a distractor's ⁻¹₀α, ᴬ⁺¹_{Z−1}X).
// The mass number may end where the atomic number begins instead of over it
// (²⁴₁₂W printed staggered). A charge after the symbol may have a magnitude
// (W²⁺). A smaller number over a larger one before an italic letter is the
// variable's fraction coefficient (½T, ⅖AB): \frac{1}{2}, not a nuclide.
// The neutrino is ν, or an italic v (the Times italic letter set for ν) whose
// scripts are both 0, with its flavour set small and low after it (⁰₀νₑ).
import { superscript, subscript } from "./scripts.js";
import { fractionLatex } from "./fractions.js";
import { isItalic } from "./text-styles.js";
import { ceParticles } from "./greek.js";
const signs = "+-−–",
  isSign = (c) => c.length === 1 && signs.includes(c);
const italic = isItalic;
function leftScript(glyphs, base, above, x = base.origin[0]) {
  const baseline = base.origin[1],
    size = base.size;
  const aligned = glyphs
    .filter(
      (glyph) =>
        /^(?:\d+|[a-zA-Z])$/.test(glyph.c) &&
        glyph.size < 0.85 * size &&
        -0.5 <= x - glyph.bbox[2] &&
        x - glyph.bbox[2] <= 0.35 * size &&
        1.1 <= (baseline - glyph.origin[1]) * (above ? 1 : -1) &&
        (baseline - glyph.origin[1]) * (above ? 1 : -1) <= 0.75 * size,
    )
    .sort((a, b) => Math.abs(x - a.bbox[2]) - Math.abs(x - b.bbox[2]));
  if (
    !aligned.length ||
    (aligned.length > 1 &&
      Math.abs(aligned[0].bbox[2] - aligned[1].bbox[2]) < 0.25)
  )
    return [];
  // The script runs left through touching glyphs of its size and baseline:
  // digits, letters and signs (A+1, Z−1, −1). A kerned pair overlaps by up
  // to a tenth of its size (the "11" of ²⁴₁₁Na in Arial).
  let group = aligned.slice(0, 1);
  while (true) {
    const left = group[0];
    const preceding = glyphs.filter(
      (glyph) =>
        (/^(?:\d+|[a-zA-Z])$/.test(glyph.c) || isSign(glyph.c)) &&
        Math.abs(glyph.size - left.size) <= 0.2 * left.size &&
        Math.abs(glyph.origin[1] - left.origin[1]) < 0.25 * left.size &&
        -Math.max(0.3, 0.1 * left.size) <= left.bbox[0] - glyph.bbox[2] &&
        left.bbox[0] - glyph.bbox[2] <= 0.25 * left.size,
    );
    if (preceding.length !== 1) break;
    group = [preceding[0], ...group];
  }
  return group;
}
// The digits and sign of a charge raised after the symbol (²⁺, ⁻), or [].
function charge(glyphs, end, baseline, size) {
  const raised = (glyph) =>
    glyph.size < 0.85 * size &&
    1.1 <= baseline - glyph.origin[1] &&
    baseline - glyph.origin[1] <= 0.75 * size;
  const next = (from, test) =>
    glyphs.filter(
      (glyph) =>
        test(glyph.c) &&
        raised(glyph) &&
        -0.2 <= glyph.origin[0] - from.bbox[2] &&
        glyph.origin[0] - from.bbox[2] <= (from === end ? 0.35 * size : 0.2 * glyph.size),
    );
  const found = [];
  let last = end;
  for (let digit = next(last, (c) => /^\d$/.test(c)); digit.length === 1; digit = next(last, (c) => /^\d$/.test(c)))
    found.push((last = digit[0]));
  const sign = next(last, isSign);
  return sign.length === 1 ? [...found, sign[0]] : [];
}
const scriptText = (group) =>
  group.map((glyph) => (isSign(glyph.c) ? (glyph.c === "+" ? "+" : "-") : glyph.c)).join("");
export function* nuclides(glyphs) {
  for (const base of glyphs) {
    const particle = /^[pneβγ]$/.test(base.c) && !italic(base),
      neutrino = base.c === "ν" || (base.c === "v" && italic(base));
    if (!/^[A-Zα]$/.test(base.c) && !particle && !neutrino) continue;
    const number = leftScript(glyphs, base, false);
    let mass = leftScript(glyphs, base, true);
    if (!mass.length && number.length)
      mass = leftScript(glyphs, base, true, number[0].bbox[0]);
    const baseline = base.origin[1],
      size = base.size;
    if (!mass.length || !number.length) continue;
    const upper = scriptText(mass),
      lower = scriptText(number);
    if (base.c === "v" && !(upper === "0" && lower === "0")) continue;
    if (italic(base) && /^\d+$/.test(upper) && /^\d+$/.test(lower) && Number(upper) < Number(lower)) {
      yield {
        group: new Set([...mass, ...number, base]),
        text: upper + "/" + lower + base.c,
        latex: fractionLatex(upper, lower) + base.c,
      };
      continue;
    }
    const flavour = neutrino
      ? glyphs.filter(
          (glyph) =>
            /^[eμτ]$/.test(glyph.c) &&
            glyph.size < 0.85 * size &&
            0.1 * size <= glyph.origin[1] - baseline &&
            glyph.origin[1] - baseline <= 0.5 * size &&
            Math.abs(glyph.bbox[0] - base.bbox[2]) <= 0.2 * size,
        )
      : [];
    if (neutrino) {
      const own = flavour.length === 1 ? flavour[0].c : null,
        numeric = (value) => /^[+-]?\d+$/.test(value);
      if (!numeric(upper) || !numeric(lower)) continue;
      yield {
        group: new Set([...mass, ...number, base, ...(own ? flavour : [])]),
        text: superscript(upper) + subscript(lower) + "ν" + (own ? (own === "e" ? "ₑ" : "_" + own) : ""),
        latex: "\\ce{^{" + upper + "}_{" + lower + "}\\nu" + (own ? "_{" + (own === "e" ? "e" : own === "μ" ? "\\mu" : "\\tau") + "}" : "") + "}",
      };
      continue;
    }
    const suffix = particle
      ? []
      : glyphs.filter(
          (glyph) =>
            /^[a-z]$/.test(glyph.c) &&
            Math.abs(glyph.origin[1] - baseline) < 0.4 &&
            -0.15 * size <= glyph.origin[0] - base.bbox[2] &&
            glyph.origin[0] - base.bbox[2] <= 0.15 * size,
        );
    const symbol = suffix.length === 1 ? [base, ...suffix] : [base];
    const name = symbol.map((glyph) => glyph.c).join(""),
      numeric = (value) => /^[+-]?\d+$/.test(value);
    // No nuclide has a mass number below its atomic number: a smaller
    // number over a larger one before an upright element symbol is the
    // formula's fraction coefficient (½O₂), with the formula's subscript.
    if (/^[A-Z]$/.test(base.c) && /^\d+$/.test(upper) && /^\d+$/.test(lower) && Number(upper) < Number(lower)) {
      // (A word runs on with more lowercase letters and is no formula: the
      // "Var" of ¼Var(X).)
      const end = symbol.at(-1);
      if (glyphs.some((glyph) => /^[a-z]$/.test(glyph.c) && !symbol.includes(glyph) && Math.abs(glyph.origin[1] - baseline) < 0.4 &&
          -0.15 * size <= glyph.origin[0] - end.bbox[2] && glyph.origin[0] - end.bbox[2] <= 0.15 * size)) continue;
      const count = [];
      for (let last = symbol.at(-1), next; (next = glyphs.filter((glyph) => /^\d$/.test(glyph.c) && glyph.size < 0.85 * size &&
          1.1 <= glyph.origin[1] - baseline && glyph.origin[1] - baseline <= 0.75 * size &&
          -0.2 <= glyph.origin[0] - last.bbox[2] && glyph.origin[0] - last.bbox[2] <= (last === symbol.at(-1) ? 0.35 * size : 0.2 * glyph.size))).length === 1; last = next[0])
        count.push(next[0]);
      const digits = count.map((glyph) => glyph.c).join("");
      yield {
        group: new Set([...mass, ...number, ...symbol, ...count]),
        text: upper + "/" + lower + name + subscript(digits),
        latex: "\\ce{" + upper + "/" + lower + " " + name + digits + "}",
      };
      continue;
    }
    const charges = charge(glyphs, symbol.at(-1), baseline, size);
    let text =
      (numeric(upper) ? superscript(upper) : "^{" + upper + "}") +
      (numeric(lower) ? subscript(lower) : "_{" + lower + "}") +
      name;
    // mhchem isotope notation: \ce{^{16}_{8}O}, \ce{^{4}_{2}\alpha}; a
    // letter standing for a number is maths: \ce{^{$x$}_{90}Th}.
    let latex =
      "^{" +
      (numeric(upper) ? upper : "$" + upper + "$") +
      "}_{" +
      (numeric(lower) ? lower : "$" + lower + "$") +
      "}" +
      ceParticles(name);
    const group = new Set([...mass, ...number, ...symbol]);
    if (charges.length) {
      const value = scriptText(charges);
      text += superscript(value);
      latex += "^{" + value + "}";
      for (const glyph of charges) group.add(glyph);
    }
    yield { group, text, latex: "\\ce{" + latex + "}" };
  }
}

// Terms of a nuclear equation printed without scripts: the photon and the
// neutrino ("4γ").
const BARE = { γ: "\\gamma", ν: "\\nu" };
// A row of nuclides and bare particles, each with an optional whole-number
// coefficient set at full size just before it ("4 ¹₁p", "3 ᵃ_b n", "4γ"),
// joined by "+" and one "→" in printed order, as one mhchem equation:
// \ce{4 ^{1}_{1}p + 2 ^{0}_{-1}e -> ^{4}_{2}He + 2 ^{0}_{0}\nu_{e} + 4 \gamma}.
// Null unless every glyph is a term's or an operator's and there are at
// least two nuclides.
export function nuclearEquation(glyphs) {
  const terms = [],
    members = new Set();
  for (const item of nuclides(glyphs))
    if (![...item.group].some((glyph) => members.has(glyph))) {
      terms.push({ ...item, group: new Set(item.group), latex: item.latex });
      for (const glyph of item.group) members.add(glyph);
    }
  if (terms.length < 2 || terms.some((item) => !item.latex.startsWith("\\ce{"))) return null;
  for (const term of terms) term.latex = term.latex.slice(4, -1);
  const size = Math.max(...terms.flatMap((item) => [...item.group].map((glyph) => glyph.size))),
    full = (glyph) => glyph.size >= 0.85 * size;
  for (const glyph of glyphs)
    if (!members.has(glyph) && BARE[glyph.c] && full(glyph)) {
      terms.push({ group: new Set([glyph]), text: glyph.c, latex: BARE[glyph.c] });
      members.add(glyph);
    }
  const left = (item) => Math.min(...[...item.group].map((glyph) => glyph.bbox[0]));
  for (const term of terms) {
    const base = [...term.group].reduce((a, b) => (b.size > a.size ? b : a)),
      digit = (glyph, edge, reach) =>
        !members.has(glyph) && /^\d$/.test(glyph.c) && full(glyph) &&
        Math.abs(glyph.origin[1] - base.origin[1]) < 0.25 * size &&
        -0.15 * size <= edge - glyph.bbox[2] && edge - glyph.bbox[2] <= reach;
    // The coefficient's last digit within half an em of the term, the
    // others touching it.
    const coefficient = [];
    for (let edge = left(term); ; ) {
      const next = glyphs.filter((glyph) => digit(glyph, edge, (coefficient.length ? 0.15 : 0.5) * size));
      if (next.length !== 1) break;
      coefficient.unshift(next[0]);
      members.add(next[0]);
      edge = next[0].bbox[0];
    }
    if (!coefficient.length) continue;
    const value = coefficient.map((glyph) => glyph.c).join("");
    for (const glyph of coefficient) term.group.add(glyph);
    term.text = value + (/^\p{L}/u.test(term.text) ? "" : " ") + term.text;
    term.latex = value + " " + term.latex;
  }
  const operators = glyphs.filter((glyph) => !members.has(glyph));
  if (operators.some((glyph) => !/^[+→]$/.test(glyph.c)) || operators.filter((glyph) => glyph.c === "→").length !== 1)
    return null;
  const items = [...terms, ...operators].sort((a, b) => (a.group ? left(a) : a.bbox[0]) - (b.group ? left(b) : b.bbox[0]));
  if (items.length % 2 === 0 || !items.every((item, index) => Boolean(item.group) === (index % 2 === 0))) return null;
  return {
    text: items.map((item) => (item.group ? item.text : item.c)).join(" "),
    latex: "\\ce{" + items.map((item) => (item.group ? item.latex : item.c === "→" ? "->" : "+")).join(" ") + "}",
  };
}
