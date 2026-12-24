import { busy } from "./busy.js";
import { paginate } from "./exam-pages.js";
import { papers, styleOf, styleQuestion, styles } from "./exam-style.js";
import { mathSettled } from "./math.js";
import { setPreviewFont } from "./preview-font.js";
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

// Pictures and tables drawn after the question itself, waited for briefly.
async function settled(root, signal) {
  await mathSettled();
  await document.fonts.ready;
  for (let tries = 0; tries < 100 && !signal.aborted; tries++) {
    const waiting = [...root.querySelectorAll("figcaption")].some(caption => /^Loading/.test(caption.textContent)) ||
      [...root.querySelectorAll("img")].some(image => image.src && !image.complete);
    if (!waiting) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  // A copied canvas is blank, and layouts are made from copies.
  for (const canvas of root.querySelectorAll("canvas")) {
    const image = element("img");
    for (const name of ["style", "role", "aria-label"]) if (canvas.hasAttribute(name)) image.setAttribute(name, canvas.getAttribute(name));
    image.src = canvas.toDataURL();
    await image.decode().catch(() => {});
    canvas.replaceWith(image);
  }
}

// changed(): a layout choice was made, so the draft should be saved.
export function createExamPreview({ changed = () => {} } = {}) {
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
  const print = button("Print or save as PDF", () => window.print());
  print.className = "primary";
  print.title = "In the print window, choose Save as PDF to download a file";
  const expand = button("Expand", () => setExpanded(!dialog.hasAttribute("data-expanded")));
  const dismiss = button("", close);
  dismiss.className = "icon-button";
  dismiss.setAttribute("aria-label", "Close exam preview");
  dismiss.title = "Close exam preview";
  dismiss.autofocus = true;
  dismiss.append(icon("close"));
  actions.append(print, expand, dismiss);
  header.append(heading, views, actions);

  const layoutBar = element("form", "", "exam-preview-layout");
  layoutBar.onsubmit = event => event.preventDefault();
  const controls = {};
  function choice(name, label, options, read = Number) {
    const field = element("label", label), select = element("select");
    select.append(...options.map(([value, text]) => new Option(text, value)));
    select.onchange = () => { exam.settings[name] = read(select.value); changed(); void arrange(); };
    field.append(select);
    layoutBar.append(field);
    controls[name] = select;
  }
  choice("style", "Style", Object.entries(styles), String);
  choice("basis", "Answer space", [["printed", "As the original"], ["marks", "From the marks"]], String);
  choice("space", "Amount", [[0, "None"], [.6, "Less"], [1, "Normal"], [1.5, "More"]]);
  choice("text", "Text size", [9, 10, 11, 12, 14, 18].map(size => [size, `${size} pt`]));
  choice("margin", "Margins", [[12, "Narrow"], [18, "Normal"], [25, "Wide"]]);
  choice("paper", "Paper", Object.keys(papers).map(name => [name, name]), String);
  const each = element("label", "", "exam-preview-check"), newPage = element("input");
  newPage.type = "checkbox";
  newPage.onchange = () => { exam.settings.newPage = newPage.checked; changed(); void arrange(); };
  each.append(newPage, "Each question on a new page");
  const pageCount = element("p", "", "exam-preview-pages muted");
  pageCount.setAttribute("role", "status");
  layoutBar.append(each, pageCount);

  const status = element("p", "", "visually-hidden");
  status.setAttribute("role", "status");
  const main = element("div", "", "exam-preview-main");
  const scroll = element("div", "", "exam-preview-scroll");
  scroll.tabIndex = 0;
  scroll.setAttribute("role", "region");
  const paper = element("article", "", "exam-preview-paper");
  scroll.append(paper);
  main.append(scroll);
  dialog.append(header, layoutBar, status, main);
  document.body.append(dialog);

  let exam;
  let showingScheme;
  let controller;
  // Each question as first rendered: a layout starts again from these.
  let drawn = [], arranging = 0;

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
    drawn = [];
    arranging++;
    pageCount.textContent = "";
    print.disabled = true;
    paper.classList.remove("exam-paged");
    paper.removeAttribute("style");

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
      return { section, item, entry, placeholder };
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
      await settled(paper, signal);
      if (signal.aborted) return;
      drawn = sections.map(({ section, item }) => ({ item, section: section.cloneNode(true) }));
      await arrange();
    } finally {
      work.done();
      signal.removeEventListener("abort", work.done);
      if (!signal.aborted) status.textContent = "";
    }
  }

  // The paper size and margins for print: the sheets carry their own margins.
  const pageRule = document.head.appendChild(element("style"));

  // Sets the drawn questions in the chosen style and lays them out on pages.
  async function arrange() {
    if (!drawn.length) return;
    const own = ++arranging, { settings, items } = exam, kept = scroll.scrollTop / Math.max(1, scroll.scrollHeight);
    const cover = paper.querySelector(".exam-preview-cover");
    // Measured from the top: a scrolled window would shift as the paper changes.
    scroll.scrollTop = 0;
    paper.classList.add("exam-paged");
    paper.removeAttribute("style");
    paper.style.fontSize = settings.text + "pt";
    const sections = new Map(drawn.map(({ item, section }) => [section.cloneNode(true), item]));
    paper.replaceChildren(cover, ...sections.keys());
    for (const [section, item] of sections) {
      const factor = settings.space * (item.layout?.space ?? 1);
      if (!showingScheme) styleQuestion(section, item, styleOf(settings, item), factor, settings.basis);
      else section.dataset.style = styleOf(settings, item);
      // Both boards now set their papers in a sans serif: one style, one font.
      if (settings.style !== "own") for (const content of section.querySelectorAll(".question-content")) setPreviewFont(content, "sans-serif");
    }
    await mathSettled();
    if (own !== arranging) return;
    const size = papers[settings.paper];
    pageRule.textContent = `@media print { @page { size: ${size[0]}mm ${size[1]}mm; margin: 0; } }`;
    const first = sections.keys().next().value;
    const result = paginate(paper, { size, margin: settings.margin,
      forced: section => section !== first && (settings.newPage || sections.get(section).layout?.page) });
    // A question split in two keeps its tools on the first piece.
    if (!showingScheme) for (const [section, item] of sections) section.append(tools(item));
    fit();
    scroll.scrollTop = kept * scroll.scrollHeight;
    print.disabled = false;
    const number = section => items.indexOf(sections.get(section)) + 1;
    pageCount.textContent = [`${result.pages} page${result.pages === 1 ? "" : "s"}`,
      ...result.gaps.slice(0, 2).map(({ page, share, item }) => `page ${page} is ${Math.round(share * 100)}% empty${item ? ` before Question ${number(item)}` : ""}`),
      ...result.tall.slice(0, 2).map(page => `page ${page} holds something taller than the page`)].join(" · ");
  }

  // The choices for one question, beside it in the margin; never printed.
  function tools(item) {
    const bar = element("div", "", "exam-question-tools");
    const set = (change) => { item.layout = { ...item.layout, ...change }; changed(); void arrange(); };
    const tool = (text, title, action, pressed) => {
      const node = button(text, action);
      node.title = title;
      node.setAttribute("aria-label", title);
      if (pressed != null) node.setAttribute("aria-pressed", String(pressed));
      bar.append(node);
    };
    const space = item.layout?.space ?? 1;
    tool("↧", "Start this question on a new page", () => set({ page: !item.layout?.page }), Boolean(item.layout?.page));
    tool("+", "More answer space", () => set({ space: Math.min(4, space * 1.35) }));
    tool("−", "Less answer space", () => set({ space: space < .4 ? 0 : space / 1.35 }));
    return bar;
  }

  // Sheets wider than the window are shown smaller; layout is measured full size.
  function fit() {
    if (!paper.classList.contains("exam-paged")) return;
    const padding = parseFloat(getComputedStyle(scroll).paddingLeft) * 2;
    const scale = (scroll.clientWidth - padding) / (papers[exam.settings.paper][0] * 96 / 25.4);
    paper.style.zoom = scale > .98 ? 1 : scale;
  }
  new ResizeObserver(() => { if (exam) fit(); }).observe(scroll);

  // Print shows the sheets alone, outside the dialog. Its title names the file.
  let pageTitle;
  addEventListener("beforeprint", () => {
    if (!exam || !paper.classList.contains("exam-paged")) return;
    pageTitle = document.title;
    document.title = exam.title + (showingScheme ? " - mark scheme" : "");
    const host = element("div", "", "exam-print");
    document.body.append(host);
    host.append(paper);
  });
  addEventListener("afterprint", () => {
    const host = paper.closest(".exam-print");
    if (!host) return;
    scroll.append(paper);
    host.remove();
    document.title = pageTitle;
  });

  function open(title, items, renderItem, settings) {
    exam = { title: title || "Untitled exam", items: [...items], renderItem, settings };
    for (const [name, control] of Object.entries(controls)) control.value = settings[name];
    newPage.checked = settings.newPage;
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
    drawn = [];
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
