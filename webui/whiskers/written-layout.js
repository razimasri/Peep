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
    const data = { ...source, lines: contentLines(source.lines) };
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
      }
    }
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
