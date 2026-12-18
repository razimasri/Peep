// Artwork slots and option geometry ported from mcq_layout.py at 1ba451e.
import { centre, union, within } from "./geometry.js";
import { choiceFor } from "./mcq-boundaries.js";
const block = (box, choice = null, rasters = []) => ({
  kind: "figure",
  box,
  choice,
  rasters,
  lines: [],
  owner: null,
});
export function intersection(a, b) {
  const box = [
    Math.max(a[0], b[0]),
    Math.max(a[1], b[1]),
    Math.min(a[2], b[2]),
    Math.min(a[3], b[3]),
  ];
  return box[0] <= box[2] && box[1] <= box[3] ? box : null;
}
function horizontalClusters(boxes, gap) {
  const groups = [];
  for (const box of [...boxes].sort(
    (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3],
  )) {
    if (groups.length && box[0] <= groups.at(-1)[2] + gap)
      groups[groups.length - 1] = union([groups.at(-1), box]);
    else groups.push(box);
  }
  return groups;
}
export function pathBounds(path) {
  const boxes = [path.bbox];
  for (const item of path.items)
    if (item[0] === "l") {
      for (const [x, y] of item.slice(1)) boxes.push([x, y, x, y]);
    }
  let bounds = union(boxes);
  const pad = ["s", "fs"].includes(path.type) ? (path.width ?? 0) / 2 : 0;
  // Geometry outside the active clips is never painted.
  if (path.visibleBox)
    bounds = [
      Math.max(bounds[0], path.visibleBox[0]),
      Math.max(bounds[1], path.visibleBox[1]),
      Math.min(bounds[2], path.visibleBox[2]),
      Math.min(bounds[3], path.visibleBox[3]),
    ];
  return [bounds[0] - pad, bounds[1] - pad, bounds[2] + pad, bounds[3] + pad];
}
function optionStrokeBoxes(path) {
  if (
    path.type !== "s" ||
    !path.items.length ||
    path.items.some((item) => item[0] !== "l")
  )
    return [pathBounds(path)];
  const subpaths = [];
  for (const [, start, end] of path.items) {
    if (
      !subpaths.length ||
      !start.every((value, axis) => value === subpaths.at(-1).at(-1)[axis])
    )
      subpaths.push([start]);
    subpaths.at(-1).push(end);
  }
  const pad = (path.width ?? 0) / 2;
  return subpaths.map((points) => {
    const box = union(points.map(([x, y]) => [x, y, x, y]));
    return [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad];
  });
}
function artworkSlots(bounds, markers) {
  const bands = [],
    result = [];
  const sorted = Object.entries(markers).sort(
    ([, [, a]], [, [, b]]) => centre(a)[1] - centre(b)[1] || a[0] - b[0],
  );
  for (const [key, [, box]] of sorted) {
    const [x, y] = centre(box);
    if (!bands.length || Math.abs(y - bands.at(-1)[0][2]) >= 4) bands.push([]);
    bands.at(-1).push([key, x, y, box[1]]);
  }
  for (let index = 0; index < bands.length; index++) {
    const band = bands[index].sort((a, b) => a[1] - b[1]);
    const top = Math.min(...band.map((anchor) => anchor[3])) - 3;
    const bottom =
      index + 1 < bands.length
        ? Math.min(...bands[index + 1].map((anchor) => anchor[3])) - 3
        : bounds[3];
    const cuts = [
      bounds[0],
      ...band.slice(1).map((anchor, i) => (band[i][1] + anchor[1]) / 2),
      bounds[2],
    ];
    for (let i = 0; i < band.length; i++)
      result.push([band[i][0], [cuts[i], top, cuts[i + 1], bottom]]);
  }
  return result;
}
export function graphicBlocks(bounds, paths, images, markers, regular) {
  let slots = regular ? artworkSlots(bounds, markers) : [];
  if (regular && slots.length === 4) {
    const anchors = Object.entries(markers)
      .map(([key, [, box]]) => [centre(box)[0], key, box])
      .sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]));
    if (
      Math.max(...anchors.map((a) => centre(a[2])[1])) -
        Math.min(...anchors.map((a) => centre(a[2])[1])) <
      4
    ) {
      const top = Math.max(...anchors.map((a) => a[2][3]));
      const artwork = paths
        .flatMap(optionStrokeBoxes)
        .filter((box) => box[1] >= top && within(bounds, box));
      artwork.push(
        ...images
          .filter((image) => image.bbox[1] >= top && within(bounds, image.bbox))
          .map((image) => image.bbox),
      );
      const gap = Math.max(...anchors.map((a) => a[2][3] - a[2][1])) * 0.5,
        clusters = horizontalClusters(artwork, gap);
      if (
        clusters.length === anchors.length &&
        anchors.every(
          ([x], index) =>
            clusters[index][0] - gap <= x && x <= clusters[index][2] + gap,
        )
      ) {
        const cuts = [
          bounds[0],
          ...clusters
            .slice(1)
            .map((box, index) => (clusters[index][2] + box[0]) / 2),
          bounds[2],
        ];
        const ordered = [...slots].sort((a, b) => a[1][0] - b[1][0]);
        slots = anchors.map(([, key], index) => [
          key,
          [
            cuts[index],
            ordered[index][1][1],
            cuts[index + 1],
            ordered[index][1][3],
          ],
        ]);
      }
    }
  }
  const top = slots.length
    ? Math.min(...slots.map(([, slot]) => slot[1]))
    : bounds[3];
  slots = [[null, [bounds[0], bounds[1], bounds[2], top]], ...slots];
  const figures = [];
  for (const [choice, slot] of slots) {
    const localImages = images.filter((image) => within(slot, image.bbox));
    let boxes = paths
      .flatMap((path) =>
        choice ? optionStrokeBoxes(path) : [pathBounds(path)],
      )
      .filter(
        (box) =>
          intersection(slot, box) &&
          Math.max(box[2] - box[0], box[3] - box[1]) > 3,
      );
    if (choice === null)
      boxes = boxes.filter((box) => centre(box)[1] <= slot[3]);
    boxes.push(...localImages.map((image) => image.bbox));
    if (!boxes.length) continue;
    const clusters =
      choice === null ? horizontalClusters(boxes, 24) : [union(boxes)];
    for (const cluster of clusters) {
      if (choice === null && centre(cluster)[1] < bounds[1] - 3) continue;
      let box = intersection(slot, cluster);
      if (!box || box[2] - box[0] < 13 || box[3] - box[1] < 7) continue;
      box = intersection(slot, [
        box[0] - 1.25,
        box[1] - 1.25,
        box[2] + 1.25,
        box[3] + 1.25,
      ]);
      figures.push(
        block(
          box,
          choice,
          localImages.filter((image) => within(box, image.bbox)),
        ),
      );
    }
  }
  return figures;
}
export function choiceCaptions(figures, lines, markers, assigned) {
  const result = [];
  for (const figure of figures) {
    if (!figure.choice) continue;
    const candidates = Object.entries(lines)
      .filter(
        ([number, line]) =>
          !assigned.has(number) &&
          choiceFor(line.bbox, markers) === figure.choice &&
          line.bbox[1] >= figure.box[3],
      )
      .sort(([, a], [, b]) => a.bbox[1] - b.bbox[1]);
    for (let index = 0; index + 1 < candidates.length; index++) {
      const [a, first] = candidates[index],
        [b, second] = candidates[index + 1];
      const [x0, y0, x1, y1] = first.bbox,
        [xx0, yy0, xx1, yy1] = second.bbox;
      const height = Math.min(y1 - y0, yy1 - yy0);
      if (
        height <= 0 ||
        y0 - figure.box[3] > 4 * height ||
        yy0 - y1 < 0 ||
        yy0 - y1 > 0.6 * height ||
        Math.abs(x0 + x1 - (xx0 + xx1)) > height ||
        (x0 + x1) / 2 < figure.box[0] ||
        (x0 + x1) / 2 > figure.box[2]
      )
        continue;
      result.push({
        kind: "text",
        box: union([first.bbox, second.bbox]),
        lines: [a, b],
        choice: figure.choice,
        owner: null,
      });
      assigned.add(a);
      assigned.add(b);
      break;
    }
  }
  return result;
}
export function choiceConnectors(layout, paths, markers) {
  if (Object.keys(markers).length < 3) return null;
  const markerY = Object.values(markers).map(([, box]) => centre(box)[1]);
  const labels = layout.filter(
    (block) =>
      block.kind === "text" &&
      block.choice &&
      !(
        block.lines.length === 1 && block.lines[0] === markers[block.choice][0]
      ),
  );
  if (
    labels.length !== Object.keys(markers).length ||
    new Set(labels.map((block) => block.choice)).size !==
      Object.keys(markers).length
  )
    return null;
  const boxes = labels
    .map((block) => block.box)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const height = Math.min(...boxes.map((box) => box[3] - box[1]));
  if (
    Math.max(...markerY) - Math.min(...markerY) > height / 3 ||
    Math.max(...boxes.map((b) => b[1])) - Math.min(...boxes.map((b) => b[1])) >
      height / 3
  )
    return null;
  const connectors = [];
  for (let index = 0; index + 1 < boxes.length; index++) {
    const first = boxes[index],
      second = boxes[index + 1],
      gap = [
        first[2] - 0.15 * height,
        first[1],
        second[0] + 0.15 * height,
        first[3],
      ];
    const local = paths.filter(
      (path) =>
        within(gap, path.bbox) &&
        path.bbox[0] >= gap[0] &&
        path.bbox[2] <= gap[2],
    );
    const shafts = local
      .filter(
        (p) =>
          p.type === "s" &&
          p.items.length === 1 &&
          p.items[0][0] === "l" &&
          p.bbox[2] - p.bbox[0] > height &&
          p.bbox[3] - p.bbox[1] < height / 5,
      )
      .map((p) => p.bbox);
    const heads = local
      .filter(
        (p) => p.type === "f" && p.items.length === 3 && p.bbox[3] > p.bbox[1],
      )
      .map((p) => p.bbox);
    const linked = shafts.flatMap((shaft) =>
      heads
        .filter(
          (head) =>
            head[0] <= shaft[2] &&
            shaft[2] <= head[2] &&
            head[1] <= centre(shaft)[1] &&
            centre(shaft)[1] <= head[3],
        )
        .map((head) => union([shaft, head])),
    );
    if (linked.length !== 1) return null;
    connectors.push(
      ...local
        .filter((path) => intersection(linked[0], path.bbox))
        .map((path) => path.bbox),
    );
  }
  return block(union([...boxes, ...connectors]));
}
