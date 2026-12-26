// Native stem-and-leaf renderer (schema/native-formats.md §5 "stem_leaf", §8.3).
// Host code: draws the rules of a `complete` stem_leaf object at their printed
// places (the layout hint), as an SVG picture in the paper's page points.
// Stems, leaves and the key are the figure's own label blocks, composited over
// the picture as in Paper. The look comes from webui/native/paper.css (D6).
// No Live view yet.
import { singleRegion } from "../spatial.js";
import { sheetStyle } from "./flow-graph.js";
import { list, look } from "./fields.js";
import { polyline } from "./geometry.js";

const numbers = value => list(value).length > 1 && value.every(Number.isFinite);

// The block's drawable stem-and-leaf diagram, or null: complete, with a layout
// on the page of the block's single source region.
export function stemLeafObject(block) {
  const object = list(block?.native).find(item => item.format === "stem_leaf");
  const layout = object?.value?.layout, region = singleRegion(block);
  if (object?.completeness !== "complete" || !layout || !region || !block.asset) return null;
  // layout.page is the page number; a region's page is its index.
  if (layout.page != null && region.page != null && layout.page - 1 !== region.page) return null;
  return numbers(layout.rules) && numbers(layout.across) && Number.isFinite(layout.upright) ? object : null;
}

// SVG markup of the drawing (no text), viewBox = the region box.
export function stemLeafSvg(object, box) {
  const { layout } = object.value, [x0, y0, x1, y1] = box, { rules, across: [left, right], upright } = layout, kind = look(layout);
  return `<svg xmlns="http://www.w3.org/2000/svg" class="native-stem" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" ` +
    `width="${x1 - x0}" height="${y1 - y0}">${sheetStyle("native-stem")}${rules.map(y => polyline(kind, [[left, y], [right, y]])).join("")}${polyline(kind, [[upright, rules[0]], [upright, rules.at(-1)]])}</svg>`;
}

// The drawing as a URL for the figure compositor's picture.
export const stemLeafPicture = (object, box) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(stemLeafSvg(object, box));
