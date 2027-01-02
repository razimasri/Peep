// Transport only. Rules belong to the shared Whiskers engine in whiskers/.
// Intake and maintenance own separate warm workers, but share one Hosted
// execution budget when a folder scan overlaps an update.
import { noteBudget } from "./hosted-performance.js";

let available = globalThis.PEEP_WORKER?.workers;
const waiting = [];
async function withPermit(client, send) {
  const generation = client.generation;
  if (available) available--;
  else await new Promise(resolve => waiting.push(resolve));
  try {
    if (generation !== client.generation) throw new Error("Operation cancelled.");
    return await send();
  } finally {
    if (waiting.length) waiting.shift()();
    else available++;
  }
}
// A worker busy this long without a word is on a file it will never finish:
// papers take seconds. Counted in ticks, so a computer's sleep is not time spent.
const TICK = 15000, TICKS = 20;
export class ExtractionClient {
  constructor(onProgress = () => {}, { keepAlive = false } = {}) {
    this.keepAlive = keepAlive;
    this.onProgress = onProgress;
    this.sequence = 0;
    this.generation = 0;
    this.pending = new Map();
  }

  start() {
    if (this.worker) return;
    const url = new URL("./js-extraction-bootstrap.js", import.meta.url);
    // Refresh the worker script when the client and worker message contract changes.
    url.searchParams.set("transport", "read-series");
    if (globalThis.PEEP_NATIVE_SQLITE) url.searchParams.set("nativeCommit", "1");
    if (this.sourceHash) url.searchParams.set("source", this.sourceHash);
    this.worker = new Worker(url);
    this.worker.onmessage = ({ data }) => {
      this.quiet = 0;
      if (data.type === "progress") { this.onProgress(data); return; }
      if (data.over) { noteBudget(data.over); return; }
      const pending = this.pending.get(data.id);
      if (!pending) return;
      if (this.pending.size === 1) this.onIdle?.();
      this.pending.delete(data.id);
      if (!this.pending.size) this.unwatch();
      this.releaseWhenIdle();
      if (data.type === "error") {
        const error = new Error(data.message);
        if (data.error_name) error.name = data.error_name;
        pending.reject(error);
      } else pending.resolve(data.result);
    };
    // No message means the worker script itself could not be fetched or started:
    // a fault of the host, never a verdict on the document being read.
    this.worker.onerror = (event) => event.message
      ? this.cancel(event.message)
      : this.cancel("Extraction worker failed to load.", "WorkerLoadError");
  }

  watch() {
    if (this.watchdog) return;
    this.quiet = 0;
    this.watchdog = setInterval(() => {
      if (++this.quiet >= TICKS) this.cancel(`Peep stopped reading this file: it had not finished after ${TICK * TICKS / 60000} minutes.`, "TimeLimit");
    }, TICK);
  }
  unwatch() {
    clearInterval(this.watchdog);
    this.watchdog = undefined;
  }

  releaseWhenIdle() {
    if (this.keepAlive || this.pending.size) return;
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      this.worker?.terminate();
      this.worker = null;
    }, 30000);
  }

  request(type, fields = {}, transfers = []) {
    const send = () => this.dispatch(type, fields, transfers);
    return available == null ? send() : withPermit(this, send);
  }

  dispatch(type, fields, transfers) {
    clearTimeout(this.idleTimer);
    this.start();
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      try { this.worker.postMessage({ api_version: 1, id, type, ...fields }, transfers); this.watch(); }
      catch (error) { this.pending.delete(id); this.releaseWhenIdle(); reject(error); }
    });
  }

  async preExtractAppend(file, options, glyphs) {
    // Hosted discovery returns a lazy handle. Structured cloning would
    // strip its arrayBuffer method, forcing serial extraction at save time.
    if (globalThis.PEEP_WORKER && !(file instanceof Blob)) {
      const generation = this.generation;
      file = new File([await file.arrayBuffer()], file.name, { type: file.type });
      if (generation !== this.generation) throw new Error("Operation cancelled.");
    }
    return this.request("pre_extract_append", { file, options, glyphs });
  }
  preExtractRevision(file, filename, options, glyphs) {
    return this.request("pre_extract_revision", { file, filename, options, glyphs });
  }
  // overlay: the changes of papers prepared earlier for the same save.
  preparePrivateAppend(library, file, options = {}, overlay) {
    return this.preparePrivateCandidate("prepare_private_append", library, file, options, false, overlay);
  }
  preparePrivateRevision(library, file, options = {}) {
    return this.preparePrivateCandidate("prepare_private_revision", library, file, options);
  }
  preparePrivateRevisionActivation(library, file, options = {}, reviewed = false, overlay) {
    return this.preparePrivateCandidate("prepare_private_revision_activation", library, file, options, reviewed, overlay);
  }
  // Whether the update read ahead gives the stored output; nothing is saved.
  // filename: the document's name in the library, which its stored file may not bear.
  async checkPrivateRevision(library, file, options = {}, filename = file.name) {
    const generation = this.generation;
    const data = await file.arrayBuffer();
    if (generation !== this.generation) throw new Error("Operation cancelled.");
    return this.request("check_private_revision", { library, data, filename, options }, [data]);
  }
  // library: the saved database File, which the worker reads in pieces.
  async preparePrivateCandidate(type, library, file, options, reviewed = false, overlay) {
    const generation = this.generation;
    const data = await file.arrayBuffer();
    if (generation !== this.generation) throw new Error("Operation cancelled.");
    return this.request(type, { library, data, filename: file.name, options, reviewed, overlay, timing: !!globalThis.PEEP_WORKER }, [data]);
  }
  // A held update beside what is saved; library: the saved database File.
  async compareHeld(library, file, options = {}) {
    const generation = this.generation;
    const data = await file.arrayBuffer();
    if (generation !== this.generation) throw new Error("Operation cancelled.");
    return this.request("compare_held", { library, data, filename: file.name, options }, [data]);
  }
  // kind: "grade_threshold" or "examiner_report"; "ib_boundaries" or "ib_report" for
  // the grade tables and the comments of an IB subject report.
  async readSeries(file, kind) {
    const data = await file.arrayBuffer();
    return this.request("read_series", { data, kind }, [data]);
  }
  initialize() { return this.request("initialize"); }
  versions() { return this.request("versions"); }
  catalogueReferences(placements) { return this.request("catalogue_references", { placements }); }
  inspect(file, options = {}) { return this.sendFile("inspect", file, null, options); }
  reconstruct(file, options = {}) {
    return this.sendFile("reconstruct", file, null, options);
  }
  openArchive(file, options = {}) { return this.sendFile("open_archive", file, null, options); }
  expand(file, options = {}) { return this.sendFile("expand", file, null, options); }
  extract(file, scheme = null, options = {}) { return this.sendFile("extract", file, scheme, options); }
  async sendFile(type, file, scheme, options) {
    const generation = this.generation;
    const data = await file.arrayBuffer();
    const schemeData = scheme ? await scheme.arrayBuffer() : null;
    if (generation !== this.generation) throw new Error("Operation cancelled.");
    return this.request(type, { filename: file.name, data, schemeFilename: scheme?.name, schemeData, options },
      schemeData ? [data, schemeData] : [data]);
  }
  cancel(message = "Extraction cancelled. The next request will start a fresh worker.", name) {
    clearTimeout(this.idleTimer);
    this.unwatch();
    this.generation++;
    this.worker?.terminate();
    this.worker = null;
    for (const { reject } of this.pending.values()) reject(Object.assign(new Error(message), name && { name }));
    if (this.pending.size) this.onIdle?.();
    this.pending.clear();
  }
}
