// Native field diagram renderer (schema/native-formats.md §5 "field", §8.3).
// Host code: draws the magnets, plates, charges, wires, field lines with their
// arrowheads and plotting compasses of a `complete` field object at their
// printed places (the layout hint), as an SVG picture in the paper's page
// points. Nothing is corrected: a wrong pattern is drawn as it is printed.
// Poles, signs and names are the figure's own label blocks, composited over the
// picture as in Paper. The look comes from webui/native/paper.css (D6). No Live view yet.
import { singleRegion } from "../spatial.js";
import { sheetStyle } from "./flow-graph.js";
import { polyline, tint } from "./geometry.js";

export const line = l => Array.isArray(l) && l.length >= 2 && l.every(p => p?.length === 2 && p.every(Number.isFinite));
export const points = l => l.map(([x, y]) => `${x},${y}`).join(" ");
export const list = value => (Array.isArray(value) ? value : []);
export const round = one => one?.at?.length === 2 && one.at.every(Number.isFinite) && one.radius > 0;
const far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);

// The block's drawable field diagram, or null: complete, with a layout on the
// page of the block's single source region.
export function fieldObject(block) {
  const object = list(block?.native).find(item => item.format === "field");
  const layout = object?.value?.layout, region = singleRegion(block);
  if (object?.completeness !== "complete" || !layout || !region || !block.asset) return null;
  // layout.page is the page number; a region's page is its index.
  if (layout.page != null && region.page != null && layout.page - 1 !== region.page) return null;
  const drawn = (part, fits) => list(object.value[part]).every(({ key }) => fits(layout[part]?.[key]));
  return ["sources", "lines", "compasses"].some(part => list(object.value[part]).length) &&
    drawn("sources", one => round(one) || line(one?.points)) && ["lines", "leads"].every(part => drawn(part, one => line(one?.line))) &&
    drawn("compasses", one => round(one) && line(one.needle?.line)) ? object : null;
}

export const look = ({ width, dashed }) => (width < 0.8 && !dashed ? "fine" : width >= 1.25 ? "side heavy" : "side") + (dashed ? " dashed" : "");
const head = ({ points: l, open }) => (open ? polyline("side", l) : line(l) ? `<polygon class="tip" points="${points(l)}"/>` : "");
// A line stops inside a filled head at its end, so that the point stays sharp.
const trim = (l, heads) => {
  const end = own => {
    const tip = own[0], at = heads.find(h => !h.open && line(h.points) && h.points.some(p => far(p, tip) <= 0.8));
    if (!at) return own;
    const back = Math.max(...at.points.map(p => far(p, tip))) / 2, next = own.findIndex(p => far(p, tip) > back);
    if (next < 1) return own;
    const share = back / far(own[next], tip);
    return [[0, 1].map(k => tip[k] + (own[next][k] - tip[k]) * share), ...own.slice(next)];
  };
  return end(end(l).reverse()).reverse();
};
export const stroke = one => (line(one?.line) ? polyline(look(one), trim([...one.line], list(one.heads))) + list(one.heads).map(head).join("") : "");
// A magnet, plate, block, card, charge, wire or dot, filled as printed, and the
// lines inside it: where a magnet's halves meet, or the cross of a wire.
const body = one => {
  const paint = one.solid ? `class="tip"` : `class="${look(one)}"${one.colour ? ` style="fill:${tint(one.colour)}"` : one.cover ? ` style="fill:var(--paper-background)"` : ""}`;
  return (one.painted?.length ? list(one.painted).filter(p => line(p?.points)).map(p => `<polygon style="fill:${tint(p.colour)}" points="${points(p.points)}"/>`).join("") : "") + (round(one) ? `<circle ${paint} cx="${one.at[0]}" cy="${one.at[1]}" r="${one.radius}"/>` : line(one.points) ? `<${one.open ? "polyline" : "polygon"} ${paint} points="${points(one.points)}"/>` : "") +
    list(one.ink).map(l => polyline(look(one), l)).join("") + (one.spot > 0 && round(one) ? `<circle class="tip" cx="${one.at[0]}" cy="${one.at[1]}" r="${one.spot}"/>` : "");
};
const compass = one => (one.ring > 0 ? `<circle class="${look(one)}" cx="${one.at[0]}" cy="${one.at[1]}" r="${one.ring}"/>` : "") + body(one) + stroke(one.needle);

// SVG markup of the drawing (no text), viewBox = the region box.
export function fieldSvg(object, box) {
  const { layout } = object.value, [x0, y0, x1, y1] = box, all = part => Object.values(layout[part] ?? {});
  // A painted circle covers the lines that run under it.
  const over = one => Boolean(one.cover) || (round(one) && Boolean(one.colour));
  const lines = under => all("lines").filter(one => Boolean(one.under) === under).map(stroke);
  const hide = one => (line(one?.line) ? `<polyline class="hide" style="stroke-width:${Number(one.width) || 3}" points="${points(one.line)}"/>` : "");
  const clear = b => (Array.isArray(b) && b.length === 4 && b.every(Number.isFinite) ? `<rect class="clear" x="${b[0]}" y="${b[1] + 1}" width="${b[2] - b[0]}" height="${b[3] - b[1] - 2}"/>` : "");
  return `<svg xmlns="http://www.w3.org/2000/svg" class="native-field" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" ` +
    `width="${x1 - x0}" height="${y1 - y0}">${sheetStyle("native-field")}${[
      ...all("sources").filter(one => !over(one)).map(body), ...all("leads").map(stroke), ...lines(true), ...all("breaks").map(hide), ...lines(false), ...all("clear").map(clear), ...all("sources").filter(over).map(body),
      ...all("compasses").map(compass), ...all("guides").map(stroke)].join("")}</svg>`;
}

// The drawing as a URL for the figure compositor's picture.
export const fieldPicture = (object, box) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(fieldSvg(object, box));
