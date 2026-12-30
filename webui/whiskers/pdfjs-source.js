// Public text-only inspection adapter; rendering evidence is collected separately
// when the semantic provider is ready. No canvas or Python is needed to identify.
import * as pdfjs from "../vendor/pdfjs-6.5.438/pdf.min.mjs";

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "../vendor/pdfjs-6.5.438/pdf.worker.min.mjs",
  import.meta.url,
).href;

// A font without Unicode gives its glyph codes as text, control characters for
// spaces among them ("&DPEULGJH\u0003,QWHUQDWLRQDO"). MuPDF's evidence reads such
// letters by their outlines, as extraction does.
const storesCodes = (text) => (text.match(/[\x01-\x07\x0e-\x1f]/g) ?? []).length >= 20;
export async function decodedCover(data, pageNumber) {
  const [{ openMupdfEvidence }, { coverText }] = await Promise.all([import("./mupdf-evidence.js"), import("./cover-text.js")]);
  const document = openMupdfEvidence(data);
  try {
    return coverText((await document.page(pageNumber)).evidence.pageText);
  } finally {
    await document.close();
  }
}

export async function readCover(data, pageNumber = 1) {
  const task = pdfjs.getDocument({ data: data.slice(), stopAtErrors: true });
  task.onPassword = () => task.destroy();
  try {
    const pdf = await task.promise;
    if (!pdf.numPages)
      throw new Error("PDF is empty, invalid or requires a password.");
    if (pageNumber > pdf.numPages) return "";
    const page = await pdf.getPage(pageNumber);
    const text = await page.getTextContent({ disableNormalization: true });
    let cover = "";
    for (const item of text.items) {
      if (typeof item.str !== "string") continue;
      cover += item.str + (item.hasEOL ? "\n" : " ");
    }
    return storesCodes(cover) ? await decodedCover(data, pageNumber).catch(() => cover) : cover;
  } finally {
    await task.destroy();
  }
}
