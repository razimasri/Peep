import { detail, stage } from "./hosted-performance.js";
import { cleanupSelectedIntake, inspectOriginal, publish, publishFigures, removeFigures, removeOriginal } from "./repository.js";
import { digest, paperKey } from "./ui.js";
import { readFileSnapshot } from "./file-snapshot.js";
import { keptCovers, withHostedWriter } from "./server-files.js";
import { ExtractionClient } from "./extraction-client.js";
import { labelPath, levelsOnly } from "./whiskers/scheme-links.js";
import { cambridgeRecordingTypes, isPaperMaterial } from "./whiskers/identification.js";
import { components } from "./whiskers/versions.js";
import { examDocuments } from "./intake-order.js";

// The browser stages writes to a teacher-selected file; close is the commit
// point. SQLite's own recovery files mean another application is using it.
export async function checkSidecars(directory, name) {
  const names = ["-wal", "-journal", "-shm"].map(suffix => name + suffix);
  const warning = "Close the library in the other application and let SQLite finish recovery before reopening it.";
  if (globalThis.PEEP_SERVER) {
    // One fresh directory listing avoids three expected HTTP 404s per reload.
    for await (const [entry] of directory.entries()) {
      if (names.includes(entry)) throw new Error(warning);
    }
    return;
  }
  for (const sidecar of names) {
    try { await directory.getFileHandle(sidecar); }
    catch (error) { if (error.name === "NotFoundError") continue; throw error; }
    throw new Error(warning);
  }
}

// Chrome stages each save in "<name>.N.crswap" and leaves it behind when a
// save is interrupted. Under the library lock no save of ours is running;
// the age check spares one from another browser on a synced folder.
export function removeStaleSwaps(directory, name, id) {
  return navigator.locks.request("peep-library:" + id, async () => {
    const pattern = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\.\\d+)?\\.crswap$`);
    for await (const [entry, handle] of directory.entries()) {
      if (handle.kind !== "file" || !pattern.test(entry)) continue;
      try {
        if (Date.now() - (await handle.getFile()).lastModified < 3600_000) continue;
        await directory.removeEntry(entry);
      } catch {}
    }
  });
}

// How many documents share a save is decided while it is prepared. A save costs
// about the same however many it holds, so it grows until preparing it has
// taken five times what the last one cost (5 to 30 s: a change saved meanwhile
// loses the preparation), its pages, kept for each member, reach 128 MB, or
// another save waits for the library in this browser.
let saveCost = 3000;
export const saveTook = (ms) => { saveCost = ms; };
export function saveRoom(id) {
  const started = performance.now();
  let held = 0;
  return async (changes) => {
    held += changes?.ranges.reduce((sum, { bytes }) => sum + bytes.length, 0) ?? 0;
    if (held >= 128 * 1048576 || performance.now() - started >= Math.min(30000, Math.max(5000, saveCost * 5))) return false;
    return !(await navigator.locks.query()).pending.some(({ name }) => name === "peep-library:" + id);
  };
}

// followers: asked once this paper is prepared, and again while the save has
// room (saveRoom), for the next paper behind it in the queue that is already
// extracted, { client, source, options, joined() }, or nothing.
// They are prepared on this paper's pages and saved with it in one commit: a
// commit costs the disk a visit to every table and index, whatever it
// carries. A follower that cannot join is left as it was, for its own turn;
// joined() is called once its worker has nothing more to do, and `saved` (or
// `unknown`, an error) is set on those that were in the save.
export async function publishInitialJsAppend(bank, source, options = {}, signal, slot = {}, followers) {
  const { client = new ExtractionClient(), ready } = slot;
  let preparing = client;
  const cancel = () => preparing.cancel();
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    // Don't open a baseline while a queued PDF is still extracting.
    stage("waitPDF");
    await ready;
    if (slot.timedOut) throw slot.timedOut;
    if (slot.prepMs != null) detail({ ahead: slot.prepMs });
    stage("original");
    publicationStage = "Preparing import";
    signal?.throwIfAborted();
    return await initialAppend(bank, { client, source, options }, signal, followers && (async () => {
      const next = await followers();
      if (next) preparing = next.client;
      return next;
    }));
  } finally {
    publicationStage = "";
    signal?.removeEventListener("abort", cancel);
  }
}

// head is the paper whose turn it is: whatever fails for it fails as it
// would alone. The others only ever join or stay out.
async function initialAppend(bank, head, signal, followers) {
  signal?.throwIfAborted();
  const { dbHandle, dbDirectory, handle, id } = bank;
  const files = bank.files;
  function sameBank() {
    return !bank.closed && bank.handle === handle && bank.dbHandle === dbHandle &&
      bank.dbDirectory === dbDirectory && bank.id === id && bank.files === files;
  }
  // One paper's original and the checks that it is still the one chosen.
  function original(member) {
    const { source } = member;
    const { file, sha256, intake_path: intakePath } = source;
    if (!dbHandle || !handle || !file || !sha256) throw new Error("Bank and identified original required.");
    async function stagedOriginal() {
      if (!intakePath.startsWith("import/")) throw new Error("Invalid intake path.");
      const snapshot = await readFileSnapshot(() => files.read(intakePath), "intake PDF " + intakePath);
      if (!snapshot) throw new Error("Intake PDF missing: " + intakePath);
      if (await digest(snapshot) !== sha256) throw new Error("Intake PDF changed: " + intakePath);
      return new File([snapshot], file.name, { type: snapshot.type });
    }
    function checkSelection() {
      signal?.throwIfAborted();
      if (!sameBank() || source.intake_path !== intakePath ||
          source.file !== file || source.sha256 !== sha256) {
        throw new Error("Selected library or original changed during preparation.");
      }
    }
    async function recheck() {
      checkSelection();
      await checkSidecars(dbDirectory, dbHandle.name);
      if (intakePath != null) await stagedOriginal();
      else if (await digest(file) !== sha256) throw new Error("Original PDF changed during preparation.");
      checkSelection();
    }
    return { member, file, sha256, intakePath, stagedOriginal, checkSelection, recheck };
  }
  const first = original(head);
  first.checkSelection();
  await checkSidecars(dbDirectory, dbHandle.name);
  const baseline = await dbHandle.getFile();
  signal?.throwIfAborted();
  // Each paper is prepared on the pages of those before it, in its own worker.
  const accepted = [], steps = {}, room = saveRoom(id);
  let changes;
  for (let member = head; member; member = followers && await room(changes) ? await followers() : undefined) {
    let paper;
    try {
      paper = member === head ? first : original(member);
      paper.checkSelection();
      paper.input = paper.intakePath != null ? await paper.stagedOriginal() : paper.file;
      paper.checkSelection();
      if (paper === first) {
        stage("candidate");
        publicationStage = "Building database candidate";
      }
      const candidate = await member.client.preparePrivateAppend(baseline, paper.input, member.options, changes);
      for (const [name, value] of Object.entries(candidate.workerSteps ?? {}))
        steps[name] = typeof value === "number" ? (steps[name] ?? 0) + value : steps[name] ?? value;
      signal?.throwIfAborted();
      const proof = candidate.verification;
      if (candidate.status !== "candidate" || candidate.publication?.eligible !== false ||
          !proof || proof.sourceSha256 !== paper.sha256 || proof.sourceSize !== paper.input.size ||
          proof.sourcePath !== candidate.paths[paper.sha256] || !candidate.changes?.ranges.length) {
        throw new Error("Candidate or original does not match the prepared append.");
      }
      Object.assign(paper, { candidate, proof });
      changes = candidate.changes;
      accepted.push(paper);
      member.joined?.();
    } catch (error) {
      if (member === head || signal?.aborted) throw error;
    }
  }
  detail(steps);
  if (accepted.length > 1) detail({ papers: accepted.length });
  const lock = "peep-library:" + id;
  return navigator.locks.request(lock, signal ? { signal } : {}, async () => {
    first.checkSelection();
    const saving = performance.now();
    const repository = await handle.getDirectoryHandle("repository");
    const inspect = (paper, required) => inspectOriginal(repository, paper.proof.sourcePath, paper.sha256, required);
    // A follower that fails its last checks, before anything is written, is
    // named by its place so the papers before it can be saved without it.
    const each = async (step) => {
      for (const [place, paper] of accepted.entries()) {
        try { await step(paper); }
        catch (error) {
          if (place && error && typeof error === "object") error.follower = place;
          throw error;
        }
      }
    };
    let published;
    for (;;) {
      try {
        published = await commitLibrary(bank, baseline, accepted.at(-1).candidate.changes, {
          before: () => each(async (paper) => {
            await paper.recheck();
            if (await inspect(paper, paper.proof.existingSource) === "requires_copy") {
              paper.checkSelection();
              await publish(repository, paper.proof.sourcePath, paper.input, paper.sha256);
            }
            paper.checkSelection();
            await publishFigures(repository, paper.candidate.figures);
          }),
          after: () => each(async (paper) => {
            await inspect(paper, true);
            await paper.recheck();
          }),
        });
        break;
      } catch (error) {
        // Saved or not, nobody can tell: the same holds for every paper in it.
        if (error?.name === "PublicationUnknown") for (const paper of accepted.slice(1)) paper.member.unknown = error;
        if (!error?.follower || signal?.aborted) throw error;
        accepted.length = error.follower;
      }
    }
    stage("reload");
    publicationStage = "Reloading library";
    const results = accepted.map(({ candidate, proof }) => ({ status: "saved", documentId: candidate.documentId,
      extractionStatus: candidate.extractionStatus, verification: proof, reloaded: false }));
    const warn = (saved, error) => {
      saved.warning = "Library saved. " + (saved.reloaded ? "Intake cleanup incomplete: "
        : "Reopen the library to refresh the view. Reload failed: ") +
        (error?.name && error.name !== "Error" ? error.name + ": " : "") + (error?.message ?? String(error));
    };
    try {
      // Each way the reload can be refused says which, for the reopen it causes.
      if (!sameBank()) throw new Error("Reload skipped: the library was closed or switched before it.");
      const documents = results.map(saved => saved.documentId);
      if (!await bank.reload(undefined, published,
          documents.every(Number.isSafeInteger) ? { documents } : undefined))
        throw new Error("Reload did not apply: the library was closed or a newer reload superseded it.");
      if (!sameBank()) throw new Error("Reload discarded: the library was closed or switched during it.");
      for (const saved of results) saved.reloaded = true;
      saveTook(performance.now() - saving);
      stage("cleanup");
      publicationStage = "Checking stored PDF and cleaning up";
    } catch (error) {
      for (const saved of results) warn(saved, error);
    }
    for (const [place, paper] of accepted.entries()) {
      const saved = results[place];
      if (saved.reloaded) try {
        paper.checkSelection();
        const stored = await files.read("repository/" + paper.proof.sourcePath);
        if (!stored || await digest(stored) !== paper.sha256) throw new Error("Stored PDF changed.");
        paper.checkSelection();
        bank.matches.set(paper.sha256, stored);
        await cleanupSelectedIntake({ handle }, path => files.read("repository/" + path),
          [{ sha256: paper.sha256, intake_path: paper.intakePath }], paper.candidate.paths, paper.checkSelection);
      } catch (error) { warn(saved, error); }
      if (place) paper.member.saved = saved;
    }
    return results[0];
  });
}

const sameFile = (a, b) => a.size === b.size && a.lastModified === b.lastModified;

// Prepared pages only fit the exact file they were read from.
async function checkUnchanged(dbHandle, baseline) {
  if (sameFile(await dbHandle.getFile(), baseline)) return;
  const error = new Error("The library changed while this was being prepared. Try again.");
  error.name = "LibraryChanged";
  throw error;
}

// Save prepared pages. Call under the library lock. baseline: the File they
// were prepared from. The browser stages a copy, so a failure before close
// leaves the previous library; afterwards the saved file decides the outcome.
export let databaseWriting = false;
export let publicationStage = "";
export async function commitLibrary(bank, baseline, changes, options) {
  stage("assets");
  if (globalThis.PEEP_WORKER) detail({ dbMiB: changes.size / 1048576, ranges: changes.ranges.length,
    patchKiB: changes.ranges.reduce((sum, range) => sum + range.bytes.length, 0) / 1024 });
  databaseWriting = true;
  try { return await writeLibrary(bank, baseline, changes, options); }
  finally { databaseWriting = false; publicationStage = ""; }
}

async function writeLibrary({ dbHandle, dbDirectory }, baseline, changes, { before, after } = {}) {
  for (let attempt = 0; ; attempt++) {
    const writer = await dbHandle.createWritable({ mode: "exclusive", keepExistingData: true, baseline });
    try {
      publicationStage = "Staging originals and assets";
      await before?.();
      await checkSidecars(dbDirectory, dbHandle.name);
      await checkUnchanged(dbHandle, baseline);
      stage("patch");
      publicationStage = "Preparing database changes";
      for (const { offset, bytes } of changes.ranges) await writer.write({ type: "write", position: offset, data: bytes });
      await writer.truncate(changes.size);
      await after?.();
      await checkSidecars(dbDirectory, dbHandle.name);
      await checkUnchanged(dbHandle, baseline);
    } catch (error) {
      await writer.abort().catch(() => {});
      throw error;
    }
    let closeError;
    stage("save");
    publicationStage = "Saving database";
    try { await writer.close(); }
    catch (error) {
      closeError = error;
      await writer.abort().catch(() => {});
    }
    let saved;
    try {
      stage("download");
      publicationStage = "Verifying saved database";
      saved = await savedChanges(dbHandle, changes);
      if (saved) await checkSidecars(dbDirectory, dbHandle.name);
    } catch (cause) { throw unknownOutcome(cause); }
    if (saved) return saved;
    let unchanged;
    try { unchanged = closeError && sameFile(await dbHandle.getFile(), baseline); }
    catch (cause) { throw unknownOutcome(cause); }
    if (!unchanged) throw unknownOutcome(closeError ?? new Error("The save was accepted, but the library then differed from it."));
    // A sync client can briefly block the replacement, or another program's
    // read a Hosted commit (LibraryBusy, already waited for once by the
    // server); nothing was saved.
    if (!["InvalidStateError", "LibraryBusy"].includes(closeError.name) || attempt === 2) throw closeError;
    await new Promise(resolve => setTimeout(resolve, (closeError.name === "LibraryBusy" ? 1000 : 250) * (attempt + 1)));
  }
}

function unknownOutcome(cause) {
  const error = new Error("Save outcome unknown. Reopen the library before retrying.", { cause });
  error.name = "PublicationUnknown";
  return error;
}

// The saved file, if it holds every changed page.
async function savedChanges(dbHandle, { size, ranges }) {
  const hosted = globalThis.PEEP_WORKER;
  let file;
  const holds = async ({ offset, bytes }) => {
    const stored = await readFileSnapshot(async () => {
      // Hosted Files are immutable downloaded snapshots. Avoid one HTTP
      // version check per range; confirm the same version once at the end.
      if (!hosted || !file) {
        file = await dbHandle.getFile();
        stage("verify");
      }
      return file.slice(offset, offset + bytes.length);
    }, "saved library database", { bytes: true });
    if (file.size !== size || stored.byteLength !== bytes.length) return false;
    const view = new Uint8Array(stored);
    for (let i = 0; i < bytes.length; i++) if (view[i] !== bytes[i]) return false;
    return true;
  };
  // Each Hosted range is a request of its own, a couple of hundred for one
  // paper: once the first has fetched the snapshot they go eight at a time.
  // A local file is taken again for every range, one after another.
  for (let at = 0; at < ranges.length; at += at && hosted ? 8 : 1) {
    const checked = await Promise.all(ranges.slice(at, at + (at && hosted ? 8 : 1)).map(holds));
    if (checked.includes(false)) return null;
  }
  if (hosted && file && await dbHandle.getFile() !== file) return null;
  return file;
}

// A person's small save: debugger corrections, a glyph reading, a flag or a
// check. The lock covers this browser only; another writer (Hosted's import
// worker, another browser) can replace the library while the change is
// prepared, and reads of the old file then fail. Prepare again from the new
// file. A busy library (LibraryBusy) saved nothing either. Once committed, or
// when the outcome is unknown, the save is never repeated.
export const changedUnderneath = error => ["LibraryChanged", "NotReadableError"].includes(error?.name)
  || /SQLITE_IOERR|library (file )?changed/i.test(error?.message ?? "");
// A person's action goes before background work, and the newest of them first:
// saves waiting in this tab are taken last in, first out. After one save has
// lost to Hosted's importer, the next try asks the importer to stand aside
// (withHostedWriter) instead of racing it again.
const humanTurns = [];
let humanTurnRunning = false;
function humanTurn(run) {
  return new Promise((resolve, reject) => {
    humanTurns.push({ run, resolve, reject });
    if (humanTurnRunning) return;
    humanTurnRunning = true;
    void (async () => {
      while (humanTurns.length) {
        const turn = humanTurns.pop();
        try { turn.resolve(await turn.run()); } catch (error) { turn.reject(error); }
      }
      humanTurnRunning = false;
    })();
  });
}
// Resolves to what prepare returned; onRetry(attempt) is told of each wait.
function personalSave(bank, prepare, { attempts = 4, onRetry } = {}) {
  return humanTurn(async () => {
    const schema = await librarySchema();
    let committed = false, aside = false;
    const save = () => navigator.locks.request("peep-library:" + bank.id, async () => {
      const baseline = await bank.dbHandle.getFile();
      const changes = await prepare(baseline, schema);
      if (changes?.summary?.already) return changes;
      const published = await commitLibrary(bank, baseline, changes);
      committed = true;
      await bank.rebase(published);
      return changes;
    });
    for (let attempt = 0; ; attempt++) {
      let started = false;
      try {
        if (!aside) return await save();
        return await withHostedWriter(bank, () => { started = true; return save(); });
      } catch (error) {
        const busy = error?.name === "LibraryBusy";
        if (error?.name === "HostedTurnTimeout") throw error;
        // Other coordination errors can still try between importer saves.
        if (aside && !started && !committed) { aside = false; attempt--; continue; }
        if (committed || !(busy || changedUnderneath(error))) throw error;
        if (attempt === attempts - 1) throw busy ? error : new Error("the library kept changing while saving (an import or update was saving at the same time)", { cause: error });
        aside = !aside && attempt === 0;
        onRetry?.(attempt + 1);
        await new Promise(resolve => setTimeout(resolve, 500 * Math.min(attempt + 1, 6)));
      }
    }
  });
}

// A person's debugger corrections, kept as a human derivation run.
export const publishHumanCorrection = (bank, record) =>
  personalSave(bank, (baseline, schema) => bank.prepareCorrection(baseline, schema, record));

// A person's reading of a symbol glyph, an input of later extractions.
export const publishGlyphAssignment = (bank, assignment) =>
  personalSave(bank, (baseline, schema) => bank.prepareGlyphAssignment(baseline, schema, assignment));

// A person's report that a question looks wrong, or the clearing of its reports.
export const publishQuestionFlag = (bank, flag) =>
  personalSave(bank, (baseline, schema) => bank.prepareQuestionFlag(baseline, schema, flag));

// A person's check that a question looks right in Native, or its withdrawal.
export const publishQuestionCheck = (bank, check) =>
  personalSave(bank, (baseline, schema) => bank.prepareQuestionCheck(baseline, schema, check));

// What an examiner report says of its questions' difficulty.
export const publishQuestionPerformance = (bank, request) =>
  personalSave(bank, (baseline, schema) => bank.prepareQuestionPerformance(baseline, schema, request));

// A person's verdicts on links between syllabuses.
export const publishLinkReview = (bank, verdicts) =>
  personalSave(bank, (baseline) => bank.prepareLinkReview(baseline, verdicts));

// A person's verdicts on the syllabus tags of one question.
export const publishTagReview = (bank, review) =>
  personalSave(bank, (baseline) => bank.prepareTagReview(baseline, review));

// A person's choice between Peep's pieces and the second reading of a formula.
export const publishReadingChoice = (bank, choice) =>
  personalSave(bank, (baseline) => bank.prepareReadingChoice(baseline, choice));

// What is saved from a scheme capture (whiskers/mark-scheme.js readScheme):
// one entry per printed marking group with its points, plus a compact
// structure. Page evidence and regions stay in the original PDF.
function schemePayload(capture) {
  const entries = (capture?.entries ?? []).filter((entry) => labelPath(entry.printed_label)).map((entry) => ({
    label: entry.printed_label,
    marks: entry.maximum_marks,
    answer: entry.rules?.kind === "choice" ? entry.rules.correct_choice : entry.answer_text,
    guidance: entry.guidance_text,
    rules: {
      ...entry.rules,
      maximum_origin: entry.maximum_origin ?? null,
      printed_total: entry.printed_total ?? null,
      // Shapes of the unread symbols of the answer and guidance (unread-symbols.js).
      ...(entry.symbols ? { symbols: entry.symbols } : {}),
      // Runs (scheme_notation) are kept only for the cells that have them.
      points: entry.points?.map(({ allocation_text, answer, guidance, alternative, answer_runs, guidance_runs, answer_figure, guidance_figure, answer_shared }) => ({
        allocation_text, answer, guidance, alternative,
        ...(answer_runs ? { answer_runs } : {}), ...(guidance_runs ? { guidance_runs } : {}),
        ...(answer_figure ? { answer_figure } : {}), ...(guidance_figure ? { guidance_figure } : {}), ...(answer_shared ? { answer_shared } : {}) })),
      alternatives: entry.alternatives?.map((alternative) => alternative.text),
      diagnostics: entry.diagnostics,
    },
  }));
  return {
    entries,
    route: capture?.route ?? "cambridge/scheme",
    glyphs: capture?.glyphs,
    facts: capture?.facts,
    components: capture?.components ?? {},
    provider: "mupdf-1.28.6",
    structure: {
      schema_version: capture?.schema_version ?? 1, variant: capture?.variant ?? "unresolved_source",
      components: capture?.components ?? {}, page_kinds: capture?.page_kinds?.map((page) => page.kind) ?? [],
      levels: capture?.levels?.map(({ heading, scope, bands, pages }) => ({ heading, scope, pages,
        bands: bands.map(({ level, min, max, descriptor }) => ({ level, min, max, descriptor })) })) ?? [],
      printed_maximum: capture?.printed_maximum ?? null,
      issues: capture?.issues ?? [], skipped_groups: (capture?.entries?.length ?? 0) - entries.length,
    },
  };
}

// Identify a PDF and read its scheme with the shared engine (MuPDF evidence).
async function readSchemeFile(file, pooled, glyphAssignments) {
  const client = pooled ?? new ExtractionClient();
  const generation = client.generation;
  try {
    // Identify and reconstruct the same snapshot, even for lazy server files.
    if (pooled && !(file instanceof Blob)) {
      file = new File([await file.arrayBuffer()], file.name, { type: file.type });
      if (generation !== client.generation) throw new Error("Scheme reading cancelled.");
    }
    const identified = await client.inspect(file);
    if (identified.identification_engine !== "whiskers-js" || identified.kind !== "mark_scheme")
      throw new Error(`${file.name} was not identified as a mark scheme.`);
    if (identified.validation?.state !== "verified" || !identified.paper)
      throw new Error(`${file.name} could not be verified against its cover. ${identified.issue ?? ""}`.trim());
    if (generation !== client.generation) throw new Error("Scheme reading cancelled.");
    // The readers know English headings only: a translated scheme is kept for its
    // paper without answers, and the English scheme's are shown (app.js).
    if (identified.metadata?.language) return { identified, scheme: schemePayload(null) };
    const capture = (await client.reconstruct(file, { provider: "mupdf", glyphAssignments })).mark_scheme;
    return { identified, scheme: schemePayload(capture) };
  } finally { if (!pooled) client.cancel(); }
}

// Only PDF results are prepared ahead. Linking and duplicate checks still
// use the current library during the serialized publication turn.
const preparedSchemes = new WeakMap();
export async function prepareSchemeAhead(file, slot, glyphAssignments) {
  const result = await readSchemeFile(file, slot.client, glyphAssignments);
  preparedSchemes.set(slot, { file, result, glyphAssignments });
}

// A prepared scheme may predate an assignment made during the batch.
// Compare only the lookup keys this reading actually depended on.
function sameSchemeInputs(prepared, current) {
  return Object.keys(prepared.result.scheme.glyphs?.inputs ?? {}).every(
    key => prepared.glyphAssignments?.[key] === current[key]);
}

async function librarySchema() {
  const response = await fetch(new URL("./question_bank.sql", import.meta.url));
  if (!response.ok) throw new Error("Could not load the Peep database schema.");
  return response.text();
}

// Keep one verified mark scheme as a source of its paper, with any answers
// read from it: identify it, store the original in the repository, record and
// link it, then reload. Returns { path, summary } or throws with the reason.
// followers: gives the next scheme behind it that is already read, asked once
// this one is; those that can be recorded join its save (keepSource).
export async function publishSchemeSource(bank, file, { sourcePath = "", paperKeys = null, slot, followers } = {}) {
  const { dbHandle, handle } = bank;
  if (!dbHandle || !handle) throw new Error("Open the library folder with write access to import.");
  const prepared = preparedSchemes.get(slot);
  preparedSchemes.delete(slot);
  stage("pdf");
  const assignments = await bank.glyphAssignments();
  const reused = prepared?.file === file && sameSchemeInputs(prepared, assignments);
  const { identified, scheme } = reused ? prepared.result : await readSchemeFile(file, slot?.client, assignments);
  detail({ mode: reused ? "reused" : "inline" });
  stage("link");
  if (slot) publicationStage = "Linking answers to questions";
  if (paperKeys && !paperKeys.includes(paperKey(identified.paper)))
    throw new Error(`${file.name} belongs to a different paper.`);
  const { sourcePath: repositoryPath } = await import("./whiskers/catalogue.js");
  const described = (file, { identified, scheme }, sourcePath) => ({ sha256: identified.sha256, size: file.size,
    path: repositoryPath(identified.metadata, identified.syllabus_reference?.qualification), kind: "mark_scheme",
    filename: file.name, metadata: identified.metadata, identification: identified, sourcePath, paper: identified.paper, scheme });
  // A follower's reading stays with its slot: left out of this save, it is used on its own turn.
  const gather = followers && (async () => {
    const follower = await followers(), ahead = follower && preparedSchemes.get(follower.slot);
    if (!ahead || ahead.file !== follower.file || !sameSchemeInputs(ahead, assignments)) return;
    follower.source = described(follower.file, ahead.result, follower.intakePath);
    return follower;
  });
  return keepSource(bank, file, described(file, { identified, scheme }, sourcePath), slot, "Reloading mark scheme and paper", gather);
}

// Record a verified original without extraction, linked to its paper: copy it
// into the repository, commit, then reload. Returns { path, sha256, summary }.
// followers: asked for under the lock; each { file, source } that can be
// recorded on the pages of those before it shares the save and is given
// kept = { path, sha256, summary }, or unknown = the error once the save's
// outcome is not a plain refusal. One left out is saved on its own turn.
async function keepSource(bank, file, source, slot, reloading, followers) {
  const { dbHandle, dbDirectory, handle } = bank;
  const schema = await librarySchema();
  return navigator.locks.request("peep-library:" + bank.id, async () => {
    await checkSidecars(dbDirectory, dbHandle.name);
    const baseline = await dbHandle.getFile();
    const members = [{ file, source, changes: await bank.prepareSource(baseline, schema, source) }];
    detail({ foreignKeys: members[0].changes.foreignKeyMs });
    const room = saveRoom(bank.id);
    while (followers && await room(members.at(-1).changes)) {
      const follower = await followers();
      if (!follower) break;
      try {
        follower.changes = await bank.prepareSource(baseline, schema, follower.source, members.at(-1).changes);
        members.push(follower);
        follower.joined?.();
      } catch { /* Refused on these pages: its own turn says why. */ }
    }
    if (members.length > 1) detail({ [source.kind === "mark_scheme" ? "schemes" : "materials"]: members.length });
    const saving = performance.now();
    const repository = await handle.getDirectoryHandle("repository", { create: true });
    let published, written = false;
    try {
      for (;;) {
        try {
          published = await commitLibrary(bank, baseline, members.at(-1).changes, {
            async before() {
              for (const [place, { file, changes, source: { path: own, sha256 } }] of members.entries()) {
                const path = changes.heldPath ?? own;
                try {
                  if (await digest(file) !== sha256) throw new Error(file.name + " changed while it was being imported.");
                  if (await inspectOriginal(repository, path, sha256, false) === "requires_copy") await publish(repository, path, file, sha256);
                } catch (error) {
                  // Nothing is written yet: the sources before it are saved without it.
                  if (place && error && typeof error === "object") error.follower = place;
                  throw error;
                }
              }
            },
            async after() {
              written = true;
              for (const { changes, source: { path, sha256 } } of members) await inspectOriginal(repository, changes.heldPath ?? path, sha256, true);
            },
          });
          break;
        } catch (error) {
          if (!error?.follower || written || error.name === "PublicationUnknown") throw error;
          members.length = error.follower;
        }
      }
      stage("reload");
      if (slot) publicationStage = reloading;
      const documents = members.map((member) => member.changes.documentId);
      // A page someone is looking at asks for everything saved since its view.
      const scope = globalThis.PEEP_WORKER && slot && documents.every(Number.isSafeInteger) ? { documents } : undefined;
      if (!await bank.reload(undefined, published, scope)) throw new Error("Saved, but the library view did not refresh. Reopen the library.");
    } catch (error) {
      // Saved or not, the same holds for every source in it.
      if (written || published || error?.name === "PublicationUnknown") for (const follower of members.slice(1)) follower.unknown = error;
      throw error;
    }
    saveTook(performance.now() - saving);
    const [head, ...others] = members.map((member) => {
      bank.matches.set(member.source.sha256, member.file);
      return { path: member.changes.heldPath ?? member.source.path, sha256: member.source.sha256, summary: member.changes.summary };
    });
    others.forEach((kept, place) => { members[place + 1].kept = kept; });
    return head;
  });
}

// Import a verified mark scheme from the bank's import folder: keep it as a
// source of its question paper, already in the library, with the answers read
// from it, then remove the import copy. Returns { path, sha256, summary, warning }.
// followers: returns the next read scheme behind it, { file, intakePath, slot,
// joined() }, or nothing; each saved with it is given saved, or unknown (keepSource).
export async function publishSchemeIntake(bank, file, intakePath, slot, followers) {
  stage("waitPDF");
  await slot?.ready;
  if (slot?.prepMs != null) detail({ ahead: slot.prepMs });
  if (slot?.timedOut) throw slot.timedOut;
  let saved;
  const group = [];
  const gather = followers && (async () => {
    const follower = await followers();
    if (follower) group.push(follower);
    return follower;
  });
  try { saved = await publishSchemeSource(bank, file, { sourcePath: intakePath, slot, followers: gather }); }
  finally { if (slot) publicationStage = ""; }
  saved = await removeIntakeCopy(bank, saved, intakePath);
  for (const follower of group) if (follower.kept) follower.saved = await removeIntakeCopy(bank, follower.kept, follower.intakePath);
  return saved;
}

// Keep verified source material (an IB case study or pre-released statement,
// a Cambridge insert or transcript) from the import folder, linked by identity to the papers
// it serves, then remove the import copy. identified: its intake check.
// followers: returns the next material behind it, { file, intakePath, identified,
// slot, joined() }, or nothing; each saved with it is given saved, or unknown (keepSource).
export async function publishMaterialIntake(bank, file, intakePath, identified, slot, followers) {
  if (!bank.dbHandle || !bank.handle) throw new Error("Open the library folder with write access to import.");
  const source = await materialSource(file, intakePath, identified, slot);
  let saved;
  const group = [];
  const gather = followers && (async () => {
    const follower = await followers();
    // Refused here: its own turn says why, and the save goes without the rest.
    try { if (follower) follower.source = await materialSource(follower.file, follower.intakePath, follower.identified, follower.slot); }
    catch { return; }
    if (follower) group.push(follower);
    return follower;
  });
  stage("link");
  try { saved = await keepSource(bank, file, source, slot, "Reloading source material", gather); }
  finally { if (slot) publicationStage = ""; }
  saved = await removeIntakeCopy(bank, saved, intakePath);
  for (const follower of group) if (follower.kept) follower.saved = await removeIntakeCopy(bank, follower.kept, follower.intakePath);
  return saved;
}

// What the library records of verified source material.
async function materialSource(file, intakePath, identified, slot) {
  const m = identified.metadata, material = isPaperMaterial(identified.kind, m?.type);
  // A Cambridge examiner report or grade threshold sheet, or an IB subject report, serves its whole series, under each printed syllabus.
  const ibReport = identified.kind === "examiner_report" && identified.board === "IB";
  const threshold = (ibReport || (["examiner_report", "grade_threshold"].includes(identified.kind) && (identified.board ?? "Cambridge") === "Cambridge")) && identified.series?.length === 4;
  // A recording prints no identity: its filename's claim is kept only once a person confirmed it.
  const recording = identified.kind === "resource" && cambridgeRecordingTypes.includes(m?.type) && identified.media_type === "audio/mpeg" &&
    identified.evidence === "filename" && Boolean(identified.confirmation?.at);
  if ((!material && !recording && !threshold) || (!recording && identified.validation?.state !== "verified") || !(identified.paper || threshold))
    throw new Error("Only verified source material or a confirmed recording can be kept here.");
  const { sourcePath: repositoryPath } = await import("./whiskers/catalogue.js");
  const [board, code, year, series, component, variant, ...language] = threshold ? [...identified.series, "", ""] : identified.paper;
  // The sheet's printed tables are kept with it (schema/grade-thresholds.md).
  // A sheet that cannot be read is still kept; its workspace reads it again.
  let thresholds;
  if (identified.kind === "grade_threshold" || ibReport) {
    const client = slot?.client ?? new ExtractionClient();
    try { thresholds = await client.readSeries(file, ibReport ? "ib_boundaries" : identified.kind); }
    catch (error) { console.warn(`${file.name}: thresholds not read. ${error.message}`); }
    finally { if (!slot?.client) client.cancel(); }
  }
  return { sha256: identified.sha256, size: file.size,
    path: repositoryPath(m, identified.syllabus_reference?.qualification, recording ? ".mp3" : undefined),
    kind: identified.kind, filename: file.name, sourcePath: intakePath, paper: threshold ? [board, code, year, series, "", ""] : identified.paper, identification: identified,
    metadata: recording ? { ...m, media: identified.media, confirmation: identified.confirmation } : thresholds ? { ...m, thresholds } : m,
    ...(recording && { mediaType: "audio/mpeg" }),
    // Reports of one subject and session differ by level, time zone and language; a
    // report may be on two sessions.
    identities: ibReport ? (m.report_sessions ?? [[year, series]]).map((each) => [board, code, ...each, m.part ?? "", m.timezone ?? "", m.language ?? ""])
      : board !== "IB" || identified.kind !== "pre_release_material"
      // Material serves exactly the paper its cover prints, under each printed
      // syllabus and in its language; a recording, the paper its confirmed filename
      // names; a threshold sheet, its series (component and variant blank).
      ? [...new Set(m.syllabus)].map((each) => [board, each, year, series, component, variant ?? "", ...language])
      // One IB case study serves every time zone and both sessions of its year.
      : (m.sessions ?? [m.session]).map((series) => [board, code, year, series, component, ""]) };
}

async function removeIntakeCopy(bank, saved, intakePath) {
  stage("cleanup");
  try {
    await cleanupSelectedIntake({ handle: bank.handle }, (path) => bank.files.read("repository/" + path),
      [{ sha256: saved.sha256, intake_path: intakePath }], { [saved.sha256]: saved.path }, () => {});
  } catch (error) {
    saved.warning = "Library saved. Intake cleanup incomplete: " + (error?.message ?? String(error));
  }
  return saved;
}

// Keep the other original of a paper whose cover two syllabi share (0581 beside
// 0580: different bytes, same paper) as another source of the paper already in
// the library, without extracting it, then remove the import copy.
export async function publishSharedOriginal(bank, file, intakePath, slot) {
  if (!bank.dbHandle || !bank.handle) throw new Error("Open the library folder with write access to import.");
  stage("waitPDF");
  await slot?.ready;
  stage("pdf");
  const client = slot?.client ?? new ExtractionClient();
  let identified;
  try {
    const bytes = file instanceof Blob ? file : new File([await file.arrayBuffer()], file.name, { type: file.type });
    identified = await client.inspect(bytes);
  } finally { if (!slot?.client) client.cancel(); }
  if (identified.identification_engine !== "whiskers-js" || identified.kind !== "question_paper" ||
      identified.validation?.state !== "verified" || !identified.paper || !(identified.metadata?.syllabus?.length > 1))
    throw new Error(`${file.name} was not verified as a question paper shared by two syllabi.`);
  const { sourcePath: repositoryPath } = await import("./whiskers/catalogue.js");
  const path = repositoryPath(identified.metadata, identified.syllabus_reference?.qualification);
  const source = { sha256: identified.sha256, size: file.size, path, kind: "question_paper", filename: file.name,
    metadata: identified.metadata, identification: identified, sourcePath: intakePath, paper: identified.paper };
  stage("link");
  let saved;
  try { saved = await keepSource(bank, file, source, slot, "Reloading paper"); }
  finally { if (slot) publicationStage = ""; }
  return removeIntakeCopy(bank, saved, intakePath);
}

// Read the answers of a mark scheme already in the library again, replacing
// this importer's earlier reading. source: the library document; file: its original.
// followers: returns the next scheme already read, { source, file, slot, joined() },
// or nothing; each saved with it is given saved, or unknown.
export async function publishSchemeExtraction(bank, source, file, slot, followers) {
  const { dbHandle, dbDirectory } = bank;
  if (!dbHandle) throw new Error("Open the library folder with write access to extract.");
  if (await digest(file) !== source.sha256) throw new Error("The original PDF does not match the saved mark scheme.");
  // Maintenance reopens the original: match both the verified bytes and
  // the filename before reusing an earlier reading of that PDF.
  const prepared = preparedSchemes.get(slot);
  preparedSchemes.delete(slot);
  const assignments = await bank.glyphAssignments();
  const reused = prepared?.file.name === file.name && prepared?.result.identified.sha256 === source.sha256 &&
    sameSchemeInputs(prepared, assignments);
  stage("pdf");
  const { identified, scheme } = reused ? prepared.result : await readSchemeFile(file, slot?.client, assignments);
  detail({ mode: reused ? "reused" : "inline" });
  stage("link");
  if (identified.sha256 !== source.sha256) throw new Error("The original PDF changed while it was being read.");
  if (!scheme.entries.length && !levelsOnly(scheme)) throw new Error(`No answers could be read (layout: ${scheme.structure.variant}).`);
  const schema = await librarySchema();
  return navigator.locks.request("peep-library:" + bank.id, async () => {
    await checkSidecars(dbDirectory, dbHandle.name);
    const baseline = await dbHandle.getFile(), room = saveRoom(bank.id);
    const head = await bank.prepareSchemeExtraction(baseline, schema, { documentId: source.id, sha256: source.sha256, scheme });
    detail({ foreignKeys: head.foreignKeyMs });
    const group = [];
    let changes = head;
    while (followers && await room(changes)) {
      const next = await followers();
      if (!next) break;
      try {
        const ahead = preparedSchemes.get(next.slot);
        preparedSchemes.delete(next.slot);
        if (!ahead || ahead.file.name !== next.file.name || ahead.result.identified.sha256 !== next.source.sha256 ||
            !sameSchemeInputs(ahead, assignments) ||
            await digest(next.file) !== next.source.sha256) continue;
        const read = ahead.result.scheme;
        if (!read.entries.length && !levelsOnly(read)) continue;
        changes = await bank.prepareSchemeExtraction(baseline, schema,
          { documentId: next.source.id, sha256: next.source.sha256, scheme: read, overlay: changes });
        group.push(Object.assign(next, { summary: changes.summary }));
      } catch { /* Refused on these pages: its own turn says why. */ }
      finally { next.joined(); }
    }
    if (group.length) detail({ schemes: group.length + 1 });
    const saving = performance.now();
    let published;
    try {
      published = await commitLibrary(bank, baseline, changes);
      stage("reload");
      const scope = slot ? { documents: [source, ...group.map(member => member.source)].map(({ id }) => id) } : undefined;
      if (!await bank.reload(undefined, published, scope)) throw new Error("Saved, but the library view did not refresh. Reopen the library.");
    } catch (error) {
      if (published || error?.name === "PublicationUnknown") for (const member of group) member.unknown = error;
      throw error;
    }
    saveTook(performance.now() - saving);
    for (const member of group) member.saved = { summary: member.summary };
    return { summary: head.summary, variant: scheme.structure.variant };
  });
}

// Save a syllabus reading: one the person has reviewed (syllabus-dialog.js), or
// one from the import folder, whose reviewer says so (syllabus-intake.js).
// verified: source key -> SHA-256 of the original PDF that was checked.
// Imports and updates keep saving, so this waits its turn and prepares again
// on the library as it then is.
export async function publishSyllabusReading(bank, text, verified, identity, { reviewer = "library user", attempts = 20, onRetry } = {}) {
  const { dbHandle, dbDirectory } = bank;
  if (!dbHandle || !bank.handle) throw new Error("Open the library folder with write access to save a syllabus.");
  const payloadSha256 = await digest(new TextEncoder().encode(text));
  const changes = await personalSave(bank, async (baseline, schema) => {
    await checkSidecars(dbDirectory, dbHandle.name);
    return bank.prepareSyllabus(baseline, schema, { text, payloadSha256, verified, identity, reviewer });
  }, { attempts, onRetry });
  return changes.summary;
}

// Record syllabus PDFs that are in place in the repository (syllabus-intake.js).
export const publishSyllabusPdfs = (bank, pdfs) => personalSave(bank, async (baseline) => {
  await checkSidecars(bank.dbDirectory, bank.dbHandle.name);
  return bank.prepareSyllabusPdfs(baseline, pdfs);
}, { attempts: 2 });

// Save a file of syllabus tags from the import folder (syllabus-intake.js), by
// the same route. Resolves to { added, present, unplaced, already }.
export async function publishSyllabusTags(bank, text, { attempts = 2 } = {}) {
  const { dbHandle, dbDirectory } = bank;
  if (!dbHandle || !bank.handle) throw new Error("Open the library folder with write access to save syllabus tags.");
  const payloadSha256 = await digest(new TextEncoder().encode(text));
  const changes = await personalSave(bank, async (baseline, schema) => {
    await checkSidecars(dbDirectory, dbHandle.name);
    return bank.prepareSyllabusTags(baseline, schema, { text, payloadSha256 });
  }, { attempts });
  return changes.summary;
}

// Store the list the library opens with (library-listing.js) when it holds none
// that is current, or holds one not yet in pieces. Nothing on view
// changes. Takes the document lock as imports and maintenance do, so none of
// them prepares a save against the file this one replaces.
export function publishListing(bank) {
  const { id, dbHandle, dbDirectory } = bank;
  if (!id || !dbHandle || !bank.handle) return Promise.resolve(false);
  return navigator.locks.request("peep-whiskers:" + id, () => navigator.locks.request("peep-library:" + id, async () => {
    if (bank.closed) return false;
    const started = performance.now();
    const schema = await librarySchema();
    await checkSidecars(dbDirectory, dbHandle.name);
    const baseline = await dbHandle.getFile();
    const changes = await bank.prepareListing(baseline, schema);
    if (!changes || bank.closed) return false;
    await bank.rebase(await commitLibrary(bank, baseline, changes));
    bank.listing = { stored: true, packed: true };
    console.log(`Peep library list stored in ${((performance.now() - started) / 1000).toFixed(1)} s`);
    return true;
  }));
}

// Move originals filed under the wrong qualification folder (whiskers/
// catalogue.js refiledPath): copies in the right place first, then their paths
// in one save, then the old files. A stop at any point leaves every path the
// library holds with its file. Resolves to the number moved.
export async function refileOriginals(bank, batch = 50) {
  if (!bank.id || !bank.dbHandle || !bank.handle) return 0;
  const refused = new Set(), note = await coversRead(bank.id), last = await bank.lastOriginal(await bank.dbHandle.getFile());
  let moved = 0;
  for (let more = true; more && !bank.closed;) {
    more = await moveOriginals(bank, async (baseline) =>
      (await bank.misfiled(baseline, batch + refused.size, undefined, note.placed)).filter(({ path }) => !refused.has(path)), refused, (count) => { moved += count; });
  }
  if (!bank.closed && !refused.size) await note.keep({ placed: last });
  if (moved) console.log(`Peep moved ${moved} originals to where they belong`);
  return moved;
}

// One batch of refileOriginals under the library's locks. choose(baseline) →
// the moves to make; refused collects the paths of those that could not be
// made. Resolves to whether to look for more. While another program holds the
// library or a save of its own comes first, nothing was saved: it lets others
// have the library and tries again, from the library as it then is, for as long
// as it stays open.
async function moveOriginals(bank, choose, refused, done) {
  for (let attempt = 0; !bank.closed; attempt++) {
    try { return await moveBatch(bank, choose, refused, done); }
    catch (error) {
      if (error?.name !== "LibraryBusy" && !changedUnderneath(error)) throw error;
      const seconds = Math.min(10 * 2 ** attempt, 300);
      console.warn(`Originals not refiled yet, trying again in ${seconds} s: ${error.message}`);
      await new Promise(resolve => setTimeout(resolve, seconds * 1000));
    }
  }
  return false;
}
function moveBatch(bank, choose, refused, done) {
  const { id, dbHandle, dbDirectory, handle } = bank;
  if (!id || !dbHandle || !handle) return Promise.resolve(false);
  return navigator.locks.request("peep-whiskers:" + id, () => navigator.locks.request("peep-library:" + id, async () => {
    if (bank.closed) return false;
    await checkSidecars(dbDirectory, dbHandle.name);
    const baseline = await dbHandle.getFile();
    const found = await choose(baseline);
    if (!found.length) return false;
    const repository = await handle.getDirectoryHandle("repository");
    const moves = [];
    for (const move of found) {
      if (!move.to && !move.released) { moves.push(move); continue; } // Only its record changes.
      try {
        await inspectOriginal(repository, move.path, move.sha256, true);
        if (move.released) {
          // Back to import/ first, so that the file is never in neither place.
          await publish(await handle.getDirectoryHandle("import", { create: true }), "Several schemes in one file/" + move.released.name, await bank.files.repositoryFile(move.path), move.sha256);
          moves.push(move);
          continue;
        }
        await publish(repository, move.to, await bank.files.repositoryFile(move.path), move.sha256);
        moves.push(move);
      } catch (error) {
        refused.add(move.path);
        console.warn(`${move.path} stays where it is: ${error.message}`);
      }
    }
    if (!moves.length) return true;
    const changes = await bank.prepareRefile(baseline, moves);
    const published = await commitLibrary(bank, baseline, changes);
    const placed = moves.filter(({ to, released }) => to || released);
    done(placed.length);
    if (placed.length < moves.length) console.log(`Peep joined ${moves.length - placed.length} waiting mark schemes to their papers`);
    for (const { path } of placed)
      await removeOriginal(repository, path).catch((error) => console.warn(`${path} was copied, not removed: ${error.message}`));
    await removeFigures(repository, changes.removedFigures).catch((error) => console.warn("Could not remove obsolete figures.", error));
    return Boolean(await bank.reload(undefined, published, changes.scope));
  }));
}

// What this identification has looked at, kept outside the library, so that
// opening it again looks only at originals added since, and a pass that was
// stopped goes on where it was. By the ID of originals: placed, those whose
// places refileOriginals checked; through, those refileMaterial read; again,
// those of them to try once more. files: the hashes of the courses' covers read.
async function coversRead(id) {
  const key = "peep:covers-read:" + id, version = components.metadata.version;
  let note;
  try { note = keptCovers ? await keptCovers.read() : JSON.parse(localStorage.getItem(key)); } catch { /* Looked at again. */ }
  const { through = 0, placed = 0, files = [], again = [] } = note?.version === version ? note : {};
  const held = { through, placed, files, again };
  return Object.assign(held, { async keep(changed) {
    const before = JSON.stringify(held);
    if (JSON.stringify(Object.assign(held, changed)) === before) return;
    try {
      if (keptCovers) await keptCovers.write({ version, ...held }); else localStorage.setItem(key, JSON.stringify({ version, ...held }));
    } catch { /* Looked at again next time. */ }
  } });
}

// Teachers' notes, cards and inserts stored as question papers by an earlier
// identification: once for each of its versions, the covers of question papers
// whose filenames do not call them one are read again, one at a time and
// without holding the library, and those now known as material of their paper
// are filed as that (misfiled.js materialMoves). So are notices kept as the
// pre-release material they are about, which take its place, and IB papers kept
// under a language alone, which go to the course their cover prints. A file of
// several mark schemes kept as one of them goes back to import/, to be opened. A paper in the exam being made,
// or with a person's work on it, stays and is named in the console.
export async function refileMaterial(bank, batch = 50) {
  const { id, dbHandle, handle } = bank;
  if (!id || !dbHandle || !handle) return 0;
  const file = await dbHandle.getFile(), last = await bank.lastOriginal(file), note = await coversRead(id);
  const files = new Set(note.files);
  const client = new ExtractionClient(), refused = new Set();
  const stays = (path, reason) => console.warn(`${path} stays as it is: ${reason}`);
  const waiting = await bank.namedOtherwise(file, { through: note.through, again: note.again });
  const courses = waiting.filter(({ course }) => course), others = waiting.slice(courses.length);
  const again = new Set(others.filter(({ id }) => note.again.includes(id)).map(({ id }) => id));
  const retry = ({ id, sha256, course }) => course ? files.delete(sha256) : again.add(id);
  let moved = 0;
  // A course's documents together: its paper moves whole, or not at all.
  for (let next = 0; next <= others.length; next += batch) {
    const reading = others.slice(next, next + batch), found = [];
    for (const each of [...(next ? [] : courses), ...reading]) {
      if (bank.closed) return moved;
      const { id, path, sha256, name, course, flaw, bundle } = each;
      if (files.has(sha256)) continue;
      try {
        const original = await bank.files.repositoryFile(path);
        const { validation, kind, metadata, sha256: bytes, bundle: several } = await client.inspect(new File([await original.arrayBuffer()], name, { type: "application/pdf" }));
        if (bundle) { if (bytes === sha256 && several) found.push({ id, path, sha256, bundle }); }
        else if (bytes === sha256 && validation?.state === "verified" && (course || flaw || isPaperMaterial(kind, metadata?.type))) found.push({ id, path, sha256, kind, metadata, course, flaw });
        if (course) files.add(sha256); else again.delete(id);
      } catch (error) { retry(each); stays(path, error.message); }
    }
    for (let at = 0; at < found.length && !bank.closed; at += batch) {
      await moveOriginals(bank, async (baseline) => {
        const free = found.slice(at, at + batch).filter((each) => {
          if (!examDocuments().includes(each.sha256)) return true;
          retry(each);
          stays(each.path, "It is in the exam being made.");
        });
        const { moves, held } = await bank.misfiled(baseline, batch, free);
        for (const { path, reason } of held) stays(path, reason);
        return moves;
      }, refused, (count) => { moved += count; });
    }
    if (bank.closed) return moved;
    for (const each of found) if (refused.has(each.path)) retry(each);
    const through = next + batch < others.length ? reading.at(-1).id : last;
    await note.keep({ through: Math.max(note.through, through), files: [...files], again: [...again] });
  }
  if (moved) console.log(`Peep filed ${moved} documents where their covers say they belong`);
  return moved;
}

// Maths second opinions, several papers in one save: each is an entry of its
// run's diagnostics and replaces no content.
export async function publishSecondOpinions(bank, entries) {
  return navigator.locks.request("peep-library:" + bank.id, async () => {
    const baseline = await bank.dbHandle.getFile();
    const changes = await bank.prepareOpinions(baseline, entries);
    await bank.rebase(await commitLibrary(bank, baseline, changes));
  });
}

// Readings that gave the stored output, many in one save: each is noted beside
// its run and replaces nothing. Returns the documents noted.
// quiet: asked before the commit, it lets the readers' questions of this version
// end, and gives back what lets them ask again (hosted-maintenance.js).
// report: given the save's steps for the log (library-worker.js sameSave).
export async function publishSame(bank, entries, quiet, report) {
  return navigator.locks.request("peep-library:" + bank.id, async () => {
    const baseline = await bank.dbHandle.getFile();
    const changes = await bank.prepareSame(baseline, await librarySchema(), entries);
    report?.(changes.steps);
    const reopen = await quiet?.();
    try { await bank.rebase(await commitLibrary(bank, baseline, changes)); }
    finally { reopen?.(); }
    return changes.kept;
  });
}

// Judge further which documents wait to be read again (whiskers/work.js), as far
// as a few seconds reach. The caller holds the document lock.
export async function publishWork(bank) {
  return navigator.locks.request("peep-library:" + bank.id, async () => {
    const baseline = await bank.dbHandle.getFile();
    // A browser copies the whole library at each save, so there one save does more.
    const changes = await bank.prepareWork(baseline, await librarySchema(), globalThis.PEEP_WORKER ? 4 : 30);
    await bank.rebase(await commitLibrary(bank, baseline, changes));
  });
}

// A failed extraction is recorded without replacing any content.
export async function publishMaintenanceFailure(bank, candidate, message) {
  return navigator.locks.request("peep-library:" + bank.id, async () => {
    const baseline = await bank.dbHandle.getFile();
    const changes = await bank.prepareFailure(baseline, candidate, message, await librarySchema());
    await bank.rebase(await commitLibrary(bank, baseline, changes));
  });
}
