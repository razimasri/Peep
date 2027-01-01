// Native Venn diagrams (schema/native-formats.md §5 "Venn diagrams"): the sets,
// the regions they make, what is printed in each region and which are shaded,
// read from a figure's circles, frame, fills and labels. Learned from 0580 and
// 0607 papers of 2024 and 2025 (D12).
// Pure: geometry in, a "venn" value out, or null when the figure is not one or
// more circles in a rectangle. What cannot be explained is listed under
// `unrepresented`, never guessed.
import { spendComparisons, subpaths, white, axisOf, boxBox, boxOf, centre, corners, dist, r1 } from "./drawing-geometry.js";

const UNIVERSAL = /^(?:[ℰξεE𝓔𝜉]|U|universal set)$/u;
// Whether a point is inside an outline of several closed lines, by the path's own fill rule.
function filled([x, y], lines, evenOdd) {
  let turns = 0, crossed = 0;
  for (const points of lines) for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    spendComparisons(1);
    const [ax, ay] = points[j], [bx, by] = points[i];
    if ((ay > y) === (by > y) || x >= ax + (bx - ax) * (y - ay) / (by - ay)) continue;
    crossed++;
    turns += by > ay ? 1 : -1;
  }
  return evenOdd ? crossed % 2 === 1 : turns !== 0;
}

// How far a point stands outside a set's outline, a circle or an upright
// ellipse, along the line from its centre (negative inside).
const beyond = ([x, y], { c, r, ry }) => { const d = Math.hypot(x - c[0], y - c[1]), t = Math.hypot((x - c[0]) / r, (y - c[1]) / ry); return t ? d * (1 - 1 / t) : -Math.min(r, ry); };

// block: a figure that is neither a chart nor a flow graph; owned: the labels
// it owns; text: their printed text; paths: the page's vector paths; images:
// its raster images; others: the page's text blocks the figure does not own;
// spaces: its answer spaces.
export function venn(block, page, owned, text, paths, excluded, images = [], others = [], spaces = []) {
  const [bx0, by0, bx1, by1] = block.box, around = [bx0 - 3, by0 - 3, bx1 + 3, by1 + 3];
  const circles = [], rects = [], fills = [], odd = [], reasons = new Set();
  for (const path of paths) {
    if (excluded.has(path.seqno) || path.paint === "endPath" || !path.bbox || boxBox(path.bbox, around) > 0) continue;
    const lines = subpaths(path), blank = white(path);
    const large = Math.min(path.bbox[2] - path.bbox[0], path.bbox[3] - path.bbox[1]) >= 10 && Math.max(path.bbox[2] - path.bbox[0], path.bbox[3] - path.bbox[1]) >= 20;
    if (/fill/i.test(path.paint) && large) {
      // A clip hides part of a fill and its shape is not known.
      const cut = path.clip && !(path.clip[0] <= path.bbox[0] + 1 && path.clip[1] <= path.bbox[1] + 1 && path.clip[2] >= path.bbox[2] - 1 && path.clip[3] >= path.bbox[3] - 1);
      if (cut && !blank) reasons.add("unclear_shading");
      fills.push({ lines, evenOdd: /^eo/i.test(path.paint), blank, box: boxOf(lines.flat()) });
    }
    if (!/stroke/i.test(path.paint)) {
      if (!large && !blank) odd.push({ box: path.bbox, mark: true });
      continue;
    }
    if (blank) continue;
    for (const points of lines) {
      const box = boxOf(points), w = box[2] - box[0], h = box[3] - box[1], c = centre(box), round = Math.abs(w - h) <= 0.03 * w + 0.5, [r, ry] = round ? [(w + h) / 4, (w + h) / 4] : [w / 2, h / 2];
      const closed = points.closed || (points.length > 3 && dist(points[0], points.at(-1)) <= 0.5);
      const shape = closed ? corners(points) : points;
      if (closed && points.curved && Math.min(r, ry) >= 15 && Math.max(r, ry) <= 2.5 * Math.min(r, ry) && points.every((p) => Math.abs(beyond(p, { c, r, ry })) <= 0.03 * r + 0.3)) {
        if (!circles.some((o) => dist(o.c, c) <= 1 && Math.abs(o.r - r) <= 1 && Math.abs(o.ry - ry) <= 1)) circles.push({ c, r, ry, box });
      } else if (closed && shape.length === 4 && shape.every((p, i) => axisOf(p, shape[(i + 1) % 4]) !== null)) {
        if (!rects.some((o) => o.every((v, i) => Math.abs(v - box[i]) <= 1))) rects.push(box);
      } else odd.push({ box, points });
    }
  }
  // One rectangle round one to four circles, each wholly inside it.
  const [frame] = [...rects].sort((a, b) => (b[2] - b[0]) * (b[3] - b[1]) - (a[2] - a[0]) * (a[3] - a[1]));
  const inside = (b) => b[0] >= frame[0] - 1 && b[1] >= frame[1] - 1 && b[2] <= frame[2] + 1 && b[3] <= frame[3] + 1;
  if (!frame || !circles.length || circles.length > 4 || !circles.every(({ box }) => inside(box))) return null;
  if (circles.length === 1 && circles[0].r < 0.2 * Math.min(frame[2] - frame[0], frame[3] - frame[1])) return null;
  // A shaded region stroked along the sets' own outlines adds nothing.
  const traced = ({ points }) => points && points.every((p) => circles.some((set) => Math.abs(beyond(p, set)) <= 1));
  // Nor do the letters' own outlines, stroked over printed text.
  const lettered = ({ box }) => owned.some((b) => b.box && box[0] >= b.box[0] - 1 && box[1] >= b.box[1] - 1 && box[2] <= b.box[2] + 1 && box[3] <= b.box[3] + 1);
  odd.splice(0, odd.length, ...odd.filter((one) => !traced(one) && !lettered(one)));
  if (rects.length > 1 || odd.length > 6) return null;
  circles.sort((a, b) => a.c[0] - b.c[0] || a.c[1] - b.c[1]);
  const sets = circles.map((circle, i) => ({ ...circle, key: "set:" + (i + 1) }));
  const at = (p) => sets.filter((set) => beyond(p, set) < 0).map(({ key }) => key).join();

  // 1. The regions, by sampling the frame: which exist, and which are shaded.
  const seen = new Map(), step = 2;
  for (let x = frame[0] + 2; x < frame[2] - 1; x += step) for (let y = frame[1] + 2; y < frame[3] - 1; y += step) {
    // The outlines themselves tell nothing.
    if (sets.some((set) => Math.abs(beyond([x, y], set)) <= 1.5)) continue;
    const region = seen.get(at([x, y])) ?? { points: 0, shaded: 0 };
    region.points++;
    const top = fills.filter(({ lines, evenOdd, box: [x0, y0, x1, y1] }) => x >= x0 && x <= x1 && y >= y0 && y <= y1 && filled([x, y], lines, evenOdd)).at(-1);
    if (top && !top.blank) region.shaded++;
    seen.set(at([x, y]), region);
  }
  const regions = [...seen].filter(([, { points }]) => points >= 6)
    .map(([key, { points, shaded }]) => ({ in: key ? key.split(",") : [], share: shaded / points }))
    .sort((a, b) => a.in.length - b.in.length || a.in.join().localeCompare(b.in.join()));
  regions.forEach((region, i) => { region.key = "region:" + (i + 1); });
  if (regions.some(({ share }) => share > 0.04 && share < 0.96)) reasons.add("unclear_shading");

  // 2. Names: each circle's is the nearest text just outside it, or inside its
  // own edge. The universal set's stands at the frame's top left corner.
  const printed = (b) => String(text.get(b) ?? "").trim();
  const labels = owned.filter((b) => b.box && printed(b)), links = [], left = new Set(labels);
  const named = new Set();
  // The point of a label nearest a set's middle, past its outline.
  const nearest = (set, [x0, y0, x1, y1]) => beyond([Math.max(x0, Math.min(x1, set.c[0])), Math.max(y0, Math.min(y1, set.c[1]))], set);
  // A set drawn wholly inside another has its name inside that one too.
  const holds = (other, { c, r, ry }) => [[c[0] - r, c[1]], [c[0] + r, c[1]], [c[0], c[1] - ry], [c[0], c[1] + ry]].every((p) => beyond(p, other) < 0);
  const pairs = labels.filter((b) => !/^[\d.,\s/–-]+$/.test(printed(b)) && inside(b.box))
    .flatMap((b) => sets.map((set) => ({ b, set, away: beyond(centre(b.box), set) })))
    // Text that runs into a circle or a second one is what is in it, not its name.
    .filter(({ b, set, away }) => away > (/^\p{Lu}$/u.test(printed(b)) ? -9 : 0) && nearest(set, b.box) <= 12 &&
      sets.every((other) => other === set || beyond(centre(b.box), other) > 0 || holds(other, set)))
    .sort((p, q) => Math.abs(p.away) - Math.abs(q.away));
  for (const { b, set } of pairs) {
    if (!left.has(b) || named.has(set)) continue;
    named.add(set);
    left.delete(b);
    set.name = b.box;
    links.push({ role: "label", key: set.key, block: b });
  }
  if (named.size < sets.length) reasons.add("unnamed_set");
  const corner = (b) => boxBox(b, [frame[0] - 14, frame[1] - 4, frame[0] + 14, frame[1] + 16]) === 0;
  let universal = false;
  for (const b of left) if (UNIVERSAL.test(printed(b)) && corner(b.box) && !universal) {
    universal = true;
    left.delete(b);
    links.push({ role: "label", key: "universal", block: b });
  }
  // It can stand just past the figure's edge, and so not be the figure's own.
  const beside = universal ? null : others.find((b) => !b.owner && b.box && UNIVERSAL.test(printed(b)) && corner(b.box));
  if (beside) {
    universal = true;
    links.push({ role: "label", key: "universal", block: beside });
  }
  // The script letter for the universal set can be drawn, not typed.
  const drawn = odd.filter(({ box, mark }) => mark && corner(box) && box[2] <= frame[0] + 1);
  const symbol = !universal && drawn.length ? boxOf(drawn.flatMap(({ box }) => [[box[0], box[1]], [box[2], box[3]]])) : null;
  if (odd.some((o) => !drawn.includes(o))) reasons.add("unread_mark");

  // 3. What is printed in a region, or left to write there.
  const regionOf = (b) => inside(b) && regions.find((region) => region.in.join() === at(centre(b)));
  for (const b of left) {
    const region = regionOf(b.box);
    // Text outside the frame is a caption ("A ∩ B′") or stray, not a content.
    if (!region && boxBox(b.box, frame) === 0) reasons.add("unlinked_label");
    links.push({ role: region ? "content" : "label", key: region ? region.key : "", block: b });
  }
  for (const b of others) if (b.box && !b.owner && printed(b) && printed(b).length <= 12 && inside(b.box)) links.push({ role: "content", key: regionOf(b.box)?.key ?? "", block: b });
  const blanks = {};
  for (const b of spaces) if (b.box && inside(b.box)) {
    const region = regionOf(b.box);
    if (!region) continue;
    links.push({ role: "response", key: region.key, block: b });
    (blanks[region.key] ??= []).push(b.box.map(r1));
  }
  if (images.some((image) => image.bbox && boxBox(image.bbox, block.box) === 0)) reasons.add("picture");

  const value = {
    sets: sets.map(({ key }) => ({ key })),
    regions: regions.map(({ key, in: within, share }) => ({ key, in: within, ...(share >= 0.96 ? { shaded: true } : {}) })),
    ...(reasons.size ? { unrepresented: [{ key: "venn", reasons: [...reasons] }] } : {}),
    layout: {
      page,
      box: block.box.map(r1),
      frame: frame.map(r1),
      sets: Object.fromEntries(sets.map(({ key, c, r, ry, name }) => [key, { centre: c.map(r1), radius: r1(r), ...(ry !== r ? { radius_y: r1(ry) } : {}), ...(name ? { name: name.map(r1) } : {}) }])),
      ...(symbol ? { universal: symbol.map(r1) } : {}),
      ...(Object.keys(blanks).length ? { spaces: blanks } : {}),
    },
  };
  return { value, links, completeness: reasons.size ? "partial" : "complete" };
}
