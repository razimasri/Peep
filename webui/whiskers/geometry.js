// Shared geometry and scale-note ownership ported from layout_common.py, 1ba451e.
import { nearby } from "./near.js";
export function union(boxes) {
  const result = [Infinity, Infinity, -Infinity, -Infinity];
  for (const box of boxes) {
    result[0] = Math.min(result[0], box[0]);
    result[1] = Math.min(result[1], box[1]);
    result[2] = Math.max(result[2], box[2]);
    result[3] = Math.max(result[3], box[3]);
  }
  if (!Number.isFinite(result[0]))
    throw new Error("Cannot union empty geometry.");
  return result;
}
export const centre = (box) => [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
export function within(outer, inner, padding = 0) {
  const [x, y] = centre(inner);
  return (
    outer[0] - padding <= x &&
    x <= outer[2] + padding &&
    outer[1] - padding <= y &&
    y <= outer[3] + padding
  );
}
// A test for horizontal rules that belong to a ruled grid such as a table or
// a graph's grid: both ends meet another rule (one crossing or ending at that
// end, or one continuing in line from it), or a perpendicular rule meets it
// between its ends, within `tolerance` pt. A grid rule is never a fraction
// bar; a printed bar stands clear of other rules. `boxes` are the page's drawn
// boxes; only thin straight ones (at most 2 pt across, at least 4 pt long)
// count as rules.
export function gridRuleTest(boxes, tolerance = 1, junctions = false) {
  const thin = boxes.filter(
    (b) => Math.min(b[2] - b[0], b[3] - b[1]) <= 2 && Math.max(b[2] - b[0], b[3] - b[1]) >= 4,
  );
  const vertical = thin.filter((b) => b[3] - b[1] > b[2] - b[0]),
    horizontal = thin.filter((b) => b[2] - b[0] >= b[3] - b[1]);
  const uprightNear = nearby(vertical, (b) => b), levelNear = nearby(horizontal, (b) => b);
  return (box) => {
    const y = (box[1] + box[3]) / 2, row = [box[0], y, box[2], y], level = levelNear(row, 2 * tolerance + 0.1);
    const upright = uprightNear(row, tolerance + 0.1).filter((v) => v[1] - tolerance <= y && y <= v[3] + tolerance),
      x = (v) => (v[0] + v[2]) / 2;
    const meets = (end, side) =>
      upright.some((v) => Math.abs(x(v) - end) <= tolerance) ||
      level.some(
        (h) =>
          Math.abs((h[1] + h[3]) / 2 - y) <= tolerance &&
          Math.abs((side ? h[0] : h[2]) - end) <= tolerance,
      );
    // With `junctions` (the written readers), a rule that ends on an upright
    // rule and runs on past it in another segment is a frame's (an
    // open-sided stem-and-leaf frame), whatever its other end meets.
    // (Each segment may stop short of the upright, on its own side of it.)
    const crosses = (end, side) => junctions &&
      upright.some((v) => Math.abs(x(v) - end) <= tolerance &&
        level.some((h) => Math.abs((h[1] + h[3]) / 2 - y) <= tolerance &&
          Math.min(Math.abs((side ? h[0] : h[2]) - end), Math.abs((side ? h[0] : h[2]) - x(v))) <= tolerance));
    return (meets(box[0], 0) && meets(box[2], 1)) || crosses(box[0], 0) || crosses(box[2], 1) ||
      upright.some((v) => box[0] + tolerance < x(v) && x(v) < box[2] - tolerance);
  };
}
export function transformPoint([x, y], [a, b, c, d, e, f]) {
  return [a * x + c * y + e, b * x + d * y + f];
}
export function transformBox(box, matrix) {
  const points = [
    [box[0], box[1]],
    [box[2], box[1]],
    [box[2], box[3]],
    [box[0], box[3]],
  ];
  return union(
    points.map((p) => {
      const [x, y] = transformPoint(p, matrix);
      return [x, y, x, y];
    }),
  );
}
// Rows top to bottom, each left to right. Rows gather around their first block,
// so two blocks on one line cannot fall either side of a fixed band. Displayed
// formulas side by side, one as tall as the other or taller (A = a matrix of two
// rows, C = one of one row), are one row whatever their middles.
const beside = (row, block) => block.kind === "equation" && row.every(({ kind, box }) => kind === "equation" &&
  (box[2] <= block.box[0] || box[0] >= block.box[2]) &&
  ((box[1] >= block.box[1] - 1 && box[3] <= block.box[3] + 1) || (block.box[1] >= box[1] - 1 && block.box[3] <= box[3] + 1)));
export function readingOrder(blocks, tolerance = 3) {
  const rows = [];
  for (const block of [...blocks].sort(
    (a, b) => centre(a.box)[1] - centre(b.box)[1],
  )) {
    const row = rows.at(-1);
    if (row && (centre(block.box)[1] - centre(row[0].box)[1] < tolerance || beside(row, block)))
      row.push(block);
    else rows.push([block]);
  }
  return rows.flatMap((row) => row.sort((a, b) => a.box[0] - b.box[0]));
}
// Scanner registration marks: small painted shapes wholly inside the page's
// corner zones, present in at least three corners. Returns the matching paths.
export function registrationMarks(paths, width, height) {
  const corners = new Map();
  for (const path of paths) {
    const box = path.bbox;
    if (path.paint === "endPath" || !box) continue;
    const left = box[2] <= width * 0.1,
      right = box[0] >= width * 0.9,
      top = box[3] <= height * 0.1,
      bottom = box[1] >= height * 0.9;
    if (!(left || right) || !(top || bottom)) continue;
    const corner = (left ? "left" : "right") + (top ? "top" : "bottom");
    if (!corners.has(corner)) corners.set(corner, []);
    corners.get(corner).push(path);
  }
  return new Set(corners.size >= 3 ? [...corners.values()].flat() : []);
}
// The rule of the "For Examiner's Use" column and white grounds behind the
// whole page: the page's own ink, never a drawing's.
export function pageGrounds(paths) {
  const white = (color) => Array.isArray(color) && color.every((v) => v === (color.length === 4 ? 0 : 1));
  return paths.filter(({ paint, color, bbox: box }) => paint !== "endPath" && box && box[3] - box[1] >= 600 &&
    (box[2] - box[0] <= 2 ? box[0] >= 500 : paint === "fill" && box[2] - box[0] >= 400 && white(color)));
}
export function linkScaleNotes(blocks, text) {
  const notes = blocks.filter(
    (b) =>
      b.kind === "text" &&
      /^NOT\s+TO(?:\s+SCALE)?$|^SCALE$/i.test((text.get(b) ?? "").trim()),
  );
  const figures = blocks.filter((b) =>
    ["figure", "graph", "matching"].includes(b.kind),
  );
  for (const note of notes) {
    const value = text.get(note).toUpperCase().trim().replace(/\s+/g, " ");
    if (value === "SCALE") continue;
    const group = [note],
      height = note.box[3] - note.box[1];
    if (height <= 0) continue;
    if (value === "NOT TO") {
      const matches = notes.filter(
        (b) =>
          b.choice === note.choice &&
          text.get(b).trim().replace(/\s+/g, " ").toUpperCase() === "SCALE" &&
          Math.abs(b.box[0] - note.box[0]) <= height * 0.3 &&
          centre(b.box)[1] > centre(note.box)[1] &&
          centre(b.box)[1] - centre(note.box)[1] <= height * 1.5,
      );
      if (matches.length !== 1) continue;
      group.push(matches[0]);
    }
    const box = union(group.map((b) => b.box));
    const candidates = [];
    for (const figure of figures) {
      if (figure.choice !== note.choice) continue;
      const a = figure.box;
      const dx = Math.max(a[0] - box[2], box[0] - a[2], 0);
      const dy = Math.max(a[1] - box[3], box[1] - a[3], 0);
      if (dx <= 6 * height && dy <= height)
        candidates.push([dx * dx + dy * dy, figure]);
    }
    candidates.sort((a, b) => a[0] - b[0]);
    if (
      !candidates.length ||
      (candidates.length > 1 &&
        candidates[1][0] - candidates[0][0] <= height * height)
    )
      continue;
    const figure = candidates[0][1];
    if (group.every((b) => b.owner == null || b.owner === figure)) {
      for (const b of group) b.owner = figure;
    }
  }
}

// The page's paths less a watermark: faint fills of one see-through ink (at
// most a fifth of full strength), twenty or more, that together run nearly the
// whole width and height of the page or past them, or are too faint (a twentieth)
// to be meant as anything else. Fills that cannot be seen at all go too. It is
// told by all that was drawn: the copies cut off at the edges show how far it runs.
export function withoutWatermark({ paths, unseen = [] }, drawn, width, height) {
  const inks = new Map();
  for (const path of drawn) {
    if (!path.bbox || !["fill", "eoFill"].includes(path.paint) || !((path.fillAlpha ?? 1) <= 0.2)) continue;
    const ink = `${path.colorSpace} ${path.color} ${path.fillAlpha}`;
    if (!inks.has(ink)) inks.set(ink, []);
    inks.get(ink).push(path);
  }
  const gone = new Set();
  for (const group of inks.values()) {
    const [x0, y0, x1, y1] = union(group.map((path) => path.bbox));
    if (group[0].fillAlpha === 0 || (group.length >= 20 && group[0].fillAlpha <= 0.05) || (group.length >= 20 && x1 - x0 >= 0.8 * width && y1 - y0 >= 0.8 * height)) group.forEach((path) => gone.add(path));
  }
  const kept = (list) => (list.some((path) => gone.has(path)) ? list.filter((path) => !gone.has(path)) : list);
  return { paths: kept(paths), unseen: kept(unseen) };
}
