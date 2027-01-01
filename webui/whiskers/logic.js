// Native logic circuits (schema/native-formats.md §5 "Logic circuits"): the
// gates of a logic diagram and the nets that join them, read from a figure's
// strokes and labels. The gates are the distinctive (ANSI) shapes Cambridge
// draws in 0478 and 9618, with the output on the right; rectangular (IEC)
// gates are a variant to add from papers that print them (D12).
// Pure: geometry in, a "netlist.logic" value out, or null when the figure has
// no gate. Ink, wires and labels that cannot be explained are listed under
// `unrepresented`, never guessed.
import { nearby } from "./near.js";
import { subpaths, white, axisOf, boxBox, boxOf, centre, corners, dist, plain, point, pointBox, r1, segDist } from "./drawing-geometry.js";

const TOUCH = 1.6; // points between ends that meet

const inside = (a, b) => a[0] >= b[0] - 0.5 && a[1] >= b[1] - 0.5 && a[2] <= b[2] + 0.5 && a[3] <= b[3] + 0.5;

// 1. The figure's ink as primitives.
function primitives(paths, excluded, around) {
  const got = { circles: [], dots: [], curves: [], triangles: [], rects: [], lines: [], odd: [], outside: 0 };
  const seen = new Set(), shown = paths.filter((path) => !excluded.has(path.seqno) && path.paint !== "endPath" && path.bbox && boxBox(path.bbox, around) === 0);
  // White paint over a whole shape takes it out: a gate redrawn on another.
  const covers = shown.filter((path) => white(path) && !/stroke/i.test(path.paint)).map((path) => ({ seq: path.seqno, box: path.bbox }));
  for (const path of shown) {
    if (white(path)) continue;
    const stroked = /stroke/i.test(path.paint);
    for (const points of subpaths(path)) {
      const box = boxOf(points), w = box[2] - box[0], h = box[3] - box[1];
      if (boxBox(box, around) > 0) continue;
      if (box[0] < around[0] || box[1] < around[1] || box[2] > around[2] || box[3] > around[3]) { got.outside++; continue; }
      const key = [stroked ? "s" : "f", ...points.map((p) => p.map((v) => Math.round(v * 2)).join())].join(" ");
      if (seen.has(key) || (w > 6 && h > 6 && covers.some((c) => c.seq > path.seqno && inside(box, c.box)))) continue;
      seen.add(key);
      if (stroked && path.dash?.length) { got.odd.push(box); continue; }
      const closed = points.closed || (points.length > 3 && dist(points[0], points.at(-1)) <= 0.5);
      // A curve that never bends is a wire; an arc may be drawn as short strokes.
      const oblique = points.filter((p, i) => i && axisOf(points[i - 1], p) === null).length;
      if (points.curved ? closed || oblique : !closed && oblique >= 5) {
        const c = centre(box), r = (w + h) / 4;
        const round = closed && Math.abs(w - h) <= 0.08 * Math.max(w, h) + 0.3 && points.every((p) => Math.abs(dist(p, c) - r) <= 0.08 * r + 0.3);
        if (round && r <= 8) (stroked ? got.circles : got.dots).push({ box, c, r });
        else if (stroked) got.curves.push({ box, closed, lines: [closed ? [...points, points[0]] : [...points]] });
        else got.odd.push(box);
        continue;
      }
      const shape = closed ? corners(points) : plain(points);
      if (!stroked) { if (w > 1 && h > 1) got.odd.push(box); }
      else if (closed && shape.length === 3) got.triangles.push({ box, points: shape });
      else if (closed && shape.length === 4 && shape.every((p, i) => axisOf(p, shape[(i + 1) % 4]) !== null)) got.rects.push(box);
      else if (closed && w > 1 && h > 1) got.odd.push(box);
      else if (shape.length > 1) got.lines.push(shape);
    }
  }
  // A filled circle's own outline is the same dot.
  got.circles = got.circles.filter((o) => !got.dots.some((d) => dist(d.c, o.c) <= 1));
  return got;
}

// Halves of an outline drawn above and below its axis are one curve.
function whole(curves) {
  const left = [...curves], out = [];
  while (left.length) {
    const a = left.shift();
    const k = a.closed ? -1 : left.findIndex((b) => !b.closed && Math.abs(a.box[0] - b.box[0]) <= 1 && Math.abs(a.box[2] - b.box[2]) <= 1 &&
      Math.min(Math.abs(a.box[3] - b.box[1]), Math.abs(b.box[3] - a.box[1])) <= 1 && Math.abs(a.box[3] - a.box[1] - b.box[3] + b.box[1]) <= 1.5);
    const [b] = k < 0 ? [] : left.splice(k, 1);
    out.push(!b ? a : { closed: false, halves: true, lines: [...a.lines, ...b.lines],
      box: [Math.min(a.box[0], b.box[0]), Math.min(a.box[1], b.box[1]), Math.max(a.box[2], b.box[2]), Math.max(a.box[3], b.box[3])] });
  }
  return out;
}
// Where outlines cross a height: every x, left to right.
const crossings = (lines, y) => lines.flatMap((points) => points.flatMap((p, i) => {
  const a = points[i - 1];
  return !i || (a[1] - y) * (p[1] - y) > 0 || a[1] === p[1] ? [] : [a[0] + (p[0] - a[0]) * (y - a[1]) / (p[1] - a[1])];
})).sort((a, b) => a - b);

// 2. Gates. AND has a flat back and a round front, OR a hollow back and a
// pointed front, XOR a second line behind it, NOT is a triangle; a ring at the
// front inverts.
function gates(got) {
  // A round front and a three-sided back drawn apart are one outline.
  for (const curve of got.curves) if (!curve.closed) {
    const [line] = curve.lines, k = got.lines.findIndex((l) => l.length === 4 && l.every((p, i) => !i || axisOf(l[i - 1], p) !== null) && [[l[0], l[3]], [l[3], l[0]]].some(([a, b]) => dist(a, line[0]) <= 1 && dist(b, line.at(-1)) <= 1));
    if (k < 0) continue;
    const [back] = got.lines.splice(k, 1), all = boxOf([...line, ...back]);
    Object.assign(curve, { box: all, closed: true, lines: [line, back] });
  }
  const curves = whole(got.curves), used = new Set(), found = [], unknown = [];
  const tall = (box) => box[3] - box[1];
  const sized = (box) => tall(box) >= 14 && tall(box) <= 90 && box[2] - box[0] >= 0.75 * tall(box) && box[2] - box[0] <= 1.9 * tall(box);
  // Lines square across the back: an arc, or a plain stroke.
  const behind = (box) => curves.filter((c) => !used.has(c) && !c.closed && Math.abs(c.box[1] - box[1]) <= 0.08 * tall(box) + 0.5 &&
    Math.abs(c.box[3] - box[3]) <= 0.08 * tall(box) + 0.5 && c.box[2] - c.box[0] <= 0.35 * tall(box));
  for (const body of [...curves].sort((a, b) => b.box[2] - b.box[0] - a.box[2] + a.box[0])) {
    const { box } = body, [x0, y0, x1, y1] = box, w = x1 - x0, h = tall(box);
    if (used.has(body) || !sized(box)) continue;
    const near = (p) => body.lines.some((points) => points.some((q) => dist(p, q) <= 0.12 * h));
    const tip = body.lines.flat().reduce((a, b) => (b[0] > a[0] ? b : a));
    if (!near([x0, y0]) || !near([x0, y1]) || Math.abs(tip[1] - (y0 + y1) / 2) > 0.12 * h) continue;
    used.add(body);
    // Just off the middle, where the halves of an outline meet.
    const y = (y0 + y1) / 2 - 0.06 * h, lines = [...body.lines];
    const arcs = behind(box).filter((c) => c.box[0] > x0 - 0.35 * w && c.box[0] < x0 + 0.1 * w).sort((a, b) => b.box[0] - a.box[0]);
    let back = crossings(lines, y)[0] - x0;
    // The back drawn again over the outline's own.
    for (const c of arcs) if (Math.abs(c.box[0] - x0) <= 1.5 && back <= 0.5 * w) used.add(c);
    if (back > 0.5 * w) {
      // An outline open at the back: its back is drawn on its own.
      const own = arcs.find((c) => Math.abs(c.box[0] - x0) <= 1.5);
      const flat = got.lines.find((l) => l.length === 2 && axisOf(...l) === 1 && l.every((p) => Math.abs(p[0] - x0) <= 1) && Math.abs(dist(...l) - h) <= 2);
      if (own) { for (const c of arcs) if (Math.abs(c.box[0] - x0) <= 1.5) used.add(c); back = crossings(own.lines, y)[0] - x0; }
      else if (flat) { used.add(flat); back = 0; }
      else { unknown.push(box); continue; }
    }
    const [extra] = arcs.filter((c) => !used.has(c) && c.box[0] <= x0 - 0.06 * w);
    if (extra) used.add(extra);
    if (back > 0.04 * w && back < 0.06 * w) { unknown.push(box); continue; }
    if (back <= 0.04 * w && extra) { unknown.push(box); continue; }
    found.push({ type: back <= 0.04 * w ? "and" : extra ? "xor" : "or", box, tip: [x1, (y0 + y1) / 2], ...(extra ? { behind: extra.box[0] } : {}) });
  }
  for (const triangle of got.triangles) {
    const { box, points } = triangle, [x0, y0, x1, y1] = box, tip = points.find((p) => p[0] >= x1 - 0.3);
    const back = points.filter((p) => p !== tip);
    if (!sized(box) || !back.every((p) => p[0] <= x0 + 0.5) || Math.abs(tip[1] - (y0 + y1) / 2) > 0.8) { unknown.push(box); continue; }
    found.push({ type: "not", box, tip });
  }
  for (const gate of found) {
    const ring = got.circles.find((c) => !used.has(c) && Math.abs(c.c[1] - gate.tip[1]) <= 1 && Math.abs(c.box[0] - gate.tip[0]) <= 2);
    if (ring) { used.add(ring); gate.ring = ring; gate.type = { and: "nand", or: "nor", xor: "xnor", not: "not" }[gate.type]; }
    // A triangle with no ring is a buffer, or no gate at all.
    else if (gate.type === "not") { unknown.push(gate.box); gate.type = null; }
    gate.out = ring ? [ring.box[2], gate.tip[1]] : gate.tip;
  }
  return { found: found.filter(({ type }) => type), used,
    loose: curves.filter((c) => !used.has(c) && !unknown.includes(c.box)), odd: [...unknown, ...got.circles.filter((c) => !used.has(c)).map((c) => c.box)] };
}

// block: a figure that is neither a chart nor a flow graph; owned: the labels
// it owns; text: their printed text; paths: the page's vector paths; images:
// its raster images; others: the page's text blocks the figure does not own.
export function logic(block, page, owned, text, paths, excluded, images = [], others = []) {
  const [bx0, by0, bx1, by1] = block.box, around = [bx0 - 3, by0 - 3, bx1 + 3, by1 + 3];
  const got = primitives(paths, excluded, around), { found, used, loose, odd: unread } = gates(got);
  if (!found.length) return null;
  found.sort((a, b) => a.box[0] - b.box[0] || a.box[1] - b.box[1]);
  const odd = [...got.odd, ...unread], reasons = new Set();
  // A rectangle round whole gates frames the circuit, or its cell of a table.
  const frames = got.rects.filter((r) => found.some(({ box }) => inside(box, r)));
  odd.push(...got.rects.filter((r) => !frames.includes(r)));

  // 3. Wires: level and upright pieces of the strokes. Pieces of one stroke
  // join; so do ends that meet, an end on another wire, and all at a dot.
  // Wires that only cross do not.
  const runs = [];
  for (const line of got.lines) {
    if (used.has(line)) continue;
    if (line.some((p, i) => i && axisOf(line[i - 1], p) === null)) { odd.push(boxOf(line)); continue; }
    line.forEach((p, i) => {
      if (!i) return;
      // A gate painted over a level wire cuts it: the wire stops at its back
      // and goes on from its front.
      let [a, b] = [line[i - 1], p];
      const axis = axisOf(a, b), y = a[1], pieces = [];
      if (axis === 0) {
        if (a[0] > b[0]) [a, b] = [b, a];
        for (const { box, out } of found) if (y > box[1] && y < box[3] && a[0] < box[0] - 0.5 && b[0] > out[0] + 0.5) {
          pieces.push([a, [box[0], y]]);
          a = [out[0], y];
        }
      }
      for (const ends of [...pieces, [a, b]]) runs.push({ ends, axis });
    });
  }
  // A wire drawn with a bend that hops over another: its straight pieces and
  // its hops, end to end.
  for (const { box, closed, lines } of loose) {
    if (closed || lines.length > 1) { odd.push(box); continue; }
    const pieces = [];
    for (const [i, p] of lines[0].entries()) {
      const a = lines[0][i - 1];
      if (!i || dist(a, p) < 0.1) continue;
      const axis = dist(a, p) >= 5 ? axisOf(a, p) : null;
      if (axis === null && pieces.length && pieces.at(-1).axis === null) pieces.at(-1).points.push(p);
      else pieces.push({ axis, points: [a, p] });
    }
    // A hop is short, and lands on the wire's own line or goes on from it.
    if (pieces.some(({ axis, points }, i) => axis === null && (dist(points[0], points.at(-1)) > 24 ||
      (axisOf(points[0], points.at(-1)) === null && !(pieces[i - 1] && pieces[i + 1]))))) { odd.push(box); continue; }
    for (const { axis, points } of pieces) runs.push({ ends: [points[0], points.at(-1)], axis, ...(axis === null ? { hop: points } : {}) });
  }
  const root = runs.map((_, i) => i), find = (i) => (root[i] === i ? i : (root[i] = find(root[i])));
  runs.forEach((run, i) => { run.id = i; });
  const join = (a, b) => { root[find(a.id)] = find(b.id); };
  const touches = (p, run, reach = TOUCH) => segDist(p, ...run.ends) <= reach;
  const runsNear = nearby(runs, ({ ends }) => boxOf(ends)), runsAt = (p, by = TOUCH) => runsNear([...p, ...p], by + 0.01);
  for (const run of runs) for (const other of runsNear(boxOf(run.ends), TOUCH + 0.01)) if (run !== other && run.ends.some((p) => touches(p, other))) join(run, other);
  for (const dot of got.dots) {
    const at = runsAt(dot.c, dot.r + 1).filter((run) => touches(dot.c, run, dot.r + 1));
    if (!at.length) { odd.push(dot.box); continue; }
    at.forEach((run) => join(run, at[0]));
  }
  // 4. Pins: the output at the front, and the level wires that stop at the back.
  const met = new Set(), pinned = (run, k) => met.add(run.id + ":" + k);
  for (const gate of found) {
    const [x0, y0, x1, y1] = gate.box, w = x1 - x0;
    gate.exits = runs.filter((run) => touches(gate.out, run, 2.5));
    for (const run of gate.exits) run.ends.forEach((p, k) => { if (p[0] <= gate.out[0] + 2.5 && dist(p, gate.out) <= 16) pinned(run, k); });
    gate.entries = [];
    for (const run of runs) if (run.axis === 0 && !gate.exits.includes(run)) {
      const k = run.ends[0][0] > run.ends[1][0] ? 0 : 1, p = run.ends[k];
      if (p[0] < (gate.behind ?? x0) - 2 || p[0] > x0 + 0.6 * w || p[1] < y0 - 0.5 || p[1] > y1 + 0.5) continue;
      pinned(run, k);
      if (!gate.entries.some((e) => Math.abs(e.p[1] - p[1]) <= 1)) gate.entries.push({ p, run });
    }
    gate.entries.sort((a, b) => a.p[1] - b.p[1]);
    // No wire at a gate's back at all: the paper leaves its inputs to join.
    if (!gate.exits.length || (gate.entries.length && (gate.type === "not" ? gate.entries.length !== 1 : gate.entries.length < 2))) reasons.add("unconnected_gate");
  }
  // Shapes like a gate are gates only when some have wires in and out (a
  // figure can leave the inputs of the others to join).
  const wired = found.filter(({ type, exits, entries }) => exits.length && (type === "not" ? entries.length === 1 : entries.length >= 2));
  if (!wired.length || wired.length < 0.25 * found.length || odd.length > 4 * found.length) return null;
  const names = new Map(), net = (run) => {
    const id = find(run.id);
    if (!names.has(id)) names.set(id, "net:" + (names.size + 1));
    return names.get(id);
  };
  // Nets are numbered from the left, top first: the inputs come before what they feed.
  for (const run of [...runs].sort((a, b) => Math.min(a.ends[0][0], a.ends[1][0]) - Math.min(b.ends[0][0], b.ends[1][0]) || a.ends[0][1] - b.ends[0][1])) net(run);
  const driven = new Map(), fed = new Set(found.flatMap((gate) => gate.entries.map(({ run }) => net(run))));
  for (const gate of found) for (const name of new Set(gate.exits.map(net))) driven.set(name, (driven.get(name) ?? 0) + 1);
  if ([...driven.values()].some((n) => n > 1)) reasons.add("joined_outputs");
  // Ends that meet nothing are where a net enters or leaves the circuit.
  const free = runs.flatMap((run) => run.ends.map((p, k) => ({ run, p, k }))).filter(({ run, p, k }) => !met.has(run.id + ":" + k) &&
    !runsAt(p).some((other) => other !== run && touches(p, other)) && !got.dots.some((d) => dist(d.c, p) <= d.r + 1));
  const open = new Set(free.map(({ run }) => net(run))), nets = [...names.values()];
  if (nets.some((name) => !driven.has(name) && !fed.has(name))) reasons.add("loose_wire");
  if (nets.some((name) => !open.has(name) && (!driven.has(name) || !fed.has(name)) && (driven.has(name) || fed.has(name)))) reasons.add("loose_wire");
  if (odd.length) reasons.add("unread_mark");
  if (got.outside) reasons.add("outside_ink");
  if (images.some((image) => image.bbox && boxBox(image.bbox, block.box) === 0)) reasons.add("picture");

  // 5. Labels: first the name beside a net's free end, then what is left goes
  // to the gate it is in or the wire it is on; two equally near leave it unread.
  found.forEach((gate, i) => { gate.key = "gate:" + (i + 1); });
  const links = [], printed = (b) => String(text.get(b) ?? "").trim();
  // A name the figure does not own still names the wire it stands beside.
  const beside = others.filter((b) => b.box && !b.owner && printed(b) && printed(b).length <= 3 && boxBox(b.box, around) <= 12);
  let left = [...owned.filter((b) => b.box && printed(b)), ...beside];
  const pairs = free.flatMap(({ run, p }) => left.map((b) => ({ b, key: net(run), d: pointBox(p, b.box), level: p[1] >= b.box[1] - 5 && p[1] <= b.box[3] + 5 })))
    .filter(({ d, level }) => level && d <= 24).sort((a, b) => a.d - b.d);
  const named = new Set();
  for (const { b, key } of pairs) {
    if (!left.includes(b) || named.has(key)) continue;
    named.add(key);
    links.push({ role: "label", key, block: b });
    left = left.filter((other) => other !== b);
  }
  const targets = [...found.map((gate) => ({ key: gate.key, d: (b) => pointBox(centre(b), gate.box) })),
    ...runs.map((run) => ({ key: net(run), d: (b) => boxBox(b, boxOf(run.ends)) }))];
  for (const b of left) {
    const near = targets.map((t) => ({ key: t.key, d: t.d(b.box) })).filter(({ d }) => d <= 14).sort((p, q) => p.d - q.d);
    const clear = near.length && !near.some((t) => t.key !== near[0].key && t.d - near[0].d < 1);
    if (beside.includes(b)) continue;
    links.push({ role: "label", key: clear ? near[0].key : "", block: b });
    // A heading outside the figure names nothing in it.
    if (!clear && (near.length || boxBox(b.box, block.box) === 0)) reasons.add("unlinked_label");
  }

  const value = {
    gates: found.map((gate) => ({ key: gate.key, type: gate.type, inputs: gate.entries.map(({ run }) => net(run)), output: gate.exits.length ? net(gate.exits[0]) : null })),
    inputs: nets.filter((name) => !driven.has(name) && fed.has(name)),
    outputs: nets.filter((name) => driven.has(name) && open.has(name)),
    ...(reasons.size ? { unrepresented: [{ key: "circuit", reasons: [...reasons] }] } : {}),
    layout: {
      page,
      box: block.box.map(r1),
      style: "ansi",
      gates: Object.fromEntries(found.map((gate) => [gate.key, { box: gate.box.map(r1), out: point(gate.out), in: gate.entries.map(({ p }) => point(p)),
        ...(gate.ring ? { ring: r1(gate.ring.r) } : {}), ...(gate.behind != null ? { behind: r1(gate.behind) } : {}) }])),
      wires: runs.map((run) => ({ net: net(run), points: (run.hop ?? run.ends).map(point) })),
      junctions: got.dots.map(({ c }) => point(c)),
      ...(frames.length ? { frames: frames.map((b) => b.map(r1)) } : {}),
    },
  };
  return { value, links, completeness: reasons.size ? "partial" : "complete" };
}
