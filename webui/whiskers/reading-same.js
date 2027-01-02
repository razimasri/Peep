// A reading by newer versions that gave the same output as the stored run is
// not saved again: reading_same notes it beside the run, whose own versions
// stay as they were (roadmap/growth.md, Part E; schema/extraction-versioning.md,
// "The same output"). Whoever judges whether a document is due reads its latest
// run through here.
import { rows } from "./records.js";

export const hasSame = (db) => rows(db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='reading_same'").length > 0;
// For a query whose extraction_run is named `run`: the join and the two columns.
export const sameJoin = (db, run) => hasSame(db)
  ? { join: ` LEFT JOIN reading_same same ON same.run_id=${run}.id`, columns: "same.components_json AS same_components,same.configuration_json AS same_configuration" }
  : { join: "", columns: "NULL AS same_components,NULL AS same_configuration" };
// The run as its newest same reading stands: that reading's versions, provider,
// symbols looked up, facts and change; everything else is the run's own.
export function asRead(components, configuration, sameComponents, sameConfiguration) {
  if (sameComponents == null) return { components, configuration };
  const { glyph_inputs, facts, change, ...own } = JSON.parse(configuration || "{}");
  return { components: sameComponents, configuration: JSON.stringify({ ...own, ...JSON.parse(sameConfiguration || "{}") }) };
}
// The stored code of a run's output, or undefined.
export const fingerprintOf = (db, run) => hasSame(db) ? rows(db, "SELECT fingerprint FROM reading_same WHERE run_id=?", [run])[0]?.fingerprint : undefined;
export function keepFingerprint(db, run, fingerprint) {
  if (hasSame(db)) db.run("INSERT OR REPLACE INTO reading_same (run_id,fingerprint) VALUES (?,?)", [run, fingerprint]);
}
// What is noted of a new reading, { components_json, configuration_json } as extracted.
// change: what-a-re-read-changed with no parts (change-metrics.js).
export function sameNote(reading, change) {
  const { engine, engine_revision, evidence_provider, glyph_inputs, facts } = JSON.parse(reading.configuration_json);
  return { components_json: reading.components_json, configuration_json: JSON.stringify({ engine, engine_revision, evidence_provider,
    ...(glyph_inputs && { glyph_inputs }), ...(facts && { facts }), change }) };
}
export function noteSame(db, run, fingerprint, { components_json, configuration_json }) {
  db.run(`INSERT OR REPLACE INTO reading_same (run_id,fingerprint,components_json,configuration_json,checked_at) VALUES (?,?,?,?,?)`,
    [run, fingerprint, components_json, configuration_json, new Date().toISOString()]);
}
