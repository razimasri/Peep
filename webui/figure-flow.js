import { element } from './ui.js';

function region(block) {
  const source = !block?.table && ['figure', 'graph', 'matching', 'text', 'equation'].includes(block?.kind) &&
    block.regions?.length === 1 ? block.regions[0] : null;
  return source?.box?.length === 4 && source.box.every(Number.isFinite) &&
    source.box[2] > source.box[0] && source.box[3] > source.box[1] ? source : null;
}

// Stored figure ownership stays intact. Compose only adjacent, disjoint source
// rectangles in the same row; missing/cross-page evidence stays sequential.
export function figureRows(blocks) {
  const result = [];
  for (let index = 0; index < blocks.length; index++) {
    const first = blocks[index], source = region(first);
    if (!source) { result.push(first); continue; }
    const row = [first];
    while (index + 1 < blocks.length) {
      const next = region(blocks[index + 1]);
      const last = region(row.at(-1));
      if (!next || next.document !== source.document || next.page !== source.page ||
          next.box[0] < last.box[2] ||
          Math.min(next.box[3], source.box[3]) - Math.max(next.box[1], source.box[1]) <
            Math.min(next.box[3] - next.box[1], source.box[3] - source.box[1]) * .5) break;
      row.push(blocks[++index]);
    }
    if (row.length > 1 && row.some(b => b.asset)) result.push({kind: 'figure_row', blocks: row, runs: []});
    else result.push(...row);
  }
  return result;
}

export function appendFigureRow(row, parent, render) {
  const host = element('div', '', 'question-figure-row');
  const tracks = [];
  row.blocks.forEach((block, index) => {
    const box = region(block).box, prior = index && region(row.blocks[index - 1]).box;
    if (prior) { tracks.push(`${Math.max(0, box[0] - prior[2])}fr`); host.append(element('div')); }
    tracks.push(`minmax(0, ${Math.max(1, box[2] - box[0])}fr)`);
    const cell = element('div'); host.append(cell); render(block, cell);
  });
  host.style.gridTemplateColumns = tracks.join(' ');
  parent.append(host);
}
