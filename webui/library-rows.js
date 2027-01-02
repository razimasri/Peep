import { shownRevision } from "./shown-revision.js";
// Which rows a set of papers and documents needs, for library-export.js and
// library-merge.js. The library copied from is attached as "src"; chosen row IDs
// are kept in temporary tables named after what they hold ("paper_", "part_").
// A caller fills paper_, document_, question_, edition_ and node_ (the topics
// that may be referred to; newnode_ those to copy) and these fill the rest.

// Tables that are never copied, and why. A table named neither here nor in
// copyTables stops an export or a merge: new tables need a decision, not a default.
export const LEFT_OUT = {
  human_correction: "Debugger corrections and page captures",
  question_flag: "Flags and their notes",
  question_check: "“Looks right” checks",
  question_performance: "Teacher difficulty ratings and examiner report statistics",
  document_import_batch: "Syllabus reading files, with their reviewer and AI endpoint",
  document_import_source: "", syllabus_node_projection: "",
  // Saved from syllabus readings; they travel when export and merge learn them.
  syllabus_component: "Exam make-up, levels, links and other content of saved syllabus readings",
  syllabus_edition_span: "", syllabus_content_set: "", syllabus_track: "", syllabus_track_content_set: "", syllabus_node_content_set: "",
  syllabus_node_detail: "", syllabus_route: "", syllabus_route_component: "", syllabus_weighting: "", syllabus_weighting_objective: "",
  syllabus_other: "", syllabus_relation: "", syllabus_lineage: "",
  whiskers_job: "Update failure messages",
  library_listing: "", // Derived; Peep builds it again.
  listing_piece: "",
  listing_save: "",
  reading_group: "", document_work: "", library_count: "", document_place: "", reading_same: "",
  // Never copy searchable wording (including excluded questions) or FTS pages.
  question_search: "", question_search_data: "", question_search_idx: "",
  question_search_content: "", question_search_docsize: "", question_search_config: "",
};

// The tables of the library copied from. Its tag table counts only where tags
// are on questions; before that nothing wrote any.
export const sourceTables = (db) => new Set((db.exec(`SELECT name FROM src.sqlite_schema WHERE type='table'
  AND NOT (name='part_syllabus_tag' AND instr(sql, 'part_id'))`)[0]?.values ?? []).map(([name]) => name));
// set(name, sql): adds the IDs a query returns to a temporary table.
export const idSets = (db) => (name, sql) => db.run(`CREATE TEMP TABLE IF NOT EXISTS "${name}" (id INTEGER PRIMARY KEY);
  WITH chosen_(id) AS (${sql}) INSERT OR IGNORE INTO temp."${name}" SELECT id FROM chosen_ WHERE id IS NOT NULL`);
export const within = (column, name) => `t."${column}" IN (SELECT id FROM temp."${name}")`;
const and = (...tests) => tests.filter(Boolean).map((test) => `(${test})`).join(" AND ");

// The readings, answers and runs of question_ and document_.
// withoutSchemes: a query for mark schemes that linked parts do not bring along.
export function chooseContent({ set, present, withoutSchemes }) {
  const has = (name, sql) => present.has(name) ? sql : "SELECT NULL WHERE 0";
  // The revision each question shows (as readQuestions chooses it), and the
  // other reading the Peep / LLM switch offers. Older revisions stay behind.
  set("revision_", `SELECT ${shownRevision("src", "q", true)}
    FROM src.question q JOIN temp.question_ k ON k.id = q.id`);
  set("revision_", `SELECT max(r.id) FROM temp.question_ k CROSS JOIN src.question_revision r ON r.question_id = k.id
    JOIN src.derivation_run d ON d.id = r.derivation_run_id
    WHERE d.producer_kind = 'ai' AND r.review_state NOT IN ('rejected','superseded') GROUP BY k.id`);
  set("revision_", `SELECT max(r.id) FROM temp.revision_ v CROSS JOIN src.question_revision s ON s.id = v.id AND s.derivation_run_id IS NOT NULL
    JOIN src.question_revision r ON r.question_id = s.question_id AND r.extraction_run_id IS NOT NULL AND r.derivation_run_id IS NULL
    WHERE r.review_state NOT IN ('rejected','superseded') GROUP BY s.question_id`);
  set("part_", "SELECT p.id FROM temp.revision_ v CROSS JOIN src.question_part p ON p.revision_id = v.id");
  set("block_", "SELECT b.id FROM temp.part_ p CROSS JOIN src.content_block b ON b.part_id = p.id");
  set("object_", has("native_object", "SELECT o.id FROM temp.block_ b CROSS JOIN src.native_object o ON o.block_id = b.id"));
  set("resource_", "SELECT id FROM src.paper_resource WHERE paper_id IN (SELECT id FROM temp.paper_)");

  // Mark schemes: the latest reading of each included document, and any an
  // included part is linked to.
  set("scheme_", `SELECT max(m.id) FROM src.mark_scheme m JOIN src.extraction_run r ON r.id = m.extraction_run_id
      WHERE r.document_id IN (SELECT id FROM temp.document_) GROUP BY r.document_id
    UNION SELECT m.id FROM src.mark_scheme m WHERE m.authored_revision_id IN (SELECT id FROM temp.revision_)
    UNION SELECT e.scheme_id FROM temp.part_ p CROSS JOIN src.part_mark_entry l ON l.part_id = p.id JOIN src.mark_entry e ON e.id = l.entry_id
      ${withoutSchemes ? `WHERE e.scheme_id NOT IN (${withoutSchemes})` : ""}`);
  set("entry_", "SELECT e.id FROM temp.scheme_ s CROSS JOIN src.mark_entry e ON e.scheme_id = s.id");
  // Runs behind that content, and each document's latest, which its status shows.
  set("run_", `SELECT extraction_run_id FROM src.question_revision WHERE id IN (SELECT id FROM temp.revision_) AND extraction_run_id IS NOT NULL
    UNION SELECT extraction_run_id FROM src.mark_scheme WHERE id IN (SELECT id FROM temp.scheme_) AND extraction_run_id IS NOT NULL
    UNION SELECT max(r.id) FROM temp.document_ d CROSS JOIN src.extraction_run r ON r.document_id = d.id GROUP BY d.id`);
  set("document_", "SELECT document_id FROM src.extraction_run WHERE id IN (SELECT id FROM temp.run_)");
}

// Topic tags, page regions, figures and files of the chosen content.
// newDocuments: a query for the documents whose cover codes are copied.
export function chooseEvidence({ set, present, newDocuments = "SELECT id FROM temp.document_" }) {
  set("crosswalk_", `SELECT id FROM src.syllabus_crosswalk WHERE source_node_id IN (SELECT id FROM temp.node_) AND target_node_id IN (SELECT id FROM temp.node_)
    AND (source_node_id IN (SELECT id FROM temp.newnode_) OR target_node_id IN (SELECT id FROM temp.newnode_))`);
  set("tag_", !present.has("part_syllabus_tag") ? "SELECT NULL WHERE 0" : `SELECT t.id FROM temp.question_ k CROSS JOIN src.part_syllabus_tag t ON t.question_id = k.id
    WHERE t.review_state <> 'superseded' AND t.node_id IN (SELECT id FROM temp.node_) AND (t.crosswalk_id IS NULL OR t.crosswalk_id IN (SELECT id FROM temp.crosswalk_))`);
  set("derivation_", `SELECT derivation_run_id FROM src.question_revision WHERE id IN (SELECT id FROM temp.revision_) AND derivation_run_id IS NOT NULL
    UNION SELECT derivation_run_id FROM src.part_syllabus_tag WHERE id IN (SELECT id FROM temp.tag_) AND derivation_run_id IS NOT NULL
    UNION SELECT derivation_run_id FROM src.syllabus_crosswalk WHERE id IN (SELECT id FROM temp.crosswalk_) AND derivation_run_id IS NOT NULL
    -- Runs that hold marks of content outside a syllabus (syllabus-tags.js) on these questions' papers.
    UNION SELECT d.id FROM src.derivation_run d WHERE d.purpose = 'syllabus-tagging' AND json_type(d.configuration_json, '$.outside') = 'array'
      AND EXISTS (SELECT 1 FROM json_each(d.configuration_json, '$.outside') m JOIN src.syllabus s ON s.awarding_body = json_extract(m.value, '$.paper.board')
        AND s.code = CAST(json_extract(m.value, '$.paper.code') AS TEXT) JOIN src.syllabus_edition e ON e.syllabus_id = s.id
        JOIN src.paper_entry pe ON pe.edition_id = e.id AND pe.exam_year = json_extract(m.value, '$.paper.year') AND pe.series_code = json_extract(m.value, '$.paper.series')
          AND pe.component_code = CAST(json_extract(m.value, '$.paper.paper') AS TEXT) AND pe.variant_code = CAST(json_extract(m.value, '$.paper.variant') AS TEXT)
        JOIN src.question q ON q.paper_id = pe.paper_id JOIN temp.question_ k ON k.id = q.id)`);

  set("region_", `SELECT x.region_id FROM temp.part_ k CROSS JOIN src.part_source x ON x.part_id = k.id
    UNION SELECT x.region_id FROM temp.block_ k CROSS JOIN src.block_source x ON x.block_id = k.id
    UNION SELECT x.source_region_id FROM temp.block_ k CROSS JOIN src.content_math x ON x.block_id = k.id
    UNION SELECT x.source_region_id FROM temp.block_ k CROSS JOIN src.figure_component x ON x.figure_block_id = k.id
    UNION SELECT x.source_region_id FROM temp.block_ k CROSS JOIN src.figure_replay x ON x.figure_block_id = k.id
    UNION SELECT x.region_id FROM temp.resource_ k CROSS JOIN src.resource_source x ON x.resource_id = k.id
    UNION SELECT x.region_id FROM temp.entry_ k CROSS JOIN src.mark_entry_source x ON x.entry_id = k.id
    UNION SELECT source_region_id FROM src.syllabus_node WHERE id IN (SELECT id FROM temp.newnode_) AND source_region_id IS NOT NULL
    UNION SELECT evidence_region_id FROM src.syllabus_crosswalk WHERE id IN (SELECT id FROM temp.crosswalk_) AND evidence_region_id IS NOT NULL`);
  if (present.has("native_object_source")) set("region_", "SELECT x.region_id FROM temp.object_ k CROSS JOIN src.native_object_source x ON x.object_id = k.id");
  if (present.has("content_intent")) set("region_", "SELECT x.evidence_region_id FROM temp.part_ k CROSS JOIN src.content_intent x ON x.part_id = k.id WHERE x.evidence_region_id IS NOT NULL");
  // A region's page belongs to a document, which must come too.
  set("document_", "SELECT DISTINCT document_id FROM src.source_region WHERE id IN (SELECT id FROM temp.region_)");
  // Cover codes last: a region above may have brought its document in.
  set("region_", `SELECT source_region_id FROM src.document_cover_code WHERE document_id IN (${newDocuments}) AND source_region_id IS NOT NULL`);
  set("asset_", `SELECT asset_file_id FROM src.content_block WHERE id IN (SELECT id FROM temp.block_) AND asset_file_id IS NOT NULL
    UNION SELECT asset_file_id FROM src.figure_component WHERE figure_block_id IN (SELECT id FROM temp.block_) AND asset_file_id IS NOT NULL
    UNION SELECT asset_file_id FROM src.figure_replay WHERE figure_block_id IN (SELECT id FROM temp.block_)`);
  set("file_", "SELECT file_id FROM src.document WHERE id IN (SELECT id FROM temp.document_) UNION SELECT id FROM temp.asset_");
}

// copy(table, where, { changes, ignore }) is called once for every table that
// may be copied except local_file, file_content and content_block.
// only: extra conditions by table. sharing: also leave out what describes this
// computer or names a person.
export function copyTables({ copy, sharing = false, only = {} }) {
  copy("document", within("id", "document_"));
  // Where the file came from on this computer is not shared; its name is.
  copy("document_occurrence", within("document_id", "document_"), { ignore: true,
    changes: { container_document_id: "NULL", member_path: "''", ...(sharing && { source_path: "''" }) } });
  copy("document_identity", and(within("document_id", "document_"), only.document_identity));
  copy("document_page", within("document_id", "document_"));
  copy("source_region", within("id", "region_"));
  copy("document_cover_code", within("document_id", "document_"));
  copy("syllabus", `t.id IN (SELECT syllabus_id FROM src.syllabus_edition WHERE id IN (SELECT id FROM temp.edition_))`);
  copy("syllabus_edition", within("id", "edition_"), { changes: {
    document_id: "CASE WHEN t.document_id IN (SELECT id FROM temp.document_) THEN t.document_id END",
    source_url: "CASE WHEN t.source_url LIKE 'http%' THEN t.source_url END" } });
  copy("syllabus_node", within("id", "newnode_"));
  copy("concept", `t.id IN (SELECT concept_id FROM src.syllabus_node_concept WHERE node_id IN (SELECT id FROM temp.newnode_)
    UNION SELECT concept_id FROM src.exemplar_target WHERE part_id IN (SELECT id FROM temp.part_))`);
  copy("syllabus_node_concept", within("node_id", "newnode_"));
  copy("syllabus_crosswalk", within("id", "crosswalk_"), { changes: { ...(sharing && { reviewed_by: "NULL" }) } });
  copy("assessment_format", "t.id IN (SELECT assessment_format_id FROM src.paper_entry WHERE paper_id IN (SELECT id FROM temp.paper_))");
  copy("paper", within("id", "paper_"));
  copy("paper_entry", and(within("paper_id", "paper_"), only.paper_entry));
  copy("paper_document", `${within("paper_id", "paper_")} AND ${within("document_id", "document_")}`);
  copy("series_document", and(within("document_id", "document_"), only.series_document));
  copy("extraction_run", within("id", "run_"), { changes: { raw_snapshot_file_id: "NULL" } });
  // The producer and model stay; a producer named by a server address does not.
  copy("derivation_run", within("id", "derivation_"), { changes: sharing ? { producer_ref:
    "CASE WHEN t.producer_ref GLOB '*[.:/@]*' THEN 'removed-on-export' ELSE t.producer_ref END",
    prompt_template_ref: "CASE WHEN t.prompt_template_ref GLOB '/*' OR t.prompt_template_ref GLOB '*:[/\\]*' THEN 'removed-on-export' ELSE t.prompt_template_ref END" } : {} });
  copy("question", within("id", "question_"));
  copy("question_revision", within("id", "revision_"));
  copy("question_part", within("id", "part_"));
  copy("part_source", within("part_id", "part_"));
  copy("question_choice", within("part_id", "part_"));
  copy("block_source", within("block_id", "block_"));
  copy("content_math", within("block_id", "block_"));
  copy("figure_component", within("figure_block_id", "block_"));
  copy("figure_replay", within("figure_block_id", "block_"));
  copy("paper_resource", within("id", "resource_"));
  copy("resource_source", within("resource_id", "resource_"));
  copy("part_resource", within("part_id", "part_"));
  copy("mark_scheme", within("id", "scheme_"));
  copy("mark_entry", within("id", "entry_"));
  copy("mark_entry_source", within("entry_id", "entry_"));
  // "+": look up by part only, not by every pair of part and answer.
  copy("part_mark_entry", and(within("part_id", "part_"), `+${within("entry_id", "entry_")}`));
  copy("mark_scheme_alignment", `${within("scheme_id", "scheme_")} AND (t.paper_id IS NULL OR ${within("paper_id", "paper_")})`);
  copy("derivation_input", `${within("run_id", "derivation_")} AND ${within("part_id", "part_")}`);
  // Symbol readings the exported runs looked up: without them these papers
  // would count as outdated. When and where each was made is not shared.
  copy("glyph_assignment", `t.key IN (SELECT g.key FROM src.extraction_run r, json_each(r.configuration_json, '$.glyph_inputs') g
    WHERE r.id IN (SELECT id FROM temp.run_))`, { changes: { example_document_id: "NULL", example_page: "NULL", ...(sharing && { assigned_at: "'unknown'" }) }, ignore: true });
  copy("native_object", within("id", "object_"));
  copy("native_object_source", within("object_id", "object_"));
  copy("native_link", within("object_id", "object_"));
  copy("content_intent", within("part_id", "part_"));
  copy("part_syllabus_tag", within("id", "tag_"), { changes: sharing ? { reviewed_by: "NULL", rationale: "CASE WHEN t.origin <> 'manual' THEN t.rationale END" } : {} });
  copy("exemplar_target", within("part_id", "part_"), { changes: {
    reference_node_id: "CASE WHEN t.reference_node_id IN (SELECT id FROM temp.node_) THEN t.reference_node_id END" } });
}
