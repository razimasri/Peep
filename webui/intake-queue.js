/** Disposable browser queue. Only the verified SQLite publication establishes completion. */
export async function openIntake(bank, engine = "python") {
  let sha256;
  if (engine === "javascript") {
    const { components } = await import("./whiskers/versions.js");
    sha256 = `js:${components.metadata.version}:${components.classification.version}`;
  } else {
    const response = await fetch(new URL("./runtime/source-manifest.json", import.meta.url), { cache: "no-cache" });
    if (!response.ok) throw new Error(`Could not load runtime manifest (HTTP ${response.status}).`);
    ({ sha256 } = await response.json());
  }
  if (!sha256 || !bank.id) throw new Error("Missing runtime or library identity");
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open("peep-intake", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("sources", { keyPath: ["bank", "path"] });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const range = IDBKeyRange.bound([bank.id], [bank.id, []]);
  const rows = new Map();
  let lower = range;
  while (true) {
    const page = await new Promise((resolve, reject) => {
      const request = db.transaction("sources").objectStore("sources").getAll(lower, 512);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    for (const row of page) rows.set(row.path, row);
    if (page.length < 512) break;
    lower = IDBKeyRange.bound([bank.id, page.at(-1).path], range.upper, true);
  }
  return {
    rows, sha256, close: () => db.close(),
    write(changes, removed = []) {
      return new Promise((resolve, reject) => {
        const updates = structuredClone(changes);
        const deletions = [...removed];
        const tx = db.transaction("sources", "readwrite");
        tx.oncomplete = () => {
          for (const row of updates) rows.set(row.path, row);
          for (const path of deletions) rows.delete(path);
          resolve();
        };
        tx.onabort = () => reject(tx.error);
        const store = tx.objectStore("sources");
        try {
          for (const row of updates) store.put({ ...row, bank: bank.id });
          for (const path of deletions) store.delete([bank.id, path]);
        } catch (error) {
          tx.abort();
          reject(error);
        }
      });
    },
  };
}

// Keep unmatched schemes out of subsequent batches until their paper arrives.
export class SchemeQueue {
  waiting = new Map();
  take(items, keys, final) {
    const ready = [];
    for (const item of items) {
      const { kind, paper } = item.classification ?? {};
      const key = JSON.stringify(paper);
      if (kind === "mark_scheme" && paper && !keys.has(key)) {
        if (!this.waiting.has(key)) this.waiting.set(key, []);
        this.waiting.get(key).push(item);
      } else ready.push(item);
    }
    for (const item of items) {
      if (item.classification?.kind !== "question_paper") continue;
      const key = JSON.stringify(item.classification.paper);
      for (const scheme of this.waiting.get(key) ?? []) ready.push(scheme);
      this.waiting.delete(key);
    }
    if (final) {
      for (const group of this.waiting.values()) for (const item of group) ready.push(item);
      this.waiting.clear();
    }
    return ready;
  }
}
