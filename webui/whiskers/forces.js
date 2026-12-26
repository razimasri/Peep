// Force diagrams (schema/native-formats.md §5 "forces"): arrows that stand for
// forces, on a box, a bar with its pivot, or one point, with the distances along
// a bar and the angles between the arrows. A filled or open head at one end of a
// line makes a force, at both ends a distance; a dashed arrow is an axis.
// Drawn things (cars, people) and magnets leave the figure alone (null), and
// what cannot be explained is listed under `unrepresented`.
// Pure: page paths and blocks in, a "forces" value out. Nothing is judged:
// directions are as drawn, and no missing force or balance is worked out.
import { paintColour, subpaths, white } from "./chart-series.js";
import { boxBox, boxOf, centre, dist, mid, plain, point, pointBox, r1, segDist } from "./circuit.js";
import { breaksAt } from "./geometry-figure.js";

const minus = (a, b) => [a[0] - b[0], a[1] - b[1]];
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const unit = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l]; };
const way = (l) => unit(minus(l.b, l.a));
const off = (l, p) => Math.abs(cross(way(l), minus(p, l.a)));
const along = (l, p) => dot(minus(p, l.a), way(l));
const size = (l) => dist(l.a, l.b);
const inside = (p, corners) => { const turns = corners.map((c, i) => Math.sign(cross(minus(corners[(i + 1) % corners.length], c), minus(p, c)))); return !(turns.includes(1) && turns.includes(-1)); };
const edgeDist = (p, corners) => Math.min(...corners.map((c, i) => segDist(p, c, corners[(i + 1) % corners.length])));
const touches = (p, thing, by) => (thing.at ? dist(p, thing.at) <= thing.r + by : inside(p, thing.points) || edgeDist(p, thing.points) <= by);

const FORCE = /[\d\p{L})]\s*k?N$/u;
const WORDS = /\b(?:forces?|weight|tension|drag|friction|thrust|up ?thrust|lift|resistance|reaction|pull|push)\b/i;
const LETTER = /^(?:[A-Z][₀-₉a-z′]?|[A-Z]\s[a-z])$/;
const ANGLE = /°$|^[α-ορ-ω]$|\srad$/;
const LENGTH = /^[\d.\sa-zA-Z×−⁻⁰-⁹₀-₉]*\s?(?:[ck]?m|mm)$|^[a-z][₀-₉]?$/;
const NOTE = /^(?:NOT (?:DRAWN )?TO|(?:DRAWN )?(?:TO )?SCALE|NOT (?:DRAWN )?TO SCALE)$/i;

export function forceDiagram(block, page, owned, text, paths, excluded, images = [], others = []) {
  const [x0, y0, x1, y1] = block.box, frame = [x0 - 3, y0 - 3, x1 + 3, y1 + 3], printed = (b) => String(text.get(b) ?? "").replace(/\s+/g, " ").trim();
  const isForce = (said) => said !== "N" && (FORCE.test(said) || WORDS.test(said));
  const near = others.filter((b) => b.box && !owned.includes(b) && printed(b).length <= 24 && boxBox(b.box, block.box) <= 12 && (FORCE.test(printed(b)) || ANGLE.test(printed(b)) || LENGTH.test(printed(b)) || NOTE.test(printed(b))));
  const labels = [...owned.filter((b) => b.kind !== "response_space"), ...near].filter((b) => b.box && printed(b)), saying = labels.map(printed);
  const lettered = saying.filter((s) => LETTER.test(s)).length >= 3 && saying.includes("N") && saying.some((s) => /^(?:W|mg)$/.test(s));
  const lever = saying.some((s) => /^F\s?[₀-₉]?$/.test(s)) && saying.some((s) => /^pivot$/i.test(s));
  if (!(saying.some(isForce) || lettered || lever) || (saying.includes("N") && saying.includes("S")) || saying.some((s) => /\/\s?k?N\b/.test(s))) return null;
  if (images.some((image) => { const box = "visibleBox" in image ? image.visibleBox : image.bbox; return box && boxBox(box, block.box) === 0; })) return null;

  // 1. Ink: straight strokes, heads, dots, closed shapes and thin arcs.
  let lines = [];
  const heads = [], dots = [], quads = [], triangles = [], outlines = [], shades = [], arcs = [], bends = [], reasons = new Set();
  for (const path of paths) {
    if (excluded.has(path.seqno) || path.paint === "endPath" || !path.bbox || boxBox(path.bbox, frame) !== 0 || white(path)) continue;
    const width = path.lineWidth ?? 0, fill = path.paint !== "stroke";
    if (!fill && width < 0.05) continue;
    const pieces = subpaths(path), short = !fill && pieces.length >= 3 && pieces.every((p) => p.length <= 3 && dist(p[0], p.at(-1)) <= 10);
    if (short && pieces.every((p) => pieces[0].concat(pieces.at(-1)).length && off({ a: pieces[0][0], b: pieces.at(-1).at(-1) }, p[0]) <= 0.7) && dist(pieces[0][0], pieces.at(-1).at(-1)) > 10 &&
      pieces.every((p, i) => !i || dist(pieces[i - 1].at(-1), p[0]) <= 6)) { lines.push({ a: pieces[0][0], b: pieces.at(-1).at(-1), width, dashed: true }); continue; }
    for (const points of pieces) {
      const box = boxOf(points), w = box[2] - box[0], h = box[3] - box[1], most = Math.max(w, h);
      if (box[0] < frame[0] || box[1] < frame[1] || box[2] > frame[2] || box[3] > frame[3]) return null;
      if (most <= 0.3) continue;
      // The square ends of a dashed line, set as wide dots.
      if (!fill && width >= 4 && most <= 3) continue;
      const shape = plain(points), closed = dist(points[0], points.at(-1)) <= 0.6, corners = closed ? shape.slice(0, -1) : shape, pointed = !points.curved || path.segments.some(([op]) => op === "L");
      if (fill) {
        const colour = paintColour(path), dark = colour && parseInt(colour.slice(1, 3), 16) < 90;
        if (most <= 11 && pointed && dark) heads.push({ points: points.curved ? points : corners, box });
        else if (most <= 11 && Math.abs(w - h) <= 1) dots.push({ at: centre(box), r: most / 2, colour });
        else if (!points.curved && corners.length <= 4 && corners.length >= 3) shades.push({ points: corners, colour });
        else return null;
      } else if (points.curved) {
        if (closed && most <= 14 && Math.abs(w - h) <= 1) { if (!dots.some((d) => dist(d.at, centre(box)) <= 1)) dots.push({ at: centre(box), r: most / 2, open: true, width }); }
        else if (!closed && most <= 60 && width <= 0.8) arcs.push({ points, width });
        else return null;
      } else if (closed && corners.length === 3) triangles.push({ points: corners, width });
      else if (closed && corners.length === 4 && most <= 16 && width <= 0.7) bends.push({ points: corners, width, square: true });
      else if (closed && corners.length === 4) quads.push({ points: corners, width });
      else if (corners.length > 4) outlines.push({ points: corners, width, closed });
      else if (shape.length === 3 && shape.slice(1).every((p, i) => dist(p, shape[i]) <= 13)) bends.push({ points: shape, width });
      else for (const [i, b] of shape.slice(1).entries()) if (dist(shape[i], b) > 0.5) lines.push({ a: shape[i], b, width, dashed: Boolean(path.dash?.length) });
    }
  }
  if (outlines.length > 1 || lines.length > 60) return null;
  // Strokes that run on in one line are one; a line drawn again under another is that line.
  for (let i = 0; i < lines.length; i++) for (let j = lines.length - 1; j > i; j--) {
    const [l, m] = [lines[i], lines[j]], [longer, other] = size(l) >= size(m) ? [l, m] : [m, l];
    if (Math.max(off(longer, other.a), off(longer, other.b)) > 0.6) continue;
    const at = [along(longer, other.a), along(longer, other.b)].sort((p, q) => p - q), length = size(longer);
    if (at[0] > length + (l.dashed || m.dashed ? 3 : 0.6) || at[1] < -(l.dashed || m.dashed ? 3 : 0.6)) continue;
    // A solid line over part of a dashed one stays by itself.
    if (l.dashed !== m.dashed && size(other) > 6) continue;
    const ends = [longer.a, longer.b, other.a, other.b].sort((p, q) => along(longer, p) - along(longer, q));
    lines[i] = { ...longer, a: ends[0], b: ends[3] };
    lines.splice(j, 1);
    i = -1; break;
  }

  // Two short strokes that meet at a corner: a square angle mark, or an open head.
  for (let i = 0; i < lines.length; i++) for (let j = lines.length - 1; j > i; j--) {
    const [l, m] = [lines[i], lines[j]], [tip] = l.dashed || m.dashed || Math.max(size(l), size(m)) > 13 ? [] : [l.a, l.b].filter((p) => Math.min(dist(p, m.a), dist(p, m.b)) <= 0.8);
    if (!tip || Math.abs(cross(way(l), way(m))) < 0.2) continue;
    const far = (one) => (dist(one.a, tip) > dist(one.b, tip) ? one.a : one.b);
    bends.push({ points: [far(l), tip, far(m)], width: l.width });
    lines.splice(j, 1); lines.splice(i, 1); i--; break;
  }

  // 2. Heads at the ends of lines, filled, or open as two short strokes.
  const chevrons = [];
  for (const bend of [...bends]) {
    if (bend.square) continue;
    const [p, tip, q] = bend.points, l = lines.find((one) => Math.min(dist(one.a, tip), dist(one.b, tip)) <= 1.8 && size(one) > 8 && cross(way(one), minus(p, one.a)) * cross(way(one), minus(q, one.a)) < 0 && Math.abs(off(one, p) - off(one, q)) <= 1.8);
    if (l) { chevrons.push({ points: bend.points, box: boxOf(bend.points), open: true, tip }); bends.splice(bends.indexOf(bend), 1); }
  }
  for (const head of [...heads, ...chevrons]) {
    const middle = head.tip ?? centre(head.box);
    const [best] = lines.flatMap((l) => ["a", "b"].map((k) => ({ l, k, d: pointBox(l[k], head.box) }))).filter(({ l, k, d }) => d <= 2 && off(l, middle) <= 1.6 && !l[k + "Head"] && size(l) > 4).sort((p, q) => Boolean(p.l.dashed) - Boolean(q.l.dashed) || p.d - q.d || dist(p.l[p.k], middle) - dist(q.l[q.k], middle));
    if (!best) { reasons.add("unread_shape"); continue; }
    const { l, k } = best, back = l[k === "a" ? "b" : "a"];
    if (!head.tip) l[k] = [...head.points].sort((p, q) => dist(q, back) - dist(p, back))[0];
    l[k + "Head"] = head;
  }
  const headed = (l) => [l.aHead, l.bHead].filter(Boolean);
  const distances = lines.filter((l) => l.aHead && l.bHead), arrows = lines.filter((l) => headed(l).length === 1);
  for (const l of arrows) if (l.aHead) [l.a, l.b, l.aHead, l.bHead] = [l.b, l.a, undefined, l.aHead];
  lines = lines.filter((l) => !headed(l).length);
  // A distance whose size stands in a gap: two arrows on one line, away from each other.
  for (const l of [...arrows]) {
    const other = arrows.find((m) => m !== l && dot(way(l), way(m)) < -0.999 && off(l, m.b) <= 0.6 && along(l, m.a) < 0 && labels.some((b) => LENGTH.test(printed(b)) && pointBox(mid(l.a, m.a), b.box) <= 4));
    if (!other || !arrows.includes(l)) continue;
    distances.push({ a: other.b, b: l.b, aHead: other.bHead, bHead: l.bHead, width: l.width, gap: [other.a, l.a] });
    arrows.splice(arrows.indexOf(l), 1); arrows.splice(arrows.indexOf(other), 1);
  }
  // A dashed arrow is an axis, and so is one named x or y at its tip.
  const axial = (l) => l.dashed || labels.some((b) => /^[xy]$/.test(printed(b)) && pointBox(l.b, b.box) <= 10);
  const axes = arrows.filter(axial), forces = arrows.filter((l) => !axial(l));
  if (!forces.length || forces.length > 10) return null;

  // 3. What they act on: boxes, bars, dots, and the pivot a bar stands on.
  const same = (p, q) => p.points.length === q.points.length && p.points.every((c) => q.points.some((d) => dist(c, d) <= 1.2)), bodies = [];
  for (const one of [...quads, ...shades.filter((s) => s.points.length === 4 && !quads.some((q) => same(s, q))).map((s) => ({ ...s, width: 0 }))]) {
    if (bodies.some((other) => same(one, other))) continue;
    const [w, h] = [dist(one.points[0], one.points[1]), dist(one.points[1], one.points[2])];
    bodies.push({ ...one, kind: Math.max(w, h) >= 6 * Math.min(w, h) ? (one.width ? "bar" : "surface") : "box", colour: shades.find((s) => same(s, one))?.colour });
  }
  for (const one of outlines) bodies.push({ ...one, kind: "shape" });
  for (const one of dots) bodies.push({ ...one, kind: "dot" });
  const bars = bodies.filter((one) => one.kind === "bar"), pivots = [];
  // A place along a bar, as a share of its length from its left end.
  const share = (bar, p) => {
    const [a, b, c] = bar.points, [u, v] = dist(a, b) >= dist(b, c) ? [a, b] : [b, c], [from, to] = u[0] <= v[0] ? [u, v] : [v, u], t = dot(minus(p, from), minus(to, from)) / dist(from, to) ** 2;
    return Math.round(Math.max(0, Math.min(1, t)) * 1000) / 1000;
  };
  for (const one of triangles) {
    const bar = bars.find((b) => one.points.some((p) => edgeDist(p, b.points) <= 1.5)), apex = bar && [...one.points].sort((p, q) => edgeDist(p, bar.points) - edgeDist(q, bar.points))[0];
    const colour = shades.find((s) => same(s, one))?.colour;
    if (bar) pivots.push({ ...one, on: bar, at: share(bar, apex), colour }); else reasons.add("unread_shape");
  }

  // 4. Thin lines: the ends of a distance, marks along a bar, and leaders to a name.
  const guides = [], ticks = [], leaders = [], ends = distances.flatMap((d) => [d.a, d.b]);
  const number = (b) => /^\d+(?:\.\d+)?(?:\s?c?m)?$/.test(printed(b));
  for (const l of [...lines]) {
    if (l.width > 0.6) continue;
    const drop = () => lines.splice(lines.indexOf(l), 1);
    const bar = size(l) <= 11 && bars.find((b) => [l.a, l.b].some((p) => edgeDist(p, b.points) <= 1));
    if (bar) {
      const at = mid(l.a, l.b), [label] = labels.filter((b) => number(b) && b.box[0] - 3 <= at[0] && b.box[2] + 3 >= at[0] && boxBox(b.box, boxOf([l.a, l.b])) <= 14).sort((p, q) => Math.abs(centre(p.box)[0] - at[0]) - Math.abs(centre(q.box)[0] - at[0]));
      if (label && !ticks.some((t) => t.label === label)) { ticks.push({ l, bar, at: share(bar, at), label }); drop(); continue; }
    }
    if (ends.some((p) => off(l, p) <= 1 && Math.abs(dot(way(l), way(distances[0]))) <= 0.1 && along(l, p) > -8 && along(l, p) < size(l) + 8)) { guides.push(l); drop(); continue; }
    if (l.dashed) continue;
    const reach = [l.a, l.b].map((p, i) => ({ thing: [...pivots, ...bodies.filter((one) => one.kind === "dot"), ...bodies].find((one) => touches(p, one, 2)), label: labels.map((b) => ({ b, d: pointBox(i ? l.a : l.b, b.box) })).filter(({ d }) => d <= 9).sort((s, t) => s.d - t.d)[0]?.b })).find(({ thing, label }) => thing && label);
    if (reach) { leaders.push({ l, ...reach }); drop(); }
    else if (size(l) <= 3) { guides.push(l); drop(); }
  }

  // Free-body arrows on squared paper are not read yet.
  if (lines.length > 8) return null;

  // 5. Points where arrows meet, and the angles between lines.
  const points = [];
  for (const l of forces) if ((forces.some((m) => m !== l && dist(m.a, l.a) <= 3) || lines.some((m) => Math.min(dist(m.a, l.a), dist(m.b, l.a)) <= 3)) && !points.some((p) => dist(p.at, l.a) <= 3) && !bodies.some((one) => touches(l.a, one, 2))) points.push({ at: l.a });
  const rays = [...forces.map((l) => ({ l, kind: "force" })), ...axes.map((l) => ({ l, kind: "axis" })), ...lines.map((l) => ({ l, kind: "line" }))];
  const angles = [], vertices = rays.flatMap(({ l }) => [l.a, l.b]);
  rays.forEach(({ l }, i) => rays.slice(i + 1).forEach(({ l: m }) => { const u = minus(l.b, l.a), v = minus(m.b, m.a), k = cross(u, v); if (Math.abs(k) > 1e-6) { const s = cross(minus(m.a, l.a), v) / k; const at = [l.a[0] + s * u[0], l.a[1] + s * u[1]]; if ([l, m].every((one) => along(one, at) > -4 && along(one, at) < size(one) + 4)) vertices.push(at); } }));
  const angleAt = (e, f, drawn, right) => {
    const [found] = vertices.map((v) => {
      const arms = [e, f].map((p) => rays.filter(({ l }) => off(l, p) <= 1.8 && off(l, v) <= 2 && dot(minus(p, v), minus(l.b, v)) + dot(minus(p, v), minus(l.a, v)) !== 0 && [l.a, l.b].some((end) => dot(unit(minus(end, v)), unit(minus(p, v))) > 0.98 && dist(end, v) >= dist(p, v) - 3)).sort((s, t) => off(s.l, p) - off(t.l, p))[0]);
      return { v, arms, spread: Math.abs(dist(v, e) - dist(v, f)), r: dist(v, e) };
    }).filter(({ arms, spread, r }) => arms.every(Boolean) && arms[0] !== arms[1] && r > 3 && spread <= Math.max(1.5, 0.12 * r)).sort((p, q) => p.spread - q.spread);
    if (found) angles.push({ ...found, drawn, right }); else reasons.add("unread_angle");
  };
  for (const { points: drawn } of arcs) angleAt(drawn[0], drawn.at(-1), drawn, false);
  for (const { points: drawn, square } of bends) {
    if (!square) { angleAt(drawn[0], drawn[2], drawn, true); continue; }
    const i = drawn.findIndex((p) => vertices.some((v) => dist(v, p) <= 1.8));
    if (i < 0) reasons.add("unread_shape"); else angleAt(drawn[(i + 1) % 4], drawn[(i + 3) % 4], [1, 2, 3].map((k) => drawn[(i + k) % 4]), true);
  }

  // 6. Labels: each to the nearest thing it can say something about.
  const open = new Set(labels), links = [], fits = [], give = (role, b, one) => { links.push({ role, b, one }); open.delete(b); };
  // The name "pivot" is the pivot's, though its leader ends where the bar rests on it.
  const named = (b, thing) => (/^(?:pivot|fulcrum)$/i.test(printed(b)) && pivots.length === 1 ? pivots[0] : thing);
  for (const { label, thing } of leaders) if (open.has(label)) give("label", label, named(label, thing));
  for (const tick of ticks) if (open.has(tick.label)) give("tick", tick.label, tick);
  for (const b of [...open]) if (NOTE.test(printed(b))) give("note", b, null);
  const tight = (b) => { const h = b.box[3] - b.box[1], trim = Math.min(0.15 * h, 2.5); return [b.box[0], b.box[1] + trim, b.box[2], b.box[3] - trim]; };
  const gapTo = (l, box) => { let least = Infinity; for (let i = 0; i <= 12; i++) least = Math.min(least, pointBox([l.a[0] + (l.b[0] - l.a[0]) * i / 12, l.a[1] + (l.b[1] - l.a[1]) * i / 12], box)); return least; };
  for (const b of open) {
    const said = printed(b), box = tight(b), c = centre(b.box);
    if (isForce(said) || LETTER.test(said)) for (const l of forces) {
      const gap = gapTo(l, box);
      if (gap <= 16) fits.push({ b, one: l, role: "force", cost: gap + 0.35 * pointBox(l.b, box) + 0.1 * dist(c, l.b) + (isForce(said) ? 0 : 6) });
    }
    if (ANGLE.test(said)) for (const a of angles) if (!a.right) {
      const gap = Math.min(...a.drawn.map((p) => pointBox(p, box))), v = unit(minus(c, a.v)), middle = unit(minus(a.drawn[a.drawn.length >> 1], a.v));
      if (gap <= 16) fits.push({ b, one: a, role: "angle", cost: gap + 8 * (1 - dot(v, middle)) });
    }
    if (LENGTH.test(said) && !ANGLE.test(said)) for (const d of distances) { const gap = gapTo(d, box); if (gap <= 12) fits.push({ b, one: d, role: "distance", cost: gap + 0.15 * dist(c, mid(d.a, d.b)) }); }
    if (!FORCE.test(said) && !ANGLE.test(said)) {
      for (const one of [...bodies, ...pivots]) {
        const gap = one.at && one.r ? pointBox(one.at, box) - one.r : inside(c, one.points) ? 0 : Math.min(...one.points.map((p, i) => segDist(c, p, one.points[(i + 1) % one.points.length]))) - Math.min(box[2] - box[0], box[3] - box[1]) / 2;
        if (gap <= (LETTER.test(said) ? 14 : 10)) fits.push({ b, one: named(b, one), role: "label", cost: Math.max(0, gap) + 1 });
      }
      for (const p of points) { const gap = pointBox(p.at, box); if (gap <= 12 && /^\p{L}/u.test(said)) fits.push({ b, one: p, role: "label", cost: gap + 1 }); }
      for (const l of axes) if (/^[a-z]$/.test(said) && pointBox(l.b, box) <= 14) fits.push({ b, one: l, role: "label", cost: pointBox(l.b, box) - 6 });
      for (const l of lines) if (l.width > 0.6 && gapTo(l, box) <= 9) fits.push({ b, one: l, role: "label", cost: gapTo(l, box) + 5 });
    }
  }
  const done = new Set();
  for (const { b, one, role } of fits.sort((p, q) => p.cost - q.cost)) if (open.has(b) && !done.has(one)) { done.add(one); give(role, b, one); }
  if (open.size) reasons.add("unlinked_label");
  if (!forces.some((l) => done.has(l)) || open.size > links.length || reasons.size > 2) return null;

  // 7. The value: keys in reading order, and the drawing.
  const order = (list, at) => list.sort((p, q) => at(p)[0] - at(q)[0] || at(p)[1] - at(q)[1]), keys = (list, name) => list.forEach((one, i) => { one.key = `${name}:${i + 1}`; });
  order(forces, (l) => mid(l.a, l.b)); order(distances, (l) => l.a); order(bodies, (one) => one.at ?? one.points[0]); order(ticks, (t) => [t.at, 0]);
  for (const [list, name] of [[forces, "force"], [bodies, "body"], [pivots, "pivot"], [distances, "distance"], [ticks, "tick"], [points, "point"], [angles, "angle"], [axes, "axis"], [lines, "line"]]) keys(list, name);
  const facing = (a, b) => (Math.round(Math.atan2(a[1] - b[1], b[0] - a[0]) * 180 / Math.PI) + 360) % 360;
  const acts = (l) => {
    const held = (p) => bodies.filter((one) => one.kind !== "surface" && touches(p, one, one.kind === "dot" ? 4 : 2)).sort((p1, q1) => (q1.kind === "dot") - (p1.kind === "dot"))[0], from = held(l.a), to = held(l.b), spot = points.find((p) => dist(p.at, l.a) <= 3 || dist(p.at, l.b) <= 3);
    const one = from ?? to;
    return one ? { on: one.key, ...(from ? {} : { towards: true }), ...(one.kind === "bar" ? { at: share(one, from ? l.a : l.b) } : {}) } : spot ? { on: spot.key, ...(dist(spot.at, l.a) <= 3 ? {} : { towards: true }) } : {};
  };
  const spans = (d) => { const bar = bars.length === 1 && bars[0]; return bar && Math.abs(dot(way(d), unit(minus(bar.points[1], bar.points[0])))) > 0.99 | Math.abs(dot(way(d), unit(minus(bar.points[2], bar.points[1])))) > 0.99 ? { along: [share(bar, d.a), share(bar, d.b)].sort((p, q) => p - q) } : {}; };
  const drawn = (l) => ({ line: [point(l.a), point(l.b)], width: r1(l.width), ...(l.dashed ? { dashed: true } : {}), ...(headed(l).length ? { heads: headed(l).map((h) => ({ points: h.points.map(point), ...(h.open ? { open: true } : {}) })) } : {}), ...(l.gap ? { gap: l.gap.map(point) } : breaksAt(l, links.map(({ b }) => b.box))) });
  const shape = (one) => (one.at && one.r ? { at: point(one.at), radius: r1(one.r) } : { points: one.points.map(point), ...(one.closed === false ? { open: true } : {}) });
  const each = (list, make) => Object.fromEntries(list.map((one) => [one.key, make(one)])), some = (name, list, make) => (list.length ? { [name]: list.map(make) } : {}), laid = (name, list, make) => (list.length ? { [name]: each(list, make) } : {});
  const solid = (one) => ({ ...shape(one), ...(one.width ? { width: r1(one.width) } : {}), ...(one.colour ? { colour: one.colour } : {}) });
  const value = {
    ...(links.some(({ role }) => role === "note") ? { not_to_scale: true } : {}),
    forces: forces.map((l) => ({ key: l.key, direction: facing(l.a, l.b), ...acts(l) })),
    ...some("bodies", bodies, (one) => ({ key: one.key, kind: one.kind })),
    ...some("pivots", pivots, (one) => ({ key: one.key, on: one.on.key, at: one.at })),
    ...some("points", points, (one) => ({ key: one.key })),
    ...some("distances", distances, (d) => ({ key: d.key, ...spans(d) })),
    ...some("ticks", ticks, (t) => ({ key: t.key, on: t.bar.key, at: t.at })),
    ...some("angles", angles, (a) => ({ key: a.key, between: a.arms.map(({ l }) => l.key), ...(a.right ? { right: true } : {}) })),
    ...some("axes", axes, (l) => ({ key: l.key, direction: facing(l.a, l.b) })),
    ...some("lines", lines, (l) => ({ key: l.key, slope: facing(l.a, l.b) % 180, ...(l.dashed ? { dashed: true } : {}) })),
    ...(reasons.size ? { unrepresented: [{ key: "forces", reasons: [...reasons] }] } : {}),
    layout: { page, box: block.box.map(r1), ...laid("forces", forces, drawn), ...laid("bodies", bodies, solid), ...laid("pivots", pivots, solid), ...laid("points", points, (one) => ({ at: point(one.at) })), ...laid("distances", distances, drawn),
      ...laid("ticks", ticks, ({ l }) => drawn(l)), ...laid("angles", angles, (a) => ({ line: a.drawn.map(point) })), ...laid("axes", axes, drawn), ...laid("lines", lines, drawn), ...([...guides, ...leaders].length ? { guides: [...guides, ...leaders.map(({ l }) => l)].map(drawn) } : {}) },
  };
  return { value, links: [...links.map(({ role, b, one }) => ({ role, block: b, key: one?.key ?? "figure" })), ...[...open].map((b) => ({ role: "label", block: b, key: "" }))],
    claims: near.filter((b) => !open.has(b)), completeness: reasons.size ? "partial" : "complete" };
}
