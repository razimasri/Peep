// "Merge another library into this one…": open the other library (an exported
// ZIP or a library folder), show what would be added, then add it in batches.
// Each batch is one ordinary guarded save, so a merge can stop between batches
// and be run again: what is already here is recognised and skipped.
import { element } from "./ui.js";
import { count, removeTemporary, size } from "./export-dialog.js";
import { checkSidecars, commitLibrary } from "./library-storage.js";
import { inspectOriginal, publish } from "./repository.js";
import { digest } from "./ui.js";
import { hostedViewer, request, withHostedWriter } from "./server-files.js";
import { readZip, zipBlob } from "./zip-reader.js";

const $ = (id) => document.getElementById(id);
const AREA = "peep-merge";
// Changed pages prepared for one save. Web and the Hosted viewer rewrite the
// whole database file on each save, so fewer, larger saves are better.
const BATCH = 96 * 1024 * 1024;
const cancelledError = () => new DOMException("Merge cancelled.", "AbortError");

// Paths of the original files under repository/ (figures are named by hash and checked one by one).
async function originalPaths(repository) {
  const paths = new Set();
  async function walk(directory, prefix) {
    const folders = [];
    for await (const entry of directory.values()) {
      if (entry.kind === "directory") { if (prefix || entry.name !== "assets") folders.push([entry, prefix + entry.name + "/"]); }
      else paths.add(prefix + entry.name);
    }
    for (let i = 0; i < folders.length; i += 8) await Promise.all(folders.slice(i, i + 8).map((folder) => walk(...folder)));
  }
  if (repository) await walk(repository, "");
  return paths;
}
const folderAt = (handle, name) => handle.getDirectoryHandle(name).catch((error) => { if (error.name === "NotFoundError") return null; throw error; });

// The other library: its database for the worker, and its files by repository path.
async function fromZip(file) {
  const entries = await readZip(file);
  const database = [...entries.keys()].filter((path) => /(^|\/)database\/bank\.sqlite$/.test(path)).sort((a, b) => a.length - b.length)[0];
  if (!database) throw new Error("This ZIP file does not hold a Peep library.");
  const root = database.slice(0, -"database/bank.sqlite".length) + "repository/";
  return { name: file.name, database: { zip: file, entry: entries.get(database) },
    paths: async () => new Set([...entries.keys()].filter((path) => path.startsWith(root)).map((path) => path.slice(root.length))),
    read: async (path) => { const entry = entries.get(root + path); return entry ? zipBlob(file, entry) : null; } };
}
async function fromFolder(handle) {
  let directory, file;
  try {
    directory = await handle.getDirectoryHandle("database");
    file = await (await directory.getFileHandle("bank.sqlite")).getFile();
  } catch (error) {
    if (error.name === "NotFoundError") throw new Error("This folder does not hold a Peep library. Choose the folder that contains “database” and “repository”.");
    throw error;
  }
  await checkSidecars(directory, "bank.sqlite");
  const repository = await folderAt(handle, "repository");
  return { name: handle.name, handle, database: { file }, paths: () => originalPaths(repository),
    async read(path) {
      let place = repository;
      try {
        if (!place) return null;
        const parts = path.split("/");
        for (const part of parts.slice(0, -1)) place = await place.getDirectoryHandle(part);
        return await (await place.getFileHandle(parts.at(-1))).getFile();
      } catch (error) { if (error.name === "NotFoundError") return null; throw error; }
    } };
}

function mergeWorker() {
  const url = new URL("./library-merge-worker.js", import.meta.url), pending = new Map();
  if (globalThis.PEEP_NATIVE_SQLITE) url.searchParams.set("nativeCommit", "1");
  const worker = new Worker(url, { type: "module" });
  let sequence = 0;
  const fail = (error) => { for (const { reject } of pending.values()) reject(error); pending.clear(); };
  worker.onmessage = ({ data }) => {
    const waiting = pending.get(data.id);
    if (!waiting) return;
    if (data.progress) { waiting.progress?.(data.progress); return; }
    pending.delete(data.id);
    if (data.error) waiting.reject(Object.assign(new Error(data.error.message), { name: data.error.name })); else waiting.resolve(data.result);
  };
  worker.onerror = (event) => fail(new Error(event.message || "The merge could not start."));
  return {
    ask: (type, message, progress) => new Promise((resolve, reject) => {
      pending.set(++sequence, { resolve, reject, progress });
      worker.postMessage({ id: sequence, type, ...message });
    }),
    stop() { worker.terminate(); fail(cancelledError()); },
  };
}

// Copy a file into the open library, if it is what the other library recorded.
async function copyFile(other, repository, { path, into = path, sha256 }) {
  try { if (await inspectOriginal(repository, into, sha256, false) === "verified") return "present"; }
  catch (error) { if (/collision/i.test(error.message)) return "blocked"; throw error; }
  const blob = await other.read(path);
  if (!blob || await digest(blob) !== sha256) return "missing";
  await publish(repository, into, blob, sha256);
  return "copied";
}

// published(): the open library was changed and its view should be read again.
export function installMergeDialog(currentBank, published) {
  const dialog = $("merge-dialog");
  let bank, other, worker, area, preview, active = null;

  const say = (text) => { $("merge-status").textContent = text; };
  function progress({ label, value, max, unit }) {
    const bar = $("merge-progress");
    bar.hidden = false;
    if (value > 0) { bar.max = max; bar.value = value; } else bar.removeAttribute("value");
    say(label + (value > 0 ? unit === "bytes" ? ` · ${size(value)} of ${size(max)}` : ` · ${Math.min(value, max).toLocaleString()} of ${max.toLocaleString()}` : "") + "…");
  }
  function refreshControls() {
    for (const id of ["merge-zip", "merge-folder", "merge-options"]) $(id).disabled = Boolean(active);
    $("merge-start").disabled = Boolean(active) || !preview?.useful;
    $("merge-cancel").hidden = !active;
    $("merge-options").hidden = !preview?.useful;
    if (!active) $("merge-progress").hidden = true;
  }
  const lines = (id, items) => {
    const ul = element("ul");
    for (const item of items) ul.append(element("li", item));
    $(id).replaceChildren(...items.length ? [ul] : []);
  };
  function heldList(title, items) {
    if (!items.length) return [];
    const details = element("details"), ul = element("ul");
    for (const item of items.slice(0, 200)) ul.append(element("li", `${item.title}: ${item.reason}.`));
    if (items.length > 200) ul.append(element("li", `and ${(items.length - 200).toLocaleString()} more.`));
    details.append(element("summary", title), ul);
    return [details];
  }
  async function forget() {
    worker?.stop();
    worker = other = preview = undefined;
    if (area) { const name = area; area = undefined; await removeTemporary(AREA, name).catch(() => {}); }
  }

  // One operation at a time; cancelling is safe at any point, because the open
  // library changes only when a prepared batch is saved, which is never cut short.
  async function attempt(work) {
    active = { cancel() { active.cancelled = true; say("Cancelling…"); if (!active.saving) worker?.stop(); } };
    refreshControls();
    try { await work(); }
    catch (error) {
      const stopped = active.cancelled || error.name === "AbortError";
      const kept = active.saved ? "What was already added stays; run the merge again to add the rest."
        : active.copied ? `No paper was added. ${count(active.copied, "original file")} had already been copied, and will be used if you run the merge again.` : "Nothing was changed.";
      say(stopped ? active.choosing ? "" : "Cancelled. " + kept : `${error.message}${active.saved || active.copied ? " " + kept : ""}`);
      if (stopped && !active.choosing) { lines("merge-summary", []); await forget(); }
    } finally { active = null; refreshControls(); }
  }
  const check = () => {
    if (active.cancelled) throw cancelledError();
    if (bank.closed) throw new Error("This library was closed, so the merge stopped.");
  };

  async function compare(open) {
    await forget();
    lines("merge-summary", []);
    $("merge-result").replaceChildren();
    progress({ label: "Opening the other library", value: 0 });
    await removeTemporary(AREA);
    const found = await open();
    if (found.handle && await found.handle.isSameEntry(bank.handle)) throw new Error("That is the library you have open. Choose a different one.");
    check();
    const response = await fetch(new URL("./question_bank.sql", import.meta.url), { cache: "no-store" });
    if (!response.ok) throw new Error("Could not load Peep's library format.");
    other = found;
    worker = mergeWorker();
    area = AREA + "-" + crypto.randomUUID();
    const result = await reading(async () => {
      if (!worker.ready) { await worker.ask("open", { other: other.database, area, schema: await response.text() }, progress); worker.ready = true; }
      return worker.ask("preview", { file: await bank.dbHandle.getFile() }, progress);
    });
    check();
    progress({ label: "Looking for original files", value: 0 });
    const theirs = await other.paths(), mine = await originalPaths(await folderAt(bank.handle, "repository"));
    check();
    // New documents' files, and files this library should have but does not.
    const files = result.originals.filter(({ path }) => theirs.has(path));
    const lost = result.known.filter(({ path, into }) => theirs.has(path) && !mine.has(into));
    preview = { ...result, files: [...files, ...lost], useful: result.units > 0 || lost.length > 0 || result.flags + result.checks > 0 };
    const { add, same } = result, bytes = preview.files.reduce((sum, file) => sum + file.bytes, 0);
    lines("merge-summary", [
      result.units ? `Adds ${count(add.papers, "paper")}, ${count(add.questions, "question")} and ${count(add.documents, "document")}.` : "Nothing new to add: this library already holds everything here that can be merged.",
      ...(add.entries ? [`Lists ${count(add.entries, "paper", "papers")} you already have under another syllabus too.`] : []),
      ...(add.syllabuses ? [`Adds ${count(add.syllabuses, "topic list")}.`] : []),
      ...(add.glyphs ? [`Adds ${count(add.glyphs, "symbol reading")} someone confirmed. Peep may update papers that use those symbols.`] : []),
      ...(same.papers || same.documents ? [`Already here, and kept as they are: ${count(same.papers, "paper")}, ${count(same.documents, "document")}.`] : []),
      ...(result.different ? [`${count(result.different, "question")} in ${count(result.differentPapers, "paper")} read differently in the other library. Yours are kept.`] : []),
      ...(result.absent ? [`${count(result.absent, "question")} of papers you already have exist only in the other library. They are not added, because the two readings divide those papers differently.`] : []),
      ...(result.glyphsDiffer ? [`${count(result.glyphsDiffer, "symbol")} read differently there. Your readings are kept.`] : []),
      ...(result.left.length ? [`Never merged: ${result.left.join("; ")}.`] : []),
    ]);
    $("merge-summary").append(...heldList(`${count(result.held.length, "item")} held back because the two libraries disagree`, result.held));
    $("merge-originals-label").textContent = preview.files.length ? `Copy ${count(preview.files.length, "original file")} (${size(bytes)})` : "The other library has no original files to copy";
    $("merge-originals").disabled = !preview.files.length;
    $("merge-originals").checked = preview.files.length > 0;
    const notes = result.flags + result.checks;
    $("merge-notes").checked = false;
    $("merge-notes").closest("label").hidden = !notes;
    $("merge-notes-label").textContent = `Bring its flags (${result.flags.toLocaleString()}) and “looks right” checks (${result.checks.toLocaleString()}) too. Choose this for another library of your own.`;
    $("merge-backup-label").textContent = `First keep a copy of this library’s database (${size(bank.loadedFile?.size ?? (await bank.dbHandle.getFile()).size)})`;
    say(preview.useful ? "Nothing has been changed yet." : "");
    if (!preview.useful) await forget();
  }

  // Another writer can replace the file while it is read; look again.
  async function reading(operation) {
    for (let attempt = 0; ; attempt++) {
      try { return await operation(); }
      catch (error) {
        if (!["LibraryChanged", "LibraryBusy", "NotReadableError"].includes(error.name) || active.cancelled || attempt === 4) throw error;
        await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
      }
    }
  }

  async function keepCopy() {
    progress({ label: "Copying this library’s database", value: 0 });
    if (hostedViewer) return (await (await request("backup", bank.handle.path, { method: "POST" })).json()).name;
    const file = await bank.dbHandle.getFile(), name = `bank before merge ${new Date().toISOString().slice(0, 19).replace("T", " ").replaceAll(":", "-")}.sqlite`;
    const target = await bank.dbDirectory.getFileHandle(name, { create: true }), writer = await target.createWritable();
    let done = 0;
    try {
      for (const reader = file.stream().getReader(); ;) {
        const { done: ended, value } = await reader.read();
        if (ended) break;
        check();
        await writer.write(value);
        progress({ label: "Copying this library’s database", value: done += value.length, max: file.size, unit: "bytes" });
      }
      await writer.close();
      if ((await target.getFile()).size !== file.size) throw new Error("The copy of this library’s database is incomplete, so the merge did not start.");
    } catch (error) {
      await writer.abort().catch(() => {});
      await bank.dbDirectory.removeEntry(name).catch(() => {});
      throw error;
    }
    return name;
  }

  async function merge() {
    const originals = $("merge-originals").checked && !$("merge-originals").disabled ? preview.files : [], backup = $("merge-backup").checked, notes = $("merge-notes").checked;
    const added = { papers: 0, questions: 0, documents: 0, entries: 0, syllabuses: 0 }, failed = [], files = { copied: 0, missing: [], blocked: [] };
    const total = preview.units;
    let kept, finished = 0, noted;
    // Save prepared changes; baseline is the file they were made from.
    const save = (baseline, changes) => navigator.locks.request("peep-library:" + bank.id, async () => {
      check();
      active.saving = true;
      try {
        progress({ label: "Saving", value: 0 });
        const saved = await commitLibrary(bank, baseline, changes);
        active.saved = true;
        await bank.rebase(saved);
      } finally { active.saving = false; }
    });
    progress({ label: hostedViewer ? "Waiting for the importer to pause" : "Waiting for the library", value: 0 });
    await withHostedWriter(bank, () => navigator.locks.request("peep-whiskers:" + bank.id, async () => {
      check();
      if (backup) kept = await keepCopy();
      const repository = await bank.handle.getDirectoryHandle("repository", { create: true });
      const copy = async (file) => {
        check();
        const outcome = await copyFile(other, repository, file);
        if (outcome === "copied") active.copied = ++files.copied; else if (outcome !== "present") files[outcome].push(file.path);
      };
      try {
        // Originals first: a saved paper then never points at a file still to come.
        const size_ = originals.reduce((sum, file) => sum + file.bytes, 0);
        let bytes = 0;
        for (const file of originals) {
          progress({ label: "Copying original files", value: bytes, max: size_, unit: "bytes" });
          await copy(file);
          bytes += file.bytes;
        }
        for (let remaining = total; remaining > 0;) {
          const result = await reading(async () => {
            check();
            const baseline = await bank.dbHandle.getFile();
            const batch = await worker.ask("add", { file: baseline, skip: failed.map(({ key }) => key), limit: BATCH },
              ({ done }) => progress({ label: "Adding papers and documents", value: finished + done, max: Math.max(total, finished + done) }));
            check();
            for (const figure of batch.figures) await copy(figure);
            if (batch.documents.length || batch.added.syllabuses) await save(baseline, batch.changes);
            return batch;
          });
          for (const key of Object.keys(added)) added[key] += result.added[key];
          failed.push(...result.failed);
          finished += Math.max(0, remaining - result.remaining);
          remaining = result.remaining;
        }
        if (notes) noted = await reading(async () => {
          check();
          progress({ label: "Adding flags and checks", value: 0 });
          const baseline = await bank.dbHandle.getFile(), result = await worker.ask("notes", { file: baseline });
          if (result.flags + result.checks) await save(baseline, result.changes);
          return result;
        });
      } finally {
        // The copy of the database is only worth keeping once something was added.
        if (kept && !active.saved) { await bank.dbDirectory.removeEntry(kept).catch(() => {}); kept = undefined; }
        if (active.saved || files.copied) await published();
      }
    }));
    $("merge-summary").replaceChildren();
    lines("merge-result", [
      ...(total ? [`Added ${count(added.papers, "paper")}, ${count(added.questions, "question")} and ${count(added.documents, "document")}.`] : []),
      ...(added.entries ? [`Listed ${count(added.entries, "paper")} you already had under another syllabus too.`] : []),
      ...(added.syllabuses ? [`Added ${count(added.syllabuses, "topic list")}.`] : []),
      ...(originals.length ? [`Copied ${count(files.copied, "file")}.`] : []),
      ...(noted ? [`Added ${count(noted.flags, "flag")} and ${count(noted.checks, "check")}.${noted.differ ? ` ${count(noted.differ, "check")} not added, because this library reads the question differently.` : ""}`] : []),
      ...(files.missing.length ? [`${count(files.missing.length, "file")} could not be copied because the other library’s file is missing or has changed: ${files.missing.slice(0, 5).join(", ")}${files.missing.length > 5 ? "…" : ""}`] : []),
      ...(files.blocked.length ? [`${count(files.blocked.length, "file")} not copied because a different file is already in its place: ${files.blocked.slice(0, 5).join(", ")}${files.blocked.length > 5 ? "…" : ""}`] : []),
      ...(kept ? [`The database as it was is kept in this library’s database folder as “${kept}”. Delete it when you are happy with the merge.`] : []),
    ]);
    $("merge-result").append(...heldList(`${count(failed.length, "item")} could not be added`, failed), ...heldList(`${count(preview.held.length, "item")} held back because the two libraries disagree`, preview.held));
    await forget();
    say("Merge finished.");
  }

  $("merge-library").onclick = () => {
    const next = currentBank();
    if (!next?.dbHandle) return;
    dialog.showModal();
    if (active) return;
    if (bank !== next) {
      bank = next;
      void forget();
      lines("merge-summary", []);
      $("merge-result").replaceChildren();
      say("");
    }
    refreshControls();
  };
  dialog.addEventListener("close", () => {
    if (active || !preview) return;
    lines("merge-summary", []);
    say("");
    void forget().then(refreshControls);
  });
  $("merge-zip").onclick = () => $("merge-file").click();
  $("merge-file").onchange = (event) => {
    const [file] = event.target.files;
    event.target.value = "";
    if (file) void attempt(() => compare(() => fromZip(file)));
  };
  $("merge-folder").onclick = () => void attempt(async () => {
    active.choosing = true;
    const handle = await window.showDirectoryPicker({ id: "peep-merge", mode: "read" });
    active.choosing = false;
    await compare(() => fromFolder(handle));
  });
  $("merge-cancel").onclick = () => active?.cancel();
  $("merge-start").onclick = () => void attempt(merge);
}
