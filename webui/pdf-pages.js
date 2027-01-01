// A PDF's pages for bundled-papers.js: each page's text, and a range of pages as
// a PDF of its own. The same file and range always give the same bytes, so a
// part taken out twice is known as the same original.
export async function openPages(data) {
  const mupdf = await import("./vendor/mupdf-1.28.6/dist/mupdf.js");
  const pdf = mupdf.Document.openDocument(data, "application/pdf").asPDF();
  const texts = [];
  for (let index = 0; index < pdf.countPages(); index++) {
    const page = pdf.loadPage(index), text = page.toStructuredText("preserve-whitespace");
    texts.push(text.asText());
    text.destroy();
    page.destroy();
  }
  return {
    texts,
    cut(from, to) {
      const part = new mupdf.PDFDocument(), graft = part.newGraftMap();
      try {
        for (let page = from; page < to; page++) graft.graftPage(page - from, pdf, page);
        const bytes = part.saveToBuffer("compress");
        try { return bytes.asUint8Array().slice(); } finally { bytes.destroy(); }
      } finally {
        graft.destroy();
        part.destroy();
      }
    },
    close() { pdf.destroy(); },
  };
}
