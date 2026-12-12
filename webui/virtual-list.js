// The surrounding element owns scrolling and keyboard focus. Keep a small
// DOM window, plus the current keyboard row for aria-activedescendant.
export function virtualList(viewport, rowHeight, renderRow) {
  const canvas = document.createElement("div");
  canvas.className = "virtual-canvas";
  canvas.setAttribute("role", "presentation");
  viewport.append(canvas);
  let items = [];
  let active = -1;
  let bounds = "";
  let frame = 0;

  function paint(force = false) {
    if (!viewport.clientHeight) return;
    const start = Math.max(0, Math.floor(viewport.scrollTop / rowHeight) - 5);
    const end = Math.min(items.length, Math.ceil((viewport.scrollTop + viewport.clientHeight) / rowHeight) + 5);
    const signature = `${start}:${end}:${active}`;
    if (!force && signature === bounds) return;
    bounds = signature;
    const rows = [];
    const append = (index) => {
      const row = renderRow(items[index], index);
      row.style.top = `${index * rowHeight}px`;
      row.style.height = `${rowHeight}px`;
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
      const top = active * rowHeight;
      const bottom = top + rowHeight;
      if (top < viewport.scrollTop) viewport.scrollTop = top;
      else if (bottom > viewport.scrollTop + viewport.clientHeight) viewport.scrollTop = bottom - viewport.clientHeight;
    }
    paint(true);
  }

  return {
    set(next, activeIndex, { start = false, reveal = false } = {}) {
      items = next;
      canvas.style.height = `${items.length * rowHeight}px`;
      if (start) viewport.scrollTop = 0;
      setActive(activeIndex, reveal);
    },
    setActive,
  };
}
