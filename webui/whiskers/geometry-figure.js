// Native geometry figures (schema/native-formats.md §5 "Geometry"): the points,
// straight lines, angles, equal and parallel marks and printed sizes of a
// figure, as printed.
// Learned from Cambridge 0580 and 0607 papers of 2023 to 2025 (D12): sides are
// 1 pt lines; an angle is a thin arc centred on its corner, a right angle a thin
// square corner; equal sides carry short ticks, parallel ones open arrowheads;
// a distance is a thin line with a filled head at each end. Figures are often
// "NOT TO SCALE", so nothing is measured: a size is said only where printed.
// Circles, and arcs that are sides (sectors, semicircles), are kept by centre,
// the points on them and the lines that touch them (geometry_reading 2). The flat
// ellipses of solids are their rims, and the solids they and the edges make are
// named (geometry-solids.js, geometry_reading 3). A square grid under the figure
// is its own thing and places the points (geometry-grid.js, geometry_reading 5). Any other curve leaves the
// figure alone (null).
// Pure: geometry in, a "geometry" value out, or null when the figure is none.
// What cannot be explained is listed under `unrepresented`.
import { paintColour, subpaths, white, boxBox, boxOf, centre, dist, mid, plain, point, pointBox, r1, segDist, inside as inPolygon } from "./drawing-geometry.js";
import { squareGrid } from "./geometry-grid.js";
import { halvesOf, onRim, rimsOf, solidsOf, wholeRim } from "./geometry-solids.js";

const minus = (a, b) => [a[0] - b[0], a[1] - b[1]];
const unit = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const way = (l) => unit(minus(l.b, l.a));
const along = (l, p) => dot(minus(p, l.a), way(l));
const off = (l, p) => cross(way(l), minus(p, l.a));

const NAME = /^\p{Lu}(?:[′'’]|[₀-₉])?$/u;
const NOTE = /^(?:NOT (?:DRAWN )?TO|(?:DRAWN )?(?:TO )?SCALE|NOT (?:DRAWN )?TO SCALE)$/i;
const ANGLE = /^[^A-Z]{1,18}\s?°\)?$|^[^A-Z]{1,12}\srad$|^[α-ορ-ω]$/;
// "8 cm", "(2x + 1) cm", "x", "4.5": numbers, single letters and a unit.
const SIZE = /^[\d\s.,()+\-–−×√²³/π]*(?:(?<!\p{L})\p{Ll}(?!\p{L})[\d\s.,()+\-–−×√²³/π]*)*(?:mm|cm|km|m|units?)?$|^\p{Lu}\s?(?:mm|cm|km|m)$/u;
const CAPTION = /^(?:(?:rectangle|triangle|square|shape|figure|solid|polygon|pentagon|hexagon|quadrilateral|trapezium|parallelogram)\s*\p{Lu}?|(?:fig(?:ure)?\.?|diagram)\s*\d+(?:\.\d+)?)$/iu;

// Strokes along one straight line that touch or overlap are one line.
function joined(strokes) {
  const lines = [], left = [...strokes].sort((p, q) => dist(q.a, q.b) - dist(p.a, p.b));
  while (left.length) {
    const line = { ...left.shift() };
    for (let i = 0; i < left.length; i++) {
      const next = left[i];
      if (Boolean(next.dashed) !== Boolean(line.dashed) || Math.max(Math.abs(off(line, next.a)), Math.abs(off(line, next.b))) > 0.7) continue;
      const [lo, hi] = [along(line, next.a), along(line, next.b)].sort((p, q) => p - q), length = dist(line.a, line.b);
      if (lo > length + 0.6 || hi < -0.6) continue;
      const ends = [line.a, line.b, next.a, next.b].sort((p, q) => along(line, p) - along(line, q));
      [line.a, line.b] = [ends[0], ends[3]];
      line.width = Math.max(line.width, next.width);
      left.splice(i, 1);
      i = -1;
    }
    lines.push(line);
  }
  return lines;
}
// Where two lines cross, within both, or null.
function meeting(l, m, slack = 1) {
  const u = minus(l.b, l.a), v = minus(m.b, m.a), k = cross(u, v);
  if (Math.abs(k) < 0.02 * Math.hypot(...u) * Math.hypot(...v)) return null;
  const s = cross(minus(m.a, l.a), v) / k, at = [l.a[0] + s * u[0], l.a[1] + s * u[1]];
  return [l, m].every((one) => along(one, at) >= -slack && along(one, at) <= dist(one.a, one.b) + slack) ? at : null;
}

// The circle a curve is part of, or null: every point as far from one centre.
function circled(points) {
  const [p, q, s] = points.closed || dist(points[0], points.at(-1)) <= 0.6 ? [0, 1 / 3, 2 / 3].map((t) => points[Math.round(t * (points.length - 1))]) : [points[0], points[points.length >> 1], points.at(-1)];
  const u = minus(q, p), v = minus(s, p), k = 2 * cross(u, v);
  if (Math.abs(k) < 1e-6) return null;
  const c = [p[0] + (v[1] * dot(u, u) - u[1] * dot(v, v)) / k, p[1] + (u[0] * dot(v, v) - v[0] * dot(u, u)) / k], r = dist(c, p);
  return points.every((at) => Math.abs(dist(at, c) - r) <= Math.max(0.3, 0.006 * r)) ? { c, r } : null;
}
// The straight edges, the round arcs and the half rims of a drawn outline, or
// null when a curve in it is neither.
function outline(path, segments) {
  const arcs = [], edges = [], halves = [], sampled = (list) => subpaths({ ...path, segments: list })[0];
  // Curves that run on from each other and make half a flat ellipse.
  const rest = [];
  let run = null;
  for (let i = 0, at = null; i < segments.length; i++) {
    const from = at;
    if (segments[i][0] !== "C") { rest.push(segments[i]); if (segments[i][0] !== "Z") at = segments[i].slice(-2); continue; }
    // The tip of a dash or a seam before the half itself.
    if (segments[i + 1]?.[0] === "C" && dist(from, segments[i].slice(-2)) <= 3) { rest.push(segments[i]); at = segments[i].slice(-2); continue; }
    if (!run || i > run.last) {
      let last = i;
      while (segments[last + 1]?.[0] === "C") last += 1;
      run = { first: i, last, half: halvesOf(segments.slice(i, last + 1).map((curve, n) => sampled([["M", ...(n ? segments[i + n - 1].slice(-2) : from)], curve]))) };
    }
    const found = run.half(i - run.first, (half, points) => { const fit = circled(points); return !(fit && points.every((p) => Math.abs(dist(p, fit.c) - fit.r) <= half.error)); });
    if (found) { const last = run.first + found.k; halves.push(found.half); at = segments[last].slice(-2); rest.push(["J", ...at]); i = last; } else { rest.push(segments[i]); at = segments[i].slice(-2); }
  }
  let at = null, start = null;
  run = null;
  for (const [op, ...values] of rest) {
    if (op === "J") { at = values; run = null; continue; }
    if (op === "M") { at = start = values; continue; }
    const to = op === "Z" ? start : values.slice(-2);
    if (op === "C") {
      // A round side that runs on takes the next curve's points while they stay round.
      const before = run?.points.length;
      if (run) for (const p of sampled([["M", ...run.end], [op, ...values]]).slice(1)) run.points.push(p);
      const longer = run && circled(run.points);
      if (longer) Object.assign(run, { end: values.slice(-2), ...longer });
      else {
        if (run) run.points.length = before;
        const own = sampled([["M", ...at], [op, ...values]]), chord = { a: own[0], b: own.at(-1) };
        const fit = circled(own), reach = dist(chord.a, chord.b);
        // A side that bends to meet a rim: a step as good as straight.
        if (reach <= 3 && edges.length + halves.length) { run = null; at = values.slice(-2); continue; }
        // A round side that turns off where the next edge leaves it.
        if (reach <= 5 && run && own.every((p) => Math.abs(dist(p, run.c) - run.r) <= 0.6)) { at = values.slice(-2); continue; }
        // A straight side set as a curve.
        if (own.every((p) => Math.abs(off(chord, p)) <= (reach > 30 ? 0.012 * reach : 0.01)) && (!fit || fit.r > 10 * reach)) { if (dist(chord.a, chord.b) > 0.6) edges.push([chord.a, chord.b]); run = null; at = values.slice(-2); continue; }
        // One bend that runs on smoothly in another circle is an ellipse, or no figure of circles.
        if (!fit || (run && dot(unit(minus(run.points.at(-1), run.points.at(-2))), unit(minus(own[1], own[0]))) > 0.9 && turned(run.points, run.c) * turned(own, fit.c) > 0)) return null;
        arcs.push((run = { end: values.slice(-2), points: own, ...fit }));
      }
    } else {
      const edge = sampled([["M", ...at], ["L", ...to]]);
      if (dist(...edge) > 0.6) { edges.push(edge); run = null; }
    }
    at = to;
  }
  return { arcs, edges, halves };
}
// A page set slightly wider than high: a point as it lies about the true circle.
const about = (one, p) => (one.stretch ? [one.c[0] + (p[0] - one.c[0]) * one.stretch[0], one.c[1] + (p[1] - one.c[1]) * one.stretch[1]] : p);
const round = (one, p) => Math.abs(dist(about(one, p), one.c) - one.r);
const turned = (points, c) => points.slice(1).reduce((sum, p, i) => sum + Math.atan2(cross(minus(points[i], c), minus(p, c)), dot(minus(points[i], c), minus(p, c))), 0);

// A line stops either side of a size printed over it.
// One whose size stands further than `reach` off it runs on.
export function breaksAt({ a, b }, boxes, reach = Infinity) {
  const length = dist(a, b), breaks = boxes.flatMap(([x0, y0, x1, y1]) => {
    if (Math.abs(cross(unit(minus(b, a)), minus([(x0 + x1) / 2, (y0 + y1) / 2], a))) > reach) return [];
    const trim = 0.25 * (y1 - y0), near = [0, length];
    for (const [k, lo, hi] of [[0, x0 + 1, x1 - 1], [1, y0 + trim, y1 - trim]]) {
      const step = (b[k] - a[k]) / length, ends = Math.abs(step) < 1e-6 ? (a[k] > lo && a[k] < hi ? near : [1, 0]) : [(lo - a[k]) / step, (hi - a[k]) / step].sort((p, q) => p - q);
      near.splice(0, 2, Math.max(near[0], ends[0]), Math.min(near[1], ends[1]));
    }
    return near[1] - near[0] > 2 ? [[Math.max(0, near[0] - 2), Math.min(length, near[1] + 2)]] : [];
  }).sort((p, q) => p[0] - q[0]);
  return breaks.length ? { breaks: breaks.map((ends) => ends.map((t) => point([a[0] + (b[0] - a[0]) * t / length, a[1] + (b[1] - a[1]) * t / length]))) } : {};
}

// block: a figure no other reader knows; owned: the labels it owns; text: their
// printed text; paths: the page's vector paths; images: its raster images;
// loose: text of the question that no figure owns, which may name parts of this one.
export function geometryFigure(block, page, owned, text, paths, excluded, images = [], loose = []) {
  const [bx0, by0, bx1, by1] = block.box, frame = [bx0 - 3, by0 - 3, bx1 + 3, by1 + 3];
  if (images.some((image) => { const box = "visibleBox" in image ? image.visibleBox : image.bbox; return box && boxBox(box, block.box) === 0; })) return null;
  const printed = (b) => String(text.get(b) ?? "").replace(/\s+/g, " ").trim(), reasons = new Set();

  // 1. Ink: long straight strokes, thin arcs, small open and closed shapes.
  const strokes = [], small = [], arcs = [], heads = [], dots = [], shaded = [], stubs = [], squares = [], circles = [], curves = [], blanks = [], covers = [], halves = [], wholes = [], rounds = [], dotted = [];
  const inside = paths.filter((path) => !excluded.has(path.seqno) && path.paint !== "endPath" && path.bbox && boxBox(path.bbox, frame) === 0);
  const grid = squareGrid(inside);
  // Numbers or words in the squares make it a table or a puzzle, numbers beside it axes.
  if (grid && [...owned, ...loose].some((b) => b.box && printed(b) && !NOTE.test(printed(b)) && !NAME.test(printed(b)) && (/^[−–-]?\d+(?:\.\d+)?$/.test(printed(b)) ? boxBox(b.box, grid.box) <= 12 : boxBox(b.box, grid.box) === 0 && !SIZE.test(printed(b)) && !ANGLE.test(printed(b))))) return null;
  for (const path of inside) {
    if (grid?.used.has(path)) continue;
    if (white(path)) {
      if (path.paint !== "stroke" && Math.min(path.bbox[2] - path.bbox[0], path.bbox[3] - path.bbox[1]) > 14) { blanks.push(path.bbox); for (const points of subpaths(path)) if (points.length > 2) covers.push({ points: plain(points), seqno: path.seqno }); }
      continue;
    }
    const width = path.lineWidth ?? 0, dashed = Boolean(path.dash?.length), fill = path.paint !== "stroke";
    const pieces = [];
    for (const segment of path.segments) segment[0] === "M" ? pieces.push([segment]) : pieces.at(-1)?.push(segment);
    pieces.splice(0, pieces.length, ...pieces.flatMap((own) => subpaths({ ...path, segments: own }).map((points) => Object.assign(points, { own }))));
    // Dashes drawn one by one in one path: a dashed line each time they turn.
    const dashes = !fill && pieces.length >= 3 && !(pieces.length >= 5 && pieces.some((p) => p.curved)) && pieces.every((p) => p.length <= 3 && p.slice(1).every((q, i) => dist(p[i], q) <= 10));
    if (dashes) {
      const runs = [];
      for (const [a, b] of pieces.flatMap((p) => p.slice(1).map((q, i) => [p[i], q]))) {
        const run = runs.at(-1), straight = run && (run.n < 2 || Math.abs(off(run, b)) <= 0.7) && dist(run.b, a) <= 6 && dot(unit(minus(b, run.a)), way(run)) > 0.98;
        if (straight) { run.b = b; run.n += 1; } else runs.push({ a, b, n: 1 });
      }
      if (runs.every((run) => run.n >= 2 && boxBox(boxOf([run.a, run.b]), frame) === 0)) { 
        // Round dots, one every so far, are no dashes.
        if (path.lineCap === "round" && pieces.every((p) => dist(p[0], p.at(-1)) <= 0.5)) dotted.push(...runs.map(({ a, b, n }) => ({ a, b, step: dist(a, b) / (n - 1) })));
        strokes.push(...runs.map(({ a, b }) => ({ a, b, width, dashed: true }))); continue;
      }
    }
    // A curve drawn dash by dash.
    if (!fill && pieces.length >= 5 && pieces.some((p) => p.curved) && pieces.every((p, i) => p.length <= 25 && dist(p[0], p.at(-1)) <= 12 && (!i || dist(pieces[i - 1].at(-1), p[0]) <= 8)) && boxBox(boxOf(pieces.flat()), frame) === 0) { rounds.push({ points: pieces.flat(), width }); continue; }
    for (const points of pieces) {
      const box = boxOf(points), w = box[2] - box[0], h = box[3] - box[1];
      if (boxBox(box, frame) !== 0) continue; // the same path goes on in another figure
      if (box[0] < frame[0] || box[1] < frame[1] || box[2] > frame[2] || box[3] > frame[3]) return null;
      const shape = plain(points), closed = dist(points[0], points.at(-1)) <= 0.6;
      if (fill) {
        if (points.curved && Math.max(w, h) <= 7 && points.own.some(([op]) => op === "L")) heads.push({ points: shape, box, at: centre(box) });
        else if (points.curved && Math.max(w, h) <= 7) dots.push(centre(box));
        else if (Math.max(w, h) <= 14) heads.push({ points: shape, box, at: centre(box), curved: points.curved });
        else if (closed && !points.curved) shaded.push(Object.assign(shape.slice(0, -1), { tint: paintColour(path) }));
        else if (points.curved) { shaded.push(Object.assign(points.slice(0, closed ? -1 : undefined), { tint: paintColour(path) })); if (pieces.length > 1) reasons.add("unread_shape"); }
        else return null;
        continue;
      }
      // The start of a dashed curve, drawn by itself, is no dot.
      if (points.curved && Math.max(w, h) < 1) { arcs.push({ points, width, dashed }); continue; }
      if (points.curved && Math.max(w, h) <= 6 && closed) { dots.push(centre(box)); continue; }
      if (points.curved) {
        let whole = null;
        if (closed && Math.abs(w - h) <= 0.05 * Math.max(w, h)) {
          const one = { c: centre(box), r: (w + h) / 4 };
          if (Math.abs(w - h) > 0.6) one.stretch = [2 * one.r / w, 2 * one.r / h];
          if (points.every((p) => round(one, p) <= Math.max(0.3, 0.006 * one.r))) whole = one;
        }
        const flat = !whole && closed && wholeRim(points), parts = whole || flat ? null : outline(path, points.own);
        if (flat) { wholes.push({ ...flat, width, dashed }); continue; }
        if (whole) circles.push({ ...whole, width, dashed });
        else if (!parts && dashed && !closed && Math.max(w, h) > 16) rounds.push({ points, width });
        else if (!parts) { if (closed || Math.max(w, h) > 170) return null; arcs.push({ points, width, dashed }); }
        // Rounded corners make a box or a drawn thing, no circle.
        else if (parts.edges.length && parts.arcs.some(({ r }) => r < 8)) return null;
        else { halves.push(...parts.halves.map((half) => ({ ...half, width, dashed }))); arcs.push(...parts.arcs.map((arc) => ({ points: arc.points, c: arc.c, r: arc.r, width, dashed }))); strokes.push(...parts.edges.map(([a, b]) => ({ a, b, width, dashed }))); }
        continue;
      }
      const sides = shape.slice(1).map((p, i) => ({ a: shape[i], b: p, width, dashed })).filter((s) => dist(s.a, s.b) > 0.3);
      // A right angle drawn as a whole little square.
      if (closed && shape.length === 5 && Math.max(w, h) <= 16 && width <= 0.7) { squares.push({ shape: shape.slice(0, 4), width }); continue; }
      // The solid end of a dashed line, at a corner the ends of two.
      if (!closed && !dashed && sides.length && sides.length <= 2 && sides.every((s) => dist(s.a, s.b) <= 4.2)) { stubs.push(...sides); continue; }
      if (!closed && sides.length <= 2 && sides.every((s) => dist(s.a, s.b) <= 17)) small.push({ points: shape, sides, width });
      else strokes.push(...sides);
    }
  }
  // The hidden half of a rim can be flat enough to pass for part of a circle.
  for (const arc of [...arcs]) if (arc.dashed && dist(arc.points[0], arc.points.at(-1)) > 6 && onRim([...halves, ...wholes], arc.points)) rounds.push(...arcs.splice(arcs.indexOf(arc), 1));
  const { rims, left: strayed } = rimsOf(halves, wholes, rounds);
  if (strayed.length) { if (!rims.length) return null; reasons.add("unread_line"); }
  // The ends of a rim's dashes, drawn by themselves.
  for (const arc of [...arcs]) if (dist(arc.points[0], arc.points.at(-1)) <= 6 && onRim(rims, arc.points)) arcs.splice(arcs.indexOf(arc), 1);
  // Arcs that together go all round, or that meet end to end, are one.
  for (const one of [...arcs].filter((arc) => arc.r && arc.width >= 0.9).sort((p, q) => q.points.length - p.points.length)) {
    if (!arcs.includes(one)) continue;
    const same = arcs.filter((arc) => arc.width >= 0.9 && arc.points.every((p) => Math.abs(dist(p, one.c) - one.r) <= 0.6)), seen = new Set();
    for (const { points } of same) points.slice(1).forEach((p, i) => { for (let k = 0; k <= 8; k++) { const at = minus([points[i][0] + (p[0] - points[i][0]) * k / 8, points[i][1] + (p[1] - points[i][1]) * k / 8], one.c); seen.add(Math.floor((Math.atan2(at[1], at[0]) / Math.PI + 1) * 60) % 120); } });
    if (seen.size >= 114) { circles.push({ c: one.c, r: one.r, width: one.width, dashed: one.dashed }); for (const arc of same) arcs.splice(arcs.indexOf(arc), 1); continue; }
    for (let i = 0; i < same.length; i++) {
      const arc = same[i];
      if (arc === one || !arcs.includes(arc)) continue;
      const again = one.points.length && arc.points.every((p) => one.points.some((q, k) => k && segDist(p, one.points[k - 1], q) <= 0.6)), [p, q] = [arc.points[0], arc.points.at(-1)], [a, b] = [one.points[0], one.points.at(-1)];
      if (!again) {
        if (dist(p, b) <= 0.6) one.points = [...one.points, ...arc.points.slice(1)];
        else if (dist(q, b) <= 0.6) one.points = [...one.points, ...[...arc.points].reverse().slice(1)];
        else if (dist(q, a) <= 0.6) one.points = [...arc.points, ...one.points.slice(1)];
        else if (dist(p, a) <= 0.6) one.points = [...[...arc.points].reverse(), ...one.points.slice(1)];
        else continue;
      }
      arcs.splice(arcs.indexOf(arc), 1);
      i = -1;
    }
  }
  // The same circle drawn twice is one; a word inside one makes it a chart or a picture.
  for (let i = circles.length - 1; i > 0; i--) if (circles.slice(0, i).some((one) => dist(one.c, circles[i].c) <= 0.6 && Math.abs(one.r - circles[i].r) <= 0.6)) circles.splice(i, 1);
  if ([...owned, ...loose].some((b) => b.box && /\p{L}{3}/u.test(printed(b)) && !NOTE.test(printed(b)) && circles.some(({ c, r }) => dist(centre(b.box), c) < r))) return null;
  if (shaded.length && blanks.length) reasons.add("unread_shape");
  if (strokes.length < (grid || circles.length || rims.length ? 0 : arcs.some((arc) => arc.r && arc.width >= 0.9) ? 1 : 2) || strokes.length > 60) return null;
  // A short distance, a filled head at each end, is still a line.
  for (const one of [...small]) if (one.points.length === 2 && one.sides.length === 1 && one.points.every((end) => heads.some((head) => pointBox(end, head.box) <= 1.5))) { strokes.push({ ...one.sides[0], width: one.width }); small.splice(small.indexOf(one), 1); }
  let lines = joined(strokes);
  for (let grown = true; grown; ) {
    grown = false;
    for (const stub of [...stubs]) {
      const away = (one) => Math.max(Math.abs(off(one, stub.a)), Math.abs(off(one, stub.b)));
      const [l] = lines.filter((one) => one.dashed && [stub.a, stub.b].every((p) => Math.abs(off(one, p)) <= 1) && Math.min(...[stub.a, stub.b].flatMap((p) => [dist(p, one.a), dist(p, one.b)])) <= 6).sort((p, q) => away(p) - away(q));
      if (!l) continue;
      const ends = [l.a, l.b, stub.a, stub.b].sort((p, q) => along(l, p) - along(l, q));
      [l.a, l.b] = [ends[0], ends[3]];
      stubs.splice(stubs.indexOf(stub), 1);
      grown = true;
    }
  }
  // What is left of them lies on a side, or is a short side itself.
  for (const stub of stubs) if (!lines.some((l) => Math.max(Math.abs(off(l, stub.a)), Math.abs(off(l, stub.b))) <= 0.8 && along(l, mid(stub.a, stub.b)) > -2 && along(l, mid(stub.a, stub.b)) < dist(l.a, l.b) + 2)) small.push({ points: [stub.a, stub.b], sides: [stub], width: stub.width });
  // A ruled grid or a table is no such figure.
  const across = (l, m) => { const at = meeting(l, m); return at && [l, m].every((one) => Math.min(dist(at, one.a), dist(at, one.b)) > 2); };
  if ([0, 1].every((k) => lines.filter((l) => Math.abs(l.a[k] - l.b[k]) <= 0.3).length >= 5) && lines.some((l, i) => lines.slice(i + 1).some((m) => across(l, m)))) return null;
  const limit = Math.max(...lines.map((l) => dist(l.a, l.b)), ...circles.map(({ r }) => 2 * r), ...rims.map(({ a }) => 2 * a));
  if (!grid && limit < 25) return null;

  // 2. Thin lines with filled heads: a distance (both ends) or an arrow (one).
  const distances = [];
  for (const l of [...lines]) {
    const at = [l.a, l.b].map((end, i) => heads.find((head) => !head.used && !head.curved && pointBox(end, head.box) <= 1.5 && Math.abs(off(l, head.at)) <= 1.2 &&
      (i ? along(l, head.at) > dist(l.a, l.b) - 7 : along(l, head.at) < 7)));
    if (!at[0] && !at[1]) continue;
    for (const head of at) if (head) head.used = true;
    const tip = (head, end, from) => (head ? [...head.points].sort((p, q) => dist(q, from) - dist(p, from))[0] : end);
    [l.a, l.b] = [tip(at[0], l.a, l.b), tip(at[1], l.b, l.a)];
    l.heads = at.filter(Boolean).map((head) => head.points);
    if (at[0] && at[1]) { distances.push(l); lines.splice(lines.indexOf(l), 1); } else l.arrow = at[0] ? "a" : "b";
  }
  // A distance drawn in two parts, either side of its size.
  for (const l of [...lines]) {
    const other = l.arrow && lines.find((m) => m !== l && m.arrow && Math.abs(cross(way(l), way(m))) <= 0.02 && Math.abs(off(l, m.a)) <= 0.8 && dist(l[l.arrow], m[m.arrow]) > dist(l[l.arrow === "a" ? "b" : "a"], m[m.arrow === "a" ? "b" : "a"]));
    if (!other || !lines.includes(l)) continue;
    distances.push({ a: l[l.arrow], b: other[other.arrow], width: l.width, heads: [...l.heads, ...other.heads], gap: [l[l.arrow === "a" ? "b" : "a"], other[other.arrow === "a" ? "b" : "a"]] });
    lines = lines.filter((m) => m !== l && m !== other);
  }
  // Thin lines that carry the ends of a distance out from the drawing are the distance's own.
  const heavy = Math.max(0, ...lines.map((l) => l.width), ...rims.flatMap(({ halves: drawn }) => drawn.map((half) => half?.width ?? 0)));
  for (const l of [...lines]) {
    if (l.arrow || l.width > 0.7 * heavy) continue;
    const d = distances.find((one) => [one.a, one.b].some((end) => segDist(end, l.a, l.b) <= 1.2 && Math.min(dist(end, l.a), dist(end, l.b)) <= 8) && Math.abs(cross(way(one), way(l))) > 0.4);
    if (!d) continue;
    (d.guides ??= []).push(l);
    lines.splice(lines.indexOf(l), 1);
  }
  // Short ones come in pieces, each in line with the end it leads to.
  for (const one of [...small]) {
    const [s] = one.sides, d = one.sides.length === 1 && distances.find((o) => [o.a, o.b].some((end) => Math.abs(off(s, end)) <= 1 && segDist(end, s.a, s.b) <= 20) && Math.abs(cross(way(o), way(s))) > 0.4);
    if (!d || one.width > 0.7 * heavy) continue;
    (d.guides ??= []).push({ ...s, width: one.width });
    small.splice(small.indexOf(one), 1);
  }
  if (!grid && !lines.length && !circles.length && !rims.length) return null;
  // Circles that cross inside a frame are a Venn diagram.
  if (circles.some((p, i) => circles.slice(i + 1).some((q) => dist(p.c, q.c) < p.r + q.r - 1 && dist(p.c, q.c) > Math.abs(p.r - q.r) + 1)) &&
    [0, 1].every((k) => lines.filter((l) => Math.abs(l.a[k] - l.b[k]) <= 0.5 && dist(l.a, l.b) > 2 * circles[0].r).length >= 2)) return null;
  // A dashed line can stop in the gap before the line it runs to.
  for (const l of lines) if (l.dashed) for (const k of ["a", "b"]) {
    if (lines.some((m) => m !== l && (segDist(l[k], m.a, m.b) <= 1 || Math.min(dist(l[k], m.a), dist(l[k], m.b)) <= 3))) continue;
    const [at] = lines.flatMap((m) => (m === l ? [] : [meeting(l, m, 3)])).filter((p) => p && dist(p, l[k]) <= 3).sort((p, q) => dist(p, l[k]) - dist(q, l[k]));
    if (at) l[k] = at;
  }
  // A level and an upright arrow that meet are axes.
  const axial = (k) => lines.filter((l) => l.arrow && Math.abs(l.a[k] - l.b[k]) <= 0.5);
  if (axial(0).some((l) => axial(1).some((m) => meeting(l, m, 3)))) return null;

  // 3. Points: the ends of lines, where one ends on or crosses another, and dots.
  const points = [], crossings = [];
  const placed = (at, by = 1.6) => points.filter((p) => dist(p.at, at) <= by).sort((p, q) => dist(p.at, at) - dist(q.at, at))[0];
  const add = (at) => placed(at) ?? (points.push({ at }), points.at(-1));
  for (const l of lines) for (const end of [l.a, l.b]) add(end);
  lines.forEach((l, i) => lines.slice(i + 1).forEach((m) => {
    const at = meeting(l, m);
    if (at && !placed(at)) crossings.push(at);
  }));
  // A crossing counts as a point only when something names or uses it.
  const pointAt = (at, by = 1.6) => placed(at, by) ?? crossings.filter((c) => dist(c, at) <= by).slice(0, 1).map(add)[0];
  // Where a line or another circle meets a circle, and its centre, may be points too.
  const maybe = (at) => { if (!placed(at) && !crossings.some((c) => dist(c, at) <= 1.6)) crossings.push(at); };
  const reaches = (one, at) => !one.points || one.points.some((p, i) => i && segDist(at, one.points[i - 1], p) <= 1);
  // The point of a line nearest a circle's centre, as a share of the line, where it touches the circle.
  const touch = (l, one) => {
    const m = { a: about(one, l.a), b: about(one, l.b) }, length = dist(m.a, m.b), t = along(m, one.c);
    return Math.abs(Math.abs(off(m, one.c)) - one.r) <= 0.8 && t >= -1.6 && t <= length + 1.6 ? [l.a[0] + (l.b[0] - l.a[0]) * t / length, l.a[1] + (l.b[1] - l.a[1]) * t / length] : null;
  };
  const meet = (one) => {
    for (const l of lines) {
      const m = { a: about(one, l.a), b: about(one, l.b) }, length = dist(m.a, m.b), t = along(m, one.c), half = Math.sqrt(one.r ** 2 - off(m, one.c) ** 2), touching = touch(l, one);
      if (touching) { if (reaches(one, touching)) maybe(touching); continue; }
      if (half >= 0) for (const s of [t - half, t + half]) if (s >= -1 && s <= length + 1) { const at = [l.a[0] + (l.b[0] - l.a[0]) * s / length, l.a[1] + (l.b[1] - l.a[1]) * s / length]; if (reaches(one, at)) maybe(at); }
    }
    for (const other of [...circles, ...curves]) {
      const d = dist(one.c, other.c), t = (d * d + one.r ** 2 - other.r ** 2) / (2 * d), h = Math.sqrt(one.r ** 2 - t * t);
      if (other === one || !(d > 1) || !(h >= 0)) continue;
      const [u, v] = unit(minus(other.c, one.c));
      for (const k of [h, -h]) { const at = [one.c[0] + t * u - k * v, one.c[1] + t * v + k * u]; if (reaches(one, at) && reaches(other, at)) maybe(at); }
    }
    maybe(one.c);
  };
  const side = (arc) => { curves.push(arc); add(arc.points[0]); add(arc.points.at(-1)); meet(arc); };
  circles.forEach(meet);
  for (const { c } of rims) maybe(c);
  for (const at of dots) (pointAt(at, 2.5) ?? add(at)).dot = true;
  const on = (l, p) => Math.abs(off(l, p)) <= 1.3 && along(l, p) >= -1.6 && along(l, p) <= dist(l.a, l.b) + 1.6;

  // 4. Angles: an arc centred on a point, its ends on two lines through it;
  // a square corner for a right angle.
  const angles = [], rays = (p) => lines.filter((l) => on(l, p)).flatMap((l) => [l.a, l.b].filter((end) => dist(end, p) > 3).map((end) => ({ l, end, d: unit(minus(end, p)) })));
  const corner = (p, from, to, more) => {
    const facing = (at) => ({ d }) => dot(d, unit(minus(at, p.at)));
    const pick = (at) => rays(p.at).filter((ray) => facing(at)(ray) > 0.985).sort((q, r) => facing(at)(r) - facing(at)(q))[0];
    const between = [pick(from), pick(to)];
    if (!between[0] || !between[1] || between[0] === between[1]) return false;
    const same = angles.find((one) => one.p === p && !one.right && !more.right && between.every((ray) => one.between.some((other) => dot(other.d, ray.d) > 0.999)));
    if (same) { same.arcs += 1; same.drawn.push(...more.drawn); return true; }
    angles.push({ p, between, arcs: 1, ...more });
    return true;
  };
  const centres = () => [...points, ...crossings.map((at) => ({ at }))];
  for (const arc of arcs) {
    const from = arc.points[0], to = arc.points.at(-1), known = centres().map((c) => {
      const r = arc.points.map((p) => dist(p, c.at)), mean = r.reduce((s, v) => s + v, 0) / r.length;
      return { c, mean, spread: Math.max(...r) - Math.min(...r) };
    }).filter(({ c, mean, spread }) => mean >= 4 && (!arc.r || mean <= 2.5 * arc.r) && (spread <= Math.max(0.8, 0.15 * mean) || (arc.r && dist(arc.c, c.at) <= 0.2 * arc.r))).sort((p, q) => p.spread / p.mean - q.spread / q.mean);
    // A curve that runs on from a side at both ends is a side of the shape.
    if ([from, to].every((end) => lines.some((l) => Math.min(dist(end, l.a), dist(end, l.b)) <= 1.6))) { if (!arc.r) return null; side(arc); continue; }
    // Drawn as heavily as the sides: part of a circle, or the rim of a solid.
    if (arc.width >= 0.9 && Math.max(...minus(from, to).map(Math.abs)) > 25) { if (!arc.r) return null; side(arc); continue; }
    let sweep = 0;
    const read = known.some(({ c }) => {
      sweep = turned(arc.points, c.at);
      const p = points.includes(c) ? c : pointAt(c.at);
      return corner(p, from, to, { drawn: [arc.points], ...(Math.abs(sweep) > Math.PI * 1.01 ? { reflex: true } : {}) });
    });
    if (!read && arc.r && arc.width >= 0.9) { side(arc); continue; }
    if (!read && (arc.width >= 0.9 || Math.max(...minus(from, to).map(Math.abs)) > 45)) return null;
    if (!read) reasons.add("unread_angle");
  }

  // 5. Small strokes: square corners, open arrowheads on parallel sides, ticks
  // on equal ones, else short sides.
  const marks = [], stem = (at, by = 1) => lines.filter((l) => on(l, at) && Math.abs(off(l, at)) <= by);
  const chevron = (tip, legs) => stem(tip).find((l) => {
    const [p, q] = legs.map((leg) => off(l, leg));
    return p * q < 0 && Math.abs(p + q) <= 1.6 && Math.abs(along(l, legs[0]) - along(l, legs[1])) <= 1.6;
  });
  for (const { shape, width } of squares) {
    const i = shape.findIndex((at) => pointAt(at)), next = (k) => shape[(i + k) % 4];
    if (i < 0) reasons.add("unread_shape"); else small.push({ points: [next(1), next(2), next(3)], sides: [], width });
  }
  // An open arrowhead drawn as two strokes from its tip.
  for (let i = 0; i < small.length; i++) for (let j = i + 1; j < small.length && small[i].points.length === 2; j++) {
    const [p, q] = [small[i].points, small[j].points], tip = q.length === 2 && p.find((at) => q.some((other) => dist(at, other) <= 0.5));
    if (!tip || Math.abs(dist(...p) - dist(...q)) > 1) continue;
    const [m, n] = [p, q].map((l) => l.find((at) => dist(at, tip) > 0.5));
    if (m && n && chevron(tip, [m, n])) small[i] = { ...small[i], points: [m, tip, n], sides: [...small[i].sides, ...small.splice(j, 1)[0].sides] };
  }
  for (const { points: shape, sides, width } of small) {
    if (shape.length === 3) {
      const [p, c, q] = shape, far = [p[0] + q[0] - c[0], p[1] + q[1] - c[1]], turn = dot(unit(minus(p, c)), unit(minus(q, c)));
      const l = chevron(c, [p, q]);
      if (l) { marks.push({ l, kind: "parallel", at: along(l, c), drawn: shape }); continue; }
      // On a solid a square corner is drawn aslant.
      const at = Math.abs(turn) <= (lines.some((one) => one.dashed) ? 0.9 : 0.35) && pointAt(far, 2.5);
      if (at && corner(at, p, q, { right: true, drawn: [shape] })) continue;
      // Between a side and a distance: part of the distance's drawing.
      const beside = Math.abs(turn) <= 0.35 && distances.find((d) => segDist(far, d.a, d.b) <= 1.6);
      if (beside) { (beside.corners ??= []).push(shape); continue; }
    } else if (shape.length === 2) {
      // A piece of a side, drawn again under its arrowhead.
      if (lines.some((one) => shape.every((end) => on(one, end) && Math.abs(off(one, end)) <= 0.8))) continue;
      const middle = mid(...shape), l = stem(middle, 1.6).find((one) => Math.abs(cross(way(one), unit(minus(shape[1], shape[0])))) > 0.5 && off(one, shape[0]) * off(one, shape[1]) < 0);
      if (l) { marks.push({ l, kind: "equal", at: along(l, middle), drawn: shape }); continue; }
    }
    if (sides.every((s) => [s.a, s.b].some((end) => placed(end)))) { for (const s of sides) { const l = { ...s, width }; lines.push(l); add(s.a); add(s.b); } continue; }
    reasons.add("unread_line");
  }
  // An arrowhead painted as a filled shape, on a side.
  for (const head of heads.filter((one) => !one.used)) {
    const l = stem(head.at, 2.5)[0];
    if (l) marks.push({ l, kind: "parallel", at: along(l, head.at), drawn: head.points, filled: true }); else reasons.add("unread_shape");
  }

  // 6. Labels: the figure's own, and loose text beside it. Names go to points.
  const drawing = boxOf([...(grid ? [grid.box.slice(0, 2), grid.box.slice(2)] : []), ...[...lines, ...distances].flatMap((l) => [l.a, l.b]), ...circles.flatMap(({ c, r }) => [[c[0] - r, c[1] - r], [c[0] + r, c[1] + r]]), ...curves.flatMap((arc) => arc.points), ...rims.flatMap(({ c, k, a, b }) => [-1, 1].map((sign) => [c[0] + sign * (k ? b : a), c[1] + sign * (k ? a : b)]))]);
  const near = loose.filter((b) => b.box && printed(b) && (NOTE.test(printed(b)) ? boxBox(b.box, drawing) <= 110 && b.box[1] < drawing[3] && b.box[3] > drawing[1] - 12
    : printed(b).length <= 14 && (NAME.test(printed(b)) || ANGLE.test(printed(b)) || SIZE.test(printed(b))) && boxBox(b.box, drawing) <= 14));
  const labels = [...owned, ...near].filter((b) => b.box && printed(b)), links = [], open = new Set(labels), fits = [];
  const link = (role, b, key) => { links.push({ role, block: b, key }); open.delete(b); };
  const settle = (list, take) => { const done = new Set(); for (const one of list.sort((p, q) => p.cost - q.cost)) if (open.has(one.b) && !done.has(one.to)) { done.add(one.to); take(one); } };
  // The box of the letters themselves: a text line stands taller than its capitals.
  const tight = (b) => { const h = b.box[3] - b.box[1], trim = Math.min(0.15 * h, 2.5); return [b.box[0], b.box[1] + trim, b.box[2], b.box[3] - trim]; };
  for (const b of open) if (NAME.test(printed(b))) for (const c of centres()) {
    const gap = pointBox(c.at, tight(b));
    if (gap <= 11) fits.push({ b, to: String(point(c.at)), at: c.at, cost: gap + 0.4 * dist(centre(b.box), c.at) + (points.includes(c) ? 0 : 3) - (c.dot ? 2 : 0) - ([...circles, ...curves].some((one) => round(one, c.at) <= 0.8) ? 4 : 0) });
  }
  settle(fits, ({ b, at }) => { const p = pointAt(at); p.name = printed(b); p.label = b; open.delete(b); });
  for (const b of [...open]) if (NOTE.test(printed(b))) link("note", b, "figure");
  const scaled = !links.some((l) => l.role === "note");
  for (const b of [...open]) if (CAPTION.test(printed(b))) link("caption", b, "figure");
  // A capital in the middle of a shape is the shape's name.
  for (const b of [...open]) if (NAME.test(printed(b)) && boxBox([...centre(b.box), ...centre(b.box)], drawing) === 0 && !lines.some((l) => segDist(centre(b.box), l.a, l.b) < 8)) link("caption", b, "figure");
  // A "0" stands on an axis or a scale, never by a side.
  if (labels.some((b) => /^0$/.test(printed(b)))) return null;
  // "North" at the head of its arrow, else at the top of an upright line.
  for (const b of [...open]) if (/^N(?:orth)?$/.test(printed(b))) {
    const l = lines.find((one) => Math.abs(one.a[0] - one.b[0]) <= 1 && pointBox(one.a[1] < one.b[1] ? one.a : one.b, b.box) <= 12);
    if (l) { l.north = b; open.delete(b); }
  }
  if (points.some((p) => p.name === "N")) for (const l of lines) if (l.arrow && Math.abs(l.a[0] - l.b[0]) <= 1) { const top = placed(l.a[1] < l.b[1] ? l.a : l.b); if (top?.name === "N") { l.north = top.label; delete top.name; delete top.label; } }

  // 7. The points on each line, in order, and the keys.
  for (const l of lines) l.points = points.filter((p) => on(l, p.at)).sort((p, q) => along(l, p.at) - along(l, q.at));
  points.sort((p, q) => (p.name ? 0 : 1) - (q.name ? 0 : 1) || (p.name && q.name ? p.name.localeCompare(q.name) : p.at[1] - q.at[1] || p.at[0] - q.at[0]));
  points.forEach((p, i) => { p.key = "point:" + (i + 1); });
  lines.sort((l, m) => Math.min(l.a[1], l.b[1]) - Math.min(m.a[1], m.b[1]) || Math.min(l.a[0], l.b[0]) - Math.min(m.a[0], m.b[0]));
  lines.forEach((l, i) => { l.key = "line:" + (i + 1); });
  distances.forEach((d, i) => { d.key = "distance:" + (i + 1); });
  circles.sort((p, q) => q.r - p.r);
  circles.forEach((one, i) => { one.key = "circle:" + (i + 1); });
  curves.forEach((one, i) => { one.key = "arc:" + (i + 1); });
  rims.sort((p, q) => p.c[1] - q.c[1] || p.c[0] - q.c[0]);
  rims.forEach((one, i) => { one.key = "rim:" + (i + 1); });
  const solids = solidsOf({ rims, lines, circles, points, arcs: curves.map((arc) => ({ c: arc.c, r: arc.r, turn: turned(arc.points, arc.c) })) });
  for (const p of points) if (p.label) link("name", p.label, p.key);
  for (const l of lines) if (l.north) link("north", l.north, l.key);
  // The point a ray runs to first; an angle is said by three points.
  const toward = (p, { l, d }) => l.points.filter((q) => q !== p && dot(minus(q.at, p.at), d) > 1).sort((q, r) => (q.name ? 0 : 1) - (r.name ? 0 : 1) || dist(q.at, p.at) - dist(r.at, p.at))[0];

  // One arc drawn across several angles, each with its size: an angle each.
  for (const a of [...angles]) {
    if (a.right || a.reflex) continue;
    const [{ d: d0 }, { d: d1 }] = a.between, turn = (d) => Math.atan2(cross(d0, d), dot(d0, d)), full = turn(d1);
    const within = rays(a.p.at).filter(({ d }) => turn(d) / full > 0.06 && turn(d) / full < 0.94).sort((p, q) => turn(p.d) / full - turn(q.d) / full);
    if (!within.length) continue;
    const edges = [a.between[0], ...within, a.between[1]], sizes = [...open].filter((b) => ANGLE.test(printed(b)) && Math.min(...a.drawn.flat().map((p) => pointBox(p, b.box))) <= 9).map((b) => turn(minus(centre(b.box), a.p.at)) / full);
    const parts = edges.slice(1).map((ray, i) => ({ between: [edges[i], ray], n: sizes.filter((t) => t > turn(edges[i].d) / full && t < turn(ray.d) / full).length }));
    if (parts.length !== sizes.length || parts.some((part) => part.n !== 1)) continue;
    angles.splice(angles.indexOf(a), 1, ...parts.map(({ between }, i) => ({ ...a, between, drawn: i ? [] : a.drawn, reach: a.drawn })));
  }
  for (const a of [...angles]) { const [p, q] = a.between.map((ray) => toward(a.p, ray)); if (!p || !q || p === q) { angles.splice(angles.indexOf(a), 1); reasons.add("unread_angle"); } }
  angles.forEach((a, i) => { a.key = "angle:" + (i + 1); });

  // 8. Sizes: at an angle's arc, along a distance, or beside a side.
  const lengths = [], sized = [];
  for (const b of open) {
    const said = printed(b);
    if (!said || said.length > 24 || !(ANGLE.test(said) || SIZE.test(said))) continue;
    const c = centre(b.box), box = tight(b);
    for (const a of angles) {
      const inner = Math.min(...(a.reach ?? a.drawn).flat().map((p) => pointBox(p, box))), v = minus(c, a.p.at), bisector = a.between.reduce((s, { d }) => [s[0] + d[0], s[1] + d[1]], [0, 0]);
      const facing = Math.abs(dot(unit(v), unit(bisector)) * (a.reflex ? -1 : 1)), within = (dot(v, bisector) > 0) !== Boolean(a.reflex);
      const [{ d: d0 }, { d: d1 }] = a.between, beside = !a.reflex && (cross(d0, v) * cross(d0, d1) <= 0 || cross(d1, v) * cross(d1, d0) <= 0);
      if (inner <= 15 && (within || a.reflex)) sized.push({ b, to: a, cost: inner + 4 * (1 - facing) + (beside ? 6 : 0) + (ANGLE.test(said) ? 0 : 3) });
    }
    if (ANGLE.test(said)) continue;
    // Along an arc that is a side: the length of the arc.
    for (const arc of curves) {
      const gap = Math.min(...arc.points.map((p) => pointBox(p, box)));
      if (gap <= 12) sized.push({ b, to: arc, cost: gap + 2 + 0.1 * dist(c, arc.points[arc.points.length >> 1]) });
    }
    for (const d of distances) {
      const gap = d.gap ? segDist(c, ...d.gap) : segDist(c, d.a, d.b), size = Math.max(Math.min(b.box[3] - b.box[1], b.box[2] - b.box[0]), Math.abs(way(d)[0]) * (box[3] - box[1]) + Math.abs(way(d)[1]) * (box[2] - box[0])) / 2;
      if (gap <= size + 8) sized.push({ b, to: d, cost: Math.max(0, gap - size) - 2 });
    }
    // Which piece of a line: the one whose middle is nearest, whole sides and
    // neighbouring points first.
    for (const l of lines) l.points.forEach((p, i) => l.points.slice(i + 1).forEach((q, j) => {
      const s = { a: p.at, b: q.at }, reach = Math.max(4, dist(p.at, q.at)), t = along(s, c);
      const gap = segDist(c, p.at, q.at), half = Math.abs(way(s)[0]) * (box[3] - box[1]) / 2 + Math.abs(way(s)[1]) * (box[2] - box[0]) / 2;
      if (t < 0 || t > reach || gap - half > 12) return;
      const named = lengths.find((one) => one.p === p && one.q === q) ?? { p, q, l };
      if (!lengths.includes(named)) lengths.push(named);
      sized.push({ b, to: named, cost: Math.max(0, gap - half) + 0.25 * Math.abs(t - reach / 2) + 2 * j });
    }));
  }
  // A size with one place to go comes before one that has another.
  for (const one of sized) if (!sized.some((other) => other.b === one.b && other.to !== one.to)) one.cost -= 3;
  settle(sized, ({ b, to }) => { to.size = b; open.delete(b); });
  const sizes = lengths.filter((one) => one.size);
  sizes.forEach((one, i) => { one.key = "length:" + (i + 1); });
  for (const one of [...angles, ...distances, ...curves, ...sizes]) if (one.size) link("size", one.size, one.key);
  // A label printed twice over itself is one.
  for (const b of [...open]) { const twin = links.find((l) => printed(l.block) === printed(b) && l.block.box.every((v, k) => Math.abs(v - b.box[k]) <= 1)); if (twin) link(twin.role, b, twin.key); }
  for (const b of open) { links.push({ role: "label", block: b, key: "" }); reasons.add("unlinked_label"); }

  // 9. Marks on one piece of a side count together (two ticks, two arrowheads).
  const counted = [];
  for (const m of marks) {
    const stops = m.l.points.map((p) => along(m.l, p.at)), i = Math.max(0, stops.findLastIndex((at) => at <= m.at + 0.5)), piece = m.kind === "equal" ? [m.l.points[i], m.l.points[i + 1]] : [m.l.points[0], m.l.points.at(-1)];
    if (!piece[0] || !piece[1]) { reasons.add("unread_line"); continue; }
    const known = counted.find((one) => one.kind === m.kind && one.piece[0] === piece[0] && one.piece[1] === piece[1]);
    if (known) { known.count += 1; known.drawn.push(m); } else counted.push({ kind: m.kind, l: m.l, piece, count: 1, drawn: [m] });
  }

  // Arrowheads say parallel only of sides that are; one alone gives a side a
  // direction (a vector), from its first point to its second.
  for (const c of counted) if (c.kind === "parallel" && !counted.some((other) => other !== c && ["parallel", "direction"].includes(other.kind) && other.count === c.count && other.l !== c.l && Math.abs(cross(way(other.l), way(c.l))) <= 0.12)) {
    // The tip of a filled head stands alone at its end, its back has two corners.
    const { drawn, filled } = c.drawn[0], at = (filled ? plain(drawn).slice(0, -1) : drawn).map((p) => along(c.l, p)), reach = [...at].sort((p, q) => p - q);
    const forward = filled ? reach.at(-1) - reach.at(-2) > reach[1] - reach[0] : at[1] > at[0];
    c.kind = "direction";
    if (!forward) c.piece = [...c.piece].reverse();
  }

  const pointing = (k) => counted.filter((c) => c.kind === "direction" && Math.abs(c.l.a[k] - c.l.b[k]) <= 0.5);
  if (pointing(0).some((c) => pointing(1).some((d) => meeting(c.l, d.l, 3))) && [...labels].some((b) => /^[xy]$/.test(printed(b)) && open.has(b))) return null;

  // A solid painted with paper hides what was drawn behind it: the lines drawn
  // before it that run in under it from outside.
  const hidden = covers.flatMap(({ points: shape, seqno }) => {
    const before = inside.filter((path) => path.paint === "stroke" && path.seqno < seqno).map((path) => path.bbox), holds = (p) => inPolygon(p, shape) && shape.every((q, i) => segDist(p, q, shape[(i + 1) % shape.length]) > 1);
    const under = lines.filter((l) => before.some((box) => pointBox(l.a, box) <= 0.5 && pointBox(l.b, box) <= 0.5) && ![l.a, l.b].every((p) => holds(p)) &&
      Array.from({ length: 39 }, (_, i) => [0, 1].map((k) => l.a[k] + (l.b[k] - l.a[k]) * (i + 1) / 40)).some(holds));
    return under.length ? [{ points: shape.map(point), hides: under.map((l) => l.key) }] : [];
  });
  const broken = (l, reach) => breaksAt(l, links.filter(({ role }) => role === "size").map(({ block }) => block.box), reach);

  // How far apart the dots of a dotted line stand.
  const dotting = (l) => { const own = l.dashed && dotted.filter((run) => [run.a, run.b].every((p) => segDist(p, l.a, l.b) <= 1)); return own && own.reduce((sum, run) => sum + dist(run.a, run.b), 0) > 0.5 * dist(l.a, l.b) ? { dots: r1(own[0].step) } : {}; };

  // 10. Whether this is a geometry figure at all: something printed must say so.
  const names = points.filter((p) => p.name).length + (circles.some((one) => placed(one.c)?.name) ? 1 : 0);
  const told = angles.length + sizes.length + [...distances, ...curves].filter((d) => d.size).length + counted.length + names;
  // Plain numbers in or beside boxes (a table, a bar, a spinner) say nothing of sides.
  const said = [...sizes, ...distances, ...curves].some((one) => one.size && /\p{L}/u.test(printed(one.size)));
  if (!solids.length && rims.length) return null;
  // A shape with nothing printed on it, for its symmetry or its name: every side
  // read, and none that ends in the open.
  const ends = lines.flatMap((l) => [l.points[0], l.points.at(-1)].map((p) => ({ l, p }))), unmarked = !labels.some((b) => !NOTE.test(printed(b))) && !reasons.size && !circles.length && !curves.length && !counted.length && !distances.length;
  // Not a box ruled round some words, or a thin symbol.
  const boxed = loose.some((b) => b.box && printed(b) && boxBox([...centre(b.box), ...centre(b.box)], drawing) === 0) || lines.every((l) => l.width <= 0.6 && Math.min(Math.abs(l.a[0] - l.b[0]), Math.abs(l.a[1] - l.b[1])) <= 0.5);
  const plainShape = unmarked && !boxed && lines.length >= 3 && !lines.some((l) => l.arrow) && ends.every(({ l, p }) => lines.some((other) => other !== l && other.points.includes(p)));
  // One outline and nothing else: how many sides it has, and whether they and its corners are all alike.
  const outlined = [];
  if (plainShape && points.length === lines.length && lines.every((l) => l.points.length === 2) && points.every((p) => ends.filter((end) => end.p === p).length === 2)) {
    const ring = [points[0]];
    for (let l = null, next; ; ring.push(next)) { l = lines.find((one) => one !== l && one.points.includes(ring.at(-1))); next = l.points.find((p) => p !== ring.at(-1)); if (next === ring[0] || ring.length > lines.length) break; }
    if (ring.length === lines.length) {
      const c = [0, 1].map((k) => ring.reduce((sum, p) => sum + p.at[k], 0) / ring.length), alike = (list) => Math.max(...list) - Math.min(...list) <= 0.02 * Math.max(...list);
      outlined.push({ key: "shape:1", sides: ring.length, ...(alike(ring.map((p) => dist(p.at, c))) && alike(lines.map((l) => dist(l.a, l.b))) ? { regular: true } : {}), corners: ring.map((p) => p.key) });
    }
  }
  const plainly = solids.length || grid || plainShape;
  if (scaled && !plainly && !said && !angles.length && !counted.length && names < 2) return null;
  if (!plainly && (!told || !angles.length && !sizes.length && !distances.length && !counted.length && names < 2)) return null;
  if (open.size > links.length - open.size || reasons.size > 2) return null;

  // The points on a circle or an arc, in order round it, and the lines that touch it.
  const ringed = (one) => {
    const from = one.points?.[0] ?? [one.c[0], one.c[1] - one.r], sense = one.points ? Math.sign(turned(one.points, one.c)) : 1;
    const at = (p) => { const u = minus(from, one.c), v = minus(p.at, one.c), t = Math.atan2(cross(u, v), dot(u, v)) * sense; return t < -0.02 ? t + 2 * Math.PI : t; };
    const own = points.filter((p) => round(one, p.at) <= 1.3 && reaches(one, p.at) && !(one.points && [from, one.points.at(-1)].some((end) => dist(end, p.at) <= 1.6))).sort((p, q) => at(p) - at(q));
    const mid = placed(one.c), touching = lines.filter((l) => { const at = touch(l, one); return at && reaches(one, at); });
    return { ...(mid ? { centre: mid.key } : {}), ...(one.points ? { between: [from, one.points.at(-1)].map((p) => placed(p).key) } : {}), ...(own.length ? { through: own.map((p) => p.key) } : {}),
      ...(touching.length ? { touching: touching.map((l) => l.key) } : {}), ...(one.dashed ? { dashed: true } : {}) };
  };
  // Painted black, as a question may say, rather than shaded grey.
  const black = ({ tint }) => tint && [1, 3, 5].every((i) => parseInt(tint.slice(i, i + 2), 16) < 64);
  const l2 = (l) => [point(l.a), point(l.b)], corners = (shape) => shape.map((at) => pointAt(at, 2)?.key);
  const value = {
    ...(scaled ? {} : { not_to_scale: true }),
    ...(grid ? { grid: { columns: grid.columns, rows: grid.rows, ...(grid.dots ? { dots: true } : {}), ...(Math.abs(grid.cell[0] - grid.cell[1]) > 0.5 ? { oblong: true } : {}), ...(grid.shaded.length ? { shaded: grid.shaded } : {}) } } : {}),
    points: points.map((p) => ({ key: p.key, ...(p.name ? { name: p.name } : {}), ...(grid ? { on_grid: grid.at(p.at) } : {}) })),
    lines: lines.map((l) => ({ key: l.key, points: (l.arrow === "a" ? [...l.points].reverse() : l.points).map((p) => p.key), ...(l.dashed ? { dashed: true } : {}), ...(l.north ? { north: true } : l.arrow ? { arrow: true } : {}) })),
    ...(circles.length ? { circles: circles.map((one) => ({ key: one.key, ...ringed(one) })) } : {}),
    ...(curves.length ? { arcs: curves.map((one) => ({ key: one.key, ...ringed(one), ...(Math.abs(turned(one.points, one.c)) > Math.PI * 1.01 ? { major: true } : {}) })) } : {}),
    ...(rims.length ? { rims: rims.map(({ key, c, k }) => ({ key, ...(placed(c) ? { centre: placed(c).key } : {}), ...(k ? { upright: true } : {}) })) } : {}),
    ...(solids.length ? { solids: solids.map(({ kind, rims: own, apex, corners: at, dashed }, i) => ({ key: "solid:" + (i + 1), kind, ...(own ? { rims: own.map((rim) => rim.key) } : {}), ...(apex ? { apex: apex.key } : {}), ...(at ? { corners: at.map((p) => p.key) } : {}), ...(dashed ? { dashed: true } : {}) })) } : {}),
    ...(outlined.length && !grid ? { shapes: outlined } : {}),
    ...(angles.length ? { angles: angles.map((a) => ({ key: a.key, at: a.p.key, between: a.between.map((ray) => toward(a.p, ray)?.key), ...(a.right ? { right: true } : {}), ...(a.reflex ? { reflex: true } : {}), ...(a.arcs > 1 ? { arcs: a.arcs } : {}) })) } : {}),
    ...(sizes.length ? { lengths: sizes.map((s) => ({ key: s.key, between: [s.p.key, s.q.key] })) } : {}),
    ...(distances.length ? { distances: distances.map((d) => ({ key: d.key })) } : {}),
    ...(counted.length ? { marks: counted.map((c, i) => ({ key: "mark:" + (i + 1), kind: c.kind, between: c.piece.map((p) => p.key), count: c.count })) } : {}),
    ...(shaded.length ? { shaded: shaded.map((shape, i) => ({ key: "shaded:" + (i + 1), corners: corners(shape).filter((key, i, all) => key && all.indexOf(key) === i), ...(grid && shape.length <= 12 ? { on_grid: shape.map(grid.at) } : {}), ...(black(shape) ? { black: true } : {}) })) } : {}),
    ...(reasons.size ? { unrepresented: [{ key: "geometry", reasons: [...reasons] }] } : {}),
    layout: {
      page,
      box: block.box.map(r1),
      ...(grid ? { grid: { box: grid.box.map(r1), width: r1(grid.width), ...(grid.dots ? { radius: r1(grid.dots) } : {}), ...(grid.dash ? { dash: grid.dash.map(r1) } : {}), ...(grid.painted ? { colour: paintColour(grid.painted) } : {}) } } : {}),
      points: Object.fromEntries(points.map((p) => [p.key, { at: point(p.at), ...(p.dot ? { dot: true } : {}) }])),
      lines: Object.fromEntries(lines.map((l) => [l.key, { line: l2(l), ...broken(l, 4), width: r1(l.width), ...(l.dashed ? { dashed: true } : {}), ...dotting(l), ...(l.heads ? { heads: l.heads.map((h) => h.map(point)) } : {}) }])),
      ...(circles.length ? { circles: Object.fromEntries(circles.map((one) => [one.key, { centre: point(one.c), radius: r1(one.r), ...(one.stretch ? { radii: [r1(one.r / one.stretch[0]), r1(one.r / one.stretch[1])] } : {}), width: r1(one.width), ...(one.dashed ? { dashed: true } : {}) }])) } : {}),
      ...(curves.length ? { arcs: Object.fromEntries(curves.map((one) => [one.key, { from: point(one.points[0]), to: point(one.points.at(-1)), radius: r1(one.r), width: r1(one.width), ...(Math.abs(turned(one.points, one.c)) > Math.PI ? { large: true } : {}), ...(turned(one.points, one.c) > 0 ? { clockwise: true } : {}), ...(one.dashed ? { dashed: true } : {}) }])) } : {}),
      ...(rims.length ? { rims: Object.fromEntries(rims.map(({ key, c, k, a, b, halves: drawn }) => [key, { centre: point(c), radii: [r1(k ? b : a), r1(k ? a : b)], halves: drawn.map((half) => half && { width: r1(half.width), ...(half.dashed ? { dashed: true } : {}) }) }])) } : {}),
      ...(angles.length ? { angles: Object.fromEntries(angles.map((a) => [a.key, a.drawn.map((d) => d.map(point))])) } : {}),
      ...(distances.length ? { distances: Object.fromEntries(distances.map((d) => [d.key, { lines: [...(d.gap ? [[point(d.a), point(d.gap[0])], [point(d.gap[1]), point(d.b)]] : [l2(d)]), ...(d.corners ?? []).map((c) => c.map(point))], ...(d.guides ? { guides: d.guides.map((g) => ({ line: l2(g), width: r1(g.width), ...(g.dashed ? { dashed: true } : {}) })) } : {}), ...(d.gap ? {} : broken(d)), heads: d.heads.map((h) => h.map(point)) }])) } : {}),
      ...(hidden.length ? { covers: hidden } : {}),
      ...(counted.length ? { marks: Object.fromEntries(counted.map((c, i) => ["mark:" + (i + 1), c.drawn.map((m) => ({ line: m.drawn.map(point), ...(m.filled ? { filled: true } : {}) }))])) } : {}),
      ...(shaded.length ? { shaded: Object.fromEntries(shaded.map((shape, i) => ["shaded:" + (i + 1), shape.map(point)])) } : {}),
      ...(shaded.some((shape) => shape.tint) ? { fills: Object.fromEntries(shaded.flatMap((shape, i) => (shape.tint ? [["shaded:" + (i + 1), shape.tint]] : []))) } : {}),
    },
  };
  return { value, links, claims: near.filter((b) => !open.has(b)), completeness: reasons.size ? "partial" : "complete" };
}
