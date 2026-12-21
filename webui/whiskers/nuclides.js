// Geometric nuclide identifiers from cambridge_notation.py at 1ba451e.
import { superscript, subscript } from "./scripts.js";
import { ceParticles } from "./greek.js";
function leftScript(glyphs, base, above) {
  const [x, baseline] = base.origin,
    size = base.size;
  const aligned = glyphs
    .filter(
      (glyph) =>
        (/^\d+$/.test(glyph.c) || (above && /^[a-z]$/.test(glyph.c))) &&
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
  let group = aligned.slice(0, 1);
  if (!/^\d+$/.test(group[0].c)) return group;
  while (true) {
    const left = group[0];
    const preceding = glyphs.filter(
      (glyph) =>
        /^\d+$/.test(glyph.c) &&
        glyph.size === left.size &&
        Math.abs(glyph.origin[1] - left.origin[1]) < 0.4 &&
        -0.1 <= left.origin[0] - glyph.bbox[2] &&
        left.origin[0] - glyph.bbox[2] <= 0.2 * glyph.size,
    );
    if (preceding.length !== 1) return group;
    group = [preceding[0], ...group];
  }
}
export function* nuclides(glyphs) {
  for (const base of glyphs) {
    if (!/^[A-Zα]$/.test(base.c)) continue;
    const mass = leftScript(glyphs, base, true),
      number = leftScript(glyphs, base, false),
      baseline = base.origin[1],
      size = base.size;
    if (!mass.length || !number.length) continue;
    const suffix = glyphs.filter(
      (glyph) =>
        /^[a-z]$/.test(glyph.c) &&
        Math.abs(glyph.origin[1] - baseline) < 0.4 &&
        -0.2 <= glyph.origin[0] - base.bbox[2] &&
        glyph.origin[0] - base.bbox[2] <= 0.15 * size,
    );
    const symbol = suffix.length === 1 ? [base, ...suffix] : [base];
    const charges = glyphs.filter(
      (glyph) =>
        "+-−–".includes(glyph.c) &&
        glyph.size < 0.85 * size &&
        -0.2 <= glyph.origin[0] - symbol.at(-1).bbox[2] &&
        glyph.origin[0] - symbol.at(-1).bbox[2] <= 0.35 * size &&
        1.1 <= baseline - glyph.origin[1] &&
        baseline - glyph.origin[1] <= 0.75 * size,
    );
    const name = symbol.map((glyph) => glyph.c).join(""),
      upper = mass.map((glyph) => glyph.c).join(""),
      lower = number.map((glyph) => glyph.c).join("");
    let text =
      (/^\d+$/.test(upper) ? superscript(upper) : "^{" + upper + "}") +
      subscript(lower) +
      name;
    // mhchem isotope notation: \ce{^{16}_{8}O}, \ce{^{4}_{2}\alpha}; a
    // letter standing for the mass number is maths: \ce{^{$x$}_{90}Th}.
    let latex =
      "^{" +
      (/^\d+$/.test(upper) ? upper : "$" + upper + "$") +
      "}_{" +
      lower +
      "}" +
      ceParticles(name);
    const group = new Set([...mass, ...number, ...symbol]);
    if (charges.length === 1) {
      const sign = charges[0].c === "+" ? "+" : "-";
      text += superscript(sign);
      latex += "^{" + sign + "}";
      group.add(charges[0]);
    }
    yield { group, text, latex: "\\ce{" + latex + "}" };
  }
}
