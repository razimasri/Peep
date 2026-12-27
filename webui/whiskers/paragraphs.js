// Join the printed lines of a wrapped paragraph into one text block. Runs last, so
// tables, figures and notation have already claimed their own lines.
import { union, readingOrder } from "./geometry.js";

const listItem = /^(?:[•●▪–—-]|\d{1,2}[.)]|\([a-z\d]{1,4}\))\s/i;
// Monotype is a foundry (SymbolMonotype), not a fixed pitch.
const monospace = (span) =>
  span.fixed_pitch ||
  span.flags & 8 ||
  /courier|mono(?!type)|consolas|typewriter/i.test(span.font ?? "");
function printedLine(block, lines) {
  const line = block.lines.length && lines[block.lines[0]];
  if (!line?.spans.length || line.spans.some(monospace)) return null;
  // The size most of the line is set in: one larger span ("(II)") is not the line's.
  const share = new Map();
  for (const span of line.spans) {
    const key = Math.round(span.size * 10);
    share.set(key, (share.get(key) ?? 0) + Array.from(span.text ?? "").length + 0.001 * span.size);
  }
  const most = [...share].reduce((a, b) => (b[1] > a[1] ? b : a))[0],
    main = line.spans.find((span) => Math.round(span.size * 10) === most),
    largest = line.spans.reduce((a, b) => (b.size > a.size ? b : a));
  return { size: largest.size, set: main.size, baseline: largest.origin[1], box: block.box };
}
const sameSize = (a, b) =>
  Math.abs(a.size - b.size) <= a.size * 0.05 || Math.abs(a.set - b.set) <= a.set * 0.05;
const bullet = /^\s*[•●▪]\s/;
// Where the words of a bulleted line begin: its further lines hang under them.
function hangOf(block, lines, value) {
  if (!bullet.test(value)) return null;
  const spans = lines[block.lines[0]].spans,
    words = spans.findIndex((span) => /[^\s•●▪]/.test(span.text ?? ""));
  return { at: words > 0 && !/^\s/.test(spans[words].text) ? spans[words].origin[0] : null };
}
// Blocks that may stand beside a wrapped paragraph and narrow its column.
const obstacles = ["figure", "graph", "table", "response_space"];
const closed = /[.?!:;,][\]"'”’)]*$/;
export function joinParagraphs(page, lines, parts) {
  // The text column's right edge, from this page's long lines.
  const right = Math.max(
    ...parts
      .flatMap((part) =>
        (part.blocks.get(page) ?? []).filter(
          (block) =>
            block.kind === "text" &&
            !block.owner &&
            (part.text_overrides.get(block) ?? "").length > 40,
        ),
      )
      .map((block) => block.box[2]),
  );
  if (!Number.isFinite(right)) return;
  for (const part of parts) {
    const blocks = part.blocks.get(page) ?? [],
      text = part.text_overrides,
      consumed = new Set(),
      // One block's text and formulas onto the end of another's.
      absorb = (first, block, gap = " ") => {
        const value = text.get(block) ?? "",
          before = text.get(first).trimEnd() + gap,
          lead = value.length - value.trimStart().length,
          offset =
            Array.from(before).length - Array.from(value.slice(0, lead)).length;
        const formulas = [
          ...(part.formulas.get(first) ?? []),
          ...(part.formulas.get(block) ?? []).map((formula) => ({
            ...formula,
            start: formula.start + offset,
            end: formula.end + offset,
          })),
        ];
        text.set(first, before + value.trimStart());
        if (formulas.length) part.formulas.set(first, formulas);
        first.lines = [...new Set([...first.lines, ...block.lines])];
        first.box = union([first.box, block.box]);
        consumed.add(block);
        text.delete(block);
        part.formulas.delete(block);
      },
      loose = () => blocks.filter((block) => !block.owner && !consumed.has(block));
    // The rule that closes a question, set as underscores from the numbers'
    // margin, is no text (it has marked the column's edge above).
    for (const rule of loose())
      if (
        rule.kind === "text" &&
        /^_{60,}$/.test((text.get(rule) ?? "").trim()) &&
        rule.box[0] < 60 &&
        rule.box[2] - rule.box[0] > 400
      ) {
        consumed.add(rule);
        text.delete(rule);
      }
    // A full stop or comma printed after a formula, left as a block of its own,
    // closes the block it stands against.
    for (const stop of loose()) {
      if (stop.kind !== "text" || !/^\s*[.,]\s*$/.test(text.get(stop) ?? "")) continue;
      const height = stop.box[3] - stop.box[1],
        before = loose().filter(
          (block) =>
            block !== stop &&
            ["text", "equation"].includes(block.kind) &&
            (text.get(block) ?? "").trim().length > 1 &&
            !closed.test((text.get(block) ?? "").trim()) &&
            // On the block's own line (not on the bar of a fraction in words) and close.
            Math.min(block.box[3], stop.box[3]) - Math.max(block.box[1], stop.box[1]) >=
              height * 0.75 &&
            block.box[2] <= stop.box[0] + height * 0.2 &&
            stop.box[0] - block.box[2] <= height * 0.5,
        );
      // Two candidates (the lines of an unbuilt fraction) leave it where it is.
      if (before.length === 1) absorb(before[0], stop, "");
    }
    const others = loose().map((block) => ({ block, box: [...block.box] })),
      row = (line, box) =>
        Math.min(box[3], line.box[3]) - Math.max(box[1], line.box[1]) >
        line.size * 0.5,
      open = [];
    for (const block of readingOrder(blocks)) {
      const value = text.get(block) ?? "",
        line =
          block.kind === "text" && !block.owner && !consumed.has(block) && value.trim()
            ? printedLine(block, lines)
            : null;
      if (!line) continue;
      const words = value.trim().split(/\s+/)[0].length / value.trim().length,
        firstWord = words * (line.box[2] - line.box[0]);
      let sameRow = false, touching = false;
      const paragraph = listItem.test(value)
        ? null
        : open.find(({ last, members, hang }) => {
            const step = line.baseline - last.baseline,
              indent = line.box[0] - last.box[0],
              hanging =
                hang &&
                members.length === 1 &&
                (hang.at === null
                  ? indent >= line.size * 0.8 && indent <= line.size * 3
                  : Math.abs(line.box[0] - hang.at) <= line.size * 0.2),
              // A line made tall by a fraction stands further from its neighbours.
              tall =
                Math.max(line.box[3] - line.box[1], last.box[3] - last.box[1]) >
                  line.size * 1.6 &&
                step <= line.size * 2.5 &&
                line.box[1] - last.box[3] <= line.size * 0.25;
            // A row cut in two inside an expression: the next piece begins
            // where the last ends, on its baseline ("with roots 3" and
            // "α + 1, 3β + 1, 3γ + 1 is").
            if (
              Math.abs(step) <= line.size * 0.1 &&
              sameSize(line, last) &&
              members.length === 1 &&
              line.box[0] - last.box[2] > -0.5 &&
              line.box[0] - last.box[2] <= line.size * 0.15 &&
              /\d$/.test(text.get(members[0]).trimEnd())
            )
              return (sameRow = touching = true);
            // A justified line whose wide space after a sentence cut it in two.
            if (
              Math.abs(step) <= line.size * 0.1 &&
              sameSize(line, last) &&
              line.box[0] > last.box[2] &&
              line.box[0] - last.box[2] <= line.size * 1.2 &&
              line.box[2] > right - line.size * 0.5 &&
              /\S\s+\S+[.?!]$/.test(text.get(members[0]).trim()) &&
              /^\p{Lu}\p{Ll}*\s+\S/u.test(value.trim()) &&
              !others.some(
                (other) =>
                  other.block !== block &&
                  !members.includes(other.block) &&
                  row(line, other.box) &&
                  other.box[2] > last.box[0],
              )
            )
              return (sameRow = true);
            if (
              !(Math.abs(indent) <= line.size * 0.2 || hanging) ||
              !sameSize(line, last) ||
              step < line.size * 0.8 ||
              !(step <= line.size * 1.5 || tall)
            )
              return false;
            // Anything sharing either line's row keeps its own position, unless
            // it is one figure, table or answer space to the right of both lines.
            const own = [block, ...members],
              edge = Math.max(line.box[2], last.box[2]) - line.size * 0.2;
            let narrowed = Infinity;
            for (const other of others) {
              if (own.includes(other.block)) continue;
              const onLine = row(line, other.box),
                onLast = row(last, other.box) && other.box[2] > last.box[2];
              if (!onLine && !onLast) continue;
              // A figure whose box lies across the lines themselves is not beside them.
              if (
                ["figure", "graph"].includes(other.block.kind) &&
                [line, last].every(
                  ({ box }) =>
                    Math.min(box[2], other.box[2]) - Math.max(box[0], other.box[0]) >
                    (box[2] - box[0]) * 0.25,
                )
              )
                continue;
              // A text line from the same left edge stands above or below (tall
              // boxes overlap), not beside.
              if (
                other.block.kind === "text" &&
                Math.abs(other.box[0] - line.box[0]) <= line.size * 0.2
              )
                continue;
              if (
                !obstacles.includes(other.block.kind) ||
                other.box[0] < edge ||
                !row(line, other.box) ||
                !row(last, other.box)
              )
                return false;
              narrowed = Math.min(narrowed, other.box[0]);
            }
            const before = text.get(members[0]).trim(),
              // The sentence is unfinished and goes on in lower case.
              goesOn =
                /[\p{L}\p{N})]$/u.test(before) &&
                !closed.test(before) &&
                /^\p{Ll}/u.test(value.trim()),
              length = before.split(/\s+/).length;
            return (
              // The next word did not fit, so the break is a wrap and not a new line.
              (!Number.isFinite(narrowed) &&
                last.box[2] + line.size * 0.25 + firstWord > right - line.size * 0.5 &&
                // Lines alike only in the size most of each is set in, or apart by
                // a fraction's height, are one paragraph where the sentence is unfinished.
                ((Math.abs(line.size - last.size) <= line.size * 0.05 &&
                  step <= line.size * 1.5) ||
                  !/[.?!]$/.test(before))) ||
              (goesOn &&
                (Number.isFinite(narrowed)
                  ? length >= 3
                  : // A paragraph set narrower than the page's widest lines.
                    length >= 6 &&
                    last.box[2] - last.box[0] >= (right - last.box[0]) * 0.8))
            );
          });
      if (paragraph && touching) {
        // The number that ends the first piece is the coefficient of the
        // formula that begins the second.
        const first = paragraph.members[0], before = text.get(first).trimEnd(), digits = /\d+$/.exec(before)[0],
          at = Array.from(before).length;
        absorb(first, block, "");
        const formula = (part.formulas.get(first) ?? []).find((item) => item.start === at);
        if (formula && /^(?:[A-Za-zα-ωΑ-Ω]|\\[A-Za-z]+)/.test(formula.latex) &&
            !(part.formulas.get(first) ?? []).some((item) => item !== formula && item.end > at - digits.length && item.start < at))
          Object.assign(formula, { start: at - digits.length, latex: digits + formula.latex });
        paragraph.members.push(block);
        paragraph.last = { ...line, box: union([paragraph.last.box, line.box]) };
      } else if (paragraph) {
        absorb(paragraph.members[0], block);
        paragraph.members.push(block);
        paragraph.last = sameRow
          ? { ...line, box: union([paragraph.last.box, line.box]) }
          : line;
      } else open.push({ members: [block], last: line, hang: hangOf(block, lines, value) });
    }
    // A bullet left as a block of its own belongs to the words on its line.
    for (const mark of loose()) {
      if (mark.kind !== "text" || !/^\s*[•●▪]\s*$/.test(text.get(mark) ?? "")) continue;
      const at = printedLine(mark, lines);
      if (!at) continue;
      const item = loose()
        .filter((block) => {
          const line =
            block !== mark && block.kind === "text" && (text.get(block) ?? "").trim()
              ? printedLine(block, lines)
              : null;
          return (
            line &&
            Math.abs(line.baseline - at.baseline) <= at.size * 0.3 &&
            block.box[0] >= mark.box[2] &&
            block.box[0] - mark.box[2] <= at.size * 3
          );
        })
        .sort((a, b) => a.box[0] - b.box[0])[0];
      if (!item) continue;
      const words = text.get(item).trimStart(),
        lead = Array.from(text.get(item)).length - Array.from(words).length;
      text.set(item, text.get(mark).trim() + " " + words);
      if (part.formulas.has(item))
        part.formulas.set(
          item,
          part.formulas.get(item).map((formula) => ({
            ...formula,
            start: formula.start + 2 - lead,
            end: formula.end + 2 - lead,
          })),
        );
      item.lines = [...new Set([...mark.lines, ...item.lines])];
      item.box = union([mark.box, item.box]);
      consumed.add(mark);
      text.delete(mark);
      part.formulas.delete(mark);
    }
    if (consumed.size)
      blocks.splice(
        0,
        blocks.length,
        ...blocks.filter((block) => !consumed.has(block)),
      );
  }
}
