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
const shape = (tag, attributes) => {
  const node = document.createElementNS(NS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
};
const html = (tag, className, text = "") => {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
};

// Makes a composited Native drawing workable, in place. figure holds the
// drawing; box is the figure's source region in page points.
export function enlivenFlowGraph(figure, object, box, textOf) {
  const svg = figure.querySelector("svg"), artwork = svg?.querySelector(":scope > image");
  if (!artwork) return false;
  const { layout } = object.value, links = flowLinks(object, textOf);
  // The compositor's origin can lie outside the region when a label does.
  const move = `translate(${Number(artwork.getAttribute("x")) - box[0]} ${Number(artwork.getAttribute("y")) - box[1]})`;
  const list = points => points.map(([x, y]) => `${x},${y}`).join(" ");
  const marks = shape("g", { class: "live-flow-marks", transform: move, "aria-hidden": "true" });
  artwork.after(marks);
  const readout = html("p", "live-readout muted");
  readout.setAttribute("aria-live", "polite");
  const hint = "Select a box or name to follow its arrows.";
  readout.textContent = hint;

  let chosen = null;
  const targets = new Map(), layer = shape("g", { transform: move });
  const choose = key => {
    chosen = key === chosen ? null : key;
    for (const [name, target] of targets) target.setAttribute("aria-pressed", String(name === chosen));
    marks.replaceChildren();
    if (!chosen) { readout.textContent = hint; return; }
    const { out, into, text } = links.about(chosen);
    for (const [edges, way] of [[into, "in"], [out, "out"]]) for (const { key: edge } of edges) {
      for (const i of layout.edges[edge].wires) marks.append(shape("polyline", { class: `live-flow-${way}`, points: list(layout.wires[i].points) }));
      for (const i of layout.edges[edge].heads) marks.append(shape("polygon", { class: "live-flow-head", points: list(layout.heads[i]) }));
    }
    readout.textContent = text;
  };
  for (const { key } of object.value.nodes) {
    const [x0, y0, x1, y1] = layout.nodes[key].box;
    const target = shape("rect", { class: "live-flow-node", x: x0 - 2, y: y0 - 2, width: x1 - x0 + 4, height: y1 - y0 + 4, rx: 2,
      tabindex: 0, role: "button", "aria-pressed": "false", "aria-label": links.names.get(key) });
    target.addEventListener("click", () => choose(key));
    target.addEventListener("keydown", event => {
      if (event.key === "Escape" && chosen) { event.preventDefault(); choose(chosen); }
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      choose(key);
    });
    targets.set(key, target);
    layer.append(target);
  }
  svg.append(layer);

  const details = html("details", "live-data"), all = html("ul", "");
  details.append(html("summary", "", "Show links"), all);
  for (const edge of links.edges) all.append(html("li", "", links.say(edge)));
  const panel = html("div", "live-flow-panel");
  panel.append(readout, html("p", "live-flow-key muted", "Solid: arrows out. Dashed: arrows in."), details);
  figure.append(panel);
  figure.classList.add("live-flow");
  return true;
}
