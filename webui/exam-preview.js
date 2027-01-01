import { busy } from "./busy.js";
import { boundaryTable, examBoundaries, thresholdReader } from "./exam-boundaries.js";
import { editInserts, insertImages, printLayout } from "./exam-booklet.js";
import { openPrintChecks, openReview, reviewItems } from "./exam-review.js";
import { inspectExam, inspectPages, qualityChecks } from "./exam-preflight.js";
import { editGuide, guidanceFor } from "./exam-guide.js";
import { renderTutorText } from "./suko-text.js";
import { paginate } from "./exam-pages.js";
import { editableFile, examFormats, saveFile } from "./exam-files.js";
import { prepareWordTables } from "./exam-document.js";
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
export function createExamPreview({ changed = () => {}, bank = () => null, moveQuestion, getVersions, examStore } = {}) {
  const dialog = element("dialog", "", "exam-preview");
  const header = element("header", "", "panel-header exam-preview-toolbar");
  const heading = element("h2", "Exam preview");
  heading.id = "exam-preview-heading";
  dialog.setAttribute("aria-labelledby", heading.id);

  const views = element("div", "", "exam-preview-views");
  views.setAttribute("role", "group");
  views.setAttribute("aria-label", "Preview document");
  const questions = button("Question paper", () => selectView("paper"));
  questions.prepend(icon("question_paper"));
  const scheme = button("Mark scheme", () => selectView("scheme"));
  scheme.prepend(icon("mark_scheme"));
  const combined = button("Combined", () => selectView("combined"));
  combined.title = "Teacher copy with each question followed by its mark scheme";
  const guide = button("Student guide", () => selectView("guide"));
  views.append(questions, scheme, combined, guide);

  const actions = element("div", "", "exam-preview-actions");
  const print = button("Print or save as PDF", showChecks);
  print.className = "primary";
  print.title = "Review print checks, then print or save as PDF";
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
  download.title = "Editable files and the complete exam package";
  for (const [format, { label, title }] of Object.entries(examFormats)) {
    const choose = button(label, () => { formats.hidePopover(); void save(format); });
    choose.title = title;
    formats.append(choose);
  }
  const editable = [...formats.children];
  const bundle = button("Exam package (.zip)", () => { formats.hidePopover(); void savePackage(); });
  bundle.title = "Student papers, linked versions, mark schemes, approved guidance and statistics";
  formats.append(bundle);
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
  const suggestion = element("div", "", "actions exam-fill-suggestion");
  suggestion.hidden = true;
  const folded = element("label", "", "exam-preview-check"), booklet = element("input");
  booklet.type = "checkbox";
  booklet.onchange = () => { exam.settings.booklet = booklet.checked; changed(); void arrange(); };
  folded.append(booklet, "Booklet");
  let editor, checks = [], evidence, layout;
  const quality = button("Quality and print checks…", showChecks);
  function updateQuality() {
    quality.disabled = !layout;
    quality.textContent = layout ? "Quality · " + qualityChecks(exam, evidence, layout, checks).score + "…" : "Quality and print checks…";
  }
  function showChecks() {
    if (!layout) return;
    editor = openPrintChecks(qualityChecks(exam, evidence, layout, checks), labels[view],
      print.disabled ? null : () => window.print(), checks.length ? () => review.click() : null);
  }
  const review = button("Check equations and diagrams…", () => {
    editor = openReview(bank(), checks, exam.decisions, updateReview, examStore);
  });
  function updateReview() {
    updateQuality();
    review.hidden = !checks.length;
    const confirmed = checks.filter(entry => exam.decisions.get(entry.key) === "Confirmed").length;
    const flagged = checks.filter(entry => exam.decisions.get(entry.key) === "Needs attention").length;
    review.textContent = `Check equations and diagrams · ${confirmed}/${checks.length} confirmed` +
      (flagged ? ` · ${flagged} need attention` : "");
  }
  const inserts = button("Covers & inserts…", () => {
    editor = editInserts(bank(), exam, entries => {
      exam.settings.inserts = entries;
      changed();
      void arrange();
    });
  });
  const guideBar = element("div", "", "actions"), pick = element("select");
  pick.setAttribute("aria-label", "Question for guidance");
  const edit = button("Review guidance…", () => {
    const index = pick.selectedIndex, selected = drawn[index];
    if (!selected?.shown) return;
    editor = editGuide({ ...selected, bank: bank(), notes: exam.notes, number: index + 1,
      changed() { updateGuide(); void arrange(); } });
  });
  function updateGuide() {
    const selected = pick.selectedIndex;
    pick.replaceChildren(...drawn.map(({ item, shown }, index) => {
      const approved = guidanceFor(exam.notes, item, shown);
      const option = new Option(`Question ${index + 1}${approved ? " · approved" : !shown ? " · unavailable" : ""}`);
      option.disabled = !shown;
      return option;
    }));
    pick.selectedIndex = drawn[selected]?.shown ? selected : drawn.findIndex(each => each.shown);
    edit.disabled = pick.selectedIndex < 0;
  }
  guideBar.append(pick, edit, element("span", "Only approved notes print. Notes last until preview closes.", "muted"));
  layoutBar.append(each, thresholds, top, folded, inserts, quality, review, guideBar, pageCount, suggestion);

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

  let exam, imposed, images;
  function clearLayout() {
    imposed?.remove();
    imposed = null;
    paper.hidden = false;
    paper.style.zoom = "1";
  }
  const labels = { guide: "Student guide", paper: "Question paper", scheme: "Mark scheme", combined: "Teacher copy · Questions and mark scheme" };
  let view;
  let controller;
  // Each question as first rendered: a layout starts again from these.
  let drawn = [], arranging = 0;

  function setExpanded(expanded) {
    dialog.toggleAttribute("data-expanded", expanded);
    expand.textContent = expanded ? "Restore" : "Expand";
    expand.title = expanded ? "Restore preview window" : "Expand preview to fill the window";
  }

  function previewSection(item, index, view) {
    const section = element("section", "", "exam-preview-question");
    const number = element("h4", "", "exam-preview-number");
    number.append(element("span", "Question ", "visually-hidden"), String(index + 1));
    const details = element("div", "", "exam-preview-details");
    const entry = element("div", "", "exam-preview-entry");
    if (view === "scheme" && item.source) details.append(element("p", `Source: ${item.source}`, "exam-preview-source muted"));
    const placeholder = element("p", "Loading…", "muted exam-preview-loading");
    details.append(entry);
    const answer = view === "combined" ? element("div", "", "exam-preview-entry") : null;
    if (answer) {
      const heading = element("h4", `Mark scheme · Question ${index + 1}`, "exam-answer-heading");
      if (item.source) heading.append(element("span", `Source: ${item.source}`, "muted"));
      details.append(heading, answer);
    }
    details.append(placeholder);
    const marks = element("p", hasMarks(item.marks) ? markCount(item.marks) : "Marks unknown", "exam-preview-marks");
    section.append(number, marks, details);
    return { section, item, entry, answer, placeholder };
  }

  async function selectView(next, redraw = false) {
    if (!exam || (!redraw && view === next)) return;
    suggestion.hidden = true;
    view = next;
    checks = [];
    layout = evidence = null;
    updateQuality();
    review.hidden = true;
    const showScheme = view === "scheme";
    clearLayout();
    images = new Map();
    inserts.hidden = showScheme;
    guideBar.hidden = view !== "guide";
    guide.setAttribute("aria-pressed", String(view === "guide"));
    pick.replaceChildren();
    edit.disabled = true;
    thresholds.hidden = !showScheme;
    controller?.abort();
    controller = new AbortController();
    status.textContent = "";
    const { signal } = controller;
    const { items, renderItem } = exam;
    const label = labels[view];
    questions.setAttribute("aria-pressed", String(view === "paper"));
    scheme.setAttribute("aria-pressed", String(showScheme));
    combined.setAttribute("aria-pressed", String(view === "combined"));
    scroll.setAttribute("aria-label", label);
    drawn = [];
    arranging++;
    pageCount.textContent = "";
    print.disabled = download.disabled = true;
    paper.classList.remove("exam-paged");
    paper.removeAttribute("style");

    const cover = element("header", "", "exam-preview-cover");
    drawCover(cover, exam, view);
    paper.replaceChildren(cover);
    scroll.scrollTop = 0;
    if (!items.length) {
      paper.append(element("p", "This exam has no questions.", "muted"));
      return;
    }

    const sections = items.map((item, index) => previewSection(item, index, view));
    paper.append(...sections.map(row => row.section));

    const loading = `Loading ${label.toLowerCase()}…`;
    status.textContent = loading;
    const work = busy(scroll, { label: loading, value: 0, max: items.length, announce: false });
    signal.addEventListener("abort", work.done, { once: true });
    try {
      // The shared bank client and preview renderer only need one in-flight question.
      for (const [index, item] of items.entries()) {
        if (signal.aborted) return;
        const { entry, answer, placeholder } = sections[index];
        try {
          // The guide editor can check the same selected answers, but they stay
          // outside the student paper and are never included by printing it.
          const answers = view === "guide" ? element("div") : answer;
          const shown = await renderItem(item, entry, showScheme, signal, index + 1, answers);
          if (signal.aborted) return;
          sections[index].evidence = shown;
          if (view === "paper") sections[index].wordTables = shown?.wordTables;
          if (!signal.aborted && view === "guide") Object.assign(sections[index], { shown, answers });
        } catch {
          if (signal.aborted) return;
          entry.replaceChildren(element("p", showScheme ? "Could not load this mark scheme." : "Could not load this question.", "muted"));
          if (answer && !answer.hasChildNodes()) answer.append(element("p", "Could not load this mark scheme.", "muted"));
          if (!showScheme && item.excerpt) entry.append(element("p", item.excerpt));
        } finally {
          placeholder.remove();
        }
        work.update({ value: index + 1 });
      }
      await settled(paper, signal);
      if (signal.aborted) return;
      const [inspected, entries] = await Promise.all([inspectExam(bank(), sections), showScheme ? [] : reviewItems(sections)]);
      if (signal.aborted) return;
      evidence = inspected;
      drawn = sections.map(({ section, item, shown, answers, wordTables }) => ({ item, shown, answers, wordTables, section: section.cloneNode(true) }));
      if (view === "guide") updateGuide();
      if (!showScheme) {
        checks = entries;
        for (const { key } of checks) {
          const previous = examStore?.schemes.verifications?.[key];
          if (previous && !exam.decisions.has(key)) exam.decisions.set(key, previous);
        }
        updateReview();
      }
      await arrange();
      if (!signal.aborted && view === "paper" && checks.some(entry => exam.decisions.get(entry.key) !== "Confirmed") &&
          !exam.prompted && !editor?.open && dialog.open) {
        exam.prompted = true;
        review.click();
      }
    } finally {
      work.done();
      signal.removeEventListener("abort", work.done);
      if (!signal.aborted) status.textContent = "";
    }
  }

  // The paper size and margins for print: the sheets carry their own margins.
  const pageRule = document.head.appendChild(element("style"));

  const totals = (exam) => exam.settings.time ? `${totalMarks(exam.items)} · Time: ${exam.settings.time}` : examTotals(exam.items);
  function drawCover(cover, exam, view) {
    const { title, settings } = exam, nodes = [];
    if (settings.school) nodes.push(element("p", settings.school, "exam-preview-school"));
    nodes.push(element("p", labels[view], "exam-preview-document"), element("h3", title), element("p", totals(exam), "exam-preview-total"));
    if (view === "paper" && settings.fields.length) {
      const lines = element("div", "", "exam-preview-student");
      for (const name of Object.keys(fields)) if (settings.fields.includes(name)) {
        const line = element("p", fields[name], `student-${name}`), total = exam.items.every(({ marks }) => hasMarks(marks)) && exam.items.reduce((sum, { marks }) => sum + marks, 0);
        line.append(element("span"));
        if (name === "mark" && total) line.append(`/ ${total}`);
        lines.append(line);
      }
      nodes.push(lines);
    }
    const instructions = view === "scheme" ? [] : settings.instructions.split("\n").map(line => line.trim()).filter(Boolean);
    if (instructions.length) {
      const list = element("ul", "", "exam-preview-instructions");
      list.append(...instructions.map(line => element("li", line)));
      nodes.push(list);
    }
    cover.replaceChildren(...nodes);
  }

  let boundaries = null;
  async function readBoundaries() {
    if (view !== "scheme" || !exam.settings.boundaries) { whyNone.textContent = ""; return null; }
    const own = exam;
    own.thresholds ??= thresholdReader(bank());
    const found = await examBoundaries(own.items, own.thresholds).catch(() => ({ reason: "the library's thresholds could not be read" }));
    if (exam === own) whyNone.textContent = found.reason ? ` (none: ${found.reason})` : "";
    return found;
  }

  // Sets the drawn questions in the chosen style on a paper, before its pages.
  // Returns each question's section with its item.
  async function compose(paper, cover, format, context = { exam, view, drawn, boundaries }) {
    const { exam, view, drawn, boundaries } = context;
    const { settings } = exam;
    paper.classList.add("exam-paged");
    paper.removeAttribute("style");
    paper.style.fontSize = settings.text + "pt";
    paper.dataset.reading = settings.reading;
    drawCover(cover, exam, view);
    const sections = new Map(drawn.map(({ item, section }) => [section.cloneNode(true), item]));
    if (view === "guide") for (const [index, section] of [...sections.keys()].entries()) {
      const { item, shown } = drawn[index], note = guidanceFor(exam.notes, item, shown);
      if (!note) continue;
      const body = renderTutorText(note.text);
      body.classList.add("exam-preview-entry");
      section.querySelector(".exam-preview-details").append(element("h4",
        note.ai ? "Teacher-reviewed AI guidance" : "Teacher guidance", "exam-answer-heading"), body);
    }
    if (view === "scheme" && boundaries?.rows) cover.append(boundaryTable(boundaries));
    if (view === "scheme") {
      const answers = [...sections].map(([section, item]) => ({ section, letter: answerLetter(section), source: item.source, number: String(exam.items.indexOf(item) + 1) })).filter(({ letter }) => letter);
      if (answers.length > 1) {
        for (const { section } of answers) sections.delete(section);
        cover.append(answerKey(answers));
      }
    }
    const plan = exam.sections?.(exam.items);
    let under = null;
    paper.replaceChildren(cover, ...[...sections].flatMap(([section, item]) => {
      const index = plan?.at[exam.items.indexOf(item)], heading = plan?.headings?.[index], opens = heading && index !== under;
      under = index;
      return opens ? [element("h4", heading, "exam-section-heading"), section] : [section];
    }));
    // Large print: figures grow with the text, as far as the page is wide.
    if (settings.text > defaults.text) for (const drawing of paper.querySelectorAll("figure :is(svg, img)"))
      if (/px$/.test(drawing.style.maxWidth)) drawing.style.maxWidth = parseFloat(drawing.style.maxWidth) * settings.text / defaults.text + "px";
    for (const [section, item] of sections) {
      const factor = settings.space * (item.layout?.space ?? 1);
      if (view !== "scheme") styleQuestion(section, item, styleOf(settings, item), factor, settings.basis);
      else section.dataset.style = styleOf(settings, item);
      // Both boards now set their papers in a sans serif: one style, one font.
      if (settings.style !== "own" || settings.reading === "easy") for (const content of section.querySelectorAll(".question-content")) setPreviewFont(content, "sans-serif");
    }
    if (format === "docx" && view === "paper") {
      for (const [index, section] of [...sections.keys()].entries()) prepareWordTables(section, drawn[index].wordTables);
    }
    await mathSettled();
    return sections;
  }

  // An editable file of what is shown, read from a copy laid out at the same width.
  async function save(format) {
    if (!drawn.length || download.disabled) return;
    const { title, settings } = exam, { signal } = controller, name = title + (view === "scheme" ? " - mark scheme" : "");
    const copy = element("article", "", "exam-preview-paper exam-copy"), cover = element("header", "", "exam-preview-cover");
    download.disabled = true;
    pageCount.textContent = `Making the ${examFormats[format].label} file…`;
    main.append(copy);
    try {
      copy.append(cover);
      const sections = await compose(copy, cover, format);
      const file = await editableFile(format, copy, cover, sections, settings, signal);
      if (signal.aborted) return;
      saveFile(file, name, format);
      pageCount.textContent = `Downloaded. ${examFormats[format].note}`;
    } catch (error) {
      if (!signal.aborted) pageCount.textContent = `Could not make the file. ${error.message}`;
    } finally {
      copy.remove();
      if (!signal.aborted) download.disabled = false;
    }
  }

  // Render the package separately. The preview, its review decisions and its
  // approved notes stay in place while each version is being prepared.
  async function savePackage() {
    if (!drawn.length || download.disabled) return;
    const { signal } = controller, current = exam;
    download.disabled = true;
    try {
      const { exportPackage } = await import("./exam-package.js");
      signal.throwIfAborted();
      await exportPackage({ current, getVersions, bank: bank(), main, signal, previewSection, settled, compose, totals });
    } catch (error) {
      if (!signal.aborted) pageCount.textContent = "Could not make the package. " + error.message;
    } finally {
      if (!signal.aborted) download.disabled = false;
    }
  }

  // Lays the styled questions out on pages.
  async function arrange() {
    if (!drawn.length) return;
    layout = null;
    updateQuality();
    suggestion.hidden = true;
    print.disabled = download.disabled = true;
    const own = ++arranging, found = await readBoundaries();
    if (own !== arranging || !exam || !drawn.length) return;
    boundaries = found;
    const { settings, items } = exam, kept = scroll.scrollTop / Math.max(1, scroll.scrollHeight);
    // Measured from the top: a scrolled window would shift as the paper changes.
    scroll.scrollTop = 0;
    clearLayout();
    const sections = await compose(paper, paper.querySelector(".exam-preview-cover"));
    if (own !== arranging) return;
    const size = papers[settings.paper];
    const attachments = view === "scheme" ? [] : settings.inserts ?? [];
    inserts.textContent = attachments.length ? `Covers & inserts (${attachments.length})…` : "Covers & inserts…";
    for (const choice of editable) choice.hidden = view === "combined" || view === "guide" || Boolean(attachments.length) || booklet.checked;
    const first = sections.keys().next().value;
    const result = paginate(paper, { size, margin: settings.margin,
      forced: section => section !== first && (settings.newPage || sections.get(section).layout?.page) });
    const findings = inspectPages(paper, result, evidence.rows);
    let note = "", [width, height] = size;
    if (booklet.checked || attachments.length) {
      const { signal } = controller;
      pageCount.textContent = "Preparing print pages…";
      try {
        const pages = await insertImages(bank(), attachments, images, signal);
        if (own !== arranging || signal.aborted) return;
        // ResizeObserver may have fitted the preview while a PDF was loading.
        paper.style.zoom = "1";
        const layout = printLayout(paper, pages, size, booklet.checked);
        ({ note, width, height } = layout);
        imposed = layout.output;
        paper.hidden = true;
        scroll.append(imposed);
      } catch (error) {
        if (own === arranging && !signal.aborted) {
          pageCount.textContent = `Printing unavailable. ${error.message} Check Covers & inserts.`;
          findings.pages.push(pageCount.textContent);
          layout = findings;
          updateQuality();
        }
        return;
      }
    } else if (view !== "scheme") {
      for (const [section, item] of sections) section.append(tools(item));
    }
    pageRule.textContent = `@media print { @page { size: ${width}mm ${height}mm; margin: 0; } }`;
    fit();
    scroll.scrollTop = kept * scroll.scrollHeight;
    print.disabled = false;
    layout = findings;
    updateQuality();
    download.disabled = false;
    const number = section => items.indexOf(sections.get(section)) + 1;
    pageCount.textContent = [`${result.pages} exam page${result.pages === 1 ? "" : "s"}`, ...(note ? [note] : []),
      ...result.gaps.slice(0, 2).map(({ page, share, item }) => `page ${page} is ${Math.round(share * 100)}% empty${item ? ` before Question ${number(item)}` : ""}`),
      ...secondReadings(),
      ...drawn.flatMap(({ section, item }) => {
        const left = [...section.querySelectorAll("[data-figures]")].map(node => node.dataset.figures).join(", ");
        return left ? [`Question ${items.indexOf(item) + 1} keeps the printed ${left}: not among its figures`] : [];
      }),
      ...result.tall.slice(0, 2).map(page => `page ${page} holds something taller than the page`)].join(" · ");
    if (view !== "scheme" && !settings.newPage && moveQuestion && !exam.dismissed) suggestMove(result, sections);
  }

  // A fit is an estimate, not permission to change a teacher's subject order.
  function suggestMove({ gaps, heights }, sections) {
    const { items } = exam, nodes = [...sections.keys()], at = exam.sections?.(items)?.at;
    for (const { page, left, item } of gaps) {
      const slot = nodes.indexOf(item);
      if (slot < 0) continue;
      const section = items[slot].question?.section?.key;
      let from = -1, best = 0;
      for (let i = slot + 1; i < items.length; i++) {
        const candidate = items[i];
        if (candidate.layout?.page || candidate.question?.section?.key !== section || at && at[i] !== at[slot]) break;
        const height = heights.get(nodes[i]);
        if (height > best && height <= left - 2 && nodes[i].querySelector(".question-content")) {
          // A guided section fills by marks in order. Even a move within it
          // can push a question that fits two sections into the next one.
          if (at) {
            const order = [...items];
            order.splice(slot, 0, order.splice(i, 1)[0]);
            const after = exam.sections(order).at;
            if (at.some((index, j) => index !== after[j])) continue;
          }
          best = height;
          from = i;
        }
      }
      if (from < 0) continue;
      const accept = button(`Move Question ${from + 1} before ${slot + 1}`, () => {
        if (!moveQuestion(items, from, slot)) {
          suggestion.textContent = "The draft changed. Reopen the preview for a new suggestion.";
          return;
        }
        items.splice(slot, 0, items.splice(from, 1)[0]);
        // Render again so question numbers, figure references and answers agree.
        void selectView(view, true);
      });
      const dismiss = button("Keep order", () => {
        exam.dismissed = true;
        suggestion.hidden = true;
      });
      suggestion.replaceChildren(element("span", `Question ${from + 1} may fit on page ${page}. Check the subject order before moving it.`), accept, dismiss);
      suggestion.hidden = false;
      return;
    }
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
    const width = papers[exam.settings.paper][imposed && booklet.checked ? 1 : 0];
    const scale = (scroll.clientWidth - padding) / (width * 96 / 25.4);
    (imposed ?? paper).style.zoom = scale > .98 ? 1 : scale;
  }
  new ResizeObserver(() => { if (exam) fit(); }).observe(scroll);

  // Print shows the sheets alone, outside the dialog. Its title names the file.
  let pageTitle, printHost;
  addEventListener("beforeprint", () => {
    if (!exam || printHost) return;
    pageTitle = document.title;
    printHost = element("div", "", "exam-print");
    document.body.append(printHost);
    if (print.disabled || !paper.classList.contains("exam-paged") || editor?.open) {
      printHost.textContent = "Exam not ready to print. Close the editor and check the preview before printing.";
      return;
    }
    document.title = exam.title + (view === "guide" ? " - student guide" : view === "combined" ? " - teacher copy" : view === "scheme" ? " - mark scheme" : "");
    printHost.append(imposed ?? paper);
  });
  addEventListener("afterprint", () => {
    if (!printHost) return;
    if (printHost.contains(imposed ?? paper)) scroll.append(imposed ?? paper);
    printHost.remove();
    printHost = undefined;
    document.title = pageTitle;
  });

  function open(title, items, renderItem, settings, sections, targets) {
    exam = { decisions: new Map(), notes: new Map(), title: title || "Untitled exam", items: [...items], renderItem, settings, sections, targets };
    try { settings.school ??= localStorage.getItem(SCHOOL) ?? ""; } catch { settings.school ??= ""; }
    for (const [name, control] of Object.entries(controls)) control.value = settings[name];
    for (const tick of ticks) tick.checked = settings.fields.includes(tick.value);
    newPage.checked = settings.newPage;
    booklet.checked = Boolean(settings.booklet);
    showThresholds.checked = settings.boundaries;
    view = undefined;
    setExpanded(false);
    if (!dialog.open) dialog.showModal();
    void selectView("paper");
  }

  function close() {
    editor?.close();
    editor = undefined;
    checks = [];
    layout = evidence = null;
    arranging++;
    pageRule.textContent = "";
    clearLayout();
    images = undefined;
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
    if (exam && layout) updateQuality();
    const total = paper.querySelector(".exam-preview-total");
    if (exam && total) {
      total.textContent = totals(exam);
      const copy = imposed?.querySelector(".exam-preview-total");
      if (copy) copy.textContent = total.textContent;
    }
    // A multiple-choice question can get its mark late.
    if (exam && view === "scheme" && boundaries?.unmarked && exam.items.every(({ marks }) => hasMarks(marks))) void arrange();
  }
  return { open, close, refreshTotals };
}
