// "Export part of this library…": choose syllabuses, see what the export holds,
// then run it. Web runs it in a worker and streams the ZIP to a file the person
// chooses; Hosted runs it on the server and offers a download.
import { button, element, syllabusLabel } from "./ui.js";
import { checkSelection, exportName } from "./library-export.js";
import { hostedViewer, request, serverExportURL } from "./server-files.js";

const $ = (id) => document.getElementById(id);
const AREA = "peep-export";
// Qualifications in list order, youngest first; one missing here shows as stored.
const QUALIFICATIONS = { PRIMARY: "Primary", LOWER_SECONDARY: "Lower Secondary", IGCSE: "IGCSE", O_LEVEL: "O Level", AS_A_LEVEL: "AS & A Level",
  IB_MYP: "Middle Years Programme", IB_DP: "Diploma Programme", IBDP: "Diploma Programme" };
const NO_PAPERS = "No papers yet", stages = [...new Set(Object.values(QUALIFICATIONS))];
const qualificationOf = ({ qualification, papers }) => QUALIFICATIONS[qualification] ?? (qualification || (papers ? "Other" : NO_PAPERS));
const stage = (name) => name === NO_PAPERS ? 99 : stages.includes(name) ? stages.indexOf(name) : 50;
const when = (date) => new Date(date).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
const number = (value) => value.toLocaleString();
export const count = (value, one, many = one + "s") => `${number(value)} ${value === 1 ? one : many}`;
export function size(bytes) {
  if (bytes < 1e6) return `${Math.max(1, Math.round(bytes / 1e3))} kB`;
  return bytes < 1e9 ? `${Math.round(bytes / 1e6)} MB` : `${(bytes / 1e9).toFixed(1)} GB`;
}

// Temporary files (area…) of exports or merges that ended without cleaning up. One still in use
// by another tab cannot be removed, and is left.
export async function removeTemporary(area, name) {
  const root = await navigator.storage.getDirectory();
  const remove = (entry) => root.removeEntry(entry, { recursive: true }).then(() => true, (error) => error.name === "NotFoundError");
  if (name) {
    // A worker that was just stopped lets go of its files a moment later.
    for (let attempt = 0; attempt < 20 && !await remove(name); attempt++) await new Promise((resolve) => setTimeout(resolve, 100));
    return;
  }
  for await (const [entry] of root.entries()) if (entry.startsWith(area)) await remove(entry);
}

export function installExportDialog(currentBank) {
  const dialog = $("export-dialog"), chosen = new Map(), opened = new Map();
  let board, bank, choices = [], holds = null, sequence = 0, timer, active = null;

  const say = (text) => { $("export-status").textContent = text; };
  const year = (id) => $(id).value.trim() === "" ? null : Number($(id).value);
  const selection = () => ({ syllabuses: [...chosen.values()].map(({ board, code }) => [board, code]),
    from: year("export-from"), to: year("export-to"), originals: $("export-originals").checked });

  function refreshControls() {
    $("export-choices").disabled = Boolean(active);
    $("export-start").disabled = Boolean(active) || !holds?.documents;
    $("export-cancel").hidden = !active;
    if (!active) $("export-progress").hidden = true;
  }
  function progress({ label, value, max, unit }) {
    const bar = $("export-progress");
    bar.hidden = false;
    if (value > 0) { bar.max = max; bar.value = value; } else bar.removeAttribute("value");
    say(label + (value > 0 ? unit === "bytes" ? ` · ${size(value)} of ${size(max)}` : ` · ${Math.floor(value / max * 100)}%` : "") + "…");
  }

  const keyOf = ({ board, code }) => board + "\n" + code;
  const labelOf = (choice) => syllabusLabel(choice.board, choice.code, choice.title);
  const changed = () => { list(); summarise(); };
  function choose(list, on) { for (const choice of list) on ? chosen.set(keyOf(choice), choice) : chosen.delete(keyOf(choice)); }

  // Every choice, whatever board or search is showing, so none is hidden.
  function showChosen() {
    const all = [...chosen.values()], box = $("export-chosen");
    box.hidden = !all.length;
    if (!all.length) { box.replaceChildren(); return; }
    const clear = button("Clear", () => { chosen.clear(); changed(); $("export-search").focus(); });
    const chips = all.slice(0, 12).map((choice) => {
      const chip = button(`${choice.board === "IB" ? "IB " : ""}${labelOf(choice)} ×`, () => { choose([choice], false); changed(); ($("export-chosen").querySelector("button") ?? $("export-search")).focus(); });
      chip.setAttribute("aria-label", `Remove ${choice.board} ${labelOf(choice)}`);
      return chip;
    });
    box.replaceChildren(element("strong", `${number(all.length)} chosen`), ...chips,
      ...(all.length > 12 ? [element("span", `and ${number(all.length - 12)} more`, "muted")] : []), clear);
  }

  // One board at a time, then its qualifications as sections that open.
  function list() {
    showChosen();
    const boards = [...new Set(choices.map((choice) => choice.board))];
    if (!boards.includes(board)) board = boards.length === 1 ? boards[0] : boards.find((name) => choices.some((choice) => choice.board === name && chosen.has(keyOf(choice)))) ?? boards[0];
    $("export-boards").hidden = boards.length < 2;
    const words = $("export-search").value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matches = choices.filter((choice) => {
      const text = `${choice.board} ${qualificationOf(choice)} ${choice.code} ${labelOf(choice)}`.toLowerCase();
      return words.every((word) => text.includes(word));
    });
    $("export-boards").replaceChildren(...boards.map((name) => {
      const tab = button(`${name} (${number(matches.filter((choice) => choice.board === name).length)})`, () => { board = name; list(); $("export-boards").querySelector("[aria-pressed=true]").focus(); });
      tab.setAttribute("aria-pressed", String(name === board));
      return tab;
    }));
    const groups = new Map();
    for (const choice of matches) if (choice.board === board) {
      const name = qualificationOf(choice);
      groups.get(name)?.push(choice) ?? groups.set(name, [choice]);
    }
    const order = [...groups].sort(([a], [b]) => stage(a) - stage(b) || a.localeCompare(b));
    const sections = order.map(([name, members]) => {
      const section = element("details"), summary = element("summary"), key = board + "\n" + name;
      const title = () => {
        const picked = members.filter((choice) => chosen.has(keyOf(choice))).length;
        summary.textContent = `${name} · ${number(members.length)}${picked ? ` · ${number(picked)} chosen` : ""}`;
        every.textContent = picked === members.length ? "Choose none" : words.length ? "Choose all found" : "Choose all";
      };
      const every = button("", () => { choose(members, !members.every((choice) => chosen.has(keyOf(choice)))); opened.set(key, true); changed();
        [...$("export-syllabuses").querySelectorAll("details > button")].find((other) => other.dataset.group === key)?.focus(); });
      every.dataset.group = key;
      // Rows are made when a section first opens.
      const fill = () => {
        if (section.childElementCount > 1) return;
        section.append(every, ...members.map((choice) => {
          const row = element("label", "", "check"), box = element("input");
          box.type = "checkbox";
          box.checked = chosen.has(keyOf(choice));
          box.onchange = () => { choose([choice], box.checked); title(); showChosen(); summarise(); };
          const span = choice.first === choice.last ? choice.first : `${choice.first}–${choice.last}`;
          row.append(box, element("span", labelOf(choice)), element("span", `${count(choice.papers, "paper")} · ${span}`, "muted"));
          return row;
        }));
      };
      section.append(summary);
      title();
      section.open = words.length > 0 || groups.size === 1 || Boolean(opened.get(key));
      if (section.open) fill();
      summary.onclick = () => { if (!words.length) opened.set(key, !section.open); };
      section.ontoggle = () => { if (section.open) fill(); };
      return section;
    });
    const elsewhere = boards.filter((name) => name !== board && matches.some((choice) => choice.board === name));
    $("export-syllabuses").replaceChildren(...sections.length ? sections : [element("p", !choices.length ? "This library has no documents yet."
      : `No ${board} syllabus matches.${elsewhere.length ? ` Look under ${elsewhere.join(" or ")}.` : ""}`, "muted")]);
  }

  function summarise() {
    const run = ++sequence, wanted = selection(), summary = $("export-summary");
    holds = null;
    clearTimeout(timer);
    refreshControls();
    if (!wanted.syllabuses.length) { summary.textContent = "Choose at least one syllabus."; return; }
    try { checkSelection(wanted); } catch (error) { summary.textContent = error.message; return; }
    summary.textContent = "Counting…";
    timer = setTimeout(async () => {
      try {
        const found = await bank.exportSummary(wanted);
        if (run !== sequence) return;
        holds = found;
        const left = found.restricted.reduce((sum, [, amount]) => sum + amount, 0);
        const bytes = found.databaseBytes + (wanted.originals ? found.originalBytes : 0);
        summary.textContent = !found.documents ? "Nothing in this range." :
          `${count(found.papers, "paper")}, ${count(found.questions, "question")}, ${count(found.documents, "document")}. ` +
          `Unzipped, about ${size(bytes)}${wanted.originals ? `, of which ${size(found.originalBytes)} is original files` : " without original files"}.` +
          (left ? ` ${count(left, "restricted or unsupported document")} will be left out.` : "");
      } catch (error) { if (run === sequence) summary.textContent = "Could not count this choice. " + error.message; }
      if (run === sequence) refreshControls();
    }, 250);
  }

  function finished(result, link, from) {
    const items = [
      ...(from ? [`The library as backed up on ${when(from)}.`] : []),
      `${count(result.papers, "paper")}, ${count(result.questions, "question")}, ${count(result.figures, "figure")}, ${count(result.schemes, "mark scheme reading")}.`,
      `ZIP: ${size(result.zipBytes)}. Database inside it: ${size(result.databaseBytes)}.`,
      result.originals ? `${count(result.originals, "original file")} included (${size(result.originalBytes)}).` : "Original files are not included.",
      ...(result.missing.length ? [`${count(result.missing.length, "original")} could not be included because the file is missing or has changed: ${result.missing.slice(0, 5).join(", ")}${result.missing.length > 5 ? "…" : ""}`] : []),
      ...(result.restricted.length ? [`Left out as restricted or unsupported: ${result.restricted.map(([kind, amount]) => `${amount} ${kind.replaceAll("_", " ")}`).join(", ")}.`] : []),
      ...(result.otherEntries ? [`${count(result.otherEntries, "entry", "entries")} of cross-listed papers under other syllabuses left out.`] : []),
      ...(result.left.length ? [`This library also holds, and the export does not: ${result.left.join("; ")}.`] : []),
    ];
    const ul = element("ul");
    for (const item of items) ul.append(element("li", item));
    $("export-result").replaceChildren(...(link ? [link] : []), ul);
  }

  // Web. The library's save lock is held only while rows are copied, so the
  // file cannot change under the reader; saves waiting in this browser go next.
  async function exportHere(wanted, name) {
    if (!globalThis.showSaveFilePicker) throw new Error("Exporting needs Chrome or Edge, which can save a large file as it is made.");
    const target = await showSaveFilePicker({ suggestedName: name + ".zip", types: [{ description: "ZIP archive", accept: { "application/zip": [".zip"] } }] });
    if (!/\.zip$/i.test(target.name)) throw new Error("Save the export as a .zip file.");
    const area = AREA + "-" + crypto.randomUUID();
    let worker, saved = false;
    active = { cancel() {
      active.cancelled = true;
      // Copying rows cannot be interrupted, and nothing has been written yet.
      if (active.released) worker?.postMessage({ cancel: true });
      else active.stop?.();
    } };
    refreshControls();
    progress({ label: "Waiting for the library", value: 0 });
    try {
      await removeTemporary(AREA);
      const schema = await fetch(new URL("./question_bank.sql", import.meta.url), { cache: "no-store" });
      if (!schema.ok) throw new Error("Could not load Peep's library format.");
      const schemaText = await schema.text();
      const result = await new Promise((resolve, reject) => {
        const stopped = () => reject(new DOMException("Export cancelled.", "AbortError"));
        active.stop = stopped;
        void navigator.locks.request("peep-library:" + bank.id, async () => {
          if (active?.cancelled) return;
          const file = await bank.dbHandle.getFile();
          const repository = await bank.handle.getDirectoryHandle("repository").catch(() => null);
          await new Promise((release) => {
            worker = new Worker(new URL("./library-export-worker.js", import.meta.url), { type: "module" });
            active.stop = () => { worker.terminate(); release(); stopped(); };
            worker.onerror = (event) => { release(); reject(new Error(event.message || "The export could not start.")); };
            worker.onmessage = ({ data }) => {
              if (data.progress) { if (!active?.cancelled) progress(data.progress); return; }
              if (data.released) { active.released = true; release(); worker.postMessage({ write: true }); return; }
              release();
              if (data.error) reject(Object.assign(new Error(data.error.message), { name: data.error.name }));
              else resolve(data.result);
            };
            worker.postMessage({ file, repository, target, schema: schemaText, selection: wanted, folder: name, area });
          });
        }).catch(reject);
      });
      saved = true;
      finished(result);
      say(`Saved ${target.name}.`);
    } finally {
      worker?.terminate();
      // The picker made an empty file; an older one chosen for replacement is untouched.
      if (!saved && !(await target.getFile().catch(() => null))?.size) await target.remove?.().catch(() => {});
      await removeTemporary(AREA, area).catch(() => {});
    }
  }

  const server = async (options) => (await request("export", bank.handle.path, options)).json();
  function offer(state) {
    const link = element("a", `Download ${state.name}.zip`, "");
    link.href = serverExportURL(state.id);
    link.download = state.name + ".zip";
    const row = element("p"), remove = element("button", "Remove from the server");
    remove.type = "button";
    remove.onclick = async () => {
      try { await server({ method: "DELETE" }); $("export-result").replaceChildren(); say("Removed from the server."); }
      catch (error) { say(error.message); }
    };
    row.className = "actions";
    row.append(link, remove);
    finished(state.result, row, state.from);
    say("Ready to download. The server keeps this file for 12 hours, or until the next export.");
  }
  // Hosted: follow the server's export until it ends. It continues when this
  // dialog or tab closes, and is picked up again when the dialog opens.
  async function follow(starting) {
    active = { async cancel() { active.cancelled = true; await starting; await server({ method: "DELETE" }); } };
    refreshControls();
    let state = await starting;
    while (!active.cancelled) {
      if (state.error) throw new Error(state.error);
      if (state.none) throw new Error("The server stopped this export. Start it again.");
      if (state.result) { offer(state); return; }
      progress(state.progress);
      await new Promise((resolve) => setTimeout(resolve, 1000));
      if (!active.cancelled) state = await server();
    }
    throw new DOMException("Export cancelled.", "AbortError");
  }

  async function attempt(work) {
    try { await work(); }
    catch (error) { say(error.name === "AbortError" ? "Export cancelled." : "Export failed. " + error.message); }
    finally { active = null; refreshControls(); }
  }

  $("export-library").onclick = async () => {
    const next = currentBank();
    if (!next?.handle) return;
    dialog.showModal();
    if (active) return;
    if (bank !== next) { bank = next; chosen.clear(); opened.clear(); board = undefined; choices = []; $("export-result").replaceChildren(); say(""); }
    $("export-search").value = "";
    summarise();
    if (!choices.length) $("export-syllabuses").replaceChildren(element("p", "Reading the syllabuses…", "muted"));
    try { choices = await bank.exportChoices(); list(); }
    catch (error) { $("export-syllabuses").replaceChildren(element("p", "Could not read the syllabuses. " + error.message, "muted")); }
    if (!hostedViewer || active) return;
    const state = await server().catch(() => null);
    // Hosted exports from its newest backup; saves since then need a copy of the whole library.
    $("export-fresh-choice").hidden = !state?.backup;
    $("export-fresh").checked = false;
    if (state?.backup) $("export-fresh-label").textContent = `Include what was saved after the last backup (${when(state.backup)}). This copies the whole library first and takes much longer.`;
    if (state?.result) offer(state);
    else if (state?.progress && !state.error && !active) void attempt(() => follow(state));
  };
  $("export-search").oninput = list;
  for (const id of ["export-from", "export-to"]) $(id).oninput = summarise;
  $("export-originals").onchange = summarise;
  $("export-cancel").onclick = () => { if (!active) return; say("Cancelling…"); void Promise.resolve(active?.cancel()).catch(error => say(error.message)); };
  $("export-start").onclick = () => {
    const wanted = selection(), name = exportName(wanted);
    $("export-result").replaceChildren();
    void attempt(async () => hostedViewer
      ? follow(server({ method: "POST", body: JSON.stringify({ ...wanted, fresh: $("export-fresh").checked }) }))
      : exportHere(wanted, name));
  };
}
