// The canonical API envelope is the durable extraction record. A paper and its
// originals become visible together, after the IndexedDB transaction commits.
let storage;

function openStorage() {
  storage ??= new Promise((resolve, reject) => {
    const request = indexedDB.open("peep-question-bank", 1);
    request.onupgradeneeded = () => {
      const papers = request.result.createObjectStore("papers", { keyPath: "key" });
      papers.createIndex("original", "sha256", { unique: true });
      request.result.createObjectStore("documents", { keyPath: "sha256" });
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close();
        storage = undefined;
      };
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  }).catch((error) => {
    storage = undefined;
    throw error;
  });
  return storage;
}

export async function loadBrowserBank() {
  const database = await openStorage();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(["papers", "documents"], "readonly");
    const papers = transaction.objectStore("papers").getAll();
    const documents = transaction.objectStore("documents").getAll();
    transaction.oncomplete = () => resolve({ papers: papers.result, documents: documents.result });
    transaction.onabort = () => reject(transaction.error);
  });
}

export async function saveImport(document, paper = null, scheme = null) {
  const database = await openStorage();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(["papers", "documents"], "readwrite");
    const documents = transaction.objectStore("documents");
    if (paper) {
      transaction.objectStore("papers").add(paper);
      // A source kept for reference can be identified later, for example after
      // correcting its filename. Keep one document record for those bytes.
      documents.put(document);
    } else {
      documents.add(document);
    }
    if (scheme) {
      const prior = documents.get(scheme.sha256);
      prior.onsuccess = () => {
        if (!prior.result) documents.add(scheme);
      };
    }
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error ?? new Error("The bank write was interrupted."));
  });
}
