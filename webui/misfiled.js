// Documents stored under an identity that is not theirs: which they are, and
// what a save changes for them (library-worker.js misfiled, refile; the files
// move in library-storage.js refileOriginals). A record a person has worked on
// is left as it is and named, never changed.
import { paperKey } from "./ui.js";
import { isPaperMaterial, parseFileName } from "./whiskers/identification.js";
import { isReading } from "./whiskers/ib-identification.js";
import { maybeFlawed } from "./whiskers/known-flaws.js";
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
// (scheme-links.js joinWaitingSchemes). Text booklets of reading comprehension,
// which belong to no paper record, go there too. through: only papers with an
// original added after that one, and booklets added after it.
export function readingPapers(db, through = 0) {
  const place = (path) => path.replace(/_([HSB]P2)(?=[_.])/, "_$1_RE");
  const papers = new Map();
  for (const [id, path, sha256, document, kind, text, paper] of rows(db, `SELECT l.id, l.relative_path, l.sha256, d.id, d.kind, d.metadata_json, pd.paper_id
      FROM ${through ? `(SELECT DISTINCT x.paper_id FROM local_file n CROSS JOIN document y ON y.file_id=n.id CROSS JOIN paper_document x ON x.document_id=y.id WHERE n.id>?) later
        CROSS JOIN paper_document pd ON pd.paper_id=later.paper_id CROSS JOIN document d ON d.id=pd.document_id CROSS JOIN local_file l ON l.id=d.file_id`
        : "local_file l JOIN document d ON d.file_id=l.id JOIN paper_document pd ON pd.document_id=d.id"}
      WHERE l.relative_path GLOB 'IBO/*_[qm][ps]_?P2*' AND l.relative_path NOT GLOB '*P2_TZ*' AND l.relative_path NOT GLOB '*P2_RE*'`, through ? [through] : [])) {
    if (!papers.has(paper)) papers.set(paper, []);
    const metadata = { ...JSON.parse(text || "{}"), variant_option: null };
    papers.get(paper).push({ id, path, sha256, document, paper, kind, skill: isReading(metadata) ? "reading" : skill(metadata) === "listening" ? "listening" : null,
      to: place(path) });
  }
  const booklets = rows(db, `SELECT l.id, l.relative_path, l.sha256, d.id, d.metadata_json FROM local_file l ${through ? "CROSS" : ""} JOIN document d ON d.file_id=l.id
      WHERE l.id>? AND d.kind='resource' AND l.relative_path GLOB 'IBO/*_resource_?P2*' AND l.relative_path NOT GLOB '*P2_TZ*' AND l.relative_path NOT GLOB '*P2_RE*'
      AND NOT EXISTS (SELECT 1 FROM paper_document WHERE document_id=d.id)`, [through])
    .filter(([, , , , text]) => isReading(JSON.parse(text || "{}")))
    .map(([id, path, sha256, document]) => ({ id, path, sha256, document, to: place(path) }));
  const move = ({ id, path, sha256, to, document }, paper, detach = []) => ({ id, path, sha256, to, reading: { document, paper }, detach });
  return [...booklets.map((each) => move(each, null)), ...[...papers].flatMap(([paper, documents]) => {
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
  })];
}

// IB papers kept under a language alone ("Russian"), which is no subject: the
// cover's name left out the course. The moves that would take each document to a
// course the library has that year, with the paper's place in it free. Which
// course, only the cover read again says (materialMoves), never the filename.
export function languageCourses(db) {
  return rows(db, `SELECT l.id, l.relative_path, l.sha256, d.id, d.original_filename, pe.paper_id, s.code, c.code, c.title, ce.id
      FROM syllabus s CROSS JOIN syllabus c ON c.awarding_body='IB' AND c.code IN (s.code || 'A1', s.code || 'A2', s.code || 'B')
      CROSS JOIN syllabus_edition e ON e.syllabus_id=s.id JOIN paper_entry pe ON pe.edition_id=e.id
      JOIN syllabus_edition ce ON ce.syllabus_id=c.id AND ce.first_exam_year=e.first_exam_year AND ce.last_exam_year=e.last_exam_year
      JOIN paper_document pd ON pd.paper_id=pe.paper_id JOIN document d ON d.id=pd.document_id JOIN local_file l ON l.id=d.file_id
      WHERE s.awarding_body='IB' AND NOT EXISTS (SELECT 1 FROM paper_entry t WHERE t.edition_id=ce.id AND t.exam_year=pe.exam_year
        AND t.series_code=pe.series_code AND t.component_code=pe.component_code AND t.variant_code=pe.variant_code AND t.language=pe.language)`)
    .map(([id, path, sha256, document, name, paper, from, code, title, edition]) => ({ name, move: { id, path, sha256,
      to: path.replace("IBO/" + from + "/", "IBO/" + code + "/").replace("/" + from + "_", "/" + code + "_"), course: { document, paper, from, code, title, edition } } }))
    .filter(({ move }) => move.to !== move.path);
}

// Cambridge mark schemes whose filename names no one paper ("0625_s03_ms_1+2+3"):
// an earlier identification filed a session's schemes, printed in one file, under
// the first of its papers. Whether a file is such a one its covers say
// (whiskers/bundled-papers.js).
const severalNamed = (db, from, params) => rows(db, `SELECT l.id, l.relative_path, l.sha256, d.original_filename FROM ${from}
    WHERE d.kind='mark_scheme' AND l.relative_path GLOB 'Cambridge/*_ms_*' AND d.original_filename GLOB '*_ms*'`, params)
  .filter(([, , , name]) => !parseFileName(name)?.paper)
  .map(([id, path, sha256, name]) => ({ id, path, sha256, name, bundle: true }));

// Takes a file of several schemes out of the library: it goes back to import/,
// where it is opened and each scheme filed under its own paper.
function release(db, document) {
  const runs = "(SELECT id FROM extraction_run WHERE document_id=?)", schemes = `(SELECT id FROM mark_scheme WHERE extraction_run_id IN ${runs})`;
  const entries = `(SELECT id FROM mark_entry WHERE scheme_id IN ${schemes})`, file = rows(db, "SELECT file_id FROM document WHERE id=?", [document])[0][0];
  for (const table of ["part_mark_entry", "mark_entry_source"]) db.run(`DELETE FROM ${table} WHERE entry_id IN ${entries}`, [document]);
  db.run(`DELETE FROM mark_entry WHERE scheme_id IN ${schemes}`, [document]);
  db.run(`DELETE FROM mark_scheme WHERE extraction_run_id IN ${runs}`, [document]);
  const tables = new Set(rows(db, "SELECT name FROM sqlite_schema WHERE type='table'").flat());
  for (const table of ["extraction_run", "whiskers_job", "paper_document", "series_document", "document_cover_code", "source_region", "document_page", "document_identity", "document_occurrence"])
    if (tables.has(table)) db.run(`DELETE FROM ${table} WHERE document_id=?`, [document]);
  db.run("DELETE FROM document WHERE id=?", [document]);
  db.run("DELETE FROM local_file WHERE id=?", [file]);
}

// Question papers whose filename does not call them one, so that what the cover
// prints decides, and pre-release material, which a notice about it can pass
// for: read again when identification changes. So are languageCourses
// (course) and threshold sheets under an identity some cover misprints (flaw).
// through, again: of the others, only originals added after that one, and these, by ID.
// Courses come first, the rest in the order they were added.
export function namedOtherwise(db, { through = 0, again = [] } = {}) {
  const from = through ? "(SELECT id FROM local_file WHERE id>? UNION SELECT value FROM json_each(?)) n CROSS JOIN local_file l ON l.id=n.id CROSS JOIN document d ON d.file_id=l.id" : "document d JOIN local_file l ON l.id=d.file_id";
  const params = through ? [through, JSON.stringify(again)] : [];
  const courses = new Map(languageCourses(db).map(({ name, move: { id, path, sha256 } }) => [id, { id, path, sha256, name, course: true }]));
  const flawed = rows(db, `SELECT l.id, l.relative_path, l.sha256, d.original_filename, d.metadata_json FROM ${from}
      WHERE d.kind='grade_threshold' AND d.metadata_json IS NOT NULL`, params)
    .filter(([, , , , text]) => maybeFlawed(JSON.parse(text))).map(([id, path, sha256, name]) => ({ id, path, sha256, name, flaw: true }));
  return [...courses.values(), ...[...flawed, ...severalNamed(db, from, params), ...rows(db, `SELECT l.id, l.relative_path, l.sha256, d.original_filename FROM ${from}
      WHERE d.kind IN ('question_paper', 'pre_release_material') AND l.relative_path GLOB 'Cambridge/*' AND l.media_type='application/pdf'`, params)
    .filter(([, , , name]) => parseFileName(name)?.type !== "qp")
    .map(([id, path, sha256, name]) => ({ id, path, sha256, name }))].sort((a, b) => a.id - b.id)];
}

// What those found to be material of their paper become. found: [{ id, sha256,
// kind, metadata }], as identified now. The rest of the identity must be the one
// stored. held: those left alone, with the reason.
export function materialMoves(db, found) {
  const moves = [], held = [], courses = found.some(({ course }) => course) ? languageCourses(db).map(({ move }) => move) : [];
  // The course its cover prints, the rest of the identity as stored.
  const course = ({ id, sha256, metadata }) => courses.find((move) => move.id === id && move.sha256 === sha256 && metadata?.syllabus?.length === 1 && move.course.code === metadata.syllabus[0] &&
    rows(db, `SELECT 1 FROM paper_entry WHERE paper_id=? AND exam_year=? AND series_code=? AND component_code=?`,
      [move.course.paper, 2000 + Number(metadata.year), metadata.session, metadata.paper]).length);
  const confirmed = new Map(found.filter((each) => each.course).map((each) => [each.id, course(each)]));
  for (const { id, sha256, kind, metadata, course: language, flaw, bundle } of found) {
    if (bundle) {
      const [stored] = rows(db, `SELECT l.relative_path, d.id, d.original_filename FROM local_file l JOIN document d ON d.file_id=l.id
        WHERE l.id=? AND l.sha256=? AND d.kind='mark_scheme'`, [id, sha256]);
      if (!stored) continue;
      const [path, document, name] = stored;
      if (!separable(db, document) || rows(db, "SELECT 1 FROM human_correction WHERE document_id=?", [document]).length) { held.push({ path, reason: "Its answers carry a person's or an LLM's work." }); continue; }
      moves.push({ id, path, sha256, released: { document, name, papers: rows(db, "SELECT paper_id FROM paper_document WHERE document_id=?", [document]).flat() } });
      continue;
    }
    if (flaw) {
      // A threshold sheet belongs to its series alone: only year and session change.
      const [stored] = rows(db, `SELECT l.relative_path, d.id, d.metadata_json FROM local_file l JOIN document d ON d.file_id=l.id
        WHERE l.id=? AND l.sha256=? AND d.kind='grade_threshold'`, [id, sha256]);
      if (!stored || kind !== "grade_threshold") continue;
      const [path, document, text] = stored, before = JSON.parse(text), { session, year } = metadata;
      if (JSON.stringify(before.syllabus) !== JSON.stringify(metadata.syllabus) || (before.session === session && before.year === year)) continue;
      const to = path.replace(`/${2000 + Number(before.year)}/`, `/${2000 + Number(year)}/`).replace(`_${before.session}${before.year}_`, `_${session}${year}_`);
      if (to !== path) moves.push({ id, path, sha256, to, series: { document, from: [before.session, before.year], session, year } });
      continue;
    }
    if (language) {
      const move = confirmed.get(id);
      // Its paper moves whole, or not at all.
      if (move && courses.every((other) => other.course.paper !== move.course.paper || confirmed.get(other.id)?.course.code === move.course.code)) moves.push(move);
      else held.push({ path: rows(db, "SELECT relative_path FROM local_file WHERE id=?", [id])[0]?.[0], reason: "The covers of its paper do not name one course." });
      continue;
    }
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
  const materials = moves.filter(({ material }) => material), series = moves.filter((move) => move.series);
  // Weighed again on this file: work a person has done since keeps the record.
  const now = materialMoves(db, materials.map(({ id, sha256, material }) => ({ id, sha256, kind: material.kind,
    metadata: { ...JSON.parse(rows(db, "SELECT metadata_json FROM document WHERE id=?", [material.document])[0]?.[0] ?? "{}"), type: material.type } })));
  if (JSON.stringify(now.moves) !== JSON.stringify(materials)) changed();
  const released = moves.filter((move) => move.released);
  if (released.length && JSON.stringify(materialMoves(db, released.map(({ id, sha256 }) => ({ id, sha256, bundle: true }))).moves) !== JSON.stringify(released)) changed();
  const courses = moves.some(({ course }) => course) ? languageCourses(db).map(({ move }) => JSON.stringify(move)) : [];
  if (!moves.every((move) => !move.course || courses.includes(JSON.stringify(move)))) changed();
  if (series.length && JSON.stringify(materialMoves(db, series.map(({ id, sha256, series: { document, session, year } }) => ({ id, sha256, kind: "grade_threshold", flaw: true,
    metadata: { ...JSON.parse(rows(db, "SELECT metadata_json FROM document WHERE id=?", [document])[0]?.[0] ?? "{}"), session, year } }))).moves) !== JSON.stringify(series)) changed();
  const papers = [...new Set(moves.flatMap(({ material, reading, course, detach, released }) => [material?.paper, reading?.paper, course?.paper, ...(released?.papers ?? []),
    ...rows(db, "SELECT paper_id FROM paper_document WHERE document_id IN (SELECT value FROM json_each(?))", [JSON.stringify(detach ?? [])]).flat()]).filter((id) => id != null))];
  const keys = keysOf(db, papers);
  const questions = materials.flatMap(({ material }) => material.questions);
  const removedFigures = questions.length ? pruneRevisions(db, { revisions: [], removedQuestions: questions }) : [];
  db.run("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE");
  for (const { released } of moves) if (released) release(db, released.document);
  for (const { id, path, sha256, to, reading, course, series: dated, material, detach } of moves) {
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
    if (dated) {
      db.run("UPDATE document_identity SET exam_year=?, series_code=? WHERE document_id=? AND exam_year=? AND series_code=?",
        [2000 + Number(dated.year), dated.session, dated.document, 2000 + Number(dated.from[1]), dated.from[0]]);
      db.run("UPDATE document SET metadata_json=json_set(metadata_json, '$.session', ?, '$.year', ?) WHERE id=?", [dated.session, dated.year, dated.document]);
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
    ...moves.flatMap(({ detach, released: gone }) => [...(detach ?? []), ...(gone ? [gone.document] : [])]), ...joined.map(({ document }) => document)])];
  return { scope: { documents, papers: [...new Set([...papers, ...joined.map(({ paper }) => paper)])], vacated: keys.filter((key) => !kept.has(key)) }, removedFigures };
}
