// Add a syllabus from its PDF and a reading of it (schema/ai-document, profile
// syllabus), chosen in either order or together. With only a PDF the dialog
// offers ways to get a reading; with a reading it binds each source to its PDF by
// SHA-256, asks the person to confirm the edition (suggesting what the guide does
// not print), shows what will be saved, and saves only when they accept. Pages are
// sent to the default AI endpoint (syllabus-ai.js) only when asked.
import { digest, element, syllabusLabel } from "./ui.js";
import { defaultEndpoint, isLocalUrl } from "./llm-endpoints.js";
import { SCHEMA_URL, describeSource, instructions, loadContract, parsePages, readInBatches } from "./syllabus-ai.js";
import { importEntries } from "./peep-folders.js";
import { objectiveGroups, paperName, paperTitle, readSyllabusReading, shareText } from "./syllabus-projection.js";
import { publishSyllabusReading } from "./library-storage.js";

const $ = (id) => document.getElementById(id);
const years = ({ first, last }) => last == null ? `from ${first}` : first === last ? String(first) : `${first}–${last}`;

// onSaved: called after a reading changed the library (the Syllabuses page reads it again).
export function installSyllabusDialog(currentBank, onSaved) {
  const dialog = $("syllabus-dialog");
  let text = "", readingName = "", plan = null, verified = {}, generation = 0;
  // The library's syllabuses, the person's edition once they change it, and what
  // that edition still lacks.
  let known = [], confirmed = null, problems = [], saved = false;
  // The chosen PDFs ({ file, source }), the one an AI would read, and a running request.
  let pdfs = [], sourceFile = null, source = null, controller = null;
  const fields = [...$("syllabus-edition").querySelectorAll("[data-identity]")];
  $("syllabus-schema-link").href = SCHEMA_URL;
  const say = (message) => { $("syllabus-status").textContent = message; };
  const busy = (on) => { $("syllabus-progress").hidden = !on; };
  const unmatched = () => plan ? plan.sources.filter((s) => !verified[s.key]) : [];
  const content = () => plan.nodes.length || plan.makeup.components.length || plan.makeup.routes.length || plan.makeup.other.length;
  // The buttons and the one thing to do next.
  function ready() {
    $("syllabus-accept").disabled = !plan || saved || Boolean(unmatched().length) || Boolean(problems.length) || !content();
    $("syllabus-edition").hidden = !plan;
    $("syllabus-chosen").textContent = [...pdfs.map(({ source: s }) => `${s.filename} (${s.page_count} pages)`), readingName].filter(Boolean).join(" · ");
    aiReady();
  }
  function next() {
    if (!plan) return;
    const missing = unmatched();
    say(!content() ? "This reading holds nothing that can be saved."
      : missing.length ? `Also choose the PDF this reading was made from: ${missing.map((s) => s.filename).join(", ")}.` +
        (pdfs.length ? " The PDF chosen is a different file or version." : "")
      : problems.length ? problems.join(" ")
      : "Check the edition and the content, then save.");
  }

  function reset() {
    text = ""; readingName = ""; plan = null; verified = {}; confirmed = null; problems = []; saved = false; generation++;
    pdfs = []; sourceFile = null; source = null;
    $("syllabus-files").value = "";
    keep(null);
    $("syllabus-review").replaceChildren();
    say("");
    ready();
  }

  // An original in the import folder (or the bank's own PDF list) with the
  // source's filename, confirmed by its hash. Otherwise the person chooses it.
  async function findSources(bank, run) {
    for (const source of plan.sources) {
      const candidates = bank.pdfs.filter((file) => file.name === source.filename);
      if (bank.handle) for await (const { file } of importEntries(bank)) if (file.name === source.filename) candidates.push(file);
      for (const file of candidates) {
        if (run !== generation) return;
        if (await digest(file) === source.sha256) { verified[source.key] = source.sha256; break; }
      }
    }
  }

  function render(warnings) {
    const { identity, sources, nodes, makeup, issues, producer } = plan;
    const review = $("syllabus-review");
    // The entries of a list are read in the text of what they belong to.
    const other = makeup.other.filter((item) => item.category !== "item");
    const list = (items) => { const ul = element("ul"); for (const item of items) ul.append(element("li", item)); return ul; };
    review.replaceChildren(
      element("h3", "Check what will be saved"),
      element("p", (identity.published ? `The guide says: ${identity.published}. ` : "") + `Read by ${producer.mode.replace("_", " ")}${producer.model ? " (" + producer.model + ")" : ", model unknown"}.`, "muted"),
      element("p", sources.map((s) => `${s.filename}: ${verified[s.key] ? "matches the original" : "original not checked yet"}`).join(" · ")),
    );
    review.append(element("p", `Will be saved: ${nodes.length} syllabus node(s), ${makeup.components.length} paper(s), ${makeup.routes.length} entry route(s), ` +
      `${makeup.weightings.length} weighting(s), ${other.length} other item(s) and ${makeup.relations.length} link(s) between them.` +
      (plan.tracks.length ? ` Levels: ${plan.tracks.map((track) => `${track.label} (${track.sets.join(" + ")})`).join(", ")}.` : "") +
      (issues ? ` The reader recorded ${issues} issue(s).` : "")));
    if (warnings.length) {
      const details = element("details");
      details.open = true;
      details.append(element("summary", "Coverage and warnings"), list(warnings));
      review.append(details);
    }
    // Exam make-up as it will be saved, for checking against the assessment pages.
    const percent = (code, key) => shareText(makeup.weightings.filter((w) => w.code === code), key, (route) => makeup.routes.find((r) => r.key === route)?.title);
    const byKey = new Map(nodes.map((node) => [node.key, node]));
    const groups = objectiveGroups(makeup.weightings, (key) => byKey.get(key)?.label ?? byKey.get(key)?.title ?? key);
    if (makeup.components.length || makeup.routes.length) {
      const block = element("details");
      block.open = true;
      block.append(element("summary", "Papers, routes and weightings to save"));
      if (makeup.components.length) {
        const table = element("table"), head = element("tr");
        for (const name of ["Paper", "Code", "Type", "Time", "Marks", "Questions", "Content", "Grades", "Share", ...groups.map((group) => group.label)])
          { const th = element("th", name); th.scope = "col"; head.append(th); }
        table.append(head);
        for (const paper of makeup.components) {
          const row = element("tr"), name = element("th", paperTitle(paper)); name.scope = "row";
          const show = (value, unit = "") => value == null || value === "" ? "not given" : value + unit;
          row.append(name, ...[paper.code, show(paper.method?.replaceAll("_", " ")), show(paper.duration, " min"), show(paper.marks),
            paper.questionCount == null && !paper.questionFormat ? "not given" : [paper.questionCount, paper.questionFormat].filter((v) => v != null).join(" "),
            paper.sets.join(" + ") || "not given", show(paper.gradeRange), show(percent(paper.code, "")),
            ...groups.map((group) => show(percent(paper.code, group.key)))].map((text) => element("td", text)));
          table.append(row);
        }
        const scroll = element("div", "", "table-scroll"); scroll.append(table); block.append(scroll);
      }
      const overall = groups.filter((group) => percent(null, group.key) != null).map((group) => `${group.label} ${percent(null, group.key)}`);
      if (overall.length) block.append(element("p", `Assessment objectives in the whole qualification: ${overall.join(", ")}.`));
      for (const route of makeup.routes) {
        const groups = new Map();
        for (const member of route.members) groups.set(member.group, [...(groups.get(member.group) ?? []), paperName(member.code)]);
        const papers = [...groups].map(([group, list]) => group ? `one of ${list.join(" or ")}` : list.join(", ")).join(", ");
        block.append(element("p", `Route: ${route.title}${route.gradeRange ? " (grades " + route.gradeRange + ")" : ""}. Papers: ${papers || "none named"}.`));
      }
      review.append(block);
    }
    // Content with no table of its own, kept under its own label for later.
    if (other.length) {
      const block = element("details");
      const categories = new Map();
      for (const item of other) categories.set(item.category, [...(categories.get(item.category) ?? []), item]);
      block.append(element("summary", `Other content to save (${other.length}), kept for later reconciliation`));
      for (const [category, items] of categories) {
        const line = element("li");
        line.append(element("strong", `${category.replaceAll("_", " ")} (${items.length})`), " " + items.slice(0, 6).map((item) => item.title).join("; ") + (items.length > 6 ? "; …" : ""));
        const why = items.find((item) => item.reason)?.reason;
        if (why) line.append(element("span", " " + why, "muted"));
        block.append(line);
      }
      review.append(block);
    }
    // The tree as it will be saved, for checking against the syllabus.
    const tree = element("details");
    tree.append(element("summary", "Syllabus content to save"));
    const root = element("ul", "", "syllabus-tree");
    const lists = new Map([[null, root]]);
    for (const node of nodes) {
      const item = element("li");
      item.append(element("strong", [node.label, node.title].filter(Boolean).join(" ") || "Untitled"));
      const notes = [node.kind.replaceAll("_", " "), node.sets.join(" + ")].filter(Boolean).join(" · ");
      item.append(element("span", " " + notes, "muted"));
      if (node.text && node.text !== node.title) item.append(element("div", node.text));
      lists.get(node.parentLocal ?? null).append(item);
      const children = element("ul");
      item.append(children);
      lists.set(node.localId, children);
    }
    for (const ul of lists.values()) if (!ul.children.length && ul !== root) ul.remove();
    tree.append(root);
    review.append(tree);
    ready();
  }

  function fillEdition({ values, notes }) {
    for (const input of fields) {
      input.value = values[input.dataset.identity] ?? "";
      input.nextElementSibling.textContent = notes[input.dataset.identity] ?? "";
    }
    $("syllabus-edition-note").textContent = Object.keys(notes).length
      ? "Values with a note are not printed in the guide, or differ from it. What you confirm is recorded beside the reading, which stays as it is."
      : "All of this comes from the reading.";
  }
  const edition = () => Object.fromEntries(fields.map((input) => [input.dataset.identity,
    input.type === "number" ? (input.value === "" ? null : Number(input.value)) : input.value.trim()]));

  async function check() {
    const bank = currentBank();
    const run = ++generation;
    plan = null; verified = {}; confirmed = null; saved = false;
    $("syllabus-review").replaceChildren();
    ready();
    if (!text) return;
    try { known = await bank.syllabusList(); } catch { known = []; }
    if (run !== generation) return;
    const result = readSyllabusReading(text, { known });
    if (!result.plan) { say("This reading cannot be used. " + result.errors.slice(0, 8).join(" ") + (result.errors.length > 8 ? ` (${result.errors.length - 8} more)` : "")); return; }
    plan = result.plan; problems = result.problems;
    fillEdition(result.suggested);
    say("Looking for the syllabus PDF…");
    busy(true);
    match();
    let searchError = "";
    try { if (unmatched().length) await findSources(bank, run); }
    catch (error) { searchError = "Could not search the import folder: " + error.message + " "; }
    if (run !== generation) return;
    busy(false);
    render(result.warnings);
    next();
    if (searchError && unmatched().length) say(searchError + $("syllabus-status").textContent);
  }
  // PDFs chosen here are already identified by their hash.
  function match() {
    for (const s of plan?.sources ?? []) if (pdfs.some((pdf) => pdf.source.sha256 === s.sha256)) verified[s.key] = s.sha256;
  }

  // The board decides how papers are coded, so the plan is made again.
  for (const input of fields) input.onchange = () => {
    if (!plan) return;
    confirmed = edition();
    const result = readSyllabusReading(text, { confirmed, known });
    plan = result.plan; problems = result.problems; saved = false;
    render(result.warnings);
    next();
  };

  $("syllabus-files").onchange = async () => {
    const files = [...$("syllabus-files").files];
    // The same file can be chosen again, and the PDF and reading one after the other.
    $("syllabus-files").value = "";
    if (!files.length || controller) return;
    const run = ++generation;
    const reading = files.find((file) => /\.json$/i.test(file.name));
    const problemsFound = [];
    say("Reading the files…");
    for (const file of files.filter((f) => /\.pdf$/i.test(f.name))) {
      try {
        const described = await describeSource(file);
        if (run !== generation) return;
        pdfs = [...pdfs.filter((pdf) => pdf.source.sha256 !== described.sha256), { file, source: described }];
        sourceFile = file; source = described;
      } catch (error) { problemsFound.push(`Could not read ${file.name}. ${error.message}`); }
    }
    if (reading) {
      const content = (await reading.text()).trim();
      if (run !== generation) return;
      text = content; readingName = reading.name;
      keep(null);
      await check();
    } else if (plan) {
      match();
      render(readSyllabusReading(text, { confirmed: edition(), known }).warnings);
      next();
    } else { ready(); say(source ? "Now get a reading of this PDF, or choose one you already have." : ""); }
    if (problemsFound.length) say([...problemsFound, $("syllabus-status").textContent].join(" "));
  };
  $("syllabus-accept").onclick = async () => {
    const bank = currentBank();
    if (!plan || !bank) return;
    $("syllabus-accept").disabled = true;
    say("Saving to the library…");
    busy(true);
    try {
      const summary = await publishSyllabusReading(bank, text, verified, edition(),
        (attempt) => say(`Saving to the library… another save came first, so this one is waiting its turn (try ${attempt + 1}).`));
      const name = `${syllabusLabel(summary.identity.board, summary.identity.code, summary.identity.title)}, ${years(summary.identity)}, version ${summary.identity.version}`;
      say(summary.already ? `This reading is already saved in the library (${name}).`
        : `Saved ${summary.newEdition ? "as a new edition" : "into the edition"}: ${name}. ${summary.added} node(s) added, ${summary.updated} updated` +
          (summary.untouched ? `, ${summary.untouched} from earlier readings kept` : "") +
          `; ${summary.makeup.components} paper(s), ${summary.makeup.routes} route(s), ${summary.makeup.weightings} weighting(s), ${summary.makeup.other} other item(s), ${summary.makeup.links} link(s)` +
          (summary.makeup.unplaced ? ` (${summary.makeup.unplaced} weighting(s) name a paper or objective not saved yet, so they were left out)` : "") +
          `. ${summary.papers ? `${summary.papers} paper(s) in the library fall under this edition` : "No paper in the library falls in its years yet"}.`);
      saved = true;
      ready();
      if (!summary.already) onSaved?.();
    } catch (error) {
      say("Not saved. " + error.message);
      $("syllabus-accept").disabled = false;
    } finally { busy(false); }
  };

  // The default endpoint, as Suko uses it; reading needs a model and a PDF.
  function aiReady() {
    const endpoint = defaultEndpoint();
    const line = $("syllabus-endpoint");
    if (!endpoint) line.textContent = "To read here instead, add an AI endpoint in Settings → AI endpoints.";
    else if (!endpoint.model) line.textContent = `To read here instead, choose a model for “${endpoint.name}” in Settings → AI endpoints.`;
    else line.textContent = `Or read here with ${endpoint.model} on ${new URL(endpoint.baseUrl).host}.` +
      (isLocalUrl(endpoint.baseUrl) ? "" : " Reading sends the chosen pages to that server.");
    $("syllabus-endpoint-form").hidden = !endpoint?.model;
    $("syllabus-get").hidden = !source || Boolean(plan);
    $("syllabus-files").disabled = Boolean(controller);
    $("syllabus-read").disabled = !source || !endpoint?.model || Boolean(controller);
    $("syllabus-stop").hidden = !controller;
  }

  $("syllabus-copy").onclick = async () => {
    if (!source) return;
    try {
      const text = instructions(await loadContract(), source);
      try {
        await navigator.clipboard.writeText(text);
        say("Instructions copied. Paste them into the AI with the PDF attached, save its reply as a .json file and choose it above.");
      } catch {
        const link = element("a");
        link.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
        link.download = source.filename.replace(/\.pdf$/i, "") + "-instructions.txt";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 0);
        say("The clipboard is unavailable, so the instructions were downloaded as a text file.");
      }
    } catch (error) { say("Could not prepare the instructions. " + error.message); }
  };

  $("syllabus-read").onclick = async () => {
    const endpoint = defaultEndpoint();
    if (!source || !endpoint?.model) return;
    let pages;
    try { pages = parsePages($("syllabus-pages").value, source.page_count); }
    catch (error) { say(error.message); return; }
    controller = new AbortController();
    const run = ++generation;
    plan = null; $("syllabus-review").replaceChildren(); ready();
    try {
      const result = await readInBatches(endpoint, {
        file: sourceFile, source, pages, images: $("syllabus-images").checked, signal: controller.signal,
        onProgress: ({ label, done, total, characters }) => {
          if (run === generation && label) say(`Reading ${label} (${done} of ${total} pages done)` + (characters ? ` · ${characters.toLocaleString()} characters` : "") + "…");
        },
      });
      if (run !== generation) return;
      controller = null; aiReady();
      text = result.text; readingName = "AI reading";
      keep(result.text);
      await check();
      if (result.failed.length && plan) say(`Read ${result.nodes} entries. Pages ${result.failed.join(", ")} could not be read; they are recorded as failed in the coverage. ` + $("syllabus-status").textContent);
    } catch (error) {
      if (run === generation) say("The AI reading did not finish. " + error.message);
    } finally {
      controller = null; aiReady();
    }
  };
  // A finished AI reading can be kept as a file, so a long run is not lost if
  // it fails a check; it can be chosen again as a reading file.
  function keep(json) {
    const link = $("syllabus-download-link");
    if (link.href) URL.revokeObjectURL(link.href);
    link.removeAttribute("href");
    $("syllabus-download").hidden = !json;
    if (!json) return;
    link.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    link.download = source.filename.replace(/\.pdf$/i, "") + "-reading.json";
  }
  $("syllabus-stop").onclick = () => controller?.abort();

  $("add-syllabus").onclick = () => {
    reset();
    dialog.showModal();
  };
  dialog.addEventListener("close", () => { generation++; controller?.abort(); });
}
