import { ExtractionClient } from "./extraction-client.js";
import { readFileSnapshot } from "./file-snapshot.js";
import { checkSidecars } from "./library-storage.js";
import { openSqlite } from "./peep-folders.js";
import { inspectOriginal } from "./repository.js";
import { digest } from "./ui.js";
import { checkRevisionActivation } from "./whiskers/reconciliation.js";

// Exclusive dry run only. Never accept a previous preflight as a save permit.
export async function preflightJsRevision(bank, source, options = {}, signal) {
  const { id, handle, dbHandle, dbDirectory, files } = bank;
  const { id: documentId, name, path, sha256, size } = source;
  if (!id || !handle || !dbHandle || !dbDirectory || !files || !documentId ||
      !name || !path || !sha256 || !size || source.kind !== "question_paper")
    throw new Error("A saved question paper and writable library are required.");
  function checkSelection() {
    signal?.throwIfAborted();
    if (bank.closed || bank.id !== id || bank.handle !== handle || bank.files !== files ||
        bank.dbHandle !== dbHandle || bank.dbDirectory !== dbDirectory ||
        source.id !== documentId || source.name !== name || source.path !== path ||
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
    candidate = await client.preparePrivateRevision(baseline, new File([original], name), options);
  } finally {
    signal?.removeEventListener("abort", cancel);
    client.cancel();
  }
  checkSelection();
  const proof = candidate.verification;
  if (candidate.status !== "revision_candidate" || candidate.publication?.eligible !== false ||
      !proof?.existingSource || proof.sourceSha256 !== sha256 || proof.sourceSize !== size ||
      proof.sourcePath !== path || candidate.paths[sha256] !== path ||
      await digest(candidate.image) !== proof.candidateSha256)
    throw new Error("Revision candidate does not match the selected original.");

  const SQL = await openSqlite();
  return navigator.locks.request("peep-library:" + id, signal ? { signal } : {}, async () => {
    checkSelection();
    const writer = await dbHandle.createWritable({ mode: "exclusive" });
    try {
      await checkSidecars(dbDirectory, dbHandle.name);
      const current = await readBank();
      if (await digest(current) !== proof.baselineSha256)
        throw new Error("Library changed; discard the revision candidate and retry.");
      await inspectOriginal(await handle.getDirectoryHandle("repository"), path, sha256, true);
      await checkSidecars(dbDirectory, dbHandle.name);
      checkSelection();
      checkRevisionActivation(SQL, current, candidate, source);
      return { state: "checked_not_saved", verification: proof, publication: candidate.publication };
    } finally {
      await writer.abort();
    }
  });
}
