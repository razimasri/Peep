// Table/grid ownership rules ported from written_layout.py at 1ba451e.
// Candidates come from the ported detector, never a second PDF parser.
import { centre, union, within, transformPoint } from "./geometry.js";
import { fractionLatex } from "./fractions.js";
import { boldCells, textRuns } from "./text-styles.js";
import { tableInk } from "./tables.js";
import { tableScripts } from "./inline-math.js";
import { stackedHeading } from "./mcq-tables.js";
import { superscript } from "./scripts.js";
import { cellFraction } from "./written-display.js";
const normalize = (line) =>
  line.spans
    .map((span) => span.decoded_text ?? span.text)
    .join("")
    .trim();
const gaps = (a, b) => [
  Math.max(a[0] - b[2], b[0] - a[2], 0),
  Math.max(a[1] - b[3], b[1] - a[3], 0),
];
export function ownedAt(boundaries, y) {
  return [...boundaries].reverse().find(([top]) => top <= y + 1.5)?.[1] ?? null;
}
// The next line of an unfinished sentence: same left edge, ordinary line spacing.
const continuesProse = (previous, block) => {
  const height = block.box[3] - block.box[1];
  return (
    Math.abs(block.box[0] - previous.box[0]) <= 2 &&
    block.box[1] > previous.box[1] + height * 0.5 &&
    block.box[1] - previous.box[3] <= height * 0.25
  );
};
export function figureWindows(part, page) {
  let lower = 48,
    preceding = "",
    unfinished = null;
  const windows = [];
  for (const block of [...(part.blocks.get(page) ?? [])].sort(
    (a, b) => a.box[1] - b.box[1],
  )) {
    const value = part.text_overrides.get(block) ?? "";
    if (/^Fig(?:ure)?\.?\s+\d+(?:\.\d+)+$/i.test(value)) {
      windows.push([
        lower,
        block.box[1],
        /\b(?:graph|reaction pathway diagram)\b/i.test(preceding)
          ? "graph"
          : "figure",
      ]);
      lower = block.box[3];
      preceding = "";
      unfinished = null;
    } else if (
      block.kind === "text" &&
      (/[.:]$/.test(value) || value.length > 75) &&
      // The heading of a key beside a graph, whose own words go on lower to its left, stands in the figure.
      !(/^key:$/i.test(value.trim()) && (part.blocks.get(page) ?? []).some((other) => other.kind === "text" && other.box[2] < block.box[0] && other.box[1] > block.box[3] && other.box[1] - block.box[3] < 100 &&
        (part.text_overrides.get(other) ?? "").length <= 30)) &&
      !/^\d+(?:\.\d+)?\s*[kmuµ]?V\s+(?:a\.c\.|d\.c\.)$/i.test(value)
    ) {
      lower = Math.max(lower, block.box[3]);
      preceding = value;
      unfinished = /[.:?]$/.test(value) ? null : block;
    } else if (
      block.kind === "text" &&
      unfinished &&
      continuesProse(unfinished, block)
    ) {
      // A wrapped sentence can end in a short line without punctuation.
      lower = Math.max(lower, block.box[3]);
      preceding += " " + value;
      unfinished = /\?$/.test(value) ? null : block;
    }
  }
  return windows;
}
export function coordinateGrid(box, rows, blocks, text) {
  if (rows.length < 3 || Math.max(0, ...rows.map((row) => row.length)) < 3)
    return false;
  const cells = rows.flat();
  if (
    cells.filter((cell) => String(cell || "").trim()).length >
    cells.length / 2
  )
    return false;
  const nearby = blocks
    .filter((block) => {
      if (block.kind !== "text" || block.owner) return false;
      const height = block.box[3] - block.box[1],
        [dx, dy] = gaps(box, block.box);
      return height > 0 && dx <= 2 * height && dy <= 2 * height;
    })
    .map((block) => [
      block,
      (text.get(block) ?? "").trim(),
      block.box[3] - block.box[1],
    ]);
  const [left, top, right, bottom] = box;
  const xAxis = nearby.some(
    ([block, value, height]) =>
      // An axis through the grid has its label at its own height (the Re
      // of an Argand diagram whose real axis crosses the top third).
      (value === "x" || value === "Re") &&
      block.box[0] >= right - height &&
      (Math.abs(centre(block.box)[1] - bottom) <= 2 * height ||
        (block.box[0] >= right && centre(block.box)[1] >= top && centre(block.box)[1] <= bottom)),
  );
  const yAxis = nearby.some(
    ([block, value, height]) =>
      (value === "y" || value === "Im") &&
      block.box[3] <= top + height &&
      left <= centre(block.box)[0] &&
      centre(block.box)[0] <= right,
  );
  const ticks = nearby.filter(([, value]) =>
    /^[−–+\-]?\s*\d+(?:\.\d+)?$/.test(value),
  );
  return xAxis && yAxis && ticks.length >= 3;
}
export function lineSegments(path) {
  let current, first;
  const result = [];
  for (const [op, ...values] of path.segments) {
    if (op === "M") current = first = transformPoint(values, path.matrix);
    else if (op === "L" && current) {
      const next = transformPoint(values, path.matrix);
      result.push([current, next]);
      current = next;
    } else if (op === "Z" && current && first) {
      result.push([current, first]);
      current = first;
    } else if (op === "C" || op === "Q")
      current = transformPoint(values.slice(-2), path.matrix);
  }
  return result;
}
export function illustratedGrid(table, rows, paths, excluded) {
  if (
    rows.flat().some((value) => (value ?? "").trim()) ||
    table.cells.length < 2
  )
    return false;
  const [left, top, right, bottom] = table.bbox;
  for (const path of paths) {
    if (excluded.has(path.seqno) || !path.bbox) continue;
    const bounds = path.bbox;
    if (
      !(
        left - 1 <= bounds[0] &&
        bounds[0] <= bounds[2] &&
        bounds[2] <= right + 1 &&
        top - 1 <= bounds[1] &&
        bounds[1] <= bounds[3] &&
        bounds[3] <= bottom + 1
      )
    )
      continue;
    if (
      lineSegments(path).some(
        ([a, b]) => Math.min(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) > 1,
      )
    )
      return true;
    if (!/fill/i.test(path.paint) || !/^#[0-9a-f]{6}$/i.test(path.fill ?? ""))
      continue;
    const channels = path.fill
      .slice(1)
      .match(/../g)
      .map((value) => Number.parseInt(value, 16) / 255);
    if (Math.min(...channels) >= 0.99) continue;
    for (const cell of table.cells) {
      const tolerance = 0.1 * Math.min(cell[2] - cell[0], cell[3] - cell[1]);
      if (
        bounds.every(
          (value, index) => Math.abs(value - cell[index]) <= tolerance,
        )
      )
        return true;
    }
  }
  return false;
}
function gridLabels(box, blocks, text) {
  const [left, top, right, bottom] = box,
    ticks = [];
  const candidates = blocks.filter(
    (block) => block.kind === "text" && !block.owner,
  );
  for (const block of candidates) {
    const value = (text.get(block) ?? "").trim(),
      [x0, y0, x1, y1] = block.box;
    const height = y1 - y0,
      [x, y] = centre(block.box);
    if (!/^[−+\-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) || height <= 0)
      continue;
    if (
      (0 <= left - x1 &&
        left - x1 <= height &&
        top - height <= y &&
        y <= bottom + height) ||
      (left - height <= x &&
        x <= right + height &&
        0 <= y0 - bottom &&
        y0 - bottom <= height)
    )
      ticks.push(block);
  }
  if (ticks.length < 2) return [];
  const labels = [...ticks],
    leftTicks = ticks.filter((block) => block.box[2] <= left);
  for (const block of candidates) {
    if (labels.includes(block)) continue;
    const value = (text.get(block) ?? "").trim(),
      [x0, y0, x1, y1] = block.box;
    const height = y1 - y0,
      [x, y] = centre(block.box);
    // The scale's numbers may be one long run, a turned title be long.
    const numbers = /^[−+\-]?\d[\d.]*(?:\s+[−+\-]?\d[\d.]*)+$/.test(value), turned = height > 2 * (x1 - x0);
    if (!value || value.length > (numbers ? Infinity : turned ? 62 : 35) || /[?.:]$/.test(value) || height <= 0)
      continue;
    const tickLeft = Math.min(...leftTicks.map((tick) => tick.box[0]));
    const leftTitle =
      leftTicks.length &&
      x1 <= tickLeft &&
      tickLeft - x1 <= 2 * height &&
      Math.abs(y - (top + bottom) / 2) <= 2 * height;
    const bottomTitle =
      left <= x && x <= right && 0 <= y0 - bottom && y0 - bottom <= 2 * height;
    // Words naming a level line at its end.
    const beside = /^\p{L}{3}[\p{L} ]*$/u.test(value) && height <= 20 && 0 <= x0 - right && x0 - right <= height && top <= y && y <= bottom;
    if (leftTitle || bottomTitle || beside) labels.push(block);
  }
  const pending = [...labels];
  while (pending.length) {
    const label = pending.pop(),
      height = label.box[3] - label.box[1];
    if (height <= 0 || label.box[2] > left) continue;
    for (const block of candidates) {
      const value = (text.get(block) ?? "").trim(),
        difference = centre(block.box)[1] - centre(label.box)[1];
      if (
        !labels.includes(block) &&
        value &&
        value.length <= 35 &&
        !/[?.:]$/.test(value) &&
        Math.abs(block.box[0] - label.box[0]) <= height * 0.3 &&
        0 < difference &&
        difference <= height * 1.5 &&
        block.box[2] <= left
      ) {
        labels.push(block);
        pending.push(block);
      }
    }
  }
  return labels;
}
// The lines of a cell in the rows they are printed in.
function printedRows(own) {
  const rows = [];
  for (const line of [...own].sort((a, b) => centre(a.bbox)[1] - centre(b.bbox)[1])) {
    const row = rows.at(-1), middle = centre(line.bbox)[1];
    if (row && Math.abs(middle - row.middle) <= 0.5 * Math.min(row.height, line.bbox[3] - line.bbox[1]))
      row.lines.push(line);
    else rows.push({ middle, height: line.bbox[3] - line.bbox[1], lines: [line] });
  }
  return rows;
}
// Whether words stand apart in a row of a cell, as in columns of their own:
// its text keeps the words but not their places.
const spacedOut = (own) => printedRows(own).some(({ height, lines }) => lines.sort((a, b) => a.bbox[0] - b.bbox[0])
  .some((line, k) => k && line.bbox[0] - lines[k - 1].bbox[2] > 1.5 * height));
const mixedSizes = (own) => {
  const sizes = own.flatMap((line) => line.spans)
    // (A × or ÷ is never a script: some fonts set it a sixth smaller.)
    .filter((span) => !/^\s*(?:[×÷]\s*)?$/.test(String(span.decoded_text ?? span.text ?? "")) && span.size > 0)
    .map((span) => span.size);
  return sizes.length > 0 && Math.min(...sizes) < 0.85 * Math.max(...sizes);
};
// A cell's text from the decoded page lines inside it (glyph identity has
// fixed ligatures and symbols there; the detector reads raw glyphs), rows
// joined by "\n", same-row lines by a space. Null keeps the detector text: no
// line inside, a line crossing the cell edge, or lines in mixed sizes
// (scripts, which the detector flattens and this does not rebuild).
function decodedCellText(cell, inside) {
  const slack = 1.5,
    crosses = (box) =>
      box[0] < cell[2] && box[2] > cell[0] && box[1] < cell[3] && box[3] > cell[1] &&
      (box[0] < cell[0] - slack || box[2] > cell[2] + slack ||
        box[1] < cell[1] - slack || box[3] > cell[3] + slack);
  if (inside.some((line) => crosses(line.bbox))) return null;
  const own = inside.filter((line) => within(cell, line.bbox) && normalize(line));
  if (!own.length || mixedSizes(own)) return null;
  const rows = printedRows(own);
  // Digits set as lines of their own, each against the last (the 3 and the
  // 5 of "30 < t ⩽ 35"), are one number, as are a sign that opens the row and
  // the digits set against it.
  const tight = (a, b, first) => (/\d$/.test(normalize(a)) || (first && /^[-−–]$/.test(normalize(a)))) && /^\d/.test(normalize(b)) &&
    Math.abs(b.bbox[0] - a.bbox[2]) < 0.1 * Math.max(...a.spans.map((span) => span.size), 0);
  return rows
    .map((row) => row.lines.sort((a, b) => a.bbox[0] - b.bbox[0])
      .map((line, k, all) => (k && !tight(all[k - 1], line, k === 1) ? " " : "") + normalize(line)).join(""))
    .join("\n");
}
// A heading holding a built fraction beside its unit (1 over a bar over I,
// then "/ A⁻¹") or beside another across a drawn solidus (1/Q, a slanted
// stroke, 1/N) reads in place along its row: "1/I / A⁻¹", "1/Q / 1/N". Each
// bar takes the full-size glyphs centred just over and under it; every other
// glyph of the cell stands on one baseline between the two parts. Null
// otherwise, and for a fraction alone. `bar` holds the drawings read.
function fractionHeading(cell, drawings, lines, raw) {
  const ids = Object.keys(lines).filter((id) => within(cell, lines[id].bbox) && normalize(lines[id])),
    drawn = drawings.filter((path) => within(cell, path.bbox)),
    bars = drawn.filter(({ bbox }) => bbox[3] - bbox[1] <= 1.2 && bbox[2] - bbox[0] >= 3 && bbox[2] - bbox[0] <= 30),
    // A fraction beside its row was already joined (stackFractions): one line.
    stacked = ids.filter((id) => lines[id].fraction && lines[id].bar),
    ink = ids.filter((id) => !stacked.includes(id))
      .flatMap((id) => (raw[id] ?? []).filter((glyph) => glyph.c.trim()).map((glyph) => ({ glyph, id })));
  if (!bars.length || !ink.length) return null;
  const em = Math.max(...ink.map(({ glyph }) => glyph.size)), taken = new Set(), items = [], levels = [];
  for (const bar of bars) {
    const [x0, y0, x1, y1] = bar.bbox;
    const joined = stacked.find((id) => Math.abs(lines[id].bar[1] - y0) < 1 && lines[id].bar[0] < x1 && lines[id].bar[2] > x0);
    if (joined) {
      const y = lines[joined].spans[0].origin[1];
      items.push({ x: x0, text: normalize(lines[joined]) });
      levels.push([y - 0.18 * em, y + 0.18 * em]);
      continue;
    }
    const sides = [[], []];
    for (const item of ink) {
      const { glyph } = item, x = (glyph.bbox[0] + glyph.bbox[2]) / 2, y = glyph.origin[1];
      if (x < x0 - 0.5 || x > x1 + 0.5 || taken.has(item)) continue;
      if (y < y0 && y0 - y <= 0.8 * em) sides[0].push(item);
      else if (y > y1 && y - y1 <= 1.6 * em) sides[1].push(item);
    }
    if (sides.some((side) => !side.length || side.length > 3 ||
        side.some(({ glyph }) => !/^[A-Za-z0-9]$/.test(glyph.c) || glyph.size < 0.85 * em || glyph.origin[1] !== side[0].glyph.origin[1])))
      return null;
    for (const item of sides.flat()) taken.add(item);
    const part = (side) => side.sort((a, b) => a.glyph.bbox[0] - b.glyph.bbox[0]).map(({ glyph }) => glyph.c).join("");
    items.push({ x: x0, text: part(sides[0]) + "/" + part(sides[1]) });
    levels.push([sides[0][0].glyph.origin[1], sides[1][0].glyph.origin[1]]);
  }
  // The row beside the fractions: whole lines, a raised small number a power.
  if (items.length < stacked.length) return null;
  const rest = ids.filter((id) => !stacked.includes(id) && !ink.some((item) => item.id === id && taken.has(item)));
  if (ink.some((item) => taken.has(item) !== !rest.includes(item.id))) return null;
  const base = (id) => lines[id].spans.reduce((a, b) => (b.size > a.size ? b : a));
  for (const id of rest) {
    const main = base(id), y = main.origin[1];
    if (main.size < 0.85 * em || Math.abs(y - base(rest[0]).origin[1]) > 0.18 * em || levels.some(([over, under]) => y <= over || y >= under)) return null;
    const text = lines[id].spans.map((span) => {
      const value = String(span.decoded_text ?? span.text);
      return span.size < 0.85 * main.size && span.origin[1] < y - 0.2 * main.size && /^[\d−–-]+$/.test(value.trim())
        ? superscript(value.trim().replace(/[−–]/g, "-")) : value;
    }).join("").trim();
    items.push({ x: lines[id].bbox[0], text });
  }
  const strokes = drawn.filter(({ bbox, paint, segments }) => paint === "stroke" && segments?.length === 2 &&
    bbox[3] - bbox[1] >= 0.8 * em && bbox[3] - bbox[1] <= 2.5 * em && bbox[2] - bbox[0] >= 0.1 * em && bbox[2] - bbox[0] <= 0.6 * em);
  for (const { bbox } of strokes) items.push({ x: (bbox[0] + bbox[2]) / 2, text: "/" });
  if (items.length < 2) return null;
  items.sort((a, b) => a.x - b.x);
  // A solidus stands between two terms; fractions side by side need one.
  const fraction = (item) => bars.some((bar) => bar.bbox[0] === item.x);
  if (items[0].text === "/" || items.at(-1).text === "/" || items.some((item, k) => k && fraction(item) && fraction(items[k - 1]))) return null;
  return { text: items.map((item) => item.text).join(" "), bar: [...bars, ...strokes] };
}
// A mixed number alone in a cell (7½: a whole number, then small digits over
// and under a short bar): every glyph of the cell is one of the three parts.
function mixedNumber(glyphs, drawings) {
  const ink = glyphs.filter((glyph) => glyph.c.trim()), em = Math.max(0, ...ink.map((glyph) => glyph.size));
  if (ink.length < 3 || !ink.every((glyph) => /^\d$/.test(glyph.c))) return null;
  for (const bar of drawings) {
    const [x0, y0, x1] = bar.bbox, inside = (glyph) => (glyph.bbox[0] + glyph.bbox[2]) / 2 > x0 && (glyph.bbox[0] + glyph.bbox[2]) / 2 < x1;
    const whole = ink.filter((glyph) => glyph.size >= 0.85 * em && !inside(glyph)),
      over = ink.filter((glyph) => inside(glyph) && glyph.origin[1] < y0), under = ink.filter((glyph) => inside(glyph) && glyph.origin[1] > y0);
    if (x1 - x0 > 2 * em || !whole.length || !over.length || !under.length || whole.length + over.length + under.length !== ink.length) continue;
    const level = (list) => list.every((glyph) => Math.abs(glyph.origin[1] - list[0].origin[1]) < 0.1 * em), rise = (whole[0].origin[1] - y0) / em;
    if (![whole, over, under].every(level) || rise < 0.1 || rise > 0.55 || whole.some((glyph) => glyph.bbox[2] > x0 + 0.1 * em) ||
        x0 - Math.max(...whole.map((glyph) => glyph.bbox[2])) > 0.4 * em) continue;
    const digits = (list) => list.sort((a, b) => a.origin[0] - b.origin[0]).map((glyph) => glyph.c).join("");
    const [n, a, b] = [whole, over, under].map(digits);
    return { bar, text: n + " " + a + "/" + b, latex: n + fractionLatex(a, b) };
  }
  return null;
}
// The places of a ruled table that have no cell of their own: those a merged
// cell covers (`spans`, each cell over more than one row or column) and those
// the ruling leaves open (`open`: an unboxed corner). Null when the cells do
// not fit one grid.
function cellLayout(boxes) {
  const lefts = boxes[0].map((_, j) => boxes.map((row) => row[j]).find(Boolean)?.[0]),
    tops = boxes.map((row) => row.find(Boolean)?.[1]),
    covered = new Set(),
    spans = [];
  if ([...lefts, ...tops].some((value) => value === undefined)) return null;
  for (const [i, row] of boxes.entries())
    for (const [j, cell] of row.entries()) {
      if (!cell) continue;
      let colspan = 1, rowspan = 1;
      while (lefts[j + colspan] < cell[2] - 1) colspan++;
      while (tops[i + rowspan] < cell[3] - 1) rowspan++;
      for (let r = i; r < i + rowspan; r++)
        for (let c = j; c < j + colspan; c++) {
          if (r === i && c === j) continue;
          if (boxes[r][c] || covered.has(r + ":" + c)) return null;
          covered.add(r + ":" + c);
        }
      if (colspan > 1 || rowspan > 1) spans.push({ row: i, column: j, rowspan, colspan });
    }
  const open = boxes.flatMap((row, i) => row.flatMap((cell, j) => (cell || covered.has(i + ":" + j) ? [] : [[i, j]])));
  return { spans, open };
}
// Why a ruled table's cells may not be the whole printed table (native table
// completeness): cells that fit no one grid, ink that is not ruling, text outside
// every cell, a cell whose detector text differs from its decoded lines (a
// glyph read only on the page), or a cell set in more than one size (scripts).
function gridReasons(table, rows, lines, paths, excluded, images, scripts, headings = new Map(), layout = null, placed = [], decoded = new Set()) {
  const reasons = new Set(),
    cells = table.cell_boxes.flat().filter(Boolean),
    inside = Object.values(lines).filter((line) => within(table.bbox, line.bbox));
  if (!layout) reasons.add("merged_cell");
  const bars = new Set([...headings.values()].flat());
  if (tableInk(table.cell_boxes, paths.filter((path) => !excluded.has(path.seqno) && !bars.has(path)), images))
    reasons.add("picture");
  if (inside.some((line) => !placed.includes(line) && !cells.some((cell) => within(cell, line.bbox))))
    reasons.add("unclaimed_text");
  const bare = (text) => String(text ?? "").replace(/\s+/g, "");
  table.cell_boxes.forEach((row, i) => row.forEach((cell, j) => {
    if (!cell) return;
    const own = inside.filter((line) => within(cell, line.bbox))
      .sort((a, b) => a.bbox[1] - b.bbox[1] || a.bbox[0] - b.bbox[0]);
    // A cell read with its scripts (tableScripts) was checked against its
    // decoded lines there; an unsure one keeps its flat text and `scripts`.
    if (scripts.texts[i][j] != null || headings.has(i + ":" + j)) return;
    // Text made from the cell's own lines (decodedCellText) has them all.
    if (!decoded.has(i + ":" + j) && bare(own.map(normalize).join("")) !== bare(rows[i][j])) reasons.add("unread_text");
    if (mixedSizes(own)) reasons.add("scripts");
  }));
  return [...reasons];
}
export function placeTables(
  page,
  boundaries,
  lines,
  tables,
  paths,
  excluded,
  margin = null,
  images = [],
  raw = {},
) {
  const placed = [];
  const parts = [
    ...new Set(boundaries.map(([, part]) => part).filter(Boolean)),
  ];
  const windows = new Map(
    parts.map((part) => [part, figureWindows(part, page)]),
  );
  for (const table of tables) {
    let box = table.bbox;
    if (
      box[1] < 48 ||
      // Tables may run to just above the footer, which starts near 797.
      box[3] > 796 ||
      box[2] - box[0] < 30 ||
      box[3] - box[1] < 16 ||
      (margin !== null && box[2] >= margin)
    )
      continue;
    const part = ownedAt(boundaries, centre(box)[1]);
    if (!part) continue;
    const rows = table.values.map((row) => [...row]);
    for (let i = 0; i < table.rows.length; i++)
      for (let j = 0; j < table.rows[i].cells.length; j++) {
        const cell = table.rows[i].cells[j],
          value = rows[i][j];
        // A sign set as a line of its own reads as the page reads it (the ×
        // a symbol font codes "#"), where the detector's text has each once.
        const signs = new Map();
        if (cell && value)
          for (const line of Object.values(lines)) {
            const printed = line.text.trim();
            if (/^[^A-Za-z\d\s]$/u.test(printed) && within(cell, line.bbox)) signs.set(printed, [...(signs.get(printed) ?? []), normalize(line)]);
          }
        for (const [printed, read] of signs)
          if (read[0] && read.every((text) => text === read[0]) && read[0] !== printed && rows[i][j].split(printed).length === read.length + 1)
            rows[i][j] = rows[i][j].replaceAll(printed, read[0]);
      }
    const pageLines = Object.values(lines),
      decoded = new Set();
    table.cell_boxes.forEach((row, i) => row.forEach((cell, j) => {
      const text = cell && decodedCellText(cell, pageLines);
      if (text == null) return;
      rows[i][j] = text;
      if (!spacedOut(pageLines.filter((line) => within(cell, line.bbox) && normalize(line)))) decoded.add(i + ":" + j);
    }));
    // Text printed at a place the ruling leaves open (the "Total number of
    // hours open" before the last row's one ruled cell) is that place's: its
    // column's width by its row's height, no ruled cell holding it.
    const ruled = table.cell_boxes.flat().filter(Boolean),
      unclaimed = pageLines.filter((line) => normalize(line) && within(table.bbox, line.bbox) && !ruled.some((cell) => cell[0] < line.bbox[2] - 1 && cell[2] > line.bbox[0] + 1 && cell[1] < line.bbox[3] - 1 && cell[3] > line.bbox[1] + 1));
    const openText = [];
    if (unclaimed.length) table.cell_boxes.forEach((row, i) => row.forEach((cell, j) => {
      const column = !cell && !String(rows[i][j] ?? "").trim() && table.cell_boxes.map((other) => other[j]).find(Boolean), across = column && row.find(Boolean);
      const place = across && [column[0], across[1], column[2], across[3]], text = place && decodedCellText(place, unclaimed);
      if (!text) return;
      rows[i][j] = text;
      openText.push(...unclaimed.filter((line) => within(place, line.bbox)));
    }));
    // Cells in more than one size: their scripts, read from the glyphs.
    const scripts = tableScripts(
      table.cell_boxes.map((row) => row.map((cell) => {
        if (!cell) return [];
        const ids = Object.keys(lines).filter((id) => within(cell, lines[id].bbox) && normalize(lines[id]));
        return mixedSizes(ids.map((id) => lines[id])) ? ids : [];
      })),
      lines,
      raw,
    );
    scripts.texts.forEach((row, i) => row.forEach((text, j) => {
      if (text != null) rows[i][j] = text;
    }));
    // A heading printed as quantity over a bar over unit reads "quantity / unit".
    const loose = paths.filter((path) => path.bbox && !excluded.has(path.seqno)),
      headings = new Map();
    table.cell_boxes.forEach((row, i) => row.forEach((cell, j) => {
      const heading = cell && (stackedHeading(cell, loose, lines) ?? fractionHeading(cell, loose, lines, raw));
      if (!heading) return;
      rows[i][j] = heading.text;
      headings.set(i + ":" + j, heading.bar);
    }));
    // A built fraction of more than numbers alone in a cell (stem² − units²
    // over stem − units, in a heading) is read as a display's is.
    let cellRuns = scripts.runs;
    table.cell_boxes.forEach((row, i) => row.forEach((cell, j) => {
      if (!cell || headings.has(i + ":" + j)) return;
      const ids = Object.keys(lines).filter((id) => within(cell, lines[id].bbox) && normalize(lines[id]));
      const inside = loose.filter((path) => within(cell, path.bbox) && path.bbox[3] - path.bbox[1] < 1);
      const term = ids.length > 1 && inside.length ? cellFraction(ids.map((id) => [id, lines[id]]), raw, inside) : null;
      const mixed = !term && ids.length > 1 ? mixedNumber(ids.flatMap((id) => raw[id] ?? []), inside) : null;
      if (mixed) {
        rows[i][j] = mixed.text;
        headings.set(i + ":" + j, [mixed.bar]);
        cellRuns ??= rows.map((cells) => cells.map(() => null));
        cellRuns[i][j] = textRuns(mixed.text, [{ start: 0, end: Array.from(mixed.text).length, latex: mixed.latex }]);
        return;
      }
      if (!term || !/[A-Za-z\u0391-\u03a9\u03b1-\u03c9√]/u.test(term.text)) return;
      rows[i][j] = term.text;
      headings.set(i + ":" + j, inside.filter((path) => path.seqno === term.rule.seqno));
      cellRuns ??= rows.map((cells) => cells.map(() => null));
      cellRuns[i][j] = textRuns(term.text, [{ start: 0, end: Array.from(term.text).length, latex: term.latex }]);
    }));
    // A built fraction alone in a cell (3 over a bar over 2), already read
    // as one formula from all the cell's lines (stackedNumericFractions), is
    // stored as it was read: "3/2", with its formula in the cell's runs.
    const equations = (part.blocks.get(page) ?? []).filter((b) => b.kind === "equation" && !b.owner);
    table.cell_boxes.forEach((row, i) => row.forEach((cell, j) => {
      if (!cell || headings.has(i + ":" + j) || scripts.texts[i][j] != null) return;
      const ids = Object.keys(lines).filter((id) => within(cell, lines[id].bbox) && normalize(lines[id]));
      const built = ids.length > 1 && equations.find((b) => b.lines.length === ids.length && ids.every((id) => b.lines.includes(id)));
      const text = built && part.text_overrides.get(built), formulas = built && part.formulas.get(built);
      if (!text || formulas?.length !== 1 || formulas[0].start !== 0 || formulas[0].end !== Array.from(text).length ||
          !formulas[0].latex.startsWith("\\frac{")) return;
      rows[i][j] = text;
      headings.set(i + ":" + j, []);
      cellRuns ??= rows.map((cells) => cells.map(() => null));
      cellRuns[i][j] = textRuns(text, formulas);
    }));
    const previous = part.blocks.get(page) ?? [],
      smallGraph = coordinateGrid(box, rows, previous, part.text_overrides);
    // A table of words and numbers, every cell filled, printed over the grid of a
    // graph (the values to plot on it) is no part of the figure.
    const given = (bottom) => rows.length >= 2 && rows[0].length >= 2 && table.cell_boxes.every((row, i) => row.every((cell, j) => cell && String(rows[i][j] ?? "").trim())) &&
      [0, 1].every((k) => paths.filter(({ bbox, paint }) => paint === "stroke" && bbox && bbox[1] >= box[3] + 15 && bbox[3] <= bottom && bbox[3 - k] - bbox[1 - k] <= 0.5 && bbox[2 + k] - bbox[k] >= 60).length >= 12);
    if (
      windows
        .get(part)
        .some(
          ([top, bottom]) => top <= centre(box)[1] && centre(box)[1] <= bottom && !given(bottom),
        )
    )
      continue;
    const illustrated =
      !smallGraph && illustratedGrid(table, rows, paths, excluded);
    if (illustrated) {
      const block = {
        kind: "figure",
        box,
        lines: [],
        owner: null,
        choice: null,
      };
      previous.push(block);
      part.blocks.set(page, previous);
      placed.push({ part, box, kind: "figure" });
      continue;
    }
    const graph = (rows.length >= 12 && rows[0].length >= 12) || smallGraph,
      gridBox = box;
    if (graph) {
      const heights = previous
        .filter(
          (b) =>
            b.kind === "text" &&
            b.box[3] > b.box[1] &&
            Math.max(...gaps(box, b.box)) <= 25,
        )
        .map((b) => b.box[3] - b.box[1]);
      const padding = 2 * (heights.length ? Math.min(...heights) : 12);
      const area = [
        box[0] - padding,
        box[1] - padding,
        box[2] + padding,
        box[3] + padding,
      ];
      const nearby = paths
        .filter(
          (path) =>
            path.bbox &&
            !excluded.has(path.seqno) &&
            ownedAt(boundaries, centre(path.bbox)[1]) === part &&
            area[0] <= path.bbox[0] &&
            path.bbox[2] <= area[2] &&
            area[1] <= path.bbox[1] &&
            path.bbox[3] <= area[3],
        )
        .map((path) => path.bbox);
      if (nearby.length) {
        box = union([box, ...nearby]);
        box = [box[0] - 1, box[1] - 1, box[2] + 1, box[3] + 1];
      }
    }
    const ids = Object.keys(lines).filter((id) => within(box, lines[id].bbox));
    const block = {
      kind: graph ? "graph" : "table",
      box,
      lines: graph ? [] : ids,
      cells: graph ? null : rows,
      owner: null,
      choice: null,
    };
    if (!graph) {
      const bold = boldCells(
        table.rows.map((row) =>
          row.cells.map((cell) =>
            cell ? ids.filter((id) => within(cell, lines[id].bbox)) : [],
          ),
        ),
        lines,
      );
      if (bold) block.cell_bold = bold;
    }
    if (!graph) {
      const layout = cellLayout(table.cell_boxes);
      block.table_reasons = gridReasons(table, rows, lines, paths, excluded, images, scripts, headings, layout, openText, decoded);
      if (layout?.spans.length) block.cell_spans = layout.spans;
      if (layout?.open.length) block.open_cells = layout.open;
    }
    if (!graph && cellRuns) block.cell_runs = cellRuns;
    if (graph) {
      const labels = previous.filter(
        (b) =>
          b.kind === "text" &&
          !b.owner &&
          within(box, b.box, smallGraph ? (b.box[3] - b.box[1]) * 0.5 : 0),
      );
      for (const label of gridLabels(gridBox, previous, part.text_overrides))
        if (!labels.includes(label)) labels.push(label);
      for (const label of labels) label.owner = block;
      if (labels.length)
        block.box = union([box, ...labels.map((label) => label.box)]);
      part.blocks.set(page, [...previous, block]);
    } else {
      const leaders = rows
        .flat()
        .some((value) => /(?:[.\u2026]\s*){5,}/.test(value ?? ""));
      const remaining = previous.filter((item) =>
        item.kind === "response_space"
          ? !(
              leaders &&
              item.lines.some((id) => ids.includes(id)) &&
              within(box, item.box)
            )
          : !item.lines.some((id) => ids.includes(id)),
      );
      for (const item of previous)
        if (!remaining.includes(item)) {
          part.text_overrides.delete(item);
          part.formulas.delete(item);
        }
      part.blocks.set(page, [...remaining, block]);
      part.text_overrides.set(
        block,
        ids.map((id) => normalize(lines[id])).join("\n"),
      );
    }
    placed.push({ part, box, kind: block.kind });
  }
  return placed;
}
