import { stage, detail } from "./hosted-performance.js";
import { ExtractionClient } from "./extraction-client.js";
import { readFileSnapshot } from "./file-snapshot.js";
import { checkSidecars, commitLibrary } from "./library-storage.js";
import { inspectOriginal, publishFigures, removeFigures } from "./repository.js";
import { digest } from "./ui.js";

const reopenRequired = new WeakSet();

// Only a saved source enters this boundary. Display pins are sampled at
// reload, never used to alter the database's active revision pointers.
export function publishJsRevision(bank, source, options = {}, signal, visibleQuestion, client) {
  return prepareRevision(bank, source, options, signal, visibleQuestion, false, undefined, client);
}

// Explicit re-extraction: replace the saved result in one step. Shares the
// document lock with imports and maintenance, so it waits for its turn.
export function replaceJsRevision(bank, source, onPhase = () => {}) {
  onPhase("Waiting for the current update");
  return navigator.locks.request("peep-whiskers:" + bank.id, () =>
    prepareRevision(bank, source, {}, undefined, undefined, true, onPhase));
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
    const baseline = await dbHandle.getFile();
    const changes = await bank.prepareRevert(baseline, proof);
    let published;
    try { published = await commitLibrary(bank, baseline, changes, { after: checkOpen }); }
    catch (error) {
      if (error.name === "PublicationUnknown") reopenRequired.add(bank);
      throw error;
    }
    try {
      if (!await bank.reload(undefined, published)) throw new Error("Reload superseded.");
      return {};
    } catch (error) {
      reopenRequired.add(bank);
      return { warning: "Reverted. Reopen the library to refresh the view. " + error.message };
    }
  }));
}

async function prepareRevision(bank, source, options, signal, visibleQuestion, reviewed = false, onPhase = () => {}, pooled) {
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
    if (reopenRequired.has(bank)) throw new Error("Reopen the library before publishing revisions.");
    if (!sameBank() || source.id !== documentId || source.name !== name || source.path !== path ||
        source.sha256 !== sha256 || source.size !== size || source.kind !== "question_paper")
      throw new Error("Selected library or source changed during re-extraction.");
  }
  onPhase("Reading the library");
  checkSelection();
  await checkSidecars(dbDirectory, dbHandle.name);
  const original = await readFileSnapshot(() => files.read("repository/" + path), "repository original");
  if (!original) throw new Error("The original isn’t included in this library.");
  if (original.size !== size || await digest(original) !== sha256)
    throw new Error("The repository original has changed.");
  const baseline = await dbHandle.getFile();
  checkSelection();
  const client = pooled ?? new ExtractionClient();
  const cancel = () => client.cancel();
  signal?.addEventListener("abort", cancel, { once: true });
  let candidate;
  stage("candidate");
  onPhase("Extracting");
  try {
    const file = new File([original], name);
    candidate = await client.preparePrivateRevisionActivation(baseline, file, options, reviewed);
  } finally {
    signal?.removeEventListener("abort", cancel);
    if (!pooled) client.cancel();
  }
  detail(candidate.workerSteps);
  checkSelection();
  const proof = candidate.verification;
  if (!reviewed && candidate.extractionStatus !== "succeeded") {
    const error = new Error("Replacement requires successful extraction; previous content kept.");
    error.name = "RevisionHeld";
    throw error;
  }
  if (candidate.status !== "private_revision_activated" ||
      candidate.documentId !== documentId || candidate.publication?.eligible !== false ||
      !proof?.existingSource || proof.sourceSha256 !== sha256 || proof.sourceSize !== size ||
      proof.sourcePath !== path || candidate.paths[sha256] !== path ||
      !candidate.changes?.ranges.length)
    throw new Error("Revision candidate does not match the selected original.");

  onPhase("Saving");
  return navigator.locks.request("peep-library:" + id, signal ? { signal } : {}, async () => {
    checkSelection();
    const repository = await handle.getDirectoryHandle("repository");
    let published;
    try {
      // The worker checked these pages against this exact file.
      published = await commitLibrary(bank, baseline, candidate.changes, {
        async before() {
          checkSelection();
          await inspectOriginal(repository, path, sha256, true);
          await publishFigures(repository, candidate.figures);
        },
        after: checkSelection,
      });
    } catch (error) {
      if (error.name === "PublicationUnknown") reopenRequired.add(bank);
      throw error;
    }
    stage("cleanup");
    await removeFigures(repository, candidate.removedFigures).catch(error => console.warn("Could not remove obsolete figures.", error));
    const saved = { status: "saved", documentId, extractionStatus: candidate.extractionStatus,
      verification: proof, reloaded: false };
    try {
      stage("reload");
      if (!sameBank() || !await bank.reload(visibleQuestion, published, { documents: [documentId] }) || !sameBank())
        throw new Error("Library closed, changed or reload superseded.");
      saved.reloaded = true;
    } catch (error) {
      reopenRequired.add(bank);
      saved.warning = "Revision saved. Reopen the library to refresh the view. " + (error?.message ?? String(error));
    }
    return saved;
  });
}
