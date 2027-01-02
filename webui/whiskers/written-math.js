// Numeric notation rules ported from written_notation.py at 1ba451e.
// This is an executable subset, not a claim that page_notation is complete.
import { centre, union, transformPoint, within } from "./geometry.js";
import { nearby } from "./near.js";
import { aboveNumerator, barOffset, digitFractionLatex, fractionLatex, writtenGridRuleTest } from "./fractions.js";
import { variablesBeforeUnits, quantitySpans } from "./quantities.js";
import { largest, superscripts as raised, subscripts as lowered, runLatex, mathFunctions, functionLatex } from "./scripts.js";
import { greekLatex } from "./greek.js";
import { isItalic } from "./text-styles.js";
import { caseFractions as stackedDigits } from "./case-fractions.js";
import { isRootSign, rootLatex } from "./roots.js";
const normalize = (line) =>
  line.spans
    .map((span) => span.decoded_text ?? span.text)
    .join("")
    .trim();
const numeric = /^[+−-]?\s*\d(?:\s*\d)*$/;
const digitsOnly = /^\d(?:\s*\d)*$/;
const formulaText = /^[+\-−]?\d+(?:[+\-−×÷]\d+)*$/;
const latexOperators = (text) =>
  text
    .replaceAll("−", "-")
    .replaceAll("×", " \\times ")
    .replaceAll("÷", " \\div ");

// Painted marks a formula replaces. The expression owns them, so nothing else
// should draw or claim them.
const ownedRule = ({ seqno, box }) => ({ seqno, role: "rule", box });
function recordMath(
  part,
  page,
  box,
  ids,
  text,
  latex,
  font = "Arial",
  size = 11,
  source_paths = [],
) {
  const block = {
    kind: "equation",
    box,
    lines: [...new Set(ids)],
    choice: null,
    owner: null,
  };
  part.blocks.get(page).push(block);
  part.text_overrides.set(block, text);
  part.formulas.set(block, [
    {
      start: 0,
      end: Array.from(text).length,
      latex,
      box,
      font_family: font,
      font_size: size,
      source_paths,
    },
  ]);
  return block;
}
function removeBlocks(part, blocks, consumed) {
  const removed = new Set(consumed);
  blocks.splice(
    0,
    blocks.length,
    ...blocks.filter((block) => !removed.has(block)),
  );
  for (const block of consumed) {
    part.text_overrides.delete(block);
    part.formulas.delete(block);
  }
}
// Painted extent of a straight stroke. Detection uses the centreline box; a
// region that consumes the rule must cover its ink as well.
function strokeInk([[x1, y1], [x2, y2]], path) {
  const [a, b, c, d] = path.matrix,
    half = (path.lineWidth * Math.sqrt(Math.abs(a * d - b * c))) / 2,
    length = Math.hypot(x2 - x1, y2 - y1) || 1,
    along = path.lineCap === "butt" ? 0 : half,
    ux = Math.abs(x2 - x1) / length,
    uy = Math.abs(y2 - y1) / length,
    dx = half * uy + along * ux,
    dy = half * ux + along * uy;
  return [
    Math.min(x1, x2) - dx,
    Math.min(y1, y2) - dy,
    Math.max(x1, x2) + dx,
    Math.max(y1, y2) + dy,
  ];
}
// A thin filled rectangle is a rule too; its box is the centreline, as for a stroke.
function filledRule(path) {
  const corners = path.segments.filter((segment) => segment[0] !== "Z");
  if (
    path.paint !== "fill" ||
    corners.length !== 4 ||
    corners[0][0] !== "M" ||
    corners.slice(1).some((segment) => segment[0] !== "L")
  )
    return [];
  const points = corners.map((segment) =>
    transformPoint(segment.slice(1), path.matrix),
  );
  const xs = new Set(points.map(([x]) => Math.round(x * 100))),
    ys = new Set(points.map(([, y]) => Math.round(y * 100)));
  if (xs.size !== 2 || ys.size !== 2) return [];
  const ink = union(points.map(([x, y]) => [x, y, x, y])),
    middle = (ink[1] + ink[3]) / 2;
  if (ink[3] - ink[1] > 1.5 || ink[2] - ink[0] < 6 * (ink[3] - ink[1]))
    return [];
  return [{ seqno: path.seqno, box: [ink[0], middle, ink[2], middle], ink }];
}
// A one-pixel image mask set as a rule (the fraction bars of some formula
// editors are images): shaped as a filled rule, in the form rules() gives.
// `least` is the shortest taken (an integral limit's ½ has a bar under 4pt).
// (A case fraction's bar in an exponent, 3.2 pt by 0.6, is thicker for its width.)
export function imageRules(images = [], least = 4) {
  return images.flatMap((image) => {
    const ink = image.kind !== "clipImageMask" && (image.visibleBox ?? image.bbox);
    if (!ink || ink[3] - ink[1] > 1.5 || ink[2] - ink[0] < least || ink[2] - ink[0] < (least < 4 ? 5 : 6) * (ink[3] - ink[1])) return [];
    const middle = (ink[1] + ink[3]) / 2;
    return [{ seqno: image.seqno, box: [ink[0], middle, ink[2], middle], ink }];
  });
}
// A mean's bar (x̄, t̄, X̄): a short level rule, drawn or an image, over one
// italic letter. It is 0.3–1.1 em wide, within a quarter em of the letter's sides,
// its middle 0.45–1.05 em above the letter's baseline, with no other ink
// under it. Ink set just over it is a numerator (the bar is a fraction's,
// 1/x) unless it belongs to a line of text passing over the bar, which runs
// on letter by letter beyond both of its ends; that run does not grow
// through ink set just over another bar (the next fraction's numerator).
// Returns letter glyph → { seqno, box }.
export function meanBars(raw = {}, paths = [], images = []) {
  const ink = Object.values(raw).flat().filter((g) => g?.bbox && g.c?.trim()), found = new Map();
  // (A bar painted as another kind of path, a stroke of several segments or
  // a shape that is no plain rectangle, counts by its box.)
  const ruled = rules(paths), plain = new Set(ruled.map((rule) => rule.seqno));
  const candidates = [
    ...ruled.map((rule) => ({ seqno: rule.seqno, box: rule.ink ?? rule.box })),
    ...paths.filter((path) => path.paint !== "endPath" && path.bbox && !plain.has(path.seqno)).map((path) => ({ seqno: path.seqno, box: path.bbox })),
    ...images.filter((image) => image.kind !== "clipImageMask" && image.bbox).map((image) => ({ seqno: image.seqno, box: image.visibleBox ?? image.bbox })),
  ].filter(({ box }) => box[3] - box[1] <= 1.5 && box[2] - box[0] >= 1.5 && box[2] - box[0] >= 3 * (box[3] - box[1]));
  const middle = (g) => (g.bbox[0] + g.bbox[2]) / 2;
  const lettersNear = nearby(ink, (g) => [middle(g), g.origin[1], middle(g), g.origin[1]]), tallest = ink.reduce((most, g) => Math.max(most, g.size), 0);
  for (const bar of candidates) {
    const [x0, y0, x1, y1] = bar.box, y = (y0 + y1) / 2;
    const under = lettersNear([x0, y, x1, y + 1.4 * tallest], 0.1).filter((g) => middle(g) > x0 && middle(g) < x1 && g.origin[1] > y && g.origin[1] - y <= 1.4 * g.size);
    if (under.length !== 1) continue;
    const [g] = under, em = g.size, rise = (g.origin[1] - y) / em;
    // (A letter under a radical's rule is its radicand: radicals.js.)
    if (g.radical) continue;
    if (!/^\p{L}$/u.test(g.c) || !isItalic(g) || rise < 0.45 || rise > 1.05 || x1 - x0 < 0.3 * em || x1 - x0 > 1.1 * em ||
        x0 < g.bbox[0] - 0.25 * em || x1 > g.bbox[2] + 0.25 * em) continue;
    const above = (k, rule) => k.origin[1] <= (rule.box[1] + rule.box[3]) / 2 + 0.05 * em &&
      k.origin[1] >= (rule.box[1] + rule.box[3]) / 2 - 0.6 * em;
    const over = ink.filter((h) => h !== g && h.bbox[2] > x0 && h.bbox[0] < x1 && above(h, bar));
    const passing = (h) => {
      const row = ink.filter((k) => /[\p{L}\p{N}]/u.test(k.c) && Math.abs(k.origin[1] - h.origin[1]) < 0.1 * em &&
        !candidates.some((rule) => rule !== bar && middle(k) > rule.box[0] && middle(k) < rule.box[2] && above(k, rule)));
      let [left, right] = [h.bbox[0], h.bbox[2]];
      for (let grown = true; grown; ) {
        grown = false;
        for (const k of row)
          if (k.bbox[2] >= left - 0.4 * em && k.bbox[0] <= right + 0.4 * em && (k.bbox[0] < left || k.bbox[2] > right)) {
            [left, right] = [Math.min(left, k.bbox[0]), Math.max(right, k.bbox[2])];
            grown = true;
          }
      }
      return left < x0 - 0.05 * em && right > x1 + 0.05 * em;
    };
    if (!over.every(passing)) continue;
    // A rule ending in a drawn arrowhead (a small painted shape taller than
    // the rule, across its end) is a dimension line over a diagram's label.
    if (paths.some(({ paint, bbox: b, seqno }) => b && paint !== "endPath" && seqno !== bar.seqno && b[3] - b[1] > 1.5 && b[3] - b[1] <= em &&
        b[2] - b[0] <= em && b[1] < y && b[3] > y && [x0, x1].some((end) => b[0] <= end + 0.5 && b[2] >= end - 0.5))) continue;
    // So is one that ends at a corner of a larger drawn shape: the last dash
    // of the line that runs on from a trapezium's side, over its label A.
    if (paths.some(({ paint, bbox: b, seqno, segments, matrix }) => b && paint !== "endPath" && seqno !== bar.seqno && segments && matrix &&
        b[3] - b[1] > 2 * em && b[2] - b[0] > 2 * em && segments.some(([op, ...at]) => /^[ML]$/.test(op) &&
          (([px, py]) => Math.abs(py - y) <= 0.5 && [x0, x1].some((end) => Math.abs(px - end) <= 0.5))(transformPoint(at, matrix))))) continue;
    found.set(g, bar);
  }
  return found;
}
// A vector arrow: a drawn shape with an arrowhead (more than a rule's four
// corners), under 0.35 em tall, set 0.55–1.1 em above the baseline of the
// letters it spans. Returns letter glyph → path.
export function vectorArrows(raw = {}, paths = []) {
  const ink = Object.values(raw).flat().filter((g) => g.c.trim()), found = new Map();
  const drawn = paths.filter((path) => path.paint !== "endPath" && path.bbox);
  // An arrow drawn as a flat shaft and a small head at its right end is one path.
  const heads = drawn.filter(({ bbox: b, segments }) => b[2] - b[0] <= 8 && b[3] - b[1] >= 1.5 && b[3] - b[1] <= 6 && segments?.length >= 4 && segments.length <= 6);
  const shaftsNear = nearby(drawn.filter(({ bbox: b }) => b[3] - b[1] <= 1 && b[2] - b[0] >= 4));
  const joined = heads.flatMap((head) => {
    const [x0, y0, x1, y1] = head.bbox;
    const shaft = shaftsNear(head.bbox, 1).find(({ bbox: b }) => b[3] - b[1] <= 1 && b[2] - b[0] >= 4 && b[0] < x0 && b[2] >= x0 - 0.5 && b[2] <= x1 &&
      Math.abs((b[1] + b[3]) / 2 - (y0 + y1) / 2) <= 0.5);
    return shaft ? [{ ...head, bbox: union([shaft.bbox, head.bbox]), segments: [...shaft.segments ?? [], ...head.segments] }] : [];
  });
  for (const path of [...drawn, ...joined]) {
    if ((path.segments?.length ?? 0) < 7) continue;
    // (A letter is under it with two fifths of its width: an arrow may start at the middle of its first letter.)
    const [x0, y0, x1, y1] = path.bbox, under = ink.filter((g) => Math.min(g.bbox[2], x1) - Math.max(g.bbox[0], x0) > 0.4 * (g.bbox[2] - g.bbox[0]) &&
      g.origin[1] - y1 >= 0.55 * g.size && g.origin[1] - y1 <= 1.1 * g.size);
    if (!under.length || !under.every((g) => /^[A-Za-z]$/.test(g.c) &&
        (y1 - y0) <= 0.35 * g.size && x1 - x0 >= 0.6 * g.size && x1 - x0 <= under.length * g.size * 1.2 + g.size &&
        Math.abs(g.origin[1] - under[0].origin[1]) < 0.1 * g.size)) continue;
    // (A letter drawn as a shape under it too, PQ with no text for its Q, is no whole vector.)
    if (joined.includes(path) && under.at(-1).bbox[2] - under[0].bbox[0] < 0.8 * (x1 - x0)) continue;
    for (const g of under) found.set(g, path);
  }
  return found;
}
// A vector's arrow printed as one glyph over the capitals it spans, alone in
// its line or in a span of another line's (Wingdings 3's → over OA, 0606 s10
// Paper 12), is an arrow like a drawn one: taken out of the page's text and
// added to its paths over exactly those capitals, where vectorArrows finds it.
export function arrowGlyphs(data, paths) {
  const raw = data.raw ?? {}, letters = Object.values(raw).flat().filter((g) => /^[A-Z]$/.test(g.c));
  let next = 2e6 + paths.length;
  for (const [id, line] of Object.entries(data.lines))
    for (const arrow of (raw[id] ?? []).filter((g) => g.c === "→")) {
      const [x0, top, x1, bottom] = arrow.bbox, y = (top + bottom) / 2;
      const under = letters.filter((g) => (g.bbox[0] + g.bbox[2]) / 2 > x0 && (g.bbox[0] + g.bbox[2]) / 2 < x1 &&
        g.origin[1] - y >= 0.65 * g.size && g.origin[1] - y <= 1.2 * g.size).sort((a, b) => a.bbox[0] - b.bbox[0]);
      const em = under[0]?.size, left = under[0]?.bbox[0], right = under.at(-1)?.bbox[2];
      if (!under.length || Math.abs(left - x0) > 0.5 * em || Math.abs(right - x1) > 0.5 * em) continue;
      const span = line.spans.find((span) => (span.decoded_text ?? span.text).trim() === "→" && span.bbox[0] < (x0 + x1) / 2 && span.bbox[2] > (x0 + x1) / 2);
      const text = (spans) => spans.map((item) => item.text).join("");
      if (!span || line.text.trim() !== text(line.spans).trim()) continue;
      const h = 0.1 * em, path = { seqno: next, paint: "fill", bbox: [left, y - h, right, y + h], matrix: [1, 0, 0, 1, 0, 0], color: [0, 0, 0], printed_arrow: true,
        segments: [["M", left, y - 0.25], ["L", right - 2 * h, y - 0.25], ["L", right - 2 * h, y - h], ["L", right, y], ["L", right - 2 * h, y + h],
          ["L", right - 2 * h, y + 0.25], ["L", left, y + 0.25], ["Z"]] };
      if (vectorArrows(raw, [path]).size !== under.length) continue;
      next++;
      paths.push(path);
      raw[id] = raw[id].filter((g) => g !== arrow);
      const kept = raw[id].filter((g) => g.c.trim());
      if (!kept.length) {
        delete data.lines[id];
        delete raw[id];
        break;
      }
      line.spans = line.spans.filter((other) => other !== span);
      line.text = text(line.spans).trimEnd();
      line.bbox = [Math.min(...kept.map((g) => g.bbox[0])), line.bbox[1], Math.max(...kept.map((g) => g.bbox[2])), line.bbox[3]];
    }
}
// A minus sign printed as a raised underscore, a line of its own right before
// its number (the −1 of a matrix, 0580 w10 Paper 43), is a minus on the
// number's baseline.
export function raisedMinus(data) {
  const raw = data.raw ?? {}, digits = Object.values(raw).flat().filter((g) => /^[\d.]$/.test(g.c));
  for (const [id, line] of Object.entries(data.lines)) {
    const ink = (raw[id] ?? []).filter((g) => g.c.trim());
    if (ink.length !== 1 || ink[0].c !== "_" || line.text.trim() !== "_") continue;
    const sign = ink[0], next = digits.find((g) => Math.abs(g.size - sign.size) < 0.1 * sign.size && Math.abs(g.bbox[0] - sign.bbox[2]) < 0.15 * g.size &&
      g.origin[1] - sign.origin[1] > 0.25 * g.size && g.origin[1] - sign.origin[1] < 0.7 * g.size);
    if (!next) continue;
    const down = next.origin[1] - sign.origin[1], lower = (box) => [box[0], box[1] + down, box[2], box[3] + down];
    raw[id] = [{ ...sign, c: "−", origin: [sign.origin[0], next.origin[1]], bbox: lower(sign.bbox) }];
    line.text = "−";
    line.bbox = lower(line.bbox);
    line.spans = line.spans.filter((span) => span.text.trim()).map((span) => ({ ...span, text: "−", decoded_text: undefined,
      bbox: lower(span.bbox), origin: [span.origin[0], next.origin[1]] }));
  }
}
// A fraction bar printed as a run of dashes ("–––" between X² and Y, 0606
// s10 Paper 22) is a rule like a drawn one: a line, or a line's first span,
// of two or more dashes alone, with ink over it and under it within 1.6 em,
// is taken out of the page's text and added to its paths as a filled bar at
// the dashes' level. (`ink` is read before any line is changed.)
export function dashRules(data, paths) {
  const raw = data.raw ?? {}, ink = Object.entries(raw).flatMap(([id, glyphs]) => glyphs.filter((g) => g.c.trim()).map((g) => ({ g, id })));
  let next = 1e6 + paths.length;
  for (const [id, line] of Object.entries(data.lines)) {
    const glyphs = raw[id] ?? [], first = glyphs.findIndex((g) => g.c.trim());
    if (first < 0) continue;
    let last = first;
    while (last + 1 < glyphs.length && /^[–—―]$/.test(glyphs[last + 1].c)) last++;
    const run = glyphs.slice(first, last + 1);
    if (run.length < 2 || !run.every((g) => /^[–—―]$/.test(g.c))) continue;
    const rest = glyphs.slice(last + 1), whole = !rest.some((g) => g.c.trim());
    // (A run before more text is its line's first span: "––––, where a and b".)
    const head = line.spans[0], headText = head ? (head.decoded_text ?? head.text) : "";
    if (!whole && !(line.spans.length > 1 && /^[–—―]+$/.test(headText) && Array.from(headText).length === run.length)) continue;
    const em = run[0].size, x0 = run[0].bbox[0], x1 = run.at(-1).bbox[2], y = run[0].origin[1] - 0.27 * em;
    if (x1 - x0 > 80) continue;
    const inside = ({ g, id: other }) => other !== id && (g.bbox[0] + g.bbox[2]) / 2 > x0 - 0.2 * em && (g.bbox[0] + g.bbox[2]) / 2 < x1 + 0.2 * em && !/^[–—―_.]$/.test(g.c);
    if (!ink.some((item) => inside(item) && item.g.origin[1] < y + 0.1 * em && item.g.origin[1] > y - 1.6 * em) ||
        !ink.some((item) => inside(item) && item.g.origin[1] > y + 0.4 * em && item.g.origin[1] < y + 1.6 * em)) continue;
    paths.push({ seqno: next++, paint: "fill", bbox: [x0, y - 0.25, x1, y + 0.25], matrix: [1, 0, 0, 1, 0, 0], color: [0, 0, 0], printed_dashes: true,
      segments: [["M", x0, y - 0.25], ["L", x1, y - 0.25], ["L", x1, y + 0.25], ["L", x0, y + 0.25], ["Z"]] });
    if (whole) {
      delete data.lines[id];
      delete raw[id];
    } else {
      const kept = rest.slice(rest.findIndex((g) => g.c.trim()));
      raw[id] = kept;
      line.spans = line.spans.slice(1);
      line.text = line.text.replace(/^\s*[–—―]+/, "");
      if (line.bbox && kept.length) line.bbox = [kept[0].bbox[0], line.bbox[1], line.bbox[2], line.bbox[3]];
    }
  }
  // A bar set inside a line, its dashes among the numerator and denominator
  // MuPDF read into the same line ("+ –2–x )" for + 2/x): two or more dashes
  // touching on one baseline, with a baseline no more than 0.6 em over the
  // bar and one no more than 1.2 em under it (a line of prose above or below
  // stands further off). The dashes leave the line's glyphs and spans.
  for (const [id, line] of Object.entries(data.lines)) {
    const glyphs = raw[id] ?? [], chars = line.spans.flatMap((span, k) => Array.from(span.text, (c, at) => ({ k, at, c })));
    const trimmed = line.text !== line.spans.map((span) => span.text).join("");
    if (trimmed && line.text !== line.spans.map((span) => span.text).join("").trim()) continue;
    if (chars.length !== glyphs.length || line.spans.some((span) => span.decoded_text != null && Array.from(span.decoded_text).length !== Array.from(span.text).length)) continue;
    const dashes = glyphs.map((g, index) => ({ g, index })).filter(({ g }) => /^[–—―]$/.test(g.c)).sort((a, b) => a.g.bbox[0] - b.g.bbox[0]), gone = new Set();
    for (let i = 0, j; i < dashes.length; i = j) {
      for (j = i + 1; j < dashes.length && Math.abs(dashes[j].g.origin[1] - dashes[i].g.origin[1]) < 0.5 &&
        dashes[j].g.bbox[0] - dashes[j - 1].g.bbox[2] < 0.15 * dashes[i].g.size; j++);
      const run = dashes.slice(i, j);
      const em = run[0].g.size, x0 = run[0].g.bbox[0], x1 = run.at(-1).g.bbox[2], y = run[0].g.origin[1] - 0.27 * em;
      // (One dash is a bar only between two glyphs set on its middle, the π
      // and 4 of π/4: a minus sign has no such pair so close.)
      const single = run.length === 1, middle = (x0 + x1) / 2;
      const inside = ({ g }) => !/^[–—―_.]$/.test(g.c) && (single
        ? Math.abs((g.bbox[0] + g.bbox[2]) / 2 - middle) < 0.25 * em
        : (g.bbox[0] + g.bbox[2]) / 2 > x0 && (g.bbox[0] + g.bbox[2]) / 2 < x1);
      if (x1 - x0 > 80 || !ink.some((item) => inside(item) && item.g.origin[1] < y && item.g.origin[1] > y - 0.6 * em) ||
          !ink.some((item) => inside(item) && item.g.origin[1] > y + 0.4 * em && item.g.origin[1] < y + 1.2 * em)) continue;
      paths.push({ seqno: next++, paint: "fill", bbox: [x0, y - 0.25, x1, y + 0.25], matrix: [1, 0, 0, 1, 0, 0], color: [0, 0, 0], printed_dashes: true,
        segments: [["M", x0, y - 0.25], ["L", x1, y - 0.25], ["L", x1, y + 0.25], ["L", x0, y + 0.25], ["Z"]] });
      for (const { index } of run) gone.add(index);
    }
    if (!gone.size) continue;
    // (The spans may stand in another order than the glyphs, a drawn bracket
    // set among them: each dash is then found in the span that holds it.)
    const ordered = chars.every((char, index) => char.c === glyphs[index].c), taken = new Set();
    if (!ordered)
      for (const index of gone) {
        const g = glyphs[index], x = (g.bbox[0] + g.bbox[2]) / 2;
        const at = chars.findIndex((char, i) => !taken.has(i) && char.c === g.c && x > line.spans[char.k].bbox[0] - 0.1 && x < line.spans[char.k].bbox[2] + 0.1);
        if (at >= 0) taken.add(at);
      }
    if (!ordered && taken.size !== gone.size) continue;
    const lost = ordered ? gone : taken;
    for (const [k, span] of line.spans.entries()) {
      const drop = new Set(chars.flatMap((char, index) => (char.k === k && lost.has(index) ? [char.at] : [])));
      if (!drop.size) continue;
      span.text = Array.from(span.text).filter((c, at) => !drop.has(at)).join("");
      if (span.decoded_text != null) span.decoded_text = Array.from(span.decoded_text).filter((c, at) => !drop.has(at)).join("");
    }
    raw[id] = glyphs.filter((g, index) => !gone.has(index));
    line.text = line.spans.map((span) => span.text).join("");
    if (trimmed) line.text = line.text.trim();
  }
}
// A stroke of one straight segment is a rule; so is each piece of a stroke
// drawn as a few level segments in one path (the bars of 5/w = 3/(w + 1)).
export function rules(paths) {
  return paths.flatMap((path) => {
    if (path.paint === "fill") return path.printed_dashes ? filledRule(path).map((rule) => ({ ...rule, dashes: true })) : filledRule(path);
    const pairs = path.paint === "stroke" && path.segments.length % 2 === 0 ? path.segments.length / 2 : 0;
    if (
      !pairs ||
      pairs > 6 ||
      path.segments.some((segment, index) => segment[0] !== (index % 2 ? "L" : "M"))
    )
      return [];
    const pieces = Array.from({ length: pairs }, (_, k) =>
      path.segments.slice(2 * k, 2 * k + 2).map((segment) => transformPoint(segment.slice(1), path.matrix)),
    );
    if (pairs > 1 && pieces.some(([[, y1], [, y2]]) => Math.abs(y1 - y2) > 0.5)) return [];
    return pieces.map((points) => ({
      seqno: path.seqno,
      box: union(points.map(([x, y]) => [x, y, x, y])),
      ink: strokeInk(points, path),
    }));
  });
}
// A sign may be printed as its own text, in another size, left of its operand.
function detachedSign(part, blocks, lines, lower, digits, size) {
  const signs = blocks.filter((block) => {
    if (
      block.kind !== "text" ||
      block.owner ||
      block.lines.length !== 1 ||
      !/^[+−-]$/.test((part.text_overrides.get(block) ?? "").trim())
    )
      return false;
    const gap = digits[0] - block.box[2],
      baseline = lines[block.lines[0]].spans[0].origin[1];
    return (
      gap >= 0 &&
      gap <= size * 2 &&
      Math.abs(baseline - lower.origin[1]) <= size * 0.35
    );
  });
  return signs.length === 1 ? signs[0] : null;
}
export function columnArithmetic(page, lines, parts, paths, raw) {
  const excluded = new Set(),
    strokes = rules(paths);
  for (const part of parts) {
    const blocks = part.blocks.get(page) ?? [];
    const candidates = blocks.filter(
      (block) =>
        block.kind === "text" &&
        !block.owner &&
        block.lines.length === 1 &&
        numeric.test((part.text_overrides.get(block) ?? "").trim()),
    );
    for (const lower of candidates) {
      if (!blocks.includes(lower)) continue;
      let value = part.text_overrides.get(lower).trim();
      const line = lines[lower.lines[0]],
        size = Math.max(...line.spans.map((span) => span.size));
      const lowerDigits = (raw[lower.lines[0]] ?? []).filter((glyph) =>
        /^\d$/.test(glyph.c),
      );
      if (!lowerDigits.length) continue;
      const digitBox = union(lowerDigits.map((glyph) => glyph.bbox)),
        baseline = lowerDigits[0].origin[1];
      const sign = /^[+−-]/.test(value)
        ? null
        : detachedSign(part, blocks, lines, lowerDigits[0], digitBox, size);
      if (sign) value = part.text_overrides.get(sign).trim() + value;
      if (!/^[+−-]/.test(value)) continue;
      const uppers = candidates.filter((upper) => {
        if (
          upper === lower ||
          !blocks.includes(upper) ||
          !digitsOnly.test(part.text_overrides.get(upper).trim()) ||
          lower.box[1] - upper.box[3] < 0 ||
          lower.box[1] - upper.box[3] > size
        )
          return false;
        const digits = (raw[upper.lines[0]] ?? []).filter((glyph) =>
          /^\d$/.test(glyph.c),
        );
        if (!digits.length) return false;
        const count = Math.min(digits.length, lowerDigits.length);
        return digits
          .slice(-count)
          .every(
            (glyph, index) =>
              Math.abs(
                glyph.origin[0] - lowerDigits.slice(-count)[index].origin[0],
              ) <=
              size * 0.2,
          );
      });
      if (uppers.length !== 1) continue;
      const upper = uppers[0],
        operands = sign ? [upper, sign, lower] : [upper, lower],
        box = union(operands.map((block) => block.box));
      const bars = strokes.filter(
        (path) =>
          Math.abs(path.box[3] - path.box[1]) <= 1 &&
          // Logical glyph boxes can overhang the rule, so start at the baseline.
          path.box[1] > baseline &&
          path.box[1] - lower.box[3] <= size &&
          // The rule may run under the digits alone or under the sign as well.
          path.box[0] >= box[0] - size &&
          path.box[0] <= digitBox[0] + size * 0.5 &&
          Math.abs(path.box[2] - box[2]) <= size,
      );
      if (
        bars.length !== 1 ||
        blocks.some(
          (block) =>
            !operands.includes(block) &&
            ["text", "equation"].includes(block.kind) &&
            box[0] < centre(block.box)[0] &&
            centre(block.box)[0] < box[2] &&
            box[1] < centre(block.box)[1] &&
            centre(block.box)[1] < box[3],
        )
      )
        continue;
      const top = part.text_overrides.get(upper).replace(/\s+/g, "");
      const bottom = value.replace(/\s+/g, "").replaceAll("−", "-");
      const columns = Math.max(top.length, bottom.length - 1);
      const topRow = ["", ...Array(columns - top.length).fill(""), ...top].join(
        " & ",
      );
      const bottomRow = [
        bottom[0],
        ...Array(columns - bottom.length + 1).fill(""),
        ...bottom.slice(1),
      ].join(" & ");
      const latex =
        "\\begin{array}{r" +
        "c".repeat(columns) +
        "}" +
        topRow +
        "\\\\" +
        bottomRow +
        "\\\\\\hline\\end{array}";
      const ids = operands.flatMap((block) => block.lines);
      removeBlocks(part, blocks, operands);
      recordMath(
        part,
        page,
        union([box, bars[0].ink]),
        ids,
        top + "\n" + bottom,
        latex,
        line.spans[0].font,
        size,
        [ownedRule(bars[0])],
      );
      excluded.add(bars[0].seqno);
    }
  }
  return excluded;
}
// A fraction set in prose: the numerator merges into the line after it and the
// denominator into the line before it. The two halves may lie in different
// parts when the numerator line starts above the question's first line.
function proseFraction(parts, page, lines, path) {
  const bar = path.box;
  const above = [],
    below = [],
    ends = [],
    starts = [],
    lone = [],
    leads = [];
  for (const part of parts) {
    const blocks = part.blocks.get(page) ?? [];
    for (const block of blocks) {
      if (
        block.kind !== "text" ||
        block.owner ||
        block.lines.length !== 1 ||
        part.formulas.has(block) ||
        block.box[1] > bar[1] ||
        block.box[3] < bar[1]
      )
        continue;
      const spans = lines[block.lines[0]].spans;
      const value = (part.text_overrides.get(block) ?? "").trim();
      // A numerator set as a line of its own over the bar (the z of
      // "sin⁻¹(" [z] over "w)."), and the line that leads up to the bar.
      const inked = spans.filter((span) => (span.decoded_text ?? span.text).trim());
      if (inked.length === 1) {
        const [number] = inked, digits = (number.decoded_text ?? number.text).trim(), y = number.origin[1],
          slack = /^\d+$/.test(digits) ? 1 : number.size * 0.25;
        if (/^(?:\d+|[\p{L}])$/u.test(digits) && value === digits && number.bbox[0] >= bar[0] - slack && number.bbox[2] <= bar[2] + slack &&
            barOffset(bar, number.bbox) < number.size * 0.25 && bar[1] - number.size < y && y < bar[1])
          lone.push({ part, blocks, block, number, digits });
      }
      if (inked.length && value) {
        const main = largest(inked);
        if (block.box[2] <= bar[0] + 1 && bar[0] - block.box[2] < main.size && main.origin[1] > bar[1] && main.origin[1] - bar[3] < 0.6 * main.size)
          leads.push({ part, block, prefix: value });
      }
      if (spans.length < 2) continue;
      for (const [number, neighbour] of [
        [spans[0], spans[1]],
        [spans.at(-1), spans.at(-2)],
      ]) {
        const digits = (number.decoded_text ?? number.text).trim(),
          box = number.bbox,
          // A letter's box runs wider than its ink (a symbol font's α).
          slack = /^\d+$/.test(digits) ? 1 : number.size * 0.25;
        if (
          !/^(?:\d+|[\p{L}])$/u.test(digits) ||
          // Smaller digits, or full-size digits raised or lowered off the line.
          (number.size >= 0.85 * neighbour.size &&
            Math.abs(number.origin[1] - neighbour.origin[1]) <
              number.size * 0.3) ||
          box[0] < bar[0] - slack ||
          box[0] >= box[2] ||
          box[2] > bar[2] + slack ||
          barOffset(bar, box) >= number.size * 0.25
        )
          continue;
        const y = number.origin[1];
        // The other way round: the sentence's line ends with the numerator
        // (a number or one letter: the α of "tan(β − α" over "2) in your
        // table.") and the next begins with the denominator.
        if (bar[1] - number.size < y && y < bar[1] && number === spans.at(-1) && spans.length > 1 && value.endsWith(digits) &&
            /[^\p{L}\p{N}]$/u.test(value.slice(0, -digits.length)) && /\p{L}{2}/u.test(value))
          ends.push({ part, block, number, digits, prefix: value.slice(0, -digits.length) });
        if (bar[3] < y && y < bar[3] + number.size * 1.5 && number === spans[0] && value.startsWith(digits) &&
            /^[^\p{L}\p{N}]/u.test(value.slice(digits.length)))
          starts.push({ part, blocks, block, number, digits, rest: value.slice(digits.length) });
        if (!/^\d+$/.test(digits)) continue;
        if (
          bar[1] - number.size < y &&
          y < bar[1] &&
          number === spans[0] &&
          value.startsWith(digits) &&
          /^(\s*[.,;:!?]|\s+\S.*)$/su.test(value.slice(digits.length))
        ) {
          const rest = value.slice(digits.length);
          above.push({
            part,
            blocks,
            block,
            number,
            digits,
            rest: /^\s*[.,;:!?]$/.test(rest) ? rest.trim() : rest,
          });
        }
        if (
          bar[3] < y &&
          y < bar[3] + number.size * 1.5 &&
          number === spans.at(-1) &&
          value.endsWith(digits) &&
          /\p{L}\s+$/u.test(value.slice(0, -digits.length))
        )
          below.push({
            part,
            block,
            number,
            digits,
            prefix: value.slice(0, -digits.length),
          });
      }
    }
  }
  const led = leads.filter(({ block }) => block !== lone[0]?.block && block !== starts[0]?.block);
  const apart = !ends.length && lone.length === 1 && starts.length === 1 && led.length === 1 && lone[0].block !== starts[0].block;
  if ((above.length !== 1 || below.length !== 1) && ((ends.length === 1 && starts.length === 1 && ends[0].block !== starts[0].block) || apart)) {
    const { part, block: base, prefix } = apart ? led[0] : ends[0], { number: top, digits: numerator } = apart ? lone[0] : ends[0],
      { part: tailPart, blocks: tailBlocks, block: tail, number: bottom, digits: denominator, rest } = starts[0];
    const fraction = numerator + "/" + denominator;
    base.box = union([base.box, tail.box, ...(apart ? [lone[0].block.box] : [])]);
    base.lines.push(...(apart ? lone[0].block.lines : []), ...tail.lines);
    removeBlocks(tailPart, tailBlocks, [tail]);
    if (apart) removeBlocks(lone[0].part, lone[0].blocks, [lone[0].block]);
    part.text_overrides.set(base, prefix + fraction + rest);
    part.formulas.set(base, [{
      start: Array.from(prefix).length,
      end: Array.from(prefix + fraction).length,
      latex: greekLatex(fractionLatex(numerator, denominator)),
      box: union([top.bbox, bottom.bbox, bar]),
      font_family: top.font,
      font_size: top.size,
      source_paths: [ownedRule(path)],
    }]);
    return true;
  }
  if (above.length !== 1 || below.length !== 1) return false;
  const { part: tailPart, blocks: tailBlocks, block: tail, number: top } =
      above[0],
    { part, block: base, number: bottom, prefix } = below[0];
  const numerator = above[0].digits,
    denominator = below[0].digits,
    punctuation = above[0].rest;
  const fraction = numerator + "/" + denominator,
    area = union([top.bbox, bottom.bbox, bar]);
  base.box = union([base.box, tail.box]);
  base.lines.push(...tail.lines);
  removeBlocks(tailPart, tailBlocks, [tail]);
  part.text_overrides.set(base, prefix + fraction + punctuation);
  part.formulas.set(base, [
    {
      start: Array.from(prefix).length,
      end: Array.from(prefix + fraction).length,
      latex: fractionLatex(numerator, denominator),
      box: area,
      font_family: top.font,
      font_size: top.size,
      source_paths: [ownedRule(path)],
    },
  ]);
  return true;
}
// Terms over and under a bar: decimals, powers and the four operators.
const superscripts = "⁰¹²³⁴⁵⁶⁷⁸⁹",
  fractionTerm =
    /^[+\-−]?\d+(?:\.\d+)?[⁰¹²³⁴-⁹]*(?:[+\-−×÷]\d+(?:\.\d+)?[⁰¹²³⁴-⁹]*)*$/u;
const latexPowers = (text) =>
  latexOperators(text).replace(
    /[⁰¹²³⁴-⁹]+/gu,
    (power) =>
      "^{" + Array.from(power, (digit) => superscripts.indexOf(digit)).join("") + "}",
  );
// A decimal point may be its own glyph, printed in the gap of a spaced number
// ("8 2" with "." above the space). Put it in the nearest gap, then drop spaces.
// A smaller digit block raised above the row's baseline is a power.
function rowValue(part, row, lines) {
  const span = (block) => lines[block.lines[0]].spans[0],
    size = Math.max(...row.map((block) => span(block).size)),
    baseline = Math.max(...row.map((block) => span(block).origin[1]));
  const texts = new Map(
    row.map((block) => {
      const text = part.text_overrides.get(block).trim(),
        { size: own, origin } = span(block);
      return [
        block,
        /^\d+$/.test(text) &&
        own < 0.85 * size &&
        origin[1] < baseline - own * 0.25
          ? Array.from(text, (digit) => superscripts[digit]).join("")
          : text,
      ];
    }),
  );
  const kept = [];
  for (const block of row) {
    const [x] = centre(block.box),
      host =
        texts.get(block) === "." &&
        row.find(
          (other) =>
            other !== block &&
            /\d\s+\d/.test(texts.get(other)) &&
            other.box[0] < x &&
            x < other.box[2],
        );
    if (!host) {
      kept.push(block);
      continue;
    }
    const text = Array.from(texts.get(host)),
      width = (host.box[2] - host.box[0]) / text.length;
    let best = -1;
    text.forEach((character, index) => {
      if (
        character === " " &&
        /\d/.test(text[index - 1] ?? "") &&
        /\d/.test(text[index + 1] ?? "") &&
        (best < 0 ||
          Math.abs(host.box[0] + (index + 0.5) * width - x) <
            Math.abs(host.box[0] + (best + 0.5) * width - x))
      )
        best = index;
    });
    if (best < 0) {
      kept.push(block);
      continue;
    }
    text[best] = ".";
    texts.set(host, text.join(""));
  }
  return kept
    .map((block) => texts.get(block))
    .join("")
    .replace(/\s+/g, "");
}
// A radical sign: "√", or an unread glyph of a maths extension font (where
// the in-house fonts keep their sized radicals) until glyph identity reads it.
const radicalSign = (glyph) => isRootSign(glyph.c) || (glyph.c === "\uFFFD" && /extn/i.test(glyph.font ?? ""));
export function stackedNumericFractions(page, lines, parts, paths, raw = {}) {
  const excluded = new Set();
  // Straight stroked or filled rules; curved bars need the full drawing adapter.
  // A rule of a ruled grid (a table's row rule) is never a bar.
  const gridRule = writtenGridRuleTest(paths);
  const signs = Object.values(raw).flat().filter((glyph) => glyph?.bbox && radicalSign(glyph)),
    drawn = paths.filter((path) => path.bbox && (path.paint === "stroke" || path.paint === "fill"));
  for (const path of rules(paths)) {
    const box = path.box;
    if (gridRule(box)) continue;
    const width = box[2] - box[0],
      height = box[3] - box[1];
    if (width < 4 || height > 1.5 || width < 6 * Math.max(height, 0.1))
      continue;
    // A rule starting at a radical sign's top is its vinculum (the √3 of
    // (2 − √3)/(1 − 2√3)), not a fraction bar.
    if (signs.some((sign) => Math.abs(sign.bbox[2] - box[0]) <= 1.5 && sign.bbox[1] - 1 <= box[1] && box[1] <= sign.bbox[3] + 1))
      continue;
    if (proseFraction(parts, page, lines, path)) {
      excluded.add(path.seqno);
      continue;
    }
    for (const part of parts) {
      const blocks = part.blocks.get(page) ?? [];
      const rows = [[], []];
      // A letter over or under the bar (the d and y of d²y/dx², the x of
      // 27/x²) makes it no numeric fraction: reading only its digits would
      // print another value.
      let letters = false;
      for (const block of blocks) {
        if (block.kind !== "text" || block.owner || block.lines.length !== 1)
          continue;
        const value = (part.text_overrides.get(block) ?? "").trim();
        const span = lines[block.lines[0]].spans[0],
          baseline = span.origin[1],
          size = span.size,
          row =
            box[1] - size * 1.5 <= baseline && baseline < box[1]
              ? 0
              : box[3] < baseline && baseline <= box[3] + size * 1.5
                ? 1
                : -1;
        if (row < 0) continue;
        // Only text centred over the bar's span counts: the prose row beside
        // a fraction shares the denominator's band, and a letter beside a
        // fractional exponent (x^{2/3}) is not over it.
        if (
          centre(block.box)[0] < box[0] - 1 ||
          centre(block.box)[0] > box[2] + 1
        )
          continue;
        if (!/^[\d+\-−×÷().\s⁰¹²³⁴-⁹]+$/u.test(value)) {
          if (value && block.box[2] - block.box[0] <= box[2] - box[0] + size) letters = true;
          continue;
        }
        rows[row].push(block);
      }
      if (letters) continue;
      // A larger number standing half its size or more over a small
      // numerator is the row above (the 0 of a case over the 1 of ¹⁄₈₁x²).
      const set = (block) => lines[block.lines[0]].spans[0];
      const close = [...rows[0]].sort((p, q) => set(q).origin[1] - set(p).origin[1])[0];
      if (close) rows[0] = rows[0].filter((block) => !aboveNumerator(set(block), set(close)));
      // Drawn ink among the parts (a radical drawn as strokes, another
      // radical's vinculum, a bracket) is structure no numeric fraction holds:
      // (5 + 6√5)/(6 + √5) read 5+65 over 6+5.
      const em = Math.max(11, ...rows.flat().map((block) => lines[block.lines[0]].spans[0].size));
      if (
        rows.flat().length &&
        drawn.some(
          ({ seqno, bbox }) =>
            seqno !== path.seqno &&
            bbox[0] >= box[0] - em * 0.3 &&
            bbox[2] <= box[2] + em * 0.3 &&
            bbox[1] >= box[1] - em * 1.5 &&
            bbox[3] <= box[3] + em * 1.5,
        )
      )
        continue;
      for (const row of rows) row.sort((a, b) => a.box[0] - b.box[0]);
      const values = rows.map((row) => rowValue(part, row, lines));
      if (!values.every((value) => /\d/.test(value) && fractionTerm.test(value)))
        continue;
      const consumed = rows.flat(),
        ids = consumed.flatMap((block) => block.lines);
      const size = Math.max(...ids.map((id) => lines[id].spans[0].size));
      const bounds = union([box, ...consumed.map((block) => block.box)]);
      removeBlocks(part, blocks, consumed);
      recordMath(
        part,
        page,
        bounds,
        ids,
        values.join("/"),
        fractionLatex(latexPowers(values[0]), latexPowers(values[1])),
        "Arial",
        size,
        [ownedRule(path)],
      );
      excluded.add(path.seqno);
      break;
    }
  }
  return excluded;
}
// A case fraction (⅙π, ⅔u, ⁵⁄₂a): a small numerator over a short bar and a
// small denominator under it, set inside a prose row. The bar is a thin rule,
// painted as a path or as a one-pixel image mask; stacked digits without one
// (the mass and atomic numbers of ¹₁p) are no fraction. MuPDF ends one line at
// the numerator and starts the next at the denominator (or the reverse), so
// the row arrives as two blocks, and each half was read as a script or a
// digit of the prose ("t = 1" for t = ⅙π). Join the blocks with the fraction
// between them. A letter printed against the fraction is what it multiplies
// (\frac{1}{6}π); a formula that ended on the numerator continues through the
// fraction. Runs after inline notation, which cannot place a "/" with no glyph.
// Returns the bars it consumed.
const scriptDigit = (char) => {
  const index = Math.max(raised.indexOf(char), lowered.indexOf(char));
  return index < 0 ? char : "0123456789+-"[index];
};
const inkOf = (glyphs) => (glyphs ?? []).filter((glyph) => glyph.c.trim());
// Where line k of a block starts in its text, matching the text's characters
// to the lines' glyphs (spacing ignored, Unicode scripts read as digits); -1
// when they do not match.
function lineStart(value, block, raw, k) {
  const plain = (char) => scriptDigit(char).replace(/[–−]/, "-"),
    chars = (ids) => ids.flatMap((id) => inkOf(raw[id]).flatMap((glyph) => Array.from(glyph.c))),
    places = Array.from(value)
      .map((char, index) => [plain(char), index])
      .filter(([char]) => char.trim());
  if (places.map(([char]) => char).join("") !== chars(block.lines).map(plain).join("")) return -1;
  return places[chars(block.lines.slice(0, k)).length]?.[1] ?? -1;
}
const italicGlyph = (glyph) => isItalic(glyph) || /slant/i.test(glyph.font ?? "");
export function caseFractions(page, lines, parts, raw, paths, images, excluded) {
  const consumed = [];
  const bars = [
    ...rules(paths).map((rule) => ({ seqno: rule.seqno, box: rule.ink })),
    ...images
      .filter((image) => image.kind !== "clipImageMask" && image.bbox)
      .map((image) => ({ seqno: image.seqno, box: image.visibleBox ?? image.bbox })),
  ]
    .filter(
      ({ seqno, box }) =>
        !excluded.has(seqno) &&
        box[3] - box[1] <= 1.5 &&
        box[2] - box[0] >= 2 &&
        box[2] - box[0] <= 30,
    )
    .sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0]);
  const textLines = (part) =>
    (part.blocks.get(page) ?? []).filter((block) => block.kind === "text" && !block.owner).flatMap((block) => block.lines);
  for (const bar of bars) {
    const [x0, top, x1, bottom] = bar.box,
      found = [[], []];
    let other = false;
    const loose = [];
    // The row's text size, for digits set as lines of their own.
    const across = (top + bottom) / 2,
      rowMain = Math.max(
        0,
        ...parts.flatMap(textLines).flatMap((id) => {
          const line = lines[id];
          if (!line || line.bbox[1] > across || line.bbox[3] < across) return [];
          const size = Math.max(...line.spans.map((span) => span.size));
          return line.bbox[2] >= x0 - size * 2 && line.bbox[0] <= x1 + size * 2 ? [size] : [];
        }),
      );
    for (const part of parts)
      for (const block of part.blocks.get(page) ?? []) {
        if (block.kind !== "text" || block.owner) continue;
        for (const id of block.lines) {
          const line = lines[id];
          if (!line) continue;
          const main = Math.max(rowMain, ...line.spans.map((span) => span.size));
          for (const glyph of inkOf(raw[id])) {
            const size = glyph.size,
              x = (glyph.bbox[0] + glyph.bbox[2]) / 2,
              y = glyph.origin[1];
            if (x < x0 - size * 0.15 || x > x1 + size * 0.15) continue;
            // The numerator stands on the bar; the denominator hangs below it.
            const zone =
              top - size * 0.7 <= y && y <= top + size * 0.1
                ? 0
                : bottom + size * 0.3 <= y && y <= bottom + size * 1.2
                  ? 1
                  : -1;
            if (zone < 0) continue;
            if (/^\d$/.test(glyph.c) && size < main * 0.85) found[zone].push({ part, block, id, glyph });
            // Other ink over the bar's own span (not a comma beside it) is not a case fraction.
            else if (x >= x0 && x <= x1) {
              other = true;
              loose.push(glyph);
            }
          }
        }
      }
    // A small fraction alone beside a graph (an axis label ½): digits
    // smaller than the page's text, each part a block of its own centred
    // over or under the bar, no row of text beside them. The numerator's
    // line may open with the label's sign and the denominator's end in the
    // letter it multiplies (−¼π), both standing on the bar's level.
    if (!rowMain && !found[0].length && !found[1].length) {
      const sizes = new Map();
      for (const id of parts.flatMap(textLines)) for (const span of lines[id]?.spans ?? [])
        sizes.set(Math.round(span.size * 2) / 2, (sizes.get(Math.round(span.size * 2) / 2) ?? 0) + Array.from(span.text).length);
      const body = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
      const halves = [0, 1].map((zone) => parts.flatMap((part) => (part.blocks.get(page) ?? []).flatMap((block) => {
        if (block.kind !== "text" || block.lines.length !== 1 || part.formulas.get(block)?.length) return [];
        const line = inkOf(raw[block.lines[0]]), sign = !zone && /^[−–-]$/.test(line[0]?.c ?? "") ? line[0] : null,
          letter = zone && line.length > 1 && /^\p{L}$/u.test(line.at(-1).c) ? line.at(-1) : null,
          ink = line.slice(sign ? 1 : 0, letter ? -1 : undefined), size = ink[0]?.size ?? 0, y = ink[0]?.origin[1], digits = ink.map((glyph) => glyph.c).join("");
        const bare = (value) => Array.from(value.replace(/\s/g, ""), scriptDigit).join("").replace(/[−–]/g, "-");
        if (!/^\d{1,3}$/.test(digits) || bare(part.text_overrides.get(block) ?? "") !== bare(line.map((glyph) => glyph.c).join("")) || size >= body * 0.85 ||
            (sign && !(sign.bbox[2] <= x0 + 0.5 && x0 - sign.bbox[2] < size * 0.5 && sign.origin[1] > across && sign.origin[1] - across < size * 0.8)) ||
            (letter && !(letter.size > size && letter.bbox[0] >= x1 - 0.5 && letter.bbox[0] - x1 < size * 0.5 && letter.origin[1] > across && letter.origin[1] - across < letter.size * 0.6)) ||
            ink.some((glyph) => glyph.size !== size || glyph.origin[1] !== y)) return [];
        const middle = (ink[0].bbox[0] + ink.at(-1).bbox[2]) / 2, width = ink.at(-1).bbox[2] - ink[0].bbox[0];
        if (Math.abs(middle - (x0 + x1) / 2) > size * 0.3 || x1 - x0 > width + size * 0.6 || x1 - x0 < width - size * 0.3) return [];
        return (zone ? bottom + size * 0.3 <= y && y <= bottom + size * 1.2 : top - size * 0.7 <= y && y <= top + size * 0.1)
          ? [{ part, block, ink, digits, size, sign, letter }] : [];
      })));
      const [[over], [under]] = halves;
      if (halves.every((list) => list.length === 1) && over.part === under.part && over.block.owner === under.block.owner && over.size === under.size &&
          loose.every((glyph) => over.ink.includes(glyph) || under.ink.includes(glyph))) {
        const { part, block } = over, [minus, letter] = [over.sign ? "−" : "", under.letter?.c ?? ""], text = minus + over.digits + "/" + under.digits + letter;
        part.text_overrides.set(block, text);
        part.formulas.set(block, [{ start: 0, end: text.length, latex: (minus && "-") + fractionLatex(over.digits, under.digits) + greekLatex(letter),
          box: union([bar.box, ...[over.sign, under.letter].filter(Boolean).map((glyph) => glyph.bbox), ...over.ink.map((glyph) => glyph.bbox), ...under.ink.map((glyph) => glyph.bbox)]), font_family: over.ink[0].font,
          font_size: over.size, bounds_evidence: "glyph_boxes", source_paths: [{ seqno: bar.seqno, role: "rule", box: bar.box }] }]);
        block.lines.push(...under.block.lines);
        block.box = union([block.box, under.block.box]);
        removeBlocks(part, part.blocks.get(page), [under.block]);
        excluded.add(bar.seqno);
        consumed.push(bar.seqno);
      }
      continue;
    }
    if (other || !found[0].length || !found[1].length) continue;
    // Each half is one run of consecutive glyphs in one line.
    const halves = found.map((items) => {
      const { id } = items[0],
        ink = inkOf(raw[id]),
        indices = items.map((item) => ink.indexOf(item.glyph)).sort((a, b) => a - b);
      if (items.some((item) => item.id !== id) || indices.some((index, k) => index !== indices[0] + k))
        return null;
      const glyphs = indices.map((index) => ink[index]);
      return {
        ...items[0],
        ink,
        glyphs,
        first: indices[0],
        last: indices.at(-1),
        digits: glyphs.map((glyph) => glyph.c).join(""),
        centre: (glyphs[0].bbox[0] + glyphs.at(-1).bbox[2]) / 2,
        width: glyphs.at(-1).bbox[2] - glyphs[0].bbox[0],
      };
    });
    const [over, under] = halves;
    if (!over || !under || over.block === under.block) continue;
    const em = over.glyphs[0].size;
    if (
      Math.abs(over.centre - under.centre) > em * 0.3 ||
      Math.abs(over.centre - (x0 + x1) / 2) > em * 0.3 ||
      x1 - x0 > Math.max(over.width, under.width) + em * 0.6
    )
      continue;
    // The row reads left block, fraction, right block: one half ends its
    // block's text and the other starts the next block's.
    const ends = (half) => half.block.lines.at(-1) === half.id && half.last === half.ink.length - 1,
      starts = (half) => half.block.lines[0] === half.id && half.first === 0,
      alone = (half) => half.block.lines.length === 1 && ends(half) && starts(half),
      // A raised sign may lead a numerator set alone (e^{−½x}).
      signed = (half) =>
        half.block.lines.length === 1 && ends(half) && half.first === 1 &&
        /^[−–+-]$/.test(half.ink[0].c) && half.ink[0].size < rowMain * 0.85;
    // A part set as a line of its own beside the row's line: the numerator
    // inside that line (the ⁴ of "√⁴ga." over a lone 3), or both parts
    // alone over a gap the line leaves (the 4 and 5 of "sin⁻¹( )").
    if (alone(under) && (alone(over) || !starts(over))) {
      const start = Math.min(x0, over.glyphs[0].bbox[0], under.glyphs[0].bbox[0]),
        end = Math.max(x1, over.glyphs.at(-1).bbox[2], under.glyphs.at(-1).bbox[2]);
      let host = null, a = -1, b = -1, places = null, lead = 0;
      const placed = (owner, block) => {
        const stored = owner.text_overrides.get(block) ?? "";
        lead = Array.from(stored).length - Array.from(stored.trimStart()).length;
        return inkPlaces(block, stored.trim(), raw);
      };
      if (!alone(over)) {
        places = placed(over.part, over.block);
        const first = places?.findIndex((place) => place.glyph === over.glyphs[0]) ?? -1;
        if (first >= 0 && over.glyphs.every((glyph, k) => places[first + k]?.glyph === glyph && places[first + k].index === places[first].index + k)) {
          host = { part: over.part, block: over.block };
          a = places[first].index + lead;
          b = a + over.glyphs.length - 1;
        }
      } else
        for (const owner of parts)
          for (const block of owner.blocks.get(page) ?? []) {
            if (host || block === over.block || block === under.block || block.kind !== "text" || block.owner) continue;
            const list = placed(owner, block);
            const k = list?.findIndex((place, j) => j + 1 < list.length && place.glyph.size >= rowMain * 0.85 &&
              list[j + 1].glyph.size >= rowMain * 0.85 && Math.abs(place.glyph.origin[1] - list[j + 1].glyph.origin[1]) < 0.1 * rowMain &&
              place.glyph.origin[1] > across && place.glyph.origin[1] - across < 0.6 * rowMain &&
              start - place.glyph.bbox[2] > -0.1 * em && start - place.glyph.bbox[2] < 0.4 * rowMain &&
              list[j + 1].glyph.bbox[0] - end > -0.1 * em && list[j + 1].glyph.bbox[0] - end < 0.4 * rowMain) ?? -1;
            if (k < 0) continue;
            places = list;
            host = { part: owner, block };
            a = list[k].index + lead + 1;
            b = list[k + 1].index + lead - 1;
          }
      if (!host) continue;
      const stored = Array.from(host.part.text_overrides.get(host.block) ?? ""), spans = host.part.formulas.get(host.block) ?? [];
      const fraction = over.digits + "/" + under.digits, frac = fractionLatex(over.digits, under.digits);
      // Under a drawn radical with the glyphs after it (√(4/3 ga)).
      const at = places.findIndex((place) => place.glyph === over.glyphs[0]);
      let from = a, to = b, latex = frac, area = [bar.box, ...over.glyphs.map((glyph) => glyph.bbox), ...under.glyphs.map((glyph) => glyph.bbox)];
      if (at > 0 && over.glyphs[0].radical && places[at - 1].c === "√") {
        let last = at + over.glyphs.length - 1;
        while (places[last + 1]?.glyph.radical && /^[\p{L}\d]$/u.test(places[last + 1].c) && places[last + 1].glyph.size >= rowMain * 0.85) last++;
        const rest = places.slice(at + over.glyphs.length, last + 1);
        from = places[at - 1].index + lead;
        to = places[last].index + lead;
        latex = rootLatex(frac + runLatex(rest.map((place) => place.glyph)));
        area = [...area, places[at - 1].glyph.bbox, ...rest.map((place) => place.glyph.bbox)];
        if (stored.slice(from, to + 1).some((c) => !c.trim())) continue;
      }
      if (spans.some((span) => span.start <= to && span.end > from)) continue;
      const inner = stored.slice(from, a).join("") + fraction + stored.slice(b + 1, to + 1).join(""),
        shift = Array.from(inner).length - (to + 1 - from);
      host.part.text_overrides.set(host.block, stored.slice(0, from).join("") + inner + stored.slice(to + 1).join(""));
      host.part.formulas.set(host.block, [
        ...spans.map((span) => (span.start > to ? { ...span, start: span.start + shift, end: span.end + shift } : span)),
        { start: from, end: from + Array.from(inner).length, latex: greekLatex(latex), box: union(area), font_family: over.glyphs[0].font,
          font_size: em, bounds_evidence: "glyph_boxes", source_paths: [{ seqno: bar.seqno, role: "rule", box: bar.box }] },
      ].sort((p, q) => p.start - q.start));
      for (const half of alone(over) ? [over, under] : [under]) {
        host.block.lines.push(...half.block.lines);
        host.block.box = union([host.block.box, half.block.box]);
        removeBlocks(half.part, half.part.blocks.get(page), [half.block]);
      }
      excluded.add(bar.seqno);
      consumed.push(bar.seqno);
      continue;
    }
    if (alone(under) || (over.part !== under.part && !alone(over) && !signed(over))) continue;
    const { part } = under,
      text = part.text_overrides,
      blocks = part.blocks.get(page);
    // A numerator set as a line of its own, even one placed in the part
    // before (y = 4e^{½t}, x^{5/2}), is an exponent: it joins the line that
    // ends, in a full-size letter, just before the bar and below it. The
    // denominator starts the next block, or the next line of that line's block.
    let lone = null,
      split = -1,
      left,
      right;
    // (A numerator alone may also stand over a denominator that ends its
    // base's own line, the 3 of "343 3": an exponent, read below.)
    const inLine = ends(under) && under.first > 0 && alone(over);
    if ((alone(over) || signed(over)) && !inLine) {
      const bases = [],
        from = Math.min(x0, over.ink[0].bbox[0]);
      for (const block of blocks) {
        if (block === over.block || block.kind !== "text" || block.owner) continue;
        block.lines.forEach((id, k) => {
          const glyph = inkOf(raw[id]).at(-1),
            size = glyph?.size ?? 0;
          if (
            !glyph ||
            !/^\p{L}$/u.test(glyph.c) ||
            size < rowMain * 0.85 ||
            from - glyph.bbox[2] < -size * 0.1 ||
            from - glyph.bbox[2] > size * 0.3 ||
            glyph.origin[1] - across < size * 0.4 ||
            glyph.origin[1] - across > size * 1.0
          )
            return;
          if (k === block.lines.length - 1 && block !== under.block && starts(under)) bases.push({ block, id });
          else if (block === under.block && block.lines[k + 1] === under.id && under.first === 0)
            bases.push({ block, id, inside: k + 1 });
        });
      }
      const loneText = (over.part.text_overrides.get(over.block) ?? "").trim();
      // A fraction that opens its row (⅓ × area of base × perpendicular
      // height): no ink stands left of it there, so its numerator, alone
      // over the denominator that starts the row's line, is no exponent.
      const opens = !bases.length && alone(over) && over.part === under.part && starts(under) && loneText === over.digits &&
        !parts.flatMap(textLines).some((line) => inkOf(raw[line]).some((glyph) => glyph.bbox[2] <= x0 + 0.5 &&
          glyph.origin[1] > across - 0.5 * rowMain && glyph.origin[1] < across + 1.2 * rowMain));
      if (opens) [left, right] = [over, under];
      else {
      if (bases.length !== 1 || Array.from(loneText).length !== over.digits.length + over.first) continue;
      const [{ block, id, inside }] = bases;
      if (inside) {
        split = lineStart(text.get(block) ?? "", block, raw, inside);
        if (split < 0) continue;
      }
      lone = over.block;
      const ink = [...inkOf(raw[id]), ...over.ink];
      left = { ...over, block, id, ink, first: ink.length - over.glyphs.length, last: ink.length - 1 };
      right = under;
      }
    } else if (ends(over) && starts(under)) [left, right] = [over, under];
    else if (ends(under) && starts(over)) [left, right] = [under, over];
    else continue;
    const overLeft = left.glyphs === over.glyphs,
      whole = Array.from(text.get(left.block) ?? ""),
      leftText =
        (split < 0 ? whole.join("") : whole.slice(0, split).join("")) +
        (lone ? (over.part.text_overrides.get(lone) ?? "").trim() : ""),
      rightText = split < 0 ? (text.get(right.block) ?? "") : whole.slice(split).join("");
    // The formulas of each side; a split block's are divided at the split.
    let leftSpans = part.formulas.get(left.block) ?? [],
      rightSpans = part.formulas.get(right.block) ?? [];
    if (split >= 0) {
      if (leftSpans.some((span) => span.start < split && span.end > split)) continue;
      rightSpans = leftSpans
        .filter((span) => span.start >= split)
        .map((span) => ({ ...span, start: span.start - split, end: span.end - split }));
      leftSpans = leftSpans.filter((span) => span.end <= split);
    }
    const trailing = Array.from(leftText.trimEnd()),
      leading = Array.from(rightText.trimStart()),
      lead = Array.from(rightText).length - leading.length;
    if (
      trailing.slice(-left.digits.length).map(scriptDigit).join("") !== left.digits ||
      leading.slice(0, right.digits.length).map(scriptDigit).join("") !== right.digits
    )
      continue;
    let prefix = trailing.slice(0, -left.digits.length).join("");
    const cut = trailing.length - left.digits.length;
    // A fraction in a script's place, wholly above the row's baseline
    // (y = x^{−2/3}), is the exponent of the letter before it, past a raised
    // sign. Otherwise it is read on the row.
    const rowSize = Math.max(...left.ink.map((glyph) => glyph.size)),
      row = left.ink.filter((glyph) => glyph.size >= rowSize * 0.85).map((glyph) => glyph.origin[1]).sort((a, b) => a - b),
      baseline = row[Math.floor(row.length / 2)];
    let power = null;
    // (Whichever half the base's line holds: the 3 of "6789 3" under a 1
    // that begins the next line.)
    const lifted = row.length && under.glyphs[0].origin[1] < baseline - rowSize * 0.15;
    if (lifted) {
      const signGlyph = left.ink[left.first - 1],
        // (A space the text has before the fraction, set small and tight, is no word gap.)
        tight = signGlyph && left.glyphs[0].bbox[0] - signGlyph.bbox[2] < rowSize * 0.15,
        chars = Array.from(tight ? prefix.trimEnd() : prefix),
        sign = signGlyph && signGlyph.size < rowSize * 0.85 && /^[−–+-]$/.test(signGlyph.c) ? (signGlyph.c === "+" ? "+" : "-") : "",
        base = left.ink[left.first - 1 - (sign ? 1 : 0)],
        word = left.ink[left.first - 2 - (sign ? 1 : 0)],
        at = chars.length - 1 - (sign ? 1 : 0);
      if (
        base &&
        /^\p{L}$/u.test(base.c) &&
        base.size >= rowSize * 0.85 &&
        chars[at] === base.c &&
        (!sign || /^[⁻⁺−–+-]$/.test(chars.at(-1))) &&
        // (An italic letter is a symbol of its own: the t of kt.)
        !(word && /^\p{L}$/u.test(word.c) && !italicGlyph(base) && base.bbox[0] - word.bbox[2] < rowSize * 0.15)
      ) {
        // (A formula already read that ends in the base, the y of "x = y",
        // takes the exponent on its last letter.)
        const covering = leftSpans.filter((span) => span.end > at && span.start < cut),
          ended = covering.length === 1 && covering[0].end === at + 1 && covering[0].latex.endsWith(base.c) && !/\\[A-Za-z]+$/.test(covering[0].latex) ? covering[0] : null;
        if (ended) leftSpans = leftSpans.filter((span) => span !== ended);
        if (!covering.length || ended)
          power = {
            start: ended ? ended.start : at,
            latex: (ended ? ended.latex : /[A-Za-z]/.test(base.c) && !italicGlyph(base) ? "\\mathrm{" + base.c + "}" : base.c) + "^{" + sign,
            box: ended?.box ?? base.bbox,
            raised: true,
          };
      }
      // (Or a whole number is the base: 6789^{⅓}.)
      else if (base && /^\d$/.test(base.c) && base.size >= rowSize * 0.85 && /^\d$/.test(chars[at] ?? "") &&
          Math.min(x0, over.glyphs[0].bbox[0], under.glyphs[0].bbox[0]) - base.bbox[2] < rowSize * 0.25) {
        const number = /(?:\d+\.)?\d+$/.exec(chars.slice(0, at + 1).join(""))[0], start = at + 1 - number.length;
        if (!leftSpans.some((span) => span.end > start && span.start < cut))
          power = { start, latex: number + "^{" + sign, box: union(left.ink.slice(left.first - (sign ? 1 : 0) - number.length, left.first).map((glyph) => glyph.bbox)), raised: true };
      }
    }
    if (power?.raised) prefix = prefix.trimEnd();
    if (inLine && !power?.raised) continue;
    // A fraction hanging from the baseline against a letter that starts a
    // word is its subscript: a quantity's symbol (the half-life t½), italic
    // whatever its font's name says.
    if (overLeft && !lone && !power && row.length && top >= baseline - rowSize * 0.1) {
      const base = left.ink[left.first - 1],
        word = left.ink[left.first - 2],
        at = Array.from(prefix).length - 1;
      if (
        base &&
        /^\p{L}$/u.test(base.c) &&
        base.size >= rowSize * 0.85 &&
        over.glyphs[0].bbox[0] - base.bbox[2] < rowSize * 0.25 &&
        Array.from(prefix)[at] === base.c &&
        !(word && /^\p{L}$/u.test(word.c) && base.bbox[0] - word.bbox[2] < rowSize * 0.15) &&
        !leftSpans.some((span) => span.end > at && span.start < cut)
      )
        power = { start: at, latex: base.c + "_{", box: base.bbox };
    }
    if (lone && !power?.raised) continue;
    // A word gap before the fraction that the text lost ("is" then the
    // denominator); a sign or relation keeps the text's own spacing.
    const before = left.ink[left.first - 1],
      start = Math.min(x0, over.glyphs[0].bbox[0], under.glyphs[0].bbox[0]),
      end = Math.max(x1, over.glyphs.at(-1).bbox[2], under.glyphs.at(-1).bbox[2]);
    if (!power && before && /[\p{L}\p{N}]$/u.test(prefix) && start - before.bbox[2] > before.size * 0.15) prefix += " ";
    // A letter against the fraction, and not starting a word, is its variable.
    const next = right.ink[right.last + 1],
      after = right.ink[right.last + 2],
      letter =
        !power &&
        next &&
        Array.from(next.c).length === 1 &&
        /\p{L}/u.test(next.c) &&
        // Full size, not another script.
        next.size >= em * 1.1 &&
        next.bbox[0] - end <= em * 0.35 &&
        leading[right.digits.length] === next.c &&
        (!after || !/\p{L}/u.test(after.c) || after.bbox[0] - next.bbox[2] > next.size * 0.12) &&
        // A letter carrying a script, in its line or set as a line of its
        // own (⅜x^{5/2}), is not split from it.
        !Object.values(raw).some((glyphs) =>
          (glyphs ?? []).some(
            (glyph) =>
              glyph.c.trim() &&
              glyph.size < next.size * 0.85 &&
              glyph.bbox[0] - next.bbox[2] > -next.size * 0.1 &&
              glyph.bbox[0] - next.bbox[2] < next.size * 0.25 &&
              Math.abs(glyph.origin[1] - next.origin[1]) >= next.size * 0.15 &&
              Math.abs(glyph.origin[1] - next.origin[1]) <= next.size * 0.75,
          ),
        )
          ? next.c
          : "";
    // An exponent goes on past the denominator in raised small glyphs
    // (e^{½t}); a smaller glyph set lower against the last is its subscript
    // (e^{−½x_n}).
    const more = [];
    if (power?.raised)
      for (let k = right.last + 1; k < right.ink.length; k++) {
        const glyph = right.ink[k],
          previous = right.ink[k - 1],
          char = leading[right.digits.length + more.length] ?? "",
          lower =
            more.length > 0 &&
            glyph.size < previous.size * 0.85 &&
            glyph.origin[1] - previous.origin[1] >= previous.size * 0.15;
        if (
          glyph.size >= rowSize * 0.85 ||
          baseline - glyph.origin[1] < rowSize * 0.15 ||
          glyph.bbox[0] - previous.bbox[2] > glyph.size * 0.25 ||
          !/^[\p{L}\d]$/u.test(glyph.c) ||
          (scriptDigit(char) !== glyph.c && char.normalize("NFKC") !== glyph.c)
        )
          break;
        more.push({ glyph, lower });
      }
    const moreLatex = more
        .map(({ glyph, lower }, k) =>
          (lower && !more[k - 1]?.lower ? "_{" : "") + runLatex([glyph]) + (lower && !more[k + 1]?.lower ? "}" : ""))
        .join(""),
      bound = letter || leading.slice(right.digits.length, right.digits.length + more.length).join(""),
      // A space the text has and the page has not, before punctuation.
      tight =
        !bound &&
        /^\s/.test(leading.slice(right.digits.length).join("")) &&
        next &&
        /^[^\p{L}\p{N}]$/u.test(next.c) &&
        next.bbox[0] - end < next.size * 0.15
          ? leading.slice(right.digits.length).join("").match(/^\s+/)[0].length
          : 0;
    const kept = leading.slice(right.digits.length + bound.length + tight).join(""),
      restFrom = lead + right.digits.length + bound.length + tight,
      // The word gap after a bound letter, when the text lost it ("πis").
      gap =
        letter && after && /^\S/.test(kept) && /\p{L}/u.test(after.c) && after.bbox[0] - next.bbox[2] > next.size * 0.15
          ? " "
          : "",
      rest = gap + kept;
    const fraction = over.digits + "/" + under.digits,
      frac = fractionLatex(over.digits, under.digits),
      latex = power
        ? power.latex + frac + moreLatex + "}"
        : frac + (letter && /[A-Za-z]/.test(letter) && !italicGlyph(next) ? "\\mathrm{" + letter + "}" : letter),
      head = power ? power.start : Array.from(prefix).length,
      tail = Array.from(prefix + fraction + bound).length,
      // Where the right block's remaining text, and its formulas, move to.
      shift = Array.from(prefix + fraction + bound + gap).length - restFrom,
      area = union([bar.box, ...over.glyphs.map((glyph) => glyph.bbox), ...under.glyphs.map((glyph) => glyph.bbox),
        ...(letter ? [next.bbox] : []), ...(power ? [power.box] : []), ...more.map(({ glyph }) => glyph.bbox)]);
    const formulas = [];
    let carried = null;
    for (const span of leftSpans) {
      if (span.end <= cut) formulas.push(span);
      else if (!power && span.start < cut && span.end === trailing.length && span.latex.endsWith(left.digits) && overLeft && !lone)
        carried = span;
    }
    const own = { seqno: bar.seqno, role: "rule", box: bar.box };
    formulas.push(
      carried
        ? {
            ...carried,
            end: tail,
            latex: greekLatex(carried.latex.slice(0, -left.digits.length) + latex),
            box: union([carried.box, area]),
            source_paths: [...(carried.source_paths ?? []), own],
          }
        : {
            start: head,
            end: tail,
            latex: greekLatex(latex),
            box: area,
            font_family: over.glyphs[0].font,
            font_size: em,
            bounds_evidence: "glyph_boxes",
            source_paths: [own],
          },
    );
    for (const span of rightSpans)
      if (span.start >= restFrom) formulas.push({ ...span, start: span.start + shift, end: span.end + shift });
    text.set(left.block, prefix + fraction + bound + rest);
    part.formulas.set(left.block, formulas.sort((a, b) => a.start - b.start));
    const at = left.block.lines.indexOf(left.id) + 1;
    left.block.lines =
      split < 0
        ? [...left.block.lines, ...(lone ? lone.lines : []), ...right.block.lines]
        : [...left.block.lines.slice(0, at), ...lone.lines, ...left.block.lines.slice(at)];
    left.block.box = union([left.block.box, right.block.box, bar.box, ...(lone ? [lone.box] : [])]);
    const removed = [...(split < 0 ? [[part, right.block]] : []), ...(lone ? [[over.part, lone]] : [])];
    for (const [owner, block] of removed) {
      const list = owner.blocks.get(page);
      list.splice(list.indexOf(block), 1);
      owner.text_overrides.delete(block);
      owner.formulas.delete(block);
    }
    excluded.add(bar.seqno);
    consumed.push(bar.seqno);
  }
  return consumed;
}
export function splitArithmetic(page, lines, parts, raw) {
  for (const part of parts) {
    const blocks = part.blocks.get(page) ?? [],
      rows = new Map();
    for (const block of blocks) {
      if (block.kind !== "text" || block.owner || block.lines.length !== 1)
        continue;
      const line = lines[block.lines[0]],
        value = (part.text_overrides.get(block) ?? "").trim();
      if (value !== normalize(line) || !/^[\d+\-−×÷\s]+$/.test(value)) continue;
      const baseline = Math.round(line.spans[0].origin[1] * 10) / 10;
      if (
        !line.spans.every(
          (span) => Math.round(span.origin[1] * 10) / 10 === baseline,
        )
      )
        continue;
      if (!rows.has(baseline)) rows.set(baseline, []);
      rows.get(baseline).push(block);
    }
    for (const row of rows.values()) {
      if (row.length < 3) continue;
      const bounds = union(row.map((block) => block.box));
      if (
        blocks.some(
          (block) =>
            ["text", "equation"].includes(block.kind) &&
            !row.includes(block) &&
            bounds[0] < centre(block.box)[0] &&
            centre(block.box)[0] < bounds[2] &&
            bounds[1] < centre(block.box)[1] &&
            centre(block.box)[1] < bounds[3],
        )
      )
        continue;
      const spans = row
        .flatMap((block) => {
          const line = lines[block.lines[0]],
            anchors = raw[block.lines[0]];
          return anchors?.length
            ? anchors
                .filter((g) => g.c.trim())
                .map((g) => ({
                  text: g.c,
                  decoded_text: g.c,
                  bbox: g.bbox,
                  origin: g.origin,
                  font: line.spans[0].font,
                  size: line.spans[0].size,
                }))
            : line.spans.filter((span) => span.text.trim());
        })
        .sort((a, b) => a.origin[0] - b.origin[0]);
      const size = Math.max(...spans.map((span) => span.size));
      if (
        spans
          .slice(1)
          .some(
            (span, index) => span.bbox[0] - spans[index].bbox[2] > size * 0.6,
          )
      )
        continue;
      const text = spans
        .map((span) => normalize({ spans: [span] }))
        .join("")
        .replaceAll("-", "−");
      if (!/^[+−]?\d+(?:[+−×÷][+−]?\d+)+$/.test(text) || !/[×÷]/.test(text))
        continue;
      const ids = row.map((block) => block.lines[0]);
      removeBlocks(part, blocks, row);
      recordMath(
        part,
        page,
        bounds,
        ids,
        text,
        latexOperators(text),
        spans[0].font,
        size,
      );
    }
  }
}

// An equation editor sets each run of an inline formula as a text object of
// its own ("2", "tan", "x", "=", "( )x"), so the text route holds one block
// per run. Blocks of one row (one baseline and size) that touch, under half
// an em apart and none overlapping another, are one line of text when one of
// them is maths alone (no word of three letters but a function name). Their
// formulas move with their text. A run whose glyphs interleave, "( )" drawn
// round the x of f(x), is set in glyph order after its variables are read
// (inlineRowOrder), since they are matched to the text in source order.
// Modulus signs drawn as rules on the row (drawnBars) are written there too.
const proseRun = (text) => /[A-Za-z]{3}/.test(text.replace(new RegExp(mathFunctions.join("|"), "g"), ""));
const pendingOrder = new WeakMap(), pendingBars = new WeakMap(), joinedRows = new WeakMap();
function rowOf(block, lines, raw, read = []) {
  const spans = block.lines.flatMap((id) => lines[id]?.spans ?? []).filter((span) => (span.decoded_text ?? span.text).trim());
  if (!spans.length) return null;
  // Enlarged brackets alone ("(" at 14.8 pt around runs of 11 pt) do not set
  // the row's size: its other runs would all read as scripts.
  const main = largest(spans), size = main.size;
  // A full-size span may begin with a space set on the script before it
  // (the " =" after the 1 of u₁): the baseline is then a full-size glyph's.
  const plain = spans.find((span) => span.size >= size && /^\S/u.test(span.decoded_text ?? span.text));
  const baseline = plain?.origin[1] ?? inkOfBlock(block, raw).find((g) => g.size >= 0.85 * size)?.origin[1] ?? main.origin[1];
  // Every run on that row: full-size runs on its baseline, scripts beside them.
  // (The parts of a fraction already read stand off the row in its box.)
  const held = (span) => read.some((box) => box && centre(span.bbox)[0] >= box[0] - 1 && centre(span.bbox)[0] <= box[2] + 1 &&
    span.origin[1] >= box[1] - 1 && span.origin[1] <= box[3] + 1);
  if (spans.some((span) => !held(span) && (span.origin[1] < baseline - 0.9 * size || span.origin[1] > baseline + 0.5 * size))) return null;
  return { size, baseline };
}
// The source text of interleaved runs (blocks whose spans overlap, or a
// block whose glyphs step back) and the same in glyph order, with where each
// source character goes and its glyph. The ink of each block's lines, in
// turn, is its text, character for character (a script digit written in
// Unicode stands for its glyph), in Latin or Greek letters, digits and signs.
// Only full-size glyphs side by side change places (an x drawn after the ")"
// it sits before); small scripts stacked over each other (a nuclide's) and
// glyphs drawn over each other keep their order. Across interleaved runs a
// script moves too (the italic v drawn inside "ms⁻¹"; the 2 of u_{2n} drawn
// after its n), unless it changes places with a script on another level.
// Scripts brought together after an italic letter there are its script.
const plainChar = (c) => {
  const index = Math.max(raised.indexOf(c), lowered.indexOf(c));
  return index < 0 ? c.replace(/[–−]/, "-") : "0123456789+-"[index];
};
function inkPlaces(block, value, raw, slashes = false) {
  const places = Array.from(value).flatMap((c, index) => (c.trim() ? [{ index, c }] : []));
  // A label cut from the start of the block's line leaves its glyphs first.
  // A mark cut from the end of the line ("… of the car. [3]") leaves its
  // glyphs last, clear to the right of the rest: the text is then
  // matched from the line's start.
  const ink = block.lines.flatMap((id) => (raw[id] ?? []).filter((g) => g.c.trim())),
    same = (list) => list.length === places.length && list.every((g, k) => Array.from(g.c).length === 1 && plainChar(g.c) === plainChar(places[k].c)),
    tail = places.length && ink.length > places.length ? ink.slice(ink.length - places.length) : ink,
    lead = ink.slice(0, places.length), edge = Math.max(...lead.map((g) => g.bbox[2])),
    glyphs = !same(tail) && ink.length > places.length && same(lead) && ink.slice(places.length).every((g) => g.bbox[0] >= edge + 0.3 * g.size) ? lead : tail;
  if (!same(glyphs) && ink.length >= places.length) {
    // A row written in glyph order (inlineRowOrder) from interleaved lines,
    // all on one baseline: its ink from left to right.
    const size = Math.max(...ink.map((g) => g.size)), full = ink.filter((g) => g.size >= 0.85 * size),
      ordered = [...ink].sort((a, b) => a.origin[0] - b.origin[0]).slice(ink.length - places.length);
    if (full.every((g) => Math.abs(g.origin[1] - full[0].origin[1]) <= 0.2 * size) && same(ordered)) return places.map((place, k) => ({ ...place, glyph: ordered[k] }));
  }
  if (!same(glyphs)) {
    // The "/" of a fraction already read into the text has no glyph: the
    // rest is matched around it, from the end (a cut label leads the ink).
    if (!slashes || !places.some((place) => place.c === "/")) return null;
    const matched = [];
    let k = ink.length - 1;
    for (let j = places.length - 1; j >= 0; j--) {
      const g = ink[k];
      if (g && Array.from(g.c).length === 1 && plainChar(g.c) === plainChar(places[j].c)) matched.unshift({ ...places[j], glyph: ink[k--] });
      else if (places[j].c !== "/") return null;
    }
    return matched;
  }
  return places.map((place, k) => ({ ...place, glyph: glyphs[k] }));
}
// Whether a small glyph has another drawn over or under it (the digits of
// a case fraction, 55 over 27): no script.
const stackedOn = (glyph, raw, em) => Object.values(raw).some((glyphs) => glyphs.some((o) => o !== glyph && o.size < 0.85 * em &&
  o.c.trim() && o.c !== "\ufffd" && o.bbox[0] < glyph.bbox[2] && glyph.bbox[0] < o.bbox[2] && Math.abs(o.origin[1] - glyph.origin[1]) > 0.3 * em &&
  Math.abs(o.origin[1] - glyph.origin[1]) < 1.2 * em));
function glyphOrder(members, raw, text, values = new Map(), baseline = null) {
  const ink = [], chars = [];
  for (const block of members) {
    const value = (values.get(block) ?? text.get(block)).trim(), places = inkPlaces(block, value, raw), glyphs = places?.map((place) => place.glyph);
    if (!places || glyphs.some((g) => !/^[\p{Script=Latin}\p{Script=Greek}\p{N}\p{P}\p{S}]$/u.test(g.c))) return null;
    if (chars.length) chars.push([" ", null]);
    let k = 0;
    for (const c of Array.from(value)) chars.push([c, c.trim() ? glyphs[k++] : null]);
    ink.push(...glyphs);
  }
  // (Origins a hair apart keep their printed order: the widthless second
  // letter of a ligature, fl of "inflation", can stand 0.01 pt past the next.)
  const order = [...ink].sort((a, b) => Math.abs(a.origin[0] - b.origin[0]) < 0.05 ? 0 : a.origin[0] - b.origin[0]);
  // Runs that only touch (the "a" and ")²" of (x + a)², each a line of its
  // own, their boxes a hair over each other) are read in order as they are.
  if (members.length < 2 && order.every((g, i) => g === ink[i])) return null;
  const em = Math.max(...ink.map((g) => g.size)), at = new Map(), shown = new Map(chars.filter(([, g]) => g).map(([c, g]) => [g, c]));
  const rank = new Map(order.map((g, i) => [g, i])), width = (g) => g.bbox[2] - g.bbox[0], small = (g) => g.size < 0.85 * em;
  for (const [i, a] of ink.entries())
    for (const b of ink.slice(i + 1))
      if (rank.get(a) > rank.get(b) && ((members.length > 1 ? small(a) && small(b) && Math.abs(a.origin[1] - b.origin[1]) > 0.1 * em
        : small(a) || small(b)) || Math.min(a.bbox[2], b.bbox[2]) - Math.max(a.bbox[0], b.bbox[0]) > 0.5 * Math.min(width(a), width(b)))) return null;
  let target = "";
  for (const [i, g] of order.entries()) {
    const gap = i ? g.bbox[0] - order[i - 1].bbox[2] : 0;
    if (i && gap >= 0.1 * em && !/[([]/.test(order[i - 1].c) && !/[)\],.′″]/.test(g.c) && g.size >= 0.85 * em &&
        !(g.c === "(" && /\p{L}/u.test(order[i - 1].c) && gap < 0.25 * em)) target += " ";
    // A script digit or sign written plain (its span's origin a space's on
    // the baseline) is written in Unicode on its side.
    const lift = baseline === null || !small(g) || stackedOn(g, raw, em) ? 0 : baseline - g.origin[1], c = shown.get(g);
    at.set(g, Array.from(target).length);
    target += /^[0-9+\-−–]$/.test(c) && Math.abs(lift) >= 0.12 * em && Math.abs(lift) <= 0.9 * em
      ? (lift > 0 ? raised : lowered)["0123456789+-".indexOf(c.replace(/[–−]/, "-"))] : c;
  }
  const shownAt = Array.from(target), scripts = [], places = order.map((g) => ({ index: at.get(g), c: shownAt[at.get(g)], glyph: g }));
  const memberOf = new Map(members.flatMap((block, k) => inkOfBlock(block, raw).map((g) => [g, k])));
  for (const [i, base] of order.entries()) {
    const found = !small(base) && orderBase(places, i);
    if (!found) continue;
    const run = [], shift = (g) => base.origin[1] - g.origin[1];
    for (const g of order.slice(i + 1)) {
      const before = run.at(-1) ?? base;
      if (!small(g) || Math.abs(shift(g)) < 0.12 * em || Math.abs(shift(g)) > 0.9 * em || (run.length && shift(g) > 0 !== shift(run[0]) > 0) ||
          g.bbox[0] - before.bbox[2] >= 0.25 * em || !/^[\p{Script=Latin}\p{Script=Greek}\d+\-−–]$/u.test(plainChar(g.c)) || stackedOn(g, raw, em)) break;
      run.push(g);
    }
    if (run.some((g, k) => ink.indexOf(g) !== ink.indexOf(base) + k + 1 || memberOf.get(g) !== memberOf.get(base)))
      scripts.push(scriptSpan({ latex: found.latex, glyph: base }, shift(run[0]) > 0, "", runLatex(run), run.map((g) => g.bbox),
        found.place.index, at.get(run.at(-1)) + 1, base.size));
  }
  return {
    places,
    source: chars.map(([c]) => c).join(""),
    text: target,
    map: chars.map(([, g]) => (g ? at.get(g) : -1)),
    glyphs: chars.map(([, g]) => g),
    scripts,
  };
}
// The base of a script at a place of a row set in glyph order: an italic
// letter or an upright function name.
function orderBase(places, k) {
  const found = /^\p{L}$/u.test(places[k]?.c ?? "") ? baseRange(places, k) : null;
  return found && (found.place !== places[k] || italicGlyph(places[k].glyph)) ? found : null;
}
// Modulus signs drawn as thin upright rules on a row of text (y = |2x + 1|,
// 4|4x + 5| > 5|4 − 4x²|): solid, at most 0.12 em wide and 0.8–1.6 em tall,
// centred on the middle of a lower-case letter of the row, clear of its ink
// and of other kinds of block, with no other drawn path at either end (a
// table's or a frame's rule; a copy painted over it is the same sign). They
// pair off left to right, under 8 em apart with ink between, all or none on
// a row. A sign inside a block's ink is that block's (its "in").
const solidPath = (path) => path.segments?.length && path.segments.filter(([op]) => op === "M").length === 1 &&
  path.segments.every(([op]) => "MLZ".includes(op)) && path.segments.length <= 6;
// Whether a path's outline comes within r of a point (a frame or a shading
// round the sign does not; curves are taken through their control points).
function reaches(path, [px, py], r) {
  const runs = [];
  for (const [op, ...v] of path.segments ?? []) {
    if (op === "M" || !runs.length) runs.push([]);
    const run = runs[runs.length - 1];
    if (op === "Z") run.push(...run.slice(0, 1));
    else for (let k = 0; k + 1 < v.length; k += 2) run.push(transformPoint([v[k], v[k + 1]], path.matrix ?? [1, 0, 0, 1, 0, 0]));
  }
  return runs.some((run) => run.some((a, k) => {
    const b = run[k + 1] ?? a, dx = b[0] - a[0], dy = b[1] - a[1], length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / length)) : 0;
    return Math.hypot(a[0] + t * dx - px, a[1] + t * dy - py) <= r;
  }));
}
// The paths that may be such signs, told before artwork is placed so that
// no figure takes them (the two bars of "Find |p|." made a figure and the
// text read "Find p ."): solid uprights of a sign's size on the middle of a
// line's lower-case letters, between characters of that line no more than
// 1.5 em away on each side, with no other path at either end.
export function textBarPaths(paths, raw) {
  const drawn = paths.filter((path) => path.paint !== "endPath" && path.bbox), ink = Object.values(raw).flat().filter((g) => g.c.trim() && g.bbox);
  const found = new Set();
  for (const path of drawn) {
    if (!solidPath(path)) continue;
    const [x0, y0, x1, y1] = path.bbox, x = (x0 + x1) / 2;
    if (x1 - x0 > 2 || y1 - y0 < 4 || y1 - y0 > 40) continue;
    const beside = ink.filter((g) => g.origin[1] > y0 && g.origin[1] < y1 && y1 - y0 >= 0.8 * g.size && y1 - y0 <= 1.6 * g.size &&
      x1 - x0 <= 0.12 * g.size && Math.abs((y0 + y1) / 2 - g.origin[1] + 0.3 * g.size) <= 0.25 * g.size && Math.abs((g.bbox[0] + g.bbox[2]) / 2 - x) <= 2 * g.size);
    const em = beside[0]?.size;
    if (!em || beside.some((g) => g.bbox[0] + 0.05 * em < x && g.bbox[2] - 0.05 * em > x) ||
        !beside.some((g) => g.bbox[2] <= x + 0.05 * em && x - g.bbox[2] <= 1.5 * em) || !beside.some((g) => g.bbox[0] >= x - 0.05 * em && g.bbox[0] - x <= 1.5 * em)) continue;
    const copy = (o) => o.bbox.every((v, k) => Math.abs(v - path.bbox[k]) < 0.1 * em);
    if (drawn.some((o) => o !== path && !copy(o) && [y0, y1].some((y) => o.bbox[0] < x + 0.15 * em && o.bbox[2] > x - 0.15 * em &&
        o.bbox[1] < y + 0.15 * em && o.bbox[3] > y - 0.15 * em && reaches(o, [x, y], 0.15 * em)))) continue;
    for (const o of drawn) if (o === path || copy(o)) found.add(o.seqno);
  }
  return found;
}
function drawnBars(paths, blocks, rows, raw) {
  const drawn = paths.filter((path) => path.paint !== "endPath" && path.bbox);
  const inkOf = new Map([...rows.keys()].map((block) => [block, block.lines.flatMap((id) => (raw[id] ?? []).filter((g) => g.c.trim()))]));
  const found = [];
  for (const path of drawn) {
    if (!solidPath(path)) continue;
    const [x0, y0, x1, y1] = path.bbox, x = (x0 + x1) / 2, middle = (y0 + y1) / 2;
    const near = (block) => Math.max(block.box[0] - x, x - block.box[2], 0);
    const [host, row] = [...rows].filter(([block, { size, baseline }]) => baseline > y0 && baseline < y1 &&
        y1 - y0 >= 0.8 * size && y1 - y0 <= 1.6 * size && x1 - x0 <= 0.12 * size &&
        Math.abs(middle - baseline + 0.3 * size) <= 0.25 * size && near(block) < size)
      .sort(([a], [b]) => near(a) - near(b))[0] ?? [];
    if (!host) continue;
    const em = row.size, copy = (o) => o.bbox.every((v, k) => Math.abs(v - path.bbox[k]) < 0.1 * em);
    if (found.some((bar) => copy({ bbox: bar.box }))) continue;
    if (drawn.some((o) => o !== path && !copy(o) && [y0, y1].some((y) => o.bbox[0] < x + 0.15 * em && o.bbox[2] > x - 0.15 * em &&
        o.bbox[1] < y + 0.15 * em && o.bbox[3] > y - 0.15 * em && reaches(o, [x, y], 0.15 * em)))) continue;
    if (blocks.some((block) => block.kind !== "text" && block.box[0] < x && block.box[2] > x && block.box[1] < middle && block.box[3] > middle))
      continue;
    const onRow = [...rows.keys()].filter((block) => block.choice === host.choice && Math.abs(rows.get(block).baseline - row.baseline) <= 0.15 * em);
    if (onRow.some((block) => inkOf.get(block).some((g) => g.bbox[0] + 0.05 * em < x && g.bbox[2] - 0.05 * em > x))) continue;
    const inside = onRow.find((block) => inkOf.get(block).some((g) => g.bbox[2] <= x) && inkOf.get(block).some((g) => g.bbox[0] >= x));
    found.push({ box: path.bbox, x, row, choice: host.choice, onRow, in: inside ?? null });
  }
  const bars = [];
  for (const bar of found) {
    if (bars.includes(bar)) continue;
    const em = bar.row.size, row = found.filter((o) => o.choice === bar.choice && Math.abs(o.row.baseline - bar.row.baseline) <= 0.15 * em)
      .sort((a, b) => a.x - b.x);
    const pairs = row.length % 2 ? [] : row.flatMap((o, k) => (k % 2 ? [] : [[o, row[k + 1]]]));
    if (row.length % 2 || pairs.some(([a, b]) => b.x - a.x > 8 * em ||
        !a.onRow.some((block) => inkOf.get(block).some((g) => centre(g.bbox)[0] > a.x && centre(g.bbox)[0] < b.x)))) {
      // Signs that do not pair are each a sign alone (the "such that" of
      // {x | x is a positive integer}) where characters of the row stand on
      // both sides within 1.5 em; otherwise the row has none.
      const sided = (o) => [(g) => o.x - g.bbox[2], (g) => g.bbox[0] - o.x].every((gap) =>
        o.onRow.some((block) => inkOf.get(block).some((g) => gap(g) >= -0.05 * em && gap(g) <= 1.5 * em)));
      const lone = row.every(sided);
      bars.push(...row.map((o) => Object.assign(o, lone ? { lone: true, open: false, partner: o, key: [o] } : { failed: true })));
      continue;
    }
    for (const [a, b] of pairs) Object.assign(a, { open: true, partner: b, key: row }), Object.assign(b, { open: false, partner: a, key: row });
    bars.push(...row);
  }
  return bars.filter((bar) => !bar.failed);
}
// Where a sign inside a block goes in its text: the spaces between the
// characters of the glyphs either side give way to "|", with a word space
// outside it where the gap is at least 0.2 em. Null when the block's ink is
// not its text in order.
function barEdit(bar, block, value, raw, offset) {
  const places = inkPlaces(block, value, raw), em = bar.row.size;
  if (!places || places.some((place, k) => k && place.glyph.origin[0] < places[k - 1].glyph.origin[0])) return null;
  const k = places.findIndex((place, j) => place.glyph.bbox[2] <= bar.x && places[j + 1]?.glyph.bbox[0] >= bar.x);
  if (k < 0) return null;
  const before = places[k], after = places[k + 1], chars = Array.from(value);
  if (chars.slice(before.index + 1, after.index).some((c) => c.trim())) return null;
  const text = (bar.open || bar.lone ? (bar.box[0] - before.glyph.bbox[2] >= 0.2 * em ? " |" : "|") : "|") +
    (!bar.open && after.glyph.bbox[0] - bar.box[2] >= 0.2 * em && !/[)\],.′″]/.test(after.c) ? " " : "");
  return { at: offset + before.index + 1, remove: after.index - before.index - 1, text, bar };
}
// Letter scripts. A smaller run holding letters, raised or lowered beside a
// letter or a number (e^{−θ}, u_{r}), has no Unicode form: it is written as
// text under a span base^{script}. Raised Latin letters must be italic, so
// ordinals ("1st") stay text. A script digit already written in Unicode at
// the base's end is part of the script (e² and x: e^{2x}); so is a small
// stacked fraction (the ½ of e^{−½π}).
const inkOfBlock = (block, raw) => block.lines.flatMap((id) => (raw[id] ?? []).filter((g) => g.c.trim()));
function letterScript(group, up, raw) {
  const glyphs = group.members.length === 1 ? inkOfBlock(group.members[0], raw) : [];
  return glyphs.some((g) => /\p{L}/u.test(g.c)) && glyphs.every((g) => /^[\p{Script=Latin}\p{Script=Greek}\d+\-−–]$/u.test(g.c) &&
    (!up || !/\p{Script=Latin}/u.test(g.c) || italicGlyph(g)));
}
// The base ending at a place of a block's text: a number with its digits
// and point (10^{n}), an upright function name (log_{a}), an upright letter
// alone (e^{x}, not the s of "cms"), or an italic letter (the q of pq).
function baseRange(places, k) {
  const at = places[k], joined = (j) => j >= 0 && places[j].index === places[j + 1].index - 1;
  if (!at) return null;
  let j = k;
  if (/^\d$/.test(at.c)) {
    while (joined(j - 1) && /^[\d.]$/.test(places[j - 1].c)) j--;
    while (places[j].c === ".") j++;
    return { place: places[j], latex: places.slice(j, k + 1).map((place) => place.c).join("") };
  }
  if (!/^\p{L}$/u.test(at.c)) return null;
  // (An upright letter after an italic one stands alone: the e of te^{2t}.)
  if (italicGlyph(at.glyph) || !(joined(k - 1) && /^\p{L}$/u.test(places[k - 1].c) && !italicGlyph(places[k - 1].glyph))) return { place: at, latex: runLatex([at.glyph]) };
  while (joined(j - 1) && /^\p{L}$/u.test(places[j - 1].c) && !italicGlyph(places[j - 1].glyph)) j--;
  const word = places.slice(j, k + 1).map((place) => place.c).join("");
  return mathFunctions.includes(word) && !(joined(j - 1) && /^\p{L}$/u.test(places[j - 1].c))
    ? { place: places[j], latex: functionLatex(word).trimEnd() } : null;
}
// The base of a script after a block's text: its last glyph, of full size
// and outside the block's spans, Unicode script digits on that side after it
// being part of the script.
function scriptBase(block, value, raw, up, size, spans) {
  const places = inkPlaces(block, value, raw), set = up ? raised : lowered;
  let k = (places?.length ?? 0) - 1, absorbed = "";
  while (k >= 0 && set.includes(places[k].c)) absorbed = plainChar(places[k--].c) + absorbed;
  const base = k >= 0 && places[k].glyph.size >= 0.85 * size ? baseRange(places, k) : null;
  if (!base || spans.some((span) => span.end > base.place.index)) return null;
  return { index: base.place.index, latex: base.latex, glyph: places[k].glyph, absorbed };
}
const scriptSpan = (base, up, absorbed, script, boxes, start, end, size) => ({
  start,
  end,
  // A base that already ends with a script on this side takes the rest
  // into it (b^{-} and 1 are b^{-1}, never the invalid b^{-}^{1}).
  latex: greekLatex(scriptSide(base.latex) === (up ? "^" : "_") ? base.latex.slice(0, -1) + absorbed + script + "}"
    : base.latex + (up ? "^{" : "_{") + absorbed + script + "}"),
  box: union([base.glyph.bbox, ...boxes]),
  font_family: base.glyph.font,
  font_size: size,
  bounds_evidence: "glyph_boxes",
});
// The side of the script a formula ends with ("_" for u_{n}), if any.
function scriptSide(latex) {
  for (let k = latex.length - 1, depth = 0; k >= 0 && latex.endsWith("}"); k--)
    if (latex[k] === "}") depth++;
    else if (latex[k] === "{" && !--depth) return /[_^]/.test(latex[k - 1] ?? "") ? latex[k - 1] : null;
  return null;
}
export function inlineRows(page, lines, parts, raw, paths = []) {
  for (const part of parts) {
    const blocks = part.blocks.get(page) ?? [], text = part.text_overrides;
    const rows = new Map();
    for (const block of blocks) {
      if (block.kind !== "text" || block.owner || !text.get(block)?.trim()) continue;
      const row = rowOf(block, lines, raw, (part.formulas.get(block) ?? []).filter((span) => /^\\frac\{/.test(span.latex)).map((span) => span.box));
      if (row) rows.set(block, row);
    }
    // An operator sign set smaller on a row's baseline (a × of 9.5 pt among
    // runs of 11.5 pt) is one of its runs, not a script.
    for (const [block, row] of rows) {
      if (!/^[×÷·±∓+\-−–=<>≤≥⩽⩾]$/u.test(text.get(block).trim())) continue;
      const host = [...rows].find(([other, r]) => other !== block && other.choice === block.choice && row.size >= 0.55 * r.size &&
        row.size < 0.85 * r.size && Math.abs(r.baseline - row.baseline) <= 0.05 * r.size &&
        Math.min(Math.abs(other.box[0] - block.box[2]), Math.abs(block.box[0] - other.box[2])) < r.size);
      if (host) rows.set(block, { ...row, size: host[1].size });
    }
    // A printed radical sign set as a line of its own, its origin raised up
    // to an em (an equation editor's: "3√(30)", "(2√6)i"), is a run of the
    // row beside it.
    for (const [block, row] of rows) {
      if (text.get(block).trim() !== "√" || inkOfBlock(block, raw).some((g) => g.font === "drawn outline")) continue;
      const host = [...rows].find(([other, r]) => other !== block && other.choice === block.choice && row.size >= 0.85 * r.size &&
        row.size <= 1.15 * r.size && r.baseline - row.baseline >= -0.05 * r.size && r.baseline - row.baseline <= r.size &&
        Math.min(Math.abs(other.box[0] - block.box[2]), Math.abs(block.box[0] - other.box[2])) < 0.5 * r.size);
      if (host) rows.set(block, { size: host[1].size, baseline: host[1].baseline });
    }
    // A tall bracket of an extension font set as a line of its own (its
    // origin at its top, its box down past the row: the ")" closing
    // "(⅑π, ⅙π" before the full stop) is a run of the row its box crosses.
    // (Its font's box may not be its ink, an x-font's extension brackets:
    // then it is told by its font, another than the row's, and it may hold
    // a case fraction already read, "(⁴⁄₃" before a ")" of its own.)
    for (const [block, row] of rows) {
      const ink = inkOfBlock(block, raw), read = (part.formulas.get(block) ?? []).filter((span) => /^\\frac\{/.test(span.latex) && span.box).map((span) => span.box),
        outside = ink.filter((glyph) => !read.some((box) => centre(glyph.bbox)[0] >= box[0] - 1 && centre(glyph.bbox)[0] <= box[2] + 1 && glyph.origin[1] >= box[1] - 1 && glyph.origin[1] <= box[3] + 1)),
        g = outside.length && outside.every((glyph) => /^[()[\]]$/.test(glyph.c) && Math.abs(glyph.origin[1] - outside[0].origin[1]) < 0.5) &&
          (read.length || text.get(block).trim() === ink[0].c) ? outside[0] : null;
      if (!g) continue;
      const tall = g.bbox[3] - g.bbox[1] >= 1.5 * g.size, [bx0, , bx1] = read.length ? union([...read, ...outside.map((glyph) => glyph.bbox)]) : g.bbox;
      // (One with a letter or digit beside it on its own baseline is an
      // ordinary bracket of that row.)
      if (!tall && Object.values(raw).some((glyphs) => glyphs.some((o) => /^[\p{L}\d]$/u.test(o.c) && o.size >= 0.85 * g.size && Math.abs(o.origin[1] - g.origin[1]) < 0.1 * g.size &&
        o.bbox[0] < bx1 + g.size && o.bbox[2] > bx0 - g.size))) continue;
      const host = [...rows].find(([other, r]) => other !== block && other.choice === block.choice && g.size >= 0.85 * r.size &&
        g.size <= 1.15 * r.size && r.baseline - g.origin[1] >= 0.3 * r.size && r.baseline - g.origin[1] <= (tall ? 1 : 1.5) * r.size &&
        (tall ? g.bbox[1] < r.baseline - 0.5 * r.size && g.bbox[3] > r.baseline
          : inkOfBlock(other, raw).some((glyph) => glyph.size >= 0.85 * r.size) && !inkOfBlock(other, raw).some((glyph) => glyph.font === g.font) &&
            !inkOfBlock(other, raw).every((glyph) => /^[()[\]]$/.test(glyph.c))) &&
        Math.min(Math.abs(other.box[0] - bx1), Math.abs(bx0 - other.box[2])) < 0.5 * r.size);
      if (host) rows.set(block, { size: host[1].size, baseline: host[1].baseline });
    }
    // A script digit or sign after a full-size glyph of a run, written plain
    // (")2 -" of (log_a 5)², "γ-" of γ⁻¹: its span's origin a space's on the
    // baseline), is written in Unicode on its side, unless a small glyph is
    // drawn over or under it. A space before it is no word gap when it is
    // set at the script's size or the script is within 0.15 em of its base
    // ("X ²" is X², "f −¹" is f⁻¹).
    for (const [block, { size, baseline }] of rows) {
      const stored = text.get(block), lead = Array.from(stored).length - Array.from(stored.trimStart()).length;
      const places = inkPlaces(block, stored.trim(), raw, true);
      if (!places) continue;
      const chars = Array.from(stored), line = block.lines.flatMap((id) => raw[id] ?? []);
      let own = part.formulas.get(block) ?? [];
      for (let k = places.length - 1; k > 0; k--) {
        const place = places[k], glyph = place.glyph, shift = baseline - glyph.origin[1];
        // A script's later glyphs follow its first (the 1 of "sin–1(").
        let head = k;
        while (head > 1 && places[head - 1].index === places[head].index - 1 && /^[0-9+\-–−]$/.test(places[head - 1].c) &&
          places[head - 1].glyph.size < 0.85 * size && Math.abs(places[head - 1].glyph.origin[1] - glyph.origin[1]) < 0.05 * size) head--;
        const before = places[head - 1];
        const c = place.c.replace(/[–−]/, "-"), at = place.index + lead, from = before.index + lead + 1;
        if (!/^[0-9+-]$/.test(c) || glyph.size >= 0.85 * size || Math.abs(shift) < 0.12 * size || Math.abs(shift) > 0.9 * size ||
            before.glyph.size < 0.85 * size || stackedOn(glyph, raw, size) || own.some((span) => span.start <= at && span.end > at)) continue;
        // A digit with its decimal point after it at its own size is a
        // number set after an enlarged bracket ("(0.059" over z), no script.
        const point = places[k + 1];
        if (point?.c === "." && point.index === place.index + 1 && Math.abs(point.glyph.size - glyph.size) < 0.05 * size &&
            Math.abs(point.glyph.origin[1] - glyph.origin[1]) < 0.05 * size && /\d/.test(places[k + 2]?.c ?? "")) continue;
        chars[at] = (shift > 0 ? raised : lowered)["0123456789+-".indexOf(c)];
        const gap = line.slice(line.indexOf(before.glyph) + 1, line.indexOf(glyph));
        if (head === k && at > from && (glyph.bbox[0] - before.glyph.bbox[2] < 0.15 * size || (gap.length && gap.every((g) => !g.c.trim() && g.size < 0.85 * size)))) {
          chars.splice(from, at - from);
          own = own.map((span) => (span.start >= at ? { ...span, start: span.start - (at - from), end: span.end - (at - from) } : span));
        }
      }
      text.set(block, chars.join(""));
      if (own.length) part.formulas.set(block, own);
    }
    const same = (a, b) => a.choice === b.choice && Math.abs(rows.get(a).baseline - rows.get(b).baseline) <= 0.15 * rows.get(a).size &&
      Math.min(rows.get(a).size, rows.get(b).size) >= 0.85 * Math.max(rows.get(a).size, rows.get(b).size);
    // Groups: blocks of one row whose spans overlap, read as one run.
    const groups = [];
    for (const block of [...rows.keys()].sort((a, b) => a.box[0] - b.box[0])) {
      const em = rows.get(block).size;
      const group = groups.find((g) => g.members.some((m) => same(m, block) &&
        m.box[0] < block.box[2] - 0.05 * em && block.box[0] < m.box[2] - 0.05 * em));
      if (group) {
        group.members.push(block);
        group.box = union([group.box, block.box]);
      } else groups.push({ members: [block], box: block.box, row: rows.get(block), choice: block.choice });
    }
    // A drawn modulus sign in a gap between runs is a run of its own.
    const inside = new Map();
    for (const bar of drawnBars(paths, blocks, rows, raw))
      if (bar.in) inside.set(bar.in, [...(inside.get(bar.in) ?? []), bar]);
      else groups.push({ members: [], box: bar.box, row: bar.row, choice: bar.choice, bar });
    const consumed = new Set(), used = new Set(), edits = [];
    const textOf = (g) => (g.bar ? "|" : g.members.map((m) => text.get(m).trim()).join(" "));
    const leadOf = (stored) => Array.from(stored).length - Array.from(stored.trimStart()).length;
    const ownOf = (block, lead) => (part.formulas.get(block) ?? []).map((span) => ({ ...span, start: span.start - lead, end: span.end - lead }));
    // A letter script drawn inside a run, on the spaces after its bases (the
    // rx of "e (e²" for e^{rx}(e^{2x}); the b and c of "b c" over "p q r"
    // for p^{a}q^{b}r^{c}), goes into those spaces. In interleaved runs only
    // digits continuing a script do.
    const tucked = new Map();
    for (const g of groups) {
      if (g.bar || g.members.length !== 1) continue;
      const ink = inkOfBlock(g.members[0], raw);
      for (const [h, block] of groups.flatMap((h) => (h.bar ? [] : h.members.map((m) => [h, m])))) {
        if (h === g || h.choice !== g.choice) continue;
        const em = h.row.size, shift = h.row.baseline - g.row.baseline, up = shift > 0;
        const letters = letterScript(g, up, raw), set = up ? raised : lowered;
        if (g.row.size >= 0.85 * em || g.row.size < 0.55 * em || Math.abs(shift) < 0.12 * em || Math.abs(shift) > 0.9 * em ||
            !(letters || /^[0-9+\-−–]+$/.test(textOf(g)))) continue;
        const stored = text.get(block), places = inkPlaces(block, stored.trim(), raw);
        if (!places) continue;
        const slots = ink.map((glyph) => places.findLastIndex((place, j) => place.glyph.bbox[2] <= glyph.bbox[0] + 0.05 * em &&
          (j + 1 === places.length ? glyph.bbox[0] - place.glyph.bbox[2] < 0.25 * em : places[j + 1].glyph.bbox[0] >= glyph.bbox[2] - 0.05 * em)));
        if (slots.some((k) => k < 0) || slots.every((k) => k === places.length - 1) || slots.some((k, j) => j && k < slots[j - 1])) continue;
        // Digits continue a script written there in Unicode instead (the 1
        // of ⁻¹ drawn before its sign, inside "ms⁻ while").
        // Signs on the space right before such a script lead it (the ⁻ of
        // j⁻¹ in a line of its own, over "j ¹").
        // (A script that opens the run is still as printed: the "-" of
        // "- ." after "f", with its 1 a line of its own.)
        const on = (place) => place && (set.includes(place.c) || (place === places[0] && /^[+\-−–]$/.test(place.c) && place.glyph.size < 0.85 * em)) &&
          Math.abs(place.glyph.origin[1] - g.row.baseline) < 0.1 * em;
        const continues = !letters && new Set(slots).size === 1 && on(places[slots[0]]);
        const leads = !letters && !continues && /^[+\-−–]+$/.test(textOf(g)) && new Set(slots).size === 1 && on(places[slots[0] + 1]) &&
          places[slots[0] + 1].glyph.bbox[0] - ink.at(-1).bbox[2] < 0.15 * em;
        // Digits on the space right after a variable standing alone, an
        // italic or Greek letter (the 1 of Π₁ inside "Π contains", "Π ."),
        // are its index, written there in Unicode.
        const variable = (k) => /^\p{L}$/u.test(places[k].c) && places[k].glyph.size >= 0.85 * em &&
          (italicGlyph(places[k].glyph) || /\p{Script=Greek}/u.test(places[k].c)) &&
          !(k && places[k - 1].index === places[k].index - 1 && /\p{L}/u.test(places[k - 1].c));
        const indexes = !letters && !continues && !leads && /^\d+$/.test(textOf(g)) && new Set(slots).size === 1 && variable(slots[0]) &&
          ink[0].bbox[0] - places[slots[0]].glyph.bbox[2] < 0.25 * em && !ink.some((glyph) => stackedOn(glyph, raw, em));
        if (!continues && !leads && !indexes && (!letters || h.members.length > 1)) continue;
        // Letters after a script written there in Unicode (the n of 2^{4n},
        // inside "2⁴ +") continue it as a span on the script's base.
        const scripted = (k) => {
          let j = k, absorbed = "";
          while (j >= 0 && on(places[j]) && (j === k || places[j].index === places[j + 1].index - 1)) absorbed = plainChar(places[j--].c) + absorbed;
          const base = j >= 0 && j < k && places[j].index === places[j + 1].index - 1 && places[j].glyph.size >= 0.85 * em ? baseRange(places, j) : null;
          return base && { ...base, absorbed, glyph: places[j].glyph };
        };
        const pieces = [...new Set(slots)].map((k) => ({ k, glyphs: ink.filter((_, j) => slots[j] === k), at: places[k], after: places[k + 1] ?? null,
          base: continues || leads || indexes ? { place: places[k] } : places[k].glyph.size >= 0.85 * em ? baseRange(places, k) : scripted(k),
          continues: continues || indexes, leads, index: indexes }));
        const value = Array.from(stored.trim()), own = ownOf(block, leadOf(stored)), taken = (tucked.get(block) ?? []).flatMap((t) => t.pieces.map((piece) => piece.k));
        // Letters right after an index's digits on the same base are one
        // script with them (the 2 and the n of x^{2n}, each a line of its own).
        // So are letters right after digits that continue a script written
        // there (the − of e^{−2x} in the run, the 2 and the x lines of their
        // own): the whole exponent on the script's base.
        const index = letters && pieces.length === 1 ? (tucked.get(block) ?? []).find((t) => t.up === up && t.pieces.length === 1 &&
          (t.pieces[0].index || (t.pieces[0].continues && !t.pieces[0].leads && !t.extra)) &&
          t.pieces[0].k === pieces[0].k && ink[0].bbox[0] - t.pieces[0].glyphs.at(-1).bbox[2] > -0.05 * em &&
          ink[0].bbox[0] - t.pieces[0].glyphs.at(-1).bbox[2] < 0.25 * em) : null;
        const whole = index && (index.pieces[0].index ? baseRange(places, pieces[0].k) : scripted(pieces[0].k));
        if (whole && !own.some((span) => span.end > whole.place.index && span.start < (pieces[0].after?.index ?? value.length))) {
          Object.assign(index.pieces[0], { glyphs: [...index.pieces[0].glyphs, ...ink], base: whole, continues: false, index: false });
          index.extra = [...(index.extra ?? []), g];
          break;
        }
        if (pieces.some(({ k, base, after, at }) => !base || taken.includes(k) ||
            value.slice(at.index + 1, after?.index ?? value.length).some((c) => c.trim()) ||
            own.some((span) => span.start < (after?.index ?? value.length) && span.end > base.place.index &&
              !(continues && span.end === at.index + 1 && scriptSide(span.latex) === (up ? "^" : "_")) && !(indexes && span.end <= at.index))) ||
            groups.some((o) => o !== g && o.row.size < 0.85 * em && o.box[0] < g.box[2] && g.box[0] < o.box[2] &&
              Math.abs(o.row.baseline - g.row.baseline) > 0.2 * em)) continue;
        tucked.set(block, [...(tucked.get(block) ?? []), { group: g, pieces, up }]);
        break;
      }
    }
    // (A formula already read in the run counts as one character.)
    const read = (g) => g.members.reduce((sum, m) => sum + (part.formulas.get(m) ?? []).reduce((n, span) => n + span.end - span.start - 1, 0), 0);
    const maths = (g) => !proseRun(textOf(g)) && Array.from(textOf(g)).length - (g.bar ? 0 : read(g)) <= 6;
    // A bracket opened in one run and closed in the next ("in the form (" /
    // "2x − 1)q(x)") is cut by the line break between them.
    const depth = (value, open, close) => Array.from(value).reduce((least, c) => {
      least.at += c === open ? 1 : c === close ? -1 : 0;
      least.low = Math.min(least.low, least.at);
      return least;
    }, { at: 0, low: 0 });
    const cut = (before, after) => !before.bar && !after.bar && depth(textOf(before), "(", ")").at > 0 && depth(textOf(after), "(", ")").low < 0;
    for (const first of [...groups].sort((a, b) => a.box[0] - b.box[0])) {
      if (used.has(first)) continue;
      const { size, baseline } = first.row;
      const sameRow = (g) => g.choice === first.choice && Math.abs(g.row.baseline - baseline) <= 0.15 * g.row.size &&
        Math.min(g.row.size, size) >= 0.85 * Math.max(g.row.size, size);
      // A smaller run raised or lowered in the gap (the ⁻¹ of f⁻¹(x)) is a
      // script there, kept when it can be written in Unicode.
      // Digits stacked over each other (a case fraction's, x^{3/2}) are not.
      // Letters are a script when the run before them has a base for it.
      const up = (g) => g.row.baseline < baseline;
      // The base at the end of interleaved runs is the last in glyph order.
      const baseOf = (g, raisedRun, chain) => {
        if (g?.members.length > 1) {
          const order = ordered(g, chain), k = (order?.places.length ?? 0) - 1, found = k >= 0 && orderBase(order.places, k);
          return found && !order.spans.some((span) => order.map.slice(span.start, span.end).some((at) => at >= found.place.index)) ? found : null;
        }
        if (!g || g.bar || g.members.length !== 1 || g.row.size < 0.85 * size || glyphOrder(g.members, raw, text)) return null;
        const [block] = g.members, stored = text.get(block), lead = leadOf(stored);
        return scriptBase(block, stored.trim(), raw, raisedRun, size, ownOf(block, lead));
      };
      const script = (chain, g, edge, next, between, last) => g.members.length === 1 && !used.has(g) && !chain.includes(g) &&
        g.row.size < 0.85 * size && g.row.size >= 0.55 * size &&
        Math.abs(g.row.baseline - baseline) >= 0.12 * size && Math.abs(g.row.baseline - baseline) <= 0.9 * size &&
        // Its ink, not a space set after it (the "1 " of ⁻¹ before r³).
        g.box[0] >= edge - 0.15 * size && g.box[0] - edge < 0.25 * size &&
        (inkOfBlock(g.members[0], raw).at(-1)?.bbox[2] ?? g.box[2]) <= next.box[0] + 0.15 * size &&
        (/^[0-9+\-−–]+$/.test(textOf(g)) || (letterScript(g, up(g), raw) && between.every((h) => up(h) === up(g)) &&
          !!baseOf(last, up(g), chain))) &&
        // (One of this row, within 1.2 em of its baseline: not a script of
        // the row above.)
        !groups.some((h) => h !== g && h.row.size < 0.85 * size && h.box[0] < g.box[2] && g.box[0] < h.box[2] &&
          Math.abs(h.row.baseline - g.row.baseline) > 0.2 * size && Math.abs(h.row.baseline - baseline) < 1.2 * size);
      // Small digits stacked in a script (the ½ of e^{−½π}) are a fraction
      // there: the display rule (written-display.js caseFractions) read
      // against the script glyph before them, or against the base.
      const stack = (chain, edge, next, between, last) => {
        const taken = new Set([...chain, ...between].flatMap((g) => g.parts ?? [g]));
        const tiny = (g) => g.members.length === 1 && !g.bar && !used.has(g) && !taken.has(g) && g.row.size < 0.85 * size &&
          /^\d+$/.test(textOf(g)) && Math.abs(g.row.baseline - baseline) <= 0.9 * size;
        const near = groups.filter((g) => tiny(g) && g.box[0] >= edge - 0.15 * size && g.box[0] - edge < 0.25 * size &&
          g.box[2] <= next.box[0] + 0.15 * size).sort((a, b) => a.box[0] - b.box[0])[0];
        if (!near) return null;
        const parts = groups.filter((g) => tiny(g) && g.box[0] < near.box[2] && near.box[0] < g.box[2]);
        const before = between.length ? inkOfBlock(between.at(-1).members.at(-1), raw).at(-1)
          : last.members.length === 1 && !last.bar ? inkOfBlock(last.members[0], raw).at(-1) : null;
        const digits = parts.flatMap((g) => inkOfBlock(g.members[0], raw));
        const found = before && parts.length > 1 ? stackedDigits([before, ...digits], before) : [];
        // It is raised whole, as an exponent's (not an integral's limits).
        if (found.length !== 1 || found[0].raised || found[0].over.length + found[0].under.length !== digits.length ||
            found[0].under.some((h) => baseline - h.origin[1] < 0.12 * size)) return null;
        return { members: parts.flatMap((g) => g.members), parts, box: union(parts.map((g) => g.box)), choice: near.choice,
          row: { size: near.row.size, baseline: Math.max(...parts.map((g) => g.row.baseline)) }, frac: found[0] };
      };
      const build = (signs) => {
        const chain = [first];
        for (let last = first; ; ) {
          const next = groups.filter((g) => !used.has(g) && !chain.includes(g) && (signs || !g.bar) && sameRow(g) &&
            g.box[0] >= last.box[2] - 0.05 * size).sort((a, b) => a.box[0] - b.box[0])[0];
          const between = [];
          let edge = last.box[2];
          for (let found; next && (found = groups.find((g) => !between.includes(g) && script(chain, g, edge, next, between, last)) ??
            stack(chain, edge, next, between, last)); edge = found.box[2])
            between.push(found);
          if (!next || next.box[0] - edge >= 0.5 * size) break;
          // A sign alone is no script: its digits are in a run the row did
          // not take (the "2 3" of (pqr)⁻² r³), unless the next run opens
          // with them.
          const opens = inkOfBlock(next.members[0] ?? {lines: []}, raw)[0];
          if (between.length && /^[+\-−–]+$/.test(textOf(between.at(-1))) &&
              !(opens && opens.size < 0.85 * size && Math.abs(opens.origin[1] - baseline) >= 0.12 * size)) break;
          chain.push(...between, next);
          last = next;
        }
        return chain;
      };
      // A block alone whose glyphs step back round a bracket (")x²⁰" of
      // (1 + 2x)²⁰, the x drawn after its bracket) is still set in order.
      // Interleaved runs take their spans, and the digits continuing their
      // scripts, along.
      const ordered = (g, chain, trailing = []) => {
        if (g.bar || g.row.size < 0.85 * size) return null;
        const tucks = g.members.length > 1 ? g.members.flatMap((m) => tucked.get(m) ?? []).filter((t) => !used.has(t.group) && !chain.includes(t.group)) : [];
        const values = new Map(tucks.map((t) => [t.group.members[0],
          Array.from(textOf(t.group).replace(/[–−]/g, "-"), (c) => (t.up ? raised : lowered)["0123456789+-".indexOf(c)]).join("")]));
        const order = glyphOrder([...g.members, ...values.keys(), ...trailing.flatMap((h) => h.members)], raw, text, values, g.row.baseline);
        if (!order) return null;
        let at = 0;
        const spans = g.members.flatMap((m) => {
          const stored = text.get(m), own = ownOf(m, leadOf(stored)).map((span) => ({ ...span, start: span.start + at, end: span.end + at }));
          at += Array.from(stored.trim()).length + 1;
          return own;
        });
        return { ...order, spans: spans.filter((span) => span.start >= 0), tucks };
      };
      // Letter scripts after interleaved runs (the a of log_a, after "(log"
      // whose "(" is a line of its own) are set in their order too.
      const ordersOf = (chain) => chain.map((g, i) => {
        const order = ordered(g, chain);
        let j = i + 1;
        while (order && g.members.length > 1 && chain[j] && !chain[j].bar && !chain[j].frac && chain[j].row.size < 0.85 * size &&
          up(chain[j]) === up(chain[i + 1])) j++;
        const trailing = chain.slice(i + 1, j);
        if (!trailing.some((h) => /\p{L}/u.test(textOf(h)))) return order;
        const longer = ordered(g, chain, trailing), end = Array.from(longer?.text ?? "").length;
        return longer?.scripts.some((span) => span.end === end) ? { ...longer, absorbed: trailing.length } : order;
      });
      // A run takes the modulus signs in and between its blocks when each has
      // its partner in the run and none of its runs is set in glyph order.
      let chain = build(true), orders = ordersOf(chain),
        signs = [...chain.filter((g) => g.bar).map((g) => g.bar), ...chain.flatMap((g) => g.members.flatMap((m) => inside.get(m) ?? []))];
      if (signs.length && (signs.some((bar) => !signs.includes(bar.partner)) || orders.some(Boolean))) {
        if (first.bar) continue;
        chain = build(false);
        orders = ordersOf(chain);
        signs = [];
      }
      if (chain.length < 2 && signs.length) {
        const [block] = first.members, stored = text.get(block);
        if (stored === undefined) { used.add(first); continue; }
        const lead = Array.from(stored).length - Array.from(stored.trimStart()).length;
        const made = first.members.length === 1 ? signs.map((bar) => barEdit(bar, block, stored.trim(), raw, lead)) : [];
        if (made.length && made.every(Boolean)) edits.push(...made.map((edit) => ({ ...edit, block })));
        used.add(first);
        continue;
      }
      const whole = chain.map(textOf).join(" ");
      // Labels side by side (C, B) are no formula: it holds an operator (a
      // set sign among them: A′ ∪ B′), a bracket or prose.
      if (chain.length < 2 ? !(orders[0] && (/[()]/.test(whole) || first.members.length > 1)) && !first.members.some((m) => tucked.has(m))
        // (A run ending in a binary operator goes on in the next: "… is
        // an² +" / "bn − 5.")
        : !chain.some((g, i) => maths(g) || g.members.some((m) => tucked.has(m)) || (i && cut(chain[i - 1], g)) ||
            (i && !chain[i - 1].bar && !g.bar && /[\p{L}\d)⁰¹²³⁴-⁹]\s*[+×÷=−]$/u.test(textOf(chain[i - 1])) && /^[\p{L}\d(]/u.test(textOf(g))) ||
            // (… or opens with a multiplication sign after a number: "The 3" / "×3 matrix".)
            (i && !chain[i - 1].bar && !g.bar && /\d$/.test(textOf(chain[i - 1])) && /^[×÷]\s*[\d(\p{L}]/u.test(textOf(g))) ||
            // (… or with a root sign, which leads its radicand's line: "−1 +" / "√5i is a root".)
            (i && !g.bar && /^[√∛∜]/.test(textOf(g))) ||
            (g.members.length > 1 && g.members.some((m) => maths({ members: [m] })))) || !(/[=+\-−–×÷<>≤≥⩽⩾()∪∩]/.test(whole) || proseRun(whole) || signs.length)) continue;
      // A group read out of order whose runs cannot be put in order stops it.
      if (chain.some((g, i) => g.members.length > 1 && !g.frac && !orders[i])) continue;
      const head = chain.find((g) => g.members.length)?.members[0], all = chain.flatMap((g) => g.members);
      if (!head) continue;
      let joined = "", written = null;
      const formulas = [], pending = [];
      // A script right after a formula ending in a script on its side
      // continues it (the + and 1 of u_{n+1}, each a run of its own).
      const extend = (raisedRun, add, latex, boxes) => {
        const end = Array.from(joined).length, tail = formulas.find((span) => span.end === end);
        if (!tail || scriptSide(tail.latex) !== (raisedRun ? "^" : "_")) return false;
        joined += add;
        Object.assign(tail, { latex: greekLatex(tail.latex.slice(0, -1) + latex + "}"), box: union([tail.box, ...boxes]),
          end: Array.from(joined).length });
        return true;
      };
      for (let i = 0; i < chain.length; i++) {
        const group = chain[i], previous = chain[i - 1];
        // A sign has a word space outside it where the gap is at least 0.2
        // em, none inside.
        if (group.bar) {
          if (i && (group.bar.open || group.bar.lone) && group.box[0] - previous.box[2] >= 0.2 * size && !/[([]$/.test(joined)) joined += " ";
          edits.push({ at: Array.from(joined).length, remove: 0, text: "|", bar: group.bar, block: head });
          written = null;
          continue;
        }
        if (group.row.size < 0.85 * size) {
          // Scripts one after another on one side make one script; one with
          // letters is a span on its base.
          const raisedRun = up(group);
          let j = i;
          while (chain[j + 1] && !chain[j + 1].bar && chain[j + 1].row.size < 0.85 * size && up(chain[j + 1]) === raisedRun) j++;
          const run = chain.slice(i, j + 1), base = run.some((g) => g.frac || /\p{L}/u.test(textOf(g))) && written &&
            scriptBase(written.block, written.value, raw, raisedRun, size, written.spans);
          const start = base && written.offset + written.shift(base.index);
          const digitsOf = (glyphs, set) => glyphs.map((h) => set["0123456789".indexOf(h.c)] ?? h.c).join("");
          const fracText = (g) => digitsOf(g.frac.over, raised) + "⁄" + digitsOf(g.frac.under, lowered);
          const add = run.map((g) => (g.frac ? fracText(g) : textOf(g))).join("").replace(/[–−]/g, "-");
          const latex = run.map((g) => (g.frac ? digitFractionLatex(g.frac)
            : runLatex(inkOfBlock(g.members[0], raw)))).join("");
          if (base && !formulas.some((span) => span.end > start)) {
            joined += add;
            formulas.push(scriptSpan(base, raisedRun, base.absorbed, latex, run.map((g) => g.box), start, Array.from(joined).length, size));
            written = null;
            i = j;
            continue;
          }
          if (extend(raisedRun, add, latex, run.map((g) => g.box))) {
            written = null;
            i = j;
            continue;
          }
          const set = raisedRun ? raised : lowered;
          joined += group.frac ? fracText(group) : Array.from(textOf(group).replace(/[–−]/g, "-"), (c) => set["0123456789+-".indexOf(c)] ?? c).join("");
          continue;
        }
        const [block] = group.members, own = group.members.length === 1 ? part.formulas.get(block) ?? [] : [];
        const stored = text.get(block), original = orders[i]?.source ?? stored.trim();
        const lead = leadOf(stored);
        let value = original;
        // A source line may begin with the script of the base before it (the
        // 1 of u₁ after "such that u"; the 1 of u_{n+1} before " ="): it
        // continues the script there, is a span on that base, or is written
        // in Unicode.
        let opening = 0;
        const places = i && !orders[i] && group.members.length === 1 && !(signs.length && inside.get(block)?.length) ? inkPlaces(block, original, raw) : null;
        const scriptGlyph = (g) => g.size < 0.85 * size && Math.abs(g.origin[1] - baseline) >= 0.12 * size && Math.abs(g.origin[1] - baseline) <= 0.9 * size;
        let k = 0;
        while (places?.[k] && scriptGlyph(places[k].glyph) && (places[k].glyph.origin[1] < baseline) === (places[0].glyph.origin[1] < baseline) &&
          /^[\p{Script=Latin}\p{Script=Greek}\d+\-−–]$/u.test(plainChar(places[k].c))) k++;
        const cut = k && places[k] ? places[k - 1].index + 1 : 0, chars = Array.from(original);
        // Digits drawn on the space after that script continue it (the 1 of
        // "f" then "⁻ and state", a line of its own).
        const leading = cut && !orders[i] ? (tucked.get(block) ?? []).filter((t) => !used.has(t.group) && t.pieces.length === 1 &&
          t.pieces[0].continues && t.pieces[0].at.index === places[k - 1].index) : [];
        if (cut && !chars.slice(0, cut).some((c) => !c.trim()) && places[0].glyph.bbox[0] - previous.box[2] < 0.25 * size &&
            !own.some((span) => span.start - lead < cut && span.end - lead > cut)) {
          const glyphs = [...places.slice(0, k).map((place) => place.glyph), ...leading.flatMap((t) => t.pieces[0].glyphs)], raisedRun = glyphs[0].origin[1] < baseline;
          const add = chars.slice(0, cut).map(plainChar).join("") + leading.flatMap((t) => t.pieces[0].glyphs.map((glyph) => plainChar(glyph.c))).join(""),
            latex = runLatex(glyphs), boxes = glyphs.map((glyph) => glyph.bbox);
          const base = /\p{L}/u.test(add) && written && scriptBase(written.block, written.value, raw, raisedRun, size, written.spans);
          const start = base && written.offset + written.shift(base.index), set = raisedRun ? raised : lowered;
          if (extend(raisedRun, add, latex, boxes)) opening = cut;
          else if (base && !formulas.some((span) => span.end > start)) {
            joined += add;
            formulas.push(scriptSpan(base, raisedRun, base.absorbed, latex, boxes, start, Array.from(joined).length, size));
            opening = cut;
          } else if (Array.from(add).every((c) => set["0123456789+-".indexOf(c)])) {
            joined += Array.from(add, (c) => set["0123456789+-".indexOf(c)]).join("");
            opening = cut;
          }
          if (opening) value = chars.slice(cut).join("");
          for (const t of opening ? leading : []) {
            used.add(t.group);
            all.push(t.group.members[0]);
          }
        }
        // A word gap, but none inside brackets or before a function's
        // argument (f(x), f⁻¹(x), not "f (x)"), nor before a script. A set
        // sign has one before it however close it is set (A′ ∪ B′).
        if (!opening && (previous?.bar ? !previous.bar.open && group.box[0] - previous.box[2] >= 0.2 * size && !/^[)\],.′″]/.test(value)
          : i && (group.box[0] - previous.box[2] >= 0.1 * size || /^[∪∩]$/.test(value)) && !/[([]$/.test(joined) && !/^[)\],.′″]/.test(value) &&
            !(value.startsWith("(") && (previous.row.size < 0.85 * size || (maths(previous) && /[\p{L}\d)′″⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]$/u.test(joined)))))) joined += " ";
        const offset = Array.from(joined).length;
        let spans = orders[i] ? orders[i].spans
          : own.map((span) => ({ ...span, start: span.start - lead - opening, end: span.end - lead - opening })).filter((span) => span.start >= 0);
        const shifts = [];
        const tucks = orders[i] ? orders[i].tucks : (tucked.get(block) ?? []).filter((t) => !used.has(t.group) &&
          t.pieces.every((piece) => (piece.base.place ?? piece.at).index >= opening));
        const pieces = orders[i] ? [] : tucks.flatMap((t) => t.pieces.map((piece) => ({ ...piece, up: t.up })));
        for (const { base, after, at, glyphs, up: raisedPiece, continues, leads } of pieces.sort((a, b) => b.k - a.k)) {
          // A continued script keeps a word space after it, not the gap it fills.
          const from = at.index + 1 - opening, set = raisedPiece ? raised : lowered, end = after ? after.index - opening : Array.from(value).length,
            to = (!continues && !base.absorbed) || (after && after.glyph.bbox[0] - glyphs.at(-1).bbox[2] < 0.15 * size) ? end : from;
          const add = Array.from(glyphs.map((glyph) => glyph.c).join("").replace(/[–−]/g, "-"), (c) => (continues || leads ? set["0123456789+-".indexOf(c)] : c));
          const grown = add.length - (to - from), chars = Array.from(value);
          chars.splice(from, to - from, ...add);
          value = chars.join("");
          spans = spans.map((span) => (span.start >= to ? { ...span, start: span.start + grown, end: span.end + grown }
            : continues && span.end === from ? { ...span, end: span.end + add.length, latex: span.latex.slice(0, -1) + runLatex(glyphs) + "}" }
            : span));
          if (!continues && !leads) spans.push(scriptSpan({ ...base, glyph: base.glyph ?? at.glyph }, raisedPiece, base.absorbed ?? "", runLatex(glyphs), glyphs.map((glyph) => glyph.bbox),
            base.place.index - opening, from + add.length, size));
          shifts.push([to + opening, grown]);
        }
        for (const t of tucks)
          for (const group of [t.group, ...(t.extra ?? [])]) {
            used.add(group);
            all.push(group.members[0]);
          }
        for (const span of spans) formulas.push({ ...span, start: span.start + offset, end: span.end + offset });
        written = orders[i] || group.members.length > 1 ? null : {
          block, value: original, offset: offset - opening, spans: own.map((span) => ({ start: span.start - lead, end: span.end - lead })),
          shift: (index) => index + shifts.reduce((sum, [to, grown]) => sum + (to <= index ? grown : 0), 0),
        };
        if (orders[i]) pending.push({ start: offset, length: Array.from(value).length, ...orders[i] });
        for (const bar of signs.length ? inside.get(block) ?? [] : []) {
          const edit = barEdit(bar, block, value, raw, offset);
          if (edit) edits.push({ ...edit, block: head });
        }
        joined += value;
        i += orders[i]?.absorbed ?? 0;
      }
      text.set(head, joined);
      if (formulas.length) part.formulas.set(head, formulas);
      if (pending.length) pendingOrder.set(head, pending);
      head.lines = all.flatMap((b) => b.lines);
      joinedRows.set(head, head.lines.flatMap((id) => raw[id] ?? []));
      head.box = union([...all.map((b) => b.box), ...chain.filter((g) => g.bar).map((g) => g.box)]);
      for (const block of all.slice(1)) consumed.add(block);
      for (const g of chain) for (const h of [g, ...(g.parts ?? [])]) used.add(h);
    }
    // All the signs of a row, or none.
    const placed = new Set(edits.map((edit) => edit.bar));
    for (const edit of edits)
      if (edit.bar.key.every((bar) => placed.has(bar))) pendingBars.set(edit.block, [...(pendingBars.get(edit.block) ?? []), edit]);
    if (consumed.size) removeBlocks(part, blocks, [...consumed]);
  }
}
// The last resort for a row of text (see the register, "A fragment inside
// another line's band"): a short piece of maths that the rules above left a
// block of its own, though it stands on the row of another block right
// against its ink, is written where it stands. It is placed by geometry
// alone: at the row's size on its baseline it is a run of the row; smaller
// and raised or lowered it is a script of the glyph before it (digits and
// signs in Unicode, letters as a span on their base), or, raised right
// before a letter with a gap before itself, that letter's leading script
// ({}^{n-1}C_{5}). Scripts side by side are one script. Nothing is guessed:
// a piece that fits none of these stays a block. Stacked pieces (a
// fraction's parts, a vector's entries) are the display rules'.
// The ink of a block that is one case fraction already read, alone but for
// a sign ("-1/2"): its solidus is no glyph, each other character one.
function stackPlaces(block, value, spans, raw) {
  const chars = Array.from(value);
  if (spans.length !== 1 || !/^\\frac\{/.test(spans[0].latex) || !/^[+\-−–]?[\p{L}\d]+\/[\p{L}\d]+$/u.test(value)) return null;
  // (A part's line may have left the block when the fraction was read:
  // its glyph is the one inside the fraction's box.)
  const [x0, y0, x1, y1] = spans[0].box ?? block.box, within = (g) => (g.bbox[0] + g.bbox[2]) / 2 > x0 - 0.5 && (g.bbox[0] + g.bbox[2]) / 2 < x1 + 0.5 && g.origin[1] > y0 - 0.5 && g.origin[1] < y1 + 0.5;
  const own = block.lines.flatMap((id) => raw[id] ?? []).filter((g) => g.c.trim()),
    ink = [...own, ...Object.values(raw).flat().filter((g) => g?.c?.trim() && !own.includes(g) && within(g))], used = new Set(), places = [];
  for (const [index, c] of chars.entries()) {
    if (c === "/") continue;
    const glyph = ink.find((g) => !used.has(g) && (g.c === c || (/[\-−–]/.test(c) && /[\-−–]/.test(g.c))));
    if (!glyph) return null;
    used.add(glyph);
    places.push({ index, c, glyph });
  }
  return used.size === ink.length ? places : null;
}
export function looseFragments(page, lines, parts, raw, paths = []) {
  const bars = rules(paths).map((rule) => rule.ink ?? rule.box).filter((box) => box[3] - box[1] <= 1.5 && box[2] - box[0] >= 2 && box[2] - box[0] <= 30);
  const pageInk = Object.values(raw).flat().filter((g) => g?.c?.trim());
  // The page's text size: the one most of its ink is set in.
  const sizes = new Map();
  for (const g of pageInk) sizes.set(Math.round(g.size * 2) / 2, (sizes.get(Math.round(g.size * 2) / 2) ?? 0) + 1);
  const body = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  // A small numerator alone that stands above its part's label ("(b)" of
  // "(b) (64u³⁶)^{5/6}"), and so was left to the part before, goes with the
  // denominator under its bar.
  for (const part of parts)
    for (const block of [...(part.blocks.get(page) ?? [])]) {
      const ink = block.kind === "text" && !block.owner && block.lines?.length === 1 ? inkOf(raw[block.lines[0]]) : [];
      if (!ink.length || ink.length > 2 || !ink.every((g) => /^\d$/.test(g.c) && g.size < 0.85 * body) || (part.text_overrides.get(block) ?? "").trim() !== ink.map((g) => g.c).join("")) continue;
      const [x0, , x1, y1] = union(ink.map((g) => g.bbox)), size = ink[0].size, middle = (g) => (g.bbox[0] + g.bbox[2]) / 2;
      const bar = bars.find((box) => box[1] >= y1 - 0.3 * size && box[1] - y1 < 0.5 * size && Math.abs(box[0] + box[2] - x0 - x1) < 0.6 * size && box[2] - box[0] < x1 - x0 + 0.6 * size);
      const under = (g) => bar && /^\d$/.test(g.c) && Math.abs(g.size - size) < 0.1 * size && middle(g) > bar[0] && middle(g) < bar[2] && g.origin[1] - bar[3] > 0.3 * size && g.origin[1] - bar[3] < 1.3 * size;
      const holds = (other) => (other.blocks.get(page) ?? []).find((b) => b.kind === "text" && !b.owner && b !== block && b.lines?.some((id) => inkOf(raw[id]).some(under)) &&
        b.lines.some((id) => inkOf(raw[id]).some((g) => g.size >= 0.85 * body && bar[0] - g.bbox[2] > -0.2 * size && bar[0] - g.bbox[2] < 0.5 * size)));
      if (!bar || holds(part)) continue;
      const owner = parts.find((other) => other !== part && holds(other));
      if (!owner) continue;
      const value = part.text_overrides.get(block);
      removeBlocks(part, part.blocks.get(page), [block]);
      owner.blocks.get(page).splice(owner.blocks.get(page).indexOf(holds(owner)), 0, block);
      owner.text_overrides.set(block, value);
    }
  for (const part of parts) {
    const blocks = part.blocks.get(page) ?? [], text = part.text_overrides, info = new Map();
    for (const block of blocks) {
      if (block.kind !== "text" || block.owner || !block.lines?.length || !block.box || !text.get(block)?.trim()) continue;
      const stored = text.get(block), value = stored.trim(), places = inkPlaces(block, value, raw, true) ?? stackPlaces(block, value, part.formulas.get(block) ?? [], raw);
      if (!places?.length || /(?:[.\u2026]\s*){5,}/.test(value)) continue;
      const ink = places.map((place) => place.glyph), size = Math.max(...ink.map((g) => g.size)), levels = new Map();
      for (const g of ink.filter((g) => g.size >= 0.85 * size)) levels.set(Math.round(g.origin[1] * 10), (levels.get(Math.round(g.origin[1] * 10)) ?? 0) + 1);
      const baseline = [...levels].sort((a, b) => b[1] - a[1])[0][0] / 10, lead = Array.from(stored).length - Array.from(stored.trimStart()).length;
      const own = (part.formulas.get(block) ?? []).map((span) => ({ ...span, start: span.start - lead, end: span.end - lead }));
      const loose = ink.length <= 6 && own.every((span) => span.end - span.start === 1 && /^[A-Za-z]$/.test(span.latex)) && !/\p{L}{3}/u.test(value) && !/^\(?(?:[a-z]|[ivx]+)\)$|^\[\d+\]$/.test(value) &&
        ink.every((g) => Math.abs(g.origin[1] - baseline) < 0.05 * size && g.size >= 0.85 * size);
      // A case fraction already read, alone in its block but for a sign.
      const stack = own.length === 1 && /^\\frac\{[^{}]*\}\{[^{}]*\}$/.test(own[0].latex) && own[0].end === Array.from(value).length &&
        /^[+\-−–]?$/.test(Array.from(value).slice(0, own[0].start).join("").trim());
      info.set(block, { blocks: [block], chars: Array.from(value), places, size, baseline, own, loose, stack, lead: stored.slice(0, stored.length - stored.trimStart().length), choice: block.choice, merged: false });
    }
    const boxOf = (item) => union(item.places.map((place) => place.glyph.bbox));
    const side = (c) => (raised.includes(c) ? "^" : lowered.includes(c) ? "_" : "");
    // Where a piece stands against a row: the row's glyphs right before and
    // after it, none under or over it.
    const against = (piece, row) => {
      const em = row.size, [x0, , x1] = boxOf(piece), middle = (g) => (g.bbox[0] + g.bbox[2]) / 2;
      const full = row.places.filter((place) => Math.abs(place.glyph.origin[1] - row.baseline) < 0.95 * em);
      if (full.some((place) => middle(place.glyph) > x0 - 0.05 * em && middle(place.glyph) < x1 + 0.05 * em)) return null;
      const left = full.filter((place) => middle(place.glyph) <= x0).sort((a, b) => b.glyph.bbox[2] - a.glyph.bbox[2])[0],
        right = full.filter((place) => middle(place.glyph) >= x1).sort((a, b) => a.glyph.bbox[0] - b.glyph.bbox[0])[0];
      return { left, right, before: left ? x0 - left.glyph.bbox[2] : Infinity, after: right ? right.glyph.bbox[0] - x1 : Infinity };
    };
    const insert = (row, at, added, piece) => {
      const n = added.length;
      row.chars.splice(at, 0, ...added);
      for (const place of row.places) if (place.index >= at) place.index += n;
      row.own = row.own.map((span) => (span.start >= at ? { ...span, start: span.start + n, end: span.end + n } : span));
      let k = at;
      for (const place of piece.places) {
        while (k < at + n && !row.chars[k].trim()) k++;
        row.places.push({ ...place, index: k, c: row.chars[k++] });
      }
      row.places.sort((a, b) => a.index - b.index);
      row.blocks.push(...piece.blocks);
      row.merged = true;
      for (const block of piece.blocks) info.delete(block);
    };
    const crossing = (row, at) => row.own.some((span) => span.start < at && span.end > at);
    // What a power after place k of a row stands on, to index `to`: a letter
    // or number, or a bracket with all it holds, its formulas as they are
    // and its Unicode scripts as scripts.
    const powerBase = (row, k, to) => {
      const host = row.places[k];
      if (!/^[)\]]$/.test(host.c)) {
        const base = baseRange(row.places, k);
        return base && !row.own.some((span) => span.end > base.place.index && span.start < to) ? { start: base.place.index, latex: base.latex, inside: [] } : null;
      }
      let start = -1;
      for (let i = host.index - 1, depth = 1; i >= 0 && depth; i--) {
        if (/[)\]]/.test(row.chars[i])) depth++;
        else if (/[([]/.test(row.chars[i]) && !--depth) start = i;
      }
      const inside = row.own.filter((span) => span.start < to && span.end > start);
      if (start < 0 || !inside.every((span) => span.start >= start && span.end <= to)) return null;
      let latex = "";
      for (let i = start; i < to; ) {
        const span = inside.find((item) => item.start === i), c = row.chars[i];
        if (span) { latex += span.latex; i = span.end; continue; }
        const set = raised.includes(c) ? raised : lowered.includes(c) ? lowered : null;
        if (set) {
          let j = i, value = "";
          while (j < to && set.includes(row.chars[j])) value += plainChar(row.chars[j++]);
          latex += (set === raised ? "^{" : "_{") + value + "}";
          i = j;
        } else { latex += /[−–]/.test(c) ? "-" : c.trim(); i++; }
      }
      return { start, latex, inside };
    };
    // An exponent goes with all of its level: small raised ink right beside
    // the stack and not in it (the π of e^{½π}, the − 4 of a^{n/2 − 4})
    // leaves the pieces as they were.
    const levelBeside = (row, box, parts) => pageInk.some((g) => !parts.has(g) && g.c.trim() && g.size < 0.85 * row.size &&
      row.baseline - g.origin[1] > 0.1 * row.size && row.baseline - g.origin[1] < 1.3 * row.size &&
      ((g.bbox[0] > box[2] - 0.1 * row.size && g.bbox[0] < box[2] + 0.5 * row.size) || (g.bbox[2] < box[0] + 0.1 * row.size && g.bbox[2] > box[0] - 0.2 * row.size)));
    const exponentFraction = (piece, row) => {
      if ([...row.blocks, ...piece.blocks].some((block) => pendingOrder.has(block) || pendingBars.has(block))) return false;
      // A numerator alone over a bar, the denominator under it written as a
      // raised script that ends a run of the row (the 5 of "(243y¹⁰)⁵" under
      // a lone 3): the fraction is the exponent of what the script stood on,
      // a bracket with all it holds.
      // (Small, its bar clear of the glyph before the script: the 1 over r² is a fraction's numerator.)
      if (piece.chars.every((c) => /^\d$/.test(c)) && piece.choice === row.choice && piece.size < 0.85 * row.size) {
        const em = row.size, glyphs = piece.places.map((place) => place.glyph);
        const [qx0, , qx1, qy1] = boxOf(piece), mid = (g) => (g.bbox[0] + g.bbox[2]) / 2;
        const run = row.places.filter((place) => raised.includes(place.c) && /\d/.test(plainChar(place.c)) && mid(place.glyph) > qx0 - 0.3 * piece.size && mid(place.glyph) < qx1 + 0.3 * piece.size &&
          place.glyph.origin[1] - piece.baseline > 0.3 * piece.size && place.glyph.origin[1] - piece.baseline < 1.6 * piece.size);
        const bar = run.length && bars.find((box) => box[1] >= qy1 - 0.2 * piece.size && box[3] <= run[0].glyph.bbox[1] + 0.3 * piece.size && box[0] < qx1 && box[2] > qx0);
        const k = run.length ? row.places.indexOf(run[0]) - 1 : -1, host = row.places[k];
        if (bar && host && bar[0] > (host.glyph.bbox[0] + host.glyph.bbox[2]) / 2 && run.every((place, i) => place.index === run[0].index + i) && host.index === run[0].index - 1 && host.glyph.size >= 0.85 * em &&
            !raised.includes(row.chars[run.at(-1).index + 1] ?? " ") && !crossing(row, run[0].index) &&
            !levelBeside(row, union([bar, ...glyphs.map((g) => g.bbox), ...run.map((place) => place.glyph.bbox)]), new Set([...glyphs, ...run.map((place) => place.glyph)]))) {
          const found = powerBase(row, k, run[0].index), end = run.at(-1).index + 1;
          if (found) {
            const { start, latex, inside } = found;
            const over = piece.chars.join(""), under = run.map((place) => plainChar(place.c)).join(""), fraction = Array.from(over + "/" + under);
            const boxes = [bar, ...glyphs.map((g) => g.bbox), ...row.places.filter((place) => place.index >= start && place.index < end).map((place) => place.glyph.bbox)];
            row.places = row.places.filter((place) => !run.includes(place));
            row.chars.splice(run[0].index, run.length);
            for (const place of row.places) if (place.index >= end) place.index -= run.length;
            row.own = row.own.filter((span) => !inside.includes(span)).map((span) => (span.start >= end ? { ...span, start: span.start - run.length, end: span.end - run.length } : span));
            const at = run[0].index;
            insert(row, at, fraction, { ...piece, places: [...piece.places, ...run].slice(0, fraction.filter((c) => c.trim()).length) });
            row.own.push({ start, end: at + fraction.length, latex: greekLatex(latex + "^{" + fractionLatex(over, under) + "}"), box: union(boxes),
              font_family: host.glyph.font, font_size: em, bounds_evidence: "glyph_boxes" });
            return true;
          }
        }
      }
      return false;
    };
    // Both parts alone, one over and one under a short bar, raised right
    // after a full-size glyph of the row (the 1 and x of 8^{1/x}), a raised
    // sign alone between them and the glyph going with them (8^{−1/x}).
    const stackedExponent = (over, row) => {
      const [x0, , x1, y1] = boxOf(over), size = over.size, em = row.size, mid = (item) => (boxOf(item)[0] + boxOf(item)[2]) / 2;
      if (over.size >= 0.85 * em || over.choice !== row.choice || !over.chars.every((c) => /^[\p{L}\d]$/u.test(c))) return false;
      const under = [...info.values()].find((item) => item !== over && item !== row && item.loose && Math.abs(item.size - size) < 0.1 * size &&
        Math.abs(mid(item) - mid(over)) < 0.3 * size && item.baseline - over.baseline > 0.5 * size && item.baseline - over.baseline < 1.6 * size &&
        item.chars.every((c) => /^[\p{L}\d]$/u.test(c)));
      const bar = under && bars.find((box) => box[1] >= y1 - 0.2 * size && box[3] <= boxOf(under)[1] + 0.3 * size && box[0] < x1 && box[2] > x0 &&
        box[2] - box[0] < Math.max(x1 - x0, boxOf(under)[2] - boxOf(under)[0]) + 0.6 * size);
      if (!bar || row.baseline - under.baseline < 0.12 * em || row.baseline - over.baseline > 1.2 * em) return false;
      if ([...row.blocks, ...over.blocks, ...under.blocks].some((block) => pendingOrder.has(block) || pendingBars.has(block))) return false;
      const left = Math.min(x0, boxOf(under)[0], bar[0]);
      const sign = [...info.values()].find((item) => item.loose && item !== over && item !== under && item.chars.length === 1 && /^[+\-−–]$/.test(item.chars[0]) &&
        item.size < 0.85 * em && left - boxOf(item)[2] > -0.1 * em && left - boxOf(item)[2] < 0.3 * em && row.baseline - item.baseline >= 0.12 * em && row.baseline - item.baseline <= 0.9 * em);
      // (Or the sign already written as the row's script, alone after its
      // glyph: the ⁻ of (1 − 2x)⁻ before a loose 3 over 2.)
      const mark = sign ? null : row.places.find((place) => /^[⁻⁺]$/.test(place.c) && left - place.glyph.bbox[2] > -0.1 * em && left - place.glyph.bbox[2] < 0.3 * em &&
        !raised.includes(row.chars[place.index + 1] ?? " ") && !raised.includes(row.chars[place.index - 1] ?? " ") && !row.own.some((span) => span.start <= place.index && span.end > place.index));
      const edge = sign ? boxOf(sign)[0] : mark ? mark.glyph.bbox[0] : left;
      const k = row.places.findIndex((place) => place.glyph.size >= 0.85 * em && Math.abs(place.glyph.origin[1] - row.baseline) < 0.1 * em &&
        edge - place.glyph.bbox[2] > -0.15 * em && edge - place.glyph.bbox[2] < 0.3 * em), host = row.places[k];
      if (mark && host?.index !== mark.index - 1) return false;
      const base = host && powerBase(row, k, host.index + 1), after = host ? host.index + (mark ? 2 : 1) : 0;
      if (!base || crossing(row, host.index + 1) ||
          (row.chars[after] ?? " ").trim() && (raised.includes(row.chars[after]) || row.places.some((place) => place.index === after && place.glyph.bbox[0] < Math.max(x1, boxOf(under)[2])))) return false;
      const top = over.places.map((place) => place.glyph), bottom = under.places.map((place) => place.glyph);
      if (levelBeside(row, union([bar, ...top.map((g) => g.bbox), ...bottom.map((g) => g.bbox), ...(sign ? [boxOf(sign)] : [])]),
        new Set([...top, ...bottom, ...(sign?.places ?? []).map((place) => place.glyph), ...(mark ? [mark.glyph] : [])]))) return false;
      if (mark) {
        // The written sign leaves the row; the exponent brings its own.
        row.places = row.places.filter((place) => place !== mark);
        row.chars.splice(mark.index, 1);
        for (const place of row.places) if (place.index > mark.index) place.index--;
        row.own = row.own.map((span) => (span.start > mark.index ? { ...span, start: span.start - 1, end: span.end - 1 } : span));
      }
      const minus = sign || mark?.c === "⁻";
      const added = Array.from((minus ? "-" : "") + over.chars.join("") + "/" + under.chars.join("")), at = host.index + 1;
      const boxes = [bar, host.glyph.bbox, ...top.map((g) => g.bbox), ...bottom.map((g) => g.bbox), ...(sign ? [boxOf(sign)] : [])];
      const all = { ...over, places: [...(sign?.places ?? []), ...over.places], blocks: [...(sign?.blocks ?? []), ...over.blocks, ...under.blocks] };
      insert(row, at, added, all);
      row.own = row.own.filter((span) => !base.inside.includes(span));
      row.own.push({ start: base.start, end: at + added.length, latex: greekLatex(base.latex + "^{" + (minus ? "-" : "") + fractionLatex(runLatex(top), runLatex(bottom)) + "}"),
        box: union(boxes), font_family: host.glyph.font, font_size: em, bounds_evidence: "glyph_boxes" });
      return true;
    };
    const attach = (piece, row) => {
      // (A row whose order or modulus signs are still to be written keeps its text.)
      if ([...row.blocks, ...piece.blocks].some((block) => pendingOrder.has(block) || pendingBars.has(block))) return false;
      const em = row.size, dy = row.baseline - piece.baseline, where = against(piece, row);
      if (!where || piece.choice !== row.choice || row.size < 0.99 * piece.size) return false;
      const { left, right, before, after } = where, glyphs = piece.places.map((place) => place.glyph);
      // A small fraction already read, its middle well over the row's
      // baseline right after a full-size glyph, is that glyph's exponent
      // (the −½ of 16^{−½}, a block of its own beside "16"): on a letter, a
      // number or a bracket with all it holds.
      if (piece.stack) {
        const box = boxOf(piece), middle = (box[1] + box[3]) / 2;
        if (piece.size >= 0.85 * em || row.baseline - middle < 0.45 * em || row.baseline - middle > 1.3 * em || !left || before < -0.2 * em || before > 0.3 * em ||
            left.glyph.size < 0.85 * em || Math.abs(left.glyph.origin[1] - row.baseline) > 0.1 * em || !/^[\p{L}\d)\]]$/u.test(left.c)) return false;
        const at = left.index + 1, k = row.places.indexOf(left), found = powerBase(row, k, at);
        if (!found || crossing(row, at) || raised.includes(row.chars[at] ?? " ") || levelBeside(row, box, new Set(glyphs))) return false;
        const sign = /[\-−–]/.test(piece.chars.slice(0, piece.own[0].start).join("")) ? "-" : "";
        insert(row, at, [...piece.chars], piece);
        row.own = row.own.filter((item) => !found.inside.includes(item));
        row.own.push({ start: found.start, end: at + piece.chars.length, latex: greekLatex(found.latex + "^{" + sign + piece.own[0].latex + "}"), box: union([left.glyph.bbox, box]),
          font_family: left.glyph.font, font_size: em, bounds_evidence: "glyph_boxes" });
        return true;
      }
      if (piece.size >= 0.85 * em && piece.size <= 1.18 * em && Math.abs(dy) <= 0.1 * em) {
        // A run of the row, a word space from its neighbour where the gap shows one.
        // (Of a row of words or of maths: labels side by side on a diagram
        // are no row.)
        if (Math.min(before, after) >= 0.5 * em || Math.min(before, after) < -0.15 * em) return false;
        if (!row.merged && !/\p{L}{3}|[=+×÷<>⩽⩾−-]/u.test(row.chars.join(""))) return false;
        const at = before <= after ? left.index + 1 : right.index;
        if (crossing(row, at)) return false;
        const added = [...piece.chars], gapBefore = before <= after ? before : (left ? piece.places[0].glyph.bbox[0] - left.glyph.bbox[2] : Infinity),
          gapAfter = right ? right.glyph.bbox[0] - boxOf(piece)[2] : Infinity;
        if (at > 0 && row.chars[at - 1].trim() && gapBefore >= 0.15 * em && !/^[)\],.;:′]/.test(added[0]) && !/[([]/.test(row.chars[at - 1])) added.unshift(" ");
        if (at < row.chars.length && row.chars[at].trim() && gapAfter >= 0.15 * em && !/^[)\],.;:′]/.test(row.chars[at]) && !/[([]$/.test(added.at(-1))) added.push(" ");
        const shift = at + (added[0] === " " && piece.chars[0] !== " " ? 1 : 0), spans = piece.own.map((span) => ({ ...span, start: span.start + shift, end: span.end + shift }));
        insert(row, at, added, piece);
        row.own.push(...spans);
        return true;
      }
      // A raised sign alone right before digits written in the row as a script
      // on its level (the ⁻ of "m s¹", a line of its own) leads them.
      if (piece.chars.every((c) => /^[+-]$/.test(plainChar(c).replace(/[−–]/, "-")))) {
        if (piece.chars.length !== 1 || dy < 0.12 * em || dy > 0.9 * em || !right || !raised.includes(right.c) || !/\d/.test(plainChar(right.c)) ||
            Math.abs(right.glyph.origin[1] - piece.baseline) > 0.1 * em || after < -0.15 * em || after > 0.15 * em || crossing(row, right.index) ||
            raised.includes(row.chars[right.index - 1] ?? " ") || !left || left.glyph.size < 0.85 * em || !/^[\p{L}\d)\]]$/u.test(left.c)) return false;
        insert(row, right.index, [raised["0123456789+-".indexOf(plainChar(piece.chars[0]).replace(/[−–]/, "-"))]], piece);
        return true;
      }
      if (piece.size >= 0.85 * em || piece.size < 0.5 * em || !piece.chars.every((c) => /^[\p{Script=Latin}\p{Script=Greek}\d+\-−–]$/u.test(c))) return false;
      // (Not a script of a glyph on another line: the 2 of the l₂ printed
      // under l₁, on a line of its own.)
      const elsewhere = (g) => Math.abs(g.origin[1] - piece.baseline) > 0.9 * em && pageInk.some((h) => h.size >= 0.85 * em && g.bbox[0] - h.bbox[2] > -0.2 * em && g.bbox[0] - h.bbox[2] < 0.15 * em &&
        Math.abs(h.origin[1] - row.baseline) > 0.9 * em && Math.abs(g.origin[1] - h.origin[1]) >= 0.12 * em && Math.abs(g.origin[1] - h.origin[1]) <= 0.6 * em);
      // Small ink of the page set over or under the piece, in neither, makes
      // it half of something stacked (the 2 of (9 − 3x)^½, its 1 cut off
      // with the page's head): no script.
      const [px0, , px1] = boxOf(piece), known = new Set([...glyphs, ...row.places.map((place) => place.glyph)]);
      if (pageInk.some((g) => !known.has(g) && g.size < 0.85 * em && (g.bbox[0] + g.bbox[2]) / 2 > px0 - 0.15 * piece.size && (g.bbox[0] + g.bbox[2]) / 2 < px1 + 0.15 * piece.size &&
          Math.abs(g.origin[1] - piece.baseline) > 0.2 * piece.size && Math.abs(g.origin[1] - piece.baseline) < 1.6 * em && !elsewhere(g))) return false;
      // A script goes with all of its level: small ink right beside the piece
      // on its baseline that is no script of the row already (the x of 3e^{2x}
      // set in another font, read on the line) leaves the piece as it was. A
      // sign alone is no script: its digits are somewhere else.
      if (piece.chars.every((c) => /^[+\-−–]$/.test(c))) return false;
      const scripted = new Set(row.places.filter((place) => raised.includes(place.c) || lowered.includes(place.c) ||
        row.own.some((span) => span.start <= place.index && place.index < span.end && /[\^_]/.test(span.latex))).map((place) => place.glyph));
      if (pageInk.some((g) => !glyphs.includes(g) && !scripted.has(g) && g.size < 0.85 * em && Math.abs(g.origin[1] - piece.baseline) < 0.15 * piece.size &&
          g.bbox[2] > px0 - 0.35 * em && g.bbox[0] < px1 + 0.35 * em)) return false;
      const up = dy > 0, plainText = piece.chars.map(plainChar), set = up ? raised : lowered,
        written = plainText.map((c) => set["0123456789+-".indexOf(c)] ?? c), boxes = glyphs.map((g) => g.bbox);
      if (!(up ? dy >= 0.12 * em && dy <= 0.9 * em : -dy >= 0.12 * em && -dy <= 0.6 * em)) return false;
      const span = (base, start, end, latex) => ({ start, end, latex: greekLatex(latex), box: union([base.bbox, ...boxes]), font_family: base.font, font_size: em, bounds_evidence: "glyph_boxes" });
      if (left && before > -0.2 * em && before < 0.3 * em && left.glyph.size >= 0.85 * em) {
        const at = left.index + 1, tail = row.own.find((span) => span.end === at), k = row.places.indexOf(left);
        if (crossing(row, at) || (row.chars[at] ?? " ").trim() && side(row.chars[at]) === (up ? "^" : "_")) return false;
        if (tail) {
          // (A span ending there takes the script, unless it has one on that side.)
          if (scriptSide(tail.latex) === (up ? "^" : "_")) return false;
          insert(row, at, written, piece);
          Object.assign(tail, { end: at + written.length, latex: greekLatex(tail.latex + (up ? "^{" : "_{") + runLatex(glyphs) + "}"), box: union([tail.box, ...boxes]) });
          return true;
        }
        if (!/^[\p{L}\d)\]]$/u.test(left.c)) return false;
        if (plainText.every((c) => /[\d+-]/.test(c))) { insert(row, at, written, piece); return true; }
        // (A letter power on a closing bracket stands on the bracket with
        // all it holds, the n of (1 + 4x)ⁿ: no words inside.)
        if (/^[)\]]$/.test(left.c)) {
          const found = up ? powerBase(row, k, at) : null;
          if (!found || /\p{L}{3}|[,;:]/u.test(row.chars.slice(found.start, at).join("")) || !/[\p{L}\d]/u.test(found.latex)) return false;
          insert(row, at, written, piece);
          row.own = row.own.filter((item) => !found.inside.includes(item));
          row.own.push(span(left.glyph, found.start, at + written.length, found.latex + "^{" + runLatex(glyphs) + "}"));
          return true;
        }
        const base = baseRange(row.places, k);
        if (!base || row.own.some((span) => span.end > base.place.index && span.start < at)) return false;
        insert(row, at, written, piece);
        row.own.push(span(left.glyph, base.place.index, at + written.length, base.latex + (up ? "^{" : "_{") + runLatex(glyphs) + "}"));
        return true;
      }
      // A script going on after one written in Unicode on its level (the x
      // of e^{1−x} after "e¹⁻"): digits and signs in Unicode, letters as a
      // span of the whole script on its base.
      if (left && before > -0.2 * em && before < 0.3 * em && left.glyph.size < 0.85 * em && set.includes(left.c) &&
          Math.abs(left.glyph.origin[1] - piece.baseline) < 0.1 * em) {
        const at = left.index + 1;
        let k = row.places.indexOf(left), absorbed = "";
        while (k >= 0 && set.includes(row.places[k].c) && (k === row.places.indexOf(left) || row.places[k].index === row.places[k + 1].index - 1)) absorbed = plainChar(row.places[k--].c) + absorbed;
        if (crossing(row, at) || row.own.some((span) => span.end > at - absorbed.length && span.start < at)) return false;
        if (plainText.every((c) => /[\d+-]/.test(c))) { insert(row, at, written, piece); return true; }
        const base = k >= 0 && row.places[k].index === row.places[k + 1].index - 1 && row.places[k].glyph.size >= 0.85 * em ? baseRange(row.places, k) : null;
        if (!base || row.own.some((span) => span.end > base.place.index && span.start < at)) return false;
        const host = row.places[k].glyph;
        insert(row, at, written, piece);
        row.own.push(span(host, base.place.index, at + written.length, base.latex + (up ? "^{" : "_{") + absorbed + runLatex(glyphs) + "}"));
        return true;
      }
      // A leading script: raised, right before a letter of the page's text
      // size standing alone, clear of the glyph before itself.
      if (up && em >= 0.85 * body && right && after > -0.15 * em && after < 0.2 * em && before >= 0.2 * em && right.glyph.size >= 0.85 * em && /^\p{L}$/u.test(right.c)) {
        const at = right.index, k = row.places.indexOf(right), next = row.places[k + 1];
        if (crossing(row, at) || row.own.some((span) => span.start <= at && span.end > at) ||
            (next && next.index === at + 1 && /\p{L}/u.test(next.c))) return false;
        let end = at + 1, sub = "";
        while (end < row.chars.length && lowered.includes(row.chars[end])) sub += plainChar(row.chars[end++]);
        if (row.own.some((span) => span.start < end && span.end > at)) return false;
        insert(row, at, written, piece);
        row.own.push(span(right.glyph, at, end + written.length, "{}^{" + runLatex(glyphs) + "}" + runLatex([right.glyph]) + (sub ? "_{" + sub + "}" : "")));
        return true;
      }
      return false;
    };
    // Scripts side by side on one level are one piece.
    const small = [...info.values()].filter((item) => item.loose).sort((a, b) => boxOf(a)[0] - boxOf(b)[0]);
    for (const item of small) {
      if (!info.has(item.blocks[0])) continue;
      for (let grown = true; grown; ) {
        grown = false;
        const next = small.find((other) => other !== item && info.has(other.blocks[0]) && other.choice === item.choice &&
          Math.abs(other.size - item.size) < 0.05 * item.size && Math.abs(other.baseline - item.baseline) < 0.05 * item.size &&
          boxOf(other)[0] - boxOf(item)[2] > -0.1 * item.size && boxOf(other)[0] - boxOf(item)[2] < 0.25 * item.size &&
          [...info.values()].some((row) => row.size > item.size / 0.85 && Math.abs(row.baseline - item.baseline) >= 0.12 * row.size && Math.abs(row.baseline - item.baseline) <= 0.9 * row.size));
        if (!next) break;
        const at = item.chars.length;
        insert(item, at, [...next.chars], next);
        item.merged = false;
        grown = true;
      }
    }
    for (let changed = true; changed; ) {
      changed = false;
      const pieces = [...info.values()].filter((item) => item.loose || item.stack).sort((a, b) => boxOf(a)[0] - boxOf(b)[0]);
      for (const piece of pieces) {
        const rows = [...info.values()].filter((row) => row !== piece && (!row.loose || row.size > piece.size / 0.85 || row.merged))
          .map((row) => ({ row, where: against(piece, row) })).filter(({ where }) => where)
          .sort((a, b) => Math.min(a.where.before, a.where.after) - Math.min(b.where.before, b.where.after));
        if (rows.slice(0, 2).some(({ row }) => attach(piece, row)) ||
            [...info.values()].some((row) => row !== piece && !row.loose && (exponentFraction(piece, row) || stackedExponent(piece, row))) ||
            // (A short run of the text's size may carry the stack too: the e of "y = e" under x over 2.)
            [...info.values()].some((row) => row !== piece && row.loose && row.size > piece.size / 0.85 && stackedExponent(piece, row))) { changed = true; break; }
      }
      if (changed) continue;
      // A row that took a piece goes on with the run right after it.
      for (const row of [...info.values()].filter((item) => item.merged)) {
        const next = [...info.values()].find((other) => other !== row && other.choice === row.choice && Math.abs(other.size - row.size) < 0.15 * row.size &&
          Math.abs(other.baseline - row.baseline) <= 0.15 * row.size && boxOf(other)[0] - boxOf(row)[2] > -0.15 * row.size && boxOf(other)[0] - boxOf(row)[2] < 1.2 * row.size);
        if (!next || [...row.blocks, ...next.blocks].some((block) => pendingOrder.has(block) || pendingBars.has(block))) continue;
        // (A gap of several spaces is kept as the source lines keep it.)
        const at = row.chars.length, gap = boxOf(next)[0] - boxOf(row)[2],
          space = gap >= 0.6 * row.size ? "   " : gap >= 0.15 * row.size && !/^[)\],.;:′]/.test(next.chars[0]) ? " " : "", shift = at + space.length;
        const spans = next.own.map((span) => ({ ...span, start: span.start + shift, end: span.end + shift }));
        insert(row, at, [...space, ...next.chars], next);
        row.own.push(...spans);
        changed = true;
        break;
      }
    }
    const consumed = [];
    for (const [block, row] of info) {
      if (!row.merged || row.blocks[0] !== block) continue;
      text.set(block, row.lead + row.chars.join(""));
      const leadLength = Array.from(row.lead).length;
      if (row.own.length) part.formulas.set(block, row.own.sort((a, b) => a.start - b.start).map((span) => ({ ...span, start: span.start + leadLength, end: span.end + leadLength })));
      block.lines = row.blocks.flatMap((b) => b.lines);
      block.box = union(row.blocks.map((b) => b.box));
      consumed.push(...row.blocks.slice(1));
    }
    if (consumed.length) removeBlocks(part, blocks, consumed);
  }
}
// A script goes with all of its level. Small glyphs of a row set side by
// side on one raised or lowered baseline, some written as Unicode scripts
// and some read on the line (the y of e^{4y} after "⁴", the i of 6e^{3i}),
// are one script on the glyph before them: digits and signs in Unicode,
// with letters a formula on the base. After the rows are in glyph order.
export function scriptLevels(page, parts, raw) {
  for (const part of parts)
    for (const block of part.blocks.get(page) ?? []) {
      const stored = part.text_overrides.get(block);
      if (block.kind !== "text" || block.owner || !block.lines?.length || !stored?.trim() || !/[⁰¹²³⁴-⁹⁺⁻₀-₉₊₋]/.test(stored)) continue;
      const places = inkPlaces(block, stored.trim(), raw, true)?.sort((p, q) => p.index - q.index);
      if (!places?.length) continue;
      const lead = Array.from(stored).length - Array.from(stored.trimStart()).length, chars = Array.from(stored.trim());
      const own = (part.formulas.get(block) ?? []).map((span) => ({ ...span, start: span.start - lead, end: span.end - lead }));
      const em = Math.max(...places.map((place) => place.glyph.size)), lines = [];
      // (By the baseline of the full-size glyph before it: a block may hold several lines.)
      for (const [k, place] of places.entries()) lines.push(place.glyph.size >= 0.85 * em ? place.glyph.origin[1] : lines[k - 1] ?? null);
      const level = (k) => lines[k] != null && places[k].glyph.size < 0.85 * em && Math.abs(places[k].glyph.origin[1] - lines[k]) >= 0.12 * em &&
        Math.abs(places[k].glyph.origin[1] - lines[k]) <= 0.9 * em;
      let changed = false;
      for (let k = 1; k < places.length; k++) {
        if (!level(k) || level(k - 1)) continue;
        let end = k;
        // (A decimal point goes with the digits either side of it: the 0.3 of 7^{0.3}.)
        const point = (n) => places[n].c === "." && /\d/.test(plainChar(places[n - 1]?.c ?? "")) && places[n + 1]?.index === places[n].index + 1 &&
          /\d/.test(plainChar(places[n + 1].c)) && level(n + 1) && Math.abs(places[n + 1].glyph.origin[1] - places[n].glyph.origin[1]) < 0.1 * em;
        while (end + 1 < places.length && level(end + 1) && (places[end + 1].c !== "." || point(end + 1)) && places[end + 1].index === places[end].index + 1 &&
            Math.abs(places[end + 1].glyph.origin[1] - places[k].glyph.origin[1]) < 0.1 * em &&
            places[end + 1].glyph.bbox[0] - places[end].glyph.bbox[2] < 0.3 * em && places[end + 1].glyph.bbox[0] - places[end].glyph.bbox[2] > -0.3 * em) end++;
        const run = places.slice(k, end + 1), up = run[0].glyph.origin[1] < lines[k], set = up ? raised : lowered, host = k - 1;
        const plain = run.filter((place) => !set.includes(place.c));
        k = end;
        if (!plain.length || plain.length === run.length || places[host].index !== run[0].index - 1 ||
            run[0].glyph.bbox[0] - places[host].glyph.bbox[2] > 0.3 * em ||
            !run.every((place) => set.includes(place.c) || /^[\p{Script=Latin}\p{Script=Greek}\d+\-−–.]$/u.test(place.c))) continue;
        const to = run.at(-1).index + 1, base = baseRange(places, host);
        if (!base || own.some((span) => span.end > base.place.index && span.start < to)) continue;
        for (const place of run) {
          const at = "0123456789+-".indexOf(plainChar(place.c));
          if (at >= 0) chars[place.index] = place.c = set[at];
        }
        if (run.some((place) => !set.includes(place.c)))
          own.push({ start: base.place.index, end: to, latex: greekLatex(base.latex + (up ? "^{" : "_{") + runLatex(run.map((place) => place.glyph)) + "}"),
            box: union([places[host].glyph.bbox, ...run.map((place) => place.glyph.bbox)]), font_family: places[host].glyph.font, font_size: em, bounds_evidence: "glyph_boxes" });
        changed = true;
      }
      // A Unicode script set smaller again right after a formula's own
      // script, raised or lowered against it, is that script's script (the
      // 2 of Ab^{x²}, written "$Ab^{x}$²").
      for (let k = 1; k < places.length; k++) {
        const at = places[k], before = places[k - 1], up = raised.includes(at.c), span = own.find((item) => item.end === at.index);
        if (!(up || lowered.includes(at.c)) || !span || !span.latex.endsWith("}") || before.index !== at.index - 1 || !level(k - 1) ||
            at.glyph.size >= 0.85 * before.glyph.size || at.glyph.bbox[0] - before.glyph.bbox[2] > 0.3 * em) continue;
        const shift = (before.glyph.origin[1] - at.glyph.origin[1]) / before.glyph.size;
        if (up ? shift < 0.15 || shift > 0.9 : shift > -0.1 || shift < -0.6) continue;
        let end = k;
        while (end + 1 < places.length && (up ? raised : lowered).includes(places[end + 1].c) && places[end + 1].index === places[end].index + 1 &&
            Math.abs(places[end + 1].glyph.origin[1] - at.glyph.origin[1]) < 0.1 * em) end++;
        const run = places.slice(k, end + 1);
        span.latex = span.latex.slice(0, -1) + (up ? "^{" : "_{") + run.map((place) => plainChar(place.c)).join("") + "}}";
        span.end = run.at(-1).index + 1;
        span.box = union([span.box, ...run.map((place) => place.glyph.bbox)]);
        k = end;
        changed = true;
      }
      if (!changed) continue;
      part.text_overrides.set(block, stored.slice(0, stored.length - stored.trimStart().length) + chars.join("") + stored.slice(stored.trimEnd().length));
      part.formulas.set(block, own.sort((a, b) => a.start - b.start).map((span) => ({ ...span, start: span.start + lead, end: span.end + lead })));
    }
}
// Quantities a row's join completes ("24" / "ms⁻" / "1" read as 24 ms⁻¹):
// a number with its unit, or a unit with a power, as quantities.js reads
// them, outside the row's spans. They are placed on the row's glyphs in x
// order, when its characters outside spans are those glyphs one for one
// (past a label cut from its start). A unit is upright: an italic letter is
// a variable (the m of 3m - 5n). A unit with no number is a compound of two
// symbols or more (m s⁻¹, kg m⁻³): one symbol alone is a name (A⁻¹, g⁻¹).
function rowQuantities(chars, spans, glyphs) {
  const compound = (latex) => /^\\pu\{(?:[-+(]?\d|10\^)/.test(latex) || latex.slice(4, -1).split(/[ /]+/).filter(Boolean).length >= 2;
  const printed = chars.flatMap((c, i) => (c.trim() && !spans.some((span) => span.start <= i && i < span.end) ? [i] : []));
  const ink = glyphs.filter((g) => g.c.trim() && !spans.some((span) => span.box && within(span.box, g.bbox)))
    .sort((a, b) => a.bbox[0] - b.bbox[0]).flatMap((g) => Array.from(g.c, (c) => [c, g])).slice(-printed.length);
  if (printed.length !== ink.length || printed.some((i, k) => plainChar(chars[i]) !== plainChar(ink[k][0]))) return [];
  const glyphAt = new Map(printed.map((i, k) => [i, ink[k][1]]));
  // (An italic letter tight before the unit is a variable: v and m s⁻¹.)
  const text = chars.join(""), variables = variablesBeforeUnits(text, (i) => (glyphAt.has(i) ? italicGlyph(glyphAt.get(i)) : null));
  // (No unit is printed to the power one: "m s¹" has lost the sign of m s⁻¹, and stays text.)
  const found = quantitySpans(text, variables).filter(([a, b, latex]) => (compound(latex) || variables.has(a - 1)) && !spans.some((span) => span.start < b && a < span.end) &&
    !/\p{L}1(?:[ /}]|$)/u.test(latex));
  if (!found.length) return [];
  return found.flatMap(([start, end, latex]) => {
    const placed = [...new Set(printed.filter((i) => i >= start && i < end).map((i) => glyphAt.get(i)))];
    if (placed.some((g) => /\p{L}/u.test(g.c) && italicGlyph(g))) return [];
    // The variable and its unit are one formula: v\,\pu{m s-1}.
    let from = start;
    while (variables.has(from - 1) && !spans.some((span) => span.start < from && from - 1 < span.end)) from--;
    const all = from < start ? [...new Set(printed.filter((i) => i >= from && i < start).map((i) => glyphAt.get(i))), ...placed] : placed;
    return [{ start: from, end, latex: (from < start ? chars.slice(from, start).join("") + "\\," : "") + latex, box: union(all.map((g) => g.bbox)),
      font_family: placed.at(-1).font, font_size: Math.max(...placed.map((g) => g.size)), bounds_evidence: "glyph_boxes" }];
  });
}
// A whole number printed right before a numeric fraction, a space at most
// between them, is the whole part of a mixed number: "1 $\frac{1}{3}$" is
// $1\frac{1}{3}$. A number after a digit, a point or a letter is not one.
export function mixedNumbers(page, parts) {
  for (const part of parts)
    for (const block of part.blocks.get(page) ?? []) {
      const spans = part.formulas.get(block);
      if (block.kind !== "text" || !spans?.length) continue;
      const chars = Array.from(part.text_overrides.get(block) ?? "");
      part.formulas.set(block, spans.map((span) => {
        if (!/^\\frac\{\d+\}\{\d+\}$/.test(span.latex)) return span;
        const whole = /(?<![\p{L}\p{N}.,/])(\d{1,3}) ?$/u.exec(chars.slice(0, span.start).join(""));
        const from = whole ? span.start - Array.from(whole[0]).length : -1;
        return !whole || spans.some((other) => other !== span && other.end > from && other.start < span.start) ? span
          : { ...span, start: from, latex: whole[1] + span.latex };
      }));
    }
}
// After inline variables: interleaved runs of joined rows in glyph order,
// with the spans inside them; a span across a run's edge keeps it as it was.
// A span the order splits (x^{20} read from ")x²⁰", whose script is the
// bracket's) is dropped; a lone italic letter in it stays a variable.
export function inlineRowOrder(page, parts) {
  for (const part of parts) {
    const blocks = part.blocks.get(page) ?? [], crossed = new Set();
    // A modulus sign whose place is inside a span leaves its row unsigned.
    for (const block of blocks)
      for (const edit of pendingBars.get(block) ?? [])
        if ((part.formulas.get(block) ?? []).some((span) => span.start < edit.at + edit.remove && span.end > edit.at)) crossed.add(edit.bar.key);
    for (const block of blocks) {
      const orders = pendingOrder.get(block), bars = pendingBars.get(block), row = joinedRows.get(block);
      if (!orders && !bars && !row) continue;
      pendingOrder.delete(block);
      pendingBars.delete(block);
      joinedRows.delete(block);
      let chars = Array.from(part.text_overrides.get(block) ?? ""), spans = [...(part.formulas.get(block) ?? [])];
      for (const { start, length, text, map, glyphs, scripts } of [...(orders ?? [])].sort((a, b) => b.start - a.start)) {
        const end = start + length, target = Array.from(text);
        if (spans.some((span) => span.start < end && span.end > start && (span.start < start || span.end > end))) continue;
        const grown = target.length - length;
        spans = spans.flatMap((span) => {
          if (span.start >= end) return [{ ...span, start: span.start + grown, end: span.end + grown }];
          if (span.end <= start) return [span];
          const inside = new Set(map.slice(span.start - start, span.end - start).filter((at) => at >= 0));
          const from = Math.min(...inside), to = Math.max(...inside);
          if (target.slice(from, to + 1).every((c, k) => inside.has(from + k) || !c.trim()))
            return [{ ...span, start: start + from, end: start + to + 1 }];
          return glyphs.slice(span.start - start, span.end - start).flatMap((g, k) => {
            const at = map[span.start - start + k];
            return g && /^[A-Za-z]$/.test(g.c) && isItalic(g) && !/\p{L}/u.test(target[at - 1] ?? "") && !/\p{L}/u.test(target[at + 1] ?? "")
              ? [{ start: start + at, end: start + at + 1, latex: g.c, box: g.bbox, font_family: g.font, font_size: g.size, bounds_evidence: "glyph_boxes" }]
              : [];
          });
        });
        chars = [...chars.slice(0, start), ...target, ...chars.slice(end)];
        // A script the order brings to its letter takes the spans inside it.
        for (const script of scripts ?? []) {
          const from = start + script.start, to = start + script.end;
          if (spans.some((span) => span.start < to && span.end > from && (span.start < from || span.end > to))) continue;
          spans = [...spans.filter((span) => span.start >= to || span.end <= from), { ...script, start: from, end: to }];
        }
      }
      const order = (bars ?? []).map((edit, k) => [edit, k]).sort(([a, i], [b, j]) => b.at - a.at || j - i);
      for (const [{ at, remove, text, bar }] of order) {
        if (crossed.has(bar.key)) continue;
        const add = Array.from(text), grown = add.length - remove;
        chars.splice(at, remove, ...add);
        spans = spans.map((span) => (span.start >= at + remove ? { ...span, start: span.start + grown, end: span.end + grown } : span));
      }
      part.text_overrides.set(block, chars.join(""));
      if (row) spans.push(...rowQuantities(chars, spans, row));
      if (spans.length) part.formulas.set(block, spans.sort((a, b) => a.start - b.start));
      else part.formulas.delete(block);
    }
  }
}
