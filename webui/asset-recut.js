import { digest } from "./ui.js";
import { saveFile } from "./exam-files.js";

export function recutPages(text, count) {
  const pages = [];
  for (const token of text.split(",")) {
    const range = /^\s*(\d+)(?:\s*[-–]\s*(\d+))?\s*$/.exec(token);
    if (!range) throw new Error("Enter page numbers or ranges separated by commas, such as 2–4, 1.");
    const first = Number(range[1]), last = Number(range[2] ?? range[1]);
    if (first < 1 || last < first || last > count)
      throw new Error(`Use ascending ranges and page numbers from 1 to ${count}.`);
    for (let page = first; page <= last; page++) pages.push(page - 1);
  }
  return pages;
}

export function assetRecut({ bank, original }) {
  const get = id => document.getElementById(id);
  const dialog = get("asset-recut-dialog"), name = get("asset-recut-name");
  const input = get("asset-recut-pages"), status = get("asset-recut-status");
  const download = get("asset-recut-download");
  let opened, generation = 0;

  dialog.addEventListener("close", () => {
    generation++;
    opened?.pdf.destroy();
    opened = null;
  });

  download.onclick = () => {
    if (!opened || opened.library !== bank()) return;
    const { engine, pdf, source } = opened;
    let cut, graft, bytes;
    try {
      const pages = recutPages(input.value, pdf.countPages());
      cut = new engine.PDFDocument();
      graft = cut.newGraftMap();
      pages.forEach((page, position) => graft.graftPage(position, pdf, page));
      bytes = cut.saveToBuffer("compress");
      saveFile(new Blob([bytes.asUint8Array()], { type: "application/pdf" }),
        source.name.replace(/\.pdf$/i, "") + " selection", "pdf");
      status.textContent = `Downloaded ${pages.length} pages. The original was not changed.`;
    } catch (error) {
      status.textContent = error.message;
    } finally {
      bytes?.destroy();
      graft?.destroy();
      cut?.destroy();
    }
  };

  return async source => {
    if (dialog.open) return;
    const library = bank(), request = ++generation;
    name.textContent = source.name;
    status.textContent = "Opening the original PDF…";
    input.value = "";
    input.disabled = download.disabled = true;
    dialog.showModal();
    let pdf;
    try {
      const file = await original(library, source);
      const bytes = await file?.arrayBuffer();
      if (!bytes || await digest(bytes) !== source.sha256) throw new Error("The original PDF is missing or has changed.");
      const engine = await import("./vendor/mupdf-1.28.6/dist/mupdf.js");
      if (request !== generation || library !== bank() || !dialog.open) return;
      pdf = engine.Document.openDocument(new Uint8Array(bytes), "application/pdf");
      if (!(pdf instanceof engine.PDFDocument) || pdf.needsPassword() || !pdf.countPages())
        throw new Error("A readable, unlocked PDF with at least one page is required.");
      status.textContent = `Original: ${pdf.countPages()} pages. Use physical page numbers, starting at 1.`;
      opened = { engine, pdf, source, library };
      pdf = null;
      input.disabled = download.disabled = false;
      input.focus();
    } catch (error) {
      if (request === generation && library === bank()) status.textContent = error.message;
    } finally {
      pdf?.destroy();
    }
  };
}
