// Documents stored under an identity that is not theirs: which they are, and
// what a save changes for them (library-worker.js misfiled, refile; the files
// move in library-storage.js refileOriginals). A record a person has worked on
// is left as it is and named, never changed.
import { paperKey } from "./ui.js";
import { isPaperMaterial, parseFileName } from "./whiskers/identification.js";
import { isReading, parseIbFileName, subjectCode } from "./whiskers/ib-identification.js";
import { joinStoredSchemes } from "./whiskers/scheme-links.js";
import { pruneRevisions, removableQuestions } from "./whiskers/reconciliation.js";

const rows = (db, sql, params) => db.exec(sql, params)[0]?.values ?? [];
const skill = (metadata) => /^(reading|listening) comprehension\b/.exec(metadata.booklet ?? "")?.[1];

// Whether a scheme can leave its paper: no person has reviewed its answers or aligned it.
const separable = (db, scheme) => !rows(db, `SELECT 1 FROM mark_scheme ms JOIN extraction_run er ON er.id=ms.extraction_run_id
  WHERE er.document_id=? AND (EXISTS (SELECT 1 FROM mark_scheme_alignment a WHERE a.scheme_id=ms.id) OR
    EXISTS (SELECT 1 FROM mark_entry m JOIN part_mark_entry pm ON pm.entry_id=m.id
      WHERE m.scheme_id=ms.id AND pm.review_state<>'proposed'))`, [scheme]).length;

// IB reading comprehension papers and their schemes kept under the plain Paper 2,
// which is listening comprehension's: where each goes (ib-identification.js
// paperVariant "RE"). A paper whose place as a reading paper is taken stays.
// Where the question paper is on one skill and its scheme on the other, the
// scheme also leaves the paper (detach) and waits for its own
// (scheme-links.js joinWaitingSchemes).
export function readingPapers(db) {
  const papers = new Map();
  for (const [id, path, sha256, document, kind, text, paper] of rows(db, `SELECT l.id, l.relative_path, l.sha256, d.id, d.kind, d.metadata_json, pd.paper_id
      FROM local_file l JOIN document d ON d.file_id=l.id JOIN paper_document pd ON pd.document_id=d.id
      WHERE l.relative_path GLOB 'IBO/*_[qm][ps]_?P2*' AND l.relative_path NOT GLOB '*P2_TZ*' AND l.relative_path NOT GLOB '*P2_RE*'`)) {
    if (!papers.has(paper)) papers.set(paper, []);
    const metadata = { ...JSON.parse(text || "{}"), variant_option: null };
    papers.get(paper).push({ id, path, sha256, document, paper, kind, skill: isReading(metadata) ? "reading" : skill(metadata) === "listening" ? "listening" : null,
      to: path.replace(/_([HSB]P2)(?=[_.])/, "_$1_RE") });
  }
  const move = ({ id, path, sha256, to, document }, paper, detach = []) => ({ id, path, sha256, to, reading: { document, paper }, detach });
  return [...papers].flatMap(([paper, documents]) => {
    const reading = documents.filter((each) => each.skill === "reading"), listening = documents.filter((each) => each.skill === "listening");
    if (!reading.length || reading.length + listening.length < documents.length) return [];
    const question = documents.filter(({ kind }) => kind === "question_paper");
    // Its schemes on the other skill, which are not this paper's.
    const others = question[0]?.skill === "reading" ? listening : reading;
    if (listening.length && (question.length !== 1 || others.some(({ kind, document }) => kind !== "mark_scheme" || !separable(db, document)))) return [];
    if (listening.length && others === reading) return reading.map((each) => move(each, null, [each.document]));
    if (rows(db, `SELECT 1 FROM paper_entry a JOIN paper_entry b USING (edition_id, exam_year, series_code, component_code, language)
      WHERE a.paper_id=? AND a.variant_code='' AND b.variant_code='RE'`, [paper]).length) return [];
    return reading.map((each) => move(each, paper, listening.map(({ document }) => document)));
  });
}

// IB papers kept under a language alone ("Russian"), which is no subject: the
// cover left out the course. They go to the course their documents' filenames
// name, where the library has it that year and the paper's place in it is free.
export function languageCourses(db) {
  const papers = new Map();
  for (const [id, path, sha256, document, name, paper, code, course, title, edition] of rows(db, `SELECT l.id, l.relative_path, l.sha256, d.id, d.original_filename,
        pe.paper_id, s.code, c.code, c.title, ce.id
      FROM syllabus s CROSS JOIN syllabus c ON c.awarding_body='IB' AND c.code IN (s.code || 'A1', s.code || 'A2', s.code || 'B')
      CROSS JOIN syllabus_edition e ON e.syllabus_id=s.id JOIN paper_entry pe ON pe.edition_id=e.id
      JOIN syllabus_edition ce ON ce.syllabus_id=c.id AND ce.first_exam_year=e.first_exam_year AND ce.last_exam_year=e.last_exam_year
      JOIN paper_document pd ON pd.paper_id=pe.paper_id JOIN document d ON d.id=pd.document_id JOIN local_file l ON l.id=d.file_id
      WHERE s.awarding_body='IB' AND NOT EXISTS (SELECT 1 FROM paper_entry t WHERE t.edition_id=ce.id AND t.exam_year=pe.exam_year
        AND t.series_code=pe.series_code AND t.component_code=pe.component_code AND t.variant_code=pe.variant_code AND t.language=pe.language)`)) {
    const key = paper + " " + course;
    if (!papers.has(key)) papers.set(key, []);
    papers.get(key).push({ named: subjectCode(parseIbFileName(name ?? "")?.subject_name ?? "") === course,
      move: { id, path, sha256, to: path.replace("IBO/" + code + "/", "IBO/" + course + "/").replace("/" + code + "_", "/" + course + "_"), course: { document, paper, from: code, code: course, title, edition } } });
  }
  return [...papers.values()].filter((documents) => documents.every(({ named, move }) => named && move.to !== move.path))
    .flatMap((documents) => documents.map(({ move }) => move));
}

// Question papers whose filename does not call them one, so that what the cover
// prints decides, and pre-release material, which a notice about it can pass
// for: read again when identification changes.
export function namedOtherwise(db) {
  return rows(db, `SELECT l.id, l.relative_path, l.sha256, d.original_filename FROM local_file l JOIN document d ON d.file_id=l.id
      WHERE d.kind IN ('question_paper', 'pre_release_material') AND l.relative_path GLOB 'Cambridge/*' AND l.media_type='application/pdf' ORDER BY l.id`)
    .filter(([, , , name]) => parseFileName(name)?.type !== "qp")
    .map(([id, path, sha256, name]) => ({ id, path, sha256, name }));
}

// What those found to be material of their paper become. found: [{ id, sha256,
// kind, metadata }], as identified now. The rest of the identity must be the one
// stored. held: those left alone, with the reason.
export function materialMoves(db, found) {
  const moves = [], held = [];
  for (const { id, sha256, kind, metadata } of found) {
    const [stored] = rows(db, `SELECT l.relative_path, d.id, d.metadata_json, d.kind FROM local_file l JOIN document d ON d.file_id=l.id
      WHERE l.id=? AND l.sha256=? AND d.kind IN ('question_paper', 'pre_release_material')`, [id, sha256]);
    if (!stored || !isPaperMaterial(kind, metadata?.type)) continue;
    const [path, document, text, was] = stored, before = JSON.parse(text);
    const papers = rows(db, "SELECT paper_id FROM paper_document WHERE document_id=?", [document]).flat();
    const hold = (reason) => held.push({ path, reason });
    const same = ["syllabus", "session", "year", "paper", "timezone"].every((name) => JSON.stringify(before[name] ?? null) === JSON.stringify(metadata[name] ?? null));
    // A notice kept as the pre-release material it is about: it has no paper of its own.
    if (was === "pre_release_material") {
      if (kind !== "administrative_notice") continue;
      if (!same || metadata.syllabus.length !== 1 || !path.includes("_pm_") || papers.length) { hold("It cannot be told apart from the pre-release material."); continue; }
      moves.push({ id, path, sha256, to: path.replace("_pm_", "_notice_"), material: { document, paper: null, kind, type: metadata.type, questions: [] }, detach: [] });
      continue;
    }
    if (!same || metadata.syllabus.length !== 1 || !path.includes("_qp_")) { hold("Its cover names another paper than the one it is stored under."); continue; }
    if (papers.length !== 1) { hold("It is not linked to exactly one paper."); continue; }
    const [paper] = papers;
    const questions = removableQuestions(db, document, paper);
    const schemes = rows(db, `SELECT d.id FROM paper_document pd JOIN document d ON d.id=pd.document_id WHERE pd.paper_id=? AND d.kind='mark_scheme'`, [paper]).flat();
    if (!questions || rows(db, "SELECT 1 FROM mark_scheme_alignment WHERE paper_id=?", [paper]).length || !schemes.every((scheme) => separable(db, scheme))) {
      hold("Its questions or answers carry a person's or an LLM's work."); continue;
    }
    moves.push({ id, path, sha256, to: path.replace("_qp_", `_${metadata.type}_`),
      material: { document, paper, kind, type: metadata.type, questions }, detach: schemes });
  }
  return { moves, held };
}

const keysOf = (db, papers) => rows(db, `SELECT s.awarding_body, s.code, pe.exam_year, pe.series_code, pe.component_code, pe.variant_code, pe.language
    FROM paper_entry pe JOIN syllabus_edition e ON e.id=pe.edition_id JOIN syllabus s ON s.id=e.syllabus_id
    WHERE pe.paper_id IN (SELECT value FROM json_each(?))`, [JSON.stringify(papers)])
  .map(([board, code, year, series, component, variant, language]) => paperKey([board, code, year, series, component, variant, ...(language ? [language] : [])]));

// Save moves (misfiled, materialMoves) in an open private image. Returns
// { scope, removedFigures }: what the stored list must read again, and figure
// files nothing refers to any more.
export function saveMoves(db, moves) {
  const changed = () => { throw new Error("The library changed while this was being prepared. Try again."); };
  const materials = moves.filter(({ material }) => material);
  // Weighed again on this file: work a person has done since keeps the record.
  const now = materialMoves(db, materials.map(({ id, sha256, material }) => ({ id, sha256, kind: material.kind,
    metadata: { ...JSON.parse(rows(db, "SELECT metadata_json FROM document WHERE id=?", [material.document])[0]?.[0] ?? "{}"), type: material.type } })));
  if (JSON.stringify(now.moves) !== JSON.stringify(materials)) changed();
  const papers = [...new Set(moves.flatMap(({ material, reading, course, detach }) => [material?.paper, reading?.paper, course?.paper,
    ...rows(db, "SELECT paper_id FROM paper_document WHERE document_id IN (SELECT value FROM json_each(?))", [JSON.stringify(detach ?? [])]).flat()]).filter((id) => id != null))];
  const keys = keysOf(db, papers);
  const questions = materials.flatMap(({ material }) => material.questions);
  const removedFigures = questions.length ? pruneRevisions(db, { revisions: [], removedQuestions: questions }) : [];
  db.run("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE");
  for (const { id, path, sha256, to, reading, course, material, detach } of moves) {
    if (!to) continue; // A waiting scheme, joined below.
    if (!rows(db, "SELECT 1 FROM local_file WHERE id=? AND relative_path=? AND sha256=?", [id, path, sha256]).length) changed();
    db.run("UPDATE local_file SET relative_path=? WHERE id=?", [to, id]);
    for (const scheme of detach ?? []) {
      if (!separable(db, scheme)) changed();
      db.run(`DELETE FROM part_mark_entry WHERE entry_id IN (SELECT m.id FROM mark_entry m JOIN mark_scheme ms ON ms.id=m.scheme_id
        JOIN extraction_run er ON er.id=ms.extraction_run_id WHERE er.document_id=?)`, [scheme]);
      db.run("DELETE FROM paper_document WHERE document_id=?", [scheme]);
    }
    if (reading) {
      db.run("UPDATE document_identity SET variant='RE' WHERE document_id=? AND awarding_body='IB' AND variant=''", [reading.document]);
      db.run("UPDATE document SET metadata_json=json_set(metadata_json, '$.variant_option', 'RE') WHERE id=?", [reading.document]);
      if (reading.paper != null) db.run("UPDATE paper_entry SET variant_code='RE' WHERE paper_id=? AND variant_code=''", [reading.paper]);
    }
    if (course) {
      db.run("UPDATE document_identity SET syllabus_code=? WHERE document_id=? AND awarding_body='IB' AND syllabus_code=?", [course.code, course.document, course.from]);
      db.run("UPDATE document SET metadata_json=json_set(metadata_json, '$.syllabus', json_array(?), '$.subject_name', ?) WHERE id=?", [course.code, course.title, course.document]);
      db.run(`UPDATE paper_entry SET edition_id=? WHERE paper_id=? AND edition_id IN (SELECT e.id FROM syllabus_edition e JOIN syllabus s ON s.id=e.syllabus_id
        WHERE s.awarding_body='IB' AND s.code=?)`, [course.edition, course.paper, course.from]);
    }
    if (material) {
      const { document, paper, kind, type } = material;
      db.run("UPDATE document SET kind=?, metadata_json=json_set(metadata_json, '$.type', ?) WHERE id=?", [kind, type, document]);
      db.run("DELETE FROM resource_source WHERE resource_id IN (SELECT id FROM paper_resource WHERE paper_id=?)", [paper]);
      for (const table of ["paper_resource", "paper_document", "paper_entry"]) db.run(`DELETE FROM ${table} WHERE paper_id=?`, [paper]);
      db.run("DELETE FROM paper WHERE id=?", [paper]);
      if (rows(db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='whiskers_job'").length)
        db.run("DELETE FROM whiskers_job WHERE document_id=?", [document]);
    }
  }
  // A scheme just separated, or waiting since before, whose own paper is here.
  const joined = joinStoredSchemes(db);
  db.run("COMMIT");
  const kept = new Set(keysOf(db, papers));
  const documents = [...new Set([...rows(db, "SELECT id FROM document WHERE file_id IN (SELECT value FROM json_each(?))", [JSON.stringify(moves.filter(({ to }) => to).map(({ id }) => id))]).flat(),
    ...moves.flatMap(({ detach }) => detach ?? []), ...joined.map(({ document }) => document)])];
  return { scope: { documents, papers: [...new Set([...papers, ...joined.map(({ paper }) => paper)])], vacated: keys.filter((key) => !kept.has(key)) }, removedFigures };
}
