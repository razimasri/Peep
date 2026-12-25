// Native ray diagram renderer (schema/native-formats.md §5 "Ray and force
// diagrams", §8.3). Host code: draws the surfaces, rays, normals, angles and
// marks of a `complete` optics object at their printed places (the layout
// hint), as an SVG picture in the paper's page points. The rays are the printed
// ones, right or wrong: nothing is worked out. Names and sizes are the figure's
// own label blocks, composited over the picture as in Paper. The look comes
// from webui/native/paper.css (D6). No Live view (owner, 2026-12-24).
import { singleRegion } from "../spatial.js";
import { sheetStyle } from "./flow-graph.js";

const line = l => Array.isArray(l) && l.length >= 2 && l.every(p => p?.length === 2 && p.every(Number.isFinite));
const points = l => l.map(([x, y]) => `${x},${y}`).join(" ");

// The block's drawable ray diagram, or null: complete, with a layout on the
// page of the block's single source region.
export function opticsObject(block) {
  const object = (block?.native ?? []).find(item => item.format === "optics");
  const layout = object?.value?.layout, region = singleRegion(block);
  if (object?.completeness !== "complete" || !layout || !region || !block.asset) return null;
  // layout.page is the page number; a region's page is its index.
  if (layout.page != null && region.page != null && layout.page - 1 !== region.page) return null;
  const { elements = [], rays = [], lines = [] } = object.value;
  return rays.length && elements.every(({ key }) => line(layout.elements?.[key])) && rays.every(({ key }) => line(layout.rays?.[key])) &&
    lines.every(({ key }) => line(layout.lines?.[key]?.line)) ? object : null;
}

const polyline = (look, l) => (line(l) ? `<polyline class="${look}" points="${points(l)}"/>` : "");
const filled = l => (line(l) ? `<polygon class="tip" points="${points(l)}"/>` : "");

// A line that ends at the point of a solid arrowhead stops inside the head, so
// that its square end does not blunt the point.
const sharpen = (l, heads) => {
  if (!line(l)) return l;
  const short = [...l];
  for (const [end, next] of [[0, 1], [l.length - 1, l.length - 2]]) {
    const head = heads.find(one => line(one) && one.length === 3 && Math.hypot(one[1][0] - l[end][0], one[1][1] - l[end][1]) <= 0.8);
    if (!head) continue;
    const [x, y] = l[end], dx = l[next][0] - x, dy = l[next][1] - y, length = Math.hypot(dx, dy) || 1;
    const back = Math.min(Math.hypot(head[0][0] - x, head[0][1] - y), length) / 2 / length;
    short[end] = [x + dx * back, y + dy * back];
  }
  return short;
};

// Graph paper, light enough to read the drawing over it.
const graph = grid => grid ? [...grid.x.map(x => [[x, grid.box[1]], [x, grid.box[3]]]), ...grid.y.map(y => [[grid.box[0], y], [grid.box[2], y]])].map(l => polyline("grid", l)) : [];
// The hatching behind a mirror: one element, drawn the same way each time.
const back = (l, away) => {
  if (!away || !line(l)) return [];
  const [a, b] = [l[0], l.at(-1)], length = Math.hypot(b[0] - a[0], b[1] - a[1]), x = (b[0] - a[0]) / length, y = (b[1] - a[1]) / length;
  return Array.from({ length: Math.max(0, Math.floor((length - 4) / 5) + 1) }, (_, i) => {
    const at = [a[0] + x * (4 + 5 * i), a[1] + y * (4 + 5 * i)];
    return polyline("fine", [at, [at[0] + (away[0] - x) * 4, at[1] + (away[1] - y) * 4]]);
  });
};

// SVG markup of the drawing (no text), viewBox = the region box.
export function opticsSvg(object, box) {
  const { elements, rays, lines = [], layout } = object.value, [x0, y0, x1, y1] = box, sharp = l => sharpen(l, layout.filled ?? []);
  return `<svg xmlns="http://www.w3.org/2000/svg" class="native-optics" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" ` +
    `width="${x1 - x0}" height="${y1 - y0}">${sheetStyle("native-optics")}${[
      ...graph(layout.grid),
      ...(layout.rules ?? []).map(l => polyline("rule", l)),
      ...(layout.hatch ?? []).map(l => polyline("fine", l)),
      ...elements.flatMap(({ key }) => back(layout.elements[key], layout.backs?.[key])),
      ...elements.map(({ key }) => polyline("surface", layout.elements[key])),
      ...lines.map(({ key }) => polyline(layout.lines[key].heavy ? "ray dashed" : layout.lines[key].dashed ? "fine dashed" : "fine", sharp(layout.lines[key].line))),
      ...(layout.leaders ?? []).map(l => polyline("fine", l)),
      ...Object.values(layout.angles ?? {}).map(l => polyline("fine", l)),
      ...rays.map(({ key }) => polyline("ray", sharp(layout.rays[key]))),
      ...Object.values(layout.arrows ?? {}).map(l => polyline("ray", sharp(l))),
      ...(layout.heads ?? []).map(l => polyline("ray", l)),
      ...(layout.filled ?? []).map(filled),
      ...Object.values(layout.objects ?? {}).filter(o => o?.at?.every(Number.isFinite)).map(({ at, r, filled, dashed }) =>
        `<circle class="${filled ? "tip" : `ray${dashed ? " dashed" : ""}`}" cx="${at[0]}" cy="${at[1]}" r="${r}"/>`),
      ...Object.values(layout.marks ?? {}).map(l => (l.length === 1 ? `<circle class="tip" cx="${l[0][0]}" cy="${l[0][1]}" r="2"/>` : polyline("ray", l)))].join("")}</svg>`;
}

// The drawing as a URL for the figure compositor's picture.
export const opticsPicture = (object, box) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(opticsSvg(object, box));
