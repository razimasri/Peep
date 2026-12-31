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

function refreshIds(db, ids) {
  if (!ids.length) return;
  const page = { rows: readQuestionIds(db, ids) };
  enrichQuestionPage(db, page, { scan: true, wording: true });
  const tags = new Map(tagWords(db, page.rows.map(row => row.id)));
  const fresh = new Map(page.rows.map(row => [row.id, row.search + (tags.get(row.id) ?? "")]));
  const stored = new Map(rows(db, "SELECT rowid, body FROM question_search WHERE rowid IN (SELECT value FROM json_each(?))",
    [JSON.stringify(ids)]));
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
  // Merge two bounded seeks. Walk old postings too, so rebuilding removes
  // deleted IDs without dropping a potentially multi-gigabyte table at once.
  const next = (table, key) => rows(db, `SELECT ${key} FROM ${table}
    ${resume ? "WHERE " + key + " > ?" : ""} ORDER BY ${key} LIMIT 101`,
    resume ? [state.after] : []).flat();
  const ids = [...new Set([...next("question", "id"), ...next("question_search", "rowid")])].sort((a, b) => a - b);
  refreshIds(db, ids.slice(0, 100));
  return { version, complete: ids.length <= 100, after: ids.length > 100 ? ids[99] : undefined };
}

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
    DELETE FROM temp.search_invalid;`);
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
    watch(table, "UPDATE", mark("OLD") + mark("NEW"));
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
    ["syllabus_node", "node_key, parent_id, title, outcome_text"],
    ["document", "original_filename, file_id, kind"],
  ]) {
    const invalidate = "INSERT INTO search_invalid VALUES ('shared metadata') ON CONFLICT DO NOTHING;";
    const changed = columns.split(", ").map(column => `OLD.${column} IS NOT NEW.${column}`).join(" OR ");
    watch(table, "UPDATE OF " + columns, invalidate, "WHEN " + changed);
    watch(table, "DELETE", invalidate, "");
  }
  return delta => {
    if (rows(db, "SELECT 1 FROM temp.search_invalid LIMIT 1").length) return;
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
  return { predicate: "question_search MATCH ? AND instr(body, ?) > 0",
    args: ['"' + term.replaceAll('"', '""') + '"', term] };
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
