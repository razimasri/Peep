// Debugger glyph assigner: symbols Whiskers left raw in this paper, and a
// person's reading of each. A saved reading is stored by the glyph's outline
// or font glyph name, so it decodes that glyph in every paper once maintenance
// updates them.
import { button, element } from "./ui.js";

// diagnostics: the run's saved diagnostics. assignments: saved readings by key.
// show(page, box): point at the glyph in the original. assign(glyph, text):
// save (text null removes); omitted when the library cannot be changed.
export function glyphAssigner(diagnostics, { assignments = {}, show, assign = null }) {
  const glyphs = diagnostics.flatMap((entry) => entry.glyphs ?? []);
  // From glyphs 50 a run counts a barcode's marks and keeps none (glyph-review.js);
  // an older run lists them, and they are shown as before.
  const counted = diagnostics.find((entry) => entry.reason === "Likely barcode components" && !entry.glyphs);
  if (!glyphs.length && !counted) return null;
  // A barcode occurrence is never the evidence for a reading, even when
  // the same outline appears in the question. No key means no safe match.
  const content = new Map(), barcodes = new Map();
  for (const glyph of glyphs) {
    const groups = glyph.usage === "barcode" ? barcodes : content;
    const id = glyph.key || glyph;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(glyph);
  }
  const details = element("details", "", "dev-only glyph-assigner");
  const shapes = counted?.shapes ?? barcodes.size;
  details.append(element("summary", `Unidentified symbols (${content.size})` +
    (shapes ? ` · Likely barcodes (${shapes})` : "")));
  if (content.size) {
    details.append(element("p", "□ marks the unidentified symbol. Check the original before saving a reading. " +
      "It applies to the same glyph in every paper.", "debug-hint"), rows(content));
  }
  if (counted) {
    const pages = counted.pages ?? [];
    details.append(element("p", `Likely barcode: ${counted.shapes} shapes printed ${counted.occurrences} times` +
      (pages.length ? ` on ${pages.length === 1 ? "page" : "pages"} ${pages.join(", ")}` : "") +
      ". Left out of the reading and not listed; check the original.", "debug-hint"));
  } else if (barcodes.size) {
    const marks = element("details");
    marks.append(element("summary", `Likely barcodes (${barcodes.size}) · read only`));
    marks.addEventListener("toggle", () => {
      if (marks.open && !marks.querySelector("ul")) marks.append(rows(barcodes));
    });
    details.append(marks);
  }
  return details;

  function rows(groups) {
    const list = element("ul", "", "glyph-list");
    for (const group of groups.values()) list.append(row(group));
    return list;
  }

  function row(group) {
    const rank = glyph => !glyph.usage || glyph.usage === "unplaced" ? 1 : 0;
    group.sort((a, b) => rank(a) - rank(b));
    const glyph = group[0];
    let reviewed = glyph;
    const item = element("li");
    const count = group.reduce((sum, entry) => sum + (entry.count ?? 1), 0);
    const identity = `${glyph.font} glyph ${glyph.gid}` +
      (glyph.name ? ` “${glyph.name}”` : "") + ` · ${glyph.code} · ${count}×`;
    item.append(element("span", identity));
    // Prefer different pages, then other locations on the same page.
    const pages = new Map();
    for (const entry of group) if (!pages.has(entry.page)) pages.set(entry.page, entry);
    const examples = new Set([...pages.values(), ...group]);
    for (const entry of [...examples].slice(0, 3)) {
      const use = entry.usage === "unplaced" ? "No block identified" : entry.usage;
      const where = [`Page ${entry.page}`, entry.question && `Q${entry.question}`, use, entry.context]
        .filter(Boolean).join(" · ");
      const point = button("Show", () => {
        reviewed = entry;
        show(entry.page, entry.bbox);
      });
      point.setAttribute("aria-label", `Show ${identity} at ${where} in the original`);
      item.append(element("span", where), point);
    }
    if (glyph.usage === "barcode") return item;
    const status = element("span", "", "debug-hint");
    status.setAttribute("role", "status");
    if (!glyph.key) {
      status.textContent = `Cannot be assigned yet: ${glyph.reason}.`;
      item.append(status);
    } else if (assign) {
      const label = element("label", "Reads as ");
      const input = element("input");
      input.size = 4;
      input.value = assignments[glyph.key] ?? "";
      label.append(input);
      const save = button("Save reading", () => {
        if (input.value.trim()) submit(input.value.trim());
        else status.textContent = "Type the character the glyph shows.";
      });
      const remove = button("Remove reading", () => submit(null));
      remove.hidden = !(glyph.key in assignments);
      async function submit(text) {
        save.disabled = remove.disabled = true;
        status.textContent = "Saving…";
        try {
          await assign(reviewed, text);
          if (text == null) delete assignments[glyph.key];
          else assignments[glyph.key] = text;
          input.value = text ?? "";
          remove.hidden = text == null;
          status.textContent = text == null ? "Reading removed. Affected papers will update." :
            "Saved. Affected papers will update; see Activity.";
        } catch (error) {
          status.textContent = "Could not save: " + error.message;
        } finally {
          save.disabled = remove.disabled = false;
        }
      }
      item.append(label, save, remove, status);
    } else if (glyph.key in assignments) {
      status.textContent = `Saved reading: ${assignments[glyph.key]}`;
      item.append(status);
    }
    return item;
  }
}
