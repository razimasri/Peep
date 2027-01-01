// The square grid a geometry figure is drawn on (geometry-figure.js): ruled or
// dotted lines evenly apart both ways, tiles set side by side, or dots, with the
// squares painted on it. Places on it are counted in squares from its bottom
// left corner, across and up, as on a graph.
// Pure: page paths in, plain values out.
import { subpaths } from "./drawing-geometry.js";
import { rowsOf } from "./near.js";

const LEVEL = 0.3;
const boxOf = (points) => [0, 1].map((k) => Math.min(...points.map((p) => p[k]))).concat([0, 1].map((k) => Math.max(...points.map((p) => p[k]))));
// Corners of a level rectangle, as its box, or null.
const rectangle = (points) => {
  const box = boxOf(points), at = (p) => [0, 1].every((k) => Math.min(Math.abs(p[k] - box[k]), Math.abs(p[k] - box[k + 2])) <= LEVEL);
  return points.length >= 4 && points.length <= 6 && !points.curved && points.every(at) && points.every((p, i) => !i || points[i - 1].some((v, k) => Math.abs(v - p[k]) <= LEVEL)) && box[2] - box[0] > 4 && box[3] - box[1] > 4 ? box : null;
};
// Evenly spaced places: the step between them, or null.
const step = (places) => {
  const by = (places.at(-1) - places[0]) / (places.length - 1);
  return places.length >= 3 && by >= 8 && places.every((at, i) => Math.abs(at - places[0] - i * by) <= 0.6) ? by : null;
};

// paths: the figure's own strokes and fills. Returns { box, columns, rows, cell,
// at(point), shaded: [[column, row]], colour, width, dash, used: the paths it is made of } or null.
export function squareGrid(paths) {
  const rulings = [], tiles = [];
  for (const path of paths) {
    if (path.paint === "fill") continue;
    const width = path.lineWidth ?? 0, pieces = subpaths(path), own = [], found = [rowsOf(), rowsOf()];
    if (pieces.length === 1 && rectangle(pieces[0])) { tiles.push({ box: rectangle(pieces[0]), width, path }); continue; }
    for (const [a, b] of pieces.flatMap((p) => (p.curved ? [[[0, 0], [9, 9]]] : p.slice(1).map((q, i) => [p[i], q])))) {
      const k = Math.abs(a[1] - b[1]) <= LEVEL ? 1 : Math.abs(a[0] - b[0]) <= LEVEL ? 0 : null;
      if (k === null) { own.length = 0; break; }
      const [lo, hi] = [a[1 - k], b[1 - k]].sort((p, q) => p - q), last = found[k].first(a[k], LEVEL);
      if (hi - lo <= 0.05) continue;
      if (last) { last.gap ??= Math.max(lo - last.hi, last.lo - hi); last.lo = Math.min(last.lo, lo); last.hi = Math.max(last.hi, hi); last.n += 1; } else { own.push({ k, at: a[k], lo, hi, width, path, on: hi - lo, n: 1 }); found[k].add(a[k], own.at(-1)); }
    }
    rulings.push(...own);
  }
  const spread = (list) => { const rows = rowsOf(list, (v) => v); return [...new Set(list.map((v) => rows.first(v, 0.6)))].sort((p, q) => p - q); };
  // Ruled: the lines of one width that run the whole way, both ways; the
  // outermost can be a frame, which may be heavier.
  for (const width of [...new Set(rulings.map((one) => one.width))].sort((p, q) => p - q)) {
    const same = rulings.filter((one) => Math.abs(one.width - width) <= 0.05), whole = (k) => {
      const list = same.filter((one) => one.k === k), longest = Math.max(0, ...list.map((one) => one.hi - one.lo));
      return list.filter((one) => one.hi - one.lo >= longest - 3);
    };
    const [up, across] = [whole(0), whole(1)];
    if (up.length < 3 || across.length < 3) continue;
    const box = [Math.min(...across.map((one) => one.lo)), Math.min(...up.map((one) => one.lo)), Math.max(...across.map((one) => one.hi)), Math.max(...up.map((one) => one.hi))];
    const frame = tiles.find((one) => one.box.every((v, i) => Math.abs(v - box[i]) <= 1.5));
    const places = [up, across].map((list, k) => spread([...list.map((one) => one.at), ...(frame ? [frame.box[k], frame.box[k + 2]] : [])]));
    if (!places.every(step) || places.some((list, k) => Math.abs(list[0] - box[k]) > 3 || Math.abs(list.at(-1) - box[k + 2]) > 3)) continue;
    const lines = new Set([...up, ...across]), used = new Set([...lines].map((one) => one.path)), [first] = across;
    if (rulings.some((one) => used.has(one.path) && !lines.has(one))) continue;
    // Partly solid and partly dashed, a grid says more than its squares.
    const broken = (one) => Boolean(one.path.dash?.length);
    if (rulings.some((one) => Math.abs(one.width - width) <= 0.05 && broken(one) !== broken(first))) return null;
    if (tiles.some((one) => one !== frame && broken(first) && Math.abs(one.width - width) <= 0.05)) return null;
    if (frame) used.add(frame.path);
    // A square of the grid drawn over again.
    const again = rulings.filter((one) => !used.has(one.path)), ruled = (one) => Math.abs(one.width - width) <= 0.05 && places[one.k].some((at) => Math.abs(at - one.at) <= 0.6);
    for (const [path, own] of Map.groupBy(again, (one) => one.path)) if (own.every(ruled)) used.add(path);
    return laid(places, used, width, first.n > 3 && first.gap > 0.2 ? [first.on, first.gap] : first.path.dash?.length ? [3, 3] : null, paths);
  }
  // Tiled: equal rectangles side by side that fill the whole.
  const sizes = new Set();
  for (const { box: one } of tiles) {
    const size = (one[2] - one[0]) + " " + (one[3] - one[1]);
    if (sizes.has(size)) continue;
    sizes.add(size);
    const same = tiles.filter(({ box }) => Math.abs(box[2] - box[0] - one[2] + one[0]) <= 0.4 && Math.abs(box[3] - box[1] - one[3] + one[1]) <= 0.4);
    if (same.length < 4) continue;
    const places = [0, 1].map((k) => spread(same.flatMap(({ box }) => [box[k], box[k + 2]])));
    if (places.every(step) && (places[0].length - 1) * (places[1].length - 1) === same.length) return laid(places, new Set(same.map(({ path }) => path)), same[0].width, null, paths);
  }
  // Dotted: small dots at every corner of the squares, and no lines.
  const dots = paths.filter((path) => path.bbox && Math.max(path.bbox[2] - path.bbox[0], path.bbox[3] - path.bbox[1]) <= 7 && path.segments.some(([op]) => op === "C") && !path.segments.some(([op]) => op === "L"));
  const middle = (path, k) => (path.bbox[k] + path.bbox[k + 2]) / 2, places = [0, 1].map((k) => spread(dots.map((path) => middle(path, k)))), [xs, ys] = places;
  if (dots.length >= 12 && places.every(step) && new Set(dots.map((path) => places.map((list, k) => list.findIndex((at) => Math.abs(at - middle(path, k)) <= 0.6)).join())).size === xs.length * ys.length) {
    const fill = dots.find((path) => path.paint !== "stroke"), [x0, , x1] = dots[0].bbox;
    return { ...laid(places, new Set(dots), dots.find((path) => path.paint !== "fill")?.lineWidth ?? 0, null, []), dots: (x1 - x0) / 2, painted: fill ?? null };
  }
  return null;
}

function laid(places, used, width, dash, paths) {
  const [xs, ys] = places, box = [xs[0], ys[0], xs.at(-1), ys.at(-1)], cell = [step(xs), step(ys)], [columns, rows] = [xs.length - 1, ys.length - 1];
  const at = (p) => [(p[0] - box[0]) / cell[0], (box[3] - p[1]) / cell[1]].map((v) => (Math.abs(v * 2 - Math.round(v * 2)) <= 0.1 ? Math.round(v * 2) / 2 : Math.round(v * 100) / 100));
  // Whole squares painted, one by one or several at once.
  const shaded = [], taken = new Set();
  let colour = null;
  for (const path of paths) if (path.paint !== "stroke" && !(path.color ?? []).every((v, i, all) => (all.length === 4 ? v < 0.01 : v > 0.99))) {
    const cells = subpaths(path).map((points) => rectangle(points)).map((own) => own && [[own[0], own[3]], [own[2], own[1]]].map(at));
    if (!cells.length || !cells.every((ends) => ends && ends.flat().every(Number.isInteger) && ends[0].every((v) => v >= 0) && ends[1][0] <= columns && ends[1][1] <= rows)) continue;
    for (const [[x0, y0], [x1, y1]] of cells) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (!taken.has(x + " " + y)) { taken.add(x + " " + y); shaded.push([x + 1, y + 1]); }
    colour ??= path;
    used.add(path);
  }
  shaded.sort((p, q) => p[1] - q[1] || p[0] - q[0]);
  return { box, columns, rows, cell, at, shaded, painted: colour, width, dash, used };
}
