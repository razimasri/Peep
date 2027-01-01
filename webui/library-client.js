// Page side of the library worker.
import { noteBudget } from "./hosted-performance.js";

export class LibraryClient {
  constructor() {
    this.sequence = 0;
    this.pending = new Map();
    const url = new URL("./library-worker.js", import.meta.url);
    if (globalThis.PEEP_NATIVE_SQLITE) url.searchParams.set("nativeCommit", "1");
    if (globalThis.PEEP_HOSTED_CATALOGUE) url.searchParams.set("hostedCatalogue", "1");
    if (globalThis.PEEP_HOSTED_SEARCH) url.searchParams.set("hostedSearch", "1");
    this.worker = new Worker(url, { type: "module" });
    this.worker.onmessage = ({ data }) => {
      if (data.over) { noteBudget(data.over); return; }
      const pending = this.pending.get(data.id);
      if (data.progress) { pending?.progress?.(data.progress); return; }
      // A long list arrives in parts before the result it belongs to.
      if (data.part) {
        if (pending) for (const item of data.part.list) ((pending.parts ??= {})[data.part.key] ??= []).push(item);
        return;
      }
      this.pending.delete(data.id);
      if (pending?.parts && data.result) Object.assign(data.result, pending.parts);
      if (data.error) pending?.reject(Object.assign(new Error(data.error.message), { name: data.error.name }));
      else pending?.resolve(data.result);
    };
    this.worker.onerror = event => this.close(event.message || "The library worker failed to load.");
  }
  // progress: called with what a long operation reports while it runs.
  ask(type, request = {}, progress) {
    if (this.closed) return Promise.reject(new Error(this.closed));
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, progress });
      this.worker.postMessage({ id, type, ...request });
    });
  }
  close(message = "The library was closed.") {
    this.closed = message;
    this.worker.terminate();
    for (const { reject } of this.pending.values()) reject(new Error(message));
    this.pending.clear();
  }
}
