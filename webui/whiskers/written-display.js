// A MuPDF line is a run of nearby text, not necessarily a mathematical row.
// Build a display only around a confirmed operator. Keep the source lines
// intact and fall back to ordinary layout unless the entire row can be read.
import { centre, gridRuleTest, union, within } from "./geometry.js";
import { rules } from "./written-math.js";
import { scriptText, subscript, superscript, operatorLatex, mathFunctions, functionLatex } from "./scripts.js";
import { chemicalSpans } from "./chemistry.js";
import { quantitySpans } from "./quantities.js";
import { greekLatex } from "./greek.js";

const compact = (value) => value.replace(/\s/g, "");
const functionNames = new RegExp(mathFunctions.join("|"), "g");
const byX = (a, b) => a.box[0] - b.box[0];
const idsOf = (pieces) => pieces.flatMap((piece) => piece.ids);
const boxOf = (pieces) => union(pieces.map((piece) => piece.box));
const gap = (a, b) => b.box[0] - a.box[2];
const sameRow = (a, b) =>
  Math.abs(a.origin[1] - b.origin[1]) <= a.size * 0.18 &&
  Math.abs(a.size - b.size) <= a.size * 0.2;

// Sort glyphs, not spans: a separately drawn delimiter may sit in the
// whitespace *inside* a span. Consecutive scripts can also change fonts.
// Upright function names (sin, cosh, sech) are operators, not letters.
function expression(glyphs, base) {
  const ink = glyphs.filter((g) => g.c.trim()).sort((a, b) => a.origin[0] - b.origin[0]);
  const adjacent = (a, b) => (b.bbox[0] - a.bbox[2]) / base.size <= 0.12 &&
    Math.abs(a.origin[1] - b.origin[1]) <= base.size * 0.1 && /^[a-z]$/.test(a.c) && /^[a-z]$/.test(b.c);
  const names = new Map();
  for (let i = 0; i < ink.length; i++) {
    if (!/^[a-z]$/.test(ink[i].c) || (i && adjacent(ink[i - 1], ink[i]))) continue;
    let word = ink[i].c;
    for (let j = i + 1; j < ink.length && adjacent(ink[j - 1], ink[j]); j++) word += ink[j].c;
    // A letter set against a function name ("i sin θ") is the letter, then the name.
    const at = mathFunctions.some((f) => word.startsWith(f)) ? i : mathFunctions.includes(word.slice(1)) ? i + 1 : -1;
    const name = at < 0 ? null : mathFunctions.find((f) => word.slice(at - i).startsWith(f));
    if (name && !ink.slice(at, at + name.length).some((g) => /italic|oblique/i.test(g.font ?? ""))) names.set(at, name);
  }
  let text = "", latex = "", previous = null, script = "";
  for (let i = 0; i < ink.length; i++) {
    const g = ink[i];
    const shift = (g.origin[1] - base.origin[1]) / base.size,
      distance = previous ? (g.bbox[0] - previous.bbox[2]) / base.size : 0;
    const c = g.c.replace(/[–−]/g, "-"),
      op = g.size < base.size * 0.85 && Math.abs(shift) >= 0.12 ? shift > 0 ? "_" : "^" : "";
    // A script on a tall bracket, (x² + y²)², sits higher than on a letter.
    const reach = op && (previous?.c === ")" || (script && script === op)) ? 0.9 : 0.7;
    if (!/^[A-Za-z\u0391-\u03a9\u03b1-\u03c9\u03d1\u03d5\u03f5∆0-9().=+×÷/−–-]$/u.test(g.c) ||
        distance < -0.18 || distance > 0.7 || Math.abs(shift) > reach) return null;
    if (!op && Math.abs(shift) > 0.18) return null;
    if (op !== script) {
      if (script) latex += "}";
      if (op) {
        if (!previous || distance > 0.25 || !/[\p{L}\d)]/u.test(previous.c)) return null;
        latex += op + "{";
      }
      script = op;
    }
    const name = names.get(i);
    if (name) {
      text += op ? Array.from(name, op === "_" ? subscript : superscript).join("") : name;
      latex += functionLatex(name);
      previous = ink[i + name.length - 1];
      i += name.length - 1;
      continue;
    }
    text += op ? (op === "_" ? subscript : superscript)(c) : g.c;
    latex += operatorLatex(c).replace(/[Δ∆]/g, "\\Delta ").replace(/δ/g, "\\delta ");
    previous = g;
  }
  // Other Greek letters (θ, now read from MathMagic) become commands here.
  return text ? { text, latex: greekLatex(latex + (script ? "}" : "")) } : null;
}

// Both sides must be centred on the same thin rule, and the wider must
// fill it. Judge the baseline of each side independently of small scripts.
function fraction(rule, pieces, base) {
  const [left, y, right] = rule.box, em = base.size, width = right - left;
  const sides = [[], []];
  for (const piece of pieces) {
    const x = centre(piece.box)[0], dy = (piece.base.origin[1] - y) / em;
    if (x < left || x > right || Math.abs(dy) > 1.4) continue;
    if (piece.box[0] < left - em * 0.2 || piece.box[2] > right + em * 0.2) return null;
    sides[dy < 0 ? 0 : 1].push(piece);
  }
  const terms = [];
  for (const [index, side] of sides.entries()) {
    if (!side.length) return null;
    const box = boxOf(side), normal = side.reduce((a, b) => a.base.size >= b.base.size ? a : b).base;
    // A script near the rule is not a second full-size row.
    if ((index ? normal.origin[1] - y < 0.5 * em : y - normal.origin[1] < 0.2 * em) ||
        Math.abs(centre(box)[0] - (left + right) / 2) > em * 0.25 ||
        Math.abs(normal.size - em) > em * 0.25) return null;
    const term = expression(side.flatMap((p) => p.glyphs), normal);
    if (!term || !/[A-Za-z0-9]/.test(term.text)) return null;
    terms.push(term);
  }
  const all = sides.flat(), box = boxOf(all);
  if (box[2] - box[0] < width - em * 0.6) return null;
  return {
    ids: idsOf(all), members: all, box: union([box, rule.ink]), base, rule,
    text: terms[0].text + "/" + terms[1].text,
    latex: "\\frac{" + terms[0].latex + "}{" + terms[1].latex + "}",
  };
}

// Limits above and below a large operator belong on the neighbouring
// baseline, not in the preceding question or part.
function summation(sign, pieces) {
  const em = sign.base.size, x = centre(sign.box)[0], y = sign.base.origin[1];
  const limits = pieces.filter((p) => p.base.size < 0.7 * em &&
    Math.abs(centre(p.box)[0] - x) < 0.2 * em &&
    Math.abs(p.base.origin[1] - y) < 1.2 * em);
  if (limits.length !== 2) return null;
  const [top, bottom] = limits.sort((a, b) => a.base.origin[1] - b.base.origin[1]);
  if (top.base.origin[1] >= y || bottom.base.origin[1] <= y ||
      !limits.every((p) => /^[A-Za-z0-9=+−-]+$/.test(p.text))) return null;
  const neighbour = pieces.find((p) => {
    const space = Math.max(gap(p, sign), gap(sign, p));
    return space >= 0 && space < 0.5 * em && Math.abs(p.base.origin[1] - y) < em * 0.3;
  });
  if (!neighbour) return null;
  const all = [sign, top, bottom];
  return {
    ids: idsOf(all), members: all, box: boxOf(all), base: neighbour.base,
    text: "∑_{" + bottom.text + "}^{" + top.text + "}",
    latex: "\\sum_{" + operatorLatex(bottom.text) + "}^{" + operatorLatex(top.text) + "}",
  };
}

function mathPiece(piece, afterNumber = true) {
  if (piece.latex) return piece;
  const { text, glyphs, base } = piece;
  const unit = quantitySpans(text).at(-1);
  // A bare unit follows a number ("5.0", "Ω"); after a variable "A²" is a matrix.
  if (unit && unit[1] === Array.from(text).length && (afterNumber || /\d/.test(text)) &&
      !/italic|oblique/i.test(glyphs.at(-1)?.font ?? "")) {
    const head = Array.from(text).slice(0, unit[0]).join("");
    if (!head) return { text, latex: unit[2] };
    if (/=\s*$/.test(head)) {
      const value = expression(glyphs.filter((g) => g.c.trim()).slice(0, compact(head).length), base);
      if (value) return { text, latex: value.latex + unit[2] };
    }
  }
  if (/[a-zA-Z]{3}/.test(text.replace(functionNames, "")) || /\.{2}/.test(text)) return null;
  return expression(glyphs, base);
}

// A piece's words with their glyphs (its text and its ink correspond one to
// one), or null when they do not.
function words(piece) {
  const ink = piece.glyphs?.filter((g) => g.c.trim()) ?? [], list = piece.text.match(/\S+/g) ?? [];
  if (Array.from(list.join("")).length !== ink.length) return null;
  let k = 0;
  return list.map((text) => {
    const glyphs = ink.slice(k, k += Array.from(text).length);
    return { text, glyphs, box: union(glyphs.map((g) => g.bbox)) };
  });
}
// A word of prose: a two-letter English word ("is", "of"; "xy" and "dx" are
// products), or three or more letters not printed in italic (an unnamed
// merged font counts as upright) and not a function name; or punctuation
// that ends a formula.
const shortWords = new Set(["am", "an", "as", "at", "be", "by", "do", "if", "in", "is", "it", "no", "of", "on", "or", "so", "to", "up", "we"]);
const proseWord = ({ text, glyphs }) => {
  if (/^[,.;:]/.test(text)) return true;
  const letters = text.replace(/[^A-Za-z]/g, "");
  if (letters.length === 2) return shortWords.has(letters.toLowerCase());
  return letters.length >= 3 && !mathFunctions.includes(letters) && !mathFunctions.includes(letters.slice(1)) &&
    !glyphs.filter((g) => /[A-Za-z]/.test(g.c)).every((g) => /italic|oblique/i.test(g.font ?? ""));
};
const piecePart = (piece, list) => ({
  ...piece, glyphs: list.flatMap((w) => w.glyphs), text: list.map((w) => w.text).join(" "),
  box: union(list.map((w) => w.box)),
});

// The formula is the stretch of mathematical pieces around the anchor (an
// equals sign or a sum); prose before and after stays in the block as text.
// An equation editor sets each part of a formula apart, so prose is only
// split from a formula of two or more pieces. `rest` is what follows the
// formula, where the row may hold another.
function algebra(row) {
  let anchor = row.findIndex((p) => p.latex?.startsWith("\\sum") || /=/.test(p.text));
  if (anchor < 0) return null;
  // An anchor line may hold prose too ("Let Sₙ =", "= and"): split it there.
  const own = row[anchor].latex ? null : words(row[anchor]);
  if (own?.some(proseWord)) {
    const at = own.findIndex((w) => /[=∑]/.test(w.text));
    if (at < 0 || proseWord(own[at])) return null;
    let a = at, b = at;
    while (a > 0 && !proseWord(own[a - 1])) a--;
    while (b + 1 < own.length && !proseWord(own[b + 1])) b++;
    const split = [own.slice(0, a), own.slice(a, b + 1), own.slice(b + 1)].filter((list) => list.length)
      .map((list) => piecePart(row[anchor], list));
    row = [...row.slice(0, anchor), ...split, ...row.slice(anchor + 1)];
    anchor += a > 0 ? 1 : 0;
  }
  const sum = row.findIndex((p) => p.latex?.startsWith("\\sum"));
  const maths = (piece) => {
    const value = mathPiece(piece);
    return value && !(words(piece) ?? []).some(proseWord) ? value : null;
  };
  let lo = anchor, hi = anchor;
  while (lo > 0 && maths(row[lo - 1])) lo--;
  while (hi + 1 < row.length && maths(row[hi + 1])) hi++;
  const terms = row.slice(lo, hi + 1), context = [...row.slice(0, lo), ...row.slice(hi + 1)].map((p) => p.box);
  let prefix = row.slice(0, lo).map((p) => p.text), rest = row.slice(hi + 1);
  // The pieces either side may hold the formula's first or last words.
  if (lo > 0) {
    const list = words(row[lo - 1]);
    let cut = list?.length ?? 0;
    while (cut > 0 && !proseWord(list[cut - 1])) cut--;
    if (list && cut < list.length) {
      terms.unshift(piecePart(row[lo - 1], list.slice(cut)));
      prefix = row.slice(0, lo - 1).map((p) => p.text).concat(list.slice(0, cut).map((w) => w.text));
      context.splice(lo - 1, 1, ...list.slice(0, cut).map((w) => w.box));
    }
  }
  if (hi + 1 < row.length) {
    const list = words(row[hi + 1]);
    let cut = 0;
    while (list && cut < list.length && !proseWord(list[cut])) cut++;
    if (cut) {
      terms.push(piecePart(row[hi + 1], list.slice(0, cut)));
      rest = [...(cut < list.length ? [piecePart(row[hi + 1], list.slice(cut))] : []), ...row.slice(hi + 2)];
      const at = context.length - (row.length - hi - 1);
      context.splice(at, 1, ...list.slice(cut).map((w) => w.box));
    }
  }
  prefix = prefix.join(" ");
  // A displayed formula keeps its full stop, as a whole-line display did.
  if (!prefix && rest.length === 1 && rest[0].text.trim() === ".") {
    terms.push(rest.pop());
    context.pop();
  }
  const suffix = rest.map((p) => p.text).join(" ");
  if ((prefix || suffix) && terms.length < 2 && sum < 0) return null;
  if (!prefix && !suffix && row.length === 1 && sum < 0 && !/\(.*\)/.test(row[0].text)) return null;
  // Terms are read one by one and joined in order, so a term set around
  // another ("( )" around the "x" of P(x), as separate lines), or prose set
  // across the formula (a comma line over "C, dy/dx"), cannot be read.
  const em = terms.find((term) => term.base)?.base.size ?? 0, box = boxOf(terms);
  if (terms.some((term, i) => i && term.box[0] < terms[i - 1].box[2] - 0.15 * em)) return null;
  if (context.some((b) => b[0] < box[2] - 0.15 * em && b[2] > box[0] + 0.15 * em)) return null;
  const values = terms.map((term, i) => mathPiece(term, i > 0 && /\d\s*$/.test(terms[i - 1].text)));
  if (!values.every(Boolean)) return null;
  const text = values.map((term) => term.text).join("");
  if (sum < 0 && (!text.includes("=") || text.split("=").some((side) => !side))) return null;
  // A formula cannot begin or end with a binary operator ("+25x = …" lost
  // its start, "z = cos θ +" its end).
  if (/^[+=×÷/]|[+\-−=×÷/]$/.test(text)) return null;
  return { prefix, suffix, text, latex: values.map((term) => term.latex).join(""), box, terms, rest };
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
  let text = row.map((p) => p.text).join(" ").replace(/\s+/g, " ")
    .replace(/ (?=\((?:s|g|l|aq)\))/g, "").replace(/\s*([+→⇌])\s*/g, " $1 ").trim();
  if (equilibrium(row)) text = text.replace(/[→←]\s*[→←]/, "⇌");
  const [chem] = chemicalSpans(text);
  if (!/[→⇌]/.test(text) || !chem || chem[0] || chem[1] !== Array.from(text).length) return null;
  let latex = chem[2];
  if (next && /^[Δ∆]/.test(next.text) && next.text.includes("=")) {
    const change = mathPiece(next);
    if (change?.latex.includes("\\pu{")) {
      row.push(next);
      text += "  " + next.text;
      latex += " \\qquad " + change.latex;
    }
  }
  return { text, latex };
}

// MathType sets a script as its own line (the ³ of x³, smaller and raised):
// it joins the row piece it follows, so expression() writes ^{3}.
function withScripts(row, pieces, base) {
  const em = base.size;
  const scripts = pieces.filter((p) => !row.includes(p) && !p.latex && p.glyphs &&
    p.base.size < em * 0.85 && Math.abs(p.base.origin[1] - base.origin[1]) >= em * 0.12 &&
    Math.abs(p.base.origin[1] - base.origin[1]) <= em * 0.9);
  if (!scripts.length) return row;
  const terms = row.map((p) => ({ ...p }));
  for (const script of scripts.sort(byX)) {
    const host = terms.filter((p) => !p.latex && p.glyphs && gap(p, script) >= -0.2 * em && gap(p, script) <= 0.25 * em)
      .sort((a, b) => b.box[2] - a.box[2])[0];
    // Above 0.7 em only a closing bracket carries a script.
    if (!host || (Math.abs(script.base.origin[1] - base.origin[1]) > em * 0.7 && !/\)$/.test(host.text))) continue;
    const raised = script.base.origin[1] < base.origin[1];
    host.ids = [...host.ids, ...script.ids];
    host.glyphs = [...host.glyphs, ...script.glyphs];
    host.box = union([host.box, script.box]);
    host.text += Array.from(compact(script.text), raised ? superscript : subscript).join("");
  }
  return terms;
}

// A MuPDF line may join glyphs of different rows: a numerator's "+" and the
// sentence's full stop, or a sum's lower limit and its sign. Split it into
// runs at a baseline step between glyphs of one size, or at a glyph far
// larger or smaller than the last full-size one (a large operator).
function runs(id, line, glyphs, base) {
  const ink = glyphs.filter((g) => g.c.trim());
  if (ink.length < 2) return null;
  const parts = [];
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
    const ratio = g.size / part.lead.size,
      step = Math.abs(g.origin[1] - part.lead.origin[1]) / Math.max(g.size, part.lead.size);
    const similar = ratio >= 0.85 && ratio <= 1 / 0.85;
    if (ratio >= 1.8 || ratio <= 1 / 1.8 || (similar && step >= 0.4)) parts.push({ lead: g, glyphs: [g] });
    else {
      part.glyphs.push(g);
      if (similar) part.lead = g;
    }
  }
  if (parts.length < 2) return null;
  return parts.map(({ lead, glyphs: list }) => glyphPiece(id, list, base, lead));
}
// A piece made from some of a line's glyphs, its text written from them: a
// space glyph, or a gap of a quarter em where the PDF draws none, parts words.
function glyphPiece(id, list, base, lead) {
  const ink = list.filter((g) => g.c.trim());
  lead ??= ink.reduce((a, b) => (b.size > a.size ? b : a));
  let text = "", last = null;
  for (const g of list) {
    if (!g.c.trim()) {
      if (last) text = text.replace(/ ?$/, " ");
      continue;
    }
    const shift = (g.origin[1] - lead.origin[1]) / lead.size;
    if (last && !text.endsWith(" ") && (g.bbox[0] - last.bbox[2]) / lead.size > 0.25) text += " ";
    text += g.size < lead.size * 0.85 && Math.abs(shift) >= 0.12 ? (shift > 0 ? subscript : superscript)(g.c) : g.c;
    last = g;
  }
  const box = union(ink.map((g) => g.bbox));
  return { ids: [id], base: { ...base, origin: [ink[0].origin[0], lead.origin[1]], size: lead.size, font: lead.font, bbox: box }, box, text: text.trimEnd(), glyphs: list };
}

// labelOf(line): how many leading characters of a line are its question
// number or part label ("1 (a) "). They stay out of the row's pieces and go
// back in front of the display's text, where the layout reads them.
export function displayRows(entries, raw = {}, paths = [], tables = [], labelOf = () => 0) {
  const pieces = [], displays = [], used = new Set(), labels = new Map();
  if (!entries.some(([, line]) => line.spans.some((s) => /[=→⇌∑]/.test(s.decoded_text ?? s.text)))) return [];
  for (const [id, line] of entries) {
    if (!raw[id]?.length || tables.some((t) => within(t.bbox, line.bbox))) continue;
    const base = line.spans.reduce((a, b) => a.size >= b.size ? a : b);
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
    if (split) pieces.push(...split);
    else pieces.push({ ids: [id], base, box: line.bbox, text: scriptText(line), glyphs: raw[id] });
  }
  pieces.sort(byX);
  const gridRule = gridRuleTest(paths.filter((path) => path.paint !== "endPath" && path.bbox).map((path) => path.bbox));
  const bars = rules(paths).filter(({ box }) => box[3] - box[1] < 1 && box[2] - box[0] >= 4 && !gridRule(box));
  const available = (piece) => !piece.ids.some((id) => used.has(id));
  const stacks = [];
  for (const piece of pieces) {
    if (piece.text === "∑") {
      const sum = summation(piece, pieces);
      if (sum) stacks.push(sum);
    }
    if (!piece.text.includes("=")) continue;
    const { base, box } = piece, em = base.size;
    for (const rule of bars) {
      const dy = (base.origin[1] - rule.box[1]) / em;
      // The bar sits on the maths axis beside an equality, not below the
      // baseline like an underline or between unrelated table rows.
      const distance = Math.min(Math.abs(box[2] - rule.box[0]), Math.abs(box[0] - rule.box[2]));
      if (dy < 0.1 || dy > 0.55 || distance > em * 0.6 || stacks.some((s) => s.rule === rule)) continue;
      const term = fraction(rule, pieces, base);
      if (term) stacks.push(term);
    }
  }
  const stacked = new Set(stacks.flatMap((stack) => stack.members));
  const items = [...pieces.filter((p) => !stacked.has(p)), ...stacks].sort(byX);
  for (const anchor of items) {
    if (!available(anchor) || !/[=→⇌∑]/.test(anchor.text)) continue;
    const { base } = anchor, em = base.size;
    const aligned = items.filter((p) => available(p) && sameRow(base, p.base));
    let start = aligned.indexOf(anchor), end = start;
    while (start && gap(aligned[start - 1], aligned[start]) < em * 0.8) start--;
    while (end + 1 < aligned.length && gap(aligned[end], aligned[end + 1]) < em * 0.8) end++;
    let row = aligned.slice(start, end + 1);
    if (!/[→⇌]/.test(anchor.text)) {
      row = withScripts(row, items.filter(available), base);
      // Unread ink touching the row (a ∑ sign, a fraction part, a stray
      // script) means part of the formula is missing: leave the row alone.
      // A full-size line a line-space above is the sentence before it.
      const ids = new Set(idsOf(row)), [x0, , x1] = boxOf(row), y = base.origin[1];
      if (items.some((p) => available(p) && !p.ids.some((id) => ids.has(id)) &&
          p.box[2] > x0 - em * 0.8 && p.box[0] < x1 + em * 0.8 &&
          p.box[3] > y - em && p.box[1] < y + em * 0.3 &&
          !(p.base?.size >= em * 0.85 && y - p.base.origin[1] >= em)))
        continue;
    }
    // A row may hold several formulas ("r = … and r = … respectively").
    const segments = [];
    if (/[→⇌]/.test(anchor.text)) {
      const value = reaction(row, aligned[end + 1]);
      if (value) segments.push({ ...value, prefix: "", suffix: "" });
    } else
      for (let rest = row, value; rest.some((p) => /[=∑]/.test(p.text)) && (value = algebra(rest)); rest = value.rest)
        segments.push(value);
    if (!segments.length) continue;
    const ids = [...new Set(idsOf(row))];
    // Only the row's first line may carry a label, which leads the display.
    const labelled = ids.filter((id) => labels.has(id));
    if (labelled.length > 1 || (labelled.length && labelled[0] !== row[0].ids[0])) continue;
    const label = labels.get(labelled[0]), box = union([boxOf(row), ...(label?.glyphs ?? []).map((g) => g.bbox)]);
    // A line is claimed only when the row holds all its ink (every run).
    const held = new Set(row.flatMap((p) => [...(p.glyphs ?? []), ...(p.members ?? []).flatMap((m) => m.glyphs ?? [])]));
    for (const g of label?.glyphs ?? []) held.add(g);
    if (ids.some((id) => (raw[id] ?? []).some((g) => g.c.trim() && !held.has(g)))) continue;
    for (const id of ids) used.add(id);
    const join = (text, next) => !text || !next ? text + next : text + (/^[,.;:)]/.test(next) ? "" : " ") + next;
    let text = label?.text ?? "";
    const formulas = segments.map((value) => {
      text = join(text, value.prefix);
      text += text ? " " : "";
      const start = Array.from(text).length;
      text += value.text;
      return {
        start, end: start + Array.from(value.text).length, latex: value.latex,
        box: value.box ?? box, font_family: base.font, font_size: em, bounds_evidence: "glyph_boxes",
        source_paths: (value.terms ?? row).flatMap(({ rule, glyphs }) => rule
          ? [{ seqno: rule.seqno, role: "rule", box: rule.ink }]
          : (glyphs ?? []).flatMap((g) =>
              (g.paints ?? []).map((seqno) => ({ seqno, role: "glyph", box: g.bbox })))),
      };
    });
    text = join(text, segments.at(-1).suffix);
    displays.push({ ids, box, base, text, formulas });
  }
  return displays;
}
