// Grade thresholds workspace: a syllabus's published boundaries over time,
// their averages, and boundaries for a teacher's own test built from them.
import { busy } from "./busy.js";
import { thresholdChart } from "./threshold-chart.js";
import { formatStart, gradesOf, inScope, suggest, summarise, thresholdGroups, thresholdPoints } from "./threshold-stats.js";
import { thresholdSources } from "./series-papers.js";
import { documentName, readDocument, remember, remembered, seriesName, subjectName, syllabusChooser } from "./series-workspace.js";
import { element, sessionLabel } from "./ui.js";

const list = (numbers) => numbers.length < 2 ? numbers.join("") : `${numbers.slice(0, -1).join(", ")} and ${numbers.at(-1)}`;
const groupName = ({ kind, name, papers, carried, max }) => name ? name : kind === "option" ? `Overall: Paper${papers.length > 1 ? "s" : ""} ${list(papers)}${carried ? " with a carried-forward result" : ""}, out of ${max}` : "";
const one = (value) => value == null ? "–" : value.toFixed(1);
const row = (cells, tag = "td") => {
  const tr = element("tr");
  tr.append(...cells.map((cell, index) => {
    if (cell instanceof Node) { const td = element(tag); td.append(cell); return td; }
    const node = element(index || tag === "th" ? tag : "th", String(cell));
    if (index === 0 || tag === "th") node.scope = tag === "th" ? "col" : "row";
    return node;
  }));
  return tr;
};
function table(label, head, body) {
  const node = element("table", "", "threshold-table");
  node.setAttribute("aria-label", label);
  const thead = element("thead"), tbody = element("tbody");
  thead.append(row(head, "th"));
  tbody.append(...body);
  node.append(thead, tbody);
  const wrap = element("div", "", "table-scroll");
  wrap.append(node);
  return wrap;
}

export function createThresholdView({ getBank, client, sourceControl }) {
  const $ = (id) => document.getElementById("thresholds-" + id);
  const chooser = syllabusChooser($("subject"), "thresholds", () => void open());
  let documents = [], points = [], groups = [], group, sequence = 0, shownFor;
  for (const id of ["group", "series", "years", "unit"]) $(id).onchange = () => { group = $("group").value; draw(); };
  $("deviations").oninput = () => { saveTest(); drawTest(); };
  $("copy").onclick = copyTest;
  new ResizeObserver(() => { if (!$("body").hidden) drawChart(); }).observe($("chart"));

  async function render() {
    const bank = getBank(), run = ++sequence;
    if (!bank?.seriesSubjects) return;
    const work = busy($("content"), { label: "Reading grade thresholds…", dim: true });
    try {
      chooser.load(await bank.seriesSubjects(progress => work.update({ label: "Finding syllabuses…", ...progress })));
      if (run === sequence) await open(run);
    } catch (error) { if (run === sequence) fail(error); }
    finally { work.done(); }
  }

  function fail(error) {
    $("empty").hidden = false;
    $("body").hidden = true;
    $("empty").textContent = `Could not read the grade thresholds. ${error.message}`;
  }

  async function open(run = ++sequence) {
    const bank = getBank(), subject = chooser.current;
    $("empty").hidden = Boolean(subject);
    $("empty").textContent = $("empty").dataset.none;
    if (!subject) { $("body").hidden = true; $("count").textContent = ""; return; }
    const work = busy($("content"), { label: `Reading ${subjectName(subject)}…`, dim: true });
    try {
      const found = await bank.seriesDocuments(subject);
      if (run !== sequence) return;
      documents = found.map(document => ({ ...document, board: subject.board }));
      const sheets = thresholdSources(documents), word = subject.board === "IB" ? "report" : "sheet";
      const unread = [];
      let done = 0;
      for (const sheet of sheets) {
        if (sheet.thresholds) work.update({ label: `Reading ${subjectName(subject)}…` });
        else work.update({ label: `Reading ${word} ${done + 1} of ${sheets.length}…`, value: done, max: sheets.length });
        try { sheet.thresholds = await readDocument(client, bank, sheet, "thresholds"); }
        catch { if (!sheet.thresholds) unread.push(sheet); }
        done++;
        if (run !== sequence) return;
      }
      points = thresholdPoints(sheets);
      groups = thresholdGroups(points);
      const key = subject.board + " " + subject.code;
      if (shownFor !== key || !groups.some(each => each.key === group)) group = groups[0]?.key;
      shownFor = key;
      const years = sheets.map(sheet => sheet.year);
      $("count").textContent = `${sheets.length} ${word}${sheets.length === 1 ? "" : "s"}, ${[...new Set([Math.min(...years), Math.max(...years)])].join("–")}`;
      const partial = sheets.filter(sheet => sheet.thresholds?.issues?.length);
      $("unread").hidden = !unread.length && !partial.length;
      $("unread").textContent = [unread.length && `Not read: ${unread.map(sheet => sheet.name).join(", ")}.`,
        partial.length && `Some rows were left out because they could not be read safely: ${partial.map(subject.board === "IB" ? documentName : sheet => sheet.name).join(", ")}.`].filter(Boolean).join(" ");
      $("body").hidden = !points.length;
      $("empty").hidden = Boolean(points.length);
      if (!points.length) { $("empty").textContent = `No thresholds could be read from this syllabus's ${word}s.`; return; }
      fillGroups();
      fillSeries(subject.board);
      drawInputs();
      draw();
    } catch (error) { if (run === sequence) fail(error); }
    finally { work.done(); }
  }

  function fillGroups() {
    const papers = groups.filter(each => each.kind !== "option"), overall = groups.filter(each => each.kind === "option");
    const part = (label, items) => {
      const node = element("optgroup");
      node.label = label;
      node.append(...items.map(each => new Option(`${groupName(each)} (${each.series.size} series)`, each.key)));
      return node;
    };
    $("group").replaceChildren(...[papers.length && part("Papers", papers), overall.length && part("Overall grade", overall)].filter(Boolean));
    $("group").value = group;
  }

  // The series this syllabus's thresholds are from, in the order of the year.
  function fillSeries(board) {
    const value = $("series").value, found = new Map(points.map(point => [point.series, point.time % 1]));
    $("series").replaceChildren(new Option("All series", ""), ...[...found].sort((a, b) => a[1] - b[1]).map(([series]) => new Option(sessionLabel(board, series), series)));
    $("series").value = found.has(value) ? value : "";
  }

  const scope = () => ({ years: $("years").value, series: $("series").value });
  const inGroup = (key) => points.filter(point => point.group === key);
  const selected = () => inScope(inGroup(group), scope());

  function draw() {
    const all = inGroup(group), shown = selected(), percent = $("unit").value === "percent";
    const max = all[0].max, start = formatStart(all), mixed = shown.some(point => point.max !== max);
    const first = all.filter(point => point.time === start)[0];
    $("format").textContent = `${groupName(groups.find(each => each.key === group))}${all[0].kind === "option" ? "" : ` is out of ${max}`}`
      + (start > all.at(-1).time ? ` since ${seriesName({ ...first, board: first.document.board })}; before that it was out of ${all.find(point => point.time < start).max}.` : ".")
      + (mixed ? ` Earlier marks are scaled to ${percent ? "percentages" : `a total of ${max}`} in the chart and averages.` : "");
    $("results").hidden = !shown.length;
    $("none").hidden = Boolean(shown.length);
    if (shown.length) {
      drawChart();
      drawAverages(shown, max, percent);
      drawHistory(shown, percent);
    }
    else $("history").replaceChildren();
    drawTest();
  }

  function drawChart() {
    const shown = points.length ? selected() : [];
    if (!shown.length || !$("chart").clientWidth) return;
    const percent = $("unit").value === "percent";
    thresholdChart($("chart"), { points: shown, grades: gradesOf(shown), scale: percent ? 1 : inGroup(group)[0].max / 100, unit: percent ? "%" : "",
      label: `Grade thresholds for ${groupName(groups.find(each => each.key === group))}` });
  }

  function drawAverages(shown, max, percent) {
    const value = (number) => number == null ? "–" : percent ? one(number) + "%" : one(number * max / 100).replace(/\.0$/, "");
    const series = new Set(shown.map(point => point.time)).size;
    $("averages-note").textContent = `From ${shown.length} row${shown.length === 1 ? "" : "s"} in ${series} series. Spread is the standard deviation${percent ? ", in percentage points" : ""}. ${percent ? "" : `Marks are out of ${max}.`}`;
    $("averages").replaceChildren(table("Average thresholds", ["Grade", "Average", "Spread", "Lowest", "Highest", "Latest series"], gradesOf(shown).map(grade => {
      const s = summarise(shown, grade);
      return row([grade, value(s.mean), s.sd == null ? "–" : percent ? one(s.sd) : one(s.sd * max / 100), value(s.low), value(s.high), value(s.latest)]);
    })));
  }

  function original(source, name) {
    const item = element("span", name, "threshold-original");
    item.append(sourceControl(source));
    return item;
  }

  function drawHistory(shown, percent) {
    const grades = gradesOf(shown), seen = new Set();
    const option = shown[0].kind === "option", ib = shown[0].document.board === "IB";
    const rows = shown.slice(0, 600).map(point => {
      const originals = element("div", "", "threshold-originals");
      if (ib) {
        if (!seen.has(point.document)) originals.append(original(point.document, "Report"));
        seen.add(point.document);
      } else if (!seen.has(point.time)) {
        seen.add(point.time);
        for (const [kind, name] of [["grade_threshold", "Sheet"], ["examiner_report", "Report"]])
          for (const source of documents.filter(each => each.kind === kind && each.year === point.year && each.series === point.series)) originals.append(original(source, name));
      }
      const cells = row([ib ? documentName({ ...point.document, language: "" }) : seriesName({ ...point, board: point.document.board }), option && point.components ? `${point.label} (${point.components.join(", ")})` : point.label, point.max,
        ...grades.map(grade => point.marks[grade] == null ? "–" : percent ? one(point.marks[grade] / point.max * 100) + "%" : point.marks[grade]), originals]);
      return cells;
    });
    $("history").replaceChildren(table("Published thresholds", ["Series", option ? "Option" : "Paper", "Out of", ...grades, "Originals"], rows));
  }

  // Boundaries for a test: the marks it takes from each paper.
  const testKey = () => "peep:threshold-test:" + shownFor;
  const inputs = () => [...$("test-papers").querySelectorAll("input")];
  function saveTest() {
    remember(testKey(), { deviations: $("deviations").value, marks: Object.fromEntries(inputs().filter(input => input.value).map(input => [input.dataset.group, input.value])) });
  }
  function drawInputs() {
    const saved = remembered(testKey(), {});
    $("deviations").value = saved.deviations ?? "1.5";
    // Papers of the current syllabus: those set in the last two years of sheets.
    const newest = Math.max(...points.map(point => point.year));
    $("test-papers").replaceChildren(...groups.filter(each => each.kind !== "option" && each.latest >= newest - 1).map(each => {
      const label = element("label", groupName(each)), input = element("input");
      Object.assign(input, { type: "number", min: 0, max: 999, step: 1, placeholder: "0", value: saved.marks?.[each.key] ?? "" });
      input.dataset.group = each.key;
      input.oninput = () => { saveTest(); drawTest(); };
      label.append(input);
      return label;
    }));
  }

  function testRows() {
    const deviations = Number($("deviations").value) || 0;
    const parts = inputs().map(input => ({ key: input.dataset.group, total: Math.floor(Number(input.value)) || 0 })).filter(part => part.total > 0)
      .map(part => ({ ...part, name: groupName(groups.find(each => each.key === part.key)), points: inScope(inGroup(part.key), scope()) }));
    const total = parts.reduce((sum, part) => sum + part.total, 0);
    const grades = gradesOf(parts.flatMap(part => part.points));
    return { parts, total, rows: grades.map(grade => {
      const cells = parts.map(part => suggest(part.points, grade, part.total, deviations));
      // A total needs every paper to set the grade.
      const whole = cells.every(Boolean) ? cells.reduce((sum, cell) => sum + cell.mark, 0) : null;
      return { grade, cells, mark: whole, percent: whole == null ? null : whole / total * 100 };
    }) };
  }

  function drawTest() {
    const { parts, total, rows } = testRows();
    $("test-empty").hidden = Boolean(parts.length);
    $("test-result").hidden = $("copy").hidden = !parts.length;
    if (!parts.length) return;
    const lacking = parts.filter(part => !part.points.length).map(part => part.name);
    const few = parts.filter(part => part.points.length && part.points.length < 5).map(part => part.name);
    $("test-note").textContent = [lacking.length && `${lacking.join(", ")}: no thresholds in the chosen years and series.`,
      few.length && `${few.join(", ")}: fewer than five past thresholds, so treat these as rough.`].filter(Boolean).join(" ");
    $("test-result").replaceChildren(table("Suggested boundaries", ["Grade", ...parts.length > 1 ? parts.map(part => `${part.name} (out of ${part.total})`) : [], `Your test (out of ${total})`, "Percent", "Past thresholds at or below"],
      rows.map(({ grade, cells, mark, percent }) => row([grade, ...parts.length > 1 ? cells.map(cell => cell?.mark ?? "–") : [], mark ?? "–", percent == null ? "–" : one(percent) + "%",
        cells.every(Boolean) ? `${cells.reduce((sum, cell) => sum + cell.met, 0)} of ${cells.reduce((sum, cell) => sum + cell.count, 0)}` : "–"]))));
  }

  async function copyTest() {
    const { parts, total, rows } = testRows();
    const text = [["Grade", ...parts.map(part => `${part.name} (/${part.total})`), `Total (/${total})`, "%"],
      ...rows.map(({ grade, cells, mark, percent }) => [grade, ...cells.map(cell => cell?.mark ?? ""), mark ?? "", percent == null ? "" : one(percent)])].map(cells => cells.join("\t")).join("\n");
    try { await navigator.clipboard.writeText(text); $("copy").textContent = "Copied"; }
    catch { $("copy").textContent = "Could not copy"; }
    setTimeout(() => { $("copy").textContent = "Copy table"; }, 2000);
  }

  return { render };
}
