const start = document.querySelector("#bank-start");
const sources = document.querySelector("#bank-sources");
const create = document.querySelector("#bank-create");
const createForm = document.querySelector("#create-form");
const folderName = document.querySelector("#folder-name");
const createBank = document.querySelector("#create-bank");
const cancelCreate = document.querySelector("#cancel-create");
const load = document.querySelector("#load-bank");
const newBank = document.querySelector("#new-bank");
const lastBank = document.querySelector("#last-bank");
const folderInput = document.querySelector("#bank-folder");
const loadImport = document.querySelector("#load-import");
const addPdfs = document.querySelector("#add-pdfs");
const pdfInput = document.querySelector("#pdf-files");
const back = document.querySelector("#back");
const status = document.querySelector("#bank-status");

let lastHandle;
let bank;
let sqlite;

function openStorage() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("peep", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("settings");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function lastFolder(handle) {
  const storage = await openStorage();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = storage.transaction("settings", handle ? "readwrite" : "readonly");
      const settings = transaction.objectStore("settings");
      const request = handle ? settings.put(handle, "last-bank") : settings.get("last-bank");
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    storage.close();
  }
}

async function* folderFiles(handle, prefix = "") {
  for await (const entry of handle.values()) {
    if (entry.kind === "directory") {
      yield* folderFiles(entry, `${prefix}${entry.name}/`);
    } else if (/\.(?:sqlite3?|db|pdf)$/i.test(entry.name)) {
      yield { file: await entry.getFile(), path: `${prefix}${entry.name}` };
    }
  }
}

function openSqlite() {
  sqlite ??= window.initSqlJs({
    locateFile: (name) => new URL(`./vendor/sql.js/${name}`, import.meta.url).href,
  }).catch((error) => {
    sqlite = undefined;
    throw error;
  });
  return sqlite;
}

async function readSources(file) {
  const SQL = await openSqlite();
  const database = new SQL.Database(new Uint8Array(await file.arrayBuffer()));
  try {
    database.run("PRAGMA trusted_schema = OFF; PRAGMA query_only = ON;");
    database.exec("SELECT id FROM question LIMIT 0");
    const result = database.exec(`
      SELECT DISTINCT f.sha256, f.byte_count, d.original_filename
      FROM document AS d
      JOIN local_file AS f ON f.id = d.file_id
      WHERE f.media_type = 'application/pdf'
      ORDER BY d.original_filename
    `);
    return (result[0]?.values ?? []).map(([hash, size, name]) => ({ hash, size, name }));
  } finally {
    database.close();
  }
}

async function matchPdfs(current, files) {
  const sizes = new Set(current.expected.filter(({ hash }) => !current.matches.has(hash)).map(({ size }) => size));
  const expectedHashes = new Set(current.expected.map(({ hash }) => hash));
  for await (const file of files) {
    if (!/\.pdf$/i.test(file.name) || !sizes.has(file.size)) continue;
    const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
    const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
    if (expectedHashes.has(hash)) current.matches.set(hash, file);
  }
}

function renderSources() {
  document.querySelector("#bank-name").textContent = `${bank.name} · ${bank.filename}`;
  const intakeCount = bank.importPdfs.length;
  document.querySelector("#import-count").textContent = intakeCount === 1
    ? "1 PDF in import/."
    : `${intakeCount} PDFs in import/.`;
  document.querySelector("#source-count").textContent = bank.expected.length
    ? `${bank.matches.size} of ${bank.expected.length} source PDFs matched.`
    : "No source PDFs are linked to this folder yet.";
  document.querySelector("#source-list").replaceChildren(...bank.expected.map(({ hash, name }) => {
    const item = document.createElement("li");
    item.textContent = `${name} — ${bank.matches.has(hash) ? "Found" : "Missing"}`;
    return item;
  }));
}

async function loadBank(name, files, handle) {
  const candidates = [];
  const pdfs = [];
  const importPdfs = [];
  for await (const { file, path } of files) {
    if (/\.(?:sqlite3?|db)$/i.test(file.name)) candidates.push(file);
    if (/\.pdf$/i.test(file.name)) {
      const destination = path.startsWith("import/") ? importPdfs : pdfs;
      destination.push(file);
    }
  }
  const preferred = candidates.filter((file) => file.name.toLowerCase() === "bank.sqlite");
  const [file] = preferred.length === 1 ? preferred : candidates;
  if (!file) throw new Error("Choose a folder containing a Peep SQLite database.");
  if (preferred.length !== 1 && candidates.length !== 1) {
    throw new Error("This folder contains multiple databases. Choose a folder with one database or one named bank.sqlite.");
  }

  let expected;
  try {
    expected = await readSources(file);
  } catch {
    throw new Error(`Could not open ${file.name} as a Peep database.`);
  }
  const next = { name, filename: file.name, handle, importPdfs, expected, matches: new Map() };
  await matchPdfs(next, [...importPdfs, ...pdfs]);
  bank = next;
  renderSources();
  start.hidden = true;
  create.hidden = true;
  sources.hidden = false;
  document.querySelector("#sources-title").focus();
  if (handle) {
    try {
      await lastFolder(handle);
      lastHandle = handle;
      lastBank.hidden = false;
    } catch {
      status.textContent = "Folder opened. This browser couldn't remember it for next time.";
    }
  }
}

async function run(message, operation) {
  const controls = [load, newBank, lastBank, createBank, cancelCreate, loadImport, addPdfs, back];
  for (const button of controls) button.disabled = true;
  status.textContent = message;
  try {
    await operation();
    if (status.textContent === message) status.textContent = "";
  } catch (error) {
    status.textContent = error.name === "AbortError" ? "" : error.message;
  } finally {
    for (const button of controls) button.disabled = false;
  }
}

const canRememberFolder = window.self === window.top && typeof window.showDirectoryPicker === "function";
load.addEventListener("click", () => {
  if (!canRememberFolder) {
    folderInput.click();
    return;
  }
  void run("Opening folder…", async () => {
    const handle = await window.showDirectoryPicker({ id: "peep-bank", mode: "read" });
    await loadBank(handle.name, folderFiles(handle), handle);
  });
});

async function createFolder(parent, name) {
  const [SQL, response] = await Promise.all([
    openSqlite(),
    fetch(new URL("./question_bank.sql", import.meta.url)),
  ]);
  if (!response.ok) throw new Error("Peep could not load the database schema.");

  const database = new SQL.Database();
  let contents;
  try {
    database.run(await response.text());
    contents = database.export();
  } finally {
    database.close();
  }

  // Check both files and directories before creating anything.
  for await (const entry of parent.values()) {
    if (entry.name.toLowerCase() === name.toLowerCase()) {
      throw new Error("That name already exists in this location. Choose a different folder name or location.");
    }
  }

  const folder = await parent.getDirectoryHandle(name, { create: true });
  try {
    await folder.getDirectoryHandle("import", { create: true });
    await folder.getDirectoryHandle("repository", { create: true });
    const databaseFolder = await folder.getDirectoryHandle("database", { create: true });
    const databaseFile = await databaseFolder.getFileHandle("bank.sqlite", { create: true });
    const writable = await databaseFile.createWritable({ mode: "exclusive" });
    try {
      // Recheck after acquiring the write handle to preserve an existing bank.
      if ((await databaseFile.getFile()).size) {
        throw new Error("A database already exists in this folder.");
      }
      await writable.write(contents);
      await writable.close();
    } catch (error) {
      await writable.abort().catch(() => {});
      throw error;
    }
  } catch (error) {
    throw new Error(`Peep couldn't finish setting up this folder. Check the new folder “${name}” before trying again. ${error.message}`);
  }
  return folder;
}

newBank.addEventListener("click", () => {
  if (!canRememberFolder) {
    status.textContent = "To create a folder, open Peep directly in a browser with writable folder access, such as desktop Chrome or Edge.";
    return;
  }
  start.hidden = true;
  create.hidden = false;
  status.textContent = "";
  folderName.focus();
});

cancelCreate.addEventListener("click", () => {
  create.hidden = true;
  start.hidden = false;
  status.textContent = "";
  newBank.focus();
});

createForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = folderName.value.trim();
  if (!name || /[<>:"/\\|?*.]$|[<>:"/\\|?*]/.test(name) ||
      /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) {
    status.textContent = "Enter a valid folder name, such as Science Bank.";
    return;
  }
  void run("Setting up folder…", async () => {
    const parent = await window.showDirectoryPicker({ id: "peep-bank-location", mode: "readwrite" });
    const makeBank = () => createFolder(parent, name);
    const folder = navigator.locks
      ? await navigator.locks.request("peep-create-bank", makeBank)
      : await makeBank();
    await loadBank(folder.name, folderFiles(folder), folder);
    createForm.reset();
  });
});

lastBank.addEventListener("click", () => {
  void run("Reopening folder…", async () => {
    if (await lastHandle.requestPermission({ mode: "read" }) !== "granted") {
      throw new Error("Folder access was declined. Choose Open folder to try another folder.");
    }
    await loadBank(lastHandle.name, folderFiles(lastHandle), lastHandle);
  });
});

folderInput.addEventListener("change", () => {
  const files = Array.from(folderInput.files);
  folderInput.value = "";
  if (files.length) {
    const [name] = files[0].webkitRelativePath.split("/");
    const entries = files.map((file) => ({ file, path: file.webkitRelativePath.slice(name.length + 1) }));
    void run("Opening folder…", () => loadBank(name, entries));
  }
});

loadImport.addEventListener("click", () => {
  if (!bank.handle) {
    // A standard folder input gives a snapshot. Re-select the folder to refresh it.
    folderInput.click();
    return;
  }
  void run("Checking import folder…", async () => {
    let importFolder;
    try {
      importFolder = await bank.handle.getDirectoryHandle("import");
    } catch (error) {
      if (error.name !== "NotFoundError") throw error;
    }
    const files = [];
    if (importFolder) {
      for await (const { file } of folderFiles(importFolder)) {
        if (/\.pdf$/i.test(file.name)) files.push(file);
      }
    }
    bank.importPdfs = files;
    await matchPdfs(bank, files);
    renderSources();
  });
});

addPdfs.addEventListener("click", () => pdfInput.click());
pdfInput.addEventListener("change", () => {
  const files = Array.from(pdfInput.files);
  pdfInput.value = "";
  if (files.length) {
    void run("Matching PDFs…", async () => {
      await matchPdfs(bank, files);
      renderSources();
    });
  }
});

back.addEventListener("click", () => {
  bank = undefined;
  sources.hidden = true;
  start.hidden = false;
  status.textContent = "";
  (lastHandle ? lastBank : load).focus();
});

start.hidden = false;
if (canRememberFolder) {
  lastFolder().then((handle) => {
    lastHandle = handle;
    lastBank.hidden = !handle;
  }).catch(() => {
    // Folder selection remains available when browser storage is blocked.
  });
}
