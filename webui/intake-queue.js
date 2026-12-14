/** Disposable browser queue. Only the verified SQLite publication establishes completion. */
export async function openIntake(bank) {
  const response = await fetch(new URL("./runtime/source-manifest.json", import.meta.url), { cache: "no-cache" });
  const { sha256 } = await response.json();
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
        const tx = db.transaction("sources", "readwrite");
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
        const store = tx.objectStore("sources");
        for (const row of changes) {
          rows.set(row.path, row);
          store.put({ ...row, bank: bank.id });
        }
        for (const path of removed) {
          rows.delete(path);
          store.delete([bank.id, path]);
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
