import { ExtractionClient } from "./extraction-client.js";
import { readFileSnapshot } from "./file-snapshot.js";
import { checkSidecars, confirmJsPublication, libraryChanged, readLibrary, writeImage } from "./library-storage.js";
import { openSqlite } from "./peep-folders.js";
import { inspectOriginal, publishFigures, removeFigures } from "./repository.js";
import { digest } from "./ui.js";
import { checkRevisionActivation, revertActivation } from "./whiskers/reconciliation.js";

const reopenRequired = new WeakSet();

// Exclusive dry run only. Never accept a previous preflight as a save permit.
export function preflightJsRevision(bank, source, options = {}, signal) {
  return prepareRevision(bank, source, options, signal, false);
}

// Only a saved source enters this boundary. Display pins are sampled at
// reload, never used to alter the database's active revision pointers.
export function publishJsRevision(bank, source, options = {}, signal, visibleQuestion) {
  return prepareRevision(bank, source, options, signal, true, visibleQuestion);
}

// Explicit re-extraction: replace the saved result in one step. Shares the
// document lock with imports and maintenance, so it waits for its turn.
export function replaceJsRevision(bank, source, onPhase = () => {}) {
  onPhase("Waiting for the current update");
  return navigator.locks.request("peep-whiskers:" + bank.id, () =>
    prepareRevision(bank, source, {}, undefined, true, undefined, true, onPhase));
}

// Undo a replacement made in this session. Later unrelated changes are kept;
// a later change to the same paper makes the compare-and-set fail.
export function revertJsRevision(bank, proof) {
  const { id, dbHandle, dbDirectory } = bank;
  function checkOpen() {
    if (bank.closed || bank.id !== id || bank.dbHandle !== dbHandle) throw new Error("The library was closed or changed.");
    if (reopenRequired.has(bank)) throw new Error("Reopen the library before reverting.");
  }
  return navigator.locks.request("peep-whiskers:" + id, () => navigator.locks.request("peep-library:" + id, async () => {
    checkOpen();
    await checkSidecars(dbDirectory, dbHandle.name);
    const SQL = await openSqlite();
    const writer = await dbHandle.createWritable({ mode: "exclusive" });
    let saved;
    try {
      const baseline = await readLibrary(dbHandle);
      const baselineSha256 = await digest(baseline.bytes);
      const db = new SQL.Database(new Uint8Array(baseline.bytes));
      baseline.bytes = null;
      let image;
      try { revertActivation(db, proof); image = db.export(); } finally { db.close(); }
      saved = { baselineSha256, candidateSha256: await digest(image) };
      await writeImage(writer, image);
      image = null;
      await checkSidecars(dbDirectory, dbHandle.name);
      if (await libraryChanged(dbHandle, baseline.file, baselineSha256)) throw new Error("Library changed while reverting. Try again.");
      checkOpen();
    } catch (error) {
      await writer.abort().catch(() => {});
      throw error;
    }
    let published;
    try { published = await confirmJsPublication(writer, dbHandle, dbDirectory, saved); }
    catch (error) {
      if (error.name === "PublicationUnknown") reopenRequired.add(bank);
      throw error;
    }
    try {
      if (!await bank.reload(saved.candidateSha256, undefined, published)) throw new Error("Reload superseded.");
      return {};
    } catch (error) {
      reopenRequired.add(bank);
      return { warning: "Reverted. Reopen the library to refresh the view. " + error.message };
    }
  }));
}

async function prepareRevision(bank, source, options, signal, save, visibleQuestion, reviewed = false, onPhase = () => {}) {
  const { id, handle, dbHandle, dbDirectory, files } = bank;
  const { id: documentId, name, path, sha256, size } = source;
  if (!id || !handle || !dbHandle || !dbDirectory || !files || !documentId ||
      !name || !path || !sha256 || !size || source.kind !== "question_paper")
    throw new Error("A saved question paper and writable library are required.");
  function sameBank() {
    return !bank.closed && bank.id === id && bank.handle === handle && bank.files === files &&
      bank.dbHandle === dbHandle && bank.dbDirectory === dbDirectory;
  }
  function checkSelection() {
    signal?.throwIfAborted();
    if (save && reopenRequired.has(bank)) throw new Error("Reopen the library before publishing revisions.");
    if (!sameBank() || source.id !== documentId || source.name !== name || source.path !== path ||
        source.sha256 !== sha256 || source.size !== size || source.kind !== "question_paper")
      throw new Error("Selected library or source changed during re-extraction.");
  }
  onPhase("Reading the library");
  checkSelection();
  await checkSidecars(dbDirectory, dbHandle.name);
  const original = await readFileSnapshot(() => files.read("repository/" + path), "repository original");
  if (!original || original.size !== size || await digest(original) !== sha256)
    throw new Error("Repository original missing or changed.");
  // Handed to the worker, not copied. The worker's checks are bound to these
  // bytes by this hash, which is compared with the library again under the lock.
  const baseline = await readLibrary(dbHandle);
  const baselineSha256 = await digest(baseline.bytes);
  checkSelection();
  const client = new ExtractionClient();
  const cancel = () => client.cancel();
  signal?.addEventListener("abort", cancel, { once: true });
  let candidate;
  onPhase("Extracting");
  try {
    const file = new File([original], name);
    candidate = save ? await client.preparePrivateRevisionActivation(baseline.bytes, file, options, reviewed)
      : await client.preparePrivateRevision(baseline.bytes, file, options);
  } finally {
    baseline.bytes = null;
    signal?.removeEventListener("abort", cancel);
    client.cancel();
  }
  checkSelection();
  const proof = candidate.verification;
  if (save && !reviewed && candidate.extractionStatus !== "succeeded") {
    const error = new Error("Replacement requires successful extraction; previous content kept.");
    error.name = "RevisionHeld";
    throw error;
  }
  if (candidate.status !== (save ? "private_revision_activated" : "revision_candidate") ||
      candidate.documentId !== documentId || candidate.publication?.eligible !== false ||
      !proof?.existingSource || proof.sourceSha256 !== sha256 || proof.sourceSize !== size ||
      proof.sourcePath !== path || candidate.paths[sha256] !== path ||
      baselineSha256 !== proof.baselineSha256 || await digest(candidate.image) !== proof.candidateSha256)
    throw new Error("Revision candidate does not match the selected original.");

  async function checkLibrary() {
    checkSelection();
    await checkSidecars(dbDirectory, dbHandle.name);
    await inspectOriginal(await handle.getDirectoryHandle("repository"), path, sha256, true);
    if (await libraryChanged(dbHandle, baseline.file, proof.baselineSha256))
      throw new Error("Library changed; discard the revision candidate and retry.");
    await checkSidecars(dbDirectory, dbHandle.name);
    checkSelection();
  }
  onPhase("Saving");
  return navigator.locks.request("peep-library:" + id, signal ? { signal } : {}, async () => {
    checkSelection();
    const repository = await handle.getDirectoryHandle("repository");
    const writer = await dbHandle.createWritable({ mode: "exclusive" });
    try {
      await checkLibrary();
      if (!save) {
        const { bytes } = await readLibrary(dbHandle);
        if (await digest(bytes) !== proof.baselineSha256) throw new Error("Library changed; discard the revision candidate and retry.");
        checkRevisionActivation(await openSqlite(), bytes, candidate, source);
        await writer.abort();
        return { state: "checked_not_saved", verification: proof, publication: candidate.publication };
      }
      // The worker validated these exact candidate bytes against this exact
      // baseline, so matching both hashes makes repeating its checks redundant.
      await publishFigures(repository, candidate.figures);
      await writeImage(writer, candidate.image);
      candidate.image = null;
      if (await libraryChanged(dbHandle, baseline.file, proof.baselineSha256))
        throw new Error("Library changed; discard the revision candidate and retry.");
      await checkSidecars(dbDirectory, dbHandle.name);
      checkSelection();
    } catch (error) {
      await writer.abort().catch(() => {});
      throw error;
    }
    let published;
    try {
      published = await confirmJsPublication(writer, dbHandle, dbDirectory, proof);
    } catch (error) {
      if (error.name === "PublicationUnknown") reopenRequired.add(bank);
      throw error;
    }
    await removeFigures(repository, candidate.removedFigures).catch(() => {});
    const saved = { status: "saved", documentId, extractionStatus: candidate.extractionStatus,
      verification: proof, reloaded: false };
    try {
      if (!sameBank() || !await bank.reload(proof.candidateSha256, visibleQuestion, published) || !sameBank())
        throw new Error("Library closed, changed or reload superseded.");
      saved.reloaded = true;
    } catch (error) {
      reopenRequired.add(bank);
      saved.warning = "Revision saved. Reopen the library to refresh the view. " + (error?.message ?? String(error));
    }
    return saved;
  });
}
