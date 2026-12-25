// Native displayed formula renderer (schema/native-formats.md §5 "Molecular
// structures", §8.3). Host code: draws the bonds and repeat-unit brackets of a
// `complete` molecule object at their printed places (the layout hint), as an
// SVG picture in the paper's page points. Element letters, groups and names are
// the figure's own label blocks, composited over the picture as in Paper; a
// bond typed in a label ("C=C") stays in it. The look comes from
// webui/native/paper.css (D6). A chemical equation of such structures (`reaction`)
// is drawn the same way; its signs are labels too, unless its arrow was drawn.
import { singleRegion } from "../spatial.js";
import { sheetStyle } from "./flow-graph.js";

const line = l => Array.isArray(l) && l.length >= 2 && l.every(p => p?.length === 2 && p.every(Number.isFinite));
const points = l => l.map(([x, y]) => `${x},${y}`).join(" ");

// The block's drawable structure, or null: complete, with a layout on the page
// of the block's single source region.
export function moleculeObject(block) {
  const object = (block?.native ?? []).find(item => item.format === "molecule" || item.format === "reaction");
  const layout = object?.value?.layout, region = singleRegion(block);
  if (object?.completeness !== "complete" || !layout || !region || !block.asset) return null;
  // layout.page is the page number; a region's page is its index.
  if (layout.page != null && region.page != null && layout.page - 1 !== region.page) return null;
  const { bonds = [] } = object.value;
  return bonds.length && bonds.every(({ key }) => layout.bonds?.[key]?.every(line)) ? object : null;
}

// SVG markup of the drawing (no text), viewBox = the region box.
export function moleculeSvg(object, box) {
  const { bonds, layout } = object.value, [x0, y0, x1, y1] = box;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="native-molecule" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" ` +
    `width="${x1 - x0}" height="${y1 - y0}">${sheetStyle("native-molecule")}${[
      ...(layout.rules ?? []).filter(line).map(l => `<polyline class="rule" points="${points(l)}"/>`),
      ...bonds.flatMap(({ key }) => layout.bonds[key].map(l => `<polyline class="bond" points="${points(l)}"/>`)),
      ...(line(layout.arrow?.line) && line(layout.arrow.head) ? [`<polyline class="bond" points="${points(layout.arrow.line)}"/><polygon class="tip" points="${points(layout.arrow.head)}"/>`] : []),
      ...(layout.brackets ?? []).filter(line).map(l => `<polyline class="bracket" points="${points(l)}"/>`)].join("")}</svg>`;
}

// The drawing as a URL for the figure compositor's picture.
export const moleculePicture = (object, box) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(moleculeSvg(object, box));
