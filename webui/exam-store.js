// One browser store per open library. Keep the existing keys and file shapes.
import { cleanPlan } from "./teaching-plan.js";

export function createExamStore() {
  let draftKey, storageKey, store, problem, note, unsaved;
  let paperChanged, schemesChanged;

  function openBank(id) {
    draftKey = id ? "peep:exam:" + id : null;
    storageKey = id ? "peep:schemes:" + id : null;
    store = { current: null, open: null, plans: [] };
    problem = note = "";
    unsaved = false;
  }

  openBank(null);

  function readDraft() {
    return JSON.parse(localStorage.getItem(draftKey));
  }

  function saveDraft(draft) {
    try {
      localStorage.setItem(draftKey, JSON.stringify(draft));
      return "Draft saved in this browser";
    } catch {
      return "Could not save draft · This tab only";
    }
  }

  function read() {
    if (!storageKey) return;
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      store = { current: saved?.current ?? null, open: saved?.open ?? null, plans: (Array.isArray(saved?.plans) ? saved.plans : []).map(cleanPlan) };
    } catch { problem = "The schemes kept in this browser could not be read."; }
  }
  // Another tab may have saved since: change what is stored now, not a copy.
  function change(edit) {
    if (!unsaved) read();
    const result = edit(store);
    if (storageKey) try { localStorage.setItem(storageKey, JSON.stringify(store)); note = ""; unsaved = false; }
    catch { unsaved = true; note = "This browser could not keep the last change. Save the scheme to a file."; }
    return result;
  }
  window.addEventListener("storage", event => {
    if (event.key !== storageKey || !storageKey) return;
    read();
    schemesChanged?.();
  });

  return {
    openBank, readDraft, saveDraft, read, change,
    get draftKey() { return draftKey; },
    get schemesKey() { return storageKey; },
    get schemes() { return store; },
    get problem() { return problem; },
    get note() { return note; },
    set note(value) { note = value; },
    onSchemesChanged(listener) { schemesChanged = listener; },
    onPaperChanged(listener) { paperChanged = listener; },
    announcePaper(items) { paperChanged?.(items); },
  };
}
