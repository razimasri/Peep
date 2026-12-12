import { showQuestionMockup } from "./question-mockup.js";
import { countQuestions, questionsPerPage, readQuestions, renderQuestions } from "./browse-questions.js";
import { bankFiles } from "./bank-files.js";

const mock = document.querySelector("#question-mockup");
const mockHome = document.querySelector("#mock-home");
const mockSaved = document.querySelector("#mock-open-saved");
const start = document.querySelector("#bank-start");
const questions = document.querySelector("#question-browser");
const questionsTitle = document.querySelector("#questions-title");
const questionsBack = document.querySelector("#questions-back");
const previousQuestions = document.querySelector("#previous-questions");
const nextQuestions = document.querySelector("#next-questions");
const questionList = document.querySelector("#question-list");
const sourceDetails = document.querySelector("#source-details");
const create = document.querySelector("#bank-create");
const createForm = document.querySelector("#create-form");
const folderName = document.querySelector("#folder-name");
const createBank = document.querySelector("#create-bank");
const cancelCreate = document.querySelector("#cancel-create");
const load = document.querySelector("#load-bank");
const openDatabase = document.querySelector("#open-database");
const databaseInput = document.querySelector("#database-file");
const connectFolder = document.querySelector("#connect-bank-folder");
const newBank = document.querySelector("#new-bank");
const lastBank = document.querySelector("#last-bank");
const openSnapshot = document.querySelector("#open-folder-snapshot");
const folderInput = document.querySelector("#bank-folder");
const loadImport = document.querySelector("#load-import");
const addPdfs = document.querySelector("#add-pdfs");
const pdfInput = document.querySelector("#pdf-files");
const extract = document.querySelector("#extract-papers");
const extractionSummary = document.querySelector("#extraction-summary");
const downloadPanel = document.querySelector("#download-extraction");
const downloadLink = document.querySelector("#download-database");
const extractionResults = document.querySelector("#extraction-results");
const status = document.querySelector("#bank-status");

let lastHandle;
let folderSelection;
let bank;
let sqlite;
let busy = false;

function keepCurrentPage(event) {
  event.preventDefault();
  event.returnValue = true;
}


function clearDownload() {
  const url = downloadLink.getAttribute("href");
  if (url) URL.revokeObjectURL(url);
  downloadLink.removeAttribute("href");
  downloadPanel.hidden = true;
}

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
    } else {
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

async function readDatabase(file, read) {
  const SQL = await openSqlite();
  const database = new SQL.Database(new Uint8Array(await file.arrayBuffer()));
  try {
    database.run("PRAGMA trusted_schema = OFF; PRAGMA query_only = ON;");
    database.exec("SELECT id FROM question LIMIT 0");
    return read(database);
  } finally {
    database.close();
  }
}

async function fileDigest(file) {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function readBank(database) {
  const result = database.exec(`
    SELECT DISTINCT f.sha256, f.byte_count, d.original_filename, f.relative_path
    FROM document AS d
    JOIN local_file AS f ON f.id = d.file_id
    WHERE f.media_type = 'application/pdf'
    ORDER BY d.original_filename
  `);
  return {
    expected: (result[0]?.values ?? []).map(([hash, size, name, path]) => ({ hash, size, name, path })),
    questionCount: countQuestions(database),
  };
}

async function matchPdfs(current, files) {
  const direct = [];
  for (const expected of current.expected) {
    if (current.matches.has(expected.hash)) continue;
    const file = await current.files.repositoryFile(expected.path);
    if (file) direct.push(file);
  }
  const sizes = new Set(current.expected.filter(({ hash }) => !current.matches.has(hash)).map(({ size }) => size));
  const expectedHashes = new Set(current.expected.map(({ hash }) => hash));
  for await (const file of [...direct, ...files]) {
    if (!/\.pdf$/i.test(file.name) || !sizes.has(file.size)) continue;
    const hash = await fileDigest(file);
    if (expectedHashes.has(hash)) current.matches.set(hash, file);
  }
}

function renderSources() {
  const intakeCount = bank.importPdfs.length;
  document.querySelector("#import-count").textContent = intakeCount === 1
    ? "1 PDF in import/."
    : `${intakeCount} PDFs in import/.`;
  document.querySelector("#source-count").textContent = bank.expected.length
    ? `${bank.matches.size} of ${bank.expected.length} source PDFs matched.`
    : bank.filename ? "No source PDFs are linked to this folder yet."
      : "Peep will create a database when it extracts the first paper.";
  document.querySelector("#source-list").replaceChildren(...bank.expected.map(({ hash, name }) => {
    const item = document.createElement("li");
    item.textContent = `${name} — ${bank.matches.has(hash) ? "Found" : "Missing"}`;
    return item;
  }));
}

async function loadBank(name, files, handle, selectedDatabase = null) {
  const candidates = [];
  const entries = [];
  const pdfs = [];
  const importPdfs = [];
  for await (const { file, path } of files) {
    entries.push({ file, path });
    if (/\.(?:sqlite3?|db)$/i.test(file.name)) candidates.push({ file, path });
    if (/\.pdf$/i.test(file.name)) {
      const destination = path.startsWith("import/") ? importPdfs : pdfs;
      destination.push(file);
    }
  }
  const preferred = candidates.filter(({ file }) => file.name.toLowerCase() === "bank.sqlite");
  let [selected] = preferred.length === 1 ? preferred : candidates;
  if (selectedDatabase) {
    const digest = await fileDigest(selectedDatabase);
    selected = undefined;
    for (const candidate of candidates) {
      if (candidate.file.size === selectedDatabase.size && await fileDigest(candidate.file) === digest) {
        selected = candidate;
        break;
      }
    }
    if (!selected) throw new Error("Choose the bank folder containing the database you opened.");
  }
  if (!selected && !importPdfs.length) throw new Error("Choose a folder with a Peep database or PDFs in import/.");
  if (!selectedDatabase && preferred.length !== 1 && candidates.length > 1) {
    throw new Error("This folder contains multiple databases. Choose a folder with one database or one named bank.sqlite.");
  }

  let contents;
  try {
    contents = selected ? await readDatabase(selected.file, readBank) : { expected: [], questionCount: 0 };
  } catch {
    throw new Error(`Could not open ${selected.file.name} as a Peep database.`);
  }
  const next = {
    name, filename: selected?.file.name, sourceFile: selected?.file, path: selected?.path ?? "database/bank.sqlite",
    handle, importPdfs, pdfs, files: bankFiles(handle, entries), ...contents, matches: new Map(),
  };
  window.removeEventListener("beforeunload", keepCurrentPage);
  bank = next;
  clearDownload();
  extractionSummary.textContent = "";
  extractionResults.hidden = true;
  start.hidden = true;
  create.hidden = true;
  sourceDetails.open = false;
  renderSources();
  connectFolder.hidden = false;
  await showQuestions();
  mock.hidden = true;
}

async function previewFolder(name, getFiles, handle) {
  folderSelection = { name, getFiles, handle };
  start.hidden = true;
  create.hidden = true;
  showQuestionMockup(name);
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

mockSaved.addEventListener("click", () => {
  const { name, getFiles, handle } = folderSelection;
  void run("Opening saved questions…", async () => {
    if (bank) {
      await showQuestions(bank.questionOffset);
      mock.hidden = true;
    } else {
      await loadBank(name, getFiles(), handle);
    }
  });
});

mockHome.addEventListener("click", () => {
  if (busy) return;
  if (bank?.pendingFile && !window.confirm("Go back to Welcome? Download the updated database first if you want to keep these questions.")) return;
  window.removeEventListener("beforeunload", keepCurrentPage);
  bank = undefined;
  folderSelection = undefined;
  clearDownload();
  questionList.replaceChildren();
  mock.hidden = true;
  start.hidden = false;
  status.textContent = "";
  (lastHandle ? lastBank : load).focus();
});

async function run(message, operation) {
  if (busy) return;
  busy = true;
  const controls = [mockHome, mockSaved, load, openDatabase, connectFolder, newBank, lastBank, openSnapshot, createBank, cancelCreate, loadImport, addPdfs, extract, questionsBack];
  for (const button of controls) button.disabled = true;
  status.textContent = message;
  try {
    await operation();
    if (status.textContent === message) status.textContent = "";
  } catch (error) {
    status.textContent = error.name === "AbortError" ? "" : error.message;
  } finally {
    busy = false;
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
    let handle;
    try {
      handle = await window.showDirectoryPicker({ id: "peep-bank", mode: "read" });
    } catch (error) {
      if (!["SecurityError", "NotAllowedError"].includes(error.name)) throw error;
      openSnapshot.hidden = false;
      throw new Error("This browser blocked direct folder access. Choose the folder without write access to continue.");
    }
    await previewFolder(handle.name, () => folderFiles(handle), handle);
  });
});

async function createFolder(parent, name) {
  const [SQL, schema] = await Promise.all([openSqlite(), readSchema()]);
  const database = new SQL.Database();
  let contents;
  try {
    database.run(schema);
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
    await previewFolder(folder.name, () => folderFiles(folder), folder);
    createForm.reset();
  });
});

lastBank.addEventListener("click", () => {
  void run("Reopening folder…", async () => {
    if (await lastHandle.requestPermission({ mode: "read" }) !== "granted") {
      throw new Error("Folder access was declined. Choose Open folder to try another folder.");
    }
    const handle = lastHandle;
    await previewFolder(handle.name, () => folderFiles(handle), handle);
  });
});

openSnapshot.addEventListener("click", () => folderInput.click());

openDatabase.addEventListener("click", () => databaseInput.click());
databaseInput.addEventListener("change", () => {
  const [file] = databaseInput.files;
  databaseInput.value = "";
  if (!file) return;
  void run("Opening database…", async () => {
    await loadBank(file.name, [{ file, path: file.name }]);
    bank.detached = true;
    status.textContent = "Database opened. Connect its bank folder to load source PDFs and other stored files.";
  });
});

connectFolder.addEventListener("click", () => {
  if (!canRememberFolder) {
    folderInput.click();
    return;
  }
  void run("Connecting bank folder…", async () => {
    const handle = await window.showDirectoryPicker({ id: "peep-bank", mode: "read" });
    await loadBank(handle.name, folderFiles(handle), handle, bank?.pendingFile ?? bank?.sourceFile);
    await matchPdfs(bank, [...bank.importPdfs, ...bank.pdfs]);
    renderSources();
  });
});

folderInput.addEventListener("change", () => {
  const files = Array.from(folderInput.files);
  folderInput.value = "";
  if (files.length) {
    const [name] = files[0].webkitRelativePath.split("/");
    const entries = files.map((file) => ({ file, path: file.webkitRelativePath.slice(name.length + 1) }));
    void run("Opening folder…", async () => {
      if (bank) {
        await loadBank(name, entries, undefined, bank.pendingFile ?? bank.sourceFile);
        await matchPdfs(bank, [...bank.importPdfs, ...bank.pdfs]);
        renderSources();
      } else {
        await previewFolder(name, () => entries);
      }
    });
  }
});

async function readImport(handle) {
  let folder;
  try {
    folder = await handle.getDirectoryHandle("import");
  } catch (error) {
    if (error.name === "NotFoundError") return [];
    throw error;
  }
  const files = [];
  for await (const { file } of folderFiles(folder)) {
    if (/\.pdf$/i.test(file.name)) files.push(file);
  }
  return files;
}

async function readSchema() {
  const response = await fetch(new URL("./question_bank.sql", import.meta.url));
  if (!response.ok) throw new Error("Peep could not load the database schema.");
  return response.text();
}

extract.addEventListener("click", () => {
  void run("Preparing to extract…", async () => {
    window.addEventListener("beforeunload", keepCurrentPage);
    try {
      await extractCurrentFolder();
    } finally {
      if (!bank.pendingFile) window.removeEventListener("beforeunload", keepCurrentPage);
    }
  });
});

async function extractCurrentFolder() {
  let writableFolder;
  try {
    if (!bank.pendingFile && await bank.handle?.requestPermission?.({ mode: "readwrite" }) === "granted") {
      writableFolder = bank.handle;
    }
  } catch {
    // Managed browsers may disable folder writes. A download still works.
  }
  extractionSummary.textContent = "";
  extractionResults.hidden = true;
  const files = bank.handle ? await readImport(bank.handle) : bank.importPdfs;
  bank.importPdfs = files;
  renderSources();
  if (!files.length) {
    status.textContent = "No PDFs found in import/. Add your exam papers there and try again.";
    return;
  }
  const [{ scanPapers }, { savePapers }, SQL] = await Promise.all([
    import("./extract-papers.js"), import("./save-extraction.js"), openSqlite(),
  ]);
  const { pairs, notes } = await scanPapers(files, (index, total) => {
    status.textContent = `Checking PDF ${index} of ${total}…`;
  });
  const save = () => savePapers({
    SQL, folder: writableFolder, path: bank.path, sourceFile: bank.pendingFile ?? bank.sourceFile, pairs, schema: readSchema,
    progress: (index, total) => { status.textContent = `Extracting paper ${index} of ${total}…`; },
  });
  const { imported, results, download } = pairs.length
    ? await (navigator.locks ? navigator.locks.request("peep-save-extraction", save) : save())
    : { imported: 0, results: [] };

  if (download) {
    const filename = bank.path.split("/").at(-1);
    const updated = new File([download], filename, { type: "application/vnd.sqlite3" });
    Object.assign(bank, await readDatabase(updated, readBank));
    bank.pendingFile = updated;
    bank.filename = filename;
    clearDownload();
    downloadLink.href = URL.createObjectURL(updated);
    downloadLink.download = filename;
    document.querySelector("#download-path").textContent = bank.path;
    downloadPanel.hidden = false;
  } else if (imported) {
    let databaseFolder = bank.handle;
    const parts = bank.path.split("/");
    const filename = parts.pop();
    for (const part of parts) databaseFolder = await databaseFolder.getDirectoryHandle(part);
    const dbHandle = await databaseFolder.getFileHandle(filename);
    bank.sourceFile = await dbHandle.getFile();
    Object.assign(bank, await readDatabase(bank.sourceFile, readBank));
    bank.filename = filename;
  }
  if (imported) {
    await matchPdfs(bank, files);
    renderSources();
    await showQuestions();
  }
  status.textContent = "";
  extractionSummary.textContent = imported
    ? download
      ? `Extracted ${imported} ${imported === 1 ? "paper" : "papers"} for review. Save the download to keep the changes.`
      : `Saved ${imported} ${imported === 1 ? "paper" : "papers"} to ${bank.path}.`
    : "No new papers were added. See the results below.";
  extractionResults.replaceChildren(...[...results, ...notes].map((text) => {
    const item = document.createElement("li");
    item.textContent = text;
    return item;
  }));
  extractionResults.hidden = !results.length && !notes.length;
}

loadImport.addEventListener("click", () => {
  if (!bank.handle) {
    // A standard folder input gives a snapshot. Re-select the folder to refresh it.
    folderInput.click();
    return;
  }
  void run("Checking import folder…", async () => {
    const files = await readImport(bank.handle);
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

async function showQuestions(offset = 0) {
  const { questionCount, pendingFile, sourceFile } = bank;
  const page = questionCount
    ? await readDatabase(pendingFile ?? sourceFile, (database) => readQuestions(database, offset))
    : [];
  bank.questionOffset = offset;
  questions.hidden = false;
  document.querySelector("#questions-folder").textContent = bank.name;
  document.querySelector("#question-empty").hidden = questionCount > 0;
  questionList.replaceChildren(...renderQuestions(page, offset));
  document.querySelector("#question-pagination").hidden = questionCount <= questionsPerPage;
  document.querySelector("#question-range").textContent = `${offset + 1}–${offset + page.length} of ${questionCount}`;
  previousQuestions.disabled = offset === 0;
  nextQuestions.disabled = offset + page.length >= questionCount;
  questionsTitle.focus();
}

previousQuestions.addEventListener("click", () => {
  void run("Opening questions…", () => showQuestions(bank.questionOffset - questionsPerPage));
});

nextQuestions.addEventListener("click", () => {
  void run("Opening questions…", () => showQuestions(bank.questionOffset + questionsPerPage));
});

sourceDetails.addEventListener("toggle", () => {
  if (!sourceDetails.open || !bank || extract.disabled) return;
  void run("Checking source PDFs…", async () => {
    await matchPdfs(bank, [...bank.importPdfs, ...bank.pdfs]);
    renderSources();
  });
});

questionsBack.addEventListener("click", () => {
  if (busy) return;
  questions.hidden = true;
  mock.hidden = false;
  status.textContent = "";
  document.querySelector("#mock-title").focus();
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
