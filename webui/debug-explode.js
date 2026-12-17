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
    node.ondragstart = e => { dragging = { card:o }; e.dataTransfer.setData("text/plain",""); e.stopPropagation();
      setTimeout(() => board.classList.add("dragging")); };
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
      else islands.push({ name: "New group " + ++fresh, members: [dragging.card], anchor: middle([region(dragging.card)]) });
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
  // One page frame for everything: each island is pushed outward from the scope's
  // centre by a fixed offset taken from its anchor. Moving a piece only changes
  // which offset it takes, so nothing else reflows and gaps keep their size.
  const [sl,st,sr,sb] = region(scope), centre = [(sl+sr)/2, (st+sb)/2], spread = .6;
  const k = Math.min(2.2, 900 / ((sr-sl) * (1 + spread)));
  const middle = boxes => { const [l,t,r,b] = bounds(boxes); return [(l+r)/2, (t+b)/2]; };
  const bounds = boxes => [Math.min(...boxes.map(b=>b[0])), Math.min(...boxes.map(b=>b[1])),
    Math.max(...boxes.map(b=>b[2])), Math.max(...boxes.map(b=>b[3]))];
  for (const island of islands) island.anchor = middle(island.members.map(region));
  const shift = (box, [dx,dy]) => [box[0]+dx, box[1]+dy, box[2]+dx, box[3]+dy];
  function render() {
    board.replaceChildren();
    const placed = islands.map(island => {
      const offset = [(island.anchor[0]-centre[0])*spread, (island.anchor[1]-centre[1])*spread];
      return { island, boxes: island.members.map(o => [o, shift(region(o), offset)]) };
    });
    const [bl,bt,br,bb] = bounds(placed.flatMap(p => p.boxes.map(([,box]) => box)));
    const pad = 24, x = v => (v-bl)*k + pad, y = v => (v-bt)*k + pad;
    Object.assign(board.style, { width: (br-bl)*k + 2*pad + "px", height: (bb-bt)*k + 2*pad + "px" });
    for (const { island, boxes } of placed) {
      const [l,t,r,b] = bounds(boxes.map(([,box]) => box));
      const node = element("section", "", "debug-island");
      Object.assign(node.style, { left: x(l)-8 + "px", top: y(t)-8 + "px", width: (r-l)*k+16 + "px", height: (b-t)*k+16 + "px" });
      const handle = element("header", "⠿ " + island.name);
      handle.draggable = true;
      handle.title = "Drag onto another group to combine";
      handle.ondragstart = e => { dragging = { island }; e.dataTransfer.setData("text/plain",""); board.classList.add("dragging"); };
      handle.ondragend = () => { dragging = null; board.classList.remove("dragging"); };
      node.append(handle);
      zone(node, island);
      board.append(node);
    }
    for (const { boxes } of placed) for (const [o,[x0,y0,x1,y1]] of boxes) {
      const node = cards.get(o), [ox0,oy0,ox1,oy1] = region(o);
      Object.assign(node.style, { left: x(x0) + "px", top: y(y0) + "px", width: (x1-x0)*k + "px", height: (y1-y0)*k + "px" });
      const d = k * devicePixelRatio * 2, ctx = node.getContext("2d");
      node.width = Math.max(1, Math.ceil((ox1-ox0)*d)); node.height = Math.max(1, Math.ceil((oy1-oy0)*d));
      ctx.setTransform(d,0,0,d,-ox0*d,-oy0*d);
      ctx.beginPath(); ctx.rect(ox0,oy0,ox1-ox0,oy1-oy0); ctx.clip();
      inkOf(o, ctx);
      board.append(node);
    }
  }
  const spare = element("div", "+ Drop here for a new group", "debug-island-new");
  zone(spare, null);
  const save = button("Apply", () => { apply(islands); dialog.close(); });
  save.className = "primary";
  body.append(element("h2", "Exploded · " + (scope.label || scope.id)),
    element("p", "Drag a piece onto another group to move it, or onto the new-group strip to split it off. Drag a group's ⠿ name onto another group to combine them."),
    spare, board, save, button("Cancel", () => dialog.close()));
  dialog.append(body);
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  render();
  dialog.showModal();
}
