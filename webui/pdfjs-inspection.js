import { semanticPreview } from "./whiskers/semantic-preview.js";
import { openPdfjsEvidence } from "./pdfjs-evidence.js";
import { choiceInTable } from "./question-layout.js";
import { developerMode } from "./development-engine.js";
import { debugCorrections } from "./debug-corrections.js";
import { nativeAssigned, nativeTypeTags } from "./native/type-tag.js";

// Only the backing pixels change. Geometry and correction exports stay in PDF points.
const renderScale = 216 / 72;

// Regions are stored in unrotated points with zero-based page indices.
function savedRegions(revision) {
  const pages = new Map(), missing = [];
  function add(regions, label, color, identity = {}) {
    const selected = regions?.filter(r => r.document === revision.run.document_id);
    if (!selected?.length) missing.push(label);
    for (const { page, box, id } of selected ?? []) {
      if (!pages.has(page + 1)) pages.set(page + 1, []);
      pages.get(page + 1).push({ box, label, color, sourceRegionId: id ?? null, ...identity });
    }
  }
  function visit(part, parentPartId = null) {
    const name = part.path || "Q" + part.label;
    add(part.regions, [name, part.response].filter(Boolean).join(" · "), "#075ca8", { partId: part.id, partPath: name, kind: "part", parentPartId });
    function blockRegion(block, choice) {
      const title = [name, choice, block.choice_marker ? "choice marker" : block.kind,
        "#" + block.id, block.response_shape, block.asset?.media_type].filter(Boolean).join(" · ");
      const text = block.runs.map(run => run.text ?? run.latex).join("");
      // The stored LaTeX, for editing: text around maths kept as \text{}.
      const latex = block.runs.some(run => run.latex) ? block.runs.map(run => run.latex ?? (run.text?.trim() ? "\\text{" + run.text + "}" : run.text ?? "")).join("").trim() : null;
      const color = choice ? "#7135ac" : block.kind === "response_space" ? "#a64b00" : "#007469";
      const membership = { partId: part.id, partPath: name, blockId: block.id, choice: choice ?? null, asset: block.asset ?? null,
        choiceMarker: !!block.choice_marker, text, latex };
      // A picture read as a native chart has a graph role in the debugger: a
      // sketch (unscaled axes) or a full graph. A number line keeps its kind.
      // One read as a native flow graph is a flow diagram.
      const pictured = ["figure", "graph"].includes(block.kind);
      const chart = pictured && block.native?.find(object => object.format === "chart");
      const graphRole = chart ? (chart.value?.kind === "sketch" ? "graph_sketch" : "graph_full") :
        pictured && block.native?.some(object => object.format === "flow_graph") ? "flow_diagram" : null;
      // The native type assigned to a figure, table or graph, as short tags and a
      // key, for the islands view; the native objects themselves stay in the library.
      const tags = nativeTypeTags(block);
      const native = tags.length ? { nativeTags: tags, nativeAssigned: nativeAssigned(block) } : {};
      const caption = text ? title + ": " + text : title;
      if (!block.regions?.length) missing.push(title);
      for (const region of block.regions ?? []) {
        const owners = region.figureOwners;
        add([region], owners ? caption + " · label for #" + owners.join(", #") : caption, color,
          { ...membership, kind: block.kind, ...(graphRole ? { graphRole } : {}), ...(owners ? {} : native), figureOwners: owners ?? [] });
      }
      for (const component of block.components ?? []) {
        if (component.kind === "label" && component.sharedRegion) continue;
        add([component.region], title + " · " + component.kind, "#a02862", { ...membership, kind: component.kind, component: true });
      }
      for (const formula of block.formulas ?? [])
        add([formula.region], title + " · " + formula.latex, "#a02862", { ...membership, kind: "formula", latex: formula.latex, sourcePaths: formula.sourcePaths, component: true });
    }
    for (const block of part.blocks) blockRegion(block);
    for (const choice of part.choices) {
      const table = part.blocks.find(block => block.table && choiceInTable(choice, [block]));
      const label = table ? choice.label + " · matches table #" + table.id : choice.label;
      if (!choice.blocks.length) missing.push(name + " · choice " + label);
      for (const block of choice.blocks) blockRegion(block, label);
    }
    part.parts.forEach(child => visit(child, part.id));
  }
  revision.parts.forEach(visit);
  return { pages, missing };
}

export function pdfjsInspection(file, initialPage, revision = null, { readAsset = null, saveCorrections = null, agentQueue = null, questionControls = null, roleSet = "question_paper", startPart = null } = {}) {
  if (!developerMode) throw new Error("Enable developer mode in Settings to inspect extraction evidence.");
  const saved = revision && savedRegions(revision);
  const panel = document.createElement("section");
  panel.className = "source-inspector";
  const picker = document.createElement("input");
  picker.type = "number";
  picker.min = "1";
  picker.value = initialPage || saved?.pages.keys().next().value || 1;
  const label = document.createElement("label");
  label.append("Page ", picker);
  const layer = document.createElement("select");
  layer.setAttribute("aria-label", "PDF.js evidence overlay");
  for (const [value, title] of [
    ["inspect", revision ? "Question overlay" : "Source overlay"],
    ["glyphs", "Glyph origins and bounds"],
    ["paths", "Vector paths"],
    ["operations", "Recorded operation bounds"],
    ["images", "Image positions"],
    ["tables", "Table candidates"],
    ...(!revision ? [["structure", "Partial JS question structure"]] : []),
    ["none", "Original only"],
  ])
    layer.add(new Option(title, value));
  const download = document.createElement("button");
  download.textContent = "Download page evidence";
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  const view = document.createElement("div");
  view.className = "source-page";
  const viewport = document.createElement("div");
  viewport.className = "source-viewport";
  const frame = document.createElement("div");
  viewport.append(frame); frame.append(view);
  const overlay = document.createElement("canvas");
  overlay.className = "source-ink";
  const zoom = document.createElement("select");
  zoom.setAttribute("aria-label", "Page zoom");
  for (const value of [0, 75, 100, 125, 150, 200, 300])
    zoom.add(new Option(value ? value + "%" : "Fit width", value));
  const rotate = document.createElement("button");
  rotate.type = "button"; rotate.textContent = "Rotate ↻";
  let turn = 0;
  function resize() {
    if (!evidence) return;
    const width = overlay.width / renderScale, height = overlay.height / renderScale;
    const [bw, bh] = focus ? [focus[2] - focus[0], focus[3] - focus[1]] : [];
    const scale = focus ? Math.min(4, .9 * Math.min(viewport.clientWidth / (turn % 2 ? bh : bw),
        (viewport.clientHeight || viewport.clientWidth) / (turn % 2 ? bw : bh))) :
      Number(zoom.value) / 100 || viewport.clientWidth / (turn % 2 ? height : width);
    const w = width * scale, h = height * scale;
    frame.style.width = (turn % 2 ? h : w) + "px";
    frame.style.height = (turn % 2 ? w : h) + "px";
    view.style.width = w + "px"; view.style.height = h + "px";
    view.dataset.turn = turn;
    view.style.transform = "translate(-50%, -50%) rotate(" + turn * 90 + "deg)";
  }
  // The debugger zooms to the box being drilled into; choosing a zoom clears it.
  let focus = null;
  view.addEventListener("debug-scope", event => { focus = event.detail; resize(); });
  zoom.onchange = () => { focus = null; resize(); };
  rotate.onclick = () => { turn = (turn + 1) % 4; resize(); };
  const observer = new ResizeObserver(resize);
  observer.observe(viewport);
  const toolbar = document.createElement("div");
  toolbar.className = "actions";
  // Page and zoom are everyday controls; evidence layers and downloads are developer tools.
  const developerControls = document.createElement("span");
  developerControls.className = "actions dev-only";
  developerControls.append(layer, rotate, download);
  toolbar.append(label, zoom, developerControls);
  let pdf, evidence, canvas, preview, stopped = false, limitations = "";
  // Click a table or vector candidate to mark it out, and again to bring it back.
  const reviewing = () => ["tables", "paths"].includes(layer.value);
  let candidates = { tables: [], paths: [] }, hovered = null;
  const corrections = debugCorrections(file, revision, view, overlay, readAsset, saveCorrections, () => { if (reviewing()) draw(); }, on => {
    // Without developer tools the page always shows the question overlay.
    if (!on && layer.value !== "inspect") { layer.value = "inspect"; draw(); }
    else if (evidence) draw();
  }, { roleSet, agentQueue, questionControls });
  const toggleAll = document.createElement("button");
  toggleAll.type = "button"; toggleAll.hidden = true;
  toggleAll.onclick = () => {
    const all = candidates[layer.value];
    corrections.judge(all.map(c => c.record), !all.every(c => corrections.isRejected(c.record.id)));
  };
  developerControls.append(toggleAll);
  function pathShape(path) {
    const shape = new Path2D(path.segments.map(segment => segment.join(" ")).join(" "));
    const placed = new Path2D();
    placed.addPath(shape, new DOMMatrix(path.matrix));
    return placed;
  }
  function collectCandidates(pageIndex) {
    hovered = null;
    const size = ([l,t,r,b]) => (r-l) * (b-t);
    candidates = {
      tables: evidence.tableCandidates.tables.map((table, index) => ({ box: table.bbox, cells: table.cells, size: size(table.bbox),
        record: { id: "table:p" + pageIndex + ":" + index, kind: "table", verdict: "not a table", pageIndex, box: table.bbox,
          rows: table.rows.length, columns: table.columns.length, cells: table.cells } })),
      paths: evidence.paths.map((path, index) => ({ box: path.bbox, shape: pathShape(path), size: path.bbox ? size(path.bbox) : Infinity,
        filled: /fill/i.test(path.paint),
        record: { id: "path:p" + pageIndex + ":" + index, kind: "vector", verdict: "not wanted", pageIndex, box: path.bbox,
          paint: path.paint, lineWidth: path.lineWidth, stroke: path.stroke, fill: path.fill, seqno: path.seqno,
          segmentCount: path.segments.length } })),
    };
  }
  // Smallest candidate under the pointer; a drawn line beats a filled area behind it.
  function candidateAt(event) {
    if (!evidence || !reviewing()) return null;
    const rect = view.getBoundingClientRect();
    const a = (event.clientX - rect.left) / rect.width, b = (event.clientY - rect.top) / rect.height;
    const [u, v] = [[a,b],[b,1-a],[1-a,1-b],[1-b,a]][turn];
    const x = u * overlay.width / renderScale, y = v * overlay.height / renderScale, slack = 3;
    const near = candidates[layer.value].filter(({ box }) => !box ||
      x >= box[0]-slack && x <= box[2]+slack && y >= box[1]-slack && y <= box[3]+slack).sort((p, q) => p.size - q.size);
    if (layer.value === "tables") return near[0] ?? null;
    const ctx = overlay.getContext("2d");
    ctx.save(); ctx.lineWidth = 2 * slack;
    const hit = near.find(c => ctx.isPointInStroke(c.shape, x * renderScale, y * renderScale)) ??
      near.find(c => c.filled && ctx.isPointInPath(c.shape, x * renderScale, y * renderScale)) ?? null;
    ctx.restore();
    return hit;
  }
  view.addEventListener("pointermove", event => {
    const next = candidateAt(event);
    if (next === hovered) return;
    hovered = next; view.style.cursor = next ? "pointer" : "";
    if (reviewing()) draw();
  });
  view.addEventListener("pointerleave", () => {
    if (!hovered) return;
    hovered = null; view.style.cursor = "";
    if (reviewing()) draw();
  });
  view.addEventListener("click", event => {
    const hit = candidateAt(event);
    if (hit) corrections.judge([hit.record], !corrections.isRejected(hit.record.id));
  });
  panel.addEventListener("keydown", corrections.escape);
  const stage = document.createElement("div");
  stage.className = "source-stage";
  stage.append(corrections.rail, viewport);
  // Parts bar: every part of the question across its pages. A click turns to the
  // part's first page and drills into it, so nobody has to hunt for page numbers.
  const partBar = document.createElement("nav");
  partBar.className = "debug-partbar";
  partBar.setAttribute("aria-label", "Jump to a part");
  const partsSeen = new Map();
  for (const [page, regions] of [...(saved?.pages ?? [])].sort((x, y) => x[0] - y[0]))
    for (const region of regions)
      if (region.kind === "part" && !partsSeen.has(region.partId))
        partsSeen.set(region.partId, { page, path: region.partPath, top: region.box[1] });
  const partList = [...partsSeen].sort(([, x], [, y]) => x.page - y.page || x.top - y.top);
  for (const [partId, { page, path }] of partList) {
    const jump = document.createElement("button");
    jump.type = "button"; jump.textContent = path; jump.title = path + " · page " + page;
    jump.onclick = async () => {
      for (const other of partBar.children) other.setAttribute("aria-pressed", other === jump);
      if (Number(picker.value) !== page) { picker.value = String(page); await inspect(); }
      if (!corrections.openPart(partId)) status.textContent = path + " is not shown on page " + page + ".";
    };
    partBar.append(jump);
  }
  partBar.hidden = partList.length < 2;
  // Start on the part chosen in the main view, else on the question itself
  // (its outermost part), rather than at the top of the page.
  const startAt = partList.findIndex(([partId]) => partId === startPart);
  const opening = partBar.children[startAt >= 0 ? startAt : 0] ?? null;
  panel.append(toolbar, corrections.toolbar, status, partBar, stage, corrections.panel);
  function draw() {
    if (!evidence) return;
    const interactive = layer.value === "inspect";
    const overview = saved ? revision.run.importer_name + " · revision " + revision.revision +
      " · pages " + ([...saved.pages.keys()].sort((a,b) => a-b).join(", ") || "unavailable") +
      " · " + (saved.pages.get(evidence.number)?.length ?? 0) + " saved regions" : "";
    status.textContent = !corrections.developer() ? "" : [overview, limitations, ...evidence.missing,
      saved?.missing.length ? "Missing bounds: " + saved.missing.join("; ") : ""].filter(Boolean).join(" · ");
    corrections.show(interactive, reviewing());
    toggleAll.hidden = !reviewing() || !candidates[layer.value].length;
    if (reviewing()) {
      const all = candidates[layer.value], out = all.filter(c => corrections.isRejected(c.record.id)).length;
      toggleAll.textContent = all.length && out === all.length ? "Mark all in" : "Mark all out";
      status.textContent = (all.length ? all.length - out + " in · " + out + " out on this page. Click one to switch it."
        : "No candidates on this page.") + (status.textContent ? " · " + status.textContent : "");
    }
    if (interactive) return;
    const ctx = overlay.getContext("2d");
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    ctx.strokeStyle = ctx.fillStyle = "#d02a75";
    ctx.lineWidth = 0.75; ctx.setLineDash([]);
    const box = ([x,y,right,bottom]) => ctx.strokeRect(x,y,right-x,bottom-y);
    const styleCandidate = candidate => {
      const out = corrections.isRejected(candidate.record.id);
      ctx.strokeStyle = ctx.fillStyle = out ? "#8a94a3" : "#d02a75";
      ctx.setLineDash(out ? [3,2] : []);
      ctx.lineWidth = candidate === hovered ? 2 : 0.75;
      return out;
    };
    if (layer.value === "structure" && evidence.structure) {
      const number = Number(picker.value);
      for (const part of evidence.structure.parts) {
        for (const block of part.pages[number] ?? []) {
          box(block.box);
          ctx.fillText(
            part.question + (part.path ? " (" + part.path + ")" : ""),
            block.box[0],
            block.box[1] - 2,
          );
        }
      }
      for (const question of evidence.structure.questions.filter(
        (q) => q.page === number,
      )) {
        box(question.box);
        for (const [label, [, bounds]] of Object.entries(question.choices)) {
          box(bounds);
          ctx.fillText(label, bounds[0], bounds[1] - 2);
        }
      }
    } else if (layer.value === "glyphs") {
      for (const run of evidence.textRuns) {
        for (const glyph of run.glyphs) {
          if (glyph.bbox) box(glyph.bbox);
          ctx.fillRect(glyph.origin[0] - 1, glyph.origin[1] - 1, 2, 2);
        }
      }
    } else if (layer.value === "paths") {
      for (const candidate of candidates.paths) {
        styleCandidate(candidate);
        ctx.stroke(candidate.shape);
      }
      ctx.setLineDash([]);
    } else if (layer.value === "tables") {
      for (const candidate of candidates.tables) {
        const out = styleCandidate(candidate);
        for (const cell of candidate.cells) box(cell);
        if (out) {
          const [l,t,r,b] = candidate.box;
          ctx.beginPath(); ctx.moveTo(l,t); ctx.lineTo(r,b); ctx.moveTo(r,t); ctx.lineTo(l,b); ctx.stroke();
        }
      }
      ctx.setLineDash([]);
    } else if (layer.value === "operations") {
      for (const operation of evidence.operations)
        if (operation.bbox) box(operation.bbox);
    } else if (layer.value === "images") {
      for (const image of evidence.images) {
        ctx.save();
        ctx.transform(...image.matrix);
        ctx.lineWidth = image.width / 100;
        ctx.strokeRect(0, -image.height, image.width, image.height);
        ctx.restore();
      }
    }
  }

  async function inspect() {
    corrections.clearPage();
    layer.disabled = picker.disabled = download.disabled = true;
    evidence = null;
    view.replaceChildren();
    status.textContent = "Loading the page…";
    try {
      if (!pdf) {
        const data = new Uint8Array(await file.arrayBuffer());
        if (stopped) return;
        pdf = await openPdfjsEvidence(data, () => {
          canvas = document.createElement("canvas");
          canvas.dataset.pixelsPerPoint = renderScale;
          return canvas;
        }, renderScale);
        if (stopped) return await pdf.close();
        picker.max = String(pdf.pageCount);
      }
      const number = Math.max(
        1,
        Math.min(pdf.pageCount, Math.trunc(picker.valueAsNumber) || 1),
      );
      picker.value = String(number);
      const page = await pdf.page(number);
      pdf.release(number);
      if (stopped) return;
      const result = {
        ...page.evidence,
        tableCandidates: page.tables(),
        structure: preview,
        savedRevision: revision ?? undefined,
      };
      evidence = result;
      overlay.width = canvas.width;
      overlay.height = canvas.height;
      overlay.getContext("2d").setTransform(renderScale,0,0,renderScale,0,0);
      view.replaceChildren(canvas, overlay, corrections.layer);
      turn = ((Math.round(result.rotation / 90) % 4) + 4) % 4;
      collectCandidates(number - 1);
      focus = null; // The zoomed box belonged to the previous page.
      limitations = corrections.setPage(number, saved?.pages.get(number), result);
      resize();
      draw();
      download.disabled = false;
    } catch (error) {
      if (!stopped)
        status.textContent = "Could not show this page: " + error.message;
    } finally {
      layer.disabled = picker.disabled = false;
    }
  }

  picker.addEventListener("change", () => void inspect());
  // A question printed across several pages scrolls on naturally: pushing past
  // the bottom of one page turns to the question's next page, and past the top
  // to its previous one. Only the pages the question (or part) occupies.
  const questionPages = saved ? [...saved.pages.keys()].sort((x, y) => x - y) : null;
  let pushed = 0, pushTimer = 0;
  viewport.addEventListener("wheel", event => {
    // Not while zoomed into a part: there the wheel belongs to the drilled-in view.
    if (!questionPages || questionPages.length < 2 || picker.disabled || event.ctrlKey || focus) return;
    const current = Number(picker.value);
    const down = event.deltaY > 0;
    const atEdge = down ? viewport.scrollTop + viewport.clientHeight >= viewport.scrollHeight - 2 : viewport.scrollTop <= 1;
    const target = down ? questionPages.find(p => p > current) : questionPages.filter(p => p < current).at(-1);
    if (!atEdge || !target) { pushed = 0; return; }
    event.preventDefault();
    pushed += Math.abs(event.deltaY);
    clearTimeout(pushTimer); pushTimer = setTimeout(() => { pushed = 0; status.textContent = ""; }, 600);
    if (pushed < 240) { status.textContent = "Keep scrolling for page " + target + " of this question."; return; }
    pushed = 0;
    picker.value = String(target);
    inspect().then(() => requestAnimationFrame(() => {
      viewport.scrollTop = down ? 0 : viewport.scrollHeight;
      status.textContent = "Page " + target + " · question pages " + questionPages.join(", ");
    }));
  }, { passive: false });
  layer.addEventListener("change", async () => {
    if (layer.value !== "structure" || preview || !pdf) {
      draw();
      return;
    }
    layer.disabled = picker.disabled = true;
    try {
      preview = await semanticPreview(pdf, file.name, (number, total) => {
        if (!stopped)
          status.textContent =
            "Reconstructing question boundaries: " + number + "/" + total;
      });
      if (stopped) return;
      evidence.structure = preview;
      status.textContent =
        "Partial JS structure: full notation, artwork and publication remain unavailable.";
      draw();
    } catch (error) {
      if (!stopped)
        status.textContent =
          "JS structure preview unavailable: " + error.message;
    } finally {
      layer.disabled = picker.disabled = false;
    }
  });
  download.addEventListener("click", () => {
    if (!evidence) return;
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(evidence)], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download =
      file.name.replace(/\.pdf$/i, "") + "-p" + picker.value + "-pdfjs.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  void inspect().then(() => { if (!stopped) opening?.click(); });
  return {
    panel,
    developerSwitch: corrections.developerSwitch,
    // Turns to a page and zooms to a box (PDF points), marking it.
    async show(page, box) {
      if (Number(picker.value) !== page || !evidence) {
        picker.value = String(page);
        await inspect();
      }
      if (stopped || !evidence) return;
      const pad = 3 * Math.max(box[2] - box[0], box[3] - box[1]);
      focus = [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad];
      resize();
      const width = overlay.width / renderScale, height = overlay.height / renderScale;
      const marker = document.createElement("div");
      marker.className = "debug-marker";
      Object.assign(marker.style, {
        left: box[0] / width * 100 + "%", top: box[1] / height * 100 + "%",
        width: (box[2] - box[0]) / width * 100 + "%", height: (box[3] - box[1]) / height * 100 + "%",
      });
      view.querySelector(".debug-marker")?.remove();
      view.append(marker);
      marker.scrollIntoView({ block: "center", inline: "center" });
    },
    // Resolves true once unsaved corrections reach the library, false if none.
    close() {
      stopped = true;
      observer.disconnect();
      corrections.clearPage();
      void pdf?.close().catch(() => {});
      return corrections.persist();
    },
  };
}
