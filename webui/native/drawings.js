import { DRAWING_FORMATS } from "./formats.js";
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

// Bind the renderer for each block slot in preview preference order.
// A reaction and a molecule use the same slot and drawable-object check.
const bindings = {
  flow: [flowGraphObject, flowGraphPicture, liveFlowGraphObject, enlivenFlowGraph],
  venn: [vennObject, vennPicture, liveVennObject, enlivenVenn],
  tree: [treeObject, treePicture, liveTreeObject, enlivenTree],
  electrons: [electronObject, electronPicture, liveElectronObject, enlivenElectrons],
  pedigree: [pedigreeObject, pedigreePicture, livePedigreeObject, enlivenPedigree],
  optics: [opticsObject, opticsPicture],
  field: [fieldObject, fieldPicture],
  wave: [waveObject, wavePicture],
  pie: [pieObject, piePicture],
  panel: [panelsObject, panelsPicture],
  chromatogram: [chromatogramObject, chromatogramPicture],
  particles: [particlesObject, particlesPicture],
  stem_leaf: [stemLeafObject, stemLeafPicture],
  forces: [forcesObject, forcesPicture],
  geometry: [geometryObject, geometryPicture],
  molecule: [moleculeObject, moleculePicture, liveMoleculeObject, enlivenMolecule],
  logic: [logicObject, logicPicture, liveLogicObject, enlivenLogic],
  circuit: [circuitObject, circuitPicture, liveCircuitObject, enlivenCircuit],
};
const DRAWINGS = Object.values(bindings);

// Proof coverage reports the first stored format even if it cannot be drawn.
// Preview instead tries each binding until it finds a drawable object.
const proofOrder = [...DRAWING_FORMATS].sort((a, b) => a.proof - b.proof)
  .map(({ format, slot, proofKind }) => ({ format, kind: proofKind ?? slot, find: bindings[slot][0] }));

export function proofDrawing(block) {
  for (const { format, kind, find } of proofOrder) {
    if (block.native?.some(item => item.format === format))
      return { kind, drawn: find(block) ? "fully_read" : "not_drawn" };
  }
  return null;
}

// The drawing of a complete flow graph, circuit, Venn diagram, tree, displayed formula,
// electron diagram, pedigree, ray diagram, field diagram, wave diagram, pie chart, stem-and-leaf diagram, particle diagram, text box, chromatogram, force diagram or geometry figure: its object,
// and its picture for the current sheet; or null.
export function nativeDrawing(block) {
  for (const [find, picture, live, enliven] of DRAWINGS) {
    const object = find(block);
    if (object) return { object, flow: find === flowGraphObject, picture: () => picture(object, block.regions[0].box), live: Boolean(live?.(block)), enliven };
  }
  return null;
}
