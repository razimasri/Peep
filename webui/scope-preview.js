import { isPointScope } from "./question-points.js";
import { originalSnapshot } from "./bank-files.js";
import { element, paperLabel, syllabusLabel, documentTypes } from "./ui.js";
import { placementsOf } from "./paper-versions.js";
import { paperScope } from "./question-hierarchy.js";
import { isIbLicencePage } from "./whiskers/ib-identification.js";

async function showCover(container, bank, source, signal) {
  const status = element("p", "Loading cover…", "muted");
  container.append(status);
  let task;
  const stop = () => task?.destroy();
  try {
    const file = await originalSnapshot(bank, source);
    const pdfjs = await import("./vendor/pdfjs-6.5.438/pdf.min.mjs");
    if (signal.aborted) return;
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdfjs-6.5.438/pdf.worker.min.mjs", import.meta.url).href;
    const data = new Uint8Array(await file.arrayBuffer());
    if (signal.aborted) return;
    task = pdfjs.getDocument({ data });
    task.onPassword = stop;
    signal.addEventListener("abort", stop, { once: true });
    const pdf = await task.promise;
    let page = await pdf.getPage(1);
    if (pdf.numPages > 1 && source.kind === "question_paper") {
      const text = await page.getTextContent();
      if (isIbLicencePage(text.items.map(item => item.str).join(" "))) page = await pdf.getPage(2);
    }
    const canvas = element("canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "Cover of " + source.name);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(1400 / base.width, 2000 / base.height) });
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport }).promise;
    if (!signal.aborted) status.replaceWith(canvas);
  } catch {
    if (!signal.aborted) status.textContent = "Cover unavailable. Open the original to check the document.";
  } finally {
    signal.removeEventListener("abort", stop);
    if (!signal.aborted) await task?.destroy();
  }
}

export function renderScopePreview(target, bank, path, ordinals, questions, sourceControl, signal) {
  const fields = Object.fromEntries(path.map(field => [field.dimension, field.value]));
  const papers = new Map();
  for (const index of ordinals) {
    const question = questions[index];
    if (question.paper != null) papers.set(question.paper, question);
  }
  const entries = [...papers.values()].map(question => placementsOf(question).find(entry =>
    paperScope(entry, "syllabus").every(({ dimension, value }) => !(dimension in fields) || fields[dimension] === value)
  )).filter(Boolean);
  const syllabus = path.at(-1)?.dimension === "syllabus";
  const paper = !syllabus && fields.component != null && papers.size === 1 ? [...papers.values()][0] : null;
  const count = (n, noun) => n.toLocaleString() + " " + noun + (n === 1 ? "" : "s");
  const title = paper ? paperLabel(entries[0]?.paper, entries[0]?.title) || paper.name : path.at(-1)?.label || bank.name;
  const summary = [count(ordinals.length, "question"), count(papers.size, "paper")];
  if (paper?.paperMarks) summary.push(count(paper.paperMarks, "mark"));
  target.replaceChildren(element("h2", title), element("p", summary.join(" · "), "muted"));
  const board = entries[0]?.paper[0];
  const positions = { syllabus: 1, year: 2, session: 3, component: 4, variant: 5 };
  // Syllabus points name no papers, so no source documents are listed for them.
  const sources = path.length && !isPointScope(path) ? bank.documents.filter(doc => (doc.placements ?? []).some(placement => {
    if (fields.unclassified === null) return false;
    if (board && placement[0] !== board) return false;
    return path.every(({ dimension, value }) => {
      if (dimension === "board") return placement[0] && String(value).startsWith(placement[0]);
      const index = positions[dimension];
      if (index == null) return true;
      if (doc.kind === "syllabus" && dimension === "year")
        return !placement[7] || (value >= placement[7] && value <= placement[8]);
      // Shared resources (syllabuses, reports) are valid below their scope.
      if (placement[index] == null) return true;
      return String(placement[index]) === String(value);
    });
  })) : [];
  const priority = doc => doc.kind === (paper ? "question_paper" : "syllabus") ? 0 : 1;
  sources.sort((a, b) => priority(a) - priority(b) || a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
  if (sources.length) {
    const holder = element("div", "", "scope-document");
    target.append(holder);
    let work;
    const show = source => {
      work?.abort();
      work = new AbortController();
      const row = element("div", "", "scope-document-row");
      row.append(element("strong", source.name), sourceControl(source));
      holder.replaceChildren(row);
      if (!source.media_type || source.media_type === "application/pdf") void showCover(holder, bank, source, work.signal);
      else holder.append(element("p", "Use Open resource to view this document.", "muted"));
    };
    signal.addEventListener("abort", () => work?.abort(), { once: true });
    if (sources.length > 1) {
      const menu = element("select");
      menu.setAttribute("aria-label", "Preview document");
      sources.forEach(source => menu.add(new Option((documentTypes[source.kind] ?? source.kind) + " · " + source.name)));
      menu.onchange = () => show(sources[menu.selectedIndex]);
      holder.before(menu);
    }
    show(sources[0]);
  } else if (paper) {
    target.append(element("p", "No original paper is linked.", "muted"));
  } else {
    const groups = new Map();
    for (const entry of entries) {
      const label = fields.syllabus ? paperLabel(entry.paper, entry.title) : syllabusLabel(entry.paper[0], entry.paper[1], entry.title);
      if (label) groups.set(label, (groups.get(label) ?? 0) + 1);
    }
    if (syllabus) target.append(element("p", "No syllabus document is linked. Papers in this library:", "muted"));
    const list = element("ul");
    for (const [name, n] of [...groups].slice(0, 20)) list.append(element("li", n > 1 ? name + " · " + count(n, "paper") : name));
    if (groups.size > 20) list.append(element("li", `And ${groups.size - 20} more…`, "muted"));
    target.append(list);
  }
  target.append(element("p", "Select a question to preview it.", "muted"));
}
