// JavaScript extraction transport: shared rules live under whiskers/.
import { catalogueReference, inspectDocument } from "./whiskers/catalogue.js";
import { expandArchive, openArchive } from "./whiskers/archive.js";
import { reconstructDocument } from "./whiskers/kernel.js";
import { extractDocument } from "./whiskers/extract.js";
import { openPages } from "./pdf-pages.js";
import { versions } from "./whiskers/versions.js";
import { fileReads, fileSource, openSqlite } from "./sqlite.js";
import { libraryBudget } from "./budgets.js";
const readCover = async (data, page) =>
  (await import("./whiskers/pdfjs-source.js")).readCover(data, page);
const readDecodedCover = async (data, page) =>
  (await import("./whiskers/pdfjs-source.js")).decodedCover(data, page);
// The page count of a PDF that is only pictures of pages, or 0.
async function picturePages(data) {
  const [mupdf, { pictureOnlyPages }] = await Promise.all([import("./vendor/mupdf-1.28.6/dist/mupdf.js"), import("./whiskers/picture-only.js")]);
  const document = mupdf.Document.openDocument(data, "application/pdf");
  try { return pictureOnlyPages(document); }
  finally { document.destroy(); }
}

// What Hosted's server has made ready on this file for the save to store
// (tools/hosted/search-repair.mjs): { checked: the next questions compared for a
// search index under repair, facts, list: the next pieces of the question facts
// and of the stored list }.
async function readyParts(remote) {
  const folder = remote && /^(?:(.*)\/)?database\/bank\.sqlite$/.exec(remote.path);
  if (!folder) return {};
  try {
    const response = await fetch("/api/search-repair?path=" + encodeURIComponent(folder[1] ?? ""), { method: "POST",
      headers: { "X-Peep-Client": remote.client, "X-Peep-Namespace": remote.namespace ?? "", "X-Peep-Version": remote.version }, signal: AbortSignal.timeout(6000) });
    if (response.ok) {
      const { checked, facts, list } = await response.json();
      for (const made of [facts, list]) for (const piece of made?.pieces ?? [])
        piece.push(Uint8Array.from(atob(piece.pop()), (each) => each.charCodeAt(0)));
      return { checked: checked ?? undefined, facts: facts ?? undefined, list: list ?? undefined };
    }
    await response.body?.cancel();
  } catch { /* The save repairs a shorter slice itself; facts wait for a later one. */ }
  return {};
}

let index, boardIndex;
let schema;
// At most one unpublished paper per worker. Its records never leave this worker.
let pendingAppend, pendingRevision;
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
// Board aliases, qualification labels and stages, and other boards' syllabuses
// (catalogue only); a missing file means none.
async function boardReferences() {
  boardIndex ??= fetch(new URL("./whiskers/board_syllabi.json", import.meta.url))
    .then((response) => (response.ok ? response.json() : {}))
    .catch(() => ({}));
  return boardIndex;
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
        const index = await references(), boards = await boardReferences();
        const codes = new Set(request.placements.filter(([board, code]) => board === "Cambridge" && code).map(([, code]) => code));
        result = {
          references: request.placements.map(placement => catalogueReference(placement, index, boards)),
          timetables: Object.fromEntries([...codes].map(code => [code, index[code]?.timetable_observations ?? []])),
        };
      } else if (type === "inspect" || type === "expand" || type === "open_archive") {
        postMessage({
          api_version: 1,
          id,
          type: "progress",
          phase: "classifying",
        });
        result = await ({ expand: expandArchive, open_archive: openArchive }[type] ?? inspectDocument)(
          new Uint8Array(request.data),
          request.filename,
          { readCover, readDecodedCover, picturePages, openPages, syllabusIndex: await references() },
          request.options,
        );
      } else if (type === "extract" || type === "pre_extract_append" || type === "pre_extract_revision" || type === "prepare_private_append" || type === "prepare_private_revision" || type === "prepare_private_revision_activation" || type === "check_private_revision" || type === "compare_held") {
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
          openSqlite(),
          references(),
        ]);
        // Libraries are created from question_bank.sql; a packaged copy that
        // differs is stale and would hold every save as a "legacy" schema.
        schema ??= Promise.all([
          fetch(new URL("./runtime/whiskers/schema.sql", import.meta.url)),
          fetch(new URL("./question_bank.sql", import.meta.url)).catch(() => null),
        ])
          .then(async ([response, canonical]) => {
            if (!response.ok)
              throw new Error(
                "Missing packaged schema. Run node tools/build_whiskers.mjs.",
              );
            const text = await response.text();
            const normal = (value) => value.replaceAll("\r\n", "\n");
            if (canonical?.ok && normal(await canonical.text()) !== normal(text))
              throw new Error(
                "The packaged schema is out of date. Run node tools/build_whiskers.mjs, then reload Peep.",
              );
            return text;
          })
          .catch((error) => {
            schema = null;
            throw error;
          });
        const adapters = {
          SQL, createDocument: openMupdfEvidence, createDatabase: () => new SQL.Database(),
          schema: await schema, syllabusIndex, provider: "mupdf-1.28.6",
        };
        if (type === "compare_held") {
          // Reads the library, saves nothing (whiskers/held-compare.js).
          const { compareHeld } = await import("./whiskers/held-compare.js");
          result = await compareHeld(fileSource(request.library), new Uint8Array(request.data), request.filename, adapters, request.options);
        } else if (type === "check_private_revision") {
          // Whether the update read ahead gives the stored output: reads the
          // library, saves nothing, and leaves what was read ahead for its save.
          if (!pendingRevision) throw new Error("Nothing was read ahead to check.");
          const before = { ...fileReads };
          result = await pendingRevision(fileSource(request.library), new Uint8Array(request.data), request.filename, adapters, request.options, false, true);
          const over = libraryBudget(type, { reads: fileReads.reads - before.reads, bytes: fileReads.bytes - before.bytes });
          if (over) postMessage({ over });
        } else if (type !== "extract") {
          // Saves keep the library's stored list current (library-listing.js).
          const { trackListing } = await import("./library-listing.js");
          let ready = {};
          adapters.listing = (db) => trackListing(db, { ...ready, repair: !request.reviewed && !(request.overlay && request.library.peepRemote),
            step: (name, ms) => adapters.onStep?.(name, ms) });
          const { preExtractAppend, preparePrivateAppend, preparePrivateRevision, preparePrivateRevisionActivation } = await import("./whiskers/private-append.js");
          if (type === "pre_extract_append" || type === "pre_extract_revision") {
            const revision = type === "pre_extract_revision";
            pendingAppend = pendingRevision = undefined;
            const prepare = await preExtractAppend(new Uint8Array(await request.file.arrayBuffer()),
              revision ? request.filename : request.file.name, adapters, request.options, request.glyphs, revision);
            if (revision) pendingRevision = prepare;
            else pendingAppend = prepare;
          } else {
            // Only automatic revision activation may consume a revision snapshot.
            const activate = (!request.reviewed && pendingRevision) || preparePrivateRevisionActivation;
            const prepare = type === "prepare_private_revision_activation" ? activate :
              type === "prepare_private_revision" ? preparePrivateRevision : pendingAppend ?? preparePrivateAppend;
            pendingAppend = pendingRevision = undefined;
            // For the log, by step: its time, and _KiB, what was read of the library
            // since the step before it. The parts of the library list (list_…) are
            // within library_list's time. ready: asking the server what it has made
            // ready; prepare: the whole preparation, so that what the log's candidate
            // stage has beyond ready and prepare went to handing the paper over.
            const steps = {};
            let readAt = fileReads.bytes;
            const add = (key, value) => { steps[key] = (steps[key] ?? 0) + value; };
            if (request.timing) adapters.onStep = (name, ms) => {
              const key = name.replaceAll(" ", "_"), read = fileReads.bytes - readAt;
              add(key, ms);
              if (read >= 1024) add(key + "_KiB", Math.round(read / 1024));
              readAt = fileReads.bytes;
              if (name === "pre-extracted" || name === "extraction") steps.mode = name === "pre-extracted" ? "reused" : "inline";
            };
            // Earlier papers of the same save, prepared but not yet saved.
            const library = fileSource(request.library), before = { ...fileReads };
            const began = performance.now();
            if (request.overlay) library.overlay = request.overlay;
            else if (!request.reviewed) ready = await readyParts(request.library.peepRemote);
            const preparing = performance.now();
            result = await prepare(library, new Uint8Array(request.data),
              request.filename, adapters, request.options, request.reviewed);
            if (request.timing) { add("ready", preparing - began); add("prepare", performance.now() - preparing); }
            const used = { reads: fileReads.reads - before.reads, bytes: fileReads.bytes - before.bytes };
            const over = libraryBudget(type, used);
            if (over) postMessage({ over });
            if (request.timing) result.workerSteps = Object.assign(steps, { reads: used.reads, readKiB: Math.round(used.bytes / 1024) });
          }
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
      } else if (type === "read_series") {
        // A threshold sheet's tables or an examiner report's text; nothing is saved here.
        const { readTextLines } = await import("./whiskers/mupdf-lines.js");
        const pages = readTextLines(new Uint8Array(request.data));
        result = request.kind === "ib_boundaries" ? (await import("./whiskers/boards/ib/subject-report.js")).readBoundaries(pages)
          : request.kind === "ib_report" ? (await import("./whiskers/boards/ib/subject-report.js")).readSubjectReport(pages)
          : request.kind === "grade_threshold"
          ? (await import("./whiskers/threshold-layout.js")).readThresholds(pages)
          : (await import("./whiskers/report-layout.js")).readReport(pages);
      } else if (type === "reconstruct") {
        if (request.options?.provider !== "mupdf") {
          throw new Error(
            "Worker reconstruction requires explicit provider: mupdf. PDF.js rendering is currently available in the page debugger.",
          );
        }
        const { openMupdfEvidence } =
          await import("./whiskers/mupdf-evidence.js");
        const document = openMupdfEvidence(new Uint8Array(request.data), { glyphAssignments: request.options.glyphAssignments });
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
      postMessage({ api_version: 1, id, type: "result", result }, [...result?.changes?.ranges ?? [], ...result?.figures ?? []].map(({ bytes }) => bytes.buffer));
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
