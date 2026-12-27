// Diagram and axis-caption ownership from mcq_layout.py at 1ba451e.
import { centre, union, within } from "./geometry.js";
const normalize = (line) =>
  line.spans
    .map((span) => span.decoded_text ?? span.text)
    .join("")
    .trim();
// A leader ends beside a label's left or right edge, or above or below it (a
// letter printed beneath the part it names), within half the label's height.
export function leaderOwner(box, figures, paths) {
  const height = box[3] - box[1],
    owners = new Map();
  for (const path of paths) {
    if (!["s", "fs"].includes(path.type)) continue;
    for (const [operator, a, b] of path.items) {
      if (
        operator !== "l" ||
        Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.5 * height
      )
        continue;
      for (const [outside, inside] of [
        [a, b],
        [b, a],
      ]) {
        const beside =
          box[1] <= outside[1] &&
          outside[1] <= box[3] &&
          Math.min(
            Math.abs(outside[0] - box[0]),
            Math.abs(outside[0] - box[2]),
          ) <=
            height / 2;
        const aboveOrBelow =
          box[0] <= outside[0] &&
          outside[0] <= box[2] &&
          Math.min(
            Math.abs(outside[1] - box[1]),
            Math.abs(outside[1] - box[3]),
          ) <=
            height / 2;
        if (!beside && !aboveOrBelow) continue;
        for (const figure of figures)
          if (
            figure.box[0] <= inside[0] &&
            inside[0] <= figure.box[2] &&
            figure.box[1] <= inside[1] &&
            inside[1] <= figure.box[3] &&
            !within(figure.box, box)
          )
            owners.set(figure, owners.get(figure) ?? inside);
      }
    }
  }
  // The leader's end inside the figure is where the label points at it.
  return owners.size === 1
    ? { figure: [...owners.keys()][0], point: [...owners.values()][0] }
    : null;
}
export function arrowheadOwner(box, figures, paths) {
  const height = box[3] - box[1],
    owners = new Map();
  for (const path of paths) {
    if (
      path.type !== "f" ||
      path.items.length !== 3 ||
      path.items.some((item) => item[0] !== "l")
    )
      continue;
    const points = path.items.map((item) => item[1]);
    // The apex is the corner opposite the shortest side, in any direction:
    // it must reach the label and point at it, not away from it.
    const sides = points.map((point, index) =>
        Math.hypot(
          points[(index + 1) % 3][0] - points[(index + 2) % 3][0],
          points[(index + 1) % 3][1] - points[(index + 2) % 3][1],
        ),
      ),
      apex = sides.indexOf(Math.min(...sides)),
      tip = points[apex],
      base = points.filter((_, index) => index !== apex),
      back = [(base[0][0] + base[1][0]) / 2, (base[0][1] + base[1][1]) / 2];
    const distance = ([x, y]) =>
      Math.hypot(
        Math.max(box[0] - x, 0, x - box[2]),
        Math.max(box[1] - y, 0, y - box[3]),
      );
    const gap = distance(tip);
    for (const figure of figures) {
      if (within(figure.box, box)) continue;
      // Beside the figure: its outermost point towards the label is enough.
      let side = null;
      if (box[0] >= figure.box[2]) {
        const point = points.reduce((a, b) => (b[0] > a[0] ? b : a));
        side = [point, box[0] - point[0]];
      } else if (box[2] <= figure.box[0]) {
        const point = points.reduce((a, b) => (b[0] < a[0] ? b : a));
        side = [point, point[0] - box[2]];
      }
      const [at, reach] =
        side &&
        side[1] >= 0 &&
        side[1] <= height &&
        box[1] <= side[0][1] &&
        side[0][1] <= box[3]
          ? side
          : gap <= height && gap < distance(back)
            ? [tip, gap]
            : [null, Infinity];
      if (
        at &&
        reach <= height &&
        figure.box[0] <= at[0] &&
        at[0] <= figure.box[2] &&
        figure.box[1] <= at[1] &&
        at[1] <= figure.box[3]
      )
        owners.set(figure, owners.get(figure) ?? at);
    }
  }
  return owners.size === 1
    ? { figure: [...owners.keys()][0], point: [...owners.values()][0] }
    : null;
}
function leftAxisCaption(graph, layout, lines, labels) {
  // Tick numbers may overhang the axis by a point; their centre is left of it.
  const ticks = labels.filter(
    (block) =>
      centre(block.box)[0] < graph.box[0] &&
      /^\d+$/.test(normalize(lines[block.lines[0]])),
  );
  if (!ticks.length) return;
  const tickLeft = Math.min(...ticks.map((tick) => tick.box[0]));
  const candidates = layout.filter(
    (block) =>
      block.kind === "text" &&
      !block.owner &&
      block.choice === graph.choice &&
      block.lines.length === 1 &&
      block.box[2] <= tickLeft &&
      graph.box[1] <= centre(block.box)[1] &&
      centre(block.box)[1] <= graph.box[3] &&
      graph.box[0] - centre(block.box)[0] <= 5 * (block.box[3] - block.box[1]),
  );
  for (const units of candidates) {
    // "quantity / unit", or a bare unit under its title ("°C", "(cm)", "m/s").
    const unitText = normalize(lines[units.lines[0]]);
    if (
      !/^[\p{L}\p{N}_°%]+\s*\/\s*[\p{L}\p{N}_°%]+$/u.test(unitText) &&
      !/^\(?(?:°\s?[CFK]|%|\p{L}{1,3}[²³]?(?:\s*\/\s*\p{L}{1,3}[²³]?)?)\)?$/u.test(unitText)
    )
      continue;
    const [x, y] = centre(units.box),
      height = units.box[3] - units.box[1];
    const titles = candidates.filter(
      (block) =>
        !block.owner &&
        0 < y - centre(block.box)[1] &&
        y - centre(block.box)[1] <= 1.6 * height &&
        Math.abs(x - centre(block.box)[0]) <= 0.5 * height &&
        /^\p{L}+(?:\s+\p{L}+){0,3}$/u.test(normalize(lines[block.lines[0]])),
    );
    if (titles.length === 1) titles[0].owner = units.owner = graph;
  }
}
function unscaledAxisCaption(figure, layout, lines, paths) {
  const axes = [],
    segments = paths
      .filter((path) => ["s", "fs"].includes(path.type))
      .flatMap((path) =>
        path.items
          .filter(
            (item) =>
              item[0] === "l" &&
              within(figure.box, [...item[1], ...item[2]], 2),
          )
          .map((item) => item.slice(1)),
      );
  for (const [a, b] of segments) {
    if (Math.abs(a[0] - b[0]) > 1 || Math.abs(a[1] - b[1]) < 30) continue;
    const top = Math.min(a[1], b[1]),
      bottom = Math.max(a[1], b[1]);
    if (
      segments.some(
        ([c, d]) =>
          Math.abs(c[1] - d[1]) <= 1 &&
          Math.abs(c[0] - d[0]) >= 30 &&
          Math.min(c[0], d[0]) - 2 <= a[0] &&
          a[0] <= Math.max(c[0], d[0]) + 2 &&
          top - 2 <= c[1] &&
          c[1] <= bottom + 2 &&
          Math.abs(bottom - c[1]) <= Math.max(2, (bottom - top) * 0.1) &&
          Math.abs(Math.min(c[0], d[0]) - a[0]) <=
            Math.max(2, Math.abs(c[0] - d[0]) * 0.1),
      )
    )
      axes.push([a[0], top, bottom]);
  }
  if (axes.length !== 1) return;
  const [x, top, bottom] = axes[0];
  const candidates = layout
    .filter(
      (block) =>
        block.kind === "text" &&
        !block.owner &&
        block.choice === figure.choice &&
        block.lines.length === 1 &&
        block.box[2] <= x &&
        top <= centre(block.box)[1] &&
        centre(block.box)[1] <= bottom &&
        !/[.?:]$/.test(normalize(lines[block.lines[0]])),
    )
    .sort((a, b) => a.box[1] - b.box[1]);
  const groups = [];
  for (const block of candidates) {
    const height = block.box[3] - block.box[1],
      previous = groups.at(-1)?.at(-1);
    if (
      previous &&
      Math.abs(previous.box[0] - block.box[0]) <= height * 0.3 &&
      0 <= block.box[1] - previous.box[3] &&
      block.box[1] - previous.box[3] <= height * 0.5
    )
      groups.at(-1).push(block);
    else groups.push([block]);
  }
  const eligible = groups.filter(
    (group) =>
      // A stacked caption, "quantity / unit", or a bare quantity name
      // ("displacement") beside an unscaled axis.
      (group.length >= 2 ||
        /^\p{L}+(?:\s+\p{L}+){0,3}(?:\s*\/\s*[\p{L}\p{N}_°%]+)?$/u.test(
          normalize(lines[group[0].lines[0]]),
        )) &&
      0 <= x - Math.max(...group.map((block) => block.box[2])) &&
      x - Math.max(...group.map((block) => block.box[2])) <=
        2 * Math.max(...group.map((block) => block.box[3] - block.box[1])),
  );
  if (eligible.length === 1) {
    for (const block of eligible[0]) block.owner = figure;
    figure.kind = "graph";
  }
}
function multilineLabels(figure, layout, lines) {
  const labels = layout.filter(
    (block) => block.kind === "text" && block.owner === figure,
  );
  while (labels.length) {
    const label = labels.shift(),
      group = [label];
    while (true) {
      const last = group.at(-1),
        height = last.box[3] - last.box[1];
      if (height <= 0) break;
      const candidates = layout.filter(
        (block) =>
          block.kind === "text" &&
          !block.owner &&
          block.choice === label.choice &&
          block.lines.length === 1 &&
          0 <= block.box[1] - last.box[3] &&
          block.box[1] - last.box[3] <= height * 0.5 &&
          (Math.abs(centre(block.box)[0] - centre(last.box)[0]) <=
            height * 0.3 ||
            (label.box[2] <= figure.box[0] &&
              block.box[2] <= figure.box[0] &&
              figure.box[1] <= centre(block.box)[1] &&
              centre(block.box)[1] <= figure.box[3] &&
              Math.abs(block.box[0] - label.box[0]) <= height * 0.3)) &&
          !/[.?:]$/.test(normalize(lines[block.lines[0]])),
      );
      if (candidates.length !== 1) break;
      candidates[0].owner = figure;
      group.push(candidates[0]);
    }
    if (group.length > 1) {
      const merged = {
        kind: "text",
        box: union(group.map((block) => block.box)),
        lines: group.flatMap((block) => block.lines),
        choice: label.choice,
        owner: figure,
      };
      layout.splice(
        0,
        layout.length,
        ...layout.filter((block) => !group.includes(block)),
        merged,
      );
    }
  }
}
function figureKey(figure, layout, lines, labels) {
  for (const heading of labels) {
    if (
      !["key", "legend"].includes(
        normalize(lines[heading.lines[0]]).toLowerCase().replace(/:+$/, ""),
      )
    )
      continue;
    const height = heading.box[3] - heading.box[1],
      edge = figure.box[2];
    if (Math.abs(centre(heading.box)[0] - edge) > 2 * height) continue;
    const entries = layout
      .filter(
        (block) =>
          block.kind === "text" &&
          // An entry its sample already joined to the figure counts too, also
          // where its name runs over two lines.
          ((!block.owner && block.lines.length === 1) || (block.owner === figure && block !== heading)) &&
          block.choice === figure.choice &&
          edge <= block.box[0] &&
          block.box[0] <= edge + height &&
          heading.box[3] <= block.box[1] &&
          block.box[1] <= figure.box[3] &&
          normalize(lines[block.lines[0]]).length <= 45 &&
          !/[?.]$/.test(normalize(lines[block.lines[0]])),
      )
      .sort((a, b) => a.box[1] - b.box[1]);
    const aligned = [];
    for (const entry of entries) {
      const previous = aligned.at(-1) ?? heading;
      if (
        // As far apart as a key's entries may be (mcq-layout.js swatchKeys).
        entry.box[1] - previous.box[3] > 2.5 * height ||
        (aligned.length && Math.abs(entry.box[0] - aligned[0].box[0]) > 2)
      )
        break;
      aligned.push(entry);
    }
    if (aligned.length >= 2) for (const entry of aligned) entry.owner = figure;
  }
}
export function linkFigureLabels(figure, layout, lines, paths) {
  unscaledAxisCaption(figure, layout, lines, paths);
  multilineLabels(figure, layout, lines);
  const labels = layout.filter((block) => block.owner === figure);
  figureKey(figure, layout, lines, labels);
  const axisLabels = labels
    .flatMap((block) => block.lines)
    .filter(
      (number) =>
        normalize(lines[number]).includes("/") ||
        Math.abs(lines[number].direction[1]) > 0.8,
    );
  const ticks = labels
    .flatMap((block) => block.lines)
    .filter((number) => /^\d+$/.test(normalize(lines[number])));
  if (ticks.length >= 2) {
    if (axisLabels.length) figure.kind = "graph";
    // A title over its unit left of the scale ("temperature" / "°C") is the
    // axis caption of any figure with a numeric scale.
    leftAxisCaption(figure, layout, lines, labels);
  }
}
