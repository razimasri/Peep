import { cleanupIntake, cleanupSelectedIntake, inspectOriginal, publish, removeSource, sourcePath } from "./repository.js";
import { digest } from "./ui.js";
import { originalSnapshot } from "./bank-files.js";
import { readFileSnapshot } from "./file-snapshot.js";
import { ExtractionClient } from "./extraction-client.js";

// SQLite has no VFS for a teacher-selected directory. Hold the replacement
// stream while preparing against the current file; close is the commit point.
export async function checkSidecars(directory, name) {
  for (const suffix of ["-wal", "-journal", "-shm"]) {
    try { await directory.getFileHandle(name + suffix); }
    catch (error) { if (error.name === "NotFoundError") continue; throw error; }
    throw new Error("Close the library in the other application and let SQLite finish recovery before reopening it.");
  }
}

// A diagnostic candidate is never a save permit. Only the explicit writer
// creates its own JS client; it accepts neither a candidate nor a transport.
export function preflightPrivateAppend(bank, client, source, options = {}, signal) {
  return initialAppend(bank, client, source, options, signal, false);
}

export async function publishInitialJsAppend(bank, source, options = {}, signal) {
  const client = new ExtractionClient(undefined, { engine: "javascript" });
  const cancel = () => client.cancel();
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    return await initialAppend(bank, client, source, options, signal, true);
  } finally {
    signal?.removeEventListener("abort", cancel);
    client.cancel();
  }
}

async function initialAppend(bank, client, source, options, signal, save) {
  signal?.throwIfAborted();
  const { dbHandle, dbDirectory, handle, id } = bank;
  const { file, sha256, intake_path: intakePath } = source;
  const files = bank.files;
  if (!dbHandle || !handle || !file || !sha256) throw new Error("Bank and identified original required.");
  async function stagedOriginal() {
    if (!intakePath.startsWith("import/")) throw new Error("Invalid intake path.");
    const snapshot = await readFileSnapshot(() => files.read(intakePath), "intake PDF " + intakePath);
    if (!snapshot) throw new Error("Intake PDF missing: " + intakePath);
    if (await digest(snapshot) !== sha256) throw new Error("Intake PDF changed: " + intakePath);
    return new File([snapshot], file.name, { type: snapshot.type });
  }
  function sameBank() {
    return !bank.closed && bank.handle === handle && bank.dbHandle === dbHandle &&
      bank.dbDirectory === dbDirectory && bank.id === id && bank.files === files;
  }
  function checkSelection() {
    signal?.throwIfAborted();
    if (!sameBank() || source.intake_path !== intakePath ||
        source.file !== file || source.sha256 !== sha256) {
      throw new Error("Selected library or original changed during preparation.");
    }
  }
  checkSelection();
  await checkSidecars(dbDirectory, dbHandle.name);
  const bytes = await readFileSnapshot(() => dbHandle.getFile(), "library database", { bytes: true });
  signal?.throwIfAborted();
  const input = intakePath != null ? await stagedOriginal() : file;
  checkSelection();
  const candidate = await client.preparePrivateAppend(bytes, input, options);
  signal?.throwIfAborted();
  const proof = candidate.verification;
  if (candidate.status !== "candidate" || candidate.publication?.eligible !== false ||
      !proof || proof.sourceSha256 !== sha256 || proof.sourceSize !== input.size ||
      proof.sourcePath !== candidate.paths[sha256] || proof.candidateSha256 !== await digest(candidate.image)) {
    throw new Error("Candidate or original does not match the prepared append.");
  }
  const databaseHash = async () => digest(await readFileSnapshot(() => dbHandle.getFile(), "library database"));
  async function recheck() {
    checkSelection();
    await checkSidecars(dbDirectory, dbHandle.name);
    if (intakePath != null) await stagedOriginal();
    else if (await digest(file) !== sha256) throw new Error("Original PDF changed during preparation.");
    if (await databaseHash() !== proof.baselineSha256) throw new Error("Library changed; discard the candidate and retry.");
    await checkSidecars(dbDirectory, dbHandle.name);
    checkSelection();
  }
  const lock = "peep-library:" + id;
  return navigator.locks.request(lock, signal ? { signal } : {}, async () => {
    checkSelection();
    const repository = await handle.getDirectoryHandle("repository");
    const inspect = (required) => inspectOriginal(repository, proof.sourcePath, sha256, required);
    if (!save) {
      const original = await inspect(proof.existingSource);
      await recheck();
      return { ...candidate, preflight: { original, state: "checked_not_saved" } };
    }

    const writer = await dbHandle.createWritable({ mode: "exclusive" });
    try {
      await recheck();
      if (await inspect(proof.existingSource) === "requires_copy") {
        checkSelection();
        await publish(repository, proof.sourcePath, input, sha256);
      }
      checkSelection();
      await writer.write(candidate.image);
      await inspect(true);
      await recheck();
      checkSelection();
    } catch (error) {
      await writer.abort().catch(() => {});
      throw error;
    }

    await confirmJsPublication(writer, dbHandle, dbDirectory, proof);
    const saved = { status: "saved", documentId: candidate.documentId, extractionStatus: candidate.extractionStatus,
      verification: proof, reloaded: false };
    try {
      if (!sameBank() || !await bank.reload(proof.candidateSha256) || !sameBank()) {
        throw new Error("Library closed, changed or reload superseded.");
      }
      saved.reloaded = true;
      checkSelection();
      const stored = await files.read("repository/" + proof.sourcePath);
      if (!stored || await digest(stored) !== sha256) throw new Error("Stored PDF changed.");
      checkSelection();
      bank.matches.set(sha256, stored);
      await cleanupSelectedIntake({ handle }, path => files.read("repository/" + path),
        [{ sha256, intake_path: intakePath }], candidate.paths, checkSelection);
    } catch (error) {
      saved.warning = "Library saved. " + (saved.reloaded ? "" : "Reopen the library to refresh the view. ") +
        "Intake cleanup incomplete: " + (error?.message ?? String(error));
    }
    return saved;
  });
}

// Called under the library lock after final checks. Once close starts even
// cancellation or a rejected close must be resolved against the saved file.
export async function confirmJsPublication(writer, dbHandle, dbDirectory, proof) {
  let closeError;
  try { await writer.close(); }
  catch (error) {
    closeError = error;
    await writer.abort().catch(() => {});
  }
  function unknownOutcome(cause) {
    const error = new Error("Save outcome unknown. Reopen the library before retrying.", { cause });
    error.name = "PublicationUnknown";
    return error;
  }
  let current;
  try {
    current = await digest(await readFileSnapshot(() => dbHandle.getFile(), "library database"));
    await checkSidecars(dbDirectory, dbHandle.name);
  } catch (cause) {
    throw unknownOutcome(cause);
  }
  if (current !== proof.candidateSha256) {
    if (closeError && current === proof.baselineSha256) throw closeError;
    throw unknownOutcome(closeError);
  }
}

export async function publishImport(bank, source, paper, scheme, cancelled = () => false, containers = [], priorRecords = null, maintenance = null, failure = null) {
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
  const result = paper?.result ?? source.extraction_result;
  if (result) {
    if (result.publication?.eligible === false) {
      throw new Error(result.publication.reason || "This diagnostic extraction cannot be published.");
    }
    if (result?.api_version !== 1 || !["succeeded", "needs_review"].includes(result.status) ||
        result.source_sha256 !== source.sha256 || !result.records?.document?.length) {
      throw new Error("This stored extraction cannot be published. Its original browser record has been kept.");
    }
    for (const asset of result.assets) {
      const blob = new Blob([Uint8Array.from(atob(asset.base64), (c) => c.charCodeAt(0))]);
      const sha256 = await digest(blob);
      blobs.set(sha256, blob);
    }
    for (const file of result.records.local_file) {
      if (!blobs.has(file.sha256)) {
        const existing = bank.documents.find(doc => doc.sha256 === file.sha256);
        const original = existing && await originalSnapshot(bank, existing);
        if (original && await digest(original) === file.sha256) {
          blobs.set(file.sha256, original);
          sources.push({ sha256: existing.sha256, relative_path: existing.path, media_type: existing.media_type,
            byte_count: original.size, name: existing.name, kind: existing.kind, intake: {} });
        }
      }
      if (blobs.get(file.sha256)?.size !== file.byte_count) throw new Error("Missing or damaged extraction file: " + file.relative_path);
    }
  }

  return navigator.locks.request("peep-library:" + bank.id, async () => {
    const handle = bank.dbHandle;
    await checkSidecars(bank.dbDirectory, handle.name);
    let stage = 'opening the library for saving';
    let writer;
    try {
      writer = await handle.createWritable({ mode: "exclusive" });
      stage = 'reading the library before saving';
      const bytes = await readFileSnapshot(() => handle.getFile(), 'library database', { bytes: true });
      const baseline = await digest(bytes);
      const repository = await bank.handle.getDirectoryHandle("repository", { create: true });
      stage = 'checking repository paths';
      for (const item of sources) {
        const preferred = result?.records.local_file.find(row => row.sha256 === item.sha256)?.relative_path ?? item.relative_path;
        item.relative_path = await sourcePath(repository, preferred, item.sha256);
      }
      const file_blobs = {};
      const sourceHashes = new Set(sources.map(item => item.sha256));
      for (const [sha256, blob] of blobs) {
        if (sourceHashes.has(sha256)) continue;
        const contents = new Uint8Array(await blob.arrayBuffer());
        let binary = "";
        for (let offset = 0; offset < contents.length; offset += 32768)
          binary += String.fromCharCode(...contents.subarray(offset, offset + 32768));
        file_blobs[sha256] = btoa(binary);
      }
      stage = 'preparing the library update';
      const { image, paths } = await bank.databaseClient.prepareLibrary(bytes, {
        records: result?.records ?? null, prior_records: priorRecords, record_times: result?.record_times ?? null, sources, maintenance, failure, file_blobs,
      }, baseline);
      for (const sha256 of sourceHashes) {
        if (cancelled()) throw new Error("Save cancelled.");
        stage = `checking or saving repository file ${paths[sha256]}`;
        await publish(repository, paths[sha256], blobs.get(sha256), sha256);
      }
      const expected = await digest(image);
      stage = 'writing the library update';
      await writer.write(image);
      stage = 'checking the library before publication';
      await checkSidecars(bank.dbDirectory, handle.name);
      if (await digest(await readFileSnapshot(() => handle.getFile(), 'library database')) !== baseline) throw new Error("Library changed during saving. Reopen it and retry.");
      if (cancelled()) throw new Error("Save cancelled.");
      stage = 'publishing the library update';
      let closeError;
      try { await writer.close(); }
      catch (error) {
        closeError = error;
        await writer.abort().catch(() => {});
        await checkSidecars(bank.dbDirectory, handle.name);
      }
      writer = null;
      const current = await digest(await readFileSnapshot(() => handle.getFile(), 'saved library database'));
      if (current !== expected) {
        if (closeError && current === baseline) throw closeError;
        throw new Error("Could not confirm the saved library. Reopen it before retrying.", { cause: closeError });
      }
      try { await bank.reload(); }
      catch (error) {
        return " Library saved. Reopen it to refresh the view. Intake cleanup pending. " + error.message;
      }
      for (const item of documents) {
        const stored = await bank.files.repositoryFile(paths[item.sha256]).catch(() => null);
        if (stored) bank.matches.set(item.sha256, stored);
      }
      // A failed extraction must leave every staged source in the intake folder,
      // even when its source and failure diagnostics were saved successfully.
      if (failure) return "";
      try { await cleanupIntake(bank, path => bank.files.repositoryFile(path), documents, paths); return ""; }
      catch (error) { return " Intake cleanup pending: " + error.message; }
    } catch (error) {
      await writer?.abort().catch(() => {});
      if (['InvalidStateError', 'NotReadableError'].includes(error.name)) {
        throw new Error(`${stage}: ${error.name}: ${error.message}`, { cause: error });
      }
      throw error;
    }
  });
}

export async function publishRemovedDocuments(bank, keepId, removeIds, hashes) {
    if (!bank.dbHandle || await bank.handle.queryPermission({ mode: "readwrite" }) !== "granted") {
        throw new Error("Write access is required. Reopen the library and allow changes, then retry.");
    }
    return navigator.locks.request("peep-library:" + bank.id, async () => {
        await checkSidecars(bank.dbDirectory, bank.dbHandle.name);
        let writer;
        let stage = "opening the library for source removal";
        try {
            writer = await bank.dbHandle.createWritable({ mode: "exclusive" });
            stage = "reading the library before source removal";
            const bytes = await readFileSnapshot(() => bank.dbHandle.getFile(), "library database", { bytes: true });
            const baseline = await digest(bytes);
            stage = "preparing source removal";
            const { image, paths } = await bank.databaseClient.prepareLibrary(bytes, {
                remove_documents: { keepId, removeIds, hashes },
            }, baseline);
            const expected = await digest(image);
            stage = "writing source removal";
            await writer.write(image);
            stage = "checking the library before source removal";
            await checkSidecars(bank.dbDirectory, bank.dbHandle.name);
            if (await digest(await readFileSnapshot(() => bank.dbHandle.getFile(), "library database")) !== baseline) {
                throw new Error("Library changed during source removal. Reopen it and retry.");
            }
            stage = "publishing source removal";
            await writer.close();
            writer = null;
            if (await digest(await readFileSnapshot(() => bank.dbHandle.getFile(), "saved library database")) !== expected) {
                throw new Error("Could not verify source removal.");
            }
            await bank.reload();
            const repository = await bank.handle.getDirectoryHandle("repository");
            for (const [sha256, path] of Object.entries(paths)) {
                const file = await bank.files.repositoryFile(path);
                if (file && await digest(file) === sha256) await removeSource(repository, path);
            }
        } catch (error) {
            await writer?.abort().catch(() => {});
            throw error;
        }
    });
}

// A checkpoint usually changes just a few SQLite pages. Coalesce adjacent
// changed ranges in the exclusive staged copy. A transferred baseline or
// unsupported stream falls back to replacing the entire image.
async function writeCheckpoint(writer, bytes, image) {
  if (!bytes.byteLength || !writer.seek || !writer.truncate || bytes.byteLength !== image.byteLength) {
    await writer.write(image);
    if (writer.truncate) await writer.truncate(image.byteLength);
    return;
  }
  const old = new Uint32Array(bytes);
  const next = new Uint32Array(image.buffer, image.byteOffset, image.byteLength / 4);
  const chunk = 16384;
  let start = -1;
  for (let i = 0; i < old.length; i += chunk) {
    const end = Math.min(i + chunk, old.length);
    let j = i;
    while (j < end && old[j] === next[j]) j++;
    if (j < end && start < 0) start = i;
    if (start >= 0 && (j === end || end === old.length)) {
      await writer.seek(start * 4);
      await writer.write(image.subarray(start * 4, (j === end ? i : end) * 4));
      start = -1;
    }
  }
}

// Checkpoints use the same lock, private image preparation and verified commit
// as imports. A failed extraction never publishes replacement content.
export async function publishMaintenanceState(bank, candidate, state, message = "") {
  return navigator.locks.request("peep-library:" + bank.id, async () => {
    async function inspectPublished(description) {
      let file;
      const snapshot = await readFileSnapshot(async () => {
        file = await bank.dbHandle.getFile();
        return file;
      }, description);
      return { file, hash: await digest(snapshot) };
    }
    for (let attempt = 0; ; attempt++) {
      await checkSidecars(bank.dbDirectory, bank.dbHandle.name);
      let stage = 'opening the library for a maintenance checkpoint';
      let writer, baseline, expected;
      try {
        writer = await bank.dbHandle.createWritable({ mode: "exclusive", keepExistingData: true });
        stage = 'reading the library for a maintenance checkpoint';
        const bytes = await readFileSnapshot(() => bank.dbHandle.getFile(), 'library database', { bytes: true });
        baseline = await digest(bytes);
        stage = 'preparing a maintenance checkpoint';
        const { image } = await bank.databaseClient.prepareLibrary(bytes, state === 'align'
          ? { maintenance_alignment: candidate } : { maintenance_failure: { candidate, state, message } }, baseline);
        expected = await digest(image);
        stage = 'writing a maintenance checkpoint';
        await writeCheckpoint(writer, bytes, image);
        stage = 'checking the library before the maintenance checkpoint';
        await checkSidecars(bank.dbDirectory, bank.dbHandle.name);
        if (await digest(await readFileSnapshot(() => bank.dbHandle.getFile(), 'library database')) !== baseline) throw new Error("Library changed during maintenance checkpoint.");
        stage = 'publishing a maintenance checkpoint';
        await writer.close();
        stage = 'verifying the maintenance checkpoint';
        const published = await inspectPublished('saved library database');
        if (published.hash !== expected) throw new Error("Could not verify maintenance checkpoint.");
        bank.updateSnapshot(published.file);
        return;
      } catch (error) {
        await writer?.abort().catch(() => {});
        if (stage === 'publishing a maintenance checkpoint' && error.name === 'InvalidStateError') {
          // A failed close can have an uncertain outcome. Verify before retrying;
          // never overwrite a different database or skip the publisher checks.
          await checkSidecars(bank.dbDirectory, bank.dbHandle.name);
          const published = await inspectPublished('library database after checkpoint failure');
          if (published.hash === expected) {
            bank.updateSnapshot(published.file);
            return;
          }
          if (published.hash !== baseline) throw new Error('Library changed while publishing a maintenance checkpoint. Reopen it before retrying.', { cause: error });
          if (attempt < 2) {
            await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)));
            continue;
          }
        }
        if (['InvalidStateError', 'NotReadableError'].includes(error.name)) {
          const failure = new Error(`${stage}: ${error.name}: ${error.message}${stage === 'publishing a maintenance checkpoint' ? ' The database was not changed; the browser could not publish the checkpoint after three attempts.' : ''}`, { cause: error });
          failure.checkpointUnavailable = true;
          throw failure;
        }
        throw error;
      }
    }
  });
}
