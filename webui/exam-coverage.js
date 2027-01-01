// Use the selected parts only. Keep the syllabus point distinct from its
// parent topic, and a proposed link distinct from a person's approval.
import { aboutOf } from "./syllabus-tags.js";
import { partNames } from "./exam-parts.js";
import { detailsOf } from "./question-demands.js";
import { tasksOf, TASKS } from "./question-tasks.js";
import { questionDemand } from "./statistics-demand.js";
import { button, element } from "./ui.js";

const selected = (item, tag) => !item.paths.length || !tag.part || item.paths.some(path =>
  path === tag.part || path.startsWith(tag.part + "/") || tag.part.startsWith(path + "/"));

function grid(headers, rows) {
  const scroll = element("div", "", "distribution"), table = element("table");
  const header = table.createTHead().insertRow(), body = table.createTBody();
  for (const title of headers) header.append(element("th", title));
  for (const values of rows) {
    const row = body.insertRow();
    values.forEach((value, index) => {
      const cell = element(index ? "td" : "th");
      if (!index) cell.scope = "row";
      cell.append(value);
      row.append(cell);
    });
  }
  scroll.append(table);
  return scroll;
}

async function readTags(bank, items) {
  const ids = new Set(items.filter(item => item.question).map(item => Number(/^saved:(\d+)$/.exec(item.key)?.[1])).filter(Number.isSafeInteger));
  const tags = new Map();
  for (const tag of ids.size ? await bank.examTopics([...ids]) : []) {
    if (!tags.has(tag.question)) tags.set(tag.question, []);
    tags.get(tag.question).push(tag);
  }
  return item => (tags.get(Number(item.key.slice(6))) ?? []).filter(tag => selected(item, tag));
}

async function report(title, draw) {
  const dialog = element("dialog", "", "exam-coverage"), head = element("header", "", "panel-header");
  dialog.setAttribute("aria-label", title);
  head.append(element("h2", title), button("Close", () => dialog.close()));
  const body = element("div", "", "dialog-body");
  body.append(element("p", "Reading the selected questions…", "muted"));
  dialog.append(head, body);
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
  try { body.replaceChildren(...await draw()); }
  catch (error) { body.textContent = "Could not compare the questions. " + error.message; }
}

export function coverageMatrix(bank, items) {
  return report("Learning objective coverage", async () => {
    const tags = await readTags(bank, items), rows = new Map(), unknown = [];
    items.forEach((item, i) => {
      const found = tags(item).filter(tag => tag.point);
      if (!found.length) unknown.push("Q" + (i + 1));
      for (const tag of found) {
        const name = tag.code + " · " + tag.point;
        if (!rows.has(name)) rows.set(name, { name, cells: new Map() });
        const cells = rows.get(name).cells;
        if (!cells.has(i)) cells.set(i, []);
        cells.get(i).push(tag);
      }
    });
    const out = [element("p", "A = approved · P = proposed. Each cell lists the tagged parts. A question-level tag applies to the whole question; a blank is not evidence of absence.", "muted")];
    if (unknown.length) out.push(element("p", "No matching tags available: " + unknown.join(", ")));
    if (rows.size) out.push(grid(["Syllabus point or objective", "Questions", ...items.map((_, i) => "Q" + (i + 1))],
      [...rows.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map(({ name, cells }) =>
        [name, cells.size, ...items.map((item, i) => {
          const links = cells.get(i);
          if (!links) return "—";
          const cell = element("span", links.map(t => (t.state === "approved" ? "A" : "P") + (t.part ? " " + partNames([t.part]) : "")).join(", "));
          cell.title = item.source + " · " + links.map(t => t.relation).join(", ");
          return cell;
        })])));
    return out;
  });
}

export function compareExams(bank, active, getVersions) {
  return report("Compare exam versions", async () => {
    const versions = [active, ...await getVersions()];
    if (versions.length < 2) return [element("p", "Create a parallel version first with Versions…")];
    const items = versions.flatMap(v => v.items);
    const tags = await readTags(bank, items);
    const revisions = [...new Set(items.map(item => item.displayRevision).filter(Number.isSafeInteger))];
    const details = new Map();
    for (let i = 0; i < revisions.length; i += 200)
      for (const [id, detail] of detailsOf(await bank.suggestionFacts(revisions.slice(i, i + 200)))) details.set(id, detail);
    const labels = ["Selections", "Total marks", "Time allowed"], breakdown = new Set();
    const columns = versions.map(({ items, settings }) => {
      const sums = new Map([["Selections", items.length], ["Total marks", items.some(item => item.marks == null) ? "Unknown" :
        items.reduce((sum, item) => sum + item.marks, 0)], ["Time allowed", settings.time || "Not set"]]);
      const add = name => { breakdown.add(name); sums.set(name, (sums.get(name) ?? 0) + 1); };
      const slots = items.map(item => {
        const detail = details.get(item.displayRevision), tiers = new Set(item.question?.entries.map(entry => entry.tier));
        const level = detail ? questionDemand(detail, tiers.size === 1 ? [...tiers][0] : null, item.paths).difficulty : "Unknown";
        add("Difficulty · " + level);
        const names = aboutOf(item, tags(item).map(tag => ({ ...tag, topic: tag.topic && tag.code + " · " + tag.topic })), "topic");
        for (const name of names.length ? names : ["Untagged"]) add("Topic · " + name);
        for (const task of new Set(tasksOf(detail, item.paths).map(t => t.type))) add("Task · " + TASKS[task]);
        const cell = element("span", [`${item.marks ?? "?"} marks`, level, ...names].join(" · "));
        cell.title = item.source;
        return cell;
      });
      return { sums, slots };
    });
    const titles = versions.map(v => v.title);
    return [element("p", "Counts are per selection, not marks. Topics may overlap and include proposals. Difficulty uses teacher ratings, then examiner reports or estimates. Matching counts do not guarantee equal difficulty.", "muted"),
      grid(["Measure", ...titles], [...labels, ...[...breakdown].sort()].map(name => [name, ...columns.map(c => c.sums.get(name) ?? 0)])),
      element("h3", "Question by question"), grid(["Slot", ...titles],
        Array.from({ length: Math.max(...columns.map(c => c.slots.length)) }, (_, i) => ["Q" + (i + 1), ...columns.map(c => c.slots[i] ?? "—")]))];
  });
}
