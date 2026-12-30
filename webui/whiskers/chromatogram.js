// Paper chromatograms (schema/native-formats.md §5 "chromatogram"): the paper,
// its baseline and solvent front, the spots above each substance, a printed
// scale and measured distances. Learned from 0653 and 0654 papers of 2024 and
// 2025 (D12).
// Pure: page paths and blocks in, a "chromatogram" value out, or null when the
// question speaks of none or no paper with spots is drawn.
import { spendComparisons, paintColour, subpaths, white, boxBox, boxOf, centre, dist, pointBox, r1 } from "./drawing-geometry.js";

const SPOKEN = /chromatogra/i, END = 1.5;

export function chromatogram(block, page, owned, text, paths, excluded, images = [], others = []) {
  const printed = (b) => String(text.get(b) ?? "").trim(), frame = [block.box[0] - 3, block.box[1] - 3, block.box[2] + 3, block.box[3] + 3];
  if (![...others, ...owned].some((b) => SPOKEN.test(printed(b))) || images.some((image) => { const box = "visibleBox" in image ? image.visibleBox : image.bbox; return box && boxBox(box, block.box) === 0; })) return null;
  const strokes = [], blobs = [], heads = [], boxes = [];
  for (const path of paths) {
    if (excluded.has(path.seqno) || path.paint === "endPath" || !path.bbox || boxBox(path.bbox, frame) !== 0 || white(path)) continue;
    const ink = /stroke/i.test(path.paint);
    for (const points of subpaths(path)) {
      const box = boxOf(points), [w, h] = [box[2] - box[0], box[3] - box[1]], look = ink ? { width: path.lineWidth ?? 1 } : { colour: paintColour(path) };
      if (points.curved) {
        if (Math.max(w, h) > 20 || dist(points[0], points.at(-1)) > 1) return null;
        const same = blobs.find((one) => dist(centre(one.box), centre(box)) <= 0.5);
        if (same) Object.assign(same, look); else blobs.push({ box, ...look });
      } else if (!ink) {
        if (points.length < 3 || Math.max(w, h) > 15) return null;
        heads.push(points);
      } else if (points.length === 5 && dist(points[0], points[4]) <= 0.5 && w > 30 && h > 30) boxes.push({ box, ...look });
      else for (let i = 1; i < points.length; i++) strokes.push({ line: [points[i - 1], points[i]], ...look, ...(path.dash?.length ? { dashed: true } : {}) });
    }
  }
  if (boxes.length !== 1) return null;
  const [{ box: paper, width }] = boxes, [x0, y0, x1, y1] = paper, taken = new Set(), take = (s) => { taken.add(s); return s; };
  const level = (s) => Math.abs(s.line[0][1] - s.line[1][1]) <= 0.3, xs = (s) => s.line.map((p) => p[0]).sort((a, b) => a - b), at = (s) => (s.line[0][1] + s.line[1][1]) / 2;
  // The lines right across the paper: the baseline, and the front above it.
  const across = strokes.filter((s) => level(s) && !s.dashed && Math.abs(xs(s)[0] - x0) <= END + 8 && Math.abs(xs(s)[1] - x1) <= END + 8 && at(s) > y0 && at(s) < y1).sort((a, b) => at(b) - at(a));
  if (!across.length || across.length > 2) return null;
  const [base, front] = across.map(take), rows = [["baseline", base], ["front", front]].filter(([, s]) => s).map(([key, s]) => ({ key, y: at(s), line: s }));
  const within = ([x, y]) => x > x0 && x < x1 && y > y0 && y < y1, onBase = (y) => Math.abs(y - at(base)) <= 1.5;
  // Where each substance starts: a cross or a dot on the baseline.
  const starts = blobs.filter((one) => onBase(centre(one.box)[1])).map((one) => ({ x: centre(one.box)[0], mark: "dot", size: (one.box[2] - one.box[0]) / 2, width: one.width }));
  const slants = strokes.filter((s) => !taken.has(s) && !level(s) && s.line.every(within) && dist(...s.line) <= 12 && onBase((s.line[0][1] + s.line[1][1]) / 2));
  for (const s of slants) {
    spendComparisons(slants.length, "cross_search");
    const x = (s.line[0][0] + s.line[1][0]) / 2, other = slants.find((o) => o !== s && !taken.has(o) && !taken.has(s) && Math.abs((o.line[0][0] + o.line[1][0]) / 2 - x) <= 0.6);
    if (other) starts.push({ x, mark: "cross", size: Math.abs(s.line[0][0] - s.line[1][0]) / 2, width: s.width }), take(s), take(other);
  }
  const spots = blobs.filter((one) => !onBase(centre(one.box)[1]));
  if (!spots.length || spots.length > 40 || !spots.every(({ box }) => within(centre(box)) && box[3] < at(base) && Math.min(box[2] - box[0], box[3] - box[1]) >= 3)) return null;
  const lanes = [];
  for (const x of [...starts.map((one) => one.x), ...spots.map(({ box }) => centre(box)[0])]) if (!lanes.some((lane) => Math.abs(lane.x - x) <= 3)) lanes.push({ x });
  lanes.sort((a, b) => a.x - b.x).forEach((lane, i) => { lane.key = "lane:" + (i + 1); lane.start = starts.find((one) => Math.abs(one.x - lane.x) <= 3); });
  const laneOf = (x) => lanes.find((lane) => Math.abs(lane.x - x) <= 3);
  // Rf as drawn: how far the spot's middle has gone of the way to the front.
  spots.forEach((one) => { [one.x, one.y] = centre(one.box); one.lane = laneOf(one.x).key; });
  spots.sort((a, b) => laneOf(a.x).x - laneOf(b.x).x || b.y - a.y).forEach((one, i) => { one.key = "spot:" + (i + 1); });
  const reasons = new Set(), links = [], claims = [], linked = new Set();
  const place = (y, reach = 2) => rows.find((row) => Math.abs(row.y - y) <= reach)?.key ?? spots.find((one) => Math.abs(one.y - y) <= reach)?.key;
  // A distance measured: a line with a head at each end, and its short stop lines.
  const spans = strokes.filter((s) => !taken.has(s) && !s.dashed && Math.abs(s.line[0][0] - s.line[1][0]) <= 0.3 && dist(...s.line) > 12).map((s) => {
    const [a, b] = [...s.line].sort((p, q) => p[1] - q[1]), tip = (p, up) => { const head = heads.find((points) => points.some((q) => dist(q, p) <= 3) || pointBox(p, boxOf(points)) <= 1); return head && { at: [p[0], up ? boxOf(head)[1] : boxOf(head)[3]], points: head }; };
    const ends = [tip(a, true), tip(b, false)], line = ends.map((end) => end?.at);
    return line.every(Boolean) ? { s, line, tips: ends.map((end) => end.points), from: place(line[1][1]), to: place(line[0][1]) } : null;
  }).filter((one) => one?.from && one.to);
  spans.forEach((one, i) => { take(one.s); one.key = "distance:" + (i + 1); });
  if (heads.length !== 2 * spans.length) return null;
  const stops = spans.length ? strokes.filter((s) => !taken.has(s) && level(s) && place(at(s))).map(take) : [];
  const labels = owned.filter((b) => b.box && printed(b));
  // The scale: marks at one side of the paper, and a number for each.
  const left = strokes.filter((s) => !taken.has(s) && !s.dashed && level(s) && Math.abs(xs(s)[1] - xs(s)[0]) <= 10);
  let scale = null;
  if (left.length >= 2) {
    const [lo, hi] = [Math.min(...left.map((s) => xs(s)[0])), Math.max(...left.map((s) => xs(s)[1]))], side = hi <= x0 + 6 ? "left" : lo >= x1 - 2 ? "right" : null;
    if (!side) return null;
    // The baseline or front may run out over the edge as the mark of its number.
    const marks = [...left.map(at), ...rows.filter(({ line, y }) => (side === "left" ? xs(line)[0] < x0 - 2 : xs(line)[1] > x1 + 2) && !left.some((s) => Math.abs(at(s) - y) <= 1)).map((row) => row.y)].sort((a, b) => b - a);
    const beside = labels.filter((b) => /^[\d.\s]+$/.test(printed(b)) && (side === "left" ? b.box[2] <= lo + 3 && lo - b.box[2] <= 15 : b.box[0] >= hi - 3 && b.box[0] - hi <= 15)).sort((a, b) => b.box[1] - a.box[1]);
    const numbers = beside.flatMap((b) => printed(b).split(/\s+/).reverse().map(Number)), step = numbers[1] - numbers[0];
    if (numbers.length !== marks.length || !(step > 0) || numbers.some((n, i) => i && Math.abs(n - numbers[i - 1] - step) > 1e-6) || marks.some((y, i) => Math.abs(marks[0] + (marks.at(-1) - marks[0]) * i / (marks.length - 1) - y) > 1)) reasons.add("unread_scale");
    else {
      scale = { from: numbers[0], to: numbers.at(-1), step, side, marks, reach: side === "left" ? [lo, x0] : [lo, hi] };
      for (const b of beside) links.push({ role: "tick_label", key: "scale", block: b }), linked.add(b);
      const spine = strokes.filter((s) => !taken.has(s) && Math.abs(s.line[0][0] - s.line[1][0]) <= 0.3 && xs(s)[0] >= lo - 1 && xs(s)[0] <= hi + 1);
      if (spine.length) scale.spine = r1(xs(take(spine[0]))[0]), spine.forEach(take);
      left.forEach(take);
      // Its unit, or its title set loose beside it.
      for (const b of [...labels.filter((one) => !linked.has(one) && /^[a-zµ]{1,2}$/.test(printed(one)) && beside.some((n) => boxBox(n.box, one.box) <= 25)),
        ...others.filter((one) => !one.owner && one.box && one.lines?.length <= 2 && one.box[1] > y0 && one.box[3] < y1 && !within(centre(one.box)) && printed(one).length <= 30 &&
          beside.some((n) => (side === "left" ? n.box[0] - one.box[2] : one.box[0] - n.box[2]) > 0 && (side === "left" ? n.box[0] - one.box[2] : one.box[0] - n.box[2]) <= 40))])
        links.push({ role: "axis_caption", key: "scale", block: b }), linked.add(b), labels.includes(b) || claims.push(b);
    }
  }
  // Pointers, each from beside a name to a line or a spot.
  const pointers = strokes.filter((s) => !taken.has(s) && !s.dashed), loose = others.filter((b) => !b.owner && b.box && printed(b) && printed(b).length <= 30 && !claims.includes(b));
  const target = (p) => rows.find((row) => Math.abs(p[1] - row.y) <= 1 && p[0] >= x0 - END && p[0] <= x1 + END)?.key ?? spots.find((one) => pointBox(p, one.box) <= 1)?.key;
  const drawnPointers = [];
  for (const s of pointers) {
    const ends = [[0, 1], [1, 0]].map(([near, far]) => ({ key: target(s.line[far]), from: s.line[near] })).filter((one) => one.key);
    const named = ends.flatMap((one) => [...labels, ...loose].filter((b) => !within(centre(b.box)) && pointBox(one.from, b.box) <= 6).map((b) => ({ ...one, b }))).sort((a, b) => pointBox(a.from, a.b.box) - pointBox(b.from, b.b.box))[0];
    if (!named) return null;
    take(s); drawnPointers.push(s);
    links.push({ role: "label", key: named.key, block: named.b }); linked.add(named.b);
    if (!labels.includes(named.b) && !claims.includes(named.b)) claims.push(named.b);
  }
  // Names: under the baseline a substance's, beside or under a spot the spot's,
  // beside a measured distance that distance's.
  for (const b of [...labels, ...loose.filter((one) => within(centre(one.box)))]) {
    if (linked.has(b)) continue;
    const [x, y] = centre(b.box), lane = lanes.filter((one) => Math.abs(one.x - x) <= 5);
    let link = null;
    if (within([x, y]) && y > at(base)) link = lane.length === 1 && { role: "label", key: lane[0].key };
    else if (within([x, y])) {
      const near = spots.map((one) => [boxBox(one.box, b.box), one]).filter(([gap]) => gap <= 12).sort((p, q) => p[0] - q[0]);
      link = near.length && (near.length === 1 || near[1][0] - near[0][0] > 2) && { role: "label", key: near[0][1].key };
    } else {
      const near = spans.filter((one) => b.box[1] < one.line[1][1] && b.box[3] > one.line[0][1]).map((one) => [Math.max(b.box[0] - one.line[0][0], one.line[0][0] - b.box[2]), one]).filter(([gap]) => gap <= 12).sort((p, q) => p[0] - q[0]);
      link = near.length && { role: "label", key: near[0][1].key };
    }
    if (!link) { if (labels.includes(b)) reasons.add("unlinked_label"); continue; }
    links.push({ ...link, block: b });
    if (!labels.includes(b)) claims.push(b);
  }
  if (strokes.some((s) => !taken.has(s))) reasons.add("unread_ink");
  const share = (y) => Math.round((at(base) - y) / (at(base) - at(front)) * 100) / 100, reading = (y) => Math.round((scale.from + (scale.to - scale.from) * (y - scale.marks[0]) / (scale.marks.at(-1) - scale.marks[0])) / (scale.step / 10)) * scale.step / 10;
  const value = {
    lanes: lanes.map(({ key, start }) => ({ key, ...(start ? { start: start.mark } : {}) })),
    spots: spots.map(({ key, lane, y }) => ({ key, lane, ...(front ? { rf: share(y) } : {}), ...(scale ? { at: Number(reading(y).toFixed(3)) } : {}) })),
    ...(front ? { front: true } : {}),
    ...(scale ? { scale: { from: scale.from, to: scale.to, step: scale.step, side: scale.side } } : {}),
    ...(spans.length ? { distances: spans.map(({ key, from, to }) => ({ key, from, to })) } : {}),
    ...(reasons.size ? { unrepresented: [{ key: "chromatogram", reasons: [...reasons] }] } : {}),
    layout: {
      page, box: block.box.map(r1), paper: { box: paper.map(r1), width: r1(width) },
      lines: [...rows.map(({ line }) => line), ...stops, ...drawnPointers].map((s) => ({ line: s.line.map((p) => p.map(r1)), width: s.width, ...(s.dashed ? { dashed: true } : {}) })),
      lanes: Object.fromEntries(lanes.map(({ key, x, start }) => [key, { x: r1(x), ...(start ? { y: r1(at(base)), size: r1(start.size), width: start.width ?? 1 } : {}) }])),
      spots: Object.fromEntries(spots.map(({ key, box, width: w, colour }) => [key, { box: box.map(r1), ...(w ? { width: w } : {}), ...(colour ? { colour } : {}) }])),
      ...(scale ? { scale: { marks: scale.marks.map(r1), reach: scale.reach.map(r1), ...(scale.spine ? { spine: scale.spine } : {}) } } : {}),
      ...(spans.length ? { distances: Object.fromEntries(spans.map(({ key, line, s, tips }) => [key, { line: line.map((p) => p.map(r1)), width: s.width, heads: tips.map((points) => ({ points: points.map((p) => p.map(r1)) })) }])) } : {}),
    },
  };
  return { value, links, claims, completeness: reasons.size ? "partial" : "complete" };
}
