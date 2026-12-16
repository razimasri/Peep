import { bankFiles } from "./bank-files.js";
import { ExtractionClient } from "./extraction-client.js";
import { browserEngine, jsImport } from "./development-engine.js";
import { readBank, readQuestion } from "./browse-questions.js";
import { checkSidecars } from "./library-storage.js";
import { digest } from "./ui.js";
import { newestFirst } from "./intake-order.js";
import { readFileSnapshot } from "./file-snapshot.js";
import { debugSnapshot } from "./debug-snapshot.js";

const $ = (id) => document.getElementById(id);
let sqlite;

export async function savedExtraction(bank, source) {
  const image = await (await readFileSnapshot(() => bank.dbHandle.getFile(), 'library database')).arrayBuffer();
  const result = await bank.databaseClient.documentResult(image, source.id);
  if (!result) return null;
  for (const asset of result.assets) {
    const file = await readFileSnapshot(() => bank.files.repositoryFile(asset.path), `database asset ${asset.path}`);
    if (!file || await digest(file) !== asset.sha256) throw new Error('Missing or changed database asset: ' + asset.path);
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 32768) binary += String.fromCharCode(...bytes.subarray(offset, offset + 32768));
    asset.base64 = btoa(binary);
  }
  return result;
}

export function openSqlite() {
  sqlite ??= window.initSqlJs({
    locateFile: (name) => new URL("./vendor/sql.js/" + name, import.meta.url).href,
  }).catch((error) => {
    sqlite = undefined;
    throw error;
  });
  return sqlite;
}

function settings(key, value) {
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
      transaction.oncomplete = () => { storage.close(); resolve(operation.result); };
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
  const databases = entries.filter((entry) => isDatabase(entry) && !/^(import|repository)\//i.test(entry.path));
  if (databases.length === 1) return databases[0].file;
  const preferred = databases.filter(({ file }) => file.name.toLowerCase() === "bank.sqlite");
  if (preferred.length === 1) return preferred[0].file;
  throw new Error(databases.length
    ? "Several databases were found. Choose a library folder containing database/bank.sqlite."
    : "This folder does not contain a Peep library. Choose an existing library, or create a library in an empty folder.");
}

async function prepareBank({ name, entries = [], handle, file = chooseDatabase(entries) }) {
  const SQL = await openSqlite();
  const path = entries.find((entry) => entry.file === file)?.path ?? "database/bank.sqlite";
  let dbDirectory = handle;
  let dbHandle;
  const parts = path.split("/");
  const filename = parts.pop();
  if (handle) {
    for (const part of parts) dbDirectory = await dbDirectory.getDirectoryHandle(part);
    await checkSidecars(dbDirectory, filename);
    dbHandle = await dbDirectory.getFileHandle(filename);
  } else if (entries.some((entry) => ["-wal", "-shm", "-journal"].some((suffix) => entry.path === path + suffix))) {
    throw new Error("Close the library in its original application before copying it.");
  }
  const databaseClient = new ExtractionClient(() => {}, { keepAlive: true, engine: browserEngine });
  let snapshot = dbHandle ? await dbHandle.getFile() : file;
  let database;
  let generation = 0;
  let closed = false;
  try {
    database = new SQL.Database(new Uint8Array(await snapshot.arrayBuffer()));
    database.run("PRAGMA trusted_schema=OFF; PRAGMA query_only=ON");
    if (!database.exec("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='file_content'").length) {
      throw new Error("This library uses separate files. Create a new library and re-import the sources.");
    }
    const contents = readBank(database);
    let id;
    let storageIssue;
    if (handle) {
      try { id = await browserLibrary(handle); }
      catch (error) { id = crypto.randomUUID(); storageIssue = "Could not remember this library. " + error.message; }
    }
    return {
      id, name, handle, dbDirectory, dbHandle, storageIssue, databaseClient,
      get closed() { return closed; },
      async reload(expectedDigest, visibleQuestion) {
        if (!dbHandle) return;
        const requested = ++generation;
        await checkSidecars(dbDirectory, filename);
        let published;
        const bytes = await readFileSnapshot(async () => {
          published = await dbHandle.getFile();
          return published;
        }, "saved library database", { bytes: true });
        if (expectedDigest && await digest(bytes) !== expectedDigest) throw new Error("Library changed before reload.");
        if (requested !== generation || closed) return;
        const next = new SQL.Database(new Uint8Array(bytes));
        try {
          next.run("PRAGMA trusted_schema=OFF; PRAGMA query_only=ON");
          const contents = readBank(next);
          // Sample after asynchronous reads so intervening navigation wins.
          // Verify the historical detail before retiring the old snapshot.
          const pin = visibleQuestion?.();
          if (pin) {
            const owner = next.exec("SELECT question_id FROM question_revision WHERE id=?", [pin.revision])[0]?.values[0]?.[0];
            if (pin.bank !== this || owner == null || pin.key !== "saved:" + owner)
              throw new Error("The visible question revision no longer matches this library.");
            readQuestion(next, pin.revision);
          }
          Object.assign(this, contents);
        } catch (error) { next.close(); throw error; }
        database.close();
        database = next;
        snapshot = published;
        return true;
      },
      updateSnapshot(file) {
        if (!closed) {
          snapshot = file;
          generation++;
        }
      },
      ...contents, files: bankFiles(handle, entries, path => {
        if (closed) return null;
        const value = database.exec(`SELECT f.media_type,c.content FROM local_file f
          JOIN file_content c ON c.file_id=f.id WHERE f.relative_path=?`, [path])[0]?.values?.[0];
        return value ? { mediaType: value[0], image: value[1] } : null;
      }),
      assessVersions: jsImport ? null : async () => databaseClient.planMaintenance(await snapshot.arrayBuffer(), {}),
      pdfs: entries.map((entry) => entry.file).filter(isPdf), matches: new Map(),
      readQuestion: (revision) => readQuestion(database, revision),
      readDebugRevision: (documentId, revision) => readQuestion(database, revision, documentId),
      debugQuestion: (original, documentId, revisionId) =>
        databaseClient.debugQuestion(debugSnapshot(database, SQL, documentId, revisionId), original, documentId, revisionId),
      close() { closed = true; database.close(); databaseClient.cancel(); },
    };
  } catch (error) {
    databaseClient.cancel();
    database?.close();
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

export async function* importEntries(bank) {
  let folder;
  try {
    folder = await bank.handle.getDirectoryHandle("import");
  } catch (error) {
    if (error.name === "NotFoundError") return;
    throw error;
  }
  // Stream directory handles instead of sorting an entire flat archive first.
  async function* walk(directory, prefix) {
    for await (const entry of directory.values()) {
      const path = prefix + entry.name;
      if (entry.kind === "directory") yield* walk(entry, path + "/");
      else yield { path, file: await entry.getFile() };
    }
  }
  yield* walk(folder, "import/");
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
  const [SQL, response] = await Promise.all([openSqlite(), fetch(new URL("./question_bank.sql", import.meta.url))]);
  if (!response.ok) throw new Error("Could not load the Peep database schema.");
  const database = new SQL.Database();
  let contents;
  try {
    database.run(await response.text());
    contents = database.export();
  } finally {
    database.close();
  }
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

export function manageSavedBank({ changed, canSwitch, prepareSwitch = async () => {}, returnToBank, notify }) {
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
    }
  }

  function resume() {
    launcher.hidden = true;
    $("bank-workspace").hidden = false;
    returnToBank();
  }

  function show(bank) {
    const previous = current;
    current = bank;
    if (bank.handle) {
      recent = bank.handle;
      void settings("last-bank", recent).catch(() => {});
    }
    changed(bank, false);
    previous?.close();
    resume();
  }

  async function openHandle(handle) {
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
    show(await prepareBank({ name: handle.name, handle, entries, file }));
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
    await prepareSwitch();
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
      show(await prepareBank({ name, entries }));
      notify("This folder is open for browsing. To import, open it with direct folder access in a supported browser.");
    });
  };

  $("new-bank").onclick = () => {
    interacted = true;
    if (!canPick) { report("Creating a library requires direct folder access in a standalone browser tab."); return; }
    void run("Choose an empty folder, or create one in the folder picker…", async () => {
      const handle = await window.showDirectoryPicker({ id: "peep-bank-location", mode: "readwrite" });
      const file = await withLock("peep-initialize-bank", () => initializeFolder(handle));
      show(await prepareBank({ name: handle.name, handle, file }));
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
      changed(bank, true);
      const count = bank.matches.size - before;
      return count ? "Matched " + count + (count === 1 ? " original PDF." : " original PDFs.") : "No additional originals matched the selected files.";
    }, notify);
  };

  if (canPick) {
    void settings("last-bank").then(async (handle) => {
      if (!handle || interacted) return;
      recent = handle;
      showOpenOptions();
      if (await handle.queryPermission({ mode: "read" }) === "granted" && !interacted) {
        await run("Reopening your library…", () => openHandle(handle));
      }
    }).catch(() => {});
  }
}
