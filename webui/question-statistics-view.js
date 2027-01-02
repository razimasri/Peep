import { busy } from "./busy.js";
import { button, element } from "./ui.js";
import { researchView } from "./research-view.js";
import { historyView } from "./statistics-history-view.js";
import { demandView } from "./statistics-demand-view.js";
import { blueprintView } from "./statistics-blueprint.js";

const percent = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 1 });
// Styles and difficulty read each question: a large syllabus, never the library.
const MOST_READ = 20000;
export const share = (count, total) => !total ? "—" : count && count / total < .0005 ? "<0.1%" : percent.format(count / total);
const number = n => n.toLocaleString(undefined, { maximumFractionDigits: 2 });
const note = text => element("p", text, "muted");

function table(headers, rows) {
  const wrap = element("div", "", "distribution"), grid = element("table");
  const header = grid.createTHead().insertRow(), body = grid.createTBody();
  for (const name of headers) header.append(element("th", name));
  for (const cells of rows) {
    const row = body.insertRow();
    cells.forEach((value, index) => {
      const cell = element(index ? "td" : "th");
      if (!index) cell.scope = "row";
      cell.append(value ?? "—");
      row.append(cell);
    });
  }
  wrap.append(grid);
  return wrap;
}

function overview({ total, papers, types, topics, marks, unknown, inferred, tagged, approved }) {
  const view = element("div"), choices = types.find(row => row.name === "Multiple choice")?.count ?? 0;
  const count = (n, base) => base ? `${number(n)} (${share(n, base)})` : "—";
  function distribution(title, rows, byType) {
    const headers = [title, "Questions", "Share", "Marks", "Papers", ...(byType ? ["Within MCQ", "Within written"] : [])];
    const grid = table(headers, rows.map(row => [row.name, number(row.count), share(row.count, total),
      count(row.marks, marks), count(row.papers, papers),
      ...(byType ? [count(row.choices, choices), count(row.count - row.choices, total - choices)] : [])]));
    [...grid.querySelectorAll("tbody tr")].forEach((tr, i) => tr.cells[2].style.setProperty("--share", rows[i].count / total * 100 + "%"));
    return grid;
  }
  const controls = element("label", "Rank topics by "), rank = element("select"), output = element("div");
  for (const [key, label] of [["count", "Questions"], ["marks", "Marks"], ["papers", "Papers"]]) rank.add(new Option(label, key));
  rank.onchange = () => output.replaceChildren(distribution("Syllabus · topic",
    [...topics].sort((a, b) => b[rank.value] - a[rank.value]), true));
  rank.onchange();
  controls.append(rank);
  view.append(distribution("Question type", types, false),
    note(`${number(tagged)} of ${number(total)} questions have main topics (${share(tagged, total)}); ${number(approved)} have approved tags for all of them. ${number(unknown)} questions lack marks; ${number(inferred)} use the paper’s shared MCQ marks.`),
    controls, output,
    note("Share counts matching questions. Papers counts distinct papers with a match. The last columns compare topics within each type. A dash means there is no denominator."),
    note("Proposed tags are included. Each main topic counts once per question. Marks use printed part totals where possible; marks shared by inseparable topics are divided equally. Unknown marks are excluded, but untagged questions remain in the totals."));
  return view;
}

export async function showStatistics(scope, expected, { read, items, bank }) {
  const dialog = element("dialog", "", "question-statistics");
  dialog.setAttribute("aria-label", "Question statistics");
  const header = element("header", "", "panel-header"), body = element("div", "", "dialog-body");
  header.append(element("h2", "Question statistics"), button("Close", () => dialog.close()));
  const status = element("p", "Counting all matching questions…"), tabs = element("div", "", "actions"), panel = element("div", "", "statistics-panel");
  status.setAttribute("role", "status");
  body.append(note(scope), status, tabs, panel);
  dialog.append(header, body);
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
  let stats, selected = "Overview", loading = false;
  const helpers = { share, table }, input = {}, views = new Map();
  const research = researchView({ scope, stats: () => stats, load: () => loading ? undefined : load(true), limit: MOST_READ, table, dialog });
  function draw() {
    for (const tab of tabs.children) tab.setAttribute("aria-pressed", String(tab.textContent === selected));
    panel.replaceChildren();
    if (selected === "Research suite") return panel.append(research);
    if (!stats.demand && ["Styles & difficulty", "Blueprint"].includes(selected)) {
      const deeper = button("Read styles and difficulty", () => load(true));
      const many = stats.total > MOST_READ;
      deeper.disabled = loading || many;
      panel.append(note(many ? `Styles and difficulty are read from the questions themselves, for at most ${number(MOST_READ)} at a time. Choose a syllabus or narrow the results first.`
        : "Read the matching questions and report evidence for styles, difficulty and wrong answers."), deeper);
      if (selected !== "Blueprint") return;
    }
    if (!views.has(selected)) views.set(selected, selected === "Overview" ? overview(stats) :
      selected === "History & gaps" ? historyView(stats.history, helpers) :
      selected === "Blueprint" ? blueprintView(stats, { ...helpers, items, bank, input }) : demandView(stats.demand, helpers));
    panel.append(views.get(selected));
  }
  async function load(deep) {
    loading = true;
    if (deep) { status.textContent = "Reading questions and examiner reports…"; draw(); }
    const work = busy(body, { label: status.textContent });
    try {
      const result = await read(deep, progress => work.update(progress));
      if (!dialog.open) return;
      if (result.total !== expected || bank.closed) throw new Error("The results changed. Refresh the list and try again.");
      if (!result.total) { status.textContent = "No questions match."; return; }
      stats = result;
      views.clear();
      status.textContent = `${number(stats.total)} matching questions · ${number(stats.papers)} distinct papers · ${number(stats.marks)} known marks`;
      if (!tabs.childElementCount) for (const name of ["Overview", "Research suite", "History & gaps", "Styles & difficulty", "Blueprint"])
        tabs.append(button(name, () => { selected = name; draw(); }));
    } catch (error) {
      status.textContent = "Could not calculate statistics. " + error.message;
      if (error.name === "TooSlow" && !deep) status.append(" ", button("Try again", () => { status.textContent = "Counting all matching questions…"; void load(false); }));
    }
    finally {
      work.done();
      loading = false;
      if (stats && dialog.open) draw();
    }
  }
  await load(false);
}
