import { pathParts } from "./bank-files.js";
// Filesystem publication only. Python supplies identified document paths.
import { digest } from "./ui.js";
import { readFileSnapshot } from "./file-snapshot.js";

function parts(path) {
  const result = path.split("/");
  if (result.some((part) => !part || part === "." || part === ".." || /[\\:\u0000]/.test(part))) throw new Error("Invalid repository path.");
  return result;
}

async function at(root, path, create = false, intake = false) {
  const names = intake ? pathParts(path, true) : parts(path);
  const name = names.pop();
  for (const directory of names) root = await root.getDirectoryHandle(directory, { create });
  return root.getFileHandle(name, { create });
}

async function optional(root, path, intake = false) {
  try { return await at(root, path, false, intake); }
  catch (error) { if (error.name === "NotFoundError") return null; throw error; }
}

// A missing original previously registered in the bank needs recovery, not
// an implicit overwrite. A new original may be staged later by the writer.
export async function inspectOriginal(root, path, sha256, existingSource) {
  const handle = await optional(root, path);
  if (!handle) {
    if (existingSource) throw new Error("Registered repository original is missing: " + path);
    return "requires_copy";
  }
  const file = await readFileSnapshot(() => handle.getFile(), "repository file " + path);
  // publish creates the file before it can write. An interrupted save leaves it
  // empty; that placeholder is not another document, and publish fills it.
  if (!file.size && !existingSource) return "requires_copy";
  if (await digest(file) !== sha256) throw new Error("Repository collision: " + path);
  return "verified";
}

export async function publish(root, path, blob, sha256) {
  const handle = await at(root, path, true);
  const writer = await handle.createWritable({ mode: "exclusive" });
  try {
    const prior = await readFileSnapshot(() => handle.getFile(), `repository file ${path}`);
    if (prior.size) {
      if (await digest(prior) !== sha256) throw new Error("Repository collision: " + path);
      await writer.abort();
      return;
    }
    await writer.write(blob);
    await writer.close();
  } catch (error) { await writer.abort().catch(() => {}); throw error; }
  if (await digest(await readFileSnapshot(() => handle.getFile(), `repository file ${path}`)) !== sha256) throw new Error("Repository verification failed: " + path);
}

// Remove an original after the library refers to its new place, and the folders
// this leaves empty.
export async function removeOriginal(root, path) {
  const names = parts(path), name = names.pop(), parents = [];
  let directory = root;
  for (const segment of names) {
    parents.push({ parent: directory, segment });
    directory = await directory.getDirectoryHandle(segment);
  }
  await directory.removeEntry(name);
  for (const { parent, segment } of parents.reverse()) {
    try { await parent.removeEntry(segment); } catch { return; } // Not empty.
  }
}

// Figures are named by their checksum. Saving them before the database means a
// failed save leaves only unused files, never a question without its figure.
export async function publishFigures(root, figures = []) {
  for (let start = 0; start < figures.length; start += 8)
    await Promise.all(figures.slice(start, start + 8).map(({ path, bytes, sha256 }) =>
      publish(root, path, new Blob([bytes], { type: "image/svg+xml" }), sha256)));
}

// After the save that stopped referring to them. A file left behind is harmless.
export async function removeFigures(root, paths = []) {
  for (const path of paths) {
    if (!/^assets\/figures\/[0-9a-f]{64}\.svg$/.test(path)) throw new Error("Invalid figure path.");
    try {
      const directory = await (await root.getDirectoryHandle("assets")).getDirectoryHandle("figures");
      await directory.removeEntry(path.split("/").at(-1));
    } catch (error) { if (error.name !== "NotFoundError") console.warn("Unused figure kept: " + path, error); }
  }
}

// A distinct export prevents an older cached cleanup implementation from
// silently ignoring the selection guard.
export function cleanupSelectedIntake(bank, readStored, documents, paths, checkSelection) {
  checkSelection();
  return removeIntake(bank, readStored, documents, paths, checkSelection);
}

async function removeIntake(bank, readStored, documents, paths, checkSelection) {
  const intake = documents.map((doc) => ({ path: doc.intake_path, sha256: doc.sha256, repositoryPath: paths[doc.sha256] }));
  // Called only after the SQLite replacement has committed and been verified.
  for (const source of intake) {
    if (!source.path?.startsWith("import/")) continue;
    const stored = await readStored(source.repositoryPath);
    if (!stored || await digest(stored) !== source.sha256) throw new Error("Stored PDF changed; intake kept.");
    const original = await optional(bank.handle, source.path, true);
    if (!original) continue;
    if (!checkSelection && await digest(await original.getFile()) !== source.sha256) throw new Error("Intake PDF changed; intake kept.");
    const names = pathParts(source.path, true);
    const name = names.pop();
    let directory = bank.handle;
    const parents = [];
    for (const segment of names) {
      parents.push({ parent: directory, name: segment });
      directory = await directory.getDirectoryHandle(segment);
    }
    // The selected source can change while resolving directories or hashing.
    // For guarded appends, verify the entry in the actual removal directory.
    if (checkSelection) {
      const entry = await directory.getFileHandle(name);
      if (!await entry.isSameEntry(original) || await digest(await entry.getFile()) !== source.sha256) {
        throw new Error("Intake PDF changed; intake kept.");
      }
      checkSelection();
    }
    await directory.removeEntry(name);
    // Remove only empty ancestors, preserving the bank's import directory.
    for (let index = parents.length - 1; index > 0; index--) {
      const { parent, name } = parents[index];
      checkSelection?.();
      try { await parent.removeEntry(name); }
      catch (error) {
        if (error.name === "InvalidModificationError") break;
        if (error.name !== "NotFoundError") throw error;
      }
    }
  }
}
