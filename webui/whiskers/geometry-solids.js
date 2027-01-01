// The solids of a geometry figure (geometry-figure.js): their rims, circles seen
// from the side and drawn as flat ellipses, often whole in front and dashed
// behind; and the solid each drawing is by the way its edges meet. Only what
// the edges settle is named: a cube is a cuboid here, and a drawing with an
// edge too few keeps no name.
// Pure: points in page points in, plain values out.
import { dist, mid } from "./drawing-geometry.js";

const minus = (a, b) => [a[0] - b[0], a[1] - b[1]];
const plus = (a, b) => [a[0] + b[0], a[1] + b[1]];
// (A drawing can have more points than a call takes arguments.)
const range = (values) => values.reduce(([lo, hi], v) => [Math.min(lo, v), Math.max(hi, v)], [Infinity, -Infinity]);
const reach = (points, k) => range(points.map((p) => p[k]));
// How far a point lies off a rim, across its short radius.
const offRim = (rim, p) => Math.abs(Math.hypot((p[rim.k] - rim.c[rim.k]) / rim.a, (p[1 - rim.k] - rim.c[1 - rim.k]) / rim.b) - 1) * rim.b;

// A curve that is half a level or upright ellipse, from end to end of its long
// axis: { c, k (the long axis: 0 level, 1 upright), a, b, half (0 above or left, 1), error }.
export function halfRim(points, slack = 0.35) {
  const rim = rimBetween(points[0], points.at(-1), (k) => reach(points, k), slack);
  if (!rim) return null;
  const { lo, hi, ...shape } = rim, error = range(points.map((at) => offRim(shape, at)))[1];
  return error <= slack ? { ...shape, half: hi > -lo ? 1 : 0, error } : null;
}
// The rim a curve from p to q would be half of, by its ends and how far it
// reaches (reachOf: 0 along x, 1 along y) alone, or null.
function rimBetween(p, q, reachOf, slack) {
  const k = Math.abs(p[1] - q[1]) <= 2 * slack ? 0 : Math.abs(p[0] - q[0]) <= 2 * slack ? 1 : null;
  if (k === null) return null;
  const a = Math.abs(p[k] - q[k]) / 2;
  if (a < 8) return null;
  const c = mid(p, q), [lo, hi] = reachOf(1 - k).map((v) => v - c[1 - k]), b = Math.max(-lo, hi);
  return b < 1 || b > 0.9 * a || Math.min(-lo, hi) > 2 * slack ? null : { c, k, a, b, lo, hi };
}
// The longest part of a run of curves that is half a rim, by where it starts:
// curves are the points of each, the last point of one the first of the next.
// half(i, accept): { half, k }, from the start of curve i to the end of curve k,
// or null. A coastline is a run of thousands of curves, and trying each part of
// it point by point would take the cube of that: only the ends level with a start
// are tried, and only where the run between reaches as far as a rim would.
export function halvesOf(curves, slack = 0.35) {
  const points = [curves[0][0]], ends = [0], levels = [new Map(), new Map()], tables = [];
  for (const curve of curves) { for (let n = 1; n < curve.length; n++) points.push(curve[n]); ends.push(points.length - 1); }
  ends.forEach((at, n) => levels.forEach((level, k) => { const key = Math.round(points[at][k]); if (level.has(key)) level.get(key).push(n); else level.set(key, [n]); }));
  // The reach of any stretch of points, from those of stretches of 1, 2, 4 and so on.
  const reachOf = (from, to) => (k) => {
    const table = (tables[k] ??= [points.map((p) => [p[k], p[k]])]);
    const step = Math.floor(Math.log2(to - from + 1));
    while (table.length <= step) { const last = table.at(-1), half = 2 ** (table.length - 1); table.push(last.slice(0, Math.max(0, last.length - half)).map(([lo, hi], n) => [Math.min(lo, last[n + half][0]), Math.max(hi, last[n + half][1])])); }
    const [p, q] = [table[step][from], table[step][to + 1 - 2 ** step]];
    return [Math.min(p[0], q[0]), Math.max(p[1], q[1])];
  };
  return (i, accept) => {
    const from = ends[i], p = points[from], found = new Set();
    for (const [k, level] of levels.entries()) for (const d of [-1, 0, 1]) for (const n of level.get(Math.round(p[k]) + d) ?? []) if (n > i) found.add(n);
    for (const n of [...found].sort((a, b) => b - a)) {
      if (!rimBetween(p, points[ends[n]], reachOf(from, ends[n]), slack)) continue;
      const part = points.slice(from, ends[n] + 1), half = halfRim(part, slack);
      if (half && accept(half, part)) return { half, k: n - 1 };
    }
    return null;
  };
}
// A closed curve that is a whole flat ellipse.
export function wholeRim(points, slack = 0.35) {
  const [x0, x1] = reach(points, 0), [y0, y1] = reach(points, 1), k = x1 - x0 >= y1 - y0 ? 0 : 1, [a, b] = [Math.max(x1 - x0, y1 - y0) / 2, Math.min(x1 - x0, y1 - y0) / 2];
  const rim = { c: [(x0 + x1) / 2, (y0 + y1) / 2], k, a, b };
  return a >= 8 && b >= 1 && b <= 0.9 * a && points.every((p) => offRim(rim, p) <= slack) ? rim : null;
}

// The rims of a figure. halves, wholes: as read above, each with its width and
// dashes; dashes: curves drawn dash by dash, each a list of points, which finish
// the rims they lie on. A curve that finishes none and is no rim is `left`.
export function rimsOf(halves, wholes, dashes) {
  const rims = [], left = [];
  const add = (one, sides, look) => {
    let rim = rims.find((other) => other.k === one.k && dist(other.c, one.c) <= 2.2 && Math.abs(other.a - one.a) <= Math.max(1.2, 0.03 * one.a) && Math.abs(other.b - one.b) <= Math.max(1.5, 0.35 * other.b));
    if (!rim) rims.push((rim = { c: one.c, k: one.k, a: one.a, b: one.b, halves: [null, null] }));
    for (const half of sides) if (!rim.halves[half] || (rim.halves[half].dashed && !look.dashed)) rim.halves[half] = look;
  };
  for (const { width, dashed, ...one } of wholes) add(one, [0, 1], { width, dashed });
  for (const { width, dashed, half, ...one } of halves) add(one, [half], { width, dashed });
  const sidesOf = (rim, points) => [-1, 1].flatMap((sign, half) => (points.some((p) => (p[1 - rim.k] - rim.c[1 - rim.k]) * sign > 0.4 * rim.b) ? [half] : []));
  for (const { points, width } of dashes) {
    const look = { width, dashed: true }, rim = rims.find((one) => points.every((p) => offRim(one, p) <= 1.2));
    if (rim) { add(rim, sidesOf(rim, points), look); continue; }
    const k = reach(points, 0)[1] - reach(points, 0)[0] >= reach(points, 1)[1] - reach(points, 1)[0] ? 0 : 1, along = [...points].sort((p, q) => p[k] - q[k]);
    const half = halfRim([along[0], ...points.filter((p) => p !== along[0] && p !== along.at(-1)), along.at(-1)], 0.9), whole = half ? null : wholeRim(points, 0.9);
    if (half) add(half, [half.half], look); else if (whole) add(whole, [0, 1], look); else left.push(points);
  }
  return { rims, left };
}
export const onRim = (rims, points) => rims.some((rim) => points.every((p) => offRim(rim, p) <= 1.5));

// The solids: rims joined by straight sides, a point or half a circle, and
// straight edges that make a cuboid, a prism or a pyramid. lines: { a, b,
// dashed, arrow, points } with the figure's points ({ at }) on each in order;
// arcs: { c, r, turn }; circles: { c, r }.
export function solidsOf({ rims, lines, arcs, circles, points }) {
  const out = [], sides = lines.filter((l) => !l.arrow);
  const ends = ({ c, k, a }) => [-1, 1].map((sign) => (k ? [c[0], c[1] + sign * a] : [c[0] + sign * a, c[1]]));
  // The sides that start at each end of a rim, and where each leads.
  const from = (end) => sides.flatMap((l) => (dist(l.a, end) <= 4 ? [{ to: l.b, l }] : dist(l.b, end) <= 4 ? [{ to: l.a, l }] : []));
  // Half a rim nearly as high as it is wide is a hemisphere drawn a little flat.
  const dome = (rim) => rim.b > 0.65 * rim.a && rim.halves.includes(null);
  for (const rim of rims.filter(dome)) if (rims.some((other) => other !== rim && other.k === rim.k && !dome(other) && dist(other.c, rim.c) <= 5 && Math.abs(other.a - rim.a) <= Math.max(1.5, 0.05 * rim.a))) out.push({ kind: "hemisphere", rims: [rim] });
  rims.forEach((rim, i) => {
    if (dome(rim)) return;
    const [first, second] = ends(rim).map(from);
    for (const other of rims.slice(i + 1)) {
      const [p, q] = ends(other);
      if (other.k !== rim.k || dome(other) || !first.some(({ to }) => dist(to, p) <= 4) || !second.some(({ to }) => dist(to, q) <= 4)) continue;
      out.push({ kind: Math.abs(other.a - rim.a) <= Math.max(1.5, 0.04 * rim.a) ? "cylinder" : "frustum", rims: [rim, other] });
    }
    for (const one of first) for (const two of second) if (dist(one.to, two.to) <= 2.5 && one.l !== two.l) {
      const apex = Math.abs(one.to[1 - rim.k] - rim.c[1 - rim.k]) > Math.max(4, 1.2 * rim.b) && points.find((p) => dist(p.at, one.to) <= 2.5);
      if (apex && !out.some((other) => other.kind === "cone" && other.rims[0] === rim && other.apex === apex)) out.push({ kind: "cone", rims: [rim], apex, ...(one.l.dashed && two.l.dashed ? { dashed: true } : {}) });
    }
    const alike = ({ c, r }) => dist(c, rim.c) <= 2.5 && Math.abs(r - rim.a) <= Math.max(1.5, 0.04 * rim.a);
    if (circles.some(alike)) out.push({ kind: "sphere", rims: [rim] });
    // Half a circle, in one piece or two.
    if (Math.abs(arcs.filter(alike).reduce((sum, { turn }) => sum + Math.abs(turn), 0) - Math.PI) <= 0.3) out.push({ kind: "hemisphere", rims: [rim] });
  });
  if (circles.length || arcs.length || points.length > 24) return out;

  // Hidden edges can stop just short of their corner.
  const own = new Map(sides.map((l) => [l, l.points.map((p) => points.find((q) => dist(p.at, q.at) <= 3))]));
  const joined = (p, q) => sides.some((l) => own.get(l).includes(p) && own.get(l).includes(q)), at = (place) => points.find((p) => dist(p.at, place) <= 3);
  const next = (p) => sides.flatMap((l) => (own.get(l)[0] === p ? [own.get(l).at(-1)] : own.get(l).at(-1) === p ? [own.get(l)[0]] : [])).filter((q) => q !== p);
  const parallel = (p, q) => Math.abs(p[0] * q[1] - p[1] * q[0]) <= 0.06 * Math.hypot(...p) * Math.hypot(...q);
  const seen = (corners, share) => out.some((one) => one.corners && one.corners.filter((p) => corners.includes(p)).length >= share);
  // A cuboid: three edges of one corner, and the three faces they span.
  for (const p of points) {
    const near = next(p);
    near.forEach((q, i) => near.slice(i + 1).forEach((r, j) => near.slice(i + j + 2).forEach((s) => {
      const [u, v, w] = [q, r, s].map((one) => minus(one.at, p.at));
      if (parallel(u, v) || parallel(v, w) || parallel(u, w)) return;
      const [qr, rs, qs] = [plus(q.at, v), plus(r.at, w), plus(q.at, w)].map(at);
      if (!qr || !rs || !qs || ![[q, qr], [r, qr], [r, rs], [s, rs], [q, qs], [s, qs]].every(([a, b]) => joined(a, b))) return;
      const last = at(plus(qr.at, w)), corners = [p, q, r, s, qr, rs, qs, ...(last ? [last] : [])];
      if (new Set(corners).size === corners.length && !seen(corners, 6)) out.push({ kind: "cuboid", corners });
    })));
  }
  if (out.some((one) => one.kind === "cuboid")) return out;
  // Closed ways along edges through at most eight corners, no three in a line.
  const bent = (p, q, r) => !parallel(minus(q.at, p.at), minus(r.at, q.at));
  const rings = (start, within) => {
    const found = [], walk = (way) => {
      for (const q of next(way.at(-1))) {
        if (q === start && way.length >= 3) { if (bent(way.at(-2), way.at(-1), start) && bent(way.at(-1), start, way[1])) found.push(way); }
        else if (way.length < 8 && found.length < 200 && !way.includes(q) && within(q) && (way.length < 2 || bent(way.at(-2), way.at(-1), q))) walk([...way, q]);
      }
    };
    walk([start]);
    return found;
  };
  // A prism: a face and its copy, joined by three or more equal edges.
  for (const l of sides) for (const [p, q] of [[own.get(l)[0], own.get(l).at(-1)], [own.get(l).at(-1), own.get(l)[0]]]) {
    if (!p || p === q || out.length) continue;
    const step = minus(q.at, p.at), copy = (one) => { const other = at(plus(one.at, step)); return other && joined(one, other) ? other : null; };
    if (points.filter(copy).length < 3) continue;
    const ring = rings(p, () => true).find((way) => {
      const copies = way.map(copy);
      return copies.filter(Boolean).length >= 3 && copies.every((one) => !way.includes(one)) && way.every((one, i) => { const j = (i + 1) % way.length; return !copies[i] || !copies[j] || joined(copies[i], copies[j]); }) &&
        !sides.some((edge) => own.get(edge).filter((one) => way.includes(one)).length > 2);
    });
    if (ring) out.push({ kind: "prism", corners: [...ring, ...ring.map(copy).filter(Boolean)] });
  }
  if (out.length) return out;
  // A pyramid: a base and one point joined to its every corner; an edge is
  // dashed, or the drawing could as well be flat.
  if (sides.some((l) => l.dashed)) for (const p of points) {
    const near = next(p);
    if (near.length < 3 || out.length) continue;
    const base = near.flatMap((q) => rings(q, (one) => near.includes(one))).sort((a, b) => b.length - a.length)[0];
    if (base) out.push({ kind: "pyramid", apex: p, corners: [...base, p] });
  }
  return out;
}
