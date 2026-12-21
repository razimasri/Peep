// Paper view of a printed region that has no captured picture (a table): its
// page drawn by the bundled PDF.js and cropped to the block's source box.
// Host-only and view-only; nothing here reaches extraction.
import * as pdfjs from "./vendor/pdfjs-6.5.438/pdf.min.mjs";

pdfjs.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdfjs-6.5.438/pdf.worker.min.mjs", import.meta.url).href;

// One open document at a time: the preview shows one paper's question.
let open;

// key: the original's sha256; read: returns the original File; page: zero-based
// page index; box: [x0, y0, x1, y1] in page points from the top left, as
// source regions record them. Resolves to a PNG Blob.
export async function regionPicture(key, read, page, box, pixelsPerPoint = 3) {
  if (open?.key !== key) {
    const previous = open;
    open = { key, pdf: read().then(file => {
      if (!file) throw new Error("The original PDF is missing.");
      return file.arrayBuffer();
    }).then(data => pdfjs.getDocument({ data, stopAtErrors: true }).promise) };
    previous?.pdf.then(pdf => pdf.destroy()).catch(() => {});
  }
  const current = open;
  let pdf;
  try { pdf = await current.pdf; }
  catch (error) { if (open === current) open = undefined; throw error; }
  const source = await pdf.getPage(page + 1);
  const [x0, y0, x1, y1] = box;
  const scale = pixelsPerPoint;
  // Source regions are measured with the page unrotated (mupdf-evidence.js).
  const viewport = source.getViewport({ scale, rotation: 0, offsetX: -x0 * scale, offsetY: -y0 * scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil((x1 - x0) * scale);
  canvas.height = Math.ceil((y1 - y0) * scale);
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  await source.render({ canvas, canvasContext: context, viewport, annotationMode: pdfjs.AnnotationMode.DISABLE }).promise;
  source.cleanup();
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Could not draw the page.")), "image/png"));
}
