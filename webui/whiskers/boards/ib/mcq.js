// IB Diploma multiple-choice papers (Paper 1 of the sciences): the IB stages of
// the ib/mcq extractor, registered as the ib_mcq_layout component in
// versions.js. The kernel calls these hooks where Cambridge uses its own
// conventions; choice and block layout are the shared MCQ stages.
// Evidence: benchmark/ib-development.md.

// Page furniture: page number "– 3 –", document number "2224 – 6201",
// "Turn over", the copyright line, and a line of nothing but control glyphs
// (a lone U+0008 in the question margin below the last question). Translated
// papers (M25) print "Bitte umblättern", "Tournez la page", "Véase al dorso".
export const furniture = /^(?:©|(?:Turn over|Bitte umblättern|Tournez la page|Véase al dorso)$|[–-]\s*\d+\s*[–-]$|\d{4}\s*[–-]\s*\d{4}M?$|[\u0000-\u001f]+$)/i;

// Some papers centre the A4 page, trim marks around it, on a larger one (Physics
// P1 Spanish N20: 642 × 889 pt, numbers at 66 pt). Everything moves by half the
// difference, down as well as right.
export { pageShift } from "./written.js";

// Question numbers print as "12." in the margin, 40–46 pt from the page edge.
export function questionMarkers(lines, shift = 0) {
  return Object.values(lines)
    .flatMap((line) => line.spans.filter((span) =>
      span.bbox[0] > 40 + shift && span.bbox[0] < 46 + shift && /^[1-9]\d*\.$/.test(span.text.trim())))
    .sort((a, b) => a.bbox[1] - b.bbox[1]);
}

// Options print as "A." on their own, sometimes followed by a tab or a
// control glyph ("A.\b", U+0008): read them as the bare letter the shared
// choice stage expects. Copies; the page lines are left unchanged.
// An option letter prints at the left of its option, the option to its right
// (a 2 × 2 grid of graphs: "A." beside the y axis of its own graph), so it is
// marked `leads`: choice slots and ownership then follow the letter on the
// left, not the nearest (questionLayout). Bare letters "A" without the full
// stop label positions on one drawing and are not marked.
const bare = (text) => text.replace(/[\s\u0000-\u001f]+/g, "");
export function optionLines(lines) {
  return Object.fromEntries(Object.entries(lines).map(([key, line]) =>
    [key, /^[A-D]\.$/.test(bare(line.text))
      ? { ...line, leads: true, text: bare(line.text)[0], spans: line.spans.map((span) =>
          bare(span.text) ? { ...span, text: bare(span.text)[0] } : span.text.trim() ? { ...span, text: "" } : span) }
      : line]));
}

// Graph axes are labelled with italic symbols: the axis's own symbol at its
// end ("I", "V") and symbolic ticks ("I₀", "2T", "f₀"). An italic symbol beside
// an axis is never a bar chart's category name (mcqChart's symbolLabels).
export const symbolLabels = true;

// The last page ends with a disclaimer and numbered source references; nothing
// from there on belongs to a question. Returns the top of that block. Translated:
// "Quellenangaben:" or "Quellen:", "Avertissement :", "Références :", "Advertencia:", "Referencias:", "Fuentes:".
export function contentEnd(lines) {
  return Math.min(Infinity, ...Object.values(lines)
    .filter((line) => /^(?:Disclaimer|References|Quellen(?:angaben)?|Avertissement|Références|Advertencia|Referencias|Fuentes)\s?:?$/i.test(line.text.trim()))
    .map((line) => line.bbox[1]));
}

export const label = (text) => text.trim().replace(/\.$/, "");

// Text and figures several questions share stand above the first of them, at the
// number's edge, and name them: "Questions 13 and 14 are about an experiment …"
// (Chemistry), "Questions 27–30 relate to the following case study." (every
// Design technology paper), "Las preguntas de la 36 a la 40 están …", "Les
// questions 16 et 17 se rapportent …", "Die Fragen 2 und 3 beziehen …". They run
// to the first question named, sometimes over two or three pages.
const sharedRange = /^(?:[^\d.?]{0,90}\s)?((?:questions?|preguntas?|Fragen)\s+(?:de\s+(?:la\s+)?)?(\d{1,2})(?:\s*,\s*\d{1,2})*\s*(?:,?\s*(?:and|to|et|à|y|a|und|bis)\s+(?:la\s+)?|[-–—]\s*)(\d{1,2}))(?!\d)/i;

// The shared material opening on a page: [{ label, first, last, line }] in
// reading order. The next number below must be the first question named; with
// none below, it must come after the questions already read (`previous`).
export function sharedStems(lines, markers, previous, shift = 0) {
  return Object.values(lines).flatMap((line) => {
    if (Math.abs(line.bbox[0] - 42.5 - shift) > 3) return [];
    const match = sharedRange.exec(line.text.trim());
    if (!match) return [];
    const first = Number(match[2]), last = Number(match[3]);
    const above = markers.filter((marker) => marker.bbox[1] < line.bbox[1]).at(-1),
      below = markers.find((marker) => marker.bbox[1] > line.bbox[1]);
    if (last <= first || last - first > 15) return [];
    if (below ? Number(label(below.text)) !== first : first <= (above ? Number(label(above.text)) : previous)) return [];
    const printed = match[1].replace(/\s+/g, " ");
    return [{ label: printed[0].toUpperCase() + printed.slice(1), first, last, line }];
  }).sort((a, b) => a.line.bbox[1] - b.line.bbox[1]);
}

// In shared material, prose starts at the number's edge; figures, captions,
// source notes and equations are centred or indented.
export const sharedProse = (block, shift = 0) =>
  block.kind === "text" && !block.owner && block.box[0] < 48 + shift;
