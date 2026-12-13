// Read-only recovery of libraries created by earlier browser versions.
const storage = new Map();

function openStorage(bankId) {
  if (storage.has(bankId)) return storage.get(bankId);
  const name = bankId ? `peep-question-bank:${bankId}` : "peep-question-bank";
  // Opening a missing IndexedDB normally creates it. Abort that upgrade so a
  // new library never acquires a second, empty corpus on this device.
  const opening = new Promise((resolve, reject) => {
    const request = indexedDB.open(name);
    let missing = false;
    request.onupgradeneeded = () => {
      missing = true;
      request.transaction.abort();
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close();
        storage.delete(bankId);
      };
      resolve(request.result);
    };
    request.onerror = () => {
      if (missing) resolve(null);
      else reject(request.error);
    };
  }).catch((error) => {
    storage.delete(bankId);
    throw error;
  });
  storage.set(bankId, opening);
  return opening;
}

function read(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveImport(bankId, document, paper = null, scheme = null, containers = []) {
  const database = await openStorage(bankId);
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(["papers", "documents"], "readwrite");
    const documents = transaction.objectStore("documents");
    if (paper) {
      const papers = transaction.objectStore("papers");
      if (paper.expected_result) {
        const previous = papers.get(paper.key);
        previous.onsuccess = () => {
          if (!previous.result || previous.result.sha256 !== paper.sha256 ||
              JSON.stringify(previous.result.result) !== JSON.stringify(paper.expected_result)) {
            transaction.abort();
            return;
          }
          const { expected_result, ...updated } = paper;
          papers.put(updated);
        };
      } else papers.add(paper);
      // A source kept for reference can be identified later, for example after
      // correcting its filename. Keep one document record for those bytes.
    }
    // Digest identity is independent of names, paths and ZIP membership. Merge
    // source occurrences inside the publication transaction, including on a
    // later loose-file import, without rewriting earlier identification evidence.
    const incoming = new Map();
    for (const source of [document, scheme, ...containers].filter(Boolean)) {
      const previous = incoming.get(source.sha256);
      incoming.set(source.sha256, previous ? { ...source, origins: [...(previous.origins ?? []), ...(source.origins ?? [])] } : source);
    }
    for (const source of incoming.values()) {
      const prior = documents.get(source.sha256);
      prior.onsuccess = () => {
        const old = prior.result;
        const origins = new Map([...(source.origins ?? []), ...(old?.origins ?? [])].map((origin) => [
          JSON.stringify([origin.source_path, origin.container_sha256, origin.member_path, origin.original_filename]), origin]));
        documents.put({ ...source, ...old,
          ...(source.extraction_result ? { extraction_result: source.extraction_result } : {}),
          ...(paper && source.sha256 === document.sha256 ? source : {}),
          papers: [...new Set([...(old?.papers ?? []), ...(source.papers ?? [])])],
          series: [...new Set([...(old?.series ?? []), ...(source.series ?? [])])], origins: [...origins.values()] });
      };
    }
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error ?? new Error("The bank write was interrupted."));
  });
export async function* legacyRecords(bankId, store) {
  const db = await openStorage(bankId);
  if (!db) return;
  let after;
  while (true) {
    const cursor = await read(db.transaction(store).objectStore(store).openCursor(after));
    if (!cursor) return;
    after = IDBKeyRange.lowerBound(cursor.key, true);
    yield cursor.value;
  }
}

export async function legacyDocument(bankId, sha256) {
  if (!sha256) return null;
  const db = await openStorage(bankId);
  return db && read(db.transaction("documents").objectStore("documents").get(sha256));
}

export async function legacyCount(bankId) {
  const db = await openStorage(bankId);
  if (!db) return 0;
  return read(db.transaction("documents").objectStore("documents").count());
}
