// Native electron diagram renderer (schema/native-formats.md §5 "Dot-and-cross
// and electron-shell diagrams", §8.3). Host code: draws the shells, electrons,
// ion brackets and blank charges of a `complete` electron_diagram object at
// their printed places (the layout hint), as an SVG picture in the paper's page
// points. Symbols, charges and names are the figure's own label blocks,
// composited over the picture as in Paper. The look comes from
// webui/native/paper.css (D6).
import { singleRegion } from "../spatial.js";
import { sheetStyle } from "./flow-graph.js";

const n = value => Math.round(value * 100) / 100;
const pair = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
const line = l => Array.isArray(l) && l.length >= 2 && l.every(pair);
const area = b => Array.isArray(b) && b.length === 4 && b.every(Number.isFinite);
const points = l => l.map(([x, y]) => `${x},${y}`).join(" ");

// The block's drawable electron diagram, or null: complete, with a layout on
// the page of the block's single source region.
export function electronObject(block) {
  const object = (block?.native ?? []).find(item => item.format === "electron_diagram");
  const layout = object?.value?.layout, region = singleRegion(block);
  if (object?.completeness !== "complete" || !layout || !region || !block.asset) return null;
  // layout.page is the page number; a region's page is its index.
  if (layout.page != null && region.page != null && layout.page - 1 !== region.page) return null;
  const { atoms = [] } = object.value;
  return atoms.length && atoms.every(({ key }) => pair(layout.atoms?.[key]?.at)) &&
    (layout.marks ?? []).every(({ at, size }) => pair(at) && size > 0) ? object : null;
}

const mark = ({ mark: kind, at: [x, y], size, arms }) => kind === "cross"
  ? (arms ?? [[[x - size / 3, y - size / 3], [x + size / 3, y + size / 3]], [[x + size / 3, y - size / 3], [x - size / 3, y + size / 3]]]).filter(line)
    .map(l => `<polyline class="cross" points="${points(l)}"/>`).join("")
  : `<circle class="${kind === "circle" ? "ring" : "dot"}" cx="${x}" cy="${y}" r="${n(size / 2)}"/>`;

// SVG markup of the drawing (no text), viewBox = the region box.
export function electronSvg(object, box) {
  const { layout } = object.value, [x0, y0, x1, y1] = box;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="native-electrons" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" ` +
    `width="${x1 - x0}" height="${y1 - y0}">${sheetStyle("native-electrons")}${[
      ...Object.values(layout.atoms).flatMap(({ at: [x, y], shells = [] }) => shells.map(r => `<circle class="shell" cx="${x}" cy="${y}" r="${r}"/>`)),
      ...(layout.brackets ?? []).filter(line).map(l => `<polyline class="bracket" points="${points(l)}"/>`),
      ...(layout.marks ?? []).map(mark),
      ...(layout.particles ?? []).filter(({ at, radius }) => pair(at) && radius > 0).map(({ at: [x, y], radius }) => `<circle class="particle" cx="${x}" cy="${y}" r="${radius}"/>`),
      ...Object.values(layout.spaces ?? {}).flat().filter(area).map(([p, , q, y]) => `<line class="space" x1="${n(p)}" y1="${n(y - 2)}" x2="${n(q)}" y2="${n(y - 2)}"/>`)].join("")}</svg>`;
}

// The drawing as a URL for the figure compositor's picture.
export const electronPicture = (object, box) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(electronSvg(object, box));
