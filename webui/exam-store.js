// Browser keys are the legacy source. The library's authoring file takes
// over only after opening or publishing it successfully.
import { openAuthoring } from "./authoring-db.js";
import { cleanPlan, papersOf } from "./teaching-plan.js";
import { referenceMatcher } from "./exam-save.js";

const empty = () => ({ current: null, open: null, plans: [], collections: [], verifications: {} });
const readBrowser = key => key ? JSON.parse(localStorage.getItem(key)) : null;
const cleanSchemes = saved => ({ current: saved?.current ?? null, open: saved?.open ?? null,
  collections: (Array.isArray(saved?.collections) ? saved.collections : []).filter(group =>
    typeof group?.id === "string" && typeof group.name === "string" && Array.isArray(group.refs))
    .map(({ id, name, refs }) => ({ id, name, refs: refs.filter(ref => typeof ref?.origin?.original === "string" && typeof ref.origin.label === "string") })),
  verifications: Object.fromEntries(Object.entries(saved?.verifications ?? {}).filter(([key, value]) =>
    /^[a-f0-9]{64}$/.test(key) && ["Confirmed", "Needs attention"].includes(value))),
  plans: (Array.isArray(saved?.plans) ? saved.plans : []).map(cleanPlan) });
const planRefs = schemes => schemes.plans.flatMap(plan => [...papersOf(plan)].flatMap(({ paper }) => paper.refs));

async function transfer(bank, draftKey, storageKey) {
  if (bank.storageIssue) throw new Error(bank.storageIssue);
  const draft = readBrowser(draftKey), saved = readBrowser(storageKey);
  if ((draft != null && (!Array.isArray(draft.refs) || draft.refs.some(ref => typeof (ref?.key ?? ref?.id) !== "string"))) ||
      (saved != null && !Array.isArray(saved.plans))) throw new Error("The browser's authoring data is damaged.");
  // Keep the browser entries untouched, even after a successful transfer.
  const schemes = cleanSchemes(saved);
  const refs = [...(draft?.refs ?? []), ...planRefs(schemes)];
  const missing = [];
  for (const [token, ref] of refs.entries()) {
    const key = ref.key ?? ref.id;
    const id = Number(/^saved:(\d+)$/.exec(key)?.[1]);
    if (id && !ref.origin?.original) missing.push({ id, token, revision: ref.revision ?? null });
  }
  const origins = new Map();
  if (missing.length) {
    for (const [token, label, original, source] of await bank.authoringOrigins(missing)) {
      origins.set(token, origins.has(token) ? null : { original, label: String(label), source });
    }
  }
  const portable = (ref, token) => {
    const key = ref.key ?? ref.id, origin = ref.origin?.original ? ref.origin : origins.get(token) ?? ref.origin ?? {};
    return { ...ref, key, origin, pin: ref.pin ?? (origins.get(token) && ref.revision != null ? { bank: bank.id, key } : undefined) };
  };
  if (draft) draft.refs = draft.refs.map(portable);
  let token = draft?.refs.length ?? 0;
  for (const plan of schemes.plans) for (const { paper } of papersOf(plan)) paper.refs = paper.refs.map(ref => portable(ref, token++));
  return { draft, schemes };
}

export function createExamStore({ status = () => {} } = {}) {
  let draftKey, storageKey, store, draft, authoring, problem, note, unsaved, blocked;
  let paperChanged, schemesChanged, pending = Promise.resolve(), sequence = 0;

  async function openBank(bank, writable) {
    draftKey = bank?.id ? "peep:exam:" + bank.id : null;
    storageKey = bank?.id ? "peep:schemes:" + bank.id : null;
    store = empty();
    draft = authoring = null;
    problem = note = "";
    unsaved = blocked = false;
    if (!writable) return;
    try {
      if (!navigator.locks) throw new Error("This browser cannot coordinate authoring file writes.");
      authoring = await openAuthoring(bank.handle, () => transfer(bank, draftKey, storageKey));
      draft = authoring.state.draft;
      store = cleanSchemes(authoring.state.schemes);
    } catch (error) {
      blocked = true;
      problem = `Could not open authoring.sqlite. ${error.message} Browser copies were not changed.`;
    }
  }

  void openBank(null);

  function readDraft() {
    return authoring || blocked ? draft : readBrowser(draftKey);
  }

  function queueSave() {
    const snapshot = structuredClone({ draft, schemes: store }), target = authoring, edit = ++sequence;
    unsaved = true;
    note = "Saving authoring…";
    status(note);
    pending = pending.then(() => edit === sequence && target.save(snapshot)).then(() => {
      if (edit !== sequence) return;
      unsaved = false;
      note = "";
      status("Saved in authoring.sqlite");
    }, error => {
      if (edit !== sequence) return;
      unsaved = true;
      note = `Not saved: ${error.message}`;
      status(note);
    });
    return "Saving authoring…";
  }

  function saveDraft(next) {
    draft = next;
    if (authoring) return queueSave();
    if (blocked) { unsaved = true; return "Not saved · Export this draft to keep it"; }
    try {
      localStorage.setItem(draftKey, JSON.stringify(draft));
      return "Draft saved in this browser";
    } catch {
      return "Could not save draft · This tab only";
    }
  }

  function read() {
    if (!storageKey || authoring || blocked) return;
    try { store = cleanSchemes(readBrowser(storageKey)); }
    catch { problem = "The schemes kept in this browser could not be read."; }
  }

  function change(edit) {
    if (!unsaved) read();
    const result = edit(store);
    if (authoring) queueSave();
    else if (blocked) { unsaved = true; note = "Not saved · Export the scheme to keep it"; }
    else if (storageKey) try { localStorage.setItem(storageKey, JSON.stringify(store)); note = ""; unsaved = false; }
    catch { unsaved = true; note = "This browser could not keep the last change. Save the scheme to a file."; }
    return result;
  }

  window.addEventListener("beforeunload", event => {
    if (!(authoring || blocked) || !unsaved) return;
    event.preventDefault();
    event.returnValue = true;
  });

  window.addEventListener("storage", event => {
    if (event.key !== storageKey || !storageKey || authoring || blocked) return;
    read();
    schemesChanged?.();
  });

  return {
    openBank, readDraft, saveDraft, read, change,
    async flush() {
      let saving;
      do {
        saving = pending;
        await saving;
      } while (saving !== pending);
    },
    get failed() { return Boolean((authoring || blocked) && unsaved); },
    get authoringReady() { return Boolean(authoring); },
    get local() { return Boolean(authoring || blocked); },
    get location() { return authoring ? "Kept in authoring.sqlite" : blocked ? "Authoring unavailable · This tab only" : draftKey ? "Kept in this browser" : "This tab only"; },
    get draftKey() { return draftKey; },
    get schemesKey() { return storageKey; },
    get schemes() { return store; },
    get problem() { return problem; },
    get note() { return note; },
    set note(value) { note = value; },
    refs() { return [...(readDraft()?.refs ?? []), ...planRefs(store)]; },
    matchSchemes(questions) {
      if (!authoring) return;
      let match;
      for (const plan of store.plans) for (const { paper } of papersOf(plan)) {
        if (paper.refs.length) paper.refs = paper.refs.map(match ??= referenceMatcher(questions));
      }
    },
    onSchemesChanged(listener) { schemesChanged = listener; },
    onPaperChanged(listener) { paperChanged = listener; },
    announcePaper(items) { paperChanged?.(items); },
  };
}
