// Native panel renderer (schema/native-formats.md §5 "panel", §8.3). Host code:
// draws the boxes of a `complete` panel object at their printed places (the
// layout hint), as an SVG picture in the paper's page points. The words are the
// figure's own label blocks, composited over the picture as in Paper. The look
// comes from webui/native/paper.css (D6). No Live view: there is nothing to try.
import { singleRegion } from "../spatial.js";
import { sheetStyle } from "./flow-graph.js";
import { list, look } from "./fields.js";
import { tint } from "./geometry.js";

const area = b => Array.isArray(b) && b.length === 4 && b.every(Number.isFinite) && b[2] > b[0] && b[3] > b[1];

// The block's drawable panels, or null: complete, with a layout on the page of
// the block's single source region.
export function panelsObject(block) {
  const object = list(block?.native).find(item => item.format === "panel");
  const layout = object?.value?.layout, region = singleRegion(block);
  if (object?.completeness !== "complete" || !layout || !region || !block.asset) return null;
  // layout.page is the page number; a region's page is its index.
  if (layout.page != null && region.page != null && layout.page - 1 !== region.page) return null;
  return list(object.value.panels).length && object.value.panels.every(({ key }) => area(layout.panels?.[key]?.box)) ? object : null;
}

// SVG markup of the drawing (no text), viewBox = the region box.
export function panelsSvg(object, box) {
  const [x0, y0, x1, y1] = box;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="native-panel" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" ` +
    `width="${x1 - x0}" height="${y1 - y0}">${sheetStyle("native-panel")}${Object.values(object.value.layout.panels).map(one =>
      `<rect class="${look(one)}" x="${one.box[0]}" y="${one.box[1]}" width="${one.box[2] - one.box[0]}" height="${one.box[3] - one.box[1]}"${one.radius ? ` rx="${one.radius}"` : ""}${one.colour ? ` style="fill:${tint(one.colour)}"` : ""}/>`).join("")}${list(object.value.layout.spaces).filter(area).map(([p, , q, y]) =>
      `<line class="space" x1="${p}" y1="${y - 4}" x2="${q}" y2="${y - 4}"/>`).join("")}</svg>`;
}

// The drawing as a URL for the figure compositor's picture.
export const panelsPicture = (object, box) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(panelsSvg(object, box));
