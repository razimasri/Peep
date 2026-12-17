#!/usr/bin/env node
// Hosted/CLI adapter to the same shared kernel used by the browser worker.
// Reconstruct emits a partial model; extract emits a validated API v1 snapshot.
// Neither command merges a bank or claims the migration is complete.
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { openMupdfEvidence } from "../webui/whiskers/mupdf-evidence.js";
import { reconstructDocument } from "../webui/whiskers/kernel.js";
import { digest, inspectDocument } from "../webui/whiskers/catalogue.js";
import { extractDocument } from "../webui/whiskers/extract.js";
import { preparePrivateAppend, preparePrivateRevision } from "../webui/whiskers/private-append.js";
let referenceIndex;
let sqlite;
const referenceData = () =>
  (referenceIndex ??= readFile(
    new URL("../webui/whiskers/cambridge_syllabi.json", import.meta.url),
    "utf8",
  ).then(JSON.parse));
async function sqliteModule() {
  const initialize = createRequire(import.meta.url)(
    "../webui/vendor/sql.js/sql-wasm.js",
  );
  return (sqlite ??= initialize({
    locateFile: (name) =>
      fileURLToPath(new URL("../webui/vendor/sql.js/" + name, import.meta.url)),
  }));
}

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
              readCover: async () =>
                Object.values((await document.page(1)).evidence.pageText.lines)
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
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const [command, source, ...extra] = process.argv.slice(2);
    if (!source || extra.length)
      throw new Error(
        "Usage: node tools/whiskers.mjs inspect|reconstruct|extract SOURCE.pdf",
      );
    const result = await runDocument(await readFile(source), basename(source), {
      command,
    });
    process.stdout.write(JSON.stringify(result) + "\n");
    if (result.status === "failed") process.exitCode = 1;
  } catch (error) {
    process.stderr.write(error.message + "\n");
    process.exitCode = 1;
  }
}
