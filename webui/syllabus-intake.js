// Syllabus readings (schema/ai-document, profile syllabus) in the import folder,
// named <anything>.peep-reading.json. Each is checked against its original PDFs as
// the dialog does (syllabus-dialog.js) and saved under the suggested edition when
// nothing of that is missing. intake.js decides when: this module only looks at the
// folder and saves one reading at a time. Files of syllabus tags
// (<anything>.peep-tags.json, syllabus-tags.js) and of links between syllabuses
// (<anything>.peep-links.json, syllabus-links.js) take the same turns, after the
// readings: such a file waits for the editions it names.
import { digest, syllabusLabel } from "./ui.js";
import { importEntries, openEntry } from "./peep-folders.js";
import { pathParts } from "./bank-files.js";
import { publish } from "./repository.js";
import { changedUnderneath, publishSyllabusReading, publishSyllabusTags } from "./library-storage.js";
import { stage } from "./hosted-performance.js";
import { readSyllabusReading } from "./syllabus-projection.js";
import { suggestIdentity } from "./syllabus-identity.js";
import { editionsNamed, readPointFile } from "./syllabus-links.js";

const REVIEWER = "imported from the folder, not checked by a person in the dialog";
export const isTags = (path) => /\.peep-(tags|links)\.json$/i.test(path);
export const isReading = (path) => /\.peep-reading\.json$/i.test(path) || isTags(path);
const fileName = (path) => path.slice(path.lastIndexOf("/") + 1);
const stamp = (file) => JSON.stringify([file.size, file.lastModified]);

// The originals of a reading among these files, by filename and then SHA-256:
// verified gains source key -> SHA-256. stopped: ends the search early.
// matched(source, file): told of each original as it is confirmed.
export async function matchSources(sources, files, verified, stopped = () => false, matched) {
  for await (const file of files) {
    if (stopped()) return;
    const named = sources.filter((source) => !verified[source.key] && source.filename === file.name);
    if (!named.length) continue;
    const sha256 = await digest(file);
    for (const source of named) if (source.sha256 === sha256) { verified[source.key] = sha256; matched?.(source, file); }
    if (sources.every((source) => verified[source.key])) return;
  }
}

// Where a syllabus's PDF is kept once a reading of it is saved, so that the
// import folder holds only what awaits import: under its own name, or under the
// start of its digest when another PDF there has that name. The library records
// the name and the digest, which is all it takes to find the PDF again.
const keptPaths = ({ filename, sha256 }) => [`syllabuses/${filename}`, `syllabuses/${sha256.slice(0, 8)}/${filename}`];

// The kept PDF of a source, or null: for a later reading of the same PDF.
export async function keptSource(bank, source) {
  for (const path of keptPaths(source)) {
    try {
      const file = await bank.files.read("repository/" + path);
      if (file && await digest(file) === source.sha256) return file;
    } catch { /* A name no repository path can hold, or a file in use. */ }
  }
  return null;
}

// Keep a saved reading's PDF and take it out of the import folder, with the
// folders that leaves empty. The copy is verified before the original goes.
async function keepSource(bank, source, { path, file }) {
  const repository = await bank.handle.getDirectoryHandle("repository", { create: true });
  for (const kept of keptPaths(source)) {
    try { await publish(repository, kept, file, source.sha256); }
    catch (error) { if (/collision/i.test(error.message)) continue; throw error; }
    const names = pathParts(path, true), name = names.pop(), parents = [];
    let directory = bank.handle;
    for (const segment of names) {
      parents.push({ parent: directory, segment });
      directory = await directory.getDirectoryHandle(segment);
    }
    if (await digest(await (await directory.getFileHandle(name)).getFile()) !== source.sha256) return;
    await directory.removeEntry(name);
    for (const { parent, segment } of parents.slice(1).reverse()) {
      try { await parent.removeEntry(segment); } catch { return; } // Not empty.
    }
    return;
  }
}
const notKept = (path) => (error) => console.warn(`${path} stays in the import folder: ${error.message}`);

// Whether a checked reading has anything to save, and why one cannot be used at all.
export const hasContent = ({ nodes, makeup }) => Boolean(nodes.length || makeup.components.length || makeup.routes.length || makeup.other.length);
export const unusable = (errors) => "This reading cannot be used. " + errors.slice(0, 8).join(" ") + (errors.length > 8 ? ` (${errors.length - 8} more)` : "");

// A file or the library is in use, or has just changed: no fault of the reading.
// Hosted refuses a save that a person's save overtook before it writes any of it
// (LibraryChanged); any other unknown outcome stops the import.
const contended = (error) => error.name === "PublicationUnknown" ? error.cause?.name === "LibraryChanged"
  : ["LibraryBusy", "NotFoundError"].includes(error.name) || changedUnderneath(error.cause ?? error);

// The code that decides what can be saved: the projection with all it imports,
// this module and the schema.
let rules;
async function currentRules() {
  if (rules) return rules;
  const urls = [new URL("./syllabus-projection.js", import.meta.url).href], texts = [];
  const read = async (url) => { texts.push(await (await fetch(url)).text()); return texts.at(-1); };
  for (const url of urls)
    for (const [, path] of (await read(url)).matchAll(/ from "(\.[^"]+)"/g)) {
      const imported = new URL(path, url).href;
      if (!urls.includes(imported)) urls.push(imported);
    }
  for (const name of ["./syllabus-intake.js", "./syllabus-tags.js", "./syllabus-links.js", "./question_bank.sql"]) await read(new URL(name, import.meta.url));
  return rules = await digest(new TextEncoder().encode(texts.join("\n")));
}

// What intake's record of checked files keeps of a reading, so that an unchanged
// one is read once. notice: the identity that an update notice, or a reading of
// changes alone, gives its syllabus.
async function describe(path, file) {
  const text = (await file.text()).trim();
  const record = { path, key: stamp(file), sha256: await digest(new TextEncoder().encode(text)), names: [] };
  if (isTags(path)) {
    try { record.editions = editionsNamed(readPointFile(text)); } catch { /* Its turn says what is wrong with it. */ }
    return record;
  }
  try {
    const { sources, syllabus, nodes } = JSON.parse(text);
    record.names = sources.map(({ filename }) => filename);
    if (sources[0].document_kind === "syllabus_update" || (nodes.length && nodes.every(({ kind }) => kind === "change"))) record.notice = syllabus.identity;
  } catch { /* Its turn says what is wrong with it. */ }
  return record;
}

// rows: intake's records of checked files, by path. remember(readings, removed)
// writes them. looked: called after each complete look at the folder.
export function readingIntake({ getBank, rows, remember, looked, stopped = () => false }) {
  // found: path -> { path, file, record, originals, grounds } of each reading in
  // the folder. saved: the digests the library holds. known: its syllabuses.
  let found = new Map(), saved = new Set(), known = [], seen = false, looking;

  const unsaved = () => [...found.values()].filter(({ record }) => !saved.has(record.sha256));
  // An update notice is saved onto the edition it is about, so it waits for that.
  // One that does not say which edition has its turn, which names what is missing.
  const has = (board, code, first) => known.some((syllabus) => syllabus.board === board && syllabus.code === code && syllabus.editions.includes(first));
  function waits({ record }) {
    if (record.editions) return !record.editions.every(({ board, code, first }) => has(board, code, first));
    if (!record.notice) return false;
    const { board, code, first } = suggestIdentity(record.notice, known).values;
    return Boolean(board && code && first) && !has(board, code, first);
  }
  const ready = () => unsaved().filter((reading) => !reading.record.failure && !waits(reading));

  // One walk of the folder by name, which opens only the readings and the PDFs
  // the unsaved ones name, and one question to the library: which it holds.
  async function list() {
    const bank = getBank(), next = new Map(), pdfs = [], changed = new Set(), wanted = new Map();
    let partial = false;
    for await (const { path, file } of importEntries(bank, () => { partial = true; }, (path, entry) => {
      if (/\.pdf$/i.test(path)) pdfs.push({ path, entry });
      return !isReading(path);
    }, undefined, stopped)) {
      const reading = { path, file, record: found.get(path)?.record ?? rows()?.get(path) };
      try {
        if (reading.record?.key !== stamp(file)) {
          reading.record = await describe(path, file);
          changed.add(reading);
        }
        next.set(path, reading);
      } catch { partial = true; /* It changed since it was listed. */ }
    }
    if (stopped()) return;
    if (partial) for (const [path, reading] of found) if (!next.has(path)) next.set(path, reading);
    let held = new Set(), syllabuses = [];
    if (next.size) {
      held = new Set(await bank.savedReadings([...next.values()].map(({ record }) => record.sha256)));
      syllabuses = await bank.syllabusList();
      for (const reading of next.values()) {
        reading.originals = [];
        // A saved reading's PDFs are wanted too: they are moved to where they are kept.
        if (reading.record.names?.length)
          for (const name of new Set(reading.record.names)) wanted.set(name, [...(wanted.get(name) ?? []), reading]);
      }
      for (const { path, entry } of pdfs) {
        if (stopped()) return;
        if (!wanted.has(fileName(path))) continue;
        try {
          const file = await openEntry(entry);
          for (const { originals } of wanted.get(fileName(path))) originals.push({ path, file });
        } catch { /* Gone since it was listed. */ }
      }
      // What a refusal is judged by. It stands until some of this changes.
      const code = await currentRules();
      for (const reading of next.values()) {
        const { record, originals } = reading;
        reading.grounds = JSON.stringify([code, ...originals.map(({ path, file }) => path + stamp(file)).sort()]);
        if (record.failure && (held.has(record.sha256) || record.failureEngine !== reading.grounds)) {
          delete record.failure;
          changed.add(reading);
        }
      }
    }
    if (stopped() || bank !== getBank()) return;
    found = next; saved = held; known = syllabuses; seen = next.size > 0;
    await remember([...changed], partial ? [] : [...rows()?.keys() ?? []].filter((path) => isReading(path) && !next.has(path)));
    // PDFs of readings saved before PDFs were kept, or saved through the dialog.
    for (const { record, file, originals } of next.values()) {
      if (!held.has(record.sha256) || !originals.length || !bank.handle) continue;
      try {
        const { sources } = JSON.parse(await file.text());
        for (const original of originals) {
          if (stopped()) return;
          const named = sources.filter(({ filename }) => filename === original.file.name);
          const sha256 = named.length ? await digest(original.file) : null;
          const source = named.find((candidate) => candidate.sha256 === sha256);
          if (source) await keepSource(bank, source, original);
        }
      } catch (error) { notKept(record.path)(error); }
    }
    if (!stopped()) looked();
  }

  return {
    // Whether a listed file is a reading, and so not one of intake's documents.
    claims(path) {
      const reading = isReading(path);
      seen ||= reading;
      return reading;
    },
    // Whether the folder has readings, as far as it has been listed.
    any: () => seen,
    look() {
      const mine = looking ??= list().catch((error) => console.warn("Syllabus readings not looked at: " + error.message))
        .finally(() => { if (looking === mine) looking = undefined; });
      return mine;
    },
    left: () => ready().length,
    refused: () => unsaved().filter(({ record }) => record.failure),
    waiting: () => unsaved().filter((reading) => !reading.record.failure && waits(reading)),
    // The next reading to save, syllabuses before update notices; none during a
    // look. It is off the list until it is refused or the folder is looked at again.
    take() {
      const [reading] = looking ? [] : ready().sort((a, b) =>
        isTags(a.path) - isTags(b.path) || Boolean(a.record.notice) - Boolean(b.record.notice) || a.path.localeCompare(b.path));
      if (reading) found.delete(reading.path);
      return reading;
    },
    // Resolves to what was saved, or to null when it is left for a later look.
    // Throws the reason why it cannot be saved.
    async save({ path, file, record, originals }) {
      const bank = getBank();
      try {
        stage("original");
        const text = (await file.text()).trim();
        if (isTags(path)) {
          const links = Boolean(readPointFile(text).links);
          stage("syllabus");
          const { added, present, unplaced } = await publishSyllabusTags(bank, text);
          const count = (n) => `${n} ${links ? "link" : "tag"}${n === 1 ? "" : "s"}`;
          const done = `${count(added)} saved as proposed` + (present ? `, ${present} already in the library` : "") + ".";
          if (!unplaced.length) { saved.add(record.sha256); return (links ? "Syllabus links: " : "Syllabus tags: ") + done; }
          // The others are saved; these are told like a refusal, until the file or Peep changes.
          throw new Error(`${count(unplaced.length)} could not be placed (${done}) ` + unplaced.slice(0, 8).map(({ tag, name, reason }) =>
            `${links ? "Link" : "Tag"} ${tag}${name ? ` (${name})` : ""}: ${reason}`).join(" ") + (unplaced.length > 8 ? ` (${unplaced.length - 8} more)` : ""));
        }
        const { plan, errors, suggested, problems } = readSyllabusReading(text, { known });
        if (!plan) throw new Error(unusable(errors));
        if (!hasContent(plan)) throw new Error("This reading holds nothing that can be saved.");
        if (problems.length) throw new Error(`The reading leaves out part of its edition. ${problems.join(" ")} Add a syllabus… in the Catalogue lets you do that for this file.`);
        const verified = {};
        const imported = new Map();
        await matchSources(plan.sources, originals.map((original) => original.file), verified, undefined,
          (source, file) => imported.set(source, originals.find((original) => original.file === file)));
        for (const source of plan.sources) if (!verified[source.key] && await keptSource(bank, source)) verified[source.key] = source.sha256;
        const missing = plan.sources.filter(({ key }) => !verified[key]).map(({ filename }) =>
          originals.some((original) => fileName(original.path) === filename) ? `${filename} in the import folder is not the version this reading was made from.`
            : `The PDF it was made from is neither in the import folder nor among the library's syllabuses: ${filename}.`);
        if (missing.length) throw new Error(missing.join(" "));
        stage("syllabus");
        // Two tries only: a person's save must not wait behind this one for long.
        const { already, identity } = await publishSyllabusReading(bank, text, verified, suggested.values, { reviewer: REVIEWER, attempts: 2 });
        saved.add(record.sha256);
        for (const [source, original] of imported) await keepSource(bank, source, original).catch(notKept(original.path));
        known = await bank.syllabusList();
        return `${already ? "Already in the library" : plan.notice ? "Update notice saved" : plan.whole ? "Syllabus saved" : "Part of a syllabus saved"}: ` +
          `${syllabusLabel(identity.board, identity.code, identity.title)}, first examined in ${identity.first}, version ${identity.version}.`;
      } catch (error) {
        if (!contended(error)) throw error;
        console.warn(`${path} is left for later: ${error.message}`);
        return null;
      }
    },
    refuse(reading, reason) {
      Object.assign(reading.record, { failure: reason, failureEngine: reading.grounds });
      found.set(reading.path, reading);
    },
    async reset() {
      await looking;
      found = new Map(); saved = new Set(); known = []; seen = false;
    },
  };
}
