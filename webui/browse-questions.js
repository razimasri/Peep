import { questionMarks, sharedMarks } from "./question-summary.js";
import { assessmentType, paperKey, paperLabel, seriesKey } from "./ui.js";
import { hasRightToLeft } from "./whiskers/bidi.js";
import { placeSymbols } from "./whiskers/unread-symbols.js";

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

// Unfiltered paper order only. Seek before reading any text, placements or
// paper-wide facts. Separate probes use (question_id, revision_number) in
// reverse order and preserve readBank's approved-before-draft fallback.
export function readQuestionPage(database, snapshot, { after, before, last = false, aroundId, limit = 50 } = {}) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
    throw new RangeError("Question page size must be between 1 and 100.");
  if ([after, before, aroundId, last || null].filter(value => value != null).length > 1 ||
      (aroundId != null && !Number.isSafeInteger(aroundId)) || typeof last !== "boolean")
    throw new Error("Invalid question page position.");
  const cursor = after ?? before;
  if (cursor != null && (cursor.snapshot !== snapshot || !Number.isSafeInteger(cursor.id)))
    throw new Error("Invalid or stale question cursor. Restart from the first page.");
  const reverse = before != null || last;
  const boundary = cursor?.id ?? aroundId;
  const comparison = reverse ? "<" : aroundId != null ? ">=" : ">";

  const page = questionRows(database, boundary == null ? "" : `WHERE q.id ${comparison} ?`,
    boundary == null ? [] : [boundary], reverse, limit + 1);
  if (!page.length && aroundId != null) return readQuestionPage(database, snapshot, { last: true, limit });
  const more = page.length > limit;
  if (more) page.pop();
  if (reverse) page.reverse();
  const earlier = reverse ? more : after != null || (aroundId != null &&
    rows(database, "SELECT 1 FROM question WHERE id < ? LIMIT 1", [aroundId]).length > 0);
  return { snapshot, rows: page,
    prev: page.length && earlier ? { snapshot, id: page[0].id } : null,
    next: page.length && (reverse ? before != null : more) ? { snapshot, id: page.at(-1).id } : null };
}

// Resolve a bounded set of search hits or dirty IDs with the same revision
// fallback as an ordinary page. Deleted questions naturally drop out.
export function readQuestionIds(database, ids) {
  if (ids.length > 100) throw new RangeError("Too many question IDs.");
  if (!ids.length) return [];
  return questionRows(database, "WHERE q.id IN (SELECT value FROM json_each(?))", [JSON.stringify(ids)], false, ids.length);
}

function questionRows(database, where, params, reverse, limit) {
  // Bound even a malformed printed label before it crosses into JS.
  return rows(database, `
    SELECT q.id, q.paper_id, substr(q.printed_label, 1, 257), r.id,
           r.review_state, er.document_id, er.state
    FROM question q
    LEFT JOIN question_revision r ON r.id = coalesce(
      q.active_revision_id,
      (SELECT id FROM question_revision WHERE question_id=q.id
       AND review_state='approved' ORDER BY revision_number DESC LIMIT 1),
      (SELECT id FROM question_revision WHERE question_id=q.id
       AND review_state='draft' ORDER BY revision_number DESC LIMIT 1)
    )
    LEFT JOIN extraction_run er ON er.id=r.extraction_run_id
    ${where}
    ORDER BY q.id ${reverse ? "DESC" : "ASC"} LIMIT ?
  `, [...params, limit]).map(([id, paper, label, revision, reviewState, document, runState]) => {
    const characters = Array.from(label ?? "");
    const truncated = characters.length > 256;
    return { id, key: `saved:${id}`, paper, revision, reviewState, document, runState,
      label: truncated ? characters.slice(0, 256).join("") : label ?? id,
      ...(truncated ? { labelTruncated: true } : {}) };
  });
}

// Scoped reads (readBank with a scope) laid over a full view, in one pass
// however many there are. newestFirst: the scoped reads, latest first, so each
// document's and paper's rows are kept only from the last read that covers
// them. view() gives the full view, asked for once the rest has been taken.
export function mergeBanks(newestFirst, view) {
  const documents = new Set(), papers = new Set(), identities = [], kept = [];
  const keep = piece => {
    kept.push({ documents: piece.documents.filter(({ id }) => !documents.has(id)),
      questions: piece.questions.filter(({ paper }) => !papers.has(paper)) });
    identities.push(piece.identities);
  };
  for (const piece of newestFirst) {
    keep(piece);
    for (const id of piece.scope.documents) documents.add(id);
    for (const id of piece.scope.papers) papers.add(id);
  }
  keep(view());
  kept.reverse();
  const order = key => Number(key.slice(6));
  return {
    documents: kept.flatMap(piece => piece.documents),
    questions: kept.flatMap(piece => piece.questions).sort((a, b) => order(a.key) - order(b.key)),
    identities: new Set(identities.reverse().flatMap(piece => [...piece])),
  };
}
export const mergeBank = (view, scoped) => mergeBanks([scoped], () => view);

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
  const sources = readSources(database, scope, starting);
  mark("documents and runs");
  const questions = readQuestions(database, sources, starting, mark);
  console.log(`Peep library read${scope ? " (changed papers)" : ""}: ${timings.join(", ")}`);
  return { ...sources.contents, questions: [...questions.values()] };
}

function language(database, table, column) {
  return rows(database, `PRAGMA table_info(${table})`).some(row => row[1] === "language") ? column : "''";
}

function paperEntries(database, labelled) {
  const identities = new Map();
  // Banks made before translated papers have no language column: all originals.
  const tier = rows(database, "PRAGMA table_info(paper_entry)").some(row => row[1] === "tier") ? "pe.tier" : "NULL";
  for (const [id, board, code, title, year, series, component, variant, qualification, format, paperLanguage, paperTier] of rows(database, `
    SELECT pe.paper_id, s.awarding_body, s.code, s.title, pe.exam_year, pe.series_code, pe.component_code, pe.variant_code, s.qualification, a.format_key,
      ${language(database, "paper_entry", "pe.language")}, ${tier}
    FROM paper_entry pe JOIN syllabus_edition se ON se.id = pe.edition_id JOIN syllabus s ON s.id = se.syllabus_id
    LEFT JOIN assessment_format a ON a.id = pe.assessment_format_id
    ${labelled ? `WHERE pe.paper_id IN (${labelled})` : ""}
    ORDER BY pe.paper_id, s.code
  `)) {
    if (!identities.has(id)) identities.set(id, []);
    // A translation's identity adds its language, so an original's key is unchanged.
    identities.get(id).push({ paper: [board, code, year, series, component, variant, ...(paperLanguage ? [paperLanguage] : [])], title, qualification, format, tier: paperTier });
  }
  return identities;
}

export function readSources(database, scope, starting = () => {}) {
  starting("documents");
  let docs, papers, labelled;
  if (scope) {
    const linked = (column, other, list) => rows(database,
      `SELECT DISTINCT ${column} FROM paper_document WHERE ${other} IN (${list})`).map(([id]) => id);
    const first = idList(scope.documents);
    papers = idList(linked("paper_id", "document_id", first));
    docs = scope.exact ? first : idList([...scope.documents, ...linked("document_id", "paper_id", papers)]);
    // Every paper a read document belongs to, for its labels only.
    labelled = scope.exact ? papers : idList(linked("paper_id", "document_id", docs));
  }
  const within = (column, keyword = "WHERE", list = docs) => scope ? ` ${keyword} ${column} IN (${list})` : "";
  const identities = paperEntries(database, labelled);
  const documents = new Map(rows(database, `
    SELECT d.id, d.kind, d.original_filename, f.sha256, f.byte_count, f.relative_path, f.media_type,
      CASE d.kind WHEN 'grade_threshold' THEN json_remove(d.metadata_json, '$.thresholds') ELSE d.metadata_json END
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
        syllabus_code, exam_year, series_code, component, variant, ${language(database, "document_identity", "language")} FROM document_identity${within("document_id")}`)) {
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
  // Diagnostics are most of a large library's list and only a document's own
  // details show them, so they are read just for documents asked for by
  // themselves (exact), and of those only the latest run's.
  for (const [id, runId, state, components, diagnostics, configuration, importer, version, profile, profileVersion] of rows(database, `
    SELECT er.document_id, er.id, er.state, ${runColumns.has('components_json') ? 'er.components_json' : "'{}'"},
      ${scope?.exact ? "CASE WHEN latest.id IS NULL THEN '[]' ELSE er.diagnostics_json END" : "NULL"},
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
        ...(diagnostics != null && { diagnostics: JSON.parse(diagnostics) }), configuration: JSON.parse(configuration),
        profile, profileVersion });
      Object.assign(source, { state });
    }
  }

  const ids = list => list === "NULL" ? [] : list.split(",").map(Number);
  const contents = {
    documents: [...documents.values()],
    identities: new Set([...identities.values()].flat().map(({ paper }) => paperKey(paper))),
    ...(scope && { scope: { documents: ids(docs), papers: ids(papers) } }),
  };
  return { contents, identities, paperOriginals, tables, papers,
    originals: new Map(contents.documents.filter(d => d.kind === "question_paper").map(d => [d.id, d.sha256])) };
}

// Shared by the full explorer and the worker's bounded search batches.
export function questionSearchText(question, text) {
  return [question.name, `Question ${question.label}`, question.section?.title ?? "", text,
    ...question.entries.map(entry => [entry.paper[0], entry.title, paperLabel(entry.paper, entry.title)].filter(Boolean).join(" "))]
    .join(" ").toLocaleLowerCase();
}

// Include sibling parts for shared marks and section counts. A search batch
// needs the entire wording, but only for its own revisions and only in the worker.
export function enrichQuestionPage(database, page, { scan = false, wording = false } = {}) {
  if (!page.rows.length) return page;
  const papers = idList(new Set(page.rows.map(row => row.paper)));
  const direct = idList(new Set(page.rows.map(row => row.document)));
  const originals = new Map(), paperOriginals = new Map(), names = new Map();
  // Both a revision's original and the first question paper linked to its
  // paper are possible. Do not fetch metadata, origins or run JSON here.
  for (const [paper, id, hash, name] of rows(database, `
    SELECT pd.paper_id, d.id, f.sha256, d.original_filename FROM paper_document pd
    JOIN document d ON d.id=pd.document_id JOIN local_file f ON f.id=d.file_id
    WHERE pd.paper_id IN (${papers}) AND d.kind='question_paper'
    UNION ALL
    SELECT NULL, d.id, f.sha256, d.original_filename FROM document d
    JOIN local_file f ON f.id=d.file_id WHERE d.id IN (${direct}) AND d.kind='question_paper'
    ORDER BY 2`)) {
    originals.set(id, hash);
    names.set(hash, name);
    if (paper != null && !paperOriginals.has(paper)) paperOriginals.set(paper, hash);
  }
  const sources = { identities: paperEntries(database, papers), originals, paperOriginals,
    tables: new Set(rows(database, "SELECT name FROM sqlite_schema WHERE type='table'").map(([name]) => name)) };
  const questions = readQuestions(database, sources, () => {}, () => {}, page.rows);
  const texts = wording ? readQuestionText(database, new Set(),
    JSON.stringify(page.rows.map(row => row.revision).filter(id => id != null)), true, true) : null;
  const counts = new Map();
  for (const { section } of questions.values())
    if (section) counts.set(section.key, (counts.get(section.key) ?? 0) + 1);
  for (const row of page.rows) {
    const question = questions.get(row.id);
    question.name = names.get(question.original) ?? "";
    if (question.section) question.section.count = counts.get(question.section.key);
    if (!scan) question.snippet = readSnippet(database, row.revision);
    delete question.text;
    Object.assign(row, question, { label: row.label });
    if (texts) {
      const text = (texts.get(row.revision)?.text ?? "").replace(/\s+/g, " ").trim();
      row.search = questionSearchText(row, text);
    }
  }
  return page;
}

// A selection can have resources outside paper_document: series reports,
// source-only identities and IB statements shared across variants. Resolve
// candidates first; the materials panel applies its exact identity rules.
export function readRelatedSources(db, { paper, document, entries }) {
  const ids = new Set([document].filter(Number.isSafeInteger));
  const add = (sql, params) => {
    for (const [id] of rows(db, sql, params)) ids.add(id);
  };
  if (paper != null) add("SELECT document_id FROM paper_document WHERE paper_id=?", [paper]);
  const hasIdentity = rows(db, "SELECT 1 FROM sqlite_schema WHERE name='document_identity'").length;
  for (const { paper: [board, code, year, series, component, variant] } of entries) {
    if (!board || !code) continue;
    const seriesKey = [board, code, year, series];
    const editions = `SELECT e.id FROM syllabus_edition e JOIN syllabus s ON s.id=e.syllabus_id
      WHERE s.awarding_body=? AND s.code=?`;
    add(`SELECT sd.document_id FROM series_document sd JOIN document d ON d.id=sd.document_id
      WHERE sd.edition_id IN (${editions}) AND sd.exam_year=? AND sd.series_code=?
      AND d.kind='examiner_report'`, seriesKey);
    add(`SELECT pd.document_id FROM paper_entry pe JOIN paper_document pd ON pd.paper_id=pe.paper_id
      WHERE pe.edition_id IN (${editions}) AND pe.exam_year=? AND pe.series_code=?
      AND pe.component_code=? AND pe.variant_code IN (?, '')`, [...seriesKey, component, variant]);
    if (hasIdentity) add(`SELECT i.document_id FROM document_identity i JOIN document d ON d.id=i.document_id
      WHERE i.awarding_body=? AND i.syllabus_code=? AND i.exam_year=? AND i.series_code=?
      AND (d.kind='examiner_report' OR (i.component=? AND i.variant IN (?, '')))`,
      [...seriesKey, component, variant]);
  }
  return ids.size ? readSources(db, { documents: [...ids], exact: true }).contents.documents : [];
}

// Duplicate checks cover the input batch, not the current result window.
// Include the matched originals' own keys for the failed-run reuse rule.
export function lookupSources(db, { hashes, papers }) {
  const ids = rows(db, `SELECT d.id FROM json_each(?) h
    JOIN local_file f ON f.sha256=h.value JOIN document d ON d.file_id=f.id`,
    [JSON.stringify(hashes)]).map(([id]) => id);
  const documents = ids.length ? readSources(db, { documents: ids, exact: true }).contents.documents : [];
  const wanted = new Set([...papers.map(paperKey), ...documents.flatMap(d => d.papers)]);
  const keys = new Set(rows(db, `SELECT DISTINCT k.value FROM json_each(?) k
    JOIN syllabus s ON s.awarding_body=json_extract(k.value,'$[0]') AND s.code=json_extract(k.value,'$[1]')
    JOIN syllabus_edition e ON e.syllabus_id=s.id JOIN paper_entry pe ON pe.edition_id=e.id
    AND pe.exam_year=json_extract(k.value,'$[2]') AND pe.series_code=json_extract(k.value,'$[3]')
    AND pe.component_code=json_extract(k.value,'$[4]') AND pe.variant_code=json_extract(k.value,'$[5]')
    AND ${language(db, "paper_entry", "pe.language")}=coalesce(json_extract(k.value,'$[6]'),'')`,
    [JSON.stringify([...wanted])]).map(([key]) => key));
  return { documents, identities: keys };
}

// Stop stepping the covering block index as soon as the preview is complete.
// Whitespace between two nonempty blocks collapses to a single space.
function readSnippet(database, revision) {
  if (revision == null) return "";
  let text = "";
  database.execute({
    sql: `SELECT b.plain_text FROM question_part p JOIN content_block b ON b.part_id=p.id
      WHERE p.revision_id=? ORDER BY p.id, b.choice_id, b.position, b.id`,
    bind: [revision], rowMode: "array",
    callback([block]) {
      const part = block?.replace(/\s+/g, " ").trim();
      if (part) text += (text ? " " : "") + part;
      return text.length <= 165;
    },
  });
  return text.length > 165 ? text.slice(0, 165).trimEnd() + "…" : text;
}

function readQuestions(database, { identities, originals, paperOriginals, tables, papers }, starting, mark, page) {
  let where = papers ? `WHERE q.paper_id IN (${papers})` : "";
  if (page) {
    const paperIds = new Set(page.map(row => row.paper).filter(id => id != null));
    const authored = page.filter(row => row.paper == null).map(row => row.id);
    where = "WHERE " + [paperIds.size && `q.paper_id IN (${idList(paperIds)})`,
      authored.length && `q.id IN (${idList(authored)})`].filter(Boolean).join(" OR ");
  }
  starting("questions");
  // An LLM reading: a current revision from an AI derivation run, as the
  // Peep / LLM / Human switch offers it (library-worker.js interpretations).
  const llm = !page && tables.has("derivation_run") ? `EXISTS (SELECT 1 FROM question_revision c
      JOIN derivation_run d ON d.id = c.derivation_run_id WHERE c.question_id = q.id
      AND d.producer_kind = 'ai' AND c.review_state NOT IN ('rejected', 'superseded'))` : "0";
  const questions = new Map(rows(database, `
    SELECT q.id, ${page ? "NULL" : "q.printed_label"}, q.paper_id, r.id, r.review_state, er.document_id, er.state,
           p.exam_year, p.series_code, p.maximum_marks, ${llm}
    FROM question q
    LEFT JOIN paper p ON p.id = q.paper_id
    LEFT JOIN question_revision r ON r.id = COALESCE(q.active_revision_id, (
      SELECT candidate.id FROM question_revision candidate
      WHERE candidate.question_id = q.id AND candidate.review_state IN ('approved', 'draft')
      ORDER BY candidate.review_state = 'approved' DESC, candidate.revision_number DESC LIMIT 1
    )) LEFT JOIN extraction_run er ON er.id = r.extraction_run_id
    ${where}
    ORDER BY q.id
  `).map(([id, label, paper, revision, reviewState, document, runState, year, session, paperMarks, hasLlm]) => {
    return [id, {
      key: `saved:${id}`, label: label ?? id, paper, paperMarks, revision, document, reviewState, runState, flags: hasLlm ? FLAGS.llm : 0,
      entries: identities.get(paper) ?? (paper == null ? [] : [{ paper: [null, null, year, session, null, null] }]),
      origin: "saved", original: originals.get(document) ?? paperOriginals.get(paper),
    }];
  }));
  mark("questions and readings");
  starting("question text");
  const activeRevisions = new Set([...questions.values()].map(({ revision }) => revision));
  // Read only the shown revisions, not every revision ever saved.
  const shown = JSON.stringify([...activeRevisions].filter(id => id != null));
  const textByRevision = page ? new Map() : readQuestionText(database, tables, shown, Boolean(papers));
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
    ${where}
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
  if (page) return questions;
  // A paper with right-to-left script in its stored question text, by the test
  // Whiskers uses to order such lines (bidi.js); scoped reads hold whole papers.
  const rightToLeft = new Set();
  for (const question of questions.values()) {
    const paper = question.paper ?? question;
    if (!rightToLeft.has(paper) && hasRightToLeft(question.text)) rightToLeft.add(paper);
  }
  for (const question of questions.values()) if (rightToLeft.has(question.paper ?? question)) question.flags |= FLAGS.rightToLeft;
  mark("right-to-left script");
  return questions;
}

function readQuestionText(database, tables, shown, scoped, textOnly = false) {
  // Content facts ride on the same walk of block_part, so content_block rows
  // (and their large payloads) are never read: a captured figure is a block
  // with an asset (block_asset index), notation is content_math by block, read
  // by its canonical marker (native/formats.js), a chart is its native object.
  // For the whole library the figures and charts are each one set, read once.
  // For a few changed papers those sets would still be read whole (hundreds
  // of pieces of a large library), so each block is looked up by itself.
  const indexes = new Set(textOnly ? [] : rows(database, "SELECT name FROM sqlite_schema WHERE type='index'").map(([name]) => name));
  const figure = !indexes.has("block_asset") ? "0"
    : scoped ? "EXISTS (SELECT 1 FROM content_block f WHERE f.id = b.id AND f.asset_file_id IS NOT NULL)"
    : "b.id IN (SELECT id FROM content_block WHERE asset_file_id IS NOT NULL)";
  const notation = tables.has("content_math") ? String.raw`(SELECT sum(DISTINCT CASE substr(ltrim(m.latex), 1, 4)
      WHEN '\ce{' THEN 2 WHEN '\pu{' THEN 0 ELSE 1 END) FROM content_math m WHERE m.block_id = b.id)` : "0";
  const chart = !tables.has("native_object") ? "0"
    : scoped && indexes.has("native_object_block") ? "EXISTS (SELECT 1 FROM native_object n WHERE n.block_id = b.id AND n.format = 'chart')"
    : "b.id IN (SELECT block_id FROM native_object WHERE format = 'chart')";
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
  return textByRevision;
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
