#!/usr/bin/env node
// Hosted/CLI adapter to the same shared kernel used by the browser worker.
// Reconstruct emits a partial model; extract emits a validated API v1 snapshot.
// Neither command merges a bank or claims the migration is complete.
import { readFile } from "node:fs/promises";
import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import { basename } from "node:path";
import { pathToFileURL } from "node:url";
import { openSqlite } from "../webui/sqlite.js";
import { openMupdfEvidence } from "../webui/whiskers/mupdf-evidence.js";
import { reconstructDocument } from "../webui/whiskers/kernel.js";
import { digest, inspectDocument } from "../webui/whiskers/catalogue.js";
import { extractDocument } from "../webui/whiskers/extract.js";
import { preparePrivateAppend, preparePrivateRevision } from "../webui/whiskers/private-append.js";
let referenceIndex;
const referenceData = () =>
  (referenceIndex ??= readFile(
    new URL("../webui/whiskers/cambridge_syllabi.json", import.meta.url),
    "utf8",
  ).then(JSON.parse));
const sqliteModule = async () => openSqlite({
  wasm: await readFile(new URL("../webui/vendor/sqlite-wasm-3.55.0/sqlite3.wasm", import.meta.url)),
});

async function extractionAdapters() {
  const [schema, syllabusIndex, SQL] = await Promise.all([
    readFile(new URL("../schema/question_bank.sql", import.meta.url), "utf8"),
    referenceData(),
    sqliteModule(),
  ]);
  return {
    SQL,
    schema,
    syllabusIndex,
    createDatabase: () => new SQL.Database(),
    createDocument: openMupdfEvidence,
    provider: "mupdf-1.28.6",
  };
}

// Bytes in, candidate bytes out. The adapter never accepts a bank path.
export async function prepareBankCandidate(
  image,
  data,
  filename,
  options = {},
) {
  return preparePrivateAppend(
    image,
    data,
    filename,
    await extractionAdapters(),
    options,
  );
}

export async function prepareRevisionCandidate(image, data, filename, options = {}) {
  return preparePrivateRevision(image, data, filename, await extractionAdapters(), options);
}

export async function runDocument(
  data,
  filename,
  { command = "reconstruct", ...options } = {},
) {
  if (!["inspect", "reconstruct", "extract"].includes(command))
    throw new Error(
      "Use inspect, reconstruct or extract; durable bank publication is not implemented.",
    );
  if (command === "extract") {
    return extractDocument(data, filename, await extractionAdapters(), options);
  }
  const sourceHash = await digest(data),
    document = openMupdfEvidence(data);
  try {
    const result =
      command === "inspect"
        ? await inspectDocument(
            data,
            filename,
            {
              readCover: async (_, page = 1) =>
                Object.values((await document.page(page)).evidence.pageText.lines)
                  .map((line) => line.text)
                  .join("\n"),
              syllabusIndex: await referenceData(),
            },
            options,
          )
        : await reconstructDocument(document, filename, () => {}, options);
    return {
      ...result,
      source_sha256: sourceHash,
      evidence_provider: "mupdf-1.28.6",
    };
  } finally {
    await document.close();
  }
}
// Open problem reports flagged from the question preview (question_flag),
// oldest first. The library is read in pieces and never changed.
export async function openFlags(bankPath) {
  const { Database } = await sqliteModule();
  const handle = openSync(bankPath, "r");
  const read = (offset, length) => {
    const bytes = new Uint8Array(length);
    readSync(handle, bytes, 0, length, offset);
    return bytes;
  };
  const db = new Database({ size: fstatSync(handle).size, read });
  try {
    if (!db.exec("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='question_flag'").length) return [];
    const [result] = db.exec(`SELECT f.id, f.created_at AS date, (SELECT d.original_filename FROM paper_document pd
        JOIN document d ON d.id = pd.document_id WHERE pd.paper_id = q.paper_id AND d.kind = 'question_paper'
        ORDER BY d.id LIMIT 1) AS paper, q.printed_label AS question, f.view, f.note,
        f.question_id, f.revision_id
      FROM question_flag f JOIN question q ON q.id = f.question_id
      WHERE f.resolved_at IS NULL ORDER BY f.id`);
    return (result?.values ?? []).map((row) => Object.fromEntries(result.columns.map((name, i) => [name, row[i]])));
  } finally {
    db.close();
    closeSync(handle);
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const [command, source, ...extra] = process.argv.slice(2);
    if (!source || extra.length)
      throw new Error(
        "Usage: node tools/whiskers.mjs inspect|reconstruct|extract SOURCE.pdf\n" +
          "       node tools/whiskers.mjs flags LIBRARY/database/bank.sqlite",
      );
    if (command === "flags") {
      for (const flag of await openFlags(source)) process.stdout.write(JSON.stringify(flag) + "\n");
    } else {
      const result = await runDocument(await readFile(source), basename(source), {
        command,
      });
      // Blocks reference one another (owner, chart and flow links); summarise them.
      const brief = (key, value) =>
        (key === "owner" || key === "block") && value && typeof value === "object"
          ? { kind: value.kind, box: value.box }
          : value;
      process.stdout.write(JSON.stringify(result, brief) + "\n");
      if (result.status === "failed") process.exitCode = 1;
    }
  } catch (error) {
    process.stderr.write(error.message + "\n");
    process.exitCode = 1;
  }
}
