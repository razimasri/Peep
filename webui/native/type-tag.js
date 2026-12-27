// The native type Peep assigned to a figure, table or graph, as short tags
// for developer mode: one per chart, else one for the block, or [] for a
// block that is not a figure, table or graph.
const partial = object => object.completeness === "partial" ? " · partial" : "";
const count = (n, noun, many = noun + "s") => `${n} ${n === 1 ? noun : many}`;

function chartTag(object) {
  const value = object.value ?? {};
  const kind = value.kind ? value.kind.replace(/_/g, " ") : "scaled graph";
  const series = [...new Set((value.series ?? []).map(s => s.kind + (s.marker ? ` (${s.marker})` : "")))];
  return `${kind} · ${series.length ? series.join(", ") : "no series"}${partial(object)}`;
}

export function nativeTypeTags(block) {
  const native = block?.native ?? [];
  const charts = native.filter(item => item.format === "chart");
  if (charts.length === 1) return [`Chart · ${chartTag(charts[0])}`];
  if (charts.length) return charts.map((object, i) => `Chart ${i + 1} of ${charts.length} · ${chartTag(object)}`);
  const find = format => native.find(item => item.format === format);
  const flow = find("flow_graph");
  if (flow) {
    const value = flow.value ?? {};
    return [`Flow graph${value.kind ? ` · ${value.kind.replace(/_/g, " ")}` : ""}` +
      ` · ${count(value.nodes?.length ?? 0, "node")}, ${count(value.edges?.length ?? 0, "arrow")}${partial(flow)}`];
  }
  const circuit = find("netlist.electric");
  if (circuit) return [`Circuit · ${count((circuit.value?.components ?? []).filter(c => c.type !== "terminal").length, "component")}${partial(circuit)}`];
  const logic = find("netlist.logic");
  if (logic) return [`Logic circuit · ${count((logic.value?.gates ?? []).length, "gate")}${partial(logic)}`];
  const venn = find("venn");
  if (venn) return [`Venn diagram · ${count((venn.value?.sets ?? []).length, "set")}${partial(venn)}`];
  const tree = find("tree");
  if (tree) return [`Probability tree · ${count((tree.value?.branches ?? []).length, "branch", "branches")}${partial(tree)}`];
  const molecule = find("molecule");
  if (molecule) return [`Displayed formula · ${count((molecule.value?.molecules ?? []).length, "molecule")}${partial(molecule)}`];
  const reaction = find("reaction");
  if (reaction) return [`Reaction · ${count((reaction.value?.species ?? []).length, "species", "species")}${partial(reaction)}`];
  const electrons = find("electron_diagram");
  if (electrons) return [`Electron diagram · ${count((electrons.value?.atoms ?? []).length, "atom")}${partial(electrons)}`];
  const optics = find("optics");
  if (optics) return [`Ray diagram · ${count((optics.value?.rays ?? []).length, "ray")}${partial(optics)}`];
  const forces = find("forces");
  if (forces) return [`Force diagram · ${count((forces.value?.forces ?? []).length, "force")}${partial(forces)}`];
  const field = find("field");
  if (field) {
    const { sources = [], lines = [], compasses = [] } = field.value ?? {};
    return [`Field diagram · ${lines.length ? count(lines.length, "line") : compasses.length ? count(compasses.length, "compass", "compasses") : count(sources.length, "object")}${partial(field)}`];
  }
  const wave = find("wave");
  if (wave) {
    const { waves = [], fronts = [] } = wave.value ?? {};
    return [`${waves.length && wave.value.axes?.some(({ kind }) => kind === "upright") ? "Wave graph" : "Wave diagram"} · ${fronts.length ? count(fronts.reduce((sum, row) => sum + (row.count ?? 0), 0), "wavefront") : count(waves.length, "wave")}${partial(wave)}`];
  }
  const stemLeaf = find("stem_leaf");
  if (stemLeaf) return [`Stem-and-leaf diagram · ${count((stemLeaf.value?.rows ?? []).length, "row")}${partial(stemLeaf)}`];
  const chromatogram = find("chromatogram"), dots = chromatogram?.value?.spots?.length ?? 0;
  if (chromatogram) return [`Chromatogram${dots ? ` · ${dots} spot${dots > 1 ? "s" : ""}` : ""}${partial(chromatogram)}`];
  const panel = find("panel"), boxes = panel?.value?.panels?.length ?? 0;
  if (panel) return [`${boxes > 1 ? `Text boxes · ${boxes}` : "Text box"}${partial(panel)}`];
  const particles = find("particles");
  if (particles) return [`Particle diagram · ${count((particles.value?.kinds ?? []).reduce((sum, kind) => sum + (kind.count ?? 0), 0), "circle")}${partial(particles)}`];
  const pie = find("pie");
  if (pie) return [`Pie chart · ${pie.value?.empty ? "to complete" : count((pie.value?.sectors ?? []).length, "sector")}${partial(pie)}`];
  const geometry = find("geometry");
  if (geometry) return [`Geometry figure${geometry.value?.grid ? ` · ${geometry.value.grid.columns} by ${geometry.value.grid.rows} grid` : ""}${(geometry.value?.solids ?? []).map(({ kind }) => ` · ${kind}`).filter((kind, i, all) => all.indexOf(kind) === i).join("")} · ${count((geometry.value?.lines ?? []).length, "line")}${partial(geometry)}`];
  const pedigree = find("pedigree");
  if (pedigree) return [`Pedigree · ${count((pedigree.value?.individuals ?? []).length, "person", "people")}${partial(pedigree)}`];
  const table = find("table");
  if (table) return [`Table${partial(table)}`];
  if (find("labelled_figure")) return ["Labelled figure"];
  // Other formats are named only on figures; text and answer spaces carry their own.
  if (!block?.table && !block?.asset && !["figure", "graph", "table"].includes(block?.kind)) return [];
  if (native.length) return [[...new Set(native.map(item => item.format))].join(", ")];
  return [block.table ? "Table" : "Picture"];
}

// A person's verdict on that assigned type, recorded in the debugger's islands
// view as a correction's `expected.native` (schema/native-formats.md §9.2):
// { verdict: "right" | "not_native" | "wrong_type" | "wrong_reading",
//   assigned, type? (wrong_type), faults? (wrong_reading) }.
const formatKey = item => item.format + (item.value?.kind ? "/" + item.value.kind : "");
// The assigned type as a key, format[/kind]: "chart/sketch", "chart" (scaled),
// "flow_graph/flowchart", "table", "labelled_figure", or "picture" for none.
export function nativeAssigned(block) {
  const native = block?.native ?? [];
  const charts = native.filter(item => item.format === "chart");
  if (charts.length) return [...new Set(charts.map(formatKey))].join("+");
  for (const format of ["flow_graph", "netlist.electric", "netlist.logic", "venn", "tree", "molecule", "reaction", "electron_diagram", "pedigree", "optics", "field", "wave", "pie", "panel", "chromatogram", "particles", "stem_leaf", "forces", "geometry", "table", "labelled_figure"]) {
    const item = native.find(item => item.format === format);
    if (item) return formatKey(item);
  }
  if (native.length) return [...new Set(native.map(item => item.format))].join("+");
  return block?.table ? "table" : "picture";
}
// What a misidentified figure should have been.
export const NATIVE_TYPES = [["sketch_graph", "Sketch graph"], ["scaled_graph", "Scaled graph"], ["bar_chart", "Bar chart"],
  ["histogram", "Histogram"], ["pyramid", "Population pyramid"], ["number_line", "Number line"], ["flow_diagram", "Flow diagram"], ["circuit", "Circuit"], ["logic_circuit", "Logic circuit"], ["venn_diagram", "Venn diagram"], ["probability_tree", "Probability tree"], ["displayed_formula", "Displayed formula"], ["reaction", "Reaction"], ["electron_diagram", "Electron diagram"], ["pedigree", "Pedigree"], ["ray_diagram", "Ray diagram"], ["table", "Table"],
  ["labelled_figure", "Labelled figure"], ["picture", "Picture"]];
// What is wrong in a reading of the right type.
export const NATIVE_FAULTS = [["axis", "Axis"], ["scale_values", "Scale values"], ["line_or_points", "Line or points"],
  ["missing_line", "Missing line"], ["labels", "Labels"], ["arrows", "Arrows"], ["cells", "Cells"], ["components", "Components"], ["wires", "Wires"]];
const FAMILIES = {
  chart: { noun: "chart", faults: ["axis", "scale_values", "line_or_points", "missing_line", "labels"] },
  flow_graph: { noun: "flow diagram", faults: ["arrows", "missing_line", "labels"] },
  "netlist.electric": { noun: "circuit", faults: ["components", "wires", "labels"] },
  "netlist.logic": { noun: "logic circuit", faults: ["components", "wires", "labels"] },
  venn: { noun: "Venn diagram", faults: ["labels", "missing_line"] },
  tree: { noun: "probability tree", faults: ["labels", "missing_line"] },
  molecule: { noun: "displayed formula", faults: ["labels", "missing_line"] },
  reaction: { noun: "reaction", faults: ["labels", "missing_line"] },
  electron_diagram: { noun: "electron diagram", faults: ["labels", "missing_line"] },
  pedigree: { noun: "pedigree", faults: ["labels", "missing_line"] },
  optics: { noun: "ray diagram", faults: ["labels", "missing_line"] },
  forces: { noun: "force diagram", faults: ["labels", "missing_line"] },
  field: { noun: "field diagram", faults: ["labels", "missing_line", "arrows"] },
  wave: { noun: "wave diagram", faults: ["labels", "missing_line", "arrows"] },
  stem_leaf: { noun: "stem-and-leaf diagram", faults: ["labels", "missing_line"] },
  panel: { noun: "text box", faults: ["labels", "missing_line"] },
  chromatogram: { noun: "chromatogram", faults: ["labels", "missing_line"] },
  particles: { noun: "particle diagram", faults: ["labels", "missing_line"] },
  pie: { noun: "pie chart", faults: ["labels", "missing_line"] },
  geometry: { noun: "geometry figure", faults: ["labels", "missing_line"] },
  table: { noun: "table", faults: ["cells", "labels"] },
  labelled_figure: { noun: "labelled figure", faults: ["labels", "arrows"] },
};
const family = assigned => FAMILIES[String(assigned ?? "").split(/[/+]/)[0]];
// "chart", "table", "flow diagram"…; null when nothing native was assigned (a picture).
export const nativeNoun = assigned => assigned === "picture" ? null : family(assigned)?.noun ?? "native reading";
// The faults that fit the assigned type; all of them for a type not listed.
export const nativeFaults = assigned => NATIVE_FAULTS.filter(([key]) => family(assigned)?.faults.includes(key) ?? true);
const titled = (list, key) => (list.find(([k]) => k === key)?.[1] ?? String(key).replace(/_/g, " ")).toLowerCase();
// A verdict in a few words, for a tag: "marked not a chart", "marked right".
export function nativeVerdictPhrase(native) {
  switch (native?.verdict) {
    case "right": return "marked right";
    case "not_native": return "marked not a " + (nativeNoun(native.assigned) ?? "native reading");
    case "wrong_type": return "marked wrong type" + (native.type ? ": should be " + titled(NATIVE_TYPES, native.type) : "");
    case "wrong_reading": return "marked wrong reading" + (native.faults?.length ? ": " + native.faults.map(key => titled(NATIVE_FAULTS, key)).join(", ") : "");
    default: return "";
  }
}
// The verdict as the debugger report writes it after "= native #id ".
export const nativeVerdictLine = native => native.verdict + " assigned=" + native.assigned +
  (native.type ? " should-be=" + native.type : "") + (native.faults?.length ? " faults=" + native.faults.join(",") : "");
// Verdicts that say Native should not draw the native object: the picture is shown instead.
export const nativeRejected = native => ["not_native", "wrong_type", "wrong_reading"].includes(native?.verdict);
