import { hostedCatalogue, readAssetPage, readCataloguePage, readFileSubjects, readPaperTree, readSyllabusDirectory, subjectDocuments } from "./question-catalogue.js";
import { shownRevision } from "./shown-revision.js";
import { DRAWING_FORMATS } from "./native/formats.js";
// The only holder of the open library database. Pages ask it questions; small
// edits are prepared here and returned as changed pages for the host to save.
import { fileSource, openSqlite } from "./sqlite.js";
import { queryWindow } from "./question-window.js";
import { enrichQuestionPage, lookupSources, readBank, readContentFacts, readQuestionPage, readRelatedSources, readSources } from "./browse-questions.js";
import { readQuestion } from "./question-rows.js";
import { performanceOf, reportPerformance, savePerformance } from "./question-performance.js";
import { changedDocuments, indexQuestionBatch, listingMark, questionTotal, readListing, readSince, readSinceCache, removeQuestionSearch, saveListing, trackListing, withOnly } from "./library-listing.js";
import { assess, documentPaths, glyphAssignments, opinionInput, opinionScan, recordFailure, recordOpinions, revertedUpdate, scan, updateCounts } from "./whiskers/maintenance.js";
import { isReading } from "./whiskers/ib-identification.js";
import { chooseReading } from "./whiskers/opinion-decisions.js";
import { revertActivation } from "./whiskers/reconciliation.js";
import { addMissingTables, migrateBankSchema, syncIndexes, upkeepSchema } from "./whiskers/private-append.js";
import { cambridgeRecordingTypes, isPaperMaterial } from "./whiskers/identification.js";
import { refiledPath, syllabusFolder } from "./whiskers/catalogue.js";
import { levelsOnly, saveSchemeEntries } from "./whiskers/scheme-links.js";
import { exportChoices, exportSummary } from "./library-export.js";
import { editionChanges, editionPapers, projectSyllabus } from "./syllabus-projection.js";
import { isLater } from "./syllabus-identity.js";
import { acceptBelow, addTags, outsideMarks, paperNames, placeTags, pointChoices, proposedBelow, questionTags, readTagFile, reviewTags, savedTagFiles, saveTags, tagTree, tagWords } from "./syllabus-tags.js";
import { editionChanges as changesSince } from "./syllabus-changes.js";
import { linkSummary, linksBetween, placeLinks, readPointFile, reviewLinks, saveLinks } from "./syllabus-links.js";
import { HEADINGS, blockText, facetsOf, isAddress } from "./syllabus-points.js";
// SQLite's own clock is not used: the on-demand file reader provides none.
const timestamp = () => new Date().toISOString().replace("T", " ").slice(0, 19);

// The branch a query asks for and nothing else, or null.
function simplePlace(query) {
  return query?.place && !query.search.trim() && !query.facets && !Object.keys(query.filters).length ? query.place : null;
}

// A plain search within a branch or syllabus points, as the place of the questions
// found: Hosted reads their words itself. null leaves it to queryWindow.
async function searchedPlace(reader, query) {
  const term = query?.search.trim().toLocaleLowerCase() ?? "";
  if (!query?.place || !reader.file.peepRemote || query.facets || Object.keys(query.filters).length || !/^.{3}/us.test(term)) return null;
  const key = JSON.stringify([term, query.place]);
  if (reader.found?.key !== key) {
    const answer = await hostedCatalogue(reader.file.peepRemote, { operation: "matches", place: query.place, term,
      locale: Intl.DateTimeFormat().resolvedOptions().locale });
    if (!answer?.ids) return null;
    reader.found = { key, ids: answer.ids };
  }
  return { questions: reader.found.ids };
}

let current, staged;
const sameFile = (a, b) => a.size === b.size && a.lastModified === b.lastModified;
const rows = (db, sql, params) => db.exec(sql, params)[0]?.values ?? [];
// The syllabus tables arrive, or change, with the first save after an update; a
// library saved before the current ones shows its syllabuses' trees alone.
const syllabusTables = (db) => rows(db, "SELECT 1 FROM pragma_table_info('syllabus_edition_span') WHERE name='batch_id'").length > 0;
// The order of a point's text and lists as printed, where text follows a list:
// { text } or { items }, how many of the rows below it that list is. Null where
// the rows simply follow the text.
function textPieces(blocks) {
  const pieces = [];
  for (const block of blocks ?? []) {
    const items = block.kind === "list" && block.data?.items, last = pieces.at(-1), text = items ? null : blockText([block]);
    if (Array.isArray(items)) {
      const levels = block.data.levels ?? [], first = Math.min(...items.map((_, i) => levels[i] ?? 0));
      pieces.push({ items: items.filter((_, i) => (levels[i] ?? 0) === first).length });
    } else if (text) last?.text ? last.text += "\n" + text : pieces.push({ text });
  }
  const list = pieces.findIndex((piece) => piece.items);
  return list >= 0 && pieces.slice(list).some((piece) => piece.text) ? pieces : null;
}

// Debugger corrections as JSON (v4): only the fields hints need. The large
// originalEvidence and pageCaptures stay in the database.
function corrections(db, ids) {
  if (!ids.length) return [];
  return rows(db, `SELECT h.id, h.derivation_run_id, d.created_at, d.producer_ref, h.report,
      json_extract(h.corrections_json,'$.corrections'), json_extract(h.corrections_json,'$.operations'),
      json_extract(h.corrections_json,'$.rejectedCandidates')
    FROM human_correction h JOIN derivation_run d ON d.id=h.derivation_run_id
    WHERE h.id IN (${ids.map(() => "?").join(",")}) ORDER BY h.id`, ids)
    .map(([id, run, created, producer_ref, report, list, operations, rejected]) => ({
      id, run: { id: run, producer_ref, created }, report,
      corrections: JSON.parse(list ?? "[]"), operations: JSON.parse(operations ?? "[]"), rejectedCandidates: JSON.parse(rejected ?? "[]") }));
}
const humanMemo = new WeakMap();
// The Human interpretation of one question: the newest correction's extraction
// run is the base; every correction of that document and run is merged (later
// wins, in human-hints.js). Offered only when the corrections touch this question.
function humanEntry(db, question, document) {
  const [count, last] = rows(db, "SELECT count(*), max(id) FROM human_correction WHERE document_id=?", [document])[0];
  if (!count) return null;
  const memo = humanMemo.get(db) ?? new Map();
  humanMemo.set(db, memo);
  let merged = memo.get(document);
  if (merged?.signature !== count + ":" + last) {
    const run = rows(db, "SELECT extraction_run_id FROM human_correction WHERE id=?", [last])[0][0];
    merged = { signature: count + ":" + last, run, rows: [], older: [] };
    if (run != null) {
      const ids = rows(db, "SELECT id FROM human_correction WHERE document_id=? AND extraction_run_id=? ORDER BY id", [document, run]).map(r => r[0]);
      try { merged.rows = corrections(db, ids); } catch { /* A legacy record that is not v4 JSON. */ }
      merged.older = rows(db, `SELECT h.id, h.extraction_run_id, d.created_at FROM human_correction h
        JOIN derivation_run d ON d.id=h.derivation_run_id WHERE h.document_id=? AND coalesce(h.extraction_run_id,-1)<>? ORDER BY h.id`, [document, run])
        .map(([id, extraction_run, created]) => ({ id, extraction_run, created }));
    }
    memo.set(document, merged);
  }
  if (!merged.rows.length) return null;
  const base = rows(db, `SELECT id FROM question_revision WHERE question_id=? AND extraction_run_id=?
    AND derivation_run_id IS NULL ORDER BY id DESC LIMIT 1`, [question, merged.run])[0]?.[0];
  if (base == null) return null;
  const inRevision = `SELECT id FROM content_block WHERE choice_id IS NULL
      AND part_id IN (SELECT id FROM question_part WHERE revision_id = ?)
    UNION ALL SELECT id FROM content_block WHERE choice_id IN (SELECT c.id FROM question_choice c
      JOIN question_part p ON p.id = c.part_id WHERE p.revision_id = ?)`;
  const blocks = new Set(rows(db, inRevision, [base, base]).map(r => r[0]));
  const parts = new Set(rows(db, "SELECT id FROM question_part WHERE revision_id=?", [base]).map(r => r[0]));
  const regions = rows(db, `SELECT sr.page_index,sr.x0,sr.y0,sr.x1,sr.y1 FROM block_source bs
    JOIN source_region sr ON sr.id=bs.region_id WHERE bs.block_id IN (${inRevision})`, [base, base]);
  const sourceBlock = id => Number(/^saved:p\d+:b(\d+):/.exec(id)?.[1] ?? NaN);
  const inside = (page, box) => Array.isArray(box) && box.length === 4 && regions.some(([p, ...r]) => {
    if (p !== page) return false;
    const shared = Math.max(0, Math.min(box[2], r[2]) - Math.max(box[0], r[0])) * Math.max(0, Math.min(box[3], r[3]) - Math.max(box[1], r[1]));
    return shared > 0 && shared >= (Math.max(0, box[2] - box[0]) * Math.max(0, box[3] - box[1])) / 2;
  });
  const touched = merged.rows.some(row =>
    row.corrections.some(({ object }) => blocks.has(object?.original?.blockId ?? sourceBlock(object?.id)) ||
      parts.has(object?.original?.partId) || (object?.source !== "saved" && inside(object?.pageIndex, object?.box ?? object?.original?.box))) ||
    row.operations.some(op => op.sourceObjectIds?.some(id => blocks.has(sourceBlock(id))) || inside(op.result?.pageIndex, op.result?.box)) ||
    row.rejectedCandidates.some(c => inside(c.pageIndex, c.box)));
  if (!touched) return null;
  const head = rows(db, `SELECT id FROM question_revision WHERE question_id=? AND extraction_run_id IS NOT NULL
    AND derivation_run_id IS NULL AND review_state NOT IN ('rejected','superseded') ORDER BY id DESC LIMIT 1`, [question])[0]?.[0] ?? base;
  const newest = merged.rows.at(-1);
  return { kind: "human", revision: base, at: newest.run.created, report: merged.rows.map(row => row.report).filter(Boolean).join("\n\n"),
    ids: merged.rows.map(row => row.id), run: newest.run, stale: head !== base, head, older: merged.older };
}

// overlay: changed pages not yet saved (an earlier edit's changes()), read in place of the file's.
async function openFile(file, cacheBytes, overlay) {
  const { Database } = await openSqlite();
  const source = fileSource(file);
  if (overlay) source.overlay = overlay;
  const db = new Database(source, { cacheBytes });
  try { db.run("PRAGMA trusted_schema=OFF"); } catch (error) { db.close(); throw error; }
  return { db, file };
}
async function openReader(file) {
  const opened = await openFile(file, 32 << 20);
  opened.db.run("PRAGMA query_only=ON");
  return opened;
}
function replace(next) {
  current?.db.close();
  current = next;
}
// change(db, listing): after its last commit it tells the stored list what it
// changed (library-listing.js trackListing), or the next open reads the library.
async function edit(file, change, overlay) {
  const { db } = await openFile(file, undefined, overlay);
  try {
    change(db, trackListing(db));
    return db.changes();
  } finally { db.close(); }
}

// Staged until accepted, so the previous view keeps answering meanwhile.
async function stageReader(file, read) {
  staged?.db.close();
  staged = undefined;
  const next = await openReader(file);
  try {
    if (!rows(next.db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='file_content'").length)
      throw new Error("This library uses an older format. Create a new library and re-import the sources.");
    const result = await read(next);
    staged = next;
    return result;
  } catch (error) { next.db.close(); throw error; }
}

// A reload reads the list's record of the saves since its view up to this
// many; beyond it the stored list, read whole, is quicker.
const SINCE_LIMIT = 60;
// The last plan's assessments and the place in the library's saves they are from.
let assessed;
// The stored list's sources, kept from opening until the first plan, which then
// need not read every document's run from the library.
let listed;

// What seriesSubjects has read: { through: the last document, found: [[board, code,
// sheets, reports]] }, by document ID. It holds across saves of this library.
let seriesKnown;

// The papers of [[board, code], …].
const chosenPapers = `SELECT DISTINCT pe.paper_id FROM json_each(?) w
    JOIN syllabus s ON s.awarding_body=json_extract(w.value,'$[0]') AND s.code=json_extract(w.value,'$[1]')
    JOIN syllabus_edition e ON e.syllabus_id=s.id JOIN paper_entry pe ON pe.edition_id=e.id`;

// IB reading comprehension papers and their schemes kept under the plain Paper 2,
// which is listening comprehension's: where each goes (ib-identification.js
// paperVariant "RE"). A paper with a listening document, or whose place as a
// reading paper is taken, stays.
function readingPapers(db) {
  const papers = new Map();
  for (const [id, path, sha256, document, kind, metadata, paper] of rows(db, `SELECT l.id, l.relative_path, l.sha256, d.id, d.kind, d.metadata_json, pd.paper_id
      FROM local_file l JOIN document d ON d.file_id=l.id JOIN paper_document pd ON pd.document_id=d.id
      WHERE l.relative_path GLOB 'IBO/*_[qm][ps]_?P2*' AND l.relative_path NOT GLOB '*P2_TZ*' AND l.relative_path NOT GLOB '*P2_RE*'`)) {
    if (!papers.has(paper)) papers.set(paper, []);
    const reading = isReading({ ...JSON.parse(metadata || "{}"), variant_option: null });
    papers.get(paper).push({ id, path, sha256, reading: reading && { document, paper }, to: path.replace(/_([HSB]P2)(?=[_.])/, "_$1_RE") });
  }
  return [...papers].filter(([paper, documents]) => documents.every(({ reading }) => reading) &&
    !rows(db, `SELECT 1 FROM paper_entry a JOIN paper_entry b USING (edition_id, exam_year, series_code, component_code, language)
      WHERE a.paper_id=? AND a.variant_code='' AND b.variant_code='RE'`, [paper]).length).flatMap(([, documents]) => documents);
}

function readSubjects(db, only, report) {
  const params = [JSON.stringify(only)];
  report?.({ label: "Reading selected papers" });
  const papers = rows(db, chosenPapers, params).flat();
  const documents = rows(db, subjectDocuments(db), params).flat().filter(Number.isSafeInteger);
  const contents = readBank(db, { documents, selectedPapers: papers });
  // This replaces the working set; it is not a delta for the previous set.
  delete contents.scope;
  return withOnly(contents, only);
}

// Older runs that no later change can affect, for the Catalogue's states.
const unaffectedOf = assessments => [...assessments.values()].filter(item => item.unaffected)
  .map(({ document_id, components }) => ({ document_id, components, unaffected: true, unknown: false }));
const operations = {
  // A full open uses the library's stored list when it is current.
  // since: the page holds the view this worker last gave it, and wants what was
  // saved after it. The list's record of those saves is returned as one scoped
  // read, which the page merges; when the list cannot tell, or the saves are
  // many, the open is full.
  // only: [[board, code], …], the syllabuses the page holds, or none for all.
  async open({ file, scope, since, only, cached }, report) {
    const started = performance.now();
    return stageReader(file, next => {
      const later = since && !scope && current?.mark ? readSince(next.db, current.mark, SINCE_LIMIT) : null;
      // The place in the list's saves the page's view is from. A scope the page
      // chose leaves other saves unread, so the place stays where it was.
      next.mark = scope ? current?.mark : listingMark(next.db);
      const cacheMark = only && !scope ? next.mark : null;
      if (only && cached && !scope) {
        const contents = readSinceCache(next.db, cached, only, SINCE_LIMIT);
        if (contents) return { ...contents, listing: { stored: true }, cacheMark };
      }
      if (later) {
        console.log(`Peep library caught up from its stored list in ${((performance.now() - started) / 1000).toFixed(1)} s (${later.questions.length} questions)`);
        return { ...withOnly(later, only), cacheMark };
      }
      // A cold working set should not decompress every question in the bank.
      if (only && !scope) return { ...readSubjects(next.db, only, report), cacheMark };
      const stored = scope ? null : readListing(next.db, report);
      const contents = stored?.contents ?? readBank(next.db, scope, report);
      console.log(`Peep library opened${stored ? " from its stored list" : ""} in ${((performance.now() - started) / 1000).toFixed(1)} s (${contents.questions.length} questions)`);
      // listing: what the page needs to decide whether to store the list again.
      // A list read in full is held for that save, until another file is accepted.
      if (!scope) contents.listing = { stored: Boolean(stored), deltas: stored?.deltas ?? 0, packed: stored?.packed };
      if (!scope && !stored) next.held = contents;
      if (!scope && !only) listed = stored && { mark: listingMark(next.db), sources: contents.documents };
      return { ...withOnly(contents, only), cacheMark };
    });
  },
  // Each token belongs to exactly one opened File/RemoteFile, including
  // across worker restarts. Rebase and ordinary open never inherit it.
  openPaged({ file, limit, aroundId, explorer, move, query, ...unsupported }, report) {
    if (Object.keys(unsupported).length || (query && !explorer)) throw new Error("Only explorer queries in paper order are supported.");
    report?.({ label: "Opening SQLite reader" });
    return stageReader(file, async next => {
      if (new URLSearchParams(self.location.search).has("hostedSearch")) next.hostedSearch = file.peepRemote;
      next.snapshot = "paper-v1:" + crypto.getRandomValues(new Uint32Array(4)).join("-");
      if (explorer) {
        next.explorer = true;
        const place = simplePlace(query) ?? await searchedPlace(next, query);
        if ((!query || place) && file.peepRemote) {
          report?.({ label: "Getting the question page from Hosted" });
          const remote = await hostedCatalogue(file.peepRemote, { operation: "page", snapshot: next.snapshot,
            limit, aroundId, move, count: true, place });
          if (remote) {
            next.total = place ? remote.page.bankTotal ?? questionTotal(next.db) : remote.page.total;
            return { window: place ? { ...remote.page, query, bankTotal:next.total } : remote.page };
          }
        }
        report?.({ label: "Counting questions" });
        next.total = questionTotal(next.db);
        if (place) return { window: { ...readCataloguePage(next.db, { snapshot:next.snapshot,
          limit, aroundId, move, place }), query, bankTotal:next.total } };
        if (query) return { window: await queryWindow(next, { query, limit, aroundId, move }, report, () => false) };
      }
      const position = { limit, aroundId };
      if (move?.direction === "last") position.last = true;
      if (move?.direction === "prev" || move?.direction === "next") {
        position[move.direction === "prev" ? "before" : "after"] = { snapshot: next.snapshot, id: move.edge };
      }
      report?.({ label: "Reading the question page" });
      let page = readQuestionPage(next.db, next.snapshot, position);
      if (!explorer) return { ...page, capabilities: { sort: "paper", forward: true, backward: true, maxLimit: 100 } };
      const total = next.total;
      // The old boundary or everything beyond it may have disappeared.
      if (move && total && !page.rows.length)
        page = readQuestionPage(next.db, next.snapshot, { limit, last: move.direction === "next" });
      if (page.prev && page.next) report?.({ label: "Finding the page position" });
      const start = page.prev && !page.next ? total - page.rows.length : page.prev ? rows(next.db, "SELECT count(*) FROM question WHERE id < ?", [page.rows[0].id])[0][0] : 0;
      if (!start) page.prev = null;
      if (start + page.rows.length === total) page.next = null;
      report?.({ label: "Reading question details for the page" });
      return { window: { ...enrichQuestionPage(next.db, page), total, start } };
    });
  },
  async page({ snapshot, after, before, last, limit, query, aroundId, ...unsupported }, report, cancelled) {
    if (!snapshot || snapshot !== current?.snapshot)
      throw Object.assign(new Error("Question snapshot is no longer current. Reopen the library."), { name: "LibraryChanged" });
    if (Object.keys(unsupported).length || (query && !current.explorer)) throw new Error("Only explorer queries in paper order are supported.");
    const place = simplePlace(query) ?? (current.explorer ? await searchedPlace(current, query) : null);
    if (cancelled()) throw new DOMException("Search superseded.", "AbortError");
    if (place && current.explorer) {
      const request = { operation:"page", snapshot, after, before, last, limit, aroundId, place, count:true };
      const remote = await hostedCatalogue(current.file.peepRemote, request);
      return { ...(remote?.page ?? readCataloguePage(current.db, request)), query, bankTotal:current.total };
    }
    if (query && current.explorer)
      return queryWindow(current, { query, after, before, last, limit, aroundId }, report, cancelled, true);
    if (after?.query || before?.query) throw new Error("A filtered cursor requires its query.");
    if (current.explorer) {
      const remote = await hostedCatalogue(current.file.peepRemote, { operation: "page", snapshot,
        after, before, last, limit, aroundId, count: query === null && !after && !before });
      if (remote) return remote.page;
    }
    const page = readQuestionPage(current.db, snapshot, { after, before, last, limit, aroundId });
    // Previous/next ranks are already known to the host on this snapshot.
    if (current.explorer && query === null && !after && !before) {
      const start = !page.prev ? 0 : !page.next ? current.total - page.rows.length
        : rows(current.db, "SELECT count(*) FROM question WHERE id < ?", [page.rows[0].id])[0][0];
      return { ...enrichQuestionPage(current.db, page), total: current.total, start };
    }
    return current.explorer ? enrichQuestionPage(current.db, page) : page;
  },
  relatedSources: request => readRelatedSources(current.db, request),
  lookupSources: request => lookupSources(current.db, request),
  source: ({ document }) => readSources(current.db, { documents: [document], exact: true }).contents.documents[0],
  accept({ pin, snapshot }) {
    if (!staged || staged.snapshot !== snapshot) throw new Error("Reload superseded.");
    if (pin) {
      const owner = rows(staged.db, "SELECT question_id FROM question_revision WHERE id=?", [pin.revision])[0]?.[0];
      if (owner == null || pin.key !== "saved:" + owner)
        throw new Error("The visible question revision no longer matches this library.");
      readQuestion(staged.db, pin.revision);
    }
    replace(staged);
    staged = undefined;
  },
  // Same contents as far as the view is concerned, in a newly saved file.
  async rebase({ file }) {
    const mark = current?.mark;
    replace(await openReader(file));
    current.mark = mark;
  },
  // Recover portable identities from the owning browser's legacy row IDs,
  // independent of the working set. Never guess if the saved pin is gone.
  authoringOrigins: ({ refs }) => rows(current.db, `
    SELECT json_extract(ref.value,'$.token'), q.printed_label, f.sha256, d.original_filename
    FROM json_each(?) ref
    JOIN question q ON q.id=json_extract(ref.value,'$.id')
    LEFT JOIN question_revision r ON r.question_id=q.id AND r.id=json_extract(ref.value,'$.revision')
    LEFT JOIN extraction_run er ON er.id=r.extraction_run_id
    JOIN paper_document pd ON pd.paper_id=q.paper_id
    JOIN document d ON d.id=pd.document_id AND d.kind='question_paper'
    JOIN local_file f ON f.id=d.file_id
    WHERE (json_extract(ref.value,'$.revision') IS NULL OR r.id IS NOT NULL)
      AND (er.document_id IS NULL OR er.document_id=d.id)
  `, [JSON.stringify(refs)]),
  hasRevision: ({ key, revision }) => Boolean(rows(current.db,
    "SELECT 1 FROM question_revision WHERE id=? AND question_id=?", [revision, Number(key.slice(6))])[0]),
  question: ({ revision, document }) => ({ ...readQuestion(current.db, revision, document), performance: performanceOf(current.db, [revision]).get(revision) ?? [] }),
  // List filters read on first use (question-explorer.js deferred facts).
  contentFacts: ({ revisions }) => readContentFacts(current.db, revisions),
  // The words of the syllabus points each question is tagged with, for search.
  syllabusTagWords: ({ questions }) => tagWords(current.db, questions),
  async fileSubjects() {
    const remote = await hostedCatalogue(current.file.peepRemote, { operation: "fileSubjects" });
    return remote?.subjects ?? readFileSubjects(current.db);
  },
  async assetPage(filters) {
    const remote = await hostedCatalogue(current.file.peepRemote, { operation: "assets", filters });
    return remote?.assets ?? readAssetPage(current.db, filters);
  },
  async paperTree() {
    const remote = await hostedCatalogue(current.file.peepRemote, { operation: "papers" });
    return remote?.tree ?? readPaperTree(current.db);
  },
  async syllabusDirectory() {
    const remote = await hostedCatalogue(current.file.peepRemote, { operation: "syllabuses" });
    return remote?.syllabuses ?? readSyllabusDirectory(current.db);
  },
  // The syllabuses of some questions, by question ID or by their original's
  // hash: [[ID or hash, board, code], …].
  syllabusesOf: ({ questions = [], originals = [] }) => [
    ...rows(current.db, `SELECT DISTINCT q.id, s.awarding_body, s.code FROM question q JOIN paper_entry pe ON pe.paper_id=q.paper_id
      JOIN syllabus_edition e ON e.id=pe.edition_id JOIN syllabus s ON s.id=e.syllabus_id WHERE q.id IN (SELECT value FROM json_each(?))`, [JSON.stringify(questions)]),
    ...rows(current.db, `SELECT DISTINCT f.sha256, s.awarding_body, s.code FROM local_file f JOIN document d ON d.file_id=f.id
      JOIN paper_document pd ON pd.document_id=d.id JOIN paper_entry pe ON pe.paper_id=pd.paper_id JOIN syllabus_edition e ON e.id=pe.edition_id
      JOIN syllabus s ON s.id=e.syllabus_id WHERE f.sha256 IN (SELECT value FROM json_each(?))`, [JSON.stringify(originals)])],
  // Every question of the papers these questions belong to, by question ID or by
  // their original's hash, as open gives them: an exam's own questions, while
  // the page holds one page of the library.
  paperQuestions({ questions = [], originals = [] }) {
    const papers = rows(current.db, `SELECT paper_id FROM question WHERE id IN (SELECT value FROM json_each(?))
      UNION SELECT pd.paper_id FROM local_file f JOIN document d ON d.file_id=f.id JOIN paper_document pd ON pd.document_id=d.id
      WHERE f.sha256 IN (SELECT value FROM json_each(?))`, [JSON.stringify(questions), JSON.stringify(originals)]).map(([id]) => id);
    return papers.length ? readBank(current.db, { documents: [], selectedPapers: papers }) : { documents: [], questions: [] };
  },
  // The names saved syllabuses give their papers (question-hierarchy.js).
  paperNames: () => paperNames(current.db),
  async syllabusTagTree({ questions }) {
    const remote = !questions && await hostedCatalogue(current.file.peepRemote, { operation: "points" });
    return remote ? remote.points : tagTree(current.db, questions);
  },
  // The given shown revisions whose question the Peep / LLM / Human switch
  // offers a Human reading: only revisions extracted from a corrected document
  // can, and humanEntry decides each of those exactly as interpretations does.
  humanReadings({ revisions }) {
    const db = current.db, started = performance.now();
    if (!rows(db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='human_correction'").length) return [];
    const wanted = new Set(revisions), found = [];
    // The page shows no Human reading when interpretations fails; neither does this.
    const offered = (question, document) => { try { return Boolean(humanEntry(db, question, document)); } catch { return false; } };
    for (const [revision, question, document] of rows(db, `SELECT r.id, r.question_id, er.document_id
        FROM (SELECT DISTINCT document_id FROM human_correction) h CROSS JOIN extraction_run er ON er.document_id = h.document_id
        CROSS JOIN question_revision r ON r.extraction_run_id = er.id`))
      if (wanted.has(revision) && offered(question, document)) found.push(revision);
    console.log(`Peep Human readings read: ${((performance.now() - started) / 1000).toFixed(1)} s (${found.length} questions)`);
    return found;
  },
  // How the library files its syllabuses, to suggest an edition for a reading.
  // editions: the first exam years of those whose content is saved.
  syllabusList() {
    const db = current.db, saved = new Map();
    if (rows(db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='syllabus_edition_span'").length)
      for (const [syllabus, first] of rows(db, "SELECT e.syllabus_id, s.first_exam_year FROM syllabus_edition_span s JOIN syllabus_edition e ON e.id=s.edition_id"))
        saved.set(syllabus, [...(saved.get(syllabus) ?? []), first]);
    return rows(db, "SELECT id, awarding_body, code, qualification, title FROM syllabus ORDER BY awarding_body, code")
      .map(([id, board, code, qualification, title]) => ({ board, code, qualification, title, editions: saved.get(id) ?? [] }));
  },
  // Which of these document readings and tag files, by the digest of their text, are saved.
  savedReadings({ digests }) {
    const tags = savedTagFiles(current.db, digests);
    if (!rows(current.db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='document_import_batch'").length) return tags;
    return [...tags, ...rows(current.db, "SELECT payload_sha256 FROM document_import_batch WHERE payload_sha256 IN (SELECT value FROM json_each(?))",
      [JSON.stringify(digests)]).map(([sha256]) => sha256)];
  },
  // The PDFs saved readings were made from, each once: where it is filed, or null
  // with the names it was read under and the edition of its first reading.
  // digests: only these; otherwise all that are not filed yet.
  syllabusPdfs({ digests } = {}) {
    const db = current.db, found = new Map();
    if (!rows(db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='document_import_source'").length) return [];
    for (const [sha256, filename, path, edition] of rows(db, `SELECT s.sha256, s.original_filename, f.relative_path, json_extract(r.configuration_json, '$.confirmed_edition')
      FROM document_import_source s JOIN document_import_batch b ON b.id=s.batch_id JOIN derivation_run r ON r.id=b.derivation_run_id
        LEFT JOIN document d ON d.id=s.document_id LEFT JOIN local_file f ON f.id=d.file_id
      WHERE ${digests ? "s.sha256 IN (SELECT value FROM json_each(?))" : "s.document_id IS NULL"} ORDER BY s.batch_id`, digests ? [JSON.stringify(digests)] : [])) {
      const pdf = found.get(sha256) ?? { sha256, path: null, edition: JSON.parse(edition ?? "null"), names: [] };
      // As the library has the syllabus, so that its page finds the folder.
      if (pdf.edition) pdf.edition.qualification = rows(db, "SELECT qualification FROM syllabus WHERE awarding_body=? AND code=?", [pdf.edition.board, pdf.edition.code])[0]?.[0] ?? pdf.edition.qualification;
      pdf.path ??= path;
      if (!pdf.names.includes(filename)) pdf.names.push(filename);
      found.set(sha256, pdf);
    }
    return [...found.values()];
  },
  // Saved syllabus editions, newest first, without their content: what each is,
  // the version held (editionChanges), how many topics it has, those since
  // withdrawn included, and whether a later version is known. There may be
  // hundreds, so each question is asked once for all of them. reading: the last
  // reading saved; while it stays the same, so does every edition's content.
  syllabusEditions({ previous } = {}) {
    const db = current.db, full = syllabusTables(db);
    // The editions each is recorded as following (syllabus_lineage), where it is not its own syllabus's previous one.
    const follows = new Map();
    if (rows(db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='syllabus_lineage'").length)
      for (const [edition, parent] of rows(db, "SELECT edition_id, parent_edition_id FROM syllabus_lineage WHERE review_state<>'rejected'"))
        follows.set(edition, [...(follows.get(edition) ?? []), parent]);
    const reading = JSON.stringify([full, rows(db, "SELECT max(id) FROM document_import_batch")[0][0], [...follows]]);
    if (previous === reading) return { reading };
    const topics = new Map(rows(db, "SELECT edition_id, count(*) FROM syllabus_node WHERE kind='topic' GROUP BY edition_id"));
    const versions = new Map();
    if (full) for (const [edition, version] of rows(db, `SELECT DISTINCT edition_id, json_extract(data_json, '$.attributes."peep.change.v1".version')
      FROM syllabus_other WHERE category='change'`)) versions.set(edition, [...(versions.get(edition) ?? []), version]);
    const editions = rows(db, full ? `SELECT e.id, s.awarding_body, s.code, s.qualification, s.title, e.first_exam_year,
          CASE WHEN p.edition_id IS NULL THEN e.last_exam_year ELSE p.last_exam_year END, coalesce(p.publication_version, e.publication_version)
        FROM syllabus_edition e JOIN syllabus s ON s.id=e.syllabus_id LEFT JOIN syllabus_edition_span p ON p.edition_id=e.id
        WHERE p.edition_id IS NOT NULL OR e.id IN (SELECT value FROM json_each(?)) ORDER BY 2, 3, 6 DESC, 1`
      : `SELECT e.id, s.awarding_body, s.code, s.qualification, s.title, e.first_exam_year, e.last_exam_year, e.publication_version
        FROM syllabus_edition e JOIN syllabus s ON s.id=e.syllabus_id WHERE e.id IN (SELECT value FROM json_each(?)) ORDER BY 2, 3, 6 DESC, 1`,
      [JSON.stringify([...topics.keys()])]);
    return { reading, editions: editions.map(([id, board, code, qualification, title, first, last, version]) =>
      ({ id, board, code, qualification, title, first, last, version, topics: topics.get(id) ?? 0, follows: follows.get(id) ?? [],
        outstanding: (versions.get(id) ?? []).some((other) => isLater(other, version)) })) };
  },
  // For a scheme of work: which points the library's questions are tagged with,
  // in every edition of the given syllabuses, each [board, code]; and the
  // content of those editions, with whether each point is a heading. Rejected
  // tags are left out. outside: the parts on content a syllabus does not have
  // (outsideMarks). objectives: the assessment objective each tagged part is
  // chiefly about, as the topmost one its tag is under: [[question, part, address]].
  topicTags({ syllabuses }) {
    const db = current.db;
    const editions = rows(db, `SELECT e.id, s.awarding_body, s.code, e.first_exam_year FROM syllabus_edition e JOIN syllabus s ON s.id=e.syllabus_id
      WHERE EXISTS (SELECT 1 FROM json_each(?) w WHERE json_extract(w.value, '$[0]')=s.awarding_body AND json_extract(w.value, '$[1]')=s.code)
        AND EXISTS (SELECT 1 FROM syllabus_node n WHERE n.edition_id=e.id)`, [JSON.stringify(syllabuses)]);
    const ids = JSON.stringify(editions.map(([id]) => id));
    const nodes = rows(db, "SELECT id, edition_id, parent_id, node_key, kind, coalesce(title, outcome_text) FROM syllabus_node WHERE edition_id IN (SELECT value FROM json_each(?))", [ids])
      .map(([id, edition, parent, key, kind, title]) => ({ id, edition, parent, key, kind, title }));
    const facets = facetsOf(nodes), isContent = (id) => facets.get(id) === "content";
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const objective = (id) => { let node = byId.get(id); while (facets.get(node.parent) === "objective") node = byId.get(node.parent); return node.key; };
    const tagged = rows(db, "SELECT 1 FROM pragma_table_info('part_syllabus_tag') WHERE name='question_id'").length ? rows(db, `SELECT DISTINCT question_id, node_id, relation, part_path
      FROM part_syllabus_tag WHERE node_id IN (SELECT id FROM syllabus_node WHERE edition_id IN (SELECT value FROM json_each(?)))
        AND review_state IN ('proposed', 'approved')`, [ids]) : [];
    return { editions, points: nodes.filter(({ id }) => isContent(id)).map(({ id, edition, key, parent, kind, title }) => [id, edition, key, parent, title, HEADINGS.includes(kind)]),
      tags: tagged.filter(([, node]) => isContent(node)), outside: outsideMarks(db, { syllabuses }),
      objectives: [...new Set(tagged.filter(([, node, relation]) => facets.get(node) === "objective" && ["primary", "combination"].includes(relation))
        .map(([question, node, , part]) => JSON.stringify([question, part, objective(node)])))].map((each) => JSON.parse(each)) };
  },
  // What question-demands.js detailsOf reads of the given revisions: { parts:
  // [[id, revision, path, marks or null]], blocks: [[part, choice, its label, kind, text]] }.
  suggestionFacts({ revisions }) {
    const chosen = JSON.stringify(revisions), db = current.db, own = "SELECT id FROM question_part WHERE revision_id IN (SELECT value FROM json_each(?))";
    return { performance: [...performanceOf(db, revisions)],
      parts: rows(db, `SELECT id, revision_id, part_path, maximum_marks FROM question_part WHERE revision_id IN (SELECT value FROM json_each(?)) ORDER BY revision_id, part_path`, [chosen]),
      blocks: [...rows(db, `SELECT part_id, NULL, NULL, kind, plain_text FROM content_block WHERE part_id IN (${own}) AND choice_id IS NULL AND kind<>'response_space' ORDER BY part_id, position`, [chosen]),
        ...rows(db, `SELECT c.part_id, c.id, c.label, b.kind, b.plain_text FROM question_choice c JOIN content_block b ON b.choice_id=c.id WHERE c.part_id IN (${own}) ORDER BY c.part_id, c.position, b.position`, [chosen])] };
  },
  // The content of one saved edition: its points (syllabus-points.js) in tree
  // order, each with its address, what a tag on it is about and whether the
  // syllabus still has it; the changes recorded for it (editionChanges); its
  // choices of content; its exam make-up. Of several editions, the one that has
  // the given point, or else the first.
  syllabusEdition({ editions, point = null }) {
    const db = current.db, full = syllabusTables(db);
    const holder = rows(db, "SELECT edition_id FROM syllabus_node WHERE id=?", [point])[0]?.[0];
    const id = editions.includes(holder) ? holder : editions[0];
    const makeup = () => {
      const weightings = rows(db, "SELECT id, component_id, route_id, percentage, approximate FROM syllabus_weighting WHERE edition_id=? ORDER BY id", [id])
        .map(([weighting, component, route, percentage, approximate]) => ({ component, route, percentage, approximate: Boolean(approximate),
          objectives: rows(db, "SELECT node_id FROM syllabus_weighting_objective WHERE weighting_id=? ORDER BY node_id", [weighting]).map(([node]) => node) }));
      const papers = editionPapers(db, id);
      return {
        components: rows(db, `SELECT id, component_code, parent_component_id, printed_label, title, method, duration_minutes, maximum_marks, question_count,
            question_format, content_sets_json, grade_range FROM syllabus_component WHERE edition_id=? ORDER BY id`, [id])
          .map(([id, code, parent, label, title, method, duration, marks, questionCount, questionFormat, sets, gradeRange]) =>
            ({ id, code, parent, label, title, method, duration, marks, questionCount, questionFormat, sets: JSON.parse(sets), gradeRange, papers: papers.codes[code] ?? 0 })),
        routes: rows(db, "SELECT id, title, grade_range FROM syllabus_route WHERE edition_id=? ORDER BY id", [id]).map(([route, title, gradeRange]) => ({
          id: route, title, gradeRange, members: rows(db, `SELECT c.component_code, rc.choice_group FROM syllabus_route_component rc
            JOIN syllabus_component c ON c.id=rc.component_id WHERE rc.route_id=? ORDER BY c.id`, [route]).map(([code, group]) => ({ code, group })) })),
        weightings, papers: papers.total,
        other: rows(db, `SELECT category, count(*), sum(reconciliation_state='unreconciled') FROM syllabus_other WHERE edition_id=? AND category<>'item'
          GROUP BY category ORDER BY category`, [id]).map(([category, count, waiting]) => ({ category, count, waiting })),
        links: rows(db, "SELECT predicate, count(*) FROM syllabus_relation WHERE edition_id=? GROUP BY predicate ORDER BY predicate", [id])
          .map(([predicate, count]) => ({ predicate, count })),
        sets: rows(db, "SELECT set_key, label FROM syllabus_content_set WHERE edition_id=? ORDER BY position, id", [id]).map(([key, label]) => ({ key, label })),
        tracks: rows(db, "SELECT id, track_key, label FROM syllabus_track WHERE edition_id=? ORDER BY position, id", [id]).map(([track, key, label]) => ({ key, label,
          sets: rows(db, `SELECT s.set_key FROM syllabus_track_content_set t JOIN syllabus_content_set s ON s.id=t.content_set_id WHERE t.track_id=?`, [track]).map(([key]) => key) })),
      };
    };
    // Each point's content sets, details and what the reading attaches to it, by
    // point: items printed under it (guiding and linking questions) and items
    // that name it (guidance). about: the other points such an item is printed
    // under, names, or shares with its counterpart elsewhere. Changes and choices
    // are told apart from these.
    const add = (map, node, value) => map.set(node, [...(map.get(node) ?? []), value]);
    const sets = new Map(), links = new Map(), details = new Map(), options = new Map();
    if (full) {
      for (const [node, key] of rows(db, `SELECT ns.node_id, s.set_key FROM syllabus_node_content_set ns JOIN syllabus_content_set s ON s.id=ns.content_set_id
        WHERE s.edition_id=? ORDER BY s.position, s.id`, [id])) add(sets, node, key);
      for (const [node, withdrawn, hours, availability, blocks] of rows(db, `SELECT d.node_id, d.batch_id<s.batch_id,
          json_extract(d.data_json, '$.attributes."peep.teaching_hours.v1".entries'), json_extract(d.data_json, '$.attributes."peep.availability.v1".entries'),
          json_extract(d.data_json, '$.blocks')
        FROM syllabus_node n JOIN syllabus_node_detail d ON d.node_id=n.id JOIN syllabus_edition_span s ON s.edition_id=n.edition_id WHERE n.edition_id=?`, [id]))
        details.set(node, { withdrawn: Boolean(withdrawn), hours: JSON.parse(hours) ?? [], availability: JSON.parse(availability), pieces: textPieces(JSON.parse(blocks)) });
      const items = new Map(rows(db, `SELECT id, parent_node_id, category, printed_label, title, content_text FROM syllabus_other
        WHERE edition_id=? AND category NOT IN ('item','change','choice_group') ORDER BY position, id`, [id]).map(([item, parent, category, label, title, text]) =>
        [item, { id: item, category, label, title, text, parent, on: new Set(parent == null ? [] : [parent]), about: new Set(parent == null ? [] : [parent]) }]));
      for (const [from, node, other, predicate] of rows(db, `SELECT from_other_id, to_node_id, to_other_id, predicate FROM syllabus_relation
        WHERE edition_id=? AND from_other_id IS NOT NULL AND (to_node_id IS NOT NULL OR to_other_id IS NOT NULL)`, [id])) {
        const item = items.get(from), counterpart = items.get(other);
        if (node != null) { item?.on.add(node); item?.about.add(node); if (predicate === "option") add(options, from, node); }
        else if (item?.parent != null && counterpart?.parent != null) { item.about.add(counterpart.parent); counterpart.about.add(item.parent); }
      }
      for (const { id, category, label, title, text, on, about } of items.values())
        for (const node of on) add(links, node, { id, category, label, title, text, about: [...about].filter((other) => other !== node) });
    }
    const nodes = rows(db, `SELECT id, parent_id, node_key, printed_label, kind, tier, title, outcome_text
      FROM syllabus_node WHERE edition_id=? ORDER BY position, id`, [id])
      .map(([id, parent, key, label, kind, tier, title, text]) => ({ id, parent, address: isAddress(key) ? key : null, label, kind, tier, title, text,
        withdrawn: false, hours: [], ...details.get(id), sets: sets.get(id) ?? [], links: links.get(id) ?? [] }));
    const facets = facetsOf(nodes);
    for (const node of nodes) node.facet = facets.get(node.id);
    // The PDFs its readings were made from, where the library has filed them.
    const folder = full && syllabusFolder(rows(db, `SELECT s.awarding_body AS board, s.code, s.qualification, e.first_exam_year AS first
      FROM syllabus_edition e JOIN syllabus s ON s.id=e.syllabus_id WHERE e.id=?`, [id])[0]);
    const pdfs = full ? rows(db, `SELECT d.original_filename, f.relative_path FROM local_file f JOIN document d ON d.file_id=f.id
      WHERE f.relative_path>? AND f.relative_path<? AND d.kind='syllabus' ORDER BY d.id`, [folder + "/", folder + "0"]).map(([name, path]) => ({ name, path })) : [];
    return { id, nodes, pdfs, changes: full ? editionChanges(db, id).changes : [], makeup: full ? makeup() : null,
      choices: full ? rows(db, `SELECT id, title, content_text, json_extract(data_json, '$.attributes."peep.availability.v1".entries') FROM syllabus_other
        WHERE edition_id=? AND category='choice_group' ORDER BY position, id`, [id])
        .map(([choice, title, text, availability]) => ({ title, text, availability: JSON.parse(availability), options: options.get(choice) ?? [] }))
        .filter((choice) => choice.options.length) : [] };
  },
  // Syllabuses with examiner reports or grade threshold sheets, by code. Finding
  // them on older banks without document_by_kind reads every document, so the result is kept
  // (known, seriesKnown) and only documents added since are read. A save that
  // interrupts the reading loses one stretch of it, not all.
  seriesSubjects({ known }, report) {
    const db = current.db, last = rows(db, "SELECT coalesce(max(id), 0) FROM document")[0][0];
    if (!seriesKnown) seriesKnown = known;
    if (!seriesKnown || seriesKnown.through > last) seriesKnown = { through: 0, found: [] };
    const found = new Map(seriesKnown.found.map(each => [JSON.stringify(each.slice(0, 2)), each]));
    while (seriesKnown.through < last) {
      const through = Math.min(last, seriesKnown.through + 4000);
      report?.({ value: seriesKnown.through, max: last });
      for (const [board, code, kind, id] of rows(db, `SELECT DISTINCT i.awarding_body, i.syllabus_code, d.kind, d.id
          FROM document d CROSS JOIN document_identity i ON i.document_id=d.id
          WHERE d.id > ? AND d.id <= ? AND d.kind IN ('grade_threshold','examiner_report')`, [seriesKnown.through, through])) {
        const key = JSON.stringify([board, code]);
        if (!found.has(key)) found.set(key, [board, code, [], []]);
        found.get(key)[kind === "grade_threshold" ? 2 : 3].push(id);
      }
      seriesKnown = { through, found: [...found.values()] };
    }
    const names = new Map(rows(db, "SELECT awarding_body, code, title, qualification FROM syllabus")
      .map(([board, code, ...name]) => [JSON.stringify([board, code]), name]));
    return { known: seriesKnown, subjects: [...found].map(([key, [board, code, thresholds, reports]]) => {
      let [subject, qualification] = names.get(key) ?? [];
      if (!subject) [subject, qualification] = rows(db, `SELECT json_extract(identification_json,'$.syllabus_reference.subject'),
        json_extract(identification_json,'$.syllabus_reference.qualification') FROM document_occurrence
        WHERE document_id=? AND json_extract(identification_json,'$.syllabus_reference.subject') IS NOT NULL LIMIT 1`, [Math.max(...thresholds, ...reports)])[0] ?? [];
      return { board, code, thresholds: thresholds.length, reports: reports.length, subject: subject ?? "", qualification: qualification ?? "" };
    }).sort((a, b) => a.code < b.code ? -1 : a.code > b.code ? 1 : 0) };
  },
  // One syllabus's sheets and reports, with the readings saved for its sheets.
  seriesDocuments({ board, code }) {
    const known = seriesKnown?.found.find(each => each[0] === board && each[1] === code);
    return rows(current.db, `SELECT DISTINCT d.id, d.kind, d.original_filename, f.sha256, f.byte_count,
      f.relative_path, f.media_type, i.exam_year, i.series_code, json_extract(d.metadata_json,'$.thresholds')
    FROM ${known ? "json_each(?3) k CROSS JOIN document_identity i ON i.document_id=k.value" : "document_identity i"} CROSS JOIN document d ON d.id=i.document_id JOIN local_file f ON f.id=d.file_id
    WHERE i.awarding_body=?1 AND i.syllabus_code=?2 AND d.kind IN ('grade_threshold','examiner_report')`,
      [board, code, ...(known ? [JSON.stringify([...known[2], ...known[3]])] : [])])
    .map(([id, kind, name, sha256, size, path, media_type, year, series, thresholds]) => ({ id, kind, name, sha256, size, path, media_type,
      year, series, thresholds: thresholds && JSON.parse(thresholds), saved: true, papers: [], origins: [] }));
  },
  // Export part of this library (export-dialog.js): what can be chosen, and what a choice holds.
  exportChoices: () => exportChoices(current.db),
  exportSummary: ({ selection }) => exportSummary(current.db, selection, current.file.size),
  // Figures stored in the database by older libraries.
  asset({ path }) {
    const value = rows(current.db, `SELECT f.media_type,c.content FROM local_file f
      JOIN file_content c ON c.file_id=f.id WHERE f.relative_path=?`, [path])[0];
    return value ? { mediaType: value[0], image: value[1] } : null;
  },
  async plan({ file, options, documents }) {
    const opened = file && !sameFile(file, current.file) ? await openReader(file) : current;
    try {
      const { db } = opened;
      // A working-set check must neither scan unrelated runs nor replace
      // the complete maintenance plan's incremental cache.
      if (documents) {
        const assessments = assess(db, { documents });
        return { candidates: scan(db, { ...options, sampling: false }, assessments), unaffected: unaffectedOf(assessments) };
      }
      // Only documents saved since the last plan are assessed again.
      const glyphs = JSON.stringify(glyphAssignments(db));
      const changed = assessed?.glyphs === glyphs ? changedDocuments(db, assessed.mark) : null;
      const since = !changed && listed ? changedDocuments(db, listed.mark) : null;
      const mark = listingMark(db);
      const assessments = changed?.length === 0 ? assessed.assessments : assess(db, changed ? { documents: changed, previous: assessed.assessments }
        : since ? { documents: since, listed: listed.sources } : {});
      // Paths are read only while a priority asks for them, then kept the same way.
      const paths = changed?.length === 0 && assessed.paths ? assessed.paths : options?.priority?.length
        ? documentPaths(db, changed && assessed.paths ? { documents: changed, previous: assessed.paths }
          : since ? { documents: since, listed: listed.sources } : {}) : undefined;
      listed = undefined;
      assessed = mark && { mark, glyphs, assessments, paths };
      return { reverted: revertedUpdate(assessments), counts: updateCounts(assessments),
        // Without options the plan is only looked at (assessVersions).
        ...(options ? { candidates: scan(db, options, assessments, paths) }
          : { candidates: scan(db, { sampling: false }, assessments), unaffected: unaffectedOf(assessments) }),
        // The maths second opinion is planned only when asked: it reads every latest run's diagnostics.
        ...(options?.opinions && { opinions: opinionScan(db, assessments) }) };
    }
    finally { if (opened !== current) opened.db.close(); }
  },
  // What the maths second opinion reads of one paper's latest run.
  async opinionInput({ file, candidate }) {
    const opened = file && !sameFile(file, current.file) ? await openReader(file) : current;
    try { return opinionInput(opened.db, candidate); }
    finally { if (opened !== current) opened.db.close(); }
  },
  // Second opinions go into their runs' diagnostics, which the list does not show.
  opinionSave: ({ file, entries }) => edit(file, (db, listing) => {
    db.run("BEGIN IMMEDIATE");
    recordOpinions(db, entries);
    db.run("COMMIT");
    listing.keep();
  }),
  // A person's choice between Peep's pieces and the second reading of a formula.
  chooseReading: ({ file, choice }) => edit(file, (db, listing) => {
    db.run("BEGIN IMMEDIATE");
    chooseReading(db, choice);
    db.run("COMMIT");
    listing.keep();
  }),
  revert: ({ file, proof }) => edit(file, (db, listing) => {
    revertActivation(db, proof);
    listing.append({ documents: rows(db, "SELECT document_id FROM extraction_run WHERE id=?", [proof.runId]).map(([id]) => id) });
  }),
  // The failure is kept in whiskers_job, which the list does not show.
  async fail({ file, candidate, message, schema }) {
    const { Database } = await openSqlite();
    const reference = new Database();
    try {
      reference.run(schema);
      return await edit(file, (db, listing) => {
        db.run("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE");
        migrateBankSchema(db, reference);
        recordFailure(db, candidate, message);
        db.run("COMMIT");
        listing.keep();
      });
    } finally { reference.close(); }
  },
  // Explicit prototype operation only, never scheduled on open or by intake.
  async prepareSearchBatch({ file, batches }) {
    const { db } = await openFile(file);
    try {
      const search = indexQuestionBatch(db, batches);
      return { search, changes: db.changes() };
    } finally { db.close(); }
  },
  async prepareSearchRemoval({ file }) {
    const { Database } = await openSqlite();
    const { db } = await openFile(file);
    try {
      return removeQuestionSearch(db, Database) ? db.changes() : null;
    } finally { db.close(); }
  },
  // Store the list this library opens with: the first time, after a save that
  // did not keep it current, or to fold a long tail of additions into it.
  // Returns the pages to save, or null when there is no list to store for this file.
  async saveListing({ file, schema }) {
    const held = current && sameFile(file, current.file) ? current.held : undefined;
    const { Database } = await openSqlite();
    const reference = new Database();
    let saved = false;
    try {
      reference.run(schema);
      const changes = await edit(file, db => {
        // Read before the table is added: a schema change also advances the counter.
        const contents = held ?? readListing(db)?.contents;
        if (!contents) return;
        addMissingTables(db, reference);
        // A schema served without the table (a stale copy) stores nothing.
        if (!rows(db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='library_listing'").length) return;
        saveListing(db, contents);
        saved = true;
      });
      return saved ? changes : null;
    } finally { reference.close(); }
  },
  // Peep's, an LLM's and a person's reading of one question, in default order:
  // LLM, Peep, then Human, whose corrections are hints rather than a finished
  // reading (schema/native-formats.md, D2).
  // Revisions carry Peep's (extraction run) and an LLM's (AI derivation run);
  // a person's is the latest debugger corrections saved for the question's paper.
  interpretations({ revision }) {
    const db = current.db;
    const found = rows(db, `SELECT r.question_id, er.document_id FROM question_revision r
      LEFT JOIN extraction_run er ON er.id=r.extraction_run_id WHERE r.id=?`, [revision])[0];
    if (!found) return [];
    const [question, document] = found, result = [];
    const latest = (kind, where) => {
      const row = rows(db, `SELECT r.id, coalesce(d.created_at, r.created_at) FROM question_revision r
        LEFT JOIN derivation_run d ON d.id=r.derivation_run_id
        WHERE r.question_id=? AND r.review_state NOT IN ('rejected','superseded') AND ${where}
        ORDER BY r.id=? DESC, r.id DESC LIMIT 1`, [question, revision])[0];
      if (row) result.push({ kind, revision: row[0], at: row[1] });
    };
    latest("peep", "r.extraction_run_id IS NOT NULL AND r.derivation_run_id IS NULL");
    latest("llm", "d.producer_kind='ai'");
    if (document != null && rows(db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='human_correction'").length) {
      const human = humanEntry(db, question, document);
      if (human) result.push(human);
    }
    const priority = ["llm", "peep", "human"];
    return result.sort((a, b) => priority.indexOf(a.kind) - priority.indexOf(b.kind));
  },
  // The merged corrections' needed JSON only, never the evidence captures.
  correction({ ids }) {
    return corrections(current.db, ids).map(({ id, run, report, corrections: list, operations, rejectedCandidates }) =>
      ({ id, run, report, corrections: list, operations, rejectedCandidates }));
  },
  // A person's debugger corrections, kept as a human derivation run. Changes no
  // revision. A later save from the same debugger session replaces the earlier.
  async correct({ file, schema, record }) {
    const { Database } = await openSqlite();
    const reference = new Database();
    try {
      reference.run(schema);
      return await edit(file, (db, listing) => {
        db.run("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE");
        addMissingTables(db, reference);
        for (const [run] of rows(db, `SELECT id FROM derivation_run WHERE producer_kind='human'
            AND purpose='extraction-correction' AND json_extract(configuration_json,'$.session')=?`, [record.session])) {
          db.run("DELETE FROM human_correction WHERE derivation_run_id=?", [run]);
          db.run("DELETE FROM derivation_run WHERE id=?", [run]);
        }
        db.run(`INSERT INTO derivation_run (purpose, producer_kind, producer_ref, configuration_json)
          VALUES ('extraction-correction', 'human', 'peep-debugger', json_object('session', ?))`, [record.session]);
        const run = rows(db, "SELECT last_insert_rowid()")[0][0];
        db.run(`INSERT INTO human_correction (derivation_run_id, document_id, extraction_run_id, question_revision_id, report, corrections_json)
          VALUES (?, ?, ?, ?, ?, ?)`, [run, record.document, record.run ?? null, record.revision ?? null, record.report, record.corrections]);
        db.run("COMMIT");
        listing.keep();
      });
    } finally { reference.close(); }
  },
  // A verified source document kept without extraction: a mark scheme or the
  // other original of a paper whose cover two syllabi share, attached to its
  // paper already in the library, or source material (IB case studies,
  // pre-released statements, Cambridge inserts and transcripts) linked only by its identities, so its paper may be
  // imported before or after. One transaction; it refuses an original already
  // in the library and a mark scheme or original whose paper the library does not hold.
  // overlay: the changes of the sources before it in the same save.
  async catalogueSource({ file, schema, source, overlay }) {
    const { sha256, size, path, kind, filename, metadata, identification, sourcePath, paper } = source;
    let summary = null, documentId, foreignKeyMs;
    const shared = kind === "question_paper" && metadata?.syllabus?.length > 1;
    // A recording is material only once a person confirmed its filename's claim.
    const recording = kind === "resource" && cambridgeRecordingTypes.includes(metadata?.type) && Boolean(metadata?.confirmation?.at);
    // Examiner reports and grade threshold sheets serve a series.
    const threshold = kind === "grade_threshold" || kind === "examiner_report";
    const material = recording || threshold || isPaperMaterial(kind, metadata?.type);
    const mediaType = recording ? "audio/mpeg" : "application/pdf";
    if ((source.mediaType ?? "application/pdf") !== mediaType) throw new Error("Unexpected media type for this source.");
    if (kind !== "mark_scheme" && !shared && !material) throw new Error("Only mark schemes, shared originals, inserts and source material can be kept as sources here.");
    if (material && !(source.identities?.length && source.identities.every((identity) => Array.isArray(identity) && [6, 7].includes(identity.length))))
      throw new Error("Source material needs the identity of its paper.");
    if (!/^[0-9a-f]{64}$/.test(sha256 ?? "") || !Number.isSafeInteger(size) || size < 0) throw new Error("Invalid original.");
    const { Database } = await openSqlite();
    const reference = new Database();
    try {
      reference.run(schema);
      return await edit(file, (db, listing) => {
        db.run("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE");
        upkeepSchema(db, reference, kind === "mark_scheme");
        if (rows(db, "SELECT 1 FROM local_file WHERE sha256=?", [sha256]).length)
          throw new Error("This original is already in the library.");
        if (rows(db, "SELECT 1 FROM local_file WHERE relative_path=?", [path]).length)
          throw new Error("Another original is already stored at " + path + ".");
        const [board, code, year, series, component, variant, language = ""] = paper;
        // A reissue with different bytes is held for review, not kept beside the first.
        if (threshold && source.identities.some(([b, c, y, s]) => rows(db, `SELECT 1 FROM document_identity i JOIN document d ON d.id=i.document_id
            WHERE d.kind=? AND i.awarding_body=? AND i.syllabus_code=? AND i.exam_year=? AND i.series_code=?`, [kind, b, c, y, s]).length))
          throw new Error(`The library already holds a different ${kind === "grade_threshold" ? "grade threshold sheet" : "examiner report"} for this series. Compare the two before keeping this one.`);
        const papers = material ? [] : rows(db, `SELECT DISTINCT pe.paper_id FROM paper_entry pe
          JOIN syllabus_edition se ON se.id=pe.edition_id JOIN syllabus s ON s.id=se.syllabus_id
          WHERE s.awarding_body=? AND s.code=? AND pe.exam_year=? AND pe.series_code=? AND pe.component_code=? AND pe.variant_code=? AND pe.language=?`,
          [board, code, year, series, component, variant ?? "", language]);
        if (!material && papers.length !== 1) throw new Error(papers.length ? "More than one paper matches this mark scheme." : "Its question paper is not in the library.");
        // Reading and listening comprehension of a language are both its Paper 2: a
        // scheme joins only the paper on the same skill.
        const skill = (record) => /^(reading|listening) comprehension/.exec(record?.booklet ?? "")?.[1];
        if (kind === "mark_scheme" && skill(metadata)) {
          const other = rows(db, `SELECT d.metadata_json FROM paper_document pd JOIN document d ON d.id=pd.document_id
            WHERE pd.paper_id=? AND d.kind='question_paper'`, [papers[0][0]]).map(([text]) => skill(JSON.parse(text || "{}"))).find((name) => name && name !== skill(metadata));
          if (other) throw new Error(`This is the mark scheme of the ${skill(metadata)} paper; the library's Paper 2 is the ${other} paper.`);
        }
        // Only the same paper: entered under exactly the codes this cover prints.
        if (shared) {
          const codes = rows(db, `SELECT s.code FROM paper_entry pe JOIN syllabus_edition se ON se.id=pe.edition_id
            JOIN syllabus s ON s.id=se.syllabus_id WHERE pe.paper_id=? AND s.awarding_body=? AND pe.exam_year=?
            AND pe.series_code=? AND pe.component_code=? AND pe.variant_code=? AND pe.language=?`,
            [papers[0][0], board, year, series, component, variant ?? "", language]).map(([code]) => code).sort();
          if (JSON.stringify(codes) !== JSON.stringify([...metadata.syllabus].sort()))
            throw new Error("The paper in the library is not entered under the syllabi this cover prints.");
        }
        db.run("INSERT INTO local_file (sha256, relative_path, media_type, byte_count) VALUES (?, ?, ?, ?)", [sha256, path, mediaType, size]);
        const fileId = rows(db, "SELECT last_insert_rowid()")[0][0];
        db.run("INSERT INTO document (file_id, kind, original_filename, metadata_json) VALUES (?, ?, ?, ?)",
          [fileId, kind, filename, JSON.stringify(metadata ?? {})]);
        documentId = rows(db, "SELECT last_insert_rowid()")[0][0];
        db.run(`INSERT INTO document_occurrence (document_id, original_filename, source_path, member_path, identification_json)
          VALUES (?, ?, ?, '', ?)`, [documentId, filename, sourcePath ?? "", JSON.stringify(identification ?? {})]);
        const identities = material ? source.identities : (shared ? metadata.syllabus : [code]).map((each) => [board, each, year, series, component, variant, language]);
        for (const [board, code, year, series, component, variant, language = ""] of identities)
          db.run(`INSERT INTO document_identity (document_id, awarding_body, syllabus_code, exam_year, series_code, component, variant, language)
            VALUES (?,?,?,?,?,?,?,?)`, [documentId, board, code, year, series, component, variant ?? "", language]);
        if (!material) db.run("INSERT INTO paper_document (paper_id, document_id) VALUES (?, ?)", [papers[0][0], documentId]);
        // Answers read from the scheme (answer keys or written groups), linked
        // to the paper's questions by label.
        if (source.scheme?.entries?.length || levelsOnly(source.scheme)) summary = saveSchemeEntries(db, documentId, papers[0][0], source.scheme, timestamp());
        // foreign_keys=ON (set before BEGIN; no constraint is deferred) refuses a bad
        // reference as it is written. A whole-database foreign_key_check here read
        // the entire library on every save (24 s at 771 MiB) and could find nothing new.
        db.run("COMMIT");
        listing.append({ documents: [documentId] });
      }, overlay).then((changes) => Object.assign(changes, { summary, documentId, foreignKeyMs }));
    } finally { reference.close(); }
  },
  // Originals filed under the wrong qualification folder, whose place is free,
  // and IB reading comprehension filed as listening comprehension's paper.
  async misfiled({ file, limit }) {
    const { db } = await openFile(file);
    try {
      const free = ({ to }) => to && !rows(db, "SELECT 1 FROM local_file WHERE relative_path=?", [to]).length;
      const qualification = ["8", "9"].flatMap((lead) => rows(db, `SELECT id, relative_path, sha256 FROM local_file WHERE relative_path GLOB ? ORDER BY relative_path`,
        [`Cambridge/IGCSE/${lead}*`]))
        .map(([id, path, sha256]) => ({ id, path, sha256, to: refiledPath(path) }))
        .filter(free);
      return [...qualification, ...readingPapers(db).filter(free)].slice(0, limit);
    } finally { db.close(); }
  },
  // Record filed syllabus PDFs as documents of the library, once the files are in
  // place: [{ sha256, filename, path, size }]. Readings of them link to the document.
  fileSyllabusPdfs({ file, pdfs }) {
    return edit(file, (db, listing) => {
      const documents = [];
      db.run("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE");
      for (const { sha256, filename, path, size } of pdfs) {
        let document = rows(db, "SELECT d.id FROM document d JOIN local_file f ON f.id=d.file_id WHERE f.sha256=?", [sha256])[0]?.[0];
        if (document == null) {
          db.run("INSERT INTO local_file (sha256, relative_path, media_type, byte_count) VALUES (?, ?, 'application/pdf', ?)", [sha256, path, size]);
          db.run("INSERT INTO document (file_id, kind, original_filename) VALUES (last_insert_rowid(), 'syllabus', ?)", [filename]);
          document = rows(db, "SELECT last_insert_rowid()")[0][0];
          documents.push(document);
        }
        db.run("UPDATE document_import_source SET document_id=? WHERE sha256=? AND document_id IS NULL", [document, sha256]);
      }
      db.run("COMMIT");
      if (documents.length) listing.append({ documents }); else listing.keep();
    });
  },
  // Their new paths, once the files are in place (library-storage.js refileOriginals).
  refile({ file, moves }) {
    let documents;
    return edit(file, (db, listing) => {
      db.run("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE");
      for (const { id, path, sha256, to, reading } of moves) {
        if (!rows(db, "SELECT 1 FROM local_file WHERE id=? AND relative_path=? AND sha256=?", [id, path, sha256]).length)
          throw new Error("The library changed while this was being prepared. Try again.");
        db.run("UPDATE local_file SET relative_path=? WHERE id=?", [to, id]);
        if (!reading) continue;
        db.run("UPDATE document_identity SET variant='RE' WHERE document_id=? AND awarding_body='IB' AND variant=''", [reading.document]);
        db.run("UPDATE document SET metadata_json=json_set(metadata_json, '$.variant_option', 'RE') WHERE id=?", [reading.document]);
        db.run("UPDATE paper_entry SET variant_code='RE' WHERE paper_id=? AND variant_code=''", [reading.paper]);
      }
      documents = rows(db, `SELECT id FROM document WHERE file_id IN (${moves.map(({ id }) => Number(id)).join(",")})`).map(([id]) => id);
      db.run("COMMIT");
      listing.append({ documents });
    }).then((changes) => Object.assign(changes, { documents }));
  },
  // Read answers again for a mark scheme already in the library, replacing only
  // this importer's earlier reading of it.
  async extractScheme({ file, schema, documentId, sha256, scheme, overlay }) {
    if (!scheme?.entries?.length && !levelsOnly(scheme)) throw new Error("No answers were read from this mark scheme.");
    const { Database } = await openSqlite();
    const reference = new Database();
    let summary, foreignKeyMs;
    try {
      reference.run(schema);
      return await edit(file, (db, listing) => {
        db.run("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE");
        addMissingTables(db, reference);
        syncIndexes(db, reference);
        if (!rows(db, `SELECT 1 FROM document d JOIN local_file f ON f.id=d.file_id
            WHERE d.id=? AND d.kind='mark_scheme' AND f.sha256=?`, [documentId, sha256]).length)
          throw new Error("This mark scheme is no longer in the library as it was.");
        const papers = rows(db, "SELECT paper_id FROM paper_document WHERE document_id=?", [documentId]);
        if (papers.length !== 1) throw new Error(papers.length ? "This mark scheme is linked to more than one paper." : "This mark scheme is not linked to a paper.");
        const outside = Boolean(assess(db, { documents: [documentId] }).get(documentId)?.unaffected);
        summary = saveSchemeEntries(db, documentId, papers[0][0], scheme, timestamp(), outside);
        // foreign_keys=ON (set before BEGIN; no constraint is deferred) refuses a bad
        // reference as it is written. A whole-database foreign_key_check here read
        // the entire library on every save (24 s at 771 MiB) and could find nothing new.
        db.run("COMMIT");
        listing.append({ documents: [documentId] });
      }, overlay).then((changes) => Object.assign(changes, { summary, foreignKeyMs }));
    } finally { reference.close(); }
  },
  // A reviewed syllabus reading (schema/ai-document), kept whole and projected
  // into the syllabus tables. verified: source key -> SHA-256 the host checked
  // against the original PDF. An identical reading changes nothing.
  async importSyllabus({ file, schema, text, payloadSha256, verified, reviewer, identity }) {
    if (!/^[0-9a-f]{64}$/.test(payloadSha256 ?? "")) throw new Error("Invalid reading digest.");
    const { Database } = await openSqlite();
    const reference = new Database();
    let summary;
    try {
      reference.run(schema);
      return await edit(file, (db, listing) => {
        db.run("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE");
        addMissingTables(db, reference);
        syncIndexes(db, reference);
        summary = projectSyllabus(db, { text, payloadSha256, verified, receivedAt: timestamp(), reviewer, identity });
        db.run("COMMIT");
        // Of all this, the library's list shows only the syllabus's name, beside the
        // papers filed under it; a first reading can supply it.
        if (!summary.renamed) listing.keep();
        else listing.append({ documents: rows(db, `SELECT DISTINCT pd.document_id FROM paper_document pd JOIN paper_entry pe ON pe.paper_id=pd.paper_id
          JOIN syllabus_edition e ON e.id=pe.edition_id JOIN syllabus s ON s.id=e.syllabus_id WHERE s.awarding_body=? AND s.code=?`,
        [identity.board, identity.code]).map(([id]) => id) });
      }).then((changes) => Object.assign(changes, { summary }));
    } finally { reference.close(); }
  },
  // A file of syllabus tags (syllabus-tags.js): those that can be placed are
  // saved as proposals, the others are told in the summary. The words each was
  // judged on are fingerprinted between the reading and the write, which the
  // one holder of the file makes on the same pages.
  async importSyllabusTags({ file, schema, text, payloadSha256 }) {
    if (!/^[0-9a-f]{64}$/.test(payloadSha256 ?? "")) throw new Error("Invalid tags file digest.");
    const tagFile = readPointFile(text);
    const { Database } = await openSqlite();
    const reference = new Database();
    const { db } = await openFile(file);
    try {
      reference.run(schema);
      const listing = trackListing(db);
      // A file of links between syllabuses takes the same route (syllabus-links.js).
      const { placed, unplaced } = tagFile.links ? placeLinks(db, tagFile) : placeTags(db, tagFile);
      const fingerprints = new Map();
      for (const { words } of tagFile.links ? [] : placed)
        if (!fingerprints.has(words)) fingerprints.set(words, Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(words))),
          (byte) => byte.toString(16).padStart(2, "0")).join(""));
      db.run("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE");
      addMissingTables(db, reference);
      syncIndexes(db, reference);
      const summary = (tagFile.links ? saveLinks : saveTags)(db, { file: tagFile, sha256: payloadSha256, placed, unplaced, fingerprints, createdAt: timestamp() });
      db.run("COMMIT");
      // Nothing the library's list shows.
      listing.keep();
      return Object.assign(db.changes(), { summary });
    } finally { db.close(); reference.close(); }
  },
  // Confirmed glyph readings, by assignment key.
  glyphAssignments: () => glyphAssignments(current.db),
  // A person's reading of one glyph (text) or its removal (text null). It is an
  // input of every later extraction; maintenance updates the affected papers.
  async assignGlyph({ file, schema, assignment: { key, text, document, page } }) {
    if (!/^(outline:[0-9a-f]{64}|name:[^/]+\/.+)$/.test(key ?? "")) throw new Error("This glyph has no assignment key.");
    if (text != null && !(Array.from(text).length >= 1 && Array.from(text).length <= 4 && !/[\p{Cc}\p{Co}\uFFFD]/u.test(text)))
      throw new Error("Enter one to four printable characters.");
    const { Database } = await openSqlite();
    const reference = new Database();
    try {
      reference.run(schema);
      return await edit(file, (db, listing) => {
        db.run("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE");
        addMissingTables(db, reference);
        if (text == null) db.run("DELETE FROM glyph_assignment WHERE key=?", [key]);
        else db.run(`INSERT INTO glyph_assignment (key, text, example_document_id, example_page) VALUES (?, ?, ?, ?)
          ON CONFLICT(key) DO UPDATE SET text=excluded.text, example_document_id=excluded.example_document_id,
          example_page=excluded.example_page, assigned_at=CURRENT_TIMESTAMP`, [key, text, document ?? null, page ?? null]);
        db.run("COMMIT");
        listing.keep();
      });
    } finally { reference.close(); }
  },
  reportPerformance: ({ document }) => reportPerformance(current.db, document),
  // What an examiner report says of its questions' difficulty (report-tagging.js).
  async savePerformance({ file, schema, request }) {
    const { Database } = await openSqlite();
    const reference = new Database();
    let summary;
    try {
      reference.run(schema);
      const changes = await edit(file, (db, listing) => {
        db.run("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE");
        addMissingTables(db, reference);
        summary = savePerformance(db, { ...request, run: { ...request.run, at: timestamp() } });
        db.run("COMMIT");
        listing.keep();
      });
      return { ...changes, summary };
    } finally { reference.close(); }
  },
  // Open problem reports on one question, newest first; none in an older bank.
  questionFlags: ({ question }) =>
    rows(current.db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='question_flag'").length
      ? rows(current.db, `SELECT id, view, note, created_at FROM question_flag
          WHERE question_id=? AND resolved_at IS NULL ORDER BY id DESC`, [question])
        .map(([id, view, note, created]) => ({ id, view, note, created }))
      : [],
  // A person's report that a question looks wrong, or (clear) the closing of
  // its open reports. Changes nothing the list or extraction reads.
  async flagQuestion({ file, schema, flag: { question, revision, view, note = "", clear } }) {
    if (!Number.isInteger(question)) throw new Error("This question is not saved in the library.");
    if (!clear && !["paper", "native"].includes(view)) throw new Error("Unknown preview view.");
    if (note.length > 2000) throw new Error("Keep the note under 2,000 characters.");
    const { Database } = await openSqlite();
    const reference = new Database();
    try {
      reference.run(schema);
      return await edit(file, (db, listing) => {
        db.run("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE");
        addMissingTables(db, reference);
        if (clear) db.run("UPDATE question_flag SET resolved_at=? WHERE question_id=? AND resolved_at IS NULL", [timestamp(), question]);
        else db.run("INSERT INTO question_flag (question_id, revision_id, view, note, created_at) VALUES (?, ?, ?, ?, ?)",
          [question, revision ?? null, view, note, timestamp()]);
        db.run("COMMIT");
        listing.keep();
      });
    } finally { reference.close(); }
  },
  // Developer review queue (Review workspace): complete native charts on the
  // revision each question shows that no one has checked or flagged, Cambridge
  // IGCSE and IB DP first, newest first (native-formats.md D12); translated
  // entries left out. Then the open flags and standing checks, newest first.
  reviewQueue: () => {
    const has = (name) => rows(current.db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?", [name]).length > 0;
    if (!has("native_object")) return { charts: [], flagged: [], checked: [] };
    const flags = has("question_flag"), checks = has("question_check");
    const about = `(SELECT d.original_filename FROM paper_document pd JOIN document d ON d.id = pd.document_id
        WHERE pd.paper_id = q.paper_id AND d.kind = 'question_paper' ORDER BY d.id LIMIT 1),
      (SELECT sy.qualification || ' ' || sy.code FROM paper_entry e JOIN syllabus_edition ed ON ed.id = e.edition_id
        JOIN syllabus sy ON sy.id = ed.syllabus_id WHERE e.paper_id = q.paper_id ORDER BY sy.code LIMIT 1),
      (SELECT MAX(e.exam_year) FROM paper_entry e WHERE e.paper_id = q.paper_id),
      (SELECT MIN(e.series_code) FROM paper_entry e WHERE e.paper_id = q.paper_id), q.printed_label`;
    const item = ([question, paper, syllabus, year, series, label, ...rest]) => ({ question, paper, syllabus, year, series, label, rest });
    // Only built-in format ids and block slots enter these SQL literals.
    const listed = DRAWING_FORMATS.filter(drawing => drawing.listed);
    const formats = listed.map(({ format }) => `'${format}'`).join(", ");
    const aliases = listed.filter(({ format, slot }) => format !== slot)
      .map(({ format, slot }) => `WHEN '${format}' THEN '${slot}'`).join(" ");
    // Start with the format index, not a shown-revision lookup for every
    // question. Group candidates before fetching paper display metadata.
    const charts = rows(current.db, `WITH candidates AS (
      SELECT q.id, group_concat(DISTINCT CASE n.format
        WHEN 'chart' THEN coalesce(json_extract(n.value, '$.kind'), 'chart') ${aliases} ELSE n.format END) AS kind
      FROM native_object n CROSS JOIN content_block b ON b.id = n.block_id
      CROSS JOIN question_part p ON p.id = b.part_id
      CROSS JOIN question_revision r ON r.id = p.revision_id
      CROSS JOIN question q ON q.id = r.question_id
      WHERE n.format IN ('chart', ${formats}) AND n.completeness = 'complete'
        AND r.id = ${shownRevision("", "q", true)}
        AND NOT EXISTS (SELECT 1 FROM paper_entry e WHERE e.paper_id = q.paper_id AND e.language <> '')
        ${checks ? "AND NOT EXISTS (SELECT 1 FROM question_check k WHERE k.question_id = q.id AND k.withdrawn_at IS NULL)" : ""}
        ${flags ? "AND NOT EXISTS (SELECT 1 FROM question_flag f WHERE f.question_id = q.id AND f.resolved_at IS NULL)" : ""}
      GROUP BY q.id
    ) SELECT q.id, ${about}, candidates.kind FROM candidates JOIN question q ON q.id = candidates.id`).map(item).map(({ rest: [kind], ...entry }) => ({ ...entry, kind }));
    const priority = (entry) => /^(IGCSE|IBDP) /.test(entry.syllabus ?? "") ? 0 : 1;
    charts.sort((a, b) => priority(a) - priority(b) || (b.year ?? 0) - (a.year ?? 0) || String(a.paper).localeCompare(String(b.paper))
      || String(a.label).localeCompare(String(b.label), undefined, { numeric: true }));
    const flagged = !flags ? [] : rows(current.db, `SELECT q.id, ${about}, group_concat(f.note, ' · '), max(f.created_at)
      FROM question_flag f JOIN question q ON q.id = f.question_id WHERE f.resolved_at IS NULL GROUP BY q.id ORDER BY max(f.id) DESC`)
      .map(item).map(({ rest: [note, created], ...entry }) => ({ ...entry, note, created }));
    const checked = !checks ? [] : rows(current.db, `SELECT q.id, ${about}, max(k.created_at)
      FROM question_check k JOIN question q ON q.id = k.question_id WHERE k.withdrawn_at IS NULL GROUP BY q.id ORDER BY max(k.id) DESC`)
      .map(item).map(({ rest: [created], ...entry }) => ({ ...entry, created }));
    return { charts, flagged, checked };
  },
  // Standing checks that a question looks right in Native, newest first; none
  // in an older bank. kept: the checked revision is still in the library.
  questionChecks: ({ question }) =>
    rows(current.db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='question_check'").length
      ? rows(current.db, `SELECT id, revision_id, created_at, revision_id IN (SELECT id FROM question_revision)
          FROM question_check WHERE question_id=? AND withdrawn_at IS NULL ORDER BY id DESC`, [question])
        .map(([id, revision, created, kept]) => ({ id, revision, created, kept: Boolean(kept) }))
      : [],
  // A person's check that a question looks right in Native on the revision
  // shown, or (withdraw) the undoing of that revision's checks. A new check
  // replaces the question's checks on other revisions, which releases them to
  // pruning. Changes nothing the list reads.
  async checkQuestion({ file, schema, check: { question, revision, withdraw } }) {
    if (!Number.isInteger(question)) throw new Error("This question is not saved in the library.");
    if (!Number.isInteger(revision)) throw new Error("This question has no saved reading to check.");
    const { Database } = await openSqlite();
    const reference = new Database();
    try {
      reference.run(schema);
      return await edit(file, (db, listing) => {
        db.run("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE");
        addMissingTables(db, reference);
        if (withdraw) db.run("UPDATE question_check SET withdrawn_at=? WHERE question_id=? AND revision_id=? AND withdrawn_at IS NULL",
          [timestamp(), question, revision]);
        else {
          db.run("UPDATE question_check SET withdrawn_at=? WHERE question_id=? AND revision_id IS NOT ? AND withdrawn_at IS NULL",
            [timestamp(), question, revision]);
          db.run("INSERT INTO question_check (question_id, revision_id, created_at) VALUES (?, ?, ?)", [question, revision, timestamp()]);
        }
        db.run("COMMIT");
        listing.keep();
      });
    } finally { reference.close(); }
  },
  // The map of related syllabuses and the links of one pair (syllabus-links.js).
  syllabusLinkSummary: () => linkSummary(current.db),
  syllabusLinks: ({ edition, other }) => linksBetween(current.db, edition, other),
  syllabusChanges: ({ edition, parent }) => changesSince(current.db, edition, parent),
  // A person accepts or rejects links between syllabuses, or takes a verdict back.
  async reviewSyllabusLinks({ file, verdicts }) {
    if (!Array.isArray(verdicts)) throw new Error("No verdicts were given.");
    return await edit(file, (db, listing) => {
      db.run("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE");
      reviewLinks(db, verdicts);
      db.run("COMMIT");
      listing.keep();
    });
  },
  // The syllabus tags of one question (syllabus-tags.js questionTags).
  // taggable: the library holds points of the question's syllabus to tag it with.
  questionTags: ({ question, board, code }) => ({ tags: questionTags(current.db, question), outside: outsideMarks(current.db, { question }),
    taggable: board != null && pointChoices(current.db, board, code).editions.length > 0 }),
  pointChoices: ({ board, code }) => pointChoices(current.db, board, code),
  proposedBelow: ({ points, least }) => proposedBelow(current.db, points, least),
  // A person accepts or rejects tags of one question, takes a verdict back, or
  // adds tags of their own (add).
  // The list's own rows are unchanged; its tag words and tree are read again.
  // Or, with accept { points, least }, every confident proposal on those points
  // and below them is accepted (syllabus-tags.js acceptBelow).
  async reviewSyllabusTags({ file, review: { question, verdicts = [], add = [], accept } }) {
    if (accept ? !Array.isArray(accept.points) || !accept.points.length || typeof accept.least !== "number"
      : !Number.isInteger(question) || !Array.isArray(verdicts) || !Array.isArray(add)) throw new Error("This question is not saved in the library.");
    return await edit(file, (db, listing) => {
      db.run("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE");
      if (accept) acceptBelow(db, accept.points, accept.least);
      else {
        reviewTags(db, question, verdicts);
        addTags(db, question, add);
      }
      db.run("COMMIT");
      listing.keep();
    });
  },
  async create({ schema }) {
    const { Database } = await openSqlite();
    const db = new Database();
    try {
      db.run(schema);
      return db.export();
    } finally { db.close(); }
  },
};

let queue = Promise.resolve();
let latestPage;
self.onmessage = ({ data: { id, type, ...request } }) => {
  if (["page", "openPaged", "open", "rebase"].includes(type)) latestPage = id;
  queue = queue.then(async () => {
    // Progress reaches the page while the operation is still running.
    try { postMessage({ id, result: await operations[type](request, progress => postMessage({ id, progress }), () => latestPage !== id) }); }
    catch (error) { postMessage({ id, error: { name: error.name, message: error.message } }); }
  });
};
