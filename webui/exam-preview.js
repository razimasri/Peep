import { busy } from "./busy.js";
import { button, element, icon } from "./ui.js";

const hasMarks = (marks) => Number.isFinite(marks) && marks >= 0;
const markCount = (marks) => `${marks} ${marks === 1 ? "mark" : "marks"}`;

export function totalMarks(items) {
  const known = items.filter(({ marks }) => hasMarks(marks));
  const total = known.reduce((sum, { marks }) => sum + marks, 0);
  if (known.length === items.length) return `Total: ${markCount(total)}`;
  if (!known.length) return "Total marks unknown";
  const unknown = items.length - known.length;
  return `${markCount(total)} recorded; ${unknown} ${unknown === 1 ? "question" : "questions"} without marks`;
}

export function examTotals(items) {
  const timed = items.filter(item => item.pace && hasMarks(item.marks));
  const minutes = timed.reduce((sum, item) => sum + item.marks * item.pace.minutes / item.pace.marks, 0);
  const time = timed.length === items.length ? `≈ ${Number(minutes.toFixed(1))} min`
    : timed.length ? `≈ ${Number(minutes.toFixed(1))} min + ${items.length - timed.length} untimed` : "Time unknown";
  return `${totalMarks(items)} · ${time}`;
}

export function createExamPreview() {
  const dialog = element("dialog", "", "exam-preview");
  const header = element("header", "", "panel-header exam-preview-toolbar");
  const heading = element("h2", "Exam preview");
  heading.id = "exam-preview-heading";
  dialog.setAttribute("aria-labelledby", heading.id);

  const views = element("div", "", "exam-preview-views");
  views.setAttribute("role", "group");
  views.setAttribute("aria-label", "Preview document");
  const questions = button("Question paper", () => selectView(false));
  questions.prepend(icon("question_paper"));
  const scheme = button("Mark scheme", () => selectView(true));
  scheme.prepend(icon("mark_scheme"));
  views.append(questions, scheme);

  const actions = element("div", "", "exam-preview-actions");
  const expand = button("Expand", () => setExpanded(!dialog.hasAttribute("data-expanded")));
  const dismiss = button("", close);
  dismiss.className = "icon-button";
  dismiss.setAttribute("aria-label", "Close exam preview");
  dismiss.title = "Close exam preview";
  dismiss.autofocus = true;
  dismiss.append(icon("close"));
  actions.append(expand, dismiss);
  header.append(heading, views, actions);

  const status = element("p", "", "visually-hidden");
  status.setAttribute("role", "status");
  const main = element("div", "", "exam-preview-main");
  const scroll = element("div", "", "exam-preview-scroll");
  scroll.tabIndex = 0;
  scroll.setAttribute("role", "region");
  const paper = element("article", "", "exam-preview-paper");
  scroll.append(paper);
  main.append(scroll);
  dialog.append(header, status, main);
  document.body.append(dialog);

  let exam;
  let showingScheme;
  let controller;

  function setExpanded(expanded) {
    dialog.toggleAttribute("data-expanded", expanded);
    expand.textContent = expanded ? "Restore" : "Expand";
    expand.title = expanded ? "Restore preview window" : "Expand preview to fill the window";
  }

  async function selectView(showScheme) {
    if (!exam || showingScheme === showScheme) return;
    showingScheme = showScheme;
    controller?.abort();
    controller = new AbortController();
    status.textContent = "";
    const { signal } = controller;
    const { title, items, renderItem } = exam;
    const label = showScheme ? "Mark scheme" : "Question paper";
    questions.setAttribute("aria-pressed", String(!showScheme));
    scheme.setAttribute("aria-pressed", String(showScheme));
    scroll.setAttribute("aria-label", label);

    const cover = element("header", "", "exam-preview-cover");
    cover.append(element("p", label, "exam-preview-document"), element("h3", title),
      element("p", examTotals(items), "exam-preview-total"));
    paper.replaceChildren(cover);
    scroll.scrollTop = 0;
    if (!items.length) {
      paper.append(element("p", "This exam has no questions.", "muted"));
      return;
    }

    const sections = items.map((item, index) => {
      const section = element("section", "", "exam-preview-question");
      const number = element("h4", "", "exam-preview-number");
      number.append(element("span", "Question ", "visually-hidden"), String(index + 1));
      const details = element("div", "", "exam-preview-details");
      const entry = element("div", "", "exam-preview-entry");
      if (showScheme && item.source) details.append(element("p", `Source: ${item.source}`, "exam-preview-source muted"));
      const placeholder = element("p", "Loading…", "muted exam-preview-loading");
      details.append(entry, placeholder);
      const marks = element("p", hasMarks(item.marks) ? markCount(item.marks) : "Marks unknown", "exam-preview-marks");
      section.append(number, marks, details);
      paper.append(section);
      return { entry, placeholder };
    });

    const loading = `Loading ${label.toLowerCase()}…`;
    status.textContent = loading;
    const work = busy(scroll, { label: loading, value: 0, max: items.length, announce: false });
    signal.addEventListener("abort", work.done, { once: true });
    try {
      // The shared bank client and preview renderer only need one in-flight question.
      for (const [index, item] of items.entries()) {
        if (signal.aborted) return;
        const { entry, placeholder } = sections[index];
        try {
          await renderItem(item, entry, showScheme, signal);
        } catch {
          if (signal.aborted) return;
          entry.replaceChildren(element("p", showScheme ? "Could not load this mark scheme." : "Could not load this question.", "muted"));
          if (!showScheme && item.excerpt) entry.append(element("p", item.excerpt));
        } finally {
          placeholder.remove();
        }
        work.update({ value: index + 1 });
      }
    } finally {
      work.done();
      signal.removeEventListener("abort", work.done);
      if (!signal.aborted) status.textContent = "";
    }
  }

  function open(title, items, renderItem) {
    exam = { title: title || "Untitled exam", items: [...items], renderItem };
    showingScheme = undefined;
    setExpanded(false);
    if (!dialog.open) dialog.showModal();
    void selectView(false);
  }

  function close() {
    controller?.abort();
    controller = undefined;
    exam = undefined;
    status.textContent = "";
    paper.replaceChildren();
    if (dialog.open) dialog.close();
  }

  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    close();
  });
  dialog.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    close();
  });
  function refreshTotals() {
    const total = paper.querySelector(".exam-preview-total");
    if (exam && total) total.textContent = examTotals(exam.items);
  }
  return { open, close, refreshTotals };
}
