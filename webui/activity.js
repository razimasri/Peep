// The Activity panel. Imports and library updates report plain state here;
// this module alone decides what is shown and owns the single Pause.
import { button, element } from "./ui.js";
import { renderWaiting } from "./import-tree.js";

const $ = (id) => document.getElementById(id);
const rowLimit = 20, finishedLimit = 40;
const empty = () => ({ imports: {}, updates: {} });
let sources = empty();
const pageFailures = new Map();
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
  // retryAt: when it tries again by itself, in the reader's own time zone.
  const note = [item.note, item.retryAt ? `Tries again at ${new Date(item.retryAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.` : ""].filter(Boolean).join(" ");
  setText(row.note, note);
  row.note.hidden = !note;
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

// Hosted presents a single server snapshot. Keep view selection and scroll
// independent of the polling cadence and of the local Web activity tree.
let remoteState;
const panes = ["live", "queue", "attention", "history"];
function selectPane(name) {
  for (const pane of panes) $("activity-" + pane + "-pane").hidden = pane !== name;
  for (const button of $("activity-views").children) button.setAttribute("aria-pressed", String(button.dataset.pane === name));
  $("activity-body").scrollTop = 0;
}
for (const button of $("activity-views").children) button.onclick = () => selectPane(button.dataset.pane);

function elapsed(seconds) {
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}
function historyRow(item) {
  if (!item.at) return item;
  const time = new Date(item.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  return { ...item, note: [time, item.outcome, item.note].filter(Boolean).join(" · ") };
}
function renderHosted(now, importing, queued, issues) {
  const { workers, output, queue = [], error, starting, age = 0 } = remoteState;
  const { imports } = sources;
  const stale = age > 10000;
  const unavailable = error || starting || stale;
  if (unavailable) {
    setText($("activity-headline"), error ? "Importer unavailable" : starting ? "Starting importer…" : "Waiting for server update");
    setText($("activity-note"), error || (stale ? `Last report ${elapsed(Math.floor(age / 1000))} ago` : ""));
    $("activity-note").hidden = !error && !stale;
    $("activity-bar").hidden = true;
  } else if (!paused && imports.total && (importing || imports.scanning)) {
    setText($("activity-headline"), `${imports.done ?? 0} of ${imports.total} processed`);
    const note = [imports.scanning ? "Still finding files · total may grow" : imports.eta ? `About ${imports.eta} min left` : "", imports.warning, sources.updates.status].filter(Boolean).join(" · ");
    setText($("activity-note"), note);
    $("activity-note").hidden = !note;
    $("activity-bar").hidden = false;
    $("activity-bar").max = imports.total;
    $("activity-bar").value = imports.done ?? 0;
  }
  setText($("queue-count"), queued.toLocaleString());
  setText($("issue-count"), issues.toLocaleString());
  $("activity-now").hidden = Boolean(unavailable || !(sources.updates.beside || !workers && now));
  $("activity-workers").hidden = !workers || Boolean(unavailable);
  if (workers && !unavailable) {
    const { checking, extracting, total, stage, writing, prepared, peak, seconds } = workers;
    setText($("activity-stage"), stage || now?.note || "Idle");
    setText($("stage-elapsed"), seconds == null ? "" : elapsed(seconds));
    const path = (now?.name || "").split("/");
    setText($("activity-file"), path.pop());
    setText($("activity-path"), path.join("/"));
    setText($("worker-load"), `${checking + extracting} / ${total}`);
    setText($("worker-ready"), String(prepared ?? "—"));
    setText($("worker-writer"), writing ? "Busy" : "Idle");
    const context = writing ? "Saving one document at a time to protect the library." :
      prepared && !checking && !extracting ? "Prepared files are waiting for the current document to finish." :
      !now && !paused && stage === "Idle" ? "Imports continue on the server when you close this tab." : "";
    setText($("activity-context"), context);
    setText($("worker-breakdown"), `${extracting} extracting · ${checking} checking · Peak in 30 seconds: ${peak ?? "—"}`);
  }
  $("activity-output").hidden = !output || Boolean(unavailable);
  if (output) {
    setText($("activity-saved"), [plural(output.papers, "question paper"), plural(output.schemes, "mark scheme"),
      ...(output.readings ? [plural(output.readings, "syllabus reading")] : []), plural(output.updates ?? 0, "update")].join(" · "));
    setText($("activity-rate"), plural(output.recent, "save") + " in the last 5 min" + (output.last == null ? "" : " · Last save " + elapsed(output.last) + " ago"));
    renderList("activity-recent", finished.filter(item => item.outcome === "imported" || item.outcome === "updated").slice(0, 3).map(historyRow));
  }
  $("activity-preview").hidden = !queue.length || Boolean(unavailable);
  renderList("activity-preview-list", queue);
  $("queue-empty").hidden = Boolean(queued || queue.length || !$("activity-priority").hidden);
  $("issues-empty").hidden = Boolean(issues);
  $("history-empty").hidden = Boolean(finished.length);
}

function render() {
  timer = undefined;
  const { imports, updates } = sources;
  // Work shares one document lock. A waiting import is not the current document.
  const importing = imports.now && !(imports.now.waiting && updates.now);
  const now = importing ? imports.now : updates.now;
  // Maths read a second time goes on beside either.
  const { beside } = updates;
  const requested = updates.requests ?? [];
  const importsLeft = imports.remaining ?? 0;
  const updatesLeft = updates.remaining ?? 0;
  // A held update may be compared with what is saved before it is approved (held-updates.js).
  const held = new Map(activity.heldUpdates().map(update => ["update:" + update.document_id, update]));
  const attention = [...pageFailures.values(), ...updates.attention ?? [], ...imports.attention ?? []].map(item =>
    activity.compareHeld && held.has(item.key) ? { ...item, actions: [{ label: "Compare…", title: `Compare the held update with what is saved: ${item.name}`,
      run: () => activity.compareHeld(held.get(item.key), item.name) }, ...item.actions ?? []] } : item);
  const attentionTotal = pageFailures.size + (updates.attentionTotal ?? 0) + (imports.attentionTotal ?? 0);

  let headline, note = "";
  if (paused) {
    headline = now || beside || imports.busy ? "Pausing after the current step…" : "Paused";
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
    headline = updates.checking ? "Checking the library…" : beside ? "Reading maths a second time" : attentionTotal ? "Nothing running" : "Up to date";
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

  // An import's current document is shown in the Import folder tree instead, the importer's below.
  const shown = [remoteState?.workers || importing && imports.treeShown ? undefined : now, beside].filter(Boolean);
  $("activity-now").hidden = !shown.length;
  renderList("activity-now-list", shown);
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

  // Hidden while nothing is held: approving is offered from the list itself.
  $("activity-held").hidden = !activity.heldUpdates().length && !updates.approved;

  const waits = imports.waiting ?? [];
  $("activity-waiting").hidden = !waits.length;
  setText($("activity-waiting-title"), `Waiting in the import folder (${waits.reduce((sum, { count }) => sum + count, 0).toLocaleString()})`);
  renderWaiting($("activity-waiting-list"), waits, activity.waitingFiles);

  const summary = Object.entries(totals).map(([outcome, count]) => `${count.toLocaleString()} ${outcome}`).join(" · ");
  $("activity-done").hidden = !summary;
  setText($("activity-done-summary"), `Done: ${summary}`);
  renderList("activity-done-list", remoteState ? finished.map(historyRow) : finished);
  if (remoteState) renderHosted(now, importing, requested.length + Math.max(0, importsLeft) + updatesLeft, attentionTotal);

  setText($("activity-pause"), paused ? "Resume" : "Pause");
  $("activity-pause").disabled = !writable || Boolean(remoteState?.error || remoteState?.starting);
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
  // The paths behind one of imports.waiting's reasons, supplied by intake.
  waitingFiles: async () => [],
  failure(note) {
    const key = "page:" + note;
    if (pageFailures.has(key)) return;
    if (pageFailures.size >= rowLimit) pageFailures.delete(pageFailures.keys().next().value);
    pageFailures.set(key, { key, name: "Unexpected error", note, actions: [
      { label: "Dismiss", run() { pageFailures.delete(key); changed(); } },
    ] });
    changed();
  },
  snapshot() {
    return { sources, finished, totals, paused };
  },
  // waiting: rows the viewer adds to "Needs attention" (Hosted recordings to confirm).
  remote(state, priority = [], waiting = [], waitingTotal = waiting.length) {
    if (!remoteState) {
      $("activity").classList.add("server-activity");
      $("activity-views").hidden = false;
      $("activity-done").open = true;
      selectPane("live");
    }
    remoteState = state;
    if (state.sources) {
      sources.imports = { ...state.sources.imports, treeShown:false, priority, priorityTools:Boolean(state.hostedPriority?.pending?.length || priority.length) };
      sources.updates = state.sources.updates;
      finished = state.finished;
      totals = state.totals;
      if (waiting.length) {
        sources.imports.attention = [...waiting, ...sources.imports.attention ?? []];
        sources.imports.attentionTotal = (sources.imports.attentionTotal ?? 0) + waitingTotal;
      }
    }
    paused = Boolean(state.requestedPause);
    if (state.starting || state.error) {
      sources = empty();
      sources.imports = { scanning: !!state.starting, warning: state.error || "Starting the Ubuntu importer…" };
    }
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
    if (source === "updates") activity.updatesReported?.();
  },
  // Library updates held for a person's look: [{ document_id, file, key, path, options }] (whiskers.js).
  heldUpdates: () => sources.updates.held ?? [],
  approvedWaiting: () => sources.updates.approved ?? 0,
  updateProblems: () => (sources.updates.attention ?? []).map(({ name, note, detail }) => ({ name, note, message: detail })),
  finish(item, outcome) {
    totals[outcome] = (totals[outcome] ?? 0) + 1;
    if (globalThis.PEEP_WORKER) item = { ...item, at: Date.now(), outcome };
    finished = [item, ...finished.filter(other => other.key !== item.key)].slice(0, finishedLimit);
    changed();
  },
  open(canWrite) {
    $("activity-workers").hidden = true;
    remoteState = undefined;
    $("activity").classList.remove("server-activity");
    $("activity-views").hidden = true;
    for (const pane of panes) $("activity-" + pane + "-pane").hidden = false;
    for (const id of ["activity-output", "activity-preview", "queue-empty", "issues-empty", "history-empty"]) $(id).hidden = true;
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
export async function openPdf(read, type = "application/pdf") {
  const file = await read();
  if (!file) throw new Error("The file could not be found.");
  // A hosted import file is not a Blob until read.
  const blob = file instanceof Blob ? file.slice(0, file.size, type) : new Blob([await file.arrayBuffer()], { type });
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// A file name that opens its PDF (or recording) when clicked, wherever a decision names a file.
export function pdfNameLink(name, read, type) {
  const link = element("a", name, "pdf-name-link");
  link.href = "#";
  link.title = `Open ${name}`;
  link.onclick = (event) => {
    event.preventDefault();
    openPdf(read, type).catch(error => { link.title = `Could not open ${name}: ${error.message}`; });
  };
  return link;
}

$("activity-pause").onclick = $("pause-auto-import").onclick = () => activity.setPaused(!paused);
