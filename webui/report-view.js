// Examiner reports workspace: what examiners said about one paper, series by
// series. Reports are read from their originals when opened; nothing is saved.
import { busy } from "./busy.js";
import { readDocument, seriesName, syllabusChooser } from "./series-workspace.js";
import { seriesTime } from "./threshold-stats.js";
import { element } from "./ui.js";

const openFirst = 1;

export function createReportView({ getBank, client, sourceControl }) {
  const $ = (id) => document.getElementById("reports-" + id);
  const chooser = syllabusChooser($("subject"), "reports", () => void open());
  let reports = [], papers = new Set(), sequence = 0, shownFor;
  $("paper").onchange = $("part").onchange = () => redraw();
  $("find-form").onsubmit = (event) => { event.preventDefault(); void find(); };
  $("find").oninput = () => { if (!$("find").value) redraw(); };

  async function render() {
    const bank = getBank(), run = ++sequence;
    if (!bank?.seriesSubjects) return;
    const work = busy($("content"), { label: "Reading examiner reports…", dim: true });
    try {
      chooser.load(await bank.seriesSubjects());
      if (run === sequence) await open(run);
    } catch (error) { if (run === sequence) fail(error); }
    finally { work.done(); }
  }

  function fail(error) {
    $("empty").hidden = false;
    $("body").hidden = true;
    $("empty").textContent = `Could not read the examiner reports. ${error.message}`;
  }

  async function open(run = ++sequence) {
    const subject = chooser.current;
    $("empty").hidden = Boolean(subject);
    $("empty").textContent = $("empty").dataset.none;
    $("body").hidden = !subject;
    if (!subject) { $("count").textContent = ""; return; }
    const key = subject.board + " " + subject.code;
    let found;
    try { found = await getBank().seriesDocuments(subject); }
    catch (error) { if (run === sequence) fail(error); return; }
    if (run !== sequence) return;
    // A library save re-renders this view: leave an unchanged list as it is being read.
    const next = found.filter(document => document.kind === "examiner_report").sort((a, b) => seriesTime(b.year, b.series) - seriesTime(a.year, a.series));
    if (shownFor === key && next.length === reports.length && next.every((each, index) => each.sha256 === reports[index].document.sha256)) return;
    const opened = shownFor === key ? new Set(reports.filter(report => report.node.open).map(report => report.document.sha256)) : null;
    if (!opened) { $("find").value = ""; papers = new Set(); }
    shownFor = key;
    // The papers of the saved thresholds, until the reports themselves are read.
    for (const { thresholds } of found) for (const table of thresholds?.tables ?? []) if (table.kind === "component") for (const { label } of table.rows) papers.add(label[0]);
    fillPapers();
    reports = next.map(document => {
      const node = element("details", "", "report-series"), body = element("div", "", "report-body"), summary = element("summary", seriesName({ ...document, board: subject.board }));
      const report = { document, node, body };
      node.append(summary, body);
      node.ontoggle = () => { if (node.open) void load(report); };
      return report;
    });
    $("list").replaceChildren(...reports.map(report => report.node));
    $("count").textContent = `${reports.length} report${reports.length === 1 ? "" : "s"}, ${reports.at(-1).document.year}–${reports[0].document.year}`;
    reports.forEach((report, index) => { report.node.open = opened ? opened.has(report.document.sha256) : index < openFirst; });
  }

  function fillPapers() {
    const value = $("paper").value;
    $("paper").replaceChildren(new Option("All papers", ""), ...[...papers].sort().map(paper => new Option("Paper " + paper, paper)));
    $("paper").value = papers.has(value) ? value : "";
  }

  async function load(report) {
    if (report.reading) return draw(report);
    const work = busy(report.body, { label: `Reading ${report.document.name}…`, skeleton: { into: report.body, kind: "text" } });
    try {
      report.reading = await readDocument(client, getBank(), report.document);
      const before = papers.size;
      for (const { label } of report.reading.papers) papers.add(label[0]);
      if (papers.size !== before) fillPapers();
    } catch (error) { report.body.replaceChildren(element("p", `Could not read this report. ${error.message}`, "muted"), sourceControl(report.document)); return; }
    finally { work.done(); }
    draw(report);
  }

  const words = () => $("find").value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const redraw = () => reports.forEach(report => { if (report.reading) draw(report); report.node.hidden = false; });

  // Returns the number of paragraphs shown.
  function draw(report, wanted = []) {
    const paper = $("paper").value, part = $("part").value;
    const original = element("p", "Formulas are read as plain text and may be out of order. Original report:", "report-original muted");
    original.append(sourceControl(report.document));
    let shown = 0;
    const blocks = report.reading.papers.filter(each => !paper || each.label[0] === paper).flatMap(each => {
      const nodes = each.sections.filter(section => !part || (part === "summary" ? ["key", "general"].includes(section.kind) : section.kind === "question" || section.kind === "comments"))
        .flatMap(section => {
          const matching = section.paragraphs.filter(text => { const lower = text.toLowerCase(); return wanted.every(word => lower.includes(word)); });
          if (!matching.length) return [];
          shown += matching.length;
          return [...section.title ? [element("h4", section.title)] : [], ...matching.map(text => element("p", text))];
        });
      if (!nodes.length) return [];
      const block = element("section", "", "report-paper");
      block.append(element("h3", [`Paper ${each.label}`, each.title.replace(/^Paper \d+\s*/, "")].filter(Boolean).join(" · ")), ...nodes);
      return [block];
    });
    report.body.replaceChildren(original, ...(blocks.length ? blocks : [element("p", wanted.length ? "No paragraph has these words." : "This report has no comments for that choice.", "muted")]));
    return shown;
  }

  // Search every report of the syllabus; those not read yet are read first.
  async function find() {
    const wanted = words(), run = ++sequence;
    if (!wanted.length) return redraw();
    const work = busy($("content"), { label: "Searching reports…", announce: false });
    let paragraphs = 0, matched = 0;
    try {
      for (const [index, report] of reports.entries()) {
        work.update({ label: `Searching ${index + 1} of ${reports.length} reports…`, value: index, max: reports.length });
        $("found").textContent = `Searching ${index + 1} of ${reports.length} reports…`;
        if (!report.reading) await load(report);
        if (run !== sequence) return;
        const count = report.reading ? draw(report, wanted) : 0;
        report.node.hidden = !count;
        report.node.open = Boolean(count);
        paragraphs += count;
        matched += Boolean(count);
      }
      $("found").textContent = paragraphs ? `${paragraphs} paragraph${paragraphs === 1 ? "" : "s"} in ${matched} report${matched === 1 ? "" : "s"}.` : "No report has a paragraph with these words.";
    } finally { work.done(); }
  }

  return { render };
}
