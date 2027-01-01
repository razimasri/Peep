// Particles and counters (schema/native-formats.md §5 "particles"): circles in
// boxes or bags, as atoms and molecules or as balls to pick, with how many of
// each kind there are and how they are joined. Learned from 0653, 0654, 0580
// and 0607 papers of 2024 and 2025 (D12).
// Pure: page paths and blocks in, a "particles" value out, or null when the
// question speaks of neither (unless they make a lattice) or the figure holds
// anything but circles, the straight bonds between them and what contains them.
// What substance is shown is never said, only what is drawn.
import { nearby, placesOf } from "./near.js";
import { paintColour, subpaths, white, boxBox, boxOf, centre, corners, dist, mid, plain, point, r1, segDist, straight } from "./drawing-geometry.js";

const LOOSE = /\b(?:bags?|balls?|beads?|counters?|marbles?)\b/i;
const ABOUT = /\b(?:particles?|atoms?|molecules?|elements?|compounds?|mixtures?|alloys?|ions?|ionic|lattices?|giant|bags?|balls?|beads?|counters?|marbles?)\b/i;

export function particles(block, page, owned, text, paths, excluded, images = [], others = []) {
  const printed = (b) => String(text.get(b) ?? "").replace(/\s+/g, " ").trim(), frame = [block.box[0] - 3, block.box[1] - 3, block.box[2] + 3, block.box[3] + 3];
  const labels = owned.filter((b) => b.kind !== "response_space" && b.box && printed(b));
  const spoken = [...labels, ...others].some((b) => ABOUT.test(printed(b)));
  if (images.some((image) => { const box = "visibleBox" in image ? image.visibleBox : image.bbox; return box && boxBox(box, block.box) === 0; })) return null;

  // 1. Ink: circles in the order they are painted, a fill and its outline as
  // one; closed or open outlines that hold them; and straight bonds.
  const circles = [], circleAt = placesOf(0.6), holders = [], rings = [], cleared = [];
  let bonds = [];
  for (const path of paths) {
    if (excluded.has(path.seqno) || path.paint === "endPath" || !path.bbox || boxBox(path.bbox, frame) !== 0) continue;
    const fill = /fill/i.test(path.paint), ink = /stroke/i.test(path.paint) && !white(path), colour = fill ? (white(path) ? "#ffffff" : paintColour(path)) : null, width = path.lineWidth ?? 0;
    // A line cleared in white before another is drawn over it, which so passes in front.
    if (!fill && !ink) { cleared.push(...subpaths(path).filter((l) => !l.curved).flatMap((l) => l.slice(1).map((q, i) => [l[i], q]))); continue; }
    for (const points of subpaths(path, 8)) {
      const box = boxOf(points), w = box[2] - box[0], h = box[3] - box[1], at = centre(box), r = (w + h) / 4;
      if (boxBox(box, frame) !== 0) continue;
      const closed = dist(points[0], points.at(-1)) <= 0.5 + 0.05 * r;
      if (points.curved && closed && r >= 1.5 && r <= 22 && Math.abs(w - h) <= 0.04 * w + 0.3 && points.every((p) => Math.abs(dist(p, at) - r) <= 0.04 * r + 0.2)) {
        const same = circleAt.near(at).findLast((c) => dist(c.at, at) <= 0.6 && Math.abs(c.r - r) <= 0.6);
        if (same) { if (fill) same.colour = colour; if (ink) same.width = width; } else { circles.push({ at, r, colour, width: ink ? width : 0 }); circleAt.add(at, circles.at(-1)); }
      } else if (fill && !ink) { if (!white(path) && Math.min(w, h) > 0.1 && points.length > 2) return null; }
      else if (!points.curved && closed && corners(points).length === 4) holders.push({ kind: "box", points: corners(points), box, width });
      else if (!points.curved && !closed) for (let i = 1; i < points.length; i++) bonds.push({ line: [points[i - 1], points[i]], width });
      else if (!points.curved) rings.push({ points: plain(points), width });
      else if (Math.min(w, h) > 25) holders.push({ kind: "outline", points, box, width });
      else return null;
    }
  }
  if (circles.length < 3 || circles.length > 150 || circles.some((c) => !c.width && (c.colour ?? "#ffffff") === "#ffffff")) return null;
  // A square between four circles, corner in circle, is a ring of bonds.
  const held = (p) => circles.some((c) => dist(p, c.at) <= c.r);
  for (const h of [...holders]) if (h.kind === "box" && h.points.every(held)) {
    holders.splice(holders.indexOf(h), 1);
    h.points.forEach((p, i) => bonds.push({ line: [p, h.points[(i + 1) % 4]], width: h.width }));
  }
  for (const { points, width } of rings) {
    if (!points.every(held)) return null;
    for (let i = 1; i < points.length; i++) bonds.push({ line: [points[i - 1], points[i]], width });
  }
  // A line through a circle between its ends is a bond on either side of it.
  for (let i = 0; i < bonds.length; i++) {
    const { line: [p, q], width } = bonds[i], on = circles.find((c) => segDist(c.at, p, q) <= 0.4 * c.r && dist(c.at, p) > 1.5 * c.r && dist(c.at, q) > 1.5 * c.r);
    if (on) bonds.splice(i--, 1, { line: [p, on.at], width }, { line: [on.at, q], width });
  }
  const clearedNear = nearby(cleared, boxOf), bondAt = placesOf(1.5);
  for (const b of bonds) b.front = clearedNear(boxOf(b.line), 1).some(([q, r]) => b.line.every((p) => segDist(p, q, r) <= 0.8));
  bonds.sort((a, b) => a.front - b.front);
  // The same bond drawn twice is one.
  bonds = bonds.filter((b) => {
    const at = mid(...b.line), known = bondAt.near(at).some((o) => [o.line, [...o.line].reverse()].some((l) => l.every((p, k) => dist(p, b.line[k]) <= 1.5)));
    bondAt.add(at, b);
    return !known;
  });
  if (holders.length > 8) return null;
  // The same box drawn twice is one.
  for (let i = holders.length - 1; i > 0; i--) if (holders.slice(0, i).some((o) => o.box.every((v, k) => Math.abs(v - holders[i].box[k]) <= 1.5))) holders.splice(i, 1);
  const holds = (h, c) => c.at[0] > h.box[0] && c.at[0] < h.box[2] && c.at[1] > h.box[1] && c.at[1] < h.box[3];
  if (holders.length && (circles.some((c) => holders.filter((h) => holds(h, c)).length !== 1) || holders.some((h) => !circles.some((c) => holds(h, c))))) return null;
  holders.sort((a, b) => a.box[1] - b.box[1] > 5 ? 1 : b.box[1] - a.box[1] > 5 ? -1 : a.box[0] - b.box[0]);
  holders.forEach((h, i) => { h.key = "container:" + (i + 1); });

  // 2. Kinds: one shade, one size and the same sign or symbol in it. Sizes that
  // differ by little are one, as drawn by hand.
  for (const b of labels) { const c = circles.find((one) => dist(one.at, centre(b.box)) <= 0.6 * one.r); if (c && printed(b).length <= 6) { c.mark = printed(b); c.block = b; } }
  const shade = (hex) => { const v = [1, 3, 5].reduce((sum, i) => sum + parseInt((hex ?? "#ffffff").slice(i, i + 2), 16), 0) / 3; return v >= 245 ? "white" : v <= 60 ? "black" : "grey"; };
  const kinds = [];
  for (const c of circles) {
    c.fill = shade(c.colour);
    let kind = kinds.find((k) => k.fill === c.fill && k.mark === c.mark && Math.abs(k.r - c.r) <= 0.15 * k.r);
    if (!kind) kinds.push(kind = { fill: c.fill, mark: c.mark, r: c.r, count: 0 });
    kind.count++;
    c.kind = kind;
  }
  if (kinds.length > 6) return null;
  const largest = Math.max(...kinds.map((k) => k.r));
  kinds.forEach((k, i) => { k.key = "kind:" + (i + 1); });

  // 3. Groups: circles that touch or that a bond joins. Packed circles, where
  // each touches several more, have none, and nor have balls lying in a bag.
  const group = circles.map((_, i) => i), root = (i) => (group[i] === i ? i : root(group[i])), join = (i, j) => { group[root(i)] = root(j); };
  circles.forEach((c, i) => circles.slice(0, i).forEach((o, j) => { if (dist(c.at, o.at) - c.r - o.r <= 0.25 * Math.min(c.r, o.r)) join(i, j); }));
  for (const b of bonds) {
    const ends = b.line.map((p) => circles.map((c, i) => ({ i, d: dist(p, c.at) - c.r })).sort((a, b) => a.d - b.d)[0]);
    if (!straight(b.line) || ends.some(({ d }) => d > 2) || ends[0].i === ends[1].i) return null;
    join(ends[0].i, ends[1].i);
    b.of = ends.map(({ i }) => circles[i].kind.key).sort();
  }
  const found = new Map();
  circles.forEach((c, i) => found.set(root(i), [...(found.get(root(i)) ?? []), c]));
  const touching = [...found.values()].some((list) => list.length > (bonds.length ? 12 : new Set(list.map((c) => c.kind)).size > 1 ? 6 : 4)), groups = [];
  // More than a molecule: every circle is bonded into one structure, said by its bonds.
  const between = new Map();
  for (const b of bonds) between.set(b.of.join(), (between.get(b.of.join()) ?? 0) + 1);
  const lattice = bonds.length > 8 && found.size === 1 && [...between].sort().map(([of, count]) => ({ of: of.split(","), count }));
  if (!spoken && !lattice) return null; // a lattice shows what it is
  const loose = holders.some((h) => h.kind === "outline") || [...labels, ...others].some((b) => LOOSE.test(printed(b)));
  if (!lattice && !touching && !loose) for (const list of found.values()) {
    const of = list.map((c) => c.kind.key).sort(), within = holders.find((h) => holds(h, list[0]))?.key;
    const same = groups.find((g) => g.in === within && g.of.join() === of.join());
    if (same) same.count++; else groups.push({ in: within, of, count: 1 });
  }
  const order = (g) => holders.findIndex((h) => h.key === g.in);
  groups.sort((a, b) => order(a) - order(b) || a.of.join().localeCompare(b.of.join()));

  // 4. Names: of a container, printed over or under it ("Bag A").
  const links = [], claims = [], reasons = new Set();
  const under = (b) => holders.find((h) => Math.abs(centre(b.box)[0] - (h.box[0] + h.box[2]) / 2) <= 6 && ((b.box[1] >= h.box[3] - 2 && b.box[1] - h.box[3] <= 16) || (b.box[3] <= h.box[1] + 2 && h.box[1] - b.box[3] <= 16)));
  for (const c of circles) if (c.block) links.push({ role: "mark", key: c.kind.key, block: c.block });
  for (const b of labels) if (!circles.some((c) => c.block === b)) { const h = under(b); if (!h) reasons.add("unlinked_label"); links.push({ role: "label", key: h?.key ?? "", block: b }); }
  for (const b of others) if (!b.owner && b.box && /^(?:bag|box|jar)\s+\w{1,8}$/i.test(printed(b)) && under(b)) { claims.push(b); links.push({ role: "label", key: under(b).key, block: b }); }

  const value = {
    ...(holders.length ? { containers: holders.map(({ key, kind }) => ({ key, kind })) } : {}),
    kinds: kinds.map(({ key, fill, mark, r, count }) => ({ key, fill, ...(mark ? { mark } : {}), size: Math.round(100 * r / largest), count,
      // How many are in each of several containers.
      ...(holders.length > 1 ? { in: Object.fromEntries(holders.map((h) => [h.key, circles.filter((c) => c.kind.key === key && holds(h, c)).length]).filter(([, n]) => n)) } : {}) })),
    ...(loose ? {} : lattice ? { lattice } : touching ? { touching: true } : { groups: groups.map((g, i) => ({ key: "group:" + (i + 1), ...(g.in ? { in: g.in } : {}), of: g.of, count: g.count })) }),
    ...(reasons.size ? { unrepresented: [{ key: "particles", reasons: [...reasons] }] } : {}),
    layout: {
      page, box: block.box.map(r1),
      ...(holders.length ? { containers: Object.fromEntries(holders.map((h) => [h.key, { points: h.points.map(point), width: r1(h.width), ...(h.kind === "outline" && dist(h.points[0], h.points.at(-1)) > 1 ? { open: true } : {}) }])) } : {}),
      circles: circles.map((c) => ({ at: point(c.at), radius: r1(c.r), kind: c.kind.key, colour: c.colour ?? "#ffffff", width: r1(c.width) })),
      ...(bonds.length ? { bonds: bonds.map((b) => ({ line: b.line.map(point), width: r1(b.width), ...(b.front ? { front: true } : {}) })) } : {}),
    },
  };
  return { value, links, claims, completeness: reasons.size ? "partial" : "complete" };
}
