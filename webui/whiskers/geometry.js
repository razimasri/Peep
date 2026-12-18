// Shared geometry and scale-note ownership ported from layout_common.py, 1ba451e.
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
// so two blocks on one line cannot fall either side of a fixed band.
export function readingOrder(blocks, tolerance = 3) {
  const rows = [];
  for (const block of [...blocks].sort(
    (a, b) => centre(a.box)[1] - centre(b.box)[1],
  )) {
    const row = rows.at(-1);
    if (row && centre(block.box)[1] - centre(row[0].box)[1] < tolerance)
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
