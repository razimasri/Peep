// Native ray diagram renderer (schema/native-formats.md §5 "Ray and force
// diagrams", §8.3). Host code: draws the surfaces, rays, normals, angles and
// marks of a `complete` optics object at their printed places (the layout
// hint), as an SVG picture in the paper's page points. The rays are the printed
// ones, right or wrong: nothing is worked out. Names and sizes are the figure's
// own label blocks, composited over the picture as in Paper. The look comes
// from webui/native/paper.css (D6). No Live view (owner, 2026-12-24).
import { singleRegion } from "../spatial.js";
import { sheetStyle } from "./flow-graph.js";
import { paleness, tint } from "./geometry.js";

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

const pale = grey => (paleness(grey) ? ` opacity="${paleness(grey)}"` : "");
const polyline = (look, l, grey) => (line(l) ? `<polyline class="${look}" points="${points(l)}"${pale(grey)}/>` : "");
const filled = l => (line(l) ? `<polygon class="tip" points="${points(l)}"/>` : "");

// The line of a solid arrowhead stops inside the head, so that its square end
// does not blunt the point. A line that only meets the point keeps its end.
const sharpen = (l, heads) => {
  if (!line(l)) return l;
  const short = [...l];
  for (const [end, next] of [[0, 1], [l.length - 1, l.length - 2]]) {
    const head = heads.find(one => line(one) && one.length === 3 && Math.hypot(one[1][0] - l[end][0], one[1][1] - l[end][1]) <= 0.8);
    if (!head) continue;
    const [x, y] = l[end], dx = l[next][0] - x, dy = l[next][1] - y, length = Math.hypot(dx, dy) || 1;
    const axis = [(head[0][0] + head[2][0]) / 2 - x, (head[0][1] + head[2][1]) / 2 - y];
    if ((dx * axis[0] + dy * axis[1]) / (length * (Math.hypot(...axis) || 1)) < 0.97) continue;
    const back = Math.min(Math.hypot(head[0][0] - x, head[0][1] - y), length) / 2 / length;
    short[end] = [x + dx * back, y + dy * back];
  }
  return short;
};

// Graph paper, light enough to read the drawing over it; its fives and tens
// stand out where the paper rules them heavier.
const ruled = ({ x = [], y = [] }, box, look) => [...x.map(v => [[v, box[1]], [v, box[3]]]), ...y.map(v => [[box[0], v], [box[2], v]])].map(l => polyline(look, l));
const graph = grid => grid ? [...ruled(grid, grid.box, "grid"), ...ruled(grid.mid ?? {}, grid.box, "grid mid"), ...ruled(grid.bold ?? {}, grid.box, "grid bold")] : [];
// The hatching behind a mirror: one element, drawn the same way each time.
// Hatching printed as a pattern (print) keeps its depth, spacing and slope.
export const back = (l, away, print) => {
  if (!away || !line(l)) return [];
  const [a, b] = [l[0], l.at(-1)], length = Math.hypot(b[0] - a[0], b[1] - a[1]), x = (b[0] - a[0]) / length, y = (b[1] - a[1]) / length;
  if (print?.depth > 0 && print.step >= 1 && Number.isFinite(print.lean)) {
    // Strokes at the ends of the mirror are cut off square, as printed.
    const { depth, step, width } = print, lean = print.lean * (Math.abs(x) > Math.abs(y) ? Math.sign(x) : Math.sign(y)), run = lean * depth, strokes = [];
    for (let from = Math.min(0, -run) + step / 2; from < length - Math.min(0, run); from += step) {
      const cut = [0, 1].map(s => (Math.abs(run) < 0.01 ? s : Math.min(1, Math.max(0, ((s === (run > 0 ? 1 : 0) ? length : 0) - from) / run)))).sort((p, q) => p - q);
      const at = Math.abs(run) < 0.01 && (from < 0 || from > length) ? null : cut.map(s => [a[0] + x * (from + run * s) + away[0] * depth * s, a[1] + y * (from + run * s) + away[1] * depth * s]);
      if (at && cut[1] - cut[0] > 0.05) strokes.push(`<polyline class="fine" style="stroke-width:${Math.max(0.3, Number(width) || 0)}px" points="${points(at)}"/>`);
    }
    return strokes;
  }
  return Array.from({ length: Math.max(0, Math.floor((length - 4) / 5) + 1) }, (_, i) => {
    const at = [a[0] + x * (4 + 5 * i), a[1] + y * (4 + 5 * i)];
    return polyline("fine", [at, [at[0] + (away[0] - x) * 4, at[1] + (away[1] - y) * 4]]);
  });
};

// The hatched side of a straight mirror: as printed, else (owner, 2026-12-25)
// the side away from the rays, so that every mirror looks like one.
const behind = ({ key, kind }, layout) => {
  const l = layout.elements[key], printed = layout.backs?.[key];
  if (printed || kind !== "mirror" || layout.hatch?.length || !line(l) || l.length !== 2) return printed;
  const [a, b] = l, length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, across = [-(b[1] - a[1]) / length, (b[0] - a[0]) / length];
  const side = Object.values(layout.rays ?? {}).flat().reduce((n, [x, y]) => n + (x - a[0]) * across[0] + (y - a[1]) * across[1], 0);
  return Math.abs(side) < 1 ? null : across.map(v => (side > 0 ? -v : v));
};

// SVG markup of the drawing (no text), viewBox = the region box.
export function opticsSvg(object, box) {
  const { elements, rays, lines = [], layout } = object.value, [x0, y0, x1, y1] = box, sharp = l => sharpen(l, layout.filled ?? []);
  return `<svg xmlns="http://www.w3.org/2000/svg" class="native-optics" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" ` +
    `width="${x1 - x0}" height="${y1 - y0}">${sheetStyle("native-optics")}${[
      ...elements.filter(({ key }) => layout.fills?.[key]).map(({ key }) => `<polygon class="shade" points="${points(layout.elements[key])}" style="fill:${tint(layout.fills[key])}"/>`),
      ...graph(layout.grid),
      ...(layout.rules ?? []).map(l => polyline("rule", l)),
      ...(layout.hatch ?? []).map(l => polyline("fine", l)),
      ...elements.flatMap(element => back(layout.elements[element.key], behind(element, layout), layout.hatchings?.[element.key])),
      ...elements.flatMap(({ key }) => (layout.edges?.[key] ?? [layout.elements[key]]).map(l => polyline("surface", l))),
      ...lines.map(({ key }) => polyline(layout.lines[key].heavy ? "ray dashed" : layout.lines[key].dashed ? "fine dashed" : "fine", sharp(layout.lines[key].line), layout.tones?.[key])),
      ...(layout.leaders ?? []).map(l => polyline("fine", l)),
      ...Object.values(layout.angles ?? {}).map(l => polyline("fine", l)),
      ...rays.map(({ key }) => polyline(layout.fine?.includes(key) ? "fine" : "ray", sharp(layout.rays[key]), layout.tones?.[key])),
      ...Object.entries(layout.arrows ?? {}).map(([key, l]) => polyline("ray", sharp(l), layout.tones?.[key])),
      ...(layout.heads ?? []).map(l => polyline("ray", l)),
      ...(layout.fine_heads ?? []).map(l => polyline("fine", l)),
      ...(layout.filled ?? []).map(filled),
      ...Object.entries(layout.objects ?? {}).filter(([, o]) => o?.at?.every(Number.isFinite)).map(([key, { at, r, filled, dashed }]) =>
        `<circle class="${filled ? "tip" : `ray body${dashed ? " dashed" : ""}`}" cx="${at[0]}" cy="${at[1]}" r="${r}"${pale(layout.tones?.[key])}/>`),
      ...Object.entries(layout.marks ?? {}).map(([key, l]) => (l.length === 1 ? `<circle class="tip" cx="${l[0][0]}" cy="${l[0][1]}" r="2"${pale(layout.tones?.[key])}/>` : polyline("ray", l)))].join("")}</svg>`;
}

// The drawing as a URL for the figure compositor's picture.
export const opticsPicture = (object, box) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(opticsSvg(object, box));
