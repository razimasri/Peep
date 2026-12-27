// Native chromatogram renderer (schema/native-formats.md §5 "chromatogram",
// §8.3). Host code: draws the paper, lines, spots, scale and measured distances
// of a `complete` chromatogram object at their printed places (the layout
// hint), as an SVG picture in the paper's page points. Names and numbers are
// the figure's own label blocks, composited over the picture as in Paper. The
// look comes from webui/native/paper.css (D6). No Live view yet.
import { singleRegion } from "../spatial.js";
import { sheetStyle } from "./flow-graph.js";
import { line, list, look, stroke } from "./fields.js";
import { polyline, tint } from "./geometry.js";

const area = b => Array.isArray(b) && b.length === 4 && b.every(Number.isFinite) && b[2] > b[0] && b[3] > b[1];

// The block's drawable chromatogram, or null: complete, with a layout on the
// page of the block's single source region.
export function chromatogramObject(block) {
  const object = list(block?.native).find(item => item.format === "chromatogram");
  const layout = object?.value?.layout, region = singleRegion(block);
  if (object?.completeness !== "complete" || !layout || !region || !block.asset) return null;
  // layout.page is the page number; a region's page is its index.
  if (layout.page != null && region.page != null && layout.page - 1 !== region.page) return null;
  return area(layout.paper?.box) && list(object.value.spots).length && object.value.spots.every(({ key }) => area(layout.spots?.[key]?.box)) &&
    list(layout.lines).every(one => line(one.line)) ? object : null;
}

// A spot: round above and narrow below, as printed.
function spot({ box: [x0, y0, x1, y1], width, colour }) {
  const x = (x0 + x1) / 2, w = x1 - x0, h = y1 - y0;
  return `<path class="${width ? look({ width }) : "bare"}" d="M${x},${y0}C${x + w * .3},${y0} ${x1},${y0 + h * .15} ${x1},${y0 + h * .36}C${x1},${y0 + h * .62} ${x + w * .16},${y1} ${x},${y1}C${x - w * .16},${y1} ${x0},${y0 + h * .62} ${x0},${y0 + h * .36}C${x0},${y0 + h * .15} ${x - w * .3},${y0} ${x},${y0}Z"${colour ? ` style="fill:${tint(colour)}"` : ""}/>`;
}

// SVG markup of the drawing (no text), viewBox = the region box.
export function chromatogramSvg(object, box) {
  const { layout } = object.value, [x0, y0, x1, y1] = box, { paper, scale } = layout, [a, b, c, d] = paper.box;
  const across = (y, from, to) => polyline("fine", [[from, y], [to, y]]);
  return `<svg xmlns="http://www.w3.org/2000/svg" class="native-chromatogram" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" ` +
    `width="${x1 - x0}" height="${y1 - y0}">${sheetStyle("native-chromatogram")}${[
      polyline(look(paper), [[a, b], [c, b], [c, d], [a, d], [a, b]]),
      ...layout.lines.map(one => polyline(look(one), one.line)),
      ...list(scale?.marks).map(y => across(y, ...scale.reach)),
      scale?.spine && polyline("fine", [[scale.spine, scale.marks[0]], [scale.spine, scale.marks.at(-1)]]),
      ...Object.values(layout.lanes ?? {}).filter(one => one.size).map((one, i) => (object.value.lanes[i]?.start === "dot"
        ? `<circle class="solid" cx="${one.x}" cy="${one.y}" r="${one.size + 0.5}"/>`
        : [1, -1].map(up => polyline(look(one), [[one.x - one.size, one.y - up * one.size], [one.x + one.size, one.y + up * one.size]])).join(""))),
      ...Object.values(layout.spots).map(spot),
      ...Object.values(layout.distances ?? {}).map(stroke)].filter(Boolean).join("")}</svg>`;
}

// The drawing as a URL for the figure compositor's picture.
export const chromatogramPicture = (object, box) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(chromatogramSvg(object, box));
