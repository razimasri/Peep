// Plotted series of a written chart (schema/native-formats.md §5 chart): point
// markers (crosses, plus signs, circles, dots) and drawn lines or curves inside
// the plot area, read into data coordinates through the axes that
// chart-axes.js found. Pure: geometry in, series out. Precision over recall:
// an empty grid stays empty, and marks that cannot be read safely become an
// `unrepresented` note on the chart, never a guess.
import { transformPoint } from "./geometry.js";

// Fewer markers of one style than this are not a series (a marked point "P").
const MIN_MARKERS = 3;
// More open lines than this inside one plot is hatching or construction.
const MAX_LINES = 6;
const MARKER = { min: 2, max: 10 };
const MARKER_GLYPHS = /^[×✕✗+•●○∘]$/u;

const round = (value, places = 3) => Math.round(value * 10 ** places) / 10 ** places;
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// Paper-coloured fills (label masks behind tick numbers) are not ink.
function white(path) {
  const color = path.color ?? [];
  if (path.colorSpace === "DeviceCMYK") return color.length === 4 && color.every((v) => v <= 0.02);
  return color.length > 0 && color.every((v) => v >= 0.98);
}

// Page-point subpaths of a path: each a list of points, Béziers sampled.
function subpaths(path) {
  const out = [];
  let current = null;
  const at = (values) => transformPoint(values, path.matrix);
  for (const [op, ...values] of path.segments) {
    if (op === "M") out.push((current = [at(values)]));
    else if (op === "L" && current) current.push(at(values));
    else if (op === "C" && current) {
      const p0 = current.at(-1), [p1, p2, p3] = [values.slice(0, 2), values.slice(2, 4), values.slice(4, 6)].map(at);
      const steps = Math.max(2, Math.min(16, Math.ceil(distance(p0, p3) / 4)));
      for (let k = 1; k <= steps; k++) {
        const t = k / steps, s = 1 - t;
        current.push([0, 1].map((i) => s ** 3 * p0[i] + 3 * s * s * t * p1[i] + 3 * s * t * t * p2[i] + t ** 3 * p3[i]));
      }
    } else if (op === "Z" && current && current.length > 1) {
      current.push(current[0]);
      current.closed = true;
    }
  }
  return out.filter((points) => points.length > 1);
}

// A small closed round path: one subpath with Béziers, as wide as high.
function roundPath(path, parts) {
  const [bx0, by0, bx1, by1] = path.bbox, w = bx1 - bx0, h = by1 - by0, size = Math.max(w, h);
  return parts.length === 1 && path.segments.some(([op]) => op === "C") && Math.abs(w - h) <= 0.25 * size &&
    (parts[0].closed || distance(parts[0][0], parts[0].at(-1)) <= 0.5);
}

// Data value at a page position along one axis, from its printed ticks.
function scale(axis, positions) {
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
  const resolution = (axis.minor ?? axis.major ?? Math.abs(v1 - v0) / 10) / 10;
  return { at: (pos) => v0 + ((pos - p0) * (v1 - v0)) / (p1 - p0), resolution };
}
function snap(value, { resolution, log }) {
  if (log) return Number(value.toPrecision(3));
  const places = Math.max(0, Math.ceil(-Math.log10(resolution) - 1e-9));
  return Number((Math.round(value / resolution) * resolution).toFixed(places));
}

// chart: chart-axes.js's result for the block (value, links, paints);
// owned: the figure's labels; text: label text overrides; paths: page paths;
// excluded: paint seqnos owned elsewhere; images: page images.
export function chartSeries(chart, block, owned, text, paths, excluded, images = []) {
  const value = chart.value, layout = value.layout, [x0, y0, x1, y1] = layout.plot;
  const axis = (name) => value.axes.find((a) => a.orientation === name);
  const line = value.kind === "number_line";
  const sx = scale(axis("x"), layout.axes["axis:x"]?.ticks), sy = line ? null : scale(axis("y"), layout.axes["axis:y"]?.ticks);
  if (!sx || (!line && !sy)) return null;
  const toData = ([x, y]) => [snap(sx.at(x), sx), snap(sy.at(y), sy)];
  const inside = ([x, y], pad = 1.5) => x0 - pad <= x && x <= x1 + pad && y0 - pad <= y && y <= y1 + pad;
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

  // 1. Ink inside the plot that the axes did not use.
  const ink = paths.filter((path) => path.bbox && !used.has(path.seqno) && path.paint !== "endPath" &&
    around[0] <= path.bbox[0] && path.bbox[2] <= around[2] && around[1] <= path.bbox[1] && path.bbox[3] <= around[3] &&
    overlaps(path.bbox) && !(path.paint !== "stroke" && white(path)));
  const unread = new Set(ink);
  const raster = images.some((image) => {
    const b = "visibleBox" in image ? image.visibleBox : image.bbox;
    if (!b || !overlaps(b)) return false;
    const w = Math.min(b[2], x1) - Math.max(b[0], x0), h = Math.min(b[3], y1) - Math.max(b[1], y0);
    return w * h >= 0.05 * (x1 - x0) * (y1 - y0);
  });

  // Axis furniture the axes reading leaves: arrowheads (filled, or an open
  // "V") at axis ends, short tick marks standing on an axis. A plotted cross
  // at the origin is two separate strokes, never an arrowhead.
  for (const path of ink) {
    const [bx0, by0, bx1, by1] = path.bbox, mid = [(bx0 + bx1) / 2, (by0 + by1) / 2];
    if (Math.max(bx1 - bx0, by1 - by0) <= 12 && axisEnds.some((end) => distance(end, mid) <= 6) &&
      (path.paint !== "stroke" || subpaths(path).some((points) => points.length >= 3))) unread.delete(path);
    else if (path.paint === "stroke" && Math.max(bx1 - bx0, by1 - by0) <= 10 && Math.min(bx1 - bx0, by1 - by0) <= 0.5 &&
      subpaths(path).every((points) => points.length === 2 && points.some(onAxis))) unread.delete(path);
  }

  const glyphs = owned.some((label) => MARKER_GLYPHS.test(String(text.get(label) ?? "").trim()) &&
    inside([(label.box[0] + label.box[2]) / 2, (label.box[1] + label.box[3]) / 2]));
  if (line) return numberLineMarks(chart, unread, { axis: axis("x"), sx, inside, raster, glyphs });

  // 2. Point markers: closed round shapes, and pairs of short crossing strokes.
  const markers = [], strokes = [];
  for (const path of unread) {
    const [bx0, by0, bx1, by1] = path.bbox, w = bx1 - bx0, h = by1 - by0, size = Math.max(w, h);
    if (size < MARKER.min || size > MARKER.max || path.dash?.length) continue;
    const parts = subpaths(path), centre = [(bx0 + bx1) / 2, (by0 + by1) / 2];
    if (!inside(centre)) continue;
    if (roundPath(path, parts)) {
      markers.push({ style: path.paint === "stroke" ? "circle" : "dot", centre, size, paths: [path], width: path.lineWidth });
      continue;
    }
    if (path.paint === "stroke" && parts.every((points) => points.length === 2))
      for (const [a, b] of parts) strokes.push({ a, b, path, mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], length: distance(a, b) });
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
      paths: [...new Set([s.path, t.path])], width: s.path.lineWidth });
  }
  // A path is explained only when every one of its strokes is in a marker.
  const markerPaths = new Set(markers.flatMap((m) => m.paths));
  for (const path of markerPaths)
    if (strokes.some((s) => s.path === path && !paired.has(s))) markerPaths.delete(path);

  // 3. Lines and curves: open strokes of some length inside the plot.
  const lines = [], gridlike = [];
  for (const path of unread) {
    if (path.paint !== "stroke" || path.dash?.length || markerPaths.has(path)) continue;
    const parts = subpaths(path);
    const [bx0, by0, bx1, by1] = path.bbox;
    if (Math.max(bx1 - bx0, by1 - by0) <= MARKER.max) continue;
    // Leader lines: one straight stroke from beside a label, or one that ends
    // where written_artwork anchored a label. A leader names a point or a
    // line, so its label is left for a person.
    if (parts.length === 1 && parts[0].length === 2 &&
      (leaderEnds.some((end) => parts[0].some((p) => distance(p, end) <= 0.5)) ||
        byLabel(parts[0][0]) !== byLabel(parts[0][1]))) {
      unread.delete(path);
      continue;
    }
    if (parts.some((points) => points.closed) || !parts.every((points) => points.every((p) => inside(p)))) continue;
    // Long straight axis-parallel strokes across the plot are gridlines the
    // axes reading did not recognise; one alone stays unread.
    if (parts.length === 1 && parts[0].length === 2) {
      const [a, b] = parts[0];
      if ((Math.abs(a[0] - b[0]) <= 0.3 && Math.abs(a[1] - b[1]) >= 0.9 * (y1 - y0)) ||
        (Math.abs(a[1] - b[1]) <= 0.3 && Math.abs(a[0] - b[0]) >= 0.9 * (x1 - x0))) {
        gridlike.push(path);
        continue;
      }
    }
    lines.push({ path, parts, curved: path.segments.some(([op]) => op === "C") });
  }
  if (gridlike.length >= 3) gridlike.forEach((path) => unread.delete(path));
  // Pieces of one line drawn as separate paths join end to end.
  const chains = [];
  for (const line of lines)
    for (const points of line.parts) {
      const join = chains.find((c) => c.width === line.path.lineWidth && distance(c.points.at(-1), points[0]) <= 0.5);
      if (join) {
        join.points.push(...points.slice(1));
        join.paths.add(line.path);
        join.curved ||= line.curved;
      } else chains.push({ points: [...points], paths: new Set([line.path]), curved: line.curved, width: line.path.lineWidth, vertices: points.length });
    }
  const readable = chains.length <= MAX_LINES;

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
  for (const style of ["cross", "plus", "circle", "dot"]) {
    const found = markers.filter((m) => m.style === style && m.paths.every((p) => markerPaths.has(p)));
    if (found.length < MIN_MARKERS) continue;
    found.sort((a, b) => a.centre[0] - b.centre[0]);
    const size = Math.max(...found.map((m) => m.size));
    add({ kind: "points", marker: style, points: found.map((m) => toData(m.centre)) },
      boxOf(found.map((m) => m.centre), size / 2), found[0].width, size, found.flatMap((m) => m.paths));
  }
  const lineKeys = [];
  if (readable)
    for (const chain of chains) {
      let points = chain.points;
      if (points[0][0] > points.at(-1)[0]) points = [...points].reverse();
      const length = points.slice(1).reduce((sum, p, i) => sum + distance(p, points[i]), 0);
      const curve = chain.curved || (chain.vertices >= 15 && length / (chain.vertices - 1) < 0.04 * Math.hypot(x1 - x0, y1 - y0));
      // Dense curves keep at most about 120 points.
      if (curve && points.length > 120) points = points.filter((_, i) => i % Math.ceil(points.length / 120) === 0 || i === points.length - 1);
      const data = points.map(toData).filter((p, i, list) => !i || p[0] !== list[i - 1][0] || p[1] !== list[i - 1][1]);
      if (data.length < 2) continue;
      lineKeys.push([add({ kind: curve ? "curve" : "line", points: data }, boxOf(chain.points), chain.width, null, chain.paths), chain]);
    }

  // 5. Where two or more lines are drawn, a label set at the end of exactly
  // one of them names it ("A", "B"). One line's end label may name a point,
  // so it stays a plain label.
  const free = links.filter((link) => link.role === "label");
  for (const link of free) {
    const label = link.block;
    if (lineKeys.length < 2 || label.leader_anchor) continue;
    const claims = lineKeys.filter(([, chain]) => [chain.points[0], chain.points.at(-1)].some(([px, py]) =>
      label.box[0] - 4 <= px && px <= label.box[2] + 4 && label.box[1] - 4 <= py && py <= label.box[3] + 4));
    if (claims.length !== 1) continue;
    const [key] = claims[0], entry = series.find((s) => s.key === key);
    if (entry.label || free.some((other) => other !== link && other.key === key)) continue;
    const printed = String(text.get(label) ?? "").trim();
    if (!printed) continue;
    entry.label = printed;
    link.role = "series_label";
    link.key = key;
  }

  // 6. What is left: unread ink and marker glyphs become an unrepresented note.
  const left = [...unread].filter((path) => !explained.has(path));
  const reasons = [
    ...(raster ? ["raster"] : []),
    ...(glyphs ? ["marker_glyphs"] : []),
    ...(!readable ? ["too_many_lines"] : []),
    ...(left.length && readable ? ["unread_marks"] : []),
  ];
  if (!series.length && !reasons.length) return null;
  const captioned = value.axes.every((a) => a.quantity || a.unit);
  // Native drops the picture of a complete chart, so its grid must be recorded.
  const complete = !reasons.length && captioned && !links.some((link) => link.role === "label") &&
    !(gridlike.length >= 3 && !value.grid);
  return {
    ...chart,
    value: {
      ...value,
      ...(series.length ? { series } : {}),
      ...(reasons.length ? { unrepresented: [{ key: "series", reasons }] } : {}),
      layout: { ...layout, ...(series.length ? { series: seriesLayout } : {}) },
    },
    completeness: complete ? "complete" : "partial",
    links,
    series_paints: seriesPaints,
    series_regions: regions,
  };
}

// Marks on a number line (kind number_line): open (stroked) and closed
// (filled) circles, and a horizontal stroke from one circle to another (an
// interval) or to an arrowhead (a ray, which `extends` that way). A circle is
// read only on a printed tick or minor tick (within 1.5 pt); circles on no
// stroke are points. Anything else stays unread.
function numberLineMarks(chart, unread, { axis, sx, inside, raster, glyphs }) {
  const value = chart.value, layout = value.layout, positions = layout.axes["axis:x"].ticks;
  const fine = axis.minor ?? axis.major, t0 = axis.ticks[0].value,
    perUnit = (positions.at(-1) - positions[0]) / (axis.ticks.at(-1).value - t0),
    places = Math.max(...[fine, t0].map((v) => (String(v).split(".")[1] ?? "").length));
  const read = (x) => {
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

  const left = [...unread].filter((path) => !explained.has(path));
  const reasons = [...(raster ? ["raster"] : []), ...(glyphs ? ["marker_glyphs"] : []), ...(left.length ? ["unread_marks"] : [])];
  const links = chart.links.map((link) => ({ ...link }));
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
