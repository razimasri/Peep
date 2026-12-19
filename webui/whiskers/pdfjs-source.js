// Public text-only inspection adapter; rendering evidence is collected separately
// when the semantic provider is ready. No canvas or Python is needed to identify.
import * as pdfjs from "../vendor/pdfjs-6.5.438/pdf.min.mjs";

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "../vendor/pdfjs-6.5.438/pdf.worker.min.mjs",
  import.meta.url,
).href;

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
    return cover;
  } finally {
    await task.destroy();
  }
}
