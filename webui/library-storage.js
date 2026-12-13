import { archiveManifest, publish, sourcePath } from "./repository.js";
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

export async function publishImport(bank, client, source, paper, scheme, cancelled = () => false, containers = [], priorRecords = null, maintenance = null) {
  if (!bank.dbHandle || await bank.handle.queryPermission({ mode: "readwrite" }) !== "granted") {
    throw new Error("Write access is required. Reopen the library and allow changes, then retry.");
  }
  const blobs = new Map();
  const sources = [];
  const documents = [source, scheme, ...containers].filter(Boolean);
  for (const item of documents) {
    if (!item.file || await digest(item.file) !== item.sha256) throw new Error("Original unavailable or changed: " + item.name);
    blobs.set(item.sha256, item.file);
    sources.push({ sha256: item.sha256, relative_path: item.repository_path ?? `unclassified/${item.sha256}/${item.name}`,
      identification: item.identification, media_type: item.media_type || item.file.type || "application/pdf", byte_count: item.file.size, name: item.name, kind: item.kind,
      intake: { papers: item.papers ?? [], series: item.series ?? [], origins: item.origins ?? [] } });
  }
  let snapshot = null;
  const assets = [];
  const result = paper?.result ?? source.extraction_result;
  if (result) {
    if (result?.api_version !== 1 || !["succeeded", "needs_review"].includes(result.status) ||
        result.source_sha256 !== source.sha256 || !result.records?.document?.length) {
      throw new Error("This stored extraction cannot be published. Its original browser record has been kept.");
    }
    for (const asset of result.assets) {
      const blob = new Blob([Uint8Array.from(atob(asset.base64), (c) => c.charCodeAt(0))]);
      const sha256 = await digest(blob);
      blobs.set(sha256, blob);
      assets.push({ sha256, path: asset.path });
    }
    for (const file of result.records.local_file) {
      if (!blobs.has(file.sha256)) {
        const existing = bank.documents.find(doc => doc.sha256 === file.sha256);
        const original = existing && (bank.matches.get(file.sha256) ?? await bank.files.repositoryFile(existing.path));
        if (original && await digest(original) === file.sha256) {
          blobs.set(file.sha256, original);
          sources.push({ sha256: existing.sha256, relative_path: existing.path, media_type: existing.media_type,
            byte_count: original.size, name: existing.name, kind: existing.kind, intake: {} });
        }
      }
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
      const repository = await bank.handle.getDirectoryHandle("repository", { create: true });
      for (const item of sources) {
        const preferred = result?.records.local_file.find((row) => row.sha256 === item.sha256)?.relative_path ?? item.relative_path;
        item.relative_path = await sourcePath(repository, preferred, item.sha256);
      }
      const { image, paths } = await client.prepareLibrary(bytes, {
        records: result?.records ?? null, prior_records: priorRecords, record_times: result?.record_times ?? null, sources, snapshot, maintenance,
      });
      for (const [sha256, path] of Object.entries(paths)) {
        if (cancelled()) throw new Error("Save cancelled.");
        await publish(repository, path, blobs.get(sha256), sha256);
      }
      const cleanup = await archiveManifest(bank, repository, documents, result ? { result } : null, paths,
        assets.map(({sha256}) => ({sha256, path: paths[sha256]})));
      const expected = await digest(new Blob([image]));
      await writer.write(image);
      await checkSidecars(bank.dbDirectory, handle.name);
      if (await digest(await handle.getFile()) !== baseline) throw new Error("Library changed during saving. Reopen it and retry.");
      if (cancelled()) throw new Error("Save cancelled.");
      await writer.close();
      if (await digest(await handle.getFile()) !== expected) throw new Error("Could not confirm the saved library. Reopen it before retrying.");
      for (const item of documents) {
        const stored = await bank.files.repositoryFile(paths[item.sha256]).catch(() => null);
        if (stored) bank.matches.set(item.sha256, stored);
      }
      try { await cleanup(); return ""; }
      catch (error) { return " Intake cleanup pending: " + error.message; }
    } catch (error) {
      await writer.abort().catch(() => {});
      throw error;
    }
  });
}

// Checkpoints use the same lock, private image preparation and verified commit
// as imports. A failed extraction never publishes replacement content.
export async function publishMaintenanceState(bank, client, candidate, state, message = "") {
  return navigator.locks.request("peep-library:" + bank.id, async () => {
    await checkSidecars(bank.dbDirectory, bank.dbHandle.name);
    const writer = await bank.dbHandle.createWritable({ mode: "exclusive" });
    try {
      const bytes = await (await bank.dbHandle.getFile()).arrayBuffer();
      const baseline = await digest(new Blob([bytes]));
      const { image } = await client.prepareLibrary(bytes, state === 'align'
        ? { maintenance_alignment: candidate } : { maintenance_failure: { candidate, state, message } });
      await writer.write(image);
      await checkSidecars(bank.dbDirectory, bank.dbHandle.name);
      if (await digest(await bank.dbHandle.getFile()) !== baseline) throw new Error("Library changed during maintenance checkpoint.");
      await writer.close();
      if (await digest(await bank.dbHandle.getFile()) !== await digest(new Blob([image]))) throw new Error("Could not verify maintenance checkpoint.");
    } catch (error) { await writer.abort().catch(() => {}); throw error; }
  });
}
