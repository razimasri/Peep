// A MuPDF line is a run of nearby text, not necessarily a mathematical row.
// Build a display only around a confirmed operator. Keep the source lines
// intact and fall back to ordinary layout unless the entire row can be read.
import { centre, gridRuleTest, union, within } from "./geometry.js";
import { rules, imageRules, meanBars, vectorArrows } from "./written-math.js";
import { scriptText, subscript, superscript, operatorLatex, mathFunctions, functionLatex, rootOpening } from "./scripts.js";
import { isItalic, isBold } from "./text-styles.js";
import { chemicalSpans } from "./chemistry.js";
import { quantitySpans, unitOnly } from "./quantities.js";
import { greekLatex } from "./greek.js";
import { inlineQuantities } from "./inline-math.js";

const compact = (value) => value.replace(/\s/g, "");
// LaTeX of terms in order; a command name is closed before a letter (\rho A, not \rhoA).
const glue = (list) => list.reduce((a, b) => a + (/\\[A-Za-z]+$/.test(a) && /^[A-Za-z]/.test(b) ? " " : "") + b, "");
const functionNames = new RegExp(mathFunctions.join("|"), "g");
const byX = (a, b) => a.box[0] - b.box[0];
// Glyphs under a drawn vector arrow (OA, DC with → above), set per page by
// displayRows: glyph → its arrow path.
let overArrow = new Map();
// Letters under a mean's bar (x̄), set per page by displayRows: glyph → bar.
let overBar = new Map();
const idsOf = (pieces) => pieces.flatMap((piece) => piece.ids);
const boxOf = (pieces) => union(pieces.map((piece) => piece.box));
const gap = (a, b) => b.box[0] - a.box[2];
// The relations a formula may stand on (roadmap E5 step 4: "0 ⩽ θ ⩽ π",
// "x > 2", "a ≠ 0" as well as "=").
const relations = /[=⩽⩾≤≥<>≠≈≡]/;
const relationLatex = { "⩽": "\\leqslant ", "⩾": "\\geqslant ", "≤": "\\le ", "≥": "\\ge ", "≠": "\\neq ", "≈": "\\approx ", "≡": "\\equiv " };
// A relation other than "=" is maths by its evidence: a decoded relation
// symbol, or "<" or ">" beside an italic or Greek letter.
const relationEvidence = (glyphs) => glyphs.some((g) => /[⩽⩾≤≥≠≈≡]/.test(g.c)) ||
  (glyphs.some((g) => /[<>]/.test(g.c)) &&
    glyphs.some((g) => /[\u0391-\u03a9\u03b1-\u03c9]/u.test(g.c) || (/[A-Za-z]/.test(g.c) && isItalic(g))));
const sameRow = (a, b) =>
  Math.abs(a.origin[1] - b.origin[1]) <= a.size * 0.18 &&
  Math.abs(a.size - b.size) <= a.size * 0.2;

// A piece of brackets alone, enlarged to enclose a row's scripts ("((" of
// ((α² + r)² + …)), stands up to 0.3 em off the row's baseline at its size.
// A bracket more than a line tall stands around a stack (a matrix), not a row.
const delimiters = (p, base) => !p.latex && p.glyphs?.some((g) => g.c.trim()) &&
  p.glyphs.filter((g) => g.c.trim()).every((g) => /^[()[\]]$/.test(g.c) && g.size >= base.size * 0.85 && g.size <= base.size * 1.25 &&
    Math.abs(g.origin[1] - base.origin[1]) <= base.size * 0.3 && g.bbox[3] - g.bbox[1] <= base.size * 1.5);

// A bracket set larger still around a fraction of the row (the ")" of
// "(0.059/z)", 1.45 times the row's size): one bracket, its box crossing the
// row's baseline from over half an em above it (up to 2.2 times it around p²/l²).
const enlarged = (p, base) => !p.latex && p.glyphs?.filter((g) => g.c.trim()).length === 1 &&
  p.glyphs.filter((g) => g.c.trim()).every((g) => /^[()[\]]$/.test(g.c) && g.size > base.size * 1.25 && g.size <= base.size * 2.4 &&
    g.bbox[1] < base.origin[1] - base.size * 0.5 && g.bbox[3] > base.origin[1] && Math.abs(g.origin[1] - base.origin[1]) <= base.size * 0.8);

// Sort glyphs, not spans: a separately drawn delimiter may sit in the
// whitespace *inside* a span. Consecutive scripts can also change fonts.
// Upright function names (sin, cosh, sech) are operators, not letters.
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

// A unit under a negative power closing an expression: upright letters at
// the row's size on its baseline, never bold (a matrix inverse A⁻¹), then
// a small raised minus and digit (the "ms⁻¹" of √40 ms⁻¹ or of a column
// vector's (8; 12) ms⁻¹). Returns {from, text, latex} or null.
function rateUnit(ink, base) {
  const raised = (g) => g && g.size < 0.85 * base.size && (base.origin[1] - g.origin[1]) / base.size >= 0.12;
  const n = ink.length, digit = ink[n - 1], minus = ink[n - 2];
  if (n < 3 || !raised(digit) || !/^[1-4]$/.test(digit.c) || !raised(minus) || !/^[-−–]$/.test(minus.c)) return null;
  let from = n - 2;
  while (from > 0 && /^\p{L}$/u.test(ink[from - 1].c) && !isItalic(ink[from - 1]) && !isBold(ink[from - 1]) &&
    ink[from - 1].size >= 0.85 * base.size && Math.abs(ink[from - 1].origin[1] - base.origin[1]) <= 0.12 * base.size &&
    (from === n - 2 || (ink[from].bbox[0] - ink[from - 1].bbox[2]) / base.size <= 0.3)) from--;
  if (from === n - 2 || /^\p{L}$/u.test(ink[from - 1]?.c ?? "") && !isItalic(ink[from - 1])) return null;
  const text = ink.slice(from, n - 2).map((g) => g.c).join("") + "⁻" + superscript(digit.c), latex = unitOnly(text);
  // (Two unit symbols or more: one alone is a name, h⁻¹(x), g⁻¹.)
  return latex && latex.slice(4, -1).split(/[ /]+/).filter(Boolean).length >= 2 ? { from, text, latex } : null;
}
// The index of the bracket that closes the "(" at `from`, or -1.
function bracketEnd(ink, from) {
  for (let i = from, open = 0; i < ink.length; i++) {
    open += ink[i].c === "(" ? 1 : ink[i].c === ")" ? -1 : 0;
    if (!open) return i;
  }
  return -1;
}
// A fraction printed as one glyph (the ½ of (4x + 12)^½).
const vulgar = { "½": "\\frac{1}{2}", "⅓": "\\frac{1}{3}", "⅔": "\\frac{2}{3}", "¼": "\\frac{1}{4}", "¾": "\\frac{3}{4}" };
function expression(glyphs, base) {
  const base0 = base;
  const ink = glyphs.filter((g) => g.c.trim()).sort((a, b) => a.origin[0] - b.origin[0]);
  // Scripts of both kinds stacked on one base, the lower running on past the
  // upper (the ² over the C of p²_{Cl₂}): the lower ones in order, then the
  // upper, not "_{C}^{2}_{l}".
  const second = new Set(), sideOf = (g) => g.size < base.size * 0.85 && Math.abs(g.origin[1] - base.origin[1]) >= 0.12 * base.size ? Math.sign(g.origin[1] - base.origin[1]) : 0;
  for (let i = 0, j; i < ink.length; i = Math.max(j, i + 1)) {
    for (j = i; j < ink.length && sideOf(ink[j]); j++);
    const group = ink.slice(i, j), low = group.filter((g) => sideOf(g) > 0), high = group.filter((g) => sideOf(g) < 0);
    if (!i || !low.length || !high.length || group.filter((g, k) => k && sideOf(g) !== sideOf(group[k - 1])).length < 2 ||
        Math.abs(low[0].origin[0] - high[0].origin[0]) >= 0.3 * base.size) continue;
    ink.splice(i, group.length, ...low, ...high);
    second.add(high[0]);
  }
  // (The unit stands a thin space after what it measures.)
  const rate = rateUnit(ink, base);
  if (rate) {
    const head = rate.from ? expression(ink.slice(0, rate.from), base) : null;
    return rate.from ? head && { text: head.text + rate.text, latex: head.latex + "\\," + rate.latex } : { text: rate.text, latex: rate.latex };
  }
  const adjacent = (a, b) => (b.bbox[0] - a.bbox[2]) / base.size <= 0.12 &&
    Math.abs(a.origin[1] - b.origin[1]) <= base.size * 0.1 && /^[a-z]$/.test(a.c) && /^[a-z]$/.test(b.c);
  const names = new Map(), worded = new Set();
  for (let i = 0; i < ink.length; i++) {
    if (!/^[a-z]$/.test(ink[i].c) || (i && adjacent(ink[i - 1], ink[i]))) continue;
    let word = ink[i].c;
    for (let j = i + 1; j < ink.length && adjacent(ink[j - 1], ink[j]); j++) word += ink[j].c;
    // A letter set against a function name ("i sin θ") is the letter, then the name.
    // So is an upright name after italic letters set against it (xlnx).
    let at = mathFunctions.some((f) => word.startsWith(f)) ? i : mathFunctions.includes(word.slice(1)) ? i + 1 : -1;
    for (let k = 1; at < 0 && k < word.length - 1; k++)
      if (ink.slice(i, i + k).every(isItalic) && mathFunctions.some((f) => word.startsWith(f, k) && !ink.slice(i + k, i + k + f.length).some(isItalic))) at = i + k;
    const name = at < 0 ? null : mathFunctions.find((f) => word.slice(at - i).startsWith(f));
    if (name && !ink.slice(at, at + name.length).some(isItalic)) names.set(at, name);
    // A word of four or more upright letters at the row's size, no
    // function's name, is a word (the "stem" of stem² − units²), not a
    // product of letters.
    else if (!name && word.length >= 4 && !mathFunctions.some((f) => word.includes(f)) && ink[i].size >= 0.85 * base.size &&
        Math.abs(ink[i].origin[1] - base.origin[1]) <= 0.18 * base.size && !ink.slice(i, i + word.length).some((g) => isItalic(g) || isBold(g))) {
      names.set(i, word);
      worded.add(i);
    }
  }
  // Upright Im and Re before their argument are the imaginary and real
  // parts (Im z ⩾ 1), not products of letters.
  const tight = (a, b) => a && b && (b.bbox[0] - a.bbox[2]) / base.size <= 0.12 && Math.abs(a.origin[1] - b.origin[1]) <= base.size * 0.1;
  for (let i = 0; i + 2 < ink.length; i++) {
    const part = ink[i].c + ink[i + 1].c;
    if (/^(?:Im|Re)$/.test(part) && tight(ink[i], ink[i + 1]) && !isItalic(ink[i]) && !isItalic(ink[i + 1]) &&
        !(/\p{L}/u.test(ink[i - 1]?.c ?? "") && tight(ink[i - 1], ink[i])) && 
        (ink[i + 2].c === "(" || (!tight(ink[i + 1], ink[i + 2]) && /^[A-Za-z\u03b1-\u03c9]$/u.test(ink[i + 2].c) && isItalic(ink[i + 2])))) names.set(i, part);
  }
  const named = new Set([...names].flatMap(([at, name]) => ink.slice(at, at + name.length)));
  // Square brackets around an upright formula are a concentration's
  // ([OH⁻] in "log([OH⁻]²)"): the brackets are read, the letters upright,
  // a state or solvent in round brackets after the formula too.
  const species = new Set();
  for (let i = 0; i < ink.length; i++) {
    if (ink[i].c !== "[") continue;
    const j = ink.findIndex((g, k) => k > i && /^[[\]]$/.test(g.c)), inside = j > i && ink[j].c === "]" ? ink.slice(i + 1, j) : [];
    const from = inside.at(-1)?.c === ")" ? inside.findLastIndex((g) => g.c === "(") : -1, state = from > 0 ? [inside[from], inside.at(-1)] : [];
    if (state.length && !inside.slice(from + 1, -1).every((g) => /^[a-z]$/.test(g.c))) continue;
    if (!inside.some((g) => /^[A-Z]$/.test(g.c)) || !inside.every((g) => state.includes(g) || /^[A-Za-z0-9+−–-]$/.test(g.c) && !(/^[A-Za-z]$/.test(g.c) && (isItalic(g) || isBold(g))))) continue;
    for (const g of [ink[i], ...inside, ink[j]]) species.add(g);
  }
  const fractionOf = new Map();
  for (const f of caseFractions(ink, base)) for (const g of [...f.over, ...f.under, ...(f.sign ? [f.sign] : [])]) fractionOf.set(g, f);
  let text = "", latex = "", previous = null, script = "", lift = 0.7;
  // A script's own script (the r+1 of x^{w_{r+1}}): glyphs smaller again
  // than the script's first, raised or lowered against it.
  let lead = null, inner = "";
  const shut = () => {
    const end = (inner ? "}" : "") + (script ? "}" : "");
    inner = "";
    return end;
  };
  // A drawn radical (radicals.js) is a "√" glyph before the glyphs marked
  // `radical`; a script set on its last one (the x of √eˣ) is under it too.
  // A radical sign with no drawn bar covers only the digits set right after
  // it on the baseline at full size (√3, (√2)ⁿ⁻²), not a decimal's.
  const under = new Set();
  for (const [i, g] of ink.entries()) {
    if (g.c !== "√" || ink[i + 1]?.radical) continue;
    let j = i + 1;
    while (ink[j] && /^\d$/.test(ink[j].c) && ink[j].size >= 0.85 * base.size &&
      Math.abs(ink[j].origin[1] - base.origin[1]) <= 0.1 * base.size && (ink[j].bbox[0] - ink[j - 1].bbox[2]) / base.size <= 0.12) j++;
    if (!(ink[j]?.c === "." && /^\d$/.test(ink[j + 1]?.c ?? ""))) ink.slice(i + 1, j).forEach((h) => under.add(h));
    // (Or the bracketed terms set right after it, to the bracket's partner:
    // the (1 + 4x) of 3/√(1 + 4x). Not with a small glyph hardly off the
    // baseline there, a script this reading would write on it: x₀.)
    if (ink[i + 1]?.c === "(" && g.extent == null && (ink[i + 1].bbox[0] - g.bbox[2]) / base.size <= 0.12) {
      const end = bracketEnd(ink, i + 1);
      if (end > i + 2 && ink.slice(i + 1, end + 1).every((h) => h.size >= 0.85 * base.size || Math.abs(h.origin[1] - base.origin[1]) >= 0.12 * base.size)) ink.slice(i + 1, end + 1).forEach((h) => under.add(h));
    }
  }
  const radical = (g) => Boolean(g?.radical || under.has(g));
  // Roots under roots (√(k + √(k + √k))): `outer` holds the open roots
  // around `root`. A drawn sign knows where its overbar ends (`extent`).
  let root = null, nucleus = null, uprightAt = -1;
  const outer = [],
    covers = (sign, g) => radical(g) && (sign.extent == null || (g.bbox[0] + g.bbox[2]) / 2 < sign.extent + 0.5);
  for (let i = 0; i < ink.length; i++) {
    const g = ink[i];
    const shift = (g.origin[1] - base.origin[1]) / base.size,
      distance = previous ? (g.bbox[0] - previous.bbox[2]) / base.size : 0;
    // A small raised ring after a number is a degree sign, whatever its
    // code: older x-font papers print it as the ring operator ("0◦ < α").
    const degree = /^[◦∘°]$/.test(g.c) && g.size < base.size * 0.85 && shift <= -0.12 && /\d/.test(previous?.c ?? "");
    const c = degree ? "°" : g.c.replace(/[–−]/g, "-"),
      op = !degree && g.size < base.size * 0.85 && Math.abs(shift) >= 0.12 ? shift > 0 ? "_" : "^" : "";
    if (!op) nucleus = g;
    while (root && !covers(root.sign, g) && !(op && (previous.radical || (script && root.script)))) {
      if (previous === root.sign) return null;
      latex += shut();
      latex += "}";
      script = "";
      root = outer.pop() ?? null;
    }
    // (∛ and ∜: a drawn radical with its index, radicals.js; any other
    // index stands before the sign, ⁶√x.)
    if (g.rootIndex && ink[i + 1]?.c === "√") {
      if (distance > 0.7) return null;
      text += g.c;
      previous = g;
      continue;
    }
    if (/^[√∛∜]$/.test(g.c)) {
      // (A printed sign may have its origin up to an em over the baseline,
      // its box still reaching down to it: see runs.)
      const raisedSign = shift < -0.18 && shift >= -1 && g.bbox[3] >= base.origin[1] - 0.1 * base.size;
      if (op || (root && g.extent == null) || distance > 0.7 || (Math.abs(shift) > 0.18 && !raisedSign) || !radical(ink[i + 1])) return null;
      latex += shut();
      script = "";
      if (root) outer.push(root);
      root = { sign: g };
      text += g.c;
      latex += rootOpening(g.c, ink[i - 1]);
      previous = g;
      continue;
    }
    if (root && op && !script) root.script = true;
    const fraction = fractionOf.get(g);
    if (fraction) {
      if (fraction.done) continue;
      if (distance > 0.7 || overArrow.get(previous) || root) return null;
      fraction.done = true;
      latex += shut();
      script = "";
      text += (fraction.sign ? superscript(fraction.sign.c) : "") + fraction.over.map((h) => superscript(h.c)).join("") + "⁄" + fraction.under.map((h) => (fraction.raised ? superscript : subscript)(h.c)).join("");
      const value = (fraction.sign ? fraction.sign.c.replace(/[–−]/, "-") : "") + "\\frac{" + fraction.over.map((h) => h.c).join("") + "}{" + fraction.under.map((h) => h.c).join("") + "}";
      // A raised fraction opens a script the glyphs after it may continue
      // (the π of e^{−½π}).
      latex += fraction.raised ? "^{" + value : value;
      if (fraction.raised && previous?.c === ")") lift = Math.max(0.9, (previous.bbox[3] - previous.bbox[1]) / (2 * base.size));
      if (fraction.raised) [script, lead] = ["^", fraction.sign ?? fraction.over[0]];
      previous = [...fraction.over, ...fraction.under].sort((a, b) => b.bbox[2] - a.bbox[2])[0];
      continue;
    }
    // A script on a tall bracket, (x² + y²)², sits higher than on a letter:
    // up to half the bracket's height on one around a fraction, (dy/dx)².
    if (op && op !== script) lift = previous?.c === ")" ? Math.max(0.9, (previous.bbox[3] - previous.bbox[1]) / (2 * base.size)) : 0.7;
    const reach = op ? (script === op ? Math.max(0.9, lift) : lift) : 0.7;
    if (!(/^[A-Za-z\u0391-\u03a9\u03b1-\u03c9\u03d1\u03d5\u03f5∆0-9().=+×÷±/−–∞|⩽⩾≤≥<>≠≈≡°:′″∑…⋯↦!½⅓⅔¼¾\ufdd0-\ufdef-]$/u.test(c) || (/^[[\]]$/.test(c) && species.has(g))) ||
        // A sum sign of the text's size, without limits (∑(x − x̄)²), is \sum.
        (c === "∑" && (op || g.size > 1.25 * base.size)) ||
        // A prime follows its function's letter or bracket (p′(x), (f g)′);
        // set in a font of its own, it is a piece by itself (f′ in MMEtc).
        (/^[′″]$/.test(g.c) && previous && !/[\p{L})′]/u.test(previous.c)) ||
        // (A factorial sign follows what it counts: n!, (n − r)!.)
        (c === "!" && !(previous && /[\p{L}\d)]/u.test(previous.c) && distance <= 0.12)) ||
        // A symbol font's box may reach past its advance (ρ, ε before L, ₀):
        // a glyph set well after the last one's origin is in order. A
        // script stacked on the other kind at its x (s₁²) is in order too,
        // but not on a function's name: digits stacked after one are a case
        // fraction (tan ½θ).
        (distance < -0.18 && !second.has(g) && g.origin[0] - previous.origin[0] < 0.3 * base.size &&
          !(op && script && op !== script && Math.abs(g.origin[0] - previous.origin[0]) < 0.3 * base.size && !named.has(nucleus))) ||
        distance > 0.7 || Math.abs(shift) > reach) return null;
    // (A bracket enlarged around a fraction, half as large again as the
    // row, stands lower: the "(" of "(0.059/z)".)
    const tall = /^[()[\]]$/.test(c) && g.size > 1.25 * base.size && g.size <= 2.4 * base.size && Math.abs(shift) <= 0.8;
    // (A bracket of the row's size, enlarged by its font alone, up to 0.3 em
    // off: see delimiters.)
    if (!op && !degree && !tall && Math.abs(shift) > (/^[()]$/.test(c) ? 0.3 : 0.18)) return null;
    // Letters under one arrow are one vector, \overrightarrow{DC}.
    const arrow = overArrow.get(g), before = overArrow.get(previous);
    if (before && before !== arrow && !script) latex += "}";
    if (arrow && (op || script)) return null;
    if (arrow && arrow !== before) latex += "\\overrightarrow{";
    if (op !== script) {
      latex += shut();
      if (op) {
        // A raised script that opens the expression right before a letter
        // is that letter's leading script: {}^{n+1}P_{5}.
        const base = ink.slice(i).find((h) => h.size >= base0.size * 0.85);
        const leading = !previous && op === "^" && base && /^\p{L}$/u.test(base.c) &&
          (base.bbox[0] - ink.slice(i, ink.indexOf(base)).at(-1).bbox[2]) / base0.size <= 0.2;
        if (!leading && (!previous || distance > 0.25 || !(/[\p{L}\d)]/u.test(previous.c) || (previous.c === "]" && species.has(previous))))) return null;
        latex += (leading ? "{}" : "") + op + "{";
      }
      script = op;
      lead = g;
    } else if (op) {
      const step = (g.origin[1] - lead.origin[1]) / lead.size,
        nested = g.size < lead.size * 0.85 && Math.abs(step) >= 0.12 ? step > 0 ? "_" : "^" : "";
      if (nested !== inner) latex += (inner ? "}" : "") + (nested ? nested + "{" : "");
      inner = nested;
    }
    const name = names.get(i);
    if (name) {
      text += op ? Array.from(name, op === "_" ? subscript : superscript).join("") : name;
      latex += worded.has(i) ? "\\text{" + name + "}" : functionLatex(name);
      previous = ink[i + name.length - 1];
      i += name.length - 1;
      continue;
    }
    // A mean's bar over the letter (written-math.js meanBars) is \bar{x}.
    if (overBar.has(g) && /^\p{L}$/u.test(c)) {
      text += (op ? (op === "_" ? subscript : superscript)(c) : c) + "\u0304";
      latex += "\\bar{" + c + "}";
      previous = g;
      continue;
    }
    // An upright "l" alone between operators, in a formula whose variables
    // are italic, is the digit 1 set with the letter's glyph (1 − x ln x):
    // a variable would be italic and a litre follows its number.
    if (c === "l" && !op && !isItalic(g) && !isBold(g) && ink.some(isItalic) &&
        (!ink[i - 1] || /^[(=+×÷/−–-]$/.test(ink[i - 1].c)) && (!ink[i + 1] || /^[)=+×÷/−–-]$/.test(ink[i + 1].c)) && ink.length > 1) {
      text += "1";
      latex += "1";
      previous = g;
      continue;
    }
    text += op ? (op === "_" ? subscript : superscript)(c) : degree ? c : g.c;
    // A bold letter is a vector or a matrix (r = −5j + λ(5i + 2k), B⁴).
    if (/^[A-Za-z]$/.test(c) && isBold(g)) { latex += "\\mathbf{" + c + "}"; previous = g; continue; }
    // (Upright letters of a concentration's formula, together: \mathrm{OH}.)
    if (/^[A-Za-z]$/.test(c) && species.has(g)) {
      const joined = !op && !script && species.has(previous) && /^[A-Za-z]$/.test(previous.c) && latex.endsWith("}");
      latex = joined ? latex.slice(0, -1) + c + "}" : latex + "\\mathrm{" + c + "}";
      previous = g;
      continue;
    }
    // An upright letter among italic ones is written upright where the
    // text route writes it so (inline-math.js letters, scripts.js runLatex):
    // as a script (the S of R_S, a label), under a subscript (the G of
    // G_Y(t)), and Euler's e under its exponent.
    const scriptAt = (k, down) => ink[k] && ink[k].size < base.size * 0.85 && (ink[k].bbox[0] - g.bbox[2]) / base.size <= 0.25 &&
      (down ? ink[k].origin[1] - base.origin[1] : base.origin[1] - ink[k].origin[1]) >= 0.12 * base.size;
    // (The l of a script's Cl, which chemistry papers set italic, is upright.)
    const chlorine = c === "l" && op && previous?.c === "C" && !isItalic(previous);
    if (/^[A-Za-z]$/.test(c) && (!isItalic(g) || chlorine) && ink.some((h) => /[A-Za-z]/.test(h.c) && isItalic(h)) &&
        (op || (!script && (scriptAt(i + 1, true) || (c === "e" && scriptAt(i + 1, false)))))) {
      latex = uprightAt === latex.length && op ? latex.slice(0, -1) + c + "}" : latex + "\\mathrm{" + c + "}";
      uprightAt = latex.length;
      previous = g;
      continue;
    }
    // The d of a differential is upright where it is printed so (∫ y dx,
    // dy/dx, d²y/dx²); the owner's ruling, 2026-12-27.
    if (!op && !script && (differentialD(ink, i) || (c === "d" && /^\d$/.test(ink[i + 1]?.c ?? "") && ink[i + 1].size < 0.85 * g.size && differentialD([g, ink[i + 2]], 0)))) {
      latex += "\\mathrm{d}";
      previous = g;
      continue;
    }
    latex += operatorLatex(c).replace(/∑/g, "\\sum ").replace(/[Δ∆]/g, "\\Delta ").replace(/δ/g, "\\delta ").replace(/∞/g, "\\infty ").replace(/…/g, "\\ldots ").replace(/⋯/g, "\\cdots ").replace(/↦/g, "\\mapsto ").replace(/±/g, "\\pm ").replace(/[½⅓⅔¼¾]/g, (r) => vulgar[r])
      .replace(/[⩽⩾≤≥≠≈≡]/g, (r) => relationLatex[r]).replace(/°/g, "^{\\circ}").replace(/′/g, "'").replace(/″/g, "''");
    previous = g;
  }
  if (overArrow.get(previous)) latex += "}";
  if (root?.sign === previous) return null;
  // Other Greek letters (θ, now read from MathMagic) become commands here.
  // (A degree sign set as a script of its own is the one script.)
  return text ? { text, latex: greekLatex(latex + shut() + (root ? "}".repeat(outer.length + 1) : "")).replace(/\^\{\^\{\\circ\}\}/g, "^{\\circ}")
    // (So is a prime: e′, not a prime on a script.)
    .replace(/\^\{('+)\}/g, "$1") } : null;
}

// Both sides must be centred on the same thin rule, and the wider must
// fill it. Judge the baseline of each side independently of small scripts.
// A piece's box by its ink: a space set after a fraction's part, on
// another baseline (the "I " of 1/I), is none of it.
const inked = (piece) => {
  const ink = !piece.latex && !piece.radicand ? (piece.glyphs ?? []).filter((g) => g.c.trim()) : [];
  return ink.length ? union(ink.map((g) => g.bbox)) : piece.box;
};
// The glyphs of a fraction's part: a script that is a line of its own
// inside another line's run (the ² of −b ± √(b² − 4ac)) goes where it stands.
function inOrder(side) {
  const list = [...side].sort(byX), glyphs = list.flatMap((p) => p.glyphs);
  return list.some((p, i) => i > 0 && p.box[0] < list[i - 1].box[2] - 0.5 && list.slice(0, i).some((q) => q.box[2] > p.box[2]))
    ? glyphs.filter((g) => g.c.trim() || !glyphs.some((h) => h !== g && h.c.trim() && h.bbox[0] < g.bbox[2] && h.bbox[2] > g.bbox[0])).sort((a, b) => a.bbox[0] - b.bbox[0])
    : side.flatMap((p) => p.glyphs);
}
// A part that is words and their unit in brackets (area (km²)): the words are
// text, the unit a unit. Null otherwise.
function measuredWords(side, base) {
  const glyphs = side.some((p) => p.radicand || p.latex || !p.glyphs) ? [] : inOrder(side), ink = glyphs.filter((g) => g.c.trim()),
    at = glyphs.findIndex((g) => g.c === "(");
  if (at < 1 || ink.at(-1).c !== ")" || ink.some((g) => /\p{L}/u.test(g.c) && isItalic(g))) return null;
  const head = glyphPiece(0, glyphs.slice(0, at), base).text.trim(), inside = glyphs.slice(at + 1, glyphs.indexOf(ink.at(-1)));
  if (!/^\p{L}{3,}(?: \p{L}+)*$/u.test(head) || !inside.some((g) => g.c.trim())) return null;
  const text = compact(glyphPiece(0, inside, base).text), unit = unitOnly(text);
  return unit && { text: head + " (" + text + ")", latex: "\\text{" + head + "}\\,(" + unit + ")" };
}
const loneBracket = (piece) => {
  const ink = piece.latex || piece.radicand || !piece.glyphs ? [] : piece.glyphs.filter((g) => g.c.trim());
  return ink.length === 1 && /^[()]$/.test(ink[0].c) ? ink[0] : null;
};
function fraction(rule, pieces, base, clear = 0.2, fullClear = clear) {
  const [left, y, right] = rule.box, em = base.size, width = right - left;
  const sides = [[], []];
  // A root over fractions (`radicand`, below) is one part, set by its box
  // just over or under the bar, not by its baseline; its pieces are its own.
  const rooted = new Set(pieces.filter((p) => p.radicand).flatMap((p) => p.members)), raisedBrackets = new Set();
  for (const piece of pieces) {
    if (rooted.has(piece)) continue;
    // (Set by its ink: spaces may run on past the bar, the "−" of
    // (5x − 2)/3 with the gap to the next expression in its line.)
    // (A pair of brackets of an extension font, their origins at their tops,
    // stands around ink of the numerator: 4 sin(n − ½) sin ½ over ….)
    const brace = loneBracket(piece), set = brace && y - brace.origin[1] > 1.1 * em && y - brace.origin[1] <= 1.6 * em &&
      pieces.some((p) => {
        const mate = loneBracket(p);
        return mate && mate.c !== brace.c && Math.abs(mate.origin[1] - brace.origin[1]) < 0.05 * em && mate.bbox[0] > left && mate.bbox[2] < right &&
          (brace.c === "(" ? mate.bbox[0] > brace.bbox[2] : mate.bbox[2] < brace.bbox[0]) && pieces.some((q) => !q.latex && q.glyphs && q !== p && q !== piece &&
            centre(q.box)[0] > Math.min(mate.bbox[0], brace.bbox[0]) && centre(q.box)[0] < Math.max(mate.bbox[2], brace.bbox[2]) &&
            q.base.origin[1] < y && q.base.origin[1] - brace.origin[1] >= 0.4 * em && q.base.origin[1] - brace.origin[1] <= em);
      });
    // (So does a pair set large about ink of the denominator, a little under
    // its baseline: the ( ) of 1/(1 + x²)³.)
    const sunk = brace && !set && brace.size > 1.2 * em && brace.origin[1] - y > em && brace.origin[1] - y <= 1.7 * em && pieces.some((p) => {
      const mate = loneBracket(p);
      return mate && mate.c !== brace.c && Math.abs(mate.origin[1] - brace.origin[1]) < 0.05 * em && mate.bbox[0] > left - 0.3 * em && mate.bbox[2] < right + 0.3 * em &&
        pieces.some((q) => !q.latex && q.glyphs && !loneBracket(q) && centre(q.box)[0] > Math.min(mate.bbox[0], brace.bbox[0]) && centre(q.box)[0] < Math.max(mate.bbox[2], brace.bbox[2]) &&
          brace.origin[1] - q.base.origin[1] >= 0 && brace.origin[1] - q.base.origin[1] <= 0.3 * em);
    });
    if (set || sunk) raisedBrackets.add(brace);
    const span = inked(piece), x = centre(span)[0], dy = set ? -0.5 : sunk ? 1 : piece.radicand
      ? piece.box[1] >= y ? (piece.box[1] - y) / em : piece.box[3] <= y ? (piece.box[3] - y) / em : Infinity
      : (piece.base.origin[1] - y) / em;
    // (A denominator that carries a stacked exponent stands lower: x^{8/3}.)
    const lowered = dy > 1.4 && dy <= 1.55 && pieces.filter((q) => q !== piece && !q.latex && q.glyphs && q.base.size < 0.85 * piece.base.size &&
      q.base.origin[1] > y && q.base.origin[1] < piece.base.origin[1] && q.box[0] - piece.box[2] > -0.1 * em && q.box[0] - piece.box[2] < 0.25 * em).length > 1;
    if (x < left || x > right || (piece.radicand ? Math.abs(dy) > 0.6 : Math.abs(dy) > 1.4 && !lowered)) continue;
    // (Brackets set around the bar in a line of their own, none of them
    // over it, are the row's: the "( )." of p(½).)
    if (!piece.latex && piece.glyphs?.some((g) => g.c.trim()) && piece.glyphs.every((g) => !g.c.trim() ||
        (/^[()[\].,;′″]$/.test(g.c) && ((g.bbox[0] + g.bbox[2]) / 2 < left || (g.bbox[0] + g.bbox[2]) / 2 > right))) &&
        [true, false].every((open) => piece.glyphs.some((g) => (open ? /^[(\[]$/ : /^[)\]]$/).test(g.c) &&
          (open ? left - g.bbox[2] : g.bbox[0] - right) > -0.2 * em && (open ? left - g.bbox[2] : g.bbox[0] - right) < 0.5 * em))) continue;
    // (A line of the sentence above, a line-space over the bar and wider
    // than it, is none of the fraction: its numerator stands on the bar.)
    if (!piece.radicand && dy < -0.9 && (span[0] < left - em * 0.2 || span[2] > right + em * 0.2)) continue;
    // (An italic letter's box, or a θ's, overhangs its ink by up to 0.3 em.)
    if (span[0] < left - em * 0.3 || span[2] > right + em * 0.3) return null;
    sides[dy < 0 ? 0 : 1].push(piece);
  }
  // A larger piece standing half its size or more over a small numerator
  // is the row above (the 0 of a case over the 1 of ¹⁄₈₁x²), not a part.
  const close = sides[0].filter((p) => !p.radicand).sort((a, b) => b.base.origin[1] - a.base.origin[1])[0];
  if (close) sides[0] = sides[0].filter((p) => p.radicand || raisedBrackets.has(loneBracket(p)) || !(p.base.size >= 1.2 * close.base.size && close.base.origin[1] - p.base.origin[1] > 0.5 * p.base.size));
  const terms = [], sizes = [];
  for (const [index, side] of sides.entries()) {
    if (!side.length) return null;
    const box = union(side.map(inked)), normal = (side.filter((p) => !raisedBrackets.has(loneBracket(p))).length ? side.filter((p) => !raisedBrackets.has(loneBracket(p))) : side).reduce((a, b) => a.base.size >= b.base.size ? a : b).base,
      size = normal.size;
    // A script near the rule is not a second full-size row. A fraction in
    // running text (½π) sets both parts smaller, so distances scale with them.
    if ((index ? normal.origin[1] - y < 0.5 * size : y - normal.origin[1] < (size >= 0.85 * em ? fullClear : clear) * size) ||
        Math.abs(centre(box)[0] - (left + right) / 2) > em * 0.25 ||
        size > em * 1.25 || size < em * 0.6) return null;
    if (side.some((p) => p.radicand) && side.length > 1) return null;
    // A part that is all words of prose (density of the rock, over density
    // of water) is text, its word spaces kept.
    const worded = side.some((p) => p.radicand || p.latex || !p.text) ? [] : [...side].sort(byX).map((p) => words(p)),
      prose = worded.length && worded.every((list) => list?.length && list.every(proseWord)) && worded.flat().some((w) => /\p{L}{3}/u.test(w.text))
        ? worded.map(wordText).join(" ") : null;
    const term = side[0].radicand ? side[0] : prose ? { text: prose, latex: "\\text{" + prose + "}" } : measuredWords(side, normal)
      ?? expression(inOrder(side).map((g) => raisedBrackets.has(g) ? { ...g, origin: [g.origin[0], normal.origin[1]] } : g), normal);
    if (!term || !/[A-Za-z0-9\u0391-\u03a9\u03b1-\u03c9]/u.test(term.text)) return null;
    terms.push(term);
    sizes.push(size);
  }
  if (Math.abs(sizes[0] - sizes[1]) > 0.2 * Math.max(...sizes)) return null;
  const all = sides.flat(), box = union(all.map(inked));
  // (Up to an em short when both are set on the bar's middle.)
  if (box[2] - box[0] < width - em * (sides.every((side) => Math.abs(centre(union(side.map(inked)))[0] - (left + right) / 2) <= 0.12 * em) ? 1 : 0.6)) return null;
  const roots = all.filter((p) => p.radicand), members = all.flatMap((p) => p.radicand ? p.members : [p]);
  return {
    ids: idsOf(members), members, box: union([box, rule.ink]), base, rule,
    ...(roots.length ? { rules: roots.flatMap((p) => p.rules) } : {}),
    text: terms[0].text + "/" + terms[1].text,
    // (An upright d alone over dx is the operator d/dx.)
    latex: "\\frac{" + (terms[0].latex === "d" && /^\\mathrm\{d\}/.test(terms[1].latex) ? "\\mathrm{d}" : terms[0].latex) + "}{" + terms[1].latex + "}",
  };
}

// Limits above and below a large operator belong on the neighbouring
// baseline, not in the preceding question or part. A limit may come as
// several small pieces on one baseline ("r", "=", "1", or "r 1" with the "="
// in the sign's own line), together centred on the sign. The sum stands on
// the baseline of the piece or fraction it is set against.
function summation(sign, pieces) {
  const em = sign.base.size, x = centre(sign.box)[0], y = sign.base.origin[1];
  // (Never an answer line's dots, centred under it.)
  const near = pieces.filter((p) => p !== sign && !p.latex && p.glyphs && p.base.size < 0.7 * em && !/^[.\u2026]{8,}$/.test(compact(p.text ?? "")) &&
    centre(p.box)[0] > sign.box[0] - 0.1 * em && centre(p.box)[0] < sign.box[2] + 0.1 * em &&
    Math.abs(p.base.origin[1] - y) < 1.2 * em);
  const limit = (list) => {
    if (!list.length) return null;
    const lead = list.reduce((a, b) => a.base.size >= b.base.size ? a : b).base;
    // A limit wider than its sign runs on past the sign's sides (the r of
    // "r = n + 1" under a narrow ∑): small pieces on the limit's baseline
    // that touch it are the limit's.
    for (let grown = true; grown; ) {
      grown = false;
      const [x0, , x1] = boxOf(list);
      for (const p of pieces) {
        if (p === sign || list.includes(p) || p.latex || !p.glyphs || p.base.size >= 0.7 * em || Math.abs(p.base.size - lead.size) > 0.2 * lead.size ||
            Math.abs(p.base.origin[1] - lead.origin[1]) > lead.size * 0.1 || p.box[0] - x1 > 0.3 * lead.size || x0 - p.box[2] > 0.3 * lead.size) continue;
        list = [...list, p];
        grown = true;
        break;
      }
    }
    if (list.some((p) => Math.abs(p.base.origin[1] - lead.origin[1]) > lead.size * 0.3) ||
        Math.abs(centre(boxOf(list))[0] - x) > 0.2 * em) return null;
    const value = expression(list.flatMap((p) => p.glyphs), lead);
    // (A limit neither begins nor ends with "=": part of it was not found.)
    return value && /^[A-Za-z0-9=+\-∞]+$/.test(value.text.replace(/[₀-₉⁰-⁹¹²³]/g, "0")) && !/^=|=$/.test(value.text) ? { ...value, list } : null;
  };
  // (Of the pieces over or under the sign, those nearest it: the line of the
  // sentence above, or a letter of it, may be centred over the sign too.)
  const nearest = (list) => {
    const close = list.reduce((a, b) => (!a || Math.abs(b.base.origin[1] - y) < Math.abs(a.base.origin[1] - y) ? b : a), null);
    return list.filter((p) => Math.abs(p.base.origin[1] - close.base.origin[1]) <= 0.3 * close.base.size);
  };
  const top = limit(nearest(near.filter((p) => p.base.origin[1] < y))), bottom = limit(nearest(near.filter((p) => p.base.origin[1] > y)));
  if (!top || !bottom) return null;
  const neighbour = pieces.filter((p) => {
    const space = gap(sign, p);
    return p !== sign && !near.includes(p) && space >= 0 && space < 0.5 * em && Math.abs(p.base.origin[1] - y) < em * 0.3;
  }).sort((a, b) => Math.abs(a.base.origin[1] - y) - Math.abs(b.base.origin[1] - y))[0];
  if (!neighbour) return null;
  const all = [sign, ...top.list, ...bottom.list];
  return {
    ids: idsOf(all), members: all, box: boxOf(all), base: neighbour.base,
    text: "∑_{" + bottom.text + "}^{" + top.text + "}",
    latex: "\\sum_{" + bottom.latex + "}^{" + top.latex + "}",
  };
}

// An integral sign: a tall ∫, two lines high (a sign glyph of its own size,
// or a text-size glyph of a maths font). It stands on the baseline of the
// piece beside it. Its limits are small pieces set against its top and its
// foot, read as expressions; a limit may hold a small fraction drawn with its
// own bar (⁵⁄₂, ¼π) or a radical (√2). With neither limit it is indefinite;
// with one alone, or small ink beside it that is no limit, it is not read.
// A piece whose only ink is "∫" (its line's text may still be the font's
// code, "y").
// A part split from a piece starts at its ink (straddling and splitMarks
// take a leading space for a run's continuation).
const fromInk = (list) => list.slice(Math.max(0, list.findIndex((g) => g.c.trim())));
const integralSign = (p) => !p.latex && p.glyphs?.filter((g) => g.c.trim()).map((g) => g.c).join("") === "∫";
// A limit set at the start of the integrand's line (MuPDF reads "0 y dx"
// as one line: the lower limit small, below the baseline, at the sign's
// foot) is a piece of its own, and the rest of the line another, on the
// baseline of its own ink.
function limitApart(sign, pieces) {
  const g = sign.glyphs.find((h) => h.c.trim()), em = g.size, x1 = g.bbox[2];
  const index = pieces.findIndex((p) => p !== sign && !p.latex && p.glyphs && p.box[0] >= x1 - 0.3 * em && p.box[0] <= x1 + 0.6 * em &&
    p.glyphs.some((h) => h.c.trim() && h.size >= 0.8 * em && Math.abs(h.origin[1] - g.origin[1]) <= 0.3 * em));
  if (index < 0) return;
  const piece = pieces[index], ink = piece.glyphs.filter((h) => h.c.trim());
  let k = 0;
  while (k < ink.length && ink[k].size < 0.8 * em && Math.abs(ink[k].origin[1] - g.origin[1]) >= 0.3 * em) k++;
  if (!k || k === ink.length) return;
  const at = piece.glyphs.indexOf(ink[k]);
  pieces.splice(index, 1, glyphPiece(piece.ids[0], piece.glyphs.slice(0, at), piece.base), glyphPiece(piece.ids[0], piece.glyphs.slice(at), piece.base));
}
function integral(sign, pieces, bars) {
  const g = sign.glyphs.find((h) => h.c.trim()), [x0, , x1] = g.bbox;
  // (A sign whose box is a letter's is as tall as its limits show: small
  // pieces set right of it, one over its top and one under its foot.)
  let [, y0, , y1] = g.bbox;
  if (y1 - y0 < 1.5 * g.size) {
    const beside = (p) => p !== sign && p.glyphs && !p.latex && p.base.size < 0.8 * g.size && p.box[0] >= x0 - 0.3 * g.size && p.box[0] <= x1 + 0.6 * g.size;
    const over = pieces.filter((p) => beside(p) && p.base.origin[1] <= y0 + 0.2 * g.size && p.base.origin[1] > y0 - 1.2 * g.size).sort((a, b) => a.box[1] - b.box[1])[0],
      under = pieces.filter((p) => beside(p) && p.box[1] >= y1 - 0.3 * g.size && p.box[1] < y1 + 0.8 * g.size).sort((a, b) => b.box[3] - a.box[3])[0];
    if (over && under && y1 - y0 < 1.5 * Math.min(over.base.size, under.base.size)) [y0, y1] = [Math.min(y0, over.box[1]), Math.max(y1, under.box[3])];
  }
  const tall = y1 - y0;
  const side = (p) => Math.min(Math.abs(gap(sign, p)), Math.abs(gap(p, sign)));
  // (A tall bracket alone is no row: the "(" of ∫(2 + 5x − …) dx.)
  const row = pieces.filter((p) => p !== sign && ((p.glyphs && !p.latex && !loneBracket(p)) || (p.rule && p.latex && p.box[0] >= x0)) &&
    // (A pi font's sign has a box far taller than its ink and stands a
    // little under the row: by its size then, 1.4 to 2.4 of the row's.)
    ((Math.abs(p.base.origin[1] - g.origin[1]) <= (g.size >= 1.4 * p.base.size ? 0.4 : 0.3) * p.base.size && tall >= 1.4 * p.base.size && tall <= 2.9 * p.base.size) ||
     (tall > 2.9 * p.base.size && tall <= 2.6 * g.size && g.size >= 1.4 * p.base.size && g.size <= 2.4 * p.base.size &&
      g.origin[1] - p.base.origin[1] >= 0 && g.origin[1] - p.base.origin[1] <= 0.55 * p.base.size)) &&
    ((gap(p, sign) >= -0.1 * p.base.size && gap(p, sign) < 1.5 * p.base.size) ||
     (gap(sign, p) >= -0.1 * p.base.size && gap(sign, p) < 1.5 * p.base.size)))
    .sort((a, b) => side(a) - side(b))[0];
  if (!row) return null;
  const base = row.base, em = base.size, line = base.origin[1];
  const small = pieces.filter((p) => p !== sign && p.glyphs && !p.latex && p.base.size < 0.8 * em &&
    p.box[0] >= x0 - 0.3 * em && p.box[0] <= x1 + 2.5 * em && p.box[1] >= y0 - 0.8 * em && p.box[3] <= y1 + 1.2 * em);
  // A limit's fraction: a short bar with small pieces over and under it
  // (its small numerator stands nearer the bar than a row's does).
  const fractions = bars.flatMap((rule) => {
    const [left, y, right] = rule.box;
    if (right - left > 1.5 * em || left < x0 - 0.3 * em || left > x1 + 1.5 * em || y < y0 - 0.6 * em || y > y1 + 0.8 * em) return [];
    const over = small.filter((p) => centre(p.box)[0] > left && centre(p.box)[0] < right && p.base.origin[1] < y && y - p.base.origin[1] < 1.2 * em);
    if (!over.length) return [];
    const size = Math.max(...over.map((p) => p.base.size)), term = fraction(rule, small, { ...base, size }, 0.1);
    return term ? [term] : [];
  });
  const parts = fractions.flatMap((f) => f.members);
  const items = [...small.filter((p) => !parts.includes(p)), ...fractions].sort(byX);
  const level = (item) => item.rule ? item.rule.box[1] : item.base.origin[1] - 0.3 * item.base.size;
  // Each limit is a run of items on one level, the first set against the
  // sign: the upper by its top, the lower by its foot.
  const limit = (upper) => {
    const list = [];
    for (const item of items) {
      const middle = level(item);
      if (upper ? middle > line - 0.55 * em : middle < line - 0.1 * em) continue;
      if (!list.length) {
        // (One set wholly over the sign may start at the sign's own edge.)
        const above = item.base.origin[1] <= y0 + 0.05 * em && item.box[0] >= x0 - 0.1 * em;
        if (item.box[0] > x1 + 0.6 * em || (upper && !above && item.box[0] < x0 + 0.3 * (x1 - x0))) continue;
      } else if (gap(list.at(-1), item) > 0.4 * em || Math.abs(level(item) - level(list[0])) > 0.4 * em) break;
      list.push(item);
    }
    if (!list.length) return null;
    const values = list.map((item) => item.latex ? item : expression(item.glyphs, item.base));
    if (!values.every(Boolean)) return undefined;
    // (A digit raised on the piece before it, both of the limit's size, is
    // its power: the 3 of an upper limit a³.)
    for (let i = values.length - 1; i > 0; i--) {
      const a = list[i - 1], b = list[i];
      if (a.latex || b.latex || !/^\d+$/.test(compact(b.text ?? "")) || !/[\p{L})]$/u.test(compact(a.text ?? "")) ||
          a.base.origin[1] - b.base.origin[1] < 0.2 * b.base.size || a.base.origin[1] - b.base.origin[1] > 0.6 * b.base.size) continue;
      values.splice(i - 1, 2, { text: values[i - 1].text + Array.from(values[i].text, superscript).join(""), latex: values[i - 1].latex + "^{" + values[i].latex + "}" });
    }
    const text = values.map((v) => v.text).join("");
    if (!/^[A-Za-z0-9\u03c0√∞+\-−–./]+$/u.test(text.replace(/[₀-₉⁰-⁹¹²³]/g, "0"))) return undefined;
    return { list, text, latex: glue(values.map((v) => v.latex)) };
  };
  const top = limit(true), bottom = limit(false);
  if (top === undefined || bottom === undefined || Boolean(top) !== Boolean(bottom)) return null;
  const limits = top ? [...top.list, ...bottom.list] : [];
  // Small ink against the sign that no limit took.
  if (items.some((item) => !limits.includes(item) && item.box[0] <= x1 + 0.6 * em)) return null;
  const members = [sign, ...limits.flatMap((item) => item.members ? [...item.members, item] : [item])];
  return {
    ids: idsOf(members), members, box: boxOf([sign, ...limits]), base, integral: true,
    text: "∫" + (top ? "_{" + bottom.text + "}^{" + top.text + "}" : ""),
    latex: "\\int" + (top ? "_{" + bottom.latex + "}^{" + top.latex + "}" : ""),
  };
}

// A piece set as a script of a row on `base`: smaller, raised or lowered by
// 0.12–0.9 em (withScripts decides which piece carries it).
const scriptOf = (p, base) => !p.latex && p.glyphs && p.base.size < base.size * 0.85 &&
  Math.abs(p.base.origin[1] - base.origin[1]) >= base.size * 0.12 &&
  Math.abs(p.base.origin[1] - base.origin[1]) <= base.size * 0.9;

// What a row reaches from its anchor: `members` on its baseline and
// `bridges` (scripts, fraction bars), taken while the gap to the row's
// furthest edge so far is under 0.8 em. A piece set inside another's span
// (the "x" inside "( )", a "1" between "=" and "and") is reached however the
// boxes sort, and a script (tan⁻¹ x) does not break the row. A piece of a
// line the row already holds is reached across any gap: a line is claimed
// whole ("= (0; 4; 1)     and     OC", spaced by the editor).
function reach(anchor, members, bridges = [], wide = 0, joiners = []) {
  const em = anchor.base.size, all = [...members, ...bridges], taken = new Set([anchor]), lines = new Set(anchor.ids ?? []);
  let [x0, , x1] = anchor.box;
  // A calculation set with wide spaces, each number and sign a piece of its
  // own ("5 − 4 × 3 − 9 − 2 = 0", 0.9 em apart), is reached token by token
  // across gaps under 1.2 em.
  const token = (p) => !p.latex && p.glyphs && /^(?:\d+(?:\.\d+)?|[+\-−–×÷=()])$/.test(compact(p.text ?? ""));
  const spaced = (p) => token(p) && [...taken].some((q) => token(q) && (gap(q, p) >= 0 ? gap(q, p) : gap(p, q)) < em * 1.2 &&
    (gap(q, p) >= 0 ? q.box[2] >= x1 - 0.01 : q.box[0] <= x0 + 0.01));
  // An "=" that ends its line opens its right side: the fraction or bar set
  // next, up to two ems off, is that side ("K_pc =" and its ratio).
  const opens = (p) => !p.glyphs && !anchor.latex && /=$/.test(compact(anchor.text ?? "")) && x1 === anchor.box[2] &&
    p.box[0] >= x1 && p.box[0] - x1 < em * 2;
  for (let grown = true; grown; ) {
    grown = false;
    for (const p of all) {
      // (`wide`: the gap, in em, a relation of an aligned system stands off its own sides.)
      if (taken.has(p) || ((p.box[0] - x1 >= em * 0.8 || x0 - p.box[2] >= em * 0.8) && !(p.ids ?? []).some((id) => lines.has(id)) && !spaced(p) && !opens(p) &&
          !(p.box[0] - anchor.box[2] < em * wide && anchor.box[0] - p.box[2] < em * wide) &&
          // (`joiners`: a word set between two formulas of the row, up to 1.5 em off each.)
          !((joiners.includes(p) && p.box[0] - x1 < em * 1.5 && x0 - p.box[2] < em * 1.5) ||
            joiners.some((q) => taken.has(q) && (gap(q, p) >= 0 ? gap(q, p) : gap(p, q)) < em * 1.5)))) continue;
      taken.add(p);
      for (const id of p.ids ?? []) lines.add(id);
      [x0, x1] = [Math.min(x0, p.box[0]), Math.max(x1, p.box[2])];
      grown = true;
    }
  }
  return taken;
}

// MuPDF may give the glyphs of one row several lines, one set inside
// another's span ("( )" and the "x" of f(x), "= and" and the "1" of y = 1
// and). Pieces on one baseline that overlap become one piece, its glyphs in
// order; a space glyph under the other piece's ink is dropped.
function interleave(row, em) {
  const out = [];
  for (const piece of row) {
    const last = out.at(-1);
    if (!last || last.latex || piece.latex || !last.glyphs || !piece.glyphs ||
        piece.box[0] >= last.box[2] - 0.15 * em) {
      out.push(piece);
      continue;
    }
    const covered = (g, other) => !g.c.trim() &&
      other.some((h) => h.c.trim() && h.bbox[0] < (g.bbox[0] + g.bbox[2]) / 2 && h.bbox[2] > (g.bbox[0] + g.bbox[2]) / 2);
    // A glyph both lines list at one position (MuPDF repeats the "m" after
    // ½ in ½mv²) is read once; the copy stays owned by the row.
    const list = [], shadow = [...(last.shadow ?? []), ...(piece.shadow ?? [])];
    for (const g of [...last.glyphs.filter((g) => !covered(g, piece.glyphs)),
      ...piece.glyphs.filter((g) => !covered(g, last.glyphs))].sort((a, b) => a.origin[0] - b.origin[0]))
      (g.c.trim() && list.some((h) => h.c === g.c && Math.abs(h.origin[0] - g.origin[0]) < 0.1 * em &&
        Math.abs(h.origin[1] - g.origin[1]) < 0.1 * em) ? shadow : list).push(g);
    out[out.length - 1] = { ...glyphPiece(last.ids[0], list, last.base), ids: [...new Set([...last.ids, ...piece.ids])], shadow };
  }
  return out;
}

// A MuPDF line may run from a fraction's part into the row beside it (the
// "1" of ½ and the π after it, "1 π"). A piece whose glyphs over a bar sit
// off the row's baseline, above or below the bar, while those beside it sit
// on the baseline, is split at the bar's ends.
function straddling(pieces, rule, base, others = []) {
  const [left, y, right] = rule.box, em = base.size, row = base.origin[1];
  // Glyphs beside the bar may be another fraction's, over or under its bar
  // at the same level (the "1 1" of 1/Q and 1/N across a solidus).
  const apart = (g) => others.some(({ box }) => Math.abs(box[1] - y) < 1 && (g.bbox[0] + g.bbox[2]) / 2 >= box[0] && (g.bbox[0] + g.bbox[2]) / 2 <= box[2]);
  const over = (g) => (g.bbox[0] + g.bbox[2]) / 2 >= left && (g.bbox[0] + g.bbox[2]) / 2 <= right;
  return pieces.flatMap((piece) => {
    if (piece.latex || !piece.glyphs) return [piece];
    const ink = piece.glyphs.filter((g) => g.c.trim()), inside = ink.filter(over), outside = ink.filter((g) => !over(g));
    if (!inside.length || !outside.length ||
        // (A script of the row set clear of the bar, in the part's line: the
        // ² of ¼t², after the numerator 1.)
        // (So is a bracket printed tall across the bar: the ")" of (V₂/V₁)d.)
        !outside.every((g) => Math.abs(g.origin[1] - row) <= em * 0.18 || apart(g) ||
          (/^[()[\]]$/.test(g.c) && g.bbox[1] < y && g.bbox[3] > y && g.bbox[3] - g.bbox[1] >= 1.3 * em) ||
          (g.size < em * 0.85 && (g.bbox[0] - right >= em * 0.2 || left - g.bbox[2] >= em * 0.2))) ||
        !inside.every((g) => Math.abs(g.origin[1] - row) >= em * 0.2) ||
        !inside.every((g) => g.origin[1] < y || g.bbox[1] > y - em * 0.1)) return [piece];
    // One line may hold both parts ("p(21" of p(½ cosec θ)): each is a piece.
    const parts = [];
    for (const g of piece.glyphs) {
      const side = g.c.trim() ? (over(g) ? (g.origin[1] < y ? 1 : 2) : 0) : parts.at(-1)?.side;
      if (parts.length && parts.at(-1).side === side) parts.at(-1).list.push(g);
      else parts.push({ side, list: [g] });
    }
    // (A piece joined from several lines keeps them all.)
    return parts.filter(({ list }) => list.some((g) => g.c.trim())).map(({ list }) => ({ ...glyphPiece(piece.ids[0], list, piece.base), ids: piece.ids }));
  });
}

// The d of a differential set against its variable (the "dx" of "3xdx"):
// an upright d before an italic letter, in a font that tells the two apart.
const differentialD = (ink, i) => ink[i]?.c === "d" && !isItalic(ink[i]) && /^[A-Za-z\u03b1-\u03c9]$/u.test(ink[i + 1]?.c ?? "") && isItalic(ink[i + 1]);
function mathPiece(piece, afterNumber = true, measured = false) {
  if (piece.latex) return piece;
  const { text, glyphs, base } = piece;
  // A unit set as a piece of its own after its number ("5", "cm" of
  // OA = 5 cm): upright letters, never bold, that spell a unit and nothing
  // else (an upright e, i or d is a constant or an operator).
  const alone = measured && glyphs?.some((g) => g.c.trim()) && !/^[eid]$/.test(compact(text)) &&
    glyphs.every((g) => !g.c.trim() || (!isItalic(g) && !isBold(g))) ? unitOnly(text) : null;
  if (alone) return { text, latex: "\\," + alone };
  const unit = quantitySpans(text).at(-1);
  // A bare unit follows a number ("5.0", "Ω"); after a variable "A²" is a matrix.
  if (unit && unit[1] === Array.from(text).length && (afterNumber || /\d/.test(text)) &&
      !(glyphs.length && isItalic(glyphs.at(-1)))) {
    const head = Array.from(text).slice(0, unit[0]).join("");
    if (!head) return { text, latex: unit[2] };
    if (/=\s*$/.test(head)) {
      const value = expression(glyphs.filter((g) => g.c.trim()).slice(0, compact(head).length), base);
      if (value) return { text, latex: value.latex + unit[2] };
    }
  }
  // A solidus then an upright unit is the quantity/unit convention's
  // ("1/I / A⁻¹", a quantity over its unit): the unit stays a unit.
  const per = /^\/\s*(\S.*)$/.exec(text.trim()), scaled = per ? quantitySpans(per[1]) : [],
    perUnit = per && (unitOnly(per[1]) ?? (scaled.length === 1 && scaled[0][0] === 0 && scaled[0][1] === Array.from(per[1]).length ? scaled[0][2] : null));
  if (perUnit && !glyphs.some((g) => /\p{L}/u.test(g.c) && isItalic(g))) return { text, latex: "/" + perUnit };
  // Bold capitals are matrices however many stand together (CAB).
  const matrices = glyphs.filter((g) => /[A-Za-z]/.test(g.c)).every((g) => /[A-Z]/.test(g.c) && isBold(g));
  // Three letters together are a word; a subscript letter among them (the n
  // of nIₙ₋₁) is not one of them.
  // Nor is a letter exponent (the m of atᵐ, no "atm").
  const ink = glyphs.filter((g) => g.c.trim()), lowered = subscriptLetters(ink),
    letters = ink.filter((g) => /\p{L}/u.test(g.c)), main = letters.reduce((a, b) => (b.size > a.size ? b : a), letters[0]),
    raisedLetter = (g) => main && /\p{L}/u.test(g.c) && g.size < 0.8 * main.size && main.origin[1] - g.origin[1] >= 0.12 * main.size;
  let k = 0;
  const apart = (g, i) => lowered.has(g) || raisedLetter(g) || differentialD(ink, i),
    index = (c) => c.trim() && apart(ink[k], k++),
    spelt = ink.length === Array.from(compact(text)).length ? Array.from(text, (c) => (index(c) ? "·" : c)).join("") : text;
  // (Italic letters with a capital after the first are a product, no word:
  // the BNx of E = αBNx√(k/m).)
  const product = (run) => /^.+[A-Z]/.test(run) && letters.filter((g) => /[A-Za-z]/.test(g.c)).every(isItalic);
  if ((!matrices && (spelt.replace(functionNames, "").match(/[a-zA-Z]{3,}/g) ?? []).some((run) => !product(run))) || /\.{2}/.test(text)) return null;
  return measuredExpression(glyphs, base) ?? expression(glyphs, base);
}

// Units inside a piece: upright letters, never bold, at the row's size on
// its baseline, that spell a unit and stand a thin space after a number
// ("5.0 cm ⩽ p ⩽ 45.0 cm") or, closing the piece, after an italic variable
// ("BC = x m"). The rest is read around them; null when there is none.
function measuredExpression(glyphs, base) {
  const ink = glyphs.filter((g) => g.c.trim()).sort((a, b) => a.origin[0] - b.origin[0]), em = base.size,
    level = (g) => g.size >= 0.85 * em && Math.abs(g.origin[1] - base.origin[1]) <= 0.1 * em,
    letter = (g) => /^\p{L}$/u.test(g.c) && level(g) && !isItalic(g) && !isBold(g);
  const units = [];
  for (let i = 1; i < ink.length; i++) {
    if (!letter(ink[i]) || letter(ink[i - 1])) continue;
    let j = i;
    while (j + 1 < ink.length && letter(ink[j + 1]) && (ink[j + 1].bbox[0] - ink[j].bbox[2]) / em <= 0.12) j++;
    const before = ink[i - 1], after = ink[j + 1], gap = (ink[i].bbox[0] - before.bbox[2]) / em,
      name = ink.slice(i, j + 1).map((g) => g.c).join(""), unit = /^[eid]$/.test(name) ? null : unitOnly(name);
    const number = /^\d$/.test(before.c) && level(before), variable = /^[A-Za-z]$/.test(before.c) && level(before) && isItalic(before) && !after;
    if (unit && (number || variable) && gap >= 0.08 && gap <= 0.5 && !(after && (/^[\p{L}\d(]$/u.test(after.c) || !level(after))))
      units.push({ i, j, name, unit });
    i = j;
  }
  if (!units.length) return null;
  let text = "", latex = "", from = 0;
  for (const { i, j, name, unit } of [...units, null].map((u) => u ?? { i: ink.length, j: ink.length - 1 })) {
    if (i > from) {
      const value = expression(ink.slice(from, i), base);
      if (!value) return null;
      text += (text ? " " : "") + value.text;
      latex += value.latex;
    }
    if (unit) {
      text += " " + name;
      latex += "\\," + unit;
    }
    from = j + 1;
  }
  return { text, latex };
}

// Letters set smaller and lowered against a piece's largest letter: indices.
function subscriptLetters(glyphs) {
  const letters = glyphs.filter((g) => /\p{L}/u.test(g.c)), main = letters.reduce((a, b) => (b.size > a.size ? b : a), letters[0]);
  const under = (list, lead) => list.filter((g) => g.size < 0.8 * lead.size && g.origin[1] - lead.origin[1] >= 0.12 * lead.size);
  // A script's own index (the r of x^{w_r}) is lowered against the script.
  const scripts = main ? letters.filter((g) => g.size < 0.8 * main.size) : [],
    second = scripts.reduce((a, b) => (b.size > a.size ? b : a), scripts[0]);
  return new Set(main ? [...under(letters, main), ...(second ? under(scripts, second) : [])] : []);
}
// A piece's words with their glyphs (its text and its ink correspond one to
// one), or null when they do not.
function words(piece) {
  // A comma or semicolon is a word of its own, and so is a full stop ending
  // a word: either ends a formula ("= 1, show", "x = 1. Give").
  // (A control character ending a line, IB's "\b", is no ink.)
  const ink = piece.glyphs?.filter((g) => /[^\s\p{Cc}]/u.test(g.c)) ?? [],
    list = [...piece.text.replace(/\p{Cc}/gu, " ").matchAll(/(\s*)([,;]|[^\s,;.]+(?:\.[^\s,;.]+)*|\.+)/g)];
  if (Array.from(list.map((m) => m[2]).join("")).length !== ink.length) return null;
  let k = 0;
  return list.map(([, space, text], i) => {
    const glyphs = ink.slice(k, k += Array.from(text).length);
    return { text, glyphs, box: union(glyphs.map((g) => g.bbox)), spaced: i > 0 && space.length > 0 };
  });
}
// Words written back as printed: a comma split off by words() keeps its place.
const wordText = (list) => list.map((w, i) => (i && w.spaced ? " " : "") + w.text).join("");
// A word of prose: a two-letter English word ("is", "of"; "xy" and "dx" are
// products), or three or more letters not printed in italic (an unnamed
// merged font counts as upright) and not a function name; or punctuation
// that ends a formula.
const shortWords = new Set(["am", "an", "as", "at", "be", "by", "do", "if", "in", "is", "it", "no", "of", "on", "or", "so", "to", "up", "we"]);
const proseWord = ({ text, glyphs }) => {
  if (/^[,.;:]/.test(text)) return true;
  // A word carrying a script is maths ("at²" of ½at²).
  if (/[⁰-⁹⁺⁻₀-₉₊₋]/.test(text)) return false;
  // So is one with a letter subscript (the Iₙ of "1)In").
  if (subscriptLetters(glyphs).size) return false;
  // Or a letter exponent (Aⁿ is no "An").
  const lettered = glyphs.filter((g) => /\p{L}/u.test(g.c)), main = lettered.reduce((a, b) => (b.size > a.size ? b : a), lettered[0]);
  if (main && lettered.some((g) => g.size < 0.8 * main.size && main.origin[1] - g.origin[1] >= 0.12 * main.size)) return false;
  // A ligature is its letters ("ﬁnd" is a word of four).
  const letters = text.normalize("NFKC").replace(/[^A-Za-z]/g, "");
  // A function name set against its argument ("2sinx", "sinθ"): a number
  // before it, or italic letters after it, make it maths ("cost" stays prose).
  const named = mathFunctions.find((f) => letters.startsWith(f) && letters.length - f.length <= 2);
  if (named && (/^\d/.test(text) || glyphs.filter((g) => /[A-Za-z]/.test(g.c)).slice(named.length)
    .every(isItalic))) return false;
  // So does its argument's bracket set against it ("log([OH⁻]²)", "ln(cosh").
  if (mathFunctions.some((f) => text.startsWith(f + "("))) return false;
  if (letters.length === 2) return shortWords.has(letters.toLowerCase());
  // Italic letters with a differential's d among them ("3xdx") are maths.
  return letters.length >= 3 && !mathFunctions.includes(letters) && !mathFunctions.includes(letters.slice(1)) &&
    !glyphs.filter((g, i) => /[A-Za-z]/.test(g.c) && !differentialD(glyphs, i)).every(isItalic);
};
const piecePart = (piece, list) => ({
  ...piece, glyphs: list.flatMap((w) => w.glyphs), text: wordText(list),
  box: union(list.map((w) => w.box)),
});

// The formula is the stretch of mathematical pieces around the anchor (an
// equals sign or a sum); prose before and after stays in the block as text.
// An equation editor sets each part of a formula apart, so prose is only
// split from a formula of two or more pieces. `rest` is what follows the
// formula, where the row may hold another. With `vector` the formula is
// the row's first vector term and what it reaches, whatever relation the
// row holds before it.
const mapping = (p) => !p.latex && compact(p.text ?? "") === "↦";
// A sentence's line may hold more than one relation ("… is y = f(x), where
// f(x) = (4x − 3)^{5/3} − …"): the formula is read from each in turn, the
// first that reads standing.
function algebra(row, vector = false) {
  for (let pick = 0; ; pick++) {
    const value = algebraAt(row, vector, pick);
    if (value !== null) {
      if (value || vector) return value || null;
      break;
    }
  }
  // No relation of the row reads, and a fraction stands before the first of
  // them ("point B (π/4, 7). The line y = 5 meets …"): the fraction alone is
  // read, the relation left to the sentence.
  const first = row.findIndex((p) => p.integral || p.latex?.startsWith("\\sum") || relations.test(p.text) || mapping(p)),
    lone = row.findIndex((p) => p.rule && p.latex?.startsWith("\\frac"));
  // (So is one in a row without a relation that did not read with what
  // stands beside it: "log_p (1/X),".)
  if (vector || lone < 0 || (first >= 0 && lone >= first)) return null;
  // (Not one under a printed root, √(4/5 ag): the root's reader takes it.)
  if (/√\s*$/.test(row[lone - 1]?.text ?? "")) return null;
  return algebraAt(row.map((p, i) => (i === lone ? { ...p, bare: true } : p)), false, 0, lone) || null;
}
function algebraAt(row, vector, pick, forced = -1) {
  const single = row.length === 1;
  // (A mapping's arrow, f : x ↦ (2x + 3)², stands where a relation does.)
  let anchor = forced >= 0 ? forced : vector ? row.findIndex((p) => p.vector || p.matrix) : row.findIndex((p) => p.latex?.startsWith("\\sum") || p.integral || relations.test(p.text) || mapping(p));
  // A fraction or a matrix alone in a sentence anchors only a row without a
  // relation ("Translate triangle T by the vector (0; −2).").
  if (anchor < 0) anchor = row.findIndex((p) => p.bare || p.matrix || p.vector || p.root || p.enclosure);
  if (anchor < 0) return pick ? false : null;
  // An anchor line may hold prose too ("Let Sₙ =", "= and"): split it there.
  const own = row[anchor].latex ? null : words(row[anchor]);
  if (pick && !own?.some(proseWord)) return false;
  if (own?.some(proseWord)) {
    // (A bracket anchoring its row, the "(" of "Calculate (" before
    // 3 × 10⁻³)³, is the last word of its line.)
    const found = own.flatMap((w, i) => (/[∑]/.test(w.text) || relations.test(w.text) || (row[anchor].enclosure && i === own.length - 1 && w.text === "(")) ? [i] : []);
    if (pick >= Math.max(1, found.length)) return false;
    const at = found[pick] ?? -1;
    if (at < 0 || proseWord(own[at])) return null;
    let a = at, b = at;
    while (a > 0 && !proseWord(own[a - 1])) a--;
    while (b + 1 < own.length && !proseWord(own[b + 1])) b++;
    const split = [own.slice(0, a), own.slice(a, b + 1), own.slice(b + 1)].filter((list) => list.length)
      .map((list) => piecePart(row[anchor], list));
    row = [...row.slice(0, anchor), ...split, ...row.slice(anchor + 1)];
    anchor += a > 0 ? 1 : 0;
  }
  const sum = row.findIndex((p) => p.latex?.startsWith("\\sum") || p.integral || ((p.bare || p.matrix || p.vector || p.root || p.enclosure) && p === row[anchor]));
  // A two-letter piece between operators is a product, not a word (the
  // "by" of ax + by + cz = d).
  // After an integral sign the integrand runs to its differential, whatever
  // the font says of its letters (a merged font names no italic): a word
  // there whose letters are function names, single letters and pairs that
  // are no English word is maths, the "(f(x)+sin" and "x)dx" of
  // ∫(f(x) + sin x) dx. The piece must hold the differential.
  const letterRuns = (text) => text.normalize("NFKC").match(/[A-Za-z]+/g) ?? [];
  const integrandWord = (w) => !/^[,.;:]/.test(w.text) && letterRuns(w.text).every((run) => {
    const name = mathFunctions.filter((f) => run.startsWith(f) || run.endsWith(f)).sort((x, y) => y.length - x.length)[0];
    // (A name set tight between two letters: the "xlnx" of ∫x ln x dx.)
    const held = mathFunctions.some((f) => run.length === f.length + 2 && run.slice(1, -1) === f);
    return run.length === 1 || (run.length === 2 && !shortWords.has(run.toLowerCase())) || (name && run.length - name.length <= 1) || held ||
      /^[a-z]?d[a-z]$/.test(run);
  });
  const integrand = (i) => i > 0 && row.slice(0, i).some((p) => p.integral) && !row[i].latex &&
    (words(row[i]) ?? []).some((w) => /(?:^|[^A-Za-z])[a-z]?d[a-z\u03b8\u03c6]$|^d[a-z\u03b8\u03c6]$/u.test(w.text.replace(/[).,;]+$/, "")) && integrandWord(w));
  const prose = (w, i) => proseWord(w) && !(integrand(i) && integrandWord(w));
  const maths = (i) => {
    const value = mathPiece(row[i]), list = words(row[i]) ?? [];
    if (integrand(i) && value && !list.some((w) => prose(w, i))) return value;
    // An upright short word stays one ("is −8/3."): a product is italic.
    const operand = list.length === 1 && /^[A-Za-z]{2}$/.test(list[0].text) &&
      !(shortWords.has(list[0].text.toLowerCase()) && !list[0].glyphs.some((g) => /[A-Za-z]/.test(g.c) && isItalic(g))) &&
      (/[+\-−=×÷⩽⩾≤≥<>≠≈≡]$/.test(row[i - 1]?.text ?? "") || /^[+\-−=×÷⩽⩾≤≥<>≠≈≡]/.test(row[i + 1]?.text ?? ""));
    // A colon set alone between two terms is a ratio's (AP : PB = 1 : 3).
    const ratio = list.length === 1 && list[0].text === ":" &&
      [row[i - 1], row[i + 1]].every((p) => p && mathPiece(p) && !(words(p) ?? []).some(proseWord));
    if (value && ratio) return value;
    return value && (operand || !list.some(proseWord)) ? value : null;
  };
  // The name of a mapping with its colon ("T :" before a vector and its ↦)
  // leads the formula.
  const named = (i) => mapping(row[anchor]) && row[i + 1]?.matrix && !row[i].latex && /^\p{L}:$/u.test(compact(row[i].text ?? "")) ? mathPiece(row[i]) : null;
  let lo = anchor, hi = anchor;
  // (A fraction read alone, `forced`, takes nothing beside it.)
  while (forced < 0 && lo > 0 && (maths(lo - 1) || named(lo - 1))) lo--;
  while (forced < 0 && hi + 1 < row.length && maths(hi + 1)) hi++;
  const terms = row.slice(lo, hi + 1).map((p, i) => i === 0 && lo < anchor && named(lo) ? { ...p, text: compact(p.text), latex: named(lo).latex.replace(/^([A-Za-z])/, isItalic(p.glyphs.find((g) => g.c.trim())) ? "$1" : "\\mathrm{$1}") } : p), context = [...row.slice(0, lo), ...row.slice(hi + 1)].map((p) => p.box);
  let prefix = row.slice(0, lo).map((p) => p.text), rest = row.slice(hi + 1);
  // The pieces either side may hold the formula's first or last words.
  if (forced < 0 && lo > 0) {
    const list = words(row[lo - 1]);
    let cut = list?.length ?? 0;
    // A formula does not begin with its relation: bold capitals just before
    // it are its left side, matrices (CAB = …), however they spell.
    const matrices = (w) => lo === anchor && /^[A-Z]{1,4}$/.test(w.text) && w.glyphs.filter((g) => g.c.trim()).every((g) => isBold(g));
    while (cut > 0 && (!proseWord(list[cut - 1]) || (cut === list.length && matrices(list[cut - 1])))) cut--;
    if (list && cut < list.length) {
      terms.unshift(piecePart(row[lo - 1], list.slice(cut)));
      prefix = row.slice(0, lo - 1).map((p) => p.text).concat(cut ? [wordText(list.slice(0, cut))] : []);
      context.splice(lo - 1, 1, ...list.slice(0, cut).map((w) => w.box));
    }
  }
  if (forced < 0 && hi + 1 < row.length) {
    const list = words(row[hi + 1]);
    let cut = 0;
    while (list && cut < list.length && !prose(list[cut], hi + 1)) cut++;
    if (cut) {
      terms.push(piecePart(row[hi + 1], list.slice(0, cut)));
      rest = [...(cut < list.length ? [piecePart(row[hi + 1], list.slice(cut))] : []), ...row.slice(hi + 2)];
      const at = context.length - (row.length - hi - 1);
      context.splice(at, 1, ...list.slice(cut).map((w) => w.box));
    }
  }
  prefix = proseJoin(prefix);
  // A displayed formula keeps its full stop, as a whole-line display did.
  if (!prefix && rest.length === 1 && rest[0].text.trim() === ".") {
    terms.push({ ...rest.pop(), latex: "." });
    context.pop();
  }
  const suffix = proseJoin(rest.map((p) => p.text));
  // A ratio (w : (x + y + z) = 3 : 5) is not an equation of its middle terms.
  if (/:$/.test(prefix) || /^:/.test(suffix)) return null;
  // A relation inside a prose line ("for 0 ⩽ x ⩽ 2π.") is split from it on
  // its evidence; an equation is not.
  const ink = terms.flatMap((t) => [...(t.glyphs ?? []), ...(t.members ?? []).flatMap((m) => m.glyphs ?? [])]),
    inequality = !ink.some((g) => g.c === "=") && relationEvidence(ink);
  if ((prefix || suffix) && terms.length < 2 && sum < 0 && !inequality) return null;
  if (!prefix && !suffix && single && sum < 0 && !/\(.*\)/.test(row[0].text)) return null;
  // Terms are read one by one and joined in order, so a term set around
  // another ("( )" around the "x" of P(x), as separate lines), or prose set
  // across the formula (a comma line over "C, dy/dx"), cannot be read.
  const em = terms.find((term) => term.base)?.base.size ?? 0, box = boxOf(terms);
  // (By ink: a line's box holds the space set after its "=".)
  if (terms.some((term, i) => i && inked(term)[0] < inked(terms[i - 1])[2] - 0.15 * em)) return null;
  if (context.some((b) => b[0] < box[2] - 0.15 * em && b[2] > box[0] + 0.15 * em)) return null;
  // Letters under one arrow set as separate pieces (O, P of OP) are one term.
  const edge = (term, last) => (term.glyphs ?? []).filter((g) => g.c.trim()).sort((a, b) => a.origin[0] - b.origin[0]).at(last ? -1 : 0);
  for (let i = terms.length - 1; i > 0; i--) {
    const a = terms[i - 1], b = terms[i], arrow = overArrow.get(edge(a, true));
    if (arrow && !a.latex && !b.latex && overArrow.get(edge(b, false)) === arrow)
      terms.splice(i - 1, 2, { ...a, ids: [...a.ids, ...b.ids], glyphs: [...a.glyphs, ...b.glyphs], text: a.text + b.text, box: union([a.box, b.box]) });
  }
  // A term that opens with a raised sign set right after the term before it
  // (the "−" of 3t^{−½}, a line of its own with the fraction after it) is
  // that term's script.
  for (let i = terms.length - 1; i > 0; i--) {
    const a = terms[i - 1], b = terms[i], end = edge(a, true), start = edge(b, false);
    // (Or goes on with the script that term ends in, on its level: the "+ b"
    // of 10^{ax + b}, whose "+" leads the line ", where a and b …".)
    const level = end && start && end.size < 0.85 * a.base?.size && Math.abs(end.size - start.size) <= 0.1 * a.base.size && Math.abs(end.origin[1] - start.origin[1]) <= 0.05 * a.base.size;
    if (a.latex || b.latex || !a.base || !end || !start || !/^[−–+-]$/.test(start.c) || start.size >= 0.85 * a.base.size ||
        a.base.origin[1] - start.origin[1] < 0.12 * a.base.size || a.base.origin[1] - start.origin[1] > 0.9 * a.base.size ||
        (Math.abs(end.origin[1] - a.base.origin[1]) > 0.1 * a.base.size && !level) || start.bbox[0] - end.bbox[2] > 0.25 * a.base.size || start.bbox[0] - end.bbox[2] < -0.1 * a.base.size) continue;
    terms.splice(i - 1, 2, { ...a, ids: [...a.ids, ...b.ids], glyphs: [...a.glyphs, ...b.glyphs], text: a.text + b.text, box: union([a.box, b.box]) });
  }
  // A function name set in two pieces ("cos", "ec" of cosec x) is one name:
  // upright letters touching on one baseline that spell a longer name.
  for (let i = terms.length - 1; i > 0; i--) {
    const a = terms[i - 1], b = terms[i], end = edge(a, true), start = edge(b, false);
    const tail = /[a-z]+$/.exec(a.text.trimEnd())?.[0], head = /^[a-z]+/.exec(b.text)?.[0];
    if (!tail || !head || a.latex || b.latex || !a.base || [end, start].some(isItalic)) continue;
    const name = mathFunctions.find((f) => (tail + head).startsWith(f));
    if (!name || name.length <= tail.length) continue;
    if ((start.bbox[0] - end.bbox[2]) / a.base.size > 0.12 || Math.abs(start.origin[1] - end.origin[1]) > 0.1 * a.base.size) continue;
    terms.splice(i - 1, 2, { ...a, ids: [...a.ids, ...b.ids], glyphs: [...a.glyphs, ...b.glyphs], text: a.text.trimEnd() + b.text, box: union([a.box, b.box]) });
  }
  // (A unit also closes the formula after a lone italic variable: "BC = x m".)
  const lone = (term) => {
    const ink = (term.glyphs ?? []).filter((g) => g.c.trim());
    return !term.latex && ink.length === 1 && /^[A-Za-z]$/.test(ink[0].c) && isItalic(ink[0]);
  };
  // A round bracket pair around two rows with no bar is a binomial
  // coefficient where a column vector cannot stand: right before the letter
  // it multiplies (the (n r) of "(n r) aⁿ⁻ʳ bʳ"), or in a row of factorials.
  const chosen = (term, i) => {
    const rows = term.matrix ? /^\\begin\{pmatrix\}([^&\\-][^&\\]*) \\\\ ([^&\\-][^&\\]*)\\end\{pmatrix\}$/.exec(term.latex) : null;
    const next = terms[i + 1], first = next && !next.latex ? next.glyphs?.find((g) => g.c.trim()) : null;
    return rows && ((first && /^\p{L}$/u.test(first.c) && isItalic(first) && first.size >= 0.85 * term.base.size && gap(term, next) < 0.35 * term.base.size) ||
      terms.some((t) => !t.latex && /[\p{L}\d)]!/u.test(compact(t.text ?? "")) || /[\p{L}\d)]!/u.test(t.latex ?? "")))
      ? { ...term, latex: "\\binom{" + rows[1].trim() + "}{" + rows[2].trim() + "}" } : term;
  };
  terms.splice(0, terms.length, ...terms.map(chosen));
  // (A unit may follow a column vector: "(27 48) km".)
  const values = terms.map((term, i) => mathPiece(term, i > 0 && /\d\s*$/.test(terms[i - 1].text), i > 0 && (terms[i - 1].latex
    ? /^\\begin\{([pb])matrix\}.*\\end\{\1matrix\}$/.test(terms[i - 1].latex) : true) && (Boolean(terms[i - 1].latex) ||
    (/\d\s*$/.test(terms[i - 1].text) || (i > 1 && lone(terms[i - 1]) && terms.slice(i + 1).every((t) => /^[.,;]?$/.test((t.text ?? "").trim())))))));
  if (!values.every(Boolean)) return null;
  const text = values.map((term) => term.text).join("");
  // An integral ends with its differential (dx, dθ): without it the
  // integrand was not read.
  // (An integral later in the sentence is another formula's: "a graph of
  // y = ln x to show … the true value of ∫ ln x dx".)
  if (row[sum]?.integral && sum >= lo && sum <= hi && !/d[A-Za-z\u0370-\u03ff](?![A-Za-z])/u.test(text.slice(text.indexOf(row[sum].text) + row[sum].text.length))) return null;
  const mapped = /^[^↦=⩽⩾≤≥<>≠≈≡]+↦[^↦]+$/.test(text) && terms.some(mapping);
  if (sum < 0 && !mapped && (!relations.test(text) || text.split(/[=⩽⩾≤≥<>≠≈≡]/).some((side) => !side))) return null;
  if (sum < 0 && !mapped && !ink.some((g) => g.c === "=") && !inequality) return null;
  // A formula cannot begin or end with a binary operator or a relation
  // ("+25x = …" lost its start, "z = cos θ +" its end).
  if (/^[+=×÷/⩽⩾≤≥<>≠≈≡]|[+\-−=×÷/⩽⩾≤≥<>≠≈≡]$/.test(text)) return null;
  return { prefix, suffix, text, latex: differentials(glue(values.map((term) => term.latex)), terms), box, terms, rest };
}

// Pieces of prose beside a formula are joined by spaces, but a point or an
// interval set in pieces ("(", "-", "2", ",", "-", "1", ")") is not spaced
// inside: among pieces that are only brackets, digits, signs and commas, no
// space before , . ) (nor before the prose after them, when it starts so) or
// after (, nor between a sign after a bracket or comma and its digit.
function proseJoin(texts) {
  const numeric = (text) => /^[()[\]\d.,+\-−–/]+$/.test(text);
  return texts.reduce((out, text, i) => {
    if (!i) return text;
    const a = texts[i - 1].trim(), b = text.trim(),
      // A degree sign set as its own piece stands against its number.
      // A comma or full stop that goes on with prose stands against the
      // word before it ("x > a" then ", and that …").
      tight = (/\d$/.test(a) && /^°/.test(b)) || (numeric(a) && /^[,.)\]]/.test(b)) || (/[\p{L}\p{N})]$/u.test(a) && /^[,.;](?:\s|$)/.test(b)) || (numeric(b) && (/[([]$/.test(a) ||
        (/^[+\-−–]$/.test(a) && /^\d/.test(b) && /[([,]$/.test(texts[i - 2]?.trim() ?? ""))));
    return out + (tight ? "" : " ") + text;
  }, "");
}

// The differential that ends an integrand (the dx of ∫ y dx, a dθ) is set
// off by a thin space: \int_{0}^{1}y\,dx. It is the first d and letter after
// the sign that ends the formula or stands before a relation or operator;
// a d elsewhere (dy/dx, a command's letter) is left alone.
const differential = new RegExp("(?:d|\\\\mathrm\\{d\\})(?:[A-Za-z]|\\\\(?:alpha|beta|gamma|delta|varepsilon|epsilon|zeta|eta|vartheta|theta|kappa|lambda|mu|nu|xi|pi|rho|sigma|tau|varphi|phi|chi|psi|omega)(?![A-Za-z]) ?)(?=$|[\\s=<>+\\-.,;)]|\\\\(?:leqslant|geqslant|le|ge|neq|approx|equiv)(?![A-Za-z]))", "gu");
function differentials(latex, terms) {
  let from = 0;
  for (const term of terms.filter((t) => t.integral)) {
    const at = latex.indexOf(term.latex, from);
    if (at < 0) continue;
    from = at + term.latex.length;
    differential.lastIndex = from;
    let found;
    while ((found = differential.exec(latex)) && found[0][0] === "d" && /\\[A-Za-z]*$/.test(latex.slice(from, found.index)));
    if (!found || found.index === from) continue;
    // Its d may end one piece and its variable begin the next (f(x)d | x).
    const ink = terms.flatMap((t) => t.glyphs ?? []).filter((g) => g.c.trim()),
      own = found[0].startsWith("d") && ink.some((g, i) => differentialD(ink, i)) ? "\\mathrm{d}" + found[0].slice(1) : found[0];
    latex = latex.slice(0, found.index) + "\\," + own + latex.slice(found.index + found[0].length);
    from = found.index + 2 + own.length;
  }
  return latex;
}

// Two separately painted harpoons may have been assigned to opposite ends
// of the gap. Only stacked, aligned opposing arrows form an equilibrium.
function equilibrium(row) {
  const arrows = row.flatMap((p) => p.glyphs ?? []).filter((g) => g.paints && /^[→←]$/.test(g.c));
  if (arrows.length !== 2) return false;
  const [a, b] = arrows.sort((a, b) => a.bbox[1] - b.bbox[1]);
  return a.c === "→" && b.c === "←" && a.bbox[3] <= b.bbox[1] &&
    b.bbox[3] - a.bbox[1] <= a.size &&
    [0, 2].every((i) => Math.abs(a.bbox[i] - b.bbox[i]) < a.size * 0.2);
}

function reaction(row, next) {
  // A charge set as a run of its own (the ²⁻ of SO₄²⁻) touches its formula.
  let text = row.map((p, i) => (i && /^[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻₀₁₂₃₄₅₆₇₈₉]/.test(p.text) &&
    p.box[0] - row[i - 1].box[2] < 0.2 * p.base.size ? "" : " ") + p.text).join("").replace(/\s+/g, " ")
    .replace(/ (?=\((?:s|g|l|aq)\))/g, "").replace(/\s*([+→⇌])\s*/g, " $1 ").trim();
  if (equilibrium(row)) text = text.replace(/[→←]\s*[→←]/, "⇌");
  const [chem] = chemicalSpans(text);
  if (!/[→⇌]/.test(text) || !chem || chem[0] || chem[1] !== Array.from(text).length) return null;
  let latex = chem[2];
  if (next && /^[Δ∆]/.test(next.text) && next.text.includes("=")) {
    const change = mathPiece(next);
    // A raised "o" with a drawn bar is the standard-state sign, which the
    // text route reads (⦵); the change then stays a block of its own.
    if (change?.latex.includes("\\pu{") && !change.latex.includes("^{o}")) {
      row.push(next);
      text += "  " + next.text;
      latex += " \\qquad " + change.latex;
    }
  }
  return { text, latex };
}

// The pieces of one raised level that run on from `first`, each set right
// against the one before it on its baseline at its size, with `first`.
function continued(first, pieces, em) {
  const found = new Set(first);
  for (const p of found)
    for (const q of pieces)
      if (!found.has(q) && Math.abs(q.base.size - p.base.size) < 0.1 * em && Math.abs(q.base.origin[1] - p.base.origin[1]) < 0.05 * em &&
        gap(p, q) > -0.1 * em && gap(p, q) < 0.2 * em) found.add(q);
  return found;
}

// MathType sets a script as its own line (the ³ of x³, smaller and raised):
// it joins the row piece it follows, so expression() writes ^{3}.
function withScripts(row, pieces, base, thin = []) {
  const em = base.size;
  // The numerator of a case fraction set as an exponent stands higher than
  // a script (the 1 of (3x + 2)^{−⅓}, an em over the baseline): small
  // digits up to 1.5 em up, on a rule under an em wide.
  const tallOf = (g) => {
    const held = row.find((s) => s.latex && s.box[3] - s.box[1] >= 1.5 * em && g.bbox[0] - s.box[2] > -0.2 * em && g.bbox[0] - s.box[2] < 0.4 * em);
    // (A bracket set on its row from a font's tall box keeps that reach: displayRows.)
    return held && held.box[3] - held.box[1] > g.bbox[3] - g.bbox[1] ? [held.box[1], held.box[3]] : g.fontBox ? [g.fontBox[1], g.fontBox[3]] : [g.bbox[1], g.bbox[3]];
  };
  // (On a tall closing bracket it stands a script's line higher than a
  // power there: the 3 of (x²/4)^{3/2}.)
  const closing = (p) => Math.max(0, ...row.flatMap((q) => q.latex || !q.glyphs ? [] : q.glyphs.filter((g) => /^[)\]]$/.test(g.c) &&
    p.box[0] - g.bbox[2] > -0.2 * em && p.box[0] - g.bbox[2] <= 0.25 * em).map((g) => tallOf(g)[1] - tallOf(g)[0])));
  const numerator = (p) => base.origin[1] - p.base.origin[1] <= Math.max(em * 1.5, closing(p) >= 1.5 * em ? closing(p) / 2 + 0.9 * em : 0) && base.origin[1] - p.base.origin[1] > 0 &&
    p.glyphs.filter((g) => g.c.trim()).every((g) => /^\d$/.test(g.c)) &&
    thin.some(({ box }) => box[2] - box[0] < em && (box[0] + box[2]) / 2 > p.box[0] - 0.3 * em && (box[0] + box[2]) / 2 < p.box[2] + 0.3 * em &&
      box[1] - p.base.origin[1] >= -0.05 * em && box[1] - p.base.origin[1] <= 0.3 * em);
  // (A power on a tall closing bracket, around a fraction, stands up to
  // half the bracket's height over the baseline: the 6 of (4 − x/16)⁶.)
  // (A bracket glyph whose box is a letter's stands as tall as the built
  // fraction it closes: the 2 of (1 + 1/x²)².)
  const onBracket = (p) => p.base.origin[1] < base.origin[1] && row.some((q) => !q.latex && q.glyphs?.some((g) => /^[)\]]$/.test(g.c) &&
    tallOf(g)[1] - tallOf(g)[0] >= 1.5 * em && p.box[0] - g.bbox[2] > -0.2 * em && p.box[0] - g.bbox[2] <= 0.25 * em &&
    base.origin[1] - p.base.origin[1] <= (tallOf(g)[1] - tallOf(g)[0]) / 2 + 0.3 * em && p.base.origin[1] > tallOf(g)[0])) ||
    // (A bracket set off the row's baseline is printed larger than its
    // box: a power on it stands up to 1.2 em up, the n of (1 + x²)ⁿ.)
    (p.base.origin[1] < base.origin[1] && base.origin[1] - p.base.origin[1] <= 1.2 * em && row.some((q) => !q.latex && q.glyphs?.some((g) => /^[)\]]$/.test(g.c) &&
      g.size >= 0.85 * em && Math.abs(g.origin[1] - base.origin[1]) >= 0.1 * em && Math.abs(g.origin[1] - base.origin[1]) <= 0.4 * em &&
      p.box[0] - g.bbox[2] > -0.2 * em && p.box[0] - g.bbox[2] <= 0.25 * em))) ||
    // (… and the digits of a fraction after its sign there: the 3 and 4 of (…)^{−¾}.)
    (p.base.origin[1] < base.origin[1] && /^\d+$/.test(compact(p.text ?? "")) && pieces.some((q) => q !== p && !q.latex && q.glyphs && !row.includes(q) &&
      /^[−–+-]$/.test(compact(q.text ?? "")) && q.base.size < em * 0.85 && onBracket(q) && p.box[0] - q.box[2] > -0.1 * em && p.box[0] - q.box[2] < 0.25 * em &&
      Math.abs(p.base.origin[1] - q.base.origin[1]) <= 0.6 * em));
  // (… and the pieces that go on with such a power on its level, the − 3x
  // after the 4 of (1/9)^{4 − 3x}, each a line of its own.)
  const raisedPieces = pieces.filter((p) => !row.includes(p) && !p.latex && p.glyphs && p.base.size < em * 0.85 && p.base.origin[1] < base.origin[1]);
  const level = continued(raisedPieces.filter(onBracket), raisedPieces, em);
  const scripts = pieces.filter((p) => !row.includes(p) && !p.latex && p.glyphs &&
    p.base.size < em * 0.85 && Math.abs(p.base.origin[1] - base.origin[1]) >= em * 0.12 &&
    (Math.abs(p.base.origin[1] - base.origin[1]) <= em * 0.9 || numerator(p) || onBracket(p) || level.has(p)));
  if (!scripts.length) return row;
  // (What goes on from such a power, on the baseline of its first sign or
  // digit: the n of (1 − x²)^{−½n}.)
  for (let grown = true; grown; ) {
    grown = false;
    const next = pieces.find((p) => !scripts.includes(p) && !row.includes(p) && !p.latex && p.glyphs && p.base.size < em * 0.85 && scripts.some((s) => onBracket(s) &&
      Math.abs(s.base.origin[1] - p.base.origin[1]) <= 0.05 * em && Math.abs(s.base.size - p.base.size) <= 0.1 * em) &&
      scripts.some((s) => p.box[0] - s.box[2] > -0.1 * em && p.box[0] - s.box[2] <= 0.25 * em && Math.abs(s.base.origin[1] - p.base.origin[1]) <= 0.4 * em));
    if (next) grown = Boolean(scripts.push(next));
  }
  const terms = row.map((p) => ({ ...p }));
  // The full-size glyph a script follows: its host piece's last, or one
  // inside a piece whose line runs on past the script (the ₁ of "Π₁, giving").
  const before = (p, script) => p.glyphs.filter((g) => g.c.trim() && g.size >= em * 0.85 &&
    g.bbox[2] <= script.box[0] + 0.2 * em).sort((a, b) => b.bbox[2] - a.bbox[2])[0];
  for (const script of scripts.sort(byX)) {
    // A script set over or under the last one joined (a case fraction's
    // parts, each a line of its own) has the same host.
    // So has one set under a small raised glyph that ends its host's line
    // (the 2 of "cot ½x" under the 1 of "3 sin x cot 1"), in a row that
    // holds a built part or no prose: the text route reads the case
    // fractions of a sentence ("when t = ⅙π is 6 m s⁻²").
    const ended = (p) => {
      if (!row.some((q) => q.latex) && row.some((q) => !q.latex && q.glyphs && (words(q) ?? []).some(proseWord))) return null;
      // (All of a raised run that ends it: the ₁ of z₁³ᵏ stands under the 3.)
      const ink = p.glyphs.filter((g) => g.c.trim()), up = (g) => g.size < 0.85 * em && base.origin[1] - g.origin[1] >= 0.12 * em,
        run = ink.slice(ink.findLastIndex((g) => !up(g)) + 1);
      return run.length && script.base.origin[1] > run.at(-1).origin[1] ? union(run.map((g) => g.bbox)) : null;
    };
    const stacked = (p) => [p.tail, p.latex || !p.glyphs ? null : ended(p)].some((box) => box && centre(script.box)[0] > box[0] - 0.1 * em && centre(script.box)[0] < box[2] + 0.1 * em);
    let host = terms.filter((p) => !p.latex && p.glyphs && (gap(p, script) >= -0.2 * em || stacked(p)) && gap(p, script) <= 0.25 * em)
      .sort((a, b) => b.box[2] - a.box[2])[0];
    // (Or a script of the piece on the script's own baseline that it
    // continues: the 1 of tan⁻¹, a line of its own after the "−" in "tan⁻ (".)
    const led = (p) => p.glyphs.filter((g) => g.c.trim() && g.bbox[2] <= script.box[0] + 0.2 * em).sort((a, b) => b.bbox[2] - a.bbox[2])[0];
    // (Or a part of a case fraction led by a raised sign in that piece,
    // the 1 and the 3 of (2 − 3x)^{−⅓}, each a line of its own after the
    // "−" in ")⁻ . The curve": digits stacked with the other part, within
    // half an em of the sign's baseline.)
    const digits = (q) => q.glyphs.filter((g) => g.c.trim()).every((g) => /^\d$/.test(g.c));
    const part = (p) => led(p) && /^[−–+-]$/.test(led(p).c) && base.origin[1] - led(p).origin[1] >= 0.12 * em && digits(script) &&
      Math.abs(led(p).origin[1] - script.base.origin[1]) <= 0.5 * em &&
      scripts.some((q) => q !== script && digits(q) && Math.abs(centre(q.box)[0] - centre(script.box)[0]) < 0.3 * em &&
        Math.abs(q.base.origin[1] - script.base.origin[1]) >= 0.3 * em && Math.abs(q.base.origin[1] - script.base.origin[1]) <= 1.2 * em);
    // (Not one under or over a full-size glyph of that piece: the ² of the
    // next line's σ² under the "l" of "interval".)
    // (No script stands on an operator sign: the n after the "+" of
    // "ⁿC₃ + ⁿC₂" leads the C.)
    const signEnded = (p) => {
      const last = p.glyphs.filter((g) => g.c.trim()).at(-1);
      return Boolean(last) && /^[+−–=×÷<>⩽⩾-]$/.test(last.c) && last.size >= 0.75 * em && Math.abs(last.origin[1] - base.origin[1]) <= 0.1 * em;
    };
    if (host && signEnded(host) && script.base.origin[1] < base.origin[1] && /^\p{L}/u.test(compact(script.text ?? ""))) host = undefined;
    const inner = !host && terms.find((p) => !p.latex && p.glyphs && p.box[0] < script.box[0] && p.box[2] > script.box[2] &&
      !p.glyphs.some((g) => g.c.trim() && g.size >= em * 0.85 && g.bbox[0] < centre(script.box)[0] && g.bbox[2] > centre(script.box)[0]) &&
      ((before(p, script) && script.box[0] - before(p, script).bbox[2] <= 0.25 * em) ||
        (led(p) && led(p).size < em * 0.85 && (Math.abs(led(p).origin[1] - script.base.origin[1]) <= 0.1 * em || part(p)) && script.box[0] - led(p).bbox[2] <= 0.25 * em)));
    host ??= inner;
    // A raised script right before a piece that opens with a letter, clear
    // of the piece before itself, leads that letter (the n of ⁿP₃).
    const first = (p) => p.glyphs.find((g) => g.c.trim());
    const led0 = !host && script.base.origin[1] < base.origin[1] && terms.find((p) => !p.latex && p.glyphs && gap(script, p) > -0.15 * em && gap(script, p) < 0.2 * em &&
      first(p).size >= 0.85 * em && /^\p{L}$/u.test(first(p).c) && !terms.some((q) => q !== p && !(!q.latex && q.glyphs && signEnded(q)) && gap(q, script) > -0.2 * em && gap(q, script) < 0.2 * em));
    if (led0) {
      Object.assign(led0, glyphPiece(led0.ids[0], [...script.glyphs, ...led0.glyphs], led0.base, first(led0)), { ids: [...script.ids, ...led0.ids] });
      continue;
    }
    // Above 0.7 em only a closing bracket carries a script, or a script
    // already joined carries its own (the 2 of e^{−x²}, smaller again and
    // raised or lowered against the x).
    const last = host?.glyphs.filter((g) => g.c.trim()).sort((a, b) => b.bbox[2] - a.bbox[2])[0];
    const nested = last && last.size < em * 0.85 && script.base.size < last.size * 0.85 && script.box[0] - last.bbox[2] <= 0.25 * em &&
      Math.abs(script.base.origin[1] - last.origin[1]) >= 0.12 * last.size && Math.abs(script.base.origin[1] - last.origin[1]) <= 0.7 * last.size;
    if (!host || (Math.abs(script.base.origin[1] - base.origin[1]) > em * 0.7 && before(host, script)?.c !== ")" && !numerator(script) && !nested)) continue;
    // (The bracket it stands on is as tall as the fraction it closes, with
    // the 0.3 em over half its height that onBracket allows.)
    const closing = before(host, script), tall = closing && /^[)\]]$/.test(closing.c) ? tallOf(closing) : null,
      stood = (g) => (g === closing && tall && tall[1] - tall[0] > g.bbox[3] - g.bbox[1] ? { ...g, bbox: [g.bbox[0], tall[0] - 0.6 * em, g.bbox[2], tall[1]] } : g);
    if (inner) {
      const list = [...host.glyphs.filter((g) => g.c.trim() || !script.glyphs.some((h) => h.c.trim() &&
        h.bbox[0] < (g.bbox[0] + g.bbox[2]) / 2 && h.bbox[2] > (g.bbox[0] + g.bbox[2]) / 2)), ...script.glyphs]
        .map(stood)
        .sort((a, b) => a.origin[0] - b.origin[0]);
      Object.assign(host, glyphPiece(host.ids[0], fromInk(list), host.base), { ids: [...host.ids, ...script.ids], shadow: [...(host.shadow ?? []), ...(closing ? [closing] : [])] });
      continue;
    }
    const raised = script.base.origin[1] < base.origin[1];
    if (closing) host.shadow = [...(host.shadow ?? []), closing];
    host.tail = script.box;
    host.ids = [...host.ids, ...script.ids];
    host.glyphs = [...host.glyphs.map(stood), ...script.glyphs];
    host.box = union([host.box, script.box]);
    host.text += Array.from(compact(script.text), raised ? superscript : subscript).join("");
  }
  return terms;
}

// A MuPDF line may join glyphs of different rows: a numerator's "+" and the
// sentence's full stop, or a sum's lower limit and its sign. Split it into
// runs at a baseline step between glyphs of one size, or at a glyph far
// larger or smaller than the last full-size one (a large operator). An
// integral sign is a run of its own, whatever its size ("Let Iₙ = ∫").
function runs(id, line, glyphs, base) {
  const ink = glyphs.filter((g) => g.c.trim());
  if (ink.length < 2) return null;
  // The line's commonest glyph size (the larger of two as common).
  const sizes = new Map();
  for (const g of ink) sizes.set(g.size.toFixed(1), (sizes.get(g.size.toFixed(1)) ?? 0) + 1);
  const body = Number([...sizes].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0]);
  const parts = [];
  let signed = false;
  for (const g of glyphs) {
    const part = parts.at(-1);
    if (!g.c.trim()) {
      part?.glyphs.push(g);
      continue;
    }
    if (!part) {
      parts.push({ lead: g, glyphs: [g] });
      continue;
    }
    // A script far off its part's row, set right against an earlier part, is
    // that part's (the numerator's ² of p²/l², printed after both letters).
    const owner = g.size < 0.85 * part.lead.size && Math.abs(g.origin[1] - part.lead.origin[1]) > 1.1 * part.lead.size ? parts.slice(0, -1).find((p) => {
      const last = p.glyphs.findLast((h) => h.c.trim()), em = p.lead.size, rise = Math.abs(g.origin[1] - p.lead.origin[1]);
      return g.size < 0.85 * em && rise >= 0.12 * em && rise <= 0.7 * em && g.bbox[0] - last.bbox[2] > -0.1 * em && g.bbox[0] - last.bbox[2] < 0.25 * em;
    }) : null;
    if (owner) {
      owner.glyphs.push(g);
      continue;
    }
    const ratio = g.size / part.lead.size,
      step = Math.abs(g.origin[1] - part.lead.origin[1]) / Math.max(g.size, part.lead.size);
    const similar = ratio >= 0.85 && ratio <= 1 / 0.85;
    // A line that opens with a script of the line before it (the n of Sₙ
    // in "n =", of Aⁿ in "n = (", the 1 of a₁ in "1 = 1 and") is parted
    // after the script. (Not after a sign, a charge "2– + 4H+": a
    // reaction's line is the chemistry route's whole. Nor one with only
    // punctuation set against it, a case fraction's denominator, "24.":
    // a full stop spaced from it is the row's, "2 ." after "… − T_V".)
    // (Small parts alone may stand before it, the 6 of ⅚ before the kπi of
    // an exponent and the bracket it ends in.)
    const opens = parts.slice(0, -1).every((p) => p.lead.size < 0.85 * g.size) && ratio > 1 / 0.85 && step >= 0.12 && step <= 0.9 &&
      // (A script raised a third of an em or more over the punctuation is
      // no denominator: the 2 of "(π/a)²." in "2.".)
      (part.glyphs.some((h) => !h.c.trim()) || ink.slice(ink.indexOf(g)).some((h) => !/^[.,;:]$/.test(h.c)) || g.origin[1] - part.lead.origin[1] >= 0.3 * g.size) &&
      part.glyphs.every((h) => !h.c.trim() || /[\p{L}\d]/u.test(h.c)) &&
      part.glyphs.every((h) => !h.c.trim() || (h.size < 0.85 * g.size && Math.abs(h.origin[1] - part.lead.origin[1]) < 0.01));
    // (A limit's "=" before the bracket of the term its sum is set against,
    // the r = 1 under ∑ and the "(" of a denominator: "= (".)
    const equals = ratio >= 1.25 && step >= 0.12 && /^[([]$/.test(g.c) && part.glyphs.map((h) => h.c).join("").trim() === "=";
    // A solidus as tall as the two fractions it stands between ("I /" of
    // (1/I)/(1/A)) is a part of its own.
    const solidus = (g.c === "/" && ratio >= 1.25) || (part.lead.c === "/" && ratio <= 0.8 && part.glyphs.filter((h) => h.c.trim()).length === 1);
    // An enlarged bracket that leads a part (the ")" of "(0.059/z) log …",
    // set half as large again as the line's text around a fraction) is a
    // part of its own; a bracket of the text's size before its power is not.
    const bracket = ratio <= 0.8 && g.size >= 0.85 * body && part.lead.size > 1.25 * body && /^[()[\]]$/.test(part.lead.c) && part.glyphs.filter((h) => h.c.trim()).length === 1;
    // A printed radical sign whose origin stands up to an em over the
    // baseline (an in-house font's: the sign of "√3" at its top) leads the
    // glyphs after it, which are no run of another row.
    const rooted = part.lead.c === "√" && part.glyphs.filter((h) => h.c.trim()).length === 1 && similar &&
      g.origin[1] > part.lead.origin[1] && step <= 1 && part.lead.bbox[3] >= g.origin[1] - 0.1 * g.size;
    // A script's own script (the 4 pt ₂ of p²_{Cl₂} in 11 pt) is no far
    // smaller glyph of another row: it is set against the script before it.
    const last = part.glyphs.findLast((h) => h.c.trim()), nested = last.size < 0.85 * part.lead.size && g.size < 0.85 * last.size && g.size >= 0.5 * last.size &&
      Math.abs(g.origin[1] - last.origin[1]) >= 0.12 * last.size && Math.abs(g.origin[1] - last.origin[1]) <= 0.7 * last.size &&
      g.bbox[0] - last.bbox[2] > -0.1 * last.size && g.bbox[0] - last.bbox[2] < 0.25 * last.size;
    if (ratio >= 1.8 || (ratio <= 1 / 1.8 && !nested) || (similar && step >= 0.4 && !rooted) || g.c === "∫" || part.lead.c === "∫" || opens || bracket || equals || solidus)
      parts.push({ lead: g, glyphs: [g] });
    else {
      part.glyphs.push(g);
      if (similar) part.lead = g;
      signed ||= rooted;
    }
  }
  // (A line that is such a sign and its radicand stands on the radicand's
  // baseline, not at the sign's origin.)
  if (parts.length < 2 && !signed) return null;
  return parts.map(({ lead, glyphs: list }) => glyphPiece(id, list, base, lead));
}
// A piece made from some of a line's glyphs, its text written from them: a
// space glyph, or a gap of a quarter em where the PDF draws none, parts words.
function glyphPiece(id, list, base, lead) {
  const ink = list.filter((g) => g.c.trim());
  lead ??= ink.reduce((a, b) => (b.size > a.size ? b : a));
  let text = "", last = null;
  for (const [i, g] of list.entries()) {
    if (!g.c.trim()) {
      // A space set inside the glyph before it parts no word. Nor does one
      // set at a script's size on its level right before it (the "d ²" of
      // d², as the text route reads it: written-math.js inlineRows).
      const next = list.slice(i + 1).find((h) => h.c.trim());
      const scripted = last && next && g.size < lead.size * 0.85 && next.size < lead.size * 0.85 && last.size >= lead.size * 0.85 &&
        Math.abs(next.origin[1] - g.origin[1]) < 0.05 * lead.size && Math.abs(next.origin[1] - lead.origin[1]) >= 0.12 * lead.size &&
        next.bbox[0] - last.bbox[2] < 0.25 * lead.size;
      if (last && !scripted && g.bbox[2] > last.bbox[2] + 0.05 * lead.size) text = text.replace(/ ?$/, " ");
      continue;
    }
    const shift = (g.origin[1] - lead.origin[1]) / lead.size;
    if (last && !text.endsWith(" ") && (g.bbox[0] - last.bbox[2]) / lead.size > 0.25) text += " ";
    // (A script's minus is written as a script: the "s⁻²" of "6 m s⁻²".)
    text += g.size < lead.size * 0.85 && Math.abs(shift) >= 0.12 ? (shift > 0 ? subscript : superscript)(g.c.replace(/^[–−]$/, "-")) : g.c;
    last = g;
  }
  const box = union(ink.map((g) => g.bbox));
  return { ids: [id], base: { ...base, origin: [ink[0].origin[0], lead.origin[1]], size: lead.size, font: lead.font, bbox: box }, box, text: text.trimEnd(), glyphs: list };
}

// A cell of a matrix or of cases: its parts in order, each a stack (a
// fraction) or a glyph. Glyph runs read as expressions, led by their first
// full-size glyph (−½ is "-" then \frac{1}{2}); null when one does not read.
function readCell(parts, size) {
  const runs = [];
  for (const part of parts) {
    if (part.stack) runs.push(part.stack);
    else if (runs.at(-1)?.glyphs) runs.at(-1).glyphs.push(part.g);
    else runs.push({ glyphs: [part.g] });
  }
  const values = runs.map((run) => {
    if (run.latex) return run;
    const lead = run.glyphs.filter((g) => g.size >= 0.85 * size).sort((a, b) => a.bbox[0] - b.bbox[0])[0];
    return lead ? expression(run.glyphs, { ...lead }) : null;
  });
  return values.length && values.every(Boolean) ? { text: values.map((v) => v.text).join(""), latex: glue(values.map((v) => v.latex)) } : null;
}
// The parts of a row's items for readCell, in order.
const cellParts = (items) => items.flatMap((p) => p.latex ? [{ stack: p, box: p.box }] : (p.glyphs ?? []).filter((g) => g.c.trim()).map((g) => ({ g, box: g.bbox })))
  .sort((a, b) => a.box[0] - b.box[0]);
// A piece split into runs at marked glyphs (a bracket's), each mark run with
// the glyphs of one mark (side(g): 0 for other ink, else the mark's key).
function splitMarks(p, side) {
  const parts = [];
  for (const g of p.glyphs) {
    if (parts.at(-1)?.side === side(g)) parts.at(-1).list.push(g);
    else parts.push({ side: side(g), list: [g] });
  }
  return parts.filter(({ list }) => list.some((h) => h.c.trim()))
    .map(({ side, list }) => glyphPiece(p.ids[0], list, p.base, side ? list[0] : undefined));
}

// The rows of a grid beside a tall bracket or brace stand at one pitch. Two
// or more rows inside the bracket's own box give that pitch, and a row
// outside the box is the grid's only when it continues it (within 15%): the
// line of the sentence above (its comma between the brackets) or the mark
// of the part printed below stands at the text's line space, not the
// grid's. A box that holds under two rows (an editor's scaled glyph, whose
// box does not show its height) tells nothing, and every row is kept.
function pitched(clusters, box, size) {
  const within = clusters.filter((c) => c.y > box[1] && c.y < box[3] + 0.4 * size);
  if (within.length < 2) return clusters;
  const pitch = (within.at(-1).y - within[0].y) / (within.length - 1), even = (gap) => Math.abs(gap - pitch) <= 0.15 * pitch;
  let lo = clusters.indexOf(within[0]), hi = clusters.indexOf(within.at(-1));
  while (lo > 0 && even(clusters[lo].y - clusters[lo - 1].y)) lo--;
  while (hi + 1 < clusters.length && even(clusters[hi + 1].y - clusters[hi].y)) hi++;
  return clusters.slice(lo, hi + 1);
}

// A matrix or column vector: "(" and ")" glyphs on one baseline around a
// grid of two or more rows of entries at about one line pitch, with nothing
// else between them. A formula editor draws the tall bracket from one glyph
// whose box does not show its height (it may sit at the top of the grid or
// at its middle), so the grid, not the glyph, gives the extent. Rows go by
// baseline (a smaller piece beside an entry is its script), columns by the
// entries' horizontal overlap; a fraction entry (½) is read from its bar.
// The matrix stands on the baseline of the row it is set in ("A = (…).").
// Pieces holding a bracket and other ink ("= (") are split at the bracket.
function matrices(pieces, bars, taken, strokes) {
  const found = [], ink = (p) => (p.glyphs ?? []).filter((g) => g.c.trim());
  // A tall bracket: a "(" glyph, or one set in pieces (⎛ ⎜ ⎝, or the Symbol
  // fonts' corporate codes U+F8EB–F8ED) stacked at one x from a top piece to
  // a bottom one. marks: its glyphs; holders: the pieces holding them.
  const kinds = { "(": ["⎛\uf8eb", "⎜\uf8ec", "⎝\uf8ed"], ")": ["⎞\uf8f6", "⎟\uf8f7", "⎠\uf8f8"],
    "[": ["⎡\uf8ee", "⎢\uf8ef", "⎣\uf8f0"], "]": ["⎤\uf8f9", "⎥\uf8fa", "⎦\uf8fb"] };
  const brackets = (c) => {
    const glyphs = pieces.flatMap((p) => p.latex ? [] : ink(p).map((g) => ({ g, p })));
    // (A square bracket of a line's height is a mark's or an interval's.)
    const found = glyphs.filter(({ g }) => g.c === c && (/[()]/.test(c) || g.bbox[3] - g.bbox[1] >= 1.7 * g.size)).map(({ g, p }) => ({ ...g, marks: [g], holders: [p] }));
    const [tops, extenders, bottoms] = kinds[c], columns = [];
    for (const part of glyphs.filter(({ g }) => (tops + extenders + bottoms).includes(g.c)).sort((a, b) => a.g.origin[1] - b.g.origin[1])) {
      const column = columns.find((list) => Math.abs(list[0].g.bbox[0] - part.g.bbox[0]) < 0.3 * part.g.size &&
        part.g.origin[1] - list.at(-1).g.origin[1] < 1.2 * part.g.size);
      if (column) column.push(part);
      else columns.push([part]);
    }
    for (const list of columns) {
      if (!tops.includes(list[0].g.c) || !bottoms.includes(list.at(-1).g.c)) continue;
      const bbox = union(list.map(({ g }) => g.bbox));
      found.push({ ...list[0].g, c, origin: [bbox[0], (bbox[1] + bbox[3]) / 2], bbox, marks: list.map(({ g }) => g), holders: [...new Set(list.map(({ p }) => p))] });
    }
    return found;
  };
  // After each grid the brackets are found again: a line may hold the
  // closing bracket of one matrix and the opening one of the next (")(").
  for (let again = true; again; ) {
  again = false;
  for (const open of [...brackets("("), ...brackets("[")]) {
    if (!open.holders.every((p) => pieces.includes(p))) continue;
    const em = open.size, y = open.origin[1];
    // (A bracket scaled to its grid may be over twice the size of its one
    // digit: (1 0) in 24 pt brackets, 0.25 em wide.)
    const square = open.c === "[", close = brackets(square ? "]" : ")").filter((g) => Math.abs(g.origin[1] - y) < 0.15 * em && g.bbox[0] > open.bbox[2] + 0.15 * em)
      .sort((a, b) => a.bbox[0] - b.bbox[0])[0];
    if (!close || !close.holders.every((p) => pieces.includes(p))) continue;
    const left = open.bbox[2], right = close.bbox[0], holders = new Set([...open.holders, ...close.holders]);
    const marked = new Set([...open.marks, ...close.marks]);
    const inside = (box) => box[0] >= left - 0.1 * em && box[2] <= right + 0.1 * em;
    // (A piece's ink: a space after an entry may reach past the bracket.)
    const candidates = pieces.filter((p) => !p.latex && p.glyphs && !holders.has(p) && ink(p).length && inside(union(ink(p).map((g) => g.bbox))) &&
      Math.abs(p.base.origin[1] - y) <= 8 * em);
    if (candidates.length < 2) continue;
    // The entries' size, not the bracket's (a formula editor scales it).
    // (Nor that of digits over and under a bar beside larger entries: ½√2.)
    const parted = candidates.filter((p) => !bars.some(({ box }) => p.box[0] >= box[0] - 0.1 * em && p.box[2] <= box[2] + 0.1 * em && Math.abs(p.base.origin[1] - box[1]) < 0.95 * p.base.size));
    const sizes = (parted.length ? parted : candidates).map((p) => p.base.size).sort((a, b) => a - b), size = sizes[Math.floor(sizes.length / 2)];
    // Fraction entries first: parts sit within their own size of the bar.
    const fractions = bars.filter((rule) => !taken.has(rule) && inside(rule.box) && Math.abs(rule.box[1] - y) <= 8 * em).flatMap((rule) => {
      const parts = candidates.filter((p) => Math.abs(p.base.origin[1] - rule.box[1]) < 0.95 * p.base.size);
      const term = fraction(rule, parts, { ...open, origin: [rule.box[0], rule.box[1] + 0.3 * size], size, bbox: rule.box });
      return term ? [term] : [];
    });
    const inFraction = new Set(fractions.flatMap((f) => f.members));
    const loose = candidates.filter((p) => !inFraction.has(p));
    const full = [...loose.filter((p) => p.base.size >= 0.85 * size), ...fractions].sort((a, b) => a.base.origin[1] - b.base.origin[1]);
    let clusters = [];
    for (const p of full) {
      const last = clusters.at(-1);
      if (last && p.base.origin[1] - last.y < 0.4 * size) last.items.push(p);
      else clusters.push({ y: p.base.origin[1], items: [p] });
    }
    // (One row of entries set apart is a row vector: C = (1  2).)
    const single = clusters.length === 1 && Math.abs(clusters[0].y - y) < 0.15 * size;
    if (!single) clusters = pitched(clusters, open.bbox, size);
    if (clusters.length < 2 && !single) continue;
    // The run of rows at one pitch nearest the bracket glyph.
    let at = clusters.reduce((best, c, i) => Math.abs(c.y - y) < Math.abs(clusters[best].y - y) ? i : best, 0), lo = at, hi = at;
    while (lo > 0 && clusters[lo].y - clusters[lo - 1].y <= 1.9 * size) lo--;
    while (hi + 1 < clusters.length && clusters[hi + 1].y - clusters[hi].y <= 1.9 * size) hi++;
    const rows = clusters.slice(lo, hi + 1), shed = new Set();
    if (rows.length < 2 && !single) continue;
    // Rows stand a line apart: a base and its script inside brackets (the
    // −e and −xₙ of cos⁻¹(−e^{−xₙ}), 0.45 em apart) are one row's.
    const tallest = Math.max(...rows.flatMap((r) => r.items.map((p) => p.base.size)));
    if (rows.some((r, i) => i && r.y - rows[i - 1].y < 0.8 * tallest)) continue;
    const top = rows[0].y, bottom = rows.at(-1).y;
    if (open.bbox[3] < top - 1.3 * size || open.bbox[1] > bottom + 0.6 * size) continue;
    // A bracket set on a row of the grid stands at its middle (an editor
    // centres it); one on the first row of two is a bracket of that row, as
    // in a fraction's numerator ln(3x² + 16) over x + 2.
    const level = rows.findIndex((r) => Math.abs(r.y - y) < 0.15 * size);
    if (level >= 0 && (rows.length % 2 === 0 || level !== (rows.length - 1) / 2)) continue;
    // A smaller piece is the script of an entry of the nearest row beside it.
    const smalls = loose.filter((p) => p.base.size < 0.85 * size && p.base.origin[1] > top - 0.9 * size && p.base.origin[1] < bottom + 0.9 * size);
    let scripted = true;
    for (const p of smalls) {
      const row = rows.filter((r) => Math.abs(p.base.origin[1] - r.y) >= 0.12 * size && Math.abs(p.base.origin[1] - r.y) <= 0.9 * size &&
        r.items.some((q) => !q.latex && p.box[0] - q.box[2] < 0.3 * size && q.box[0] - p.box[2] < 0.3 * size))
        .sort((a, b) => Math.abs(p.base.origin[1] - a.y) - Math.abs(p.base.origin[1] - b.y))[0];
      if (row) row.items.push(p);
      else scripted = false;
    }
    if (!scripted) continue;
    // (A script in the line of the next row's entry, the ₁ of z₁ read with
    // the 0 under it, is that of the entry it is set against.)
    for (const [i, row] of rows.entries()) {
      const above = rows[i - 1];
      for (const p of above ? [...row.items] : []) {
        const lifted = p.latex || !p.glyphs ? [] : ink(p).filter((g) => g.size < 0.85 * size && row.y - g.origin[1] > 0.6 * size && g.origin[1] - above.y >= 0.12 * size && g.origin[1] - above.y <= 0.6 * size &&
          above.items.some((q) => !q.latex && ink(q).some((h) => h.size >= 0.85 * size && g.bbox[0] - h.bbox[2] > -0.15 * size && g.bbox[0] - h.bbox[2] < 0.25 * size)));
        if (!lifted.length || lifted.length === ink(p).length) continue;
        row.items.splice(row.items.indexOf(p), 1, glyphPiece(p.ids[0], p.glyphs.filter((g) => !lifted.includes(g)), p.base));
        above.items.push(glyphPiece(p.ids[0], lifted, p.base));
        shed.add(p);
      }
    }
    // A bar between the rows that no entry took is a fraction's: ( dy/dx ),
    // tan⁻¹(2a/(1 + a²)), a numerator ln(3x² + 16) over x + 2.
    const entryRules = new Set(fractions.map((f) => f.rule.seqno));
    if (strokes.some(({ seqno, box }) => !entryRules.has(seqno) && box[0] < right && box[2] > left && box[1] > top - size && box[3] < bottom)) continue;
    // Nothing else between the brackets over the grid (a sentence crossing
    // it), except a line that runs in across a bracket on a row's baseline:
    // its glyphs inside are that row's (the "−" of −1 in the line "B = −").
    const glyphsOf = (list) => list.flatMap((m) => [...(m.glyphs ?? []), ...(m.members ?? []).flatMap((n) => n.glyphs ?? [])]);
    const entered = new Set([...marked, ...glyphsOf(rows.flatMap((r) => r.items))]), strays = new Map();
    let intruded = false;
    // (Ink set in a bracket's own line inside the grid, the 2 of "(2" with
    // its "a" a line of its own, is its row's too.)
    const held = new Set();
    for (const p of holders) {
      const list = ink(p).filter((g) => !marked.has(g) && centre(g.bbox)[0] > left && centre(g.bbox)[0] < right);
      if (!list.length) continue;
      const row = rows.find((r) => list.every((g) => Math.abs(g.origin[1] - r.y) < 0.15 * size));
      if (!row) { intruded = true; break; }
      row.items.push(glyphPiece(p.ids[0], list, p.base));
      for (const g of list) held.add(g);
    }
    for (const p of pieces) {
      if (p.latex || holders.has(p)) continue;
      const list = ink(p).filter((g) => !entered.has(g) && centre(g.bbox)[0] > left && centre(g.bbox)[0] < right &&
        g.origin[1] > top - 0.9 * size && g.origin[1] < bottom + 0.4 * size);
      if (!list.length) continue;
      const row = rows.find((r) => list.every((g) => Math.abs(g.origin[1] - r.y) < 0.15 * size));
      if (!row || list.length === ink(p).length) intruded = true;
      else strays.set(p, { row, list });
    }
    if (intruded) continue;
    const runIn = new Map([...strays].map(([p, { row, list }]) => {
      const part = glyphPiece(p.ids[0], list, p.base);
      row.items.push(part);
      const rest = [[]];
      for (const g of p.glyphs) {
        if (list.includes(g)) rest.push([]);
        else rest.at(-1).push(g);
      }
      return [p, rest.filter((l) => l.some((h) => h.c.trim())).map((l) => glyphPiece(p.ids[0], l, p.base))];
    }));
    const members = rows.flatMap((r) => r.items), entryBox = boxOf(members);
    if (entryBox[0] - left > 1.5 * size || right - entryBox[2] > 1.5 * size) continue;
    const own = new Set([...marked, ...glyphsOf(members)]);
    // Cells: a row's ink (glyphs, fraction entries) closer than half an em,
    // so one line may hold several ("k k"); columns by overlap.
    const grid = rows.map((r) => {
      const cells = [];
      for (const part of cellParts(r.items)) {
        const cell = cells.at(-1);
        if (cell && part.box[0] - cell.box[2] < 0.5 * size) { cell.parts.push(part); cell.box = union([cell.box, part.box]); }
        else cells.push({ parts: [part], box: part.box });
      }
      return cells;
    });
    const columns = [];
    for (const cell of grid.flat().sort((a, b) => a.box[0] - b.box[0])) {
      const column = columns.find((c) => cell.box[0] < c[1] && cell.box[2] > c[0]);
      if (column) [column[0], column[1]] = [Math.min(column[0], cell.box[0]), Math.max(column[1], cell.box[2])];
      else columns.push([cell.box[0], cell.box[2]]);
    }
    for (let merged = true; merged; ) {
      merged = false;
      columns.sort((a, b) => a[0] - b[0]);
      for (let i = 1; i < columns.length; i++)
        if (columns[i][0] < columns[i - 1][1]) { columns[i - 1][1] = Math.max(columns[i - 1][1], columns[i][1]); columns.splice(i, 1); merged = true; break; }
    }
    const table = grid.map((cells) => columns.map((c) => cells.filter((cell) => cell.box[0] < c[1] && cell.box[2] > c[0])));
    if (table.some((cells) => cells.some((list) => list.length > 1))) continue;
    const read = table.map((cells) => cells.map(([cell]) => cell ? readCell(cell.parts, size) : { text: "", latex: "" }));
    if (read.some((cells) => cells.some((v) => !v))) continue;
    if (single && (columns.length < 2 || !read[0].every((v) => /^[−–-]?(?:\d+(?:\.\d+)?|[a-z])$/.test(v.text.replace(/\s/g, ""))) ||
        columns.some((c, i) => i && c[0] - columns[i - 1][1] < 0.6 * size))) continue;
    // The row it is set in: a full-size glyph beside a bracket on the grid's middle.
    const middle = (top + bottom) / 2, beside = pieces.flatMap((p) => p.latex ? [] : ink(p).map((g) => ({ g, p })))
      .filter(({ g }) => !own.has(g) && g.size >= 0.85 * size && Math.abs(g.origin[1] - middle) < 0.35 * size &&
        ((g.bbox[2] <= open.bbox[0] + 0.3 * size && open.bbox[0] - g.bbox[2] < 2 * size) ||
         (g.bbox[0] >= close.bbox[2] - 0.3 * size && g.bbox[0] - close.bbox[2] < 2 * size)))
      .sort((a, b) => Math.abs(a.g.origin[1] - middle) - Math.abs(b.g.origin[1] - middle))[0];
    const base = beside ? { ...beside.p.base, origin: [open.bbox[0], beside.g.origin[1]], size: beside.g.size, bbox: open.bbox }
      : { ...open, origin: [open.bbox[0], middle], size, bbox: open.bbox };
    // Split the bracket glyphs out of their lines' other ink.
    const side = (g) => open.marks.includes(g) ? 1 : close.marks.includes(g) ? 2 : held.has(g) ? 3 : 0;
    const sides = [...holders].flatMap((p) => splitMarks(p, side)).filter((p) => !p.glyphs.some((g) => held.has(g)));
    const marks = sides.filter((p) => p.glyphs.some((g) => marked.has(g)));
    const all = [...marks, ...members, ...members.flatMap((m) => m.members ?? [])];
    const replaced = new Set([...holders, ...members, ...members.flatMap((m) => m.members ?? []), ...runIn.keys(), ...shed]);
    pieces.splice(0, pieces.length, ...pieces.filter((p) => !replaced.has(p)), ...sides.filter((p) => !marks.includes(p)), ...[...runIn.values()].flat());
    pieces.sort(byX);
    for (const f of fractions) taken.add(f.rule);
    found.push({
      ids: [...new Set(idsOf(all))], members: all, box: union([open.bbox, close.bbox, entryBox]), base, matrix: true,
      text: open.c + read.map((cells) => cells.map((v) => v.text).join(" ")).join("; ") + close.c,
      latex: (square ? "\\begin{bmatrix}" : "\\begin{pmatrix}") + read.map((cells) => cells.map((v) => v.latex).join(" & ")).join(" \\\\ ") + (square ? "\\end{bmatrix}" : "\\end{pmatrix}"),
    });
    again = true;
    break;
  }
  }
  return found;
}

// A set of vectors: "{" and "}" set in pieces (⎧ ⎨ ⎩, ⎫ ⎬ ⎭) at one height
// around matrices already read, on one baseline, with commas between them and
// nothing else. It takes the place of its matrices among the stacks.
function vectorSets(pieces, stacks) {
  const ink = (p) => p.latex || !p.glyphs ? [] : p.glyphs.filter((g) => g.c.trim());
  const braces = ([tops, bottoms, all]) => {
    const columns = [];
    for (const part of pieces.flatMap((p) => ink(p).length && ink(p).every((g) => all.includes(g.c)) ? ink(p).map((g) => ({ g, p })) : []).sort((a, b) => a.g.origin[1] - b.g.origin[1])) {
      const column = columns.find((c) => Math.abs(c[0].g.bbox[0] - part.g.bbox[0]) < 0.3 * part.g.size && part.g.origin[1] - c.at(-1).g.origin[1] < 1.2 * part.g.size);
      if (column) column.push(part);
      else columns.push([part]);
    }
    return columns.filter((c) => tops.includes(c[0].g.c) && bottoms.includes(c.at(-1).g.c)).map((c) => ({ box: union(c.map(({ g }) => g.bbox)), size: c[0].g.size, holders: [...new Set(c.map(({ p }) => p))] }));
  };
  const closers = braces(["⎫\uf8fc", "⎭\uf8fe", "⎫⎬⎭⎪\uf8f4\uf8fc\uf8fd\uf8fe"]);
  for (const open of braces(["⎧\uf8f1", "⎩\uf8f3", "⎧⎨⎩⎪\uf8f1\uf8f2\uf8f3\uf8f4"])) {
    const close = closers.filter((c) => c.box[0] > open.box[2] && Math.abs(c.box[1] - open.box[1]) < 0.3 * open.size && Math.abs(c.box[3] - open.box[3]) < 0.3 * open.size)
      .sort((a, b) => a.box[0] - b.box[0])[0];
    if (!close) continue;
    const held = (p) => centre(p.box)[0] > open.box[2] && centre(p.box)[0] < close.box[0] && centre(p.box)[1] > open.box[1] && centre(p.box)[1] < close.box[3];
    const list = [...stacks.filter(held), ...pieces.filter((p) => held(p) && !stacks.some((s) => s.members.includes(p)) && ink(p).length)].sort(byX);
    if (!list.length || !list.every((p, i) => i % 2 ? compact(p.text ?? "") === "," : p.matrix) || !(list.length % 2)) continue;
    const { base } = list[0];
    if (list.some((p) => Math.abs(p.base.origin[1] - base.origin[1]) > 0.18 * base.size)) continue;
    const members = [...open.holders, ...close.holders, ...list.flatMap((p) => p.matrix ? [p, ...p.members] : [p])];
    for (const p of list) if (p.matrix) stacks.splice(stacks.indexOf(p), 1);
    stacks.push({ ids: [...new Set(idsOf(members))], members, box: union([open.box, close.box]), base: { ...base, origin: [open.box[0], base.origin[1]] }, matrix: true,
      text: "{" + list.map((p) => compact(p.text) === "," ? ", " : p.text).join("") + "}", latex: "\\left\\{" + list.map((p) => p.latex ?? ",").join("") + "\\right\\}" });
  }
}

// A power that ends in a small fraction (the −x/θ of e^{−x/θ}), found by the
// fraction's bar: a full-size letter, the small signs and figures raised
// after it on the bar's level, and small ink over and under the bar. Null
// when any of it is missing or does not read.
function fractionPower(pieces, rule, em) {
  const [left, y, right] = rule.box;
  if (right - left > 2 * em) return null;
  const ink = pieces.flatMap((p) => p.latex ? [] : (p.glyphs ?? []).filter((g) => g.c.trim()).map((g) => ({ g, p }))), small = ({ g }) => g.size < 0.85 * em;
  const over = ({ g }) => centre(g.bbox)[0] > left - 0.05 * em && centre(g.bbox)[0] < right + 0.05 * em;
  const top = ink.filter((i) => small(i) && over(i) && i.g.origin[1] < y && y - i.g.origin[1] < 0.6 * em),
    bottom = ink.filter((i) => small(i) && over(i) && i.g.origin[1] > y && i.g.origin[1] - y < 0.9 * em);
  if (!top.length || !bottom.length) return null;
  const lead = [];
  for (let edge = left; ; edge = lead[0].g.bbox[0]) {
    const next = ink.find((i) => small(i) && !lead.includes(i) && !over(i) && Math.abs(i.g.origin[1] - y - 0.25 * em) < 0.25 * em &&
      edge - i.g.bbox[2] > -0.1 * em && edge - i.g.bbox[2] < 0.3 * em);
    if (!next) break;
    lead.unshift(next);
  }
  const edge = lead[0]?.g.bbox[0] ?? left;
  const host = ink.find((i) => i.g.size >= 0.85 * em && /^[\p{L}\d]$/u.test(i.g.c) && i.g.origin[1] - y > 0.3 * em && i.g.origin[1] - y < 1.2 * em &&
    edge - i.g.bbox[2] > -0.1 * em && edge - i.g.bbox[2] < 0.3 * em);
  if (!host) return null;
  const part = (list) => {
    const glyphs = list.map(({ g }) => g).sort((a, b) => a.bbox[0] - b.bbox[0]);
    return glyphs.length ? expression(glyphs, { ...list[0].p.base, ...glyphs[0] }) : { text: "", latex: "" };
  };
  const [sign, upper, lower] = [lead, top, bottom].map(part), base = { ...host.p.base, origin: host.g.origin, size: host.g.size, bbox: host.g.bbox };
  const power = host.g.c === "e" && !isItalic(host.g) ? { text: "e", latex: "\\mathrm{e}" } : expression([host.g], base);
  if (!sign || !upper || !lower || !power) return null;
  return { used: new Set([host, ...lead, ...top, ...bottom].map(({ g }) => g)), base, rule,
    text: power.text + "^(" + sign.text + upper.text + "/" + lower.text + ")", latex: power.latex + "^{" + sign.latex + "\\frac{" + upper.latex + "}{" + lower.latex + "}}" };
}

// A function defined by cases: a tall "{" (one glyph, or pieces ⎧ ⎨ ⎩
// stacked at one x) after a relation ("f(x) ="), with no "}" closing it, and
// two or more rows to its right, each an expression and, after a wide gap,
// its condition, the conditions aligned (left or right). Rows go by baseline (a fraction's
// by its bar); a condition's words are text ("otherwise."). The cases stand
// on the relation's baseline. bars: fraction rules (drawn rules and
// one-pixel image masks); taken: rules already read.
function cases(pieces, bars, taken, thin = bars) {
  const found = [], ink = (p) => (p.glyphs ?? []).filter((g) => g.c.trim());
  const braces = () => {
    const glyphs = pieces.flatMap((p) => p.latex ? [] : ink(p).map((g) => ({ g, p })));
    const list = glyphs.filter(({ g }) => g.c === "{").map(({ g, p }) => ({ ...g, marks: [g], holders: [p] })), columns = [];
    for (const part of glyphs.filter(({ g }) => "⎧⎨⎩⎪\uf8f1\uf8f2\uf8f3\uf8f4".includes(g.c)).sort((a, b) => a.g.origin[1] - b.g.origin[1])) {
      const column = columns.find((c) => Math.abs(c[0].g.bbox[0] - part.g.bbox[0]) < 0.3 * part.g.size && part.g.origin[1] - c.at(-1).g.origin[1] < 1.2 * part.g.size);
      if (column) column.push(part);
      else columns.push([part]);
    }
    for (const c of columns) {
      if (!"⎧\uf8f1".includes(c[0].g.c) || !"⎩\uf8f3".includes(c.at(-1).g.c)) continue;
      const bbox = union(c.map(({ g }) => g.bbox));
      list.push({ ...c[0].g, c: "{", origin: [bbox[0], (bbox[1] + bbox[3]) / 2], bbox, marks: c.map(({ g }) => g), holders: [...new Set(c.map(({ p }) => p))] });
    }
    return list;
  };
  for (let again = true; again; ) {
  again = false;
  for (const brace of braces()) {
    if (!brace.holders.every((p) => pieces.includes(p))) continue;
    // The relation it is set after, on whose baseline the cases stand.
    // (It may be set in the brace's own line: "= {".)
    const marked = new Set(brace.marks), local = pieces.flatMap((p) => brace.holders.includes(p) ? splitMarks(p, (g) => marked.has(g) ? 1 : 0) : [p]);
    // (Of two on the page, the one level with the brace: a second "f(x) ="
    // set at the same x further up is another function's.)
    const off = (p) => Math.max(0, brace.bbox[1] - p.base.origin[1], p.base.origin[1] - brace.bbox[3]) > p.base.size ? 1 : 0;
    const host = local.filter((p) => !p.latex && p.glyphs && !p.glyphs.some((g) => marked.has(g)) && /[=⩽⩾≤≥<>≠≈≡]\s*$/.test(p.text) &&
      brace.bbox[0] - p.box[2] > -0.2 * p.base.size && brace.bbox[0] - p.box[2] < 1.5 * p.base.size)
      .sort((a, b) => off(a) - off(b) || b.box[2] - a.box[2])[0];
    if (!host) continue;
    const em = host.base.size, y = host.base.origin[1], left = brace.bbox[2] - 0.2 * em;
    if (pieces.some((p) => !p.latex && ink(p).some((g) => g.c === "}" && g.bbox[0] > left && Math.abs(g.origin[1] - brace.origin[1]) < 0.3 * em))) continue;
    // The brace's own line may hold an entry (the numerator 3 beside "{").
    const near = (p) => p.box[0] >= left && Math.abs(p.base.origin[1] - y) <= 3.5 * em;
    // (A full stop alone on the relation's baseline, right of all else, ends the sentence.)
    const reach = local.filter((p) => !p.latex && p.glyphs && near(p) && ink(p).length), end = reach.reduce((a, b) => (a && inked(a)[0] > inked(b)[0] ? a : b), null);
    const stop = end && /^\s*\.\s*$/.test(end.text) && Math.abs(end.base.origin[1] - y) < 0.1 * em ? end : null;
    let candidates = local.filter((p) => !p.latex && p.glyphs && p !== stop && !p.glyphs.some((g) => marked.has(g)) && near(p));
    // A line may run from a fraction's part into the entry beside it (the
    // 16 of 3/16 and the (4 − x) after it): it is split at the bar.
    // Fractions are read from the top row down, and a part one fraction
    // took is not offered to the next (the 16 of 1/16 is within reach of
    // the bar of 1/(k√x) on the row below).
    const straddled = new Set(), used = new Set(), powers = [];
    for (const rule of thin.filter((rule) => !taken.has(rule.seqno) && rule.box[0] >= left && Math.abs(rule.box[1] - y) <= 3.5 * em)) {
      const power = fractionPower(candidates, rule, em);
      if (!power) continue;
      const own = [];
      candidates = candidates.flatMap((p) => {
        if (!p.glyphs?.some((g) => power.used.has(g))) return [p];
        straddled.add(p);
        return splitMarks(p, (g) => power.used.has(g) ? 1 : 0).filter((q) => !q.glyphs.some((g) => power.used.has(g)) || !own.push(q));
      });
      powers.push({ ...power, ids: [...new Set(idsOf(own))], members: own, box: boxOf(own) });
    }
    const fractions = bars.filter((rule) => !taken.has(rule.seqno) && !powers.some((p) => p.rule.seqno === rule.seqno) && rule.box[0] >= left && Math.abs(rule.box[1] - y) <= 3.5 * em)
      .sort((a, b) => a.box[1] - b.box[1]).flatMap((rule) => {
      const base = { ...host.base, origin: [rule.box[0], rule.box[1] + 0.3 * em], size: em, bbox: rule.box };
      // (A small numerator may stand 0.1 em over its bar: the 3 of 3/4000.)
      const free = candidates.filter((p) => !used.has(p)), parts = straddling(free, rule, base), term = fraction(rule, parts, base, 0.1);
      if (!term) return [];
      for (const p of free.filter((p) => !parts.includes(p))) straddled.add(p);
      candidates = [...candidates.filter((p) => used.has(p)), ...parts];
      for (const m of term.members) used.add(m);
      return [term];
    });
    fractions.push(...powers);
    const inFraction = new Set(fractions.flatMap((f) => f.members));
    const loose = candidates.filter((p) => !inFraction.has(p));
    const full = [...loose.filter((p) => p.base.size >= 0.85 * em), ...fractions].sort((a, b) => a.base.origin[1] - b.base.origin[1]);
    let clusters = [];
    for (const p of full) {
      const last = clusters.at(-1);
      if (last && p.base.origin[1] - last.y < 0.4 * em) last.items.push(p);
      else clusters.push({ y: p.base.origin[1], items: [p] });
    }
    // (A row with a line of text left of the brace is the next sentence's,
    // not a case: an extension font's brace has no box to tell by.)
    clusters = clusters.filter((c) => !local.some((p) => p !== host && !p.latex && p.glyphs && p.box[0] < brace.bbox[0] - em && p.base.size >= 0.85 * em &&
      Math.abs(p.base.origin[1] - c.y) < 0.3 * em && p.box[2] - p.box[0] > 3 * em &&
      // (What the relation itself is set after, "Let F(x)" before "=", is its line.)
      !(Math.abs(p.base.origin[1] - y) < 0.1 * em && Math.abs(gap(p, host)) < em)));
    clusters = pitched(clusters, brace.bbox, em);
    if (clusters.length < 2) continue;
    // The run of rows at one pitch about the relation's baseline.
    let at = clusters.reduce((best, c, i) => Math.abs(c.y - y) < Math.abs(clusters[best].y - y) ? i : best, 0), lo = at, hi = at;
    // (Rows of fractions inside a brace's own height stand further apart.)
    const apart = (a, b) => b.y - a.y <= (a.y > brace.bbox[1] && b.y < brace.bbox[3] ? 3 : 2.4) * em;
    while (lo > 0 && apart(clusters[lo - 1], clusters[lo])) lo--;
    while (hi + 1 < clusters.length && apart(clusters[hi], clusters[hi + 1])) hi++;
    const rows = clusters.slice(lo, hi + 1);
    if (rows.length < 2) continue;
    const top = rows[0].y, bottom = rows.at(-1).y, middle = (top + bottom) / 2;
    if (middle < y - 1.2 * em || middle > y + 1 * em || brace.bbox[3] < top - 1.5 * em || brace.bbox[1] > bottom + 0.6 * em) continue;
    // Smaller pieces are scripts of an entry on the nearest row.
    let scripted = true;
    for (const p of loose.filter((p) => p.base.size < 0.85 * em && p.base.origin[1] > top - 0.9 * em && p.base.origin[1] < bottom + 0.9 * em)) {
      const row = rows.filter((r) => Math.abs(p.base.origin[1] - r.y) >= 0.12 * em && Math.abs(p.base.origin[1] - r.y) <= 0.9 * em &&
        r.items.some((q) => !q.latex && p.box[0] - q.box[2] < 0.3 * em && q.box[0] - p.box[2] < 0.3 * em))
        .sort((a, b) => Math.abs(p.base.origin[1] - a.y) - Math.abs(p.base.origin[1] - b.y))[0];
      if (row) row.items.push(p);
      else scripted = false;
    }
    if (!scripted) continue;
    // Each row: its expression, a gap of 1.5 em or more, its condition; what
    // follows a second such gap (a mark) is not the row's.
    const split = rows.map((r) => {
      // (The marks printed at the end of the last row, "[3]", are no part of it.)
      const items = r.items.filter((p) => p.latex || !/^\[\d+\]$/.test((p.text ?? "").trim())).sort(byX), cuts = [];
      for (let i = 1; i < items.length; i++) if (items[i].box[0] - boxOf(items.slice(0, i))[2] >= 1.5 * em) cuts.push(i);
      return cuts.length ? { expr: items.slice(0, cuts[0]), cond: items.slice(cuts[0], cuts[1] ?? items.length), rest: items.slice(cuts[1] ?? items.length) } : null;
    });
    // A long expression may end under 1.5 em from its condition (3/16 (2 −
    // √x), then 0 ⩽ x < 1): its condition starts where the other rows'
    // conditions do, flush left, after a gap of 0.6 em or more.
    // Conditions set close after each row's comma, all flush left ("0,  x < 0"
    // over "tan x,  0 ⩽ x ⩽ π/4"), start where the row goes on past its comma.
    if (!split.some(Boolean)) {
      const close = rows.map((r) => {
        const items = [...r.items].sort(byX), i = items.findIndex((p) => !p.latex && /,\s*$/.test(p.text ?? ""));
        return i >= 0 && i + 1 < items.length && items[i + 1].box[0] - inked(items[i])[2] >= 0.4 * em ? { expr: items.slice(0, i + 1), cond: items.slice(i + 1), rest: [] } : null;
      });
      const starts = close.map((r) => r?.cond[0].box[0] ?? NaN);
      if (Math.max(...starts) - Math.min(...starts) <= 0.3 * em) split.splice(0, split.length, ...close);
    }
    const edges = split.flatMap((r) => r && !r.rest.length ? [r.cond[0].box[0]] : []);
    if (edges.length && Math.max(...edges) - Math.min(...edges) <= 0.15 * em)
      for (const [k, r] of split.entries()) {
        if (r) continue;
        const items = rows[k].items, i = items.findIndex((p, j) => j && Math.abs(p.box[0] - edges[0]) <= 0.15 * em && p.box[0] - boxOf(items.slice(0, j))[2] >= 0.6 * em);
        if (i > 0) split[k] = { expr: items.slice(0, i), cond: items.slice(i), rest: [] };
      }
    if (split.some((r) => !r || r.rest.length)) continue;
    // Conditions are set flush left or flush right.
    const flush = (edge) => Math.max(...edge) - Math.min(...edge) <= 1 * em;
    if (!flush(split.map((r) => r.cond[0].box[0])) && !flush(split.map((r) => boxOf(r.cond)[2]))) continue;
    const members = split.flatMap((r) => [...r.expr, ...r.cond]), box = boxOf(members);
    // Nothing else beside the rows (a sentence crossing them).
    const own = new Set([...marked, ...members.flatMap((m) => [...(m.glyphs ?? []), ...(m.members ?? []).flatMap((n) => n.glyphs ?? [])])]);
    if (local.some((p) => !p.latex && ink(p).some((g) => !own.has(g) && centre(g.bbox)[0] > left && centre(g.bbox)[0] < box[2] &&
        g.origin[1] > top - 0.9 * em && g.origin[1] < bottom + 0.4 * em))) continue;
    // A condition's prose words are text; the rest reads as maths.
    const condition = (items) => {
      const out = [];
      for (const p of items) {
        const list = p.latex ? null : words(p);
        if (!list) { out.push({ parts: cellParts([p]) }); continue; }
        for (const w of list) {
          const prose = proseWord(w);
          if (/^[,.;]$/.test(w.text)) out.push({ mark: w.text });
          else if (prose && out.at(-1)?.words) out.at(-1).words.push(w);
          else if (prose) out.push({ words: [w] });
          else if (out.at(-1)?.parts) out.at(-1).parts.push(...w.glyphs.map((g) => ({ g, box: g.bbox })));
          else out.push({ parts: w.glyphs.map((g) => ({ g, box: g.bbox })) });
        }
      }
      // Text before maths keeps its space inside: \text{for }-1 \le x.
      const values = out.map((run, i) => run.mark ? { text: run.mark, latex: run.mark, mark: true } : run.words
        ? { text: wordText(run.words), latex: "\\text{" + wordText(run.words) + (out[i + 1]?.parts ? " " : "") + "}" }
        : readCell(run.parts, em));
      if (!values.some((v) => !v?.mark) || !values.every(Boolean)) return null;
      const join = (key) => values.reduce((a, v) => a + (a && !v.mark ? " " : "") + v[key], "");
      return { text: join("text"), latex: join("latex") };
    };
    // (A comma printed after the expression is kept after it.)
    const expression = (items) => {
      const parts = cellParts(items), comma = parts.at(-1)?.g?.c === ",", value = readCell(comma ? parts.slice(0, -1) : parts, em);
      return value && comma ? { ...value, text: value.text + ",", latex: value.latex + "," } : value;
    };
    const read = split.map((r) => [expression(r.expr), condition(r.cond)]);
    if (read.some((cells) => cells.some((v) => !v))) continue;
    const marks = local.filter((p) => p.glyphs?.some((g) => marked.has(g)));
    const all = [...marks, ...members, ...members.flatMap((m) => m.members ?? [])];
    const rest = [...new Set([...local, ...candidates])].filter((p) => !pieces.includes(p) && !marks.includes(p));
    const replaced = new Set([...brace.holders, ...straddled, ...members, ...members.flatMap((m) => m.members ?? [])]);
    pieces.splice(0, pieces.length, ...pieces.filter((p) => !replaced.has(p)), ...rest.filter((p) => !replaced.has(p)));
    pieces.sort(byX);
    for (const f of fractions) taken.add(f.rule.seqno);
    found.push({
      ids: [...new Set(idsOf(all))], members: all, box: union([brace.bbox, box]), cases: true,
      base: { ...host.base, origin: [brace.bbox[0], y], size: em, bbox: brace.bbox },
      text: "{" + read.map(([e, c]) => e.text.replace(/,$/, "") + ", " + c.text).join("; ") + "}",
      latex: "\\begin{cases}" + read.map(([e, c]) => e.latex + " & " + c.latex).join(" \\\\ ") + "\\end{cases}",
    });
    again = true;
    break;
  }
  }
  return found;
}

// labelOf(line): how many leading characters of a line are its question
// number or part label ("1 (a) "). They stay out of the row's pieces and go
// back in front of the display's text, where the layout reads them.
// A span's origin is its first glyph's, which may be a space set on another
// baseline (the " π" of ¼π after its raised 1): the span stands where its
// ink does.
const inkBase = (span, glyphs) => {
  const ink = glyphs.filter((g) => g.c.trim() && Math.abs(g.size - span.size) < 0.01 && g.font === span.font &&
    g.origin[0] >= span.bbox[0] - 0.1 && g.origin[0] < span.bbox[2]);
  return ink.length && !ink.some((g) => Math.abs(g.origin[1] - ink[0].origin[1]) > 0.01) && Math.abs(ink[0].origin[1] - span.origin[1]) > 0.1 * span.size
    ? { ...span, origin: [span.origin[0], ink[0].origin[1]] } : span;
};
// A table cell holding one built fraction and nothing else (the heading
// (stem² − units²)/(stem − units)): its lines over and under a bar in the
// cell, every glyph in one part or the other. Null otherwise.
export function cellFraction(entries, raw, paths) {
  const pieces = entries.flatMap(([id, line]) => {
    if (!raw[id]?.length) return [];
    const base = line.spans.reduce((a, b) => a.size >= b.size ? a : b);
    return runs(id, line, raw[id], base) ?? [{ ids: [id], base, box: line.bbox, text: scriptText(line), glyphs: raw[id] }];
  }).sort(byX);
  if (pieces.length < 2) return null;
  const main = pieces.reduce((a, b) => a.base.size >= b.base.size ? a : b).base;
  for (const rule of rules(paths).filter(({ box }) => box[3] - box[1] < 1 && box[2] - box[0] >= 4)) {
    const term = fraction(rule, pieces, { ...main, origin: [rule.box[0], rule.box[1] + 0.3 * main.size] });
    if (term && pieces.every((p) => term.members.includes(p))) return term;
  }
  return null;
}
export function displayRows(entries, raw = {}, paths = [], tables = [], labelOf = () => 0, images = []) {
  const pieces = [], displays = [], used = new Set(), labels = new Map();
  // A reaction arrow may be drawn (see below), not printed.
  const shapes = paths.filter((path) => path.paint === "fill" && path.bbox && (path.segments?.length ?? 0) >= 7 &&
    path.bbox[3] - path.bbox[1] < 8 && path.bbox[2] - path.bbox[0] >= 4 && path.bbox[2] - path.bbox[0] <= 40);
  // Nothing to read without a relation, a sum or an integral, a drawn arrow,
  // a line holding only a tall bracket (a vector in a sentence), or a level
  // rule, drawn or an image bar, the width of a fraction bar.
  const bracketLine = (line) => /^[()\u239b-\u23a6\uf8eb-\uf8fb]+[.,;]?$/u.test(line.spans.map((s) => s.decoded_text ?? s.text).join("").replace(/\s+/g, ""));
  if (!shapes.length && !entries.some(([, line]) => bracketLine(line) || line.spans.some((s) => /[=→⇌∑∫⩽⩾≤≥<>≠≈≡]/.test(s.decoded_text ?? s.text))) &&
    ![...rules(paths), ...imageRules(images)].some(({ box }) => box[3] - box[1] < 1 && box[2] - box[0] >= 4 && box[2] - box[0] <= 80)) return [];
  // A line whose stop is drawn before the letter it follows ("d .x" of dx.)
  // is read in the order it is printed. (A line of words is left as it is:
  // later rules find its symbols by the order of its glyphs.)
  const printed = (list) => {
    const ink = list.filter((g) => g.c.trim()), back = (g, i) => i && /^[.,;:]$/.test(ink[i - 1].c) && g.size === ink[i - 1].size &&
      Math.abs(g.origin[1] - ink[i - 1].origin[1]) < 0.01 && ink[i - 1].origin[0] - g.origin[0] > 0.1 * g.size && ink[i - 1].bbox[0] >= g.bbox[2] - 0.1 * g.size;
    return ink.some(back) && ink.every((g) => /^[A-Za-z0-9.,;:()+−–=-]$/.test(g.c)) && !/[A-Za-z]{3}/.test(ink.map((g) => g.c).join("")) ? list.filter((g) => g.c.trim() || !ink.some((h) => h.bbox[0] < centre(g.bbox)[0] && h.bbox[2] > centre(g.bbox)[0]))
      .sort((a, b) => a.origin[0] - b.origin[0]) : null;
  };
  for (const [id, line] of entries) {
    // (A frame of one column is no table: a page's background bands, 0606
    // w04 Paper 1, would hide every formula on it.)
    if (!raw[id]?.length || tables.some((t) => within(t.bbox, line.bbox) && (t.rows?.some((row) => row.cells.length > 1) ?? true))) continue;
    // (A span of spaces sets no size for ink as large as it is, a numerator
    // set off its row's baseline; smaller ink beside it is a script of that
    // baseline.)
    // (Nor does a bracket set large in a line of words: "… values of (".)
    const worded = line.spans.filter((span) => !/^\s*[()[\]][\s()[\]]*$/.test(span.decoded_text ?? span.text));
    const widest = (worded.length ? worded : line.spans).reduce((a, b) => a.size >= b.size ? a : b), inked = line.spans.filter((span) => (span.decoded_text ?? span.text).trim());
    const top = inked.length ? inked.reduce((a, b) => a.size >= b.size ? a : b) : widest;
    const base = inkBase((widest.decoded_text ?? widest.text).trim() || top.size < 0.85 * widest.size ? widest : top, raw[id]);
    const label = labelOf(line);
    if (label) {
      const ink = raw[id].filter((g) => g.c.trim()), count = Array.from(compact(label)).length;
      if (ink.length <= count || compact(ink.slice(0, count).map((g) => g.c).join("")) !== compact(label)) continue;
      labels.set(id, { text: label.trim(), glyphs: ink.slice(0, count) });
      const rest = raw[id].slice(raw[id].indexOf(ink[count - 1]) + 1);
      while (!rest[0].c.trim()) rest.shift();
      const split = runs(id, line, rest, base);
      pieces.push(...(split ?? [glyphPiece(id, rest, base)]));
      continue;
    }
    const split = runs(id, line, raw[id], base);
    const ordered = split ? null : printed(raw[id]);
    if (split) pieces.push(...split);
    else if (ordered) pieces.push(glyphPiece(id, ordered, base));
    else pieces.push({ ids: [id], base, box: line.bbox, text: scriptText(line), glyphs: raw[id] });
  }
  pieces.sort(byX);
  // A modulus sign printed tall with its origin above the row (an old
  // extension font's "|", a line of its own, its box reaching down to the
  // row's baseline) stands on the baseline of the piece beside it.
  for (const [i, p] of pieces.entries()) {
    const ink = p.latex || !p.glyphs ? [] : p.glyphs.filter((g) => g.c.trim()), b = ink.length === 1 && ink[0].c === "|" ? ink[0] : null;
    if (!b || b.bbox[3] - b.bbox[1] < 1.3 * b.size) continue;
    const near = (q) => Math.min(Math.abs(gap(p, q)), Math.abs(gap(q, p))) < 0.5 * b.size;
    const beside = pieces.filter((q) => q !== p && !q.latex && q.glyphs && q.base.size >= 0.85 * b.size && near(q) &&
      q.base.origin[1] > (b.bbox[1] + b.bbox[3]) / 2 && q.base.origin[1] < b.bbox[3] + 0.05 * b.size)
      .sort((q, r) => Math.min(Math.abs(gap(p, q)), Math.abs(gap(q, p))) - Math.min(Math.abs(gap(p, r)), Math.abs(gap(r, p))))[0];
    if (!beside || Math.abs(beside.base.origin[1] - b.origin[1]) < 0.1 * b.size) continue;
    const moved = { ...b, origin: [b.origin[0], beside.base.origin[1]] };
    pieces[i] = { ...glyphPiece(p.ids[0], p.glyphs.map((g) => (g === b ? moved : g)), beside.base, moved), shadow: [b] };
  }
  // A root sign of an in-house font, a line of its own with its origin at its
  // top (the √ of −(4√3) + 4i), stands on the baseline of the number after it.
  for (const p of [...pieces]) {
    const ink = p.latex || !p.glyphs ? [] : p.glyphs.filter((g) => g.c.trim()), root = ink.length === 1 && ink[0].c === "√" && ink[0].extent == null ? ink[0] : null;
    const next = root && pieces.find((q) => q !== p && !q.latex && q.glyphs && (() => {
      const first = q.glyphs.find((g) => g.c.trim());
      return first && /^\d$/.test(first.c) && first.size >= 0.85 * root.size && first.bbox[0] - root.bbox[2] > -0.1 * root.size && first.bbox[0] - root.bbox[2] < 0.25 * root.size &&
        first.origin[1] - root.origin[1] > 0.4 * root.size && first.origin[1] - root.origin[1] <= root.size;
    })());
    if (!next) continue;
    const moved = { ...root, origin: [root.origin[0], next.glyphs.find((g) => g.c.trim()).origin[1]] };
    pieces[pieces.indexOf(next)] = { ...glyphPiece(next.ids[0], [moved, ...next.glyphs], next.base), ids: [...p.ids, ...next.ids], shadow: [root] };
    pieces.splice(pieces.indexOf(p), 1);
  }
  // A line that opens with a prime set right after the last letter of the
  // line before it (the ″ of p″(½), in the line of its tall bracket) is
  // that line's.
  for (let i = pieces.length - 1; i >= 0; i--) {
    const p = pieces[i], first = p.latex || !p.glyphs ? null : p.glyphs.find((g) => g.c.trim());
    if (!first || !/^[′″]$/.test(first.c)) continue;
    const before = pieces.find((q) => q !== p && !q.latex && q.glyphs && !q.shadow && (() => {
      const last = q.glyphs.findLast((g) => g.c.trim());
      return last && /^\p{L}$/u.test(last.c) && first.bbox[0] - last.bbox[2] > -0.1 * last.size && first.bbox[0] - last.bbox[2] < 0.25 * last.size &&
        first.bbox[1] < last.origin[1] && first.bbox[3] > last.origin[1] - 1.2 * last.size;
    })());
    if (!before) continue;
    const at = pieces.indexOf(before);
    pieces[at] = { ...before, ids: [...before.ids, ...p.ids], glyphs: [...before.glyphs, ...p.glyphs], text: before.text + p.text, box: union([before.box, p.box]) };
    pieces.splice(i, 1);
  }
  pieces.sort(byX);
  const gridRule = gridRuleTest(paths.filter((path) => path.paint !== "endPath" && path.bbox).map((path) => path.bbox), 1, true);
  const thin = [...rules(paths), ...imageRules(images, 2)].filter(({ box }) => box[3] - box[1] < 1 && box[2] - box[0] >= 2 && !gridRule(box)),
    bars = thin.filter(({ box }) => box[2] - box[0] >= 4);
  // A modulus sign drawn as a thin upright rule (|x| + 1 over |x| − 1) is a
  // "|" glyph of the row whose baseline it crosses, 0.8–1.6 em tall.
  // The signs come in pairs around ink on that baseline, so a table's or a
  // frame's upright rule is not one.
  const drawn = paths.filter((path) => path.paint !== "endPath" && path.bbox);
  // A vector arrow drawn as a path (written-math.js vectorArrows).
  overArrow = vectorArrows(raw, paths);
  overBar = meanBars(raw, paths, images);
  const arrows = new Set(overArrow.values()), ink = Object.values(raw).flat().filter((g) => g.c.trim());
  // A reaction arrow drawn as one filled shape (a head on a shaft), 0.6–3 em
  // long and under 0.6 em tall, on the maths axis between two pieces of one
  // row, is that row's "→" (or "←": the head is the end with the taller ink).
  for (const path of shapes) {
    const [x0, y0, x1, y1] = path.bbox, middle = (y0 + y1) / 2;
    const beside = (p, before) => p.glyphs && !p.latex && (before ? x0 - p.box[2] : p.box[0] - x1) >= -0.1 &&
      (before ? x0 - p.box[2] : p.box[0] - x1) < 1.2 * p.base.size &&
      p.base.origin[1] - middle >= 0.1 * p.base.size && p.base.origin[1] - middle <= 0.5 * p.base.size;
    const left = pieces.filter((p) => beside(p, true)).sort((a, b) => b.box[2] - a.box[2])[0],
      right = pieces.filter((p) => beside(p, false)).sort((a, b) => a.box[0] - b.box[0])[0];
    if (!left || !right || !sameRow(left.base, right.base)) continue;
    const em = left.base.size, w = x1 - x0, h = y1 - y0;
    if (w < 0.6 * em || w > 3 * em || h > 0.6 * em || w < 1.5 * h) continue;
    const [a, b, c, d, e, f] = path.matrix ?? [1, 0, 0, 1, 0, 0],
      points = path.segments.flatMap(([, ...v]) => v.flatMap((_, i) => i % 2 ? [] : [[a * v[i] + c * v[i + 1] + e, b * v[i] + d * v[i + 1] + f]]));
    const spread = (list) => list.length ? Math.max(...list.map(([, y]) => y)) - Math.min(...list.map(([, y]) => y)) : 0,
      head = spread(points.filter(([x]) => x >= x1 - w / 4)), tail = spread(points.filter(([x]) => x <= x0 + w / 4));
    if (Math.abs(head - tail) < 0.15 * em) continue;
    const glyph = { c: head > tail ? "→" : "←", origin: [x0, left.base.origin[1]], bbox: path.bbox, size: em, font: "drawn arrow", paints: [path.seqno] };
    pieces.push({ ids: [], base: { ...left.base, origin: glyph.origin, bbox: path.bbox }, box: path.bbox, text: glyph.c, glyphs: [glyph], path });
  }
  const solid = (path) => path.segments?.length && path.segments.filter(([op]) => op === "M").length === 1 &&
    path.segments.every(([op]) => "MLZ".includes(op)) && path.segments.length <= 6;
  const uprights = drawn.filter(solid).flatMap((path) => {
    // Its middle is at the middle of a lower-case letter of its row. A sign
    // taller than 1.6 em around a fraction may open its line, so its row is
    // looked for along the pairing reach.
    const [x0, y0, x1, y1] = path.bbox, middle = (p) => Math.abs((y0 + y1) / 2 - p.base.origin[1] + 0.3 * p.base.size),
      reach = (p) => (y1 - y0) > 1.6 * p.base.size ? 8 * p.base.size : p.base.size;
    const host = pieces.filter((p) => p.glyphs && !p.latex &&
      p.base.origin[1] > y0 && p.base.origin[1] < y1 && (y1 - y0) / p.base.size >= 0.8 && (y1 - y0) / p.base.size <= 3 &&
      x1 - x0 <= 0.12 * p.base.size && p.box[0] < x1 + reach(p) && p.box[2] > x0 - reach(p))
      .sort((a, b) => middle(a) - middle(b))[0];
    return host ? [{ path, host, x: (x0 + x1) / 2, y: host.base.origin[1], em: host.base.size }] : [];
  });
  const modulus = new Set(), drawnUsed = new Set();
  for (const bar of uprights) {
    if (modulus.has(bar.path)) continue;
    // A rule painted twice (fill and outline) is one sign.
    const copies = uprights.filter((o) => Math.abs(o.y - bar.y) < 0.1 * bar.em && Math.abs(o.x - bar.x) < 0.1 * bar.em);
    // Signs taller than 1.6 em stand around a fraction: its bar lies between
    // them on the row's maths axis.
    const tall = (o) => o.path.bbox[3] - o.path.bbox[1] > 1.6 * o.em;
    const paired = uprights.some((o) => !copies.includes(o) && Math.abs(o.y - bar.y) < 0.1 * bar.em && Math.abs(o.x - bar.x) < 8 * bar.em &&
      tall(o) === tall(bar) && (tall(bar)
        ? bars.some(({ box }) => box[0] > Math.min(o.x, bar.x) && box[2] < Math.max(o.x, bar.x) &&
          (bar.y - box[1]) / bar.em >= 0.1 && (bar.y - box[1]) / bar.em <= 0.55)
        : pieces.some((p) => p.glyphs && Math.abs(p.base.origin[1] - bar.y) < 0.2 * bar.em &&
          centre(p.box)[0] > Math.min(o.x, bar.x) && centre(p.box)[0] < Math.max(o.x, bar.x))));
    if (!paired) continue;
    const { path, host } = bar, glyph = { c: "|", origin: [path.bbox[0], bar.y], bbox: path.bbox, size: bar.em, font: "drawn rule",
      paints: copies.map((o) => o.path.seqno) };
    for (const o of copies) modulus.add(o.path);
    pieces.push({ ids: [], base: { ...host.base, origin: glyph.origin, bbox: path.bbox }, box: path.bbox, text: "|", glyphs: [glyph], path });
  }
  pieces.sort(byX);
  const available = (piece) => !piece.ids.some((id) => used.has(id)) && !drawnUsed.has(piece.path);
  const stacks = [];
  // A vector arrow set as a line of glyphs (−−→: minus pieces and a head,
  // which some fonts leave undecoded) over capital letters: the word of
  // capitals it spans, 0.4–1.1 em under it, is a vector, \overrightarrow{OA},
  // a term of its own split from its line.
  for (const arrow of pieces.filter((p) => !p.latex && p.glyphs)) {
    const ink = arrow.glyphs.filter((g) => g.c.trim());
    if (ink.length < 2 || !ink.slice(0, -1).every((g) => /^[−–-]$/.test(g.c) && g.font === ink[0].font) ||
        !(ink.at(-1).c === "→" || (ink.at(-1).c === "\ufffd" && ink.at(-1).font === ink[0].font))) continue;
    const y = ink[0].origin[1], x0 = ink[0].bbox[0], x1 = ink.at(-1).bbox[2];
    for (const host of pieces) {
      if (host === arrow || host.latex || !host.glyphs) continue;
      const list = host.glyphs, under = list.filter((g) => g.c.trim() && centre(g.bbox)[0] > x0 - 0.1 * g.size &&
        centre(g.bbox)[0] < x1 + 0.1 * g.size && g.origin[1] - y >= 0.4 * g.size && g.origin[1] - y <= 1.1 * g.size);
      if (!under.length) continue;
      const first = list.indexOf(under[0]), last = list.indexOf(under.at(-1)), em = under[0].size;
      if (list.slice(first, last + 1).some((g) => !under.includes(g)) || !under.every((g) => /^[A-Z]$/.test(g.c)) ||
          /\p{L}/u.test(list[first - 1]?.c ?? "") || /\p{L}/u.test(list[last + 1]?.c ?? "") ||
          Math.abs(under[0].bbox[0] - x0) > 0.5 * em || Math.abs(under.at(-1).bbox[2] - x1) > 0.5 * em) break;
      const letters = glyphPiece(host.ids[0], under, host.base);
      const [before, after] = [list.slice(0, first), fromInk(list.slice(last + 1))]
        .map((part) => part.some((g) => g.c.trim()) ? glyphPiece(host.ids[0], part, host.base) : null);
      pieces.splice(pieces.indexOf(host), 1, ...[before, letters, after].filter(Boolean));
      pieces.splice(pieces.indexOf(arrow), 1);
      const all = [letters, arrow];
      stacks.push({ ids: idsOf(all), members: all, box: boxOf(all), base: letters.base, vector: true,
        text: letters.text, latex: "\\overrightarrow{" + letters.text + "}" });
      break;
    }
  }
  // A vector arrow drawn as a path (see above) over capitals in a line of
  // prose ("expressions for OX to find") makes them a vector term of their
  // own, \overrightarrow{OX}, split from the line, as under an arrow of
  // glyphs: the capitals exactly those under it, no letter either side.
  for (const path of arrows) {
    const host = pieces.find((p) => !p.latex && p.glyphs?.some((g) => overArrow.get(g) === path));
    if (!host || !(words(host) ?? []).some((w) => /\p{L}/u.test(w.text) && proseWord(w))) continue;
    const list = host.glyphs, under = list.filter((g) => overArrow.get(g) === path),
      first = list.indexOf(under[0]), last = list.indexOf(under.at(-1));
    if (under.length !== ink.filter((g) => overArrow.get(g) === path).length || list.slice(first, last + 1).some((g) => !under.includes(g)) ||
        !under.every((g) => /^[A-Z]$/.test(g.c)) || /\p{L}/u.test(list[first - 1]?.c ?? "") || /\p{L}/u.test(list[last + 1]?.c ?? "")) continue;
    const letters = under.map((g) => g.c).join(""),
      term = { ...glyphPiece(host.ids[0], under, host.base), vector: true, text: letters, latex: "\\overrightarrow{" + letters + "}" };
    const [before, after] = [list.slice(0, first), fromInk(list.slice(last + 1))]
      .map((part) => part.some((g) => g.c.trim()) ? glyphPiece(host.ids[0], part, host.base) : null);
    pieces.splice(pieces.indexOf(host), 1, ...[before, term, after].filter(Boolean));
  }
  // A drawn radical (radicals.js: a "√" before the glyphs it marks) over
  // more than a number, in a line of prose ("the Maclaurin series for
  // √(cosh 2t) up to …"), is a term of its own, \sqrt{\cosh 2t}, split from
  // its line, which anchors a row as a vector does. Its radicand is exactly
  // the marked glyphs, with a script set on the last; one marked in another
  // piece (a script line under the bar) leaves the radical to its row.
  for (const host of pieces.filter((p) => !p.latex && p.glyphs && (words(p) ?? []).some((w) => /\p{L}/u.test(w.text) && proseWord(w)))) {
    const list = host.glyphs, at = list.findIndex((g, i) => /^[√∛∜]$/.test(g.c) && list.slice(i + 1).find((h) => h.c.trim())?.radical);
    // (A root with an index before its sign, ⁶√x, is left to the notation.)
    if (at < 0 || list[at - 1]?.rootIndex) continue;
    let end = at + 1;
    while (end < list.length && (list[end].radical || !list[end].c.trim())) end++;
    const marked = list.slice(at + 1, end).filter((g) => g.radical), last = marked.at(-1), em = last.size;
    while (end < list.length && list[end].c.trim() && list[end].size < 0.85 * host.base.size &&
      Math.abs(list[end].origin[1] - last.origin[1]) >= 0.12 * host.base.size && list[end].bbox[0] - last.bbox[2] < 0.3 * em) end++;
    const root = list.slice(at, end).filter((g) => g.c.trim());
    if (marked.every((g) => /[\d.]/.test(g.c)) || pieces.some((p) => p !== host && p.glyphs?.some((g) => g.radical &&
        centre(g.bbox)[0] > list[at].bbox[0] && centre(g.bbox)[0] < last.bbox[2]))) continue;
    const value = expression(root, host.base);
    if (!value) continue;
    const part = { ...glyphPiece(host.ids[0], list.slice(at, end), host.base), root: true, text: value.text, latex: value.latex };
    const [before, after] = [list.slice(0, at), fromInk(list.slice(end))]
      .map((part) => part.some((g) => g.c.trim()) ? glyphPiece(host.ids[0], part, host.base) : null);
    pieces.splice(pieces.indexOf(host), 1, ...[before, part, after].filter(Boolean));
  }
  // A point set between two vectors (OA.OB) is their scalar product.
  for (const [index, piece] of pieces.entries()) {
    const ink = piece.latex || !piece.glyphs ? [] : piece.glyphs.filter((g) => g.c.trim()), em = piece.base.size;
    const near = (side) => stacks.find((s) => s.vector && sameRow(s.base, piece.base) &&
      (side ? s.box[0] - piece.box[2] : piece.box[0] - s.box[2]) >= -0.1 * em &&
      (side ? s.box[0] - piece.box[2] : piece.box[0] - s.box[2]) < 0.3 * em);
    if (ink.length === 1 && /^[.·⋅]$/.test(ink[0].c) && near(false) && near(true))
      pieces[index] = { ...piece, text: "·", latex: "\\cdot " };
  }
  for (const piece of pieces.filter(integralSign)) {
    limitApart(piece, pieces);
    const value = integral(piece, pieces, thin);
    if (value) stacks.push(value);
  }
  // A drawn radical over fractions in a row (radicals.js: a "√" line of
  // its own, keeping the box its overbar covers) is a root of its own,
  // \sqrt{(\frac{s_1^2}{n_1}+\frac{s_2^2}{n_2})}: the fractions on the bars
  // under the overbar, with the ink set across their level between them
  // (the "+", tall brackets). Anything else under the bar leaves it unread.
  for (const sign of pieces.filter((p) => !p.latex && p.glyphs?.filter((g) => g.c.trim()).length === 1 &&
      p.glyphs.find((g) => g.c.trim()).radicand)) {
    const [x0, y0, x1, y1] = sign.glyphs.find((g) => g.c.trim()).radicand, depth = y1 - y0, mark = sign.glyphs.find((g) => g.c.trim()).c;
    // A line running on past the overbar's end (the full stop of ").") is
    // parted there.
    for (const p of [...pieces]) {
      if (p === sign || p.latex || !p.glyphs || centre(p.box)[1] <= y0 || centre(p.box)[1] >= y1 + 0.3 * depth) continue;
      const ink = p.glyphs.filter((g) => g.c.trim()), past = (g) => (g.bbox[0] + g.bbox[2]) / 2 > x1;
      const at = p.glyphs.findIndex((g) => g.c.trim() && past(g));
      if (at <= 0 || !ink.some((g) => !past(g) && (g.bbox[0] + g.bbox[2]) / 2 > x0) || p.glyphs.slice(at).some((g) => g.c.trim() && !past(g))) continue;
      pieces.splice(pieces.indexOf(p), 1, glyphPiece(p.ids[0], p.glyphs.slice(0, at), p.base), glyphPiece(p.ids[0], p.glyphs.slice(at), p.base));
    }
    const under = pieces.filter((p) => p !== sign && !p.latex && p.glyphs && centre(p.box)[0] > x0 && centre(p.box)[0] < x1 &&
      centre(p.box)[1] > y0 && centre(p.box)[1] < y1 + 0.3 * depth);
    const rules = bars.filter(({ box }) => box[0] >= x0 - 1 && box[2] <= x1 + 1 && box[1] > y0 + 1 && box[3] < y1);
    if (!under.length || !rules.length) continue;
    const base = under.reduce((a, b) => a.base.size >= b.base.size ? a : b).base,
      level = (rules[0].box[1] + rules[0].box[3]) / 2;
    const parts = rules.map((rule) => fraction(rule, under, base));
    if (parts.some((part) => !part) || rules.some((rule) => Math.abs((rule.box[1] + rule.box[3]) / 2 - level) > 1)) continue;
    const inner = new Set(parts.flatMap((part) => part.members)), rest = under.filter((p) => !inner.has(p));
    // (A term's script, the ² of x², stands off the level.)
    if (!rest.every((p) => p.glyphs.filter((g) => g.c.trim()).every((g) => (g.bbox[1] < level && g.bbox[3] > level) ||
        (g.size < 0.85 * base.size && g.bbox[3] > level - 0.3 * base.size && g.bbox[1] < level)))) continue;
    // Ink between the fractions, run by run, in order.
    const terms = [], ordered = [...parts, ...rest].sort(byX);
    for (const item of ordered)
      if (item.rule || !terms.length || terms.at(-1).rule) terms.push(item.rule ? item : { glyphs: [...item.glyphs] });
      else terms.at(-1).glyphs.push(...item.glyphs);
    // (The row's baseline is that of the ink between the fractions, not of
    // a fraction's part: the "− 8²" of √(1/0.01 − 8²).)
    const rowBase = rest.length ? rest.reduce((a, b) => a.base.size >= b.base.size ? a : b).base : base;
    const read = terms.map((t) => t.rule ? t : expression(t.glyphs, rowBase));
    if (read.some((t) => !t)) continue;
    const members = [sign, ...parts.flatMap((part) => part.members), ...rest];
    stacks.push({
      ids: idsOf(members), members, rules: parts.map((part) => part.rule), box: union([boxOf(members), [x0, y0, x1, y1]]),
      // (Fractions alone under the root: its row's baseline is under their
      // bars, not the numerator's.)
      base: rest.length ? rowBase : { ...base, origin: [x0, level + 0.3 * base.size] }, root: true, radicand: true,
      // (∛ and ∜: the sign with its index, radicals.js.)
      text: mark + read.map((t) => t.text).join(""), latex: (mark === "√" ? "\\sqrt{" : "\\sqrt[" + (mark === "∛" ? 3 : 4) + "]{") + glue(read.map((t) => t.latex)) + "}",
    });
  }
  // Rules read inside other stacks: an integral's limits, a root's fractions.
  const limitRules = new Set(stacks.flatMap((s) => [...s.members.flatMap((m) => m.rule ? [m.rule] : []), ...(s.rules ?? [])]));
  // Strokes that may be fraction bars: drawn rules up to 2pt high (some
  // fonts' bars are thicker than a hairline) and one-pixel image masks.
  const strokes = [
    ...drawn.map((path) => ({ seqno: path.seqno, box: path.bbox })),
    ...images.filter((image) => image.kind !== "clipImageMask" && image.bbox).map((image) => ({ seqno: image.seqno, box: image.visibleBox ?? image.bbox })),
  ].filter(({ box }) => box[3] - box[1] <= 2 && box[2] - box[0] >= 4);
  stacks.push(...matrices(pieces, bars, limitRules, strokes));
  vectorSets(pieces, stacks);
  // Cases take fraction rules of either kind; those read are taken by seqno.
  const read = new Set([...limitRules, ...stacks.flatMap((s) => s.rule ? [s.rule] : [])].map((rule) => rule.seqno));
  const caseRules = [...bars, ...strokes.filter(({ seqno }) => !bars.some((rule) => rule.seqno === seqno)).map((stroke) => ({ ...stroke, ink: stroke.box }))]
    .filter((rule) => !read.has(rule.seqno));
  stacks.push(...cases(pieces, caseRules, new Set(), thin));
  // A bracket printed in two halves that no matrix took (the ⎛ over ⎝ of
  // a = −(2k/m)x) is one tall bracket on the baseline of the piece beside it.
  const halved = new Map();
  for (const [open, upper, lower] of [["(", "\u239b", "\u239d"], [")", "\u239e", "\u23a0"]]) {
    const taken = (p) => stacks.some((s) => s.ids.some((id) => p.ids.includes(id)));
    const halves = (c) => pieces.filter((p) => !p.latex && p.glyphs && !taken(p) && p.glyphs.every((g) => !g.c.trim() || /[()\u239b-\u23a0]/.test(g.c)))
      .flatMap((p) => p.glyphs.filter((g) => g.c === c).map((g) => ({ p, g })));
    for (const top of halves(upper)) {
      const bottom = halves(lower).find(({ g }) => Math.abs(g.bbox[0] - top.g.bbox[0]) < 0.1 * top.g.size &&
        g.bbox[1] - top.g.bbox[3] > -0.4 * top.g.size && g.bbox[1] - top.g.bbox[3] < 0.2 * top.g.size);
      if (!bottom || !pieces.includes(top.p) || !pieces.includes(bottom.p)) continue;
      const box = union([top.g.bbox, bottom.g.bbox]), mid = (box[1] + box[3]) / 2;
      const near = (q) => Math.min(Math.abs(q.box[0] - box[2]), Math.abs(box[0] - q.box[2]));
      const beside = [...pieces, ...stacks].filter((q) => q !== top.p && q !== bottom.p && q.base && q.base.origin[1] > mid && q.base.origin[1] < box[3] &&
        q.box[2] > box[0] - 1.5 * q.base.size && q.box[0] < box[2] + 1.5 * q.base.size && box[3] - box[1] <= 3.2 * q.base.size)
        .sort((q, r) => Math.abs(q.base.origin[1] - mid - 0.25 * q.base.size) - Math.abs(r.base.origin[1] - mid - 0.25 * r.base.size) || near(q) - near(r))[0];
      if (!beside) continue;
      const tall = { ...top.g, c: open, bbox: box, origin: [top.g.origin[0], beside.base.origin[1]], size: beside.base.size };
      halved.set(tall, [top.g, bottom.g]);
      const upperPiece = pieces[pieces.indexOf(top.p)], list = upperPiece.glyphs.map((g) => (g === top.g ? tall : g));
      pieces[pieces.indexOf(top.p)] = top.p = Object.assign(upperPiece, glyphPiece(upperPiece.ids[0], list, beside.base, tall),
        { ids: [...new Set([...upperPiece.ids, ...bottom.p.ids])], shadow: [...(upperPiece.shadow ?? []), top.g, bottom.g] });
      const rest = bottom.p.glyphs.filter((g) => g !== bottom.g);
      if (rest.some((g) => g.c.trim())) Object.assign(bottom.p, glyphPiece(bottom.p.ids[0], rest, bottom.p.base));
      else pieces.splice(pieces.indexOf(bottom.p), 1);
    }
  }
  // A bracket pair whose glyph boxes are their font's, lines taller than
  // the brackets printed (the pair of (1 + e^{x²}), 2.7 em of box around one
  // row), stands on the row it encloses: between the two only pieces of one
  // baseline and their scripts, no stack.
  {
    // (The closing one may open the line of the sentence after it: the
    // "), or otherwise" after (x(1 + x²)^{½n}, set off that line's baseline.)
    for (const p of [...pieces]) {
      const ink = p.latex || !p.glyphs ? [] : p.glyphs.filter((g) => g.c.trim()), g = ink[0];
      if (ink.length < 2 || g.c !== ")" || g.bbox[3] - g.bbox[1] <= 1.5 * g.size || ink[1].size < 0.85 * g.size || Math.abs(g.origin[1] - ink[1].origin[1]) < 0.1 * g.size ||
          !pieces.some((q) => !q.latex && q.glyphs && compact(q.text ?? "") === "(" && q.box[2] < g.bbox[0] && q.glyphs.some((h) => h.c === "(" &&
            Math.abs(h.origin[1] - g.origin[1]) < 0.05 * g.size && Math.abs(h.size - g.size) < 0.05 * g.size))) continue;
      const at = p.glyphs.indexOf(ink[1]);
      pieces.splice(pieces.indexOf(p), 1, glyphPiece(p.ids[0], p.glyphs.slice(0, at), p.base, g), glyphPiece(p.ids[0], p.glyphs.slice(at), p.base));
    }
    const lone = (c) => pieces.filter((p) => !p.latex && p.glyphs && compact(p.text ?? "") === c && p.glyphs.filter((g) => g.c.trim()).length === 1)
      .map((p) => ({ p, g: p.glyphs.find((g) => g.c.trim()) })).filter(({ g }) => g.bbox[3] - g.bbox[1] > 1.5 * g.size && !halved.has(g));
    for (const left of lone("(")) {
      const right = lone(")").filter(({ g }) => g.bbox[0] > left.g.bbox[2] && Math.abs(g.origin[1] - left.g.origin[1]) < 0.05 * g.size && Math.abs(g.size - left.g.size) < 0.05 * g.size)
        .sort((a, b) => a.g.bbox[0] - b.g.bbox[0])[0];
      if (!right) continue;
      const em = left.g.size, x0 = left.g.bbox[2], x1 = right.g.bbox[0], y0 = left.g.bbox[1], y1 = left.g.bbox[3];
      const within = (q) => q.box[2] > x0 + 0.1 * em && q.box[0] < x1 - 0.1 * em && q.box[3] > y0 && q.box[1] < y1 &&
        centre(q.box)[1] > y0 && centre(q.box)[1] < y1;
      const inside = pieces.filter((q) => q !== left.p && q !== right.p && q.base && within(q));
      const full = inside.filter((q) => q.base.size >= 0.85 * em && q.base.size <= 1.18 * em);
      if (!full.length || stacks.some(within) || bars.some(({ box }) => box[2] > x0 && box[0] < x1 && box[1] > y0 && box[1] < y1)) continue;
      const line = full[0].base.origin[1];
      if (Math.abs(line - left.g.origin[1]) > 0.3 * em || full.some((q) => Math.abs(q.base.origin[1] - line) > 0.05 * em) ||
          inside.some((q) => !full.includes(q) && !(q.base.size < 0.85 * em && Math.abs(q.base.origin[1] - line) <= 0.9 * em))) continue;
      for (const side of [left, right]) {
        const set = { ...side.g, fontBox: side.g.bbox, origin: [side.g.origin[0], line], bbox: [side.g.bbox[0], line - 0.75 * em, side.g.bbox[2], line + 0.25 * em] };
        halved.set(set, [side.g]);
        Object.assign(side.p, glyphPiece(side.p.ids[0], [set], full[0].base, set), { ids: side.p.ids, shadow: [side.g] });
      }
    }
  }
  // Square brackets as tall as the fraction they close a word equation around
  // ([Population density = population/area (km²)]) stand on its row.
  for (const left of pieces.filter((p) => !p.latex && p.glyphs && compact(p.text ?? "") === "[" && p.box[3] - p.box[1] > 1.5 * p.base.size)) {
    const em = left.base.size, y = left.base.origin[1],
      right = pieces.filter((p) => !p.latex && p.glyphs && compact(p.text ?? "") === "]" && p.box[0] > left.box[2] && Math.abs(p.base.origin[1] - y) < 0.05 * em && Math.abs(p.base.size - left.base.size) < 0.05 * em).sort(byX)[0];
    if (!right) continue;
    const inside = pieces.filter((p) => p !== left && p !== right && p.glyphs && !p.latex && p.box[0] > left.box[0] && p.box[2] < right.box[2] + 0.1 * em && p.box[3] > left.box[1] && p.box[1] < left.box[3]),
      equals = inside.filter((p) => /=$/.test(compact(p.text ?? "")));
    if (equals.length !== 1 || Math.abs(equals[0].base.origin[1] - y) > 0.3 * em || !inside.some((p) => sameRow(equals[0].base, p.base) && (words(p) ?? []).some((w) => /\p{L}{3}/u.test(w.text) && proseWord(w))) ||
        !bars.some(({ box }) => box[0] > left.box[2] && box[2] < right.box[2] && box[1] > left.box[1] && box[1] < left.box[3])) continue;
    const { base } = equals[0], line = base.origin[1];
    for (const side of [left, right]) {
      const g = side.glyphs.find((h) => h.c.trim()), set = { ...g, origin: [g.origin[0], line], bbox: [g.bbox[0], line - 0.75 * em, g.bbox[2], line + 0.25 * em] };
      Object.assign(side, glyphPiece(side.ids[0], [set], base, set), { ids: side.ids, shadow: [g] });
    }
  }
  // (Each bracket a piece of its own, with the halves it stands for.)
  for (const p of pieces.filter((p) => p.glyphs?.some((g) => halved.has(g)))) {
    const ink = p.glyphs.filter((g) => g.c.trim());
    if (!ink.every((g) => halved.has(g))) continue;
    pieces.splice(pieces.indexOf(p), 1, ...ink.map((g) => ({ ...glyphPiece(p.ids[0], [g], p.base, g), ids: p.ids, shadow: halved.get(g) })));
  }
  pieces.sort(byX);
  const runsPast = (p, left, right) => {
    const em = p.base.size, on = p.glyphs.filter((g) => g.c.trim() && Math.abs(g.origin[1] - p.base.origin[1]) <= 0.18 * em);
    return p.box[0] < right && p.box[2] > left && !on.some((g) => g.bbox[2] > left + 0.1 * em && g.bbox[0] < right - 0.1 * em) &&
      on.some((g) => (g.bbox[2] <= left + 0.1 * em && left - g.bbox[2] < 0.8 * em) || (g.bbox[0] >= right - 0.1 * em && g.bbox[0] - right < 0.8 * em));
  };
  // (Only a line of the bar's own row: its baseline 0.1 to 0.55 em under it.)
  const partAt = (term, left, right, y) => {
    for (const p of pieces.filter((p) => p.glyphs && !p.latex && !term.members.includes(p) && (p.base.origin[1] - y) / p.base.size >= 0.1 &&
        (p.base.origin[1] - y) / p.base.size <= 0.55 && runsPast(p, left, right))) {
      const sides = [p.glyphs.filter((g) => g.bbox[0] + g.bbox[2] < left + right), p.glyphs.filter((g) => g.bbox[0] + g.bbox[2] >= left + right)]
        .filter((list) => list.some((g) => g.c.trim()));
      if (sides.length > 1) pieces.splice(pieces.indexOf(p), 1, ...sides.map((list) => ({ ...glyphPiece(p.ids[0], list, p.base), ids: p.ids })));
    }
  };
  // Fractions in a row: from its "=", or from an integral (the integrand).
  for (const piece of [...pieces, ...stacks.filter((s) => s.integral)]) {
    if (!(piece.integral || (relations.test(piece.text) && pieces.includes(piece)))) continue;
    const { base } = piece, em = base.size;
    // The bar sits on the maths axis of an equality's row, not below the
    // baseline like an underline or between unrelated table rows, and the
    // row reaches it (d²y/dx² + 4 dy/dx + 5y = …: every bar, not only the
    // one beside "=").
    const level = bars.filter((rule) => {
      const dy = (base.origin[1] - rule.box[1]) / em;
      return dy >= 0.1 && dy <= 0.55 && !stacks.some((s) => s.rule === rule) && !limitRules.has(rule);
    });
    const reached = reach(piece, pieces.filter((p) => sameRow(base, p.base)),
      [...pieces.filter((p) => scriptOf(p, base)), ...level]);
    // A bar that reads no fraction (a case fraction's, whose numerator ends
    // a line with scripts in it) leaves the pieces as they were.
    for (const rule of level.filter((rule) => reached.has(rule))) {
      const split = straddling(pieces, rule, base).sort(byX), term = fraction(rule, [...split, ...stacks.filter((s) => s.radicand)], base);
      if (!term) continue;
      if (split.length !== pieces.length || split.some((p, i) => p !== pieces[i])) pieces.splice(0, pieces.length, ...split);
      // The row's line running on past the bar ("≠ −" [½] ", has distinct
      // …" as one line) is the row before and after the fraction.
      partAt(term, rule.box[0], rule.box[2], rule.box[1]);
      stacks.push(term);
    }
  }
  // A fraction in a sentence without a relation ("determine the ratio
  // I_X/I_Y."): a bar on the maths axis of the row beside it, whose parts
  // carry maths evidence (an italic or Greek letter, or a script). Numeric
  // fractions stay with the text route.
  for (const rule of bars) {
    if (stacks.some((s) => s.rule === rule) || limitRules.has(rule)) continue;
    const [left, y, right] = rule.box;
    // The row's line may run on past the bar ("speed ½v in", the "v" after
    // a gap in its line; "radius ¾x." with the 3 in the line): its ink on
    // the baseline stands beside the bar and none of it under the bar. The
    // line may begin or end with the fraction's part ("⅓ and the third …").
    const around = (p) => runsPast(p, left, right);
    // (A sum or integral sign beside the bar is no row: its size is its own.)
    const host = pieces.filter((p) => p.glyphs && !p.latex && p.text !== "∑" && !integralSign(p) && (p.base.origin[1] - y) / p.base.size >= 0.1 &&
      (p.base.origin[1] - y) / p.base.size <= 0.55 &&
      ((Math.min(Math.abs(left - p.box[2]), Math.abs(p.box[0] - right)) < 0.8 * p.base.size &&
        (p.box[2] <= left + 0.1 * p.base.size || p.box[0] >= right - 0.1 * p.base.size)) || around(p)))
      // (A tall bracket around the fraction tells the row's size last.)
      .sort((a, b) => Boolean(loneBracket(a)) - Boolean(loneBracket(b)))[0];
    // A fraction alone on its row ("Simplify. (x² − 25)/(x² − x − 20)"):
    // nothing beside the bar, the row's baseline under the bar as set for
    // its numerator, and at least two glyphs in each part (not an axis label).
    // Words over words are a ratio in prose (intensity transmitted/incident).
    const over = !host && pieces.filter((p) => p.glyphs && !p.latex && centre(inked(p))[0] > left && centre(inked(p))[0] < right &&
      p.base.origin[1] < y && y - p.base.origin[1] < 1.4 * p.base.size)
      .sort((a, b) => b.base.size - a.base.size)[0];
    const alone = over && !pieces.some((p) => p.glyphs && !p.latex && Math.abs(p.base.origin[1] - y - 0.3 * over.base.size) < 0.6 * over.base.size &&
      (p.box[2] <= left + 0.1 * over.base.size || p.box[0] >= right - 0.1 * over.base.size) &&
      Math.min(Math.abs(left - p.box[2]), Math.abs(p.box[0] - right)) < 2 * over.base.size);
    if (!host && !alone) continue;
    // (A × or ÷ set small beside the bar, 9.5 pt in a row of 11.5 pt, stands
    // on the row's baseline; the numerator tells its size.)
    const large = host && /^[×÷]$/.test(compact(host.text)) ? pieces.filter((p) => p.glyphs && !p.latex && p.base.size > host.base.size && p.base.size < 1.3 * host.base.size &&
      centre(inked(p))[0] > left && centre(inked(p))[0] < right && p.base.origin[1] < y && y - p.base.origin[1] < 1.4 * p.base.size)[0] : null;
    const base = large ? { ...host.base, size: large.base.size } : host?.base ?? { ...over.base, origin: [left, y + 0.3 * over.base.size] };
    // A line run from a part into the row beside it ("55 −" of ⁵⁵⁄₂₇i − 5j)
    // is split at the bar's ends, as for a fraction in a relation's row.
    // In a sentence's row a full-size fraction is set tight: its numerator
    // may stand 0.1 em over the bar (the 1 of 1/I, 1.7 pt over it at 11 pt),
    // and so may a small one (the 1 of "μ = ½√3", 1.4 pt over it at 9 pt).
    const clear = host ? 0.1 : 0.2;
    let split = straddling(pieces, rule, base, bars.filter((bar) => bar !== rule)).sort(byX),
      term = fraction(rule, [...split, ...stacks.filter((s) => s.radicand)], base, clear, clear);
    // The row's line centred on the bar with a gap for the fraction
    // ("> −" [⅓] " by" as one line) is first parted at the bar.
    if (!term && split.some((p) => p.glyphs && !p.latex && around(p))) {
      const parted = split.flatMap((p) => !(p.glyphs && !p.latex && around(p)) ? [p]
        : [p.glyphs.filter((g) => g.bbox[0] + g.bbox[2] < left + right), p.glyphs.filter((g) => g.bbox[0] + g.bbox[2] >= left + right)]
          .filter((list) => list.some((g) => g.c.trim())).map((list) => glyphPiece(p.ids[0], list, p.base))).sort(byX);
      term = fraction(rule, [...parted, ...stacks.filter((s) => s.radicand)], base, clear, clear);
      if (term) split = parted;
    }
    const ink = term?.members.flatMap((m) => m.glyphs ?? []).filter((g) => g.c.trim()) ?? [];
    const partInk = (side) => term.members.filter((m) => (m.base.origin[1] < y) === !side).flatMap((m) => m.glyphs ?? []).filter((g) => g.c.trim());
    // (A root in a part is maths evidence too: (2 + 5√5)/4. So is a sum or
    // product in a part of three glyphs or more: (5 sin 30 − 8)/11.)
    const worked = term && [0, 1].some((side) => {
      const part = partInk(side);
      return part.length >= 3 && part.slice(1, -1).some((g) => /^[+−–×÷-]$/.test(g.c));
    });
    // (A sum over one digit, (5x − 2)/3, is no axis label either.)
    // (Nor is one with a root or a script in a part, 9/√3 or y⁵/y², where
    // nothing else is drawn beside it: an axis or its tick.)
    const near = 0.8 * base.size, marked = alone && term && ink.some((g) => g.c === "√" || (/[\p{L}\d]/u.test(g.c) && g.size < 0.85 * base.size)) &&
      !drawn.some(({ seqno, bbox: b }) => seqno !== rule.seqno && b[0] < term.box[2] + near && b[2] > term.box[0] - near && b[1] < term.box[3] + near && b[3] > term.box[1] - near &&
        !within(term.box, b));
    // (A bar printed as dashes is no axis nor tick: a letter over a letter
    // is its fraction, the y/x² that names an axis.)
    if (alone && rule.dashes ? !term || term.members.length < 2 : alone && (ink.length < (marked ? 3 : worked ? 4 : 5) || !term || term.members.length < 2 || /[A-Za-z]{4}/.test(term.latex.replace(/\\[A-Za-z]+/g, "")) ||
        (!worked && !marked && [0, 1].some((side) => partInk(side).length < 2))))
      continue;
    // Words over words with only the sentence's stop or comma beside the
    // bar ("Calculate the ratio" then intensity of transmitted beam over
    // intensity of incident beam, then "."): a ratio of two quantities named
    // in words, each part two or more upright words and nothing else.
    const wordy = term && host && /^[.,;]$/.test(compact(host.text)) ? [0, 1].map((side) => {
      const members = term.members.filter((m) => (m.base.origin[1] < y) === !side);
      if (!members.length || members.some((m) => m.latex || !m.glyphs)) return null;
      const glyphs = inOrder(members);
      if (glyphs.some((g) => g.c.trim() && (!/^\p{L}$/u.test(g.c) || isItalic(g)))) return null;
      const words = glyphPiece(0, glyphs, base).text.trim().replace(/\s+/g, " ");
      return /^\p{L}+(?: \p{L}+)+$/u.test(words) ? words : null;
    }) : [];
    if (wordy.length && wordy.every(Boolean)) {
      term.text = wordy.join("/");
      term.latex = "\\frac{\\text{" + wordy[0] + "}}{\\text{" + wordy[1] + "}}";
    }
    const ratio = wordy.length > 0 && wordy.every(Boolean);
    // A part that is one letter is a symbol, upright in some papers (1/I).
    const letter = term && [0, 1].some((side) => {
      const part = partInk(side);
      // (Or a number of the constant e: 1/(2e).)
      return (part.length === 1 && /[A-Za-z]/.test(part[0].c)) || /^\d+e$/.test(part.sort((a, b) => a.origin[0] - b.origin[0]).map((g) => g.c).join(""));
    });
    // A sign set on the row right before the bar (the "> −" of x > −⅓) is
    // maths evidence too: a numeric fraction after it is the sign's operand.
    // Not a sign that is itself a script of a larger row (the − of
    // (2x − 5)^{−½}): that fraction is an exponent, read with its base.
    const raised = pieces.some((p) => p.glyphs && p.base.size * 0.85 > base.size && Math.abs(p.base.origin[1] - base.origin[1]) <= p.base.size &&
      p.box[2] > left - 2 * p.base.size && p.box[0] < right + 2 * p.base.size);
    const signed = term && !raised && pieces.some((p) => p.glyphs && !p.latex && !term.members.includes(p) &&
      Math.abs(p.base.origin[1] - base.origin[1]) <= 0.1 * base.size && p.glyphs.some((g) => /^[=<>⩽⩾≤≥≠≈+×÷−–-]$/.test(g.c) &&
        Math.abs(g.origin[1] - base.origin[1]) <= 0.1 * base.size && left - g.bbox[2] > -0.1 * base.size && left - g.bbox[2] < 0.5 * base.size));
    // (Or the sign between the bar and another on its level: ½ + ¾ ln 2.)
    const summed = term && !raised && pieces.some((p) => p.glyphs && !p.latex && !term.members.includes(p) && p.glyphs.some((g) => /^[+−–-]$/.test(g.c) &&
      Math.abs(g.origin[1] - base.origin[1]) <= 0.1 * base.size && g.bbox[0] - right > -0.1 * base.size && g.bbox[0] - right < 0.5 * base.size &&
      bars.some(({ box }) => box !== rule.box && Math.abs(box[1] - y) < 1 && box[0] - g.bbox[2] > -0.1 * base.size && box[0] - g.bbox[2] < 0.5 * base.size)));
    // So is a term set right against the fraction, its coefficient: a root
    // or another built term (⅖√(g/a)), or an italic or Greek letter that
    // begins the row's next piece (the π of ⅓πr²h).
    const factor = term && !raised && [...pieces, ...stacks].some((p) => {
      if (term.members.includes(p) || p === term) return false;
      // (Of a line running on past the bar, "Work out [⅓]a", what follows it.)
      const beyond = p.box[0] >= right - 0.1 * base.size,
        list = p.glyphs?.filter((g) => g.c.trim() && (beyond || (!p.latex && around(p) && g.bbox[0] >= right - 0.1 * base.size))) ?? [],
        start = beyond ? p.box[0] : list[0]?.bbox[0] ?? Infinity;
      if (start - right < -0.1 * base.size || start - right > 0.3 * base.size) return false;
      if (p.latex) return (p.root || p.vector) && Math.abs(p.base.origin[1] - base.origin[1]) <= 0.18 * base.size;
      // (Or a letter alone that is bold, a vector, or that an operator
      // follows, whatever its font tells: the a of ⅓a − b.)
      const [first, second] = [...list, ...(p.glyphs ? pieces.filter((q) => q !== p && q.glyphs && !q.latex && q.box[0] >= p.box[2] - 0.1 * base.size && q.box[0] - p.box[2] < 0.5 * base.size &&
        Math.abs(q.base.origin[1] - base.origin[1]) <= 0.1 * base.size).flatMap((q) => q.glyphs.filter((g) => g.c.trim())) : [])];
      const vector = first && !(second && /\p{L}/u.test(second.c) && second.bbox[0] - first.bbox[2] < 0.15 * base.size) &&
        (isBold(first) || (start - right < 0.2 * base.size && /^[+−–=×÷-]$/.test(second?.c ?? "")));
      return first && Math.abs(first.origin[1] - base.origin[1]) <= 0.1 * base.size && first.size >= 0.85 * base.size &&
        (/[\u03b1-\u03c9]/u.test(first.c) || (/[A-Za-z]/.test(first.c) && (isItalic(first) || vector)));
    });
    // (So are brackets printed tall around both parts: p(½).)
    const enclosed = term && [true, false].every((open) => pieces.some((p) => p.glyphs && !p.latex && p.glyphs.some((g) => (open ? /^[(\[]$/ : /^[)\]]$/).test(g.c) &&
      g.bbox[3] - g.bbox[1] >= 1.5 * g.size && g.bbox[1] < y && g.bbox[3] > y &&
      (open ? left - g.bbox[2] : g.bbox[0] - right) > -0.2 * base.size && (open ? left - g.bbox[2] : g.bbox[0] - right) < 0.5 * base.size)));
    // (So is a fraction already read on the same bar level within two ems,
    // a comma between them: the ½ of the point (π/9, ½).)
    const paired = term && stacks.some((s) => {
      if (!s.rule || s.rule === rule || Math.abs(s.rule.box[1] - y) >= 1) return false;
      const [from, to] = s.rule.box[2] <= left ? [s.rule.box[2], left] : [right, s.rule.box[0]];
      if (to < from || to - from >= 2 * base.size) return false;
      const between = pieces.flatMap((p) => p.latex ? [] : p.glyphs ?? []).filter((g) => g.c.trim() && Math.abs(g.origin[1] - base.origin[1]) < 0.3 * base.size &&
        centre(g.bbox)[0] > from && centre(g.bbox)[0] < to).map((g) => g.c).join("");
      return /^[)\]]?,[(\[]?$/.test(between);
    });
    if (term && (ratio || letter || signed || summed || factor || worked || enclosed || paired || ink.some((g) => /[\u0391-\u03a9\u03b1-\u03c9√∛∜]/u.test(g.c) || g.size < base.size * 0.85 ||
        (/[A-Za-z]/.test(g.c) && isItalic(g))))) {
      if (split.length !== pieces.length || split.some((p, i) => p !== pieces[i])) pieces.splice(0, pieces.length, ...split);
      // A line running on past the bar is the row before and after it.
      partAt(term, left, right, y);
      stacks.push({ ...term, bare: true });
    }
  }
  // An integral sign with a built fraction beside it, and no other term near
  // enough to tell its row (∫ 10/(5x + 2) dx), stands on the fraction's row.
  for (const piece of pieces.filter((p) => integralSign(p) && !stacks.some((s) => s.members.includes(p)))) {
    const inside = new Set(stacks.flatMap((s) => s.members));
    const value = integral(piece, [...pieces.filter((p) => p === piece || !inside.has(p)), ...stacks.filter((s) => s.rule && s.latex?.startsWith("\\frac"))], thin);
    if (value) stacks.push(value);
  }
  // A root sign alone in its piece before a fraction under its overbar, then
  // the rest of what the bar covers (√(⁴⁄₃ga), a label on a diagram): one
  // term, every glyph marked as under the root and none left between.
  // (A sign that ends its row's line, the "R = √" of R = √(1 − p²/l²), is
  // first parted from it.)
  for (const p of [...pieces]) {
    const ink = p.latex || !p.glyphs ? [] : p.glyphs.filter((g) => g.c.trim()), sign = ink.at(-1);
    if (ink.length < 2 || sign.c !== "√" || sign.extent == null || !stacks.some((s) => s.rule && s.box[0] > sign.bbox[2] - 1 && s.box[2] < sign.extent + 1 &&
        s.members.every((m) => (m.glyphs ?? []).every((g) => !g.c.trim() || g.radical)))) continue;
    const at = p.glyphs.indexOf(sign);
    pieces.splice(pieces.indexOf(p), 1, glyphPiece(p.ids[0], p.glyphs.slice(0, at), p.base), glyphPiece(p.ids[0], p.glyphs.slice(at), p.base));
  }
  // (So is one that opens its line: the "√sin (" of √(sin²t + 4cos²(½t)cos t).)
  for (const p of [...pieces]) {
    const ink = p.latex || !p.glyphs ? [] : p.glyphs.filter((g) => g.c.trim()), sign = ink[0];
    if (ink.length < 2 || sign.c !== "√" || sign.extent == null || !stacks.some((s) => s.rule && s.latex?.startsWith("\\frac") && s.box[0] > ink[1].bbox[2] - 1 && s.box[2] < sign.extent + 1 &&
        s.members.every((m) => (m.glyphs ?? []).every((g) => !g.c.trim() || g.radical)))) continue;
    const at = p.glyphs.indexOf(ink[1]);
    pieces.splice(pieces.indexOf(p), 1, glyphPiece(p.ids[0], p.glyphs.slice(0, at), p.base), glyphPiece(p.ids[0], p.glyphs.slice(at), p.base));
  }
  pieces.sort(byX);
  for (const sign of pieces.filter((p) => !p.latex && p.glyphs && compact(p.text ?? "") === "√" && !p.glyphs.some((g) => g.radicand))) {
    const em = sign.base.size, covered = (p) => (p.members?.flatMap((m) => m.glyphs ?? []) ?? p.glyphs ?? []).filter((g) => g.c.trim());
    const list = [], scripts = [];
    let cut = false;
    for (const p of [...pieces.filter((p) => !stacks.some((s) => s.members.includes(p))), ...stacks].sort(byX)) {
      const from = [...list, ...scripts].reduce((a, b) => (b.box[2] > a.box[2] ? b : a), sign);
      // (A script of what the bar covers: the ² of sin²t.)
      if (p !== sign && list.length && scriptOf(p, sign.base) && covered(p).length && covered(p).every((g) => g.radical) && gap(from, p) <= 0.25 * em) {
        scripts.push(p);
        continue;
      }
      if (p === sign || p.box[0] < sign.box[2] - 0.2 * em || (Math.abs(p.base.origin[1] - sign.base.origin[1]) > 0.2 * em && !enlarged(p, sign.base))) continue;
      if (gap(from, p) > 0.4 * em || !covered(p).length || !covered(p).every((g) => g.radical)) {
        // (A piece running on past the bar, "ga.", holds the rest of it:
        // the sentence's own reading takes that.)
        cut = covered(p).some((g) => g.radical);
        break;
      }
      list.push(p);
    }
    if (cut || !list.some((p) => p.rule && p.latex?.startsWith("\\frac"))) continue;
    // (The row's baseline is its letters', not a bracket's.)
    const letter = scripts.length ? list.flatMap((p) => p.latex ? [] : p.glyphs).find((g) => /[\p{L}\d]/u.test(g.c) && g.size >= 0.85 * em) : null;
    const whole = scripts.length ? readCell(cellParts([...list, ...scripts]), em) : null,
      parts = scripts.length ? [whole] : list.map((p) => p.latex ? p : expression(p.glyphs, p.base));
    if (parts.some((part) => !part)) continue;
    const members = [sign, ...scripts, ...list.flatMap((p) => p.latex ? [p, ...(p.members ?? [])] : [p])];
    for (const p of list) if (stacks.includes(p)) stacks.splice(stacks.indexOf(p), 1);
    stacks.push({ ids: [...new Set(idsOf(members))], members, box: boxOf([sign, ...list]), base: letter ? { ...sign.base, origin: [sign.base.origin[0], letter.origin[1]], size: letter.size } : sign.base, root: true,
      text: "√(" + parts.map((p) => p.text).join("") + ")", latex: "\\sqrt{" + glue(parts.map((p) => p.latex)) + "}" });
  }
  // A solidus drawn as a slanted stroke between two fractions in a sentence
  // ((1/Q)/(1/N), a quantity over its unit) is the "/" of their row.
  for (const path of drawn.filter((p) => p.paint === "stroke" && p.segments?.length === 2)) {
    const [x0, y0, x1, y1] = path.bbox;
    const gap = (s, before) => (before ? x0 - s.box[2] : s.box[0] - x1) / s.base.size;
    const [left, right] = [true, false].map((before) => stacks.find((s) => s.bare && s.rule && s.rule.box[1] > y0 && s.rule.box[1] < y1 &&
      gap(s, before) > -0.15 && gap(s, before) < 0.5));
    if (!left || !right) continue;
    const em = left.base.size;
    if (x1 - x0 < 0.1 * em || x1 - x0 > 0.6 * em || y1 - y0 < 0.8 * em || y1 - y0 > 2.5 * em) continue;
    const glyph = { c: "/", origin: [x0, left.base.origin[1]], bbox: path.bbox, size: em, font: "drawn solidus", paints: [path.seqno] };
    pieces.push({ ids: [], base: { ...left.base, origin: glyph.origin, bbox: path.bbox }, box: path.bbox, text: "/", glyphs: [glyph], path });
  }
  // (Or printed, a "/" as tall as the two, its origin off their baseline.)
  for (const [i, p] of pieces.entries()) {
    const ink = p.latex || !p.glyphs ? [] : p.glyphs.filter((g) => g.c.trim()), g = ink.length === 1 && ink[0].c === "/" ? ink[0] : null;
    if (!g) continue;
    const side = (before) => stacks.find((s) => s.bare && s.rule && s.rule.box[1] > g.bbox[1] && s.rule.box[1] < g.bbox[3] && g.size >= 1.25 * s.base.size &&
      (before ? g.bbox[0] - s.box[2] : s.box[0] - g.bbox[2]) / s.base.size > -0.15 && (before ? g.bbox[0] - s.box[2] : s.box[0] - g.bbox[2]) / s.base.size < 0.5);
    const left = side(true);
    if (!left || !side(false)) continue;
    const set = { ...g, origin: [g.origin[0], left.base.origin[1]], size: left.base.size };
    pieces[i] = { ...glyphPiece(p.ids[0], [set], left.base, set), shadow: [g] };
  }
  // "lim" with its limit set small under it (n → ∞) is \lim_{n\to\infty},
  // split from the words of its line and standing on that line's baseline.
  for (const piece of [...pieces]) {
    if (piece.latex || !piece.glyphs || stacks.some((s) => s.members.includes(piece))) continue;
    const list = piece.glyphs, at = list.findIndex((g, i) => list.slice(i, i + 3).map((h) => h.c).join("") === "lim" &&
      !isItalic(g) && !/\p{L}/u.test(list[i - 1]?.c ?? "") && !/\p{L}/u.test(list[i + 3]?.c ?? ""));
    if (at < 0) continue;
    const word = list.slice(at, at + 3), em = word[0].size, y = word[0].origin[1], box = union(word.map((g) => g.bbox));
    const beneath = (small, reach, wide) => pieces.filter((p) => p !== piece && !p.latex && p.glyphs && (p.base.size < 0.85 * em) === small &&
      p.base.origin[1] - y >= 0.3 * em && p.base.origin[1] - y <= reach * em &&
      centre(p.box)[0] > box[0] - wide * em && centre(p.box)[0] < box[2] + wide * em);
    let below = beneath(true, 1.3, 0.3);
    // (IB papers of 2020 set it at the size of "lim", centred under it.)
    if (!below.length) {
      below = beneath(false, 1.7, 0.9).filter((p) => p.base.size <= 1.05 * em);
      if (!below.length || Math.abs(centre(boxOf(below))[0] - centre(box)[0]) > 0.35 * em) continue;
    }
    const text = below.sort(byX).flatMap((p) => p.glyphs).filter((g) => g.c.trim()).map((g) => g.c).join("");
    if (!/^[A-Za-z0-9]+→[A-Za-z0-9+\-−∞]+$/u.test(text)) continue;
    const before = list.slice(0, at), after = fromInk(list.slice(at + 3)), lim = glyphPiece(piece.ids[0], word, piece.base);
    pieces.splice(pieces.indexOf(piece), 1, ...[before, word, after].map((part) => part === word ? lim
      : part.some((g) => g.c.trim()) ? glyphPiece(piece.ids[0], part, piece.base) : null).filter(Boolean));
    const all = [lim, ...below], whole = boxOf(all);
    // (Set as two lines centred on a fraction's bar, it is in the fraction's row.)
    const over = stacks.find((s) => s.bare && s.rule && s.base && y < s.rule.box[1] && s.rule.box[1] < below[0].base.origin[1] &&
      s.box[0] - whole[2] > -0.1 * em && s.box[0] - whole[2] < em);
    stacks.push({
      ids: idsOf(all), members: all, box: whole, base: over?.base ?? lim.base, limit: true,
      text: "lim_{" + text + "}",
      latex: "\\lim_{" + text.replace(/→/g, "\\to ").replace(/∞/g, "\\infty ").replace(/[−–]/g, "-").trim() + "}",
    });
  }
  pieces.sort(byX);
  // Sums after fractions: the term a sum is set against may be one.
  for (const piece of pieces.filter((p) => p.text === "∑")) {
    const taken = new Set(stacks.flatMap((stack) => stack.members));
    const sum = summation(piece, [...pieces.filter((p) => !taken.has(p)), ...stacks].sort(byX));
    if (sum) stacks.push(sum);
  }
  // A tall bracket of an extension font (NewMathExtn's lparB) has its
  // origin at its top and a box only one em high there. One alone on its
  // line (with any script of its own), set against a fraction with its
  // origin above the bar, and its partner at the same height on the other
  // side, enclose the fraction (and what lies between them) on the
  // fraction's baseline. Without its partner neither is moved.
  const enclosed = new Set(stacks.flatMap((stack) => stack.members));
  const bracketAt = (p, c) => {
    const ink = p.latex || !p.glyphs || enclosed.has(p) ? [] : p.glyphs.filter((g) => g.c.trim());
    return ink[0]?.c === c && ink.slice(1).every((g) => g.size < 0.85 * ink[0].size && g.bbox[0] >= ink[0].bbox[2] - 0.1 * ink[0].size) ? ink[0] : null;
  };
  for (const stack of stacks.filter((s) => s.rule && s.latex?.startsWith("\\frac"))) {
    const em = stack.base.size, y = stack.base.origin[1], bar = stack.rule.box[1];
    const tallAt = (g) => g.origin[1] < bar && g.origin[1] > stack.box[1] - 0.5 * em && y - g.origin[1] >= 0.5 * em;
    const beside = (c, near) => pieces.find((p) => {
      const g = bracketAt(p, c);
      return g && near(g) >= -0.1 * em && near(g) < 0.6 * em && tallAt(g);
    });
    const partner = (c, mate, side) => {
      const m = bracketAt(mate, c === "(" ? ")" : "(");
      return pieces.filter((p) => {
        const g = bracketAt(p, c);
        return g && side(g) && Math.abs(g.origin[1] - m.origin[1]) < 0.1 * em && Math.abs(g.size - m.size) < 0.1 * em;
      }).sort((a, b) => Math.abs(centre(a.box)[0] - centre(stack.box)[0]) - Math.abs(centre(b.box)[0] - centre(stack.box)[0]))[0];
    };
    let open = beside("(", (g) => stack.box[0] - g.bbox[2]), close = beside(")", (g) => g.bbox[0] - stack.box[2]);
    if (open && !close) close = partner(")", open, (g) => g.bbox[0] >= stack.box[2] - 0.1 * em);
    if (close && !open) open = partner("(", close, (g) => g.bbox[2] <= stack.box[0] + 0.1 * em);
    if (!open || !close) continue;
    for (const piece of [open, close]) {
      const g = piece.glyphs.find((h) => h.c.trim());
      const tall = { ...g, origin: [g.origin[0], y], bbox: [g.bbox[0], Math.min(g.bbox[1], stack.box[1]), g.bbox[2], stack.box[3]] };
      const moved = { ...glyphPiece(piece.ids[0], piece.glyphs.map((h) => h === g ? tall : h), stack.base, tall), shadow: [g] };
      pieces[pieces.indexOf(piece)] = moved;
      enclosed.add(moved);
    }
  }
  // A root sign without a bar, set with the bracket of its terms ("√(" of
  // √(ln(1 + x))), is parted from it.
  const bareRoot = (g) => g?.c === "√" && g.extent == null && !g.radicand;
  for (const p of [...pieces]) {
    const ink = p.latex || !p.glyphs || enclosed.has(p) ? [] : p.glyphs.filter((g) => g.c.trim());
    if (ink.length !== 2 || !bareRoot(ink[0]) || ink[1].c !== "(" || ink[1].radical) continue;
    const at = p.glyphs.indexOf(ink[1]);
    pieces.splice(pieces.indexOf(p), 1, glyphPiece(p.ids[0], p.glyphs.slice(0, at), p.base), glyphPiece(p.ids[0], p.glyphs.slice(at), p.base));
  }
  // The same brackets around a row without a fraction, the closing one
  // with or without a script ((1 + (px − 2x²))⁶, an integrand): both at one height, 0.5–1 em over
  // the baseline of the row's pieces between them, which they touch. They
  // stand on that baseline, and such a pair is maths: it anchors its row.
  for (const open of [...pieces]) {
    const g = bracketAt(open, "("), em = g?.size;
    if (!g || !pieces.includes(open)) continue;
    const close = pieces.filter((p) => {
      const h = bracketAt(p, ")");
      return h && h.bbox[0] > g.bbox[2] && Math.abs(h.origin[1] - g.origin[1]) < 0.1 * em && Math.abs(h.size - g.size) < 0.1 * em;
    }).sort(byX)[0];
    if (!close) continue;
    const h = bracketAt(close, ")"), twin = (p) => p !== close && bracketAt(p, ")") && Math.abs(bracketAt(p, ")").origin[0] - h.origin[0]) < 0.1 * em &&
      Math.abs(bracketAt(p, ")").origin[1] - h.origin[1]) < 0.1 * em;
    const inside = pieces.filter((p) => p !== open && p !== close && !twin(p) && !p.latex && p.glyphs && !enclosed.has(p) &&
      p.base.size >= 0.85 * em && centre(p.box)[0] > g.bbox[0] && centre(p.box)[0] < h.bbox[2] && Math.abs(p.base.origin[1] - g.origin[1]) <= 1.2 * em).sort(byX);
    const y = inside[0]?.base.origin[1];
    if (!inside.length || y - g.origin[1] < 0.5 * em || y - g.origin[1] > em || inside.some((p) => Math.abs(p.base.origin[1] - y) > 0.1 * em) ||
        inside[0].box[0] - g.bbox[2] > 0.6 * em || h.bbox[0] - Math.max(...inside.map((p) => p.box[2])) > 0.6 * em) continue;
    for (const piece of [open, close, ...pieces.filter(twin)]) {
      const b = piece.glyphs.find((c) => c.c.trim());
      const tall = { ...b, origin: [b.origin[0], y], bbox: [b.bbox[0], Math.min(b.bbox[1], y - em), b.bbox[2], Math.max(b.bbox[3], y + 0.2 * em)] };
      const moved = { ...glyphPiece(piece.ids[0], piece.glyphs.map((c) => c === b ? tall : c), inside[0].base, tall), shadow: [b], enclosure: piece === open };
      pieces[pieces.indexOf(piece)] = moved;
      enclosed.add(moved);
    }
  }
  // … and is then a term with all its brackets hold, each on the row's
  // baseline or a script there: √(ln(1 + x)) is \sqrt{(\ln(1+x))}.
  for (const sign of [...pieces]) {
    const g = !sign.latex && sign.glyphs?.filter((h) => h.c.trim()), em = sign.base?.size;
    if (g?.length !== 1 || !bareRoot(g[0]) || enclosed.has(sign)) continue;
    const open = pieces.find((p) => p !== sign && !p.latex && p.glyphs?.find((h) => h.c.trim())?.c === "(" && gap(sign, p) > -0.15 * em && gap(sign, p) <= 0.2 * em &&
      p.base.origin[1] - sign.base.origin[1] >= -0.1 * em && p.base.origin[1] - sign.base.origin[1] <= em && sign.box[3] >= p.base.origin[1] - 0.1 * em);
    if (!open) continue;
    const { base } = open, list = [];
    let end = -1, ink = [];
    for (const p of pieces.filter((q) => !q.latex && q.glyphs && q.box[0] >= open.box[0] - 0.01 && (sameRow(base, q.base) || scriptOf(q, base))).sort(byX)) {
      if (stacks.some((s) => s.members.includes(p)) || (list.length && p.box[0] - boxOf(list)[2] > 0.6 * em)) break;
      list.push(p);
      ink = list.flatMap((q) => q.glyphs).filter((h) => h.c.trim()).sort((a, b) => a.origin[0] - b.origin[0]);
      if ((end = bracketEnd(ink, 0)) >= 0) break;
    }
    // (All the ink to the closing bracket, which ends its piece.)
    if (end !== ink.length - 1 || end < 2 || list.some((p) => words(p)?.some((w) => proseWord(w) && !/^[,.;:]/.test(w.text)))) continue;
    const value = expression([{ ...g[0], origin: [g[0].origin[0], base.origin[1]] }, ...ink], base), members = [sign, ...list];
    if (!value || pieces.some((p) => !members.includes(p) && !p.latex && p.glyphs && centre(p.box)[0] > sign.box[0] && centre(p.box)[0] < boxOf(list)[2] &&
        Math.abs(p.base.origin[1] - base.origin[1]) < 0.9 * em)) continue;
    stacks.push({ ids: [...new Set(idsOf(members))], members, box: boxOf(members), base, root: true, text: value.text, latex: value.latex });
  }
  // Ordinary brackets on the row's baseline, the closing one carrying a
  // raised number ((192 + 4 × 16)^1.25, each run a line of its own): a
  // bracketed sum to a power is maths with no relation, and anchors its row.
  for (const close of pieces) {
    const h = !close.latex && close.glyphs?.filter((c) => c.c.trim()), b = h?.length === 1 && h[0].c === ")" ? h[0] : null, em = b?.size;
    if (!b) continue;
    const power = pieces.find((p) => !p.latex && p.glyphs && p.base.size < 0.85 * em && gap(close, p) > -0.1 * em && gap(close, p) < 0.25 * em &&
      b.origin[1] - p.base.origin[1] >= 0.12 * em && b.origin[1] - p.base.origin[1] <= 0.9 * em && /^\d+(?:\.\d+)?$/.test(p.text.trim()));
    const open = power && pieces.filter((p) => !p.latex && p.glyphs && p.box[2] <= close.box[0] && Math.abs(p.base.origin[1] - b.origin[1]) < 0.1 * em &&
      p.glyphs.filter((c) => c.c.trim()).at(-1)?.c === "(").sort(byX).at(-1);
    if (!open || enclosed.has(open)) continue;
    const inside = pieces.filter((p) => p !== open && p !== close && p.box[0] >= open.box[2] - 0.1 * em && p.box[2] <= close.box[0] + 0.1 * em &&
      Math.abs(p.base.origin[1] - b.origin[1]) < 0.3 * em);
    if (inside.length < 3 || inside.some((p) => p.latex || !p.glyphs || !/^[\d.+×÷−–-]+$/.test(compact(p.text))) ||
        !inside.some((p) => /[+×÷−–-]/.test(p.text))) continue;
    open.enclosure = true;
  }
  // A formula set in a sentence as one object may stand up to a quarter em
  // off the sentence's baseline ("Given that √p(qr)⁻²/… = 1/…, find the
  // value"): a line of words at the row's size beside it is in the row.
  const sentence = (p, base) => !p.latex && p.glyphs && Math.abs(p.base.size - base.size) <= base.size * 0.2 &&
    Math.abs(p.base.origin[1] - base.origin[1]) <= base.size * 0.25 &&
    (words(p) ?? []).some((w) => /\p{L}{3}/u.test(w.text) && proseWord(w));
  // An answer line of dots after a formula ("… = ………") is none of its ink.
  const leader = (p) => !p.latex && /^[.\u2026]{8,}$/.test(compact(p.text ?? ""));
  // An exponent that holds a fraction: a stack set at script size on a
  // raised baseline, with the script pieces on that baseline around it (a
  // sign, the brackets), right after a full-size letter, digit or bracket
  // (the −(t/RC) of e^{−(t/RC)}). Every piece must read and the brackets
  // balance; else all stay as they were.
  for (const stack of [...stacks]) {
    if (!stack.latex || !stack.base || !stacks.includes(stack)) continue;
    const size = stack.base.size, line = stack.base.origin[1];
    const level = (p) => !p.latex && p.glyphs && p.base && Math.abs(p.base.size - size) <= 0.15 * size && Math.abs(p.base.origin[1] - line) <= 0.1 * size;
    const group = [stack];
    for (let grown = true; grown; ) {
      grown = false;
      const box = boxOf(group), next = pieces.find((p) => !group.includes(p) && level(p) &&
        ((p.box[0] >= box[2] - 0.2 * size && p.box[0] - box[2] < 0.5 * size) || (p.box[2] <= box[0] + 0.2 * size && box[0] - p.box[2] < 0.5 * size)));
      if (next) { group.push(next); grown = true; }
    }
    group.sort(byX);
    // (Its closing bracket may begin the line that runs on after it, ") up
    // to and including …": it is parted from that line.)
    const bracket = group[0] !== stack && /^[(\[]$/.test(compact(group[0].text ?? "")) && group.at(-1) === stack ? pieces.find((p) => {
      const list = group.includes(p) || p.latex ? [] : p.glyphs?.filter((g) => g.c.trim()) ?? [];
      return list.length > 1 && list[0].c === { "(": ")", "[": "]" }[compact(group[0].text)] && list[1].size > 1.18 * size && Math.abs(list[0].size - size) <= 0.15 * size &&
        Math.abs(list[0].origin[1] - line) <= 0.1 * size && list[0].bbox[0] - stack.box[2] > -0.2 * size && list[0].bbox[0] - stack.box[2] < 0.5 * size;
    }) : null, cut = bracket ? bracket.glyphs.findIndex((g) => g.c.trim()) + 1 : 0;
    const after = bracket && glyphPiece(bracket.ids[0], fromInk(bracket.glyphs.slice(cut)), bracket.base);
    if (bracket) group.push(glyphPiece(bracket.ids[0], bracket.glyphs.slice(0, cut), stack.base));
    const box = boxOf(group), host = pieces.filter((p) => !p.latex && p.glyphs && p.base && !group.includes(p) && size < 0.85 * p.base.size &&
      p.base.origin[1] - line >= 0.12 * p.base.size && p.base.origin[1] - line <= 0.9 * p.base.size &&
      box[0] - p.box[2] > -0.1 * p.base.size && box[0] - p.box[2] < 0.3 * p.base.size).sort((a, b) => b.box[2] - a.box[2])[0];
    const last = host?.glyphs.filter((g) => g.c.trim()).at(-1);
    // (All of it script-sized, on a base no other term holds: the ×⅓t after
    // k/2p, whose "×" is set small, is the row's.)
    const ink = group.flatMap((p) => p.members?.flatMap((m) => m.glyphs ?? []) ?? p.glyphs ?? []).filter((g) => g.c.trim());
    if (!host || stacks.some((s) => s !== stack && s.members.includes(host)) || ink.some((g) => g.size >= 0.85 * host.base.size) || /^[×÷=]/.test(compact(group[0].text ?? ""))) continue;
    if (!last || !/^[\p{L}\d)\]]$/u.test(last.c) || last.size < 0.85 * host.base.size) continue;
    // (The base may end a line of prose, "… series for e": that letter alone
    // is the term, which then stands in its sentence as a root does.)
    const from = host.glyphs.indexOf(last), prose = /^\p{L}$/u.test(last.c) && from > 0 && !host.glyphs[from - 1].c.trim() && (words(host) ?? []).some((w) => /\p{L}{3}/u.test(w.text) && proseWord(w));
    const term = prose ? glyphPiece(host.ids[0], [last], host.base) : host, before = prose ? glyphPiece(host.ids[0], host.glyphs.slice(0, from), host.base) : null;
    const value = prose && last.c === "e" && !isItalic(last) ? { text: "e", latex: "\\mathrm{e}" } : mathPiece(term), parts = group.map((p) => p.latex ? p : expression(p.glyphs, p.base));
    if (!value || parts.some((part) => !part)) continue;
    const inner = glue(parts.map((part) => part.latex)), count = (c) => inner.split(c).length - 1;
    if (count("(") !== count(")") || /[\^_]\{[^{}]*\}$/.test(value.latex)) continue;
    const members = [term, ...group.flatMap((p) => p.latex ? [p, ...(p.members ?? [])] : [p])];
    pieces.splice(0, pieces.length, ...pieces.flatMap((p) => p === host ? [before].filter(Boolean) : p === bracket ? [after] : group.includes(p) ? [] : [p]));
    stacks.splice(stacks.indexOf(stack), 1);
    stacks.push({ ids: [...new Set(idsOf(members))], members, box: boxOf([term, ...group]), base: host.base, exponent: true, ...(prose ? { root: true } : {}),
      text: term.text + "^(" + group.map((p) => p.text).join("") + ")", latex: value.latex + "^{" + inner + "}" });
  }
  // A mapping's arrow that opens its line (the "↦A" between the two vectors of
  // T : (x; y; z; t) ↦ A(x; y; z; t)) is parted from what it maps to.
  for (const p of [...pieces]) {
    const ink = p.latex || !p.glyphs ? [] : p.glyphs.filter((g) => g.c.trim());
    if (ink.length < 2 || ink[0].c !== "↦" || stacks.some((s) => s.members.includes(p))) continue;
    const at = p.glyphs.indexOf(ink[1]);
    pieces.splice(pieces.indexOf(p), 1, glyphPiece(p.ids[0], p.glyphs.slice(0, at), p.base), glyphPiece(p.ids[0], p.glyphs.slice(at), p.base));
  }
  const stacked = new Set(stacks.flatMap((stack) => stack.members));
  const items = [...pieces.filter((p) => !stacked.has(p)), ...stacks].sort(byX);
  for (const anchor of items) {
    if (!available(anchor) || anchor.limit || !(anchor.integral || anchor.bare || anchor.matrix || anchor.vector || anchor.root || anchor.enclosure || /[→⇌∑]/.test(anchor.text) || relations.test(anchor.text) || mapping(anchor))) continue;
    const { base } = anchor, em = base.size, reacting = /[→⇌]/.test(anchor.text);
    // A multiplication or division sign set smaller on the baseline (the
    // 9.5 pt × of "4 × 16" in 12 pt) is in the row.
    const sign = (p) => !p.latex && p.glyphs && Math.abs(p.base.origin[1] - base.origin[1]) <= em * 0.1 && p.base.size >= em * 0.7 && p.base.size < em &&
      /^[×÷]$/.test(compact(p.text));
    // A mapping's arrow may be set larger (14 pt among runs of 11.5 pt).
    const arrow = (p) => mapping(p) && Math.abs(p.base.origin[1] - base.origin[1]) <= em * 0.1 && p.base.size >= em && p.base.size <= em * 1.3;
    const live = items.filter(available), aligned = live.filter((p) => sameRow(base, p.base) || delimiters(p, base) || enlarged(p, base) || sentence(p, base) || sign(p) || arrow(p));
    // Equations set as a system have their relations in one column, each
    // up to three em off its sides ("3x + ay   = 0," over "5x − y   = 0,").
    const system = !anchor.latex && /^[=<>⩽⩾]$/.test(compact(anchor.text)) && items.some((q) => q !== anchor && !q.latex && q.glyphs &&
      compact(q.text) === compact(anchor.text) && Math.abs(q.box[0] - anchor.box[0]) < 0.05 * em &&
      Math.abs(q.base.origin[1] - base.origin[1]) > 0.8 * em && Math.abs(q.base.origin[1] - base.origin[1]) < 2.2 * em);
    // A word alone between two formulas of the row, set off both by wide
    // spaces ("OB = 2i + 5j + 3k   and   OD = 3i + 2k."), is in the row.
    const formulaic = (p) => p.latex || relations.test(p.text ?? "");
    const joiners = aligned.filter((p) => !p.latex && p.glyphs && /^\p{L}{2,5}$/u.test(compact(p.text ?? "")) &&
      aligned.some((q) => formulaic(q) && gap(q, p) >= 0 && gap(q, p) < 1.5 * em) && aligned.some((q) => formulaic(q) && gap(p, q) >= 0 && gap(p, q) < 1.5 * em));
    // (A power on a tall closing bracket stands higher than a script: the
    // 4 − 3x of (1/9)^{4 − 3x}, between the bracket and the "=".)
    const small = live.filter((p) => !p.latex && p.glyphs && p.base.size < 0.85 * em && base.origin[1] - p.base.origin[1] > 0.12 * em),
      topped = continued(small.filter((p) => aligned.some((q) => !q.latex && q.glyphs?.some((g) => /^[)\]]$/.test(g.c) && g.bbox[3] - g.bbox[1] >= 1.5 * em &&
        p.box[0] - g.bbox[2] > -0.2 * em && p.box[0] - g.bbox[2] <= 0.25 * em && p.base.origin[1] > g.bbox[1]))), small, em);
    const reached = reach(anchor, aligned, reacting ? [] : live.filter((p) => scriptOf(p, base) || topped.has(p)), system ? 3 : 0, joiners);
    let row = aligned.filter((p) => reached.has(p));
    const next = aligned[aligned.indexOf(row.at(-1)) + 1];
    if (!reacting) {
      const merged = interleave(row, em);
      // A script joined to its host may stand over the head of the next
      // line (the 1 of (5x − 1)^½ over the 2 that starts "2 − 2 passes"):
      // the two are then one piece, as lines interleaved on the baseline.
      row = interleave(withScripts(merged, live.filter((p) => !row.includes(p)), base, thin), em);
      // Unread ink touching the row (a ∑ sign, a fraction part, a stray
      // script) means part of the formula is missing: leave the row alone.
      // A full-size line a line-space above is the sentence before it; one
      // a line-space below, with no bar over it (a denominator's), the
      // sentence after it.
      const ids = new Set(idsOf(row)), [x0, , x1] = boxOf(row), y = base.origin[1];
      // (A drawn sign joined into a line of the row is in the row by its glyph.)
      const drawnIn = new Set(row.flatMap((p) => p.latex ? [] : p.glyphs ?? []).filter((g) => g.font === "drawn rule"));
      const signs = new Set([...row.flatMap((p) => p.path ? [p.path] : []), ...items.filter((p) => p.path && p.glyphs?.some((g) => drawnIn.has(g))).map((p) => p.path)]);
      // The bar of a fraction the row read has its denominator already.
      const own = new Set(row.flatMap((p) => [p.rule, ...(p.rules ?? []), ...(p.members ?? []).map((m) => m.rule)]));
      const after = (p) => p.base.origin[1] - y >= em &&
        !bars.some((bar) => !own.has(bar) && bar.box[0] < p.box[2] && bar.box[2] > p.box[0] && bar.box[1] > y - em && bar.box[3] < p.box[1] + 0.3 * em);
      // So is a short level stroke drawn over a letter of the row that no
      // reading took (a mean's bar its reader refused: Σ(x − x̄)² must not
      // be written Σ(x − x)²).
      const consumed = new Set([...own].filter(Boolean).map((rule) => rule.seqno));
      // (Any glyph of the row's lines, in a built part too; the ink a path of any kind or an image.)
      const level = [...paths.filter((path) => path.paint !== "endPath" && path.bbox).map((path) => ({ seqno: path.seqno, box: path.bbox })),
        ...images.filter((image) => image.bbox).map((image) => ({ seqno: image.seqno, box: image.visibleBox ?? image.bbox }))]
        .filter(({ box }) => box[3] - box[1] < 0.25 * em && box[2] - box[0] >= 0.2 * em && box[2] - box[0] <= 1.5 * em);
      if (level.length && [...ids].flatMap((id) => raw[id] ?? []).some((g) => /^\p{L}$/u.test(g.c) && !g.radical && g.size >= 0.85 * em && Math.abs(g.origin[1] - y) < 0.1 * em &&
          level.some(({ seqno, box }) => y - (box[1] + box[3]) / 2 >= 0.4 * em && y - (box[1] + box[3]) / 2 <= 1.15 * em &&
            Math.min(box[2], g.bbox[2]) - Math.max(box[0], g.bbox[0]) > 0.5 * Math.min(box[2] - box[0], g.bbox[2] - g.bbox[0]) &&
            !consumed.has(seqno) && overBar.get(g)?.seqno !== seqno && overArrow.get(g)?.seqno !== seqno))) continue;
      // (A small piece higher up beside the row's own tall ink, a power's
      // digits on an enlarged bracket, is unread ink too.)
      const inkRow = row.filter((p) => !p.latex && p.glyphs), top = inkRow.length ? boxOf(inkRow)[1] : y;
      // (The script of a full-size glyph of the line below, the ⁵ of a⁵
      // under the row's b, is that line's: not where the row took what runs
      // on from it, the 1 after its −.)
      const lower = (p) => p.base?.size < 0.85 * em && p.base.origin[1] > y && !items.some((q) => q !== p && q.ids.some((id) => ids.has(id)) && q.base &&
        q.base.size < 0.85 * em && Math.abs(q.base.origin[1] - p.base.origin[1]) < 0.05 * em && gap(p, q) > -0.1 * em && gap(p, q) < 0.2 * em) && items.some((q) => q !== p && !q.latex && q.glyphs && q.base.size >= 0.85 * em &&
        after(q) && scriptOf(p, q.base) && q.base.origin[1] - p.base.origin[1] < 0.7 * (p.base.origin[1] - y) && q.glyphs.some((g) => g.c.trim() &&
          Math.abs(g.origin[1] - q.base.origin[1]) < 0.1 * em && p.box[0] - g.bbox[2] > -0.1 * em && p.box[0] - g.bbox[2] < 0.25 * em));
      if (items.some((p) => available(p) && !p.ids.some((id) => ids.has(id)) && !signs.has(p.path) && !leader(p) &&
          p.box[2] > x0 - em * 0.8 && p.box[0] < x1 + em * 0.8 &&
          (p.box[3] > y - em || (p.base?.size < 0.85 * em && p.box[3] > top + 0.1 * em && p.box[0] > x0 && p.box[0] < x1 + em * 0.3)) && p.box[1] < y + em * 0.3 &&
          !(p.base?.size >= em * 0.85 && (y - p.base.origin[1] >= em || after(p))) && !lower(p)))
        continue;
      // Brackets around a stack (a column vector, a matrix) hold more than
      // the row: a piece centred between them a line above or below.
      const ink = row.flatMap((p) => p.glyphs ?? []).filter((g) => g.c.trim()).sort((a, b) => a.origin[0] - b.origin[0]);
      const inner = ink.flatMap((g, i) => {
        const close = g.c === "(" && ink.slice(i + 1).find((h) => h.c === ")");
        // (A sentence's "(see diagram)" holds words, no stack.)
        const held = close ? ink.slice(i + 1, ink.indexOf(close)) : [];
        return close && !/[a-z]{4}/.test(held.map((h) => (isItalic(h) ? " " : h.c)).join("")) ? [[g.bbox[2], close.bbox[0]]] : [];
      });
      // (Not the "( )" of a line set the same way, g(x) = … under f(x) = ….)
      if (items.some((p) => available(p) && !p.ids.some((id) => ids.has(id)) && p.glyphs &&
          Math.abs(p.base.origin[1] - y) >= 0.8 * em && Math.abs(p.base.origin[1] - y) <= 1.8 * em &&
          !["(", ")"].every((c) => p.glyphs.some((g) => g.c === c)) &&
          // (A line of words wider than the brackets is a sentence below them.)
          !((words(p) ?? []).some((w) => /\p{L}{3}/u.test(w.text) && proseWord(w)) && inner.every(([a, b]) => p.box[0] < a && p.box[2] > b)) &&
          inner.some(([a, b]) => centre(p.box)[0] > a && centre(p.box)[0] < b))) continue;
    }
    // An integral sign no integral took is part of the formula left unread.
    if (row.some((p) => !p.latex && p.glyphs?.some((g) => g.c === "∫"))) continue;
    // A row may hold several formulas ("r = … and r = … respectively"). A
    // vector term is tried alone when the formula at the row's relation is
    // refused (a prose "p = 3" before "the direction of BA").
    // (A formula that opens a bracket another closes, the two halves of a
    // coordinate pair: the bracket is the sentence's, before or after it.)
    const closing = (text) => ")" + (/^(?:[,.;:)\s]|$)/.test(text) ? "" : " ") + text;
    const paired = (value) => {
      if (!value || /[[\]]/.test(value.latex)) return value;
      const count = (text, c) => text.split(c).length - 1, open = count(value.latex, "("), close = count(value.latex, ")");
      if (open === close) return value;
      // (A point's name before its coordinates, "B (π/4, 7)": the name and
      // the bracket are the sentence's, the first coordinate the formula.)
      const point = open === close + 1 && typeof value.prefix === "string" && typeof value.suffix === "string" && /^,[^()]*\)/.test(value.suffix.trim()) ? /^([A-Z])\((?=\\frac)/.exec(value.latex) : null;
      if (point && value.terms?.length > 1 && !value.terms[0].latex) return { ...value, terms: value.terms.slice(1), box: union(value.terms.slice(1).map((t) => t.box)), named: value.terms[0].glyphs?.find((g) => g.c === point[1]), latex: value.latex.slice(2), text: value.text.replace(/^[A-Z]\s*\(/, ""), prefix: (value.prefix ? value.prefix + " " : "") + point[1] + " (" };
      if (open === close + 1 && value.latex.startsWith("(") && typeof value.prefix === "string") return { ...value, latex: value.latex.slice(1), text: value.text.replace(/^\(/, ""), prefix: value.prefix + " (" };
      if (close === open + 1 && value.latex.endsWith(")") && typeof value.suffix === "string") return { ...value, latex: value.latex.slice(0, -1), text: value.text.replace(/\)$/, ""), suffix: closing(value.suffix), closes: true };
      return value;
    };
    const segments = [];
    if (/[→⇌]/.test(anchor.text)) {
      const value = reaction(row, next);
      if (value) segments.push({ ...value, prefix: "", suffix: "" });
    } else
      for (let rest = row, value; rest.some((p) => p.integral || p.bare || p.matrix || p.vector || p.root || p.enclosure || /∑/.test(p.text) || relations.test(p.text) || mapping(p)) && (value = paired(algebra(rest) ?? (rest.some((p) => p.vector || p.matrix) ? algebra(rest, true) : null))); rest = value.rest)
        // (Only the last formula's suffix is written: a bracket the one
        // before gave back leads this one's prose.)
        segments.push(segments.at(-1)?.closes && typeof value.prefix === "string" ? { ...value, prefix: closing(value.prefix) } : value);
    // A statement to complete, a fraction and "=" before an answer line
    // ("(stem² − units²)/(stem + units) = ………"): the fraction is the
    // formula, its "=" the text after it.
    // (The fraction may be part of more, "ln(V/V₀) =", and the answer line's
    // dots may run on from the "=" in its line.)
    const last = row.at(-1), closes = !last?.latex && /^=(?:[.\u2026]{8,}(?:\[\d+\])?)?$/.test(compact(last?.text ?? "")), head = row.slice(0, -1);
    if (!segments.length && closes && head.some((p) => p.rule && p.latex?.startsWith("\\frac")) &&
        (compact(last.text) !== "=" || items.some((p) => leader(p) && gap(last, p) > -0.1 * em && gap(last, p) < 2 * em && Math.abs(p.base.origin[1] - base.origin[1]) < em))) {
      const value = algebra(head.map((p) => p.rule ? { ...p, bare: true } : p));
      if (value && (head.length === 1 || !value.suffix)) segments.push({ ...value, suffix: last.text.trim() });
    }
    // An equation in words, "rate of cooling = (decrease in temperature)/(time
    // taken).": the fraction of words is the formula, the words before it and
    // their "=" the text.
    const ratio = segments.length ? -1 : row.findIndex((p) => p.rule && /^\\frac\{\\text\{[^{}]*\}(?:\\,\(\\pu\{[^{}]*\}\))?\}\{\\text\{[^{}]*\}(?:\\,\(\\pu\{[^{}]*\}\))?\}$/.test(p.latex ?? ""));
    if (ratio > 0 && row.every((p, i) => i === ratio || !p.latex) && row.filter((p) => /=/.test(p.text)).length === 1 &&
        /^\[?[\p{L}\s‑-]+=$/u.test(row.slice(0, ratio).map((p) => p.text.trim()).join(" ")) && /^\]?[.,;]?$/.test(row.slice(ratio + 1).map((p) => p.text.trim()).join(""))) {
      const value = algebra([{ ...row[ratio], bare: true }]);
      if (value) segments.push({ ...value, prefix: row.slice(0, ratio).map((p) => p.text.trim()).join(" ").replace(/^\[ /, "["), suffix: row.slice(ratio + 1).map((p) => p.text.trim()).join("") });
    }
    if (!segments.length) continue;
    const ids = [...new Set(idsOf(row))];
    // Only the row's first line may carry a label, which leads the display.
    const labelled = ids.filter((id) => labels.has(id));
    // (A piece of another line may stand between the label and its line's
    // text: the 5 of "(b)  sin" before "sin". The label is left of it all.)
    if (labelled.length > 1 || (labelled.length && labelled[0] !== row[0].ids[0] &&
        !labels.get(labelled[0]).glyphs.every((g) => g.bbox[2] <= row[0].box[0] + 0.1 * em))) continue;
    const label = labels.get(labelled[0]), box = union([boxOf(row), ...(label?.glyphs ?? []).map((g) => g.bbox)]);
    // A line is claimed only when the row holds all its ink (every run).
    const held = new Set(row.flatMap((p) => [...(p.glyphs ?? []), ...(p.shadow ?? []),
      ...(p.members ?? []).flatMap((m) => [...(m.glyphs ?? []), ...(m.shadow ?? [])])]));
    for (const g of label?.glyphs ?? []) held.add(g);
    // Prose keeps its words as plain text, where a letter script (the ⁿ of
    // kⁿ) cannot be written: such a row stays with the text route.
    const owned = new Set(segments.flatMap((value) => (value.terms ?? []).flatMap((t) =>
      [...(t.glyphs ?? []), ...(t.members ?? []).flatMap((m) => m.glyphs ?? [])])));
    // A word of the prose that carries one and reads as an expression (the
    // "ln(keᵃ)" of "in the form ln(keᵃ) where") is a formula of its own,
    // written where its word stands.
    const loose = (p, g) => !owned.has(g) && /[A-Za-z]/.test(g.c) && g.size < p.base.size * 0.85 &&
      Math.abs(g.origin[1] - p.base.origin[1]) >= p.base.size * 0.12;
    const worded = [];
    for (const p of reacting ? [] : row) {
      if (p.latex || !p.glyphs?.some((g) => loose(p, g))) continue;
      for (const w of words(p) ?? []) {
        // (Where the piece's base is a tall bracket's, the "(" of "log_p (",
        // the word is read on its own largest glyph.)
        const full = w.glyphs.filter((g) => g.c.trim()).reduce((a, b) => (b.size > a.size ? b : a), { size: 0 }),
          tall = p.glyphs.filter((g) => g.c.trim()).reduce((a, b) => (b.size > a.size ? b : a), { size: 0, c: "" }),
          own = full.size && /^[()[\]]$/.test(tall.c) && full.size < 0.85 * tall.size ? { ...p.base, size: full.size, origin: full.origin, bbox: full.bbox } : p.base;
        const value = w.glyphs.some((g) => loose(p, g)) && segments.some((v) => (v.prefix + " " + v.suffix).includes(w.text)) ? expression(w.glyphs, own) : null;
        if (!value) continue;
        worded.push({ text: w.text, latex: value.latex, box: w.box, members: [] });
        for (const g of w.glyphs) owned.add(g);
      }
    }
    // (The italic name of a point before its coordinates is a variable.)
    for (const { named } of segments) if (named && isItalic(named)) worded.push({ text: named.c, latex: named.c, box: named.bbox, members: [] });
    if (!reacting && row.some((p) => p.glyphs?.some((g) => loose(p, g)))) continue;
    // (A dot of the answer line after the formula, set in the row's line,
    // is the answer line's.)
    const leading = (g) => g.c === "." && items.some((p) => leader(p) && Math.abs(p.base.origin[1] - g.origin[1]) < 0.1 * em &&
      g.bbox[0] > p.box[0] - 0.5 * em && g.bbox[2] < p.box[2] + 0.5 * em);
    if (ids.some((id) => (raw[id] ?? []).some((g) => g.c.trim() && !held.has(g) && !leading(g)))) continue;
    // A case fraction outside the formulas would be written as two scripts:
    // the row stays with the text route, which joins it as \frac.
    if (!reacting && caseFractions(row.flatMap((p) => p.members ? [] : p.glyphs ?? []), base)
      .some((f) => [...f.over, ...f.under].some((g) => !owned.has(g)))) continue;
    // Drawn ink in a formula that nothing read (an arrow over OR, a minus
    // drawn as a rule) would be lost: the row stays with the text route.
    const read = new Set([...row.flatMap((p) => [p.rule?.seqno, ...(p.rules ?? []).map((r) => r.seqno), ...(p.members ?? []).map((m) => m.rule?.seqno)]),
      ...[...held].flatMap((g) => g.paints ?? []), ...[...owned].flatMap((g) => [overArrow.get(g)?.seqno ?? [], overBar.get(g)?.seqno ?? []].flat())]);
    const spans = segments.map((value) => value.box).filter(Boolean), y = base.origin[1];
    // The bar of a case fraction read from its digits (the ⅓ of q^⅓: small
    // digits the formula owns, over and under a short level rule) is read.
    const caseBar = ({ bbox: [x0, y0, x1, y1] }) => y1 - y0 < 1 && x1 - x0 < em &&
      [true, false].every((over) => [...owned].some((g) => /^\d$/.test(g.c) && g.size < 0.85 * em &&
        (g.bbox[0] + g.bbox[2]) / 2 > x0 - 0.1 * em && (g.bbox[0] + g.bbox[2]) / 2 < x1 + 0.1 * em &&
        (over ? g.origin[1] <= y1 && y0 - g.origin[1] < 0.5 * g.size : g.origin[1] > y1 && g.origin[1] - y1 < 1.2 * g.size)));
    // The rule over a printed radical's radicand runs on from the top of
    // its sign (the bar of "√3" in a font whose sign has none).
    const signs = [...owned].filter((g) => g.c === "√" && g.font !== "drawn outline");
    const vinculum = ({ bbox: [x0, y0, , y1] }) => y1 - y0 < 1 && signs.some((g) => Math.abs(x0 - g.bbox[2]) < 0.2 * em && (Math.abs(y0 - g.bbox[1]) < 0.25 * em || g.extent != null));
    if (!reacting && drawn.some((path) => !read.has(path.seqno) && !modulus.has(path) && !bars.some((b) => b.seqno === path.seqno && read.has(b.seqno)) && !caseBar(path) && !vinculum(path) &&
        path.bbox[2] - path.bbox[0] < 3 * em && path.bbox[3] - path.bbox[1] < 1.2 * em &&
        path.bbox[3] > y - 1.1 * em && path.bbox[1] < y + 0.35 * em &&
        spans.some((b) => path.bbox[0] < b[2] && path.bbox[2] > b[0]))) continue;
    // A bar the row did not read, set just under or over its ink, with ink
    // the row does not hold centred on its other side, is the main bar of a
    // larger fraction ((−½ − ⅜)/(−½ + ⅜)): the row is one part of it.
    const readRules = new Set(row.flatMap((p) => [p.rule, ...(p.rules ?? []), ...(p.members ?? []).map((m) => m.rule)]).filter(Boolean));
    // (A bar some other fraction was read from, the ¾ of the sentence's
    // next line, has its parts: it is no larger fraction's.)
    const builtRules = new Set(stacks.flatMap((s) => [s.rule, ...(s.rules ?? []), ...(s.members ?? []).map((m) => m.rule)]).filter(Boolean));
    const unread = [...bars.filter((bar) => !readRules.has(bar) && !builtRules.has(bar)),
      ...images.filter((image) => image.kind !== "clipImageMask" && image.bbox && !read.has(image.seqno)).map((image) => ({ box: image.visibleBox ?? image.bbox }))]
      .filter(({ box }) => box[3] - box[1] <= 2 && box[2] - box[0] >= 4);
    if (!reacting && unread.some((bar) => {
      const [left, top, right, bottom] = bar.box, at = (top + bottom) / 2, middle = (left + right) / 2;
      const above = at - y > 0 && at - y <= 1.0 * em, below = y - at >= 0.4 * em && y - at <= 1.6 * em;
      if (!above && !below) return false;
      const over = [...held].filter((g) => g.c.trim() && (g.bbox[0] + g.bbox[2]) / 2 > left && (g.bbox[0] + g.bbox[2]) / 2 < right);
      const other = pieces.filter((p) => !p.ids.some((id) => ids.includes(id)) && p.glyphs &&
        p.box[0] >= left - 0.2 * em && p.box[2] <= right + 0.2 * em &&
        (above ? p.base.origin[1] > at && p.base.origin[1] - at <= 1.6 * em && p.box[1] >= at - 0.1 * em
          : p.base.origin[1] < at && at - p.base.origin[1] <= 1.0 * em && p.box[3] <= at + 0.1 * em));
      return over.length && other.length &&
        Math.abs(centre(boxOf(other))[0] - middle) < 0.5 * em &&
        Math.abs((Math.min(...over.map((g) => g.bbox[0])) + Math.max(...over.map((g) => g.bbox[2]))) / 2 - middle) < 0.5 * em;
    })) continue;
    // A tall thin upright drawn against a formula (the bars of a modulus
    // around a fraction) that nothing read would be lost likewise.
    if (!reacting && drawn.some((path) => !read.has(path.seqno) && !modulus.has(path) &&
        path.bbox[2] - path.bbox[0] <= 0.15 * em && path.bbox[3] - path.bbox[1] >= 0.8 * em &&
        spans.some((b) => path.bbox[0] < b[2] + 0.3 * em && path.bbox[2] > b[0] - 0.3 * em &&
          path.bbox[1] < (b[1] + b[3]) / 2 && path.bbox[3] > (b[1] + b[3]) / 2))) continue;
    for (const id of ids) used.add(id);
    for (const p of row) if (p.path) drawnUsed.add(p.path);
    const join = (text, next) => !text || !next ? text + next : text + (/^[,.;:)\]]/.test(next) ? "" : " ") + next;
    let text = label?.text ?? "";
    // Prose around the formulas keeps the quantities ("480 N", "5%") the
    // text route would have marked; their glyphs are found in the row's.
    const glyphs = [...held].filter((g) => g.c.trim()).sort((a, b) => a.origin[0] - b.origin[0]), quantities = [];
    const prose = (value) => {
      if (!value) return;
      text = join(text, value);
      const at = Array.from(text).length - Array.from(value).length;
      for (const span of inlineQuantities(value, glyphs))
        quantities.push({ ...span, start: span.start + at, end: span.end + at, source_paths: [] });
    };
    const formulas = segments.map((value) => {
      prose(value.prefix);
      text += text && !text.endsWith(" (") ? " " : "";
      const start = Array.from(text).length;
      text += value.text;
      return {
        start, end: start + Array.from(value.text).length, latex: value.latex,
        box: value.box ?? box, font_family: base.font, font_size: em, bounds_evidence: "glyph_boxes",
        // A fraction's parts may hold drawn ink of their own (a modulus, a
        // mean's bar, the rules of a root's fractions).
        source_paths: [...(value.terms ?? row).flatMap(({ rule, rules, glyphs, members }) => rule
          ? [...[rule, ...(rules ?? [])].map((r) => ({ seqno: r.seqno, role: "rule", box: r.ink })),
              ...(members ?? []).flatMap((m) => m.glyphs ?? []).flatMap((g) => [
                ...(g.paints ?? []).map((seqno) => ({ seqno, role: "glyph", box: g.bbox })),
                ...[overArrow.get(g), overBar.get(g)].filter(Boolean).map((p) => ({ seqno: p.seqno, role: "rule", box: p.bbox ?? p.box }))])]
          : [...(glyphs ?? []).flatMap((g) =>
              (g.paints ?? []).map((seqno) => ({ seqno, role: "glyph", box: g.bbox }))),
            // An integral's limits may hold fractions with bars of their own.
            ...(members ?? []).flatMap((m) => m.rule ? [{ seqno: m.rule.seqno, role: "rule", box: m.rule.ink }] : [])]),
          ...[...new Set((value.terms ?? []).flatMap((t) => (t.glyphs ?? []).flatMap((g) => overArrow.get(g) ?? [])))]
            .map((path) => ({ seqno: path.seqno, role: "rule", box: path.bbox })),
          ...[...new Set((value.terms ?? []).flatMap((t) => (t.glyphs ?? []).flatMap((g) => overBar.get(g) ?? [])))]
            .map((bar) => ({ seqno: bar.seqno, role: "rule", box: bar.box }))],
      };
    });
    prose(segments.at(-1).suffix);
    // A fraction or sum read in the prose (dy/dx in "Find dy/dx when x = 0")
    // is a formula of its own, found in order where its text was written.
    const inFormula = new Set(segments.flatMap((value) => value.terms ?? []));
    let from = 0;
    for (const stack of [...row.filter((p) => p.latex && p.members && !inFormula.has(p)), ...worded].sort(byX)) {
      const chars = Array.from(text), needle = Array.from(stack.text);
      let at = -1;
      for (let i = from; i + needle.length <= chars.length && at < 0; i++)
        if (needle.every((c, k) => chars[i + k] === c) && !formulas.some((f) => i < f.end && i + needle.length > f.start)) at = i;
      if (at < 0) continue;
      from = at + needle.length;
      // A variable set right against a fraction (the V of "is ½V when", a
      // piece of its own: one or two italic or Greek letters) is its factor.
      // So is a product that begins the next piece (the "πr³" of "⅔πr³.]"):
      // italic or Greek letters with their scripts, no word of prose.
      const factor = stack.rule ? row[row.indexOf(stack) + 1] : null,
        word = factor && !factor.latex && factor.glyphs && !inFormula.has(factor) && gap(stack, factor) > -0.1 * em && gap(stack, factor) < 0.3 * em ? (words(factor) ?? [])[0] : null;
      const symbol = (g) => /^[A-Za-z\u03b1-\u03c9]$/u.test(g.c) && (isItalic(g) || /[\u03b1-\u03c9]/u.test(g.c));
      // (Punctuation closing the word stays outside.)
      let closing = 0;
      while (word && closing < word.glyphs.length - 1 && /^[.,;:)\]]$/.test(word.glyphs.at(-1 - closing).c)) closing++;
      const letters = word ? word.glyphs.slice(0, word.glyphs.length - closing) : [], lettered = word ? Array.from(word.text).slice(0, Array.from(word.text).length - closing).join("") : "";
      const product = word && !proseWord(word) && letters.length <= 6 && symbol(letters[0]) && letters[0].size >= 0.85 * em &&
        Math.abs(letters[0].origin[1] - base.origin[1]) <= 0.1 * em && Array.from(word.text).length === word.glyphs.length &&
        letters.every((g) => symbol(g) || (/^[\d+\-−–]$/.test(g.c) && g.size < 0.85 * em));
      const tail = product ? [" " + lettered, lettered].map((t) => Array.from(t)).find((t) => t.every((c, k) => chars[from + k] === c)) : null;
      const value = tail && !formulas.some((f) => from < f.end && from + tail.length > f.start) ? expression(letters, factor.base) : null;
      if (value) from += tail.length;
      quantities.push({
        start: at, end: from, latex: glue([stack.latex, ...(value ? [value.latex] : [])]), box: value ? union([stack.box, ...letters.map((g) => g.bbox)]) : stack.box, font_family: base.font, font_size: em, bounds_evidence: "glyph_boxes",
        source_paths: stack.rule ? [{ seqno: stack.rule.seqno, role: "rule", box: stack.rule.ink }] : [],
      });
    }
    formulas.push(...quantities);
    formulas.sort((a, b) => a.start - b.start);
    // A logarithm with its base, then a bracket of the sentence that holds
    // one formula alone, is one formula: its argument ("log_p (1/X),").
    for (let i = 0; i + 1 < formulas.length; i++) {
      const [head, held] = [formulas[i], formulas[i + 1]], chars = Array.from(text);
      // (A fraction and the unit printed after it are one quantity: "a
      // constant rate of 1/π cm s⁻¹".)
      if (/^\\frac\{[^{}]*\}\{[^{}]*\}$/.test(head.latex) && /^\\pu\{[^\d{}+-][^{}]*\}$/.test(held.latex) && chars.slice(head.end, held.start).join("") === " ") {
        formulas.splice(i, 2, { ...head, end: held.end, latex: head.latex + "\\," + held.latex, box: union([head.box, held.box].filter(Boolean)),
          source_paths: [...(head.source_paths ?? []), ...(held.source_paths ?? [])] });
        continue;
      }
      if (!/\\log _\{[^{}]*\}$/.test(head.latex) || !/^\s*\($/.test(chars.slice(head.end, held.start).join("")) || chars[held.end] !== ")") continue;
      formulas.splice(i, 2, { ...head, end: held.end + 1, latex: head.latex + "(" + held.latex + ")", box: union([head.box, held.box]),
        source_paths: [...(head.source_paths ?? []), ...(held.source_paths ?? [])] });
    }
    // A formula that fills its line and ends the sentence begun on the line
    // above (that line starting at the same edge a line-space up, and not
    // ending its own sentence: "… is such that |v| = 2|u| and" / "arg v =
    // arg u + ⅓π.") is the sentence's, not a display: the full stop is text.
    if (formulas.length === 1 && !formulas[0].start && formulas[0].end === Array.from(text).length && /[^.]\.$/.test(text) && formulas[0].latex.endsWith(".")) {
      const [left] = boxOf(row), above = pieces.filter((p) => !p.ids.some((id) => ids.includes(id)) && p.glyphs && !p.latex &&
        Math.abs(p.base.size - em) <= 0.2 * em && base.origin[1] - p.base.origin[1] >= 0.9 * em && base.origin[1] - p.base.origin[1] <= 1.6 * em).sort(byX);
      if (above.length && Math.abs(above[0].box[0] - left) < 0.5 * em && (words(above[0]) ?? []).some((w) => /\p{L}{3}/u.test(w.text) && proseWord(w)) &&
          !/[.:?!]$/.test(above.at(-1).text.trim()))
        formulas[0] = { ...formulas[0], end: formulas[0].end - 1, latex: formulas[0].latex.slice(0, -1) };
    }
    // The block's own box leaves out a question or part label, as a text
    // block's does, so a wrapped paragraph's next line still joins it.
    displays.push({ ids, box, textBox: boxOf(row), base, text, formulas });
  }
  return displays;
}
