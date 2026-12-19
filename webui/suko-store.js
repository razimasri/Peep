// Suko's conversations are kept as plain JSON in a `suko/` folder beside the library's
// database, one file per question. They are not part of the question bank: nothing in
// the database reads or writes them.
const FOLDER = "suko";

function hash(text) {
  let value = 2166136261;
  for (const character of text) value = Math.imul(value ^ character.codePointAt(0), 16777619);
  return (value >>> 0).toString(16).padStart(8, "0");
}

const slug = (text) => String(text ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);

export function sukoFileName(key, paper, label) {
  return [slug(paper) || "question", label ? `q${slug(label)}` : "", hash(String(key))].filter(Boolean).join("-") + ".json";
}

// Used when Suko has no library connection, or only read access to it. Kept for the session.
let chosenFolder;

export const canChooseFolder = () => typeof globalThis.showDirectoryPicker === "function";

export async function chooseSukoFolder() {
  chosenFolder = await globalThis.showDirectoryPicker({ mode: "readwrite" });
  return chosenFolder;
}

// Returns "saved", "read-only" (no write access to the library folder) or "unavailable".
export async function saveSukoConversation(bank, name, record) {
  const root = bank?.handle ?? chosenFolder;
  if (!root?.getDirectoryHandle) return "unavailable";
  if (await root.queryPermission?.({ mode: "readwrite" }) !== "granted") {
    if (root === chosenFolder || await root.requestPermission?.({ mode: "readwrite" }) !== "granted") return "read-only";
  }
  const directory = await root.getDirectoryHandle(FOLDER, { create: true });
  const file = await directory.getFileHandle(name, { create: true });
  const writable = await file.createWritable();
  try {
    await writable.write(JSON.stringify(record, null, 2));
    await writable.close();
  } catch (error) {
    await writable.abort().catch(() => {});
    throw error;
  }
  return "saved";
}

export function downloadSukoRecord(name, record) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(record, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const sukoFolder = FOLDER;
