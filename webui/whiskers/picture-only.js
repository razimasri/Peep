// Whether a PDF is only pictures of pages: scans without any text to read. Every
// page is looked at. A picture cover with text inside, a few scanned pages among
// others, or a file without pictures is not one.
// document: MuPDF.js document. Returns the page count, or 0.
const siteMark = /(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+\.(?:com|net|org|xyz)\S*/gi;
// A page number or a scanner's stamp is not text to read.
const strayCharacters = 20;
export const hasText = (text) => text.replace(siteMark, "").replace(/\s/g, "").length > strayCharacters;
export function pictureOnlyPages(document) {
  const count = document.countPages();
  let pictures = 0;
  for (let index = 0; index < count; index++) {
    const page = document.loadPage(index);
    try {
      const [left, top, right, bottom] = page.getBounds(), text = page.toStructuredText("preserve-images");
      try {
        let covered = 0;
        text.walk({ onImageBlock([x0, y0, x1, y1]) {
          covered += Math.max(0, Math.min(x1, right) - Math.max(x0, left)) * Math.max(0, Math.min(y1, bottom) - Math.max(y0, top));
        } });
        if (hasText(text.asText())) return 0;
        if (covered >= (right - left) * (bottom - top) / 2) pictures++;
      } finally { text.destroy(); }
    } finally { page.destroy(); }
  }
  return pictures ? count : 0;
}
