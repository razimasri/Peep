// Transport only. Rules belong to the explicitly selected shared engine.
export class ExtractionClient {
  constructor(onProgress = () => {}, { keepAlive = false, engine = "javascript" } = {}) {
    if (!["python", "javascript"].includes(engine)) throw new Error("Unknown extraction engine.");
    this.engine = engine;
    this.keepAlive = keepAlive;
    this.onProgress = onProgress;
    this.sequence = 0;
    this.generation = 0;
    this.pending = new Map();
  }

  start() {
    if (this.engine !== "javascript") throw new Error("Python extraction is unavailable in this alpha. No fallback is configured.");
    if (this.worker) return;
    const url = new URL(this.engine === "javascript" ? "./js-extraction-bootstrap.js" : "./extraction-worker.js", import.meta.url);
    // Refresh the worker script when the client and worker message contract changes.
    url.searchParams.set("transport", "private-revision-activation");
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
    this.worker.onerror = (event) => this.cancel(event.message || "Extraction worker failed to load.");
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
    clearTimeout(this.idleTimer);
    this.start();
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      try { this.worker.postMessage({ api_version: 1, id, type, ...fields }, transfers); }
      catch (error) { this.pending.delete(id); this.releaseWhenIdle(); reject(error); }
    });
  }

  prepareLibrary(image, publication, baseline) {
    return this.request("prepare_library", { image, publication, baseline }, [image]);
  }
  preparePrivateAppend(image, file, options = {}) {
    return this.preparePrivateCandidate("prepare_private_append", image, file, options);
  }
  preparePrivateRevision(image, file, options = {}) {
    return this.preparePrivateCandidate("prepare_private_revision", image, file, options);
  }
  preparePrivateRevisionActivation(image, file, options = {}) {
    return this.preparePrivateCandidate("prepare_private_revision_activation", image, file, options);
  }
  async preparePrivateCandidate(type, image, file, options) {
    if (this.engine !== "javascript") throw new Error("Private candidates require the JavaScript engine.");
    const generation = this.generation;
    const copy = image instanceof ArrayBuffer ? image.slice(0) : new Uint8Array(image).slice().buffer;
    const data = await file.arrayBuffer();
    if (generation !== this.generation) throw new Error("Operation cancelled.");
    return this.request(type, { image: copy, data, filename: file.name, options }, [copy, data]);
  }
  debugQuestion(image, original, documentId, revisionId) {
    return this.request("debug_question", { image, original, documentId, revisionId }, [image.buffer]);
  }
  initialize() { return this.request("initialize"); }
  versions() { return this.request("versions"); }
  catalogueReferences(placements) { return this.request("catalogue_references", { placements }); }
  planMaintenance(image, accessed, requested = []) {
    return this.request("plan_maintenance", { image, accessed, requested }, [image]);
  }
  documentResult(image, documentId) { return this.request("document_result", { image, documentId }, [image]); }
  inspect(file, options = {}) { return this.sendFile("inspect", file, null, options); }
  reconstruct(file, options = {}) {
    if (this.engine !== "javascript") throw new Error("Shared JS reconstruction requires the JavaScript engine.");
    return this.sendFile("reconstruct", file, null, options);
  }
  expand(file, options = {}) { return this.sendFile("expand", file, null, options); }
  extract(file, scheme = null, options = {}) {
    if (this.engine === 'python' && location.hostname === '127.0.0.1' && new URLSearchParams(location.search).get('engine') === 'native') {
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
  cancel(message = "Extraction cancelled. The next request will start a fresh worker.") {
    this.nativeRequest?.abort();
    clearTimeout(this.idleTimer);
    this.generation++;
    this.worker?.terminate();
    this.worker = null;
    for (const { reject } of this.pending.values()) reject(new Error(message));
    this.pending.clear();
  }
}
