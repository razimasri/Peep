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
