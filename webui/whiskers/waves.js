// Wave diagrams (schema/native-formats.md §5 "wave"): wavefronts seen from
// above, with the barriers, gaps, boundaries and arrows round them, and waves
// drawn as a curve, with the arrows that mark a wavelength or an amplitude.
// Ropes, hands, boats and other apparatus leave the figure alone (null); what
// cannot be explained is listed under `unrepresented`. Pure: page paths and
// blocks in, a "wave" value out. Nothing is judged: a wrong pattern offered as
// an option is read as it is drawn, and which arrow is a wavelength is not said.
import { paintColour, subpaths, white } from "./chart-series.js";
import { boxBox, boxOf, centre, dist, plain, point, pointBox, r1, segDist } from "./circuit.js";
import { boxWith, hatchedSide } from "./optics.js";
import { barbs, boxLine, cross, dot, facing, inside, lengthOf, lineDist, minus, straight, unit } from "./fields.js";

const ABOUT = /\bwaves?\b|wavefront|wavelength|ripple|diffract|\bcrests?\b|\btroughs?\b|amplitude/i;
const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const ends = (l) => [l.points[0], l.points.at(-1)];
const between = (a, b) => { const turn = Math.abs(a - b) % 180; return Math.min(turn, 180 - turn); };
const meet = ([a, b], [c, d]) => { const u = minus(b, a), v = minus(d, c), k = cross(u, v); if (Math.abs(k) < 1e-6) return null; const w = minus(c, a), s = cross(w, v) / k, t = cross(w, u) / k; return s >= -0.02 && s <= 1.02 && t >= -0.02 && t <= 1.02 ? s : null; };

// The crests and troughs of a curve that runs from left to right, or null.
function profile(points) {
  const own = points[0][0] <= points.at(-1)[0] ? points : [...points].reverse(), [x0, y0, x1, y1] = boxOf(own), high = y1 - y0;
  if (x1 - x0 < 25 || high < 6 || own.slice(1).some((p, i) => p[0] < own[i][0] - 0.3)) return null;
  const turns = [];
  let far = own[0], way = 0;
  for (const p of own) {
    if (!way) { if (Math.abs(p[1] - far[1]) > 0.06 * high) { way = Math.sign(p[1] - far[1]); far = p; } }
    else if (way * (p[1] - far[1]) >= 0) far = p;
    else if (Math.abs(p[1] - far[1]) > 0.06 * high) { turns.push({ kind: way > 0 ? "trough" : "crest", at: far }); way = -way; far = p; }
  }
  // A curve that ends flat at the top or the bottom ends on a crest or a trough.
  for (const [p, q] of [[own[0], own[1]], [own.at(-1), own.at(-2)]]) if (Math.abs(p[1] - q[1]) <= 0.3 * Math.abs(p[0] - q[0]) + 0.02 && Math.min(p[1] - y0, y1 - p[1]) <= 0.02 * high) turns[p === own[0] ? "unshift" : "push"]({ kind: p[1] - y0 < y1 - p[1] ? "crest" : "trough", at: p });
  return ["crest", "trough"].every((kind) => turns.some((t) => t.kind === kind)) ? { points: own, turns } : null;
}
// Whether a curve bends one way only.
const bends = (points) => {
  const own = points.filter((p, i) => i === 0 || dist(p, points[i - 1]) > 0.3), turns = own.slice(2).map((p, i) => { const u = minus(own[i + 1], own[i]), v = minus(p, own[i + 1]); return Math.atan2(cross(u, v), dot(u, v)); });
  return turns.length > 0 && Math.abs(turns.reduce((a, b) => a + b, 0)) >= 0.85 * turns.reduce((a, b) => a + Math.abs(b), 0) && turns.every((t) => Math.abs(t) < 1);
};

// The shapes that cut a path as it is painted, as rings of points.
function cutters(path, evidence) {
  const open = [];
  for (const { op, seqno } of evidence?.operations ?? []) {
    if (seqno >= path.seqno) break;
    if (op === "popClip") open.pop();
    else if (op.startsWith("clip")) { const by = op === "clipPath" && evidence.paths.find((one) => one.seqno === seqno && one.clip), shapes = by ? subpaths(by, 8) : []; open.push(shapes.length === 1 ? shapes[0] : null); }
  }
  return open.filter(Boolean);
}
// What a cut leaves showing of a curve that runs out of its visible box: the pieces inside.
function shown(points, path, evidence) {
  const box = boxOf(points);
  if (path.paint !== "stroke" || !points.curved || !path.bbox.some((v, i) => (i < 2 ? v - box[i] : box[i] - v) > 1)) return [points];
  const rings = cutters(path, evidence), within = (p) => rings.every((ring) => inside(p, ring));
  if (!rings.length || points.every(within)) return [points];
  const pieces = [];
  let own = null;
  points.forEach((p, i) => {
    const here = within(p), before = i > 0 && within(points[i - 1]);
    if (i && here !== before) {
      // Where it crosses the edge of the cut.
      let [from, to] = here ? [p, points[i - 1]] : [points[i - 1], p];
      for (let k = 0; k < 12; k++) { const half = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]; if (within(half)) from = half; else to = half; }
      if (here) pieces.push((own = [from])); else own.push(from);
    } else if (!i && here) pieces.push((own = []));
    if (here) own.push(p);
  });
  // A closed curve that starts inside the cut goes on past its start.
  if (pieces.length > 1 && dist(points[0], points.at(-1)) <= 0.1 && within(points[0])) pieces[0] = [...pieces.pop(), ...pieces[0].slice(1)];
  return pieces.filter((piece) => piece.length > 1).map((piece) => Object.assign(piece, { curved: true }));
}

export function waveDiagram(block, page, owned, text, paths, excluded, images = [], others = [], spaces = [], evidence = null) {
  const [x0, y0, x1, y1] = block.box, frame = [x0 - 3, y0 - 3, x1 + 3, y1 + 3], wide = x1 - x0, printed = (b) => String(text.get(b) ?? "").replace(/\s+/g, " ").trim();
  const labels = owned.filter((b) => b.kind !== "response_space" && b.box && printed(b));
  if (![...labels, ...others].some((b) => ABOUT.test(printed(b)))) return null;
  if (images.some((image) => { const box = "visibleBox" in image ? image.visibleBox : image.bbox; return box && boxBox(box, block.box) === 0; })) return null;

  // 1. Ink: painted areas, outlines, rings, heads, dots and open lines.
  const heads = [], dots = [], shades = [], outlines = [], rings = [], reasons = new Set();
  let lines = [];
  for (const path of paths) {
    if (excluded.has(path.seqno) || path.paint === "endPath" || !path.bbox || boxBox(path.bbox, frame) !== 0 || white(path)) continue;
    const width = path.lineWidth ?? 0, fill = path.paint !== "stroke", colour = fill ? paintColour(path) : null, dark = colour && parseInt(colour.slice(1, 3), 16) < 90, dashed = Boolean(path.dash?.length);
    if (!fill && width < 0.05) continue;
    if (!fill && width > 5) return null;
    for (const points of subpaths(path, 8).flatMap((one) => shown(one, path, evidence))) {
      const box = boxOf(points), w = box[2] - box[0], h = box[3] - box[1], most = Math.max(w, h);
      if (box[2] < frame[0] || box[3] < frame[1] || box[0] > frame[2] || box[1] > frame[3] || most <= 0.2) continue;
      if (box[0] < frame[0] || box[1] < frame[1] || box[2] > frame[2] || box[3] > frame[3]) return null;
      const closed = dist(points[0], points.at(-1)) <= 0.8, shape = plain(points), corners = closed ? shape.slice(0, -1) : shape, even = Math.abs(w - h) <= 0.04 * most + 0.4;
      if (fill) {
        const notch = corners.length === 4 && corners.findIndex((p, i) => inside(p, corners.filter((_, k) => k !== i)));
        if (most <= 16 && dark && !points.curved && (corners.length === 3 || (notch !== false && notch >= 0))) heads.push({ points: corners.length === 3 ? corners : corners.filter((_, i) => i !== notch) });
        else if (points.curved && even && most <= 7 && dark) dots.push({ at: centre(box), r: most / 2 });
        else if (corners.length > 2) shades.push({ points: points.curved ? points : corners, colour, box, area: w * h, seqno: path.seqno });
      } else if (closed && points.curved && even) rings.push({ points, width, dashed, at: centre(box), r: most / 2 });
      else if (closed && points.curved && bends(points) && most > 14) rings.push({ points, width, dashed, at: centre(box) });
      else if (closed && corners.length > 2) {
        if (!points.curved && corners.length === 3 && most <= 16) heads.push({ points: corners });
        else outlines.push({ points: points.curved ? points : corners, width, dashed, box });
      } else if (!points.curved && shape.length === 4 && !closed && [1, 2].every((i) => Math.abs(dot(unit(minus(shape[i], shape[i - 1])), unit(minus(shape[i + 1], shape[i])))) <= 0.05) && Math.abs(dist(shape[0], shape[1]) - dist(shape[2], shape[3])) <= 1) outlines.push({ points: shape, width, dashed, open: true, box });
      else if (!closed && most <= 13 && !points.curved && barbs(points)) heads.push({ points: barbs(points), open: true });
      else if (points.curved) lines.push({ points, width, curved: true, dashed, seqno: path.seqno });
      else for (let i = 1; i < shape.length; i++) lines.push({ points: [shape[i - 1], shape[i]], width, dashed, seqno: path.seqno });
    }
  }
  if (lines.length > 140 || shades.length > 10 || outlines.length > 10) return null;
  const same = (p, q) => Math.abs(p.width - q.width) <= 0.15;
  lines = lines.filter((l, i) => lengthOf(l.points) > 0.3 && !lines.slice(0, i).some((m) => m.points.length === l.points.length && (dist(l.points[0], m.points[0]) + dist(l.points.at(-1), m.points.at(-1)) <= 0.6 || dist(l.points[0], m.points.at(-1)) + dist(l.points.at(-1), m.points[0]) <= 0.6)));

  // 2. Lines that run on into each other are one, and so are the dashes of one line.
  for (let i = 0; i < lines.length; i++) for (let j = lines.length - 1; j > i; j--) {
    const [l, m] = [lines[i], lines[j]];
    if (!same(l, m)) continue;
    const [p, q, turnL, turnM] = [[l.points.at(-1), m.points[0], 0, 0], [l.points.at(-1), m.points.at(-1), 0, 1], [l.points[0], m.points.at(-1), 1, 1], [l.points[0], m.points[0], 1, 0]].sort((a, b) => dist(a[0], a[1]) - dist(b[0], b[1]))[0], gap = dist(p, q);
    if (gap > 4.5) continue;
    const a = turnL ? [...l.points].reverse() : l.points, b = turnM ? [...m.points].reverse() : m.points, u = unit(minus(a.at(-1), a.at(-2))), v = unit(minus(b[1], b[0]));
    const dashes = gap > 0.6 && (l.dashed || m.dashed || Math.min(lengthOf(l.points), lengthOf(m.points)) <= 6) && Math.abs(cross(u, minus(q, p))) <= 0.6 && dot(u, minus(q, p)) > 0;
    if (dot(u, v) <= 0.96 || !(gap <= 0.6 || dashes) || (gap <= 0.6 && lines.some((o) => o !== l && o !== m && same(o, l) && ends(o).some((e) => dist(e, p) <= 0.6)))) continue;
    const joined = [...a, ...b.slice(gap <= 0.5 ? 1 : 0)], curved = l.curved || m.curved;
    lines[i] = { ...l, points: !curved && straight(joined) ? [joined[0], joined.at(-1)] : joined, curved, dashed: l.dashed || m.dashed || dashes };
    lines.splice(j, 1); i = -1; break;
  }

  // 3. Heads: a line with one is an arrow; with two that face apart it marks a distance.
  heads.splice(0, heads.length, ...heads.filter((head, i) => !heads.slice(0, i).some((o) => dist(centre(boxOf(o.points)), centre(boxOf(head.points))) <= 1)));
  const bare = [];
  for (const head of heads) {
    const [a, b, c] = head.points, tip = head.open ? b : [a, b, c].map((p, i, own) => ({ p, d: Math.abs(dist(p, own[(i + 1) % 3]) - dist(p, own[(i + 2) % 3])), far: dist(p, own[(i + 1) % 3]) })).sort((p, q) => Math.round(p.d - q.d) || q.far - p.far)[0].p;
    const back = head.points.filter((p) => p !== tip), base = [(back[0][0] + back[1][0]) / 2, (back[0][1] + back[1][1]) / 2], way = unit(minus(tip, base));
    const [best] = lines.filter((l) => l.points.length === 2).map((l) => ({ l, lean: dot(unit(minus(l.points[1], l.points[0])), way), d: lineDist(base, l.points) + Math.min(1, Math.min(...ends(l).map((p) => Math.min(dist(p, base), dist(p, tip)))) / 20) })).filter(({ d, lean }) => d <= 3 && Math.abs(lean) >= 0.96).sort((p, q) => p.d - q.d);
    if (!best) { bare.push({ head, tip, base, way }); continue; }
    const { l, lean } = best;
    (l.heads ??= []).push({ points: head.points, ...(head.open ? { open: true } : {}), forward: lean > 0 });
    if (!head.open) for (const k of [0, 1]) if (dist(l.points[k], tip) <= 16 && dist(l.points[k], base) <= 2.6) l.points = k ? [l.points[0], tip] : [tip, l.points[1]];
  }
  // Two heads back to back with next to nothing between them are a very short distance.
  for (const a of bare) if (!a.used) {
    const b = bare.find((o) => o !== a && !o.used && dot(a.way, o.way) < -0.96 && dist(a.base, o.base) <= 10 && dot(a.way, minus(a.tip, o.tip)) > 0 && Math.abs(cross(a.way, minus(o.base, a.base))) <= 1);
    if (!b) { reasons.add("unread_shape"); continue; }
    a.used = b.used = true;
    lines.push({ points: [b.tip, a.tip], width: 0.75, heads: [{ points: a.head.points, forward: true }, { points: b.head.points, forward: false }] });
  }
  const arrows = lines.filter((l) => l.heads);
  for (const l of arrows) if (new Set(l.heads.map((h) => h.forward)).size > 1) l.both = true; else if (!l.heads[0].forward) l.points = [...l.points].reverse();
  lines = lines.filter((l) => !l.heads);

  // 4. Bodies: painted areas and outlines, such as barriers, glass and water.
  const bodies = [];
  for (const s of shades.sort((p, q) => q.area - p.area)) bodies.push({ ...s, width: 0 });
  for (const o of outlines) {
    const fits = bodies.find((s) => !s.width && s.box.every((v, i) => Math.abs(v - o.box[i]) <= 1.5));
    if (fits) Object.assign(fits, { points: o.points, width: o.width, open: o.open, dashed: o.dashed }); else bodies.push({ ...o });
  }
  for (const l of [...lines]) {
    const [on] = bodies.filter((b) => !b.open && [...l.points, centre(boxOf(l.points))].every((p, i) => (i < l.points.length || l.points.length === 2 ? lineDist(p, [...b.points, b.points[0]]) <= 1 : true)));
    if (on) { (on.edges ??= []).push(l); lines.splice(lines.indexOf(l), 1); }
  }

  // 5. Waves drawn as curves, and the level they swing about.
  const waves = [];
  for (const l of [...lines]) if (l.curved) { const found = profile(l.points); if (found) { waves.push({ ...l, ...found, box: boxOf(found.points) }); lines.splice(lines.indexOf(l), 1); } }
  const slope = (l) => facing(minus(l.points.at(-1), l.points[0])) % 180;
  for (const w of waves) {
    const [a, b, c, d] = w.box, level = ["crest", "trough"].map((kind) => { const own = w.turns.filter((t) => t.kind === kind).map((t) => t.at[1]); return own.reduce((p, q) => p + q, 0) / own.length; }), mean = (level[0] + level[1]) / 2;
    const [rest] = [...lines, ...arrows.filter((l) => !l.both)].filter((l) => l.points.length === 2 && between(slope(l), 0) <= 1 && Math.abs(l.points[0][1] - mean) <= 0.2 * (d - b) && Math.min(c, Math.max(l.points[0][0], l.points[1][0])) - Math.max(a, Math.min(l.points[0][0], l.points[1][0])) >= 0.6 * (c - a)).sort((p, q) => lengthOf(q.points) - lengthOf(p.points));
    if (rest) { rest.rest = w; w.rest = rest; }
    const zero = rest ? rest.points[0][1] : mean;
    w.crossings = w.points.slice(1).flatMap((q, i) => { const p = w.points[i]; return (p[1] - zero) * (q[1] - zero) < 0 || (Math.abs(q[1] - zero) < 0.01 && p[1] !== q[1]) ? [[p[0] + (q[0] - p[0]) * (zero - p[1]) / (q[1] - p[1]), zero]] : []; });
    for (const p of [w.points[0]]) if (Math.abs(p[1] - zero) <= 0.6 && !w.crossings.some((q) => dist(p, q) <= 1)) w.crossings.unshift(p);
    w.crossings = w.crossings.filter((p, i, all) => i === 0 || p[0] - all[i - 1][0] > 1.5);
    w.levels = { crest: level[0], trough: level[1], rest: zero };
    // The upright axis at its start.
    const axis = [...arrows, ...lines].find((l) => !l.both && !l.rest && l.points.length === 2 && between(slope(l), 90) <= 1 && Math.abs(l.points[0][0] - a) <= 4 && lengthOf(l.points) >= 0.6 * (d - b) && ends(l).some((p) => p[1] < zero) && ends(l).some((p) => p[1] > zero - 3));
    if (axis && rest?.heads) axis.axis = w;
  }
  const axes = [...lines, ...arrows].filter((l) => l.rest || l.axis);
  lines = lines.filter((l) => !axes.includes(l));
  for (const l of axes) if (arrows.includes(l)) arrows.splice(arrows.indexOf(l), 1);

  // The outline of a dot is part of the dot.
  for (const c of [...rings]) if (c.r <= 5 && dots.some((d) => dist(d.at, c.at) <= 1 && Math.abs(d.r - c.r) <= 1)) rings.splice(rings.indexOf(c), 1);
  // Beside a wave drawn as a curve, short and dashed lines only carry a distance or a level out to its arrow; ticks stand on an axis.
  const guides = [], helper = (l) => { lines.splice(lines.indexOf(l), 1); guides.push(l); }, flatOrUp = (l) => Math.min(between(slope(l), 0), between(slope(l), 90)) <= 1;
  if (waves.length) for (const l of [...lines]) if (l.points.length === 2 && flatOrUp(l) && (l.dashed || lengthOf(l.points) <= 8 || (l.width <= 0.6 && arrows.some((a) => a.both && between(slope(a), slope(l)) > 80 && ends(a).some((p) => segDist(p, ...l.points) <= 2.5)))) && !(lines.filter((m) => between(slope(m), slope(l)) <= 1).length > 5)) helper(l);

  // 6. Hatching: many short lines that stand along one line.
  const hatch = [];
  for (const l of [...lines, ...bodies.flatMap((b) => b.edges ?? [])]) if (l.points.length === 2) {
    const own = lines.filter((m) => m !== l && m.points.length === 2 && lengthOf(m.points) <= 22 && between(slope(m), slope(l)) > 15 && ends(m).some((p) => segDist(p, ...l.points) <= 1));
    const [turn] = own.map((m) => own.filter((o) => between(slope(o), slope(m)) <= 3)).sort((p, q) => q.length - p.length);
    const side = turn?.map((m) => Math.sign(Math.round(cross(minus(l.points[1], l.points[0]), minus(centre(boxOf(m.points)), l.points[0])))));
    if (turn?.length >= 6 && new Set(side).size === 1 && lengthOf(l.points) >= 40) { l.hatched = true; hatch.push(...turn); lines = lines.filter((m) => !turn.includes(m)); }
    // Hatching painted as a pattern is drawn afresh.
    else if (lengthOf(l.points) >= 40 && !(bodies.some((b) => b.edges?.includes(l)))) { const side = hatchedSide(l.points, evidence); if (side) { l.hatched = true; [l.back, l.hatching] = [side.side, side.hatching]; } }
  }

  // 7. Leaders from a name to what it names.
  const open = new Set(labels), links = [], give = (role, b, one) => { links.push({ role, b, one }); open.delete(b); };
  const word = (b) => /[a-z]{3}/i.test(printed(b)), reach = (p, b) => (!b.open && inside(p, b.points) ? 0 : lineDist(p, b.open ? b.points : [...b.points, b.points[0]]));
  const leads = [];
  for (const l of [...lines]) if (l.points.length === 2 && !l.dashed && l.width <= 0.75) {
    const found = [0, 1].map((i) => { const [b] = [...open].map((b) => ({ b, d: pointBox(l.points[i], b.box) })).filter(({ b, d }) => d <= (word(b) ? 7 : 5)).sort((p, q) => p.d - q.d), foot = l.points[1 - i]; return b && !pointBoxes(labels, foot) ? { b: b.b, foot, d: b.d } : null; }).filter(Boolean).sort((p, q) => p.d - q.d)[0];
    if (!found) continue;
    // One of a row of parallel lines is a wavefront, whatever stands beside it.
    if (lines.filter((m) => m !== l && m.points.length === 2 && between(slope(m), slope(l)) <= 2 && Math.abs(lengthOf(m.points) - lengthOf(l.points)) <= 0.35 * lengthOf(l.points)).length > 1 && !fan(lines, l, found.b)) continue;
    leads.push({ l, ...found });
  }
  function pointBoxes(list, p) { return list.some((b) => pointBox(p, b.box) <= 1); }
  function fan(list, l, b) { return list.filter((m) => m !== l && m.points.length === 2 && ends(m).some((p) => pointBox(p, b.box) <= 7)).length > 0 && word(b); }
  for (const { l } of leads) { lines.splice(lines.indexOf(l), 1); guides.push(l); }

  // 8. Wavefronts: rows of parallel lines, nested rings and nested arcs.
  const fronts = [], row = (own, more) => { fronts.push({ own, ...more }); lines = lines.filter((l) => !own.includes(l)); };
  const loose = lines.filter((l) => l.points.length === 2);
  while (loose.length) {
    const seed = loose.sort((p, q) => lengthOf(q.points) - lengthOf(p.points))[0], u = unit(minus(...seed.points)), off = (l) => cross(u, minus(centre(boxOf(l.points)), seed.points[0]));
    const like = loose.filter((l) => between(slope(l), slope(seed)) <= (lengthOf(l.points) > 0.5 * lengthOf(seed.points) ? 6 : 2.5) && Boolean(l.dashed) === Boolean(seed.dashed) && Math.abs(l.width - seed.width) <= 0.3).sort((p, q) => off(p) - off(q));
    // Neighbours stand at most about two spaces apart, and beside each other.
    const beside = (l, m) => { const [a, b] = [l, m].map((o) => o.points.map((p) => dot(u, minus(p, seed.points[0]))).sort((p, q) => p - q)); return Math.max(a[0], b[0]) - Math.min(a[1], b[1]) <= 0.6 * Math.max(a[1] - a[0], b[1] - b[0]); };
    const gaps = like.slice(1).map((l, i) => off(l) - off(like[i])).filter((g) => g > 0.8), usual = gaps.length ? middle(gaps) : 0;
    const at = like.indexOf(seed), own = [seed];
    for (const step of [1, -1]) for (let i = at + step, last = seed; like[i]; i += step) { if (Math.abs(off(like[i]) - off(last)) > 2.6 * usual + 1) break; if (beside(like[i], seed)) { own.push(like[i]); last = like[i]; } }
    // Many lines of one height are the compressions and rarefactions of one wave.
    if (like.length >= 20 && like.every((l) => Math.abs(lengthOf(l.points) - lengthOf(seed.points)) <= 2 && beside(l, seed))) own.splice(0, own.length, ...like);
    own.sort((p, q) => off(p) - off(q));
    for (const l of own) loose.splice(loose.indexOf(l), 1);
    if (own.length > 1) row(own, { shape: "straight", across: [-u[1], u[0]] });
  }
  if (rings.length) {
    const nests = [];
    for (const c of rings.sort((p, q) => { const [a, b] = [boxOf(p.points), boxOf(q.points)]; return b[2] - b[0] - a[2] + a[0]; })) { const nest = nests.find((n) => c.points.every((p) => inside(p, n.at(-1).points)) || (c.r && Math.abs(n[0].r - c.r) > 1 && dist(n[0].at, c.at) <= 2)); if (nest) nest.push(c); else nests.push([c]); }
    for (const nest of nests) if (nest.length > 1 || (nest[0].r > 8 && dots.some((d) => dist(d.at, nest[0].at) <= 3))) fronts.push({ own: nest.reverse(), shape: nest.every((c) => c.r) ? "circle" : "loop", at: nest[0].at }); else bodies.push({ ...nest[0], ring: true, box: boxOf(nest[0].points) });
  }
  const arcs = lines.filter((l) => l.curved && !l.dashed && bends(l.points)).map((l) => {
    const [a, b] = ends(l), chord = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], top = l.points.map((p) => ({ p, d: Math.abs(cross(unit(minus(b, a)), minus(p, a))) })).sort((p, q) => q.d - p.d)[0];
    const n = unit(minus(b, a)), side = Math.sign(cross(n, minus(top.p, a))), out = [-n[1] * side, n[0] * side];
    return { l, out, mid: [chord[0] + out[0] * top.d, chord[1] + out[1] * top.d], long: dist(a, b) };
    // One that closes on itself, or runs straight, faces no way.
  }).filter(({ out }) => out[0] || out[1]);
  while (arcs.length) {
    const seed = arcs.sort((p, q) => q.long - p.long)[0], own = arcs.filter((a) => dot(a.out, seed.out) > 0.9 && Math.abs(cross(seed.out, minus(a.mid, seed.mid))) <= 0.35 * seed.long);
    for (const a of own) arcs.splice(arcs.indexOf(a), 1);
    own.sort((p, q) => dot(seed.out, minus(p.mid, q.mid)));
    if (own.length > 1) row(own.map((a) => a.l), { shape: "arc", out: seed.out, mids: own.map((a) => a.mid) });
    // One arc between two lines that share a corner marks an angle.
    else if (seed.long < 60) { seed.l.arc = seed; }
  }

  // 9. The arrows: what a distance runs between, and which wavefronts an arrow crosses.
  const step = (f) => { const at = f.shape === "straight" ? f.own.map((l) => dot(f.across, centre(boxOf(l.points)))) : f.shape === "arc" ? f.mids.map((p) => dot(f.out, p)) : f.own.map((c) => (c.r ?? (boxOf(c.points)[2] - boxOf(c.points)[0]) / 2)); return at.slice(1).map((v, i) => Math.abs(v - at[i])).filter((v) => v > 0.8); };
  const hits = (l, f) => f.own.filter((o) => o.points.slice(1).some((p, i) => meet(l.points, [o.points[i], p]) != null));
  const feature = (w, x) => { const all = [...["crest", "trough"].flatMap((kind) => w.turns.filter((t) => t.kind === kind).map((t, i) => ({ name: `${kind} ${i + 1}`, x: t.at[0] }))), ...w.crossings.map((p, i) => ({ name: `crossing ${i + 1}`, x: p[0] }))].map((f) => ({ ...f, d: Math.abs(f.x - x) })).sort((p, q) => p.d - q.d)[0]; return all && all.d <= Math.max(2, 0.012 * (w.box[2] - w.box[0])) ? all.name : null; };
  const levelOf = (w, y) => { const [name, at] = Object.entries(w.levels).sort((p, q) => Math.abs(p[1] - y) - Math.abs(q[1] - y))[0]; return Math.abs(at - y) <= Math.max(1.6, 0.05 * (w.box[3] - w.box[1])) ? name : null; };
  for (const l of arrows) {
    const [w] = waves.filter((w) => pointBox(centre(boxOf(l.points)), w.box) <= 40).sort((p, q) => pointBox(centre(boxOf(l.points)), p.box) - pointBox(centre(boxOf(l.points)), q.box));
    if (l.both && w) {
      const flat = between(slope(l), 0) <= 2, upright = between(slope(l), 90) <= 2, marks = ends(l).sort((p, q) => (flat ? p[0] - q[0] : p[1] - q[1])).map((p) => (flat ? feature(w, p[0]) : upright ? levelOf(w, p[1]) : null));
      if (marks.every(Boolean)) { l.of = w; l.marks = marks; }
    } else for (const f of fronts) {
      const count = hits(l, f).length;
      const more = f.shape === "straight" && Math.abs(dot(unit(minus(...l.points)), f.across)) < 0.9 ? 0 : count;
      if (l.both ? more >= 1 : count >= 1) if (!l.of || count > l.count) { l.of = f; l.count = count; }
    }
    if (l.both && l.count) l.spaces = Math.max(1, Math.round(lengthOf(l.points) / (middle(step(l.of)) || lengthOf(l.points))));
  }
  // Short lines at the ends of a distance only carry it out from the wave.
  for (const l of [...lines]) if (l.points.length === 2 && !l.hatched && (waves.length ? between(slope(l), 0) <= 1 || between(slope(l), 90) <= 1 : false) && arrows.some((a) => a.both && between(slope(a), slope(l)) > 80 && ends(a).some((p) => segDist(p, ...l.points) <= 2.5))) { lines.splice(lines.indexOf(l), 1); guides.push(l); }
  if (waves.length) for (const l of [...lines]) if (l.points.length === 2 && (l.dashed || l.width <= 0.6) && between(slope(l), 0) <= 1 && waves.some((w) => ["crest", "trough"].some((k) => Math.abs(w.levels[k] - l.points[0][1]) <= 1.6))) { lines.splice(lines.indexOf(l), 1); guides.push(l); }

  // 10. Arcs that mark an angle between two lines; what is left is a boundary, or not read.
  const angles = [], sides = () => [...lines.filter((l) => l.points.length === 2), ...fronts.filter((f) => f.shape === "straight").flatMap((f) => f.own.map((l) => Object.assign(l, { row: f }))), ...bodies.flatMap((b) => b.edges ?? [])];
  for (const l of [...lines]) if (l.arc) {
    const own = ends(l).map((p) => sides().map((s) => ({ s, d: segDist(p, ...s.points) })).filter(({ d }) => d <= 1.5).sort((p1, q1) => p1.d - q1.d)[0]?.s);
    if (own.every(Boolean) && own[0] !== own[1]) { angles.push({ line: l, between: own }); lines.splice(lines.indexOf(l), 1); }
  }
  const curves = lines.filter((l) => l.points.length > 2 || l.curved);
  lines = lines.filter((l) => !curves.includes(l));
  if (curves.length > 1) return null;
  if (curves.length) { reasons.add("unread_line"); }
  const points = dots.map((d) => ({ ...d }));

  // A squared background behind a wave is its grid, not wavefronts.
  let grid = null;
  if (waves.length) {
    const flat = fronts.filter((f) => f.shape === "straight" && f.own.length > 2 && [0, 90].some((d) => between(slope(f.own[0]), d) <= 1)), [across, down] = [90, 0].map((d) => flat.find((f) => between(slope(f.own[0]), d) <= 1));
    if (across && down) { grid = [across, down]; for (const f of grid) fronts.splice(fronts.indexOf(f), 1); }
    if (labels.filter((b) => /^[−–-]?\d+(?:\.\d+)?$/.test(printed(b)) && Number(printed(b).replace(/[−–]/, "-")) !== 0 && !dots.some((d) => pointBox(d.at, b.box) <= 12)).length > 3) return null; // a graph with a scale
  }

  // 11. Whether this is a wave diagram at all.
  if (block.table || block.kind === "table") return null;
  // Tables, energy levels, spectra and scales are ruled lines too.
  const rowLines = fronts.filter((f) => f.shape === "straight").flatMap((f) => f.own), onRow = (p) => rowLines.some((l) => segDist(p, ...l.points) <= 1.5);
  if (!waves.length && arrows.some((l) => !l.both && l.points.every(onRow) && lengthOf(l.points) > 8)) return null;
  if (!waves.length) {
    const ruled = (f) => f.shape === "straight" && f.own.length > 2 && [...lines, ...rowLines].filter((l) => !f.own.includes(l) && l.points.length === 2 && l.points.every((p) => f.own.some((o) => segDist(p, ...o.points) <= 1)) && between(slope(l), slope(f.own[0])) > 85).length > 1;
    if (fronts.some(ruled)) return null;
    const told = arrows.some((l) => l.count && !l.points.every(onRow)) || labels.some((b) => /\bwaves?\b|wavefront|\bcrests?\b|ripple|barrier|harbour|shallow/i.test(printed(b))) || fronts.some((f) => f.shape !== "straight") || angles.length || (arrows.length && fronts.filter((f) => f.shape === "straight" && f.own.length > 2).length > 1);
    if (!told) return null;
  }
  const rows = fronts.filter((f) => f.own.length > 2);
  if (!waves.length && !rows.length && !fronts.some((f) => f.shape === "circle" || f.shape === "arc")) return null;
  if (!waves.length && !rows.length && lines.length + bodies.length > 3) return null;
  if (waves.length > 3 || lines.length > 8 || bodies.length > 6 || fronts.length > 8 || arrows.length > 14 || reasons.size > 1) return null;
  // Outlines with many turns are apparatus: people, boats, drums.
  if (bodies.some((b) => !b.ring && b.points.length > 60) || bodies.filter((b) => !b.ring && b.points.length > 8).length > 3) return null;

  // 12. Names: along a leader, inside a body, beside an arrow, a point or a line; else words where they stand.
  const target = (p) => [...points.map((s) => ({ s, d: Math.max(0, dist(p, s.at) - s.r) })), ...fronts.flatMap((f) => f.own.map((l) => ({ s: f, d: lineDist(p, l.points) }))), ...waves.map((w) => ({ s: w, d: lineDist(p, w.points) })), ...lines.map((l) => ({ s: l, d: lineDist(p, l.points) })), ...bodies.map((b) => ({ s: b, d: reach(p, b) + 0.5 }))].filter(({ d }) => d <= 3).sort((p1, q1) => p1.d - q1.d)[0]?.s;
  const places = [];
  for (const { b, foot } of leads) { const s = target(foot); if (s && !links.some((k) => k.b === b && k.one === s)) give("label", b, s); else if (!s) { const spot = { at: foot }; places.push(spot); give("label", b, spot); } }
  const taken = new Set(), near = [];
  for (const b of open) {
    const c = centre(b.box);
    for (const l of arrows) { const d = boxLine(l.points, b.box); if (d <= 12) near.push({ b, s: l, d }); }
    for (const l of axes) { const d = l.axis ? Math.min(boxLine(l.points, b.box), ...ends(l).map((p) => pointBox(p, b.box))) : Math.min(...ends(l).map((p) => pointBox(p, b.box))); if (d <= (l.axis && word(b) ? 25 : 14)) near.push({ b, s: l, d: d + (l.axis && word(b) ? 0 : 2) }); }
    for (const s of points) { const d = Math.max(0, pointBox(s.at, b.box) - s.r); if (d <= 9 && !word(b)) near.push({ b, s, d }); }
    for (const a of angles) { const d = boxLine(a.line.points, b.box); if (d <= 12 && !word(b)) near.push({ b, s: a, d: d - 2 }); }
    for (const s of bodies) if (!s.ring && s.area ? inside(c, s.points) : false) near.push({ b, s, d: word(b) && !/direction|wave|movement/i.test(printed(b)) ? -1 : 11 });
    for (const l of lines) if (!l.hatched) { const d = Math.min(...ends(l).map((p) => pointBox(p, b.box))); if (d <= 8 && printed(b).length <= 2) near.push({ b, s: l, d: d + 1 }); }
  }
  for (const { b, s } of near.sort((p, q) => p.d - q.d)) if (open.has(b) && (!taken.has(s) || (word(b) && !links.some((k) => k.one === s && !word(k.b)) && !points.includes(s)))) { taken.add(s); give("label", b, s); }
  for (const b of [...open]) { const spot = { at: centre(b.box) }; places.push(spot); give("label", b, spot); }

  // 13. The value: keys in reading order, and the drawing.
  const middleOf = (s) => s.at ?? (s.own ? centre(boxOf(s.own.flatMap((l) => l.points))) : s.line ? centre(boxOf(s.line.points)) : centre(boxOf(s.points)));
  const keyed = (list, name) => { list.sort((p, q) => Math.round((middleOf(p)[1] - middleOf(q)[1]) / 6) || middleOf(p)[0] - middleOf(q)[0]).forEach((s, i) => { s.key = `${name}:${i + 1}`; }); return list; };
  for (const [list, name] of [[waves, "wave"], [fronts, "fronts"], [arrows, "arrow"], [axes, "axis"], [bodies, "body"], [lines, "line"], [points, "point"], [angles, "angle"], [places, "place"]]) keyed(list, name);
  const share = (v) => Math.round(100 * v / wide), whole = (p) => bodies.filter((b) => !b.open && b.area && inside(p, b.points)).sort((p1, q1) => p1.area - q1.area)[0];
  const edge = (s) => s.row?.key ?? s.key ?? bodies.find((b) => b.edges?.includes(s))?.key;
  const kind = (b) => { const [l, t, r, d] = b.box ?? boxOf(b.points), thin = b.open || (b.points.length === 4 && Math.min(dist(b.points[0], b.points[1]), dist(b.points[1], b.points[2])) <= 0.25 * Math.max(dist(b.points[0], b.points[1]), dist(b.points[1], b.points[2]))); return thin ? "bar" : Math.max(r - l, d - t) >= 0.3 * wide ? "area" : "shape"; };
  const gaps = [], bars = bodies.filter((b) => kind(b) === "bar");
  for (let i = 0; i < bars.length; i++) for (let j = i + 1; j < bars.length; j++) {
    const [p, q] = [boxOf(bars[i].points), boxOf(bars[j].points)];
    for (const k of [0, 1]) { const over = Math.min(p[3 - k], q[3 - k]) - Math.max(p[1 - k], q[1 - k]), gap = Math.max(p[k], q[k]) - Math.min(p[k + 2], q[k + 2]); if (gap > 1 && over > 0.7 * Math.min(p[3 - k] - p[1 - k], q[3 - k] - q[1 - k]) && !bars.some((o) => o !== bars[i] && o !== bars[j] && o.points.some((c) => c[k] > Math.min(p[k + 2], q[k + 2]) && c[k] < Math.max(p[k], q[k])))) gaps.push({ between: [bars[i].key, bars[j].key], width: share(gap) }); }
  }
  // A painted body drawn after the wavefronts that reach it covers their ends.
  const covers = (b) => { const met = b.colour && !b.open ? fronts.flatMap((f) => f.own).filter((l) => l.points.some((p) => inside(p, b.points)) || l.points.length === 2 && b.points.some((p, i) => meet(l.points, [p, b.points[(i + 1) % b.points.length]]))) : []; return met.length > 0 && met.every((l) => l.seqno < b.seqno); };
  const rowOf = (f) => { const all = step(f), usual = all.length ? middle(all) : 0; return { key: f.key, shape: f.shape, count: f.own.length, ...(f.shape === "straight" ? { slope: facing(minus(f.own[0].points[1], f.own[0].points[0])) % 180 } : f.shape === "arc" ? { bulges: facing(f.out) } : {}), ...(all.length ? { spacing: share(usual), ...(Math.max(...all) > 1.35 * Math.min(...all) + 0.8 ? { uneven: true } : {}) } : {}), ...(f.own[0].dashed ? { dashed: true } : {}) }; };
  const on = (p) => { const [w] = waves.filter((w) => lineDist(p, w.points) <= 2.5); if (w) return { on: w.key, ...(feature(w, p[0]) ? { at: feature(w, p[0]) } : { height: Math.round(100 * (w.levels.rest - p[1]) / Math.max(1, (w.levels.trough - w.levels.crest) / 2)) }) }; const [r] = waves.filter((w) => Math.abs(w.levels.rest - p[1]) <= 1.5 && w.rest); if (r) return { on: r.rest.key, ...(feature(r, p[0]) ? { below_or_above: feature(r, p[0]) } : {}) }; const f = fronts.find((o) => o.at && dist(o.at, p) <= 4); return f ? { centre_of: f.key } : {}; };
  const ink = (l) => ({ line: l.points.map(point), width: r1(l.width), ...(l.curved ? { curved: true } : {}), ...(l.dashed ? { dashed: true } : {}), ...(l.heads ? { heads: l.heads.map((h) => ({ points: h.points.map(point), ...(h.open ? { open: true } : {}) })) } : {}) });
  const each = (list, make) => Object.fromEntries(list.map((one) => [one.key, make(one)])), some = (name, list) => (list.length ? { [name]: list } : {});
  const framed = boxWith(block.box, lines.filter((l) => l.hatching).map((l) => ({ line: l.points, side: l.back, hatching: l.hatching })));
  const value = {
    ...some("waves", waves.map((w) => ({ key: w.key, crests: w.turns.filter((t) => t.kind === "crest").length, troughs: w.turns.filter((t) => t.kind === "trough").length, ...(uneven(w) ? { uneven: true } : {}) }))),
    ...some("fronts", fronts.map(rowOf)),
    ...some("arrows", arrows.map((l) => ({ key: l.key, ...(l.both ? { both_ways: true, slope: slope(l) } : { direction: facing(minus(l.points[1], l.points[0])) }), ...(l.marks ? { of: l.of.key, from: l.marks[0], to: l.marks[1] } : l.of ? { across: l.of.key, ...(l.spaces ? { spaces: l.spaces } : {}) } : {}) }))),
    ...(grid ? { grid: { columns: grid[0].own.length - 1, rows: grid[1].own.length - 1 } } : {}),
    ...some("axes", axes.map((l) => ({ key: l.key, of: (l.rest ?? l.axis).key, kind: l.rest ? "rest level" : "upright" }))),
    ...some("bodies", bodies.map((b) => ({ key: b.key, kind: b.ring ? "ring" : kind(b), ...(b.colour ? { painted: true } : {}) }))),
    ...some("gaps", gaps),
    ...some("lines", lines.map((l) => ({ key: l.key, slope: slope(l), ...(l.dashed ? { dashed: true } : {}), ...(l.hatched ? { hatched: true } : {}) }))),
    ...some("angles", angles.map((a) => ({ key: a.key, between: a.between.map(edge) }))),
    ...some("points", points.map((p) => ({ key: p.key, ...on(p.at) }))),
    ...some("places", places.map((p) => ({ key: p.key, ...(whole(p.at) ? { in: whole(p.at).key } : {}) }))),
    ...(reasons.size ? { unrepresented: [{ key: "wave", reasons: [...reasons] }] } : {}),
    layout: { page, box: framed.map(r1), ...each2("waves", waves, ink), ...each2("fronts", fronts, (f) => f.own.map(ink)), ...each2("arrows", arrows, ink), ...each2("axes", axes, ink),
      ...each2("bodies", bodies, (b) => ({ points: b.points.map(point), width: r1(b.width), ...(b.open ? { open: true } : {}), ...(b.dashed ? { dashed: true } : {}), ...(b.colour ? { colour: b.colour } : {}), ...(covers(b) ? { over: true } : {}), ...(b.edges ? { edges: b.edges.map(ink) } : {}) })),
      ...each2("lines", lines, (l) => ({ ...ink(l), ...(l.back ? { back: l.back, hatching: l.hatching } : {}) })), ...each2("angles", angles, (a) => ink(a.line)), ...each2("points", points, (p) => ({ at: point(p.at), radius: r1(p.r) })), ...each2("places", places, (p) => ({ at: point(p.at) })),
      ...(guides.length ? { guides: guides.map(ink) } : {}), ...(hatch.length ? { hatching: hatch.map(ink) } : {}), ...(grid ? { grid: grid.flatMap((f) => f.own.map(ink)) } : {}) },
  };
  function each2(name, list, make) { return list.length ? { [name]: each(list, make) } : {}; }
  function uneven(w) { return ["crest", "trough"].some((k) => { const own = w.turns.filter((t) => t.kind === k).map((t) => t.at[1]); return Math.max(...own) - Math.min(...own) > 0.12 * (w.box[3] - w.box[1]); }); }
  return { value, links: links.map(({ role, b, one }) => ({ role, block: b, key: one.key })), box: framed, completeness: reasons.size ? "partial" : "complete" };
}
