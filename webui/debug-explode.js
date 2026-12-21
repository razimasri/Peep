import { button, element } from "./ui.js";
import { mathRendered } from "./math.js";
import { validate } from "./native/validators.js";
import { NATIVE_TYPES, nativeFaults, nativeNoun, nativeVerdictPhrase } from "./native/type-tag.js";

// Exploded view: the scope's children float as bare vector ink in one page frame.
// Groups start pushed outward from the scope's centre. Pieces and groups can be
// dragged anywhere: a piece touching a group joins it and reassembles into its
// page position; dropped in open space it becomes its own group; a group dropped
// on a group merges into it. Stacked text lines are linked as one label and move
// together (double-click to unlink). Double-click a figure to break it into its
// drawn parts; text leaking in from a label that is not the figure's own comes out
// in red, and binning it reports the leak without discarding the label itself.
// Drop anything else on the bin to discard it. Right-click a piece to add a note.
// Icons beside each group's name show what its members are identified as; a
// mixed group shows each kind. Right-click the name to retype the whole group,
// or right-click a piece to retype just that piece (people group messily).
// A figure, table or graph shows the native type Peep assigned it after its
// group's icons; its right-click menu records a verdict on that native reading.
// "PDF snapshot" shows the part as printed, cropped from the rendered page, in a
// panel that can be dragged by its title and resized from its corner.
// Notation formats the picker offers; a new format is one more line here.
// "wrap" turns a bare value into the form its validator reads.
const FORMATS = {
  latex: { label: "LaTeX" },
  mhchem: { label: "⚛ mhchem", wrap: v => /\\ce\{/.test(v) ? v : "\\ce{" + v + "}" },
  quantity: { label: "quantity (\\pu)", wrap: v => /\\pu\{/.test(v) ? v : "\\pu{" + v + "}" },
};
// Intent hints on an object; values are the contract's.
const INTENTS = [["", "No intent"], ["deliberate_error", "Deliberate error"], ["distractor", "Distractor"],
  ["faulty_working", "Faulty working"], ["misprint_suspected", "Suspected misprint"], ["misreading_suspected", "Suspected misreading"]];
const ICONS = { text:"¶", word:"¶", glyph:"¶", notation:"∑", caption:"ⓒ", table:"▦", figure:"◩",
  graph_sketch:"⟋", graph_full:"▦", flow_diagram:"⇶", choice_marker:"Ⓐ", response_space:"▭", boilerplate:"⊘", part:"§", image:"▣", path:"╱", other:"?" };
export function explodeView({ scope, children, islands: initial, region, inkOf, contents, leaks, open, ties, rationale,
  roleOf, roleNames, places = {}, apply, pictureParts = null, nameOf = o => o.label || o.id, groupName = g => g.name,
  latexOf = () => "", formatOf = () => null, intentOf = () => null, nativeOf = () => null, verdictOf = () => null, mathElement = null, svgOf = () => null, svgPreview = null,
  snapshot = null }) {
  const dialog = element("dialog", "", "debug-explode");
  const board = element("div", "", "debug-islands");
  const [sl,st,sr,sb] = region(scope), cx = (sl+sr)/2, cy = (st+sb)/2, spread = .6;
  // The board fills whatever the window leaves it; measure() keeps W and H current.
  let W = 0, H = 0;
  const margin = { x: 36, top: 44, bottom: 28 }; // Room for blobs and group names.
  // View: vz screen pixels per point about centre (vx,vy), easing toward z, (tx,ty).
  let focused = null, z = 1, wide = 1, vz = 1, tx = cx, ty = cy, vx = cx, vy = cy;
  const toPage = (sx, sy) => [(sx - W/2) / vz + vx, (sy - H/2) / vz + vy];
  const toScreen = (x, y) => [(x - vx) * vz + W/2, (y - vy) * vz + H/2];
  const bounds = boxes => [Math.min(...boxes.map(b=>b[0])), Math.min(...boxes.map(b=>b[1])),
    Math.max(...boxes.map(b=>b[2])), Math.max(...boxes.map(b=>b[3]))];
  const inside = ([l,t,r,b], [x,y], pad) => x >= l-pad && x <= r+pad && y >= t-pad && y <= b+pad;
  let fresh = 0, drag = null, frameId = 0, lastFrame = 0, ticks = 0;
  // Animate only while something moves; every interaction wakes the loop.
  function wake() {
    ticks = 0;
    if (!frameId && dialog.open) frameId = requestAnimationFrame(frame);
  }
  const binned = [], leaked = [], notes = new Map(), intents = new Map(), pointsAt = new Map(), shattered = new Map(), opened = [];
  const bin = element("div", "", "debug-bin debug-zone bl"), note = element("small");
  // Corner drop zones: bin (bottom left), the enclosing part (top left), and the
  // previous and next parts (top and bottom right). Moving records a new owner.
  const retyped = new Map(), moved = new Map();
  // LaTeX written for maths pieces: one piece, or several read as one expression.
  const latexes = new Map(), latexKey = objects => objects.map(o => o.id).sort().join("|");
  // SVG rewritten by hand for a saved picture.
  const svgs = new Map();
  const zones = [{ key: "bin", node: bin }];
  for (const [key, corner, arrow, title] of [["parent","tl","↖","Belongs to the bigger part"],["previous","tr","↗","Belongs to the part before"],["next","br","↘","Belongs to the part after"]]) {
    const place = places[key];
    if (!place) continue;
    const node = element("div", "", "debug-zone " + corner);
    node.label = arrow + " " + title + " · " + (place.original?.partPath ?? place.label ?? place.id);
    node.textContent = node.label;
    zones.push({ key, node, place, count: 0 });
  }
  const typeOf = o => retyped.get(o) ?? roleOf(o);
  // Verdicts on the native reading of a figure, table or graph (the correction's
  // expected.native); null clears a recorded one. A figure taken apart answers for its parts.
  const verdicts = new Map();
  const figureOf = o => made.get(o)?.burst?.figure ?? o;
  const verdictNow = o => verdicts.has(o) ? verdicts.get(o) : verdictOf(o);
  const nativeLabel = o => [nativeOf(o).tags.join("; "), nativeVerdictPhrase(verdictNow(o))].filter(Boolean).join(" · ");
  const menuOnScreen = () => {
    menu.style.left = Math.max(8, Math.min(parseFloat(menu.style.left) || 0, dialog.clientWidth - menu.offsetWidth - 8)) + "px";
    menu.style.top = Math.max(8, Math.min(parseFloat(menu.style.top) || 0, dialog.clientHeight - menu.offsetHeight - 8)) + "px";
  };
  const menu = element("div", "", "debug-type-menu");
  menu.hidden = true;
  function chooseType(objects, at, title) {
    menu.classList.remove("wide");
    menu.replaceChildren(element("strong", title));
    const pick = role => { checkpoint(); for (const o of objects) if (role) retyped.set(o, role); else retyped.delete(o);
      menu.hidden = true; badges(); note.textContent = role ? "Marked as " + (roleNames.get(role) ?? role) + "." : "Back to each piece's own type."; };
    for (const [role, name] of roleNames) menu.append(button((ICONS[role] ?? "•") + " " + name, () => pick(role)));
    if (objects.length > 1) menu.append(button("Mixed · keep each piece's type", () => pick(null)));
    if (mathElement && objects.every(o => typeOf(o) === "notation"))
      menu.append(button("✎ Write LaTeX…", () => writeLatex(objects)));
    const svg = svgPreview && objects.length === 1 ? svgOf(objects[0]) : null;
    if (svg) menu.append(button("✎ Edit SVG…", () => writeSvg(objects[0], svg)));
    const read = [...new Set(objects.map(figureOf))].filter(o => nativeOf(o));
    if (read.length === 1) nativeMenu(read[0]);
    Object.assign(menu.style, { left: at[0] + "px", top: at[1] + "px" });
    menu.hidden = false;
    menuOnScreen();
  }
  // Native reading: is the chart, table or flow graph Peep built from this figure
  // the right kind of object, and read rightly? The note says the rest.
  function nativeMenu(o) {
    const { assigned } = nativeOf(o), now = verdictNow(o), noun = nativeNoun(assigned);
    const set = (verdict, extra = {}) => {
      checkpoint();
      verdicts.set(o, verdict && { verdict, assigned, ...extra });
      menu.hidden = true; badges();
      // The note already open for this piece is where to say more.
      const field = note.subject === o && note.querySelector("label input");
      if (field) field.focus();
      else note.textContent = verdict ? "Native reading " + nativeVerdictPhrase(verdicts.get(o)) + ". Right-click the piece to add a note." : "Native reading verdict cleared.";
    };
    const item = (label, verdict, action) => button((now?.verdict === verdict ? "● " : "") + label, action);
    const cancel = () => button("Cancel", () => { menu.hidden = true; });
    menu.append(element("strong", "Native reading · " + nativeLabel(o)), item("Right ✓", "right", () => set("right")));
    if (noun) menu.append(item("Not a " + noun + " — keep the picture", "not_native", () => set("not_native")));
    menu.append(item("Should be…", "wrong_type", () => {
      menu.replaceChildren(element("strong", "Should be"), ...NATIVE_TYPES.map(([key, label]) =>
        button((now?.type === key ? "● " : "") + label, () => set("wrong_type", { type: key }))), cancel());
      menuOnScreen();
    }));
    if (noun) menu.append(item("Wrong reading…", "wrong_reading", () => {
      const ticks = nativeFaults(assigned).map(([key, label]) => {
        const input = element("input"), row = element("label");
        input.type = "checkbox"; input.value = key; input.checked = !!now?.faults?.includes(key);
        row.append(input, " " + label);
        return row;
      });
      const keep = button("Keep", () => {
        const faults = ticks.map(row => row.firstChild).filter(input => input.checked).map(input => input.value);
        set("wrong_reading", faults.length ? { faults } : {});
      });
      keep.className = "primary";
      menu.replaceChildren(element("strong", "What is wrong in the reading?"), ...ticks, element("span", "", "actions"));
      menu.lastChild.append(keep, cancel());
      menuOnScreen();
    }));
    if (now) menu.append(button("Clear verdict", () => set(null)));
  }
  // Edit a picture's SVG text, with a live preview. Starts from the stored file.
  async function writeSvg(o, original) {
    let start;
    try { start = svgs.get(o) ?? await original; }
    catch (error) { note.textContent = "Could not read this picture: " + error.message; menu.hidden = true; return; }
    const input = element("textarea"), preview = element("div", "", "debug-svg-preview");
    input.rows = 14; input.spellcheck = false; input.value = start;
    const save = button("Keep SVG", () => {
      checkpoint();
      if (input.value.trim() === (start ?? "").trim() && !svgs.has(o)) { menu.hidden = true; return; }
      svgs.set(o, input.value.trim());
      pieces.get(o)?.node.classList.add("latexed");
      menu.hidden = true; note.textContent = "SVG kept for " + nameOf(o) + ".";
    });
    save.className = "primary";
    let timer;
    const refresh = () => {
      try { preview.replaceChildren(svgPreview(input.value)); save.disabled = false; }
      catch (error) { preview.replaceChildren(element("small", "Not valid SVG yet: " + error.message)); save.disabled = true; }
    };
    input.oninput = () => { clearTimeout(timer); timer = setTimeout(refresh, 250); };
    input.onkeydown = e => { e.stopPropagation(); if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) save.click(); if (e.key === "Escape") menu.hidden = true; };
    menu.classList.add("wide");
    menu.replaceChildren(element("strong", "SVG for " + nameOf(o)), input, preview, element("span", "", "actions"));
    menu.lastChild.append(save, button("Cancel", () => { menu.hidden = true; }));
    refresh(); input.focus();
    // Wider than the type menu: keep it on screen.
    menuOnScreen();
  }
  // Type or correct the LaTeX of maths pieces, with a live preview.
  function writeLatex(objects) {
    const key = latexKey(objects), input = element("textarea"), preview = element("div", "", "debug-latex-preview");
    // Peep writes chemistry as mhchem \ce{}; plain maths typed under mhchem is still
    // read as chemistry (a hint, not a transcription); a note can say otherwise.
    const picker = element("select");
    for (const [key, { label }] of Object.entries(FORMATS)) picker.add(new Option(label, key));
    input.rows = 3; input.spellcheck = false;
    input.value = latexes.get(key)?.latex ?? (objects.length === 1 ? latexOf(objects[0]) ?? "" : "");
    picker.value = latexes.get(key)?.format ?? (objects.length === 1 ? formatOf(objects[0]) : null) ??
      (/\\ce\{/.test(input.value) ? "mhchem" : /\\pu\{/.test(input.value) ? "quantity" : "latex");
    input.placeholder = String.raw`e.g. v = \frac{d}{t}`;
    // An invalid entry is never blocked: ask whether it is printed that way.
    const ask = element("span", "", "actions"), finish = printed => {
      checkpoint();
      latexes.set(key, { objects, latex: input.value.trim(), format: picker.value, ...(printed ? { printed: true } : {}) });
      for (const o of objects) pieces.get(o)?.node.classList.add("latexed");
      menu.hidden = true; note.textContent = "LaTeX kept for " + (objects.length > 1 ? objects.length + " pieces as one expression" : nameOf(objects[0])) + (printed ? " (as printed)." : ".");
    };
    ask.hidden = true;
    ask.append(element("small", "Is this how it is printed?"), button("Yes", () => finish(true)), button("No", () => { ask.hidden = true; input.focus(); }));
    const save = button("Keep LaTeX", () => {
      const found = checkOf(input.value.trim());
      if (found?.status === "invalid") { ask.hidden = false; return; }
      finish(false);
    });
    save.className = "primary";
    const checkOf = text => text ? validate(picker.value, FORMATS[picker.value].wrap?.(text) ?? text) : null;
    const refresh = () => {
      const latex = input.value.trim(), shown = latex && mathElement(latex, { display: true });
      ask.hidden = true;
      if (picker.value === "mhchem" && latex && !/\\ce\{/.test(latex)) shown && shown.setAttribute("title", "Shorthand: will be read as \\ce{" + latex + "}");
      preview.replaceChildren(shown || element("small", "Type LaTeX to see it."));
      save.disabled = true;
      // Typesetting is asynchronous; enable saving once the formula has typeset.
      if (shown) void mathRendered(shown).then(valid => {
        if (!shown.isConnected) return;
        if (!valid) preview.replaceChildren(element("small", "Could not preview this LaTeX."));
        save.disabled = !valid;
      });
    };
    input.oninput = refresh;
    input.onkeydown = e => { e.stopPropagation(); if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) save.click(); if (e.key === "Escape") menu.hidden = true; };
    menu.replaceChildren(element("strong", objects.length > 1 ? "LaTeX for these " + objects.length + " pieces" : "LaTeX for " + nameOf(objects[0])),
      picker, input, preview, ask, element("span", "", "actions"));
    picker.onchange = refresh;
    menu.lastChild.append(save, button("Cancel", () => { menu.hidden = true; }));
    refresh(); input.focus();
  }
  function badges() {
    for (const g of groups) {
      const icons = g.node?.querySelector(".debug-types");
      if (!icons) continue;
      g.node.querySelector(".debug-group-name").textContent = groupName(g.members, typeOf);
      const counts = new Map();
      for (const o of g.members) counts.set(typeOf(o), (counts.get(typeOf(o)) ?? 0) + 1);
      icons.replaceChildren(...[...counts].map(([role, n]) => {
        const icon = element("span", (ICONS[role] ?? "•") + (counts.size > 1 && n > 1 ? n : ""));
        icon.title = (roleNames.get(role) ?? role) + (counts.size > 1 ? " · " + n : "");
        return icon;
      }));
      icons.classList.toggle("mixed", counts.size > 1);
      // The native type assigned to the group's figures, tables and graphs, and any verdict on it.
      const read = [...new Set(g.members.map(figureOf))].filter(o => nativeOf(o));
      const tag = g.node.querySelector(".debug-native");
      tag.textContent = tag.title = read.map(nativeLabel).join(" | ");
      for (const o of read) { const p = pieces.get(o); if (p) p.node.title = nameOf(o) + " · " + nativeLabel(o); }
    }
  }
  note.setAttribute("role", "status");

  const groups = initial.map(island => {
    const [l,t,r,b] = bounds(island.members.map(region));
    return { name: island.name, members: [...island.members], ox: ((l+r)/2-cx)*spread, oy: ((t+b)/2-cy)*spread,
      vx: 0, vy: 0, node: null, parent: null, rx: 0, ry: 0, foreign: !!island.foreign };
  });
  // Pieces from other parts, offered to pull into the part being edited.
  const foreign = new Set(initial.filter(i => i.foreign).flatMap(i => i.members));
  // Nesting: a group may sit inside another (maths inside a line of text). It
  // keeps its own members and rides along with its parent at a fixed offset.
  const within = (g, ancestor) => { for (let p = g?.parent; p; p = p.parent) if (p === ancestor) return true; return false; };
  const family = g => [g, ...groups.filter(other => within(other, g))];
  const depthBelow = g => Math.max(0, ...groups.filter(c => c.parent === g).map(c => 1 + depthBelow(c)));
  // Nesting snaps the inner group to where it sits on the page relative to its parent.
  function nest(g, parent) {
    if (g === parent || within(parent, g)) return;
    g.parent = parent; g.ox = parent.ox; g.oy = parent.oy; g.rx = g.ry = 0; g.vx = g.vy = 0;
    // Parents draw behind their children.
    for (let p = parent; p; p = p.parent) if (p.node) board.prepend(p.node);
  }
  // Rebuild recorded nesting, sitting exactly where it does on the page.
  initial.forEach((island, i) => {
    const child = groups[i], parent = island.within && groups.find(g => g !== child && g.members.some(o => island.within.includes(o.id)));
    if (!parent || within(parent, child)) return;
    child.parent = parent; child.ox = parent.ox; child.oy = parent.oy; child.rx = child.ry = 0;
  });
  // Plain words for nesting: it belongs within the other group, in its place on the page.
  function insideNote(g, parent) {
    const answer = parent.members.some(o => typeOf(o) === "response_space");
    return "“" + groupName(g.members, typeOf) + "” now sits inside “" + groupName(parent.members, typeOf) + "”" +
      (answer ? ": it goes with the answer, like a prompt (w =) or a unit (cm)." : ", like maths inside a sentence.") +
      " Drag it to open space to take it out.";
  }
  function release(g) {
    for (const c of groups.filter(c => c.parent === g)) {
      c.parent = g.parent;
      if (c.parent) { c.rx = c.ox - c.parent.ox; c.ry = c.oy - c.parent.oy; }
    }
  }
  const groupOf = o => groups.find(g => g.members.includes(o));
  const pieces = new Map(), made = new Map();
  const bud = element("div", "", "debug-island debug-bud");
  bud.hidden = true;
  // Undo: whole-board snapshots taken before each change.
  const past = [];
  let free = false; // Set once the person pans or zooms; edges stop pushing groups back.
  function snapshot() {
    const links = new Map();
    for (const p of made.values()) if (p.link) links.set(p, [...p.link]);
    return {
      groups: groups.map(g => ({ g, name: g.name, members: [...g.members], ox: g.ox, oy: g.oy, parent: g.parent, rx: g.rx, ry: g.ry, empty: g.empty })),
      pieces: [...made.values()].map(p => ({ p, on: pieces.has(p.o), nx: p.nx, ny: p.ny, burst: p.burst && { ...p.burst }, link: links.get(p) })),
      binned: [...binned], leaked: [...leaked], opened: [...opened], notes: new Map(notes), intents: new Map(intents), pointsAt: new Map(pointsAt), verdicts: new Map(verdicts), latexes: new Map(latexes), svgs: new Map(svgs), shattered: new Map(shattered),
      moved: new Map(moved), retyped: new Map(retyped), counts: zones.map(z => z.count ?? 0),
    };
  }
  function checkpoint(state = snapshot()) { past.push(state); if (past.length > 100) past.shift(); undoButton.disabled = false; }
  function undo() {
    const s = past.pop();
    undoButton.disabled = !past.length;
    if (!s) { note.textContent = "Nothing to undo."; return; }
    for (const g of groups) if (!s.groups.some(x => x.g === g)) g.node?.remove();
    groups.splice(0, groups.length, ...s.groups.map(x => Object.assign(x.g, { name: x.name, members: x.members, ox: x.ox, oy: x.oy,
      parent: x.parent, rx: x.rx, ry: x.ry, empty: x.empty, vx: 0, vy: 0 })));
    for (const g of groups) if (g.node && !g.node.isConnected) board.prepend(g.node);
    const sets = new Map();
    for (const x of s.pieces) {
      Object.assign(x.p, { nx: x.nx, ny: x.ny, burst: x.burst, link: null });
      if (x.on && !pieces.has(x.p.o)) { pieces.set(x.p.o, x.p); board.append(x.p.node); }
      if (!x.on && pieces.has(x.p.o)) { x.p.node.remove(); pieces.delete(x.p.o); }
      if (x.link) { const key = x.link.map(q => q.o.id).sort().join(" "); if (!sets.has(key)) sets.set(key, new Set(x.link)); x.p.link = sets.get(key); }
    }
    binned.splice(0, binned.length, ...s.binned); leaked.splice(0, leaked.length, ...s.leaked);
    opened.splice(0, opened.length, ...s.opened);
    for (const [target, source] of [[notes, s.notes], [intents, s.intents], [pointsAt, s.pointsAt], [verdicts, s.verdicts], [latexes, s.latexes], [svgs, s.svgs], [shattered, s.shattered], [moved, s.moved], [retyped, s.retyped]]) {
      target.clear(); for (const [k, v] of source) target.set(k, v);
    }
    zones.forEach((z, i) => { if (z.key !== "bin") { z.count = s.counts[i]; z.node.textContent = z.node.label + (z.count ? " · " + z.count : ""); } });
    bin.textContent = "🗑 Bin" + (binned.length + leaked.length ? " · " + (binned.length + leaked.length) : "");
    for (const p of made.values()) p.node.classList.toggle("noted", !!(notes.get(p.o) ?? rationale(p.o)));
    if (focused && !groups.includes(focused)) focused = null;
    badges(); note.textContent = "Undone."; wake();
  }
  function makePiece(o, at, color) {
    const [x0,y0,x1,y1] = region(o);
    const node = element("canvas", "", "debug-chunk");
    // Raw straight lines have no width or height: leave room for the stroke and a grip.
    const pad = o.source === "saved" ? 0 : 3;
    // Redrawn at the zoom it will be shown at, so drilled-in ink stays sharp.
    let painted;
    node.paint = zoom => {
      // Cap each canvas near four megapixels, however far the view is zoomed in.
      const d = Math.min(zoom * devicePixelRatio * 1.25, Math.sqrt(4e6 / ((x1-x0+2*pad) * (y1-y0+2*pad) || 1)));
      if (d === painted) return;
      painted = d;
      const ctx = node.getContext("2d");
      node.width = Math.max(1, Math.ceil((x1-x0+2*pad)*d)); node.height = Math.max(1, Math.ceil((y1-y0+2*pad)*d));
      ctx.setTransform(d,0,0,d,(pad-x0)*d,(pad-y0)*d);
      ctx.beginPath(); ctx.rect(x0-pad,y0-pad,x1-x0+2*pad,y1-y0+2*pad); ctx.clip();
      // A picture's own SVG part arrives as an image of just that part.
      if (o.picture) {
        if (o.picture.complete) ctx.drawImage(o.picture, x0, y0, x1-x0, y1-y0);
        else o.picture.addEventListener("load", () => { painted = null; node.paint(z); }, { once: true });
        return;
      }
      inkOf(o, ctx, color);
    };
    node.paint(z);
    node.title = nameOf(o);
    const piece = { o, node, pad, box: [x0,y0,x1,y1], sized: 0, nx: 0, ny: 0, x: at?.[0] ?? x0, y: at?.[1] ?? y0, tilt: 0, link: null, burst: null };
    node.onpointerdown = e => start(e, { piece });
    node.ondblclick = () => piece.link ? (checkpoint(), unlink(piece)) : piece.burst ? regather(piece) :
      o.original.kind === "part" ? openPart(piece) : shatter(piece);
    node.oncontextmenu = e => { e.preventDefault(); annotate(piece); chooseType(unitOf(piece).map(p => p.o), menuAt(e), "This piece is"); };
    node.classList.toggle("noted", !!rationale(o));
    pieces.set(o, piece); made.set(o, piece);
    board.append(node);
    return piece;
  }
  for (const o of children) makePiece(o);

  // Stacked text lines in the same group (e.g. "energy" over "release") form one label.
  function linkLines(objects) {
    const fresh = objects.map(o => pieces.get(o));
    const textual = o => o.source === "text" || (o.source === "saved" && !["figure","part"].includes(o.original.kind));
    for (const a of fresh) for (const b of fresh) {
      if (a === b || !textual(a.o) || !textual(b.o) || groupOf(a.o) !== groupOf(b.o)) continue;
      const [al,at,ar,ab] = region(a.o), [bl,bt,br,bb] = region(b.o), ha = ab-at, hb = bb-bt;
      const gap = bt - ab, aligned = Math.abs((al+ar)/2 - (bl+br)/2) < .6 * Math.max(ar-al, br-bl) || (al < br && bl < ar);
      if (Math.max(ha,hb) / Math.min(ha,hb) < 1.5 && gap > -.25*ha && gap < .6*ha && aligned) {
        const link = a.link ?? b.link ?? new Set();
        for (const p of [a, b, ...(a.link ?? []), ...(b.link ?? [])]) { link.add(p); p.link = link; }
      }
    }
  }
  linkLines(children);
  // Show words already tied together as linked again.
  function relink(objects) {
    for (const ids of ties()) {
      if (!objects.some(o => ids.includes(o.id))) continue;
      const tied = [...pieces.values()].filter(p => ids.includes(p.o.id));
      if (tied.length > 1 && tied.length === ids.length) tie(tied[0], tied.slice(1));
    }
  }
  function tie(q, others) {
    const link = new Set([q, ...others].flatMap(unitOf));
    for (const p of link) {
      p.link = link;
      p.burst = q.burst && { ...q.burst }; // One shared offset keeps their printed spacing.
      p.nx = q.nx; p.ny = q.ny;
    }
  }
  // The word a dragged word was dropped on, if any.
  function wordAt(point, unit, box) {
    if (!unit.every(p => p.o.source === "word")) return null;
    let best = null, most = 0;
    for (const q of pieces.values()) {
      if (q.o.source !== "word" || unit.includes(q)) continue;
      const b = boxAt(q, home(q)), w = Math.min(box[2],b[2]) - Math.max(box[0],b[0]), h = Math.min(box[3],b[3]) - Math.max(box[1],b[1]);
      const size = b => (b[2]-b[0]) * (b[3]-b[1]);
      const share = w > 0 && h > 0 ? w*h / Math.min(size(b), size(box)) : 0;
      const score = inside(b, point, 0) ? 1 + share : share > .25 ? share : 0;
      if (score > most) { most = score; best = q; }
    }
    return best;
  }
  // Replace a part with the groups inside it. Only the view changes, not the groupings.
  function openPart(p) {
    const inner = open(p.o) ?? [];
    if (!inner.length) { note.textContent = "Peep found nothing inside this part on this page."; return; }
    checkpoint();
    const g = groupOf(p.o), [l,t,r,b] = p.box, ox = g.ox + p.nx, oy = g.oy + p.ny;
    g.members = g.members.filter(o => o !== p.o);
    p.node.remove(); pieces.delete(p.o);
    if (!g.members.length) { g.node?.remove(); groups.splice(groups.indexOf(g), 1); }
    for (const island of inner) {
      const [x0,y0,x1,y1] = bounds(island.members.map(region));
      groups.push({ name: island.name, members: [...island.members], ox: ox + ((x0+x1)/2 - (l+r)/2) * spread,
        oy: oy + ((y0+y1)/2 - (t+b)/2) * spread, vx: 0, vy: 0, node: null, parent: null, rx: 0, ry: 0 });
      for (const o of island.members) { const [x,y] = region(o); makePiece(o, [p.x + x - l, p.y + y - t]); opened.push(o); }
    }
    linkLines(inner.flatMap(island => island.members));
    note.textContent = "Opened " + nameOf(p.o) + ".";
    focus(null);
  }
  function focus(g) {
    focused = g; free = false;
    // One group, or every group with space left over to pull things apart.
    // The overview frames this part's own groups; borrowed neighbours may lie off to the side.
    const own = groups.filter(other => !other.foreign), framed = own.length ? own : groups;
    const [l,t,r,b] = g ? familyBox(g) : bounds(framed.map(other => groupBox(other)).filter(Boolean).concat(groups.length ? [] : [region(scope)]));
    const width = (W - 2*margin.x) * .88, height = (H - margin.top - margin.bottom) * .88;
    z = Math.max(.05, Math.min(g ? 12 : 2.2, width / (r-l || 1), height / (b-t || 1)));
    if (!g) wide = z;
    tx = (l+r)/2; ty = (t+b)/2 - (margin.top - margin.bottom) / 2 / z;
    // Faded pieces stay at normal resolution; only the focused group needs more.
    for (const p of pieces.values()) p.node.paint(g && family(g).some(f => f.members.includes(p.o)) ? z : wide);
    back.hidden = !g;
    wake();
  }
  // A note travels with the corrections as the object's rationale.
  function annotate(p) {
    const subject = p.leak?.figure ?? p.o, input = element("input");
    input.value = notes.get(subject) ?? rationale(subject) ?? "";
    input.placeholder = "What did the extractor get wrong?";
    const label = element("label", "Note on " + nameOf(subject) + " ");
    label.append(input);
    // Intent hint: what the paper means by this object, with its own note.
    note.subject = subject;
    const kind = element("select"), basis = element("select"), why = element("input"), now = intents.get(subject) ?? intentOf(subject) ?? {};
    for (const [key, title] of INTENTS) kind.add(new Option(title, key));
    basis.add(new Option("My judgement", "producer_judgement")); basis.add(new Option("Question wording says so", "question_wording"));
    kind.value = now.intent ?? ""; basis.value = now.basis ?? "producer_judgement"; why.value = now.note ?? "";
    why.placeholder = "Intent note (optional)";
    const keep = () => { checkpoint(); if (kind.value) intents.set(subject, { intent: kind.value, basis: basis.value, ...(why.value.trim() ? { note: why.value.trim() } : {}) });
      else intents.delete(subject); };
    kind.onchange = basis.onchange = why.onchange = keep;
    why.onkeydown = e => e.stopPropagation();
    input.oninput = () => {
      notes.set(subject, input.value.trim());
      p.node.classList.toggle("noted", !!input.value.trim());
    };
    input.onkeydown = e => {
      if (e.key !== "Enter" && e.key !== "Escape") return;
      e.preventDefault(); e.stopPropagation();
      note.textContent = input.value.trim() ? "Note kept." : "";
    };
    const aimButton = button("Points at…", () => aim(p.o));
    aimButton.title = "Then click the spot on a figure this label points at";
    note.replaceChildren(label, kind, basis, why, aimButton); input.focus();
  }
  // Points at: the next click on a figure records an anchor, in unrotated PDF points, for this label.
  function aim(subject) {
    const element_ = element("input");
    element_.placeholder = "Element name (optional)";
    const stop = () => { board.removeEventListener("pointerdown", click, true); dialog.removeEventListener("keydown", key, true); };
    const key = e => { if (e.key !== "Escape") return; e.preventDefault(); e.stopPropagation(); stop(); note.textContent = "Points-at cancelled."; };
    const click = e => {
      if (e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      const at = pointer(e);
      const figure = [...pieces.values()].find(q => q.o !== subject && (q.o.original?.kind === "figure" || typeOf(q.o) === "figure") && inside(boxAt(q, home(q)), at, 0));
      if (!figure) { note.textContent = "That is not on a figure. Click the spot on the figure, or Esc to cancel."; note.append(element_); return; }
      stop();
      const [l, t] = home(figure), [x0, y0, x1, y1] = figure.box, [r, b] = [l + x1 - x0, t + y1 - y0];
      const anchor = [x0 + (at[0] - l) / ((r - l) || 1) * (x1 - x0), y0 + (at[1] - t) / ((b - t) || 1) * (y1 - y0)].map(v => Math.round(v * 10) / 10);
      checkpoint();
      pointsAt.set(subject, { target: figure.o.id, anchor, ...(element_.value.trim() ? { element: element_.value.trim() } : {}) });
      note.textContent = nameOf(subject) + " points at " + nameOf(figure.o) + " (" + anchor.join(", ") + ")" + (element_.value.trim() ? " · " + element_.value.trim() : "") + ".";
    };
    element_.onkeydown = e => e.stopPropagation();
    note.replaceChildren("Click the spot on the figure this label points at; Esc cancels. ", element_);
    board.addEventListener("pointerdown", click, true); dialog.addEventListener("keydown", key, true);
  }
  const unitOf = p => p.link ? [...p.link] : [p];
  function unlink(p) {
    p.link.delete(p);
    if (p.link.size < 2) for (const q of p.link) q.link = null;
    p.link = null;
  }
  // Break a figure into the raw shapes and text inside it. Parts spring away from
  // its centre and rest apart; "burst" is display only and never exported.
  // Saved pictures are SVG files, not the page's own shapes, so they cannot be
  // taken apart here; trying made them vanish. Text still splits into words.
  const PICTURES = ["figure", "graph", "matching", "artwork", "vector", "raster", "image"];
  function shatter(p) {
    // Saved pictures come apart into the drawn parts of their own SVG file. Drag
    // parts to another group for a separate picture; bin those that don't belong.
    if (p.o.source === "image" || (p.o.source === "saved" && PICTURES.includes(p.o.original.kind))) {
      if (!pictureParts?.(p.o, true)) { note.textContent = "This picture has no SVG file to take apart."; return; }
      note.textContent = "Opening the picture's parts…";
      pictureParts(p.o).then(parts => {
        if (!pieces.has(p.o)) return;
        parts = (parts ?? []).filter(o => !pieces.has(o));
        if (parts.length < 2) { note.textContent = "This picture is a single drawn part, so there is nothing to take apart."; return; }
        if (parts.length > 300) { note.textContent = "This picture has " + parts.length + " drawn parts, too many to lay out here. Use Picture parts… in the page view instead."; return; }
        burst(p, parts, []);
        note.textContent = "Took the picture apart into " + parts.length + " drawn parts. Drag parts to another group for a separate picture; bin parts that don't belong.";
      }).catch(error => { note.textContent = "Could not open the picture: " + error.message; });
      return;
    }
    const parts = (contents(p.o)).filter(o => !pieces.has(o));
    const strays = p.o.original.kind === "figure" ? leaks(p.o).filter(leak => !pieces.has(leak.glyph)) : [];
    if (!parts.length || parts.length + strays.length < 2) {
      note.textContent = "This is a single piece, so there is nothing to take apart.";
      return;
    }
    note.textContent = "Took apart " + parts.length + " pieces." + (strays.length ?
      " Red text leaked in from another label: bin it to report that." : "") +
      (parts.some(o => o.source === "word") ? " Drop one word on another to keep them together." : "");
    burst(p, parts, strays);
  }
  function burst(p, parts, strays) {
    const before = snapshot();
    const g = groupOf(p.o), [fx,fy,fr,fb] = region(p.o), mx = (fx+fr)/2, my = (fy+fb)/2;
    g.members = g.members.filter(o => o !== p.o);
    checkpoint(before);
    shattered.set(p.o, parts);
    p.node.remove(); pieces.delete(p.o);
    const stray = new Map(strays.map(leak => [leak.glyph, leak.label]));
    [...parts, ...stray.keys()].forEach((o, i) => {
      const [x0,y0,x1,y1] = region(o), part = makePiece(o, [p.x + x0 - fx, p.y + y0 - fy],
        stray.has(o) ? "#b91c1c" : ["text","word"].includes(o.source) ? "#075ca8" : "#bd5312");
      if (stray.has(o)) part.leak = { figure: p.o, label: stray.get(o) };
      let dx = (x0+x1)/2 - mx, dy = (y0+y1)/2 - my, n = Math.hypot(dx, dy);
      // Parts sharing the centre fan out instead of staying stacked.
      if (n < 1) { const angle = i * 2.4; dx = Math.cos(angle); dy = Math.sin(angle); n = 1; }
      const push = n * .5 + 14 / z;
      part.burst = { figure: p.o, offset: [dx/n * push, dy/n * push] };
      [part.nx, part.ny] = part.burst.offset;
      g.members.push(o);
    });
    // Letters leaking from one label move as a unit, at one shared offset.
    for (const label of new Set(stray.values())) {
      const link = new Set([...stray].filter(([,owner]) => owner === label).map(([o]) => pieces.get(o)));
      const [first] = link;
      for (const q of link) {
        q.burst.offset = first.burst.offset; [q.nx, q.ny] = q.burst.offset;
        if (link.size > 1) q.link = link;
      }
    }
    relink(parts);
    if (focused === g) focus(g); else if (!focused) focus(null);
  }
  // Pull a broken figure's parts in this group back into their page positions.
  function regather(p) {
    checkpoint();
    const g = groupOf(p.o), figure = p.burst.figure;
    for (const o of g.members) {
      const q = pieces.get(o);
      if (q.burst?.figure === figure) { q.burst = null; q.nx = q.ny = 0; }
    }
    if (focused === g) focus(g); else if (!focused) focus(null);
  }

  // Where a piece wants to be (top-left, page units) and its box there.
  const home = (p, g = groupOf(p.o)) => { const [x0,y0] = p.box; return [x0 + g.ox + p.nx, y0 + g.oy + p.ny]; };
  const boxAt = (p, [x,y]) => { const [x0,y0,x1,y1] = p.box; return [x, y, x + x1-x0, y + y1-y0]; };
  const groupBox = (g, without = []) => {
    const boxes = g.members.filter(o => !without.includes(o)).map(o => boxAt(pieces.get(o), home(pieces.get(o), g)));
    if (!boxes.length && g.empty) return [g.empty[0] + g.ox, g.empty[1] + g.oy, g.empty[2] + g.ox, g.empty[3] + g.oy];
    return boxes.length ? bounds(boxes) : null;
  };
  // Drop target: the group whose (padded) box overlaps the dragged box most,
  // or failing that the one under the pointer. Touching counts as joining.
  // Leaving out a group being dragged (and what is nested in it), so a nested group
  // pulled out of its parent no longer counts as inside the parent it is leaving.
  const familyBox = (g, skip = null) => {
    const boxes = family(g).filter(f => !skip || (f !== skip && !within(f, skip))).map(f => groupBox(f)).filter(Boolean);
    return boxes.length ? bounds(boxes) : null;
  };
  // Inner half of a group's box nests (puts inside); the outer ring (or just touching) joins.
  const dropMode = (g, point) => {
    if (g.empty && !g.members.length) return "merge"; // An empty group is filled, never nested into.
    const box = familyBox(g, drag?.group);
    if (!box) return "merge";
    const [l,t,r,b] = box, w = (r-l)/4, h = (b-t)/4;
    return point[0] > l+w && point[0] < r-w && point[1] > t+h && point[1] < b-h ? "nest" : "merge";
  };
  const groupAt = (point, skip, without, box) => {
    // The innermost group under the pointer wins, so nested groups can be reached.
    const under = groups.filter(g => g !== skip && !within(g, skip) && (g.empty || g.members.some(o => !without.includes(o))) &&
      (b => b && inside(b, point, 4/z))(familyBox(g, skip))).sort((a,b) => Number(within(b,a)) - Number(within(a,b)));
    if (under.length) return under[0];
    const pad = 14/z;
    if (box) box = [box[0]-.5, box[1]-.5, box[2]+.5, box[3]+.5]; // Flat lines need an area to overlap.
    let best = null, most = 0;
    for (const g of groups) {
      if (g === skip || within(g, skip)) continue;
      const b = groupBox(g, without);
      if (!b) continue;
      if (box) {
        const w = Math.min(box[2], b[2]+pad) - Math.max(box[0], b[0]-pad);
        const h = Math.min(box[3], b[3]+pad) - Math.max(box[1], b[1]-pad);
        if (w > 0 && h > 0 && w*h > most) { most = w*h; best = g; }
      }
      if (!best && inside(b, point, 8/z)) best = g;
    }
    return best;
  };
  // Linked pieces follow the dragged one, keeping their page offsets from it.
  const dragTarget = p => {
    const [lx,ly] = region(drag.piece.o), [x0,y0] = region(p.o);
    return [drag.at[0]-drag.grab[0] + x0-lx, drag.at[1]-drag.grab[1] + y0-ly];
  };
  const dragBox = () => drag.piece ? bounds(drag.unit.map(p => boxAt(p, dragTarget(p)))) : groupBox(drag.group);
  const zoneAt = e => zones.find(({ node }) => { const r = node.getBoundingClientRect();
    return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; }) ?? null;
  const menuAt = e => { const r = dialog.getBoundingClientRect(); return [Math.min(e.clientX - r.left, r.width - 220), Math.min(e.clientY - r.top, r.height - 320)]; };

  function pointer(e) {
    const rect = board.getBoundingClientRect();
    return toPage(e.clientX - rect.left, e.clientY - rect.top);
  }
  function start(e, target) {
    if (e.button !== 0) return;
    e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId);
    const at = pointer(e);
    target.before = snapshot(); target.from = at;
    const origin = target.piece ? home(target.piece) : [target.group.ox, target.group.oy];
    drag = { ...target, unit: target.piece ? unitOf(target.piece) : null,
      grab: [at[0]-origin[0], at[1]-origin[1]], at, last: at, vx: 0, vy: 0, zone: null };
    menu.hidden = true;
    for (const p of drag.unit ?? []) p.node.classList.add("lifted");
    dialog.classList.add("dragging"); // Pieces may leave the board to reach the bin.
    wake();
    e.currentTarget.onpointermove = move;
    e.currentTarget.onpointerup = e.currentTarget.onpointercancel = end;
  }
  const pop = node => { node.classList.remove("pop"); void node.offsetWidth; node.classList.add("pop"); };
  function move(e) {
    if (!drag) return;
    const at = pointer(e);
    drag.vx = drag.vx * .5 + (at[0] - drag.last[0]) * .5; drag.vy = drag.vy * .5 + (at[1] - drag.last[1]) * .5;
    drag.last = drag.at = at;
    wake();
    if (drag.group) { drag.group.ox = at[0] - drag.grab[0]; drag.group.oy = at[1] - drag.grab[1]; }
    drag.zone = zoneAt(e);
    for (const z of zones) z.node.classList.toggle("over", z === drag.zone);
    const over = drag.zone ? null : drag.piece ? groupAt(at, null, drag.unit.map(p => p.o), dragBox()) : groupAt(at, drag.group, [], dragBox());
    // Pulling pieces out of their group: the blob stretches while they would still
    // drop back in, then pinches off into a bud of their own once they would not.
    if (drag.piece) {
      const own = groupOf(drag.piece.o), rest = own.members.length > drag.unit.length;
      const detached = rest && over !== own;
      if (detached !== !!drag.detached) {
        drag.detached = detached;
        if (detached) {
          bud.style.setProperty("--tint", own.node?.style.getPropertyValue("--tint") ?? "");
          pop(bud); if (own.node) pop(own.node);
        }
      }
      bud.hidden = !detached || !!over || !!drag.zone;
      own.node?.classList.toggle("stretch", rest && !detached);
    }
    // A nested group pulled out of its parent: the parent stretches, then lets go.
    if (drag.group?.parent) {
      const parent = drag.group.parent, detached = over !== parent;
      if (detached !== !!drag.detached) {
        drag.detached = detached;
        if (detached) { if (drag.group.node) pop(drag.group.node); if (parent.node) pop(parent.node); }
      }
      parent.node?.classList.toggle("stretch", !detached);
    }
    drag.mode = over && !(drag.piece && over === groupOf(drag.piece.o) && over.members.length === drag.unit.length) ? dropMode(over, at) : null;
    for (const g of groups) {
      const on = g === over && g !== groupOf(drag.piece?.o);
      g.node?.classList.toggle("over", on);
      if (g.node) g.node.dataset.drop = on ? (drag.mode === "merge" ? "JOIN" : "PUT INSIDE") : "";
    }
    const word = !drag.zone && drag.piece ? wordAt(at, drag.unit, dragBox()) : null;
    if (word !== drag.word) {
      drag.word?.node.classList.remove("tie"); word?.node.classList.add("tie"); drag.word = word;
    }
  }
  function discard(objects, zone = zones[0]) {
    for (const o of objects) {
      if (zone.key !== "bin") {
        const g = groupOf(o), p = pieces.get(o);
        if (p.leak) continue; // Leaked letters are reported via the bin only.
        if (g) g.members = g.members.filter(m => m !== o);
        p.link && unlink(p); p.node.remove(); pieces.delete(o);
        moved.set(o, zone.place); zone.count++;
        zone.node.textContent = zone.node.label + " · " + zone.count;
        continue;
      }
      const g = groupOf(o), p = pieces.get(o);
      if (g) g.members = g.members.filter(m => m !== o);
      p.link && unlink(p);
      p.node.remove(); pieces.delete(o);
      if (p.leak) leaked.push({ ...p.leak, glyph: o }); else binned.push(o);
    }
    bin.textContent = "🗑 Doesn't belong · " + (binned.length + leaked.length);
  }
  function end(e) {
    e.currentTarget.onpointermove = e.currentTarget.onpointerup = e.currentTarget.onpointercancel = null;
    if (!drag) return;
    const { piece, group, unit, at, grab, vx, vy, mode, before, from } = drag;
    // A click without movement changes nothing worth undoing.
    if (drag.zone || Math.hypot(at[0] - from[0], at[1] - from[1]) * z > 2) checkpoint(before);
    const box = dragBox(), zone = drag.zone, word = !zone && piece ? wordAt(at, unit, box) : null;
    drag.word?.node.classList.remove("tie");
    drag = null;
    for (const z of zones) z.node.classList.remove("over");
    dialog.classList.remove("dragging");
    bud.hidden = true;
    for (const g of groups) g.node?.classList.remove("stretch");
    for (const g of groups) { g.node?.classList.remove("over"); if (g.node) g.node.dataset.drop = ""; }
    for (const p of unit ?? []) p.node.classList.remove("lifted");
    if (zone) discard(piece ? unit.map(p => p.o) : [...group.members], zone);
    else if (piece) {
      const objects = unit.map(p => p.o), dropped = [at[0]-grab[0], at[1]-grab[1]], [x0,y0] = region(piece.o);
      const from = groupOf(piece.o), target = word ? groupOf(word.o) : groupAt(at, null, objects, box);
      const moveTo = g => { for (const p of unit) {
        const old = groupOf(p.o);
        if (old !== g) { old.members = old.members.filter(o => o !== p.o); g.members.push(p.o); }
        // A burst part returned to its own group rests beside the other parts.
        if (old !== g) p.burst = null;
        [p.nx, p.ny] = p.burst?.offset ?? [0, 0];
      } };
      // Members sit as they do on the page, so joining reassembles the diagram.
      if (target && !word && mode === "nest" && target !== from) {
        // A new group of just these pieces, sitting inside the target.
        const g = { name: "New group " + ++fresh, members: [], ox: dropped[0] - x0, oy: dropped[1] - y0, vx: 0, vy: 0, node: null, parent: null, rx: 0, ry: 0 };
        groups.push(g); moveTo(g); outline(g); nest(g, target);
        note.textContent = insideNote(g, target);
      }
      else if (target) {
        moveTo(target);
        if (word) { tie(word, unit); note.textContent = "Tied together. Double-click a word to untie it."; }
        else if (target !== from) note.textContent = "Merged into " + target.name + ".";
      }
      else if (from.members.every(o => objects.includes(o))) {
        for (const p of unit) p.burst = null;
        from.ox = dropped[0] - x0; from.oy = dropped[1] - y0; from.vx = vx; from.vy = vy; moveTo(from);
      } else {
        const g = { name: "New group " + ++fresh, members: [], ox: dropped[0] - x0, oy: dropped[1] - y0, vx, vy, node: null, parent: null, rx: 0, ry: 0 };
        groups.push(g); moveTo(g);
      }
    } else {
      const target = groupAt(at, group, [], box);
      if (target && target === group.parent && mode !== "merge") {
        group.rx = group.ry = 0; // Still inside its parent: back to its page position.
      } else if (target && mode === "nest") {
        nest(group, target);
        note.textContent = insideNote(group, target);
      } else if (target) {
        for (const o of group.members) { const p = pieces.get(o); p.burst = null; p.nx = p.ny = 0; }
        target.members.push(...group.members); group.members = [];
        release(group);
        note.textContent = "Merged into " + target.name + ".";
      } else {
        if (group.parent) { note.textContent = group.name + " taken out of " + group.parent.name + "."; group.parent = null; }
        group.vx = vx; group.vy = vy;
      }
    }
    for (const g of groups) if (g.members.length) g.empty = null; // Filled: an ordinary group from now on.
    for (const g of groups.filter(g => !g.members.length && !g.empty)) { release(g); g.node?.remove(); }
    groups.splice(0, groups.length, ...groups.filter(g => g.members.length || g.empty));
    if (focused && !groups.includes(focused)) focus(null);
    badges();
    wake();
  }
  function outline(g) {
    if (g.node) return g.node;
    const node = g.node = element("section", "", "debug-island");
    // Faint blob behind each group, tinted per group; its empty space drags the group.
    const hue = (groups.indexOf(g) * 67 + 20) % 360, r = () => 35 + Math.round(Math.random() * 30);
    node.style.background = `hsla(${hue}, 70%, 55%, .09)`;
    node.style.setProperty("--tint", `hsl(${hue}, 60%, 42%)`);
    node.style.borderRadius = `${r()}% ${100-r()}% ${r()}% ${100-r()}% / ${r()}% ${r()}% ${100-r()}% ${100-r()}%`;
    node.onpointerdown = e => { if (e.target === node) start(e, { group: g }); };
    node.ondblclick = e => { if (e.target === node) focus(focused === g ? null : g); };
    const handle = element("header");
    handle.onpointerdown = e => start(e, { group: g });
    handle.ondblclick = () => focus(focused === g ? null : g);
    handle.append("⠿ ", element("span", groupName(g.members, typeOf), "debug-group-name"));
    handle.title = "Drag to move or join · double-click to zoom in · right-click to say what it is";
    handle.oncontextmenu = e => { e.preventDefault(); chooseType([...g.members], menuAt(e), "This group is"); };
    handle.append(element("span", "", "debug-types"), element("span", "", "debug-native"));
    // Pulls every broken-apart piece in the group back to its place on the page.
    const together = element("button", "⟲ Reassemble", "debug-reassemble");
    together.type = "button";
    together.onpointerdown = e => e.stopPropagation();
    together.onclick = () => {
      checkpoint();
      for (const o of g.members) { const p = pieces.get(o); if (p.burst) { p.burst = null; p.nx = p.ny = 0; } }
      if (focused === g) focus(g); else wake();
    };
    handle.append(together);
    node.append(handle);
    queueMicrotask(badges);
    board.prepend(node);
    // Parents draw behind their children.
    for (let p = g.parent; p; p = p.parent) if (p.node) board.prepend(p.node);
    return node;
  }
  // A failure in one step would freeze the board silently; say what went wrong.
  function frame(now) {
    try { step(now); }
    catch (error) { frameId = 0; console.error(error); note.textContent = "The islands view stopped: " + error.message; }
  }
  function step(now) {
    frameId = 0;
    if (!dialog.open) return;
    // About 60 steps a second, so fast monitors neither work harder nor run faster.
    if (now - lastFrame < 12) { frameId = requestAnimationFrame(frame); return; }
    lastFrame = now; ticks++;
    let motion = 0; // Largest movement this step, in screen pixels.
    const px = vz;
    // Parents first, so nested groups follow them in the same step.
    const ordered = [...groups].sort((a,b) => Number(within(a,b)) - Number(within(b,a)));
    for (const g of ordered) {
      if (drag?.group === g) continue;
      if (g.parent) { g.ox = g.parent.ox + g.rx; g.oy = g.parent.oy + g.ry; continue; }
      g.ox += g.vx; g.oy += g.vy; g.vx *= .86; g.vy *= .86;
      // Keep the group's box on the board; bounce softly off the edges.
      const box = familyBox(g);
      if (!box) continue;
      // Measured in the view being eased toward, so a zoom never shoves groups about.
      const minX = (margin.x - W/2) / z + tx, maxX = (W/2 - margin.x) / z + tx;
      const minY = (margin.top - H/2) / z + ty, maxY = (H/2 - margin.bottom) / z + ty;
      const fix = (low, high, min, max) => low < min ? min - low : high > max ? Math.max(max - high, min - low) : 0;
      const fx = fix(box[0], box[2], minX, maxX), fy = fix(box[1], box[3], minY, maxY);
      if (fx && !focused && !free) { g.ox += fx; g.vx *= -.4; }
      if (fy && !focused && !free) { g.oy += fy; g.vy *= -.4; }
    }
    // Soft repulsion keeps released groups from settling on top of each other.
    const boxes = groups.map(g => g.parent ? null : familyBox(g));
    for (let i = 0; i < groups.length; i++) for (let j = i+1; j < groups.length; j++) {
      const a = boxes[i], b = boxes[j], gap = 40/z; // Blobs reach 18px past their ink.
      if (drag || !a || !b || a[2]+gap < b[0] || b[2]+gap < a[0] || a[3]+gap < b[1] || b[3]+gap < a[1]) continue;
      let dx = (b[0]+b[2]-a[0]-a[2])/2, dy = (b[1]+b[3]-a[1]-a[3])/2;
      // Fades out, so groups too crowded to separate still come to rest.
      const n = Math.hypot(dx,dy) || 1, push = .25 / z * Math.max(0, 1 - ticks / 180);
      dx /= n; dy /= n;
      for (const [g, s] of [[groups[i],-1],[groups[j],1]]) { g.vx += dx*push*s; g.vy += dy*push*s; }
    }
    for (const g of groups) motion = Math.max(motion, Math.abs(g.vx) * px, Math.abs(g.vy) * px);
    motion = Math.max(motion, Math.abs(z - vz) * 100, Math.abs(tx - vx) * px, Math.abs(ty - vy) * px);
    vz += (z - vz) * .18; vx += (tx - vx) * .18; vy += (ty - vy) * .18;
    if (Math.abs(z - vz) < .001) vz = z;
    for (const g of groups) for (const o of g.members) {
      const p = pieces.get(o);
      const [hx, hy] = drag?.unit?.includes(p) ? dragTarget(p) : home(p, g);
      const dx = hx - p.x, dy = hy - p.y;
      p.x += dx * .28; p.y += dy * .28;
      p.tilt += (Math.max(-9, Math.min(9, dx * vz * .35)) - p.tilt) * .3;
      motion = Math.max(motion, Math.abs(dx) * px, Math.abs(dy) * px, Math.abs(p.tilt));
      const [sx, sy] = toScreen(p.x - p.pad, p.y - p.pad);
      if (p.sized !== vz) { // Resizing forces layout, so only while zooming.
        const [x0,y0,x1,y1] = p.box;
        p.node.style.width = (x1-x0+2*p.pad)*vz + "px"; p.node.style.height = (y1-y0+2*p.pad)*vz + "px";
        p.sized = vz;
      }
      p.node.style.transform = `translate(${sx}px,${sy}px) rotate(${p.tilt}deg)`;
      p.node.classList.toggle("linked", !!p.link);
      p.node.classList.toggle("faded", !!focused && g !== focused && !within(g, focused));
      p.node.classList.toggle("foreign", !!g.foreign);
    }
    if (drag?.piece && !bud.hidden) {
      const [l,t,r,b] = bounds(drag.unit.map(p => boxAt(p, [p.x, p.y]))), [sx, sy] = toScreen(l, t);
      Object.assign(bud.style, { transform: `translate(${sx - 14}px,${sy - 14}px)`, width: (r-l)*vz + 28 + "px", height: (b-t)*vz + 28 + "px" });
    }
    for (const g of groups) {
      const node = outline(g);
      const pulled = drag?.detached && drag.piece && groupOf(drag.piece.o) === g ? drag.unit.map(p => p.o) : [];
      const [l,t,r,b] = bounds(family(g).flatMap(f => f.members).filter(o => !pulled.includes(o)).map(o => { const p = pieces.get(o); return boxAt(p, [p.x, p.y]); })
        .concat(family(g).filter(f => !f.members.length && f.empty).map(f => groupBox(f))));
      const [sx, sy] = toScreen(l, t), pad = 18 + 10 * depthBelow(g);
      Object.assign(node.style, { transform: `translate(${sx - pad}px,${sy - pad}px)`,
        width: (r-l)*vz + 2*pad + "px", height: (b-t)*vz + 2*pad + "px" });
      node.classList.toggle("faded", !!focused && g !== focused && !within(g, focused));
      node.classList.toggle("nested", !!g.parent);
      node.classList.toggle("empty", !g.members.length);
      node.classList.toggle("foreign", !!g.foreign);
      node.classList.toggle("spread", g.members.some(o => pieces.get(o).burst));
      node.classList.toggle("holds", groups.some(c => c.parent === g));
    }
    // Rest until the next interaction once all that is left is invisible.
    if (motion > .05) frameId = requestAnimationFrame(frame);
  }
  bin.textContent = "🗑 Doesn't belong";
  const back = button("← All groups", () => focus(null));
  relink(children);
  back.hidden = true;
  dialog.oncancel = e => { if (focused) { e.preventDefault(); focus(null); } };
  board.addEventListener("dblclick", wake);
  const save = button("Apply", () => {
    // A broken-up figure belongs with most of its parts, or is discarded with them.
    // Leaked letters belong to their label, so they never join a group themselves.
    // Another part's pieces left where they were change nothing; one pulled into
    // this part's groups is recorded as moved here, not regrouped.
    for (const g of groups) if (!g.foreign) for (const o of g.members)
      if (foreign.has(o) && places.self && !moved.has(o)) moved.set(o, places.self);
    // A picture taken apart: its parts are numbered pictures by the group they ended
    // in (the group with most of them keeps the original), or don't belong if binned.
    const pictures = [];
    // Picture part names: "12" or "12.3" (stroke 3 of element 12), in drawing order.
    const byRef = (a, b) => { const [x, i = -1] = String(a).split(".").map(Number), [y, j = -1] = String(b).split(".").map(Number); return x - y || i - j; };
    for (const [figure, parts] of shattered) {
      if (!parts.some(o => o.source === "svgpart")) continue;
      const kept = parts.filter(o => !binned.includes(o));
      const order = [...new Set(kept.map(groupOf))].sort((a, b) => kept.filter(o => groupOf(o) === b).length - kept.filter(o => groupOf(o) === a).length);
      const unite = os => [Math.min(...os.map(o => o.box[0])), Math.min(...os.map(o => o.box[1])), Math.max(...os.map(o => o.box[2])), Math.max(...os.map(o => o.box[3]))];
      const result = { pictures: order.map((g, i) => { const os = kept.filter(o => groupOf(o) === g);
        return { picture: i + 1, elements: os.map(o => o.original.index).sort(byRef), box: unite(os) }; }), removed: null };
      const gone = parts.filter(o => binned.includes(o));
      if (gone.length) result.removed = { elements: gone.map(o => o.original.index).sort(byRef), box: unite(gone) };
      if (result.pictures.length > 1 || result.removed) pictures.push({ figure, result });
    }
    const svgPart = o => o.source === "svgpart";
    binned.splice(0, binned.length, ...binned.filter(o => !svgPart(o)));
    const all = groups.filter(g => !g.foreign).map(g => ({ group: g, name: g.name, members: g.members.filter(o => !pieces.get(o).leak && !foreign.has(o) && !svgPart(o)),
      within: g.parent && !g.parent.foreign ? g.parent.members.filter(o => !pieces.get(o).leak && !foreign.has(o) && !svgPart(o)) : null }));
    // Counted by the groups the parts sit in, since picture parts never become objects themselves.
    for (const [figure, parts] of shattered) {
      const counts = all.map(i => parts.filter(o => i.group.members.includes(o)).length);
      const best = counts.indexOf(Math.max(...counts));
      if (counts[best]) all[best].members.push(figure); else binned.push(figure);
    }
    const islands = all.filter(i => i.members.length).map(({ group, ...island }) => island);
    const joins = [...new Set([...pieces.values()].map(p => p.link).filter(Boolean))]
      .filter(link => ![...link].some(p => p.leak)).map(link => [...link].map(p => p.o));
    apply({ islands, binned, joins, leaked, notes, intents, pointsAt, verdicts, retyped, moved, pictures, latexes: [...latexes.values()], svgs, involved: [...children, ...opened, ...[...shattered.values()].flat()] });
    dialog.close();
  });
  save.className = "primary";
  // Three strips that never overlap: title and actions, the board, then messages and bin.
  const header = element("header", "", "panel-header"), title = element("h2", "Fixing " + nameOf(scope));
  title.title = title.textContent;
  const help = element("details", "", "debug-help"), tips = element("ul");
  for (const tip of ["Drag a piece anywhere. Touching a group joins it; open space makes a new group.",
    "Drag a group by its blob or ⠿ name. Over another group, the middle says JOIN (become one group) and the edge says PUT INSIDE (it belongs within that group, in its place on the page: maths inside a sentence, or “w =” or “cm” with an answer space).",
    "Drag a nested group out to open space to take it back out.",
    "Double-click a blob or name to drill in. Escape goes back.",
    "Double-click a question part to open what is inside it.",
    "Double-click text to split it into words. Drop a word on another to keep them together, such as 25 and cm³.",
    "Double-click a linked label or tied word to unlink it.",
    "Right-click a piece to add a note for the extractor.",
    "A figure, table or graph shows the native type Peep gave it after its group's name. Right-click it and use Native reading to say it is right, is not that kind of object, should be another type, or is read wrongly.",
    "Icons by a group's name show what it is identified as. Right-click the name to change the whole group, or a piece to change just that piece.",
    "Drop a piece or group in a corner: bin (bottom left), the enclosing part (top left), the previous or next part (right).",
    "Scroll to zoom, drag empty space to pan, Fit (or 0) to see everything. Undo with ↶ or Ctrl+Z.",
    "Nothing is recorded until Apply."]) tips.append(element("li", tip));
  help.append(element("summary", "Help"), tips);
  const actions = element("div", "", "actions");
  const undoButton = button("↶ Undo", undo);
  undoButton.title = "Undo (Ctrl+Z)"; undoButton.disabled = true;
  const zoomBy = (f, sx = W/2, sy = H/2) => {
    const px = (sx - W/2) / z + tx, py = (sy - H/2) / z + ty;
    z = Math.max(.05, Math.min(20, z * f));
    tx = px - (sx - W/2) / z; ty = py - (sy - H/2) / z;
    free = true; clearTimeout(zoomBy.timer);
    zoomBy.timer = setTimeout(() => { for (const p of pieces.values()) p.node.paint(z); }, 200);
    wake();
  };
  const fit = () => { free = false; focus(focused); };
  const zoomOut = button("−", () => zoomBy(1/1.25)), zoomIn = button("+", () => zoomBy(1.25)), fitButton = button("Fit", fit);
  zoomOut.title = "Zoom out (−)"; zoomIn.title = "Zoom in (+)"; fitButton.title = "Fit everything (0)";
  // The part as printed, for comparing with the pieces on the board.
  const shot = element("figure", "", "debug-snapshot");
  shot.hidden = true;
  const shotButton = button("PDF snapshot", () => {
    if (!shot.firstChild) {
      const image = snapshot?.();
      const grip = element("figcaption", "As printed · " + nameOf(scope));
      grip.title = "Drag to move";
      grip.onpointerdown = e => {
        if (e.button !== 0) return;
        e.preventDefault(); e.stopPropagation(); grip.setPointerCapture(e.pointerId);
        const start = [e.clientX - shot.offsetLeft, e.clientY - shot.offsetTop];
        grip.onpointermove = m => Object.assign(shot.style, {
          left: Math.max(0, Math.min(m.clientX - start[0], board.clientWidth - 40)) + "px",
          top: Math.max(0, Math.min(m.clientY - start[1], board.clientHeight - 24)) + "px", right: "auto" });
        grip.onpointerup = grip.onpointercancel = () => { grip.onpointermove = grip.onpointerup = grip.onpointercancel = null; };
      };
      shot.append(grip, image ?? element("p", "The page is not rendered, so there is no snapshot.", "muted"));
      // The board's own pointer handling (panning, dropping) stays out of the panel.
      shot.addEventListener("pointerdown", e => e.stopPropagation());
      shot.addEventListener("wheel", e => e.stopPropagation());
    }
    shot.hidden = !shot.hidden;
    shotButton.setAttribute("aria-pressed", String(!shot.hidden));
  });
  shotButton.setAttribute("aria-pressed", "false");
  shotButton.title = "Show the part as printed in the PDF";
  shotButton.disabled = !snapshot;
  actions.append(shotButton, undoButton, zoomOut, zoomIn, fitButton, back, help, button("Cancel", () => dialog.close()), save);
  // Wheel zooms about the pointer; dragging empty board (or with the middle button) pans.
  board.addEventListener("wheel", e => {
    e.preventDefault();
    const r = board.getBoundingClientRect();
    zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0015)), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
  // Right-click empty board: a new empty group there, to drop pieces or groups into.
  board.addEventListener("contextmenu", e => {
    if (e.target !== board) return;
    e.preventDefault();
    checkpoint();
    const r = board.getBoundingClientRect(), [x, y] = toPage(e.clientX - r.left, e.clientY - r.top), w = 70 / z, h = 40 / z;
    const g = { name: "New group " + ++fresh, members: [], ox: 0, oy: 0, vx: 0, vy: 0, node: null, parent: null, rx: 0, ry: 0,
      empty: [x - w, y - h, x + w, y + h] };
    groups.push(g); outline(g);
    note.textContent = g.name + " made. Drag pieces or groups into it; it stays until you undo or fill it.";
    wake();
  });
  board.addEventListener("pointerdown", e => {
    if (!(e.button === 1 || (e.button === 0 && e.target === board))) return;
    e.preventDefault(); board.setPointerCapture(e.pointerId);
    let [lx, ly] = [e.clientX, e.clientY];
    board.style.cursor = "grabbing";
    board.onpointermove = m => { tx -= (m.clientX - lx) / z; ty -= (m.clientY - ly) / z; [lx, ly] = [m.clientX, m.clientY]; free = true; wake(); };
    board.onpointerup = board.onpointercancel = () => { board.onpointermove = board.onpointerup = board.onpointercancel = null; board.style.cursor = ""; };
  });
  dialog.addEventListener("keydown", e => {
    if (e.target.matches?.("input, textarea, select")) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
    else if (e.key === "+" || e.key === "=") zoomBy(1.25);
    else if (e.key === "-") zoomBy(1/1.25);
    else if (e.key === "0") fit();
  });
  header.append(title, actions);
  const footer = element("footer", "", "debug-explode-footer");
  note.textContent = "Drag to rearrange · double-click to drill in or break apart · right-click to add a note";
  footer.append(note);
  board.append(...zones.map(z => z.node), shot);
  board.prepend(bud);
  dialog.append(header, board, footer, menu);
  dialog.addEventListener("pointerdown", e => { if (!menu.contains(e.target)) menu.hidden = true; });
  function measure() {
    const { clientWidth, clientHeight } = board;
    if (!clientWidth || !clientHeight || (clientWidth === W && clientHeight === H)) return;
    const first = !W;
    W = clientWidth; H = clientHeight;
    focus(focused);
    if (first) { vz = z; vx = tx; vy = ty; } // Open already fitted, without a zoom.
  }
  const observer = new ResizeObserver(measure);
  dialog.onclose = () => { cancelAnimationFrame(frameId); observer.disconnect(); dialog.remove(); };
  document.body.append(dialog);
  dialog.showModal();
  measure();
  observer.observe(board);
}
