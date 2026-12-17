import { cleanupSelectedIntake, inspectOriginal, publish, publishFigures } from "./repository.js";
import { digest } from "./ui.js";
import { readFileSnapshot } from "./file-snapshot.js";
import { ExtractionClient } from "./extraction-client.js";
import { openSqlite } from "./peep-folders.js";
import { recordFailure } from "./whiskers/maintenance.js";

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
  const client = new ExtractionClient();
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
  const baseline = await readLibrary(dbHandle);
  signal?.throwIfAborted();
  const input = intakePath != null ? await stagedOriginal() : file;
  checkSelection();
  const candidate = await client.preparePrivateAppend(baseline.bytes, input, options);
  baseline.bytes = null;
  signal?.throwIfAborted();
  const proof = candidate.verification;
  if (candidate.status !== "candidate" || candidate.publication?.eligible !== false ||
      !proof || proof.sourceSha256 !== sha256 || proof.sourceSize !== input.size ||
      proof.sourcePath !== candidate.paths[sha256] || proof.candidateSha256 !== await digest(candidate.image)) {
    throw new Error("Candidate or original does not match the prepared append.");
  }
  async function recheck() {
    checkSelection();
    await checkSidecars(dbDirectory, dbHandle.name);
    if (intakePath != null) await stagedOriginal();
    else if (await digest(file) !== sha256) throw new Error("Original PDF changed during preparation.");
    if (await libraryChanged(dbHandle, baseline.file, proof.baselineSha256)) throw new Error("Library changed; discard the candidate and retry.");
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
      await publishFigures(repository, candidate.figures);
      await writeImage(writer, candidate.image);
      candidate.image = null;
      await inspect(true);
      await recheck();
      checkSelection();
    } catch (error) {
      await writer.abort().catch(() => {});
      throw error;
    }

    const published = await confirmJsPublication(writer, dbHandle, dbDirectory, proof);
    const saved = { status: "saved", documentId: candidate.documentId, extractionStatus: candidate.extractionStatus,
      verification: proof, reloaded: false };
    try {
      if (!sameBank() || !await bank.reload(proof.candidateSha256, undefined, published) || !sameBank()) {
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

export async function readLibrary(dbHandle) {
  let file;
  const bytes = await readFileSnapshot(async () => (file = await dbHandle.getFile()), "library database", { bytes: true });
  return { file, bytes };
}

// before: the file whose bytes were hashed. Read it all again only if its size
// or modification time has moved, as a sync client can do.
export async function libraryChanged(dbHandle, before, sha256) {
  const now = await dbHandle.getFile();
  if (now.size === before.size && now.lastModified === before.lastModified) return false;
  return await digest((await readLibrary(dbHandle)).bytes) !== sha256;
}

// In pieces, so the browser does not buffer a second copy of the library.
export async function writeImage(writer, image) {
  for (let start = 0; start < image.length; start += 33554432)
    await writer.write(image.subarray(start, start + 33554432));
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
  let current, file, bytes;
  try {
    bytes = await readFileSnapshot(async () => (file = await dbHandle.getFile()), "library database", { bytes: true });
    current = await digest(bytes);
    await checkSidecars(dbDirectory, dbHandle.name);
  } catch (cause) {
    throw unknownOutcome(cause);
  }
  if (current !== proof.candidateSha256) {
    if (closeError && current === proof.baselineSha256) throw closeError;
    throw unknownOutcome(closeError);
  }
  return { file, bytes };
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
export async function publishMaintenanceFailure(bank, candidate, message) {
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
        const SQL = await openSqlite();
        const db = new SQL.Database(new Uint8Array(bytes));
        let image;
        try {
          db.run("PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF; BEGIN IMMEDIATE");
          recordFailure(db, candidate, message);
          if (db.exec("PRAGMA foreign_key_check").length) throw new Error("Maintenance checkpoint failed foreign-key validation.");
          db.run("COMMIT");
          image = db.export();
        } finally { db.close(); }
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
          throw new Error(`${stage}: ${error.name}: ${error.message}${stage === 'publishing a maintenance checkpoint' ? ' The database was not changed; the browser could not publish the checkpoint after three attempts.' : ''}`, { cause: error });
        }
        throw error;
      }
    }
  });
}
