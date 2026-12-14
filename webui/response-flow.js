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
    // A sequence of wrapped prose with multiple embedded blanks should reflow
    // as a paragraph, rather than as independent rigid source-line grids.
    const eligible = b => ['text', 'equation', 'response_space'].includes(b.kind) && !b.asset && !b.table && region(b);
    if (eligible(blocks[index])) {
      let end = index + 1;
      while (end < blocks.length && eligible(blocks[end])) {
        const prior = region(blocks[end-1]), next = region(blocks[end]);
        const height = Math.min(prior.box[3]-prior.box[1], next.box[3]-next.box[1]);
        const newLine = samePage(prior, next) && next.box[1] >= prior.box[3] - height*.35 &&
          next.box[1]-prior.box[3] <= height*1.8 && next.box[0] < prior.box[0];
        if (!sameLine(prior, next) && !newLine) break;
        end++;
      }
      const group = blocks.slice(index, end);
      const blanks = group.filter(b => b.kind === 'response_space');
      const prose = group.filter(b => b.kind === 'text').map(b => b.runs.map(r => r.text ?? '').join('')).join(' ');
      const embedded = group.some((b, i) => b.kind === 'response_space' && i > 0 && i+1 < group.length &&
        group[i-1].kind === 'text' && group[i+1].kind === 'text' &&
        sameLine(region(group[i-1]), region(b)) && sameLine(region(b), region(group[i+1])));
      if (blanks.length >= 2 && prose.length >= 80 && embedded) {
        output.push({kind:'response_paragraph', blocks:group, runs:[]});
        index = end - 1;
        continue;
      }
    }
    const block = blocks[index];
    if (block.kind !== "response_space") { output.push(block); continue; }
    const source = region(block);
    if (!source || source.box[2] <= source.box[0] || source.box[3] <= source.box[1]) {
      output.push({kind: 'response_row', blocks: [block], runs: []});
      continue;
    }
    const row = [block];
    const rowEligible = b => ['text', 'equation', 'response_space'].includes(b.kind) && !b.asset && !b.table;
    while (output.length && rowEligible(output.at(-1)) && sameLine(region(output.at(-1)), source)) row.unshift(output.pop());
    while (index + 1 < blocks.length && rowEligible(blocks[index + 1]) && sameLine(region(blocks[index + 1]), source)) row.push(blocks[++index]);
    row.sort((a, b) => region(a).box[0] - region(b).box[0]);
    output.push({kind: 'response_row', blocks: row, runs: [], previous: region(blocks[index - row.length])});
  }
  return output;
}

export function appendResponseParagraph(block, parent) {
  const paragraph = element('p', '', 'question-fill-paragraph');
  block.blocks.forEach((item, index) => {
    const value = item.runs?.[0]?.text ?? '';
    if (index && !/^[.,;:!?)]/.test(value)) paragraph.append(document.createTextNode(' '));
    if (item.kind === 'response_space') {
      const blank = element('span', '', 'question-fill-answer');
      const box = region(item).box;
      blank.style.width = `min(${Math.max(2, (box[2]-box[0]) / ((box[3]-box[1]) / 1.2))}em, 35%)`;
      blank.setAttribute('role', 'img');
      blank.setAttribute('aria-label', 'Answer space');
      paragraph.append(blank);
    } else {
      for (const run of item.runs) paragraph.append(run.latex != null ? mathElement(run.latex) : document.createTextNode(run.text ?? ''));
    }
  });
  parent.append(paragraph);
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
