import { centre } from "./geometry.js";
import { mathFunctions } from "./scripts.js";
import { isItalic } from "./text-styles.js";

// A case fraction (−³⁄₂, ⅙n, "is ½"): small digits over small digits at one
// x, its bar often an image mask the display does not see. Digits set
// against a letter, a digit or a bracket are that glyph's scripts (x₁²),
// unless both parts are raised, one over the other: that fraction is the
// glyph's exponent ((4 − x)^½).
export function caseFractions(glyphs, base) {
  const em = base.size, ink = glyphs.filter((g) => g.c.trim()).sort((a, b) => a.bbox[0] - b.bbox[0]);
  const small = (g, sign) => /^\d$/.test(g.c) && g.size < em * 0.85 && sign * (g.origin[1] - base.origin[1]) / em >= 0.12;
  const found = [], taken = new Set();
  for (const g of ink) {
    if (taken.has(g) || !small(g, -1)) continue;
    const over = [g];
    for (const h of ink)
      if (h.bbox[0] > over.at(-1).bbox[0] && small(h, -1) && h.bbox[0] - over.at(-1).bbox[2] < 0.15 * em &&
          Math.abs(h.origin[1] - g.origin[1]) < 0.1 * em) over.push(h);
    const [x0, x1] = [over[0].bbox[0], over.at(-1).bbox[2]], foot = Math.max(...over.map((h) => h.bbox[3]));
    const beneath = (h) => !taken.has(h) && centre(h.bbox)[0] > x0 - 0.3 * em && centre(h.bbox)[0] < x1 + 0.3 * em;
    let under = ink.filter((h) => beneath(h) && small(h, 1)), raised = false;
    if (!under.length) {
      // Font boxes of the two parts may overlap; their baselines stand a
      // script's line apart. (The lower part may stand on the row's
      // baseline, or within 0.12 em of it: the 3 of x^{2/3}.)
      under = ink.filter((h) => beneath(h) && !over.includes(h) && /^\d$/.test(h.c) && h.size < em * 0.85 && (base.origin[1] - h.origin[1]) / em > -0.12 &&
        (h.bbox[1] >= foot - 0.1 * em || h.origin[1] - g.origin[1] >= 0.8 * h.size));
      raised = true;
    }
    if (!under.length || Math.abs((x0 + x1) / 2 - (under[0].bbox[0] + under.at(-1).bbox[2]) / 2) > 0.3 * em) continue;
    const left = Math.min(x0, under[0].bbox[0]);
    let before = ink.filter((h) => !over.includes(h) && !under.includes(h) && h.bbox[2] <= left + 0.1 * em).at(-1);
    // A raised sign leads a raised fraction ((3x + 2)^{−⅓}): the glyph the
    // fraction is set against is the one before the sign.
    const lead = raised && before && /^[−–+-]$/.test(before.c) && before.size < em * 0.85 && left - before.bbox[2] < 0.25 * em &&
      (base.origin[1] - before.origin[1]) / em >= 0.12 ? before : null;
    if (lead) before = ink.filter((h) => h !== lead && !over.includes(h) && !under.includes(h) && h.bbox[2] <= lead.bbox[0] + 0.1 * em).at(-1);
    // (A function's name carries no such scripts: digits stacked right
    // after an upright "cot" are its argument's fraction, cot ½x.)
    const word = [];
    for (let k = ink.indexOf(before); k >= 0 && /^[a-z]$/.test(ink[k].c) && !isItalic(ink[k]) &&
      (!word.length || (word[0].bbox[0] - ink[k].bbox[2] < 0.12 * em && Math.abs(word[0].origin[1] - ink[k].origin[1]) < 0.1 * em)); k--) word.unshift(ink[k]);
    const named = !raised && mathFunctions.includes(word.map((h) => h.c).join(""));
    const against = Boolean(before) && !named && (lead?.bbox[0] ?? left) - before.bbox[2] < 0.25 * em && /[\p{L}\d)\]]/u.test(before.c) && before.size >= em * 0.85;
    if (against !== raised) continue;
    for (const h of [...over, ...under]) taken.add(h);
    found.push({ over, under, raised, sign: lead });
  }
  return found;
}
