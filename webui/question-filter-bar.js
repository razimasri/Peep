// Filter chips and their options, shown inline below the chips so they follow
// the list they filter: the question list (question-explorer.js) and the
// Catalogue (catalogue.js). The caller owns the active filters; this draws and
// edits them. Filters defaults to the question filters.
import { FILTERS, countOptions, isActive, keyLabel } from "./question-filters.js";
import { button, element } from "./ui.js";
import { icon } from "./icons.js";

const boolean = (filter) => filter.order?.[0] === "yes";

// "Year: 2021–2024", "Marks: 4+", "Syllabus: 9702 · Physics +1", "With a figure".
function summary(filter, state, options) {
  if (filter.kind === "set") {
    const labels = state.map((key) => options?.get(key) ?? keyLabel(filter, key));
    return boolean(filter) && labels.length === 1 ? labels[0]
      : `${filter.name}: ${labels[0]}${labels.length > 1 ? ` +${labels.length - 1}` : ""}`;
  }
  const { min, max, unknown } = state;
  const range = min != null && max != null ? (min === max ? `${min}` : `${min}–${max}`)
    : min != null ? `${min}+` : max != null ? `up to ${max}` : "";
  return `${filter.name}: ${[range, unknown ? (range ? "or unknown" : "unknown") : ""].filter(Boolean).join(" ")}`;
}

// options: { active() → filters, change(filters), domains() → Map id → Map
// key → label of the options present, filters (definitions as FILTERS; a set
// filter with single: true takes one option, as radios), counts(id) → Map key
// → matches with that option given the other filters, empty(id, key, counts)
// → whether choosing that option would show nothing (default: a zero count),
// panel: the options panel's element id, pending(id, opened) → a note while
// that filter's options cannot be counted yet, else ""; opened is true when
// its panel has just opened }. A definition's countNote names the unit of its
// counts. For questions, base() → questions in the scope and search gives the counts.
export function createFilterBar(container, { active, change, domains, base, filters: definitions = FILTERS,
  counts = (id) => countOptions(base(), active(), id), empty = (id, key, found) => !found.get(key),
  panel: panelId = "question-filter-panel", pending = () => "" }) {
  const filterById = new Map(definitions.map((filter) => [filter.id, filter]));
  const groups = [...new Set(definitions.map(({ group }) => group))];
  let open = null; // null, "menu" or a filter id
  // What the last render showed, so only a new chip or panel eases in.
  let shownChips = new Set(), shownPanel = null;

  function close() {
    const filter = filterById.get(open);
    open = null;
    render(filter && isActive(filter, active()[filter.id]) ? `chip:${filter.id}` : "add");
  }

  function update(id, state) {
    const next = { ...active() };
    if (isActive(filterById.get(id), state)) next[id] = state;
    else delete next[id];
    change(next);
  }

  function control(node, key) {
    node.dataset.focus = key;
    return node;
  }

  function chip(filter, state) {
    const wrap = element("span", "", "filter-chip");
    const text = summary(filter, state, domains().get(filter.id));
    const edit = control(button(text, () => {
      open = open === filter.id ? null : filter.id;
      render(open ? firstOption() : `chip:${filter.id}`);
    }), `chip:${filter.id}`);
    edit.className = "filter-chip-value";
    edit.title = text;
    edit.setAttribute("aria-expanded", String(open === filter.id));
    edit.setAttribute("aria-controls", panelId);
    const remove = control(button("×", () => {
      if (open === filter.id) open = null;
      update(filter.id, null);
      render("add");
    }), `remove:${filter.id}`);
    remove.className = "filter-chip-remove";
    remove.setAttribute("aria-label", `Remove ${filter.name} filter`);
    remove.title = `Remove ${filter.name} filter`;
    wrap.append(edit, remove);
    return wrap;
  }

  const firstOption = () => `first:${open}`;

  function menu(panel) {
    const filters = active(), known = domains();
    panel.setAttribute("aria-label", "Add a filter");
    for (const group of groups) {
      const available = definitions.filter((filter) => filter.group === group &&
        (known.get(filter.id)?.size > 1 || isActive(filter, filters[filter.id])));
      if (!available.length) continue;
      const list = element("div", "", "filter-menu-list");
      list.setAttribute("role", "group");
      list.setAttribute("aria-label", group);
      for (const filter of available) list.append(control(button(filter.name, () => {
        open = filter.id;
        render(firstOption());
      }), `menu:${filter.id}`));
      panel.append(element("p", group, "filter-group-title"), list);
    }
  }

  function options(panel, filter, opened) {
    const state = active()[filter.id];
    const known = domains().get(filter.id) ?? new Map();
    const note = pending(filter.id, opened);
    const found = note ? new Map() : counts(filter.id);
    // A paged filter may defer its counts until an option is selected.
    const count = (key) => note || !found ? "" : (found.get(key) ?? 0).toLocaleString();
    const fieldset = element("fieldset");
    fieldset.append(element("legend", filter.name));
    if (note) {
      fieldset.disabled = true;
      fieldset.append(element("p", note, "muted"));
    } else if (filter.countNote) fieldset.append(element("p", filter.countNote, "muted"));
    panel.setAttribute("aria-label", `${filter.name} filter`);
    let first;
    if (filter.kind === "set") {
      const selected = new Set(isActive(filter, state) ? state : []);
      // A stored option missing from this library stays visible to be cleared.
      const shown = new Map([...known, ...[...selected].filter((key) => !known.has(key)).map((key) => [key, keyLabel(filter, key)])]);
      for (const [key, label] of shown) {
        const option = element("label", "", "filter-option");
        const box = control(element("input"), `option:${filter.id}:${key}`);
        box.type = filter.single ? "radio" : "checkbox";
        if (filter.single) box.name = `${panelId}-${filter.id}`;
        box.checked = selected.has(key);
        box.onchange = () => {
          if (filter.single) return update(filter.id, [key]);
          const next = new Set(isActive(filter, active()[filter.id]) ? active()[filter.id] : []);
          if (box.checked) next.add(key);
          else next.delete(key);
          update(filter.id, [...next]);
        };
        option.classList.toggle("filter-option-empty", !note && !!found && empty(filter.id, key, found));
        option.append(box, element("span", label, "filter-option-label"), element("span", count(key), "filter-count"));
        fieldset.append(option);
        // A definition with icon(key) names a registry icon (icons.js) for each option.
        if (filter.icon) {
          const mark = icon(filter.icon(key));
          mark.classList.add("icon-lead");
          option.querySelector(".filter-option-label").prepend(mark);
        }
        first ??= box;
      }
    } else {
      const current = isActive(filter, state) ? state : { min: null, max: null, unknown: false };
      // A stored bound missing from this library stays visible, in order, to be changed.
      const stored = [current.min, current.max].filter((value) => value != null).map((value) => JSON.stringify(value));
      const values = [...known, ...[...new Set(stored)].filter((key) => !known.has(key)).map((key) => [key, keyLabel(filter, key)])]
        .filter(([key]) => key !== "null").sort(([a], [b]) => JSON.parse(a) - JSON.parse(b));
      const range = element("div", "", "filter-range");
      for (const [bound, title] of [["min", "From"], ["max", "To"]]) {
        const label = element("label");
        const select = control(element("select"), `${bound}:${filter.id}`);
        select.append(new Option("Any", ""));
        for (const [key, text] of values) select.append(new Option(`${text} (${count(key)})`, key));
        select.value = current[bound] == null ? "" : JSON.stringify(current[bound]);
        select.onchange = () => {
          const next = { ...current, [bound]: select.value === "" ? null : Number(select.value) };
          // Keep the range in order: moving one end past the other moves both.
          if (next.min != null && next.max != null && next.min > next.max) next[bound === "min" ? "max" : "min"] = next[bound];
          update(filter.id, next);
        };
        label.append(element("span", title), select);
        range.append(label);
        first ??= select;
      }
      fieldset.append(range);
      if (filter.unknown && known.has("null")) {
        const option = element("label", "", "filter-option");
        const box = control(element("input"), `unknown:${filter.id}`);
        box.type = "checkbox";
        box.checked = current.unknown;
        box.onchange = () => update(filter.id, { ...current, unknown: box.checked });
        option.append(box, element("span", filter.unknown, "filter-option-label"), element("span", count("null"), "filter-count"));
        fieldset.append(option);
      }
    }
    const actions = element("div", "", "filter-actions");
    if (isActive(filter, state)) actions.append(control(button("Remove", () => {
      open = null;
      update(filter.id, null);
      render("add");
    }), "panel-remove"));
    const done = control(button("Done", close), "panel-done");
    actions.append(done);
    // Disabled options cannot take focus; Done holds it until they can.
    if (note) first = done;
    if (first) first.dataset.first = `first:${filter.id}`;
    panel.append(fieldset, actions);
  }

  function render(focusKey) {
    const focused = focusKey ?? (container.contains(document.activeElement) ? document.activeElement.dataset.focus : null);
    const filters = active();
    const row = element("div", "", "filter-row");
    const chips = definitions.filter((filter) => isActive(filter, filters[filter.id]));
    for (const filter of chips) {
      const node = chip(filter, filters[filter.id]);
      if (!shownChips.has(filter.id)) node.classList.add("filter-chip-enter");
      row.append(node);
    }
    shownChips = new Set(chips.map(({ id }) => id));
    const offered = definitions.some((filter) => domains().get(filter.id)?.size > 1);
    if (offered || open === "menu") {
      const add = control(button("+ Filter", () => {
        open = open === "menu" ? null : "menu";
        render(open ? undefined : "add");
        if (open) container.querySelector(".filter-menu-list button")?.focus();
      }), "add");
      add.className = "filter-add";
      add.setAttribute("aria-expanded", String(open === "menu"));
      add.setAttribute("aria-controls", panelId);
      row.append(add);
    }
    if (chips.length > 1) {
      const clear = control(button("Clear all", () => {
        open = null;
        change({});
        render("add");
      }), "clear");
      clear.className = "filter-clear";
      row.append(clear);
    }
    // Nothing to filter by and no filter set: the area stays empty and hidden.
    const parts = row.childElementCount ? [row] : [];
    if (open) {
      const panel = element("div", "", "filter-panel");
      panel.id = panelId;
      panel.setAttribute("role", "group");
      if (open === "menu") menu(panel);
      else options(panel, filterById.get(open), open !== shownPanel);
      if (open !== shownPanel) panel.classList.add("filter-panel-enter");
      parts.push(panel);
    }
    shownPanel = open;
    container.replaceChildren(...parts);
    if (focused) (container.querySelector(`[data-focus="${CSS.escape(focused)}"]`) ??
      container.querySelector(`[data-first="${CSS.escape(focused)}"]`))?.focus();
  }

  container.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !open) return;
    event.preventDefault();
    event.stopPropagation();
    close();
  });

  return {
    render: () => render(),
    // Forget an open panel, for a library change.
    reset() { open = null; },
  };
}
