import { busy } from "./busy.js";
import { button, element } from "./ui.js";

const percent = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 1 });
export const share = (count, total) => !total ? "—" : count && count / total < .0005 ? "<0.1%" : percent.format(count / total);

function distribution(title, rows, total, papers, byType) {
  const wrap = element("div", "", "distribution"), table = element("table");
  const header = table.createTHead().insertRow();
  for (const name of [title, "Questions", "Share", "Papers", ...(byType ? ["Within MCQ", "Within written"] : [])])
    header.append(element("th", name));
  const body = table.createTBody();
  const count = (n, base) => base ? `${n.toLocaleString()} (${share(n, base)})` : "—";
  for (const row of rows) {
    const line = body.insertRow();
    const name = element("th", row.name);
    name.scope = "row";
    line.append(name);
    line.insertCell().textContent = row.count.toLocaleString();
    const cell = line.insertCell();
    cell.textContent = share(row.count, total);
    cell.style.setProperty("--share", row.count / total * 100 + "%");
    line.insertCell().textContent = count(row.papers, papers);
    if (byType) {
      line.insertCell().textContent = count(row.choices, byType.choices);
      line.insertCell().textContent = count(row.count - row.choices, total - byType.choices);
    }
  }
  wrap.append(table);
  return wrap;
}

export async function showStatistics(scope, expected, read) {
  const dialog = element("dialog", "", "question-statistics");
  dialog.setAttribute("aria-label", "Question statistics");
  const header = element("header", "", "panel-header"), body = element("div", "", "dialog-body");
  header.append(element("h2", "Question statistics"), button("Close", () => dialog.close()));
  const status = element("p", "Counting all matching questions…");
  status.setAttribute("role", "status");
  body.append(element("p", scope, "muted"), status);
  dialog.append(header, body);
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
  const work = busy(body, { label: status.textContent });
  try {
    const { total, papers, types, topics } = await read(progress => work.update(progress));
    if (!dialog.open) return;
    if (total !== expected) throw new Error("The results changed. Refresh the list and try again.");
    if (!total) { status.textContent = "No questions match."; return; }
    status.textContent = `${total.toLocaleString()} matching question${total === 1 ? "" : "s"} · ${papers.toLocaleString()} distinct paper${papers === 1 ? "" : "s"}`;
    const choices = types.find(row => row.name === "Multiple choice")?.count ?? 0;
    body.append(distribution("Question type", types, total, papers),
      element("p", "Share is the percentage of all matching questions. Papers counts each known paper with at least one matching question in the row, once.", "muted"),
      element("h3", "Topics by frequency"),
      element("p", "The last two columns compare each topic within each question type. A dash means there are no questions of that type.", "muted"),
      distribution("Syllabus · topic", topics, total, papers, { choices }),
      element("p", "Includes proposed and approved tags. Each question counts once per main topic, so shares can exceed 100% in total. Untagged includes questions without a recognised topic; they stay in the denominator.", "muted"));
  } catch (error) { status.textContent = "Could not calculate statistics. " + error.message; }
  finally { work.done(); }
}
