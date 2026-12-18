// The surrounding element owns scrolling and keyboard focus. Keep a small
// DOM window, plus the current keyboard row for aria-activedescendant.
// rowHeight is a number, or a function giving each item's height.
export function virtualList(viewport, rowHeight, renderRow) {
  const canvas = document.createElement("div");
  canvas.className = "virtual-canvas";
  canvas.setAttribute("role", "presentation");
  viewport.append(canvas);
  const heightOf = typeof rowHeight === "function" ? rowHeight : () => rowHeight;
  let items = [];
  let offsets = [0];
  let active = -1;
  let bounds = "";
  let frame = 0;

  // The last row starting at or above y.
  function rowAt(y) {
    let low = 0, high = items.length;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (offsets[middle] <= y) low = middle; else high = middle - 1;
    }
    return low;
  }

  function paint(force = false) {
    if (!viewport.clientHeight) return;
    const start = Math.max(0, rowAt(viewport.scrollTop) - 5);
    const end = Math.min(items.length, rowAt(viewport.scrollTop + viewport.clientHeight) + 6);
    const signature = `${start}:${end}:${active}`;
    if (!force && signature === bounds) return;
    bounds = signature;
    const rows = [];
    const append = (index) => {
      const row = renderRow(items[index], index);
      row.style.top = `${offsets[index]}px`;
      row.style.height = `${offsets[index + 1] - offsets[index]}px`;
      row.classList.add("virtual-row");
      rows.push(row);
    };
    if (active >= 0 && active < start) append(active);
    for (let index = start; index < end; index++) append(index);
    if (active >= end && active < items.length) append(active);
    canvas.replaceChildren(...rows);
    const activeRow = active < 0 ? null : rows.find((row) => row.dataset.active === "true");
    if (activeRow?.id) viewport.setAttribute("aria-activedescendant", activeRow.id);
    else viewport.removeAttribute("aria-activedescendant");
  }

  viewport.addEventListener("scroll", () => {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; paint(); });
  }, { passive: true });
  new ResizeObserver(() => paint(true)).observe(viewport);

  function setActive(index, reveal = false) {
    active = index;
    if (active >= 0 && reveal) {
      const top = offsets[active];
      const bottom = offsets[active + 1];
      if (top < viewport.scrollTop) viewport.scrollTop = top;
      else if (bottom > viewport.scrollTop + viewport.clientHeight) viewport.scrollTop = bottom - viewport.clientHeight;
    }
    paint(true);
  }

  return {
    set(next, activeIndex, { start = false, reveal = false } = {}) {
      items = next;
      offsets = [0];
      for (const item of items) offsets.push(offsets.at(-1) + heightOf(item));
      canvas.style.height = `${offsets.at(-1)}px`;
      if (start) viewport.scrollTop = 0;
      setActive(activeIndex, reveal);
    },
    setActive,
  };
}
