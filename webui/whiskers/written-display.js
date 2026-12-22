// A MuPDF line is a run of nearby text, not necessarily a mathematical row.
// Build a display only around a confirmed operator. Keep the source lines
// intact and fall back to ordinary layout unless the entire row can be read.
import { centre, gridRuleTest, union, within } from "./geometry.js";
import { rules } from "./written-math.js";
import { scriptText, subscript, superscript, operatorLatex } from "./scripts.js";
import { chemicalSpans } from "./chemistry.js";
import { quantitySpans } from "./quantities.js";
import { greekLatex } from "./greek.js";

const compact = (value) => value.replace(/\s/g, "");
const byX = (a, b) => a.box[0] - b.box[0];
const idsOf = (pieces) => pieces.flatMap((piece) => piece.ids);
const boxOf = (pieces) => union(pieces.map((piece) => piece.box));
const gap = (a, b) => b.box[0] - a.box[2];
const sameRow = (a, b) =>
  Math.abs(a.origin[1] - b.origin[1]) <= a.size * 0.18 &&
  Math.abs(a.size - b.size) <= a.size * 0.2;

// Sort glyphs, not spans: a separately drawn delimiter may sit in the
// whitespace *inside* a span. Consecutive scripts can also change fonts.
function expression(glyphs, base) {
  const ink = glyphs.filter((g) => g.c.trim()).sort((a, b) => a.origin[0] - b.origin[0]);
  let text = "", latex = "", previous = null, script = "";
  for (const g of ink) {
    const shift = (g.origin[1] - base.origin[1]) / base.size,
      distance = previous ? (g.bbox[0] - previous.bbox[2]) / base.size : 0;
    if (!/^[A-Za-z\u0391-\u03a9\u03b1-\u03c9\u03d1\u03d5\u03f5∆0-9().=+×÷/−–-]$/u.test(g.c) ||
        distance < -0.18 || distance > 0.7 || Math.abs(shift) > 0.7) return null;
    const c = g.c.replace(/[–−]/g, "-"),
      op = g.size < base.size * 0.85 && Math.abs(shift) >= 0.12 ? shift > 0 ? "_" : "^" : "";
    if (!op && Math.abs(shift) > 0.18) return null;
    if (op !== script) {
      if (script) latex += "}";
      if (op) {
        if (!previous || distance > 0.25 || !/[\p{L}\d)]/u.test(previous.c)) return null;
        latex += op + "{";
      }
      script = op;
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
    ids: idsOf(all), box: union([box, rule.ink]), base, rule,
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
    ids: idsOf(all), box: boxOf(all), base: neighbour.base,
    text: "∑_{" + bottom.text + "}^{" + top.text + "}",
    latex: "\\sum_{" + operatorLatex(bottom.text) + "}^{" + operatorLatex(top.text) + "}",
  };
}

function mathPiece(piece) {
  if (piece.latex) return piece;
  const { text, glyphs, base } = piece;
  const unit = quantitySpans(text).at(-1);
  if (unit && unit[1] === Array.from(text).length &&
      !/italic|oblique/i.test(glyphs.at(-1)?.font ?? "")) {
    const head = Array.from(text).slice(0, unit[0]).join("");
    if (!head) return { text, latex: unit[2] };
    if (/=\s*$/.test(head)) {
      const value = expression(glyphs.filter((g) => g.c.trim()).slice(0, compact(head).length), base);
      if (value) return { text, latex: value.latex + unit[2] };
    }
  }
  if (/[a-zA-Z]{3}/.test(text) || /\.{2}/.test(text)) return null;
  return expression(glyphs, base);
}

// A sum may begin or end inside prose. Keep the words in the block, but
// anchor only the mathematical substring to the corresponding glyphs.
function algebra(row) {
  const sum = row.findIndex((p) => p.latex?.startsWith("\\sum"));
  let prefix = "", suffix = "";
  const terms = [...row];
  if (sum >= 0) {
    const first = row[0], last = row.at(-1);
    if (sum && !mathPiece(first)) {
      const tail = first.text.match(/\S+\s*=$/);
      if (!tail || !tail.index) return null;
      prefix = first.text.slice(0, tail.index);
      const glyphs = first.glyphs.filter((g) => g.c.trim()).slice(compact(prefix).length);
      if (glyphs.length !== compact(tail[0]).length) return null;
      terms[0] = { ...first, glyphs, text: tail[0], box: union(glyphs.map((g) => g.bbox)) };
    }
    if (last !== row[sum] && !mathPiece(last)) {
      const head = last.text.match(/^\S+(?=\s+\p{L}{2})/u);
      if (!head) return null;
      suffix = last.text.slice(head[0].length);
      const glyphs = last.glyphs.filter((g) => g.c.trim()).slice(0, head[0].length);
      if (glyphs.length !== head[0].length) return null;
      terms[terms.length - 1] = { ...last, glyphs, text: head[0], box: union(glyphs.map((g) => g.bbox)) };
    }
  } else if (row.length === 1 && !/\(.*\)/.test(row[0].text)) return null;
  // Terms are read one by one and joined in order, so a term set around
  // another ("( )" around the "x" of P(x), as separate lines) cannot be read.
  const em = terms.find((term) => term.base)?.base.size ?? 0;
  if (terms.some((term, i) => i && term.box[0] < terms[i - 1].box[2] - 0.15 * em)) return null;
  const values = terms.map(mathPiece);
  if (!values.every(Boolean)) return null;
  const text = values.map((term) => term.text).join("");
  if (sum < 0 && (!text.includes("=") || text.split("=").some((side) => !side))) return null;
  return { prefix, suffix, text, latex: values.map((term) => term.latex).join(""), box: boxOf(terms) };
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

export function displayRows(entries, raw = {}, paths = [], tables = []) {
  const pieces = [], displays = [], used = new Set();
  if (!entries.some(([, line]) => line.spans.some((s) => /[=→⇌∑]/.test(s.decoded_text ?? s.text)))) return [];
  for (const [id, line] of entries) {
    if (!raw[id]?.length || tables.some((t) => within(t.bbox, line.bbox))) continue;
    const base = line.spans.reduce((a, b) => a.size >= b.size ? a : b);
    const text = scriptText(line);
    pieces.push({ ids: [id], base, box: line.bbox, text, glyphs: raw[id] });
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
  const stacked = new Set(idsOf(stacks));
  const items = [...pieces.filter((p) => !p.ids.some((id) => stacked.has(id))), ...stacks].sort(byX);
  for (const anchor of items) {
    if (!available(anchor) || !/[=→⇌∑]/.test(anchor.text)) continue;
    const { base } = anchor, em = base.size;
    const aligned = items.filter((p) => available(p) && sameRow(base, p.base));
    let start = aligned.indexOf(anchor), end = start;
    while (start && gap(aligned[start - 1], aligned[start]) < em * 0.8) start--;
    while (end + 1 < aligned.length && gap(aligned[end], aligned[end + 1]) < em * 0.8) end++;
    const row = aligned.slice(start, end + 1);
    const value = /[→⇌]/.test(anchor.text) ? reaction(row, aligned[end + 1]) : algebra(row);
    if (!value) continue;
    const ids = idsOf(row), box = boxOf(row), offset = Array.from(value.prefix ?? "").length;
    if (new Set(ids).size !== ids.length) continue;
    for (const id of ids) used.add(id);
    displays.push({
      ids, box, base, text: (value.prefix ?? "") + value.text + (value.suffix ?? ""),
      formula: {
        start: offset, end: offset + Array.from(value.text).length, latex: value.latex,
        box: value.box ?? box, font_family: base.font, font_size: em, bounds_evidence: "glyph_boxes",
        source_paths: row.flatMap(({ rule, glyphs }) => rule
          ? [{ seqno: rule.seqno, role: "rule", box: rule.ink }]
          : (glyphs ?? []).flatMap((g) =>
              (g.paints ?? []).map((seqno) => ({ seqno, role: "glyph", box: g.bbox })))),
      },
    });
  }
  return displays;
}
