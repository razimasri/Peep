import { element } from "./ui.js";
import { appendBlockRuns } from "./question-typography.js";
import { singleRegion as region, samePage } from './spatial.js';
const plainText = block => block.runs.map(run => run.text ?? run.latex ?? "").join("");
function appendRuns(parent, blocks, inline = false) {
  blocks.forEach((block, index) => {
    if (index) parent.append(document.createTextNode(" "));
    appendBlockRuns(parent, block, {inline});
  });
}

// Presentation of stored rectangles only: never alter extracted text/ownership.
// Browsers can report MathML as narrower than it paints (operator spacing, scripts),
// so a cell that overflows its column keeps its painted width as a minimum and
// can no longer sit under the next cell.
function guardCellWidths(row) {
  const fit = () => {
    for (const cell of [...row.children].slice(0, -1)) {
      if (cell.scrollWidth > cell.clientWidth + 1) cell.style.minWidth = `${Math.ceil(cell.scrollWidth)}px`;
    }
  };
  if (typeof ResizeObserver === "function") new ResizeObserver(fit).observe(row);
  void document.fonts?.ready.then(fit);
}

export function appendTextFlow(blocks, parent, reference = blocks) {
  const rows = [];
  for (const block of blocks) {
    const next = region(block), row = rows.at(-1), previous = row && region(row.blocks.at(-1));
    const height = next && previous ? Math.min(next.box[3]-next.box[1], previous.box[3]-previous.box[1]) : 0;
    if (samePage(next, previous) && Math.abs(next.box[1]-previous.box[1]) <= height*.3 &&
        next.box[0] >= previous.box[2] - height*.1) row.blocks.push(block);
    else rows.push({ blocks: [block] });
  }
  // Consecutive aligned rows form one column system, including a short final
  // row. Use the same column cap throughout that system.
  for (let start = 0; start < rows.length;) {
    let end = start + 1;
    const first = rows[start];
    const firstRegion = region(first.blocks[0]);
    while (end < rows.length && first.blocks.length > 1 && rows[end].blocks.length > 1) {
      const next = region(rows[end].blocks[0]), prior = region(rows[end-1].blocks[0]);
      const height = next && prior ? Math.min(next.box[3]-next.box[1], prior.box[3]-prior.box[1]) : 0;
      if (!samePage(firstRegion, next) || Math.abs(next.box[0]-firstRegion.box[0]) > height*.35 ||
          next.box[1]-prior.box[3] > height*2) break;
      end++;
    }
    const columns = Math.max(...rows.slice(start, end).map(row => row.blocks.length));
    for (let i = start; i < end; i++) rows[i].columns = columns;
    start = end;
  }
  let previous, paragraph;
  for (const row of rows) {
    const first = region(row.blocks[0]);
    const height = first ? Math.min(...row.blocks.map(b => region(b).box[3]-region(b).box[1])) : 0;
    // Nearby fragments are prose; larger source gaps are tabs/columns.
    const aligned = row.blocks.length > 1 && row.blocks.slice(1).some((b, index) =>
      region(b).box[0]-region(row.blocks[index]).box[2] > height*.75);
    const prior = previous && region(previous.blocks.at(-1));
    const caption = row.blocks.length === 1 && /^(?:Fig(?:ure)?\.?|Table)\s+\d+(?:\.\d+)+$/i.test(
      row.blocks[0].runs.map(run => run.text ?? "").join("").trim());
    const join = !caption && !previous?.caption && !aligned && !previous?.aligned && row.blocks.every(b => b.kind === "text") &&
      previous?.blocks.every(b => b.kind === "text") && samePage(first, prior) &&
      Math.abs(first.box[0]-region(previous.blocks[0]).box[0]) <= Math.min(height, prior.box[3]-prior.box[1])*.35 &&
      first.box[1] >= prior.box[3] - height*.35 &&
      first.box[1]-prior.box[3] < Math.min(height, prior.box[3]-prior.box[1])*.4;
    // An unfinished last column wraps onto a line starting at that column.
    const column = previous?.column, wrapped = column && !caption && row.blocks.length === 1 &&
      row.blocks[0].kind === "text" && samePage(first, column.last) && !/[.:?]\s*$/.test(column.text) &&
      Math.abs(first.box[0]-column.last.box[0]) <= height*.35 &&
      first.box[1] >= column.last.box[3] - height*.35 && first.box[1]-column.last.box[3] < height*.4;
    if (wrapped) {
      column.cell.append(document.createTextNode(" "));
      appendRuns(column.cell, row.blocks, true);
      column.last = first; column.text = plainText(row.blocks[0]);
      continue;
    }
    if (!join) { paragraph = element("p"); parent.append(paragraph); }
    else paragraph.append(document.createTextNode(" "));
    if (caption) paragraph.style.textAlign = "center";
    if (aligned) {
      paragraph.classList.add("question-text-row");
      const origins = reference.map(region).filter(r => samePage(r, first));
      const left = Math.min(first.box[0], ...origins.map(r => r.box[0]));
      const unit = height / 1.2;
      paragraph.style.marginInlineStart = `min(${(first.box[0]-left)/unit}em, 20%)`;
      const widths = row.blocks.slice(0,-1).map((b,index) =>
        (region(row.blocks[index+1]).box[0]-region(b).box[0])/unit);
      const total = widths.reduce((sum, width) => sum + width, 0);
      // Keep source column starts stable while there is room; only shrink, in
      // proportion, when the pane is narrower than the source row.
      const tracks = widths.map(width => `minmax(min-content, min(${width}em, ${70*width/total}%))`);
      paragraph.style.gridTemplateColumns = [...tracks, "minmax(0, 1fr)"].join(" ");
      row.blocks.forEach((block,index) => {
        const cell = element("span"); appendRuns(cell,[block],true);
        if (index < row.blocks.length-1) cell.append(document.createTextNode(" "));
        paragraph.append(cell);
      });
      guardCellWidths(paragraph);
    } else appendRuns(paragraph, row.blocks, row.blocks.length > 1);
    const final = row.blocks.at(-1);
    previous = {...row, aligned, caption, column: aligned && final.kind === "text" ?
      {cell: paragraph.lastElementChild, last: region(final), text: plainText(final)} : null};
  }
}
