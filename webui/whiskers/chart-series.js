// Plotted series of a written chart (schema/native-formats.md §5 chart): point
// markers (crosses, plus signs, circles, dots, squares, triangles) and drawn lines or curves inside
// the plot area, read into data coordinates through the axes that
// chart-axes.js found. Pure: geometry in, series out. Precision over recall:
// an empty grid stays empty, and marks that cannot be read safely become an
// `unrepresented` note on the chart, never a guess.
import { transformPoint } from "./geometry.js";
import { markedIn, patternIn } from "./bar-patterns.js";
import { boxPlots, placeBeside, sideArrow, sideSpan, arrowShape, barOutline, mixedSegments, titleLike } from "./chart-axes.js";
import { bestRead } from "./dash-stitch.js";

// Fewer markers of one style than this are not a series (a marked point "P").
const MIN_MARKERS = 3;
// A label that may name a point: a letter, then up to two letters, digits or primes ("X", "P1", "A′").
const KEY_TITLE = /^key\s*:?$/i;
// A point's name with its coordinates ("P(x, y)").
const PLACE = /^\p{Lu}\s?\([^()]+,[^()]+\)$/u;
const POINT_LABEL = /^\p{L}[\p{L}\p{N}′']{0,2}$/u;
// More open lines than this inside one plot is hatching or construction.
const MAX_LINES = 6;
const MARKER = { min: 2, max: 10, dot: 12 };
// A curve's own equation as its name ("y = f(x)", "g(x) = …").
export const CURVE_EQUATION = /^(?:\d?y|[a-z]\s*\(\s*x\s*\))\s*=\s*\S/;
// A letter or a digit as a line's name ("L", "L₁", "2").
const LINE_LETTER = /^(?:\p{L}[\p{N}′']{0,2}|\d)$/u;
const ANGLE = /^\d+(?:\.\d+)?\s?°$/;
const MARKER_GLYPHS = /^[×✕✗+•●○∘]$/u;

const boxOfAll = (boxes) => [0, 1].map((k) => Math.min(...boxes.map((box) => box[k]))).concat([2, 3].map((k) => Math.max(...boxes.map((box) => box[k]))));
const round = (value, places = 3) => Math.round(value * 10 ** places) / 10 ** places;
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// A one-ink Black separation's tint is an amount of ink: tint 1 is black
// (chart_series 10; read as white before).
const blackInk = (path) => /^(?:DeviceN|Separation)\(.*\bBlack\)$/.test(path.colorSpace ?? "") && (path.color ?? []).length === 1;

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
export function subpaths(path, least = 2) {
  const out = [];
  let current = null;
  const at = (values) => transformPoint(values, path.matrix);
  for (const [op, ...values] of path.segments) {
    if (op === "M") out.push((current = [at(values)]));
    else if (op === "L" && current) current.push(at(values));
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
  return out.filter((points) => points.length > 1);
}

// The printed pieces of a curve read as these points, in order from its first to its
// last: [x, y] where it starts and for each straight piece, a Bézier as [its two
// control points, its end] (six numbers). Null unless they are the same curve: every
// point lies on the pieces and the pieces nowhere leave the points.
const MOST_PIECES = 80;
function printedPieces(points, paths, dashed) {
  const all = [...paths].flatMap((path) => mixedSegments(path)).filter(([a, b]) => distance(a, b) > 0.01);
  if (!all.some(([, , controls]) => controls) || all.length > 4 * MOST_PIECES) return null;
  const left = new Set(all), out = [points[0]], track = [points[0]], last = points.at(-1);
  // How far along the points a place is, and how far off them.
  const along = (p, from) => {
    let best = { off: Infinity, i: from };
    for (let i = Math.max(1, from); i < points.length && i <= from + 40; i++) { // (A bend stands off the chord between two points far apart.)
      const off = Math.max(0, offSegment(p, points[i - 1], points[i]) - 0.15 * distance(points[i - 1], points[i])); if (off < best.off - 0.05) best = { off, i }; }
    return best;
  };
  for (let at = points[0], i = 1; out.length <= MOST_PIECES;) {
    let next = null;
    for (const piece of left) for (const [a, b, controls] of [piece, [piece[1], piece[0], piece[2] && [piece[2][1], piece[2][0]]]]) {
      // (A dashed curve's end dashes stand a gap away.)
      if (distance(a, at) > (dashed ? 6 : 0.6)) continue;
      const steps = Math.max(4, Math.min(60, Math.ceil(distance(a, b) / 3)));
      const way = controls ? Array.from({ length: steps }, (_, k) => { const t = (k + 1) / steps, s = 1 - t; return [0, 1].map((n) => s ** 3 * a[n] + 3 * s * s * t * controls[0][n] + 3 * s * t * t * controls[1][n] + t ** 3 * b[n]); }) : [b];
      let k = i, off = 0;
      for (const p of way) { const found = along(p, k); off = Math.max(off, found.off); k = found.i; }
      if (off <= 0.7 && (!next || off < next.off)) next = { piece, a, b, controls, way, off, i: k };
    }
    if (!next) break;
    left.delete(next.piece);
    if (distance(next.a, at) > 0.6) out.push(next.a), track.push(next.a);
    out.push(next.controls ? [...next.controls[0], ...next.controls[1], ...next.b] : next.b);
    track.push(...next.way);
    at = next.b; i = next.i;
    if (distance(at, last) <= 0.6 && i >= points.length - 1) break;
  }
  if (distance(track.at(-1), last) > 0.6 || out.length > MOST_PIECES || !out.some(({ length }) => length === 6)) return null;
  if (points.some((p) => !track.some((q, i) => i && offSegment(p, track[i - 1], q) <= 0.5))) return null;
  return out.map((piece) => piece.map((v) => round(v, 2)));
}

// A path whose Béziers all run straight, as the lines they draw. Among three or
// more long straight pieces one may bow a little, as drawn by hand.
function unbent(path) {
  if (!path.segments.some(([op]) => op === "C")) return path;
  let last = null;
  const straight = path.segments.filter(([op, ...v], i) => op === "L" && distance(path.segments[i - 1].slice(-2), v) >= 20).length >= 3;
  const segments = path.segments.map(([op, ...v]) => {
    const from = last;
    if (op !== "Z") last = v.slice(-2);
    return op === "C" && from && [v.slice(0, 2), v.slice(2, 4)].every((p) => offSegment(p, from, last) <= (straight ? Math.max(0.1, 0.025 * distance(from, last)) : 0.1)) ? ["L", ...last] : [op, ...v];
  });
  return segments.some(([op]) => op === "C") ? path : { ...path, segments };
}

// A bar's outline drawn in one stroke with short tick marks: each by itself.
function apart(path) {
  if (path.paint !== "stroke" || path.dash?.length || !path.segments || path.segments.filter(([op]) => op === "M").length < 2) return [path];
  const pieces = [];
  for (const segment of path.segments) {
    if (segment[0] === "M") pieces.push([]);
    pieces.at(-1)?.push(segment);
  }
  const alone = pieces.map((segments) => {
    const points = subpaths({ ...path, segments }).flat(), xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
    return points.length ? { ...path, segments, bbox: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] } : null;
  });
  if (!alone.every(Boolean)) return [path];
  // So are several bars' outlines drawn in one stroke (chart_series 38).
  if (alone.length <= 40 && alone.every((piece) => barOutline(piece))) return alone;
  const bars = alone.filter((path) => barOutline(path)), marks = alone.filter((piece) => !bars.includes(piece));
  return (bars.length === 1 || (bars.length > 1 && alone.length <= 40)) && marks.every(({ segments, bbox: [a, b, c, d] }) => segments.length === 2 && (bars.length > 1 || c - a + d - b <= 10)) ? alone : [path];
}

// A run of short collinear dashes: three or more straight pieces, each at
// most 6 pt, on one line, with gaps of 0.5 to 4 pt between neighbours
// (pieces that touch are one line drawn in parts).
export function dashRun(parts) {
  if (parts.length < 3 || parts.some((points) => points.length !== 2 || distance(...points) > 6 || distance(...points) < 0.2)) return false;
  const [a, b] = [parts[0][0], parts.at(-1)[1]], length = distance(a, b);
  if (length < 1) return false;
  const off = (p) => Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / length,
    along = (p) => ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / length;
  if (parts.flat().some((p) => off(p) > 0.3)) return false;
  const spans = parts.map((points) => points.map(along).sort((p, q) => p - q)).sort((p, q) => p[0] - q[0]);
  return spans.every((span, i) => !i || (span[0] - spans[i - 1][1] >= 0.5 && span[0] - spans[i - 1][1] < 4));
}

// A curve stroked with a dash pattern (a plotted series told apart by its
// line style, chart_series 11): one subpath with Béziers that bends (a point
// over 1 pt off its chord), dashed in a regular pattern whose period is at
// most DASH_PERIOD line widths. Reading-off and construction lines and dashed
// gridlines are straight, so they never pass; a pattern longer than that is
// a sparse dash-dot or a broken line, not a plotting style.
// Series line styles seen: dashes 3.0/2.0 and 11.7/2.9 at 1 pt (periods 5 and
// 14.7 widths), dots 0/2.0 at 1.25 pt (1.6); 20 widths leaves room for a
// longer dash (chart_series 12; 11 allowed 12 widths).
const DASH_PERIOD = 20;
function dashedCurve(path) {
  const dash = path.dash ?? [], width = path.lineWidth || 1;
  if (!dash.length || dash.some((d) => !(d >= 0)) || !(dashPeriod(path) > 0) || dashPeriod(path) > DASH_PERIOD * width) return false;
  const parts = subpaths(path);
  // Or a line of several straight pieces, each further right than the last (chart_series 29).
  const across = (points) => (points.length >= 4 || (points.length === 3 && points.slice(1).every((p, i) => Math.min(Math.abs(p[0] - points[i][0]), Math.abs(p[1] - points[i][1])) > 1))) && points.every((p, i) => !i || (p[0] - points[i - 1][0]) * (points.at(-1)[0] - points[0][0]) > (points.length >= 8 ? -1e-6 : 0));
  if (parts.length !== 1 || !(path.segments.some(([op]) => op === "C") || across(parts[0]))) return false;
  const points = parts[0], [a, b] = [points[0], points.at(-1)], length = distance(a, b);
  return length >= 1 && points.some((p) => Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / length > 1);
}

// A straight line stroked with a regular dash pattern (chart_series 12):
// one straight subpath at least 20 pt long, neither level nor upright (over
// 5° off both axes: reading-off lines, perpendiculars and gridlines are
// axis-parallel), period at most DASH_PERIOD line widths. "dotted" when every dash is
// no longer than the line is wide (round dots: a zero dash with round caps),
// else "dashed"; null when it is none of these. It is only a candidate: a
// series needs the cues in chartSeries step 3.
function straightDashed(path) {
  const dash = path.dash ?? [], width = path.lineWidth || 1;
  if (!dash.length || dash.some((d) => !(d >= 0)) || !(dashPeriod(path) > 0) || dashPeriod(path) > DASH_PERIOD * width) return null;
  const parts = subpaths(path);
  if (parts.length !== 1 || path.segments.some(([op]) => op === "C")) return null;
  const points = parts[0], [a, b] = [points[0], points.at(-1)], length = distance(a, b);
  if (length < 20 || points.some((p) => Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / length > 0.3)) return null;
  const angle = Math.atan2(Math.abs(b[1] - a[1]), Math.abs(b[0] - a[0])) * (180 / Math.PI);
  if (angle < 5 || angle > 85) return null;
  const on = dash.length % 2 ? dash : dash.filter((_, i) => i % 2 === 0);
  return on.every((d) => d <= width) ? "dotted" : "dashed";
}

// Round dots, as a zero dash with round caps.
const roundDots = (path) => path.dash?.length === 2 && path.dash[0] === 0;

// The length of a stroke's dash pattern (an odd list repeats once more).
function dashPeriod(path) {
  const dash = path.dash ?? [];
  return dash.reduce((a, b) => a + b, 0) * (dash.length % 2 ? 2 : 1);
}

const dashOf = (chain) => chain.dash ?? [...chain.paths].find((path) => path.dash?.length)?.dash;
// Two strokes dashed alike.
export const kin = (a, b) => (!a?.length && !b?.length) || (a?.length === b?.length && a.every((v, i) => Math.abs(v - b[i]) <= Math.max(0.4, 0.2 * Math.max(v, b[i]))));

// Bent lines drawn dash by dash (chart_series 38): strokes of one width made of
// short pieces, each piece starting a small gap past the end of the last, in
// one path or in several that carry each other on. least: the shortest line.
function drawnDashes(paths, inside, least) {
  const items = [];
  for (const path of paths) {
    const parts = subpaths(path);
    if (!parts.length || parts.some((points) => points.closed || points.length > 6 || distance(points[0], points.at(-1)) > 12 || !points.every((p) => inside(p)))) continue;
    // A new line starts where the pen moves on by more than a gap.
    const runs = [];
    for (const points of parts) {
      const last = runs.at(-1)?.at(-1).at(-1);
      if (last && distance(last, points[0]) <= 5) runs.at(-1).push(points);
      else runs.push([points]);
    }
    if (runs.length === 1) items.push({ path, run: runs[0] });
  }
  const found = [], used = new Set(), ends = (run) => [run[0][0], run.at(-1).at(-1)];
  for (const seed of [...items].sort((p, q) => q.run.length - p.run.length)) {
    if (used.has(seed) || seed.run.length < 5) continue;
    let run = seed.run;
    // The next piece is the one about a gap away, not the nearest: at a sharp
    // peak the far side stands nearer than the tip between them (chart_series 45).
    const own = [seed], apart = run.slice(1).map((points, i) => distance(run[i].at(-1), points[0])).sort((p, q) => p - q), gap = apart[Math.floor(apart.length / 2)];
    for (let next = true; next;) {
      next = null;
      const [head, tail] = ends(run);
      for (const item of items) {
        if (used.has(item) || own.includes(item) || Math.abs(item.path.lineWidth - seed.path.lineWidth) > 0.02) continue;
        const [a, b] = ends(item.run), flipped = [...item.run].reverse().map((points) => [...points].reverse());
        for (const [off, join] of [[distance(tail, a), () => [...run, ...item.run]], [distance(tail, b), () => [...run, ...flipped]],
          [distance(head, b), () => [...item.run, ...run]], [distance(head, a), () => [...flipped, ...run]]])
          if (off <= 4 && !(next?.off <= Math.abs(off - gap))) next = { off: Math.abs(off - gap), join, item };
      }
      if (next) run = next.join(), own.push(next.item);
    }
    const gaps = run.slice(1).map((points, i) => distance(run[i].at(-1), points[0])).sort((p, q) => p - q), middle = gaps[Math.floor(gaps.length / 2)];
    const long = run.map((points) => distance(points[0], points.at(-1))).sort((p, q) => p - q)[Math.floor(run.length / 2)];
    // Evenly spaced, and always on across the plot one way.
    if (!(middle >= 0.5) || gaps.at(-1) > 2.5 * middle + 0.5) continue;
    let points = run.flat();
    if (points[0][0] > points.at(-1)[0]) points = points.reverse();
    if (points.some((p, i) => i && p[0] < points[i - 1][0] - 0.1)) continue;
    const length = points.slice(1).reduce((sum, p, i) => sum + distance(p, points[i]), 0);
    if (length < least || points.every((p) => offSegment(p, points[0], points.at(-1)) <= 0.5)) continue;
    // Only its bends are kept.
    points = bendsOf(points, 0.12);
    own.forEach((item) => used.add(item));
    found.push({ points, paths: own.map(({ path }) => path), dash: [round(long, 2), round(middle, 2)] });
  }
  return found;
}

// The points of a line that keep every other within `off` of it.
function bendsOf(points, off) {
  if (points.length < 3) return points;
  const far = points.map((p, i) => (i && i < points.length - 1 ? offSegment(p, points[0], points.at(-1)) : 0)), most = Math.max(...far), at = far.indexOf(most);
  return most <= off ? [points[0], points.at(-1)] : [...bendsOf(points.slice(0, at + 1), off).slice(0, -1), ...bendsOf(points.slice(at), off)];
}

// Caps of dashed strokes: every piece straight, at most 3 pt, on the line of
// a dashed stroke's piece and within 3 pt beyond one of its ends.
function dashCaps(parts, dashed) {
  return parts.length > 0 && parts.every((points) => points.length === 2 && distance(...points) <= 3 &&
    dashed.some(([a, b]) => {
      const length = distance(a, b);
      if (length < 1) return false;
      const off = (p) => Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / length,
        along = (p) => ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / length;
      if (points.some((p) => off(p) > 0.3)) return false;
      const [lo, hi] = points.map(along).sort((p, q) => p - q);
      return (lo >= length - 0.1 && lo - length <= 3) || (hi <= 0.1 && -hi <= 3);
    }));
}

// A small closed round path: one subpath with Béziers, about as wide as high,
// every point of it on the ellipse of its box (a letter's outline has curves
// too, chart_series 17).
export function roundPath(path, parts) {
  const [bx0, by0, bx1, by1] = path.bbox, w = bx1 - bx0, h = by1 - by0, size = Math.max(w, h);
  return parts.length === 1 && path.segments.some(([op]) => op === "C") && Math.abs(w - h) <= 0.25 * size &&
    (parts[0].closed || distance(parts[0][0], parts[0].at(-1)) <= 0.5) &&
    parts[0].every(([x, y]) => Math.abs(Math.hypot((2 * x - bx0 - bx1) / w, (2 * y - by0 - by1) / h) - 1) <= 0.15);
}

// A cross or plus printed as a filled outline, such as the letter "x" or "×"
// turned into a shape (chart_series 17): ink at the middle and along four arms,
// none between them. Its style and the thickness of its arms, or null.
function outlinedCross(path, parts) {
  const [bx0, by0, bx1, by1] = path.bbox, w = bx1 - bx0, h = by1 - by0;
  if (path.paint === "stroke" || parts.length !== 1 || parts[0].length < 9 || Math.abs(w - h) > 0.25 * Math.max(w, h)) return null;
  const points = parts[0], next = (i) => points[(i + 1) % points.length];
  const inked = ([u, v]) => {
    const x = bx0 + u * w, y = by0 + v * h;
    return points.reduce((odd, a, i) => {
      const b = next(i);
      return a[1] > y !== b[1] > y && x < a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]) ? !odd : odd;
    }, false);
  };
  const between = [[0.5, 0.12], [0.88, 0.5], [0.5, 0.88], [0.12, 0.5]], corners = [[0.12, 0.12], [0.88, 0.12], [0.12, 0.88], [0.88, 0.88]];
  const diagonal = [[0.28, 0.25], [0.72, 0.25], [0.28, 0.75], [0.72, 0.75]];
  const style = !inked([0.5, 0.5]) ? null : diagonal.every(inked) && !between.some(inked) ? "cross"
    : between.every(inked) && !corners.some(inked) ? "plus" : null;
  const area = Math.abs(points.reduce((sum, a, i) => sum + a[0] * next(i)[1] - next(i)[0] * a[1], 0)) / 2;
  return style && { style, width: area / (style === "cross" ? 2 * Math.hypot(w, h) : w + h) };
}

// An upright triangle marker: one closed straight-sided subpath of three
// corners, two level at the bottom of its box, the apex at the top over the
// middle (within 0.5 pt), about as wide as high.
function upTriangle(path, parts) {
  if (parts.length !== 1 || path.segments.some(([op]) => !["M", "L", "Z"].includes(op))) return false;
  const points = [...parts[0]];
  while (points.length > 1 && distance(points[0], points.at(-1)) <= 0.5) points.pop();
  if (points.length !== 3 || !(parts[0].closed || distance(parts[0][0], parts[0].at(-1)) <= 0.5)) return false;
  const [bx0, by0, bx1, by1] = path.bbox, w = bx1 - bx0, h = by1 - by0;
  if (Math.abs(w - h) > 0.25 * Math.max(w, h)) return false;
  const base = points.filter((p) => Math.abs(p[1] - by1) <= 0.5), apex = points.filter((p) => Math.abs(p[1] - by0) <= 0.5);
  return base.length === 2 && apex.length === 1 && Math.abs(apex[0][0] - (bx0 + bx1) / 2) <= 0.5;
}

// A diamond marker: one closed straight-sided subpath of four corners, one at
// the middle of each side of its box (within 0.3 pt), about as wide as high.
function diamond(path, parts) {
  if (parts.length !== 1 || path.segments.some(([op]) => !["M", "L", "Z"].includes(op))) return false;
  const points = [...parts[0]], [bx0, by0, bx1, by1] = path.bbox, w = bx1 - bx0, h = by1 - by0, mid = [(bx0 + bx1) / 2, (by0 + by1) / 2];
  while (points.length > 1 && distance(points[0], points.at(-1)) <= 0.3) points.pop();
  return points.length === 4 && points.length < parts[0].length && Math.abs(w - h) <= 0.15 * Math.max(w, h) &&
    [[mid[0], by0], [bx1, mid[1]], [mid[0], by1], [bx0, mid[1]]].every((side) => points.some((p) => distance(p, side) <= 0.3));
}

// A triangle's outline drawn as a fill with a triangular hole: the box of the
// line along its middle and its thickness, or null.
function ringTriangle(path, parts) {
  if (path.paint === "stroke" || parts.length !== 2) return null;
  const boxes = parts.map((points) => [0, 1].flatMap((end) => [0, 1].map((k) => Math[end ? "max" : "min"](...points.map((p) => p[k])))));
  const [outer, inner] = boxes[0][2] - boxes[0][0] > boxes[1][2] - boxes[1][0] ? boxes : [...boxes].reverse();
  if (!parts.every((points, i) => upTriangle({ bbox: boxes[i], segments: path.segments }, [points])) ||
    !(outer[0] < inner[0] && outer[1] < inner[1] && inner[2] < outer[2] && inner[3] < outer[3]) ||
    Math.abs(outer[0] + outer[2] - inner[0] - inner[2]) > 0.5) return null;
  return { box: outer.map((v, i) => (v + inner[i]) / 2), width: round(outer[3] - inner[3]) };
}

// Where a straight segment crosses a line of points.
export function crossings([a, b], points) {
  return points.slice(1).flatMap((q, i) => {
    const p = points[i], [ux, uy] = [b[0] - a[0], b[1] - a[1]], [vx, vy] = [q[0] - p[0], q[1] - p[1]], d = ux * vy - uy * vx;
    if (Math.abs(d) < 1e-9) return [];
    const t = ((p[0] - a[0]) * vy - (p[1] - a[1]) * vx) / d, s = ((p[0] - a[0]) * uy - (p[1] - a[1]) * ux) / d;
    return t >= 0 && t <= 1 && s >= 0 && s <= 1 ? [[a[0] + t * ux, a[1] + t * uy]] : [];
  });
}
// Distance from a point to a segment.
export function offSegment(p, a, b) {
  const [ux, uy] = [b[0] - a[0], b[1] - a[1]], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ux + (p[1] - a[1]) * uy) / (ux * ux + uy * uy || 1)));
  return distance(p, [a[0] + t * ux, a[1] + t * uy]);
}

// Data value at a page position along one axis, from its printed ticks.
export function scale(axis, positions) {
  const ticks = (axis.ticks ?? []).map((tick, i) => [positions?.[i], tick.value])
    .filter(([pos, value]) => Number.isFinite(pos) && Number.isFinite(value));
  if (ticks.length < 2) return null;
  const [p0, v0] = ticks[0], [p1, v1] = ticks.at(-1);
  if (Math.abs(p1 - p0) < 1) return null;
  if (axis.scale === "log") {
    if (!(v0 > 0 && v1 > 0)) return null;
    const [u0, u1] = [Math.log10(v0), Math.log10(v1)];
    return { at: (pos) => 10 ** (u0 + ((pos - p0) * (u1 - u0)) / (p1 - p0)), log: true };
  }
  // A tenth of the finest gridline step: plotted vectors are exact, but no
  // finer than a reader could tell apart on the printed grid.
  // A tenth that is not 1, 2 or 5 times a power of ten (a step of 4 gives
  // 0.4) cannot hold every printed value (15 lies between 14.8 and 15.2), so
  // that power of ten is used instead.
  const tenth = (axis.minor ?? axis.major ?? Math.abs(v1 - v0) / 10) / 10,
    power = 10 ** Math.floor(Math.log10(tenth) + 1e-9),
    resolution = [1, 2, 5].some((m) => Math.abs(tenth / power - m) < 1e-6) ? tenth : power;
  return { at: (pos) => v0 + ((pos - p0) * (v1 - v0)) / (p1 - p0), resolution };
}
// Category position at a page position along a categorical axis (chart_series
// 9): 0 at the first category's printed centre, 1 at the next, straight
// between neighbours and extrapolated by the end step; two decimals.
function categoryScale(positions) {
  const n = positions?.length ?? 0, dir = n >= 2 ? Math.sign(positions[n - 1] - positions[0]) : 0;
  if (!dir) return null;
  return (pos) => {
    let i = 0;
    while (i < n - 2 && (pos - positions[i + 1]) * dir > 0) i++;
    return round(i + (pos - positions[i]) / (positions[i + 1] - positions[i]), 2);
  };
}
export function snap(value, { resolution, log }) {
  if (log) return Number(value.toPrecision(3));
  const places = Math.max(0, Math.ceil(-Math.log10(resolution) - 1e-9));
  return Number((Math.round(value / resolution) * resolution).toFixed(places));
}

// Vertical error bars on plotted markers (chart_series 6): an upright stroke
// at a marker's x (within 0.5 pt) whose span holds the marker's centre,
// capped at each end by one horizontal stroke centred on it (within 0.5 pt of
// the end), both caps of one length (within 0.5 pt, at most 12 pt); or a half
// bar, one end inside the marker (within its radius of the centre) and
// uncapped, the other capped. A bar is kept only when exactly one marker lies
// on it and every stroke of its paths belongs to a kept bar; strokes printed
// twice over count once. A bar's top is a marker 1.5 pt high at the middle of
// the top (chart_series 7). A horizontal bar's end is a `flat` marker: its
// error bar is the same turned a quarter, level strokes through it with
// upright caps, and a cap may be a thin filled rectangle (chart_series 10).
// Uncapped bars and level strokes through
// plotted points stay unread. Returns the bar of each marker (`ends`: the
// capped ends' page position along the bar, `cap`: the cap length, `width`)
// and the paths used.
function errorBars(markers, candidates) {
  const segments = [];
  for (const path of candidates) {
    // A cap may be printed as a thin filled rectangle (chart_series 10).
    const rule = thinRule(path);
    if (rule) {
      segments.push(rule);
      continue;
    }
    const parts = subpaths(path);
    if (path.paint !== "stroke" || path.dash?.length || !parts.length || !parts.every((points) => points.length === 2)) continue;
    for (const [a, b] of parts) {
      const upright = Math.abs(a[0] - b[0]) <= 0.3, level = Math.abs(a[1] - b[1]) <= 0.3, length = distance(a, b);
      if (length < 0.1) segments.push({ path, point: true, x: a[0], y: a[1] });
      else if (length >= 1 && (upright || level)) segments.push({ path, upright, length, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2,
        lo: upright ? Math.min(a[1], b[1]) : Math.min(a[0], b[0]), hi: upright ? Math.max(a[1], b[1]) : Math.max(a[0], b[0]) });
      else segments.push({ path, other: true });
    }
  }
  const same = (s, t) => s.upright === t.upright && Math.abs(s.x - t.x) <= 0.1 && Math.abs(s.y - t.y) <= 0.1 &&
    Math.abs(s.lo - t.lo) <= 0.1 && Math.abs(s.hi - t.hi) <= 0.1 && s.path.lineWidth === t.path.lineWidth;
  // Strokes printed twice over are one stroke.
  const groups = [];
  for (const s of segments.filter((s) => !s.other && !s.point)) {
    const group = groups.find((g) => same(g[0], s));
    if (group) group.push(s);
    else groups.push([s]);
  }
  let bars = [];
  for (const bar of groups.filter((g) => !g[0].filled)) {
    // Upright bars on markers; level ones on flat markers (horizontal bar ends).
    const up = bar[0].upright, { lo, hi } = bar[0], at = up ? bar[0].x : bar[0].y;
    const across = (c) => (up ? c[0] : c[1]), along = (c) => (up ? c[1] : c[0]);
    // Through the marker's centre, or a half bar from inside the marker (one end within its radius).
    const inner = (m) => [lo, hi].findIndex((end) => Math.abs(end - along(m.centre)) <= m.size / 2);
    const on = markers.filter((m) => !m.flat === up && Math.abs(across(m.centre) - at) <= 0.5 &&
      ((lo < along(m.centre) && along(m.centre) < hi) || inner(m) >= 0));
    if (on.length !== 1) continue;
    const tolerance = Math.max(0.5, bar[0].path.lineWidth);
    const caps = [lo, hi].map((end) => groups.filter((g) => g[0].upright !== up && g[0].length <= 12 &&
      Math.abs(across([g[0].x, g[0].y]) - at) <= 0.5 && Math.abs(along([g[0].x, g[0].y]) - end) <= tolerance));
    // With a cap on both ends the bar is whole, however short (chart_series 14).
    const half = caps.every((found) => found.length === 1) ? -1 : inner(on[0]), capped = caps.filter((found, i) => i !== half);
    if (capped.some((found) => found.length !== 1) || (half >= 0 && caps[half].length) ||
      Math.abs(capped[0][0][0].length - capped.at(-1)[0][0].length) > 0.5) continue;
    bars.push({ marker: on[0], groups: [bar, ...capped.map((found) => found[0])], ends: capped.map((found) => along([found[0][0].x, found[0][0].y])),
      cap: Math.max(...capped.map((found) => found[0][0].length)), width: bar[0].path.lineWidth });
  }
  // A bar of no length (chart_series 14): both caps printed over each other
  // on a point stroke, inside one marker. Its range is that one value.
  for (const dot of segments.filter((s) => s.point)) {
    const caps = groups.filter((g) => g.length === 2 && !g[0].upright && g[0].length <= 12 && distance([g[0].x, g[0].y], [dot.x, dot.y]) <= 0.5);
    const on = markers.filter((m) => !m.flat && Math.abs(m.centre[0] - dot.x) <= 0.5 && Math.abs(m.centre[1] - dot.y) <= m.size / 2);
    if (caps.length === 1 && on.length === 1)
      bars.push({ marker: on[0], groups: [[dot], caps[0]], ends: [dot.y, dot.y], cap: caps[0][0].length, width: dot.path.lineWidth });
  }
  // One bar per marker, one owner per stroke, and no path left half read.
  for (let changed = true; changed;) {
    const owners = new Map();
    for (const bar of bars) for (const group of bar.groups) owners.set(group, (owners.get(group) ?? 0) + 1);
    const used = new Set(bars.flatMap((bar) => bar.groups.flat()));
    const kept = bars.filter((bar) => bars.filter((other) => other.marker === bar.marker).length === 1 &&
      bar.groups.every((group) => owners.get(group) === 1) &&
      bar.groups.flat().every((s) => segments.every((t) => t.path !== s.path || used.has(t))));
    changed = kept.length !== bars.length;
    bars = kept;
  }
  const byMarker = new Map(bars.map((bar) => [bar.marker, { ends: bar.ends, cap: bar.cap, width: bar.width,
    paths: [...new Set(bar.groups.flat().map((s) => s.path))] }]));
  return { byMarker, paths: new Set([...byMarker.values()].flatMap((bar) => bar.paths)) };
}

// A filled four-corner rectangle at most 1.5 pt thick and at least 3 pt long,
// as a stroke along its middle (`filled`: an error bar's cap only).
function thinRule(path) {
  if (!["fill", "eoFill"].includes(path.paint) || !path.bbox || path.segments.some(([op]) => !["M", "L", "Z"].includes(op)) ||
    path.segments.filter(([op]) => op === "M").length !== 1) return null;
  const points = path.segments.filter(([op]) => op !== "Z").map(([, ...values]) => transformPoint(values, path.matrix));
  if (points.length === 5 && distance(points[0], points[4]) <= 0.3) points.pop();
  const [x0, y0, x1, y1] = path.bbox, w = x1 - x0, h = y1 - y0, upright = h > w;
  if (points.length !== 4 || Math.min(w, h) > 1.5 || Math.max(w, h) < 3 ||
    !points.every(([x, y]) => Math.min(Math.abs(x - x0), Math.abs(x - x1)) <= 0.1 && Math.min(Math.abs(y - y0), Math.abs(y - y1)) <= 0.1)) return null;
  return { path, upright, filled: true, length: Math.max(w, h), x: (x0 + x1) / 2, y: (y0 + y1) / 2,
    lo: upright ? y0 : x0, hi: upright ? y1 : x1 };
}

// An error bar's ends mark statistics (SD, SE), not values set on the grid:
// they are read at a tenth of the axis resolution, a hundredth of the step
// (chart_series 10).
const fine = (axis) => (axis.log ? axis : { ...axis, resolution: axis.resolution / 10 });

// [low, high] of an error bar in data values; a half bar has null on the unprinted side.
function errorRange(values, at) {
  if (values.length === 2) return [...values].sort((p, q) => p - q);
  return values[0] >= at ? [null, values[0]] : [values[0], null];
}

// The middle line and thickness of a filled four-corner bar at least four times as long as thick, or null.
function filledBar(points) {
  const corners = points.filter((p, i) => points.findIndex((q) => distance(p, q) <= 0.01) === i);
  if (corners.length !== 4) return null;
  const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], [p, q, r, t] = corners;
  const [one, two] = [[mid(p, q), mid(r, t), distance(p, q)], [mid(q, r), mid(t, p), distance(q, r)]].sort((m, n) => m[2] - n[2]);
  return Math.abs(distance(p, q) - distance(r, t)) <= 0.1 && Math.abs(distance(q, r) - distance(t, p)) <= 0.1 && two[2] >= 4 * one[2] ? { points: [one[0], one[1]], width: one[2] } : null;
}

// Point markers among some paths: closed round shapes, squares, diamonds and
// triangles, and pairs of short crossing strokes, each centred where keep
// says. broken: paths with a stroke in no marker.
function findMarkers(paths, keep, papers = []) {
  const markers = [], strokes = [];
  for (const path of paths) {
    const [bx0, by0, bx1, by1] = path.bbox, w = bx1 - bx0, h = by1 - by0, size = Math.max(w, h);
    if (size < MARKER.min || size > (path.paint === "stroke" ? MARKER.max : MARKER.dot) || path.dash?.length) continue;
    const parts = subpaths(path), centre = [(bx0 + bx1) / 2, (by0 + by1) / 2];
    if (!keep(centre) || (size > MARKER.max && !roundPath(path, parts))) continue;
    if (roundPath(path, parts)) {
      // A dot filled and outlined in one paint is drawn as two paths over each other: one dot.
      const twin = markers.find((m) => ["circle", "dot"].includes(m.style) && m.paths.length === 1 &&
        (m.style === "circle") === (path.paint !== "stroke") && paintColour(m.paths[0]) === paintColour(path) &&
        m.paths[0].bbox.every((v, i) => Math.abs(v - path.bbox[i]) <= 0.1));
      // The same round mark printed again over itself is one marker (chart_series 14).
      const again = !twin && markers.find((m) => ["circle", "dot"].includes(m.style) && m.paths.some((other) =>
        (other.paint === "stroke") === (path.paint === "stroke") && paintColour(other) === paintColour(path) &&
        other.bbox.every((v, i) => Math.abs(v - path.bbox[i]) <= 0.1)));
      if (again) again.paths.push(path);
      else if (twin) {
        twin.style = "dot";
        twin.paths.push(path);
        if (path.paint === "stroke") twin.width = path.lineWidth;
      } else markers.push({ style: path.paint === "stroke" ? "circle" : "dot", centre, size, paths: [path], width: path.lineWidth });
      continue;
    }
    // A triangle's outline drawn as a fill with a hole (chart_series 14): an
    // open triangle along the middle of that outline, as wide as it is thick.
    const ring = ringTriangle(path, parts);
    if (ring) {
      markers.push({ style: "triangle", fill: null, centre: [(ring.box[0] + ring.box[2]) / 2, (ring.box[1] + ring.box[3]) / 2],
        size: Math.max(ring.box[2] - ring.box[0], ring.box[3] - ring.box[1]), box: ring.box, paths: [path], width: ring.width });
      continue;
    }
    const crossed = outlinedCross(path, parts);
    if (crossed) {
      markers.push({ style: crossed.style, centre, size: size - crossed.width * (crossed.style === "cross" ? Math.SQRT1_2 : 0), paths: [path], width: crossed.width });
      continue;
    }
    // Squares (chart_series 7): a closed four-corner outline, as wide as it
    // is high; a fill and an outline over each other (of any paints) are one
    // square, keeping the fill's paint. Squares of different fills are
    // different series.
    // Triangles (chart_series 7) likewise: a closed outline of three corners,
    // apex up over a level base, apex over the middle. The same shape printed
    // again over itself (centre within 0.5 pt, same paint kind) is one marker.
    // Diamonds (chart_series 14): four corners, one at the middle of each side.
    const shape = barOutline(path) ? (Math.abs(w - h) <= 0.15 * size ? "square" : null) : upTriangle(path, parts) ? "triangle"
      : diamond(path, parts) ? "diamond" : null;
    if (shape) {
      const fill = path.paint === "stroke" ? null : paintColour(path);
      // An outline round a shape filled with paper is that open shape's, whatever it was laid over.
      const open = path.paint === "stroke" && papers.some((one) => one.seqno < path.seqno && one.bbox.every((v, i) => Math.abs(v - path.bbox[i]) <= 0.1));
      const twin = !open && markers.find((m) => m.style === shape && !m.open && m.paths.length === 1 &&
        (m.paths[0].paint === "stroke") !== (path.paint === "stroke") && m.paths[0].bbox.every((v, i) => Math.abs(v - path.bbox[i]) <= 0.3));
      const again = !twin && markers.find((m) => m.style === shape && distance(m.centre, centre) <= 0.5 &&
        m.paths.some((other) => (other.paint === "stroke") === (path.paint === "stroke") && paintColour(other) === paintColour(path)));
      if (again) again.paths.push(path);
      else if (twin) {
        twin.paths.push(path);
        if (fill) twin.fill = fill;
        else twin.width = path.lineWidth;
      } else markers.push({ style: shape, ...(open ? { open } : {}), fill, centre, size, box: path.bbox, paths: [path], width: path.paint === "stroke" ? path.lineWidth : 0 });
      continue;
    }
    // A thin filled bar is a stroke as wide as it is thick.
    const thin = path.paint !== "stroke" && parts.length === 1 && filledBar(parts[0]);
    if (thin) {
      const [a, b] = thin.points;
      strokes.push({ a, b, paths: [path], mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], length: distance(a, b), width: thin.width });
      continue;
    }
    // Strokes printed again over each other (at any weight) are one stroke (chart_series 14).
    // A point along a straight arm makes no bend in it (chart_series 38).
    if (path.paint === "stroke" && parts.every((points) => points.length === 2 || (!points.closed && points.length <= 4 && points.every((p) => offSegment(p, points[0], points.at(-1)) <= 0.05))))
      for (const [a, b] of parts.map((points) => [points[0], points.at(-1)])) {
        const over = strokes.find((s) => [[s.a, s.b], [s.b, s.a]].some(([p, q]) => distance(p, a) <= 0.1 && distance(q, b) <= 0.1));
        if (over) over.paths.push(path);
        else strokes.push({ a, b, paths: [path], mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], length: distance(a, b) });
      }
  }
  // A fill and an outline of different paints over each other (same box
  // within 0.3 pt) are one dot keeping the fill's paint (chart_series 9), as
  // squares do. Only one-to-one pairs merge; ambiguous ones stay as printed.
  const lone = (style) => markers.filter((m) => m.style === style && m.paths.length === 1);
  const coincide = (a, b) => paintColour(a.paths[0]) !== paintColour(b.paths[0]) &&
    a.paths[0].bbox.every((v, i) => Math.abs(v - b.paths[0].bbox[i]) <= 0.3);
  const outlines = lone("circle");
  for (const dot of lone("dot")) {
    const found = outlines.filter((o) => coincide(dot, o));
    if (found.length !== 1 || lone("dot").filter((d) => coincide(d, found[0])).length !== 1) continue;
    dot.fill = paintColour(dot.paths[0]);
    dot.paths.push(found[0].paths[0]);
    dot.width = found[0].width;
    markers.splice(markers.indexOf(found[0]), 1);
  }
  const paired = new Set();
  for (const s of strokes) {
    if (paired.has(s) || s.length < MARKER.min) continue;
    const t = strokes.find((o) => o !== s && !paired.has(o) && distance(o.mid, s.mid) <= 0.6 &&
      o.length / s.length >= 0.7 && o.length / s.length <= 1.4 &&
      Math.abs((s.b[0] - s.a[0]) * (o.b[0] - o.a[0]) + (s.b[1] - s.a[1]) * (o.b[1] - o.a[1])) <= 0.2 * s.length * o.length);
    if (!t) continue;
    const axial = (u) => Math.min(Math.abs(u.b[0] - u.a[0]), Math.abs(u.b[1] - u.a[1])) <= 0.1 * u.length;
    const diagonal = (u) => Math.abs(Math.abs(u.b[0] - u.a[0]) - Math.abs(u.b[1] - u.a[1])) <= 0.35 * u.length;
    const style = axial(s) && axial(t) ? "plus" : diagonal(s) && diagonal(t) ? "cross" : null;
    if (!style) continue;
    paired.add(s).add(t);
    markers.push({ style, centre: [(s.mid[0] + t.mid[0]) / 2, (s.mid[1] + t.mid[1]) / 2],
      size: Math.max(s.length, t.length) / (style === "cross" ? Math.SQRT2 : 1),
      paths: [...new Set([...s.paths, ...t.paths])], width: s.width ?? Math.max(...s.paths.map((path) => path.lineWidth)) });
  }
  return { markers, broken: new Set(strokes.filter((s) => !paired.has(s)).flatMap((s) => s.paths)) };
}

// chart: chart-axes.js's result for the block (value, links, paints);
// owned: the figure's labels; text: label text overrides; paths: page paths;
// excluded: paint seqnos owned elsewhere; images: page images; siblings: the
// other blocks of the part on the page (a key printed as separate figures).
export function chartSeries(chart, block, owned, text, paths, excluded, images = [], siblings = [], patterns = null) {
  const [a, b, c, d] = block.box;
  return bestRead((ink) => seriesOf(chart, block, owned, text, ink, excluded, images, siblings, patterns), paths, [a - 3, b - 3, c + 3, d + 3], new Set([...chart.paints, ...excluded]));
}

function seriesOf(chart, block, owned, text, paths, excluded, images = [], siblings = [], patterns = null) {
  // A label printed twice in one place (once to mask what is behind it) is one.
  const said = (link) => String(text.get(link.block) ?? "").trim(), twins = new Map();
  chart.links.forEach((link, i) => {
    const first = link.role === "label" && link.block.box && said(link) && chart.links.slice(0, i).find((other) => other.role === "label" && !twins.has(other) && other.block !== link.block &&
      said(other) === said(link) && other.block.box?.every((v, k) => Math.abs(v - link.block.box[k]) <= 1));
    if (first) twins.set(link, first);
  });
  if (twins.size) {
    const read = seriesOf({ ...chart, links: chart.links.filter((link) => !twins.has(link)) }, block, owned, text, paths, excluded, images, siblings, patterns);
    if (!read || Array.isArray(read)) return read;
    for (const [twin, first] of twins) {
      const { role, key } = read.links.find((link) => link.block === first.block) ?? twin;
      read.links.push({ ...twin, role, key });
    }
    return read;
  }
  paths = paths.map(penInPoints).flatMap(apart);
  // The ink of a pattern laid in a bar or a key's swatch is that bar's paint, not
  // marks of its own; one a later fill covers whole is not seen at all.
  if (patterns?.found.length) {
    const boxes = paths.filter((path) => path.bbox && path.paint !== "endPath").map((path) => ({ path, box: barOutline(path, 0.2) })).filter(({ box }) => box);
    const laid = new Set(boxes.filter(({ path }) => path.paint === "stroke").flatMap(({ box }) => patternIn(patterns, box)?.seqnos ?? []));
    // So is that of one part of a stacked bar, as wide as the bar and inside its outline.
    for (const { box: own, seqnos } of patterns.found) if (boxes.some(({ box }) => own.every((v, k) => (k < 2 ? v >= box[k] - 1 : v <= box[k] + 1)) && [0, 1].some((k) => Math.abs(own[k] - box[k]) <= 1 && Math.abs(own[k + 2] - box[k + 2]) <= 1))) seqnos.forEach((seqno) => laid.add(seqno));
    if (laid.size) for (const { box: [a, b, c, d], seqnos, last } of patterns.found)
      if (boxes.some(({ path, box }) => path.paint !== "stroke" && (path.fillAlpha ?? 1) === 1 && path.seqno > last && box[0] <= a + 0.5 && box[1] <= b + 0.5 && box[2] >= c - 0.5 && box[3] >= d - 0.5))
        seqnos.forEach((seqno) => laid.add(seqno));
    if (laid.size) { paths = paths.filter((path) => !laid.has(path.seqno)); images = images.filter((image) => !laid.has(image.seqno)); } else patterns = null;
  }
  // Areas hatched with a picture are filled shapes: the pictures are their paint.
  const hatched = areasOn(patterns, chart.value.layout.plot), stripes = new Set(hatched.flatMap(({ seqnos }) => seqnos));
  if (stripes.size) images = images.filter((image) => !stripes.has(image.seqno));
  const value = chart.value, layout = value.layout, [x0, y0, x1, y1] = layout.plot;
  const axis = (name) => value.axes.find((a) => a.orientation === name);
  const line = value.kind === "number_line";
  const sx = scale(axis("x"), layout.axes["axis:x"]?.ticks), sy = line ? null : scale(axis("y"), layout.axes["axis:y"]?.ticks);
  // A bar chart reads one numeric axis; its categories are named, not scaled.
  const categorical = value.axes.find((a) => a.scale === "categorical");
  if (categorical ? !(categorical.orientation === "x" ? sy : sx) : !sx || (!line && !sy)) return null;
  // On a categorical axis a line's points take category positions there.
  const across = categorical && categoryScale(layout.axes[categorical.key]?.categories);
  const toData = ([x, y]) => categorical?.orientation === "x" ? [across(x), snap(sy.at(y), sy)]
    : categorical ? [snap(sx.at(x), sx), across(y)] : [snap(sx.at(x), sx), snap(sy.at(y), sy)];
  // A sketch's curve may run on a little beside an axis's arrowhead.
  // A sketch's lines may run on beside the arrowhead of its x axis, to its tip.
  const beyond = value.kind === "sketch" && !categorical && layout.axes["axis:x"]?.arrows?.includes("max") ? 9 : 0;
  const above = value.kind === "sketch" && !categorical ? 8 : 0;
  const inside = ([x, y], pad = value.kind === "sketch" && !categorical ? 4 : 1.5) => x0 - pad <= x && x <= x1 + Math.max(pad, beyond) && y0 - Math.max(pad, above) <= y && y <= y1 + pad;
  const overlaps = (b) => b[0] < x1 && b[2] > x0 && b[1] < y1 && b[3] > y0;
  const used = new Set([...chart.paints, ...excluded]);
  const axisLines = Object.values(layout.axes).map(({ line }) => line);
  const axisEnds = axisLines.flat();
  const onAxis = (p) => axisLines.some(([a, b]) => (Math.abs(a[0] - b[0]) < 0.5
    ? Math.abs(p[0] - a[0]) <= 1 : Math.abs(p[1] - a[1]) <= 1));
  const leaderEnds = owned.map((label) => label.leader_anchor).filter(Boolean);
  // Labels the axes did not claim (not ticks or captions), padded by half a line.
  const loose = chart.links.filter((link) => link.role === "label").map((link) => link.block);
  const byLabel = (p) => loose.some(({ box: [a, b, c, d] }) => {
    const pad = Math.max(3, (d - b) / 2);
    return a - pad <= p[0] && p[0] <= c + pad && b - pad <= p[1] && p[1] <= d + pad;
  });
  const around = [block.box[0] - 3, block.box[1] - 3, block.box[2] + 3, block.box[3] + 3];

  // A paper-coloured stroke round a label's own glyphs only masks what is behind them.
  // So does a short, broad one behind a minus sign.
  const halo = (path) => path.paint === "stroke" && white(path) && (path.lineWidth >= 4 && Math.max(path.bbox[2] - path.bbox[0], path.bbox[3] - path.bbox[1]) <= 12) || path.paint === "stroke" && white(path) && owned.some(({ box: [a, b, c, d] }) =>
    a - 3 <= path.bbox[0] && path.bbox[2] <= c + 3 && b - 3 <= path.bbox[1] && path.bbox[3] <= d + 3);

  // 1. Ink inside the plot that the axes did not use.
  const ink = paths.filter((path) => path.bbox && !used.has(path.seqno) && path.paint !== "endPath" &&
    around[0] <= path.bbox[0] && path.bbox[2] <= around[2] && around[1] <= path.bbox[1] && path.bbox[3] <= around[3] &&
    overlaps(path.bbox) && !(path.paint !== "stroke" && (white(path) || Math.min(path.bbox[2] - path.bbox[0], path.bbox[3] - path.bbox[1]) < 0.05)) &&
    !halo(path));
  const unread = new Set(ink);
  // A filled path of one straight stretch covers no area; a very faint one is a watermark;
  // a thin level bar in a formula's label is its fraction bar.
  for (const path of ink) if (path.paint !== "stroke" && ((path.segments.every(([op]) => op !== "C") && subpaths(path).every((points) => new Set(points.map(String)).size <= 2)) || (path.fillAlpha ?? 1) <= 0.3 ||
    (path.bbox[3] - path.bbox[1] <= 0.7 && path.bbox[2] - path.bbox[0] <= 40 && owned.some(({ box: [a, b, c, d] }) => a - 1 <= path.bbox[0] && path.bbox[2] <= c + 1 && b <= path.bbox[1] && path.bbox[3] <= d)))) unread.delete(path);
  // A white outline round a small mark printed after it only masks what is behind the mark.
  for (const path of ink) if (path.paint === "stroke" && white(path) && Math.max(path.bbox[2] - path.bbox[0], path.bbox[3] - path.bbox[1]) <= MARKER.max &&
    ink.some((over) => over.paint !== "stroke" && over.bbox.every((v, k) => Math.abs(v - path.bbox[k]) <= 0.2))) unread.delete(path);
  // Nor does a small slanting stroke (an arm of a cross) drawn a second time in its place.
  const smallInk = ink.filter((path) => path.paint === "stroke" && Math.min(path.bbox[2] - path.bbox[0], path.bbox[3] - path.bbox[1]) > 1 && Math.max(path.bbox[2] - path.bbox[0], path.bbox[3] - path.bbox[1]) <= MARKER.max);
  smallInk.forEach((path, i) => { if (smallInk.slice(0, i).some((under) => under.segments.length === path.segments.length && under.lineWidth === path.lineWidth && paintColour(under) === paintColour(path) &&
    subpaths(under).length === subpaths(path).length && subpaths(under).every((points, k) => points.length === subpaths(path)[k].length && points.every((p, n) => distance(p, subpaths(path)[k][n]) <= 0.15)))) unread.delete(path); });
  // A white stroke with nothing painted under it shows nothing.
  const painted = paths.filter((path) => path.bbox && path.paint !== "endPath" && !white(path) && overlaps(path.bbox));
  for (const path of ink) if (path.paint === "stroke" && white(path) && !painted.some((under) => under.seqno < path.seqno && boxesMeet(under.bbox, path.bbox))) unread.delete(path);
  // Nor does one within a solid bar of its own paint.
  for (const path of ink) if (path.paint === "stroke" && !white(path) && painted.some((under) => under.paint !== "stroke" && paintColour(under) === paintColour(path) && barOutline(under) &&
    under.bbox[0] <= path.bbox[0] + 0.1 && under.bbox[1] <= path.bbox[1] + 0.1 && path.bbox[2] <= under.bbox[2] + 0.1 && path.bbox[3] <= under.bbox[3] + 0.1)) unread.delete(path);
  // A line drawn first in white, to stand clear of the others, and then in ink is one line.
  for (const under of ink) if (under.paint === "stroke" && white(under) && ink.some((over) => over.paint === "stroke" && !white(over) && over.seqno > under.seqno && over.lineWidth < under.lineWidth &&
    over.segments.length === under.segments.length && over.bbox.every((v, k) => Math.abs(v - under.bbox[k]) <= 0.1))) unread.delete(under);
  const raster = images.some((image) => {
    const b = "visibleBox" in image ? image.visibleBox : image.bbox;
    if (!b || !overlaps(b)) return false;
    const w = Math.min(b[2], x1) - Math.max(b[0], x0), h = Math.min(b[3], y1) - Math.max(b[1], y0);
    return w * h >= 0.05 * (x1 - x0) * (y1 - y0);
  });

  // Axis furniture the axes reading leaves: arrowheads (filled, or an open
  // "V") at axis ends, short tick marks standing on an axis. A plotted cross
  // at the origin is two separate strokes, and a plotted dot or circle at an
  // axis end is round, drawn with curves alone: never an arrowhead.
  // Short open solid strokes set aside here or below stay candidates for a
  // dashed curve's caps (step 3).
  // The marks of a second y axis start at the plot's right side.
  if (block.second !== undefined) for (const path of ink) if (path.paint === "stroke" && path.bbox[0] >= x1 - 1 && path.bbox[2] - path.bbox[0] <= 12 && (path.bbox[3] - path.bbox[1] <= 0.5 ||
    // The axis drawn in one stroke with the mark at its end.
    (path.segments.length === 3 && subpaths(path).every((points) => points.slice(1).every((p, i) => Math.abs(p[0] - points[i][0]) <= 0.3 ? Math.abs(p[0] - x1) <= 1 : Math.abs(p[1] - points[i][1]) <= 0.3))))) unread.delete(path);
  const small = [];
  for (const path of ink) {
    const [bx0, by0, bx1, by1] = path.bbox, mid = [(bx0 + bx1) / 2, (by0 + by1) / 2];
    if (Math.max(bx1 - bx0, by1 - by0) <= 12 && axisEnds.some((end) => distance(end, mid) <= 6) &&
      !(path.segments.every(([op]) => op !== "L") && roundPath(path, subpaths(path))) && !barOutline(path) &&
      (path.paint !== "stroke" || subpaths(path).some((points) => points.length >= 3))) {
      unread.delete(path);
      const parts = path.paint === "stroke" && !path.dash?.length ? subpaths(path) : [];
      if (parts.length === 1 && !parts[0].closed) small.push({ path, points: parts[0] });
    }
    else if (path.paint === "stroke" && Math.max(bx1 - bx0, by1 - by0) <= 10 && Math.min(bx1 - bx0, by1 - by0) <= 0.5 &&
      subpaths(path).every((points) => (points.length === 2 || points.closed) && points.some(onAxis))) {
      unread.delete(path);
      const parts = !path.dash?.length ? subpaths(path) : [];
      if (parts.length === 1) small.push({ path, points: parts[0] });
    }
  }

  // Not on a number line: a stroke lying along an axis (the axis drawn twice,
  // reaching into its arrowhead),
  // and dashes of the recorded grid's weight on its lattice (gridlines that
  // bars interrupt, drawn in pieces).
  const onAxisLine = [], along = [], grid = layout.grid, anchors = grid?.minor_at ?? [layout.axes["axis:x"]?.ticks?.[0] ?? x0, layout.axes["axis:y"]?.ticks?.[0] ?? y1];
  const lattice = (pos, k) => {
    const d = grid.minor_pt[k], n = (pos - anchors[k]) / d;
    return d > 0 && Math.abs(n - Math.round(n)) * d <= 0.5;
  };
  for (const path of line ? [] : ink) {
    const parts = subpaths(path);
    if (path.paint !== "stroke" || !parts.every((points) => points.length === 2 || (points.length === 5 && distance(points[0], points[4]) <= 0.3))) continue;
    const points = parts.flat();
    // One that starts on the axis may reach further out, to its arrowhead.
    const reach = points.some(onAxis) ? 25 : 12;
    if (axisLines.some(([a, b]) => Math.abs(a[0] - b[0]) < 0.5
      ? points.every((p) => Math.abs(p[0] - a[0]) <= 1 && Math.min(a[1], b[1]) - reach <= p[1] && p[1] <= Math.max(a[1], b[1]) + reach)
      : points.every((p) => Math.abs(p[1] - a[1]) <= 1 && Math.min(a[0], b[0]) - reach <= p[0] && p[0] <= Math.max(a[0], b[0]) + reach))) {
      unread.delete(path);
      onAxisLine.push(path);
      // On a sketch, one much heavier than the axis is a line of the graph there ("speed" 0 throughout).
      const [p, q] = [points[0], points.at(-1)];
      if (value.kind === "sketch" && !categorical && parts.length === 1 && points.length === 2 && !path.dash?.length && path.lineWidth >= 1.5 * (chart.weight ?? Infinity) && distance(p, q) >= 0.25 * (x1 - x0)) along.push(path);
    }
    // A grid drawn as closed cells: the sides of each lie on its lines.
    else if (grid?.minor_pt?.every((d) => d > 0) && path.lineWidth <= (grid.widths?.major ?? 0) + 0.01 && parts.length && parts.every((p) => p.length === 5) &&
      parts.every((p) => p.slice(1).every((q, i) => [0, 1].some((k) => Math.abs(q[k] - p[i][k]) <= 0.3 && lattice(q[k], k))))) unread.delete(path);
    else if (grid?.minor_pt && grid.widths && path.lineWidth <= grid.widths.major + 0.01 && (path.dash?.length || parts.length >= 4 || path.lineWidth <= Math.min(0.5, (grid.widths.minor ?? 0) + 0.01)) &&
      [0, 1].some((k) => points.every((p) => Math.abs(p[k] - points[0][k]) <= 0.3) && lattice(points[0][k], k)))
      unread.delete(path);
  }

  // So is one that runs up to the origin from the left, where no axis is drawn (0 before the start).
  if (value.kind === "sketch" && !categorical) for (const path of paths) {
    if (path.paint !== "stroke" || !path.bbox || path.dash?.length || path.segments?.length !== 2 || used.has(path.seqno) || ink.includes(path) || !(path.lineWidth >= 2 * (chart.weight ?? Infinity))) continue;
    const [a, b, c, d] = path.bbox, foot = layout.axes["axis:x"].line[0];
    if (d - b <= 0.3 && Math.abs(b - y1) <= 1 && Math.abs(c - x0) <= 1 && Math.abs(foot[0] - x0) <= 1 && c - a >= 10 && a >= around[0]) along.push(path);
  }
  // On a chart with scales, so is one heavier than the axis into which another stroke
  // of its weight runs (a line of the graph that stays at 0 from there on).
  for (const path of value.kind === "sketch" || categorical || line ? [] : paths) {
    if (path.paint !== "stroke" || path.dash?.length || path.segments?.length !== 2 || !(path.lineWidth >= 1.45 * (grid?.widths?.axis ?? Infinity))) continue;
    const [points] = subpaths(path), [p, q] = points;
    if (distance(p, q) < 0.25 * (x1 - x0) || !points.every(onAxis)) continue;
    if (ink.some((other) => other !== path && other.paint === "stroke" && !other.dash?.length && Math.abs(other.lineWidth - path.lineWidth) <= 0.05 && Math.min(other.bbox[2] - other.bbox[0], other.bbox[3] - other.bbox[1]) > 3 &&
      subpaths(other).some((run) => [run[0], run.at(-1)].some((end) => Math.min(distance(end, p), distance(end, q)) <= 0.5)))) along.push(path);
  }

  const glyphs = owned.some((label) => MARKER_GLYPHS.test(String(text.get(label) ?? "").trim()) &&
    inside([(label.box[0] + label.box[2]) / 2, (label.box[1] + label.box[3]) / 2]));
  if (line) return numberLineMarks(chart, unread, { axis: axis("x"), sx, inside, raster, glyphs, text });

  // The short solid ends of a gridline printed in dashes are part of it.
  const short = [...unread].filter((path) => path.paint === "stroke" && path.segments.length === 2 && path.bbox[2] - path.bbox[0] + path.bbox[3] - path.bbox[1] <= 2.5);
  const corner = [...unread].filter((path) => path.paint === "stroke" && !path.dash?.length && path.segments.length === 4 && Math.max(path.bbox[2] - path.bbox[0], path.bbox[3] - path.bbox[1]) <= 2.5);
  const ruled = (short.length || corner.length) && layout.grid ? paths.filter((path) => path.paint === "stroke" && path.bbox && !unread.has(path) && (path.dash?.length || path.segments.length >= 8) &&
    Math.min(path.bbox[2] - path.bbox[0], path.bbox[3] - path.bbox[1]) <= 0.3) : [];
  const ends = (box, width) => ruled.some((rule) => {
    const k = rule.bbox[2] - rule.bbox[0] > rule.bbox[3] - rule.bbox[1] ? 0 : 1;
    return Math.abs(rule.bbox[1 - k] - box[1 - k]) <= 0.3 && Math.abs(rule.bbox[3 - k] - box[3 - k]) <= 0.3 && Math.abs(rule.lineWidth - width) <= 0.02 &&
      Math.max(rule.bbox[k] - box[k + 2], box[k] - rule.bbox[k + 2]) <= 3;
  });
  for (const path of short) if (ends(path.bbox, path.lineWidth)) unread.delete(path);
  // Two gridlines' ends at the grid's corner may be one path.
  for (const path of corner) if (subpaths(path).every((points) => points.length === 2 &&
    ends([0, 1].map((k) => Math.min(points[0][k], points[1][k])).concat([0, 1].map((k) => Math.max(points[0][k], points[1][k]))), path.lineWidth))) unread.delete(path);

  // Bars standing on an axis come first: their outlines are not lines.
  // Axes named by letters alone: a coordinate grid.
  const coordinates = !categorical && ["x", "y"].every((o) => axis(o)?.symbol && !axis(o).quantity && !axis(o).title);
  // Low boxes hanging under the x axis mark where each category's name goes
  // (chart_series 22): furniture, not bars.
  if (categorical?.orientation === "x") {
    const under = [...unread].filter((path) => path.paint === "stroke" && barOutline(path) && path.bbox[3] - path.bbox[1] <= 10 &&
      Math.abs(path.bbox[1] - layout.axes["axis:x"].line[0][1]) <= 1);
    if (under.length >= 2) for (const path of under) unread.delete(path);
  }
  // Years or numbers under groups of bars, or under stacked bars, are the
  // names of a bar chart (chart_series 29).
  const onNames = categorical || value.kind === "sketch" ? null : tickNames(chart, unread);
  if (onNames) return seriesOf(onNames, block, owned, text, paths, excluded, images, siblings, patterns);
  // Bands standing on one another across the plot (chart_series 46) are neither bars nor lines.
  const bands = categorical || value.kind === "sketch" ? null : stackedBands([...unread], patterns, layout.plot);
  for (const path of bands?.paths ?? []) unread.delete(path);
  const noughts = categorical?.orientation === "x" ? axis("y")?.ticks?.findIndex((tick) => tick.value === 0) ?? -1 : -1;
  const zeroAt = noughts >= 0 && (Math.abs(layout.axes["axis:y"].ticks[noughts] - layout.axes["axis:x"].line[0][1]) > 1.5 || layout.axes["axis:y"].line[1][1] - layout.axes["axis:x"].line[0][1] > 5) ? layout.axes["axis:y"].ticks[noughts] : null;
  const barred = bands ? null : readBars(value, unread, { sx, sy, categorical, coordinates, patterns, stubs: small.map(({ path }) => path), across: zeroAt }) ??
    // Bars lying along a scale of numbers, from the y axis across.
    (categorical || !sx || !sy ? null : readBars(value, unread, { sx, sy, categorical, coordinates, patterns, stubs: small.map(({ path }) => path), level: true })) ??
    // Bars standing on the 0 of a scale that runs below it, up or down from it.
    (zeroAt === null ? null : readBars(value, unread, { sx, sy, categorical, coordinates, patterns, zero: zeroAt }));
  for (const path of barred?.paths ?? []) unread.delete(path);
  // The sides of a bar to finish that lies along the scale are no lines of the graph.
  if (barred?.level) for (const { paths: own } of barred.unfinished) own.forEach((path) => unread.delete(path));
  // A halo in a bar's paint round a label set on the bar masks the gridlines.
  for (const path of barred ? unread : [])
    if (path.paint === "stroke" && barred.series.some((bars) => bars.fill === paintColour(path) &&
      bars.boxes.some((b) => b[0] <= path.bbox[0] && path.bbox[2] <= b[2] && b[1] <= path.bbox[1] && path.bbox[3] <= b[3])) &&
      owned.some(({ box: [a, b, c, d] }) => a - 3 <= path.bbox[0] && path.bbox[2] <= c + 3 && b - 3 <= path.bbox[1] && path.bbox[3] <= d + 3))
      unread.delete(path);

  // Shapes and shaded regions (chart_series 21) come before lines.
  const shapes = bands ? bands.series.map(({ key, points, fill, width }) => ({ key, points, curved: false, filled: true, outlined: Boolean(width), width, ...(laidIn(fill) ? { pattern: patterns.kinds[laidIn(fill).kind] } : { fill }) }))
    : categorical || barred || !sx || !sy ? []
    : readShapes(unread, { labels: owned, inside, base: axisLines, coordinates: coordinates && value.kind !== "sketch" });
  if (!bands && !categorical && !barred) for (const { path, kind } of hatched) {
    const [points] = subpaths(path), last = points.length - (distance(points[0], points.at(-1)) <= 0.5 ? 1 : 0), long = (i) => [points.at(i - 1), points[(i + 1) % points.length]].some((q) => distance(points[i], q) > 20);
    shapes.push({ key: "shape:" + (shapes.length + 1), points: points.slice(0, last).filter((_, i) => i % Math.ceil(last / 60) === 0 || long(i)), curved: true, filled: true, outlined: false, pattern: patterns.kinds[kind] });
  }

  // A box in a region's own paint behind a letter printed on it only masks a line.
  for (const path of shapes.length ? [...unread] : []) if (path.paint !== "stroke" && barOutline(path) && shapes.some((shape) => shape.paths?.some?.((other) => paintColour(other) === paintColour(path)) ||
    [...paths].some((other) => other !== path && other.seqno < path.seqno && other.paint !== "stroke" && other.bbox && paintColour(other) === paintColour(path) && other.bbox[0] <= path.bbox[0] && other.bbox[1] <= path.bbox[1] && path.bbox[2] <= other.bbox[2] && path.bbox[3] <= other.bbox[3])) &&
    owned.some(({ box: [a, b, c, d] }) => a - 3 <= path.bbox[0] && path.bbox[2] <= c + 3 && b - 3 <= path.bbox[1] && path.bbox[3] <= d + 3)) unread.delete(path);

  // A key of points and lines (chart_series 16): its samples plot nothing.
  // Over named places without bars, points can stand too (chart_series 40).
  // Over bars, round dots along a drawn line can (a climate graph's temperatures).
  const strung = barred && categorical?.orientation === "x" ? [...unread].filter((path) => {
    const [a, b, c, d] = path.bbox, size = Math.max(c - a, d - b), at = [(a + c) / 2, (b + d) / 2];
    return size >= MARKER.min && size <= MARKER.dot && !path.dash?.length && inside(at) && roundPath(path, subpaths(path)) && [...unread].some((line) => line !== path && line.paint === "stroke" && line.bbox[2] - line.bbox[0] > 3 * MARKER.max &&
      subpaths(line).some((points) => points.some((p, i) => i && offSegment(at, points[i - 1], p) <= 1)));
  }) : [];
  const unmarked = categorical && ((barred && strung.length < MIN_MARKERS) || categorical.orientation !== "x");
  const key = unmarked || barred || bands ? null : sampleKey(loose, paths.filter((path) => path.bbox && !used.has(path.seqno) && path.paint !== "endPath" && !(path.paint !== "stroke" && white(path))), text, false, value.kind === "sketch" ? new Set() : new Set(shapes.filter(({ filled, outlined }) => filled && !outlined).map(({ fill }) => fill)));
  const keyInk = key ? [...unread].filter((path) => key.some((row) => row.paths.has(path))) : [];
  for (const path of keyInk) unread.delete(path);

  // Dots strung along a line are part of it (chart_series 41).
  const beads = beadsOf(value.kind === "sketch" ? [] : [...unread]);
  for (const { path } of beads.values()) unread.delete(path);

  // 2. Point markers (findMarkers), less a key's samples.
  const { markers, broken } = findMarkers(unmarked ? [] : strung.length >= MIN_MARKERS ? strung : unread, inside, unmarked ? [] : paths.filter((path) => path.bbox && ["fill", "eoFill"].includes(path.paint) && white(path)));
  // A path is explained only when every one of its strokes is in a marker.
  // A key's sample inside the plot is no point (chart_series 7): a marker
  // with a one-line label of words (three letters or more; the figure's, or
  // text beside it on the page) beginning just right of it (within three
  // line heights) on its line, and no marker of its kind within that reach,
  // stays unread.
  const through = (m) => [...unread].some((path) => path.paint === "stroke" && !m.paths.includes(path) && Math.max(path.bbox[2] - path.bbox[0], path.bbox[3] - path.bbox[1]) > 3 * MARKER.max &&
    subpaths(path).some((points) => points.some((p, i) => i && offSegment(m.centre, points[i - 1], p) <= 1)));
  const sample = (m) => !through(m) && [...loose, ...siblings.filter((other) => other.kind === "text")].some((label) => {
    const [a, b, , d] = label.box, printed = String(text.get(label) ?? "").trim(), reach = 3 * (d - b);
    return /\p{L}{3}/u.test(printed) && d - b <= 20 && b <= m.centre[1] && m.centre[1] <= d &&
      a >= m.centre[0] && a - m.centre[0] <= reach &&
      !markers.some((o) => o !== m && o.style === m.style && o.fill === m.fill && distance(o.centre, m.centre) <= reach);
  });
  for (let i = markers.length - 1; i >= 0; i--) if (sample(markers[i])) markers.splice(i, 1);
  const markerPaths = new Set(markers.flatMap((m) => m.paths).filter((path) => !broken.has(path)));
  // Squares, triangles or outlined dots of different fills are different series.
  const styleOf = (m) => (["square", "triangle", "diamond"].includes(m.style) || m.fill ? m.style + ":" + (m.fill ?? "") : m.style) + (m.group === undefined ? "" : "#" + m.group);
  const styles = ["cross", "plus", "circle", "dot", ...new Set(markers.filter((m) => ["square", "triangle", "diamond"].includes(m.style) || m.fill).map(styleOf))];
  const plottedStyle = (style) => markers.filter((m) => styleOf(m) === style && m.paths.every((p) => markerPaths.has(p)));
  // Error bars stand on plotted markers and on the tops (or ends) of bars.
  const errors = errorBars([...styles.filter((style) => plottedStyle(style).length >= MIN_MARKERS).flatMap(plottedStyle),
    ...(barred?.series ?? []).flatMap((bars) => bars.tops ?? []).filter(Boolean)], [...unread, ...onAxisLine].filter((path) => !markerPaths.has(path)));
  // An end read at the fine resolution that snapping would move by more than
  // a quarter of the point resolution (a safety net: rounding moves it at
  // most a twentieth), or that has no value, is not stored: its error bar
  // stays unread, and is no line either (chart_series 10).
  const withheld = new Set();
  for (const [marker, bar] of errors.byMarker) {
    const axis = marker.flat ? sx : sy;
    if (axis && !axis.log && bar.ends.some((pos) => !(Math.abs(snap(axis.at(pos), fine(axis)) - axis.at(pos)) <= axis.resolution / 4))) {
      errors.byMarker.delete(marker);
      bar.paths.forEach((path) => withheld.add(path));
    }
  }
  errors.paths = new Set([...errors.byMarker.values()].flatMap((bar) => bar.paths));
  for (const path of errors.paths) unread.delete(path);
  // An error bar like the others but with no marker printed on it is drawn as it
  // stands, without a point.
  const barLike = [...errors.byMarker.values()].filter((bar) => bar.ends.length === 2), alone = [];
  if (barLike.length >= 2 && !barred) {
    const { cap, width } = barLike[0], strokes = [...unread].filter((path) => path.paint === "stroke" && !path.dash?.length && path.segments.length === 2 && Math.abs(path.lineWidth - width) <= 0.05)
      .map((path) => ({ path, box: path.bbox, high: path.bbox[3] - path.bbox[1], wide: path.bbox[2] - path.bbox[0] }));
    for (const stem of strokes.filter(({ box, high, wide }) => wide <= 0.3 && high >= 1 && inside([box[0], box[1]]) && inside([box[2], box[3]]))) {
      const x = (stem.box[0] + stem.box[2]) / 2, caps = [stem.box[1], stem.box[3]].map((y) => strokes.filter((one) => one.high <= 0.3 && Math.abs(one.wide - cap) <= 0.5 &&
        Math.abs((one.box[0] + one.box[2]) / 2 - x) <= 0.5 && Math.abs(one.box[1] - y) <= Math.max(0.5, width)));
      if (caps.some((found) => found.length !== 1)) continue;
      const [[a, y], [b, z]] = [caps[0][0].box, caps[1][0].box], half = cap / 2;
      alone.push({ points: [[a, y], [a + 2 * half, y], [x, y], [x, z], [b, z], [b + 2 * half, z]], width, paths: [stem.path, caps[0][0].path, caps[1][0].path] });
    }
    for (const { paths: own } of alone) own.forEach((path) => unread.delete(path));
  }

  // 3. Lines and curves: open strokes of some length inside the plot.
  // Dashed construction lines (reading-off lines) are not lines: strokes with
  // a dash pattern, runs of short collinear dashes, and the short caps drawn
  // apart at a dashed stroke's ends. They stay unread. A dashed curve
  // (dashedCurve) is a line, marked dashed.
  const dashedPieces = [...unread].filter((path) => path.paint === "stroke" && path.dash?.length)
    .flatMap((path) => subpaths(path).filter((points) => points.length === 2));
  // On a sketch a line is named at its end ("S", "D"), so a straight stroke
  // from beside a label is a plotted line, not a leader, when it is no thinner
  // than two thirds of the axes, and either runs from an axis over a quarter
  // of the plot's diagonal, or over three tenths of it crosses another line
  // (both running on 3 pt past the crossing) with its far end on no line,
  // or carries two dots or is the like of one that does
  // (mcq_chart 29).
  const sketch = value.kind === "sketch" && !categorical, diagonal = Math.hypot(x1 - x0, y1 - y0);
  const solid = !sketch ? [] : [...unread].filter((path) => path.paint === "stroke" && !path.dash?.length)
    .flatMap((path) => subpaths(path).map((points) => ({ path, points }))).filter(({ points }) => distance(points[0], points.at(-1)) > MARKER.max);
  // On a plot with scales, no pointer is half as long as its diagonal (chart_series 20).
  const namedLine = (path, [a, b]) => {
    if (!sketch && !categorical && distance(a, b) >= 0.5 * diagonal) return true;
    const length = distance(a, b), others = solid.filter((line) => line.path !== path);
    if (!sketch || !(path.lineWidth >= 0.66 * (chart.weight ?? 0)) || length < 0.25 * diagonal) return false;
    if (onAxis(a) || onAxis(b)) return true;
    // Two dots of named points on it, away from its ends, or on its like: a
    // stroke of its width, set beside it (D₁ and D₂).
    const dotted = ([p, q]) => markers.filter(({ centre }) => offSegment(centre, p, q) <= 1 && distance(centre, p) > 3 && distance(centre, q) > 3).length >= 2;
    if (dotted([a, b]) || others.some(({ path: like, points: [p, q, ...more] }) => !more.length && Math.abs(like.lineWidth - path.lineWidth) <= 0.05 &&
      Math.abs(Math.abs(p[0] - q[0]) - Math.abs(a[0] - b[0])) <= 1 && Math.abs(Math.abs(p[1] - q[1]) - Math.abs(a[1] - b[1])) <= 1 && dotted([p, q]))) return true;
    const far = byLabel(a) ? b : a, ends = ({ points }) => [points[0], points.at(-1)];
    return length >= 0.3 * diagonal && others.some((line) => crossings([a, b], line.points)
      .some((p) => [a, b, ...ends(line)].every((end) => distance(p, end) >= 3))) &&
      !others.some(({ points }) => points.some((p, i) => i && offSegment(far, points[i - 1], p) <= 1));
  };
  const lines = [], gridlike = [], leaders = [], candidates = [], heavy = [], arcs = [];
  // A bent line drawn dash by dash (chart_series 38).
  const dashes = sketch ? [] : drawnDashes([...unread].filter((path) => path.paint === "stroke" && !path.dash?.length && !markerPaths.has(path) && !withheld.has(path)), inside, 0.3 * diagonal);
  const dashInk = new Set(dashes.flatMap(({ paths: own }) => own));
  for (const { points, paths: own, dash } of dashes) lines.push({ path: own[0], paths: own, parts: [points], curved: false, dashed: true, period: dash[0] + dash[1], dash });
  // A line one side of a shaded region lies on.
  const bounds = ([a, b]) => shapes.some(({ points, outlined }) => !outlined && points.some((p, i) => {
    const q = points[(i + 1) % points.length];
    return distance(p, q) > MARKER.max && offSegment(p, a, b) <= 1 && offSegment(q, a, b) <= 1;
  }));
  // The first dash or two of a dashed curve can be a path of its own (chart_series 40).
  const starts = new Map(), startInk = new Set(), size = ({ bbox: [a, b, c, d] }) => Math.max(c - a, d - b);
  for (const path of [...unread].filter((one) => one.paint === "stroke" && one.dash?.length && size(one) <= MARKER.max)) {
    const [own, ...more] = subpaths(path), like = (one) => one !== path && one.paint === "stroke" && Boolean(one.dash?.length) && Math.abs(one.lineWidth - path.lineWidth) <= 0.01 && size(one) > 3 * MARKER.max && dashedCurve(one) && subpaths(one).length === 1;
    const on = more.length || !own ? [] : [...unread].filter(like).flatMap((one) => { const [points] = subpaths(one); return [points[0], points.at(-1)].flatMap((end, i) => [own[0], own.at(-1)].flatMap((p, k) => (distance(end, p) <= 3 ? [{ one, first: !i, points: Boolean(k) === !i ? own : [...own].reverse() }] : []))); });
    if (on.length === 1 && !starts.has(on[0].one)) starts.set(on[0].one, { ...on[0], path }), startInk.add(path);
  }
  for (const path of unread) {
    if (startInk.has(path)) continue;
    // An unread bar's outline is not a line.
    if (dashInk.has(path)) continue;
    const dashed = Boolean(path.dash?.length), straightStyle = dashed && !dashedCurve(path) ? straightDashed(path) : null;
    if (path.paint !== "stroke" || (dashed && !dashedCurve(path) && !straightStyle) || markerPaths.has(path) || barOutline(path) || withheld.has(path)) continue;
    // A line drawn in dashes along the edge of a region bounds it.
    if (dashRun(subpaths(path)) && !dashed) {
      const pieces = subpaths(path).flat(), k = Math.abs(pieces[0][0] - pieces.at(-1)[0]) > Math.abs(pieces[0][1] - pieces.at(-1)[1]) ? 0 : 1;
      const ends = [pieces.reduce((p, q) => (q[k] < p[k] ? q : p)), pieces.reduce((p, q) => (q[k] > p[k] ? q : p))];
      if (bounds(ends) && ends.every((p) => inside(p))) lines.push({ path, parts: [ends], curved: false, dashed: true, period: 0 });
      continue;
    }
    if (dashCaps(subpaths(path), dashedPieces)) {
      // Still a cap if its dashed line is read as a series (step 3).
      if (!dashed && subpaths(path).length === 1) small.push({ path, points: subpaths(path)[0] });
      continue;
    }
    const drawn = value.kind === "sketch" || dashed ? path : unbent(path), parts = subpaths(drawn), start = starts.get(path);
    if (start) parts[0].splice(start.first ? 0 : parts[0].length, 0, ...start.points.slice(start.first ? 0 : 1, start.first ? -1 : undefined));
    const [bx0, by0, bx1, by1] = path.bbox;
    if (Math.max(bx1 - bx0, by1 - by0) <= MARKER.max) {
      if (!dashed && parts.length === 1 && !parts[0].closed) small.push({ path, points: parts[0] });
      continue;
    }
    // A line starting or ending just beyond an axis, by up to two of its own
    // widths (a curve drawn from the axis's outer edge), starts or ends on it:
    // the piece beyond is cut off where the line crosses the axis. A point
    // within half its width of the axis touches it already and stays as drawn.
    const reach = 2 * (path.lineWidth ?? 0);
    for (const points of parts)
      for (const end of [0, 1]) {
        if (end) points.reverse();
        for (const [a, b] of axisLines) {
          const k = Math.abs(a[0] - b[0]) < 0.5 ? 0 : 1, centre = k ? (y0 + y1) / 2 : (x0 + x1) / 2,
            lo = Math.min(a[1 - k], b[1 - k]) - reach, hi = Math.max(a[1 - k], b[1 - k]) + reach;
          const beyond = (p) => (p[k] - a[k]) * (centre - a[k]) < 0 && Math.abs(p[k] - a[k]) > reach / 4 && Math.abs(p[k] - a[k]) <= reach && lo <= p[1 - k] && p[1 - k] <= hi;
          if (!beyond(points[0])) continue;
          let n = 0;
          while (n + 1 < points.length && beyond(points[n + 1])) n++;
          if (n + 1 >= points.length || (points[n + 1][k] - a[k]) * (centre - a[k]) < 0) continue;
          const [p, q] = [points[n], points[n + 1]], t = (a[k] - p[k]) / (q[k] - p[k]);
          const cut = [0, 1].map((j) => (j === k ? a[k] : p[j] + t * (q[j] - p[j])));
          points.splice(0, n + 1, cut);
        }
        if (end) points.reverse();
      }
    // Tick marks drawn in the same path as a line (a wave and the marks at
    // its zero crossings): short straight pieces standing across an axis
    // from a point on it, as the tick paths dropped above, are not the line.
    for (let i = parts.length - 1; parts.length > 1 && i >= 0; i--) {
      const points = parts[i];
      if (points.length === 2 && distance(...points) <= MARKER.max && axisLines.some(([a, b]) => {
        const k = Math.abs(a[0] - b[0]) < 0.5 ? 0 : 1;
        return Math.abs(points[0][1 - k] - points[1][1 - k]) <= 0.5 && points.some((p) => Math.abs(p[k] - a[k]) <= 1) &&
          points.every((p) => Math.min(a[1 - k], b[1 - k]) <= p[1 - k] && p[1 - k] <= Math.max(a[1 - k], b[1 - k]));
      })) parts.splice(i, 1);
    }
    // A straight dashed line is only a candidate series (below); dashed
    // strokes are never leaders.
    if (straightStyle) {
      if (parts.every((points) => points.every((p) => inside(p)))) candidates.push({ path, parts, curved: false, dashed: straightStyle === "dotted" ? "dotted" : true, period: dashPeriod(path) });
      continue;
    }
    // Leader lines: one straight stroke from beside a label, or one that ends
    // where written_artwork anchored a label. A leader names a point or a
    // line, so its label is left for a person.
    if (parts.length === 1 && parts[0].length === 2 &&
      (leaderEnds.some((end) => parts[0].some((p) => distance(p, end) <= 0.5)) ||
        byLabel(parts[0][0]) !== byLabel(parts[0][1])) && !namedLine(path, parts[0])) {
      unread.delete(path);
      // The same line drawn first in white, to stand clear of the graph, is one leader.
      if (!leaders.some((ends) => ends.every((p, i) => distance(p, parts[0][i]) <= 0.5))) leaders.push(parts[0]);
      if (sketch && path.lineWidth >= 0.66 * (chart.weight ?? Infinity) && distance(...parts[0]) >= 0.25 * diagonal) heavy.push({ path, parts, curved: false });
      continue;
    }
    // A small arc beside an angle ("45°") marks it (chart_series 27).
    if (!categorical && !dashed && parts.length === 1 && path.segments.some(([op]) => op === "C") && loose.some((label) => {
      const high = label.box[3] - label.box[1];
      return ANGLE.test(String(text.get(label) ?? "").trim()) && Math.max(path.bbox[2] - path.bbox[0], path.bbox[3] - path.bbox[1]) <= 2.5 * high &&
        parts[0].some((p) => boxDistance(label.box, p) <= high);
    })) {
      arcs.push(path);
      continue;
    }
    // Several leaders may be drawn in one stroke, each from its own label.
    if (parts.length > 1 && parts.length <= 6 && !dashed && parts.every((ends) => ends.length === 2 && distance(...ends) < 0.3 * diagonal && byLabel(ends[0]) !== byLabel(ends[1]))) {
      unread.delete(path);
      leaders.push(...parts);
      continue;
    }
    // A sketch's straight line may run on below its x axis (marginal revenue).
    const below = (points, p) => sketch && !points.closed && !dashed && inside(points[0][1] < points.at(-1)[1] ? points[0] : points.at(-1)) &&
      p[0] <= x1 && p[0] >= x0 && p[1] > y1 && p[1] - y1 <= 0.2 * (y1 - y0) && Math.abs(points[0][1] - points.at(-1)[1]) >= 0.5 * (y1 - y0);
    // A long straight line may run on a little past the plot, by up to a tenth of it.
    const past = !sketch && !categorical && parts.length === 1 && parts[0].length === 2 && distance(...parts[0]) >= 0.5 * diagonal
      ? 0.1 * Math.min(x1 - x0, y1 - y0)
      // So may a long curve, by less.
      : !sketch && !categorical && !dashed && path.segments.some(([op]) => op === "C") && parts.every((points) => !points.closed && distance(points[0], points.at(-1)) >= 0.4 * diagonal)
        ? 0.04 * Math.min(x1 - x0, y1 - y0) : undefined;
    if (parts.some((points) => points.closed) || !parts.every((points) => points.every((p) => inside(p, past) || below(points, p)))) continue;
    // Long straight axis-parallel strokes across the plot are gridlines the
    // axes reading did not recognise; one alone stays unread (on a sketch,
    // whose axes record no grid, one or two are lines).
    if (parts.length === 1 && parts[0].length === 2) {
      const [a, b] = parts[0];
      if ((Math.abs(a[0] - b[0]) <= 0.3 && Math.abs(a[1] - b[1]) >= 0.9 * (y1 - y0)) ||
        (Math.abs(a[1] - b[1]) <= 0.3 && Math.abs(a[0] - b[0]) >= 0.9 * (x1 - x0))) {
        gridlike.push(path);
        continue;
      }
    }
    // Nor are the frame's own sides lines of the graph.
    if (chart.frame && parts.every((points) => points.slice(1).every((p, i) => chart.frame.some(({ points: [a, b] }) => offSegment(p, a, b) <= 1 && offSegment(points[i], a, b) <= 1)))) {
      unread.delete(path);
      continue;
    }
    lines.push({ path, ...(start ? { paths: [path, start.path] } : {}), parts, curved: drawn.segments.some(([op]) => op === "C"), dashed: roundDots(path) ? "dotted" : dashed, period: dashed ? dashPeriod(path) : 0 });
  }
  // A sketch with no other line: its strokes as heavy as the axes are its lines
  // ("S₁" and "S₂" at their ends), not leaders (chart_series 25).
  if (!lines.length && !gridlike.length) for (const line of heavy) {
    lines.push(line);
    unread.add(line.path);
    leaders.splice(leaders.indexOf(line.parts[0]), 1);
  }
  // So is a full-width line bounding a region, or on axes named by letters
  // alone one clearly heavier than the grid (the line x = 5).
  for (const path of [...gridlike]) if (bounds(subpaths(path)[0]) || (coordinates && layout.grid?.widths && path.lineWidth >= 1.3 * layout.grid.widths.major)) {
    gridlike.splice(gridlike.indexOf(path), 1);
    lines.push({ path, parts: subpaths(path), curved: false });
  }
  // One level line across the plot, solid or dashed, is a line of the graph
  // when words stand just right of its end, level with it, outside the plot
  // ("baseline"); its short end pieces go with it (chart_series 18).
  const levels = new Map(), spans = (points) => Math.abs(points[0][1] - points[1][1]) <= 0.3 && Math.abs(points[0][0] - points[1][0]) >= 0.9 * (x1 - x0);
  const spanning = [...gridlike.map((path) => ({ path, parts: subpaths(path), curved: false })),
    ...[...unread].filter((path) => path.paint === "stroke" && path.dash?.length).map((path) => ({ path, parts: subpaths(path), curved: false, dashed: true, period: dashPeriod(path) }))
      .filter(({ parts }) => parts.length === 1 && parts[0].length === 2)].filter(({ parts: [points] }) => spans(points));
  // Of several, only the one solid line of a dashed grid (chart_series 47).
  const solids = spanning.filter(({ dashed, path }) => !dashed && !path.dash?.length);
  if (spanning.length > 1 && solids.length === 1) spanning.splice(0, spanning.length, solids[0]);
  if (spanning.length === 1 && value.kind !== "sketch" && !categorical) {
    const [line] = spanning, [points] = line.parts, y = points[0][1], end = Math.max(points[0][0], points[1][0]);
    const names = loose.filter((label) => {
      const [a, b, , d] = label.box;
      return a >= x1 - 1 && a - end <= d - b && d - b <= 20 && b <= y && y <= d && /^\p{L}{3}[\p{L} ]*$/u.test(String(text.get(label) ?? "").trim());
    });
    if (names.length === 1) {
      if (gridlike.includes(line.path)) gridlike.splice(gridlike.indexOf(line.path), 1);
      lines.push(line);
      levels.set(line.path, names[0]);
      for (const other of unread) if (other !== line.path && other.paint === "stroke" && other.bbox[2] - other.bbox[0] <= 6 &&
        subpaths(other).every((piece) => piece.length === 2 && piece.every((p) => Math.abs(p[1] - y) <= 0.3))) unread.delete(other);
    }
  }
  // On a sketch, upright strokes with a name at the top of each are its lines
  // ("S₁", "S₂", "S₃"), however many (chart_series 28).
  if (sketch && gridlike.length >= 3 && gridlike.length <= MAX_LINES) {
    const tops = gridlike.map((path) => subpaths(path)[0].reduce((p, q) => (q[1] < p[1] ? q : p)));
    if (gridlike.every((path) => path.bbox[2] - path.bbox[0] <= 0.5) && tops.every(([x, y]) => loose.filter(({ box: [a, b, c, d] }) => a - 3 <= x && x <= c + 3 && Math.abs(d - y) <= d - b).length === 1))
      lines.push(...gridlike.splice(0).map((path) => ({ path, parts: subpaths(path), curved: false })));
  }
  if (gridlike.length >= 3) gridlike.forEach((path) => unread.delete(path));
  else if (value.kind === "sketch" && !categorical) lines.push(...gridlike.map((path) => ({ path, parts: subpaths(path), curved: false })));
  // A straight dashed or dotted line is a series only on two cues that a
  // reading-off line, a construction line, an asymptote or a gridline does
  // not give together: (1) one end meets an end of another line (within one
  // dash period and 2 pt, the gap a dash phase and a cap leave), as series
  // drawn from one start do; (2) the line, carried on by up to that gap past
  // its other end, reaches a label (padded as leaders' labels are) that
  // stands in a column with another label (left edges within 1 pt) set at
  // another line's end: it is named like its siblings.
  const lineEnds = lines.flatMap((line) => line.parts.flatMap((points) => [points[0], points.at(-1)]));
  const padded = (block) => {
    const [a, b, c, d] = block.box, pad = Math.max(3, (d - b) / 2);
    return [a - pad, b - pad, c + pad, d + pad];
  };
  const within = (p, [a, b, c, d]) => a <= p[0] && p[0] <= c && b <= p[1] && p[1] <= d;
  const named = (block) => loose.some((other) => other !== block && Math.abs(other.box[0] - block.box[0]) <= 1 &&
    lineEnds.some((p) => within(p, padded(other))));
  for (const candidate of candidates) {
    const points = candidate.parts[0], gap = candidate.period + 2;
    const accepted = [[points[0], points.at(-1)], [points.at(-1), points[0]]].some(([start, end]) => {
      if (!lineEnds.some((p) => distance(p, start) <= gap)) return false;
      const dir = [(end[0] - start[0]) / distance(start, end), (end[1] - start[1]) / distance(start, end)];
      const reach = Array.from({ length: Math.ceil(gap / 0.5) + 1 }, (_, i) => [end[0] + dir[0] * i * 0.5, end[1] + dir[1] * i * 0.5]);
      const labels = loose.filter((block) => reach.some((p) => within(p, padded(block))));
      return labels.length > 0 && labels.every(named);
    });
    // On a sketch, so is a long sloping one from an axis (a 45° line, a second
    // budget line; chart_series 26).
    const [start, end] = [points[0], points.at(-1)];
    const sloping = sketch && candidate.parts.length === 1 && points.length === 2 && distance(start, end) >= 0.4 * diagonal &&
      Math.min(Math.abs(start[0] - end[0]), Math.abs(start[1] - end[1])) > 5 &&
      [start, end].some((p) => axisLines.some(([a, b]) => offSegment(p, a, b) <= gap));
    // On a chart with scales, so is one from corner to corner of the plot (the
    // line of equality on a Lorenz diagram; chart_series 27).
    const across = !sketch && !categorical && candidate.parts.length === 1 && points.length === 2 && [[[x0, y1], [x1, y0]], [[x0, y0], [x1, y1]]].some((corners) =>
      corners.every((corner) => [start, end].some((p) => distance(p, corner) <= gap + 1.5)));
    // On axes named by letters, so is one from edge to edge of the grid (an asymptote).
    const atEdge = ([x, y]) => [layout.plot, layout.grid?.extent ?? layout.plot].some(([a, b, c, d]) => Math.min(Math.abs(x - a), Math.abs(x - c), Math.abs(y - b), Math.abs(y - d)) <= gap + 1.5);
    const asymptote = coordinates && !sketch && candidate.parts.length === 1 && points.length === 2 && distance(start, end) >= 0.5 * diagonal && atEdge(start) && atEdge(end);
    // So is one several of the graph's dots stand on, or one a key shows a sample of.
    const strung = sketch && candidate.parts.length === 1 && markers.filter(({ centre }) => offSegment(centre, start, end) <= 1).length >= 3;
    const sampledSo = key?.some((row) => row.dashed && row.dash?.length && kin(row.dash, candidate.path.dash));
    // So is a sloping one right across the plot, from its one side to the other (a line of best fit).
    const [near, far] = start[0] < end[0] ? [start, end] : [end, start];
    const fitted = !sketch && !categorical && candidate.parts.length === 1 && points.length === 2 && Math.abs(near[0] - x0) <= gap && Math.abs(far[0] - x1) <= gap && Math.abs(near[1] - far[1]) > 0.1 * (y1 - y0);
    if (accepted || sloping || across || asymptote || strung || sampledSo || fitted) lines.push(candidate);
  }
  // Straight lines through the markers of several series may be drawn in one
  // stroke, running out along one series and back along the next
  // (chart_series 18): each is cut at a marker where it turns back along x,
  // and pieces that would turn back there never join below.
  const several = !categorical && styles.filter((style) => plottedStyle(style).length >= MIN_MARKERS).length >= 2;
  const marked = (p) => markers.some(({ centre, size }) => distance(centre, p) <= size / 2 + 0.5);
  // So do two pieces of a sketch: lines that fan out from one point (a demand
  // line and its marginal revenue) stay apart (chart_series 26).
  // And a curve and a line that meet in a corner of the plot (chart_series 27).
  const atCorner = ([x, y]) => !categorical && Math.min(Math.abs(x - x0), Math.abs(x - x1)) <= 1 && Math.min(Math.abs(y - y0), Math.abs(y - y1)) <= 1;
  // So do lines of any graph that meet on an axis (chart_series 28).
  const met = (p) => !categorical && onAxis(p), split = several || !categorical;
  const back = (a, b, c) => (several || sketch || atCorner(b) || met(b)) && (b[0] - a[0]) * (c[0] - b[0]) < 0;
  // Two lines of a sketch drawn there and back in one stroke part where it
  // turns sharply back on itself.
  const sharp = (a, b, c) => sketch && (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) < 0;
  if (split) for (const line of lines) if (!line.dashed && (sketch || !line.curved))
    line.parts = line.parts.flatMap((points) => {
      const cuts = points.flatMap((p, i) => (i && i < points.length - 1 && back(points[i - 1], p, points[i + 1]) && (line.curved ? sharp(points[i - 1], p, points[i + 1]) : met(p) || (several && marked(p)) || sharp(points[i - 1], p, points[i + 1])) ? [i] : []));
      return [0, ...cuts].map((from, i) => points.slice(from, (cuts[i] ?? points.length - 1) + 1));
    });
  // Pieces of one line drawn as separate paths or subpaths join end to end,
  // listed in either order.
  // On a sketch a short curved piece that starts or ends where a line of its
  // width does is part of it (the last quarter of a wave drawn in pieces).
  if (sketch) for (const piece of [...small]) {
    // Shorter ones may be a dashed curve's cap (below).
    if (distance(piece.points[0], piece.points.at(-1)) < 4 || !piece.path.segments.some(([op]) => op === "C") || !lines.some((line) => line.path.lineWidth === piece.path.lineWidth && !line.dashed && line.parts.some((points) =>
      [points[0], points.at(-1)].some((p) => [piece.points[0], piece.points.at(-1)].some((q) => distance(p, q) <= 0.5))))) continue;
    small.splice(small.indexOf(piece), 1);
    lines.push({ path: piece.path, parts: [piece.points], curved: true, dashed: false, period: 0 });
  }
  for (const path of along) lines.push({ path, parts: subpaths(path), curved: false });
  const chains = [];
  for (const line of lines)
    for (const points of line.parts) {
      // A sketch's stroke may end in a dab of its pen over its own end.
      if (sketch && !line.dashed && points.length === 2 && distance(points[0], points[1]) < 1 && line.parts.some((other) => other !== points && distance(other.at(-1), points[0]) <= 0.1)) continue;
      const alike = (c) => c.width === line.path.lineWidth && c.dashed === (line.dashed || false);
      const after = chains.find((c) => alike(c) && distance(c.points.at(-1), points[0]) <= 0.5 && !back(c.points.at(-2), points[0], points[1])),
        join = after ?? chains.find((c) => alike(c) && distance(c.points[0], points.at(-1)) <= 0.5 && !back(points.at(-2), points.at(-1), c.points[1]));
      if (join) {
        if (after) join.points.push(...points.slice(1));
        else join.points.unshift(...points.slice(0, -1));
        for (const path of line.paths ?? [line.path]) join.paths.add(path);
        join.curved ||= line.curved && points.length > 2;
      } else chains.push({ points: [...points], paths: new Set(line.paths ?? [line.path]), ...(line.dash ? { dash: line.dash } : {}), curved: line.curved && points.length > 2, width: line.path.lineWidth, vertices: points.length, dashed: line.dashed || false, period: line.period });
    }
  // A solid line on a scale may change its weight near one end: the short piece that
  // ends where the long one starts, with no other there, is its own.
  if (!sketch && !categorical) for (const c of chains.filter((one) => !one.dashed && !one.curved && Math.abs(one.points.at(-1)[0] - one.points[0][0]) <= 0.15 * (x1 - x0))) {
    const met = chains.filter((d) => d !== c && [d.points[0], d.points.at(-1)].some((p) => [c.points[0], c.points.at(-1)].some((q) => distance(p, q) <= 0.5)));
    const [d] = met;
    if (met.length !== 1 || d.dashed || d.width === c.width || d.points.length < 4) continue;
    if (distance(c.points.at(-1), d.points[0]) <= 0.5 && c.points[0][0] < d.points[0][0]) d.points.unshift(...c.points.slice(0, -1));
    else if (distance(d.points.at(-1), c.points[0]) <= 0.5 && c.points.at(-1)[0] > d.points.at(-1)[0]) d.points.push(...c.points.slice(1));
    else continue;
    c.paths.forEach((path) => d.paths.add(path));
    d.vertices = d.points.length;
    chains.splice(chains.indexOf(c), 1);
  }
  // A sketch's pieces may be drawn towards each other: two (and no more) that
  // end at one point, one left of it and one right of it, are one line. Lines
  // that fan out from a point lie on one side of it and stay apart.
  for (let joined = sketch; joined;) {
    joined = false;
    const ends = chains.flatMap((c) => [[c, c.points[0], c.points.at(-1)], [c, c.points.at(-1), c.points[0]]]);
    for (const [c, at, away] of ends) {
      const met = ends.filter(([other, p]) => other !== c && distance(p, at) <= 1.3);
      if (met.length !== 1 || !chains.includes(c)) continue;
      const [[d, , beyond]] = met;
      if (d.width !== c.width || d.dashed !== c.dashed || !(away[0] < at[0] - 0.5 && at[0] + 0.5 < beyond[0])) continue;
      const left = c.points.at(-1) === at ? c.points : [...c.points].reverse(), right = distance(d.points[0], at) <= distance(d.points.at(-1), at) ? d.points : [...d.points].reverse();
      c.points = [...left, ...right.slice(1)];
      d.paths.forEach((path) => c.paths.add(path));
      c.curved ||= d.curved;
      c.vertices = c.points.length;
      chains.splice(chains.indexOf(d), 1);
      joined = true;
      break;
    }
  }
  // A dashed line's caps: the solid pieces drawn apart at its ends (where
  // the dash pattern would leave the end open), each no longer than one dash
  // period, of the line's width, starting within one period (and a line
  // width) beyond its end and running on away from it. On a straight line a
  // cap lies on its line (within 1 pt); a dot cap has no length. A cap may
  // also be the first or last step of another line drawn in the same path,
  // where that line doubles back (turns by over 90°) from it (chart_series
  // 12). Where lines start together, each end takes its nearest cap, each
  // cap one end.
  const length = (points) => points.slice(1).reduce((sum, p, i) => sum + distance(p, points[i]), 0);
  const doubled = (c, e) => {
    const q = e ? [...c.points].reverse() : c.points;
    return q.length >= 3 && Math.abs(turnAt(q[0], q[1], q[2])) > 90 ? [q[0], q[1]] : null;
  };
  const pairs = [];
  for (const chain of chains.filter((c) => c.dashed))
    for (const end of [0, 1]) {
      const pts = end ? chain.points : [...chain.points].reverse(), tip = pts.at(-1), back = pts.at(-2);
      const out = [tip[0] - back[0], tip[1] - back[1]], norm = Math.hypot(...out) || 1;
      const ahead = (p) => ((p[0] - tip[0]) * out[0] + (p[1] - tip[1]) * out[1]) / norm;
      const off = (p) => Math.abs(out[0] * (p[1] - tip[1]) - out[1] * (p[0] - tip[0])) / norm;
      const others = chains.filter((c) => c !== chain && !c.dashed && c.width === chain.width);
      const caps = [...small.filter((c) => Math.abs((c.path.lineWidth ?? 0) - chain.width) <= 0.01).map((c) => ({ ...c, chain: null, key: c.path })),
        ...others.map((c) => ({ path: null, points: c.points, chain: c, key: c })),
        ...(chain.curved ? [] : others.flatMap((c) => [0, 1].map((e) => [e, doubled(c, e)]).filter(([, piece]) => piece)
          .map(([e, piece]) => ({ path: null, points: piece, chain: c, piece: e, key: c }))))];
      for (const cap of caps) {
        if (length(cap.points) > chain.period + 0.1) continue;
        const p = distance(cap.points[0], tip) <= distance(cap.points.at(-1), tip) ? cap.points : [...cap.points].reverse();
        if (!chain.curved && p.some((point) => off(point) > 1)) continue;
        if (distance(p[0], tip) <= chain.period + chain.width && ahead(p[0]) >= -0.5 && (length(p) < 0.1 || ahead(p.at(-1)) > ahead(p[0])))
          pairs.push({ chain, end, cap, ordered: p, gap: distance(p[0], tip) });
      }
    }
  const taken = new Set(), ended = new Map();
  for (const { chain, end, cap, ordered } of pairs.sort((a, b) => a.gap - b.gap)) {
    if (taken.has(cap.key) || ended.get(chain)?.has(end) || (cap.chain && !chains.includes(cap.chain))) continue;
    taken.add(cap.key);
    ended.set(chain, new Set([...(ended.get(chain) ?? []), end]));
    if (end) chain.points.push(...ordered);
    else chain.points.unshift(...[...ordered].reverse());
    if (cap.chain && cap.piece !== undefined) {
      // The step stays drawn in the other line's path; that line loses it.
      if (cap.piece) cap.chain.points.pop();
      else cap.chain.points.shift();
    } else if (cap.chain) {
      cap.chain.paths.forEach((path) => chain.paths.add(path));
      chains.splice(chains.indexOf(cap.chain), 1);
    } else {
      chain.paths.add(cap.path);
      small.splice(small.indexOf(small.find((c) => c.path === cap.path)), 1);
    }
  }
  // A sketch's straight dashed line with its caps is one straight line.
  if (!categorical) for (const chain of chains) if (chain.dashed && !chain.curved && chain.points.length > 2 &&
    chain.points.every((p) => offSegment(p, chain.points[0], chain.points.at(-1)) <= 0.5)) chain.points = [chain.points[0], chain.points.at(-1)];
  // Over a categorical axis (chart_series 9) a line or curve counts only when
  // it reaches across two or more category centres and is not level: bar
  // outlines, stacked-bar rules, error bars, key samples and gridline pieces
  // stay unread.
  if (categorical) {
    const k = categorical.orientation === "x" ? 0 : 1, centres = layout.axes[categorical.key]?.categories ?? [];
    const kept = chains.filter(({ points }) => {
      const along = points.map((p) => p[k]), value = points.map((p) => p[1 - k]);
      const [lo, hi] = [Math.min(...along), Math.max(...along)];
      return across && centres.filter((c) => lo - 0.5 <= c && c <= hi + 0.5).length >= 2 && Math.max(...value) - Math.min(...value) > 1;
    });
    chains.splice(0, chains.length, ...kept);
  }
  // A line through its own markers is no hatching: each marker style of
  // several allows one more.
  const readable = chains.length <= MAX_LINES + (several ? styles.filter((style) => plottedStyle(style).length >= MIN_MARKERS).length : 0);

  // 4. Series: one per marker style with enough markers, one per line.
  const series = [], seriesLayout = {}, seriesPaints = {}, regions = [], links = chart.links.map((link) => ({ ...link }));
  const explained = new Set();
  const add = (entry, box, width, marker, sourcePaths) => {
    const key = "s" + (series.length + 1);
    series.push({ key, ...entry, read_from: "plotted" });
    seriesLayout[key] = { box: box.map((v) => round(v)), width: round(width), ...(marker ? { marker_pt: round(marker) } : {}) };
    seriesPaints[key] = [...sourcePaths].map((p) => p.seqno);
    regions.push(box);
    sourcePaths.forEach((p) => explained.add(p));
    return key;
  };
  const boxOf = (points, pad = 0) => [
    Math.min(...points.map((p) => p[0])) - pad, Math.min(...points.map((p) => p[1])) - pad,
    Math.max(...points.map((p) => p[0])) + pad, Math.max(...points.map((p) => p[1])) + pad,
  ];
  // A band is an area between two edges: the top of the one below it, or the axis, and its own.
  for (const band of bands?.series ?? []) {
    const shape = band.key;
    band.key = add({ kind: "area", points: band.top.map(toData), base: band.foot.map(toData), shapes: [shape] }, boxOf(band.points), band.width, null, band.paths);
    if (laidIn(band.fill)) seriesLayout[band.key].pattern = patterns.kinds[laidIn(band.fill).kind];
    else seriesLayout[band.key].fill = band.fill;
  }
  for (const bars of barred?.series ?? []) {
    // Error bars on bar tops: [low, high] on the value axis, parallel to the bars.
    // Horizontal bars (chart_series 10): on the x axis, at the bars' ends.
    const flat = barred.level || categorical?.orientation === "y", numeric = flat ? sx : sy;
    const found = (bars.tops ?? []).map((top) => top && errors.byMarker.get(top));
    const value = (pos) => snap(numeric.at(pos), numeric);
    const end = (pos) => snap(numeric.at(pos), fine(numeric));
    const errorList = found.some(Boolean) ? found.map((bar, i) => bar ? errorRange(bar.ends.map(end), value(bars.tops[i].centre[flat ? 0 : 1])) : null) : null;
    const ends = found.flatMap((bar) => bar?.ends ?? []);
    const box = !ends.length ? bars.box : flat ? [Math.min(bars.box[0], ...ends), bars.box[1], Math.max(bars.box[2], ...ends), bars.box[3]]
      : [bars.box[0], Math.min(bars.box[1], ...ends), bars.box[2], bars.box[3]];
    const key = add({ kind: "bars", ...(barred.level ? { category_axis: "axis:y" } : {}), bars: bars.entries, ...(errorList ? { errors: errorList } : {}) }, box, bars.width, null,
      [...bars.paths, ...found.flatMap((bar) => bar?.paths ?? [])]);
    if (laidIn(bars.fill)) seriesLayout[key].pattern = patterns.kinds[laidIn(bars.fill).kind];
    else if (bars.fill) seriesLayout[key].fill = bars.fill;
    if (errorList) {
      const drawn = found.filter(Boolean);
      seriesLayout[key].error_cap_pt = round(Math.max(...drawn.map((bar) => bar.cap)));
      const width = Math.max(...drawn.map((bar) => bar.width));
      if (round(width) !== seriesLayout[key].width) seriesLayout[key].error_width = round(width);
    }
    // Where each bar stands across the category axis (page points), as printed.
    if (bars.spans) seriesLayout[key].bars = bars.spans.map((span) => span.map((v) => round(v)));
    bars.key = key;
  }
  // Where a square or triangle stands (chart_series 7): at the one vertex of
  // a read line inside its box, where a line runs through it; else a
  // square's centre, and a triangle's box centre only when its centroid
  // reads the same value (printers use either), or where the middles of its
  // chart's error bars show which one is used (chart_series 16). Otherwise it
  // stays unread.
  // A curve's points are only where it was sampled, and a fitted curve passes its
  // markers by: they mark places when the curve has one at the middle of every
  // marker of a style.
  const middleOf = ({ box: [a, b, c, d] }, p) => Math.abs(p[0] - (a + c) / 2) <= 0.5 && b - 0.5 <= p[1] && p[1] <= d + 0.5;
  const bends = new Map((readable ? styles : []).map((style) => {
    const mates = plottedStyle(style).filter((m) => m.box);
    return [style, chains.filter((chain) => chain.curved && mates.every((m) => chain.points.some((p) => middleOf(m, p)))).flatMap((chain) => chain.points)];
  }));
  const vertices = readable ? chains.filter((chain) => !chain.curved).flatMap((chain) => chain.points) : [];
  const centroid = (m) => [m.centre[0], m.box[1] + (2 / 3) * (m.box[3] - m.box[1])];
  const byBars = markers.filter((m) => m.style === "triangle" && errors.byMarker.get(m)?.ends.length === 2).map((m) => {
    const { ends } = errors.byMarker.get(m), middle = (ends[0] + ends[1]) / 2, off = [m.centre, centroid(m)].map((p) => Math.abs(p[1] - middle));
    return off[0] <= 0.15 && off[1] >= 0.4 ? 1 : off[1] <= 0.15 && off[0] >= 0.4 ? 2 : 0;
  }).filter(Boolean);
  const useBars = byBars.length && byBars.every((v) => v === byBars[0]) ? byBars[0] : 0;
  const holds = ({ box: [a, b, c, d] }, p) => a - 0.5 <= p[0] && p[0] <= c + 0.5 && b - 0.5 <= p[1] && p[1] <= d + 0.5;
  // One mark in line with a box plot, past its whisker.
  const beyondBox = (m) => (chart.box_plots ?? []).some(({ at, lo, hi }) => Math.abs(m.centre[0] - (lo + hi) / 2) <= 1.5 && (m.centre[1] < at[0] || m.centre[1] > at[4]));
  const placed = (m) => {
    if (!["square", "triangle"].includes(m.style) || beyondBox(m)) return m.centre;
    const [bx0, by0, bx1, by1] = m.box;
    const within = [...vertices, ...(bends.get(styleOf(m)) ?? []).filter((p) => middleOf(m, p))].filter((p) => bx0 - 0.5 <= p[0] && p[0] <= bx1 + 0.5 && by0 - 0.5 <= p[1] && p[1] <= by1 + 0.5)
      .filter((p, i, list) => list.findIndex((q) => distance(p, q) <= 0.1) === i);
    if (within.length === 1) return within[0];
    if (m.style === "square") return m.centre;
    // Several lines cross the triangle: its own is the only one with a vertex
    // in every triangle of its style (chart_series 18).
    if (within.length > 1) {
      const mates = markers.filter((other) => styleOf(other) === styleOf(m));
      const own = mates.length < MIN_MARKERS ? [] : chains.filter((chain) => mates.every((other) => chain.points.some((p) => holds(other, p))));
      const at = own.length === 1 ? own[0].points.filter((p) => holds(m, p)) : [];
      if (at.length === 1) return at[0];
    }
    if (useBars) return useBars === 1 ? m.centre : centroid(m);
    const same = (a, b) => toData(a).every((v, k) => v === toData(b)[k]);
    return same(m.centre, centroid(m)) ? m.centre : null;
  };
  // Lines told apart in the key by their dashes alone, with one kind of marker on
  // them all: each marker belongs to the line it stands on (chart_series 48).
  for (const [style, rows] of Map.groupBy((key ?? []).filter((row) => row.mark && row.stroke), (row) => styleOf(row.mark))) {
    const own = rows.map((row) => chains.filter((chain) => Boolean(chain.dashed) === Boolean(row.dashed) && (!row.dashed || rows.filter((one) => one.dashed).length === 1 || kin(row.dash, dashOf(chain)))));
    // A line printed in pieces runs on from one to the next along x.
    const runs = own.map((list) => list.map(({ points: line }) => [line[0], line.at(-1)].sort((p, q) => p[0] - q[0])).sort((p, q) => p[0][0] - q[0][0]));
    if (rows.length < 2 || runs.some((list) => !list.length || list.some(([from], i) => i && distance(from, list[i - 1][1]) > 3)) || new Set(own.flat()).size !== own.flat().length) continue;
    const mine = plottedStyle(style), at = mine.map((m) => own.findIndex((list) => list.some((chain) => offLine(m.centre, chain.points) <= 1)));
    if (at.includes(-1) || rows.some((_, i) => !at.includes(i))) continue;
    mine.forEach((m, i) => { m.group = at[i]; });
    rows.forEach((row, i) => { row.mark.group = i; });
    styles.push(...rows.map((row) => styleOf(row.mark)));
  }
  const plotted = [], keyStyles = new Map();
  // One or two dots count when each stands on a read line with its own point
  // label beside it ("X" and "Y" on a demand curve; chart_series 18).
  // On axes named by letters alone, one anywhere on the grid (chart_series 38).
  const lettered = (m) => m.style === "dot" && readable && (coordinates || chains.some((chain) => offLine(m.centre, chain.points) <= 1)) &&
    loose.filter((label) => (POINT_LABEL.test(String(text.get(label) ?? "").trim()) || PLACE.test(String(text.get(label) ?? "").trim()) ||
      // Or words set level just beside it (chart_series 38).
      (/^\p{L}{3}[\p{L}\p{N} ]*$/u.test(String(text.get(label) ?? "").trim()) && label.box[3] - label.box[1] <= 20 && label.box[1] <= m.centre[1] && m.centre[1] <= label.box[3])) &&
      boxDistance(label.box, m.centre) <= Math.max(label.box[3] - label.box[1], m.size)).length === 1;
  // A single dot where a line starts or ends is its first or last point.
  const atEnd = (m) => m.style === "dot" && readable && chains.some(({ points }) => [points[0], points.at(-1)].some((p) => distance(p, m.centre) <= 1));
  for (const style of styles) {
    const found = plottedStyle(style).filter((m) => (m.at = placed(m)));
    // A marker that cannot be placed stays unread, with its error bar.
    for (const m of plottedStyle(style)) if (!m.at) for (const path of [...m.paths, ...(errors.byMarker.get(m)?.paths ?? [])]) unread.add(path);
    // On a sketch one dot is a named point, not a series' stray marker.
    // One or two crosses are still points somebody plotted (chart_series 38).
    if (!found.length || (!sketch && found.length < MIN_MARKERS && !found.every((m) => lettered(m) || atEnd(m) || beyondBox(m)) && !(["cross", "plus"].includes(style) && !categorical))) continue;
    plotted.push(...found);
    keyStyles.set(style, "s" + (series.length + 1));
    found.sort((a, b) => a.at[0] - b.at[0]);
    const size = Math.max(...found.map((m) => m.size));
    // Error bars: [low, high] on the y axis, parallel to the points (null where none).
    const bars = found.map((m) => errors.byMarker.get(m));
    const ends = bars.flatMap((bar, i) => (bar?.ends ?? []).map((y) => [found[i].at[0], y]));
    const key = add({ kind: "points", marker: found[0].style, points: found.map((m) => toData(m.at)),
      ...(ends.length ? { errors: bars.map((bar, i) => !bar ? null : errorRange(bar.ends.map((y) => snap(sy.at(y), fine(sy))), toData(found[i].at)[1])) } : {}) },
    boxOf([...found.map((m) => m.at), ...ends], size / 2), found[0].width || Math.max(...found.map((m) => m.width)), size,
    [...found.flatMap((m) => m.paths), ...bars.flatMap((bar) => bar?.paths ?? [])]);
    seriesLayout[key].points = found.map((m) => m.at.map((v) => round(v, 2)));
    if (found[0].fill) seriesLayout[key].fill = found[0].fill;
    // How far a triangle's apex and base stand from its point.
    if (found[0].style === "triangle") seriesLayout[key].rise_pt = [1, 3].map((k) => {
      const off = found.map((m) => m.box[k] - m.at[1]).sort((a, b) => a - b);
      return round(off[Math.floor(off.length / 2)], 2);
    });
    if (ends.length) {
      const drawn = bars.filter(Boolean);
      seriesLayout[key].error_cap_pt = round(Math.max(...drawn.map((bar) => bar.cap)));
      const width = Math.max(...drawn.map((bar) => bar.width));
      if (round(width) !== seriesLayout[key].width) seriesLayout[key].error_width = round(width);
    }
  }
  const lineKeys = [];
  if (readable)
    for (const chain of chains) {
      let points = chain.points;
      if (points[0][0] > points.at(-1)[0]) points = [...points].reverse();
      const length = points.slice(1).reduce((sum, p, i) => sum + distance(p, points[i]), 0);
      const curve = chain.curved || (chain.vertices >= 15 && length / (chain.vertices - 1) < 0.04 * Math.hypot(x1 - x0, y1 - y0));
      // Dense curves keep at most about 120 points, one that rises and falls many times 24 for each turn.
      const turns = curve ? points.filter((p, i) => i && i < points.length - 1 && (p[1] - points[i - 1][1]) * (points[i + 1][1] - p[1]) < 0).length : 0, most = Math.max(120, Math.min(400, 24 * turns));
      if (curve && points.length > most) points = points.filter((_, i) => i % Math.ceil(points.length / most) === 0 || i === points.length - 1);
      const tight = curve && chain.curved && points.length <= most / 3 && tightBends(points, chain.paths);
      if (tight) points = tight;
      const read = points.map((p) => [toData(p), p]).filter(([p], i, list) => !i || p[0] !== list[i - 1][0][0] || p[1] !== list[i - 1][0][1]), data = read.map(([p]) => p);
      if (data.length < 2) continue;
      const strung = [...chain.paths].flatMap((path) => beads.get(path) ?? []);
      const key = add({ kind: curve ? "curve" : "line", ...(categorical ? { category_axis: categorical.key } : {}), points: data }, boxOf(chain.points), chain.width, null, [...chain.paths, ...strung.map(({ path }) => path)]);
      if (strung.length) seriesLayout[key].beads = { size: round(strung[0].size), at: strung.flatMap(({ at }) => at) };
      // Where each point is printed: the values are rounded, the drawn line is not.
      read.at(-1)[1] = points.at(-1);
      seriesLayout[key].points = read.map(([, p]) => p.map((v) => round(v, 2)));
      // The long straight stretches of a line that is part curve, by the point each starts at.
      const strokes = curve && chain.curved ? [...chain.paths].filter((path) => path.segments?.some(([op]) => op === "C")).flatMap((path) => mixedSegments(path)).filter(([from, to, bent]) => !bent && distance(from, to) >= 8) : [];
      const straight = strokes.length ? read.flatMap(([, p], i) => (read[i + 1] && strokes.some(([from, to]) => [[from, to], [to, from]].some(([a, b]) => distance(a, p) <= 0.5 && distance(b, read[i + 1][1]) <= 0.5)) ? [i] : [])) : [];
      if (straight.length) seriesLayout[key].straight = straight;
      if (tight) seriesLayout[key].smooth = true;
      const pieces = curve && chain.curved && printedPieces(points, chain.paths, chain.dashed);
      if (pieces) seriesLayout[key].pieces = pieces;
      if (chain.dashed) seriesLayout[key].dashed = chain.dashed;
      // Its dashes as printed, which tell one dashed line from another.
      const dash = chain.dashed === true && dashOf(chain);
      if (dash && dash.every((v) => v > 0)) seriesLayout[key].dash = dash.map((v) => round(v, 2));
      lineKeys.push([key, chain]);
    }

  // The key's rows name the plotted series, or its ink stays unread.
  // A shaded area is a series where the key names its tint (chart_series 41).
  const tinted = new Map();
  for (const { fill } of key?.filter((row) => row.fill) ?? []) {
    const own = shapes.filter((shape) => shape.filled && shape.fill === fill), edge = !categorical && readable && areaEdge(own, y1);
    if (edge) tinted.set(fill, { own, edge });
  }
  const keyed = key && matchKey(key, keyStyles, styleOf, lineKeys, seriesLayout, tinted);
  for (const { row, keys } of keyed ?? []) if (row.fill) {
    const { own, edge } = tinted.get(row.fill);
    keys[0] = add({ kind: "area", points: edge.map(toData).filter((p, i, all) => !i || String(p) !== String(all[i - 1])), shapes: own.map((shape) => shape.key) }, boxOf(own.flatMap(({ points }) => points)), 0, null, []);
    seriesLayout[keys[0]].fill = row.fill;
  }
  if (key && !keyed) for (const path of keyInk) unread.add(path);
  for (const { row, keys } of keyed ?? []) {
    for (const k of keys) series.find((s) => s.key === k).label = row.text;
    for (const link of links.filter((l) => l.role === "label" && (l.block === row.label || row.rest?.includes(l.block)))) Object.assign(link, { role: "series_label", key: keys[0] });
  }

  for (const [path, label] of levels) {
    const [key] = lineKeys.find(([, chain]) => chain.paths.has(path)) ?? [], link = key && links.find((l) => l.role === "label" && l.block === label);
    if (!link) continue;
    series.find((s) => s.key === key).label = String(text.get(label)).trim();
    link.role = "series_label";
    link.key = key;
  }

  // 5. Where two or more lines are drawn, a label set at the end of exactly
  // one of them, or a label in words just over its highest point (chart_series
  // 11: "enzyme X"; a lone letter there names the point), names it ("A", "B"). One line's end label may name a
  // point, so it stays a plain label.
  const free = links.filter((link) => link.role === "label");
  // Just right of a line's end and level with it counts too, up to three quarters of a line away.
  const besideEnd = ([a, b, , d], [px, py]) => px <= a && a - px <= 0.75 * Math.min(d - b, 14) && b <= py && py <= d;
  for (const link of free) {
    const label = link.block;
    if (lineKeys.length < 2 || label.leader_anchor) continue;
    // Over a peak only words name a line: a lone letter there names the point.
    const top = (points) => points.reduce((a, b) => (b[1] < a[1] ? b : a)),
      worded = !POINT_LABEL.test(String(text.get(label) ?? "").trim());
    // A letter at the end of a line of named dots is its last dot's.
    const dotted = ({ points, dashed }) => sketch && dashed && !worded && points.length === 2 && markers.filter(({ centre }) => offSegment(centre, ...points) <= 1).length >= 3;
    const claims = lineKeys.filter(([, chain]) => !dotted(chain) && [chain.points[0], chain.points.at(-1), ...(worded ? [top(chain.points)] : [])].some(([px, py]) =>
      (label.box[0] - 4 <= px && px <= label.box[2] + 4 && label.box[1] - 4 <= py && py <= label.box[3] + 4) || (worded && besideEnd(label.box, [px, py]))));
    if (claims.length !== 1) continue;
    // A letter beside a dot where that line ends on another is the dot's.
    if (!worded && markers.some(({ style, centre }) => style === "dot" && boxDistance(label.box, centre) <= 6 && [claims[0][1].points[0], claims[0][1].points.at(-1)].some((p) => distance(p, centre) <= 1) &&
      lineKeys.filter(([, { points }]) => offLine(centre, points) <= 1).length > 1)) continue;
    const [key] = claims[0], entry = series.find((s) => s.key === key);
    if (entry.label || free.some((other) => other !== link && other.key === key)) continue;
    const printed = String(text.get(label) ?? "").trim();
    if (!printed) continue;
    entry.label = printed;
    link.role = "series_label";
    link.key = key;
  }
  // Labels stacked beside as many line ends, each label reaching more than
  // one of them (ends drawn closer than a line of text), name those lines in
  // vertical order (chart_series 12): every label must reach its own line.
  const near = (box, [px, py]) => box[0] - 4 <= px && px <= box[2] + 4 && box[1] - 4 <= py && py <= box[3] + 4;
  const open = lineKeys.filter(([key]) => !series.find((s) => s.key === key).label);
  const crowded = free.filter((link) => link.role === "label" && !link.block.leader_anchor && String(text.get(link.block) ?? "").trim() &&
    open.filter(([, chain]) => [chain.points[0], chain.points.at(-1)].some((p) => near(link.block.box, p))).length > 1);
  const endOf = ([, chain]) => {
    const at = [chain.points[0], chain.points.at(-1)].filter((p) => crowded.some((link) => near(link.block.box, p)));
    return at.length === 1 ? at[0] : null;
  };
  const reached = open.filter(endOf);
  if (lineKeys.length >= 2 && crowded.length >= 2 && reached.length === crowded.length && open.filter(([, chain]) =>
    crowded.some((link) => [chain.points[0], chain.points.at(-1)].some((p) => near(link.block.box, p)))).length === reached.length) {
    const labels = [...crowded].sort((a, b) => a.block.box[1] - b.block.box[1]);
    const lines = [...reached].sort((a, b) => endOf(a)[1] - endOf(b)[1]);
    if (labels.every((link, i) => !i || link.block.box[1] >= labels[i - 1].block.box[3] - 0.5) &&
      labels.every((link, i) => near(link.block.box, endOf(lines[i]))))
      labels.forEach((link, i) => {
        const [key] = lines[i];
        series.find((s) => s.key === key).label = String(text.get(link.block)).trim();
        link.role = "series_label";
        link.key = key;
      });
  }

  // Names printed beside their lines, away from the ends (chart_series 18):
  // as many labels in words inside the plot as unnamed lines, each within two
  // and a half of its own heights of one line, at least twice as near to it as
  // to any other, and no two on one line.
  const unnamed = lineKeys.filter(([key]) => !series.find((s) => s.key === key).label);
  const level = (box) => box[3] - box[1], words = free.filter((link) => link.role === "label" && !link.block.leader_anchor &&
    level(link.block.box) <= 20 && /\p{L}{3}/u.test(String(text.get(link.block) ?? "")) &&
    inside([(link.block.box[0] + link.block.box[2]) / 2, (link.block.box[1] + link.block.box[3]) / 2]));
  if (value.kind !== "sketch" && lineKeys.length >= 2 && words.length === unnamed.length) {
    const beside = words.map((link) => {
      const near = lineKeys.map(([key, chain]) => ({ key, chain, off: lineGap(link.block.box, chain.points) })).sort((p, q) => p.off - q.off);
      return near[0].off <= 2.5 * level(link.block.box) && near[1].off >= Math.max(2 * near[0].off, near[0].off + level(link.block.box) / 2) &&
        unnamed.some(([key]) => key === near[0].key) ? near[0] : null;
    });
    if (beside.every(Boolean) && new Set(beside.map(({ key }) => key)).size === beside.length)
      beside.forEach(({ key, chain }, i) => {
        const printed = String(text.get(words[i].block)).trim();
        // The points the line runs through carry its name too.
        const points = series.filter((s) => s.kind === "points" && !s.label && seriesLayout[s.key].points.every((p) => offLine(p, chain.points) <= 1));
        for (const entry of [series.find((s) => s.key === key), ...(points.length === 1 ? points : [])]) entry.label = printed;
        words[i].role = "series_label";
        words[i].key = key;
      });
  }
  // The only line of a graph is named by the only equation printed beside it.
  const equations = free.filter((link) => link.role === "label" && CURVE_EQUATION.test(String(text.get(link.block) ?? "").trim()));
  if (lineKeys.length === 1 && equations.length === 1 && lineGap(equations[0].block.box, lineKeys[0][1].points) <= 2.5 * level(equations[0].block.box)) {
    const [key] = lineKeys[0], entry = series.find((s) => s.key === key);
    if (!entry.label) {
      entry.label = String(text.get(equations[0].block)).trim().replace(/\s*=\s*/, " = ");
      equations[0].role = "series_label";
      equations[0].key = key;
    }
  }

  // So are several, each by its own equation, and a line by the words "line …" or
  // "… curve" set along it, nearer to it than to any other (chart_series 38).
  // On a sketch, equations alone.
  if (lineKeys.length > 1) {
    const said = free.filter((link) => link.role === "label" && !link.block.leader_anchor && (CURVE_EQUATION.test(String(text.get(link.block) ?? "").trim()) || (!sketch && /\b(?:line|curve)\b/i.test(String(text.get(link.block) ?? ""))))), high = ({ block }) => level(block.box);
    const nearest = said.map((link) => lineKeys.map(([key, chain]) => ({ key, off: lineGap(link.block.box, chain.points) })).sort((p, q) => p.off - q.off))
      .map(([first, second], i) => (first.off <= high(said[i]) && second.off >= Math.max(2 * first.off, first.off + high(said[i]) / 4) && !series.find((s) => s.key === first.key).label ? first.key : null));
    said.forEach((link, i) => {
      if (!nearest[i] || nearest.filter((key) => key === nearest[i]).length > 1) return;
      series.find((s) => s.key === nearest[i]).label = String(text.get(link.block)).trim().replace(/\s*=\s*/, " = ");
      Object.assign(link, { role: "series_label", key: nearest[i] });
    });
  }

  // A name set in two pieces ("y =" and "f(x)") is both of them.
  for (const entry of series.filter(({ label }) => /=$/.test(label ?? ""))) {
    const start = links.find((link) => link.role === "series_label" && link.key === entry.key && /=$/.test(String(text.get(link.block) ?? "").trim())), [, b, c, d] = start?.block.box ?? [];
    const next = start && links.filter(({ role, block: { box } }) => role === "label" && box && box[0] >= c - 1 && box[0] - c <= 0.6 * (d - b) && Math.abs(box[1] + box[3] - b - d) <= (d - b) / 2);
    if (next?.length !== 1) continue;
    entry.label += " " + String(text.get(next[0].block)).trim();
    Object.assign(next[0], { role: "series_label", key: entry.key });
  }

  // A letter past the end of an axis that has its title is the name of the one
  // line that ends there ("D").
  const [only] = lineKeys.length === 1 ? lineKeys : [], entryOnly = only && series.find((s) => s.key === only[0]), xAxis = value.axes.find((a) => a.orientation === "x");
  if (entryOnly && !entryOnly.label && !sketch && xAxis?.symbol && (xAxis.quantity || xAxis.title)) {
    const link = links.find((l) => l.role === "axis_caption" && l.key === "axis:x" && String(text.get(l.block) ?? "").trim() === xAxis.symbol && l.block.box &&
      !plotted.some((m) => boxDistance(l.block.box, m.centre) <= l.block.box[3] - l.block.box[1]) && boxDistance(l.block.box, only[1].points.reduce((p, q) => (q[0] > p[0] ? q : p))) <= l.block.box[3] - l.block.box[1]);
    if (link) {
      entryOnly.label = xAxis.symbol;
      delete xAxis.symbol;
      delete layout.axes["axis:x"].symbol_at;
      Object.assign(link, { role: "series_label", key: only[0] });
    }
  }

  // 6. A key beside bars: swatches outside the plot, each with one label just
  // right of it, one per bar series, matched by paint ("Key:" is its title).
  // Failing that, a key printed as separate small figures near the chart.
  const legend = bands ? keyOf(bands.series, free, paths.filter((path) => path.bbox && !used.has(path.seqno) && !overlaps(path.bbox)), text, patterns) : barred && (keyOf(barred.series, free, paths.filter((path) => path.bbox && !used.has(path.seqno) &&
    around[0] <= path.bbox[0] && path.bbox[2] <= around[2] && around[1] <= path.bbox[1] && path.bbox[3] <= around[3] &&
    (!overlaps(path.bbox) || barred.floating.has(path))), text, patterns) ?? separateKey(barred.series, block, siblings, paths, used, text, patterns) ?? looseKey(barred.series, block, siblings, paths, used, text, patterns) ?? looseKey(barred.series, block, siblings, paths, used, text, patterns, 80));
  // A key of points and lines records where each series' sample is printed.
  const keyTitles = keyed ? free.filter((link) => link.role === "label" && KEY_TITLE.test(String(text.get(link.block) ?? "").trim())) : [];
  // One set loose just outside the figure, over or beside the key's rows, is its title too.
  const heads = keyed && !keyTitles.length ? keyed.map(({ row }) => row.label.box) : legend && !legend.title ? legend.entries.map(({ link }) => link.block.box) : [];
  const titled = heads.length ? siblings.filter((other) => other.kind === "text" && !other.owner && other.box && KEY_TITLE.test(String(text.get(other) ?? "").trim()) &&
    heads.some((box) => Math.max(other.box[0] - box[2], box[0] - other.box[2], box[1] - other.box[3], other.box[1] - box[3]) <= 2 * (box[3] - box[1]))) : [];
  if (titled.length === 1) {
    const link = { role: "label", block: titled[0], key: "" };
    if (keyed) keyTitles.push(link);
    else legend.title = link;
    links.push(link);
  }
  // Open markers painted with paper hide the line under them.
  for (const { key, marker } of series) if (["circle", "square", "triangle", "diamond"].includes(marker) && !seriesLayout[key].fill && seriesLayout[key].points?.every((p) => paths.some((path) => path.bbox && path.paint !== "stroke" && white(path) &&
    distance(p, [(path.bbox[0] + path.bbox[2]) / 2, (path.bbox[1] + path.bbox[3]) / 2]) <= (marker === "circle" ? 0.4 : 0.25 * seriesLayout[key].marker_pt) && Math.abs(path.bbox[2] - path.bbox[0] - seriesLayout[key].marker_pt) <= 1.5))) seriesLayout[key].fill = "#ffffff";
  // Which of them lie over the others is the order the page paints them in.
  const dotted = series.filter(({ kind }) => kind === "points");
  if (dotted.length > 1 && dotted.some(({ key }) => seriesLayout[key].fill === "#ffffff"))
    // Where two of them lie on each other, that place decides; else their first.
    dotted.map(({ key, marker }) => ({ key, first: seriesPaints[key].reduce((a, b) => Math.min(a, b), Infinity),
      marks: plotted.filter((m) => m.style === marker && seriesLayout[key].points.some((p) => distance(p, m.centre) <= 0.1)) })).sort((a, b) => {
      for (const m of a.marks) for (const o of b.marks) if (m !== o && distance(m.centre, o.centre) <= m.size / 2) return m.paths[0].seqno - o.paths[0].seqno;
      return a.first - b.first;
    })
      .forEach(({ key }, i) => { seriesLayout[key].painted = i + 1; });
  const sampled = keyed && { title: keyTitles.length === 1 ? keyTitles[0] : null,
    boxes: Object.fromEntries(keyed.flatMap(({ row, keys }) => keys.map((k) => [k, series.find((s) => s.key === k).kind === "points" ? row.marker : row.swatch ?? row.stroke]))),
    lines: keyed.flatMap(({ row, keys }) => (row.lines ? keys.map((k) => [k, row.lines]) : [])),
    beads: keyed.flatMap(({ row, keys }) => (row.beads ? keys.map((k) => [k, row.beads.at]) : [])),
    bars: keyed.flatMap(({ row, keys }) => (row.bar ? keys.filter((k) => series.find((s) => s.key === k).kind === "points").map((k) => [k, row.bar]) : [])),
    marks: keyed.flatMap(({ row, keys }) => (row.marks ? keys.filter((k) => series.find((s) => s.key === k).kind === "points").map((k) => [k, row.marks]) : [])) };
  if (sampled?.title) {
    sampled.title.role = "legend";
    sampled.title.key = "legend";
  }
  // Points over the bars have their row in the bars' key too (chart_series 40).
  const bare = legend && !legend.separate ? series.filter((entry) => entry.kind === "points" && !entry.label) : [];
  if (bare.length) for (const link of free.filter((one) => one.role === "label" && !legend.entries.some((entry) => entry.link === one || entry.also === one) && legend.title !== one)) {
    const [a, b, , d] = link.block.box, high = d - b, middleY = (b + d) / 2;
    if (!legend.entries.some((entry) => Math.abs(entry.link.block.box[0] - a) <= 1.5)) continue;
    const { markers: found } = findMarkers(paths.filter((path) => path.bbox && !used.has(path.seqno) && path.bbox[0] >= a - 5 * high && path.bbox[2] <= a + 1 && path.bbox[1] >= b - 3 && path.bbox[3] <= d + 3), ([, y]) => Math.abs(y - middleY) <= high / 3);
    const like = found.length === 1 ? bare.filter((entry) => !entry.label && entry.marker === found[0].style) : [];
    if (like.length !== 1) continue;
    const [x, y] = found[0].centre, r = found[0].size / 2;
    legend.entries.push({ series: like[0], swatch: [x - r, y - r, x + r, y + r], text: String(text.get(link.block) ?? "").replace(/\s+/g, " ").trim(), link });
    like[0].label = legend.entries.at(-1).text;
  }
  // So has the one line over them, beside a short stroke like it: level, or from
  // one dot to another where dots stand along the line.
  const [unkeyed, ...unkeyedMore] = legend && !legend.separate ? series.filter((entry) => ["line", "curve"].includes(entry.kind) && !entry.label) : [];
  if (unkeyed && !unkeyedMore.length) {
    const rows = free.filter((one) => one.role === "label" && !legend.entries.some((entry) => entry.link === one || entry.also === one || Math.abs(entry.link.block.box[0] - one.block.box[0]) > 1.5) && legend.title !== one).map((link) => {
      const [a, b, , d] = link.block.box, sample = paths.filter((path) => path.bbox && !used.has(path.seqno) && path.paint === "stroke" && path.bbox[3] - path.bbox[1] <= (strung.length >= MIN_MARKERS && path.segments.length === 2 ? 0.6 * (d - b) : 0.3) && path.bbox[2] - path.bbox[0] >= 8 &&
        path.bbox[2] <= a + 1 && a - path.bbox[0] <= 60 && b <= path.bbox[1] && path.bbox[3] <= d && Math.abs(path.lineWidth - seriesLayout[unkeyed.key].width) <= 0.1);
      return sample.length === 1 ? { link, sample: sample[0] } : null;
    }).filter(Boolean);
    if (rows.length === 1) {
      const [{ link, sample }] = rows, [a, b, c, d] = sample.bbox;
      legend.entries.push({ series: unkeyed, swatch: [a, b - 4, c, d + 4], text: String(text.get(link.block) ?? "").replace(/\s+/g, " ").trim(), link });
      const dots = strung.length < MIN_MARKERS ? [] : paths.filter((path) => path.bbox && path !== sample && !used.has(path.seqno) && path.bbox[2] - path.bbox[0] <= MARKER.dot && roundPath(path, subpaths(path)) &&
        subpaths(sample)[0].some((p) => distance(p, [(path.bbox[0] + path.bbox[2]) / 2, (path.bbox[1] + path.bbox[3]) / 2]) <= 1));
      for (const path of [sample, ...dots]) unread.delete(path), explained.add(path);
      const on = series.filter((entry) => entry.kind === "points" && !entry.label);
      if (dots.length && on.length === 1) on[0].label = legend.entries.at(-1).text;
    }
  }
  for (const seqno of legend?.paints ?? []) seriesPaints[barred.series[0].key]?.push(seqno);
  for (const link of legend?.claimed ?? (legend?.separate ? [...legend.entries.map((e) => e.link), legend.title].filter(Boolean) : [])) links.push(link);
  if (legend) {
    for (const path of barred?.floating ?? [...unread].filter((path) => legend.entries.some(({ swatch: [a, b, c, d] }) => a - 1 <= path.bbox[0] && b - 1 <= path.bbox[1] && path.bbox[2] <= c + 1 && path.bbox[3] <= d + 1))) if (!legend.separate) unread.delete(path);
    for (const entry of legend.entries) {
      series.find((s) => s.key === entry.series.key).label = entry.text;
      for (const link of [entry.link, entry.also].filter(Boolean)) Object.assign(link, { role: "series_label", key: entry.series.key });
    }
    if (legend.title) {
      legend.title.role = "legend";
      legend.title.key = "legend";
    }
  }

  // 7. Point labels: a free label that names a point, at the far end of its
  // leader or set beside one plotted marker, is a chart annotation at that
  // point (data coordinates). Only the printed text is used.
  const annotations = [], annotationLayout = {};
  // Capital letters printed beside the corners and ends of straight lines name
  // those points when each has one corner to itself, within a line of it; all
  // of them or none (chart_series 18).
  // Arcs of printed angles, drawn as they are; a sketch's labels find theirs in mcq-chart.js.
  const angleArcs = sketch ? arcs : [];
  if (sketch) for (const path of arcs) unread.delete(path);
  const cornered = new Map(), angles = new Map(), capitals = links.filter((l) => l.role === "label" && /^\p{Lu}[\p{N}′']{0,2}$/u.test(String(text.get(l.block) ?? "").trim()));
  const corners = lineKeys.filter(([k, chain]) => !levels.has([...chain.paths][0]) && series.find((s) => s.key === k).kind === "line" && chain.points.length <= 8)
    .flatMap(([, chain]) => chain.points).filter((p, i, all) => all.findIndex((q) => distance(p, q) <= 1) === i);
  const own = capitals.map(({ block: { box } }) => corners.filter((p) => boxDistance(box, p) <= box[3] - box[1]));
  if (own.every((list) => list.length === 1) && new Set(own.map(([p]) => p)).size === own.length)
    capitals.forEach((link, i) => cornered.set(link, own[i][0]));
  // One left on the x axis, where a line that has the others runs along it, names the place there.
  if (!sketch && !categorical && capitals.length > 2 && own.filter((list) => !list.length).length === 1 && own.every((list) => list.length <= 1) && new Set(own.flat()).size === own.length - 1) {
    const at = capitals.map(({ block: { box: [a, b, c, d] } }, i) => own[i][0] ?? axisLines.filter(([p, q]) => Math.abs(p[1] - q[1]) < 0.5).map(([p]) => [(a + c) / 2, p[1]]).find(([, y]) => y - d <= d - b && y >= d - 2));
    if (at.every(Boolean)) capitals.forEach((link, i) => cornered.set(link, at[i]));
  }
  // A letter in a shape, or beside just one that no other letter stands by,
  // names it; letters round one shape name its corners.
  const nameShape = (link, shape) => {
    shape.label = String(text.get(link.block)).trim();
    shape.label_box = link.block.box.map((v) => round(v));
    link.role = "shape_label";
    link.key = shape.key;
  };
  // Three or more numbers past the plot's right side are a second scale, no names.
  const second = owned.filter((label) => label.box && label.box[0] >= layout.plot[2] - 2 && /^\d+$/.test(String(text.get(label) ?? "").trim()));
  const names = (link) => LINE_LETTER.test(String(text.get(link.block) ?? "").trim()) && !(second.length >= 3 && second.includes(link.block));
  const lettersLeft = () => (shapes.length ? links.filter((l) => l.role === "label" && names(l) &&
    !plotted.some((m) => boxDistance(l.block.box, m.centre) <= Math.max(l.block.box[3] - l.block.box[1], m.size))) : []);
  const middle = ({ block: { box: [a, b, c, d] } }) => [(a + c) / 2, (b + d) / 2];
  const held = lettersLeft().map((link) => {
    const over = shapes.filter(({ points }) => inShape(middle(link), points));
    return [link, over.length > 1 ? over.sort((p, q) => area(p.points) - area(q.points)).slice(0, 1) : over];
  });
  for (const [link, [shape]] of held) if (shape && held.filter(([, [other]]) => other === shape).length === 1) nameShape(link, shape);
  // Letters beside lines, and words with an arrow to each, name them (chart_series 20).
  if (!sketch && !categorical && lineKeys.length) {
    const entry = (k) => series.find((s) => s.key === k), high = ({ block: { box } }) => box[3] - box[1];
    const nearest = (off, reach) => {
      const [first, second] = lineKeys.map(([k, chain]) => ({ key: k, off: off(chain.points) })).sort((p, q) => p.off - q.off);
      return first.off <= reach && !entry(first.key).label && !(second?.off < Math.max(2 * first.off, first.off + reach / 2)) ? first.key : null;
    };
    const give = (link, k) => {
      entry(k).label = String(text.get(link.block)).trim();
      link.role = "series_label";
      link.key = k;
    };
    const labels = links.filter((l) => l.role === "label"), pointer = ({ block }) => leaders.flatMap((ends) => [ends, [...ends].reverse()])
      .filter(([from, to]) => within(from, padded(block)) && !byLabel(to));
    // Words that name a line ("line of perfect equality", "Lorenz curve") with an
    // arrow to one, with the words set just over or under them that have no arrow.
    for (const link of labels) {
      const led = link.role === "label" ? pointer(link) : [];
      if (led.length !== 1) continue;
      const over = [link], words = ({ block }) => String(text.get(block) ?? "").trim();
      const beside = (l, { block }) => {
        const [a, b, c, d] = l.block.box, [e, f, g, h] = block.box, gap = Math.max(f - d, b - h);
        return gap >= -2 && gap <= 0.5 * Math.min(high(link), 12) && Math.min(Math.abs(a - e), Math.abs(c - g), Math.abs(a + c - e - g) / 2) <= 1.5;
      };
      for (let next = link; next;) {
        next = labels.find((l) => l.role === "label" && !over.includes(l) && /\p{L}{2}/u.test(words(l)) && !pointer(l).length && over.some((o) => beside(l, o)));
        if (next) over.push(next);
      }
      over.sort((p, q) => p.block.box[1] - q.block.box[1]);
      const k = /\b(?:line|curve)\b/i.test(over.map(words).join(" ")) && nearest((points) => offLine(led[0][1], points), MARKER.max);
      if (!k) continue;
      for (const l of over) give(l, k);
      entry(k).label = over.map(words).join(" ");
    }
    // The one letter by a graph's one straight line is the line's name, also at
    // its end. Otherwise a letter by a corner, a crest, a crossing, a plotted
    // point or the end of the only line may name that point.
    const letters = labels.filter((l) => names(l) && !pointer(l).length);
    const lone = lineKeys.length === 1 && lineKeys[0][1].points.length === 2 && letters.length === 1;
    const places = [...plotted.map((m) => m.centre), ...lineKeys.flatMap(([, { points }], i) => [
      ...(lineKeys.length > 1 || lone ? [] : [points[0], points.at(-1)]),
      ...points.slice(1, -1).filter((p, j) => points.length <= 8 || (p[1] - points[j][1]) * (points[j + 2][1] - p[1]) <= 0),
      ...points.slice(1).flatMap((q, j) => [...axisLines, ...lineKeys.slice(i + 1).flatMap(([, other]) => other.points.slice(1).map((v, k) => [other.points[k], v]))]
        .flatMap((line) => crossings([points[j], q], line))),
    ])];
    if (lone || !cornered.size) {
      const own = letters.map((link) => (places.some((p) => boxDistance(link.block.box, p) <= high(link)) ? null
        : nearest((points) => lineGap(link.block.box, points), high(link))));
      letters.forEach((link, i) => own[i] && own.filter((k) => k === own[i]).length === 1 && give(link, own[i]));
      // Lines drawn close together (Lorenz curves A to D): each letter names a
      // line it stands beside, when only one sharing-out gives each its own.
      const rest = letters.filter((link) => link.role === "label" && !places.some((p) => boxDistance(link.block.box, p) <= high(link)));
      const beside = rest.map((link) => lineKeys.filter(([k, chain]) => !entry(k).label && lineGap(link.block.box, chain.points) <= high(link)).map(([k]) => k));
      const ways = letters.length >= 2 && rest.length && rest.length <= 6 ? beside.reduce((all, keys) => all.flatMap((way) => keys.filter((k) => !way.includes(k)).map((k) => [...way, k])), [[]]) : [];
      if (ways.length === 1) rest.forEach((link, i) => give(link, ways[0][i]));
    }
    // As many arrows from words as unnamed lines, each ending by one of them.
    const arrows = labels.filter((l) => /\p{L}{2}/u.test(String(text.get(l.block) ?? "")) && pointer(l).length === 1), tips = arrows.map((l) => pointer(l)[0][1]);
    const ends = tips.map((tip) => nearest((points) => offLine(tip, points), MARKER.max));
    if (lineKeys.length > 1 && arrows.length === lineKeys.filter(([k]) => !entry(k).label).length && ends.every(Boolean) && new Set(ends).size === ends.length) {
      arrows.forEach((link, i) => give(link, ends[i]));
      for (const path of [...unread]) if (path.paint !== "stroke" && Math.max(path.bbox[2] - path.bbox[0], path.bbox[3] - path.bbox[1]) <= 12 &&
        tips.some((tip) => boxDistance(path.bbox, tip) <= 1)) unread.delete(path);
    }
  }
  const outside = lettersLeft().map((link) => [link, shapes.map((shape) => [shape, lineGap(link.block.box, [...shape.points, shape.points[0]])])
    .filter(([, off]) => off <= link.block.box[3] - link.block.box[1]).sort((p, q) => p[1] - q[1])[0]?.[0]]);
  for (const [link, shape] of outside) {
    if (!shape) continue;
    const alike = outside.filter(([, other]) => other === shape);
    if (alike.length === 1 && !shape.label && !leaders.some((ends) => ends.some((p) => within(p, padded(link.block))))) nameShape(link, shape);
    else if (alike.length > 1) {
      const { box } = link.block, near = shape.points.filter((p) => boxDistance(box, p) <= box[3] - box[1]);
      if (near.length === 1) cornered.set(link, near[0]);
    }
  }
  // A letter where two lines or more end together names that point (V and W of a
  // Lorenz curve). An angle printed by a small arc on a line stands at the arc.
  if (!sketch && !categorical && lineKeys.length > 1) {
    const ends = lineKeys.flatMap(([, { points }]) => [points[0], points.at(-1)]);
    for (const link of links.filter((l) => l.role === "label" && !cornered.has(l))) {
      const { box } = link.block, printed = String(text.get(link.block) ?? "").trim(), high = box[3] - box[1];
      const met = ends.filter((p, i) => boxDistance(box, p) <= high && ends.some((q, j) => j !== i && distance(p, q) <= 3));
      if (names(link) && met.length && met.every((p) => distance(p, met[0]) <= 3)) cornered.set(link, met[0]);
      if (!ANGLE.test(printed)) continue;
      const near = arcs.filter((path) => subpaths(path)[0].some((p) => boxDistance(box, p) <= high)), arc = near.length === 1 && subpaths(near[0])[0];
      if (arc && [arc[0], arc.at(-1)].some((p) => lineKeys.some(([, { points }]) => offLine(p, points) <= 3))) {
        unread.delete(near[0]);
        angleArcs.push(near[0]);
        angles.set(link, arc[Math.floor(arc.length / 2)]);
      }
      // With no arc, on the one sloping straight line it stands by.
      const by = near.length ? [] : lineKeys.map(([, { points }]) => points).filter((points) => points.length === 2 && lineGap(box, points) <= high);
      if (by.length === 1) {
        const [[a, b]] = by, [ux, uy] = [b[0] - a[0], b[1] - a[1]], t = (((box[0] + box[2]) / 2 - a[0]) * ux + ((box[1] + box[3]) / 2 - a[1]) * uy) / (ux * ux + uy * uy);
        if (t >= 0 && t <= 1) angles.set(link, [a[0] + t * ux, a[1] + t * uy]);
      }
    }
  }
  // Three or more points each with its own number beside it (chart_series 38):
  // each number goes to the nearest point none has taken; all of them or none.
  const counted = sketch || categorical ? [] : links.filter((l) => l.role === "label" && /^\d{1,2}$/.test(String(text.get(l.block) ?? "").trim()));
  if (counted.length >= 3 && counted.length <= plotted.length && new Set(counted.map((l) => String(text.get(l.block)).trim())).size === counted.length) {
    const near = counted.flatMap((link) => plotted.map((m) => ({ link, m, off: boxDistance(link.block.box, m.centre) })))
      .filter(({ link, off }) => off <= 1.5 * (link.block.box[3] - link.block.box[1])).sort((p, q) => p.off - q.off), given = new Map();
    for (const { link, m } of near) if (!given.has(link) && ![...given.values()].includes(m)) given.set(link, m);
    const far = (link, m) => boxDistance(link.block.box, m.centre) ** 2;
    for (const link of counted) if (!given.has(link)) {
      const m = plotted.filter((one) => ![...given.values()].includes(one)).sort((p, q) => far(link, p) - far(link, q))[0];
      if (m) given.set(link, m);
    }
    // Two that are nearer the other way round change places.
    for (let swapped = given.size === counted.length; swapped;) {
      swapped = false;
      for (const a of counted) for (const b of counted) if (a !== b && far(a, given.get(b)) + far(b, given.get(a)) < far(a, given.get(a)) + far(b, given.get(b)) - 1e-6) {
        const m = given.get(a);
        given.set(a, given.get(b)).set(b, m);
        swapped = true;
      }
    }
    if (given.size === counted.length && counted.every((link) => boxDistance(link.block.box, given.get(link).centre) <= 1.5 * (link.block.box[3] - link.block.box[1])))
      for (const [link, m] of given) angles.set(link, m.centre);
  }
  for (const link of categorical ? [] : links.filter((l) => l.role === "label")) {
    const label = link.block, printed = String(text.get(label) ?? "").trim();
    // Words name a point only when set level just beside its marker (chart_series 16).
    const words = !POINT_LABEL.test(printed) && !PLACE.test(printed) && !angles.has(link);
    const wordy = words && /^\p{L}{3}[\p{L}\p{N} ]*$|^\(\d+(?:\.\d+)?, ?\d+(?:\.\d+)?\)$/u.test(printed) && label.box[3] - label.box[1] <= 20;
    if (words && !wordy) continue;
    const [a, b, c, d] = label.box, pad = Math.max(3, (d - b) / 2);
    const near = (p) => a - pad <= p[0] && p[0] <= c + pad && b - pad <= p[1] && p[1] <= d + pad;
    // A line from the dot beside the letter down to the axis is no leader.
    const dotAt = (p) => plotted.some((m) => m.style === "dot" && distance(m.centre, p) <= 1), led_ = leaders.filter((ends) => !ends.some((p, i) => near(p) && dotAt(p) && !dotAt(ends[1 - i]) && onAxis(ends[1 - i])));
    const led = led_.flatMap((ends) => [ends, [...ends].reverse()])
      .filter(([from, to]) => near(from) && !byLabel(to) && inside(to));
    let at = angles.get(link) ?? null, leader = null;
    if (at) ;
    // Words set outside the plot name the place their one leader ends at (chart_series 45); a
    // sketch's are placed in mcq-chart.js.
    else if (led.length === 1 && (!words || !sketch && !inside([(a + c) / 2, (b + d) / 2]))) [leader, at] = [led[0], led[0][1]];
    else if (words && !inside([(a + c) / 2, (b + d) / 2])) continue;
    else if (!led.length && !led_.some((ends) => ends.some(near))) {
      // Beside a marker: the only marker within a line of the label, and no
      // other free label as near to it.
      const reach = (m, box) => Math.hypot(Math.max(box[0] - m.centre[0], 0, m.centre[0] - box[2]),
        Math.max(box[1] - m.centre[1], 0, m.centre[1] - box[3])) <= Math.max(d - b, m.size);
      const beside = plotted.filter((m) => reach(m, label.box) && (!words || (b <= m.centre[1] && m.centre[1] <= d)));
      if (beside.length === 1 && free.filter((other) => (other === link || other.role === "label" || (other.role === "series_label" && POINT_LABEL.test(String(text.get(other.block) ?? "").trim()))) && reach(beside[0], other.block.box)).length === 1) at = beside[0].centre;
      if (!beside.length && cornered.has(link)) at = cornered.get(link);
    }
    if (!at) continue;
    const used_ = new Set(annotations.map((n) => n.key));
    let key = "annotation:" + printed;
    for (let k = 2; used_.has(key); k++) key = "annotation:" + printed + ":" + k;
    const dx = (a + c) / 2 - at[0], dy = (b + d) / 2 - at[1];
    const anchor = (dy < -0.4 * Math.abs(dx) ? "n" : dy > 0.4 * Math.abs(dx) ? "s" : "") +
      (dx > 0.4 * Math.abs(dy) ? "e" : dx < -0.4 * Math.abs(dy) ? "w" : "");
    annotations.push({ key, label_ref: printed, at: toData(at), ...(anchor ? { anchor } : {}) });
    annotationLayout[key] = { label: label.box.map((v) => round(v)), ...(leader ? { leader: leader.map((p) => p.map((v) => round(v))) } : {}) };
    link.role = "annotation";
    link.key = key;
  }

  // A letter in each of several bars of a histogram names it (chart_series 38).
  const inBars = !barred || categorical ? [] : links.filter((l) => l.role === "label" && /^\p{Lu}$/u.test(String(text.get(l.block) ?? "").trim()));
  const barOf = inBars.map((link) => barred.series.flatMap((bars) => bars.boxes).filter(([a, b, c, d]) => { const [x, y] = middle(link); return a < x && x < c && b < y && y < d; }).map((box) => Math.round(box[0])))
    .map((list) => (new Set(list).size === 1 ? list[0] : null));
  if (inBars.length > 1 && barOf.every((v) => v !== null) && new Set(barOf).size === barOf.length) for (const link of inBars) {
    const name = String(text.get(link.block)).trim(), key = "annotation:" + name;
    if (annotations.some((note) => note.key === key)) continue;
    annotations.push({ key, label_ref: name, at: toData(middle(link)), role: "area" });
    annotationLayout[key] = { label: link.block.box.map((v) => round(v)) };
    Object.assign(link, { role: "annotation", key });
  }

  // The letters left when all else is named, two or more ("X" and "Y", "area Z"),
  // each clear of every line and with one over or under it, name the areas the
  // lines part (the Gini coefficient's; chart_series 27).
  const areas = links.filter((l) => l.role === "label");
  if (!sketch && !categorical && lineKeys.length > (areas.length > 2 ? 0 : 1) && areas.length > 1 && areas.every((link) => {
    const { box } = link.block, [x, y] = middle(link), edge = [[x, y0], [x, y1]];
    return (areas.length > 2 ? /^(?:area\s+)?\p{L}[₀-₉′]?$/u : /^(?:area\s+)?\p{Lu}[₀-₉′]?$/u).test(String(text.get(link.block) ?? "").trim()) && x0 < x && x < x1 && y0 < y && y < y1 &&
      lineKeys.every(([, { points }]) => lineGap(box, points) > 0) && lineKeys.some(([, { points }]) => points.some((p, i) => i && crossings(edge, [points[i - 1], p]).length));
  })) for (const link of areas) {
    const name = String(text.get(link.block)).trim(), key = "annotation:" + name;
    if (annotations.some((note) => note.key === key)) continue;
    annotations.push({ key, label_ref: name, at: toData(middle(link)), role: "area" });
    annotationLayout[key] = { label: link.block.box.map((v) => round(v)) };
    Object.assign(link, { role: "annotation", key });
  }

  // Numbers printed at the tops of bars or over points are their values
  // (chart_series 29), when each stands at one and reads what it shows.
  const numbered = sketch ? [] : links.filter((l) => l.role === "label").map((link) => {
    const printed = String(text.get(link.block) ?? "").trim(), box = link.block.box, wide = (box[2] - box[0]) / printed.length;
    return /^[−–-]?\d[\d.,]*(?:\s+\d[\d.,]*)*$/.test(printed) && { link, tokens: [...printed.matchAll(/\S+/g)].map((m) => ({ printed: m[0], value: Number(m[0].replace(/,/g, "").replace(/^[−–]/, "-")),
      box: [box[0] + m.index * wide, box[1], box[0] + (m.index + m[0].length) * wide, box[3]] })) };
  }).filter(Boolean);
  // One printed twice in its place is one number.
  const echoes = numbered.flatMap((item, i) => { const first = numbered.slice(0, i).find((other) => other.tokens.map((t) => t.printed).join() === item.tokens.map((t) => t.printed).join() && other.link.block !== item.link.block && other.link.block.box.every((v, k) => Math.abs(v - item.link.block.box[k]) <= 0.5)); return first ? [[item, first]] : []; });
  for (const [item] of echoes) numbered.splice(numbered.indexOf(item), 1);
  const vertical = categorical?.orientation !== "y", tops = !vertical || !sy ? [] : [
    ...(barred?.series ?? []).flatMap((bars) => (bars.tops ?? []).flatMap((top, i) => (top ? [{ at: top.centre, half: (bars.spans[i][1] - bars.spans[i][0]) / 2, entry: bars.entries[i], shown: bars.entries[i].value }] : []))),
    // (A 0 over a name with no bar.)
    ...(zeroAt === null || !barred || !categorical ? [] : categorical.categories.flatMap(({ label }, i, all) => (barred.series.some((bars) => bars.entries.some((bar) => bar.category === label)) ? []
      : [{ at: [layout.axes["axis:x"].categories[i], zeroAt], half: (x1 - x0) / all.length / 2, shown: 0 }]))),
    ...plotted.map((m) => ({ at: m.at, half: 4, shown: toData(m.at)[1], point: toData(m.at) }))];
  const valueOf = ({ box: [a, b, c, d], value: said }) => {
    const found = tops.filter(({ at: [x, y], half, shown, entry }) => Math.abs((a + c) / 2 - x) <= half + 1 && (entry && shown < 0 ? b - y <= 0.8 * (d - b) && b - y >= -0.3 * (d - b) : y - d <= 0.8 * (d - b) && (d - y <= 1.2 * (d - b) || (entry && d <= y1))) && Math.abs(said - shown) <= Math.max(0.02 * Math.abs(sy.at(y0) - sy.at(y1)), 2 * (sy.resolution ?? 0)));
    return found.length === 1 ? found[0] : null;
  };
  const valued = numbered.map((item) => ({ ...item, at: item.tokens.map(valueOf) }));
  if (valued.length && valued.every(({ at }) => at.every(Boolean)) && new Set(valued.flatMap(({ at }) => at)).size === valued.flatMap(({ at }) => at).length)
    for (const { link, tokens, at } of valued) tokens.forEach((token, i) => {
      let key = "annotation:" + token.printed;
      for (let k = 2; annotations.some((note) => note.key === key); k++) key = "annotation:" + token.printed + ":" + k;
      if (at[i].entry) at[i].entry.value = token.value;
      // The points printed there have the number's value.
      else for (const entry of series) if (entry.points) seriesLayout[entry.key].points?.forEach((p, k) => distance(p, at[i].at) <= 2 && (entry.points[k] = [entry.points[k][0], token.value]));
      annotations.push({ key, label_ref: token.printed, ...(at[i].point ? { at: [at[i].point[0], token.value] } : {}), role: "value" });
      annotationLayout[key] = { label: token.box.map((v) => round(v)) };
      const own = i ? { ...link } : link;
      Object.assign(own, { role: "annotation", key });
      if (i) links.push(own);
    });
  for (const [{ link }, first] of echoes) if (first.link.role === "annotation") Object.assign(link, { role: "annotation", key: first.link.key });

  // The one label left of a chart with bars or lines read, alone over the
  // plot's middle, is the chart's own title (chart_series 33).
  const over = sketch || !series.length || !value.axes.every(axisNamed) ? [] : links.filter((link) => link.role === "label");
  if (over.length === 1 && over[0].block.box) {
    const [a, b, c, d] = over[0].block.box, name = String(text.get(over[0].block) ?? "").trim(), key = "annotation:" + name;
    if (d <= y0 + 1 && y0 - d <= 3 * (d - b) && Math.max(x0 - a, c - x1, Math.abs(a + c - x0 - x1) / 2) <= 0.2 * (x1 - x0) &&
      titleLike(name) && /\p{L}{3}.*\s.*\p{L}{3}/u.test(name)) {
      annotations.push({ key, label_ref: name, role: "title" });
      annotationLayout[key] = { label: over[0].block.box.map((v) => round(v)) };
      Object.assign(over[0], { role: "annotation", key });
    }
  }

  // Dashed lines from an axis to a point of the graph (chart_series 24).
  // Without a grid, those the axes' numbers were confirmed by, and those along
  // the plot's edges (which are no ink inside it), are drawn too.
  const apartFrom = new Set(excluded), inkPaths = new Set(ink);
  const ticked = layout.grid ? [] : paths.filter((path) => path.bbox && path.paint === "stroke" && !inkPaths.has(path) && !apartFrom.has(path.seqno) &&
    x0 - 0.5 <= path.bbox[0] && path.bbox[2] <= x1 + 0.5 && y0 - 0.5 <= path.bbox[1] && path.bbox[3] <= y1 + 0.5);
  // Over named regions of the x axis, the dashed lines that part them (chart_series 38).
  const guides = sketch || (categorical && (barred || categorical.orientation !== "x")) || !readable ? [] : dashedGuides([...unread].filter((path) => !explained.has(path)).concat(ticked), {
    plot: layout.plot, extent: layout.grid?.extent, axisLines, ticks: ["x", "y"].map((o) => layout.axes["axis:" + o]?.ticks ?? []), onAxis,
    meets: (p) => lineKeys.some(([, chain]) => offLine(p, chain.points) <= 1.5) || leaders.some(([a, b]) => offSegment(p, a, b) <= 1.5) || plotted.some((m) => distance(m.centre, p) <= m.size / 2 + 1.5) });
  // A brace or bracket under a letter or over one, as on a sketch (chart_series 38).
  for (const path of sketch || !readable ? [] : [...unread]) {
    if (explained.has(path) || path.paint !== "stroke" || path.dash?.length || path.bbox[3] - path.bbox[1] > 10 || path.bbox[2] - path.bbox[0] < 8 || path.segments.length < 4) continue;
    const parts = subpaths(path), points = parts[0], middleX = (path.bbox[0] + path.bbox[2]) / 2;
    if (parts.length !== 1 || points.closed || Math.abs(points[0][1] - points.at(-1)[1]) > 0.75 || Math.abs(Math.abs(points[0][0] - points.at(-1)[0]) - path.bbox[2] + path.bbox[0]) > 1) continue;
    const by = links.filter(({ role, block: { box } }) => role === "label" && box && Math.abs((box[0] + box[2]) / 2 - middleX) <= 3 && Math.max(path.bbox[1] - box[3], box[1] - path.bbox[3]) <= box[3] - box[1] && Math.max(path.bbox[1] - box[3], box[1] - path.bbox[3]) >= -2);
    if (by.length === 1) guides.push({ kind: "bracket", points, width: path.lineWidth, dashed: false, paths: new Set([path]), named: by, label: String(text.get(by[0].block) ?? "").trim(), place: { label: by[0].block.box.map((v) => round(v)) } });
  }
  for (const guide of guides) if (guide.kind === "bracket") for (const link of guide.named) link.role = "mark_label";
  // The one solid level line at 0 of a scale that runs below it (chart_series 29).
  const zero = !sketch && readable && !value.grid && gridlike.length === 1 && value.axes.find((a) => a.orientation === "y")?.ticks?.findIndex((tick) => tick.value === 0);
  if (zero > 0 && !gridlike[0].dash?.length && Math.abs((gridlike[0].bbox[1] + gridlike[0].bbox[3]) / 2 - layout.axes["axis:y"].ticks[zero]) <= 0.75)
    guides.push({ points: subpaths(gridlike[0])[0], width: gridlike[0].lineWidth, dashed: false, paths: new Set([gridlike[0]]) });
  // The solid sides of the plot's frame that its numbers stand at are drawn too.
  for (const { points, width } of !sketch && !categorical && readable ? chart.frame ?? [] : []) guides.push({ points, width, dashed: false, paths: new Set() });
  for (const { points, width, paths: own } of alone) guides.push({ kind: "error_bar", points, width, dashed: false, paths: new Set(own) });
  for (const { points, paths: own } of barred?.unfinished ?? []) guides.push({ kind: "unfinished_bar", points, width: own[0].lineWidth, dashed: false, paths: new Set(own) });
  if (!sketch) for (const path of angleArcs) guides.push({ kind: "arc", points: subpaths(path)[0], width: path.lineWidth, dashed: false, paths: new Set([path]) });
  // Stretches of the x axis with a name each: a row of bands, or a bar drawn over one.
  if (!sketch && !categorical && readable) {
    const free = links.filter((link) => link.role === "label" && link.block.box), row = periodBands(gridlike, guides, layout.plot, free, paths);
    guides.push(...(row ?? []), ...(barred ? [] : namedStretches([...unread], ink, layout.plot, free, patterns)));
    for (const guide of guides) for (const link of guide.named ?? []) {
      link.role = "mark_label";
      guide.label = String(text.get(link.block) ?? "").replace(/\s+/g, " ").trim();
      guide.place = { ...guide.place, label: link.block.box.map((v) => round(v)) };
    }
  }
  // A plot closed on its far side, or over it, without a grid.
  for (const path of !sketch && readable && !value.grid && gridlike.length <= 2 ? gridlike : []) {
    const [a, b, c, d] = path.bbox;
    if (!path.dash?.length && ((c - a <= 0.3 && Math.abs(a - x1) <= 1) || (d - b <= 0.3 && Math.abs(b - y0) <= 1)) && !guides.some((guide) => guide.paths.has(path)))
      guides.push({ points: subpaths(path)[0], width: path.lineWidth, dashed: false, paths: new Set([path]) });
  }
  // An arrow from words up to a value on the x axis, under its numbers.
  if (!sketch && !categorical && readable) for (const arrow of axisArrows(paths.filter((path) => path.bbox && !used.has(path.seqno)), layout.plot,
    links.filter((link) => link.role === "label" && link.block.box), text)) {
    guides.push(arrow);
    for (const link of arrow.named) link.role = "mark_label";
  }
  // An arrow from words beside the y axis to a place on it ("Town D").
  if (!sketch && !categorical && readable) for (const link of links.filter((one) => one.role === "label" && one.block.box && one.block.box[2] < x0)) {
    const words = String(text.get(link.block) ?? "").trim(), [from, over, tip, under] = link.block.box;
    // The arrow may be printed as a character that ends the words.
    const word = /^(.*\p{L})\s*→$/u.exec(words)?.[1], after = from + (word?.length ?? 0) * 0.5 * (under - over);
    const arrow = word && tip - after >= 14 ? { points: [[after + 4, (over + under) / 2], [tip, (over + under) / 2]], paths: [], width: 1 } : sideArrow(link.block.box, paths), [, y] = arrow?.points[1] ?? [];
    if (!arrow || y < y0 - 1 || y > y1 + 1) continue;
    link.role = "mark_label";
    const [a, b, c, d] = arrow.head?.bbox ?? [0, 0, 9, 6.6];
    guides.push({ kind: "arrow", points: arrow.points, width: arrow.width, dashed: false, paths: new Set(arrow.paths), named: [link], label: arrow.paths.length ? words : word, place: { head: [round(c - a), round((d - b) / 2)], label: (arrow.paths.length ? link.block.box : [from, over, after, under]).map((v) => round(v)) } });
  }
  // So does one beside the y axis, from word to word ("upstream" to "downstream").
  const span = !sketch && readable && sideSpan(x0 - 8, y0, y1, paths);
  if (span) guides.push({ kind: "arrow", heads: ["start", "end"], points: span.points, width: span.width, dashed: false, paths: new Set(span.paths), place: { head: [round(span.head[3] - span.head[1]), round((span.head[2] - span.head[0]) / 2)] } });
  // A level line across the bars, heavier than the axes, marks a height ("the limit").
  const heavies = [...new Set([...(gridlike.length <= 2 ? gridlike : []), ...paths.filter((path) => path.bbox && path.paint === "stroke" && !paleInk(path) && path.bbox[1] > y0 + 2 && path.bbox[3] < y1 - 2)])];
  for (const path of categorical?.orientation !== "y" && !sketch && barred ? heavies : []) {
    const [a, b, c, d] = path.bbox;
    if (path.dash?.length || d - b > 0.3 || c - a < 0.9 * (x1 - x0) || c - a > 1.1 * (x1 - x0) || a < x0 - 5 || path.lineWidth < 1.4 * (layout.grid?.widths?.axis ?? 1) || guides.some((guide) => guide.paths.has(path))) continue;
    guides.push({ points: subpaths(path)[0], width: path.lineWidth, dashed: false, paths: new Set([path]) });
  }
  // An arrow along the foot of the graph, under its names, shows which way they run.
  if (!sketch && readable) guides.push(...footArrows(paths.filter((path) => path.bbox && !used.has(path.seqno)), layout.plot, block));
  if (!sketch && readable) {
    // A thin filled bar from a plotted line or a guide's end down to the axis is a guide.
    for (const path of paths) {
      if (!path.bbox || path.paint === "stroke" || used.has(path.seqno) || white(path)) continue;
      const [a, b, c, d] = path.bbox, x = (a + c) / 2, tip = [x, b];
      if (c - a > 1.5 || d - b < 20 || x < x0 + 2 || x > x1 || Math.abs(d - y1) > 1.5 || !(lineKeys.some(([, chain]) => offLine(tip, chain.points) <= 1.5) || guides.some(({ points }) => points.some((p) => distance(p, tip) <= 1.5)))) continue;
      guides.push({ points: [[x, y1], tip], width: paleInk(path) ? 0.4 * (c - a) : c - a, dashed: false, paths: new Set([path]) });
    }
    // Words at the tail of an arrow in the plot name the place it points at ("55 m").
    for (const link of links.filter((one) => one.role === "label" && one.block.box)) {
      const box = padded(link.block), led = leaders.flatMap((ends) => [ends, [...ends].reverse()]).filter(([from, to]) => within(from, box) && !within(to, box));
      if (led.length !== 1) continue;
      const [[from, to]] = led, head = paths.find((path) => path.bbox && path.paint !== "stroke" && !white(path) && Math.max(path.bbox[2] - path.bbox[0], path.bbox[3] - path.bbox[1]) <= 15 && boxDistance(path.bbox, to) <= 1 && arrowShape(path));
      if (!head) continue;
      const tip = subpaths(head)[0].reduce((best, p) => (distance(p, from) > distance(best, from) ? p : best)), size = distance(tip, to);
      link.role = "mark_label";
      guides.push({ kind: "arrow", points: [from, tip], width: 0.5, dashed: false, paths: new Set([head]), named: [link], label: String(text.get(link.block)).replace(/\s+/g, " ").trim(),
        place: { head: [round(Math.max(size, Math.max(head.bbox[2] - head.bbox[0], head.bbox[3] - head.bbox[1]))), round(Math.min(head.bbox[2] - head.bbox[0], head.bbox[3] - head.bbox[1]) / 2)], label: link.block.box.map((v) => round(v)) } });
    }
  }
  // A short name at a dashed guide's end by an axis, beside its middle or on an arrow names it ("V", "k", "y").
  if (!sketch && readable) for (const link of links.filter((one) => one.role === "label" && one.block.box && /^\p{L}[\p{L}\p{N}′'₀-₉]{0,2}$/u.test(String(text.get(one.block) ?? "").trim()))) {
    const [a, b, c, d] = link.block.box, high = d - b, [mx, my] = [(a + c) / 2, (b + d) / 2];
    const by = guides.filter(({ kind, label, points: [p, q, more] }) => {
      if (label || more || !(kind === undefined || kind === "arrow")) return false;
      const level = Math.abs(p[1] - q[1]) <= 0.5, [lo, hi] = (level ? [p[0], q[0]] : [p[1], q[1]]).sort((m, n) => m - n);
      if (!level && Math.abs(p[0] - q[0]) > 0.5) return false;
      const within = level ? lo + 2 <= a && c <= hi - 2 : lo + 2 <= my && my <= hi - 2;
      if (level) return (kind !== "arrow" && Math.abs(my - p[1]) <= high / 2 && c <= lo + 1 && lo - c <= high) || (within && Math.min(Math.abs(b - p[1]), Math.abs(d - p[1]), Math.abs(my - p[1])) <= high / 4);
      return (kind !== "arrow" && Math.abs(mx - p[0]) <= high / 2 && b >= hi - 1 && b - hi <= high) || (within && Math.min(Math.abs(a - p[0]), Math.abs(p[0] - c)) <= high / 2);
    });
    if (by.length !== 1) continue;
    link.role = "mark_label";
    Object.assign(by[0], { named: [link], label: String(text.get(link.block)).trim(), place: { ...by[0].place, label: [a, b, c, d].map((v) => round(v)) } });
  }
  guides.forEach((guide, i) => {
    guide.key = "mark:" + (i + 1);
    for (const link of guide.named ?? []) link.key = guide.key;
    guide.paths.forEach((path) => unread.delete(path));
    seriesPaints[guide.key] = [...new Set([...guide.paths].map((path) => path.seqno))];
  });

  // Gridlines painted after every filled bar show across those bars.
  const fills = (barred?.series ?? []).flatMap((bars) => bars.paths).filter((path) => path.paint !== "stroke").map((path) => path.seqno);
  // A grid printed in grey keeps it, its fine and heavy lines each when they differ.
  const ruling = layout.grid ? paths.filter((path) => chart.grid_paints?.includes(path.seqno)).map((path) => ({ grey: paleInk(path), width: penInPoints(path).lineWidth })) : [], gridTones = {};
  for (const kind of ["minor", "major"]) {
    const own = ruling.filter(({ width }) => Math.abs(width - (layout.grid?.widths?.[kind] ?? width)) <= 0.05), grey = own[0]?.grey;
    if (grey && own.every((one) => one.grey === grey)) gridTones[kind] = grey;
  }
  // Lines of one weight in two greys: the fewer, darker ones are the heavy lines.
  const shades = [...new Set(ruling.map((one) => one.grey))].sort();
  if (shades.length === 2 && shades.every(Boolean) && ruling.filter((one) => one.grey === shades[0]).length < ruling.length / 2 && ruling.every(({ width }) => Math.abs(width - ruling[0].width) <= 0.05))
    [gridTones.major, gridTones.minor] = shades;
  const overBars = Boolean(layout.grid && fills.length && chart.grid_paints?.length &&
    Math.min(...chart.grid_paints) > Math.max(...fills));

  // They show through bars with no tint too, unless white was laid under those.
  if (layout.grid && chart.grid_paints?.length) for (const bars of barred?.series ?? []) {
    if (bars.fill && !laidIn(bars.fill)) continue;
    const from = Math.min(...chart.grid_paints), covers = ([a, b, c, d], [e, f, g, h]) => Math.min(c, g) - Math.max(a, e) >= 0.8 * (g - e) && Math.min(d, h) - Math.max(b, f) >= 0.8 * (h - f);
    const laid = paths.some((path) => path.bbox && path.paint !== "stroke" && path.paint !== "endPath" && path.seqno > from && bars.boxes.some((box) => covers(path.bbox, box)));
    const own = series.find((one) => one.bars === bars.entries);
    if (own && !laid) seriesLayout[own.key].grid_through = true;
  }

  // Words printed on the plot that name nothing else ("low mass") stand where they
  // are printed; so do those of a figure whose axes have their titles beside it.
  const NOTE = /\p{L}{3}/u, titledAxes = value.axes.every(axisNamed), unused = sketch ? [] : links.filter((link) => link.role === "label" && link.block.box);
  const notes = [...Map.groupBy(unused, (link) => link.block.split_of ?? link.block)].map(([, group]) => group.filter((link, i) => group.findIndex((other) => other.block === link.block) === i));
  for (const group of notes) {
    const boxes = group.map((link) => link.block.box), box = boxOfAll(boxes), words = group.map((link) => String(text.get(link.block) ?? "").trim());
    if (!words.some((one) => NOTE.test(one) || /^\d+\s*[–-]\s*\p{L}{2}/u.test(one)) || !words.every((one) => /\p{L}{2}/u.test(one))) continue;
    if (!titledAxes && !(x0 - 2 <= box[0] && box[2] <= x1 + 2 && y0 - 2 <= box[1] && box[3] <= y1 + 2)) continue;
    const name = words.join(" ");
    let key = "annotation:" + name;
    for (let k = 2; annotations.some((note) => note.key === key); k++) key = "annotation:" + name + ":" + k;
    // Over the plot's middle, it is the chart's title.
    const over = box[3] <= y0 + 1 && Math.abs(box[0] + box[2] - x0 - x1) <= 0.4 * (x1 - x0) && titleLike(name);
    annotations.push({ key, label_ref: name, role: over ? "title" : "note" });
    annotationLayout[key] = { label: box.map((v) => round(v)), ...(group.length > 1 ? { lines: words.map((one, i) => ({ text: one, box: boxes[i].map((v) => round(v)) })) } : {}) };
    for (const link of links) if (link.role === "label" && group.some((one) => one.block === link.block)) Object.assign(link, { role: "annotation", key });
  }

  // Box plots standing over their names (chart_series 58).
  const nameAxis = value.axes.find((a) => a.orientation === "x" && a.scale === "categorical");
  for (const { at, lo, hi, cap, paints, width } of nameAxis && !line && sy ? chart.box_plots ?? [] : []) {
    const places = layout.axes[nameAxis.key].categories, middle = (lo + hi) / 2, i = places.findIndex((x) => Math.abs(x - middle) <= 3), key = "s" + (series.length + 1);
    if (i < 0) continue;
    const [max, q3, median, q1, min] = at.map((y) => snap(sy.at(y), sy));
    series.push({ key, kind: "box", category: nameAxis.categories[i].label, min, q1, median, q3, max, read_from: "plotted" });
    seriesLayout[key] = { box: [lo, at[0], hi, at[4]].map((v) => round(v)), width: round(width), cap_pt: round(cap) };
    seriesPaints[key] = paints;
    regions.push([lo, at[0], hi, at[4]]);
  }

  // 8. What is left: unread ink and marker glyphs become an unrepresented
  // note, as does all else that keeps the chart partial: an axis with no title
  // (chartAmong looks for one round the figure), a label not placed, and
  // gridlines seen but not recorded (Native drops the picture of a complete
  // chart, so its grid must be).
  const left = [...unread].filter((path) => !explained.has(path));
  // One label holding the names of several lines gives each its own place.
  const naming = links.filter((link) => link.role === "series_label" && link.block.split_of && seriesLayout[link.key] && !seriesLayout[link.key].label);
  for (const link of naming) if (naming.some((other) => other.key !== link.key && other.block.split_of === link.block.split_of && other.block.box[1] !== link.block.box[1]))
    seriesLayout[link.key].label = link.block.box.map((v) => round(v));
  const reasons = [
    ...(raster ? ["raster"] : []),
    ...(glyphs ? ["marker_glyphs"] : []),
    ...(!readable ? ["too_many_lines"] : []),
    ...(left.length && readable ? ["unread_marks"] : []),
  ];
  const sketched = value.kind === "sketch";
  const unrepresented = [
    ...(reasons.length ? [{ key: "series", reasons }] : []),
    ...(sketched ? [] : value.axes.filter((a) => !axisNamed(a)).map((a) => ({ key: a.key, reasons: ["untitled_axis"] }))),
    ...(!sketched && links.some((link) => link.role === "label") ? [{ key: "labels", reasons: ["unplaced_label"] }] : []),
    // On a sketch a few long lines may be its own; four or more each way are a grid.
    ...(!value.grid && (sketched ? [0, 1].every((k) => gridlike.filter(({ bbox }) => bbox[k + 2] - bbox[k] <= 0.5).length >= 4) : gridlike.length >= 3) ? [{ key: "grid", reasons: ["unread_grid"] }] : []),
  ];
  return {
    ...chart,
    value: {
      ...value,
      ...(barred?.series.length && !sketched ? { kind: barred.kind } : {}),
      ...(series.length ? { series } : {}),
      ...(legend || sampled ? { legend: { key: "legend", ...((legend || sampled).title ? { title: String(text.get((legend || sampled).title.block) ?? "").trim() } : {}) } } : {}),
      ...(annotations.length ? { annotations } : {}),
      // Nothing plotted and no ink left: the axes and grid are all there is.
      ...(!series.length && !shapes.length && !guides.length && !reasons.length ? { empty: true } : {}),
      ...(guides.length ? { marks: guides.map(({ key: k, kind, points, label, heads }) => ({ key: k, kind: kind ?? "guide", points: points.map(toData), ...(kind === "arrow" ? { heads: heads ?? ["end"] } : {}), ...(label ? { label } : {}) })) } : {}),
      ...(shapes.length ? { shapes: shapes.map(({ key: k, points, curved, filled, outlined, label }) => ({ key: k, points: points.map(toData).filter((p, i, all) => String(p) !== String(all.at(i - 1))),
        ...(curved ? { curved: true } : {}), filled, outlined, ...(label ? { label } : {}) })) } : {}),
      ...(unrepresented.length ? { unrepresented } : {}),
      layout: {
        ...layout,
        ...(overBars || Object.keys(gridTones).length ? { grid: { ...layout.grid, ...(Object.keys(gridTones).length ? { tones: gridTones } : {}), ...(overBars ? { over_bars: true } : {}) } } : {}),
        ...(series.length ? { series: seriesLayout } : {}),
        ...(shapes.length ? { shapes: Object.fromEntries(shapes.map(({ key: k, points, fill, pattern, width, label_box: at }) => [k, {
          points: points.map((p) => p.map((v) => round(v, 2))), ...(fill ? { fill } : {}), ...(pattern ? { pattern } : {}), ...(width ? { width: round(width) } : {}), ...(at ? { label: at } : {}) }])) } : {}),
        ...(guides.length ? { marks: Object.fromEntries(guides.map(({ key: k, points, width, dashed, place }) => [k, { width: round(width), ...(dashed ? { dashed } : {}), ...place, points: points.map((p) => p.map((v) => round(v, 2))) }])) } : {}),
        ...(sampled ? { legend: {
          entries: Object.fromEntries(Object.entries(sampled.boxes).map(([k, box]) => [k, box.map((v) => round(v))])),
          ...(sampled.bars.length ? { bars: Object.fromEntries(sampled.bars.map(([k, ends]) => [k, ends.map((v) => round(v))])) } : {}),
          ...(sampled.lines.length ? { lines: Object.fromEntries(sampled.lines) } : {}),
          ...(sampled.beads.length ? { beads: Object.fromEntries(sampled.beads) } : {}),
          ...(sampled.marks.length ? { marks: Object.fromEntries(sampled.marks.map(([k, at]) => [k, at.map((p) => p.map((v) => round(v)))])) } : {}),
          ...(sampled.title ? { title: sampled.title.block.box.map((v) => round(v)) } : {}),
        } } : {}),
        ...(legend ? { legend: {
          entries: Object.fromEntries(legend.entries.map((e) => [e.series.key, e.swatch.map((v) => round(v))])),
          ...(legend.title ? { title: legend.title.block.box.map((v) => round(v)) } : {}),
          ...(legend.separate ? { separate: true } : {}),
          ...(legend.under ? { under: true } : {}),
        } } : {}),
        ...(annotations.length ? { annotations: annotationLayout } : {}),
        ...nameLeaders(leaders, links, legend?.entries.map((e) => e.series.key)),
      },
    },
    completeness: unrepresented.length ? "partial" : "complete",
    links,
    left_ink: left.length,
    // The loose text of its key becomes the figure's (chartAmong).
    ...(legend?.claimed || titled.length === 1 ? { claims: [...(legend?.claimed ?? []).map(({ block: own }) => own), ...titled] } : {}),
    ...(sketch ? { leaders, arcs: angleArcs.map((path) => ({ points: subpaths(path)[0], width: path.lineWidth })) } : {}),
    series_paints: seriesPaints,
    series_regions: regions,
  };
}

// The leaders drawn from a line's name to the line (layout.leaders), each from
// beside the name (chart_series 29). A key's samples are none.
export function nameLeaders(leaders, links, keyed = []) {
  const names = links.filter((link) => link.role === "series_label" && link.block.box && !keyed.includes(link.key)).map((link) => link.block.box);
  const led = leaders.flatMap((ends) => [ends, [...ends].reverse()])
    .filter(([from, to]) => names.some((box) => boxDistance(box, from) <= 5 && boxDistance(box, to) > 5) && !names.some((box) => boxDistance(box, to) <= 1));
  return led.length ? { leaders: led.map((ends) => ends.map((p) => p.map((v) => round(v, 2)))) } : {};
}

// Level and upright dashed lines of a chart with scales that show where a point
// of the graph stands, or part the plot (chart_series 24): each runs from an
// axis to a line, a plotted point, another such line, the other axis or the
// plot's far edge. Its dashes, and the solid caps drawn apart at its ends or
// at the corner of two, are joined. Three or more right across the plot, or
// many, may be a grid, and stay unread.
function dashedGuides(ink, { extent, plot: [x0, y0, x1, y1], axisLines, ticks, onAxis, meets }) {
  const pieces = [];
  for (const path of ink) {
    if (path.paint !== "stroke") continue;
    const parts = subpaths(path), dashed = Boolean(path.dash?.length) || dashRun(parts);
    if (!parts.every((points) => points.length === 2 || (points.length === 3 && !points.closed))) continue;
    const runs = parts.flatMap((points) => points.slice(1).map((p, i) => [points[i], p])).map(([a, b]) => {
      const k = Math.abs(a[1] - b[1]) <= 0.3 ? 0 : 1;
      return Math.abs(a[1 - k] - b[1 - k]) > 0.3 ? null : { path, k, at: (a[1 - k] + b[1 - k]) / 2, lo: Math.min(a[k], b[k]), hi: Math.max(a[k], b[k]), dashed };
    });
    // A path is taken whole: all of it dashes, or all of it caps.
    if (runs.length && runs.every((run) => run && (dashed || run.hi - run.lo <= 3.5))) pieces.push(...runs);
  }
  const beside = (p, q) => p.k === q.k && Math.abs(p.at - q.at) <= 0.3 && Math.abs(p.path.lineWidth - q.path.lineWidth) <= 0.05;
  let lines = [];
  for (const piece of pieces.filter((p) => p.dashed).sort((p, q) => p.lo - q.lo)) {
    const line = lines.find((other) => beside(other, piece) && piece.lo - other.hi <= 4);
    if (line) line.hi = Math.max(line.hi, piece.hi), line.paths.add(piece.path);
    else lines.push({ ...piece, paths: new Set([piece.path]) });
  }
  // A cap belongs to a line only when each of its pieces continues one.
  const caps = Map.groupBy(pieces.filter((p) => !p.dashed), (p) => p.path);
  for (const [path, runs] of caps) {
    // One lying along an axis is hidden by it.
    const seen = runs.filter((cap) => !axisLines.some(([a, b]) => Math.abs(a[1 - cap.k] - b[1 - cap.k]) <= 0.5 && Math.abs(a[1 - cap.k] - cap.at) <= 0.5));
    const owners = seen.map((cap) => lines.find((line) => beside(line, cap) && Math.max(cap.lo - line.hi, line.lo - cap.hi) <= 3.5));
    if (!owners.length || !owners.every(Boolean)) continue;
    owners.forEach((line, i) => {
      [line.lo, line.hi] = [Math.min(line.lo, seen[i].lo), Math.max(line.hi, seen[i].hi)];
      line.paths.add(path);
    });
  }
  lines = lines.filter(({ lo, hi }) => hi - lo >= 8);
  // The cap standing on an axis was taken as its tick mark.
  for (const line of lines) for (const [a, b] of axisLines) {
    const k = line.k;
    if (Math.abs(a[k] - b[k]) > 0.5 || line.at < Math.min(a[1 - k], b[1 - k]) - 1 || line.at > Math.max(a[1 - k], b[1 - k]) + 1) continue;
    const reach = Math.max(4, Math.min(8, dashPeriod(line.path)));
    if (Math.abs(line.lo - a[k]) <= reach) line.lo = a[k];
    if (Math.abs(line.hi - a[k]) <= reach) line.hi = a[k];
  }
  // One whose last gap falls at the graph reaches it.
  for (const line of lines) for (const [end, way] of [["lo", -1], ["hi", 1]]) {
    const at = (off) => (line.k ? [line.at, line[end] + way * off] : [line[end] + way * off, line.at]);
    if (onAxis(at(0)) || meets(at(0))) continue;
    for (let off = 0.5; off <= Math.min(8, dashPeriod(line.path)); off += 0.5) if (meets(at(off))) { line[end] += way * off; break; }
  }
  // An end just short of the line it turns into meets it.
  for (const line of lines) for (const other of lines) {
    if (other.k === line.k || line.at < other.lo - 2.5 || line.at > other.hi + 2.5) continue;
    if (Math.abs(line.lo - other.at) <= 2.5) line.lo = other.at;
    if (Math.abs(line.hi - other.at) <= 2.5) line.hi = other.at;
  }
  const ends = ({ k, at, lo, hi }) => (k ? [[at, hi], [at, lo]] : [[lo, at], [hi, at]]);
  const along = (p, { k, at, lo, hi }) => Math.abs(p[1 - k] - at) <= 1.5 && lo - 1.5 <= p[k] && p[k] <= hi + 1.5;
  // The plot's edges, or the grid's where the axes run on past it.
  const edge = (p) => [[x0, y0, x1, y1], ...(extent ? [extent] : [])].some(([a, b, c, d]) => [p[0] - a, c - p[0], p[1] - b, d - p[1]].some((off) => Math.abs(off) <= 4));
  const whole = lines.filter((line) => line.hi - line.lo >= 0.9 * (line.k ? y1 - y0 : x1 - x0));
  // Lines that each end on the graph are no grid (chart_series 38).
  if (lines.length > 12 || [0, 1].some((k) => whole.filter((line) => line.k === k && !ends(line).some((p) => !onAxis(p) && meets(p)) && ticks[1 - k].some((at) => Math.abs(at - line.at) <= 0.5)).length >= 3)) return [];
  const held = (p, line) => onAxis(p) || edge(p) || meets(p) || lines.some((other) => other !== line && other.k !== line.k && along(p, other));
  return lines.filter((line) => {
    const [a, b] = ends(line);
    // Or it measures the gap between two plotted lines (chart_series 48).
    return ((onAxis(a) || onAxis(b) || whole.includes(line)) && held(a, line) && held(b, line)) || (meets(a) && meets(b) && !meets([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]));
  }).map((line) => {
    const dash = line.path.dash ?? [];
    return { points: ends(line), paths: line.paths, width: line.path.lineWidth, dashed: dash.length && dash.every((d, i) => i % 2 || d <= line.path.lineWidth + 0.01) ? "dotted" : true };
  });
}

const area = (points) => Math.abs(points.reduce((sum, [x, y], i) => {
  const [u, v] = points[(i + 1) % points.length];
  return sum + x * v - u * y;
}, 0)) / 2;
// Whether a point lies in a closed shape.
const inShape = ([x, y], points) => points.reduce((odd, [a, b], i) => {
  const [c, d] = points[(i + 1) % points.length];
  return (b > y) !== (d > y) && x < a + ((y - b) * (c - a)) / (d - b) ? !odd : odd;
}, false);

// Shapes and shaded regions (chart_series 21): on axes named by letters alone,
// closed straight-sided outlines and tinted fills of at most 12 corners; on
// any axes, tinted fills other than a bar standing on an axis. A fill and
// an outline through the same corners are one shape. The paths read leave
// `unread`, with a patch of a region's own tint behind a label on it.
// points: the corners on the page, the first not repeated.
function readShapes(unread, { labels, inside, base, coordinates }) {
  const out = [], own = new Set();
  const clean = (points) => {
    let list = points.filter((p, i) => !i || distance(p, points[i - 1]) > 0.5);
    if (list.length > 1 && distance(list[0], list.at(-1)) <= 0.5) list = list.slice(0, -1);
    return points.curved ? list : list.filter((p, i) => offSegment(p, list.at(i - 1), list[(i + 1) % list.length]) > 0.2);
  };
  const dark = (path) => ((path.colorSpace === "DeviceCMYK" || blackInk(path)) && path.color?.at(-1) >= 0.84) || /^#[0-2][0-9a-f][0-2][0-9a-f][0-2]/.test(paintColour(path) ?? "#000000");
  const patch = (path) => labels.some(({ box: [a, b, c, d] }) => path.bbox[0] <= a + 2 && c - 2 <= path.bbox[2] && path.bbox[3] - path.bbox[1] <= 1.5 * (d - b) &&
    path.bbox[2] - path.bbox[0] <= c - a + (d - b) && path.bbox[1] <= (b + d) / 2 && (b + d) / 2 <= path.bbox[3]);
  for (const path of unread) {
    const stroke = path.paint === "stroke";
    if (path.dash?.length || white(path) || (stroke ? !coordinates : dark(path) || patch(path))) continue;
    const parts = subpaths(path).map((points) => {
      const curved = Boolean(points.curved), corners = clean(points), box = [0, 1].flatMap((k) => [Math.min(...corners.map((p) => p[k])), Math.max(...corners.map((p) => p[k]))]);
      const closed = !stroke || points.closed || distance(points[0], points.at(-1)) <= 0.5, [w, h] = [box[1] - box[0], box[3] - box[2]];
      const bar = !coordinates && barOutline(path) && base.some(([a, b]) => (Math.abs(a[1] - b[1]) < 0.5 ? Math.abs(box[3] - a[1]) : Math.abs(box[0] - a[0])) <= 1.5);
      return closed && !bar && corners.length >= 3 && (curved ? !stroke : corners.length <= 12) && Math.max(w, h) > MARKER.max && Math.min(w, h) > 2 &&
        corners.every((p) => inside(p)) ? { points: corners, curved } : null;
    });
    if (!parts.length || !parts.every(Boolean)) continue;
    own.add(path);
    for (const { points, curved } of parts) {
      const same = out.find((shape) => (stroke ? !shape.outlined : !shape.filled) && [[points, shape.points], [shape.points, points]]
        .every(([list, other]) => list.every((p) => other.some((q) => distance(p, q) <= 1))));
      // Thinned, a curved outline keeps the ends of its long straight sides.
      const long = (i) => [points.at(i - 1), points[(i + 1) % points.length]].some((q) => distance(points[i], q) > 20);
      const shape = same ?? { points: curved && points.length > 60 ? points.filter((_, i) => i % Math.ceil(points.length / 60) === 0 || long(i)) : points, curved, filled: false, outlined: false };
      if (stroke) Object.assign(shape, { outlined: true, width: path.lineWidth });
      else Object.assign(shape, { filled: true, fill: paintColour(path) });
      if (!same) out.push(shape);
    }
  }
  for (const path of unread) if (path.paint !== "stroke" && !own.has(path) && patch(path) && out.some((shape) => shape.fill === paintColour(path))) own.add(path);
  // A tint wholly inside another of the same tint shows nothing.
  for (const shape of [...out]) if (!shape.outlined && out.some((other) => other !== shape && other.fill === shape.fill && !other.curved && area(other.points) > area(shape.points) &&
    shape.points.every((p) => inShape(p, other.points) || lineGap([...p, ...p], [...other.points, other.points[0]]) <= 1))) out.splice(out.indexOf(shape), 1);
  if (out.length > 12) return [];
  for (const path of own) unread.delete(path);
  // Specks where an outline's corner was drawn.
  if (out.length) for (const path of unread) if (path.paint === "stroke" && Math.max(path.bbox[2] - path.bbox[0], path.bbox[3] - path.bbox[1]) <= 2 &&
    out.some(({ points }) => points.some((p) => boxDistance(path.bbox, p) <= 1))) unread.delete(path);
  return out.map((shape, i) => ({ key: "shape:" + (i + 1), ...shape }));
}

// The page's hatched areas that lie on a plot (bar-patterns.js).
export const areasOn = (patterns, [x0, y0, x1, y1]) => (patterns?.areas ?? []).filter(({ box: [a, b, c, d] }) => a >= x0 - 2 && b >= y0 - 2 && c <= x1 + 2 && d <= y1 + 2 && c - a > 5 && d - b > 5);

// Bands of a stacked area chart (chart_series 46): two or more straight-sided
// outlines, each from the plot's left side to its right, the first standing on
// the x axis and every other on the one below it, each in a tint or a pattern
// of its own. Else null. top, foot: a band's two edges, left to right.
function stackedBands(unread, patterns, [x0, y0, x1, y1]) {
  const found = [];
  for (const path of unread) {
    const parts = path.paint === "endPath" || path.dash?.length || path.segments.some(([op]) => op === "C") ? [] : subpaths(path);
    if (parts.length !== 1 || Math.abs(path.bbox[0] - x0) > 1 || Math.abs(path.bbox[2] - x1) > 1) continue;
    const points = parts[0].filter((p, i, all) => all.findIndex((q) => distance(p, q) <= 0.5) === i), side = (x) => points.filter((p) => Math.abs(p[0] - x) <= 1).sort((p, q) => p[1] - q[1]);
    const [left, right] = [side(x0), side(x1)];
    if (points.length < 4 || !(parts[0].closed || distance(parts[0][0], parts[0].at(-1)) <= 0.5 || path.paint !== "stroke") || left.length !== 2 || right.length !== 2) continue;
    // Round it from its upper left corner, the way that goes along the top.
    const start = points.indexOf(left[0]), round_ = [...points.slice(start), ...points.slice(0, start)], loop = round_[1] === left[1] ? [round_[0], ...round_.slice(1).reverse()] : round_, turn = loop.indexOf(right[0]);
    const top = loop.slice(0, turn + 1), foot = loop.slice(turn + 1).reverse();
    if (foot[0] !== left[1] || foot.at(-1) !== right[1] || [top, foot].some((edge) => edge.some((p, i) => i && p[0] < edge[i - 1][0] - 0.1))) continue;
    const same = found.find((band) => [[band.points, loop], [loop, band.points]].every(([list, other]) => list.every((p) => other.some((q) => distance(p, q) <= 1))));
    const band = same ?? { points: loop, top, foot, paths: [], width: 0, fill: null, over: -1 };
    if (!same) found.push(band);
    band.paths.push(path);
    if (path.paint === "stroke") band.width = path.lineWidth;
    else if (path.seqno > band.over && !white(path)) Object.assign(band, { fill: paintColour(path), over: path.seqno });
  }
  found.sort((a, b) => b.foot[0][1] - a.foot[0][1]);
  if (found.length < 2 || found[0].foot.some((p) => Math.abs(p[1] - y1) > 1.5) || found.some((band, i) => band.top.some((p) => p[1] < y0 - 1.5) ||
    (i && (band.foot.length !== found[i - 1].top.length || band.foot.some((p, k) => distance(p, found[i - 1].top[k]) > 1.5))))) return null;
  for (const band of found) {
    const box = [0, 1].map((k) => Math.min(...band.points.map((p) => p[k]))).concat([0, 1].map((k) => Math.max(...band.points.map((p) => p[k])))), laid = patternIn(patterns, box);
    if (!laid || laid.last < band.over) continue;
    band.fill = "pattern:" + laid.kind;
    band.paths.push(...unread.filter((path) => laid.seqnos.includes(path.seqno)));
  }
  if (found.some(({ fill }) => !fill) || new Set(found.map(({ fill }) => fill)).size !== found.length) return null;
  // An outline the axes took a side of is still that band's.
  for (const path of unread) if (path.paint === "stroke" && !path.dash?.length && !found.some(({ paths }) => paths.includes(path)) && path.segments.every(([op]) => op !== "C")) {
    const own = found.find(({ points }) => subpaths(path).flat().every((p) => points.some((q, i) => offSegment(p, q, points[(i + 1) % points.length]) <= 1)));
    if (own) own.paths.push(path), own.width ||= path.lineWidth;
  }
  for (const band of found) band.width ||= Math.max(...found.map(({ width }) => width));
  return { series: found.map((band, i) => ({ key: "shape:" + (i + 1), ...band })), paths: found.flatMap(({ paths }) => paths) };
}

// Bars (kinds bar and histogram): straight-sided outlines or fills through the
// corners of a box, standing on the axis the categories run along (the x axis
// of a histogram). Shapes with one cross extent are one column; rules across
// it and the edges of its shapes cut it into stacked parts, each painted with
// the last fill covering it (or none). A column must stand on the axis and,
// on a bar chart, centre within half a step of one category; a histogram
// needs two or more columns, none stacked. Parts sort into one series per
// paint; two parts of one paint in one category give nothing. Null when there
// are no bar shapes or they cannot be read; then they stay unread.
// A pattern stands for a bar's paint as "pattern:" and its place in the page's list.
// It lies at its own place in the painting order: a fill laid over it hides it.
const patternFill = (patterns, box) => { const own = patternIn(patterns, box); return own ? { fill: "pattern:" + own.kind, over: own.last } : null; };
const laidIn = (fill) => (fill?.startsWith("pattern:") ? { kind: Number(fill.slice(8)) } : null);
function readBars(value, unread, { sx, sy, categorical, coordinates, patterns, stubs = [], level = false, zero = null, across = null }) {
  const layout = value.layout, flat = level || categorical?.orientation === "y";
  const numeric = flat ? sx : sy;
  if (!numeric || (!categorical && !sx)) return null;
  const base = zero ?? (flat ? layout.axes["axis:y"].line[0][0] : layout.axes["axis:x"].line[0][1]);
  const cross = (b) => (flat ? [b[1], b[3]] : [b[0], b[2]]), along = (b) => (flat ? [b[0], b[2]] : [b[1], b[3]]);
  const shapes = [], rules = [];
  for (const path of unread) {
    const box = barOutline(path);
    if (box) shapes.push({ path, box, over: path.seqno, ...(path.paint === "stroke" ? patternFill(patterns, box) ?? { fill: null } : { fill: paintColour(path) }) });
    else if (path.paint === "stroke") {
      const parts = subpaths(path);
      if (parts.length === 1 && parts[0].length === 2) rules.push({ path, box: path.bbox });
    }
  }
  // Touching bars may be drawn without the side the next bar has: up from the axis,
  // over, and down only to the next bar's top.
  if (!flat && !categorical && shapes.length) {
    const steps = [...unread].filter((path) => path.paint === "stroke" && !path.dash?.length && !shapes.some((shape) => shape.path === path) && [3, 4].includes(path.segments.length)).flatMap((path) => {
      const parts = subpaths(path), [p, q, r, s = r] = parts[0] ?? [];
      return parts.length === 1 && r && Math.abs(p[1] - base) <= 1.5 && Math.abs(p[0] - q[0]) <= 0.3 && base - q[1] > 1.5 && Math.abs(q[1] - r[1]) <= 0.3 && r[0] - q[0] > 1.5 && Math.abs(r[0] - s[0]) <= 0.3 && s[1] >= r[1] - 0.3
        ? [{ path, box: [p[0], q[1], r[0], p[1]], over: path.seqno, fill: null }] : [];
    });
    const side = (at) => [...shapes, ...steps].some(({ box }) => Math.abs(box[0] - at) <= 0.5);
    if (steps.every(({ box }) => side(box[2]))) shapes.push(...steps);
  }
  // A bar with no paint and no end is left for the candidate to finish: it has no value.
  const unfinished = shapes.filter(({ path, box, fill }) => {
    if (fill || path.paint !== "stroke" || path.segments.length !== 4 || shapes.some((other) => other.path !== path && other.box.every((v, k) => Math.abs(v - box[k]) <= 1))) return false;
    const points = subpaths(path)[0], end = flat ? box[2] : box[1], k = flat ? 0 : 1;
    return Math.abs(points[0][k] - end) <= 0.5 && Math.abs(points[3][k] - end) <= 0.5 && Math.abs((flat ? box[0] : box[3]) - base) <= 1.5 &&
      !rules.some((rule) => along(rule.box).every((v) => Math.abs(v - end) <= 0.5) && cross(rule.box)[0] <= cross(box)[0] + 0.75 && cross(rule.box)[1] >= cross(box)[1] - 0.75);
  });
  for (const shape of unfinished) shapes.splice(shapes.indexOf(shape), 1);
  if (!shapes.length) return null;
  const open = unfinished.map(({ path }) => ({ points: subpaths(path)[0], paths: [path] }));
  // Its two sides may be lines of their own, as far apart as the other bars are wide.
  const wide = cross(shapes[0].box)[1] - cross(shapes[0].box)[0], reach = ({ box }) => (flat ? box[2] - base : base - box[1]);
  const low = stubs.filter((path) => path.paint === "stroke" && path.segments.length === 2).map((path) => ({ path, box: path.bbox }));
  // On a scale of numbers too, where the bars stand clear of each other.
  const clear = shapes.length >= 2 && shapes.every((one) => shapes.every((other) => cross(one.box).every((v, k) => Math.abs(v - cross(other.box)[k]) <= 1) || cross(one.box)[0] > cross(other.box)[1] + 1 || cross(other.box)[0] > cross(one.box)[1] + 1));
  const sides = !categorical && !clear ? [] : [...rules, ...low].filter(({ box }) => cross(box)[1] - cross(box)[0] <= 0.3 && Math.abs((flat ? box[0] : box[3]) - base) <= 1.5 && reach({ box }) >= 2 &&
    !shapes.some((shape) => cross(shape.box)[0] - 1 <= cross(box)[0] && cross(box)[0] <= cross(shape.box)[1] + 1)).sort((a, b) => cross(a.box)[0] - cross(b.box)[0]);
  if (sides.length === 2 && Math.abs(cross(sides[1].box)[0] - cross(sides[0].box)[0] - wide) <= 1 && Math.abs(reach(sides[0]) - reach(sides[1])) <= 0.5)
    for (const { path } of sides) open.push({ points: subpaths(path)[0], paths: [path] });
  // A thin part of a stacked bar (under 2 pt) is as wide as the others there,
  // and a pattern laid in a thin box shows it to be a bar.
  for (const path of unread) {
    const box = barOutline(path) ? null : barOutline(path, 0.2);
    const laid = box && path.paint === "stroke" ? patternFill(patterns, box) : null;
    if (box && (laid || shapes.some((shape) => cross(shape.box).every((v, k) => Math.abs(v - cross(box)[k]) <= 0.3)) ||
      // Or a low bar by itself on the axis, as wide as the others.
      (Math.abs((flat ? box[0] : box[3]) - base) <= 1 && Math.abs(cross(box)[1] - cross(box)[0] - wide) <= 0.5))) shapes.push({ path, box, over: path.seqno, ...(laid ?? { fill: path.paint === "stroke" ? null : paintColour(path) }) });
  }
  const columns = [];
  for (const shape of shapes) {
    const [c0, c1] = cross(shape.box), column = columns.find((c) => Math.abs(c.c0 - c0) <= 0.75 && Math.abs(c.c1 - c1) <= 0.75);
    if (column) column.shapes.push(shape);
    else columns.push({ c0, c1, shapes: [shape], rules: [] });
  }
  // Values outward from the axis: page y falls as values rise.
  const outward = (pos) => (flat ? pos : -pos);
  const read = (axis, pos) => snap(axis.at(pos), axis);
  const positions = categorical && layout.axes[categorical.key].categories;
  const stepOf = positions && Math.min(...positions.slice(1).map((p, i) => p - positions[i]));
  const parts = [], floating = [];
  for (const column of columns.sort((a, b) => a.c0 - b.c0)) {
    const ends = column.shapes.flatMap((s) => along(s.box));
    const near = flat ? Math.min(...ends) : Math.max(...ends);
    if (zero !== null ? !column.shapes.some(({ box }) => along(box).some((v) => Math.abs(v - base) <= 1.5)) || column.shapes.some(({ box }) => box[1] < base - 1.5 && box[3] > base + 1.5) : Math.abs(near - base) > 1.5) {
      // Small boxes standing on nothing may be the samples of a key printed
      // inside the plot (chart_series 22): keyOf names them.
      // One hanging from the 0 is a bar below it.
      if (!categorical || (across !== null && column.shapes.some(({ box }) => Math.abs(box[1] - across) <= 1.5)) || column.shapes.some(({ box }) => Math.max(box[2] - box[0], box[3] - box[1]) > 40)) return null;
      floating.push(column);
      continue;
    }
    for (const rule of rules) {
      const [r0, r1] = cross(rule.box), [a0, a1] = along(rule.box);
      if (Math.abs(a1 - a0) <= 0.3 && Math.abs(r0 - column.c0) <= 0.75 && Math.abs(r1 - column.c1) <= 0.75) column.rules.push(rule);
    }
    // A side of a part drawn over again is the bar's.
    for (const { path, box } of rules) {
      const [r0, r1] = cross(box), [a0, a1] = along(box);
      if (r1 - r0 <= 0.3 && a1 - a0 > 2 && (Math.abs(r0 - column.c0) <= 0.5 || Math.abs(r0 - column.c1) <= 0.5) && a0 >= Math.min(...ends) - 0.75 && a1 <= Math.max(...ends) + 0.75) column.shapes.push({ path, box, mark: true });
    }
    const cuts = [...ends, ...column.rules.map((r) => along(r.box)[0])].sort((a, b) => outward(a) - outward(b))
      .filter((v, i, list) => !i || Math.abs(v - list[i - 1]) > (column.shapes.some(({ box }) => along(box)[1] - along(box)[0] < 2) ? 0.3 : 0.75));
    let category = null;
    if (categorical) {
      const centre = (column.c0 + column.c1) / 2,
        index = positions.map((p, i) => [Math.abs(p - centre), i]).sort((a, b) => a[0] - b[0])[0];
      if (index[0] > stepOf / 2) return null;
      // (A name printed again in the next set is told by its key.)
      const { key, label } = categorical.categories[index[1]];
      category = categorical.categories.findIndex((one) => one.label === label) === index[1] ? label : key;
    }
    for (let i = 1; i < cuts.length; i++) {
      const [lo, hi] = [cuts[i - 1], cuts[i]].sort((a, b) => a - b);
      const covering = column.shapes.filter((s) => !s.mark && along(s.box)[0] <= lo + Math.min(0.75, (hi - lo) / 2) && along(s.box)[1] >= hi - Math.min(0.75, (hi - lo) / 2));
      if (!covering.length) return null;
      const painted = covering.filter((s) => s.fill).sort((a, b) => a.over - b.over).at(-1);
      // A part within one outline has its own pattern, or marks drawn on it.
      const part = flat ? [lo, column.c0, hi, column.c1] : [column.c0, lo, column.c1, hi], marked = painted ? null : patternFill(patterns, part) ?? markedIn(patterns, part, [...unread]);
      for (const path of marked?.paths ?? []) column.shapes.push({ path, box: path.bbox, mark: true });
      // Below 0 a part reaches down from the one over it.
      const below = zero !== null && (lo + hi) / 2 > base, on = zero === null ? null : cuts.reduce((a, b) => (Math.abs(b - base) < Math.abs(a - base) ? b : a));
      const [from, to] = below ? [cuts[i], cuts[i - 1]] : [cuts[i - 1], cuts[i]];
      parts.push({ column, category, stacked: zero === null ? i > 1 : true, from: from === on ? base : from, to, fill: painted?.fill ?? marked?.fill ?? null });
    }
  }
  // One bar alone is the start of a histogram to finish, on axes that name
  // quantities (chart_series 22).
  if (!parts.length || (level && (!clear || columns.length < 3)) || (!categorical && ((columns.length < 2 && coordinates) || parts.some((p) => p.stacked)))) return null;
  // Bars of one width, each centred on a tick and with neither side on one,
  // stand for that number (`at`), not for a class of values.
  const ticks = categorical ? [] : layout.axes[level ? "axis:y" : "axis:x"].ticks ?? [], onTick = (pos) => ticks.some((tick) => Math.abs(tick - pos) <= 1);
  const single = !categorical && columns.every(({ c0, c1 }) => onTick((c0 + c1) / 2) && !onTick(c0) && !onTick(c1) && Math.abs(c1 - c0 - columns[0].c1 + columns[0].c0) <= 1);
  const series = [], place = level ? sy : sx;
  for (const part of parts) {
    let entry = series.find((s) => s.fill === part.fill);
    if (!entry) series.push((entry = { fill: part.fill, entries: [], columns: new Set() }));
    if (categorical && entry.entries.some((e) => e.category === part.category)) return null;
    entry.columns.add(part.column);
    if (categorical) (entry.spans ??= []).push([part.column.c0, part.column.c1]);
    // Where a bar's error bar would stand: the middle of an upright bar's
    // top, or of a horizontal bar's end (`flat`, chart_series 10); unstacked
    // bars of a bar chart only, null for others.
    const middle = (part.column.c0 + part.column.c1) / 2;
    if (categorical) (entry.tops ??= []).push((zero === null ? !part.stacked && !parts.some((p) => p.column === part.column && p.stacked) : !parts.some((p) => p !== part && p.column === part.column))
      ? { bar: true, ...(flat ? { flat: true } : {}), centre: flat ? [part.to, middle] : [middle, part.to], size: 1.5 } : null);
    entry.entries.push(categorical
      ? { category: part.category, value: read(numeric, part.to), ...(part.stacked ? { from: read(numeric, part.from) } : {}) }
      : { ...(single ? { at: read(place, middle) } : {}), from: read(place, level ? part.column.c1 : part.column.c0), to: read(place, level ? part.column.c0 : part.column.c1), height: read(numeric, part.to) });
  }
  for (const entry of series) {
    const marks = [...entry.columns].flatMap((c) => c.shapes).filter((s) => s.mark), shapes = [...entry.columns].flatMap((c) => c.shapes).filter((s) => !s.mark), strokes = shapes.filter((s) => !s.fill || laidIn(s.fill));
    entry.paths = [...new Set([...[...shapes, ...marks].map((s) => s.path), ...[...entry.columns].flatMap((c) => c.rules.map((r) => r.path))])];
    entry.box = [0, 1, 2, 3].map((k) => (k < 2 ? Math.min : Math.max)(...shapes.map((s) => s.box[k])));
    entry.boxes = shapes.map((s) => s.box);
    entry.width = strokes.length ? Math.max(...strokes.map((s) => s.path.lineWidth)) : 0;
  }
  // Shapes of a column shared by two series (one outline round stacked parts)
  // are each series' evidence; every bar shape is read.
  const loose = new Set(floating.flatMap((c) => c.shapes.map((s) => s.path)));
  return { kind: categorical || single || level ? "bar" : "histogram", level, series, floating: loose, unfinished: open, paths: shapes.map((s) => s.path).filter((path) => !loose.has(path)).concat(columns.flatMap((c) => [...c.rules, ...c.shapes.filter((s) => s.mark)].map((r) => r.path))) };
}

// The chart with its x axis's numbers as names, where the bars stand on them in
// like groups: each number has as many bars, two or more or stacked ones,
// centred on it together. Else null.
function tickNames(chart, unread) {
  const { value, links } = chart, axis = value.axes.find((a) => a.orientation === "x"), lay = value.layout.axes["axis:x"];
  if (axis?.scale !== "linear" || !(axis.ticks?.length >= 2) || lay.ticks?.length !== axis.ticks.length) return null;
  const boxes = [...unread].map((path) => barOutline(path)).filter((b) => b && b[3] <= value.layout.plot[3] + 1.5 && b[1] >= value.layout.plot[1] - 1.5), columns = [];
  for (const b of boxes) {
    const column = columns.find((c) => Math.abs(c.c0 - b[0]) <= 0.75 && Math.abs(c.c1 - b[2]) <= 0.75);
    if (!column) columns.push({ c0: b[0], c1: b[2], tops: [b[1]] });
    else if (!column.tops.some((top) => Math.abs(top - b[1]) <= 0.75)) column.tops.push(b[1]);
  }
  const step = Math.min(...lay.ticks.slice(1).map((p, i) => Math.abs(p - lay.ticks[i])));
  const groups = lay.ticks.map((at) => columns.filter(({ c0, c1 }) => Math.abs((c0 + c1) / 2 - at) < step / 2));
  // Numbers set at a slant may all stand a little to one side.
  // Among many a few may be left without a bar, for the candidate to draw (chart_series 48).
  const filled = groups.filter((list) => list.length), [first] = filled;
  if (!first || (filled.length < groups.length && (filled.length < 5 || filled.length < 0.8 * groups.length || !columns.some((c) => c.tops.length > 1)))) return null;
  const middles = groups.map((list) => list.length && (Math.min(...list.map((c) => c.c0)) + Math.max(...list.map((c) => c.c1))) / 2), shift = middles[groups.indexOf(first)] - lay.ticks[groups.indexOf(first)];
  groups.forEach((list, i) => { if (!list.length) middles[i] = lay.ticks[i] + shift; });
  const off = middles.map((at, i) => at - lay.ticks[i]);
  if (!columns.length || groups.flat().length !== columns.length || groups.some((list, i) => list.length && (list.length !== first.length ||
    Math.abs(off[i]) > (groups.length >= 5 && off.every((v) => Math.abs(v - off[0]) <= 0.5) ? 0.4 : 0.25) * step || Math.abs(off[i] - off[0]) > Math.max(1.5, 0.1 * step) ||
    Math.max(...list.map((c) => c.c1)) - Math.min(...list.map((c) => c.c0)) > 0.97 * step))) return null;
  if (first.length < 2 && !columns.some((c) => c.tops.length > 1)) return null;
  // Bars evenly spaced all the way stand each at a value of its own (one a year, numbered every second year).
  const lefts = columns.map((c) => c.c0).sort((p, q) => p - q), steps = lefts.slice(1).map((at, i) => at - lefts[i]);
  if (first.length > 1 && Math.max(...steps) - Math.min(...steps) <= 0.75) return null;
  const names = new Map(axis.ticks.map((tick) => [tick.key, { key: "category:x:" + tick.label, label: tick.label }]));
  const { scale, min, max, major, minor, ticks, ...words } = axis, { ticks: printed, ...place } = lay;
  if (place.label_angle) place.label_start = 4;
  return { ...chart, value: { ...value, axes: value.axes.map((a) => (a === axis ? { ...words, scale: "categorical", categories: ticks.map((tick) => names.get(tick.key)) } : a)),
    layout: { ...value.layout, axes: { ...value.layout.axes, "axis:x": { ...place, categories: middles.map((at) => round(at)) } } } },
    links: links.map((link) => (names.has(link.key) ? { ...link, key: names.get(link.key).key } : link)) };
}

// Beads on a line: the same line stroked again with round dots alone (dashes of
// no length), broader. Each line's path, with the beads' size, places and path.
function beadsOf(paths) {
  const found = new Map(), first = (path) => subpaths(path)[0]?.[0];
  for (const path of paths) {
    if (path.paint !== "stroke" || path.dash?.length !== 2 || path.dash[0] > 0.1 || path.dash[1] < 2 * path.lineWidth) continue;
    const parts = subpaths(path), under = parts.length !== 1 ? [] : paths.filter((other) => other !== path && other.paint === "stroke" && !other.dash?.length && other.lineWidth < path.lineWidth &&
      paintColour(other) === paintColour(path) && subpaths(other).length === 1 && parts[0].every((p) => offLine(p, subpaths(other)[0]) <= 0.5) &&
      Math.abs((path.bbox[2] - path.bbox[0]) - (other.bbox[2] - other.bbox[0])) <= path.dash[1]);
    if (under.length !== 1 || found.has(under[0])) continue;
    const at = [first(path)], step = path.dash[0] + path.dash[1];
    let left = step;
    parts[0].slice(1).forEach((q, i) => {
      const p = parts[0][i], long = distance(p, q);
      let t = left;
      for (; t <= long + 0.01; t += step) at.push([0, 1].map((k) => p[k] + ((q[k] - p[k]) * t) / long));
      left = t - long;
    });
    found.set(under[0], { size: path.lineWidth, at: at.map((p) => p.map((v) => Math.round(v * 100) / 100)), path });
  }
  return found;
}

// A shaded area standing on the x axis: its upper edge from left to right, over
// all the fills of its tint (one may be painted twice, a little apart). Else null.
function areaEdge(shapes, floor) {
  const edges = [];
  for (const { points } of shapes) {
    const x = points.map((p) => p[0]), low = points.filter((p) => Math.abs(p[1] - floor) <= 1.5).map((p) => p[0]), top = points.filter((p) => Math.abs(p[1] - floor) > 1.5).sort((p, q) => p[0] - q[0]);
    if (low.length < 2 || top.length < 2 || Math.min(...low) > Math.min(...x) + 1 || Math.max(...low) < Math.max(...x) - 1) return null;
    // One height at each place along it.
    const turns = points.map((p, i) => [p, points[(i + 1) % points.length]]).filter(([p, q]) => [p, q].every((one) => Math.abs(one[1] - floor) > 1.5)).map(([p, q]) => q[0] - p[0]);
    if (turns.some((v) => v > 0.5) && turns.some((v) => v < -0.5)) return null;
    edges.push(top);
  }
  const height = (edge, x) => {
    const i = edge.findIndex((p) => p[0] >= x);
    if (i <= 0) return i ? Infinity : edge[0][0] - x <= 0.5 ? edge[0][1] : Infinity;
    const [p, q] = [edge[i - 1], edge[i]];
    return q[0] - p[0] < 0.01 ? Math.min(p[1], q[1]) : p[1] + ((q[1] - p[1]) * (x - p[0])) / (q[0] - p[0]);
  };
  return edges.length > 1 ? edges[0].map(([x]) => [x, Math.min(...edges.map((edge) => height(edge, x)))]) : edges[0];
}

// The rows of a key of points and lines (chart_series 16), or null. Each row
// is a one-line name (two or more characters, a letter among them) with its
// sample just left of it, level with it: a point marker, a short level line
// (whole or in dashes), or both. At least two rows whose samples stand under
// each other, beside names that start under each other, make a key.
// labels: the figure's unclaimed labels; paths: page paths not used elsewhere.
// A key may print its samples just right of its names instead (chart_series 38).
function sampleKey(labels, paths, text, right = false, fills = new Set()) {
  // Level strokes of several rows' samples drawn in one path, each by itself
  // (chart_series 44); the path is the key's once all of them are.
  const split = new Map(), pieces = paths.flatMap((path) => {
    const parts = path.paint === "stroke" && path.segments ? subpaths(path) : [];
    if (parts.length < 2 || parts.some((points) => points.length !== 2 || Math.abs(points[0][1] - points[1][1]) > 0.3) || path.bbox[3] - path.bbox[1] < 6) return [path];
    const own = [];
    for (const segment of path.segments) {
      if (segment[0] === "M") own.push([]);
      own.at(-1)?.push(segment);
    }
    if (own.length !== parts.length) return [path];
    split.set(path, own.map((segments, k) => {
      const [[a, b], [c, d]] = parts[k];
      return { ...path, segments, bbox: [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)] };
    }));
    return split.get(path);
  });
  // Single letters name lines only under a "Key".
  const headed = labels.some((label) => KEY_TITLE.test(String(text.get(label) ?? "").trim()));
  const rows = [], beads = beadsOf(paths), beading = new Set([...beads.values()].map(({ path }) => path));
  for (const label of labels) {
    const printed = String(text.get(label) ?? "").trim().replace(/^=\s*/, ""), [a, b, c, d] = label.box, high = d - b, mid = (b + d) / 2;
    if (high > 20 || KEY_TITLE.test(printed) || !/\p{L}/u.test(printed) || (printed.replace(/\s/g, "").length < 2 && !headed)) continue;
    const near = pieces.filter(({ paint, bbox: [x0, y0, x1, y1] }) => (paint === "stroke" || Math.min(x1 - x0, y1 - y0) >= 0.05) && (right ? x0 >= c - 1 && x1 <= c + 5 * high : x0 >= a - 5 * high && x1 <= a + 1) && y0 >= b - 3 && y1 <= d + 3);
    const levels = [];
    for (const path of near.filter((p) => p.paint === "stroke" && !beading.has(p)))
      for (const points of subpaths(path)) {
        if (points.length !== 2 || Math.abs(points[0][1] - points[1][1]) > 0.3 || Math.abs(points[0][1] - mid) > high / 3) continue;
        const [x0, x1] = [points[0][0], points[1][0]].sort((p, q) => p - q), same = levels.find((l) => Math.abs(l.y - points[0][1]) <= 0.3);
        if (same) [same.x0, same.x1, same.dashed] = [Math.min(same.x0, x0), Math.max(same.x1, x1), true];
        else levels.push({ y: points[0][1], x0, x1, dashed: Boolean(path.dash?.length), ...(beads.has(path) ? { beads: beads.get(path) } : {}) });
        if (path.dash?.length) (same ?? levels.at(-1)).dash = path.dash;
      }
    const line = levels.sort((p, q) => q.x1 - q.x0 - p.x1 + p.x0)[0], stroke = line && line.x1 - line.x0 >= 0.7 * high ? line : null;
    const marks = findMarkers(near, ([x, y]) => Math.abs(y - mid) <= high / 3 && (!stroke || (stroke.x0 - 1 <= x && x <= stroke.x1 + 1))).markers.sort((p, q) => q.centre[0] - p.centre[0]);
    // A line's sample may carry its marker twice, at its two ends.
    const twice = marks.length === 2 && stroke && marks[0].style === marks[1].style && Math.abs(marks[0].size - marks[1].size) <= 0.5 && marks[0].centre[0] - marks[1].centre[0] > marks[0].size;
    // A square in the tint of a shaded area of the graph (chart_series 41).
    const tint = !marks.length && !stroke && near.filter((path) => path.paint !== "stroke" && fills.has(paintColour(path)) && barOutline(path));
    if (tint?.length === 1 && near.length === 1) {
      const box = tint[0].bbox;
      rows.push({ label, text: printed, fill: paintColour(tint[0]), paths: new Set(tint), at: (box[0] + box[2]) / 2, left: a, swatch: box });
      continue;
    }
    if ((marks.length > 1 && !twice) || (!marks.length && !stroke)) continue;
    // The sample's own ink. Another filled shape in it is an arrowhead: a
    // pointer from the name, no sample.
    const start = Math.min(stroke?.x0 ?? Infinity, marks.length ? marks.at(-1).centre[0] - marks.at(-1).size / 2 : Infinity) - 1.5;
    const own = near.filter((path) => path.bbox[0] >= start);
    if (own.some((path) => path.paint !== "stroke" && !marks.some((one) => one.paths.includes(path)))) continue;
    const mark = marks[0], [mx, my] = mark?.centre ?? [], last = Math.max(stroke?.x1 ?? -Infinity, mark ? mx + mark.size / 2 : -Infinity);
    if ((right ? start + 1.5 - c : a - last) > 1.5 * high) continue;
    rows.push({ label, text: printed, mark, dashed: Boolean(stroke?.dashed), dash: stroke?.dash, ...(stroke?.beads ? { beads: stroke.beads } : {}), paths: new Set(own), at: mark ? mx : (stroke.x0 + stroke.x1) / 2, left: a,
      // The error bar printed on it: an upright stroke through its marker with a cap at each end.
      bar: (() => {
        const lines = mark ? own.filter((path) => path.paint === "stroke" && path.segments.length === 2).map((path) => path.bbox) : [];
        const stem = lines.find(([p, q, r, s]) => r - p <= 0.3 && Math.abs(p - mx) <= 0.5 && q < my && my < s);
        return stem && [stem[1], stem[3]].every((y) => lines.some(([p, q, r, s]) => s - q <= 0.3 && Math.abs(q - y) <= 0.5 && r - p >= 2 && Math.abs((p + r) / 2 - mx) <= 0.5)) ? [stem[1], stem[3]] : null;
      })(),
      marker: mark && [mx - mark.size / 2, my - mark.size / 2, mx + mark.size / 2, my + mark.size / 2],
      ...(twice ? { marks: marks.map((one) => one.centre).reverse() } : {}),
      stroke: stroke && [stroke.x0, stroke.y - 2, stroke.x1, stroke.y + 2] });
  }
  const columns = rows.map((row) => rows.filter((other) => (Math.abs(other.at - row.at) <= (right ? 2 : 1) ||
    // A dashed sample may end short of a solid one that starts level with it.
    (row.stroke && other.stroke && Math.abs(other.stroke[0] - row.stroke[0]) <= 0.5 && Math.abs(other.at - row.at) <= 3)) && Math.abs(other.left - row.left) <= 2));
  const key = columns.sort((p, q) => q.length - p.length)[0];
  if (!(key?.length >= 2)) return right ? null : sampleKey(labels, paths, text, true, fills);
  for (const [path, own] of split) if (own.every((piece) => key.some((row) => row.paths.has(piece)))) key.find((row) => row.paths.has(own[0])).paths.add(path);
  // A name may run on over the lines set under it that have no sample of their
  // own (pieces of one label, mcq-chart.js splitLabels; chart_series 44).
  for (const row of key) {
    let rest = row.label.split_of ? labels.filter((label) => label !== row.label && label.split_of === row.label.split_of).sort((p, q) => p.box[1] - q.box[1]) : [];
    // Or a line of its own set right under it, flush with it, before the next row (chart_series 51).
    if (!right && !rest.length) {
      const [, , , foot] = row.label.box, high = foot - row.label.box[1];
      const under = labels.filter((label) => label !== row.label && !rows.some((other) => other.label === label) && Math.abs(label.box[0] - row.left) <= 1 &&
        label.box[1] > row.label.box[1] + high / 2 && label.box[1] - foot <= 0.2 * high && /^\p{Ll}{2}/u.test(String(text.get(label) ?? "").trim()));
      if (under.length === 1) rest = under;
    }
    if (!rest.length || rest.some((label) => label.box[1] < row.label.box[1] || rows.some((other) => other.label === label))) continue;
    row.rest = rest;
    row.lines = [row.text, ...rest.map((label) => String(text.get(label) ?? "").trim())];
    row.text = row.lines.join(" ");
  }
  return key;
}

// Level arrows under the plot that run along at least half of it.
function footArrows(paths, [x0, , x1, y1], { box }) {
  const found = [];
  for (const shaft of paths) {
    const parts = shaft.paint === "stroke" && !shaft.dash?.length ? subpaths(shaft) : [], [a, b, c, d] = shaft.bbox;
    if (parts.length !== 1 || parts[0].length !== 2 || d - b > 0.3 || b < y1 + 3 || d > box[3] + 3 || c - a < 20 || a < x0 - 3 || c > x1 + 12) continue;
    const heads = paths.filter((path) => path !== shaft && path.paint !== "stroke" && !white(path) && Math.max(path.bbox[2] - path.bbox[0], path.bbox[3] - path.bbox[1]) <= 15 &&
      Math.abs((path.bbox[1] + path.bbox[3]) / 2 - b) <= 0.5 && [a, c].some((x) => path.bbox[0] - 1 <= x && x <= path.bbox[2] + 1) && arrowShape(path));
    if (heads.length === 2 && Math.abs(heads[0].bbox[0] - heads[1].bbox[0]) >= 20) {
      const [one, two] = [...heads].sort((p, q) => p.bbox[0] - q.bbox[0]), size = [one.bbox[2] - one.bbox[0], (one.bbox[3] - one.bbox[1]) / 2].map((v) => Math.round(v * 100) / 100);
      found.push({ kind: "arrow", heads: ["start", "end"], points: [[one.bbox[0], b], [two.bbox[2], b]], width: shaft.lineWidth, dashed: false, paths: new Set([shaft, one, two]), place: { head: size } });
      continue;
    }
    if (heads.length !== 1 || c - a < 0.5 * (x1 - x0)) continue;
    const [p, , q] = heads[0].bbox, right = Math.abs((p + q) / 2 - c) < Math.abs((p + q) / 2 - a), size = [q - p, (heads[0].bbox[3] - heads[0].bbox[1]) / 2].map((v) => Math.round(v * 100) / 100);
    found.push({ kind: "arrow", points: right ? [[a, b], [q, b]] : [[c, b], [p, b]], width: shaft.lineWidth, dashed: false, paths: new Set([shaft, heads[0]]), place: { head: size } });
  }
  return found;
}

// Periods named in a row over the graph (chart_series 37): a level line across
// the plot, in its top quarter, and the upright guides from side to side of it
// part the strip above into as many cells as there are names in it, one in each.
// The plot's own far sides close the row and are drawn with it.
function periodBands(gridlike, guides, [x0, y0, x1, y1], links, paths) {
  const flat = (path, k) => path.bbox[k + 2] - path.bbox[k] <= 0.3, sides = gridlike.filter((path) => flat(path, 0) && Math.abs(path.bbox[0] - x1) <= 1 && path.bbox[1] <= y0 + 1 && path.bbox[3] >= y1 - 1);
  const inner = gridlike.filter((path) => !sides.includes(path)), [path] = inner;
  if (inner.length !== 1) return null;
  const [, at, , low] = path.bbox;
  if (path.bbox[2] - path.bbox[0] < 0.98 * (x1 - x0) || low - at > 0.3 || at - y0 < 5 || at - y0 > 0.25 * (y1 - y0)) return null;
  const walls = guides.filter(({ kind, points: [a, b, ...more] }) => !kind && !more.length && Math.abs(a[0] - b[0]) <= 0.3 && Math.min(a[1], b[1]) <= y0 + 4 && Math.max(a[1], b[1]) >= at);
  const edges = [x0, ...walls.map(({ points: [[x]] }) => x).sort((p, q) => p - q), x1], held = links.filter(({ block: { box } }) => (box[1] + box[3]) / 2 > y0 && (box[1] + box[3]) / 2 < at);
  const cells = edges.slice(1).map((to, i) => ({ from: edges[i], to, own: held.filter(({ block: { box } }) => box[0] >= edges[i] - 1 && box[2] <= to + 1) }));
  if (cells.length < 2 || held.length !== cells.length || cells.some(({ own }) => own.length !== 1)) return null;
  // The dots that end the uprights at the top are part of them.
  for (const wall of walls) {
    const dots = paths.filter((one) => one.bbox && one.paint === "stroke" && !one.dash?.length && one.bbox[3] - one.bbox[1] <= 1 && one.bbox.every((v, k) => k % 2 ? v >= y0 - 0.5 && v <= y0 + 4 : Math.abs(v - wall.points[0][0]) <= 0.3));
    for (const dot of dots) wall.paths.add(dot);
    if (dots.length) wall.points = wall.points.map(([x, y]) => (y <= y0 + 4 ? [x, y0] : [x, y]));
  }
  const top = paths.find((one) => one.bbox && one.paint === "stroke" && flat(one, 1) && Math.abs(one.bbox[1] - y0) <= 1 && one.bbox[2] - one.bbox[0] >= 0.98 * (x1 - x0));
  return [...(top ? [{ points: [[x0, y0], [x1, y0]], width: top.lineWidth, dashed: false, paths: new Set([top]) }] : []),
    ...sides.map((side) => ({ points: [[x1, y1], [x1, y0]], width: side.lineWidth, dashed: false, paths: new Set([side]) })),
    { points: [[x0, at], [x1, at]], width: path.lineWidth, dashed: false, paths: new Set([path]) },
    ...cells.map(({ from, to, own }) => ({ kind: "band", points: [[from, y0], [to, at]], width: 0, dashed: false, paths: new Set(), named: own }))];
}
// A low bar drawn in the plot over a stretch of the x axis, off the axis, its
// name just under or over it ("Epinephrine infusion"), with the pattern laid in
// it; and an arrow that rises or falls from it (chart_series 37).
function namedStretches(unread, ink, [x0, y0, x1, y1], links, patterns) {
  const found = [];
  for (const path of unread) {
    const box = path.paint === "stroke" && !path.dash?.length && barOutline(path), high = box && box[3] - box[1];
    if (!box || high > 12 || box[2] - box[0] < 2 * high || box[0] < x0 - 1 || box[2] > x1 + 1 || box[1] < y0 || box[3] > y1 - 3) continue;
    const names = links.filter(({ block: { box: [a, b, c, d] } }) => a < box[2] && c > box[0] && Math.max(b - box[3], box[1] - d) <= 0.8 * (d - b));
    if (names.length !== 1) continue;
    const laid = patternIn(patterns, box);
    found.push({ kind: "stretch", points: [[box[0], box[3]], [box[2], box[1]]], width: path.lineWidth, dashed: false, paths: new Set([path]), named: names, ...(laid ? { place: { pattern: patterns.kinds[laid.kind] } } : {}) });
    for (const stem of ink) {
      const [a, b, c, d] = stem.bbox;
      if (stem === path || stem.paint !== "stroke" || stem.dash?.length || stem.segments.length !== 2 || c - a > 0.3 || d - b < 5 || a < box[0] - 0.5 || a > box[2] + 0.5) continue;
      const up = Math.abs(d - box[1]) <= 0.5 || Math.abs(d - box[3]) <= 0.5, down = Math.abs(b - box[3]) <= 0.5 || Math.abs(b - box[1]) <= 0.5, tip = up ? b : d;
      const heads = up === down ? [] : ink.filter((one) => one.paint !== "stroke" && Math.max(one.bbox[2] - one.bbox[0], one.bbox[3] - one.bbox[1]) <= 9 && Math.abs((one.bbox[0] + one.bbox[2]) / 2 - a) <= 0.6 && one.bbox[1] - 1 <= tip && tip <= one.bbox[3] + 1);
      if (heads.length !== 1) continue;
      const [[p, q, r, s]] = heads.map((one) => one.bbox);
      found.push({ kind: "arrow", points: [[a, up ? d : b], [a, up ? Math.min(q, tip) : Math.max(s, tip)]], width: stem.lineWidth, dashed: false, paths: new Set([stem, heads[0]]), place: { head: [round(s - q), round((r - p) / 2)], ...(heads[0].segments.length > 6 ? { open: true } : {}) } });
    }
  }
  return found;
}

// Arrows from words to a value of the x axis (chart_series 35): standing under
// the axis, each rising to it, or above it, each pointing down (chart_series
// 38). A filled head, its shaft (a stroke or a thin filled bar) behind it, and
// the words set one line under another, centred behind the shaft.
function axisArrows(paths, [x0, y0, x1, y1], links, text) {
  const found = [], high = ({ block: { box, lines } }) => (box[3] - box[1]) / Math.max(1, lines?.length ?? 1);
  for (const head of paths) {
    const [a, b, c, d] = head.bbox, x = (a + c) / 2, down = b < y1 && d <= y1 + 1;
    if (x < x0 - 1 || x > x1 + 1 || (down ? d > y1 + 1 || y0 - d > 45 : b - y1 > 45) || Math.max(c - a, d - b) > 15 || head.paint === "stroke" || white(head)) continue;
    const tips = arrowShape(head)?.points.filter((p) => (down ? p[1] >= d - 0.3 : p[1] <= b + 0.3)) ?? [];
    if (tips.length !== 1 || Math.abs(tips[0][0] - x) > 0.5) continue;
    const shafts = paths.filter((path) => path !== head && path.paint !== "endPath" && path.segments.length <= 5 && Math.abs((path.bbox[0] + path.bbox[2]) / 2 - x) <= 0.5 && path.bbox[2] - path.bbox[0] <= 0.6 * (c - a) &&
      (down ? path.bbox[3] <= d + 0.5 && path.bbox[3] >= b - 1 && b - path.bbox[1] >= 3 && b - path.bbox[1] <= 60 : path.bbox[1] >= b - 0.5 && path.bbox[1] <= d + 1 && path.bbox[3] - d >= 2));
    if (shafts.length !== 1) continue;
    const [shaft] = shafts, foot = down ? shaft.bbox[1] : shaft.bbox[3], named = [];
    for (const link of [...links].sort((p, q) => (down ? q.block.box[3] - p.block.box[3] : p.block.box[1] - q.block.box[1]))) {
      const { box } = link.block, gap = down ? (named.length ? named.at(-1).block.box[1] : foot) - box[3] : box[1] - (named.length ? named.at(-1).block.box[3] : foot);
      if (Math.abs((box[0] + box[2]) / 2 - x) <= 3 && gap >= -0.3 * high(link) && gap <= high(link) * (named.length ? 0.5 : 1)) named.push(link);
    }
    if (down) named.reverse();
    if (!named.length || !/\p{L}{3}/u.test(String(text.get(named[0].block) ?? ""))) continue;
    const rows = named.flatMap(({ block }) => String(text.get(block)).split("\n").map((row, i, all) => {
      const [p, q, r, s] = block.box, step = (s - q) / all.length;
      return { text: row.trim(), box: [p, q + i * step, r, q + (i + 1) * step].map((v) => round(v)) };
    }));
    found.push({ kind: "arrow", points: [[x, foot], tips[0]], width: shaft.paint === "stroke" ? shaft.lineWidth : shaft.bbox[2] - shaft.bbox[0], dashed: false, paths: new Set([shaft, head]), named,
      label: rows.map((row) => row.text).join(" "), place: { head: [round(d - b), round((c - a) / 2)],
        label: [0, 1].map((k) => Math.min(...rows.map(({ box }) => box[k]))).concat([2, 3].map((k) => Math.max(...rows.map(({ box }) => box[k])))), ...(rows.length > 1 ? { lines: rows } : {}) } });
  }
  return found;
}

// How far a point lies from a drawn line.
function offLine(p, line) {
  return Math.min(...line.slice(1).map((q, i) => {
    const o = line[i], d = [q[0] - o[0], q[1] - o[1]], n = d[0] ** 2 + d[1] ** 2;
    const t = n ? Math.max(0, Math.min(1, ((p[0] - o[0]) * d[0] + (p[1] - o[1]) * d[1]) / n)) : 0;
    return distance(p, [o[0] + t * d[0], o[1] + t * d[1]]);
  }));
}
const boxesMeet = (p, q) => p[0] <= q[2] && q[0] <= p[2] && p[1] <= q[3] && q[1] <= p[3];
const boxDistance = ([a, b, c, d], [x, y]) => Math.hypot(Math.max(a - x, 0, x - c), Math.max(b - y, 0, y - d));
// A smooth curve whose tight bends were read at few points (each looks a corner),
// with the places halfway and quarter way along its printed Béziers put between
// them; null when it has no such bend, or a true corner.
function tightBends(points, paths) {
  const bends = points.map((p, i) => (i && i < points.length - 1 ? Math.abs(turnAt(points[i - 1], p, points[i + 1])) : 0));
  if (!bends.some((bend, i) => bend > 20 && bend > 2 * Math.max(bends[i - 1], bends[i + 1]))) return null;
  const runs = [...paths].map((path) => mixedSegments(path));
  const smooth = runs.every((parts) => parts.every(([from, to, bent], i) => {
    const [last, end, was] = parts[i - 1] ?? [];
    if (!i || distance(end, from) > 0.01) return true;
    const into = was && distance(was[1], from) > 0.05 ? was[1] : last, out = bent && distance(bent[0], from) > 0.05 ? bent[0] : to;
    return Math.abs(turnAt(into, from, out)) <= 10;
  }));
  if (!smooth) return null;
  // A curve drawn in pieces that run to and fro is followed piece by piece.
  const followed = runs.flatMap((parts) => parts.filter(([, , bent]) => bent).reduce((all, part) => {
    const last = all.at(-1)?.at(-1);
    if (last && distance(last[1], part[0]) <= 0.01) all.at(-1).push(part);
    else all.push([part]);
    return all;
  }, []));
  const steps = 160, dense = followed.map((parts) => parts.flatMap(([a, d, [b, c]]) => Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps, u = 1 - t;
    return [0, 1].map((k) => u ** 3 * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t ** 3 * d[k]);
  })));
  const nearest = (run, p) => run.reduce((best, q, i) => (distance(p, q) < distance(p, run[best]) ? i : best), 0);
  return points.flatMap((p, i) => {
    const q = points[i + 1];
    if (!q || distance(p, q) < 3) return [p];
    const found = dense.map((run) => ({ run, m: nearest(run, p), n: nearest(run, q) })).filter(({ run, m, n }) => Math.abs(n - m) >= 8 && Math.abs(n - m) <= 3 * steps && distance(run[m], p) <= 0.75 && distance(run[n], q) <= 0.75)
      .sort((one, two) => Math.abs(two.n - two.m) - Math.abs(one.n - one.m))[0];
    return found ? [p, ...[0.25, 0.5, 0.75].map((t) => found.run[Math.round(found.m + t * (found.n - found.m))])] : [p];
  });
}

// The gap between a label's box and a drawn line, taken every 2 pt along it.
const lineGap = (box, line) => Math.min(...line.slice(1).flatMap((q, i) => {
  const o = line[i], n = Math.max(1, Math.ceil(distance(o, q) / 2));
  return Array.from({ length: n + 1 }, (_, k) => boxDistance(box, [o[0] + ((q[0] - o[0]) * k) / n, o[1] + ((q[1] - o[1]) * k) / n]));
}));

// Which series each row of a key names: the points of its marker's style and
// the line of its stroke, that is the one line through those points, else the
// only line drawn as the sample is (whole or dashed). Null unless every row
// names a series of its own.
function matchKey(rows, points, styleOf, lineKeys, seriesLayout, areas = new Map()) {
  if (rows.some((row) => row.fill && !areas.has(row.fill))) return null;
  const found = rows.map((row) => ({ row, keys: row.mark ? [points.get(styleOf(row.mark))] : row.fill ? ["area:" + row.fill] : [] }));
  // Two points at one place along x are two series' in one style, which a row cannot tell apart.
  const shared = (k) => seriesLayout[k].points.some(([x], i, all) => all.some(([other], j) => j > i && Math.abs(other - x) <= 0.3));
  if (found.some(({ row, keys }) => row.mark && (!keys[0] || shared(keys[0])))) return null;
  const taken = new Set(), take = (entry, lines) => {
    if (lines.length !== 1) return;
    entry.keys.push(lines[0][0]);
    taken.add(lines[0][0]);
  };
  const open = () => lineKeys.filter(([k]) => !taken.has(k)), drawn = found.filter(({ row }) => row.stroke);
  // Rows dashed in different ways tell lines apart by their dashes (chart_series 38).
  const strict = drawn.some(({ row }) => row.dashed && drawn.some(({ row: other }) => other.dashed && !kin(row.dash, other.dash)));
  const same = (row, other) => row.dashed === other.dashed && Boolean(row.beads) === Boolean(other.beads) && (!strict || kin(row.dash, other.dash)), as = (row) => ([k, chain]) => same(row, { dashed: Boolean(chain.dashed), dash: dashOf(chain), beads: seriesLayout[k].beads });
  for (const entry of drawn.filter(({ row }) => row.mark))
    take(entry, open().filter(([, chain]) => seriesLayout[entry.keys[0]].points.every((p) => offLine(p, chain.points) <= 1)));
  // Or the pieces drawn as its sample, end to end along x, that pass through them all between them.
  for (const entry of drawn.filter(({ row, keys }) => row.mark && keys.length < 2)) {
    const points = seriesLayout[entry.keys[0]].points, pieces = open().filter(as(entry.row)).filter(([, chain]) => points.filter((p) => offLine(p, chain.points) <= 1).length >= 2)
      .map(([k, { points: line }]) => ({ k, line, ends: [line[0], line.at(-1)].sort((p, q) => p[0] - q[0]) })).sort((p, q) => p.ends[0][0] - q.ends[0][0]);
    if (pieces.length < 2 || !points.every((p) => pieces.some(({ line }) => offLine(p, line) <= 1)) || pieces.some(({ ends }, i) => i && distance(ends[0], pieces[i - 1].ends[1]) > 3)) continue;
    for (const { k } of pieces) { entry.keys.push(k); taken.add(k); }
  }
  for (const entry of drawn.filter(({ row, keys }) => keys.length < (row.mark ? 2 : 1)))
    if (drawn.filter((other) => same(other.row, entry.row) && other.keys.length < (other.row.mark ? 2 : 1)).length === 1)
      take(entry, open().filter(as(entry.row)));
  // A row of a line alone also names a line drawn in pieces, one after another
  // along x, when no other row's sample is dashed as it is (chart_series 36).
  for (const entry of drawn.filter(({ row, keys }) => !row.mark && !keys.length)) {
    const pieces = open().filter(as(entry.row))
      .map(([k, chain]) => ({ k, width: chain.width, from: Math.min(...chain.points.map(([x]) => x)), to: Math.max(...chain.points.map(([x]) => x)) })).sort((p, q) => p.from - q.from);
    if (drawn.some((other) => other !== entry && same(other.row, entry.row)) || pieces.length < 2 ||
      pieces.some((piece, i) => piece.width !== pieces[0].width || (i && piece.from < pieces[i - 1].to - 1))) continue;
    for (const { k } of pieces) { entry.keys.push(k); taken.add(k); }
  }
  const all = found.flatMap(({ keys }) => keys);
  return found.every(({ keys }) => keys.length) && new Set(all).size === all.length ? found : null;
}

// The key of a bar chart: swatches (bar shapes outside the plot, a fill and an
// outline of one box being one swatch), each with exactly one free label whose
// left edge lies within a swatch height and a half right of it and whose
// middle is level with it. Every swatch must match one bar series by paint
// and every series one swatch; otherwise null. A free "Key:" label is the title.
function keyOf(series, free, paths, text, patterns) {
  const swatches = [];
  for (const path of paths) {
    const box = barOutline(path);
    if (!box || Math.max(box[2] - box[0], box[3] - box[1]) > 50) continue;
    const same = swatches.find((s) => s.swatch.every((v, k) => Math.abs(v - box[k]) <= 0.75));
    const fill = path.paint === "stroke" || white(path) ? null : paintColour(path);
    const laid = path.paint === "stroke" ? patternFill(patterns, box) : null;
    const seen = laid ?? { fill, over: path.seqno };
    if (!same) swatches.push({ swatch: box, ...seen });
    else if (!same.fill || (laid && laid.over > same.over)) Object.assign(same, seen);
  }
  for (const swatch of swatches) if (!swatch.fill) Object.assign(swatch, { fill: markedIn(patterns, swatch.swatch, paths)?.fill ?? null });
  // Parts left blank for the candidate to finish are in no key.
  if (!swatches.length || swatches.length !== series.filter((s) => s.fill || series.length === swatches.length).length) return null;
  const entries = [];
  let below = 0;
  for (const swatch of swatches) {
    const [x0, y0, x1, y1] = swatch.swatch, h = y1 - y0;
    const found = series.filter((s) => s.fill === swatch.fill);
    const labels = free.filter((link) => {
      const [a, b, , d] = link.block.box;
      return a >= x1 - 1 && a - x1 <= 1.5 * h + 2 && b <= (y0 + y1) / 2 && (y0 + y1) / 2 <= d;
    });
    // Or under it, centred, where the swatches stand side by side.
    if (!labels.length) labels.push(...free.filter(({ role, block: { box: [a, b, c] } }) => role === "label" && b >= y1 - 3 && b - y1 <= 8 && Math.abs(a + c - x0 - x1) <= Math.max(6, 0.25 * (x1 - x0)))), below += labels.length;
    // A name of two lines printed one under the other, beside its swatch.
    const pair = labels.length === 2 ? labels.splice(0).sort((p, q) => p.block.box[1] - q.block.box[1]) : labels.length ? [] : free.filter((link) => link.role === "label" && link.block.box[0] >= x1 - 1 && link.block.box[0] - x1 <= 1.5 * h + 2 && link.block.box[3] > y0 && link.block.box[1] < y1).sort((p, q) => p.block.box[1] - q.block.box[1]);
    if (pair.length === 2 && Math.abs(pair[0].block.box[0] - pair[1].block.box[0]) <= 1.5) labels.push(pair[0]);
    if (found.length !== 1 || labels.length !== 1 || entries.some((e) => e.series === found[0] || e.link === labels[0])) return null;
    const printed = (pair.length === 2 ? pair : labels).map((link) => String(text.get(link.block) ?? "").trim()).join(" ").replace(/^=\s*/, "");
    if (!printed) return null;
    entries.push({ series: found[0], link: labels[0], ...(pair.length === 2 ? { also: pair[1] } : {}), text: printed, swatch: swatch.swatch });
  }
  const titles = free.filter((link) => /^key\s*:?$/i.test(String(text.get(link.block) ?? "").trim()));
  return { entries, title: titles.length === 1 ? titles[0] : null, ...(below === entries.length ? { under: true } : {}) };
}

// A key printed as separate small figures near a bar chart (0580_s25_qp_33
// Q12): figures of the part on the page, each no larger than a swatch, with no
// labels of their own and within 80 pt of the chart, whose bar shapes form
// one swatch each; the part's free text level with them gives the names
// ("= Week 1") and title ("Key:"). keyOf's rules then apply: every swatch
// matches one series by exact paint and has one label just right of it.
function separateKey(series, block, siblings, paths, used, text, patterns) {
  const gap = (box) => Math.max(box[0] - block.box[2], block.box[0] - box[2], box[1] - block.box[3], block.box[1] - box[3], 0);
  const figures = siblings.filter((other) => other.kind === "figure" && !siblings.some((o) => o.owner === other) &&
    Math.max(other.box[2] - other.box[0], other.box[3] - other.box[1]) <= 40 && gap(other.box) <= 80);
  if (figures.length !== series.length) return null;
  const swatches = [];
  for (const figure of figures) {
    const [x0, y0, x1, y1] = [figure.box[0] - 3, figure.box[1] - 3, figure.box[2] + 3, figure.box[3] + 3];
    const ink = paths.filter((path) => path.bbox && path.paint !== "endPath" && !used.has(path.seqno) &&
      x0 <= path.bbox[0] && path.bbox[2] <= x1 && y0 <= path.bbox[1] && path.bbox[3] <= y1);
    const boxes = ink.map((path) => barOutline(path));
    if (!ink.length || !boxes.every(Boolean) || boxes.some((box) => box.some((v, k) => Math.abs(v - boxes[0][k]) > 0.75))) return null;
    swatches.push(...ink);
  }
  const rows = figures.map((figure) => figure.box), top = Math.min(...rows.map((r) => r[1])), bottom = Math.max(...rows.map((r) => r[3]));
  const words = siblings.filter((other) => other.kind === "text" && !other.owner && top - 2 <= (other.box[1] + other.box[3]) / 2 &&
    (other.box[1] + other.box[3]) / 2 <= bottom + 2 && gap(other.box) <= 80)
    .map((other) => ({ role: "label", block: other, key: "" }));
  const found = keyOf(series, words, swatches, text, patterns);
  return found && { ...found, separate: true };
}

// A key printed over or beside a bar chart, outside its figure (chart_series
// 29): its swatches are loose ink within 40 pt of the chart and its names the
// loose text beside them.
function looseKey(series, block, siblings, paths, used, text, patterns, far = 40) {
  const gap = (box) => Math.max(box[0] - block.box[2], block.box[0] - box[2], box[1] - block.box[3], block.box[1] - box[3]);
  if (series.length < 2) return null;
  const swatches = paths.filter((path) => path.bbox && !used.has(path.seqno) && path.paint !== "endPath" && barOutline(path) && gap(path.bbox) > 0 && gap(path.bbox) <= far &&
    Math.max(path.bbox[2] - path.bbox[0], path.bbox[3] - path.bbox[1]) <= 40);
  const words = siblings.filter((other) => other.kind === "text" && !other.owner && other.box && gap(other.box) > -3 && gap(other.box) <= far).map((other) => ({ role: "label", block: other, key: "" }));
  const found = swatches.length ? keyOf(series, words, swatches, text, patterns) : null;
  return found && { ...found, claimed: found.entries.map(({ link }) => link).concat(found.title ?? []), paints: swatches.map((path) => path.seqno) };
}

// Marks on a number line (kind number_line): open (stroked) and closed
// (filled) circles, and a horizontal stroke from one circle to another (an
// interval) or to an arrowhead (a ray, which `extends` that way). A circle is
// read only on a printed tick or minor tick (within 1.5 pt); circles on no
// stroke are points. Anything else stays unread.
function numberLineMarks(chart, unread, { axis, sx, inside, raster, glyphs, text }) {
  const value = chart.value, layout = value.layout, positions = layout.axes["axis:x"].ticks;
  const fine = axis.minor ?? axis.major, t0 = axis.ticks[0].value,
    perUnit = (positions.at(-1) - positions[0]) / (axis.ticks.at(-1).value - t0),
    places = Math.max(...[fine ?? 0, t0].map((v) => (String(v).split(".")[1] ?? "").length));
  // A schematic line has no scale: a mark reads only on a labelled tick.
  const read = axis.schematic
    ? (x) => axis.ticks.find((tick, i) => Math.abs(positions[i] - x) <= 1.5)?.value ?? null
    : (x) => {
      const v = sx.at(x), snapped = t0 + Math.round((v - t0) / fine) * fine;
      return Math.abs(v - snapped) * Math.abs(perUnit) <= 1.5 ? Number(snapped.toFixed(places)) : null;
    };
  // Circles: a fill and a stroke of one shape are one mark, closed if filled.
  const marks = [];
  for (const path of unread) {
    const [bx0, by0, bx1, by1] = path.bbox, size = Math.max(bx1 - bx0, by1 - by0),
      centre = [(bx0 + bx1) / 2, (by0 + by1) / 2];
    if (size < MARKER.min || size > 16 || path.dash?.length || !inside(centre) || !roundPath(path, subpaths(path))) continue;
    const same = marks.find((m) => distance(m.centre, centre) <= 0.6 && Math.abs(m.size - size) <= 1);
    const filled = path.paint !== "stroke", width = filled ? 0 : path.lineWidth;
    if (same) {
      same.paths.push(path);
      same.filled ||= filled;
      same.width = Math.max(same.width, width);
    } else marks.push({ centre, size, paths: [path], filled, width });
  }
  const markPaths = new Set(marks.flatMap((m) => m.paths));
  // Horizontal strokes, joined end to end, and small filled arrowheads.
  const pieces = [], heads = [];
  for (const path of unread) {
    if (markPaths.has(path)) continue;
    const [bx0, by0, bx1, by1] = path.bbox;
    if (path.paint !== "stroke") {
      if (Math.max(bx1 - bx0, by1 - by0) <= 12) heads.push(path);
      continue;
    }
    const parts = subpaths(path);
    if (path.dash?.length || !parts.every((p) => p.length === 2 && Math.abs(p[0][1] - p[1][1]) <= 0.5 &&
      Math.abs(p[0][0] - p[1][0]) >= 3)) continue;
    for (const [a, b] of parts)
      pieces.push({ path, y: (a[1] + b[1]) / 2, lo: Math.min(a[0], b[0]), hi: Math.max(a[0], b[0]), width: path.lineWidth });
  }
  const bars = [];
  for (const piece of pieces.sort((a, b) => a.lo - b.lo)) {
    const bar = bars.find((b) => Math.abs(b.y - piece.y) <= 0.3 && piece.lo <= b.hi + 1);
    if (bar) {
      bar.hi = Math.max(bar.hi, piece.hi);
      bar.paths.add(piece.path);
      bar.width = Math.max(bar.width, piece.width);
    } else bars.push({ ...piece, paths: new Set([piece.path]) });
  }
  const endOf = (bar, x) => {
    const mark = marks.find((m) => Math.abs(m.centre[1] - bar.y) <= 1.5 && Math.abs(m.centre[0] - x) <= m.size / 2 + 1.5);
    if (mark) return { mark };
    const head = heads.find((p) => Math.abs((p.bbox[1] + p.bbox[3]) / 2 - bar.y) <= 2 && p.bbox[0] - 2 <= x && x <= p.bbox[2] + 2);
    return head ? { head } : null;
  };

  const series = [], seriesLayout = {}, seriesPaints = {}, regions = [], explained = new Set(), attached = new Set();
  const add = (entry, boxes, width, marker, sourcePaths) => {
    const key = "s" + (series.length + 1), box = [
      Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])),
      Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3])),
    ];
    series.push({ key, ...entry, read_from: "plotted" });
    seriesLayout[key] = { box: box.map((v) => round(v)), width: round(width), ...(marker ? { marker_pt: round(marker) } : {}) };
    seriesPaints[key] = [...new Set(sourcePaths)].map((p) => p.seqno);
    regions.push(box);
    sourcePaths.forEach((p) => explained.add(p));
  };
  for (const bar of bars) {
    if (!inside([(bar.lo + bar.hi) / 2, bar.y])) continue;
    const ends = [endOf(bar, bar.lo), endOf(bar, bar.hi)];
    if (ends.some((e) => !e) || ends.every((e) => e.head) || (ends[0].mark && ends[0].mark === ends[1].mark)) continue;
    const values = ends.map((e) => (e.mark ? read(e.mark.centre[0]) : null));
    if (ends.some((e, i) => e.mark && values[i] === null) || (ends.every((e) => e.mark) && values[0] >= values[1])) continue;
    const used = ends.flatMap((e) => (e.mark ? [e.mark] : []));
    add({ kind: "interval", from: values[0], to: values[1], closed: ends.map((e) => (e.mark ? e.mark.filled : null)),
      ...(ends[0].head ? { extends: "min" } : ends[1].head ? { extends: "max" } : {}) },
      [[bar.lo, bar.y, bar.hi, bar.y], ...ends.map((e) => (e.mark ? e.mark.paths[0].bbox : e.head.bbox))],
      bar.width, Math.max(0, ...used.map((m) => m.size)) || null,
      [...bar.paths, ...ends.flatMap((e) => (e.mark ? e.mark.paths : [e.head]))]);
    used.forEach((m) => attached.add(m));
  }
  for (const filled of [false, true]) {
    const found = marks.filter((m) => !attached.has(m) && m.filled === filled).sort((a, b) => a.centre[0] - b.centre[0]);
    const values = found.map((m) => read(m.centre[0]));
    if (!found.length || values.some((v) => v === null)) continue;
    add({ kind: "points", marker: filled ? "dot" : "circle", points: values.map((v) => [v]) },
      found.map((m) => m.paths[0].bbox), Math.max(...found.map((m) => m.width)), Math.max(...found.map((m) => m.size)),
      found.flatMap((m) => m.paths));
  }

  // A box plot: a box, the median across it, and a whisker from the middle of each side, with or without an end stroke.
  const strokes = axis.schematic ? [] : [...unread].filter((path) => !explained.has(path) && path.paint === "stroke" && !path.dash?.length).flatMap((path) => subpaths(path).flatMap((points) => points.slice(1).map((b, i) => ({ path, a: points[i], b }))))
    .filter(({ a, b }) => distance(a, b) > 0.3);
  // On the grid's lines or halfway between them, else as measured.
  const measure = (x) => {
    const v = sx.at(x), step = [fine, fine / 2, fine / 10].find((d) => Math.abs(v - t0 - Math.round((v - t0) / d) * d) * Math.abs(perUnit) <= 0.4) ?? fine / 10;
    return Number((t0 + Math.round((v - t0) / step) * step).toFixed(places + 2));
  };
  const names = new Map();
  for (const { at, lo, hi, cap, parts } of boxPlots(strokes)) {
    // Its name stands beside it.
    const name = chart.links.filter((link) => link.role === "label").map((link) => link.block).filter(({ box: [a, b, c, d] }) => b < hi && d > lo && (a >= at[4] || c <= at[0]));
    const [min, q1, median, q3, max] = at.map(measure);
    add({ kind: "box", min, q1, median, q3, max, ...(name.length === 1 ? { label: String(text.get(name[0]) ?? "").trim() } : {}) }, [[at[0], lo, at[4], hi]], Math.max(...parts.map(({ path }) => path.lineWidth)), null, parts.map(({ path }) => path));
    const own = seriesLayout["s" + series.length];
    own.cap_pt = round(cap);
    if (name.length === 1) names.set(name[0], "s" + series.length), own.label = name[0].box.map((v) => round(v));
  }
  const left = [...unread].filter((path) => !explained.has(path));
  const reasons = [...(raster ? ["raster"] : []), ...(glyphs ? ["marker_glyphs"] : []), ...(left.length ? ["unread_marks"] : [])];
  const links = chart.links.map((link) => (names.has(link.block) ? { ...link, role: "series_label", key: names.get(link.block) } : { ...link }));
  return {
    ...chart,
    value: {
      ...value,
      ...(series.length ? { series } : {}),
      ...(reasons.length ? { unrepresented: [{ key: "series", reasons }] } : {}),
      layout: { ...layout, ...(series.length ? { series: seriesLayout } : {}) },
    },
    completeness: !reasons.length && !links.some((link) => link.role === "label") ? "complete" : "partial",
    links,
    series_paints: seriesPaints,
    series_regions: regions,
  };
}

// An axis is named by its title, or by the letter at its end ("x", "y"), which
// is all that a maths graph prints.
const axisNamed = (axis) => Boolean(axis.sets) || Boolean(axis.quantity || axis.unit || axis.title || axis.symbol);

// Whether a box stands where a title of one axis is printed: beside the scale
// or over the top of the y axis; under the scale or past the end of the x
// axis, level with it.
function titlePlace(chart, name) {
  const { plot: [x0, y0, x1, y1], axes } = chart.value.layout, at = axes["axis:" + name].line[0][name === "x" ? 1 : 0];
  const scale = chart.links.filter((link) => link.role === "tick_label" && /:(.)/.exec(link.key)?.[1] === name).map((link) => link.block.box);
  const edge = name === "x" ? Math.max(y1, ...scale.map((b) => b[3])) : Math.min(x0, ...scale.map((b) => b[0]));
  return ([a, b, c, d]) => {
    const h = Math.min(d - b, 16);
    return name === "x"
      ? (b >= edge - 0.4 * h && b - edge <= 2.5 * h && x0 - 20 <= (a + c) / 2 && (a + c) / 2 <= x1 + 30) ||
        (a >= x1 - 2 && a - x1 <= 3 * h && b <= at + h / 2 && d >= at - h / 2)
      // Beside the numbers, or beside the axis clear of any number's line.
      : ((c <= edge + 1 || (c <= x0 - 8 && !scale.some((s) => s[1] < d - 1 && s[3] > b + 1))) && edge - c <= 6 * h && y0 - h <= (b + d) / 2 && (b + d) / 2 <= y1 + h) ||
        (d <= y0 + 2 && y0 - d <= 2 * h && a <= at + h && c >= at - h);
  };
}

// The chart of a figure whose scale the layout left loose in the text: numbers
// ending one under another just left of it, and numbers or times in a row just
// under it, with the single letters at the axes' ends. They are the figure's
// when its chart then reads every number as a tick; otherwise all stay loose.
function withScale(figure, blocks, text, read) {
  const [x0, y0, x1, y1] = figure.box, printed = (block) => String(text.get(block) ?? "").replace(/\s+/g, " ").trim();
  const loose = blocks.filter((block) => ["text", "equation"].includes(block.kind) && !block.owner && block.box && (block.choice ?? null) === (figure.choice ?? null));
  const numbers = loose.filter((block) => /^[−–-]?\s?\d[\d ,.:°−–-]*$|^(?:19|20)\d\d\*$/.test(printed(block)) && block.box[3] - block.box[1] <= 24);
  const left = numbers.filter(({ box: [a, b, c, d] }) => c <= x0 + 12 && x0 - c <= 24 && b >= y0 - 12 && d <= y1 + 12);
  // Two are enough where one of them is a 0 ("0", "1").
  const few = numbers.some((block) => printed(block) === "0");
  // Numbers the figure already has beside it count with the loose one of their column.
  const has = blocks.filter((block) => block.owner === figure && block.box && /^[−–-]?\s?\d[\d.,]*$/.test(printed(block)));
  const column = left.filter((block) => [...left, ...has].filter((other) => Math.abs(other.box[2] - block.box[2]) <= 1.5).length >= (few ? 2 : 3));
  const under = numbers.filter(({ box: [a, b, c, d] }) => b >= y1 - 24 && b - y1 <= 14 && a >= x0 - 16 && c <= x1 + 16);
  const row = under.filter((block) => under.filter((other) => Math.abs(other.box[1] - block.box[1]) <= 1.5)
    .reduce((n, other) => n + printed(other).split(" ").length, 0) >= (few ? 2 : 3));
  const scale = [...new Set([...column, ...row])];
  // Or names loose beside bars that lie along the plot's scale ("exports", "imports").
  const flat = !row.length && has.length < 3 ? [] : loose.filter((block) => /^\p{L}[\p{L} .,&’'-]{2,}$/u.test(printed(block)) && block.box[2] <= x0 + 6 && x0 - block.box[2] <= 8 && block.box[1] >= y0 - 2 && block.box[3] <= y1 + 2);
  const lying = !column.length && flat.filter((block) => flat.filter((other) => Math.abs(other.box[2] - block.box[2]) <= 1.5).length >= 2);
  if (lying.length) { const chart = taking([...scale, ...lying], scale, figure, read, lying); if (chart) return chart; }
  if (!scale.length && has.length < 3) return null;
  const letters = loose.filter((block) => /^\p{L}$/u.test(printed(block)) && block.box[0] >= x0 - 12 && block.box[2] <= x1 + 24 && block.box[1] >= y0 - 24 && block.box[3] <= y1 + 14);
  // Names loose in one row right under the plot, three or more, are its too ("Jan", "Feb"), or over years it has.
  const years = has.filter((block) => /^(?:19|20)\d\d$/.test(printed(block))), dated = ({ box: [a, , c, d] }) => years.some(({ box }) => Math.abs(box[0] + box[2] - a - c) <= 6 && Math.abs(box[1] - d) <= 4);
  const names = !column.length && has.length < 3 || row.length ? [] : loose.filter((block) => /^\p{L}[\p{L} .&-]*$/u.test(printed(block)) && (block.box[1] >= y1 - 8 || dated(block)) && block.box[1] - y1 <= 14 && block.box[0] >= x0 - 16 && block.box[2] <= x1 + 16);
  const level = names.filter((block) => names.filter((other) => Math.abs(other.box[1] - block.box[1]) <= 1.5).length >= 3);
  return (level.length ? taking([...scale, ...letters, ...level], scale, figure, read, level) : null) ?? (scale.length ? taking([...scale, ...letters], scale, figure, read) : null);
}

// Years loose right under two or more of the figure's names ("Apr" over "2020") are theirs.
function withDates(figure, blocks, text, read) {
  const printed = (block) => String(text.get(block) ?? "").trim();
  const names = blocks.filter((name) => name.owner === figure && name.box && /^\p{L}{3,}\.?$/u.test(printed(name)));
  const dates = blocks.filter((block) => block.kind === "text" && !block.owner && block.box && /^(?:19|20)\d\d$/.test(printed(block)) && names.some(({ box }) =>
    Math.abs(box[0] + box[2] - block.box[0] - block.box[2]) <= 6 && block.box[1] > (box[1] + box[3]) / 2 && block.box[1] - box[3] <= 1.2 * (block.box[3] - block.box[1])));
  return dates.length > 1 ? taking(dates, [], figure, read, dates) : null;
}

// The chart with these loose blocks as the figure's own, when it then reads
// every one of the numbers among them as a tick; else null, and they stay loose.
// So must it every one of the names.
function taking(taken, scale, figure, read, names = []) {
  for (const block of taken) block.owner = figure;
  const chart = read();
  if (chart && !Array.isArray(chart) && scale.every((block) => chart.links.some((link) => link.block === block && link.role === "tick_label")) &&
    names.every((block) => chart.links.some((link) => link.block === block && link.key.startsWith("category:")))) return chart;
  for (const block of taken) delete block.owner;
  return null;
}

// The chart with the numbers its scales lack ("80"; "20" to "35" above an option's
// letter) taken from the loose text: each stands in line with the scale's other
// numbers, and where the scale puts its value. The layout may have given one to
// the option before.
function withRest(chart, figure, blocks, text, read) {
  // (A year may have the star of a footnote: "2021*".)
  const starred = (block) => /^(?:19|20)\d\d\s?\*$/.test(String(text.get(block) ?? "").trim());
  const value = (block) => Number(String(text.get(block) ?? "").trim().replace(/^[−–]\s*/, "-").replace(/^(\d{4})\s?\*$/, "$1") || NaN);
  const found = chart.value.axes.flatMap(({ key, scale, major, ticks }) => {
    const at = chart.value.layout.axes[key]?.ticks ?? [], y = key === "axis:y" ? 1 : 0;
    if (scale !== "linear" || !major || ticks.length < 3 || at.length !== ticks.length) return [];
    const boxes = chart.links.filter((link) => link.role === "tick_label" && ticks.some((tick) => tick.key === link.key) && link.block.box).map((link) => link.block.box);
    const pitch = (at.at(-1) - at[0]) / (ticks.at(-1).value - ticks[0].value), line = chart.value.layout.axes[key].line.map((p) => p[y]);
    return blocks.filter((block) => {
      if (block.kind !== "text" || block.owner || !block.box) return false;
      const own = value(block), { box } = block, place = at[0] + (own - ticks[0].value) * pitch;
      return Number.isFinite(own) && !ticks.some((tick) => Math.abs(tick.value - own) <= major / 100) && Math.abs((2 * own) / major - Math.round((2 * own) / major)) <= 0.02 &&
        boxes.some((other) => Math.abs(other[y ? 2 : 1] - box[y ? 2 : 1]) <= (y ? 3 : 1.5)) && Math.abs((box[y] + box[y + 2]) / 2 - place) <= (starred(block) ? 5 : 3) && Math.min(...line) - 3 <= place && place <= Math.max(...line) + 3;
    });
  });
  if (!found.length) return null;
  const before = found.map((block) => block.choice);
  if (figure.choice != null) for (const block of found) block.choice = figure.choice;
  const whole = taking(found, found, figure, read);
  if (!whole) found.forEach((block, i) => { block.choice = before[i]; });
  return whole;
}

// chartAmong's sketch: its second y axis.
function rightAxis(chart, figure, blocks, text) {
  const printed = (block) => String(text.get(block) ?? "").replace(/\s+/g, " ").trim();
  const loose = () => blocks.filter((block) => block !== figure && ["text", "equation"].includes(block.kind) && !block.owner && block.box);
  // A second y axis: the arrow that stands at the right end of a sketch's x
  // axis, named by the loose text beside it (mcq_chart 41).
  const right = (chart.value.marks ?? []).filter((mark) => {
    const at = chart.value.layout.marks?.[mark.key]?.points ?? [], [, , edge, foot] = chart.value.layout.plot;
    const [p, q] = at.length ? at : mark.points.map(([x, y]) => [chart.value.layout.plot[0] + x * (edge - chart.value.layout.plot[0]), foot - y * (foot - chart.value.layout.plot[1])]);
    return mark.kind === "arrow" && String(mark.heads) === "end" && Math.abs(p[0] - edge) <= 2 && Math.abs(q[0] - edge) <= 2 && Math.abs(p[1] - foot) <= 2 && foot - q[1] >= 0.8 * (foot - chart.value.layout.plot[1]);
  });
  if (right.length === 1) {
    const [, top, edge, foot] = chart.value.layout.plot, [mark] = right;
    if (mark.label) { mark.axis = true; return chart; }
    const words = loose().filter(({ box }) => box[0] >= edge - 1 && box[0] - edge <= 12 && box[1] >= top - 12 && box[3] <= foot + 2).sort((a, b) => a.box[1] - b.box[1]);
    if (words.length && words.every((block, i) => /\p{L}{3}/u.test(printed(block)) && (!i || (Math.abs(block.box[0] - words[0].box[0]) <= 2 && block.box[1] - words[i - 1].box[3] <= block.box[3] - block.box[1])))) {
      const rows = words.flatMap((block) => String(text.get(block)).split("\n").map((row, i, all) => { const [a, b, c, d] = block.box, h = (d - b) / all.length; return { text: row.trim(), box: [a, b + i * h, c, b + (i + 1) * h].map((v) => Math.round(v * 1000) / 1000) }; }));
      Object.assign(mark, { label: rows.map((row) => row.text).join(" "), axis: true });
      const lay = ((chart.value.layout.marks ??= {})[mark.key] ??= {});
      Object.assign(lay, { label: [Math.min(...rows.map((row) => row.box[0])), rows[0].box[1], Math.max(...rows.map((row) => row.box[2])), rows.at(-1).box[3]], ...(rows.length > 1 ? { lines: rows } : {}) });
      for (const block of words) {
        block.owner = figure;
        if (figure.choice != null) block.choice = figure.choice;
        chart.links.push({ role: "mark_label", block, key: mark.key });
      }
    }
  }
  return chart;
}

// chartAmong's chart of a figure that also holds a photo above, below or beside
// it (chart_series 36), or null: the pictures stand together, a fifth of the
// figure or more, with none of its ink, words or lines on them. Once the rest reads as
// a graph, the photo is a figure of its own.
function besidePhoto(figure, blocks, paths, images, read) {
  const unite = (boxes) => [0, 1].map((k) => Math.min(...boxes.map((one) => one[k]))).concat([2, 3].map((k) => Math.max(...boxes.map((one) => one[k]))));
  const [x0, y0, x1, y1] = figure.box, size = ([a, b, c, d]) => (c - a) * (d - b), within = ([a, b, c, d]) => x0 - 3 <= a && c <= x1 + 3 && y0 - 3 <= b && d <= y1 + 3;
  const held = images.map((image) => ("visibleBox" in image ? image.visibleBox : image.bbox)).filter((box) => box && within(box));
  if (!held.length) return null;
  const photo = unite(held), labels = blocks.filter((block) => block.owner === figure && block.box).map((block) => block.box);
  const ink = paths.filter((path) => path.bbox && path.paint !== "endPath" && within(path.bbox)).map((path) => path.bbox);
  if (size(photo) < size(figure.box) / 5 || held.reduce((sum, box) => sum + size(box), 0) < 0.8 * size(photo) || ink.length < 3) return null;
  const rest = unite(ink), gap = Math.max(rest[0] - photo[2], photo[0] - rest[2], rest[1] - photo[3], photo[1] - rest[3]);
  if (gap < 4 || labels.some((box) => box[0] < photo[2] && box[2] > photo[0] && box[1] < photo[3] && box[3] > photo[1])) return null;
  const { box, rasters } = figure;
  Object.assign(figure, { box: rest, ...(rasters ? { rasters: [] } : {}) });
  const chart = read();
  if (chart && !Array.isArray(chart) && chart.value.kind !== "number_line" && chart.value.axes.length > 1) {
    blocks.splice(blocks.indexOf(figure) + (photo[1] >= rest[3] ? 1 : 0), 0, { kind: "figure", box: photo, choice: figure.choice ?? null, ...(rasters ? { rasters } : {}), lines: [], owner: null });
    return chart;
  }
  Object.assign(figure, { box, ...(rasters ? { rasters } : {}) });
  return null;
}

// chartAmong's key: the chart read again with a small figure in it or beside it
// whose labels, with the samples by them, prove to be the key of all its points
// and lines (chart_series 35), or null. That figure and its text become the
// chart's; a caption among them stays the page's.
function withKey(chart, figure, blocks, text, read) {
  if (chart.value.legend || (chart.value.series ?? []).filter(({ kind }) => kind !== "bar").length < 2) return null;
  const [x0, y0, x1, y1] = figure.box, heads = blocks.filter((block) => block.kind === "text" && !block.owner && block.box && KEY_TITLE.test(String(text.get(block) ?? "").trim())), size = ([a, b, c, d]) => (c - a) * (d - b);
  for (const other of blocks) {
    if (other === figure || !["graph", "figure"].includes(other.kind) || !other.box || other.chart) continue;
    const [a, b, c, d] = other.box, choice = other.choice ?? null;
    // A key under all the options stands in the figure of the one whose ink its samples joined.
    if (choice !== (figure.choice ?? null) && !(choice === null && a >= x0 && c <= x1 && b >= y0 && d <= y1)) continue;
    // The names of its samples may stand loose right beside them, between it and the chart.
    const names = c - a > 40 ? [] : blocks.filter((block) => block.kind === "text" && !block.owner && block.box && (block.choice ?? null) === choice && block.box[0] >= c && block.box[0] - c <= 12 &&
      block.box[1] + block.box[3] >= 2 * b - 3 * (block.box[3] - block.box[1]) && block.box[1] + block.box[3] <= 2 * d + 4);
    if (Math.max(a - x1, x0 - Math.max(c, ...names.map(({ box }) => box[2])), b - y1, y0 - d) > (names.length > 1 || heads.some(({ box: [p, q, , s] }) => b - s >= -2 && b - s <= s - q && Math.abs(p - a) <= 40) ? 60 : 40) || size(other.box) > size(figure.box) / 2) continue;
    const owned = blocks.filter((block) => block.owner === other), captions = owned.filter((block) => /^(?:Fig(?:ure)?|Table)\.?\s*\d/i.test(String(text.get(block) ?? "").trim()));
    const taken = [...owned.filter((block) => !captions.includes(block) && block.box), ...names], at = blocks.indexOf(other), box = figure.box;
    if (taken.length < 2) continue;
    const boxes = [box, other.box, ...taken.map((block) => block.box)];
    figure.box = [0, 1].map((k) => Math.min(...boxes.map((one) => one[k]))).concat([2, 3].map((k) => Math.max(...boxes.map((one) => one[k]))));
    blocks.splice(at, 1);
    for (const block of taken) { block.owner = figure; if (figure.choice != null) block.choice = figure.choice; }
    for (const block of captions) delete block.owner;
    if (names.length) figure.samples = taken;
    const next = read();
    if (next && !Array.isArray(next) && next.value.legend && next.value.axes.length === chart.value.axes.length && names.every((block) => next.links.some((link) => link.block === block && link.role === "series_label"))) return next;
    figure.box = box;
    delete figure.samples;
    blocks.splice(at, 0, other);
    for (const block of names) delete block.owner;
    for (const block of taken) if ((block.choice ?? null) !== choice) block.choice = choice;
    for (const block of owned) block.owner = other;
  }
  return null;
}
// The same where the whole key is loose: a "Key" heading over or under the graph and
// the names in a column under it, each right of its sample (chart_series 53).
function withLooseKey(chart, figure, blocks, text, read) {
  const lines = (chart.value.series ?? []).filter(({ kind }) => ["line", "curve"].includes(kind));
  if (chart.value.legend || lines.length < 2 || lines.some(({ label }) => label)) return null;
  const printed = (block) => String(text.get(block) ?? "").trim(), [x0, y0, x1, y1] = figure.box;
  const loose = blocks.filter((block) => block.kind === "text" && !block.owner && block.box);
  for (const head of loose.filter((block) => KEY_TITLE.test(printed(block)))) {
    const high = head.box[3] - head.box[1], names = [];
    for (const block of loose.filter((one) => one.box[1] >= head.box[3] - 0.4 * high && one.box[0] >= head.box[0] - 2 && one.box[0] - head.box[2] <= 60).sort((p, q) => p.box[1] - q.box[1])) {
      if (block.box[1] - (names.at(-1) ?? head).box[3] > high || printed(block).length > 40 || (names.length && Math.abs(block.box[0] - names[0].box[0]) > 2)) break;
      names.push(block);
    }
    if (names.length !== lines.length || Math.max(head.box[0] - x1, x0 - Math.max(...names.map(({ box }) => box[2])), head.box[1] - y1, y0 - names.at(-1).box[3]) > 60) continue;
    const taken = [head, ...names], before = taken.map(({ choice }) => choice), left = Math.min(head.box[0] - 3, names[0].box[0] - 40);
    figure.box = [Math.min(x0, left), Math.min(y0, head.box[1]), Math.max(x1, ...taken.map(({ box }) => box[2])), Math.max(y1, names.at(-1).box[3])];
    figure.samples = taken;
    for (const block of taken) { block.owner = figure; if (figure.choice != null) block.choice = figure.choice; }
    const next = read();
    if (next && !Array.isArray(next) && next.value.legend && next.value.axes.length === chart.value.axes.length && names.every((block) => next.links.some((link) => link.block === block && link.role === "series_label"))) return next;
    figure.box = [x0, y0, x1, y1];
    delete figure.samples;
    taken.forEach((block, i) => { delete block.owner; block.choice = before[i]; });
  }
  return null;
}
// The chart of a figure with a second y axis (chart_series 40), or null: numbers
// one under another just right of the plot, evenly spaced on it, and the title
// beside them or over them. The rest is read without them. A series whose name
// shares its words with the right title is measured on the right axis.
export function withRight(figure, blocks, text, paths, read) {
  const printed = (block) => String(block.printed ?? text.get(block) ?? "").replace(/\s+/g, " ").trim(), middle = (block) => (block.box[1] + block.box[3]) / 2;
  // (Numbers set in one block, line under line, count one by one.)
  const own = blocks.filter((block) => block.owner === figure && block.box && ["text", "equation"].includes(block.kind)).flatMap((block) => {
    const said = String(text.get(block) ?? "").trim().split(/\s*\n\s*/), [a, b, c, d] = block.box, tall = Math.min((d - b) / said.length, ...blocks.filter((other) => other.owner === figure && other.box && /^\d+$/.test(String(text.get(other) ?? "").trim())).map((other) => other.box[3] - other.box[1])), pitch = (d - b - tall) / (said.length - 1);
    return said.length < 2 || !said.every((one) => /^\d[\d,]*(?:\.\d+)?$/.test(one)) || !blocks.some((other) => other.owner === figure && other.box && other.box[2] < a - 60 && /^\d/.test(String(text.get(other) ?? "").trim())) ? [block]
      : said.map((printed, i) => ({ block, printed, box: [a, b + i * pitch, c, b + i * pitch + tall] }));
  }), whole = (block) => block.block ?? block;
  const numbers = own.filter((block) => /^[−–-]?\s?\d[\d ,]*(?:\.\d+)?$/.test(printed(block)));
  const columnAt = (side) => numbers.map((block) => numbers.filter((other) => Math.abs(other.box[side] - block.box[side]) <= 1.5)).filter((list) => list.length >= 3 && new Set(list.map((block) => Math.round(middle(block)))).size === list.length);
  const reach = (list) => Math.max(...list.map((block) => block.box[0]));
  // (A number under the plot may end where the scale's do: the column is then the one of even steps.)
  const even = (list) => {
    const [first, ...rest] = [...list].sort((p, q) => middle(q) - middle(p)), value = (block) => Number(printed(block).replace(/[ ,]/g, "").replace(/^[−–]/, "-")), last = rest.at(-1);
    return rest.every((block) => Math.abs((middle(block) - middle(first)) * (value(last) - value(first)) - (value(block) - value(first)) * (middle(last) - middle(first))) <= 1.2 * Math.abs(value(last) - value(first)));
  };
  const columns = [...columnAt(0), ...columnAt(2)].sort((p, q) => reach(q) - reach(p) || q.length - p.length);
  const column = (columns.find((list) => reach(list) === reach(columns[0]) && even(list)) ?? columns[0])?.sort((p, q) => middle(q) - middle(p));
  if (!column) return null;
  const edge = Math.min(...column.map((block) => block.box[0])), far = Math.max(...column.map((block) => block.box[2])), [low, high] = [middle(column[0]), middle(column.at(-1))];
  if (!columnAt(2).some((list) => list[0].box[2] < edge - 60 && list.some((block) => Math.abs(middle(block) - low) <= 3)) &&
    // The left scale may be one block of numbers, line over line.
    !own.some((block) => block.box[2] < edge - 60 && /^(?:[−–-]?\d+(?:\.\d+)?\s+){2,}[−–-]?\d+(?:\.\d+)?$/.test(printed(block)) && Math.abs(block.box[3] - column[0].box[3]) <= 3)) return null;
  // Its values are evenly spaced.
  const values = column.map((block) => Number(printed(block).replace(/[ ,]/g, "").replace(/^[−–]/, "-"))), slope = (values.at(-1) - values[0]) / (high - low);
  // (A depth's runs down the page, as the left one then does.)
  if (!slope || column.some((block, i) => Math.abs(low + (values[i] - values[0]) / slope - middle(block)) > 1.2)) return null;
  const beside = own.filter((block) => !column.includes(block) && block.box[0] >= far - 1 && middle(block) >= high - 12 && middle(block) <= low + 12).sort((p, q) => middle(p) - middle(q));
  if (beside.some((block) => numbers.includes(block))) return null;
  const aside = [...column, ...beside], elsewhere = {};
  for (const block of aside) whole(block).owner = elsewhere;
  figure.second = edge;
  const chart = read(), left = chart?.value?.axes?.find((axis) => axis.orientation === "y"), lay = chart?.value?.layout;
  const at = lay?.axes?.[left?.key]?.ticks ?? [];
  for (const block of aside) whole(block).owner = figure;
  delete figure.second;
  if (!chart || Array.isArray(chart) || ![undefined, "bar", "sketch"].includes(chart.value.kind) || left?.scale !== "linear" || !(at.length > 1) || edge - lay.plot[2] > 16 || edge < lay.plot[2] - 1) return null;
  const [, y0, x1, y1] = lay.plot;
  // On a sketch, or down the page, only its left scale printed again.
  if ((chart.value.kind === "sketch" || slope > 0) && !(column.length === left.ticks.length && values.every((v) => left.ticks.some(({ value }) => value === v)))) return null;
  // Printed over the axis, on up to three lines, where nothing stands beside the numbers.
  const overAxis = (from, to) => {
    const found = blocks.filter((block) => block.kind === "text" && block.box && (!block.owner || block.owner === figure) && !chart.links.some((link) => link.block === block && link.role !== "label") && (block.choice ?? null) === (figure.choice ?? null) &&
      block.box[2] >= from && block.box[0] <= to && block.box[3] <= y0 + 2 && y0 - block.box[3] <= 2 * Math.min(16, block.box[3] - block.box[1]) && printed(block).length <= 30 && /[\p{L}\d]/u.test(printed(block))).sort((p, q) => middle(p) - middle(q));
    return found.every((block) => Math.abs(block.box[0] - found[0].box[0]) <= 2) && found.some((block) => /\p{L}{3}/u.test(printed(block))) ? found : [];
  };
  const over = beside.length ? [] : overAxis(x1 - 2, far);
  if (over.length && !axisNamed(left)) {
    const mine = overAxis(lay.plot[0] - 24, lay.plot[0] + 2);
    if (mine.length) {
      left.title = mine.map(printed).join(" ");
      for (const block of mine) {
        if (!chart.links.some((link) => link.block === block)) chart.links.push({ role: "axis_caption", block, key: left.key });
        else Object.assign(chart.links.find((link) => link.block === block), { role: "axis_caption", key: left.key });
        block.owner = figure;
      }
      chart.value.unrepresented = (chart.value.unrepresented ?? []).filter((note) => note.key !== left.key);
    }
  }
  // Or left loose by the layout beside the numbers, its lines one under another (chart_series 48).
  const apart = beside.length || over.length ? [] : blocks.filter((block) => block.kind === "text" && block.box && !block.owner && (block.choice ?? null) === (figure.choice ?? null) && block.box[0] >= far + 2 && block.box[0] - far <= 45 &&
    middle(block) >= high - 6 && middle(block) <= low + 6 && printed(block).length <= 40).sort((p, q) => middle(p) - middle(q));
  const joined = apart.some((block) => /\p{L}{3}/u.test(printed(block))) && apart.every((block, i) => !i || ((Math.abs(block.box[0] - apart[0].box[0]) <= 2 || Math.abs(block.box[0] + block.box[2] - apart[0].box[0] - apart[0].box[2]) <= 4) && block.box[1] - apart[i - 1].box[3] <= 0.6 * (block.box[3] - block.box[1])));
  if (joined) for (const block of apart) { block.owner = figure; if (figure.choice != null) block.choice = figure.choice; }
  const title = beside.length ? beside : joined ? apart : over, words = title.map(printed).join(" ");
  if (!words) return null;
  // The numbers stand as far off their marks as those of the left axis.
  const offs = chart.links.filter((link) => link.role === "tick_label" && link.key.startsWith("tick:y:")).map(({ key, block }) => at[left.ticks.findIndex((tick) => tick.key === key)] - middle(block)).filter(Number.isFinite).sort((p, q) => p - q);
  const off = offs[Math.floor(offs.length / 2)] ?? 0;
  // Its marks: short strokes across the plot's right side or out from it.
  const ticks = paths.filter((path) => path.paint === "stroke" && path.bbox && path.bbox[3] - path.bbox[1] <= 1.5 && path.bbox[2] - path.bbox[0] <= 12 && Math.abs(path.bbox[0] - x1) <= 6 && path.bbox[2] > x1 + 1).map((path) => (path.bbox[1] + path.bbox[3]) / 2);
  const nearest = (y) => ticks.filter((at) => Math.abs(at - y) <= 2).sort((p, q) => Math.abs(p - y) - Math.abs(q - y))[0];
  const places = column.map((block) => { const y = middle(block) + off; return round(nearest(y) ?? y, 2); });
  const valueAt = (y) => values[0] + (y - places[0]) * ((values.at(-1) - values[0]) / (places.at(-1) - places[0]));
  const steps = values.slice(1).map((v, i) => v - values[i]), key = "axis:y2";
  const axis = { key, orientation: "y", side: "right", title: words, scale: "linear", min: values[0], max: values.at(-1), major: Math.min(...steps),
    ticks: column.map((block, i) => ({ key: "tick:y2:" + printed(block), label: printed(block), value: values[i] })) };
  chart.value.axes.push(axis);
  const minor = [...new Set(ticks.map((at) => round(at, 2)))].filter((at) => at > places.at(-1) && at < places[0] && !places.some((one) => Math.abs(one - at) <= 0.75)).sort((p, q) => p - q);
  // As long as it is drawn: it may reach only part of the way up.
  const sides_ = paths.filter((path) => path.paint === "stroke" && path.bbox && path.bbox[2] - path.bbox[0] <= 0.5 && Math.abs(path.bbox[0] - x1) <= 1 && path.bbox[1] >= y0 - 2 && path.bbox[3] <= y1 + 2 && path.bbox[1] <= places.at(-1) + 2 && path.bbox[3] >= places[0] - 2)
    .sort((p, q) => q.lineWidth - p.lineWidth)[0]?.bbox;
  lay.axes[key] = { line: [[x1, round(sides_?.[1] ?? places.at(-1), 2)], [x1, round(sides_?.[3] ?? places[0], 2)]], ticks: places, ...(minor.length ? { minor_ticks: minor } : {}) };
  column.forEach((block, i) => chart.links.push({ role: "tick_label", block: whole(block), key: axis.ticks[i].key }));
  for (const block of title) {
    chart.links.push({ role: "axis_caption", block, key });
    block.owner = figure;
    if (figure.choice != null) block.choice = figure.choice;
  }
  // Whose values it gives: by the words a name shares with one title alone.
  const wordsOf = (value) => new Set(String(value ?? "").toLowerCase().match(/\p{L}{3,}/gu)?.map((word) => word.replace(/s$/, "")));
  const titles = [[left.quantity, left.title].join(" "), words].map(wordsOf), only = titles.map((one, i) => [...one].filter((word) => !titles[1 - i].has(word)));
  const same = Math.abs(valueAt(at[0]) - left.ticks[0].value) < 0.08 * axis.major && Math.abs(valueAt(at.at(-1)) - left.ticks.at(-1).value) < 0.08 * axis.major;
  const plotted = chart.value.series ?? [], sides = plotted.map((series) => { const said = wordsOf(series.label), [l, r] = only.map((list) => list.filter((word) => said.has(word)).length); return l === r ? 0 : r > l ? 1 : -1; });
  // Where one name is the right axis's, those that name neither are the left one's.
  const told = sides.includes(1);
  plotted.forEach((series, i) => {
    if (sides[i] !== 1) return;
    series.axis = key;
    if (same) return;
    const valueOf = (v) => at[0] + ((v - left.ticks[0].value) * (at.at(-1) - at[0])) / (left.ticks.at(-1).value - left.ticks[0].value), step = axis.major / 50, digits = Math.max(0, Math.ceil(-Math.log10(step)) + 1);
    const own = (v) => round(Math.round(valueAt(valueOf(v)) / step) * step, digits);
    if (Array.isArray(series.points)) series.points = series.points.map(([x, y]) => [x, own(y)]);
    if (Array.isArray(series.bars)) series.bars = series.bars.map((bar) => ({ ...bar, ...("value" in bar ? { value: own(bar.value) } : {}), ...("height" in bar ? { height: own(bar.height) } : {}), ...(bar.from != null && !("height" in bar) ? { from: own(bar.from) } : {}) }));
  });
  if (!same && !told) chart.value.unrepresented = [...(chart.value.unrepresented ?? []), { key, reasons: ["unread_axis"] }];
  if (!chart.value.unrepresented?.length) delete chart.value.unrepresented;
  return { ...chart, completeness: chart.value.unrepresented ? "partial" : "complete" };
}


// The chart of a figure with the text the page's layout left round it.
// read(): the chart from the labels the figure owns now (chartSeries's).
// An axis with no title first takes one from the question's loose text
// ("Laccase concentration / mg ml⁻¹" under its scale, "t / s" past the axis's
// end, three lines beside a scale): the text nearest the axis that may be a
// title by its place and form, its lines set one under another; kept only
// when the chart then reads every line of it as that axis's title.
// Then an axis that prints no title (names of bars that speak for themselves,
// years, a plain x–y grid) is no fault: its `untitled_axis` goes when nothing
// that may be a title stands in its places, neither a text, a line of the page
// outside every block, nor ink. Loose text inside the plot is a label the
// chart does not place. Ink reaching into an empty chart from outside the
// figure means that it is not empty.
export function chartAmong(figure, blocks, text, lines, paths, images, read) {
  wholeRuling(figure, paths);
  const whole = () => withRight(figure, blocks, text, paths, () => oneScale(figure, blocks, text, lines, paths, images, read)) ?? oneScale(figure, blocks, text, lines, paths, images, read);
  const first = withBreak(figure, blocks, text, paths, whole) ?? whole();
  const chart = (first && !Array.isArray(first) && withDates(figure, blocks, text, whole)) || first;
  for (const one of [chart ?? []].flat()) namePowers(one, lines);
  return chart;
}

// The layout may cut a ruled graph short of its lowest line (the x axis): a figure with
// three or more level lines of one length takes in the next one below, at the same step.
function wholeRuling(figure, paths) {
  // One cut short at the page's margin takes in the right ends of its lines.
  const ends = paths.filter(({ paint, bbox }) => paint === "stroke" && bbox && bbox[3] - bbox[1] <= 0.3 && bbox[2] - bbox[0] >= 100 && bbox[0] >= figure.box[0] - 3 && bbox[1] >= figure.box[1] - 3 && bbox[3] <= figure.box[3] + 3).map(({ bbox }) => bbox[2]);
  const end = Math.max(0, ...ends);
  if (end > figure.box[2] + 3 && end <= figure.box[2] + 16 && ends.filter((x) => Math.abs(x - end) <= 1).length >= 3) figure.box = [figure.box[0], figure.box[1], end, figure.box[3]];
  const [x0, y0, x1, y1] = figure.box, level = paths.filter((path) => path.paint === "stroke" && path.bbox && !path.dash?.length && path.bbox[3] - path.bbox[1] <= 4 && path.bbox[2] - path.bbox[0] >= 100)
    .map(({ bbox: [a, b, c] }) => ({ a, c, y: b })).sort((p, q) => p.y - q.y);
  const inside = level.filter(({ a, c, y }) => a >= x0 - 3 && c <= x1 + 6 && y >= y0 - 3 && y <= y1 + 3), last = inside.at(-1);
  if (inside.length < 3 || inside.some(({ a, c }) => Math.abs(a - last.a) > 1 || Math.abs(c - last.c) > 1)) return;
  const step = last.y - inside.at(-2).y, next = level.find(({ a, c, y }) => Math.abs(a - last.a) <= 1 && Math.abs(c - last.c) <= 1 && Math.abs(y - last.y - step) <= 0.05 * step + 0.5);
  if (step >= 8 && next && next.y > y1) figure.box = [x0, y0, x1, next.y + 4];
}

// A raised letter in a line's name is a power ("1.5^x"), not the next factor.
function namePowers(chart, lines) {
  for (const { block, key } of chart.links.filter((link) => link.role === "series_label" && link.block.lines?.length === 1)) {
    const entry = chart.value.series?.find((one) => one.key === key), spans = (lines[block.lines[0]]?.spans ?? []).filter((span) => /\S/.test(span.text ?? "") && span.bbox);
    const size = Math.max(...spans.map((span) => span.size ?? 0)), full = spans.filter((span) => span.size > 0.75 * size), plain = (words) => words.replace(/\s+/g, "");
    if (!entry?.label || plain(entry.label) !== plain(spans.map((span) => span.text).join(""))) continue;
    const raised = (span) => !full.includes(span) && /^\p{L}$/u.test(span.text.trim()) && full.every(({ bbox }) => span.bbox[1] + span.bbox[3] < bbox[1] + bbox[3] - 2);
    if (spans.some(raised)) entry.label = spans.map((span) => (raised(span) ? "^" + span.text.trim() : span.text)).join("").replace(/\s+/g, " ").trim();
  }
}

// A y axis broken near its foot (chart_series 42): a small zigzag between its two
// parts, and under it the number the scale does not reach evenly ("0"). The chart
// is read as if the axis ran straight through and that number were not there.
// Or the paper prints no zigzag, but the lowest of a y axis's numbers stands
// nearer or farther than the even steps of the three or more above it put it
// ("0.0" under 0.50 where 0.25 would be): it is kept at its place, off the scale.
function withOddFoot(figure, blocks, text, read) {
  const printed = (block) => String(text.get(block) ?? "").trim(), middle = ({ box }) => (box[1] + box[3]) / 2;
  const numbers = blocks.filter((block) => block.owner === figure && block.box && /^\d+(?:\.\d+)?$/.test(printed(block)));
  for (const foot of numbers.filter((block) => Number(printed(block)) === 0)) {
    const column = numbers.filter((block) => block !== foot && Math.abs(block.box[2] - foot.box[2]) <= 1 && block.box[3] < foot.box[1] + 1).sort((p, q) => middle(q) - middle(p));
    if (column.length < 3) continue;
    const steps = column.slice(1).map((block, i) => [Number(printed(block)) - Number(printed(column[i])), middle(column[i]) - middle(block)]), [[step, pitch]] = steps;
    const due = middle(column[0]) + (Number(printed(column[0])) / step) * pitch;
    if (!(step > 0) || steps.some(([s, p]) => Math.abs(s - step) > 1e-6 * step || Math.abs(p - pitch) > 1) || Math.abs(due - middle(foot)) <= Math.max(4, 0.1 * pitch)) continue;
    foot.owner = null;
    const chart = read();
    foot.owner = figure;
    const axis = chart?.value?.axes?.find?.((one) => one.orientation === "y" && one.scale === "linear");
    if (!axis || !chart.links.some((link) => link.block === column[0] && link.role === "tick_label")) continue;
    const lay = chart.value.layout, end = Math.max(...lay.axes[axis.key].line.map(([, y]) => y));
    if (Math.abs(end - middle(foot)) > 4) continue;
    axis.break = { label: printed(foot), value: 0 };
    lay.axes[axis.key].break = { at: round(end, 2) };
    chart.links.push({ role: "tick_label", block: foot, key: "break:" + axis.key });
    return chart;
  }
  return null;
}
function withBreak(figure, blocks, text, paths, read) {
  const around = (path) => path.bbox && path.bbox[0] >= figure.box[0] - 3 && path.bbox[2] <= figure.box[2] + 3 && path.bbox[1] >= figure.box[1] - 3 && path.bbox[3] <= figure.box[3] + 3;
  const ink = paths.filter((path) => path.paint === "stroke" && !path.dash?.length && around(path) && !white(path));
  const upright = ink.filter((path) => path.bbox[2] - path.bbox[0] <= 0.3 && subpaths(path).length === 1), level = ink.filter((path) => path.bbox[3] - path.bbox[1] <= 0.3 && path.bbox[2] - path.bbox[0] >= 60);
  const found = [];
  // Small teeth drawn one by one, each from the foot of the last, are one zigzag.
  const teeth = ink.filter(({ segments, bbox: [a, b, c, d] }) => segments.length === 4 && segments.every(([op], i) => op === (i ? "L" : "M")) && c - a >= 3 && c - a <= 8 && d - b >= 3 && d - b <= 8).sort((p, q) => p.bbox[1] - q.bbox[1]);
  const rows = [];
  for (const tooth of teeth) {
    const row = rows.find((list) => Math.abs(list.at(-1).bbox[3] - tooth.bbox[1]) <= 0.3 && Math.abs(list[0].bbox[0] - tooth.bbox[0]) <= 0.3);
    if (row) row.push(tooth); else rows.push([tooth]);
  }
  const joined = rows.filter((list) => list.length >= 3).map((list) => {
    const down = list.map((path) => { const [points] = subpaths(path); return points[0][1] > points.at(-1)[1] ? [...points].reverse() : points; });
    return { pieces: list, points: down.flatMap((points, i) => (i ? points.slice(1) : points)), bbox: [list[0].bbox[0], list[0].bbox[1], list[0].bbox[2], list.at(-1).bbox[3]] };
  });
  for (const { pieces, points, bbox: [a, b, c, d] } of joined) {
    const x = points[0][0], main = upright.find((one) => Math.abs(one.bbox[0] - x) <= 0.6 && Math.abs(one.bbox[3] - b) <= 0.8 && one.bbox[3] - one.bbox[1] >= 60);
    if (main && level.some((one) => Math.abs(one.bbox[1] - d) <= 0.6 && Math.abs(one.bbox[0] - x) <= 1)) found.push({ x, points, main, foot: null, path: { ...pieces[0], bbox: [a, b, c, d] }, pieces, shade: [] });
  }
  for (const path of ink) {
    const [a, b, c, d] = path.bbox;
    if (c - a < 3 || c - a > 16 || d - b < 4 || d - b > 40 || joined.some(({ pieces }) => pieces.includes(path)) || path.segments.length < 4 || path.segments.length > 8 || path.segments.some(([op]) => !["M", "L"].includes(op))) continue;
    const parts = subpaths(path), points = parts[0]?.[0][1] > parts[0]?.at(-1)[1] ? [...parts[0]].reverse() : parts[0], x = points?.[0][0];
    if (parts.length !== 1 || Math.abs(points.at(-1)[0] - x) > 0.6 || points[0][1] > b + 0.3 || points.at(-1)[1] < d - 0.3 || !points.some((p) => p[0] < x - 1) || !points.some((p) => p[0] > x + 1)) continue;
    const on = upright.filter((one) => Math.abs(one.bbox[0] - x) <= 0.6), main = on.find((one) => Math.abs(one.bbox[3] - b) <= 0.8 && one.bbox[3] - one.bbox[1] >= 60), foot = on.find((one) => Math.abs(one.bbox[1] - d) <= 0.6 && one.bbox[3] - one.bbox[1] <= 60 && one.lineWidth === main?.lineWidth);
    // The zigzag may run right down to the x axis.
    const stands = main && !foot && d - b >= 10 && level.some((one) => Math.abs(one.bbox[1] - d) <= 0.6 && Math.abs(one.bbox[0] - x) <= 1);
    if (main && (foot || stands) && !found.some((one) => Math.abs(one.x - x) <= 1)) found.push({ x, points, main, foot, path, shade: on.filter((one) => one !== main && one !== foot && one.bbox[1] >= b - 1 && one.bbox[3] <= d + 1) });
  }
  if (!found.length) return withOddFoot(figure, blocks, text, read);
  const printed = (block) => String(text.get(block) ?? "").trim(), before = new Map(), moved = (path, change) => { if (!before.has(path)) before.set(path, { ...path }); Object.assign(path, change); };
  const line = (path, from, to) => { const [a, b, c, d] = path.matrix ?? [1, 0, 0, 1]; return { segments: [["M", ...from], ["L", ...to]], matrix: [1, 0, 0, 1, 0, 0], bbox: [...from, ...to], lineWidth: path.lineWidth * (Math.sqrt(Math.abs(a * d - b * c)) || 1) }; };
  const owners = new Map(), elsewhere = {};
  for (const one of found) {
    const [top, end] = [one.main.bbox[1], one.foot?.bbox[3] ?? one.points.at(-1)[1]], [low, high] = [one.points[0][1], one.points.at(-1)[1]], wide = one.path.bbox[2] - one.path.bbox[0];
    const under = blocks.filter((block) => block.owner === figure && block.box && /^[−–-]?\d+(?:\.\d+)?$/.test(printed(block)) && Math.abs((block.box[1] + block.box[3]) / 2 - end) <= 6 &&
      Math.min(Math.abs(block.box[2] - one.x), Math.abs(block.box[0] - one.x)) <= 16);
    if (under.length === 1) one.number = under[0];
    // Gridlines may be shifted with the zigzag, to look torn.
    for (const path of level) if (path.bbox[1] > low - 1 && path.bbox[1] < high + 1 && !before.has(path)) {
      const [a, b, c, d] = path.bbox, like = level.find((other) => !before.has(other) && (other.bbox[1] < low - 1) && Math.abs(other.bbox[2] - other.bbox[0] - (c - a)) <= 0.5 && Math.abs(other.bbox[0] - a) > 0.3 && Math.abs(other.bbox[0] - a) <= wide);
      if (like) { (one.torn ??= []).push([a, b, c, d].map((v) => Math.round(v * 100) / 100)); moved(path, line(path, [like.bbox[0], b], [like.bbox[2], d])); }
    }
    moved(one.main, line(one.main, [one.x, top], [one.x, end]));
    for (const path of [...(one.pieces ?? [one.path]), ...(one.foot ? [one.foot] : []), ...one.shade]) moved(path, { paint: "endPath" });
  }
  for (const { number } of found) if (number) { owners.set(number, number.owner); number.owner = elsewhere; }
  let chart;
  try { chart = read(); } finally {
    for (const [path, was] of before) Object.assign(path, was);
    for (const [block, owner] of owners) block.owner = owner;
  }
  const lay = chart?.value?.layout, broken = found.map((one) => [one, chart?.value?.axes?.find?.((axis) => axis.orientation === "y" && axis.scale === "linear" && Math.abs(lay?.axes?.[axis.key]?.line?.[0][0] - one.x) <= 1)]);
  if (!lay || broken.some(([, axis]) => !axis)) return null;
  for (const [{ points, path, pieces, foot, shade, number, torn }, axis] of broken) {
    axis.min = Math.min(...axis.ticks.map((tick) => tick.value));
    axis.break = number ? { label: printed(number), value: Number(printed(number).replace(/^[−–]/, "-")) } : {};
    lay.axes[axis.key].break = { points: points.map((p) => p.map((v) => round(v, 2))), ...(torn ? { torn } : {}) };
    if (number) { lay.axes[axis.key].break.at = round(foot?.bbox[3] ?? points.at(-1)[1], 2); chart.links.push({ role: "tick_label", block: number, key: "break:" + axis.key }); }
    chart.paints?.push(...[...(pieces ?? [path]), ...(foot ? [foot] : []), ...shade].map(({ seqno }) => seqno));
  }
  return chart;
}
// chartAmong's chart with the list its "Key" heads ("1 – Spain", "2 – Iceland") when
// the layout left the list loose under it: every line stands where it is printed.
function withListKey(chart, figure, blocks, text, read) {
  const printed = (block) => String(text.get(block) ?? "").trim();
  const [title, more] = chart.links.filter((link) => ["label", "annotation"].includes(link.role) && KEY_TITLE.test(printed(link.block)) && link.block.box).map(({ block }) => block);
  if (!title || more) return null;
  const list = [], high = title.box[3] - title.box[1];
  for (const block of blocks.filter((one) => one.kind === "text" && !one.owner && one.box && Math.abs(one.box[0] - title.box[0]) <= 2 && one.box[1] > title.box[1]).sort((p, q) => p.box[1] - q.box[1])) {
    if (block.box[1] - (list.at(-1) ?? title).box[3] > high || printed(block).length > 40) break;
    list.push(block);
  }
  if (list.length < 2) return null;
  for (const block of list) block.owner = figure;
  const next = read();
  if (next && !Array.isArray(next) && list.every((block) => next.links.some((link) => link.block === block && link.role === "annotation"))) return next;
  for (const block of list) delete block.owner;
  return null;
}

// chartAmong's chart with the lines of an axis's title that the page's layout left
// loose over or under those the figure owns ("Height of" over "stone (metres)");
// null when there are none, or the chart then does not read them as its title.
function withTitleRest(chart, figure, blocks, text, read) {
  const printed = (block) => String(text.get(block) ?? "").replace(/\s+/g, " ").trim(), [x0, , x1, y1] = chart.value.layout.plot;
  const line = (block) => (block.box[3] - block.box[1]) / (block.lines?.length || 1);
  const loose = blocks.filter((block) => block !== figure && block.kind === "text" && !block.owner && block.box && (block.choice ?? null) === (figure.choice ?? null) && line(block) <= 20 &&
    printed(block) && printed(block).length <= 48 && !/[.?:;,]$|^\[|^\(?[a-z0-9]{1,3}\)$|^(?:Fig(?:ure)?|Table)\b/i.test(printed(block)) && !chart.links.some((link) => link.block === block));
  let found = null;
  for (const orientation of ["y", "x"]) {
    const key = "axis:" + orientation, own = (found ?? chart).links.filter((link) => link.role === "axis_caption" && link.key === key && link.block.box).map(({ block }) => block);
    if (!own.length || own.some((block) => block.box[3] - block.box[1] > 4 * (block.box[2] - block.box[0]))) continue;
    const beside = ({ box }) => (orientation === "y" ? box[2] <= x0 + 1 : box[1] >= y1 && box[0] >= x0 - 20 && box[2] <= x1 + 40);
    const group = [];
    for (let grown = true; grown;) {
      grown = false;
      for (const block of loose) if (!group.includes(block) && beside(block) && [...own, ...group].some((other) => {
        const [a, b, c, d] = block.box, [e, f, g, h] = other.box, gap = Math.max(b - h, f - d), high = Math.min(line(block), line(other));
        return gap >= -0.5 * high && gap <= 0.7 * high && Math.abs(line(block) - line(other)) <= 0.2 * high && Math.min(c, g) > Math.max(a, e) &&
          (Math.abs(a - e) <= 1.5 || Math.abs(c - g) <= 1.5 || Math.abs(a + c - e - g) <= 6);
      })) group.push(block), grown = true;
    }
    if (!group.length || group.length > 5) continue;
    for (const block of group) {
      block.owner = figure;
      if (figure.choice != null) block.choice = figure.choice;
    }
    const next = read();
    if (next && !Array.isArray(next) && group.every((block) => next.links.some((link) => link.block === block && link.role === "axis_caption" && link.key === key)) &&
      own.every((block) => next.links.some((link) => link.block === block && link.role === "axis_caption"))) found = next;
    else for (const block of group) delete block.owner;
  }
  return found;
}

// The one label left of a chart, over its plot, under lines the layout left loose
// (each right over the next and centred with it), is the end of the chart's title.
// With `alone`, one word does (the name of one of two graphs side by side).
export function longTitle(chart, figure, loose, printed, alone = false) {
  const over = chart.links.filter((link) => link.role === "label"), [x0, y0, x1] = chart.value.layout.plot, box = over[0]?.block.box;
  if (over.length !== 1 || !box || box[3] > y0 + 1 || y0 - box[3] > 3 * (box[3] - box[1]) || box[0] > x1 || box[2] < x0) return;
  const stack = [over[0].block];
  for (let next = true; next && stack.length < 4;) {
    const [a, b, c, d] = stack[0].box;
    next = loose.find((block) => !stack.includes(block) && (block.choice ?? null) === (figure.choice ?? null) && Math.abs(block.box[3] - b) <= 0.4 * (d - b) && Math.abs(block.box[0] + block.box[2] - a - c) <= 6 && /\p{L}{3}/u.test(printed(block)) && !/[.?:;]$/.test(printed(block)));
    if (next) stack.unshift(next);
  }
  // One line alone, centred over bars whose names need no title of their own, is too.
  if (stack.length < 2 && !(alone && titleLike(printed(stack[0]))) && !(titleLike(printed(stack[0])) && /\p{L}{3}.*\s.*\p{L}{3}/u.test(printed(stack[0])) && Math.abs(box[0] + box[2] - x0 - x1) / 2 <= 0.2 * (x1 - x0) &&
    chart.value.axes.some((axis) => !axisNamed(axis)) && chart.value.axes.every((axis) => axisNamed(axis) || axis.scale === "categorical"))) return;
  const name = stack.map(printed).join(" "), key = "annotation:" + name, boxes = stack.map((block) => block.box);
  (chart.value.annotations ??= []).push({ key, label_ref: name, role: "title" });
  (chart.value.layout.annotations ??= {})[key] = { label: [0, 1, 2, 3].map((k) => Math.round(Math[k < 2 ? "min" : "max"](...boxes.map((one) => one[k])) * 1000) / 1000) };
  chart.links.splice(chart.links.indexOf(over[0]), 1, ...stack.map((block) => ({ role: "annotation", key, block })));
  for (const block of stack) block.owner = figure;
  chart.value.unrepresented = (chart.value.unrepresented ?? []).filter((note) => note.key !== "labels");
  if (!chart.value.unrepresented.length) delete chart.value.unrepresented, chart.completeness = "complete";
}

// chartAmong's chart with the titles of its axes that the page's layout left loose
// beside them. A letter at an axis's end may be loose too, and is taken first.
export function withTitles(chart, figure, blocks, text, read) {
  const printed = (block) => String(text.get(block) ?? "").replace(/\s+/g, " ").trim();
  const loose = () => blocks.filter((block) => block !== figure && ["text", "equation"].includes(block.kind) && !block.owner && block.box);
  let taken = false;
  // An axis whose end has a letter alone may have its title loose beside it too.
  const lettered = chart.value.axes.filter((axis) => axis.symbol && !axis.quantity && !axis.title && !axis.unit).map(({ key }) => key);
  for (const { key, orientation } of chart.value.axes.filter((axis) => !axisNamed(axis) || lettered.includes(axis.key))) {
    // A unit alone may be an equation. The layout may give a title's further
    // line to the option beside: it is this figure's when it starts under or
    // over the lines that are.
    const near = titlePlace(chart, orientation), like = loose().filter((block) => near(block.box) && !chart.links.some((link) => link.block === block) &&
      (titleLike(printed(block)) || /\p{L}\s*\/$/u.test(printed(block)) || printed(block) === "%" || /^\(0{3}s?\)$/.test(printed(block))) && !(block.kind === "equation" && printed(block).includes("=")) && !(lettered.includes(key) && (printed(block).length > 40 || !/\p{L}{3}|^\(/u.test(printed(block)))));
    const mine = like.filter((block) => (block.choice ?? null) === (figure.choice ?? null));
    const found = like.filter((block) => mine.includes(block) || mine.some((own) => Math.abs(own.box[0] - block.box[0]) <= 1.5 &&
      Math.max(own.box[1] - block.box[3], block.box[1] - own.box[3]) <= 0.5 * (own.box[3] - own.box[1]))).sort((a, b) => a.box[1] - b.box[1]);
    const stacks = [];
    for (const block of found) {
      const last = stacks.at(-1)?.at(-1)?.box, [a, b, c, d] = block.box;
      if (last && b > (last[1] + last[3]) / 2 && b - last[3] <= (orientation === "y" ? 0.8 : 0.5) * Math.min(d - b, 16) && Math.min(c, last[2]) > Math.max(a, last[0])) stacks.at(-1).push(block);
      else stacks.push([block]);
    }
    if (!stacks.length || (orientation === "y" && stacks.length > 1)) continue;
    // A "%" alone on the last line may not fit the title: then the rest is.
    for (const stack of printed(stacks[0].at(-1)) === "%" ? [stacks[0], stacks[0].slice(0, -1)] : [stacks[0]]) {
      const before = stack.map(({ owner, choice }) => ({ owner, choice }));
      for (const block of stack) {
        block.owner = figure;
        if (figure.choice != null) block.choice = figure.choice;
      }
      const next = stack.length && read();
      if (next && stack.every((block) => next.links.some((link) => link.block === block && link.role === "axis_caption" && link.key === key))) {
        chart = next;
        taken = true;
        break;
      }
      stack.forEach((block, i) => Object.assign(block, before[i]));
    }
  }
  return taken && chart.value.axes.some((axis) => axis.symbol && !axis.quantity && !axis.title && !axis.unit) ? withTitles(chart, figure, blocks, text, read) : chart;
}

function oneScale(figure, blocks, text, lines, paths, images, read) {
  // Three names or more at one slant, all starting level right under the figure,
  // are its own, however long.
  const lean = (block) => (block.lines ?? []).map((id) => lines[id]?.direction).find((d) => d && Math.min(Math.abs(d[0]), Math.abs(d[1])) > 0.3);
  const leaning = blocks.filter((block) => block.kind === "text" && (!block.owner || block.owner === figure) && block.box && (block.choice ?? null) === (figure.choice ?? null) &&
    Math.abs(block.box[1] - figure.box[3]) <= 12 && figure.box[0] <= block.box[2] && block.box[0] <= figure.box[2] && lean(block));
  if (leaning.length >= 3 && leaning.every((block) => Math.abs(block.box[1] - leaning[0].box[1]) <= 1.5 && lean(block).every((v, i) => Math.abs(v - lean(leaning[0])[i]) <= 0.02)))
    for (const block of leaning) block.owner = figure;
  let chart = besidePhoto(figure, blocks, paths, images, read) ?? read();
  // A scale read with a few of its numbers may have the others loose.
  if (!chart || (!Array.isArray(chart) && (chart.value.kind === "sketch" || chart.value.axes.some((axis) => axis.scale === "linear" && axis.major === undefined))))
    chart = withScale(figure, blocks, text, read) ?? chart;
  else if (!Array.isArray(chart)) chart = withRest(chart, figure, blocks, text, read) ?? chart;
  if (chart && !Array.isArray(chart) && chart.value.kind !== "number_line") chart = withTitleRest(chart, figure, blocks, text, read) ?? chart;
  if (chart?.value?.kind === "sketch") return rightAxis(withKey(chart, figure, blocks, text, read) ?? withLooseKey(chart, figure, blocks, text, read) ?? chart, figure, blocks, text);
  if (!chart || Array.isArray(chart) || chart.value.kind === "number_line") return chart;
  chart = withKey(chart, figure, blocks, text, read) ?? withLooseKey(chart, figure, blocks, text, read) ?? chart;
  const printed = (block) => String(text.get(block) ?? "").replace(/\s+/g, " ").trim();
  const loose = () => blocks.filter((block) => block !== figure && ["text", "equation"].includes(block.kind) && !block.owner && block.box);
  // A name the layout left loose just right of the end of a line without one,
  // where the graph's other lines have theirs (chart_series 47).
  const drawn = (chart.value.series ?? []).filter(({ kind }) => ["line", "curve"].includes(kind)), bareEnds = drawn.filter(({ label }) => !label).map(({ key }) => chart.value.layout.series[key].points?.at(-1)).filter(Boolean);
  const astray = bareEnds.length && bareEnds.length < drawn.length ? loose().filter((block) => {
    const [a, b, , d] = block.box;
    return d - b <= 20 && /^\p{L}{3}[\p{L} ]*$/u.test(printed(block)) && (block.choice ?? null) === (figure.choice ?? null) && bareEnds.some(([x, y]) => x <= a && a - x <= 0.75 * (d - b) && b <= y && y <= d);
  }) : [];
  if (astray.length) {
    for (const block of astray) block.owner = figure;
    const next = read();
    if (next && !Array.isArray(next) && astray.every((block) => next.links.some((link) => link.block === block && link.role === "series_label"))) chart = next;
    else for (const block of astray) delete block.owner;
  }
  // Names of functions the layout left loose against the ends of curves without one.
  const ends = (chart.value.series ?? []).filter(({ kind, label }) => ["line", "curve"].includes(kind) && !label).map(({ key }) => chart.value.layout.series[key].points ?? []).filter(({ length }) => length > 1).flatMap((points) => [points[0], points.at(-1)]);
  const functions = !ends.length ? [] : loose().filter((block) => {
    const [a, b, c, d] = block.box, near = 0.75 * (d - b);
    return d - b <= 20 && /^(?:\p{L}\s*\(\s*\p{L}\s*\)|y\s*=)/u.test(printed(block)) && printed(block).length <= 24 && (block.choice ?? null) === (figure.choice ?? null) &&
      ends.some(([x, y]) => a - near <= x && x <= c + near && b - near <= y && y <= d + near);
  });
  if (functions.length) {
    for (const block of functions) block.owner = figure;
    const next = read();
    if (next && !Array.isArray(next) && functions.every((block) => next.links.some((link) => link.block === block && link.role === "series_label"))) chart = next;
    else for (const block of functions) delete block.owner;
  }
  // Words the layout left loose beside the y axis with an arrow to a place on it.
  const [left] = chart.value.layout.plot, places = loose().filter((block) => (block.choice ?? null) === (figure.choice ?? null) && block.box[2] < left && left - block.box[2] <= 90 &&
    block.box[1] >= figure.box[1] - 12 && block.box[3] <= figure.box[3] + 12 && placeBeside(printed(block), block.box, paths));
  if (places.length) {
    for (const block of places) block.owner = figure;
    const next = read();
    if (next && !Array.isArray(next)) chart = next;
    else for (const block of places) delete block.owner;
  }
  const untitled = () => chart.value.axes.filter((axis) => !axisNamed(axis));
  chart = withTitles(chart, figure, blocks, text, read);
  // A letter in brackets on a line of its own under an axis's title ("(y)") ends it (chart_series 39).
  for (const axis of chart.value.axes) if (axis.quantity && !axis.unit && !axis.symbol && !axis.title) {
    const own = chart.links.filter((link) => link.role === "axis_caption" && link.key === axis.key && link.block.box).map(({ block }) => block.box).sort((p, q) => q[3] - p[3])[0];
    const under = own ? loose().filter((block) => /^\(\p{L}\)$/u.test(printed(block)) && Math.abs(block.box[1] - own[3]) <= 0.5 * (own[3] - own[1]) && Math.min(block.box[2], own[2]) > Math.max(block.box[0], own[0])) : [];
    if (under.length !== 1) continue;
    axis.title = axis.quantity + " " + printed(under[0]);
    delete axis.quantity;
    chart.links.push({ role: "axis_caption", key: axis.key, block: under[0] });
    under[0].owner = figure;
    if (figure.choice != null) under[0].choice = figure.choice;
  }
  chart = withTitleRest(chart, figure, blocks, text, read) ?? chart;
  chart = withListKey(chart, figure, blocks, text, read) ?? chart;
  longTitle(chart, figure, loose(), printed);
  for (const block of chart.claims ?? []) block.owner = figure;
  delete chart.claims;
  const around = loose().filter((block) => !chart.links.some((link) => link.block === block)), [x0, y0, x1, y1] = chart.value.layout.plot;
  const centreIn = ([a, b, c, d], box) => box[0] <= (a + c) / 2 && (a + c) / 2 <= box[2] && box[1] <= (b + d) / 2 && (b + d) / 2 <= box[3];
  const stray = Object.values(lines).filter((line) => line?.bbox && !blocks.some((block) => block.box && centreIn(line.bbox, block.box)))
    .map((line) => ({ box: line.bbox, printed: (line.spans ?? []).map((span) => span.decoded_text ?? span.text).join("").replace(/\s+/g, " ").trim() }));
  const texts = [...around.map((block) => ({ box: block.box, printed: printed(block) })), ...stray];
  const own = chart.links.filter((link) => link.role === "label").map(({ block }) => ({ box: block.box, printed: printed(block) }));
  // A slanting stroke alone (of a bar's hatching, running on out of sight) or a
  // box taller than a line of print (a key's swatch) is no title.
  // Nor is the mark at an axis's end.
  const endMark = ({ paint, segments, bbox: [a, b, c, d] }) => paint === "stroke" && segments.length === 2 && c - a <= 0.3 && d - b <= 8 && b >= y1 - 2 && b <= y1 + 0.75 && Math.abs(a - x1) <= 1;
  const slope = (path) => endMark(path) || (path.bbox[3] - path.bbox[1] > 20 && barOutline(path)) || path.paint === "stroke" && path.segments.length === 2 && path.segments[1][0] === "L" && Math.min(path.bbox[2] - path.bbox[0], path.bbox[3] - path.bbox[1]) > 5;
  const used = new Set([...chart.paints, ...Object.values(chart.series_paints ?? {}).flat()]);
  const ink = [...paths.filter((path) => path.bbox && path.paint !== "endPath" && !used.has(path.seqno) && !(path.paint !== "stroke" && white(path)) && !slope(path)).map((path) => path.bbox),
    ...images.map((image) => ("visibleBox" in image ? image.visibleBox : image.bbox)).filter(Boolean)];
  let notes = chart.value.unrepresented ?? [];
  for (const { key, orientation } of untitled()) {
    const near = titlePlace(chart, orientation);
    if (![...texts, ...own].some((entry) => near(entry.box) && titleLike(entry.printed)) && !ink.some(near)) notes = notes.filter((note) => note.key !== key);
  }
  if (!notes.some((note) => note.key === "labels") && texts.some((entry) => /[\p{L}\p{N}]/u.test(entry.printed) && centreIn(entry.box, [x0, y0, x1, y1])))
    notes = [...notes, { key: "labels", reasons: ["unplaced_label"] }];
  const value = { ...chart.value, unrepresented: notes };
  if (value.empty && ink.some(([a, b, c, d]) => a < x1 - 1 && c > x0 + 1 && b < y1 - 1 && d > y0 + 1 &&
    !(figure.box[0] - 3 <= a && c <= figure.box[2] + 3 && figure.box[1] - 3 <= b && d <= figure.box[3] + 3))) {
    delete value.empty;
    value.unrepresented = [{ key: "series", reasons: ["outside_ink"] }, ...notes.filter((note) => note.key !== "series")];
  }
  if (!value.unrepresented.length) delete value.unrepresented;
  return { ...chart, value, completeness: value.unrepresented ? "partial" : "complete" };
}

// Signed turn in degrees (+ to the left) at b on the way a → b → c.
function turnAt(a, b, c) {
  const u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]];
  return Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]) * (180 / Math.PI);
}

// Whether a curve's Bézier control points confirm one inflection in a
// sampled piece split at index k (chart_series 11). controls: its cubic
// segments [p0, p1, p2, p3] in the same space as the samples; segments
// meeting end to end form one control polygon. Over the piece's x span, the
// polygon's turns (at vertices whose arms are both 2 pt or more, turning by
// 1° or more: smooth joins turn by none) must
// change sign once, the first sign that of the samples before the split and
// the second that of those after it (control points stand off the curve, so
// where the sign changes along x need not match the steepest sample), and
// each side turning by at least 5° in all. A cubic bends no
// more often than its control polygon turns (variation diminishing), so
// the polygon's one change in direction confirms the bend the samples show;
// 5° is several times the turn that control points kept to 0.1 pt make on
// arms of 2 pt or more (shorter arms, as on a cap, are not counted).
function confirmed(controls, run, k) {
  if (!controls?.length) return false;
  const polygons = [];
  for (const [p0, p1, p2, p3] of controls) {
    const last = polygons.at(-1);
    if (last && distance(last.at(-1), p0) <= 0.5) last.push(p1, p2, p3);
    else polygons.push([p0, p1, p2, p3]);
  }
  // Each polygon read left to right, as the samples are.
  for (const polygon of polygons) if (polygon[0][0] > polygon.at(-1)[0]) polygon.reverse();
  const [lo, hi] = [run[0][0], run.at(-1)[0]].sort((a, b) => a - b);
  const turns = polygons.flatMap((polygon) => polygon.slice(1, -1)
    .filter((p, i) => distance(polygon[i], p) >= 2 && distance(p, polygon[i + 2]) >= 2)
    .map((p) => { const i = polygon.indexOf(p); return { x: p[0], t: turnAt(polygon[i - 1], p, polygon[i + 1]) }; }))
    .filter(({ x, t }) => lo <= x && x <= hi && Math.abs(t) >= 1).sort((a, b) => a.x - b.x);
  const sampled = (from, to) => Math.sign(run.slice(from, to).reduce((sum, p, i, list) =>
    i && i < list.length - 1 ? sum + turnAt(list[i - 1], p, list[i + 1]) : sum, 0));
  const [first, second] = [sampled(0, k + 1), sampled(k, run.length)];
  if (!first || first !== -second) return false;
  const change = turns.findIndex(({ t }) => Math.sign(t) !== first);
  if (change <= 0 || turns.slice(change).some(({ t }) => Math.sign(t) !== second)) return false;
  const before = turns.slice(0, change), after = turns.slice(change);
  return Math.abs(before.reduce((sum, { t }) => sum + t, 0)) >= 5 && Math.abs(after.reduce((sum, { t }) => sum + t, 0)) >= 5;
}

// The shape of a sketch graph's line or curve (schema/native-formats.md §5)
// in words, from its points as fractions of the axes (origin 0, each drawn
// axis line's far end 1) and the axes' lengths in pt, so that tolerances are
// on the page. The drawing splits into pieces at corners and at a curved
// run's one turning point; each piece is straight or bends one way and is
// said as direction then steepness ("increasing, decreasing gradient";
// gradient words describe steepness, so a decay curve is "decreasing,
// decreasing gradient"; a level piece is "constant"), with "from the origin",
// "from zero", "to zero" or "at zero" where it starts, ends or lies on the
// x axis, or ", crossing zero"; pieces are joined by "; then". A corner is,
// on a line of straight segments (straight: true), a turn of over 3°; on a
// curve (sampled), a turn of over 25° that outweighs the turns beside it
// twice (a curve sampled coarsely turns about as much at each sample), or
// either end of a drawn straight segment (a step over 8 pt and over 2.5
// times the median step: curves are sampled finer). A straight upright piece
// (within 0.5 pt across) is a vertical jump, "rising vertically" or "falling
// vertically" (a step line). A wave is said whole (sketchWave). On a curve with
// no corner (one smooth stroke), a curved piece that bends
// both ways (an inflection: the rise of a skewed hump, an S) is split where it
// is steepest when each side then bends one way (over 0.3 pt off its own
// chord on one side, no more on the other), clearly or confirmed: either the
// piece and each side bend by a fiftieth of the y axis (2 pt on a 100 pt
// plot, four times a sketch's stroke), or, for a gentler
// bend, the curve's own Bézier control points (controls, in the samples'
// space) confirm the inflection (confirmed). Sampled points
// alone never split below a fiftieth. So the inflection is said
// as two pieces in the same words ("increasing, increasing gradient; then
// increasing, decreasing gradient"). Precision over recall: null
// when the line turns back, a curved piece runs upright, a piece bends both
// ways otherwise or is under 2 pt, or there are more than five pieces.
export function sketchShape(fractions, [lx, ly], straight = false, controls = []) {
  const points = fractions.map(([x, y]) => [x * lx, y * ly])
    .filter((p, i, list) => !i || distance(p, list[i - 1]) >= 0.05);
  if (points.length < 2 || points.some((p, i) => i && p[0] < points[i - 1][0] - 0.5)) return null;
  const wave = !straight && sketchWave(points);
  if (wave) return wave;
  // The signed turn at each inner point (+ to the left), and step lengths.
  const turns = points.map((p, i) => {
    if (!i || i === points.length - 1) return 0;
    const [a, c] = [points[i - 1], points[i + 1]], u = [p[0] - a[0], p[1] - a[1]], v = [c[0] - p[0], c[1] - p[1]];
    return Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]) * (180 / Math.PI);
  });
  const steps = points.slice(1).map((p, i) => distance(p, points[i])),
    median = [...steps].sort((p, q) => p - q)[Math.floor(steps.length / 2)],
    drawn = (k) => k >= 0 && k < steps.length && steps[k] > Math.max(8, 2.5 * median);
  const corner = (i) => straight ? Math.abs(turns[i]) > 3
    : Math.abs(turns[i]) > 25 && Math.abs(turns[i]) > 2 * Math.max(Math.abs(turns[i - 1] ?? 0), Math.abs(turns[i + 1] ?? 0)) ||
      drawn(i - 1) || drawn(i);
  // Each run keeps the turn at its start.
  const runs = [[points[0]]];
  points.slice(1).forEach((p, k) => {
    runs.at(-1).push(p);
    if (k + 2 < points.length && corner(k + 1)) runs.push(Object.assign([p], { turn: turns[k + 1] }));
  });
  // One piece: its chord, and how far its points stand off it (+ above).
  const measure = (run, turn = 0) => {
    const [a, b] = [run[0], run.at(-1)], length = distance(a, b);
    const off = run.slice(1, -1).map((p) => ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / length);
    return { run, a, b, length, turn, above: Math.max(0, ...off), below: Math.max(0, ...off.map((d) => -d)) };
  };
  const pieces = [];
  for (const run of runs) {
    const piece = measure(run, run.turn), straight = Math.max(piece.above, piece.below) <= Math.max(0.6, 0.015 * piece.length);
    // A curved run with a turning point (a hump) is two pieces.
    const ys = run.map((p) => p[1]), top = ys.indexOf(Math.max(...ys)), bottom = ys.indexOf(Math.min(...ys));
    const turning = [top, bottom].filter((k) => k > 0 && k < run.length - 1 &&
      Math.min(Math.abs(ys[k] - ys[0]), Math.abs(ys[k] - ys.at(-1))) > 0.5);
    if (!straight && turning.length === 1) pieces.push(measure(run.slice(0, turning[0] + 1), run.turn), measure(run.slice(turning[0])));
    else if (!straight && turning.length) return null;
    else pieces.push(piece);
  }
  // A curved piece bending both ways, split at its inflection: each side
  // bending one way by a fiftieth of the y axis, or (a gentler bend) by over
  // 0.3 pt when the curve's own control polygon confirms the inflection.
  const bend = Math.max(1, ly / 50);
  for (let i = 0; i < pieces.length; i++) {
    const { run, turn, above, below } = pieces[i];
    if (straight || runs.length > 1 || run.length < 5 || Math.min(above, below) <= 0.3) continue;
    const slope = (k) => Math.abs((run[k + 1][1] - run[k - 1][1]) / Math.max(1e-6, run[k + 1][0] - run[k - 1][0]));
    let k = 1;
    for (let j = 2; j < run.length - 1; j++) if (slope(j) > slope(k)) k = j;
    const halves = [measure(run.slice(0, k + 1), turn), measure(run.slice(k))];
    if (halves.some((half) => half.run.length < 3 || Math.min(half.above, half.below) > 0.3 || Math.max(half.above, half.below) <= 0.3)) continue;
    const clear = Math.min(above, below) >= bend && halves.every((half) => Math.max(half.above, half.below) >= bend);
    if (!clear && !confirmed(controls, run, k)) continue;
    pieces.splice(i, 1, ...halves);
    i++;
  }
  // Each piece as a direction and steepness; pieces said alike with nothing
  // between them (a curve split at a sharp sample, turning the way it bends;
  // straight pieces with no corner) are one.
  const said = [];
  for (const { run, a, b, length, above, below, turn } of pieces) {
    const dx = b[0] - a[0], dy = b[1] - a[1], tolerance = Math.max(0.6, 0.015 * length);
    const level = Math.abs(dy) <= Math.max(0.6, 0.03 * dx), straight = Math.max(above, below) <= tolerance;
    if (length < 2 || (dx <= 0.5 && !(straight && run.every((p) => Math.abs(p[0] - a[0]) <= 0.5)))) return null;
    // Each point of a piece lies no further back than the last (within 0.3 pt).
    if (!level && run.some((p, i) => i && (dy > 0 ? p[1] < run[i - 1][1] - 0.3 : p[1] > run[i - 1][1] + 0.3))) return null;
    if (!straight && (level || Math.min(above, below) > 0.3)) return null;
    const words = dx <= 0.5 ? (dy > 0 ? "rising" : "falling") + " vertically"
      : straight ? (level ? "constant" : (dy > 0 ? "increasing" : "decreasing") + ", constant gradient")
      : (dy > 0 ? "increasing" : "decreasing") + ", " + ((above > below) === (dy > 0) ? "decreasing" : "increasing") + " gradient";
    const last = said.at(-1);
    if (last?.words === words && (straight ? !last.curved && Math.abs(turn) <= 3 : last.curved && (turn > 0) === (below > above))) last.b = b;
    else said.push({ words, a, b, curved: !straight, level: straight && level });
  }
  // Where each piece starts and ends on the x axis.
  const zero = (p) => Math.abs(p[1]) <= 1.5;
  const words = said.map(({ words, a, b, level }) => {
    if (level) return words + (zero(a) && zero(b) ? " at zero" : "");
    const start = Math.hypot(a[0], a[1]) <= 2 ? ", from the origin" : zero(a) ? ", from zero" : "";
    return words + start + (zero(b) ? ", to zero" : a[1] * b[1] < 0 && !zero(a) ? ", crossing zero" : "");
  });
  return words.length && words.length <= 5 ? words.join("; then ") : null;
}

// A wave (points in pt, x along the x axis, y up from it): three or more
// humps (runs of points on one side of the x axis, more than 0.5 pt off it),
// alternately above and below, each rising to one crest of over 2 pt and
// falling back (within 0.3 pt), the curve starting and ending on the axis
// (within 0.5 pt) and leaving it only between humps for at most 1 pt.
// Said as "oscillating about zero", from the origin or from zero, which way
// it goes first, the amplitude when every crest is the same height (within
// 0.6 pt or 3 %) or each lower or higher than the last, and its cycles (two
// humps each). Null otherwise.
function sketchWave(points) {
  const side = (p) => (Math.abs(p[1]) <= 0.5 ? 0 : Math.sign(p[1]));
  if (side(points[0]) || side(points.at(-1))) return null;
  // A hump that meets the axis and turns back to its own side is no wave.
  const humps = [];
  let met = false;
  for (const p of points) {
    const s = side(p), last = humps.at(-1);
    if (!s) met = true;
    else if (last?.sign !== s) humps.push({ sign: s, points: [p] }), met = false;
    else if (met) return null;
    else last.points.push(p);
  }
  if (humps.length < 3) return null;
  const crests = [];
  for (const { sign, points: run } of humps) {
    const heights = run.map((p) => sign * p[1]), top = heights.indexOf(Math.max(...heights));
    if (heights[top] <= 2 || heights.some((h, i) => i && (i <= top ? h < heights[i - 1] - 0.3 : h > heights[i - 1] + 0.3))) return null;
    crests.push(heights[top]);
  }
  // Between humps the curve meets the axis once: the points on it span at most 1 pt.
  let on = [];
  for (const p of points.slice(1, -1)) {
    if (side(p)) on = [];
    else if (on.push(p) && on.at(-1)[0] - on[0][0] > 1) return null;
  }
  const near = (p, q) => Math.abs(p - q) <= Math.max(0.6, 0.03 * Math.max(p, q));
  const amplitude = crests.every((c) => near(c, crests[0])) ? "constant amplitude"
    : crests.every((c, i) => !i || (c < crests[i - 1] && !near(c, crests[i - 1]))) ? "decreasing amplitude"
      : crests.every((c, i) => !i || (c > crests[i - 1] && !near(c, crests[i - 1]))) ? "increasing amplitude" : null;
  return ["oscillating about zero", Math.hypot(...points[0]) <= 2 ? "from the origin" : "from zero",
    humps[0].sign > 0 ? "rising first" : "falling first", ...(amplitude ? [amplitude] : []),
    humps.length / 2 + " cycles"].join(", ");
}
