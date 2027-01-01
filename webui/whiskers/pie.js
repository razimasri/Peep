// Pie charts (schema/native-formats.md §5 "pie"): the circle, its sectors with
// the share each is drawn with, their names, printed sizes and shading, and a
// blank or part-drawn circle to complete. Learned from 0580, 0607, 0653, 0680
// and 0970 papers of 2019 to 2025 (D12).
// Pure: page paths and blocks in, a "pie" value out, or null when the figure is
// not one circle divided from its centre, or the question does not speak of a
// pie chart and some sector has no name. What cannot be explained is listed
// under `unrepresented`.
import { paintColour, subpaths, white, boxBox, boxOf, centre, dist, plain, point, pointBox, r1, inside, straight } from "./drawing-geometry.js";

// A slice drawn as one closed outline: its point, its radius and where its arc
// starts and ends; or null.
function slice(points) {
  if (dist(points[0], points.at(-1)) > 0.8) return null;
  for (const c of plain(points)) {
    // Most corners are ruled out by their first few points: every point lies at
    // the slice's own or on the rim, so none can be much nearer than the furthest.
    let far = 0, near = Infinity;
    if (points.some((p) => { const d = dist(p, c); far = Math.max(far, d); if (d > 1) near = Math.min(near, d); return 0.98 * far > near + 0.301; })) continue;
    const away = points.map((p) => dist(p, c)), r = far, on = points.filter((_, i) => r - away[i] <= 0.02 * r + 0.3);
    if (r < 15 || on.length < 3 || points.some((p, i) => away[i] > 1 && r - away[i] > 0.02 * r + 0.3)) continue;
    // The outline leaves its point for one end of the arc and comes back from the other.
    const from = away.findIndex((d) => d <= 1), round = [...points.slice(from), ...points.slice(0, from)].filter((p) => on.includes(p));
    return { c, r, ends: [round[0], round.at(-1)] };
  }
  return null;
}

// Hatching laid as a pattern: its cell is drawn once and repeated over the shape
// clipped just before it. The cell's straight lines at every place they show.
function patterns({ operations = [], paths = [] }) {
  const found = [];
  operations.forEach((op, i) => {
    if (op.op !== "beginTile") return;
    const end = operations.findIndex((one, k) => k > i && one.op === "endTile"), shape = paths.findLast((p) => p.seqno < i && p.paint === "endPath");
    const own = paths.filter((p) => p.seqno > i && p.seqno < end), cell = own.filter((p) => p.paint === "endPath").at(-1)?.bbox, ink = own.filter((p) => p.paint === "stroke");
    const [a, b, c, d] = op.matrix, across = [op.xStep * a, op.xStep * b], down = [op.yStep * c, op.yStep * d];
    if (!shape?.bbox) return;
    const [x0, y0, x1, y1] = shape.bbox, box = [...shape.bbox], parts = [];
    // Only cells set square to the page, with nothing in them but lines.
    const plainCell = cell && ink.length && ink.every((p) => subpaths(p).every((l) => straight(l))) && Math.abs(across[1]) + Math.abs(down[0]) < 0.01 && Math.abs(across[0]) > 3 && Math.abs(down[1]) > 3 &&
      own.every((p) => p.paint === "endPath" || p.paint === "stroke" || white(p));
    if (plainCell) {
      const [w, h] = [Math.abs(across[0]), Math.abs(down[1])], lines = ink.flatMap((p) => subpaths(p)).map((l) => within([l[0], l.at(-1)], cell)).filter(Boolean);
      for (let m = Math.floor((x0 - cell[2]) / w); m <= Math.ceil((x1 - cell[0]) / w); m++) for (let n = Math.floor((y0 - cell[3]) / h); n <= Math.ceil((y1 - cell[1]) / h); n++)
        for (const l of lines) { const cut = within(l.map(([x, y]) => [x + m * w, y + n * h]), box); if (cut) parts.push(cut); }
    }
    found.push({ parts, box, width: ink[0]?.lineWidth ?? 0 });
  });
  return found;
}
// The part of a straight line inside a box, or null.
function within([p, q], box) {
  let from = 0, to = 1;
  for (const k of [0, 1]) {
    const way = q[k] - p[k], [lo, hi] = [box[k], box[k + 2]];
    if (Math.abs(way) < 1e-9) { if (p[k] < lo || p[k] > hi) return null; continue; }
    const [s, t] = [(lo - p[k]) / way, (hi - p[k]) / way].sort((a, b) => a - b);
    from = Math.max(from, s);
    to = Math.min(to, t);
  }
  return to - from > 1e-3 ? [from, to].map((t) => [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]) : null;
}

const ABOUT = /\bpie[\s-]?charts?\b/i, SIZE = /^\(?[\d.]*\s*[a-z]?\s*(?:°|º|%)\)?$/i, NUMBER = /^\d+(?:\.\d+)?\s*%?$/;

export function pieChart(block, page, owned, text, paths, excluded, images = [], others = [], spaces = [], evidence = {}) {
  const printed = (b) => String(text.get(b) ?? "").replace(/\s+/g, " ").trim(), frame = [block.box[0] - 3, block.box[1] - 3, block.box[2] + 3, block.box[3] + 3];
  const labels = owned.filter((b) => b.kind !== "response_space" && b.box && printed(b));
  const spoken = [...labels, ...others].some((b) => ABOUT.test(printed(b)));
  if (!spoken && labels.length < 3) return null;
  if (images.some((image) => { const box = "visibleBox" in image ? image.visibleBox : image.bbox; return box && boxBox(box, block.box) === 0; })) return null;

  // 1. Ink: circles, straight lines, curves, painted areas.
  const circles = [], slices = [], lines = [], curves = [], fills = [], hatched = [], reasons = new Set();
  for (const path of paths) {
    if (excluded.has(path.seqno) || path.paint === "endPath" || !path.bbox || !path.segments || boxBox(path.visibleBox ?? path.bbox, frame) !== 0) continue;
    const seen = path.visibleBox ?? path.bbox, width = path.lineWidth ?? 0, parts = subpaths(path, 8);
    if (!parts.length) continue;
    const whole = boxOf(parts.flat()), cut = seen.some((v, i) => Math.abs(v - whole[i]) > 1.5);
    if (/fill/i.test(path.paint)) fills.push({ parts, colour: white(path) ? null : paintColour(path), box: whole, cut });
    if (!/stroke/i.test(path.paint) || white(path) || width < 0.05) continue;
    // Parallel lines cut to a shape are its hatching.
    if (cut && parts.length >= 6 && parts.every((l) => straight(l))) { hatched.push({ parts, box: seen, width }); continue; }
    for (const points of parts) {
      const box = boxOf(points);
      if (boxBox(box, frame) !== 0) continue;
      const w = box[2] - box[0], h = box[3] - box[1], c = centre(box), r = (w + h) / 4;
      if (points.curved && r >= 15 && Math.abs(w - h) <= 0.02 * w + 0.4 && dist(points[0], points.at(-1)) <= 0.8 && points.every((p) => Math.abs(dist(p, c) - r) <= 0.02 * r + 0.3)) {
        if (!circles.some((o) => dist(o.c, c) <= 1 && Math.abs(o.r - r) <= 1)) circles.push({ c, r, width });
      } else if (points.curved && slice(points)) slices.push({ ...slice(points), width });
      else if (points.curved) curves.push({ points, width });
      else { const shape = plain(points); for (let i = 1; i < shape.length; i++) lines.push({ points: [shape[i - 1], shape[i]], width }); }
    }
  }
  // Slices each drawn with their own outline make the circle together.
  if (!circles.length && slices.length > 1 && slices.every((s) => dist(s.c, slices[0].c) <= 2.5 && Math.abs(s.r - slices[0].r) <= 2.5)) circles.push(slices[0]);
  if (circles.length !== 1) return null;
  hatched.push(...patterns(evidence));
  for (const s of slices) for (const end of s.ends) lines.push({ points: [circles[0].c, end], width: s.width });
  const [{ c, r, width }] = circles, near = Math.max(1.5, 0.03 * r);

  // 2. Lines from the centre to the rim divide it; a diameter gives two. Short
  // ones across the rim are a scale round it, and one that ends inside the
  // circle or on the rim and leaves it is a name's leader.
  // Degrees run clockwise from the top, as a pie chart is read.
  const turn = ([x, y]) => (Math.atan2(x - c[0], c[1] - y) * 180 / Math.PI + 360) % 360, apart = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };
  const on = (t, d) => [c[0] + d * Math.sin(t * Math.PI / 180), c[1] - d * Math.cos(t * Math.PI / 180)];
  const cuts = [], ticks = [], leaders = [], arcs = [], rim = (p) => Math.abs(dist(p, c) - r) <= near;
  const divide = (p, w) => { const t = turn(p); if (!cuts.some((o) => apart(o.t, t) <= 0.3)) cuts.push({ t, width: w }); };
  for (const l of lines) {
    const [a, b] = [...l.points].sort((p, q) => dist(p, c) - dist(q, c)), from = dist(a, c), to = dist(b, c);
    if (from <= near && rim(b)) divide(b, l.width);
    else if (rim(a) && rim(b) && Math.abs(dist(a, b) - 2 * r) <= near) { divide(a, l.width); divide(b, l.width); }
    else if (to - from <= 10 && from > 0.9 * r && to <= r + 12 && apart(turn(a), turn(b)) <= 3) { if (!ticks.some((o) => apart(o.t, turn(b)) <= 0.5)) ticks.push({ t: turn(b), line: [a, b], width: l.width }); }
    else if (from <= r + near && to > r + 2) leaders.push({ tip: a, far: b, width: l.width });
    else if (to <= 0.12 * r) continue; // the centre's own mark
    else reasons.add("unread_mark");
  }
  for (const l of curves) {
    const d = dist(l.points[0], c);
    // A sector's outline along the rim, or the centre's own mark.
    if (l.points.every((p) => rim(p)) || l.points.every((p) => dist(p, c) <= 0.12 * r)) continue;
    if (d < 0.7 * r && d > 3 && l.points.every((p) => Math.abs(dist(p, c) - d) <= 0.06 * d + 0.4)) arcs.push(l);
    else reasons.add("unread_mark");
  }
  cuts.sort((a, b) => a.t - b.t);
  if (cuts.length && apart(cuts.at(-1).t, 360) <= 0.3) cuts.unshift({ ...cuts.pop(), t: 0 });
  const sectors = cuts.length < 2 ? [] : cuts.map(({ t }, i) => { const size = ((cuts[(i + 1) % cuts.length].t - t) + 360) % 360; return { key: "sector:" + (i + 1), from: t, size, middle: t + size / 2 }; });
  const at = (p) => { const t = turn(p); return sectors.find((s) => (t - s.from + 360) % 360 < s.size); };

  // 3. Shading: what is painted last at points of each sector.
  const wedge = (s) => { const steps = Math.ceil(s.size / 4); return [c, ...Array.from({ length: steps + 1 }, (_, i) => on(s.from + s.size * i / steps, r))]; };
  const over = (p, f) => f.parts.filter((own) => inside(p, own)).length % 2 === 1;
  const painted = fills.filter((f) => f.colour && Math.max(f.box[2] - f.box[0], f.box[3] - f.box[1]) > 6 && pointBox(c, f.box) <= r);
  if (painted.some((f) => f.cut)) reasons.add("unclear_shading");
  for (const s of sectors) {
    const seen = [0.2, 0.5, 0.8].flatMap((k) => [0.5, 0.75, 0.9].map((d) => fills.filter((f) => !f.cut && over(on(s.from + s.size * k, d * r), f)).at(-1)?.colour ?? ""));
    if (new Set(seen).size === 1) { if (seen[0]) s.colour = seen[0]; } else reasons.add("unclear_shading");
  }
  if (!sectors.length && painted.length) reasons.add("unclear_shading");
  // Hatching can be laid in several pieces that make up its sector together.
  const loose = new Set(hatched.filter((h) => pointBox(c, h.box) <= r && centre(h.box).every((v, i) => Math.abs(v - c[i]) < r)));
  for (const s of [...sectors].sort((a, b) => a.size - b.size)) {
    const room = boxOf(wedge(s)), own = [...loose].filter(({ box: b }) => b[0] >= room[0] - 1.5 && b[1] >= room[1] - 1.5 && b[2] <= room[2] + 1.5 && b[3] <= room[3] + 1.5);
    if (!own.length || !boxOf(own.flatMap(({ box: b }) => [[b[0], b[1]], [b[2], b[3]]])).every((v, i) => Math.abs(v - room[i]) <= 1.5)) continue;
    if (own.every((h) => h.parts.length)) s.hatch = own; else reasons.add("unclear_shading");
    for (const h of own) loose.delete(h);
  }
  if (loose.size) reasons.add("unclear_shading");

  // 4. Text: sizes in the angles, names in or beside the sectors, numbers round the rim.
  const links = [], link = (role, key, b) => links.push({ role, key, block: b });
  // Sizes printed on one line across two angles ("120° 135°") each go to the sector drawn that wide.
  const several = (words) => { const each = words.split(" ").map((one) => (SIZE.test(one) ? sectors.filter((s) => Math.abs(s.size - parseFloat(one)) <= 1) : [])); return each.length > 1 && each.every((found) => found.length === 1) ? each.flat() : null; };
  const outside = (b) => pointBox(c, b) > r - 1;
  for (const b of labels) {
    const words = printed(b), m = centre(b.box), leader = leaders.map((l) => ({ l, d: pointBox(l.far, b.box) })).sort((p, q) => p.d - q.d)[0];
    const tick = outside(b.box) && NUMBER.test(words) && ticks.map((one) => ({ one, d: pointBox(one.line[1], b.box) })).sort((p, q) => p.d - q.d)[0];
    if (several(words)) for (const s of several(words)) link("size", s.key, b);
    else if (tick && tick.d <= 10) { tick.one.label = words; tick.one.block = b; }
    else if (leader && leader.d <= 7 && sectors.length) {
      // A leader that stops on the rim points to the sector just inside it.
      const s = at(leader.l.tip);
      leader.l.used = true;
      link(SIZE.test(words) ? "size" : "label", s.key, b);
    } else if (ABOUT.test(words) || (b.box[3] <= c[1] - r && !sectors.length)) link("title", "", b);
    else if (dist(m, c) < r && sectors.length) link(SIZE.test(words) ? "size" : "label", at(m).key, b);
    else if (outside(b.box) && pointBox(c, b.box) <= r + 12 && sectors.length) link(SIZE.test(words) ? "size" : "label", at(m).key, b);
    else { reasons.add("unlinked_label"); link("label", "", b); }
  }
  // A leader can end at a name left loose beside the figure.
  const claims = [];
  for (const l of leaders) if (!l.used && sectors.length) {
    const near = others.filter((b) => !b.owner && !claims.includes(b) && b.box && printed(b) && printed(b).length <= 40 && pointBox(l.far, b.box) <= 7);
    if (near.length !== 1) continue;
    l.used = true;
    claims.push(near[0]);
    link("label", at(l.tip).key, near[0]);
  }
  if (leaders.some((l) => !l.used)) reasons.add("unread_mark");
  ticks.sort((a, b) => a.t - b.t);
  ticks.forEach((one, i) => { one.key = "tick:" + (i + 1); if (one.block) link("tick", one.key, one.block); });

  const dot = fills.find((f) => f.colour && Math.max(f.box[2] - f.box[0], f.box[3] - f.box[1]) <= 6 && dist(centre(f.box), c) <= near);
  // Unspoken, it is a pie only when all is read and each of three or more
  // sectors has its name in it, or words beside it: else it can be geometry.
  // Equal sectors are a divided dish or a spinner.
  const named = (s) => links.some(({ role, key, block: b }) => role === "label" && key === s.key && (dist(centre(b.box), c) < r || /\p{L}{3}/u.test(printed(b))));
  if (!spoken && (reasons.size || sectors.length < 3 || !sectors.every(named) || sectors.every((s) => Math.abs(s.size - sectors[0].size) <= 6))) return null;
  const value = {
    sectors: sectors.map((s) => ({ key: s.key, from: r1(s.from), size: r1(s.size), ...(s.hatch ? { shading: "hatched" } : s.colour ? { shading: s.colour } : {}) })),
    ...(sectors.length ? {} : { empty: true, ...(cuts.length ? { start: r1(cuts[0].t) } : {}) }),
    ...(ticks.length ? { ticks: ticks.map((one) => ({ key: one.key, at: r1(one.t), ...(one.label ? { label: one.label } : {}) })) } : {}),
    ...(reasons.size ? { unrepresented: [{ key: "pie", reasons: [...reasons] }] } : {}),
    layout: {
      page, box: block.box.map(r1), centre: point(c), radius: r1(r), width: r1(width),
      lines: cuts.map((one) => ({ line: [point(c), point(on(one.t, r))], width: r1(one.width) })),
      ...(dot ? { dot: r1((dot.box[2] - dot.box[0]) / 2) } : {}),
      ...(arcs.length ? { arcs: arcs.map((l) => ({ line: l.points.map(point), width: r1(l.width) })) } : {}),
      ...(leaders.length ? { leaders: leaders.map((l) => ({ line: [point(l.tip), point(l.far)], width: r1(l.width) })) } : {}),
      ...(ticks.length ? { ticks: Object.fromEntries(ticks.map((one) => [one.key, { line: one.line.map(point), width: r1(one.width) }])) } : {}),
      ...(sectors.some((s) => s.hatch) ? { hatching: Object.fromEntries(sectors.filter((s) => s.hatch).map((s) => [s.key, s.hatch.flatMap((h) => h.parts.map((l) => ({ line: [point(l[0]), point(l.at(-1))], width: r1(h.width) })))])) } : {}),
    },
  };
  return { value, links, claims, completeness: reasons.size ? "partial" : "complete" };
}
