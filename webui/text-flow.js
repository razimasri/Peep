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

// A block that begins with a short label span ("1", "(a)", "ii") followed by
// text whose every line starts at one indent further right is a hanging list
// item. Returns the label and the remaining runs, or null.
function hangingLabel(block) {
  const spans = (block.source_spans ?? []).filter(span => /\S/.test(span.text ?? "") && span.bbox?.length === 4);
  const label = spans[0]?.text.trim();
  if (!label || !/^(?:\d{1,2}|[A-Za-z]|\(?[a-z]{1,4}\)|\(?\d{1,2}\)|[ivx]{1,4})\.?$/.test(label) || spans.length < 2) return null;
  const end = spans[0].bbox[2], height = spans[0].bbox[3] - spans[0].bbox[1];
  // Stored spans are not always in reading order (a line's first fragment can
  // come last), so group them into lines by vertical overlap and take each
  // line's start from its leftmost span.
  const lines = [];
  for (const { bbox: [left, top, , bottom] } of spans.slice(1)) {
    const line = lines.find(line => Math.min(bottom, line.bottom) - Math.max(top, line.top) > (bottom - top) * .3);
    if (!line) lines.push({ left, top, bottom });
    else Object.assign(line, { left: Math.min(line.left, left), top: Math.min(line.top, top), bottom: Math.max(line.bottom, bottom) });
  }
  lines.sort((a, b) => a.top - b.top);
  const indent = lines[0].left;
  if (indent - end < height * .4) return null;
  // Every later line begins at the text indent, not back under the label.
  if (lines.some(line => Math.abs(line.left - indent) > height * .35)) return null;
  const [head, ...tail] = block.runs;
  const prefix = head?.text?.match(/^\s*(\S+)\s*/);
  if (!prefix || prefix[1] !== label) return null;
  return { label, labelSpan: spans[0], indent, runs: [{ ...head, text: head.text.slice(prefix[0].length) }, ...tail] };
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
  // One point-to-em scale for the whole flow: per-row text heights vary with
  // the glyphs present (°, superscripts), which would misalign row columns.
  const heights = rows.flatMap(row => row.blocks.map(region).filter(Boolean).map(r => r.box[3]-r.box[1]))
    .sort((a, b) => a - b);
  const flowUnit = (heights[heights.length >> 1] || 12) / 1.2;
  let previous, paragraph;
  for (const row of rows) {
    const first = region(row.blocks[0]);
    const height = first ? Math.min(...row.blocks.map(b => region(b).box[3]-region(b).box[1])) : 0;
    // Nearby fragments are prose; larger source gaps are tabs/columns.
    const hanging = row.blocks.length === 1 && row.blocks[0].kind === "text" ? hangingLabel(row.blocks[0]) : null;
    const aligned = Boolean(hanging) || row.blocks.length > 1 && row.blocks.slice(1).some((b, index) =>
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
      const unit = flowUnit;
      paragraph.style.marginInlineStart = `min(${(first.box[0]-left)/unit}em, 20%)`;
      if (hanging) {
        const width = (hanging.indent - hanging.labelSpan.bbox[0]) / unit;
        paragraph.style.gridTemplateColumns = `minmax(min-content, ${width}em) minmax(0, 1fr)`;
        const label = element("span", hanging.label);
        const style = hanging.labelSpan;
        if ((style.flags & 16) || /bold/i.test(style.font ?? "")) label.style.fontWeight = "bold";
        const text = element("span");
        appendBlockRuns(text, { ...row.blocks[0], runs: hanging.runs }, { inline: true });
        paragraph.append(label, text);
      } else {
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
      }
    } else appendRuns(paragraph, row.blocks, row.blocks.length > 1);
    const final = row.blocks.at(-1);
    previous = {...row, aligned, caption, column: aligned && final.kind === "text" ?
      {cell: paragraph.lastElementChild, last: region(final), text: plainText(final)} : null};
  }
}
