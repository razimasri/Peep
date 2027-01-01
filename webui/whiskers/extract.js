// API v1 extraction builds and validates a private relational snapshot. It
// never opens a bank: durable merge/publication belongs to the library adapter.
import { reconstructDocument } from "./kernel.js";
import { identifyDocument } from "./identification.js";
import { checkBasename } from "./catalogue.js";
import { rows, projectRecords } from "./records.js";
import { versions } from "./versions.js";
import { readQuestion } from "../question-rows.js";
import { textRuns } from "./text-styles.js";
import { placeSymbols } from "./unread-symbols.js";

// Reuse the bank reader for hierarchy, assets and regions. API v1 differs
// from the UI view: choice IDs, prose soft breaks and label-only source spans.
function questionViews(database, records) {
  const identities = new Map(records.question.map((row) => [row.id, row]));
  const responses = new Map(
    records.question_part.map((row) => [row.id, row.response_kind]),
  );
  const choices = new Map(
    records.question_choice.map((row) => [
      JSON.stringify([row.part_id, row.label]),
      row.id,
    ]),
  );
  const blocks = new Map(records.content_block.map((row) => [row.id, row]));
  const formulas = new Map();
  for (const row of records.content_math) {
    if (!formulas.has(row.block_id)) formulas.set(row.block_id, []);
    formulas
      .get(row.block_id)
      .push({ start: row.char_start, end: row.char_end, latex: row.latex });
  }
  return records.question_revision.map((revision) => {
    const identity = identities.get(revision.question_id);
    const { parts } = readQuestion(database, revision.id);
    const pending = [...parts];
    while (pending.length) {
      const part = pending.pop();
      pending.push(...part.parts);
      delete part.parentId;
      part.response_kind = responses.get(part.id);
      for (const choice of part.choices)
        choice.id = choices.get(JSON.stringify([part.id, choice.label]));
      for (const block of [
        ...part.blocks,
        ...part.choices.flatMap((choice) => choice.blocks),
      ]) {
        const source = blocks.get(block.id);
        const spans = (formulas.get(block.id) ?? []).sort(
          (a, b) => a.start - b.start,
        );
        block.runs = placeSymbols(
          textRuns(source.plain_text ?? "", spans, block.kind === "text"),
          JSON.parse(source.payload_json).symbols,
        );
        if (!block.spatial_runs) delete block.source_spans;
        if (block.table)
          block.table = {
            cells: block.table.cells,
            header_rows: block.table.header_rows ?? null,
            ...(block.table.cell_bold ? { cell_bold: block.table.cell_bold } : {}),
            ...(block.table.cell_runs ? { cell_runs: block.table.cell_runs } : {}),
            ...(block.table.cell_spans ? { cell_spans: block.table.cell_spans } : {}),
            ...(block.table.open_cells ? { open_cells: block.table.open_cells } : {}),
          };
      }
    }
    return {
      id: identity.id,
      revision_id: revision.id,
      label: identity.printed_label,
      review_state: revision.review_state,
      parts,
    };
  });
}

const features = [
  "paper",
  "questions",
  "math",
  "tables",
  "diagrams",
  "mark_scheme",
  "examiner_report",
  "grade_threshold",
  "syllabus",
];
export async function extractDocument(
  data,
  filename,
  adapters,
  options = {},
  progress = () => {},
) {
  const result = {
    api_version: 1,
    status: "failed",
    features: Object.fromEntries(
      features.map((name) => [name, { state: "not_extracted" }]),
    ),
    errors: [],
  };
  let document, database;
  let projectionMs = 0;
  try {
    checkBasename(filename);
    if (options.prior_result != null)
      throw new Error(
        "JS prior-result restoration is not yet implemented; no existing result will be replaced.",
      );
    progress("classifying");
    document = await adapters.createDocument(data);
    const model = await reconstructDocument(
      document,
      filename,
      (page, pages) => progress("extracting", { page, pages }),
      { ...options, captureArtwork: true },
    );
    if (model.route.path.endsWith("/scheme"))
      throw new Error(
        "Scheme relational publication is deferred; use reconstruct for source capture.",
      );
    const identification = identifyDocument(filename, model.cover);
    if (identification.validation.state !== "verified")
      throw new Error("Source identity does not match its cover.");
    const projectionStarted = performance.now();
    database = await adapters.createDatabase();
    database.applySchema(adapters.schema);
    database.run("PRAGMA foreign_keys=ON");
    database.run("BEGIN");
    const projection = await projectRecords(
      database,
      model,
      identification.metadata,
      filename,
      data,
      adapters.syllabusIndex,
      adapters.provider,
      options.component ?? null,
    );
    if (rows(database, "PRAGMA foreign_key_check").length)
      throw new Error("Extraction failed foreign-key validation.");
    const integrity = database.exec("PRAGMA integrity_check")[0]?.values;
    if (integrity?.length !== 1 || integrity[0][0] !== "ok")
      throw new Error("Extraction failed SQLite integrity validation.");
    database.run("COMMIT");
    projectionMs = performance.now() - projectionStarted;
    progress("serializing");
    const records = {};
    for (const { name } of rows(
      database,
      "SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name",
    )) {
      if (name === "file_content") continue;
      const table = '"' + name.replaceAll('"', '""') + '"';
      records[name] = rows(
        database,
        "SELECT * FROM " +
          table +
          (["paper_entry", "document_place"].includes(name) ? "" : " ORDER BY rowid"),
      ).map((row) =>
        Object.fromEntries(
          Object.entries(row).filter(
            ([key]) => !["created_at", "started_at"].includes(key),
          ),
        ),
      );
    }
    const recordTimes = {};
    for (const [table, column] of [
      ["extraction_run", "started_at"],
      ["question_revision", "created_at"],
    ]) {
      recordTimes[table] = Object.fromEntries(
        rows(database, "SELECT id," + column + " FROM " + table).map((row) => [
          String(row.id),
          row[column],
        ]),
      );
    }
    // The display tree is for callers that show the result; publication
    // reads the relational records and asks for none.
    const questions = adapters.displayTree === false ? undefined : questionViews(database, records);
    Object.assign(result, {
      status: "succeeded",
      profile: model.route.profile_key,
      configuration: projection.configuration,
      records,
      record_times: recordTimes,
      questions,
      source_sha256: projection.sourceHash,
      provenance: versions(),
      runs: records.extraction_run.map((run) => ({
        id: run.id,
        state: run.state,
        components: JSON.parse(run.components_json),
        diagnostics: JSON.parse(run.diagnostics_json),
      })),
      assets: model.assets.map(({ path, media_type, base64 }) => ({
        path,
        media_type,
        base64,
      })),
      diagnostics: projection.diagnostics,
      timings: { ...model.timings, database_projection_ms: projectionMs },
      publication: {
        state: "not_attempted",
        eligible: false,
        reason:
          "The JavaScript library merge/publication adapter is not yet implemented.",
      },
    });
    result.features.paper = { state: "present" };
    result.features.questions = { state: "present", coverage: "partial" };
    result.features.math = records.content_math.length
      ? { state: "present", coverage: "partial" }
      : { state: "not_extracted", reason: "Notation migration is incomplete." };
    for (const [feature, kinds] of [
      ["tables", ["table"]],
      ["diagrams", ["figure", "graph", "matching"]],
    ]) {
      result.features[feature] = records.content_block.some((block) =>
        kinds.includes(block.kind),
      )
        ? { state: "present", coverage: "partial" }
        : { state: "not_extracted" };
    }
  } catch (error) {
    result.errors.push({
      code: "extraction_failed",
      message: error.message,
      type: error.name,
    });
    for (const name of ["paper", "questions", "math", "tables", "diagrams"])
      result.features[name] = { state: "failed" };
  } finally {
    database?.close();
    await document?.close();
  }
  return result;
}
