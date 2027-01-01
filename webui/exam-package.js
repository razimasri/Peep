// A single private download. Render the question and answer together from
// one reading, but never attach the answer to the student's document.
import { decodeRecording } from "./exam-audio.js";
import { insertImages } from "./exam-booklet.js";
import { examBoundaries, thresholdReader } from "./exam-boundaries.js";
import { editableFile, saveFile } from "./exam-files.js";
import { guidanceFor } from "./exam-guide.js";
import { inspectExam } from "./exam-preflight.js";
import { examFile } from "./exam-save.js";
import { tasksOf, taskLabel } from "./question-tasks.js";
import { listeningSampleRate, listeningWav } from "./exam-wav.js";
import { questionDemand } from "./statistics-demand.js";
import { aboutOf } from "./syllabus-tags.js";
import { button, element } from "./ui.js";
import { zipFiles } from "./zip-writer.js";

const bytes = async blob => new Uint8Array(await blob.arrayBuffer());
const nameOf = title => title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").slice(0, 54).replace(/[. ]+$/g, "").trim() || "Exam";

async function statistics(bank, entries, totals, exam, warnings) {
  const { rows, repeats } = await inspectExam(bank, entries);
  const tags = new Map();
  const ids = [...new Set(entries.map(({ item }) => Number(item.key.slice(6))).filter(Number.isSafeInteger))];
  for (const tag of await bank.examTopics(ids)) {
    if (!tags.has(tag.question)) tags.set(tag.question, []);
    tags.get(tag.question).push({ ...tag, topic: tag.topic && tag.code + " · " + tag.topic });
  }
  const tally = new Map(), topics = new Map(), sources = [];
  const add = (map, label) => map.set(label, (map.get(label) ?? 0) + 1);
  for (const [index, { item, evidence }] of entries.entries()) {
    const row = rows[index], tiers = new Set(evidence.question.entries.map(entry => entry.tier));
    const { difficulty, source } = questionDemand(evidence.detail, tiers.size === 1 ? [...tiers][0] : null, item.paths);
    const names = aboutOf(item, tags.get(Number(item.key.slice(6))) ?? [], "topic");
    for (const name of names.length ? names : ["Untagged"]) add(topics, name);
    add(tally, difficulty);
    const issues = [...row.alignment, row.proposed && "proposed answer link", row.assets && "check assets",
      row.references && "check figure references", row.fallback && "saved reading unavailable; current reading used",
      item.marks == null && "marks unknown", item.marks != null && row.marks != null && item.marks !== row.marks && "check marks"].filter(Boolean);
    if (issues.length) warnings.push(row.name + ": " + issues.join("; "));
    sources.push([row.name, item.source, item.paths.join(", "), "revision " + row.revision,
      (item.marks ?? "?") + " marks", difficulty + " (" + source + ")", ...names].filter(Boolean).join(" · "));
    for (const task of tasksOf(evidence.detail, item.paths)) sources.push("  Task clue: " + taskLabel(task));
  }
  for (const { a, b, kind } of repeats) warnings.push(`Q${a + 1} and Q${b + 1}: ${kind}`);
  const summary = map => [...map].map(([key, count]) => key + ": " + count).join("\n");
  return [exam.title, entries.length + " selections · " + totals(exam), "", "Difficulty by selection", summary(tally),
    "", "Main topics (including proposals; a selection can count under several topics)", summary(topics),
    "", "Sources and selected readings", ...sources, "", "Checks before use", ...warnings,
    "Check the paper and linked answers against the originals. Editable page breaks can differ from preview."].join("\n");
}

async function attachments(files, folder, bank, settings, signal) {
  const pages = await insertImages(bank, settings.inserts ?? [], new Map(), signal);
  for (const [i, { image, place }] of pages.entries()) {
    const response = await fetch(image.src, { signal });
    if (!response.ok) throw new Error("Could not read a reference page.");
    files[folder + "Inserts/" + String(i + 1).padStart(2, "0") + " - " + place + ".png"] = new Uint8Array(await response.arrayBuffer());
  }
  const clips = settings.audioClips;
  if (!clips?.length) return;
  const { documents } = await bank.lookupSources(clips.map(({ source }) => ({ sha256: source })));
  const audio = new OfflineAudioContext(2, 1, listeningSampleRate);
  files[folder + "Listening.wav"] = await bytes(await listeningWav(clips, source =>
    decodeRecording(documents.find(doc => doc.sha256 === source && doc.media_type?.startsWith("audio/")), bank, audio, () => signal.aborted)));
}

export async function exportPackage({ current, getVersions, bank, main, signal: parent, previewSection, settled, compose, totals }) {
  const dialog = element("dialog"), body = element("div", "", "dialog-body");
  const status = element("p", "Finding linked versions…"), cancel = button("Cancel", () => dialog.close());
  status.setAttribute("role", "status");
  dialog.setAttribute("aria-label", "Exam package");
  body.append(element("h2", "Exam package"), status, cancel);
  dialog.append(body);
  document.body.append(dialog);
  dialog.showModal();
  const run = new AbortController(), signal = run.signal;
  const stop = () => { run.abort(); dialog.close(); };
  parent.addEventListener("abort", stop, { once: true });
  dialog.onclose = () => { run.abort(); parent.removeEventListener("abort", stop); dialog.remove(); };
  const files = {}, summaries = [];
  const copy = element("article", "", "exam-preview-paper exam-copy");
  main.append(copy);
  try {
    let others;
    try { others = await getVersions?.() ?? []; }
    catch (error) {
      others = [];
      cancel.before(element("p", "Linked versions unavailable: " + error.message));
    }
    signal.throwIfAborted();
    status.textContent = others.length ? "Choose linked versions to include with the current exam." : "Current exam only.";
    const selection = element("div", "", "dialog-body");
    selection.append(element("strong", "Current: " + current.title));
    const options = others.map(exam => {
      const box = element("input"), label = element("label");
      box.type = "checkbox";
      box.checked = true;
      label.append(box, " " + exam.title);
      selection.append(label);
      return box;
    });
    selection.append(element("p", "Includes editable Word papers and mark schemes, teacher statistics and drafts, plus approved guidance where available. Keep the ZIP private.", "muted"));
    cancel.before(selection);
    await new Promise(resolve => {
      const create = button("Create ZIP", resolve);
      create.className = "primary";
      selection.append(create);
      signal.addEventListener("abort", resolve, { once: true });
    });
    signal.throwIfAborted();
    const versions = [current, ...others.filter((_, i) => options[i].checked)];
    selection.remove();
    for (const [index, exam] of versions.entries()) {
      signal.throwIfAborted();
      const { title, settings, items } = exam;
      if (!items.length) throw new Error(title + " has no questions.");
      const folder = String(index + 1).padStart(2, "0") + " - " + nameOf(title) + "/";
      const teacher = "Teacher/" + folder, student = "Student/" + folder;
      const questions = items.map((item, i) => previewSection(item, i, "paper"));
      const scheme = items.map((item, i) => previewSection(item, i, "scheme"));
      copy.replaceChildren(...questions.map(row => row.section), ...scheme.map(row => row.section));
      const warnings = [];
      let approved = 0;
      for (const [i, row] of questions.entries()) {
        signal.throwIfAborted();
        status.textContent = `${title} · Reading question ${i + 1} of ${items.length}…`;
        const item = row.item;
        const shown = await current.renderItem(item, row.entry, false, signal, i + 1, scheme[i].entry);
        signal.throwIfAborted();
        row.placeholder.remove();
        scheme[i].placeholder.remove();
        row.evidence = row.shown = shown;
        row.wordTables = shown.wordTables;
        if (scheme[i].entry.querySelector(".missing-asset")) throw new Error(title + ": cannot render the answer to Q" + (i + 1));
        if (exam.notes?.has(item)) {
          if (guidanceFor(exam.notes, item, shown)) approved++;
          else warnings.push(`Q${i + 1}: guidance no longer matches this reading and was omitted`);
        }
      }
      await settled(copy, signal);
      signal.throwIfAborted();
      const boundaries = settings.boundaries ? await examBoundaries(items, thresholdReader(bank)).catch(() => null) : null;
      const write = async (view, drawn, path) => {
        signal.throwIfAborted();
        status.textContent = title + " · Making " + path.split("/").at(-1) + "…";
        const cover = element("header", "", "exam-preview-cover");
        const sections = await compose(copy, cover, "docx", { exam, view, drawn, boundaries });
        files[path] = await bytes(await editableFile("docx", copy, cover, sections, settings, signal));
      };
      const report = await statistics(bank, questions, totals, exam, warnings);
      await write("paper", questions, student + "Question paper.docx");
      await write("scheme", scheme, teacher + "Mark scheme.docx");
      if (approved) await write("guide", questions, "Guidance/" + folder + "Student guide.docx");
      files[teacher + "Statistics.txt"] = report;
      files[teacher + "Draft.peep-exam.json"] = await bytes(examFile(title, items, settings));
      await attachments(files, student, bank, settings, signal);
      summaries.push(`${title}: ${items.length} selections · ${approved} approved notes · ${warnings.length} warnings`);
    }
    signal.throwIfAborted();
    const notice = "Keep the Teacher folder private. Share only the intended version. Guidance, when included, is separate from the test. Covers and inserts are separate page images. Use Print for booklet layout. Drafts need a library with the same source papers.";
    files["Read me.txt"] = [notice, "", ...summaries, "", "See each teacher statistics file for checks before use."].join("\n");
    status.textContent = "Packing the ZIP…";
    const zip = await zipFiles(files, "application/zip");
    signal.throwIfAborted();
    status.textContent = notice;
    const save = button("Download ZIP", () => { saveFile(zip, nameOf(current.title) + " - exam package", "zip"); dialog.close(); });
    save.className = "primary";
    cancel.before(...summaries.map(line => element("p", line)), save);
  } catch (error) {
    if (!signal.aborted) status.textContent = "Could not make the package. " + error.message;
  } finally {
    copy.remove();
    cancel.textContent = "Close";
  }
}
