// Native wave diagram renderer (schema/native-formats.md §5 "wave", §8.3).
// Host code: draws the wavefronts, waves, arrows, barriers and boundaries of a
// `complete` wave object at their printed places (the layout hint), as an SVG
// picture in the paper's page points. Nothing is corrected: a wrong pattern is
// drawn as it is printed. Names and sizes are the figure's own label blocks,
// composited over the picture as in Paper. The look comes from
// webui/native/paper.css (D6). No Live view yet.
import { singleRegion } from "../spatial.js";
import { sheetStyle } from "./flow-graph.js";
import { line, list, look, points, round, stroke } from "./fields.js";
import { polyline, tint } from "./geometry.js";

const PARTS = ["waves", "fronts", "arrows", "axes", "bodies", "lines", "angles", "points"];

// The block's drawable wave diagram, or null: complete, with a layout on the
// page of the block's single source region.
export function waveObject(block) {
  const object = list(block?.native).find(item => item.format === "wave");
  const layout = object?.value?.layout, region = singleRegion(block);
  if (object?.completeness !== "complete" || !layout || !region || !block.asset) return null;
  // layout.page is the page number; a region's page is its index.
  if (layout.page != null && region.page != null && layout.page - 1 !== region.page) return null;
  const fits = { fronts: one => list(one).length > 0 && one.every(l => line(l?.line)), bodies: one => line(one?.points), points: round };
  return ["waves", "fronts"].some(part => list(object.value[part]).length) &&
    PARTS.every(part => list(object.value[part]).every(({ key }) => (fits[part] ?? (one => line(one?.line)))(layout[part]?.[key]))) ? object : null;
}

const body = one => `<${one.open ? "polyline" : "polygon"} class="${one.width ? look(one) : "bare"}"${one.colour ? ` style="fill:${tint(one.colour)}"` : ""} points="${points(one.points)}"/>` + list(one.edges).map(stroke).join("");
const dot = one => `<circle class="tip" cx="${one.at[0]}" cy="${one.at[1]}" r="${one.radius}"/>`;

// SVG markup of the drawing (no text), viewBox = the region box.
export function waveSvg(object, box) {
  const { layout } = object.value, [x0, y0, x1, y1] = box, all = part => Object.values(layout[part] ?? {});
  return `<svg xmlns="http://www.w3.org/2000/svg" class="native-wave" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" ` +
    `width="${x1 - x0}" height="${y1 - y0}">${sheetStyle("native-wave")}${[
      ...all("bodies").filter(one => line(one?.points)).map(body), ...all("grid").map(l => polyline("fine", l?.line)), ...["hatching", "guides", "lines", "fronts", "axes", "waves", "angles", "arrows"].flatMap(part => all(part).flat().map(stroke)),
      ...all("points").filter(round).map(dot)].join("")}</svg>`;
}

// The drawing as a URL for the figure compositor's picture.
export const wavePicture = (object, box) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(waveSvg(object, box));
