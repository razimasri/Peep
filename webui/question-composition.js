import { figureRows } from './figure-flow.js';
import { responseRows } from './response-flow.js';
import { tableContainsLabel } from './question-layout.js';
import { samePage, singleRegion } from './spatial.js';

// Build one inspectable ownership plan before laying out the question. A label
// is suppressed only when its owner can actually represent it.
export function compositionContext(parts, safeImages) {
  const blocks = new Map();
  const collect = group => group.forEach(part => {
    [...part.blocks, ...part.choices.flatMap(choice => choice.blocks)].forEach(block => blocks.set(block.id, block));
    collect(part.parts);
  });
  collect(parts);
  const hidden = new Set();
  for (const block of blocks.values()) {
    const owner = singleRegion(block);
    for (const component of block.components ?? []) {
      if (component.kind !== 'label' || !blocks.has(component.block_id)) continue;
      const represented = tableContainsLabel(block, component, blocks.get(component.block_id)) ||
        (!block.table && block.asset && safeImages.has(block.asset.media_type) &&
         owner && samePage(owner, component.region) && singleRegion({regions:[component.region]}));
      if (represented) hidden.add(component.block_id);
    }
  }
  return {blocks, hidden};
}

export function planContent(blocks, context) {
  const visible = blocks.filter(block => !context.hidden.has(block.id));
  return {reference: visible, items: figureRows(responseRows(visible))};
}
