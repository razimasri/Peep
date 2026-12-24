// Live circuits (schema/native-formats.md D11 level 3): the Native drawing of a
// `complete` netlist.electric (circuit.js) made workable. Selecting a component
// marks the wires on each of its sides and names what they join, and what it is
// in series or parallel with; "Show connections" lists every joined point. Host
// code. Everything follows from the netlist: no current is worked out, and a
// switch stays as printed.
import { circuitObject } from "./circuit.js";
import { enlivenDrawing, pointList, shape } from "./live-flow-graph.js";

// The block's circuit when Live can work it: components to follow.
export function liveCircuitObject(block) {
  const object = circuitObject(block);
  return object && object.value.components.filter(({ type }) => type !== "terminal").length >= 2 ? object : null;
}

const SIDES = { "+": "positive side", "-": "negative side", anode: "anode", cathode: "cathode", slider: "sliding contact" };
const NOUNS = { ldr: "LDR", led: "LED", power_supply: "power supply" };

// The circuit in words. textOf(block_id) gives a linked block's text.
export function circuitLinks(object, textOf) {
  const { components, open = [], arrows = [], spans = [], gaps = [], layout } = object.value;
  const text = (key, role) => (object.links ?? []).filter(link => link.role === role && link.element_key === key)
    .map(link => String(textOf(link.block_id) ?? "").replace(/\s+/g, " ").trim()).filter(Boolean).join(" ");
  const names = new Map();
  for (const { key, type, state } of components) {
    const noun = NOUNS[type] ?? type.replace(/_/g, " "), printedLabel = text(key, "label"), value = text(key, "value");
    // A transformer's own label may name its core only.
    const label = type === "transformer" && !/transformer/i.test(printedLabel) ? "" : printedLabel;
    const alike = components.filter(other => other.type === type), printed = [label, value].filter(Boolean).join(", ");
    // A printed name such as "fixed resistor" or "wire" says the type itself.
    const name = label.toLowerCase().includes(noun.toLowerCase()) ? printed
      : label && noun.toLowerCase().includes(label.toLowerCase()) && label.length > 2 ? [noun, value].filter(Boolean).join(" ")
      : printed ? `${noun} ${printed}` : alike.length > 1 ? `unnamed ${noun} ${alike.findIndex(other => other.key === key) + 1}` : noun;
    names.set(key, name + (state === "open" ? " (open)" : ""));
  }
  const pins = components.flatMap(({ key, type, terminals }) => Object.entries(terminals).map(([side, net]) => ({ key, type, side, net })));
  const nets = [...new Set(pins.map(({ net }) => net))];
  // A transformer's terminal is an end of one coil: its printed name, or where it is.
  const sideOf = (key, side) => {
    const coil = /^([12])([ab])$/.exec(side), at = coil && layout.components[key].coils?.[coil[1] - 1];
    if (!at) return SIDES[side];
    const second = coil[1] === "2", first = coil[2] === "a", [a, b] = ["a", "b"].map(end => layout.components[key].pins[coil[1] + end]);
    const upright = Math.abs(a[1] - b[1]) > Math.abs(a[0] - b[0]);
    const name = text(`coil:${coil[1]}`, "label") || (at.axis ? (second ? "bottom coil" : "top coil") : second ? "right-hand coil" : "left-hand coil");
    return `${name}, ${upright ? (first ? "upper" : "lower") : first ? "left" : "right"} end`;
  };
  const say = ({ key, side }) => names.get(key) + (sideOf(key, side) ? ` (${sideOf(key, side)})` : "");
  // A name such as "240 V a.c." already ends in a full stop.
  const stop = part => part.replace(/\.?$/, ".");
  const list = items => items.length ? items.join(", ") : "nothing";
  const gapped = net => gaps.some(({ between }) => between.includes(net));
  const beyond = net => [...(open.includes(net) ? ["the rest of the circuit"] : []), ...(gapped(net) ? ["a gap in the circuit"] : [])];
  // A voltmeter takes no current, so it does not part a series connection.
  const carries = ({ type }) => type !== "voltmeter";
  const series = key => {
    const found = new Set([key]);
    // A set visits what is added to it while it is walked.
    for (const member of found) for (const { net } of pins.filter(pin => pin.key === member)) {
      const at = pins.filter(pin => pin.net === net && carries(pin));
      // Only two ends meet here, both of two-ended components, and nothing leaves.
      if (at.length !== 2 || open.includes(net) || gapped(net) || at.some(({ key: other, type }) => type === "terminal" || pins.filter(pin => pin.key === other).length !== 2)) continue;
      for (const { key: other } of at) found.add(other);
    }
    found.delete(key);
    return [...found];
  };
  const parallel = key => {
    const ends = item => JSON.stringify(Object.values(item.terminals).sort());
    const own = components.find(item => item.key === key);
    return Object.keys(own.terminals).length !== 2 ? [] : components.filter(item => item !== own && ends(item) === ends(own)).map(item => item.key);
  };
  const about = key => {
    const component = components.find(item => item.key === key), sides = Object.entries(component.terminals);
    const joined = sides.map(([side, net], i) => {
      const others = [...pins.filter(pin => pin.net === net && pin.key !== key).map(say), ...beyond(net)];
      return `${sides.length === 1 ? "Joined to" : `${sideOf(key, side)?.replace(/^./, c => c.toUpperCase()) ?? (i ? "Other side" : "One side")} (${["solid", "dashed", "dotted", "dash-dot"][i]}) joined to`} ${list(others)}`;
    });
    const beside = parallel(key), after = carries(component) ? series(key).filter(other => !beside.includes(other)) : [];
    const sentence = part => stop(part[0].toUpperCase() + part.slice(1));
    return { nets: sides.map(([, net]) => net), text: [names.get(key), ...joined,
      ...(beside.length ? [`In parallel with ${list(beside.map(other => names.get(other)))}`] : []),
      ...(after.length ? [`In series with ${list(after.map(other => names.get(other)))}`] : [])].map(sentence).join(" ") };
  };
  const point = net => `point ${nets.indexOf(net) + 1}`;
  const items = [
    ...nets.map(net => stop(`Point ${nets.indexOf(net) + 1}${text(net, "label") ? ` (${text(net, "label")})` : ""} joins ${list([...pins.filter(pin => pin.net === net).map(say), ...beyond(net)])}`)),
    ...arrows.map(({ key, net }) => ({ name: text(key, "label") || text(key, "value"), net })).filter(({ name, net }) => name && nets.includes(net))
      .map(({ name, net }) => `Current ${name} is marked on a wire at ${point(net)}.`),
    ...spans.map(({ key, between }) => ({ name: text(key, "label") || text(key, "value"), between })).filter(({ name, between }) => name && between.every(net => nets.includes(net)))
      .map(({ name, between }) => `${name} is marked between ${between.map(point).join(" and ")}.`),
    ...gaps.map(({ key, between }) => `${text(key, "label") ? `The gap ${text(key, "label")}` : "A gap"} is left between ${between.map(point).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).join(" and ")}.`),
  ];
  return { names, about, series, parallel, items };
}

// Makes a composited Native circuit workable, in place. box is the figure's
// source region in page points.
export function enlivenCircuit(figure, object, box, textOf) {
  const { components, layout } = object.value, links = circuitLinks(object, textOf);
  return enlivenDrawing(figure, box, {
    targets: components.map(({ key }) => ({ key, box: layout.components[key].box, label: links.names.get(key) })),
    about: key => {
      const { nets, text } = links.about(key);
      return { text, marks: nets.flatMap((net, i) => layout.wires.filter(wire => wire.net === net)
        .map(({ points }) => shape("polyline", { class: `live-circuit-side-${i + 1}`, points: pointList(points) }))) };
    },
    hint: "Select a component to follow its wires.",
    legend: "Each line style marks the wires on one side of the component.",
    summary: "Show connections", items: links.items,
  });
}
