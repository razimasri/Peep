// Native flow-graph renderer (schema/native-formats.md §5 flow_graph, §8.3).
// Host code: draws a `complete` flow_graph object's node outlines, connectors
// and arrowheads at their printed positions (the layout hint), as an SVG
// picture in the paper's page points over the figure's source region. Node
// text and edge labels are the figure's own label blocks, composited over the
// picture as in Paper, so they keep their typography and notation. A `partial`
// object is not drawn: the Paper picture stays. Presentation comes from the
// paper style sheet (webui/native/paper.css, D6): node, edge (dashed) and
// arrowhead classes under native-flow-graph, printed widths as --printed-width.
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

// The drawing is shown as a picture, which the page's style sheets do not
// reach, so it carries its own copy of their rules for its class (the paper
// sheet's and any sheet's over it) and of the custom properties those use,
// resolved on the page. Shared with circuit.js.
export function sheetStyle(name) {
  if (typeof document === "undefined") return "";
  const rules = [];
  for (const sheet of document.styleSheets) {
    let list;
    try { list = sheet.cssRules; } catch { continue; }
    for (const rule of list) if (rule.selectorText?.includes("." + name)) rules.push(rule.cssText);
  }
  const root = getComputedStyle(document.documentElement);
  const values = [...new Set(rules.join("").match(/--[\w-]+/g) ?? [])]
    .map(name => [name, root.getPropertyValue(name).trim()]).filter(([, value]) => value);
  return `<style>svg{${values.map(([name, value]) => `${name}:${value}`).join(";")}}${rules.join("")}</style>`;
}

// SVG markup of the drawing (no text), viewBox = the region box.
export function flowGraphSvg(object, box) {
  const layout = object.value.layout, [x0, y0, x1, y1] = box;
  const list = p => p.map(([x, y]) => `${x},${y}`).join(" ");
  const width = w => (Number.isFinite(w) && w > 0 ? ` style="--printed-width:${w}px"` : "");
  const shapes = Object.values(layout.nodes)
    .filter(node => points(node?.outline) && node.outline.length >= 3)
    .map(node => `<polygon class="node" points="${list(node.outline)}"${width(node.width)}/>`);
  const wires = layout.wires.filter(wire => points(wire?.points))
    .map(wire => `<polyline class="edge${wire.dashed ? " dashed" : ""}" points="${list(wire.points)}"${width(wire.width)}/>`);
  const heads = layout.heads.filter(head => points(head) && head.length >= 3)
    .map(head => `<polygon class="arrowhead" points="${list(head)}"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" class="native-flow-graph" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" ` +
    `width="${x1 - x0}" height="${y1 - y0}">${sheetStyle("native-flow-graph")}${[...shapes, ...wires, ...heads].join("")}</svg>`;
}

// The drawing as a URL for the figure compositor's picture.
export function flowGraphPicture(object, box) {
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(flowGraphSvg(object, box));
}
