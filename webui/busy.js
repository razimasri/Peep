// Processing feedback in the box that is waiting: a thin progress line along
// the top edge of its body, optional placeholder shapes in the form of what is
// coming, and the status phrase in a polite live region. One mechanism for
// every dock box (and other containers such as the Catalogue workbench).
//
//   const work = busy(box, { label, value, max, dim, announce, skeleton: { into, kind } });
//   work.update({ label, value, max });
//   work.done();
//
// box: a dock box, whose line sits along its header's lower edge, or any other
//   element, whose line sits just above it; null gives a handle that does nothing.
// value, max: only when the operation reports a real count; without them (or
//   with value: null) the line is indeterminate. Never invent a percentage.
// dim: the box keeps content already shown, dimmed slightly, while it refreshes.
// announce: false when the phrase is already in a visible live region.
// skeleton: placeholder shapes (skeleton(kind)) appended to into while this
//   operation waits, for a first load; removed when it is done.
// Nothing shows for work done within SHOW_DELAY, and a line once shown stays at
// least MIN_SHOWN. Overlapping operations keep the box busy until all are done,
// showing the most recent label. done() is safe to call more than once; call it
// on every exit path (success, error, superseded).
const SHOW_DELAY = 180, MIN_SHOWN = 320;
const states = new WeakMap();
// The icon registry (icons.js) is optional here: a missing module only drops the tick.
const icons = import("./icons.js").catch(() => null);

const known = ({ label, value, max } = {}) =>
  Object.fromEntries(Object.entries({ label, value, max }).filter(([, entry]) => entry !== undefined));

export function busy(target, options = {}) {
  if (!target) return { update() {}, done() {} };
  const state = states.get(target) ?? create(target);
  const op = { label: "", ...known(options), dim: Boolean(options.dim), announce: options.announce !== false,
    skeleton: options.skeleton, placeholder: null, finished: false, timer: 0 };
  state.ops.add(op);
  state.latest = op;
  clearTimeout(state.hideTimer);
  target.setAttribute("aria-busy", "true");
  // Where a placeholder already stands (an earlier request for the same box),
  // take over at once so the content beneath it does not show through.
  if (state.shown && op.skeleton?.into?.querySelector(":scope > .skeleton")) reveal(state, op);
  else op.timer = setTimeout(() => reveal(state, op), SHOW_DELAY);
  paint(state);
  return {
    update(next) {
      if (op.finished) return;
      Object.assign(op, known(next));
      state.latest = op;
      paint(state);
    },
    done: () => finish(state, op),
  };
}

// One live region for every box, outside them all: changes inside an
// aria-busy element may be held back by assistive technology.
let liveRegion;
function announcer() {
  if (!liveRegion) {
    liveRegion = document.createElement("span");
    liveRegion.className = "visually-hidden busy-status";
    liveRegion.setAttribute("role", "status");
    document.body.append(liveRegion);
  }
  return liveRegion;
}

function create(target) {
  const header = target.querySelector(":scope > [data-dock-header]");
  const line = document.createElement("progress");
  line.className = header ? "busy-line" : "busy-line busy-line-flow";
  const status = announcer();
  const state = { target, header, line, status, ops: new Set(), latest: null, shown: false, shownAt: 0, hideTimer: 0, announced: "" };
  states.set(target, state);
  return state;
}

function reveal(state, op) {
  op.timer = 0;
  if (op.finished) return;
  if (op.skeleton?.into) {
    op.placeholder = skeleton(op.skeleton.kind);
    op.skeleton.into.append(op.placeholder);
  }
  if (!state.shown) {
    state.shown = true;
    state.shownAt = performance.now();
    if (state.header) state.header.append(state.line);
    else state.target.before(state.line);
    state.target.dataset.busy = "";
    state.target.dispatchEvent(new Event("busychange"));
  }
  paint(state);
}

function paint(state) {
  const op = state.latest;
  state.target.classList.toggle("busy-dim", state.shown && [...state.ops].some(({ dim }) => dim));
  if (!op) return;
  const { line } = state;
  const label = op.label || "Working…";
  if (line.getAttribute("aria-label") !== label) {
    line.setAttribute("aria-label", label);
    line.title = label;
  }
  if (op.max > 0 && op.value != null) {
    line.max = op.max;
    line.value = Math.min(op.value, op.max);
  } else line.removeAttribute("value");
  // Announce a new phrase once; a changing count alone ("page 3 of 12") is not re-announced.
  const phrase = label.replace(/\d[\d,.]*/g, "#");
  if (state.shown && op.announce && phrase !== state.announced) {
    state.announced = phrase;
    state.status.textContent = label;
  }
}

function finish(state, op) {
  if (op.finished) return;
  op.finished = true;
  clearTimeout(op.timer);
  op.placeholder?.remove();
  state.ops.delete(op);
  if (state.latest === op) state.latest = [...state.ops].at(-1) ?? null;
  if (state.ops.size) { paint(state); return; }
  state.target.removeAttribute("aria-busy");
  paint(state);
  const left = state.shown ? MIN_SHOWN - (performance.now() - state.shownAt) : 0;
  if (left > 0) state.hideTimer = setTimeout(() => teardown(state), left);
  else teardown(state);
}

function teardown(state) {
  if (state.ops.size) return;
  state.line.remove();
  state.announced = "";
  if (!state.shown) return;
  state.shown = false;
  delete state.target.dataset.busy;
  state.target.dispatchEvent(new Event("busychange"));
}

// Grey placeholder shapes, aria-hidden: "rows" or "rows-compact" (question list
// rows at that density), "preview" (title, text lines and a figure), "page" (a
// page-shaped block) or "text" (a few lines).
export function skeleton(kind = "text") {
  const root = document.createElement("div");
  root.className = `skeleton skeleton-${kind}` + (kind === "rows-compact" ? " skeleton-rows" : "");
  root.setAttribute("aria-hidden", "true");
  const shape = (parent, className = "", width = "") => {
    const node = document.createElement("span");
    node.className = "skeleton-shape" + (className ? " " + className : "");
    if (width) node.style.width = width;
    parent.append(node);
  };
  const widths = ["94%", "86%", "97%", "72%", "90%", "64%"];
  if (kind === "rows" || kind === "rows-compact") {
    for (let index = 0; index < 10; index++) {
      const row = document.createElement("div");
      row.className = "skeleton-row";
      if (kind === "rows") {
        shape(row, "skeleton-heading", index % 2 ? "52%" : "44%");
        shape(row, "", widths[index % widths.length]);
        shape(row, "", widths[(index + 3) % widths.length]);
      } else shape(row, "", widths[index % widths.length]);
      root.append(row);
    }
  } else if (kind === "page") shape(root, "skeleton-sheet");
  else {
    if (kind === "preview") shape(root, "skeleton-title");
    widths.slice(0, kind === "preview" ? 4 : 3).forEach((width) => shape(root, "", width));
    if (kind === "preview") {
      shape(root, "skeleton-figure");
      widths.slice(2).forEach((width) => shape(root, "", width));
    }
  }
  return root;
}

// A brief tick beside a confirmation that has really happened ("Copied",
// a successful save). The confirmation text stays: it is what is announced.
export function tick(target) {
  if (!target) return;
  void icons.then((module) => {
    if (!module?.icon || !target.isConnected) return;
    target.querySelector(":scope > .confirm-tick")?.remove();
    const mark = module.icon("check");
    mark.classList.add("confirm-tick");
    target.append(mark);
    setTimeout(() => mark.remove(), 1600);
  });
}
