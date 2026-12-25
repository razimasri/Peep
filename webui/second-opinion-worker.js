// Maths second opinion transport: the picture reader and the page pictures in
// a worker of their own. Shared rules live under whiskers/. The reader model
// is fetched from the address the page gives (its own vendor/models folder
// unless the owner set another); when it is not there the check is off.
import * as ort from "./vendor/onnxruntime-web-1.31.1/ort.wasm.min.mjs";
import { secondOpinion } from "./whiskers/second-opinion.js";
import { createFormulaReader, MODEL_FILES } from "./whiskers/formula-reader.js";

let reader, stop = false;
// undefined: not tried; null: the model is not installed.
async function loadReader(base) {
  if (reader !== undefined) return reader;
  const files = {};
  // The small file first, so a missing model costs one short request.
  for (const name of [...MODEL_FILES].reverse()) {
    const response = await fetch(new URL(name, base));
    if (!response.ok) {
      await response.body?.cancel();
      return (reader = null);
    }
    files[name] = new Uint8Array(await response.arrayBuffer());
  }
  ort.env.wasm.wasmPaths = new URL("./vendor/onnxruntime-web-1.31.1/", import.meta.url).href;
  // Threads need a cross-origin isolated page; without one the runtime uses one.
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency ?? 2) - 1)) : 1;
  return (reader = await createFormulaReader(ort, files));
}
// A fault of this worker or its reader, not of the paper: never stored as the paper's result.
const host = (work) => work.catch((error) => {
  throw Object.assign(new Error(error?.message ?? String(error)), { host: true });
});
// Lets a "stop" message in, between formulas and between a formula's tokens.
const breath = () => new Promise((resolve) => setTimeout(resolve, 0));

let queue = Promise.resolve();
self.onmessage = ({ data: request }) => {
  if (request.type === "stop") {
    stop = true;
    return;
  }
  queue = queue.then(async () => {
    const { id, model, data, questions, spans } = request;
    let document;
    try {
      stop = false;
      let cut = false;
      const cancelled = async () => {
        await breath();
        return (cut = stop);
      };
      if (!await host(loadReader(model))) return self.postMessage({ id, inactive: true });
      // MuPDF starts with a top-level await, and a message that arrives while a
      // worker's own modules wait is lost: so it is imported here, not above.
      const { openMupdfEvidence } = await host(import("./whiskers/mupdf-evidence.js"));
      document = openMupdfEvidence(data);
      const result = await secondOpinion({ questions, spans, document, read: (picture) => host(reader.read(picture, cancelled)), async progress(done, total) {
        self.postMessage({ id, progress: [done, total] });
        await breath();
        return !stop;
      } });
      // A formula cut short is not a reading: the paper is read again later.
      if (cut) result.stopped = true;
      self.postMessage({ id, result });
    } catch (error) {
      self.postMessage({ id, error: error?.message ?? String(error), host: error?.host });
    } finally {
      await document?.close();
    }
  });
};
