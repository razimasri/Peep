import { semanticPreview } from "./whiskers/semantic-preview.js";
import { openPdfjsEvidence } from "./pdfjs-evidence.js";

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
    ["glyphs", "Glyph origins and bounds"],
    ["paths", "Vector paths"],
    ["operations", "Recorded operation bounds"],
    ["images", "Image positions"],
    ["tables", "Table candidates"],
    ["structure", "Partial JS question structure"],
    ["none", "Original only"],
  ])
    layer.add(new Option(title, value));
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

  let pdf,
    evidence,
    canvas,
    preview,
    stopped = false;
  function draw() {
    if (!evidence) return;
    const ctx = overlay.getContext("2d");
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    ctx.strokeStyle = "#d02a75";
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 0.75;
    const box = ([x, y, right, bottom]) =>
      ctx.strokeRect(x, y, right - x, bottom - y);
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
      };
      evidence = result;
      overlay.width = canvas.width;
      overlay.height = canvas.height;
      canvas.style.maxWidth = "100%";
      canvas.style.height = "auto";
      view.replaceChildren(canvas, overlay);
      draw();
      status.textContent =
        "Unrotated source page. " +
        (result.missing.length
          ? "Not captured: " + result.missing.join("; ")
          : "");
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
