// Native pedigrees (schema/native-formats.md §5 "Pedigrees"): the individuals
// of a family diagram, its couples and their children, and its key, as printed.
// Learned from Cambridge 0970 and 0654 and IB Biology papers (D12): squares and
// circles of one size, open or shaded (grey, black or hatched), joined by
// straight lines; a line reaches a child from above and a parent from the side
// or below. What a symbol means is the key's to say: a square is not called
// male, nor a shaded one affected, unless the key does.
// Pure: geometry in, a "pedigree" value out, or null when the figure is not
// one. What cannot be explained is listed under `unrepresented`, never guessed.
import { nearby, placesOf } from "./near.js";
import { subpaths, white, boxBox, boxOf, centre, dist, mid, pointBox, r1, segDist } from "./drawing-geometry.js";

const box4 = (b) => b.map(r1);
const holds = ([x0, y0, x1, y1], [x, y], pad = 0) => x >= x0 - pad && x <= x1 + pad && y >= y0 - pad && y <= y1 + pad;

// A printed symbol: a closed square or circle, or null.
function symbolOf(points) {
  if (points.length < 4) return null;
  const box = boxOf(points), [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0, at = centre(box), r = (w + h) / 4;
  if (w < 6 || w > 45 || Math.abs(w - h) > 2) return null;
  if (points.length <= 6) {
    const corner = ([x, y]) => Math.min(Math.abs(x - x0), Math.abs(x - x1)) <= 0.6 && Math.min(Math.abs(y - y0), Math.abs(y - y1)) <= 0.6;
    const four = new Set(points.map(([x, y]) => (x < at[0] ? 0 : 1) + (y < at[1] ? 0 : 2)));
    return points.every(corner) && four.size === 4 && (points.length > 4 || dist(points[0], points.at(-1)) <= w + 1) ? { shape: "square", box } : null;
  }
  return dist(points[0], points.at(-1)) <= 1.5 && points.every((p) => Math.abs(dist(p, at) - r) <= Math.max(0.8, 0.1 * r)) ? { shape: "circle", box } : null;
}

// block: a figure that is neither a chart nor a flow graph; owned: the labels
// it owns; text: their printed text; paths: the page's vector paths; images:
// its raster images; others: the page's text blocks the figure does not own;
// spaces: its answer spaces.
export function pedigree(block, page, owned, text, paths, excluded, images = [], others = [], spaces = []) {
  const [bx0, by0, bx1, by1] = block.box, frame = [bx0 - 3, by0 - 3, bx1 + 3, by1 + 3], beside = [bx0 - 300, by0 - 60, bx1 + 300, by1 + 300];
  const inside = (b, [x0, y0, x1, y1]) => b[0] >= x0 && b[1] >= y0 && b[2] <= x1 && b[3] <= y1;
  const reasons = new Set(), printed = (b) => String(text.get(b) ?? "").replace(/\s+/g, " ").trim();

  // 1. Symbols, with the last paint each was given, and lines.
  const symbols = [], symbolAt = placesOf(1.2), lines = [], slants = [], halves = [], tiles = [], rects = [];
  for (const path of paths) {
    if (excluded.has(path.seqno) || path.paint === "endPath" || !path.bbox || boxBox(path.bbox, beside) !== 0) continue;
    const fill = path.paint !== "stroke", pale = white(path), found = [];
    for (const points of subpaths(path)) {
      if (points.length < 2) continue;
      const box = boxOf(points), symbol = symbolOf(points);
      if (symbol) { found.push(symbol); continue; }
      // Hatching cut to its symbol by a clip: what shows says which symbol.
      if (!pale && !fill && points.length === 2 && path.visibleBox && Math.min(Math.abs(points[0][0] - points[1][0]), Math.abs(points[0][1] - points[1][1])) > 1 && (path.visibleBox[2] - path.visibleBox[0]) + (path.visibleBox[3] - path.visibleBox[1]) < (path.bbox[2] - path.bbox[0]) + (path.bbox[3] - path.bbox[1]) - 0.5) { tiles.push(path.visibleBox); continue; }
      if (path.visibleBox === null) continue;
      // Half of a symbol painted, corner to corner or side to side.
      if (!pale && fill && Math.min(box[2] - box[0], box[3] - box[1]) > 3) { halves.push({ points, box, paint: (path.color ?? []).map((v) => Math.round(v * 20)).join("/") }); continue; }
      if (pale || !inside(box, frame)) continue;
      if (!fill && points.length === 5 && dist(points[0], points[4]) <= 0.6 && box[2] - box[0] > 8 && box[3] - box[1] > 8 && points.every((p) => Math.min(Math.abs(p[0] - box[0]), Math.abs(p[0] - box[2])) <= 0.6 && Math.min(Math.abs(p[1] - box[1]), Math.abs(p[1] - box[3])) <= 0.6)) { rects.push({ box, points }); continue; }
      const [x0, y0, x1, y1] = box;
      // A rule can be painted as a thin box.
      if (fill && Math.min(x1 - x0, y1 - y0) <= 1.6) lines.push(x1 - x0 > y1 - y0 ? [[x0, (y0 + y1) / 2], [x1, (y0 + y1) / 2]] : [[(x0 + x1) / 2, y0], [(x0 + x1) / 2, y1]]);
      else if (fill || points.length > 8) slants.push([[x0, y0], [x1, y1]]);
      else points.slice(1).forEach((p, i) => {
        const a = points[i];
        if (dist(a, p) >= 1) (Math.min(Math.abs(a[0] - p[0]), Math.abs(a[1] - p[1])) <= 1 ? lines : slants).push([a, p]);
      });
    }
    const foundAt = placesOf(0.8);
    for (const one of found) foundAt.add(centre(one.box), one);
    for (const one of found) {
      // An outline painted as a ring: the same symbol twice in one path.
      const twin = foundAt.near(centre(one.box)).find((other) => other !== one && other.shape === one.shape && dist(centre(other.box), centre(one.box)) <= 0.8 && Math.abs(other.box[2] - other.box[0] - one.box[2] + one.box[0]) <= 5);
      if (twin && twin.box[2] - twin.box[0] > one.box[2] - one.box[0]) continue;
      const known = symbolAt.near(centre(one.box)).find((other) => other.shape === one.shape && dist(centre(other.box), centre(one.box)) <= 1.2 && Math.abs(other.box[2] - other.box[0] - one.box[2] + one.box[0]) <= 2.5);
      const symbol = known ?? { ...one, box: twin?.box ?? one.box, shade: null };
      if (!known) { symbols.push(symbol); symbolAt.add(centre(symbol.box), symbol); }
      if (fill && !twin) symbol.shade = pale ? null : (path.color ?? []).map((v) => Math.round(v * 20)).join("/");
    }
  }
  const people = symbols.filter(({ box }) => inside(box, frame));
  if (people.length < 3) return null;
  // A box drawn round one or a few individuals points them out for the question:
  // it lies over the pedigree and is no line of it.
  const boxes = [];
  for (const { box, points } of rects) {
    const around = people.filter((one) => holds(box, centre(one.box)));
    if (around.length && around.length <= Math.max(1, people.length / 3) && !people.some((one) => around.includes(one) !== (boxBox(one.box, box) === 0))) boxes.push({ box, around });
    else points.slice(1).forEach((p, i) => { if (dist(points[i], p) >= 1) lines.push([points[i], p]); });
  }
  for (const { points, box, paint } of halves) {
    const on = symbols.find((one) => inside(box, [one.box[0] - 1, one.box[1] - 1, one.box[2] + 1, one.box[3] + 1]));
    if (on) { on.half = points; on.shade = "half:" + paint; } else if (inside(box, frame)) slants.push([[box[0], box[1]], [box[2], box[3]]]);
  }
  for (const tile of tiles) {
    const on = symbols.find(({ box }) => holds(box, centre(tile), 0.5) && inside(tile, [box[0] - 1.5, box[1] - 1.5, box[2] + 1.5, box[3] + 1.5]));
    if (on && !on.shade) on.shade = "hatched";
  }
  // Hatching, or one stroke across it, shades an open symbol; a symbol both
  // painted and struck (half shaded) and other slanting lines are not read.
  const hatched = new Map(), symbolsNear = nearby(symbols, ({ box }) => box), peopleNear = nearby(people, ({ box }) => box);
  let stray = 0;
  for (const line of slants) {
    const at = mid(...line), on = symbolsNear([...at, ...at], 2).find(({ box }) => holds(box, at));
    if (on) (on.strokes ??= []).push(line);
    if (on) hatched.set(on, (hatched.get(on) ?? 0) + (dist(...line) >= 0.6 * (on.box[2] - on.box[0]) ? 2 : 1));
    else if (dist(...line) > 3) { reasons.add("unread_line"); stray += 1; }
  }
  for (const [symbol, count] of hatched) if (count >= 2 && !symbol.shade) symbol.shade = "hatched"; else reasons.add("unread_symbol");

  // 2. Lines, cut where a symbol lies over them, joined end to line.
  const wires = lines.flatMap(([a, b]) => {
    const k = Math.abs(a[0] - b[0]) > Math.abs(a[1] - b[1]) ? 0 : 1, [from, to] = a[k] < b[k] ? [a, b] : [b, a];
    let parts = [[from[k], to[k]]];
    for (const { box } of symbolsNear(boxOf([a, b]), 1)) if (from[1 - k] > box[1 - k] + 1 && from[1 - k] < box[3 - k] - 1)
      parts = parts.flatMap(([s, e]) => (e <= box[k] || s >= box[k + 2] ? [[s, e]] : [[s, box[k]], [box[k + 2], e]])).filter(([s, e]) => e - s > 0.8);
    return parts.map(([s, e]) => (k ? [[from[0], s], [from[0], e]] : [[s, from[1]], [e, from[1]]]));
  });
  const root = wires.map((_, i) => i), top = (i) => (root[i] === i ? i : (root[i] = top(root[i])));
  const meets = (p, [a, b]) => segDist(p, a, b) <= 1.5;
  // A couple's line can run on through the children's line to a child below it.
  const reaches = (wire) => wire.some((p) => people.some(({ box }) => Math.abs(p[1] - box[1]) <= 2.5 && Math.abs(p[0] - (box[0] + box[2]) / 2) <= 5));
  const crosses = ([a, b], [c, d]) => {
    const k = Math.abs(a[0] - b[0]) > Math.abs(a[1] - b[1]) ? 0 : 1;
    return reaches(k ? [a, b] : [c, d]) && Math.abs(c[k] - d[k]) < Math.abs(c[1 - k] - d[1 - k]) && c[k] > Math.min(a[k], b[k]) && c[k] < Math.max(a[k], b[k]) && a[1 - k] > Math.min(c[1 - k], d[1 - k]) && a[1 - k] < Math.max(c[1 - k], d[1 - k]);
  };
  const wiresNear = nearby(wires.map((wire, i) => ({ wire, i })), ({ wire }) => boxOf(wire));
  wires.forEach((one, i) => wiresNear(boxOf(one), 1.6).forEach(({ wire: other, i: j }) => { if (j > i && (one.some((p) => meets(p, other)) || other.some((p) => meets(p, one)) || crosses(one, other))) root[top(i)] = top(j); }));
  const nets = new Map();
  wires.forEach((wire, i) => {
    const net = nets.get(top(i)) ?? { wires: [], above: new Set(), below: new Set() };
    nets.set(top(i), net);
    net.wires.push(wire);
    wire.forEach((p) => {
      const at = peopleNear([...p, ...p], 2.6).find(({ box }) => pointBox(p, box) <= 2.5);
      if (at) {
        const [x, y] = centre(at.box), r = (at.box[2] - at.box[0]) / 2;
        net[y - p[1] > 0.6 * r && Math.abs(x - p[0]) < 0.7 * r ? "above" : "below"].add(at);
        at.joined = true;
      } else if (!wiresNear([...p, ...p], 1.6).some(({ wire: other, i: j }) => j !== i && meets(p, other))) net.loose = true;
    });
  });
  const joined = people.filter((symbol) => symbol.joined), size = Math.max(...joined.map(({ box }) => box[2] - box[0]), 0);
  const unions = [...nets.values()].filter(({ above, below }) => above.size + below.size > 1);
  if (joined.length < 3 || !unions.some(({ above, below }) => below.size === 2 && above.size) || joined.some(({ box }) => box[2] - box[0] < 0.7 * size)) return null;

  // 3. The key: symbols no line reaches, each with words to its right, in the
  // figure or beside it.
  const words = [...owned.map((b) => ({ b, own: true })), ...others.map((b) => ({ b, own: false }))]
    .filter(({ b }, i, all) => b.kind !== "response_space" && b.box && printed(b) && all.findIndex((other) => other.b === b) === i);
  const key = [], used = new Set(), links = [];
  const loose = symbols.filter((symbol) => !symbol.joined && !joined.some(({ box }) => boxBox(box, symbol.box) === 0))
    .sort((p, q) => boxBox(p.box, block.box) - boxBox(q.box, block.box));
  for (const symbol of loose) {
    const [, y0, x1, y1] = symbol.box, row = (y0 + y1) / 2;
    const right = words.filter(({ b }) => b.box[0] >= x1 - 1 && b.box[0] <= x1 + 45 && b.box[1] <= y1 + 1 && b.box[3] >= y0 - 1 && /\p{L}{3}/u.test(printed(b)) && printed(b).length <= 60);
    const left = Math.min(...right.map(({ b }) => b.box[0]));
    // Lines nearer another symbol of the key are that one's.
    const mine = right.filter(({ b }) => b.box[0] <= left + 4 && !loose.some((other) => other !== symbol && Math.abs(other.box[0] - symbol.box[0]) <= 25 && Math.abs((other.box[1] + other.box[3]) / 2 - centre(b.box)[1]) < Math.abs(row - centre(b.box)[1])))
      .sort((p, q) => p.b.box[1] - q.b.box[1]);
    if (!mine.length) { if (inside(symbol.box, frame)) reasons.add("loose_symbol"); continue; }
    const entry = { symbol, shape: symbol.shape, shade: symbol.shade, box: symbol.box, meaning: mine.map(({ b }) => printed(b)).join(" ").replace(/^[=:–-]\s*/, ""), mine, own: inside(symbol.box, frame) };
    // The page can print another family's key further off.
    if (key.some((other) => other.shape === entry.shape && other.shade === entry.shade)) { if (entry.own) reasons.add("unlinked_label"); continue; }
    key.push(entry);
    for (const item of mine) used.add(item.b);
  }
  // A frame round the key belongs to it.
  const frames = (net) => { const box = boxOf(net.wires.flat()); return !net.above.size && !net.below.size && key.some((entry) => inside(entry.box, box)); };
  // Children without parents are brothers and sisters whose parents are not
  // drawn; their line can start with a stub.
  for (const net of nets.values()) if (!frames(net) && ((net.loose && net.below.size) || net.above.size + net.below.size < 2 || net.below.size > 2)) { reasons.add("unread_line"); stray += 1; }
  // Boxes joined by arrows are another kind of diagram.
  if (!key.length && stray > 2) return null;
  // One way of shading only, unless the key tells two apart.
  const shades = new Set(joined.map(({ shade }) => shade).filter(Boolean));
  if (shades.size > 1 && ![...shades].every((shade) => key.some((entry) => entry.shade === shade))) reasons.add("unread_symbol");

  // 4. Generations are the printed rows; order, then names.
  const rows = [];
  for (const one of [...joined].sort((p, q) => p.box[1] - q.box[1])) {
    const y = centre(one.box)[1], row = rows.at(-1);
    if (row && y - row.y <= 0.6 * size) row.all.push(one); else rows.push({ y, all: [one] });
  }
  const order = rows.flatMap(({ all }, i) => all.sort((p, q) => p.box[0] - q.box[0]).map((one) => Object.assign(one, { generation: i + 1 })));
  order.forEach((one, i) => { one.key = "person:" + (i + 1); });
  const [fx0, fy0, fx1, fy1] = boxOf(order.flatMap(({ box: [a, b, c, d] }) => [[a, b], [c, d]]));
  const near = [fx0 - 12, fy0 - 14, fx1 + 12, fy1 + 16];
  for (const { b, own } of words) {
    if (used.has(b)) continue;
    const at = centre(b.box), said = printed(b);
    if (/^key:?$/i.test(said)) { if (own || (!b.owner && key.some((entry) => entry.own))) links.push({ role: "label", key: "key", block: b }); continue; }
    if (!own && (b.owner || !inside(b.box, near))) continue;
    const row = rows.findIndex(({ y }) => Math.abs(at[1] - y) <= 0.8 * size);
    if (own && /generation|^[IVX]+$|^1( \d)+$/i.test(said) && (row < 0 || b.box[2] <= Math.min(...rows[row].all.map(({ box }) => box[0])) || b.box[0] >= Math.max(...rows[row].all.map(({ box }) => box[2])))) {
      links.push({ role: "generation", key: row < 0 ? "" : "generation:" + (row + 1), block: b });
      // The numbers of all rows can be one block.
      if (row < 0 && !/^generations?$/i.test(said) && said.split(" ").length !== rows.length) reasons.add("unlinked_label");
      continue;
    }
    const framed = own && boxes.findIndex(({ box }) => boxBox(box, b.box) <= 3 && !order.some((one) => boxBox(one.box, b.box) <= 3));
    if (own && framed >= 0) { links.push({ role: "label", key: "box:" + (framed + 1), block: b }); continue; }
    const within = order.find(({ box }) => holds(box, at));
    const [first, second] = order.map((one) => ({ one, d: boxBox(one.box, b.box), c: dist(centre(one.box), at) })).sort((p, q) => p.d - q.d || p.c - q.c);
    const one = within ?? (said.length <= 30 && first.d <= 16 && (!second || second.d - first.d >= 2) ? first.one : null);
    if (one) links.push({ role: "label", key: one.key, block: b });
    else if (own) { links.push({ role: "label", key: "", block: b }); reasons.add("unlinked_label"); }
  }
  for (const b of new Set([...owned.filter(({ kind }) => kind === "response_space"), ...spaces.filter((space) => inside(space.box, near))])) {
    const [first] = order.map((one) => ({ one, d: boxBox(one.box, b.box) })).sort((p, q) => p.d - q.d);
    if (first.d <= 14) links.push({ role: "response", key: first.one.key, block: b }); else reasons.add("unlinked_label");
  }
  // The key's words are the figure's, also where they stand past its edge.
  key.filter(({ own }) => own).forEach((entry) => { entry.key = "key:" + (key.indexOf(entry) + 1); for (const { b, own } of entry.mine) if (own || !b.owner) links.push({ role: "key", key: entry.key, block: b }); });
  if (images.some((image) => image.bbox && boxBox(image.bbox, block.box) === 0)) reasons.add("picture");

  const place = (set) => [...set].map((one) => one.key).sort((p, q) => p.slice(7) - q.slice(7));
  const families = unions.map((net) => ({ parents: place(net.below), children: place(net.above), wires: net.wires }))
    .sort((p, q) => Math.min(...[...p.parents, ...p.children].map((k) => k.slice(7))) - Math.min(...[...q.parents, ...q.children].map((k) => k.slice(7))));
  const meaning = (one) => key.find((entry) => entry.shape === one.shape && Boolean(entry.shade) === Boolean(one.shade) && (shades.size < 2 || entry.shade === one.shade))?.meaning;
  // A key that says less than the drawing leaves a symbol unexplained.
  if (key.length && order.some((one) => !meaning(one))) reasons.add("unread_key");
  const strokes = (symbol) => symbol.strokes.map((l) => l.map((p) => p.map(r1))).filter((l, i, all) => all.findIndex((other) => String(other) === String(l)) === i);
  const value = {
    individuals: order.map((one) => ({ key: one.key, shape: one.shape, shaded: Boolean(one.shade), ...(one.half ? { half: true } : {}), generation: one.generation, ...(meaning(one) ? { meaning: meaning(one) } : {}) })),
    unions: families.map(({ parents, children }, i) => ({ key: "union:" + (i + 1), parents, children })),
    ...(key.length ? { key: key.map(({ symbol, shape, shade, meaning: said }, i) => ({ key: "key:" + (i + 1), shape, shaded: Boolean(shade), ...(symbol.half ? { half: true } : {}), meaning: said })) } : {}),
    ...(boxes.length ? { boxes: boxes.map(({ around }, i) => ({ key: "box:" + (i + 1), around: place(around) })) } : {}),
    ...(reasons.size ? { unrepresented: [{ key: "pedigree", reasons: [...reasons] }] } : {}),
    layout: {
      page,
      box: box4(block.box),
      individuals: Object.fromEntries(order.map((one) => [one.key, box4(one.box)])),
      ...(order.some((one) => one.shade === "hatched" && one.strokes) ? { strokes: Object.fromEntries(order.filter((one) => one.shade === "hatched" && one.strokes).map((one) => [one.key, strokes(one)])) } : {}),
      ...(symbols.some(({ half }) => half) ? { halves: Object.fromEntries([...order.map((one) => [one.key, one]), ...key.filter(({ own }) => own).map((entry) => [entry.key, entry.symbol])].filter(([, one]) => one.half).map(([id, one]) => [id, one.half.map((p) => p.map(r1))])) } : {}),
      ...(boxes.length ? { boxes: Object.fromEntries(boxes.map(({ box }, i) => ["box:" + (i + 1), box4(box)])) } : {}),
      unions: Object.fromEntries(families.map(({ wires: all }, i) => ["union:" + (i + 1), all.map(([a, b]) => [a.map(r1), b.map(r1)])])),
      ...([...nets.values()].some(frames) ? { frames: [...nets.values()].filter(frames).flatMap((net) => net.wires.map((l) => l.map((p) => p.map(r1)))) } : {}),
      ...(key.some(({ own }) => own) ? { key: Object.fromEntries(key.flatMap((entry) => (entry.own ? [[entry.key, box4(entry.box)]] : []))) } : {}),
      ...(key.some(({ own, shade, symbol }) => own && shade === "hatched" && symbol.strokes) ? { key_strokes: Object.fromEntries(key.flatMap((entry) => (entry.own && entry.shade === "hatched" && entry.symbol.strokes ? [[entry.key, strokes(entry.symbol)]] : []))) } : {}),
    },
  };
  return { value, links, completeness: reasons.size ? "partial" : "complete" };
}
