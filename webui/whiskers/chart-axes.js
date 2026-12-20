// Native chart axes (schema/native-formats.md §5): the axes, numeric ticks,
// captions and printed grid of a written graph, from its labels and strokes,
// or the single axis of a number line.
// Pure: geometry in, a "chart" value out. Any rule that fails gives null; a
// plotted line or points make the reading partial, never a guess.
import { headerQuantity, unitOnly } from "./quantities.js";
import { lineSegments } from "./written-tables.js";

const NUMBER = /^([−–-])?(\d+)(?:\.(\d+))?$/;
const round = (value, places = 3) => Math.round(value * 10 ** places) / 10 ** places;
const union = (boxes) => [
  Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])),
  Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3])),
];
const number = (text) => {
  const match = NUMBER.exec(String(text).trim());
  if (!match || match[2].length + (match[3]?.length ?? 0) > 12) return null;
  const places = match[3]?.length ?? 0;
  return { int: Number(match[2] + (match[3] ?? "")) * (match[1] ? -1 : 1), places };
};
// The canonical decimal string of an integer scaled by 10^places.
function decimal(int, places) {
  const digits = String(Math.abs(int)).padStart(places + 1, "0");
  const text = places ? digits.slice(0, -places) + "." + digits.slice(-places) : digits;
  return (int < 0 ? "-" : "") + (text.includes(".") ? text.replace(/\.?0+$/, "") : text);
}
// A caption's unit: an SI unit as \pu{…}, a percentage as \%, and, where the
// caption's form says it is the unit (after "quantity /", or under a fraction
// bar), up to three words ("arbitrary units", "counts / min") as \text{…}.
const captionUnit = (text, words) => {
  const value = text.trim();
  if (value === "%") return "\\%";
  return unitOnly(value) ?? (words && /^\p{L}+(?:\s*\/\s*\p{L}+|\s+\p{L}+){0,2}$/u.test(value)
    ? "\\text{" + value.replace(/\s*\/\s*/g, "/") + "}" : null);
};
// "speed m / s" may be speed in m/s or a symbol m in s: a quantity ending in a
// word that is itself a unit leaves the split unknown.
const ambiguous = (quantity) => /\s/.test(quantity) && unitOnly(quantity.split(/\s+/).at(-1)) !== null;
const parseCaption = (text) => {
  const value = text.trim(), whole = captionUnit(value, false);
  if (whole) return { unit: whole };
  const found = headerQuantity(value);
  if (found) return ambiguous(found.quantity) ? null : found;
  const bracket = /^(.*?\p{L}.*?)\s*[(\[]\s*([^()\[\]]+?)\s*[)\]]$/u.exec(value),
    unit = bracket && unitOnly(bracket[2]);
  if (unit) return { quantity: bracket[1].trim(), unit };
  const bare = /^[(\[]\s*([^()\[\]]+?)\s*[)\]]$/.exec(value),
    inner = bare && unitOnly(bare[1]);
  if (inner) return { unit: inner };
  const slash = /^(.*?\p{L}.*?)\s*\/\s*(.+)$/u.exec(value),
    other = slash && captionUnit(slash[2], true);
  return other && !ambiguous(slash[1].trim()) ? { quantity: slash[1].trim(), unit: other } : null;
};
// Words over a unit with nothing else: one to six words, no slash.
const QUANTITY_WORDS = /^(?=.*\p{L})[\p{L}\p{N}-]+(?:\s+[\p{L}\p{N}-]+){0,5}$/u;

// Fit the labelled values (scaled integers) to positions along one axis.
function fit(candidates, tolerance) {
  const sorted = [...candidates].sort((a, b) => a.int - b.int);
  if (sorted.length < 3 || sorted.some((c, i) => i && c.int === sorted[i - 1].int)) return null;
  let scale = "linear";
  const diff = sorted[1].int - sorted[0].int;
  if (!sorted.every((c, i) => !i || c.int - sorted[i - 1].int === diff)) {
    if (!sorted.every((c, i) => c.int > 0 && (!i || i === sorted.length - 1 ||
      sorted[i + 1].int * sorted[i - 1].int === c.int ** 2))) return null;
    scale = "log";
  }
  const u = (c) => (scale === "log" ? Math.log10(c.int) : c.int),
    first = sorted[0], last = sorted.at(-1),
    slope = (last.pos - first.pos) / (u(last) - u(first));
  const error = Math.max(...sorted.map((c) => Math.abs(c.pos - (first.pos + slope * (u(c) - u(first))))));
  return error <= tolerance ? { sorted, scale, u, first, slope, step: diff, error } : null;
}

// The heaviest stroke weight that forms a single pair of meeting axes, then the
// next lighter: a plotted line can be heavier than the axes it is drawn on.
export function chartAxes(input) {
  const widths = [...new Set(input.segments.filter((s) =>
    Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) >= 30).map((s) => Math.round(s.width * 20) / 20))]
    .sort((a, b) => b - a);
  for (const width of widths.slice(0, 3)) {
    const found = readChart(input, width);
    if (found) return found;
  }
  return readNumberLine(input);
}

// A number line (kind number_line, one axis): a horizontal line with evenly
// spaced ticks standing on it, three or more numeric labels under them in an
// arithmetic progression, and an arrowhead at one end or both. A long vertical
// stroke meeting it (a graph whose y axis was not read) or a parallel line of
// the same extent (a ruler's other edge) gives null, as does more than one
// such line. Marks on it are chart-series.js's.
function readNumberLine({ box, page, labels, segments, foreign = [] }) {
  const horizontal = [], vertical = [];
  segments.forEach((s, index) => {
    const [dx, dy] = [s.b[0] - s.a[0], s.b[1] - s.a[1]];
    if (Math.abs(dy) <= 0.3 && Math.abs(dx) >= 0.5)
      horizontal.push({ index, at: (s.a[1] + s.b[1]) / 2, lo: Math.min(s.a[0], s.b[0]), hi: Math.max(s.a[0], s.b[0]), width: s.width, dashed: s.dashed });
    else if (Math.abs(dx) <= 0.3 && Math.abs(dy) >= 1)
      vertical.push({ index, at: (s.a[0] + s.b[0]) / 2, lo: Math.min(s.a[1], s.b[1]), hi: Math.max(s.a[1], s.b[1]) });
  });
  // Collinear pieces of one weight join across dash gaps.
  const lines = [];
  for (const s of [...horizontal].sort((a, b) => a.lo - b.lo)) {
    const line = lines.find((l) => Math.abs(l.at - s.at) <= 0.3 && Math.abs(l.width - s.width) <= 0.05 && s.lo <= l.hi + 6);
    if (line) {
      line.dashed ||= s.dashed || s.lo > line.hi + 1;
      line.hi = Math.max(line.hi, s.hi);
      line.indices.push(s.index);
    } else lines.push({ ...s, indices: [s.index] });
  }
  const sized = labels.map((label) => {
    const lineBox = union(label.lines), height = lineBox[3] - lineBox[1];
    return { ...label, lineBox, height, text: String(label.text ?? "").trim() };
  }).filter((label) => label.height > 0);
  const found = lines.filter((l) => l.hi - l.lo >= 60).flatMap((line) => {
    const length = line.hi - line.lo, tolerance = Math.max(0.75, 0.01 * length);
    if (vertical.some((s) => s.hi - s.lo >= 30 && s.lo - 2 <= line.at && line.at <= s.hi + 2 &&
      line.lo - 2 <= s.at && s.at <= line.hi + 2)) return [];
    if (lines.some((l) => l !== line && Math.abs(l.lo - line.lo) <= 3 && Math.abs(l.hi - line.hi) <= 3)) return [];
    // An arrowhead: a small filled shape centred on the line at an end.
    const arrows = ["min", "max"].filter((end) => {
      const x = end === "min" ? line.lo : line.hi;
      return foreign.some((b) => Math.max(b[2] - b[0], b[3] - b[1]) <= 12 &&
        Math.abs((b[1] + b[3]) / 2 - line.at) <= 2 && b[0] - 4 <= x && x <= b[2] + 4);
    });
    if (!arrows.length) return [];
    // Labels under the line; a minus may be an en dash with a space after it.
    const candidates = sized.flatMap((label) => {
      const [x0, y0, x1] = label.lineBox, cx = (x0 + x1) / 2,
        value = number(label.text.replace(/^([−–-])\s/, "$1"));
      return value && y0 >= line.at - 0.3 * label.height && y0 - line.at <= 2 * label.height &&
        line.lo - 1.5 <= cx && cx <= line.hi + 1.5 ? [{ ...value, printed: label.text, pos: cx, label }] : [];
    });
    const places = Math.max(0, ...candidates.map((c) => c.places));
    const fitted = fit(candidates.map((c) => ({ ...c, int: c.int * 10 ** (places - c.places) })), tolerance);
    if (!fitted || fitted.scale !== "linear") return [];
    // A tick stands on the line at every label; the rest fall on a finer lattice.
    const marks = vertical.filter((s) => s.hi - s.lo <= 12 && s.lo - 1 <= line.at && line.at <= s.hi + 1 &&
      line.lo - 1 <= s.at && s.at <= line.hi + 1);
    // Label centres stray from their ticks (a wide minus), so snap within a tenth of a step.
    const predicted = (c) => fitted.first.pos + fitted.slope * (c.int - fitted.first.int),
      snap = Math.max(1, 0.1 * Math.abs(fitted.slope * fitted.step));
    const ticks = fitted.sorted.map((c) => ({ c, mark: marks.filter((s) => Math.abs(s.at - predicted(c)) <= snap)
      .sort((a, b) => Math.abs(a.at - predicted(c)) - Math.abs(b.at - predicted(c)))[0] }));
    if (ticks.some((t) => !t.mark)) return [];
    const [a, b] = [ticks[0], ticks.at(-1)];
    const slope = (b.mark.at - a.mark.at) / (b.c.int - a.c.int), major = Math.abs(slope * fitted.step);
    const error = Math.max(...ticks.map((t) => Math.abs(t.mark.at - (a.mark.at + slope * (t.c.int - a.c.int)))));
    if (error > tolerance || major < 4 || slope <= 0) return [];
    const majors = new Set(ticks.map((t) => t.mark));
    const minors = marks.filter((s) => !majors.has(s)).sort((p, q) => p.at - q.at);
    let minor = null;
    if (minors.length) {
      const all = [...marks].sort((p, q) => p.at - q.at),
        gap = Math.min(...all.slice(1).map((s, i) => s.at - all[i].at)),
        k = Math.round(major / gap);
      if (k < 2 || k > 10) return [];
      minor = major / k;
      if (!minors.every((s) => {
        const steps_ = (s.at - a.mark.at) / minor;
        return Math.abs(steps_ - Math.round(steps_)) * minor <= Math.max(0.5, 0.1 * minor);
      })) return [];
    }
    return [{ line, arrows, fitted, places, ticks, slope, error, minors, minor, major }];
  });
  if (found.length !== 1) return null;
  const { line, arrows, fitted, places, ticks, slope, error, minors, minor } = found[0];
  const used = new Set([...line.indices, ...ticks.map((t) => t.mark.index), ...minors.map((s) => s.index)]);
  // Short collinear pieces of another weight at the ends belong to the line.
  for (const s of horizontal)
    if (Math.abs(s.at - line.at) <= 0.3 && s.hi - s.lo <= 4 && (s.lo >= line.hi - 4 || s.hi <= line.lo + 4))
      used.add(s.index);
  const first = ticks[0];
  const at = (pos) => (first.c.int + (pos - first.mark.at) / slope) / 10 ** places;
  const claimed = new Set(ticks.map((t) => t.c.label));
  // The variable: one letter just past the right end, level with the line.
  const end = Math.max(line.hi, ...foreign.filter((b) => Math.max(b[2] - b[0], b[3] - b[1]) <= 12 &&
    Math.abs((b[1] + b[3]) / 2 - line.at) <= 2 && b[0] - 4 <= line.hi && line.hi <= b[2] + 4).map((b) => b[2]));
  const letters = sized.filter((label) => !claimed.has(label) && /^\p{L}$/u.test(label.text) &&
    label.lineBox[0] >= line.hi - 2 && label.lineBox[0] - end <= 2 * label.height &&
    label.lineBox[1] - label.height / 2 <= line.at && line.at <= label.lineBox[3] + label.height / 2);
  const variable = letters.length === 1 ? letters[0] : null;
  if (variable) claimed.add(variable);
  const decimalPlaces = places + 3, fine = (minor ? minor / Math.abs(slope) : fitted.step) / 10 ** places;
  const extent = (pos) => round(Math.round(at(pos) / (fine / 10)) * (fine / 10), decimalPlaces);
  const top = Math.min(box[1], line.at - 6), plot = [line.lo, top, line.hi, line.at];
  const tickKey = (c) => "tick:x:" + decimal(c.int, places);
  // Tick lengths above and below the line, as printed.
  const reach = (list) => [line.at - Math.min(...list.map((s) => s.lo)), Math.max(...list.map((s) => s.hi)) - line.at].map((v) => round(Math.max(0, v)));
  const axis = {
    key: "axis:x",
    orientation: "x",
    ...(variable ? { variable: variable.text } : {}),
    scale: "linear",
    min: extent(line.lo),
    max: extent(line.hi),
    major: Number(decimal(fitted.step, places)),
    ...(minor ? { minor: round(minor / Math.abs(slope) / 10 ** places, decimalPlaces) } : {}),
    ticks: ticks.map(({ c }) => ({ key: tickKey(c), label: c.printed, value: Number(decimal(c.int, places)) })),
  };
  const links = [
    ...ticks.map(({ c }) => ({ role: "tick_label", block: c.label.block, key: tickKey(c) })),
    ...(variable ? [{ role: "axis_caption", block: variable.block, key: "axis:x" }] : []),
    ...sized.filter((label) => !claimed.has(label)).map((label) => ({ role: "label", block: label.block, key: "" })),
  ];
  // Any other ink in the figure is marks for chart-series.js to read.
  const marked = segments.some((s, index) => !used.has(index)) || foreign.some((b) =>
    !(Math.max(b[2] - b[0], b[3] - b[1]) <= 12 && Math.abs((b[1] + b[3]) / 2 - line.at) <= 2 &&
      arrows.some((e) => { const x = e === "min" ? line.lo : line.hi; return b[0] - 4 <= x && x <= b[2] + 4; })));
  const layout = {
    page,
    plot: plot.map((v) => round(v)),
    axes: { "axis:x": {
      line: [[round(line.lo), round(line.at)], [round(line.hi), round(line.at)]],
      ticks: ticks.map((t) => round(t.mark.at)),
      tick_pt: reach(ticks.map((t) => t.mark)),
      ...(minors.length ? { minor_ticks: minors.map((s) => round(s.at)), minor_tick_pt: reach(minors) } : {}),
      arrows,
      ...(line.dashed ? { dashed: true } : {}),
      width: round(line.width),
    } },
    aspect: round((plot[2] - plot[0]) / (plot[3] - plot[1])),
  };
  return {
    value: { v: 1, kind: "number_line", axes: [axis], layout },
    completeness: !marked && sized.every((label) => claimed.has(label)) ? "complete" : "partial",
    links,
    paints: [...new Set([...used].map((i) => segments[i].paint).filter((p) => p !== undefined))],
    fit_pt: { "axis:x": round(error) },
  };
}

function readChart({ box, page, labels, segments, foreign = [], bars = [] }, axisWidth) {
  // 1. Axes: the heaviest long axis-aligned strokes, merged where collinear.
  const strokes = segments.flatMap((s, index) => {
    const [dx, dy] = [s.b[0] - s.a[0], s.b[1] - s.a[1]];
    if (Math.abs(dx) <= 0.3 && Math.abs(dy) >= 1)
      return [{ index, vertical: true, at: (s.a[0] + s.b[0]) / 2, lo: Math.min(s.a[1], s.b[1]), hi: Math.max(s.a[1], s.b[1]), width: s.width }];
    if (Math.abs(dy) <= 0.3 && Math.abs(dx) >= 1)
      return [{ index, vertical: false, at: (s.a[1] + s.b[1]) / 2, lo: Math.min(s.a[0], s.b[0]), hi: Math.max(s.a[0], s.b[0]), width: s.width }];
    return [];
  });
  const merge = (list) => {
    const out = [];
    for (const s of [...list].sort((a, b) => a.at - b.at || a.lo - b.lo)) {
      const last = out.at(-1);
      if (last && Math.abs(last.at - s.at) <= 0.3 && s.lo <= last.hi + 1) {
        last.hi = Math.max(last.hi, s.hi);
        last.indices.push(s.index);
      } else out.push({ ...s, indices: [s.index] });
    }
    return out;
  };
  const long = strokes.filter((s) => s.hi - s.lo >= 30);
  const heaviest = axisWidth;
  const heavy = long.filter((s) => Math.abs(s.width - axisWidth) <= 0.05);
  const vertical = merge(heavy.filter((s) => s.vertical)), horizontal = merge(heavy.filter((s) => !s.vertical));
  if (vertical.length !== 1 || horizontal.length !== 1) return null;
  const [vy, hx] = [vertical[0], horizontal[0]];
  if (!(hx.lo - 2 <= vy.at && vy.at <= hx.hi + 2 && vy.lo - 2 <= hx.at && hx.at <= vy.hi + 2)) return null;
  const plot = [hx.lo, vy.lo, hx.hi, vy.hi],
    lengths = { x: hx.hi - hx.lo, y: vy.hi - vy.lo };

  // 2. Ticks from numeric labels beside each axis.
  const sized = labels.map((label) => {
    const lineBox = union(label.lines), height = lineBox[3] - lineBox[1];
    return { ...label, lineBox, height, text: String(label.text ?? "").trim() };
  }).filter((label) => label.height > 0);
  const candidates = { x: [], y: [] }, claimed = new Set(), links = [], rows = [];
  const origin = (label, ints) => {
    candidates.x.push({ ...ints.x, pos: vy.at, label });
    candidates.y.push({ ...ints.y, pos: hx.at, label });
    claimed.add(label);
  };
  for (const label of sized) {
    const [x0, y0, x1, y1] = label.lineBox, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, h = label.height;
    const pair = /^(\S+)\s+(\S+)$/.exec(label.text),
      single = number(label.text),
      both = pair && number(pair[1]) && number(pair[2]) && number(pair[1]).int === number(pair[2]).int &&
        number(pair[1]).places === number(pair[2]).places ? number(pair[1]) : null,
      found = both ?? single,
      value = found && { ...found, printed: both ? pair[1] : label.text };
    if (!value) {
      // Several numbers in one label under the x axis: a run of tick labels.
      if (/\s/.test(label.text) && label.text.split(/\s+/).every(number) && y0 >= hx.at - 1 &&
        y0 - hx.at <= 2 * h && hx.lo - 1.5 <= cx && cx <= hx.hi + 1.5) rows.push(label);
      continue;
    }
    const corner = cx < vy.at - 0.1 * h && cy > hx.at + 0.1 * h &&
      vy.at - cx <= 3 * h && cy - hx.at <= 2 * h && (both || value.int === 0);
    if (corner) {
      origin(label, { x: value, y: value });
      continue;
    }
    if (both) continue;
    const below = y0 >= hx.at - 1 && y0 - hx.at <= 2 * h && hx.lo - 1.5 <= cx && cx <= hx.hi + 1.5,
      beside = x1 <= vy.at + 1.5 && vy.at - x1 <= 3 * h && vy.lo - 1.5 <= cy && cy <= vy.hi + 1.5;
    if (below === beside) continue;
    candidates[below ? "x" : "y"].push({ ...value, pos: below ? cx : cy, label });
    claimed.add(label);
  }
  const axes = {};
  for (const name of ["x", "y"]) {
    const list = candidates[name], places = Math.max(0, ...list.map((c) => c.places));
    const scaled = list.map((c) => ({ ...c, int: c.int * 10 ** (places - c.places) }));
    const found = fit(scaled, Math.max(0.75, 0.01 * lengths[name]));
    if (!found) return null;
    axes[name] = { ...found, places, name };
  }
  // A run of tick labels set as one label ("10.0 12.0 14.0") continues the x
  // progression when each value's predicted position lies under its share of
  // the run (within half a line); tick marks then confirm the positions.
  for (const row of axes.x.scale === "linear" ? rows : []) {
    const axis = axes.x, width = row.lineBox[2] - row.lineBox[0], found = [];
    let offset = 0;
    for (const token of row.text.split(/\s+/)) {
      const start = row.text.indexOf(token, offset), value = number(token);
      offset = start + token.length;
      if (value.places > axis.places) break;
      const int = value.int * 10 ** (axis.places - value.places),
        pos = axis.first.pos + axis.slope * (int - axis.first.int),
        share = row.lineBox[0] + (width * (start + token.length / 2)) / row.text.length;
      if ((int - axis.first.int) % axis.step || axis.sorted.some((c) => c.int === int) ||
        found.some((c) => c.int === int) || Math.abs(pos - share) > row.height / 2) break;
      found.push({ ...value, int, printed: token, pos, label: row });
    }
    if (found.length !== row.text.split(/\s+/).length) continue;
    axis.sorted = [...axis.sorted, ...found].sort((a, b) => a.int - b.int);
    claimed.add(row);
  }
  // Short perpendicular marks at the axis snap predicted tick positions.
  const used = new Set([...vertical[0].indices, ...horizontal[0].indices]);
  for (const name of ["x", "y"]) {
    const axis = axes[name], along = name === "x" ? hx : vy, across = name === "x" ? vy : hx;
    const near = strokes.filter((s) => s.vertical === (name === "x") && s.hi - s.lo >= 1 && s.hi - s.lo <= 10 &&
      s.lo - 1 <= along.at && along.at <= s.hi + 1 && !used.has(s.index));
    const predicted = (c) => axis.first.pos + axis.slope * (axis.u(c) - axis.u(axis.first));
    axis.ticks = axis.sorted.map((c) => {
      const mark = near.filter((s) => Math.abs(s.at - predicted(c)) <= 1)
        .sort((a, b) => Math.abs(a.at - predicted(c)) - Math.abs(b.at - predicted(c)))[0];
      if (mark) used.add(mark.index);
      return { c, pos: mark ? mark.at : predicted(c) };
    });
    const [a, b] = [axis.ticks[0], axis.ticks.at(-1)];
    axis.slope = (b.pos - a.pos) / (axis.u(b.c) - axis.u(a.c));
    axis.origin = [a.pos, axis.u(a.c)];
    axis.at = (pos) => {
      const u = axis.origin[1] + (pos - axis.origin[0]) / axis.slope;
      return (axis.scale === "log" ? 10 ** u : u) / 10 ** axis.places;
    };
    axis.along = along;
    axis.across = across;
    axis.error = Math.max(...axis.ticks.map(({ c, pos }) =>
      Math.abs(pos - (a.pos + axis.slope * (axis.u(c) - axis.u(a.c))))));
    if (axis.error > Math.max(0.75, 0.01 * lengths[name])) return null;
  }

  // 3. Captions: left of the y ticks, below the x ticks. Labels stacked line
  // under line read as one caption: words over a fraction bar (or over a bare
  // unit) are quantity over unit; otherwise a "quantity / unit" wrapped over
  // lines, its slash on the last line.
  const rest = sized.filter((label) => !claimed.has(label));
  const tickBox = (name) => union(axes[name].ticks.map(({ c }) => c.label.lineBox));
  const centreY = (label) => (label.lineBox[1] + label.lineBox[3]) / 2;
  // A rule between two stacked lines (a fraction bar): a horizontal stroke or
  // thin filled bar across both, or one the text evidence read as an underline
  // of the upper line.
  const rules = [
    ...segments.filter((s) => Math.abs(s.a[1] - s.b[1]) <= 0.3)
      .map((s) => [Math.min(s.a[0], s.b[0]), s.a[1], Math.max(s.a[0], s.b[0])]),
    ...bars.map(([x0, y0, x1, y1]) => [x0, (y0 + y1) / 2, x1]),
  ];
  const ruled = (upper, lower) => upper.underlined || rules.some(([r0, y, r1]) =>
    centreY(upper) < y && y < centreY(lower) &&
    [upper, lower].every(({ lineBox: [x0, , x1] }) => Math.min(x1, r1) - Math.max(x0, r0) >= 0.5 * (x1 - x0)));
  const readStack = (stack) => {
    const texts = stack.map((label) => label.text);
    if (stack.length === 1) {
      const found = parseCaption(texts[0]);
      return found && { ...found, labels: stack };
    }
    const split = stack.findIndex((label, k) => k && ruled(stack[k - 1], label));
    if (split > 0) {
      const quantity = texts.slice(0, split).join(" "), unit = captionUnit(texts.slice(split).join(" "), true);
      return unit && QUANTITY_WORDS.test(quantity) ? { quantity, unit, labels: stack } : null;
    }
    const quantity = texts.slice(0, -1).join(" "), unit = captionUnit(texts.at(-1), false);
    if (unit) return QUANTITY_WORDS.test(quantity) ? { quantity, unit, labels: stack } : null;
    if (texts.slice(0, -1).some((text) => text.includes("/")) || !texts.at(-1).includes("/")) return null;
    const found = parseCaption(texts.join(" "));
    return found?.quantity ? { ...found, labels: stack } : null;
  };
  const caption = (name) => {
    const ticks = tickBox(name);
    // The y caption may sit between two tick labels, beside the ticks' column.
    const area = rest.filter((label) => {
      const [x0, y0, x1, y1] = label.lineBox;
      return name === "x"
        ? centreY(label) >= ticks[3] && hx.lo - 20 <= x0 && x1 <= hx.hi + 30
        : x1 <= vy.at - 1 && vy.lo - 20 <= y0 && y1 <= vy.hi + 20;
    }).sort((a, b) => a.lineBox[1] - b.lineBox[1]);
    // Stacks: each line starts below the last one's middle, within half a
    // line of it, and overlaps it across.
    const stacks = [];
    for (const label of area) {
      const stack = stacks.find((list) => {
        const last = list.at(-1);
        return label.lineBox[1] > centreY(last) && label.lineBox[1] - last.lineBox[3] <= 0.5 * last.height &&
          Math.min(label.lineBox[2], last.lineBox[2]) > Math.max(label.lineBox[0], last.lineBox[0]);
      });
      if (stack) stack.push(label);
      else stacks.push([label]);
    }
    const parsed = stacks.map(readStack).filter(Boolean);
    return parsed.length === 1 ? parsed[0] : null;
  };
  const captions = { x: caption("x"), y: caption("y") };
  if (captions.x && captions.y && captions.x.labels.some((l) => captions.y.labels.includes(l))) return null;

  // 4. Grid: lighter long strokes spanning the plot, uniformly spaced.
  const lighter = long.filter((s) => s.width < heaviest - 0.05 && !used.has(s.index));
  const lines = (vertical_, span) => {
    const found = [];
    for (const s of lighter.filter((l) => l.vertical === vertical_ && l.hi - l.lo >= 0.9 * span &&
      (vertical_ ? hx.lo - 1 <= l.at && l.at <= hx.hi + 1 : vy.lo - 1 <= l.at && l.at <= vy.hi + 1))
      .sort((a, b) => a.at - b.at)) {
      const last = found.at(-1);
      if (last && s.at - last.at <= 0.3) {
        last.width = Math.max(last.width, s.width);
        last.indices.push(s.index);
      } else found.push({ at: s.at, width: s.width, indices: [s.index] });
    }
    return found;
  };
  const gridLines = { x: lines(true, lengths.y), y: lines(false, lengths.x) };
  const gaps = (list) => list.slice(1).map((l, i) => l.at - list[i].at);
  let grid = null;
  if (["x", "y"].every((n) => gridLines[n].length >= 4 && gaps(gridLines[n]).every((g) =>
    Math.abs(g - (gridLines[n].at(-1).at - gridLines[n][0].at) / (gridLines[n].length - 1)) <=
      0.05 * ((gridLines[n].at(-1).at - gridLines[n][0].at) / (gridLines[n].length - 1))))) {
    const widest = Math.max(...["x", "y"].flatMap((n) => gridLines[n].map((l) => l.width))),
      narrowest = Math.min(...["x", "y"].flatMap((n) => gridLines[n].map((l) => l.width)));
    const step = Object.fromEntries(["x", "y"].map((n) =>
      [n, (gridLines[n].at(-1).at - gridLines[n][0].at) / (gridLines[n].length - 1)]));
    const whole = (value, tolerance) => Math.abs(value - Math.round(value)) <= tolerance;
    const heavy = {};
    const sound = ["x", "y"].every((n) => {
      const tol = Math.max(0.75, 0.01 * lengths[n]), major = Math.abs(axes[n].slope * axes[n].step),
        first = axes[n].ticks[0].pos;
      if (!(axes[n].scale === "linear" && whole(major / step[n], 0.02 * major / step[n]) &&
        axes[n].ticks.every((t) => gridLines[n].some((l) => Math.abs(l.at - t.pos) <= tol) ||
          Math.abs(t.pos - (n === "x" ? vy.at : hx.at)) <= tol))) return false;
      // The heaviest gridlines keep their own spacing and place on the minor
      // lattice; they need not fall on the labelled ticks (0654_s23_qp_43 Q4).
      const bold = widest - narrowest < 0.05 ? [] : gridLines[n].filter((l) => l.width >= widest - 0.05);
      if (bold.length < 2) {
        heavy[n] = { pt: major, at: first };
        return bold.every((l) => whole((l.at - first) / major, tol / major));
      }
      const spacing = Math.min(...gaps(bold));
      heavy[n] = { pt: spacing, at: bold[0].at };
      return spacing > 0 && whole(spacing / step[n], 0.02 * spacing / step[n]) &&
        gaps(bold).every((g) => whole(g / spacing, tol / spacing)) && whole((bold[0].at - first) / step[n], tol / step[n]);
    });
    if (sound) grid = { step, widest, narrowest, heavy };
  }
  if (grid) for (const n of ["x", "y"]) for (const l of gridLines[n]) l.indices.forEach((i) => used.add(i));

  // 5. Extents, steps, then completeness.
  const snap = (name, pos) => {
    const anchors = [...axes[name].ticks.map((t) => t.pos), name === "x" ? vy.at : hx.at],
      near = anchors.filter((a) => Math.abs(a - pos) <= 1.5).sort((a, b) => Math.abs(a - pos) - Math.abs(b - pos))[0];
    return near ?? pos;
  };
  const precision = (name) => axes[name].places + 3;
  const out = {}, linksOut = [];
  for (const name of ["x", "y"]) {
    const axis = axes[name], ends = name === "x" ? [hx.lo, hx.hi] : [vy.hi, vy.lo];
    const major = axis.scale === "linear" ? Number(decimal(axis.step, axis.places)) : undefined;
    // The printed step is major over a whole number of gridlines.
    const minor = grid && major
      ? round(major / Math.round(major / (grid.step[name] / Math.abs(axis.slope) / 10 ** axis.places)), precision(name))
      : undefined;
    // An end that lies within a twentieth of a minor step of a multiple is that multiple.
    const [min, max] = ends.map((pos) => {
      const value = axis.at(snap(name, pos));
      const k = minor ? Math.round(value / minor) : 0;
      return round(minor && Math.abs(value - k * minor) <= 0.05 * minor ? k * minor : value, precision(name));
    });
    const caption_ = captions[name];
    out[name] = {
      key: "axis:" + name,
      orientation: name,
      ...(caption_?.quantity ? { quantity: caption_.quantity } : {}),
      ...(caption_?.unit ? { unit: caption_.unit } : {}),
      scale: axis.scale,
      min, max,
      ...(major !== undefined ? { major } : {}),
      ...(minor !== undefined ? { minor } : {}),
      ticks: axis.ticks.map(({ c }) => ({ key: "tick:" + name + ":" + decimal(c.int, axis.places), label: c.printed, value: Number(decimal(c.int, axis.places)) })),
    };
    for (const { c } of axis.ticks) {
      const key = "tick:" + name + ":" + decimal(c.int, axis.places);
      linksOut.push({ role: "tick_label", block: c.label.block, key });
    }
    for (const label of caption_?.labels ?? []) {
      claimed.add(label);
      linksOut.push({ role: "axis_caption", block: label.block, key: "axis:" + name });
    }
  }
  for (const label of sized) if (!claimed.has(label)) linksOut.push({ role: "label", block: label.block, key: "" });
  // Plotted ink: anything inside the plot that is not an axis, tick, grid or arrowhead.
  const ends = [[hx.lo, hx.at], [hx.hi, hx.at], [vy.at, vy.lo], [vy.at, vy.hi]];
  const arrow = ([x, y]) => ends.some(([ex, ey]) => Math.hypot(ex - x, ey - y) <= 6);
  const inside = ([x, y]) => plot[0] <= x && x <= plot[2] && plot[1] <= y && y <= plot[3];
  const plotted = segments.some((s, index) => !used.has(index) &&
    inside([(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2]) && !(arrow(s.a) && arrow(s.b))) ||
    foreign.some((b) => b[0] < plot[2] && b[2] > plot[0] && b[1] < plot[3] && b[3] > plot[1] && !arrow([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]));
  const complete = !plotted && captions.x && captions.y && sized.every((l) => claimed.has(l));
  const widths = grid ? { minor: round(grid.narrowest), major: round(grid.widest), axis: round(heaviest) } : null;
  // Heavy gridlines off the first tick's lattice record where one lies.
  const offset = grid && ["x", "y"].some((n) => {
    const k = (grid.heavy[n].at - axes[n].ticks[0].pos) / grid.heavy[n].pt;
    return Math.abs(k - Math.round(k)) * grid.heavy[n].pt > Math.max(0.75, 0.01 * lengths[n]);
  });
  const layout = {
    page,
    plot: plot.map((v) => round(v)),
    axes: Object.fromEntries(["x", "y"].map((n) => ["axis:" + n, {
      line: n === "x" ? [[round(hx.lo), round(hx.at)], [round(hx.hi), round(hx.at)]] : [[round(vy.at), round(vy.lo)], [round(vy.at), round(vy.hi)]],
      ticks: axes[n].ticks.map((t) => round(t.pos)),
    }])),
    ...(grid ? { grid: {
      minor_pt: [round(grid.step.x), round(grid.step.y)],
      major_pt: [round(grid.heavy.x.pt), round(grid.heavy.y.pt)],
      ...(offset ? { major_at: [round(grid.heavy.x.at), round(grid.heavy.y.at)] } : {}),
      widths,
    } } : {}),
    aspect: round((plot[2] - plot[0]) / (plot[3] - plot[1])),
  };
  const paints = [...new Set([...used].map((i) => segments[i].paint).filter((p) => p !== undefined))];
  return {
    value: { v: 1, axes: [out.x, out.y], ...(grid ? { grid: { key: "grid", printed: true } } : {}), layout },
    completeness: complete ? "complete" : "partial",
    links: linksOut,
    paints,
    fit_pt: { "axis:x": round(axes.x.error), "axis:y": round(axes.y.error) },
  };
}

// The adapter: a written graph or figure block, its owned labels and the page's
// stroked lines inside it, as chartAxes inputs.
// raw: the page's characters by line; an `underline` mark says a rule was drawn
// under them.
export function chartOfBlock(block, number, owned, text, lines, paths, excluded, raw = {}) {
  const around = [block.box[0] - 3, block.box[1] - 3, block.box[2] + 3, block.box[3] + 3];
  const inBox = (path) => path.bbox && around[0] <= path.bbox[0] && path.bbox[2] <= around[2] &&
    around[1] <= path.bbox[1] && path.bbox[3] <= around[3];
  const segments = [], foreign = [], bars = [];
  for (const path of paths) {
    if (excluded.has(path.seqno) || !inBox(path)) continue;
    const [a, b, c, d] = path.matrix, scale = Math.sqrt(Math.abs(a * d - b * c)) || 1;
    if (path.paint === "stroke" && path.segments.every(([op]) => ["M", "L", "Z"].includes(op)))
      for (const [from, to] of lineSegments(path))
        segments.push({ a: from, b: to, width: path.lineWidth * scale, paint: path.seqno, dashed: path.dash?.length > 0 });
    else if (path.paint !== "endPath") {
      foreign.push(path.bbox);
      if (path.paint === "fill" && path.bbox[3] - path.bbox[1] <= 1.2 && path.bbox[2] - path.bbox[0] >= 4) bars.push(path.bbox);
    }
  }
  if (!segments.length) return null;
  return chartAxes({
    box: block.box,
    page: number,
    labels: owned.map((label) => ({
      block: label,
      text: text.get(label) ?? "",
      lines: (label.lines ?? []).map((id) => lines[id]?.bbox).filter(Boolean).length
        ? label.lines.map((id) => lines[id]?.bbox).filter(Boolean)
        : [label.box],
      underlined: (label.lines ?? []).length > 0 && label.lines.every((id) => {
        const ink = (raw[id] ?? []).filter((char) => char.c?.trim());
        return ink.length > 0 && ink.every((char) => char.underline);
      }),
    })),
    segments,
    foreign,
    bars,
  });
}
