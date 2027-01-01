import { element } from "./ui.js";

const number = n => n.toLocaleString();
const note = text => element("p", text, "muted");

export function demandView(demand, { share, table }) {
  const { total, styles, difficulty, sources, topics, choices } = demand;
  const view = element("section");
  const summary = (name, rows) => table([name, "Questions", "Share"], rows.map(row =>
    [row.name, number(row.count), share(row.count, total)]));
  view.append(element("h3", "Question styles"), summary("Style", styles),
    note("English instructions and recorded figures or graphs give clues to style, not proof of the skill tested. Styles can overlap. Shares are of all matching questions."),
    element("h3", "Difficulty by topic"), summary("Difficulty", difficulty),
    note(`Teacher ratings: ${number(sources.teacher ?? 0)} · Examiner ratings: ${number(sources.reported)} · Estimates: ${number(sources.estimated)} · Mixed or partial evidence: ${number(sources.mixed)} · Unrated: ${number(sources.unrated)}. Estimates use wording, marks and paper tier. Mixed difficulty means parts have different levels, including unknowns.`));

  const control = element("label", "Heatmap: "), select = element("select"), heatmap = element("div");
  select.add(new Option("All matching questions", "levels"));
  select.add(new Option("Examiner ratings only", "reported"));
  control.append(select);
  function draw() {
    const ranked = topics.map(topic => {
      const levels = topic[select.value], count = Object.values(levels).reduce((a, b) => a + b, 0);
      return { ...topic, levels, base: count, fraction: count ? levels.Hard / count : -1 };
    }).sort((a, b) => b.fraction - a.fraction || b.base - a.base || a.name.localeCompare(b.name, undefined, { numeric: true }));
    const columns = difficulty.map(row => row.name);
    const chart = table(["Topic", "Included / total", ...columns], ranked.map(({ name, levels, base, count }) =>
      [name, number(base) + " / " + number(count), ...columns.map(level => base ? number(levels[level]) + " · " + share(levels[level], base) : "—")]));
    const rows = chart.querySelector("tbody").rows;
    ranked.forEach(({ levels, base }, index) => {
      if (!base) return;
      columns.forEach((level, col) => {
        rows[index].cells[col + 2].style.background = `color-mix(in srgb, var(--orange) ${55 * levels[level] / base}%, var(--paper))`;
      });
    });
    heatmap.replaceChildren(chart);
  }
  select.onchange = draw;
  draw();
  view.append(control, note("Highest hard share first. Shading shows the percentage within each row. A question counts once per main topic. Examiner ratings only excludes questions with any estimated or unrated parts."), heatmap,
    element("h3", "Multiple-choice distractors"));
  if (!choices.total) {
    view.append(note("No multiple-choice questions in this selection."));
    return view;
  }
  view.append(note(`Of ${number(choices.total)} multiple-choice questions, ${number(choices.reported)} have reported option percentages, ${number(choices.matched)} also have a single linked answer key, and ${number(choices.wrong)} have an exact percentage for an incorrect option. Keys can include proposed links; check against the original.`));
  if (choices.excluded) view.append(note(`${number(choices.excluded)} approximate, bounded or unrecognised option figures excluded. Missing figures never count as zero.`));
  if (!choices.top.length) {
    view.append(note("Not enough evidence to rank incorrect options."));
    return view;
  }
  const letters = Object.entries(choices.letters).sort(([, a], [, b]) => b.sum / b.count - a.sum / a.count);
  view.append(table(["Incorrect option", "Reported figures", "Mean selected"], letters.map(([letter, { count, sum }]) =>
    [letter, number(count), share(sum, count * 100)])),
    note("Each published figure has equal weight, not each candidate. Reports may mention only unusual choices, so these averages do not describe all students."),
    element("h4", "Highest reported shares for individual wrong answers"),
    table(["Examiner report", "Paper", "Question", "Key", "Wrong option", "Selected"], choices.top.map(row =>
      [row.file ?? "Report " + row.document, row.paper ?? "—", row.label ?? "ID " + row.id, row.key, row.option, share(row.percent, 100)])),
    note("Up to 20 exact figures, one per reported question and option in each report."));
  return view;
}
