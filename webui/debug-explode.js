import { button, element } from "./ui.js";

// Exploded view: the scope's children float as bare vector ink in one page frame.
// Groups start pushed outward from the scope's centre. Pieces and groups can be
// dragged anywhere: a piece touching a group joins it and reassembles into its
// page position; dropped in open space it becomes its own group; a group dropped
// on a group merges into it. Stacked text lines are linked as one label and move
// together (double-click to unlink). Double-click a figure to break it into its
// drawn parts. Drop anything on the bin to mark it for discard.
export function explodeView({ scope, children, islands: initial, region, inkOf, contents, apply }) {
  const dialog = element("dialog", "", "debug-explode");
  const body = element("div", "", "dialog-body");
  const board = element("div", "", "debug-islands");
  const [sl,st,sr,sb] = region(scope), cx = (sl+sr)/2, cy = (st+sb)/2, spread = .6;
  const W = Math.min(1400, innerWidth * .92), H = Math.min(820, innerHeight * .72);
  const k = Math.min(2.2, W / ((sr-sl) * (1+spread) + 40), H / ((sb-st) * (1+spread) + 40));
  Object.assign(board.style, { width: W + "px", height: H + "px" });
  // View: zoom vz about centre (vx,vy), easing toward the focused group's fit.
  let focused = null, z = 1, vz = 1, tx = cx, ty = cy, vx = cx, vy = cy;
  const toPage = (sx, sy) => [(sx - W/2) / (k*vz) + vx, (sy - H/2) / (k*vz) + vy];
  const toScreen = (x, y) => [(x - vx) * k * vz + W/2, (y - vy) * k * vz + H/2];
  const bounds = boxes => [Math.min(...boxes.map(b=>b[0])), Math.min(...boxes.map(b=>b[1])),
    Math.max(...boxes.map(b=>b[2])), Math.max(...boxes.map(b=>b[3]))];
  const inside = ([l,t,r,b], [x,y], pad) => x >= l-pad && x <= r+pad && y >= t-pad && y <= b+pad;
  let fresh = 0, drag = null, frameId;
  const binned = [], shattered = new Map();
  const bin = element("div", "", "debug-bin");

  const groups = initial.map(island => {
    const [l,t,r,b] = bounds(island.members.map(region));
    return { name: island.name, members: [...island.members], ox: ((l+r)/2-cx)*spread, oy: ((t+b)/2-cy)*spread,
      vx: 0, vy: 0, node: null };
  });
  const groupOf = o => groups.find(g => g.members.includes(o));
  const pieces = new Map();
  function makePiece(o, at) {
    const [x0,y0,x1,y1] = region(o);
    const node = element("canvas", "", "debug-chunk");
    // Redrawn at the zoom it will be shown at, so drilled-in ink stays sharp.
    node.paint = zoom => {
      const d = k * zoom * devicePixelRatio * 1.5, ctx = node.getContext("2d");
      node.width = Math.max(1, Math.ceil((x1-x0)*d)); node.height = Math.max(1, Math.ceil((y1-y0)*d));
      ctx.setTransform(d,0,0,d,-x0*d,-y0*d);
      ctx.beginPath(); ctx.rect(x0,y0,x1-x0,y1-y0); ctx.clip();
      inkOf(o, ctx);
    };
    node.paint(z);
    node.title = o.label || o.id;
    const piece = { o, node, nx: 0, ny: 0, x: at?.[0] ?? x0, y: at?.[1] ?? y0, tilt: 0, link: null };
    node.onpointerdown = e => start(e, { piece });
    node.ondblclick = () => piece.link ? unlink(piece) : shatter(piece);
    pieces.set(o, piece);
    board.append(node);
    return piece;
  }
  for (const o of children) makePiece(o);

  // Stacked text lines in the same group (e.g. "energy" over "release") form one label.
  const textual = o => o.source === "text" || (o.source === "saved" && !["figure","part"].includes(o.original.kind));
  for (const a of pieces.values()) for (const b of pieces.values()) {
    if (a === b || !textual(a.o) || !textual(b.o) || groupOf(a.o) !== groupOf(b.o)) continue;
    const [al,at,ar,ab] = region(a.o), [bl,bt,br,bb] = region(b.o), ha = ab-at, hb = bb-bt;
    const gap = bt - ab, aligned = Math.abs((al+ar)/2 - (bl+br)/2) < .6 * Math.max(ar-al, br-bl) || (al < br && bl < ar);
    if (Math.max(ha,hb) / Math.min(ha,hb) < 1.5 && gap > -.25*ha && gap < .6*ha && aligned) {
      const link = a.link ?? b.link ?? new Set();
      for (const p of [a, b, ...(a.link ?? []), ...(b.link ?? [])]) { link.add(p); p.link = link; }
    }
  }
  function focus(g) {
    focused = g;
    if (g) {
      const [l,t,r,b] = groupBox(g);
      z = Math.max(1, Math.min(6, .8*W / ((r-l)*k || 1), .8*H / ((b-t)*k || 1)));
      tx = (l+r)/2; ty = (t+b)/2;
    } else { z = 1; tx = cx; ty = cy; }
    for (const p of pieces.values()) p.node.paint(z);
    back.hidden = !g;
  }
  const unitOf = p => p.link ? [...p.link] : [p];
  function unlink(p) {
    p.link.delete(p);
    if (p.link.size < 2) for (const q of p.link) q.link = null;
    p.link = null;
  }
  // Break a figure into the raw shapes and text inside it, in place.
  function shatter(p) {
    const parts = (contents?.(p.o) ?? []).filter(o => !pieces.has(o));
    if (parts.length < 2) return;
    const g = groupOf(p.o), [fx,fy] = region(p.o);
    g.members = g.members.filter(o => o !== p.o);
    shattered.set(p.o, parts);
    p.node.remove(); pieces.delete(p.o);
    for (const o of parts) {
      const [x0,y0] = region(o);
      makePiece(o, [p.x + x0 - fx, p.y + y0 - fy]);
      g.members.push(o);
    }
  }

  // Where a piece wants to be (top-left, page units) and its box there.
  const home = p => { const g = groupOf(p.o), [x0,y0] = region(p.o); return [x0 + g.ox + p.nx, y0 + g.oy + p.ny]; };
  const boxAt = (p, [x,y]) => { const [x0,y0,x1,y1] = region(p.o); return [x, y, x + x1-x0, y + y1-y0]; };
  const groupBox = (g, without = []) => {
    const boxes = g.members.filter(o => !without.includes(o)).map(o => boxAt(pieces.get(o), home(pieces.get(o))));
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
  // Linked pieces follow the dragged one, keeping their page offsets from it.
  const dragTarget = p => {
    const [lx,ly] = region(drag.piece.o), [x0,y0] = region(p.o);
    return [drag.at[0]-drag.grab[0] + x0-lx, drag.at[1]-drag.grab[1] + y0-ly];
  };
  const dragBox = () => drag.piece ? bounds(drag.unit.map(p => boxAt(p, dragTarget(p)))) : groupBox(drag.group);
  const overBin = e => { const r = bin.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };

  function pointer(e) {
    const rect = board.getBoundingClientRect();
    return toPage(e.clientX - rect.left, e.clientY - rect.top);
  }
  function start(e, target) {
    if (e.button !== 0) return;
    e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId);
    const at = pointer(e);
    const origin = target.piece ? home(target.piece) : [target.group.ox, target.group.oy];
    drag = { ...target, unit: target.piece ? unitOf(target.piece) : null,
      grab: [at[0]-origin[0], at[1]-origin[1]], at, last: at, vx: 0, vy: 0, bin: false };
    for (const p of drag.unit ?? []) p.node.classList.add("lifted");
    e.currentTarget.onpointermove = move;
    e.currentTarget.onpointerup = e.currentTarget.onpointercancel = end;
  }
  function move(e) {
    if (!drag) return;
    const at = pointer(e);
    drag.vx = drag.vx * .5 + (at[0] - drag.last[0]) * .5; drag.vy = drag.vy * .5 + (at[1] - drag.last[1]) * .5;
    drag.last = drag.at = at;
    if (drag.group) { drag.group.ox = at[0] - drag.grab[0]; drag.group.oy = at[1] - drag.grab[1]; }
    drag.bin = overBin(e);
    bin.classList.toggle("over", drag.bin);
    const over = drag.bin ? null : drag.piece ? groupAt(at, null, drag.unit.map(p => p.o), dragBox()) : groupAt(at, drag.group, [], dragBox());
    for (const g of groups) g.node?.classList.toggle("over", g === over && g !== groupOf(drag.piece?.o));
  }
  function discard(objects) {
    for (const o of objects) {
      const g = groupOf(o), p = pieces.get(o);
      if (g) g.members = g.members.filter(m => m !== o);
      p.link && unlink(p);
      p.node.remove(); pieces.delete(o); binned.push(o);
    }
    bin.textContent = "🗑 Bin · " + binned.length;
  }
  function end(e) {
    e.currentTarget.onpointermove = e.currentTarget.onpointerup = e.currentTarget.onpointercancel = null;
    if (!drag) return;
    const { piece, group, unit, at, grab, vx, vy } = drag;
    const box = dragBox(), toBin = drag.bin;
    drag = null;
    bin.classList.remove("over");
    for (const g of groups) g.node?.classList.remove("over");
    for (const p of unit ?? []) p.node.classList.remove("lifted");
    if (toBin) discard(piece ? unit.map(p => p.o) : [...group.members]);
    else if (piece) {
      const objects = unit.map(p => p.o), dropped = [at[0]-grab[0], at[1]-grab[1]], [x0,y0] = region(piece.o);
      const from = groupOf(piece.o), target = groupAt(at, null, objects, box);
      const moveTo = g => { for (const p of unit) {
        const old = groupOf(p.o);
        if (old !== g) { old.members = old.members.filter(o => o !== p.o); g.members.push(p.o); }
        p.nx = p.ny = 0;
      } };
      // Members sit as they do on the page, so joining reassembles the diagram.
      if (target) moveTo(target);
      else if (from.members.every(o => objects.includes(o))) {
        from.ox = dropped[0] - x0; from.oy = dropped[1] - y0; from.vx = vx; from.vy = vy; moveTo(from);
      } else {
        const g = { name: "New group " + ++fresh, members: [], ox: dropped[0] - x0, oy: dropped[1] - y0, vx, vy, node: null };
        groups.push(g); moveTo(g);
      }
    } else {
      const target = groupAt(at, group, [], box);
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
    // Faint blob behind each group, tinted per group; its empty space drags the group.
    const hue = (groups.indexOf(g) * 67 + 20) % 360, r = () => 35 + Math.round(Math.random() * 30);
    node.style.background = `hsla(${hue}, 70%, 55%, .09)`;
    node.style.borderRadius = `${r()}% ${100-r()}% ${r()}% ${100-r()}% / ${r()}% ${r()}% ${100-r()}% ${100-r()}%`;
    node.onpointerdown = e => { if (e.target === node) start(e, { group: g }); };
    node.ondblclick = e => { if (e.target === node) focus(focused === g ? null : g); };
    const handle = element("header");
    handle.onpointerdown = e => start(e, { group: g });
    handle.ondblclick = () => focus(focused === g ? null : g);
    handle.title = "Drag to move or merge · double-click to drill in";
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
      if (fx && !focused) { g.ox += fx; g.vx *= -.4; }
      if (fy && !focused) { g.oy += fy; g.vy *= -.4; }
    }
    // Soft repulsion keeps released groups from settling on top of each other.
    const boxes = groups.map(g => groupBox(g));
    for (let i = 0; i < groups.length; i++) for (let j = i+1; j < groups.length; j++) {
      const a = boxes[i], b = boxes[j], gap = 10/k;
      if (drag || !a || !b || a[2]+gap < b[0] || b[2]+gap < a[0] || a[3]+gap < b[1] || b[3]+gap < a[1]) continue;
      let dx = (b[0]+b[2]-a[0]-a[2])/2, dy = (b[1]+b[3]-a[1]-a[3])/2;
      const n = Math.hypot(dx,dy) || 1, push = .25 / k;
      dx /= n; dy /= n;
      for (const [g, s] of [[groups[i],-1],[groups[j],1]]) { g.vx += dx*push*s; g.vy += dy*push*s; }
    }
    vz += (z - vz) * .18; vx += (tx - vx) * .18; vy += (ty - vy) * .18;
    for (const p of pieces.values()) {
      const [hx, hy] = drag?.unit?.includes(p) ? dragTarget(p) : home(p);
      const dx = hx - p.x, dy = hy - p.y;
      p.x += dx * .28; p.y += dy * .28;
      p.tilt += (Math.max(-9, Math.min(9, dx * k * .35)) - p.tilt) * .3;
      const [sx, sy] = toScreen(p.x, p.y), [x0,y0,x1,y1] = region(p.o);
      p.node.style.width = (x1-x0)*k*vz + "px"; p.node.style.height = (y1-y0)*k*vz + "px";
      p.node.style.transform = `translate(${sx}px,${sy}px) rotate(${p.tilt}deg)`;
      p.node.classList.toggle("linked", !!p.link);
      p.node.classList.toggle("faded", !!focused && groupOf(p.o) !== focused);
    }
    for (const g of groups) {
      const node = outline(g);
      const [l,t,r,b] = bounds(g.members.map(o => { const p = pieces.get(o); return boxAt(p, [p.x, p.y]); }));
      const [sx, sy] = toScreen(l, t);
      Object.assign(node.style, { transform: `translate(${sx - 18}px,${sy - 18}px)`,
        width: (r-l)*k*vz + 36 + "px", height: (b-t)*k*vz + 36 + "px" });
      node.classList.toggle("faded", !!focused && g !== focused);
      node.firstChild.textContent = "⠿ " + g.name;
    }
    frameId = requestAnimationFrame(frame);
  }
  bin.textContent = "🗑 Bin";
  const back = button("← All groups", () => focus(null));
  back.hidden = true; back.className = "debug-back";
  board.append(back);
  dialog.oncancel = e => { if (focused) { e.preventDefault(); focus(null); } };
  board.append(bin);
  const save = button("Apply", () => {
    // A broken-up figure belongs with most of its parts, or is discarded with them.
    const islands = groups.map(g => ({ name: g.name, members: [...g.members] }));
    for (const [figure, parts] of shattered) {
      const counts = islands.map(i => parts.filter(o => i.members.includes(o)).length);
      const best = counts.indexOf(Math.max(...counts));
      if (counts[best]) islands[best].members.push(figure); else binned.push(figure);
    }
    const joins = [...new Set([...pieces.values()].map(p => p.link).filter(Boolean))].map(link => [...link].map(p => p.o));
    apply({ islands, binned, joins, involved: [...children, ...[...shattered.values()].flat()] });
    dialog.close();
  });
  save.className = "primary";
  body.append(element("h2", "Exploded · " + (scope.label || scope.id)),
    element("p", "Drag pieces anywhere; touching a group joins it. Drag a group's ⠿ name to move or merge it; double-click it to drill in. Double-click a figure to break it apart, or a linked label to unlink it. Drop on the bin to discard."),
    board, save, button("Cancel", () => dialog.close()));
  dialog.append(body);
  dialog.onclose = () => { cancelAnimationFrame(frameId); dialog.remove(); };
  document.body.append(dialog);
  dialog.showModal();
  frameId = requestAnimationFrame(frame);
}
