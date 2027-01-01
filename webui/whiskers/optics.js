// Native ray diagrams (schema/native-formats.md §5 "Ray and force diagrams"):
// the surfaces, blocks and lenses of a drawing, its rays and where they meet
// them, its normals, axis and angles, as printed.
// Learned from Cambridge 0625 papers of 2024 and 2025 (D12): a ray is a solid
// line with an open arrowhead along it; a normal is a thin dashed line; an angle
// is a thin arc round the point where the ray meets the surface; a lens is a
// slim closed curve. Rays are often drawn wrong on purpose, so nothing is
// corrected and no angle is measured: a size is said only where it is printed.
// Pure: geometry in, an "optics" value out, or null when the figure is not a
// ray diagram.
// What cannot be explained is listed under `unrepresented`.
import { nearby, placesOf } from "./near.js";
import { drawnPaths } from "./printed-ink.js";
import { paintColour, paleInk, spendComparisons as spend, subpaths, traceSubpaths, white, boxBox, boxOf, centre, dist, mid, plain, point, pointBox as boxPoint, r1, segDist } from "./drawing-geometry.js";

const minus = (a, b) => [a[0] - b[0], a[1] - b[1]];
const unit = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const way = ([a, b]) => unit(minus(b, a));
const parallel = (p, q, by = 0.05) => Math.abs(cross(way(p), way(q))) <= by;
const inPolygon = ([x, y], ring) => {
  let within = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = [ring[i], ring[j]];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) within = !within;
  }
  return within;
};
const MEDIA = /^(?:air|glass|water|vacuum|plastic|diamond|ice|oil|perspex|block|gel|material|liquid|(?:soap )?film)$|\b(?:glass|plastic|water|air|liquid|transparent)\b/i;
const OPTICAL = /\b(?:rays?|light|spotlight|laser|mirror|lens|prism|glass|focal|images?|incident|refracted|reflected|plastic|transparent)\b/i, OTHER = /\b(?:currents?|magnet\w*|coils?|forces?|wires?|battery|cell|fields?|poles?|heat\w*|convection|barrier|gap|crests?|wavefronts?|electrons?|sound|pipes?|resistor|beaker|earthquakes?|seismic|mantle)\b/i;
// The question's own words say that its figure is about light.
const LIGHT = /\b(?:rays? of (?:\w+ )?light|light rays?|(?:narrow )?beams? of (?:\w+ )?light|lens(?:es)?|(?:plane|concave|convex) mirrors?|prism|total internal reflection|critical angle|optical fibres?)\b/i;
const LENGTH = /^\(?\d+(?:\.\d+)?\s*(?:mm|cm|m|km)\)?$/;
// A colour names light, never the glass it crosses.
const COLOUR = /^(?:red|orange|yellow|green|blue|indigo|violet|white)(?: light)?$/i;
const angleText = /^(?:\d{1,3}(?:\.\d+)?\s?°|(?:[a-zθαβφ]\s?=\s?)?\d{1,3}(?:\.\d+)?\s?°|[a-zθαβφ]|[ir][₁₂]?|[θαβ][₁₂]?)$/i;

// The strokes of a drawing as straight lines: { a, b, width, dashed }. Dashes
// painted one by one, and the solid ends of a dashed line, are one line.
function straightLines(strokes) {
  const lines = [], left = [...strokes].sort((p, q) => dist(q.a, q.b) - dist(p.a, p.b));
  // Long dashes: four or more alike on one line, with equal gaps between them;
  // those at the ends can be cut short.
  // One with no other in line within a dash's length is none, and stays so as others are taken.
  const near = nearby(left, ({ a, b }) => boxOf([a, b])), alone = new Set(), taken = new Set();
  const inRun = (one, long, d) => (s) => Math.abs(s.width - one.width) <= 0.1 && !s.dashed && dist(s.a, s.b) <= long + 0.5 && [s.a, s.b].every((p) => Math.abs(cross(d, minus(p, one.a))) <= 0.6);
  for (let i = 0; i < left.length; i++) {
    const one = left[i];
    if (one.dashed || alone.has(one)) continue;
    const long = dist(one.a, one.b), d = way([one.a, one.b]), like = inRun(one, long, d);
    if (long < 9 || long > 30 || !near(boxOf([one.a, one.b]), long + 1.5).some((s) => s !== one && !taken.has(s) && like(s))) { alone.add(one); continue; }
    spend(left.length);
    const along = (p) => dot(minus(p, one.a), d), run = left.filter(like)
      .map((s) => ({ s, from: Math.min(along(s.a), along(s.b)), to: Math.max(along(s.a), along(s.b)) })).sort((p, q) => p.from - q.from);
    const gaps = run.slice(1).map((s, k) => s.from - run[k].to);
    if (run.length < 4 || gaps.some((gap) => gap < 2 || gap > long || Math.abs(gap - gaps[0]) > 0.6) || run.slice(1, -1).some(({ from, to }) => to - from < long - 0.6)) continue;
    const at = (v) => [one.a[0] + v * d[0], one.a[1] + v * d[1]];
    for (const { s } of run) { left.splice(left.indexOf(s), 1); taken.add(s); }
    lines.push({ a: at(run[0].from), b: at(run.at(-1).to), width: one.width, dashed: true });
    i = -1;
  }
  // The joining rule below needs at least one dashed or short piece.
  // A dense set of long solid lines needs no pair search at all.
  if (left.every((s) => !s.dashed && dist(s.a, s.b) > 9)) return lines.concat(left);
  // Each takes in what goes on from its ends, in turn, until nothing does.
  const endAt = placesOf(5), free = left.map(() => true);
  left.forEach(({ a, b }, i) => { endAt.add(a, { i }); endAt.add(b, { i }); });
  for (const [first, line] of left.entries()) {
    if (!free[first]) continue;
    free[first] = false;
    const pieces = [line], after = (i) => [...new Set([line.a, line.b].flatMap((p) => endAt.near(p)).filter((one) => one.i > i && free[one.i]).map((one) => one.i))].sort((p, q) => p - q);
    for (let grown = true; grown; ) {
      grown = false;
      for (let list = after(-1), k = 0; k < list.length; k++) {
        const i = list[k], next = left[i];
        spend(1);
        // The solid stub ending a dashed line can be of another width; dashes
        // that run on from a heavier line are not part of it.
        if (Math.abs(next.width - line.width) > 0.15 && (dist(next.a, next.b) > 3 || (!line.dashed && dist(line.a, line.b) > 9))) continue;
        // A ray drawn solid runs on behind a mirror as a dashed one: two lines.
        if (Boolean(line.dashed) !== Boolean(next.dashed) && dist(...(line.dashed ? [next.a, next.b] : [line.a, line.b])) > 15) continue;
        const gap = Math.min(dist(line.a, next.a), dist(line.a, next.b), dist(line.b, next.a), dist(line.b, next.b));
        const short = Math.min(dist(next.a, next.b), dist(line.a, line.b)) <= 9;
        if (gap > 5 || !(line.dashed || next.dashed || (short && gap > 0.4))) continue;
        const d = way([line.a, line.b]), off = [next.a, next.b].map((p) => Math.abs(cross(d, minus(p, line.a))));
        if (dist(line.a, line.b) < 2 ? !parallelTo(line, next) : Math.max(...off) > 0.9) continue;
        const ends = [line.a, line.b, next.a, next.b].sort((p, q) => dot(p, d) - dot(q, d));
        [line.a, line.b] = [ends[0], ends[3]];
        line.dashed ||= next.dashed || pieces.length >= 3;
        pieces.push(next);
        free[i] = false;
        grown = true;
        // Its ends have moved.
        [list, k] = [after(i), -1];
      }
    }
    lines.push(line);
  }
  return lines;
}
// The lines that six or more are like, itself among them: at one slope and of
// one length. Looked up by slope and length.
function manyAlike(list) {
  const SLOPES = 50, bins = new Map(), dots = [], slopeOf = ({ a, b }) => Math.floor((((Math.atan2(b[1] - a[1], b[0] - a[0]) / Math.PI) + 2) % 1) * SLOPES) % SLOPES, longOf = ({ a, b }) => Math.floor(dist(a, b) / 2);
  for (const l of list) {
    // One of no length has every slope.
    if (dist(l.a, l.b) === 0) { dots.push(l); continue; }
    const key = slopeOf(l) + "," + longOf(l);
    if (bins.has(key)) bins.get(key).push(l); else bins.set(key, [l]);
  }
  return list.filter((l) => {
    let count = 0;
    const among = (others = []) => others.some((other) => parallel([l.a, l.b], [other.a, other.b], 0.06) && Math.abs(dist(l.a, l.b) - dist(other.a, other.b)) <= 2 && ++count >= 6);
    if (dots.length && (dots.includes(l) ? among(list) : among(dots))) return true;
    if (dots.includes(l)) return false;
    const slope = slopeOf(l), long = longOf(l);
    for (const i of [slope - 1, slope, slope + 1]) for (const j of [long - 1, long, long + 1]) if (among(bins.get(((i + SLOPES) % SLOPES) + "," + j))) return true;
    return false;
  });
}
// The corner of a slim solid head that points: the one off its shortest side.
const tipOf = (shape) => [0, 1, 2].map((i) => ({ p: shape[i], side: dist(shape[(i + 1) % 3], shape[(i + 2) % 3]) })).sort((a, b) => a.side - b.side)[0].p;
// An arrow drawn as an outline: a shaft and a head, seven corners alike on both sides.
function hollow(shape) {
  const c = shape.slice(0, -1);
  if (c.length === 7) for (let i = 0; i < 7; i++) {
    const p = (k) => c[(i + k + 7) % 7], base = mid(p(3), p(-3)), wide = [1, 2, 3].map((k) => dist(p(k), p(-k)));
    if ([1, 2, 3].every((k) => Math.abs(dist(p(k), p(0)) - dist(p(-k), p(0))) <= 0.6 && Math.abs(dot(way([base, p(0)]), way([p(k), p(-k)]))) <= 0.05) && wide[0] > wide[1] + 2 && Math.abs(wide[1] - wide[2]) <= 0.6 && dist(base, p(0)) >= 2 * wide[0]) return { a: base, b: p(0) };
  }
  return null;
}
// Graph paper: eight or more thin lines each way, evenly spaced over one area.
function squares(strokes) {
  const sets = [0, 1].map((k) => strokes.filter((s) => !s.dashed && s.width <= 0.8 && Math.abs(s.a[1 - k] - s.b[1 - k]) <= 0.3 && Math.abs(s.a[k] - s.b[k]) >= 80));
  const at = sets.map((set, k) => [...new Set(set.map((s) => Math.round(s.a[1 - k] * 5) / 5))].sort((p, q) => p - q).filter((v, i, all) => !i || v - all[i - 1] > 0.5));
  if (at.some((list) => list.length < 8)) return null;
  const steps = at.map((list) => list.slice(1).map((v, i) => v - list[i]).sort((p, q) => p - q)), step = steps.map((list) => list[list.length >> 1]);
  if (Math.abs(step[0] - step[1]) > 0.5 || steps.some((list, k) => list.filter((d) => Math.abs(d / step[k] - Math.round(d / step[k])) <= 0.1).length < 0.9 * list.length)) return null;
  const lines = new Set(sets.flat());
  // Graph paper rules its fives and tens heavier: those lines, by weight.
  const weights = at.map((list, k) => list.map((v) => {
    spend(sets[k].length);
    let weight = -Infinity;
    for (const s of sets[k]) if (Math.abs(s.a[1 - k] - v) <= 0.5) weight = Math.max(weight, s.width);
    return weight;
  }));
  const all = weights.flat(), thin = Math.min(...all), top = Math.max(...all);
  const pick = (test) => { const [y, x] = at.map((list, k) => list.filter((_, i) => test(weights[k][i])).map(r1)); return x.length || y.length ? { x, y } : null; };
  const bold = top >= 1.4 * thin ? pick((w) => w >= top - 0.05) : null, mid = bold && pick((w) => w >= 1.4 * thin && w < top - 0.05);
  return { lines, bold, mid, step: r1(step[0]), y: at[0], x: at[1], box: boxOf([...lines].flatMap(({ a, b }) => [a, b])) };
}
const parallelTo = (p, q) => Math.abs(cross(way([p.a, p.b]), way([q.a, q.b]))) <= 0.2;

// The side on which a level or upright line is hatched by a pattern: one of
// strokes, painted through a clip that is a narrow strip along the line. A unit
// vector across the line, or null.
export function hatchedSide(line, evidence) {
  const [a, b] = [line[0], line.at(-1)], k = Math.abs(a[1] - b[1]) <= 1 ? 1 : Math.abs(a[0] - b[0]) <= 1 ? 0 : -1;
  if (k < 0) return null;
  const paths = drawnPaths(evidence ?? undefined);
  for (const { op, seqno } of evidence?.operations ?? []) {
    if (op !== "beginTile") continue;
    const box = paths.find((path) => path.seqno === seqno - 1 && path.clip)?.bbox;
    if (!box || box[k + 2] - box[k] > 10 || box[3 - k] - box[1 - k] < 0.8 * dist(a, b)) continue;
    if (Math.min(box[3 - k], Math.max(a[1 - k], b[1 - k])) - Math.max(box[1 - k], Math.min(a[1 - k], b[1 - k])) < 0.8 * dist(a, b)) continue;
    const near = Math.min(Math.abs(box[k] - a[k]), Math.abs(box[k + 2] - a[k])), side = Math.sign((box[k] + box[k + 2]) / 2 - a[k]);
    if (near > 1.5 || !side || !paths.some((path) => path.paint === "stroke" && path.seqno > seqno && path.seqno <= seqno + 5)) continue;
    // How the pattern's strokes run: how far apart along the line, and how far along for each point away from it.
    const drawn = paths.find((path) => path.paint === "stroke" && path.seqno > seqno && path.seqno <= seqno + 5), [p, q] = subpaths(drawn);
    const run = [p.at(-1)[0] - p[0][0], p.at(-1)[1] - p[0][1]], lean = Math.abs(run[k]) > 0.1 ? run[1 - k] / run[k] : 0;
    const step = q ? Math.abs(q[0][1 - k] - p[0][1 - k] - (q[0][k] - p[0][k]) * lean) : 0;
    return { side: k ? [0, side] : [side, 0], hatching: { depth: r1(side > 0 ? box[k + 2] - a[k] : a[k] - box[k]), step: r1(step >= 1 ? step : 5), lean: Math.round(lean * side * 100) / 100, width: r1(drawn.lineWidth || 0.3) } };
  }
  return null;
}

// The figure's box with the hatching behind its mirrors (line, side, hatching), which layout leaves out.
export function boxWith(box, hatched) {
  return boxOf([[box[0], box[1]], [box[2], box[3]], ...hatched.flatMap(({ line, side, hatching }) => [line[0], line.at(-1)].map((p) => [0, 1].map((k) => p[k] + side[k] * hatching.depth)))]);
}

// At least twelve parallel slanting strokes in one thin path. Check without
// retaining every stroke of a large hatch. Each needs at least a move and line.
function mirrorHatching(path) {
  if (path.segments.length < 24) return false;
  let first, count = 0;
  for (const piece of traceSubpaths(path)) {
    first ??= piece;
    if (piece.length !== 2 || !parallel(piece, first, 0.02)) return false;
    count++;
  }
  return count >= 12 && Math.min(...way(first).map(Math.abs)) > 0.15;
}

// block: a figure that is neither a chart nor a flow graph; owned: the labels
// it owns; text: their printed text; paths: the page's vector paths; images:
// its raster images; others: the page's text blocks the figure does not own;
// spaces: its answer spaces.
export function optics(block, page, owned, text, paths, excluded, images = [], others = [], spaces = [], evidence = null) {
  const [bx0, by0, bx1, by1] = block.box, frame = [bx0 - 3, by0 - 3, bx1 + 3, by1 + 3];
  const inside = (b) => b[0] >= frame[0] && b[1] >= frame[1] && b[2] <= frame[2] && b[3] <= frame[3];
  const reasons = new Set(), printed = (b) => String(text.get(b) ?? "").replace(/\s+/g, " ").trim();
  // Only positive exclusions: unlabelled diagrams can still be read by shape.
  const words = owned.map(printed).join(" ");
  if (OTHER.test(words) || /\b(?:NOT TO|SCALE)\b/.test(words)) return null;

  // 1. Strokes: straight pieces, open arrowheads, filled heads, arcs, outlines.
  let strokes = [];
  const heads = [], solids = [], arcs = [], outlines = [], dots = [], corners = [], pale = [], drawn = [], painted = [];
  let odd = 0, shaded = false;
  const bodies = [], dotAt = placesOf(1), bodyAt = placesOf(1), outlineAt = placesOf(4);
  const addDot = (at) => { if (dotAt.near(at).some((p) => dist(p, at) <= 1)) return; dots.push(at); dotAt.add(at, at); };
  const outline = (one) => { outlines.push(one); outlineAt.add(one.box, one); };
  for (const path of paths) {
    if (excluded.has(path.seqno) || path.paint === "endPath" || !path.bbox || boxBox(path.bbox, frame) !== 0 || white(path)) continue;
    const width = path.lineWidth ?? 0, dashed = Boolean(path.dash?.length), fill = path.paint !== "stroke";
    // One path of many equal slanting strokes, cut to a strip by a clip, is the
    // hatching behind a mirror.
    if (!fill && width <= 0.3 && mirrorHatching(path)) { shaded = true; continue; }
    const grey = paleInk(path);
    for (const points of traceSubpaths(path)) {
      const box = boxOf(points);
      if (!inside(box)) continue;
      if (grey) pale.push({ grey, at: centre(box), a: points[0], b: points.at(-1), dot: fill || points.curved });
      const w = box[2] - box[0], h = box[3] - box[1], shape = plain(points), closed = dist(points[0], points.at(-1)) <= 0.6;
      // The fill of a line without an area paints nothing.
      if (path.paint === "fill" && shape.length < 3 && Math.max(w, h) > 4.6) continue;
      if (fill && Math.max(w, h) <= 4.6) { addDot(centre(box)); continue; }
      // A solid head; a taller one (an object's arrow) is slim, as no prism is.
      if (fill && closed && shape.length === 4 && (Math.max(w, h) <= 18 || (Math.max(w, h) <= 26 && Math.max(w, h) >= 1.6 * Math.min(w, h)))) { solids.push(shape.slice(0, 3)); continue; }
      // A small circle, filled or not, stands for an object; a dashed one for its image.
      if (closed && points.curved && Math.abs(w - h) <= 0.6 && w > 4.6 && w <= 18) {
        const known = bodyAt.near(centre(box)).find((one) => dist(one.at, centre(box)) <= 1);
        if (known) known.filled ||= fill; else { bodies.push({ at: centre(box), r: w / 2, filled: fill, dashed }); bodyAt.add(centre(box), bodies.at(-1)); }
        continue;
      }
      // A line can be painted as a thin filled box.
      const thin = fill && closed && !points.curved && shape.length === 5 && [0, 1].find((k) => dist(shape[k], shape[k + 1]) <= 1.5 && dist(shape[k + 1], shape[k + 2]) >= 20);
      if (thin === 0 || thin === 1) { strokes.push({ a: mid(shape[thin], shape[thin + 1]), b: mid(shape[thin + 2], shape[thin + 3] ?? shape[0]), width: dist(shape[thin], shape[thin + 1]), dashed: false }); continue; }
      // The outline of a dot.
      if (closed && points.curved && Math.max(w, h) <= 4.6) { addDot(centre(box)); continue; }
      const arrow = closed && !points.curved && hollow(shape);
      if (arrow) {
        if (!drawn.some((one) => dist(one.b, arrow.b) <= 1)) drawn.push({ ...arrow, width, arrow: { points: null, tip: arrow.b }, outline: shape });
        continue;
      }
      if (closed && Math.max(w, h) >= 20 && Math.min(w, h) >= 4) {
        painted.push({ box, colour: fill ? paintColour(path) : null });
        if (!outlineAt.near(box).some((one) => boxBox(one.box, box) === 0 && Math.abs(one.box[0] - box[0]) + Math.abs(one.box[1] - box[1]) + Math.abs(one.box[2] - box[2]) + Math.abs(one.box[3] - box[3]) <= 4)) outline({ points, shape, box });
        continue;
      }
      // An open arrowhead painted as a thin filled shape.
      if (fill && closed && shape.length >= 6 && shape.length <= 9 && Math.max(w, h) <= 13) {
        // Its point is the corner about which the shape is the same on both sides.
        const corners_ = shape.slice(0, -1), found = corners_.flatMap((tip) => corners_.flatMap((p, i) => corners_.slice(i + 1).filter((q) => p !== tip && q !== tip && dist(p, q) >= 2.5 && Math.abs(dist(tip, p) - dist(tip, q)) <= 0.6)
          .map((q) => ({ tip, legs: [p, q], far: segDist(tip, p, q), on: way([tip, mid(p, q)]) }))))
          .filter(({ tip, on }) => corners_.every((p) => [dot(on, minus(p, tip)), cross(on, minus(p, tip))].every((v, k, [, off]) => Math.abs(off) <= 0.8 || corners_.some((q) => Math.hypot(dot(on, minus(q, tip)) - dot(on, minus(p, tip)), cross(on, minus(q, tip)) + off) <= 0.8))))
          .sort((p, q) => q.far - p.far || dist(...q.legs) - dist(...p.legs))[0];
        if (found?.far >= 2.5) { heads.push({ tip: found.tip, legs: found.legs, points: [found.legs[0], found.tip, found.legs[1]] }); continue; }
      }
      if (fill) { odd += 1; continue; }
      // A long curve, however slightly bent, is no straight line.
      if (points.curved && !dashed && Math.max(w, h) > 60 && points.some((p) => segDist(p, points[0], points.at(-1)) >= 1)) { outline({ points, shape, box, open: true }); continue; }
      // A flat arc straightens to a line, but was drawn as more than its ends.
      if (shape.length === 2 && points.length > 2 && !dashed && (Math.max(w, h) <= 13 || (Math.max(w, h) <= 60 && points.some((p) => segDist(p, points[0], points.at(-1)) >= 0.4)))) { arcs.push({ points, width }); continue; }
      if (shape.length === 3) {
        const [p, tip, q] = shape, [d, e] = [dist(p, tip), dist(q, tip)], turn = dot(unit(minus(p, tip)), unit(minus(q, tip)));
        if (Math.max(d, e) <= 13 && Math.min(d, e) >= 2.5) {
          if (Math.abs(turn) <= 0.12 && width <= 0.7) corners.push(shape); else if (turn < -0.3) arcs.push({ points, width }); else heads.push({ tip, legs: [p, q], points: shape });
          continue;
        }
      }
      // A square corner can be drawn with the side that lies on the surface too.
      if (shape.length === 4 && !points.curved && width <= 0.7 && Math.max(w, h) <= 13 && Math.min(w, h) >= 2.5 && [1, 2].every((i) => Math.abs(dot(way([shape[i], shape[i - 1]]), way([shape[i], shape[i + 1]]))) <= 0.05)) { corners.push(shape); continue; }
      if (closed && shape.length === 5 && !points.curved && width <= 0.7 && Math.max(w, h) <= 18 && [1, 2, 3].every((i) => Math.abs(dot(way([shape[i], shape[i - 1]]), way([shape[i], shape[i + 1]]))) <= 0.05) && dist(shape[0], shape[1]) >= 2.5 && Math.abs(dist(shape[0], shape[1]) - dist(shape[1], shape[2])) <= 0.6) { corners.push(shape); continue; }
      // So does a longer one, to two strokes that hardly turn.
      if (shape.length === 3 && points.length > 3 && !dashed && Math.max(w, h) <= 60) { arcs.push({ points, width }); continue; }
      if (shape.length > 3 && Math.max(w, h) <= 60 && !dashed) { arcs.push({ points, width }); continue; }
      if (shape.length > 6) { outline({ points, shape, box, open: true }); continue; }
      shape.slice(1).forEach((b, i) => strokes.push({ a: shape[i], b, width, dashed }));
    }
  }
  // The two faces of a lens drawn as a curve each, from end to end.
  const openAt = placesOf(1.5), turnOf = new Map(outlines.map((one, i) => [one, i])), joined = new Set();
  for (const one of outlines) if (one.open) for (const end of [0, -1]) openAt.add(one.points.at(end), { one });
  for (const one of outlines) if (one.open) {
    const beside = [0, -1].flatMap((end) => openAt.near(one.points.at(end))).map((two) => two.one).sort((p, q) => turnOf.get(p) - turnOf.get(q));
    const other = beside.find((two) => two !== one && two.open && !joined.has(two) && [[0, -1], [-1, 0]].some(([i, j]) => dist(one.points[0], two.points.at(i)) <= 1.5 && dist(one.points.at(-1), two.points.at(j)) <= 1.5));
    if (!other) continue;
    const back = dist(one.points.at(-1), other.points[0]) <= 1.5 ? other.points : [...other.points].reverse(), points = [...one.points, ...back];
    points.curved = true;
    Object.assign(one, { points, shape: plain(points), box: boxOf(points), open: false });
    outlines.splice(outlines.indexOf(other), 1);
    joined.add(other);
  }
  // Drawings in the cells of a ruled table: its frame holds all the rest and has
  // rules running from side to side.
  const rules = [], onRule = (p) => rules.some((l) => l.slice(1).some((q, i) => segDist(p, l[i], q) <= 0.6));
  const table = outlines.find(({ shape, box }) => shape.length === 5 && outlines.length > 2 && outlines.every((one) => one.box[0] >= box[0] - 1 && one.box[1] >= box[1] - 1 && one.box[2] <= box[2] + 1 && one.box[3] <= box[3] + 1));
  if (table) {
    rules.push(table.shape);
    for (let grown = true; grown; ) {
      grown = false;
      for (const s of [...strokes]) if (!s.dashed && dist(s.a, s.b) >= 30 && Math.min(Math.abs(s.a[0] - s.b[0]), Math.abs(s.a[1] - s.b[1])) <= 0.3 && onRule(s.a) && onRule(s.b)) { rules.push([s.a, s.b]); strokes.splice(strokes.indexOf(s), 1); grown = true; }
    }
    if (rules.length >= 3) outlines.splice(outlines.indexOf(table), 1); else { for (const [a, b] of rules.splice(0).slice(1)) strokes.push({ a, b, width: 0.5, dashed: false }); }
  }
  // Graph paper behind the drawing: many thin lines both ways at one step.
  const grid = squares(strokes);
  if (grid) strokes = strokes.filter((s) => !grid.lines.has(s));
  // A line with a solid head at each end, pointing out, measures a distance.
  // Read before lines that run on from each other are joined.
  const measures = [], tipAt = placesOf(14);
  for (const shape of solids) tipAt.add(tipOf(shape), { shape, tip: tipOf(shape) });
  for (const s of [...strokes]) {
    if (solids.length < 2) break;
    const ends = [[s.a, s.b], [s.b, s.a]].map(([end, other]) => tipAt.near(end)
      .filter(({ shape, tip }) => dist(tip, end) <= 14 && solids.includes(shape) && Math.min(...shape.map((p) => dist(p, end))) <= 5 && Math.abs(cross(way([other, end]), minus(tip, end))) <= 0.8 && dot(way([other, end]), unit(minus(tip, mid(...shape.filter((p) => p !== tip))))) >= 0.98)
      .sort((p, q) => dist(p.tip, end) - dist(q.tip, end))[0]);
    if (!ends[0] || !ends[1] || ends[0].shape === ends[1].shape || dist(ends[0].tip, ends[1].tip) < 14) continue;
    strokes.splice(strokes.indexOf(s), 1);
    for (const { shape } of ends) solids.splice(solids.indexOf(shape), 1);
    measures.push({ a: ends[0].tip, b: ends[1].tip, width: s.width, guide: "distance", tips: ends.map(({ shape, tip }) => { const [p, q] = shape.filter((one) => one !== tip); return [p, tip, q]; }) });
  }
  // Its line can be hidden in graph paper, or be missing: two heads that point
  // away from each other with a length printed between them.
  const lengths = [...owned, ...others].filter((b) => b.box && LENGTH.test(printed(b)));
  if (lengths.length) for (let i = 0; i < solids.length; i++) for (let j = i + 1; j < solids.length; j++) {
    spend(1);
    const ends = [solids[i], solids[j]].map((shape) => ({ shape, tip: tipOf(shape) })), [a, b] = ends.map(({ tip }) => tip);
    if (dist(a, b) < 14 || !ends.every(({ shape, tip }, k) => dot(unit(minus(tip, mid(...shape.filter((p) => p !== tip)))), unit(minus(tip, k ? a : b))) >= 0.98)) continue;
    if (!lengths.some((one) => segDist(centre(one.box), a, b) <= 16 && Math.min(dist(centre(one.box), a), dist(centre(one.box), b)) > 6)) continue;
    // Nothing else of the kind stands between them.
    if (solids.some((shape, k) => k !== i && k !== j && segDist(centre(boxOf(shape)), a, b) <= 1.5 && Math.min(...shape.flatMap((p) => [dist(p, a), dist(p, b)])) > 1)) continue;
    measures.push({ a, b, width: 0.5, guide: "distance", tips: ends.map(({ shape, tip }) => { const [p, q] = shape.filter((one) => one !== tip); return [p, tip, q]; }) });
    solids.splice(j, 1), solids.splice(i--, 1);
    break;
  }
  const lines = straightLines(strokes);
  // An arrowhead can be two strokes meeting at its tip.
  const lineBox = ({ a, b }) => boxOf([a, b]), linesNear = nearby(lines, lineBox), shortNear = nearby(lines.filter((l) => dist(l.a, l.b) <= 18), lineBox);
  for (const one of lines) if (!one.used && dist(one.a, one.b) <= 18) {
    const other = shortNear(lineBox(one), 0.7).find((two) => two !== one && !two.used && !two.dashed && dist(two.a, two.b) <= 18 && Math.abs(dist(two.a, two.b) - dist(one.a, one.b)) <= 2.5 && [one.a, one.b].some((p) => [two.a, two.b].some((q) => dist(p, q) <= 0.6)));
    if (!other || one.dashed) continue;
    const tip = [one.a, one.b].find((p) => [other.a, other.b].some((q) => dist(p, q) <= 0.6)), legs = [one, other].map((l) => (dist(l.a, tip) <= 0.6 ? l.b : l.a));
    const back = unit(minus(mid(...legs), tip)), large = Math.max(dist(one.a, one.b), dist(other.a, other.b)) > 13;
    const on = linesNear([...tip, ...tip], 1.3).some((l) => l !== one && l !== other && dist(l.a, l.b) > (large ? 40 : 13) && segDist(tip, l.a, l.b) <= 1.2 && (!large || Math.abs(dot(way([l.a, l.b]), back)) >= 0.99));
    if (!on) continue;
    one.used = other.used = true;
    heads.push({ tip, legs, points: [legs[0], tip, legs[1]] });
  }
  const free = lines.filter((line) => !line.used), lineTurn = new Map(free.map((l, i) => [l, i])), stretched = new Set(), freeNear = nearby(free, lineBox);
  // (A line that a head makes longer is asked about every time.)
  const freeBy = (box, pad) => (stretched.size ? [...new Set([...freeNear(box, pad), ...stretched])].sort((p, q) => lineTurn.get(p) - lineTurn.get(q)) : freeNear(box, pad));
  // 2. Arrowheads on lines: rays. A filled head at a line's end is an arrow
  // (an object or an image), unless the line meets a surface.
  for (const head of heads) {
    // Strokes that hardly open are no head (the threads that hold the lens of an eye).
    if (!(dot(...head.legs.map((p) => unit(minus(p, head.tip)))) <= 0.97)) continue;
    const back = unit(minus(mid(...head.legs), head.tip));
    const line = freeBy([...head.tip, ...head.tip], 1.6).filter((l) => !l.dashed || dist(l.a, l.b) > 20).map((l) => ({ l, off: segDist(head.tip, l.a, l.b), along: dot(way([l.a, l.b]), back) }))
      .filter(({ off, along }) => off <= 1.5 && Math.abs(along) >= 0.9)
      // A ray drawn along a surface: the head is the heavier line's.
      .sort((p, q) => p.off - q.off).filter(({ off }, i, all) => off - all[0].off <= 0.4).sort((p, q) => q.l.width - p.l.width || p.off - q.off)[0];
    if (!line) { odd += 1; continue; }
    const forward = line.along < 0;
    if (line.l.heading !== undefined && line.l.heading !== forward) line.l.both = true;
    line.l.heading = forward;
    (line.l.heads ??= []).push(head.points);
  }
  const arrows = [...drawn], tipped = measures.flatMap(({ tips }) => tips);
  for (const [p, q, r] of solids) {
    const close = freeBy(boxOf([p, q, r]), 1.9);
    const tips = [[p, q, r], [q, r, p], [r, p, q]].map(([tip, b, c]) => ({ tip, base: mid(b, c), points: [b, tip, c] }));
    const found = tips.flatMap(({ tip, base, points }) => close.map((l) => ({ l, points, tip, base, off: Math.min(segDist(base, l.a, l.b), segDist(mid(base, tip), l.a, l.b)), along: dot(way([l.a, l.b]), unit(minus(tip, base))), end: Math.min(dist(l.a, base), dist(l.b, base), dist(l.a, tip), dist(l.b, tip)) })))
      .filter(({ off, along }) => off <= 1.8 && Math.abs(along) >= 0.96).sort((s, t) => Number(Boolean(s.l.dashed)) - Number(Boolean(t.l.dashed)) || t.along ** 2 - s.along ** 2)[0];
    if (!found) { odd += 1; continue; }
    const { l, points, along, end, tip } = found;
    tipped.push(points);
    if (end <= 5 && dist(l.a, l.b) <= 90) {
      const first = l.arrow;
      l.arrow = { points, tip };
      if (along > 0) l.b = tip; else l.a = tip;
      stretched.add(l);
      if (!first) arrows.push(l);
    } else { l.heading = along > 0; l.solid = { points, tip }; }
  }
  // An image taller than most: drawn as the object's arrow is, and parallel to it.
  for (const l of free) if (l.solid && !l.dashed && arrows.some((one) => Math.abs(one.width - l.width) <= 0.1 && parallel([one.a, one.b], [l.a, l.b], 0.03)) && !free.some((ray) => ray.heading !== undefined && !ray.solid && Math.abs(ray.width - l.width) <= 0.1)) {
    l.arrow = l.solid;
    if (l.heading) l.b = l.solid.tip; else l.a = l.solid.tip;
    l.heading = undefined;
    arrows.push(l);
  }
  // Thin lines with heads beside the heavier rays give a distance; one that
  // leaves where a heavier ray arrives is a weaker ray (partial reflection).
  const heaviest = Math.max(0, ...free.filter((l) => l.heading !== undefined && !l.arrow).map((l) => l.width));
  const light = (l) => l.width <= 0.65 && heaviest >= 0.75, strong = free.filter((l) => l.heading !== undefined && !l.arrow && !l.both && !light(l));
  const weaker = (l) => light(l) && strong.some((ray) => dist(ray.heading ? ray.b : ray.a, l.heading ? l.a : l.b) <= 1.2);
  for (const l of free) if (l.heading !== undefined && !l.arrow && (l.both || (light(l) && !weaker(l)))) { l.guide = "distance"; l.heading = undefined; }
  const headed = free.filter((l) => l.heading !== undefined && !l.arrow);
  if (!headed.length && !arrows.length) return null;

  // 3. Elements: closed outlines, slim curved ones being lenses; curved
  // surfaces; and the straight lines that headed rays end on.
  const elements = [];
  for (const { points, shape, box, open } of outlines) {
    const w = box[2] - box[0], h = box[3] - box[1], slim = Math.max(w, h) / Math.min(w, h) >= 4;
    const kind = open ? "surface" : slim && (points.curved || points.length >= 12) ? "lens" : "block";
    elements.push({ kind, points, closed: !open, box, ...(kind === "block" ? { shape: shape.length === 4 ? "triangle" : shape.length === 5 ? "rectangle" : shape.length <= 8 ? "polygon" : "curved" } : {}) });
  }
  // The axis of a lens: the long line through its middle, across it.
  const lenses = elements.filter(({ kind }) => kind === "lens");
  const along = ({ box }) => (box[2] - box[0] > box[3] - box[1] ? [1, 0] : [0, 1]);
  const guides = [...measures, ...free.filter((l) => l.guide === "distance")];
  for (const lens of lenses) {
    const axis = free.filter((l) => l.heading === undefined && !l.arrow && !l.element && dist(l.a, l.b) >= 60 && Math.abs(dot(way([l.a, l.b]), along(lens))) <= 0.05 && segDist(centre(lens.box), l.a, l.b) <= 6)
      .sort((p, q) => dist(q.a, q.b) - dist(p.a, p.b))[0];
    if (axis && !axis.guide) { axis.guide = "axis"; guides.push(axis); }
    // An arrow each way along it is the sign of a lens, never a ray.
    for (const l of free) if (l !== axis && !l.guide && (l.heading === undefined || dist(l.a, l.b) >= 20) && !l.arrow && Math.abs(dot(way([l.a, l.b]), along(lens))) >= 0.98 && segDist(centre(lens.box), l.a, l.b) <= 2.5) {
      if (l.heading !== undefined) { headed.splice(headed.indexOf(l), 1); l.heading = undefined; }
      l.guide = "plane";
      guides.push(l);
    }
  }
  const axis = guides.find(({ guide }) => guide === "axis");
  // A lens with its axis and an object or image on it: the drawing to which the
  // candidate adds the rays.
  const still = !headed.length;
  if (still && !(axis && arrows.some((one) => Math.abs(dot(way([one.a, one.b]), way([axis.a, axis.b]))) <= 0.05 && Math.min(segDist(one.a, axis.a, axis.b), segDist(one.b, axis.a, axis.b)) <= 2))) return null;
  const stands = (l) => Boolean(axis) && !l.arrow && !l.guide && !l.dashed && l.heading === undefined && l.width >= 1.3 && dist(l.a, l.b) >= 8 && Math.abs(dot(way([l.a, l.b]), way([axis.a, axis.b]))) <= 0.05 && Math.min(segDist(l.a, axis.a, axis.b), segDist(l.b, axis.a, axis.b)) <= 1.6;
  // The edges of an element that come within `by` of a place, in their order.
  const edgeSets = new Map(), edgesBy = (element, p, by) => {
    if (!edgeSets.has(element)) edgeSets.set(element, nearby(element.points.slice(1).map((q, i) => [element.points[i], q]), boxOf));
    return edgeSets.get(element)([...p, ...p], by + 0.1);
  };
  const edgeAt = (element, p, by = 1.6) => edgesBy(element, p, by).some(([o, q]) => segDist(p, o, q) <= by);
  const touches = (l, p) => segDist(p, l.a, l.b) <= 1.6 && Math.min(dist(p, l.a), dist(p, l.b)) > 4;
  for (const l of free) if (!l.dashed && !l.arrow && !l.guide && l.heading === undefined && dist(l.a, l.b) >= 20) {
    const met = headed.filter((ray) => [ray.a, ray.b].some((p) => touches(l, p)));
    // A thick line is a screen or a surface by itself.
    if (((met.length && dist(l.a, l.b) >= 30) || (l.width >= 1.3 && !stands(l))) && !elements.some((e) => [l.a, mid(l.a, l.b), l.b].every((p) => edgeAt(e, p)))) { l.element = true; elements.push({ kind: "surface", points: [l.a, l.b], closed: false, line: l, box: boxOf([l.a, l.b]) }); }
  }
  // So is a like line from the end of one (two mirrors in a corner), or beside
  // it from end to end (the other face of a film).
  for (let i = 0; i < elements.length; i++) { const e = elements[i]; if (e.line) for (const l of free) {
    if (l.dashed || l.arrow || l.guide || l.element || l.heading !== undefined || Math.abs(l.width - e.line.width) > 0.1 || dist(l.a, l.b) < 30) continue;
    const ends = [[0, 1], [1, 0]].map((k) => Math.max(dist(l.a, e.points[k[0]]), dist(l.b, e.points[k[1]]))), [p, q] = e.points;
    const corner = Math.abs(dot(way([l.a, l.b]), way(e.points))) <= 0.98 && [l.a, l.b].some((end) => Math.min(dist(end, p), dist(end, q)) <= 1.6) && Math.abs(dist(l.a, l.b) - dist(p, q)) <= 0.1 * dist(p, q);
    const face = Math.min(...ends) <= 0.5 * dist(p, q) && parallel([l.a, l.b], e.points, 0.02) && Math.abs(dist(l.a, l.b) - dist(p, q)) <= 2 && [l.a, l.b].every((end) => [p, q].some((o) => Math.abs(dot(way(e.points), minus(end, o))) <= 1.5));
    if (corner || face) { l.element = true; elements.push({ kind: "surface", points: [l.a, l.b], closed: false, line: l, box: boxOf([l.a, l.b]) }); }
  } }
  // The side of a filled block drawn as a line too, from corner to corner.
  function sideOf(e, l) {
    if (!e.closed || boxPoint(l.a, e.box) > 1.6 || boxPoint(l.b, e.box) > 1.6) return false;
    for (const [p, q] of edgesBy(e, l.a, 1.6)) {
      if ((dist(l.a, p) <= 1.6 && dist(l.b, q) <= 1.6) ||
          (dist(l.a, q) <= 1.6 && dist(l.b, p) <= 1.6)) return true;
    }
    return false;
  }
  for (const l of free) if (!l.dashed && !l.arrow && !l.guide && !l.element && l.heading === undefined && elements.some((e) => sideOf(e, l))) l.edge = true;
  // A line named as a mirror is one, also where no ray meets it.
  const named = [...owned, ...others].filter((b) => b.box && /\bmirror\b/i.test(printed(b)));
  for (const l of free) if (!l.dashed && !l.arrow && !l.guide && !l.element && !l.edge && l.heading === undefined && l.width >= 0.8 && dist(l.a, l.b) >= 30 && named.some((b) => Math.min(boxPoint(l.a, b.box), boxPoint(l.b, b.box), boxPoint(mid(l.a, l.b), b.box)) <= 8)) {
    l.element = true;
    elements.push({ kind: "surface", points: [l.a, l.b], closed: false, line: l, box: boxOf([l.a, l.b]) });
  }
  if (!elements.length) return null;

  // A thin line across the end of a measured distance shows what it reaches.
  for (const l of free) if (!l.guide && !l.arrow && !l.element && !l.edge && l.heading === undefined && l.width <= 0.7 && guides.some((g) => g.guide === "distance" && Math.abs(dot(way([l.a, l.b]), way([g.a, g.b]))) <= 0.05 && [g.a, g.b].some((p) => segDist(p, l.a, l.b) <= 1.2))) { l.guide = "construction"; guides.push(l); }
  // An object or image can be drawn without a head, standing on the axis.
  for (const l of free) if (stands(l)) arrows.push(Object.assign(l, { arrow: { points: null } }));

  // 4. Where rays meet elements: at a ray's end on an edge, on a lens's middle
  // plane, or where two rays meet.
  const meets = (element, p) => (element.kind === "lens" ? inPolygon(p, element.points) || edgeAt(element, p, 2) : edgeAt(element, p));
  const points = [];
  const at = (p) => points.find((one) => dist(one.at, p) <= 2.2);
  const note = (p) => {
    const known = at(p);
    if (known) return known;
    const on = elements.find((element) => meets(element, p));
    if (!on) return null;
    const one = { at: p, on, rays: [] };
    points.push(one);
    return one;
  };
  const rays = [...headed];
  // A ray that runs along a surface goes on: its far end meets nothing.
  const skims = (ray, p) => p === (ray.heading ? ray.b : ray.a) && elements.some((e) => e.points.slice(1).some((q, i) => segDist(ray.a, e.points[i], q) <= 1.6 && segDist(ray.b, e.points[i], q) <= 1.6));
  for (const ray of headed) for (const p of [ray.a, ray.b]) if (!skims(ray, p)) note(p);
  // A plain line from such a point, or from edge to edge, is a ray too.
  for (let grown = true; grown; ) {
    grown = false;
    for (const l of free) if (!rays.includes(l) && !l.element && !l.edge && !l.guide && !l.arrow && !l.dashed && l.width >= 0.7 && dist(l.a, l.b) > 8 && [l.a, l.b].some((p) => at(p) || rays.some((ray) => Math.abs(ray.width - l.width) <= 0.15 && Math.min(dist(ray.a, p), dist(ray.b, p)) <= 1.2))) {
      rays.push(l);
      for (const p of [l.a, l.b]) note(p);
      grown = true;
    }
  }
  for (const ray of rays) for (const end of ["a", "b"]) {
    const one = at(ray[end]);
    if (one) { one.rays.push(ray); ray[end + "Point"] = one; }
  }
  const joints = points.filter((one) => one.rays.length > 1);
  // Arrows on other apparatus (circuits, motors, flows of heat, waves), maths
  // figures with marked parallel lines, and plain axes are no rays: without a
  // word of optics, a ray must arrive where another leaves, at a normal, a block
  // or a lens.
  const told = others.filter((b) => !b.owner).map(printed).join(" ");
  const optical = OPTICAL.test(words) || (LIGHT.test(told) && !OTHER.test(told));
  const arrives = (one) => one.rays.some((ray) => ray.heading !== undefined && (ray.heading ? ray.bPoint : ray.aPoint) === one);
  const normal = (one) => one.on.closed || free.some((l) => l.dashed && segDist(one.at, l.a, l.b) <= 1.6);
  const through = (lens) => headed.some((ray) => segDist(centre(lens.box), ray.a, ray.b) <= Math.max(lens.box[2] - lens.box[0], lens.box[3] - lens.box[1]) / 2);
  if (!optical && /\d\s*(?:cm|mm|km|m)\b/.test(words) && !lenses.length) return null;
  if (!optical && !joints.some((one) => arrives(one) && normal(one)) && !(axis && lenses.some(through))) return null;
  if (still ? !optical : !points.some(arrives) && !lenses.some(through)) return null;
  // The way of a ray without a head follows from the rays it meets.
  for (let grown = true; grown; ) {
    grown = false;
    // A ray running on from another's end.
    for (const ray of rays) if (ray.heading === undefined) {
      const before = rays.find((other) => other.heading !== undefined && [ray.a, ray.b].some((p) => dist(p, other.heading ? other.b : other.a) <= 1.2));
      if (before) { ray.heading = dist(ray.a, before.heading ? before.b : before.a) <= 1.2; ray.told = true; grown = true; }
    }
    for (const ray of rays) if (ray.heading === undefined) for (const [end, leaves] of [["aPoint", true], ["bPoint", false]]) {
      const others = ray[end]?.rays.filter((other) => other !== ray) ?? [];
      const into = others.filter((other) => other.heading !== undefined && (other.heading ? other.bPoint : other.aPoint) === ray[end]).length, out = others.filter((other) => other.heading !== undefined && (other.heading ? other.aPoint : other.bPoint) === ray[end]).length;
      if (ray.heading === undefined && into === 1) { ray.heading = leaves; ray.told = true; grown = true; }
      else if (ray.heading === undefined && !into && out && others.length === out) { ray.heading = !leaves; ray.told = true; grown = true; }
    }
  }

  // 5. Dashed lines: a normal stands across the surface where rays meet it; one
  // carrying a ray on is its extension; the rest are construction lines.
  const slope = (element, p) => { const edge = edgesBy(element, p, 1.6).find(([o, q]) => segDist(p, o, q) <= 1.6); return edge ? way(edge) : null; };
  for (const l of free) if (!rays.includes(l) && !l.element && !l.edge && !l.guide && !l.arrow && dist(l.a, l.b) > 8) {
    const on = points.find((one) => segDist(one.at, l.a, l.b) <= 1.6) ?? (l.dashed ? points.find((one) => segDist(one.at, l.a, l.b) <= 4 || (segDist(one.at, l.a, l.b) <= 8 && Math.abs(cross(way([l.a, l.b]), minus(one.at, l.a))) <= 0.8)) : undefined), side = on && slope(on.on, on.at);
    if (on && side && Math.abs(dot(side, way([l.a, l.b]))) <= 0.08 && (l.dashed || l.width <= 0.8) && dist(l.a, l.b) >= 18) { l.guide = "normal"; l.point = on; guides.push(l); }
    else if (l.dashed) {
      const from = rays.find((ray) => parallel([ray.a, ray.b], [l.a, l.b], 0.03) && Math.min(dist(ray.a, l.a), dist(ray.a, l.b), dist(ray.b, l.a), dist(ray.b, l.b)) <= 5);
      l.guide = from ? "extension" : "construction";
      if (from) l.ray = from;
      guides.push(l);
    }
  }
  // Dashed ways on from a meeting point, one each side of it, are two lines.
  for (const g of [...guides]) if (g.guide === "construction" && g.dashed) {
    const on = points.find((one) => segDist(one.at, g.a, g.b) <= 1.6 && Math.min(dist(one.at, g.a), dist(one.at, g.b)) >= 12);
    if (on) { guides.splice(guides.indexOf(g), 1, { ...g, b: on.at }, { ...g, a: on.at }); }
  }
  // Short strokes across the axis mark places on it.
  const ticks = axis ? free.filter((l) => !l.guide && !rays.includes(l) && !l.arrow && !l.element && dist(l.a, l.b) <= 14 && Math.abs(dot(way([l.a, l.b]), way([axis.a, axis.b]))) <= 0.05 && segDist(mid(l.a, l.b), axis.a, axis.b) <= 5) : [];
  for (const tick of ticks) tick.tick = true;
  const spots = [...ticks.map((l) => ({ at: mid(l.a, l.b), line: l })), ...dots.map((p) => ({ at: p }))];

  // 6. Hatching behind a mirror: many equal strokes at one slope.
  const rest = () => free.filter((l) => !l.guide && !l.tick && !rays.includes(l) && !l.arrow && !l.element && !l.edge);
  const hatch = manyAlike(rest());
  if (hatch.length) {
    const backed = elements.filter((e) => e.line).map((e) => ({ e, n: hatch.filter((l) => Math.min(segDist(l.a, e.points[0], e.points[1]), segDist(l.b, e.points[0], e.points[1])) <= 2.5).length })).sort((p, q) => q.n - p.n)[0];
    if (backed?.n >= 5) {
      backed.e.kind = "mirror";
      // The strokes at its ends are cut short.
      for (const l of rest()) if (parallel([l.a, l.b], [hatch[0].a, hatch[0].b], 0.06) && dist(l.a, l.b) <= dist(hatch[0].a, hatch[0].b) + 2 && Math.abs(l.width - hatch[0].width) <= 0.1 && Math.min(segDist(l.a, ...backed.e.points), segDist(l.b, ...backed.e.points)) <= 2.5) { l.hatch = true; if (!hatch.includes(l)) hatch.push(l); }
      for (const l of hatch) l.hatch = true;
    }
  }

  // 7. Keys.
  const sorted = (list, place) => list.sort((p, q) => place(p)[1] - place(q)[1] || place(p)[0] - place(q)[0]);
  elements.forEach((e, i) => { e.key = "element:" + (i + 1); });
  sorted(points, (p) => p.at).forEach((p, i) => { p.key = "point:" + (i + 1); });
  rays.sort((p, q) => Math.min(p.a[0], p.b[0]) - Math.min(q.a[0], q.b[0])).forEach((r, i) => { r.key = "ray:" + (i + 1); });
  guides.forEach((g, i) => { g.key = "line:" + (i + 1); });
  arrows.forEach((a, i) => { a.key = "arrow:" + (i + 1); });
  spots.forEach((s, i) => { s.key = "mark:" + (i + 1); });
  bodies.forEach((o, i) => { o.key = "object:" + (i + 1); });

  // 8. Angles: a thin arc or square corner round a point, from line to line.
  const angles = [];
  const sides = [...rays, ...guides].map((l) => ({ l, box: boxOf([l.a, l.b, ...(l.point ? [l.point.at] : [])]) }));
  for (const e of elements) for (let i = 1; i < e.points.length; i++) sides.push({ e, o: e.points[i - 1], q: e.points[i], box: boxOf([e.points[i - 1], e.points[i]]) });
  const sidesNear = nearby(sides, ({ box }) => box);
  const reach = (centreAt, p, by = 2.2) => {
    const d = unit(minus(p, centreAt)), close = sidesNear([...centreAt, ...centreAt], by + 0.1);
    const options = close.filter(({ l }) => l).flatMap(({ l }) => [l.a, l.b].filter((q) => dist(q, centreAt) > 4 && (segDist(centreAt, l.a, l.b) <= by || (l.point && dist(l.point.at, centreAt) <= by))).map((q) => ({ key: l.key, off: Math.abs(cross(d, unit(minus(q, centreAt)))), ahead: dot(d, unit(minus(q, centreAt))) })));
    for (const { e, o, q } of close) if (e && segDist(centreAt, o, q) <= by) for (const end of [o, q]) if (dist(end, centreAt) > 4) options.push({ key: e.key, off: Math.abs(cross(d, unit(minus(end, centreAt)))), ahead: dot(d, unit(minus(end, centreAt))) });
    return options.filter(({ off, ahead }) => ahead > 0 && off <= 0.16).sort((s, t) => s.off - t.off)[0]?.key;
  };
  const centres = [...points.map((one) => ({ p: one.at, one })), ...rays.flatMap((r) => [{ p: r.a }, { p: r.b }]), ...elements.filter((e) => e.line).flatMap((e) => e.points.map((end) => ({ p: end })))];
  for (const { points: arc } of arcs) {
    const [p, q] = [arc[0], arc.at(-1)], m = arc[Math.floor(arc.length / 2)];
    const on = centres.map((c) => ({ ...c, r: dist(c.p, p), off: Math.max(...[q, m].map((s) => Math.abs(dist(c.p, s) - dist(c.p, p)))) })).filter(({ off, r }) => r >= 4 && off <= 0.08 * r + 0.8).sort((s, t) => s.off - t.off)[0];
    // Two mirrors can stop just short of the corner they make.
    const between = on && [p, q].map((s) => reach(on.p, s) ?? reach(on.p, s, 4));
    if (!on || between.some((k) => !k) || between[0] === between[1]) { odd += 1; reasons.add("unread_angle"); continue; }
    angles.push({ points: arc, middle: m, point: on.one ?? at(on.p), between, at: on.p });
  }
  for (const corner of corners) {
    const ends = [...points.map((one) => one.at), ...(corner.length === 5 ? elements.filter((e) => e.line).flatMap((e) => e.points) : [])];
    const around_ = corner.length >= 4 && (corner.length === 4 ? [corner.slice(0, 3), corner.slice(1)] : [0, 1, 2, 3].map((i) => [1, 2, 3].map((k) => corner[(i + k) % 4]))).find(([a, b, c]) => ends.some((p) => dist(p, [a[0] + c[0] - b[0], a[1] + c[1] - b[1]]) <= 2.5));
    if (corner.length === 5 && !around_) { odd += 1; continue; }
    const [p, turn, q] = around_ || corner, fourth = [p[0] + q[0] - turn[0], p[1] + q[1] - turn[1]], on = points.find((one) => dist(one.at, fourth) <= 2.5);
    const between = [p, q].map((s) => reach(on?.at ?? fourth, s) ?? reach(on?.at ?? fourth, s, 4));
    if (between.some((k) => !k)) { odd += 1; continue; }
    angles.push({ points: [p, turn, q], middle: turn, point: on, between, right: true, at: on?.at ?? fourth });
  }
  // An angle can be marked by its size alone, printed or led to between two lines.
  const sector = (p) => {
    const on = points.map((one) => ({ one, d: dist(one.at, p) })).filter(({ d }) => d >= 5 && d <= 45).sort((s, t) => s.d - t.d)[0]?.one;
    if (!on) return null;
    const sides = [...rays, ...guides].flatMap((l) => [l.a, l.b].filter((q) => dist(q, on.at) > 4 && segDist(on.at, l.a, l.b) <= 2.2).map((q) => ({ key: l.key, q })));
    on.on.points.slice(1).forEach((q, i) => { const o = on.on.points[i]; if (segDist(on.at, o, q) <= 2.2) for (const end of [o, q]) if (dist(end, on.at) > 4) sides.push({ key: on.on.key, q: end }); });
    const turn = (q) => Math.atan2(q[1] - on.at[1], q[0] - on.at[0]), from = turn(p);
    const round = sides.map(({ key, q }) => ({ key, by: (turn(q) - from + 4 * Math.PI) % (2 * Math.PI) })).sort((s, t) => s.by - t.by);
    const between = [round.at(-1)?.key, round[0]?.key];
    return round.length > 1 && between[0] !== between[1] && round[0].by + 2 * Math.PI - round.at(-1).by < Math.PI ? { points: null, middle: p, point: on, between, at: on.at } : null;
  };

  // 9. Labels: by the thin line that leads from them, or by what they stand at.
  const links = [], media = [], leaders = [];
  const around = [bx0 - 60, by0 - 16, bx1 + 60, by1 + 16];
  // A ray's name can run on below that, over two lines.
  const rayName = (b) => /\b(?:ray|beam)$/i.test(printed(b)) && printed(b).length <= 25;
  const labels = [...owned, ...others.filter((b) => !b.owner && b.box && b.box[0] >= around[0] && b.box[1] >= around[1] && b.box[2] <= around[2] && (b.box[3] <= around[3] || (b.box[1] <= around[3] && rayName(b))))]
    .filter((b) => b.kind !== "response_space" && b.box && printed(b));
  const thing = (p) => [
    ...bodies.map((o) => ({ key: o.key, d: Math.max(0, dist(o.at, p) - o.r) })), ...points.map((o) => ({ key: o.key, d: dist(o.at, p) })), ...spots.map((o) => ({ key: o.key, d: dist(o.at, p) })), ...arrows.map((o) => ({ key: o.key, d: segDist(p, o.a, o.b) })),
    ...rays.map((o) => ({ key: o.key, d: segDist(p, o.a, o.b) + 0.3 })), ...guides.map((o) => ({ key: o.key, d: segDist(p, o.a, o.b) + 0.3 })),
    // Of closed ones, one inside another (the lens of an eye), the smaller.
    ...elements.map((e) => ({ key: e.key, d: e.closed && inPolygon(p, e.points) ? 0.8 + 0.1 * Math.min(1, ((e.box[2] - e.box[0]) * (e.box[3] - e.box[1])) / 10000) : Math.min(...e.points.slice(1).map((q, i) => segDist(p, e.points[i], q))) + 0.4 })),
  ].sort((s, t) => s.d - t.d)[0];
  for (const l of rest()) if (!l.hatch && l.width <= 0.9) {
    const near = labels.flatMap((b) => [[l.a, l.b], [l.b, l.a]].map(([from, to]) => ({ b, to, d: boxPoint(from, b.box) }))).filter(({ d }) => d <= 14).sort((s, t) => s.d - t.d)[0];
    // One name between two options, with a line to each, belongs to the other.
    if (!near && others.some((b) => b.owner && b.box && printed(b) && [[l.a, l.b], [l.b, l.a]].some(([from, to]) => boxPoint(from, b.box) <= 14 && thing(to)?.d <= 2.5))) { l.leader = true; leaders.push(l); continue; }
    const found = near && thing(near.to);
    if (!found || found.d > 6) continue;
    l.leader = true;
    leaders.push(l);
    near.b.led = found.key;
    near.b.ledTo = near.to;
  }
  // The letter or size of an angle: the nearest arc's, each arc having one; a
  // plain number only where no other text claims the arc.
  const sized = new Map(), claims = labels.filter((b) => !b.led && (angleText.test(printed(b)) || /^\d$/.test(printed(b))))
    .flatMap((b) => angles.map((a) => ({ a, b, plain: /^\d$/.test(printed(b)), d: boxPoint(a.middle, b.box) }))).filter(({ d, plain }) => d <= (plain ? 10 : 16)).sort((p, q) => p.plain - q.plain || p.d - q.d);
  for (const { a, b } of claims) if (!a.text && !sized.has(b)) { a.text = printed(b); sized.set(b, a); }
  for (const b of labels) if (/°$/.test(printed(b)) && !sized.has(b)) {
    const to = b.led ? b.ledTo : centre(b.box), arc = angles.filter((a) => a.points && !a.text).find((a) => dist(a.middle, to) <= 8), found = arc ?? sector(to);
    if (!found) continue;
    if (!arc) angles.push(found);
    found.text = printed(b);
    sized.set(b, found);
  }
  angles.forEach((a, i) => { a.key = "angle:" + (i + 1); });
  const loose = [], NOTE = /^(?:not (?:drawn )?to scale|diagram \w+|(?:full |scale)\b.*|drawn to scale)$/i;
  for (const b of labels) {
    const said = printed(b), c = centre(b.box), own = owned.includes(b), led = b.led;
    delete b.led;
    delete b.ledTo;
    if (led && !sized.has(b)) { links.push({ role: "label", key: led, block: b }); continue; }
    // In a table: the letters of its rows and the headings of its columns.
    if (rules.length && own && elements.length) {
      if (/^[A-Z]$/.test(said) && elements.every((e) => b.box[2] <= e.box[0])) { links.push({ role: "option", key: "", block: b }); continue; }
      if (elements.every((e) => b.box[3] <= e.box[1] + 1) && !/^lens$/i.test(said)) { links.push({ role: "heading", key: "", block: b }); continue; }
      const lens = /^lens$/i.test(said) && elements.filter((e) => e.closed && !e.named).map((e) => ({ e, d: boxBox(e.box, b.box) })).sort((p, q) => p.d - q.d)[0];
      if (lens && lens.d <= 6) { lens.e.kind = "lens"; delete lens.e.shape; lens.e.named = true; links.push({ role: "label", key: lens.e.key, block: b }); continue; }
    }
    if (NOTE.test(said)) { if (own) links.push({ role: "note", key: "", block: b }); continue; }
    if (sized.has(b)) { links.push({ role: "angle", key: sized.get(b).key, block: b }); continue; }
    if (/°$/.test(said)) { if (own) { links.push({ role: "angle", key: "", block: b }); reasons.add("unread_angle"); } continue; }
    // A focus stands on the axis, at its mark or by its letter alone.
    if (axis && /^F[₁₂]?$/.test(said) && segDist(c, axis.a, axis.b) <= 20) {
      const spot = spots.map((one) => ({ one, d: boxPoint(one.at, b.box) })).filter(({ d }) => d <= 10).sort((p, q) => p.d - q.d)[0];
      links.push({ role: "label", key: spot?.one.key ?? axis.key, block: b });
      continue;
    }
    if (MEDIA.test(said) && !/\b(?:ray|light|surface|boundary)\b/i.test(said)) {
      const block_ = elements.find((e) => e.closed && e.kind !== "lens" && inPolygon(c, e.points)), solid = block_ ?? elements.filter((e) => e.kind !== "lens").map((e) => ({ e, d: Math.min(...e.points.slice(1).map((q, i) => segDist(c, e.points[i], q))) })).sort((p, q) => p.d - q.d)[0]?.e;
      if (solid) {
        const straight = !block_ && solid.line, [p, q] = straight ? solid.points : [];
        const flat = straight && Math.abs(p[1] - q[1]) <= Math.abs(p[0] - q[0]);
        const line = straight && (flat ? p[1] + ((c[0] - p[0]) * (q[1] - p[1])) / (q[0] - p[0]) : p[0] + ((c[1] - p[1]) * (q[0] - p[0])) / (q[1] - p[1]));
        const where = block_ ? "inside" : straight ? (flat ? (c[1] < line ? "above" : "below") : c[0] < line ? "left" : "right") : "outside";
        // "glass" over "block": one name on two lines.
        const over = links.find((other) => other.role === "medium" && Math.abs(b.box[1] - other.block.box[3]) <= 5 && Math.min(b.box[2], other.block.box[2]) > Math.max(b.box[0], other.block.box[0]) && media.some((one) => one.key === other.key && one.of === solid.key && one.where === where));
        if (over) { links.push({ role: "medium", key: over.key, block: b }); continue; }
        const medium = { key: "medium:" + (media.length + 1), of: solid.key, where };
        media.push(medium);
        links.push({ role: "medium", key: medium.key, block: b });
        continue;
      }
    }
    // A length stands over or beside the middle of the line it measures.
    if (LENGTH.test(said)) {
      const along = guides.filter(({ guide }) => guide === "distance").map((g) => ({ g, d: segDist(c, g.a, g.b) })).filter(({ d }) => d <= 24).sort((p, q) => p.d - q.d);
      if (along[0] && !(along[1]?.d - along[0].d < 1)) { links.push({ role: "label", key: along[0].g.key, block: b }); continue; }
    }
    // So does its letter, nearer to it than to the end of anything else.
    if (/^[A-Za-z][₁₂]?$/.test(said)) {
      const gap = (g) => Math.min(...Array.from({ length: 11 }, (_, i) => boxPoint([g.a[0] + (0.25 + i / 20) * (g.b[0] - g.a[0]), g.a[1] + (0.25 + i / 20) * (g.b[1] - g.a[1])], b.box)));
      const along = guides.filter(({ guide }) => guide === "distance").map((g) => ({ g, d: gap(g) })).sort((p, q) => p.d - q.d), ends = [...rays, ...arrows].flatMap((l) => [l.a, l.b]).concat(spots.map((one) => one.at), points.map((one) => one.at));
      if (along[0]?.d <= 9 && !(along[1]?.d - along[0].d < 1) && ends.every((p) => boxPoint(p, b.box) > along[0].d)) { links.push({ role: "label", key: along[0].g.key, block: b }); continue; }
    }
    loose.push({ b, said, c, own });
  }
  // A letter or name stands at the end of a ray, a point or a mark: the nearest.
  for (const { b, said, own } of loose) {
    const body = /^(?:object|image|source|lamp|O|I)$/i.test(said) && bodies.map((o) => ({ o, d: boxPoint(o.at, b.box) })).sort((p, q) => p.d - q.d)[0];
    if (body && body.d <= 22) { links.push({ role: "label", key: body.o.key, block: b }); continue; }
    const stand = /^(?:object|image|O|I)$/i.test(said) && arrows.map((a) => ({ a, d: Math.min(...[0, 0.25, 0.5, 0.75, 1].map((t) => boxPoint([a.a[0] + t * (a.b[0] - a.a[0]), a.a[1] + t * (a.b[1] - a.a[1])], b.box))) })).sort((p, q) => p.d - q.d)[0];
    if (stand && stand.d <= 22) { links.push({ role: "label", key: stand.a.key, block: b }); continue; }
    // A letter beside a dot names the dot, whatever else ends there.
    const dotted = /^[A-Z]$/.test(said) ? spots.filter((one) => !one.line).map((one) => ({ one, d: boxPoint(one.at, b.box) })).sort((p, q) => p.d - q.d) : [];
    if (dotted[0]?.d <= 8 && !(dotted[1]?.d - dotted[0].d < 2)) { links.push({ role: "label", key: dotted[0].one.key, block: b }); continue; }
    // A letter over a lens, right by where a ray meets it, names that place.
    const met = /^[A-Z]$/.test(said) ? points.filter((one) => one.on.kind === "lens" && boxPoint(one.at, b.box) <= 5) : [];
    if (met.length === 1) { links.push({ role: "label", key: met[0].key, block: b }); continue; }
    const pointBox = (p, box) => boxPoint(p, box) + 0.15 * dist(p, centre(box));
    const near = [
      ...rays.flatMap((r) => [[r.a, r.aPoint], [r.b, r.bPoint]].map(([p, on]) => ({ key: on && !(on.rays.length === 1 && rayName(b)) ? on.key : r.key, d: pointBox(p, b.box) }))),
      ...spots.map((s) => ({ key: s.key, d: pointBox(s.at, b.box) - 1 })), ...arrows.map((a) => ({ key: a.key, d: Math.min(...[a.a, mid(a.a, a.b), a.b].map((p) => pointBox(p, b.box))) - 1 })),
      ...guides.filter(({ guide }) => guide !== "plane").flatMap((g) => [g.a, g.b].map((p) => ({ key: g.key, d: pointBox(p, b.box) }))),
      ...points.map((p) => ({ key: p.key, d: pointBox(p.at, b.box) })), ...bodies.map((o) => ({ key: o.key, d: pointBox(o.at, b.box) - o.r })),
      ...elements.flatMap((e) => (e.closed ? [{ key: e.key, d: inPolygon(centre(b.box), e.points) ? (/^[A-Z][₁₂]?$/.test(said) ? 9 : 1) : Math.min(...e.points.map((p) => pointBox(p, b.box))) }] : e.points.map((p) => ({ key: e.key, d: pointBox(p, b.box) })))),
      ...rays.map((r) => ({ key: r.key, d: Math.min(...[0.25, 0.5, 0.75].map((t) => pointBox([r.a[0] + t * (r.b[0] - r.a[0]), r.a[1] + t * (r.b[1] - r.a[1])], b.box))) + 1 })),
    ].filter(({ key }) => !(COLOUR.test(said) || rayName(b)) || key.startsWith("ray")).sort((s, t) => s.d - t.d);
    const first = near.find(({ key, d }) => key.startsWith("point") && d - near[0].d < 1) ?? near[0], second = near.find(({ key }) => key !== first?.key);
    if (first && said.length <= 40 && first.d <= 18 && (!second || first.key.startsWith("point") || second.d - first.d >= 0.99)) links.push({ role: "label", key: first.key, block: b });
    // A focus or the middle of a lens can be a letter at the axis alone.
    else if (own && axis && /^[A-Z][₁₂]?$/.test(said) && segDist(centre(b.box), axis.a, axis.b) <= 16) links.push({ role: "label", key: axis.key, block: b });
    else if (own) {
      // A name can stand along a block's side, away from its corners.
      const [side, next] = said.length > 2 && !COLOUR.test(said) ? elements.filter((e) => e.closed).map((e) => ({ e, d: e.points.slice(1).reduce((least, q, i) => Math.min(least, ...Array.from({ length: 21 }, (_, t) => boxPoint([e.points[i][0] + (t / 20) * (q[0] - e.points[i][0]), e.points[i][1] + (t / 20) * (q[1] - e.points[i][1])], b.box))), Infinity) })).sort((p, q) => p.d - q.d) : [];
      links.push({ role: "label", key: side?.d <= 10 && !(next?.d - side.d < 4) ? side.e.key : "", block: b });
    }
  }
  // One letter of four that stand outside the figures is an option's, not a name.
  const outer = (b) => !b.owner && !owned.includes(b) && /^[A-D]$/.test(printed(b)), lone = links.filter(({ block: b }) => outer(b));
  if (lone.length === 1 && new Set(others.filter(outer).map(printed)).size === 4) links.splice(links.indexOf(lone[0]), 1);
  // A name between the ends of two rays that part ("spectrum") is the range they span.
  const ranges = [];
  for (const link of links) if (link.role === "label" && !link.key && printed(link.block).length > 3) {
    const box = link.block.box, c = centre(box), ends = rays.map((r) => ({ r, p: r.heading === false ? r.a : r.b })).filter(({ r, p }) => r.heading !== undefined && !(r.heading ? r.bPoint : r.aPoint) && p[0] < box[0] && box[0] - p[0] <= 40 && Math.abs(p[1] - c[1]) <= 40);
    const over = ends.filter(({ p }) => p[1] < c[1]).sort((s, t) => t.p[1] - s.p[1])[0], under = ends.filter(({ p }) => p[1] > c[1]).sort((s, t) => s.p[1] - t.p[1])[0];
    if (!over || !under) continue;
    ranges.push({ key: "range:" + (ranges.length + 1), between: [over.r.key, under.r.key], ends: [over.p, under.p] });
    link.key = ranges.at(-1).key;
  }
  // A name printed over two lines is one name.
  for (const link of links) if (link.role === "label" && !link.key) {
    const box = link.block.box, next = links.find((other) => other !== link && other.key && other.role === "label" && Math.max(other.block.box[1] - box[3], box[1] - other.block.box[3]) <= 5 && Math.max(other.block.box[1] - box[3], box[1] - other.block.box[3]) >= -4 && Math.min(box[2], other.block.box[2]) - Math.max(box[0], other.block.box[0]) > 0);
    if (next && printed(link.block).length > 1) link.key = next.key; else reasons.add("unlinked_label");
  }
  // Two letters on one point, or two in one text, leave a place unnamed.
  const letters = links.filter(({ role, key, block: b }) => role === "label" && key && /^[A-Z]$/.test(printed(b)));
  if (letters.some((one, i) => one.key.startsWith("point") && letters.some((other, j) => j > i && other.key === one.key && printed(other.block) !== printed(one.block))) || links.some(({ role, block: b }) => role === "label" && /^[A-Z] [A-Z]$/.test(printed(b)))) reasons.add("unlinked_label");
  for (const b of owned.filter(({ kind }) => kind === "response_space")) { links.push({ role: "response", key: "", block: b }); }

  // A straight surface the paper calls a mirror is one, hatched or not. The
  // hatching stands on the side away from the rays.
  const backs = {}, hatchings = {}, tiles = images.map((image) => ({ strip: image.visibleBox === undefined ? image.bbox : image.visibleBox })).filter(({ strip }) => strip && boxBox(strip, block.box) === 0);
  // A surface hatched with a pattern is a mirror without the word.
  for (const e of elements) if (e.line) {
    const side = hatchedSide(e.points, evidence);
    if (side && e.kind !== "mirror" && !hatch.some((l) => l.hatch)) { e.kind = "mirror"; backs[e.key] = side.side; hatchings[e.key] = side.hatching; }
  }
  for (const e of elements) if (e.line && links.some(({ key, block: b }) => key === e.key && /\bmirror\b/i.test(printed(b)))) {
    // Painted as pictures, tiles cut to a strip along the mirror.
    const strips = tiles.filter(({ strip: [x0, y0, x1, y1] }) => { const flat = Math.abs(e.points[0][1] - e.points[1][1]) <= 1, c = e.points[0]; return flat ? y1 - y0 <= 8 && Math.min(Math.abs(y0 - c[1]), Math.abs(y1 - c[1])) <= 1.5 : Math.abs(e.points[0][0] - e.points[1][0]) <= 1 && x1 - x0 <= 8 && Math.min(Math.abs(x0 - c[0]), Math.abs(x1 - c[0])) <= 1.5; });
    for (const tile of strips) tile.hatching = true;
    if ((shaded || strips.length) && e.kind !== "mirror" && !backs[e.key]) {
      const [dx, dy] = way(e.points), c = mid(...e.points), side = rays.reduce((sum, r) => sum + dot([-dy, dx], minus(mid(r.a, r.b), c)), 0);
      backs[e.key] = side > 0 ? [dy, -dx] : [-dy, dx];
    }
    e.kind = "mirror";
  }

  // 10. What is left over.
  // The solid stub where a dashed line starts at a point is no line of its own.
  const stub = (l) => dist(l.a, l.b) <= 3 && [...points.map((one) => one.at), ...guides.flatMap((g) => [g.a, g.b])].some((p) => Math.min(dist(p, l.a), dist(p, l.b)) <= 1.2);
  // Nor is the short shaft drawn with a head on a ray.
  const shaft = (l) => dist(l.a, l.b) <= 13 && rays.some((ray) => ray.heads && segDist(l.a, ray.a, ray.b) <= 0.6 && segDist(l.b, ray.a, ray.b) <= 0.6);
  const over = rest().filter((l) => !l.leader && !l.hatch && !stub(l) && !shaft(l));
  if (over.length + odd > rays.length + elements.length + angles.length) return null;
  if (over.length || arcs.length + corners.length > angles.filter((a) => a.points).length) reasons.add("unread_line");
  if (odd) reasons.add("unread_shape");
  if (tiles.some(({ hatching }) => !hatching)) reasons.add("picture");

  const l2 = (l) => [point(l.a), point(l.b)];
  // Rays printed thinner than the others, and the heads of thin lines.
  const fine = rays.filter(light).map(({ key }) => key), fineHeads = [...rays, ...guides].filter(light).flatMap((r) => (r.heads ?? []).map((h) => h.map(point)));
  const box = boxWith(block.box, elements.filter(({ key }) => hatchings[key]).map(({ key, points: line }) => ({ line, side: backs[key], hatching: hatchings[key] })));
  // What is printed in grey (a virtual ray, an image) keeps it.
  const tones = {}, paleNear = nearby(pale, ({ a, b, at }) => boxOf([a, b, at]));
  for (const { key, a, b } of [...rays, ...guides, ...arrows]) {
    const own = paleNear(boxOf([a, b]), 0.7).filter((one) => !one.dot && [one.a, one.b].every((p) => segDist(p, a, b) <= 0.6));
    if (own.reduce((sum, one) => sum + dist(one.a, one.b), 0) > 0.5 * dist(a, b)) tones[key] = own[0].grey;
  }
  for (const { key, at } of [...spots.filter((s) => !s.line), ...bodies]) { const own = paleNear([...at, ...at], 0.7).find((one) => one.dot && dist(one.at, at) <= 0.6); if (own) tones[key] = own.grey; }
  // The paint inside a block or lens (grey glass); black is a drawn line's own ink.
  // A painted one without an outline has only the sides that are drawn as lines.
  const fills = {}, edges = {};
  for (const e of elements) {
    const same = e.closed ? painted.filter(({ box: b }) => b.every((v, k) => Math.abs(v - e.box[k]) <= 1.5)) : [], own = same.findLast((one) => one.colour)?.colour;
    if (!own || [1, 3, 5].every((k) => parseInt(own.slice(k, k + 2), 16) < 0x50)) continue;
    fills[e.key] = own;
    if (same.every((one) => one.colour)) edges[e.key] = free.filter((l) => l.edge && sideOf(e, l)).map(l2);
  }
  const value = {
    elements: elements.map(({ key, kind, shape }) => ({ key, kind, ...(shape ? { shape } : {}) })),
    rays: rays.map((r) => {
      const [from, to] = r.heading === false ? [r.bPoint, r.aPoint] : [r.aPoint, r.bPoint], [p, q] = r.heading === false ? [r.b, r.a] : [r.a, r.b];
      // Elements it runs through without a bend.
      const through = elements.filter((e) => ![from?.on, to?.on].includes(e) && (e.closed ? inPolygon(mid(p, q), e.points) || e.points.slice(1).some((s, i) => crossing(p, q, e.points[i], s)) : crossing(p, q, e.points[0], e.points.at(-1))));
      return { key: r.key, ...(r.heading === undefined ? { undirected: true } : {}), ...(r.told ? { unmarked: true } : {}), ...(from ? { from: from.key } : {}), ...(to ? { to: to.key } : {}), ...(through.length ? { through: through.map((e) => e.key) } : {}) };
    }),
    points: points.map((p) => ({ key: p.key, on: p.on.key })),
    lines: guides.map((g) => ({ key: g.key, kind: g.guide, ...(g.point ? { at: g.point.key } : {}), ...(g.ray ? { of: g.ray.key } : {}) })),
    angles: angles.map((a) => ({ key: a.key, ...(a.point ? { at: a.point.key } : {}), between: a.between, ...(a.right ? { right: true } : {}) })),
    ...(arrows.length ? { arrows: arrows.map(({ key }) => ({ key })) } : {}),
    ...(spots.length ? { marks: spots.map(({ key }) => ({ key })) } : {}),
    ...(bodies.length ? { objects: bodies.map(({ key, dashed }) => ({ key, ...(dashed ? { dashed: true } : {}) })) } : {}),
    ...(ranges.length ? { ranges: ranges.map(({ key, between }) => ({ key, between })) } : {}),
    ...(media.length ? { media } : {}),
    ...(grid ? { grid: { step: grid.step } } : {}),
    ...(reasons.size ? { unrepresented: [{ key: "optics", reasons: [...reasons] }] } : {}),
    layout: {
      page,
      box: box.map(r1),
      elements: Object.fromEntries(elements.map((e) => [e.key, e.points.map(point)])),
      rays: Object.fromEntries(rays.map((r) => [r.key, r.heading === false ? l2(r).reverse() : l2(r)])),
      heads: [...rays, ...guides].filter((r) => !light(r)).flatMap((r) => (r.heads ?? []).map((h) => h.map(point))),
      ...(fine.length ? { fine } : {}),
      ...(fineHeads.length ? { fine_heads: fineHeads } : {}),
      filled: tipped.map((h) => h.map(point)),
      points: Object.fromEntries(points.map((p) => [p.key, point(p.at)])),
      lines: Object.fromEntries(guides.map((g) => [g.key, { line: l2(g), dashed: Boolean(g.dashed), ...(g.dashed && g.width >= 0.8 ? { heavy: true } : {}) }])),
      angles: Object.fromEntries(angles.filter((a) => a.points).map((a) => [a.key, a.points.map(point)])),
      ...(arrows.length ? { arrows: Object.fromEntries(arrows.map((a) => [a.key, a.outline?.map(point) ?? l2(a)])) } : {}),
      ...(spots.length ? { marks: Object.fromEntries(spots.map((s) => [s.key, s.line ? l2(s.line) : [point(s.at)]])) } : {}),
      ...(hatch.some((l) => l.hatch) ? { hatch: hatch.filter((l) => l.hatch).map(l2) } : {}),
      ...(rules.length ? { rules: rules.map((l) => l.map(point)) } : {}),
      ...(leaders.length ? { leaders: leaders.map(l2) } : {}),
      ...(bodies.length ? { objects: Object.fromEntries(bodies.map(({ key, at: c, r, filled, dashed }) => [key, { at: point(c), r: r1(r), ...(filled ? { filled: true } : {}), ...(dashed ? { dashed: true } : {}) }])) } : {}),
      ...(ranges.length ? { ranges: Object.fromEntries(ranges.map(({ key, ends }) => [key, ends.map(point)])) } : {}),
      ...(Object.keys(backs).length ? { backs: Object.fromEntries(Object.entries(backs).map(([key, v]) => [key, v.map((n) => Math.round(n * 1000) / 1000)])) } : {}),
      ...(Object.keys(hatchings).length ? { hatchings } : {}),
      ...(Object.keys(tones).length ? { tones } : {}),
      ...(Object.keys(fills).length ? { fills } : {}),
      ...(Object.keys(edges).length ? { edges } : {}),
      ...(grid ? { grid: { box: grid.box.map(r1), x: grid.x.map(r1), y: grid.y.map(r1), ...(grid.bold ? { bold: grid.bold } : {}), ...(grid.mid ? { mid: grid.mid } : {}) } } : {}),
    },
  };
  return { value, links, box, claims: links.map(({ block: b }) => b).filter((b) => !b.owner && !owned.includes(b) && rayName(b)), completeness: reasons.size ? "partial" : "complete" };
}

// Whether two lines cross, away from the ends of both.
function crossing(a, b, c, d) {
  const u = minus(b, a), v = minus(d, c), k = cross(u, v);
  if (Math.abs(k) < 1e-6) return false;
  const s = cross(minus(c, a), v) / k, t = cross(minus(c, a), u) / k;
  return s > 0.02 && s < 0.98 && t >= 0 && t <= 1;
}
