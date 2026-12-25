// Native electrical circuits (schema/native-formats.md §5 "Circuits: netlist"):
// the components of a circuit diagram and the nets that join them, read from a
// figure's strokes and labels. The symbols are the IEC 60617 school set as
// Cambridge draws it (0625 papers from 2024 and 2025); another board's drawing
// is a variant to add from its own papers (D12).
// Pure: geometry in, a "netlist.electric" value out, or null when the figure
// is not a circuit. Ink, wires and labels that cannot be explained are listed
// under `unrepresented`, never guessed. White paint matters: symbols are drawn
// over a whole wire loop, and a white stroke or fill hides the wire under them.
import { subpaths, white } from "./chart-series.js";

const TOUCH = 1.6; // points between ends that meet
export const r1 = (value) => Math.round(value * 10) / 10;
export const point = (p) => [r1(p[0]), r1(p[1])];
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
export const centre = (b) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
export const boxOf = (points) => [Math.min(...points.map((p) => p[0])), Math.min(...points.map((p) => p[1])),
  Math.max(...points.map((p) => p[0])), Math.max(...points.map((p) => p[1]))];
export const pointBox = (p, b) => Math.hypot(Math.max(b[0] - p[0], 0, p[0] - b[2]), Math.max(b[1] - p[1], 0, p[1] - b[3]));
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
const area = (points) => points.reduce((sum, p, i) => { const q = points[(i + 1) % points.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
// The points where a curved outline turns sharply.
function turns(points) {
  const out = points.filter((p, i) => i === 0 || dist(p, points[i - 1]) > 0.1);
  if (dist(out[0], out.at(-1)) <= 0.1) out.pop();
  return out.filter((p, i) => {
    const a = out[(i + out.length - 1) % out.length], b = out[(i + 1) % out.length];
    return ((p[0] - a[0]) * (b[0] - p[0]) + (p[1] - a[1]) * (b[1] - p[1])) / (dist(a, p) * dist(p, b)) < 0.6;
  });
}
// A small triangle's tip (its corner furthest from the opposite side's middle
// relative to that side), base middle and direction.
function pointer(points) {
  const [tip, a, b] = points.map((p, i) => [p, points[(i + 1) % 3], points[(i + 2) % 3]])
    .sort((s, t) => Math.abs(dist(s[0], s[1]) - dist(s[0], s[2])) - Math.abs(dist(t[0], t[1]) - dist(t[0], t[2])))[0];
  const base = mid(a, b), length = dist(tip, base) || 1;
  return { tip, base, length, width: dist(a, b), way: [(tip[0] - base[0]) / length, (tip[1] - base[1]) / length], points };
}

// 1. The figure's ink as primitives: circles, boxes, triangles, arrowheads,
// open strokes, and the white paint over them.
function primitives(paths, excluded, around) {
  const got = { rings: [], dots: [], terminals: [], boxes: [], units: [], triangles: [], heads: [], strokes: [], covers: [], tildes: [], bars: [], odd: [], outside: 0 };
  const seen = new Set();
  for (const path of paths) {
    if (excluded.has(path.seqno) || path.paint === "endPath" || !path.bbox || boxBox(path.bbox, around) > 0) continue;
    const blank = white(path), stroked = /stroke/i.test(path.paint), seq = path.seqno;
    const width = stroked ? (path.lineWidth || 1) * Math.sqrt(Math.abs(path.matrix[0] * path.matrix[3] - path.matrix[1] * path.matrix[2])) : 0;
    for (const points of subpaths(path)) {
      const box = boxOf(points), w = box[2] - box[0], h = box[3] - box[1];
      if (boxBox(box, around) > 0) continue;
      if (blank) {
        if (stroked || (w > 1 && h > 1)) got.covers.push({ seq, box });
        continue;
      }
      if (box[0] < around[0] || box[1] < around[1] || box[2] > around[2] || box[3] > around[3]) { got.outside++; continue; }
      const key = [stroked ? "s" : "f", ...points.map((p) => p.map((v) => Math.round(v * 2)).join())].join(" ");
      if (seen.has(key)) continue;
      seen.add(key);
      // A dashed line is an enclosure or a guide, never a wire.
      if (stroked && path.dash?.length) { got.odd.push(box); continue; }
      const closed = points.closed || (points.length > 3 && dist(points[0], points.at(-1)) <= 0.5);
      if (points.curved) {
        const c = centre(box), r = (w + h) / 4;
        const round = closed && Math.abs(w - h) <= 0.08 * Math.max(w, h) && points.every((p) => Math.abs(dist(p, c) - r) <= 0.08 * r + 0.3);
        if (round && w < 8) (stroked ? got.terminals : got.dots).push({ seq, box, c, r });
        else if (round && stroked && w >= 14 && w <= 32) got.rings.push({ seq, box, c, r });
        else if (!closed && w <= 16 && h <= 8) got.tildes.push({ box, c });
        else if (!stroked && closed && w <= 14 && h <= 14) {
          const sharp = turns(points), p = sharp.length === 3 ? pointer(sharp) : null;
          if (p && p.length >= 4 && p.length <= 14) got.heads.push(p);
          else got.odd.push(box);
        } else if (stroked && !closed && Math.max(w, h) > 16) got.strokes.push({ seq, width, points: points.filter((p, i) => !i || dist(p, points[i - 1]) > 0.3), bent: true });
        else got.odd.push(box);
        continue;
      }
      const shape = closed ? corners(points) : points;
      if (closed && shape.length === 4 && shape.every((p, i) => axisOf(p, shape[(i + 1) % 4]) !== null)) {
        const small = Math.min(w, h), large = Math.max(w, h);
        // A long thin bar on a wire is a length of resistance wire.
        if (small <= 5 && large >= 30) got.bars.push({ seq, box, axis: w > h ? 0 : 1 });
        else if (!stroked) got.odd.push(box);
        else if (small >= 7 && small <= 17 && large <= 70 && large >= 2 * small) got.boxes.push({ seq, box, axis: w > h ? 0 : 1 });
        else if (small >= 5 && large <= 16) got.units.push({ seq, box });
        else if (small >= 18) got.strokes.push({ seq, width, points: [...shape, shape[0]] });
        else got.odd.push(box);
      } else if (closed && shape.length === 3) {
        const p = pointer(shape);
        if (!stroked && p.length >= 4 && p.length <= 14) got.heads.push(p);
        else if (stroked && p.length >= 6 && p.length <= 20) got.triangles.push({ ...p, box });
        else got.odd.push(box);
      } else if (closed || !stroked) {
        // A closed stroke of no area is a line; a fill of no area paints nothing.
        if (stroked && shape.length >= 2 && Math.min(w, h) >= 18) got.strokes.push({ seq, width, points: [...shape, shape[0]] });
        else if (Math.abs(area(shape)) > 0.5) got.odd.push(box);
      } else got.strokes.push({ seq, width, points: plain(points) });
    }
  }
  got.terminals = got.terminals.filter((t) => !got.dots.some((d) => dist(d.c, t.c) <= 1.5));
  // An open arrowhead: two equal short strokes meeting at its tip.
  got.strokes = got.strokes.filter(({ points }) => {
    if (points.length !== 3) return points.length > 1;
    const [a, tip, b] = points, l = dist(a, tip), base = mid(a, b), length = dist(tip, base);
    if (l < 4 || l > 12 || Math.abs(l - dist(b, tip)) > 0.5 || dist(a, b) > 1.4 * l || length < 3) return true;
    got.heads.push({ tip, base, length, width: dist(a, b), way: [(tip[0] - base[0]) / length, (tip[1] - base[1]) / length], points, open: true });
    return false;
  });
  return got;
}

// 2. Cells: a long and a short plate square to one axis. Cells joined by
// dashes along it are a battery. The long plate is the positive terminal.
function cells(strokes) {
  const plates = strokes.filter(({ points }) => points.length === 2 && axisOf(...points) !== null)
    .map((stroke) => ({ stroke, along: 1 - axisOf(...stroke.points), length: dist(...stroke.points), c: mid(...stroke.points) }));
  const used = new Set(), found = [];
  const shorts = plates.filter((p) => p.length >= 9 && p.length <= 20);
  const mates = (short) => plates.filter((p) => p !== short && !used.has(p) && p.along === short.along && p.length >= 24 && p.length <= 42 &&
      short.length / p.length >= 0.3 && short.length / p.length <= 0.6 && Math.abs(p.c[1 - p.along] - short.c[1 - p.along]) <= 1.5)
      .map((p) => ({ p, gap: Math.abs(p.c[p.along] - short.c[p.along]) })).filter(({ gap }) => gap >= 2 && gap <= 9)
      .sort((a, b) => a.gap - b.gap).map(({ p }) => p);
  // Plates in an even row: the short plate with the least choice goes first.
  while (shorts.length) {
    shorts.sort((a, b) => mates(b).length - mates(a).length);
    const short = shorts.pop(), [long] = mates(short);
    if (!long) continue;
    used.add(long).add(short);
    found.push({ type: "cell", axis: long.along, plus: long.c, minus: short.c, strokes: [long.stroke, short.stroke], count: 1, half: long.length / 2 });
  }
  const span = (cell) => [cell.plus[cell.axis], cell.minus[cell.axis]].sort((a, b) => a - b);
  for (const axis of [0, 1]) {
    const row = found.filter((cell) => cell.axis === axis).sort((a, b) => span(a)[0] - span(b)[0]);
    for (const cell of row) {
      const next = row.find((other) => other !== cell && !other.joined && span(other)[0] > span(cell)[0] &&
        Math.abs(other.plus[1 - axis] - cell.plus[1 - axis]) <= 1.5 &&
        Math.sign(other.plus[axis] - other.minus[axis]) === Math.sign(cell.plus[axis] - cell.minus[axis]));
      if (!next || cell.joined) continue;
      const from = span(cell)[1], to = span(next)[0], forward = cell.plus[axis] > cell.minus[axis];
      const dashes = strokes.filter(({ points }) => points.length === 2 && axisOf(...points) === axis && dist(...points) <= 7 &&
        points.every((p) => p[axis] >= from - 0.6 && p[axis] <= to + 0.6 && Math.abs(p[1 - axis] - cell.plus[1 - axis]) <= 1.5));
      // Cells drawn plate to plate are a battery of that many cells.
      if (to - from <= 9 && !dashes.length) next.count += cell.count;
      else if (to - from > 60 || dashes.length < 2) continue;
      else next.count = 0;
      cell.joined = true;
      Object.assign(next, { type: "battery", strokes: [...cell.strokes, ...next.strokes, ...dashes], [forward ? "minus" : "plus"]: forward ? cell.minus : cell.plus });
    }
  }
  return found.filter((cell) => !cell.joined);
}

// Coils drawn as a row of eight or more close, equal, parallel strokes across a
// limb of a core. Two coils on a core (one rectangle inside another) are a
// transformer.
function transformer(strokes) {
  const rows = [];
  for (const axis of [0, 1]) {
    const lines = strokes.filter((s) => s.points.length === 2 && axisOf(...s.points) === axis && dist(...s.points) >= 8)
      .map((s) => ({ s, at: s.points[0][1 - axis], lo: Math.min(s.points[0][axis], s.points[1][axis]), hi: Math.max(s.points[0][axis], s.points[1][axis]) }))
      .sort((a, b) => a.at - b.at);
    const open = [];
    for (const line of lines) {
      const row = open.find((r) => Math.abs(r.at(-1).lo - line.lo) <= 0.6 && Math.abs(r.at(-1).hi - line.hi) <= 0.6 && line.at - r.at(-1).at <= 3);
      row ? row.push(line) : open.push([line]);
    }
    rows.push(...open.filter((r) => r.length >= 8).map((r) => {
      const step = (r.at(-1).at - r[0].at) / (r.length - 1), box = boxOf(r.flatMap(({ s }) => s.points));
      // The coil's own outline stands a step beyond its first and last turn.
      box[1 - axis] -= 1.4 * step, box[3 - axis] += 1.4 * step;
      return { axis, box, strokes: r.map(({ s }) => s) };
    }));
  }
  if (!rows.length) return null;
  const frames = strokes.filter(({ points }) => points.length === 5 && dist(points[0], points[4]) <= 0.5 && points.every((p, i, all) => !i || axisOf(all[i - 1], p) !== null))
    .map((stroke) => ({ stroke, box: boxOf(stroke.points) }));
  const within = (a, b) => a.box[0] > b.box[0] + 4 && a.box[1] > b.box[1] + 4 && a.box[2] < b.box[2] - 4 && a.box[3] < b.box[3] - 4;
  for (const outer of frames) for (const inner of frames) if (within(inner, outer) && rows.length === 2 && rows[0].axis === rows[1].axis) {
    // Each coil crosses the limb between the two rectangles, on opposite sides.
    const k = rows[0].axis, [a, b] = [...rows].sort((p, q) => p.box[k] - q.box[k]);
    const on = (coil, from, to) => coil.box[k] <= from + 1.5 && coil.box[k + 2] >= to - 1.5 && coil.box[k] >= from - 12 && coil.box[k + 2] <= to + 12 &&
      coil.box[1 - k] >= outer.box[1 - k] && coil.box[3 - k] <= outer.box[3 - k];
    if (on(a, outer.box[k], inner.box[k]) && on(b, inner.box[k + 2], outer.box[k + 2])) return { core: outer, window: inner, coils: [a, b], rows };
  }
  return { rows };
}

const METERS = { A: "ammeter", mA: "ammeter", V: "voltmeter", mV: "voltmeter", M: "motor" };
const RATED = [[/\bturns\b/i, ["coil"]], [/Ω/, ["resistor", "variable_resistor", "thermistor", "ldr", "heater", "lamp"]],
  [/\d\s*m?A\b/, ["arrow", "ammeter", "fuse"]], [/\d\s*k?V\b/, ["cell", "battery", "power_supply", "voltmeter", "lamp", "span"]]];

// block: a figure that is neither a chart nor a flow graph; owned: the labels
// it owns; text: their printed text; paths: the page's vector paths; images:
// its raster images; others: the page's text blocks the figure does not own.
export function circuit(block, page, owned, text, paths, excluded, images = [], others = []) {
  const [bx0, by0, bx1, by1] = block.box, around = [bx0 - 3, by0 - 3, bx1 + 3, by1 + 3];
  const got = primitives(paths, excluded, around);
  if (got.boxes.length + got.rings.length + got.units.length < 1 || !got.strokes.length) return null;
  const printed = (b) => String(text.get(b) ?? "").trim();
  const labels = owned.filter((b) => b.box && printed(b)).map((b) => ({ block: b, text: printed(b), box: b.box }));
  const loose = others.filter((b) => b.box && !b.owner && printed(b) && printed(b).length <= 3 && boxBox(b.box, around) === 0)
    .map((b) => ({ block: b, text: printed(b), box: b.box }));
  // Coils are read only on a transformer's core.
  const wound = transformer(got.strokes);
  if (wound && !wound.core) return null;
  const odd = [...got.odd], reasons = new Set(), parts = [], links = [], usedLabel = new Set(), used = new Set();
  const headAt = (p, reach = 3) => got.heads.find((h) => !used.has(h) && Math.min(dist(h.base, p), dist(h.tip, p)) <= reach);

  if (wound) {
    const { core, window, coils } = wound;
    for (const s of [core.stroke, window.stroke, ...coils.flatMap((coil) => coil.strokes)]) used.add(s);
    for (const s of got.strokes) if (coils.some(({ box }) => s.points.every((p) => pointBox(p, box) <= 0.8))) used.add(s);
    parts.push({ type: "transformer", body: core.box, bodies: coils.map(({ box }) => box), box: core.box, window: window.box,
      coils: coils.map(({ axis, box, strokes }, i) => ({ type: "coil", key: "coil:" + (i + 1), axis, box, lines: strokes.length })) });
  }

  // Thin strokes beside heavier wires lead from a label to what it names.
  // The usual weight is that of most of the length drawn.
  const drawnAt = new Map();
  for (const { width, points } of got.strokes.filter((s) => !used.has(s)))
    drawnAt.set(width, (drawnAt.get(width) ?? 0) + points.reduce((sum, p, i) => sum + (i ? dist(points[i - 1], p) : 0), 0));
  const usual = [...drawnAt].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 1;
  const leaders = got.strokes.filter((s) => !used.has(s) && s.width <= 0.6 * usual && s.points.length === 2).map((s) => {
    const [near] = labels.flatMap((l) => s.points.map((p, k) => ({ l, tip: s.points[1 - k], d: pointBox(p, l.box) }))).sort((a, b) => a.d - b.d);
    return near?.d <= 8 && { s, label: near.l, tip: near.tip };
  }).filter(Boolean);
  for (const { s } of leaders) used.add(s);

  // 3. Symbols. Each has a body, which hides the wire under it, and its
  // terminal points, or for a ring any two places on it.
  for (const cell of cells(got.strokes.filter((s) => !used.has(s)))) {
    for (const stroke of cell.strokes) used.add(stroke);
    const box = boxOf([cell.plus, cell.minus]);
    box[1 - cell.axis] -= 4, box[3 - cell.axis] += 4;
    const drawn = [...box];
    drawn[1 - cell.axis] -= cell.half - 4, drawn[3 - cell.axis] += cell.half - 4;
    parts.push({ type: cell.type, body: box, box: drawn, ends: { "+": cell.plus, "-": cell.minus }, ...(cell.type === "battery" && cell.count ? { cells: cell.count } : {}) });
  }
  const oblique = got.strokes.filter((s) => !used.has(s) && !s.bent && s.points.length <= 3 && s.points.some((p, i, all) => i && axisOf(all[i - 1], p) === null));
  // A ring with a letter is a meter or motor; a cross corner to corner, a lamp.
  for (const ring of got.rings) {
    const inner = [...labels, ...loose].find((l) => dist(centre(l.box), ring.c) <= 0.45 * ring.r + 1);
    const cross = oblique.filter((s) => s.points.length === 2 && !used.has(s) && dist(mid(...s.points), ring.c) <= 1.5 && dist(...s.points) >= 1.5 * ring.r);
    const part = { type: "unknown", body: ring.box, box: ring.box, ring };
    if (inner && Object.hasOwn(METERS, inner.text)) {
      part.type = METERS[inner.text];
      part.symbol = inner;
      usedLabel.add(inner);
      const wave = part.type === "motor" && got.tildes.find((s) => pointBox(s.c, ring.box) === 0);
      if (wave) { used.add(wave); part.kind = "ac"; }
      // The straight or stepped line under a motor's letter.
      const under = part.type === "motor" && got.strokes.find((s) => !used.has(s) && s.points.every((p) => dist(p, ring.c) < ring.r && p[1] > ring.c[1]));
      if (under) { used.add(under); part.under = under.points; }
    } else if (!inner && cross.length === 2) {
      part.type = "lamp";
      cross.forEach((s) => used.add(s));
    } else reasons.add("unknown_symbol");
    parts.push(part);
  }
  // Short arrows (light): an oblique stroke of 6 to 16 points with a head.
  const rays = oblique.filter((s) => s.points.length === 2 && !used.has(s) && dist(...s.points) <= 16)
    .map((s) => ({ s, head: headAt(s.points[1]) ?? headAt(s.points[0]) })).filter(({ head }) => head);
  const lit = (c) => rays.filter(({ s, head }) => !used.has(s) && dist(head.tip, c) <= 40)
    .map((ray) => ({ ...ray, toward: (c[0] - ray.head.tip[0]) * ray.head.way[0] + (c[1] - ray.head.tip[1]) * ray.head.way[1] > 0 }));
  // Four or so equal boxes side by side are a heater.
  const units = [...got.units].sort((a, b) => a.box[0] - b.box[0] || a.box[1] - b.box[1]);
  while (units.length) {
    const run = [units.shift()];
    for (let next; (next = units.findIndex((u) => [0, 1].some((k) => Math.abs(u.box[k] - run.at(-1).box[k + 2]) <= 0.6 && Math.abs(u.box[1 - k] - run[0].box[1 - k]) <= 0.6))) >= 0;)
      run.push(...units.splice(next, 1));
    const box = boxOf(run.flatMap(({ box: b }) => [[b[0], b[1]], [b[2], b[3]]]));
    if (run.length < 3) odd.push(box);
    else got.boxes.push({ seq: run[0].seq, box, axis: box[2] - box[0] > box[3] - box[1] ? 0 : 1, heater: true });
  }
  const covered = (seq, box) => got.covers.some((c) => c.seq > seq && pointBox(centre(box), c.box) === 0 && c.box[2] - c.box[0] > 4 && c.box[3] - c.box[1] > 4);
  for (const drawn of got.boxes) {
    const { box, axis } = drawn;
    // Or one box ruled across at even steps.
    const rules = got.strokes.filter((s) => !used.has(s) && s.points.length === 2 && axisOf(...s.points) === 1 - axis &&
      s.points.every((p) => pointBox(p, box) <= 0.6) && dist(...s.points) >= 0.8 * (box[3 - axis] - box[1 - axis]));
    const steps = [box[axis], ...rules.map((s) => s.points[0][axis]).sort((p, q) => p - q), box[2 + axis]].map((v, i, all) => (i ? v - all[i - 1] : 0)).slice(1);
    const heater = drawn.heater || (rules.length >= 2 && Math.max(...steps) - Math.min(...steps) <= 1.5);
    if (heater) rules.forEach((s) => used.add(s));
    const c = centre(box), end = (k) => axis ? [c[0], box[k ? 3 : 1]] : [box[k ? 2 : 0], c[1]];
    const part = { type: heater ? "heater" : "resistor", body: box, box, axis, ends: { a: end(0), b: end(1) } };
    if (!heater) {
      // A stroke across the box: with an arrowhead, variable; with a foot, a
      // thermistor.
      const across = oblique.filter((s) => !used.has(s) && dist(s.points[0], s.points.at(-1)) >= 0.5 * (box[2 + axis] - box[axis]) &&
        s.points.some((p, i, all) => i && axisOf(all[i - 1], p) === null && segDist(c, all[i - 1], p) <= 5) &&
        [s.points[0], s.points.at(-1)].every((p) => pointBox(p, box) > 0.5));
      const through = got.strokes.some((s) => !used.has(s) && !covered(s.seq, box) && s.points.some((p, i, all) => {
        const a = all[i - 1];
        return i && axisOf(a, p) === axis && Math.abs(p[1 - axis] - c[1 - axis]) <= 1.5 &&
          Math.min(a[axis], p[axis]) <= box[axis] + 1 && Math.max(a[axis], p[axis]) >= box[2 + axis] - 1;
      }));
      if (across.length === 1) {
        const [s] = across, tip = headAt(s.points.at(-1)) ?? headAt(s.points[0]);
        used.add(s);
        if (tip) used.add(tip);
        // As printed: a variable resistor's arrow from tail to tip, a thermistor's stroke with its foot.
        const [p, q] = [s.points[0], s.points.at(-1)];
        part.mark = !tip ? s.points : dist(p, tip.tip) > dist(q, tip.tip) ? [p, tip.tip] : [q, tip.tip];
        if (tip && s.points.length === 2) part.type = "variable_resistor";
        else if (!tip && s.points.length === 3) part.type = "thermistor";
        else { part.type = "unknown"; reasons.add("unknown_symbol"); }
      } else if (across.length) { part.type = "unknown"; reasons.add("unknown_symbol"); }
      else if (through) part.type = "fuse";
      // An arrow square to a long side is a sliding contact.
      const slider = got.heads.find((h) => !used.has(h) && Math.abs(h.way[1 - axis]) > 0.95 && pointBox(h.tip, box) <= 2.5 &&
        h.tip[axis] > box[axis] + 2 && h.tip[axis] < box[2 + axis] - 2 && Math.sign(c[1 - axis] - h.tip[1 - axis]) === Math.sign(h.way[1 - axis]));
      if (slider && part.type === "resistor") {
        used.add(slider);
        part.type = "potentiometer";
        part.ends.slider = slider.base;
      }
    }
    parts.push(part);
  }
  // So does a stroke twice as heavy as the wires.
  for (const s of got.strokes) if (!used.has(s) && s.width >= 1.8 * usual && s.points.length === 2 && axisOf(...s.points) !== null && dist(...s.points) >= 30) {
    used.add(s);
    const axis = axisOf(...s.points), box = boxOf(s.points);
    box[1 - axis] -= s.width / 2, box[3 - axis] += s.width / 2;
    got.bars.push({ seq: s.seq, box, axis });
  }
  const bars = got.bars.filter(({ box }, i) => !got.bars.slice(0, i).some((o) => boxBox(o.box, box) === 0));
  if (bars.length > 2) odd.push(...bars.splice(0).map(({ box }) => box));
  for (const { box, axis } of bars) {
    const c = centre(box);
    parts.push({ type: "resistance_wire", body: box, box, ends: axis ? { a: [c[0], box[1]], b: [c[0], box[3]] } : { a: [box[0], c[1]], b: [box[2], c[1]] } });
  }
  // A triangle on the wire against a bar is a diode.
  for (const t of got.triangles) {
    const bar = got.strokes.find((s) => !used.has(s) && s.points.length === 2 && dist(...s.points) >= 8 && dist(...s.points) <= Math.max(24, 1.4 * t.width) &&
      dist(mid(...s.points), t.tip) <= 1.5 && Math.abs((s.points[1][0] - s.points[0][0]) * t.way[0] + (s.points[1][1] - s.points[0][1]) * t.way[1]) <= 1);
    if (!bar) { odd.push(t.box); continue; }
    used.add(bar);
    parts.push({ type: "diode", body: t.box, box: t.box, ends: { anode: t.base, cathode: t.tip }, triangle: t });
  }
  // Two light arrows belong to the nearest box they point at, or diode they
  // leave.
  for (const part of parts.filter((p) => p.type === "resistor" || p.type === "diode")) {
    const mine = lit(centre(part.box)).filter(({ s, toward }) => toward === (part.type === "resistor") &&
      parts.filter((p) => ["resistor", "ldr", "diode", "led"].includes(p.type) || p === part)
        .every((p) => p === part || boxBox(boxOf(s.points), part.box) <= boxBox(boxOf(s.points), p.box)) &&
      boxBox(boxOf(s.points), part.box) <= 20);
    if (mine.length !== 2) continue;
    part.type = part.type === "resistor" ? "ldr" : "led";
    for (const { s, head } of mine) used.add(s).add(head);
    part.light = mine.map(({ s, head }) => [[...s.points].sort((a, b) => dist(b, head.tip) - dist(a, head.tip))[0], head.tip]);
  }

  // Light arrows that leave a resistor: no real component, but a symbol papers
  // offer as a wrong answer.
  for (const part of parts.filter((p) => p.type === "resistor")) {
    const mine = lit(centre(part.box)).filter(({ s, toward }) => !toward && boxBox(boxOf(s.points), part.box) <= 20 &&
      parts.every((p) => p === part || boxBox(boxOf(s.points), part.box) <= boxBox(boxOf(s.points), p.box)));
    if (mine.length !== 2) continue;
    part.type = "light_emitting_resistor";
    for (const { s, head } of mine) used.add(s).add(head);
    part.light = mine.map(({ s, head }) => [[...s.points].sort((a, b) => dist(b, head.tip) - dist(a, head.tip))[0], head.tip]);
  }
  // A lead that bends to an arrowhead on a resistance wire is a sliding contact.
  for (const s of got.strokes.filter((one) => one.bent && !used.has(one))) {
    used.add(s);
    const found = [s.points, [...s.points].reverse()].map((points) => ({ points, head: got.heads.find((h) => !used.has(h) && dist(h.base, points.at(-1)) <= 4) }))
      .find(({ head }) => head && parts.some((p) => p.type === "resistance_wire" && pointBox(head.tip, p.box) <= 2));
    if (!found) { odd.push(boxOf(s.points)); continue; }
    const { points, head } = found, bend = points.findIndex((p, i) => i && axisOf(points[i - 1], p) === null) - 1;
    used.add(head);
    if (bend > 0) got.strokes.push({ seq: s.seq, width: s.width, points: points.slice(0, bend + 1) });
    const flex = [...points.slice(Math.max(0, bend)), head.tip];
    parts.push({ type: "sliding_contact", box: boxOf(flex), bodies: [], ends: { a: flex[0] }, flex });
  }

  // 4. Wires: the straight strokes left, less what symbols and white paint hide.
  const runs = [], arms = [];
  for (const { seq, points } of got.strokes.filter((s) => !used.has(s))) {
    // The stub of an arrow's line under its head.
    if (points.length === 2 && dist(...points) <= 2 && got.heads.some((h) => used.has(h) && pointBox(mid(...points), boxOf(h.points)) <= 1.5)) continue;
    // A mark inside a symbol that did not make the symbol is not read.
    if (parts.some(({ type, body, bodies }) => type !== "fuse" && !bodies && points.every((p) => pointBox(p, body) <= 0.6)) &&
      !got.covers.some((c) => c.seq > seq && points.every((p) => pointBox(p, c.box) === 0))) { odd.push(boxOf(points)); continue; }
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i], axis = axisOf(a, b);
      if (axis === null) { arms.push({ a, b, length: dist(a, b) }); continue; }
      const [lo, hi] = [a[axis], b[axis]].sort((p, q) => p - q), at = (a[1 - axis] + b[1 - axis]) / 2;
      const hidden = [...got.covers.filter((c) => c.seq > seq).map((c) => c.box), ...parts.flatMap((p) => p.bodies ?? [p.body])]
        .filter((box) => at >= box[1 - axis] - 0.8 && at <= box[3 - axis] + 0.8 && box[2 + axis] - box[axis] > 2)
        .map((box) => [box[axis], box[2 + axis]]).sort((p, q) => p[0] - q[0]);
      let from = lo;
      const put = (p, q) => {
        if (q - p <= 0.4) return;
        const ends = [p, q].map((v) => (axis ? [at, v] : [v, at]));
        runs.push({ axis, at, ends, id: runs.length });
      };
      for (const [p, q] of hidden) {
        if (p > from) put(from, Math.min(p, hi));
        from = Math.max(from, q);
        if (from >= hi) break;
      }
      if (from < hi) put(from, hi);
    }
  }
  // A line with a head at each end marks a potential difference, not a wire.
  const spans = [];
  for (const run of [...runs]) {
    const heads = run.ends.map((p) => headAt(p, 3.5));
    if (!heads[0] || !heads[1] || heads[0] === heads[1] || heads.some((h, k) => dist(h.tip, run.ends[k]) < dist(h.base, run.ends[k]))) continue;
    heads.forEach((h) => used.add(h));
    runs.splice(runs.indexOf(run), 1);
    spans.push({ type: "span", box: boxOf(heads.map((h) => h.tip)), tips: heads.map((h) => h.tip) });
  }

  // 5. Nets: wires that meet end to end, end to side, or at a printed dot.
  // Wires that cross without a dot do not join.
  const parent = [], add = () => parent.push(parent.length) - 1;
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const join = (i, j) => { parent[find(i)] = find(j); };
  runs.forEach(add);
  const reach = (p, run) => segDist(p, ...run.ends);
  for (const a of runs) for (const b of runs) if (a.id < b.id &&
    (a.ends.some((p) => reach(p, b) <= TOUCH) || b.ends.some((p) => reach(p, a) <= TOUCH))) join(a.id, b.id);
  for (const dot of got.dots) {
    const at = runs.filter((run) => reach(dot.c, run) <= TOUCH || run.ends.some((p) => dist(p, dot.c) <= dot.r + 0.5));
    dot.run = at[0];
    if (!at.length) odd.push(dot.box);
    at.slice(1).forEach((run) => join(at[0].id, run.id));
  }
  const pins = []; // { part, name, p, node }
  const pin = (part, name, p, near = TOUCH) => {
    const node = add(), at = runs.filter((run) => reach(p, run) <= near), other = pins.filter((q) => q.part !== part && dist(q.p, p) <= near);
    at.forEach((run) => join(run.id, node));
    other.forEach((q) => join(q.node, node));
    pins.push({ part, name, p, node, near, met: at.length + other.length > 0 });
    other.forEach((q) => { q.met = true; });
  };
  for (const part of parts) {
    // A coil's wires arrive at two places on it.
    if (part.coils) {
      part.coils.forEach(({ box }, i) => {
        const places = [];
        for (const run of runs) for (const p of run.ends) if (pointBox(p, box) <= 1 && !places.some((q) => dist(p, q) <= 3)) places.push(p);
        if (places.length !== 2) reasons.add("unconnected_component");
        places.sort((p, q) => p[1] - q[1] || p[0] - q[0]).slice(0, 2).forEach((p, k) => pin(part, i + 1 + (k ? "b" : "a"), p));
      });
      continue;
    }
    if (part.ends) { for (const [name, p] of Object.entries(part.ends)) pin(part, name, p); continue; }
    // A ring's wires arrive at two places on it.
    const places = [];
    for (const run of runs) for (const p of run.ends)
      if (Math.abs(dist(p, part.ring.c) - part.ring.r) <= TOUCH && !places.some((q) => dist(p, q) <= 3)) places.push(p);
    if (places.length !== 2) reasons.add("unconnected_component");
    places.sort((p, q) => p[0] - q[0] || p[1] - q[1]).slice(0, 2).forEach((p, k) => pin(part, k ? "b" : "a", p));
  }
  // Printed terminals: a pair marked + and −, ~, or with a voltage is a supply.
  const all = [...labels, ...loose], sign = { "+": "+", "–": "-", "−": "-", "-": "-" };
  const terminals = [...got.terminals,
    // A dot where one wire stops marks a point to connect to.
    ...got.dots.filter((d) => d.run && runs.filter((run) => reach(d.c, run) <= d.r + 0.5).length === 1 && d.run.ends.some((p) => dist(p, d.c) <= d.r + 0.5) &&
      !pins.some((q) => dist(q.p, d.c) <= d.r + q.near))].map((t) => ({ ...t }));
  for (const t of terminals) {
    if (t.paired) continue;
    const other = terminals.filter((o) => o !== t && !o.paired && axisOf(o.c, t.c) !== null && dist(o.c, t.c) >= 10 && (dist(o.c, t.c) <= 45 || (dist(o.c, t.c) <= 70 && all.some((l) => /\d\s*k?V\b/.test(l.text) && pointBox(mid(o.c, t.c), l.box) <= 4))) &&
      !runs.some((run) => run.ends.every((p) => segDist(p, o.c, t.c) <= 1)))
      .sort((a, b) => dist(a.c, t.c) - dist(b.c, t.c))[0];
    if (!other) continue;
    const box = boxOf([[t.box[0], t.box[1]], [t.box[2], t.box[3]], [other.box[0], other.box[1]], [other.box[2], other.box[3]]]);
    const wave = got.tildes.find((s) => !used.has(s) && boxBox(s.box, box) <= 4);
    const signs = [t, other].map((o) => all.filter((l) => !usedLabel.has(l) && Object.hasOwn(sign, l.text) && boxBox(l.box, o.box) <= 12)
      .sort((a, b) => dist(centre(a.box), o.c) - dist(centre(b.box), o.c))[0]);
    const both = all.find((l) => /^\+\s*[–−-]$/.test(l.text) && boxBox(l.box, box) <= 12);
    const polar = signs[0] !== signs[1] && (!signs[0] || !signs[1] || sign[signs[0].text] !== sign[signs[1].text]);
    const volts = all.some((l) => /\d\s*k?V\b|supply/i.test(l.text) && boxBox(l.box, box) <= 18);
    if (!wave && !polar && !both && !volts) continue;
    const names = polar ? signs.map((l, k) => (l ? sign[l.text] : sign[signs[1 - k].text] === "+" ? "-" : "+")) : both && t.c[0] !== other.c[0] ? (t.c[0] < other.c[0] ? ["+", "-"] : ["-", "+"]) : ["a", "b"];
    const printedAc = all.some((l) => /\ba\.?\s?c\b/i.test(l.text) && /V/.test(l.text) && boxBox(l.box, box) <= 4);
    const part = { type: "power_supply", kind: wave || printedAc ? "ac" : polar || both ? "dc" : undefined, box, signs: polar ? signs.filter(Boolean) : both ? [both] : [] };
    if (wave) used.add(wave);
    part.signs.forEach((l) => usedLabel.add(l));
    t.paired = other.paired = true;
    parts.push(part);
    pin(part, names[0], t.c, t.r + TOUCH), pin(part, names[1], other.c, other.r + TOUCH);
  }
  for (const t of terminals) if (!t.paired) {
    const part = { type: "terminal", box: t.box };
    parts.push(part);
    pin(part, "a", t.c, t.r + TOUCH);
  }
  for (const wave of got.tildes) if (!used.has(wave)) odd.push(wave.box);

  // 6. Switches: an arm leaving one wire's end towards, but not reaching, the
  // end of the next wire in line.
  const met = (p, except = () => false) => runs.some((run) => !except(run) && reach(p, run) <= TOUCH) || pins.some((q) => dist(q.p, p) <= q.near) || got.dots.some((d) => d.run && dist(p, d.c) <= d.r + 0.5);
  for (const arm of arms) {
    let found = null;
    if (arm.length >= 12 && arm.length <= 36) for (const [p, q] of [[arm.a, arm.b], [arm.b, arm.a]]) {
      if (found || !runs.some((run) => run.ends.some((e) => dist(e, p) <= TOUCH)) || met(q)) continue;
      found = runs.flatMap((run) => run.ends.map((e) => ({ run, e }))).filter(({ run, e }) => {
        const d = dist(e, p), cos = ((e[0] - p[0]) * (q[0] - p[0]) + (e[1] - p[1]) * (q[1] - p[1])) / (d * arm.length);
        return d >= 0.7 * arm.length && d <= 1.4 * arm.length && axisOf(e, p) !== null && cos <= 0.99 && cos >= 0.6 && run.axis === axisOf(e, p) &&
          !met(e, (o) => o.axis === run.axis && o.ends.every((x) => (x[run.axis] - e[run.axis]) * (p[run.axis] - e[run.axis]) <= d));
      }).map(({ e }) => ({ p, e, q })).sort((a, b) => dist(a.e, a.p) - dist(b.e, b.p))[0] ?? null;
    }
    if (!found) { odd.push(boxOf([arm.a, arm.b])); continue; }
    const part = { type: "switch", state: "open", box: boxOf([found.p, found.e, found.q]), arm: [found.p, found.q] };
    parts.push(part);
    pin(part, "a", found.p), pin(part, "b", found.e);
  }

  // 7. Arrows on a wire show a current.
  const arrows = [];
  for (const head of got.heads) {
    if (used.has(head)) continue;
    if (runs.some((run) => reach(mid(head.tip, head.base), run) <= TOUCH && Math.abs(head.way[run.axis]) > 0.95))
      used.add(head), arrows.push({ type: "arrow", box: boxOf(head.points), at: head.tip, way: head.way });
    else odd.push(boxOf(head.points));
  }
  const tips = got.heads.filter((head) => used.has(head) && head.points.length === 3);

  // Is it a circuit? Two symbols in the wiring, most of them wired at both
  // ends, and little ink beside them.
  const symbols = parts.filter((part) => !["terminal", "unknown", "resistance_wire", "sliding_contact"].includes(part.type));
  const wired = symbols.filter((part) => pins.filter((q) => q.part === part && q.met).length >= (part.coils ? 4 : 2));
  if (wired.length < 2 || wired.length < 0.6 * symbols.length || odd.length > symbols.length + 1) return null;

  if (pins.some((q) => !q.met)) reasons.add("unconnected_component");
  // Both ends on one net: a wire was drawn or read past the symbol.
  if (symbols.some((part) => { const mine = pins.filter((q) => q.part === part); return (part.coils || mine.length === 2) && mine.some((q, i) => i % 2 && find(q.node) === find(mine[i - 1].node)); })) reasons.add("shorted_component");
  if (odd.length) reasons.add("unread_mark");
  if (got.outside) reasons.add("outside_ink");
  if (images.some((image) => image.bbox && boxBox(image.bbox, block.box) === 0)) reasons.add("picture");
  // A wire that stops. With nothing beyond it, it is the end of a part circuit;
  // facing another wire's end across a blank, the paper leaves a gap to fill.
  // Symbols each on their own short wires are shown to choose from, not joined.
  const apart = symbols.length >= 3 && !pins.some((q) => pins.some((o) => o.part !== q.part && find(o.node) === find(q.node)));
  const open = [], gaps = [], stops = (apart ? [] : runs).flatMap((run) => run.ends.map((p, k) => ({ run, p, way: Math.sign(p[run.axis] - run.ends[1 - k][run.axis]) })))
    .filter(({ run, p }) => !met(p, (o) => o === run));
  const ahead = ({ run, p, way }) => {
    const far = [...p];
    far[run.axis] += way * 1e4;
    const strip = boxOf([p, far]);
    strip[1 - run.axis] -= 1.5, strip[3 - run.axis] += 1.5;
    return [...runs.filter((o) => o !== run).map((o) => ({ stop: o, box: boxOf(o.ends) })), ...parts.map(({ box }) => ({ box }))]
      .filter(({ box }) => boxBox(box, strip) === 0)
      .map((hit) => ({ ...hit, d: way > 0 ? hit.box[run.axis] - p[run.axis] : p[run.axis] - hit.box[run.axis + 2] })).sort((a, b) => a.d - b.d)[0];
  };
  // How many parts hang together with a wire: a sheet of separate symbols has
  // blanks between them, not gaps in a circuit.
  const joined = (node) => {
    const within = new Set([find(node)]), found = new Set();
    // A set visits what is added to it while it is walked.
    for (const at of within) for (const { part } of pins.filter((q) => find(q.node) === at))
      if (!found.has(part)) { found.add(part); for (const q of pins) if (q.part === part) within.add(find(q.node)); }
    return found.size;
  };
  for (const stop of stops) {
    const hit = ahead(stop);
    if (!hit) { open.push({ type: "open", box: [...stop.p, ...stop.p], node: stop.run.id }); continue; }
    const other = stops.find((o) => o.run === hit.stop && o.run.axis === stop.run.axis && o.way === -stop.way && Math.abs(Math.abs(o.p[o.run.axis] - stop.p[o.run.axis]) - hit.d) <= 0.5);
    if (!other || hit.d < 8 || ahead(other)?.stop !== stop.run || Math.max(joined(stop.run.id), joined(other.run.id)) < 2) { reasons.add("loose_wire"); continue; }
    if (stop.way > 0) gaps.push({ type: "gap", box: boxOf([stop.p, other.p]), ends: [stop.p, other.p], nodes: [stop.run.id, other.run.id] });
  }

  // 8. Labels: a rating goes to the nearest symbol that can have it, a name to
  // the nearest of anything; two equally near leave it unread.
  parts.forEach((part, i) => { part.key = "component:" + (i + 1); });
  arrows.forEach((arrow, i) => { arrow.key = "arrow:" + (i + 1); });
  spans.forEach((span, i) => { span.key = "span:" + (i + 1); });
  gaps.forEach((gap, i) => { gap.key = "gap:" + (i + 1); });
  const coils = parts.flatMap((part) => part.coils ?? []);
  const netOf = new Map(), net = (i) => {
    const root = find(i);
    if (!netOf.has(root)) netOf.set(root, "net:" + (netOf.size + 1));
    return netOf.get(root);
  };
  for (const part of parts) {
    if (part.symbol) links.push({ role: "symbol", key: part.key, block: part.symbol.block });
    for (const l of part.signs ?? []) links.push({ role: "polarity", key: part.key, block: l.block });
  }
  const spots = [...open.map((o) => ({ ...o, key: net(o.node) })), ...got.dots.filter((d) => !parts.some((p) => p.type === "terminal" && dist(centre(p.box), d.c) <= 0.1)).map((d) => ({ type: "junction", box: d.box,
    key: d.run && net(d.run.id) })),
    ...runs.map((run) => ({ type: "wire", box: boxOf(run.ends), key: net(run.id), away: 3 }))];
  for (const { label, tip, s } of leaders) {
    const [near] = usedLabel.has(label) ? [] : [...coils, ...parts, ...arrows, ...runs.map((run) => ({ box: boxOf(run.ends), key: net(run.id), away: 1 }))]
      .map((t) => ({ t, d: pointBox(tip, t.box) + (t.away ?? 0) })).sort((a, b) => a.d - b.d);
    if (!(near?.d <= 5)) { odd.push(boxOf(s.points)); reasons.add("unread_mark"); continue; }
    usedLabel.add(label);
    links.push({ role: "label", key: near.t.key, block: label.block });
  }
  const far = [];
  for (const label of labels) {
    if (usedLabel.has(label)) continue;
    // The figure's own title, and a note on all of it.
    if (/^(?:circuit\s+[A-Z\d]{1,2}|fig(?:ure|\.)?\s*\d[\d.]*)$/i.test(label.text)) { links.push({ role: "title", key: "", block: label.block }); continue; }
    if (/^\(?not to scale\)?$/i.test(label.text)) { links.push({ role: "note", key: "", block: label.block }); continue; }
    if (/^(circuit|fig)/i.test(label.text)) { reasons.add("unlinked_label"); continue; }
    const kinds = RATED.find(([rated]) => rated.test(label.text))?.[1];
    const near = [...coils, ...parts, ...arrows, ...spans, ...gaps, ...(kinds ? [] : spots)].filter((t) => t.key && (!kinds || kinds.includes(t.type)))
      .map((t) => ({ t, d: boxBox(label.box, t.box) + (t.away ?? 0) })).filter(({ d }) => d <= 18).sort((a, b) => a.d - b.d);
    if (!near.length && !kinds) { far.push(label); continue; }
    // Of two equally near, the one the label stands straight over or beside.
    const level = ({ t }) => t.box[0] < label.box[2] && label.box[0] < t.box[2] || t.box[1] < label.box[3] && label.box[1] < t.box[3];
    const tied = near.filter(({ d }) => d - near[0]?.d < 1), square = tied.filter(level);
    if (square.length === 1 && tied.length > 1) near.splice(0, near.length, square[0]);
    if (!near.length || (near[1] && near[1].t.key !== near[0].t.key && near[1].d - near[0].d < 1)) { reasons.add("unlinked_label"); continue; }
    links.push({ role: kinds ? "value" : "label", key: near[0].t.key, block: label.block });
  }
  // A line of a longer name, above or below the line that reached its symbol.
  while (far.length) {
    const found = far.flatMap((label) => links.filter((l) => l.role === "label" && !/^\S?$/.test(printed(l.block)) &&
      boxBox(l.block.box, label.box) <= 4 && Math.min(l.block.box[2], label.box[2]) > Math.max(l.block.box[0], label.box[0])).map((l) => ({ label, key: l.key })))[0];
    if (!found) { reasons.add("unlinked_label"); break; }
    links.push({ role: "label", key: found.key, block: found.label.block });
    far.splice(far.indexOf(found.label), 1);
  }

  // A label nothing claimed stays with the circuit as a whole.
  for (const { block: b } of labels) if (!links.some((l) => l.block === b)) links.push({ role: "label", key: "", block: b });

  const nets = parts.map((part) => Object.fromEntries(pins.filter((q) => q.part === part).map((q) => [q.name, net(q.node)])));
  const value = {
    ...(apart ? { arrangement: "separate" } : {}),
    components: parts.map((part, i) => ({ key: part.key, type: part.type, ...(part.type === "light_emitting_resistor" ? { nonstandard: true } : {}), ...(part.kind ? { supply: part.kind } : {}),
      ...(part.cells ? { cells: part.cells } : {}), ...(part.coils ? { coils: part.coils.map((coil) => coil.key) } : {}), ...(part.state ? { state: part.state } : {}), terminals: nets[i] })),
    ...(open.length ? { open: [...new Set(open.map((o) => net(o.node)))] } : {}),
    ...(arrows.length ? { arrows: arrows.map((a) => ({ key: a.key, net: net(runs.find((run) => reach(mid(a.at, centre(a.box)), run) <= 3).id) })) } : {}),
    ...(spans.length ? { spans: spans.map((s) => ({ key: s.key, between: s.tips.map((tip) => {
      const to = pins.map((q) => ({ q, d: dist(q.part.flex?.at(-1) ?? q.p, tip) })).sort((a, b) => a.d - b.d)[0];
      return to?.d <= 12 ? net(to.q.node) : null;
    }) })) } : {}),
    ...(gaps.length ? { gaps: gaps.map((gap) => ({ key: gap.key, between: gap.nodes.map(net) })) } : {}),
    ...(reasons.size ? { unrepresented: [{ key: "circuit", reasons: [...reasons] }] } : {}),
    layout: {
      page,
      box: block.box.map(r1),
      components: Object.fromEntries(parts.map((part) => [part.key, { box: part.box.map(r1),
        pins: Object.fromEntries(pins.filter((q) => q.part === part).map((q) => [q.name, point(q.p)])),
        ...(part.under ? { under: part.under.map(point) } : {}), ...(part.flex ? { flex: part.flex.map(point) } : {}),
        ...(part.arm ? { arm: part.arm.map(point) } : {}), ...(part.mark ? { mark: part.mark.map(point) } : {}),
        ...(part.coils ? { window: part.window.map(r1), coils: part.coils.map(({ axis, box, lines }) => ({ axis, box: box.map(r1), lines })) } : {}),
        ...(part.light ? { light: part.light.map((ray) => ray.map(point)) } : {}) }])),
      wires: runs.map((run) => ({ net: net(run.id), points: run.ends.map(point) })),
      junctions: got.dots.map((d) => point(d.c)),
      // The printed heads, tip in the middle: solid, or open (two strokes).
      ...(tips.length ? { tips: tips.map((h) => ({ points: [...h.points.filter((p) => p !== h.tip).slice(0, 1), h.tip, ...h.points.filter((p) => p !== h.tip).slice(1)].map(point), ...(h.open ? { open: true } : {}) })) } : {}),
      ...(leaders.length ? { leaders: leaders.map(({ s }) => s.points.map(point)) } : {}),
      ...(arrows.length ? { arrows: Object.fromEntries(arrows.map((a) => [a.key, { at: point(a.at), way: a.way.map((v) => Math.round(v)) }])) } : {}),
      ...(gaps.length ? { gaps: Object.fromEntries(gaps.map((gap) => [gap.key, gap.ends.map(point)])) } : {}),
      ...(spans.length ? { spans: Object.fromEntries(spans.map((s) => [s.key, s.tips.map(point)])) } : {}),
    },
  };
  return { value, links, completeness: reasons.size ? "partial" : "complete" };
}
