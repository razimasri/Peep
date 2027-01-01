// Native charts of multiple-choice graphs (schema/native-formats.md §5): axes
// and plotted series. The geometry rules are shared with written papers
// (chart-axes.js, chart-series.js); this only adapts an MCQ figure: its owned
// labels and the drawn paths inside its box.
import { bestRead } from "./dash-stitch.js";
import { arrowShape, chartOfBlock, chartRegions, mixedSegments } from "./chart-axes.js";
import { areasOn, nameLeaders, chartSeries, crossings, dashRun, offSegment, roundPath, scale, sketchShape, snap, kin } from "./chart-series.js";
import { bezierSegments, paleInk, penInPoints, subpaths, white } from "./drawing-geometry.js";
import { flowGraph } from "./flow-graph.js";
import { isItalic } from "./text-styles.js";

// A label block holding several printed lines (a scale joined by
// joinAxisScales) is read as one label per line, each with its own box.
function splitLabels(owned, text, lines, whole = new Set()) {
  const out = [], pieces = new Map();
  for (const label of owned) {
    const ids = label.lines ?? [];
    // A formula's lines are its parts (an index, a fraction's halves).
    if (ids.length < 2 || whole.has(label) || label.kind === "equation") {
      out.push(label);
      continue;
    }
    for (const id of ids) {
      const line = lines[id];
      const names = stackedNames(line?.spans ?? []);
      if (names) {
        for (const { box, name } of names) {
          const piece = { ...label, lines: [], box, split_of: label };
          pieces.set(piece, name);
          out.push(piece);
        }
        continue;
      }
      const piece = { ...label, lines: [id], box: line?.bbox ?? label.box, split_of: label };
      // A small figure set low after its letter is an index ("LP₁").
      const spans = line?.spans ?? [], big = Math.max(0, ...spans.map((span) => span.size)), full = spans.find((span) => span.size === big);
      pieces.set(piece, spans.map((span, i) => {
        const printed = span.decoded_text ?? span.text ?? "";
        return i && span.size <= 0.75 * big && /^\d$/.test(printed.trim()) && /\p{L}\s*$/u.test(spans[i - 1].decoded_text ?? spans[i - 1].text ?? "") && span.bbox[1] + span.bbox[3] > full.bbox[1] + full.bbox[3] + 0.1 * big
          ? "₀₁₂₃₄₅₆₇₈₉"[printed.trim()] : printed;
      }).join("").trim());
      out.push(piece);
    }
  }
  return { out, pieces };
}

// Symbols standing one under another so close that the page keeps them as one line
// ("rr21": r₂ over r₁), each with its own small figures. Null when they are not that.
function stackedNames(spans) {
  const printed = (span) => String(span.decoded_text ?? span.text ?? "").trim(), all = spans.filter(printed), size = Math.max(0, ...all.map((span) => span.size));
  const bases = all.filter((span) => span.size >= 0.9 * size), small = all.filter((span) => !bases.includes(span));
  if (bases.length < 2 || !small.length || bases.some((span, i) => bases.some((other, k) => k < i && (Math.abs(other.bbox[0] - span.bbox[0]) > 2 || Math.abs(other.bbox[1] - span.bbox[1]) < 0.5 * size)))) return null;
  const found = bases.map(({ bbox: [a, b, c, d], ...span }) => ({ span, at: [a, b, c, d], under: small.filter(({ bbox }) => Math.abs(bbox[0] - c) <= 1.5 && bbox[1] > b + 0.3 * (d - b) && bbox[1] < d && bbox[3] > d) }));
  if (found.some(({ under }) => under.length !== 1 || !/^\d$/.test(printed(under[0]))) || new Set(found.map(({ under }) => under[0])).size !== small.length) return null;
  return found.map(({ span, at, under: [own] }) => ({ box: [at[0], at[1], own.bbox[2], own.bbox[3]], name: printed(span) + "₀₁₂₃₄₅₆₇₈₉"[printed(own)] }));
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
    const piece = { ...penInPoints(path), segments: ops, matrix: [1, 0, 0, 1, 0, 0] };
    const points = subpaths(piece).flat();
    piece.bbox = [0, 1].map((k) => Math.min(...points.map((p) => p[k]))).concat([0, 1].map((k) => Math.max(...points.map((p) => p[k]))));
    return piece;
  }).filter((piece) => piece.bbox.every(Number.isFinite));
}

// Split labels whose lines took different parts in the chart (a two-line
// category name read as a category and a caption); a scale's lines are ticks,
// and names of two marks or lines set one under the other ("Wn", "M") are names.
function torn(chart) {
  const parts = new Map();
  for (const link of chart.links) {
    const source = link.block.split_of;
    if (!source) continue;
    const role = link.role === "tick_label" && link.key.startsWith("tick:") ? "tick" : link.role === "mark_label" ? "mark" : link.role === "series_label" ? "series" : link.role + " " + link.key;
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
export function mcqChart(block, number, blocks, text, lines, paths, images = [], { symbolLabels = false, patterns = null } = {}) {
  const owned = blocks.filter((other) => other.owner === block);
  if (!owned.length) return null;
  const regions = chartRegions(block, owned, paths);
  if (regions) {
    const others = blocks.filter((other) => other !== block);
    const charts = regions.map((region) => region.owned.length
      ? figureChart(block, { ...block, box: region.box }, region.owned, number, others, text, lines, paths, images, symbolLabels, patterns) : null);
    if (charts.every((chart) => chart && chart.value.kind !== "number_line")) return charts;
  }
  return figureChart(block, block, owned, number, blocks, text, lines, paths, images, symbolLabels, patterns);
}

// The chart of a written figure that the written axes (chart-axes.js alone) and
// the other native readers left unread: a sketch graph, a graph drawn in one
// path with its axes, or two graphs in one figure, by the rules above. A
// sketch's titles may stand loose beside it in the text ("Time" past the x
// axis's end), and so may its numbers, names and formulas: short text near the
// figure joins it only when its chart then places it. A printed scale (a ruler, a meter) is no graph
// here: null.
export function leftChart(block, number, blocks, text, lines, paths, images = [], patterns = null) {
  const read = () => {
    const chart = mcqChart(block, number, blocks, text, lines, paths, images, { patterns });
    if (Array.isArray(chart)) return chart;
    // Bars over names nobody read have no x axis; an angle printed in the
    // figure ("A = 30°") makes it a drawing of arrows, not a graph, unless it
    // stands at its arc between axes with scales (45° on a Lorenz diagram).
    return chart && !["number_line", "histogram", "bar"].includes(chart.value.kind) &&
      !chart.links.some((link) => link.role !== "tick_label" && !(link.role === "annotation" && chart.value.kind !== "sketch") && /\d\s?°/.test(String(text.get(link.block) ?? ""))) ? chart : null;
  };
  const found = read();
  if (found && (Array.isArray(found) || found.value.kind !== "sketch")) return found;
  const [x0, y0, x1, y1] = block.box, words = (b) => String(text.get(b) ?? "").trim();
  const height = (b) => (b.box[3] - b.box[1]) / Math.max(1, b.lines?.length ?? 1);
  // Short text and formulas round the figure, `reach` line heights below it.
  const around = (reach) => blocks.filter((b) => {
    if (!["text", "equation"].includes(b.kind) || b.owner || b.choice || !b.box) return false;
    const [a, c, d, e] = b.box, h = height(b), printed = words(b);
    return h > 0 && printed && (printed.length <= 30 || (printed.split(/\s+/).length >= 4 && /^[−–-]?\d[\d.,]*(?:\s+[−–-]?\d[\d.,]*)+$/.test(printed))) && !/[.?:;,]$|^\[|^(?:Fig(?:ure)?|Table)\b/i.test(printed) &&
      a < x1 + 3 * h && d > x0 - 4 * h && c < y1 + reach * h && e > y0 - 2 * h;
  });
  // The chart read with those of `loose` that it links in one of `roles`.
  const joined = (loose, roles) => {
    const linked = (chart) => chart && !Array.isArray(chart)
      ? loose.filter((b) => chart.links.some((link) => link.block === b && roles.includes(link.role))) : [];
    for (const b of loose) b.owner = block;
    const own = linked(read());
    for (const b of loose) if (!own.includes(b)) delete b.owner;
    const chart = own.length ? read() : null;
    if (chart && linked(chart).length === own.length) return chart;
    for (const b of own) delete b.owner;
    return null;
  };
  let chart = found;
  // First what stands close, then a title further below, under a row of names.
  if (!found || found.value.axes.some(({ title, quantity, symbol, unit }) => !title && !quantity && !symbol && !unit))
    for (const reach of [2, 3.5]) {
      const loose = around(reach).filter((b) => b.kind === "text" && !/^NOT TO|SCALE$/i.test(words(b)));
      if (!loose.length || loose.length > 10) break;
      const titled = joined(loose, ["axis_caption", "tick_label"]);
      if (titled) {
        chart = titled;
        break;
      }
    }
  if (chart?.value?.kind !== "sketch") return chart;
  // What stands in the figure or just under it is printed on the graph: it is
  // placed there too, or the graph is not complete.
  const on = () => around(1.2).filter((b) => b.box[0] < x1 + 2 && b.box[2] > x0 - 2 && b.box[3] > y0 && (words(b).length <= 12 || b.box[3] < y1));
  const more = on();
  if (more.length && more.length <= 10) chart = joined(more, ["axis_caption", "tick_label", "mark_label", "series_label", "annotation"]) ?? chart;
  if (chart.completeness !== "complete" || !on().length) return chart;
  return { ...chart, completeness: "partial", value: { ...chart.value, unrepresented: [{ key: "labels", reasons: ["unplaced_label"] }] } };
}

// The chart read from one area of a figure (the whole figure, or one side of
// it) and the figure's labels in that area.
function figureChart(block, area, owned, number, blocks, text, lines, paths, images, symbolLabels, patterns) {
  let chart = readChart(area, number, blocks, owned, text, lines, paths, images, undefined, patterns);
  const whole = chart ? torn(chart) : new Set();
  if (whole.size) chart = readChart(area, number, blocks, owned, text, lines, paths, images, whole, patterns);
  if (!chart || torn(chart).size) return null;
  const rotated = chart.links.some((link) => link.role === "tick_label" &&
    (link.block.lines ?? []).some((id) => { const lean = Math.abs(lines[id]?.direction?.[1] ?? 0); return lean > 0.01 && lean <= 0.3; }));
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

// A graph whose options are letters printed on it ("A" to "D" under its x
// axis): the MCQ layout gives each letter to its option, and the origin's "O"
// and the axis's title to the option nearest. The graph takes them back as its
// labels (a letter stays its option's answer) only when it then reads as a
// sketch in which every letter names something.
export function claimLetterOptions(number, blocks, text, lines, paths, images = [], options = {}) {
  const printed = (b) => String(text.get(b) ?? "").trim(), high = (b) => (b.box[3] - b.box[1]) / (b.lines?.length || 1);
  const held = blocks.filter((b) => b.choice), names = new Set(held.map((b) => b.choice));
  const letters = held.filter((b) => b.kind === "text" && b.box && printed(b) === String(b.choice));
  if (names.size < 3 || letters.length !== names.size || new Set(letters.map((b) => b.choice)).size !== names.size) return;
  const figures = blocks.filter((b) => ["graph", "figure"].includes(b.kind) && b.box && !b.choice);
  if (figures.length !== 1 || held.some((b) => b.kind !== "text" || !b.box || (b.owner && b.owner !== figures[0]))) return;
  const [figure] = figures, near = (b, reach) => b.box[0] < figure.box[2] + 3 * high(b) && b.box[2] > figure.box[0] - 6 * high(b) &&
    b.box[1] < figure.box[3] + reach * high(b) && b.box[3] > figure.box[1] - high(b);
  if (!letters.every((b) => near(b, 1.5)) || !held.every((b) => near(b, 4.5))) return;
  const before = held.map((b) => [b, b.owner]);
  for (const b of held) b.owner = figure;
  const chart = mcqChart(figure, number, blocks, text, lines, paths, images, options);
  const read = (b) => !Array.isArray(chart) && chart?.links.some((link) => link.block === b && link.role !== "label");
  if (chart?.value?.kind === "sketch" && held.every(read)) for (const b of held) { if (!letters.includes(b)) delete b.choice; }
  else for (const [b, owner] of before) if (owner) b.owner = owner; else delete b.owner;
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
    return stacked(a.box, b.box, 0.75 * h / height(a)) && [Math.abs(a.box[0] - b.box[0]), Math.abs(a.box[2] - b.box[2]),
      Math.abs(a.box[0] + a.box[2] - b.box[0] - b.box[2]) / 2].some((d) => d <= 0.3 * h);
  };
  // Graphs side by side that repeat one y title: the words between two of them that
  // say what stands left of the first are the second's (mcq_chart 64).
  for (const figure of figures) {
    const next = figures.filter((other) => other !== figure && other.box[0] > figure.box[2] && Math.abs(other.box[1] - figure.box[1]) <= 5 && Math.abs(other.box[3] - figure.box[3]) <= 5).sort((p, q) => p.box[0] - q.box[0])[0];
    if (!next) continue;
    const worded = blocks.filter((b) => b.kind === "text" && b.box && /\p{L}/u.test(printed(b)) && b.box[1] >= figure.box[1] - 3 && b.box[3] <= figure.box[3] + 3).sort((p, q) => p.box[1] - q.box[1] || p.box[0] - q.box[0]);
    const between = worded.filter((b) => b.box[0] >= figure.box[2] && b.box[2] <= next.box[0] + 1), own = worded.filter((b) => b.box[2] <= figure.box[0] + 1 && (b.owner === figure || !b.owner) && !/^[A-D]$/.test(printed(b)));
    const say = (list) => list.map(printed).join(" ").replace(/\s+/g, " ");
    if (!between.length || say(between).length < 3 || say(between) !== say(own)) continue;
    for (const b of between) {
      b.owner = next;
      if (next.choice) b.choice = next.choice;
      else delete b.choice;
    }
  }
  const unplaced = (owner, label) => figures.includes(owner) &&
    Boolean(mcqChart(owner, number, blocks, text, lines, paths, images, options)?.links
      .some((link) => link.block === label && link.role === "label"));
  for (const figure of figures) {
    const free = (b) => b.kind === "text" && b.owner !== figure && b.box && b.lines?.length === 1 && height(b) > 0 &&
      printed(b) && !/[.?:]$/.test(printed(b));
    // A whole title may be one block of two or three lines ("quantity" over "of money").
    const high = (b) => height(b) / (b.lines?.length || 1);
    const open = (b) => !b.owner && (b.choice ?? null) === (figure.choice ?? null), loose = blocks.filter((b) => free(b) && open(b));
    const whole = blocks.filter((b) => b.kind === "text" && open(b) && b.box && height(b) > 0 && b.lines?.length <= 3 && printed(b) && !/[.?:]$/.test(printed(b)) && printed(b).length <= 40);
    const owned = blocks.filter((b) => b.kind === "text" && b.owner === figure && b.box && height(b) > 0);
    // The figure's left edge, or that of the names it owns there (a guide's "P1").
    const left = Math.min(figure.box[0], ...owned.filter((b) => b.box[2] <= figure.box[0] + 0.5 * height(b) &&
      figure.box[1] <= b.box[1] && b.box[3] <= figure.box[3]).map((b) => b.box[0]));
    const beside = whole.filter((b) => [figure.box[0], left].some((edge) => edge - 3.5 * high(b) <= b.box[2] && b.box[2] <= edge + 0.5 * high(b)) &&
      figure.box[1] <= (b.box[1] + b.box[3]) / 2 && (b.box[1] + b.box[3]) / 2 <= figure.box[3]);
    // The x axis's title left loose under the figure's right half, below a row of names.
    const below = whole.filter((b) => b.box[1] >= figure.box[3] - 0.5 * high(b) && b.box[1] - figure.box[3] <= 3.5 * high(b) &&
      b.box[0] >= (figure.box[0] + figure.box[2]) / 2 - 1.5 * high(b) && b.box[2] <= figure.box[2] + 3 * high(b));
    // A line of the title may have gone to the option beside, or to its graph.
    const lent = blocks.filter((b) => free(b) && !loose.includes(b) && b.owner !== figure &&
      owned.some((line) => aligned(line, b)) && (!b.owner || unplaced(b.owner, b)));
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
    if (doubtful) continue;
    // A title left wholly loose: one stacked group beside the figure or under it.
    const sides = [beside, below].map((side) => {
      const group = side.filter((b) => !taken.includes(b)).slice(0, 1);
      for (let grown = group.length > 0; grown;) {
        grown = false;
        for (const b of whole) if (!group.includes(b) && !taken.includes(b) && group.some((line) => aligned(line, b))) group.push(b), grown = true;
      }
      return side.every((b) => taken.includes(b) || group.includes(b)) ? group : [];
    });
    // The name of a line that reaches out of the figure ("world supply of steel plus tariff").
    const jutting = whole.filter((b) => b.lines.length === 1 && b.box[0] < figure.box[2] && b.box[2] > figure.box[2] + high(b) && b.box[0] > (figure.box[0] + figure.box[2]) / 2 &&
      b.box[1] >= figure.box[1] && b.box[3] <= figure.box[3]);
    const tries = [[...taken, ...sides.flat(), ...jutting], [...taken, ...sides.flat()], taken, ...sides].map((list) => [...new Set(list)])
      .filter((list, k, all) => list.length && all.findIndex((other) => other.length === list.length && other.every((b) => list.includes(b))) === k);
    for (const list of tries) {
      const before = list.map((b) => [b, b.owner]);
      for (const b of list) b.owner = figure;
      const chart = mcqChart(figure, number, blocks, text, lines, paths, images, options);
      // Two graphs in one figure take a currency or words beside them as an axis's title.
      const two = Array.isArray(chart) && list.every((b) => chart.some(({ links }) => links.some((link) => link.block === b && link.role === "axis_caption")));
      if (two || chart?.value?.kind === "sketch" && list.every((b) => chart.links.some((link) => link.block === b && (link.role === "axis_caption" || (jutting.includes(b) && link.role !== "label"))))) {
        for (const b of list) {
          if (figure.choice) b.choice = figure.choice;
          else delete b.choice;
        }
        break;
      }
      for (const [b, owner] of before) {
        if (owner) b.owner = owner;
        else delete b.owner;
      }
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
  return isItalic(lead) && /^\p{L}[₀-₉ₐ-ₜ⁰-⁹]*$/u.test(letter) &&
    rest.every((span) => span.size < 0.85 * lead.size && /^[\p{L}\p{N}]{1,2}$/u.test(String(span.decoded_text ?? span.text).trim()));
}

// Two text boxes set line over line: overlapping across, the gap between
// them under half the first's height.
function stacked([x0, y0, x1, y1], [a0, b0, a1, b1], most = 0.5) {
  const gap = Math.max(b0 - y1, y0 - b1);
  return Math.min(x1, a1) > Math.max(x0, a0) && gap >= -0.5 * (y1 - y0) && gap <= most * (y1 - y0);
}

function readChart(block, number, blocks, owned, text, lines, paths, images, whole, patterns) {
  // A function's name set in two ("f" and "( )x", the letter printed in the gap) is one name.
  const words = (label) => String(text.get(label) ?? "").trim(), parted = owned.flatMap((rest) => {
    const inner = words(rest).match(/^\(\s+\)\s*(\p{Ll})$/u)?.[1], first = inner && rest.box ? owned.filter((label) => label.box && /^\p{L}$/u.test(words(label)) &&
      Math.abs(label.box[2] - rest.box[0]) <= 3 && Math.abs(label.box[1] - rest.box[1]) <= 3) : [];
    return first.length === 1 ? [{ first: first[0], rest, name: words(first[0]) + "(" + inner + ")" }] : [];
  });
  if (parted.length) {
    const box = ({ first, rest }) => [first.box[0], Math.min(first.box[1], rest.box[1]), rest.box[2], Math.max(first.box[3], rest.box[3])];
    const joined = new Map(parted.map((one) => [one.first, { ...one.first, lines: [], box: box(one) }]));
    const chart = readChart(block, number, blocks, owned.filter((label) => !parted.some(({ rest }) => rest === label)).map((label) => joined.get(label) ?? label),
      new Map([...text, ...parted.map(({ first, name }) => [joined.get(first), name])]), lines, paths, images, whole, patterns);
    if (chart) chart.links = chart.links.flatMap((link) => {
      const own = parted.find(({ first }) => joined.get(first) === link.block);
      return own ? [{ ...link, block: own.first }, { ...link, block: own.rest }] : [link];
    });
    return chart;
  }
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
    new Set(), images, blocks.filter((other) => other !== block), sketch ? patterns && { kinds: patterns.kinds, areas: patterns.areas, found: [] } : patterns);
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
  const notes = chart.value.unrepresented ?? [], { empty: _, ...value } = chart.value,
    reasons = [...new Set([...(notes.find((note) => note.key === "series")?.reasons ?? []), "outside_ink"])];
  return { ...chart, completeness: "partial", value: { ...value, unrepresented: [{ key: "series", reasons }, ...notes.filter((note) => note.key !== "series")] } };
}

// One key printed beside one option's graph names the lines of the other
// options' graphs too (mcq_chart 59). A graph takes the names only when it has
// the same axes, prints no name of its own, and each of its series is drawn as
// exactly one of the key's, no two as the same; `label_from` is the option
// whose key it is. What is printed at the graph itself does not change.
export function shareKey(blocks) {
  const charts = blocks.filter((block) => block.choice && block.chart && !block.charts).map((block) => ({ choice: block.choice, value: block.chart.value }));
  const holders = charts.filter(({ value }) => value.legend);
  if (holders.length !== 1) return;
  const [{ choice, value: keyed }] = holders;
  const drawn = (value, series) => {
    const { dashed, dash, fill, stroke, beads } = value.layout.series?.[series.key] ?? {};
    return { kind: ["line", "curve"].includes(series.kind) ? "line" : series.kind, marker: series.marker, dashed: Boolean(dashed), dash, fill, stroke, beads: Boolean(beads) };
  };
  const alike = (a, b) => ["kind", "marker", "dashed", "fill", "stroke", "beads"].every((k) => a[k] === b[k]) && kin(a.dash, b.dash);
  const axes = (value) => JSON.stringify(value.axes.map(({ key, quantity, unit }) => [key, quantity, unit]));
  const samples = (keyed.series ?? []).map((series) => ({ label: series.label, style: drawn(keyed, series) }));
  if (samples.length < 2 || samples.some(({ label }) => !label)) return;
  for (const { value } of charts) {
    if (value === keyed || !value.series?.length || value.series.some(({ label }) => label) || axes(value) !== axes(keyed)) continue;
    const names = value.series.map((series) => samples.filter(({ style }) => alike(style, drawn(value, series))));
    if (names.some((found) => found.length !== 1) || new Set(names.flat()).size !== names.length) continue;
    value.series.forEach((series, i) => Object.assign(series, { label: names[i][0].label, label_from: choice }));
  }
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
function sketchSeries(chart, block, owned, text, paths, ...rest) {
  const [a, b, c, d] = block.box;
  return bestRead((ink) => sketchOf(chart, block, owned, text, ink, ...rest), paths, [a - 3, b - 3, c + 3, d + 3], new Set(chart.paints));
}

function sketchOf(chart, block, owned, text, paths, excluded, images = [], siblings = [], patterns = null) {
  const { layout } = chart.value, [xLine, yLine] = [layout.axes["axis:x"].line, layout.axes["axis:y"].line];
  const { marks, ink } = sketchMarks(chart, block, owned, paths, text);
  const origin = [yLine[0][0], xLine[0][1]], far = [Math.max(xLine[0][0], xLine[1][0]), Math.min(yLine[0][1], yLine[1][1])];
  const lengths = [far[0] - origin[0], origin[1] - far[1]];
  if (!(lengths[0] > 0 && lengths[1] > 0)) return null;
  const unit = (orientation) => ({ key: "axis:" + orientation, orientation, scale: "linear", minor: 0.01,
    ticks: [{ key: "tick:" + orientation + ":0", label: "0", value: 0 }, { key: "tick:" + orientation + ":1", label: "1", value: 1 }] });
  const found = chartSeries({ ...chart, value: { ...chart.value, axes: [unit("x"), unit("y")], layout: { ...layout, axes: {
    "axis:x": { ...layout.axes["axis:x"], ticks: [origin[0], far[0]] },
    "axis:y": { ...layout.axes["axis:y"], ticks: [origin[1], far[1]] },
  } } } }, block, owned, text, ink, excluded, images, siblings, patterns);
  // Axes with nothing drawn on them are there to be drawn on, unless a letter is all that names them.
  if (!found || (found.value.empty && !marks.length && !chart.value.axes.every(({ quantity, title, unit }) => quantity || title || unit))) return null;
  if (marks.length) delete found.value.empty;
  const { leaders = [], arcs = [], ...read } = found;
  marks.push(...arcs.map((arc) => ({ kind: "arc", ...arc })));
  // An upright line (an arrow marking a height, "Ea") is not a plotted
  // function. Lines that meet end to end are one drawing read in pieces (a
  // wave): one's end is the other's start. Lines that share a start (or an
  // end) and fan out are separate series. Precision over recall: only a line whose shape is confirmed keeps
  // its points; the rest are left unread, so no doubtful value is stored.
  const drawn = (read.value.series ?? []).filter((entry) => ["line", "curve"].includes(entry.kind));
  // A curve's own Béziers (from its source paths), in sketchShape's space (pt
  // from the origin, y up): those whose ends lie on its sampled points.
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
  // A curve that runs left to right all the way keeps its points also where
  // its shape has no words (over five pieces, a wave that starts mid-hump), and
  // the dots of named points keep theirs (mcq_chart 29).
  const onward = (entry) => entry.points.every(([x], i) => !i || x >= entry.points[i - 1][0] - 0.5 / lengths[0]);
  // So does one that turns back once (a backward-bending supply curve).
  const bentBack = ({ points }) => {
    const ways = points.slice(1).map(([x], i) => (x - points[i][0]) * lengths[0]).filter((d) => Math.abs(d) > 0.05).map(Math.sign);
    return ways.filter((way, i) => i && way !== ways[i - 1]).length === 1 && Math.hypot(at(points[0])[0] - at(points.at(-1))[0], at(points[0])[1] - at(points.at(-1))[1]) > 0.25 * Math.min(...lengths);
  };
  // Any other line that was read keeps its places too, but leaves the chart
  // partly read; only what is no line at all is dropped.
  // A straight upright line over half the plot's height (a perfectly inelastic
  // supply) is one too, its shape without words.
  // So is a shorter one dropped from another line to the x axis ("M").
  const dropped = ({ points }) => { const [foot, top] = [points[0], points.at(-1)].sort((p, q) => p[1] - q[1]); return Math.abs(foot[1]) * lengths[1] <= 1.5 && drawn.some((other) => !upright(other) && other.points.some((p, i) => i && offSegment(at(top), at(other.points[i - 1]), at(p)) <= 1.5)); };
  const tall = (entry) => entry.kind === "line" && upright(entry) && !joined(entry) && (Math.abs(entry.points[0][1] - entry.points.at(-1)[1]) >= 0.45 || dropped(entry));
  // And an upright one from one plotted dot to another.
  const dots = (read.value.series ?? []).filter(({ kind }) => kind === "points").flatMap(({ points }) => points);
  const dotted = (entry) => entry.kind === "line" && [entry.points[0], entry.points.at(-1)].every((end) => dots.some((dot) => meets(end, dot)));
  const odd = drawn.some((entry) => !shapes.has(entry) && !tall(entry) && !dotted(entry) && !(entry.kind === "curve" && !upright(entry) && (onward(entry) || (!joined(entry) && bentBack(entry)))));
  if (odd) read.value.unrepresented = [{ key: "series", reasons: [...new Set([...(read.value.unrepresented?.[0]?.reasons ?? []), "unread_marks"])] }];
  const unread = new Set((read.value.series ?? []).filter((entry) => !drawn.includes(entry) && !["points", "bars"].includes(entry.kind)));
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
    return { ...entry, coordinates: "axis_fraction", ...(shapes.has(entry) ? { shape: shapes.get(entry) } : {}), ...(turning ? { extrema: [turning] } : {}) };
  });
  // A tinted area ("the shaded region") is placed as the lines are.
  if (read.value.shapes) read.value = { ...read.value, shapes: read.value.shapes.map((shape) => ({ ...shape, coordinates: "axis_fraction" })) };
  const fraction = ([x, y]) => [round((x - origin[0]) / lengths[0]), round((origin[1] - y) / lengths[1])];
  const plotted = (series ?? []).filter((entry) => Array.isArray(entry.points) && entry.kind !== "points")
    .map((entry) => ({ entry, points: entry.points.map(([x, y]) => [origin[0] + x * lengths[0], origin[1] - y * lengths[1]]) }));
  // Short strokes across an axis: the tick at a named place on it.
  const stubs = paths.filter((path) => path.paint === "stroke" && path.bbox).flatMap((path) => subpaths(path)).filter((points) => points.length === 2 && distance(...points) >= 2 && distance(...points) <= 10)
    .filter(([a, b]) => [0, 1].some((k) => Math.abs(a[k] - b[k]) <= 0.3 && Math.min(a[1 - k], b[1 - k]) <= origin[1 - k] + 1.5 && Math.max(a[1 - k], b[1 - k]) >= origin[1 - k] - 1.5 && Math.abs(a[k] - origin[k]) > 2));
  // A capital beside the y axis is the name of a place on it when another caption
  // gives the axis's own symbol ("V" under "v (m s⁻¹)").
  const own = read.links.filter((link) => link.role === "axis_caption" && link.key === "axis:y"), symbol = chart.value.axes.find((axis) => axis.orientation === "y").symbol;
  if (symbol && own.length > 1) for (const link of own) {
    const printed = String(text.get(link.block) ?? "").trim();
    if (/^\p{Lu}$/u.test(printed) && printed !== symbol && link.block.box[2] <= origin[0] + 1 && link.block.box[1] > far[1]) Object.assign(link, { role: "label", key: "" });
  }
  const named = sketchLabels({ links: read.links, annotations: read.value.annotations ?? [], layout: read.value.layout, text, origin, lengths, fraction, series: series ?? [], plotted, marks, leaders, stubs });
  for (const [i, mark] of marks.entries()) for (const block of mark.names ?? []) {
    const link = named.links.find((one) => one.role === "label" && one.block === block);
    if (link) Object.assign(link, { role: "mark_label", key: "mark:" + (i + 1) }), Object.assign(mark, { name: String(text.get(block)).trim(), box: block.box });
  }
  const drawnMarks = marks.map(({ kind, points, heads, name }, i) => ({ key: "mark:" + (i + 1), kind, points: points.map(fraction),
    ...(heads ? { heads } : {}), ...(name ? { label: name } : {}) }));
  // Pictures in the figure are not on the chart: it is never complete with them.
  const stripes = new Set(areasOn(patterns, layout.plot).flatMap(({ seqnos }) => seqnos));
  const pictured = images.some((image) => {
    if (stripes.has(image.seqno)) return false;
    const b = "visibleBox" in image ? image.visibleBox : image.bbox;
    return b && Math.min(b[2], block.box[2]) - Math.max(b[0], block.box[0]) > 2 && Math.min(b[3], block.box[3]) - Math.max(b[1], block.box[1]) > 2;
  });
  const reasons = [...new Set([...(pictured ? ["raster"] : []), ...(read.value.unrepresented?.[0]?.reasons ?? []),
    ...(series?.length || read.value.empty ? [] : ["unread_marks"]), ...(named.links.some((link) => link.role === "label") ? ["unread_labels"] : [])])];
  const { annotations: _, unrepresented: __, ...value } = read.value, { annotations: ___, leaders: ____, ...placed } = value.layout;
  return { ...read, links: named.links, completeness: reasons.length ? "partial" : "complete",
    series_paints: { ...read.series_paints, ...Object.fromEntries(marks.map((mark, i) => ["mark:" + (i + 1), mark.paints])) },
    value: { ...value, kind: "sketch", axes: named.title ? chart.value.axes.map((axis) => (axis.orientation === "x" ? { ...axis, quantity: named.title } : axis)) : chart.value.axes, ...(series ? { series } : {}), ...(marks.length ? { marks: drawnMarks } : {}),
      ...(named.annotations.length ? { annotations: named.annotations } : {}),
      ...(reasons.length ? { unrepresented: [{ key: "series", reasons }] } : {}),
      layout: { ...placed, axes: layout.axes,
        ...(marks.length ? { marks: Object.fromEntries(marks.map(({ width, dashed, open, box, lines }, i) => ["mark:" + (i + 1),
          { width: round(width), ...(dashed ? { dashed } : {}), ...(open ? { open } : {}), ...(box ? { label: box.map(round), ...(lines ? { lines } : {}) } : {}) }])) } : {}),
        ...(named.names.size ? { series: Object.fromEntries(Object.entries(placed.series ?? {}).map(([key, lay]) => [key, named.names.has(key) ? { ...lay, label: named.names.get(key).map(round) } : lay])) } : {}),
        ...(named.annotations.length ? { annotations: named.placed } : {}),
        ...nameLeaders(leaders, named.links) } } };
}

const round = (value) => Math.round(value * 1000) / 1000;
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const joinBoxes = (boxes) => [0, 1].map((k) => Math.min(...boxes.map((box) => box[k]))).concat([2, 3].map((k) => Math.max(...boxes.map((box) => box[k]))));
// How far a point lies from a box (0 inside it).
const offBox = ([x, y], [a, b, c, d]) => Math.hypot(Math.max(a - x, 0, x - c), Math.max(b - y, 0, y - d));

// Strokes of a sketch graph that are marks on it, not plotted lines (schema
// §5 `marks`), taken from the ink before its lines are read:
// - an arrow: a straight solid stroke ending in a small filled head at one end
//   or both, the head's tip on the stroke's line (never an axis's head);
// - a guide: a level or upright line, dashed, or solid but thinner than two
//   thirds of the axes and starting on one of them away from any label (a
//   leader ends at its label; over six such lines are a grid), that marks a
//   level or a place. Dashes join along their line with the solid caps drawn
//   apart at their ends; one dashed path may also run from one axis to a
//   point and on to the other axis.
// Returns the marks in page points and the ink left: of a path that draws
// more than a mark (a level and its arrow in one path) the rest stays.
function sketchMarks(chart, block, owned, ink, text) {
  const axes = Object.values(chart.value.layout.axes).map(({ line }) => line), [x0, y0, x1, y1] = chart.value.layout.plot;
  const around = ([a, b, c, d]) => block.box[0] - 3 <= a && c <= block.box[2] + 3 && block.box[1] - 3 <= b && d <= block.box[3] + 3;
  const onAxis = (p) => axes.some(([a, b]) => offSegment(p, a, b) <= 1.5);
  const own = new Set(chart.paints), runs = [], heads = [];
  for (const path of ink) {
    if (!path.bbox || own.has(path.seqno) || !around(path.bbox)) continue;
    // A dot, drawn with curves alone, is no arrowhead.
    const head = path.paint !== "stroke" && !(path.segments.every(([op]) => op !== "L") && roundPath(path, subpaths(path))) && arrowShape(path);
    // Where the axes meet neither has its arrowhead: one there points at the place.
    if (head && !axes.flat().some((end, i, all) => !all.some((other, k) => Math.floor(k / 2) !== Math.floor(i / 2) && distance(end, other) <= 1.5) && head.points.some((p) => distance(p, end) <= 6))) heads.push({ path, points: head.points });
    if (path.paint !== "stroke") continue;
    const dashed = Boolean(path.dash?.length) || dashRun(subpaths(path));
    // An open head: two short strokes of one length meeting in its tip.
    const [open, ...rest] = subpaths(path);
    if (open?.length === 3 && !rest.length && !dashed && Math.max(path.bbox[2] - path.bbox[0], path.bbox[3] - path.bbox[1]) <= 12) {
      const [a, tip, b] = open, legs = [distance(a, tip), distance(b, tip)];
      if (Math.abs(legs[0] - legs[1]) <= 0.5 && legs[0] >= 3 && distance(a, b) <= 1.6 * legs[0] && distance(a, b) >= 0.5 * legs[0]) heads.push({ path, points: open, open: true });
    }
    for (const run of apart(path, mixedSegments(path).map(([a, b, controls]) => ({ a, b, controls })))) {
      const [points] = subpaths(run);
      if (points) runs.push({ path, run, points, dashed, width: run.lineWidth });
    }
  }
  const marks = [], taken = new Set();
  const mark = (found, entry) => {
    found.forEach((run) => taken.add(run));
    marks.push({ ...entry, width: found[0].width, paints: [...new Set([...found.map((run) => run.path.seqno), ...(entry.paints ?? [])])] });
  };
  // The one head at a stroke's end: across its line, its back on the stroke.
  const headAt = (from, to) => {
    const length = distance(from, to), u = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
    const along = (p) => (p[0] - to[0]) * u[0] + (p[1] - to[1]) * u[1], off = (p) => (p[0] - to[0]) * u[1] - (p[1] - to[1]) * u[0];
    const found = heads.map(({ path, points, open }) => ({ path, points, open, tip: points.reduce((p, q) => (along(q) > along(p) ? q : p)) }))
      .filter(({ points, tip }) => Math.abs(off(tip)) <= 1 && along(tip) >= -1 && along(tip) <= 12 && points.every((p) => along(p) >= -12) &&
        points.some((p) => along(p) <= 1.5 && off(p) > 0.5) && points.some((p) => along(p) <= 1.5 && off(p) < -0.5));
    return found.length === 1 ? found[0] : null;
  };
  // A level and the shaft of an arrow that rises or falls from it may be one
  // stroke, square at the corner: the shaft is cut off where it turns.
  for (const run of [...runs]) {
    const { points } = run, [b, c] = points.slice(-2), a = points.at(-3);
    if (points.length !== 3 || run.dashed || run.run.segments.some(([op]) => op === "C") || distance(b, c) < 5 || !headAt(b, c) ||
      Math.abs((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) > 0.05 * distance(a, b) * distance(b, c)) continue;
    const cut = [[a, b], [b, c]].flatMap(([from, to]) => apart(run.path, [{ a: from, b: to }]));
    runs.splice(runs.indexOf(run), 1, ...cut.map((one) => ({ path: run.path, run: one, points: subpaths(one)[0], dashed: false, width: run.width })));
  }
  // A large circle drawn on the axes is a shape on them, no function (mcq_chart 66).
  for (const run of runs) {
    const [a, b, c, d] = run.run.bbox, centre = [(a + c) / 2, (b + d) / 2], r = (c - a) / 2;
    if (r < 20 || run.dashed || Math.abs(d - b - 2 * r) > 0.01 * r || run.run.segments.filter(([op]) => op === "C").length < 2 || distance(run.points[0], run.points.at(-1)) > 0.5 ||
      run.points.some((p) => Math.abs(distance(p, centre) - r) > 0.02 * r)) continue;
    mark([run], { kind: "circle", centre, radius: r, points: Array.from({ length: 73 }, (_, i) => [centre[0] + r * Math.cos(i * Math.PI / 36), centre[1] + r * Math.sin(i * Math.PI / 36)]) });
  }
  for (const run of runs) {
    const [a, b] = run.points;
    if (run.points.length !== 2 || taken.has(run) || distance(a, b) < 5) continue;
    const start = headAt(b, a), end = headAt(a, b), open = Boolean((start ?? end)?.open);
    if ((!start && !end) || (run.dashed && !open)) continue;
    const points = [start?.tip ?? a, end?.tip ?? b], used = [start, end].filter(Boolean).map(({ path }) => path);
    mark([run], { kind: "arrow", points: end ? points : points.reverse(), heads: start && end ? ["start", "end"] : ["end"], ...(run.dashed ? { dashed: true } : {}), ...(open ? { open } : {}), paints: used.map((path) => path.seqno) });
    used.forEach((path) => taken.add(path));
  }
  // A bracket over a stretch of the graph (mcq_chart 48): a level stroke with a
  // short upright one across each end, and a label just over or under it.
  for (const run of runs) {
    const [a, b] = [...run.points].sort((p, q) => p[0] - q[0]);
    if (run.points.length !== 2 || run.dashed || taken.has(run) || Math.abs(a[1] - b[1]) > 0.3 || distance(a, b) < 8 || onAxis(a) || onAxis(b)) continue;
    const ends = [a, b].map((end) => runs.filter((other) => other !== run && other.points.length === 2 && !other.dashed && !taken.has(other) &&
      other.points.every((p) => Math.abs(p[0] - end[0]) <= 0.5) && distance(...other.points) >= 3 && distance(...other.points) <= 12 &&
      Math.min(...other.points.map((p) => p[1])) <= a[1] + 0.3 && Math.max(...other.points.map((p) => p[1])) >= a[1] - 0.3));
    const names = owned.filter(({ box: [p, q, r, s] }) => Math.abs((p + r) / 2 - (a[0] + b[0]) / 2) <= 5 && Math.max(q - a[1], a[1] - s) <= 1.2 * (s - q));
    if (ends.some((list) => list.length !== 1) || names.length !== 1 || !String(text.get(names[0]) ?? "").trim()) continue;
    const caps = ends.map(([cap], i) => { const ys = cap.points.map((p) => p[1]), x = [a, b][i][0]; return [[x, Math.min(...ys)], [x, Math.max(...ys)], [x, a[1]]]; });
    mark([run, ...ends.flat()], { kind: "bracket", points: [...caps[0], caps[1][2], caps[1][0], caps[1][1]], names });
  }
  // Or one stroke: its two ends turned the same way, a brace's point allowed.
  for (const run of runs) {
    const { points } = run, [a, b, c, d] = [points[0], points[1], points.at(-2), points.at(-1)], legs = [b[1] - a[1], c[1] - d[1]];
    if (points.length < 4 || run.dashed || taken.has(run) || Math.abs(a[0] - b[0]) > 0.3 || Math.abs(c[0] - d[0]) > 0.3 || Math.abs(b[1] - c[1]) > 0.3 || Math.abs(b[0] - c[0]) < 8 ||
      Math.abs(legs[0] - legs[1]) > 1 || Math.abs(legs[0]) < 3 || Math.abs(legs[0]) > 12 || onAxis(a) || onAxis(d)) continue;
    const middle = points.slice(1, -1), over = middle.map((p) => (p[1] - b[1]) * Math.sign(legs[0]));
    if (over.some((v) => v < -0.3 || v > 8) || middle.some(([x]) => x < Math.min(b[0], c[0]) - 0.3 || x > Math.max(b[0], c[0]) + 0.3)) continue;
    const tip = b[1] + Math.sign(legs[0]) * Math.max(...over);
    const names = owned.filter(({ box: [p, q, , s], box }) => Math.abs((p + box[2]) / 2 - (b[0] + c[0]) / 2) <= 5 && Math.max(q - tip, tip - s) >= -1 && Math.max(q - tip, tip - s) <= 1.2 * (s - q));
    if (names.length === 1 && String(text.get(names[0]) ?? "").trim()) mark([run], { kind: "bracket", points, names });
  }
  // Level (k 0) or upright (k 1) straight strokes, and the dashes joined.
  const pieces = runs.filter((run) => !taken.has(run) && run.points.length === 2).flatMap((run) => {
    const [a, b] = run.points, k = Math.abs(a[1] - b[1]) <= 0.3 ? 0 : 1;
    return Math.abs(a[1 - k] - b[1 - k]) > 0.3 ? [] : [{ run, k, at: (a[1 - k] + b[1 - k]) / 2, lo: Math.min(a[k], b[k]), hi: Math.max(a[k], b[k]) }];
  });
  const beside = (p, q) => p.k === q.k && Math.abs(p.at - q.at) <= 0.3 && Math.abs(p.run.width - q.run.width) <= 0.05;
  const guides = [];
  for (const piece of pieces.filter(({ run }) => run.dashed).sort((p, q) => p.lo - q.lo)) {
    const line = guides.find((other) => beside(other, piece) && piece.lo - other.hi <= 4);
    if (line) line.hi = Math.max(line.hi, piece.hi), line.runs.push(piece.run);
    else guides.push({ ...piece, runs: [piece.run] });
  }
  for (const line of guides)
    for (const cap of pieces.filter(({ run, lo, hi }) => !run.dashed && hi - lo <= 3.5)) {
      if (!beside(line, cap) || line.runs.includes(cap.run) || Math.min(Math.abs(cap.lo - line.hi), Math.abs(line.lo - cap.hi)) > 3.5) continue;
      line.runs.push(cap.run);
      [line.lo, line.hi] = [Math.min(line.lo, cap.lo), Math.max(line.hi, cap.hi)];
    }
  // Two dashed guides that meet at a point may share one solid cap there, bent
  // at the corner: a level and an upright step, each on its guide's line.
  for (const run of runs) {
    const [a, b, c] = run.points;
    if (run.dashed || run.points.length !== 3 || distance(a, b) > 3.5 || distance(b, c) > 3.5) continue;
    const met = [a, c].map((end) => guides.filter((line) => Math.abs(line.run.width - run.width) <= 0.05 && Math.abs(b[1 - line.k] - line.at) <= 0.3 &&
      Math.abs(end[1 - line.k] - line.at) <= 0.3 && Math.abs(end[line.k] - (end[line.k] < b[line.k] ? line.hi : line.lo)) <= 3.5));
    if (met.some((list) => list.length !== 1) || met[0][0].k === met[1][0].k) continue;
    for (const [line] of met) [line.lo, line.hi, line.runs] = [Math.min(line.lo, b[line.k]), Math.max(line.hi, b[line.k]), [...line.runs, run]];
  }
  const labelled = (p) => owned.some(({ box }) => offBox(p, box) <= Math.max(3, (box[3] - box[1]) / 2));
  const thin = pieces.filter(({ run, k, lo, hi }) => !run.dashed && run.width <= 0.67 * (chart.weight ?? 0) && hi - lo >= 0.25 * (k ? y1 - y0 : x1 - x0) &&
    run.points.some(onAxis) && run.points.every((p) => onAxis(p) || !labelled(p)));
  if (thin.length <= 6) guides.push(...thin.map((piece) => ({ ...piece, runs: [piece.run] })));
  for (const { k, at, lo, hi, run, runs: found } of guides) {
    const points = k ? [[at, hi], [at, lo]] : [[lo, at], [hi, at]], [a, b] = points;
    if (hi - lo < 5 || hi < (k ? y0 : x0) || lo > (k ? y1 : x1) || axes.some(([p, q]) => offSegment(a, p, q) <= 1.5 && offSegment(b, p, q) <= 1.5)) continue;
    const dash = run.run.dash ?? [], dots = dash.length > 0 && dash.every((d, i) => i % 2 || d <= run.width);
    mark(found, { kind: "guide", points, ...(run.dashed ? { dashed: dots ? "dotted" : true } : {}) });
  }
  // A thin filled bar standing on the x axis is a guide too, from there up.
  for (const path of ink) {
    if (!path.bbox || own.has(path.seqno) || taken.has(path) || path.paint === "stroke" || path.paint === "endPath" || white(path)) continue;
    const [a, b, c, d] = path.bbox, x = (a + c) / 2;
    if (c - a > 1.5 || d - b < 20 || x < x0 + 2 || x > x1 || !onAxis([x, d])) continue;
    mark([{ path, width: paleInk(path) ? 0.4 * (c - a) : c - a }], { kind: "guide", points: [[x, y1], [x, b]] });
    taken.add(path);
  }
  for (const run of runs) {
    const [a, b, c] = run.points, straight = (p, q) => Math.min(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1])) <= 0.3;
    if (!taken.has(run) && run.dashed && run.points.length === 3 && straight(a, b) && straight(b, c) && onAxis(a) && onAxis(c)) mark([run], { kind: "guide", points: run.points, dashed: true });
  }
  const runsOf = Map.groupBy(runs, (run) => run.path);
  return { marks, ink: ink.flatMap((path) => {
    const parts = runsOf.get(path) ?? [];
    return taken.has(path) ? [] : parts.some((run) => taken.has(run)) ? parts.filter((run) => !taken.has(run)).map(({ run }) => run) : [path];
  }) };
}

// What the labels of a sketch graph name, once its lines, dots and marks are
// read (chartSeries names lines at their ends and dots beside them). Each rule
// takes a label only when it and what it names are each other's nearest by
// far; any label left makes the chart partial (`unread_labels`).
// - "O" beside the corner where the axes meet names the origin.
// - Words just over or under a level stretch, within its ends, name that level
//   ("reactants").
// - A label beside an arrow, level with some part of it, names the arrow.
// - A label past a guide's end, in line with it, names the guide: beyond the
//   axis it starts on ("P1"), or at an end that no plotted line passes.
// - A letter at the crossing of two lines names that point ("X").
// - Capital letters or numbers left, two or more, that all stand beside one line each
//   name the places on it nearest to them ("Which point ...?").
// - Letters beside unnamed dots name them, where only one sharing-out fits.
// - Several short names set as one label ("Q₁ Q₂") name the guides that end on
//   the x axis above them, or the ends of lines, one each from left to right.
// - Words with a leader, or a name at the tail of an arrow, say what lies at
//   the other end.
// - A name nearest to the end of an unnamed line, or the last name beside the
//   last unnamed line, names that line.
// - Printed coordinates and values beside a dot name it.
// - Three or more letters left in the areas between lines name those areas.
// - "NOT TO SCALE" is a note on the drawing.
// - One line of text centred over the plot, the last label left, is the
//   graph's title.
function sketchLabels({ links, annotations, layout, text, origin, lengths, fraction, series, plotted, marks, leaders, stubs = [] }) {
  links = links.map((link) => ({ ...link }));
  annotations = [...annotations];
  const placed = { ...layout.annotations }, [x0, y0, x1] = layout.plot;
  let title = null;
  const printed = (link) => String(text.get(link.block) ?? "").trim(), high = (box) => box[3] - box[1];
  const free = (test = () => true) => links.filter((link) => link.role === "label" && link.block.box && !marks.some(({ names }) => names?.includes(link.block)) && test(printed(link), link.block.box));
  const annotate = (link, at, extra = {}) => {
    const name = printed(link), box = link.block.box, used = new Set(annotations.map((note) => note.key));
    let key = "annotation:" + name;
    for (let k = 2; used.has(key); k++) key = "annotation:" + name + ":" + k;
    const dx = at && (box[0] + box[2]) / 2 - at[0], dy = at && (box[1] + box[3]) / 2 - at[1];
    const anchor = !at ? "" : (dy < -0.4 * Math.abs(dx) ? "n" : dy > 0.4 * Math.abs(dx) ? "s" : "") + (dx > 0.4 * Math.abs(dy) ? "e" : dx < -0.4 * Math.abs(dy) ? "w" : "");
    annotations.push({ key, label_ref: name, ...(at ? { at: fraction(at) } : {}), ...(anchor ? { anchor } : {}), ...extra });
    placed[key] = { label: box.map(round) };
    Object.assign(link, { role: "annotation", key });
    return key;
  };
  const linesOf = (group) => group.map((link) => ({ text: printed(link), box: link.block.box.map(round) }));
  // Labels that say one thing over several lines, as one annotation, which
  // keeps its printed lines.
  const annotateAll = (group, at, extra) => {
    const whole = { role: "label", key: "", block: { ...group[0].block, box: joinBoxes(group.map((link) => link.block.box)) } };
    text = new Map([...text, [whole.block, group.map(printed).join(" ")]]);
    const key = annotate(whole, at, extra);
    if (group.length > 1) placed[key].lines = linesOf(group);
    for (const link of group) Object.assign(link, { role: "annotation", key });
    return key;
  };
  // Labels and what they name, each the other's nearest by far: nothing else
  // of either kind within twice the distance (and 2 pt). gap: Infinity where
  // a label cannot name it.
  const pairs = (labels, targets, gap) => {
    const table = labels.map((link) => targets.map((target) => gap(link.block.box, target)));
    const clear = (own, list) => Number.isFinite(own) && list.filter((d) => d <= Math.max(2 * own, own + 2)).length === 1;
    return labels.flatMap((link, i) => targets.flatMap((target, j) =>
      clear(table[i][j], table[i]) && clear(table[i][j], table.map((row) => row[j])) ? [[link, target]] : []));
  };
  const nearest = (box, points) => {
    const centre = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
    return points.slice(1).map((q, i) => {
      const p = points[i], [ux, uy] = [q[0] - p[0], q[1] - p[1]], t = Math.max(0, Math.min(1, ((centre[0] - p[0]) * ux + (centre[1] - p[1]) * uy) / (ux * ux + uy * uy || 1)));
      return [p[0] + t * ux, p[1] + t * uy];
    }).reduce((p, q) => (distance(q, centre) < distance(p, centre) ? q : p));
  };
  const letter = (name) => /^\p{Lu}[\p{L}\p{N}′'₀-₉]{0,2}$/u.test(name);
  const dots = series.filter((entry) => entry.kind === "points").flatMap((entry) => entry.points)
    .map(([x, y]) => [origin[0] + x * lengths[0], origin[1] - y * lengths[1]]);

  // Letters where a straight line cuts a circle, one beside each place ("A", "B").
  for (const { centre, radius } of marks.filter(({ kind }) => kind === "circle")) for (const { entry, points } of plotted) {
    if (points.length !== 2) continue;
    const [p, q] = points, long = distance(p, q), u = [(q[0] - p[0]) / long, (q[1] - p[1]) / long], along = (centre[0] - p[0]) * u[0] + (centre[1] - p[1]) * u[1];
    const off = Math.abs((centre[0] - p[0]) * u[1] - (centre[1] - p[1]) * u[0]), half = Math.sqrt(Math.max(0, radius ** 2 - off ** 2));
    const cuts = half ? [along - half, along + half].filter((t) => t > 0 && t < long).map((t) => [p[0] + t * u[0], p[1] + t * u[1]]) : [];
    const named = cuts.map((at) => links.filter((link) => (link.role === "label" || (link.role === "series_label" && link.key === entry.key)) && link.block.box && letter(printed(link)) && offBox(at, link.block.box) <= high(link.block.box) / 2));
    if (!named.length || named.some((list) => list.length !== 1) || new Set(named.flat()).size !== named.length) continue;
    named.forEach(([link], i) => {
      if (link.role === "series_label") delete entry.label;
      annotate(link, cuts[i]);
    });
  }
  // A name set more than once on one spot is read as printed last, with its
  // index ("AD" under "AD₁"); the others say the same.
  const named = links.filter((one) => ["label", "series_label"].includes(one.role) && one.block.box), stem = (link) => printed(link).replace(/[₀-₉]+$/, "");
  for (const group of named.map((link) => named.filter((other) => stem(other) === stem(link) && stem(link) && [0, 1].every((k) => Math.abs(other.block.box[k] - link.block.box[k]) <= 0.5)))) {
    const own = group.filter((link) => link.role === "series_label");
    if (group.length < 2 || own.length !== 1 || new Set(group.map(printed)).size < 2) continue;
    const top = group.filter((link) => printed(link) !== stem(link)).at(-1);
    for (const { entry } of plotted) if (entry.key === own[0].key) entry.label = printed(top);
    for (const link of group) Object.assign(link, { role: "series_label", key: own[0].key });
  }
  // Also when a line from the origin was given it as its name.
  const atOrigin = (name, box) => name === "O" && box[0] < origin[0] && box[3] > origin[1] - 2 && offBox(origin, box) <= high(box);
  for (const link of links.filter((one) => one.role === "series_label" && one.block.box && atOrigin(printed(one), one.block.box))) {
    for (const { entry } of plotted) if (entry.key === link.key) delete entry.label;
    Object.assign(link, { role: "label", key: "" });
  }
  // A name linked to both lines of one stroke is still printed once.
  for (const link of free(atOrigin)) {
    if (annotations.some(({ key }) => /^annotation:O(?::|$)/.test(key) && offBox(origin, placed[key]?.label ?? link.block.box) <= high(link.block.box))) links.splice(links.indexOf(link), 1);
    else annotate(link, origin);
  }
  // An angle ("45°") stands at its arc.
  for (const [link, { points }] of pairs(free((name) => /^\d+\s?°$/.test(name)), marks.filter(({ kind }) => kind === "arc"), (box, { points }) =>
    Math.min(...points.map((p) => offBox(p, box))) <= high(box) ? 0 : Infinity)) annotate(link, points[Math.floor(points.length / 2)]);
  // An index set as a label of its own belongs to the name it stands after.
  for (const link of free((name, box) => /^\d$/.test(name) && high(box) <= 7)) {
    const { box } = link.block, whole = links.filter((one) => one !== link && ["label", "series_label"].includes(one.role) && one.block.box && high(one.block.box) > high(box) &&
      box[0] - one.block.box[2] >= -1.5 && box[0] - one.block.box[2] <= 3 && box[1] < one.block.box[3] + 3 && box[3] > one.block.box[1] + 2);
    if (whole.length !== 1) continue;
    const [own] = whole, raised = box[1] + box[3] < own.block.box[1] + own.block.box[3], name = printed(own) + (raised ? "⁰¹²³⁴⁵⁶⁷⁸⁹" : "₀₁₂₃₄₅₆₇₈₉")[Number(printed(link))];
    text = new Map([...text, [own.block, name]]);
    if (own.role !== "series_label") continue;
    for (const { entry } of plotted) if (entry.key === own.key) entry.label = name;
    Object.assign(link, { role: "series_label", key: own.key });
  }

  const notes = free((name) => /^(?:NOT (?:DRAWN )?TO|SCALE|NOT (?:DRAWN )?TO SCALE)$/.test(name)).sort((p, q) => p.block.box[1] - q.block.box[1]);
  if (/^NOT (?:DRAWN )?TO SCALE$/.test(notes.map(printed).join(" "))) annotateAll(notes, null, { role: "note" });

  // Names of several guides or lines set as one label. The label may have been
  // given whole to one of them.
  const spread = (link, targets, give) => {
    // "Y₃Y₄" may be set with no space.
    const words = printed(link).split(/\s+/), names = words.length === 1 ? words[0].match(/\p{Lu}{1,4}[₀-₉]/gu) ?? words : words, box = link.block.box, half = high(box) / 2;
    const over = targets.filter(({ at }) => box[0] - 3 <= at[0] && at[0] <= box[2] + 3).sort((p, q) => p.at[0] - q.at[0]);
    if (names.length < 2 || over.length !== names.length || names.join("") !== words.join("") || !names.every((one) => /^(?:\p{Lu}{1,4}[′'\d₀-₉]{0,2}|\d+(?:\.\d+)?)$/u.test(one)) ||
      over.some(({ at }, i) => i && at[0] - over[i - 1].at[0] < 4)) return false;
    Object.assign(link, { role: "label", key: "" });
    // Names on places closer than they are wide keep their own share of the label.
    const whole = printed(link), wide = (box[2] - box[0]) / whole.length, tight = over.some(({ at }, i) => i && at[0] - over[i - 1].at[0] < wide * names[i].length);
    over.forEach((target, i) => {
      const own = i ? { ...link } : link, from = box[0] + whole.indexOf(names[i], i ? names.slice(0, i).join("").length : 0) * wide;
      if (i) links.push(own);
      give(own, target, names[i], tight ? [from, box[1], from + wide * names[i].length, box[3]] : [target.at[0] - half, box[1], target.at[0] + half, box[3]]);
    });
    return true;
  };
  const feet = marks.filter(({ kind }) => kind === "guide").flatMap((mark) => [mark.points[0], mark.points.at(-1)]
    .filter((end, i, both) => Math.abs(end[1] - origin[1]) <= 1.5 && Math.abs(both[1 - i][1] - origin[1]) > 1.5).map((at) => ({ mark, at })));
  for (const link of links.filter((one) => ["label", "series_label"].includes(one.role) && one.block.box)) {
    const { box } = link.block, owner = link.role === "series_label" && series.find((entry) => entry.key === link.key);
    if (box[1] >= origin[1] - 3 && box[1] - origin[1] <= high(box)) {
      if (spread(link, feet, (own, { mark }, name, at) => {
        Object.assign(mark, { name, box: at });
        Object.assign(own, { role: "mark_label", key: "mark:" + (marks.indexOf(mark) + 1) });
      }) && owner) for (const entry of [owner, ...plotted.map((line) => line.entry)]) if (entry.key === owner.key) delete entry.label;
    } else if (!owner) spread(link, plotted.filter(({ entry }) => !entry.label).flatMap(({ entry, points }) => [points[0], points.at(-1)]
      .filter((at) => box[1] - high(box) <= at[1] && at[1] <= box[3] + high(box)).map((at) => ({ entry, at }))), (own, { entry }, name) => {
      entry.label = name;
      // Its share of the label, by its letters.
      const whole = printed(link), from = whole.indexOf(name), wide = (box[2] - box[0]) / whole.length;
      own.name_box = [box[0] + from * wide, box[1], box[0] + (from + name.length) * wide, box[3]];
      Object.assign(own, { role: "series_label", key: entry.key });
    });
  }

  // A letter under the axis where a line ends names that place, when the
  // line's own name stands by the same end above the axis ("AR", "D").
  const short = (name) => /^\p{Lu}[\p{L}\p{N}₀-₉]{0,4}$/u.test(name);
  for (const link of links.filter((one) => one.role === "series_label" && one.block.box && one.block.box[1] >= origin[1] - 3)) {
    const line = plotted.find(({ entry }) => entry.key === link.key), end = line && [line.points[0], line.points.at(-1)].find((p) => Math.abs(p[1] - origin[1]) <= 2 && offBox(p, link.block.box) <= high(link.block.box));
    const own = end ? free((name, box) => name.length > 1 && short(name) && box[3] < origin[1] && offBox(end, box) <= high(box)) : [];
    if (own.length !== 1) continue;
    annotate(link, [end[0], origin[1]]);
    line.entry.label = printed(own[0]);
    Object.assign(own[0], { role: "series_label", key: line.entry.key });
  }

  // A name under a line's foot on the x axis names that place ("N"), not the line.
  const namesEnd = (end, box) => Math.abs(end[1] - origin[1]) > 2 || box[1] < origin[1] - 3;
  // The one line of a graph is named by the one short name at its end ("S",
  // "AC"), unless a dot stands there or another letter stands along the line.
  if (plotted.length === 1 && !plotted[0].entry.label) {
    const [{ entry, points }] = plotted, reach = (link, p) => offBox(p, link.block.box) <= Math.max(4, 0.75 * high(link.block.box));
    const short = links.filter((link) => ["label", "annotation"].includes(link.role) && link.block.box && letter(printed(link)) && printed(link) !== "O");
    const dotted = dots.some((dot) => short.some((link) => reach(link, dot) && [points[0], points.at(-1)].some((end) => reach(link, end))));
    const at = short.filter((link) => [points[0], points.at(-1)].some((end) => reach(link, end) && namesEnd(end, link.block.box)));
    const along = short.filter((link) => !at.includes(link) && offBox(nearest(link.block.box, points), link.block.box) <= high(link.block.box) &&
      !dots.some((dot) => offBox(dot, link.block.box) <= high(link.block.box)));
    if (at.length === 1 && !dotted && !along.length) {
      annotations = annotations.filter(({ key }) => key !== at[0].key);
      delete placed[at[0].key];
      entry.label = printed(at[0]);
      Object.assign(at[0], { role: "series_label", key: entry.key });
    }
  }

  const levels = plotted.flatMap(({ points }) => {
    const out = [];
    for (const p of points) {
      if (out.length && Math.abs(out.at(-1)[0][1] - p[1]) <= 0.3) out.at(-1).push(p);
      else out.push([p]);
    }
    return out.filter((run) => run.at(-1)[0] - run[0][0] > 5).map((run) => ({ lo: run[0][0], hi: run.at(-1)[0], y: run[0][1] }));
  });
  // Or a formula with a number before it or a sum ("2NH₃", "N₂ + 3H₂").
  const formula = (name) => /^\d*\p{Lu}[\p{L}₀-₉]*(?:\s*\+\s*\d*\p{Lu}[\p{L}₀-₉]*)*$/u.test(name) && /^\d|\+/.test(name);
  for (const [link, level] of pairs(free((name) => /\p{L}{3}/u.test(name) || formula(name)), levels, (box, { lo, hi, y }) => {
    const gap = Math.max(y - box[3], box[1] - y);
    return lo - 2 <= box[0] && box[2] <= hi + 2 && gap >= -1 && gap <= high(box) / 2 ? Math.max(0, gap) : Infinity;
  })) annotate(link, [(link.block.box[0] + link.block.box[2]) / 2, level.y]);

  const name = (group, mark) => {
    Object.assign(mark, { name: group.map(printed).join(" "), box: joinBoxes(group.map((link) => link.block.box)), ...(group.length > 1 ? { lines: linesOf(group) } : {}) });
    for (const link of group) Object.assign(link, { role: "mark_label", key: "mark:" + (marks.indexOf(mark) + 1) });
  };
  // Words of one label set over several lines ("activation" over "energy") name
  // an arrow together.
  const groups = [...Map.groupBy(free(), (link) => link.block.split_of ?? link)].flatMap(([, group]) =>
    group.every((link) => /\p{L}{3}/u.test(printed(link))) ? [group.sort((p, q) => p.block.box[1] - q.block.box[1])] : group.map((link) => [link]))
    .sort(([p], [q]) => p.block.box[1] - q.block.box[1]).reduce((all, group) => {
      // Labels set line under line ("second", "injection of", "vaccine") are one,
      // with the value a last line gives ("= +250 kJ / mol").
      const worded = (link) => /\p{L}{3}/u.test(printed(link)), box = group[0].block.box;
      const above = group.every((link) => worded(link) || /^=/.test(printed(link))) && all.filter((other) => {
        const last = other.at(-1).block.box;
        return other.every(worded) && last[1] < box[1] && stacked(last, box) && (Math.abs(last[0] - box[0]) <= 3 || Math.abs(last[0] + last[2] - box[0] - box[2]) <= 8);
      });
      if (above?.length === 1) above[0].push(...group);
      else all.push([...group]);
      return all;
    }, [])
    .map((group) => ({ group, line: high(group[0].block.box), block: { box: joinBoxes(group.map((link) => link.block.box)) } }));
  // Words over a leader's one end say what lies at its other end.
  for (const { group, line, block: { box } } of groups) {
    const led = leaders.flatMap((ends) => [ends, [...ends].reverse()]).filter(([from, to]) => offBox(from, box) <= line / 2 && offBox(to, box) > line &&
      x0 <= to[0] && to[0] <= x1 && y0 <= to[1] && to[1] <= origin[1]);
    if (led.length !== 1 || !/\p{L}{3}/u.test(printed(group[0]))) continue;
    const key = annotateAll(group, led[0][1]);
    placed[key].leader = led[0].map((p) => p.map(round));
  }
  const waiting = () => groups.filter(({ group }) => group.every((link) => link.role === "label"));
  const arrows = () => marks.filter(({ kind, name: named }) => kind === "arrow" && !named);
  for (const [{ group }, mark] of pairs(waiting(), arrows(), (box, { points: [a, b] }) => {
    const [ux, uy] = [b[0] - a[0], b[1] - a[1]], t = (((box[0] + box[2]) / 2 - a[0]) * ux + ((box[1] + box[3]) / 2 - a[1]) * uy) / (ux * ux + uy * uy);
    const gap = Math.min(...Array.from({ length: 41 }, (_, i) => offBox([a[0] + (i / 40) * ux, a[1] + (i / 40) * uy], box)));
    return t >= 0 && t <= 1 && gap <= groups[0].line ? gap : Infinity;
  })) name(group, mark);

  // A name at an arrow's tail, in line with it, and else the only words left by
  // the only arrow, up to three lines away beside it.
  for (const [{ group }, mark] of pairs(waiting(), arrows().filter(({ heads }) => !heads.includes("start")), (box, { points: [a, b] }) => {
    const k = Math.abs(a[0] - b[0]) < Math.abs(a[1] - b[1]) ? 1 : 0, out = Math.sign(a[k] - b[k]), gap = out > 0 ? box[k] - a[k] : a[k] - box[k + 2];
    return box[1 - k] <= a[1 - k] && a[1 - k] <= box[3 - k] && gap >= -2 && gap <= groups[0].line ? Math.max(0, gap) : Infinity;
  })) name(group, mark);
  if (waiting().length === 1 && arrows().length === 1) {
    const [{ group, line, block: { box } }] = waiting(), [mark] = arrows(), [a, b] = mark.points, middle = (box[1] + box[3]) / 2;
    if (/\p{L}{3}/u.test(printed(group[0])) && Math.abs(a[0] - b[0]) <= 1 && Math.min(a[1], b[1]) - line / 2 <= middle && middle <= Math.max(a[1], b[1]) + line / 2 &&
      Math.max(box[0] - a[0], a[0] - box[2]) <= 3 * line) name(group, mark);
  }

  const onLine = (p) => plotted.some(({ points }) => points.some((q, i) => i && offSegment(p, points[i - 1], q) <= 1.5));
  const ends = marks.filter(({ kind }) => kind === "guide").flatMap((mark) => [[mark.points[0], mark.points[1]], [mark.points.at(-1), mark.points.at(-2)]]
    .filter(([end]) => Object.values(layout.axes).some(({ line }) => offSegment(end, ...line) <= 1.5) || !onLine(end))
    .map(([end, from]) => ({ mark, end, k: Math.abs(end[1] - from[1]) <= 0.3 ? 0 : 1, out: Math.sign(Math.abs(end[1] - from[1]) <= 0.3 ? end[0] - from[0] : end[1] - from[1]) })));
  for (const [link, { mark }] of pairs(free(), ends, (box, { end, k, out }) => {
    const gap = out > 0 ? box[k] - end[k] : end[k] - box[k + 2], off = Math.abs((box[1 - k] + box[3 - k]) / 2 - end[1 - k]);
    return off <= high(box) / 2 && gap >= -2.5 && gap <= high(box) ? Math.max(0, gap) : Infinity;
  })) if (!mark.name) name([link], mark);

  const points = plotted.flatMap(({ points: one }, i) => plotted.slice(i + 1).flatMap(({ points: two }) =>
    one.slice(1).flatMap((q, k) => crossings([one[k], q], two)))).filter((p, i, list) => list.findIndex((q) => distance(p, q) <= 1.5) === i);
  for (const [link, at] of pairs(free(letter), points, (box, at) => {
    const gap = offBox(at, box);
    return gap <= Math.max(6, 0.75 * high(box)) ? gap : Infinity;
  })) annotate(link, at);

  // A letter where two guides meet names that point.
  const corners = marks.filter(({ kind }) => kind === "guide").flatMap((mark) => [mark.points[0], mark.points.at(-1)])
    .filter((p, i, all) => marks.filter(({ kind, points: [a, b] }) => kind === "guide" && offSegment(p, a, b) <= 1.5).length > 1 && all.findIndex((q) => distance(p, q) <= 1.5) === i);
  const cornered = pairs(free(letter), corners, (box, at) => {
    const gap = offBox(at, box);
    return gap <= Math.max(6, 0.75 * high(box)) ? gap : Infinity;
  }).map(([link, at]) => (annotate(link, at), link));

  // A name outside an axis, level with where a line starts on it ("P₁").
  const starts = plotted.flatMap(({ points }) => [points[0], points.at(-1)]).filter(([x, y]) => Math.abs(x - origin[0]) <= 1.5 && origin[1] - y > 5);
  const spot = (one) => letter(one) || /^\d[\d .,]*$/.test(one);
  for (const [link, at] of pairs(free(spot), starts.filter((p, i) => starts.findIndex((q) => distance(p, q) <= 1.5) === i), (box, at) => {
    const gap = at[0] - box[2];
    return gap >= -1 && gap <= 1.5 * high(box) && Math.abs((box[1] + box[3]) / 2 - at[1]) <= high(box) / 2 ? Math.max(0, gap) + Math.abs((box[1] + box[3]) / 2 - at[1]) : Infinity;
  })) annotate(link, at);

  // A number under the x axis where a line ends on it ("25").
  const landings = plotted.flatMap(({ points }) => [points[0], points.at(-1)]).filter(([x, y]) => Math.abs(y - origin[1]) <= 1.5 && x - origin[0] > 5);
  for (const [link, at] of pairs(free((one) => spot(one) && !letter(one)), landings.filter((p, i) => landings.findIndex((q) => distance(p, q) <= 1.5) === i), (box, at) => {
    const gap = box[1] - at[1], off = Math.abs((box[0] + box[2]) / 2 - at[0]);
    return gap >= -1 && gap <= high(box) && off <= high(box) / 2 ? Math.max(0, gap) + off : Infinity;
  })) annotate(link, at);

  // A lone letter centred just under the x axis names a place on it ("X").
  const under = free((one, box) => /^(?:\p{L}|\d?π)$/u.test(one) && box[1] >= origin[1] - 1 && box[1] - origin[1] <= high(box) &&
    (box[0] + box[2]) / 2 > x0 + high(box) && (box[0] + box[2]) / 2 < x1);
  if (under.length === 1) annotate(under[0], [(under[0].block.box[0] + under[0].block.box[2]) / 2, origin[1]]);

  const letters = free((one) => /^[\p{Lu}1-9]$/u.test(one)).map((link) => {
    const near = plotted.map((line) => nearest(link.block.box, line.points)).map((at) => ({ at, gap: offBox(at, link.block.box) })).sort((p, q) => p.gap - q.gap);
    return { link, at: near[0]?.at, one: near.length > 0 && near[0].gap <= 6 && (near.length < 2 || near[1].gap > Math.max(2 * near[0].gap, near[0].gap + 6)) };
  });
  const atEnd = ({ link, at }) => plotted.some(({ entry, points }) => !entry.label && [points[0], points.at(-1)].some((end) => distance(end, at) <= high(link.block.box)));
  if (letters.length && letters.length + cornered.length >= 2 && !(letters.length === 1 && letters[0].at && atEnd(letters[0])) && letters.every(({ one, at }, i) => one && letters.every((other, k) => k === i || (other.at && distance(other.at, at) >= 10))))
    for (const { link, at } of letters) annotate(link, at);

  // Letters beside the dots of points no reading named ("F", "G"), within half
  // their height or 6 pt: where the places leave one way to share the dots out,
  // each names its dot (a letter that can only mean one dot takes it first).
  const lone = free((one) => letter(one) || /^\(\s?[-–−]?\s?[\d.]+\s?,\s?[-–−]?\s?[\d.]+\s?\)$|^[-–−]?\s?\d+(?:\.\d+)?$/.test(one)), unnamed = dots.filter((dot) => !annotations.some(({ at }) => at && distance(fraction(dot), at) <= 0.005));
  const share = new Map(lone.map((link) => [link, unnamed.filter((dot) => offBox(dot, link.block.box) <= Math.max(6, high(link.block.box) / 2))])
    .filter(([, near]) => near.length));
  for (const taken = new Set(); share.size;) {
    const sure = [...share].filter(([, near]) => near.filter((dot) => !taken.has(dot)).length === 1);
    const only = sure.map(([, near]) => near.find((dot) => !taken.has(dot)));
    if (!sure.length || new Set(only).size < only.length) break;
    sure.forEach(([link], i) => (annotate(link, only[i]), taken.add(only[i]), share.delete(link)));
  }

  // The x axis without a title takes the words under it or level with it that
  // reach its far end, the nearest to it ("quantity", "unemployment rate").
  if (!links.some((link) => link.role === "axis_caption" && link.key === "axis:x")) {
    const far = groups.filter(({ group, line, block: { box } }) => group.every((link) => link.role === "label" && /\p{L}{3}/u.test(printed(link))) && box[1] >= origin[1] - line && box[1] - origin[1] <= 4 * line &&
      box[2] >= x1 - 0.1 * (x1 - x0) && box[0] <= x1 + 2 * line).sort((p, q) => p.block.box[1] - q.block.box[1]);
    if (far.length && !(far[1] && far[1].block.box[1] - far[0].block.box[1] < far[0].line)) {
      title = far[0].group.map(printed).join(" ");
      for (const link of far[0].group) Object.assign(link, { role: "axis_caption", key: "axis:x" });
    }
  }

  // A name nearest to the end of a line without one, and the last name beside
  // the last such line.
  const titled = (one) => short(one) || /^\p{Lu}[\p{L}\p{N}₀-₉]{0,4}(?:\s?=\s?\p{Lu}[\p{L}\p{N}₀-₉]{0,4})+$/u.test(one), nameless = () => plotted.filter(({ entry }) => !entry.label);
  const nameLine = (link, entry) => {
    entry.label = printed(link);
    Object.assign(link, { role: "series_label", key: entry.key });
  };
  // A line that starts level with a name outside the y axis ("W₂") and has
  // another at its far end is named by that one; the first names the place.
  const placeName = () => {
    // A lone small letter there ("a") is a value on the axis, never the line's name.
    for (const link of links.filter((one) => one.role === "series_label" && one.block.box && one.block.box[2] <= origin[0] + 1 && /^\p{Ll}$/u.test(printed(one)))) {
      const line = plotted.find(({ entry }) => entry.key === link.key), at = line && [line.points[0], line.points.at(-1)].find((p) => Math.abs(p[0] - origin[0]) <= 1.5 && offBox(p, link.block.box) <= high(link.block.box));
      if (!at) continue;
      delete line.entry.label;
      annotate(link, at);
    }
    for (const link of links.filter((one) => one.role === "series_label" && one.block.box && one.block.box[2] <= origin[0] + 1 && spot(printed(one)))) {
    const line = plotted.find(({ entry }) => entry.key === link.key), [a, b] = line ? [line.points[0], line.points.at(-1)].sort((p, q) => p[0] - q[0]) : [];
    if (!line || Math.abs(a[0] - origin[0]) > 1.5) continue;
    const own = free((one, box) => (titled(one) || /\p{L}{3}/u.test(one)) && offBox(b, box) <= 1.2 * high(box) && box[1] < origin[1] - 3);
    if (own.length !== 1) continue;
    annotate(link, a);
    nameLine(own[0], line.entry);
    }
  };
  placeName();
  for (const [link, { entry }] of pairs(free(titled), nameless(), (box, { points }) => {
    const gap = Math.min(...[points[0], points.at(-1)].map((end) => (namesEnd(end, box) ? offBox(end, box) : Infinity)));
    return gap <= high(box) ? gap : Infinity;
  })) nameLine(link, entry);
  // Words at a line's end, level with it ("long-term GDP").
  const worded = free((one) => /\p{L}{3}/u.test(one) || /^\d+\s?°$/.test(one));
  for (const [link, { entry }] of worded.length > nameless().length ? [] : pairs(worded, nameless(), (box, { points }) => {
    const gap = Math.min(...[points[0], points.at(-1)].map((p) => (box[1] <= p[1] && p[1] <= box[3] ? offBox(p, box) : Infinity)));
    return gap <= high(box) / 2 ? gap : Infinity;
  })) nameLine(link, entry);
  // Names set line under line beside as many line ends, in their order.
  const stack = free(titled).sort((p, q) => p.block.box[1] - q.block.box[1]), joint = stack.length > 1 && joinBoxes(stack.map((link) => link.block.box));
  if (joint && stack.every((link, i) => !i || (stacked(stack[i - 1].block.box, link.block.box) && Math.abs(stack[i - 1].block.box[0] - link.block.box[0]) <= 3))) {
    const at = nameless().map(({ entry, points }) => ({ entry, end: [points[0], points.at(-1)].reduce((p, q) => (offBox(q, joint) < offBox(p, joint) ? q : p)) }))
      .filter(({ end }) => offBox(end, joint) <= high(stack[0].block.box)).sort((p, q) => p.end[1] - q.end[1]);
    if (at.length === stack.length && at.every(({ end }, i) => !i || end[1] - at[i - 1].end[1] >= 2)) stack.forEach((link, i) => nameLine(link, at[i].entry));
  }
  const last = free(titled).filter((link) => printed(link).length > 1 && !/[\d₀-₉]$/.test(printed(link)));
  if (last.length === 1 && nameless().length === 1) {
    const [{ entry, points }] = nameless(), box = last[0].block.box;
    if (offBox(nearest(box, points), box) <= high(box)) nameLine(last[0], entry);
  }

  // Names still left: several set as one label ("B C", "Y₁ Y₂") are several.
  for (const link of free((one) => /^\p{Lu}[₀-₉]?(?:\s\p{Lu}[₀-₉]?)+$/u.test(one))) {
    const whole = printed(link), names = whole.split(/\s/), { block } = link, box = block.box, wide = (box[2] - box[0]) / whole.length;
    const starts = names.map((_, i) => names.slice(0, i).join(" ").length + (i ? 1 : 0));
    const own = names.map((one, i) => ({ ...link, block: { ...block, piece_of: block, box: [box[0] + starts[i] * wide, box[1], box[0] + (starts[i] + names[i].length) * wide, box[3]] } }));
    text = new Map([...text, ...own.map((one, i) => [one.block, names[i]])]);
    links.splice(links.indexOf(link), 1, ...own);
  }
  const strokes = [...plotted.map(({ points }) => points), ...marks.filter(({ kind }) => kind === "guide").map(({ points }) => points)];
  const meets = (list, all) => list.flatMap((one) => all.flatMap((two) => (one === two ? [] : one.slice(1).flatMap((q, k) => crossings([one[k], q], two)))));
  const ofGuides = [...marks.filter(({ kind }) => kind === "guide").flatMap(({ points }) => [points[0], points.at(-1)]),
    ...meets(strokes.slice(plotted.length), strokes)];
  const spots = [...dots, ...ofGuides, ...meets(strokes.slice(0, plotted.length), strokes)]
    .filter(([x, y], i, all) => x > origin[0] + 2 && y < origin[1] - 2 && all.findIndex((q) => distance(q, [x, y]) <= 4) === i);
  const open = () => spots.filter((p) => !annotations.some(({ at }) => at && distance(fraction(p).map((v, k) => v * lengths[k]), at.map((v, k) => v * lengths[k])) <= 4));
  const within = (one, box) => /^(?:\p{L}[′'₀-₉]?|[1-9])$/u.test(one) && x0 < box[0] && box[2] < x1 && y0 < box[1] && box[3] < origin[1];
  // A letter close to a guide's end or crossing names that point.
  let pointed = false;
  for (const [link, at] of pairs(free(within), open().filter((p) => ofGuides.some((q) => distance(p, q) <= 4)), (box, p) => (offBox(p, box) <= 0.4 * high(box) ? offBox(p, box) : Infinity))) {
    annotate(link, at);
    pointed = true;
  }
  placeName();
  // Names a little further from the ends of the lines still without one; the
  // one name in words left beside the only such line; and words just right of
  // a line's or a guide's end, level with it ("world supply and tariff").
  for (const [link, { entry }] of pairs(free(titled), nameless(), (box, { points }) => {
    const at = nearest(box, points), gap = offBox(at, box);
    return gap <= high(box) / 2 && namesEnd(at, box) && Math.min(distance(at, points[0]), distance(at, points.at(-1))) <= 2 * high(box) ? gap : Infinity;
  })) nameLine(link, entry);
  const wordy = (one) => /\p{L}{3}/u.test(one) || /^\p{L}\s?=/u.test(one);
  const nameLast = () => {
    if (nameless().length !== 1) return;
    const [{ entry, points }] = nameless(), beside = free((one, box) => {
      const gap = offBox(nearest(box, points), box) / high(box);
      return wordy(one) ? box[2] > x0 && gap <= 2 : /^\p{Lu}[′'₀-₉]?$/u.test(one) && box[2] > origin[0] && box[3] < origin[1] && gap <= 0.5 && !open().some((p) => offBox(p, box) <= high(box) / 2);
    });
    if (beside.length === 1 && free((one) => wordy(one) || one === printed(beside[0])).length === 1) nameLine(beside[0], entry);
    // A name of several lines ("long-run" over "Phillips curve"), the only words left.
    const whole = beside.length && groups.filter(({ group }) => group.length > 1 && beside.some((link) => group.includes(link)));
    if (!entry.label && whole?.length === 1 && beside.every((link) => whole[0].group.includes(link)) && free(wordy).every((link) => whole[0].group.includes(link) || link.block.box[1] >= origin[1])) {
      const { group } = whole[0];
      for (const link of group) nameLine(link, entry);
      entry.label = group.map(printed).join(" ");
    }
  };
  // A formula names the line it stands by, clear of every other.
  for (const link of free((one) => /^\p{L}\s?=/u.test(one))) {
    const { box } = link.block, [one, two] = plotted.map(({ entry, points }) => ({ entry, off: offBox(nearest(box, points), box) })).sort((p, q) => p.off - q.off);
    if (one && !one.entry.label && one.off <= 1.25 * high(box) && !(two?.off < Math.max(1.5 * one.off, one.off + high(box) / 2))) nameLine(link, one.entry);
  }
  nameLast();
  const levelEnds = [...nameless().map(({ entry, points }) => ({ entry, at: [points[0], points.at(-1)].reduce((p, q) => (q[0] > p[0] ? q : p)) })),
    ...marks.filter(({ kind, points: [a, b] }) => kind === "guide" && Math.abs(a[1] - b[1]) <= 0.3).map(({ points }) => ({ at: points.reduce((p, q) => (q[0] > p[0] ? q : p)) }))];
  for (const [link, { entry, at }] of pairs(free((one) => /\p{L}{3}/u.test(one)), levelEnds, (box, { at }) =>
    box[0] >= at[0] - 1 && box[0] - at[0] <= high(box) && Math.abs((box[1] + box[3]) / 2 - at[1]) <= high(box) / 2 ? Math.abs((box[1] + box[3]) / 2 - at[1]) : Infinity)) {
    if (entry) nameLine(link, entry);
    else annotate(link, at);
  }
  // A name left under an unnamed guide's foot is its name.
  for (const [link, { mark }] of pairs(free((one, box) => letter(one) && box[1] >= origin[1] - 3 && box[1] - origin[1] <= high(box)), feet.filter(({ mark }) => !mark.name), (box, { at: [x] }) =>
    box[0] - 1 <= x && x <= box[2] + 1 ? Math.abs((box[0] + box[2]) / 2 - x) : Infinity)) name([link], mark);
  // Names left over beside the axes: of the guides without one, in their
  // printed order ("P₂" over "P₁" on guides set close).
  for (const k of [0, 1]) {
    const side = free((one, box) => letter(one) && (k ? box[1] >= origin[1] - 3 && box[1] - origin[1] <= high(box) : box[2] <= origin[0] + 1 && origin[0] - box[2] <= 1.5 * high(box)));
    const starts = marks.filter(({ kind, name: own }) => kind === "guide" && !own).flatMap((mark) => mark.points.filter((p) => Math.abs(p[1 - (1 - k)] - origin[k]) <= 1.5).slice(0, 1).map((at) => ({ mark, at: at[1 - k] })))
      .sort((p, q) => p.at - q.at);
    const middle = ({ block: { box } }) => (box[1 - k] + box[3 - k]) / 2;
    side.sort((p, q) => middle(p) - middle(q));
    if (side.length && side.length === starts.length && side.every((link, i) => Math.abs(middle(link) - starts[i].at) <= high(link.block.box)))
      side.forEach((link, i) => name([link], starts[i].mark));
  }
  // As many names beside the lines ("50 °C") as lines without one.
  const bare = plotted.filter(({ entry }) => !entry.label), phrases = free((one) => one.length > 1 || /^\p{Lu}$/u.test(one));
  const found = bare.length > 1 && phrases.length === bare.length && free().length === bare.length ? pairs(phrases, bare, (box, { points }) => {
    const gap = offBox(nearest(box, points), box);
    return gap <= 2.5 * high(box) ? gap : Infinity;
  }) : [];
  if (found.length === bare.length) for (const [link, { entry }] of found) {
    entry.label = printed(link);
    Object.assign(link, { role: "series_label", key: entry.key });
  }

  // A line named by a letter at its left end, with another letter left at its
  // right end, is named by that one ("D"); the first letter stands in an area.
  for (const link of links.filter((one) => one.role === "series_label" && /^\p{Lu}$/u.test(printed(one)) && one.block.box)) {
    const line = plotted.find(({ entry }) => entry.key === link.key), box = link.block.box;
    const [a, b] = line ? [line.points[0], line.points.at(-1)].sort((p, q) => p[0] - q[0]) : [];
    const right = line && offBox(a, box) <= high(box) && box[0] > x0 && box[3] < origin[1] ? free((one, at) => /^\p{Lu}$/u.test(one) && offBox(b, at) <= high(at) / 2) : [];
    if (right.length !== 1 || free((one, at) => /^\p{Lu}$/u.test(one) && at[0] > x0 && at[2] < x1).length < 3) continue;
    nameLine(right[0], line.entry);
    Object.assign(link, { role: "label", key: "" });
  }
  // Capitals left between the lines name the areas they stand in, with any that
  // stands in an area's corner.
  const areas = free();
  if (areas.length > 1) areas.push(...cornered.filter((link) => /^\p{Lu}$/u.test(printed(link))));
  if (areas.length > 2 && !pointed && plotted.length > 1 && areas.every((link) => /^\p{L}$/u.test(printed(link)) && x0 < link.block.box[0] && link.block.box[2] < x1 && y0 < link.block.box[1] && link.block.box[3] < origin[1]) &&
    new Set(areas.map(printed)).size === areas.length)
    for (const link of areas) {
      annotations = annotations.filter(({ key }) => key !== link.key);
      delete placed[link.key];
      annotate(link, [(link.block.box[0] + link.block.box[2]) / 2, (link.block.box[1] + link.block.box[3]) / 2], { role: "area" });
    }

  // Two lines' names set one under the other at their second ends ("DY" over "AFC") are two names.
  for (const link of free()) {
    const names = printed(link).split(/\s+/), rows = link.block.lines?.length ?? 0, box = link.block.box;
    const named = names.map((one) => plotted.filter(({ entry }) => entry.label === one));
    if (names.length < 2 || rows !== names.length || new Set(names).size !== names.length || named.some((list) => list.length !== 1)) continue;
    const tall = (box[3] - box[1]) / rows, parts = names.map((one, i) => ({ one, box: [box[0], box[1] + i * tall, box[2], box[1] + (i + 1) * tall] }));
    const ends = parts.map((part, i) => [named[i][0].points[0], named[i][0].points.at(-1)].find((end) => offBox(end, part.box) <= tall));
    if (ends.some((end) => !end)) continue;
    parts.forEach((part, i) => {
      const own = { role: "label", key: "", block: { ...link.block, box: part.box, piece_of: link.block } };
      text = new Map([...text, [own.block, part.one]]);
      annotate(own, ends[i]);
      if (i) links.push(own);
      else links.splice(links.indexOf(link), 1, own);
    });
    link.role = "annotation";
  }
  // A name under the axis at a line's foot ("Y₁" under LRAS₁), and a second
  // name at a named line's other end or the same one again, tell that place.
  const feetOf = plotted.flatMap(({ points }) => [points[0], points.at(-1)]).filter((p) => Math.abs(p[1] - origin[1]) <= 2);
  for (const [link, at] of pairs(free((one, box) => letter(one) && box[1] >= origin[1] - 3 && box[1] - origin[1] <= high(box)), feetOf, (box, [x]) =>
    box[0] - 1 <= x && x <= box[2] + 1 ? Math.abs((box[0] + box[2]) / 2 - x) : Infinity)) annotate(link, at);
  for (const link of free((one) => /^[\p{Lu}\d][\p{L}\p{N}₀-₉′'”’]{0,4}$/u.test(one))) {
    const { box } = link.block, own = links.filter((one) => one.role === "series_label").map((one) => ({ key: one.key, box: one.name_box ?? one.block.box }));
    const same = plotted.filter(({ entry }) => entry.label === printed(link));
    const by = (same.length ? same : plotted.filter(({ entry }) => entry.label)).flatMap(({ entry, points }) => same.length
      ? [{ at: nearest(box, points), reach: high(box) }]
      : [points[0], points.at(-1)].filter((end) => !own.some((one) => one.key === entry.key && offBox(end, one.box) <= high(one.box))).map((at) => ({ at, reach: 0.8 * high(box) })))
      .filter(({ at, reach }) => offBox(at, box) <= reach);
    if (by.length && by.every(({ at }) => distance(at, by[0].at) <= 3)) annotate(link, by[0].at);
  }

  // Each letter left names the one crossing of lines or guides, guide's end or
  // dot without a name that stands within about a line of it; and one clear of
  // all of them, the area it is in.
  for (let more = true; more;) {
    const found = pairs(free(within), open(), (box, p) => (offBox(p, box) <= high(box) ? offBox(p, box) : Infinity));
    for (const [link, at] of found) annotate(link, at);
    more = found.length > 0;
  }
  const inside = plotted.length > 1 ? free((one, box) => within(one, box) && !spots.some((p) => offBox(p, box) <= high(box)) && strokes.every((points) => offBox(nearest(box, points), box) > 2)) : [];
  if (inside.length === free().length) for (const link of inside)
    annotate(link, [(link.block.box[0] + link.block.box[2]) / 2, (link.block.box[1] + link.block.box[3]) / 2], { role: "area" });
  // Words left on the graph or just over it that name nothing else ("lag phase") stand where they are printed.
  for (const { group, line, block: { box } } of waiting()) if (group.every((link) => /\p{L}{3}/u.test(printed(link))) &&
    x0 - 2 <= box[0] && box[2] <= x1 + 2 * line && y0 - 3 * line <= box[1] && box[3] <= origin[1] + 2) annotateAll(group, null, { role: "note" });

  // A letter left by itself names the nearest of several places set close.
  if (free(within).length === 1) {
    const [link] = free(within), { box } = link.block, near = open().map((p) => ({ p, gap: offBox(p, box) })).filter(({ gap }) => gap <= high(box)).sort((p, q) => p.gap - q.gap);
    // On a guide a place is meant to be named; where only lines cross it need not be.
    const guided = ({ p }) => ofGuides.some((q) => distance(p, q) <= 4), sure = near.length > 0 && guided(near[0]) && !near.slice(1).some(guided);
    if (near.length && near[0].gap <= (sure ? 0.75 : 0.6) * high(box) && near.slice(1).every(({ p, gap }) => sure || distance(p, near[0].p) <= 8 || gap >= 1.25 * near[0].gap)) annotate(link, near[0].p);
  }
  // A name under the foot of a guide is the guide's, before one at its far end.
  for (const { mark, at } of feet) {
    const own = links.filter((one) => one.role === "mark_label" && one.key === "mark:" + (marks.indexOf(mark) + 1));
    const [far] = own, under = free((one, box) => letter(one) && box[1] >= origin[1] - 3 && box[1] - origin[1] <= high(box) && Math.abs((box[0] + box[2]) / 2 - at[0]) <= 3);
    if (own.length !== 1 || under.length !== 1 || !letter(printed(far)) || far.block.box[3] > origin[1] - 3) continue;
    annotate(far, [mark.points[0], mark.points.at(-1)].find((p) => p !== at) ?? at);
    delete mark.lines;
    name(under, mark);
  }
  nameLast();
  // A letter, a number or a part of π left just under the x axis, or beside
  // the y axis ("+" too), tells that place on it. More than three numbers are
  // a scale nobody read.
  const figure = (one) => /^[-–−]?\s?(?:\d+(?:[.,/]\d+)*)?\s?π?$/u.test(one) && /[\dπ]/.test(one);
  const below = free((one, box) => (letter(one) || /^\p{L}$/u.test(one) || figure(one)) && box[1] >= origin[1] - 3 && box[1] - origin[1] <= high(box) &&
    (box[0] + box[2]) / 2 > x0 - high(box) && (box[0] + box[2]) / 2 < x1 + high(box));
  const left = free((one, box) => (letter(one) || /^(?:\p{L}|[+–−-])$/u.test(one) || figure(one)) && box[2] <= origin[0] + 1 && origin[0] - box[2] <= 1.5 * high(box) &&
    (box[1] + box[3]) / 2 > y0 - high(box) && (box[1] + box[3]) / 2 < layout.plot[3] + high(box));
  for (const [list, at] of [[below, (box) => [(box[0] + box[2]) / 2, origin[1]]], [left, (box) => [origin[0], (box[1] + box[3]) / 2]]])
    if (list.filter((link) => figure(printed(link))).length <= (list === below ? 3 : 1)) for (const link of list) if (link.role === "label") annotate(link, at(link.block.box));

  // Words centred just under a name on the x axis say more of it ("NRU" under "U₁").
  for (const link of free((one, box) => /^\p{L}{3}/u.test(one) && box[1] >= origin[1])) {
    const { box } = link.block, over = links.filter((one) => ["annotation", "mark_label"].includes(one.role) && one.block.box && one.block.box[1] >= origin[1] - 3 && Math.abs((one.block.box[0] + one.block.box[2] - box[0] - box[2]) / 2) <= 3 &&
      box[1] - one.block.box[3] >= -3 && box[1] - one.block.box[3] <= high(box) / 2);
    if (over.length === 1) annotate(link, [(box[0] + box[2]) / 2, origin[1]]);
  }
  // Words left beside the y axis, level with it, say what a stretch of it or the
  // place their leader points to means ("current account deficit" under the O).
  const byAxis = waiting().filter(({ group, line, block: { box } }) => group.every((link) => /\p{L}{3}/u.test(printed(link))) && box[2] <= origin[0] + 1 && origin[0] - box[2] <= 2 * line &&
    (box[1] + box[3]) / 2 > y0 && (box[1] + box[3]) / 2 < layout.plot[3] + line);
  if (layout.axes["axis:y"].line && links.some((link) => link.role === "axis_caption" && link.key === "axis:y")) for (const { group, line, block: { box } } of byAxis) {
    const led = leaders.flatMap((ends) => [ends, [...ends].reverse()]).filter(([from, to]) => offBox(from, box) <= line / 2 && Math.abs(to[0] - origin[0]) <= 1.5);
    const key = annotateAll(group, led.length === 1 ? led[0][1] : [origin[0], (box[1] + box[3]) / 2]);
    if (led.length === 1) placed[key].leader = led[0].map((p) => p.map(round));
  }

  const over = free((one, box) => /[\p{L}\d]{2}/u.test(one) && (box[3] <= y0 + 1 || box[1] >= origin[1] + 2 * high(box)) && box[0] > x0 - high(box) && box[2] < x1 + high(box));
  if (over.length === 1 && free().length === 1 && Math.abs((over[0].block.box[0] + over[0].block.box[2]) / 2 - (x0 + x1) / 2) <= 0.08 * (x1 - x0) &&
    (over[0].block.lines ?? []).length <= 1) annotate(over[0], null, { role: "title" });
  // The tick printed at a place named on an axis.
  for (const { key, at } of annotations) {
    if (!at || !placed[key]) continue;
    const spot = [origin[0] + at[0] * lengths[0], origin[1] - at[1] * lengths[1]];
    const k = Math.abs(spot[1] - origin[1]) <= 1 ? 0 : Math.abs(spot[0] - origin[0]) <= 1 ? 1 : -1;
    const near = k < 0 ? [] : stubs.filter(([a, b]) => Math.abs(a[k] - b[k]) <= 0.3 && Math.abs(a[k] - spot[k]) <= 4);
    if (near.length === 1) placed[key].tick = near[0].map((p) => p.map(round));
  }
  // Where each line's name is printed, when one label holds several of them.
  const several = links.filter((link) => link.role === "series_label" && links.some((other) => other.role === "series_label" && other.key !== link.key &&
    (other.block.split_of ?? other.block) === (link.block.split_of ?? link.block)));
  return { links: links.map(({ name_box, ...link }) => ({ ...link, block: link.block.piece_of ?? link.block })), annotations, placed, title, names: new Map(several.map((link) => [link.key, link.name_box ?? link.block.box])) };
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
