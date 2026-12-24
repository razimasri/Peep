// Native logic-circuit renderer (schema/native-formats.md §5 "Logic circuits",
// §8.3). Host code: draws a `complete` netlist.logic object with Peep's own
// distinctive-shape gates at their printed places (the layout hint), as an SVG
// picture in the paper's page points. Names are the figure's own label blocks,
// composited over the picture as in Paper. A `partial` circuit keeps the Paper
// picture. The look comes from webui/native/paper.css (D6).
import { singleRegion } from "../spatial.js";
import { sheetStyle } from "./flow-graph.js";

const point = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
const area = b => Array.isArray(b) && b.length === 4 && b.every(Number.isFinite);
const n = value => Math.round(value * 100) / 100;
const line = (ps, name = "wire") => `<polyline class="${name}" points="${ps.map(([x, y]) => `${n(x)},${n(y)}`).join(" ")}"/>`;
const circle = (x, y, r, name = "gate") => `<circle class="${name}" cx="${n(x)}" cy="${n(y)}" r="${n(r)}"/>`;
const path = (d, name = "gate") => `<path class="${name}" d="${d.map(part => typeof part === "number" ? n(part) : part).join(" ")}"/>`;

// The hollow back of an OR gate, from its lower corner up to its upper one.
const hollow = ([x0, y0, x1, y1], x = x0) => ["Q", x + 0.2 * (x1 - x0), (y0 + y1) / 2, x, y0];
const BODIES = {
  and: ([x0, y0, x1, y1]) => {
    const round = Math.min(x1 - x0, (y1 - y0) / 2), at = x1 - round;
    return path(["M", x0, y1, "L", x0, y0, "L", at, y0, "A", round, (y1 - y0) / 2, 0, 0, 1, at, y1, "Z"]);
  },
  or: box => {
    const [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0, y = (y0 + y1) / 2;
    return path(["M", x0, y0, "L", x0 + 0.27 * w, y0, "C", x0 + 0.58 * w, y0, x0 + 0.84 * w, y0 + 0.2 * h, x1, y,
      "C", x0 + 0.84 * w, y1 - 0.2 * h, x0 + 0.58 * w, y1, x0 + 0.27 * w, y1, "L", x0, y1, ...hollow(box), "Z"]);
  },
  not: ([x0, y0, x1, y1]) => path(["M", x0, y0, "L", x1, (y0 + y1) / 2, "L", x0, y1, "Z"]),
};
// type: [body, a second line behind it, a ring at its front]
const GATES = { and: ["and"], nand: ["and", false, true], or: ["or"], nor: ["or", false, true], xor: ["or", true], xnor: ["or", true, true], not: ["not", false, true] };
function gate({ type }, part) {
  const [body, behind, ring] = Object.hasOwn(GATES, type) ? GATES[type] : [];
  if (!body || !area(part?.box) || !point(part.out) || !Array.isArray(part.in) || !part.in.every(point)) return null;
  if ((behind && !Number.isFinite(part.behind)) || (ring && !(part.ring > 0))) return null;
  return BODIES[body](part.box) + (behind ? path(["M", part.behind, part.box[3], ...hollow(part.box, part.behind)], "wire") : "") +
    (ring ? circle(part.out[0] - part.ring, part.out[1], part.ring) : "");
}

// The block's drawable logic circuit, or null: complete, with a layout on the
// page of the block's single source region.
export function logicObject(block) {
  const object = (block?.native ?? []).find(item => item.format === "netlist.logic");
  const layout = object?.value?.layout, region = singleRegion(block);
  if (object?.completeness !== "complete" || !layout || !region || !block.asset) return null;
  // layout.page is the page number; a region's page is its index.
  if (layout.page != null && region.page != null && layout.page - 1 !== region.page) return null;
  if (!Array.isArray(layout.wires) || !object.value.gates?.length) return null;
  return object.value.gates.every(item => gate(item, layout.gates?.[item.key]) !== null) ? object : null;
}

// SVG markup of the drawing (no text), viewBox = the region box.
export function logicSvg(object, box) {
  const { gates, layout } = object.value, [x0, y0, x1, y1] = box;
  const wires = layout.wires.filter(({ points }) => Array.isArray(points) && points.length >= 2 && points.every(point)).map(({ points }) => line(points));
  // The gates are painted over the wires, so a wire is drawn on to its gate.
  const leads = gates.flatMap(({ key }) => {
    const { box: b, in: pins, out } = layout.gates[key];
    return [...pins.filter(p => p[0] < b[0] + 0.15 * (b[2] - b[0])).map(p => line([p, [b[0] + 0.15 * (b[2] - b[0]), p[1]]])), line([[b[2], out[1]], out])];
  });
  const frames = (layout.frames ?? []).filter(area).map(([a, b, c, d]) => path(["M", a, b, "L", c, b, "L", c, d, "L", a, d, "Z"], "frame"));
  return `<svg xmlns="http://www.w3.org/2000/svg" class="native-logic" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" ` +
    `width="${x1 - x0}" height="${y1 - y0}">${sheetStyle("native-logic")}${[...frames, ...wires, ...leads,
      ...gates.map(item => gate(item, layout.gates[item.key])), ...(layout.junctions ?? []).filter(point).map(([x, y]) => circle(x, y, 2.3, "junction"))].join("")}</svg>`;
}

// The drawing as a URL for the figure compositor's picture.
export const logicPicture = (object, box) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(logicSvg(object, box));
