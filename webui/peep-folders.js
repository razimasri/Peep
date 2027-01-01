import { hostedViewTiming } from "./hosted-view-timing.js";
import { hostedViewer, sharedViewer, sharedFolder, workerFolder, serverFiles, encodeServerHandles, decodeServerHandles } from "./server-files.js";
import { AUTHORING_FILE } from "./authoring-db.js";
import { bankFiles } from "./bank-files.js";
import { mergeBank } from "./browse-questions.js";
import { ExtractionClient } from "./extraction-client.js";
import { LibraryClient } from "./library-client.js";
import { checkSidecars, publishListing, refileMaterial, refileOriginals, removeStaleSwaps } from "./library-storage.js";
import { digest } from "./ui.js";
import { examDate, newestFirst, readPriority, underPath } from "./intake-order.js";

const $ = (id) => document.getElementById(id);
function settings(key, value, raw = false) {
  if (serverFiles) {
    key = "server:" + key;
    if (!raw && value !== undefined) value = encodeServerHandles(value);
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("peep", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("settings");
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Folder memory is busy."));
    request.onsuccess = () => {
      const storage = request.result;
      const transaction = storage.transaction("settings", value === undefined ? "readonly" : "readwrite");
      const store = transaction.objectStore("settings");
      const operation = value === undefined ? store.get(key) : store.put(value, key);
      transaction.oncomplete = () => { storage.close(); resolve(serverFiles && !raw ? decodeServerHandles(operation.result) : operation.result); };
      transaction.onabort = () => { storage.close(); reject(transaction.error); };
    };
  });
}

function withLock(name, operation) {
  return navigator.locks ? navigator.locks.request(name, operation) : operation();
}

function browserLibrary(handle) {
  return withLock("peep-folder-libraries", async () => {
    const banks = await settings("bank-libraries") ?? [];
    for (const bank of banks) {
      if (await handle.isSameEntry(bank.handle)) return bank.id;
    }
    const id = crypto.randomUUID();
    await settings("bank-libraries", [...banks, { handle, id }]);
    return id;
  });
}

async function* folderFiles(handle, prefix = "") {
  const children = [];
  for await (const entry of handle.values()) children.push(entry);
  children.sort((a, b) => newestFirst({ path: prefix + a.name }, { path: prefix + b.name }));
  for (const entry of children) {
    if (entry.kind === "directory") yield* folderFiles(entry, prefix + entry.name + "/");
    else yield { file: await entry.getFile(), path: prefix + entry.name };
  }
}

const isPdf = (file) => /\.pdf$/i.test(file.name);
const isDatabase = ({ file }) => /\.(?:sqlite3?|db)$/i.test(file.name);

function chooseDatabase(entries) {
  const canonical = entries.find(({ path }) => path === "database/bank.sqlite");
  if (canonical) return canonical.file;
  const databases = entries.filter((entry) => isDatabase(entry) && entry.path !== AUTHORING_FILE && !/^(import|repository)\//i.test(entry.path));
  if (databases.length === 1) return databases[0].file;
  const preferred = databases.filter(({ file }) => file.name.toLowerCase() === "bank.sqlite");
  if (preferred.length === 1) return preferred[0].file;
  throw new Error(databases.length
    ? "Several databases were found. Choose a library folder containing database/bank.sqlite."
    : "This folder does not contain a Peep library. Choose an existing library, or create a library in an empty folder.");
}

// progress: told { label, value, max } while the library is read in full.
// lookup: hold none of the library and look up what is asked for (Hosted's
// importer); { planning } gives the server's planning list as a Blob.
async function prepareBank({ name, entries = [], handle, file = chooseDatabase(entries), progress, paging, timing, lookup }) {
  const path = entries.find((entry) => entry.file === file)?.path ?? "database/bank.sqlite";
  let dbDirectory = handle;
  let dbHandle;
  const parts = path.split("/");
  const filename = parts.pop();
  if (handle) {
    for (const part of parts) dbDirectory = await dbDirectory.getDirectoryHandle(part);
    await checkSidecars(dbDirectory, filename);
    // Without a database handle the library is read only everywhere.
    if (!sharedViewer) dbHandle = await dbDirectory.getFileHandle(filename);
  } else if (entries.some((entry) => ["-wal", "-shm", "-journal"].some((suffix) => entry.path === path + suffix))) {
    throw new Error("Close the library in its original application before copying it.");
  }
  const databaseClient = new ExtractionClient(() => {}, { keepAlive: true });
  const library = new LibraryClient();
  // Question reads get their own connection so they never wait behind
  // update planning or save preparation in the main library worker.
  const reader = new LibraryClient();
  // The database file the view last accepted, so callers can skip a redundant reload.
  let current, materials;
  const follow = file => {
    current = file;
    materials = undefined;
    return reader.ask("rebase", { file });
  };
  let generation = 0;
  let pageRequest = 0;
  let closed = false;
  // The worker accepted a view this page has not finished taking.
  let behind = false;
  // The first plan of a looked-up library has its sources.
  let planFrom = false;
  // A sync client, or a Hosted server's own importer publishing every few
  // seconds, can change the file between reads. Look again before failing:
  // soon, since a change has just landed and the next is likeliest later.
  async function settled(operation, attempts = 12) {
    for (let attempt = 0; ; attempt++) {
      try { return await operation(); }
      catch (error) {
        if (error.name !== "LibraryChanged" || !dbHandle || closed || attempt === attempts - 1) throw error;
        await new Promise(resolve => setTimeout(resolve, Math.min(150 * (attempt + 1), 600)));
      }
    }
  }
  // A Hosted importer saves once a viewer has read nothing for five seconds
  // (server.mjs READ_LEASE). Unpacking a large library's list takes longer than
  // that without a read, and a save then sends the open back to its start: a
  // small read every two seconds holds the importer until the view is read.
  async function held(file, operation) {
    if (!hostedViewer || !dbHandle) return operation();
    const hold = () => { file.slice(0, 16).arrayBuffer().catch(() => {}); };
    hold();
    const timer = setInterval(hold, 2000);
    try { return await operation(); }
    finally { clearInterval(timer); }
  }
  // After a view is accepted. A large library takes long enough to list that it
  // may be saved again meanwhile: question reads then start from the newer file,
  // as view does, while the list stays that of the file it was read from.
  async function attach(file) {
    materials = undefined;
    let next = file;
    await settled(async () => {
      const latest = next ?? await dbHandle.getFile();
      next = undefined;
      await reader.ask("rebase", { file: latest });
    });
    current = file;
  }
  const view = (type, request, progress) => settled(async () => {
    try { return await reader.ask(type, request, progress); }
    catch (error) {
      if (error.name === "LibraryChanged" && dbHandle && !closed) await follow(await dbHandle.getFile());
      throw error;
    }
  });
  // Reads over much of the library (tag trees, counts, facts for lists) have a
  // connection of their own, opened when first wanted: a question someone opens
  // never waits behind them. It follows the view's file, or a newer one.
  let gatherer, gathered, seen;
  const background = (type, request, progress) => settled(async () => {
    if (closed) throw new Error("The library was closed.");
    gatherer ??= new LibraryClient();
    if (!gathered || seen !== current) {
      seen = current;
      gathered = current;
      await gatherer.ask("rebase", { file: gathered });
    }
    try { return await gatherer.ask(type, request, progress); }
    catch (error) {
      if (error.name === "LibraryChanged" && dbHandle && !closed) await gatherer.ask("rebase", { file: gathered = await dbHandle.getFile() });
      throw error;
    }
  });
  try {
    let id;
    let storageIssue;
    async function identify() {
      try { id = await browserLibrary(handle); }
      catch (error) { id = crypto.randomUUID(); storageIssue = "Could not remember this library. " + error.message; }
    }
    if (handle && paging) await identify();
    let first;
    // only: the syllabuses chosen for this library; null for all of it.
    const { only = null, page: initial } = paging?.start(id) ?? {};
    const cacheKey = id && "syllabus-view-v1:" + id;
    const remembered = only && cacheKey ? await settings(cacheKey, undefined, true).catch(() => null) : null;
    const cached = remembered?.choice === JSON.stringify(only) ? remembered : undefined;
    function rememberView(view, choice) {
      if (!cacheKey || !choice || !view.cacheMark?.cacheToken) return;
      const { documents, questions, identities, cacheMark: mark } = view;
      void settings(cacheKey, { choice: JSON.stringify(choice), mark,
        contents: { documents, questions, identities } }, true).catch(() => {});
    }
    timing?.mark("setup_and_cache");
    let openAttempts = 0;
    const contents = await settled(async () => {
      if (openAttempts++ > 0) timing?.mark("retry_wait");
      if (timing) progress?.({ label: "Getting the database snapshot" });
      try { first = dbHandle ? await dbHandle.getFile() : file; }
      finally { timing?.mark("database_snapshot"); }
      if (lookup) return library.ask("openLookup", { file: first });
      if (!only && initial) {
        let page;
        try { page = await library.ask("openPaged", { file: first, explorer: true, ...initial }, progress); }
        finally { timing?.mark("paged_read"); }
        if (page && !((page.window.bankTotal ?? page.window.total) <= paging.above)) return page;
      }
      try {
        return await held(first, () => library.ask("open", { file: first, only, cached }, progress));
      } finally { timing?.mark(only ? "selected_subject_read" : "full_read"); }
    });
    await library.ask("accept", { snapshot: contents.window?.snapshot });
    timing?.mark("accept_snapshot");
    await attach(first);
    timing?.mark("attach_reader");
    rememberView(contents, only);
    if (handle && !paging) await identify();
    if (handle && !sharedViewer) removeStaleSwaps(dbDirectory, filename, id).catch(() => {});
    return {
      id, name, handle, dbDirectory, dbHandle, storageIssue, databaseClient, openAttempts,
      // The syllabuses held (syllabus-chooser.js), or null for the whole library.
      only,
      // Whether the page holds less than the library: a page of it, or some syllabuses.
      get partial() { return Boolean(lookup || this.window || this.only); },
      lookup: Boolean(lookup),
      get closed() { return closed; },
      get loadedFile() { return current; },
      // published: the file a publisher has just saved and checked.
      // scope: { documents } when only those documents changed; their papers'
      // rows are read again and merged into the current view.
      // progress: as for prepareBank, for a reload that reads the library in full.
      // A reload without a scope asks only for what was saved since this view
      // was read (the worker's open, since); the worker reads in full when it
      // cannot tell, and this asks in full after a reload that did not finish.
      async reload(visibleQuestion, published, scope, progress, full = false, move) {
        if (!dbHandle && !full) return;
        const requested = ++generation;
        if (dbHandle) await checkSidecars(dbDirectory, filename);
        let opened;
        const previous = this.window;
        const paged = previous && !full;
        // full may name the syllabuses to hold from now on: { only }.
        const only = full && typeof full === "object" ? full.only : this.only;
        const visible = visibleQuestion ?? (this.window && paging.visible);
        // Where a reload's time went, for the page's timing line: reading (with
        // the copy to the page, over every attempt), accepting and attaching.
        const times = { attempts: 0 }, clock = performance.now();
        const lap = (name, since) => { times[name] = Math.round(performance.now() - since); return performance.now(); };
        let contents = await settled(async () => {
          times.attempts++;
          opened = published ?? (dbHandle ? await dbHandle.getFile() : file);
          if (lookup) return library.ask("openLookup", { file: opened });
          if (!paged) return held(opened, () => library.ask("open", { file: opened, scope, since: !scope && !full && !behind, only }, progress));
          if (move) return library.ask("openPaged", { file: opened, explorer: true,
            query: move.query, move, aroundId: move.direction === "query" ? move.anchor : undefined }, progress);
          const anchor = paging.anchor();
          return library.ask("openPaged", { file: opened, explorer: true, query: previous.query,
            aroundId: previous.rows.some(row => row.id === anchor) ? anchor : previous.rows[0]?.id }, progress);
        });
        if (requested !== generation || closed) return;
        // Sample after the slow read so intervening navigation wins.
        const pin = visible?.();
        if (pin && pin.bank !== this) throw new Error("The visible question revision no longer matches this library.");
        let since = lap("read", clock);
        behind = !paged;
        await library.ask("accept", { snapshot: contents.window?.snapshot, pin: pin && { key: pin.key, revision: pin.revision } });
        since = lap("accept", since);
        await attach(opened);
        since = lap("attach", since);
        times.changed = paged ? "paged" : contents.scope ? contents.scope.documents.length : "all";
        if (contents.scope) {
          const { documents, papers } = contents.scope;
          // An empty filtered delta can also mean a removal. Check the old
          // membership before reusing arrays and skipping the UI rebuild.
          if (!contents.documents.length && !contents.questions.length && !contents.identities.size) {
            const removed = new Set(documents), replaced = new Set(papers);
            times.unchanged = !(removed.size && this.documents.some(doc => removed.has(doc.id))) &&
              !(replaced.size && this.questions.some(question => replaced.has(question.paper)));
          }
          contents = times.unchanged ? {} : mergeBank(this, contents);
        }
        if (full) delete this.window;
        if (!paged) this.only = only;
        Object.assign(this, contents);
        if (full && !scope) rememberView(this, this.only);
        behind = false;
        lap("merge", since);
        this.reloadTimes = times;
        return true;
      },
      async page(direction, query, progress) {
        const request = ++pageRequest;
        const previous = this.window, version = generation;
        if (direction !== "query") query = previous.query;
        const placeChanged = JSON.stringify(query?.place) !== JSON.stringify(previous.query?.place);
        const position = direction === "query" ? { aroundId: placeChanged ? undefined : paging.anchor() } :
          direction === "next" ? { after: previous.next } :
          direction === "prev" ? { before: previous.prev } : { last: direction === "last" };
        let page;
        try {
          page = await library.ask("page", { snapshot: previous.snapshot, query, ...position }, progress);
        } catch (error) {
          if (closed || request !== pageRequest || previous !== this.window || version !== generation) return;
          // Opening another view or submitting another query was handled
          // above. A rebase can also interrupt a scan without changing the
          // visible generation; restart that request on the newer file.
          if (!dbHandle || !["LibraryChanged", "AbortError"].includes(error.name)) throw error;
          // A save invalidates the cursor. Reopen at the requested edge by
          // stable ID instead of dropping the keystroke or reusing its rank.
          const move = { direction, query, edge: (position.after ?? position.before)?.id, anchor: position.aroundId };
          if (await this.reload(undefined, undefined, undefined, progress, false, move)) return this.window;
          return;
        }
        if (closed || request !== pageRequest || previous !== this.window || version !== generation) return;
        if (page.total != null) {
          this.window = page;
          return page;
        }
        const start = direction === "next" ? previous.start + previous.rows.length :
          direction === "prev" ? previous.start - page.rows.length :
          direction === "last" ? previous.total - page.rows.length : 0;
        this.window = { ...page, start, total: previous.total };
        return this.window;
      },
      // A save that changed nothing on view.
      rebase: async file => { await library.ask("rebase", { file }); await follow(file); },
      // The pages that store this library's list (library-listing.js), or null.
      prepareListing: (file, schema) => library.ask("saveListing", { file, schema, lookup: Boolean(lookup) }),
      ...contents, files: bankFiles(handle, entries, path => closed ? null : view("asset", { path })),
      // Each attempt reads the library as it is now: the file on view may have
      // been replaced since, and then never reads. Assessing takes long enough
      // that a library saved throughout is left for the next refresh.
      async assessVersions(documents = this.only ? this.documents.map(source => source.id) : undefined) {
        const { candidates, unaffected } = await settled(async () =>
          library.ask("plan", { file: dbHandle && await dbHandle.getFile(), documents }), 3);
        return [...candidates, ...unaffected];
      },
      plan(file, options) {
        let latest = file;
        return settled(async () => {
          if (lookup && !planFrom) {
            const kept = await lookup.planning().catch(error => console.warn("Peep planning list not read: " + error.message));
            await library.ask("planFrom", { kept });
            planFrom = true;
          }
          const planned = latest ?? await dbHandle.getFile();
          latest = undefined;
          return library.ask("plan", { file: planned, options });
        });
      },
      misfiled: (file, limit, found, through) => library.ask("misfiled", { file, limit, found, through }),
      namedOtherwise: (file, since) => library.ask("namedOtherwise", { file, since }),
      lastOriginal: (file) => library.ask("lastOriginal", { file }),
      prepareRefile: (file, moves) => library.ask("refile", { file, moves }),
      prepareSyllabusPdfs: (file, pdfs) => library.ask("fileSyllabusPdfs", { file, pdfs }),
      prepareFailure: (file, candidate, message, schema) => library.ask("fail", { file, candidate, message, schema }),
      opinionInput: (file, candidate) => library.ask("opinionInput", { file, candidate }),
      prepareOpinions: (file, entries) => library.ask("opinionSave", { file, entries }),
      prepareRevert: (file, proof) => library.ask("revert", { file, proof }),
      prepareCorrection: (file, schema, record) => library.ask("correct", { file, schema, record }),
      prepareGlyphAssignment: (file, schema, assignment) => library.ask("assignGlyph", { file, schema, assignment }),
      prepareSource: (file, schema, source, overlay) => library.ask("catalogueSource", { file, schema, source, overlay }),
      prepareSchemeExtraction: (file, schema, request) => library.ask("extractScheme", { file, schema, ...request }),
      prepareSyllabus: (file, schema, request) => library.ask("importSyllabus", { file, schema, ...request }),
      prepareSyllabusTags: (file, schema, request) => library.ask("importSyllabusTags", { file, schema, ...request }),
      prepareQuestionFlag: (file, schema, flag) => library.ask("flagQuestion", { file, schema, flag }),
      prepareQuestionCheck: (file, schema, check) => library.ask("checkQuestion", { file, schema, check }),
      prepareQuestionPerformance: (file, schema, request) => library.ask("savePerformance", { file, schema, request }),
      reportPerformance: (document) => view("reportPerformance", { document }),
      prepareTagReview: (file, review) => library.ask("reviewSyllabusTags", { file, review }),
      questionTags: (question, board, code) => view("questionTags", { question, board, code }),
      statistics: (request, progress) => background("statistics", request, progress),
      examTopics: (questions) => view("examTopics", { questions }),
      pointChoices: (board, code) => view("pointChoices", { board, code }),
      proposedBelow: (points, least) => view("proposedBelow", { points, least }),
      glyphAssignments: () => view("glyphAssignments", {}),
      prepareReadingChoice: (file, choice) => library.ask("chooseReading", { file, choice }),
      questionFlags: (question) => view("questionFlags", { question }),
      questionChecks: (question) => view("questionChecks", { question }),
      reviewQueue: after => background("reviewQueue", { after }),
      checkedRevisions: (revisions) => view("checkedRevisions", { revisions }),
      interpretations: (revision) => view("interpretations", { revision }),
      // Remembered in this browser; read again in full after a week, for documents
      // whose identity was corrected.
      async seriesSubjects(progress) {
        const key = "peep:series-known:" + id;
        let kept;
        try { kept = JSON.parse(localStorage.getItem(key)); } catch { /* read in full */ }
        if (!(Date.now() - kept?.at < 7 * 86400000)) kept = null;
        const { known, subjects } = await background("seriesSubjects", { known: kept?.known }, progress);
        if (known.through !== kept?.known.through) try { localStorage.setItem(key, JSON.stringify({ at: kept?.at ?? Date.now(), known })); } catch { /* read again next time */ }
        return subjects;
      },
      seriesDocuments: (syllabus) => background("seriesDocuments", syllabus),
      exportChoices: () => background("exportChoices", {}),
      exportSummary: (selection) => background("exportSummary", { selection }),
      syllabusEditions: previous => view("syllabusEditions", { previous }),
      syllabusEdition: (request) => view("syllabusEdition", request),
      syllabusLinkSummary: () => background("syllabusLinkSummary", {}),
      syllabusLinks: (edition, other) => view("syllabusLinks", { edition, other }),
      syllabusChanges: (edition, parent) => view("syllabusChanges", { edition, parent }),
      prepareLinkReview: (file, verdicts) => library.ask("reviewSyllabusLinks", { file, verdicts }),
      topicTags: (syllabuses) => background("topicTags", { syllabuses }),
      schemeQuestions: (request) => background("schemeQuestions", request),
      suggestionFacts: (revisions) => background("suggestionFacts", { revisions }),
      syllabusList: () => view("syllabusList", {}),
      savedReadings: (digests) => view("savedReadings", { digests }),
      syllabusPdfs: (digests) => view("syllabusPdfs", { digests }),
      contentFacts: (revisions) => background("contentFacts", { revisions }),
      syllabusTagWords: (questions) => background("syllabusTagWords", { questions }),
      syllabusDirectory: () => view("syllabusDirectory", {}),
      paperTree: since => background("paperTree", { since }),
      authoringOrigins: refs => view("authoringOrigins", { refs }),
      fileSubjects: () => background("fileSubjects", {}),
      assetPage: filters => background("assetPage", filters),
      syllabusesOf: (request) => view("syllabusesOf", request),
      paperQuestions: (request) => view("paperQuestions", request),
      paperNames: () => background("paperNames", {}),
      syllabusTagTree: (questions, since) => background("syllabusTagTree", { questions, since }),
      humanReadings: (revisions) => background("humanReadings", { revisions }),
      correction: (ids) => view("correction", { ids }),
      // Keep just the current paper's materials. The detail reader is
      // replaced on every attach/rebase, even if the visible IDs survive.
      relatedSources({ paper, document, entries }) {
        const key = JSON.stringify([paper, document, entries.map(entry => entry.paper)]);
        if (materials?.key !== key) {
          const result = view("relatedSources", { paper, document, entries });
          materials = { key, result };
          result.catch(() => { if (materials?.result === result) materials = undefined; });
        }
        return materials.result;
      },
      source: document => view("source", { document }),
      referencePages: papers => view("referencePages", { papers }),
      lookupSources: items => view("lookupSources", {
        hashes: [...new Set(items.map(item => item.sha256).filter(Boolean))],
        papers: items.map(item => item.classification?.paper).filter(Boolean),
      }),
      pdfs: entries.map((entry) => entry.file).filter(isPdf), matches: new Map(),
      async examRevision({ key, revision, question, pinUnavailable }) {
        const current = question?.revision;
        if (current == null || revision == null || pinUnavailable || revision === current) return current;
        return await view("hasRevision", { key, revision }) ? revision : current;
      },
      readQuestion: (revision) => view("question", { revision }),
      readDebugRevision: (documentId, revision) => view("question", { revision, document: documentId }),
      close() { closed = true; library.close(); reader.close(); gatherer?.close(); databaseClient.cancel(); },
    };
  } catch (error) {
    databaseClient.cancel();
    library.close();
    throw new Error("Could not open " + file.name + " as a Peep library. " + error.message);
  }
}

export async function matchOriginals(bank, files, sources = bank.documents) {
  const candidates = new Map(sources.filter((source) => !bank.matches.has(source.sha256)).map((source) => [source.sha256, source]));
  const sizes = new Set([...candidates.values()].map((source) => source.size));
  for await (const file of files) {
    if (!sizes.has(file.size)) continue;
    const hash = await digest(file);
    if (candidates.delete(hash)) bank.matches.set(hash, file);
    if (!candidates.size) break;
  }
}

export async function findOriginal(bank, source) {
  const direct = await bank.files.repositoryFile(source.path);
  if (direct) await matchOriginals(bank, [direct], [source]);
  if (!bank.matches.has(source.sha256)) {
    if (bank.handle) {
      async function* intakeFiles() {
        for await (const { file } of importEntries(bank)) yield file;
      }
      await matchOriginals(bank, intakeFiles(), [source]);
    }
    await matchOriginals(bank, bank.pdfs, [source]);
  }
  return bank.matches.get(source.sha256);
}

// A listed file. Hosted lists files without downloading them; their bytes are read when checked.
export const openEntry = (entry) => entry.lazyFile ? entry.lazyFile() : entry.getFile();

// onSkip: called when an entry vanished mid-walk, so the listing is incomplete.
// known: paths already discovered, skipped before they are opened. It is asked
// about every file, with its entry.
// first: intake's order. Names matching it come before the rest, such as small
// files a workspace needs, and each part runs newest exam first. That lists every
// folder before the first file, by name only. Without it, files come as found.
// stopped: ends an ordered listing early; the caller must discard the result.
export async function* importEntries(bank, onSkip = () => {}, known = () => false, first, stopped = () => false) {
  let folder;
  try {
    folder = await bank.handle.getDirectoryHandle("import");
  } catch (error) {
    if (error.name === "NotFoundError") return;
    throw error;
  }
  // A sync client can move or replace entries mid-walk. Skip what has gone;
  // the next scan sees the folder as it then is.
  const gone = error => error?.name === "NotFoundError";
  // Prioritised folders and files are walked first (latest choice first); the
  // normal walk then skips what they covered.
  const covered = [];
  const isCovered = path => covered.some(prefix => underPath(path, prefix));
  async function* walk(directory, prefix) {
    try {
      for await (const entry of directory.values()) {
        if (stopped()) return;
        const path = prefix + entry.name;
        if (isCovered(path)) continue;
        if (entry.kind === "directory") { yield* walk(entry, path + "/"); continue; }
        if (!known(path, entry)) yield { path, entry };
      }
    } catch (error) {
      if (!gone(error)) throw error;
      onSkip();
    }
  }
  async function* files(directory, prefix) {
    let found = walk(directory, prefix);
    if (first) {
      const listed = [];
      for await (const { path, entry } of found)
        listed.push({ path, entry, early: first.test(entry.name), date: examDate({ path }) });
      found = listed.sort((a, b) => b.early - a.early || b.date - a.date || a.path.localeCompare(b.path));
    }
    for await (const { path, entry } of found) {
      if (stopped()) return;
      let file;
      try { file = await openEntry(entry); }
      catch (error) { if (gone(error)) { onSkip(); continue; } throw error; }
      yield { path, file };
    }
  }
  for (const prefix of readPriority(bank.id)) {
    if (!prefix.startsWith("import/") || isCovered(prefix)) continue;
    const parts = prefix.split("/").slice(1);
    try {
      let handle = folder;
      for (const part of parts.slice(0, -1)) handle = await handle.getDirectoryHandle(part);
      const last = parts.at(-1);
      let child;
      try { child = await handle.getDirectoryHandle(last); }
      catch (error) { if (error.name !== "TypeMismatchError" && error.name !== "NotFoundError") throw error; }
      if (child) yield* files(child, prefix + "/");
      else {
        const entry = await handle.getFileHandle(last);
        if (!known(prefix, entry)) yield { path: prefix, file: await entry.getFile() };
      }
    } catch (error) {
      if (!gone(error) && error.name !== "TypeMismatchError") throw error;
    }
    covered.push(prefix);
  }
  yield* files(folder, "import/");
}

export async function copyToImport(bank, file, directories = []) {
  if ((!directories.length && !isPdf(file)) || /[\/\\]/.test(file.name)) throw new Error("Choose a PDF to add to the import folder.");
  return withLock("peep-import-copy:" + bank.id, async () => {
    let folder = await bank.handle.getDirectoryHandle("import", { create: true });
    for (const part of directories) {
      if (!part || part === "." || part === ".." || /[\\/:]/.test(part)) throw new Error("Invalid archive path.");
      folder = await folder.getDirectoryHandle(part, {create: true});
    }
    let target;
    try {
      target = await folder.getFileHandle(file.name);
    } catch (error) {
      if (error.name !== "NotFoundError") throw error;
    }
    const path = ["import", ...directories, file.name].join("/");
    if (target) {
      const existing = await target.getFile();
      if (existing.size === file.size && await digest(existing) === await digest(file)) return { path, added: false };
      throw new Error(path + " already exists. Rename the PDF before adding it.");
    }
    target = await folder.getFileHandle(file.name, { create: true });
    const writable = await target.createWritable({ mode: "exclusive" });
    try {
      if ((await target.getFile()).size) throw new Error(path + " already exists.");
      await writable.write(file);
      await writable.close();
    } catch (error) {
      await writable.abort().catch(() => {});
      throw error;
    }
    return { path, added: true };
  });
}

async function initializeFolder(folder) {
  for await (const entry of folder.values()) {
    // Retry an interrupted initialization only when its scaffolding is empty.
    if (entry.kind === "directory" && ["import", "repository", "database"].includes(entry.name)) {
      for await (const child of entry.values()) {
        if (entry.name === "database" && child.name === "bank.sqlite" && child.kind === "file" &&
            (await child.getFile()).size === 0) continue;
        throw new Error("Choose an empty folder for a new library. This folder contains " + child.name + ".");
      }
    } else throw new Error("Choose an empty folder for a new library. This folder contains " + entry.name + ".");
  }
  const response = await fetch(new URL("./question_bank.sql", import.meta.url));
  if (!response.ok) throw new Error("Could not load the Peep database schema.");
  const library = new LibraryClient();
  let contents;
  try { contents = await library.ask("create", { schema: await response.text() }); }
  finally { library.close(); }
  await folder.getDirectoryHandle("import", { create: true });
  await folder.getDirectoryHandle("repository", { create: true });
  const directory = await folder.getDirectoryHandle("database", { create: true });
  const file = await directory.getFileHandle("bank.sqlite", { create: true });
  const writable = await file.createWritable({ mode: "exclusive" });
  try {
    if ((await file.getFile()).size) throw new Error("A database already exists in this folder.");
    await writable.write(contents);
    await writable.close();
  } catch (error) {
    await writable.abort().catch(() => {});
    throw error;
  }
  const savedFile = await file.getFile();
  if (await digest(savedFile) !== await digest(new Blob([contents]))) throw new Error("Could not verify the new library.");
  return savedFile;
}

export function manageSavedBank({ changed, canSwitch, prepareSwitch = async () => {}, returnToBank, notify, paging, lookup }) {
  const launcher = $("bank-start");
  const controls = [...launcher.querySelectorAll("button")];
  const canPick = window.self === window.top && typeof window.showDirectoryPicker === "function";
  let current;
  let recent;
  let busy = false;
  let interacted = false;

  function report(message) {
    $("folder-status").hidden = !message;
    $("folder-status").textContent = message;
  }

  async function run(message, operation, announce = report) {
    if (busy) return;
    busy = true;
    controls.forEach((control) => { control.disabled = true; });
    announce(message);
    try {
      announce((await operation()) ?? "");
    } catch (error) {
      announce(error.name === "AbortError" ? "" : error.message);
    } finally {
      busy = false;
      controls.forEach((control) => { control.disabled = false; });
      $("folder-progress").hidden = true;
    }
  }

  // Some reads report numbered steps; others only report their current stage.
  function reading({ label, value, max }) {
    const progress = $("folder-progress");
    if (Number.isFinite(value) && Number.isFinite(max) && max > 0) {
      report(`Reading the library: ${label} (step ${value + 1} of ${max})…`);
      Object.assign(progress, { max, value });
    } else {
      report(`Reading the library: ${label}…`);
      progress.removeAttribute("value");
    }
    progress.hidden = false;
  }

  function resume() {
    launcher.hidden = true;
    $("bank-workspace").hidden = false;
    returnToBank();
  }

  async function show(bank, timing) {
    const previous = current;
    current = bank;
    if (bank.handle) {
      recent = bank.handle;
      void settings("last-bank", recent).catch(() => {});
    }
    // A library opened without a current stored list, or with one not yet in
    // pieces, has the list stored now: requested before maintenance and imports
    // queue for the library, so that they build on the file this saves. A
    // looked-up library's list is only begun: its imports store the pieces.
    const listed = (!bank.partial || bank.lookup) && !hostedViewer && (!bank.listing?.stored || !bank.listing.packed)
      ? publishListing(bank).catch((error) => console.warn("Peep library list not stored: " + error.message)) : Promise.resolve();
    if (!bank.window && !hostedViewer && bank.handle)
      void listed.then(async () => {
        for (const refile of [refileOriginals, refileMaterial])
          await refile(bank).catch((error) => console.warn("Originals not refiled: " + error.message));
      });
    await changed(bank, false, timing);
    previous?.close();
    resume();
  }

  async function openHandle(handle) {
    const timing = hostedViewTiming("open library");
    let stage = "Finding the database";
    const started = performance.now();
    const waiting = timing && setInterval(() => {
      console.info(`[Peep timing] open library · waiting | ms: total=${Math.round(performance.now() - started)} | stage=${stage}`);
    }, 10_000);
    const progress = timing ? update => {
      stage = update.label;
      reading(update);
    } : reading;
    try {
      let file;
      try {
        const directory = await handle.getDirectoryHandle("database");
        file = await (await directory.getFileHandle("bank.sqlite")).getFile();
      } catch (error) {
        if (!["NotFoundError", "TypeMismatchError"].includes(error.name)) throw error;
      }
      const entries = [];
      if (!file) {
        for await (const entry of folderFiles(handle)) entries.push(entry);
        file = chooseDatabase(entries);
      }
      timing?.mark("find_bank");
      stage = "Opening database readers";
      const bank = await prepareBank({ name: handle.name, handle, entries, file, progress, paging, timing, lookup });
      stage = "Opening authoring and building the workspace";
      await show(bank, timing);
      timing?.mark("show_workspace");
      timing?.finish("ready", { mode: bank.window ? "paged" : bank.only ? "selected subjects" : "full",
        rows: bank.window?.rows.length ?? bank.questions?.length, total: bank.window?.total, attempts: bank.openAttempts });
    } catch (error) {
      timing?.mark("unfinished");
      timing?.finish("failed");
      throw error;
    } finally { clearInterval(waiting); }
  }

  function showOpenOptions() {
    $("load-bank").textContent = recent ? "Reopen " + recent.name : "Open existing library";
    $("choose-another-bank").hidden = !recent;
    $("choose-another-bank").textContent = "Choose another folder";
    $("choose-another-bank").onclick = pickExisting;
  }

  function pickExisting() {
    if (busy) return;
    interacted = true;
    if (!canPick) { $("bank-folder").click(); return; }
    void run("Opening library folder…", async () => {
      let handle;
      try {
        handle = await window.showDirectoryPicker({ id: "peep-bank", mode: "readwrite" });
      } catch (error) {
        if (!["SecurityError", "NotAllowedError"].includes(error.name)) throw error;
        $("choose-another-bank").hidden = false;
        $("choose-another-bank").textContent = "Open a read-only folder copy";
        $("choose-another-bank").onclick = () => $("bank-folder").click();
        throw new Error("Direct folder access was blocked. You can open a read-only copy to browse questions.");
      }
      await openHandle(handle);
    });
  }

  $("load-bank").onclick = () => {
    if (!recent) { pickExisting(); return; }
    interacted = true;
    const handle = recent;
    void run("Reopening library…", async () => {
      if (await handle.requestPermission({ mode: "readwrite" }) !== "granted") {
        if (await handle.queryPermission({ mode: "read" }) !== "granted") {
          throw new Error("Folder access was declined. Choose another folder or try reopening this library.");
        }
      }
      await openHandle(handle);
    });
  };

  $("choose-another-bank").onclick = pickExisting;
  $("change-bank").onclick = async () => {
    if (!canSwitch() || busy) { notify("Finish or cancel the current operation before changing libraries."); return; }
    if (await prepareSwitch() === false) return;
    if (!canSwitch() || busy) { notify("Finish or cancel the current operation before changing libraries."); return; }
    interacted = true;
    showOpenOptions();
    $("return-to-bank").hidden = false;
    report("");
    $("bank-workspace").hidden = true;
    launcher.hidden = false;
    $("bank-start-title").focus();
  };
  $("return-to-bank").onclick = resume;

  $("bank-folder").onchange = (event) => {
    const files = [...event.target.files];
    event.target.value = "";
    if (!files.length) return;
    const name = files[0].webkitRelativePath.split("/")[0];
    const entries = files.map((file) => ({ file, path: file.webkitRelativePath.slice(name.length + 1) }));
    void run("Reading library folder…", async () => {
      await show(await prepareBank({ name, entries, progress: reading, paging }));
      notify("This folder is open for browsing. To import, open it with direct folder access in a supported browser.");
    });
  };

  $("new-bank").onclick = () => {
    interacted = true;
    if (!canPick) { report("Creating a library requires direct folder access in a standalone browser tab."); return; }
    void run("Choose an empty folder, or create one in the folder picker…", async () => {
      const handle = await window.showDirectoryPicker({ id: "peep-bank-location", mode: "readwrite" });
      const file = await withLock("peep-initialize-bank", () => initializeFolder(handle));
      await show(await prepareBank({ name: handle.name, handle, file }));
    });
  };

  $("add-pdfs").onclick = () => $("pdf-files").click();
  $("pdf-files").onchange = (event) => {
    const files = [...event.target.files];
    event.target.value = "";
    if (!files.length || !current) return;
    const bank = current;
    void run("Matching originals by checksum…", async () => {
      const before = bank.matches.size;
      await matchOriginals(bank, files);
      await changed(bank, true);
      const count = bank.matches.size - before;
      return count ? "Matched " + count + (count === 1 ? " original PDF." : " original PDFs.") : "No additional originals matched the selected files.";
    }, notify);
  };

  if (globalThis.PEEP_WORKER) {
    void run("Opening server library…", () => openHandle(workerFolder()));
  } else if (sharedViewer) {
    void run("Opening the library…", () => openHandle(sharedFolder()));
  } else if (canPick) {
    void settings("last-bank").then(async (handle) => {
      if (!handle || interacted) return;
      recent = handle;
      showOpenOptions();
      if (await handle.queryPermission({ mode: "read" }) === "granted" && !interacted) {
        await run("Reopening your library…", () => openHandle(handle));
      }
    }).catch(error => console.warn("Could not restore the last library.", error));
  }
}
