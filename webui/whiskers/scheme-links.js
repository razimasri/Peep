// Machine-read mark-scheme entries in the library and their proposed links to
// question parts. Links are by printed label only ("1(b)(i)" → question 1, part
// b/i; "12" → question 12's root part; "A2(b)" → an IB question lettered by
// section, A2, part b; "B1 Part 2(a)" → B1, part
// part-2/a) and always 'proposed': they are this importer's own, so
// re-extraction may withdraw and recreate them. Approved or rejected links are
// a person's decisions and are never touched here.
// db: an open SQLite database (sqlite.js); the caller owns the transaction.
import { glyphReviewDiagnostics } from "./glyph-review.js";
import { recordSchemeChange, schemeChange } from "./change-metrics.js";
export const SCHEME_IMPORTER = "whiskers-js-scheme";
const values = (db, sql, params = []) => db.exec(sql, params)[0]?.values ?? [];

export function labelPath(label) {
  const match = /^([A-K]?\d+)(?:Part(\d|[A-D]))?((?:\([a-z]+\))*)$/i.exec(String(label ?? "").replace(/\s+/g, ""));
  if (!match) return null;
  return { question: match[1], path: [...(match[2] ? ["part-" + match[2].toLowerCase()] : []), ...[...match[3].matchAll(/\(([a-z]+)\)/gi)].map((m) => m[1].toLowerCase())].join("/") };
}

// Link every entry of this importer's schemes for a paper to the parts of the
// question readings that can be shown (draft or approved). Returns the labels
// that matched no part.
export function linkSchemeEntries(db, paperId, schemeId = null) {
  const unlinked = [];
  for (const [entryId, label] of values(db, `SELECT m.id, m.printed_label FROM mark_entry m
      JOIN mark_scheme ms ON ms.id=m.scheme_id JOIN extraction_run er ON er.id=ms.extraction_run_id
      JOIN paper_document pd ON pd.document_id=er.document_id
      WHERE pd.paper_id=? AND er.importer_name=? AND (? IS NULL OR m.scheme_id=?) ORDER BY m.scheme_id, m.position`,
      [paperId, SCHEME_IMPORTER, schemeId, schemeId])) {
    const target = labelPath(label);
    const parts = target ? values(db, `SELECT p.id FROM question q JOIN question_revision r ON r.question_id=q.id
        JOIN question_part p ON p.revision_id=r.id AND p.part_path=?
        WHERE q.paper_id=? AND q.printed_label=? AND r.review_state IN ('draft','approved')`,
      [target.path, paperId, target.question]) : [];
    if (!parts.length) unlinked.push(label);
    for (const [part] of parts)
      db.run("INSERT OR IGNORE INTO part_mark_entry (part_id, entry_id, review_state) VALUES (?, ?, 'proposed')", [part, entryId]);
  }
  return unlinked;
}

// A levels-only scheme (no answer table, only level or band descriptors:
// 8670 P4 "22+" … "0–5") applies to the questions its tables name, and when
// they name none, to every question of its paper. Each gets an entry with the
// descriptors. Its maximum is the top band's when one table applies and its
// top band is closed; else the question's own from its paper; else, for an
// open top band ("22+"), the smallest equal share of the scheme's printed
// total above it (75 → 25: "Answer any three questions").
export const levelsOnly = (scheme) =>
  !scheme?.entries?.length && scheme?.structure?.variant === "level_descriptors" && scheme.structure.levels?.length > 0;
function levelEntries(db, paperId, levels, total) {
  const own = ({ question, path }) => values(db, `SELECT p.maximum_marks FROM question q JOIN question_revision r ON r.question_id=q.id
      JOIN question_part p ON p.revision_id=r.id AND p.part_path=? WHERE q.paper_id=? AND q.printed_label=?
      AND r.review_state IN ('draft','approved') AND p.maximum_marks IS NOT NULL`, [path, paperId, question])[0]?.[0] ?? null;
  const share = (tables) => {
    const top = tables.length === 1 ? tables[0].bands.reduce((best, band) => (band.min > best.min ? band : best)) : null;
    if (!total || !top || top.max != null) return null;
    for (let count = total; count >= 1; count--)
      if (total % count === 0 && total / count > top.min) return total / count;
    return null;
  };
  const scoped = levels.flatMap((table) => (table.scope ?? []).map((label) => [label, [table]]));
  const targets = scoped.length ? scoped : values(db, `SELECT DISTINCT q.printed_label FROM question q
      JOIN question_revision r ON r.question_id=q.id WHERE q.paper_id=? AND r.review_state IN ('draft','approved')
      ORDER BY CAST(q.printed_label AS INTEGER), q.printed_label`, [paperId]).map(([label]) => [label, levels]);
  const range = (band) => band.max == null ? band.min + "+" : band.min === band.max ? String(band.min) : band.min + "–" + band.max;
  return targets.filter(([label]) => labelPath(label)).map(([label, tables]) => {
    const tops = tables.length === 1 ? tables[0].bands.map((band) => band.max) : [null];
    return {
      label,
      marks: tops.includes(null) ? own(labelPath(label)) ?? share(tables) : Math.max(...tops),
      answer: null,
      guidance: tables.map((table) => [table.heading, ...table.bands.map((band) => range(band) + ": " + band.descriptor)]
        .filter(Boolean).join("\n")).join("\n\n"),
      rules: { schema_version: 2, kind: "levels", model: "levels", source: "levels_only_scheme", levels: tables },
    };
  });
}

// Replace this importer's earlier reading of one scheme document with a new
// one. Refuses when a person has approved or rejected any of its links.
// outside: a declared scope had ruled this scheme out of every later change.
export function saveSchemeEntries(db, documentId, paperId, scheme, startedAt, outside = false) {
  const prior = values(db, "SELECT id FROM extraction_run WHERE document_id=? AND importer_name=?", [documentId, SCHEME_IMPORTER]).map(([id]) => id);
  let change;
  if (prior.length) {
    try { change = schemeChange(db, Math.max(...prior), scheme.components ?? {}, outside); }
    catch (error) { console.warn("What this reading changed was not recorded.", error); }
    const list = "(" + prior.join(",") + ")";
    const entries = `(SELECT m.id FROM mark_entry m JOIN mark_scheme ms ON ms.id=m.scheme_id WHERE ms.extraction_run_id IN ${list})`;
    if (values(db, `SELECT 1 FROM part_mark_entry WHERE entry_id IN ${entries} AND review_state<>'proposed' LIMIT 1`).length)
      throw new Error("A person has reviewed answer links from this mark scheme; re-extraction is held for review.");
    if (values(db, `SELECT 1 FROM mark_scheme_alignment WHERE scheme_id IN (SELECT id FROM mark_scheme WHERE extraction_run_id IN ${list}) LIMIT 1`).length)
      throw new Error("This mark scheme has alignment records; re-extraction is held for review.");
    db.run(`DELETE FROM part_mark_entry WHERE entry_id IN ${entries}`);
    db.run(`DELETE FROM mark_entry_source WHERE entry_id IN ${entries}`);
    db.run(`DELETE FROM mark_entry WHERE id IN ${entries}`);
    db.run(`DELETE FROM mark_scheme WHERE extraction_run_id IN ${list}`);
    db.run(`DELETE FROM extraction_run WHERE id IN ${list}`);
  }
  db.run(`INSERT INTO extraction_run (document_id, importer_name, importer_version, components_json, profile_key,
      profile_version, configuration_json, state, diagnostics_json, started_at)
      VALUES (?, ?, '1', ?, ?, '1', ?, 'started', '[]', ?)`,
    [documentId, SCHEME_IMPORTER, JSON.stringify(scheme.components ?? {}), scheme.route ?? "cambridge/scheme",
      JSON.stringify({ engine: "whiskers-js", resolved_path: scheme.route ?? "cambridge/scheme", evidence_provider: scheme.provider ?? "mupdf",
        ...(Object.keys(scheme.glyphs?.inputs ?? {}).length ? { glyph_inputs: scheme.glyphs.inputs } : {}),
        ...(scheme.facts ? { facts: scheme.facts } : {}),
        variant: scheme.structure?.variant ?? null }), startedAt]);
  const runId = values(db, "SELECT last_insert_rowid()")[0][0];
  db.run("INSERT INTO mark_scheme (extraction_run_id, general_guidance, structure_json) VALUES (?, ?, ?)",
    [runId, scheme.general_guidance ?? null, JSON.stringify(scheme.structure ?? {})]);
  const schemeId = values(db, "SELECT last_insert_rowid()")[0][0];
  if (levelsOnly(scheme)) scheme = { ...scheme, entries: levelEntries(db, paperId, scheme.structure.levels, scheme.structure.printed_maximum) };
  scheme.entries.forEach((entry, position) => {
    if (!labelPath(entry.label)) throw new Error("Unexpected question label in answer row " + (position + 1) + ".");
    const marks = Number.isSafeInteger(entry.marks) && entry.marks >= 0 ? entry.marks : null;
    db.run(`INSERT INTO mark_entry (scheme_id, position, printed_label, maximum_marks, answer_text, guidance_text, rules_json)
      VALUES (?, ?, ?, ?, ?, ?, ?)`, [schemeId, position, entry.label, marks, entry.answer ?? null, entry.guidance ?? null,
      JSON.stringify(entry.rules ?? {})]);
  });
  if (change) recordSchemeChange(db, runId, change);
  const unlinked = linkSchemeEntries(db, paperId, schemeId);
  const choicesOnly = scheme.entries.every((entry) => entry.rules?.kind === "choice");
  const diagnostics = unlinked.length ? [{ code: "unlinked_scheme_entries", message: "No question part for " + unlinked.join(", ") }] : [];
  diagnostics.push(...glyphReviewDiagnostics(scheme.glyphs));
  if (!choicesOnly) diagnostics.push({ code: "marking_logic_not_interpreted", message: "Written marking groups are captured; scoring logic needs review." });
  db.run("UPDATE extraction_run SET state=?, diagnostics_json=? WHERE id=?",
    [choicesOnly && !unlinked.length ? "succeeded" : "needs_review", JSON.stringify(diagnostics), runId]);
  const linked = values(db, `SELECT count(DISTINCT pm.entry_id) FROM part_mark_entry pm JOIN mark_entry m ON m.id=pm.entry_id
    WHERE m.scheme_id=?`, [schemeId])[0][0];
  return { entries: scheme.entries.length, linked, unlinked };
}
