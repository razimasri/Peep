// Native geometry renderer (schema/native-formats.md §5 "Geometry", §8.3).
// Host code: draws the sides, circles, arcs, rims, angles, marks and distances of a `complete`
// geometry object at their printed places (the layout hint), as an SVG picture
// in the paper's page points. Nothing is measured or put to scale. Names and
// sizes are the figure's own label blocks, composited over the picture as in
// Paper. The look comes from webui/native/paper.css (D6). No Live view yet.
import { singleRegion } from "../spatial.js";
import { sheetStyle } from "./flow-graph.js";

const line = l => Array.isArray(l) && l.length >= 2 && l.every(p => p?.length === 2 && p.every(Number.isFinite));
const points = l => l.map(([x, y]) => `${x},${y}`).join(" ");
const list = value => (Array.isArray(value) ? value : []);

// The block's drawable geometry figure, or null: complete, with a layout on the
// page of the block's single source region.
export function geometryObject(block) {
  const object = list(block?.native).find(item => item.format === "geometry");
  const layout = object?.value?.layout, region = singleRegion(block);
  if (object?.completeness !== "complete" || !layout || !region || !block.asset) return null;
  // layout.page is the page number; a region's page is its index.
  if (layout.page != null && region.page != null && layout.page - 1 !== region.page) return null;
  const lines = list(object.value.lines);
  const round = list(object.value.circles).every(({ key }) => layout.circles?.[key]?.centre?.every(Number.isFinite) && layout.circles[key].radius > 0) &&
    list(object.value.arcs).every(({ key }) => line([layout.arcs?.[key]?.from, layout.arcs?.[key]?.to]) && layout.arcs[key].radius > 0) &&
    list(object.value.rims).every(({ key }) => line([layout.rims?.[key]?.centre, layout.rims?.[key]?.radii]));
  const grid = object.value.grid;
  if (grid && !(grid.columns > 0 && grid.rows > 0 && layout.grid?.box?.length === 4)) return null;
  return round && (lines.length || layout.circles || layout.rims || layout.grid) && lines.every(({ key }) => line(layout.lines?.[key]?.line)) ? object : null;
}

export const polyline = (look, l, dots) => (line(l) ? `<polyline class="${look}"${dots > 0 ? ` style="stroke-dasharray:0 ${Number(dots)};stroke-linecap:round"` : ""} points="${points(l)}"/>` : "");
const tip = l => (line(l) ? `<polygon class="tip" points="${points(l)}"/>` : "");
// A line stops inside a filled head at its end, so that the point stays sharp.
export const sharpen = (l, heads) => {
  if (!line(l) || !list(heads).length) return l;
  const [a, b] = [l[0], l.at(-1)], length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const end = (at, to) => {
    const head = heads.find(h => line(h) && h.some(p => Math.hypot(p[0] - at[0], p[1] - at[1]) <= 0.8));
    const back = head ? Math.min(length / 2, Math.max(...head.map(p => Math.hypot(p[0] - at[0], p[1] - at[1]))) / 2) / length : 0;
    return [at[0] + (to[0] - at[0]) * back, at[1] + (to[1] - at[1]) * back];
  };
  return [end(a, b), end(b, a)];
};

// The pieces of a line that stops either side of the sizes printed over it,
// with a little room around each.
const ROOM = 1.75;
export const pieces = (l, breaks) => {
  const [a, b] = [l[0], l.at(-1)], length = Math.hypot(b[0] - a[0], b[1] - a[1]), from = p => Math.hypot(p[0] - a[0], p[1] - a[1]);
  const at = t => [0, 1].map(k => a[k] + (b[k] - a[k]) * t / length);
  const ends = [0, ...list(breaks).filter(line).flatMap(([p, q]) => [from(p) - ROOM, from(q) + ROOM]), length];
  return ends.flatMap((t, i) => (i % 2 || ends[i + 1] - t < 0.5 ? [] : [[at(t), at(ends[i + 1])]]));
};

// A solid's rim: the upper and lower half of a flat ellipse, or the left and
// right half of an upright one, each drawn whole, dashed or not at all.
const rim = ({ centre: [x, y], radii: [rx, ry], halves }, look) => {
  const [from, to] = ry > rx ? [[x, y - ry], [x, y + ry]] : [[x - rx, y], [x + rx, y]];
  return list(halves).map((half, i) => (half ? `<path class="${look(half)}" d="M${from} A${rx},${ry} 0 0 ${(ry > rx) === Boolean(i) ? 1 : 0} ${to}"/>` : "")).join("");
};

// How much ink a grey (#rrggbb) is, as an opacity; null for none given.
export const paleness = grey => (/^#[0-9a-f]{6}$/i.test(grey) ? Math.round((1 - parseInt(grey.slice(1, 3), 16) / 255) * 100) / 100 : null);

export const tint = colour => (/^#[0-9a-f]{6}$/i.test(colour) ? colour : "#ccc");

// The square grid under a figure: its painted squares, then its lines.
const squares = ({ columns, rows, shaded, dots }, { box: [x0, y0, x1, y1], width, dash, colour, radius }) => {
  const [w, h] = [(x1 - x0) / columns, (y1 - y0) / rows], count = n => Array.from({ length: n + 1 }, (_, i) => i);
  if (dots) return count(columns).flatMap(i => count(rows).map(j => `<circle class="${width ? "fine" : "dot"}" cx="${x0 + i * w}" cy="${y0 + j * h}" r="${Number(radius) || 1.5}" style="fill:${tint(colour)}"/>`)).join("");
  return list(shaded).map(([x, y]) => `<rect class="painted" x="${x0 + (x - 1) * w}" y="${y1 - y * h}" width="${w}" height="${h}" style="fill:${tint(colour)}"/>`).join("") +
    `<path class="${width < 0.4 ? "hair" : width < 0.8 ? "fine" : "side"}"${dash ? ` style="stroke-dasharray:${dash.map(Number).join(" ")}"` : ""} d="${count(columns).map(i => `M${x0 + i * w},${y0}V${y1}`).join("")}${count(rows).map(i => `M${x0},${y0 + i * h}H${x1}`).join("")}"/>`;
};

// SVG markup of the drawing (no text), viewBox = the region box.
export function geometrySvg(object, box) {
  const { lines, layout } = object.value, [x0, y0, x1, y1] = box, all = part => Object.values(layout[part] ?? {});
  const look = ({ width, dashed }) => (width < 0.8 && !dashed ? "fine" : "side") + (dashed ? " dashed" : "");
  const behind = new Set(list(layout.covers).flatMap(({ hides }) => list(hides)));
  const edge = ({ key }) => [...pieces(sharpen(layout.lines[key].line, layout.lines[key].heads), layout.lines[key].breaks).map(l => polyline(look(layout.lines[key]), l, layout.lines[key].dots)), ...list(layout.lines[key].heads).map(tip)];
  return `<svg xmlns="http://www.w3.org/2000/svg" class="native-geometry" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" ` +
    `width="${x1 - x0}" height="${y1 - y0}">${sheetStyle("native-geometry")}${[
      ...(object.value.grid ? [squares(object.value.grid, layout.grid)] : []),
      ...Object.entries(layout.shaded ?? {}).filter(([, l]) => line(l)).map(([key, l]) => `<polygon class="shade" points="${points(l)}"${layout.fills?.[key] ? ` style="fill:${tint(layout.fills[key])};fill-opacity:1"` : ""}/>`),
      ...all("circles").map(one => `<ellipse class="${look(one)}" cx="${one.centre[0]}" cy="${one.centre[1]}" rx="${one.radii?.[0] ?? one.radius}" ry="${one.radii?.[1] ?? one.radius}"/>`),
      ...all("rims").map(one => rim(one, look)),
      ...all("arcs").map(one => `<path class="${look(one)}" d="M${one.from} A${one.radius},${one.radius} 0 ${one.large ? 1 : 0} ${one.clockwise ? 1 : 0} ${one.to}"/>`),
      // What stands behind a solid, the solid's paper, then the rest.
      ...lines.filter(({ key }) => behind.has(key)).flatMap(edge),
      ...list(layout.covers).filter(({ points: l }) => line(l)).map(({ points: l }) => `<polygon class="paper" points="${points(l)}"/>`),
      ...lines.filter(({ key }) => !behind.has(key)).flatMap(edge),
      ...all("angles").flatMap(drawn => list(drawn).map(l => polyline("fine", l))),
      ...all("distances").flatMap(({ lines: own, heads, breaks, guides }) => [...list(own).flatMap((l, i) => (l.length === 2 ? pieces(sharpen(l, heads), i ? [] : breaks) : [l])).map(l => polyline("fine", l)), ...list(guides).map(one => polyline(one.dashed ? "fine dashed" : "fine", one.line)), ...list(heads).map(tip)]),
      ...all("marks").flatMap(drawn => list(drawn).map(({ line: l, filled }) => (filled ? tip(l) : polyline("side", l)))),
      ...all("points").filter(p => p?.dot && p.at?.every(Number.isFinite)).map(({ at }) => `<circle class="tip" cx="${at[0]}" cy="${at[1]}" r="1.7"/>`)].join("")}</svg>`;
}

// The drawing as a URL for the figure compositor's picture.
export const geometryPicture = (object, box) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(geometrySvg(object, box));
