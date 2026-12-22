import { questionMarks, sharedMarks } from "./question-summary.js";
import { assessmentType, paperKey, seriesKey } from "./ui.js";
import { hasRightToLeft } from "./whiskers/bidi.js";

function rows(database, sql, params = []) {
  return database.exec(sql, params)[0]?.values ?? [];
}

const idList = ids => [...ids].filter(Number.isSafeInteger).join(",") || "NULL";

// Stored facts about a question's shown revision, as bits of question.flags,
// for the list filters (question-filters.js).
export const FLAGS = { figure: 1, chart: 2, maths: 4, chemistry: 8, choices: 16, llm: 32, rightToLeft: 64 };
// Drawn content read on first use (readContentFacts), as bits per revision.
export const CONTENT = { table: 1, response: 2 };

// Increment when readBank returns something different for the same library:
// libraries store its result (library-listing.js) and reuse it only at this number.
export const LIST_VERSION = 1;

// A scoped read (readBank with a scope) laid over a full view.
export function mergeBank(view, scoped) {
  const documents = new Set(scoped.scope.documents), papers = new Set(scoped.scope.papers);
  const order = key => Number(key.slice(6));
  return {
    documents: view.documents.filter(({ id }) => !documents.has(id)).concat(scoped.documents),
    questions: view.questions.filter(({ paper }) => !papers.has(paper)).concat(scoped.questions)
      .sort((a, b) => order(a.key) - order(b.key)),
    identities: new Set([...view.identities, ...scoped.identities]),
  };
}

// scope: { documents: [id…] } reads only those documents, the papers they
// belong to, those papers' other documents and questions. The page merges the
// result into its full view after a publish that changed only these.
// report: told { label, value, max } as each step of a full read starts.
export function readBank(database, scope, report) {
  const timings = [];
  let last = performance.now();
  const mark = step => { const now = performance.now(); timings.push(`${step} ${((now - last) / 1000).toFixed(1)} s`); last = now; };
  let reported = 0;
  const starting = label => { if (!scope) report?.({ label, value: reported++, max: 5 }); };
  starting("documents");
  let docs, papers, labelled;
  if (scope) {
    const linked = (column, other, list) => rows(database,
      `SELECT DISTINCT ${column} FROM paper_document WHERE ${other} IN (${list})`).map(([id]) => id);
    const first = idList(scope.documents);
    papers = idList(linked("paper_id", "document_id", first));
    docs = idList([...scope.documents, ...linked("document_id", "paper_id", papers)]);
    // Every paper a read document belongs to, for its labels only.
    labelled = idList(linked("paper_id", "document_id", docs));
  }
  const within = (column, keyword = "WHERE", list = docs) => scope ? ` ${keyword} ${column} IN (${list})` : "";
  const identities = new Map();
  // Banks made before translated papers have no language column: all originals.
  const language = (table, column) => rows(database, `PRAGMA table_info(${table})`).some(row => row[1] === "language") ? column : "''";
  for (const [id, board, code, title, year, series, component, variant, qualification, format, paperLanguage] of rows(database, `
    SELECT pe.paper_id, s.awarding_body, s.code, s.title, pe.exam_year, pe.series_code, pe.component_code, pe.variant_code, s.qualification, a.format_key,
      ${language("paper_entry", "pe.language")}
    FROM paper_entry pe JOIN syllabus_edition se ON se.id = pe.edition_id JOIN syllabus s ON s.id = se.syllabus_id
    LEFT JOIN assessment_format a ON a.id = pe.assessment_format_id
    ${within("pe.paper_id", "WHERE", labelled)}
    ORDER BY pe.paper_id, s.code
  `)) {
    if (!identities.has(id)) identities.set(id, []);
    // A translation's identity adds its language, so an original's key is unchanged.
    identities.get(id).push({ paper: [board, code, year, series, component, variant, ...(paperLanguage ? [paperLanguage] : [])], title, qualification, format });
  }

  const documents = new Map(rows(database, `
    SELECT d.id, d.kind, d.original_filename, f.sha256, f.byte_count, f.relative_path, f.media_type, d.metadata_json
    FROM document d JOIN local_file f ON f.id = d.file_id${within("d.id")}
  `).map(([id, kind, name, sha256, size, path, media_type, metadata]) => [id, {
    id, kind, name, sha256, size, path, media_type, identification: JSON.parse(metadata),
    origins: [], papers: [], series: [], placements: [], formats: [], saved: true,
  }]));
  const paperOriginals = new Map();
  for (const [paper, document] of rows(database, `SELECT paper_id, document_id FROM paper_document${within("document_id")} ORDER BY document_id`)) {
    const source = documents.get(document);
    if (source) {
      source.papers.push(...(identities.get(paper) ?? []).map(({ paper }) => paperKey(paper)));
      source.placements.push(...(identities.get(paper) ?? []).map(({ paper }) => paper.slice(0, 6)));
      source.formats.push(...(identities.get(paper) ?? []).map(({ format }) => format));
    }
    if (source?.kind === "question_paper" && !paperOriginals.has(paper)) paperOriginals.set(paper, source.sha256);
  }
  for (const [document, board, code, year, series] of rows(database, `
    SELECT sd.document_id, s.awarding_body, s.code, sd.exam_year, sd.series_code FROM series_document sd
    JOIN syllabus_edition se ON se.id = sd.edition_id JOIN syllabus s ON s.id = se.syllabus_id${within("sd.document_id")}
  `)) {
    documents.get(document)?.series.push(seriesKey([board, code, year, series]));
    documents.get(document)?.placements.push([board, code, year, series]);
  }
  for (const [document, board, code, first, last, version] of rows(database, `
    SELECT se.document_id, s.awarding_body, s.code, se.first_exam_year, se.last_exam_year, se.publication_version
    FROM syllabus_edition se JOIN syllabus s ON s.id=se.syllabus_id WHERE se.document_id IS NOT NULL${within("se.document_id", "AND")}
  `)) documents.get(document)?.placements.push([board, code, null, null, null, null, `${first}–${last} ${version}`.trim(), first, last]);
  const tables = new Set(rows(database, "SELECT name FROM sqlite_schema WHERE type='table'").map(([name]) => name));
  if (tables.has("document_identity")) {
    for (const [id, board, code, year, series, component, variant, identityLanguage] of rows(database, `SELECT document_id, awarding_body,
        syllabus_code, exam_year, series_code, component, variant, ${language("document_identity", "language")} FROM document_identity${within("document_id")}`)) {
      const source = documents.get(id);
      if (!source) continue;
      source.series.push(seriesKey([board, code, year, series]));
      if (component) source.papers.push(paperKey([board, code, year, series, component, variant, ...(identityLanguage ? [identityLanguage] : [])]));
      // An edition link supplies the syllabus document's scope; its printed
      // publication identity must not narrow that edition to a single session.
      if (!source.placements.some(p => p[6] && p[0] === board && p[1] === code)) {
        source.placements.push([board, code, year, series, component, variant]);
      }
    }
  }
  for (const source of documents.values()) {
    const placements = [...new Map(source.placements.map(p => {
      const normalized = Array.from({length: 9}, (_, i) => p[i] === '' || p[i] == null ? null : p[i]);
      return [JSON.stringify(normalized), normalized];
    })).values()];
    // Publication also records series membership for component originals.
    // Display their most specific placements, not another copy in a shared row.
    source.placements = placements.filter(p => p[6] || !placements.some(other =>
      other !== p && !other[6] && p.every((value, i) => value == null || value === other[i]) &&
      other.some((value, i) => value != null && p[i] == null)));
  }
  if (tables.has("document_occurrence")) {
    for (const [id, original_filename, source_path, container, member_path, identification] of rows(database,
      `SELECT document_id,original_filename,source_path,container_document_id,member_path,identification_json FROM document_occurrence${within("document_id")} ORDER BY id`)) {
      documents.get(id)?.origins.push({ original_filename, source_path, member_path,
        container_sha256: container == null ? undefined : documents.get(container)?.sha256 ?? (scope ? rows(database,
          "SELECT f.sha256 FROM document d JOIN local_file f ON f.id = d.file_id WHERE d.id = ?", [container])[0]?.[0] : undefined),
        identification: JSON.parse(identification) });
    }
  }
  starting("extraction records");
  const runColumns = new Set(rows(database, 'PRAGMA table_info(extraction_run)').map(row => row[1]));
  // Only the latest run per document is shown in full; skipping older runs'
  // diagnostics avoids reading every run's JSON when the library opens.
  for (const [id, runId, state, components, diagnostics, configuration, importer, version, profile, profileVersion] of rows(database, `
    SELECT er.document_id, er.id, er.state, ${runColumns.has('components_json') ? 'er.components_json' : "'{}'"},
      CASE WHEN latest.id IS NULL THEN '[]' ELSE er.diagnostics_json END,
      CASE WHEN latest.id IS NULL THEN '{}' ELSE er.configuration_json END,
      er.importer_name, er.importer_version, er.profile_key, er.profile_version
    FROM extraction_run er
    LEFT JOIN (SELECT max(id) AS id FROM extraction_run${within("document_id")} GROUP BY document_id) latest ON latest.id = er.id
    ${within("er.document_id")}
    ORDER BY er.id
  `)) {
    const source = documents.get(id);
    if (source) {
      source.runs ??= [];
      source.runs.push({ id: runId, state, importer, version, components: JSON.parse(components ?? '{}'),
        diagnostics: JSON.parse(diagnostics), configuration: JSON.parse(configuration),
        profile, profileVersion });
      Object.assign(source, { state });
    }
  }

  mark("documents and runs");
  starting("questions");
  // An LLM reading: a current revision from an AI derivation run, as the
  // Peep / LLM / Human switch offers it (library-worker.js interpretations).
  const llm = tables.has("derivation_run") ? `EXISTS (SELECT 1 FROM question_revision c
      JOIN derivation_run d ON d.id = c.derivation_run_id WHERE c.question_id = q.id
      AND d.producer_kind = 'ai' AND c.review_state NOT IN ('rejected', 'superseded'))` : "0";
  const questions = new Map(rows(database, `
    SELECT q.id, q.printed_label, q.paper_id, r.id, r.review_state, er.document_id, er.state,
           p.exam_year, p.series_code, p.maximum_marks, ${llm}
    FROM question q
    LEFT JOIN paper p ON p.id = q.paper_id
    LEFT JOIN question_revision r ON r.id = COALESCE(q.active_revision_id, (
      SELECT candidate.id FROM question_revision candidate
      WHERE candidate.question_id = q.id AND candidate.review_state IN ('approved', 'draft')
      ORDER BY candidate.review_state = 'approved' DESC, candidate.revision_number DESC LIMIT 1
    )) LEFT JOIN extraction_run er ON er.id = r.extraction_run_id
    ${within("q.paper_id", "WHERE", papers)}
    ORDER BY q.id
  `).map(([id, label, paper, revision, reviewState, document, runState, year, session, paperMarks, hasLlm]) => {
    const source = documents.get(document);
    return [id, {
      key: `saved:${id}`, label: label ?? id, paper, paperMarks, revision, document, reviewState, runState, flags: hasLlm ? FLAGS.llm : 0,
      entries: identities.get(paper) ?? (paper == null ? [] : [{ paper: [null, null, year, session, null, null] }]),
      origin: "saved", original: source?.kind === "question_paper" ? source.sha256 : paperOriginals.get(paper),
    }];
  }));
  mark("questions and readings");
  starting("question text");
  const activeRevisions = new Set([...questions.values()].map(({ revision }) => revision));
  // Read only the shown revisions, not every revision ever saved.
  const shown = JSON.stringify([...activeRevisions].filter(id => id != null));
  // Content facts ride on the same walk of block_part, so content_block rows
  // (and their large payloads) are never read: a captured figure is a block
  // with an asset (block_asset index), notation is content_math by block, read
  // by its canonical marker (native/formats.js), a chart is its native object.
  const indexes = new Set(rows(database, "SELECT name FROM sqlite_schema WHERE type='index'").map(([name]) => name));
  const figure = indexes.has("block_asset") ? "b.id IN (SELECT id FROM content_block WHERE asset_file_id IS NOT NULL)" : "0";
  const notation = tables.has("content_math") ? String.raw`(SELECT sum(DISTINCT CASE substr(ltrim(m.latex), 1, 4)
      WHEN '\ce{' THEN 2 WHEN '\pu{' THEN 0 ELSE 1 END) FROM content_math m WHERE m.block_id = b.id)` : "0";
  const chart = tables.has("native_object") ? "b.id IN (SELECT block_id FROM native_object WHERE format = 'chart')" : "0";
  const textByRevision = new Map();
  for (const [revision, text, hasFigure, maths, chemistry, hasChart] of rows(database, `
    SELECT revision_id, group_concat(plain_text, ' '), max(figure), max(notation & 1), max(notation & 2), max(chart) FROM (
      SELECT p.revision_id, b.plain_text, ${figure} AS figure, ${notation} AS notation, ${chart} AS chart
      FROM json_each(?) a
      JOIN question_part p ON p.revision_id = a.value
      JOIN content_block b ON b.part_id = p.id
      ORDER BY p.revision_id, p.id, b.choice_id, b.position, b.id
    ) GROUP BY revision_id
  `, [shown])) {
    textByRevision.set(revision, { text, flags: (hasFigure ? FLAGS.figure : 0) | (maths ? FLAGS.maths : 0) |
      (chemistry ? FLAGS.chemistry : 0) | (hasChart ? FLAGS.chart : 0) });
  }
  mark("text and content");
  starting("parts and marks");
  const parts = new Map();
  const roots = new Map();
  // Lettered options are recorded only for multiple-choice questions.
  for (const [id, revision, parent, marks, choices] of rows(database, `
    SELECT p.id, p.revision_id, p.parent_id, p.maximum_marks,
      EXISTS (SELECT 1 FROM question_choice c WHERE c.part_id = p.id) FROM json_each(?) a
    JOIN question_part p ON p.revision_id = a.value`, [shown])) {
    parts.set(id, { revision, parent, marks, choices, parts: [] });
  }
  for (const part of parts.values()) {
    if (part.parent != null) parts.get(part.parent)?.parts.push(part);
    else {
      if (!roots.has(part.revision)) roots.set(part.revision, []);
      roots.get(part.revision).push(part);
    }
  }
  // A printed section: a paper resource linked from the question's root part.
  const sectionByRevision = new Map(!tables.has("part_resource") ? [] : rows(database, `
    SELECT p.revision_id, q.paper_id, r.id, r.title, r.plain_text FROM part_resource x
    JOIN paper_resource r ON r.id = x.resource_id AND r.kind = 'section'
    JOIN question_part p ON p.id = x.part_id AND p.parent_id IS NULL
    JOIN question_revision qr ON qr.id = p.revision_id JOIN question q ON q.id = qr.question_id
    ${within("q.paper_id", "WHERE", papers)}
  `).filter(([revision]) => activeRevisions.has(revision)).map(([revision, paper, id, title, instruction]) =>
    [revision, { key: `${paper}:${title}`, id, title, instruction }]));
  // Parts answered on their own: those without subparts.
  const leaves = part => part.parts.length ? part.parts.reduce((sum, child) => sum + leaves(child), 0) : 1;
  const choices = part => part.choices || part.parts.some(choices);
  for (const question of questions.values()) {
    const content = textByRevision.get(question.revision);
    const top = roots.get(question.revision) ?? [];
    question.text = content?.text ?? "";
    question.section = sectionByRevision.get(question.revision) ?? null;
    question.marks = questionMarks(top);
    question.partCount = top.reduce((sum, part) => sum + leaves(part), 0);
    question.flags |= (content?.flags ?? 0) | (top.some(choices) ? FLAGS.choices : 0);
    // Recorded options or a recorded paper format; otherwise no type is shown.
    question.assessment = question.flags & FLAGS.choices ? "multiple-choice"
      : assessmentType(question.entries.map(({ format }) => format));
  }
  // Marks a multiple-choice paper leaves unprinted, from its recorded total.
  const byPaper = new Map();
  for (const question of questions.values()) {
    if (question.paper == null || !(question.paperMarks > 0)) continue;
    if (!byPaper.has(question.paper)) byPaper.set(question.paper, []);
    byPaper.get(question.paper).push(question);
  }
  for (const paperQuestions of byPaper.values()) {
    const share = sharedMarks(paperQuestions, paperQuestions[0].paperMarks);
    if (share != null) for (const question of paperQuestions) question.marks ??= share;
  }
  mark("parts and sections");
  // A paper with right-to-left script in its stored question text, by the test
  // Whiskers uses to order such lines (bidi.js); scoped reads hold whole papers.
  const rightToLeft = new Set();
  for (const question of questions.values()) {
    const paper = question.paper ?? question;
    if (!rightToLeft.has(paper) && hasRightToLeft(question.text)) rightToLeft.add(paper);
  }
  for (const question of questions.values()) if (rightToLeft.has(question.paper ?? question)) question.flags |= FLAGS.rightToLeft;
  mark("right-to-left script");
  console.log(`Peep library read${scope ? " (changed papers)" : ""}: ${timings.join(", ")}`);
  const ids = list => list === "NULL" ? [] : list.split(",").map(Number);
  return {
    documents: [...documents.values()], questions: [...questions.values()],
    identities: new Set([...identities.values()].flat().map(({ paper }) => paperKey(paper))),
    ...(scope && { scope: { documents: ids(docs), papers: ids(papers) } }),
  };
}

// Tables and answer spaces the preview draws, for the given revisions: [[revision,
// CONTENT bits]] for those with either. Read on first use, never at open: kind
// is not in block_part, so this reads content_block rows (the overflow of large
// payloads only for tables). Many revisions scan the table once in file order;
// a few (after a scoped reload) look up their own blocks.
export function readContentFacts(database, revisions) {
  const started = performance.now();
  // As readQuestion: a table block draws as a table only when its cells are rows.
  const drawn = `(b.kind = 'response_space' OR (b.kind = 'table' AND json_type(b.payload_json, '$.cells') = 'array'
    AND NOT EXISTS (SELECT 1 FROM json_each(b.payload_json, '$.cells') WHERE type <> 'array')))`;
  const few = revisions.length <= 500;
  const found = few
    ? rows(database, `SELECT DISTINCT p.revision_id, b.kind FROM json_each(?) a
        CROSS JOIN question_part p ON p.revision_id = a.value CROSS JOIN content_block b ON b.part_id = p.id
        WHERE ${drawn}`, [JSON.stringify(revisions)])
    : rows(database, `SELECT DISTINCT p.revision_id, b.kind FROM content_block b
        CROSS JOIN question_part p ON p.id = b.part_id WHERE ${drawn}`);
  const wanted = new Set(revisions), facts = new Map();
  for (const [revision, kind] of found) {
    if (wanted.has(revision)) facts.set(revision, (facts.get(revision) ?? 0) | (kind === "table" ? CONTENT.table : CONTENT.response));
  }
  console.log(`Peep tables and answer spaces read (${few ? `${revisions.length} revisions` : "all blocks"}): ${((performance.now() - started) / 1000).toFixed(1)} s`);
  return [...facts];
}

// Project saved rows onto the same question presentation used by browser runs.
export function readQuestion(database, revision, debugDocument = null) {
  const question = { parts: [], answers: [], page: null };
  if (revision == null) return question;
  const run = database.exec(`
    SELECT er.*
    FROM question_revision qr JOIN extraction_run er ON er.id=qr.extraction_run_id
    WHERE qr.id=?
  `, [revision])[0];
  if (run) question.run = Object.fromEntries(run.columns.map((key, i) => [key, run.values[0][i]]));
  const parts = new Map();
  const choices = new Map();
  for (const [id, parentId, path, label, marks] of rows(database, `
    SELECT id, parent_id, part_path, printed_label, maximum_marks FROM question_part
    WHERE revision_id = ? ORDER BY position, id
  `, [revision])) {
    parts.set(id, { id, parentId, path, label, marks, blocks: [], choices: [], parts: [] });
  }
  for (const part of parts.values()) (parts.get(part.parentId) ?? question).parts.push(part);
  if (debugDocument != null) {
    if (question.run?.document_id !== debugDocument) throw new Error("No matching extraction run for this revision and original.");
    question.revision = revision;
    for (const [id, response, page, ...box] of rows(database, `
      SELECT p.id,p.response_kind,s.page_index,s.x0,s.y0,s.x1,s.y1 FROM question_part p
      LEFT JOIN part_source ps ON ps.part_id=p.id
      LEFT JOIN source_region s ON s.id=ps.region_id AND s.document_id=?
      WHERE p.revision_id=? ORDER BY ps.position`, [debugDocument, revision])) {
      const part = parts.get(id);
      part.response = response;
      if (page != null) (part.regions ??= []).push({ document: debugDocument, page, box });
    }
  }

  for (const [part, id, label] of rows(database, `
    SELECT c.part_id, c.id, c.label FROM question_choice c JOIN question_part p ON p.id = c.part_id
    WHERE p.revision_id = ? ORDER BY c.position, c.id
  `, [revision])) {
    const choice = { label, blocks: [] };
    choices.set(id, choice);
    parts.get(part).choices.push(choice);
  }

  // Split by the two partial block indexes; a plain join scans every block.
  const revisionBlocks = `SELECT id FROM content_block WHERE choice_id IS NULL
      AND part_id IN (SELECT id FROM question_part WHERE revision_id = ?)
    UNION ALL SELECT id FROM content_block WHERE choice_id IN (SELECT c.id FROM question_choice c
      JOIN question_part p ON p.id = c.part_id WHERE p.revision_id = ?)`;
  const blockRows = rows(database, `
    SELECT b.id, b.part_id, b.choice_id, b.kind, b.plain_text, b.payload_json, f.relative_path, f.media_type
    FROM content_block b LEFT JOIN local_file f ON f.id = b.asset_file_id
    WHERE b.id IN (${revisionBlocks}) ORDER BY b.position, b.id
  `, [revision, revision]);
  const math = new Map();
  if (rows(database, "SELECT 1 FROM sqlite_schema WHERE name = 'content_math'").length) {
    for (const [block, start, end, latex] of rows(database, `
      SELECT m.block_id, m.char_start, m.char_end, m.latex FROM content_math m
      WHERE m.block_id IN (${revisionBlocks}) ORDER BY m.char_start
    `, [revision, revision])) {
      if (!math.has(block)) math.set(block, []);
      math.get(block).push([start, end, latex]);
    }
  }
  for (const [id, part, choice, kind, text, payload, path, media_type] of blockRows) {
    const block = { id, kind, runs: textRuns(text ?? "", math.get(id) ?? []) };
    // The printed characters and the spans read as notation, for serialising
    // what is printed apart from how it is read (question-serialise.js).
    block.printed = text ?? "";
    if (math.has(id)) block.math_spans = math.get(id);
    const parsedPayload = JSON.parse(payload);
    if (debugDocument != null && parsedPayload.choice_marker === true) block.choice_marker = true;
    if (debugDocument != null && Array.isArray(parsedPayload.math_sources)) block.math_sources = parsedPayload.math_sources;
    const typography = parsedPayload.typography;
    if (Array.isArray(typography)) block.typography = typography;
    if (Array.isArray(parsedPayload.source_spans)) block.source_spans = parsedPayload.source_spans;
    if (kind === "response_space") block.response_shape = parsedPayload.response_shape ?? null;
    if (kind === "table") {
      const parsed = JSON.parse(payload);
      if (Array.isArray(parsed?.cells) && parsed.cells.every(Array.isArray)) block.table = parsed;
    }
    if (path) block.asset = { path, media_type };
    (choices.get(choice) ?? parts.get(part)).blocks.push(block);
  }

  const blocks = new Map([...parts.values()].flatMap(p => [...p.blocks, ...p.choices.flatMap(c => c.blocks)]).map(b => [b.id, b]));
  if (debugDocument != null && math.size) {
    for (const [id, start, latex, page, ...box] of rows(database, `
      SELECT m.block_id,m.char_start,m.latex,s.page_index,s.x0,s.y0,s.x1,s.y1 FROM content_math m
      JOIN source_region s ON s.id=m.source_region_id JOIN content_block b ON b.id=m.block_id
      JOIN question_part p ON p.id=b.part_id WHERE p.revision_id=? AND s.document_id=?
      ORDER BY m.char_start`, [revision, debugDocument])) {
      const sourcePaths = blocks.get(id).math_sources?.find(source => source.char_start === start)?.paths ?? [];
      (blocks.get(id).formulas ??= []).push({ latex, sourcePaths, region: { document: debugDocument, page, box } });
    }
  }
  for (const [id, regionId, document, page, ...box] of rows(database, `
    SELECT bs.block_id,sr.id,sr.document_id,sr.page_index,sr.x0,sr.y0,sr.x1,sr.y1
    FROM block_source bs JOIN source_region sr ON sr.id=bs.region_id
    WHERE bs.block_id IN (${revisionBlocks}) ORDER BY bs.position`, [revision, revision])) {
    const block = blocks.get(id);
    const region = { document, page, box };
    if (debugDocument != null) region.id = regionId;
    (block.regions ??= []).push(region);
  }
  // Native objects with their links (schema/native-formats.md §6.2), for the
  // serialiser: block.native lists { format, version, value, links }.
  if (rows(database, "SELECT 1 FROM sqlite_schema WHERE name='native_link'").length) {
    const objects = new Map();
    for (const [id, block_id, format, version, value, completeness] of rows(database, `
      SELECT id,block_id,format,format_version,value,completeness FROM native_object
      WHERE block_id IN (${revisionBlocks}) ORDER BY block_id,position`, [revision, revision])) {
      const object = { format, version, value: JSON.parse(value), completeness, links: [] };
      objects.set(id, object);
      (blocks.get(block_id).native ??= []).push(object);
    }
    for (const [object_id, role, element_key, block_id, x, y] of rows(database, `
      SELECT l.object_id,l.role,l.element_key,l.block_id,l.anchor_x,l.anchor_y FROM native_link l
      JOIN native_object o ON o.id=l.object_id WHERE o.block_id IN (${revisionBlocks})
      ORDER BY l.object_id,l.position`, [revision, revision]))
      objects.get(object_id)?.links.push({ role, element_key, block_id, ...(x == null ? {} : { anchor: [x, y] }) });
  }
  // Wording-cue intent hints (schema/native-formats.md §10), per part.
  if (rows(database, "SELECT 1 FROM sqlite_schema WHERE name='content_intent'").length)
    for (const [part_id, intent, basis, note, block_id] of rows(database, `
      SELECT i.part_id,i.intent,i.basis,i.note,i.block_id FROM content_intent i
      JOIN question_part p ON p.id=i.part_id WHERE p.revision_id=? ORDER BY i.id`, [revision]))
      if (parts.has(part_id)) (parts.get(part_id).intent ??= []).push({ intent, basis, note, block_id });
  if (rows(database, "SELECT 1 FROM sqlite_schema WHERE name='figure_component'").length) {
    for (const [id, kind, block_id, path, media_type, regionId, document, page, ...box] of rows(database, `
      SELECT fc.figure_block_id,fc.kind,fc.label_block_id,f.relative_path,f.media_type,
             sr.id,sr.document_id,sr.page_index,sr.x0,sr.y0,sr.x1,sr.y1
      FROM figure_component fc JOIN source_region sr ON sr.id=fc.source_region_id
      LEFT JOIN local_file f ON f.id=fc.asset_file_id
      WHERE fc.figure_block_id IN (${revisionBlocks}) ORDER BY fc.position`, [revision, revision])) {
      const component = { kind, region: { document, page, box } };
      if (debugDocument != null) {
        component.region.id = regionId;
        // Shared source_region: retain both links but number the label only once.
        const labelRegion = kind === "label" && blocks.get(block_id)?.regions?.find(r => r.id === regionId);
        if (labelRegion) {
          (labelRegion.figureOwners ??= []).push(id);
          component.sharedRegion = true;
        }
      }
      if (block_id != null) { component.block_id = block_id; blocks.get(block_id).spatial_runs = blocks.get(block_id).runs; }
      if (path) component.asset = { path, media_type };
      (blocks.get(id).components ??= []).push(component);
    }
  }

  question.answers = rows(database, `
    SELECT DISTINCT p.part_path, m.answer_text, m.guidance_text, m.maximum_marks, l.review_state
    FROM part_mark_entry l JOIN question_part p ON p.id = l.part_id JOIN mark_entry m ON m.id = l.entry_id
    WHERE p.revision_id = ? AND l.review_state IN ('approved', 'proposed') ORDER BY p.part_path, m.position
  `, [revision]).map(([part, text, guidance, marks, review]) => ({ part, text, guidance, marks, review }));
  question.page = rows(database, `
    SELECT sr.page_index + 1 FROM part_source ps JOIN source_region sr ON sr.id = ps.region_id
    JOIN question_part p ON p.id = ps.part_id JOIN document d ON d.id = sr.document_id
    WHERE p.revision_id = ? AND d.kind = 'question_paper' ORDER BY sr.page_index LIMIT 1
  `, [revision])[0]?.[0] ?? null;
  return question;
}

export function textRuns(text, spans) {
  if (!spans.length) return text ? [{ text }] : [];
  const characters = Array.from(text);
  const runs = [];
  let offset = 0;
  for (const [start, end, latex] of spans) {
    if (start < offset || end > characters.length || end <= start) return [{ text }];
    if (start > offset) runs.push({ text: characters.slice(offset, start).join("") });
    runs.push({ latex });
    offset = end;
  }
  if (offset < characters.length) runs.push({ text: characters.slice(offset).join("") });
  return runs;
}
