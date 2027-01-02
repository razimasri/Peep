// Evidence by printed part, not a probability of correctness. Opening the
// comparison is the only action here that reads the original.
import { originalSnapshot } from "./bank-files.js";
import { partNames } from "./exam-parts.js";
import { nativeRejected } from "./native/type-tag.js";
import { singleRegion } from "./spatial.js";
import { button, element } from "./ui.js";

const valid = region => Number.isInteger(region?.page) && region.page >= 0 && singleRegion({ regions: [region] });
const regionsOf = block => [...block.regions ?? [], ...(block.components ?? []).map(c => c.region)].filter(valid);

function regionsByPart(detail, content) {
  const entries = [];
  function visit(parts, trail) {
    parts.forEach((part, index) => {
      const key = trail + "/" + index;
      const node = content.querySelector(`[data-part-key="${key}"]`);
      const blocks = [...part.blocks, ...part.choices.flatMap(choice => choice.blocks)];
      if (node && (blocks.length || !part.parts.length)) {
        const name = part.path ? partNames([part.path]) : part.parts.length ? "Stem" : "Question";
        entries.push({ name, node, blocks, regions: blocks.flatMap(regionsOf) });
      }
      visit(part.parts, key);
    });
  }
  visit(detail.parts, "");
  return entries;
}

function findings({ blocks, node, regions }) {
  const issues = [];
  const own = selector => [...node.querySelectorAll(selector)].some(n => n.closest(".question-part") === node);
  if (blocks.some(b => nativeRejected(b.native_verdict))) issues.push("Rejected native reading");
  if (own(".missing-asset, .math-unavailable") || [...node.querySelectorAll("figure figcaption")].some(c =>
      c.closest(".question-part") === node && /unavailable/i.test(c.textContent))) issues.push("Missing artwork or formula");
  if (own(".unread-symbol") || blocks.some(b => b.printed?.includes("\ufffd"))) issues.push("Unidentified symbol");
  const error = issues.length > 0;
  if (blocks.some(b => b.native?.some(obj => obj.completeness === "partial"))) issues.push("Partial native reading");
  if (blocks.some(b => b.runs.some(run => run.second))) issues.push("Second reading of a formula");
  if (!regions.length) issues.push("No linked region");
  else if (blocks.some(b => !regionsOf(b).length)) issues.push("Some blocks have no linked region");
  return { level: error ? "alert" : issues.length ? "check" : "linked", reason: issues.join(" · ") || "Linked to source; no warning found" };
}

export function inspectReading(host, context) {
  const entries = regionsByPart(context.detail, context.content);
  let dialog;
  function open(entry) { dialog = compare(context, entries, entry); }
  const strip = element("div", "", "inspection-map");
  const compareButton = button("Compare with original…", () => open(entries[0]));
  const summary = element("span", "", "muted");
  host.replaceChildren(compareButton, summary, strip);
  host.hidden = !entries.length;
  for (const entry of entries) {
    entry.control = button(entry.name, () => open(entry));
    strip.append(entry.control);
  }
  function refresh() {
    let flagged = 0;
    for (const entry of entries) {
      const { level, reason } = findings(entry);
      if (level !== "linked") flagged++;
      entry.control.dataset.level = level;
      entry.control.textContent = (level === "alert" ? "! " : level === "check" ? "? " : "") + entry.name;
      entry.control.title = reason;
      entry.control.setAttribute("aria-label", entry.name + ": " + reason + ". Compare with original");
    }
    summary.textContent = flagged ? `Extraction · ${flagged} of ${entries.length} to check` : "Extraction · No local warnings";
    if (context.question.runState === "needs_review") summary.append(" · Paper needs review");
  }
  refresh();
  // A figure can fail after the rest of the question has appeared.
  const observer = new MutationObserver(refresh);
  observer.observe(context.content, { subtree: true, childList: true, attributeFilter: ["class"] });
  return () => { observer.disconnect(); dialog?.close(); host.hidden = true; host.replaceChildren(); };
}

// Compare occurrences, not PDF reading order. Include only plain text with
// source evidence; a formula's printed glyphs are not its LaTeX spelling.
const words = text => text.normalize("NFKC").match(/[\p{L}\p{N}]+/gu) ?? [];
function unmatched(first, second) {
  const counts = new Map();
  for (const word of second) counts.set(word, (counts.get(word) ?? 0) + 1);
  return first.filter(word => {
    if (!counts.get(word)) return true;
    counts.set(word, counts.get(word) - 1);
    return false;
  });
}

function compareText(entry, byPage, source, copy) {
  const blocks = entry.blocks.filter(b => b.kind === "text" && b.runs.length && b.runs.every(run => run.text != null) &&
    b.regions?.length && b.regions.every(r => valid(r) && byPage.has(r.page)));
  const boxes = blocks.flatMap(b => b.regions);
  const original = [...byPage].flatMap(([page, runs]) => runs.filter(({ x, y }) => boxes.some(r => r.page === page &&
    x >= r.box[0] && x <= r.box[2] && y >= r.box[1] && y <= r.box[3])).flatMap(run => words(run.text)));
  const reading = blocks.flatMap(b => words(b.runs.map(run => run.text).join("")));
  if (!original.length || !reading.length) return source.append(element("p", "No comparable text layer for this part.", "muted"));
  for (const [side, extra] of [[source, unmatched(original, reading)], [copy, unmatched(reading, original)]]) {
    if (!extra.length) continue;
    const note = element("p", "Only on this side: ");
    note.append(element("mark", extra.join(" · ")));
    side.append(note);
  }
}

function copyPart(node) {
  const clone = node.cloneNode(true);
  clone.hidden = false;
  clone.removeAttribute("data-context-only");
  const canvases = node.querySelectorAll("canvas");
  clone.querySelectorAll("canvas").forEach((canvas, i) => canvas.getContext("2d").drawImage(canvases[i], 0, 0));
  clone.querySelectorAll(".question-part, button, .native-type-tag").forEach(child => child.remove());
  return clone;
}

function compare({ bank, question, content, original }, entries, start) {
  const dialog = element("dialog", "", "question-comparison"), header = element("header", "", "panel-header");
  const title = `Compare Question ${question.label}`;
  dialog.setAttribute("aria-label", title);
  const choice = element("select");
  choice.setAttribute("aria-label", "Inspect part");
  header.append(element("h2", title), choice, button("Close", () => dialog.close()));
  const body = element("div", "", "dialog-body");
  body.append(element("p", "The two sides scroll together. Highlights show unmatched words or numbers in linked plain text, not confirmed errors. PDF text order, typography, formulas and artwork need a visual check.", "muted"));
  const rows = entries.map((entry, i) => {
    choice.add(new Option(entry.name, String(i)));
    const row = element("section"), { level, reason } = findings(entry);
    row.dataset.level = level;
    const source = element("div", "Loading original…"), copy = content.cloneNode(false);
    source.setAttribute("aria-label", "Original PDF");
    copy.setAttribute("aria-label", "Peep · current reading");
    copy.removeAttribute("id");
    copy.append(copyPart(entry.node));
    const pair = element("div", "", "comparison-pair");
    pair.append(source, copy);
    row.append(element("h3", entry.name + " · " + reason), pair);
    body.append(row);
    return { entry, row, source, copy };
  });
  const headings = element("div", "", "comparison-pair comparison-heading");
  headings.append(element("strong", "Original PDF"), element("strong", "Peep · current reading"));
  dialog.append(header, headings, body);
  // Each pair shares one row and one scroll position, even for a multipage part.
  const jump = () => rows[choice.selectedIndex].row.scrollIntoView({ block: "start" });
  choice.selectedIndex = entries.indexOf(start);
  choice.onchange = jump;
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
  if (choice.selectedIndex > 0) jump();
  void load();
  return dialog;

  async function load() {
    const pages = new Map();
    try {
      if (!original || original.sha256 !== question.original) throw new Error("Original PDF not found in this library.");
      const { regionPicture, pageWords } = await import("./page-picture.js");
      const read = () => originalSnapshot(bank, original);
      for (const { entry, source, copy } of rows) {
        if (!dialog.open) return;
        const boxes = new Map();
        for (const { page, box, document: id } of entry.regions) {
          if (id !== original.id) continue;
          const prior = boxes.get(page);
          boxes.set(page, prior ? box.map((v, i) => (i < 2 ? Math.min : Math.max)(v, prior[i])) : box);
        }
        source.textContent = boxes.size ? "" : "No matching original region.";
        const text = new Map();
        for (const [page, box] of [...boxes].sort(([a], [b]) => a - b)) {
          try {
            const picture = await regionPicture(original.sha256, read, page, box, 520);
            if (!dialog.open) return;
            picture.setAttribute("aria-label", `Original PDF, page ${page + 1}`);
            source.append(element("small", `Page ${page + 1}`, "muted"), picture);
            if (!pages.has(page)) pages.set(page, await pageWords(original.sha256, read, page).catch(() => []));
            text.set(page, pages.get(page));
          } catch (error) { source.append(element("p", error.message, "muted")); }
        }
        if (text.size) compareText(entry, text, source, copy);
      }
    } catch (error) {
      for (const { source } of rows) source.textContent = error.message;
    }
  }
}
