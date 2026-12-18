// Written hierarchy and text/response blocks ported from written_layout.py,
// layout_common.py and pdf_structure.content_lines at 1ba451e.
import { centre, union } from "./geometry.js";
const questionPattern = /^([1-9]\d?)(?=\s|\(|$)/;
// One letter, a Roman numeral or a number: "(bpm)" or "(cm)" beside a graph is not a part.
const partPattern = /^\s*\(([a-z]|[ivx]{2,4}|\d{1,2})\)\s*/;
const roman = new Set([
  "i",
  "ii",
  "iii",
  "iv",
  "v",
  "vi",
  "vii",
  "viii",
  "ix",
  "x",
]);
const markPattern = /\[\s*(?:(Total)\s*:\s*)?(\d{1,2})\s*\]\s*$/i;
const dotsPattern = /(?:[.\u2026]\s*){5,}/g;
const examiner = /\bFor\s+Examiner['’]s\s+Use\b\s*:?/i;
const copyright =
  /^(?:Copyright\s+Acknowledg(?:e)?ments\s*:?$|Permission to reproduce items\b)/i;
const pageLimit = 788;
const compact = (text) => text.replace(/\s+/g, "");
const normalize = (line) =>
  line.spans
    .map((span) => span.decoded_text ?? span.text)
    .join("")
    .trim();

export function contentLines(lines) {
  return Object.fromEntries(
    Object.entries(lines).flatMap(([key, line]) => {
      const spans = line.spans.filter((span) => !span.pagination);
      if (!spans.some((span) => span.text.trim())) return [];
      return [
        [
          key,
          spans.length === line.spans.length
            ? line
            : {
                ...line,
                spans,
                text: spans
                  .map((span) => span.text)
                  .join("")
                  .trim(),
                bbox: union(spans.map((span) => span.bbox)),
              },
        ],
      ];
    }),
  );
}
// A stacked fraction: a short numerator and denominator centred over each other
// beside a text row whose baseline runs between them. Replace the pair with one
// line on that row, so it reads in place and belongs to the row's part.
const subscriptDigits = "₀₁₂₃₄₅₆₇₈₉";
const mainSpan = (line) => line.spans.reduce((a, b) => (b.size > a.size ? b : a));
function fractionPiece(line) {
  const base = mainSpan(line);
  let text = "", latex = "";
  for (const span of line.spans) {
    const value = (span.decoded_text ?? span.text).trim();
    if (!value) continue;
    const drop = (span.origin[1] - base.origin[1]) / base.size;
    if (span.size < base.size * 0.85 && Math.abs(drop) >= 0.12) {
      text += drop > 0 && /^\d+$/.test(value)
        ? Array.from(value, (d) => subscriptDigits[d]).join("") : value;
      latex += (drop > 0 ? "_{" : "^{") + value + "}";
    } else {
      text += value;
      latex += value;
    }
  }
  return [text, latex];
}
export function stackFractions(lines, bars = []) {
  const entries = Object.entries(lines),
    short = entries.filter(
      ([, line]) =>
        line.bbox[2] - line.bbox[0] <= 40 &&
        line.text.trim().length <= 8 &&
        !/[.…]{3}/.test(line.text),
    );
  const used = new Set();
  for (const [topKey, top] of short) {
    if (used.has(topKey)) continue;
    const size = mainSpan(top).size,
      topBase = mainSpan(top).origin[1],
      cx = (top.bbox[0] + top.bbox[2]) / 2;
    const below = short.find(
      ([key, line]) =>
        key !== topKey &&
        !used.has(key) &&
        Math.abs((line.bbox[0] + line.bbox[2]) / 2 - cx) <= 3 &&
        mainSpan(line).origin[1] - topBase >= size * 0.9 &&
        mainSpan(line).origin[1] - topBase <= size * 2,
    );
    if (!below) continue;
    const [bottomKey, bottom] = below,
      bottomBase = mainSpan(bottom).origin[1],
      pieces = union([top.bbox, bottom.bbox]);
    // The drawn bar between them is what makes it a fraction.
    const bar = bars.find((rule) => {
      const y = (rule[1] + rule[3]) / 2;
      return (
        y > topBase && y < bottomBase - size * 0.5 &&
        rule[0] <= cx && cx <= rule[2] &&
        rule[2] - rule[0] <= (pieces[2] - pieces[0]) * 2 + 6
      );
    });
    if (!bar) continue;
    const box = union([pieces, bar]);
    // Full-size pieces that fill the bar on their own: no superscript taken
    // as a denominator, and no numerator or denominator split into pieces.
    const rowSize = (line) => mainSpan(line).size;
    if (
      bar[0] > pieces[0] + 3 && bar[2] < pieces[2] - 3 ||
      Math.min(top.bbox[2] - top.bbox[0], bottom.bbox[2] - bottom.bbox[0]) <
        (bar[2] - bar[0]) * 0.25 - 2 ||
      entries.some(
        ([key, line]) =>
          key !== topKey && key !== bottomKey &&
          line.bbox[0] < bar[2] && line.bbox[2] > bar[0] &&
          line.bbox[1] < box[3] && line.bbox[3] > box[1] &&
          (line.bbox[2] - line.bbox[0]) < (bar[2] - bar[0]) + 4,
      )
    )
      continue;
    const sizes = [rowSize(top), rowSize(bottom)];
    const row = entries.find(([key, line]) => {
      if (key === topKey || key === bottomKey) return false;
      const baseline = mainSpan(line).origin[1],
        gap = Math.max(box[0] - line.bbox[2], line.bbox[0] - box[2]);
      return baseline > topBase && baseline < bottomBase && gap >= -1 && gap <= 8;
    });
    if (!row || sizes.some((value) => value < rowSize(row[1]) * 0.9)) continue;
    const [numerator, numeratorLatex] = fractionPiece(top),
      [denominator, denominatorLatex] = fractionPiece(bottom);
    if (!numeratorLatex || !denominatorLatex) continue;
    const text = numerator + "/" + denominator,
      rowBox = row[1].bbox,
      span = mainSpan(top);
    lines[topKey] = {
      ...top,
      text,
      bbox: [box[0], rowBox[1], box[2], rowBox[3]],
      spans: [{ ...span, text, decoded_text: text,
        origin: [box[0], mainSpan(row[1]).origin[1]], bbox: box }],
      fraction: {
        latex: "\\frac{" + numeratorLatex + "}{" + denominatorLatex + "}",
        box,
        font_family: span.font,
        font_size: span.size,
      },
    };
    delete lines[bottomKey];
    used.add(topKey).add(bottomKey);
  }
  return lines;
}
// Text printed on a dotted answer line is a filled-in example, not a space to
// answer: read the row (prompt, value, unit) as one sentence.
function filledAnswers(blocks, text) {
  for (const space of blocks.filter(
    (block) => block.kind === "response_space" && block.response_shape !== "box",
  )) {
    const [x0, y0, x1, y1] = space.box,
      height = y1 - y0;
    const value = blocks.find(
      (block) =>
        block.kind === "text" &&
        !block.lines.some((line) => space.lines.includes(line)) &&
        (text.get(block) ?? "").trim().length <= 16 &&
        block.box[0] >= x0 - 2 && block.box[2] <= x1 + 2 &&
        Math.min(block.box[3], y1) - Math.max(block.box[1], y0) >= height * 0.3,
    );
    if (!value) continue;
    const row = (block) =>
      block.kind === "text" && block !== value &&
      Math.abs((block.box[1] + block.box[3]) / 2 - (y0 + y1) / 2) <= height / 2;
    const prompt = blocks.find((block) => row(block) && Math.abs(x0 - block.box[2]) <= 8),
      unit = blocks.find((block) => row(block) && Math.abs(block.box[0] - x1) <= 8);
    const pieces = [prompt, value, unit].filter(Boolean),
      kept = pieces[0];
    text.set(kept, pieces.map((block) => (text.get(block) ?? "").trim()).join(" "));
    kept.box = union([...pieces.map((block) => block.box), space.box]);
    kept.lines = [...new Set(pieces.flatMap((block) => block.lines))];
    for (const block of [space, ...pieces.slice(1)]) blocks.splice(blocks.indexOf(block), 1);
  }
}
export function referencePage(data) {
  const lines = Object.values(data.lines);
  for (const line of lines) {
    const title = line.text.trim();
    if (
      /^(?:the )?periodic table(?: of (?:the )?elements)?$/i.test(title) &&
      lines.length > 100
    )
      return ["periodic_table", title];
    if (/^notes for use in qualitative analysis\b/i.test(title))
      return ["qualitative_analysis", title];
  }
  return null;
}
function fullExaminer(text) {
  const match = text.match(examiner);
  return match?.index === 0 && match[0].length === text.length;
}
// Barcodes are set in fonts with no Unicode mapping. Drop a wholly unreadable
// line only in the page's edge bands; elsewhere it is missing evidence to keep.
function edgeBarcode(line, height) {
  const middle = (line.bbox[1] + line.bbox[3]) / 2;
  return (
    (middle < height * 0.1 || middle > height * 0.9) &&
    /^(?:\ufffd\s*){5,}$/.test(normalize(line))
  );
}
// Answer-line dots drawn in an unmapped font arrive as control characters; the
// mark (and any unit) printed after them still counts.
const unreadableLeader = /[\x00-\x08\x0b\x0c\x0e-\x1f\ufffd\s]{5,}(?=[^\x00-\x1f\ufffd\[]{0,12}\[\s*\d{1,2}\s*\]\s*$)/;
export function bodyLine(line) {
  const text = line.text.trim(),
    box = line.bbox;
  return (
    Boolean(text) &&
    (!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text) || unreadableLeader.test(text)) &&
    48 <= box[1] &&
    box[1] < pageLimit &&
    box[2] > 44 &&
    box[0] < 553 &&
    !fullExaminer(text) &&
    !/^(?:BLANK PAGE$|©|UCLES|Permission to reproduce|\[Turn over|Please turn over for Question \d+\.?$|Question \d+ starts on page \d+\.?$|\d{4}\/\d{2}\/[A-Z]\/|[#*]\s*\d{4,})/i.test(
      text,
    )
  );
}
const rowOrder = ([, a], [, b]) =>
  Math.round(a.bbox[1] / 3) - Math.round(b.bbox[1] / 3) ||
  a.bbox[0] - b.bbox[0];
// A raised character makes its line's box start higher. A part marker still comes
// before the text printed to its right on the same baseline.
function markersFirst(entries) {
  const main = (line) => line.spans.reduce((a, b) => (b.size > a.size ? b : a));
  for (let index = 1; index < entries.length; index++) {
    const line = entries[index][1];
    if (line.bbox[0] >= 105 || !partPattern.test(normalize(line))) continue;
    const { origin, size } = main(line);
    let at = index;
    while (at > 0) {
      const before = entries[at - 1][1];
      if (
        before.bbox[0] <= line.bbox[0] ||
        Math.abs(main(before).origin[1] - origin[1]) > size * 0.15
      )
        break;
      at--;
    }
    if (at < index) entries.splice(at, 0, ...entries.splice(index, 1));
  }
  return entries;
}
function splitExaminerHeading(data) {
  const corner = Object.entries(data.lines)
    .filter(
      ([, line]) =>
        line.bbox[0] >= data.width * 0.8 && line.bbox[1] <= data.height * 0.2,
    )
    .sort(rowOrder);
  for (let start = 0; start < corner.length; start++) {
    for (const length of [2, 3]) {
      const group = corner.slice(start, start + length);
      if (
        group.length === length &&
        group.at(-1)[1].bbox[1] - group[0][1].bbox[1] <= 45 &&
        fullExaminer(group.map(([, line]) => line.text.trim()).join(" "))
      )
        return new Set(group.map(([key]) => key));
    }
  }
  return new Set();
}
function positionedText(line, candidates) {
  const source = candidates.map((g) => g.c).join("");
  if (line.spans.some((span) => span.decoded_text !== undefined)) {
    const decoded = compact(normalize(line));
    if (
      Array.from(decoded).length === Array.from(source).length &&
      source === compact(line.text)
    )
      return decoded;
  }
  return source;
}
function glyphFragment(line, characters, text) {
  const token = compact(text);
  if (!characters?.length || !token) return line.bbox;
  const candidates = characters.filter((g) => g.c.trim());
  const value = positionedText(line, candidates),
    at = value.indexOf(token);
  if (at < 0) return line.bbox;
  const start = Array.from(value.slice(0, at)).length;
  return union(
    candidates
      .slice(start, start + Array.from(token).length)
      .map((g) => g.bbox),
  );
}
function lineBlocks(number, line, text, characters, dotsSource) {
  const block = (kind, box) => ({
    kind,
    box,
    lines: [number],
    choice: null,
    owner: null,
  });
  if (!dotsSource)
    return text
      ? [[block("text", glyphFragment(line, characters, text)), text]]
      : [];
  const candidates = (characters ?? []).filter((g) => g.c.trim());
  const glyphText = positionedText(line, candidates);
  let glyphCursor = 0;
  function fragmentBox(fragment) {
    const token = compact(fragment),
      start = glyphText.indexOf(token, glyphCursor);
    if (start < 0 || !token) return line.bbox;
    glyphCursor = start + token.length;
    const first = Array.from(glyphText.slice(0, start)).length;
    return union(
      candidates
        .slice(first, first + Array.from(token).length)
        .map((g) => g.bbox),
    );
  }
  const content = [];
  let cursor = 0;
  for (const dots of text.matchAll(dotsPattern)) {
    const before = text.slice(cursor, dots.index).trim();
    if (before) content.push([block("text", fragmentBox(before)), before]);
    let end = dots.index + dots[0].length;
    const detached = dots[0].match(/(?<=\.)\s+\.(?=\s|$)/);
    if (detached && /^\.{5,}$/.test(dots[0].slice(0, detached.index)))
      end = dots.index + detached.index;
    content.push([
      block("response_space", fragmentBox(text.slice(dots.index, end).trim())),
      "",
    ]);
    cursor = end;
  }
  const remainder = text.slice(cursor).trim();
  if (remainder)
    content.push([block("text", fragmentBox(remainder)), remainder]);
  return content;
}
export class WrittenLayout {
  constructor() {
    this.parts = new Map();
    this.question = null;
    this.path = "";
    this.lastQuestion = 0;
    this.issues = [];
  }
  part(path) {
    const key = JSON.stringify([this.question, path]);
    if (!this.parts.has(key))
      this.parts.set(key, {
        question: this.question,
        path,
        marks: null,
        printed_at: [],
        blocks: new Map(),
        text_overrides: new Map(),
        formulas: new Map(),
        choices: [],
      });
    return this.parts.get(key);
  }
  current() {
    return this.parts.get(JSON.stringify([this.question, this.path]));
  }
  page(number, source, margin = null) {
    const data = { ...source, lines: stackFractions(contentLines(source.lines), source.bars) };
    const boundaries = [[48, this.current() ?? null]];
    const heading = margin === null ? splitExaminerHeading(data) : new Set();
    const footer = Math.min(
      pageLimit,
      ...Object.values(data.lines)
        .filter(
          (line) =>
            line.bbox[1] >= data.height * 0.65 &&
            copyright.test(line.text.trim()),
        )
        .map((line) => line.bbox[1]),
    );
    const lines = Object.fromEntries(
      Object.entries(data.lines).filter(
        ([key, line]) =>
          !heading.has(key) &&
          line.bbox[1] < footer &&
          (margin === null || line.bbox[0] < margin) &&
          !edgeBarcode(line, data.height) &&
          bodyLine(line),
      ),
    );
    for (const [key, line] of markersFirst(
      Object.entries(lines).sort(rowOrder),
    )) {
      const rawText = line.text,
        box = line.bbox,
        [left, top] = box;
      let text = normalize(line)
        .replace(unreadableLeader, " .......... ")
        .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "");
      const root =
        48 <= left && left <= 53 ? text.match(questionPattern) : null;
      const characters = source.raw?.[key];
      if (root && Number(root[1]) === this.lastQuestion + 1) {
        this.lastQuestion++;
        this.question = root[1];
        this.path = "";
        text = text.slice(root[0].length).trimStart();
        this.part("").printed_at.push([
          number,
          glyphFragment(line, characters, root[1]),
        ]);
        boundaries.push([top, this.current()]);
      } else if (root && this.question === null) continue;
      if (this.question === null) continue;
      if (left < 105) {
        let marker;
        while ((marker = text.match(partPattern))) {
          const label = marker[1],
            parent = this.path.split("/")[0];
          if (
            roman.has(label) &&
            (label !== "i" ||
              left >= 85 ||
              parent === "a" ||
              text.length < normalize(line).length)
          ) {
            this.path = parent ? parent + "/" + label : label;
          } else if (/^\d+$/.test(label) && this.path) {
            this.path =
              this.path.split("/").length >= 3
                ? this.path.slice(0, this.path.lastIndexOf("/")) + "/" + label
                : this.path + "/" + label;
          } else this.path = label;
          this.part(this.path).printed_at.push([
            number,
            glyphFragment(line, characters, "(" + label + ")"),
          ]);
          boundaries.push([top, this.current()]);
          text = text.slice(marker[0].length).trimStart();
        }
      }
      const mark = text.match(markPattern);
      if (mark && box[2] >= data.width * 0.86) {
        if (mark[1]) {
          this.part("").marks = Number(mark[2]);
          this.part("").printed_at.push([
            number,
            glyphFragment(line, characters, mark[0]),
          ]);
          boundaries.push([top, null]);
          this.question = null;
          this.path = "";
          continue;
        }
        this.current().marks = (this.current().marks ?? 0) + Number(mark[2]);
        this.current().printed_at.push([
          number,
          glyphFragment(line, characters, mark[0]),
        ]);
        text = text.slice(0, mark.index).trimEnd();
      }
      for (const [block, value] of lineBlocks(
        key,
        line,
        text,
        characters,
        /(?:[.\u2026]\s*){5,}/.test(
          // Unmapped leaders are readable only after decoding.
          rawText.includes("\ufffd") ? text : rawText,
        ),
      )) {
        const part = this.current();
        if (!part.blocks.has(number)) part.blocks.set(number, []);
        part.blocks.get(number).push(block);
        part.text_overrides.set(block, value);
        if (line.fraction && value === line.text) {
          block.box = line.fraction.box;
          part.formulas.set(block, [{
            start: 0,
            end: value.length,
            latex: line.fraction.latex,
            box: line.fraction.box,
            font_family: line.fraction.font_family,
            font_size: line.fraction.font_size,
            bounds_evidence: "line_boxes",
          }]);
        }
      }
    }
    for (const part of this.parts.values())
      if (part.blocks.has(number)) filledAnswers(part.blocks.get(number), part.text_overrides);
    return { boundaries, lines };
  }
  snapshot() {
    return [...this.parts.values()].map((part) => {
      const copies = new Map(
        [...part.blocks.values()].flat().map((block) => [
          block,
          {
            ...block,
            owner: null,
            text: part.text_overrides.get(block) ?? "",
            formulas: part.formulas.get(block) ?? [],
          },
        ]),
      );
      for (const [block, copy] of copies)
        if (block.owner) {
          if (!copies.has(block.owner))
            throw new Error("Written figure owner is outside its part.");
          copy.owner = copies.get(block.owner);
        }
      return {
        question: part.question,
        path: part.path,
        marks: part.marks,
        printed_at: part.printed_at,
        pages: Object.fromEntries(
          [...part.blocks].map(([number, blocks]) => [
            number,
            blocks.map((block) => copies.get(block)),
          ]),
        ),
      };
    });
  }
}
export function responseKind(part, descendants) {
  if (descendants) return null;
  const blocks = [...part.blocks.values()].flat();
  const text = blocks
    .map((block) => part.text_overrides.get(block) ?? "")
    .join(" ");
  if (/\b(?:draw (?:one )?lines? from each|match each)\b/i.test(text))
    return "matching";
  if (/\b(?:circle|tick)\s+(?:two|three|all)\b/i.test(text))
    return "multiple_choice";
  if (/\b(?:circle|tick|choose your answer from)\b/i.test(text))
    return "single_choice";
  if (/\bshow your working on the graph\b/i.test(text)) return "mixed";
  if (
    /\b(?:write|mark|draw|label)\b.{0,55}\bon (?:a part of )?the graph\b/i.test(
      text,
    )
  )
    return "graph";
  if (
    blocks.some((b) => b.kind === "graph") &&
    /\b(?:plot|draw|complete|on the graph)\b/i.test(text)
  )
    return "graph";
  if (
    blocks.some((b) => b.kind === "table") &&
    /\b(?:complete|record in)\b/i.test(text)
  )
    return "table";
  if (
    /\b(?:draw|sketch)\b|\bcomplete (?:the )?(?:(?:dot-and-cross|circuit) )?(?:diagrams?|fig)\b/i.test(
      text,
    )
  )
    return "drawing";
  if (
    /\b(?:calculate|estimate|read and record|record .*? to the nearest|measure .*? and record|state the (?:approximate )?(?:number|range)|state which student)\b/i.test(
      text,
    ) ||
    blocks.some(
      (b) =>
        b.kind === "text" && (part.text_overrides.get(b) ?? "").endsWith("="),
    )
  )
    return "numeric";
  return part.marks !== null || blocks.some((b) => b.kind === "response_space")
    ? "written"
    : null;
}
