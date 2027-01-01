// Native flow graphs (schema/native-formats.md §5 "Directed graphs"): the nodes
// and arrows of a written figure (flowcharts, food chains and webs, cycles,
// process diagrams), read from its owned labels and its strokes.
// Pure: geometry in, a "flow_graph" value out, or null when the figure is not a
// directed graph. An arrow that cannot be followed from one node to another
// is listed under `unrepresented`, never guessed.
import { boxOf, subpaths, white } from "./drawing-geometry.js";
import { nearby } from "./near.js";

// Points between an end and the ink it meets (outline, stroke, label).
const TOUCH = 2;
const r1 = (value) => Math.round(value * 10) / 10;
const point = (p) => [r1(p[0]), r1(p[1])];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const union = (boxes) => boxes.reduce(([x0, y0, x1, y1], b) => [Math.min(x0, b[0]), Math.min(y0, b[1]), Math.max(x1, b[2]), Math.max(y1, b[3])], [Infinity, Infinity, -Infinity, -Infinity]);
const boxDist = (p, [x0, y0, x1, y1]) => Math.hypot(Math.max(x0 - p[0], 0, p[0] - x1), Math.max(y0 - p[1], 0, p[1] - y1));
function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return dist(p, [a[0] + t * dx, a[1] + t * dy]);
}
const lineDist = (p, points) => { let least = Infinity; for (let i = 1; i < points.length; i++) least = Math.min(least, segDist(p, points[i - 1], points[i])); return least; };
function inside(p, polygon) {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i], [xj, yj] = polygon[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}
// Distance from a box to a polyline: 0 when they meet, otherwise attained at a
// segment end or a box corner.
function boxLineDist(box, points) {
  const [x0, y0, x1, y1] = box, corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if (crossesBox(a, b, box)) return 0;
    best = Math.min(best, boxDist(a, box), boxDist(b, box), ...corners.map((c) => segDist(c, a, b)));
  }
  return best;
}
function crossesBox(a, b, [x0, y0, x1, y1]) {
  let t0 = 0, t1 = 1;
  const d = [b[0] - a[0], b[1] - a[1]];
  for (const [p, q] of [[-d[0], a[0] - x0], [d[0], x1 - a[0]], [-d[1], a[1] - y0], [d[1], y1 - a[1]]]) {
    if (p === 0) { if (q < 0) return false; continue; }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
    if (t0 > t1) return false;
  }
  return true;
}
const scaleOf = ([a, b, c, d]) => Math.sqrt(Math.abs(a * d - b * c)) || 1;
// Consecutive points closer than tolerance as one; a closing repeat dropped.
function vertices(points, tolerance) {
  const out = points.filter((p, i) => i === 0 || dist(p, points[i - 1]) > tolerance);
  if (out.length > 2 && dist(out[0], out.at(-1)) <= tolerance) out.pop();
  return out;
}

// A filled arrowhead: a small straight-sided triangle, or a notched one (four
// points), whose tip lies clearly further from its centre than its other
// corners, at least as long as 0.8 of its base. Tip, base midpoint and
// direction, or null.
function arrowhead(path) {
  if (!["fill", "eoFill", "fillStroke", "eoFillStroke"].includes(path.paint) || white(path) || !path.bbox) return null;
  if (path.segments.some(([op]) => !["M", "L", "Z"].includes(op))) return null;
  const parts = subpaths(path);
  if (parts.length !== 1) return null;
  const points = vertices(parts[0], 0.3), [x0, y0, x1, y1] = path.bbox, size = Math.max(x1 - x0, y1 - y0);
  if (![3, 4].includes(points.length) || size < 3 || size > 14) return null;
  const c = [0, 1].map((k) => points.reduce((sum, p) => sum + p[k], 0) / points.length);
  const d = points.map((p) => dist(p, c)), i = d.indexOf(Math.max(...d));
  if (d.some((value, j) => j !== i && value * 1.15 > d[i])) return null;
  const n = points.length, a = points[(i + n - 1) % n], b = points[(i + 1) % n], tip = points[i];
  const base = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], length = dist(tip, base), width = dist(a, b);
  if (length < 3 || width < 1.5 || length < 0.8 * width) return null;
  return { path, tip, base, length, points, box: path.bbox };
}

// The printed form of a closed outline: rect, diamond, parallelogram,
// rounded (straight top and bottom joined by curves), round, or other.
function outlineForm(path, points) {
  const [x0, y0, x1, y1] = boxOf(points), w = x1 - x0, h = y1 - y0;
  if (path.segments.some(([op]) => op === "C")) {
    const span = (y) => {
      const xs = points.filter((p) => Math.abs(p[1] - y) <= 0.5).map((p) => p[0]);
      return xs.length ? Math.max(...xs) - Math.min(...xs) : 0;
    };
    return span(y0) >= 0.3 * w && span(y1) >= 0.3 * w ? "rounded" : "round";
  }
  // Corners: no near-duplicates, no points along a straight side.
  let corners = vertices(points, 0.6);
  corners = corners.filter((p, i) => {
    const a = corners[(i + corners.length - 1) % corners.length], b = corners[(i + 1) % corners.length];
    return Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) > 0.6 * dist(a, b);
  });
  if (corners.length !== 4) return "other";
  const near = (v, t) => Math.abs(v - t) <= 0.8;
  if (corners.every(([x, y]) => (near(x, x0) || near(x, x1)) && (near(y, y0) || near(y, y1)))) return "rect";
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, mid = (v, t) => Math.abs(v - t) <= Math.max(1.5, 0.04 * (w + h));
  if ([[mx, y0], [x1, my], [mx, y1], [x0, my]].every(([x, y]) => corners.some((p) => mid(p[0], x) && mid(p[1], y))))
    return "diamond";
  const top = corners.filter((p) => near(p[1], y0)), bottom = corners.filter((p) => near(p[1], y1));
  if (top.length === 2 && bottom.length === 2) {
    const [ta, tb] = top.map((p) => p[0]).sort((a, b) => a - b), [ba, bb] = bottom.map((p) => p[0]).sort((a, b) => a - b);
    if (Math.abs(ta - ba) >= 2 && Math.abs((tb - ta) - (bb - ba)) <= 1.5 && Math.sign(ta - ba) === Math.sign(tb - bb)) return "parallelogram";
  }
  return "other";
}

// block: a written figure with no chart; owned: the labels it owns; text: their
// printed text; paths: the page's vector paths; images: its raster images;
// others: the page's text blocks the figure does not own; spaces: the
// question's answer spaces on the page.
export function flowGraph(block, page, owned, text, paths, excluded, images = [], others = [], spaces = []) {
  const around = [block.box[0] - 3, block.box[1] - 3, block.box[2] + 3, block.box[3] + 3];
  const inBox = (b) => b && around[0] <= b[0] && b[2] <= around[2] && around[1] <= b[1] && b[3] <= around[3];
  const labels = owned.map((label) => ({ block: label, text: String(text.get(label) ?? "").trim(), box: label.box }))
    .filter((label) => label.text && label.box);
  if (labels.length < 2) return null;
  const lineHeight = (label) => label.box[3] - label.box[1];
  // Ink inside a label's box is the label's (assignment arrows, underlines).
  const labelInk = (b) => labels.some(({ box }) => box[0] - 1 <= b[0] && b[2] <= box[2] + 1 && box[1] - 1 <= b[1] && b[3] <= box[3] + 1);
  const ink = paths.filter((path) => !excluded.has(path.seqno) && path.paint !== "endPath" && inBox(path.bbox) &&
    !white(path) && !labelInk(path.bbox));

  // 1. Arrowheads, closed outlines and open strokes.
  const heads = [], outlines = [], pieces = [], art = [];
  // Ink printed twice in the same place counts once.
  const seen = new Set(), again = (points) => {
    const key = points.map(([x, y]) => Math.round(x * 2) + "," + Math.round(y * 2)).join(" ");
    return seen.has(key) || !seen.add(key);
  };
  for (const path of ink) {
    const head = arrowhead(path);
    if (head) { if (!again(head.points)) heads.push(head); continue; }
    if (!["stroke", "fillStroke", "eoFillStroke"].includes(path.paint)) { art.push(path.bbox); continue; }
    const width = (path.lineWidth ?? 1) * scaleOf(path.matrix);
    for (const points of subpaths(path)) {
      if (again(points)) continue;
      const [x0, y0, x1, y1] = boxOf(points);
      if ((points.closed || dist(points[0], points.at(-1)) <= 0.5) && x1 - x0 >= 8 && y1 - y0 >= 6)
        outlines.push({ path, points, box: [x0, y0, x1, y1], form: outlineForm(path, points) });
      else pieces.push({ path, points, width, dashed: path.dash?.length > 0, ends: [points[0], points.at(-1)] });
    }
  }
  if (!heads.length) return null;

  // 2. Shape nodes: the innermost outline round each label (its centre inside,
  // its box within). An outline round another outline is a frame, not a node.
  const centre = (b) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
  // A label's line box may stand a little proud of its outline.
  const holds = (outer, b, pad = 1) => outer[0] - pad <= b[0] && b[2] <= outer[2] + pad && outer[1] - pad <= b[1] && b[3] <= outer[3] + pad;
  const outlinesNear = nearby(outlines, (o) => o.box);
  const frames = new Set(outlines.filter((o) => outlinesNear(o.box, 1).some((other) => other !== o && holds(o.box, other.box))));
  const nodes = [], textOf = new Map();
  for (const label of labels) {
    const outline = outlines.filter((o) => !frames.has(o) && holds(o.box, label.box, Math.max(1, 0.3 * lineHeight(label))) &&
      inside(centre(label.box), o.points))
      .sort((a, b) => (a.box[2] - a.box[0]) * (a.box[3] - a.box[1]) - (b.box[2] - b.box[0]) * (b.box[3] - b.box[1]))[0];
    if (!outline) continue;
    let node = nodes.find((n) => n.outline === outline);
    if (!node) nodes.push((node = { outline, box: outline.box, labels: [] }));
    node.labels.push(label);
    textOf.set(label, node);
  }
  // Text inside one box outline that the figure left unowned belongs to that
  // box's node (owner decision D7): its centre inside the outline, its box
  // within it. Text owned by another figure is never taken.
  const nodeForm = (o) => nodes.some((n) => n.outline === o) || ["rect", "diamond", "parallelogram", "rounded"].includes(o.form);
  const boxed = new Set();
  for (const other of others) {
    if (other.owner || !other.box) continue;
    const holders = outlines.filter((o) => !frames.has(o) && holds(o.box, other.box, 1) && inside(centre(other.box), o.points));
    if (holders.length !== 1 || !nodeForm(holders[0])) continue;
    let node = nodes.find((n) => n.outline === holders[0]);
    if (!node) nodes.push((node = { outline: holders[0], box: holders[0].box, labels: [] }));
    node.labels.push({ block: other, text: String(text.get(other) ?? "").trim(), box: other.box });
    boxed.add(other);
  }
  // Node-like outlines holding no label.
  const blank = outlines.filter((o) => !frames.has(o) && !nodes.some((n) => n.outline === o) &&
    ["rect", "diamond", "parallelogram", "rounded"].includes(o.form));
  // A diamond is a decision only when its text is a question (owner decision,
  // 2026-12-21): "IS Count > Limit?" decides; "fermentation" is a process.
  const asks = (n) => n.outline.form === "diamond" && /\?\s*$/.test(n.labels.map((l) => l.text).join(" ").trim());
  const flowchart = nodes.some((n) => asks(n) || n.outline.form === "parallelogram");
  for (const node of nodes)
    node.shape = asks(node) ? "decision" : node.outline.form === "parallelogram" ? "io" :
      node.outline.form === "diamond" ? (flowchart ? "process" : "box") :
      (flowchart && node.outline.form === "rect" ? "process" : flowchart && node.outline.form === "rounded" ? "terminator" : "box");
  const shapeDist = (p, node) => (inside(p, node.outline.points) ? 0 : lineDist(p, node.outline.points));
  const atShape = (p) => nodes.filter((n) => shapeDist(p, n) <= TOUCH);
  // Bare labels of two or more letters may be nodes (organism names); a word
  // set directly under one (centred, within half a line) is its next line.
  const bare = [];
  for (const label of labels.filter((l) => !textOf.has(l) && /\p{L}[^]*\p{L}/u.test(l.text)).sort((a, b) => a.box[1] - b.box[1])) {
    const h = lineHeight(label), above = bare.find((n) => {
      const last = n.labels.at(-1).box, gap = label.box[1] - last[3];
      return gap >= -0.3 * h && gap <= 0.5 * h && Math.abs(centre(label.box)[0] - centre(last)[0]) <= h;
    });
    if (above) { above.labels.push(label); above.box = union([above.box, label.box]); }
    else bare.push({ labels: [label], box: label.box, h });
  }
  const atBare = (p) => bare.filter((n) => boxDist(p, n.box) <= TOUCH);

  // 3. Wires: each arrowhead's shaft (an open stroke ending at its base), and
  // the strokes of the same width it meets end to end or end on stroke. Ends
  // at a node are ports, never junctions.
  const shaftOf = new Map(), orderOf = new Map(pieces.map((piece, i) => [piece, i]));
  const endsNear = nearby(pieces.flatMap((piece) => piece.ends.map((end, k) => ({ piece, end, k }))), ({ end }) => [...end, ...end]);
  for (const head of heads) {
    let best = null;
    for (const { piece, end, k } of endsNear(union([head.box, [...head.base, ...head.base]]), 0.6 * head.length + 1)) {
      const d = dist(end, head.base);
      if ((d <= 0.6 * head.length || boxDist(end, head.box) <= 1) && (!best || d < best.d)) best = { piece, k, d };
    }
    if (best) shaftOf.set(head, best);
  }
  const port = (p) => atShape(p).length > 0 || atBare(p).length > 0;
  const atHead = new Set([...shaftOf.values()].map(({ piece, k }) => orderOf.get(piece) * 2 + k));
  const headEnd = (piece, k) => atHead.has(orderOf.get(piece) * 2 + k);
  const adjacent = new Map(pieces.map((piece) => [piece, new Set()]));
  const joined = new Map(pieces.map((piece) => [piece, [false, false]]));
  // Only strokes as wide as a shaft can be wires.
  const widths = [...new Set([...shaftOf.values()].map(({ piece }) => piece.width))];
  const wireLike = pieces.filter((p) => widths.some((w) => Math.abs(p.width - w) <= 0.15));
  for (const piece of wireLike) piece.box = boxOf(piece.points);
  const wiresNear = nearby(wireLike, (piece) => piece.box);
  for (const a of wireLike)
    for (const b of [...new Set(a.ends.flatMap((end) => wiresNear([...end, ...end], TOUCH)))].sort((p, q) => orderOf.get(p) - orderOf.get(q))) {
      if (a === b || Math.abs(a.width - b.width) > 0.15) continue;
      a.ends.forEach((end, k) => {
        if (boxDist(end, b.box) > TOUCH || port(end) || headEnd(a, k)) return;
        if (lineDist(end, b.points) <= TOUCH) {
          adjacent.get(a).add(b);
          adjacent.get(b).add(a);
          joined.get(a)[k] = true;
        }
      });
    }
  // An arrowhead whose tip meets a stroke of its width, not at a node, joins
  // the flow along that stroke.
  const joins = new Map();
  for (const [head, shaft] of shaftOf) {
    const shapeD = Math.min(Infinity, ...nodes.map((n) => shapeDist(head.tip, n)));
    const onto = wiresNear([...head.tip, ...head.tip], TOUCH).filter((p) => p !== shaft.piece && Math.abs(p.width - shaft.piece.width) <= 0.15)
      .map((p) => ({ p, d: lineDist(head.tip, p.points) })).filter(({ d }) => d <= TOUCH && d < shapeD)
      .sort((a, b) => a.d - b.d)[0];
    if (onto) joins.set(head, onto.p);
  }
  // Networks: the pieces reached from a shaft, through touches and joins.
  const network = new Map(), beyond = new Map();
  for (const [head, onto] of joins) for (const [p, q] of [[shaftOf.get(head).piece, onto], [onto, shaftOf.get(head).piece]]) {
    if (beyond.has(p)) beyond.get(p).push(q); else beyond.set(p, [q]);
  }
  for (const [head, { piece }] of shaftOf) {
    if (network.has(piece)) continue;
    const id = network.size, stack = [piece];
    while (stack.length) {
      const p = stack.pop();
      if (network.has(p)) continue;
      network.set(p, id);
      for (const q of adjacent.get(p)) stack.push(q);
      for (const q of beyond.get(p) ?? []) stack.push(q);
    }
  }
  const wired = [...network.keys()].flatMap((piece) => piece.points.slice(1).map((b, i) => [piece.points[i], b])), wiredNear = nearby(wired, boxOf);
  // Anything else is a picture or a line the graph does not use. A long
  // straight stroke (a ground line the pictures stand on) is ink, but does not
  // join the pictures on it into one.
  const line = labels.map(lineHeight).sort((a, b) => a - b)[labels.length >> 1];
  const backdrops = [];
  for (const piece of pieces) {
    if (network.has(piece)) continue;
    art.push(boxOf(piece.points));
    if (vertices(piece.points, 0.3).length === 2 && dist(...piece.ends) > 8 * line) backdrops.push(art.at(-1));
  }
  for (const outline of outlines) if (frames.has(outline) || !nodes.some((n) => n.outline === outline)) art.push(outline.box);
  // A raster printed under a whole label is a backdrop (a flat panel behind
  // the text), not a picture beside a node: it is still ink the graph does
  // not read, but it does not join the pictures.
  for (const image of images) {
    const b = "visibleBox" in image ? image.visibleBox : image.bbox;
    if (!b || !inBox(b) || b[2] - b[0] < 2 || b[3] - b[1] < 2) continue;
    art.push(b);
    if (labels.some((label) => holds(b, label.box, 0))) backdrops.push(b);
  }

  // 4. Nodes reach over the picture drawn just above or below their label
  // or outline: a group of art roughly centred on it (within a quarter of its
  // width and half a line), above, below or behind it, carrying no other
  // label, no more than four times as wide as the label or eight lines for a
  // short name, within a line of it.
  const groups = [];
  for (const b of art) {
    if (backdrops.includes(b)) continue;
    let box = b;
    for (const g of [...groups]) {
      if (Math.max(g[0] - box[2], box[0] - g[2]) <= 3 && Math.max(g[1] - box[3], box[1] - g[3]) <= 3) {
        box = union([box, g]);
        groups.splice(groups.indexOf(g), 1);
      }
    }
    groups.push(box);
  }
  for (const node of nodes) node.h = line;
  const meet = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const extent = new Map([...bare.map((n) => [n, [n.box]]), ...nodes.map((n) => [n, []])]);
  for (const g of groups) {
    const fits = [...bare, ...nodes].map((label) => {
      const [x0, y0, x1, y1] = label.box, h = label.h, cx = (x0 + x1) / 2, gw = g[2] - g[0];
      const gap = Math.max(g[1] - y1, y0 - g[3]);
      // A node's picture carries no other label or node; it may stand
      // behind its own (a box on a tree's trunk).
      const alone = !labels.some((l) => !label.labels.includes(l) && meet(l.box, g)) &&
        !nodes.some((o) => o !== label && meet(o.box, g));
      return { label, gap: Math.max(gap, -0.5 * h), ok: alone && gap <= h &&
        gw <= 4 * Math.max(x1 - x0, 2 * h) && Math.abs(cx - (g[0] + g[2]) / 2) <= gw / 4 + h / 2 };
    }).filter((f) => f.ok).sort((a, b) => a.gap - b.gap);
    if (fits.length === 1 || (fits.length > 1 && fits[1].gap > fits[0].gap + fits[0].label.h / 2))
      extent.get(fits[0].label).push(g);
  }
  // An empty outline inside a bare name's picture (the box drawn round a
  // state of matter, named under it) is that node's picture, not a blank.
  const pictured = bare.flatMap((n) => extent.get(n).slice(1));
  const open = blank.filter((o) => !pictured.some((g) => holds(g, o.box, 0)));
  // Where a ray from p along dir first enters box, or Infinity.
  const entry = (p, dir, [x0, y0, x1, y1]) => {
    let t0 = 0, t1 = Infinity;
    for (const [d, a, lo, hi] of [[dir[0], p[0], x0, x1], [dir[1], p[1], y0, y1]]) {
      if (Math.abs(d) < 1e-9) { if (a < lo || a > hi) return Infinity; continue; }
      const [s, u] = [(lo - a) / d, (hi - a) / d].sort((m, n) => m - n);
      t0 = Math.max(t0, s); t1 = Math.min(t1, u);
    }
    return t0 <= t1 ? t0 : Infinity;
  };
  // Segments ab and cd cross, or cd ends on ab.
  const meets = (a, b, c, d) => {
    const cross = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    return (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) ||
      segDist(c, a, b) <= 0.5 || segDist(d, a, b) <= 0.5;
  };
  // A long gap: an end with nothing near points straight at one node (its
  // text, box or picture) within four lines, and the way there crosses no
  // other ink, label, outline or node.
  const cast = (p, dir) => {
    const hits = [...nodes, ...bare].map((n) => ({ n, t: Math.min(...[n.box, ...extent.get(n)].map((b) => entry(p, dir, b))) }))
      .filter(({ t }) => t <= 4 * line).sort((a, b) => a.t - b.t);
    if (!hits.length) return null;
    if (hits.length > 1 && hits[1].t < hits[0].t + TOUCH) return undefined;
    const { n, t } = hits[0], from = [p[0] + dir[0] * TOUCH, p[1] + dir[1] * TOUCH], to = [p[0] + dir[0] * t, p[1] + dir[1] * t];
    if (t <= TOUCH) return n;
    const mine = new Set(extent.get(n));
    const blocked = labels.some((l) => !n.labels.includes(l) && crossesBox(from, to, l.box)) ||
      nodes.some((m) => m !== n && crossesBox(from, to, m.box)) || open.some((o) => crossesBox(from, to, o.box)) ||
      heads.some((h) => crossesBox(from, to, h.box)) || groups.some((g) => !mine.has(g) && crossesBox(from, to, g)) ||
      wiredNear(boxOf([from, to]), 1).some(([a, b]) => meets(from, to, a, b));
    return blocked ? null : n;
  };
  // The node at a point: a shape within half a line or that the end points
  // at within a line; else a bare label (with its picture) within half
  // a line, or that the end points at within two lines, or across a long gap;
  // the nearest by a clear margin.
  const nodeDist = (p, n) => Math.min(shapeDist(p, n), ...extent.get(n).map((b) => boxDist(p, b)));
  const resolve = (p, dir) => {
    const far = dir && [p[0] + dir[0] * line, p[1] + dir[1] * line];
    const shapes = nodes.map((n) => ({ node: n, d: nodeDist(p, n) }))
      .filter(({ node, d }) => d <= Math.max(TOUCH, line / 2) ||
        (far && d <= line && [node.box, ...extent.get(node)].some((b) => crossesBox(p, far, b)) && nodeDist(far, node) < d))
      .sort((a, b) => a.d - b.d);
    if (shapes.length) return shapes.length === 1 || shapes[1].d > 2 * shapes[0].d + 1 ? shapes[0].node : undefined;
    // An outline with no label (an empty box, a shape whose text the figure
    // does not own) is not a node, and nothing near it is.
    if (open.some((o) => (inside(p, o.points) ? 0 : lineDist(p, o.points)) <= Math.max(TOUCH, line / 2))) return undefined;
    const near = bare.map((label) => {
      const boxes = extent.get(label), h = label.h, d = Math.min(...boxes.map((b) => boxDist(p, b)));
      if (d <= Math.max(TOUCH, 0.6 * h)) return { label, d };
      const far = dir && [p[0] + dir[0] * 2 * h, p[1] + dir[1] * 2 * h];
      return { label, d: far && d <= 2 * h && boxes.some((b) => crossesBox(p, far, b)) ? d : Infinity };
    }).filter(({ d }) => Number.isFinite(d)).sort((a, b) => a.d - b.d);
    if (!near.length) return dir ? cast(p, dir) : null;
    return near.length === 1 || near[1].d > 2 * near[0].d + 1 ? near[0].label : undefined;
  };
  // The way an end of a stroke points, outward.
  const outward = (points, k) => {
    const [a, b] = k ? [points.at(-2), points.at(-1)] : [points[1], points[0]], l = dist(a, b);
    return l ? [(b[0] - a[0]) / l, (b[1] - a[1]) / l] : null;
  };

  // 5. Ports: free ends at a node are sources; tips at a node are targets.
  const sources = [], unresolved = new Set(), joinedBy = Map.groupBy(joins, ([, onto]) => onto);
  let dangling = 0;
  for (const piece of network.keys())
    piece.ends.forEach((end, k) => {
      // An end where an arrow joins the stroke is a junction, not a port.
      if (joined.get(piece)[k] || headEnd(piece, k) ||
        (joinedBy.get(piece) ?? []).some(([head]) => dist(head.tip, end) <= TOUCH)) return;
      const node = resolve(end, outward(piece.points, k));
      if (node) sources.push({ piece, node, end });
      else dangling++;
    });
  const targetOf = new Map();
  for (const head of heads) {
    if (!shaftOf.has(head)) { unresolved.add(head); continue; }
    if (joins.has(head)) continue;
    const l = dist(head.tip, head.base), node = resolve(head.tip, [(head.tip[0] - head.base[0]) / l, (head.tip[1] - head.base[1]) / l]);
    if (node) targetOf.set(head, node);
    else unresolved.add(head);
  }
  // Reach: undirected along touching strokes, one way through a join.
  const headsOn = new Map();
  for (const [head, { piece }] of shaftOf) if (headsOn.has(piece)) headsOn.get(piece).push(head); else headsOn.set(piece, [head]);
  // Touching strokes reach all the same strokes: what each such run reaches is
  // settled once for all its ports, and the way there followed only for an edge.
  const runOf = new Map(), runs = [];
  for (const first of network.keys()) {
    if (runOf.has(first)) continue;
    const run = { onward: new Set() }, stack = [first];
    runs.push(run);
    while (stack.length) {
      const p = stack.pop();
      if (runOf.has(p)) continue;
      runOf.set(p, run);
      for (const q of adjacent.get(p)) stack.push(q);
    }
  }
  for (const [head, onto] of joins) runOf.get(shaftOf.get(head).piece).onward.add(runOf.get(onto));
  const reachable = (run) => {
    if (run.reached) return run.reached;
    const found = new Set([run]);
    for (const one of found) for (const next of one.onward) found.add(next);
    return (run.reached = found);
  };
  const reach = (start) => {
    const from = new Map([[start, null]]), queue = [start];
    for (const p of queue) {
      const next = [...adjacent.get(p)].map((q) => [q, null]);
      for (const h of headsOn.get(p) ?? []) if (joins.has(h)) next.push([joins.get(h), h]);
      for (const [q, via] of next) if (!from.has(q)) { from.set(q, { p, via }); queue.push(q); }
    }
    return from;
  };
  const found = [], byNetwork = new Map();
  for (const source of sources) {
    const from = reachable(runOf.get(source.piece)), targets = [];
    for (const [head, node] of targetOf)
      if (from.has(runOf.get(shaftOf.get(head).piece)) && node !== source.node) targets.push({ head, node });
    const id = network.get(source.piece);
    if (byNetwork.has(id)) byNetwork.get(id).push({ source, targets }); else byNetwork.set(id, [{ source, targets }]);
  }
  const reached = new Set();
  for (const [, entries] of byNetwork) {
    // Several sources and a source that reaches several targets: the strokes
    // do not say which flow goes where.
    const ambiguous = entries.length > 1 && entries.some((e) => new Set(e.targets.map((t) => t.node)).size > 1);
    for (const { source, targets } of entries) {
      let from = null;
      for (const { head, node } of targets) {
        if (ambiguous) continue;
        reached.add(head);
        if (found.some((e) => e.from === source.node && e.to === node && e.network === network.get(source.piece))) continue;
        // The strokes and arrowheads from the source to the target.
        const wires = [], via = [head];
        from ??= reach(source.piece);
        for (let p = shaftOf.get(head).piece; p; p = from.get(p)?.p) {
          wires.push(p);
          if (from.get(p)?.via) via.push(from.get(p).via);
        }
        found.push({ from: source.node, to: node, network: network.get(source.piece), wires, heads: via, start: source.end });
      }
    }
  }
  for (const head of targetOf.keys()) if (!reached.has(head)) unresolved.add(head);
  for (const head of heads) if (joins.has(head) && !found.some((e) => e.heads.includes(head))) unresolved.add(head);
  // An arrow printed as text ("→" set between two boxes) is an edge from the
  // node at its tail to the node at its tip; the label is the arrow itself.
  const glyphs = new Map();
  for (const label of labels) {
    const way = { "→": [1, 0], "⟶": [1, 0], "←": [-1, 0], "⟵": [-1, 0], "↑": [0, -1], "↓": [0, 1] }[label.text];
    if (!way) continue;
    const [x0, y0, x1, y1] = label.box, [cx, cy] = centre(label.box);
    const tail = way[0] ? [way[0] > 0 ? x0 : x1, cy] : [cx, way[1] > 0 ? y0 : y1];
    const tip = way[0] ? [way[0] > 0 ? x1 : x0, cy] : [cx, way[1] > 0 ? y1 : y0];
    const from = resolve(tail, [-way[0], -way[1]]), to = resolve(tip, way);
    if (!from || !to || from === to) continue;
    const edge = { from, to, network: "glyph:" + glyphs.size, wires: [], heads: [], start: tail };
    found.push(edge);
    glyphs.set(label, edge);
  }

  // 6. Nodes on edges, in reading order; at least two, joined by an arrow, and
  // no more arrows unread than read; pictures mostly the names' own.
  const ends = new Set(found.flatMap((e) => [e.from, e.to]));
  const read = heads.filter((h) => !unresolved.has(h)).length;
  if (!found.length || ends.size < 2 || unresolved.size > read) return null;
  // Pictures illustrate a graph's names where that is the rule (a food web
  // of drawn organisms). Where the names with a picture of their own are
  // outnumbered by the names without one and the pictures that are no
  // node's, the figure is a drawing with labelled arrows on it (apparatus
  // with "heat" and an arrow under it), not a graph.
  const names = bare.filter((n) => ends.has(n)), drawn = names.filter((n) => extent.get(n).length > 1).length;
  if (drawn) {
    const taken = new Set([...nodes, ...names].flatMap((n) => extent.get(n)));
    if (names.length - drawn + groups.filter((g) => !taken.has(g)).length > drawn) return null;
  }
  const graphNodes = [...nodes, ...bare.filter((n) => ends.has(n))]
    .map((n) => ({ n, box: union([n.box, ...extent.get(n)]) }))
    .sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0]);
  const keyOf = new Map(graphNodes.map(({ n }, i) => [n, "node:" + (i + 1)]));
  found.sort((a, b) => keyOf.get(a.from).localeCompare(keyOf.get(b.from), "en", { numeric: true }) ||
    keyOf.get(a.to).localeCompare(keyOf.get(b.to), "en", { numeric: true }));
  found.forEach((edge, i) => (edge.key = "edge:" + (i + 1)));

  // 7. Labels: node text, then labels beside exactly one edge's strokes
  // ("Yes", "No", a process letter).
  const links = [];
  const named = new Set();
  for (const { n } of graphNodes)
    for (const label of n.labels) {
      named.add(label);
      links.push({ role: "node_text", key: keyOf.get(n), block: label.block });
    }
  for (const [label, edge] of glyphs) {
    named.add(label);
    links.push({ role: "edge_arrow", key: edge.key, block: label.block });
  }
  const loose = labels.filter((label) => !named.has(label));
  let unlinked = 0;
  for (const label of loose) {
    const h = lineHeight(label);
    const near = found.map((edge) => ({ edge, d: Math.min(...edge.wires.map((w) => boxLineDist(label.box, w.points))) }))
      .filter(({ d }) => d <= 1.2 * h).sort((a, b) => a.d - b.d);
    let edge = near.length && (near.length === 1 || near[1].d > near[0].d + 1) ? near[0].edge : null;
    // Edges sharing the nearest stroke (a join): the one that starts there.
    if (!edge && near.length) {
      const best = near.filter(({ d }) => d <= near[0].d + 1), wire = (e) => e.wires.reduce((a, b) =>
        boxLineDist(label.box, a.points) <= boxLineDist(label.box, b.points) ? a : b);
      // The label sits nearer that edge's start than any arrow joining there.
      const starting = best.filter(({ edge: e }) => e.wires.at(-1) === wire(e) &&
        [...joins].every(([head, onto]) => onto !== wire(e) || boxDist(e.start, label.box) < boxDist(head.tip, label.box)));
      if (starting.length === 1) edge = starting[0].edge;
    }
    if (edge) links.push({ role: "edge_label", key: edge.key, block: label.block });
    else { unlinked++; links.push({ role: "label", block: label.block, ...(label.block.leader_anchor ? { anchor: label.block.leader_anchor } : {}) }); }
  }

  // A figure whose labels are mostly not the graph's (a list beside one
  // arrow, a labelled drawing) is not a flow graph.
  if (unlinked > labels.length - unlinked) return null;
  // An answer space inside a node's box is linked to that node; the native
  // drawing does not show it there, so any answer space on the figure
  // leaves the graph partial.
  const answering = spaces.filter((space) => space.box && inside(centre(space.box), [[around[0], around[1]],
    [around[2], around[1]], [around[2], around[3]], [around[0], around[3]]]));
  for (const space of answering) {
    const holder = graphNodes.find(({ n }) => n.outline && holds(n.outline.box, space.box, 1) && inside(centre(space.box), n.outline.points));
    if (holder) links.push({ role: "node_response", key: keyOf.get(holder.n), block: space });
  }

  // 8. Completeness: every arrow read, every label placed, no other ink.
  const used = new Set(found.flatMap((e) => e.wires));
  // Text inside a box that is not the node's (in two outlines, or owned by
  // another figure) leaves the node's text short.
  const stray = others.some((other) => other.box && !boxed.has(other) && [...nodes.map((n) => n.outline), ...blank].some((o) =>
    holds(o.box, other.box, 1) && inside(centre(other.box), o.points)));
  const reasons = [
    ...(unresolved.size ? ["unresolved_arrow"] : []),
    ...(stray ? ["unowned_text"] : []),
    ...(dangling || [...network.keys()].some((p) => !used.has(p)) ? ["unresolved_line"] : []),
    ...(unlinked ? ["unlinked_label"] : []),
    ...(art.length ? ["picture"] : []),
    ...(answering.length ? ["answer_space"] : []),
  ];
  const wireList = [...network.keys()], headList = heads.filter((h) => shaftOf.has(h));
  const value = {
    ...(flowchart ? { kind: "flowchart" } : {}),
    nodes: graphNodes.map(({ n }) => ({ key: keyOf.get(n), shape: n.shape ?? "text" })),
    edges: found.map((e) => ({ key: e.key, from: keyOf.get(e.from), to: keyOf.get(e.to), ...(flowchart ? { meaning: "flow" } : {}) })),
    ...(reasons.length ? { unrepresented: [{ key: "graph", reasons }] } : {}),
    layout: {
      page,
      box: block.box.map(r1),
      nodes: Object.fromEntries(graphNodes.map(({ n, box }) => [keyOf.get(n), {
        box: box.map(r1),
        ...(n.outline ? { outline: vertices(n.outline.points, 0.6).map(point), width: r1((n.outline.path.lineWidth ?? 1) * scaleOf(n.outline.path.matrix)) } : {}),
      }])),
      wires: wireList.map((w) => ({ points: vertices(w.points, 0.3).map(point), width: r1(w.width), ...(w.dashed ? { dashed: true } : {}) })),
      heads: headList.map((h) => h.points.map(point)),
      edges: Object.fromEntries(found.map((e) => [e.key, {
        wires: e.wires.map((w) => wireList.indexOf(w)),
        heads: e.heads.map((h) => headList.indexOf(h)),
      }])),
    },
  };
  return {
    value,
    links,
    completeness: reasons.length ? "partial" : "complete",
    paints: [...new Set([...wireList.map((w) => w.path.seqno), ...headList.map((h) => h.path.seqno),
      ...nodes.map((n) => n.outline.path.seqno)])],
  };
}
