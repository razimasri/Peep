import { hostedViewTiming } from "./hosted-view-timing.js";
import { button, documentTypes, element, searchDelay } from "./ui.js";

export function assetView({ bank, sourceControl, recut }) {
  const get = id => document.getElementById(id);
  const syllabus = get("asset-syllabus"), kind = get("asset-kind"), search = get("asset-search");
  const status = get("asset-status"), results = get("asset-results");
  const next = get("asset-next"), first = get("asset-first"), previous = get("asset-prev");
  for (const [value, label] of Object.entries(documentTypes)) kind.add(new Option(label, value));
  let generation = 0, timer, opened, file, subjects, cursors = [], last;
  const normal = value => value.trim().toLocaleLowerCase();

  // Browsing recent files needs no directory scan. Read it on first use.
  function directory() {
    const current = opened, snapshot = file;
    if (subjects) return subjects;
    subjects = current.fileSubjects().then(rows => {
      const entries = rows.map(({ board, code, title }) => ({ pair: [board, code], label: [board, code, title].filter(Boolean).join(" · ") }));
      if (opened === current && snapshot === file) get("asset-directory").replaceChildren(...entries.map(({ label }) => new Option("", label)));
      return entries;
    }).catch(error => {
      if (opened === current && snapshot === file) subjects = null;
      throw error;
    });
    return subjects;
  }
  syllabus.onfocus = () => void directory().catch(error => { status.textContent = error.message; });
  async function show(path = []) {
    clearTimeout(timer);
    const request = ++generation, current = opened;
    first.disabled = previous.disabled = next.disabled = true;
    status.textContent = "Loading files…";
    const timing = hostedViewTiming("load catalogue page");
    let outcome = "discarded", count;
    try {
      const subject = normal(syllabus.value);
      const pairs = subject ? (await directory()).filter(entry => normal(entry.label).includes(subject)).map(entry => entry.pair) : null;
      if (request !== generation || current !== bank()) return;
      timing?.mark("subject_filter");
      const found = pairs?.length === 0 ? [] : await current.assetPage({
        pairs, kind: kind.value, term: search.value.trim(), before: path.at(-1),
      });
      if (request !== generation || current !== bank()) return;
      timing?.mark("file_page");
      const page = found.slice(0, 50);
      results.replaceChildren(...page.map(asset => {
        const row = element("tr"), name = element("th", asset.name), actions = element("td");
        name.scope = "row";
        const audio = asset.media_type?.startsWith("audio/");
        if (audio) name.append(element("div", asset.spans ? `${asset.spans} proposed listening spans` :
          asset.alignment ? "No usable spans from import" : "No timed alignment", "muted"));
        actions.append(sourceControl(asset));
        if (asset.media_type === "application/pdf" && ["resource", "pre_release_material"].includes(asset.kind))
          actions.append(button("Recut pages…", () => void recut(asset)));
        row.append(name, element("td", audio ? "Recording" : documentTypes[asset.kind] ?? asset.kind), actions);
        return row;
      }));
      cursors = path;
      last = page.at(-1)?.id;
      const offset = path.length * 50;
      status.textContent = page.length ? `Files ${offset + 1}–${offset + page.length} · newest first` : "No matching files.";
      next.disabled = found.length <= 50;
      first.disabled = previous.disabled = !path.length;
      results.closest(".table-scroll").scrollTop = 0;
      timing?.mark("render");
      outcome = "ready";
      count = page.length;
    } catch (error) {
      if (request !== generation || current !== bank()) return;
      results.replaceChildren();
      file = null;
      status.textContent = error.message;
      outcome = "failed";
    } finally {
      timing?.finish(outcome, { page: path.length + 1, rows: count });
    }
  }
  function schedule() {
    generation++;
    clearTimeout(timer);
    first.disabled = previous.disabled = next.disabled = true;
    timer = setTimeout(() => void show(), searchDelay(search.value));
  }
  search.oninput = syllabus.oninput = schedule;
  kind.onchange = first.onclick = () => void show();
  previous.onclick = () => void show(cursors.slice(0, -1));
  next.onclick = () => void show([...cursors, last]);
  get("asset-clear").onclick = () => {
    search.value = syllabus.value = kind.value = "";
    void show();
  };
  return {
    async find(name) {
      await this.open();
      search.value = name;
      syllabus.value = kind.value = "";
      return show();
    },
    async open() {
      const current = bank();
      if (!current || (current === opened && file === current.loadedFile)) return;
      const changed = current !== opened;
      opened = current;
      file = current.loadedFile;
      subjects = null;
      get("asset-directory").replaceChildren();
      if (changed) {
        search.value = syllabus.value = kind.value = "";
        results.replaceChildren();
      }
      void show(changed ? [] : cursors);
    },
  };
}
