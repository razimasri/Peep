// The import/ folder as a collapsible tree for Activity. Intake supplies each
// discovered file's state; folders roll up counts and expand lazily, so a large
// folder renders only the branches the user opens.
import { button, element } from "./ui.js";

export const importStates = {
  importing: "importing",
  queued: "queued",
  attention: "need attention",
  imported: "imported",
  library: "already in library",
  waiting: "not importable yet",
};
const stateOrder = Object.keys(importStates);
const fileLimit = 200;

// files: [{ path, state }] with paths under import/. Returns the root folder.
export function buildImportTree(files) {
  const root = { name: "import", path: "import", folders: new Map(), files: [], counts: {} };
  for (const file of files) {
    const parts = file.path.split("/");
    if (parts[0] !== "import" || parts.length < 2) continue;
    let folder = root;
    folder.counts[file.state] = (folder.counts[file.state] ?? 0) + 1;
    for (let index = 1; index < parts.length - 1; index++) {
      const path = parts.slice(0, index + 1).join("/");
      if (!folder.folders.has(parts[index])) folder.folders.set(parts[index], { name: parts[index], path, folders: new Map(), files: [], counts: {} });
      folder = folder.folders.get(parts[index]);
      folder.counts[file.state] = (folder.counts[file.state] ?? 0) + 1;
    }
    folder.files.push({ name: parts.at(-1), ...file });
  }
  return root;
}

// Why files wait: one row for each reason, opening onto its files.
// groups: [{ reason, help, count }]; files(reason) resolves to their paths.
export function renderWaiting(container, groups, files) {
  const shown = JSON.stringify(groups.map(({ reason, count }) => [reason, count]));
  if (container.dataset.shown === shown) return;
  container.dataset.shown = shown;
  const open = new Set([...container.querySelectorAll("details[open]")].map((details) => details.dataset.reason));
  container.replaceChildren(...groups.map(({ reason, help, count }) => {
    const row = element("li"), details = element("details"), list = element("ul", "", "waiting-files");
    details.dataset.reason = reason;
    details.append(element("summary", `${reason} (${count.toLocaleString()})`), element("p", help, "muted"), list);
    async function fill() {
      if (!details.open || list.children.length) return;
      list.replaceChildren(element("li", "Loading…", "muted"));
      try {
        const paths = await files(reason);
        list.replaceChildren(...(paths.length ? paths.map((path) => element("li", path.replace(/^import\//, "")))
          : [element("li", "The list is not ready yet. Try again shortly.", "muted")]));
      } catch (error) { list.replaceChildren(element("li", `Could not list the files. ${error.message}`, "muted")); }
    }
    details.addEventListener("toggle", fill);
    details.open = open.has(reason);
    row.append(details);
    return row;
  }));
}

const countText = (counts) => stateOrder.filter((state) => counts[state])
  .map((state) => `${counts[state].toLocaleString()} ${importStates[state]}`).join(" · ");

// container: a <ul>. expanded: a Set of folder paths kept by the caller.
// prioritise(path) is offered on folders with files still queued.
export function renderImportTree(container, root, { expanded, prioritised = [], prioritise, fileActions = () => [] }) {
  const focused = container.contains(document.activeElement) ? document.activeElement : null;
  const focusPath = focused?.closest("[data-path]")?.dataset.path;
  const focusLabel = focused?.getAttribute("aria-label");
  const rows = [];
  function folderRow(folder, depth) {
    const open = expanded.has(folder.path);
    const li = element("li", "", "import-tree-folder");
    li.dataset.path = folder.path;
    li.style.setProperty("--depth", depth);
    const toggle = button("", () => {
      if (expanded.has(folder.path)) expanded.delete(folder.path);
      else expanded.add(folder.path);
      renderImportTree(container, root, { expanded, prioritised, prioritise, fileActions });
      container.querySelector(`[data-path="${CSS.escape(folder.path)}"] .import-tree-toggle`)?.focus();
    });
    toggle.className = "import-tree-toggle";
    toggle.setAttribute("aria-expanded", String(open));
    toggle.append(element("span", open ? "▾" : "▸", "tree-chevron"), element("span", folder.name + "/", "import-tree-name"));
    if (folder.counts.importing) li.dataset.working = "";
    li.append(toggle, element("span", countText(folder.counts), "muted import-tree-counts"));
    if (prioritise && folder.counts.queued && folder.path !== "import") {
      const chosen = prioritised.some((path) => folder.path === path || folder.path.startsWith(path + "/"));
      if (chosen) li.append(element("span", "Prioritised", "import-tree-badge"));
      else {
        const action = button("Prioritise", () => prioritise(folder.path));
        action.setAttribute("aria-label", `Prioritise ${folder.path}`);
        li.append(action);
      }
    }
    rows.push(li);
    if (!open) return;
    const children = [...folder.folders.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    for (const child of children) folderRow(child, depth + 1);
    const files = [...folder.files].sort((a, b) => stateOrder.indexOf(a.state) - stateOrder.indexOf(b.state)
      || (a.order ?? Infinity) - (b.order ?? Infinity) || a.name.localeCompare(b.name, undefined, { numeric: true }));
    for (const file of files.slice(0, fileLimit)) rows.push(fileRow(file, depth + 1));
    if (files.length > fileLimit) {
      const more = element("li", `${(files.length - fileLimit).toLocaleString()} more files not shown`, "muted import-tree-file");
      more.style.setProperty("--depth", depth + 1);
      rows.push(more);
    }
  }
  function fileRow(file, depth) {
    const li = element("li", "", "import-tree-file");
    li.dataset.path = file.path;
    li.dataset.state = file.state;
    li.style.setProperty("--depth", depth);
    const name = element("span", file.name, "import-tree-name");
    name.title = file.note ?? file.path;
    li.append(name, element("span", file.state === "importing" && file.note ? file.note : file.order === 1 ? "next" : file.order ? `queued · ${file.order.toLocaleString()} to go` : importStates[file.state], "import-tree-state"), ...fileActions(file));
    return li;
  }
  folderRow(root, 0);
  container.replaceChildren(...rows);
  // Keep focus on the same control across a rebuild, else on its row.
  if (focusPath) {
    const row = container.querySelector(`[data-path="${CSS.escape(focusPath)}"]`);
    const same = [...row?.querySelectorAll("button") ?? []].find((control) => focusLabel && control.getAttribute("aria-label") === focusLabel);
    (same ?? row?.querySelector("button:not(:disabled)"))?.focus({ preventScroll: true });
  }
}
