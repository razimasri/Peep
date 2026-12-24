// Review and save a syllabus reading (schema/ai-document, profile syllabus):
// check it, bind each source to its original PDF by SHA-256, show what will be
// saved, and save only when the person accepts. A reading can come from the
// default AI endpoint (syllabus-ai.js); only then are the chosen pages sent.
import { digest, element } from "./ui.js";
import { defaultEndpoint, isLocalUrl } from "./llm-endpoints.js";
import { SCHEMA_URL, describeSource, instructions, loadContract, parsePages, readInBatches } from "./syllabus-ai.js";
import { importEntries } from "./peep-folders.js";
import { readSyllabusReading } from "./syllabus-projection.js";
import { publishSyllabusReading } from "./library-storage.js";

const $ = (id) => document.getElementById(id);
const years = ({ first, last }) => first === last ? String(first) : `${first}–${last}`;

// onSaved: called after a reading changed the library (the Catalogue refreshes).
export function installSyllabusDialog(currentBank, onSaved) {
  const dialog = $("syllabus-dialog");
  let text = "", plan = null, verified = {}, generation = 0;
  // The syllabus PDF chosen for an AI reading, its manifest entry, and a running request.
  let sourceFile = null, source = null, controller = null;
  $("syllabus-schema-link").href = SCHEMA_URL;
  const say = (message) => { $("syllabus-status").textContent = message; };
  const ready = () => {
    const missing = plan ? plan.sources.filter((source) => !verified[source.key]) : [];
    $("syllabus-pdf-row").hidden = !plan || !missing.length;
    if (missing.length) $("syllabus-pdf-label").firstChild.textContent = `Choose ${missing.map((s) => s.filename).join(", ")} `;
    $("syllabus-accept").disabled = !plan || Boolean(missing.length) ||
      !(plan.nodes.length || plan.makeup.components.length || plan.makeup.routes.length || plan.makeup.other.length);
  };

  function reset() {
    text = ""; plan = null; verified = {}; generation++;
    $("syllabus-file").value = "";
    $("syllabus-source").value = "";
    $("syllabus-source-status").textContent = "";
    sourceFile = null; source = null;
    keep(null);
    $("syllabus-review").replaceChildren();
    aiReady();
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
    const list = (items) => { const ul = element("ul"); for (const item of items) ul.append(element("li", item)); return ul; };
    review.replaceChildren(
      element("h3", `${identity.board} ${identity.code} ${identity.title ?? ""} · ${years(identity)} · version ${identity.version}`),
      element("p", `${identity.qualification ?? "Qualification not stated"}${identity.published ? " · published " + identity.published : ""}. ` +
        `Read by ${producer.mode.replace("_", " ")}${producer.model ? " (" + producer.model + ")" : ", model unknown"}.`, "muted"),
      element("p", sources.map((s) => `${s.filename}: ${verified[s.key] ? "matches the original" : "original not checked yet"}`).join(" · ")),
    );
    review.append(element("p", `Will be saved: ${nodes.length} syllabus node(s), ${makeup.components.length} paper(s), ${makeup.routes.length} entry route(s), ` +
      `${makeup.weightings.length} weighting(s) and ${makeup.other.length} other item(s).` +
      (issues ? ` The reader recorded ${issues} issue(s).` : "")));
    if (warnings.length) {
      const details = element("details");
      details.open = true;
      details.append(element("summary", "Coverage and warnings"), list(warnings));
      review.append(details);
    }
    // Exam make-up as it will be saved, for checking against the assessment pages.
    const percent = (code, objective) => makeup.weightings.find((w) => w.code === code && w.objective === objective)?.percentage;
    const objectives = nodes.filter((node) => node.kind === "assessment_objective");
    if (makeup.components.length || makeup.routes.length) {
      const block = element("details");
      block.open = true;
      block.append(element("summary", "Papers, routes and weightings to save"));
      if (makeup.components.length) {
        const table = element("table"), head = element("tr");
        for (const name of ["Paper", "Type", "Time", "Marks", "Questions", "Content", "Grades", "Share", ...objectives.map((o) => o.label ?? o.title)])
          { const th = element("th", name); th.scope = "col"; head.append(th); }
        table.append(head);
        for (const paper of makeup.components) {
          const row = element("tr"), name = element("th", `${paper.label ?? "Paper " + paper.code} ${paper.title}`); name.scope = "row";
          const show = (value, unit = "") => value == null || value === "" ? "not given" : value + unit;
          row.append(name, ...[show(paper.method?.replaceAll("_", " ")), show(paper.duration, " min"), show(paper.marks),
            paper.questionCount == null && !paper.questionFormat ? "not given" : [paper.questionCount, paper.questionFormat].filter((v) => v != null).join(" "),
            paper.sets.join(" + ") || "not given", show(paper.gradeRange), show(percent(paper.code, null), "%"),
            ...objectives.map((o) => show(percent(paper.code, o.key), "%"))].map((text) => element("td", text)));
          table.append(row);
        }
        const scroll = element("div", "", "table-scroll"); scroll.append(table); block.append(scroll);
      }
      const overall = objectives.filter((o) => percent(null, o.key) != null).map((o) => `${o.label ?? o.title} ${percent(null, o.key)}%`);
      if (overall.length) block.append(element("p", `Assessment objectives in the whole qualification: ${overall.join(", ")}.`));
      for (const route of makeup.routes) {
        const groups = new Map();
        for (const member of route.members) groups.set(member.group, [...(groups.get(member.group) ?? []), "Paper " + member.code]);
        const papers = [...groups].map(([group, list]) => group ? `one of ${list.join(" or ")}` : list.join(", ")).join(", ");
        block.append(element("p", `Route: ${route.title}${route.gradeRange ? " (grades " + route.gradeRange + ")" : ""}. Papers: ${papers || "none named"}.`));
      }
      review.append(block);
    }
    // Content with no table of its own, kept under its own label for later.
    if (makeup.other.length) {
      const block = element("details");
      const categories = new Map();
      for (const item of makeup.other) categories.set(item.category, [...(categories.get(item.category) ?? []), item]);
      block.append(element("summary", `Other content to save (${makeup.other.length}), kept for later reconciliation`));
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
      const notes = [node.kind.replaceAll("_", " "), node.tier].filter(Boolean).join(" · ");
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

  async function check() {
    const bank = currentBank();
    const run = ++generation;
    plan = null; verified = {};
    $("syllabus-review").replaceChildren();
    ready();
    if (!text) { say("Choose a reading first."); return; }
    const result = readSyllabusReading(text);
    if (!result.plan) { say("This reading cannot be saved. " + result.errors.slice(0, 8).join(" ") + (result.errors.length > 8 ? ` (${result.errors.length - 8} more)` : "")); return; }
    plan = result.plan;
    say("Looking for the syllabus PDF…");
    // The PDF chosen above for the AI reading is already identified.
    for (const s of plan.sources) if (source && s.sha256 === source.sha256) verified[s.key] = s.sha256;
    try { await findSources(bank, run); }
    catch (error) { if (run === generation) say("Could not search the import folder: " + error.message); }
    if (run !== generation) return;
    render(result.warnings);
    say(plan.sources.every((s) => verified[s.key]) ? "Check the content against the syllabus, then accept to save it." : "Choose the syllabus PDF this reading was made from.");
  }

  $("syllabus-file").onchange = async () => {
    const file = $("syllabus-file").files[0];
    if (!file) return;
    text = (await file.text()).trim();
    await check();
  };
  $("syllabus-pdf").onchange = async () => {
    const file = $("syllabus-pdf").files[0];
    $("syllabus-pdf").value = "";
    if (!file || !plan) return;
    const hash = await digest(file);
    const source = plan.sources.find((s) => s.sha256 === hash);
    if (!source) { say(`${file.name} is not the PDF this reading was made from (its SHA-256 differs).`); return; }
    verified[source.key] = hash;
    render(readSyllabusReading(text).warnings);
    say("Check the content against the syllabus, then accept to save it.");
  };
  $("syllabus-accept").onclick = async () => {
    const bank = currentBank();
    if (!plan || !bank) return;
    $("syllabus-accept").disabled = true;
    say("Saving…");
    try {
      const summary = await publishSyllabusReading(bank, text, verified);
      const edition = `${summary.identity.code} ${years(summary.identity)} version ${summary.identity.version}`;
      say(summary.already ? `This reading is already saved in the library (${edition}).`
        : `Saved to ${summary.newEdition ? "a new edition, " : ""}${edition}: ${summary.added} node(s) added, ${summary.updated} updated` +
          (summary.untouched ? `, ${summary.untouched} from earlier readings kept` : "") +
          `; ${summary.makeup.components} paper(s), ${summary.makeup.routes} route(s), ${summary.makeup.weightings} weighting(s), ${summary.makeup.other} other item(s)` +
          (summary.makeup.unplaced ? ` (${summary.makeup.unplaced} weighting(s) name a paper or objective not saved yet, so they were left out)` : "") +
          `. ${summary.papers} question paper(s) in the library use this edition.`);
      plan = null;
      ready();
      if (!summary.already) onSaved?.();
    } catch (error) {
      say("Not saved. " + error.message);
      $("syllabus-accept").disabled = false;
    }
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
    $("syllabus-copy").disabled = !source;
    $("syllabus-read").disabled = !source || !endpoint?.model || Boolean(controller);
    $("syllabus-stop").hidden = !controller;
  }

  $("syllabus-source").onchange = async () => {
    const file = $("syllabus-source").files[0];
    sourceFile = null; source = null; aiReady();
    if (!file) return;
    const status = $("syllabus-source-status");
    status.textContent = "Reading the PDF…";
    try {
      source = await describeSource(file);
      sourceFile = file;
      status.textContent = `${source.page_count} pages · SHA-256 ${source.sha256.slice(0, 12)}…`;
    } catch (error) { status.textContent = "Could not read this PDF. " + error.message; }
    aiReady();
  };

  $("syllabus-copy").onclick = async () => {
    if (!source) return;
    try {
      const text = instructions(await loadContract(), source);
      try {
        await navigator.clipboard.writeText(text);
        say("Instructions copied. Paste them into the AI with the PDF attached, save its reply as a .json file and choose it below.");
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
    plan = null; $("syllabus-review").replaceChildren(); ready(); aiReady();
    try {
      const result = await readInBatches(endpoint, {
        file: sourceFile, source, pages, images: $("syllabus-images").checked, signal: controller.signal,
        onProgress: ({ label, done, total, characters }) => {
          if (run === generation && label) say(`Reading ${label} (${done} of ${total} pages done)` + (characters ? ` · ${characters.toLocaleString()} characters` : "") + "…");
        },
      });
      if (run !== generation) return;
      controller = null; aiReady();
      text = result.text;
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
