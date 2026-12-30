// Shared drawing geometry and paint in page points. No reader dependencies.
import { transformPoint } from "./geometry.js";

// Readers are synchronous. Only comparisons inside the current reader spend
// its allowance; layout, capture and other figures never inherit that cost.
let budget;
export function withComparisonBudget(limit, read) {
  const previous = budget;
  const stop = { reason: "comparison_limit", limit };
  budget = { remaining: limit, stop };
  try {
    return read();
  } catch (error) {
    if (error !== stop) throw error;
    return { skipped: stop };
  } finally {
    budget = previous;
  }
}

export function spendComparisons(count, operation) {
  if (!budget) return;
  budget.remaining -= count;
  if (budget.remaining < 0) {
    budget.stop.operation = operation;
    throw budget.stop;
  }
}

export const r1 = (value) => Math.round(value * 10) / 10;
export const point = (p) => [r1(p[0]), r1(p[1])];
export function dist(a, b) {
  spendComparisons(1, "point_distance");
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}
export const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
export const centre = (b) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
// Long contours can exceed the engine's argument limit if spread into min/max.
export function boxOf(points) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of points) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y);
    x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
}
export function pointBox(p, b) {
  spendComparisons(1, "point_to_box");
  return Math.hypot(Math.max(b[0] - p[0], 0, p[0] - b[2]), Math.max(b[1] - p[1], 0, p[1] - b[3]));
}
export const boxBox = (a, b) => Math.hypot(Math.max(a[0] - b[2], 0, b[0] - a[2]), Math.max(a[1] - b[3], 0, b[1] - a[3]));
export function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return dist(p, [a[0] + t * dx, a[1] + t * dy]);
}
// 0 along x, 1 along y, null when oblique.
export const axisOf = (a, b) => (Math.abs(a[1] - b[1]) <= 0.6 ? 0 : Math.abs(a[0] - b[0]) <= 0.6 ? 1 : null);
// Corners of a closed outline: repeats and points along a straight side dropped.
export function corners(points) {
  const out = points.filter((p, i) => i === 0 || dist(p, points[i - 1]) > 0.3);
  if (out.length > 1 && dist(out[0], out.at(-1)) <= 0.5) out.pop();
  return out.filter((p, i) => {
    const a = out[(i + out.length - 1) % out.length], b = out[(i + 1) % out.length];
    return Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) > 0.3 * dist(a, b);
  });
}
// An open line without repeats and points along its straight pieces.
export function plain(points) {
  const out = points.filter((p, i) => i === 0 || dist(p, points[i - 1]) > 0.3);
  return out.filter((p, i) => i === 0 || i === out.length - 1 || segDist(p, out[i - 1], out[i + 1]) > 0.2);
}

export const minus = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
export const unit = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l]; };
export function inside(p, corners) {
  spendComparisons(corners.length, "polygon_edges");
  return corners.reduce((odd, [ax, ay], i) => {
    const [bx, by] = corners[(i + 1) % corners.length];
    return (ay > p[1]) !== (by > p[1]) && p[0] < (bx - ax) * (p[1] - ay) / (by - ay) + ax ? !odd : odd;
  }, false);
}
export const lineDist = (p, points) => { let least = Infinity; for (let i = 1; i < points.length; i++) least = Math.min(least, segDist(p, points[i - 1], points[i])); return least; };
export const lengthOf = (points) => points.slice(1).reduce((sum, p, i) => sum + dist(p, points[i]), 0);
export const facing = (v) => (Math.round(Math.atan2(-v[1], v[0]) * 180 / Math.PI) + 360) % 360;
export const straight = (points) => points.length > 1 && points.every((p) => segDist(p, points[0], points.at(-1)) <= 0.6);

// The two barbs and the tip of an open head, which a card in perspective skews; or null.
export const barbs = (points) => {
  const [a, b] = [points[0], points.at(-1)], tip = points.slice(1, -1).sort((p, q) => segDist(q, a, b) - segDist(p, a, b))[0];
  if (!tip || points.length > 9) return null;
  const [u, v] = [dist(a, tip), dist(b, tip)], fold = dot(unit(minus(a, tip)), unit(minus(b, tip)));
  return Math.min(u, v) >= 2 && Math.max(u, v) <= 2.2 * Math.min(u, v) && fold > -0.6 && fold < 0.95 && points.every((p) => Math.min(segDist(p, a, tip), segDist(p, b, tip)) <= 0.6) ? [a, tip, b] : null;
};
// How far a line runs from a box.
export const boxLine = (points, box) => { let least = Infinity; for (let i = 1; i < points.length; i++) for (let k = 0; k <= 12; k++) least = Math.min(least, pointBox([0, 1].map((n) => points[i - 1][n] + (points[i][n] - points[i - 1][n]) * k / 12), box)); return least; };

export const round = (value, places = 3) => Math.round(value * 10 ** places) / 10 ** places;
export const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// A one-ink Black separation's tint is an amount of ink: tint 1 is black
// (chart_series 10; read as white before).
export const blackInk = (path) => /^(?:DeviceN|Separation)\(.*\bBlack\)$/.test(path.colorSpace ?? "") && (path.color ?? []).length === 1;

// Paper-coloured fills (label masks behind tick numbers) are not ink.
export function white(path) {
  const color = path.color ?? [];
  if (path.colorSpace === "DeviceCMYK" || blackInk(path)) return color.length === (blackInk(path) ? 1 : 4) && color.every((v) => v <= 0.02);
  return color.length > 0 && color.every((v) => v >= 0.98);
}

// Black ink as a page shows it: a tint of 80% is no near-black but a dark grey
// (chart_series 30; ink amounts, a tenth apart, as sRGB greys).
const GREYS = [255, 230, 210, 189, 169, 149, 130, 109, 88, 65, 0];
const inked = (k) => { const at = Math.max(0, Math.min(1, k)) * 10, i = Math.min(9, Math.floor(at)); return (GREYS[i] + (GREYS[i + 1] - GREYS[i]) * (at - i)) / 255; };

// A fill's printed paint as #rrggbb.
export function paintColour(path) {
  const c = path.color ?? [];
  if (path.colorSpace === "DeviceCMYK" && c.length === 4 && c[0] === 0 && c[1] === 0 && c[2] === 0) return "#" + Math.round(inked(c[3]) * 255).toString(16).padStart(2, "0").repeat(3);
  const rgb = path.colorSpace === "DeviceCMYK" && c.length === 4 ? [0, 1, 2].map((i) => (1 - c[i]) * (1 - c[3]))
    : blackInk(path) ? [inked(c[0]), inked(c[0]), inked(c[0])] : c.length === 3 ? c : c.length === 1 ? [c[0], c[0], c[0]] : null;
  return rgb && "#" + rgb.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0")).join("");
}

// The grey a path is printed in, where it is plainly paler than black ink, else null.
export function paleInk(path) {
  const colour = paintColour(path), level = colour && parseInt(colour.slice(1, 3), 16);
  return colour && colour === "#" + colour.slice(1, 3).repeat(3) && level >= 0x50 && level <= 0xf0 ? colour : null;
}

// A path with its pen (line width and dash pattern) in page points: a path
// drawn under a scaling matrix gives them in its own units (a 1 pt line as
// 33.4 under a matrix of 0.03; chart_series 13, drawn 33 pt wide before).
export function penInPoints(path) {
  const [a, b, c, d] = path.matrix ?? [1, 0, 0, 1], k = path.pen ? 1 : Math.sqrt(Math.abs(a * d - b * c)) || 1;
  return Math.abs(k - 1) < 1e-3 || !path.lineWidth ? path
    : { ...path, pen: true, lineWidth: round(path.lineWidth * k), ...(path.dash ? { dash: path.dash.map((v) => v * k) } : {}) };
}

// A path's cubic Béziers in page points: [p0, p1, p2, p3] each.
export function bezierSegments(path) {
  const out = [], at = (values) => transformPoint(values, path.matrix);
  let current = null;
  for (const [op, ...values] of path.segments ?? []) {
    if (op === "M" || op === "L") current = at(values);
    else if (op === "C" && current) {
      const [p1, p2, p3] = [values.slice(0, 2), values.slice(2, 4), values.slice(4, 6)].map(at);
      out.push([current, p1, p2, p3]);
      current = p3;
    }
  }
  return out;
}

// Page-point subpaths of a path: each a list of points, Béziers sampled
// evenly, each turning point in y (a crest's true height) taking the place of
// the nearest inner sample.
export function* traceSubpaths(path, least = 2) {
  let current = null;
  const at = (values) => transformPoint(values, path.matrix);
  for (const [op, ...values] of path.segments) {
    if (op === "M") {
      if (current?.length > 1) yield current;
      current = [at(values)];
    } else if (op === "L" && current) current.push(at(values));
    else if (op === "C" && current) {
      current.curved = true;
      const p0 = current.at(-1), [p1, p2, p3] = [values.slice(0, 2), values.slice(2, 4), values.slice(4, 6)].map(at);
      const steps = Math.max(least, Math.min(16, Math.ceil(distance(p0, p3) / 4)));
      // dy/dt = 0: (a − 2b + c)t² + 2(b − a)t + a, from the control steps in y.
      const [a, b, c] = [p1[1] - p0[1], p2[1] - p1[1], p3[1] - p2[1]], qa = a - 2 * b + c, qb = 2 * (b - a);
      const roots = Math.abs(qa) > 1e-9 ? ((d) => d < 0 ? [] : [-1, 1].map((sign) => (-qb + sign * Math.sqrt(d)) / (2 * qa)))(qb * qb - 4 * qa * a)
        : Math.abs(qb) > 1e-9 ? [-a / qb] : [];
      const ts = [...Array(steps).keys()].map((k) => (k + 1) / steps);
      for (const t of roots) if (t > 0 && t < 1) ts[Math.min(Math.max(Math.round(t * steps), 1), steps - 1) - 1] = t;
      for (const t of ts) {
        const s = 1 - t;
        current.push([0, 1].map((i) => s ** 3 * p0[i] + 3 * s * s * t * p1[i] + 3 * s * t * t * p2[i] + t ** 3 * p3[i]));
      }
    } else if (op === "Z" && current && current.length > 1) {
      current.push(current[0]);
      current.closed = true;
    }
  }
  if (current?.length > 1) yield current;
}

// The synchronous reader chain can reuse samples without keeping a page's
// entire point cloud. The original path (including its cubic controls) stays
// intact; different sampling resolutions have separate entries.
const TRACE_CACHE_POINTS = 8192;
let traceCache;

export function withDrawingTraceCache(read) {
  const previous = traceCache;
  traceCache = { paths: new Map(), remaining: TRACE_CACHE_POINTS };
  try {
    return read();
  } finally {
    traceCache = previous;
  }
}

function copySubpaths(parts) {
  return parts.map((points) => {
    const copy = points.map((point) => point.slice());
    if (points.curved) copy.curved = true;
    if (points.closed) {
      copy.closed = true;
      // Closing commands reuse the first point, including inside a subpath.
      points.forEach((point, i) => { if (point === points[0]) copy[i] = copy[0]; });
    }
    return copy;
  });
}

export function subpaths(path, least = 2) {
  if (!traceCache) return Array.from(traceSubpaths(path, least));
  const cached = traceCache.paths.get(path)?.get(least);
  if (cached) return copySubpaths(cached);
  const parts = Array.from(traceSubpaths(path, least));
  // Charge even empty entries so many tiny paths cannot grow the cache
  // without bound. Oversize traces are usable, just not retained.
  const cost = 1 + parts.reduce((count, points) => count + points.length, 0);
  if (cost <= traceCache.remaining) {
    if (!traceCache.paths.has(path)) traceCache.paths.set(path, new Map());
    traceCache.paths.get(path).set(least, copySubpaths(parts));
    traceCache.remaining -= cost;
  }
  return parts;
}
