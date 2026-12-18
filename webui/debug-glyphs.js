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
  if (!glyphs.length) return null;
  // One row per assignment key; glyphs without one stay separate.
  const groups = new Map();
  for (const glyph of glyphs) {
    const id = glyph.key ?? glyph.font + ":" + glyph.gid;
    const group = groups.get(id);
    if (group) {
      group.count += glyph.count;
      group.pages.add(glyph.page);
    } else groups.set(id, { ...glyph, pages: new Set([glyph.page]) });
  }
  const details = element("details", "", "dev-only glyph-assigner");
  details.append(
    element("summary", `Unidentified symbols (${groups.size})`),
    element("p", "Whiskers could not tell what these glyphs are, so they stay as raw codes and remain in figures. " +
      "Type what each one shows. Your reading applies to the same glyph in every paper; Peep updates those papers in the background.",
      "debug-hint"),
  );
  const list = element("ul", "", "glyph-list");
  for (const glyph of groups.values()) {
    const item = element("li");
    const pages = [...glyph.pages].sort((a, b) => a - b);
    const where = `Page ${pages.join(", ")} · ${glyph.font} glyph ${glyph.gid}` +
      (glyph.name ? ` “${glyph.name}”` : "") + ` · ${glyph.code} · ${glyph.count}×`;
    const point = button("Show", () => show(glyph.page, glyph.bbox));
    point.setAttribute("aria-label", "Show " + where + " in the original");
    item.append(element("span", where), point);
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
          await assign(glyph, text);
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
    list.append(item);
  }
  details.append(list);
  return details;
}
