// How much room the original paper left for each answer, measured from the
// stored positions of its dotted lines and text (points, one page at a time).
// Read-only: it adds `space` to the parts given, for the exam styles to use.
import { samePage } from "./spatial.js";

// The text area of an exam page; beyond it are the running head and foot.
const pageTop = 55, pageBottom = 780;
// Ordinary spacing around a paragraph, which is not working space.
const paragraphGap = 22, leastBlank = 14;
const mm = 25.4 / 72;

const before = (a, b) => a.page < b.page || (a.page === b.page && a.box[1] < b.box[1]);
const overlaps = (a, b) => samePage(a, b) && Math.min(a.box[3], b.box[3]) - Math.max(a.box[1], b.box[1]) > .5 * Math.min(a.box[3] - a.box[1], b.box[3] - b.box[1]);

// Room between the end of one region and the start of a later one.
function gap(from, to) {
  if (!from) return to.box[1] - pageTop;
  if (from.page === to.page) return to.box[1] - from.box[3];
  return Math.max(0, pageBottom - from.box[3]) + (to.page - from.page - 1) * (pageBottom - pageTop) + Math.max(0, to.box[1] - pageTop);
}

const lowest = (regions) => regions.reduce((last, region) => !last || region.page > last.page || (region.page === last.page && region.box[3] > last.box[3]) ? region : last, null);
const highest = (regions) => regions.reduce((first, region) => !first || before(region, first) ? region : first, null);

// part.space: { lines, blank (mm), final } for each part with marks of its own,
// or null when the paper shows no answer space at all (a separate booklet).
// final: the answer ends on a short line of its own, without a label.
export function measureSpace(parts) {
  const all = [], leaves = [];
  (function walk(list) {
    for (const part of list) {
      const blocks = [...part.blocks, ...part.choices.flatMap(choice => choice.blocks)];
      const own = blocks.flatMap(block => (block.regions ?? []).filter(region => region?.box?.length === 4)
        .map(region => ({ ...region, line: block.kind === "response_space" && block.response_shape !== "box", words: block.kind === "text" || block.kind === "equation", part })));
      all.push(...own);
      if (part.marks != null && !part.parts.length) leaves.push({ part, own, choices: part.choices.length > 0 });
      walk(part.parts);
    }
  })(parts);
  const content = all.filter(region => !region.line);
  const measured = leaves.filter(({ choices }) => !choices).map(({ part, own }) => {
    const rows = own.filter(region => region.line).sort((a, b) => before(a, b) ? -1 : 1);
    const last = lowest(own.filter(region => !region.line && !rows.some(row => overlaps(row, region))));
    if (!rows.length) {
      const next = last && highest(content.filter(region => region.document === last.document && (region.page > last.page || (region.page === last.page && region.box[1] >= last.box[3] - 2))));
      // A table or figure is answered where it stands. The rest of a page is
      // not known to be answer space when the next part starts another one.
      const drawn = last && !last.words, room = drawn ? 0 : next?.page === last?.page && next ? gap(last, next) - 2 * paragraphGap : null;
      return { part, known: room != null, lines: 0, blank: room > leastBlank ? room * mm : 0, final: false };
    }
    // Two blanks side by side are one printed line.
    const lines = rows.filter((row, index) => !index || !overlaps(row, rows[index - 1]));
    const widest = Math.max(...all.filter(region => region.line || region.part).map(region => region.box[2])) - Math.min(...all.map(region => region.box[0]));
    const labelled = (row) => content.some(region => overlaps(region, row));
    const plain = lines.filter(row => !labelled(row));
    const short = plain.filter(row => row.box[2] - row.box[0] < widest * .55);
    const above = lowest(content.filter(region => region.document === lines[0].document && (region.page < lines[0].page || (region.page === lines[0].page && region.box[3] <= lines[0].box[1] + 4)) && !overlaps(region, lines[0])));
    const room = gap(above, lines[0]) - paragraphGap;
    const final = short.length === 1 && plain.at(-1) === short[0];
    return { part, known: true, lines: plain.length - (final ? 1 : 0), blank: room > leastBlank ? room * mm : 0, final };
  });
  const shown = measured.some(({ lines, blank, final }) => lines || blank || final) || all.some(region => region.line);
  for (const { part, known, lines, blank, final } of measured) part.space = shown && known ? { lines, blank: Math.round(blank), final } : null;
}
