import { ExtractionClient } from "./extraction-client.js";
import { readFileSnapshot } from "./file-snapshot.js";
import { checkSidecars, confirmJsPublication } from "./library-storage.js";
import { openSqlite } from "./peep-folders.js";
import { inspectOriginal } from "./repository.js";
import { digest } from "./ui.js";
import { checkActivatedRevision, checkRevisionActivation } from "./whiskers/reconciliation.js";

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

async function prepareRevision(bank, source, options, signal, save, visibleQuestion) {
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
  const readBank = () => readFileSnapshot(() => dbHandle.getFile(), "library database", { bytes: true });
  checkSelection();
  await checkSidecars(dbDirectory, dbHandle.name);
  const original = await readFileSnapshot(() => files.read("repository/" + path), "repository original");
  if (!original || original.size !== size || await digest(original) !== sha256)
    throw new Error("Repository original missing or changed.");
  const baseline = await readBank();
  checkSelection();
  const client = new ExtractionClient(undefined, { engine: "javascript" });
  const cancel = () => client.cancel();
  signal?.addEventListener("abort", cancel, { once: true });
  let candidate;
  try {
    const file = new File([original], name);
    candidate = save ? await client.preparePrivateRevisionActivation(baseline, file, options)
      : await client.preparePrivateRevision(baseline, file, options);
  } finally {
    signal?.removeEventListener("abort", cancel);
    client.cancel();
  }
  checkSelection();
  const proof = candidate.verification;
  if (save && candidate.extractionStatus !== "succeeded") {
    const error = new Error("Replacement requires successful extraction; previous content kept.");
    error.name = "RevisionHeld";
    throw error;
  }
  if (candidate.status !== (save ? "private_revision_activated" : "revision_candidate") ||
      candidate.documentId !== documentId || candidate.publication?.eligible !== false ||
      !proof?.existingSource || proof.sourceSha256 !== sha256 || proof.sourceSize !== size ||
      proof.sourcePath !== path || candidate.paths[sha256] !== path ||
      await digest(baseline) !== proof.baselineSha256 || await digest(candidate.image) !== proof.candidateSha256)
    throw new Error("Revision candidate does not match the selected original.");

  const SQL = await openSqlite();
  async function recheck() {
    checkSelection();
    await checkSidecars(dbDirectory, dbHandle.name);
    await inspectOriginal(await handle.getDirectoryHandle("repository"), path, sha256, true);
    const current = await readBank();
    if (await digest(current) !== proof.baselineSha256)
      throw new Error("Library changed; discard the revision candidate and retry.");
    await checkSidecars(dbDirectory, dbHandle.name);
    checkSelection();
    return current;
  }
  return navigator.locks.request("peep-library:" + id, signal ? { signal } : {}, async () => {
    checkSelection();
    const writer = await dbHandle.createWritable({ mode: "exclusive" });
    try {
      const current = await recheck();
      if (!save) {
        checkRevisionActivation(SQL, current, candidate, source);
        await writer.abort();
        return { state: "checked_not_saved", verification: proof, publication: candidate.publication };
      }
      checkActivatedRevision(SQL, current, candidate, source);
      checkSelection();
      await writer.write(candidate.image);
      await recheck();
      checkSelection();
    } catch (error) {
      await writer.abort().catch(() => {});
      throw error;
    }
    try {
      await confirmJsPublication(writer, dbHandle, dbDirectory, proof);
    } catch (error) {
      if (error.name === "PublicationUnknown") reopenRequired.add(bank);
      throw error;
    }
    const saved = { status: "saved", documentId, extractionStatus: candidate.extractionStatus,
      verification: proof, reloaded: false };
    try {
      if (!sameBank() || !await bank.reload(proof.candidateSha256, visibleQuestion) || !sameBank())
        throw new Error("Library closed, changed or reload superseded.");
      saved.reloaded = true;
    } catch (error) {
      reopenRequired.add(bank);
      saved.warning = "Revision saved. Reopen the library to refresh the view. " + (error?.message ?? String(error));
    }
    return saved;
  });
}
