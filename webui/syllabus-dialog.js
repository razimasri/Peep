// Review and save a syllabus reading (schema/ai-document, profile syllabus):
// check it, bind each source to its original PDF by SHA-256, show what will be
// saved, and save only when the person accepts. Nothing is sent anywhere.
import { digest, element } from "./ui.js";
import { importEntries } from "./peep-folders.js";
import { readSyllabusReading } from "./syllabus-projection.js";
import { publishSyllabusReading } from "./library-storage.js";

const $ = (id) => document.getElementById(id);
const years = ({ first, last }) => first === last ? String(first) : `${first}–${last}`;

// onSaved: called after a reading changed the library (the Catalogue refreshes).
export function installSyllabusDialog(currentBank, onSaved) {
  const dialog = $("syllabus-dialog");
  let text = "", plan = null, verified = {}, generation = 0;
  const say = (message) => { $("syllabus-status").textContent = message; };
  const ready = () => {
    const missing = plan ? plan.sources.filter((source) => !verified[source.key]) : [];
    $("syllabus-pdf-row").hidden = !plan || !missing.length;
    if (missing.length) $("syllabus-pdf-label").firstChild.textContent = `Choose ${missing.map((s) => s.filename).join(", ")} `;
    $("syllabus-accept").disabled = !plan || Boolean(missing.length) || !plan.nodes.length;
  };

  function reset() {
    text = ""; plan = null; verified = {}; generation++;
    $("syllabus-text").value = "";
    $("syllabus-file").value = "";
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
    const { identity, sources, nodes, kept, issues, producer } = plan;
    const review = $("syllabus-review");
    const list = (items) => { const ul = element("ul"); for (const item of items) ul.append(element("li", item)); return ul; };
    review.replaceChildren(
      element("h3", `${identity.board} ${identity.code} ${identity.title ?? ""} · ${years(identity)} · version ${identity.version}`),
      element("p", `${identity.qualification ?? "Qualification not stated"}${identity.published ? " · published " + identity.published : ""}. ` +
        `Read by ${producer.mode.replace("_", " ")}${producer.model ? " (" + producer.model + ")" : ", model unknown"}.`, "muted"),
      element("p", sources.map((s) => `${s.filename}: ${verified[s.key] ? "matches the original" : "original not checked yet"}`).join(" · ")),
    );
    const keptText = Object.entries(kept).map(([kind, count]) => `${count} ${kind.replaceAll("_", " ")}`).join(", ");
    review.append(element("p", `${nodes.length} syllabus node(s) will be saved.` +
      (keptText ? ` Kept in the reading only, not yet shown in Peep: ${keptText}.` : "") +
      (issues ? ` The reader recorded ${issues} issue(s).` : "")));
    if (warnings.length) {
      const details = element("details");
      details.open = true;
      details.append(element("summary", "Coverage and warnings"), list(warnings));
      review.append(details);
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
    text = $("syllabus-text").value.trim();
    plan = null; verified = {};
    $("syllabus-review").replaceChildren();
    ready();
    if (!text) { say("Paste or choose a reading first."); return; }
    const result = readSyllabusReading(text);
    if (!result.plan) { say("This reading cannot be saved. " + result.errors.slice(0, 8).join(" ") + (result.errors.length > 8 ? ` (${result.errors.length - 8} more)` : "")); return; }
    plan = result.plan;
    say("Looking for the syllabus PDF…");
    try { await findSources(bank, run); }
    catch (error) { if (run === generation) say("Could not search the import folder: " + error.message); }
    if (run !== generation) return;
    render(result.warnings);
    say(plan.sources.every((s) => verified[s.key]) ? "Check the content against the syllabus, then accept to save it." : "Choose the syllabus PDF this reading was made from.");
  }

  $("syllabus-file").onchange = async () => {
    const file = $("syllabus-file").files[0];
    if (!file) return;
    $("syllabus-text").value = await file.text();
    await check();
  };
  $("syllabus-check").onclick = check;
  // A changed reading must be checked again before it can be saved.
  $("syllabus-text").oninput = () => { if (plan) { plan = null; generation++; $("syllabus-review").replaceChildren(); say(""); ready(); } };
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
          `. ${summary.papers} question paper(s) in the library use this edition.`);
      plan = null;
      ready();
      if (!summary.already) onSaved?.();
    } catch (error) {
      say("Not saved. " + error.message);
      $("syllabus-accept").disabled = false;
    }
  };

  $("add-syllabus").onclick = () => {
    reset();
    dialog.showModal();
  };
  dialog.addEventListener("close", () => { generation++; });
}
