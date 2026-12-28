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

// Figures that are neither charts nor flow graphs: pie charts, probability trees, pedigrees, ray diagrams, Venn
// diagrams, electron diagrams, displayed formulae (molecule), logic gates (netlist.logic), electrical circuits (netlist.electric), field diagrams (field), wave diagrams (wave), force diagrams (forces), then particles and counters (particles). The first
// reader to know the drawing keeps it.
export function readDrawing(block, ...page) {
  for (const [name, read] of [["pie", pieChart], ["chromatogram", chromatogram], ["stem_leaf", stemLeaf], ["tree", tree], ["pedigree", pedigree], ["venn", venn], ["electrons", electronDiagram], ["molecule", molecule], ["optics", optics], ["logic", logic], ["circuit", circuit], ["field", fieldDiagram], ["wave", waveDiagram], ["forces", forceDiagram], ["particles", particles], ["panel", panels]]) {
    const found = read(block, ...page);
    if (found) { for (const label of found.claims ?? []) label.owner ??= block; if (found.box) block.box = found.box; block[name] = found; return true; }
  }
  return false;
}
