// Artwork slots and option geometry ported from mcq_layout.py at 1ba451e.
import { centre, union, within } from "./geometry.js";
import { choiceFor, openingLine } from "./mcq-boundaries.js";
import { leaderOwner } from "./mcq-labels.js";
import { equationRow } from "./molecule.js";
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
// Pieces of artwork within `gap` of each other (the dots of a dotted wave,
// the strokes of one drawing) form one group.
function nearbyGroups(boxes, gap) {
  // A page of dotted or hatched artwork has tens of thousands of pieces: the
  // search for a group's root must not recurse (a browser's stack is shallow),
  // and only pieces that can touch across are compared.
  const parent = boxes.map((_, index) => index);
  const root = (index) => {
    let top = index;
    while (parent[top] !== top) top = parent[top];
    while (parent[index] !== top) [parent[index], index] = [top, parent[index]];
    return top;
  };
  const order = boxes.map((_, index) => index).sort((i, j) => boxes[i][0] - boxes[j][0]);
  for (let i = 0; i < order.length; i++) {
    const a = boxes[order[i]];
    for (let j = i + 1; j < order.length; j++) {
      const b = boxes[order[j]];
      // Sorted by left edge: no later piece starts within reach of this one.
      if (b[0] - gap > a[2]) break;
      if (a[0] - gap <= b[2] && a[1] - gap <= b[3] && b[1] - gap <= a[3])
        parent[root(order[i])] = root(order[j]);
    }
  }
  // Groups in the order of their first piece, pieces in their own order.
  const groups = new Map();
  boxes.forEach((box, index) => {
    const key = root(index);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(box);
  });
  return [...groups.values()].map((members) => ({ box: union(members), members }));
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
// Points where a cubic Bézier reaches its extreme x or y.
function curveExtremes(p0, p1, p2, p3) {
  const points = [];
  for (let axis = 0; axis < 2; axis++) {
    const [a0, a1, a2, a3] = [p0[axis], p1[axis], p2[axis], p3[axis]];
    const a = -a0 + 3 * a1 - 3 * a2 + a3,
      b = 2 * (a0 - 2 * a1 + a2),
      c = a1 - a0;
    const roots =
      Math.abs(a) < 1e-9
        ? Math.abs(b) < 1e-9 ? [] : [-c / b]
        : b * b - 4 * a * c < 0
          ? []
          : [1, -1].map((sign) => (-b + sign * Math.sqrt(b * b - 4 * a * c)) / (2 * a));
    for (const t of roots)
      if (t > 0 && t < 1)
        points.push([0, 1].map((k) => {
          const u = 1 - t;
          return u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k];
        }));
  }
  return points;
}
export function optionStrokeBoxes(path) {
  if (
    path.type !== "s" ||
    !path.items.length ||
    path.items.some((item) => item[0] !== "l" && item[0] !== "c")
  )
    return [pathBounds(path)];
  // A curve contributes its own extremes, not its control points, which
  // can stand well outside the ink (the troughs of a drawn wave).
  const subpaths = [];
  for (const [kind, start, ...rest] of path.items) {
    if (
      !subpaths.length ||
      !start.every((value, axis) => value === subpaths.at(-1).at(-1)[axis])
    )
      subpaths.push([start]);
    if (kind === "c") subpaths.at(-1).push(...curveExtremes(start, ...rest));
    subpaths.at(-1).push(rest.at(-1));
  }
  const pad = (path.width ?? 0) / 2;
  // Each piece is only what its clips leave visible (a hatch clipped to a leaf
  // outline); a piece whose stroked ink misses the clip is not artwork. A line
  // centred on the clip's edge still shows half its width, so the clip is
  // widened by that half-width.
  const clip = path.visibleBox && [
    path.visibleBox[0] - pad,
    path.visibleBox[1] - pad,
    path.visibleBox[2] + pad,
    path.visibleBox[3] + pad,
  ];
  return subpaths
    .map((points) => {
      const box = union(points.map(([x, y]) => [x, y, x, y])),
        padded = [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad];
      return clip ? intersection(padded, clip) : padded;
    })
    .filter(Boolean);
}
// With `lead` (letters printed at the left of their options), a row's slots
// are cut just before each next letter instead of midway between letters.
function artworkSlots(bounds, markers, lead = false) {
  const bands = [],
    result = [];
  const sorted = Object.entries(markers).sort(
    ([, [, a]], [, [, b]]) => centre(a)[1] - centre(b)[1] || a[0] - b[0],
  );
  for (const [key, [, box]] of sorted) {
    const [x, y] = centre(box);
    if (!bands.length || Math.abs(y - bands.at(-1)[0][2]) >= 4) bands.push([]);
    bands.at(-1).push([key, x, y, box[1], box[0]]);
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
      ...band.slice(1).map((anchor, i) => (lead ? anchor[4] - 1 : (band[i][1] + anchor[1]) / 2)),
      bounds[2],
    ];
    for (let i = 0; i < band.length; i++)
      result.push([band[i][0], [cuts[i], top, cuts[i + 1], bottom]]);
  }
  return result;
}
// White fills with nothing under them (the cells of a table without rules) cannot
// be seen: they are no drawing. Those thinner than a line of print (the ground of
// an arrow) stay with what is drawn on them.
function withoutBlankFills(paths) {
  const paper = ({ paint, color, bbox }) => (paint === "fill" || paint === "eoFill") && Array.isArray(color) && color.every((v) => v === (color.length === 4 ? 0 : 1))
    && bbox && Math.min(bbox[2] - bbox[0], bbox[3] - bbox[1]) >= 8;
  if (!paths.some(paper)) return paths;
  const ink = paths.filter((path) => !paper(path) && path.bbox && path.paint !== "endPath");
  return paths.filter((path) => !paper(path) || ink.some((other) => other.seqno < path.seqno && intersection(other.bbox, path.bbox)));
}
export function graphicBlocks(bounds, paths, images, markers, regular, lead = false) {
  paths = withoutBlankFills(paths);
  let slots = regular ? artworkSlots(bounds, markers, lead) : [];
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
  // A group of nearby artwork lying mostly in one choice's slot (a dotted
  // wave rising above its letter, or dipping a dot past the slot edge) belongs
  // whole to the slot holding its centre: it is neither cut nor shared. A
  // group spread over several choices (drawings that touch) is split at the
  // slot edges, piece by piece.
  const holds = (slot, box) => {
    const [x, y] = centre(box);
    return slot[0] <= x && x < slot[2] && slot[1] <= y && y < slot[3];
  };
  const pieces = (boxes) => {
    const groups = nearbyGroups(boxes.filter((box) => Math.max(box[2] - box[0], box[3] - box[1]) > 3), 3);
    for (const group of groups) {
      const reached = group.members
        .map((box) => slots.find(([, slot]) => holds(slot, box))?.[0])
        .filter(Boolean);
      const most = Math.max(0, ...[...new Set(reached)].map((key) => reached.filter((other) => other === key).length));
      group.whole = most >= reached.length * 0.75;
    }
    return groups;
  };
  const figures = [];
  const keepWhole = (group) => {
    const inside = (box) => within(group.box, box, 1.25);
    paths = paths.filter((path) => !inside(pathBounds(path)));
    const localImages = images.filter((image) => inside(image.bbox));
    images = images.filter((image) => !inside(image.bbox));
    const [x0, y0, x1, y1] = group.box;
    figures.push({
      ...block([x0 - 1.25, y0 - 1.25, x1 + 1.25, y1 + 1.25], null, localImages),
      labelled: true,
    });
  };
  // Letters stacked in one column beside a single connected drawing that runs
  // through three or more of their rows are its labels (parts of one diagram
  // named A to D), not separate answer drawings: keep the drawing whole.
  const column =
    slots.length > 3 &&
    slots.slice(1).every(([, slot]) => slot[0] === bounds[0] && slot[2] === bounds[2]);
  if (column) {
    for (const group of nearbyGroups(paths.flatMap(optionStrokeBoxes), 3)) {
      const rows = new Set(
        group.members
          .map((box) => slots.find(([, slot]) => holds(slot, box))?.[0])
          .filter(Boolean),
      );
      if (rows.size >= 3) keepWhole(group);
    }
  }
  // A row of letters standing inside one connected drawing that runs through
  // three or more of their columns names parts of it, in the same way.
  const letters = Object.values(markers).map(([, box]) => box);
  const row = slots.length > 3 && Math.max(...letters.map((box) => centre(box)[1])) - Math.min(...letters.map((box) => centre(box)[1])) < 4;
  if (row) {
    const group = nearbyGroups(paths.flatMap(optionStrokeBoxes), 3).find(({ box, members }) =>
      letters.every((letter) => within(box, letter)) &&
      new Set(members.map((member) => slots.slice(1).find(([, slot]) => holds(slot, member))?.[0]).filter(Boolean)).size >= 3);
    if (group) keepWhole(group);
  }
  const groups = {
    stem: pieces(paths.map(pathBounds)),
    choice: pieces(paths.flatMap(optionStrokeBoxes)),
  };
  const slender = [];
  for (const [choice, slot] of slots) {
    const localImages = images.filter((image) => within(slot, image.bbox));
    const owned = groups[choice ? "choice" : "stem"].filter((group) => group.whole && holds(slot, group.box));
    let split = groups[choice ? "choice" : "stem"]
      .filter((group) => !group.whole)
      .flatMap((group) => group.members)
      .filter((box) => intersection(slot, box))
      .map((box) => intersection(slot, box));
    if (choice === null) split = split.filter((box) => centre(box)[1] <= slot[3]);
    const boxes = [
      ...owned.map((group) => group.box),
      ...split,
      ...localImages.map((image) => image.bbox),
    ];
    if (!boxes.length) continue;
    const limit = union([
      slot,
      ...owned.map(({ box: [x0, y0, x1, y1] }) => [x0 - 1.25, y0 - 1.25, x1 + 1.25, y1 + 1.25]),
    ]);
    const clusters =
      choice === null ? horizontalClusters(boxes, 24) : [union(boxes)];
    for (const cluster of clusters) {
      if (choice === null && centre(cluster)[1] < bounds[1] - 3) continue;
      let box = intersection(limit, cluster);
      // A short figure is kept when it is several marks (a row of dots), not
      // one stray rule.
      const marks =
        owned
          .filter((group) => within(cluster, group.box))
          .reduce((count, group) => count + group.members.length, 0) +
        split.filter((box) => within(cluster, box)).length;
      if (!box) continue;
      const narrow = box[2] - box[0] < 13;
      if (narrow ? choice === null || box[3] - box[1] < 13 : box[3] - box[1] < 7 && marks < 3) continue;
      box = intersection(limit, [
        box[0] - 1.25,
        box[1] - 1.25,
        box[2] + 1.25,
        box[3] + 1.25,
      ]);
      (narrow ? slender : figures).push(
        block(
          box,
          choice,
          localImages.filter((image) => within(box, image.bbox)),
        ),
      );
    }
  }
  // An upright arrow is as narrow as a stray rule: it is a choice's picture
  // when with it every choice has one.
  const pictured = new Set(figures.map((figure) => figure.choice).filter(Boolean));
  const added = slender.filter((figure) => !pictured.has(figure.choice));
  if (pictured.size && added.length && pictured.size + added.length === slots.length - 1) figures.push(...added);
  return figures;
}
// An equation of displayed formulae in the stem is one figure (equationRow).
// Bonds along the row are flat strokes, too short to be found as artwork.
export function displayedEquations(figures, lines, paths, assigned) {
  const said = (line) => line.spans.map((span) => span.decoded_text ?? span.text).join("").replace(/\s+/g, " ").trim();
  const words = Object.entries(lines).filter(([number]) => !assigned.has(number)).map(([, line]) => ({ text: said(line), box: line.content_box ?? line.bbox }));
  const bonds = paths.flatMap(optionStrokeBoxes).filter((box) => box[3] - box[1] <= 6 && box[2] - box[0] >= 5 && box[2] - box[0] <= 40).map((box) => ({ drawn: true, box }));
  const plain = (figure) => figure.choice === null && !figure.rasters.length && !figure.labelled;
  for (const figure of figures.filter(plain)) {
    if (!figures.includes(figure)) continue;
    const row = equationRow(figure.box, words, [...bonds, ...figures.filter((other) => other !== figure && plain(other)).map((other) => ({ figure: other, box: other.box }))]);
    if (!row) continue;
    figure.box = row.box;
    for (const { figure: other } of row.found) if (other) figures.splice(figures.indexOf(other), 1);
  }
}
// Choice letters printed beneath what they name (R1): the letters stand alone
// on their rows, nothing but margin lines is printed below the last row, and
// every row has content between it and the previous row (or the end of the
// stem text). Returns `markers`, the letters moved to just above their row's
// content so that slots, text and captions read them as letters printed
// above (R3), and `drawing`, the box of the one drawing they label (R2), or
// null when the letters do not caption what is above them.
export function lettersBeneath(lines, paths, images, markers, regular) {
  if (!regular) return null;
  const letters = Object.entries(markers);
  if (letters.some(([key, [number]]) => lines[number].text.trim() !== key)) return null;
  paths = withoutBlankFills(paths);
  const numbers = new Set(letters.map(([, [number]]) => number));
  const firstLine = openingLine(lines),
    stemLeft = (firstLine.content_box ?? firstLine.bbox)[0];
  // Rows of letters, top to bottom (centres within 4 pt, as artworkSlots).
  const rows = [];
  for (const [key, [number, box]] of letters.sort(([, [, a]], [, [, b]]) => centre(a)[1] - centre(b)[1])) {
    const row = rows.at(-1);
    if (row && Math.abs(centre(box)[1] - row.y) < 4) row.letters.push([key, number, box]);
    else rows.push({ y: centre(box)[1], letters: [[key, number, box]] });
  }
  for (const row of rows) {
    row.top = Math.min(...row.letters.map(([, , box]) => box[1]));
    row.bottom = Math.max(...row.letters.map(([, , box]) => box[3]));
    row.height = row.bottom - row.top;
  }
  const items = [
    ...Object.entries(lines)
      .filter(([number]) => !numbers.has(number))
      .map(([, line]) => ({ box: line.content_box ?? line.bbox, line })),
    ...paths.flatMap(optionStrokeBoxes).map((box) => ({ box })),
    ...images.map((image) => ({ box: image.bbox })),
  ];
  // "Space for working" in the question-number margin is not content.
  const margin = (item) => item.line && item.box[0] < stemLeft - (item.box[3] - item.box[1]);
  const content = items.filter((item) => !margin(item));
  const last = rows.at(-1);
  for (const { box } of content) {
    // Ink reaching a quarter of a letter's height into a row of letters
    // shares their row: the letters do not stand alone.
    if (rows.some((row) => Math.min(box[3], row.bottom) - Math.max(box[1], row.top) > row.height * 0.25))
      return null;
    if (centre(box)[1] > last.bottom) return null;
  }
  // The stem ends with its last sentence at the stem's left edge.
  const stemEnd = Math.max(
    (firstLine.content_box ?? firstLine.bbox)[3],
    ...content
      .filter(
        ({ box, line }) =>
          line &&
          box[3] <= rows[0].top &&
          Math.abs(box[0] - stemLeft) <= (box[3] - box[1]) * 0.5 &&
          (line.text.match(/\p{L}+/gu) ?? []).length >= 3,
      )
      .map(({ box }) => box[3]),
  );
  const moved = {};
  let above = stemEnd;
  for (const row of rows) {
    row.above = above;
    row.content = content.filter(({ box }) => above < centre(box)[1] && centre(box)[1] < row.top);
    if (!row.content.length) return null;
    const top = Math.max(above, Math.min(...row.content.map(({ box }) => box[1])));
    for (const [key, number, box] of row.letters)
      moved[key] = [number, [box[0], Math.max(above, top - row.height), box[2], top]];
    above = row.bottom;
  }
  // R2: one row of letters labels a single drawing when every letter ends a
  // leader into what is above it, or when one connected drawing runs over
  // three or more of the letters' columns (the column rule in graphicBlocks,
  // turned to a row).
  let drawing = null;
  if (rows.length === 1) {
    const [row] = rows,
      region = union(row.content.map(({ box }) => box));
    const xs = row.letters.map(([, , box]) => centre(box)[0]).sort((a, b) => a - b),
      column = (x) => xs.slice(1).filter((value, index) => x >= (xs[index] + value) / 2).length;
    const connected = nearbyGroups(paths.flatMap(optionStrokeBoxes), 3).find(
      (group) =>
        row.above < centre(group.box)[1] &&
        group.box[3] <= row.top &&
        new Set(group.members.map((box) => column(centre(box)[0]))).size >= 3,
    );
    if (row.letters.every(([, , box]) => leaderOwner(box, [{ box: region }], paths))) drawing = region;
    else if (connected) drawing = connected.box;
  }
  return { markers: moved, drawing };
}
// Choice letters stacked at the left of their pictures, each about halfway
// down its own ("A" beside the middle of a graph): the letters moved to where
// their picture begins, so that slots and text are cut in the empty bands
// between the pictures. Null when the letters already stand at the top.
export function lettersHalfway(lines, paths, images, markers, regular) {
  if (!regular) return null;
  const letters = Object.entries(markers).sort(([, [, a]], [, [, b]]) => a[1] - b[1]);
  if (letters.some(([key, [number]]) => lines[number].text.trim() !== key)) return null;
  const boxes = letters.map(([, [, box]]) => box), left = Math.max(...boxes.map((box) => box[2]));
  const height = Math.max(...boxes.map((box) => box[3] - box[1]));
  if (Math.max(...boxes.map((box) => box[0])) - Math.min(...boxes.map((box) => box[0])) >= 5) return null;
  const numbers = new Set(letters.map(([, [number]]) => number));
  const art = [...withoutBlankFills(paths).flatMap(optionStrokeBoxes), ...images.map((image) => image.bbox)];
  const ink = [...art, ...Object.entries(lines).filter(([number]) => !numbers.has(number)).map(([, line]) => line.content_box ?? line.bbox)]
    .sort((a, b) => a[1] - b[1]);
  // Bands with nothing printed in them, from top to bottom.
  const empty = [];
  let end = ink[0]?.[3];
  for (const box of ink) {
    if (box[1] - end >= 3) empty.push([end, box[1]]);
    end = Math.max(end, box[3]);
  }
  const middle = boxes.map((box) => centre(box)[1]), cuts = [];
  for (let index = 1; index < boxes.length; index++) {
    const between = empty.filter(([top, bottom]) => top > middle[index - 1] && bottom < middle[index]);
    if (!between.length) return null;
    const [top, bottom] = between.reduce((a, b) => (b[1] - b[0] > a[1] - a[0] ? b : a));
    cuts.push((top + bottom) / 2);
  }
  // The first picture reaches as far above its letter as the others do.
  const reach = cuts.reduce((sum, cut, index) => sum + middle[index + 1] - cut, 0) / cuts.length;
  // It begins below the question's last sentence.
  const asked = Math.max(0, ...Object.values(lines).filter((line) => /[.?:]\s*$/.test(line.text) && (line.text.match(/\p{L}+/gu) ?? []).length >= 3)
    .map((line) => line.content_box ?? line.bbox).filter((box) => box[3] < middle[0]).map((box) => box[3]));
  const above = empty.filter(([top, bottom]) => bottom < middle[0] && top >= asked - 1).map(([top, bottom]) => (top + bottom) / 2);
  if (!above.length) return null;
  cuts.unshift(above.reduce((a, b) => (Math.abs(middle[0] - reach - b) < Math.abs(middle[0] - reach - a) ? b : a)));
  const pictures = cuts.map((cut, index) => art.filter((box) => box[2] > left && box[1] > cut && box[3] < (cuts[index + 1] ?? Infinity)));
  if (!pictures.every((own) => own.length)) return null;
  const extents = pictures.map(union);
  if (!extents.every((box) => box[3] - box[1] > 2 * height) || extents.filter((box, index) => box[1] < boxes[index][1] - height).length < 2) return null;
  return Object.fromEntries(letters.map(([key, [number, box]], index) => [key, [number, [box[0], cuts[index] + 2.9, box[2], cuts[index] + 3]]]));
}
export function choiceCaptions(figures, lines, markers, assigned, lead = false) {
  const result = [];
  for (const figure of figures) {
    if (!figure.choice) continue;
    const candidates = Object.entries(lines)
      .filter(
        ([number, line]) =>
          !assigned.has(number) &&
          choiceFor(line.bbox, markers, lead) === figure.choice &&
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
