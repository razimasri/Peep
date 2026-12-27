// Native force diagram renderer (schema/native-formats.md §5 "forces", §8.3).
// Host code: draws the arrows, bodies, pivots, distances, marks and angles of a
// `complete` forces object at their printed places (the layout hint), as an SVG
// picture in the paper's page points. Nothing is worked out or put to scale.
// Names and sizes are the figure's own label blocks, composited over the picture
// as in Paper. The look comes from webui/native/paper.css (D6). No Live view yet.
import { singleRegion } from "../spatial.js";
import { sheetStyle } from "./flow-graph.js";
import { pieces, polyline, sharpen, tint } from "./geometry.js";

const line = l => Array.isArray(l) && l.length >= 2 && l.every(p => p?.length === 2 && p.every(Number.isFinite));
const points = l => l.map(([x, y]) => `${x},${y}`).join(" ");
const list = value => (Array.isArray(value) ? value : []);
const round = one => one?.at?.every(Number.isFinite) && one.radius > 0;

// The block's drawable force diagram, or null: complete, with a layout on the
// page of the block's single source region.
export function forcesObject(block) {
  const object = list(block?.native).find(item => item.format === "forces");
  const layout = object?.value?.layout, region = singleRegion(block);
  if (object?.completeness !== "complete" || !layout || !region || !block.asset) return null;
  // layout.page is the page number; a region's page is its index.
  if (layout.page != null && region.page != null && layout.page - 1 !== region.page) return null;
  const drawn = (part, fits) => list(object.value[part]).every(({ key }) => fits(layout[part]?.[key]));
  return list(object.value.forces).length && ["forces", "distances", "axes", "lines"].every(part => drawn(part, one => line(one?.line))) &&
    ["bodies", "pivots"].every(part => drawn(part, one => round(one) || line(one?.points))) ? object : null;
}

const look = ({ width, dashed }) => (width < 0.8 && !dashed ? "fine" : "side") + (dashed ? " dashed" : "");
const head = ({ points: l, open }) => (open ? polyline("side", l) : line(l) ? `<polygon class="tip" points="${points(l)}"/>` : "");
// A line with its heads; it stops either side of a size printed over it, or in its own gap.
const arrow = ({ line: l, heads, breaks, gap, ...own }) => {
  const [a, b] = sharpen(l, list(heads).filter(one => !one.open).map(one => one.points));
  return (line(gap) ? [[a, gap[0]], [gap[1], b]] : pieces([a, b], breaks)).map(piece => polyline(look(own), piece)).join("") + list(heads).map(head).join("");
};
// A box, a bar, a pivot or a dot: filled as printed, with its outline.
const solid = one => {
  const paint = `class="${one.width ? look(one) : "bare"}"${one.colour ? ` style="fill:${tint(one.colour)}"` : ""}`;
  if (round(one)) return `<circle ${paint} cx="${one.at[0]}" cy="${one.at[1]}" r="${one.radius}"/>`;
  return `<${one.open ? "polyline" : "polygon"} ${paint} points="${points(one.points)}"/>`;
};

// SVG markup of the drawing (no text), viewBox = the region box.
export function forcesSvg(object, box) {
  const { layout } = object.value, [x0, y0, x1, y1] = box, all = part => Object.values(layout[part] ?? {});
  return `<svg xmlns="http://www.w3.org/2000/svg" class="native-forces" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" ` +
    `width="${x1 - x0}" height="${y1 - y0}">${sheetStyle("native-forces")}${[
      ...all("bodies").map(solid), ...all("pivots").map(solid),
      ...["guides", "ticks", "lines", "axes", "distances", "forces"].flatMap(part => all(part).filter(one => line(one?.line)).map(arrow)),
      ...all("angles").map(one => polyline("fine", one?.line))].join("")}</svg>`;
}

// The drawing as a URL for the figure compositor's picture.
export const forcesPicture = (object, box) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(forcesSvg(object, box));
