import { unpackPath } from "./pdfjs-evidence.js";
import { insideRegion } from "./debug-bounds.js";
import { button, element } from "./ui.js";

const valid = b => b?.length === 4 && b.every(Number.isFinite);
const intersects = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
const area = b => (b[2] - b[0]) * (b[3] - b[1]);
function bounds(points) {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x,y] of points) {
    box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y);
  }
  return valid(box) ? box : null;
}

function shape(segments, matrix) {
  const local = new Path2D(segments.map(segment => segment.join(" ")).join(" "));
  const path = new Path2D();
  path.addPath(local, new DOMMatrix(matrix));
  return path;
}

// Clip a line against both axis intervals. Keep endpoint and tangent contacts.
function crosses([x,y], [u,v], box) {
  let start = 0, end = 1;
  for (const [p,delta,min,max] of [[x,u-x,box[0],box[2]], [y,v-y,box[1],box[3]]]) {
    if (!delta) {
      if (p < min || p > max) return false;
    } else {
      const a = (min-p)/delta, b = (max-p)/delta;
      start = Math.max(start, Math.min(a,b));
      end = Math.min(end, Math.max(a,b));
    }
  }
  return start <= end;
}

function vectorInk(original) {
  const matrix = new DOMMatrix(original.matrix);
  const points = [], lines = [];
  let first, last, curved = false;
  for (const [op,...args] of original.segments) {
    const values = [];
    for (let i = 0; i < args.length; i += 2) {
      const {x,y} = matrix.transformPoint({ x: args[i], y: args[i+1] });
      points.push([x,y]); values.push([x,y]);
    }
    const next = op === "Z" ? first : values.at(-1);
    if (op === "M") first = next;
    else if (last && next) lines.push([last, next]);
    if (op === "Q" || op === "C") curved = true;
    last = next;
  }
  const box = valid(original.bbox) ? original.bbox : bounds(points);
  if (!box) return null;
  const ink = { box, path: shape(original.segments, original.matrix) };
  if (!curved && lines.length && /stroke/i.test(original.paint) && !/fill/i.test(original.paint))
    ink.lines = lines;
  return ink;
}

// Page-local drawing cache. Do not put Path2Ds or inferred spatial links in diagnostics.
function geometry(objects, evidence) {
  const ink = new Map(), marks = [];
  for (const o of objects) {
    const raw = o.original;
    const parts = [];
    if (o.source === "text" || o.source === "glyph") {
      for (const g of raw.glyphs) {
        const outline = evidence.outlines[g.outline];
        if (valid(g.bbox)) parts.push({ box: g.bbox, glyph: true, evidence:g,
          path: outline && g.outlineMatrix ? shape(unpackPath(outline), g.outlineMatrix) : null });
      }
    } else if (o.source === "path") {
      const part = vectorInk(raw);
      if (part) { parts.push(part); o.box = part.box; }
    } else if (o.source === "image" && valid(o.box)) {
      const w = raw.width, h = -raw.height;
      parts.push({ box: o.box, image: true, path: shape([
        ["M",0,0],["L",w,0],["L",w,h],["L",0,h],["Z"]
      ], raw.matrix) });
    }
    ink.set(o, parts);
    if (o.source !== "glyph") for (const part of parts) marks.push(part);
  }
  return { ink, marks };
}

export function debugOverlay({ view, canvas, state, edit, recover, describe, isMerged, combine, split, structure }) {
  const layer = element("div", "", "debug-targets");
  const trace = element("div", "", "debug-trace");
  trace.hidden = true;
  const boxes = element("input"), raw = element("input"), characters = element("input");
  boxes.type = raw.type = characters.type = "checkbox";
  const tools = element("div", "", "actions");
  for (const [input, title] of [[boxes,"Bounding boxes"],[raw,"Raw evidence"],[characters,"Select characters"]]) {
    const label = element("label"); label.append(input, " ", title); tools.append(label);
  }
  const draw = button("Trace to recover", () => tracing(!active));
  // Drill-down: only boxes directly inside the current scope are shown; the
  // rest of the page is greyed and the view zooms to the scope.
  const up = button("↑ Up", () => enter(scopes.at(-2) ?? null));
  up.hidden = true;
  const splitting = button("Split…", () => {
    const scope = scopes.at(-1);
    if (scope) split(scope, shown.filter(o => o !== scope), region);
  });
  splitting.hidden = true;
  tools.append(draw, up, splitting);
  let dragging = null;
  let objects = [], visible = [], shown = [], ink, selected, hover, start, active = false;
  let scopes = [], parents = new Map();
  let candidates = new Set();
  const ctx = canvas.getContext("2d");
  const targets = new Map();
  const region = o => state(o).box ?? o.box;
  let marks = [], pageWidth, pageHeight;
  function position(node, [l,t,r,b]) {
    Object.assign(node.style, { left: l/pageWidth*100+"%", top: t/pageHeight*100+"%",
      width: (r-l)/pageWidth*100+"%", height: (b-t)/pageHeight*100+"%" });
  }
  function paint() {
    if (layer.hidden || !ink) return;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    const group = hover && state(hover).group;
    const moved = new Map(objects.filter(o => o.source === "glyph" && state(o).owner)
      .map(o => [o.original.glyphs[0],o]));
    const ordered = [[],[],[]];
    for (const o of shown) {
      const related = hover === o || (group && group === state(o).group);
      ordered[selected.has(o.id) || (candidates.has(o) && o === hover) ? 2 :
        related || candidates.has(o) ? 1 : 0].push(o);
    }
    ordered.forEach((items, emphasis) => {
      for (const o of items) {
        const { roles, inclusion } = state(o);
        const [l,t,r,b] = region(o), w = r-l, h = b-t;
        const answer = roles.includes("response_space");
        const excluded = inclusion === "exclude";
        const color = emphasis === 2 ? "#bd175e" : emphasis ? "#ce7000" :
          excluded ? "#995350" : o.source !== "saved" && inclusion !== "include" ? "#657384" :
          roles.includes("mcq_answer") || roles.includes("choice_marker") ? "#7135ac" :
          roles.includes("latex") || roles.includes("formula") ? "#007469" :
          roles.includes("figure") ? "#bd5312" : "#075ca8";
        ctx.save();
        ctx.strokeStyle = ctx.fillStyle = color;
        ctx.lineWidth = emphasis ? 1.65 : .85;
        if (answer) {
          ctx.strokeStyle = ctx.fillStyle = "#a64b00";
          ctx.fillText(String(o.number), Math.max(0,l-14), t+8);
          if (emphasis === 2) {
            ctx.fillStyle = "rgba(255,193,7,.3)"; ctx.fillRect(l,t,w,h);
            ctx.strokeStyle = "#111"; ctx.lineWidth = 3;
          } else if (emphasis) ctx.lineWidth = 2;
          ctx.strokeRect(l,t,w,h);
        } else {
          if (boxes.checked) { ctx.setLineDash([3,2]); ctx.strokeRect(l,t,w,h); ctx.setLineDash([]); }
          if (o.original.kind !== "part" || selected.has(o.id)) {
            ctx.save();
            if (o.source === "saved") {
              ctx.beginPath(); ctx.rect(l,t,w,h); ctx.clip();
            }
            ctx.globalAlpha = emphasis ? 1 : excluded ? .42 : .8;
            if (excluded) ctx.setLineDash([2,2]);
            for (const mark of ink.get(o)) {
              const transferred = moved.get(mark.evidence);
              if (transferred && transferred !== o && state(transferred).owner !== o.id) continue;
              if (mark.path) {
                if (mark.glyph) ctx.fill(mark.path);
                else ctx.stroke(mark.path);
              } else {
                const [x,,right,bottom] = mark.box;
                ctx.fillRect(x,bottom,right-x,emphasis ? 1.5 : .65);
              }
            }
            ctx.restore();
          }
          if (emphasis) {
            ctx.globalAlpha = 1;
            ctx.setLineDash(emphasis === 1 ? [3,2] : []);
            ctx.beginPath(); ctx.moveTo(l,b+2); ctx.lineTo(r,b+2); ctx.stroke();
          }
        }
        if (excluded || candidates.has(o)) {
          ctx.globalAlpha = 1; ctx.fillStyle = color;
          ctx.fillText(candidates.has(o) ? "+" : "×", Math.max(0,l-8),t+7);
        }
        ctx.restore();
      }
    });
    // Drafted combines and splits: dashed outlines with their labels.
    for (const { box, label } of structure()) {
      const [l,t,r,b] = box;
      ctx.save(); ctx.strokeStyle = ctx.fillStyle = "#995000"; ctx.lineWidth = 1.4;
      ctx.setLineDash([5,3]); ctx.strokeRect(l-1,t-1,r-l+2,b-t+2);
      ctx.fillText(label, l, Math.max(8,t-3)); ctx.restore();
    }
    const scope = scopes.at(-1);
    if (scope) {
      const [l,t,r,b] = region(scope);
      ctx.save(); ctx.fillStyle = "rgba(90,100,115,.45)";
      ctx.beginPath(); ctx.rect(0,0,pageWidth,pageHeight); ctx.rect(l,t,r-l,b-t);
      ctx.fill("evenodd"); ctx.restore();
    }
  }
  // Saved boxes follow the extraction tree: part → subpart → block → component.
  // Others (raw evidence, characters) nest in the smallest box containing them.
  function nest() {
    parents = new Map();
    const inside = (a,b) => a[0] >= b[0] && a[1] >= b[1] && a[2] <= b[2] && a[3] <= b[3];
    const associated = o => {
      const { kind, partId, parentPartId, blockId, component } = o.original;
      const match = component ? p => p.original.blockId === blockId && !p.original.component && p.original.kind !== "part" :
        kind === "part" ? p => parentPartId != null && p.original.kind === "part" && p.original.partId === parentPartId :
        p => p.original.kind === "part" && p.original.partId === partId;
      const found = visible.filter(p => p !== o && p.source === "saved" && match(p));
      return found.find(p => inside(region(o),region(p))) ?? found[0] ?? null;
    };
    for (const o of visible) {
      if (o.source === "saved") { parents.set(o,associated(o)); continue; }
      let best = null;
      for (const p of visible) {
        if (p === o || !inside(region(o),region(p))) continue;
        if (inside(region(p),region(o)) && visible.indexOf(p) > visible.indexOf(o)) continue;
        if (!best || area(region(p)) < area(region(best))) best = p;
      }
      parents.set(o,best);
    }
  }
  const hasChildren = o => [...parents.values()].includes(o);
  function enter(o) {
    const index = scopes.indexOf(o);
    scopes = o ? (index >= 0 ? scopes.slice(0,index+1) : [...scopes,o]) : [];
    refresh();
    view.dispatchEvent(new CustomEvent("debug-scope", { detail: o ? region(o) : null }));
    if (o) targets.get(o)?.scrollIntoView({ block:"center", inline:"center" });
  }
  function focus(o) {
    if (hover === o) return;
    hover = o; describe(o); paint();
  }
  function point(event) {
    const rect = layer.getBoundingClientRect();
    const x = (event.clientX-rect.left)/rect.width, y = (event.clientY-rect.top)/rect.height;
    const [u,v] = [[x,y],[y,1-x],[1-x,1-y],[1-y,x]][Number(view.dataset.turn ?? 0)];
    return [u*pageWidth,v*pageHeight].map((n,i) => Math.max(0, Math.min(n,i ? pageHeight : pageWidth)));
  }
  function refresh() {
    hover = null;
    targets.clear(); layer.replaceChildren(trace);
    const placed = objects.filter(o => valid(o.box));
    for (const o of placed) {
      if (o.source !== "saved") continue;
      const edited = state(o).box;
      ink.set(o, marks.filter(mark => insideRegion(edited ?? o.box, mark.box, !edited || mark.glyph)));
    }
    visible = placed.filter(o => !isMerged(o.id) && ((o.source === "glyph" ? characters.checked : o.source === "saved" || raw.checked) ||
      state(o).inclusion || selected.has(o.id) || candidates.has(o))).sort((a,b) =>
        Number(b.original.kind === "part") - Number(a.original.kind === "part") || area(region(b))-area(region(a)));
    nest();
    scopes = scopes.filter(o => visible.includes(o));
    const scope = scopes.at(-1) ?? null;
    up.hidden = !scope;
    shown = visible.filter(o => o === scope || parents.get(o) === scope || candidates.has(o));
    splitting.hidden = !scope || shown.filter(o => o !== scope).length < 2;
    for (const o of shown) {
      const target = button("", event => {
        if (active) return;
        if (o !== scopes.at(-1) && hasChildren(o)) { enter(o); return; }
        const [x,y] = point(event);
        const hit = event.detail ? [x-2,y-2,x+2,y+2] : region(o);
        const choices = shown.filter(t => t !== o && intersects(region(t),hit)).reverse();
        edit(o, choices, target);
      });
      position(target,region(o));
      target.setAttribute("aria-label",(o.source === "glyph" ? "Character: " : "") + (o.label || o.id) +
        (o !== scope && hasChildren(o) ? " (open)" : ""));
      target.setAttribute("aria-pressed",selected.has(o.id));
      // Drag a box onto a sibling to combine them.
      if (o !== scope) {
        target.draggable = true;
        target.ondragstart = e => { dragging = o; e.dataTransfer.effectAllowed = "link"; };
        target.ondragend = () => { dragging = null; };
        target.ondragover = e => { if (dragging && dragging !== o) { e.preventDefault(); focus(o); } };
        target.ondrop = e => { e.preventDefault(); const from = dragging; dragging = null; if (from && from !== o) combine(from, o); };
      }
      target.onpointerenter = target.onfocus = () => focus(o);
      target.onpointerleave = target.onblur = () => focus(null);
      targets.set(o,target); layer.append(target);
    }
    paint();
  }
  function tracing(on) {
    active = on; start = null; trace.hidden = true;
    layer.classList.toggle("tracing",on);
    draw.setAttribute("aria-pressed",on);
    draw.textContent = on ? "Cancel trace" : "Trace to recover";
    describe(null,on ? "Drag across any part of the missing marks." : "");
  }
  layer.onpointerdown = e => {
    if (!active || e.button !== 0 || start) return;
    e.preventDefault(); layer.setPointerCapture(e.pointerId);
    start = point(e); position(trace,[...start,...start]); trace.hidden = false;
  };
  layer.onpointermove = e => {
    if (start && layer.hasPointerCapture(e.pointerId)) position(trace,bounds([start,point(e)]));
  };
  layer.onpointercancel = () => tracing(false);
  layer.onpointerup = e => {
    if (!start || !layer.hasPointerCapture(e.pointerId)) return;
    const region = bounds([start,point(e)]);
    tracing(false);
    const matches = [];
    for (const o of objects) {
      if (isMerged(o.id)) continue;
      const { inclusion } = state(o);
      if (o.source === "saved" ? inclusion !== "exclude" : inclusion === "include") continue;
      const box = state(o).box ?? o.box;
      if (!valid(box) || !intersects(box,region)) continue;
      const parts = ink.get(o);
      if (o.source !== "saved" && parts.length && !parts.some(p => p.lines ?
        p.lines.some(([a,b]) => crosses(a,b,region)) : intersects(p.box,region))) continue;
      const [l,t,r,b] = box;
      matches.push({ o, partial: l < region[0] || t < region[1] || r > region[2] || b > region[3],
        match: o.source === "path" && parts[0]?.lines ? "line" : o.source === "text" ? "glyph bounds" : "bounds" });
    }
    recover(matches,region,e);
  };
  boxes.onchange = paint; raw.onchange = characters.onchange = refresh;
  return {
    layer, tools, focus, refresh,
    setPage(current,evidence,selection) {
      const scale = ctx.getTransform().a;
      pageWidth = canvas.width / scale; pageHeight = canvas.height / scale;
      objects = current; selected = selection; ({ ink, marks } = geometry(objects,evidence));
      raw.checked = !objects.some(o => o.source === "saved");
      candidates.clear(); tracing(false); scopes = []; refresh();
      const missing = objects.filter(o => !valid(o.box)).length;
      const fallback = objects.filter(o => o.source === "text" && ink.get(o).some(m => !m.path)).length;
      return [missing && missing+" objects without bounds", fallback && fallback+" runs use ink underlines"].filter(Boolean).join(" · ");
    },
    select(o) {
      if (!targets.has(o)) {
        const chain = [];
        for (let p = parents.get(o); p; p = parents.get(p)) chain.unshift(p);
        if (!chain.length) return refresh();
        scopes = chain.slice(0,-1); return enter(chain.at(-1));
      }
      for (const [item,node] of targets) node.setAttribute("aria-pressed",selected.has(item.id));
      paint();
    },
    preview(items) { candidates = new Set(items); refresh(); },
    show(on) { layer.hidden = tools.hidden = !on; if (on) paint(); else tracing(false); },
    cancel() {
      if (active) { tracing(false); return true; }
      if (!scopes.length) return false;
      enter(scopes.at(-2) ?? null); return true;
    },
    target(o) { return targets.get(o); },
  };
}
