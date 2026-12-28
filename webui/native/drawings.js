import { flowGraphObject, flowGraphPicture } from "./flow-graph.js";
import { circuitObject, circuitPicture } from "./circuit.js";
import { enlivenCircuit, liveCircuitObject } from "./live-circuit.js";
import { logicObject, logicPicture } from "./logic.js";
import { enlivenLogic, liveLogicObject } from "./live-logic.js";
import { vennObject, vennPicture } from "./venn.js";
import { enlivenVenn, liveVennObject } from "./live-venn.js";
import { treeObject, treePicture } from "./tree.js";
import { enlivenTree, liveTreeObject } from "./live-tree.js";
import { moleculeObject, moleculePicture } from "./molecule.js";
import { enlivenMolecule, liveMoleculeObject } from "./live-molecule.js";
import { electronObject, electronPicture } from "./electrons.js";
import { enlivenElectrons, liveElectronObject } from "./live-electrons.js";
import { opticsObject, opticsPicture } from "./optics.js";
import { fieldObject, fieldPicture } from "./fields.js";
import { waveObject, wavePicture } from "./waves.js";
import { pieObject, piePicture } from "./pie.js";
import { panelsObject, panelsPicture } from "./panels.js";
import { chromatogramObject, chromatogramPicture } from "./chromatogram.js";
import { particlesObject, particlesPicture } from "./particles.js";
import { stemLeafObject, stemLeafPicture } from "./stem-leaf.js";
import { forcesObject, forcesPicture } from "./forces.js";
import { geometryObject, geometryPicture } from "./geometry.js";
import { pedigreeObject, pedigreePicture } from "./pedigree.js";
import { enlivenPedigree, livePedigreeObject } from "./live-pedigree.js";
import { enlivenFlowGraph, liveFlowGraphObject } from "./live-flow-graph.js";

// What Native draws as a picture: [its object in a block, the drawing, whether
// Live can work it, and how].
const DRAWINGS = [
  [flowGraphObject, flowGraphPicture, liveFlowGraphObject, enlivenFlowGraph],
  [vennObject, vennPicture, liveVennObject, enlivenVenn],
  [treeObject, treePicture, liveTreeObject, enlivenTree],
  [electronObject, electronPicture, liveElectronObject, enlivenElectrons],
  [pedigreeObject, pedigreePicture, livePedigreeObject, enlivenPedigree],
  [opticsObject, opticsPicture, () => null], // Native only: Live shows this drawing
  [fieldObject, fieldPicture, () => null], // no Live view yet
  [waveObject, wavePicture, () => null], // no Live view yet
  [pieObject, piePicture, () => null], // no Live view yet
  [panelsObject, panelsPicture, () => null], // no Live view yet
  [chromatogramObject, chromatogramPicture, () => null], // no Live view yet
  [particlesObject, particlesPicture, () => null], // no Live view yet
  [stemLeafObject, stemLeafPicture, () => null], // no Live view yet
  [forcesObject, forcesPicture, () => null], // no Live view yet
  [geometryObject, geometryPicture, () => null], // no Live view yet
  [moleculeObject, moleculePicture, liveMoleculeObject, enlivenMolecule],
  [logicObject, logicPicture, liveLogicObject, enlivenLogic],
  [circuitObject, circuitPicture, liveCircuitObject, enlivenCircuit],
];
// The drawing of a complete flow graph, circuit, Venn diagram, tree, displayed formula,
// electron diagram, pedigree, ray diagram, field diagram, wave diagram, pie chart, stem-and-leaf diagram, particle diagram, text box, chromatogram, force diagram or geometry figure: its object,
// and its picture for the current sheet; or null.
export function nativeDrawing(block) {
  for (const [find, picture, live, enliven] of DRAWINGS) {
    const object = find(block);
    if (object) return { object, flow: find === flowGraphObject, picture: () => picture(object, block.regions[0].box), live: Boolean(live(block)), enliven };
  }
  return null;
}
