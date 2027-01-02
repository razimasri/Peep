// What waits to be read again, kept in the library (document_work) so that a plan
// costs what it names and not what the library holds (roadmap/growth.md, Part A).
// A save rewrites the rows of its own documents. New versions, changed glyph
// readings and changed rates go through the table in slices, each part of a save.
// maintenance.js assess judges every row; here is only what is kept of it.
//
// state, in library_listing's 'state' row: { key: what the rows were judged by,
// next: the document the slices go on after, null when all are judged, fill:
// these slices read the runs themselves, not the rows, order: the same for the
// places of those waiting, after rates changed (crossed), check: for the maths
// second readings, stale: documents a writer of other versions changed, turn:
// how many times what is listed here changed other than by its own document }.
// Without a state nothing is known, and the next background save begins at the start.
import { ACTIVATION_REVISION, assess, attemptOf, candidateOf, changedGlyphInputs, glyphAssignments, hasTable, heldKey, inTurn, isHeld, jobsOf, mix,
  opinionSignature, provider, SAMPLE_SIZE, sampleStart, SCHEME_ACTIVATION_REVISION, signatureOf, storedOpinions, TWICE } from "./maintenance.js";
import { changeKeys, changeRate, changeTier, LEAST_PAPERS } from "./change-metrics.js";
import outlines from "./glyph-outlines.js";
import { asRead, sameJoin } from "./reading-same.js";
import { rows } from "./records.js";
import { SCOPES } from "./scopes.js";
import { SECOND_OPINION_MODEL } from "./second-opinion.js";
import { checks, versions } from "./versions.js";
import { standingOf } from "../document-places.js";
import { piecesComplete, readChanges } from "../listing-pieces.js";

// Increment when a row would be judged or kept differently by the same versions.
const WORK_VERSION = 1;
const SLICE = 500, CHECKED = 25, MOST_STALE = 2000;
const list = (values) => JSON.stringify([...values]);
const hash = (text) => mix(text).toString(36) + mix(text + "\n").toString(36);
const engine = versions();
const VERSIONS = hash(JSON.stringify([WORK_VERSION, ACTIVATION_REVISION, SCHEME_ACTIVATION_REVISION, engine.engine, engine.engine_revision,
  engine.components, provider(), SCOPES, checks, SECOND_OPINION_MODEL]));
const SHIPPED = JSON.stringify([WORK_VERSION, outlines]);
// The check of maths a stored second reading has to be from.
const CHECK = mix(JSON.stringify([checks.maths_second_opinion, SECOND_OPINION_MODEL]));
const keyNow = (db) => ({ versions: VERSIONS, glyphs: hash(SHIPPED + JSON.stringify(glyphAssignments(db))) });
const sameKey = (a, b) => a?.versions === b.versions && a.glyphs === b.glyphs;
const DUE = 1, AGAIN = 2;

export const hasWork = (db) => hasTable(db, "document_work");
// Whether every row is judged by these versions.
// How far slices that go on after this ID of a table are, from 0 to 1; null when they are done.
export const share = (db, table, next) => next == null ? null : Math.min(1, next / Math.max(1, rows(db, `SELECT max(id) AS last FROM ${table}`)[0].last ?? 0));
export const judgedAll = (db, state) => sameKey(state.key, keyNow(db)) && state.next === null;

// --- Rows ---
// What the runs of one set of versions have in common, and what a row keeps of
// its own run: together all that assess asks of it but the symbols it looked up.
const OPTIONS = ["router_path", "edition", "component"];
const groupOf = ({ kind, runs }) => {
  const run = runs?.at(-1), config = run?.configuration ?? {};
  return JSON.stringify([kind, run?.importer ?? null, run?.state ?? null, run?.components ?? null, config.engine ?? null, config.engine_revision ?? null,
    config.evidence_provider ?? null, config.resolved_path ?? null, config.manual_revert != null ? 1 : 0]);
};
function sourceOf({ document_id: id, run_id, key_json }, facts) {
  const [kind, importer, state, components, engine, engine_revision, evidence_provider, resolved_path, reverted] = JSON.parse(key_json);
  return { id, kind, media_type: "application/pdf", ...(run_id != null && { runs: [{ id: run_id, importer, state, components,
    configuration: { ...(engine && { engine }), engine_revision, evidence_provider, ...(resolved_path && { resolved_path }), ...(reverted && { manual_revert: true }),
      ...facts.options, ...(facts.facts && { facts: facts.facts }), ...(facts.variant && { variant: facts.variant }), ...(facts.change && { change: facts.change }), ...(facts.glyphs && { glyph_inputs: null }) } }] }) };
}
// Documents as the stored list gives them, from their latest runs.
function readRuns(db, ids) {
  const same = sameJoin(db, "r");
  return rows(db, `SELECT d.id,d.kind,d.original_filename AS name,f.sha256,f.relative_path AS path,f.byte_count AS size,f.media_type,
      r.id AS run,r.importer_name AS importer,r.state,r.components_json AS components,r.configuration_json AS configuration,${same.columns}
    FROM json_each(?) w CROSS JOIN document d ON d.id=w.value JOIN local_file f ON f.id=d.file_id
    LEFT JOIN extraction_run r ON r.id=(SELECT max(id) FROM extraction_run WHERE document_id=d.id)${same.join}`, [list(ids)])
    .map(({ run, importer, state, components, configuration, same_components, same_configuration, ...doc }) => {
      const read = asRead(components, configuration, same_components, same_configuration);
      return { ...doc, ...(run != null && { runs: [{ id: run, importer, state,
        components: JSON.parse(read.components || "{}"), configuration: JSON.parse(read.configuration || "{}") }] }) };
    });
}
const planned = ({ kind, media_type }) => (kind === "question_paper" || kind === "mark_scheme") && media_type === "application/pdf";
const folderOf = (path) => path.split("/").slice(0, -1).join("/");
const ROWS = `SELECT w.document_id,w.run_id,w.group_id,w.exam,w.rank,w.second,w.sample,w.held,w.facts_json,g.key_json
  FROM document_work w JOIN reading_group g ON g.id=w.group_id`;
const rowsOf = (db, ids) => new Map(rows(db, `${ROWS} WHERE w.document_id IN (SELECT value FROM json_each(?))`, [list(ids)]).map((row) => [row.document_id, row]));
const COLUMNS = ["document_id", "run_id", "group_id", "exam", "rank", "second", "sample", "held", "facts_json"];

// What a row adds to the totals: what its last re-read changed, and the rest.
function changesOf(row) {
  if (!row) return [];
  const { change, rates } = JSON.parse(row.facts_json);
  if (!change || !rates) return [];
  const [role, , , components, , , , route] = JSON.parse(row.key_json), [board, syllabus, component, band] = rates;
  return changeKeys({ group: { role, route, board, syllabus, component, band }, change, components })
    .flatMap((key) => [["reread", key, 1], ...(change.parts.length ? [["changed", key, 1]] : [])]);
}
function totalsOf(row) {
  if (!row) return [];
  const { folder, rate } = JSON.parse(row.facts_json), found = [];
  if (row.rank != null) found.push(["waiting", "", 1], ["folder", folder ?? "", 1]);
  if (row.rank != null || row.held === DUE) {
    found.push(["due", "", 1]);
    if (rate != null) found.push(["known", "", 1], ["expected", "", rate]);
  }
  if (row.sample >= 0 && row.sample != null) found.push(["unaffected", "", 1]);
  if (row.second != null) found.push(["second", "", 1]);
  return found;
}
function addTotals(db, before, after) {
  const sums = new Map();
  for (const [entries, sign] of [[before, -1], [after, 1]]) for (const [kind, place, value] of entries) {
    const key = kind + "\n" + place;
    sums.set(key, [kind, place, (sums.get(key)?.[2] ?? 0) + sign * value]);
  }
  const changed = [...sums.values()].filter(([, , value]) => value);
  if (!changed.length) return changed;
  db.run(`INSERT INTO library_count (kind, place, value) SELECT value->>0, value->>1, value->>2 FROM json_each(?) WHERE true
    ON CONFLICT (kind, place) DO UPDATE SET value=value+excluded.value`, [JSON.stringify(changed)]);
  db.run(`DELETE FROM library_count WHERE value=0 AND (kind, place) IN (SELECT value->>0, value->>1 FROM json_each(?))`, [JSON.stringify(changed)]);
  return changed;
}
export const totals = (db, kind) => new Map(rows(db, "SELECT place, value FROM library_count WHERE kind=?", [kind]).map(({ place, value }) => [place, value]));
const total = (db, kind, place = "") => rows(db, "SELECT value FROM library_count WHERE kind=? AND place=?", [kind, place])[0]?.value ?? 0;
// The kept counts, as changeRate asks for them.
function keptMetrics(db) {
  const known = new Map();
  return { get(key) {
    if (!known.has(key)) known.set(key, { papers: total(db, "reread", key), changed: total(db, "changed", key) });
    return known.get(key);
  } };
}
const standingRate = ({ papers, changed }) => papers < LEAST_PAPERS ? null : changeTier({ rate: changed / papers });

// Lower comes first: mark schemes after every paper, then papers whose group
// usually changed, then the newest exam.
const examOf = ({ exam_year: year, exam_series: series }) => (9999 - Math.min(9999, year)) * 10 + 9 - series;
const rankOf = (kind, tier, exam) => ((kind === "mark_scheme" ? 4 : 0) + tier) * 100000 + exam;

// Writes what these documents' rows now are; a document that is none of
// maintenance's loses its row. found: the sources, from the runs or from the
// rows. opinions: the second readings stored with their runs, by run ID, where known.
// Returns { crossed: whether a rate now orders papers differently, held: whether
// what a person is shown changed, standings: how each document stands (document-places.js) }.
function write(db, ids, found, opinions) {
  const before = rowsOf(db, ids), jobs = jobsOf(db, ids), assignments = glyphAssignments(db);
  const sources = new Map(found.filter(planned).map((source) => [source.id, source])), judged = assess(db, { listed: [...sources.values()], part: true });
  // A row does not hold what these ask, so their runs are read after all.
  const unsure = [...sources.values()].filter(({ id, path }) => path === undefined && (jobs.has(id) || JSON.parse(before.get(id).facts_json).changed ||
    judged.get(id)?.asks && judged.get(id).due && JSON.parse(before.get(id).facts_json).glyphs)).map(({ id }) => id);
  if (unsure.length) {
    const read = readRuns(db, unsure);
    for (const source of read) sources.set(source.id, source);
    for (const [id, item] of assess(db, { listed: read, part: true })) judged.set(id, item);
  }
  const groups = new Map(), entries = [], standings = new Map(ids.map((id) => [id, ""]));
  for (const source of sources.values()) {
    const { id, kind, path } = source, run = source.runs?.at(-1), config = run?.configuration ?? {}, item = judged.get(id), key = groupOf(source);
    const old = before.get(id), had = old ? JSON.parse(old.facts_json) : {}, { run: _, ...change } = config.change ?? {};
    groups.set(key, undefined);
    const facts = { options: Object.fromEntries(OPTIONS.filter((name) => name in config).map((name) => [name, config[name]])), folder: path === undefined ? had.folder : folderOf(path) };
    if (config.facts) facts.facts = config.facts;
    if (config.variant) facts.variant = config.variant;
    if (config.change) facts.change = change;
    if (config.glyph_inputs !== undefined) facts.glyphs = 1;
    if (config.glyph_inputs && changedGlyphInputs(config, assignments).length) facts.changed = 1;
    if (item) facts.rates = [item.group.board, item.group.syllabus, item.group.component, item.group.band].map((value) => value ?? null);
    // Whether its run has been checked a second time, and by which check.
    // Whether its reading holds any formula: without one there is nothing to read a second time.
    if (config.facts?.maths !== undefined) facts.maths = config.facts.maths ? 1 : 0;
    else if (had.maths !== undefined && old.run_id === run?.id) facts.maths = had.maths;
    const noted = run && opinions?.has(run.id) ? opinions.get(run.id) : undefined;
    if (noted !== undefined) facts.opinion = noted === opinionSignature(source.sha256 ?? item?.sha256, run.id) ? CHECK : 0;
    else if (had.opinion !== undefined && old.run_id === run?.id) facts.opinion = had.opinion;
    const { failure, heldBefore } = item?.due ? attemptOf(item, jobs.get(id)) : { failure: "" };
    const held = failure ? DUE : heldBefore ? AGAIN : null;
    if (item) standings.set(id, standingOf(item, failure));
    if (held && kind === "question_paper" && (heldBefore || isHeld(failure))) facts.key = heldKey(item);
    entries.push({ id, kind, key, item, facts, held, run_id: run?.id ?? null, exam: item ? examOf(item) : 0,
      sample: item?.unaffected ? path === undefined && old?.sample >= 0 && old.sample != null ? old.sample : source.sha256 ?? null
        : item && !item.due && item.change?.outside ? -1 : null,
      checkable: Boolean(item) && kind === "question_paper" && !item.due && !item.unknown && run?.state === "succeeded" });
  }
  // Runs from before that was recorded are asked once, when their second reading comes into question.
  const unasked = entries.filter(({ checkable, facts, run_id }) => checkable && run_id != null && facts.maths === undefined && facts.opinion !== undefined && facts.opinion !== CHECK);
  if (unasked.length) {
    const found = new Set(rows(db, `SELECT w.value AS run FROM json_each(?) w WHERE EXISTS (SELECT 1 FROM question_revision r
      CROSS JOIN question_part p ON p.revision_id=r.id CROSS JOIN content_block b ON b.part_id=p.id CROSS JOIN content_math m ON m.block_id=b.id
      WHERE r.extraction_run_id=w.value)`, [list(unasked.map(({ run_id }) => run_id))]).map(({ run }) => run));
    for (const { facts, run_id } of unasked) facts.maths = found.has(run_id) ? 1 : 0;
  }
  // A row that was not unaffected until now does not hold its original's hash.
  const unhashed = entries.filter(({ sample, item }) => sample === null && item?.unaffected);
  const hashes = new Map(unhashed.length ? rows(db, "SELECT d.id,f.sha256 FROM json_each(?) w CROSS JOIN document d ON d.id=w.value JOIN local_file f ON f.id=d.file_id",
    [list(unhashed.map(({ id }) => id))]).map(({ id, sha256 }) => [id, sha256]) : []);
  for (const entry of entries) if (entry.item?.unaffected && typeof entry.sample !== "number") entry.sample = mix(entry.sample ?? hashes.get(entry.id));
  if (groups.size) {
    db.run("INSERT INTO reading_group (key_json) SELECT value FROM json_each(?) WHERE true ON CONFLICT DO NOTHING", [list(groups.keys())]);
    for (const { id, key_json } of rows(db, "SELECT id,key_json FROM reading_group WHERE key_json IN (SELECT value FROM json_each(?))", [list(groups.keys())])) groups.set(key_json, id);
  }
  const after = new Map(entries.map(({ id, run_id, key, exam, sample, held, facts }) => [id, { document_id: id, run_id, group_id: groups.get(key), key_json: key,
    exam, rank: null, second: null, sample, held, facts_json: JSON.stringify(facts) }]));
  // The rates first: the places that follow come from them.
  const moved = addTotals(db, [...before.values()].flatMap(changesOf), [...after.values()].flatMap(changesOf)), metrics = keptMetrics(db), deltas = new Map();
  for (const [kind, key, value] of moved) deltas.set(key, { ...deltas.get(key), [kind]: value });
  const crossed = [...deltas].some(([key, { reread = 0, changed = 0 }]) => {
    const now = metrics.get(key);
    return standingRate(now) !== standingRate({ papers: now.papers - reread, changed: now.changed - changed });
  });
  for (const { id, kind, item, facts, held, exam, checkable } of entries) {
    const row = after.get(id), rate = item?.due ? changeRate(metrics, item.steps, item.group) : null;
    if (rate) facts.rate = Math.round(rate.rate * 1000);
    if (item?.due && held !== DUE) row.rank = rankOf(kind, changeTier(rate), exam);
    if (checkable && facts.opinion !== undefined && facts.opinion !== CHECK && facts.maths !== 0) row.second = exam;
    row.facts_json = JSON.stringify(facts);
  }
  const changed = [...after.values()].filter((row) => { const old = before.get(row.document_id); return !old || COLUMNS.some((name) => old[name] !== row[name]); });
  const gone = [...before.keys()].filter((id) => !after.has(id));
  if (changed.length) db.run(`INSERT OR REPLACE INTO document_work (${COLUMNS}) SELECT ${COLUMNS.map((_, i) => `value->>${i}`)} FROM json_each(?)`,
    [JSON.stringify(changed.map((row) => COLUMNS.map((name) => row[name])))]);
  if (gone.length) db.run("DELETE FROM document_work WHERE document_id IN (SELECT value FROM json_each(?))", [list(gone)]);
  const touched = [...changed.map(({ document_id }) => document_id), ...gone];
  addTotals(db, touched.flatMap((id) => totalsOf(before.get(id))), touched.flatMap((id) => totalsOf(after.get(id))));
  return { crossed, held: touched.some((id) => before.get(id)?.held || after.get(id)?.held), standings };
}

// --- Slices ---
// Documents after one, from their runs: the stored list has these together
// where it is complete, and is read by its own pieces.
function fillSlice(db, state, pieces) {
  const to = (Math.floor((state.next + 1) / SLICE) + 1) * SLICE - 1;
  const within = (table, id) => rows(db, `SELECT ${id} AS id FROM ${table} WHERE ${id}>? AND ${id}<=?`, [state.next, to]).map(({ id }) => id);
  const ids = [...new Set([...within("document", "id"), ...within("document_work", "document_id")])];
  const found = ids.length ? write(db, ids, piecesComplete(pieces) ? readChanges(db, "documents", ids) : readRuns(db, ids)) : {};
  return { ...found, next: to < rows(db, "SELECT max(id) AS last FROM document")[0].last ? to : null };
}
// Rows after one, judged again from what they hold.
function rowSlice(db, after) {
  const slice = rows(db, `${ROWS} WHERE w.document_id>? ORDER BY w.document_id LIMIT ${SLICE}`, [after]);
  const found = slice.length ? write(db, slice.map(({ document_id }) => document_id), slice.map((row) => sourceOf(row, JSON.parse(row.facts_json)))) : {};
  return { ...found, next: slice.length === SLICE ? slice.at(-1).document_id : null };
}
// The version steps of each group's runs: one of its documents tells them for all.
// Every document given is its group's, [[group, document]].
function stepsOf(db, kept, members) {
  for (const [id, document] of members) if (!kept.has(id)) kept.set(id, assess(db, { documents: [document] }).get(document)?.steps ?? "");
  return kept;
}
// The places of those waiting after one, by the rates as they are now.
function orderSlice(db, after) {
  const slice = rows(db, `SELECT w.document_id,w.group_id,w.exam,w.rank,w.facts_json,json_extract(g.key_json,'$[0]') AS kind,json_extract(g.key_json,'$[7]') AS route
    FROM document_work w JOIN reading_group g ON g.id=w.group_id WHERE w.document_id IN (SELECT document_id FROM document_work INDEXED BY document_work_next
      WHERE rank IS NOT NULL AND document_id>? ORDER BY document_id LIMIT ${SLICE}) ORDER BY w.document_id`, [after]);
  const steps = stepsOf(db, new Map(), slice.map(({ group_id, document_id }) => [group_id, document_id])), metrics = keptMetrics(db), changed = [], before = [], now = [];
  for (const { document_id, group_id, exam, rank, facts_json, kind, route } of slice) {
    const facts = JSON.parse(facts_json), [board, syllabus, component, band] = facts.rates ?? [], had = facts.rate;
    const found = changeRate(metrics, steps.get(group_id), { role: kind, route, board, syllabus, component, band }), to = rankOf(kind, changeTier(found), exam);
    // A rate that moved without changing its place waits for the row's next writing.
    if (to === rank) continue;
    if (found) facts.rate = Math.round(found.rate * 1000); else delete facts.rate;
    for (const [list, rate] of [[before, had], [now, facts.rate]]) if (rate != null) list.push(["known", "", 1], ["expected", "", rate]);
    changed.push([document_id, to, JSON.stringify(facts)]);
  }
  if (changed.length) db.run(`UPDATE document_work SET rank=w.value->>1,facts_json=w.value->>2 FROM json_each(?) w WHERE document_id=w.value->>0`, [JSON.stringify(changed)]);
  addTotals(db, before, now);
  return slice.length === SLICE ? slice.at(-1).document_id : null;
}
// The second readings stored with the runs after one: each run's diagnostics are long, so few at a time.
function checkSlice(db, after) {
  const seen = rows(db, `SELECT document_id,run_id,run_id IS NOT NULL AND rank IS NULL AND held IS NULL AND json_extract(facts_json,'$.opinion') IS NULL
      AND (SELECT json_extract(key_json,'$[0]') FROM reading_group WHERE id=group_id)='question_paper' AS open
    FROM document_work WHERE document_id>? ORDER BY document_id LIMIT ${SLICE}`, [after]);
  const slice = seen.filter(({ open }) => open).slice(0, CHECKED);
  if (slice.length) write(db, slice.map(({ document_id }) => document_id), readRuns(db, slice.map(({ document_id }) => document_id)), storedOpinions(db, slice.map(({ run_id }) => run_id)));
  return slice.length === CHECKED ? slice.at(-1).document_id : seen.length === SLICE ? seen.at(-1).document_id : null;
}

// How these documents stand, from what their rows hold.
export const standingsOf = (db, ids) => write(db, ids, [...rowsOf(db, ids).values()].map((row) => sourceOf(row, JSON.parse(row.facts_json)))).standings;

// Inside the transaction that ends a save (library-listing.js). documents: those it
// changed. pieces: the stored list's state. seconds: how long a background save may go on
// with the slices; 0 for one a person waits for. standings: filled with how each
// document looked at stands. Returns the new state.
export function updateWork(db, state, { documents = [], pieces, seconds = 0, standings = new Map() } = {}) {
  if (!hasWork(db) || (!state && !seconds)) return undefined;
  const key = keyNow(db), until = performance.now() + seconds * 1000;
  let at = state, ids = [...new Set([...(state?.stale ?? []), ...documents])], turn = state?.turn ?? 0;
  if (!sameKey(state?.key, key)) {
    // Other versions than the rows are judged by: only a background save begins with its own.
    if (!seconds) return ids.length > MOST_STALE ? undefined : { ...state, stale: ids };
    at = { key, next: 0, fill: state?.key?.glyphs !== key.glyphs || state.next !== null && state.fill, order: null, crossed: Boolean(state?.crossed), check: 0, turn };
  }
  const { stale, ...rest } = at;
  at = rest;
  const note = ({ crossed, held, standings: found, next }) => {
    if (crossed) at.crossed = true;
    if (held) turn++;
    for (const [id, standing] of found ?? []) standings.set(id, standing);
    return next;
  };
  if (ids.length) {
    const sources = readRuns(db, ids), papers = sources.filter(({ kind, runs }) => kind === "question_paper" && runs).map(({ runs }) => runs[0].id);
    note(write(db, ids, sources, storedOpinions(db, papers)));
  }
  while (seconds && (at.next !== null || at.order !== null || at.crossed || at.check !== null)) {
    if (at.next !== null) {
      at.next = note(at.fill ? fillSlice(db, at, pieces) : rowSlice(db, at.next));
      if (at.next === null) {
        at.fill = false;
        turn++;
        db.run("DELETE FROM reading_group WHERE NOT EXISTS (SELECT 1 FROM document_work WHERE group_id=reading_group.id)");
      }
    } else if (at.order !== null || at.crossed) {
      // A rate that changes meanwhile has those already past looked at again.
      if (at.order === null) { at.order = 0; at.crossed = false; }
      at.order = orderSlice(db, at.order);
      if (at.order === null) turn++;
    } else at.check = checkSlice(db, at.check);
    if (performance.now() >= until) break;
  }
  return { ...at, turn };
}

// --- The plan ---
const quoted = (values) => values.map(() => "?").join(",");
// Papers in use (viewed, or in the exam being made) and their mark schemes, by
// document ID with their place among them.
function inUse(db, viewed) {
  const found = new Map();
  if (viewed.length) for (const { sha256, id } of rows(db, `SELECT f.sha256, d.id FROM local_file f JOIN document d ON d.file_id=f.id
        WHERE f.sha256 IN (${quoted(viewed)})
      UNION SELECT f.sha256, other.document_id FROM local_file f JOIN document d ON d.file_id=f.id
        JOIN paper_document pd ON pd.document_id=d.id JOIN paper_document other ON other.paper_id=pd.paper_id
        JOIN document scheme ON scheme.id=other.document_id AND scheme.kind='mark_scheme'
        WHERE f.sha256 IN (${quoted(viewed)})`, [...viewed, ...viewed])) {
    const place = viewed.indexOf(sha256);
    if (place < (found.get(id) ?? Infinity)) found.set(id, place);
  }
  return found;
}
// The first waiting documents under a prioritised folder or file: by their path in
// the library or one they were imported from. What was found is kept until it runs
// short or the order changes; documents saved since are looked at by themselves.
const UNDER = "(path=?1 OR path>=?1||'/' AND path<?1||'0')", KEPT = 500;
function under(db, prefix, { limit, turn, changed, kept }) {
  let held = kept.get(prefix);
  const waiting = (ids) => rows(db, `SELECT document_id AS id,rank FROM document_work WHERE rank IS NOT NULL AND document_id IN (SELECT value FROM json_each(?))
    ORDER BY rank,document_id`, [list(ids)]);
  let found;
  if (held && held.turn === turn && changed) {
    const more = changed.length ? rows(db, `SELECT DISTINCT id FROM (SELECT d.id,f.relative_path AS path FROM document d JOIN local_file f ON f.id=d.file_id WHERE d.id IN (SELECT value FROM json_each(?2))
      UNION ALL SELECT document_id,source_path FROM document_occurrence WHERE document_id IN (SELECT value FROM json_each(?2))) WHERE ${UNDER}`, [prefix, list(changed)]).map(({ id }) => id) : [];
    held.ids = [...new Set([...held.ids, ...more])];
    found = waiting(held.ids);
  }
  if (!found || held.cut && found.length < limit) {
    found = rows(db, `SELECT DISTINCT w.document_id AS id,w.rank FROM (SELECT d.id,path FROM (SELECT id AS file,relative_path AS path FROM local_file WHERE ${UNDER.replaceAll("path", "relative_path")})
        JOIN document d ON d.file_id=file UNION ALL SELECT document_id,source_path FROM document_occurrence WHERE ${UNDER.replaceAll("path", "source_path")}) p
      JOIN document_work w ON w.document_id=p.id WHERE w.rank IS NOT NULL ORDER BY w.rank,w.document_id LIMIT ${Math.max(KEPT, limit) + 1}`, [prefix]);
    held = { turn, cut: found.length > Math.max(KEPT, limit) };
    kept.set(prefix, held);
  }
  held.ids = found.map(({ id }) => id);
  return found.slice(0, limit);
}
// The safety sample (maintenance.js outsideSample), from the groups that hold it.
function sampleOf(db, kept) {
  const from = sampleStart(), pools = new Map(), done = [];
  for (const { id, pool, last } of rows(db, `SELECT id,(SELECT document_id FROM document_work WHERE group_id=g.id AND sample>=0 LIMIT 1) AS pool,
      (SELECT document_id FROM document_work WHERE group_id=g.id AND sample=-1 LIMIT 1) AS last FROM reading_group g ORDER BY pool`)) {
    if (last != null) done.push(...rows(db, "SELECT document_id,facts_json FROM document_work WHERE group_id=? AND sample=-1", [id]));
    if (pool == null) continue;
    const steps = stepsOf(db, kept, [[id, pool]]).get(id), found = pools.get(steps) ?? pools.set(steps, []).get(steps);
    for (const range of ["sample>=?2", "sample>=0 AND sample<?2"])
      found.push(...rows(db, `SELECT document_id AS id,sample FROM document_work WHERE group_id=?1 AND ${range} ORDER BY sample,document_id LIMIT ${SAMPLE_SIZE}`, [id, from]));
  }
  const place = ({ sample }) => (sample - from) >>> 0;
  const chosen = inTurn([...pools.values()].map((found) => found.sort((a, b) => place(a) - place(b) || a.id - b.id).map(({ id }) => id)), done.length);
  const wrong = done.map(({ document_id, facts_json }) => ({ document_id, change: JSON.parse(facts_json).change })).filter(({ change }) => change.parts.length);
  const names = new Map(wrong.length ? rows(db, "SELECT id,original_filename AS name FROM document WHERE id IN (SELECT value FROM json_each(?))",
    [list(wrong.map(({ document_id }) => document_id))]).map(({ id, name }) => [id, name]) : []);
  return { chosen: new Set(chosen), done: done.length, wrong: wrong.map(({ document_id, change }) => ({ document_id, name: names.get(document_id), from: change.from, parts: change.parts })) };
}
// A reverted update means the current engine got something wrong, so automatic
// updates stop for the whole library. They resume when that paper's pipeline
// changes version or the paper is explicitly re-extracted.
function revertedName(db) {
  for (const { id } of rows(db, "SELECT (SELECT document_id FROM document_work WHERE group_id=g.id LIMIT 1) AS id FROM reading_group g WHERE json_extract(key_json,'$[8]')=1"))
    if (id != null) { const item = assess(db, { documents: [id] }).get(id); if (item?.reverted) return item.name; }
  return "";
}
// Updates that failed or are held, for a person to look at.
const readHeld = (db) => rows(db, `SELECT w.document_id,w.held,w.rank,json_extract(w.facts_json,'$.key') AS key,json_extract(w.facts_json,'$.options') AS options,d.original_filename AS name,f.relative_path AS path,
    j.state,j.message FROM document_work w JOIN document d ON d.id=w.document_id JOIN local_file f ON f.id=d.file_id
    LEFT JOIN whiskers_job j ON j.document_id=w.document_id WHERE w.held IS NOT NULL ORDER BY w.document_id`)
  .map(({ state, message, options, ...row }) => ({ ...row, options: JSON.parse(options ?? "{}"), file: row.path.split("/").at(-1), message: row.held !== DUE ? "" : state === "failed" ? message || "Failed." : TWICE }));

// The next documents to read again, and what a person is shown of the rest:
// { reverted, counts, candidates, waiting, failures, held, folders, opinions, checking,
// unchecked }. kept: an object the host gives each time, for what is not read
// anew. changed: the documents saved since the plan it is from, or null.
// requested: document IDs to include even when current. viewed: papers in use,
// which come first, then priority, folders in their order.
// attempts: the host's unfinished attempts, by document ID.
// candidates: those requested, those approved (approved, first), then the first
// `limit` automatic ones (automatic); waiting counts all of these.
// approved: heldKeys. skipped: document IDs, and aside: originals, that automatic
// updates pass over. folders: how many documents wait in each folder and its
// parents; absent when they were given within the last minute.
// checking: how far the rows are not judged yet, so that there may be more.
// judged: the share of the documents that are, null once all are.
// unchecked: second readings are still being looked for. begun: the rows exist.
export function planWork(db, state, kept, { requested = [], attempts = {}, priority = [], viewed = [], approved = [], skipped = [], aside = [],
  limit = 60, opinions = false, changed = null } = {}) {
  const asked = [...assess(db, { documents: requested }).values()].map((item) => candidateOf(item, { failure: "", manual: true }));
  if (!state || !hasWork(db)) return { reverted: "", candidates: asked, waiting: 0, failures: [], held: [], checking: true, judged: 0, unchecked: false, begun: false };
  const checking = !judgedAll(db, state), key = JSON.stringify(state.key);
  if (kept.key !== key) Object.assign(kept, { key, items: new Map(), steps: new Map(), prefixes: new Map(), held: undefined });
  if (!changed) { kept.items.clear(); kept.steps.clear(); }
  for (const id of changed ?? []) kept.items.delete(id);
  const turn = state.turn;
  const judged = !checking ? null : sameKey(state.key, keyNow(db)) ? share(db, "document", state.next) : 0;
  const ids = aside.length ? rows(db, `SELECT d.id FROM local_file f JOIN document d ON d.file_id=f.id WHERE f.sha256 IN (${quoted(aside)})`, aside).map(({ id }) => id) : [];
  const passed = new Set([...skipped, ...ids]), byHand = new Set(requested), keys = new Set(approved);
  if (!kept.held || kept.held.turn !== turn || !changed) kept.held = { turn, rows: readHeld(db) };
  const shown = kept.held.rows.filter(({ document_id }) => !byHand.has(document_id) && !ids.includes(document_id));
  const first = shown.filter(({ key }) => keys.has(key)), others = shown.filter(({ key }) => !keys.has(key)), chosen = new Set(first.map(({ document_id }) => document_id));
  const sample = state.next === null ? sampleOf(db, kept.steps) : { chosen: new Set(), done: 0, wrong: [] };

  const waiting = (found) => rows(db, "SELECT document_id AS id,rank FROM document_work WHERE rank IS NOT NULL AND document_id IN (SELECT value FROM json_each(?))", [list(found)]);
  // Interrupted twice by the same reading: left until something of it changes.
  const interrupted = new Map(Object.entries(attempts).filter(([, { count }]) => count >= 2).map(([id, { signature }]) => [Number(id), signature]));
  const barred = new Set();
  if (interrupted.size) for (const item of assess(db, { documents: [...interrupted.keys()] }).values())
    if (interrupted.get(item.document_id) === signatureOf(item) && !byHand.has(item.document_id)) {
      barred.add(item.document_id);
      if (item.due && !others.some(({ document_id }) => document_id === item.document_id)) others.push({ document_id: item.document_id, held: DUE, name: item.name, message: TWICE });
    }
  const omit = new Set([...passed, ...byHand, ...chosen, ...barred]), used = inUse(db, viewed), places = new Map();
  const add = (found, place) => { for (const { id, rank } of found) if (!omit.has(id) && !places.has(id)) places.set(id, { id, rank, place }); };
  for (const { id, rank } of waiting(used.keys())) add([{ id, rank }], used.get(id) - viewed.length);
  const many = limit + omit.size;
  priority.forEach((prefix, place) => add(under(db, prefix, { limit: many, turn, changed, kept: kept.prefixes }), place));
  for (const prefix of kept.prefixes.keys()) if (!priority.includes(prefix)) kept.prefixes.delete(prefix);
  add(rows(db, "SELECT document_id AS id,rank FROM document_work WHERE rank IS NOT NULL ORDER BY rank,document_id LIMIT ?", [many + places.size]), priority.length);
  // The sample goes before the others of its kind.
  for (const [id, { kind }] of sample.chosen.size ? itemsOf(db, kept.items, [...sample.chosen]) : [])
    if (!omit.has(id)) places.set(id, { id, sample: true, rank: kind === "mark_scheme" ? 399999 : -1, place: used.has(id) ? used.get(id) - viewed.length : priority.length });
  const scheme = ({ rank }) => rank >= 399999 ? 1 : 0, inHand = ({ place }) => place < 0 ? 0 : 1;
  const order = [...places.values()].sort((a, b) => inHand(a) - inHand(b) || scheme(a) - scheme(b) || a.place - b.place || a.rank - b.rank || a.id - b.id).slice(0, limit);
  const items = itemsOf(db, kept.items, [...first.map(({ document_id }) => document_id), ...order.map(({ id }) => id)]);
  const before = new Set(others.filter(({ held }) => held === AGAIN).map(({ document_id }) => document_id));
  const candidates = [...first.filter(({ document_id }) => items.has(document_id)).map(({ document_id }) => candidateOf(items.get(document_id), { failure: "", manual: false, approved: true })),
    ...asked, ...order.filter(({ id, sample }) => items.has(id) && (sample || items.get(id).due)).map(({ id, sample }) => candidateOf(items.get(id),
      { failure: "", manual: false, ...(before.has(id) && { heldBefore: true }), ...(sample && { sample }), automatic: true }))];
  kept.items = new Map([...items].filter(([id]) => places.has(id)));

  let folders;
  if (!(Date.now() - kept.folders < 60000)) {
    const counts = new Map();
    for (const [folder, count] of totals(db, "folder")) for (let at = folder.length; at > 0; at = folder.lastIndexOf("/", at - 1))
      counts.set(folder.slice(0, at), (counts.get(folder.slice(0, at)) ?? 0) + count);
    folders = [...counts];
    kept.folders = Date.now();
  }
  const due = total(db, "due"), known = total(db, "known");
  return { reverted: revertedName(db), counts: { due, unaffected: total(db, "unaffected"), expected: Math.round(total(db, "expected") / 1000), known, unknown: due - known,
      sample: { size: SAMPLE_SIZE, waiting: sample.chosen.size, done: sample.done, wrong: sample.wrong } },
    candidates, waiting: total(db, "waiting") - waiting(omit).length + [...sample.chosen].filter((id) => !omit.has(id)).length,
    failures: others.filter(({ held }) => held === DUE).map(({ document_id, name, message }) => ({ document_id, name, message })),
    // path and options let a person compare the update first (held-compare.js).
    held: others.filter(({ key }) => key).map(({ document_id, file, key, path, options }) => ({ document_id, file, key, path, options })),
    folders, checking, judged, unchecked: !checking && state.check !== null, begun: true, ...(opinions && { opinions: secondReadings(db, opinions) }) };
}
function itemsOf(db, kept, ids) {
  const found = new Map(ids.filter((id) => kept.has(id)).map((id) => [id, kept.get(id)])), missing = ids.filter((id) => !kept.has(id));
  if (missing.length) for (const [id, item] of assess(db, { documents: missing })) { found.set(id, item); kept.set(id, item); }
  return found;
}
// Papers whose maths has not been read a second time, newest exam first:
// { candidates: the first, remaining: how many }.
function secondReadings(db, limit) {
  const candidates = rows(db, `SELECT w.document_id,w.run_id,w.exam,d.original_filename AS name,f.relative_path AS path,f.sha256
    FROM (SELECT document_id,run_id,exam,second FROM document_work WHERE second IS NOT NULL ORDER BY second,document_id LIMIT ?) w
    JOIN document d ON d.id=w.document_id JOIN local_file f ON f.id=d.file_id ORDER BY w.second,w.document_id`, [limit])
    .map(({ exam, ...paper }) => ({ ...paper, exam_year: 9999 - Math.floor(exam / 10), exam_series: 9 - exam % 10, signature: opinionSignature(paper.sha256, paper.run_id) }));
  return { candidates, remaining: total(db, "second") };
}
