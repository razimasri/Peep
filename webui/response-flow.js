import { element } from "./ui.js";
import { mathElement } from "./math.js";

const region = block => block?.regions?.length === 1 ? block.regions[0] : null;
const samePage = (a, b) => a && b && a.document === b.document && a.page === b.page;
function sameLine(a, b) {
  return samePage(a, b) && Math.min(a.box[3], b.box[3]) - Math.max(a.box[1], b.box[1]) >=
    Math.min(a.box[3] - a.box[1], b.box[3] - b.box[1]) * .5 &&
    (a.box[2] <= b.box[0] || b.box[2] <= a.box[0]);
}

// Answer spans are already classified by Whiskers. Keep their local geometry
// and neighbouring labels while allowing the surrounding prose to reflow.
export function responseRows(blocks) {
  const output = [];
  for (let index = 0; index < blocks.length; index++) {
    const block = blocks[index];
    if (block.kind !== "response_space") { output.push(block); continue; }
    const source = region(block);
    if (!source || source.box[2] <= source.box[0] || source.box[3] <= source.box[1]) {
      output.push({kind: 'response_row', blocks: [block], runs: []});
      continue;
    }
    const row = [block];
    const eligible = b => ['text', 'equation', 'response_space'].includes(b.kind) && !b.asset && !b.table;
    while (output.length && eligible(output.at(-1)) && sameLine(region(output.at(-1)), source)) row.unshift(output.pop());
    while (index + 1 < blocks.length && eligible(blocks[index + 1]) && sameLine(region(blocks[index + 1]), source)) row.push(blocks[++index]);
    row.sort((a, b) => region(a).box[0] - region(b).box[0]);
    output.push({kind: 'response_row', blocks: row, runs: [], previous: region(blocks[index - row.length])});
  }
  return output;
}

export function appendResponseRow(block, parent, reference) {
    const row = block.blocks;
    const source = region(row.find(b => b.kind === 'response_space'));
    if (!source || source.box[2] <= source.box[0] || source.box[3] <= source.box[1]) {
      parent.append(element('div', '', 'question-answer-row'));
      return;
    }
    const origins = reference.map(region).filter(r => samePage(r, source));
    const left = Math.min(...origins.map(r => r.box[0]));
    const right = Math.max(...origins.map(r => r.box[2]));
    const width = Math.max(1, right - left);
    const host = element("div", "", "question-answer-row");
    host.style.marginInlineStart = `${100 * (region(row[0]).box[0] - left) / width}%`;
    const previous = block.previous;
    if (samePage(previous, source)) {
      const gap = Math.max(0, source.box[1] - previous.box[3]);
      host.style.marginBlockStart = `${Math.min(8, gap / ((source.box[3] - source.box[1]) / 1.2))}em`;
    }
    const end = Math.max(...row.map(b => region(b).box[2]));
    const start = region(row[0]).box[0];
    host.style.width = `${100 * (end - start) / width}%`;
    host.style.gridTemplateColumns = row.map((b, i) => {
      const next = row[i + 1];
      const size = (next ? region(next).box[0] : end) - region(b).box[0];
      const box = region(b).box;
      const compact = box[2] - box[0] <= 10 * (box[3] - box[1]);
      const minimum = b.kind === 'response_space' ? (b.response_shape === 'box' ? '1.5em' : '0') : compact ? 'max-content' : 'min-content';
      return `minmax(${minimum}, ${Math.max(.01, size)}fr)`;
    }).join(" ");
    for (const item of row) {
      const cell = element("span", "", item.kind === "response_space" ? "question-answer-line" : "question-answer-label");
      const box = region(item).box;
      if (item.kind !== 'response_space' && box[2] - box[0] <= 10 * (box[3] - box[1])) cell.style.whiteSpace = 'nowrap';
      if (item.kind === "response_space" && item.response_shape === "box") cell.classList.add("question-answer-box");
      if (item.kind === "response_space") cell.setAttribute("aria-label", "Answer space");
      else for (const run of item.runs) cell.append(run.latex != null ? mathElement(run.latex) : document.createTextNode(run.text ?? ""));
      host.append(cell);
    }
    parent.append(host);
}

export function appendPartMarks(parent, marks) {
  const answer = parent.lastElementChild;
  const label = element("p", `[${marks}]`, "part-marks");
  if (answer?.classList.contains("question-answer-row") && !answer.querySelector('.question-answer-box')) {
    const row = element("div", "", "question-answer-marks");
    answer.replaceWith(row);
    row.append(answer, label);
  } else parent.append(label);
}
