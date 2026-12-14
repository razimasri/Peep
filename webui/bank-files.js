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
function pathParts(path) {
  const parts = path.split("/");
  if (parts.some((part) => !part || part === "." || part === ".." || /[\\:\u0000]/.test(part))) {
    throw new Error("Invalid bank file path.");
  }
  return parts;
}

export function bankFiles(handle, entries = [], database = () => null) {
  const files = new Map(entries.map(({ path, file }) => [path, file]));
  async function read(path) {
    const parts = pathParts(path);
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
    repositoryFile: (relativePath) => {
      pathParts(relativePath);
      const result = database()?.exec(`SELECT f.media_type,c.content FROM local_file f
        JOIN file_content c ON c.file_id=f.id WHERE f.relative_path=?`, [relativePath]);
      const value = result?.[0]?.values?.[0];
      return value ? Promise.resolve(new Blob([value[1]], {type: value[0]})) : read(`repository/${relativePath}`);
    },
  };
}
