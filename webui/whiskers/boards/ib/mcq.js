// IB Diploma multiple-choice papers (Paper 1 of the sciences): the IB stages of
// the ib/mcq extractor, registered as the ib_mcq_layout component in
// versions.js. The kernel calls these hooks where Cambridge uses its own
// conventions; choice and block layout are the shared MCQ stages.
// Evidence: benchmark/ib-development.md.

// Page furniture: page number "– 3 –", document number "2224 – 6201",
// "Turn over" and the copyright line.
export const furniture = /^(?:©|Turn over$|[–-]\s*\d+\s*[–-]$|\d{4}\s*[–-]\s*\d{4}M?$)/i;

// Question numbers print as "12." in the margin, 40–46 pt from the page edge.
export function questionMarkers(lines) {
  return Object.values(lines)
    .flatMap((line) => line.spans.filter((span) =>
      span.bbox[0] > 40 && span.bbox[0] < 46 && /^[1-9]\d*\.$/.test(span.text.trim())))
    .sort((a, b) => a.bbox[1] - b.bbox[1]);
}

// Options print as "A." on their own: read them as the bare letter the shared
// choice stage expects. Copies; the page lines are left unchanged.
export function optionLines(lines) {
  return Object.fromEntries(Object.entries(lines).map(([key, line]) =>
    [key, /^[A-D]\.$/.test(line.text.trim())
      ? { ...line, text: line.text.trim()[0], spans: line.spans.map((span) =>
          span.text.trim() ? { ...span, text: span.text.trim()[0] } : span) }
      : line]));
}

// The last page ends with a disclaimer and numbered source references; nothing
// from there on belongs to a question. Returns the top of that block.
export function contentEnd(lines) {
  return Math.min(Infinity, ...Object.values(lines)
    .filter((line) => /^(?:Disclaimer|References):?$/i.test(line.text.trim()))
    .map((line) => line.bbox[1]));
}

export const label = (text) => text.trim().replace(/\.$/, "");
