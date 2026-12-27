import { busy } from "./busy.js";
import { boundaryTable, examBoundaries, thresholdReader } from "./exam-boundaries.js";
import { paginate } from "./exam-pages.js";
import { downloadExam, examFormats } from "./exam-files.js";
import { defaults, fields, papers, styleOf, styleQuestion, styles } from "./exam-style.js";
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

// The answer letter of a multiple-choice question, when its scheme entries agree.
function answerLetter(section) {
  const letters = new Set([...section.querySelectorAll(".answer-entry")].map(entry => entry.querySelector("p")?.textContent.trim()));
  const [letter] = letters;
  return letters.size === 1 && /^[A-H]$/.test(letter) ? letter : null;
}
// One table for the letters, read down its columns, then where each question is from.
function answerKey(answers) {
  const key = element("div", "", "exam-key"), table = element("table"), columns = 5, rows = Math.ceil(answers.length / columns);
  for (let at = 0; at < rows; at++) {
    const row = table.insertRow();
    for (let column = 0; column < columns; column++) {
      const answer = answers[column * rows + at];
      row.append(element("th", answer?.number ?? ""), element("td", answer?.letter ?? ""));
    }
  }
  key.append(table, element("p", "From the linked mark schemes; check each against its original.", "muted"),
    element("p", "Sources: " + answers.map(({ number, source }) => `${number}: ${source}`).join("; "), "exam-key-sources"));
  return key;
}

// changed(): a layout choice was made, so the draft should be saved.
// bank(): the open library, for its grade thresholds.
export function createExamPreview({ changed = () => {}, bank = () => null } = {}) {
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
  const download = button("Download");
  const formats = element("div", "", "dock-menu exam-download-menu");
  formats.id = "exam-download-menu";
  formats.popover = "auto";
  formats.setAttribute("role", "group");
  formats.setAttribute("aria-label", "Download as");
  download.setAttribute("popovertarget", formats.id);
  formats.addEventListener("toggle", () => {
    const { right, bottom } = download.getBoundingClientRect();
    Object.assign(formats.style, { left: Math.max(8, right - formats.offsetWidth) + "px", top: bottom + 4 + "px" });
  });
  download.title = "An editable file of the document shown";
  for (const [format, { label, title }] of Object.entries(examFormats)) {
    const choose = button(label, () => { formats.hidePopover(); void save(format); });
    choose.title = title;
    formats.append(choose);
  }
  actions.append(print, download, formats, expand, dismiss);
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
  choice("text", "Text size", [9, 10, 11, 12, 14, 18, 24].map(size => [size, `${size} pt`]));
  choice("reading", "Reading", [["standard", "Standard"], ["easy", "Dyslexia-friendly"]], String);
  choice("margin", "Margins", [[12, "Narrow"], [18, "Normal"], [25, "Wide"]]);
  choice("paper", "Paper", Object.keys(papers).map(name => [name, name]), String);
  const each = element("label", "", "exam-preview-check"), newPage = element("input");
  newPage.type = "checkbox";
  newPage.onchange = () => { exam.settings.newPage = newPage.checked; changed(); void arrange(); };
  each.append(newPage, "Each question on a new page");

  // What stands above the questions. The school is remembered for later exams.
  const SCHOOL = "peep-exam-school";
  const top = element("details", "", "exam-preview-top"), topFields = element("div", "", "exam-preview-top-fields");
  function text(name, label, kind, placeholder) {
    const field = element("label", label), input = element(kind);
    input.placeholder = placeholder;
    input.onchange = () => {
      exam.settings[name] = input.value.trim();
      if (name === "school") try { localStorage.setItem(SCHOOL, exam.settings.school); } catch { /* Kept with this exam only. */ }
      changed(); void arrange();
    };
    field.append(input);
    topFields.append(field);
    controls[name] = input;
  }
  text("school", "School", "input", "School or department");
  text("time", "Time allowed", "input", "Estimated when empty");
  text("instructions", "Instructions", "textarea", "One on each line");
  const ticks = Object.entries(fields).map(([name, label]) => {
    const field = element("label", "", "exam-preview-check"), input = element("input");
    input.type = "checkbox";
    input.value = name;
    input.onchange = () => { exam.settings.fields = ticks.filter(tick => tick.checked).map(tick => tick.value); changed(); void arrange(); };
    field.append(input, `${label} line`);
    topFields.append(field);
    return input;
  });
  top.append(element("summary", "Paper heading"), topFields);
  const pageCount = element("p", "", "exam-preview-pages muted");
  pageCount.setAttribute("role", "status");
  // On the front of the mark scheme (exam-boundaries.js), unless turned off.
  const thresholds = element("label", "", "exam-preview-check"), showThresholds = element("input"), whyNone = element("span", "", "muted");
  showThresholds.type = "checkbox";
  showThresholds.onchange = () => { exam.settings.boundaries = showThresholds.checked; changed(); void arrange(); };
  thresholds.append(showThresholds, "Grade thresholds", whyNone);
  thresholds.title = "Suggested from past thresholds. The margin above the average is the one chosen in Grade thresholds.";
  layoutBar.append(each, thresholds, top, pageCount);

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
    thresholds.hidden = !showScheme;
    controller?.abort();
    controller = new AbortController();
    status.textContent = "";
    const { signal } = controller;
    const { items, renderItem } = exam;
    const label = showScheme ? "Mark scheme" : "Question paper";
    questions.setAttribute("aria-pressed", String(!showScheme));
    scheme.setAttribute("aria-pressed", String(showScheme));
    scroll.setAttribute("aria-label", label);
    drawn = [];
    arranging++;
    pageCount.textContent = "";
    print.disabled = download.disabled = true;
    paper.classList.remove("exam-paged");
    paper.removeAttribute("style");

    const cover = element("header", "", "exam-preview-cover");
    drawCover(cover);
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
          await renderItem(item, entry, showScheme, signal, index + 1);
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

  const totals = () => exam.settings.time ? `${totalMarks(exam.items)} · Time: ${exam.settings.time}` : examTotals(exam.items);
  function drawCover(cover) {
    const { title, settings } = exam, nodes = [];
    if (settings.school) nodes.push(element("p", settings.school, "exam-preview-school"));
    nodes.push(element("p", showingScheme ? "Mark scheme" : "Question paper", "exam-preview-document"), element("h3", title), element("p", totals(), "exam-preview-total"));
    if (!showingScheme && settings.fields.length) {
      const lines = element("div", "", "exam-preview-student");
      for (const name of Object.keys(fields)) if (settings.fields.includes(name)) {
        const line = element("p", fields[name], `student-${name}`), total = exam.items.every(({ marks }) => hasMarks(marks)) && exam.items.reduce((sum, { marks }) => sum + marks, 0);
        line.append(element("span"));
        if (name === "mark" && total) line.append(`/ ${total}`);
        lines.append(line);
      }
      nodes.push(lines);
    }
    const instructions = showingScheme ? [] : settings.instructions.split("\n").map(line => line.trim()).filter(Boolean);
    if (instructions.length) {
      const list = element("ul", "", "exam-preview-instructions");
      list.append(...instructions.map(line => element("li", line)));
      nodes.push(list);
    }
    cover.replaceChildren(...nodes);
  }

  let boundaries = null;
  async function readBoundaries() {
    if (!showingScheme || !exam.settings.boundaries) { whyNone.textContent = ""; return null; }
    const own = exam;
    own.thresholds ??= thresholdReader(bank());
    const found = await examBoundaries(own.items, own.thresholds).catch(() => ({ reason: "the library's thresholds could not be read" }));
    if (exam === own) whyNone.textContent = found.reason ? ` (none: ${found.reason})` : "";
    return found;
  }

  // Sets the drawn questions in the chosen style on a paper, before its pages.
  // Returns each question's section with its item.
  async function compose(paper, cover) {
    const { settings } = exam;
    paper.classList.add("exam-paged");
    paper.removeAttribute("style");
    paper.style.fontSize = settings.text + "pt";
    paper.dataset.reading = settings.reading;
    drawCover(cover);
    const sections = new Map(drawn.map(({ item, section }) => [section.cloneNode(true), item]));
    if (showingScheme && boundaries?.rows) cover.append(boundaryTable(boundaries));
    if (showingScheme) {
      const answers = [...sections].map(([section, item]) => ({ section, letter: answerLetter(section), source: item.source, number: String(exam.items.indexOf(item) + 1) })).filter(({ letter }) => letter);
      if (answers.length > 1) {
        for (const { section } of answers) sections.delete(section);
        cover.append(answerKey(answers));
      }
    }
    paper.replaceChildren(cover, ...sections.keys());
    // Large print: figures grow with the text, as far as the page is wide.
    if (settings.text > defaults.text) for (const drawing of paper.querySelectorAll("figure :is(svg, img)"))
      if (/px$/.test(drawing.style.maxWidth)) drawing.style.maxWidth = parseFloat(drawing.style.maxWidth) * settings.text / defaults.text + "px";
    for (const [section, item] of sections) {
      const factor = settings.space * (item.layout?.space ?? 1);
      if (!showingScheme) styleQuestion(section, item, styleOf(settings, item), factor, settings.basis);
      else section.dataset.style = styleOf(settings, item);
      // Both boards now set their papers in a sans serif: one style, one font.
      if (settings.style !== "own" || settings.reading === "easy") for (const content of section.querySelectorAll(".question-content")) setPreviewFont(content, "sans-serif");
    }
    await mathSettled();
    return sections;
  }

  // An editable file of what is shown, read from a copy laid out at the same width.
  async function save(format) {
    if (!drawn.length || download.disabled) return;
    const { title, settings } = exam, { signal } = controller, name = title + (showingScheme ? " - mark scheme" : "");
    const copy = element("article", "", "exam-preview-paper exam-copy"), cover = element("header", "", "exam-preview-cover");
    download.disabled = true;
    pageCount.textContent = `Making the ${examFormats[format].label} file…`;
    main.append(copy);
    try {
      copy.append(cover);
      const sections = await compose(copy, cover);
      copy.style.setProperty("--sheet-width", papers[settings.paper][0] + "mm");
      copy.style.setProperty("--sheet-margin", settings.margin + "mm");
      const first = sections.keys().next().value;
      await downloadExam(format, name, cover, new Map([...sections].map(([section, item]) =>
        [section, section !== first && Boolean(settings.newPage || item.layout?.page)])), settings, signal);
      if (!signal.aborted) pageCount.textContent = `Downloaded. ${examFormats[format].note}`;
    } catch (error) {
      if (!signal.aborted) pageCount.textContent = `Could not make the file. ${error.message}`;
    } finally {
      copy.remove();
      if (!signal.aborted) download.disabled = false;
    }
  }

  // Lays the styled questions out on pages.
  async function arrange() {
    if (!drawn.length) return;
    const own = ++arranging, found = await readBoundaries();
    if (own !== arranging || !exam || !drawn.length) return;
    boundaries = found;
    const { settings, items } = exam, kept = scroll.scrollTop / Math.max(1, scroll.scrollHeight);
    // Measured from the top: a scrolled window would shift as the paper changes.
    scroll.scrollTop = 0;
    const sections = await compose(paper, paper.querySelector(".exam-preview-cover"));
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
    print.disabled = download.disabled = false;
    const number = section => items.indexOf(sections.get(section)) + 1;
    pageCount.textContent = [`${result.pages} page${result.pages === 1 ? "" : "s"}`,
      ...result.gaps.slice(0, 2).map(({ page, share, item }) => `page ${page} is ${Math.round(share * 100)}% empty${item ? ` before Question ${number(item)}` : ""}`),
      ...secondReadings(),
      ...drawn.flatMap(({ section, item }) => {
        const left = section.querySelector("[data-figures]")?.dataset.figures;
        return left ? [`Question ${items.indexOf(item) + 1} keeps the printed ${left}: not among its figures`] : [];
      }),
      ...result.tall.slice(0, 2).map(page => `page ${page} holds something taller than the page`)].join(" · ");
  }

  // How many formulas are a second reading nobody has checked, and where: said
  // here only, for print and the files carry no mark.
  function secondReadings() {
    const found = drawn.map(({ section, item }) => [section.querySelectorAll(".question-content:not(.maths-checked) .second-reading").length, exam.items.indexOf(item) + 1]).filter(([count]) => count);
    const count = found.reduce((sum, [count]) => sum + count, 0), numbers = found.map(([, number]) => number);
    return count ? [`${count} ${count === 1 ? "formula is a second reading" : "formulas are second readings"} nobody has checked (Question${numbers.length === 1 ? "" : "s"} ${numbers.join(", ")})`] : [];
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
    try { settings.school ??= localStorage.getItem(SCHOOL) ?? ""; } catch { settings.school ??= ""; }
    for (const [name, control] of Object.entries(controls)) control.value = settings[name];
    for (const tick of ticks) tick.checked = settings.fields.includes(tick.value);
    newPage.checked = settings.newPage;
    showThresholds.checked = settings.boundaries;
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
    if (exam && total) total.textContent = totals();
    // A multiple-choice question can get its mark late.
    if (exam && showingScheme && boundaries?.unmarked && exam.items.every(({ marks }) => hasMarks(marks))) void arrange();
  }
  return { open, close, refreshTotals };
}
