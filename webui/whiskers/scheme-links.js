// Machine-read mark-scheme entries in the library and their proposed links to
// question parts. Links are by printed label ("1(b)(i)" → question 1, part
// b/i; "12" → question 12's root part; "A2(b)" → an IB question lettered by
// section, A2, part b; "B1 Part 2(a)" → B1, part
// part-2/a), or by place where a label fits no part (alignEntries), and always 'proposed': they are this importer's own, so
// re-extraction may withdraw and recreate them. Approved or rejected links are
// a person's decisions and are never touched here.
// db: an open SQLite database (sqlite.js); the caller owns the transaction.
import { glyphReviewDiagnostics } from "./glyph-review.js";
import { recordSchemeChange, schemeChange } from "./change-metrics.js";
import { hasSame, noteSame, sameNote } from "./reading-same.js";
export const SCHEME_IMPORTER = "whiskers-js-scheme";
const values = (db, sql, params = []) => db.exec(sql, params)[0]?.values ?? [];

// A label of parts answered together ("5(c)(i),5(c)(ii)") names them all.
export function labelPaths(label) {
  const paths = String(label ?? "").split(",").map((part) => {
    const match = /^([A-K]?\d+)(?:Part(\d|[A-D]))?((?:\([a-z]+\))*)$/i.exec(part.replace(/\s+/g, ""));
    return match && { question: match[1], path: [...(match[2] ? ["part-" + match[2].toLowerCase()] : []), ...[...match[3].matchAll(/\(([a-z]+)\)/gi)].map((m) => m[1].toLowerCase())].join("/") };
  });
  return paths.every(Boolean) ? paths : [];
}
export const labelPath = (label) => labelPaths(label)[0] ?? null;

// The parts one question's entries belong to, as lists of paths in the order
// of the entries. entries: [{ paths, marks }] as printed; parts: [{ path, marks }]
// in the paper's order. A label is taken as printed where it names a part. A
// scheme can misprint one (1(f)(ii) for 1(g)(ii), 9(b)(ii) twice) or print a
// finer or coarser one than the paper: such entries take the parts left without
// an answer at their place in the order, only where both are equally many and no
// marks disagree; else the unlettered part they stand under ("2(a)(i)" where the
// paper has 2(a)). placed: the entries not linked as printed.
export function alignEntries(entries, parts) {
  const known = new Map(parts.map((part, index) => [part.path, index]));
  const leaf = (index) => !parts.some((other) => other.path.startsWith(parts[index].path ? parts[index].path + "/" : "") && other !== parts[index]);
  const result = entries.map((entry) => entry.paths.filter((path) => known.has(path)));
  const placed = new Set(), answered = new Set(), sound = [];
  entries.forEach((entry, at) => {
    const own = result[at];
    sound[at] = own.length > 0 && own.every((path) => leaf(known.get(path)) && !answered.has(path));
    for (const path of own) if (leaf(known.get(path))) answered.add(path);
  });
  const open = () => parts.map((part, index) => index).filter((index) => leaf(index) && !answered.has(parts[index].path));
  const agree = (at, index) => entries[at].marks == null || parts[index].marks == null || entries[at].marks === parts[index].marks;
  const place = (at, index) => {
    result[at] = [parts[index].path]; answered.add(parts[index].path); sound[at] = true; placed.add(at);
  };
  for (let at = 0; at < entries.length; at++) {
    if (sound[at]) continue;
    let end = at;
    while (end + 1 < entries.length && !sound[end + 1]) end++;
    const from = at ? Math.max(...result[at - 1].map((path) => known.get(path))) : -1,
      to = end + 1 < entries.length ? Math.min(...result[end + 1].map((path) => known.get(path))) : parts.length;
    const free = open().filter((index) => index > from && index < to);
    if (free.length === end - at + 1 && free.every((index, offset) => agree(at + offset, index)))
      free.forEach((index, offset) => place(at + offset, index));
    at = end;
  }
  // One label repeated moves those after it: 3(d), 3(d), 3(e) for 3(d), 3(e), 3(f).
  const leaves = parts.map((part, index) => index).filter(leaf);
  if (sound.includes(false) && open().length && entries.length === leaves.length && entries.every((entry, at) => entry.paths.length === 1 && agree(at, leaves[at])) &&
      entries.every((entry) => entry.marks != null) && leaves.every((index) => parts[index].marks != null) &&
      entries.filter((entry, at) => entry.paths[0] === parts[leaves[at]].path).length * 2 >= entries.length)
    leaves.forEach((index, at) => { if (entries[at].paths[0] !== parts[index].path) placed.add(at); result[at] = [parts[index].path]; });
  // A scheme that letters its parts otherwise, 6(a) to 6(e) for 6(a), 6(b)(i) to
  // (iii) and 6(c), has labels the paper lacks; its marks, in order, are the paper's.
  else if (entries.length === leaves.length && result.some((own) => !own.length) &&
      entries.every((entry, at) => entry.paths.length === 1 && entry.marks != null && entry.marks === parts[leaves[at]].marks))
    leaves.forEach((index, at) => { if (entries[at].paths[0] !== parts[index].path) placed.add(at); result[at] = [parts[index].path]; });
  entries.forEach((entry, at) => {
    if (result[at].length) return;
    for (const path of entry.paths) {
      let above = path;
      while (above && !known.has(above)) above = above.split("/").slice(0, -1).join("/");
      if (known.has(above) && leaf(known.get(above))) { result[at] = [...new Set([...result[at], above])]; placed.add(at); }
    }
  });
  return { paths: result, placed };
}

// Link every entry of this importer's schemes for a paper to the parts of the
// question readings that can be shown (draft or approved). Returns the labels
// that matched no part; `placed`, when given, receives the labels linked to
// another part than they print.
export function linkSchemeEntries(db, paperId, schemeId = null, placed = []) {
  const questions = new Map();
  for (const [entryId, label, scheme, marks] of values(db, `SELECT m.id, m.printed_label, m.scheme_id, m.maximum_marks FROM mark_entry m
      JOIN mark_scheme ms ON ms.id=m.scheme_id JOIN extraction_run er ON er.id=ms.extraction_run_id
      JOIN paper_document pd ON pd.document_id=er.document_id
      WHERE pd.paper_id=? AND er.importer_name=? AND (? IS NULL OR m.scheme_id=?) ORDER BY m.scheme_id, m.position`,
      [paperId, SCHEME_IMPORTER, schemeId, schemeId])) {
    const targets = labelPaths(label), key = scheme + ":" + (targets[0]?.question ?? "");
    if (!questions.has(key)) questions.set(key, { question: targets[0]?.question, entries: [] });
    questions.get(key).entries.push({ id: entryId, label, marks, paths: targets.map((target) => target.path) });
  }
  const linked = new Set(), all = [];
  for (const { question, entries } of questions.values()) {
    all.push(...entries);
    const revisions = new Map();
    for (const [revision, part, path, marks] of question == null ? [] : values(db, `SELECT r.id, p.id, p.part_path, p.maximum_marks FROM question q
        JOIN question_revision r ON r.question_id=q.id JOIN question_part p ON p.revision_id=r.id
        WHERE q.paper_id=? AND q.printed_label=? AND r.review_state IN ('draft','approved') ORDER BY r.id, p.id`, [paperId, question])) {
      if (!revisions.has(revision)) revisions.set(revision, []);
      revisions.get(revision).push({ id: part, path, marks });
    }
    for (const parts of revisions.values()) {
      const aligned = alignEntries(entries, parts), ids = new Map(parts.map((part) => [part.path, part.id]));
      entries.forEach((entry, at) => {
        for (const path of aligned.paths[at]) {
          linked.add(entry.id);
          db.run("INSERT OR IGNORE INTO part_mark_entry (part_id, entry_id, review_state) VALUES (?, ?, 'proposed')", [ids.get(path), entry.id]);
        }
        const note = aligned.placed.has(at) && `${entry.label} → ${question}${aligned.paths[at][0].split("/").filter(Boolean).map((step) => `(${step})`).join("")}`;
        if (note && !placed.includes(note)) placed.push(note);
      });
    }
  }
  return all.filter((entry) => !linked.has(entry.id)).map((entry) => entry.label);
}

// A paper just added takes the mark scheme kept without one under exactly its
// identity, so not one for HL and SL together (../misfiled.js separates a scheme from a paper that is not its own).
export function joinWaitingSchemes(db, documentId, paperId) {
  const waiting = values(db, `SELECT DISTINCT o.document_id FROM document_identity i JOIN document_identity o
      USING (awarding_body, syllabus_code, exam_year, series_code, component, variant, language)
      JOIN document d ON d.id=o.document_id
    WHERE i.document_id=? AND d.kind='mark_scheme' AND NOT EXISTS (SELECT 1 FROM paper_document WHERE document_id=o.document_id)`, [documentId]);
  if (waiting.length !== 1) return;
  attachScheme(db, waiting[0][0], paperId);
}
function attachScheme(db, documentId, paperId) {
  db.run("INSERT INTO paper_document (paper_id, document_id) VALUES (?, ?)", [paperId, documentId]);
  linkSchemeEntries(db, paperId);
}

// Schemes without a paper whose own paper is already in the library and has
// none: one scheme, one paper, exactly one identity. → [{ document, paper, path }]
export function waitingSchemes(db) {
  const pairs = values(db, `WITH waiting AS MATERIALIZED (SELECT d.id, l.relative_path FROM document d JOIN local_file l ON l.id=d.file_id
      WHERE d.kind='mark_scheme' AND NOT EXISTS (SELECT 1 FROM paper_document WHERE document_id=d.id))
    SELECT DISTINCT w.id, pd.paper_id, w.relative_path FROM waiting w CROSS JOIN document_identity i ON i.document_id=w.id
      JOIN document_identity o USING (awarding_body, syllabus_code, exam_year, series_code, component, variant, language)
      JOIN document q ON q.id=o.document_id AND q.kind='question_paper' JOIN paper_document pd ON pd.document_id=q.id
    WHERE NOT EXISTS (SELECT 1 FROM paper_document s JOIN document m ON m.id=s.document_id WHERE s.paper_id=pd.paper_id AND m.kind='mark_scheme')
    ORDER BY w.id`);
  const once = (at, value) => pairs.filter((pair) => pair[at] === value).length === 1;
  return pairs.filter(([document, paper]) => once(0, document) && once(1, paper)).map(([document, paper, path]) => ({ document, paper, path }));
}
export function joinStoredSchemes(db) {
  const joined = waitingSchemes(db);
  for (const { document, paper } of joined) attachScheme(db, document, paper);
  return joined;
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
function levelEntries(db, papers, levels, total) {
  const own = ({ question, path }) => values(db, `SELECT p.maximum_marks FROM question q JOIN question_revision r ON r.question_id=q.id
      JOIN question_part p ON p.revision_id=r.id AND p.part_path=? WHERE q.paper_id IN (SELECT value FROM json_each(?)) AND q.printed_label=?
      AND r.review_state IN ('draft','approved') AND p.maximum_marks IS NOT NULL`, [path, JSON.stringify(papers), question])[0]?.[0] ?? null;
  const share = (tables) => {
    const top = tables.length === 1 ? tables[0].bands.reduce((best, band) => (band.min > best.min ? band : best)) : null;
    if (!total || !top || top.max != null) return null;
    for (let count = total; count >= 1; count--)
      if (total % count === 0 && total / count > top.min) return total / count;
    return null;
  };
  const scoped = levels.flatMap((table) => (table.scope ?? []).map((label) => [label, [table]]));
  const targets = scoped.length ? scoped : values(db, `SELECT DISTINCT q.printed_label FROM question q
      JOIN question_revision r ON r.question_id=q.id WHERE q.paper_id IN (SELECT value FROM json_each(?)) AND r.review_state IN ('draft','approved')
      ORDER BY CAST(q.printed_label AS INTEGER), q.printed_label`, [JSON.stringify(papers)]).map(([label]) => [label, levels]);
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
// one. papers: the IDs of those it answers, two for an IB scheme of HL and SL;
// an entry is unlinked when none has its question. Refuses when a person has approved or rejected any of its links.
// outside: a declared scope had ruled this scheme out of every later change.
export function saveSchemeEntries(db, documentId, papers, scheme, startedAt, outside = false) {
  const prior = values(db, "SELECT id FROM extraction_run WHERE document_id=? AND importer_name=?", [documentId, SCHEME_IMPORTER]).map(([id]) => id);
  // A reading that leaves the stored one as it is, links and all, is undone and
  // only noted beside the stored run (reading-same.js).
  const stored = prior.length === 1 && hasSame(db) ? schemeState(db, prior[0]) : null;
  if (stored) db.run("SAVEPOINT scheme_same");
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
  const reading = stored && values(db, "SELECT components_json, configuration_json FROM extraction_run WHERE id=?", [runId])[0];
  db.run("INSERT INTO mark_scheme (extraction_run_id, general_guidance, structure_json) VALUES (?, ?, ?)",
    [runId, scheme.general_guidance ?? null, JSON.stringify(scheme.structure ?? {})]);
  const schemeId = values(db, "SELECT last_insert_rowid()")[0][0];
  if (levelsOnly(scheme)) scheme = { ...scheme, entries: levelEntries(db, papers, scheme.structure.levels, scheme.structure.printed_maximum) };
  scheme.entries.forEach((entry, position) => {
    if (!labelPath(entry.label)) throw new Error("Unexpected question label in answer row " + (position + 1) + ".");
    const marks = Number.isSafeInteger(entry.marks) && entry.marks >= 0 ? entry.marks : null;
    db.run(`INSERT INTO mark_entry (scheme_id, position, printed_label, maximum_marks, answer_text, guidance_text, rules_json)
      VALUES (?, ?, ?, ?, ?, ?, ?)`, [schemeId, position, entry.label, marks, entry.answer ?? null, entry.guidance ?? null,
      JSON.stringify(entry.rules ?? {})]);
  });
  const changed = change && recordSchemeChange(db, runId, change);
  const placed = [], unlinked = papers.map((paperId) => linkSchemeEntries(db, paperId, schemeId, placed))
    .reduce((left, other) => left.filter((label) => other.includes(label)));
  const choicesOnly = scheme.entries.every((entry) => entry.rules?.kind === "choice");
  const diagnostics = unlinked.length ? [{ code: "unlinked_scheme_entries", message: "No question part for " + unlinked.join(", ") }] : [];
  if (placed.length) diagnostics.push({ code: "scheme_entries_linked_by_place", message: "Linked by their place, not the printed label: " + placed.join(", ") });
  diagnostics.push(...glyphReviewDiagnostics(scheme.glyphs));
  if (!choicesOnly) diagnostics.push({ code: "marking_logic_not_interpreted", message: "Written marking groups are captured; scoring logic needs review." });
  db.run("UPDATE extraction_run SET state=?, diagnostics_json=? WHERE id=?",
    [choicesOnly && !unlinked.length ? "succeeded" : "needs_review", JSON.stringify(diagnostics), runId]);
  const linked = values(db, `SELECT count(DISTINCT pm.entry_id) FROM part_mark_entry pm JOIN mark_entry m ON m.id=pm.entry_id
    WHERE m.scheme_id=?`, [schemeId])[0][0];
  if (stored) {
    const same = changed && !changed.parts.length && stored === schemeState(db, runId);
    if (same) db.run("ROLLBACK TO scheme_same");
    db.run("RELEASE scheme_same");
    if (same) {
      noteSame(db, prior[0], "", sameNote({ components_json: reading[0], configuration_json: reading[1] }, changed));
      return { entries: scheme.entries.length, linked, unlinked, same: true };
    }
  }
  return { entries: scheme.entries.length, linked, unlinked };
}
// What a scheme's run holds beside its reading: its state, diagnostics and links to question parts.
const schemeState = (db, run) => JSON.stringify([values(db, "SELECT state, diagnostics_json FROM extraction_run WHERE id=?", [run]),
  values(db, `SELECT m.position, pm.part_id, pm.review_state FROM mark_scheme ms JOIN mark_entry m ON m.scheme_id=ms.id
    JOIN part_mark_entry pm ON pm.entry_id=m.id WHERE ms.extraction_run_id=? ORDER BY m.position, pm.part_id`, [run])]);
