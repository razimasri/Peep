// Live flow graphs (schema/native-formats.md D11 level 3): the Native drawing
// of a `complete` flow_graph (flow-graph.js) made workable. Selecting a box or
// organism marks the arrows leaving and entering it and names what each one
// joins; "Show links" lists every arrow. Host code. The printed arrangement
// stays: only arrows the object ties to its lines and heads (layout.edges)
// are marked, and an arrow is given no meaning the object does not record.
import { flowGraphObject } from "./flow-graph.js";

// The block's flow graph when Live can work it: every edge has its own lines
// and every node its box.
export function liveFlowGraphObject(block) {
  const object = flowGraphObject(block), value = object?.value, layout = value?.layout;
  if (!object || !value.nodes?.length || !value.edges?.length) return null;
  const known = (list, all) => Array.isArray(list) && list.every(i => all[i]);
  const ready = value.nodes.every(node => layout.nodes[node.key]?.box?.length === 4) &&
    value.edges.every(({ key, from, to }) => layout.nodes[from] && layout.nodes[to] &&
      layout.edges?.[key]?.wires?.length && known(layout.edges[key].wires, layout.wires) && known(layout.edges[key].heads, layout.heads));
  return ready ? object : null;
}

// The graph in words: each node's printed text and each edge with its printed
// label. textOf(block_id) gives a linked block's text.
export function flowLinks(object, textOf) {
  const text = (key, role) => (object.links ?? []).filter(link => link.role === role && link.element_key === key)
    .map(link => String(textOf(link.block_id) ?? "").replace(/\s+/g, " ").trim()).filter(Boolean).join(" ");
  const names = new Map(object.value.nodes.map(({ key }, i) => [key, text(key, "node_text") || `box ${i + 1} (no text)`]));
  const edges = object.value.edges.map(edge => ({ ...edge, label: text(edge.key, "edge_label") }));
  const say = ({ from, to, label }) => `${names.get(from)} → ${names.get(to)}${label ? ` (${label})` : ""}`;
  const about = key => {
    const out = edges.filter(edge => edge.from === key), into = edges.filter(edge => edge.to === key && edge.from !== key);
    const list = (title, items) => `${title}: ${items.length ? items.map(say).join("; ") : "none"}`;
    return { out, into, text: `${names.get(key)}. ${list("Arrows out", out)}. ${list("Arrows in", into)}.` };
  };
  return { names, edges, say, about };
}

const NS = "http://www.w3.org/2000/svg";
export const shape = (tag, attributes) => {
  const node = document.createElementNS(NS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
};
export const html = (tag, className, text = "") => {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
};
export const pointList = points => points.map(([x, y]) => `${x},${y}`).join(" ");

// Makes a composited Native drawing workable, in place; shared with
// live-circuit.js, live-logic.js and live-venn.js. figure holds the drawing; box is the figure's source region
// in page points. targets: what can be selected ({ key, box or path, label });
// about(key): its read-out and marks ({ text, marks }); summary and items: the
// full list in words, or data: a node in its place; hint and legend: the notes
// under the drawing. flip(key): true when the target is a switch it has turned,
// pressed(key) its state; the marks then always show, about(null) with none chosen.
export function enlivenDrawing(figure, box, { targets, about, hint = "", legend, summary, items = [], data = null, flip = null, pressed = () => null }) {
  const svg = figure.querySelector("svg"), artwork = svg?.querySelector(":scope > image");
  if (!artwork) return false;
  // The compositor's origin can lie outside the region when a label does.
  const move = `translate(${Number(artwork.getAttribute("x")) - box[0]} ${Number(artwork.getAttribute("y")) - box[1]})`;
  const marks = shape("g", { class: "live-flow-marks", transform: move, "aria-hidden": "true" });
  artwork.after(marks);
  const readout = html("p", "live-readout muted");
  readout.setAttribute("aria-live", "polite");
  readout.textContent = hint;

  let chosen = null;
  const buttons = new Map(), layer = shape("g", { transform: move });
  const choose = key => {
    if (!flip?.(key)) chosen = key === chosen ? null : key;
    show();
  };
  const show = () => {
    for (const [name, target] of buttons) target.setAttribute("aria-pressed", String(pressed(name) ?? name === chosen));
    const found = (chosen || flip) && about(chosen);
    marks.replaceChildren(...(found ? found.marks : []));
    readout.textContent = found ? found.text : hint;
  };
  for (const { key, box: [x0, y0, x1, y1] = [], path, label } of targets) {
    const target = shape(path ? "path" : "rect", { class: "live-flow-node",
      ...(path ? { d: path, "fill-rule": "evenodd" } : { x: x0 - 2, y: y0 - 2, width: x1 - x0 + 4, height: y1 - y0 + 4, rx: 2 }),
      tabindex: 0, role: "button", "aria-pressed": "false", "aria-label": label });
    target.addEventListener("click", () => choose(key));
    target.addEventListener("keydown", event => {
      if (event.key === "Escape" && chosen) { event.preventDefault(); choose(chosen); }
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      choose(key);
    });
    buttons.set(key, target);
    layer.append(target);
  }
  svg.append(layer);

  const details = html("details", "live-data"), all = html("ul", "");
  details.append(html("summary", "", summary), data ?? all);
  for (const item of items) all.append(html("li", "", item));
  const panel = html("div", "live-flow-panel");
  panel.append(readout, html("p", "live-flow-key muted", legend), details);
  figure.append(panel);
  figure.classList.add("live-flow");
  if (flip) show();
  return true;
}

export function enlivenFlowGraph(figure, object, box, textOf) {
  const { layout, nodes } = object.value, links = flowLinks(object, textOf);
  return enlivenDrawing(figure, box, {
    targets: nodes.map(({ key }) => ({ key, box: layout.nodes[key].box, label: links.names.get(key) })),
    about: key => {
      const { out, into, text } = links.about(key);
      return { text, marks: [[into, "in"], [out, "out"]].flatMap(([edges, way]) => edges.flatMap(({ key: edge }) => [
        ...layout.edges[edge].wires.map(i => shape("polyline", { class: `live-flow-${way}`, points: pointList(layout.wires[i].points) })),
        ...layout.edges[edge].heads.map(i => shape("polygon", { class: "live-flow-head", points: pointList(layout.heads[i]) }))])) };
    },
    hint: "Select a box or name to follow its arrows.",
    legend: "Solid: arrows out. Dashed: arrows in.",
    summary: "Show links", items: links.edges.map(links.say),
  });
}
