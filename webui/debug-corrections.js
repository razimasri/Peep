import { debugOverlay } from "./debug-overlay.js";
import { editBounds } from "./debug-bounds.js";
import { mathsReassignment } from "./maths-reassignment.js";
import { button, digest, element } from "./ui.js";

// Development intent records, never extraction records or publication input.
export function debugCorrections(file, revision, view, canvas) {
  const panel = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = "Extraction corrections · development only";
  const help = document.createElement("p");
  help.textContent = "Select source objects, describe the intended result, then record it. This session-only draft does not edit the bank or approve extraction. Download before closing. Group names link selected objects; owner is your intended question, part, choice or object reference. PDF.js raw evidence is not the extractor’s MuPDF evidence.";
  const controls = document.createElement("div");
  function field(title, input) {
    const label = document.createElement("label");
    input.setAttribute("aria-label", title);
    label.append(title + " ", input); controls.append(label, document.createTextNode(" "));
    return input;
  }
  function select(title, values) {
    const input = document.createElement("select");
    for (const value of values) input.add(new Option(value || "Unchanged", value));
    return field(title, input);
  }
  const scope = select("Objects", ["saved", "text", "glyph", "path", "image"]);
  const filter = field("Find", document.createElement("input"));
  filter.type = "search";
  const list = document.createElement("ul");
  list.setAttribute("aria-label", "Objects to correct");
  Object.assign(list.style, { maxHeight: "18rem", overflow: "auto" });
  const selection = document.createElement("p");
  const edit = document.createElement("div");
  const role = select("Replace roles with", ["", "text", "formula", "latex", "table", "figure", "figure_label", "mcq_answer", "choice_marker", "response_space", "boilerplate", "other"]);
  const group = field("Group (blank = unchanged)", document.createElement("input"));
  const owner = field("Owner (blank = unchanged)", document.createElement("input"));
  const exclusion = select("Inclusion", ["", "include", "exclude"]);
  const reason = field("Intended result / rationale", document.createElement("textarea"));
  reason.rows = 3;
  for (const input of [role, group, owner, exclusion, reason]) edit.append(input.parentElement);
  const status = document.createElement("p"); status.setAttribute("role", "status");
  const output = document.createElement("textarea");
  output.readOnly = true; output.rows = 14;
  output.setAttribute("aria-label", "Verbose correction diagnostics");
  output.style.width = "100%";
  const objects = new Map(), corrections = new Map(), selected = new Set(), history = [], captures = new Map();
  let page = null, current = [];
  const identity = digest(file).then(sha256 => ({ filename: file.name, byteCount: file.size, sha256 }));
  // Attach rejection handling immediately; export reports the failure too.
  identity.catch(error => { status.textContent = "Source identity unavailable: " + error.message; });
  function update() {
    output.value = JSON.stringify({
      format: "peep-extraction-intent", version: 2, developmentOnly: true,
      appliesAutomatically: false, source: sourceIdentity ?? { filename: file.name, sha256: "pending" },
      coordinateSystem: "unrotated PDF points; pageIndex is zero-based",
      savedRevision: revision ? { id: revision.revision, run: revision.run } : null,
      interpretation: "Human expectations, not approved extraction. Raw PDF.js IDs are local to this capture; locate by digest, page, geometry and original evidence. Do not generate paper-specific extraction rules.",
      corrections: [...corrections.values()], history,
      pageCaptures: [...captures.values()],
    }, null, 2);
  }
  let sourceIdentity;
  identity.then(value => { sourceIdentity = value; update(); }).catch(() => {});
  function render() {
    selection.textContent = selected.size + " objects selected across object filters on this page.";
    list.replaceChildren();
    if (!panel.open) return;
    const query = filter.value.toLowerCase();
    for (const object of current.filter(o => o.source === scope.value &&
        (o.id + " " + o.label).toLowerCase().includes(query))) {
      const item = document.createElement("li"), label = document.createElement("label");
      const check = document.createElement("input"); check.type = "checkbox";
      check.checked = selected.has(object.id);
      check.addEventListener("change", () => {
        if (check.checked) selected.add(object.id); else selected.delete(object.id);
        overlay.refresh();
        selection.textContent = selected.size + " objects selected across object filters on this page.";
        status.textContent = selected.size + " objects selected; " + corrections.size + " recorded corrections.";
      });
      label.append(check, "#" + object.number + " · " + object.id + " · " + object.label +
        (corrections.has(object.id) ? " · corrected" : ""));
      item.append(label, " ", button("Edit", e => editObject(object, [], e.currentTarget)));
      list.append(item);
    }
  }
  panel.ontoggle = scope.onchange = filter.oninput = render;
  const toolbar = element("div", "", "debug-tools");
  const hint = element("p", "", "debug-hint");
  const popup = element("div", "", "debug-popup");
  popup.popover = "auto";
  popup.setAttribute("role","dialog");
  popup.setAttribute("aria-label","Source correction");
  const undoStack = [];
  const roles = new Map([
    ["text","Text"], ["formula","Formula"], ["latex","LaTeX maths object"], ["table","Table"], ["figure","Diagram"],
    ["figure_label","Figure label"], ["mcq_answer","MCQ answer"], ["choice_marker","Choice marker"],
    ["response_space","Answer space"], ["boilerplate","Boilerplate"], ["part","Question part"],
    ["image","Image"], ["path","Vector path"], ["other","Other"],
  ]);
  function initial(o) {
    const r = o.original;
    const kind = r.choiceMarker ? "choice_marker" : r.figureOwners?.length ? "figure_label" :
      ({ label:"figure_label", artwork:"figure", equation:"formula" })[r.kind] ?? r.kind ?? (o.source === "glyph" ? "text" : o.source);
    const group = r.choice ? r.partPath + " · Choice " + r.choice :
      r.figureOwners?.length ? "Block #" + r.figureOwners[0] :
      r.blockId != null ? "Block #" + r.blockId : "";
    return { roles: r.choice && !r.choiceMarker && kind !== "mcq_answer" ? [kind,"mcq_answer"] : [kind], group };
  }
  function state(o) {
    const expected = corrections.get(o.id)?.expected;
    if (!expected) return o.initial;
    return { ...o.initial, ...expected,
      roles: expected.roles ?? (expected.classification ? [expected.classification] : o.initial.roles) };
  }
  function describe(o, message) {
    hint.textContent = message || (o ? [o.label, state(o).group, state(o).inclusion].filter(Boolean).join(" · ") :
      "Session draft: " + corrections.size + " · Hover for group, click to edit one object. Download before closing.");
  }
  const overlay = debugOverlay({ view, canvas, state, edit: editObject, recover, describe });
  const undo = button("Undo", () => {
    const previous = undoStack.pop();
    if (!previous) return;
    for (const [id, record] of previous) {
      if (record) corrections.set(id, record); else corrections.delete(id);
    }
    history.push({ action:"undo", ids:previous.map(([id]) => id) });
    changed();
  });
  undo.disabled = true;
  function changed() {
    undo.disabled = !undoStack.length;
    update(); render(); overlay.refresh(); describe(null);
    status.textContent = corrections.size + " object corrections in this draft.";
  }
  function record(ids, intent) {
    recordChanges(ids.map(id => [id,intent]));
  }
  function recordChanges(changes) {
    const ids = changes.map(([id]) => id);
    if (!ids.length) return;
    undoStack.push(ids.map(id => [id, corrections.get(id)]));
    for (const [id,intent] of changes) {
      if (!intent) { corrections.delete(id); continue; }
      const expected = { ...corrections.get(id)?.expected, ...intent };
      if (intent.recovery) {
        const { region, matches } = intent.recovery;
        expected.recovery = { region, ...matches.find(match => match.id === id) };
      } else if (intent.inclusion !== undefined) delete expected.recovery;
      // v1's scalar remains meaningful only for a single role.
      if (expected.roles) expected.classification = expected.roles.length === 1 ? expected.roles[0] : null;
      corrections.set(id, { object: objects.get(id), expected });
    }
    history.push({ action: "record", changes });
    changed();
  }
  function closePopup() { if (popup.matches(":popover-open")) popup.hidePopover(); }
  function showPopup(rect) {
    if (!popup.matches(":popover-open")) popup.showPopover();
    const { offsetWidth:w, offsetHeight:h } = popup;
    const left = rect.right + w + 16 < innerWidth ? rect.right + 8 : rect.left - w - 8;
    popup.style.left = Math.max(8, Math.min(innerWidth-w-8,left)) + "px";
    popup.style.top = Math.max(8, Math.min(innerHeight-h-8,rect.top)) + "px";
    popup.scrollTop = 0;
    popup.querySelector("select,input,button")?.focus({preventScroll:true});
  }
  function labelled(title, input) {
    const label = element("label",title);
    label.append(input); return label;
  }
  function check(title, checked) {
    const input = element("input"); input.type = "checkbox"; input.checked = checked;
    const label = element("label"); label.append(input," ",title); return label;
  }
  function editObject(o, overlaps, anchor) {
    const rect = anchor.getBoundingClientRect();
    selected.clear(); selected.add(o.id); render(); overlay.select(o);
    const draft = state(o);
    popup.replaceChildren(element("h3",o.label || o.id),element("small",o.id + " · " +
      (o.source === "saved" ? "Saved region" : "Raw PDF.js evidence") +
      " · " + ((draft.box ?? o.box)?.map(n => n.toFixed(1)).join(", ") ?? "No bounds")),
      element("p","Original: " + o.initial.roles.map(key => roles.get(key) ?? key).join(" + ") +
        (o.initial.group ? " · " + o.initial.group : "")));
    if (overlaps.length) {
      const chooser = element("select");
      const choices = [o,...overlaps];
      choices.forEach((item,i) => chooser.add(new Option(item.id + " · " + item.label,i)));
      chooser.onchange = () => {
        const next = choices[chooser.selectedIndex];
        editObject(next, choices.filter(item => item !== next), overlay.target(next));
      };
      popup.append(labelled("Objects here",chooser));
    }
    if (o.source === "saved" && o.box?.length === 4 && o.box.every(Number.isFinite)) {
      const resize = button("Resize bounds…", () => {
        closePopup();
        editBounds({ source:o, initial:draft.box ?? o.box, paper:view.querySelector("canvas"),
          evidence:current.filter(item => ["glyph","path","image"].includes(item.source) &&
            item.box?.length === 4 && item.box.every(Number.isFinite)),
          apply:intent => record([o.id],intent) });
      });
      resize.className = "primary";
      popup.append(resize);
    }
    const fields = element("fieldset");
    fields.append(element("legend","Roles · choose any"));
    for (const key of new Set([...roles.keys(),...draft.roles])) {
      const label = check(roles.get(key) ?? key,draft.roles.includes(key));
      label.firstChild.value = key; fields.append(label);
    }
    const groups = element("datalist");
    groups.id = "debug-groups-" + crypto.randomUUID();
    for (const name of new Set([...objects.values()].map(item => state(item).group).filter(Boolean)))
      groups.append(new Option(name,name));
    const membership = element("input");
    membership.setAttribute("list",groups.id); membership.value = draft.group;
    membership.placeholder = "Ungrouped";
    const parent = element("input"); parent.value = draft.owner ?? ""; parent.placeholder = o.original.partPath ?? "Unchanged";
    const notes = element("input"); notes.value = draft.rationale ?? "";
    const latex = element("input");
    latex.value = draft.latex ?? o.original.latex ?? "";
    latex.placeholder = "Optional: y = x^2 + x - 3";
    const destinations = current.filter(item => item !== o && item.source !== "glyph" &&
      item.original.kind !== "part" && state(item).inclusion !== "exclude");
    destinations.sort((a,b) => Number(state(b).roles.some(r => ["latex","formula"].includes(r))) -
      Number(state(a).roles.some(r => ["latex","formula"].includes(r))));
    const reassign = button("Reassign characters to maths…", () => {
      closePopup();
      mathsReassignment({ source:o, glyphs:current.filter(item => item.source === "glyph"),
        destinations, view, state, apply:(glyphs,destination,expression) => {
          const target = state(destination), group = target.group || "Maths " + destination.id;
          recordChanges([
            [destination.id, { roles:[...new Set([...target.roles,"formula","latex"])],group,
              ...(expression ? {latex:expression} : {}) }],
            ...glyphs.map(glyph => [glyph.id, { owner:destination.id, roles:["formula","latex"],
              group,inclusion:"include",detachedFrom:glyph.original.sourceObjects }]),
          ]);
        } });
    });
    const disposition = element("select");
    for (const [key,title] of [["","Original status"],["include","Include"],["exclude","Mark for discard"]])
      disposition.add(new Option(title,key));
    disposition.value = draft.inclusion ?? "";
    const actions = element("div","","actions");
    const save = button("Apply draft", () => {
      const values = [...fields.querySelectorAll("input:checked")].map(input => input.value);
      const intent = {};
      if (values.length !== draft.roles.length || values.some(v => !draft.roles.includes(v))) intent.roles = values;
      for (const [key,input] of Object.entries({group:membership, owner:parent, rationale:notes, inclusion:disposition}))
        if (input.value.trim() !== (draft[key] ?? "")) intent[key] = input.value.trim();
      if (latex.value.trim() !== (draft.latex ?? o.original.latex ?? "")) intent.latex = latex.value.trim();
      if (intent.latex) intent.roles = [...new Set([...(intent.roles ?? draft.roles),"formula","latex"])];
      const changes = [];
      closePopup();
      if (Object.keys(intent).length) changes.push([o.id,intent]);
      if (changes.length) recordChanges(changes);
      overlay.target(o)?.focus({preventScroll:true});
    });
    save.className = "primary";
    actions.append(save,button("Cancel",closePopup));
    if (corrections.has(o.id)) actions.append(button("Reset", () => { closePopup(); record([o.id],null); }));
    popup.append(reassign,fields, groups, labelled("Group · choose, type or clear",membership),
      labelled("LaTeX expression",latex),
      labelled("Owner / part",parent), labelled("Inclusion",disposition), labelled("Reason (optional)",notes), actions);
    showPopup(rect);
  }
  function recover(matches,region,event) {
    if (!matches.length) { describe(null,"No discarded or raw objects intersect that trace."); return; }
    const items = element("div","","debug-matches");
    const checked = new Set();
    const restore = button("Include checked", () => {
      const ids = [...checked].map(o => o.id);
      closePopup();
      record(ids,{ inclusion:"include", recovery:{ pageIndex:page, region,
        matches:matches.filter(m => checked.has(m.o)).map(({o,partial,match}) => ({id:o.id,partial,match})) } });
    });
    restore.disabled = true; restore.className = "primary";
    for (const {o,partial,match} of matches) {
      const excluded = state(o).inclusion === "exclude";
      const label = check([o.label || o.id, excluded ? "Discarded" : "Raw", partial ? "Partial overlap" : "Inside", match].join(" · "),false);
      label.firstChild.onchange = e => {
        if (e.target.checked) checked.add(o); else checked.delete(o);
        restore.disabled = !checked.size; restore.textContent = "Include checked (" + checked.size + ")";
      };
      label.onpointerenter = label.firstChild.onfocus = () => overlay.focus(o);
      label.onpointerleave = label.firstChild.onblur = () => overlay.focus(null);
      items.append(label);
    }
    const actions = element("div","","actions");
    actions.append(restore,button("Cancel",closePopup));
    popup.replaceChildren(element("h3",matches.length + " intersecting objects"),
      element("small","Raw marks may already be in saved regions. Check only those to include."),items,actions);
    overlay.preview(matches.map(m => m.o));
    popup.addEventListener("beforetoggle", function clear(e) {
      if (e.newState === "closed") { overlay.preview([]); popup.removeEventListener("beforetoggle",clear); }
    });
    showPopup(new DOMRect(event.clientX,event.clientY,0,0));
  }
  const apply = button("Record intent for selected objects", () => {
    const intent = {};
    if (role.value) intent.roles = [role.value];
    for (const [key,input] of Object.entries({group,owner,inclusion:exclusion,rationale:reason}))
      if (input.value.trim()) intent[key] = input.value.trim();
    if (!selected.size || !Object.keys(intent).length) {
      status.textContent = "Select objects and specify a change."; return;
    }
    record([...selected],intent);
  });
  const reset = button("Remove corrections for selected objects", () => record([...selected],null));
  const clear = button("Clear selection", () => {
    selected.clear(); overlay.refresh(); render();
  });
  const download = button("Download correction diagnostics", async () => {
    try {
      sourceIdentity = await identity; update();
      const url = URL.createObjectURL(new Blob([output.value], { type: "application/json" }));
      const link = document.createElement("a"); link.href = url;
      link.download = file.name.replace(/\.pdf$/i, "") + "-extraction-intent.json";
      link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { status.textContent = "Cannot export diagnostics: " + error.message; }
  });
  overlay.tools.append(undo, download);
  const legend = element("small","","debug-legend");
  for (const [title,color] of [["Text","#075ca8"],["Choices","#7135ac"],["Artwork","#bd5312"],
    ["Raw","#657384"],["Group · dashed","#995000"],["Selection · solid","#bd175e"],["× Discard","#995350"]]) {
    const entry = element("span",title);
    entry.style.color = color; legend.append(entry);
  }
  toolbar.append(overlay.tools,legend,hint,popup);
  toolbar.hidden = true;
  panel.append(summary, help, controls, selection, clear, list, edit, apply, " ", reset, status, output);
  const escape = event => {
    if (event.key !== "Escape") return;
    if (popup.matches(":popover-open")) closePopup();
    else if (!overlay.cancel()) return;
    event.preventDefault();
    event.stopPropagation();
  };
  update();
  function clearPage() {
    closePopup(); overlay.cancel(); selected.clear(); current = []; list.replaceChildren();
    toolbar.hidden = panel.hidden = true;
  }
  return { panel, toolbar, layer:overlay.layer, clearPage, escape,
    show(on) {
      closePopup(); toolbar.hidden = panel.hidden = !on; overlay.show(on);
    },
    setPage(number, saved, evidence) {
      page = number - 1; current = []; selected.clear();
      captures.set(page, { pageIndex: page, missing: evidence.missing, fonts: evidence.fonts,
        objectCounts: { saved: saved?.length ?? 0, text: evidence.textRuns?.length ?? 0,
          path: evidence.paths?.length ?? 0, image: evidence.images?.length ?? 0 } });
      function add(source, values) {
        values.forEach((value, index) => {
          const object = { id: source + ":p" + page + ":" + index, source, pageIndex: page,
            box: value.box ?? value.bbox ?? null, label: value.label ?? value.text ?? source + " " + index,
            original: value, number: index + 1 };
          object.initial = initial(object);
          objects.set(object.id, object); current.push(object);
        });
      }
      add("saved", saved ?? []);
      add("text", (evidence.textRuns ?? []).map(run => {
        const boxes = (run.glyphs ?? []).map(g => g.bbox).filter(box => box?.length === 4 && box.every(Number.isFinite));
        const label = (run.source ?? []).map(g => typeof g === "number" ? "" : g.text).join("");
        return { ...run, label, box: boxes.length ? [Math.min(...boxes.map(b=>b[0])), Math.min(...boxes.map(b=>b[1])),
          Math.max(...boxes.map(b=>b[2])), Math.max(...boxes.map(b=>b[3]))] : null };
      }));
      const glyphs = [];
      for (const [runIndex,run] of (evidence.textRuns ?? []).entries()) {
        for (const [glyphIndex,glyph] of run.glyphs.entries()) {
          const box = glyph.bbox;
          const sourceObjects = ["text:p" + page + ":" + runIndex];
          if (box) {
            const x = (box[0]+box[2])/2, y = (box[1]+box[3])/2;
            for (const object of current.filter(item => item.source === "saved" && item.original.kind !== "part"))
              if (object.box && x >= object.box[0] && x <= object.box[2] && y >= object.box[1] && y <= object.box[3])
                sourceObjects.push(object.id);
          }
          glyphs.push({ glyphs:[glyph], label:glyph.text ?? "Unknown character", box,
            runIndex, glyphIndex, sourceObjects });
        }
      }
      add("glyph",glyphs);
      add("path", evidence.paths ?? []);
      add("image", (evidence.images ?? []).map(image => {
        const [a,b,c,d,e,f] = image.matrix;
        const points = [[0,0],[image.width,0],[0,-image.height],[image.width,-image.height]]
          .map(([x,y]) => [a*x+c*y+e,b*x+d*y+f]);
        return { ...image, box: [Math.min(...points.map(p=>p[0])), Math.min(...points.map(p=>p[1])),
          Math.max(...points.map(p=>p[0])), Math.max(...points.map(p=>p[1]))] };
      }));
      if (!saved?.length && scope.value === "saved") scope.value = "text";
      const limitations = overlay.setPage(current,evidence,selected);
      render(); update();
      return limitations;
    }
  };
}
