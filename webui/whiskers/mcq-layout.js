// Question layout ported from importers/cambridge/mcq_layout.py at 1ba451e.
import { centre, union, within, linkScaleNotes } from "./geometry.js";
import {
  choiceMarkers,
  regularChoices,
  choiceFor,
  uniqueChoiceLines,
} from "./mcq-boundaries.js";
import { contentLines } from "./written-layout.js";
import {
  choiceTable,
  numberedTable,
  illustratedChoiceTable,
  tableDrawing,
} from "./mcq-tables.js";
import {
  graphicBlocks,
  choiceCaptions,
  choiceConnectors,
} from "./mcq-graphics.js";
import { leaderOwner, arrowheadOwner, linkFigureLabels } from "./mcq-labels.js";
const normalize = (line) =>
  line.spans
    .map((span) => span.decoded_text ?? span.text)
    .join("")
    .trim();
export function questionLines(allLines, bounds, marker, raw) {
  const result = {};
  let legalFooter = null;
  for (const [number, line] of Object.entries(contentLines(allLines))) {
    if (
      !within(bounds, line.bbox) ||
      /^(?:©|\*\d|\[Turn over|BLANK PAGE|\d{4}\/\d{2}\/[A-Z]\/)/i.test(
        line.text.trim(),
      )
    )
      continue;
    const [lead, ...body] = line.spans;
    if (
      line.text.toLowerCase().startsWith("permission to reproduce items") &&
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
) {
  const lines = uniqueChoiceLines(source),
    markers = choiceMarkers(lines),
    regular = regularChoices(markers);
  const markerLines = new Map(
    Object.entries(markers).map(([key, [number]]) => [number, key]),
  );
  const layout = [],
    assigned = new Set();
  let available = [...drawings],
    images = [...initialImages];
  for (const table of tables) {
    const box = table.bbox;
    if (table.cells.length < 2) continue;
    const tableLayout = choiceTable(table, markers, lines);
    if (!tableLayout) {
      const data = numberedTable(table, markers, lines);
      if (
        data &&
        !illustratedChoiceTable(table, markers, lines, available, images)
      ) {
        layout.push(data);
        for (const id of data.lines) assigned.add(id);
        available = available.filter((drawing) => !tableDrawing(box, drawing));
      }
      continue;
    }
    const illustrated = illustratedChoiceTable(
      table,
      markers,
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
    const [header, cells] = tableLayout;
    layout.push(header, ...cells);
    for (const block of [header, ...cells])
      for (const id of block.lines) assigned.add(id);
    available = available.filter((drawing) => !tableDrawing(box, drawing));
  }
  const figures = graphicBlocks(bounds, available, images, markers, regular);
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
  layout.push(...figures);
  if (regular)
    layout.push(...choiceCaptions(figures, lines, markers, assigned));
  let previousStem = null;
  const firstLine = Object.values(lines)[0],
    stemLeft = firstLine ? (firstLine.content_box ?? firstLine.bbox)[0] : null;
  for (const [number, line] of Object.entries(lines)) {
    if (assigned.has(number)) continue;
    let box = line.content_box ?? line.bbox,
      key = markerLines.get(number) ?? null;
    if (key === null && regular) key = choiceFor(box, markers);
    const text = normalize(line),
      height = box[3] - box[1];
    const stemSentence =
      key === null &&
      stemLeft !== null &&
      Math.abs(box[0] - stemLeft) <= height * 0.5 &&
      /^\p{Lu}/u.test(text) &&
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
    const candidates = figures.filter(
      (figure) =>
        !wrappedStem &&
        !stemSentence &&
        (figure.choice === key || (!regular && markerLines.has(number))) &&
        within(figure.box, box, 32) &&
        text.length <= 45 &&
        !text.endsWith("?"),
    );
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
        (Math.max(previousStem.box[2], box[2]) <= target.box[0] ||
          Math.min(previousStem.box[0], box[0]) >= target.box[2])
      ) {
        previousStem.box = union([previousStem.box, box]);
        previousStem.lines.push(number);
        previousStem.owner = target;
        previousStem = null;
        continue;
      }
    }
    if (
      !owner &&
      !wrappedStem &&
      !stemSentence &&
      !markerLines.has(number) &&
      text.length > 0 &&
      text.length <= 45 &&
      !/[?.:]$/.test(text)
    ) {
      const local = figures.filter((figure) => figure.choice === key);
      owner =
        leaderOwner(box, local, available) ??
        arrowheadOwner(box, local, available);
    }
    if (owner && markerLines.has(number) && regular) owner = null;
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
    const block = { kind: "text", box, lines: [number], choice: key, owner };
    layout.push(block);
    if (key === null && owner === null) previousStem = block;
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
  if (regular && !figures.length) {
    const connectors = choiceConnectors(layout, available, markers);
    if (connectors) layout.push(connectors);
  }
  layout.sort(
    (a, b) =>
      Math.round(a.box[1] / 2) - Math.round(b.box[1] / 2) ||
      a.box[0] - b.box[0],
  );
  return { blocks: layout, markers, lines };
}
