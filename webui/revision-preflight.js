import { ExtractionClient } from "./extraction-client.js";
import { readFileSnapshot } from "./file-snapshot.js";
import { checkSidecars, confirmJsPublication } from "./library-storage.js";
import { openSqlite } from "./peep-folders.js";
import { inspectOriginal } from "./repository.js";
import { digest } from "./ui.js";
import { checkActivatedRevision, checkRevisionActivation, checkReviewedRevision } from "./whiskers/reconciliation.js";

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

// The commit closure owns the exact reviewed bytes. It cannot accept an image
// or records supplied by the caller, and never re-extracts behind the review UI.
export function prepareJsRevisionReview(bank, source, signal, visibleQuestion) {
  return prepareRevision(bank, source, {}, signal, true, visibleQuestion, true);
}

async function prepareRevision(bank, source, options, signal, save, visibleQuestion, review = false) {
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
    candidate = save && !review ? await client.preparePrivateRevisionActivation(baseline, file, options)
      : await client.preparePrivateRevision(baseline, file, options);
  } finally {
    signal?.removeEventListener("abort", cancel);
    client.cancel();
  }
  checkSelection();
  let proof = candidate.verification;
  if (save && !review && candidate.extractionStatus !== "succeeded") {
    const error = new Error("Replacement requires successful extraction; previous content kept.");
    error.name = "RevisionHeld";
    throw error;
  }
  if (candidate.status !== (save && !review ? "private_revision_activated" : "revision_candidate") ||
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
  const publish = () => navigator.locks.request("peep-library:" + id, signal ? { signal } : {}, async () => {
    checkSelection();
    const writer = await dbHandle.createWritable({ mode: "exclusive" });
    try {
      const current = await recheck();
      if (!save) {
        checkRevisionActivation(SQL, current, candidate, source);
        await writer.abort();
        return { state: "checked_not_saved", verification: proof, publication: candidate.publication };
      }
      if (review) {
        checkReviewedRevision(SQL, current, candidate, source);
        const next = new SQL.Database(candidate.image);
        try {
          next.run("PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF; BEGIN IMMEDIATE");
          for (const link of proof.revisions) {
            next.run("UPDATE question SET active_revision_id=? WHERE id=? AND active_revision_id=?",
              [link.candidateRevisionId, link.questionId, link.previousRevisionId]);
            if (next.getRowsModified() !== 1) throw new Error("Reviewed revision compare-and-set failed.");
          }
          next.run("UPDATE extraction_run SET configuration_json=json_set(configuration_json,'$.manual_replacement',json(?)) WHERE id=?",
            [JSON.stringify({ action: "replace_saved_extraction", reviewed_candidate_sha256: proof.candidateSha256 }), proof.runId]);
          if (next.exec("PRAGMA foreign_key_check").length ||
              JSON.stringify(next.exec("PRAGMA integrity_check")[0]?.values) !== '[["ok"]]')
            throw new Error("Reviewed revision integrity validation failed.");
          next.run("COMMIT");
          candidate = { ...candidate, image: next.export(), status: "private_revision_activated" };
        } finally { next.close(); }
        proof = { ...proof, candidateSha256: await digest(candidate.image) };
        candidate.verification = proof;
        checkReviewedRevision(SQL, current, candidate, source, true);
      } else checkActivatedRevision(SQL, current, candidate, source);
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
  if (!review) return publish();
  checkReviewedRevision(SQL, baseline, candidate, source);
  let consumed = false;
  return { candidate: structuredClone(candidate), original: new File([original], name, { type: "application/pdf" }),
    commit: async () => {
      if (consumed) throw new Error("This preview was already submitted. Re-extract before retrying.");
      consumed = true; checkSelection(); return publish();
    } };
}
