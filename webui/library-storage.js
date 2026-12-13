import { digest } from "./ui.js";

// SQLite has no VFS for a teacher-selected directory. Hold the replacement
// stream while preparing against the current file; close is the commit point.
export async function checkSidecars(directory, name) {
  for (const suffix of ["-wal", "-journal", "-shm"]) {
    try { await directory.getFileHandle(name + suffix); }
    catch (error) { if (error.name === "NotFoundError") continue; throw error; }
    throw new Error("Close the library in the other application and let SQLite finish recovery before reopening it.");
  }
}

async function storeFile(root, path, file, expected) {
  const parts = path.split("/");
  if (parts.some((part) => !part || part === ".." || part === "." || /[\\:\u0000]/.test(part))) {
    throw new Error("Invalid repository path.");
  }
  const name = parts.pop();
  for (const part of parts) root = await root.getDirectoryHandle(part, { create: true });
  const target = await root.getFileHandle(name, { create: true });
  const writer = await target.createWritable({ mode: "exclusive" });
  try {
    const prior = await target.getFile();
    if (prior.size > 0) {
      if (await digest(prior) !== expected) throw new Error("A different file already exists at " + path);
      await writer.abort();
      return;
    }
    await writer.write(file);
    await writer.close();
  } catch (error) {
    await writer.abort().catch(() => {});
    throw error;
  }
  if (await digest(await target.getFile()) !== expected) throw new Error("Could not verify " + path);
}

export async function publishImport(bank, client, source, paper, scheme, cancelled = () => false) {
  if (!bank.dbHandle || await bank.handle.queryPermission({ mode: "readwrite" }) !== "granted") {
    throw new Error("Write access is required. Reopen the library and allow changes, then retry.");
  }
  const blobs = new Map();
  const sources = [];
  for (const item of [source, scheme].filter(Boolean)) {
    if (!item.file || await digest(item.file) !== item.sha256) throw new Error("Original unavailable or changed: " + item.name);
    blobs.set(item.sha256, item.file);
    sources.push({ sha256: item.sha256, relative_path: `originals/${item.sha256}/${item.name}`,
      media_type: "application/pdf", byte_count: item.file.size, name: item.name, kind: item.kind,
      intake: { papers: item.papers ?? [], series: item.series ?? [], origins: item.origins ?? [] } });
  }
  let snapshot = null;
  const result = paper?.result;
  if (paper) {
    if (result?.api_version !== 1 || !["succeeded", "needs_review"].includes(result.status) ||
        result.source_sha256 !== source.sha256 || !result.records?.question?.length) {
      throw new Error("This stored extraction cannot be published. Its original browser record has been kept.");
    }
    for (const asset of result.assets) {
      const blob = new Blob([Uint8Array.from(atob(asset.base64), (c) => c.charCodeAt(0))]);
      blobs.set(await digest(blob), blob);
    }
    for (const file of result.records.local_file) {
      if (blobs.get(file.sha256)?.size !== file.byte_count) throw new Error("Missing or damaged extraction file: " + file.relative_path);
    }
    const raw = new Blob([JSON.stringify(result)], { type: "application/json" });
    const sha256 = await digest(raw);
    blobs.set(sha256, raw);
    snapshot = { sha256, relative_path: `extractions/${sha256}.json`, media_type: raw.type, byte_count: raw.size };
  }

  return navigator.locks.request("peep-library:" + bank.id, async () => {
    const handle = bank.dbHandle;
    await checkSidecars(bank.dbDirectory, handle.name);
    const writer = await handle.createWritable({ mode: "exclusive" });
    try {
      const original = await handle.getFile();
      const bytes = await original.arrayBuffer();
      const baseline = await digest(new Blob([bytes]));
      const { image, paths } = await client.prepareLibrary(bytes, {
        records: result?.records ?? null, record_times: result?.record_times ?? null, sources, snapshot,
      });
      const repository = await bank.handle.getDirectoryHandle("repository", { create: true });
      for (const [sha256, path] of Object.entries(paths)) {
        if (cancelled()) throw new Error("Save cancelled.");
        await storeFile(repository, path, blobs.get(sha256), sha256);
      }
      const expected = await digest(new Blob([image]));
      await writer.write(image);
      await checkSidecars(bank.dbDirectory, handle.name);
      if (await digest(await handle.getFile()) !== baseline) throw new Error("Library changed during saving. Reopen it and retry.");
      if (cancelled()) throw new Error("Save cancelled.");
      await writer.close();
      if (await digest(await handle.getFile()) !== expected) throw new Error("Could not confirm the saved library. Reopen it before retrying.");
      for (const item of [source, scheme].filter(Boolean)) {
        const stored = await bank.files.repositoryFile(paths[item.sha256]).catch(() => null);
        if (stored) bank.matches.set(item.sha256, stored);
      }
    } catch (error) {
      await writer.abort().catch(() => {});
      throw error;
    }
  });
}
