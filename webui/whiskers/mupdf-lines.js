// Text lines only (no vector evidence, no OCR), for series documents whose
// reader needs positions and weight: threshold sheets and examiner reports.
import * as mupdf from "../vendor/mupdf-1.28.6/dist/mupdf.js";
import symbols from "./unicode-defaults.js";

export const linesProvider = "mupdf-1.28.6/structured-text";

// Lines split wherever a gap wider than prose spacing separates table cells.
// font is the line's one font, or null when it mixes several. A private-use
// code of a symbol font reads as what that font prints for it.
function linesOf(text) {
  const lines = [];
  let line = null, space = false, level = true;
  const close = () => { if (line?.text) lines.push(line); line = null; space = false; };
  text.walk({
    beginLine(bbox, wmode, direction) { close(); level = wmode === 0 && Math.abs(direction[1]) < 0.01; },
    endLine: close,
    onChar(char, origin, font, size, quad) {
      if (!level) return;
      if (!char.trim()) { space = true; return; }
      const xs = [quad[0], quad[2], quad[4], quad[6]], ys = [quad[1], quad[3], quad[5], quad[7]];
      const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], name = font.getName(), bold = font.isBold();
      if (line && box[0] - line.bbox[2] > size * 0.9) close();
      if (!line) line = { text: "", bbox: box, size, font: name, bold };
      else {
        if (space) line.text += " ";
        line.bbox = [Math.min(line.bbox[0], box[0]), Math.min(line.bbox[1], box[1]), Math.max(line.bbox[2], box[2]), Math.max(line.bbox[3], box[3])];
        if (name !== line.font) line.font = null;
        if (!bold) line.bold = false;
      }
      line.text += /[\ue000-\uf8ff]/.test(char) ? symbols[name.replace(/^(?:[A-Z]{6}\+)+/, "").replace(/[-,].*$/, "")]?.[char] ?? char : char;
      space = false;
    },
  });
  close();
  return lines;
}

export function readTextLines(data) {
  const document = mupdf.Document.openDocument(data, "application/pdf");
  try {
    const pages = [];
    for (let index = 0; index < document.countPages(); index++) {
      const page = document.loadPage(index);
      const text = page.toStructuredText();
      try { pages.push({ page: index + 1, lines: linesOf(text) }); }
      finally { text.destroy(); page.destroy(); }
    }
    return pages;
  } finally { document.destroy(); }
}
