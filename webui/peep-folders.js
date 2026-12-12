import { readBank, readQuestion } from "./browse-questions.js";
import { bankFiles } from "./bank-files.js";
import { digest } from "./ui.js";

const $ = (id) => document.getElementById(id);
let sqlite;

async function openSqlite() {
  sqlite ??= window.initSqlJs({
    locateFile: (name) => new URL(`./vendor/sql.js/${name}`, import.meta.url).href,
  }).catch((error) => {
    sqlite = undefined;
    throw error;
  });
  return sqlite;
}

function folderMemory(handle) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("peep", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("settings");
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Folder memory is busy."));
    request.onsuccess = () => {
      const storage = request.result;
      const transaction = storage.transaction("settings", handle === undefined ? "readonly" : "readwrite");
      const settings = transaction.objectStore("settings");
      const setting = handle === undefined ? settings.get("last-bank")
        : handle === null ? settings.delete("last-bank") : settings.put(handle, "last-bank");
      transaction.oncomplete = () => { storage.close(); resolve(setting.result); };
      transaction.onabort = () => { storage.close(); reject(transaction.error); };
    };
  });
}

async function* folderFiles(handle, prefix = "") {
  for await (const entry of handle.values()) {
    if (entry.kind === "directory") yield* folderFiles(entry, `${prefix}${entry.name}/`);
    else yield { file: await entry.getFile(), path: `${prefix}${entry.name}` };
  }
}

const isPdf = (file) => /\.pdf$/i.test(file.name) || file.type === "application/pdf";
const isDatabase = ({ file }) => /\.(?:sqlite3?|db)$/i.test(file.name);

async function chooseDatabase(entries, expected) {
  const databases = entries.filter(isDatabase);
  if (expected) {
    const hash = await digest(expected);
    for (const entry of databases) {
      if (entry.file.size === expected.size && await digest(entry.file) === hash) return entry.file;
    }
    throw new Error("Choose the bank folder containing the database you opened.");
  }
  if (databases.length === 1) return databases[0].file;
  const preferred = databases.filter(({ file }) => file.name.toLowerCase() === "bank.sqlite");
  if (preferred.length === 1) return preferred[0].file;
  throw new Error(databases.length
    ? "Several databases were found. Open the SQLite file directly or choose a folder with one bank.sqlite."
    : "No Peep database was found in this folder.");
}

async function prepareBank(name, entries, handle, file, detached) {
  const SQL = await openSqlite();
  const database = new SQL.Database(new Uint8Array(await file.arrayBuffer()));
  try {
    database.run("PRAGMA trusted_schema = OFF; PRAGMA query_only = ON;");
    return {
      name, file, handle, detached, ...readBank(database), files: bankFiles(handle, entries),
      pdfs: entries.map((entry) => entry.file).filter(isPdf), matches: new Map(),
      importPdfs: entries.filter((entry) => entry.path.startsWith("import/") && isPdf(entry.file)).map((entry) => entry.file),
      readQuestion: (revision) => readQuestion(database, revision),
      close: () => database.close(),
    };
  } catch (error) {
    database.close();
    throw new Error(`Could not open ${file.name} as a Peep database. ${error.message}`);
  }
}

export async function matchOriginals(bank, files, sources = bank.documents) {
  const candidates = new Map(sources.filter((source) => !bank.matches.has(source.sha256)).map((source) => [source.sha256, source]));
  const sizes = new Set([...candidates.values()].map((source) => source.size));
  for (const file of files) {
    if (!isPdf(file) || !sizes.has(file.size)) continue;
    const hash = await digest(file);
    if (candidates.delete(hash)) bank.matches.set(hash, file);
    if (!candidates.size) break;
  }
}

export async function findOriginal(bank, source) {
  const direct = await bank.files.repositoryFile(source.path);
  await matchOriginals(bank, direct ? [direct] : bank.pdfs, [source]);
  if (!bank.matches.has(source.sha256) && direct && bank.pdfs.length) {
    await matchOriginals(bank, bank.pdfs, [source]);
  }
  return bank.matches.get(source.sha256);
}

async function createFolder(parent, name, report) {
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
  for (const method of ["getDirectoryHandle", "getFileHandle"]) {
    try { await parent[method](name); }
    catch (error) {
      if (error.name === "NotFoundError") continue;
      if (error.name !== "TypeMismatchError") throw error;
    }
    throw new Error("That folder name already exists in this location.");
  }
  report("Creating the bank folder…");
  const folder = await parent.getDirectoryHandle(name, { create: true });
  try {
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
    return [folder, await file.getFile()];
  } catch (error) {
    throw new Error(`Setup did not finish. Check the new folder “${name}” before retrying. ${error.message}`);
  }
}

export function manageSavedBank({ changed, importFiles, notify }) {
  const dialog = $("bank-dialog");
  const controls = [...dialog.querySelectorAll("button:not([data-close-dialog])"), $("connect-bank-folder"), $("load-import"), $("add-pdfs")];
  const canPick = window.self === window.top && typeof window.showDirectoryPicker === "function";
  let current;
  let remembered;
  let mode;
  let busy = false;
  let interacted = false;

  function report(message) {
    if (dialog.open) $("folder-status").textContent = message;
    else notify(message);
  }

  async function run(message, operation) {
    if (busy) return;
    busy = true;
    controls.forEach((control) => { control.disabled = true; });
    report(message);
    try {
      report((await operation()) ?? "");
    } catch (error) {
      report(error.name === "AbortError" ? "" : error.message);
    } finally {
      busy = false;
      controls.forEach((control) => { control.disabled = false; });
    }
  }

  function show(bank) {
    const previous = current;
    current = bank;
    $("close-bank").hidden = !bank;
    $("source-tools").hidden = !bank;
    $("load-import").hidden = !bank || bank.detached;
    $("connect-bank-folder").hidden = !bank?.detached;
    $("saved-bank-description").textContent = bank
      ? `${bank.name} is open alongside the browser bank.`
      : "Open a Peep folder or SQLite database to browse its questions and sources.";
    changed(bank, bank?.file === previous?.file);
    previous?.close();
  }

  async function activateFolder(name, entries, handle, expected) {
    const file = await chooseDatabase(entries, expected);
    show(await prepareBank(name, entries, handle, file, false));
    if (handle) remember(handle);
    else if (remembered) remember(null);
    if (dialog.open) dialog.close();
  }

  function remember(handle) {
    remembered = handle;
    $("last-bank").hidden = !handle;
    void folderMemory(handle).catch(() => {});
  }

  async function openHandle(handle, expected) {
    const entries = [];
    for await (const entry of folderFiles(handle)) entries.push(entry);
    await activateFolder(handle.name, entries, handle, expected);
  }

  function pickFolder(action) {
    if (busy) return;
    interacted = true;
    mode = action;
    const expected = action === "connect" ? current?.file : undefined;
    if (!canPick) { $("bank-folder").click(); return; }
    void run("Opening folder…", async () => {
      let handle;
      try {
        handle = await window.showDirectoryPicker({ id: "peep-bank", mode: "read" });
      } catch (error) {
        if (!["SecurityError", "NotAllowedError"].includes(error.name)) throw error;
        if (dialog.open) $("open-folder-snapshot").hidden = false;
        else { $("bank-folder").click(); return; }
        throw new Error("Direct folder access was blocked. Use the folder picker without direct access.");
      }
      await openHandle(handle, expected);
    });
  }

  document.querySelectorAll("[data-open-bank]").forEach((control) => {
    control.onclick = () => {
      interacted = true;
      $("folder-status").textContent = "";
      dialog.showModal();
    };
  });
  $("load-bank").onclick = () => pickFolder("open");
  $("connect-bank-folder").onclick = () => pickFolder("connect");
  $("open-folder-snapshot").onclick = () => $("bank-folder").click();
  $("bank-folder").onchange = (event) => {
    const files = [...event.target.files];
    event.target.value = "";
    if (!files.length) return;
    const name = files[0].webkitRelativePath.split("/")[0];
    const entries = files.map((file) => ({ file, path: file.webkitRelativePath.slice(name.length + 1) }));
    if (mode === "import") {
      importFiles(entries.filter(({ path }) => path.startsWith("import/")));
    } else {
      const expected = mode === "connect" ? current?.file : undefined;
      void run("Opening folder…", () => activateFolder(name, entries, undefined, expected));
    }
  };
  $("open-database").onclick = () => $("database-file").click();
  $("database-file").onchange = (event) => {
    const [file] = event.target.files;
    event.target.value = "";
    if (!file) return;
    void run("Opening database…", async () => {
      show(await prepareBank(file.name, [], undefined, file, true));
      dialog.close();
    });
  };
  $("close-bank").onclick = () => {
    show(undefined);
    remember(null);
    dialog.close();
  };

  const showCreate = (enabled) => {
    $("create-form").hidden = !enabled;
    $("bank-start").hidden = enabled;
    $("folder-status").textContent = "";
  };
  $("new-bank").onclick = () => {
    if (!canPick) { report("Creating folders requires writable folder access in a standalone browser tab."); return; }
    showCreate(true);
    $("folder-name").focus();
  };
  $("cancel-create").onclick = () => { showCreate(false); $("new-bank").focus(); };
  dialog.addEventListener("close", () => showCreate(false));
  $("create-form").onsubmit = (event) => {
    event.preventDefault();
    const name = $("folder-name").value.trim();
    if (!name || /[<>:"/\\|?*.]$|[<>:"/\\|?*]/.test(name)
      || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) {
      report("Enter a valid folder name, such as Science Bank.");
      return;
    }
    void run("Choose where to create the folder…", async () => {
      const parent = await window.showDirectoryPicker({ id: "peep-bank-location", mode: "readwrite" });
      const makeBank = () => createFolder(parent, name, report);
      const [folder, file] = navigator.locks
        ? await navigator.locks.request("peep-create-bank", makeBank) : await makeBank();
      show(await prepareBank(folder.name, [{ file, path: "database/bank.sqlite" }], folder, file, false));
      remember(folder);
      $("create-form").reset();
      dialog.close();
    });
  };

  $("load-import").onclick = () => {
    const bank = current;
    if (!bank.handle) { mode = "import"; $("bank-folder").click(); return; }
    void run("Reading the bank's import folder…", async () => {
      const entries = [];
      try {
        const directory = await bank.handle.getDirectoryHandle("import");
        for await (const entry of folderFiles(directory)) entries.push(entry);
      } catch (error) {
        if (error.name !== "NotFoundError") throw error;
      }
      importFiles(entries);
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
      return count ? `Matched ${count} ${count === 1 ? "original PDF" : "original PDFs"}.` : "No additional originals matched the selected files.";
    });
  };

  $("last-bank").onclick = () => {
    const handle = remembered;
    void run("Reopening folder…", async () => {
      if (await handle.requestPermission({ mode: "read" }) !== "granted") {
        throw new Error("Folder access was declined. Choose Open folder to try again.");
      }
      await openHandle(handle);
    });
  };
  if (canPick) {
    void folderMemory().then(async (handle) => {
      if (!handle || interacted) return;
      remembered = handle;
      $("last-bank").hidden = false;
      if (await handle.queryPermission({ mode: "read" }) === "granted" && !interacted) {
        await run("Reopening your saved bank…", () => openHandle(handle));
      }
    }).catch(() => {});
  }
}
