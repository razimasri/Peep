import { semanticPreview } from "./whiskers/semantic-preview.js";
import { openPdfjsEvidence } from "./pdfjs-evidence.js";
import { choiceInTable } from "./question-layout.js";
import { developerMode } from "./development-engine.js";
import { debugCorrections } from "./debug-corrections.js";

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
  function visit(part) {
    const name = part.path || "Q" + part.label;
    add(part.regions, [name, part.response].filter(Boolean).join(" · "), "#075ca8", { partId: part.id, partPath: name, kind: "part" });
    function blockRegion(block, choice) {
      const title = [name, choice, block.choice_marker ? "choice marker" : block.kind,
        "#" + block.id, block.response_shape, block.asset?.media_type].filter(Boolean).join(" · ");
      const text = block.runs.map(run => run.text ?? run.latex).join("");
      const color = choice ? "#7135ac" : block.kind === "response_space" ? "#a64b00" : "#007469";
      const caption = text ? title + ": " + text : title;
      if (!block.regions?.length) missing.push(title);
      for (const region of block.regions ?? []) {
        const owners = region.figureOwners;
        add([region], owners ? caption + " · label for #" + owners.join(", #") : caption, color,
          { partId: part.id, partPath: name, blockId: block.id, kind: block.kind, choice: choice ?? null, figureOwners: owners ?? [] });
      }
      for (const component of block.components ?? []) {
        if (component.kind === "label" && component.sharedRegion) continue;
        add([component.region], title + " · " + component.kind, "#a02862", { partId: part.id, blockId: block.id, kind: component.kind });
      }
      for (const formula of block.formulas ?? [])
        add([formula.region], title + " · " + formula.latex, "#a02862", { partId: part.id, blockId: block.id, kind: "formula", latex: formula.latex });
    }
    for (const block of part.blocks) blockRegion(block);
    for (const choice of part.choices) {
      const table = part.blocks.find(block => block.table && choiceInTable(choice, [block]));
      const label = table ? choice.label + " · matches table #" + table.id : choice.label;
      if (!choice.blocks.length) missing.push(name + " · choice " + label);
      for (const block of choice.blocks) blockRegion(block, label);
    }
    part.parts.forEach(visit);
  }
  revision.parts.forEach(visit);
  return { pages, missing };
}

export function pdfjsInspection(file, initialPage, revision = null) {
  if (!developerMode) throw new Error("Enable developer mode in Settings to inspect extraction evidence.");
  const saved = revision && savedRegions(revision);
  const panel = document.createElement("section");
  const picker = document.createElement("input");
  picker.type = "number";
  picker.min = "1";
  picker.value = initialPage || saved?.pages.keys().next().value || 1;
  const label = document.createElement("label");
  label.append("Original PDF page ", picker);
  const layer = document.createElement("select");
  layer.setAttribute("aria-label", "PDF.js evidence overlay");
  for (const [value, title] of [
    ["glyphs", "Glyph origins and bounds"],
    ["paths", "Vector paths"],
    ["operations", "Recorded operation bounds"],
    ["images", "Image positions"],
    ["tables", "Table candidates"],
    revision ? ["saved", "Saved question revision"] : ["structure", "Partial JS question structure"],
    ["none", "Original only"],
  ])
    layer.add(new Option(title, value));
  if (saved) layer.value = "saved";
  const download = document.createElement("button");
  download.textContent = "Download page evidence";
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  const view = document.createElement("div");
  view.style.position = "relative";
  view.style.width = "fit-content";
  view.style.maxWidth = "100%";
  const overlay = document.createElement("canvas");
  Object.assign(overlay.style, {
    position: "absolute",
    inset: "0",
    width: "100%",
    height: "100%",
    pointerEvents: "none",
  });
  panel.append(label, " ", layer, " ", download, status, view);
  const key = document.createElement("ol");
  key.setAttribute("aria-label", "Saved evidence regions");
  if (saved) panel.append(key);

  let pdf,
    evidence,
    canvas,
    preview,
    stopped = false,
    selectedRegion = null;
  let correctionBoxes = [];
  const corrections = developerMode ? debugCorrections(file, revision, boxes => {
    correctionBoxes = boxes; draw(false);
  }) : null;
  if (corrections) panel.append(corrections.panel);
  function drawCorrections(ctx) {
    ctx.save(); ctx.strokeStyle = "#d02a75"; ctx.lineWidth = 3;
    ctx.fillStyle = "rgba(208,42,117,0.15)";
    for (const box of correctionBoxes) {
      if (box.length !== 4 || !box.every(Number.isFinite)) continue;
      const [x,y,right,bottom] = box;
      ctx.fillRect(x,y,right-x,bottom-y); ctx.strokeRect(x,y,right-x,bottom-y);
    }
    ctx.restore();
  }
  function draw(rebuildKey = true) {
    if (!evidence) return;
    const ctx = overlay.getContext("2d");
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    ctx.strokeStyle = "#d02a75";
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 0.75;
    const box = ([x, y, right, bottom]) =>
      ctx.strokeRect(x, y, right - x, bottom - y);
    if (saved) {
      if (rebuildKey) key.replaceChildren();
      const regions = saved.pages.get(evidence.number) ?? [];
      const overview = revision.run.importer_name + " · revision ID " + revision.revision +
        " · pages " + ([...saved.pages.keys()].sort((a,b) => a-b).join(", ") || "unavailable");
      status.textContent = layer.value === "saved"
        ? overview + (regions.length ? " · " + regions.length + " saved regions" : " · No saved regions on this page.") +
          (saved.missing.length ? " Missing source bounds: " + saved.missing.join("; ") : "")
        : "Unrotated source page. " + evidence.missing.join("; ");
      if (layer.value === "saved") {
        for (const [index, region] of regions.entries()) {
          ctx.strokeStyle = ctx.fillStyle = region.color;
          box(region.box);
          const [x, y] = region.box;
          ctx.fillText(String(index + 1), Math.max(0, x - 14), y + 8);
          if (rebuildKey) {
            const item = document.createElement("li");
            const select = document.createElement("button");
            select.type = "button";
            select.textContent = region.label;
            select.setAttribute("aria-label", "Highlight region " + (index + 1) + ": " + region.label);
            select.addEventListener("click", () => {
              selectedRegion = selectedRegion === index ? null : index;
              draw(false);
            });
            item.append(select);
            key.append(item);
          }
          key.children[index]?.firstChild.setAttribute("aria-pressed", String(selectedRegion === index));
        }
        const selected = regions[selectedRegion];
        if (selected) {
          ctx.save();
          ctx.fillStyle = "rgba(255, 193, 7, 0.3)";
          const [x, y, right, bottom] = selected.box;
          ctx.fillRect(x, y, right - x, bottom - y);
          ctx.strokeStyle = "#111";
          ctx.lineWidth = 3;
          box(selected.box);
          ctx.restore();
          status.textContent += " · Selected region " + (selectedRegion + 1) + ": " + selected.label;
        }
        drawCorrections(ctx);
        return;
      }
    }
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
    drawCorrections(ctx);
  }

  async function inspect() {
    correctionBoxes = [];
    selectedRegion = null;
    key.replaceChildren();
    picker.disabled = download.disabled = true;
    evidence = null;
    view.replaceChildren();
    status.textContent = "Collecting PDF.js page evidence…";
    try {
      if (!pdf) {
        const data = new Uint8Array(await file.arrayBuffer());
        if (stopped) return;
        pdf = await openPdfjsEvidence(data, () => {
          canvas = document.createElement("canvas");
          return canvas;
        });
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
      canvas.style.maxWidth = "100%";
      canvas.style.height = "auto";
      view.replaceChildren(canvas, overlay);
      corrections?.setPage(number, saved?.pages.get(number), result);
      status.textContent =
        "Unrotated source page. " +
        (result.missing.length
          ? "Not captured: " + result.missing.join("; ")
          : "");
      draw();
      download.disabled = false;
    } catch (error) {
      if (!stopped)
        status.textContent = "PDF.js inspection failed: " + error.message;
    } finally {
      picker.disabled = false;
    }
  }

  picker.addEventListener("change", () => void inspect());
  layer.addEventListener("change", async () => {
    selectedRegion = null;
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
      void pdf?.close().catch(() => {});
    },
  };
}
