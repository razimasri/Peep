// Native Venn renderer (schema/native-formats.md §5 "Venn diagrams", §8.3).
// Host code: draws a `complete` venn object, its frame, circles and shaded
// regions, at the printed places (the layout hint), as an SVG picture in the
// paper's page points. Names and contents are the figure's own label blocks,
// composited over the picture as in Paper. The look comes from
// webui/native/paper.css (D6).
import { singleRegion } from "../spatial.js";
import { sheetStyle } from "./flow-graph.js";
import { UNIVERSAL_SET } from "../universal-set.js";

const area = b => Array.isArray(b) && b.length === 4 && b.every(Number.isFinite);
const n = value => Math.round(value * 100) / 100;
const FULL = 2 * Math.PI;

// The outline of a region as SVG path data for the even-odd rule: the arcs of
// the circles that have the region on one side only, joined end to end, and
// the frame for the region outside every set.
export function regionPath({ in: within }, { frame, sets }) {
  const circles = Object.entries(sets).map(([key, { centre: [x, y], radius: r }]) => ({ key, x, y, r }));
  const isRegion = (px, py) => circles.every(({ key, x, y, r }) => (Math.hypot(px - x, py - y) < r) === within.includes(key));
  const arcs = [], whole = [];
  for (const a of circles) {
    const cuts = circles.filter(b => b !== a).flatMap(b => {
      const d = Math.hypot(b.x - a.x, b.y - a.y), cosine = (a.r * a.r + d * d - b.r * b.r) / (2 * a.r * d);
      if (!d || Math.abs(cosine) >= 1) return [];
      const to = Math.atan2(b.y - a.y, b.x - a.x), half = Math.acos(cosine);
      return [to - half, to + half];
    }).map(angle => (angle % FULL + FULL) % FULL).sort((p, q) => p - q);
    const spans = cuts.length ? cuts.map((from, i) => [from, i + 1 < cuts.length ? cuts[i + 1] : cuts[0] + FULL]) : [[0, FULL]];
    for (const [from, to] of spans) {
      const middle = (from + to) / 2, beside = r => isRegion(a.x + r * Math.cos(middle), a.y + r * Math.sin(middle));
      if (to - from < 1e-6 || beside(a.r - 0.5) === beside(a.r + 0.5)) continue;
      const count = Math.max(2, Math.ceil((to - from) / 0.07));
      const points = Array.from({ length: count + 1 }, (_, i) => { const t = from + (to - from) * i / count; return [a.x + a.r * Math.cos(t), a.y + a.r * Math.sin(t)]; });
      (cuts.length ? arcs : whole).push(points);
    }
  }
  const loops = [...whole], near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.6;
  while (arcs.length) {
    const loop = arcs.shift();
    for (let k; !near(loop[0], loop.at(-1)) && (k = arcs.findIndex(arc => near(arc[0], loop.at(-1)) || near(arc.at(-1), loop.at(-1)))) >= 0;) {
      const [arc] = arcs.splice(k, 1);
      loop.push(...(near(arc[0], loop.at(-1)) ? arc : [...arc].reverse()));
    }
    loops.push(loop);
  }
  const [x0, y0, x1, y1] = frame;
  if (!within.length) loops.unshift([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
  return loops.map(points => "M" + points.map(([x, y]) => `${n(x)},${n(y)}`).join("L") + "Z").join("");
}

// The block's drawable Venn diagram, or null: complete, with a layout on the
// page of the block's single source region.
export function vennObject(block) {
  const object = (block?.native ?? []).find(item => item.format === "venn");
  const layout = object?.value?.layout, region = singleRegion(block);
  if (object?.completeness !== "complete" || !layout || !region || !block.asset) return null;
  // layout.page is the page number; a region's page is its index.
  if (layout.page != null && region.page != null && layout.page - 1 !== region.page) return null;
  const { sets = [], regions = [] } = object.value;
  const known = sets.length && regions.length && area(layout.frame) && sets.every(({ key }) => {
    const set = layout.sets?.[key];
    return set && set.radius > 0 && set.centre?.length === 2 && set.centre.every(Number.isFinite);
  });
  return known ? object : null;
}

// SVG markup of the drawing (no names or contents), viewBox = the region box.
export function vennSvg(object, box) {
  const { regions, layout } = object.value, [x0, y0, x1, y1] = box, [a, b, c, d] = layout.frame;
  const spaces = Object.values(layout.spaces ?? {}).flat().filter(area)
    .map(([p, , q, y]) => `<line class="space" x1="${n(p)}" y1="${n(y - 2)}" x2="${n(q)}" y2="${n(y - 2)}"/>`);
  // The script letter of the universal set, where the paper draws it.
  const [e] = [layout.universal].filter(area), size = e ? (e[3] - e[1]) / 706 : 0;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="native-venn" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" ` +
    `width="${x1 - x0}" height="${y1 - y0}">${sheetStyle("native-venn")}${[
      ...regions.filter(({ shaded }) => shaded).map(region => `<path class="shaded" fill-rule="evenodd" d="${regionPath(region, layout)}"/>`),
      `<path class="outline" d="M${a},${b}L${c},${b}L${c},${d}L${a},${d}Z"/>`,
      ...Object.values(layout.sets).map(({ centre: [x, y], radius }) => `<circle class="outline" cx="${x}" cy="${y}" r="${radius}"/>`),
      ...spaces, e ? `<path class="universal" transform="translate(${n(e[0])} ${n(e[3])}) scale(${size.toFixed(5)} ${(-size).toFixed(5)})" d="${UNIVERSAL_SET}"/>` : ""].join("")}</svg>`;
}

// The drawing as a URL for the figure compositor's picture.
export const vennPicture = (object, box) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(vennSvg(object, box));
