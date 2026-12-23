import { digest } from './ui.js';
import { readFileSnapshot } from './file-snapshot.js';

// File objects from a folder can become unreadable when a sync client changes
// the underlying file. Reopen the repository copy and retain stable bytes for
// the entire extraction/publication, which can take several minutes.
export async function originalSnapshot(bank, source) {
  const cached = bank.matches.get(source.sha256);
  for (const getFile of [() => bank.files.repositoryFile(source.path), () => cached]) {
    try {
      const snapshot = await readFileSnapshot(getFile, `original ${source.name}`);
      if (snapshot && await digest(snapshot) === source.sha256) return snapshot;
    } catch (error) {
      if (!['NotReadableError', 'InvalidStateError'].includes(error.cause?.name)) throw error;
    }
  }
  throw new Error(`Original missing, changed, or unavailable: ${source.name}. Allow the library folder to finish syncing, then retry.`);
}

// Recorded paths identify bytes stored in the selected bank database.
export function pathParts(path, intake = false) {
  // Ubuntu intake folders may contain colons; recorded repository paths must stay portable.
  const allowColon = intake && globalThis.PEEP_SERVER && path.startsWith("import/");
  const parts = path.split("/");
  if (parts.some((part) => !part || part === "." || part === ".." || /[\\\u0000]/.test(part) || (!allowColon && part.includes(":")))) {
    throw new Error("Invalid bank file path.");
  }
  return parts;
}

export function bankFiles(handle, entries = [], readAsset = async () => null) {
  const files = new Map(entries.map(({ path, file }) => [path, file]));
  async function read(path) {
    const parts = pathParts(path, true);
    if (!handle) return files.get(path) ?? null;
    let directory = handle;
    try {
      for (const part of parts.slice(0, -1)) directory = await directory.getDirectoryHandle(part);
      return await (await directory.getFileHandle(parts.at(-1))).getFile();
    } catch (error) {
      if (error.name === "NotFoundError") return null;
      throw error;
    }
  }
  return {
    read,
    // Whether an original is in this library's folder, without reading it.
    async hasOriginal(relativePath) {
      const parts = ["repository", ...pathParts(relativePath)];
      if (!handle) return files.has(parts.join("/"));
      let directory = handle;
      try {
        for (const part of parts.slice(0, -1)) directory = await directory.getDirectoryHandle(part);
        await directory.getFileHandle(parts.at(-1));
        return true;
      } catch (error) {
        if (error.name === "NotFoundError") return false;
        throw error;
      }
    },
    repositoryFile: async (relativePath) => {
      pathParts(relativePath);
      const asset = await readAsset(relativePath);
      return asset ? new Blob([asset.image], {type: asset.mediaType}) : read(`repository/${relativePath}`);
    },
  };
}
