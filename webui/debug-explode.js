import { button, element } from "./ui.js";

// Exploded view: the scope's children float as cards in islands (groups).
// Drag a card to another island to move it, onto "New island" to split it off,
// or drag an island's handle onto another island to combine them.
export function explodeView({ scope, children, islands: initial, region, pageCanvas, scale, apply }) {
  const dialog = element("dialog", "", "debug-explode");
  const body = element("div", "", "dialog-body");
  const board = element("div", "", "debug-islands");
  let islands = initial.map(island => ({ ...island, members: [...island.members] }));
  let dragging = null, fresh = 0;
  const cards = new Map(children.map(o => [o, card(o)]));
  function card(o) {
    const [x0,y0,x1,y1] = region(o);
    const node = element("figure", "", "debug-card");
    const crop = element("canvas");
    crop.width = Math.max(1, (x1-x0)*scale); crop.height = Math.max(1, (y1-y0)*scale);
    crop.getContext("2d").drawImage(pageCanvas, x0*scale, y0*scale, crop.width, crop.height, 0, 0, crop.width, crop.height);
    crop.style.width = Math.min(220, (x1-x0)*1.3) + "px";
    const caption = element("figcaption", (o.label || o.id).replace(/^[^·]*·\s*/, ""));
    node.title = o.label || o.id;
    node.draggable = true;
    node.ondragstart = e => { dragging = { card:o }; e.dataTransfer.setData("text/plain",""); e.stopPropagation(); };
    node.ondragend = () => { dragging = null; board.classList.remove("dragging"); };
    node.append(crop, caption);
    return node;
  }
  const islandOf = o => islands.find(island => island.members.includes(o));
  function drop(target) {
    if (!dragging) return;
    if (dragging.card) {
      const from = islandOf(dragging.card);
      if (from === target) return;
      from.members = from.members.filter(o => o !== dragging.card);
      if (target) target.members.push(dragging.card);
      else islands.push({ name: "New island " + ++fresh, members: [dragging.card] });
    } else if (target && dragging.island !== target) {
      target.members.push(...dragging.island.members); dragging.island.members = [];
    } else return;
    islands = islands.filter(island => island.members.length);
    render();
  }
  function zone(node, target) {
    node.ondragover = e => { if (dragging) { e.preventDefault(); node.classList.add("over"); } };
    node.ondragleave = e => { if (!node.contains(e.relatedTarget)) node.classList.remove("over"); };
    node.ondrop = e => { e.preventDefault(); e.stopPropagation(); node.classList.remove("over"); drop(target); };
  }
  function render() {
    board.replaceChildren();
    for (const island of islands) {
      const node = element("section", "", "debug-island");
      const handle = element("header", (island.members.length > 1 ? "⠿ " : "") + island.name);
      handle.draggable = island.members.length > 0;
      handle.title = "Drag onto another island to combine";
      handle.ondragstart = e => { dragging = { island }; e.dataTransfer.setData("text/plain",""); board.classList.add("dragging"); };
      handle.ondragend = () => { dragging = null; board.classList.remove("dragging"); };
      const items = element("div", "", "debug-island-cards");
      for (const o of island.members) items.append(cards.get(o));
      node.append(handle, items);
      zone(node, island);
      board.append(node);
    }
    const spare = element("section", "+ New island", "debug-island debug-island-new");
    zone(spare, null);
    board.append(spare);
  }
  const save = button("Apply", () => { apply(islands); dialog.close(); });
  save.className = "primary";
  body.append(element("h2", "Exploded · " + (scope.label || scope.id)),
    element("p", "Drag a card between islands, onto New island to split it off, or drag an island's ⠿ title onto another island to combine them."),
    board, save, button("Cancel", () => dialog.close()));
  dialog.append(body);
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  render();
  dialog.showModal();
}
