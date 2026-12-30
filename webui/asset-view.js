import { button, element } from "./ui.js";

export function assetView({ bank, directory, sourceControl, recut }) {
  const get = id => document.getElementById(id);
  const syllabus = get("asset-syllabus"), kind = get("asset-kind");
  const status = get("asset-status"), results = get("asset-results");
  const next = get("asset-next"), first = get("asset-first");
  let generation = 0, last = 0;
  async function show(after = 0) {
    const opened = bank(), request = ++generation;
    results.replaceChildren();
    first.hidden = next.hidden = true;
    if (!syllabus.value || !opened) {
      status.textContent = "Choose a syllabus to list its assets.";
      return;
    }
    status.textContent = "Loading assets…";
    try {
      const [board, code] = JSON.parse(syllabus.value);
      const found = await opened.assetPage({ board, code, kind: kind.value, after });
      if (request !== generation || opened !== bank()) return;
      const page = found.slice(0, 50);
      results.replaceChildren(...page.map(asset => {
        const row = element("li", asset.name + " ");
        if (asset.media_type.startsWith("audio/")) {
          row.append(element("span", asset.spans ? `${asset.spans} proposed listening spans` :
            asset.alignment ? "No usable spans from import" : "No timed alignment", "muted"));
        }
        row.append(sourceControl(asset));
        if (asset.media_type === "application/pdf") row.append(button("Recut pages…", () => void recut(asset)));
        return row;
      }));
      status.textContent = page.length ? `${page.length} assets on this page` : "No matching assets.";
      last = page.at(-1)?.id;
      next.hidden = found.length <= 50;
      first.hidden = !after;
    } catch (error) {
      if (request === generation && opened === bank()) status.textContent = error.message;
    }
  }
  syllabus.onchange = kind.onchange = () => void show();
  first.onclick = () => void show();
  next.onclick = () => void show(last);
  return {
    async open() {
      const opened = bank(), request = ++generation, previous = syllabus.value;
      results.replaceChildren();
      first.hidden = next.hidden = true;
      if (!opened) return;
      try {
        const rows = await directory(opened);
        if (request !== generation || opened !== bank()) return;
        syllabus.replaceChildren(new Option("Choose syllabus", ""), ...rows.map(({ board, code, title }) =>
          new Option(`${code} · ${title}`, JSON.stringify([board, code]))));
        if ([...syllabus.options].some(option => option.value === previous)) syllabus.value = previous;
        await show();
      } catch (error) {
        if (request === generation && opened === bank()) status.textContent = error.message;
      }
    },
  };
}
