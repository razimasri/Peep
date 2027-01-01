// Dashed lines printed in several strokes, as one stroke each. A program may
// print a dashed line as its dashed middle and separate solid strokes for its
// ends and its corners, or as many short strokes with no dash pattern at all.
// A graph read in part is read again through these (bestRead); the second
// reading stands only when less of the graph is left unread. Pure.
import { mixedSegments } from "./chart-axes.js";

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
// The longest solid stroke that can be one dash, an end or a corner; the widest gap.
const PIECE = 8, GAP = 4.5;

// One end of a piece: its place and the way the line leaves it there (none for a dot).
function endOf(segments, last) {
  const { a, b, controls } = last ? segments.at(-1) : segments[0], at = last ? b : a;
  const from = (last ? [controls?.[1], controls?.[0], a] : [controls?.[0], controls?.[1], b]).filter(Boolean).find((p) => distance(p, at) > 0.05);
  if (!from) return { at, way: null };
  const long = distance(from, at);
  return { at, way: [(at[0] - from[0]) / long, (at[1] - from[1]) / long] };
}

const sharp = (p, q) => { const [one, two] = [endOf([p], true).way, endOf([q], false).way]; return Boolean(one && two) && one[0] * two[0] + one[1] * two[1] > 0.17; };
// A square corner between a level and an upright stretch parts two lines.
const square = (p, q) => !p.controls && !q.controls && [[p, q], [q, p]].some(([m, n]) => Math.abs(m.a[0] - m.b[0]) <= 0.3 && Math.abs(n.a[1] - n.b[1]) <= 0.3);

const turned = (segments) => [...segments].reverse().map(({ a, b, controls }) => ({ a: b, b: a, controls: controls && [controls[1], controls[0]] }));
const lengthOf = (segments) => segments.reduce((sum, { a, b }) => sum + distance(a, b), 0);

// Runs of segments as one path in page points.
function drawn(runs) {
  const points = runs.flatMap((run) => run.flatMap(({ a, b, controls }) => [a, ...(controls ?? []), b])), xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  return { matrix: [1, 0, 0, 1, 0, 0], bbox: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
    segments: runs.flatMap((run) => [["M", ...run[0].a], ...run.map(({ b, controls }) => (controls ? ["C", ...controls[0], ...controls[1], ...b] : ["L", ...b]))]) };
}

// The strokes of `paths` within `box`, with each dashed line's pieces joined, or
// null when none are. `keep`: paint numbers left as they are. `also`: for each
// joined stroke's paint number, those of all its pieces.
export function stitched(paths, box, keep = new Set()) {
  const within = ([a, b, c, d]) => box[0] <= a && c <= box[2] && box[1] <= b && d <= box[3];
  const items = [], sources = new Map();
  for (const path of paths) {
    if (path.paint !== "stroke" || !path.bbox || !within(path.bbox) || keep.has(path.seqno)) continue;
    const runs = [];
    for (const [a, b, controls] of mixedSegments(path)) {
      const last = runs.at(-1)?.at(-1);
      // A solid piece that turns sharply back is the ends of two lines that meet there.
      if (last && distance(last.b, a) <= 0.01 && !(!path.dash?.length && sharp(last, { a, b, controls }))) runs.at(-1).push({ a, b, controls });
      else runs.push([{ a, b, controls }]);
    }
    const dashed = Boolean(path.dash?.length);
    if (!runs.length || runs.some((run) => run.length > 1 && distance(run[0].a, run.at(-1).b) <= 0.01) || (!dashed && runs.some((run) => lengthOf(run) > PIECE))) continue;
    const own = runs.map((segments) => ({ path, segments, dashed }));
    sources.set(path, own);
    items.push(...own);
  }
  if (items.length < 2) return null;
  const turnOf = new Map(items.map((item, i) => [item, i]));
  const scaleOf = ({ matrix, pen }) => { const [a, b, c, d] = matrix ?? [1, 0, 0, 1]; return pen ? 1 : Math.sqrt(Math.abs(a * d - b * c)) || 1; };
  const penOf = ({ path }) => (path.lineWidth ?? 0) * scaleOf(path), inkOf = ({ path }) => String(path.color ?? "");
  const ends = items.flatMap((item) => [false, true].map((last) => ({ item, last, ...endOf(item.segments, last) })));
  // Two ends face each other across a gap when the line runs straight on.
  const links = [];
  const cell = (p) => [Math.floor(p[0] / GAP), Math.floor(p[1] / GAP)], grid = Map.groupBy(ends, ({ at }) => cell(at).join());
  for (const end of ends) {
    const [cx, cy] = cell(end.at);
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cy - 1; j <= cy + 1; j++) for (const other of grid.get(i + "," + j) ?? []) {
      if (other.item === end.item || turnOf.get(other.item) < turnOf.get(end.item) || Math.abs(penOf(other.item) - penOf(end.item)) > 0.03 || inkOf(other.item) !== inkOf(end.item)) continue;
      const gap = distance(end.at, other.at);
      if (gap > GAP) continue;
      const u = gap > 1 ? [(other.at[0] - end.at[0]) / gap, (other.at[1] - end.at[1]) / gap] : null;
      const cos = [u && end.way ? end.way[0] * u[0] + end.way[1] * u[1] : 1, u && other.way ? -(other.way[0] * u[0] + other.way[1] * u[1]) : 1,
        end.way && other.way ? -(end.way[0] * other.way[0] + end.way[1] * other.way[1]) : 1];
      if (Math.min(...cos) >= 0.9) links.push({ end, other, cost: gap + 20 * (3 - cos[0] - cos[1] - cos[2]) });
    }
  }
  const joined = new Map();
  for (const { end, other } of links.sort((p, q) => p.cost - q.cost)) if (!joined.has(end) && !joined.has(other)) joined.set(end, other), joined.set(other, end);
  const done = new Set(), chains = [];
  const endsOf = Map.groupBy(ends, ({ item }) => item);
  for (const seed of items) {
    if (done.has(seed)) continue;
    // Back to one end of the chain, then along it.
    let item = seed, enter = endsOf.get(seed)[0];
    for (const seen = new Set([seed]); joined.has(enter);) {
      const next = joined.get(enter);
      if (seen.has(next.item)) break;
      seen.add((item = next.item));
      enter = endsOf.get(item).find((end) => end !== next);
    }
    const chain = [];
    for (; item && !done.has(item);) {
      done.add(item);
      const exit = endsOf.get(item).find((end) => end !== enter);
      chain.push({ item, segments: exit.last ? item.segments : turned(item.segments) });
      enter = joined.get(exit);
      item = enter?.item;
    }
    chains.push(chain);
  }
  const out = [], also = new Map(), gone = new Map();
  for (const chain of chains) {
    const own = chain.map(({ item }) => item), dashed = own.filter((item) => item.dashed);
    if (chain.length < 2) continue;
    const gaps = chain.slice(1).map(({ segments }, i) => distance(chain[i].segments.at(-1).b, segments[0].a)).sort((p, q) => p - q), gap = gaps[gaps.length >> 1];
    // Pieces that all touch are a line drawn in parts, not dashes.
    const parts = !dashed.length && gaps.at(-1) <= 1;
    if (!parts && (!dashed.length && (chain.length < 5 || !(gap >= 0.4 && gaps.at(-1) <= 2.5 * gap + 0.5)))) continue;
    const segments = [];
    for (const { segments: next } of chain) {
      const last = segments.at(-1);
      if (last && distance(last.b, next[0].a) > 0.01) segments.push({ a: last.b, b: next[0].a, controls: null });
      segments.push(...next);
    }
    // Straight stretches as one segment each.
    const plain = [];
    for (const segment of segments) {
      const last = plain.at(-1);
      if (last && !last.controls && !segment.controls && last.through.concat([last.b]).every((p) => {
        const long = distance(last.a, segment.b);
        return long > 0 && Math.abs((segment.b[0] - last.a[0]) * (last.a[1] - p[1]) - (last.a[0] - p[0]) * (segment.b[1] - last.a[1])) / long <= 0.15 &&
          distance(last.a, p) <= long + 0.05 && distance(segment.b, p) <= long + 0.05;
      })) last.through.push(last.b), (last.b = segment.b);
      else plain.push({ ...segment, through: [] });
    }
    const first = [...(dashed.length ? dashed : own)].sort((p, q) => lengthOf(q.segments) - lengthOf(p.segments))[0], pen = penOf(first), k = scaleOf(first.path);
    const longs = own.map(({ segments: list }) => lengthOf(list)).sort((p, q) => p - q);
    const lines = [];
    for (const segment of plain) lines.length && !square(lines.at(-1).at(-1), segment) ? lines.at(-1).push(segment) : lines.push([segment]);
    const { dash: _, ...solid } = first.path;
    for (const line of lines) out.push({ ...solid, pen: true, lineWidth: pen, ...(parts ? {} : { dash: dashed.length ? first.path.dash.map((v) => v * k) : [longs[longs.length >> 1], gap] }), ...drawn([line]) });
    also.set(first.path.seqno, [...new Set([...(also.get(first.path.seqno) ?? []), ...own.map(({ path }) => path.seqno)])]);
    for (const item of own) gone.set(item.path, (gone.get(item.path) ?? new Set()).add(item));
  }
  if (!out.length) return null;
  // What is left of a stroke only some of whose pieces were joined.
  const rest = paths.flatMap((path) => {
    const taken = gone.get(path);
    if (!taken) return [path];
    const left = sources.get(path).filter((item) => !taken.has(item));
    if (!left.length) return [];
    const k = scaleOf(path);
    return [{ ...path, pen: true, lineWidth: penOf({ path }), ...(path.dash ? { dash: path.dash.map((v) => v * k) } : {}), ...drawn(left.map(({ segments }) => segments)) }];
  });
  return { paths: [...rest, ...out].sort((p, q) => p.seqno - q.seqno), also };
}

// How much of a chart is unread: strokes left over, more so when none could be read.
const unreadOf = (chart) => {
  const reasons = (chart.value?.unrepresented ?? []).flatMap((note) => note.reasons);
  return (reasons.includes("too_many_lines") ? 1000 : 0) + (reasons.includes("unread_marks") ? 1 : 0) + (chart.left_ink ?? 0) + reasons.length;
};

// read(paths), or the same with its dashed lines joined when that reads more.
export function bestRead(read, paths, box, keep) {
  const first = read(paths);
  if (!first?.value?.unrepresented?.some(({ reasons }) => reasons.some((why) => ["unread_marks", "too_many_lines"].includes(why)))) return first;
  const joined = stitched(paths, box, keep), second = joined && read(joined.paths);
  if (!second?.value || unreadOf(second) >= unreadOf(first) || (second.value.series ?? []).length < (first.value.series ?? []).length && !unreadless(second)) return first;
  if (second.series_paints) second.series_paints = Object.fromEntries(Object.entries(second.series_paints).map(([key, seqnos]) => [key, [...new Set(seqnos.flatMap((n) => joined.also.get(n) ?? [n]))]]));
  return second;
}
const unreadless = (chart) => !(chart.value.unrepresented ?? []).some(({ key }) => key === "series");
