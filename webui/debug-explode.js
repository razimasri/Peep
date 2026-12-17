import { button, element } from "./ui.js";

// Exploded view: the scope's children float as cards in islands (groups).
// Drag a card to another island to move it, onto "New island" to split it off,
// or drag an island's handle onto another island to combine them.
export function explodeView({ scope, children, islands: initial, region, inkOf, apply }) {
  const dialog = element("dialog", "", "debug-explode");
  const body = element("div", "", "dialog-body");
  const board = element("div", "", "debug-islands");
  let islands = initial.map(island => ({ ...island, members: [...island.members] }));
  let dragging = null, fresh = 0;
  const cards = new Map(children.map(o => [o, card(o)]));
  function card(o) {
    // Transparent canvas redrawn from the overlay's vector ink in render().
    const node = element("canvas", "", "debug-chunk");
    node.title = o.label || o.id;
    node.draggable = true;
    node.ondragstart = e => { dragging = { card:o }; e.dataTransfer.setData("text/plain",""); e.stopPropagation(); };
    node.ondragend = () => { dragging = null; board.classList.remove("dragging"); };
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
      // Chunks keep their relative page positions inside the island's union box.
      const items = element("div", "", "debug-island-cards");
      const boxes = island.members.map(region);
      const [l,t] = [Math.min(...boxes.map(b=>b[0])), Math.min(...boxes.map(b=>b[1]))];
      const [r,b] = [Math.max(...boxes.map(b=>b[2])), Math.max(...boxes.map(b=>b[3]))];
      const k = Math.min(1.6, 520 / Math.max(1, r-l));
      Object.assign(items.style, { width: (r-l)*k + "px", height: (b-t)*k + "px" });
      island.members.forEach((o, i) => {
        const [x0,y0,x1,y1] = boxes[i], node = cards.get(o);
        Object.assign(node.style, { left: (x0-l)*k + "px", top: (y0-t)*k + "px",
          width: (x1-x0)*k + "px", height: (y1-y0)*k + "px" });
        const d = k * devicePixelRatio * 2, ctx = node.getContext("2d");
        node.width = Math.max(1, Math.ceil((x1-x0)*d)); node.height = Math.max(1, Math.ceil((y1-y0)*d));
        ctx.setTransform(d,0,0,d,-x0*d,-y0*d);
        ctx.beginPath(); ctx.rect(x0,y0,x1-x0,y1-y0); ctx.clip();
        inkOf(o, ctx);
        items.append(node);
      });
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
