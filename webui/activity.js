// The Activity panel. Imports and library updates report plain state here;
// this module alone decides what is shown and owns the single Pause.
import { button, element } from "./ui.js";

const $ = (id) => document.getElementById(id);
const rowLimit = 20, finishedLimit = 40;
const empty = () => ({ imports: {}, updates: {} });
let sources = empty();
let finished = [];
let totals = {};
let paused = false;
let writable = false;
let opened = false;
let timer;
const listeners = new Set();
const lists = new Map();

const plural = (count, one, many = one + "s") => `${count.toLocaleString()} ${count === 1 ? one : many}`;

function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

function announce(message) {
  $("job-announcement").textContent = message;
}

// Rows are updated in place so focus and open details survive progress.
function makeRow() {
  const node = element("li", "", "activity-row");
  const row = { node, name: element("strong"), note: element("p", "", "muted"), error: element("p", "", "activity-error"),
    details: element("details"), detail: element("pre"), actions: element("div", "", "actions"), signature: "", run: [] };
  row.error.setAttribute("role", "alert");
  row.details.append(element("summary", "Details"), row.detail);
  node.append(row.name, row.note, row.error, row.details, row.actions);
  row.error.hidden = true;
  return row;
}

function fillRow(row, item) {
  setText(row.name, item.name);
  setText(row.note, item.note ?? "");
  row.note.hidden = !item.note;
  setText(row.detail, item.detail ?? "");
  row.details.hidden = !item.detail;
  const actions = item.actions ?? [];
  row.run = actions.map(action => action.run);
  const signature = JSON.stringify(actions.map(({ label, title }) => [label, title]));
  if (signature !== row.signature) {
    row.signature = signature;
    row.actions.replaceChildren(...actions.map(({ label, title }, index) => {
      const control = button(label, async () => {
        row.error.hidden = true;
        try { await row.run[index]?.(); }
        catch (error) {
          row.error.textContent = error.message;
          row.error.hidden = false;
        }
      });
      control.setAttribute("aria-label", title ?? `${label}: ${item.name}`);
      if (title) control.title = title;
      return control;
    }));
  }
  actions.forEach((action, index) => {
    const control = row.actions.children[index];
    // A disabled button drops focus to the page, so keep it in the panel.
    if (action.disabled && control === document.activeElement) $("activity-title").focus({ preventScroll: true });
    control.disabled = Boolean(action.disabled);
  });
  row.actions.hidden = !actions.length;
}

function renderList(id, items) {
  const list = $(id);
  if (!lists.has(id)) lists.set(id, new Map());
  const rows = lists.get(id);
  const hadFocus = list.contains(document.activeElement);
  const focusName = document.activeElement?.getAttribute?.("aria-label");
  const live = new Set(items.map(item => item.key));
  for (const [key, row] of rows) {
    if (live.has(key)) continue;
    row.node.remove();
    rows.delete(key);
  }
  items.forEach((item, index) => {
    if (!rows.has(item.key)) rows.set(item.key, makeRow());
    const row = rows.get(item.key);
    fillRow(row, item);
    if (list.children[index] !== row.node) list.insertBefore(row.node, list.children[index] ?? null);
  });
  if (hadFocus && !list.contains(document.activeElement)) {
    const same = [...list.querySelectorAll("button:not(:disabled)")].find(node => node.getAttribute("aria-label") === focusName);
    (same ?? $("activity-title")).focus({ preventScroll: true });
  }
}

function render() {
  timer = undefined;
  const { imports, updates } = sources;
  // Work shares one document lock. A waiting import is not the current document.
  const importing = imports.now && !(imports.now.waiting && updates.now);
  const now = importing ? imports.now : updates.now;
  const requested = updates.requests ?? [];
  const importsLeft = imports.remaining ?? 0;
  const updatesLeft = updates.remaining ?? 0;
  const attention = [...updates.attention ?? [], ...imports.attention ?? []];
  const attentionTotal = (updates.attentionTotal ?? 0) + (imports.attentionTotal ?? 0);

  let headline, note = "";
  if (paused) {
    headline = now || imports.busy ? "Pausing after the current step…" : "Paused";
    note = "Imports, scans and library updates wait until you resume.";
  } else if (now && importing) {
    headline = `Importing ${Math.min((imports.done ?? 0) + 1, imports.total)} of ${(imports.total ?? 1).toLocaleString()}`
      + (imports.scanning ? " found so far" : "");
    note = imports.eta ? `About ${imports.eta} min left` : "";
  } else if (now) headline = "Updating the library";
  else if (imports.scanning) headline = "Scanning the import folder…";
  else if (!opened) headline = "Nothing running";
  else if (!writable) {
    headline = "Nothing running";
    note = "This library is read-only. Imports and updates are off.";
  } else if (requested.length || importsLeft || updatesLeft) headline = "Starting the next document…";
  else {
    headline = updates.checking ? "Checking the library…" : attentionTotal ? "Nothing running" : "Up to date";
    note = "Watching the import folder for new PDFs.";
  }
  note = [note, !paused && imports.scanning && now ? "Scanning the import folder." : "", updates.status, imports.warning]
    .filter(Boolean).join(" ");
  setText($("activity-headline"), headline);
  setText($("activity-note"), note);
  $("activity-note").hidden = !note;

  const bar = $("activity-bar");
  bar.hidden = !now;
  if (now && importing && !imports.scanning && imports.total) {
    bar.max = imports.total;
    bar.value = imports.done ?? 0;
  } else bar.removeAttribute("value");

  // An import's current document is shown in the Import folder tree instead.
  $("activity-now").hidden = !now || Boolean(importing && imports.treeShown);
  renderList("activity-now-list", now ? [now] : []);
  const next = [requested.length ? plural(requested.length, "request") : "",
    importsLeft ? plural(importsLeft, "import") : "",
    updatesLeft ? plural(updatesLeft, "automatic update") : ""].filter(Boolean).join(" · ");
  $("activity-next").hidden = !next;
  setText($("activity-next-summary"), next);
  renderList("activity-next-list", requested);

  const priority = imports.priority ?? [];
  $("activity-priority").hidden = !priority.length && !imports.priorityTools;
  renderList("activity-priority-list", priority);

  $("activity-attention").hidden = !attentionTotal;
  setText($("activity-attention-title"), `Needs attention (${attentionTotal.toLocaleString()})`);
  renderList("activity-attention-list", attention.slice(0, rowLimit));
  const hiddenRows = attentionTotal - Math.min(attention.length, rowLimit);
  $("activity-more").hidden = hiddenRows <= 0;
  setText($("activity-more"), `${hiddenRows.toLocaleString()} more not shown. Resolve these first to see the rest.`);

  const summary = Object.entries(totals).map(([outcome, count]) => `${count.toLocaleString()} ${outcome}`).join(" · ");
  $("activity-done").hidden = !summary;
  setText($("activity-done-summary"), `Done: ${summary}`);
  renderList("activity-done-list", finished);

  setText($("activity-pause"), paused ? "Resume" : "Pause");
  $("activity-pause").disabled = !writable;
  setText($("pause-auto-import"), paused ? "Resume activity" : "Pause activity");

  // Automatic updates run often and quietly, so they do not inflate the badge.
  const count = requested.length + importsLeft + (now && (importing || now.requested) ? 1 : 0);
  const badge = $("active-count");
  badge.hidden = !count && !attentionTotal;
  badge.classList.toggle("needs-attention", !count && Boolean(attentionTotal));
  setText(badge, count ? count.toLocaleString() : "!");
  // The Activity icon pulses gently while a document or scan is running, not when idle or paused.
  $("activity-toggle").classList.toggle("activity-working", !paused && Boolean(now || imports.scanning));
  $("activity-toggle").setAttribute("aria-label", ["Activity", paused ? "paused" : "",
    count ? `${count} in progress or waiting` : "", attentionTotal ? `${attentionTotal} ${attentionTotal === 1 ? "needs" : "need"} attention` : ""].filter(Boolean).join(", "));
}

// Coalesces bursts of progress. A timer also runs while the tab is hidden.
function changed() {
  timer ??= setTimeout(render, 80);
}

export const activity = {
  snapshot() {
    return { sources, finished, totals, paused };
  },
  remote(state, priority = []) {
    const counts = $("activity-workers");
    counts.hidden = !state.workers || Boolean(state.error || state.starting);
    if (!counts.hidden) {
      const { checking, extracting, writing, total, peak, prepared, stage } = state.workers;
      const active = checking + extracting;
      const detail = stage ? ` · Peak (30 s): ${peak} · ${prepared} awaiting publication · Stage: ${stage}` : "";
      setText(counts, `PDF workers: ${active}/${total} active · ${extracting} extracting · ${checking} checking${detail} · Database writer: ${writing ? "busy" : "idle"}`);
    }
    if (state.sources) {
      sources.imports = { ...state.sources.imports, treeShown:false, priority, priorityTools:false };
      sources.updates = state.sources.updates;
      finished = state.finished;
      totals = state.totals;
    }
    paused = Boolean(state.requestedPause);
    if (state.starting || state.error) sources.imports = { scanning:!!state.starting, warning:state.error || "Starting the Ubuntu importer…" };
    changed();
  },
  get paused() { return paused; },
  onPause(listener) { listeners.add(listener); },
  setPaused(value) {
    if (paused === value) return;
    paused = value;
    announce(paused ? "Activity paused. The current document finishes first." : "Activity resumed.");
    for (const listener of listeners) listener(paused);
    changed();
  },
  report(source, state) {
    sources[source] = { ...sources[source], ...state };
    changed();
  },
  finish(item, outcome) {
    totals[outcome] = (totals[outcome] ?? 0) + 1;
    finished = [item, ...finished.filter(other => other.key !== item.key)].slice(0, finishedLimit);
    changed();
  },
  open(canWrite) {
    $("activity-workers").hidden = true;
    sources = empty();
    finished = [];
    totals = {};
    paused = false;
    writable = canWrite;
    opened = true;
    $("activity-done").open = false;
    changed();
  },
};

// Call from a click: browsers only allow new tabs shortly after one.
export async function openPdf(read) {
  const file = await read();
  if (!file) throw new Error("The PDF could not be found.");
  // A hosted import file is not a Blob until read.
  const blob = file instanceof Blob ? file.slice(0, file.size, "application/pdf") : new Blob([await file.arrayBuffer()], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// A file name that opens its PDF when clicked, wherever a decision names a file.
export function pdfNameLink(name, read) {
  const link = element("a", name, "pdf-name-link");
  link.href = "#";
  link.title = `Open ${name}`;
  link.onclick = (event) => {
    event.preventDefault();
    openPdf(read).catch(error => { link.title = `Could not open ${name}: ${error.message}`; });
  };
  return link;
}

$("activity-pause").onclick = $("pause-auto-import").onclick = () => activity.setPaused(!paused);
