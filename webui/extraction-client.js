// Transport only. All extraction and classification belongs to Python.
export class ExtractionClient {
  constructor(onProgress = () => {}) {
    this.onProgress = onProgress;
    this.sequence = 0;
    this.generation = 0;
    this.pending = new Map();
  }

  start() {
    if (this.worker) return;
    const url = new URL("./extraction-worker.js", import.meta.url);
    if (this.sourceHash) url.searchParams.set("source", this.sourceHash);
    this.worker = new Worker(url);
    this.worker.onmessage = ({ data }) => {
      if (data.type === "progress") { this.onProgress(data); return; }
      const pending = this.pending.get(data.id);
      if (!pending) return;
      this.pending.delete(data.id);
      this.releaseWhenIdle();
      if (data.type === "error") {
        const error = new Error(data.message);
        if (data.error_name) error.name = data.error_name;
        pending.reject(error);
      } else pending.resolve(data.result);
    };
    this.worker.onerror = (event) => this.cancel(event.message || "Python worker failed to load.");
  }

  releaseWhenIdle() {
    if (this.pending.size) return;
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      this.worker?.terminate();
      this.worker = null;
    }, 30000);
  }

  request(type, fields = {}, transfers = []) {
    clearTimeout(this.idleTimer);
    this.start();
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      try { this.worker.postMessage({ api_version: 1, id, type, ...fields }, transfers); }
      catch (error) { this.pending.delete(id); this.releaseWhenIdle(); reject(error); }
    });
  }

  prepareLibrary(image, publication) {
    return this.request("prepare_library", { image, publication }, [image]);
  }
  initialize() { return this.request("initialize"); }
  catalogueReferences(placements) { return this.request("catalogue_references", { placements }); }
  planMaintenance(image, accessed, requested = []) {
    return this.request("plan_maintenance", { image, accessed, requested }, [image]);
  }
  documentResult(image, documentId) { return this.request("document_result", { image, documentId }, [image]); }
  inspect(file, options = {}) { return this.sendFile("inspect", file, null, options); }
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
  cancel(message = "Extraction cancelled. The next request will start a fresh Python worker.") {
    clearTimeout(this.idleTimer);
    this.generation++;
    this.worker?.terminate();
    this.worker = null;
    for (const { reject } of this.pending.values()) reject(new Error(message));
    this.pending.clear();
  }
}
