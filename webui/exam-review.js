// A check here is about one rendered item in this exam preview. It is not
// a question_check, which would approve the entire revision across the bank.
import { originalSnapshot } from "./bank-files.js";
import { samePage, singleRegion } from "./spatial.js";
import { button, digest, element } from "./ui.js";

export function openPrintChecks(report, documentName, print, review) {
  const dialog = element("dialog", "", "exam-review exam-preflight");
  dialog.setAttribute("aria-label", "Exam quality and print checks");
  const head = element("header", "", "panel-header"), body = element("div", "", "dialog-body");
  const back = button("Back to preview", () => dialog.close());
  head.append(element("h2", "Exam quality · " + report.score), back);
  const list = element("ul");
  for (const { title, issues } of report.results) {
    const row = element("li");
    row.append(element("strong", (issues.length ? "Review · " : "Passed · ") + title, issues.length ? "needs-attention" : ""));
    for (const message of issues) row.append(element("p", message));
    list.append(row);
  }
  const actions = element("div", "", "actions");
  if (review) actions.append(button("Check equations and diagrams…", () => { dialog.close(); review(); }));
  if (print) {
    const proceed = button("Print or save as PDF", () => { dialog.close(); print(); });
    proceed.className = "primary";
    actions.append(proceed);
  }
  body.append(element("p", documentName + ". One point per applicable check without a warning. This is a readiness checklist, not a grade. Compare answers with the original mark schemes before use.", "muted"),
    list, actions);
  dialog.append(head, body);
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

function crops(block) {
  const regions = [];
  for (const region of [...block?.regions ?? [], ...(block?.components ?? []).filter(c => c.kind === "label").map(c => c.region)]) {
    if (!singleRegion({ regions: [region] })) continue;
    const page = regions.find(other => samePage(other, region));
    if (!page) regions.push({ ...region, box: [...region.box] });
    else page.box = page.box.map((v, i) => (i < 2 ? Math.min : Math.max)(v, region.box[i]));
  }
  return regions;
}

// Use the actual exam rendering, including selected parts and figure labels.
// Table cell formulas share the surrounding table's original region.
export async function reviewItems(sections) {
  return Promise.all(sections.flatMap(({ entry, item, evidence }, index) => {
    if (!evidence) return [];
    const { blocks, question, chosen } = evidence;
    const seen = new Map();
    return [...entry.querySelectorAll(".math[data-latex], figure[data-source-block], [data-review-equation]")].map(async node => {
      const id = node.closest("[data-source-block]")?.dataset.sourceBlock;
      const block = blocks.get(Number(id)) ?? blocks.get(id);
      const kind = node.matches("figure") && block?.kind !== "equation" ? "Diagram" : "Equation";
      const ordinal = seen.get(id) ?? 0;
      seen.set(id, ordinal + 1);
      const regions = crops(block), revision = chosen?.revision ?? question.revision;
      // Do not key by exam position, transient blob URLs or MathJax's SVG IDs.
      // Changed readings, human corrections, artwork or labels need a new check.
      let key = Symbol();
      if (block && regions.length && revision != null && question.original &&
          !node.querySelector("figcaption, .math-unavailable") && !node.matches(".math-unavailable")) {
        try {
          const images = [];
          for (const image of node.querySelectorAll("img, image")) {
            const url = image.getAttribute("src") ?? image.getAttribute("href");
            if (!url?.startsWith("blob:") && !url?.startsWith("data:")) throw new Error("Missing artwork.");
            images.push(await digest(await (await fetch(url)).arrayBuffer()));
          }
          const identity = ["exam-review-1", question.original, revision, chosen?.kind, chosen?.ids, block,
            block.components?.map(c => blocks.get(c.block_id)), kind, ordinal, node.dataset.latex, node.textContent, images];
          key = await digest(new TextEncoder().encode(JSON.stringify(identity)));
        } catch { /* This item can be checked for this preview only. */ }
      }
      return { key, kind, number: index + 1, original: question.original, source: item.source, content: node.cloneNode(true), regions };
    });
  }));
}

export function openReview(bank, entries, decisions, changed, store) {
  const dialog = element("dialog", "", "exam-review"), head = element("header", "", "panel-header");
  dialog.setAttribute("aria-label", "Check equations and diagrams");
  head.append(element("h2", "Check equations and diagrams"), button("Close", () => dialog.close()));
  const body = element("div", "", "dialog-body"), position = element("select"), status = element("p", "", "muted");
  position.setAttribute("aria-label", "Item to check");
  status.setAttribute("role", "status");
  const comparison = element("div", "", "review-panes"), original = element("div"), rendered = element("div", "", "question-content");
  for (const [label, pane] of [["Original PDF", original], ["In this exam", rendered]]) {
    const column = element("section");
    column.append(element("h3", label), pane);
    comparison.append(column);
  }
  let index = Math.max(0, entries.findIndex(entry => decisions.get(entry.key) !== "Confirmed")), sequence = 0;
  const actions = element("div", "", "actions");
  const back = button("Previous", () => show(index - 1)), skip = button("Skip", () => advance());
  const yes = button("Looks right", () => decide("Confirmed")), no = button("Needs attention", () => decide("Needs attention"));
  yes.className = "primary";
  actions.append(back, skip, no, yes);
  const caption = element("p", "", "muted");
  const saved = element("p", "", "muted");
  saved.setAttribute("role", "status");
  body.append(position, caption, comparison, status, actions, saved,
    element("p", "Check notation, signs, labels and scale. Checks apply only to unchanged items. They do not approve or edit the source question.", "muted"));
  dialog.append(head, body);
  const label = (entry, i) => `${i + 1} of ${entries.length} · Question ${entry.number} · ${entry.kind} · ${decisions.get(entry.key) ?? "Unchecked"}`;
  entries.forEach((entry, i) => position.add(new Option(label(entry, i), i)));
  position.onchange = () => show(position.selectedIndex);
  let saving = 0;
  async function decide(value) {
    const key = entries[index].key, edit = ++saving;
    decisions.set(key, value);
    entries.forEach((entry, i) => { if (entry.key === key) position.options[i].text = label(entry, i); });
    changed();
    advance();
    if (!store?.authoringReady || typeof key !== "string") {
      saved.textContent = "This check lasts only for this preview.";
      return;
    }
    saved.textContent = "Saving check…";
    store.change(state => { state.verifications[key] = value; });
    await store.flush();
    if (edit === saving) saved.textContent = store.failed ? store.note || "Check not saved." : "Check saved in this library.";
  }
  function advance() {
    const next = entries.findIndex((entry, i) => i > index && decisions.get(entry.key) !== "Confirmed");
    if (next >= 0) return show(next);
    sequence++;
    comparison.hidden = actions.hidden = true;
    position.selectedIndex = -1;
    const pending = entries.filter(entry => !decisions.has(entry.key));
    const flagged = entries.filter(entry => decisions.get(entry.key) === "Needs attention");
    caption.textContent = `${entries.length - pending.length - flagged.length} confirmed · ${pending.length} unchecked · ${flagged.length} need attention`;
    status.textContent = flagged.length ? "Check or replace questions " + [...new Set(flagged.map(entry => entry.number))].join(", ") + " before printing." : "";
    if (pending.length) status.append(" ", button("Review unchecked items", () => show(entries.indexOf(pending[0]))));
    status.append(" ", button("Return to exam", () => dialog.close()));
  }
  const documents = new Map();
  async function show(at) {
    const current = ++sequence, entry = entries[at];
    index = position.selectedIndex = at;
    comparison.hidden = actions.hidden = false;
    back.disabled = at === 0;
    yes.disabled = true;
    caption.textContent = [entry.source, ...entry.regions.map(r => "p. " + (r.page + 1))].filter(Boolean).join(" · ");
    rendered.replaceChildren(entry.content);
    original.replaceChildren();
    status.textContent = "Reading the original…";
    try {
      if (!entry.regions.length) throw new Error("No original region is linked to this item.");
      const { regionPicture } = await import("./page-picture.js");
      for (const { document: id, page, box } of entry.regions) {
        if (current !== sequence) return;
        if (!documents.has(id)) documents.set(id, await bank.source(id));
        const doc = documents.get(id);
        if (!doc || doc.sha256 !== entry.original) throw new Error("The original could not be matched to the selected question.");
        const picture = await regionPicture(doc.sha256, () => originalSnapshot(bank, doc), page, box, 480);
        if (current !== sequence) return;
        picture.setAttribute("aria-label", `Original, page ${page + 1}`);
        original.append(picture);
      }
      if (entry.content.querySelector("figcaption") || entry.content.matches(".math-unavailable"))
        throw new Error("The exam rendering is incomplete.");
      status.textContent = decisions.get(entry.key) ?? "Does this match the original?";
      yes.disabled = false;
    } catch (error) {
      if (current === sequence) status.textContent = error.message + " This item cannot be confirmed.";
    }
  }
  dialog.onclose = () => { sequence++; dialog.remove(); };
  document.body.append(dialog);
  dialog.showModal();
  void show(index);
  return dialog;
}
