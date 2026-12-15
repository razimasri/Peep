import { element } from './ui.js';
import { samePage, singleRegion } from './spatial.js';

function region(block) {
  return (block?.table || ['figure', 'graph', 'matching', 'text', 'equation', 'table_key'].includes(block?.kind))
    ? singleRegion(block) : null;
}

function tableKeys(blocks) {
  const consumed = new Set(), keys = new Map();
  const text = block => (block.runs ?? []).map(run => run.text ?? '').join('').trim();
  for (const table of blocks.filter(block => block.table)) {
    const source = singleRegion(table);
    if (!source) continue;
    const beside = blocks.filter(block => {
      const r = singleRegion(block);
      return !consumed.has(block) && block.kind === 'text' && samePage(source, r) &&
        r.box[0] >= source.box[2] && r.box[0] - source.box[2] <= 36 &&
        r.box[1] >= source.box[1] && r.box[3] <= source.box[3];
    });
    const heading = beside.find(block => /^(key|legend):?$/i.test(text(block)));
    if (!heading) continue;
    const start = singleRegion(heading).box;
    const entries = beside.filter(block => {
      const box = singleRegion(block).box;
      return box[1] > start[3] && Math.abs(box[0] - start[0]) <= 2 &&
        /^\S+\s*=\s*\S/.test(text(block));
    }).sort((a, b) => singleRegion(a).box[1] - singleRegion(b).box[1]);
    if (entries.length < 2) continue;
    const group = [heading, ...entries];
    const box = [start[0], start[1], Math.max(...group.map(b => singleRegion(b).box[2])),
      singleRegion(entries.at(-1)).box[3]];
    keys.set(table, {kind: 'table_key', blocks: group, regions: [{...source, box}], runs: []});
    group.forEach(block => consumed.add(block));
  }
  return blocks.filter(block => !consumed.has(block)).flatMap(block =>
    keys.has(block) ? [block, keys.get(block)] : [block]);
}

// Stored figure ownership stays intact. Compose only adjacent, disjoint source
// rectangles in the same row; missing/cross-page evidence stays sequential.
export function figureRows(blocks) {
  blocks = tableKeys(blocks);
  const result = [];
  for (let index = 0; index < blocks.length; index++) {
    const first = blocks[index], source = region(first);
    if (!source) { result.push(first); continue; }
    const row = [first];
    while (index + 1 < blocks.length) {
      const next = region(blocks[index + 1]);
      const last = region(row.at(-1));
      if (!samePage(next, source) ||
          next.box[0] < last.box[2] ||
          Math.min(next.box[3], source.box[3]) - Math.max(next.box[1], source.box[1]) <
            Math.min(next.box[3] - next.box[1], source.box[3] - source.box[1]) * .5) break;
      row.push(blocks[++index]);
    }
    if (row.length > 1 && row.some(b => b.asset || b.kind === 'table_key')) result.push({kind: 'figure_row', blocks: row, runs: []});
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
    const cell = element('div'); host.append(cell);
    if (block.kind === 'table_key') block.blocks.forEach(entry => render(entry, cell));
    else render(block, cell);
  });
  host.style.gridTemplateColumns = tracks.join(' ');
  parent.append(host);
}
