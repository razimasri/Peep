// JavaScript extraction transport: shared rules live under whiskers/.
import { inspectDocument } from "./whiskers/catalogue.js";
import { expandArchive } from "./whiskers/archive.js";
import { reconstructDocument } from "./whiskers/kernel.js";
const readCover = async (data) =>
  (await import("./whiskers/pdfjs-source.js")).readCover(data);

let index;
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
          api_version: 1,
          engine: "whiskers-js",
          components: { metadata: 1, classification: 1 },
          capabilities: {
            inspect: true,
            expand: true,
            reconstruct: true,
            extract: false,
          },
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
      postMessage({ api_version: 1, id, type: "result", result });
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
