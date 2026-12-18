import { createQuestionIndex, hasChildren, hierarchies, paperScope, scopeKey } from "./question-hierarchy.js";
import { button, element, paperLabel } from "./ui.js";
import { virtualList } from "./virtual-list.js";

const $ = (id) => document.getElementById(id);
const rootKey = scopeKey([]);
const countLabel = (count) => count.toLocaleString() + (count === 1 ? " question" : " questions");

function preferences(key) {
  let saved;
  try { if (key) saved = JSON.parse(localStorage.getItem(key)); } catch {}
  return {
    grouping: Object.hasOwn(hierarchies, saved?.grouping) ? saved.grouping : "syllabus",
    expanded: Object.fromEntries(Object.keys(hierarchies).map((group) => [
      group, new Set(Array.isArray(saved?.expanded?.[group]) ? saved.expanded[group] : [rootKey]),
    ])),
    scope: Array.isArray(saved?.scope) ? saved.scope.filter((field) => field?.dimension && typeof field.label === "string") : [],
    question: typeof saved?.question === "string" ? saved.question : null,
    search: typeof saved?.search === "string" ? saved.search : "",
    entireBank: Boolean(saved?.entireBank),
    collapsed: saved?.collapsed ?? {},
    widths: saved?.widths ?? {},
  };
}

export function createQuestionExplorer({ preview, clearPreview }) {
  const grouping = $("question-grouping");
  const tree = $("question-tree");
  const results = $("question-list");
  const workbench = $("question-workbench");
  const search = $("question-search");
  const entireBank = $("entire-bank-search");
  for (const [key, { name }] of Object.entries(hierarchies)) grouping.add(new Option(name, key));

  let storageKey;
  let state = preferences();
  let model = createQuestionIndex([]);
  let selectedNode;
  let treeItems = [];
  let resultItems = [];
  let treeIndex = 0;
  let resultIndex = -1;
  let scoped = [];
  let currentQuestion;

  const treeWindow = virtualList(tree, 30, drawBranch);
  const resultWindow = virtualList(results, 78, drawResult);

  function remember() {
    if (!storageKey) return;
    const expanded = Object.fromEntries(Object.entries(state.expanded).map(([key, keys]) => [key, [...keys]]));
    try { localStorage.setItem(storageKey, JSON.stringify({ ...state, expanded })); } catch {}
  }

  function drawBranch({ node, position, siblings, hue, shade }, index) {
    const expanded = state.expanded[state.grouping].has(node.key);
    const row = element("div", "", "tree-row");
    row.id = "question-branch-" + index;
    row.dataset.active = index === treeIndex;
    row.dataset.scope = node.key;
    row.setAttribute("role", "treeitem");
    row.setAttribute("aria-selected", node.key === selectedNode);
    row.setAttribute("aria-level", node.path.length + 1);
    row.setAttribute("aria-posinset", position);
    row.setAttribute("aria-setsize", siblings);
    row.style.setProperty("--depth", node.path.length);
    if (hue != null) {
      row.style.setProperty("--branch-hue", hue);
      row.style.setProperty("--branch-lightness", `${shade == null ? 94 : 92 + shade % 3 * 1.5}%`);
      row.classList.add("tree-row-coloured");
    }

    const arrow = element("span", "", "tree-chevron");
    arrow.setAttribute("aria-hidden", "true");
    if (hasChildren(node, state.grouping)) {
      row.setAttribute("aria-expanded", expanded);
      arrow.dataset.toggle = "";
      arrow.textContent = expanded ? "▾" : "▸";
      arrow.title = expanded ? "Collapse" : "Expand";
    }
    const label = element("span", node.label, "tree-label");
    label.title = node.label;
    row.append(arrow, label, element("span", node.members.length.toLocaleString(), "tree-count"));
    row.onclick = (event) => {
      tree.focus({ preventScroll: true });
      treeIndex = index;
      if (event.target === arrow && arrow.hasAttribute("data-toggle")) {
        toggleBranch(node);
      } else {
        selectScope(node.path);
      }
    };
    return row;
  }

  function drawResult(question, index) {
    const row = element("div", "", "question-result");
    const reference = question.name || paperLabel(question.entries[0]?.paper) || "Unclassified";
    row.id = "question-result-" + index;
    row.dataset.questionKey = question.key;
    row.dataset.active = index === resultIndex;
    row.setAttribute("role", "option");
    row.setAttribute("aria-selected", index === resultIndex);
    row.setAttribute("aria-posinset", index + 1);
    row.setAttribute("aria-setsize", resultItems.length);
    if (index === resultIndex) row.setAttribute("aria-current", "true");

    const heading = element("div", "", "result-heading");
    const source = element("span", reference, "result-reference");
    source.title = reference;
    heading.append(element("strong", "Question " + question.label), source);
    if (question.marks != null) {
      heading.append(element("span", question.marks + (question.marks === 1 ? " mark" : " marks"), "result-marks"));
    }
    row.append(heading, element("p", question.snippet || "Preview text unavailable", "result-snippet"));
    row.onclick = () => {
      results.focus({ preventScroll: true });
      selectResult(index);
    };
    return row;
  }

  function renderTree(focusKey, { start = false, reveal = false } = {}) {
    const oldKey = focusKey ?? treeItems[treeIndex]?.node.key;
    const expanded = state.expanded[state.grouping];
    treeItems = [];
    let syllabusIndex = 0;
    function add(nodes, hue = null, shade = null) {
      for (const [index, node] of nodes.entries()) {
        const dimension = node.path.at(-1)?.dimension;
        const branchHue = dimension === "syllabus" ? [34, 155, 210, 275][syllabusIndex++ % 4] : hue;
        const branchShade = dimension === "component" ? index : shade;
        treeItems.push({ node, position: index + 1, siblings: nodes.length, hue: branchHue, shade: branchShade });
        if (expanded.has(node.key)) add(model.children(node, state.grouping), branchHue, branchShade);
      }
    }
    add([model.root(state.grouping)]);
    const keepFocus = treeItems.findIndex(({ node }) => node.key === oldKey);
    treeIndex = keepFocus >= 0 ? keepFocus : 0;
    treeWindow.set(treeItems, treeIndex, { start, reveal });
  }

  function toggleBranch(node) {
    const expanded = state.expanded[state.grouping];
    if (expanded.has(node.key)) expanded.delete(node.key);
    else expanded.add(node.key);
    renderTree(node.key, { reveal: true });
    remember();
  }

  function selectedPath(reveal = false) {
    const path = model.findPath(state.scope, state.grouping);
    selectedNode = path.at(-1)?.key;
    if (reveal) for (const ancestor of path.slice(0, -1)) state.expanded[state.grouping].add(ancestor.key);
    $("scope-carried").hidden = !state.scope.length || Boolean(path.length);
    return selectedNode;
  }

  function renderBreadcrumbs() {
    const crumbs = [{ label: "All questions" }, ...state.scope];
    $("question-breadcrumbs").replaceChildren(...crumbs.map(({ label }, index) => {
      const li = element("li");
      if (index === crumbs.length - 1) {
        const current = element("span", label);
        current.setAttribute("aria-current", "location");
        li.append(current);
      } else {
        li.append(button(label, () => selectScope(state.scope.slice(0, index), true)));
      }
      return li;
    }));
  }

  function changePreview(question) {
    if (currentQuestion === question) return;
    currentQuestion = question;
    if (question) preview(question);
    else clearPreview();
  }

  function renderResults({ start = false } = {}) {
    const term = state.search.trim().toLocaleLowerCase();
    const base = state.entireBank ? model.root(state.grouping).members : scoped;
    resultItems = [];
    for (const ordinal of base) {
      const question = model.questions[ordinal];
      if (!term || question.search.includes(term)) resultItems.push(question);
    }
    const chosen = state.question ?? currentQuestion?.key;
    resultIndex = resultItems.findIndex(({ key }) => key === chosen);
    if (resultIndex < 0 && resultItems.length) resultIndex = 0;
    $("question-count").textContent = countLabel(resultItems.length);
    $("questions-in-scope").textContent = countLabel(scoped.length);
    $("no-matches").hidden = Boolean(resultItems.length);
    $("no-matches").textContent = "No questions match " + (state.entireBank ? "this search." : "this scope and search.");
    results.hidden = !resultItems.length;
    $("question-detail").hidden = !resultItems.length;
    resultWindow.set(resultItems, resultIndex, { start, reveal: resultIndex >= 0 });
    changePreview(resultItems[resultIndex]);
  }

  function selectScope(path, reveal = false) {
    state.scope = path;
    if (path.length >= 6 && state.collapsed.results) {
      state.collapsed.results = false;
      renderPanels();
    }
    scoped = model.members(state.scope, state.grouping);
    renderBreadcrumbs();
    renderTree(selectedPath(reveal), { reveal });
    renderResults({ start: true });
    remember();
  }

  function selectResult(index) {
    if (!resultItems[index]) return;
    resultIndex = index;
    state.question = resultItems[index].key;
    resultWindow.setActive(resultIndex, true);
    changePreview(resultItems[index]);
    remember();
  }

  function setTreeFocus(index) {
    treeIndex = Math.min(treeItems.length - 1, Math.max(0, index));
    treeWindow.setActive(treeIndex, true);
  }

  tree.onkeydown = (event) => {
    const item = treeItems[treeIndex];
    if (!item || event.altKey || event.ctrlKey || event.metaKey) return;
    const { node } = item;
    const expanded = state.expanded[state.grouping].has(node.key);
    switch (event.key) {
      case "ArrowDown": setTreeFocus(treeIndex + 1); break;
      case "ArrowUp": setTreeFocus(treeIndex - 1); break;
      case "Home": setTreeFocus(0); break;
      case "End": setTreeFocus(treeItems.length - 1); break;
      case "ArrowRight":
        if (!hasChildren(node, state.grouping)) break;
        if (expanded) setTreeFocus(treeIndex + 1);
        else toggleBranch(node);
        break;
      case "ArrowLeft":
        if (hasChildren(node, state.grouping) && expanded) toggleBranch(node);
        else if (node.path.length) setTreeFocus(treeItems.findIndex(({ node: parent }) =>
          parent.key === scopeKey(node.path.slice(0, -1))));
        break;
      case "Enter":
      case " ": selectScope(node.path); break;
      default: return;
    }
    event.preventDefault();
  };

  results.onkeydown = (event) => {
    if (!resultItems.length || event.altKey || event.ctrlKey || event.metaKey) return;
    const targets = {
      ArrowDown: resultIndex + 1, ArrowUp: resultIndex - 1, Home: 0, End: resultItems.length - 1,
      PageDown: resultIndex + Math.max(1, Math.floor(results.clientHeight / 78)),
      PageUp: resultIndex - Math.max(1, Math.floor(results.clientHeight / 78)),
    };
    if (!Object.hasOwn(targets, event.key)) return;
    selectResult(Math.max(0, Math.min(resultItems.length - 1, targets[event.key])));
    event.preventDefault();
  };

  grouping.onchange = () => {
    state.grouping = grouping.value;
    const projected = model.findPath(state.scope, state.grouping).at(-1);
    if (projected) state.scope = projected.path;
    const branch = selectedPath(true);
    renderBreadcrumbs();
    renderTree(branch ?? rootKey, { start: !branch, reveal: true });
    remember();
  };
  search.oninput = () => {
    state.search = search.value;
    renderResults({ start: true });
    remember();
  };
  entireBank.onchange = () => {
    state.entireBank = entireBank.checked;
    renderResults({ start: true });
    remember();
  };

  function renderPanels() {
    for (const panel of ["explorer", "results", "materials"]) {
      const collapsed = Boolean(state.collapsed[panel]);
      const toggle = $(`toggle-${panel}`);
      workbench.classList.toggle(`${panel}-collapsed`, collapsed);
      $(`question-${panel}`).hidden = collapsed;
      toggle.setAttribute("aria-expanded", !collapsed);
      const label = collapsed ? `Show ${panel}` : `Hide ${panel}`;
      toggle.setAttribute("aria-label", label);
      toggle.title = label;
      if (panel === "explorer" || panel === "results" || panel === "materials") {
        const restore = $(`restore-${panel}`);
        restore.hidden = !collapsed;
        restore.setAttribute("aria-expanded", !collapsed);
        restore.setAttribute("aria-label", label);
        restore.title = label;
      }
    }
    for (const panel of ["explorer", "results", "materials"]) {
      const width = state.widths[panel];
      workbench.style.setProperty(`--${panel}-width`, Number.isFinite(width) ? `${width}px` : "");
    }
  }

  for (const panel of ["explorer", "results", "materials"]) {
    $(`toggle-${panel}`).onclick = () => {
      state.collapsed[panel] = !state.collapsed[panel];
      renderPanels();
      remember();
    };
  }
  for (const panel of ["explorer", "results", "materials"]) {
    $(`restore-${panel}`).onclick = () => {
      state.collapsed[panel] = false;
      renderPanels();
      remember();
    };
  }
  for (const handle of workbench.querySelectorAll("[data-resize-panel]")) {
    const panel = handle.dataset.resizePanel;
    const target = $(`question-${panel}`);
    const direction = panel === "materials" ? -1 : 1;
    let drag;
    function resize(width) {
      state.widths[panel] = Math.min(600, Math.max(145, width));
      workbench.style.setProperty(`--${panel}-width`, `${state.widths[panel]}px`);
      handle.setAttribute("aria-valuenow", Math.round(target.getBoundingClientRect().width));
    }
    handle.onfocus = () => handle.setAttribute("aria-valuenow", Math.round(target.getBoundingClientRect().width));
    handle.onpointerdown = (event) => {
      if (event.button !== 0) return;
      drag = { x: event.clientX, width: target.getBoundingClientRect().width };
      handle.setPointerCapture(event.pointerId);
      handle.focus();
    };
    handle.onpointermove = (event) => {
      if (drag) resize(drag.width + direction * (event.clientX - drag.x));
    };
    handle.onlostpointercapture = () => {
      if (!drag) return;
      drag = undefined;
      remember();
    };
    handle.onkeydown = (event) => {
      if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      const offset = (event.key === "ArrowRight" ? 16 : -16) * direction;
      resize(target.getBoundingClientRect().width + offset);
      remember();
    };
  }

  return {
    openBank(id) {
      storageKey = id ? "peep:explorer:" + id : null;
      state = preferences(storageKey);
      grouping.value = state.grouping;
      search.value = state.search;
      entireBank.checked = state.entireBank;
      treeItems = [];
      currentQuestion = undefined;
      clearPreview();
      tree.scrollTop = 0;
      results.scrollTop = 0;
      renderPanels();
    },
    load(questions) {
      model = createQuestionIndex(questions);
      scoped = model.members(state.scope, state.grouping);
      renderBreadcrumbs();
      renderTree(selectedPath(!treeItems.length), { reveal: !treeItems.length });
      renderResults();
    },
    hasPaper: (key) => Boolean(model.paper(key)),
    showPaper(key) {
      const placement = model.paper(key);
      if (!placement) return false;
      search.value = state.search = "";
      entireBank.checked = state.entireBank = false;
      selectScope(paperScope(placement, state.grouping), true);
      return true;
    },
  };
}
