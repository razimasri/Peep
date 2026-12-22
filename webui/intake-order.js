// Path years are scheduling hints only; Python still verifies printed identity.
export function intakeYear(entry) {
  const verified = Number(entry.classification?.paper?.[2]);
  if (verified > 0) return verified;
  const path = entry.path ?? entry.file?.name ?? '';
  const name = path.split(/[\\/]/).at(-1);
  const code = name.match(/^\d{4}_[smwy](\d{2})_/i);
  if (code) return 2000 + Number(code[1]);
  return Math.max(0, ...[...path.matchAll(/(?:^|\D)((?:19|20)\d{2})(?=\D|$)/g)].map(match => Number(match[1])));
}

export function newestFirst(a, b) {
  return intakeYear(b) - intakeYear(a) || (a.path ?? a.file?.name ?? '').localeCompare(b.path ?? b.file?.name ?? '');
}

// Priority is a scheduling hint only: import/-relative path prefixes (folders or
// files), most recently prioritised first, kept in browser storage per library.
// It never changes identification or what is published.
const priorityKey = (id) => "peep-import-priority:" + id;
let priorityVersion = 0;
export const priorityChanges = () => priorityVersion;

export function readPriority(id) {
  try {
    const list = JSON.parse(localStorage.getItem(priorityKey(id)));
    return Array.isArray(list) ? list.filter(path => typeof path === "string") : [];
  } catch { return []; }
}

function writePriority(id, list) {
  try { localStorage.setItem(priorityKey(id), JSON.stringify(list)); } catch { /* storage unavailable: the hint is dropped */ }
  priorityVersion++;
}

export const addPriority = (id, path) => writePriority(id, [path, ...readPriority(id).filter(other => other !== path)]);
export const removePriority = (id, path) => writePriority(id, readPriority(id).filter(other => other !== path));
export const clearPriority = (id) => writePriority(id, []);
export const setPriority = (id, list) => writePriority(id, list);

// Library folders (and their parents) holding papers that automatic updates
// still have to process, with counts; set by the update planner.
let updateFolderList = [];
export const updateFolders = () => updateFolderList;
export function setUpdateFolders(paths) {
  const counts = new Map();
  for (const path of paths) {
    const parts = (path ?? "").split("/").slice(0, -1);
    for (let i = 1; i <= parts.length; i++) {
      const folder = parts.slice(0, i).join("/");
      counts.set(folder, (counts.get(folder) ?? 0) + 1);
    }
  }
  updateFolderList = [...counts];
  priorityVersion++;
}

// Documents (sha256) opened most recently first; automatic updates take them
// before everything else. In Hosted the viewer relays them to the importer.
let viewedList = [];
export const viewedDocuments = () => viewedList;
export function setViewed(list) { viewedList = list.slice(0, 20); priorityVersion++; }
export const noteViewed = (sha256) => setViewed([sha256, ...viewedList.filter(other => other !== sha256)]);

export const underPath = (path, prefix) => path === prefix || path.startsWith(prefix + "/");

// Prioritised entries first (latest choice first), then the default order.
export function prioritisedOrder(list) {
  if (!list.length) return newestFirst;
  const rank = (entry) => {
    const path = entry.path ?? entry.file?.name ?? "";
    const index = list.findIndex(prefix => underPath(path, prefix));
    return index < 0 ? list.length : index;
  };
  return (a, b) => rank(a) - rank(b) || newestFirst(a, b);
}
