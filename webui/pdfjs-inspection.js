import { semanticPreview } from "./whiskers/semantic-preview.js";
import { openPdfjsEvidence } from "./pdfjs-evidence.js";
import { choiceInTable } from "./question-layout.js";
import { developerMode } from "./development-engine.js";
import { debugCorrections } from "./debug-corrections.js";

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
      const color = choice ? "#7135ac" : block.kind === "response_space" ? "#a64b00" : "#007469";
      const membership = { partId: part.id, partPath: name, blockId: block.id, choice: choice ?? null,
        choiceMarker: !!block.choice_marker };
      const caption = text ? title + ": " + text : title;
      if (!block.regions?.length) missing.push(title);
      for (const region of block.regions ?? []) {
        const owners = region.figureOwners;
        add([region], owners ? caption + " · label for #" + owners.join(", #") : caption, color,
          { ...membership, kind: block.kind, figureOwners: owners ?? [] });
      }
      for (const component of block.components ?? []) {
        if (component.kind === "label" && component.sharedRegion) continue;
        add([component.region], title + " · " + component.kind, "#a02862", { ...membership, kind: component.kind, component: true });
      }
      for (const formula of block.formulas ?? [])
        add([formula.region], title + " · " + formula.latex, "#a02862", { ...membership, kind: "formula", latex: formula.latex, component: true });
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

export function pdfjsInspection(file, initialPage, revision = null) {
  if (!developerMode) throw new Error("Enable developer mode in Settings to inspect extraction evidence.");
  const saved = revision && savedRegions(revision);
  const panel = document.createElement("section");
  panel.className = "source-inspector";
  const picker = document.createElement("input");
  picker.type = "number";
  picker.min = "1";
  picker.value = initialPage || saved?.pages.keys().next().value || 1;
  const label = document.createElement("label");
  label.append("Original PDF page ", picker);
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
  toolbar.append(label, layer, zoom, rotate, download);
  let pdf, evidence, canvas, preview, stopped = false, limitations = "";
  const corrections = debugCorrections(file, revision, view, overlay);
  panel.addEventListener("keydown", corrections.escape);
  panel.append(toolbar, corrections.toolbar, status, viewport, corrections.panel);
  function draw() {
    if (!evidence) return;
    const interactive = layer.value === "inspect";
    const overview = saved ? revision.run.importer_name + " · revision " + revision.revision +
      " · pages " + ([...saved.pages.keys()].sort((a,b) => a-b).join(", ") || "unavailable") +
      " · " + (saved.pages.get(evidence.number)?.length ?? 0) + " saved regions" : "";
    status.textContent = [overview, limitations, ...evidence.missing,
      saved?.missing.length ? "Missing bounds: " + saved.missing.join("; ") : ""].filter(Boolean).join(" · ");
    corrections.show(interactive);
    if (interactive) return;
    const ctx = overlay.getContext("2d");
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    ctx.strokeStyle = ctx.fillStyle = "#d02a75";
    ctx.lineWidth = 0.75;
    const box = ([x,y,right,bottom]) => ctx.strokeRect(x,y,right-x,bottom-y);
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
      for (const path of evidence.paths) {
        const shape = new Path2D();
        for (const [op, ...coords] of path.segments) {
          switch (op) {
            case "M":
              shape.moveTo(...coords);
              break;
            case "L":
              shape.lineTo(...coords);
              break;
            case "C":
              shape.bezierCurveTo(...coords);
              break;
            case "Q":
              shape.quadraticCurveTo(...coords);
              break;
            case "Z":
              shape.closePath();
              break;
          }
        }
        const placed = new Path2D();
        placed.addPath(shape, new DOMMatrix(path.matrix));
        ctx.stroke(placed);
      }
    } else if (layer.value === "tables") {
      for (const table of evidence.tableCandidates.tables)
        for (const cell of table.cells) box(cell);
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
    status.textContent = "Collecting PDF.js page evidence…";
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
      limitations = corrections.setPage(number, saved?.pages.get(number), result);
      resize();
      draw();
      download.disabled = false;
    } catch (error) {
      if (!stopped)
        status.textContent = "PDF.js inspection failed: " + error.message;
    } finally {
      layer.disabled = picker.disabled = false;
    }
  }

  picker.addEventListener("change", () => void inspect());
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
  void inspect();
  return {
    panel,
    close() {
      stopped = true;
      observer.disconnect();
      corrections.clearPage();
      void pdf?.close().catch(() => {});
    },
  };
}
