// Native charts of multiple-choice graphs (schema/native-formats.md §5): axes
// and plotted series. The geometry rules are shared with written papers
// (chart-axes.js, chart-series.js); this only adapts an MCQ figure: its owned
// labels and the drawn paths inside its box.
import { chartOfBlock, chartRegions, mixedSegments } from "./chart-axes.js";
import { bezierSegments, chartSeries, scale, sketchShape, snap, subpaths, white } from "./chart-series.js";
import { flowGraph } from "./flow-graph.js";

// A label block holding several printed lines (a scale joined by
// joinAxisScales) is read as one label per line, each with its own box.
function splitLabels(owned, text, lines, whole = new Set()) {
  const out = [], pieces = new Map();
  for (const label of owned) {
    const ids = label.lines ?? [];
    if (ids.length < 2 || whole.has(label)) {
      out.push(label);
      continue;
    }
    for (const id of ids) {
      const line = lines[id];
      const piece = { ...label, lines: [id], box: line?.bbox ?? label.box, split_of: label };
      pieces.set(piece, (line?.spans ?? []).map((span) => span.decoded_text ?? span.text).join("").trim());
      out.push(piece);
    }
  }
  return { out, pieces };
}

// Segments of a path as paths of their own, one per connected run, in page
// space with the source's seqno and paint: what the axes left of a path they
// used (a series drawn in one path with them, apart from ticks they did not
// claim), or the pieces of a path drawn across several figures.
function apart(path, segments) {
  const runs = [];
  let end = null;
  for (const { a, b, controls } of segments) {
    if (!end || Math.hypot(a[0] - end[0], a[1] - end[1]) > 0.01) runs.push([["M", ...a]]);
    runs.at(-1).push(controls ? ["C", ...controls[0], ...controls[1], ...b] : ["L", ...b]);
    end = b;
  }
  return runs.map((ops) => {
    const piece = { ...path, segments: ops, matrix: [1, 0, 0, 1, 0, 0] };
    const points = subpaths(piece).flat();
    piece.bbox = [0, 1].map((k) => Math.min(...points.map((p) => p[k]))).concat([0, 1].map((k) => Math.max(...points.map((p) => p[k]))));
    return piece;
  }).filter((piece) => piece.bbox.every(Number.isFinite));
}

// Split labels whose lines took different parts in the chart (a two-line
// category name read as a category and a caption); a scale's lines are ticks.
function torn(chart) {
  const parts = new Map();
  for (const link of chart.links) {
    const source = link.block.split_of;
    if (!source) continue;
    const role = link.role === "tick_label" && link.key.startsWith("tick:") ? "tick" : link.role + " " + link.key;
    parts.set(source, new Set([...(parts.get(source) ?? []), role]));
  }
  return new Set([...parts].filter(([, roles]) => roles.size > 1).map(([source]) => source));
}

// Returns the chart of one MCQ graph/figure block, or null. images: the
// page's images; blocks: the question's blocks (the figure's labels and siblings).
// Precision over recall: no chart when a labelled tick has no mark to confirm
// it, tick labels are rotated, or a two-line label cannot be read whole.
// options.symbolLabels: the board labels axes with italic symbols ("I" at the
// axis end, symbolic ticks "I₀", "2T"; boards/ib/mcq.js), so a category read
// from an italic symbol is such a label, not a bar's name: no chart.
// A figure printing two graphs apart, each with its own axes (chartRegions),
// gives an array of two charts, one per side, each read from that side's ink
// and labels alone; when either side reads no pair of axes the figure is read
// whole, as before.
export function mcqChart(block, number, blocks, text, lines, paths, images = [], { symbolLabels = false } = {}) {
  const owned = blocks.filter((other) => other.owner === block);
  if (!owned.length) return null;
  const regions = chartRegions(block, owned, paths);
  if (regions) {
    const others = blocks.filter((other) => other !== block);
    const charts = regions.map((region) => region.owned.length
      ? figureChart(block, { ...block, box: region.box }, region.owned, number, others, text, lines, paths, images, symbolLabels) : null);
    if (charts.every((chart) => chart && chart.value.kind !== "number_line")) return charts;
  }
  return figureChart(block, block, owned, number, blocks, text, lines, paths, images, symbolLabels);
}

// The chart read from one area of a figure (the whole figure, or one side of
// it) and the figure's labels in that area.
function figureChart(block, area, owned, number, blocks, text, lines, paths, images, symbolLabels) {
  let chart = readChart(area, number, blocks, owned, text, lines, paths, images);
  const whole = chart ? torn(chart) : new Set();
  if (whole.size) chart = readChart(area, number, blocks, owned, text, lines, paths, images, whole);
  if (!chart || torn(chart).size) return null;
  const rotated = chart.links.some((link) => link.role === "tick_label" &&
    (link.block.lines ?? []).some((id) => Math.abs(lines[id]?.direction?.[1] ?? 0) > 0.01));
  if (rotated) return null;
  if (symbolLabels && chart.links.some((link) => link.key.startsWith("category:") && italicSymbol(link.block, lines))) return null;
  // Pieces of a split block link to the block they came from.
  chart.links = chart.links.map((link) => ({ ...link, block: link.block.split_of ?? link.block }));
  // A sketch's title words need not be centred on their axis, so a title
  // line with another line of text set just above or below it that the
  // figure does not own (claimSplitTitles did not take it back) may be part
  // of a longer title: no chart.
  if (chart.value.kind === "sketch" && chart.links.some(({ role, block: title }) => role === "axis_caption" &&
    blocks.some((other) => other.kind === "text" && other !== block && other.owner !== block && other.box && stacked(title.box, other.box))))
    return null;
  return chart;
}

// Axis title lines the MCQ layout split from their sketch graph (a longer
// title set over two lines: "rate of" over "photosynthesis", "speed" over
// "m / s"). A candidate is a one-line text block the figure does not own,
// either loose (in the figure's option, or neither in one) or owned by
// another figure whose chart leaves it unplaced; it is set line over line
// with a title line the figure owns, or, for a title wholly left loose, ends
// beside the figure's left edge with its middle level with the figure; it is
// aligned (left, centre or right) with the line it continues. The figure takes
// the lines, with their option, only when its chart is then a sketch linking
// every one as an axis title. Precision over recall: two candidates for one
// place, two loose groups, or any line not read as a title leave all as they were.
export function claimSplitTitles(number, blocks, text, lines, paths, images = [], options = {}) {
  const figures = blocks.filter((block) => ["graph", "figure"].includes(block.kind) && block.box);
  const height = (b) => b.box[3] - b.box[1];
  const printed = (b) => String(text.get(b) ?? "").trim();
  const aligned = (a, b) => {
    const h = Math.min(height(a), height(b));
    return stacked(a.box, b.box) && [Math.abs(a.box[0] - b.box[0]), Math.abs(a.box[2] - b.box[2]),
      Math.abs(a.box[0] + a.box[2] - b.box[0] - b.box[2]) / 2].some((d) => d <= 0.3 * h);
  };
  const unplaced = (owner, label) => figures.includes(owner) &&
    Boolean(mcqChart(owner, number, blocks, text, lines, paths, images, options)?.links
      .some((link) => link.block === label && link.role === "label"));
  for (const figure of figures) {
    const free = (b) => b.kind === "text" && b.owner !== figure && b.box && b.lines?.length === 1 && height(b) > 0 &&
      printed(b) && !/[.?:]$/.test(printed(b));
    const loose = blocks.filter((b) => free(b) && !b.owner && (b.choice ?? null) === (figure.choice ?? null));
    const owned = blocks.filter((b) => b.kind === "text" && b.owner === figure && b.box && height(b) > 0);
    const beside = loose.filter((b) => figure.box[0] - 2 * height(b) <= b.box[2] && b.box[2] <= figure.box[0] + 0.5 * height(b) &&
      figure.box[1] <= (b.box[1] + b.box[3]) / 2 && (b.box[1] + b.box[3]) / 2 <= figure.box[3]);
    const lent = blocks.filter((b) => free(b) && b.owner && b.owner !== figure &&
      owned.some((line) => aligned(line, b)) && unplaced(b.owner, b));
    const pool = [...loose, ...lent];
    // Grow from the owned title lines, then each taken line in turn.
    const taken = [], queue = [...owned];
    let doubtful = false;
    while (queue.length && !doubtful) {
      const line = queue.shift();
      for (const side of [-1, 1]) {
        const next = pool.filter((b) => !taken.includes(b) && aligned(line, b) && Math.sign(b.box[1] - line.box[1]) === side);
        if (next.length > 1) doubtful = true;
        else if (next.length) taken.push(next[0]), queue.push(next[0]);
      }
    }
    // A title left wholly loose: one stacked group beside the figure.
    if (!taken.length && beside.length) {
      const group = [beside[0]];
      for (let grown = true; grown;) {
        grown = false;
        for (const b of beside) if (!group.includes(b) && group.some((line) => aligned(line, b))) group.push(b), grown = true;
      }
      if (group.length === beside.length) taken.push(...group);
    }
    if (doubtful || !taken.length) continue;
    const before = taken.map((b) => [b, b.owner]);
    for (const b of taken) b.owner = figure;
    const chart = mcqChart(figure, number, blocks, text, lines, paths, images, options);
    if (chart?.value.kind === "sketch" && taken.every((b) => chart.links.some((link) => link.block === b && link.role === "axis_caption")))
      for (const b of taken) {
        if (figure.choice) b.choice = figure.choice;
        else delete b.choice;
      }
    else for (const [b, owner] of before) {
      if (owner) b.owner = owner;
      else delete b.owner;
    }
  }
}

// A label printed as a quantity symbol: one letter, set in italic (flagged or
// named so), with nothing after it but sub- or superscript characters or a
// smaller script span ("I₀").
function italicSymbol(label, lines) {
  const spans = (label.lines ?? []).flatMap((id) => lines[id]?.spans ?? [])
    .filter((span) => String(span.decoded_text ?? span.text ?? "").trim());
  if (!spans.length) return false;
  const [lead, ...rest] = spans, letter = String(lead.decoded_text ?? lead.text).trim();
  const italic = (lead.flags & 2) || /italic|oblique/i.test(lead.font ?? "");
  return Boolean(italic) && /^\p{L}[₀-₉ₐ-ₜ⁰-⁹]*$/u.test(letter) &&
    rest.every((span) => span.size < 0.85 * lead.size && /^[\p{L}\p{N}]{1,2}$/u.test(String(span.decoded_text ?? span.text).trim()));
}

// Two text boxes set line over line: overlapping across, the gap between
// them under half the first's height.
function stacked([x0, y0, x1, y1], [a0, b0, a1, b1]) {
  const gap = Math.max(b0 - y1, y0 - b1);
  return Math.min(x1, a1) > Math.max(x0, a0) && gap >= -0.5 * (y1 - y0) && gap <= 0.5 * (y1 - y0);
}

function readChart(block, number, blocks, owned, text, lines, paths, images, whole) {
  const { out, pieces } = splitLabels(owned, text, lines, whole);
  // A label read whole runs its lines together as printed.
  const labels = new Map([...out.map((label) => [label, pieces.get(label) ??
    (whole?.has(label) ? String(text.get(label) ?? "").replace(/\s+/g, " ").trim() : text.get(label) ?? "")])]);
  const around = [block.box[0] - 3, block.box[1] - 3, block.box[2] + 3, block.box[3] + 3];
  const within = (b) => around[0] <= b[0] && b[2] <= around[2] && around[1] <= b[1] && b[3] <= around[3];
  const overlaps = (b, [x0, y0, x1, y1]) => b[0] < x1 && b[2] > x0 && b[1] < y1 && b[3] > y0;
  // A stroke drawn across several figures (the four option graphs' lines as
  // one path) is read by its pieces.
  // Ink inside another figure set within this one (a key's sample markers
  // drawn as a figure of its own) belongs to that figure, not to the chart.
  const nested = blocks.filter((other) => other !== block && ["graph", "figure"].includes(other.kind) && other.box &&
    within(other.box)).map((other) => [other.box[0] - 1, other.box[1] - 1, other.box[2] + 1, other.box[3] + 1]);
  const local = paths.filter((path) => !(path.bbox && nested.some((b) => b[0] <= path.bbox[0] && path.bbox[2] <= b[2] &&
    b[1] <= path.bbox[1] && path.bbox[3] <= b[3]))).flatMap((path) => path.bbox && path.paint === "stroke" && !within(path.bbox) && overlaps(path.bbox, block.box)
    ? apart(path, mixedSegments(path).map(([a, b, controls]) => ({ a, b, controls }))) : [path]);
  const found = chartOfBlock(block, number, out, labels, lines, local, new Set(), { curves: true, scales: true, sketch: true });
  if (!found || found.unsnapped) return null;
  const { residue, unsnapped, lettered, ...axes } = found;
  // A printed scale (a ruler, a meter) is kept as its scale; what stands on it
  // (the measured object) is not read as marks, so it stays partial.
  if (axes.value.scale) return axes;
  // Paths shared with the axes are read through what the axes left of them.
  const shared = new Map();
  for (const s of residue) shared.set(s.paint, [...(shared.get(s.paint) ?? []), s]);
  const ink = local.flatMap((path) => !shared.has(path.seqno) ? [path]
    : local.find((other) => other.seqno === path.seqno) === path ? apart(path, shared.get(path.seqno)) : []);
  const sketch = axes.value.kind === "sketch";
  const read = (sketch ? sketchSeries : chartSeries)({ ...axes, paints: axes.paints.filter((seqno) => !shared.has(seqno)) }, block, out, labels, ink,
    new Set(), images, blocks.filter((other) => other !== block));
  // A sketch whose axes only letters name is a graph only when a plotted line
  // or curve is read (two labelled arrows meeting at a corner may be forces).
  if (lettered && !read?.value.series?.some((entry) => ["line", "curve"].includes(entry.kind))) return null;
  // Pieces of one shared path list its seqno once.
  const chart = read ? { ...read, paints: axes.paints, series_paints: Object.fromEntries(Object.entries(read.series_paints)
    .map(([key, seqnos]) => [key, [...new Set(seqnos)]])) } : axes;
  // Never complete while ink reaching into the plot from outside the figure
  // was not read: recorded as `outside_ink`, as on MCQ flow graphs.
  const stray = local.some((path) => path.bbox && path.paint !== "endPath" && !within(path.bbox) &&
    overlaps(path.bbox, chart.value.layout.plot) && !(path.paint !== "stroke" && white(path)));
  if (!stray) return chart;
  const reasons = [...new Set([...(chart.value.unrepresented?.[0]?.reasons ?? []), "outside_ink"])];
  return { ...chart, completeness: "partial", value: { ...chart.value, unrepresented: [{ key: "series", reasons }] } };
}

// The series of a sketch graph (kind "sketch": unscaled axes), read by
// chartSeries through axes running from 0 at the origin to 1 at each drawn
// axis line's far end, so its points are fractions of the axes
// (`coordinates: "axis_fraction"`). A line or curve whose geometry says its
// shape plainly, and that meets no other end to end, also gets `shape` in
// words (sketchShape), and its one clear turning point (`extrema`, extremum).
// Complete when every plotted line was read: nothing
// unrepresented, no label left unplaced, and only lines and curves in axis
// fractions (what Native's drawableChart draws without a warning).
function sketchSeries(chart, ...rest) {
  const { layout } = chart.value, [xLine, yLine] = [layout.axes["axis:x"].line, layout.axes["axis:y"].line];
  const origin = [yLine[0][0], xLine[0][1]], far = [Math.max(xLine[0][0], xLine[1][0]), Math.min(yLine[0][1], yLine[1][1])];
  const lengths = [far[0] - origin[0], origin[1] - far[1]];
  if (!(lengths[0] > 0 && lengths[1] > 0)) return null;
  const unit = (orientation) => ({ key: "axis:" + orientation, orientation, scale: "linear", minor: 0.01,
    ticks: [{ key: "tick:" + orientation + ":0", label: "0", value: 0 }, { key: "tick:" + orientation + ":1", label: "1", value: 1 }] });
  const read = chartSeries({ ...chart, value: { ...chart.value, axes: [unit("x"), unit("y")], layout: { ...layout, axes: {
    "axis:x": { ...layout.axes["axis:x"], ticks: [origin[0], far[0]] },
    "axis:y": { ...layout.axes["axis:y"], ticks: [origin[1], far[1]] },
  } } } }, ...rest);
  if (!read) return null;
  // An upright line (an arrow marking a height, "Ea") is not a plotted
  // function. Lines that meet end to end are one drawing read in pieces (a
  // wave): one's end is the other's start. Lines that share a start (or an
  // end) and fan out are separate series. Precision over recall: only a line whose shape is confirmed keeps
  // its points; the rest are left unread, so no doubtful value is stored.
  const drawn = (read.value.series ?? []).filter((entry) => ["line", "curve"].includes(entry.kind));
  // A curve's own Béziers (from its source paths), in sketchShape's space (pt
  // from the origin, y up): those whose ends lie on its sampled points.
  const ink = rest[3] ?? [];
  const controlsOf = (entry) => {
    const seqnos = new Set(read.series_paints?.[entry.key] ?? []);
    const sampled = entry.points.map(([x, y]) => [origin[0] + x * lengths[0], origin[1] - y * lengths[1]]);
    const on = (p) => sampled.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= 1);
    return ink.filter((path) => seqnos.has(path.seqno)).flatMap(bezierSegments)
      .filter(([p0, , , p3]) => on(p0) && on(p3))
      .filter((segment, i, list) => list.findIndex((other) => other.every((p, j) => Math.hypot(p[0] - segment[j][0], p[1] - segment[j][1]) <= 0.01)) === i)
      .map((segment) => segment.map(([x, y]) => [x - origin[0], origin[1] - y]));
  };
  const upright = (entry) => Math.max(...entry.points.map(([x]) => x)) - Math.min(...entry.points.map(([x]) => x)) < 1.5 / lengths[0];
  const at = (point) => [point[0] * lengths[0], point[1] * lengths[1]];
  const meets = (p, q) => Math.hypot(at(p)[0] - at(q)[0], at(p)[1] - at(q)[1]) <= 1.5;
  const joined = (entry) => drawn.some((other) => other !== entry &&
    (meets(entry.points.at(-1), other.points[0]) || meets(entry.points[0], other.points.at(-1))));
  const shapes = new Map(drawn.filter((entry) => !upright(entry) && !joined(entry))
    .map((entry) => [entry, sketchShape(entry.points, lengths, entry.kind === "line", controlsOf(entry))]).filter(([, shape]) => shape));
  const unread = new Set((read.value.series ?? []).filter((entry) => !shapes.has(entry)));
  if (unread.size) {
    const kept = read.value.series.filter((entry) => !unread.has(entry)), gone = new Set([...unread].map((entry) => entry.key));
    const reasons = [...new Set([...(read.value.unrepresented?.[0]?.reasons ?? []), "unread_marks"])];
    read.series_regions = read.series_regions.filter((_, i) => !unread.has(read.value.series[i]));
    read.series_paints = Object.fromEntries(Object.entries(read.series_paints).filter(([key]) => !gone.has(key)));
    const { series: _, ...rest } = read.value.layout;
    const layoutSeries = Object.fromEntries(Object.entries(read.value.layout.series ?? {}).filter(([key]) => !gone.has(key)));
    read.value = { ...read.value, ...(kept.length ? { series: kept } : {}), unrepresented: [{ key: "series", reasons }],
      layout: { ...rest, ...(kept.length ? { series: layoutSeries } : {}) } };
    if (!kept.length) delete read.value.series;
    read.links = read.links.map((link) => (link.role === "series_label" && gone.has(link.key) ? { ...link, role: "label", key: "" } : link));
  }
  const series = read.value.series?.map((entry) => {
    const turning = shapes.has(entry) && extremum(entry.points, chart.value, origin, far, entry.kind === "curve");
    return { ...entry, coordinates: "axis_fraction", shape: shapes.get(entry), ...(turning ? { extrema: [turning] } : {}) };
  });
  const complete = !read.value.unrepresented?.length && Boolean(series?.length) &&
    !read.links.some((link) => link.role === "label") &&
    series.every((entry) => ["line", "curve"].includes(entry.kind) && entry.points.length > 1);
  return { ...read, completeness: complete ? "complete" : "partial",
    value: { ...read.value, axes: chart.value.axes, ...(series ? { series } : {}), layout: { ...read.value.layout, axes: layout.axes } } };
}

// A sketch curve's one turning point, for a curve whose shape is confirmed
// (sketchShape: monotonic pieces): its highest point when that stands above
// both ends by at least a twentieth of the y axis, or its lowest when that
// stands as far below them; not both. A twentieth (5 pt on a 100 pt plot,
// half a line of text) is the least rise a reader takes for a peak at print
// size; a sketch stroke's wobble is a tenth of that. A level stretch at the
// extreme (samples within a tenth of that of it spread over more than a
// twentieth of the x axis) is no turning point. Its place is that corner on
// a line, on a curve the vertex of the parabola through that sample and its
// neighbours, as axis fractions (`at`), and as data along an axis that prints
// a scale (`x`, `y`, at that scale's resolution). Null for a curve with no
// such turning point.
function extremum(points, value, origin, far, curved) {
  const EDGE = 0.05;
  if (!(points?.length >= 3)) return null;
  const ys = points.map(([, y]) => y), ends = [ys[0], ys.at(-1)];
  const top = ys.indexOf(Math.max(...ys)), bottom = ys.indexOf(Math.min(...ys));
  const peak = top > 0 && top < ys.length - 1 && ys[top] - Math.max(...ends) >= EDGE,
    dip = bottom > 0 && bottom < ys.length - 1 && Math.min(...ends) - ys[bottom] >= EDGE;
  if (peak === dip) return null;
  const i = peak ? top : bottom, near = points.filter(([, y]) => Math.abs(y - ys[i]) <= EDGE / 10).map(([x]) => x);
  if (Math.max(...near) - Math.min(...near) > EDGE) return null;
  const [[x0, y0], [x1, y1], [x2, y2]] = [points[i - 1], points[i], points[i + 1]];
  const d = (x0 - x1) * (x0 - x2) * (x1 - x2);
  let vx = x1, vy = y1;
  if (curved && Math.abs(d) > 1e-12) {
    const a = (x2 * (y1 - y0) + x1 * (y0 - y2) + x0 * (y2 - y1)) / d,
      b = (x2 * x2 * (y0 - y1) + x1 * x1 * (y2 - y0) + x0 * x0 * (y1 - y2)) / d;
    if (Math.abs(a) > 1e-9) {
      vx = Math.min(x2, Math.max(x0, -b / (2 * a)));
      vy = y1 + a * (vx * vx - x1 * x1) + b * (vx - x1);
    }
  }
  const at = [vx, vy].map((v) => Math.round(v * 1000) / 1000), data = {};
  for (const [k, name] of [[0, "x"], [1, "y"]]) {
    const axis = value.axes.find((entry) => entry.orientation === name);
    const read = axis?.scale && scale(axis, value.layout.axes["axis:" + name]?.ticks);
    if (read) data[name] = snap(read.at(origin[k] + at[k] * (far[k] - origin[k])), read);
  }
  return { kind: peak ? "maximum" : "minimum", at, ...data };
}

// The flow graph (flowchart, food chain or web, cycle) of an MCQ figure that
// is not a chart, read by the written papers' flow-graph.js from the figure's
// owned labels, the question's other text and the strokes inside its box. An
// MCQ has no answer spaces. Ink reaching into the figure from outside it (a
// stroke drawn across several figures) is not read, so the graph is partial.
// Precision over recall: null when a linked label holds an arrow among words.
export function mcqFlow(block, number, blocks, text, paths, images = []) {
  const owned = blocks.filter((other) => other.owner === block);
  const others = blocks.filter((other) => other.kind === "text" && other.owner !== block);
  const flow = flowGraph(block, number, owned, text, paths, new Set(), images, others, []);
  if (!flow) return null;
  // A drawn arrow read as a glyph and set in one block with a name ("→ green
  // anaconda") is an edge the graph cannot follow inside a node's text: no graph.
  if (flow.links.some((link) => {
    const printed = String(text.get(link.block) ?? "").trim();
    return /[→⟶←⟵↑↓]/u.test(printed) && !/^[→⟶←⟵↑↓]$/u.test(printed);
  })) return null;
  const around = [block.box[0] - 3, block.box[1] - 3, block.box[2] + 3, block.box[3] + 3];
  const within = (b) => around[0] <= b[0] && b[2] <= around[2] && around[1] <= b[1] && b[3] <= around[3];
  const [x0, y0, x1, y1] = block.box;
  const stray = paths.some((path) => path.bbox && path.paint !== "endPath" && !within(path.bbox) && !white(path) &&
    path.bbox[0] < x1 && path.bbox[2] > x0 && path.bbox[1] < y1 && path.bbox[3] > y0);
  if (!stray) return flow;
  const reasons = [...(flow.value.unrepresented?.[0]?.reasons ?? []), "outside_ink"];
  return { ...flow, completeness: "partial", value: { ...flow.value, unrepresented: [{ key: "graph", reasons }] } };
}
