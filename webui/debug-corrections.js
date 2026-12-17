import { digest } from "./ui.js";

// Development intent records, never extraction records or publication input.
export function debugCorrections(file, revision, highlight) {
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
  const scope = select("Objects", ["saved", "text", "path", "image"]);
  const filter = field("Find", document.createElement("input"));
  filter.type = "search";
  const list = document.createElement("ul");
  list.setAttribute("aria-label", "Objects to correct");
  Object.assign(list.style, { maxHeight: "18rem", overflow: "auto" });
  const selection = document.createElement("p");
  const edit = document.createElement("div");
  const role = select("Classification", ["", "text", "formula", "table", "figure", "figure_label", "choice_marker", "response_space", "boilerplate", "other"]);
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
      format: "peep-extraction-intent", version: 1, developmentOnly: true,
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
    const query = filter.value.toLowerCase();
    for (const object of current.filter(o => o.source === scope.value &&
        (o.id + " " + o.label).toLowerCase().includes(query))) {
      const item = document.createElement("li"), label = document.createElement("label");
      const check = document.createElement("input"); check.type = "checkbox";
      check.checked = selected.has(object.id);
      check.addEventListener("change", () => {
        if (check.checked) selected.add(object.id); else selected.delete(object.id);
        highlight([...selected].map(id => objects.get(id).box).filter(Boolean));
        selection.textContent = selected.size + " objects selected across object filters on this page.";
        status.textContent = selected.size + " objects selected; " + corrections.size + " recorded corrections.";
      });
      label.append(check, object.id + " · " + object.label + (corrections.has(object.id) ? " · corrected" : ""));
      item.append(label); list.append(item);
    }
  }
  scope.onchange = filter.oninput = render;
  function button(title, action) {
    const button = document.createElement("button"); button.type = "button";
    button.textContent = title; button.onclick = action; return button;
  }
  const apply = button("Record intent for selected objects", () => {
    if (!selected.size || !reason.value.trim() ||
        !(role.value || group.value.trim() || owner.value.trim() || exclusion.value)) {
      status.textContent = "Select objects, specify a change and describe the intended result."; return;
    }
    const intent = { classification: role.value || null, group: group.value.trim() || null,
      owner: owner.value.trim() || null, inclusion: exclusion.value || null, rationale: reason.value.trim() };
    for (const id of selected) {
      const previous = corrections.get(id)?.expected ?? {};
      const expected = { ...previous, ...Object.fromEntries(Object.entries(intent).filter(([,v]) => v !== null)) };
      corrections.set(id, { object: objects.get(id), expected });
    }
    history.push({ action: "record", ids: [...selected], intent });
    update(); render(); status.textContent = corrections.size + " object corrections recorded in this draft.";
  });
  const reset = button("Remove corrections for selected objects", () => {
    for (const id of selected) corrections.delete(id);
    history.push({ action: "remove", ids: [...selected] }); update(); render();
    status.textContent = corrections.size + " object corrections remain.";
  });
  const clear = button("Clear selection", () => {
    selected.clear(); highlight([]); render();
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
  panel.append(summary, help, controls, selection, clear, list, edit, apply, " ", reset, " ", download, status, output);
  update();
  return { panel, setPage(number, saved, evidence) {
    page = number - 1; current = []; selected.clear(); highlight([]);
    captures.set(page, { pageIndex: page, missing: evidence.missing, fonts: evidence.fonts,
      objectCounts: { saved: saved?.length ?? 0, text: evidence.textRuns?.length ?? 0,
        path: evidence.paths?.length ?? 0, image: evidence.images?.length ?? 0 } });
    function add(source, values) {
      values.forEach((value, index) => {
        const object = { id: source + ":p" + page + ":" + index, source, pageIndex: page,
          box: value.box ?? value.bbox ?? null, label: value.label ?? value.text ?? source + " " + index,
          original: value };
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
    add("path", evidence.paths ?? []);
    add("image", (evidence.images ?? []).map(image => {
      const [a,b,c,d,e,f] = image.matrix;
      const points = [[0,0],[image.width,0],[0,-image.height],[image.width,-image.height]]
        .map(([x,y]) => [a*x+c*y+e,b*x+d*y+f]);
      return { ...image, box: [Math.min(...points.map(p=>p[0])), Math.min(...points.map(p=>p[1])),
        Math.max(...points.map(p=>p[0])), Math.max(...points.map(p=>p[1]))] };
    }));
    if (!saved?.length && scope.value === "saved") scope.value = "text";
    render(); update();
  } };
}
