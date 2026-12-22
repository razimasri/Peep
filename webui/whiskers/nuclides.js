// Geometric nuclide identifiers from cambridge_notation.py at 1ba451e.
// A nuclide is a base (an element symbol or a letter standing for one, or a
// particle: α, and upright p, n, e, β, γ) with a mass number above-left and an
// atomic number below-left, both smaller than the base. A script may hold
// letters and signs set at its size (ᵃ_b n, ⁰₋₁e, a distractor's ⁻¹₀α, ᴬ⁺¹_{Z−1}X).
// The mass number may end where the atomic number begins instead of over it
// (²⁴₁₂W printed staggered). A charge after the symbol may have a magnitude
// (W²⁺). A smaller number over a larger one before an italic letter is the
// variable's fraction coefficient (½T, ⅖AB): \frac{1}{2}, not a nuclide.
import { superscript, subscript } from "./scripts.js";
import { ceParticles } from "./greek.js";
const signs = "+-−–",
  isSign = (c) => c.length === 1 && signs.includes(c);
const italic = (glyph) => /italic|oblique/i.test(glyph.font ?? "");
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
  // digits, letters and signs (A+1, Z−1, −1).
  let group = aligned.slice(0, 1);
  while (true) {
    const left = group[0];
    const preceding = glyphs.filter(
      (glyph) =>
        (/^(?:\d+|[a-zA-Z])$/.test(glyph.c) || isSign(glyph.c)) &&
        Math.abs(glyph.size - left.size) <= 0.2 * left.size &&
        Math.abs(glyph.origin[1] - left.origin[1]) < 0.25 * left.size &&
        -0.3 <= left.bbox[0] - glyph.bbox[2] &&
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
    const particle = /^[pneβγ]$/.test(base.c);
    if (!/^[A-Zα]$/.test(base.c) && !(particle && !italic(base))) continue;
    const number = leftScript(glyphs, base, false);
    let mass = leftScript(glyphs, base, true);
    if (!mass.length && number.length)
      mass = leftScript(glyphs, base, true, number[0].bbox[0]);
    const baseline = base.origin[1],
      size = base.size;
    if (!mass.length || !number.length) continue;
    const upper = scriptText(mass),
      lower = scriptText(number);
    if (italic(base) && /^\d+$/.test(upper) && /^\d+$/.test(lower) && Number(upper) < Number(lower)) {
      yield {
        group: new Set([...mass, ...number, base]),
        text: upper + "/" + lower + base.c,
        latex: "\\frac{" + upper + "}{" + lower + "}" + base.c,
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
    const charges = charge(glyphs, symbol.at(-1), baseline, size);
    const name = symbol.map((glyph) => glyph.c).join(""),
      numeric = (value) => /^[+-]?\d+$/.test(value);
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
