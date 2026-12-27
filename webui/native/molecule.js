// Native displayed formula renderer (schema/native-formats.md §5 "Molecular
// structures", §8.3). Host code: draws the bonds and repeat-unit brackets of a
// `complete` molecule object at their printed places (the layout hint), as an
// SVG picture in the paper's page points. Element letters, groups and names are
// the figure's own label blocks, composited over the picture as in Paper; a
// bond typed in a label ("C=C") stays in it, unless its lines were drawn. The look comes from
// webui/native/paper.css (D6). A chemical equation of such structures (`reaction`)
// is drawn the same way; its signs are labels too, unless its arrow was drawn.
import { singleRegion } from "../spatial.js";
import { sheetStyle } from "./flow-graph.js";

const line = l => Array.isArray(l) && l.length >= 2 && l.every(p => p?.length === 2 && p.every(Number.isFinite));
const points = l => l.map(([x, y]) => `${x},${y}`).join(" ");

// The block's drawable structure, or null: complete, with a layout on the page
// of the block's single source region.
export function moleculeObject(block) {
  const object = (block?.native ?? []).find(item => item.format === "molecule" || item.format === "reaction");
  const layout = object?.value?.layout, region = singleRegion(block);
  if (object?.completeness !== "complete" || !layout || !region || !block.asset) return null;
  // layout.page is the page number; a region's page is its index.
  if (layout.page != null && region.page != null && layout.page - 1 !== region.page) return null;
  const { bonds = [] } = object.value;
  return bonds.length && bonds.every(({ key }) => layout.bonds?.[key]?.every(line)) ? object : null;
}

// A double or triple bond drawn as lines beside a letter was read as a sign of
// its label ("= N"), whose span keeps the lines' own box, flat and longer than
// a typed sign. compose(block, blocks) draws the figure from a block and its
// blocks and returns its svg: the sign leaves its label, which keeps the place
// of its letters, and is drawn as the printed lines.
export function withDrawnBonds(block, blocks, compose) {
  const changed = new Map(), lines = [], components = (block.components ?? []).map(component => {
    let label = blocks.get(component.block_id);
    // A group's formula ("CH₂OH") is set in the letters of the others, not as maths.
    if (component.kind === "label" && label?.printed && label.runs?.length === 1 && /^\\ce\{[A-Za-z0-9()]+\}$/.test(label.runs[0].latex ?? "")) {
      label = { ...label, runs: [{ text: label.printed }], spatial_runs: undefined, math_spans: undefined };
      changed.set(component.block_id, label);
    }
    const spans = label?.source_spans ?? [], box = component.region?.box, runs = label?.runs ?? [];
    const drawn = spans.filter(({ text, bbox: b }) => /^[=≡]$/.test(text?.trim() ?? "") && b?.length === 4 && b[3] - b[1] <= 5 && b[2] - b[0] >= 9);
    const rest = spans.filter(span => !drawn.includes(span) && /\S/.test(span.text ?? "") && span.bbox?.length === 4);
    if (component.kind !== "label" || !drawn.length || !rest.length || !box || runs.some(run => run.text == null)) return component;
    for (const { text, bbox: [x0, y0, x1, y1] } of drawn) for (const y of text.trim() === "≡" ? [y0, (y0 + y1) / 2, y1] : [y0, y1]) lines.push([x0, x1, y]);
    changed.set(component.block_id, { ...label, runs: [{ text: runs.map(run => run.text).join("").replace(/\s*[=≡]\s*/g, "") }], spatial_runs: undefined, source_spans: rest });
    return { ...component, region: { ...component.region, box: [Math.min(...rest.map(s => s.bbox[0])), box[1], Math.max(...rest.map(s => s.bbox[2])), box[3]] } };
  });
  const svg = compose(changed.size ? { ...block, components } : block, changed.size ? new Map([...blocks, ...changed]) : blocks);
  const art = lines.length && svg?.querySelector("image"), region = block.regions?.[0]?.box;
  if (!art || !region) return svg;
  const dx = Number(art.getAttribute("x")) - region[0], dy = Number(art.getAttribute("y")) - region[1];
  for (const [x0, x1, y] of lines) {
    const bond = document.createElementNS("http://www.w3.org/2000/svg", "line");
    for (const [key, value] of Object.entries({ class: "drawn-bond", x1: x0 + dx, x2: x1 + dx, y1: y + dy, y2: y + dy, stroke: "currentColor", style: "stroke-width:calc(var(--paper-line-width) * var(--paper-stroke-scale))" })) bond.setAttribute(key, value);
    art.after(bond);
  }
  return svg;
}

// SVG markup of the drawing (no text), viewBox = the region box.
export function moleculeSvg(object, box) {
  const { bonds, layout } = object.value, [x0, y0, x1, y1] = box;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="native-molecule" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" ` +
    `width="${x1 - x0}" height="${y1 - y0}">${sheetStyle("native-molecule")}${[
      ...(layout.rules ?? []).filter(line).map(l => `<polyline class="rule" points="${points(l)}"/>`),
      ...bonds.flatMap(({ key }) => layout.bonds[key].map(l => `<polyline class="bond" points="${points(l)}"/>`)),
      ...(line(layout.arrow?.line) && line(layout.arrow.head) ? [`<polyline class="bond" points="${points(layout.arrow.line)}"/><polygon class="tip" points="${points(layout.arrow.head)}"/>`] : []),
      ...(layout.brackets ?? []).filter(line).map(l => `<polyline class="bracket" points="${points(l)}"/>`)].join("")}</svg>`;
}

// The drawing as a URL for the figure compositor's picture.
export const moleculePicture = (object, box) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(moleculeSvg(object, box));
