import { collectPageEvidence, detectEvidenceTables, openEvidenceDocument } from "./pdfjs-evidence.js";

export function pdfjsInspection(file, initialPage) {
  const panel = document.createElement("section");
  const picker = document.createElement("input");
  picker.type = "number";
  picker.min = "1";
  picker.value = initialPage || 1;
  const label = document.createElement("label");
  label.append("Original PDF page ", picker);
  const layer = document.createElement("select");
  layer.setAttribute("aria-label", "PDF.js evidence overlay");
  for (const [value, title] of [
    ["glyphs", "Glyph origins and bounds"], ["paths", "Vector paths"],
    ["operations", "Recorded operation bounds"], ["images", "Image positions"],
    ["tables", "Table candidates"], ["none", "Original only"],
  ]) layer.add(new Option(title, value));
  const download = document.createElement("button");
  download.textContent = "Download page evidence";
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  const view = document.createElement("div");
  view.style.position = "relative";
  view.style.width = "fit-content";
  view.style.maxWidth = "100%";
  const overlay = document.createElement("canvas");
  Object.assign(overlay.style, { position: "absolute", inset: "0", width: "100%", height: "100%", pointerEvents: "none" });
  panel.append(label, " ", layer, " ", download, status, view);

  let task, pdf, evidence, stopped = false;
  function draw() {
    if (!evidence) return;
    const ctx = overlay.getContext("2d");
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    ctx.strokeStyle = "#d02a75";
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 0.75;
    const box = ([x, y, right, bottom]) => ctx.strokeRect(x, y, right - x, bottom - y);
    if (layer.value === "glyphs") {
      for (const run of evidence.textRuns) {
        for (const glyph of run.glyphs) {
          if (glyph.bbox) box(glyph.bbox);
          ctx.fillRect(glyph.origin[0] - 1, glyph.origin[1] - 1, 2, 2);
        }
      }
    } else if (layer.value === "paths") {
      for (const path of evidence.paths) {
        const { commands } = path;
        const shape = new Path2D();
        for (let i = 0; i < commands.length;) {
          const op = commands[i++];
          const count = [2, 2, 6, 4, 0][op];
          if (count === undefined) break;
          const coords = commands.slice(i, i + count);
          i += count;
          switch (op) {
            case 0: shape.moveTo(...coords); break;
            case 1: shape.lineTo(...coords); break;
            case 2: shape.bezierCurveTo(...coords); break;
            case 3: shape.quadraticCurveTo(...coords); break;
            case 4: shape.closePath(); break;
          }
        }
        const placed = new Path2D();
        placed.addPath(shape, new DOMMatrix(path.matrix));
        ctx.stroke(placed);
      }
    } else if (layer.value === "tables") {
      for (const table of evidence.tableCandidates.tables) for (const cell of table.cells) box(cell);
    } else if (layer.value === "operations") {
      for (const operation of evidence.operations) if (operation.bbox) box(operation.bbox);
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
    picker.disabled = download.disabled = true;
    evidence = null;
    view.replaceChildren();
    status.textContent = "Collecting PDF.js page evidence…";
    try {
      if (!pdf) {
        const data = new Uint8Array(await file.arrayBuffer());
        if (stopped) return;
        task = openEvidenceDocument(data);
        pdf = await task.promise;
        picker.max = String(pdf.numPages);
      }
      const number = Math.max(1, Math.min(pdf.numPages, Math.trunc(picker.valueAsNumber) || 1));
      picker.value = String(number);
      const page = await pdf.getPage(number);
      const canvas = document.createElement("canvas");
      const result = await collectPageEvidence(page, { canvas });
      if (stopped) return;
      result.tableCandidates = detectEvidenceTables(result);
      evidence = result;
      overlay.width = canvas.width;
      overlay.height = canvas.height;
      canvas.style.maxWidth = "100%";
      canvas.style.height = "auto";
      view.replaceChildren(canvas, overlay);
      draw();
      status.textContent = "Unrotated source page. " + (result.missing.length ? "Not captured: " + result.missing.join("; ") : "");
      download.disabled = false;
      page.cleanup();
    } catch (error) {
      if (!stopped) status.textContent = "PDF.js inspection failed: " + error.message;
    } finally { picker.disabled = false; }
  }

  picker.addEventListener("change", () => void inspect());
  layer.addEventListener("change", draw);
  download.addEventListener("click", () => {
    if (!evidence) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(evidence)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name.replace(/\.pdf$/i, "") + "-p" + picker.value + "-pdfjs.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  void inspect();
  return { panel, close() { stopped = true; void task?.destroy().catch(() => {}); } };
}
