// Question layout ported from importers/cambridge/mcq_layout.py at 1ba451e.
import { centre, gridRuleTest, union, within, linkScaleNotes } from "./geometry.js";
import {
  choiceMarkers,
  openingLine,
  regularChoices,
  choiceFor,
  textChoiceFor,
  uniqueChoiceLines,
} from "./mcq-boundaries.js";
import { contentLines } from "./written-layout.js";
import {
  choiceTable,
  lettersBeside,
  optionTables,
  stemTable,
  illustratedChoiceTable,
  tableDrawing,
  tableBars,
} from "./mcq-tables.js";
import {
  graphicBlocks,
  displayedEquations,
  choiceCaptions,
  choiceConnectors,
  intersection,
  lettersBeneath,
  lettersHalfway,
  optionStrokeBoxes,
} from "./mcq-graphics.js";
import { leaderOwner, arrowheadOwner, linkFigureLabels } from "./mcq-labels.js";
import { crossedByCurve, ruleImage, tableInk } from "./tables.js";
import { ionCharges, rowScripts } from "./scripts.js";
const normalize = (line) =>
  line.spans
    .map((span) => span.decoded_text ?? span.text)
    .join("")
    .trim();
// A line's inked extent. MuPDF can end a raised letter's line with a blank
// span on the row baseline, stretching its box down past a fraction bar, or
// put that blank inside the numerator's own span ("1 " over a bar, the space
// on the row baseline): the extent is that of its inked glyphs, when known.
// A raw glyph lying past the line's right edge is the next line's.
function inked(line, glyphs = []) {
  if (line.content_box) return line.content_box;
  const marks = glyphs.filter((glyph) => glyph.c.trim() &&
    glyph.origin[0] >= line.bbox[0] - 0.1 &&
    !(glyph.bbox[0] >= line.bbox[2] - 0.05 && glyph.bbox[2] > line.bbox[2] + 0.05));
  if (marks.length) return union(marks.map((glyph) => glyph.bbox));
  const ink = line.spans.filter((span) => span.text.trim());
  return ink.length ? union(ink.map((span) => span.bbox)) : line.bbox;
}
// furniture: page furniture to drop (mcq-boundaries.js conventions).
export function questionLines(allLines, bounds, marker, raw,
  furniture = /^(?:©|\*\d|\[Turn over|BLANK PAGE|\d{4}\/\d{2}\/[A-Z]\/)/i) {
  const result = {};
  let legalFooter = null;
  for (const [number, line] of Object.entries(contentLines(allLines))) {
    if (
      !within(bounds, line.bbox) ||
      furniture.test(line.text.trim())
    )
      continue;
    const [lead, ...body] = line.spans;
    if (
      // The notice's second paragraph can stand apart from the first, or alone.
      /^(?:permission to reproduce items|to avoid the issue of disclosure)/i.test(line.text.trim()) &&
      lead.size < 0.85 * marker.size
    ) {
      legalFooter = [lead.size, line.bbox[3]];
      continue;
    }
    if (legalFooter) {
      const [size, bottom] = legalFooter;
      if (
        Math.abs(lead.size - size) <= 0.1 * size &&
        line.bbox[1] <= bottom + 2 * size
      ) {
        legalFooter = [size, line.bbox[3]];
        continue;
      }
      legalFooter = null;
    }
    if (
      lead.text.trim() === marker.text.trim() &&
      within(marker.bbox, lead.bbox, 0.5)
    ) {
      if (body.some((span) => span.text.trim())) {
        let contentBox = union(body.map((span) => span.bbox));
        const actual = (raw[number] ?? []).filter(
          (glyph) => glyph.c.trim() && glyph.origin[0] >= marker.bbox[2] - 0.1,
        );
        if (actual.length)
          contentBox = union(actual.map((glyph) => glyph.bbox));
        result[number] = { ...line, spans: body, content_box: contentBox };
      }
    } else result[number] = line;
  }
  return result;
}
export function questionLayout(
  bounds,
  source,
  drawings,
  initialImages,
  tables,
  raw = {},
  labels = "ABCD",
  // Figure blocks already told apart by their printed frames (mcq-labelled.js).
  pictures = [],
) {
  const lines = uniqueChoiceLines(source, labels),
    printed = choiceMarkers(lines, labels),
    // Letters set close together in one string label one drawing, not a picture each.
    regular = regularChoices(printed, labels) && !Object.values(printed).some(([number]) => lines[number].together);
  // A line with a filled shape over its glyphs (an operator drawn, not
  // typed) keeps its span box: its glyphs do not cover all its ink.
  const rawOf = new Map(Object.entries(lines).map(([number, line]) => [line, raw[number]])),
    shapes = drawings.filter((drawing) => drawing.type === "f").map((drawing) => drawing.bbox),
    // Worked out once a line: a page can hold thousands of filled shapes.
    inks = new Map(),
    ink = (line) => {
      if (inks.has(line)) return inks.get(line);
      const glyphs = inked(line, rawOf.get(line));
      const box = shapes.some((shape) => shape[0] < glyphs[2] && shape[2] > glyphs[0] && shape[1] < glyphs[3] && shape[3] > glyphs[1])
        ? inked(line)
        : glyphs;
      inks.set(line, box);
      return box;
    };
  // Letters a board marks as leading their options (`leads`, set by its
  // optionLines: boards/ib/mcq.js) stand at the left of what they name, so
  // slots and choice ownership follow the letter on the left.
  const lettersLead = Object.keys(printed).length > 0 &&
    Object.values(printed).every(([number]) => lines[number]?.leads === true);
  // Letters printed beneath what they name: geometry reads them as if each
  // stood above its content (R3), unless they label one drawing (R2). The
  // stored marker blocks and the question's choices keep the printed boxes.
  const beneath = lettersBeneath(lines, drawings, initialImages, printed, regular),
    markers = beneath ? (beneath.drawing ? printed : beneath.markers)
      : lettersHalfway(lines, drawings, initialImages, printed, regular) ?? printed;
  const markerLines = new Map(
    Object.entries(markers).map(([key, [number]]) => [number, key]),
  );
  const layout = [...pictures],
    assigned = new Set();
  let available = [...drawings],
    images = [...initialImages];
  const options = optionTables(tables, printed);
  for (const found of tables) {
    const table = lettersBeside(found, printed), box = table.bbox;
    if (table.cells.length < 2) continue;
    const tableLayout = choiceTable(table, printed, lines, raw, available);
    if (!tableLayout) {
      const data = stemTable(table, printed, lines, raw, available, options.get(found) ?? null);
      if (
        data &&
        !crossedByCurve(box, available) &&
        !illustratedChoiceTable(table, printed, lines, available, images)
      ) {
        const bars = tableBars(table, available, lines);
        if (tableInk(table.cell_boxes, available.filter((drawing) => tableDrawing(box, drawing) && !bars.includes(drawing)), images))
          data.table_reasons.push("picture");
        layout.push(data);
        for (const id of data.lines) assigned.add(id);
        available = available.filter((drawing) => !tableDrawing(box, drawing));
        images = images.filter((image) => !(ruleImage(image, false) && within(box, image.bbox, 1)));
      }
      continue;
    }
    const illustrated = illustratedChoiceTable(
      table,
      printed,
      lines,
      available,
      images,
    );
    if (illustrated) {
      const [figure, labels] = illustrated;
      layout.push(figure, ...labels);
      for (const label of labels)
        for (const id of label.lines) assigned.add(id);
      available = available.filter((drawing) => !tableDrawing(box, drawing));
      images = images.filter((image) => !within(box, image.bbox, 1));
      continue;
    }
    const [header, cells] = tableLayout,
      bars = tableBars(table, available, lines);
    if (tableInk(table.cell_boxes, available.filter((drawing) => tableDrawing(box, drawing) && !bars.includes(drawing)), images))
      header.table_reasons.push("picture");
    layout.push(header, ...cells);
    for (const block of [header, ...cells])
      for (const id of block.lines) assigned.add(id);
    available = available.filter((drawing) => !tableDrawing(box, drawing));
    // Rules painted as images are the table's ruling.
    images = images.filter((image) => !(ruleImage(image, false) && within(box, image.bbox, 1)));
  }
  const legend = swatchKeys(lines, available, assigned, markerLines);
  available = available.filter(
    (drawing) => !legend.some((key) => key.paths.includes(drawing)),
  );
  const diagrams = markedDiagrams(lines, available, assigned, markerLines);
  available = available.filter(
    (drawing) => !diagrams.some((diagram) => diagram.paths.includes(drawing)),
  );
  const symbols = inlineSymbols(lines, available, assigned);
  available = available.filter(
    (drawing) => !symbols.some((symbol) => symbol.paths.includes(drawing)),
  );
  // A short rule with text just above and below it is a fraction bar: notation,
  // not artwork. It is placed in a choice as a unit (fractionChoice). A rule
  // of a ruled grid is never a bar.
  const gridRule = gridRuleTest(drawings.map((drawing) => drawing.bbox));
  const fractionBars = available.filter((drawing) => {
    const [x0, y0, x1, y1] = drawing.bbox;
    if (y1 - y0 > 1.2 || x1 - x0 < 2 || gridRule(drawing.bbox)) return false;
    const over = (box) => {
      const middle = (box[0] + box[2]) / 2;
      return x0 - 1 <= middle && middle <= x1 + 1 && box[2] - box[0] <= (x1 - x0) + 3;
    };
    const gap = (box) => (box[3] - box[1]) * 0.6;
    const boxes = Object.values(lines).map(ink);
    return boxes.some((box) => over(box) && box[3] <= y0 + 1 && y0 - box[3] <= gap(box)) &&
      boxes.some((box) => over(box) && box[1] >= y1 - 1 && box[1] - y1 <= gap(box));
  });
  available = available.filter((drawing) => !fractionBars.includes(drawing));
  // The bar a part (by inked extent) sits on or hangs from, within 0.6 of
  // its height (the gap a printed fraction leaves either side of its bar).
  const fractionBar = (box) => {
    const height = box[3] - box[1], middle = (box[0] + box[2]) / 2;
    return fractionBars.find((bar) =>
      bar.bbox[0] - 1 <= middle && middle <= bar.bbox[2] + 1 &&
      ((box[3] <= bar.bbox[1] + 1 && bar.bbox[1] - box[3] <= height * 0.6) ||
        (box[1] >= bar.bbox[3] - 1 && box[1] - bar.bbox[3] <= height * 0.6)));
  };
  // A stacked fraction is placed as a unit: every part takes the choice of
  // the bar and all its parts together, never the letter nearest that part.
  const fractionChoices = new Map();
  const fractionChoice = (bar) => {
    if (!fractionChoices.has(bar)) {
      const parts = Object.values(lines).map(ink).filter((box) => fractionBar(box) === bar);
      fractionChoices.set(bar, textChoiceFor(union([bar.bbox, ...parts]), markers, lettersLead));
    }
    return fractionChoices.get(bar);
  };
  // Scripts printed as lines of their own against a fraction part (the "–"
  // and "6" of 10⁻⁶ over a bar) are placed with their fraction: a line in a
  // smaller size starting within half its height of a part's right edge, or
  // of a script already placed so, on the part's row.
  const largest = (line) => Math.max(0, ...line.spans.filter((span) => span.text.trim()).map((span) => span.size));
  const scriptBars = new Map(), hosts = [];
  for (const [number, line] of Object.entries(lines)) {
    const bar = fractionBar(ink(line));
    if (bar) hosts.push({ box: ink(line), size: largest(line), bar });
  }
  for (let added = hosts.length > 0; added; ) {
    added = false;
    for (const [number, line] of Object.entries(lines)) {
      if (scriptBars.has(number) || markerLines.has(number) || fractionBar(ink(line))) continue;
      const box = ink(line), height = box[3] - box[1], size = largest(line);
      const host = hosts.find((part) =>
        size > 0 && size < part.size * 0.85 &&
        box[0] >= part.box[0] && box[0] - part.box[2] <= height * 0.5 &&
        Math.min(box[3], part.box[3]) - Math.max(box[1], part.box[1]) > 0);
      if (!host) continue;
      scriptBars.set(number, host.bar);
      hosts.push({ box, size: host.size, bar: host.bar });
      added = true;
    }
  }
  const figures = graphicBlocks(bounds, available, images, markers, regular, lettersLead);
  displayedEquations(figures, lines, available, assigned);
  // Each marked diagram is one figure of its own; its text pieces are its labels.
  const diagramPieces = new Map();
  for (const diagram of diagrams) {
    if (regular) diagram.choice = choiceFor(diagram.box, markers, lettersLead);
    for (const number of diagram.pieces) diagramPieces.set(number, diagram);
    delete diagram.paths;
    delete diagram.pieces;
    figures.push(diagram);
  }
  // The stem drawings that letters beneath them label (R2).
  const labelled = beneath?.drawing
    ? figures.filter((figure) => figure.choice === null && intersection(figure.box, beneath.drawing))
    : [];
  for (const key of legend) delete key.paths;
  for (const symbol of symbols) {
    delete symbol.paths;
    if (regular) symbol.choice = choiceFor(symbol.box, markers, lettersLead);
  }
  const tableRules = drawings
    .filter(
      (drawing) =>
        !available.includes(drawing) &&
        Math.min(
          drawing.bbox[2] - drawing.bbox[0],
          drawing.bbox[3] - drawing.bbox[1],
        ) <= 1,
    )
    .map((drawing) => drawing.seqno);
  for (const figure of figures) figure.excluded_paints = tableRules;
  layout.push(...figures, ...symbols, ...legend, ...legend.flatMap((key) => key.labels));
  for (const key of legend) delete key.labels;
  if (regular)
    layout.push(...choiceCaptions(figures, lines, markers, assigned, lettersLead));
  layout.push(...keyLegends(lines, assigned, layout, markerLines));
  let previousStem = null;
  const rowPieces = [], pieceBars = new Map();
  const contentBottom = Math.max(
    -Infinity,
    ...figures.map((figure) => figure.box[3]),
    ...[...markerLines.keys()].map((number) => lines[number].bbox[3]),
  );
  const firstLine = openingLine(lines),
    stemLeft = firstLine ? (firstLine.content_box ?? firstLine.bbox)[0] : null;
  const charges = ionCharges(lines, assigned);
  const markerSize = Math.max(
    0,
    ...[...markerLines.keys()].map((number) => lines[number].spans[0]?.size ?? 0),
  );
  // A bracket drawn in pieces (⎛ ⎜ ⎝) beside a fraction bar is placed with
  // the fraction (fractionChoice), and so are the script on its closing
  // piece and a factor ending at its opening piece on the bar's row:
  // 4π(ΔR/R)³. A radical sign over a fraction (radicals.js) opens like one.
  const fenceBars = new Map(), fences = [];
  const pieceLine = (line) => /^(?:[\u239b-\u23ad\uf8eb-\uf8ed\uf8f6-\uf8f8]+|√)$/u.test(normalize(line).replace(/\s+/g, ""));
  for (const [number, line] of Object.entries(lines).filter(([, line]) => pieceLine(line)).sort(([, a], [, b]) => ink(a)[1] - ink(b)[1])) {
    const box = ink(line), fence = fences.find((other) => Math.abs(other.box[0] - box[0]) <= 1 && box[1] - other.box[3] <= 2);
    if (fence) {
      fence.numbers.push(number);
      fence.box = union([fence.box, box]);
    } else fences.push({ numbers: [number], box });
  }
  for (const fence of fences) {
    const reach = (fence.box[3] - fence.box[1]) * 0.5;
    const bar = fractionBars.find((bar) => {
      const y = (bar.bbox[1] + bar.bbox[3]) / 2;
      return fence.box[1] < y && y < fence.box[3] &&
        Math.min(Math.abs(bar.bbox[0] - fence.box[2]), Math.abs(fence.box[0] - bar.bbox[2])) <= reach;
    });
    if (!bar) continue;
    for (const number of fence.numbers) fenceBars.set(number, bar);
    const y = (bar.bbox[1] + bar.bbox[3]) / 2, closing = fence.box[0] >= bar.bbox[2] - 1;
    for (const [number, line] of Object.entries(lines)) {
      const box = ink(line);
      if (fenceBars.has(number) || markerLines.has(number)) continue;
      const script = line.spans.every((span) => !span.text.trim() || span.size < markerSize * 0.85) &&
        box[0] >= fence.box[2] - 1 && box[0] - fence.box[2] <= 3 &&
        fence.box[1] - 2 <= box[3] && box[3] <= (fence.box[1] + fence.box[3]) / 2;
      const factor = box[1] < y && y < box[3] && box[0] < fence.box[0] && box[2] >= fence.box[0] - (box[3] - box[1]) * 0.5;
      if (closing ? script : factor) fenceBars.set(number, bar);
    }
  }
  for (const [number, line] of Object.entries(lines)) {
    if (assigned.has(number) || charges.has(number)) continue;
    let box = line.content_box ?? line.bbox,
      key = markerLines.get(number) ?? null;
    // A fraction's part is placed by its ink.
    if (fractionBar(ink(line))) box = ink(line);
    const text = normalize(line),
      height = box[3] - box[1];
    // A line in the question-number margin below every figure and choice
    // ("Space for working") belongs to no choice and labels no figure. A line
    // under a figure's span (give or take a line height) and within two line
    // heights of its bottom is that figure's label, however far left it starts.
    // (A fraction's part or script is never such a line: the p of mₚ under
    // the last option's bar, lower than its letter.)
    const margin =
      key === null &&
      !fractionBar(box) && !scriptBars.has(number) && !fenceBars.has(number) &&
      stemLeft !== null &&
      box[0] < stemLeft - height &&
      box[1] >= contentBottom &&
      !figures.some((figure) =>
        figure.box[0] - height <= box[0] && box[2] <= figure.box[2] + height &&
        box[1] - figure.box[3] <= 2 * height);
    if (margin) {
      layout.push({ kind: "text", box, lines: [number], choice: null, owner: null });
      continue;
    }
    if (key === null && regular) {
      const bar = fractionBar(box) ?? fenceBars.get(number) ?? scriptBars.get(number);
      if (bar) key = fractionChoice(bar);
      // Small raised print (a nuclide's prescript or charge) rises above its
      // row, so its centre can fall in the row above: it belongs to the row
      // whose letter line its bottom edge sits on.
      else if (line.spans.every((span) => !span.text.trim() || span.size < markerSize * 0.85))
        key = choiceFor([box[0], box[3], box[2], box[3]], markers, lettersLead);
      if (key === null && !bar) key = textChoiceFor(box, markers, lettersLead);
      // Letters inside one drawing name its parts: its other words are its own.
      if (key !== null && !markerLines.has(number) && figures.some((figure) => figure.labelled && Object.values(markers).every(([, letter]) => within(figure.box, letter)))) key = null;
    }
    const stemSentence =
      key === null &&
      stemLeft !== null &&
      Math.abs(box[0] - stemLeft) <= height * 0.5 &&
      // A wrapped stem line may open with a number or lower-case word.
      text.endsWith(".") &&
      [...text.matchAll(/\p{L}+/gu)].length >= 3;
    const wrappedStem =
      key === null &&
      previousStem &&
      /^\p{Ll}/u.test(text) &&
      previousStem.box[0] - 2 <= box[0] &&
      box[0] <= previousStem.box[0] + height &&
      previousStem.box[1] < box[1] &&
      box[1] <= previousStem.box[3] + height * 0.5 &&
      !/[.?!:]$/.test(normalize(lines[previousStem.lines[0]]));
    // Either side of a fraction bar is part of the fraction, never a label;
    // nor is the prose printed on its row beside it, the sentence the
    // fraction stands in ("What are λ/d and λ/b?").
    // A script set against a fraction part (the ₀ of λ₀ under a bar) is the part's.
    const size = Math.max(0, ...line.spans.filter((span) => span.text.trim()).map((span) => span.size));
    const partScript = fractionBars.length > 0 && Object.values(lines).some((other) => {
      if (other === line) return false;
      const part = ink(other), otherSize = Math.max(0, ...other.spans.map((span) => span.size));
      return size < otherSize * 0.85 && fractionBar(part) &&
        box[0] >= part[0] && box[0] - part[2] <= height * 0.5 &&
        Math.min(box[3], part[3]) - Math.max(box[1], part[1]) > 0;
    });
    const inFraction = Boolean(fractionBar(box)) || partScript || scriptBars.has(number) || fenceBars.has(number) || fractionBars.some((bar) => {
      const y = (bar.bbox[1] + bar.bbox[3]) / 2;
      return box[1] < y && y < box[3] && !figures.some((figure) => within(figure.box, box, 0)) &&
        (Math.abs(box[2] - bar.bbox[0]) <= height * 1.5 || Math.abs(box[0] - bar.bbox[2]) <= height * 1.5);
    });
    // A fraction part and a line of another row never join as row pieces
    // ("5.0² ×" over a bar beside "h =" on the bar's row).
    const lineBar = fractionBar(ink(line)) ?? null;
    const edge = (piece, side) =>
      piece.lines.map((id) => lines[id]).reduce((a, b) =>
        side === "right" ? (b.bbox[2] > a.bbox[2] ? b : a) : (b.bbox[0] < a.bbox[0] ? b : a));
    const rowMate = (piece) =>
      piece.choice === key && piece.lines.length && (pieceBars.get(piece) ?? null) === lineBar &&
      Math.min(box[3], piece.box[3]) - Math.max(box[1], piece.box[1]) > height * 0.5;
    // A piece touching the end of a line that ends in a superscript on its
    // row continues it, even beside a figure ("… for 1.0 × 10⁻³" | "s.").
    const continued = markerLines.has(number) || diagramPieces.has(number)
      ? null
      : rowPieces.find((piece) => {
          if (!rowMate(piece) || box[0] < piece.box[2] - height * 0.3 || box[0] - piece.box[2] > height * 0.3) return false;
          const a = rowScripts(edge(piece, "right")), b = rowScripts(line);
          return a.endsRaised && !a.lowered && !b.lowered;
        });
    if (continued) {
      continued.box = union([continued.box, box]);
      continued.lines.push(number);
      continue;
    }
    const candidates = figures.filter(
      (figure) =>
        !inFraction &&
        !wrappedStem &&
        !stemSentence &&
        (figure.choice === key || (!regular && markerLines.has(number))) &&
        (within(figure.box, box, 32) ||
          // A label centred over a small drawing sits farther from its ink.
          (box[3] <= figure.box[1] &&
            figure.box[1] - box[3] <= 4 * height &&
            Math.abs(centre(figure.box)[0] - centre(box)[0]) <=
              Math.max(height, (figure.box[2] - figure.box[0]) / 4))) &&
        text.length <= 45 &&
        !text.endsWith("?"),
    );
    let anchor = null;
    let owner =
      candidates.sort(
        (a, b) =>
          Math.abs(centre(a.box)[0] - centre(box)[0]) -
          Math.abs(centre(b.box)[0] - centre(box)[0]),
      )[0] ?? null;
    if (
      wrappedStem &&
      stemLeft !== null &&
      box[0] - stemLeft > height &&
      Math.abs(box[0] - previousStem.box[0]) <= height * 0.3 &&
      text.length > 0 &&
      text.length <= 45 &&
      !/[?.:]$/.test(text) &&
      normalize(lines[previousStem.lines[0]]).length <= 45
    ) {
      const target = leaderOwner(
        box,
        figures.filter((figure) => figure.choice === null),
        available,
      );
      if (
        target &&
        (Math.max(previousStem.box[2], box[2]) <= target.figure.box[0] ||
          Math.min(previousStem.box[0], box[0]) >= target.figure.box[2])
      ) {
        previousStem.box = union([previousStem.box, box]);
        previousStem.lines.push(number);
        previousStem.owner = target.figure;
        previousStem.leader_anchor = target.point;
        previousStem = null;
        continue;
      }
    }
    if (
      !owner &&
      !inFraction &&
      !wrappedStem &&
      !stemSentence &&
      !markerLines.has(number) &&
      text.length > 0 &&
      text.length <= 45 &&
      !/[?.:]$/.test(text)
    ) {
      const local = figures.filter((figure) => figure.choice === key);
      const found =
        leaderOwner(box, local, available) ??
        arrowheadOwner(box, local, available);
      owner = found?.figure ?? null;
      anchor = found ? [owner, found.point] : null;
    }
    if (owner && markerLines.has(number) && regular) owner = null;
    // A letter naming part of one labelled diagram belongs to that diagram.
    if (markerLines.has(number))
      owner = figures.find((figure) => figure.labelled && within(figure.box, box, height)) ?? owner;
    // Letters beneath one drawing are its labels (R2); a letter at the end of
    // a leader points at the leader's other end.
    if (markerLines.has(number) && labelled.length) {
      const found = leaderOwner(box, labelled, available);
      const area = (figure) => {
        const shared = intersection(figure.box, beneath.drawing);
        return (shared[2] - shared[0]) * (shared[3] - shared[1]);
      };
      owner = found?.figure ?? labelled.toSorted((a, b) => area(b) - area(a))[0];
      anchor = found ? [owner, found.point] : null;
    }
    // The text pieces of a marked diagram are its labels (R4).
    if (diagramPieces.has(number)) {
      owner = diagramPieces.get(number);
      key = owner.choice;
      anchor = null;
    }
    if (
      owner &&
      line.spans.some((span) => !span.text.trim()) &&
      !line.content_box
    ) {
      const ink = line.spans
        .filter((span) => span.text.trim())
        .map((span) => span.bbox);
      if (ink.length) box = union(ink);
    }
    // A choice letter printed inside its choice table belongs to that table.
    if (!owner && markerLines.has(number))
      owner =
        layout.find(
          (table) =>
            table.kind === "table" &&
            table.cells?.some((row) => row[0] === key) &&
            within(table.box, box),
        ) ?? null;
    // MuPDF ends a line after a superscript ("3.0 × 10⁸" | "m s⁻¹ to"): a piece
    // touching the text line before it on the same row, in the stem or the
    // same choice, continues that line.
    // Two touching pieces of one printed row: the left ends in a superscript
    // (neither has subscripts, which nuclide prescripts would), or a charge
    // stacks on the left's closing subscript ("CrO₄" | "²⁻(aq) + …").
    // A piece ending in an operator ("CO(g) ⇌" | "CH₃OH(g)") continues too.
    // (Figures with a short drawn bar between them are halves of a fraction,
    // no charge on a subscript: the "2" ending "mgh – 2" and the "1" opening
    // "1 mv²" of mgh − ½mv².)
    const barred = (left, right) => {
      const low = left.spans.filter((span) => span.text.trim()).at(-1), high = right.spans.filter((span) => span.text.trim())[0];
      return Boolean(low?.bbox && high?.bbox) && drawings.some(({ bbox: [x0, y0, x1, y1] }) =>
        y1 - y0 <= 1.2 && x1 - x0 <= 30 && y0 >= high.origin[1] - 0.5 && y1 <= low.origin[1] - low.size * 0.5 &&
        x0 <= Math.min(low.bbox[2], high.bbox[2]) && x1 >= Math.max(low.bbox[0], high.bbox[0]));
    };
    // (A lone script-size number after the operator is the prescript of the
    // symbol after it: the mass number 247 of Np in "Am →" | "247".)
    const prescript = (left, right) => {
      const ink = right.spans.filter((span) => span.text.trim()), size = Math.max(0, ...left.spans.filter((span) => span.text.trim()).map((span) => span.size));
      return ink.length > 0 && ink.every((span) => span.size < size * 0.85) && /^[\d\s]+$/.test(normalize(right));
    };
    const joins = (left, right) => {
      const a = rowScripts(left), b = rowScripts(right);
      return (a.endsRaised && !a.lowered && !b.lowered) || (a.endsLowered && b.startsRaised && !barred(left, right)) ||
        (/[→⇌⇋←+=]$/.test(normalize(left)) && !prescript(left, right));
    };
    // An arrow is printed with wide spaces either side ("CH₃CHBrCH₃ →" | "Q").
    const meets = (gap, left, right) =>
      gap <= height * 0.3
        ? joins(left, right)
        : gap <= height * 0.8 && (/[→⇌⇋←]$/.test(normalize(left)) || /^[→⇌⇋←]/.test(normalize(right)));
    const before =
      owner === null && !markerLines.has(number)
        ? rowPieces.find(
            (piece) =>
              rowMate(piece) &&
              ((box[0] >= piece.box[2] - height * 0.3 && meets(box[0] - piece.box[2], edge(piece, "right"), line)) ||
                (piece.box[0] >= box[2] - height * 0.3 && meets(piece.box[0] - box[2], line, edge(piece, "left")))),
          )
        : null;
    if (before) {
      before.box = union([before.box, box]);
      before.lines.push(number);
      continue;
    }
    const block = { kind: "text", box, lines: [number], choice: key, owner };
    // Only a leader that still decides the owner gives the label an anchor.
    if (anchor && anchor[0] === owner) block.leader_anchor = anchor[1];
    layout.push(block);
    if (owner === null && !markerLines.has(number)) {
      rowPieces.push(block);
      pieceBars.set(block, lineBar);
    }
    if (key === null && owner === null) previousStem = block;
  }
  for (const [charge, host] of charges) {
    const block = layout.find((other) => other.kind === "text" && other.lines.includes(host));
    if (!block) continue;
    block.lines.push(charge);
    block.box = union([block.box, lines[charge].bbox]);
  }
  linkScaleNotes(
    layout,
    new Map(
      layout
        .filter((block) => block.kind === "text")
        .map((block) => [
          block,
          block.lines.map((number) => normalize(lines[number])).join(" "),
        ]),
    ),
  );
  for (const figure of figures)
    linkFigureLabels(figure, layout, lines, available);
  joinNestedFigures(layout);
  mergeBridgedFigures(layout);
  joinStackedLabels(layout, lines, legend, drawings);
  joinLabelRows(layout, lines);
  joinAroundSymbols(layout, symbols, lines);
  joinAxisScales(layout, lines);
  joinOriginLabels(layout, lines);
  detachTrailingText(layout, markerLines);
  if (regular && !figures.length) {
    const connectors = choiceConnectors(layout, available, markers);
    if (connectors) layout.push(connectors);
  }
  layout.sort(
    (a, b) =>
      Math.round(a.box[1] / 2) - Math.round(b.box[1] / 2) ||
      a.box[0] - b.box[0],
  );
  return { blocks: layout, markers: printed, lines };
}
// A drawing wholly inside another's area (the symbols of a pedigree's key) is
// part of that figure, whose picture shows it already.
function joinNestedFigures(layout) {
  const figures = layout.filter((block) => block.kind === "figure" && !block.inline);
  for (const inner of figures) {
    const outer = figures.find((other) => other !== inner && layout.includes(other) && other.choice === inner.choice && (!other.excluded_paints?.length || other.excluded_paints === inner.excluded_paints) &&
      inner.box[0] >= other.box[0] && inner.box[1] >= other.box[1] && inner.box[2] <= other.box[2] && inner.box[3] <= other.box[3]);
    if (!outer) continue;
    outer.rasters = [...outer.rasters, ...inner.rasters];
    for (const block of layout) if (block.owner === inner) block.owner = outer;
    layout.splice(layout.indexOf(inner), 1);
  }
}
// One diagram split by its own labels: a flow chart whose middle step is text
// leaves a gap between path groups. Merge side-by-side figures when the gap is
// spanned by labels they already own.
function mergeBridgedFigures(layout) {
  const figures = layout
    .filter((block) => block.kind === "figure")
    .sort((a, b) => a.box[0] - b.box[0]);
  for (let index = 0; index < figures.length - 1; index++) {
    const left = figures[index],
      right = figures[index + 1],
      gap = right.box[0] - left.box[2],
      top = Math.max(left.box[1], right.box[1]),
      bottom = Math.min(left.box[3], right.box[3]);
    if (
      gap <= 0 ||
      left.inline ||
      right.inline ||
      left.choice !== right.choice ||
      bottom - top <
        0.5 *
          Math.min(left.box[3] - left.box[1], right.box[3] - right.box[1])
    )
      continue;
    const bridge = layout.filter(
      (block) =>
        block.kind === "text" &&
        [left, right].includes(block.owner) &&
        left.box[2] < centre(block.box)[0] &&
        centre(block.box)[0] < right.box[0] &&
        top <= centre(block.box)[1] &&
        centre(block.box)[1] <= bottom,
    );
    if (!bridge.length) continue;
    const span = union(bridge.map((block) => block.box)),
      reach = span[3] - span[1];
    if (span[0] - left.box[2] > reach || right.box[0] - span[2] > reach)
      continue;
    left.box = union([left.box, right.box]);
    left.rasters = [...left.rasters, ...right.rasters];
    if (left.excluded_paints || right.excluded_paints)
      left.excluded_paints = [
        ...new Set([
          ...(left.excluded_paints ?? []),
          ...(right.excluded_paints ?? []),
        ]),
      ];
    for (const block of layout) if (block.owner === right) block.owner = left;
    layout.splice(layout.indexOf(right), 1);
    figures.splice(index + 1, 1);
    index--;
  }
}
// A figure label set over two lines ("energy" above "release") is one label:
// same owner, centred on each other, with no more than half a line between.
function joinStackedLabels(layout, lines, keys, drawings = []) {
  const text = (block) =>
    block.lines.map((number) => normalize(lines[number])).join(" ");
  // A rule drawn between two lines (a boundary between "air" and "glass")
  // separates them: they label either side of it. A bar no wider than the
  // wider line by more than a line height is a caption's fraction bar
  // ("speed" over "m / s"), which joins them.
  const ruled = (upper, lower) => drawings.some(({ bbox: [x0, y0, x1, y1] }) =>
    y1 - y0 <= 2 &&
    x1 - x0 > Math.max(upper.box[2] - upper.box[0], lower.box[2] - lower.box[0]) + (upper.box[3] - upper.box[1]) &&
    y0 >= upper.box[3] - 2 && y1 <= lower.box[1] + 2 &&
    x0 < Math.min(upper.box[2], lower.box[2]) && x1 > Math.max(upper.box[0], lower.box[0]));
  // Figure labels only: table cells in adjacent rows are separate answers, and
  // so are the entries of a key (already read with their second lines).
  const labels = layout
    .filter(
      (block) =>
        block.kind === "text" &&
        ["figure", "graph"].includes(block.owner?.kind) &&
        !keys.includes(block.owner),
    )
    .sort((a, b) => a.box[1] - b.box[1]);
  const loose = layout.filter(
    (block) => block.kind === "text" && !block.owner && block.lines.length === 1,
  );
  for (const upper of labels) {
    if (!layout.includes(upper)) continue;
    const height = upper.box[3] - upper.box[1];
    if (!/\p{L}{2}/u.test(text(upper))) continue;
    // The second line may not be attached yet ("maximum" / "temperature").
    const lower = [...labels, ...loose].find(
      (block) =>
        block !== upper &&
        /\p{L}/u.test(text(block)) &&
        layout.includes(block) &&
        (block.owner === upper.owner || !block.owner) &&
        block.choice === upper.choice &&
        block.box[1] >= upper.box[3] - height * 0.2 &&
        block.box[1] - upper.box[3] <= height * 0.5 &&
        (Math.abs(centre(block.box)[0] - centre(upper.box)[0]) <= height * 0.5 ||
          Math.abs(block.box[0] - upper.box[0]) <= height * 0.2) &&
        !ruled(upper, block),
    );
    if (!lower) continue;
    upper.box = union([upper.box, lower.box]);
    upper.lines.push(...lower.lines);
    layout.splice(layout.indexOf(lower), 1);
  }
}
// Text pieces on one baseline with small painted marks in the gap between
// them AND above, below or outside them (the dots and crosses round the
// symbols of a dot-and-cross diagram) are one drawing, not a sentence with an
// inline symbol (R4): one figure holding every such mark, whatever its size,
// with the pieces as its labels. A mark is small when neither side exceeds two
// fifths of the text height (a printed dot or cross is a fifth to a third; a
// symbol set in a sentence is half the height or more). Marks count as around a
// piece within half its height of it. Crosses painted together as one path
// (short strokes, each crossing another at its middle) are looked at one by one.
function markedDiagrams(lines, painted, assigned, markerLines) {
  const drawings = painted.flatMap((drawing) => {
    const items = drawing.items ?? [];
    const crossed = ([, a, b]) => items.some(([, c, d]) => c !== a && Math.hypot(a[0] + b[0] - c[0] - d[0], a[1] + b[1] - c[1] - d[1]) <= 1);
    const apart = items.length >= 4 && items.every(([op, a, b]) => op === "l" && Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) <= 12) && items.every(crossed);
    return apart ? items.map(([, a, b]) => ({ bbox: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])], whole: drawing })) : [drawing];
  });
  const rows = Object.entries(lines)
    .filter(([number]) => !assigned.has(number) && !markerLines.has(number))
    .map(([number, line]) => ({
      number,
      box: line.content_box ?? line.bbox,
      baseline: line.spans[0]?.origin[1],
      size: line.spans[0]?.size ?? 0,
    }));
  // An axis's tick (a short straight stroke standing on a straight line at
  // least 30 pt long, across it) is no dot or cross of a diagram.
  const thin = ([x0, y0, x1, y1], k) => (k ? y1 - y0 : x1 - x0) <= 0.5;
  const rules = drawings.filter(({ bbox: b }) => [0, 1].some((k) => thin(b, k) && b[2 + 1 - k] - b[1 - k] >= 30));
  const tick = ({ bbox: b }) => [0, 1].some((k) => thin(b, k) && rules.some(({ bbox: r }) => thin(r, 1 - k) &&
    r[k] - 0.5 <= b[k] && b[k + 2] <= r[k + 2] + 0.5 && [b[1 - k], b[3 - k]].some((end) => Math.abs(end - r[1 - k]) <= 0.5)));
  const small = (drawing, height) => !tick(drawing) &&
    Math.max(drawing.bbox[2] - drawing.bbox[0], drawing.bbox[3] - drawing.bbox[1]) <= height * 0.4;
  const near = (drawing, box, height) =>
    Math.max(
      box[0] - drawing.bbox[2],
      drawing.bbox[0] - box[2],
      box[1] - drawing.bbox[3],
      drawing.bbox[1] - box[3],
    ) <= height / 2;
  const found = [];
  for (const row of rows) {
    const height = row.box[3] - row.box[1];
    const right = rows.find(
      (other) =>
        other !== row &&
        Math.abs(other.baseline - row.baseline) < row.size * 0.3 &&
        other.box[0] > row.box[2] &&
        other.box[0] - row.box[2] <= 2 * height,
    );
    if (!right) continue;
    const gap = [row.box[2] - 1, row.box[1] - height * 0.25, right.box[0] + 1, row.box[3] + height * 0.25];
    const inGap = drawings.filter(
      (drawing) =>
        gap[0] <= drawing.bbox[0] &&
        drawing.bbox[2] <= gap[2] &&
        gap[1] <= drawing.bbox[1] &&
        drawing.bbox[3] <= gap[3],
    );
    if (!inGap.length || !inGap.every((drawing) => small(drawing, height))) continue;
    const around = drawings.some(
      (drawing) =>
        !inGap.includes(drawing) &&
        small(drawing, height) &&
        [row.box, right.box].some((box) => near(drawing, box, height)),
    );
    if (!around) continue;
    // Pairs sharing a piece ("O" | "C", "C" | "O") are one diagram.
    const pieces = [row, right],
      joined = found.filter((diagram) => pieces.some((piece) => diagram.includes(piece)));
    for (const diagram of joined) found.splice(found.indexOf(diagram), 1);
    found.push([...new Set([...pieces, ...joined.flat()])]);
  }
  return found.map((pieces) => {
    const paths = drawings.filter((drawing) =>
      pieces.some((piece) => {
        const height = piece.box[3] - piece.box[1];
        return small(drawing, height) && near(drawing, piece.box, height);
      }),
    );
    const [x0, y0, x1, y1] = union([...paths.map((drawing) => drawing.bbox), ...pieces.map((piece) => piece.box)]);
    return {
      kind: "figure",
      box: [x0 - 1.25, y0 - 1.25, x1 + 1.25, y1 + 1.25],
      choice: null,
      rasters: [],
      lines: [],
      owner: null,
      paths: paths.map((drawing) => drawing.whole ?? drawing),
      pieces: pieces.map((piece) => piece.number),
    };
  });
}
// A small drawing printed inside a text line, between words on the same
// baseline ("represented by ⊗ ?"), is a symbol of that sentence, not part of a
// nearby diagram. It becomes its own figure.
function inlineSymbols(lines, drawings, assigned) {
  const rows = Object.entries(lines)
    .filter(([number]) => !assigned.has(number))
    .map(([number, line]) => ({
      number,
      box: line.content_box ?? line.bbox,
      baseline: line.spans[0]?.origin[1],
      size: line.spans[0]?.size ?? 0,
    }));
  const symbols = [];
  for (const row of rows) {
    const height = row.box[3] - row.box[1];
    const right = rows.find(
      (other) =>
        other !== row &&
        Math.abs(other.baseline - row.baseline) < row.size * 0.3 &&
        other.box[0] > row.box[2] &&
        other.box[0] - row.box[2] <= 2 * height,
    );
    if (!right) continue;
    const gap = [row.box[2] - 1, row.box[1] - height * 0.25, right.box[0] + 1, row.box[3] + height * 0.25];
    const paths = drawings.filter(
      (drawing) =>
        gap[0] <= drawing.bbox[0] &&
        drawing.bbox[2] <= gap[2] &&
        gap[1] <= drawing.bbox[1] &&
        drawing.bbox[3] <= gap[3],
    );
    if (!paths.length) continue;
    const box = union(paths.map((drawing) => drawing.bbox));
    if (box[3] - box[1] < height * 0.5) continue;
    symbols.push({
      kind: "figure",
      box,
      choice: null,
      rasters: [],
      lines: [],
      owner: null,
      inline: [row.number, right.number],
      paths,
    });
  }
  return symbols;
}
// The words either side of an inline symbol are one sentence.
function joinAroundSymbols(layout, symbols, lines) {
  for (const symbol of symbols) {
    const [before, after] = symbol.inline.map((number) =>
      layout.find(
        (block) => block.kind === "text" && block.lines.includes(number),
      ),
    );
    delete symbol.inline;
    if (!before || !after || before === after) continue;
    before.box = union([before.box, after.box]);
    before.lines.push(...after.lines);
    if (before.owner && before.owner !== after.owner) before.owner = null;
    layout.splice(layout.indexOf(after), 1);
  }
}
// Words that may head a key (legend). Board wording, kept as data: the key
// rules below recognise a key by its entries and read a heading only as a cue.
export const keyHeadings = ["key", "legend"];
const headingPattern = new RegExp(`^(?:${keyHeadings.join("|")})\\s*:?$`, "i");
const keyHeading = (line) => headingPattern.test(normalize(line));
// Key lines are never choice-marker lines or text already placed (table cells).
const keyCandidates = (lines, assigned, markerLines) =>
  Object.entries(lines)
    .filter(([number]) => !assigned.has(number) && !markerLines.has(number))
    .sort((a, b) => a[1].bbox[1] - b[1].bbox[1]);
// A key is a column of two or more left-aligned entries, each a marker and its
// label. Here the marker is a symbol: "✓ = needed", "✗ = not needed" stacked,
// optionally under a heading. Without a heading only a lone non-alphanumeric
// glyph before "=" counts, so choice rows and equations ("x = 2") never do.
// The key is one block explaining the table or stem figure beside it, or the
// whole question; it belongs to no answer choice.
function keyLegends(lines, assigned, layout, markerLines) {
  const entries = keyCandidates(lines, assigned, markerLines);
  const entry = (line, headed) =>
    (headed ? /\S\s*=\s*\S/u : /^[^\p{L}\p{N}\s]\s*=\s*\p{L}/u).test(normalize(line));
  const legends = [];
  for (const [number, line] of entries) {
    if (assigned.has(number)) continue;
    const headed = keyHeading(line);
    if (!headed && !entry(line, false)) continue;
    const ids = [number],
      lineHeight = line.bbox[3] - line.bbox[1];
    let last = line.bbox;
    for (;;) {
      const height = last[3] - last[1];
      // The first entry may stand up to two line heights under its heading (a
      // blank half-line before it is common: 1.1 lines in Cambridge 0654_y17_qp_2
      // Q31); later entries are stacked within one line height.
      const reach = headed && ids.length === 1 ? 2 * lineHeight : height;
      const next = entries.find(
        ([id, other]) =>
          !ids.includes(id) &&
          !assigned.has(id) &&
          other.bbox[1] >= last[3] - height * 0.3 &&
          other.bbox[1] - last[3] <= reach &&
          Math.abs(other.bbox[0] - line.bbox[0]) <= lineHeight &&
          entry(other, headed),
      );
      if (!next) break;
      ids.push(next[0]);
      last = next[1].bbox;
    }
    if (ids.length - (headed ? 1 : 0) < 2) continue;
    const box = union(ids.map((id) => lines[id].bbox)),
      height = lineHeight;
    // Owned by an adjacent table or stem figure (overlapping rows, within two
    // line heights across), never by one choice's drawing.
    const owner =
      layout
        .filter(
          (other) =>
            ["table", "figure", "graph"].includes(other.kind) &&
            (other.choice ?? null) === null &&
            Math.min(box[3], other.box[3]) > Math.max(box[1], other.box[1]) &&
            Math.max(other.box[0] - box[2], box[0] - other.box[2]) <= 2 * height,
        )
        .sort(
          (a, b) =>
            Math.max(a.box[0] - box[2], box[0] - a.box[2]) -
            Math.max(b.box[0] - box[2], box[0] - b.box[2]),
        )[0] ?? null;
    for (const id of ids) assigned.add(id);
    legends.push({ kind: "text", box, lines: ids, choice: null, owner });
  }
  return legends;
}
// A key whose entry markers are drawn swatches (a shaded, hatched or empty
// square beside each name, optionally under a heading) explains every chart or
// drawing near it: it is its own figure, owned by the question, and its
// swatches are not part of the drawing beside it. A compound stroked path is
// read one subpath at a time (two empty boxes drawn as one path), and paints
// clipped inside a swatch (a hatch) belong to it.
function swatchKeys(lines, drawings, assigned, markerLines) {
  const entries = keyCandidates(lines, assigned, markerLines);
  // A clipped path (a hatch) is one piece: its visible box.
  const pieces = drawings.flatMap((drawing) => {
    const boxes = optionStrokeBoxes(drawing),
      [x0, y0, x1, y1] = drawing.bbox,
      pad = (drawing.width ?? 0) / 2 + 0.5;
    return (boxes.every((box) => box[0] >= x0 - pad && box[1] >= y0 - pad &&
      box[2] <= x1 + pad && box[3] <= y1 + pad) ? boxes : [drawing.bbox])
      .map((box) => ({ drawing, box }));
  });
  // Swatch pieces just left of a label, centred on it; then every piece lying
  // inside them (the clipped paints of a hatch).
  const swatchOf = (box, height) => {
    const near = pieces.filter(
      ({ box: piece }) =>
        piece[2] <= box[0] + 1 &&
        box[0] - piece[2] <= height &&
        piece[3] - piece[1] <= 2.5 * height &&
        piece[2] - piece[0] <= 2.5 * height &&
        Math.abs(centre(piece)[1] - centre(box)[1]) <= height * 0.6,
    );
    if (!near.length) return [];
    const area = union(near.map((piece) => piece.box));
    return pieces.filter(
      (piece) =>
        near.includes(piece) ||
        (piece.box[0] >= area[0] - 1 && piece.box[1] >= area[1] - 1 &&
          piece.box[2] <= area[2] + 1 && piece.box[3] <= area[3] + 1),
    );
  };
  // An entry's label may run to a second line stacked under it (left-aligned,
  // within half a line); the swatch is then centred on the pair. The lower line
  // is a separate entry when it has a swatch of its own.
  const entryAt = (id, line, height, taken) => {
    const below = entries.find(
      ([other, next]) =>
        other !== id &&
        !taken.has(other) &&
        !assigned.has(other) &&
        Math.abs(next.bbox[0] - line.bbox[0]) <= height * 0.5 &&
        next.bbox[1] >= line.bbox[3] - height * 0.3 &&
        next.bbox[1] - line.bbox[3] <= height * 0.5,
    );
    if (below) {
      const box = union([line.bbox, below[1].bbox]),
        swatch = swatchOf(box, height),
        own = swatchOf(below[1].bbox, height),
        top = swatchOf(line.bbox, height);
      if (
        swatch.length &&
        own.every((piece) => swatch.includes(piece)) &&
        !(top.length && own.some((piece) => !top.includes(piece)))
      )
        return { ids: [id, below[0]], box, swatch };
    }
    const swatch = swatchOf(line.bbox, height);
    return swatch.length ? { ids: [id], box: line.bbox, swatch } : null;
  };
  const keys = [];
  for (const [number, line] of entries) {
    if (assigned.has(number)) continue;
    const headed = keyHeading(line),
      height = line.bbox[3] - line.bbox[1],
      taken = new Set([number]),
      found = [];
    let last = line.bbox,
      left = null;
    if (!headed) {
      const first = entryAt(number, line, height, taken);
      if (!first) continue;
      found.push(first);
      for (const id of first.ids) taken.add(id);
      last = first.box;
      left = line.bbox[0];
    }
    // Under a heading entries may be spread out (up to 2.5 line heights, as
    // chart keys are); without one they are stacked within one line height.
    const reach = headed ? 2.5 * height : height;
    for (;;) {
      const next = entries
        .filter(
          ([id, other]) =>
            !taken.has(id) &&
            !assigned.has(id) &&
            other.bbox[1] >= last[3] - height * 0.3 &&
            other.bbox[1] - last[3] <= reach &&
            (left === null || Math.abs(other.bbox[0] - left) <= height * 0.5),
        )
        .map(([id, other]) => entryAt(id, other, height, taken))
        .find(Boolean);
      if (!next) break;
      found.push(next);
      for (const id of next.ids) taken.add(id);
      left ??= lines[next.ids[0]].bbox[0];
      last = next.box;
    }
    if (found.length < 2) continue;
    // Without a heading the markers must look like key swatches: boxes of one
    // size (within a fifth), at least half a line high and wide.
    if (!headed) {
      const sizes = found.map(({ swatch }) => {
        const box = union(swatch.map((piece) => piece.box));
        return [box[2] - box[0], box[3] - box[1]];
      });
      if (
        sizes.some(
          ([width, tall]) =>
            Math.min(width, tall) < height * 0.5 ||
            Math.abs(width - sizes[0][0]) > sizes[0][0] * 0.2 ||
            Math.abs(tall - sizes[0][1]) > sizes[0][1] * 0.2,
        )
      )
        continue;
    }
    const swatches = found.flatMap(({ swatch }) => swatch);
    // A path leaves the artwork only when all its subpaths are this key's.
    const paths = [...new Set(swatches.map((piece) => piece.drawing))].filter(
      (drawing) =>
        pieces
          .filter((piece) => piece.drawing === drawing)
          .every((piece) => swatches.includes(piece)),
    );
    const figure = {
      kind: "figure",
      box: union(swatches.map((piece) => piece.box)),
      choice: null,
      rasters: [],
      lines: [],
      owner: null,
      paths,
    };
    const label = (ids) => ({
      kind: "text",
      box: union(ids.map((id) => lines[id].content_box ?? lines[id].bbox)),
      lines: ids,
      choice: null,
      owner: figure,
    });
    figure.labels = [...(headed ? [label([number])] : []), ...found.map(({ ids }) => label(ids))];
    for (const id of taken) assigned.add(id);
    keys.push(figure);
  }
  return keys;
}
// An axis scale (100, 90 … 0 down the side) is one label: at least four
// numbers owned by one figure, right-aligned, evenly spaced, stepping by a
// constant value. Rows are left alone: one line of text cannot sit on ticks.
function joinAxisScales(layout, lines) {
  const numeric = layout.filter(
    (block) =>
      block.kind === "text" &&
      ["figure", "graph"].includes(block.owner?.kind) &&
      block.lines.length === 1 &&
      /^[-−]?\d+(?:\.\d+)?$/.test(normalize(lines[block.lines[0]])),
  );
  const taken = new Set();
  {
    const groups = new Map();
    for (const block of numeric) {
      if (taken.has(block)) continue;
      const edge = block.box[2];
      const key = [...groups.keys()].find(
        ([owner, choice, value]) =>
          owner === block.owner && choice === block.choice && Math.abs(value - edge) <= 1.5,
      );
      if (key) groups.get(key).push(block);
      else groups.set([block.owner, block.choice, edge], [block]);
    }
    for (const group of groups.values()) {
      if (group.length < 4) continue;
      group.sort((a, b) => a.box[1] - b.box[1]);
      const values = group.map((block) =>
        Number(normalize(lines[block.lines[0]]).replace("−", "-")),
      );
      const steps = group
        .slice(1)
        .map((block, index) => block.box[1] - group[index].box[1]);
      const mean = steps.reduce((a, b) => a + b, 0) / steps.length;
      if (mean <= 0 || steps.some((step) => Math.abs(step - mean) > mean * 0.2)) continue;
      const difference = values[1] - values[0];
      if (
        !difference ||
        values.some((value, index) => Math.abs(value - values[0] - index * difference) > 1e-9)
      )
        continue;
      const [first, ...rest] = group;
      first.box = union(group.map((block) => block.box));
      first.lines = group.flatMap((block) => block.lines);
      for (const block of rest) {
        layout.splice(layout.indexOf(block), 1);
        taken.add(block);
      }
      taken.add(first);
    }
  }
}
// A row of axis words printed as separate runs ("Jan … Jun" and "Jul … Dec")
// is one label: same figure and choice, one baseline, a gap under a line
// height. Each piece needs two or more words, so neighbouring one-word labels
// stay apart.
function joinLabelRows(layout, lines) {
  const words = (block) =>
    block.lines
      .map((number) => normalize(lines[number]))
      .join(" ")
      .split(/\s+/)
      .filter(Boolean).length;
  const labels = layout
    .filter(
      (block) =>
        block.kind === "text" &&
        ["figure", "graph"].includes(block.owner?.kind) &&
        block.lines.length === 1 &&
        words(block) >= 2,
    )
    .sort((a, b) => a.box[0] - b.box[0]);
  for (const left of labels) {
    if (!layout.includes(left)) continue;
    for (;;) {
      const height = left.box[3] - left.box[1];
      const right = labels.find(
        (block) =>
          block !== left &&
          layout.includes(block) &&
          block.owner === left.owner &&
          block.choice === left.choice &&
          Math.abs(block.box[3] - left.box[3]) <= height * 0.2 &&
          block.box[0] > left.box[2] - 1 &&
          block.box[0] - left.box[2] <= height,
      );
      if (!right) break;
      left.box = union([left.box, right.box]);
      left.lines.push(...right.lines);
      layout.splice(layout.indexOf(right), 1);
    }
  }
}
// The origin of a sketch graph is often marked by the same number on both
// axes, printed corner to corner ("0" below-left, "0" below): one label.
function joinOriginLabels(layout, lines) {
  const labels = layout.filter(
    (block) =>
      block.kind === "text" &&
      ["figure", "graph"].includes(block.owner?.kind) &&
      block.lines.length === 1 &&
      /^\d+$/.test(normalize(lines[block.lines[0]])),
  );
  for (const upper of labels) {
    if (!layout.includes(upper)) continue;
    const height = upper.box[3] - upper.box[1];
    const lower = labels.find(
      (block) =>
        block !== upper &&
        layout.includes(block) &&
        block.owner === upper.owner &&
        block.choice === upper.choice &&
        normalize(lines[block.lines[0]]) === normalize(lines[upper.lines[0]]) &&
        Math.abs(block.box[0] - upper.box[2]) <= height * 0.3 &&
        Math.abs(block.box[1] - upper.box[3]) <= height * 0.3,
    );
    if (!lower) continue;
    upper.box = union([upper.box, lower.box]);
    upper.lines.push(...lower.lines);
    layout.splice(layout.indexOf(lower), 1);
  }
}
// Text below the last row of choices ("Space for working") is assigned to the
// nearest column. Lines far below everything else of that choice do not
// belong to it. A choice letter (printed beneath its content) keeps its choice.
function detachTrailingText(layout, markerLines) {
  for (const key of new Set(layout.map((block) => block.choice).filter(Boolean))) {
    const members = layout.filter((block) => block.choice === key);
    for (const block of members.toSorted((a, b) => b.box[1] - a.box[1])) {
      if (block.kind !== "text" || block.owner || markerLines.has(block.lines[0])) break;
      const rest = members.filter((other) => other !== block && other.choice === key);
      const height = block.box[3] - block.box[1];
      if (!rest.length || block.box[1] - Math.max(...rest.map((other) => other.box[3])) <= 2 * height) break;
      block.choice = null;
    }
  }
}
