// Population pyramids (schema/native-formats.md §5, chart kind "pyramid"),
// written and MCQ. A pyramid is one chart: age groups up the middle or beside
// it, and two sides of level bars facing away from their bases, each with its
// own scale counting outwards from 0. It is found from its bars and its ages,
// never from its axes, which many papers leave out. A figure may print
// several: each is a chart of its own.
//
//   axes      x: linear, the printed amounts (never negative), ticks per side
//             y: categorical, the ages, youngest first
//   series    two of kind "bars", side "left" and "right", named as printed
//   bands     age ranges named beside a brace ("economically active")
//   layout    page points, per side where the sides differ
import { barOutline } from "./chart-axes.js";
import { paintColour, penInPoints, subpaths, white } from "./drawing-geometry.js";

const DASH = "\\s*(?:[–—−-]|to)\\s*";
const AGE = new RegExp(`^(?:(?:under|over|[<>≤≥⩽⩾])\\s*\\d{1,3}|\\d{1,3}${DASH}\\d{1,3}|\\d{1,3}\\s*(?:\\+|and (?:over|above)|or (?:over|more))|(?:under|over) \\d+)$`, "iu");
const AMOUNT = /^(\d{1,3}(?:[ ,]\d{3})+|\d+(?:\.\d+)?)\s*(%?)$/;
const SIDE = /^(?:males?|females?|men|women|boys|girls)$/i;
// The words over the ages: "age", "(years)", "age range", "age in years".
const AGE_WORDS = /^\(?(?:ages?|groups?|ranges?|years?|age groups?|age ranges?|age in years|years of age)\)?(?:\s*(?:\/\s*|\()?(?:years?|groups?)\)?)?$/i;
const MIN_ROWS = 5;
const round = (value, places = 3) => Math.round(value * 10 ** places) / 10 ** places;
const middle = ([a, b, c, d]) => [(a + c) / 2, (b + d) / 2];
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const commonest = (list) => [...list].sort((a, b) => list.filter((v) => v === b).length - list.filter((v) => v === a).length)[0];
const unite = (boxes) => [0, 1].map((k) => Math.min(...boxes.map((b) => b[k]))).concat([2, 3].map((k) => Math.max(...boxes.map((b) => b[k]))));

// The printed lines of the labels, each an item { text, box, block }; a run of
// amounts set as one line ("10 8 6 4 2 0") is an item for each, placed by its
// share of the line.
function itemsOf(labels, text, lines) {
  const items = [], seen = new Set();
  for (const block of labels) {
    const ids = (block.lines ?? []).filter((id) => lines[id]?.bbox);
    const rows = ids.length > 1 ? ids.map((id) => [(lines[id].spans ?? []).map((s) => s.decoded_text ?? s.text).join("") || lines[id].text, lines[id].bbox])
      : [[text.get(block) ?? "", ids.length ? lines[ids[0]].bbox : block.box]];
    for (const [raw, box] of rows) {
      const printed = String(raw ?? "").replace(/\s+/g, " ").trim();
      if (!printed || !box) continue;
      // One name printed twice in one place (a second copy laid over it).
      const at = printed + box.map((v) => Math.round(v)).join();
      const parts = [];
      if (printed.includes(" ") && !AMOUNT.test(printed) && printed.split(" ").every((p) => AMOUNT.test(p)))
        for (const found of printed.matchAll(/\S+/g)) parts.push([found[0], found.index, found.index + found[0].length]);
      const pitch = (box[2] - box[0]) / printed.length;
      for (const [word, from, to] of parts.length ? parts : [[printed, 0, printed.length]])
        items.push({ block, text: word, copy: seen.has(at), at, box: parts.length ? [box[0] + from * pitch, box[1], box[0] + to * pitch, box[3]] : box,
          shared: parts.length > 0 });
      seen.add(at);
    }
  }
  return items;
}

// Every bar outline: a rectangle's fill and its outline are one bar.
function barsOf(paths, box) {
  const bars = [];
  for (const path of paths) {
    const wide = barOutline(path), at = wide ?? sliver(path);
    if (!at || at[0] < box[0] - 4 || at[2] > box[2] + 4 || at[1] < box[1] - 4 || at[3] > box[3] + 4) continue;
    const drawn = path.paint === "stroke" ? { width: penInPoints(path).lineWidth } : { fill: white(path) ? null : paintColour(path), filled: true };
    const same = bars.find((bar) => at.every((v, k) => Math.abs(v - bar.box[k]) <= 1));
    if (same) Object.assign(same, { ...drawn, fill: drawn.fill ?? same.fill }), same.paths.push(path);
    else bars.push({ box: at, wide: Boolean(wide), ...drawn, paths: [path] });
  }
  // A sliver in another paint than the bars is a line drawn as a fill.
  const paints = new Set(bars.filter((bar) => bar.wide).map((bar) => bar.fill ?? null));
  return bars.filter((bar) => bar.wide || !bar.filled || paints.has(bar.fill ?? null));
}

// A bar too short to have a readable width (under 2 pt), still a rectangle.
function sliver(path) {
  if (!path.bbox || !["stroke", "fill", "eoFill"].includes(path.paint) || path.segments.some(([op]) => !["M", "L", "Z"].includes(op)) ||
    path.segments.length < 4 || path.segments.length > 6 || path.segments.filter(([op]) => op === "M").length !== 1) return null;
  const [x0, y0, x1, y1] = path.bbox;
  return x1 - x0 < 2 && x1 - x0 > 0.05 && y1 - y0 >= 3 ? [x0, y0, x1, y1] : null;
}

// Bars standing on one base: `side` "left" when they share their right edge.
// Stacked pyramids with one base are parted where the rows break off.
function sidesOf(bars, side, least = MIN_ROWS) {
  const edge = side === "left" ? 2 : 0, sides = [];
  const sorted = [...bars].sort((a, b) => a.box[edge] - b.box[edge]);
  for (let i = 0; i < sorted.length;) {
    let j = i + 1;
    while (j < sorted.length && sorted[j].box[edge] - sorted[j - 1].box[edge] <= 0.6) j++;
    // On one row, the longest bar: a short bar of the other side also ends near the base.
    // Nor is a sliver in another paint than the side's its own.
    const long = (bar) => bar.box[2] - bar.box[0], paint = commonest(sorted.slice(i, j).filter((bar) => long(bar) > 3).map((bar) => bar.fill ?? null));
    const group = sorted.slice(i, j).filter((bar) => long(bar) > 3 || !bar.filled || (bar.fill ?? null) === paint).filter((bar, _, all) => !all.some((other) => other !== bar && long(other) > long(bar) &&
      Math.abs(middle(other.box)[1] - middle(bar.box)[1]) <= 1)).sort((a, b) => a.box[1] - b.box[1]);
    i = j;
    if (group.length < least) continue;
    const height = median(group.map((bar) => bar.box[3] - bar.box[1]));
    const rows = group.filter((bar) => Math.abs(bar.box[3] - bar.box[1] - height) <= 0.25 * height);
    if (rows.length < least) continue;
    const gaps = rows.slice(1).map((bar, k) => middle(bar.box)[1] - middle(rows[k].box)[1]);
    const pitch = median(gaps);
    let run = [rows[0]];
    const runs = [run];
    gaps.forEach((gap, k) => { if (gap > 3.4 * pitch) runs.push(run = []); run.push(rows[k + 1]); });
    for (const list of runs) {
      // Two bars on one row are not a pyramid's side.
      if (list.length < least || list.slice(1).some((bar, k) => middle(bar.box)[1] - middle(list[k].box)[1] < 0.6 * pitch)) continue;
      sides.push({ side, base: median(list.map((bar) => bar.box[edge])), bars: list, pitch, box: unite(list.map((bar) => bar.box)) });
    }
  }
  return sides;
}

// The two sides of each pyramid: rows level with each other, bases nearest.
function pairs(bars) {
  let lefts = sidesOf(bars, "left"), rights = sidesOf(bars, "right");
  const found = [];
  // One side left for the student to finish, only its first bars drawn.
  if (lefts.length && !rights.length) rights = sidesOf(bars, "right", 2);
  else if (rights.length && !lefts.length) lefts = sidesOf(bars, "left", 2);
  for (const left of lefts) {
    const facing = rights.filter((right) => right.base - left.base >= -1 && Math.abs(right.pitch - left.pitch) <= 0.1 * left.pitch &&
      !found.some((pair) => pair.right === right) && (Math.min(right.bars.length, left.bars.length) < MIN_ROWS || Math.min(right.box[3], left.box[3]) - Math.max(right.box[1], left.box[1]) >=
        0.6 * Math.max(right.box[3] - right.box[1], left.box[3] - left.box[1])));
    const right = facing.sort((a, b) => a.base - b.base)[0];
    if (!right || lefts.some((other) => other !== left && other.base > left.base + 1 && other.base <= right.base &&
      other.box[1] < left.box[3] && other.box[3] > left.box[1])) continue;
    // Nothing but the ages stands between the bases.
    if (right.base - left.base > 8 * left.pitch + 20) continue;
    const level = right.bars.filter((a) => left.bars.some((b) => Math.abs(middle(a.box)[1] - middle(b.box)[1]) <= 0.25 * left.pitch));
    if (level.length >= Math.min(MIN_ROWS, right.bars.length, left.bars.length)) found.push({ left, right, pitch: left.pitch, box: unite([left.box, right.box]) });
  }
  return found.sort((a, b) => Math.abs(a.box[1] - b.box[1]) > 20 ? a.box[1] - b.box[1] : a.box[0] - b.box[0]);
}

// The ages of a pyramid: the column of age labels between its bases, else
// the nearest beside it; every row of bars must have one.
function agesOf(pair, items) {
  const { left, right, pitch, box } = pair;
  const level = items.filter((item) => AGE.test(item.text) && !item.copy && middle(item.box)[1] < box[3] + pitch);
  const inside = level.filter((item) => middle(item.box)[0] > left.base - 2 && middle(item.box)[0] < right.base + 2);
  const beside = (side) => {
    const out = level.filter((item) => side === "left" ? item.box[2] <= box[0] + 2 : item.box[0] >= box[2] - 2);
    if (!out.length) return [];
    const near = side === "left" ? Math.max(...out.map((i) => i.box[2])) : Math.min(...out.map((i) => i.box[0]));
    return out.filter((item) => Math.abs((side === "left" ? item.box[2] : item.box[0]) - near) <= 40);
  };
  const columns = [["centre", inside], ["left", beside("left")], ["right", beside("right")]].filter(([, list]) => list.length >= MIN_ROWS);
  if (!columns.length) return null;
  // Up from the youngest, row on row: the oldest may have no bars, and
  // another pyramid's ages may stand above.
  const [place, list] = columns[0];
  const ages = list.sort((a, b) => b.box[1] - a.box[1]);
  const end = ages.findIndex((item, i) => i && ages[i - 1].box[1] - item.box[1] > 1.7 * pitch && middle(item.box)[1] < box[1]);
  if (end > 0) ages.length = end;
  if (new Set(ages.map((item) => item.text)).size < ages.length) return null;
  const at = ages.map((item) => middle(item.box)[1]);
  if (at.slice(1).some((y, i) => at[i] - y < 0.6 * pitch)) return null;
  // Labels set a little above or below the middle of their rows, all alike.
  const bars = [...left.bars, ...right.bars], centres = bars.map((bar) => middle(bar.box)[1]);
  const off = median(centres.map((y) => at.map((a) => a - y).sort((a, b) => Math.abs(a) - Math.abs(b))[0]));
  if (Math.abs(off) > 0.5 * pitch) return null;
  const rows = centres.map((y) => at.findIndex((a) => Math.abs(a - off - y) <= 0.4 * pitch));
  if (rows.includes(-1)) return null;
  const rowOf = new Map(bars.map((bar, i) => [bar, rows[i]]));
  // Each age's row: the middle of its bars, else where its label stands.
  const positions = ages.map((_, k) => {
    const own = bars.filter((bar) => rowOf.get(bar) === k);
    return own.length ? own.reduce((sum, bar) => sum + middle(bar.box)[1], 0) / own.length : at[k] - off;
  });
  return { place, ages, positions, rowOf };
}

// The scale of one side: amounts under (or over) it, counting out from 0 at
// its base. Each is placed on its printed mark where there is one.
function scaleOf(side, pair, items, marks) {
  const { box, pitch } = pair, out = side.side === "left" ? -1 : 1;
  const reach = Math.abs((side.side === "left" ? box[0] : box[2]) - side.base);
  const near = items.filter((item) => AMOUNT.test(item.text) && !item.copy && !AGE.test(item.text));
  const rows = [];
  for (const item of near) {
    const [x, y] = middle(item.box), from = (x - side.base) * out;
    if (from < -8 || from > 3 * reach + 60) continue;
    if (!(y > box[3] - 2 && y < box[3] + 45) && !(y < box[1] + 2 && y > box[1] - 45)) continue;
    const row = rows.find((r) => Math.abs(r.y - y) <= 3);
    const tick = { item, x, value: Number(item.text.replace(/%$/, "").trim().replace(/[ ,]/g, "")) };
    if (row) row.ticks.push(tick); else rows.push({ y, ticks: [tick] });
  }
  for (const row of rows.sort((a, b) => Math.abs(a.y - box[3]) - Math.abs(b.y - box[3]))) {
    const ticks = [];
    // Outwards from the base, until the amounts stop growing (the next pyramid's scale).
    for (const tick of row.ticks.sort((a, b) => (a.x - b.x) * out)) {
      if (ticks.length && tick.value <= ticks.at(-1).value) { if (ticks.length > 1) break; ticks.length = 0; }
      ticks.push(tick);
    }
    const known = ticks.filter((t) => t.value > 0);
    if (!known.length) continue;
    // Another pyramid's scale may run on from this one: stop where the
    // amounts leave their places.
    const at = (t) => (t.x - side.base) * out, step = known.length > 1 ? at(known[1]) - at(known[0]) : at(known[0]);
    const per = median(known.slice(0, 2).map((t) => at(t) / t.value));
    if (!(per > 0)) continue;
    const off = ticks.findIndex((t) => Math.abs(at(t) - t.value * per) > Math.max(t.item.shared ? 6 : 3, 0.3 * step));
    if (off >= 0) ticks.length = off;
    const outer = ticks.at(-1);
    if (!outer || !outer.value) continue;
    // On the printed marks, when every amount has one near its place. Marks
    // drawn unevenly are kept as printed: values are read between them.
    const marked = ticks.map((t) => marks.filter((m) => Math.abs(m - t.x) <= Math.min(t.item.shared ? 7 : 4, 0.25 * step))
      .sort((a, b) => Math.abs(a - t.x) - Math.abs(b - t.x))[0] ?? null);
    const whole = marked.every((m) => m !== null), slope = whole ? (marked.at(-1) - side.base) * out / outer.value : median(ticks.filter((t) => t.value).map((t) => at(t) / t.value));
    if (whole && ticks.some((t, i) => Math.abs((marked[i] - side.base) * out - t.value * slope) > Math.max(1.2, 0.2 * step))) return null;
    return { per: slope, ticks, positions: whole ? marked : ticks.map((t) => side.base + out * t.value * slope), marked: whole, row: row.y, thin: ticks.filter((t) => t.value).length < 2 };
  }
  return null;
}

// The key: "male" and "female", each beside a swatch of a side's paint.
function keyOf(items, ink) {
  const swatches = ink.map((path) => [barOutline(path), path]).filter(([box]) => box && box[2] - box[0] <= 40 && box[3] - box[1] <= 25), found = [];
  for (const item of items.filter((i) => SIDE.test(i.text) && !i.copy)) {
    const near = swatches.filter(([box]) => box[2] <= item.box[0] + 1 && item.box[0] - box[2] <= 30 && Math.abs(middle(box)[1] - middle(item.box)[1]) <= 6);
    if (!near.length) continue;
    const paint = near.map(([, path]) => path).find((path) => path.paint !== "stroke" && !white(path));
    found.push({ item, box: near[0][0], fill: paint ? paintColour(paint) : null });
  }
  return found.length === 2 && found[0].fill !== found[1].fill ? found : null;
}

// Without a scale: an amount printed at the end of every bar. These are the
// values themselves, and must grow with the bars.
function valuesOf(side, ages, items, pitch) {
  const out = side.side === "left" ? -1 : 1, found = new Map();
  const near = items.filter((item) => AMOUNT.test(item.text) && !item.copy && (middle(item.box)[0] - side.base) * out > 0);
  ages.positions.forEach((y, row) => {
    const bar = side.bars.find((b) => ages.rowOf.get(b) === row), end = bar ? bar.box[out < 0 ? 0 : 2] : side.base;
    const beside = near.filter((item) => Math.abs(middle(item.box)[1] - y) <= 0.5 * pitch && Math.abs((out < 0 ? item.box[2] : item.box[0]) - end) <= 14);
    if (beside.length === 1) found.set(row, { item: beside[0], value: Number(beside[0].text.replace(/%$/, "").trim()), length: Math.abs(end - side.base) });
  });
  const known = [...found.values()].filter((v) => v.value > 0 && v.length > 4);
  if (found.size < ages.ages.length || known.length < MIN_ROWS) return null;
  const per = median(known.map((v) => v.length / v.value));
  return known.every((v) => Math.abs(v.length - v.value * per) <= Math.max(2, 0.08 * v.length)) ? { found, per } : null;
}

// The amount a bar of this length stands for, read between the scale's marks.
function amountAt(length, side, { ticks, positions, per }) {
  const known = [[0, 0], ...ticks.map((t, i) => [Math.abs(positions[i] - side.base), t.value]).filter(([, v]) => v > 0)];
  const k = known.findIndex(([d]) => d >= length);
  if (k < 1) return k === 0 ? 0 : known.at(-1)[1] + (length - known.at(-1)[0]) / per;
  const [[d0, v0], [d1, v1]] = [known[k - 1], known[k]];
  return v0 + (v1 - v0) * (length - d0) / (d1 - d0);
}

// The step values are kept to: the finest of 1, 2, 5 × 10ⁿ that is at least
// half a point across, at most a tenth of the printed step.
function resolution(per, step) {
  for (let n = Math.floor(Math.log10(step)) - 4; ; n++)
    for (const k of [1, 2, 5]) if (k * 10 ** n * per >= 0.4 || k * 10 ** n >= step / 10 - 1e-9) return k * 10 ** n;
}
const kept = (value, to) => Number((Math.round(value / to) * to).toFixed(Math.max(0, -Math.floor(Math.log10(to) + 1e-9))));

// The pyramids of a figure, as charts, or null when any part of one is in
// doubt. others: the question's blocks the figure does not own; `claims` of a
// chart are those of them that belong to it (ages printed past the figure's
// edge, the amount's name under the scale).
export function pyramids(block, number, owned, others, text, lines, paths, excluded = new Set()) {
  const ink = paths.filter((path) => path.bbox && path.paint !== "endPath" && !excluded.has(path.seqno));
  const bars = barsOf(ink, block.box);
  if (bars.length < 2 * MIN_ROWS) return null;
  const found = pairs(bars);
  if (!found.length) return null;
  const [x0, y0, x1, y1] = block.box;
  const free = others.filter((other) => other.kind === "text" && !other.owner && other.box && other.box[0] < x1 + 75 && other.box[2] > x0 - 75 &&
    other.box[1] < y1 + 40 && other.box[3] > y0 - 45 && (block.choice ?? null) === (other.choice ?? null));
  const items = itemsOf([...owned.filter((other) => other.kind === "text"), ...free], text, lines);
  const used = new Set(), charts = [];
  // A key in the figure, else the question's (one key over two figures).
  const key = keyOf(items, ink) ?? keyOf(itemsOf(others.filter((other) => other.kind === "text" && SIDE.test(String(text.get(other) ?? "").trim())), text, lines), ink);
  for (const pair of found) {
    const { left, right, pitch } = pair;
    // Upright strokes through or under the bars mark the scale.
    const uprights = ink.filter((path) => path.paint === "stroke" && !barOutline(path) && path.segments.every(([op]) => ["M", "L", "Z"].includes(op)))
      .flatMap((path) => subpaths(path).flatMap((line) => line.slice(1).map((p, i) => [line[i], p, path])))
      .filter(([a, b]) => Math.abs(a[0] - b[0]) <= 0.3 && Math.abs(a[1] - b[1]) >= 1.5 &&
        Math.max(a[1], b[1]) >= pair.box[3] - 2 * pitch && Math.min(a[1], b[1]) <= pair.box[3] + 2.5 * pitch);
    const ages = agesOf(pair, items);
    if (!ages) return null;
    const free_ = items.filter((item) => !ages.ages.includes(item));
    const marks = [...new Set([...uprights.map(([a]) => a[0]), left.base, right.base])];
    const sides = [left, right], scales = sides.map((side) => scaleOf(side, pair, free_, marks));
    const printed = sides.map((side) => valuesOf(side, ages, free_, pitch));
    const values = printed.every(Boolean) ? printed : [];
    if (scales.every(Boolean) ? Math.abs(scales[0].per - scales[1].per) > 0.04 * scales[0].per || scales.every((s) => s.thin) : !values.length || scales.some(Boolean)) return null;
    charts.push({ pair, ages, scales: scales.every(Boolean) ? scales : null, values, uprights });
  }
  for (const chart of charts) {
    for (const item of chart.ages.ages) used.add(item);
    for (const scale of chart.scales ?? []) for (const tick of scale.ticks) used.add(tick.item);
    for (const side of chart.values) for (const { item } of side.found.values()) used.add(item);
  }
  // A scale under another pyramid's, or an age no row takes, is not understood.
  for (const { item } of key ?? []) used.add(item);
  const heading = key && items.find((item) => /^key\s*:?$/i.test(item.text) && !item.copy);
  if (heading) used.add(heading);
  const rest = items.filter((item) => !used.has(item) && !item.copy);
  const own = (item) => owned.includes(item.block);
  const placed = new Map(charts.map((chart) => [chart, { names: [], age: [], amount: [], title: [], notes: [], remarks: [] }]));
  const gap = (item, chart) => {
    const [x, y] = middle(item.box), b = chart.reach;
    return Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - y, 0, y - b[3]));
  };
  for (const chart of charts) chart.reach = unite([chart.pair.box, ...chart.ages.ages.map((i) => i.box),
    ...(chart.scales ?? []).flatMap((s) => s.positions.map((x) => [x, chart.pair.box[1], x, chart.pair.box[3]]))]);
  for (const item of rest) {
    // The nearest pyramid; words set under one and over the next are taken by place.
    const chart = [...charts].sort((a, b) => gap(item, a) - gap(item, b))[0], at = placed.get(chart), [x, y] = middle(item.box);
    const { reach, pair } = chart, height = item.box[3] - item.box[1];
    if (gap(item, chart) > 5 * height) { if (own(item)) at.remarks.push(item); continue; }
    if (SIDE.test(item.text)) at.names.push(item);
    else if (AGE_WORDS.test(item.text)) at.age.push(item);
    // A year or a count of people under the pyramid says which it is.
    else if (y > reach[3] && /^(?:1[89]|20|21)\d\d$/.test(item.text)) at.title.push(item);
    else if (y > reach[3] && item.text.length <= 70 && !/[.?:]$/.test(item.text)) {
      if (/\d[ ,]\d{3}[ ,]\d{3}/.test(item.text)) at.remarks.push(item);
      else if (own(item) || y - reach[3] < 45) at.amount.push(item);
    } else if (y > pair.box[1] - pair.pitch && y < reach[3]) at.notes.push(item);
    // A heading over several pyramids.
    else if (own(item) && charts.length > 1 && item.box[2] - item.box[0] > 0.8 * (reach[2] - reach[0])) at.remarks.push(item);
    else if (own(item) || (item.text.length <= 30 && !/^fig|[.?:]$/i.test(item.text) && item.box[3] < pair.box[1] &&
      Math.abs(x - (reach[0] + reach[2]) / 2) < 0.12 * (reach[2] - reach[0]))) (y < pair.box[1] - 0.5 * height && Math.abs(x - (reach[0] + reach[2]) / 2) < 0.4 * (reach[2] - reach[0]) ? at.title : at.notes).push(item);
  }
  const out = charts.map((chart) => write(chart, placed.get(chart), block, number, ink, items, own, chart === charts[0] ? { key, heading } : { key }));
  return out.every(Boolean) ? out : null;
}

// How far a pyramid runs across: its scales' ends, or its longest bars.
const plotOf = ({ left, right }, scales) => [Math.min(left.box[0], ...(scales?.[0].positions ?? [])), Math.max(right.box[2], ...(scales?.[1].positions ?? []))];

// Words with their printed places.
const placed = (items) => items.map((i) => ({ text: i.text, box: i.box.map((v) => round(v)) }));

const joined = (items) => [...items].sort((a, b) => Math.abs(a.box[1] - b.box[1]) > 4 ? a.box[1] - b.box[1] : a.box[0] - b.box[0])
  .map((item) => item.text).join(" ").replace(/\s+/g, " ").trim();

// "percentage (%)", "population / millions", "population (thousands)": the
// amount's name and its unit.
function amountOf(text) {
  const [, name, unit] = /^(.+?)\s*(?:\/\s*(.+)|\(([^()]+)\))$/.exec(text)?.map((v, i, all) => (i === 2 ? all[2] ?? all[3] : v)) ?? [null, text, null];
  return { ...(name ? { quantity: name } : {}), ...(unit ? { unit: unit.trim() === "%" ? "\\%" : "\\text{" + unit.trim() + "}" } : {}) };
}

function write({ pair, ages, scales, values, uprights, reach }, words, block, number, ink, items, own, { key: legend, heading }) {
  const { left, right, pitch } = pair, sides = [left, right], links = [], reasons = [];
  const link = (role, item, key) => {
    // A second copy printed over it belongs with it.
    for (const { block: source } of items.filter((other) => other === item || (other.copy && other.at === item.at)))
      if (!links.some((l) => l.block === source && l.key === key)) links.push({ role, block: source, key });
  };
  const centre = (left.base + right.base) / 2;
  // Each side's name: the words over it.
  const names = sides.map((side) => words.names.filter((item) => (middle(item.box)[0] < centre) === (side.side === "left")));
  // Named by the key: each side by its paint.
  const inside = legend?.every(({ item }) => items.includes(item)) && own(legend[0].item);
  if (legend && names.every((list) => !list.length)) sides.forEach((side, s) => {
    const fill = commonest(side.bars.map((b) => b.fill ?? null)), entry = legend.find((k) => k.fill === fill);
    if (entry) names[s].push(entry.item);
  });
  if (names.some((list) => new Set(list.map((i) => i.text)).size !== 1)) reasons.push("unnamed_side");
  const categories = ages.ages.map((item, i) => {
    const key = "category:y:" + i;
    link("tick_label", item, key);
    return { key, label: item.text };
  });
  const percent = items.some((i) => scales?.some((s) => s.ticks.some((t) => t.item === i && /%$/.test(i.text)))) ||
    values.some((v) => [...v.found.values()].some((f) => /%$/.test(f.item.text)));
  const outer = scales && scales.reduce((a, b) => (b.ticks.length > a.ticks.length ? b : a));
  const ticks = outer ? outer.ticks.map((t, i) => ({ key: "tick:x:" + i, label: t.item.text, value: t.value })) : [];
  // A shared 0 between the sides, or one under each.
  if (outer && ticks[0].value !== 0) ticks.unshift({ key: "tick:x:z", label: "0", value: 0 });
  for (const scale of scales ?? []) for (const t of scale.ticks) {
    const tick = ticks.find((k) => k.value === t.value);
    if (!tick) return null;
    link("tick_label", t.item, tick.key);
  }
  for (const item of words.age) link("axis_caption", item, "axis:y");
  // One name under both sides, or the same under each.
  const amounts = [...new Set(["left", "right"].map((side) => joined(words.amount.filter((i) => (middle(i.box)[0] < centre) === (side === "left")))))];
  const each = words.amount.length > 1 && amounts.length === 1;
  const amount = each ? amounts[0] : joined(words.amount);
  for (const item of words.amount) link("axis_caption", item, "axis:x");
  for (const item of words.title) link("title", item, "title");

  const per = scales ? (scales[0].per + scales[1].per) / 2 : (values[0].per + values[1].per) / 2;
  const steps = ticks.slice(1).map((t, i) => t.value - ticks[i].value), fine = scales && resolution(per, Math.min(...steps));
  const series = sides.map((side, s) => {
    const key = "series:" + side.side;
    for (const item of names[s]) if (items.includes(item) && (inside || !legend)) link("series_label", item, key);
    if (values.length) for (const [row, { item }] of values[s].found) link("value_label", item, `${key}:${row}`);
    const list = values.length ? categories.map((c, row) => ({ category: c.label, value: values[s].found.get(row).value }))
      : side.bars.map((bar) => ({ row: ages.rowOf.get(bar), length: side.side === "left" ? side.base - bar.box[0] : bar.box[2] - side.base }))
        .sort((a, b) => a.row - b.row).map(({ row, length }) => ({ category: categories[row].label, value: kept(amountAt(length, sides[s], scales[s]), fine) }));
    return { key, kind: "bars", side: side.side, ...(names[s][0] ? { label: names[s][0].text } : {}), bars: list };
  });

  // Age ranges named beside a brace, or between lines ruled across the bars.
  // The same name on both sides is one range.
  const claimed = new Set(), bands = [], bandLayout = {};
  const nameRange = (near, rows, brace) => {
    const label = joined(near), from = categories[rows[0]].label, to = categories[rows.at(-1)].label;
    let band = bands.find((b) => b.label === label && b.from === from && b.to === to);
    if (!band) bands.push(band = { key: "band:" + bands.length, label, from, to });
    const place = bandLayout[band.key] ??= { text: [], braces: [] };
    if (brace) place.braces.push(brace.map((v) => round(v)));
    for (const item of near) {
      claimed.add(item);
      link("band_label", item, band.key);
      place.text.push({ text: item.text, box: item.box.map((v) => round(v)) });
    }
  };
  const [top, bottom] = [Math.min(pair.box[1], ...ages.positions.map((y) => y - pitch / 2)), Math.max(pair.box[3], ...ages.positions.map((y) => y + pitch / 2))];
  const rowsIn = (y0, y1) => ages.positions.map((y, i) => (y > y0 && y < y1 ? i : -1)).filter((i) => i >= 0);
  const braces = ink.filter((path) => path.paint === "stroke" && path.segments.some(([op]) => op === "C")).map((path) => path.bbox)
    .filter(([a, b, c, d]) => c - a <= 16 && d - b >= 1.5 * pitch && b >= pair.box[1] - 4 * pitch && d <= pair.box[3] + pitch && c > reach[0] - 60 && a < reach[2] + 90);
  for (const brace of braces) {
    const [x0, y0, x1, y1] = brace, rows = rowsIn(y0 - 0.2 * pitch, y1 + 0.2 * pitch), before = (x0 + x1) / 2 < centre;
    const near = words.notes.filter((i) => !claimed.has(i) && Math.abs(middle(i.box)[1] - (y0 + y1) / 2) < 30 && (before ? i.box[2] <= x0 + 4 : i.box[0] >= x1 - 4));
    if (near.length && rows.length) nameRange(near, rows, brace);
    else reasons.push("unread_marks");
  }
  // Lines between two rows; more than a few are the paper's grid.
  const edge = (y) => ages.positions.some((at, i) => i && Math.abs((at + ages.positions[i - 1]) / 2 - y) <= 0.3 * pitch);
  let across = ink.filter((path) => path.paint === "stroke" && path.bbox[3] - path.bbox[1] <= 0.5 && path.bbox[2] - path.bbox[0] > 0.25 * (left.base - plotOf(pair, scales)[0]) &&
    path.bbox[1] > top + 2 && path.bbox[1] < bottom - 2 && path.bbox[0] < reach[2] && path.bbox[2] > reach[0] && edge(path.bbox[1]));
  let lines = [...new Set(across.map((path) => round(path.bbox[1], 1)))].sort((a, b) => a - b).filter((y, i, all) => !i || y - all[i - 1] > 1);
  if (lines.length > 4) across = lines = [];
  if (lines.length) for (const [i, y0] of [top - 0.6 * pitch, ...lines].entries()) {
    const y1 = lines[i] ?? bottom + 0.6 * pitch, rows = rowsIn(y0, y1);
    for (const before of [true, false]) {
      const near = words.notes.filter((item) => !claimed.has(item) && middle(item.box)[1] > y0 && middle(item.box)[1] < y1 && (middle(item.box)[0] < centre) === before);
      if (near.length && rows.length) nameRange(near, rows);
    }
  }
  const loose = words.notes.filter((item) => !claimed.has(item) && own(item));
  for (const item of loose) link("label", item, "");
  if (loose.length) reasons.push("unplaced_label");
  for (const item of words.remarks) link("remark", item, "");

  // Lines across the bars, as printed: at the scale's marks, and between rows.
  const tall = uprights.filter(([a, b]) => Math.abs(a[1] - b[1]) >= 0.8 * (bottom - top) && ![left.base, right.base].some((x) => Math.abs(a[0] - x) <= 1));
  const grid = [...new Set(tall.map(([a]) => round(a[0], 1)))].filter((x) => x > reach[0] - 2 && x < reach[2] + 2).sort((a, b) => a - b);
  const [x0, x1] = plotOf(pair, scales), plot = [x0, top, x1, bottom];
  const stroke = uprights.find(([a]) => Math.abs(a[0] - right.base) <= 0.6)?.[2];
  // Where each amount stands on each side (a side printing fewer amounts goes on evenly).
  const spots = (s) => ticks.map((t) => { const i = scales[s].ticks.findIndex((k) => k.value === t.value && t.value);
    return round(i >= 0 ? scales[s].positions[i] : sides[s].base + (s ? 1 : -1) * t.value * scales[s].per); });
  if (inside && heading) link("legend_title", heading, "legend");
  const layout = {
    page: number,
    plot: plot.map((v) => round(v)),
    axes: {
      "axis:x": { line: [[round(plot[0]), round(bottom)], [round(plot[2]), round(bottom)]], ...(scales ? { left: spots(0), right: spots(1) } : {}),
        ...(scales ? { labels_at: scales[0].row < top ? "top" : "bottom" } : {}), per_pt: round(per, 6), ...(words.amount.length ? { title: placed(words.amount) } : {}) },
      "axis:y": { line: [[round(left.base), round(bottom)], [round(left.base), round(top)]], bases: [round(left.base), round(right.base)],
        categories: ages.positions.map((y) => round(y)), labels_at: ages.place, labels_x: round(median(ages.ages.map((i) => middle(i.box)[0]))),
        ...(words.age.length ? { title: placed(words.age) } : {}), ...(stroke ? { width: penInPoints(stroke).lineWidth } : {}) },
    },
    ...(grid.length > 1 ? { grid: { x: grid } } : {}),
    series: Object.fromEntries(sides.map((side, s) => ["series:" + side.side, {
      box: side.box.map((v) => round(v)),
      ...(commonest(side.bars.map((b) => b.fill ?? null)) ? { fill: commonest(side.bars.map((b) => b.fill ?? null)) } : {}),
      ...(side.bars.find((b) => b.width) ? { width: side.bars.find((b) => b.width).width } : {}),
      height_pt: round(median(side.bars.map((b) => b.box[3] - b.box[1]))),
      ...(names[s][0] && !legend ? { label: names[s][0].box.map((v) => round(v)) } : {}),
    }])),
    ...(inside && heading !== undefined ? { legend: { entries: Object.fromEntries(sides.flatMap((side, s) => {
      const entry = legend.find((k) => k.item === names[s][0]);
      return entry ? [["series:" + side.side, entry.box.map((v) => round(v))]] : [];
    })), title: heading.box.map((v) => round(v)) } } : {}),
    ...(bands.length ? { bands: bandLayout } : {}),
    ...(lines.length ? { dividers: lines.map((y) => { const on = across.filter((p) => Math.abs(p.bbox[1] - y) <= 1);
      return { y, from: round(Math.min(...on.map((p) => p.bbox[0]))), to: round(Math.max(...on.map((p) => p.bbox[2]))) }; }) } : {}),
    ...(words.remarks.length ? { remarks: placed(words.remarks) } : {}),
    ...(words.title.length ? { title: placed(words.title) } : {}),
    aspect: round((plot[2] - plot[0]) / (plot[3] - plot[1])),
  };
  const unit = amount ? amountOf(amount) : {};
  return {
    value: { v: 1, kind: "pyramid", ...(words.title.length ? { title: joined(words.title) } : {}),
      axes: [
        { key: "axis:x", orientation: "x", scale: "linear", ...unit, ...(percent && !unit.unit ? { unit: "\\%" } : {}), ticks },
        { key: "axis:y", orientation: "y", scale: "categorical", ...(words.age.length ? { quantity: joined(words.age) } : {}), categories },
      ],
      series, ...(inside && heading ? { legend: { title: heading.text } } : {}), ...(bands.length ? { bands } : {}),
      ...(reasons.length ? { unrepresented: [{ key: "series", reasons: [...new Set(reasons)] }] } : {}), layout },
    completeness: reasons.length ? "partial" : "complete",
    links,
    claims: [...new Set(links.map((l) => l.block))].filter((b) => b.owner !== block),
    paints: [...new Set(uprights.map(([, , path]) => path.seqno))],
    fit_pt: {},
    series_regions: sides.map((side) => side.box),
    series_paints: Object.fromEntries(sides.map((side) => ["series:" + side.side, [...new Set(side.bars.flatMap((b) => b.paths.map((p) => p.seqno)))]])),
  };
}

// Reads a figure's pyramids onto it (block.chart, and block.charts for
// several), taking the labels printed past its edge. True when it has any.
export function claimPyramids(block, number, blocks, text, lines, paths, excluded) {
  const charts = pyramids(block, number, blocks.filter((other) => other.owner === block), blocks.filter((other) => other !== block && other.owner !== block),
    text, lines, paths, excluded);
  if (!charts) return false;
  for (const { claims } of charts) for (const other of claims) {
    other.owner = block;
    block.box = unite([block.box, other.box]);
  }
  for (const chart of charts) delete chart.claims;
  if (charts.length > 1) block.charts = charts;
  block.chart = charts[0];
  return true;
}

// A pyramid the layout cut in two, its left side one figure and its right
// side the next ("male" and "female" apart): joined into the first figure when
// it then reads as one. blocks loses the second.
export function joinSides(number, blocks, text, lines, paths, excluded = new Set()) {
  const figures = blocks.filter((block) => ["graph", "figure"].includes(block.kind) && block.box);
  for (const first of figures) for (const second of figures) {
    if (first === second || !blocks.includes(first) || !blocks.includes(second) || (first.choice ?? null) !== (second.choice ?? null)) continue;
    const [a, b] = [first.box, second.box];
    if (b[0] <= a[0] || b[0] - a[2] > 90 || Math.abs(a[1] - b[1]) > 0.2 * (a[3] - a[1]) || Math.abs(a[3] - b[3]) > 0.2 * (a[3] - a[1])) continue;
    const ink = paths.filter((path) => path.bbox && path.paint !== "endPath" && !excluded.has(path.seqno));
    const [here, there] = [barsOf(ink, a), barsOf(ink, b)];
    const [l, r] = [sidesOf(here, "left", 2), sidesOf(there, "right", 2)];
    if (![...l, ...r].some((side) => side.bars.length >= MIN_ROWS) || !l.length || !r.length) continue;
    const read = (figure) => pyramids(figure, number, blocks.filter((other) => other.owner === figure), blocks.filter((other) => other !== figure && other.owner !== figure),
      text, lines, paths, excluded);
    if (read(first) || read(second)) continue;
    const moved = blocks.filter((other) => other.owner === second), box = first.box;
    first.box = unite([a, b]);
    for (const other of moved) other.owner = first;
    if (read(first)) blocks.splice(blocks.indexOf(second), 1);
    else {
      first.box = box;
      for (const other of moved) other.owner = second;
    }
  }
}
