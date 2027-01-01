// Optional projection, never a source of question content. Only a complete
// build for the current listing stamp and search normalisation may be queried.
import { enrichQuestionPage, readQuestionIds } from "./browse-questions.js";
import { tagWords } from "./syllabus-tags.js";
import { SEARCH_SCHEMA } from "./question-search-schema.js";

const rows = (db, sql, params) => db.exec(sql, params)[0]?.values ?? [];
// Bump for changes to the searchable fields, labels or tag composition.
const version = "search-v1:" + Intl.DateTimeFormat().resolvedOptions().locale;

function installed(db) {
  return rows(db, "SELECT sql FROM sqlite_schema WHERE name='question_search'")[0]?.[0];
}

export function searchCurrent(db, state) {
  return state?.version === version && state.complete === true && installed(db) === SEARCH_SCHEMA;
}

// Each question's stored body and the one it should have.
function compareIds(db, ids) {
  const page = { rows: readQuestionIds(db, ids) };
  enrichQuestionPage(db, page, { scan: true, wording: true });
  const tags = new Map(tagWords(db, page.rows.map(row => row.id)));
  const fresh = new Map(page.rows.map(row => [row.id, row.search + (tags.get(row.id) ?? "")]));
  const stored = new Map(rows(db, "SELECT rowid, body FROM question_search WHERE rowid IN (SELECT value FROM json_each(?))",
    [JSON.stringify(ids)]));
  return { fresh, stored };
}

function refreshIds(db, ids) {
  if (!ids.length) return;
  const { fresh, stored } = compareIds(db, ids);
  for (const id of ids) {
    if (stored.get(id) === fresh.get(id)) continue;
    if (stored.has(id)) db.run("DELETE FROM question_search WHERE rowid=?", [id]);
    if (fresh.has(id)) db.insert("INSERT INTO question_search(rowid,body) VALUES(?,?)", [id, fresh.get(id)]);
  }
}

// One slice of a private transaction. Its final continuation is stored with
// the change counter. A writer that cannot account for a change drops it.
export function buildSearchBatch(db, state) {
  const schema = installed(db);
  if (schema && schema !== SEARCH_SCHEMA) throw new Error("Unrecognised question search table.");
  const resume = schema && state?.version === version && state.complete === false && Number.isSafeInteger(state.after);
  if (!schema) db.run(SEARCH_SCHEMA);
  const { ids, more } = nextIds(db, resume ? state.after : undefined);
  refreshIds(db, ids);
  return { version, complete: !more, after: more ? ids.at(-1) : undefined };
}

// The next 100 questions after this one. Merge two bounded seeks. Walk old
// postings too, so rebuilding removes deleted IDs without dropping a potentially
// multi-gigabyte table at once.
function nextIds(db, after) {
  const next = (table, key) => rows(db, `SELECT ${key} FROM ${table}
    ${after == null ? "" : "WHERE " + key + " > ?"} ORDER BY ${key} LIMIT 101`,
    after == null ? [] : [after]).flat();
  const ids = [...new Set([...next("question", "id"), ...next("question_search", "rowid")])].sort((a, b) => a - b);
  return { ids: ids.slice(0, 100), more: ids.length > 100 };
}

// Where a repair starts, for a library that has the index but lost its mark: a
// broad change drops the mark, and background saves check the rows again.
export const repairStart = (db) => installed(db) === SEARCH_SCHEMA ? { version, complete: false, after: 0 } : undefined;

// One repair step without writing: the state after the next 100 questions, and
// which of them are out of date (tools/hosted/search-repair.mjs).
export function checkSearchBatch(db, state) {
  const { ids, more } = nextIds(db, state.after), { fresh, stored } = compareIds(db, ids);
  return { state: { version, complete: !more, after: more ? ids.at(-1) : undefined }, stale: ids.filter(id => stored.get(id) !== fresh.get(id)) };
}
// Such steps, made elsewhere on this very file: { from, state, stale }. The state
// a save may start from once the stale ones are refreshed, or undefined.
export function checkedStart(db, state, checked) {
  const from = state?.version === version && state.complete === false ? state.after : state?.complete && state.version === version ? null : 0;
  return checked?.state.version === version && checked.from === from && installed(db) === SEARCH_SCHEMA ? checked.state : undefined;
}
export const refreshSearch = (db, ids) => { for (let at = 0; at < ids.length; at += 100) refreshIds(db, ids.slice(at, at + 100)); };

// Capture changes that a listing delta alone cannot identify: removed rows,
// revisions, old paper placements and tag-only reviews. The temporary tables
// and triggers exist only on the private writer. Broad changes to shared
// metadata invalidate rather than publish a possibly incomplete shortlist.
export function trackSearch(db, state) {
  if (state?.version !== version || installed(db) !== SEARCH_SCHEMA) return;
  if (state.complete !== true && !(state.complete === false && Number.isSafeInteger(state.after))) return;
  db.run(`CREATE TEMP TABLE IF NOT EXISTS search_dirty(id INTEGER PRIMARY KEY);
    DELETE FROM temp.search_dirty;
    CREATE TEMP TABLE IF NOT EXISTS search_invalid(reason TEXT PRIMARY KEY);
    DELETE FROM temp.search_invalid;
    CREATE TEMP TABLE IF NOT EXISTS search_points(id INTEGER PRIMARY KEY);
    DELETE FROM temp.search_points;`);
  // 501 is an overflow marker, not a partial update. Stop recording IDs
  // during large merges or mass tag reviews once invalidation is certain.
  function watch(table, action, statement, condition = "WHEN (SELECT count(*) FROM search_dirty) <= 500") {
    const name = "search_" + table + "_" + action.split(" ")[0];
    db.run(`CREATE TEMP TRIGGER IF NOT EXISTS ${name} AFTER ${action} ON main.${table}
      ${condition}
      BEGIN ${statement} END`);
  }
  for (const [table, key] of [["question", "id"], ["question_revision", "question_id"], ["part_syllabus_tag", "question_id"]]) {
    const mark = side => `INSERT INTO search_dirty VALUES (${side}.${key}) ON CONFLICT DO NOTHING;`;
    watch(table, "INSERT", mark("NEW"));
    watch(table, "DELETE", mark("OLD"));
    // Accepting a proposed tag changes no words (syllabus-tags.js tagWords), and
    // is done for thousands at once.
    const same = table === "part_syllabus_tag" ? ` AND (OLD.question_id IS NOT NEW.question_id OR OLD.node_id IS NOT NEW.node_id
      OR (OLD.review_state IN ('proposed','approved')) IS NOT (NEW.review_state IN ('proposed','approved')))` : "";
    watch(table, "UPDATE", mark("OLD") + mark("NEW"), "WHEN (SELECT count(*) FROM search_dirty) <= 500" + same);
  }
  for (const table of ["paper_entry", "paper_document", "paper_resource"]) {
    const mark = side => `INSERT INTO search_dirty SELECT id FROM question WHERE paper_id=${side}.paper_id
      LIMIT 501 ON CONFLICT DO NOTHING;`;
    watch(table, "INSERT", mark("NEW"));
    watch(table, "DELETE", mark("OLD"));
    watch(table, "UPDATE", mark("OLD") + mark("NEW"));
  }
  for (const [table, columns] of [
    ["syllabus", "title, awarding_body, code"], ["syllabus_edition", "syllabus_id"],
  ]) {
    const invalidate = "INSERT INTO search_invalid VALUES ('shared metadata') ON CONFLICT DO NOTHING;";
    const changed = columns.split(", ").map(column => `OLD.${column} IS NOT NEW.${column}`).join(" OR ");
    watch(table, "UPDATE OF " + columns, invalidate, "WHEN " + changed);
    watch(table, "DELETE", invalidate, "");
  }
  // A document's name and kind are found through its papers and extractions. One
  // that is deleted leaves them first, which the triggers above record.
  watch("document", "UPDATE OF original_filename, file_id, kind", `INSERT INTO search_dirty
      SELECT q.id FROM paper_document pd JOIN question q ON q.paper_id=pd.paper_id WHERE pd.document_id=NEW.id
      UNION SELECT r.question_id FROM extraction_run er JOIN question_revision r ON r.extraction_run_id=er.id WHERE er.document_id=NEW.id
      LIMIT 501 ON CONFLICT DO NOTHING;`,
    "WHEN OLD.original_filename IS NOT NEW.original_filename OR OLD.file_id IS NOT NEW.file_id OR OLD.kind IS NOT NEW.kind");
  // A point's words are found through the questions tagged with it or below it.
  watch("syllabus_node", "UPDATE OF node_key, parent_id, title, outcome_text", "INSERT INTO search_points VALUES (NEW.id) ON CONFLICT DO NOTHING;",
    "WHEN OLD.node_key IS NOT NEW.node_key OR OLD.parent_id IS NOT NEW.parent_id OR OLD.title IS NOT NEW.title OR OLD.outcome_text IS NOT NEW.outcome_text");
  watch("syllabus_node", "DELETE", "INSERT INTO search_invalid VALUES ('shared metadata') ON CONFLICT DO NOTHING;", "");
  return delta => {
    if (rows(db, "SELECT 1 FROM temp.search_invalid LIMIT 1").length) return;
    if (rows(db, "SELECT 1 FROM temp.search_points LIMIT 1").length)
      db.run(`INSERT OR IGNORE INTO temp.search_dirty
        WITH RECURSIVE below(id, edition_id) AS (
          SELECT id, edition_id FROM syllabus_node WHERE id IN (SELECT id FROM temp.search_points)
          UNION SELECT n.id, n.edition_id FROM below
            JOIN syllabus_node n ON n.edition_id=below.edition_id AND n.parent_id=below.id)
        SELECT DISTINCT t.question_id FROM below JOIN part_syllabus_tag t ON t.node_id=below.id LIMIT 501`);
    // Includes sibling questions affected by a section or wording edit.
    if (delta?.questions.length > 500) return;
    for (const question of delta?.questions ?? [])
      db.insert("INSERT OR IGNORE INTO temp.search_dirty VALUES (?)", [Number(question.key.slice(6))]);
    const changed = rows(db, "SELECT id FROM temp.search_dirty ORDER BY id LIMIT 501").flat();
    if (changed.length > 500) return;
    // During a build, only rows behind the frontier need an immediate fix.
    const dirty = state.complete ? changed : changed.filter(id => id <= state.after);
    for (let start = 0; start < dirty.length; start += 100) refreshIds(db, dirty.slice(start, start + 100));
    return state;
  };
}

// FTS is only a candidate generator. Quote the entire phrase (including any
// embedded quotes) and recheck literal, already-normalised substring matches.
export function searchClause(term) {
  // A short substring has no trigram. Scan only the stored wording.
  if (!/^.{3}/us.test(term)) return { predicate: "instr(body, ?) > 0", args: [term] };
  // The trigrams in a row are the wording itself: no match needs reading again.
  return { predicate: "question_search MATCH ?", args: ['"' + term.replaceAll('"', '""') + '"'] };
}

// While collecting every facet domain the caller already has a bounded
// page of IDs. Check the stored wording instead of reconstructing it.
export function matchingIds(db, term, ids) {
  return new Set(rows(db, `SELECT rowid FROM question_search
    WHERE rowid IN (SELECT value FROM json_each(?)) AND instr(body, ?) > 0`,
    [JSON.stringify(ids), term]).flat());
}

export function searchTotal(db, term) {
  const { predicate, args } = searchClause(term);
  return rows(db, `SELECT count(*) FROM question_search WHERE ${predicate}`, args)[0][0];
}

// Every question found, in order.
export function searchIds(db, term) {
  const { predicate, args } = searchClause(term);
  return rows(db, `SELECT rowid FROM question_search WHERE ${predicate} ORDER BY rowid`, args).map(([id]) => id);
}

export function searchBatch(db, term, edge, reverse) {
  const { predicate, args } = searchClause(term);
  if (edge != null) args.push(edge);
  const ids = rows(db, `SELECT rowid FROM question_search
    WHERE ${predicate}
    ${edge == null ? "" : "AND rowid " + (reverse ? "<" : ">") + " ?"}
    ORDER BY rowid ${reverse ? "DESC" : "ASC"} LIMIT 101`, args).flat();
  const more = ids.length > 100;
  if (more) ids.pop();
  return { ids, next: more ? ids.at(-1) : null };
}
