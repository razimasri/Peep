import { stage, detail } from "./hosted-performance.js";
import { ExtractionClient } from "./extraction-client.js";
import { readFileSnapshot } from "./file-snapshot.js";
import { checkSidecars, commitLibrary, saveRoom, saveTook } from "./library-storage.js";
import { examDocuments } from "./intake-order.js";
import { inspectOriginal, publishFigures, removeFigures } from "./repository.js";
import { digest } from "./ui.js";

const reopenRequired = new WeakSet();

// Only a saved source enters this boundary. Display pins are sampled at
// reload, never used to alter the database's active revision pointers.
export function publishJsRevision(bank, source, options = {}, signal, visibleQuestion, client, followers) {
  return prepareRevision(bank, source, options, signal, visibleQuestion, false, undefined, client, followers);
}

// A held update a person approved with others (whiskers.js). The caller holds
// the document lock, as for automatic updates.
export function approveJsRevision(bank, source, options = {}, signal, visibleQuestion) {
  return prepareRevision(bank, source, options, signal, visibleQuestion, "approved");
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

// followers: automatic updates only; returns the next paper already read,
// { source, options, client, joined() }, or nothing. Each is prepared on the
// pages of those before it and saved with them; one saved is given saved, or
// unknown when nobody can tell. A refused one is left for its own turn.
async function prepareRevision(bank, source, options, signal, visibleQuestion, reviewed = false, onPhase = () => {}, pooled, followers) {
  const { id, handle, dbHandle, dbDirectory, files } = bank;
  function sameBank() {
    return !bank.closed && bank.id === id && bank.handle === handle && bank.files === files &&
      bank.dbHandle === dbHandle && bank.dbDirectory === dbDirectory;
  }
  // One paper's original and the checks that it is still the one chosen.
  function selected(source) {
    const { id: documentId, name, path, sha256, size } = source;
    if (!id || !handle || !dbHandle || !dbDirectory || !files || !documentId ||
        !name || !path || !sha256 || !size || source.kind !== "question_paper")
      throw new Error("A saved question paper and writable library are required.");
    function checkSelection() {
      signal?.throwIfAborted();
      if (reopenRequired.has(bank)) throw new Error("Reopen the library before publishing revisions.");
      if (!sameBank() || source.id !== documentId || source.name !== name || source.path !== path ||
          source.sha256 !== sha256 || source.size !== size || source.kind !== "question_paper")
        throw new Error("Selected library or source changed during re-extraction.");
    }
    async function original() {
      const original = await readFileSnapshot(() => files.read("repository/" + path), "repository original");
      if (!original) throw new Error("The original isn’t included in this library.");
      if (original.size !== size || await digest(original) !== sha256)
        throw new Error("The repository original has changed.");
      return new File([original], name);
    }
    async function prepare(file, options, client, changes) {
      const candidate = await client.preparePrivateRevisionActivation(baseline, file, options, reviewed, changes);
      checkSelection();
      const proof = candidate.verification;
      // The same output as the stored reading: nothing is replaced, only noted.
      if (candidate.status === "private_revision_same") {
        if (reviewed || candidate.documentId !== documentId || proof?.sourceSha256 !== sha256 || proof.sourceSize !== size ||
            proof.sourcePath !== path || !candidate.changes?.ranges.length)
          throw new Error("Revision candidate does not match the selected original.");
        return candidate;
      }
      if (reviewed !== true && candidate.extractionStatus !== "succeeded") {
        const error = new Error("Replacement requires successful extraction; previous content kept.");
        error.name = "RevisionHeld";
        throw error;
      }
      if (proof.removedQuestions && examDocuments().includes(sha256)) {
        const error = new Error("Question split or merge requires review: this paper is in the exam being made.");
        error.name = "RevisionHeld";
        throw error;
      }
      if (candidate.status !== "private_revision_activated" ||
          candidate.documentId !== documentId || candidate.publication?.eligible !== false ||
          !proof?.existingSource || proof.sourceSha256 !== sha256 || proof.sourceSize !== size ||
          proof.sourcePath !== path || candidate.paths[sha256] !== path ||
          !candidate.changes?.ranges.length)
        throw new Error("Revision candidate does not match the selected original.");
      return candidate;
    }
    return { documentId, path, sha256, checkSelection, original, prepare };
  }
  const head = selected(source);
  onPhase("Reading the library");
  head.checkSelection();
  await checkSidecars(dbDirectory, dbHandle.name);
  const file = await head.original();
  const baseline = await dbHandle.getFile();
  head.checkSelection();
  const client = pooled ?? new ExtractionClient();
  let preparing = client;
  const cancel = () => preparing.cancel();
  signal?.addEventListener("abort", cancel, { once: true });
  const members = [head], steps = {};
  const add = candidate => {
    for (const [name, value] of Object.entries(candidate.workerSteps ?? {}))
      steps[name] = typeof value === "number" ? (steps[name] ?? 0) + value : steps[name] ?? value;
  };
  stage("candidate");
  onPhase("Extracting");
  try {
    const room = saveRoom(id);
    head.candidate = await head.prepare(file, options, client);
    add(head.candidate);
    while (followers && await room(members.at(-1).candidate.changes)) {
      const next = await followers();
      if (!next) break;
      preparing = next.client;
      try {
        const member = selected(next.source);
        member.checkSelection();
        member.candidate = await member.prepare(await member.original(), next.options, next.client, members.at(-1).candidate.changes);
        add(member.candidate);
        members.push(Object.assign(member, { follower: next }));
      } catch (error) {
        // Refused on these pages: its own turn says why.
        if (signal?.aborted) throw error;
      } finally { next.joined(); }
    }
  } finally {
    signal?.removeEventListener("abort", cancel);
    if (!pooled) client.cancel();
  }
  detail(steps);
  if (members.length > 1) detail({ papers: members.length });
  head.checkSelection();

  onPhase("Saving");
  return navigator.locks.request("peep-library:" + id, signal ? { signal } : {}, async () => {
    const saving = performance.now();
    // Before anything is written, a follower that fails its last checks is
    // named by its place, and those before it are saved without it.
    const each = async (step) => {
      for (const [place, member] of members.entries()) {
        try { await step(member); }
        catch (error) {
          if (place && error && typeof error === "object") error.follower = place;
          throw error;
        }
      }
    };
    head.checkSelection();
    const repository = await handle.getDirectoryHandle("repository");
    let published;
    for (;;) {
      try {
        // The workers checked these pages against this exact file.
        published = await commitLibrary(bank, baseline, members.at(-1).candidate.changes, {
          before: () => each(async ({ checkSelection, path, sha256, candidate }) => {
            checkSelection();
            await inspectOriginal(repository, path, sha256, true);
            await publishFigures(repository, candidate.figures);
          }),
          after: () => each(({ checkSelection }) => checkSelection()),
        });
        break;
      } catch (error) {
        if (error.name === "PublicationUnknown") {
          reopenRequired.add(bank);
          for (const { follower } of members.slice(1)) follower.unknown = error;
        }
        if (!error?.follower || signal?.aborted) throw error;
        members.length = error.follower;
      }
    }
    stage("cleanup");
    for (const { candidate } of members)
      await removeFigures(repository, candidate.removedFigures).catch(error => console.warn("Could not remove obsolete figures.", error));
    const results = members.map(({ documentId, candidate }) => ({ status: "saved", documentId,
      extractionStatus: candidate.extractionStatus, verification: candidate.verification, reloaded: false, ...(candidate.same && { same: true }) }));
    try {
      stage("reload");
      if (!sameBank() || !await bank.reload(visibleQuestion, published, { documents: members.map(({ documentId }) => documentId) }) || !sameBank())
        throw new Error("Library closed, changed or reload superseded.");
      for (const saved of results) saved.reloaded = true;
    } catch (error) {
      reopenRequired.add(bank);
      for (const saved of results) saved.warning = "Revision saved. Reopen the library to refresh the view. " + (error?.message ?? String(error));
    }
    saveTook(performance.now() - saving);
    members.forEach(({ follower }, place) => { if (follower) follower.saved = results[place]; });
    return results[0];
  });
}
