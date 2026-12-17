import { button, element } from "./ui.js";

// Split board: every child of the scope starts in the middle and must be dragged
// to Left or Right. Tiles keep their relative position inside the scope box.
export function splitBoard({ scope, children, region, pageCanvas, scale, apply }) {
  const [l,t,r,b] = region(scope), w = r-l, h = b-t;
  const dialog = element("dialog", "", "debug-split");
  const body = element("div", "", "dialog-body");
  const columns = {}, side = new Map();
  const save = button("Apply split", () => {
    apply({ left: children.filter(o => side.get(o) === "left"), right: children.filter(o => side.get(o) === "right") });
    dialog.close();
  });
  save.className = "primary";
  const status = element("small");
  function update() {
    const left = children.filter(o => side.get(o) === "left").length;
    const right = children.filter(o => side.get(o) === "right").length;
    const pending = children.length - left - right;
    save.disabled = !!pending || !left || !right;
    status.textContent = pending ? pending + " still to assign" : !left || !right ? "Each side needs at least one item" : "Ready";
  }
  function move(o, to) {
    side.set(o, to); columns[to].append(tiles.get(o)); update();
  }
  const board = element("div", "", "debug-split-board");
  for (const [key, title] of [["left","Left"],["middle","Unassigned"],["right","Right"]]) {
    const column = element("div", "", "debug-split-column");
    column.dataset.side = key;
    column.style.aspectRatio = w + " / " + h;
    column.ondragover = e => { e.preventDefault(); column.classList.add("over"); };
    column.ondragleave = () => column.classList.remove("over");
    column.ondrop = e => {
      e.preventDefault(); column.classList.remove("over");
      const o = children[Number(e.dataTransfer.getData("text/plain"))];
      if (o) move(o, key);
    };
    columns[key] = column;
    const wrap = element("div"); wrap.append(element("h3", title), column); board.append(wrap);
  }
  const tiles = new Map();
  children.forEach((o, index) => {
    const [x0,y0,x1,y1] = region(o);
    const tile = element("canvas", "", "debug-split-tile");
    tile.width = Math.max(1, (x1-x0)*scale); tile.height = Math.max(1, (y1-y0)*scale);
    tile.getContext("2d").drawImage(pageCanvas, x0*scale, y0*scale, tile.width, tile.height, 0, 0, tile.width, tile.height);
    Object.assign(tile.style, { left: (x0-l)/w*100+"%", top: (y0-t)/h*100+"%",
      width: (x1-x0)/w*100+"%", height: (y1-y0)/h*100+"%" });
    tile.title = o.label || o.id;
    tile.draggable = true; tile.tabIndex = 0;
    tile.ondragstart = e => e.dataTransfer.setData("text/plain", String(index));
    // Keyboard and click fallback: cycle Unassigned → Left → Right.
    const cycle = () => move(o, { middle:"left", left:"right", right:"middle" }[side.get(o)]);
    tile.ondblclick = cycle;
    tile.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); cycle(); } };
    tiles.set(o, tile); side.set(o, "middle"); columns.middle.append(tile);
  });
  body.append(element("h2", "Split " + (scope.label || scope.id)),
    element("p", "Drag every item into Left or Right. Double-click or press Enter to cycle a tile."),
    board, status, save, button("Cancel", () => dialog.close()));
  dialog.append(body);
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  update();
  dialog.showModal();
}
