// Stem-and-leaf diagrams (schema/native-formats.md §5 "stem_leaf"): the ruled
// rows with their stems and leaves as printed, or rows left to fill, and the
// key. Learned from 0580 and 0607 papers of 2024 and 2025 (D12).
// Pure: page paths and blocks in, a "stem_leaf" value out, or null when the
// figure is not level rules crossed by one upright line in a question that
// speaks of such a diagram. Nothing is judged: leaves out of order stay so.
import { spendComparisons, subpaths, white, axisOf, boxBox, centre, plain, r1 } from "./drawing-geometry.js";

const ABOUT = /\bstem[\s-]?(?:and|&)[\s-]?leaf\b/i, KEY = /^key\b/i, BAR = /[|∣│]/;

export function stemLeaf(block, page, owned, text, paths, excluded, images = [], others = []) {
  const printed = (b) => String(text.get(b) ?? "").replace(/\s+/g, " ").trim(), frame = [block.box[0] - 3, block.box[1] - 3, block.box[2] + 3, block.box[3] + 3];
  const labels = owned.filter((b) => b.kind !== "response_space" && b.box && printed(b));
  if (![...labels, ...others].some((b) => ABOUT.test(printed(b)))) return null;
  if (images.some((image) => { const box = "visibleBox" in image ? image.visibleBox : image.bbox; return box && boxBox(box, block.box) === 0; })) return null;

  // 1. The rules: level strokes gathered by height, and one upright between them.
  const level = [], upright = [];
  let width = 0;
  for (const path of paths) {
    if (excluded.has(path.seqno) || path.paint === "endPath" || !path.bbox || boxBox(path.bbox, frame) !== 0 || white(path)) continue;
    if (path.paint !== "stroke") return null;
    for (const points of subpaths(path)) for (let i = 1, shape = plain(points); i < shape.length; i++) {
      const [a, b] = [shape[i - 1], shape[i]], axis = points.curved ? null : axisOf(a, b);
      if (axis === null) return null;
      const list = axis ? upright : level, at = axis ? a[0] : a[1], k = axis ? 1 : 0, [lo, hi] = [a[k], b[k]].sort((p, q) => p - q);
      spendComparisons(list.length, "rule_search");
      const line = list.find((one) => Math.abs(one.at - at) <= 1);
      if (line) { line.lo = Math.min(line.lo, lo); line.hi = Math.max(line.hi, hi); } else list.push({ at, lo, hi });
      width = Math.max(width, path.lineWidth ?? 0);
    }
  }
  level.sort((a, b) => a.at - b.at);
  const [first] = level, last = level.at(-1), [rule] = upright;
  if (upright.length !== 1 || level.length < 3 || level.some(({ lo, hi }) => Math.abs(lo - first.lo) > 2 || Math.abs(hi - first.hi) > 2)) return null;
  if (rule.at - first.lo < 5 || first.hi - rule.at < 2 * (rule.at - first.lo) || rule.lo > first.at + 2 || rule.hi < last.at - 2) return null;

  // 2. What each row holds: its stem left of the upright, its leaves right of it.
  const links = [], reasons = new Set(), claims = [];
  const rows = level.slice(1).map((line, i) => ({ key: "row:" + (i + 1), from: level[i].at, to: line.at, stem: [], leaves: [] }));
  for (const b of labels) {
    const [x, y] = centre(b.box), row = rows.find((one) => one.from < y && y < one.to);
    if (!row || (b.lines?.length ?? 1) > 1 || (b.box[0] < rule.at && rule.at < b.box[2])) { if (!KEY.test(printed(b))) { reasons.add("unlinked_label"); links.push({ role: "label", key: "", block: b }); } continue; }
    const side = x < rule.at ? "stem" : "leaves";
    row[side].push(b);
    links.push({ role: side === "stem" ? "stem" : "leaves", key: row.key, block: b });
  }
  if (rows.some((row) => row.stem.length !== 1)) reasons.add("unread_stem");
  const words = (list) => [...list].sort((a, b) => a.box[0] - b.box[0]).map(printed).join(" ");

  // 3. The key printed beside or under it is the diagram's own (D13), unless it is left to complete.
  // It can be set as two texts on one line ("Key : 3", "| 0 represents 30").
  const texts = [...labels, ...others.filter((b) => !b.owner && b.box)], follows = (a, b) => a !== b && Math.abs(centre(a.box)[1] - centre(b.box)[1]) <= 3 && b.box[0] >= a.box[2] - 1 && b.box[0] - a.box[2] <= 12;
  const near = texts.filter((b) => KEY.test(printed(b)) && boxBox(b.box, block.box) <= 45).map((b) => (BAR.test(printed(b)) ? [b] : [b, ...texts.filter((o) => follows(b, o) && /^[|∣│]/.test(printed(o)))]))
    .filter((list) => { const words = list.map(printed).join(" "); return BAR.test(words) && !/\.{4}|…/.test(words) && words.length <= 90; });
  const key = near.length === 1 ? near[0] : null;
  for (const b of key ?? []) {
    links.push({ role: "key", key: "key", block: b });
    if (!labels.includes(b)) claims.push(b);
  }
  const value = {
    rows: rows.map((row) => ({ key: row.key, stem: words(row.stem), leaves: words(row.leaves).split(" ").filter(Boolean) })),
    ...(rows.some((row) => row.leaves.length) ? {} : { empty: true }),
    ...(key ? { key: key.map(printed).join(" ").replace(/^key\s*:?\s*/i, "") } : {}),
    ...(reasons.size ? { unrepresented: [{ key: "stem_leaf", reasons: [...reasons] }] } : {}),
    layout: { page, box: block.box.map(r1), rules: level.map(({ at }) => r1(at)), across: [r1(first.lo), r1(first.hi)], upright: r1(rule.at), width: r1(width) },
  };
  return { value, links, claims, completeness: reasons.size ? "partial" : "complete" };
}
