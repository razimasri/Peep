// Transport only. All extraction and classification belongs to Python.
export class ExtractionClient {
  constructor(onProgress = () => {}) {
    this.onProgress = onProgress;
    this.sequence = 0;
    this.pending = new Map();
  }

  start() {
    if (this.worker) return;
    this.worker = new Worker(new URL("./extraction-worker.js", import.meta.url));
    this.worker.onmessage = ({ data }) => {
      if (data.type === "progress") { this.onProgress(data); return; }
      const pending = this.pending.get(data.id);
      if (!pending) return;
      this.pending.delete(data.id);
      if (data.type === "error") pending.reject(new Error(data.message));
      else pending.resolve(data.result);
    };
    this.worker.onerror = (event) => this.cancel(event.message || "Python worker failed to load.");
  }

  request(type, fields = {}, transfers = []) {
    this.start();
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ api_version: 1, id, type, ...fields }, transfers);
    });
  }

  initialize() { return this.request("initialize"); }
  async extract(file, scheme = null, options = {}) {
    const data = await file.arrayBuffer();
    const schemeData = scheme ? await scheme.arrayBuffer() : null;
    return this.request("extract", { filename: file.name, data, schemeFilename: scheme?.name, schemeData, options },
      schemeData ? [data, schemeData] : [data]);
  }
  cancel(message = "Extraction cancelled. The next request will start a fresh Python worker.") {
    this.worker?.terminate();
    this.worker = null;
    for (const { reject } of this.pending.values()) reject(new Error(message));
    this.pending.clear();
  }
}
