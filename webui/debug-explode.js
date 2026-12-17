import { button, element } from "./ui.js";

// Exploded view: the scope's children float as bare vector ink in one page frame.
// Groups start pushed outward from the scope's centre. Pieces and groups can be
// dragged anywhere: a piece dropped on a group joins it where it lands, dropped in
// open space it becomes its own group; a group dropped on a group merges into it.
// Motion is spring-smoothed, released groups glide, and overlapping groups repel.
export function explodeView({ scope, children, islands: initial, region, inkOf, apply }) {
  const dialog = element("dialog", "", "debug-explode");
  const body = element("div", "", "dialog-body");
  const board = element("div", "", "debug-islands");
  const [sl,st,sr,sb] = region(scope), cx = (sl+sr)/2, cy = (st+sb)/2, spread = .6;
  const W = Math.min(1100, innerWidth * .88), H = Math.min(680, innerHeight * .66);
  const k = Math.min(2.2, W / ((sr-sl) * (1+spread) + 40), H / ((sb-st) * (1+spread) + 40));
  Object.assign(board.style, { width: W + "px", height: H + "px" });
  const toPage = (sx, sy) => [(sx - W/2) / k + cx, (sy - H/2) / k + cy];
  const bounds = boxes => [Math.min(...boxes.map(b=>b[0])), Math.min(...boxes.map(b=>b[1])),
    Math.max(...boxes.map(b=>b[2])), Math.max(...boxes.map(b=>b[3]))];
  const inside = ([l,t,r,b], [x,y], pad) => x >= l-pad && x <= r+pad && y >= t-pad && y <= b+pad;
  let fresh = 0, drag = null, frameId;

  const groups = initial.map(island => {
    const [l,t,r,b] = bounds(island.members.map(region));
    return { name: island.name, members: [...island.members], ox: ((l+r)/2-cx)*spread, oy: ((t+b)/2-cy)*spread,
      vx: 0, vy: 0, node: null };
  });
  const groupOf = o => groups.find(g => g.members.includes(o));
  const pieces = new Map();
  for (const o of children) {
    const [x0,y0,x1,y1] = region(o);
    const node = element("canvas", "", "debug-chunk");
    const d = k * devicePixelRatio * 2, ctx = node.getContext("2d");
    node.width = Math.max(1, Math.ceil((x1-x0)*d)); node.height = Math.max(1, Math.ceil((y1-y0)*d));
    Object.assign(node.style, { width: (x1-x0)*k + "px", height: (y1-y0)*k + "px" });
    ctx.setTransform(d,0,0,d,-x0*d,-y0*d);
    ctx.beginPath(); ctx.rect(x0,y0,x1-x0,y1-y0); ctx.clip();
    inkOf(o, ctx);
    node.title = o.label || o.id;
    const piece = { o, node, nx: 0, ny: 0, x: x0, y: y0, tilt: 0 };
    node.onpointerdown = e => start(e, { piece });
    pieces.set(o, piece);
  }
  // Where a piece wants to be (top-left, page units) and its box there.
  const home = p => { const g = groupOf(p.o), [x0,y0] = region(p.o); return [x0 + g.ox + p.nx, y0 + g.oy + p.ny]; };
  const boxAt = (p, [x,y]) => { const [x0,y0,x1,y1] = region(p.o); return [x, y, x + x1-x0, y + y1-y0]; };
  const groupBox = (g, without) => {
    const boxes = g.members.filter(o => o !== without).map(o => boxAt(pieces.get(o), home(pieces.get(o))));
    return boxes.length ? bounds(boxes) : null;
  };
  // Drop target: the group whose (padded) box overlaps the dragged box most,
  // or failing that the one under the pointer. Touching counts as joining.
  const groupAt = (point, skip, without, box) => {
    const pad = 14/k;
    let best = null, most = 0;
    for (const g of groups) {
      if (g === skip) continue;
      const b = groupBox(g, without);
      if (!b) continue;
      if (box) {
        const w = Math.min(box[2], b[2]+pad) - Math.max(box[0], b[0]-pad);
        const h = Math.min(box[3], b[3]+pad) - Math.max(box[1], b[1]-pad);
        if (w > 0 && h > 0 && w*h > most) { most = w*h; best = g; }
      }
      if (!best && inside(b, point, 8/k)) best = g;
    }
    return best;
  };
  const dragBox = () => drag.piece ? boxAt(drag.piece, [drag.at[0]-drag.grab[0], drag.at[1]-drag.grab[1]]) : groupBox(drag.group);

  function pointer(e) {
    const rect = board.getBoundingClientRect();
    return toPage(e.clientX - rect.left, e.clientY - rect.top);
  }
  function start(e, target) {
    if (e.button !== 0) return;
    e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId);
    const at = pointer(e);
    const origin = target.piece ? home(target.piece) : [target.group.ox, target.group.oy];
    drag = { ...target, grab: [at[0]-origin[0], at[1]-origin[1]], at, last: at, vx: 0, vy: 0 };
    if (target.piece) target.piece.node.classList.add("lifted");
    e.currentTarget.onpointermove = move;
    e.currentTarget.onpointerup = e.currentTarget.onpointercancel = end;
  }
  function move(e) {
    if (!drag) return;
    const at = pointer(e);
    drag.vx = drag.vx * .5 + (at[0] - drag.last[0]) * .5; drag.vy = drag.vy * .5 + (at[1] - drag.last[1]) * .5;
    drag.last = drag.at = at;
    if (drag.group) { drag.group.ox = at[0] - drag.grab[0]; drag.group.oy = at[1] - drag.grab[1]; }
    const over = drag.piece ? groupAt(at, null, drag.piece.o, dragBox()) : groupAt(at, drag.group, null, dragBox());
    for (const g of groups) g.node?.classList.toggle("over", g === over && g !== groupOf(drag.piece?.o));
  }
  function end(e) {
    e.currentTarget.onpointermove = e.currentTarget.onpointerup = e.currentTarget.onpointercancel = null;
    if (!drag) return;
    const { piece, group, at, grab, vx, vy } = drag;
    const box = dragBox();
    drag = null;
    for (const g of groups) g.node?.classList.remove("over");
    if (piece) {
      piece.node.classList.remove("lifted");
      const dropped = [at[0]-grab[0], at[1]-grab[1]], [x0,y0] = region(piece.o);
      const from = groupOf(piece.o), target = groupAt(at, null, piece.o, box);
      if (target && target !== from) {
        // Members sit as they do on the page, so joining reassembles the diagram.
        from.members = from.members.filter(o => o !== piece.o); target.members.push(piece.o);
        piece.nx = piece.ny = 0;
      } else if (target === from) {
        piece.nx = piece.ny = 0;
      } else if (from.members.length === 1) {
        from.ox = dropped[0] - x0; from.oy = dropped[1] - y0; from.vx = vx; from.vy = vy;
        piece.nx = piece.ny = 0;
      } else {
        from.members = from.members.filter(o => o !== piece.o);
        groups.push({ name: "New group " + ++fresh, members: [piece.o], ox: dropped[0] - x0, oy: dropped[1] - y0,
          vx, vy, node: null });
        piece.nx = piece.ny = 0;
      }
    } else {
      const target = groupAt(at, group, null, box);
      if (target) {
        for (const o of group.members) { const p = pieces.get(o); p.nx = p.ny = 0; }
        target.members.push(...group.members); group.members = [];
      } else { group.vx = vx; group.vy = vy; }
    }
    for (const g of groups.filter(g => !g.members.length)) g.node?.remove();
    groups.splice(0, groups.length, ...groups.filter(g => g.members.length));
  }
  function outline(g) {
    if (g.node) return g.node;
    const node = g.node = element("section", "", "debug-island");
    const handle = element("header");
    handle.onpointerdown = e => start(e, { group: g });
    node.append(handle);
    board.prepend(node);
    return node;
  }
  function frame() {
    if (!dialog.open) return;
    for (const g of groups) {
      if (drag?.group === g) continue;
      g.ox += g.vx; g.oy += g.vy; g.vx *= .86; g.vy *= .86;
      // Keep the group's box on the board; bounce softly off the edges.
      const box = groupBox(g);
      if (!box) continue;
      const [minX, minY] = toPage(12, 24), [maxX, maxY] = toPage(W - 12, H - 12);
      const fix = (low, high, min, max) => low < min ? min - low : high > max ? Math.max(max - high, min - low) : 0;
      const fx = fix(box[0], box[2], minX, maxX), fy = fix(box[1], box[3], minY, maxY);
      if (fx) { g.ox += fx; g.vx *= -.4; }
      if (fy) { g.oy += fy; g.vy *= -.4; }
    }
    // Soft repulsion keeps groups from settling on top of each other.
    const boxes = groups.map(g => groupBox(g));
    for (let i = 0; i < groups.length; i++) for (let j = i+1; j < groups.length; j++) {
      const a = boxes[i], b = boxes[j], gap = 10/k;
      if (!a || !b || a[2]+gap < b[0] || b[2]+gap < a[0] || a[3]+gap < b[1] || b[3]+gap < a[1]) continue;
      let dx = (b[0]+b[2]-a[0]-a[2])/2, dy = (b[1]+b[3]-a[1]-a[3])/2;
      // Groups yield freely while anything is being dragged; they repel once released.
      const n = Math.hypot(dx,dy) || 1, push = (drag ? 0 : .25) / k;
      dx /= n; dy /= n;
      for (const [g, s] of [[groups[i],-1],[groups[j],1]]) if (drag?.group !== g) { g.vx += dx*push*s; g.vy += dy*push*s; }
    }
    for (const p of pieces.values()) {
      const [tx, ty] = drag?.piece === p ? [drag.at[0]-drag.grab[0], drag.at[1]-drag.grab[1]] : home(p);
      const dx = tx - p.x, dy = ty - p.y;
      p.x += dx * .28; p.y += dy * .28;
      p.tilt += (Math.max(-9, Math.min(9, dx * k * .35)) - p.tilt) * .3;
      const sx = (p.x - cx) * k + W/2, sy = (p.y - cy) * k + H/2;
      p.node.style.transform = `translate(${sx}px,${sy}px) rotate(${p.tilt}deg)`;
    }
    for (const g of groups) {
      const node = outline(g);
      const [l,t,r,b] = bounds(g.members.map(o => { const p = pieces.get(o); return boxAt(p, [p.x, p.y]); }));
      Object.assign(node.style, { transform: `translate(${(l-cx)*k + W/2 - 8}px,${(t-cy)*k + H/2 - 8}px)`,
        width: (r-l)*k + 16 + "px", height: (b-t)*k + 16 + "px" });
      node.firstChild.textContent = "⠿ " + g.name;
    }
    frameId = requestAnimationFrame(frame);
  }
  for (const p of pieces.values()) board.append(p.node);
  const save = button("Apply", () => {
    apply(groups.map(g => ({ name: g.name, members: g.members }))); dialog.close();
  });
  save.className = "primary";
  body.append(element("h2", "Exploded · " + (scope.label || scope.id)),
    element("p", "Drag pieces anywhere. Drop on a group to join it, or in open space to split it off. Drag a group's ⠿ name to fling it, or onto another group to merge."),
    board, save, button("Cancel", () => dialog.close()));
  dialog.append(body);
  dialog.onclose = () => { cancelAnimationFrame(frameId); dialog.remove(); };
  document.body.append(dialog);
  dialog.showModal();
  frameId = requestAnimationFrame(frame);
}
