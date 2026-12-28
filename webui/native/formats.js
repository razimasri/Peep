// Native formats: one canonical format for each kind of content, as specified in
// schema/native-formats.md. Shared by the viewer, the serialiser and, later, the
// debugger and validators. Whiskers may import ids and conventions from here,
// never validators or renderers.
//
// status "active": stored and read today. "planned": specified, not produced yet.
// version is the data shape of a value (like payload_version), not a component
// revision: a reader that meets an unknown format or version falls back to the
// printed text and the picture.
//
// A drawing's slot is the property of a reconstructed block. The three
// priorities are independent: native_object position (record), debugger
// attribution (assigned) and CLI proof coverage (proof). None determines
// which reader gets first refusal or which picture the viewer draws first.
// Keep the declaration order too: it is printed in serialised questions.
const drawing = (content, storage, options) => ({
  version: 1, status: "active", content, storage,
  drawing: { faults: ["labels", "missing_line"], listed: true, ...options },
});

export const FORMATS = Object.freeze({
  latex: { version: 1, status: "active", content: "maths", storage: "content_math" },
  mhchem: { version: 1, status: "active", content: "chemistry: formulas, ions, equations, nuclides", storage: "content_math", marker: "\\ce{" },
  quantity: { version: 1, status: "active", content: "number with unit", storage: "content_math", marker: "\\pu{" },
  table: { version: 1, status: "active", content: "table grid", storage: "content_block.payload_json cells, header_rows, cell_bold, cell_runs, cell_spans, open_cells; native_object: cell roles, column quantities" },
  response: { version: 1, status: "active", content: "answer space", storage: "content_block kind response_space; native_object: form, unit; native_link: prompt, unit" },
  picture: { version: 1, status: "active", content: "captured figure: evidence, not meaning", storage: "content_block asset" },
  labelled_figure: { version: 1, status: "active", content: "figure elements and the labels that name them", storage: "native_object; native_link: label, leader anchor" },
  chart: { version: 1, status: "active", content: "axes, scales and data series; number lines", storage: "native_object; native_link: tick_label, axis_caption, series_label, legend, annotation by element_key" },
  column_arithmetic: { version: 1, status: "planned", content: "stacked sums and long operations" },
  working: { version: 1, status: "planned", content: "shown working, step by step" },
  "netlist.electric": drawing("electrical circuit", "native_object; native_link: symbol, label, value, polarity by element_key",
    { slot: "circuit", record: 2, assigned: 2, proof: 2, noun: "circuit", faults: ["components", "wires", "labels"] }),
  "netlist.logic": drawing("logic-gate circuit", "native_object; native_link: label by element_key",
    { slot: "logic", record: 3, assigned: 3, proof: 3, noun: "logic circuit", faults: ["components", "wires", "labels"] }),
  symbol: { version: 1, status: "planned", content: "inline component or symbol" },
  flow_graph: drawing("flowcharts, food chains and webs, cycles", "native_object; native_link: node_text, node_response, edge_label, edge_arrow, label by element_key",
    { slot: "flow", record: 1, assigned: 1, proof: 1, proofKind: "flow_graph", listed: false, noun: "flow diagram", faults: ["arrows", "missing_line", "labels"] }),
  tree: drawing("Probability tree", "native_object; native_link: outcome, probability, response, label by element_key",
    { slot: "tree", record: 5, assigned: 5, proof: 5, noun: "probability tree" }),
  venn: drawing("Venn diagram", "native_object; native_link: label, content, response by element_key",
    { slot: "venn", record: 4, assigned: 4, proof: 4, noun: "Venn diagram" }),
  molecule: drawing("molecular structure: atoms, bonds and SMILES", "native_object; native_link: atom, label, count by element_key",
    { slot: "molecule", record: 6, assigned: 6, proof: 6, noun: "displayed formula" }),
  electron_diagram: drawing("electron diagram: atoms, shells and shared electrons", "native_object; native_link: atom, charge, response, label by element_key",
    { slot: "electrons", record: 7, assigned: 8, proof: 8, noun: "electron diagram" }),
  pedigree: drawing("family diagram: individuals, couples, children and key", "native_object; native_link: label, generation, key, response by element_key",
    { slot: "pedigree", record: 8, assigned: 9, proof: 19, noun: "pedigree" }),
  // The molecule reader stores either format in the same slot, never two records.
  reaction: drawing("chemical equation with drawn structures: species, signs and reaction SMILES", "native_object; native_link: atom, sign, count, formula, condition, energy, label by element_key",
    { slot: "molecule", record: null, assigned: 7, proof: 7, proofKind: "reaction", listed: false, noun: "reaction" }),
  optics: drawing("ray diagram: surfaces, rays, normals, angles and media, as printed", "native_object; native_link: label, angle, medium, note, response by element_key",
    { slot: "optics", record: 9, assigned: 10, proof: 9, proofKind: "ray_diagram", noun: "ray diagram" }),
  field: drawing("field diagram: magnets, plates, charges, wires, field lines and plotting compasses, as printed", "native_object; native_link: pole, sign, label by element_key",
    { slot: "field", record: 10, assigned: 11, proof: 10, proofKind: "field_diagram", noun: "field diagram", faults: ["labels", "missing_line", "arrows"] }),
  wave: drawing("wave diagram: wavefronts with barriers and boundaries, or a wave as a curve with its marked distances, as printed", "native_object; native_link: label by element_key",
    { slot: "wave", record: 16, assigned: 12, proof: 11, proofKind: "wave_diagram", noun: "wave diagram", faults: ["labels", "missing_line", "arrows"] }),
  stem_leaf: drawing("stem-and-leaf diagram: rows of stems and leaves as printed, or left to fill, with their key", "native_object; native_link: label by element_key",
    { slot: "stem_leaf", record: 11, assigned: 17, proof: 12, proofKind: "stem_and_leaf_diagram", noun: "stem-and-leaf diagram" }),
  chromatogram: drawing("a paper chromatogram: baseline, solvent front, the spots of each substance with their Rf as drawn, printed scale and measured distances", "native_object; native_link: label, tick_label and axis_caption by element_key",
    { slot: "chromatogram", record: 13, assigned: 15, proof: 14, noun: "chromatogram" }),
  panel: drawing("ruled boxes with words in them (number lists, rules, worked lines, number cards), as printed", "native_object; native_link: text and response by element_key",
    { slot: "panel", record: 14, assigned: 14, proof: 15, proofKind: "text_box", noun: "text box" }),
  particles: drawing("circles in boxes or bags (atoms and molecules, balls and counters), counted by kind and by how they are joined, as printed", "native_object; native_link: label by element_key",
    { slot: "particles", record: 12, assigned: 16, proof: 13, proofKind: "particle_diagram", noun: "particle diagram" }),
  pie: drawing("pie chart: sectors with their drawn sizes, names, printed sizes and shading, or a circle to complete, as printed", "native_object; native_link: label by element_key",
    { slot: "pie", record: 15, assigned: 13, proof: 16, proofKind: "pie_chart", noun: "pie chart" }),
  forces: drawing("force diagram: forces on a body, a bar or a point, pivots, distances and angles, as printed", "native_object; native_link: force, angle, distance, tick, label, note by element_key",
    { slot: "forces", record: 17, assigned: 18, proof: 17, proofKind: "force_diagram", noun: "force diagram" }),
  geometry: drawing("geometry figure: points, lines, angles, equal and parallel marks and printed sizes", "native_object; native_link: name, size, note, caption, north, label by element_key",
    { slot: "geometry", record: 18, assigned: 19, proof: 18, noun: "geometry figure" }),
});

export const DRAWING_FORMATS = Object.entries(FORMATS)
  .filter(([, entry]) => entry.drawing)
  .map(([format, { drawing }]) => ({ format, ...drawing }));

// The format of a content_math span, by its canonical marker. A span that is
// wholly \ce{…} is chemistry and wholly \pu{…} a quantity; anything else is maths.
export function inlineFormat(latex) {
  const value = String(latex ?? "").trim();
  for (const id of ["mhchem", "quantity"]) {
    const marker = FORMATS[id].marker;
    if (value.startsWith(marker) && value.endsWith("}") && closingBrace(value, marker.length - 1) === value.length - 1)
      return id;
  }
  return "latex";
}
// Index of the brace closing the one opened at index, ignoring escaped braces.
function closingBrace(value, index) {
  let depth = 0;
  for (let i = index; i < value.length; i++) {
    if (value[i] === "\\") { i++; continue; }
    if (value[i] === "{") depth++;
    else if (value[i] === "}" && --depth === 0) return i;
  }
  return -1;
}
