// Native pedigree renderer (schema/native-formats.md §5 "Pedigrees", §8.3).
// Host code: draws the symbols and lines of a `complete` pedigree object at
// their printed places (the layout hint), as an SVG picture in the paper's page
// points. Numbers, names and the key's words are the figure's own label blocks,
// composited over the picture as in Paper. The look comes from
// webui/native/paper.css (D6).
import { singleRegion } from "../spatial.js";
import { sheetStyle } from "./flow-graph.js";

const n = value => Math.round(value * 100) / 100;
const area = b => Array.isArray(b) && b.length === 4 && b.every(Number.isFinite);
const line = l => Array.isArray(l) && l.length >= 2 && l.every(p => p?.length === 2 && p.every(Number.isFinite));
const points = l => l.map(([x, y]) => `${x},${y}`).join(" ");

// The block's drawable pedigree, or null: complete, with a layout on the page
// of the block's single source region.
export function pedigreeObject(block) {
  const object = (block?.native ?? []).find(item => item.format === "pedigree");
  const layout = object?.value?.layout, region = singleRegion(block);
  if (object?.completeness !== "complete" || !layout || !region || !block.asset) return null;
  // layout.page is the page number; a region's page is its index.
  if (layout.page != null && region.page != null && layout.page - 1 !== region.page) return null;
  const { individuals = [], unions = [] } = object.value;
  return individuals.length && individuals.every(({ key }) => area(layout.individuals?.[key])) &&
    unions.every(({ key }) => layout.unions?.[key]?.every(line)) ? object : null;
}

// One symbol; a hatched one is shaded by its own strokes, one half filled by
// the half printed.
function symbol({ shape, shaded }, [x0, y0, x1, y1], strokes, half) {
  const look = `class="symbol${shaded && !strokes && !half ? " shaded" : ""}"`;
  return (shape === "circle" ? `<circle ${look} cx="${n((x0 + x1) / 2)}" cy="${n((y0 + y1) / 2)}" r="${n((x1 - x0) / 2)}"/>`
    : `<rect ${look} x="${x0}" y="${y0}" width="${n(x1 - x0)}" height="${n(y1 - y0)}"/>`) + polylines(strokes ?? []) + (line(half) ? `<polygon class="half" points="${points(half)}"/>` : "");
}
const polylines = all => all.filter(line).map(l => `<polyline class="line" points="${points(l)}"/>`).join("");

// SVG markup of the drawing (no text), viewBox = the region box.
export function pedigreeSvg(object, box) {
  const { individuals, unions, key = [], layout } = object.value, [x0, y0, x1, y1] = box;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="native-pedigree" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" ` +
    `width="${x1 - x0}" height="${y1 - y0}">${sheetStyle("native-pedigree")}${[
      polylines(layout.frames ?? []),
      ...unions.map(({ key: id }) => polylines(layout.unions[id])),
      ...individuals.map(one => symbol(one, layout.individuals[one.key], layout.strokes?.[one.key], layout.halves?.[one.key])),
      ...key.filter(one => area(layout.key?.[one.key])).map(one => symbol(one, layout.key[one.key], layout.key_strokes?.[one.key], layout.halves?.[one.key])),
      // What points individuals out lies over the drawing.
      ...Object.values(layout.boxes ?? {}).filter(area).map(b => symbol({ shape: "square" }, b))].join("")}</svg>`;
}

// The drawing as a URL for the figure compositor's picture.
export const pedigreePicture = (object, box) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(pedigreeSvg(object, box));
