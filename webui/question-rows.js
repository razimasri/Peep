import { placeSymbols } from "./whiskers/unread-symbols.js";

export function rows(database, sql, params = []) {
  return database.exec(sql, params)[0]?.values ?? [];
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
    const parsedPayload = JSON.parse(payload);
    const block = { id, kind, runs: placeSymbols(textRuns(text ?? "", math.get(id) ?? []), parsedPayload.symbols) };
    // The printed characters and the spans read as notation, for serialising
    // what is printed apart from how it is read (question-serialise.js).
    block.printed = text ?? "";
    if (math.has(id)) block.math_spans = math.get(id);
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

  const answers = new Map();
  for (const [part, text, guidance, marks, review, rules] of rows(database, `
    SELECT p.part_path, m.answer_text, m.guidance_text, m.maximum_marks, l.review_state, m.rules_json
    FROM part_mark_entry l JOIN question_part p ON p.id = l.part_id JOIN mark_entry m ON m.id = l.entry_id
    WHERE p.revision_id = ? AND l.review_state IN ('approved', 'proposed') ORDER BY p.part_path, m.position
  `, [revision])) {
    const { symbols, points, alternatives = [] } = JSON.parse(rules);
    const answer = { part, text, guidance, marks, review, ...(symbols ? { symbols } : {}) };
    // Two readings of the same print are one answer, with its points where either has them.
    const key = JSON.stringify(answer), printed = answers.get(key)?.points ? null : answerPoints(points, text);
    if (printed || !answers.has(key)) answers.set(key, { ...answer, ...(printed && { points: printed, alternatives }) });
  }
  question.answers = [...answers.values()];
  question.page = rows(database, `
    SELECT sr.page_index + 1 FROM part_source ps JOIN source_region sr ON sr.id = ps.region_id
    JOIN question_part p ON p.id = ps.part_id JOIN document d ON d.id = sr.document_id
    WHERE p.revision_id = ? AND d.kind = 'question_paper' ORDER BY sr.page_index LIMIT 1
  `, [revision])[0]?.[0] ?? null;
  return question;
}

// The printed marks of a scheme entry with the runs of their cells (schema/mark-schemes.md, "Cell runs").
// Null where the reading kept no runs (older readings, IB) or the answer is one letter: the plain text
// then serves. One answer printed beside several marks stands on the first of them, wherever the reading
// put it; the others are `answer_shared`.
function answerPoints(points, text) {
  if (!points?.some(point => point.answer_runs || point.guidance_runs) || /^[A-H]$/.test(text?.trim())) return null;
  const runs = (runs, text) => runs ?? (text ? [{ text }] : []), print = point => JSON.stringify(point.answer_runs);
  return points.map(({ answer, guidance, ...point }, at) => {
    const before = points[at - 1];
    return { ...point, allocation_text: point.allocation_text ?? "",
      answer_runs: runs(point.answer_runs, answer), guidance_runs: runs(point.guidance_runs, guidance),
      answer_shared: Boolean(before && (point.answer_shared || before.answer_shared) && print(point) === print(before)) };
  });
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
