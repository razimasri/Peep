// Live chart (schema/native-formats.md §8.3, D11 level 3). Host code: builds a
// working chart in the browser from a `chart` native object with Observable
// Plot (vendored, ISC, SVG output), loaded only when Live is first opened.
// It plots only what was read, in the printed axis ranges, with the printed
// tick labels and titles: hover and keyboard read-outs of each point or bar
// in the printed units, a legend that shows or hides series when there are
// several, and a "Show data" table of the plotted values. A sketch (axis
// fractions, no scale) shows its shape with no numeric read-out. The stored
// object is never changed: Live is a view. Number lines and `measurable`
// charts stay with the Native drawing (renderLiveChart returns null).
import { appendAxisTitle, drawnLine, placers } from "./chart.js";

let loading = null;
// d3 and Plot ship as UMD files (no build step): imported for their side
// effect, they set globalThis.d3 and then globalThis.Plot.
export function loadPlot() {
  loading ??= import("../vendor/d3-7.9.2/d3.min.js")
    .then(() => import("../vendor/plot-0.6.19/plot.umd.min.js"))
    .then(() => {
      if (!globalThis.Plot?.plot) throw new Error("Observable Plot did not load.");
      return globalThis.Plot;
    })
    .catch(error => { loading = null; throw error; });
  return loading;
}

const finite = list => Array.isArray(list) && list.every(Number.isFinite);
const point = p => Array.isArray(p) && p.length === 2 && finite(p);
const SUPERSCRIPT = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };

// A printed unit as plain text for read-outs and the data table:
// \pu{m s-1} → "m s⁻¹", \text{minutes} → "minutes", \% → "%".
export function plainUnit(latex) {
  if (!latex) return "";
  return String(latex)
    .replace(/\\pu\{([^{}]*)\}/g, (_, unit) => unit.replace(/\^?\{?(-?\d+)\}?(?=\s|$|\/|\))/g, (whole, power, offset, text) =>
      /[A-Za-zµΩ°)]/.test(text[offset - 1] ?? "") ? [...power].map(c => SUPERSCRIPT[c]).join("") : whole))
    .replace(/\\(?:text|mathrm|textrm|mathit)\{([^{}]*)\}/g, "$1")
    .replace(/\\%/g, "%").replace(/\\(?:,|;|!| )/g, " ").replace(/\\mu\b/g, "µ").replace(/\\circ\b|\^\{?\\circ\}?/g, "°")
    .replace(/\\Omega\b/g, "Ω").replace(/\\[a-zA-Z]+/g, "").replace(/[{}]/g, "").replace(/\s+/g, " ").trim();
}
const number = v => (Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(6))));
// A clock axis counts minutes after midnight: "14 30".
const clockTime = v => `${String(Math.floor(Math.round(v) / 60)).padStart(2, "0")} ${String(Math.round(v) % 60).padStart(2, "0")}`;
const withUnit = (v, unit) => typeof unit === "function" ? unit(v) : number(v) + (unit ? (unit.startsWith("%") ? "" : " ") + unit : "");
const axisName = (axis, fallback) => axis.title || axis.quantity
  || axis.symbol?.replace(/\\(?=l(?:n|g|og) )/, "").replace(/\^2$/, "²").replace(/\^3$/, "³") || axis.variable || fallback;

// Value at a page position along an axis, from its printed ticks (the inverse
// of chart.js placer): linear or log.
function inverse(axis, positions) {
  const ticks = (axis.ticks ?? []).map((tick, i) => [positions?.[i], tick.value]).filter(finite);
  if (ticks.length < 2) return null;
  const [[p0, v0], [p1, v1]] = [ticks[0], ticks.at(-1)];
  if (p1 === p0) return null;
  if (axis.scale === "log")
    return v0 > 0 && v1 > 0 ? p => 10 ** (Math.log10(v0) + (p - p0) * (Math.log10(v1) - Math.log10(v0)) / (p1 - p0)) : null;
  return p => v0 + (p - p0) * (v1 - v0) / (p1 - p0);
}
// Category units (0 at the first printed category centre, 1 at the next,
// extrapolated by the end step) at a page position: the inverse of chart.js
// categoryPlacer, so curves over categories and bar spans keep their places.
function categoryUnits(positions) {
  const n = positions?.length ?? 0;
  if (n < 2 || !finite(positions)) return null;
  return p => {
    const rising = positions[n - 1] > positions[0];
    let i = 0;
    while (i < n - 2 && (rising ? p > positions[i + 1] : p < positions[i + 1])) i++;
    return i + (p - positions[i]) / (positions[i + 1] - positions[i]);
  };
}

// How an axis maps into Plot: domain (the printed extent of the plot box when
// the layout has it), ticks and their printed labels, and a page-to-value
// function for bar spans. Plot's y runs up, the page's down.
function axisScale(axis, layout, vertical) {
  const lay = layout.axes?.[axis.key] ?? {}, plot = layout.plot;
  const edges = vertical ? [plot[3], plot[1]] : [plot[0], plot[2]];
  if (axis.scale === "categorical") {
    const n = axis.categories?.length ?? 0, toUnits = categoryUnits(lay.categories);
    const domain = toUnits ? edges.map(toUnits) : vertical ? [n - 0.5, -0.5] : [-0.5, n - 0.5];
    const labels = new Map((axis.categories ?? []).map((c, i) => [i, c.label ?? ""]));
    return { categorical: true, domain, ticks: [...labels.keys()], label: i => labels.get(i) ?? "", toUnits, type: "linear" };
  }
  const at = inverse(axis, lay.ticks), values = (axis.ticks ?? []).map(t => t.value).filter(Number.isFinite);
  let domain = at ? edges.map(at) : [Math.min(axis.min ?? Infinity, ...values), Math.max(axis.max ?? -Infinity, ...values)];
  if (!finite(domain) || domain[0] === domain[1]) return null;
  const labels = new Map((axis.ticks ?? []).filter(t => Number.isFinite(t.value)).map(t => [t.value, t.label ?? number(t.value)]));
  return { domain, ticks: [...labels.keys()], label: v => labels.get(v) ?? number(axis.mirrored ? Math.abs(v) : v), toValue: at, type: axis.scale === "log" ? "log" : "linear" };
}

// A sketch's axes in fractions (0 at the origin, 1 at each axis line's far
// end, as extraction measured them), with any printed tick at its fraction.
function sketchScales(value, layout, xAxis, yAxis) {
  const xLine = layout.axes?.[xAxis.key]?.line, yLine = layout.axes?.[yAxis.key]?.line;
  if (!xLine?.every(point) || !yLine?.every(point)) return null;
  const origin = [yLine[0][0], xLine[0][1]];
  const far = [Math.max(xLine[0][0], xLine[1][0]), Math.min(yLine[0][1], yLine[1][1])];
  if (!(far[0] > origin[0] && origin[1] > far[1])) return null;
  const toFraction = [p => (p - origin[0]) / (far[0] - origin[0]), p => (origin[1] - p) / (origin[1] - far[1])];
  return [xAxis, yAxis].map((axis, k) => {
    const positions = layout.axes[axis.key]?.ticks ?? [], labels = new Map();
    (axis.ticks ?? []).forEach((tick, i) => { if (Number.isFinite(positions[i])) labels.set(toFraction[k](positions[i]), tick.label ?? ""); });
    return { sketch: true, toFraction: toFraction[k], domain: [0, 1], ticks: [...labels.keys()], label: f => labels.get(f) ?? "", type: "linear" };
  });
}

// A population pyramid's amounts run both ways from 0: the left side is
// plotted below 0, and every label and read-out gives the amount itself.
function pyramidScale(value, xAxis) {
  const labels = new Map(xAxis.ticks.map(t => [t.value, t.label])), amounts = value.series.flatMap(s => s.bars.map(b => b.value));
  const most = Math.max(...amounts, ...labels.keys()), ticks = [...labels.keys()].filter(v => v > 0);
  return most > 0 ? { domain: [-most, most], ticks: [...ticks.map(v => -v).reverse(), 0, ...ticks], label: v => labels.get(Math.abs(v)) ?? number(Math.abs(v)), type: "linear" } : null;
}

const SYMBOLS = { cross: "times", plus: "plus", circle: "circle", dot: "circle", square: "square", triangle: "triangle", diamond: "diamond" };

// Series colours: one series in the sheet's ink, as printed; several in the
// sheet's --live-series-N slots (paper.css), always with their printed
// marker shape or line style as well, so colour is never the only cue.
function seriesColours(series) {
  const style = getComputedStyle(document.documentElement);
  // Points and the line through them under one name in the key share a colour.
  const slots = series.map((item, i) => (item.series.label ? series.findIndex(other => other.series.label === item.series.label) : i));
  return slots.map(i => (series.length < 2 ? "currentColor"
    : style.getPropertyValue(`--live-series-${(i % 8) + 1}`).trim() || "currentColor"));
}

// A line or curve as Native draws it (its printed positions, smoothly joined),
// in plot units. The read-outs keep the values that were read.
function drawnRows(value, series, xs, ys) {
  const place = placers(value), at = [xs, ys].map((scale, k) => {
    if (scale.categorical) return scale.toUnits;
    const [p0, p1] = [1, 10].map(place[k] ?? (() => NaN)), log = scale.type === "log";
    return p => log ? 10 ** ((p - p0) / (p1 - p0)) : 1 + 9 * (p - p0) / (p1 - p0);
  });
  const rows = at.every(Boolean) ? drawnLine(value, series, place).map(p => [at[0](p[0]), at[1](p[1])]) : [];
  return rows.length > 1 && rows.every(finite) ? rows : series.points.filter(point);
}

// The readable marks of the chart: each series' points and bars as data rows
// in plot units, with a read-out line in the printed units. Nothing unread is
// added; a sketch keeps only what is placed in axis fractions, with no values.
function readSeries(value, layout, xAxis, yAxis, xs, ys) {
  const sketch = value.kind === "sketch", flat = (ys.categorical && !xs.categorical) || (value.series ?? []).some(s => s.kind === "bars" && s.category_axis === yAxis.key);
  const numeric = flat ? xs : ys, across = flat ? ys : xs;
  const names = [axisName(xAxis, "x"), axisName(yAxis, "y")], units = [xAxis.clock ? clockTime : plainUnit(xAxis.unit), plainUnit(yAxis.unit)];
  const all = (value.series ?? []).filter(s => !sketch || (s.coordinates === "axis_fraction" && ["line", "curve", "points"].includes(s.kind)))
    .sort((a, b) => (sketch ? (a.kind === "points") - (b.kind === "points") : 0));
  const freeBars = all.filter(s => s.kind === "bars" && !(s.bars ?? []).some(b => b.from != null && !("height" in b)));
  // Bars stand on 0, or on the axis end nearer 0 when 0 is off the scale.
  const [lo, hi] = [Math.min(...numeric.domain), Math.max(...numeric.domain)];
  const base = Math.min(hi, Math.max(lo, 0));
  return all.map((series, index) => {
    const style = layout.series?.[series.key] ?? {}, name = series.label || `Series ${index + 1}`;
    const errors = Array.isArray(series.errors) ? series.errors : [];
    const out = { series, style, name, index, kind: series.kind, rows: [] };
    if (series.kind === "bars") {
      (series.bars ?? []).forEach((bar, i) => {
        let span, top, from;
        const away = series.side === "left" ? -1 : 1; // a pyramid's left side
        if ("height" in bar) { // histogram: class boundaries on a linear axis
          span = [bar.from, bar.to]; top = bar.height; from = base;
        } else {
          const at = (flat ? yAxis : xAxis).categories?.findIndex(c => c.label === bar.category || c.key === bar.category) ?? -1;
          const printed = style.bars?.[i], toUnits = across.toUnits;
          if (series.side) span = [at - 0.45, at + 0.45];
          else if (finite(printed) && printed.length === 2 && toUnits) span = printed.map(toUnits);
          else if (at >= 0) {
            const k = freeBars.indexOf(series), n = freeBars.length;
            span = k >= 0 && n > 1 ? [at - 0.4 + (0.8 * k) / n, at - 0.4 + (0.8 * (k + 1)) / n] : [at - 0.4, at + 0.4];
          }
          top = away * bar.value; from = bar.from ?? base;
        }
        if (!finite(span) || !Number.isFinite(top) || !Number.isFinite(from)) return;
        const label = Number.isFinite(bar.at) ? withUnit(bar.at, flat ? units[1] : units[0]) : "height" in bar ? `${number(bar.from)}–${withUnit(bar.to, flat ? units[1] : units[0])}` : bar.category ?? "";
        const unit = flat ? units[0] : units[1], numericName = flat ? names[0] : names[1];
        const error = errors[i];
        const lines = [`${name}`, label, bar.from != null && !("height" in bar)
          ? `${numericName}: from ${withUnit(from, unit)} to ${withUnit(top, unit)}` : `${numericName}: ${withUnit(away * top, unit)}`];
        if (Array.isArray(error) && error.some(Number.isFinite))
          lines.push(`error bar: ${error.map(v => (Number.isFinite(v) ? withUnit(v, unit) : "—")).join(" to ")}`);
        out.rows.push({ a0: Math.min(...span), a1: Math.max(...span), v0: from, v1: top, mid: (span[0] + span[1]) / 2,
          error: Array.isArray(error) ? error : null, text: lines.join("\n"), cells: [label, from !== base ? number(from) : null, number(away * top), errorCell(error)] });
      });
      out.flat = flat;
      return out;
    }
    if (series.kind === "line" || series.kind === "curve") out.drawn = drawnRows(value, series, xs, ys);
    (series.points ?? []).forEach((p, i) => {
      if (!point(p)) return;
      const error = errors[i];
      if (sketch) { out.rows.push({ x: p[0], y: p[1] }); return; }
      // A coordinate along a category axis is a place, not a value: read out
      // only the numeric one.
      // A mirrored axis counts both ways from its 0: its values carry no sign.
      const across = xAxis.mirrored ? Math.abs(p[0]) : p[0];
      const parts = [xs.categorical ? null : `${names[0]}: ${withUnit(across, units[0])}`, ys.categorical ? null : `${names[1]}: ${withUnit(p[1], units[1])}`].filter(Boolean);
      if (Array.isArray(error) && error.some(Number.isFinite))
        parts.push(`error bar: ${error.map(v => (Number.isFinite(v) ? withUnit(v, units[1]) : "—")).join(" to ")}`);
      out.rows.push({ x: p[0], y: p[1], error: Array.isArray(error) ? error : null, text: [name, ...parts].join("\n"),
        cells: [xs.categorical ? null : xAxis.clock ? clockTime(p[0]) : number(across), ys.categorical ? null : number(p[1]), errorCell(error)] });
    });
    return out;
  }).filter(s => s.rows.length);
}
const errorCell = error => (Array.isArray(error) && error.some(Number.isFinite) ? error.map(v => (Number.isFinite(v) ? number(v) : "—")).join(" to ") : null);

// Arrows and guides, and on a sketch the names of its points, levels and marks
// where they are printed, in axis fractions.
function sketchMarks(Plot, value, layout, xs, ys) {
  const out = [], names = [];
  const name = (text, box) => {
    if (text && finite(box) && box.length === 4) names.push([xs.toFraction((box[0] + box[2]) / 2), ys.toFraction((box[1] + box[3]) / 2), String(text)]);
  };
  for (const mark of value.marks ?? []) {
    const at = (mark.points ?? []).filter(point), lay = layout.marks?.[mark.key] ?? {};
    if (at.length < 2) continue;
    out.push(Plot.line(at, { stroke: "currentColor", strokeWidth: 1, strokeDasharray: lay.dashed === "dotted" ? "1 3" : lay.dashed ? "4 3" : undefined }));
    for (const [to, from] of [mark.heads?.includes("end") && [at.at(-1), at.at(-2)], mark.heads?.includes("start") && [at[0], at[1]]].filter(Boolean))
      out.push(Plot.arrow([to], { x1: from[0], y1: from[1], x2: to[0], y2: to[1], stroke: "currentColor", strokeWidth: 1, headLength: 8 }));
    name(mark.label, lay.label);
  }
  // Names on a chart with scales are placed by its values (shapeMarks).
  if (value.kind !== "sketch") return out;
  for (const note of value.annotations ?? []) name(note.label_ref, layout.annotations?.[note.key]?.label);
  if (names.length) out.push(Plot.text(names, { x: "0", y: "1", text: "2" }));
  return out;
}

// Shapes and shaded regions, and the names of shapes and points of a chart
// with scales, where they are printed.
function shapeMarks(Plot, value, layout, xs, ys) {
  const out = [], names = [];
  const name = (text, box) => {
    if (text && finite(box) && box.length === 4 && xs.toValue && ys.toValue)
      names.push([xs.toValue((box[0] + box[2]) / 2), ys.toValue((box[1] + box[3]) / 2), String(text)]);
  };
  for (const shape of value.shapes ?? []) {
    const at = (shape.points ?? []).filter(point), lay = layout.shapes?.[shape.key] ?? {};
    if (at.length < 3) continue;
    out.push(Plot.line([...at, at[0]], { fill: shape.filled ? "currentColor" : "none", fillOpacity: 0.15, stroke: shape.outlined ? "currentColor" : "none", strokeWidth: 1.5 }));
    name(shape.label, lay.label);
  }
  for (const note of value.annotations ?? []) name(note.label_ref, layout.annotations?.[note.key]?.label);
  if (names.length) out.push(Plot.text(names, { x: "0", y: "1", text: "2" }));
  return out;
}

// Plot marks for the shown series.
function marks(Plot, read, shown, colours, xs, ys, gridded) {
  const out = [];
  if (gridded && !xs.sketch) out.push(Plot.gridX(xs.categorical || gridded === "level" ? [] : xs.ticks), Plot.gridY(ys.categorical ? [] : ys.ticks));
  // Error caps a small share of the axis across (scaled for a log axis).
  const cap = (scale, v, sign) => scale.type === "log" ? v * (1 + sign * 0.02)
    : v + sign * Math.abs(scale.domain[1] - scale.domain[0]) * 0.008;
  const tips = [];
  for (const item of read) {
    if (!shown.has(item.series.key)) continue;
    const colour = xs.sketch && item.kind === "points" ? "currentColor" : colours[item.index], style = item.style;
    if (item.kind === "bars") {
      const f = item.flat;
      const rect = f ? { y1: "a0", y2: "a1", x1: "v0", x2: "v1" } : { x1: "a0", x2: "a1", y1: "v0", y2: "v1" };
      const fill = /^#[0-9a-f]{6}$/i.test(style.fill ?? "") && colours.length < 2 ? style.fill : colour;
      out.push(Plot.rect(item.rows, { ...rect, fill, fillOpacity: colours.length < 2 && !style.fill ? 0.15 : 0.85,
        stroke: "currentColor", strokeWidth: 0.75, title: "text", tip: { fontSize: 12, lineHeight: 1.3 }, inset: 0.5 }));
      const withError = item.rows.filter(r => r.error);
      for (const r of withError) {
        const [lo, hi] = r.error.map(v => (Number.isFinite(v) ? v : r.v1));
        out.push(f ? Plot.ruleY([r], { y: "mid", x1: () => lo, x2: () => hi }) : Plot.ruleX([r], { x: "mid", y1: () => lo, y2: () => hi }));
        for (const v of r.error.filter(Number.isFinite))
          out.push(f ? Plot.ruleX([r], { x: () => v, y1: () => r.mid - 0.08, y2: () => r.mid + 0.08 })
            : Plot.ruleY([r], { y: () => v, x1: () => r.mid - 0.08, x2: () => r.mid + 0.08 }));
      }
      continue;
    }
    const dash = style.dashed === "dotted" ? "0 3" : style.dashed ? (finite(style.dash) ? style.dash.map(v => v * 1.5).join(" ") : "5 3") : undefined;
    if (item.kind === "line" || item.kind === "curve")
      out.push(Plot.line(item.drawn, { x: "0", y: "1", stroke: colour, strokeWidth: 2, strokeDasharray: dash }));
    if (item.kind === "points") {
      for (const r of item.rows.filter(r => r.error)) {
        const [lo, hi] = r.error.map(v => (Number.isFinite(v) ? v : r.y));
        out.push(Plot.ruleX([r], { x: "x", y1: () => lo, y2: () => hi, stroke: colour }));
        for (const v of r.error.filter(Number.isFinite))
          out.push(Plot.ruleY([r], { y: () => v, x1: () => cap(xs, r.x, -1), x2: () => cap(xs, r.x, 1), stroke: colour }));
      }
      const filled = item.series.marker === "dot" || /^#[0-9a-f]{6}$/i.test(style.fill ?? "");
      out.push(Plot.dot(item.rows, { x: "x", y: "y", r: 4, symbol: SYMBOLS[item.series.marker] ?? "circle",
        stroke: colour, strokeWidth: 1.5, fill: filled ? colour : "none" }));
    }
    if (!xs.sketch) tips.push(...item.rows);
  }
  // One hover read-out for every shown point, line and curve point.
  if (tips.length) out.push(Plot.tip(tips, Plot.pointer({ x: "x", y: "y", title: "text", fontSize: 12, lineHeight: 1.3 })));
  // Axis lines where the axes cross (value 0 when in range, else the edge).
  const along = (scale, at) => (scale.domain[0] <= at && at <= scale.domain[1]) || (scale.domain[1] <= at && at <= scale.domain[0]) ? at : scale.domain[0];
  out.push(Plot.ruleY([ys.categorical || ys.type === "log" ? ys.domain[0] : along(ys, 0)]),
    Plot.ruleX([xs.categorical || xs.type === "log" ? xs.domain[0] : along(xs, 0)]));
  return out;
}

// The figure: titles (MathJax where printed with symbols or units), the
// plot, a legend for several series, a read-out line and "Show data".
// object: a block.native chart (Live lays it out afresh, not in page points).
// Resolves to an element, or null when this chart stays with Native.
export async function renderLiveChart(object) {
  const value = object?.value, layout = value?.layout;
  if (!layout || !finite(layout.plot) || layout.plot.length !== 4 || value.kind === "number_line" || value.series?.some(series => series.kind === "box") || value.measurable || (value.axes ?? []).some(axis => axis.side === "right" || axis.break) || (value.series ?? []).some(series => series.kind === "area")) return null;
  const axisOf = o => (value.axes ?? []).find(a => a.orientation === o), xAxis = axisOf("x"), yAxis = axisOf("y");
  if (!xAxis || !yAxis) return null;
  const sketch = value.kind === "sketch", pyramid = value.kind === "pyramid";
  const scales = pyramid ? [pyramidScale(value, xAxis), axisScale(yAxis, layout, true)] : sketch ? sketchScales(value, layout, xAxis, yAxis) : [axisScale(xAxis, layout, false), axisScale(yAxis, layout, true)];
  if (!scales || !scales.every(Boolean)) return null;
  const [xs, ys] = scales;
  const read = readSeries(value, layout, xAxis, yAxis, xs, ys);
  const Plot = await loadPlot();

  const root = document.createElement("div");
  root.className = "live-chart";
  const yTitle = document.createElement("div"), xTitle = document.createElement("div");
  yTitle.className = "live-axis-title live-y-title";
  xTitle.className = "live-axis-title live-x-title";
  appendAxisTitle(yTitle, yAxis, layout.axes?.[yAxis.key]);
  appendAxisTitle(xTitle, xAxis, layout.axes?.[xAxis.key]);
  const holder = document.createElement("div");
  holder.className = "live-plot";
  holder.tabIndex = 0;
  holder.setAttribute("role", "group");
  const readout = document.createElement("p");
  readout.className = "live-readout muted";
  readout.setAttribute("aria-live", "polite");
  const named = (axis, fallback) => [axisName(axis, fallback), plainUnit(axis.unit)].filter(Boolean).join(" / ");
  holder.setAttribute("aria-label", sketch ? `Sketch graph of ${named(yAxis, "y")} against ${named(xAxis, "x")}: shape only, no scale`
    : `Chart of ${named(yAxis, "y")} against ${named(xAxis, "x")}. Use the arrow keys to read each point or bar.`);

  // Width from the printed plot (page points to CSS pixels), within reason;
  // height keeps the printed proportion.
  const [x0, y0, x1, y1] = layout.plot;
  const longest = Math.max(0, ...(xs.categorical ? xAxis.categories.map(c => String(c.label ?? "").length) : [0]));
  const plotWidth = Math.max(280, Math.min(600, (x1 - x0) * 4 / 3));
  const crowded = xs.categorical && longest * 7 > plotWidth / Math.max(1, xAxis.categories.length);
  const marginLeft = 12 + 7 * Math.max(2, ...(ys.categorical ? yAxis.categories.map(c => String(c.label ?? "").length) : ys.ticks.map(t => ys.label(t).length)));
  const marginBottom = crowded ? 20 + Math.min(120, longest * 5) : 30;
  // A pyramid's ages each keep a line of their own.
  const plotHeight = Math.max(pyramid ? 17 * yAxis.categories.length : 160, Math.min(520, plotWidth * (y1 - y0) / (x1 - x0)));
  // Room for a sketch's names printed right of the plot ("NOT TO SCALE").
  const marginRight = Math.max(16, ...(sketch && xs.toFraction ? [...(value.annotations ?? []).map(note => [note.label_ref, value.layout?.annotations?.[note.key]?.label]),
    ...(value.marks ?? []).map(mark => [mark.label, value.layout?.marks?.[mark.key]?.label])] : [])
    .filter(([text, box]) => text && finite(box) && box.length === 4).map(([text, box]) => (xs.toFraction((box[0] + box[2]) / 2) - 1) * plotWidth + String(text).length * 3.6 + 6));
  const shown = new Set(read.map(s => s.series.key));
  const colours = seriesColours(read);
  // Gridlines printed one way only (a spacing of 0 the other way) stay so.
  const gridded = value.grid?.printed !== false && (value.layout?.grid?.minor_pt?.[0] === 0 ? "level" : true);
  let svg = null, marksList = [], focus = -1;

  const scale = (s, extra) => ({ type: s.type, domain: s.domain, ticks: s.ticks, tickFormat: s.label, label: null, nice: false, ...extra });
  const draw = () => {
    const next = Plot.plot({
      width: plotWidth + marginLeft + marginRight, height: plotHeight + marginBottom + 12,
      marginLeft, marginBottom, marginTop: 12, marginRight,
      style: { background: "transparent", color: "currentColor", fontSize: "12px", fontFamily: "inherit", overflow: "visible" },
      x: scale(xs, crowded ? { tickRotate: -35 } : {}), y: scale(ys),
      marks: [...shapeMarks(Plot, value, layout, xs, ys), ...marks(Plot, read, shown, colours, xs, ys, gridded), ...sketchMarks(Plot, value, layout, xs, ys)],
    });
    next.setAttribute("aria-hidden", "true");
    if (svg) svg.replaceWith(next); else holder.append(next);
    svg = next;
    marksList = sketch ? [] : read.filter(s => shown.has(s.series.key)).flatMap(s => s.rows.map(r => ({ r, s })));
    focus = -1;
    readout.textContent = "";
  };
  draw();

  // Keyboard read-out: arrow keys step through the shown points and bars,
  // ringing each on the chart and saying its values in the printed units.
  holder.addEventListener("keydown", event => {
    if (!marksList.length) return;
    const moves = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, Home: -Infinity, End: Infinity };
    if (!(event.key in moves)) return;
    event.preventDefault();
    const step = moves[event.key];
    focus = step === -Infinity ? 0 : step === Infinity ? marksList.length - 1
      : (focus + step + marksList.length) % marksList.length;
    const { r, s } = marksList[focus];
    readout.textContent = r.text.replace(/\n/g, " · ");
    svg.querySelector(".live-focus")?.remove();
    const [cx, cy] = s.kind === "bars" ? (s.flat ? [r.v1, r.mid] : [r.mid, r.v1]) : [r.x, r.y];
    const px = svg.scale("x").apply(cx), py = svg.scale("y").apply(cy);
    if (!Number.isFinite(px) || !Number.isFinite(py)) return;
    const ring = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    Object.entries({ class: "live-focus", cx: px, cy: py, r: 8 }).forEach(([k, v]) => ring.setAttribute(k, v));
    svg.append(ring);
  });
  holder.addEventListener("blur", () => svg.querySelector(".live-focus")?.remove());

  if (pyramid && value.title) {
    const title = document.createElement("div");
    title.className = "live-axis-title";
    title.textContent = value.title;
    root.append(title);
  }
  root.append(yTitle, holder, xTitle);
  // Several series: a legend whose buttons show or hide each one.
  // A sketch's dots are named on it, not in the legend.
  const listed = read.filter(item => !sketch || item.kind !== "points");
  if (listed.length > 1) {
    const legend = document.createElement("div");
    legend.className = "live-legend";
    legend.setAttribute("role", "group");
    legend.setAttribute("aria-label", value.legend?.title || "Series");
    for (const item of listed) {
      // One name in the key is one button, for its points and its line.
      const alike = read.filter(other => item.series.label && other.series.label === item.series.label);
      if (alike.length && alike[0] !== item) continue;
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.setAttribute("aria-pressed", "true");
      const swatch = document.createElement("span");
      swatch.className = "live-swatch" + (item.kind === "bars" ? " live-swatch-bar" : item.kind === "points" ? " live-swatch-point" : "");
      swatch.style.color = colours[item.index];
      toggle.append(swatch, item.name);
      toggle.title = "Show or hide this series";
      toggle.addEventListener("click", () => {
        const on = !shown.has(item.series.key);
        for (const { series } of alike.length ? alike : [item]) if (on) shown.add(series.key); else shown.delete(series.key);
        toggle.setAttribute("aria-pressed", String(on));
        draw();
      });
      legend.append(toggle);
    }
    root.append(legend);
  }
  root.append(readout);
  root.append(dataTable(read, xAxis, yAxis, xs, ys, sketch, value.shapes));
  return root;
}

// "Show data": the plotted values of each series as a table, in the printed
// units; a sketch says it has no scale and gives its described shape.
function dataTable(read, xAxis, yAxis, xs, ys, sketch, shapes = []) {
  const details = document.createElement("details");
  details.className = "live-data";
  const summary = document.createElement("summary");
  summary.textContent = sketch ? "About this sketch" : "Show data";
  details.append(summary);
  const add = (tag, text, parent) => { const node = document.createElement(tag); node.textContent = text; parent.append(node); return node; };
  if (sketch) {
    add("p", "A sketch graph: its axes have no scale, so it shows a shape, not values.", details);
    for (const item of read) if (item.series.shape) add("p", `${read.length > 1 || item.series.label ? item.name + ": " : ""}${item.series.shape}.`, details);
    return details;
  }
  shapes.forEach((shape, i) => {
    const corners = (shape.points ?? []).filter(point).map(p => `(${p.map(number).join(", ")})`).join(", ");
    add("p", `${shape.filled && !shape.outlined ? "Shaded region" : "Shape"} ${shape.label || i + 1}${shape.curved ? "." : `: corners ${corners}.`}`, details);
  });
  const head = (axis, fallback) => [axisName(axis, fallback), plainUnit(axis.unit)].filter(Boolean).join(" / ");
  for (const item of read) {
    const wrap = document.createElement("div");
    wrap.className = "table-scroll";
    const table = document.createElement("table");
    if (read.length > 1 || item.series.label) add("caption", item.name, table);
    const bars = item.kind === "bars", numericAxis = bars && item.flat ? xAxis : yAxis;
    const columns = bars ? [item.series.bars?.some(b => "height" in b) ? head(xAxis, "class") : "category", "from", head(numericAxis, "value"), "error bar"]
      : [xs.categorical ? null : head(xAxis, "x"), ys.categorical ? null : head(yAxis, "y"), "error bar"];
    const used = columns.map((c, k) => c != null && item.rows.some(r => r.cells[k] != null));
    const row = add("tr", "", add("thead", "", table));
    columns.forEach((c, k) => { if (used[k]) add("th", c, row).scope = "col"; });
    const body = add("tbody", "", table);
    for (const r of item.rows) {
      const tr = add("tr", "", body);
      r.cells.forEach((c, k) => { if (used[k]) add("td", c ?? "", tr); });
    }
    wrap.append(table);
    details.append(wrap);
  }
  return details;
}
