import { element } from "./ui.js";
import { appendBlockRuns } from "./question-typography.js";
import { singleRegion as region, sameLine, samePage } from './spatial.js';

// Answer spans are already classified by Whiskers. Keep their local geometry
// and neighbouring labels while allowing the surrounding prose to reflow.
export function responseRows(blocks) {
  const output = [];
  for (let index = 0; index < blocks.length; index++) {
    // A sequence of wrapped prose with multiple embedded blanks should reflow
    // as a paragraph, rather than as independent rigid source-line grids.
    const eligible = b => ['text', 'equation', 'response_space'].includes(b.kind) &&
      !(b.kind === 'response_space' && b.response_shape === 'box') && !b.asset && !b.table && region(b);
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
      const proseWords = prose.match(/\p{L}+/gu) ?? [];
      if (blanks.length && proseWords.length >= 4 && embedded) {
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
    const previous = region(blocks[index - row.length]);
    if (block.response_shape === 'box') {
      // A square centred beside wrapped option text overlaps both source lines.
      // Keep those lines in one prose cell, not separate grid columns or an
      // inline fill-in paragraph with the square inserted between sentences.
      const labels = row.filter(b => b.kind === 'text').sort((a, b) => region(a).box[1] - region(b).box[1]);
      for (const label of labels) {
        if (!row.includes(label)) continue;
        const first = region(label), group = [label];
        let last = first;
        for (const next of labels) {
          if (next === label || !row.includes(next)) continue;
          const r = region(next), height = first.box[3] - first.box[1];
          if (samePage(first, r) && Math.abs(r.box[0] - first.box[0]) <= height * .3 &&
              r.box[1] >= last.box[3] - height * .15 && r.box[1] - last.box[3] <= height * .8) {
            group.push(next); last = r;
          }
        }
        if (group.length < 2) continue;
        const box = [Math.min(...group.map(b => region(b).box[0])), first.box[1],
          Math.max(...group.map(b => region(b).box[2])), last.box[3]];
        const runs = group.flatMap((b, i) => i ? [{text:' '}, ...b.runs] : b.runs);
        const merged = {...label, runs, regions:[{...first, box}],
          typography:group.flatMap(b => b.typography ?? [])};
        const position = row.indexOf(label);
        row.splice(position, 1, merged);
        for (const continuation of group.slice(1)) row.splice(row.indexOf(continuation), 1);
      }
    }
    row.sort((a, b) => region(a).box[0] - region(b).box[0]);
    output.push({kind: 'response_row', blocks: row, runs: [], previous});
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
      if (item.response_shape === 'box') blank.classList.add('question-answer-box');
      else blank.style.width = `min(${Math.max(2, (box[2]-box[0]) / ((box[3]-box[1]) / 1.2))}em, 35%)`;
      blank.setAttribute('role', 'img');
      blank.setAttribute('aria-label', 'Answer space');
      paragraph.append(blank);
    } else {
      appendBlockRuns(paragraph, item);
    }
  });
  parent.append(paragraph);
}

export function appendResponseRow(block, parent, reference) {
    const row = block.blocks;
    const source = region(row.find(b => b.kind === 'response_space'));
    if (!source || source.box[2] <= source.box[0] || source.box[3] <= source.box[1]) {
      const host = element('div', '', 'question-answer-row');
      const answer = element('span', '', 'question-answer-line');
      if (row[0]?.response_shape === 'box') answer.classList.add('question-answer-box');
      answer.setAttribute('role', 'img');
      answer.setAttribute('aria-label', 'Answer space');
      host.append(answer);
      parent.append(host);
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
      else appendBlockRuns(cell, item);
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
