// JavaScript behavior revisions; declare what each new one can affect in
// scopes.js. These describe executable JS stages; they
// never claim that an unported Python component ran or that outputs have parity.
// Component change history: versions-notes.md.
export const components = Object.freeze({
  metadata: { version: 22, dependencies: [] },
  media_probe: { version: 1, dependencies: [] },
  threshold_layout: { version: 2, dependencies: [] },
  report_layout: { version: 3, dependencies: [] },
  ib_report_layout: { version: 1, dependencies: [] },
  classification: { version: 1, dependencies: ["metadata"] },
  glyphs: { version: 50, dependencies: [] },
  page_text: { version: 51, dependencies: ["glyphs"] },
  mcq_layout: { version: 58, dependencies: ["page_text", "classification"] },
  written_layout: { version: 113, dependencies: ["page_text", "classification"] },
  mcq_notation: { version: 57, dependencies: ["mcq_layout", "glyphs"] },
  written_notation: { version: 88, dependencies: ["written_layout", "glyphs"] },
  mcq_typography: { version: 2, dependencies: ["mcq_notation"] },
  written_typography: { version: 2, dependencies: ["written_notation"] },
  figure_capture: { version: 6, dependencies: [] },
  mcq_artwork: { version: 4, dependencies: ["mcq_layout", "figure_capture"] },
  ib_mcq_layout: { version: 6, dependencies: ["page_text", "mcq_layout"] },
  ib_scheme_layout: { version: 2, dependencies: ["page_text"] },
  ib_markscheme_layout: { version: 10, dependencies: ["page_text", "scheme_notation"] },
  ib_maths_markscheme_layout: { version: 8, dependencies: ["page_text", "scheme_notation"] },
  ib_text_markscheme_layout: { version: 10, dependencies: ["page_text", "ib_maths_markscheme_layout"] },
  ib_written_layout: { version: 39, dependencies: ["page_text", "written_layout"] },
  examiner_report_layout: { version: 1, dependencies: ["page_text"] },
  mcq_chart: { version: 74, dependencies: ["mcq_layout"] },
  scheme_layout: { version: 17, dependencies: ["page_text"] },
  scheme_notation: { version: 22, dependencies: ["scheme_layout", "written_notation"] },
  intent_cues: { version: 1, dependencies: ["written_notation"] },
  written_chart: { version: 52, dependencies: ["written_artwork"] },
  chart_series: { version: 59, dependencies: ["written_chart"] },
  flow_graph: { version: 6, dependencies: ["written_artwork"] },
  circuit_reading: { version: 6, dependencies: ["figure_capture"] },
  logic_reading: { version: 3, dependencies: ["figure_capture"] },
  venn_reading: { version: 5, dependencies: ["figure_capture"] },
  tree_reading: { version: 3, dependencies: ["figure_capture"] },
  molecule_reading: { version: 6, dependencies: ["figure_capture"] },
  electron_reading: { version: 5, dependencies: ["figure_capture"] },
  pedigree_reading: { version: 5, dependencies: ["figure_capture"] },
  optics_reading: { version: 12, dependencies: ["figure_capture"] },
  geometry_reading: { version: 11, dependencies: ["figure_capture"] },
  forces_reading: { version: 3, dependencies: ["figure_capture"] },
  field_reading: { version: 5, dependencies: ["figure_capture"] },
  wave_reading: { version: 6, dependencies: ["figure_capture"] },
  pie_reading: { version: 5, dependencies: ["figure_capture"] },
  chromatogram_reading: { version: 3, dependencies: ["figure_capture"] },
  panel_reading: { version: 3, dependencies: ["figure_capture"] },
  particles_reading: { version: 4, dependencies: ["figure_capture"] },
  stem_leaf_reading: { version: 3, dependencies: ["figure_capture"] },
  pyramid_reading: { version: 1, dependencies: ["figure_capture"] },
  written_artwork: {
    version: 22,
    dependencies: ["written_notation", "figure_capture"],
  },
});
// Native-format validators (webui/native/validators.js). Host code, outside the
// component graph: a bump never invalidates extraction.
export const validators = Object.freeze({
  mhchem: { version: 1 },
  quantity: { version: 1 },
});
// Checks made on a finished extraction, outside the extraction graph: no
// semantic component depends on one, versions() does not list them, and adding
// or bumping one never invalidates or re-runs extraction. A check's result
// records its own snapshot (componentSnapshot of its pipeline) beside the run
// it read.
// maths_second_opinion (second-opinion.js, formula-regions.js, latex-compare.js,
// formula-reader.js): each printed formula that holds notation of three or more
// tokens, an unread symbol (U+FFFD) or formula pieces left as tiny blocks, read
// again whole from the page picture and compared with everything extracted from
// that place. A formula in pieces names every stretch it covers, for showing
// the second reading in the question (../second-reading.js).
export const checks = Object.freeze({
  maths_second_opinion: { version: 5, dependencies: ["mcq_notation", "written_notation"] },
});
const registry = { ...components, ...checks };
const pipelines = {
  second_opinion: ["maths_second_opinion"],
  mcq: ["mcq_notation", "mcq_artwork", "mcq_typography", "mcq_chart", "circuit_reading", "logic_reading", "venn_reading", "tree_reading", "molecule_reading", "electron_reading", "pedigree_reading", "optics_reading", "geometry_reading", "forces_reading", "field_reading", "wave_reading", "pie_reading", "panel_reading", "chromatogram_reading", "particles_reading", "stem_leaf_reading", "pyramid_reading"],
  written: ["written_artwork", "written_typography", "intent_cues", "written_chart", "chart_series", "flow_graph", "circuit_reading", "logic_reading", "venn_reading", "tree_reading", "molecule_reading", "electron_reading", "pedigree_reading", "optics_reading", "geometry_reading", "forces_reading", "field_reading", "wave_reading", "pie_reading", "panel_reading", "chromatogram_reading", "particles_reading", "stem_leaf_reading", "pyramid_reading"],
  // Capture only: not yet published, so verifiedPipeline still rejects it.
  scheme: ["scheme_layout", "scheme_notation"],
  // IB runs are published but not maintained yet (maintenance skips them).
  ib_mcq: ["ib_mcq_layout", "mcq_notation", "mcq_artwork", "mcq_typography", "mcq_chart", "circuit_reading", "logic_reading", "venn_reading", "tree_reading", "molecule_reading", "electron_reading", "pedigree_reading", "optics_reading", "geometry_reading", "forces_reading", "field_reading", "wave_reading", "pie_reading", "panel_reading", "chromatogram_reading", "particles_reading", "stem_leaf_reading", "pyramid_reading"],
  ib_scheme: ["ib_scheme_layout"],
  ib_markscheme: ["ib_markscheme_layout"],
  ib_maths_markscheme: ["ib_maths_markscheme_layout"],
  ib_text_markscheme: ["ib_maths_markscheme_layout", "ib_text_markscheme_layout"],
  // No IB wording cues yet, so intent_cues is not part of it.
  ib_written: ["ib_written_layout", "written_artwork", "written_typography", "written_chart", "chart_series", "circuit_reading", "logic_reading", "venn_reading", "tree_reading", "molecule_reading", "electron_reading", "pedigree_reading", "optics_reading", "geometry_reading", "forces_reading", "field_reading", "wave_reading", "pie_reading", "panel_reading", "chromatogram_reading", "particles_reading", "stem_leaf_reading", "pyramid_reading"],
  // Capture only: examiner reports are read, not stored.
  report: ["examiner_report_layout"],
};
export function componentSnapshot(pipeline) {
  if (!pipelines[pipeline])
    throw new Error("Unsupported JS extraction pipeline: " + pipeline);
  const snapshot = {},
    visiting = new Set();
  function visit(name) {
    if (visiting.has(name))
      throw new Error("Cyclic component dependency: " + name);
    if (snapshot[name]) return;
    const component = registry[name];
    if (
      !component ||
      !Number.isSafeInteger(component.version) ||
      component.version < 1
    )
      throw new Error("Invalid extraction component: " + name);
    visiting.add(name);
    for (const dependency of component.dependencies) visit(dependency);
    visiting.delete(name);
    snapshot[name] = {
      version: component.version,
      inputs: Object.fromEntries(
        component.dependencies.map((dependency) => [
          dependency,
          registry[dependency].version,
        ]),
      ),
    };
  }
  for (const name of pipelines[pipeline]) visit(name);
  return snapshot;
}
// Published routes and the registered pipeline each runs.
const routePipelines = { "cambridge/mcq": "mcq", "cambridge/written": "written", "ib/mcq": "ib_mcq", "ib/written": "ib_written" };
// The pipeline of a run by the current engine and evidence provider, whatever
// its component versions.
export function runPipeline(run, provider) {
  const config = JSON.parse(run.configuration_json);
  const pipeline = Object.hasOwn(routePipelines, config.resolved_path) ? routePipelines[config.resolved_path] : null;
  const current = versions();
  return pipeline && config.engine === current.engine && config.engine_revision === current.engine_revision &&
    config.evidence_provider === provider && run.importer_name === "whiskers-js-" + pipeline ? pipeline : null;
}
export function verifiedPipeline(run, provider) {
  const pipeline = runPipeline(run, provider);
  return pipeline && run.components_json === JSON.stringify(componentSnapshot(pipeline)) ? pipeline : null;
}

// A file that could not be imported is tried again when a component that reads
// its kind has another version, not at every version (roadmap/growth.md, Part E):
// a question paper by the papers' pipelines, a mark scheme by the schemes', any
// other kind by how covers are read. stamp: versions().components as JSON, from
// when it failed. A stamp that cannot be read does not stand.
const KIND_PIPELINES = { question_paper: ["mcq", "written", "ib_mcq", "ib_written"],
  mark_scheme: ["scheme", "ib_scheme", "ib_markscheme", "ib_maths_markscheme", "ib_text_markscheme"] };
export function failureStands(stamp, kind) {
  let old;
  try { old = JSON.parse(stamp); } catch { return false; }
  if (!old || typeof old !== "object") return false;
  const names = new Set(["metadata"]);
  for (const pipeline of KIND_PIPELINES[kind] ?? []) for (const name of Object.keys(componentSnapshot(pipeline))) names.add(name);
  return [...names].every((name) => old[name] === components[name]?.version);
}

export function versions() {
  return {
    api_version: 1,
    engine: "whiskers-js",
    engine_revision: 1,
    components: Object.fromEntries(
      Object.entries(components).map(([name, value]) => [name, value.version]),
    ),
    dependencies: {
      "PDF.js": "6.5.438",
      "MuPDF.js": "1.28.6",
      "SQLite WASM": "3.55.0",
    },
  };
}
