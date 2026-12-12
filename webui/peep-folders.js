import { readBank, readQuestion } from "./browse-questions.js";
import { bankFiles } from "./bank-files.js";
import { digest } from "./ui.js";

const $ = (id) => document.getElementById(id);
let sqlite;

function openSqlite() {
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
  for await (const entry of handle.values()) {
    if (entry.kind === "directory") yield* folderFiles(entry, prefix + entry.name + "/");
    else yield { file: await entry.getFile(), path: prefix + entry.name };
  }
}

const isPdf = (file) => /\.pdf$/i.test(file.name);
const isDatabase = ({ file }) => /\.(?:sqlite3?|db)$/i.test(file.name);

function chooseDatabase(entries) {
  const canonical = entries.find(({ path }) => path === "database/bank.sqlite");
  if (canonical) return canonical.file;
  const databases = entries.filter(isDatabase);
  if (databases.length === 1) return databases[0].file;
  const preferred = databases.filter(({ file }) => file.name.toLowerCase() === "bank.sqlite");
  if (preferred.length === 1) return preferred[0].file;
  throw new Error(databases.length
    ? "Several databases were found. Choose a bank folder containing database/bank.sqlite."
    : "This folder does not contain a Peep database. Choose an existing bank, or create a bank in an empty folder.");
}

async function prepareBank({ name, entries = [], handle, file = chooseDatabase(entries) }) {
  const SQL = await openSqlite();
  const database = new SQL.Database(new Uint8Array(await file.arrayBuffer()));
  try {
    database.run("PRAGMA trusted_schema = OFF; PRAGMA query_only = ON;");
    const contents = readBank(database);
    let id;
    let storageIssue;
    if (handle) {
      try { id = await browserLibrary(handle); }
      catch (error) { storageIssue = "Browser storage for this bank is unavailable. " + error.message; }
    }
    return {
      id, name, handle, storageIssue, ...contents, files: bankFiles(handle, entries),
      pdfs: entries.map((entry) => entry.file).filter(isPdf), matches: new Map(),
      readQuestion: (revision) => readQuestion(database, revision),
      close: () => database.close(),
    };
  } catch (error) {
    database.close();
    throw new Error("Could not open " + file.name + " as a Peep bank. " + error.message);
  }
}

export async function matchOriginals(bank, files, sources = bank.documents) {
  const candidates = new Map(sources.filter((source) => !bank.matches.has(source.sha256)).map((source) => [source.sha256, source]));
  const sizes = new Set([...candidates.values()].map((source) => source.size));
  for await (const file of files) {
    if (!isPdf(file) || !sizes.has(file.size)) continue;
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
  yield* folderFiles(folder, "import/");
}

export async function copyToImport(bank, file) {
  if (!isPdf(file) || /[\/\\]/.test(file.name)) throw new Error("Choose a PDF to add to the import folder.");
  return withLock("peep-import-copy:" + bank.id, async () => {
    const folder = await bank.handle.getDirectoryHandle("import", { create: true });
    let target;
    try {
      target = await folder.getFileHandle(file.name);
    } catch (error) {
      if (error.name !== "NotFoundError") throw error;
    }
    const path = "import/" + file.name;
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
    throw new Error("Choose an empty folder for a new bank. This folder contains " + entry.name + ".");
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
  return file.getFile();
}

export function manageSavedBank({ changed, canSwitch, returnToBank, notify }) {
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
    $("load-bank").textContent = recent ? "Reopen " + recent.name : "Open existing bank";
    $("choose-another-bank").hidden = !recent;
    $("choose-another-bank").textContent = "Choose another folder";
    $("choose-another-bank").onclick = pickExisting;
  }

  function pickExisting() {
    if (busy) return;
    interacted = true;
    if (!canPick) { $("bank-folder").click(); return; }
    void run("Opening bank folder…", async () => {
      let handle;
      try {
        handle = await window.showDirectoryPicker({ id: "peep-bank", mode: "readwrite" });
      } catch (error) {
        if (!["SecurityError", "NotAllowedError"].includes(error.name)) throw error;
        $("choose-another-bank").hidden = false;
        $("choose-another-bank").textContent = "Open a read-only folder copy";
        $("choose-another-bank").onclick = () => $("bank-folder").click();
        throw new Error("Direct folder access was blocked. You can open a read-only copy to browse SQLite questions.");
      }
      await openHandle(handle);
    });
  }

  $("load-bank").onclick = () => {
    if (!recent) { pickExisting(); return; }
    interacted = true;
    const handle = recent;
    void run("Reopening bank…", async () => {
      if (await handle.requestPermission({ mode: "readwrite" }) !== "granted") {
        if (await handle.queryPermission({ mode: "read" }) !== "granted") {
          throw new Error("Folder access was declined. Choose another folder or try reopening this bank.");
        }
      }
      await openHandle(handle);
    });
  };

  $("choose-another-bank").onclick = pickExisting;
  $("change-bank").onclick = () => {
    if (!canSwitch() || busy) { notify("Finish or cancel the current operation before changing banks."); return; }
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
    void run("Reading bank folder…", async () => {
      show(await prepareBank({ name, entries }));
      notify("This folder is open for browsing. To import, open it with direct folder access in a supported browser.");
    });
  };

  $("new-bank").onclick = () => {
    interacted = true;
    if (!canPick) { report("Creating a bank requires direct folder access in a standalone browser tab."); return; }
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
        await run("Reopening your bank…", () => openHandle(handle));
      }
    }).catch(() => {});
  }
}
