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
const gaps = (a, b) => [
  Math.max(a[0] - b[2], b[0] - a[2], 0),
  Math.max(a[1] - b[3], b[1] - a[3], 0),
];
const matchRequest = /\b(?:draw (?:one )?lines? from each|match each)\b/i;
const caption = /^Fig(?:ure)?\.?\s+\d+(?:\.\d+)+$/i;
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
        ].some(
          ([near, far]) =>
            top <= near[1] &&
            near[1] <= bottom &&
            Math.min(Math.abs(near[0] - left), Math.abs(near[0] - right)) <=
              height / 2 &&
            !(left <= far[0] && far[0] <= right),
        )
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
function numberLineLabels(box, blocks, text) {
  const [left, top, right, bottom] = box;
  if (right - left < 5 * Math.max(bottom - top, 1)) return [];
  const candidates = blocks
    .filter((block) => {
      const height = block.box[3] - block.box[1],
        x = centre(block.box)[0];
      return (
        block.kind === "text" &&
        !block.owner &&
        height > 0 &&
        left <= x &&
        x <= right &&
        0 <= block.box[1] - bottom &&
        block.box[1] - bottom <= height &&
        /^[−+\-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test((text.get(block) ?? "").trim())
      );
    })
    .sort((a, b) => centre(a.box)[0] - centre(b.box)[0]);
  if (candidates.length < 3) return [];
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
  return Math.min(...steps) <= height * 0.5 ||
    Math.max(...steps) > Math.min(...steps) * 1.3
    ? []
    : candidates;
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
    const decision =
      /^(?:[\d\s.+*/<>=!()−–-]+|"[^"\r\n]{1,30}"|'[^'\r\n]{1,30}')\s*\?$/.test(
        value,
      );
    if (
      block.kind === "text" &&
      value.length <= 62 &&
      (!/[?:]$/.test(value) || decision) &&
      !caption.test(value)
    ) {
      if (within(box, block.box, 4)) block.owner = owner;
      else if (!block.owner && !value.endsWith(".")) candidates.push(block);
    }
  }
  for (const label of leaderLabels(candidates, box, leaders))
    label.owner = owner;
  for (const label of numberLineLabels(box, blocks, part.text_overrides))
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
  const graphics = new Map(parts.map((part) => [part, []])),
    leaders = new Map(parts.map((part) => [part, []]));
  for (const path of evidence.paths) {
    if (excluded.has(path.seqno) || path.paint === "endPath" || !path.bbox)
      continue;
    const box = path.bbox;
    if (
      !(
        43 <= box[0] &&
        box[0] <= box[2] &&
        box[2] <= 554 &&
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
    graphics.get(part).push([box, null]);
    if (
      path.paint === "stroke" &&
      path.segments.length === 2 &&
      path.segments[0][0] === "M" &&
      path.segments[1][0] === "L"
    ) {
      leaders
        .get(part)
        .push(
          path.segments.map((segment) =>
            transformPoint(segment.slice(1), path.matrix),
          ),
        );
    }
  }
  const images = evidence.images
    .filter((image) => image.kind !== "clipImageMask")
    .map((image) => ({
      ...image,
      bbox:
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
      part.blocks
        .get(page)
        .push(newBlock("response_space", box, { response_shape: "dotted" }));
      for (const [index] of run) answerTiles.add(index);
    }
  }
  for (let index = 0; index < images.length; index++) {
    const image = images[index],
      box = image.bbox;
    if (answerTiles.has(index) || box[2] <= box[0] || box[3] <= box[1])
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
          );
          for (const component of [...blanks, ...labels])
            component.owner = owner;
          items = items.filter(([box]) => box[1] < start);
        }
      }
    }
    for (const [box, members] of visualGroups(items)) {
      if (
        box[2] - box[0] < 12 ||
        (box[3] - box[1] < 8 && !inlineArtwork(box, part.blocks.get(page)))
      )
        continue;
      storeGroup(part, page, box, members, "figure", leaders.get(part));
    }
  }
  for (const part of parts)
    linkScaleNotes(part.blocks.get(page), part.text_overrides);
}
