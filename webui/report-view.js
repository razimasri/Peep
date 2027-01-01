// Examiner reports workspace: what examiners said about one paper, series by
// series. Reports are read from their originals when opened; only the difficulty
// tags (report-tagging.js) are saved.
import { busy } from "./busy.js";
import { createReportTagging } from "./report-tagging.js";
import { createReportTrends, reportSource, sectionName, sourceName } from "./report-trends.js";
import { oneLanguage, placesOf } from "./series-papers.js";
import { documentName, readDocument, seriesName, syllabusChooser } from "./series-workspace.js";
import { seriesTime } from "./threshold-stats.js";
import { element, languageName } from "./ui.js";

const openFirst = 1;

export function createReportView({ getBank, client, sourceControl, ratingsChanged }) {
  const $ = (id) => document.getElementById("reports-" + id);
  const chooser = syllabusChooser($("subject"), "reports", () => void open());
  let reports = [], papers = new Map(), sequence = 0, shownFor;
  // One report may cover several papers ("1+4"), or a paper of both levels.
  const onPaper = (report) => report.reading.papers.filter(paper => !$("paper").value || placesOf(paper, report.document).some(({ key }) => key === $("paper").value));
  const chosen = (report) => onPaper(report)
    .flatMap(({ label, sections }) => sections.filter(inPart).map(section => ({ label, section })));
  const trends = createReportTrends($("trends"), {
    scope: (years) => ({
      key: [shownFor, $("language").value, $("paper").value, $("part").value, years].join("|"), narrowed: Boolean($("paper").value),
      reports: reports.filter(({ document }) => document.year > reports[0].document.year - years),
    }),
    read, sections: chosen, show,
  });
  const tagging = createReportTagging($("tagging"), { getBank, read, ratingsChanged,
    scope: (years) => reports.filter(({ document }) => document.year > reports[0].document.year - years),
    papers: onPaper });
  $("language").onchange = () => void open();
  $("paper").onchange = $("part").onchange = () => { $("found").textContent = ""; redraw(); trends.refresh(); void tagging.refresh(); };
  $("expand").onclick = () => {
    const sections = [...$("list").querySelectorAll(".report-series[open] details")], open = sections.some(node => !node.open);
    for (const node of sections) node.open = open;
    $("expand").textContent = open ? "Close all sections" : "Open all sections";
  };
  $("find-form").onsubmit = (event) => { event.preventDefault(); void find(); };
  $("find").oninput = () => { if (!$("find").value) redraw(); };

  async function render() {
    const bank = getBank(), run = ++sequence;
    if (!bank?.seriesSubjects) return;
    const work = busy($("content"), { label: "Reading examiner reports…", dim: true });
    try {
      chooser.load(await bank.seriesSubjects(progress => work.update({ label: "Finding syllabuses…", ...progress })));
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
    if (!found.some(document => document.kind === "examiner_report")) { $("empty").hidden = false; $("body").hidden = true; $("count").textContent = ""; shownFor = undefined; return; }
    // A library save re-renders this view: leave an unchanged list as it is being read.
    const own = found.filter(document => document.kind === "examiner_report");
    fillLanguages(own, shownFor === key ? $("language").value : "");
    const next = oneLanguage(own, $("language").value).sort((a, b) => seriesTime(b.year, b.series) - seriesTime(a.year, a.series) || documentName(a).localeCompare(documentName(b)));
    if (shownFor === key && next.length === reports.length && next.every((each, index) => each.sha256 === reports[index].document.sha256)) return;
    const opened = shownFor === key ? new Set(reports.filter(report => report.node.open).map(report => report.document.sha256)) : null;
    if (!opened) { $("find").value = ""; papers = new Map(); $("language").value = ""; }
    shownFor = key;
    // The papers of the saved thresholds, until the reports themselves are read.
    for (const document of found) for (const table of document.thresholds?.tables ?? []) if (table.kind === "component") for (const row of table.rows) addPapers(row, document);
    fillPapers();
    reports = next.map(document => {
      const node = element("details", "", "report-series"), body = element("div", "", "report-body"), summary = element("summary", documentName(document));
      const report = { document, node, body };
      node.append(summary, body);
      node.ontoggle = () => { if (node.open && !report.drawn) void load(report); };
      return report;
    });
    $("list").replaceChildren(...reports.map(report => report.node));
    $("count").textContent = `${reports.length} report${reports.length === 1 ? "" : "s"}, ${[...new Set([reports.at(-1).document.year, reports[0].document.year])].join("–")}`;
    reports.forEach((report, index) => { report.node.open = opened ? opened.has(report.document.sha256) : index < openFirst; });
    trends.refresh();
    void tagging.refresh();
  }

  const addPapers = (row, document) => { for (const { key, name } of placesOf(row, document)) papers.set(key, name); };
  // Shown where a syllabus has reports in more than one language.
  function fillLanguages(documents, value) {
    const languages = [...new Set(documents.map(document => document.language ?? ""))].sort();
    $("language").replaceChildren(...[...new Set(["", ...languages])].map(language => new Option(languageName(language), language)));
    $("language").value = languages.includes(value) ? value : "";
    $("language").parentElement.hidden = languages.length < 2;
  }

  function fillPapers() {
    const value = $("paper").value;
    $("paper").replaceChildren(new Option("All papers", ""), ...[...papers].sort(([a], [b]) => a.startsWith("-") - b.startsWith("-") || a.localeCompare(b)).map(([key, name]) => new Option(name, key)));
    $("paper").value = papers.has(value) ? value : "";
  }

  async function read(report) {
    if (report.reading) return;
    report.reading = await readDocument(client, getBank(), report.document, "comments");
    const before = papers.size;
    for (const paper of report.reading.papers) addPapers(paper, report.document);
    if (papers.size !== before) fillPapers();
  }

  async function load(report) {
    if (report.reading) return draw(report);
    const work = busy(report.body, { label: `Reading ${report.document.name}…`, skeleton: { into: report.body, kind: "text" } });
    try { await read(report); }
    catch (error) { report.body.replaceChildren(element("p", `Could not read this report. ${error.message}`, "muted"), sourceControl(report.document)); return; }
    finally { work.done(); }
    draw(report);
  }

  const words = () => $("find").value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  // Closed reports are drawn again when they are opened.
  const redraw = () => reports.forEach(report => {
    report.node.hidden = false;
    report.drawn = false;
    if (report.reading && report.node.open) draw(report);
  });
  const inPart = ({ kind }) => { const part = $("part").value; return !part || (part === "summary") === ["key", "general"].includes(kind); };

  // Text with the searched words marked.
  function marked(text, wanted) {
    if (!wanted.length) return [text];
    const lower = text.toLowerCase(), nodes = [];
    let from = 0;
    for (;;) {
      const next = wanted.map(word => ({ word, at: lower.indexOf(word, from) })).filter(({ at }) => at >= 0).sort((a, b) => a.at - b.at || b.word.length - a.word.length)[0];
      if (!next) return [...nodes, text.slice(from)];
      nodes.push(text.slice(from, next.at), element("mark", text.slice(next.at, next.at + next.word.length)));
      from = next.at + next.word.length;
    }
  }

  // Printed bullets become a list, and a part label such as (a) stands out.
  function prose(paragraphs, wanted) {
    const nodes = [];
    for (const text of paragraphs) {
      const bullet = text.match(/^[•●▪◦]\s*/), part = text.match(/^\((?:[a-z]|[ivx]+)\)(?=\s)/);
      const node = element(bullet ? "li" : "p", "", part ? "report-part" : "");
      if (part) node.append(element("strong", part[0]));
      node.append(...marked(text.slice((bullet ?? part)?.[0].length ?? 0).trimStart(), wanted));
      if (!bullet) { nodes.push(node); continue; }
      if (nodes.at(-1)?.localName !== "ul") nodes.push(element("ul"));
      nodes.at(-1).append(node);
    }
    return nodes;
  }

  function collapsible(className, title, open, ...content) {
    const node = element("details", "", className), body = element("div");
    body.append(...content);
    node.append(element("summary", title), body);
    node.open = open;
    return node;
  }

  // Returns the number of paragraphs shown. One paper opens by itself; with
  // several, their headings come first.
  function draw(report, wanted = []) {
    const original = element("p", "Formulas are read as plain text and may be out of order. Original report:", "report-original muted");
    original.append(sourceControl(report.document));
    let shown = 0;
    report.places = new Map();
    const sections = Map.groupBy(chosen(report), ({ label }) => label);
    const blocks = report.reading.papers.flatMap(paper => {
      const nodes = (sections.get(paper.label) ?? []).flatMap(({ section }) => {
        const matching = section.paragraphs.filter(text => { const lower = text.toLowerCase(); return wanted.every(word => lower.includes(word)); });
        if (!matching.length) return section.kind === "comments" && !wanted.length ? [element("h3", section.title)] : [];
        shown += matching.length;
        const node = collapsible("report-section", section.title || "Comments", Boolean(wanted.length) || section.kind !== "question", ...prose(matching, wanted));
        node.firstChild.append(element("span", matching[0].slice(0, 160), "muted"));
        const place = sourceName(report.document, paper.label, sectionName(section));
        if (!report.places.has(place)) report.places.set(place, node);
        return [node];
      });
      if (!nodes.some(node => node.localName === "details")) return [];
      const block = collapsible("report-paper", (paper.name ? [paper.name, paper.detail] : [`Paper ${paper.label.replaceAll("+", " and ")}`, paper.title.replace(/^Paper \d+\s*/, "").replace(/^\((.*)\)$/, "$1")]).filter(Boolean).join(" · "), Boolean(wanted.length || $("paper").value), ...nodes);
      block.firstChild.append(element("span", seriesName(report.document), "muted"));
      report.places.set(sourceName(report.document, paper.label), block);
      return [block];
    });
    report.body.replaceChildren(original, ...(blocks.length ? blocks : [element("p", wanted.length ? "No paragraph has these words." : "This report has no comments for that choice.", "muted")]));
    report.drawn = true;
    $("expand").textContent = "Open all sections";
    return shown;
  }

  // Opens the passage a trend cites.
  async function show(paper, section) {
    const report = reports.find(({ document }) => paper.startsWith(reportSource(document)));
    if (!report) return;
    if ($("find").value) { $("find").value = $("found").textContent = ""; redraw(); }
    if (!report.drawn) await load(report);
    report.node.open = true;
    const block = report.places?.get(paper), target = report.places?.get(`${paper} ${section}`) ?? block;
    if (!target) return;
    block.open = target.open = true;
    target.scrollIntoView({ block: "start" });
    target.firstChild.focus({ preventScroll: true });
  }

  // Search every report of the syllabus; those not read yet are read first.
  async function find() {
    const wanted = words(), run = ++sequence;
    if (!wanted.length) { $("found").textContent = ""; return redraw(); }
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
