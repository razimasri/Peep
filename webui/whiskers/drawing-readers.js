import { FORMATS } from "../native/formats.js";
import { withDrawingTraceCache } from "./drawing-geometry.js";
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
// None has a limit: what a page can hold many of, a reader looks up by place
// (near.js) and does not compare each with every other.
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
].map(([format, read]) => ({ format, slot: FORMATS[format].drawing.slot, read }));

export function readDrawing(block, ...page) {
  return withDrawingTraceCache(() => readInOrder(block, page));
}

function readInOrder(block, page) {
  for (const { format, slot, read } of READERS) {
    (block.tried_readers ??= []).push(format);
    const found = read(block, ...page);
    if (!found) continue;
    for (const label of found.claims ?? []) label.owner ??= block;
    if (found.box) block.box = found.box;
    block[slot] = found;
    return true;
  }
  return false;
}
