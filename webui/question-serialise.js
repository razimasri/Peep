// One question as an explainer or remixer LLM should read it: what is printed,
// how Peep reads it in native formats, and the source evidence, kept apart.
// Pictures are evidence; a figure with no structured reading is listed under
// "unrepresented" so a reader knows to look at it. Read-only and transient:
// the envelope is never stored. Contract: schema/native-formats.md §10.
import { FORMATS, inlineFormat } from "./native/formats.js";
import { guideFor, hasReading } from "./native/guides.js";
import { validate } from "./native/validators.js";

const RESPONSE_FORMS = { dotted: "line", box: "box" };

const evidence = (regions = []) => regions.map(({ document, page, box }) =>
  ({ document, page: page + 1, box: box.map(value => Math.round(value * 10) / 10) }));

// Notation spans over the printed text, in code points as stored.
function spans(block) {
  return (block.math_spans ?? []).map(([start, end, latex, by]) => {
    const format = inlineFormat(latex), validity = validate(format, latex);
    return {
      chars: [start, end], format, value: latex,
      printed: Array.from(block.printed ?? "").slice(start, end).join(""),
      ...(validity && { validity }),
      ...(by && { by }),
    };
  });
}

function textItem(block, type = "text") {
  const item = { type, printed: block.printed ?? "" };
  const found = spans(block);
  if (found.length) item.notation = found;
  if (block.intent?.length) item.intent = block.intent;
  if (block.changed_by_human) item.by = "human";
  if (block.regions?.length) item.evidence = evidence(block.regions);
  return item;
}

// The block's native object of a format (readQuestion's block.native).
const native = (block, format) => block.native?.find(object => object.format === format);

function blockItem(block, blocks, unrepresented) {
  if (block.kind === "table" && block.table) {
    const item = { type: "table", format: "table", cells: block.table.cells };
    if (Array.isArray(block.table.header_rows) && block.table.header_rows.length) item.header_rows = block.table.header_rows;
    if (block.table.cell_spans) item.cell_spans = block.table.cell_spans;
    if (block.table.open_cells) item.open_cells = block.table.open_cells;
    const table = native(block, "table"), reading = table?.value;
    if (Array.isArray(reading?.cell_roles)) item.cell_roles = reading.cell_roles;
    if (Array.isArray(reading?.column_quantities)) item.column_quantities = reading.column_quantities;
    if (table?.completeness) item.completeness = table.completeness;
    const missing = reading?.unrepresented?.flatMap(entry => entry.reasons ?? []);
    if (missing?.length) item.not_read = missing;
    if (block.regions?.length) item.evidence = evidence(block.regions);
    return item;
  }
  if (block.kind === "response_space") {
    const item = { type: "response", format: "response", form: RESPONSE_FORMS[block.response_shape ?? "dotted"] ?? "unknown" };
    if (block.printed) item.printed = block.printed;
    const reading = native(block, "response");
    const prompt = reading?.links.find(link => link.role === "prompt");
    if (prompt && blocks.get(prompt.block_id)?.printed) item.prompt = blocks.get(prompt.block_id).printed;
    if (typeof reading?.value.unit === "string") item.unit = reading.value.unit;
    if (block.regions?.length) item.evidence = evidence(block.regions);
    return item;
  }
  if (block.asset) {
    const item = { type: "figure", kind: block.kind, format: "picture", picture: block.asset.path };
    // A figure printing two graphs has a chart for each, listed as `charts`.
    const charts = (block.native ?? []).filter(object => object.format === "chart").map(chart => {
      // Each plotted series points back at its marks on the page.
      const document = block.regions?.[0]?.document, page = chart.value.layout?.page;
      const series = (chart.value.series ?? []).map(entry => {
        const box = chart.value.layout?.series?.[entry.key]?.box;
        return box && page != null ? { ...entry, evidence: [{ document, page, box }] } : entry;
      });
      if (chart.value.unrepresented?.some(entry => entry.key === "series"))
        unrepresented.push({ kind: "chart_series", figure: block.asset.path,
          reasons: chart.value.unrepresented.find(entry => entry.key === "series").reasons,
          note: "Some plotted marks on this chart were not read; look at the picture or the original." });
      return { ...chart.value, ...(series.length ? { series } : {}), completeness: chart.completeness };
    });
    if (charts.length === 1) [item.chart] = charts;
    else if (charts.length) item.charts = charts;
    // A flow graph: node text and edge labels are the printed labels they link.
    const flow = native(block, "flow_graph");
    if (flow) {
      const printed = (key, role) => flow.links.filter(link => link.element_key === key && link.role === role)
        .map(link => blocks.get(link.block_id)?.printed).filter(Boolean).join("\n");
      item.flow_graph = {
        ...(flow.value.kind ? { kind: flow.value.kind } : {}),
        nodes: (flow.value.nodes ?? []).map(node => ({ ...node, text: printed(node.key, "node_text"),
          ...(flow.links.some(link => link.element_key === node.key && link.role === "node_response") ? { blank: true } : {}) })),
        edges: (flow.value.edges ?? []).map(edge => {
          const label = printed(edge.key, "edge_label");
          return label ? { ...edge, label } : edge;
        }),
        completeness: flow.completeness,
      };
      const missing = flow.value.unrepresented?.find(entry => entry.key === "graph");
      if (missing)
        unrepresented.push({ kind: "flow_graph", figure: block.asset.path, reasons: missing.reasons,
          note: "Some arrows, labels or pictures in this diagram were not read; look at the picture or the original." });
    }
    // A circuit: components and the nets they join; names and values are the printed labels.
    const circuit = native(block, "netlist.electric");
    if (circuit) {
      const { arrangement, components = [], arrows, spans, gaps, open, unrepresented: missing } = circuit.value;
      const named = entry => {
        const printed = role => circuit.links.filter(link => link.element_key === entry.key && link.role === role)
          .map(link => blocks.get(link.block_id)?.printed).filter(Boolean).join(" ");
        const label = printed("label"), value = printed("value");
        return { ...entry, ...(label ? { label } : {}), ...(value ? { value } : {}) };
      };
      const nets = [...new Set(components.flatMap(({ terminals }) => Object.values(terminals)))].map(key => named({ key })).filter(net => net.label);
      item.circuit = { ...(arrangement ? { arrangement } : {}), components: components.map(component => ({ ...named(component), ...(component.coils ? { coils: component.coils.map(key => named({ key })) } : {}) })), ...(nets.length ? { nets } : {}), ...(open ? { open } : {}),
        ...(arrows ? { arrows: arrows.map(named) } : {}), ...(spans ? { spans: spans.map(named) } : {}), ...(gaps ? { gaps: gaps.map(named) } : {}), completeness: circuit.completeness };
      if (missing?.length)
        unrepresented.push({ kind: "circuit", figure: block.asset.path, reasons: missing[0].reasons,
          note: "Some symbols, wires or labels in this circuit were not read; look at the picture or the original." });
    }
    // Logic gates and the nets that join them; names are the printed labels.
    const logic = native(block, "netlist.logic");
    if (logic) {
      const { gates = [], inputs = [], outputs = [], unrepresented: missing } = logic.value;
      const named = (entry) => {
        const label = logic.links.filter(link => link.element_key === entry.key && link.role === "label")
          .map(link => blocks.get(link.block_id)?.printed).filter(Boolean).join(" ");
        return { ...entry, ...(label ? { label } : {}) };
      };
      const nets = [...new Set(gates.flatMap(gate => [...gate.inputs, gate.output]))].filter(Boolean).map(key => named({ key })).filter(net => net.label);
      item.logic = { gates: gates.map(named), inputs, outputs, ...(nets.length ? { nets } : {}), completeness: logic.completeness };
      if (missing?.length)
        unrepresented.push({ kind: "logic", figure: block.asset.path, reasons: missing[0].reasons,
          note: "Some gates, wires or labels in this logic circuit were not read; look at the picture or the original." });
    }
    // A Venn diagram: set names, and each region's sets, printed contents and shading.
    const venn = native(block, "venn");
    if (venn) {
      const { sets = [], regions = [], unrepresented: missing } = venn.value;
      const linked = (key, role) => venn.links.filter(link => link.element_key === key && link.role === role);
      const printed = (key, role) => linked(key, role).map(link => blocks.get(link.block_id)?.printed).filter(Boolean);
      const name = key => printed(key, "label").join(" ") || key;
      item.venn = { sets: sets.map(({ key }) => name(key)), ...(printed("universal", "label").length ? { universal: name("universal") } : {}), regions: regions.map(region => ({ in: region.in.map(name),
        ...(region.shaded ? { shaded: true } : {}), ...(printed(region.key, "content").length ? { content: printed(region.key, "content") } : {}),
        ...(linked(region.key, "response").length ? { blank: true } : {}) })), completeness: venn.completeness };
      if (missing?.length)
        unrepresented.push({ kind: "venn", figure: block.asset.path, reasons: missing[0].reasons,
          note: "Some names, contents or shading in this Venn diagram were not read; look at the picture or the original." });
    }
    // A probability tree: each branch from an outcome to the next, with its
    // printed probability or a blank.
    const tree = native(block, "tree");
    if (tree) {
      const { nodes = [], branches = [], unrepresented: missing } = tree.value;
      const linked = (key, role) => tree.links.filter(link => link.element_key === key && link.role === role);
      const printed = (key, role) => linked(key, role).map(link => blocks.get(link.block_id)?.printed).filter(Boolean).join(" ");
      const stages = [...new Set(nodes.map(({ stage }) => stage))].filter(Boolean).map(stage => printed(`stage:${stage}`, "label"));
      item.tree = { ...(stages.some(Boolean) ? { stages } : {}), branches: branches.map(({ from, to, key }) => ({ from, to,
        ...(printed(to, "outcome") ? { outcome: printed(to, "outcome") } : {}), ...(printed(key, "probability") ? { probability: printed(key, "probability") } : {}),
        ...(linked(key, "response").length || linked(to, "response").length ? { blank: true } : {}) })), completeness: tree.completeness };
      if (missing?.length)
        unrepresented.push({ kind: "tree", figure: block.asset.path, reasons: missing[0].reasons,
          note: "Some outcomes, probabilities or branches in this tree diagram were not read; look at the picture or the original." });
    }
    // Displayed formulae: a SMILES string for each molecule, as printed.
    const molecule = native(block, "molecule");
    if (molecule) {
      const { molecules = [], unrepresented: missing } = molecule.value;
      item.molecules = { list: molecules.map(({ key, smiles, repeat }) => {
        const name = molecule.links.filter(link => link.element_key === key && link.role === "label").map(link => blocks.get(link.block_id)?.printed).filter(Boolean).join(" ");
        return { ...(name ? { name } : {}), ...(smiles ? { smiles } : {}), ...(repeat ? { repeat_unit: true } : {}) };
      }), completeness: molecule.completeness };
      if (missing?.length)
        unrepresented.push({ kind: "molecule", figure: block.asset.path, reasons: missing[0].reasons,
          note: "Some atoms, bonds or names in this structure were not read; look at the picture or the original." });
    }
    // Chemical equations of drawn structures: each species with its number, by side.
    const reaction = native(block, "reaction");
    if (reaction) {
      const { smiles, arrow, species = [], molecules = [], unrepresented: missing } = reaction.value, drawn = new Map(molecules.map(one => [one.key, one.smiles]));
      const printed = role => reaction.links.filter(link => link.role === role).map(link => blocks.get(link.block_id)?.printed).filter(Boolean).join(" ");
      const side = name => species.filter(one => one.side === name).map(({ count, formula, molecules: own }) => ({ count, ...(formula ? { formula } : { smiles: drawn.get(own[0]) }) }));
      item.reaction = { ...(smiles ? { smiles } : {}), arrow, reactants: side("reactant"), products: side("product"),
        ...(printed("condition") ? { conditions: printed("condition") } : {}), ...(printed("energy") ? { energy_change: printed("energy") } : {}), completeness: reaction.completeness };
      if (missing?.length)
        unrepresented.push({ kind: "reaction", figure: block.asset.path, reasons: missing[0].reasons,
          note: "Some atoms, bonds or labels in this equation were not read; look at the picture or the original." });
    }
    // Electron diagrams: the electrons on each atom and in each bond, as drawn.
    const electrons = native(block, "electron_diagram");
    if (electrons) {
      const { style, atoms = [], bonds = [], unrepresented: missing } = electrons.value;
      const tally = list => Object.fromEntries((list ?? []).map(({ mark, count }) => [mark, count]));
      const label = (key, role) => electrons.links.filter(link => link.element_key === key && link.role === role).map(link => blocks.get(link.block_id)?.printed).filter(Boolean).join(" ");
      item.electron_diagram = { style, atoms: atoms.map(({ key, symbol, holds, particles, shells, lone, nucleus, brackets, charge }) => ({ key, ...(symbol ? { symbol } : {}), ...(holds ? { nucleus_holds: holds } : {}), ...(particles ? { nucleus_drawn: particles } : {}), ...(label(key, "label") ? { name: label(key, "label") } : {}),
        ...(shells ? { shells: shells.map(tally) } : { beside: (lone ?? []).map(({ mark, count, side }) => ({ side, [mark]: count })) }),
        ...(nucleus ? { nucleus: true } : {}), ...(brackets ? { brackets: true } : {}), ...(charge ? { charge } : {}),
        ...(electrons.links.some(link => link.element_key === key && link.role === "response") ? { charge_to_fill_in: true } : {}) })),
      shared: bonds.map(({ between, shared }) => ({ between, ...tally(shared) })), completeness: electrons.completeness };
      if (missing?.length)
        unrepresented.push({ kind: "electron_diagram", figure: block.asset.path, reasons: missing[0].reasons,
          note: "Some electrons, charges or names in this diagram were not read; look at the picture or the original." });
    }
    // Ray diagrams: the printed rays, right or wrong, and what each meets.
    const optics = native(block, "optics");
    if (optics) {
      const { unrepresented: missing, layout: _, ...value } = optics.value;
      const named = list => list.map(one => {
        const label = optics.links.filter(link => link.element_key === one.key && link.role !== "response").map(link => blocks.get(link.block_id)?.printed).filter(Boolean).join(" ").replace(/\s+/g, " ");
        return { ...one, ...(label ? { label } : {}), ...(optics.links.some(link => link.element_key === one.key && link.role === "response") ? { blank: true } : {}) };
      });
      item.ray_diagram = { ...Object.fromEntries(Object.entries(value).filter(([, list]) => Array.isArray(list) && list.length).map(([name, list]) => [name, named(list)])), completeness: optics.completeness };
      if (missing?.length)
        unrepresented.push({ kind: "ray_diagram", figure: block.asset.path, reasons: missing[0].reasons,
          note: "Some rays, surfaces, angles or labels in this ray diagram were not read; look at the picture or the original." });
    }
    // Field diagrams: magnets, charges and wires, the lines round them and compasses, right or wrong.
    const field = native(block, "field");
    if (field) {
      const { unrepresented: missing, layout: _, ...value } = field.value;
      const named = list => list.map(one => {
        const label = field.links.filter(link => link.element_key === one.key && link.role === "label").map(link => blocks.get(link.block_id)?.printed).filter(Boolean).join(" ").replace(/\s+/g, " ");
        return label ? { ...one, label } : one;
      });
      item.field_diagram = { ...Object.fromEntries(Object.entries(value).filter(([, list]) => Array.isArray(list) && list.length).map(([name, list]) => [name, named(list)])), completeness: field.completeness };
      if (missing?.length)
        unrepresented.push({ kind: "field_diagram", figure: block.asset.path, reasons: missing[0].reasons,
          note: "Some lines, objects or labels in this field diagram were not read; look at the picture or the original." });
    }
    // Wave diagrams: wavefronts, or waves as curves, and what is marked on them.
    const wave = native(block, "wave");
    if (wave) {
      const { unrepresented: missing, layout: _, ...value } = wave.value;
      const named = list => list.map(one => {
        const label = wave.links.filter(link => one.key && link.element_key === one.key).map(link => blocks.get(link.block_id)?.printed).filter(Boolean).join(" ").replace(/\s+/g, " ");
        return label ? { ...one, label } : one;
      });
      item.wave_diagram = { ...Object.fromEntries(Object.entries(value).filter(([, list]) => Array.isArray(list) && list.length).map(([name, list]) => [name, named(list)])), completeness: wave.completeness };
      if (missing?.length)
        unrepresented.push({ kind: "wave_diagram", figure: block.asset.path, reasons: missing[0].reasons,
          note: "Some lines, shapes or labels in this wave diagram were not read; look at the picture or the original." });
    }
    // Stem-and-leaf diagrams: the rows as printed, and the key.
    const stemLeaf = native(block, "stem_leaf");
    if (stemLeaf) {
      const { rows, key, empty, unrepresented: missing } = stemLeaf.value;
      item.stem_and_leaf = { rows: rows.map(({ stem, leaves }) => ({ stem, leaves })), ...(empty ? { empty } : {}), ...(key ? { key } : {}), completeness: stemLeaf.completeness };
      if (missing?.length)
        unrepresented.push({ kind: "stem_and_leaf", figure: block.asset.path, reasons: missing[0].reasons,
          note: "Some stems or labels in this stem-and-leaf diagram were not read; look at the picture or the original." });
    }
    // Chromatograms: the spots of each substance, with the names printed.
    const chromatogram = native(block, "chromatogram");
    if (chromatogram) {
      const { lanes, spots, scale, distances, unrepresented: missing } = chromatogram.value;
      const names = (key, role = "label") => chromatogram.links.filter(link => link.element_key === key && link.role === role).map(link => blocks.get(link.block_id)?.printed).filter(Boolean);
      const name = key => (names(key).length ? { name: names(key).join(" ") } : {});
      const place = key => ["baseline", "front"].includes(key) ? key : { spot: names(key)[0] ?? spots.findIndex(one => one.key === key) + 1 };
      item.chromatogram = {
        lanes: lanes.map(({ key }) => ({ ...name(key), spots: spots.filter(one => one.lane === key).map(one => ({ ...name(one.key), ...(one.rf != null ? { rf: one.rf } : {}), ...(one.at != null ? { at: one.at } : {}) })) })),
        ...Object.fromEntries(["baseline", "front"].filter(key => names(key).length).map(key => [key, names(key)])),
        ...(scale ? { scale: { from: scale.from, to: scale.to, step: scale.step, ...(names("scale", "axis_caption").length ? { title: names("scale", "axis_caption").join(" ") } : {}) } } : {}),
        ...(distances ? { distances: distances.map(({ key, from, to }) => ({ ...name(key), from: place(from), to: place(to) })) } : {}),
        completeness: chromatogram.completeness,
      };
      if (missing?.length)
        unrepresented.push({ kind: "chromatogram", figure: block.asset.path, reasons: missing[0].reasons,
          note: "Some lines, marks or labels in this chromatogram were not read; look at the picture or the original." });
    }
    // Boxes of text: the lines of each.
    const panel = native(block, "panel");
    if (panel) {
      // The links of a box stand in reading order; lines says how many are on each line.
      const linked = key => panel.links.filter(link => link.element_key === key).map(link => link.role === "response" ? "…" : blocks.get(link.block_id)?.printed ?? "");
      const said = ({ key, lines }) => { const all = linked(key); return lines.map(count => all.splice(0, count).join(" ")); };
      item.text_boxes = {
        boxes: panel.value.panels.map(({ shaded, ...one }) => ({ text: said(one), ...(shaded ? { shaded } : {}) })),
        completeness: panel.completeness,
      };
    }
    // Particles and counters: how many circles of each kind, and how they are joined.
    const particles = native(block, "particles");
    if (particles) {
      const { containers, kinds, groups, touching, lattice, unrepresented: missing } = particles.value;
      const name = key => particles.links.filter(link => link.element_key === key).map(link => blocks.get(link.block_id)?.printed).filter(Boolean).join(" ").replace(/\s+/g, " ");
      item.particle_diagram = {
        ...(containers ? { containers: containers.map(one => ({ ...one, ...(name(one.key) ? { label: name(one.key) } : {}) })) } : {}),
        kinds, ...(groups ? { groups: groups.map(({ key: _, ...group }) => group) } : {}), ...(touching ? { touching } : {}), ...(lattice ? { lattice } : {}), completeness: particles.completeness,
      };
      if (missing?.length)
        unrepresented.push({ kind: "particle_diagram", figure: block.asset.path, reasons: missing[0].reasons,
          note: "Some labels in this diagram were not read; look at the picture or the original." });
    }
    // Pie charts: sectors as drawn, with their names and printed sizes.
    const pie = native(block, "pie");
    if (pie) {
      const { sectors = [], unrepresented: missing } = pie.value;
      const words = (key, role) => pie.links.filter(link => link.element_key === key && link.role === role).map(link => blocks.get(link.block_id)?.printed).filter(Boolean).join(" ").replace(/\s+/g, " ");
      item.pie_chart = {
        ...(sectors.length ? { sectors: sectors.map(one => ({ ...one, ...(words(one.key, "label") ? { label: words(one.key, "label") } : {}), ...(words(one.key, "size") ? { printed_size: words(one.key, "size") } : {}) })) } : { empty: true }),
        ...(pie.value.start != null ? { start: pie.value.start } : {}),
        ...(pie.value.ticks ? { ticks: pie.value.ticks } : {}), completeness: pie.completeness,
      };
      if (missing?.length)
        unrepresented.push({ kind: "pie_chart", figure: block.asset.path, reasons: missing[0].reasons,
          note: "Some lines, shading or labels in this pie chart were not read; look at the picture or the original." });
    }
    // Force diagrams: arrows with their directions and printed sizes, and what they act on.
    const forces = native(block, "forces");
    if (forces) {
      const { unrepresented: missing, layout: _, not_to_scale, ...value } = forces.value;
      const named = list => list.map(one => {
        const label = forces.links.filter(link => link.element_key === one.key).map(link => blocks.get(link.block_id)?.printed).filter(Boolean).join(" ").replace(/\s+/g, " ");
        return label ? { ...one, label } : one;
      });
      item.force_diagram = { ...(not_to_scale ? { not_to_scale } : {}), ...Object.fromEntries(Object.entries(value).filter(([, list]) => Array.isArray(list)).map(([name, list]) => [name, named(list)])), completeness: forces.completeness };
      if (missing?.length)
        unrepresented.push({ kind: "force_diagram", figure: block.asset.path, reasons: missing[0].reasons,
          note: "Some arrows, angles or labels in this force diagram were not read; look at the picture or the original." });
    }
    // Geometry figures: named points, lines, angles and the sizes printed on them.
    const geometry = native(block, "geometry");
    if (geometry) {
      const { unrepresented: missing, layout: _, ...value } = geometry.value, called = new Map((value.points ?? []).map(({ key, name }) => [key, name ?? key]));
      // Where a point stands in the picture, in hundredths of its width, across and up from the bottom left.
      const [x0, , x1, y1] = _?.box ?? [], place = at => (at && x1 > x0 ? { near: [at[0] - x0, y1 - at[1]].map(v => Math.round(100 * v / (x1 - x0))) } : {});
      const said = list => list.map(one => {
        const size = geometry.links.filter(link => link.element_key === one.key && link.role === "size").map(link => blocks.get(link.block_id)?.printed).filter(Boolean).join(" ").replace(/\s+/g, " ");
        const names = Object.fromEntries(["points", "between", "corners", "through"].filter(name => one[name]).map(name => [name, one[name].map(key => called.get(key) ?? key)]));
        return { ...one, ...names, ...(one.at ? { at: called.get(one.at) ?? one.at } : {}), ...(one.centre ? { centre: called.get(one.centre) ?? one.centre } : {}), ...(one.apex ? { apex: called.get(one.apex) ?? one.apex } : {}), ...(size ? { size } : {}) };
      });
      item.geometry = { ...Object.fromEntries(Object.entries(value).filter(([name]) => name !== "v" && name !== "points").map(([name, own]) => [name, Array.isArray(own) ? said(own) : own])),
        points: (value.points ?? []).map(({ key, name, on_grid }) => ({ name: name ?? key, ...(on_grid ? { on_grid } : place(_?.points?.[key]?.at)) })), completeness: geometry.completeness };
      if (missing?.length)
        unrepresented.push({ kind: "geometry", figure: block.asset.path, reasons: missing[0].reasons,
          note: "Some lines, angles or labels in this figure were not read; look at the picture or the original." });
    }
    // Pedigrees: who is whose child, and what each symbol means by the key.
    const pedigree = native(block, "pedigree");
    if (pedigree) {
      const { individuals = [], unions = [], key = [], boxes = [], unrepresented: missing } = pedigree.value;
      const symbol = ({ shape, shaded, half }) => `${half ? "half-shaded" : shaded ? "shaded" : "open"} ${shape}`;
      const name = id => pedigree.links.filter(link => link.element_key === id && link.role === "label").map(link => blocks.get(link.block_id)?.printed).filter(Boolean).join(" ");
      item.pedigree = { individuals: individuals.map(({ key: id, generation, meaning, ...drawn }) => ({ key: id, ...(name(id) ? { label: name(id) } : {}), symbol: symbol(drawn), ...(meaning ? { meaning } : {}), generation,
          ...(pedigree.links.some(link => link.element_key === id && link.role === "response") ? { blank: true } : {}) })),
        couples: unions.map(({ parents, children }) => ({ parents, children })),
        ...(key.length ? { key: key.map(({ meaning, ...drawn }) => ({ symbol: symbol(drawn), meaning })) } : {}),
        ...(boxes.length ? { boxed: boxes.map(({ key: id, around }) => ({ around, ...(name(id) ? { label: name(id) } : {}) })) } : {}), completeness: pedigree.completeness };
      if (missing?.length)
        unrepresented.push({ kind: "pedigree", figure: block.asset.path, reasons: missing[0].reasons,
          note: "Some symbols, lines or labels in this family diagram were not read; look at the picture or the original." });
    }
    // A blank number line is an answer space on the figure itself.
    const response = native(block, "response");
    if (response) item.response = { form: response.value.form, ...(response.value.expects ? { expects: response.value.expects } : {}) };
    for (const component of block.components ?? []) {
      const owned = blocks.get(component.block_id);
      if (!owned || !["label", "caption"].includes(component.kind)) continue;
      const entry = textItem(owned, component.kind);
      delete entry.type;
      // Where the label's leader line touches the figure, in PDF points.
      const anchor = native(block, "labelled_figure")?.links
        .find(link => link.block_id === component.block_id)?.anchor;
      if (anchor) entry.anchor = anchor.map(value => Math.round(value * 10) / 10);
      (item[component.kind === "label" ? "labels" : "captions"] ??= []).push(entry);
    }
    if (block.regions?.length) item.evidence = evidence(block.regions);
    unrepresented.push(hasReading(item)
      ? { kind: "picture", figure: block.asset.path, note: "This figure has a structured reading; how it looks exactly is only in the picture or the original." }
      : { kind: "picture_only", figure: block.asset.path, note: "No structured reading of this figure yet; look at the picture or the original." });
    return item;
  }
  if (block.kind === "equation") return textItem(block, "equation");
  if (block.kind === "reference") return textItem(block, "reference");
  return textItem(block);
}

function contentOf(list, blocks, owned, unrepresented) {
  return list.filter(block => !owned.has(block.id) && !block.excluded_by_human).map(block => blockItem(block, blocks, unrepresented));
}

function partItem(part, blocks, owned, unrepresented) {
  const item = { path: part.path || "", label: part.label ?? null };
  if (part.marks != null) item.marks = part.marks;
  item.content = contentOf(part.blocks, blocks, owned, unrepresented);
  if (part.choices.length)
    item.choices = part.choices.map(choice => ({
      label: choice.label, content: contentOf(choice.blocks, blocks, owned, unrepresented),
    }));
  if (part.intent?.length)
    item.intent = part.intent.map(({ intent, basis, note, block_id }) => {
      const entry = { intent, basis, rule: /^cue:([^:]+):/.exec(note ?? "")?.[1] ?? null };
      const printed = blocks.get(block_id)?.printed;
      if (printed) entry.printed = printed;
      return entry;
    });
  if (part.parts.length) item.parts = part.parts.map(child => partItem(child, blocks, owned, unrepresented));
  return item;
}

// question: the explorer entry; detail: readQuestion's result for the shown
// revision; chosen: the interpretation shown; versions: all interpretations.
// papers: printed paper names, as the explorer shows them.
export function serialiseQuestion({ question, detail, chosen = null, versions = [], papers = [], hints = null }) {
  const blocks = new Map();
  const collect = parts => parts.forEach(part => {
    [...part.blocks, ...part.choices.flatMap(choice => choice.blocks)].forEach(block => blocks.set(block.id, block));
    collect(part.parts);
  });
  collect(detail.parts ?? []);
  // Labels and captions are written with the figure that owns them.
  const owned = new Set([...blocks.values()].flatMap(block => block.asset
    ? (block.components ?? []).filter(c => ["label", "caption"].includes(c.kind) && blocks.has(c.block_id)).map(c => c.block_id)
    : []));
  const unrepresented = [];
  const producer = chosen?.kind ?? "peep";
  const interpretation = { producer, revision: chosen?.revision ?? question.revision ?? null };
  if (chosen?.at) interpretation.saved_at = chosen.at;
  if (detail.run) {
    let configuration = {};
    try { configuration = JSON.parse(detail.run.configuration_json ?? "{}"); } catch { /* Legacy run. */ }
    let components = {};
    try { components = JSON.parse(detail.run.components_json ?? "{}"); } catch { /* Legacy run. */ }
    // A Human view shows corrections over a base revision: the run is the base's.
    interpretation[producer === "human" ? "base_run" : "run"] = { id: detail.run.id, engine: configuration.engine ?? "unknown",
      engine_revision: configuration.engine_revision ?? null,
      components: Object.fromEntries(Object.entries(components).map(([name, value]) => [name, value?.version ?? null])) };
  }
  if (producer === "human") {
    // A virtual reading: the base revision plus merged debugger corrections.
    Object.assign(interpretation, { kind: "hints", corrections: chosen.ids ?? [],
      run: { id: chosen.run?.id ?? null, producer_ref: chosen.run?.producer_ref ?? "peep-debugger", created: chosen.run?.created ?? null },
      base_revision: chosen.revision, stale: Boolean(chosen.stale), current_revision: chosen.head ?? chosen.revision });
  }
  const parts = (detail.parts ?? []).map(part => partItem(part, blocks, owned, unrepresented));
  const envelope = {
    peep_question: 1,
    conventions: {
      document: "schema/native-formats.md",
      printed: "printed is the paper's own text, never corrected; deliberate errors stay as printed",
      formats: Object.fromEntries(Object.entries(FORMATS).filter(([, f]) => f.status === "active")
        .map(([id, f]) => [id, { version: f.version, content: f.content }])),
      // How to read the formats this question uses (native/guides.js).
      guide: guideFor(parts),
    },
    interpretation,
    source: { papers, page: detail.page ?? null },
    question: question.label ?? null,
    section: question.section ?? null,
    parts,
  };
  if (producer === "human") {
    // A person's corrections are hints over the base revision, not a finished reading.
    const list = status => (hints ?? []).filter(hint => hint.status === status).map(({ ref, block, kind, value, note }) =>
      ({ ref, block, kind, value, note, by: "human" }));
    envelope.human_hints = { applied: list("applied"), shown: list("shown"), unplaced: list("unplaced") };
  }
  if (detail.answers?.length) envelope.mark_scheme = detail.answers;
  envelope.unrepresented = unrepresented;
  envelope.alternatives = versions.filter(version => version !== chosen)
    .map(({ kind, revision, at }) => ({ producer: kind, revision, saved_at: at ?? null }));
  return envelope;
}
