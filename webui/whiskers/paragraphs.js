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
  const main = line.spans.reduce((a, b) => (b.size > a.size ? b : a));
  return { size: main.size, baseline: main.origin[1], box: block.box };
}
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
      others = blocks.filter((block) => !block.owner).map((block) => ({
        block,
        box: [...block.box],
      })),
      beside = (line, own, from = -Infinity) =>
        others.some(
          ({ block, box }) =>
            !own.includes(block) &&
            box[2] > from &&
            Math.min(box[3], line.box[3]) - Math.max(box[1], line.box[1]) >
              line.size * 0.5,
        ),
      consumed = new Set(),
      open = [];
    for (const block of readingOrder(blocks)) {
      const value = text.get(block) ?? "",
        line =
          block.kind === "text" && !block.owner && value.trim()
            ? printedLine(block, lines)
            : null;
      if (!line) continue;
      const words = value.trim().split(/\s+/)[0].length / value.trim().length,
        firstWord = words * (line.box[2] - line.box[0]);
      const paragraph = open.find(({ last }) => {
        const step = line.baseline - last.baseline;
        return (
          Math.abs(line.box[0] - last.box[0]) <= line.size * 0.2 &&
          Math.abs(line.size - last.size) <= line.size * 0.05 &&
          step >= line.size * 0.8 &&
          step <= line.size * 1.5 &&
          // The next word did not fit, so the break is a wrap and not a new line.
          last.box[2] + line.size * 0.25 + firstWord > right - line.size * 0.5
        );
      });
      if (
        paragraph &&
        !listItem.test(value) &&
        // Anything sharing either line's row keeps its own position.
        !beside(line, [block, ...paragraph.members]) &&
        !beside(paragraph.last, [block, ...paragraph.members], paragraph.last.box[2])
      ) {
        const first = paragraph.members[0],
          before = text.get(first).trimEnd() + " ",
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
        paragraph.members.push(block);
        paragraph.last = line;
        consumed.add(block);
        text.delete(block);
        part.formulas.delete(block);
      } else open.push({ members: [block], last: line });
    }
    if (consumed.size)
      blocks.splice(
        0,
        blocks.length,
        ...blocks.filter((block) => !consumed.has(block)),
      );
  }
}
