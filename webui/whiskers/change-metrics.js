// What re-reads changed: compared when one is saved, summed up when the next
// updates are planned (schema/extraction-versioning.md, "What a re-read
// changed"). Rates order updates and feed estimates; they never skip a paper.
import { rows } from "./records.js";
import { readQuestion } from "../question-rows.js";
import { stepsKey } from "./run-state.js";
import { asRead, sameJoin } from "./reading-same.js";

export const LEAST_PAPERS = 20;
const LIKELY = 0.5, UNLIKELY = 0.05;

// The parts of one question's reading, each as text to compare.
function questionParts(db, { revision, key }) {
  const found = {}, add = (name, value) => { (found[name] ??= []).push(value); };
  const order = new Map(), listed = [];
  const walk = (parts) => { for (const part of parts) { listed.push(part); walk(part.parts); } };
  const { parts } = readQuestion(db, revision);
  walk(parts);
  const blocksOf = (part) => [...part.blocks, ...part.choices.flatMap((choice) => choice.blocks)];
  for (const part of listed) for (const block of blocksOf(part)) order.set(block.id, order.size);
  for (const part of listed) {
    add("structure", [part.path, part.label, part.marks, part.choices.map((choice) => choice.label), part.intent?.map(({ block_id, ...hint }) => hint)]);
    for (const block of blocksOf(part)) {
      add("text", [block.kind, block.printed]);
      add("notation", [block.math_spans, block.runs.map((run) => run.symbols)]);
      add("typography", [block.typography, block.source_spans]);
      if (block.table || block.kind === "table") add("tables", block.table);
      add("pictures", [block.asset?.path, block.components?.map(({ kind, asset }) => [kind, asset?.path])]);
      add("positions", [block.regions?.map(({ page, box }) => [page, box]), block.components?.map(({ region }) => [region.page, region.box]), block.response_shape]);
      for (const { format, version, value, completeness, links } of block.native ?? [])
        add(format, [order.get(block.id), version, value, completeness, links.map((link) => ({ ...link, block_id: order.get(link.block_id) ?? null }))]);
    }
  }
  return Object.entries(found).map(([name, value]) => [name, key + JSON.stringify(value)]);
}
function readingParts(db, questions) {
  const all = {};
  for (const question of questions) for (const [name, value] of questionParts(db, question)) (all[name] ??= []).push(value);
  return Object.fromEntries(Object.entries(all).map(([name, list]) => [name, list.sort().join("\n")]));
}
const differing = (before, after) => [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((name) => before[name] !== after[name]).sort();

const revisionsOf = (db, ids) => rows(db, `SELECT r.id AS revision,q.source_key AS key,r.extraction_run_id AS run FROM question_revision r
  JOIN question q ON q.id=r.question_id WHERE r.id IN (SELECT value FROM json_each(?)) ORDER BY q.source_key`, [JSON.stringify(ids)]);

function changeFrom(db, run, components, parts, outside) {
  // The versions it was last read by with the same output, not only its own.
  const same = sameJoin(db, "er"), [own] = rows(db, `SELECT er.components_json,er.configuration_json,${same.columns} FROM extraction_run er${same.join} WHERE er.id=?`, [run]);
  const read = own && asRead(own.components_json, own.configuration_json, own.same_components, own.same_configuration);
  const old = read && { components_json: read.components, configuration_json: read.configuration };
  const stored = JSON.parse(old?.components_json || "{}"), whiskers = JSON.parse(old?.configuration_json || "{}").engine === "whiskers-js";
  return { run, from: whiskers ? Object.fromEntries(Object.entries(components).filter(([name, { version }]) => stored[name]?.version !== version)
    .map(([name]) => [name, stored[name]?.version ?? 0])) : null, parts, ...(outside && { outside: true }) };
}

// How a new question-paper run differs from the revisions it replaces, written
// to the run. Call after both are stored and before pruning.
export function questionChange(db, runId, replaced, outside) {
  const before = revisionsOf(db, replaced.filter((id) => id != null));
  if (!before.length) return null;
  const after = revisionsOf(db, rows(db, "SELECT id FROM question_revision WHERE extraction_run_id=?", [runId]).map(({ id }) => id));
  const components = JSON.parse(rows(db, "SELECT components_json AS c FROM extraction_run WHERE id=?", [runId])[0].c);
  return changeFrom(db, Math.max(...before.map(({ run }) => run)), components,
    differing(readingParts(db, before), readingParts(db, after)), outside);
}
// The change of a reading whose output is the stored run's: no parts.
export const sameChange = (db, run, components, outside) => changeFrom(db, run, components, [], outside);
export function recordQuestionChange(db, runId, replaced, outside, change = questionChange(db, runId, replaced, outside)) {
  if (!change) return;
  db.run("UPDATE extraction_run SET configuration_json=json_set(configuration_json,'$.change',json(?)) WHERE id=?", [JSON.stringify(change), runId]);
}

// The same for a mark scheme, whose earlier reading is deleted by the save:
// schemeReading is taken before it and given with the new run.
export function schemeReading(db, runId) {
  const [scheme] = rows(db, "SELECT id,general_guidance,structure_json FROM mark_scheme WHERE extraction_run_id=?", [runId]);
  const entries = scheme ? rows(db, "SELECT printed_label,maximum_marks,answer_text,guidance_text,rules_json FROM mark_entry WHERE scheme_id=? ORDER BY position", [scheme.id]) : [];
  // The stored structure repeats the component versions: provenance, not output.
  const { components, ...structure } = JSON.parse(scheme?.structure_json || "{}");
  return { structure: JSON.stringify([structure, entries.map((e) => [e.printed_label, e.maximum_marks])]),
    text: JSON.stringify([scheme?.general_guidance, entries.map((e) => [e.answer_text, e.guidance_text])]),
    notation: JSON.stringify(entries.map((e) => e.rules_json)) };
}
export const schemeChange = (db, prior, components, outside) => ({ reading: schemeReading(db, prior), ...changeFrom(db, prior, components, [], outside) });
export function recordSchemeChange(db, runId, { reading, ...change }) {
  change.parts = differing(reading, schemeReading(db, runId));
  db.run("UPDATE extraction_run SET configuration_json=json_set(configuration_json,'$.change',json(?)) WHERE id=?", [JSON.stringify(change), runId]);
  return change;
}

// The groups a paper belongs to, narrowest first. A paper of several syllabuses
// counts under the first.
const band = (years) => years?.length ? Math.floor(Math.max(...years) / 5) * 5 : null;
export function changeGroup({ role, route, board, syllabus, component, year }) {
  return { role, route, board: board?.[0], syllabus: syllabus?.[0], component: component?.[0], band: band(year) };
}
const LEVELS = [["role", "route", "board", "syllabus", "component", "band"], ["role", "route", "board", "syllabus", "component"],
  ["role", "route", "board", "syllabus"], ["role", "route"]];
const groupKey = (steps, level, group) => steps + "|" + level.map((name) => name + "=" + (group[name] ?? "")).join("|");

// What one re-read counts under, or none. Counts are kept per update (the same
// version steps), so a rate from one change says nothing about another.
export function changeKeys({ group, change, components }) {
  if (!change?.from || !Object.keys(change.from).length) return [];
  const steps = stepsKey(Object.keys(components).filter((name) => name in change.from).map((name) => [name, change.from[name], components[name].version]));
  return LEVELS.map((level) => groupKey(steps, level, group));
}
// done: [{ group, change, components }], the last re-read of each paper.
export function changeMetrics(done) {
  const counts = new Map();
  for (const item of done) {
    const { change } = item;
    for (const key of changeKeys(item)) {
      const entry = counts.get(key) ?? counts.set(key, { papers: 0, changed: 0, parts: {} }).get(key);
      entry.papers++;
      if (change.parts.length) entry.changed++;
      for (const part of change.parts) entry.parts[part] = (entry.parts[part] ?? 0) + 1;
    }
  }
  return counts;
}
// The narrowest group with enough papers behind it, or null: unknown.
// metrics: changeMetrics, or anything whose get(key) gives { papers, changed }.
export function changeRate(metrics, steps, group) {
  if (steps) for (const level of LEVELS) {
    const entry = metrics.get(groupKey(steps, level, group));
    if (entry?.papers >= LEAST_PAPERS) return { rate: entry.changed / entry.papers, papers: entry.papers };
  }
  return null;
}
// 0: usually changes; 1: unknown or between; 2: rarely changes.
export const changeTier = (found) => !found ? 1 : found.rate >= LIKELY ? 0 : found.rate < UNLIKELY ? 2 : 1;

// Counts by one dimension for people to read: every re-read, whatever it crossed.
export function changeSummary(done, dimension) {
  const found = new Map();
  for (const { group, change } of done) {
    if (!change) continue;
    const name = String(group[dimension] ?? "unknown"), entry = found.get(name) ?? found.set(name, { papers: 0, changed: 0, parts: {} }).get(name);
    entry.papers++;
    if (change.parts.length) entry.changed++;
    for (const part of change.parts) entry.parts[part] = (entry.parts[part] ?? 0) + 1;
  }
  return [...found].map(([name, entry]) => ({ name, ...entry, rate: entry.papers >= LEAST_PAPERS ? entry.changed / entry.papers : null }))
    .sort((a, b) => b.papers - a.papers);
}
