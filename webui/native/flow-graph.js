// Native flow-graph renderer (schema/native-formats.md §5 flow_graph, §8.3).
// Host code: draws a `complete` flow_graph object's node outlines, connectors
// and arrowheads at their printed positions (the layout hint), as an SVG
// picture in the paper's page points over the figure's source region. Node
// text and edge labels are the figure's own label blocks, composited over the
// picture as in Paper, so they keep their typography and notation. A `partial`
// object is not drawn: the Paper picture stays.
import { singleRegion } from "../spatial.js";

const finite = list => Array.isArray(list) && list.every(Number.isFinite);
const point = p => Array.isArray(p) && p.length === 2 && finite(p);
const points = list => Array.isArray(list) && list.length >= 2 && list.every(point);

// The block's drawable flow graph, or null: complete, with a layout on the
// page of the block's single source region.
export function flowGraphObject(block) {
  const object = (block?.native ?? []).find(item => item.format === "flow_graph");
  const layout = object?.value?.layout, region = singleRegion(block);
  if (object?.completeness !== "complete" || !layout || !region || !block.asset) return null;
  // layout.page is the page number; a region's page is its index.
  if (layout.page != null && region.page != null && layout.page - 1 !== region.page) return null;
  if (!Array.isArray(layout.wires) || !Array.isArray(layout.heads) || typeof layout.nodes !== "object") return null;
  return object;
}

// SVG markup of the drawing (no text), viewBox = the region box.
export function flowGraphSvg(object, box) {
  const layout = object.value.layout, [x0, y0, x1, y1] = box;
  const list = p => p.map(([x, y]) => `${x},${y}`).join(" ");
  const width = w => (Number.isFinite(w) && w > 0 ? w : 1);
  const shapes = Object.values(layout.nodes)
    .filter(node => points(node?.outline) && node.outline.length >= 3)
    .map(node => `<polygon points="${list(node.outline)}" fill="none" stroke="#000" stroke-width="${width(node.width)}" stroke-linejoin="miter"/>`);
  const wires = layout.wires.filter(wire => points(wire?.points))
    .map(wire => `<polyline points="${list(wire.points)}" fill="none" stroke="#000" stroke-width="${width(wire.width)}"` +
      `${wire.dashed ? ' stroke-dasharray="4 3"' : ""}/>`);
  const heads = layout.heads.filter(head => points(head) && head.length >= 3)
    .map(head => `<polygon points="${list(head)}" fill="#000"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" ` +
    `width="${x1 - x0}" height="${y1 - y0}">${[...shapes, ...wires, ...heads].join("")}</svg>`;
}

// The drawing as a URL for the figure compositor's picture.
export function flowGraphPicture(object, box) {
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(flowGraphSvg(object, box));
}
