import { hasPapers, levelPapers } from "./whiskers/served-papers.js";
/** Disposable browser queue. Only the verified SQLite publication establishes completion. */
// kept: { read() -> rows, write(rows, removed) }, for a host whose browser
// storage does not last (Hosted's importer starts in a new browser each time).
// Rows are given to it as they change and taken back at the start, so checked
// files are not read again and failed ones not tried again each time.
// Losing them costs only another check; neither call can fail the queue.
export async function openIntake(bank, kept) {
  const { components } = await import("./whiskers/versions.js");
  const sha256 = `js:${components.metadata.version}:${components.classification.version}`;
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
  // Paths changed since the last write to `kept`.
  const unsent = new Set();
  let sending;
  if (kept) {
    try {
      const back = (await kept.read()).filter(row => row?.path && !rows.has(row.path));
      await new Promise((resolve, reject) => {
        const tx = db.transaction("sources", "readwrite");
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
        for (const row of back) tx.objectStore("sources").put({ ...row, bank: bank.id });
      });
      for (const row of back) rows.set(row.path, row);
    } catch { /* Without them the files are checked again. */ }
  }
  // At most one write every few seconds, of the changed rows as they are then.
  function keep() {
    if (!kept || sending) return;
    sending = setTimeout(async () => {
      const paths = [...unsent];
      unsent.clear();
      try {
        await kept.write(paths.filter(path => rows.has(path)).map(path => { const { bank: _, ...row } = rows.get(path); return row; }),
          paths.filter(path => !rows.has(path)));
      } catch { for (const path of paths) unsent.add(path); /* The next change tries again. */ }
      sending = undefined;
      if (unsent.size && paths.every(path => !unsent.has(path))) keep();
    }, 5000);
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
          if (kept) for (const path of [...updates.map(row => row.path), ...deletions]) unsent.add(path);
          keep();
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
    const ready = [], passing = new Set();
    for (const item of items) {
      const { kind, paper } = item.classification ?? {};
      const key = JSON.stringify(paper);
      if (kind === "mark_scheme" && paper && !hasPapers(paper, (each) => keys.has(JSON.stringify(each)))) {
        if (!this.waiting.has(key)) this.waiting.set(key, []);
        this.waiting.get(key).push(item);
      } else ready.push(item);
    }
    for (const item of items) {
      if (item.classification?.kind !== "question_paper") continue;
      const key = JSON.stringify(item.classification.paper);
      for (const scheme of this.waiting.get(key) ?? []) ready.push(scheme);
      this.waiting.delete(key);
      passing.add(key);
    }
    // A scheme of the HL and SL papers follows the later of the two.
    if (passing.size) for (const [key, group] of this.waiting) {
      const paper = JSON.parse(key), both = levelPapers(paper).map((each) => JSON.stringify(each));
      if (!both.some((each) => passing.has(each)) || !both.every((each) => passing.has(each) || keys.has(each))) continue;
      ready.push(...group);
      this.waiting.delete(key);
    }
    if (final) {
      for (const group of this.waiting.values()) for (const item of group) ready.push(item);
      this.waiting.clear();
    }
    return ready;
  }
}
