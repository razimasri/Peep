// Native chart renderer (schema/native-formats.md §5 chart, §8.3). Host code: it
// draws a `chart` native object (axes, ticks, gridlines, tick labels, captions
// plotted series, bars, a key and point labels) as SVG in the paper's own page
// points, from its object alone. A drawable chart (drawableChart: `complete`,
// or a sketch whose lines were all read) is fully read. Any other `partial`
// one has marks that were not read: it is drawn with only its read parts
// (D10), and the host warns that marks are missing; nothing unread is drawn.
// The checking overlay (`overlay: true`, for the debugger) also lays the
// figure's picture underneath, clipped to the plot area and aligned in the
// same points, with the read series over it so a misplaced mark shows. Presentation comes from the paper style sheet
// (webui/native/paper.css, D6): elements carry semantic classes and the values
// the paper measures (printed widths and paints) as custom properties
// (--printed-width, --printed-fill); colours, opacities, dashes, fonts and
// fallback widths are the sheet's. Link paper.css wherever this renders.
import { paleness } from "./geometry.js";
import { singleRegion, textTurn } from "../spatial.js";
import { mathElement } from "../math.js";
import { renderPyramid } from "./pyramid.js";

const NS = "http://www.w3.org/2000/svg";
// Layout geometry in page points: room around the plot for tick labels and
// captions, text size, tick length and arrowhead size. Text size and tick
// length are the sheet's (--paper-font-size, --paper-tick-length, read when a
// chart is drawn) so a sheet with larger text also makes room for it; these
// are the fallbacks. The margins for labels grow with the text.
const GEOMETRY = { margin: { left: 42, right: 14, top: 8, bottom: 36 }, font: 9, tick: 3, arrow: [9, 3.3] };
let FONT = GEOMETRY.font, TICK = GEOMETRY.tick, MARGIN = GEOMETRY.margin;
function sheetNumber(name, fallback) {
  if (typeof document === "undefined" || typeof getComputedStyle !== "function") return fallback;
  const value = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
  return value > 0 ? value : fallback;
}
function readGeometry() {
  FONT = sheetNumber("--paper-font-size", GEOMETRY.font);
  TICK = sheetNumber("--paper-tick-length", GEOMETRY.tick);
  const k = FONT / GEOMETRY.font, m = GEOMETRY.margin;
  MARGIN = { left: m.left * k, right: m.right, top: m.top * k, bottom: m.bottom * k };
}
// A printed width or paint for the sheet to use (absent: the sheet's fallback).
// No line is printed over 6 pt wide: older readings kept some in other units.
const lineWidth = width => (width > 0 && width <= 6 ? `--printed-width:${width}px` : "");
const printedWidth = width => (lineWidth(width) ? { style: lineWidth(width) } : {});
const finite = list => Array.isArray(list) && list.every(Number.isFinite);
const point = p => Array.isArray(p) && p.length === 2 && finite(p);

// The block's renderable chart object, or null: it needs a layout with a plot
// box and both axes (one for a number line), and a single source region on the
// layout's page.
export function chartObject(block) {
  return renderable(block, (block?.native ?? []).find(item => item.format === "chart"));
}
// Every chart of the block, in order (a figure printing two graphs has one
// for each), or [] when any of them is not renderable.
export function chartObjects(block) {
  const objects = (block?.native ?? []).filter(item => item.format === "chart");
  return objects.every(object => renderable(block, object)) ? objects : [];
}
function renderable(block, object) {
  const layout = object?.value?.layout, region = singleRegion(block);
  if (!layout || !region || !block.asset || layout.plot?.length !== 4 || !finite(layout.plot)) return null;
  if (layout.page != null && region.page != null && layout.page - 1 !== region.page) return null; // layout.page is 1-based, region.page 0-based
  const [x0, y0, x1, y1] = layout.plot;
  if (!(x1 > x0 && y1 > y0)) return null;
  const axes = object.value.axes ?? [];
  for (const orientation of object.value.kind === "number_line" ? ["x"] : ["x", "y"]) {
    const axis = axes.find(a => a.orientation === orientation);
    const line = layout.axes?.[axis?.key]?.line;
    if (!axis || !Array.isArray(line) || line.length !== 2 || !line.every(point)) return null;
  }
  return object;
}

// Where each axis title and each line's own name was printed, from the figure's own labels: the label
// blocks the chart links as an axis's caption (role axis_caption), less the
// letter past an axis end (a single letter is never a title), or as a
// series' name (series_label). Returns
// { [axis or series key]: { box, lines, size, rotated } } in page points: the labels'
// union, each printed line's left and right ends (from the spans' lines, or
// a label's box), the printed text size, and the quarter turn of the text
// (-90 reading upwards, 90 downwards, else false).
// blocks: the question's blocks by id; object: the chart, when the block
// has several (else its first).
export function chartTitles(block, blocks, object = chartObject(block)) {
  const found = {};
  const regions = new Map((block?.components ?? []).map(c => [c.block_id, c.region?.box]));
  for (const link of object?.links ?? []) {
    const box = regions.get(link.block_id), label = blocks?.get?.(link.block_id);
    if (!["axis_caption", "series_label", "mark_label", "annotation"].includes(link.role) || !finite(box) || box.length !== 4) continue;
    if (link.role === "axis_caption" && /^\p{L}$/u.test(String(label?.printed ?? "").trim())) continue;
    const place = found[link.element_key] ??= { ids: new Set(), box: [...box], lines: [], spans: [], rows: [] };
    if (place.ids.has(link.block_id)) continue;
    place.ids.add(link.block_id);
    place.box = [Math.min(place.box[0], box[0]), Math.min(place.box[1], box[1]), Math.max(place.box[2], box[2]), Math.max(place.box[3], box[3])];
    const spans = (label?.source_spans ?? []).filter(span => /\S/.test(span.text ?? ""));
    const rows = new Map();
    for (const span of spans) {
      if (!finite(span.bbox) || span.bbox.length !== 4) continue;
      const row = rows.get(span.line_id) ?? [Infinity, -Infinity];
      rows.set(span.line_id, [Math.min(row[0], span.bbox[0]), Math.max(row[1], span.bbox[2])]);
    }
    for (const id of rows.keys()) {
      const own = spans.filter(span => span.line_id === id), at = k => own.map(span => span.bbox[k]);
      const size = Math.max(...own.map(span => span.size ?? 0)), middle = span => (span.bbox[1] + span.bbox[3]) / 2, full = own.filter(span => span.size > 0.85 * size);
      // Smaller letters set lower are a subscript ("S" with a low "X").
      const low = own.map(span => span.size <= 0.85 * size && full.every(other => middle(span) > middle(other) + 0.5));
      place.rows.push({ text: own.map(span => span.text).join("").replace(/\s+/g, " ").trim(),
        ...(low.some(Boolean) ? { parts: own.map((span, i) => ({ text: span.text.trim(), low: low[i] })) } : {}),
        box: [Math.min(...at(0)), Math.min(...at(1)), Math.max(...at(2)), Math.max(...at(3))] });
    }
    place.lines.push(...(rows.size ? rows.values() : [[box[0], box[2]]]));
    place.spans.push(...spans);
    // A formula with a root or a fraction needs setting: "√4x+1" as plain
    // text would not say how far the root reaches; nor would a power as "1.5x"; a function's
    // name ("g(x)", "y = 2x") is set the same way.
    if (label?.runs?.length === 1 && /\\(sqrt|frac)|^(?:\d?y\s*=|\w\s*\(\w\)\s*(?:=|$))/.test(label.runs[0].latex ?? "")) place.latex = label.runs[0].latex;
  }
  return Object.fromEntries(Object.entries(found).map(([key, { ids, box, lines, spans, rows, latex }]) => {
    // One label may hold the names of several lines; each has its own place.
    const own = object?.value?.layout?.series?.[key]?.label;
    if (finite(own) && own.length === 4) [box, lines] = [own, [[own[0], own[2]]]];
    const sizes = spans.map(span => span.size).filter(size => size > 0), turn = textTurn(spans);
    // An equation set in two pieces ("y =" and "f(x)") is one row.
    for (let i = rows.length - 1; i > 0; i--) {
      const [{ text, box: a, parts }, { text: next, box: b, parts: more }] = [rows[i - 1], rows[i]], high = a[3] - a[1];
      if (/=$/.test(text) && !parts && !more && b[0] >= a[2] - 1 && b[0] - a[2] <= 0.6 * high && Math.abs(a[1] + a[3] - b[1] - b[3]) <= high / 2)
        rows.splice(i - 1, 2, { text: text + " " + next, box: [a[0], Math.min(a[1], b[1]), b[2], Math.max(a[3], b[3])] });
    }
    return [key, { box, lines, rows, ...(latex && ids.size === 1 && !finite(own) ? { latex } : {}), size: sizes.length ? Math.max(...sizes) : null, rotated: Math.abs(Math.abs(turn) - 90) < 3 && Math.sign(turn) * 90 }];
  }));
}

// Whether the chart is fully read, so Native draws it without a warning
// (schema/native-formats.md §8.3, D10): a `complete` chart, or a sketch graph
// (unscaled axes) whose plotted lines were all read. Since mcq_chart 8 such a
// sketch is stored `complete`; runs from mcq_chart 7 stored every sketch
// `partial`, so for those a sketch is drawable when it has nothing
// unrepresented, no label it could not place, and only lines and curves with
// points in axis fractions.
export function drawableChart(object) {
  if (object?.completeness === "complete") return true;
  const value = object?.value, series = value?.series ?? [];
  return value?.kind === "sketch" && !value.unrepresented?.length && series.length > 0 &&
    !(object.links ?? []).some(link => link.role === "label") &&
    series.every(s => ["line", "curve"].includes(s.kind) && s.coordinates === "axis_fraction" &&
      Array.isArray(s.points) && s.points.length > 1 && s.points.every(point));
}

// A partial chart with no plotted mark read (no point, no bar) would show
// bare axes, alike for every option of a "which graph" question: Native keeps
// its picture instead.
export const readSomething = object => (object.value?.series ?? []).some(series => series.points?.length || series.bars?.length);

function svgElement(name, attributes = {}, parent) {
  const node = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  parent?.append(node);
  return node;
}

// Positions a + k*step inside [lo, hi], aligned to the first tick when known.
function steps(anchor, step, lo, hi) {
  if (!(step > 0.5)) return [];
  // An outermost line a little off its place by rounding is still drawn.
  const slack = Math.min(0.8, step / 5), out = [], first = Math.ceil((lo - anchor - slack) / step);
  for (let k = first; anchor + k * step <= hi + slack; k++) out.push(anchor + k * step);
  return out;
}

// Page position of a data value along an axis, from its printed ticks.
function placer(axis, positions) {
  const ticks = (axis.ticks ?? []).map((tick, i) => [positions?.[i], tick.value])
    .filter(([pos, value]) => Number.isFinite(pos) && Number.isFinite(value));
  if (ticks.length < 2) return null;
  const [[p0, v0], [p1, v1]] = [ticks[0], ticks.at(-1)];
  if (axis.scale === "log")
    return v0 > 0 && v1 > 0 ? v => v > 0 ? p0 + (Math.log10(v) - Math.log10(v0)) * (p1 - p0) / (Math.log10(v1) - Math.log10(v0)) : NaN : null;
  return v1 !== v0 ? v => p0 + (v - v0) * (p1 - p0) / (v1 - v0) : null;
}

// Page position of a category position (0 at the first category's printed
// centre, 1 at the next; straight between neighbours, extrapolated by the end
// step), for lines over a categorical axis.
function categoryPlacer(positions) {
  const n = positions?.length ?? 0;
  if (n < 2 || !finite(positions)) return null;
  return v => {
    const i = Math.max(0, Math.min(n - 2, Math.floor(v)));
    return positions[i] + (v - i) * (positions[i + 1] - positions[i]);
  };
}

// Bars are opaque in their printed paint (#rrggbb), an unpainted bar in the
// sheet's paper colour, so gridlines stop at a bar as on the paper; outlined
// only when printed so.
// A bar's printed pattern as an SVG one, under an id of its own: lines at their
// turn and spacing, or marks in their cell.
let patternCount = 0;
function patternPaint(svg, pattern) {
  const id = "bar-pattern-" + ++patternCount, ink = { stroke: "var(--paper-ink)", "stroke-width": Math.max(0.3, Number(pattern.width) || 0.3), fill: "none" };
  const [first, second] = pattern.lines ?? [], own = first ? [first.step, second?.step ?? first.step] : pattern.cell;
  if (!finite(own) || own.length !== 2 || !own.every(v => v > 0.5) || !finite(pattern.at ?? first.at)) return null;
  const [x, y] = pattern.at ?? first.at, tile = svgElement("pattern", { id, patternUnits: "userSpaceOnUse", x: 0, y: 0, width: second ? second.step : own[0], height: own[first ? 0 : 1],
    patternTransform: `translate(${x} ${y})${first ? ` rotate(${first.turn})` : ""}` }, svg);
  // Dashed lines repeat along themselves, every second one half a dash on where staggered.
  const dash = first && !second && finite(first.dash) && first.dash.length === 2 && first.dash[0] + first.dash[1] > 0.5 ? first.dash : null;
  const [w, h] = [dash ? dash[0] + dash[1] : second ? second.step : own[0], own[first ? 0 : 1] * (dash && first.stagger ? 2 : 1)];
  if (dash) for (const [name, size] of [["width", w], ["height", h]]) tile.setAttribute(name, size);
  svgElement("rect", { x: 0, y: 0, width: w, height: h, style: "fill:var(--paper-background);stroke:none" }, tile);
  // A line in the middle of its cell is not cut by the cell's edge.
  if (dash) {
    svgElement("line", { x1: 0, y1: first.step / 2, x2: dash[0], y2: first.step / 2, ...ink }, tile);
    if (first.stagger) for (const x of [-w / 2, w / 2]) svgElement("line", { x1: x, y1: 1.5 * first.step, x2: x + dash[0], y2: 1.5 * first.step, ...ink }, tile);
  } else if (first) svgElement("line", { x1: 0, y1: h / 2, x2: w, y2: h / 2, ...ink }, tile);
  if (second) svgElement("line", { x1: w / 2, y1: 0, x2: w / 2, y2: h, ...ink }, tile);
  for (const [a, b] of pattern.dots ?? []) for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h])
    if (Math.abs(a + dx - w / 2) < w && Math.abs(b + dy - h / 2) < h) if (pattern.mark === "cross") {
      const [x, y, r] = [a + dx, b + dy, pattern.size / 2];
      for (const lean of [-1, 1]) svgElement("line", { x1: x - r, y1: y - lean * r, x2: x + r, y2: y + lean * r, ...ink }, tile);
    } else svgElement("circle", { cx: a + dx, cy: b + dy, r: pattern.size / 2, style: "fill:var(--paper-ink);stroke:none" }, tile);
  return `url(#${id})`;
}
const patterned = (svg, style) => { const paint = style?.pattern && patternPaint(svg, style.pattern); return paint ? { ...style, paint } : style; };

function barAttributes(style) {
  if (style.paint) return { style: [lineWidth(style.width), `fill:${style.paint}`].filter(Boolean).join(";") };
  const fill = /^#[0-9a-f]{6}$/i.test(style.fill ?? "") ? `--printed-fill:${style.fill}` : "";
  return { style: [lineWidth(style.width), fill].filter(Boolean).join(";") };
}

// A box plot, lying along the x axis or `upright` over its name: the box, the median, the whiskers and their end strokes.
function drawBox(group, series, style, place, upright = false) {
  const at = ["min", "q1", "median", "q3", "max"].map(key => place(series[key])), box = style.box, cap = (style.cap_pt ?? 0) / 2;
  if (!at.every(Number.isFinite) || !finite(box) || box.length !== 4) return false;
  const [lo, hi] = upright ? [box[0], box[2]] : [box[1], box[3]], middle = (lo + hi) / 2;
  const stroke = (p0, q0, p1, q1) => svgElement("line", upright ? { x1: q0, y1: p0, x2: q1, y2: p1 } : { x1: p0, y1: q0, x2: p1, y2: q1 }, group);
  for (const p of at.slice(1, 4)) stroke(p, lo, p, hi);
  for (const q of [lo, hi]) stroke(at[1], q, at[3], q);
  stroke(at[0], middle, at[1], middle);
  stroke(at[3], middle, at[4], middle);
  if (cap) for (const p of [at[0], at[4]]) stroke(p, middle - cap, p, middle + cap);
  return true;
}

// Bars: a bar chart's stand across the category axis where printed and reach
// their value along the other; a histogram's run from one class boundary to
// the next. Outlines at their printed width, fills as printed. Returns the
// rectangles of bars the gridlines show across.
function drawBars(svg, value, layout, xAxis, yAxis) {
  const lying = (value.series ?? []).some((series) => series.kind === "bars" && series.category_axis === yAxis.key);
  const flat = lying || yAxis.scale === "categorical", numeric = flat ? xAxis : yAxis;
  // A sketch's bars are axis fractions.
  const fractions = value.kind === "sketch" && placers(value);
  const left = fractions ? fractions[1] : placer(numeric, layout.axes[numeric.key]?.ticks);
  // Bars of a second y axis stand on its scale.
  const alongOf = series => { const own = series.axis && value.axes.find(a => a.key === series.axis); return (own && placer(own, layout.axes[own.key]?.ticks)) || left; };
  const across = fractions ? fractions[0] : lying && yAxis.scale === "linear" ? placer(yAxis, layout.axes[yAxis.key]?.ticks) : xAxis.scale === "linear" && !flat ? placer(xAxis, layout.axes[xAxis.key]?.ticks) : null;
  const base = flat ? layout.axes[yAxis.key].line[0][0] : layout.axes[xAxis.key].line[0][1];
  const filled = [], errorBars = [];
  if (!left) return filled;
  for (const series of value.series ?? []) {
    if (series.kind !== "bars") continue;
    const style = layout.series?.[series.key] ?? {}, along = alongOf(series);
    const group = svgElement("g", { class: "bar", ...barAttributes(patterned(svg, style)) }, svg);
    (series.bars ?? []).forEach((bar, i) => {
      const histogram = "height" in bar;
      const span = histogram ? [across?.(bar.from), across?.(bar.to)] : style.bars?.[i];
      const ends = [bar.from != null && !histogram ? along(bar.from) : base, along(histogram ? bar.height : bar.value)];
      if (!finite(span) || span.length !== 2 || !finite(ends)) return;
      const [c0, c1] = [Math.min(...span), Math.max(...span)], [a0, a1] = [Math.min(...ends), Math.max(...ends)];
      const rect = flat ? { x: a0, y: c0, width: a1 - a0, height: c1 - c0 } : { x: c0, y: a0, width: c1 - c0, height: a1 - a0 };
      svgElement("rect", rect, group);
      if (style.fill ? layout.grid?.over_bars : style.grid_through) filled.push(rect);
    });
    // Error bars centred on each bar's top (or a horizontal bar's end), over the bars.
    errorBars.push([series, style, (series.bars ?? []).map((bar, i) => {
      const span = style.bars?.[i], top = "value" in bar ? along(bar.value) : NaN;
      const middle = finite(span) && span.length === 2 ? (span[0] + span[1]) / 2 : NaN;
      return Number.isFinite(middle) && Number.isFinite(top) ? (flat ? [top, middle] : [middle, top]) : null;
    })]);
  }
  for (const [series, style, at] of errorBars) drawErrorBars(svg, series, style, at, alongOf(series), 6, flat);
  return filled;
}

// Gridlines at the recorded spacing and widths, anchored at the first tick
// (heavy lines at `major_at` when the paper sets them off the ticks, those of a
// middle weight at `medium_at`), dashed
// where printed so.
function drawGrid(parent, layout, xTicks, yTicks) {
  const grid = layout.grid ?? {}, widths = grid.widths ?? {};
  // `extent` is the grid's own box where the axes run on past it.
  const [x0, y0, x1, y1] = finite(grid.extent) && grid.extent.length === 4 ? grid.extent : layout.plot;
  for (const kind of ["minor", "medium", "major"]) {
    const [dx, dy] = grid[kind + "_pt"] ?? [];
    const [ax, ay] = point(grid[kind + "_at"]) ? grid[kind + "_at"] : [xTicks[0] ?? x0, yTicks[0] ?? y1];
    const lines = svgElement("g", { class: "gridline-" + kind + (grid.dashed?.[kind] ? " dashed" : ""), ...printedWidth(widths[kind]) }, parent);
    if (paleness(grid.tones?.[kind])) lines.style.opacity = paleness(grid.tones[kind]);
    if (grid.dashed?.[kind] && finite(grid.dash?.[kind])) lines.style.strokeDasharray = grid.dash[kind].join(" ");
    // Dashes of no length to speak of are round dots.
    if (grid.dashed?.[kind] && grid.dash?.[kind]?.some((d, i) => i % 2 === 0 && d <= 0.25 * (widths[kind] || 1))) lines.style.strokeLinecap = "round";
    for (const x of steps(ax, dx, x0, x1)) svgElement("line", { x1: x, y1: y0, x2: x, y2: y1 }, lines);
    for (const y of steps(ay, dy, y0, y1)) svgElement("line", { x1: x0, y1: y, x2: x1, y2: y }, lines);
    // An uneven grid's lines as printed (`lines`), each in the class of its weight.
    const near = width => ["minor", "medium", "major"].filter(one => widths[one] !== undefined).reduce((a, b) => (Math.abs(widths[b] - width) < Math.abs(widths[a] - width) ? b : a));
    for (const way of ["x", "y"]) for (const line of grid.lines?.[way] ?? []) {
      const [at, lo, hi, width] = line;
      if (finite(line) && near(width) === kind) svgElement("line", way === "x" ? { x1: at, y1: lo, x2: at, y2: hi } : { x1: lo, y1: at, x2: hi, y2: at }, lines);
    }
  }
}

// Point labels (chart annotations): each printed label at its printed place,
// with its leader from beside the label to the point.
function drawAnnotations(svg, value, layout, labels, titles) {
  for (const note of value.annotations ?? []) {
    const lay = layout.annotations?.[note.key], box = lay?.label;
    if (!finite(box) || box.length !== 4 || !note.label_ref) continue;
    const group = svgElement("g", { class: "annotation" }, svg);
    if (Array.isArray(lay.leader) && lay.leader.length === 2 && lay.leader.every(point))
      svgElement("line", { class: "leader",
        x1: lay.leader[0][0], y1: lay.leader[0][1], x2: lay.leader[1][0], y2: lay.leader[1][1] }, group);
    if (lay.tick?.length === 2 && lay.tick.every(point)) svgElement("line", { class: "tick",
      x1: lay.tick[0][0], y1: lay.tick[0][1], x2: lay.tick[1][0], y2: lay.tick[1][1] }, group);
    // A fraction set over two lines is drawn so ("1/6π").
    const stacked = (titles[note.key]?.rows?.length ?? 0) > 1 && /^([-–−]?)\s?(\d+)\/(\d+)\s?(\p{L}?)$/u.exec(note.label_ref);
    if (stacked) drawFraction(labels, box, stacked);
    else drawName(labels, lay.lines, box, note.label_ref, null, partsOf(titles[note.key], note.label_ref));
  }
}
function drawFraction(labels, box, [, sign, top, bottom, after]) {
  const wide = 0.58 * FONT, y = (box[1] + box[3]) / 2, bar = Math.max(top.length, bottom.length) * wide * 0.85 + 2;
  const from = (box[0] + box[2]) / 2 - (bar + (sign ? wide + 1 : 0) + (after ? wide + 1 : 0)) / 2 + (sign ? wide + 1 : 0), group = svgElement("g", { class: "fraction" }, labels);
  const put = (text, x, at, small) => { if (text) svgElement("text", { class: "annotation-label", x, y: at, "text-anchor": "middle", ...(small ? { style: `font-size:${0.85 * FONT}px` } : {}) }, group).textContent = text; };
  put(sign && "−", from - 1 - wide / 2, y + 0.35 * FONT);
  put(top, from + bar / 2, y - 0.2 * FONT, true);
  put(bottom, from + bar / 2, y + 0.82 * FONT, true);
  svgElement("line", { class: "tick", x1: from, x2: from + bar, y1: y, y2: y }, group);
  put(after, from + bar + 1 + wide / 2, y + 0.35 * FONT);
}
// A name in its printed box, over the lines it was printed on.
// The printed pieces of a one-line name with a subscript ("P" with a low "max").
const partsOf = (place, text) => place?.rows?.length === 1 && place.rows[0].text.replace(/\s/g, "") === String(text).replace(/\s/g, "") ? place.rows[0].parts : null;

// Text whose low parts are smaller and set lower.
function drawParts(name, parts) {
  parts.forEach((part, i) => {
    const shift = (part.low ? FONT * 0.25 : 0) - (parts[i - 1]?.low ? FONT * 0.25 : 0);
    svgElement("tspan", { ...(shift ? { dy: shift } : {}), ...(part.low ? { "font-size": "72%" } : {}) }, name).textContent = part.text;
  });
}

function drawName(labels, lines, box, text, plot, parts) {
  for (const line of lines?.length ? lines : [{ text, box }]) {
    if (!finite(line.box) || line.box.length !== 4) continue;
    const at = plot ? nameAt(line.box, line.text, plot) : { x: (line.box[0] + line.box[2]) / 2, y: (line.box[1] + line.box[3]) / 2 + FONT * 0.35, "text-anchor": "middle" };
    const name = svgElement("text", { class: "annotation-label", ...at }, labels);
    if (parts && line.text === text) drawParts(name, parts);
    else name.textContent = line.text;
  }
}

// Marks on a graph that are no plotted line (schema/native-formats.md §5
// `marks`): arrows with their heads and the guides that mark a level or a
// place, at their printed width and dashes, each name where it is printed.
function drawMarks(svg, value, layout, px, py, labels, titles) {
  for (const mark of value.marks ?? []) {
    const lay = layout.marks?.[mark.key] ?? {}, at = lay.points?.every(point) ? lay.points : !px || !py ? [] : (mark.points ?? []).filter(point).map(([x, y]) => [px(x), py(y)]);
    if (at.length < 2) continue;
    if (mark.label && finite(lay.label) && lay.label.length === 4)
      drawName(labels, lay.lines, lay.label, mark.label, layout.plot, partsOf(titles[mark.key], mark.label));
    // A band is only its name in its place; a stretch is a bar as printed.
    if (mark.kind === "band") continue;
    if (mark.kind === "stretch") {
      const [[a, b], [c, d]] = at;
      svgElement("rect", { class: "mark-stretch", x: Math.min(a, c), y: Math.min(b, d), width: Math.abs(c - a), height: Math.abs(d - b) }, svgElement("g", { class: "bar", ...barAttributes(patterned(svg, lay)) }, svg));
      continue;
    }
    const group = svgElement("g", { class: "mark mark-" + mark.kind + (lay.dashed === "dotted" ? " dotted" : lay.dashed ? " dashed" : ""), ...printedWidth(lay.width) }, svg);
    const [length, half] = finite(lay.head) && lay.head.length === 2 ? lay.head : GEOMETRY.arrow.map(size => size * 0.8);
    // Each head's tip is the arrow's end; the shaft stops inside the head.
    const head = (tip, from) => {
      const reach = Math.hypot(tip[0] - from[0], tip[1] - from[1]) || 1, [ux, uy] = [(tip[0] - from[0]) / reach, (tip[1] - from[1]) / reach];
      const size = Math.min(length, reach / 2), wide = half * size / length, back = [tip[0] - ux * size, tip[1] - uy * size];
      const sides = [`${back[0] - uy * wide},${back[1] + ux * wide}`, `${back[0] + uy * wide},${back[1] - ux * wide}`];
      if (lay.open) { svgElement("polyline", { points: `${sides[0]} ${tip} ${sides[1]}` }, group); return tip; }
      svgElement("polygon", { class: "arrowhead", points: `${tip} ${sides.join(" ")}` }, group);
      return back;
    };
    const line = [...at];
    if (mark.heads?.includes("end")) line[line.length - 1] = head(at.at(-1), at.at(-2));
    if (mark.heads?.includes("start")) line[0] = head(at[0], at[1]);
    // A level arrow parts round the name printed on it.
    const [from, to] = line, own = mark.kind === "arrow" && line.length === 2 && from[1] === to[1] && mark.label && finite(lay.label) ? lay.label : null;
    if (own && own[1] < from[1] && from[1] < own[3] && Math.min(from[0], to[0]) < own[0] && own[2] < Math.max(from[0], to[0]))
      for (const [end, side] of [[from, to[0] > from[0] ? own[0] - 1 : own[2] + 1], [to, to[0] > from[0] ? own[2] + 1 : own[0] - 1]])
        svgElement("line", { x1: end[0], y1: end[1], x2: side, y2: end[1] }, group);
    else svgElement("polyline", { points: line.map(p => p.join(",")).join(" ") }, group);
  }
}
// Shapes and shaded regions, in their printed tint and outline, under the lines.
function drawShapes(svg, value, layout, labels) {
  for (const shape of value.shapes ?? []) {
    const lay = layout.shapes?.[shape.key], at = (lay?.points ?? []).filter(point);
    if (at.length < 3) continue;
    const paint = shape.filled && !labels && lay.pattern && patternPaint(svg, lay.pattern);
    const look = [printedWidth(lay.width).style, paint ? `fill:${paint}` : shape.filled && /^#[0-9a-f]{6}$/i.test(lay.fill ?? "") && `--printed-fill:${lay.fill}`].filter(Boolean);
    if (!labels) svgElement("polygon", { class: "shape" + (shape.outlined ? " outlined" : ""), points: at.map(p => p.join(",")).join(" "), ...(look.length ? { style: look.join(";") } : {}) }, svg);
    else if (shape.label && finite(lay.label) && lay.label.length === 4)
      svgElement("text", { class: "annotation-label", ...nameAt(lay.label, shape.label, layout.plot) }, labels).textContent = shape.label;
  }
}
// Where a name printed in a box is drawn: centred in it, or from its side
// nearer the plot when it stands beside it.
function nameAt([bx0, by0, bx1, by1], text, [x0, , x1]) {
  const y = (by0 + by1) / 2 + FONT * 0.35;
  return bx1 <= x0 + 1 ? { x: bx1, y, "text-anchor": "end" } : bx0 >= x1 - 1 ? { x: bx0, y, "text-anchor": "start" }
    : { x: (bx0 + bx1) / 2, y, "text-anchor": "middle" };
}

// The group a series, or its sample in the key, is drawn in.
function seriesGroup(svg, series, style) {
  // A filled square, triangle, diamond or outlined dot keeps its printed fill.
  const look = [printedWidth(style.width).style, /^#[0-9a-f]{6}$/i.test(style.fill ?? "") && `--printed-fill:${series.marker === "circle" || (style.fill === "#ffffff" && series.kind === "points") ? "var(--paper-background)" : style.fill}`,
    // One printed as a fill alone has no outline round it.
    series.kind === "points" && style.width === 0 && (style.fill || series.marker === "dot") && "stroke:none",
    // Dashes as printed (layout.series[key].dash), where recorded.
    style.dashed && finite(style.dash) && `stroke-dasharray:${style.dash.join(" ")}`,
    // A dash of no length to speak of is a round dot.
    style.dashed && finite(style.dash) && style.dash.some((d, i) => i % 2 === 0 && d <= 0.25 * (style.width || 1)) && "stroke-linecap:round"].filter(Boolean);
  // A line or curve printed dashed (layout.series[key].dashed) is drawn dashed; "dotted", dotted.
  return svgElement("g", { class: "series series-" + series.kind + (style.dashed === "dotted" ? " dotted" : style.dashed ? " dashed" : ""), ...(look.length ? { style: look.join(";") } : {}) }, svg);
}

// rise: how far a triangle's apex and base stand from its point; else its middle is there.
function drawMarker(group, marker, x, y, r, rise) {
  const [apex, base] = finite(rise) && rise.length === 2 ? rise : [-0.87 * r, 0.87 * r];
  const named = "marker marker-" + marker;
  if (marker === "cross" || marker === "plus") {
    const [dx, dy] = marker === "cross" ? [r, r] : [r, 0];
    svgElement("line", { class: named, x1: x - dx, y1: y - dy, x2: x + dx, y2: y + dy }, group);
    svgElement("line", { class: named, x1: x - dy, y1: y + dx, x2: x + dy, y2: y - dx }, group);
  } else if (marker === "square") svgElement("rect", { class: named, x: x - r, y: y - r, width: 2 * r, height: 2 * r }, group);
  else if (marker === "triangle") svgElement("polygon", { class: named, points: `${x},${y + apex} ${x - r},${y + base} ${x + r},${y + base}` }, group);
  else if (marker === "diamond") svgElement("polygon", { class: named, points: `${x},${y - r} ${x + r},${y} ${x},${y + r} ${x - r},${y}` }, group);
  else svgElement("circle", { class: "marker marker-" + (marker === "dot" ? "dot" : "circle"), cx: x, cy: y, r }, group);
}

// A bar chart's key: each swatch as printed, its series' name beside it, and
// the title ("Key:") where printed. A key printed as separate figures is
// shown by the page's own blocks, so it is not drawn again.
function drawLegend(svg, value, layout, labels) {
  const legend = layout.legend;
  if (!legend?.entries || legend.separate) return;
  for (const series of inOrder(value, layout)) {
    const box = legend.entries[series.key];
    if (!finite(box) || box.length !== 4) continue;
    // A point series' sample is its marker, a line's a piece of the line; one
    // name printed for both is written once, right of the longer sample.
    if (!["bars", "area"].includes(series.kind) && series.points) {
      const style = layout.series?.[series.key] ?? {}, group = seriesGroup(svg, series, style), y = (box[1] + box[3]) / 2;
      // The sample's error bar, where one is printed.
      const [up, down] = legend.bars?.[series.key] ?? [], cap = (style.error_cap_pt ?? 0) / 2, mid = (box[0] + box[2]) / 2;
      if (Number.isFinite(up) && Number.isFinite(down)) {
        const bar = svgElement("g", { class: "error-bar", ...printedWidth(style.error_width ?? style.width) }, group);
        for (const [x1, y1, x2, y2] of [[mid, up, mid, down], [mid - cap, up, mid + cap, up], [mid - cap, down, mid + cap, down]]) svgElement("line", { x1, y1, x2, y2 }, bar);
      }
      if (series.kind === "points") for (const x of legend.marks?.[series.key]?.map(at => at[0]) ?? [(box[0] + box[2]) / 2]) drawMarker(group, series.marker, x, y, (style.marker_pt ?? 4) / 2);
      else svgElement("line", { x1: box[0], y1: y, x2: box[2], y2: y }, group);
      drawBeads(group, style.beads?.size, legend.beads?.[series.key]);
      // So is that of a line drawn in pieces.
      if ((value.series ?? []).some((other, i, all) => other !== series && other.label === series.label && (legend.entries[other.key]?.[2] > box[2] ||
        (String(legend.entries[other.key]) === String(box) && i < all.indexOf(series))))) continue;
    } else svgElement("rect", { class: "legend-swatch", x: box[0], y: box[1], width: box[2] - box[0], height: box[3] - box[1],
      ...barAttributes(patterned(svg, { width: 1, ...(layout.series?.[series.key] ?? {}) })) }, svg);
    // A name printed over several lines starts level with its sample.
    for (const [i, line] of (series.label ? legend.lines?.[series.key] ?? [series.label] : []).entries())
      svgElement("text", { class: "legend-label", ...(legend.under ? { x: (box[0] + box[2]) / 2, y: box[3] + FONT + 1, "text-anchor": "middle" }
        : { x: box[2] + 6, y: (box[1] + box[3]) / 2 + FONT * 0.35 + i * (FONT + 2) }) }, labels).textContent = line;
  }
  if (value.legend?.title && finite(legend.title) && legend.title.length === 4)
    svgElement("text", { class: "legend-title", x: legend.title[0], y: legend.title[3] - FONT * 0.3 }, labels).textContent = value.legend.title;
}

// A sketch's page positions of axis fractions (schema/native-formats.md §5):
// 0 where the axis lines meet, 1 at each line's far end (right, top), as
// extraction measured them (mcq-chart.js sketchSeries).
function sketchPlacers(xLine, yLine) {
  const origin = [yLine[0][0], xLine[0][1]];
  const far = [Math.max(xLine[0][0], xLine[1][0]), Math.min(yLine[0][1], yLine[1][1])];
  if (!(far[0] > origin[0] && origin[1] > far[1])) return [null, null];
  return [f => origin[0] + f * (far[0] - origin[0]), f => origin[1] - f * (origin[1] - far[1])];
}

// The page positions of values along both axes: a sketch's series are axis
// fractions; any other chart's are read through its ticks, or its printed
// category centres on a categorical axis.
export function placers({ kind, axes, layout }) {
  const both = ["x", "y"].map(orientation => axes.find(a => a.orientation === orientation));
  return kind === "sketch" ? sketchPlacers(...both.map(axis => layout.axes[axis.key].line))
    : both.map(axis => (axis.scale === "categorical" ? categoryPlacer(layout.axes[axis.key]?.categories) : placer(axis, layout.axes[axis.key]?.ticks)));
}

// Error bars (series `errors`, parallel to its points or bars): from low to
// high on the value axis at each mark's page position `at` ([x, y], y its
// value), capped at the printed length; a half bar (null end) runs from the
// mark to its cap. Drawn at the printed width (`error_width`, else the series').
// `flat`: on horizontal bars, `at` is [x, y] with x the value, bars level.
function drawErrorBars(parent, series, style, at, place, defaultCap, flat = false) {
  const errors = Array.isArray(series.errors) ? series.errors : [];
  if (!errors.length) return;
  const bars = svgElement("g", { class: "error-bar", ...printedWidth(style.error_width ?? style.width) }, parent);
  const cap = (style.error_cap_pt ?? defaultCap) / 2;
  at.forEach((mark, i) => {
    const range = errors[i];
    if (!point(mark) || !Array.isArray(range) || range.length !== 2 || range.every(v => v == null)) return;
    const ends = range.map(v => v == null ? NaN : place(v)), [x, from] = flat ? [mark[1], mark[0]] : mark;
    if (ends.some((y, k) => range[k] != null && !Number.isFinite(y))) return;
    const [a, b] = ends.map(y => Number.isFinite(y) ? y : from);
    // Drawn upright, or turned a quarter for horizontal bars.
    const line = (x1, y1, x2, y2) => svgElement("line", flat ? { x1: y1, y1: x1, x2: y2, y2: x2 } : { x1, y1, x2, y2 }, bars);
    line(x, a, x, b);
    for (const y of ends) if (Number.isFinite(y)) line(x - cap, y, x + cap, y);
  });
}

// How far rounding may have moved a value along an axis, in page points: half
// the step its values are kept to, which is the finest step between them and
// at most a tenth of the printed one (chart-series.js scale; a sketch keeps
// thousandths of its axes).
function rounding(axis, values, place, sketch) {
  const sorted = [...new Set(values)].sort((a, b) => a - b), gaps = sorted.slice(1).map((v, i) => v - sorted[i]);
  if (!sorted.length || axis.scale === "log") return 0;
  const step = Math.min(...gaps, sketch ? 0.001 : axis.scale === "categorical" ? 0.01 : (axis.minor ?? axis.major ?? Infinity) / 10);
  if (!Number.isFinite(step)) return 0;
  return Math.abs(place(sorted[0] + step / 2) - place(sorted[0]));
}

// Where the points of a series are drawn, in page points: as printed
// (layout.series[key].points), while each still agrees with its value; else at
// the values, those of a curve moved within their rounding to where the curve
// bends most evenly. Rounded values alone draw a curve jagged: with 3 pt to a
// step they stand up to 1.5 pt off it, one every 4 pt.
function plottedPoints(value, series, px, py) {
  const at = (series.points ?? []).map(p => (point(p) ? [px(p[0]), py(p[1])] : null));
  if (!at.every(point)) return at;
  const reach = ["x", "y"].map((o, k) => rounding((k && series.axis && value.axes.find(a => a.key === series.axis)) || value.axes.find(a => a.orientation === o), series.points.map(p => p[k]), k ? py : px, value.kind === "sketch"));
  const printed = value.layout.series?.[series.key]?.points, off = (p, i) => p.some((v, k) => !(Math.abs(v - at[i][k]) <= reach[k] + 0.5));
  if (printed?.length === at.length && printed.every(point) && !printed.some(off)) return printed;
  if (series.kind !== "curve" || at.length < 5) return at;
  const moved = at.map(p => [...p]), last = at.length - 1;
  for (let round = 0; round < 200; round++)
    for (let i = 1; i < last; i++)
      for (const k of [0, 1]) {
        const beside = moved[i - 1][k] + moved[i + 1][k];
        const even = i > 1 && i < last - 1 ? (4 * beside - moved[i - 2][k] - moved[i + 2][k]) / 6 : beside / 2;
        moved[i][k] = Math.min(at[i][k] + reach[k], Math.max(at[i][k] - reach[k], even));
      }
  return moved;
}

// A curve through its points as a line of short steps (about 1 pt), smooth at
// each point and never past them: between two points both coordinates run
// from one to the other (a parabola's slope at each point, held so by the
// Fritsch-Carlson limit). A corner stays one: a point where the line turns by
// over 20 degrees, more than twice as far as at the points beside it.
// straight: the points from which the line runs straight to the next; smooth: it has no corners.
function curveThrough(points, { straight = [], smooth: round = false } = {}) {
  const places = points.map((p, i) => i).filter(i => !i || Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]) > 0.01), at = places.map(i => points[i]), n = at.length;
  const level = places.map(i => straight.includes(i));
  if (n < 3) return at;
  const steps = at.slice(1).map((p, i) => [p[0] - at[i][0], p[1] - at[i][1]]), long = steps.map(([x, y]) => Math.hypot(x, y));
  const slope = steps.map((s, i) => s.map(v => v / long[i]));
  const turn = at.map((_, i) => i && i < n - 1
    ? Math.abs(Math.atan2(slope[i - 1][0] * slope[i][1] - slope[i - 1][1] * slope[i][0], slope[i - 1][0] * slope[i][0] + slope[i - 1][1] * slope[i][1])) * 180 / Math.PI : 0);
  const corner = i => level[i - 1] || level[i] ? turn[i] > 5 : !round && n > 4 && turn[i] > 20 && turn[i] > 2 * Math.max(turn[i - 1], turn[i + 1]);
  const kept = (m, a, b) => a * b <= 0 ? 0 : Math.sign(a) * Math.min(Math.abs(m), 3 * Math.abs(a), 3 * Math.abs(b));
  // The slopes into and out of each point, alike except at a corner.
  const parabola = (i, k) => (long[i] * slope[i - 1][k] + long[i - 1] * slope[i][k]) / (long[i - 1] + long[i]);
  const smooth = at.map((_, i) => i && i < n - 1 && !corner(i) ? level[i - 1] ? slope[i - 1] : level[i] ? slope[i] : [0, 1].map(k => kept(parabola(i, k), slope[i - 1][k], slope[i][k])) : null);
  // At an end or a corner: the slope the segment's own parabola ends with.
  const end = (i, other) => [0, 1].map(k => other ? kept((3 * slope[i][k] - other[k]) / 2, slope[i][k], slope[i][k]) : slope[i][k]);
  const out = [at[0]];
  for (let i = 0; i < n - 1; i++) {
    const from = smooth[i] ?? end(i, smooth[i + 1]), to = smooth[i + 1] ?? end(i, smooth[i]);
    const parts = level[i] || Math.max(turn[i], turn[i + 1]) < 0.3 ? 1 : Math.min(40, Math.ceil(long[i]));
    for (let j = 1; j < parts; j++) {
      const t = j / parts, h = [(1 + 2 * t) * (1 - t) ** 2, t * (1 - t) ** 2, t * t * (3 - 2 * t), t * t * (t - 1)];
      out.push([0, 1].map(k => Math.round((h[0] * at[i][k] + h[1] * long[i] * from[k] + h[2] * at[i + 1][k] + h[3] * long[i] * to[k]) * 100) / 100));
    }
    out.push(at[i + 1]);
  }
  return out;
}

// The Béziers and straight pieces a curve was printed with (layout.series[key].pieces),
// while its printed points still stand for its values; else null.
function printedPieces(value, series, px, py) {
  const { pieces, points } = value.layout.series?.[series.key] ?? {};
  if (series.kind !== "curve" || !Array.isArray(pieces) || pieces.length < 2 || !pieces.every((piece, i) => finite(piece) && (piece.length === 2 || (i > 0 && piece.length === 6)))) return null;
  return plottedPoints(value, series, px, py) === points ? pieces : null;
}

// A `line` or `curve` series as drawn, in page points. Shared with the live
// chart (live-chart.js).
export function drawnLine(value, series, [px, py] = placers(value)) {
  if (!px || !py) return [];
  const pieces = printedPieces(value, series, px, py);
  if (pieces) return pieces.slice(1).reduce((line, piece) => {
    const a = line.at(-1), b = piece.slice(-2), n = piece.length < 6 ? 1 : Math.min(60, Math.max(8, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]))));
    for (let j = 1; j < n; j++) {
      const t = j / n, s = 1 - t;
      line.push([0, 1].map(k => Math.round((s ** 3 * a[k] + 3 * s * s * t * piece[k] + 3 * s * t * t * piece[k + 2] + t ** 3 * b[k]) * 100) / 100));
    }
    return line.push(b), line;
  }, [pieces[0]]);
  const points = plottedPoints(value, series, px, py).filter(point);
  return series.kind === "curve" ? curveThrough(points, value.layout.series?.[series.key]) : points;
}

// Markers stand over the lines, those painted with paper under the others.
const inOrder = (value, layout) => {
  const over = ({ key, kind }) => (kind !== "points" ? 0 : layout.series?.[key]?.painted ?? (layout.series?.[key]?.fill === "#ffffff" ? 1 : 2));
  return [...value.series ?? []].sort((a, b) => over(a) - over(b));
};
// Plotted series through the axes' placers: markers in their printed style
// and size, lines and curves at their printed width.
// Dots strung along a line, where they are printed.
function drawBeads(group, size, at) {
  if (size > 0) for (const [cx, cy] of (at ?? []).filter(point)) svgElement("circle", { cx, cy, r: size / 2, style: "fill:currentColor;stroke:none" }, group);
}

function drawSeries(svg, value, layout, px, pyLeft) {
  if (!px || !pyLeft) return;
  for (const series of inOrder(value, layout)) {
    // A sketch places only axis fractions; other points there would be guesses.
    if (value.kind === "sketch" && series.coordinates !== "axis_fraction") continue;
    const style = layout.series?.[series.key] ?? {};
    const group = seriesGroup(svg, series, style);
    // Its values are the second y axis's.
    const own = series.axis && value.axes.find(a => a.key === series.axis), py = (own && placer(own, layout.axes[own.key]?.ticks)) || pyLeft;
    if (["line", "curve"].includes(series.kind)) {
      const pieces = printedPieces(value, series, px, py), line = pieces ? [] : drawnLine(value, series, [px, py]);
      if (pieces) svgElement("path", { d: pieces.map((piece, i) => (i ? piece.length === 6 ? "C" : "L" : "M") + piece.join(" ")).join("") }, group);
      if (line.length > 1) svgElement("polyline", { points: line.map(p => p.join(",")).join(" ") }, group);
      drawBeads(group, style.beads?.size, style.beads?.at);
    }
    if (series.kind !== "points") continue;
    const at = plottedPoints(value, series, px, py);
    const r = (style.marker_pt ?? 4) / 2;
    // Error bars under the markers: low to high at the point's x, capped at
    // the printed width; a half bar (null end) runs from the point to its cap.
    drawErrorBars(group, series, style, at, py, 2 * r);
    for (const [x, y] of at.filter(point)) {
      drawMarker(group, series.marker, x, y, r, style.rise_pt);
    }
  }
}

// Paper picture underneath a partial chart: its box is the source region, so
// the same page coordinates place it (x,y = region origin; width,height =
// region size), clipped to the plot.
function underlay(svg, [x0, y0, x1, y1], picture, box) {
  const clip = svgElement("clipPath", { id: "chart-clip-" + Math.random().toString(36).slice(2) }, svg);
  svgElement("rect", { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }, clip);
  const under = svgElement("g", { "clip-path": `url(#${clip.id})` }, svg);
  svgElement("image", { href: picture, x: box[0], y: box[1], width: box[2] - box[0], height: box[3] - box[1],
    preserveAspectRatio: "none" }, under);
}

// A filled arrowhead with its tip at x, y, pointing right (dir 1) or left
// (-1), or with vertical, down (1) or up (-1).
function arrowhead(parent, x, y, dir, vertical = false) {
  const [length, half] = GEOMETRY.arrow;
  const points = vertical ? `${x - half},${y - dir * length} ${x},${y} ${x + half},${y - dir * length}`
    : `${x - dir * length},${y - half} ${x},${y} ${x - dir * length},${y + half}`;
  svgElement("polygon", { class: "arrowhead", points }, parent);
}
// A 2D axis's arrowhead tip lies past the recorded line end by two thirds of
// the head's length, as printed (schema/native-formats.md §5).
const ARROW_REACH = (2 / 3) * GEOMETRY.arrow[0];

// A number line: the axis (dashed when printed so) with its arrowheads, ticks
// and minor ticks at their printed lengths, tick labels, the variable past the
// arrow, and the read marks: intervals and rays at their printed height ending
// in open or closed circles, and lone points.
function renderNumberLine(object, picture, box, overlay) {
  const value = object.value, layout = value.layout, axis = value.axes?.find(a => a.orientation === "x");
  const lay = layout.axes?.[axis?.key], [x0, y0, x1] = layout.plot;
  if (!lay?.line?.every(point)) return null;
  const [[lx0, ly], [lx1]] = lay.line, at = placer(axis, lay.ticks);
  if (!at) return null;
  const [up, down] = finite(lay.tick_pt) && lay.tick_pt.length === 2 ? lay.tick_pt : [0, TICK];
  const [mup, mdown] = finite(lay.minor_tick_pt) && lay.minor_tick_pt.length === 2 ? lay.minor_tick_pt : [up, down];
  const left = x0 - 14, top = y0 - 4, width = x1 - x0 + 40, height = Math.max(ly + down + FONT, layout.grid?.extent?.[3] ?? 0, lay.title_box?.[3] ?? 0) + 8 - top;
  const svg = svgElement("svg", { class: "native-chart number-line", viewBox: `${left} ${top} ${width} ${height}`, role: "img",
    "aria-label": "Number line drawn from the paper", style: `--native-width:${width}px` });
  if (overlay) underlay(svg, layout.plot, picture, box);
  const strokes = printedWidth(lay.width);
  if (layout.grid) drawGrid(svg, layout, lay.ticks, [ly]);
  svgElement("line", { class: "axis" + (lay.dashed ? " dashed" : ""), ...strokes, x1: lx0, y1: ly, x2: lx1, y2: ly }, svg);
  for (const end of lay.arrows ?? []) arrowhead(svg, end === "min" ? lx0 - 8 : lx1 + 8, ly, end === "min" ? -1 : 1);
  for (const x of (lay.minor_ticks ?? []).filter(Number.isFinite))
    svgElement("line", { class: "tick minor-tick", ...strokes, x1: x, y1: ly - mup, x2: x, y2: ly + mdown }, svg);
  const labels = svgElement("g", { class: "labels" }, svg);
  (axis.ticks ?? []).forEach((tick, i) => {
    const x = lay.ticks?.[i];
    if (!Number.isFinite(x)) return;
    svgElement("line", { class: "tick", ...strokes, x1: x, y1: ly - up, x2: x, y2: ly + down }, svg);
    if (tick.label) svgElement("text", { class: "tick-label", x, y: ly + down + FONT, "text-anchor": "middle" }, labels).textContent = tick.label;
  });
  if (axis.variable)
    svgElement("text", { class: "axis-symbol", x: lx1 + 12, y: ly + FONT * 0.35, "font-style": "italic" }, labels).textContent = axis.variable;
  // The title keeps its printed place and lines.
  if (axis.title && finite(lay.title_box)) {
    const [a, b, c, d] = lay.title_box, lines = lay.title_lines ?? [axis.title];
    lines.forEach((line, i) => { svgElement("text", { class: "axis-title", x: (a + c) / 2, y: b + (d - b) * (i + 0.5) / lines.length + FONT * 0.35, "text-anchor": "middle" }, labels).textContent = line; });
  }
  for (const series of value.series ?? []) {
    const style = layout.series?.[series.key] ?? {}, sbox = style.box;
    if (!finite(sbox) || sbox.length !== 4) continue;
    const y = (sbox[1] + sbox[3]) / 2, r = (style.marker_pt ?? 6) / 2;
    // A filled square or triangle keeps its printed fill.
    const look = [printedWidth(style.width).style, /^#[0-9a-f]{6}$/i.test(style.fill ?? "") && `--printed-fill:${style.fill}`].filter(Boolean);
    const group = svgElement("g", { class: "series series-" + series.kind, ...(look.length ? { style: look.join(";") } : {}) }, svg);
    const circle = (x, filled) => svgElement("circle", { class: "marker marker-" + (filled ? "dot" : "circle"), cx: x, cy: y, r }, group);
    if (series.kind === "points")
      for (const [v] of series.points ?? []) if (Number.isFinite(at(v))) circle(at(v), series.marker === "dot");
    if (series.kind === "box") {
      if (!drawBox(group, series, style, at)) continue;
      if (series.label && finite(style.label)) svgElement("text", { class: "series-label", x: (style.label[0] + style.label[2]) / 2, y: (style.label[1] + style.label[3]) / 2 + FONT * 0.35, "text-anchor": "middle" }, labels).textContent = series.label;
      continue;
    }
    if (series.kind !== "interval") continue;
    // Each end is a circle at its value, or a ray's arrowhead at the box edge.
    const ends = [[series.from, series.closed?.[0], sbox[0], -1], [series.to, series.closed?.[1], sbox[2], 1]]
      .map(([v, closed, edge, dir]) => (Number.isFinite(v) ? { x: at(v), closed, circle: true, dir } : { x: edge, dir }));
    if (!ends.every(e => Number.isFinite(e.x))) continue;
    const [a, b] = ends.map(e => (e.circle ? e.x - e.dir * r : e.x - e.dir * 8));
    svgElement("line", { x1: a, y1: y, x2: b, y2: y }, group);
    for (const e of ends) e.circle ? circle(e.x, e.closed) : arrowhead(svg, e.x, y, e.dir);
  }
  return svg;
}

// An axis title as printed into parent: "quantity symbol / unit" ("mass m /
// kg"), "(unit)" or "in unit" when so printed (lay.title_form), the symbol and
// unit through MathJax; a title Peep could not split as its printed text. A
// symbol printed past the arrow (symbol_at "end") is not part of the title.
// Shared with the live chart (live-chart.js).
export function appendAxisTitle(parent, axis, lay = {}) {
  const symbol = axis.symbol && lay.symbol_at !== "end" ? axis.symbol : null;
  if (axis.title) return parent.append(axis.title);
  parent.append(axis.quantity ?? "");
  if (symbol) parent.append(axis.quantity ? " " : "", mathElement(symbol));
  const named = axis.quantity || symbol, form = lay.title_form;
  if (named && axis.unit) parent.append(form === "bracket" ? " " : form === "in" ? " in " : " / ");
  // A unit in brackets never parts from them where the title breaks.
  if (named && axis.unit && form === "bracket") {
    const held = document.createElement("span");
    held.style.whiteSpace = "nowrap";
    held.append("(");
    parent.append(held);
    parent = held;
  }
  // A unit in words ("arbitrary units"), or %, is set as the title's own text.
  if (axis.unit) parent.append(axis.unit === "\\%" ? "%" : /^\\text\{([^{}\\$]*)\}$/.exec(axis.unit)?.[1] ?? mathElement(axis.unit));
  if (named && axis.unit && form === "bracket") parent.append(")");
}

// object: a block.native chart, complete or partial; only what was read is
// drawn. overlay: true (the debugger's check) also needs picture, the URL of
// the figure's artwork, and region, the block's source region ({ box }), the
// picture's page rectangle. Students never get the overlay, so read marks are
// never doubled over the picture. titles: chartTitles(block, blocks), where
// the paper printed each axis title and line name (absent:
// no line names, and the y title runs up the left).
// Returns an SVG element, or null when something needed is missing.
export function renderChart(object, { picture, region, overlay = false, titles = {} } = {}) {
  const value = object?.value, layout = value?.layout, box = region?.box;
  if (!layout || !finite(layout.plot) || layout.plot.length !== 4) return null;
  if (overlay && (!picture || !finite(box) || box.length !== 4)) return null;
  readGeometry();
  if (value.kind === "number_line") return renderNumberLine(object, picture, box, overlay);
  if (value.kind === "pyramid") return renderPyramid(object, { svgElement, barAttributes, printedWidth, drawLegend, font: FONT, tick: TICK,
    ...(overlay ? { underlay: svg => underlay(svg, layout.plot, picture, box) } : {}) });
  const axisOf = orientation => (value.axes ?? []).find(a => a.orientation === orientation);
  const xAxis = axisOf("x"), yAxis = axisOf("y");
  // A second y axis, on the plot's right side.
  const right2 = (value.axes ?? []).find(a => a.side === "right" && layout.axes?.[a.key]?.line?.every(point)), line2 = layout.axes?.[right2?.key]?.line;
  const xLine = layout.axes?.[xAxis?.key]?.line, yLine = layout.axes?.[yAxis?.key]?.line;
  if (!xAxis || !yAxis || !xLine?.every(point) || !yLine?.every(point)) return null;
  const sketch = value.kind === "sketch", [px, py] = placers(value);
  if (sketch && !px) return null;
  const [x0, y0, x1, y1] = layout.plot;
  // An axis symbol printed past the arrow ("x", "p"); older runs kept the
  // histogram's as `variable`. A y symbol above the axis takes a line more.
  const endSymbol = axis => (axis.symbol && layout.axes[axis.key]?.symbol_at === "end" ? axis.symbol : axis.variable ?? null);
  const xEnd = endSymbol(xAxis), yEnd = endSymbol(yAxis);
  // The half width of a symbol as drawn ("ln y" needs more room than "y").
  const halfOf = latex => Math.max(FONT, latex.replace(/\\|[{}^_]/g, "").length * FONT * 0.32 + 3);
  const yArrows = layout.axes[yAxis.key]?.arrows ?? [], xArrows = layout.axes[xAxis.key]?.arrows ?? [];
  const yReach = yArrows.includes("max") ? ARROW_REACH : 0;
  let left = x0 - MARGIN.left, top = Math.min(y0 - MARGIN.top, Math.min(y0, yLine[0][1], yLine[1][1]) - yReach - 2) - (yEnd ? FONT + 2 : 0);
  // A scale printed again along the top takes its row there, and its title's.
  const again = layout.axes[xAxis.key]?.repeated, againTop = again ? y0 - (Number(again.ticks) || TICK) : y0;
  if (again) top = Math.min(top, againTop - 2 * FONT - 2 - (again.title ? FONT + 8 : 0));
  // A key beside the plot widens the drawing to take its names.
  const keyRight = layout.legend?.separate ? 0 : Math.max(0, ...(value.series ?? []).map(series => {
    const box = layout.legend?.entries?.[series.key];
    return finite(box) ? box[2] + 8 + Math.max(...(layout.legend.lines?.[series.key] ?? [String(series.label ?? "")]).map(line => line.length)) * FONT * 0.55 - x1 : 0;
  }));
  let right = x1 + Math.max(MARGIN.right, keyRight), bottom = y1 + MARGIN.bottom;
  // Its title stands past its numbers, or where printed over it.
  const place2 = right2 && titles?.[right2.key], numbers2 = right2 ? TICK + 4 + Math.max(0, ...(right2.ticks ?? []).map(tick => String(tick.label ?? "").length)) * FONT * 0.55 : 0;
  let title2 = null;
  if (right2) {
    right = Math.max(right, x1 + numbers2 + 4);
    if (finite(place2?.box) && place2.box.length === 4 && !place2.rotated) {
      const [bx0, by0, bx1, by1] = place2.box, count = Math.max(1, place2.lines?.length ?? 1), size = place2.size > 0 ? place2.size : (by1 - by0) / count / 1.15;
      const over = by1 <= y0 + 2, w = (bx1 - bx0) * Math.max(1, FONT / size) * 1.1 + 4, h = count * (FONT + 3) + 4;
      title2 = { x: over ? bx0 : Math.max(bx0, x1 + numbers2), y: by0 - 1, width: w, height: h };
      [right, top, bottom] = [Math.max(right, title2.x + w + 2), Math.min(top, by0 - 3), Math.max(bottom, by0 + h + 2)];
    } else right = Math.max(right, x1 + numbers2 + FONT + 10);
  }
  // Category names printed at a slant (label_angle) are drawn turned about
  // their printed centres (label_offset from the axis), moved out only as far
  // as larger text needs to clear the axis; the x title goes below their
  // reach, estimated from the longest name in the sheet's text size.
  const slant = axis => {
    const lay = layout.axes[axis.key];
    const names = axis.categories?.length ? axis.categories : axis.orientation === "x" ? axis.ticks ?? [] : [];
    if (!names.length || !Number.isFinite(lay?.label_angle) || !Number.isFinite(lay?.label_offset)) return null;
    const turn = (lay.label_angle * Math.PI) / 180, longest = Math.max(...names.map(c => String(c.label ?? "").length)) * FONT * 0.55;
    const reach = (longest * Math.abs(Math.sin(turn)) + FONT * Math.abs(Math.cos(turn))) / 2;
    // Names that all start at the axis hang from there, whatever their lengths.
    if (Number.isFinite(lay.label_start)) return { angle: lay.label_angle, start: TICK + 3, offset: TICK + 3 + reach, reach };
    return { angle: lay.label_angle, offset: Math.max(lay.label_offset, TICK + reach), reach };
  };
  const xSlant = slant(xAxis), ySlant = slant(yAxis);
  // Names too long for their place under the x axis run over several lines.
  const places = layout.axes[xAxis.key]?.categories, room = finite(places) && places.length > 1 && !xSlant
    ? Math.min(...places.slice(1).map((at, i) => Math.abs(at - places[i]))) : Infinity;
  const folded = (xAxis.categories ?? []).map(({ label }) => String(label ?? "").split(" ").reduce((lines, word) => {
    const whole = lines.length ? lines.at(-1) + " " + word : word;
    return whole.length * FONT * 0.55 <= room && lines.length ? [...lines.slice(0, -1), whole] : [...lines, word];
  }, []));
  const deeper = (Math.max(1, ...folded.map(lines => lines.length)) - 1) * (FONT + 1);
  // The title clears what is drawn under the names: their dividers, and an arrow along the foot.
  const setsY = xSlant ? xLine[0][1] + xSlant.offset + xSlant.reach + FONT + 4 : y1 + TICK + 2 * FONT + 6;
  for (const box of layout.axes[xAxis.key]?.sets ?? []) if (finite(box)) bottom = Math.max(bottom, box[3], setsY + 4);
  const hung = Math.max(-Infinity, ...(layout.axes[xAxis.key]?.dividers ?? []).filter(finite).map(([, , foot]) => foot + 2),
    ...(value.marks ?? []).filter(({ kind }) => kind === "arrow").map(({ key }) => layout.marks?.[key]?.points ?? []).filter((at) => at.length === 2 && at.every(point) && at.every(([, y]) => y > y1 + 3 && y === at[0][1])).map(([[, y]]) => y)
      .filter(y => !(titles?.[xAxis.key]?.box?.[1] < y)).map(y => y + 6),
    // And a name under an arrow to the axis, printed over it ("midday").
    ...(value.marks ?? []).map(({ key }) => layout.marks?.[key]?.label).filter(box => finite(box) && box[1] > y1 && titles?.[xAxis.key]?.box?.[1] >= (box[1] + box[3]) / 2 &&
      box[0] < titles[xAxis.key].box[2] && titles[xAxis.key].box[0] < box[2]).map(box => box[3]));
  const xTitleY = Math.max(hung, deeper + (xSlant ? Math.max(y1 + TICK + FONT + 4, xLine[0][1] + xSlant.offset + xSlant.reach + 4) : y1 + TICK + FONT + 4));
  bottom = Math.max(bottom, xTitleY + FONT + 8);
  if (ySlant) left = Math.min(left, yLine[0][0] - ySlant.offset - ySlant.reach - 2);
  // Level names up the side have room for the longest.
  else if (yAxis.categories?.length) left = Math.min(left, yLine[0][0] - TICK - 6 - Math.max(...yAxis.categories.map(({ label }) => String(label ?? "").length)) * FONT * 0.55);
  // The x symbol past the arrow ("v") stays inside the drawing.
  if (xEnd) right = Math.max(right, Math.max(xLine[0][0], xLine[1][0]) + 2 * halfOf(xEnd) + 12 - FONT);
  else if (xArrows.includes("max")) right = Math.max(right, Math.max(xLine[0][0], xLine[1][0]) + ARROW_REACH + 2);
  if (yEnd) left = Math.min(left, yLine[0][0] - halfOf(yEnd));
  // The y title where the paper printed it (chartTitles): horizontal at its
  // printed box, its lines as printed and aligned as printed (a single line
  // to the box's side nearer the axis), in the sheet's text size, so the box
  // grows with larger text. Turned a quarter only when printed so. With no
  // recorded place it runs up the left side.
  const yPlace = titles?.[yAxis.key];
  let yTitle = null;
  // About how long a title is drawn on one line; one longer than its axis
  // widens the drawing instead of being cut off.
  const titleLength = axis => [axis.title ?? axis.quantity, !axis.title && axis.symbol, !axis.title && axis.unit].filter(Boolean).join(" / ")
    .replace(/\\[a-z]+|[{}\\]/gi, "").length * FONT * 0.55 + 8;
  // An x title printed level with the numbers, past the last, stands there.
  const placedX = xAxis.scale ? titles?.[xAxis.key]?.box : null;
  const xAside = placedX && placedX[0] > Math.max(...(layout.axes[xAxis.key].ticks ?? [Infinity])) && placedX[1] < xLine[0][1] + TICK + FONT
    ? [Math.max(placedX[0], x1 + 4, xArrows.includes("max") ? Math.max(xLine[0][0], xLine[1][0]) + ARROW_REACH + 3 : 0), ...placedX.slice(1)] : null;
  if (xAside) right = Math.max(right, xAside[0] + titleLength(xAxis) + 4);
  const xTitleWidth = Math.max(x1 - x0, titleLength(xAxis)), yTitleWidth = Math.max(y1 - y0, titleLength(yAxis));
  const turnedTitle = cy => {
    const length = titleLength(yAxis) > 8 ? titleLength(yAxis) : 0;
    top = Math.min(top, cy - length / 2);
    bottom = Math.max(bottom, cy + length / 2);
  };
  if (!(sketch && !xAxis.scale)) {
    left = Math.min(left, (x0 + x1 - xTitleWidth) / 2);
    right = Math.max(right, (x0 + x1 + xTitleWidth) / 2);
  }
  if (finite(yPlace?.box) && yPlace.box.length === 4) {
    const [bx0, by0, bx1, by1] = yPlace.box, lines = yPlace.lines?.length ? yPlace.lines : [[bx0, bx1]];
    if (yPlace.rotated) {
      yTitle = { cx: (bx0 + bx1) / 2, cy: (by0 + by1) / 2 };
      left = Math.min(left, yTitle.cx - FONT);
      turnedTitle(yTitle.cy);
    } else {
      const size = yPlace.size > 0 ? yPlace.size : (by1 - by0) / lines.length / 1.15;
      const w = (bx1 - bx0) * Math.max(1, FONT / size) * 1.1 + 4, h = lines.length * (FONT + 3) + 4;
      const spread = f => Math.max(...lines.map(f)) - Math.min(...lines.map(f));
      const edges = { left: spread(l => l[0]), right: spread(l => l[1]), center: spread(l => l[0] + l[1]) / 2 };
      const axisX = yLine[0][0], printed = Object.keys(edges).sort((a, b) => edges[a] - edges[b])[0];
      const align = lines.length > 1 ? printed : bx1 <= axisX + 2 ? "right" : bx0 >= axisX - 2 ? "left" : "center";
      const start = align === "right" ? bx1 - w : align === "left" ? bx0 : (bx0 + bx1 - w) / 2;
      // Printed left of the axis, it stays clear of it, and of the numbers when level with them.
      const numbers = by1 > y0 && by0 < y1 ? TICK + 4 + Math.max(0, ...(yAxis.ticks ?? []).map(tick => String(tick.label ?? "").length)) * FONT * 0.55 : 3;
      const x = bx1 <= axisX + 2 ? Math.min(start, Math.max(bx1, axisX - numbers) - w) : start;
      yTitle = { x, y: by0 - 1, width: w, height: h, align, wrap: lines.length > 1 };
      left = Math.min(left, x - 2);
      top = Math.min(top, by0 - 3);
      right = Math.max(right, x + w + 2);
      bottom = Math.max(bottom, by0 + h + 2);
    }
  }
  if (!yTitle) turnedTitle((y0 + y1) / 2);
  // A key above, below or left of the plot stays inside the drawing.
  if (!layout.legend?.separate) for (const [key, box] of [...Object.entries(layout.legend?.entries ?? {}), ["", layout.legend?.title]])
    if (finite(box) && box.length === 4) {
      const y = (box[1] + box[3]) / 2, more = ((layout.legend.lines?.[key]?.length ?? 1) - 1) * (FONT + 2);
      [left, top, bottom] = [Math.min(left, box[0] - 2), Math.min(top, box[1] - 2, y - FONT), Math.max(bottom, box[3] + (layout.legend.under ? FONT + 6 : 2), y + FONT + more)];
    }
  // A name printed beside its line stands where it was printed, starting at its
  // left past the plot's right side and ending at its right past the left one.
  // The key draws the names it holds (drawLegend).
  const names = (value.series ?? []).filter(series => series.label && !layout.legend?.entries?.[series.key] && finite(titles?.[series.key]?.box)).flatMap(series => {
    // One printed over several lines keeps them.
    const { box, rows = [], latex } = titles[series.key], plain = text => String(text).replace(/\s+/g, " ").trim();
    if (latex) return [{ text: series.label, box, latex }];
    return rows.length && plain(rows.map(row => row.text).join(" ")) === plain(series.label) ? rows.length > 1 ? rows : [{ ...rows[0], box }] : [{ text: series.label, box }];
  }).map(({ text, box, parts, latex }) => {
    const [bx0, by0, bx1, by1] = box, middle = (bx0 + bx1) / 2, long = String(text).length * FONT * 0.55;
    const [x, anchor, from] = middle > x1 ? [bx0, "start", bx0] : middle < x0 ? [bx1, "end", bx1 - long] : [middle, "middle", middle - long / 2];
    const y = (by0 + by1) / 2;
    [left, top, right, bottom] = [Math.min(left, from - 2), Math.min(top, y - FONT), Math.max(right, from + long + 4), Math.max(bottom, y + FONT)];
    return { text, parts, latex, middle: anchor === "middle" ? x : from + long / 2, x, y: y + FONT * 0.35, anchor };
  });
  // The names of marks, points and lines stay inside the drawing, and a sketch's
  // x title goes below those under the axis ("Q₁").
  let below = xLine[0][1] + TICK + 1;
  for (const [text, { label: box, lines } = {}] of [...(value.marks ?? []).map(mark => [mark.label, layout.marks?.[mark.key]]),
    ...(value.annotations ?? []).map(note => [note.label_ref, layout.annotations?.[note.key]]),
    ...(sketch ? value.series ?? [] : []).filter(({ key }) => !layout.legend?.entries?.[key]).map(series => [series.label, { label: titles?.[series.key]?.box }])]) {
    if (!text || !finite(box) || box.length !== 4) continue;
    const long = Math.max(...(lines?.length ? lines.map(line => line.text) : [text]).map(name => String(name).length)) * FONT * 0.55, x = (box[0] + box[2]) / 2, y = (box[1] + box[3]) / 2, reach = Math.max(long, box[2] - box[0]);
    const half = Math.max(FONT, lines?.length > 1 ? (box[3] - box[1]) / 2 + 3 : 0);
    if (sketch && box[1] >= xLine[0][1] - 1 && x + reach / 2 >= Math.max(xLine[0][0], xLine[1][0]) - titleLength(xAxis)) below = Math.max(below, y + FONT * 0.6);
    [left, top, right, bottom] = [Math.min(left, x - reach / 2 - 2, box[2] - long - 2), Math.min(top, y - half), Math.max(right, x + reach / 2 + 2, box[0] + long + 2), Math.max(bottom, y + half)];
  }
  if (sketch) bottom = Math.max(bottom, below + FONT + 10);
  // One printed from under the arrow on past it starts where it was printed.
  const xOnward = sketch && !xAxis.scale && finite(titles?.[xAxis.key]?.box) && titles[xAxis.key].box[0] > Math.max(xLine[0][0], xLine[1][0]) - titleLength(xAxis) + 8 ? titles[xAxis.key].box[0] : null;
  if (xOnward !== null) right = Math.max(right, xOnward + titleLength(xAxis) + 2);
  const width = right - left, height = bottom - top;

  const svg = svgElement("svg", { class: "native-chart", viewBox: `${left} ${top} ${width} ${height}`, role: "img",
    "aria-label": "Chart drawn from the paper's axes", style: `--native-width:${width}px` });

  if (overlay) underlay(svg, layout.plot, picture, box);

  const widths = layout.grid?.widths ?? {};
  const xTicks = layout.axes[xAxis.key].ticks ?? [], yTicks = layout.axes[yAxis.key].ticks ?? [];
  const gridded = value.grid?.printed !== false;
  // Under the gridlines, which show across a tint as printed.
  drawShapes(svg, value, layout);
  if (gridded) drawGrid(svg, layout, xTicks, yTicks);
  const filled = drawBars(svg, value, layout, xAxis, yAxis);
  // Gridlines painted after the bars show across the filled ones, as printed.
  if (gridded && filled.length) {
    const id = "chart-bars-" + Math.random().toString(36).slice(2), clip = svgElement("clipPath", { id }, svg);
    for (const rect of filled) svgElement("rect", rect, clip);
    drawGrid(svgElement("g", { "clip-path": `url(#${id})` }, svg), layout, xTicks, yTicks);
  }
  // The axes' lines and ticks run under the markers that stand on them.
  const strokes = printedWidth(widths.axis);
  // A broken axis runs through its zigzag, down to the number at its foot.
  const breakOf = (axis) => { const at = layout.axes[axis?.key]?.break; return at?.points?.length > 2 && at.points.every(point) ? at : null; };
  const yBreak = breakOf(yAxis), break2 = breakOf(right2);
  for (const [line, { points }] of [[yLine, yBreak ?? {}], [line2, break2 ?? {}]]) if (points)
    svgElement("polyline", { class: "axis", ...strokes, fill: "none", points: [[line[0][0], Math.min(line[0][1], line[1][1])], ...points, [line[0][0], Math.max(line[0][1], line[1][1])]].map(p => p.join(",")).join(" ") }, svg);
  // A y axis the paper leaves out (`undrawn`) keeps its numbers alone.
  const bareY = Boolean(layout.axes[yAxis.key].undrawn);
  for (const line of [xLine, ...(yBreak || bareY ? [] : [yLine]), ...(line2 && !break2 ? [line2] : [])]) svgElement("line", { class: "axis", ...strokes, x1: line[0][0], y1: line[0][1], x2: line[1][0], y2: line[1][1] }, svg);
  // Rules hanging from the x axis part its names.
  for (const [x, from, to] of (layout.axes[xAxis.key].dividers ?? []).filter(finite)) svgElement("line", { class: "axis", ...strokes, x1: x, y1: from, x2: x, y2: to }, svg);
  const ticks = svgElement("g", {}, svg);
  for (const series of value.series ?? []) if (series.kind === "box") {
    const style = layout.series?.[series.key] ?? {}, place = placer(yAxis, layout.axes[yAxis.key]?.ticks);
    if (place) drawBox(svgElement("g", { class: "series series-box", ...printedWidth(style.width) }, svg), series, style, place, true);
  }
  drawSeries(svg, value, layout, px, py);

  // Axes, then ticks and printed tick labels (category names on a bar chart;
  // a sketch's origin "0" without a tick mark, a sketch axis's printed scale with them).
  // Arrowheads where printed: min is the left or bottom end, max the right or top.
  const [xl, xr] = [Math.min(xLine[0][0], xLine[1][0]), Math.max(xLine[0][0], xLine[1][0])];
  const [yt, yb] = [Math.min(yLine[0][1], yLine[1][1]), Math.max(yLine[0][1], yLine[1][1])];
  for (const end of xArrows) arrowhead(svg, end === "max" ? xr + ARROW_REACH : xl - ARROW_REACH, xLine[0][1], end === "max" ? 1 : -1);
  for (const end of yArrows) arrowhead(svg, yLine[0][0], end === "max" ? yt - ARROW_REACH : yb + ARROW_REACH, end === "max" ? -1 : 1, true);
  const labels = svgElement("g", { class: "labels" }, svg);
  const label = (text, attributes) => { if (text != null && text !== "") svgElement("text", attributes, labels).textContent = text; };
  const xBase = xLine[0][1], yBase = yLine[0][0];
  // Where the axes cross at zero one "0" stands for both, below and left of
  // the crossing, however many the paper printed.
  const zeroAt = (axis, ticks, at) => (axis.ticks ?? []).findIndex((tick, i) => tick.label === "0" && Math.abs(ticks[i] - at) < 2);
  const xZero = zeroAt(xAxis, xTicks, yBase), yZero = zeroAt(yAxis, yTicks, xBase), oneZero = xZero >= 0 && yZero >= 0;
  (xAxis.ticks ?? []).forEach((tick, i) => {
    const x = xTicks[i];
    if (!Number.isFinite(x)) return;
    if (!sketch || xAxis.scale) svgElement("line", { class: "tick", ...strokes, x1: x, y1: xBase, x2: x, y2: xBase + TICK }, ticks);
    if (again) {
      svgElement("line", { class: "tick", ...strokes, x1: x, y1: y0, x2: x, y2: againTop }, ticks);
      label(tick.label, { class: "tick-label", x, y: againTop - 3, "text-anchor": "middle" });
    }
    // A y axis running on below the x axis has the number beside it, not over it.
    const crossed = Math.abs(x - yBase) < 2 && Math.max(yLine[0][1], yLine[1][1]) > xBase + TICK + 2;
    if (xSlant && !oneZero) label(tick.label, { class: "tick-label", x, y: xBase + xSlant.offset, "text-anchor": "middle", "dominant-baseline": "central", transform: `rotate(${xSlant.angle} ${x} ${xBase + xSlant.offset})` });
    else if (oneZero && i === xZero) label(tick.label, { class: "tick-label", x: x - TICK - 2, y: xBase + TICK + FONT, "text-anchor": "end" });
    else label(tick.label, { class: "tick-label", x: crossed ? x - 3 : x, y: xBase + TICK + FONT, "text-anchor": crossed ? "end" : "middle" });
  });
  (yAxis.ticks ?? []).forEach((tick, i) => {
    const y = yTicks[i];
    if (!Number.isFinite(y)) return;
    if (!bareY && (!sketch || yAxis.scale)) svgElement("line", { class: "tick", ...strokes, x1: yBase, y1: y, x2: yBase - TICK, y2: y }, ticks);
    if (!oneZero || i !== yZero) label(tick.label, { class: "tick-label", x: yBase - TICK - 2, y: y + FONT * 0.35, "text-anchor": "end" });
  });
  (right2?.ticks ?? []).forEach((tick, i) => {
    const y = layout.axes[right2.key].ticks?.[i];
    if (!Number.isFinite(y)) return;
    svgElement("line", { class: "tick", ...strokes, x1: line2[0][0], y1: y, x2: line2[0][0] + TICK, y2: y }, ticks);
    label(tick.label, { class: "tick-label", x: line2[0][0] + TICK + 2, y: y + FONT * 0.35, "text-anchor": "start" });
  });
  for (const [axis, own, side] of [[yAxis, layout.axes[yAxis.key]?.break, -1], [right2, break2, 1]]) if (own && Number.isFinite(own.at) && axis.break?.label) {
    const x = side < 0 ? yLine[0][0] : line2[0][0];
    svgElement("line", { class: "tick", ...strokes, x1: x, y1: own.at, x2: x + side * TICK, y2: own.at }, ticks);
    label(axis.break.label, { class: "tick-label", x: x + side * (TICK + 2), y: own.at + FONT * 0.35, "text-anchor": side < 0 ? "end" : "start" });
  }
  for (const y of (layout.axes[right2?.key]?.minor_ticks ?? []).filter(Number.isFinite))
    svgElement("line", { class: "tick minor-tick", ...strokes, x1: line2[0][0], y1: y, x2: line2[0][0] + TICK, y2: y }, ticks);
  // Unlabelled tick marks, as long as the labelled ones or shorter in the
  // printed proportion (tick_pt and minor_tick_pt).
  const minorTick = (lay) => {
    const total = (pt) => (finite(pt) && pt.length === 2 ? pt[0] + pt[1] : 0);
    return total(lay.tick_pt) > 0 && total(lay.minor_tick_pt) > 0 ? TICK * Math.min(1, total(lay.minor_tick_pt) / total(lay.tick_pt)) : TICK;
  };
  const xMinor = minorTick(layout.axes[xAxis.key]), yMinor = minorTick(layout.axes[yAxis.key]);
  for (const x of (layout.axes[xAxis.key].minor_ticks ?? []).filter(Number.isFinite))
    svgElement("line", { class: "tick minor-tick", ...strokes, x1: x, y1: xBase, x2: x, y2: xBase + xMinor }, ticks);
  for (const y of (layout.axes[yAxis.key].minor_ticks ?? []).filter(Number.isFinite))
    svgElement("line", { class: "tick minor-tick", ...strokes, x1: yBase, y1: y, x2: yBase - yMinor, y2: y }, ticks);
  for (const x of (layout.axes[xAxis.key].category_ticks ?? []).filter(Number.isFinite)) svgElement("line", { class: "tick", ...strokes, x1: x, y1: xBase, x2: x, y2: xBase + TICK }, ticks);
  for (const y of (layout.axes[yAxis.key].category_ticks ?? []).filter(Number.isFinite)) svgElement("line", { class: "tick", ...strokes, x1: yBase, y1: y, x2: yBase - TICK, y2: y }, ticks);
  // Names under the plot, where bars reach below the axis.
  const namesTop = layout.axes[xAxis.key].names_top;
  (xAxis.categories ?? []).forEach((category, i) => {
    const x = layout.axes[xAxis.key].categories?.[i];
    if (!Number.isFinite(x)) return;
    if (xSlant) {
      const y = xBase + (xSlant.start ?? xSlant.offset);
      label(category.label, { class: "category-label", x, y, "text-anchor": !xSlant.start ? "middle" : xSlant.angle < 0 ? "end" : "start", "dominant-baseline": "central", transform: `rotate(${xSlant.angle} ${x} ${y})` });
    } else folded[i].forEach((line, k) => label(line, { class: "category-label", x, y: (Number.isFinite(namesTop) ? namesTop : xBase + TICK) + FONT + k * (FONT + 1), "text-anchor": "middle" }));
  });
  // The braces that join the names of a set; one broken off at the plot's end is a half.
  const braces = (layout.axes[xAxis.key].braces ?? []).filter(finite), braceHigh = Math.max(0, ...braces.map(([, b, , d]) => d - b));
  for (const [a, b, c, d] of braces) {
    const half = d - b < 0.75 * braceHigh, h = Math.min(4, half ? d - b : (d - b) / 2), top = Math.max(b, namesTop + FONT + 3 || b), y = top + h, x = (a + c) / 2;
    svgElement("path", { class: "tick", ...strokes, fill: "none", d: `M${a} ${top}Q${a} ${y} ${a + h} ${y}` + (half ? `L${c} ${y}` : `L${x - h} ${y}Q${x} ${y} ${x} ${y + h}Q${x} ${y} ${x + h} ${y}L${c - h} ${y}Q${c} ${y} ${c} ${top}`) }, ticks);
  }
  // The title of each set of names, under them.
  (xAxis.sets ?? []).forEach((set, i) => {
    const box = layout.axes[xAxis.key].sets?.[i];
    if (finite(box) && box.length === 4) label(set.label, { class: "category-label", x: (box[0] + box[2]) / 2, y: Math.max(box[3] - FONT * 0.3, setsY), "text-anchor": "middle" });
  });
  (yAxis.categories ?? []).forEach((category, i) => {
    const y = layout.axes[yAxis.key].categories?.[i];
    if (!Number.isFinite(y)) return;
    if (ySlant) {
      const x = yBase - ySlant.offset;
      label(category.label, { class: "category-label", x, y, "text-anchor": "middle", "dominant-baseline": "central", transform: `rotate(${ySlant.angle} ${x} ${y})` });
    } else label(category.label, { class: "category-label", x: yBase - TICK - 2, y: y + FONT * 0.35, "text-anchor": "end" });
  });
  // A symbol is italic maths: a letter as italic text, anything else via MathJax.
  const symbolAt = (latex, x, y) => {
    if (/^\p{L}$/u.test(latex)) return label(latex, { class: "axis-symbol", x, y, "text-anchor": "middle", "font-style": "italic" });
    const holder = svgElement("foreignObject", { class: "axis-symbol", x: x - halfOf(latex), y: y - FONT, width: 2 * halfOf(latex), height: FONT + 4 }, svg);
    holder.append(mathElement(latex));
  };
  if (xEnd) symbolAt(xEnd, xLine[1][0] + 12 - FONT + halfOf(xEnd), xBase + FONT * 0.35);
  if (yEnd) symbolAt(yEnd, yBase, yt - yReach - 4);
  drawLegend(svg, value, layout, labels);
  for (const { text, parts, latex, middle, x, y, anchor } of names) {
    if (latex) {
      const wide = latex.length * FONT, holder = svgElement("foreignObject", { class: "axis-title", x: middle - wide / 2, y: y - 1.35 * FONT, width: wide, height: 2 * FONT }, svg), line = document.createElement("div");
      line.append(mathElement(latex));
      holder.append(line);
      continue;
    }
    const at = { class: "series-label", x, y, "text-anchor": anchor };
    if (!parts) label(text, at);
    else drawParts(svgElement("text", at, labels), parts);
  }
  // The printed lines from names to the lines they name.
  for (const ends of layout.leaders ?? []) if (Array.isArray(ends) && ends.length === 2 && ends.every(point))
    svgElement("line", { class: "leader", x1: ends[0][0], y1: ends[0][1], x2: ends[1][0], y2: ends[1][1] }, svg);
  drawMarks(svg, value, layout, px, py, labels, titles);
  drawShapes(svg, value, layout, labels);
  drawAnnotations(svg, value, layout, labels, titles);

  // Titles as printed: "quantity symbol / unit" ("mass m / kg"), "(unit)" or
  // "in unit" when so printed; the symbol and unit go through MathJax. A title
  // Peep could not split is shown as its printed text.
  const caption = (axis, attributes, transform, align, wrap) => {
    const lay = layout.axes[axis.key] ?? {}, symbol = axis.symbol && lay.symbol_at !== "end" ? axis.symbol : null;
    if (!axis.title && !axis.quantity && !symbol && !axis.unit) return;
    const holder = svgElement("foreignObject", { class: "axis-title", ...attributes }, svg);
    if (transform) holder.setAttribute("transform", transform);
    const text = document.createElement("div");
    if (align) text.style.textAlign = align;
    // A title printed on several lines breaks where the box is full.
    if (wrap) text.style.whiteSpace = "normal";
    appendAxisTitle(text, axis, lay);
    holder.append(text);
  };
  // A sketch's x title ends under the arrow, just below the axis, which may
  // cross at mid-height, clear of lines below it; a sketch x axis with a
  // printed scale has its title below its tick labels, as on any chart. One
  // printed about the middle of its axis stays centred.
  const xPlace = titles?.[xAxis.key]?.box, centred = finite(xPlace) && Math.abs((xPlace[0] + xPlace[2]) / 2 - (x0 + x1) / 2) < (x1 - x0) * 0.1;
  if (xOnward !== null) caption(xAxis, { x: xOnward, y: below + 2, width: titleLength(xAxis) + 2, height: FONT + 6 }, null, "left");
  else if (sketch && !xAxis.scale) caption(xAxis, { x: centred ? (x0 + x1 - xTitleWidth) / 2 : xr - (x1 - x0), y: below + 2, width: centred ? xTitleWidth : x1 - x0, height: FONT + 6 }, null, centred ? "center" : "right");
  else if (xAside) caption(xAxis, { x: xAside[0], y: (xAside[1] + xAside[3]) / 2 - (FONT + 6) / 2, width: titleLength(xAxis) + 4, height: FONT + 6 }, null, "left");
  else caption(xAxis, { x: (x0 + x1 - xTitleWidth) / 2, y: xTitleY, width: xTitleWidth, height: FONT + 6 });
  if (again?.title) caption(xAxis, { x: (x0 + x1 - xTitleWidth) / 2, y: againTop - 2 * FONT - 10, width: xTitleWidth, height: FONT + 6 });
  if (title2) caption(right2, { x: title2.x, y: title2.y, width: title2.width, height: title2.height }, null, "left", true);
  else if (right2) {
    const cx = place2?.rotated ? (place2.box[0] + place2.box[2]) / 2 : x1 + numbers2 + FONT, cy = place2?.rotated ? (place2.box[1] + place2.box[3]) / 2 : (y0 + y1) / 2;
    caption(right2, { x: cx - yTitleWidth / 2, y: cy - (FONT + 6) / 2, width: yTitleWidth, height: FONT + 6 }, `rotate(${place2?.rotated || 90} ${cx} ${cy})`);
  }
  if (yTitle && !("cx" in yTitle))
    caption(yAxis, { x: yTitle.x, y: yTitle.y, width: yTitle.width, height: yTitle.height }, null, yTitle.align, yTitle.wrap);
  else {
    const cx = yTitle?.cx ?? x0 - MARGIN.left + 8, cy = yTitle?.cy ?? (y0 + y1) / 2;
    caption(yAxis, { x: cx - yTitleWidth / 2, y: cy - (FONT + 6) / 2, width: yTitleWidth, height: FONT + 6 },
      `rotate(${yPlace?.rotated || -90} ${cx} ${cy})`);
  }
  return svg;
}
