// Ports of written_layout.py visual grouping and label ownership at 1ba451e.
import {
  centre,
  union,
  within,
  transformPoint,
  transformBox,
  linkScaleNotes,
} from "./geometry.js";
import { ownedAt, figureWindows } from "./written-tables.js";
import { ruleImage } from "./tables.js";
import { isPromptText } from "./written-layout.js";
import { answerUnit } from "./quantities.js";
import { probabilityTrees, treeArea } from "./tree.js";
import { atomText, equationRow } from "./molecule.js";
import { subpaths } from "./drawing-geometry.js";
const gaps = (a, b) => [
  Math.max(a[0] - b[2], b[0] - a[2], 0),
  Math.max(a[1] - b[3], b[1] - a[3], 0),
];
const matchRequest = /\b(?:draw (?:one )?lines? from each|match each)\b/i;
// A caption is the figure's caption, not one of its labels (records.js links
// it): "Fig. 1.1", or titled after a colon or dash ("Figure 3: Mean sea level").
const caption = /^(?:Fig(?:ure)?\.?\s+\d+(?:\.\d+)+$|(?:Fig(?:ure)?|Table)\.?\s*\d+(?:\.\d+)*(?:\s*[:–—]|\s+-)\s+\S)/i;
const newBlock = (kind, box, extra = {}) => ({
  kind,
  box,
  lines: [],
  choice: null,
  owner: null,
  ...extra,
});
function visualGroups(items) {
  let groups = [];
  for (const [original, payload] of [...items].sort(
    ([a], [b]) => a[1] - b[1],
  )) {
    let box = original;
    const keep = [],
      contents = [payload];
    for (const [old, oldContents] of groups) {
      const [dx, dy] = gaps(box, old);
      if (dx <= 20 && dy <= 13) {
        box = union([box, old]);
        contents.push(...oldContents);
      } else keep.push([old, oldContents]);
    }
    groups = [...keep, [box, contents]];
  }
  return groups;
}
function leaderLabels(blocks, box, leaders) {
  const labels = blocks.filter((block) => {
    const [left, top, right, bottom] = block.box,
      height = bottom - top;
    return leaders.some(([start, end]) => {
      const bounds = union([start, end].map(([x, y]) => [x, y, x, y]));
      return (
        within(box, bounds, 1) &&
        [
          [start, end],
          [end, start],
        ].some(([near, far]) => {
          const touches =
            top <= near[1] &&
            near[1] <= bottom &&
            Math.min(Math.abs(near[0] - left), Math.abs(near[0] - right)) <=
              height / 2 &&
            !(left <= far[0] && far[0] <= right);
          // Where the leader meets the figure: the label's native_link anchor.
          if (touches) block.leader_anchor = far;
          return touches;
        })
      );
    });
  });
  return [
    ...labels,
    ...blocks.filter((block) =>
      labels.some(
        (label) =>
          Math.abs(block.box[0] - label.box[0]) <= 2 &&
          0 <= block.box[1] - label.box[3] &&
          block.box[1] - label.box[3] <= (label.box[3] - label.box[1]) / 2 &&
          block.box[2] <= label.box[2] + 2,
      ),
    ),
  ];
}
// Numbers under a wide flat figure (a number line or scale), and a letter
// just past its right end (the number line's variable). A minus may be set as
// an en dash, with a space after it; a label's line box may start a little
// above the figure's bottom edge. Labels it already owns (ticks can read as
// leaders) count. Two numbers are enough when the letter is there: a
// schematic line labelled only at an inequality's end values.
function numberLineLabels(box, blocks, text, owner) {
  const [left, top, right, bottom] = box;
  if (right - left < 5 * Math.max(bottom - top, 1)) return [];
  const candidates = blocks
    .filter((block) => {
      const height = block.box[3] - block.box[1],
        x = centre(block.box)[0];
      return (
        block.kind === "text" &&
        (!block.owner || block.owner === owner) &&
        height > 0 &&
        left <= x &&
        x <= right &&
        -0.3 * height <= block.box[1] - bottom &&
        block.box[1] - bottom <= height &&
        /^[−–+\-]?\s?(?:\d+(?:\.\d*)?|\.\d+)$/.test((text.get(block) ?? "").trim())
      );
    })
    .sort((a, b) => centre(a.box)[0] - centre(b.box)[0]);
  const variable = blocks.filter((block) => {
    const height = block.box[3] - block.box[1],
      y = centre(block.box)[1];
    return (
      block.kind === "text" &&
      (!block.owner || block.owner === owner) &&
      height > 0 &&
      -2 <= block.box[0] - right &&
      block.box[0] - right <= height &&
      top <= y &&
      y <= bottom + height / 2 &&
      /^\p{L}$/u.test((text.get(block) ?? "").trim())
    );
  });
  if (candidates.length < (variable.length === 1 ? 2 : 3)) return [];
  const height = Math.min(
    ...candidates.map((block) => block.box[3] - block.box[1]),
  );
  if (
    Math.max(...candidates.map((b) => b.box[1])) -
      Math.min(...candidates.map((b) => b.box[1])) >
    height * 0.3
  )
    return [];
  const steps = candidates
    .slice(1)
    .map(
      (block, index) => centre(block.box)[0] - centre(candidates[index].box)[0],
    );
  if (
    Math.min(...steps) <= height * 0.5 ||
    Math.max(...steps) > Math.min(...steps) * 1.3
  )
    return [];
  return [...candidates, ...(variable.length === 1 ? variable : [])];
}
// The text of a chart drawn around its axes (bar charts, histograms): a row of
// three or more short labels (numbers or category words) on one baseline at
// the figure's bottom edge or just under it, evenly spaced across it (centres
// within 1 pt of its edges), and one caption line under that
// row. When the figure owns a column of three or more numbers at its left edge
// (a scale), the short text just left of them is its caption (up to three
// lines). With either, short text that starts inside the figure or within a
// line of its right edge, level with it (a key's entries), is its own.
function chartLabels(box, blocks, text, owner) {
  const [left, top, right, bottom] = box,
    value = (block) => (text.get(block) ?? "").trim(),
    height = (block) => block.box[3] - block.box[1],
    number = /^(?:[−–-]\s?|\+)?\d+(?:\.\d+)?$/;
  const short = (block, words) => {
    const v = value(block);
    return (
      block.kind === "text" &&
      (!block.owner || block.owner === owner) &&
      height(block) > 0 &&
      v.length > 0 &&
      v.length <= 30 &&
      v.split(/\s+/).length <= words &&
      !/[.?:;,]$/.test(v) &&
      !caption.test(v)
    );
  };
  const out = [];
  const near = blocks
    .filter((block) => {
      const x = centre(block.box)[0];
      // Within the 1 pt the figure is padded by: end labels centred on the
      // axis ends fall on its edges (written_artwork 14).
      return (
        short(block, 3) &&
        left - 1 <= x &&
        x <= right + 1 &&
        -0.6 * height(block) <= block.box[1] - bottom &&
        block.box[1] - bottom <= height(block)
      );
    })
    .sort((a, b) => centre(a.box)[0] - centre(b.box)[0]);
  // The line most of them share (a caption may start within a line of it).
  const level = (top) => near.filter((b) => Math.abs(b.box[1] - top) <= 0.3 * height(b)),
    row = near.map((b) => level(b.box[1])).reduce((best, list) => (list.length > best.length ? list : best), []);
  // A run of numbers set as one label ("90 100") joins the row but has no
  // centre of its own to space.
  // Nor has a letter at the end of the row (the variable past the arrow).
  const run = (b) => /\s/.test(value(b)) && value(b).split(/\s+/).every((t) => number.test(t)),
    singles = row.filter((b) => !run(b) && !(/^\p{L}$/u.test(value(b)) && b === row.at(-1)));
  const lineHeight = row.length ? Math.min(...row.map(height)) : 0,
    steps = singles.slice(1).map((block, i) => centre(block.box)[0] - centre(singles[i].box)[0]);
  if (
    singles.length >= 3 &&
    Math.min(...steps) > 0.5 * lineHeight &&
    Math.max(...steps) <= 1.3 * Math.min(...steps)
  ) {
    out.push(...row);
    const rowTop = Math.min(...row.map((b) => b.box[1])),
      rowBottom = Math.max(...row.map((b) => b.box[3]));
    const under = blocks.filter((block) => {
      const x = centre(block.box)[0];
      return (
        !row.includes(block) &&
        short(block, 6) &&
        left <= x &&
        x <= right &&
        block.box[1] >= rowTop + 0.5 * lineHeight &&
        block.box[1] - rowBottom <= 1.5 * lineHeight
      );
    });
    if (under.length === 1) out.push(under[0]);
  }
  // A scale down the left edge.
  const scale = blocks.filter(
    (block) =>
      block.owner === owner &&
      number.test(value(block)) &&
      block.box[2] <= left + 4 &&
      top <= centre(block.box)[1] &&
      centre(block.box)[1] <= bottom,
  );
  if (scale.length < 3 && !out.length) return out;
  const scaleLeft = scale.length >= 3 ? Math.min(...scale.map((b) => b.box[0])) : -Infinity;
  const beside = blocks
    .filter((block) => {
      const y = centre(block.box)[1];
      return (
        // The unit's line may be longer ("samples / mg per kg").
        short(block, value(block).includes(" / ") ? 6 : 4) &&
        !number.test(value(block)) &&
        block.box[2] <= scaleLeft - 1 &&
        scaleLeft - block.box[2] <= 6 * height(block) &&
        top <= y &&
        y <= bottom
      );
    })
    .sort((a, b) => a.box[1] - b.box[1]);
  // One stack: each line starts under the last, overlapping it across.
  if (
    beside.length &&
    beside.length <= 4 &&
    scaleLeft - Math.max(...beside.map((b) => b.box[2])) <= 3 * height(beside[0]) &&
    beside.every(
      (block, i) =>
        !i ||
        (block.box[1] - beside[i - 1].box[3] <= 0.5 * height(block) &&
          Math.min(block.box[2], beside[i - 1].box[2]) > Math.max(block.box[0], beside[i - 1].box[0])),
    )
  )
    out.push(...beside);
  for (const block of blocks)
    if (
      (short(block, 4) || (block.kind === "text" && !block.owner && /^key\s*:$/i.test(value(block)))) &&
      !/^\[\d+\]$/.test(value(block)) &&
      left <= block.box[0] &&
      block.box[0] <= right + height(block) &&
      top - 2 <= block.box[1] &&
      block.box[3] <= bottom + 2
    )
      out.push(block);
  return out;
}
function storeGroup(part, page, box, members, kind, leaders = []) {
  const [x0, y0, x1, y1] = box,
    blocks = part.blocks.get(page),
    candidates = [];
  const owner = newBlock(kind, [x0 - 1, y0 - 1, x1 + 1, y1 + 1], {
    rasters: members.filter(Boolean),
  });
  for (const block of blocks) {
    const value = part.text_overrides.get(block) ?? "";
    // A flowchart decision's line: numbers, a quoted literal, or up to 30
    // characters either of names and numbers joined by operators ("Limit?",
    // "TRUE?", "Limit – 1?", "Numbers[Count + 1]?") or holding a comparison
    // and no lower-case word of three letters or more ("IS C = 5?").
    const decision =
      /^(?:[\d\s.+*/<>=!()−–-]+|"[^"\r\n]{1,30}"|'[^'\r\n]{1,30}')\s*\?$/.test(
        value,
      ) ||
      (value.length <= 30 &&
        (/^[\p{L}\p{N}_[\]().]+(?:\s*(?:[-–−+*/<>=≤≥≠]+|\s(?:DIV|MOD|AND|OR)\s)\s*[\p{L}\p{N}_[\]().]+)*\s*\?$/u.test(
          value,
        ) ||
          (/[=<>≤≥≠]/.test(value) && /\?$/.test(value) &&
            !/(?:^|\P{L})\p{Ll}{3,}(?!\p{L})/u.test(value))));
    if (
      block.kind === "text" &&
      value.length <= 62 &&
      (!/[?:]$/.test(value) || decision || /^key:$/i.test(value.trim())) &&
      !caption.test(value)
    ) {
      if (within(box, block.box, 4)) block.owner = owner;
      else if (!block.owner && !value.endsWith(".")) candidates.push(block);
    }
  }
  for (const label of leaderLabels(candidates, box, leaders))
    label.owner = owner;
  for (const label of numberLineLabels(box, blocks, part.text_overrides, owner))
    label.owner = owner;
  for (const label of chartLabels(box, blocks, part.text_overrides, owner))
    label.owner = owner;
  const dimensions = blocks.filter((block) => {
    const value = (part.text_overrides.get(block) ?? "").trim(),
      height = block.box[3] - block.box[1],
      [dx, dy] = gaps(box, block.box);
    return (
      block.kind === "text" &&
      (!block.owner || block.owner === owner) &&
      height > 0 &&
      Math.min(x1 - x0, y1 - y0) >= 2 * height &&
      dx <= height * 1.5 &&
      dy <= height * 1.5 &&
      /^\d+(?:\.\d+)?\s*(?:mm|cm|m|km|°)$/i.test(value)
    );
  });
  if (dimensions.length >= 2)
    for (const block of dimensions) block.owner = owner;
  // A title over the figure ("P. balticus" over a micrograph): the only loose
  // one-line label, not a sentence or question, ending within one line height
  // above the figure, narrower than it and centred on it (within a tenth of
  // its width).
  const titles = candidates.filter((block) => {
    const [l, t, r, b] = block.box,
      height = b - t,
      value = (part.text_overrides.get(block) ?? "").trim();
    return (
      !block.owner &&
      (block.lines?.length ?? 1) === 1 &&
      !/[.?:]$/.test(value) &&
      height > 0 &&
      b <= y0 + 1 &&
      y0 - b <= height &&
      r - l < x1 - x0 &&
      Math.abs((l + r) / 2 - (x0 + x1) / 2) <= 0.1 * (x1 - x0)
    );
  });
  if (titles.length === 1) titles[0].owner = owner;
  blocks.push(owner);
  return owner;
}
function inlineArtwork(box, blocks) {
  const y = centre(box)[1],
    row = blocks.filter(
      (block) =>
        block.kind === "text" && block.box[1] <= y && y <= block.box[3],
    );
  return (
    row.some(
      (block) => 0 <= box[0] - block.box[2] && box[0] - block.box[2] <= 5,
    ) &&
    row.some(
      (block) => 0 <= block.box[0] - box[2] && block.box[0] - box[2] <= 5,
    )
  );
}
// A short horizontal arrow drawn between words on one line is a character in the
// sentence: read it as ←, → or ↔ and join the text around it.
function inlineArrows(page, paths, boundaries, excluded) {
  const heads = paths.filter(
    (path) =>
      (path.paint === "fill" || path.paint === "eoFill") &&
      path.bbox &&
      path.bbox[2] - path.bbox[0] <= 10 &&
      path.bbox[3] - path.bbox[1] <= 10,
  );
  for (const shaft of paths) {
    const box = shaft.bbox;
    if (
      shaft.paint !== "stroke" ||
      !box ||
      excluded.has(shaft.seqno) ||
      shaft.segments.length !== 2 ||
      shaft.segments[0][0] !== "M" ||
      shaft.segments[1][0] !== "L" ||
      box[3] - box[1] > 2 ||
      box[2] - box[0] < 5 ||
      box[2] - box[0] > 60
    )
      continue;
    const y = (box[1] + box[3]) / 2,
      at = (x) =>
        heads.filter(
          (head) =>
            !excluded.has(head.seqno) &&
            Math.abs(centre(head.bbox)[1] - y) <= 2 &&
            Math.abs(centre(head.bbox)[0] - x) <= 5,
        );
    const left = at(box[0]),
      right = at(box[2]);
    if (left.length > 1 || right.length > 1 || !(left.length || right.length))
      continue;
    const arrow = union([box, ...left, ...right].map((path) => path.bbox ?? path)),
      part = ownedAt(boundaries, y);
    const blocks = part?.blocks.get(page);
    if (!blocks) continue;
    const row = blocks.filter(
      (block) =>
        block.kind === "text" &&
        !block.owner &&
        block.box[1] <= y &&
        y <= block.box[3],
    );
    const before = row.find(
        (block) => Math.abs(arrow[0] - block.box[2]) <= 5,
      ),
      after = row.find((block) => Math.abs(block.box[0] - arrow[2]) <= 5);
    // Text on both sides: a labelled arrow beside a diagram stays artwork.
    if (!before || !after || before === after) continue;
    const glyph = left.length && right.length ? "↔" : right.length ? "→" : "←",
      text = (block) => part.text_overrides.get(block) ?? "",
      space = (gap) => (gap > 2 ? " " : "");
    const value =
      text(before) + space(arrow[0] - before.box[2]) + glyph +
      space(after.box[0] - arrow[2]) + text(after);
    before.box = union([before.box, arrow, after.box]);
    before.lines = [...new Set([...before.lines, ...after.lines])];
    blocks.splice(blocks.indexOf(after), 1);
    part.text_overrides.set(before, value);
    for (const path of [shaft, ...left, ...right]) excluded.add(path.seqno);
  }
}
function rasterAnswerLines(images) {
  const rows = new Map(),
    output = [];
  for (let index = 0; index < images.length; index++) {
    const [left, top, right, bottom] = images[index].bbox;
    if (
      right - left <= 0 ||
      right - left > 4 ||
      bottom - top <= 0 ||
      bottom - top > 2.5
    )
      continue;
    const key = Math.round(top + bottom);
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key).push([index, images[index].bbox]);
  }
  for (const row of rows.values()) {
    let run = [];
    for (const [index, box] of row.sort(([, a], [, b]) => a[0] - b[0])) {
      if (run.length) {
        const previous = run.at(-1)[1],
          width = previous[2] - previous[0],
          step = box[0] - previous[0];
        if (step < width * 0.5 || step > width + 1) {
          if (run.length >= 8) output.push(run);
          run = [];
        }
      }
      run.push([index, box]);
    }
    if (run.length >= 8) output.push(run);
  }
  return output;
}
// A chart axis may run a little past the 554 pt artwork margin (0580_s23_qp_41
// Q5(b)): a long horizontal stroke whose right end carries a small filled
// arrowhead, both ending within AXIS_MARGIN, with any other horizontal pieces
// drawn along that line. Their seqnos; other artwork keeps the margin.
const AXIS_MARGIN = 562;
function axesPastMargin(paths) {
  const flat = (path) => {
    if (path.paint !== "stroke" || path.segments.length !== 2 || path.segments[0][0] !== "M" || path.segments[1][0] !== "L") return null;
    const [a, b] = path.segments.map((segment) => transformPoint(segment.slice(1), path.matrix));
    return Math.abs(a[1] - b[1]) <= 0.3 ? { y: (a[1] + b[1]) / 2, lo: Math.min(a[0], b[0]), hi: Math.max(a[0], b[0]) } : null;
  };
  const out = new Set(), beyond = paths.filter((path) => path.bbox && path.bbox[2] > 554 && path.bbox[2] <= AXIS_MARGIN);
  for (const path of beyond) {
    const line = flat(path);
    if (!line || line.hi - line.lo < 60) continue;
    const heads = beyond.filter((head) => ["fill", "eoFill"].includes(head.paint) &&
      Math.max(head.bbox[2] - head.bbox[0], head.bbox[3] - head.bbox[1]) <= 12 &&
      Math.abs((head.bbox[1] + head.bbox[3]) / 2 - line.y) <= 2 && head.bbox[0] - 4 <= line.hi && line.hi <= head.bbox[2] + 4);
    if (heads.length !== 1) continue;
    out.add(path.seqno).add(heads[0].seqno);
    for (const other of beyond) {
      const piece = flat(other);
      if (piece && Math.abs(piece.y - line.y) <= 0.3 && piece.lo >= line.lo - 1 && piece.hi <= line.hi + 1) out.add(other.seqno);
    }
  }
  return out;
}
// The box of a path drawn as one closed, axis-aligned rectangle; else null.
function ruledRectangle(path) {
  const segments = path.segments ?? [];
  if (path.paint !== "stroke" || segments[0]?.[0] !== "M") return null;
  const body = segments.at(-1)?.[0] === "Z" ? segments.slice(1, -1) : segments.slice(1);
  if (!body.every((segment) => segment[0] === "L")) return null;
  const points = [segments[0], ...body].map((segment) => transformPoint(segment.slice(1), path.matrix));
  // A fourth side drawn back to the start rather than closed.
  const last = points.at(-1);
  if (points.length === 5 && Math.abs(last[0] - points[0][0]) < 0.1 && Math.abs(last[1] - points[0][1]) < 0.1) points.pop();
  if (points.length !== 4) return null;
  for (let i = 0; i < 4; i++) {
    const [a, b] = [points[i], points[(i + 1) % 4]];
    if (Math.min(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) > 0.1) return null;
  }
  const xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
// Printed tick boxes (0262 listening, 0410 Music): empty ruled squares, each
// with a line of text the nearest thing beside it on its row (an option letter,
// an option's words, or options whose boxes are ruled in a column at the
// right), set in a row or column of two or more of one size, are answer
// spaces, not artwork. Squares 8–30 pt across (the sampled boxes are 17 and
// 22 pt); no ink or text may lie inside a box (a ticked example keeps its
// figure) and no other drawing may cross or touch it (grid cells, parts of
// diagrams). Table cells are left to their table. The boxes' seqnos join
// `excluded`.
function answerBoxes(page, paths, images, boundaries, tables, excluded) {
  const candidates = [];
  for (const path of paths) {
    if (excluded.has(path.seqno)) continue;
    const box = ruledRectangle(path);
    if (!box) continue;
    const [w, h] = [box[2] - box[0], box[3] - box[1]];
    if (Math.min(w, h) < 8 || Math.max(w, h) > 30 || Math.abs(w - h) > 0.15 * Math.max(w, h)) continue;
    if (tables.some((table) => within(table.box, box, 1))) continue;
    const part = ownedAt(boundaries, centre(box)[1]);
    if (part) candidates.push({ path, box, part });
  }
  if (candidates.length < 2) return;
  const touches = (a, b) => a[0] <= b[2] + 1 && b[0] <= a[2] + 1 && a[1] <= b[3] + 1 && b[1] <= a[3] + 1;
  const encloses = (outer, inner) => outer[0] <= inner[0] - 1 && outer[1] <= inner[1] - 1 && inner[2] + 1 <= outer[2] && inner[3] + 1 <= outer[3];
  const allBlocks = [...new Set(boundaries.map(([, part]) => part).filter(Boolean))]
    .flatMap((part) => (part.blocks.get(page) ?? []).map((block) => [part, block]));
  const labelled = candidates.filter(({ path, box, part }) => {
    const h = box[3] - box[1];
    // Empty and standing alone: other drawings may only enclose it (a frame).
    if (paths.some((other) => other !== path && other.paint !== "endPath" && !excluded.has(other.seqno) &&
      (other.visibleBox ?? other.bbox) && touches(other.visibleBox ?? other.bbox, box) && !encloses(other.visibleBox ?? other.bbox, box)))
      return false;
    if (images.some((image) => image.visibleBox !== null && touches(image.visibleBox ?? image.bbox ?? [0, 0, 0, 0], box) &&
      !encloses(image.visibleBox ?? image.bbox, box)))
      return false;
    if (allBlocks.some(([, block]) => block.kind !== "response_space" && touches(block.box, [box[0] + 1, box[1] + 1, box[2] - 1, box[3] - 1]) &&
      !encloses(block.box, box)))
      return false;
    // The nearest block on the box's row, to its left or right, is a line of text.
    const y = centre(box)[1],
      row = (part.blocks.get(page) ?? []).filter((block) => block.box[1] <= y && y <= block.box[3]),
      nearest = (gap) => row.filter((block) => gap(block) >= 0).sort((a, b) => gap(a) - gap(b))[0];
    return [(block) => box[0] - block.box[2], (block) => block.box[0] - box[2]]
      .map(nearest)
      .some((block) => block?.kind === "text" && block.box[3] - block.box[1] <= 2 * h);
  });
  // A row or column of boxes of one size within one part.
  const aligned = (a, b) => a.part === b.part &&
    Math.abs(a.box[2] - a.box[0] - (b.box[2] - b.box[0])) <= 1 &&
    Math.abs(a.box[3] - a.box[1] - (b.box[3] - b.box[1])) <= 1 &&
    (Math.abs(a.box[0] - b.box[0]) <= 1 || Math.abs(a.box[1] - b.box[1]) <= 1);
  for (const item of labelled) {
    if (!labelled.some((other) => other !== item && aligned(item, other))) continue;
    item.part.blocks.get(page).push(newBlock("response_space", item.box, { response_shape: "box" }));
    excluded.add(item.path.seqno);
  }
}
// The outer letters of a displayed formula: an element symbol or group ("H",
// "CH₃") at the end of a bond, past the box of the figure's strokes, belongs to
// the figure that already owns two of its atoms.
function bondedAtoms(blocks, text, paths, excluded) {
  const atoms = blocks.filter((block) => block.kind === "text" && atomText((text.get(block) ?? "").trim()));
  const loose = atoms.filter((block) => !block.owner);
  if (!loose.length) return;
  for (const figure of blocks.filter((block) => block.kind === "figure" && atoms.filter((atom) => atom.owner === block).length >= 2)) {
    const ends = paths.filter((path) => path.paint === "stroke" && path.bbox && !excluded.has(path.seqno))
      .flatMap((path) => subpaths(path)).filter((points) => points.length === 2 && points.every((p) => within(figure.box, [...p, ...p], 1))).flat();
    for (const block of loose) {
      const [x0, y0, x1, y1] = block.box;
      if (!block.owner && ends.some(([x, y]) => x >= x0 - 4 && x <= x1 + 4 && y >= y0 - 4 && y <= y1 + 4)) block.owner = figure;
    }
  }
}
export function placeArtwork(
  page,
  evidence,
  boundaries,
  tables,
  excluded,
  windows = null,
  margin = null,
) {
  const parts = [
    ...new Set(boundaries.map(([, part]) => part).filter(Boolean)),
  ];
  for (const part of parts)
    if (!part.blocks.has(page)) part.blocks.set(page, []);
  windows ??= new Map(parts.map((part) => [part, figureWindows(part, page)]));
  excluded = new Set(excluded);
  inlineArrows(page, evidence.paths, boundaries, excluded);
  answerBoxes(page, evidence.paths, evidence.images, boundaries, tables, excluded);
  const pastMargin = axesPastMargin(evidence.paths);
  const graphics = new Map(parts.map((part) => [part, []])),
    leaders = new Map(parts.map((part) => [part, []]));
  for (const path of evidence.paths) {
    // Size artwork by what its clips leave visible.
    const box = path.visibleBox === undefined ? path.bbox : path.visibleBox;
    if (excluded.has(path.seqno) || path.paint === "endPath" || !box) continue;
    if (
      !(
        43 <= box[0] &&
        box[0] <= box[2] &&
        (box[2] <= 554 || pastMargin.has(path.seqno)) &&
        48 <= box[1] &&
        box[1] <= box[3] &&
        box[3] <= 788
      ) ||
      Math.max(box[2] - box[0], box[3] - box[1]) < 3 ||
      tables.some((table) => within(table.box, box, 1))
    )
      continue;
    const part = ownedAt(boundaries, centre(box)[1]);
    if (!part) continue;
    // The bar of a recognised stacked fraction belongs to its text; a longer
    // stroke passing behind the fraction (a tree's branch) does not.
    if (
      part.blocks.get(page).some(
        (block) =>
          within(block.box, box, 1) &&
          box[2] - box[0] <= block.box[2] - block.box[0] + 4 &&
          (part.formulas.get(block) ?? []).some((f) => f.latex.startsWith("\\frac")),
      )
    )
      continue;
    graphics.get(part).push([box, null]);
    if (
      path.paint === "stroke" &&
      path.segments.length >= 2 &&
      path.segments[0][0] === "M" &&
      path.segments.slice(1).every((segment) => segment[0] === "L")
    ) {
      // An open polyline leads from its first point to its last.
      const points = path.segments.map((segment) =>
        transformPoint(segment.slice(1), path.matrix),
      );
      leaders.get(part).push([points[0], points.at(-1)]);
    }
  }
  const images = evidence.images
    // A null box is an image hidden entirely by its clip.
    .filter((image) => image.kind !== "clipImageMask" && image.visibleBox !== null)
    .map((image) => ({
      ...image,
      bbox:
        image.visibleBox ??
        image.bbox ??
        transformBox([0, -image.height, image.width, 0], image.matrix),
    }));
  const answerTiles = new Set();
  for (const run of rasterAnswerLines(images)) {
    const box = union(run.map(([, bounds]) => bounds)),
      part = ownedAt(boundaries, centre(box)[1]);
    if (
      part &&
      box[1] >= 48 &&
      box[3] <= 788 &&
      (margin === null || box[2] < margin)
    ) {
      const blocks = part.blocks.get(page),
        space = newBlock("response_space", box, { response_shape: "dotted" }),
        y = centre(box)[1],
        row = blocks.filter(
          (block) =>
            block.kind === "text" && block.box[1] <= y && y <= block.box[3],
        ),
        text = (block) => (part.text_overrides.get(block) ?? "").trim(),
        // The nearest text on the row, before the space and after it.
        before = row
          .filter((block) => block.box[2] <= box[0] + 1)
          .sort((a, b) => b.box[2] - a.box[2])[0],
        after = row
          .filter((block) => block.box[0] >= box[2] - 1)
          .sort((a, b) => a.box[0] - b.box[0])[0];
      // As for a typed answer line: "w = ....... cm".
      if (before && isPromptText(text(before))) space.prompt = text(before);
      const unit = after && answerUnit(text(after));
      if (unit) space.unit = unit;
      blocks.push(space);
      for (const [index] of run) answerTiles.add(index);
    }
  }
  for (let index = 0; index < images.length; index++) {
    const image = images[index],
      box = image.bbox;
    if (answerTiles.has(index) || box[2] <= box[0] || box[3] <= box[1])
      continue;
    // An image read with the text (a fraction bar painted as an image) is
    // not drawn, so it is no figure either.
    if (excluded.has(image.seqno)) continue;
    // A rule painted as an image is the ruling of the table it lies in.
    if (ruleImage(image, false) && tables.some((table) => within(table.box, box, 1)))
      continue;
    const part = ownedAt(boundaries, centre(box)[1]);
    if (
      part &&
      box[1] >= 48 &&
      box[3] <= 788 &&
      (margin === null || box[2] < margin)
    )
      graphics.get(part).push([box, image]);
  }
  for (const part of parts) {
    let items = graphics.get(part);
    const blocks = part.blocks.get(page),
      text = blocks
        .map((block) => part.text_overrides.get(block) ?? "")
        .join(" ");
    if (items.length && matchRequest.test(text)) {
      let box = union(items.map(([bounds]) => bounds));
      const headings = blocks.filter(
        (block) =>
          block.kind === "text" &&
          !block.owner &&
          block.box[3] <= box[1] &&
          box[1] - block.box[3] <= 3 * (block.box[3] - block.box[1]) &&
          box[0] <= centre(block.box)[0] &&
          centre(block.box)[0] <= box[2] &&
          part.text_overrides.get(block) &&
          !/[.?:]$/.test(part.text_overrides.get(block)),
      );
      if (headings.length)
        box = union([box, ...headings.map((block) => block.box)]);
      storeGroup(
        part,
        page,
        box,
        items.map(([, image]) => image),
        "matching",
      );
      continue;
    }
    for (const [top, bottom, kind] of windows.get(part)) {
      const panels = items.filter(
        ([box]) => top <= centre(box)[1] && centre(box)[1] <= bottom,
      );
      items = items.filter(
        ([box]) => !(top <= centre(box)[1] && centre(box)[1] <= bottom),
      );
      const withinWindow = part.blocks
        .get(page)
        .filter(
          (block) =>
            block.kind === "text" &&
            top <= centre(block.box)[1] &&
            centre(block.box)[1] < bottom &&
            (part.text_overrides.get(block) ?? "").length < 50,
        );
      if (
        !panels.length &&
        !withinWindow.some((block) =>
          /^[A-Z][a-z]?(?:\s+[-–=]\s+[A-Z][a-z]?)+$/.test(
            part.text_overrides.get(block) ?? "",
          ),
        )
      )
        continue;
      let area = union([
        ...panels.map(([box]) => box),
        ...withinWindow.map((block) => block.box),
      ]);
      const blanks = part.blocks
        .get(page)
        .filter(
          (block) =>
            block.kind === "response_space" &&
            block.response_shape !== "box" &&
            top <= centre(block.box)[1] &&
            centre(block.box)[1] < bottom &&
            gaps(area, block.box).every((gap) => gap <= 5),
        );
      if (blanks.length)
        area = union([area, ...blanks.map((block) => block.box)]);
      else if (
        panels.length &&
        withinWindow.length === 1 &&
        area[2] - area[0] < 15 &&
        top > 48 &&
        bottom - top > 2 * (area[3] - area[1]) &&
        /\bcomplete\b/i.test(text)
      )
        area = [area[0], top, area[2], bottom];
      const owner = storeGroup(
        part,
        page,
        area,
        panels.map(([, image]) => image),
        kind,
        kind === "figure" ? leaders.get(part) : [],
      );
      for (const blank of blanks) blank.owner = owner;
    }
    const prompts = part.blocks
      .get(page)
      .filter(
        (block) =>
          block.kind === "text" &&
          /\bcomplete (?:the |this )(?:word equation|diagram)\b/i.test(
            part.text_overrides.get(block) ?? "",
          ),
      );
    if (
      prompts.length &&
      items.length &&
      !tables.some((table) => table.part === part) &&
      !windows.get(part).length
    ) {
      const start = prompts.at(-1).box[3],
        panels = items.filter(([box]) => box[1] >= start);
      const blanks = part.blocks
        .get(page)
        .filter(
          (block) =>
            block.kind === "response_space" &&
            block.response_shape !== "box" &&
            block.box[1] >= start,
        );
      if (blanks.length >= 2 && panels.length >= 2) {
        let area = union([
          ...panels.map(([box]) => box),
          ...blanks.map((block) => block.box),
        ]);
        const labels = part.blocks
          .get(page)
          .filter(
            (block) =>
              block.kind === "text" &&
              block.box[1] >= start &&
              (part.text_overrides.get(block) ?? "").length < 30 &&
              area[1] - 40 <= centre(block.box)[1] &&
              centre(block.box)[1] <= area[3],
          );
        const prose = part.blocks
          .get(page)
          .some(
            (block) =>
              block.kind === "text" &&
              area[1] <= centre(block.box)[1] &&
              centre(block.box)[1] <= area[3] &&
              ((part.text_overrides.get(block) ?? "").length >= 30 ||
                /[.?]$/.test(part.text_overrides.get(block) ?? "")),
          );
        if (
          !prose &&
          labels.some((block) =>
            ["+", "×", "="].includes(part.text_overrides.get(block)),
          )
        ) {
          area = union([area, ...labels.map((block) => block.box)]);
          const owner = storeGroup(
            part,
            page,
            area,
            panels.map(([, image]) => image),
            "figure",
            leaders.get(part),
          );
          for (const component of [...blanks, ...labels])
            component.owner = owner;
          items = items.filter(([box]) => box[1] < start);
        }
      }
    }
    // A probability tree is one figure: its forks, printed apart with the
    // outcomes between them, those outcomes and the headings over it.
    const loose = () => part.blocks.get(page).filter((block) => block.kind === "text" && !block.owner)
      .map((block) => ({ box: block.box, text: (part.text_overrides.get(block) ?? "").trim() })).filter(({ text }) => text);
    for (const found of items.length ? probabilityTrees(evidence.paths, excluded) : []) {
      const branches = found.forks.flatMap(({ branches }) => branches.map(({ path }) => path.visibleBox ?? path.bbox));
      if (!branches.every((box) => items.some(([other]) => other === box))) continue;
      const area = treeArea(found, loose(), part.blocks.get(page).filter(({ kind }) => kind === "response_space")), held = items.filter(([box]) => within(area, box, 1));
      items = items.filter((item) => !held.includes(item));
      const owner = storeGroup(part, page, area, held.map(([, image]) => image), "figure", leaders.get(part));
      // Fractions printed on its branches are its labels too.
      for (const block of part.blocks.get(page))
        if (block.kind === "equation" && !block.owner && within(area, block.box)) block.owner = owner;
    }
    const groups = visualGroups(items).map(([box, members]) => [[...box], members]);
    // An arrow drawn just over or under a figure (a velocity's, whose label
    // is read as text) is part of it, too flat to be a figure of its own.
    for (const small of [...groups]) {
      const [x0, y0, x1, y1] = small[0], mid = (y0 + y1) / 2;
      if (y1 - y0 >= 8 || x1 - x0 < 12 || inlineArtwork(small[0], part.blocks.get(page)) || !evidence.paths.some((path) => /fill/i.test(path.paint ?? "") && path.bbox &&
          within(small[0], path.bbox, 1) && path.bbox[3] - path.bbox[1] >= 2 && path.bbox[2] - path.bbox[0] <= 10 && Math.abs((path.bbox[1] + path.bbox[3]) / 2 - mid) < 1 &&
          (path.bbox[0] - x0 < 1.5 || x1 - path.bbox[2] < 1.5))) continue;
      const host = groups.filter(([box]) => box !== small[0] && box[3] - box[1] >= 8 && box[0] <= x0 && x1 <= box[2] && Math.max(box[1] - y1, y0 - box[3]) <= 30)
        .sort(([a], [b]) => Math.max(a[1] - y1, y0 - a[3]) - Math.max(b[1] - y1, y0 - b[3]))[0];
      if (!host) continue;
      host[0] = union([host[0], small[0]]);
      host[1] = [...host[1], ...small[1]];
      groups.splice(groups.indexOf(small), 1);
    }
    // The two sides of an equation of displayed formulae, either side of its arrow.
    const pictured = ([, members]) => members.some(Boolean);
    for (const group of groups.filter((one) => !pictured(one) && one[0][3] - one[0][1] >= 8)) {
      if (!groups.includes(group)) continue;
      const row = equationRow(group[0], loose(), groups.filter((one) => one !== group && !pictured(one)).map((one) => ({ group: one, box: one[0] })));
      if (!row?.found.some(({ text }) => /[→⟶⇌]/.test(text ?? ""))) continue;
      group[0] = row.box;
      for (const { group: other } of row.found) if (other) { group[1] = [...group[1], ...other[1]]; groups.splice(groups.indexOf(other), 1); }
    }
    for (const [box, members] of groups) {
      if (
        box[2] - box[0] < 12 ||
        (box[3] - box[1] < 8 && !inlineArtwork(box, part.blocks.get(page)))
      )
        continue;
      storeGroup(part, page, box, members, "figure", leaders.get(part));
    }
  }
  for (const part of parts)
    bondedAtoms(part.blocks.get(page), part.text_overrides, evidence.paths, excluded);
  for (const part of parts)
    linkScaleNotes(part.blocks.get(page), part.text_overrides);
}
