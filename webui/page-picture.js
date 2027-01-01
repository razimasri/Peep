// Paper view of a printed region that has no captured picture (a table): its
// page drawn by the bundled PDF.js and cropped to the block's source box.
// Host-only and view-only; nothing here reaches extraction.
import * as pdfjs from "./vendor/pdfjs-6.5.438/pdf.min.mjs";

pdfjs.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdfjs-6.5.438/pdf.worker.min.mjs", import.meta.url).href;

// One open document at a time: the preview shows one paper's question.
let open;

// Drawing resolution, in device pixels per page point: never below the old
// fixed 3 (about 216 dpi), at most 12, and no picture above 24 megapixels.
const MIN_SCALE = 3, MAX_SCALE = 12, MAX_PIXELS = 24e6;

async function openPage(key, read, page) {
  if (open?.key !== key) {
    const previous = open;
    open = { key, pdf: read().then(file => {
      if (!file) throw Object.assign(new Error("The original isn’t included in this library."), { name: "OriginalMissing" });
      return file.arrayBuffer();
    }).then(data => pdfjs.getDocument({ data, stopAtErrors: true }).promise) };
    previous?.pdf.then(pdf => pdf.destroy()).catch(() => {});
  }
  const current = open;
  try { return await (await current.pdf).getPage(page + 1); }
  catch (error) { if (open === current) open = undefined; throw error; }
}

// Locate horizontal text runs in the same unrotated coordinates as the
// printed regions. A text layer is evidence for comparison, not OCR.
export async function pageWords(key, read, page) {
  const source = await openPage(key, read, page);
  const viewport = source.getViewport({ scale: 1, rotation: 0 });
  const { items } = await source.getTextContent();
  const words = [];
  for (const item of items) {
    if (!item.str?.trim() || item.transform[1] || item.transform[2] || item.transform[0] <= 0) continue;
    const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
    words.push({ x: x + item.width / 2, y: y - item.height * .35, text: item.str });
  }
  return words;
}

async function draw(key, read, page, box, scale) {
  const source = await openPage(key, read, page);
  const [x0, y0, x1, y1] = box;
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
  return canvas;
}

// key: the original's sha256; read: returns the original File; page: zero-based
// page index; box: [x0, y0, x1, y1] in page points from the top left, as
// source regions record them. Resolves to a canvas the caller sizes with CSS
// (width, height: auto). It stays sharp at any size: drawn first for its
// largest CSS size (box points × 4/3) at this screen's pixel ratio, then drawn
// again whenever its device-pixel width outgrows the drawing by a fifth
// (browser zoom, a wider pane, a denser screen).
export async function regionPicture(key, read, page, box, cssWidth = (box[2] - box[0]) * 4 / 3) {
  const width = box[2] - box[0], height = box[3] - box[1];
  const scaleFor = devicePixels => Math.min(MAX_SCALE, Math.sqrt(MAX_PIXELS / (width * height)),
    Math.max(MIN_SCALE, devicePixels / width));
  let drawn = scaleFor(cssWidth * (globalThis.devicePixelRatio || 1)), wanted = drawn, drawing = false;
  const shown = await draw(key, read, page, box, drawn);
  const redraw = async () => {
    if (drawing) return;
    drawing = true;
    try {
      while (wanted > drawn * 1.2 && shown.isConnected) {
        const scale = wanted, next = await draw(key, read, page, box, scale);
        shown.width = next.width; shown.height = next.height;
        shown.getContext("2d").drawImage(next, 0, 0);
        drawn = scale;
      }
    } catch { /* Keep the sharpest drawing made. */ }
    drawing = false;
  };
  const observer = new ResizeObserver(([entry]) => {
    if (!shown.isConnected) return;
    const device = entry.devicePixelContentBoxSize?.[0]?.inlineSize ??
      entry.contentRect.width * (globalThis.devicePixelRatio || 1);
    wanted = Math.max(wanted, scaleFor(device));
    void redraw();
  });
  // device-pixel-content-box also reports zoom and screen changes; browsers
  // without it (Safari) report the CSS box, read with the current ratio.
  try { observer.observe(shown, { box: "device-pixel-content-box" }); }
  catch { observer.observe(shown); }
  return shown;
}
