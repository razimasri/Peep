// Native charts of multiple-choice graphs (schema/native-formats.md §5): axes
// and plotted series. The geometry rules are shared with written papers
// (chart-axes.js, chart-series.js); this only adapts an MCQ figure: its owned
// labels and the drawn paths inside its box.
import { chartOfBlock, mixedSegments } from "./chart-axes.js";
import { chartSeries, subpaths, white } from "./chart-series.js";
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
export function mcqChart(block, number, blocks, text, lines, paths, images = []) {
  const owned = blocks.filter((other) => other.owner === block);
  if (!owned.length) return null;
  let chart = readChart(block, number, blocks, owned, text, lines, paths, images);
  const whole = chart ? torn(chart) : new Set();
  if (whole.size) chart = readChart(block, number, blocks, owned, text, lines, paths, images, whole);
  if (!chart || torn(chart).size) return null;
  const rotated = chart.links.some((link) => link.role === "tick_label" &&
    (link.block.lines ?? []).some((id) => Math.abs(lines[id]?.direction?.[1] ?? 0) > 0.01));
  if (rotated) return null;
  // Pieces of a split block link to the block they came from.
  chart.links = chart.links.map((link) => ({ ...link, block: link.block.split_of ?? link.block }));
  return chart;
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
  const local = paths.flatMap((path) => path.bbox && path.paint === "stroke" && !within(path.bbox) && overlaps(path.bbox, block.box)
    ? apart(path, mixedSegments(path).map(([a, b, controls]) => ({ a, b, controls }))) : [path]);
  const found = chartOfBlock(block, number, out, labels, lines, local, new Set(), { curves: true, scales: true });
  if (!found || found.unsnapped) return null;
  const { residue, unsnapped, ...axes } = found;
  // A printed scale (a ruler, a meter) is kept as its scale; what stands on it
  // (the measured object) is not read as marks, so it stays partial.
  if (axes.value.scale) return axes;
  // Paths shared with the axes are read through what the axes left of them.
  const shared = new Map();
  for (const s of residue) shared.set(s.paint, [...(shared.get(s.paint) ?? []), s]);
  const ink = local.flatMap((path) => !shared.has(path.seqno) ? [path]
    : local.find((other) => other.seqno === path.seqno) === path ? apart(path, shared.get(path.seqno)) : []);
  const read = chartSeries({ ...axes, paints: axes.paints.filter((seqno) => !shared.has(seqno)) }, block, out, labels, ink,
    new Set(), images, blocks.filter((other) => other !== block));
  // Pieces of one shared path list its seqno once.
  const chart = read ? { ...read, paints: axes.paints, series_paints: Object.fromEntries(Object.entries(read.series_paints)
    .map(([key, seqnos]) => [key, [...new Set(seqnos)]])) } : axes;
  // Never complete while ink reaching into the plot from outside the figure
  // was not read.
  const stray = local.some((path) => path.bbox && path.paint !== "endPath" && !within(path.bbox) &&
    overlaps(path.bbox, chart.value.layout.plot) && !(path.paint !== "stroke" && white(path)));
  if (stray) chart.completeness = "partial";
  return chart;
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
