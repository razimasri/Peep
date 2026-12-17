import { button, element } from "./ui.js";

// Keep complete characters as their centres cross an edge. Lines and images
// can span the boundary; the overlay clips them to the edited region.
export function insideRegion([l,t,r,b], [x,y,u,v], glyph) {
  if (glyph) return l <= (x+u)/2 && (x+u)/2 <= r && t <= (y+v)/2 && (y+v)/2 <= b;
  return x <= r && u >= l && y <= b && v >= t;
}

export function editBounds({ source, initial, paper, evidence, apply }) {
  const dialog = element("dialog", "", "bounds-editor");
  const body = element("div", "", "dialog-body");
  const viewport = element("div", "", "bounds-viewport");
  const page = element("div", "", "bounds-page");
  const copy = element("canvas");
  copy.width = paper.width; copy.height = paper.height;
  copy.getContext("2d").drawImage(paper,0,0);
  const frame = element("div", "", "bounds-frame");
  const summary = element("p");
  summary.setAttribute("role","status");
  const box = [...initial];
  const clamp = (n,max) => Math.max(0,Math.min(n,max));
  const scale = Number(paper.dataset.pixelsPerPoint) || 1;
  const width = paper.width / scale, height = paper.height / scale;
  const limits = [width,height,width,height];
  const members = region => evidence.filter(o => insideRegion(region,o.box,o.source === "glyph"));
  const original = new Set(members(source.box));
  let delta;
  function update() {
    const [l,t,r,b] = box;
    Object.assign(frame.style,{left:l/width*100+"%",top:t/height*100+"%",
      width:(r-l)/width*100+"%",height:(b-t)/height*100+"%"});
    const next = new Set(members(box));
    delta = {
      excluded: [...original].filter(o => !next.has(o)).map(o => o.id),
      added: [...next].filter(o => !original.has(o)).map(o => o.id),
    };
    summary.textContent = next.size + " marks inside · " + delta.excluded.length +
      " removed from this object · " + delta.added.length + " added";
    save.disabled = box.every((value,i) => value === initial[i]);
  }
  const save = button("Apply bounds", () => {
    apply({ box:[...box], regionChanges:delta });
    dialog.close();
  });
  save.className = "primary";
  function move(edge,value) {
    const opposite = box[(edge+2)%4];
    box[edge] = clamp(edge < 2 ? Math.min(value,opposite-1) : Math.max(value,opposite+1),limits[edge]);
  }
  for (const [name,edges,x,y] of [
    ["Top left",[0,1],0,0],["Top",[1],50,0],["Top right",[2,1],100,0],
    ["Right",[2],100,50],["Bottom right",[2,3],100,100],["Bottom",[3],50,100],
    ["Bottom left",[0,3],0,100],["Left",[0],0,50],
  ]) {
    const grip = button("",null);
    grip.setAttribute("aria-label",name+" resize handle");
    Object.assign(grip.style,{left:x+"%",top:y+"%",cursor:edges.length === 2 ?
      (x === y ? "nwse-resize" : "nesw-resize") : x === 50 ? "ns-resize" : "ew-resize"});
    let drag;
    grip.onpointerdown = event => {
      if (event.button !== 0) return;
      grip.setPointerCapture(event.pointerId);
      drag = { x:event.clientX,y:event.clientY,box:[...box] };
    };
    grip.onpointermove = event => {
      if (!drag || !grip.hasPointerCapture(event.pointerId)) return;
      const rect = copy.getBoundingClientRect();
      for (const edge of edges) move(edge,drag.box[edge] + (edge%2 ?
        (event.clientY-drag.y)*height/rect.height : (event.clientX-drag.x)*width/rect.width));
      update();
    };
    grip.onlostpointercapture = () => { drag = null; };
    grip.onkeydown = event => {
      const direction = ["ArrowLeft","ArrowUp","ArrowRight","ArrowDown"].indexOf(event.key);
      if (direction < 0) return;
      event.preventDefault();
      for (const edge of edges) if (edge%2 === direction%2)
        move(edge,box[edge]+(direction < 2 ? -1 : 1)*(event.shiftKey ? 10 : 1));
      update();
    };
    frame.append(grip);
  }
  const actions = element("div","","actions");
  actions.append(save,button("Reset to original", () => {
    box.splice(0,4,...source.box); update();
  }),button("Cancel", () => dialog.close()));
  page.append(copy,frame); viewport.append(page);
  body.append(element("h2","Resize object"),element("strong",source.label || source.id),
    element("p","Drag an edge or corner, or focus a handle and use arrow keys. Shaded marks leave this object only. Characters follow their centres."),
    viewport,summary,actions);
  dialog.append(body);
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog); update(); dialog.showModal();
  viewport.scrollTop = (box[1]+box[3])/2/height*copy.clientHeight - viewport.clientHeight/2;
}
