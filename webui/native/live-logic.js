// Live logic circuits (schema/native-formats.md D11 level 3): the Native drawing
// of a `complete` netlist.logic (logic.js) made to work. Each input is a switch
// between 0 and 1; every wire shows its value, and the truth table follows.
// Host code. Everything is worked out from the gates and wires read.
import { logicObject } from "./logic.js";
import { enlivenDrawing, html, pointList, shape } from "./live-flow-graph.js";

const MOST_INPUTS = 6; // a truth table of 64 rows
const all = bits => bits.every(Boolean), some = bits => bits.some(Boolean), odd = bits => bits.filter(Boolean).length % 2 === 1;
const RULES = { and: all, nand: bits => !all(bits), or: some, nor: bits => !some(bits), xor: odd, xnor: bits => !odd(bits), not: ([bit]) => !bit };
const SAID = {
  and: "gives 1 only when every input is 1", nand: "gives 0 only when every input is 1", or: "gives 1 when any input is 1",
  nor: "gives 1 only when every input is 0", xor: "gives 1 when an odd number of inputs are 1", xnor: "gives 1 when an even number of inputs are 1",
  not: "turns 0 into 1 and 1 into 0",
};

// The gates in working order, each after those that feed it; null when a gate
// has no input to work from or feeds itself (a latch).
function workingOrder({ gates, inputs }) {
  const known = new Set(inputs), left = [...gates], out = [];
  while (left.length) {
    const k = left.findIndex(gate => gate.inputs.length && gate.output && Object.hasOwn(RULES, gate.type) && gate.inputs.every(net => known.has(net)));
    if (k < 0) return null;
    const [gate] = left.splice(k, 1);
    known.add(gate.output);
    out.push(gate);
  }
  return out;
}
// Separate circuits of one figure (a table of gate symbols), each with its own inputs.
function groups(order, inputs) {
  const found = [];
  for (const gate of order) {
    const nets = new Set([...gate.inputs, gate.output]), gates = [gate];
    for (const other of found.filter(group => [...group.nets].some(net => nets.has(net)))) {
      other.nets.forEach(net => nets.add(net));
      gates.unshift(...other.gates);
      found.splice(found.indexOf(other), 1);
    }
    found.push({ nets, gates: order.filter(item => gates.includes(item)) });
  }
  return found.map(({ nets, gates }) => ({ gates, inputs: inputs.filter(net => nets.has(net)) }));
}

// The circuit as a working model. textOf(block_id) gives a linked block's text.
export function logicModel(object, textOf) {
  const { value } = object, order = workingOrder(value);
  if (!order) return null;
  // A letter the PDF does not name (U+FFFD) is no name.
  const text = key => (object.links ?? []).filter(link => link.role === "label" && link.element_key === key)
    .map(link => String(textOf(link.block_id) ?? "").replace(/\s+/g, " ").trim()).filter(name => name && !name.includes("\uFFFD")).join(" ");
  const place = net => value.layout.wires.filter(wire => wire.net === net).flatMap(({ points }) => points).sort((a, b) => a[0] - b[0] || a[1] - b[1])[0] ?? [0, 0];
  const names = new Map(), alike = new Map();
  // Inputs read from the top down by name, as a truth table lists them.
  const inputs = [...value.inputs].sort((a, b) => text(a).localeCompare(text(b), "en", { numeric: true }) || place(a)[1] - place(b)[1]);
  const separate = groups(order, inputs).map(group => ({ ...group, outputs: value.outputs.filter(net => group.gates.some(gate => gate.output === net)) }))
    .sort((a, b) => place(a.gates[0].output)[1] - place(b.gates[0].output)[1]);
  for (const group of separate) {
    group.inputs.forEach((net, i) => names.set(net, text(net) || (group.inputs.length > 1 ? `input ${i + 1}` : "input")));
    group.outputs.forEach((net, i) => names.set(net, text(net) || (group.outputs.length > 1 ? `output ${i + 1}` : "output")));
  }
  for (const { output } of order) if (!names.has(output) && text(output)) names.set(output, text(output));
  for (const { key, type } of order) {
    const same = order.filter(gate => gate.type === type), count = (alike.get(type) ?? 0) + 1;
    alike.set(type, count);
    names.set(key, `${type.toUpperCase()} gate${text(key) ? ` ${text(key)}` : same.length > 1 ? ` ${count}` : ""}`);
  }
  // Every net's value for the inputs set: Map net -> 0 or 1.
  const work = set => {
    const bits = new Map(inputs.map(net => [net, set.get(net) ? 1 : 0]));
    for (const { type, inputs: feeds, output } of order) bits.set(output, RULES[type](feeds.map(net => bits.get(net))) ? 1 : 0);
    return bits;
  };
  const made = new Map(order.map(gate => [gate.output, gate]));
  const expression = (net, outer = true) => {
    const gate = made.get(net);
    if (!gate) return names.get(net);
    const word = gate.type.toUpperCase();
    if (gate.type === "not") return `NOT ${expression(gate.inputs[0], false)}`;
    const said = gate.inputs.map(input => expression(input, false)).join(` ${word} `);
    return outer ? said : `(${said})`;
  };
  // Rows count up in binary; columns are the inputs, the named points between, and the outputs.
  const tables = separate.filter(group => group.inputs.length <= MOST_INPUTS).map(group => {
    const between = group.gates.map(gate => gate.output).filter(net => names.has(net) && !group.outputs.includes(net));
    const columns = [...group.inputs, ...between, ...group.outputs], size = group.inputs.length;
    return { columns, inputs: group.inputs, outputs: group.outputs, rows: Array.from({ length: 2 ** size }, (_, row) => {
      const bits = work(new Map(group.inputs.map((net, i) => [net, (row >> (size - 1 - i)) & 1])));
      return columns.map(net => bits.get(net));
    }) };
  });
  return { names, inputs, gates: order, groups: separate, tables, work, expression, place };
}

// The block's logic circuit when Live can work it.
export function liveLogicObject(block) {
  const object = logicObject(block);
  return object && logicModel(object, () => "") ? object : null;
}

// Makes a composited Native logic circuit work, in place. box is the figure's
// source region in page points.
export function enlivenLogic(figure, object, box, textOf) {
  const model = logicModel(object, textOf), { layout } = object.value;
  if (!model) return false;
  const { names, inputs, gates, groups: separate } = model, set = new Map(inputs.map(net => [net, 0]));
  const say = (net, bits) => `${names.get(net)} = ${bits.get(net)}`;
  const heights = inputs.map(net => model.place(net));
  const half = Math.min(8, ...heights.flatMap((a, i) => heights.slice(i + 1).filter(b => Math.abs(a[0] - b[0]) < 24).map(b => Math.abs(a[1] - b[1]) / 2 - 0.5)));

  const data = html("div", "live-logic-tables"), rows = [];
  for (const table of model.tables) {
    const drawn = html("table", ""), head = html("tr", "");
    drawn.append(html("caption", "", table.outputs.map(net => `${names.get(net)} = ${model.expression(net)}`).join("; ")));
    for (const net of table.columns) { const cell = html("th", "", names.get(net)); cell.setAttribute("scope", "col"); head.append(cell); }
    drawn.append(head);
    for (const bits of table.rows) {
      const row = html("tr", "");
      for (const bit of bits) row.append(html("td", "", String(bit)));
      drawn.append(row);
      rows.push({ row, now: values => table.inputs.every((net, i) => values.get(net) === bits[i]) });
    }
    data.append(drawn);
  }

  return enlivenDrawing(figure, box, {
    targets: [
      ...gates.map(({ key }) => ({ key, box: layout.gates[key].box, label: names.get(key) })),
      ...inputs.map(net => { const [x, y] = model.place(net); return { key: net, box: [x - 14, y - half + 2, x + 8, y + half - 2], label: names.get(net).replace(/^(?!input)/, "Input ") }; }),
    ],
    flip: key => set.has(key) && (set.set(key, 1 - set.get(key)), true),
    pressed: key => (set.has(key) ? set.get(key) === 1 : null),
    about: key => {
      const bits = model.work(set), gate = gates.find(item => item.key === key);
      for (const { row, now } of rows) row.setAttribute("class", now(bits) ? "live-logic-now" : "");
      const digit = (net, [x, y]) => {
        const mark = shape("text", { class: "live-logic-value", x: x + 3, y: y - 2.5 });
        mark.textContent = String(bits.get(net));
        return mark;
      };
      const text = gate ? `${names.get(key)}: ${gate.inputs.map(net => (names.has(net) ? say(net, bits) : bits.get(net))).join(", ")} in, ${names.has(gate.output) ? say(gate.output, bits) : bits.get(gate.output)} out. ${gate.type.toUpperCase()} ${SAID[gate.type]}.`
        : separate.length > 3 ? "Select an input to switch it between 0 and 1, or a gate to see what it does."
        : separate.map(group => `${group.inputs.map(net => say(net, bits)).join(", ")} gives ${group.outputs.map(net => say(net, bits)).join(", ")}.`).join(" ");
      return { text, marks: [
        ...layout.wires.filter(wire => bits.get(wire.net)).map(({ points }) => shape("polyline", { class: "live-logic-on", points: pointList(points) })),
        ...inputs.map(net => digit(net, model.place(net))), ...gates.map(({ key: at, output }) => digit(output, layout.gates[at].out))] };
    },
    legend: "Select an input to switch it between 0 and 1. Thick wires carry 1.",
    summary: "Show truth table", data,
  });
}
