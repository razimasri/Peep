// Boxes of text (schema/native-formats.md §5 "panel"): a list of numbers, a
// rule, a worked calculation or a notice in a ruled box, and number cards side
// by side. Learned from 0580 and 0607 papers of 2024 and 2025 (D12).
// Pure: page paths and blocks in, a "panel" value out, or null when the figure
// holds anything but separate boxes with words in them.
import { paintColour, subpaths, white, boxBox, boxOf, centre, dist, r1 } from "./drawing-geometry.js";

// A closed outline as a box, square or round at the corners, or null.
function boxed(points) {
  const box = boxOf(points), [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0, reach = 0.4 * Math.min(w, h);
  if (Math.min(w, h) < 8 || dist(points[0], points.at(-1)) > 1) return null;
  const top = points.filter(([, y]) => y - y0 <= 0.3).map(([x]) => x);
  const edge = ([x, y]) => Math.min(x - x0, x1 - x, y - y0, y1 - y) <= 0.5, corner = ([x, y]) => Math.min(x - x0, x1 - x) <= reach && Math.min(y - y0, y1 - y) <= reach;
  if (!points.every((p) => edge(p) || corner(p)) || !points.curved && !points.every(edge)) return null;
  const radius = Math.max(0, top.reduce((left, x) => Math.min(left, x), Infinity) - x0);
  return radius > reach + 0.5 || (radius > 0.5) !== Boolean(points.curved) ? null : { box, radius };
}

export function panels(block, page, owned, text, paths, excluded, images = [], others = [], spaces = [], evidence = null, equations = []) {
  const printed = (b) => String(text.get(b) ?? "").replace(/\s+/g, " ").trim(), frame = [block.box[0] - 3, block.box[1] - 3, block.box[2] + 3, block.box[3] + 3];
  // The words can still be the question's own text: what stands wholly inside is the box's.
  const claims = [...others, ...equations].filter((b) => !b.owner && b.box && printed(b) && boxBox(b.box, frame) === 0);
  const labels = [...new Set([...owned, ...claims, ...spaces.filter((b) => b.box && boxBox(b.box, frame) === 0)])].filter((b) => b.box && (b.kind === "response_space" || printed(b)));
  if (!labels.length || images.some((image) => { const box = "visibleBox" in image ? image.visibleBox : image.bbox; return box && boxBox(box, block.box) === 0; })) return null;
  const found = [];
  for (const path of paths) {
    if (excluded.has(path.seqno) || path.paint === "endPath" || !path.bbox || boxBox(path.bbox, frame) !== 0) continue;
    const fill = /fill/i.test(path.paint), ink = /stroke/i.test(path.paint) && !white(path);
    if (!ink && white(path)) continue;
    for (const points of subpaths(path)) {
      const box = boxOf(points), inside = labels.some((b) => b.kind !== "response_space" && box[0] >= b.box[0] - 2 && box[2] <= b.box[2] + 2 && box[1] >= b.box[1] - 2 && box[3] <= b.box[3] + 2);
      if (boxBox(box, frame) !== 0 || inside) continue; // the bar of a fraction or root
      const one = boxed(points);
      if (!one) return null;
      const same = found.find((p) => p.box.every((v, i) => Math.abs(v - one.box[i]) <= 1)), look = { ...(fill && !white(path) ? { colour: paintColour(path) } : {}), ...(ink ? { width: path.lineWidth ?? 1 } : {}) };
      if (same) Object.assign(same, look); else found.push({ ...one, ...look });
      if (found.length > 40) return null;
    }
  }
  const within = (b, p) => { const [x, y] = centre(b.box); return x > p.box[0] && x < p.box[2] && y > p.box[1] && y < p.box[3]; };
  if (!found.length || found.length > 40 || found.some((p, i) => !p.width || found.slice(0, i).some((o) => Math.min(p.box[2], o.box[2]) - Math.max(p.box[0], o.box[0]) > 1.5 && Math.min(p.box[3], o.box[3]) - Math.max(p.box[1], o.box[1]) > 1.5))) return null;
  // A shape with sizes, or with names beside it, is no box of words.
  if (labels.some((b) => !found.some((p) => within(b, p)) || /^[\d.]+ ?(?:mm|cm|m|km)$|not to/i.test(printed(b)))) return null;
  if (found.some((p) => !labels.some((b) => within(b, p))) || others.some((b) => !b.owner && !claims.includes(b) && b.box && found.some((p) => within(b, p)))) return null;
  found.sort((a, b) => (Math.abs(a.box[1] - b.box[1]) > 5 ? a.box[1] - b.box[1] : a.box[0] - b.box[0]));
  found.forEach((p, i) => { p.key = "panel:" + (i + 1); });
  // The words of each box by line, as a formula comes in pieces: a piece is on
  // the line it overlaps most, and its links stand in reading order.
  const links = [];
  for (const p of found) {
    const rows = [];
    for (const b of labels.filter((one) => within(one, p)).sort((a, b) => b.box[3] - b.box[1] - a.box[3] + a.box[1])) {
      const shared = (row) => Math.min(row.y1, b.box[3]) - Math.max(row.y0, b.box[1]), row = [...rows].sort((r, s) => shared(s) - shared(r))[0];
      if (row && shared(row) >= 0.35 * (b.box[3] - b.box[1])) row.blocks.push(b); else rows.push({ y0: b.box[1], y1: b.box[3], blocks: [b] });
    }
    rows.sort((r, s) => r.y0 - s.y0);
    p.lines = rows.map((row) => row.blocks.length);
    for (const row of rows) for (const b of row.blocks.sort((a, b) => a.box[0] - b.box[0])) links.push({ role: b.kind === "response_space" ? "response" : "text", key: p.key, block: b });
  }
  const value = {
    panels: found.map(({ key, radius, colour, lines }) => ({ key, lines, ...(radius ? { corners: "round" } : {}), ...(colour ? { shaded: true } : {}) })),
    layout: { page, box: block.box.map(r1), panels: Object.fromEntries(found.map(({ key, box, radius, colour, width }) => [key, { box: box.map(r1), ...(radius ? { radius: r1(radius) } : {}), width: r1(width), ...(colour ? { colour } : {}) }])) },
  };
  const blanks = labels.filter((b) => b.kind === "response_space").map((b) => b.box.map(r1));
  if (blanks.length) value.layout.spaces = blanks;
  return { value, links, claims, completeness: "complete" };
}
