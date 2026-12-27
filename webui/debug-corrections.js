import { debugOverlay } from "./debug-overlay.js";
import { editBounds } from "./debug-bounds.js";
import { mathsReassignment } from "./maths-reassignment.js";
import { explodeView } from "./debug-explode.js";
import { svgLiteEditor, svgParts } from "./debug-svg.js";
import { mathElement, mathRendered } from "./math.js";
import { svgPreview } from "./debug-svg.js";
import { button, digest, element } from "./ui.js";
import { tick } from "./busy.js";
import { registrationMarks } from "./whiskers/geometry.js";
import { nativeVerdictLine } from "./native/type-tag.js";

// Development intent records, never extraction records or publication input.
// Corrections outlive one question's debugger window: every question of the same
// document and extraction run shares one in-session store, so a report can cover
// several parts and questions. A new run (re-extraction) starts afresh, so stale
// block ids are never applied to new content. Nothing is written to the library.
const stores = new Map();
// Each document kind has its own reassignment set: plain names for people, keys
// for reports. Mark schemes share the tool; only what a piece can be differs.
// Structural keys (part, image, path) are object kinds, not choices in the editor.
const roleSets = {
  question_paper: {
    roles: [
      ["text","Words"], ["notation","Math & Science (notation)"], ["caption","Caption (Fig. / Table n)"],
      ["table","Table"], ["figure","Picture"], ["graph_sketch","Graph: sketch (small axes, no grid)"], ["graph_full","Graph: full (plotted on a grid)"], ["flow_diagram","Flow diagram (boxes and arrows)"], ["choice_marker","Choice letter (A, B…)"],
      ["response_space","Answer space"], ["boilerplate","Page furniture (headers, “Turn over”)"], ["part","Question part"],
      ["image","Image"], ["path","Drawn line"], ["other","Something else"],
    ],
    legend: "# Roles: text, notation (maths and science notation: formulas, units, symbols; inline or on its own line, judge from layout), caption (→ its figure/table/graph), table, figure, graph_sketch (small sketched axes), graph_full (full graph on a grid: axes, scales, labels, plotted data), flow_diagram (boxes joined by arrows), choice_marker, response_space, boilerplate, other.",
  },
  mark_scheme: {
    roles: [
      ["question_label","Question label (1(a)…)"], ["answer","Answer (creditworthy response)"],
      ["mark_code","Mark allocation (M1, A1, B1, 2…)"], ["guidance","Guidance / notes"],
      ["mark_total","Question total"], ["alternative","Alternative method heading"],
      ["level_band","Level descriptor band"], ["general_guidance","General marking guidance"],
      ["notation","Math & Science (notation)"], ["table","Table"], ["figure","Picture"], ["text","Words"],
      ["boilerplate","Page furniture (headers, “Turn over”)"], ["part","Marking group"],
      ["image","Image"], ["path","Drawn line"], ["other","Something else"],
    ],
    legend: "# Mark-scheme roles: question_label, answer, mark_code (one allocation line: M1, A1, B1, DM1, 1, 2…), guidance, mark_total (printed group total), alternative (alternative-method heading), level_band (level descriptor and mark range), general_guidance, notation, table, figure, text, boilerplate, other. owner = the marking group (printed label) a piece belongs to; group = one marking point.",
  },
};
function sessionStore(file, revision) {
  const documentKey = file.name + "|" + file.size + "|" + file.lastModified;
  const key = documentKey + "|" + (revision?.run?.id ?? "unsaved");
  for (const [other, store] of stores) if (store.documentKey === documentKey && other !== key) stores.delete(other);
  if (!stores.has(key)) stores.set(key, { documentKey, objects: new Map(), corrections: new Map(), history: [], captures: new Map(),
    merges: new Map(), structures: new Map(), rejected: new Map(), undoStack: [], session: crypto.randomUUID(),
    notes: new Map(), filed: new Set() });
  return stores.get(key);
}
// The rendered PDF page cropped to a region in points (with a little margin),
// as a new canvas; null when the page is not rendered.
function pdfSnapshot(paper, [l, t, r, b], margin = 6) {
  const scale = Number(paper?.dataset.pixelsPerPoint);
  if (!paper?.width || !scale) return null;
  const x = Math.max(0, Math.floor((l - margin) * scale)), y = Math.max(0, Math.floor((t - margin) * scale));
  const w = Math.min(paper.width, Math.ceil((r + margin) * scale)) - x, h = Math.min(paper.height, Math.ceil((b + margin) * scale)) - y;
  if (w <= 0 || h <= 0) return null;
  const copy = document.createElement("canvas");
  copy.width = w; copy.height = h;
  copy.getContext("2d").drawImage(paper, x, y, w, h, 0, 0, w, h);
  return copy;
}

export function debugCorrections(file, revision, view, canvas, readAsset, saveCorrections, onChange, onDeveloper, { roleSet = "question_paper", agentQueue = null, questionControls = null } = {}) {
  const store = sessionStore(file, revision);
  const roleSetting = roleSets[roleSet] ?? roleSets.question_paper;
  const editable = roleSetting.roles.map(([key]) => key).filter(key => !["part","image","path"].includes(key));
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
  const role = select("Replace roles with", ["", ...editable]);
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
  const { objects, corrections, history, captures, merges, structures, undoStack } = store, selected = new Set();
  // Table and vector candidates marked "not this" by clicking their layer.
  const rejected = store.rejected;
  const union = boxes => [Math.min(...boxes.map(b=>b[0])), Math.min(...boxes.map(b=>b[1])),
    Math.max(...boxes.map(b=>b[2])), Math.max(...boxes.map(b=>b[3]))];
  let page = null, current = [];
  const identity = digest(file).then(sha256 => ({ filename: file.name, byteCount: file.size, sha256 }));
  // Attach rejection handling immediately; export reports the failure too.
  identity.catch(error => { status.textContent = "Source identity unavailable: " + error.message; });
  // Clipboard form: a patch of the question's outline, one line per object.
  // "-" is what the extractor saved, "+" what the human expects, "=" a structural
  // operation. Objects are references to look up, never copies of evidence.
  // Saved corrections of the older ⚛ flag (chemistry: true) read as format mhchem.
  const formatOf = s => s?.format ?? (s?.chemistry ? "mhchem" : null);
  function brief() {
    const n = v => Math.round(v);
    const quote = text => { text = String(text ?? "").replace(/\s+/g, " ").trim();
      return '"' + (text.length > 70 ? text.slice(0, 70) + "…" : text) + '"'; };
    const ref = id => {
      const o = objects.get(id);
      if (!o) return id;
      if (o.source === "saved") return o.original.blockId != null ? "#" + o.original.blockId : o.original.kind + ":" + (o.original.partPath ?? o.id);
      return o.source + "@" + o.box.map(n).join(",");
    };
    const part = id => { const o = objects.get(id); return o?.original.partPath ??
      objects.get(o?.original.sourceBlock)?.original.partPath ?? objects.get(corrections.get(id)?.expected.owner)?.original.partPath ?? ""; };
    const words = o => typeof o.original.text === "string" ? o.original.text : o.label;
    const describe = (o, s) => [(s.roles ?? []).join("+") || o.source, ref(o.id), quote(words(o)),
      s.group ? "group " + quote(s.group) : "", s.owner ? "→ " + ref(s.owner) : "",
      s.inclusion === "exclude" ? "EXCLUDE" : s.inclusion === "include" ? "include" : "",
      formatOf(s) === "mhchem" ? "⚛" : formatOf(s) === "quantity" ? "\\pu" : "", s.latex ? "latex $" + s.latex + "$" : ""].filter(Boolean).join("  ");
    const sections = new Map();
    const add = (pageIndex, id, lines) => {
      const key = (pageIndex + 1) + "\u0000" + part(id);
      if (!sections.has(key)) sections.set(key, []);
      sections.get(key).push(...lines);
    };
    // A group change already said by a combine or nest line is not repeated per object.
    const grouped = new Set([...structures.values()].filter(op => ["combine","nest"].includes(op.type)).flatMap(op => op.sourceObjectIds));
    for (const [id, { expected }] of corrections) {
      const o = objects.get(id);
      if (!o) continue;
      const before = o.initial, after = state(o), lines = [];
      const changed = ["roles","group","owner","inclusion","latex","chemistry","format","printed","intent","pointsAt","box"].filter(k => JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null));
      if (changed.length && !(grouped.has(id) && changed.every(k => k === "group"))) {
        lines.push("- " + describe(o, before), "+ " + describe(o, after) +
          (expected.box ? "  box " + expected.box.map(n).join(",") : ""));
      }
      for (const leak of expected.textLeaks ?? [])
        lines.push("! " + ref(id) + " leaks text " + quote(leak.text) + " @" + leak.box.map(n).join(",") + " belongs to " + ref(leak.belongsTo));
      // A hand-written SVG: short ones inline, long ones left to the corrections record.
      if (expected.svg) lines.push("  " + ref(id) + " svg rewritten by hand: " + (expected.svg.length <= 3000
        ? expected.svg.replace(/\s+/g, " ") : expected.svg.length + " characters (full text in the saved corrections)"));
      // Notation format and intent hints: additive v6 lines.
      const format = formatOf(expected), value = (expected.latex ?? "").replace(/\s+/g, " ").trim();
      if (value && format === "quantity") lines.push("= quantity " + ref(id) + " " + (/\\pu\{/.test(value) ? value : "\\pu{" + value + "}"));
      else if (value && format === "mhchem") lines.push("= format " + ref(id) + " mhchem " + quote(value));
      if (expected.printed && format) lines.push("  " + ref(id) + " note: as printed");
      const hint = expected.intent;
      if (hint?.intent) lines.push("= intent " + ref(id) + " " + hint.intent + (hint.basis && hint.basis !== "producer_judgement" ? " basis=" + hint.basis : "") +
        (hint.note ? "  note: " + quote(hint.note) : ""));
      // The person's verdict on the native type assigned to a figure, table or graph: an additive v7 line.
      const native = expected.native;
      if (native?.verdict) lines.push("= native " + ref(id) + " " + nativeVerdictLine(native));
      const points = expected.pointsAt;
      if (points?.anchor) lines.push("= points-at " + ref(id) + " → " + ref(points.target) + "@(" + points.anchor.map(v => Number(v).toFixed(1)).join(",") + ")" + (points.element ? " element=" + points.element : ""));
      if (expected.rationale) lines.push((lines.length ? "  " : "  " + ref(id) + " ") + "note: " + expected.rationale.replace(/\s+/g, " "));
      if (lines.length) add(o.pageIndex, id, lines);
    }
    const kinds = { nest: "nest", combine: "combine", "tie-text": "tie", "join-label": "one-label", "merge-as-latex": "notation" };
    // Nest names both sides in full, so "inside" says what it sits in (a sentence, an answer space).
    const named = ids => ids.map(id => { const o = objects.get(id);
      return o ? [(state(o).roles ?? []).join("+") || o.source, ref(id), quote(words(o))].join(" ") : id; }).join(" + ");
    // Combined pieces read in page order: top to bottom, then left to right along a line.
    const reading = ids => ids.map(id => objects.get(id)).filter(o => o && (state(o).box ?? o.box)).sort((a, b) => {
      const [p, q] = [state(a).box ?? a.box, state(b).box ?? b.box], h = Math.min(p[3]-p[1], q[3]-q[1]) / 2;
      return Math.abs((p[1]+p[3]) - (q[1]+q[3])) / 2 > h ? p[1] - q[1] : p[0] - q[0];
    }).map(words).join(" ");
    for (const op of [...merges.values(), ...structures.values()]) {
      const line = op.result.summary ? op.sourceObjectIds.map(ref).join(" + ") + " " + op.result.summary : op.type === "nest" ? named(op.sourceObjectIds) + " inside " + named(op.result.within) :
        op.sourceObjectIds.map(ref).join(" + ") + (op.result.latex ? " → " + (op.result.format === "quantity" ? "\\pu " : op.result.format === "mhchem" || op.result.chemistry ? "⚛ " : "") + "$" + op.result.latex + "$" :
          op.result.text ? " → " + quote(op.result.text) : op.type === "combine" ? " → " + quote(reading(op.sourceObjectIds)) : "");
      add(op.result.pageIndex, op.sourceObjectIds[0], ["= " + (kinds[op.type] ?? op.type) + " " + line]);
    }
    for (const c of rejected.values())
      add(c.pageIndex, "", ["- " + c.kind + " candidate @" + c.box.map(n).join(",") + "  (" + c.verdict + ")"]);
    const id = sourceIdentity ?? { filename: file.name, sha256: "pending" };
    const head = [
      "# peep-extraction-intent v7 · human expectations, not approved extraction; never applies automatically",
      "# - saved by the extractor   + expected   = structural operation   ! artwork fault   note: the human's reason",
      "# #N = library content_block id; source@x0,y0,x1,y1 = PDF.js object box in unrotated PDF points (seqno is PDF.js order, not MuPDF's).",
      roleSetting.legend,
      "# tie = words that must stay together in order. nest A inside B = A belongs within B: maths inside a sentence, or a prompt or unit",
      "# that goes with an answer space (\"w =\", \"cm\"); variables there are the question's own. Look up originals in the PDF or library. Do not write paper-specific rules.",
      "# ⚛ = chemistry: Peep writes it in mhchem, \\ce{H2SO4}, \\ce{SO4^2-}, \\ce{2H2 + O2 -> 2H2O}, \\ce{^{16}_{8}O}. Human LaTeX is a hint: under ⚛,",
      "# \\pu = a quantity, \\pu{25.0 cm^3}. v6 lines: = format #id mhchem \"\\ce{…}\"   = quantity #id \\pu{…}   = intent #id <intent> [basis=question_wording]  note: …",
      "# = points-at #label → #figure@(x,y) [element=name] = the label points at that spot on the figure, in the same PDF points; ownership is recorded separately.",
      "# v7 line: = native #figure <verdict> assigned=<format[/kind]> [should-be=<type>] [faults=a,b] = the person's verdict on the native type Peep assigned to a",
      "# figure, table or graph (assigned: chart/sketch, chart = scaled, flow_graph, table, labelled_figure, picture = none). right = the reading is correct: keep it,",
      "# a later extraction must not lose it. not_native = it is not that kind of object: keep the picture. wrong_type = it should be should-be (sketch_graph,",
      "# scaled_graph, bar_chart, histogram, pyramid, number_line, flow_diagram, table, labelled_figure, picture). wrong_reading = the type is right but the listed parts are",
      "# misread (axis, scale_values, line_or_points, missing_line, labels, arrows, cells). Any note on the object follows as usual.",
      "# \"note: as printed\" = the person confirmed an entry that failed validation is how the paper prints it: keep it, never correct it.",
      "# An intent (deliberate_error, distractor, faulty_working, misprint_suspected, misreading_suspected) is a hint about the paper, not an extraction fault.",
      "# plain maths such as H_2O is shorthand for \\ce{H2O}, so convert it, never copy it. Assume a lazy or incomplete hint, not an",
      "# unusual convention; only the human's note can say otherwise.",
      "source: " + id.filename + "  sha256 " + id.sha256,
      ...(revision ? ["run: " + revision.run?.id + " · " + (revision.run?.importer_name ?? "") + " (covers every question corrected in this session)"] : []),
    ];
    const body = [...sections].sort(([x], [y]) => x.localeCompare(y, undefined, { numeric: true }))
      .flatMap(([key, lines]) => { const [pageNo, path] = key.split("\u0000");
        return ["", "@@ page " + pageNo + (path ? " · " + path : ""), ...lines]; });
    return [...head, ...(body.length ? body : ["", "(no corrections)"])].join("\n") + "\n";
  }
  function payload(includeHistory = false) {
    const edits = [...corrections.values()];
    const operations = [...merges.values(), ...structures.values()];
    const pages = new Set([...edits.map(edit => edit.object.pageIndex), ...operations.map(op => op.result.pageIndex),
      ...[...rejected.values()].map(candidate => candidate.pageIndex)]);
    const result = {
      format: "peep-extraction-intent", version: 5, developmentOnly: true,
      appliesAutomatically: false, source: sourceIdentity ?? { filename: file.name, sha256: "pending" },
      coordinateSystem: "unrotated PDF points; pageIndex is zero-based",
      savedRevision: revision ? { id: revision.revision, run: revision.run } : null,
      interpretation: "Human expectations, not approved extraction. Raw PDF.js IDs are local to this capture; locate by digest, page, geometry and original evidence. Do not generate paper-specific extraction rules.",
      corrections: edits, operations, rejectedCandidates: [...rejected.values()],
      originalEvidence: [...objects.values()].filter(object => pages.has(object.pageIndex)),
      pageCaptures: [...captures.values()].filter(capture => pages.has(capture.pageIndex)),
      ...(includeHistory ? { history } : {}),
    };
    return JSON.stringify(result, null, 2);
  }
  function update() { output.value = payload(); }
  let sourceIdentity;
  identity.then(value => { sourceIdentity = value; update(); }).catch(error => console.warn("Could not identify the correction source.", error));
  function render() {
    merge.disabled = !mergeSources();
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
        merge.disabled = !mergeSources();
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
  // Plain names for people; the report keeps the keys.
  const roles = new Map(roleSetting.roles);
  // One name per idea. Older drafts and pastes used formula/latex/math for maths;
  // diagram labels and answer-choice text are text that belongs to something,
  // recorded by owner or group rather than by a role of their own.
  const legacy = { formula:"notation", latex:"notation", math:"notation", maths:"notation", equation:"notation", figure_label:"text", label:"text", mcq_answer:"text" };
  const canon = list => [...new Set(list.map(r => legacy[r] ?? r))];
  function initial(o) {
    const r = o.original;
    const kind = r.choiceMarker ? "choice_marker" : r.figureOwners?.length ? "text" : r.graphRole ??
      ({ label:"text", artwork:"figure", equation:"notation" })[r.kind] ?? r.kind ?? (o.source === "glyph" ? "text" : o.source);
    // An answer choice is one group: its marker, picture and labels. Outside
    // a choice a picture and its labels form one group (labels without a
    // choice of their own take their picture's group once all are loaded).
    const group = r.choice ? r.partPath + " · Choice " + r.choice :
      r.figureOwners?.length ? "Block #" + r.figureOwners[0] :
      r.blockId != null ? "Block #" + r.blockId : "";
    return { roles: [kind], group };
  }
  function state(o) {
    const expected = corrections.get(o.id)?.expected;
    if (!expected) return o.initial;
    return { ...o.initial, ...expected,
      roles: canon(expected.roles ?? (expected.classification ? [expected.classification] : o.initial.roles)) };
  }
  // What a person would call an object: its type, a few of its words and its part.
  function quoted(o) {
    const text = String(o.original.text ?? (o.source === "saved" ? "" : o.label) ?? "").replace(/\s+/g, " ").trim();
    return text ? "“" + (text.length > 40 ? text.slice(0, 40) + "…" : text) + "”" : "";
  }
  function plain(o) {
    const s = state(o), r = o.original;
    const kind = r.kind === "part" ? roles.get("part") + " " + (r.partPath ?? "") :
      r.figureOwners?.length && s.roles.join() === "text" ? "Label on a picture" :
      r.choice && s.roles.join() === "text" ? "Answer choice " + r.choice :
      s.roles.map(key => (roles.get(key) ?? key).replace(/ \(.*\)$/, "")).join(" + ");
    return [kind, quoted(o), r.kind !== "part" && r.partPath ? "part " + r.partPath : "",
      s.inclusion === "exclude" ? "doesn't belong" : ""].filter(Boolean).join(" · ");
  }
  // A group's name from what it holds: "Picture + 2 more", "Choice B", "Words: “The diagram…”".
  function groupName(members, typeOf) {
    if (!members.length) return "Empty";
    const choice = members[0].original.choice;
    if (choice && members.every(o => o.original.choice === choice)) return "Choice " + choice;
    const types = members.map(typeOf), short = key => (roles.get(key) ?? key).replace(/ \(.*\)$/, "");
    const main = ["figure", "table"].find(t => types.includes(t)) ?? types[0];
    if (main === "figure" || main === "table") {
      const others = types.filter(t => t !== main).length;
      return short(main) + (others ? " + " + others + " more" : "");
    }
    const text = members.map(o => String(o.original.text ?? (o.source === "saved" ? "" : o.label) ?? ""))
      .join(" ").replace(/\s+/g, " ").trim();
    return short(main) + (text ? ": “" + (text.length > 28 ? text.slice(0, 28) + "…" : text) + "”" : "");
  }
  function describe(o, message) {
    if (!developer()) {
      hint.textContent = message || (o ? plain(o) : "Point at something to see what Peep found. Click a part to zoom in, then choose Fix this part.");
      return;
    }
    hint.textContent = message || (o ? [o.label, state(o).group, state(o).inclusion].filter(Boolean).join(" · ") :
      "Session draft: " + (corrections.size + merges.size) + " · Hover for group, click to edit one object. Copy before closing.");
  }
  // One switch keeps the older, technical tools out of the everyday flow.
  const developerKey = "peep-debugger-developer-tools";
  let remembered = false;
  try { remembered = localStorage.getItem(developerKey) === "1"; } catch {}
  const developerSwitch = check("Developer tools", remembered);
  developerSwitch.className = "dev-switch";
  developerSwitch.title = "Show evidence layers, raw objects, downloads and the detailed editor";
  const developer = () => developerSwitch.firstChild.checked;
  developerSwitch.firstChild.onchange = () => {
    try { localStorage.setItem(developerKey, developer() ? "1" : "0"); } catch {}
    closePopup();
    if (!developer()) { multi.firstChild.checked = false; selected.clear(); }
    overlay.refresh(); describe(null);
    onDeveloper?.(developer());
  };
  // Words are debugger-only pieces of a text object, cut where the PDF has a space.
  const wordGlyphs = new WeakMap();
  const textual = o => o.source === "text" || (o.source === "saved" &&
    !["figure","artwork","part","table","response_space"].includes(o.original.kind));
  function words(block) {
    const box = state(block).box ?? block.box;
    if (!box) return [];
    const [l,t,r,b] = box, runs = new Map(), found = [];
    for (const g of current) if (g.source === "glyph" && g.box) {
      const { runIndex } = g.original;
      if (!runs.has(runIndex)) runs.set(runIndex, []);
      runs.get(runIndex).push(g);
    }
    let word = null, last = null, gap = true;
    for (const run of current.filter(o => o.source === "text")) {
      const { source = [], textMatrix, size } = run.original, glyphs = runs.get(run.number - 1) ?? [];
      const height = (textMatrix ? Math.hypot(textMatrix[2], textMatrix[3]) : 1) * size || 10;
      // Spaces are never painted, so read them from the source characters.
      const breaks = new Set(); let index = 0, open = false;
      for (const item of source) {
        if (typeof item === "number") { if (item < -200) open = true; }
        else if (!item.text?.trim()) open = true;
        else { if (open) breaks.add(index); open = false; index++; }
      }
      const mapped = index === glyphs.length;
      glyphs.forEach((g, i) => {
        const [x0,y0,x1,y1] = g.box, at = g.original.glyphs[0].origin;
        const x = (x0+x1)/2, y = (y0+y1)/2;
        if (x < l || x > r || y < t || y > b) { gap = true; return; }
        if (mapped ? breaks.has(i) : last && x0 - last.box[2] > .28 * height) gap = true;
        if (!i && last) { // A new run may start a new line or column without a space.
          const before = last.original.glyphs[0].origin;
          if (Math.abs(at[1] - before[1]) > .8 * height || x0 < last.box[0] || x0 - last.box[2] > .5 * height) gap = true;
        }
        if (gap || !word) found.push(word = []);
        word.push(g); last = g; gap = false;
      });
      if (open) gap = true;
    }
    // A lone word comes apart into characters.
    return (found.length === 1 ? found[0].map(g => [g]) : found).map(glyphs => {
      const label = glyphs.map(g => g.label).join("");
      const o = { id: "word:p" + page + ":" + glyphs[0].number + "-" + glyphs.at(-1).number, source: "word", pageIndex: page,
        box: union(glyphs.map(g => g.box)), label, number: glyphs[0].number,
        original: { kind: "word", text: label, sourceBlock: block.id },
        initial: { roles: ["text"], group: state(block).group || block.label || block.id } };
      objects.set(o.id, o); wordGlyphs.set(o, glyphs);
      return o;
    });
  }
  const inkOf = (o, target, color) => {
    for (const part of wordGlyphs.get(o) ?? [o]) overlay.inkOf(part, target, color ?? (part === o ? undefined : "#075ca8"));
  };
  const multi = check("Select multiple objects", false);
  const overlay = debugOverlay({
    view, canvas, state, recover, describe,
    isMerged: id => [...merges.values()].some(op => op.sourceObjectIds.includes(id)),
    structure: () => [...structures.values()].filter(op => op.result.pageIndex === page).map(op =>
      ({ id: op.result.id, label: op.type === "tie-text" ? "Keep together" : op.type === "join-label" ? "One label" : "Combined",
        boxes: op.sourceObjectIds.map(id => state(objects.get(id)).box ?? objects.get(id).box) })),
    combine(a, b) {
      // A "Fig. 1.2" / "Table 2.5" caption dropped on its figure or table (or
      // the other way round) becomes that object's caption; it stays text.
      const captionLike = o => state(o).roles.includes("caption") ||
        /^(Fig(?:ure)?|Table)\.?\s*\d+(?:\.\d+)*$/i.test((o.original.text ?? o.label ?? "").trim());
      const artwork = o => state(o).roles.some(r => ["figure","table"].includes(r));
      const [caption, target] = captionLike(a) && artwork(b) ? [a,b] : captionLike(b) && artwork(a) ? [b,a] : [];
      if (caption) {
        record([caption.id], { roles: ["caption"], owner: target.id });
        hint.textContent = "Caption linked to " + (target.label || target.id) + ".";
        return;
      }
      const existing = [...structures.values()].find(op => op.type === "combine" &&
        op.result.pageIndex === page && [a,b].some(o => op.sourceObjectIds.includes(o.id)));
      const ids = [...new Set([...(existing?.sourceObjectIds ?? []), b.id, a.id])];
      structural({ type: "combine", sourceObjectIds: ids,
        result: { id: existing?.result.id ?? "combine:" + crypto.randomUUID(), pageIndex: page,
          box: union(ids.map(id => state(objects.get(id)).box ?? objects.get(id).box)) } }, existing);
    },
    explode(scope, children, region, picked) {
      // A text block comes apart into its words.
      if (textual(scope)) children = words(scope);
      // Initial islands: current groups, joined by any drafted combine.
      const toIslands = members => {
        const islands = [];
        for (const o of members) {
          const op = [...structures.values()].find(op => op.type === "combine" && op.sourceObjectIds.includes(o.id));
          const key = op?.result.id ?? (state(o).group || o.id);
          let island = islands.find(i => i.key === key);
          if (!island) islands.push(island = { key, name: op ? "Combined" : state(o).group || o.label || o.id, members: [] });
          island.members.push(o);
        }
        // A recorded nest puts its island back inside the group holding its outer objects.
        for (const island of islands) {
          const op = [...structures.values()].find(op => op.type === "nest" && island.members.some(o => op.sourceObjectIds.includes(o.id)));
          if (op) island.within = op.result.within;
        }
        return islands;
      };
      const islands = toIslands(children);
      // What lies one level inside a part, as groups of their own.
      const open = o => o.original.kind === "part" ? toIslands(overlay.childrenOf(o)) : null;
      // Raw shapes and text runs inside a figure, for breaking it apart.
      const contents = o => {
        if (textual(o)) return words(o);
        const [l,t,r,b] = region(o);
        const centred = ([x,y,u,v], [l,t,r,b]) => (x+u)/2 >= l && (x+u)/2 <= r && (y+v)/2 >= t && (y+v)/2 <= b;
        const labels = children.filter(c => c !== o && c.source === "saved" && c.original.kind !== "figure").map(region);
        return current.filter(x => {
          if (!["path","text","image"].includes(x.source) || x.box?.length !== 4 || !x.box.every(Number.isFinite)) return false;
          // Text already shown as its own label would otherwise appear twice.
          if (x.source === "text") return centred(x.box, [l,t,r,b]) && !labels.some(box => centred(x.box, box));
          const [x0,y0,x1,y1] = x.box;
          // Keep shapes overhanging the edge, but not page-sized backgrounds.
          return centred(x.box, [l,t,r,b]) || (x0 <= r && x1 >= l && y0 <= b && y1 >= t &&
            x1-x0 <= r-l+2 && y1-y0 <= b-t+2);
        }).flatMap(x => o.original.kind === "table" && x.source === "text" ? words(x) : [x]);
      };
      // Letters of labels the figure does not own that still fall inside its box.
      const leaks = figure => {
        const [l,t,r,b] = region(figure);
        const others = children.filter(c => c.source === "saved" && !["figure","part"].includes(c.original.kind) &&
          !c.original.figureOwners?.includes(figure.original.blockId));
        return current.filter(x => x.source === "glyph" && x.label.trim() && x.box?.length === 4).flatMap(glyph => {
          const [x0,y0,x1,y1] = glyph.box;
          if (Math.min(x1,r) - Math.max(x0,l) < .3 || Math.min(y1,b) - Math.max(y0,t) < .3) return [];
          const label = others.find(c => { const [a,c0,d,e] = region(c);
            return (x0+x1)/2 >= a && (x0+x1)/2 <= d && (y0+y1)/2 >= c0 && (y0+y1)/2 <= e; });
          return label ? [{ glyph, label }] : [];
        });
      };
      // Blocks the extractor stored in other parts on this page, shown dimmed so a
      // misplaced one (an "R₂" filed under (d) while editing (e)) can be pulled in.
      const where = places(scope);
      const inPart = new Set();
      const collect = p => { if (!p || inPart.has(p)) return; inPart.add(p); overlay.childrenOf(p).forEach(collect); };
      collect(where.self);
      const ownIds = new Set([...inPart].filter(p => p.original?.kind === "part").map(p => p.original.partId));
      const neighbours = [];
      // Only blocks near this part: a misplaced one sits beside it, and a whole
      // passage belonging to the question above would swamp the board.
      const [nl, nt, nr, nb] = region(scope), reach = 120;
      const near = o => { const [l, t, r, b] = region(o); return b >= nt - reach && t <= nb + reach && r >= nl - reach && l <= nr + reach; };
      if (where.self) for (const o of current) {
        if (!o.box || !near(o)) continue;
        if (o.source !== "saved" || o.original.kind === "part" || o.original.component || o.original.partId == null ||
          ownIds.has(o.original.partId) || children.includes(o) || isMergedId(o.id) || state(o).inclusion === "exclude") continue;
        const name = "From " + (o.original.partPath ?? "another part");
        let island = neighbours.find(i => i.name === name);
        if (!island) neighbours.push(island = { name, members: [], foreign: true });
        island.members.push(o);
      }
      try { explodeView({ scope, children, islands: [...islands, ...neighbours], region, inkOf, contents, leaks, open,
        ties: () => [...structures.values()].filter(op => op.type === "tie-text").map(op => op.sourceObjectIds),
        rationale: o => state(o).rationale,
        roleOf: o => state(o).roles[0] ?? o.source,
        roleNames: new Map([...roles].filter(([key]) => !["part","image","path"].includes(key))),
        places: where, nameOf: plain, groupName, pictureParts, mathElement, svgPreview,
        svgOf: o => pictureParts(o, true) ? (state(o).svg ? Promise.resolve(state(o).svg) : readAsset(o.original.asset.path).then(file => {
          if (!file) throw new Error("the picture file is missing from the library");
          return typeof file.text === "function" ? file.text() : new TextDecoder().decode(file);
        })) : null,
        formatOf: o => formatOf(state(o)), intentOf: o => state(o).intent ?? null,
        nativeOf: o => o.original?.nativeTags ? { tags: o.original.nativeTags, assigned: o.original.nativeAssigned } : null,
        verdictOf: o => state(o).native ?? null,
        latexOf: o => state(o).latex ?? o.original?.latex ?? o.original?.formulas?.[0]?.latex ?? "",
        snapshot: () => pdfSnapshot(view.querySelector("canvas"), region(scope)),
        apply: final => applyIslands(final, region) }); }
      catch (error) { console.error(error); hint.textContent = "Could not open the islands view: " + error.message; }
    },
    tooltip: o => plain(o),
    edit(o, overlaps, anchor) {
      // Everyday clicks open the piece's part to fix; the detailed editor is a developer tool.
      if (!developer()) return overlay.fix(o);
      if (!multi.firstChild.checked) return editObject(o, overlaps, anchor);
      if (selected.has(o.id)) selected.delete(o.id); else selected.add(o.id);
      overlay.select(o);
      render();
    },
  });
  const undo = button("Undo", () => {
    const previous = undoStack.pop();
    if (!previous) return;
    previous();
    history.push({ action:"undo" });
    changed();
  });
  undo.disabled = true;
  function changed() {
    undo.disabled = !undoStack.length;
    update(); render(); renderMerges(); overlay.refresh(); describe(null);
    status.textContent = corrections.size + " object corrections in this draft.";
    onChange?.();
  }
  // Combine and split drafts; undo restores the previous operation, if any.
  function structural(operation, previous) {
    const id = operation.result.id;
    undoStack.push(() => previous ? structures.set(id, previous) : structures.delete(id));
    structures.set(id, operation);
    history.push({ action: operation.type, operation });
    changed();
  }
  // One undoable step: group corrections for moved cards, and a combine for each
  // island that now spans more than one original group.
  // The part enclosing a scope, the part above it, and its neighbours in reading order.
  function places(scope) {
    let part = scope;
    while (part && part.original?.kind !== "part") part = overlay.parentOf(part);
    if (!part) return {};
    const parent = overlay.parentOf(part);
    const siblings = current.filter(o => o.source === "saved" && o.original.kind === "part" && !isMergedId(o.id) &&
      overlay.parentOf(o) === parent && o.pageIndex === part.pageIndex)
      .sort((a,b) => (state(a).box ?? a.box)[1] - (state(b).box ?? b.box)[1] || (state(a).box ?? a.box)[0] - (state(b).box ?? b.box)[0]);
    const i = siblings.indexOf(part);
    return { self: part, parent: parent ?? null, previous: siblings[i-1] ?? null, next: i >= 0 ? siblings[i+1] ?? null : null };
  }
  const isMergedId = id => [...merges.values()].some(op => op.sourceObjectIds.includes(id));
  // A picture split into separate pictures and/or parts that don't belong; one per figure, replaced on redo.
  function recordPicture(o, result) {
    const previous = [...structures.values()].find(op => op.type === "svg-split" && op.sourceObjectIds[0] === o.id);
    const summary = [
      ...result.pictures.map(p => (p.picture === 1 ? "keeps" : "picture " + p.picture + " (separate)") +
        " elements " + p.elements.join(",") + (p.box ? " @" + p.box.map(Math.round).join(",") : "")),
      ...(result.removed ? ["doesn't belong: elements " + result.removed.elements.join(",") +
        (result.removed.box ? " @" + result.removed.box.map(Math.round).join(",") : "")] : []),
    ].join("; ");
    if (result.pictures.length < 2 && !result.removed) return;
    structural({ type: "svg-split", sourceObjectIds: [o.id],
      result: { id: previous?.result.id ?? "svg:" + crypto.randomUUID(), pageIndex: o.pageIndex, asset: o.original.asset?.path,
        ...result, summary: "→ " + summary + " (element n = nth drawn element of the SVG in document order; n.k = its k-th stroke, split at each move-to)" } }, previous);
  }
  // Drawn parts of a saved SVG picture as pieces for the exploded view, made once per figure.
  const pictureCache = new Map();
  function pictureParts(o, check = false) {
    const asset = o.original?.asset;
    const usable = o.source === "saved" && readAsset && /svg/.test(asset?.media_type ?? "") && asset?.path;
    if (check) return !!usable;
    if (!usable) return Promise.resolve([]);
    if (!pictureCache.has(o.id)) pictureCache.set(o.id, (async () => {
      const file = await readAsset(asset.path);
      if (!file) throw new Error("the picture file is missing from the library");
      const text = typeof file.text === "function" ? await file.text() : new TextDecoder().decode(file);
      return (await svgParts(text, state(o).box ?? o.box)).map(part => {
        const picture = new Image(); picture.src = part.url;
        return { id: o.id + "#svg" + part.ref, source: "svgpart", pageIndex: o.pageIndex, box: part.box, picture,
          label: (part.text || part.tag) + " · part " + part.ref, number: part.index,
          original: { kind: "svgpart", index: part.ref, figure: o.id }, initial: { roles: ["figure"], group: "" } };
      });
    })().catch(error => { pictureCache.delete(o.id); throw error; }));
    return pictureCache.get(o.id);
  }
  function applyIslands({ islands, binned, joins, leaked, notes, intents = new Map(), pointsAt = new Map(), verdicts = new Map(), retyped = new Map(), moved = new Map(), pictures = [], latexes = [], svgs = new Map(), involved }, region) {
    for (const { figure, result } of pictures) recordPicture(figure, result);
    // Several pieces read as one expression: one maths object with this LaTeX.
    for (const { objects, latex, format = "latex", printed } of latexes.filter(entry => entry.objects.length > 1)) {
      const sources = objects.map(o => o.id), same = ids => ids.length === sources.length && ids.every(id => sources.includes(id));
      const previous = [...merges.values()].find(op => op.type === "merge-as-latex" && same(op.sourceObjectIds));
      const id = previous?.result.id ?? "maths:" + crypto.randomUUID();
      const operation = { type: "merge-as-latex", sourceObjectIds: sources,
        result: { id, pageIndex: page, kind: "latex", roles: ["notation"], latex, format, ...(format === "mhchem" ? { chemistry: true } : {}), ...(printed ? { printed: true } : {}), box: union(objects.map(region)) } };
      undoStack.push(() => previous ? merges.set(id, previous) : merges.delete(id));
      merges.set(id, operation);
      history.push({ action: "merge-as-latex", operation });
    }
    const ids = new Set(involved.map(o => o.id));
    const touched = [...structures.values()].filter(op => op.sourceObjectIds.some(id => ids.has(id)));
    const changes = [], added = [];
    // Words still with their own block are covered by it.
    islands = islands.map(island => ({ ...island, members: island.members.filter(o =>
      o.source !== "word" || !island.members.some(m => m.id === o.original.sourceBlock)) }));
    const used = new Set(islands.filter(i => i.members.length > 1).map(i => i.name));
    for (const island of islands) {
      for (const o of island.members) {
        const target = island.members.length > 1 ? island.name :
          used.has(state(o).group) ? "Separate " + o.id : state(o).group;
        if ((target ?? "") !== (state(o).group ?? "")) changes.push([o.id, { group: target }]);
      }
      if (island.members.length > 1 && new Set(island.members.map(o => o.initial.group || o.id)).size > 1)
        added.push({ type: "combine", sourceObjectIds: island.members.map(o => o.id),
          result: { id: "combine:" + crypto.randomUUID(), pageIndex: page, box: union(island.members.map(region)) } });
      // Nested: these objects sit inside the outer group's construct (maths in a sentence).
      if (island.within?.length)
        added.push({ type: "nest", sourceObjectIds: island.members.map(o => o.id),
          result: { id: "nest:" + crypto.randomUUID(), pageIndex: page, within: island.within.map(o => o.id),
            box: union(island.members.map(region)) } });
    }
    for (const o of binned) changes.push([o.id, { inclusion: "exclude" }]);
    // Retyping and moving to another part are hints about intent, kept per object.
    for (const [o, role] of retyped)
      if (!binned.includes(o) && state(o).roles.join("+") !== role) changes.push([o.id, { roles: [role] }]);
    for (const [o, place] of moved)
      if (place && state(o).owner !== place.id) changes.push([o.id, { owner: place.id }]);
    // Stray text in a figure is an artwork fault; the label itself stays correct.
    for (const figure of new Set(leaked.map(leak => leak.figure)))
      changes.push([figure.id, { textLeaks: leaked.filter(leak => leak.figure === figure).map(({ glyph, label }) =>
        ({ glyphId: glyph.id, text: glyph.label, box: region(glyph), belongsTo: label.id })) }]);
    for (const [o, text] of notes)
      if (text !== (state(o).rationale ?? "")) changes.push([o.id, { rationale: text }]);
    for (const [o, svg] of svgs) if (svg !== (state(o).svg ?? "")) changes.push([o.id, { svg }]);
    for (const { objects: [o], latex, format = "latex", printed } of latexes.filter(entry => entry.objects.length === 1))
      if (latex !== (state(o).latex ?? o.original?.latex ?? "") || format !== (formatOf(state(o)) ?? "latex") || !!printed !== !!state(o).printed)
        changes.push([o.id, { latex, format, printed: !!printed, chemistry: format === "mhchem", roles: ["notation"] }]);
    for (const [o, hint] of intents)
      if (JSON.stringify(hint) !== JSON.stringify(state(o).intent ?? null)) changes.push([o.id, { intent: hint }]);
    for (const [o, hint] of pointsAt)
      if (JSON.stringify(hint) !== JSON.stringify(state(o).pointsAt ?? null)) changes.push([o.id, { pointsAt: hint }]);
    // A verdict on the native reading of a figure, table or graph; null clears one.
    for (const [o, verdict] of verdicts)
      if (JSON.stringify(verdict) !== JSON.stringify(state(o).native ?? null)) changes.push([o.id, { native: verdict }]);
    for (const members of joins) {
      const tie = members.every(o => o.source === "word");
      if (tie) members.sort((a, b) => a.number - b.number); // Painting order, normally reading order.
      added.push({ type: tie ? "tie-text" : "join-label", sourceObjectIds: members.map(o => o.id),
        result: { ...(tie ? { text: members.map(o => o.label).join(" ") } : {}), id: "join:" + crypto.randomUUID(), pageIndex: page, box: union(members.map(region)) } });
    }
    const signature = ops => ops.map(op => op.type + op.sourceObjectIds).sort().join("|");
    if (!changes.length && signature(touched) === signature(added)) { if (latexes.some(e => e.objects.length > 1)) changed(); return; }
    const previous = changes.map(([id]) => [id, corrections.get(id)]);
    undoStack.push(() => {
      for (const [id, record] of previous) record ? corrections.set(id, record) : corrections.delete(id);
      for (const op of added) structures.delete(op.result.id);
      for (const op of touched) structures.set(op.result.id, op);
    });
    for (const op of touched) structures.delete(op.result.id);
    for (const op of added) structures.set(op.result.id, op);
    history.push({ action: "explode", operations: added });
    recordChanges(changes, true);
  }
  function record(ids, intent) {
    recordChanges(ids.map(id => [id,intent]));
  }
  function recordChanges(changes, combined = false) {
    const ids = changes.map(([id]) => id);
    if (!ids.length) { changed(); return; }
    const previous = ids.map(id => [id, corrections.get(id)]);
    if (!combined) undoStack.push(() => {
      for (const [id, record] of previous) {
        if (record) corrections.set(id, record); else corrections.delete(id);
      }
    });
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
  function mergeSources() {
    if (selected.size < 2) return null;
    const sources = [...selected].map(id => objects.get(id));
    const used = new Set([...merges.values()].flatMap(op => op.sourceObjectIds));
    return sources.every(o => o?.pageIndex === page && o.original.kind !== "part" && !used.has(o.id))
      ? sources : null;
  }
  const merge = button("Merge as LaTeX", () => {
    const sources = mergeSources();
    if (sources) editMerge(sources);
  });
  merge.disabled = true;
  const mergedList = element("div", "", "debug-merged");
  function renderMerges() {
    mergedList.replaceChildren();
    for (const op of structures.values()) {
      if (op.result.pageIndex !== page) continue;
      const name = id => objects.get(id)?.label || id;
      const row = element("div", "", "actions");
      row.append(element("span", op.type === "combine" ? "Combined: " + op.sourceObjectIds.map(name).join(" + ") :
        (op.type === "tie-text" ? "Keep together: " : op.type === "nest" ? "Inside another group: " : op.type === "svg-split" ? "Picture parts: " : "One label: ") + op.sourceObjectIds.map(name).join(" ")),
        button("Remove", () => {
          const previous = op;
          undoStack.push(() => structures.set(previous.result.id, previous));
          structures.delete(op.result.id); history.push({ action: "remove-" + op.type, id: op.result.id }); changed();
        }));
      mergedList.append(row);
    }
    for (const op of merges.values()) {
      if (op.result.pageIndex !== page) continue;
      const row = element("div", "", "actions");
      row.append(element("span", "Merged maths draft:"), mathElement(op.result.latex), button("Edit merged LaTeX…", () =>
        editMerge(op.sourceObjectIds.map(id => objects.get(id)), op)));
      mergedList.append(row);
    }
  }
  function editMerge(sources, previous) {
    closePopup();
    const dialog = element("dialog");
    const body = element("div", "", "dialog-body");
    dialog.setAttribute("aria-label", "Merge as LaTeX");
    const input = element("textarea");
    input.rows = 3;
    input.value = previous?.result.latex ?? "";
    input.placeholder = String.raw`\frac{numerator}{denominator}`;
    const preview = element("div");
    const label = element("label", "LaTeX expression");
    label.append(input);
    const list = element("ul");
    for (const source of sources) list.append(element("li", source.label || source.id));
    const save = button(previous ? "Save LaTeX" : "Merge into one maths object", () => {
      const id = previous?.result.id ?? "maths:" + crypto.randomUUID();
      const boxes = sources.map(o => state(o).box ?? o.box).filter(box => box?.length === 4 && box.every(Number.isFinite));
      const box = boxes.length ? [Math.min(...boxes.map(b=>b[0])), Math.min(...boxes.map(b=>b[1])),
        Math.max(...boxes.map(b=>b[2])), Math.max(...boxes.map(b=>b[3]))] : null;
      const operation = {
        type: "merge-as-latex", sourceObjectIds: sources.map(o => o.id),
        result: { id, pageIndex: page, kind: "latex", roles: ["notation"], latex: input.value.trim(), box },
      };
      undoStack.push(() => previous ? merges.set(id,previous) : merges.delete(id));
      merges.set(id, operation);
      history.push({ action:"merge-as-latex", operation });
      selected.clear(); changed(); dialog.close();
    });
    save.className = "primary";
    function refreshPreview() {
      const latex = input.value.trim();
      const rendered = latex && mathElement(latex, { display:true });
      preview.replaceChildren(rendered || element("p", "Enter LaTeX to preview the result."));
      save.disabled = true;
      // Typesetting is asynchronous; enable saving once the formula has typeset.
      if (rendered) void mathRendered(rendered).then(valid => {
        if (!rendered.isConnected) return;
        if (!valid) preview.replaceChildren(element("p", "Could not preview this LaTeX."));
        save.disabled = !valid;
      });
    }
    input.oninput = refreshPreview;
    body.append(element("h2", "Merge as LaTeX"), list, label, preview, save, button("Cancel", () => dialog.close()));
    dialog.append(body);
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    refreshPreview();
    dialog.showModal();
    input.focus();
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
    // A saved SVG picture: say which of its parts form another picture or don't belong.
    if (o.source === "saved" && readAsset && /svg/.test(o.original.asset?.media_type ?? "") && o.original.asset?.path) {
      const parts = button("Picture parts…", async () => {
        closePopup();
        try {
          const bytes = await readAsset(o.original.asset.path);
          if (!bytes) throw new Error("the picture file is missing from the library");
          svgLiteEditor({ title: plain(o), svgText: typeof bytes.text === "function" ? await bytes.text() : new TextDecoder().decode(bytes), pageBox: state(o).box ?? o.box,
            apply: result => recordPicture(o, result) });
        } catch (error) { hint.textContent = status.textContent = "Could not open the picture: " + error.message; }
      });
      parts.className = "primary";
      popup.append(parts);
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
    destinations.sort((a,b) => Number(state(b).roles.some(r => r === "notation")) -
      Number(state(a).roles.some(r => r === "notation")));
    const reassign = button("Reassign characters to maths…", () => {
      closePopup();
      mathsReassignment({ source:o, glyphs:current.filter(item => item.source === "glyph"),
        destinations, view, state, apply:(glyphs,destination,expression) => {
          const target = state(destination), group = target.group || "Maths " + destination.id;
          recordChanges([
            [destination.id, { roles:[...new Set([...target.roles,"notation"])],group,
              ...(expression ? {latex:expression} : {}) }],
            ...glyphs.map(glyph => [glyph.id, { owner:destination.id, roles:["notation"],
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
      if (intent.latex) intent.roles = [...new Set([...(intent.roles ?? draft.roles),"notation"])];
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
      const url = URL.createObjectURL(new Blob([payload(includeHistory.firstChild.checked)], { type: "application/json" }));
      const link = document.createElement("a"); link.href = url;
      link.download = file.name.replace(/\.pdf$/i, "") + "-extraction-intent.json";
      link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { status.textContent = "Cannot export diagnostics: " + error.message; }
  });
  const includeHistory = check("Include edit history in downloads", false);
  const copyStatus = element("span");
  copyStatus.setAttribute("role", "status");
  const copy = button("Copy for the developer", async () => {
    try {
      // Identity is already resolved before enabling the button, preserving the click gesture.
      const text = brief();
      await navigator.clipboard.writeText(text);
      copyStatus.textContent = "Corrections copied (" + Math.ceil(text.length / 1024) + " KB" +
        (text.length > 150 * 1024 ? "; still large, use Download" : "") + ").";
      tick(copyStatus);
    } catch (error) {
      copyStatus.textContent = "Could not copy corrections: " + error.message;
    }
    persist().then(saved => { if (saved) copyStatus.textContent += filed ? " Saved to the library and filed for the developer." : " Saved to the library."; },
      error => { copyStatus.textContent += " Could not save to the library: " + error.message; });
  });
  // The developer's queue (host: database/agent-reports.json). This session's
  // entry for the question is filed whenever corrections that changed are
  // saved and whenever a whole-question note is added or cleared: one entry,
  // updated in place. The queue's answers for the question are shown back.
  const queueLine = element("small", "", "debug-queue");
  queueLine.setAttribute("role", "status");
  function showQueue(reports) {
    queueLine.replaceChildren();
    for (const { status, resolution, reported } of reports ?? []) {
      const entry = element("span", status + (reported ? " (" + reported.slice(0, 10) + ")" : "") +
        (status === "addressed" ? ": " + (resolution || "no resolution given") : ""));
      entry.dataset.status = status;
      queueLine.append(queueLine.childElementCount ? " · " : "Developer queue: ", entry);
    }
  }
  const noteKey = revision?.revision ?? "";
  let filed = false;
  // onlyOpen: leave an entry the developer has already answered as it is.
  async function fileReport(onlyOpen = false) {
    filed = false;
    const notes = store.notes.get(noteKey) ?? [];
    const some = corrections.size + merges.size + structures.size + rejected.size > 0;
    if (!agentQueue || (!some && !notes.length && !store.filed.has(noteKey))) return;
    try {
      const source = sourceIdentity = await identity;
      showQueue(await agentQueue.file({ source, revision: revision?.revision ?? null, session: store.session,
        report: some ? brief() : null, corrections: some ? JSON.parse(payload(false)) : null, notes }, { onlyOpen }));
      if (some || notes.length) store.filed.add(noteKey); else store.filed.delete(noteKey);
      filed = some || notes.length > 0;
    } catch (error) { queueLine.textContent = "Could not file the report for the developer: " + error.message; }
  }
  agentQueue?.read().then(showQueue, () => {});
  // Question-level controls, through the host's library channel: the check
  // that the question page's "Looks right in Native ✓" toggles, and a note on
  // anything the tools cannot express, kept as a question_flag.
  const questionRow = element("div", "", "actions debug-question");
  questionRow.hidden = !questionControls;
  if (questionControls) {
    const said = element("span");
    said.setAttribute("role", "status");
    let checked = false;
    const showCheck = () => questionControls.checks().then(({ current, text, title }) => {
      checked = current; right.textContent = text; right.title = title;
    }, () => {});
    const right = button("Everything right ✓", async () => {
      right.disabled = true; said.textContent = "";
      try { await questionControls.check(checked); }
      catch (error) { said.textContent = "Could not " + (checked ? "undo" : "save") + " the check: " + error.message; }
      await showCheck();
      right.disabled = false;
    });
    const note = element("input");
    note.type = "text"; note.maxLength = 2000;
    note.placeholder = "Something else is wrong with this question…";
    note.setAttribute("aria-label", "Something else is wrong with this question: a note for the developer");
    const flags = element("span", "", "actions");
    const showFlags = () => questionControls.flags().then(open => {
      flags.replaceChildren();
      if (!open.length) return;
      const summary = element("small", "Flagged: " + open.map(flag => flag.note || "no note").join(" · "));
      summary.title = open.map(({ created, view, note }) => created + " · " + view + (note ? ": " + note : "")).join("\n");
      flags.append(summary, clearFlags);
    }, () => {});
    const act = async (control, failure, work) => {
      control.disabled = true; said.textContent = "";
      try { await work(); }
      catch (error) { said.textContent = failure + error.message; }
      await showFlags();
      control.disabled = false;
    };
    const save = button("Save note", () => {
      const text = note.value.trim();
      if (text) void act(save, "Could not save the note: ", async () => {
        const view = await questionControls.flag(text);
        note.value = "";
        store.notes.set(noteKey, [...store.notes.get(noteKey) ?? [], { note: text, view, noted: new Date().toISOString() }]);
        await fileReport();
        said.textContent = filed ? "Note saved and filed for the developer." : "Note saved.";
      });
    });
    const clearFlags = button("Clear", () => void act(clearFlags, "Could not clear the flag: ", async () => {
      await questionControls.clearFlags();
      if (store.notes.delete(noteKey)) await fileReport(true);
    }));
    clearFlags.title = "Mark this question's open problem reports as dealt with";
    note.onkeydown = event => { if (event.key === "Enter") save.click(); };
    questionRow.append(right, note, save, flags, said);
    void showCheck(); void showFlags();
  }
  // Kept in the library as the human reading of this paper: evidence of
  // extraction pain points for later extraction. Changes no question revision.
  // Saved with every Copy and when the debugger closes; a later save from the
  // same session replaces the earlier one. Each save that changed is then filed
  // in the developer's queue. Resolves false when nothing changed.
  async function persist() {
    const mark = history.length;
    if (!saveCorrections || mark === (store.savedAt ?? 0)) return false;
    sourceIdentity = await identity; update();
    await saveCorrections({ session: store.session, run: revision?.run?.id ?? null,
      revision: revision?.revision ?? null, report: brief(), corrections: payload(false) });
    store.savedAt = Math.max(store.savedAt ?? 0, mark);
    await fileReport();
    return true;
  }
  copy.disabled = true;
  identity.then(() => { copy.disabled = false; }).catch(() => {
    copyStatus.textContent = "Cannot copy: document identity unavailable.";
  });
  overlay.tools.append(multi, merge, download);
  const legend = element("small","","debug-legend");
  for (const [title,color] of [["Text","#075ca8"],["Choice letters","#7135ac"],["Notation","#00b4d8"],["Artwork · caption","#bd5312"],
    ["Raw","#657384"],["Group · dashed","#995000"],["Selection · solid","#bd175e"],["× Discard","#995350"]]) {
    const entry = element("span",title);
    entry.style.color = color; legend.append(entry);
  }
  // Everyday controls stay visible; the older tools appear only with Developer tools on.
  const main = element("div", "", "actions");
  const steps = element("ol", "", "debug-steps");
  for (const title of ["Look", "Fix", "Check and copy"]) steps.append(element("li", title));
  steps.firstChild.classList.add("current");
  const navigation = element("span", "", "actions");
  navigation.append(...overlay.primary);
  main.append(steps, navigation, undo, copy, copyStatus);
  panel.append(summary, help, controls, selection, clear, list, edit, apply, " ", reset, includeHistory, status, output);
  const more = element("div", "", "debug-more dev-only");
  more.append(overlay.tools, legend, mergedList, panel);
  toolbar.append(main, questionRow, queueLine, hint, popup, more);
  toolbar.hidden = true;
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
  return { panel: element("div"), toolbar, layer:overlay.layer, rail:overlay.rail, clearPage, escape, persist,
    // Drill into a question part on the page now shown; false if it is not on it.
    openPart(partId) {
      const o = current.find(o => o.source === "saved" && o.original.kind === "part" && o.original.partId === partId);
      return !!o && overlay.open(o);
    },
    developerSwitch, developer,
    // Candidate layers keep Undo and Copy, without the question overlay's tools.
    show(on, reviewing = false) {
      closePopup(); toolbar.hidden = !on && !reviewing; panel.hidden = !on;
      navigation.hidden = hint.hidden = more.hidden = !on;
      overlay.show(on);
    },
    isRejected: id => rejected.has(id),
    // One undoable step for one candidate or a whole page of them.
    judge(candidates, reject) {
      const before = new Map(rejected);
      for (const candidate of candidates)
        if (reject) rejected.set(candidate.id, candidate); else rejected.delete(candidate.id);
      undoStack.push(() => { rejected.clear(); for (const [id, candidate] of before) rejected.set(id, candidate); });
      history.push({ action: reject ? "reject-candidates" : "restore-candidates", ids: candidates.map(c => c.id) });
      changed();
    },
    setPage(number, saved, evidence) {
      page = number - 1; current = []; selected.clear();
      captures.set(page, { pageIndex: page, missing: evidence.missing, fonts: evidence.fonts, outlines: evidence.outlines,
        objectCounts: { saved: saved?.length ?? 0, text: evidence.textRuns?.length ?? 0,
          path: evidence.paths?.length ?? 0, image: evidence.images?.length ?? 0 } });
      // Saved objects are named by what they are, not their position in one
      // question's list, so ids stay the same across questions of the shared store.
      const taken = new Map();
      const savedId = (value, index) => {
        const what = value.kind === "part" && value.partId != null ? "part" + value.partId :
          value.blockId != null ? "b" + value.blockId + ":" + value.kind + ":" + (value.sourceRegionId ?? index) : "i" + index;
        const n = taken.get(what) ?? 0; taken.set(what, n + 1);
        return "saved:p" + page + ":" + what + (n ? ":" + n : "");
      };
      function add(source, values) {
        values.forEach((value, index) => {
          const object = { id: source === "saved" ? savedId(value, index) : source + ":p" + page + ":" + (value.pieceId ?? index), source, pageIndex: page,
            box: value.box ?? value.bbox ?? null, label: value.label ?? value.text ?? source + " " + index,
            original: value, number: index + 1 };
          object.initial = initial(object);
          objects.set(object.id, object); current.push(object);
        });
      }
      // One PDF path can draw several separate pictures (the axes of two
      // graphs, say). Split it into pieces of touching subpaths so each piece
      // can belong to its own figure. A single piece keeps the path's own id.
      function pieces(path, index) {
        const [a,b,c,d,e,f] = path.matrix ?? [1,0,0,1,0,0];
        const runs = [];
        for (const segment of path.segments ?? []) {
          if (segment[0] === "M" || !runs.length) runs.push({ segments: [], points: [] });
          const run = runs.at(-1);
          run.segments.push(segment);
          for (let i = 1; i + 1 < segment.length; i += 2)
            run.points.push([a*segment[i]+c*segment[i+1]+e, b*segment[i]+d*segment[i+1]+f]);
        }
        const boxed = runs.filter(run => run.points.length).map(run => ({ ...run, box: [
          Math.min(...run.points.map(p => p[0])), Math.min(...run.points.map(p => p[1])),
          Math.max(...run.points.map(p => p[0])), Math.max(...run.points.map(p => p[1]))] }));
        const touch = (p, q) => p[0] <= q[2] + 1 && q[0] <= p[2] + 1 && p[1] <= q[3] + 1 && q[1] <= p[3] + 1;
        const groups = [];
        for (const run of boxed) {
          const joined = groups.filter(group => touch(group.box, run.box));
          const group = { runs: [run, ...joined.flatMap(g => g.runs)], box: [
            Math.min(run.box[0], ...joined.map(g => g.box[0])), Math.min(run.box[1], ...joined.map(g => g.box[1])),
            Math.max(run.box[2], ...joined.map(g => g.box[2])), Math.max(run.box[3], ...joined.map(g => g.box[3]))] };
          for (const g of joined) groups.splice(groups.indexOf(g), 1);
          groups.push(group);
        }
        if (groups.length < 2) return [path];
        const clip = path.bbox ?? path.box;
        return groups.flatMap((group, n) => {
          const order = new Set(group.runs);
          const box = clip?.length === 4 ? [Math.max(group.box[0], clip[0]), Math.max(group.box[1], clip[1]),
            Math.min(group.box[2], clip[2]), Math.min(group.box[3], clip[3])] : group.box;
          if (box[0] > box[2] || box[1] > box[3]) return [];
          return [{ ...path, whole: path, pieceId: index + "." + (n + 1), bbox: box, box,
            segments: boxed.filter(run => order.has(run)).flatMap(run => run.segments) }];
        });
      }
      add("saved", saved ?? []);
      for (const label of current.filter(o => !o.original.choice && o.original.figureOwners?.length)) {
        const picture = current.find(o => o.source === "saved" && o.original.blockId === label.original.figureOwners[0] &&
          ["figure", "graph", "artwork"].includes(o.original.kind));
        if (picture) label.initial = { ...label.initial, group: picture.initial.group };
      }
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
      add("path", (evidence.paths ?? []).flatMap(pieces));
      const marks = registrationMarks(evidence.paths ?? [], evidence.width, evidence.height);
      for (const path of current) if (marks.has(path.original.whole ?? path.original)) path.initial = { roles: ["boilerplate"], group: "Registration marks" };
      // Saved formulas name the painted marks they replace; match by geometry
      // because MuPDF and PDF.js number paths differently.
      const owners = current.filter(o => o.source === "saved" && o.original.sourcePaths?.length);
      for (const path of current.filter(o => o.source === "path" && o.box)) {
        const whole = path.original.whole?.bbox ?? path.box;
        const owner = owners.find(o => o.original.sourcePaths.some(({ box }) =>
          box.every((value, i) => Math.abs(value - whole[i]) <= .1)));
        if (owner) path.initial = { roles: ["notation"], group: owner.initial.group, owner: owner.id };
      }
      add("image", (evidence.images ?? []).map(image => {
        const [a,b,c,d,e,f] = image.matrix;
        const points = [[0,0],[image.width,0],[0,-image.height],[image.width,-image.height]]
          .map(([x,y]) => [a*x+c*y+e,b*x+d*y+f]);
        return { ...image, box: [Math.min(...points.map(p=>p[0])), Math.min(...points.map(p=>p[1])),
          Math.max(...points.map(p=>p[0])), Math.max(...points.map(p=>p[1]))] };
      }));
      if (!saved?.length && scope.value === "saved") scope.value = "text";
      const limitations = overlay.setPage(current,evidence,selected);
      render(); renderMerges(); update();
      return limitations;
    }
  };
}
