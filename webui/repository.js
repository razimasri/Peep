// Filesystem publication only. Python supplies identified document paths.
import { digest } from "./ui.js";

function parts(path) {
  const result = path.split("/");
  if (result.some((part) => !part || part === "." || part === ".." || /[\\:\u0000]/.test(part))) throw new Error("Invalid repository path.");
  return result;
}

async function at(root, path, create = false) {
  const names = parts(path);
  const name = names.pop();
  for (const directory of names) root = await root.getDirectoryHandle(directory, { create });
  return root.getFileHandle(name, { create });
}

async function optional(root, path) {
  try { return await at(root, path); }
  catch (error) { if (error.name === "NotFoundError") return null; throw error; }
}

export async function publish(root, path, blob, sha256) {
  const handle = await at(root, path, true);
  const writer = await handle.createWritable({ mode: "exclusive" });
  try {
    const prior = await handle.getFile();
    if (prior.size) {
      if (await digest(prior) !== sha256) throw new Error("Repository collision: " + path);
      await writer.abort();
      return;
    }
    await writer.write(blob);
    await writer.close();
  } catch (error) { await writer.abort().catch(() => {}); throw error; }
  if (await digest(await handle.getFile()) !== sha256) throw new Error("Repository verification failed: " + path);
}

export async function sourcePath(root, preferred, sha256) {
  for (let number = 1; ; number++) {
    const extension = preferred.lastIndexOf(".") > preferred.lastIndexOf("/") ? preferred.lastIndexOf(".") : preferred.length;
    const path = number === 1 ? preferred : `${preferred.slice(0, extension)}-${number}${preferred.slice(extension)}`;
    const existing = await optional(root, path);
    if (existing && await digest(await existing.getFile()) !== sha256) continue;
    return path;
  }
}

export async function archiveImport(bank, documents, paper = null) {
  const root = await bank.handle.getDirectoryHandle("repository", { create: true });
  const intake = [];
  const files = [];
  for (const document of documents) {
    const bytes = await document.file.arrayBuffer();
    const stable = new File([bytes], document.name, { type: document.media_type ?? document.file.type ?? "application/octet-stream" });
    if (await digest(stable) !== document.sha256) throw new Error("Source changed before saving: " + document.name);
    const record = paper?.result.records.local_file.find((item) => item.sha256 === document.sha256);
    const preferred = record?.relative_path ?? document.repository_path ?? `unclassified/${document.sha256}/${document.name}`;
    const path = await sourceCopy(root, preferred, stable, document.sha256);
    intake.push({ path: document.intake_path, sha256: document.sha256, repositoryPath: path });
    document.file = stable; // A File backed by the deleted intake path is not durable.
    document.path = path;
    delete document.intake_path;
    if (record) record.relative_path = path;
    files.push({ path, sha256: document.sha256, original_filename: document.name,
      media_type: document.media_type, identification: document.identification, origins: document.origins ?? [] });
  }
  for (const asset of paper?.result.assets ?? []) {
    const blob = new Blob([Uint8Array.from(atob(asset.base64), (char) => char.charCodeAt(0))], { type: asset.media_type });
    const sha256 = await digest(blob);
    await publish(root, asset.path, blob, sha256);
    files.push({ path: asset.path, sha256 });
  }
  const manifest = new Blob([JSON.stringify({ version: 1, files,
    result: paper?.result ?? documents.find((source) => source.extraction_result)?.extraction_result ?? null }, null, 2)], { type: "application/json" });
export async function archiveManifest(bank, root, documents, paper, paths, assets) {
  const files = documents.map((doc) => ({ path: paths[doc.sha256], sha256: doc.sha256, original_filename: doc.name,
    media_type: doc.media_type, identification: doc.identification, origins: doc.origins ?? [] }));
  files.push(...assets);
  const intake = documents.map((doc) => ({ path: doc.intake_path, sha256: doc.sha256, repositoryPath: paths[doc.sha256] }));
  const manifest = new Blob([JSON.stringify({ version: 1, files, result: paper?.result ?? null }, null, 2)], { type: "application/json" });
  const manifestHash = await digest(manifest);
  // Content-addressed manifests retain previous runs instead of overwriting them.
  const manifestPath = `extractions/${documents[0].sha256}/${manifestHash}.json`;
  await publish(root, manifestPath, manifest, manifestHash);
  return async () => {
    // Called only after the library file replacement has committed.
    if (await digest(await (await at(root, manifestPath)).getFile()) !== manifestHash) throw new Error("Saved extraction manifest changed; intake kept.");
    for (const source of intake) {
      if (!source.path?.startsWith("import/")) continue;
      if (await digest(await (await at(root, source.repositoryPath)).getFile()) !== source.sha256) throw new Error("Repository PDF changed; intake kept.");
      const original = await optional(bank.handle, source.path);
      if (!original) continue;
      if (await digest(await original.getFile()) !== source.sha256) throw new Error("Intake PDF changed; intake kept.");
      const names = parts(source.path);
      const name = names.pop();
      let directory = bank.handle;
      for (const segment of names) directory = await directory.getDirectoryHandle(segment);
      await directory.removeEntry(name);
    }
  };
}
