// The page's side of the maths second opinion: one worker that reads a paper's
// formulas again from the page picture (second-opinion-worker.js).
import { FORMULA_MODEL } from "./whiskers/formula-reader.js";

// Where the reader model is fetched from: this site's own folder, unless the
// owner names another address in this browser (localStorage "peep-formula-model").
function modelAddress() {
  let chosen = "";
  try { chosen = localStorage.getItem("peep-formula-model") ?? ""; } catch {}
  return new URL(chosen ? chosen.replace(/\/?$/, "/") : `./vendor/models/${FORMULA_MODEL}/`, import.meta.url).href;
}

export function createMathsChecker() {
  let worker, next = 0;
  const pending = new Map();
  function start() {
    worker = new Worker(new URL("./second-opinion-worker.js", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }) => {
      const job = pending.get(data.id);
      if (!job) return;
      if (data.progress) return job.progress(...data.progress);
      pending.delete(data.id);
      if (data.error) job.reject(new Error(data.error));
      else job.resolve(data.inactive ? null : data.result);
    };
    worker.onerror = (event) => {
      for (const job of pending.values()) job.reject(new Error(event.message || "The maths reader stopped."));
      pending.clear();
      worker.terminate();
      worker = undefined;
    };
  }
  return {
    // input: { data, questions, spans }. Resolves to the result, or null when
    // no reader model is installed.
    check(input, progress = () => {}) {
      if (!worker) start();
      return new Promise((resolve, reject) => {
        const id = ++next;
        pending.set(id, { resolve, reject, progress });
        worker.postMessage({ id, model: modelAddress(), ...input }, [input.data.buffer]);
      });
    },
    // The check in progress ends after its current formula; its result says stopped.
    stop() { worker?.postMessage({ type: "stop" }); },
    release() {
      if (pending.size) return;
      worker?.terminate();
      worker = undefined;
    },
  };
}
