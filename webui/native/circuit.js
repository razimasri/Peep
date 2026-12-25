// Native circuit renderer (schema/native-formats.md §5 "Circuits: netlist", §8.3).
// Host code: draws a `complete` netlist.electric object with Peep's own symbols
// in the paper's IEC school style, at their printed places (the layout hint),
// as an SVG picture in the paper's page points. Component letters, names and
// values are the figure's own label blocks, composited over the picture as in
// Paper. A `partial` circuit, or one with a type not drawn here, is not drawn:
// the Paper picture stays. The look comes from webui/native/paper.css (D6).
import { singleRegion } from "../spatial.js";
import { sheetStyle } from "./flow-graph.js";

const point = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
const points = list => Array.isArray(list) && list.length >= 2 && list.every(point);
const n = value => Math.round(value * 100) / 100;
const list = ps => ps.map(([x, y]) => `${n(x)},${n(y)}`).join(" ");
const line = (ps, name = "wire") => `<polyline class="${name}" points="${list(ps)}"/>`;
const shape = (ps, name = "symbol") => `<polygon class="${name}" points="${list(ps)}"/>`;
const circle = ([x, y], r, name = "symbol") => `<circle class="${name}" cx="${n(x)}" cy="${n(y)}" r="${n(r)}"/>`;
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
// The point `along` points from a towards b, and `aside` points to its side.
function from(a, b, along, aside = 0) {
  const d = distance(a, b) || 1, x = (b[0] - a[0]) / d, y = (b[1] - a[1]) / d;
  return [a[0] + x * along - y * aside, a[1] + y * along + x * aside];
}
// The arrowhead at `tip`, pointing away from `tail`: the printed one of the
// layout's `tips` (solid or open), or Cambridge's usual slim one. An arrow's
// line stops inside a solid head, so that the head keeps its point.
const printed = (tip, tips) => (Array.isArray(tips) ? tips : []).find(one => points(one?.points) && one.points.length === 3 && distance(one.points[1], tip) <= 0.6);
const head = (tail, tip, tips, length = 9) => {
  const own = printed(tip, tips);
  return own ? (own.open ? line(own.points, "symbol") : shape(own.points, "arrowhead"))
    : shape([tip, from(tip, tail, length, length / 4), from(tip, tail, length, -length / 4)], "arrowhead");
};
const inside = (tail, tip, tips, length = 9) => {
  const own = printed(tip, tips);
  return own?.open ? tip : from(tip, tail, (own ? distance(tip, own.points[0]) : length) / 2);
};
const arrow = (tail, tip, tips, length) => line([tail, inside(tail, tip, tips, length)], "symbol") + head(tail, tip, tips, length);
// An alternating-current sign centred on c.
const wave = ([x, y], w = 10) => `<path class="symbol" d="M${n(x - w / 2)},${n(y)}q${n(w / 4)},${n(-w / 2)} ${n(w / 2)},0t${n(w / 2)},0"/>`;

// Each symbol from its part: box, pins, and what the layout keeps of its strokes.
const middle = ({ box }) => [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
const outline = ({ box: [x0, y0, x1, y1] }) => shape([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
const across = ({ box }) => box[2] - box[0] > box[3] - box[1];
const ring = (part, more = "") => circle(middle(part), Math.min(part.box[2] - part.box[0], part.box[3] - part.box[1]) / 2) + more;
const radius = ({ box }) => Math.min(box[2] - box[0], box[3] - box[1]) / 2;
// Plates square to the line between the pins: long at +, short at −, as many
// pairs as the paper draws, or two pairs joined by dashes.
function cells({ box, pins }, count) {
  const a = pins["+"], b = pins["-"], length = distance(a, b);
  const half = (Math.abs(a[0] - b[0]) > Math.abs(a[1] - b[1]) ? box[3] - box[1] : box[2] - box[0]) / 2;
  const plate = (at, long) => line([from(a, b, at, long ? half : 0.41 * half), from(a, b, at, long ? -half : -0.41 * half)], "symbol");
  if (count) return Array.from({ length: 2 * count }, (_, i) => plate(length * i / (2 * count - 1), i % 2 === 0)).join("");
  const gap = Math.min(5.3, length / 4);
  return plate(0, true) + plate(gap, false) + plate(length - gap, true) + plate(length, false) +
    line([from(a, b, gap), from(a, b, length - gap)], "symbol battery-dashes");
}
// A triangle from the anode against a bar at the cathode.
function diode({ box, pins: { anode, cathode } }) {
  const length = distance(anode, cathode), half = (Math.abs(anode[0] - cathode[0]) > Math.abs(anode[1] - cathode[1]) ? box[3] - box[1] : box[2] - box[0]) / 2;
  return shape([cathode, from(anode, cathode, 0, half), from(anode, cathode, 0, -half)]) + line([from(anode, cathode, length, half), from(anode, cathode, length, -half)], "symbol");
}
const light = part => part.light.map(([tail, tip]) => arrow(tail, tip, part.tips)).join("");
const rays = part => Array.isArray(part.light) && part.light.length > 0 && part.light.every(points);
const SYMBOLS = {
  cell: part => cells(part, 1),
  battery: (part, { cells: count }) => cells(part, count),
  ammeter: part => ring(part),
  voltmeter: part => ring(part),
  motor: (part, { supply }) => ring(part, supply === "ac" ? wave([middle(part)[0], middle(part)[1] + 0.55 * radius(part)], radius(part)) : points(part.under) ? line(part.under, "symbol") : ""),
  lamp: part => {
    const [x, y] = middle(part), d = radius(part) * Math.SQRT1_2;
    return ring(part, line([[x - d, y - d], [x + d, y + d]], "symbol") + line([[x - d, y + d], [x + d, y - d]], "symbol"));
  },
  resistor: outline,
  variable_resistor: part => points(part.mark) && outline(part) + arrow(part.mark[0], part.mark[1], part.tips),
  thermistor: part => points(part.mark) && outline(part) + line(part.mark, "symbol"),
  ldr: part => rays(part) && outline(part) + light(part),
  // Not a real component: a wrong symbol a paper offers as a choice.
  light_emitting_resistor: part => rays(part) && outline(part) + light(part),
  // A lead that bends to its arrow on a resistance wire.
  sliding_contact: ({ flex, tips }) => points(flex) && line([...flex.slice(0, -1), inside(flex.at(-2), flex.at(-1), tips)], "symbol") + head(flex.at(-2), flex.at(-1), tips),
  potentiometer: part => {
    // The sliding contact's arrow ends on the side of the track it faces.
    const { box, pins: { slider } } = part;
    if (!point(slider)) return null;
    const tip = across(part) ? [slider[0], slider[1] > box[3] ? box[3] : box[1]] : [slider[0] > box[2] ? box[2] : box[0], slider[1]];
    return outline(part) + arrow(slider, tip, part.tips, distance(slider, tip));
  },
  fuse: part => outline(part) + line([part.pins.a, part.pins.b]),
  heater: part => {
    const [x0, y0, x1, y1] = part.box;
    return outline(part) + [1, 2, 3].map(i => across(part) ? line([[x0 + (x1 - x0) * i / 4, y0], [x0 + (x1 - x0) * i / 4, y1]], "symbol")
      : line([[x0, y0 + (y1 - y0) * i / 4], [x1, y0 + (y1 - y0) * i / 4]], "symbol")).join("");
  },
  diode,
  led: part => rays(part) && diode(part) + light(part),
  resistance_wire: ({ box: [x0, y0, x1, y1] }) => shape([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], "resistance-wire"),
  // A core with a window in it, and a coil over each of two opposite limbs.
  transformer: part => {
    const { box, window, coils } = part, area = b => Array.isArray(b) && b.length === 4 && b.every(Number.isFinite);
    if (!area(window) || coils?.length !== 2 || !coils.every(coil => area(coil.box) && [0, 1].includes(coil.axis) && coil.lines >= 2)) return null;
    return outline(part) + outline({ box: window }) + coils.map(({ axis, box: b, lines }) => {
      // The reader puts the coil's ends 1.4 turns beyond its outer turns.
      const step = (b[3 - axis] - b[1 - axis]) / (lines + 1.8);
      return shape([[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]], "symbol coil") + Array.from({ length: lines }, (_, i) => {
        const at = b[1 - axis] + (1.4 + i) * step;
        return line(axis ? [[at, b[1]], [at, b[3]]] : [[b[0], at], [b[2], at]], "leader");
      }).join("");
    }).join("");
  },
  switch: part => points(part.arm) && line(part.arm, "symbol"),
  power_supply: (part, { supply }) => Object.values(part.pins).map(p => circle(p, radius(part))).join("") + (supply === "ac" ? wave(middle(part)) : ""),
  terminal: (part, _, junctions) => junctions.some(p => distance(p, part.pins.a) <= 0.5) ? "" : circle(part.pins.a, radius(part)),
};
const drawn = (component, layout) => {
  const part = layout.components?.[component.key];
  if (part?.box?.length !== 4 || !part.box.every(Number.isFinite) || !Object.keys(component.terminals ?? {}).every(name => point(part.pins?.[name]))) return null;
  return Object.hasOwn(SYMBOLS, component.type) ? SYMBOLS[component.type]({ ...part, tips: layout.tips }, component, layout.junctions ?? []) || (component.type === "terminal" ? "" : null) : null;
};

// The block's drawable circuit, or null: complete, every symbol known, with a
// layout on the page of the block's single source region.
export function circuitObject(block) {
  const object = (block?.native ?? []).find(item => item.format === "netlist.electric");
  const layout = object?.value?.layout, region = singleRegion(block);
  if (object?.completeness !== "complete" || !layout || !region || !block.asset) return null;
  // layout.page is the page number; a region's page is its index.
  if (layout.page != null && region.page != null && layout.page - 1 !== region.page) return null;
  if (!Array.isArray(layout.wires) || !object.value.components?.length) return null;
  return object.value.components.every(component => drawn(component, layout) !== null) ? object : null;
}

// SVG markup of the drawing (no text), viewBox = the region box.
export function circuitSvg(object, box) {
  const { components, layout } = object.value, [x0, y0, x1, y1] = box;
  // Hollow terminals stay open: a wire stops at their edge.
  const hollow = components.filter(({ type }) => ["terminal", "power_supply"].includes(type)).flatMap(({ key }) => {
    const part = layout.components[key];
    return Object.values(part.pins).map(p => ({ p, r: radius(part) }));
  }).filter(({ p }) => !(layout.junctions ?? []).some(q => distance(p, q) <= 0.5));
  const wires = layout.wires.filter(wire => points(wire?.points)).map(({ points: ends }) => line(ends.map((p, i) => {
    const at = hollow.find(h => distance(h.p, p) < h.r);
    return at ? from(at.p, ends[i ? i - 1 : 1], at.r) : p;
  })));
  // A pin the wire stops just short of is joined to it.
  const leads = components.flatMap(({ key, type, terminals }) => ["terminal", "power_supply"].includes(type) ? [] : Object.entries(terminals).map(([name, net]) => {
    const p = layout.components[key].pins[name];
    const near = layout.wires.filter(wire => wire.net === net && points(wire.points)).flatMap(wire => wire.points)
      .map(q => ({ q, d: distance(p, q) })).sort((a, b) => a.d - b.d)[0];
    return near && near.d > 0.3 && near.d <= 2.5 ? line([p, near.q]) : "";
  }));
  const arrows = Object.values(layout.arrows ?? {}).filter(({ at, way }) => point(at) && point(way))
    .map(({ at, way }) => head([at[0] - way[0], at[1] - way[1]], at, layout.tips));
  const spans = Object.values(layout.spans ?? {}).filter(points)
    .map(([a, b]) => line([inside(b, a, layout.tips, 5.6), inside(a, b, layout.tips, 5.6)], "symbol") + head(b, a, layout.tips, 5.6) + head(a, b, layout.tips, 5.6));
  const leaders = (layout.leaders ?? []).filter(points).map(ends => line(ends, "leader"));
  return `<svg xmlns="http://www.w3.org/2000/svg" class="native-circuit" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" ` +
    `width="${x1 - x0}" height="${y1 - y0}">${sheetStyle("native-circuit")}${[...wires, ...leads,
      ...components.map(component => drawn(component, layout)), ...(layout.junctions ?? []).filter(point).map(p => circle(p, 2.3, "junction")),
      ...arrows, ...spans, ...leaders].join("")}</svg>`;
}

// The drawing as a URL for the figure compositor's picture.
export const circuitPicture = (object, box) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(circuitSvg(object, box));
