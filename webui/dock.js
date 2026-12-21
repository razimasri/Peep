// Docking layout: boxes arranged in rows, columns and tab groups, rearranged by
// dragging a box header or tab, or from the box menu. Knows nothing of the
// boxes' content. The renderer moves the given box elements into generated
// flex containers and never recreates them.
//
// Layout tree nodes:
//   { type: "row" | "column", children: [node, …], sizes: [px, …] }
//   { type: "tabs", boxes: [id, …], active: id }
// Sizes are pixels along the split. In a split holding the fill box, that child
// takes the remaining space; in other splits the sizes act as proportions.

import { icon } from "./icons.js";
import { trayAdd, trayRemove } from "./tray.js";

export const MIN_WIDTH = 145;
export const MIN_HEIGHT = 120;
// The fill box's least share of its split; mirrors .dock-fill in desk.css.
const FILL_SHARE = .3;
const SIDES = { left: ["row", true], right: ["row", false], top: ["column", true], bottom: ["column", false] };
const STEP = 16;
const EDGE = 24;
const DRAG_START = 5;

// ---- Pure layout functions: each returns a new tree and leaves its input alone.

export function boxesIn(node) {
  if (!node) return [];
  return node.type === "tabs" ? [...node.boxes] : node.children.flatMap(boxesIn);
}

export function findGroup(node, id) {
  if (!node) return null;
  if (node.type === "tabs") return node.boxes.includes(id) ? node : null;
  for (const child of node.children) {
    const group = findGroup(child, id);
    if (group) return group;
  }
  return null;
}

function parentOf(node, target) {
  if (!node || node.type === "tabs") return null;
  for (const child of node.children) {
    if (child === target) return node;
    const parent = parentOf(child, target);
    if (parent) return parent;
  }
  return null;
}

// Removes empty groups, collapses single-child splits and merges a split into a
// parent of the same direction, sharing out its size.
export function normalise(node) {
  if (!node) return null;
  if (node.type === "tabs") {
    if (!node.boxes.length) return null;
    return { type: "tabs", boxes: [...node.boxes], active: node.boxes.includes(node.active) ? node.active : node.boxes[0] };
  }
  const children = [], sizes = [];
  node.children.forEach((child, index) => {
    const kept = normalise(child);
    if (!kept) return;
    const size = Math.max(1, node.sizes[index] || 1);
    if (kept.type === node.type) {
      const total = kept.sizes.reduce((sum, part) => sum + part, 0);
      kept.children.forEach((grandchild, at) => { children.push(grandchild); sizes.push(Math.max(1, size * kept.sizes[at] / total)); });
    } else {
      children.push(kept);
      sizes.push(size);
    }
  });
  if (!children.length) return null;
  return children.length === 1 ? children[0] : { type: node.type, children, sizes };
}

export function removeBox(tree, id) {
  const next = structuredClone(tree);
  const group = findGroup(next, id);
  if (!group) return next;
  const index = group.boxes.indexOf(id);
  group.boxes.splice(index, 1);
  if (group.active === id) group.active = group.boxes[Math.min(index, group.boxes.length - 1)];
  return normalise(next);
}

// Places a box that is not in the tree. zone "center" stacks it with target's
// group; a side splits that group, or with no target docks along that side of
// the whole layout. extent is the target's current length across the split.
export function insertBox(tree, id, target, zone, extent = 600) {
  const fresh = { type: "tabs", boxes: [id], active: id };
  if (!tree) return fresh;
  const next = structuredClone(tree);
  const group = target == null ? null : findGroup(next, target);
  if (zone === "center") {
    if (!group) return insertBox(tree, id, null, "right", extent);
    group.boxes.push(id);
    group.active = id;
    return next;
  }
  const [type, before] = SIDES[zone];
  const node = group ?? next;
  const share = group ? extent / 2 : extent / 4;
  const parent = group ? parentOf(next, group) : null;
  const holder = parent?.type === type ? parent : !group && next.type === type ? next : null;
  if (holder) {
    const index = holder === next && !group ? (before ? 0 : next.children.length) : holder.children.indexOf(node) + (before ? 0 : 1);
    if (group) holder.sizes[holder.children.indexOf(node)] = Math.max(1, extent - share);
    holder.children.splice(index, 0, fresh);
    holder.sizes.splice(index, 0, share);
    return next;
  }
  const split = { type, children: before ? [fresh, node] : [node, fresh],
    sizes: before ? [share, Math.max(1, extent - share)] : [Math.max(1, extent - share), share] };
  if (!parent) return split;
  parent.children[parent.children.indexOf(node)] = split;
  return next;
}

// Moves a box beside or into the group holding target (null: the layout's edge).
// A target in the box's own group means one of its other boxes.
export function moveBox(tree, id, target, zone, extent) {
  if (target === id) {
    target = findGroup(tree, id)?.boxes.find((box) => box !== id);
    if (target === undefined) return tree;
  }
  return insertBox(removeBox(tree, id), id, target, zone, extent);
}

export function activateBox(tree, id) {
  const next = structuredClone(tree);
  const group = findGroup(next, id);
  if (group) group.active = id;
  return next;
}

// Same arrangement, ignoring sizes.
export function sameShape(a, b) {
  const shape = (node) => !node ? null : node.type === "tabs" ? [node.boxes, node.active] : [node.type, node.children.map(shape)];
  return JSON.stringify(shape(a)) === JSON.stringify(shape(b));
}

export function validLayout(node, ids, seen = new Set()) {
  if (!node || typeof node !== "object") return false;
  if (node.type === "tabs") {
    return Array.isArray(node.boxes) && node.boxes.length > 0 && node.boxes.includes(node.active)
      && node.boxes.every((id) => ids.includes(id) && !seen.has(id) && seen.add(id));
  }
  return (node.type === "row" || node.type === "column") && Array.isArray(node.children) && node.children.length > 1
    && Array.isArray(node.sizes) && node.sizes.length === node.children.length
    && node.sizes.every((size) => Number.isFinite(size) && size > 0)
    && node.children.every((child) => validLayout(child, ids, seen));
}

// A stored layout reduced to the boxes in ids (a box can be registered in one
// mode and not another), repaired; null when nothing valid is left.
export function pruneLayout(node, ids) {
  const strip = (part) => {
    if (!part || typeof part !== "object") return part;
    if (part.type === "tabs") return Array.isArray(part.boxes) ? { ...part, boxes: part.boxes.filter((id) => ids.includes(id)) } : part;
    return Array.isArray(part.children) ? { ...part, children: part.children.map(strip) } : part;
  };
  try {
    const pruned = normalise(strip(node));
    return validLayout(pruned, ids) ? pruned : null;
  } catch {
    return null;
  }
}

// ---- Rendering and interaction.

const div = (className) => Object.assign(document.createElement("div"), { className });
const lengthAcross = (rect, zone) => (zone === "left" || zone === "right" ? rect.width : rect.height);
const inside = (rect, x, y) => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
const icons = {
  menu: icon("more").outerHTML,
  close: icon("close").outerHTML,
  minimise: icon("minimise").outerHTML,
};

function part(rect, zone, fraction) {
  const { left, top, width, height } = rect;
  if (zone === "left") return { left, top, width: width * fraction, height };
  if (zone === "right") return { left: left + width * (1 - fraction), top, width: width * fraction, height };
  if (zone === "top") return { left, top, width, height: height * fraction };
  if (zone === "bottom") return { left, top: top + height * (1 - fraction), width, height: height * fraction };
  return { left, top, width, height };
}

// options:
//   root: the element the layout fills.
//   boxes: [{ id, element, title?, icon?, home? }]. element holds a
//     [data-dock-header] element; title defaults to that header's h2 text; icon
//     is an element cloned into tabs; home lists [targetId | null, zone] places
//     to reopen the box, the first whose target is open (or null) is used.
//   layout: the default tree. storageKey, version: where the layout is kept.
//   fill: the box whose split child takes the remaining space.
//   narrow: a media query under which dragging and resizing are off.
//   onVisibility(id, visible): a box became shown or hidden (closed or an
//     inactive tab; isOpen tells them apart).
//   emptyText: shown when every box is closed.
// Closing a box (its header button, its menu or Boxes) minimises it: it leaves
// the layout and waits as a tab in the tray (tray.js) until restored. A layout
// applied later that includes it takes it out of the tray.
export function createDock({ root, boxes, layout, storageKey, version = 1, fill, narrow = "not all",
  onVisibility = () => {}, emptyText = "All boxes are closed." }) {
  const byId = new Map(boxes.map((box) => [box.id, box]));
  const ids = boxes.map(({ id }) => id);
  const media = matchMedia(narrow);
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const holder = div("dock-closed");
  holder.hidden = true;
  const empty = Object.assign(document.createElement("p"), { className: "dock-empty muted", textContent: emptyText });
  const menu = createMenu();
  let menuButton = null;
  // Boxes the user minimised, in the order they went to the tray.
  const minimised = new Set();
  let tree = load();
  let elements = new Map();
  let groups = [];
  let visible = new Set();
  let placedBefore = null, glideTimer = 0;

  const title = (id) => byId.get(id).title;
  const titles = (node) => boxesIn(node).map(title).join(", ");
  const groupWith = (id) => groups.find(({ node }) => node.boxes.includes(id));

  for (const box of boxes) decorate(box);
  render();
  syncTray();

  // A stored box that is not registered now is left out of what is shown; the
  // stored layout keeps it until the user next changes or resizes the layout.
  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (saved?.version === version) {
        for (const id of Array.isArray(saved.minimised) ? saved.minimised : []) if (ids.includes(id)) minimised.add(id);
        const pruned = saved.layout === null ? null : pruneLayout(saved.layout, ids);
        if (saved.layout === null || pruned) return pruned;
      }
    } catch {}
    return structuredClone(layout);
  }

  function save() {
    try { localStorage.setItem(storageKey, JSON.stringify({ version, layout: tree, minimised: [...minimised] })); } catch {}
  }

  function decorate(box) {
    box.header = box.element.querySelector("[data-dock-header]");
    box.title ??= box.header.querySelector("h2")?.textContent.trim() ?? box.id;
    const controls = div("dock-controls");
    const options = Object.assign(document.createElement("button"), { type: "button", className: "dock-control", innerHTML: icons.menu,
      title: `${box.title} box options` });
    options.setAttribute("aria-label", `${box.title} box options`);
    options.setAttribute("aria-haspopup", "menu");
    options.setAttribute("aria-expanded", "false");
    options.onclick = () => menu.show(options, boxMenu(box.id));
    const close = Object.assign(document.createElement("button"), { type: "button", className: "dock-control", innerHTML: icons.minimise,
      title: `Minimise ${box.title}` });
    close.setAttribute("aria-label", `Minimise ${box.title}`);
    close.onclick = () => closeBox(box.id);
    controls.append(options, close);
    box.header.append(controls);
    box.header.addEventListener("pointerdown", (event) => beginDrag(event, box.id));
    // busy.js marks a box that is working; its stacked tab shows a dot.
    box.element.addEventListener("busychange", () => root.querySelector(`.dock-tab[data-box="${box.id}"]`)
      ?.classList.toggle("dock-tab-busy", "busy" in box.element.dataset));
  }

  // ---- Rendering

  function render() {
    // Boxes glide from their old rectangles (not on the first render, when
    // stacked narrow or under reduced motion): measure them as they are seen now.
    const glide = placedBefore !== null && !media.matches && !reducedMotion.matches;
    const before = new Map();
    if (glide) {
      for (const box of boxes) {
        const rect = box.element.getBoundingClientRect();
        if (rect.width && rect.height) before.set(box, rect);
      }
    }
    settle();
    // Moving an element resets its scroll offsets and drops its focus: keep them.
    const scrolled = [];
    for (const { element } of boxes) {
      for (const node of [element, ...element.querySelectorAll("*")]) {
        if (node.scrollTop || node.scrollLeft) scrolled.push([node, node.scrollTop, node.scrollLeft]);
      }
    }
    const focused = document.activeElement;
    for (const box of boxes) box.header.querySelector(".dock-tabs")?.remove();
    elements = new Map();
    groups = [];
    const content = tree ? build(tree) : empty;
    const placed = new Set(boxesIn(tree));
    for (const box of boxes) if (!placed.has(box.id)) holder.append(box.element);
    root.replaceChildren(content, holder);
    for (const [node, top, left] of scrolled) { node.scrollTop = top; node.scrollLeft = left; }
    if (focused?.isConnected && focused !== document.activeElement) focused.focus({ preventScroll: true });
    if (glide) animate(before, placedBefore);
    placedBefore = placed;
    const shown = new Set(groups.map(({ node }) => node.active));
    const changed = ids.filter((id) => shown.has(id) !== visible.has(id));
    visible = shown;
    for (const id of changed) onVisibility(id, shown.has(id));
  }

  // FLIP: each box that moved or resized starts at its old rectangle and
  // transitions to none; a newly opened box fades in; a closed one just goes.
  // Only transform and opacity change, so focus and pointer input are untouched.
  function animate(before, placed) {
    const moving = [];
    for (const box of boxes) {
      const { element } = box;
      const now = element.getBoundingClientRect();
      if (!now.width || !now.height) continue;
      const was = before.get(box);
      if (was) {
        const dx = was.left - now.left, dy = was.top - now.top, sx = was.width / now.width, sy = was.height / now.height;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sx - 1) < .01 && Math.abs(sy - 1) < .01) continue;
        element.style.transformOrigin = "0 0";
        element.style.transform = `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`;
      } else if (!placed.has(box.id)) element.style.opacity = "0";
      else continue;
      moving.push(element);
    }
    if (!moving.length) return;
    // Groups clip their boxes; let a box travel across them while it glides.
    root.classList.add("dock-gliding");
    void root.offsetWidth;
    for (const element of moving) {
      element.style.transition = "transform var(--motion) var(--ease), opacity var(--motion) var(--ease)";
      element.style.transform = "";
      element.style.opacity = "";
    }
    const duration = parseFloat(getComputedStyle(root).getPropertyValue("--motion")) || 160;
    glideTimer = setTimeout(settle, duration + 60);
  }

  // Clears every glide style. A leftover transform would make the box a
  // containing block for fixed-position popovers and break overlay hit-testing.
  function settle() {
    clearTimeout(glideTimer);
    root.classList.remove("dock-gliding");
    for (const { element } of boxes) {
      for (const name of ["transform", "transform-origin", "transition", "opacity"]) element.style.removeProperty(name);
    }
  }

  function build(node) {
    let element;
    if (node.type === "tabs") {
      element = div("dock-group");
      for (const id of node.boxes) {
        const box = byId.get(id);
        box.element.hidden = id !== node.active;
        box.element.classList.toggle("dock-stacked", node.boxes.length > 1);
        element.append(box.element);
      }
      if (node.boxes.length > 1) {
        const { header } = byId.get(node.active);
        const heading = header.querySelector("h2");
        if (heading) heading.after(tabStrip(node));
        else header.prepend(tabStrip(node));
      }
      groups.push({ node, element });
    } else {
      element = div(`dock-split dock-${node.type}`);
      node.children.forEach((child, index) => {
        if (index) element.append(splitter(node, index - 1));
        element.append(build(child));
      });
    }
    elements.set(node, element);
    if (node.type !== "tabs") applySizes(node);
    return element;
  }

  function applySizes(node) {
    const filled = node.children.findIndex((child) => boxesIn(child).includes(fill));
    node.children.forEach((child, index) => {
      const element = elements.get(child);
      const size = node.sizes[index];
      element.style.flex = filled < 0 ? `${size} 1 0px` : index === filled ? "1 1 0px" : `0 1 ${size}px`;
      element.classList.toggle("dock-fill", index === filled);
    });
  }

  function tabStrip(node) {
    const strip = div("tabs dock-tabs");
    strip.setAttribute("role", "group");
    strip.setAttribute("aria-label", "Stacked boxes");
    for (const id of node.boxes) {
      const box = byId.get(id);
      const tab = Object.assign(document.createElement("button"), { type: "button", className: "dock-tab", title: box.title });
      tab.dataset.box = id;
      tab.setAttribute("aria-label", box.title);
      tab.setAttribute("aria-pressed", String(id === node.active));
      tab.classList.toggle("dock-tab-busy", "busy" in box.element.dataset);
      if (box.icon) tab.append(box.icon.cloneNode(true));
      tab.append(Object.assign(document.createElement("span"), { className: "dock-tab-label", textContent: box.title }));
      tab.onclick = () => {
        change(activateBox(tree, id));
        root.querySelector(`.dock-tab[data-box="${id}"]`)?.focus();
      };
      strip.append(tab);
    }
    return strip;
  }

  function splitter(node, index) {
    const row = node.type === "row";
    const axis = row ? "width" : "height";
    const min = row ? MIN_WIDTH : MIN_HEIGHT;
    const handle = div("workspace-resizer dock-splitter");
    handle.tabIndex = 0;
    handle.setAttribute("role", "separator");
    handle.setAttribute("aria-orientation", row ? "vertical" : "horizontal");
    handle.setAttribute("aria-label", `Resize ${titles(node.children[index])} and ${titles(node.children[index + 1])}`);
    handle.setAttribute("aria-valuemin", min);
    const measure = () => node.children.map((child) => elements.get(child).getBoundingClientRect()[axis]);
    // The least sizes of the two sides, as desk.css holds them: the fill box
    // keeps FILL_SHARE of the split.
    const floors = () => {
      const filled = node.children.findIndex((child) => boxesIn(child).includes(fill));
      const share = FILL_SHARE * elements.get(node).getBoundingClientRect()[axis];
      return [index, index + 1].map((at) => (at === filled ? Math.max(min, share) : min));
    };
    const describe = () => {
      const sizes = measure(), [least, other] = floors();
      handle.setAttribute("aria-valuemin", Math.round(least));
      handle.setAttribute("aria-valuenow", Math.round(sizes[index]));
      handle.setAttribute("aria-valuemax", Math.round(sizes[index] + sizes[index + 1] - other));
    };
    // Never steps against delta, and never shrinks a side at or below its least size.
    const resize = (start, delta) => {
      const [least, other] = floors();
      const step = Math.max(Math.min(0, least - start[index]), Math.min(Math.max(0, start[index + 1] - other), delta));
      const sizes = [...start];
      sizes[index] += step;
      sizes[index + 1] -= step;
      node.sizes = sizes.map((size) => Math.max(1, size));
      applySizes(node);
      describe();
    };
    let drag;
    handle.onfocus = describe;
    handle.onpointerdown = (event) => {
      if (event.button !== 0 || media.matches) return;
      drag = { at: row ? event.clientX : event.clientY, sizes: measure() };
      handle.setPointerCapture(event.pointerId);
      handle.focus();
    };
    handle.onpointermove = (event) => {
      if (drag) resize(drag.sizes, (row ? event.clientX : event.clientY) - drag.at);
    };
    handle.onlostpointercapture = () => {
      if (!drag) return;
      drag = undefined;
      save();
    };
    handle.onkeydown = (event) => {
      const delta = (row ? { ArrowLeft: -STEP, ArrowRight: STEP } : { ArrowUp: -STEP, ArrowDown: STEP })[event.key];
      if (!delta || media.matches) return;
      event.preventDefault();
      resize(measure(), delta);
      save();
    };
    return handle;
  }

  // Records the rendered sizes in the tree before it changes shape.
  function syncSizes() {
    if (!tree || media.matches || !root.offsetWidth) return;
    (function walk(node) {
      if (node.type === "tabs") return;
      const axis = node.type === "row" ? "width" : "height";
      const sizes = node.children.map((child) => elements.get(child)?.getBoundingClientRect()[axis] ?? 0);
      if (sizes.every((size) => size > 0)) node.sizes = sizes;
      node.children.forEach(walk);
    })(tree);
  }

  function change(next) {
    if (sameShape(next, tree)) return;
    tree = next;
    render();
    save();
  }

  // ---- Operations

  // Tray tabs for minimised boxes; a box back in the layout leaves the tray.
  function syncTray() {
    for (const id of minimised) {
      if (findGroup(tree, id)) { minimised.delete(id); trayRemove("box:" + id); continue; }
      const box = byId.get(id);
      trayAdd("box:" + id, { label: box.title, icon: box.icon ?? box.header.querySelector("h2 .icon"), restore: () => openBox(id) });
    }
  }

  function extentOf(target, zone) {
    const element = target == null ? root : groupWith(target)?.element;
    return (element && lengthAcross(element.getBoundingClientRect(), zone)) || 600;
  }

  function openBox(id) {
    if (minimised.delete(id)) { trayRemove("box:" + id); save(); }
    if (findGroup(tree, id)) return change(activateBox(tree, id));
    syncSizes();
    const [target, zone] = byId.get(id).home?.find(([near]) => near == null || findGroup(tree, near)) ?? [null, "right"];
    change(insertBox(tree, id, target, zone, extentOf(target, zone)));
  }

  function closeBox(id) {
    if (!findGroup(tree, id)) return;
    syncSizes();
    minimised.add(id);
    change(removeBox(tree, id));
    syncTray();
    if (document.activeElement === document.body) menuButton?.focus();
  }

  // The nearest group on one side of a group, overlapping it across that side.
  function neighbour(group, side) {
    const own = group.element.getBoundingClientRect();
    let best = null, bestGap = Infinity, bestOverlap = 0;
    for (const other of groups) {
      if (other === group) continue;
      const rect = other.element.getBoundingClientRect();
      const gap = { left: own.left - rect.right, right: rect.left - own.right, top: own.top - rect.bottom, bottom: rect.top - own.bottom }[side];
      const overlap = side === "left" || side === "right"
        ? Math.min(own.bottom, rect.bottom) - Math.max(own.top, rect.top)
        : Math.min(own.right, rect.right) - Math.max(own.left, rect.left);
      if (gap < -2 || overlap <= 0) continue;
      if (gap < bestGap - 1 || (Math.abs(gap - bestGap) <= 1 && overlap > bestOverlap)) {
        best = other; bestGap = gap; bestOverlap = overlap;
      }
    }
    return best;
  }

  // Move a box one place towards a side: out of its stack, past its
  // neighbour, or to the layout's edge. Null when nothing would change.
  function moved(id, side) {
    const group = groupWith(id);
    if (!group) return null;
    syncSizes();
    let target = null, element = root;
    if (group.node.boxes.length > 1) {
      target = id;
      element = group.element;
    } else {
      const near = neighbour(group, side);
      if (near) { target = near.node.active; element = near.element; }
    }
    const result = moveBox(tree, id, target, side, lengthAcross(element.getBoundingClientRect(), side) || 600);
    return sameShape(result, tree) ? null : result;
  }

  function boxMenu(id) {
    return () => {
      const items = [["left", "Move left"], ["right", "Move right"], ["top", "Move up"], ["bottom", "Move down"]]
        .map(([side, label]) => ({ label, disabled: !moved(id, side), action: () => { const result = moved(id, side); if (result) change(result); } }));
      const others = groups.filter(({ node }) => !node.boxes.includes(id));
      if (others.length) items.push("-");
      for (const { node } of others) {
        items.push({ label: `Stack with ${titles(node)}`, action: () => change(moveBox(tree, id, node.active, "center")) });
      }
      items.push("-", { label: `Minimise ${title(id)}`, action: () => closeBox(id) });
      return items;
    };
  }

  // ---- Dragging a box by its header or tab

  function dropAt(id, x, y) {
    if (!tree) return null;
    const area = root.getBoundingClientRect();
    if (!inside(area, x, y)) return null;
    const [edge, distance] = Object.entries({ left: x - area.left, right: area.right - x, top: y - area.top, bottom: area.bottom - y })
      .sort((a, b) => a[1] - b[1])[0];
    let drop;
    if (distance < EDGE) {
      drop = { target: null, zone: edge, rect: part(area, edge, 1 / 4), extent: lengthAcross(area, edge) };
    } else {
      const group = groups.find(({ element }) => inside(element.getBoundingClientRect(), x, y));
      if (!group) return null;
      const rect = group.element.getBoundingClientRect();
      const fx = (x - rect.left) / rect.width, fy = (y - rect.top) / rect.height;
      const [side, nearness] = Object.entries({ left: fx, right: 1 - fx, top: fy, bottom: 1 - fy }).sort((a, b) => a[1] - b[1])[0];
      const zone = nearness < .25 ? side : "center";
      const own = group.node.boxes.includes(id);
      if (own && zone === "center") return null;
      drop = { target: own ? id : group.node.active, zone, rect: part(rect, zone, 1 / 2), extent: lengthAcross(rect, zone) };
    }
    const result = moveBox(tree, id, drop.target, drop.zone, drop.extent);
    return sameShape(result, tree) ? null : { ...drop, result };
  }

  function beginDrag(event, owner) {
    if (event.button !== 0 || media.matches) return;
    const tab = event.target.closest(".dock-tab");
    if (!tab && event.target.closest("button, select, input, textarea, a, label, summary, [contenteditable]")) return;
    const id = tab?.dataset.box ?? owner;
    const handle = event.currentTarget;
    const pointer = event.pointerId;
    const origin = [event.clientX, event.clientY];
    let preview = null, drop = null;
    const swallow = (click) => { click.stopPropagation(); click.preventDefault(); };
    const move = (moveEvent) => {
      if (moveEvent.pointerId !== pointer) return;
      // Released where no pointerup reached us (outside the window): a touch or
      // pen in contact, like a held mouse button, reports button 1 down.
      if (!(moveEvent.buttons & 1)) { stop(); return; }
      if (!preview) {
        if (Math.hypot(moveEvent.clientX - origin[0], moveEvent.clientY - origin[1]) < DRAG_START) return;
        menu.hide();
        syncSizes();
        preview = div("dock-preview");
        preview.hidden = true;
        root.append(preview);
        root.classList.add("dock-dragging");
        try { handle.setPointerCapture(pointer); } catch {}
      }
      drop = dropAt(id, moveEvent.clientX, moveEvent.clientY);
      preview.hidden = !drop;
      if (!drop) return;
      const area = root.getBoundingClientRect();
      Object.assign(preview.style, {
        left: `${drop.rect.left - area.left - root.clientLeft}px`, top: `${drop.rect.top - area.top - root.clientTop}px`,
        width: `${drop.rect.width}px`, height: `${drop.rect.height}px`,
      });
    };
    const finish = (endEvent) => {
      if (endEvent.pointerId !== pointer) return;
      stop();
      if (endEvent.type === "pointerup" && drop) change(drop.result);
    };
    const cancel = (key) => {
      if (key.key !== "Escape" || !preview) return;
      key.preventDefault();
      key.stopPropagation();
      stop();
    };
    // Every way out of the drag passes here (a drop is applied after it); it
    // leaves the layout alone and is safe to call twice.
    const listeners = [["pointermove", move], ["pointerup", finish], ["pointercancel", finish], ["keydown", cancel, true], ["blur", stop]];
    function stop() {
      for (const [type, listener, capture] of listeners) removeEventListener(type, listener, capture);
      if (!preview) return;
      preview.remove();
      preview = null;
      root.classList.remove("dock-dragging");
      // The click that ends a drag is not a press of the header or tab.
      addEventListener("click", swallow, true);
      setTimeout(() => removeEventListener("click", swallow, true));
    }
    for (const [type, listener, capture] of listeners) addEventListener(type, listener, capture);
  }

  // Replaces the whole arrangement, leaving out boxes that are not registered;
  // false when nothing valid is left.
  function apply(next) {
    const pruned = pruneLayout(next, ids);
    if (!pruned) return false;
    tree = pruned;
    render();
    syncTray();
    save();
    return true;
  }

  function reset() {
    apply(layout);
  }

  return {
    // Share the live boxes between workspaces without sharing their arrangement.
    useLayout(key, initial) {
      if (storageKey === key) return;
      for (const id of minimised) trayRemove("box:" + id);
      minimised.clear();
      storageKey = key;
      layout = initial;
      tree = load();
      render();
      syncTray();
    },
    open: openBox,
    close: closeBox,
    isVisible: (id) => visible.has(id),
    // In the layout, shown or as an inactive tab; isVisible is false for both closed and inactive.
    isOpen: (id) => Boolean(findGroup(tree, id)),
    reset,
    apply,
    // A copy of the current tree with its rendered sizes; null when every box is closed.
    layout() {
      syncSizes();
      return structuredClone(tree);
    },
    // A button that opens the layouts (menu entries from layouts(), then Reset
    // layout) and the list of boxes, ticked when open.
    boxesMenu(button, layouts = () => []) {
      menuButton = button;
      button.setAttribute("aria-haspopup", "menu");
      button.setAttribute("aria-expanded", "false");
      button.addEventListener("click", () => menu.show(button, () => [
        { group: "Layouts", entries: [...layouts(), { label: "Reset layout", action: reset }] },
        "-",
        { group: "Boxes", entries: boxes.map(({ id }) => ({ label: title(id), checked: Boolean(findGroup(tree, id)),
          action: () => (findGroup(tree, id) ? closeBox(id) : openBox(id)) })) },
      ]));
    },
  };
}

// One shared popup menu of buttons, shown beside the button that opened it.
// Entries: "-" (separator); { group, entries } (labelled group); or
// { label, action, disabled?, title?, checked?, radio?, remove?: { label, action } }.
// checked makes a checkbox item, or a radio item with radio; remove adds a
// delete button after the item that keeps the menu open.
function createMenu() {
  const element = div("dock-menu");
  element.setAttribute("role", "menu");
  element.popover = "auto";
  document.body.append(element);
  let anchor = null, closed = { anchor: null, at: 0 }, entries = () => [];
  const enabled = () => [...element.querySelectorAll("[role^=menuitem]:not(:disabled)")];
  element.addEventListener("toggle", (event) => {
    if (event.newState !== "closed" || !anchor) return;
    anchor.setAttribute("aria-expanded", "false");
    if (document.activeElement === document.body || element.contains(document.activeElement)) anchor.focus({ preventScroll: true });
    closed = { anchor, at: performance.now() };
    anchor = null;
  });
  element.addEventListener("keydown", (event) => {
    if (event.key === "Tab") { element.hidePopover(); return; }
    const items = enabled();
    const at = items.indexOf(document.activeElement);
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[event.key];
    if (next === undefined || !items.length) return;
    event.preventDefault();
    items[(next + items.length) % items.length].focus();
  });
  const hide = () => { if (element.matches(":popover-open")) element.hidePopover(); };
  function build(entry) {
    if (entry === "-") {
      const separator = div("dock-menu-separator");
      separator.setAttribute("role", "separator");
      return separator;
    }
    if (entry.group) {
      const group = div("dock-menu-group");
      group.setAttribute("role", "group");
      group.setAttribute("aria-label", entry.group);
      const heading = Object.assign(div("dock-menu-heading"), { textContent: entry.group });
      heading.setAttribute("aria-hidden", "true");
      group.append(heading, ...entry.entries.map(build));
      return group;
    }
    const item = Object.assign(document.createElement("button"), { type: "button", textContent: entry.label, disabled: Boolean(entry.disabled) });
    if (entry.title) item.title = entry.title;
    item.setAttribute("role", entry.checked === undefined ? "menuitem" : entry.radio ? "menuitemradio" : "menuitemcheckbox");
    if (entry.checked !== undefined) item.setAttribute("aria-checked", String(entry.checked));
    item.onclick = () => { hide(); entry.action(); };
    if (!entry.remove) return item;
    const row = div("dock-menu-row");
    row.setAttribute("role", "none");
    const remove = Object.assign(document.createElement("button"), { type: "button", className: "dock-menu-remove", innerHTML: icons.close,
      title: entry.remove.label });
    remove.setAttribute("role", "menuitem");
    remove.setAttribute("aria-label", entry.remove.label);
    remove.onclick = () => {
      const at = enabled().indexOf(remove);
      entry.remove.action();
      element.replaceChildren(...entries().map(build));
      const items = enabled();
      items[Math.min(at, items.length - 1)]?.focus();
    };
    row.append(item, remove);
    return row;
  }
  return {
    hide,
    show(button, list) {
      // A press on the open menu's own button closes it (light dismiss) and stops there.
      if (closed.anchor === button && performance.now() - closed.at < 400) return;
      hide();
      entries = list;
      element.replaceChildren(...entries().map(build));
      anchor = button;
      button.setAttribute("aria-expanded", "true");
      element.showPopover();
      const rect = button.getBoundingClientRect();
      const { offsetWidth: width, offsetHeight: height } = element;
      element.style.left = `${Math.max(8, Math.min(innerWidth - width - 8, rect.right - width))}px`;
      element.style.top = `${rect.bottom + 4 + height > innerHeight ? Math.max(8, rect.top - 4 - height) : rect.bottom + 4}px`;
      element.querySelector("[role^=menuitem]:not(:disabled)")?.focus();
    },
  };
}
