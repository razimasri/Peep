// Native probability trees (schema/native-formats.md §5 "Probability trees"):
// the outcomes, branches and stages of a tree diagram, with the probability or
// blank on each branch. Learned from 0580 and 0607 papers (D12), which draw a
// tree from left to right as separate forks with the outcomes between them.
// written-artwork.js uses probabilityTrees() to keep those forks as one figure.
// Pure: geometry in, a "tree" value out, or null when the figure is not a tree.
// What cannot be explained is listed under `unrepresented`, never guessed.
import { subpaths, white } from "./chart-series.js";
import { boxBox, boxOf, centre, dist, point, r1, segDist } from "./circuit.js";

// 1. Forks: two to five sloping or level strokes from one point (or nearly:
// each may start by its own half of a printed gap) to ends on one upright line.
function forks(paths, excluded) {
  const strokes = [];
  for (const path of paths) {
    if (excluded.has(path.seqno) || path.paint !== "stroke" || !path.bbox || path.dash?.length || white(path)) continue;
    for (const points of subpaths(path)) if (!points.curved && points.length <= 6) points.forEach((p, i) => {
      if (!i || Math.abs(p[0] - points[i - 1][0]) < 35) return;
      const [a, b] = p[0] < points[i - 1][0] ? [p, points[i - 1]] : [points[i - 1], p];
      if (!strokes.some((s) => dist(s.a, a) <= 1 && dist(s.b, b) <= 1)) strokes.push({ a, b, path });
    });
  }
  const found = [];
  for (const stroke of strokes) {
    const fork = found.find((f) => Math.abs(f[0].a[0] - stroke.a[0]) <= 2 && Math.abs(f[0].a[1] - stroke.a[1]) <= 9 && Math.abs(f[0].b[0] - stroke.b[0]) <= 8);
    fork ? fork.push(stroke) : found.push([stroke]);
  }
  return found.filter((f) => f.length >= 2 && f.length <= 5).map((branches) => {
    branches.sort((p, q) => p.b[1] - q.b[1]);
    const root = [branches[0].a[0], branches.reduce((sum, { a }) => sum + a[1], 0) / branches.length];
    return { branches, root, end: branches[0].b[0], top: branches[0].b[1], bottom: branches.at(-1).b[1] };
  }).filter(({ branches, root, top, bottom }) => top < root[1] - 4 && bottom > root[1] + 4 && branches.every(({ b }, i) => !i || b[1] - branches[i - 1].b[1] >= 12));
}

// Forks that start beside another's ends, with room for the outcome between:
// each tree as its forks in stages, or none. A lone fork is not a tree.
export function probabilityTrees(paths, excluded = new Set()) {
  const found = forks(paths, excluded).sort((p, q) => p.root[0] - q.root[0] || p.root[1] - q.root[1]);
  for (const fork of found) {
    const [near] = found.filter((other) => other !== fork && other.end + 8 <= fork.root[0] && fork.root[0] - other.end <= 130)
      .flatMap((other) => other.branches.map((branch) => ({ other, branch, off: Math.abs(branch.b[1] - fork.root[1]), along: fork.root[0] - other.end })))
      .filter(({ off, branch }) => off <= 16 && !branch.next).sort((p, q) => p.along - q.along || p.off - q.off);
    if (near) { near.branch.next = fork; fork.stage = near.other.stage + 1; fork.from = near.branch; }
    else fork.stage = 1;
  }
  return found.filter((fork) => fork.stage === 1 && fork.branches.some(({ next }) => next)).map((root) => {
    const all = [root];
    for (const fork of all) all.push(...fork.branches.flatMap(({ next }) => (next ? [next] : [])));
    return { forks: all, box: boxOf(all.flatMap(({ branches }) => branches.flatMap(({ a, b }) => [a, b]))) };
  });
}

// The whole figure of a tree: its forks, the outcomes past its last ends, the
// blanks under its last branches and the stage headings over it.
// texts: { box, text } of the page's loose text; spaces: its answer spaces.
export function treeArea({ forks: all, box }, texts, spaces = []) {
  let [x0, y0, x1, y1] = box;
  const strokes = all.flatMap(({ branches }) => branches), ends = strokes.map(({ b }) => b);
  const near = spaces.map((space) => space.box).filter((b) => {
    const c = centre(b);
    return b[2] - b[0] <= 60 && strokes.some(({ a, b: end }) => c[0] > a[0] && c[0] < end[0] && segDist(c, a, end) <= 45);
  });
  for (const { box: b, text } of texts) {
    if (text.length <= 40 && !/[.?:]$/.test(text) && ends.some((p) => b[0] >= p[0] - 4 && b[0] <= p[0] + 24 && Math.abs(centre(b)[1] - p[1]) <= 16)) near.push(b);
  }
  [x0, y0, x1, y1] = boxOf([[x0, y0], [x1, y1], ...near.flatMap((b) => [[b[0], b[1]], [b[2], b[3]]])]);
  const over = texts.filter(({ box: b }) => b[3] <= y0 + 4 && b[2] > x0 && b[0] < x1).sort((p, q) => q.box[3] - p.box[3]);
  for (const { box: b, text } of over) {
    // Prose or a wide gap ends the headings.
    if (text.length > 40 || /[.?:\])]$/.test(text) || y0 - b[3] > 60 || b[0] < x0 - 20) break;
    [x0, y0, x1, y1] = [Math.min(x0, b[0]), Math.min(y0, b[1]), Math.max(x1, b[2]), y1];
  }
  return [x0, y0, x1, y1];
}

// block: a figure that is neither a chart nor a flow graph; owned: the labels
// it owns; text: their printed text; paths: the page's vector paths; images:
// its raster images; others: the page's text blocks the figure does not own;
// spaces: its answer spaces.
export function tree(block, page, owned, text, paths, excluded, images = [], others = [], spaces = []) {
  const [bx0, by0, bx1, by1] = block.box, around = [bx0 - 3, by0 - 3, bx1 + 3, by1 + 3];
  const within = (b) => b && b[0] >= around[0] && b[1] >= around[1] && b[2] <= around[2] && b[3] <= around[3];
  const ink = paths.filter((path) => !excluded.has(path.seqno) && path.paint !== "endPath" && within(path.bbox) && !white(path));
  const [found, more] = probabilityTrees(ink);
  if (!found || more) return null;
  const reasons = new Set(), links = [], printed = (b) => String(text.get(b) ?? "").trim();

  // 2. Nodes: the start, then every branch's end, stage by stage from the top.
  const stages = Math.max(...found.forks.map(({ stage }) => stage)), nodes = [{ key: "node:1", at: found.forks[0].root, stage: 0 }], branches = [];
  const ordered = [...found.forks].sort((p, q) => p.stage - q.stage || p.root[1] - q.root[1]);
  for (const fork of ordered) for (const branch of fork.branches) {
    const node = { key: "node:" + (nodes.length + 1), at: branch.b, stage: fork.stage };
    nodes.push(node);
    branch.node = node;
    branches.push({ key: "branch:" + (branches.length + 1), from: fork.from?.node.key ?? "node:1", to: node.key, a: branch.a, b: branch.b, stage: fork.stage });
  }
  // 3. Text: headings over the tree name a stage, text at a branch's end its
  // outcome, and what stands on a branch its probability; two equally near
  // leave it unread.
  const texts = [...owned, ...others.filter((b) => b.kind !== "response_space" && !b.owner && within(b.box))].filter((b) => b.box && printed(b));
  const named = new Set();
  const nearest = (b) => {
    const c = centre(b), near = branches.filter(({ a, b: end }) => c[0] >= a[0] - 4 && c[0] <= end[0] + 4)
      .map((branch) => ({ branch, d: segDist(c, branch.a, branch.b) })).filter(({ d }) => d <= 45).sort((p, q) => p.d - q.d);
    return near.length && !(near[1] && near[1].d - near[0].d < 1.5) ? near[0].branch : null;
  };
  const ending = (b) => {
    const [near] = nodes.slice(1).filter(({ at }) => b[0] >= at[0] - 6 && b[0] <= at[0] + 24)
      .map((node) => ({ node, d: Math.abs(centre(b)[1] - node.at[1]) })).filter(({ d }) => d <= 18).sort((p, q) => p.d - q.d);
    return near?.node ?? null;
  };
  for (const b of texts) {
    const node = ending(b.box), heading = !node && b.box[3] <= found.box[1] + 3, branch = node || heading ? null : nearest(b.box);
    if (node) { named.add(node); links.push({ role: "outcome", key: node.key, block: b }); }
    else if (branch) links.push({ role: "probability", key: branch.key, block: b });
    else if (heading) {
      const c = centre(b.box)[0], [stage] = Array.from({ length: stages }, (_, i) => i + 1).map((stage) => {
        const { a, b: end } = branches.find((item) => item.stage === stage);
        return { stage, d: Math.max(a[0] - c, 0, c - end[0] - 50) + Math.abs(c - (a[0] + end[0]) / 2) / 100 };
      }).sort((p, q) => p.d - q.d);
      links.push({ role: "label", key: "stage:" + stage.stage, block: b });
    } else {
      reasons.add("unlinked_label");
      links.push({ role: "label", key: "", block: b });
    }
  }
  const blanks = {}, places = {};
  for (const { role, key, block: b } of links) if (role === "outcome") (places[key] ??= []).push(b.box);
  for (const b of spaces) if (within(b.box)) {
    const node = ending(b.box), branch = node ? null : nearest(b.box), key = (node ?? branch)?.key;
    if (!key) { reasons.add("unlinked_label"); continue; }
    if (node) { named.add(node); (places[key] ??= []).push(b.box); }
    links.push({ role: "response", key, block: b });
    (blanks[key] ??= []).push(b.box.map(r1));
  }
  if (nodes.slice(1).some((node) => !named.has(node))) reasons.add("unnamed_outcome");
  // Beside branches with a probability or a blank, a bare one was not read.
  const valued = new Set(links.map(({ key }) => key));
  if (new Set(branches.map(({ key }) => valued.has(key))).size > 1) reasons.add("bare_branch");
  // A fraction's bar inside its own text is no mark of the tree's.
  const lines = new Set(ordered.flatMap((fork) => fork.branches.map(({ path }) => path)));
  const bars = ink.filter((path) => !lines.has(path));
  if (bars.some(({ bbox }) => !texts.some((b) => boxBox(bbox, b.box) === 0 && bbox[2] - bbox[0] <= b.box[2] - b.box[0] + 3 && bbox[3] - bbox[1] <= 2))) reasons.add("unread_mark");
  if (images.some((image) => image.bbox && boxBox(image.bbox, block.box) === 0)) reasons.add("picture");

  const value = {
    nodes: nodes.map(({ key, stage }) => ({ key, stage })),
    branches: branches.map(({ key, from, to }) => ({ key, from, to })),
    ...(reasons.size ? { unrepresented: [{ key: "tree", reasons: [...reasons] }] } : {}),
    layout: {
      page,
      box: block.box.map(r1),
      branches: Object.fromEntries(branches.map(({ key, a, b }) => [key, [point(a), point(b)]])),
      outcomes: Object.fromEntries(Object.entries(places).map(([key, boxes]) => [key, boxOf(boxes.flatMap(([x0, y0, x1, y1]) => [[x0, y0], [x1, y1]])).map(r1)])),
      ...(Object.keys(blanks).length ? { spaces: blanks } : {}),
    },
  };
  return { value, links, completeness: reasons.size ? "partial" : "complete" };
}
