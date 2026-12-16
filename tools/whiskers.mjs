#!/usr/bin/env node
// Hosted/CLI adapter to the same shared kernel used by the browser worker.
// The current reconstruct command emits an explicitly partial model to stdout;
// it does not publish a bank or masquerade as the completed extract API.
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { pathToFileURL } from "node:url";
import { openMupdfEvidence } from "../webui/whiskers/mupdf-evidence.js";
import { reconstructDocument } from "../webui/whiskers/kernel.js";
import { digest, inspectDocument } from "../webui/whiskers/catalogue.js";
let referenceIndex;

export async function runDocument(
  data,
  filename,
  { command = "reconstruct", ...options } = {},
) {
  if (!["inspect", "reconstruct"].includes(command))
    throw new Error(
      "Use inspect or reconstruct; publication is not implemented.",
    );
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
              syllabusIndex: await (referenceIndex ??= readFile(
                new URL(
                  "../webui/whiskers/cambridge_syllabi.json",
                  import.meta.url,
                ),
                "utf8",
              ).then(JSON.parse)),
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
        "Usage: node tools/whiskers.mjs inspect|reconstruct SOURCE.pdf",
      );
    const result = await runDocument(await readFile(source), basename(source), {
      command,
    });
    process.stdout.write(JSON.stringify(result) + "\n");
  } catch (error) {
    process.stderr.write(error.message + "\n");
    process.exitCode = 1;
  }
}
