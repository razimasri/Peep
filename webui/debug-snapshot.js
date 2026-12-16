// A disposable rendering input, never a publishable library. Read from the same
// pinned sql.js snapshot as the HTML preview; do not read/export the whole bank.
export function debugSnapshot(database, SQL, documentId, revisionId) {
  const tables = new Set(database.exec("SELECT name FROM sqlite_schema WHERE type='table'")[0].values.map(([name]) => name));
  const parts = "SELECT id FROM question_part WHERE revision_id=$revision";
  const blocks = `SELECT id FROM content_block WHERE part_id IN (${parts})`;
  const components = tables.has("figure_component");
  const maths = tables.has("content_math");
  const assets = `SELECT asset_file_id FROM content_block WHERE id IN (${blocks})
    ${components ? `UNION SELECT asset_file_id FROM figure_component WHERE figure_block_id IN (${blocks})` : ""}`;
  const regions = `SELECT region_id FROM part_source WHERE part_id IN (${parts})
    UNION SELECT region_id FROM block_source WHERE block_id IN (${blocks})
    ${maths ? `UNION SELECT source_region_id FROM content_math WHERE block_id IN (${blocks})` : ""}
    ${components ? `UNION SELECT source_region_id FROM figure_component WHERE figure_block_id IN (${blocks})` : ""}`;
  const selections = {
    document: "id=$document",
    question_revision: "id=$revision",
    question: "id IN (SELECT question_id FROM question_revision WHERE id=$revision)",
    extraction_run: "id IN (SELECT extraction_run_id FROM question_revision WHERE id=$revision)",
    question_part: "revision_id=$revision",
    question_choice: `part_id IN (${parts})`,
    content_block: `id IN (${blocks})`,
    part_source: `part_id IN (${parts})`,
    block_source: `block_id IN (${blocks})`,
    source_region: `document_id=$document AND id IN (${regions})`,
    local_file: `id IN (SELECT file_id FROM document WHERE id=$document) OR id IN (${assets})`,
    // The original PDF is passed separately. Include only saved overlay artwork,
    // not original PDFs or unrelated file_content blobs.
    file_content: `file_id IN (${assets})`,
  };
  if (maths) selections.content_math = `block_id IN (${blocks})`;
  if (components) selections.figure_component = `figure_block_id IN (${blocks})`;

  const quote = (name) => '"' + name.replaceAll('"', '""') + '"';
  const compact = new SQL.Database();
  try {
    for (const [table, where] of Object.entries(selections)) {
      const columns = database.exec(`PRAGMA table_info(${quote(table)})`)[0]?.values;
      if (!columns) throw new Error(`Missing debugger table: ${table}`);
      const names = columns.map((column) => quote(column[1]));
      // Only column names and primary keys are needed by the existing painter.
      // No source schema SQL, triggers or constraints are copied/executed.
      const keys = columns.filter((column) => column[5]).sort((a, b) => a[5] - b[5]).map((column) => quote(column[1]));
      compact.run(`CREATE TABLE ${quote(table)} (${names.join(",")}${keys.length ? `, PRIMARY KEY (${keys.join(",")})` : ""})`);
      const read = database.prepare(`SELECT * FROM ${quote(table)} WHERE ${where}`);
      const write = compact.prepare(`INSERT INTO ${quote(table)} VALUES (${names.map(() => "?").join(",")})`);
      try {
        read.bind({ $document: documentId, $revision: revisionId });
        while (read.step()) write.run(read.get());
      } finally {
        read.free();
        write.free();
      }
    }
    return compact.export();
  } finally { compact.close(); }
}
