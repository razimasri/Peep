// Numeric notation rules ported from written_notation.py at 1ba451e.
// This is an executable subset, not a claim that page_notation is complete.
import { centre, union, transformPoint } from "./geometry.js";
const normalize = (line) =>
  line.spans
    .map((span) => span.decoded_text ?? span.text)
    .join("")
    .trim();
const numeric = /^[+−-]?\s*\d(?:\s*\d)*$/;
const digitsOnly = /^\d(?:\s*\d)*$/;
const formulaText = /^[+\-−]?\d+(?:[+\-−×÷]\d+)*$/;
const latexOperators = (text) =>
  text
    .replaceAll("−", "-")
    .replaceAll("×", " \\times ")
    .replaceAll("÷", " \\div ");

function recordMath(
  part,
  page,
  box,
  ids,
  text,
  latex,
  font = "Arial",
  size = 11,
) {
  const block = {
    kind: "equation",
    box,
    lines: [...new Set(ids)],
    choice: null,
    owner: null,
  };
  part.blocks.get(page).push(block);
  part.text_overrides.set(block, text);
  part.formulas.set(block, [
    {
      start: 0,
      end: Array.from(text).length,
      latex,
      box,
      font_family: font,
      font_size: size,
    },
  ]);
  return block;
}
function removeBlocks(part, blocks, consumed) {
  const removed = new Set(consumed);
  blocks.splice(
    0,
    blocks.length,
    ...blocks.filter((block) => !removed.has(block)),
  );
  for (const block of consumed) {
    part.text_overrides.delete(block);
    part.formulas.delete(block);
  }
}
function rules(paths) {
  return paths.flatMap((path) => {
    if (
      path.paint !== "stroke" ||
      path.segments.length !== 2 ||
      path.segments[0][0] !== "M" ||
      path.segments[1][0] !== "L"
    )
      return [];
    const points = path.segments.map((segment) =>
      transformPoint(segment.slice(1), path.matrix),
    );
    return [
      { seqno: path.seqno, box: union(points.map(([x, y]) => [x, y, x, y])) },
    ];
  });
}
export function columnArithmetic(page, lines, parts, paths, raw) {
  const excluded = new Set(),
    strokes = rules(paths);
  for (const part of parts) {
    const blocks = part.blocks.get(page) ?? [];
    const candidates = blocks.filter(
      (block) =>
        block.kind === "text" &&
        !block.owner &&
        block.lines.length === 1 &&
        numeric.test((part.text_overrides.get(block) ?? "").trim()),
    );
    for (const lower of candidates) {
      if (!blocks.includes(lower)) continue;
      const value = part.text_overrides.get(lower).trim();
      if (!/^[+−-]/.test(value)) continue;
      const line = lines[lower.lines[0]],
        size = Math.max(...line.spans.map((span) => span.size));
      const lowerDigits = (raw[lower.lines[0]] ?? []).filter((glyph) =>
        /^\d$/.test(glyph.c),
      );
      if (!lowerDigits.length) continue;
      const uppers = candidates.filter((upper) => {
        if (
          upper === lower ||
          !blocks.includes(upper) ||
          !digitsOnly.test(part.text_overrides.get(upper).trim()) ||
          lower.box[1] - upper.box[3] < 0 ||
          lower.box[1] - upper.box[3] > size
        )
          return false;
        const digits = (raw[upper.lines[0]] ?? []).filter((glyph) =>
          /^\d$/.test(glyph.c),
        );
        if (!digits.length) return false;
        const count = Math.min(digits.length, lowerDigits.length);
        return digits
          .slice(-count)
          .every(
            (glyph, index) =>
              Math.abs(
                glyph.origin[0] - lowerDigits.slice(-count)[index].origin[0],
              ) <=
              size * 0.2,
          );
      });
      if (uppers.length !== 1) continue;
      const upper = uppers[0],
        box = union([upper.box, lower.box]);
      const bars = strokes.filter(
        (path) =>
          Math.abs(path.box[3] - path.box[1]) <= 1 &&
          path.box[1] - lower.box[3] >= 0 &&
          path.box[1] - lower.box[3] <= size &&
          Math.abs(path.box[0] - box[0]) <= size &&
          Math.abs(path.box[2] - box[2]) <= size,
      );
      if (
        bars.length !== 1 ||
        blocks.some(
          (block) =>
            block !== upper &&
            block !== lower &&
            ["text", "equation"].includes(block.kind) &&
            box[0] < centre(block.box)[0] &&
            centre(block.box)[0] < box[2] &&
            box[1] < centre(block.box)[1] &&
            centre(block.box)[1] < box[3],
        )
      )
        continue;
      const top = part.text_overrides.get(upper).replace(/\s+/g, "");
      const bottom = value.replace(/\s+/g, "").replaceAll("−", "-");
      const columns = Math.max(top.length, bottom.length - 1);
      const topRow = ["", ...Array(columns - top.length).fill(""), ...top].join(
        " & ",
      );
      const bottomRow = [
        bottom[0],
        ...Array(columns - bottom.length + 1).fill(""),
        ...bottom.slice(1),
      ].join(" & ");
      const latex =
        "\\begin{array}{r" +
        "c".repeat(columns) +
        "}" +
        topRow +
        "\\\\" +
        bottomRow +
        "\\\\\\hline\\end{array}";
      const ids = [...upper.lines, ...lower.lines];
      removeBlocks(part, blocks, [upper, lower]);
      recordMath(
        part,
        page,
        union([box, bars[0].box]),
        ids,
        top + "\n" + bottom,
        latex,
        line.spans[0].font,
        size,
      );
      excluded.add(bars[0].seqno);
    }
  }
  return excluded;
}
function proseFraction(part, blocks, lines, bar) {
  const above = [],
    below = [];
  for (const block of blocks) {
    if (
      block.kind !== "text" ||
      block.owner ||
      block.lines.length !== 1 ||
      part.formulas.has(block) ||
      block.box[1] > bar[1] ||
      block.box[3] < bar[1]
    )
      continue;
    const spans = lines[block.lines[0]].spans;
    if (spans.length !== 2) continue;
    const value = (part.text_overrides.get(block) ?? "").trim();
    for (const [number, neighbour] of [spans, [...spans].reverse()]) {
      const digits = number.text.trim(),
        box = number.bbox;
      if (
        !/^\d+$/.test(digits) ||
        number.size >= 0.85 * neighbour.size ||
        box[0] < bar[0] - 1 ||
        box[0] >= box[2] ||
        box[2] > bar[2] + 1 ||
        Math.abs(centre(box)[0] - centre(bar)[0]) >= number.size * 0.25
      )
        continue;
      const y = number.origin[1];
      if (
        bar[1] - number.size < y &&
        y < bar[1] &&
        number === spans[0] &&
        /^\d+\s*[.,;:!?]$/.test(value)
      ) {
        above.push([block, number, digits, value.at(-1)]);
      }
      if (
        bar[3] < y &&
        y < bar[3] + number.size * 1.5 &&
        number === spans[1] &&
        value.endsWith(digits) &&
        /\p{L}\s+$/u.test(value.slice(0, -digits.length))
      )
        below.push([block, number, digits, value.slice(0, -digits.length)]);
    }
  }
  if (above.length !== 1 || below.length !== 1) return false;
  const [tail, top, numerator, punctuation] = above[0],
    [base, bottom, denominator, prefix] = below[0];
  const fraction = numerator + "/" + denominator,
    area = union([top.bbox, bottom.bbox, bar]);
  base.box = union([base.box, tail.box]);
  base.lines.push(...tail.lines);
  removeBlocks(part, blocks, [tail]);
  part.text_overrides.set(base, prefix + fraction + punctuation);
  part.formulas.set(base, [
    {
      start: Array.from(prefix).length,
      end: Array.from(prefix + fraction).length,
      latex: "\\frac{" + numerator + "}{" + denominator + "}",
      box: area,
      font_family: top.font,
      font_size: top.size,
    },
  ]);
  return true;
}
export function stackedNumericFractions(page, lines, parts, paths) {
  const excluded = new Set();
  // Straight-rule subset; curved or filled bars need the full drawing adapter.
  for (const path of rules(paths)) {
    const box = path.box,
      width = box[2] - box[0],
      height = box[3] - box[1];
    if (width < 4 || height > 1.5 || width < 6 * Math.max(height, 0.1))
      continue;
    for (const part of parts) {
      const blocks = part.blocks.get(page) ?? [];
      if (proseFraction(part, blocks, lines, box)) {
        excluded.add(path.seqno);
        break;
      }
      const rows = [[], []];
      for (const block of blocks) {
        if (block.kind !== "text" || block.owner || block.lines.length !== 1)
          continue;
        const value = (part.text_overrides.get(block) ?? "").trim();
        if (
          !/^[\d+\-−×÷().]+$/.test(value) ||
          centre(block.box)[0] < box[0] - 1 ||
          centre(block.box)[0] > box[2] + 1
        )
          continue;
        const span = lines[block.lines[0]].spans[0],
          baseline = span.origin[1],
          size = span.size;
        if (box[1] - size * 1.5 <= baseline && baseline < box[1])
          rows[0].push(block);
        else if (box[3] < baseline && baseline <= box[3] + size * 1.5)
          rows[1].push(block);
      }
      for (const row of rows) row.sort((a, b) => a.box[0] - b.box[0]);
      const values = rows.map((row) =>
        row.map((block) => part.text_overrides.get(block).trim()).join(""),
      );
      if (!values.every((value) => /\d/.test(value) && formulaText.test(value)))
        continue;
      const consumed = rows.flat(),
        ids = consumed.flatMap((block) => block.lines);
      const size = Math.max(...ids.map((id) => lines[id].spans[0].size));
      const bounds = union([box, ...consumed.map((block) => block.box)]);
      removeBlocks(part, blocks, consumed);
      recordMath(
        part,
        page,
        bounds,
        ids,
        values.join("/"),
        "\\frac{" +
          latexOperators(values[0]) +
          "}{" +
          latexOperators(values[1]) +
          "}",
        "Arial",
        size,
      );
      excluded.add(path.seqno);
      break;
    }
  }
  return excluded;
}
export function splitArithmetic(page, lines, parts, raw) {
  for (const part of parts) {
    const blocks = part.blocks.get(page) ?? [],
      rows = new Map();
    for (const block of blocks) {
      if (block.kind !== "text" || block.owner || block.lines.length !== 1)
        continue;
      const line = lines[block.lines[0]],
        value = (part.text_overrides.get(block) ?? "").trim();
      if (value !== normalize(line) || !/^[\d+\-−×÷\s]+$/.test(value)) continue;
      const baseline = Math.round(line.spans[0].origin[1] * 10) / 10;
      if (
        !line.spans.every(
          (span) => Math.round(span.origin[1] * 10) / 10 === baseline,
        )
      )
        continue;
      if (!rows.has(baseline)) rows.set(baseline, []);
      rows.get(baseline).push(block);
    }
    for (const row of rows.values()) {
      if (row.length < 3) continue;
      const bounds = union(row.map((block) => block.box));
      if (
        blocks.some(
          (block) =>
            ["text", "equation"].includes(block.kind) &&
            !row.includes(block) &&
            bounds[0] < centre(block.box)[0] &&
            centre(block.box)[0] < bounds[2] &&
            bounds[1] < centre(block.box)[1] &&
            centre(block.box)[1] < bounds[3],
        )
      )
        continue;
      const spans = row
        .flatMap((block) => {
          const line = lines[block.lines[0]],
            anchors = raw[block.lines[0]];
          return anchors?.length
            ? anchors
                .filter((g) => g.c.trim())
                .map((g) => ({
                  text: g.c,
                  decoded_text: g.c,
                  bbox: g.bbox,
                  origin: g.origin,
                  font: line.spans[0].font,
                  size: line.spans[0].size,
                }))
            : line.spans.filter((span) => span.text.trim());
        })
        .sort((a, b) => a.origin[0] - b.origin[0]);
      const size = Math.max(...spans.map((span) => span.size));
      if (
        spans
          .slice(1)
          .some(
            (span, index) => span.bbox[0] - spans[index].bbox[2] > size * 0.6,
          )
      )
        continue;
      const text = spans
        .map((span) => normalize({ spans: [span] }))
        .join("")
        .replaceAll("-", "−");
      if (!/^[+−]?\d+(?:[+−×÷][+−]?\d+)+$/.test(text) || !/[×÷]/.test(text))
        continue;
      const ids = row.map((block) => block.lines[0]);
      removeBlocks(part, blocks, row);
      recordMath(
        part,
        page,
        bounds,
        ids,
        text,
        latexOperators(text),
        spans[0].font,
        size,
      );
    }
  }
}
