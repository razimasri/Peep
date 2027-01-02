// MCQ table interpretation from mcq_layout.py at 1ba451e.
import { centre, union, within } from "./geometry.js";
import { white } from "./drawing-geometry.js";
import { nearby } from "./near.js";
import { choiceFor } from "./mcq-boundaries.js";
import { boldCells } from "./text-styles.js";
import { tableScripts } from "./inline-math.js";
import { ionCharges, superscript } from "./scripts.js";
import { unitOnly } from "./quantities.js";
const normalize = (line) =>
  line.spans
    .map((span) => span.decoded_text ?? span.text)
    .join("")
    .trim();
// Native table completeness evidence: printed lines inside the table that no
// cell holds, and cell text set in more than one size whose scripts could not
// be read with certainty (tableScripts).
function unclaimed(box, lines, claimed) {
  return Object.keys(lines).some((number) => !claimed.has(number) && within(box, lines[number].bbox));
}
// The drawings centred in a cell. Every cell of a page asks, and graph paper
// drawn as dots has tens of thousands: a list is laid out once.
const laidOut = new WeakMap();
export function drawnIn(cell, drawings) {
  if (!laidOut.has(drawings)) laidOut.set(drawings, nearby(drawings));
  return laidOut.get(drawings)(cell).filter((path) => within(cell, path.bbox));
}
// A thin rule inside a cell with a text line just above and just below it,
// over the rule: the bar of a stacked heading or fraction, not a picture.
const cellBar = (cell, drawings, lines) => drawnIn(cell, drawings).find((path) => isCellBar(cell, path, lines)) ?? null;
function isCellBar(cell, path, lines) {
  const [x0, y0, x1, y1] = path.bbox;
  if (y1 - y0 > 1.2 || x1 - x0 < 3 || x0 < cell[0] || x1 > cell[2] || y0 < cell[1] || y1 > cell[3]) return false;
  // By baselines: a font's box can reach past the bar.
  const near = Object.values(lines).filter((line) =>
      within(cell, line.bbox) && line.bbox[0] < x1 + 1 && line.bbox[2] > x0 - 1),
    base = (line) => line.spans[0].origin[1],
    size = (line) => line.spans[0].size;
  return near.some((line) => base(line) < y0 && y0 - base(line) <= 0.8 * size(line)) &&
    near.some((line) => base(line) > y1 && base(line) - y1 <= 1.6 * size(line));
}
// A fraction in a table cell is read by the notation step (mcq-math.js
// mcqExpressions) from the cell's lines, as a fraction in loose text is: the
// layout only says which blocks hold one (not stored).
const fractionCell = (block, value = true) => Object.defineProperty(block, "fractionCell", { value, configurable: true });
const cellOf = (table, ids, lines) => table.cell_boxes.flat().find((cell) => cell && ids.every((id) => within(cell, lines[id].bbox)));
// A cell's stacked "quantity / unit" heading (barHeading), or null; with the
// bar drawn, so callers can leave it out of the table's picture ink.
export function stackedHeading(cell, drawings, lines) {
  const bar = cellBar(cell, drawings, lines);
  if (!bar) return null;
  const ids = Object.keys(lines).filter((id) => within(cell, lines[id].bbox) && normalize(lines[id])),
    text = barHeading(ids, bar, lines);
  return text ? { text, bar } : null;
}
// An arrow drawn in a heading from the words left of it to those right of it
// ("first → last" over the columns between them): its paths and the text, or null.
function headingArrow(cell, drawings, lines) {
  const paths = drawnIn(cell, drawings).filter((path) => !(path.paint === "fill" && white(path)) &&
    cell[0] + 2 < path.bbox[0] && path.bbox[2] < cell[2] - 2 && cell[1] + 2 < path.bbox[1] && path.bbox[3] < cell[3] - 2);
  if (!paths.length || paths.length > 3 || paths.some((path) => path.dash?.length)) return null;
  const [x0, y0, x1, y1] = union(paths.map((path) => path.bbox)), tips = paths.filter((path) => path.bbox[2] - path.bbox[0] < 15);
  if (x1 - x0 < 20 || y1 - y0 > 12 || !tips.length || tips.some((path) => path.bbox[2] < x1 - 1) ||
    !paths.some((path) => !tips.includes(path) && path.bbox[3] - path.bbox[1] < 1.5 && Math.abs(centre(path.bbox)[1] - (y0 + y1) / 2) < 1)) return null;
  const ids = Object.keys(lines).filter((id) => within(cell, lines[id].bbox) && normalize(lines[id])),
    said = (side) => ids.filter(side).sort((a, b) => lines[a].bbox[1] - lines[b].bbox[1]).map((id) => normalize(lines[id])).join(" "),
    left = said((id) => lines[id].bbox[2] <= x0 + 2), right = said((id) => lines[id].bbox[0] >= x1 - 2);
  return left && right && ids.every((id) => lines[id].bbox[2] <= x0 + 2 || lines[id].bbox[0] >= x1 - 2) ? { paths, text: `${left} → ${right}` } : null;
}
const headingArrows = (table, drawings, lines) => table.cell_boxes[0].filter(Boolean).flatMap((cell) => headingArrow(cell, drawings, lines)?.paths ?? []);
// The drawings that are bars inside a table's cells (see cellBar), or a heading's arrow.
export const tableBars = (table, drawings, lines) => {
  const arrows = headingArrows(table, drawings, lines), cells = table.cell_boxes.flat().filter(Boolean);
  return drawings.filter((path) => arrows.includes(path) || cells.some((cell) => isCellBar(cell, path, lines)));
};
// A heading printed as a quantity over a bar over its unit (IGCSE "change of
// momentum" over "kg m/s") means "quantity / unit": the quantity's rows joined
// by "\n" (same-row lines by a space), then "/ " and the unit in reading
// order, a smaller raised piece as a superscript ("N/cm²") and a space only at
// a word gap. Null unless every line is above or below the bar, the quantity
// has a word and the lower part is wholly a unit (a fraction stays one).
function barHeading(ids, bar, lines) {
  const above = ids.filter((id) => lines[id].spans[0].origin[1] < bar.bbox[1]),
    below = ids.filter((id) => lines[id].spans[0].origin[1] > bar.bbox[3]);
  if (!above.length || !below.length || above.length + below.length !== ids.length) return null;
  const rows = [];
  for (const id of [...above].sort((a, b) => centre(lines[a].bbox)[1] - centre(lines[b].bbox)[1])) {
    const box = lines[id].bbox, row = rows.at(-1);
    if (row && Math.abs(centre(box)[1] - row.middle) <= 0.5 * Math.min(row.height, box[3] - box[1])) row.ids.push(id);
    else rows.push({ middle: centre(box)[1], height: box[3] - box[1], ids: [id] });
  }
  const quantity = rows.map((row) => row.ids.sort((a, b) => lines[a].bbox[0] - lines[b].bbox[0]).map((id) => normalize(lines[id])).join(" ")).join("\n");
  // Each piece by its first printed span (a line can open with a space).
  const printed = (id) => lines[id].spans.find((span) => String(span.decoded_text ?? span.text).trim()) ?? lines[id].spans[0];
  let unit = "", previous = null;
  for (const id of [...below].sort((a, b) => printed(a).bbox[0] - printed(b).bbox[0])) {
    const text = normalize(lines[id]), span = printed(id);
    if (previous) {
      const raised = span.size < 0.85 * previous.size && span.origin[1] < previous.origin[1] - 0.2 * previous.size;
      if (raised && /^[\d−–-]+$/.test(text)) {
        unit += superscript(text.replace(/[−–]/g, "-"));
        continue;
      }
      if (span.bbox[0] - previous.right > 0.13 * previous.size) unit += " ";
    }
    unit += text;
    previous = { size: span.size, origin: span.origin, right: lines[id].bbox[2] };
  }
  unit = unit.replace(/ ?\/ ?/g, "/");
  // A count per unit ("counts/s") is a unit too.
  const unitLike = unitOnly(unit) || (/^\p{L}+\//u.test(unit) && unitOnly(unit.replace(/^\p{L}+\//u, "")));
  return /\p{L}{2}/u.test(quantity) && unitLike ? quantity + "\n/ " + unit : null;
}
function mixedSizes(ids, lines) {
  const sizes = ids.flatMap((number) => lines[number].spans)
    .filter((span) => String(span.decoded_text ?? span.text ?? "").trim() && span.size > 0)
    .map((span) => span.size);
  return sizes.length > 0 && Math.min(...sizes) < 0.85 * Math.max(...sizes);
}
function tableReasons(box, lines, claimed, scripts) {
  return [
    ...(unclaimed(box, lines, new Set(claimed)) ? ["unclaimed_text"] : []),
    ...(scripts ? ["scripts"] : []),
  ];
}
// Scripts of the cells set in more than one size, from a matrix of cell line ids.
const cellScripts = (cellLines, lines, raw) =>
  tableScripts(cellLines.map((row) => row.map((ids) => (mixedSizes(ids ?? [], lines) ? ids : []))), lines, raw);
const block = (
  kind,
  box,
  lines = [],
  choice = null,
  owner = null,
  extra = {},
) => ({ kind, box, lines, choice, owner, ...extra });
function tableHeaders(cellBoxes, columns, bodyTop, lines, drawings = []) {
  const boxes = [
    ...new Map(
      cellBoxes
        .flat()
        .filter((cell) => cell && cell[1] < bodyTop - 0.5)
        .map((cell) => [JSON.stringify(cell), cell]),
    ).values(),
  ].sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const tops = [...new Set(boxes.map((cell) => cell[1]))].sort((a, b) => a - b);
  const rows = new Map(tops.map((top) => [top, []])),
    leaf = columns.map(() => ""),
    leafLines = columns.map(() => []),
    anchors = [],
    entries = [];
  for (const cell of boxes) {
    const covered = columns.flatMap(([left, right], index) =>
      cell[0] - 0.5 <= (left + right) / 2 && (left + right) / 2 <= cell[2] + 0.5
        ? [index]
        : [],
    );
    if (!covered.length) continue;
    const ids = Object.keys(lines).filter((number) =>
      within(cell, lines[number].bbox),
    );
    const bar = cellBar(cell, drawings, lines),
      heading = bar ? barHeading(ids, bar, lines) : headingArrow(cell, drawings, lines)?.text ?? null,
      text = heading ?? ids.map((number) => normalize(lines[number])).join("\n"),
      column = covered[0],
      entry = {
        column,
        colspan: covered.length,
        rowspan: tops.filter(
          (top) => cell[1] <= top && top < Math.min(cell[3] - 0.5, bodyTop),
        ).length,
        text,
      };
    rows.get(cell[1]).push(entry);
    entries.push({ entry, ids, heading: Boolean(heading), bar: Boolean(bar) && !heading });
    anchors.push(...ids);
    if (text) {
      leaf[column] = text;
      leafLines[column] = ids;
    }
  }
  const headers = [...rows.values()],
    hasSpans = headers
      .flat()
      .some((cell) => cell.colspan > 1 || cell.rowspan > 1);
  return {
    anchors: [...new Set(anchors)],
    leaf,
    leafLines,
    headers: headers.length > 1 || hasSpans ? headers : null,
    entries,
  };
}
// A table whose option letters stand just outside it, one beside each of its
// last rows (IB): the letters become its first column.
export function lettersBeside(table, markers) {
  const box = table.bbox, anchors = Object.values(markers).map(([, anchor]) => anchor);
  if (anchors.length !== 4 || anchors.some((anchor) => anchor[2] > box[0] + 2 || box[0] - anchor[2] > 30)) return table;
  const rowOf = (anchor) => table.cell_boxes.findIndex((row) => row.some((cell) => cell && cell[1] <= centre(anchor)[1] && centre(anchor)[1] <= cell[3]));
  const rows = anchors.map(rowOf);
  if (rows.includes(-1) || new Set(rows).size !== 4) return table;
  const left = Math.min(...anchors.map((anchor) => anchor[0])) - 1;
  return {
    ...table,
    bbox: [left, ...box.slice(1)],
    cells: table.cells.map((row) => [null, ...row]),
    cell_boxes: table.cell_boxes.map((row) => {
      const first = row.find(Boolean);
      return [first ? [left, first[1], box[0], first[3]] : null, ...row];
    }),
  };
}
// Rows without rules between them, every cell starting level with its letter and
// clear of the line above: a line is its letter's down to the next one, though
// the fourth line of a cell is nearer to that. Returns how far a line may stand
// over its letter's level, or null where the cells are not set so.
function rowsFromTop(anchors, columns, bodyTop, boxes) {
  for (const [left, right] of columns.slice(1)) {
    const own = boxes.map((box) => ({ x: centre(box)[0], y: centre(box)[1], height: box[3] - box[1] })).filter(({ x, y }) => y >= bodyTop && left <= x && x <= right).sort((a, b) => a.y - b.y);
    for (const [, y] of anchors) {
      const at = own.findIndex((line) => Math.abs(line.y - y) < 0.3 * line.height);
      if (at < 0 || (at && own[at].y - own[at - 1].y < 1.6 * own[at].height)) return null;
    }
    if (Math.abs(own[0].y - anchors[0][1]) >= 0.3 * own[0].height) return null;
  }
  return 3;
}
export function choiceTable(table, markers, lines, raw = {}, drawings = []) {
  const box = table.bbox;
  if (
    Object.keys(markers).length !== 4 ||
    !Object.values(markers).every(([, anchor]) => within(box, anchor))
  )
    return null;
  const anchors = Object.keys(markers)
    .sort()
    .map((key) => [key, centre(markers[key][1])[1]]);
  if (anchors.slice(1).some(([, y], index) => anchors[index][1] >= y))
    return null;
  const bodyRows = table.cell_boxes.map((row) =>
    row.filter(
      (cell) => cell && anchors.some(([, y]) => cell[1] <= y && y <= cell[3]),
    ),
  );
  const widest = bodyRows.reduce((a, b) => (b.length > a.length ? b : a), []);
  const columns = [
    ...new Map(
      widest.map((cell) => [
        JSON.stringify([cell[0], cell[2]]),
        [cell[0], cell[2]],
      ]),
    ).values(),
  ].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (
    columns.length < 2 ||
    columns.slice(1).some((column, index) => columns[index][1] > column[0] + 1)
  )
    return null;
  const starts = bodyRows
    .flat()
    .filter((cell) => cell[1] <= anchors[0][1] && anchors[0][1] <= cell[3])
    .map((cell) => cell[1]);
  if (!starts.length) return null;
  const bodyTop = Math.min(...starts),
    markerIds = new Set(Object.values(markers).map(([number]) => number)),
    cells = new Map();
  const keyFor = (row, column) => row + ":" + column;
  const topped = rowsFromTop(anchors, columns, bodyTop, Object.entries(lines)
    .filter(([number, line]) => !markerIds.has(number) && within(box, line.bbox) && normalize(line)).map(([, line]) => line.bbox));
  for (const [number, line] of Object.entries(lines)) {
    if (markerIds.has(number) || !within(box, line.bbox)) continue;
    const [x, y] = centre(line.bbox);
    if (y < bodyTop) continue;
    const column = columns.findIndex(
      ([left, right]) => left <= x && x <= right,
    );
    if (column < 0) continue;
    const row = (topped && anchors.findLast(([, top]) => top <= y + topped)?.[0]) ?? [...anchors].sort(
        (a, b) => Math.abs(a[1] - y) - Math.abs(b[1] - y),
      )[0][0],
      key = keyFor(row, column);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(number);
  }
  if (
    !Object.keys(markers).every((key) =>
      columns.some((_, index) => index > 0 && cells.has(keyFor(key, index))),
    )
  )
    return null;
  const header = tableHeaders(table.cell_boxes, columns, bodyTop, lines, drawings),
    // Header cells read with their scripts; the leaf row is the matrix's
    // first row, so only its runs have a place (cell_runs). A stacked
    // "quantity / unit" heading keeps its own reading.
    scripts = cellScripts([header.entries.map(({ ids, heading }) => (heading ? [] : ids))], lines, raw),
    leafRuns = header.leaf.map(() => null);
  let headerScripts = scripts.unsure[0].some(Boolean);
  header.entries.forEach(({ entry, ids }, index) => {
    const text = scripts.texts[0][index], runs = scripts.runs?.[0][index] ?? null;
    if (text == null) return;
    entry.text = text;
    if (header.leafLines[entry.column] === ids) {
      header.leaf[entry.column] = text;
      leafRuns[entry.column] = runs;
    } else if (runs) headerScripts = true;
  });
  const matrix = [header.leaf],
    matrixLines = [header.leafLines],
    owned = [],
    // The rows above the choice rows are the table's header, even one plain row.
    headerRows =
      header.headers ??
      (header.leaf.some(Boolean)
        ? [header.leaf.map((text, column) => ({ column, colspan: 1, rowspan: 1, text }))]
        : null),
    tableBlock = block("table", box, header.anchors, null, null, {
      cells: matrix,
      header_rows: headerRows,
      // Body cells are read through their cell blocks (kernel); the header
      // keeps its raw lines, so only its sizes are checked here.
      table_reasons: tableReasons(box, lines,
        [...markerIds, ...header.anchors, ...[...cells.values()].flat()], headerScripts),
    });
  // A fraction in a leaf heading: its lines, column and the stored heading cell.
  const headings = header.entries.filter(({ entry, ids, bar }) => bar && ids.length > 1 && header.leafLines[entry.column] === ids)
    .map(({ entry, ids }) => ({ ids, column: entry.column, entry: header.headers ? entry : headerRows[0][entry.column] }));
  if (headings.length) fractionCell(tableBlock, headings);
  // A fraction in a cell is maths, whether or not its block was typeset.
  if (table.cell_boxes.flat().some((cell) => cell && cell[1] >= bodyTop - 0.5 && cellBar(cell, drawings, lines))) tableBlock.table_reasons.push("maths");
  // Each cell block's place in the matrix, so the cells can take the block's
  // final text and notation once it is read (kernel); not stored.
  Object.defineProperty(tableBlock, "cellBlocks", { value: [], configurable: true });
  for (const [key] of anchors) {
    matrix.push([
      key,
      ...columns
        .slice(1)
        .map((_, index) =>
          (cells.get(keyFor(key, index + 1)) ?? [])
            .map((number) => normalize(lines[number]))
            .join("\n"),
        ),
    ]);
    matrixLines.push([
      [markers[key][0]],
      ...columns.slice(1).map((_, index) => cells.get(keyFor(key, index + 1)) ?? []),
    ]);
    for (let index = 1; index < columns.length; index++) {
      const ids = cells.get(keyFor(key, index)) ?? [];
      if (!ids.length) continue;
      const cell = block(
        "text",
        union(ids.map((number) => lines[number].bbox)),
        ids,
        key,
        // The table shows the row; its cells are the table's, not loose
        // choice text beside it.
        tableBlock,
      );
      const printed = ids.length > 1 && cellOf(table, ids, lines);
      if (printed && cellBar(printed, drawings, lines)) fractionCell(cell);
      owned.push(cell);
      tableBlock.cellBlocks.push([matrix.length - 1, index, cell]);
    }
  }
  const bold = boldCells(matrixLines, lines);
  if (bold) tableBlock.cell_bold = bold;
  if (leafRuns.some(Boolean))
    tableBlock.cell_runs = matrix.map((row, index) => (index ? row.map(() => null) : leafRuns));
  return [tableBlock, owned];
}
// A ruled data table in the stem, above every choice: numbered statements or
// any other grid whose cells all hold text (not a choice table).
// `choice`: the option it is, where each option is a table of its own.
export function stemTable(table, markers, lines, raw = {}, drawings = [], choice = null) {
  const box = table.bbox,
    rows = table.cell_boxes;
  if (
    !choice && (Object.keys(markers).length !== 4 ||
    Object.values(markers).some(([, anchor]) => anchor[1] < box[3]))
  )
    return null;
  if (rows.length < 2 || rows[0].length < 2 || rows.some((row) => row.length !== rows[0].length)) return null;
  // Merged cells belong to the header only: the rows to the last with one, and
  // the row that names the columns under a merged heading.
  const wide = (row) => rows.at(-1).filter((cell) => cell && row.some((one) => one && one[2] - one[0] > cell[2] - cell[0] + 3 && one[0] <= cell[0] + 1 && one[2] >= cell[2] - 1)).length > 1;
  const merged = rows.findLastIndex((row) => row.includes(null)) + 1,
    headRows = merged && wide(rows[merged - 1]) ? merged + 1 : merged;
  if (headRows > 3 || headRows >= rows.length) return null;
  const matrix = [],
    matrixLines = [],
    ids = [],
    headings = new Set();
  const header = headRows
    ? tableHeaders(rows, rows.at(-1).map((cell) => [cell[0], cell[2]]), rows[headRows][0][1], lines, drawings) : null;
  if (header) {
    matrix.push(header.leaf);
    matrixLines.push(header.leafLines);
    ids.push(...header.anchors);
    header.entries.forEach(({ entry, heading }) => heading && headings.add(entry.column));
  }
  for (let index = headRows; index < rows.length; index++) {
    const columns = rows[index].map((cell) =>
      Object.keys(lines)
        .filter((number) => within(cell, lines[number].bbox))
        .sort((a, b) => lines[a].bbox[1] - lines[b].bbox[1]),
    );
    ids.push(...columns.flat());
    if (!index) {
      matrix.push(
        columns.map((column, j) => {
          const bar = cellBar(rows[0][j], drawings, lines),
            heading = bar && barHeading(column, bar, lines);
          if (heading) headings.add(j);
          return heading ?? column.map((number) => normalize(lines[number])).join("\n");
        }),
      );
      matrixLines.push(columns);
      continue;
    }
    if (columns.some((column) => !column.length)) return null;
    // Some grids rule only below the heading: each line of the first column
    // starts a table row when every other line of the ruled row is level with
    // exactly one of them (a cell with no line there is blank). Otherwise the
    // ruled row is one table row whose cells keep their lines, as written
    // tables do.
    const level = (a, b) => {
      const one = lines[a].bbox,
        other = lines[b].bbox;
      return (
        Math.abs(centre(one)[1] - centre(other)[1]) <=
        0.35 * Math.min(one[3] - one[1], other[3] - other[1])
      );
    };
    const split = columns[0].map((anchor) =>
        columns.map((column, index) =>
          index ? column.filter((number) => level(anchor, number)) : [anchor],
        ),
      ),
      placed = split.flat(2),
      aligned =
        split.every((cells) => cells.every((cell) => cell.length <= 1)) &&
        new Set(placed).size === placed.length &&
        placed.length === columns.flat().length;
    for (const cells of aligned ? split : [columns]) {
      const values = cells.map((cell) =>
        cell.map((number) => normalize(lines[number])).join("\n"),
      );
      if (!values[0] || (!aligned && !values.every(Boolean))) return null;
      matrix.push(values);
      matrixLines.push(cells);
    }
  }
  if (new Set(ids).size !== ids.length) return null;
  const bold = boldCells(matrixLines, lines),
    scripts = cellScripts(matrixLines.map((row, i) => (i ? row : row.map((ids, j) => (headings.has(j) ? [] : ids)))), lines, raw);
  scripts.texts.forEach((row, i) => row.forEach((text, j) => {
    if (text != null) matrix[i][j] = text;
  }));
  return block("table", box, ids, choice, null, {
    cells: matrix,
    ...(bold ? { cell_bold: bold } : {}),
    ...(scripts.runs ? { cell_runs: scripts.runs } : {}),
    table_reasons: tableReasons(box, lines, ids, scripts.unsure.flat().some(Boolean) || Boolean(header?.entries.some(({ entry, ids: own }) =>
      header.leafLines[entry.column] !== own && mixedSizes(own, lines)))),
    header_rows: header ? header.headers ?? [matrix[0].map((text, column) => ({ column, colspan: 1, rowspan: 1, text }))] : [
      matrix[0].map((text, column) => ({
        column,
        colspan: 1,
        rowspan: 1,
        text,
      })),
    ],
  });
}
// Four tables that are the four options: each has its letter just over it or
// just left of it, and no other table's. Returns the letter of each table.
export function optionTables(tables, markers) {
  const keys = Object.keys(markers), found = new Map();
  if (keys.length !== 4 || tables.length < 4) return found;
  for (const key of keys) {
    const [x0, y0, x1, y1] = markers[key][1];
    const near = tables.filter(({ bbox: [a, b, c, d] }) => (y1 <= b + 2 && b - y1 <= 30 && a <= (x0 + x1) / 2 && (x0 + x1) / 2 <= c) ||
      (x1 <= a + 2 && a - x1 <= 40 && b - 4 <= (y0 + y1) / 2 && (y0 + y1) / 2 <= d));
    if (near.length !== 1 || found.has(near[0])) return new Map();
    found.set(near[0], key);
  }
  return found;
}
export function illustratedChoiceTable(
  table,
  markers,
  lines,
  drawings,
  images,
) {
  const cells = table.cell_boxes.flat().filter(Boolean),
    inside = (box, cell) =>
      cell[0] + 1 < box[0] &&
      cell[1] + 1 < box[1] &&
      box[2] < cell[2] - 1 &&
      box[3] < cell[3] - 1;
  // A stacked heading's or fraction's bar is not a picture, nor is a white patch.
  const arrows = headingArrows(table, drawings, lines);
  if (
    !drawings.some(
      (path) =>
        !(path.paint === "fill" && white(path)) && !arrows.includes(path) &&
        cells.some((cell) => inside(path.bbox, cell) && !isCellBar(cell, path, lines)) &&
        Math.max(path.bbox[2] - path.bbox[0], path.bbox[3] - path.bbox[1]) > 3,
    ) &&
    !images.some((image) => cells.some((cell) => inside(image.bbox, cell)))
  )
    return null;
  const box = table.bbox,
    figure = block(
      "figure",
      [box[0] - 2, box[1] - 2, box[2] + 2, box[3] + 2],
      [],
      null,
      null,
      { rasters: images.filter((image) => within(box, image.bbox)) },
    );
  const markerIds = new Map(
    Object.entries(markers).map(([key, [number]]) => [number, key]),
  );
  // A charge printed as its own raised line beside a formula ("VO₄" | "³⁻")
  // labels the cell with that formula (scripts.js ionCharges). The label
  // keeps its formula line's top: a script-size line's box rises above its
  // ink, and labels read in order of their tops.
  const placed = Object.fromEntries(Object.entries(lines).filter(([, line]) => within(box, line.bbox))),
    charges = ionCharges(placed, new Set());
  const labels = Object.entries(placed)
    .filter(([number]) => !charges.has(number))
    .map(([number, line]) => {
      const own = [number, ...[...charges].filter(([, host]) => host === number).map(([charge]) => charge)];
      const bounds = union(own.map((id) => lines[id].bbox)), printed = cellOf(table, own, lines);
      const label = block(
        "text",
        [bounds[0], line.bbox[1], bounds[2], bounds[3]],
        own,
        markerIds.get(number) ?? choiceFor(line.bbox, markers),
        figure,
      );
      return printed && cellBar(printed, drawings, lines) ? fractionCell(label) : label;
    });
  return [figure, labels];
}
export function tableDrawing(box, drawing) {
  const bounds = drawing.bbox;
  if (within(box, bounds, 1)) return true;
  const width = bounds[2] - bounds[0],
    height = bounds[3] - bounds[1];
  return (
    ((width <= 1 && height > 3) || (height <= 1 && width > 3)) &&
    within(box, bounds, 3)
  );
}
