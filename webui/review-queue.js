// Developer review queue (Review workspace). Pure: the database arrives from
// the library worker.
import { DRAWING_FORMATS } from "./native/formats.js";
import { rows } from "./question-rows.js";
import { shownRevision } from "./shown-revision.js";

const ENOUGH = 50, PAPERS = 8, WHILE = 4000;
const has = (db, name) => rows(db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?", [name]).length > 0;
const ABOUT = `(SELECT d.original_filename FROM paper_document pd JOIN document d ON d.id = pd.document_id
    WHERE pd.paper_id = q.paper_id AND d.kind = 'question_paper' ORDER BY d.id LIMIT 1),
  (SELECT sy.qualification || ' ' || sy.code FROM paper_entry e JOIN syllabus_edition ed ON ed.id = e.edition_id
    JOIN syllabus sy ON sy.id = ed.syllabus_id WHERE e.paper_id = q.paper_id ORDER BY sy.code LIMIT 1),
  (SELECT MAX(e.exam_year) FROM paper_entry e WHERE e.paper_id = q.paper_id),
  (SELECT MIN(e.series_code) FROM paper_entry e WHERE e.paper_id = q.paper_id), q.printed_label`;
const item = ([question, paper, syllabus, year, series, label, ...rest]) => ({ question, paper, syllabus, year, series, label, rest });

// Papers in the order they are judged: Cambridge IGCSE and IB DP first, newest
// year first, then by syllabus, session and paper; translated papers left out.
const orders = new WeakMap();
function paperOrder(db) {
  if (orders.has(db)) return orders.get(db);
  const papers = new Map(), translated = new Set();
  for (const [id, qualification, code, year, series, component, variant, language] of rows(db, `SELECT pe.paper_id, s.qualification, s.code,
      pe.exam_year, pe.series_code, pe.component_code, pe.variant_code, pe.language
      FROM paper_entry pe JOIN syllabus_edition e ON e.id=pe.edition_id JOIN syllabus s ON s.id=e.syllabus_id ORDER BY pe.paper_id, s.code`)) {
    if (language) translated.add(id);
    const held = papers.get(id);
    if (held) held.year = Math.max(held.year, year);
    else papers.set(id, { id, later: qualification === "IGCSE" || qualification === "IBDP" ? 0 : 1, year, name: [code, series, component, variant].join("_") });
  }
  const order = [...papers.values()].filter(({ id }) => !translated.has(id)).sort((a, b) => a.later - b.later || b.year - a.year
    || (a.name < b.name ? -1 : a.name > b.name ? 1 : a.id - b.id));
  orders.set(db, order);
  return order;
}

// The next complete native charts and drawings, on the revision each question
// shows, that no one has checked or flagged (native-formats.md D12), by whole
// papers: some 50, or as many as a few seconds' reading finds.
// after: the paper the last page ended with, by its place in the order (a paper
// saved meanwhile moves nothing). → { charts, after: null at the end, year: how far it got }.
// The first page also has the open flags and the standing checks, newest first.
export function reviewQueue(db, after) {
  if (!has(db, "native_object")) return { charts: [], after: null, flagged: [], checked: [] };
  const flags = has(db, "question_flag"), checks = has(db, "question_check");
  // Only built-in format ids and block slots enter these SQL literals.
  const listed = DRAWING_FORMATS.filter(drawing => drawing.listed);
  const formats = listed.map(({ format }) => `'${format}'`).join(", ");
  const aliases = listed.filter(({ format, slot }) => format !== slot)
    .map(({ format, slot }) => `WHEN '${format}' THEN '${slot}'`).join(" ");
  const waiting = `WITH candidates AS (
    SELECT w.key AS place, q.id, group_concat(DISTINCT CASE n.format
      WHEN 'chart' THEN coalesce(json_extract(n.value, '$.kind'), 'chart') ${aliases} ELSE n.format END) AS kind
    FROM json_each(?) w CROSS JOIN question q ON q.paper_id = w.value
    CROSS JOIN question_part p ON p.revision_id = ${shownRevision("", "q", true)}
    CROSS JOIN content_block b ON b.part_id = p.id
    CROSS JOIN native_object n ON n.block_id = b.id
    WHERE n.format IN ('chart', ${formats}) AND n.completeness = 'complete'
      ${checks ? "AND NOT EXISTS (SELECT 1 FROM question_check k WHERE k.question_id = q.id AND k.withdrawn_at IS NULL)" : ""}
      ${flags ? "AND NOT EXISTS (SELECT 1 FROM question_flag f WHERE f.question_id = q.id AND f.resolved_at IS NULL)" : ""}
    GROUP BY q.id
  ) SELECT q.id, ${ABOUT}, c.kind, c.place FROM candidates c JOIN question q ON q.id = c.id`;
  const order = paperOrder(db), until = performance.now() + WHILE, charts = [];
  let at = after == null ? 0 : order.findIndex(({ id }) => id === after) + 1;
  if (after != null && !at) throw new Error("The papers have changed. Open Review again.");
  while (at < order.length && charts.length < ENOUGH && performance.now() < until) {
    const papers = order.slice(at, at + PAPERS);
    const found = rows(db, waiting, [JSON.stringify(papers.map(({ id }) => id))]).map(item)
      .map(({ rest: [kind, place], ...entry }) => ({ entry: { ...entry, kind }, place }))
      .sort((a, b) => a.place - b.place || String(a.entry.label).localeCompare(String(b.entry.label), undefined, { numeric: true }));
    // End with the paper that reaches the number, so that no paper is split.
    const last = found[ENOUGH - charts.length - 1]?.place ?? papers.length - 1;
    charts.push(...found.filter(({ place }) => place <= last).map(({ entry }) => entry));
    at += last + 1;
  }
  const page = { charts, after: at < order.length ? order[at - 1].id : null, year: order[at - 1]?.year };
  if (after != null) return page;
  const flagged = !flags ? [] : rows(db, `SELECT q.id, ${ABOUT}, group_concat(f.note, ' · '), max(f.created_at)
    FROM question_flag f JOIN question q ON q.id = f.question_id WHERE f.resolved_at IS NULL GROUP BY q.id ORDER BY max(f.id) DESC`)
    .map(item).map(({ rest: [note, created], ...entry }) => ({ ...entry, note, created }));
  const checked = !checks ? [] : rows(db, `SELECT q.id, ${ABOUT}, max(k.created_at)
    FROM question_check k JOIN question q ON q.id = k.question_id WHERE k.withdrawn_at IS NULL GROUP BY q.id ORDER BY max(k.id) DESC`)
    .map(item).map(({ rest: [created], ...entry }) => ({ ...entry, created }));
  return { ...page, flagged, checked };
}
