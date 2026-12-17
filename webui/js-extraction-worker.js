// JavaScript extraction transport: shared rules live under whiskers/.
import { inspectDocument, syllabusReference } from "./whiskers/catalogue.js";
import { expandArchive } from "./whiskers/archive.js";
import { reconstructDocument } from "./whiskers/kernel.js";
import { extractDocument } from "./whiskers/extract.js";
import { versions } from "./whiskers/versions.js";
const readCover = async (data) =>
  (await import("./whiskers/pdfjs-source.js")).readCover(data);

let index;
let schema;
let queue = Promise.resolve();
async function references() {
  if (!index) {
    index = fetch(new URL("./whiskers/cambridge_syllabi.json", import.meta.url))
      .then(async (response) => {
        if (!response.ok)
          throw new Error("Missing Cambridge syllabus references.");
        return response.json();
      })
      .catch((error) => {
        index = null;
        throw error;
      });
  }
  return index;
}
self.onmessage = ({ data: request }) => {
  queue = queue.then(async () => {
    const { id, type } = request;
    try {
      if (request.api_version !== 1)
        throw new Error("Unsupported extraction interface version.");
      let result;
      if (type === "initialize" || type === "versions") {
        result = {
          ...versions(),
          capabilities: {
            inspect: true,
            expand: true,
            reconstruct: true,
            extract: true,
            publish: false,
          },
        };
      } else if (type === "catalogue_references") {
        const index = await references();
        const codes = new Set(request.placements.filter(([board, code]) => board === "Cambridge" && code).map(([, code]) => code));
        result = {
          references: request.placements.map(placement => syllabusReference(placement, index)),
          timetables: Object.fromEntries([...codes].map(code => [code, index[code]?.timetable_observations ?? []])),
        };
      } else if (type === "inspect" || type === "expand") {
        postMessage({
          api_version: 1,
          id,
          type: "progress",
          phase: "classifying",
        });
        result = await (type === "expand" ? expandArchive : inspectDocument)(
          new Uint8Array(request.data),
          request.filename,
          { readCover, syllabusIndex: await references() },
          request.options,
        );
      } else if (type === "extract" || type === "prepare_private_append" || type === "prepare_private_revision" || type === "prepare_private_revision_activation") {
        if (request.schemeData)
          throw new Error(
            "Combined scheme publication is deferred; submit the question paper alone.",
          );
        if (request.options?.provider && request.options.provider !== "mupdf")
          throw new Error(
            "Worker extraction currently supports the MuPDF.js fidelity backend.",
          );
        const [{ openMupdfEvidence }, SQL, syllabusIndex] = await Promise.all([
          import("./whiskers/mupdf-evidence.js"),
          self.loadWhiskersSqlite(),
          references(),
        ]);
        schema ??= fetch(
          new URL("./runtime/whiskers/schema.sql", import.meta.url),
        )
          .then(async (response) => {
            if (!response.ok)
              throw new Error(
                "Missing packaged schema. Run node tools/build_whiskers.mjs.",
              );
            return response.text();
          })
          .catch((error) => {
            schema = null;
            throw error;
          });
        const adapters = {
          SQL, createDocument: openMupdfEvidence, createDatabase: () => new SQL.Database(),
          schema: await schema, syllabusIndex, provider: "mupdf-1.28.6",
        };
        if (type === "prepare_private_append" || type === "prepare_private_revision" || type === "prepare_private_revision_activation") {
          const { preparePrivateAppend, preparePrivateRevision, preparePrivateRevisionActivation } = await import("./whiskers/private-append.js");
          const prepare = type === "prepare_private_revision_activation" ? preparePrivateRevisionActivation :
            type === "prepare_private_revision" ? preparePrivateRevision : preparePrivateAppend;
          // Moving the buffer out frees it now, not at some later collection.
          adapters.releaseImage = () => { structuredClone(request.image, { transfer: [request.image] }); };
          result = await prepare(new Uint8Array(request.image), new Uint8Array(request.data),
            request.filename, adapters, request.options, request.reviewed);
        } else result = await extractDocument(
          new Uint8Array(request.data),
          request.filename,
          {
            createDocument: openMupdfEvidence,
            createDatabase: () => new SQL.Database(),
            schema: await schema,
            syllabusIndex,
            provider: "mupdf-1.28.6",
          },
          request.options,
          (phase, detail = {}) =>
            postMessage({
              api_version: 1,
              id,
              type: "progress",
              phase,
              ...detail,
            }),
        );
      } else if (type === "reconstruct") {
        if (request.options?.provider !== "mupdf") {
          throw new Error(
            "Worker reconstruction requires explicit provider: mupdf. PDF.js rendering is currently available in the page debugger.",
          );
        }
        const { openMupdfEvidence } =
          await import("./whiskers/mupdf-evidence.js");
        const document = openMupdfEvidence(new Uint8Array(request.data));
        try {
          result = await reconstructDocument(
            document,
            request.filename,
            (page, pages) => {
              postMessage({
                api_version: 1,
                id,
                type: "progress",
                phase: "reconstructing",
                page,
                pages,
              });
            },
            request.options,
          );
        } finally {
          await document.close();
        }
      } else {
        throw new Error(
          "JavaScript " +
            type +
            " is not implemented. Select the Python reference explicitly.",
        );
      }
      postMessage({ api_version: 1, id, type: "result", result }, result?.image ? [result.image.buffer] : []);
    } catch (error) {
      postMessage({
        api_version: 1,
        id,
        type: "error",
        error_name: error.name,
        message: error.message,
      });
    }
  });
};
