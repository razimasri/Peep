// Native probability tree renderer (schema/native-formats.md §5 "Probability
// trees", §8.3). Host code: draws a `complete` tree object, its branches and
// blanks, at the printed places (the layout hint), as an SVG picture in the
// paper's page points. Outcomes, probabilities and stage headings are the
// figure's own label blocks, composited over the picture as in Paper. The look
// comes from webui/native/paper.css (D6).
import { singleRegion } from "../spatial.js";
import { sheetStyle } from "./flow-graph.js";

const area = b => Array.isArray(b) && b.length === 4 && b.every(Number.isFinite);
const line = l => Array.isArray(l) && l.length === 2 && l.every(p => p?.length === 2 && p.every(Number.isFinite));
const n = value => Math.round(value * 100) / 100;

// The block's drawable tree, or null: complete, with a layout on the page of
// the block's single source region.
export function treeObject(block) {
  const object = (block?.native ?? []).find(item => item.format === "tree");
  const layout = object?.value?.layout, region = singleRegion(block);
  if (object?.completeness !== "complete" || !layout || !region || !block.asset) return null;
  // layout.page is the page number; a region's page is its index.
  if (layout.page != null && region.page != null && layout.page - 1 !== region.page) return null;
  const { branches = [] } = object.value;
  return branches.length && branches.every(({ key }) => line(layout.branches?.[key])) ? object : null;
}

// SVG markup of the drawing (no text), viewBox = the region box.
export function treeSvg(object, box) {
  const { branches, layout } = object.value, [x0, y0, x1, y1] = box;
  const spaces = Object.values(layout.spaces ?? {}).flat().filter(area)
    .map(([a, , b, y]) => `<line class="space" x1="${n(a)}" y1="${n(y - 2)}" x2="${n(b)}" y2="${n(y - 2)}"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" class="native-tree" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" ` +
    `width="${x1 - x0}" height="${y1 - y0}">${sheetStyle("native-tree")}${[
      ...branches.map(({ key }) => { const [[a, b], [c, d]] = layout.branches[key]; return `<line class="branch" x1="${a}" y1="${b}" x2="${c}" y2="${d}"/>`; }),
      ...spaces].join("")}</svg>`;
}

// The drawing as a URL for the figure compositor's picture.
export const treePicture = (object, box) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(treeSvg(object, box));
