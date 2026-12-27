// Magnetic and electric field diagrams (schema/native-formats.md §5 "field"):
// magnets with their poles, charged plates and spheres, wires seen end-on or
// through a card, the field lines around them with their arrowheads, and
// plotting compasses. Coils, motors and apparatus in perspective leave the
// figure alone (null); what cannot be explained is listed under `unrepresented`.
// Pure: page paths and blocks in, a "field" value out. Nothing is judged: a
// wrong pattern offered as an option is read as it is drawn.
import { paintColour, subpaths, white } from "./chart-series.js";
import { boxBox, boxOf, centre, dist, plain, point, pointBox, r1, segDist } from "./circuit.js";

export const minus = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
export const unit = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l]; };
export const inside = (p, corners) => corners.reduce((odd, [ax, ay], i) => { const [bx, by] = corners[(i + 1) % corners.length]; return (ay > p[1]) !== (by > p[1]) && p[0] < (bx - ax) * (p[1] - ay) / (by - ay) + ax ? !odd : odd; }, false);
export const lineDist = (p, points) => { let least = Infinity; for (let i = 1; i < points.length; i++) least = Math.min(least, segDist(p, points[i - 1], points[i])); return least; };
export const lengthOf = (points) => points.slice(1).reduce((sum, p, i) => sum + dist(p, points[i]), 0);
export const facing = (v) => (Math.round(Math.atan2(-v[1], v[0]) * 180 / Math.PI) + 360) % 360;
export const straight = (points) => points.length > 1 && points.every((p) => segDist(p, points[0], points.at(-1)) <= 0.6);
const reach = (p, thing) => (thing.at ? Math.max(0, dist(p, thing.at) - thing.r) : inside(p, thing.points) ? 0 : lineDist(p, [...thing.points, thing.points[0]]));
const middleOf = (thing) => thing.at ?? centre(boxOf(thing.points));

// The two barbs and the tip of an open head, which a card in perspective skews; or null.
export const barbs = (points) => {
  const [a, b] = [points[0], points.at(-1)], tip = points.slice(1, -1).sort((p, q) => segDist(q, a, b) - segDist(p, a, b))[0];
  if (!tip || points.length > 9) return null;
  const [u, v] = [dist(a, tip), dist(b, tip)], fold = dot(unit(minus(a, tip)), unit(minus(b, tip)));
  return Math.min(u, v) >= 2 && Math.max(u, v) <= 2.2 * Math.min(u, v) && fold > -0.6 && fold < 0.95 && points.every((p) => Math.min(segDist(p, a, tip), segDist(p, b, tip)) <= 0.6) ? [a, tip, b] : null;
};
// How far a line runs from a box.
export const boxLine = (points, box) => { let least = Infinity; for (let i = 1; i < points.length; i++) for (let k = 0; k <= 12; k++) least = Math.min(least, pointBox([0, 1].map((n) => points[i - 1][n] + (points[i][n] - points[i - 1][n]) * k / 12), box)); return least; };

const ABOUT = /magnet|\bfield\b|compass|\belectric|charge|current|iron filings/i;
const SIGN = /^[+＋–−-](?:\s?[+＋–−-])*$/;

export function fieldDiagram(block, page, owned, text, paths, excluded, images = [], others = []) {
  const [x0, y0, x1, y1] = block.box, frame = [x0 - 3, y0 - 3, x1 + 3, y1 + 3], printed = (b) => String(text.get(b) ?? "").replace(/\s+/g, " ").trim();
  const labels = owned.filter((b) => b.kind !== "response_space" && b.box && printed(b));
  if (![...labels, ...others].some((b) => ABOUT.test(printed(b)))) return null;
  if (images.some((image) => { const box = "visibleBox" in image ? image.visibleBox : image.bbox; return box && boxBox(box, block.box) === 0; })) return null;

  // 1. Ink: closed shapes, heads, dots, and open lines. One path may draw several figures.
  const heads = [], dots = [], circles = [], quads = [], loops = [], shades = [], covers = [], masks = [], reasons = new Set();
  let lines = [];
  for (const path of paths) {
    if (excluded.has(path.seqno) || path.paint === "endPath" || !path.bbox || boxBox(path.bbox, frame) !== 0) continue;
    // White paint hides what is drawn before it: a body over its field lines, a line broken where another passes in front.
    if (white(path)) { for (const points of subpaths(path)) if (points.length > 1) (path.paint === "stroke" ? masks : covers).push({ points: plain(points), box: boxOf(points), width: path.lineWidth ?? 0, order: path.seqno }); continue; }
    const width = path.lineWidth ?? 0, fill = path.paint !== "stroke", colour = fill ? paintColour(path) : null, dark = colour && parseInt(colour.slice(1, 3), 16) < 90;
    if (!fill && width < 0.05) continue;
    // A very thick stroke is a painted body, such as a bent magnet, not a line.
    if (!fill && width > 5) { reasons.add("unread_shape"); continue; }
    for (const points of subpaths(path)) {
      const box = boxOf(points), w = box[2] - box[0], h = box[3] - box[1], most = Math.max(w, h);
      if (box[2] < frame[0] || box[3] < frame[1] || box[0] > frame[2] || box[1] > frame[3] || most <= 0.2) continue;
      if (box[0] < frame[0] || box[1] < frame[1] || box[2] > frame[2] || box[3] > frame[3]) return null;
      const closed = dist(points[0], points.at(-1)) <= 0.8, shape = plain(points), corners = closed ? shape.slice(0, -1) : shape, even = Math.abs(w - h) <= 0.04 * most + 0.4;
      if (fill) {
        if (most <= 14 && corners.length === 3 && dark) heads.push({ points: corners });
        else if (points.curved && even && most <= 7 && dark) dots.push({ at: centre(box), r: most / 2, colour });
        else if (points.curved && even) shades.push({ at: centre(box), r: most / 2, colour });
        else if (corners.length === 4) shades.push({ points: corners, colour });
        else if (corners.length > 2) return null;
      } else if (closed && points.curved && even && most <= 60) circles.push({ at: centre(box), r: most / 2, width, points });
      else if (closed && points.curved) loops.push({ points, width, loop: true, order: path.seqno });
      else if (closed && corners.length === 4) quads.push({ points: corners, width });
      else if (!points.curved && shape.length === 4 && !closed && [1, 2].every((i) => Math.abs(dot(unit(minus(shape[i], shape[i - 1])), unit(minus(shape[i + 1], shape[i])))) <= 0.05) && Math.abs(dist(shape[0], shape[1]) - dist(shape[2], shape[3])) <= 1) quads.push({ points: shape, width, open: true });
      else if (closed && !points.curved && corners.length === 3 && most <= 14) heads.push({ points: corners });
      else if (!closed && most <= 13 && barbs(points)) heads.push({ points: barbs(points), open: true });
      else if (closed && !points.curved && corners.length > 4) return null;
      else lines.push({ order: path.seqno, points: points.curved ? points : shape, width, curved: Boolean(points.curved), dashed: Boolean(path.dash?.length) });
    }
  }
  if (lines.length > 90 || quads.length > 12) return null;
  for (const list of [circles, quads, loops]) for (let i = list.length - 1; i > 0; i--) if (list.slice(0, i).some((o) => (o.at ? dist(o.at, list[i].at) <= 0.6 && Math.abs(o.r - list[i].r) <= 0.6 : o.points.length === list[i].points.length && o.points.every((p) => list[i].points.some((q) => dist(p, q) <= 0.8))))) list.splice(i, 1);

  // Rings round one middle: two close together are the rim of a compass, others are field lines.
  const rim = (c) => c.r >= 6 && (c.at && lines.filter((l) => l.points.length === 2 && l.points.every((p) => dist(p, c.at) <= c.r + 0.8) && segDist(c.at, ...l.points) <= 0.2 * c.r && lengthOf(l.points) >= 0.6 * c.r).length === 1);
  circles.sort((p, q) => p.r - q.r);
  for (const c of [...circles]) {
    if (rim(c)) { for (const o of [...circles]) if (o !== c && o.r > c.r && dist(o.at, c.at) <= 1 && o.r - c.r <= 4) { c.ring = o.r; circles.splice(circles.indexOf(o), 1); } continue; }
    if (!circles.includes(c)) continue;
    const within = [...circles, ...dots].some((o) => o !== c && o.r < c.r / 1.25 && dist(o.at, c.at) < c.r && (dist(o.at, c.at) > 1.2 || o.r > 0.6 * c.r || c.r > 12)), sign = labels.some((b) => /^[A-Z]$|^[+＋–−-]/.test(printed(b)) && dist(centre(b.box), c.at) <= 0.6 * c.r);
    if (within || (c.r > 14 && !sign)) { circles.splice(circles.indexOf(c), 1); loops.push({ points: c.points, width: c.width, loop: true, at: c.at, r: c.r }); }
  }

  // 2. Small signs: a cross or a dot in a circle is a wire seen end-on.
  const sources = [];
  for (const c of circles) {
    c.colour = shades.find((s) => s.at && dist(s.at, c.at) <= 1 && Math.abs(s.r - c.r) <= 1)?.colour;
    const strokes = lines.filter((l) => l.points.length === 2 && l.points.every((p) => dist(p, c.at) <= c.r + 0.8) && segDist(c.at, ...l.points) <= 0.8 && Math.abs(dist(l.points[0], c.at) - dist(l.points[1], c.at)) <= 1.2);
    const spot = dots.find((d) => dist(d.at, c.at) <= 1.2 && d.r < 0.6 * c.r);
    if (c.r <= 12 && strokes.length === 2 && Math.abs(cross(unit(minus(...strokes[0].points)), unit(minus(...strokes[1].points)))) > 0.9) Object.assign(c, { kind: "wire", current: "in", ink: strokes.map((l) => l.points) });
    else if (c.r <= 12 && spot) Object.assign(c, { kind: "wire", current: "out", spot });
    else c.kind = "circle";
    lines = lines.filter((l) => !c.ink || !strokes.includes(l));
    if (c.spot) dots.splice(dots.indexOf(spot), 1);
    sources.push(c);
  }

  // 3. Lines that run on into each other are one; dashes in one row are one line.
  for (let i = 0; i < lines.length; i++) for (let j = lines.length - 1; j > i; j--) {
    const [l, m] = [lines[i], lines[j]];
    if (Math.abs(l.width - m.width) > 0.15) continue;
    const joins = [[l.points.at(-1), m.points[0], 0, 0], [l.points.at(-1), m.points.at(-1), 0, 1], [l.points[0], m.points.at(-1), 1, 1], [l.points[0], m.points[0], 1, 0]].sort((p, q) => dist(p[0], p[1]) - dist(q[0], q[1]));
    const [p, q, turnL, turnM] = joins[0], gap = dist(p, q), a = turnL ? [...l.points].reverse() : l.points, b = turnM ? [...m.points].reverse() : m.points;
    const u = unit(minus(a.at(-1), a.at(-2))), v = unit(minus(b[1], b[0])), smooth = dot(u, v) > 0.94;
    const dashes = gap > 0.6 && gap <= 4 && lengthOf(l.points) + lengthOf(m.points) > 0 && Math.min(lengthOf(l.points), lengthOf(m.points)) <= 6 && Math.abs(cross(u, minus(q, p))) <= 0.9 && dot(u, minus(q, p)) > 0;
    if (!smooth || !(gap <= 0.6 || dashes) || lines.some((o) => o !== l && o !== m && gap <= 0.6 && [o.points[0], o.points.at(-1)].some((e) => dist(e, p) <= 0.6))) continue;
    lines[i] = { ...l, points: [...a, ...b.slice(gap <= 0.1 ? 1 : 0)], curved: l.curved || m.curved, dashed: l.dashed || m.dashed || dashes };
    lines.splice(j, 1); i = -1; break;
  }
  lines = lines.filter((l) => { const closes = l.points.length > 6 && dist(l.points[0], l.points.at(-1)) <= (l.dashed ? 4 : 0.8); if (closes) loops.push({ ...l, loop: true }); return !closes; });

  // 4. Heads: each says which way its line runs.
  const all = [...lines, ...loops];
  heads.splice(0, heads.length, ...heads.filter((head, i) => !heads.slice(0, i).some((o) => dist(centre(boxOf(o.points)), centre(boxOf(head.points))) <= 1)));
  for (const head of heads) {
    const [a, b, c] = head.points, sides = [dist(a, b), dist(b, c), dist(c, a)].sort((p, q) => p - q), skew = sides[1] - sides[0] > 0.8 && sides[2] - sides[1] > 0.8;
    const tip = head.open ? b : skew ? [a, b, c].map((p) => ({ p, d: Math.min(...all.map((l) => lineDist(p, l.points))) })).sort((p, q) => p.d - q.d)[0].p : [a, b, c].map((p, i, own) => ({ p, d: Math.abs(dist(p, own[(i + 1) % 3]) - dist(p, own[(i + 2) % 3])), far: dist(p, own[(i + 1) % 3]) })).sort((p, q) => Math.round(p.d - q.d) || q.far - p.far)[0].p;
    const back = head.points.filter((p) => p !== tip), base = [(back[0][0] + back[1][0]) / 2, (back[0][1] + back[1][1]) / 2], way = unit(minus(tip, base));
    const [best] = all.map((l) => ({ l, d: Math.min(lineDist(tip, l.points), lineDist(base, l.points)) + 0.2 * Math.max(lineDist(tip, l.points), lineDist(base, l.points)), ends: !l.loop && [l.points[0], l.points.at(-1)].some((p) => Math.min(dist(p, base), dist(p, tip)) <= (l.dashed ? 4 : 1.5)) ? (l.dashed ? 5 : 2.5) : 0 })).filter(({ d, ends }) => d - ends <= 2.6).sort((p, q) => p.d - p.ends - q.d + q.ends);
    if (!best) { reasons.add("unread_shape"); continue; }
    const { l } = best, near = l.points.slice(1).map((p, i) => ({ v: unit(minus(p, l.points[i])), d: segDist(lineDist(tip, l.points) < lineDist(base, l.points) - 0.5 ? tip : base, p, l.points[i]) })).sort((p, q) => p.d - q.d)[0];
    const lean = dot(near.v, way);
    if (Math.abs(lean) < 0.7) { reasons.add("unread_shape"); continue; }
    (l.heads ??= []).push({ points: head.points, ...(head.open ? { open: true } : {}), at: tip, forward: lean > 0 });
    // A line that stops at the back of its head runs on to the point.
    for (const k of l.loop || head.open ? [] : [0, l.points.length - 1]) if (dist(l.points[k], tip) <= 12 && dist(l.points[k], base) <= (l.dashed ? 4 : 2.6)) l.points = k ? [...l.points, tip] : [tip, ...l.points];
  }
  for (const l of all) if (l.heads) {
    const runs = new Set(l.heads.map((head) => head.forward));
    if (runs.size > 1) l.both = true; else if (!l.heads[0].forward) l.points = [...l.points].reverse();
  }

  // A ring with no arrow and nothing in it is a body, not a field line.
  for (const l of [...loops]) if (l.r && !l.heads && !sources.some((s) => dist(s.at, l.at) < l.r) && !loops.some((o) => o !== l && o.r && dist(o.at, l.at) <= 1.2)) { loops.splice(loops.indexOf(l), 1); sources.push({ at: l.at, r: l.r, width: l.width, kind: "circle" }); }

  // 5. A circle with one arrow or needle across it is a plotting compass.
  const compasses = [];
  for (const c of [...sources]) {
    const needle = c.kind === "circle" && c.r >= 6 && lines.filter((l) => l.points.every((p) => dist(p, c.at) <= c.r + 0.8));
    if (needle?.length !== 1 || needle[0].heads?.length !== 1 || !straight(needle[0].points)) continue;
    compasses.push({ ...c, needle: needle[0] });
    sources.splice(sources.indexOf(c), 1); lines.splice(lines.indexOf(needle[0]), 1);
  }

  // 6. Magnets, plates, blocks and cards.
  const open = new Set(labels), links = [], give = (role, b, one) => { links.push({ role, b, one }); open.delete(b); };
  for (const q of quads) {
    const [a, b, c] = q.points, sides = [dist(a, b), dist(b, c)], square = Math.abs(dot(unit(minus(b, a)), unit(minus(c, b)))) <= 0.05;
    q.colour = shades.find((s) => s.points && s.points.every((p) => q.points.some((o) => dist(o, p) <= 1.2)))?.colour;
    q.painted = q.colour ? [] : shades.filter((s) => s.points?.every((p) => reach(p, q) <= 1.2));
    q.kind = !square ? "card" : Math.min(...sides) <= 6 && Math.max(...sides) >= 5 * Math.min(...sides) ? "plate" : "block";
    q.long = sides[0] >= sides[1] ? unit(minus(b, a)) : unit(minus(c, b));
    sources.push(q);
  }
  // Two blocks side by side with a pole each are one magnet's halves; a line across a block halves it.
  const end = (thing, p) => { const v = minus(p, middleOf(thing)), box = boxOf(thing.points), t = [v[0] / (box[2] - box[0]), v[1] / (box[3] - box[1])]; return Math.abs(t[0]) >= Math.abs(t[1]) ? (t[0] < 0 ? "left" : "right") : t[1] < 0 ? "top" : "bottom"; };
  for (const b of [...open]) if (/^[NS]$/.test(printed(b))) {
    const at = centre(b.box), [thing] = quads.filter((q) => q.kind === "block" || q.kind === "magnet").map((q) => ({ q, d: reach(at, q) })).filter(({ d }) => d <= 9).sort((p, q) => p.d - q.d);
    if (!thing) continue;
    (thing.q.found ??= []).push({ name: printed(b), at }); thing.q.kind = "magnet"; give("pole", b, thing.q);
  }
  // A pole and the name of a place printed close together are one text, "P S".
  const places = [];
  for (const b of [...open]) if (/^(?:[A-Z] [NS]|[NS] [A-Z])$/.test(printed(b))) {
    const [bx0, by0, bx1, by1] = b.box, y = (by0 + by1) / 2, half = Math.min((by1 - by0) / 3, (bx1 - bx0) / 4), ends = [[bx0 + half, y], [bx1 - half, y]], names = printed(b).split(" ");
    const [hit] = ends.flatMap((at, i) => quads.filter((q) => /^[NS]$/.test(names[i]) && (q.kind === "block" || q.kind === "magnet") && reach(at, q) === 0 && reach(ends[1 - i], q) > 0).map((q) => ({ i, q })));
    if (!hit) continue;
    (hit.q.found ??= []).push({ name: names[hit.i], at: ends[hit.i] }); hit.q.kind = "magnet"; give("pole", b, hit.q);
    // The place's own letter is often a text of its own as well.
    const at = ends[1 - hit.i], own = [...open].find((o) => printed(o) === names[1 - hit.i] && pointBox(at, o.box) <= 2), spot = own ? { at } : { at, name: names[1 - hit.i] };
    places.push(spot); if (own) give("label", own, spot);
  }
  for (const q of quads) if (q.found) {
    q.poles = q.found.length === 1 && reach(q.found[0].at, q) === 0 && dist(q.found[0].at, middleOf(q)) <= 0.12 * lengthOf(q.points) / 2 ? { all: q.found[0].name } : Object.fromEntries(q.found.map(({ name, at }) => [end(q, at), name]));
    const parts = lines.filter((l) => l.points.length === 2 && !l.heads && l.points.every((p) => reach(p, q) <= 0.8 && lineDist(p, [...q.points, q.points[0]]) <= 0.8));
    q.ink = parts.map((l) => l.points); lines = lines.filter((l) => !parts.includes(l));
  }
  for (const b of [...open]) if (SIGN.test(printed(b))) {
    const at = centre(b.box), [thing] = [...sources.filter((s) => s.kind !== "card" && s.kind !== "magnet" && s.kind !== "wire"), ...dots].map((s) => ({ s, d: reach(at, s) })).filter(({ d }) => d <= 12).sort((p, q) => p.d - q.d);
    if (!thing) continue;
    const { s } = thing, sign = /[+＋]/.test(printed(b)) ? "+" : "-";
    if (dots.includes(s)) { dots.splice(dots.indexOf(s), 1); sources.push(Object.assign(s, { solid: true })); }
    if (!s.points) s.kind = "charge";
    s.signs = new Set([...(s.signs ?? []), sign]); give("sign", b, s);
  }
  // A plate drawn as one line, with its signs along it.
  const rows = new Map();
  for (const b of [...open]) if (SIGN.test(printed(b))) {
    const [l] = lines.filter((one) => !one.heads && straight(one.points) && boxLine(one.points, b.box) <= 8).sort((p, q) => boxLine(p.points, b.box) - boxLine(q.points, b.box));
    if (l) rows.set(l, [...(rows.get(l) ?? []), b]);
  }
  for (const [l, own] of rows) if (own.length > 1) {
    const plate = { points: [l.points[0], l.points.at(-1)], open: true, width: l.width, kind: "plate", signs: new Set(own.map((b) => (/[+＋]/.test(printed(b)) ? "+" : "-"))) };
    sources.push(plate); lines.splice(lines.indexOf(l), 1);
    for (const b of own) give("sign", b, plate);
  }
  for (const s of sources) if (s.signs?.size === 1) [s.sign] = s.signs;
  // Lone dots: a charge or a place, named beside it.
  for (const d of dots) sources.push(Object.assign(d, { kind: "point", solid: true }));

  // 7. Leaders to a name, then names beside things.
  const things = [...sources, ...compasses];
  for (const l of [...lines]) if (l.points.length === 2 && l.width <= 0.75 && !l.heads) {
    const found = [0, 1].map((i) => {
      const [label] = [...open].map((b) => ({ b, d: pointBox(l.points[i], b.box) })).filter(({ d }) => d <= 8).sort((p, q) => p.d - q.d), foot = l.points[1 - i];
      const [thing] = label ? [...things.map((s) => ({ s, d: reach(foot, s) - 0.5 })), ...[...lines, ...loops].filter((o) => o !== l).map((s) => ({ s, d: lineDist(foot, s.points) }))].filter(({ d }) => d <= 2).sort((p, q) => p.d - q.d) : [];
      return thing && { b: label.b, s: thing.s };
    }).find(Boolean);
    if (found) { give("label", found.b, found.s); (found.s.leaders ??= []).push(l); lines.splice(lines.indexOf(l), 1); }
  }
  // Two letters inside one block name its ends.
  for (const q of quads) if (q.kind === "block" || q.kind === "magnet") {
    const own = [...open].filter((b) => /^[A-Z]$/.test(printed(b)) && reach(centre(b.box), q) === 0);
    if (own.length > 1) for (const b of own) { const spot = { at: centre(b.box), on: q, end: end(q, centre(b.box)) }; places.push(spot); give("label", b, spot); }
  }
  // A thin line to a text kept outside the figure: that text, with its next lines, is the name.
  const claims = [];
  for (const l of [...lines]) if (l.points.length === 2 && l.width <= 0.75 && !l.heads) {
    const foot = [0, 1].find((i) => others.some((b) => b.box && printed(b) && pointBox(l.points[i], b.box) <= 5)), [thing] = foot == null ? [] : things.filter((s) => reach(l.points[1 - foot], s) <= 2);
    if (!thing) continue;
    const own = [others.filter((b) => b.box && printed(b)).sort((p, q) => pointBox(l.points[foot], p.box) - pointBox(l.points[foot], q.box))[0]];
    for (let more = true; more;) { more = others.find((b) => b.box && printed(b) && !own.includes(b) && own.some((o) => Math.abs(b.box[0] - o.box[0]) <= 2 && Math.min(Math.abs(b.box[1] - o.box[3]), Math.abs(o.box[1] - b.box[3])) <= 0.5 * (o.box[3] - o.box[1]))); if (more) own.push(more); }
    // Only a short name beside the drawing, not a sentence of the question.
    if (own.length > 3 || own.some((b) => b.owner || b.box[2] - b.box[0] > 0.6 * (x1 - x0))) reasons.add("unlinked_label");
    else for (const b of own.sort((p, q) => p.box[1] - q.box[1])) { claims.push(b); give("label", b, thing); }
    (thing.leaders ??= []).push(l); lines.splice(lines.indexOf(l), 1);
  }
  const fits = [];
  for (const b of open) {
    const c = centre(b.box);
    for (const s of things) { const d = s.at ? Math.max(0, pointBox(s.at, b.box) - s.r) : inside(c, s.points) ? 0 : Math.min(...s.points.map((p, i) => segDist(c, p, s.points[(i + 1) % s.points.length]))) - Math.min(b.box[2] - b.box[0], b.box[3] - b.box[1]) / 2; if (d <= (/^[A-Z]$/.test(printed(b)) ? 14 : 9) && s.kind !== "card") fits.push({ b, s, d: Math.max(0, d) }); }
    // A capital names a line at its free end, or a dashed path; elsewhere it is a place.
    const free = (s) => !s.loop && [s.points[0], s.points.at(-1)].some((p) => pointBox(p, b.box) <= 9 && !sources.some((o) => o.kind !== "card" && reach(p, o) <= 2.5));
    for (const s of [...lines, ...loops]) { const d = boxLine(s.points, b.box), word = /[a-z]{4}/.test(printed(b)); if (d <= 9 && (word || (/^[A-Z]$/.test(printed(b)) && (s.dashed || free(s))))) fits.push({ b, s, d: d + (word ? 1 : s.dashed ? 3 : 6) }); }
  }
  const named = new Set();
  for (const { b, s } of fits.sort((p, q) => p.d - q.d)) if (open.has(b) && !named.has(s)) { named.add(s); give("label", b, s); }
  // The word "key", and what it explains beside or below it.
  for (const b of [...open]) if (/^key:?$/i.test(printed(b))) { give("label", b, { key: "figure" }); for (const s of sources) if (s.at && s.at[1] > b.box[1] && s.at[0] > b.box[0] - 40 && links.some(({ one }) => one === s)) s.legend = true; }
  // A capital by itself among the lines names the place where it stands.
  for (const b of [...open]) if (/^[A-Z]$/.test(printed(b)) && pointBox(centre(b.box), block.box) === 0) { const spot = { at: centre(b.box) }; places.push(spot); give("label", b, spot); }
  if (open.size) reasons.add("unlinked_label");
  if (shades.some((s) => s.colour !== "#000000" && !(s.points ? quads.some((q) => (q.colour && s.points.every((p) => reach(p, q) <= 1.2)) || q.painted.includes(s)) : [...sources, ...compasses].some((c) => c.at && dist(c.at, s.at) <= 1 && Math.abs(c.r - s.r) <= 1)))) reasons.add("unread_shape");

  // 8. Where each line begins, ends or goes round; a line that does neither and has no arrow is not a field line.
  const holds = (p) => sources.filter((s) => s.kind !== "card").map((s) => ({ s, d: reach(p, s) })).filter(({ d }) => d <= 2.5).sort((p1, q1) => p1.d - q1.d)[0]?.s;
  let stray = 0;
  const leads = [];
  for (const l of [...lines]) {
    l.from = holds(l.points[0]); l.to = holds(l.points.at(-1));
    // A bare line from a plate or a charge to nothing is the wire or thread it hangs on.
    const [one] = [l.from, l.to].filter(Boolean);
    if (!l.heads && straight(l.points) && Boolean(l.from) !== Boolean(l.to) && ["plate", "charge", "circle"].includes(one.kind)) { leads.push({ l, of: one }); lines.splice(lines.indexOf(l), 1); continue; }
    if (!l.heads && !l.from && !l.to && !links.some(({ one }) => one === l)) stray++; }
  // Options may print the pattern round a wire or a charge without its arrows.
  if (stray && stray <= 8 && lines.length <= 8 && sources.some((s) => s.kind === "wire" || s.kind === "charge")) stray = 0;
  if (stray) reasons.add("unread_line");
  for (const l of loops) l.around = sources.filter((s) => s.kind !== "card" && s.kind !== "point" && inside(middleOf(s), l.points));

  // 9. Whether this is a field diagram at all.
  const is = (kind) => sources.filter((s) => s.kind === kind), drawn = [...lines, ...loops], arrowed = drawn.filter((l) => l.heads), both = is("magnet").filter((m) => ["N", "S"].every((p) => Object.values(m.poles).includes(p)));
  const known = both.length || is("magnet").length > 1 || (is("wire").length && drawn.length) || compasses.length || (is("charge").length && (is("charge").length > 1 || arrowed.length)) || (is("plate").length > 1 && arrowed.length) || (is("card").length === 1 && loops.length) ||
    arrowed.filter((l) => l.from || l.to || labels.some((b) => /field lines?/i.test(printed(b)))).length > 2;
  if (!known || !(drawn.length || both.length > 1 || compasses.length || is("magnet").length > 1) || stray > 2 || reasons.size > 2 || open.size > 2) return null;
  if (is("block").length > 3 || is("card").length > 1 || is("circle").length > 4 || loops.some((l) => !l.heads && !l.around.length && !is("card").length && !is("wire").length)) return null;
  // Meters and coils belong to apparatus.
  if (links.some(({ b, one }) => /^(?:[VAG]|coil|.*voltmeter|solenoid)$/i.test(printed(b)) && (one.kind === "circle" || one.loop))) return null;

  // What is painted over a line: the bodies it runs behind, and the white strokes that break it.
  const before = (l, order) => l.order != null && order > l.order;
  for (const s of sources) {
    const own = s.at ? [s.at[0] - s.r, s.at[1] - s.r, s.at[0] + s.r, s.at[1] + s.r] : boxOf(s.points);
    if (covers.some((c) => c.box.every((v, i) => Math.abs(v - own[i]) <= 1.2) && drawn.some((l) => before(l, c.order) && l.points.some((p) => (s.at ? dist(p, s.at) < s.r - 1 : inside(p, s.points) && lineDist(p, [...s.points, s.points[0]]) > 1))))) s.cover = true;
  }
  const breaks = masks.filter((m) => m.width >= 1 && drawn.some((l) => before(l, m.order) && lineDist(centre(m.box), l.points) <= 2.5));
  for (const m of breaks) for (const l of drawn) if (before(l, m.order) && lineDist(centre(m.box), l.points) <= 2.5) l.under = true;
  // Names printed over a line stand clear of it.
  const clear = labels.filter((b) => !/^[NS]$/.test(printed(b)) && drawn.some((l) => boxLine(l.points, [b.box[0] + 1, b.box[1] + 1.5, b.box[2] - 1, b.box[3] - 1.5]) === 0)).map((b) => b.box.map(r1));

  // 10. The value: keys in reading order, and the drawing.
  const order = (list, at) => list.sort((p, q) => Math.round((at(p)[1] - at(q)[1]) / 6) || at(p)[0] - at(q)[0]);
  order(sources, middleOf); order(compasses, (c) => c.at); order(drawn, (l) => centre(boxOf(l.points)));
  const count = {};
  for (const s of sources) s.key = `${s.kind}:${count[s.kind] = (count[s.kind] ?? 0) + 1}`;
  order(places, (p) => p.at); places.forEach((p, i) => { p.key = `place:${i + 1}`; });
  compasses.forEach((c, i) => { c.key = `compass:${i + 1}`; }); drawn.forEach((l, i) => { l.key = `line:${i + 1}`; });
  const pole = (s, p) => { const name = s?.poles && (s.poles.all ?? s.poles[Object.keys(s.poles).sort((a, b) => dist(edge(s, a), p) - dist(edge(s, b), p))[0]]); return name ? { pole: name } : {}; };
  const edge = (s, side) => { const [a, b, c, d] = boxOf(s.points); return { left: [a, (b + d) / 2], right: [c, (b + d) / 2], top: [(a + c) / 2, b], bottom: [(a + c) / 2, d] }[side] ?? middleOf(s); };
  const place = (s, p) => ({ of: s.key, ...pole(s, p) });
  const turn = (points) => (points.slice(1).reduce((sum, p, i) => sum + cross(points[i], p), 0) > 0 ? "clockwise" : "anticlockwise");
  const says = (l) => ({ key: l.key, shape: l.loop ? "loop" : straight(l.points) ? "straight" : "curved",
    ...(l.loop ? { ...(l.around.length ? { around: l.around.map((s) => s.key) } : {}), ...(l.heads && !l.both ? { turn: turn(l.points) } : {}) }
      : { ...(l.from ? { from: place(l.from, l.points[0]) } : {}), ...(l.to ? { to: place(l.to, l.points.at(-1)) } : {}), ...(straight(l.points) ? (l.heads && !l.both ? { direction: facing(minus(l.points.at(-1), l.points[0])) } : { slope: facing(minus(l.points.at(-1), l.points[0])) % 180 }) : {}) }),
    ...(l.heads ? (l.both ? { arrows: "both ways" } : {}) : { arrows: "none" }), ...(l.dashed ? { dashed: true } : {}) });
  const ink = (l) => ({ line: l.points.map(point), width: r1(l.width), ...(l.curved ? { curved: true } : {}), ...(l.dashed ? { dashed: true } : {}), ...(l.under ? { under: true } : {}), ...(l.heads ? { heads: l.heads.map((h) => ({ points: h.points.map(point), ...(h.open ? { open: true } : {}) })) } : {}) });
  const body = (s) => ({ ...(s.at ? { at: point(s.at), radius: r1(s.r) } : { points: s.points.map(point), ...(s.open ? { open: true } : {}) }), ...(s.solid ? { solid: true } : { width: r1(s.width) }), ...(s.cover ? { cover: true } : {}), ...(s.colour && !s.solid ? { colour: s.colour } : {}),
    ...(s.painted?.length ? { painted: s.painted.map(({ points, colour }) => ({ points: points.map(point), colour })) } : {}), ...(s.ink?.length ? { ink: s.ink.map((l) => l.map(point)) } : {}), ...(s.spot ? { spot: r1(s.spot.r) } : {}) });
  const leaders = [...things, ...drawn].flatMap((s) => s.leaders ?? []), each = (list, make) => Object.fromEntries(list.map((one) => [one.key, make(one)]));
  const value = {
    sources: sources.map((s) => ({ key: s.key, kind: s.kind, ...(s.poles ? { poles: s.poles } : {}), ...(s.current ? { current: s.current } : {}), ...(s.sign ? { sign: s.sign } : {}), ...(s.legend ? { in_key: true } : {}) })),
    lines: drawn.map(says),
    ...(places.length ? { places: places.map(({ key, name, on, end: side }) => ({ key, ...(name ? { name } : {}), ...(on ? { on: on.key, end: side } : {}) })) } : {}),
    ...(leads.length ? { leads: leads.map(({ of }, i) => ({ key: `lead:${i + 1}`, of: of.key })) } : {}),
    ...(compasses.length ? { compasses: compasses.map((c) => ({ key: c.key, direction: facing(minus(c.needle.points.at(-1), c.needle.points[0])) })) } : {}),
    ...(reasons.size ? { unrepresented: [{ key: "field", reasons: [...reasons] }] } : {}),
    layout: { page, box: block.box.map(r1), sources: each(sources, body), lines: each(drawn, ink), ...(compasses.length ? { compasses: each(compasses, (c) => ({ ...body(c), ...(c.ring ? { ring: r1(c.ring) } : {}), needle: ink(c.needle) })) } : {}), ...(places.length ? { places: each(places, ({ at }) => ({ at: point(at) })) } : {}), ...(leads.length ? { leads: Object.fromEntries(leads.map(({ l }, i) => [`lead:${i + 1}`, ink(l)])) } : {}), ...(leaders.length ? { guides: leaders.map(ink) } : {}), ...(breaks.length ? { breaks: breaks.map((m) => ({ line: m.points.map(point), width: r1(m.width) })) } : {}), ...(clear.length ? { clear } : {}) },
  };
  return { value, links: [...links.map(({ role, b, one }) => ({ role, block: b, key: one.key })), ...[...open].map((b) => ({ role: "label", block: b, key: "" }))], claims, completeness: reasons.size ? "partial" : "complete" };
}
