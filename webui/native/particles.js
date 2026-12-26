// Native particles renderer (schema/native-formats.md §5 "particles", §8.3).
// Host code: draws the boxes, bags, bonds and circles of a `complete` particles
// object at their printed places (the layout hint), as an SVG picture in the
// paper's page points. Names are the figure's own label blocks, composited over
// the picture as in Paper. The look comes from webui/native/paper.css (D6).
// No Live view yet.
import { singleRegion } from "../spatial.js";
import { sheetStyle } from "./flow-graph.js";
import { line, list, look, points, round } from "./fields.js";
import { polyline, tint } from "./geometry.js";

// The block's drawable particles, or null: complete, with a layout on the page
// of the block's single source region.
export function particlesObject(block) {
  const object = list(block?.native).find(item => item.format === "particles");
  const layout = object?.value?.layout, region = singleRegion(block);
  if (object?.completeness !== "complete" || !layout || !region || !block.asset) return null;
  // layout.page is the page number; a region's page is its index.
  if (layout.page != null && region.page != null && layout.page - 1 !== region.page) return null;
  return list(layout.circles).length && layout.circles.every(round) && list(object.value.containers).every(({ key }) => line(layout.containers?.[key]?.points)) ? object : null;
}

// SVG markup of the drawing (no text), viewBox = the region box.
export function particlesSvg(object, box) {
  const { layout } = object.value, [x0, y0, x1, y1] = box;
  // White circles take the paper's colour, and black ones the ink's.
  const fill = colour => (colour === "#ffffff" ? "white" : /^#([0-3][0-9a-f]){3}$/i.test(colour) ? "solid" : "");
  return `<svg xmlns="http://www.w3.org/2000/svg" class="native-particles" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" ` +
    `width="${x1 - x0}" height="${y1 - y0}">${sheetStyle("native-particles")}${[
      ...Object.values(layout.containers ?? {}).map(one => `<${one.open ? "polyline" : "polygon"} class="${look(one)}" points="${points(one.points)}"/>`),
      ...list(layout.bonds).map(one => (one.front ? polyline("clear", one.line) : "") + polyline(look(one), one.line)),
      ...layout.circles.map(one => { const kind = fill(one.colour); return `<circle class="${one.width ? look(one) : "bare"} ${kind}" cx="${one.at[0]}" cy="${one.at[1]}" r="${one.radius}"${kind ? "" : ` style="fill:${tint(one.colour)}"`}/>`; })].join("")}</svg>`;
}

// The drawing as a URL for the figure compositor's picture.
export const particlesPicture = (object, box) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(particlesSvg(object, box));
