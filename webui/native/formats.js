// Native formats: one canonical format for each kind of content, as specified in
// schema/native-formats.md. Shared by the viewer, the serialiser and, later, the
// debugger and validators. Whiskers may import ids and conventions from here,
// never validators or renderers.
//
// status "active": stored and read today. "planned": specified, not produced yet.
// version is the data shape of a value (like payload_version), not a component
// revision: a reader that meets an unknown format or version falls back to the
// printed text and the picture.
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
  "netlist.electric": { version: 1, status: "active", content: "electrical circuit", storage: "native_object; native_link: symbol, label, value, polarity by element_key" },
  "netlist.logic": { version: 1, status: "active", content: "logic-gate circuit", storage: "native_object; native_link: label by element_key" },
  symbol: { version: 1, status: "planned", content: "inline component or symbol" },
  flow_graph: { version: 1, status: "active", content: "flowcharts, food chains and webs, cycles", storage: "native_object; native_link: node_text, node_response, edge_label, edge_arrow, label by element_key" },
  tree: { version: 1, status: "planned", content: "probability tree" },
  venn: { version: 1, status: "active", content: "Venn diagram", storage: "native_object; native_link: label, content, response by element_key" },
  tree: { version: 1, status: "active", content: "Probability tree", storage: "native_object; native_link: outcome, probability, response, label by element_key" },
  molecule: { version: 1, status: "active", content: "molecular structure: atoms, bonds and SMILES", storage: "native_object; native_link: atom, label, count by element_key" },
  electron_diagram: { version: 1, status: "active", content: "electron diagram: atoms, shells and shared electrons", storage: "native_object; native_link: atom, charge, response, label by element_key" },
  pedigree: { version: 1, status: "active", content: "family diagram: individuals, couples, children and key", storage: "native_object; native_link: label, generation, key, response by element_key" },
  reaction: { version: 1, status: "active", content: "chemical equation with drawn structures: species, signs and reaction SMILES", storage: "native_object; native_link: atom, sign, count, formula, condition, energy, label by element_key" },
  optics: { version: 1, status: "active", content: "ray diagram: surfaces, rays, normals, angles and media, as printed", storage: "native_object; native_link: label, angle, medium, note, response by element_key" },
  field: { version: 1, status: "active", content: "field diagram: magnets, plates, charges, wires, field lines and plotting compasses, as printed", storage: "native_object; native_link: pole, sign, label by element_key" },
  wave: { version: 1, status: "active", content: "wave diagram: wavefronts with barriers and boundaries, or a wave as a curve with its marked distances, as printed", storage: "native_object; native_link: label by element_key" },
  stem_leaf: { version: 1, status: "active", content: "stem-and-leaf diagram: rows of stems and leaves as printed, or left to fill, with their key", storage: "native_object; native_link: label by element_key" },
  chromatogram: { version: 1, status: "active", content: "a paper chromatogram: baseline, solvent front, the spots of each substance with their Rf as drawn, printed scale and measured distances", storage: "native_object; native_link: label, tick_label and axis_caption by element_key" },
  panel: { version: 1, status: "active", content: "ruled boxes with words in them (number lists, rules, worked lines, number cards), as printed", storage: "native_object; native_link: text and response by element_key" },
  particles: { version: 1, status: "active", content: "circles in boxes or bags (atoms and molecules, balls and counters), counted by kind and by how they are joined, as printed", storage: "native_object; native_link: label by element_key" },
  pie: { version: 1, status: "active", content: "pie chart: sectors with their drawn sizes, names, printed sizes and shading, or a circle to complete, as printed", storage: "native_object; native_link: label by element_key" },
  forces: { version: 1, status: "active", content: "force diagram: forces on a body, a bar or a point, pivots, distances and angles, as printed", storage: "native_object; native_link: force, angle, distance, tick, label, note by element_key" },
  geometry: { version: 1, status: "active", content: "geometry figure: points, lines, angles, equal and parallel marks and printed sizes", storage: "native_object; native_link: name, size, note, caption, north, label by element_key" },
});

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
