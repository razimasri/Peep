import { FORMATS } from "../native/formats.js";
import { withComparisonBudget, withDrawingTraceCache } from "./drawing-geometry.js";
import { circuit } from "./circuit.js";
import { electronDiagram } from "./electrons.js";
import { logic } from "./logic.js";
import { molecule } from "./molecule.js";
import { optics } from "./optics.js";
import { fieldDiagram } from "./fields.js";
import { waveDiagram } from "./waves.js";
import { pieChart } from "./pie.js";
import { panels } from "./panels.js";
import { chromatogram } from "./chromatogram.js";
import { particles } from "./particles.js";
import { stemLeaf } from "./stem-leaf.js";
import { forceDiagram } from "./forces.js";
import { pedigree } from "./pedigree.js";
import { tree } from "./tree.js";
import { venn } from "./venn.js";

// Written and multiple choice both try these after charts and flow graphs.
// First match wins. Geometry remains a separate fallback: the written path
// can still recognise a sketch or a pair of graphs before trying geometry.
// Start with the same provisional search allowance per reader. A reader
// may override it here without changing precedence or limiting raw lines.
const READERS = [
  ["pie", pieChart],
  ["chromatogram", chromatogram],
  ["stem_leaf", stemLeaf],
  ["tree", tree],
  ["pedigree", pedigree],
  ["venn", venn],
  ["electron_diagram", electronDiagram],
  ["molecule", molecule],
  ["optics", optics],
  ["netlist.logic", logic],
  ["netlist.electric", circuit],
  ["field", fieldDiagram],
  ["wave", waveDiagram],
  ["forces", forceDiagram],
  ["particles", particles],
  ["panel", panels],
].map(([format, read, comparisons = 1_000_000]) => ({ format, slot: FORMATS[format].drawing.slot, read, comparisons }));

export function readDrawing(block, ...page) {
  return withDrawingTraceCache(() => readInOrder(block, page));
}

function readInOrder(block, page) {
  for (const { format, slot, read, comparisons } of READERS) {
    (block.tried_readers ??= []).push(format);
    const found = withComparisonBudget(comparisons, () => read(block, ...page));
    if (!found) continue;
    if (found.skipped) {
      (block.skipped_readers ??= []).push({ reader: format, ...found.skipped });
      continue;
    }
    for (const label of found.claims ?? []) label.owner ??= block;
    if (found.box) block.box = found.box;
    block[slot] = found;
    return true;
  }
  return false;
}
