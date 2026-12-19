import { button, element } from "./ui.js";

// Lite picture editor: not a real SVG editor. A saved figure's SVG opens with its
// drawn parts clickable; the person says which parts form another picture (a
// split) and which don't belong at all. The result is a hint for the extractor,
// recorded like any other correction; the stored SVG is never changed.
const MARKS = "path, line, polyline, polygon, rect, circle, ellipse, text, image, use";
const COLOURS = ["#075ca8", "#c2410c", "#7135ac", "#0f766e", "#a16207"];

function parse(svgText) {
  const svg = new DOMParser().parseFromString(svgText, "image/svg+xml").documentElement;
  if (svg.nodeName.toLowerCase() !== "svg") throw new Error("This picture is not an SVG file.");
  // Our own extracted asset, but shown inline: drop anything active.
  for (const node of svg.querySelectorAll("script, foreignObject")) node.remove();
  for (const node of [svg, ...svg.querySelectorAll("*")])
    for (const attr of [...node.attributes]) if (/^on/i.test(attr.name)) node.removeAttribute(attr.name);
  return document.importNode(svg, true);
}
// A safe, inline copy of SVG text for previewing a person's edit.
export const svgPreview = svgText => parse(svgText);
// Splits path data at each move-to. Every piece starts with an absolute M at the
// point where it began, so relative commands inside it still land correctly.
function subpaths(d) {
  const tokens = d.match(/[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) ?? [];
  const sizes = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };
  const pieces = []; let x = 0, y = 0, sx = 0, sy = 0, i = 0, current = null, command = null;
  while (i < tokens.length) {
    if (/[a-z]/i.test(tokens[i])) command = tokens[i++];
    else if (!command) return [];
    const lower = command.toLowerCase(), relative = command !== command.toUpperCase(), n = sizes[lower];
    const args = tokens.slice(i, i + n).map(Number); i += n;
    if (args.length < n || args.some(v => !Number.isFinite(v))) return [];
    if (lower === "m") {
      x = (relative ? x : 0) + args[0]; y = (relative ? y : 0) + args[1]; sx = x; sy = y;
      pieces.push(current = ["M", x, y]);
      command = relative ? "l" : "L"; // Further pairs after a move-to are line-tos.
      continue;
    }
    if (!current) pieces.push(current = ["M", x, y]);
    current.push(command, ...args);
    if (lower === "z") { x = sx; y = sy; }
    else if (lower === "h") x = (relative ? x : 0) + args[0];
    else if (lower === "v") y = (relative ? y : 0) + args[0];
    else { x = (relative ? x : 0) + args[n - 2]; y = (relative ? y : 0) + args[n - 1]; }
    if (lower === "z") command = null;
  }
  return pieces.map(p => p.join(" "));
}
// Parts in document order: the index is how the report names them.
const marksOf = svg => [...svg.querySelectorAll(MARKS)].filter(node => !node.closest("defs, clipPath, mask, pattern, symbol"));
// A part's box in the picture's own (viewBox) units, through any group transforms.
function userBox(svg, node) {
  try {
    const b = node.getBBox(), t = svg.getScreenCTM().inverse().multiply(node.getScreenCTM());
    const pts = [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]]
      .map(([x, y]) => new DOMPoint(x, y).matrixTransform(t)); // SVGMatrix has no transformPoint.
    return [Math.min(...pts.map(p => p.x)), Math.min(...pts.map(p => p.y)), Math.max(...pts.map(p => p.x)), Math.max(...pts.map(p => p.y))];
  } catch { return null; }
}
// Picture units to page points, by mapping the viewBox onto the figure's box.
function toPage(svg, pageBox) {
  const v = (svg.getAttribute("viewBox") ?? "").split(/[\s,]+/).map(Number);
  const [vx, vy, vw, vh] = v.length === 4 && v.every(Number.isFinite) && v[2] && v[3] ? v :
    [0, 0, parseFloat(svg.getAttribute("width")) || 1, parseFloat(svg.getAttribute("height")) || 1];
  const [px0, py0, px1, py1] = pageBox, sx = (px1 - px0) / vw, sy = (py1 - py0) / vh;
  return ([a, b, c, d]) => [px0 + (a - vx) * sx, py0 + (b - vy) * sy, px0 + (c - vx) * sx, py0 + (d - vy) * sy].map(n => Math.round(n * 10) / 10);
}
const unite = boxes => boxes.length ? [Math.min(...boxes.map(b => b[0])), Math.min(...boxes.map(b => b[1])),
  Math.max(...boxes.map(b => b[2])), Math.max(...boxes.map(b => b[3]))] : null;

// Each drawn part of a picture on its own, for the exploded view: its index, its
// box on the page, and an image of just that part (other parts removed, so group
// transforms, styles and definitions still apply).
export async function svgParts(svgText, pageBox) {
  const svg = parse(svgText), holder = document.createElement("div");
  holder.style.cssText = "position:fixed;left:-10000px;top:0;width:800px;height:800px;visibility:hidden";
  svg.setAttribute("width", "800"); svg.setAttribute("height", "800");
  holder.append(svg); document.body.append(holder);
  try {
    const marks = marksOf(svg), page = toPage(svg, pageBox), source = new XMLSerializer().serializeToString(svg);
    const v = (svg.getAttribute("viewBox") ?? "").split(/[\s,]+/).map(Number);
    const frame = v.length === 4 && v.every(Number.isFinite) ? [v[0], v[1], v[0] + v[2], v[1] + v[3]] : null;
    const parts = [];
    // A path drawing several separate strokes (graph lines, grid ticks) comes
    // apart into each stroke; those are named "element.stroke", e.g. 12.3.
    const piece = (node, index, sub, d) => {
      const original = node.getAttribute("d");
      if (d != null) node.setAttribute("d", d);
      const own = userBox(svg, node);
      if (d != null) node.setAttribute("d", original);
      if (!own) return;
      // Nothing to see: spaces (no size) and marks wholly outside the picture's frame.
      if (own[2] - own[0] < .01 && own[3] - own[1] < .01) return;
      if (frame && (own[2] < frame[0] || own[0] > frame[2] || own[3] < frame[1] || own[1] > frame[3])) return;
      const pad = .6, box = [own[0] - pad, own[1] - pad, own[2] + pad, own[3] + pad];
      const alone = parse(source), others = marksOf(alone);
      others.forEach((other, i) => { if (i !== index) other.remove(); });
      if (d != null) others[index].setAttribute("d", d);
      alone.setAttribute("viewBox", [box[0], box[1], box[2] - box[0], box[3] - box[1]].join(" "));
      alone.setAttribute("width", String(box[2] - box[0])); alone.setAttribute("height", String(box[3] - box[1]));
      alone.setAttribute("preserveAspectRatio", "none");
      const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(alone)], { type: "image/svg+xml" }));
      parts.push({ index, sub, ref: sub == null ? String(index) : index + "." + sub, box: page(box), url,
        tag: node.nodeName.toLowerCase(), text: node.textContent?.trim() ?? "" });
    };
    const strokesOf = marks.map(node => { const s = node.nodeName.toLowerCase() === "path" ? subpaths(node.getAttribute("d") ?? "") : [];
      return s.length > 1 && s.length <= 400 ? s : []; });
    // Splitting into strokes only while the board stays usable.
    const split = strokesOf.reduce((n, s) => n + Math.max(1, s.length), 0) <= 300;
    marks.forEach((node, index) => {
      const strokes = split ? strokesOf[index] : [];
      if (strokes.length) strokes.forEach((d, sub) => piece(node, index, sub, d));
      else piece(node, index, null, null);
    });
    return parts;
  } finally { holder.remove(); }
}

export function svgLiteEditor({ title, svgText, pageBox, apply }) {
  const svg = parse(svgText);
  const marks = marksOf(svg);
  // 0 = stays in this picture, 1.. = another picture, -1 = doesn't belong.
  const assigned = new Map(marks.map(node => [node, 0]));
  let pictures = 1, brush = 1;

  const dialog = element("dialog", "", "debug-svg");
  const header = element("header", "", "panel-header");
  const heading = element("h2", "Picture parts · " + title);
  const stage = element("div", "", "debug-svg-stage");
  const note = element("small", "Click parts, or drag a box around several, to put them in the chosen picture.");
  note.setAttribute("role", "status");
  const brushes = element("div", "", "actions debug-svg-brushes");
  const legend = () => {
    brushes.replaceChildren(...Array.from({ length: pictures + 1 }, (_, i) => {
      const key = i < pictures ? i : -1;
      const choice = button(key === -1 ? "🗑 Doesn't belong" : key === 0 ? "Picture 1 (keep)" : "Picture " + (key + 1), () => { brush = key; legend(); });
      choice.setAttribute("aria-pressed", brush === key);
      if (key >= 0) choice.style.borderLeft = "4px solid " + COLOURS[key % COLOURS.length];
      return choice;
    }), button("+ Another picture", () => { brush = pictures++; legend(); }));
  };
  const paint = () => {
    for (const [node, key] of assigned) {
      node.classList.toggle("svg-removed", key === -1);
      node.style.setProperty("--svg-pick", key > 0 ? COLOURS[key % COLOURS.length] : "transparent");
      node.classList.toggle("svg-picked", key > 0);
    }
    const counts = [...assigned.values()].reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map());
    save.disabled = ![...assigned.values()].some(k => k !== 0);
    note.textContent = [...counts].sort((a, b) => a[0] - b[0]).map(([k, n]) =>
      (k === -1 ? "doesn't belong" : "picture " + (k + 1)) + ": " + n).join(" · ");
  };
  const set = nodes => { for (const node of nodes) assigned.set(node, assigned.get(node) === brush && brush !== 0 ? 0 : brush); paint(); };

  // Every part gets a generous invisible hit area, so hairlines can be clicked.
  stage.append(svg);
  svg.removeAttribute("width"); svg.removeAttribute("height");
  svg.classList.add("debug-svg-picture");
  for (const node of marks) {
    node.classList.add("svg-mark");
    node.addEventListener("click", e => { e.stopPropagation(); set([node]); });
  }
  // Drag across empty space to select every part whose middle falls inside.
  const band = element("div", "", "debug-svg-band");
  band.hidden = true; stage.append(band);
  let from = null;
  stage.addEventListener("pointerdown", e => {
    if (e.button !== 0 || marks.includes(e.target)) return;
    from = [e.clientX, e.clientY]; stage.setPointerCapture(e.pointerId); band.hidden = false;
  });
  stage.addEventListener("pointermove", e => {
    if (!from) return;
    const r = stage.getBoundingClientRect();
    Object.assign(band.style, { left: Math.min(from[0], e.clientX) - r.left + stage.scrollLeft + "px", top: Math.min(from[1], e.clientY) - r.top + stage.scrollTop + "px",
      width: Math.abs(e.clientX - from[0]) + "px", height: Math.abs(e.clientY - from[1]) + "px" });
  });
  stage.addEventListener("pointerup", e => {
    if (!from) return;
    const [x0, x1] = [from[0], e.clientX].sort((a, b) => a - b), [y0, y1] = [from[1], e.clientY].sort((a, b) => a - b);
    from = null; band.hidden = true;
    if (x1 - x0 < 4 && y1 - y0 < 4) return;
    set(marks.filter(node => { const b = node.getBoundingClientRect(), x = (b.left + b.right) / 2, y = (b.top + b.bottom) / 2;
      return x >= x0 && x <= x1 && y >= y0 && y <= y1; }));
  });

  // Page position of a set of parts: picture units mapped onto the figure's box.
  const onPage = nodes => { const box = unite(nodes.map(node => userBox(svg, node)).filter(Boolean)); return box && toPage(svg, pageBox)(box); };

  const save = button("Apply", () => {
    const group = key => marks.filter(node => assigned.get(node) === key);
    const result = { pictures: [], removed: null };
    for (let key = 0; key < pictures; key++) {
      const nodes = group(key);
      if (nodes.length) result.pictures.push({ picture: key + 1, elements: nodes.map(n => marks.indexOf(n)), box: onPage(nodes) });
    }
    const gone = group(-1);
    if (gone.length) result.removed = { elements: gone.map(n => marks.indexOf(n)), box: onPage(gone) };
    apply(result);
    dialog.close();
  });
  save.className = "primary";
  const clear = button("Clear", () => { for (const node of marks) assigned.set(node, 0); paint(); });
  const actions = element("div", "", "actions");
  actions.append(clear, button("Cancel", () => dialog.close()), save);
  header.append(heading, actions);
  const footer = element("footer", "", "debug-explode-footer");
  footer.append(note);
  dialog.append(header, brushes, stage, footer);
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  legend(); paint();
  dialog.showModal();
}
