// Transport only. All extraction and classification belongs to Python.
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
    const url = new URL("./extraction-worker.js", import.meta.url);
    // Refresh the worker script when the client and worker message contract changes.
    url.searchParams.set("transport", "question-debug-pdf");
    if (this.sourceHash) url.searchParams.set("source", this.sourceHash);
    this.worker = new Worker(url);
    this.worker.onmessage = ({ data }) => {
      if (data.type === "progress") { this.onProgress(data); return; }
      const pending = this.pending.get(data.id);
      if (!pending) return;
      this.pending.delete(data.id);
      if (data.libraryDigest !== undefined) this.libraryDigest = data.libraryDigest;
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
    if (this.keepAlive || this.pending.size) return;
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      this.worker?.terminate();
      this.worker = null;
      this.libraryDigest = undefined;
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

  libraryRequest(type, image, fields, baseline) {
    const reuse = baseline && baseline === this.libraryDigest && this.worker;
    return this.request(type, { ...fields, baseline, image: reuse ? null : image }, reuse ? [] : [image]);
  }
  prepareLibrary(image, publication, baseline) {
    return this.libraryRequest("prepare_library", image, { publication }, baseline);
  }
  initialize() { return this.request("initialize"); }
  versions() { return this.request("versions"); }
  catalogueReferences(placements) { return this.request("catalogue_references", { placements }); }
  planMaintenance(image, accessed, requested = [], baseline) {
    return this.libraryRequest("plan_maintenance", image, { accessed, requested }, baseline);
  }
  documentResult(image, documentId) { return this.request("document_result", { image, documentId }, [image]); }
  async debugPdf(image, file, documentId, revisionId) {
    const data = await file.arrayBuffer();
    const result = await this.request("debug_pdf", { image, data, documentId, revisionId }, [image, data]);
    return new Blob([result.pdf], { type: "application/pdf" });
  }
  inspect(file, options = {}) { return this.sendFile("inspect", file, null, options); }
  expand(file, options = {}) { return this.sendFile("expand", file, null, options); }
  extract(file, scheme = null, options = {}) {
    if (location.hostname === '127.0.0.1' && new URLSearchParams(location.search).get('engine') === 'native') {
      return this.nativeExtract(file, scheme, options);
    }
    return this.sendFile("extract", file, scheme, options);
  }
  async nativeExtract(file, scheme, options) {
    const controller = new AbortController();
    this.nativeRequest = controller;
    this.onProgress({ phase: "native_extraction" });
    try {
      const source = this.sourceHash || (await (await fetch(new URL('./runtime/source-manifest.json', import.meta.url),
        { signal: controller.signal, cache: 'no-cache' })).json()).sha256;
      const header = new TextEncoder().encode(JSON.stringify({
        filename: file.name, size: file.size, schemeFilename: scheme?.name, options, source,
      }));
      const length = new ArrayBuffer(4);
      new DataView(length).setUint32(0, header.length);
      const response = await fetch("/_peep/extract", {
        method: "POST", mode: "same-origin", redirect: "error", signal: controller.signal,
        headers: { "X-Peep-API": "1" },
        body: new Blob([length, header, file, ...(scheme ? [scheme] : [])], { type: "application/octet-stream" }),
      });
      if (response.status === 409) throw new Error("Extractor versions changed. Restart the native server and refresh Peep.");
      if (!response.ok) throw new Error(response.status === 404
        ? "Start the local Peep server with --native or reopen without ?engine=native."
        : "Local extraction failed (HTTP " + response.status + ").");
      const result = await response.json();
      if (result.api_version !== 1) throw new Error("Incompatible local extraction service.");
      return result;
    } finally {
      if (this.nativeRequest === controller) this.nativeRequest = null;
    }
  }
  async sendFile(type, file, scheme, options) {
    const generation = this.generation;
    const data = await file.arrayBuffer();
    const schemeData = scheme ? await scheme.arrayBuffer() : null;
    if (generation !== this.generation) throw new Error("Operation cancelled.");
    return this.request(type, { filename: file.name, data, schemeFilename: scheme?.name, schemeData, options },
      schemeData ? [data, schemeData] : [data]);
  }
  cancel(message = "Extraction cancelled. The next request will start a fresh Python worker.") {
    this.nativeRequest?.abort();
    clearTimeout(this.idleTimer);
    this.generation++;
    this.libraryDigest = undefined;
    this.worker?.terminate();
    this.worker = null;
    for (const { reject } of this.pending.values()) reject(new Error(message));
    this.pending.clear();
  }
}
