import { button, element, icon } from "./ui.js";

const bankDrag = "application/x-peep-question";
const timelineDrag = "application/x-peep-timeline-question";

export function createTimeline(host, { onInsert, onMove, onRemove, onSelect }) {
  const track = element("div", "", "exam-timeline-track");
  const list = element("ol", "", "exam-timeline-list");
  list.setAttribute("role", "list");
  list.setAttribute("aria-label", "Exam question order");

  const empty = element("p", "", "exam-timeline-empty");
  empty.append(icon("assessments"), "Drag questions here, or add them from the question bank.");
  const marker = element("span", "", "exam-timeline-marker");
  marker.hidden = true;
  marker.setAttribute("aria-hidden", "true");

  track.append(list, empty, marker);
  host.classList.add("exam-timeline");
  host.tabIndex = 0;
  host.setAttribute("role", "region");
  host.setAttribute("aria-label", "Exam timeline");
  host.replaceChildren(track);

  let cards = [];
  let draggedCard = null;
  let dragX = 0;
  let scrollFrame = 0;

  function hideDropTarget() {
    cancelAnimationFrame(scrollFrame);
    scrollFrame = 0;
    marker.hidden = true;
    host.classList.remove("is-drop-target");
  }

  function finishDrag() {
    draggedCard?.classList.remove("is-dragged");
    draggedCard = null;
    hideDropTarget();
  }

  function slotAt(x) {
    const trackX = x - track.getBoundingClientRect().left;
    let start = 0;
    let end = cards.length;
    while (start < end) {
      const middle = Math.floor((start + end) / 2);
      const card = cards[middle];
      if (trackX < card.offsetLeft + card.offsetWidth / 2) end = middle;
      else start = middle + 1;
    }
    return start;
  }

  function showDropTarget(slot) {
    host.classList.add("is-drop-target");
    if (!cards.length) return;
    const before = cards[slot - 1];
    const after = cards[slot];
    const gutter = cards[0].offsetLeft;
    const left = before ? before.offsetLeft + before.offsetWidth : after.offsetLeft - gutter;
    const right = after ? after.offsetLeft : left + gutter;
    marker.style.left = `${(left + right) / 2}px`;
    marker.hidden = false;
  }

  function scrollAtEdge() {
    scrollFrame = 0;
    const { left, right, width } = host.getBoundingClientRect();
    const edge = Math.min(56, width / 4);
    const speed = dragX < left + edge ? dragX - left - edge : Math.max(0, dragX - right + edge);
    const previous = host.scrollLeft;
    if (speed) host.scrollLeft += Math.sign(speed) * Math.max(1, Math.round(Math.abs(speed) / 4));
    if (host.scrollLeft !== previous) {
      showDropTarget(slotAt(dragX));
      scrollFrame = requestAnimationFrame(scrollAtEdge);
    }
  }

  function dragKind(data) {
    if (draggedCard && data.types.includes(timelineDrag)) return "move";
    if (data.types.includes(bankDrag)) return "copy";
    return null;
  }

  host.addEventListener("dragover", (event) => {
    const kind = dragKind(event.dataTransfer);
    if (!kind) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = kind;
    dragX = event.clientX;
    showDropTarget(slotAt(dragX));
    if (!scrollFrame) scrollFrame = requestAnimationFrame(scrollAtEdge);
  });

  host.addEventListener("dragleave", (event) => {
    if (!host.contains(event.relatedTarget)) hideDropTarget();
  });

  host.addEventListener("drop", (event) => {
    const kind = dragKind(event.dataTransfer);
    if (!kind) return;
    event.preventDefault();
    const slot = slotAt(event.clientX);
    const from = cards.indexOf(draggedCard);
    const id = kind === "copy" ? event.dataTransfer.getData(bankDrag) : "";
    finishDrag();
    if (kind === "move") {
      // A slot is a gap in the original list, including the two sides of the dragged card.
      if (from !== -1 && slot !== from && slot !== from + 1) onMove(from, slot);
    } else if (id) {
      onInsert(id, slot);
    }
  });

  function control(action, label, symbol, run) {
    const node = button("", run);
    node.className = "exam-timeline-control";
    node.dataset.action = action;
    node.title = label;
    node.setAttribute("aria-label", label);
    node.append(icon(symbol));
    return node;
  }

  function render(items, selectedId) {
    const focused = document.activeElement;
    const focusedCard = focused?.closest(".exam-timeline-card");
    const focusedIndex = cards.indexOf(focusedCard);
    finishDrag();

    cards = items.map((item, index) => {
      const label = `Question ${index + 1}`;
      const card = element("li", "", "exam-timeline-card");
      card.dataset.id = item.id;
      const select = button("", () => onSelect(item.id));
      select.className = "exam-timeline-select";
      select.dataset.action = "select";
      select.draggable = true;
      select.setAttribute("aria-pressed", String(item.id === selectedId));
      select.setAttribute("aria-keyshortcuts", "Alt+ArrowLeft Alt+ArrowRight Delete");

      const number = element("span", `Q${index + 1}`, "exam-timeline-number");
      number.setAttribute("aria-hidden", "true");
      const source = element("span", item.source || "Source unavailable", "exam-timeline-source");
      source.title = source.textContent;
      const excerpt = element("span", item.excerpt ?? "", "exam-timeline-excerpt");
      excerpt.title = excerpt.textContent;
      select.append(element("span", label, "visually-hidden"), number, source, excerpt);

      const marks = item.marks == null ? "Marks unknown" : `${item.marks} ${item.marks === 1 ? "mark" : "marks"}`;
      const footer = element("div", "", "exam-timeline-footer");
      const earlier = control("earlier", `Move ${label.toLowerCase()} earlier`, "chevron-left", () => onMove(index, index - 1));
      const later = control("later", `Move ${label.toLowerCase()} later`, "chevron-right", () => onMove(index, index + 2));
      const remove = control("remove", `Remove ${label.toLowerCase()}`, "close", () => onRemove(index));
      earlier.disabled = index === 0;
      later.disabled = index === items.length - 1;
      footer.append(element("span", marks, "exam-timeline-marks"), earlier, later, remove);
      card.append(select, footer);

      select.addEventListener("keydown", (event) => {
        if (event.altKey && event.key === "ArrowLeft" && !earlier.disabled) {
          event.preventDefault();
          earlier.click();
        } else if (event.altKey && event.key === "ArrowRight" && !later.disabled) {
          event.preventDefault();
          later.click();
        } else if (event.key === "Delete") {
          event.preventDefault();
          remove.click();
        }
      });

      select.addEventListener("dragstart", (event) => {
        event.dataTransfer.setData(timelineDrag, item.id);
        event.dataTransfer.effectAllowed = "move";
        draggedCard = card;
        card.classList.add("is-dragged");
      });
      select.addEventListener("dragend", finishDrag);
      return card;
    });

    list.replaceChildren(...cards);
    list.hidden = !cards.length;
    empty.hidden = !!cards.length;

    // Keep keyboard actions usable after the parent redraws the ordered list.
    if (focusedIndex !== -1) {
      const same = cards.find((card) => card.dataset.id === focusedCard.dataset.id);
      const next = same ?? cards[Math.min(focusedIndex, cards.length - 1)];
      const action = same?.querySelector(`[data-action="${focused.dataset.action}"]`);
      const target = action && !action.disabled ? action : next?.firstElementChild ?? host;
      target.focus();
    }
  }

  render([], null);
  return { render };
}
