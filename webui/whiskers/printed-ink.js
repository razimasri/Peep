// What a page prints, told from its drawing commands. A program may paint a
// pattern far beyond the frame that cuts it off, or draw dotted graph paper as
// solid lines with white marks laid over them, or as hundreds of short strokes:
// tens of thousands of commands for a few hundred lines. The readers get the
// lines. What is set aside is kept (drawnPaths), since a hatching is told by its
// strokes before the clip; a line that stands for several commands lists them
// (`pieces`) and notes its dashes (`printed_dash`), and is solid to the readers,
// as the grid of a graph is the same grid dashed or not.
// Pure: page paths in, page paths out.
import { transformPoint } from "./geometry.js";
import { paintColour, white } from "./drawing-geometry.js";
import { nearby, rowsOf } from "./near.js";

const LEVEL = 0.05;
const scaleOf = ({ matrix: [a, b, c, d] }) => Math.sqrt(Math.abs(a * d - b * c)) || 1;
const penOf = (path) => (path.pen ? path.lineWidth : (path.lineWidth ?? 0) * scaleOf(path));
const wider = ([a, b, c, d], by) => [a - by, b - by, c + by, d + by];
const sizeOf = ([a, b, c, d]) => Math.max(c - a, d - b);

// The level and upright stretches of a straight-sided path: { k (0 level, 1
// upright), at, lo, hi, onward (drawn from lo to hi) }, or null when one slants.
function stretches(path) {
  const out = [];
  let at = null, start = null;
  for (const [op, ...values] of path.segments) {
    if (op === "M") { at = start = transformPoint(values, path.matrix); continue; }
    if (!at || (op !== "L" && op !== "Z")) return null;
    const to = op === "Z" ? start : transformPoint(values, path.matrix);
    const k = Math.abs(at[1] - to[1]) <= LEVEL ? 0 : Math.abs(at[0] - to[0]) <= LEVEL ? 1 : null;
    if (k === null) return null;
    if (Math.abs(at[k] - to[k]) > 1e-6) out.push({ k, at: (at[1 - k] + to[1 - k]) / 2, lo: Math.min(at[k], to[k]), hi: Math.max(at[k], to[k]), onward: at[k] < to[k] });
    at = to;
  }
  return out;
}
// Spans [from, to] in order, those that touch as one.
function merged(spans, slack) {
  const out = [];
  for (const [from, to] of spans.sort((p, q) => p[0] - q[0])) {
    const last = out.at(-1);
    if (last && from <= last[1] + slack) last[1] = Math.max(last[1], to); else out.push([from, to]);
  }
  return out;
}
// The dash pattern that spans of ink along a line repeat (up to eight dashes to
// a round), or null. The first and last may be cut short.
function repeated(on) {
  const inner = on.slice(1, -1), close = (a, b) => Math.abs(a - b) <= 0.12;
  for (let n = 1; n <= 8 && inner.length >= Math.max(6, 2 * n + 1); n++) {
    const round = inner[n][0] - inner[0][0];
    if (!inner.every(([a, b], i) => i < n || (close(b - a, inner[i - n][1] - inner[i - n][0]) && close(a - inner[i - n][0], round)))) continue;
    return inner.slice(0, n).flatMap(([a, b], i) => [b - a, inner[i + 1][0] - b]);
  }
  return null;
}
// Or dashes of about one length about as far apart.
function roughly(on) {
  if (on.length < 12) return null;
  const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1], lengths = on.map(([a, b]) => b - a), gaps = on.slice(1).map(([a], i) => a - on[i][1]);
  const dash = middle(lengths), gap = middle(gaps);
  return gap >= 0.4 && dash <= 8 && gaps.every((v) => v <= 2.5 * gap + 0.5) && lengths.every((v) => v <= 2.5 * dash + 0.5) ? [dash, gap] : null;
}
function lineOf(model, { k, at, lo, hi }, width, dash, pieces) {
  const box = k ? [at, lo, at, hi] : [lo, at, hi, at];
  return { ...model, matrix: [1, 0, 0, 1, 0, 0], pen: true, lineWidth: width, bbox: box, visibleBox: [...box], dash: [], dashOffset: 0, printed_dash: dash,
    segments: [["M", box[0], box[1]], ["L", box[2], box[3]]], pieces };
}

// A solid level or upright line with small white marks evenly along it is a
// dashed line, when every mark only cuts lines that are.
function cutLines(paths) {
  const marks = [], lines = [];
  for (const path of paths) {
    if (!path.bbox) continue;
    if (white(path)) {
      if (path.paint !== "endPath" && path.segments.length >= 4 && path.segments.length <= 6 && sizeOf(path.bbox) <= 6 && (path.fillAlpha ?? 1) === 1 && (path.strokeAlpha ?? 1) === 1 && stretches(path))
        marks.push({ path, box: wider(path.bbox, path.paint === "stroke" ? penOf(path) / 2 : 0), cuts: [] });
    } else if (path.paint === "stroke" && path.segments.length === 2 && !path.dash?.length) {
      const [own] = stretches(path) ?? [], width = penOf(path);
      if (own && own.hi - own.lo > 10) lines.push({ ...own, path, width, box: wider(path.bbox, width / 2), marks: [] });
    }
  }
  if (marks.length < 8) return paths;
  const linesNear = nearby(lines, ({ box }) => box);
  const touches = (p, q) => p[0] < q[2] && q[0] < p[2] && p[1] < q[3] && q[1] < p[3];
  for (const mark of marks) for (const line of linesNear(mark.box)) {
    if (line.path.seqno > mark.path.seqno || !touches(mark.box, line.box)) continue;
    const { k } = line;
    mark.cuts.push(line);
    line.marks.push(mark);
    // One that leaves part of the line's width is no gap in it.
    if (mark.box[1 - k] > line.box[1 - k] + 0.02 || mark.box[3 - k] < line.box[3 - k] - 0.02) line.whole = true;
  }
  for (const line of lines) {
    const { k } = line, on = [];
    let at = line.lo;
    if (line.whole || line.marks.length < 8) continue;
    for (const [from, to] of merged(line.marks.map(({ box }) => [box[k], box[k + 2]]), 0.02)) { if (from > at) on.push([at, from]); at = Math.max(at, to); }
    if (line.hi > at) on.push([at, line.hi]);
    line.dash = repeated(on);
  }
  // A mark over another line too is a gap only when both are dashed, and a line only when all its marks are gaps.
  const unsettled = lines.filter((line) => !line.dash);
  while (unsettled.length) for (const mark of unsettled.pop().marks) for (const line of mark.cuts) if (line.dash) { line.dash = null; unsettled.push(line); }
  const gaps = new Set(marks.filter(({ cuts }) => cuts.length && cuts.every((line) => line.dash)).map(({ path }) => path));
  const dashed = new Map(lines.filter((line) => line.dash).map((line) => [line.path, lineOf(line.path, line, line.width, line.dash, [line.path, ...line.marks.map(({ path }) => path)])]));
  return dashed.size ? paths.filter((path) => !gaps.has(path)).map((path) => dashed.get(path) ?? path) : paths;
}

// Small white strokes laid on bare paper print nothing.
function bareMarks(paths, images) {
  const small = new Set(paths.filter((path) => path.paint === "stroke" && path.bbox && white(path) && sizeOf(path.bbox) <= 8));
  if (!small.size) return small;
  const under = nearby([...paths.filter((path) => path.bbox && path.paint !== "endPath" && !white(path)).map((path) => ({ seqno: path.seqno, box: path.visibleBox ?? path.bbox, pad: path.paint === "stroke" ? penOf(path) / 2 : 0 })),
    ...images.map((image) => ({ seqno: image.seqno, box: image.visibleBox ?? image.bbox, pad: 0 }))], ({ box, pad }) => box && wider(box, pad));
  return new Set([...small].filter((path) => !under(path.bbox, penOf(path) / 2).some(({ seqno }) => seqno < path.seqno)));
}

// The stretches of ink a stroke leaves along its line, by its own dashes.
function inkOf(path, own) {
  const unit = path.pen ? 1 : scaleOf(path), dash = (path.dash ?? []).map((v) => v * unit), round = dash.reduce((a, b) => a + b, 0);
  if (!(round > LEVEL)) return own.map(({ lo, hi }) => [lo, hi]);
  return own.flatMap(({ lo, hi, onward }) => {
    const out = [], length = hi - lo;
    for (let at = -(((path.dashOffset ?? 0) * unit) % (dash.length % 2 ? 2 * round : round)), i = 0; at < length; at += dash[i++ % dash.length]) {
      const from = Math.max(0, at), to = Math.min(length, at + dash[i % dash.length]);
      if (i % 2 === 0 && to > from) out.push(onward ? [lo + from, lo + to] : [hi - to, hi - from]);
    }
    return out;
  });
}
// Graph paper printed dash by dash, or square by square: the strokes of one pen
// and colour along each of its lines are that line. Only where three or more
// such lines cross it: a dashed line by itself (a hidden edge, a ray carried
// back) is for the reader of its figure, which tells it by its pieces.
const DASH = 12, APART = 6;
function gridLines(paths) {
  const looks = new Map(), drawnRows = [];
  for (const path of paths) {
    if (path.paint !== "stroke" || !path.bbox || path.pieces || path.segments.length > 8 || white(path)) continue;
    const own = stretches(path);
    if (!own?.length || own.some(({ k, at }) => k !== own[0].k || Math.abs(at - own[0].at) > LEVEL)) continue;
    const ink = inkOf(path, own), width = penOf(path);
    // (A longer stroke is a solid line, whatever stands in line with it.)
    if (ink.some(([from, to]) => to - from > DASH)) continue;
    const look = own[0].k + " " + width.toFixed(2) + " " + paintColour(path);
    if (!looks.has(look)) looks.set(look, rowsOf());
    const rows = looks.get(look), row = rows.first(own[0].at, 2 * LEVEL) ?? { k: own[0].k, at: own[0].at, width, strokes: [] };
    if (!row.strokes.length) { rows.add(row.at, row); drawnRows.push(row); }
    row.strokes.push({ path, ink });
  }
  const lines = drawnRows.flatMap(({ k, at, width, strokes }) => {
    if (strokes.length < 6) return [];
    const runs = [];
    for (const span of merged(strokes.flatMap(({ ink }) => ink.map((one) => [...one])), 0.1)) {
      if (runs.length && span[0] - runs.at(-1).at(-1)[1] <= APART) runs.at(-1).push(span); else runs.push([span]);
    }
    const found = runs.map((on) => ({ k, at, width, lo: on[0][0], hi: on.at(-1)[1], dash: repeated(on) ?? roughly(on), pieces: [] }));
    // Every stroke belongs to one of the lines in the row, or the row stays as drawn.
    for (const { path, ink } of strokes) {
      const line = found.find(({ lo, hi }) => ink.every(([from, to]) => from >= lo - LEVEL && to <= hi + LEVEL));
      if (!line) return [];
      line.pieces.push(path);
    }
    return found.every(({ dash }) => dash) ? found : [];
  });
  const boxOf = ({ k, at, lo, hi }) => (k ? [at, lo, at, hi] : [lo, at, hi, at]), near = nearby(lines, boxOf);
  const first = new Map(), gone = new Set();
  for (const line of lines) {
    if (near(boxOf(line), 1).filter((other) => other.k !== line.k).length < 3) continue;
    line.pieces.sort((p, q) => p.seqno - q.seqno).forEach((path) => gone.add(path));
    first.set(line.pieces[0], lineOf(line.pieces[0], line, line.width, line.dash, line.pieces));
  }
  return gone.size ? paths.flatMap((path) => first.get(path) ?? (gone.has(path) ? [] : [path])) : paths;
}

// evidence: a page's { paths, images }. Its paths become what is printed; the
// paths that print nothing go to `unseen`.
export function readPrintedInk(evidence) {
  const shown = cutLines(evidence.paths.filter((path) => !path.hidden)), bare = bareMarks(shown, evidence.images);
  evidence.unseen = [...evidence.paths.filter((path) => path.hidden), ...bare];
  evidence.paths = gridLines(shown.filter((path) => !bare.has(path)));
}
// Every path as drawn, for what is told by the drawing itself (a hatching).
const drawn = new WeakMap();
export function drawnPaths({ paths = [], unseen = [] } = {}) {
  if (!unseen.length && !paths.some(({ pieces }) => pieces)) return paths;
  if (!drawn.has(paths)) drawn.set(paths, [...new Set([...paths.flatMap((path) => path.pieces ?? [path]), ...unseen])].sort((p, q) => p.seqno - q.seqno));
  return drawn.get(paths);
}
