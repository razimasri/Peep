// Whether an older run is still good: every version step since it has a
// declared scope (scopes.js) that rules its paper out. The contract is in
// schema/extraction-versioning.md, "Update scopes". Reads only; stored
// versions are never rewritten.
import { SCOPES } from "./scopes.js";
import { rows } from "./records.js";

// The version steps between a run's components and the pipeline's snapshot:
// [[name, from, to]], 0 for one it lacks. null when they cannot be compared: a
// component the pipeline has no more, other dependencies, or a newer version.
export function versionSteps(stored, snapshot) {
  if (Object.keys(stored).some((name) => !snapshot[name])) return null;
  const steps = [];
  for (const [name, { version, inputs }] of Object.entries(snapshot)) {
    const old = stored[name];
    if (!old) { steps.push([name, 0, version]); continue; }
    if (!Number.isInteger(old.version) || old.version > version ||
        JSON.stringify(Object.keys(old.inputs ?? {}).sort()) !== JSON.stringify(Object.keys(inputs).sort()) ||
        Object.entries(old.inputs ?? {}).some(([input, value]) => value !== stored[input]?.version)) return null;
    if (old.version < version) steps.push([name, old.version, version]);
  }
  return steps;
}
export const stepsKey = (steps) => steps.map(([name, from, to]) => `${name} ${from}>${to}`).join(", ");

// Each version crossed: [[name, version]].
export const crossed = (steps) => steps.flatMap(([name, from, to]) =>
  Array.from({ length: to - from }, (_, i) => [name, from + 1 + i]));
export const scopeOf = (name, version) => SCOPES[name]?.[version];
const scoped = (scope) => Array.isArray(scope?.affects) && scope.affects.length > 0;
// Whether every step has a scope that could rule a paper out.
export const allScoped = (steps) => crossed(steps).every(([name, version]) => scoped(scopeOf(name, version)));

// Whether one of them asks which symbols a paper looked up.
export const asksGlyphs = (steps) => crossed(steps).some(([name, version]) => scopeOf(name, version)?.affects?.some?.((alternative) => "glyph" in alternative));

const some = (known, listed) => known?.length ? known.some((value) => listed.includes(value)) : undefined;
// Each condition as true, false or undefined (not known). A condition missing
// here is not known, so it never rules a paper out.
const CONDITIONS = {
  role: (facts, listed) => some(facts.role && [facts.role], listed),
  route: (facts, listed) => some(facts.route && [facts.route], listed),
  board: (facts, listed) => some(facts.board, listed),
  syllabus: (facts, listed) => some(facts.syllabus, listed),
  component: (facts, listed) => some(facts.component, listed),
  series: (facts, listed) => some(facts.series, listed),
  year: (facts, [first, last]) => facts.year?.length ? facts.year.some((year) => year >= first && year <= last) : undefined,
  format: (facts, listed) => facts.formats && listed.some((name) => facts.formats[name] > 0),
  tried: (facts, listed) => facts.tried && listed.some((name) => facts.tried[name] > 0),
  figures: (facts) => facts.figures == null ? undefined : facts.figures > 0,
  tables: (facts) => facts.tables == null ? undefined : facts.tables > 0,
  diagnostic: (facts, listed) => facts.diagnostics && facts.diagnostics.some((reason) => listed.includes(reason)),
  glyph: (facts, listed) => facts.glyphs && facts.glyphs.some((key) => listed.includes(key)),
  // A mark scheme's layout, as its reader named it.
  variant: (facts, listed) => some(facts.variant && [facts.variant], listed),
  font: (facts, listed) => facts.fonts && facts.fonts.some((name) => listed.some((start) => name.startsWith(start))),
};
// Read from the stored questions, so only when a paper hangs on them.
const CONTENT = new Set(["format", "figures", "tables", "diagnostic"]);

// Whether one version leaves a paper with these facts alone.
export function rulesOut(scope, facts) {
  return scoped(scope) && scope.affects.every((alternative) => Object.entries(alternative)
    .some(([name, value]) => CONDITIONS[name]?.(facts, value) === false));
}
export const unaffected = (steps, facts) => crossed(steps).every(([name, version]) => rulesOut(scopeOf(name, version), facts));
// Whether the content facts, not read yet, could still rule the paper out.
const undecided = (steps, facts) => crossed(steps).every(([name, version]) => {
  const scope = scopeOf(name, version);
  return rulesOut(scope, facts) || scoped(scope) && scope.affects.every((alternative) => Object.entries(alternative)
    .some(([name, value]) => CONDITIONS[name]?.(facts, value) === false || CONTENT.has(name) && CONDITIONS[name](facts, value) === undefined));
});

const distinct = (list) => [...new Set(list)];
// The identities of documents, by ID: one query for all, or for those given.
export function identityFacts(db, ids) {
  const found = new Map();
  for (const row of rows(db, `SELECT document_id AS id,awarding_body,syllabus_code,exam_year,series_code,component FROM document_identity
      ${ids ? "WHERE document_id IN (SELECT value FROM json_each(?))" : ""}`, ids ? [JSON.stringify(ids)] : [])) {
    if (!found.has(row.id)) found.set(row.id, []);
    found.get(row.id).push(row);
  }
  for (const [id, list] of found) found.set(id, {
    board: distinct(list.map((row) => row.awarding_body)), syllabus: distinct(list.map((row) => row.syllabus_code)),
    year: distinct(list.map((row) => row.exam_year)), series: distinct(list.map((row) => row.series_code)),
    component: distinct(list.map((row) => row.component)).filter(Boolean),
  });
  return found;
}

// What a run's own configuration says of its paper.
export function runFacts(role, config, stored = {}) {
  const { figures, tables, formats, tried, fonts } = config.facts ?? {};
  return { role, route: config.resolved_path, figures, tables, formats, tried, fonts, ...(config.variant && { variant: config.variant }),
    // Lookups are complete only from glyphs 44.
    // null: they are there, and only the run itself has them (work.js).
    ...(stored.glyphs?.version >= 44 && config.glyph_inputs !== null && { glyphs: Object.keys(config.glyph_inputs ?? {}) }) };
}

// Facts older runs did not record, from the questions they stored, by run ID.
function contentFacts(db, runs) {
  const found = new Map(), list = JSON.stringify(runs);
  const blocks = `json_each(?) w CROSS JOIN question_revision r ON r.extraction_run_id=w.value
    CROSS JOIN question_part p ON p.revision_id=r.id CROSS JOIN content_block b ON b.part_id=p.id`;
  for (const { run, figures, tables } of rows(db, `SELECT w.value AS run,sum(b.kind IN ('figure','graph','matching')) AS figures,
      sum(b.kind='table') AS tables FROM ${blocks} GROUP BY w.value`, [list])) found.set(run, { figures, tables, formats: {} });
  for (const { run, format, count } of rows(db, `SELECT w.value AS run,o.format,count(*) AS count FROM ${blocks}
      CROSS JOIN native_object o ON o.block_id=b.id GROUP BY w.value,o.format`, [list])) found.get(run).formats[format] = count;
  for (const { id, reasons } of rows(db, `SELECT id,(SELECT json_group_array(json_extract(value,'$.reason')) FROM json_each(diagnostics_json)) AS reasons
      FROM extraction_run WHERE id IN (SELECT value FROM json_each(?))`, [list]))
    if (found.has(id)) found.get(id).diagnostics = JSON.parse(reasons);
  return found;
}

// items: [{ run_id, steps, facts }]. Returns the run IDs that are unaffected.
// Content is read in batches, and only for papers it can decide.
export function unaffectedRuns(db, items) {
  const kept = new Set(), waiting = [];
  for (const item of items) {
    if (unaffected(item.steps, item.facts)) kept.add(item.run_id);
    else if (undecided(item.steps, item.facts)) waiting.push(item);
  }
  for (let start = 0; start < waiting.length; start += 200) {
    const batch = waiting.slice(start, start + 200), stored = contentFacts(db, batch.map((item) => item.run_id));
    for (const { run_id, steps, facts } of batch) {
      const known = Object.fromEntries(Object.entries(facts).filter(([, value]) => value !== undefined));
      if (stored.has(run_id) && unaffected(steps, { ...stored.get(run_id), ...known })) kept.add(run_id);
    }
  }
  return kept;
}
