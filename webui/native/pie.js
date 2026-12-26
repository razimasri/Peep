// Native pie chart renderer (schema/native-formats.md §5 "pie", §8.3).
// Host code: draws the circle, sectors, shading, angle arcs, leaders and scale
// of a `complete` pie object at their printed places (the layout hint), as an
// SVG picture in the paper's page points. Names and sizes are the figure's own
// label blocks, composited over the picture as in Paper. The look comes from
// webui/native/paper.css (D6). No Live view yet.
import { singleRegion } from "../spatial.js";
import { sheetStyle } from "./flow-graph.js";
import { line, list, look } from "./fields.js";
import { polyline, tint } from "./geometry.js";

const n = value => Math.round(value * 100) / 100;

// The block's drawable pie chart, or null: complete, with a layout on the page
// of the block's single source region.
export function pieObject(block) {
  const object = list(block?.native).find(item => item.format === "pie");
  const layout = object?.value?.layout, region = singleRegion(block);
  if (object?.completeness !== "complete" || !layout || !region || !block.asset) return null;
  // layout.page is the page number; a region's page is its index.
  if (layout.page != null && region.page != null && layout.page - 1 !== region.page) return null;
  return layout.radius > 0 && layout.centre?.length === 2 && layout.centre.every(Number.isFinite) &&
    list(object.value.sectors).every(({ from, size }) => Number.isFinite(from) && size > 0) ? object : null;
}

// A sector's outline; degrees run clockwise from the top.
function wedge({ from, size }, { centre: [x, y], radius }) {
  const at = degrees => { const t = degrees * Math.PI / 180; return `${n(x + radius * Math.sin(t))},${n(y - radius * Math.cos(t))}`; };
  return `M${x},${y}L${at(from)}A${radius},${radius} 0 ${size > 180 ? 1 : 0} 1 ${at(from + size)}Z`;
}

// SVG markup of the drawing (no text), viewBox = the region box.
export function pieSvg(object, box) {
  const { sectors = [], layout } = object.value, [x0, y0, x1, y1] = box, [x, y] = layout.centre;
  const ink = one => (line(one?.line) ? polyline(look(one), one.line) : ""), all = part => Object.values(layout[part] ?? {}).map(ink);
  return `<svg xmlns="http://www.w3.org/2000/svg" class="native-pie" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" ` +
    `width="${x1 - x0}" height="${y1 - y0}">${sheetStyle("native-pie")}${[
      ...sectors.filter(({ shading }) => shading && shading !== "hatched").map(one => `<path d="${wedge(one, layout)}" style="fill:${tint(one.shading)}"/>`),
      ...sectors.filter(({ key }) => layout.hatching?.[key]).map((one, i) => `<clipPath id="wedge${i}"><path d="${wedge(one, layout)}"/></clipPath><g clip-path="url(#wedge${i})">${list(layout.hatching[one.key]).map(ink).join("")}</g>`),
      ...["arcs", "lines", "leaders", "ticks"].flatMap(all),
      `<circle class="${look(layout)}" cx="${x}" cy="${y}" r="${layout.radius}"/>`,
      layout.dot > 0 ? `<circle class="tip" cx="${x}" cy="${y}" r="${layout.dot}"/>` : ""].join("")}</svg>`;
}

// The drawing as a URL for the figure compositor's picture.
export const piePicture = (object, box) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(pieSvg(object, box));
