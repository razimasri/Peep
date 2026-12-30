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
const READERS = [
  ["pie", pieChart],
  ["chromatogram", chromatogram],
  ["stem_leaf", stemLeaf],
  ["tree", tree],
  ["pedigree", pedigree],
  ["venn", venn],
  ["electron_diagram", electronDiagram],
  ["molecule", molecule],
  // Budget repeated searches, not the number of lines in the drawing.
  ["optics", optics, 1_000_000],
  ["netlist.logic", logic],
  ["netlist.electric", circuit],
  ["field", fieldDiagram],
  ["wave", waveDiagram],
  ["forces", forceDiagram],
  ["particles", particles],
  ["panel", panels],
].map(([format, read, comparisons]) => ({ format, slot: FORMATS[format].drawing.slot, read, comparisons }));

// Stop nested searches without accepting a partial result. Only this call's
// own limit signal is a skip; reader errors must still propagate.
function limitedRead(read, limit, block, page) {
  const stop = { reason: "comparison_limit", limit };
  let remaining = limit;
  function spend(count, operation) {
    if (count > remaining) {
      stop.operation = operation;
      throw stop;
    }
    remaining -= count;
  }
  try {
    return read(block, ...page, spend);
  } catch (error) {
    if (error !== stop) throw error;
    return { skipped: stop };
  }
}

export function readDrawing(block, number, owned, text, paths, excluded, images, others, spaces, evidence, equations) {
  // Keep the budget in the same argument position even when optional inputs are absent.
  const page = [number, owned, text, paths, excluded, images, others, spaces, evidence, equations];
  return withDrawingTraceCache(() => readInOrder(block, page));
}

function readInOrder(block, page) {
  for (const { format, slot, read, comparisons } of READERS) {
    const found = comparisons == null ? read(block, ...page) : limitedRead(read, comparisons, block, page);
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
