// Mark-scheme debugger input. Schemes are not yet published to the library, so
// the debugger reads the live engine's scheme capture (the same kernel the CLI
// runs) and shapes it like a saved question revision: one part per marking
// group or level scheme, one block per cell piece, regions in unrotated points.
// It is a preview: nothing here is stored, and corrections are downloaded only.
import { openPdfjsEvidence } from "./pdfjs-evidence.js";
import { semanticPreview } from "./whiskers/semantic-preview.js";

export function schemeRevision(scheme, documentId) {
  let nextId = 1;
  const at = (regions = []) => regions.map(({ page, box }) => ({ document: documentId, page, box }));
  const block = (kind, text, regions) => ({ id: nextId++, kind, runs: [{ text: text ?? "" }], regions: at(regions) });
  const parts = scheme.entries.map((entry, index) => {
    const blocks = [];
    if (entry.label_regions?.length) blocks.push(block("question_label", entry.printed_label, entry.label_regions));
    for (const alternative of entry.alternatives ?? []) blocks.push(block("alternative", alternative.text, alternative.regions));
    for (const point of entry.points ?? []) {
      if (point.regions.marks.length) blocks.push(block("mark_code", point.allocation_text, point.regions.marks));
      if (point.regions.answer.length) blocks.push(block("answer", point.answer, point.regions.answer));
      if (point.regions.guidance.length) blocks.push(block("guidance", point.guidance, point.regions.guidance));
    }
    if (entry.total_regions?.length) blocks.push(block("mark_total", String(entry.printed_total), entry.total_regions));
    const max = entry.maximum_marks == null ? "max unknown" : entry.maximum_marks + " marks";
    return { id: "g" + index, path: entry.printed_label ?? "?", label: entry.printed_label, response: entry.model + " · " + max,
      regions: at(entry.regions), blocks, choices: [], parts: [] };
  });
  (scheme.levels ?? []).forEach((levels, index) => {
    const blocks = levels.bands.map((band) =>
      block("level_band", "Level " + band.level + " (" + band.min + "–" + band.max + "): " + band.descriptor, band.regions));
    const regions = levels.bands.flatMap((band) => band.regions);
    parts.push({ id: "l" + index, path: "Levels " + (levels.scope.join(", ") || "p" + (levels.page_index + 1)),
      label: "levels", response: levels.heading, regions: at(regions), blocks, choices: [], parts: [] });
  });
  return {
    revision: "scheme-preview",
    run: { id: "scheme-preview", document_id: documentId, importer_name: "whiskers-js-scheme (live preview)",
      components_json: JSON.stringify(scheme.components ?? {}),
      diagnostics_json: JSON.stringify(scheme.issues ?? []) },
    parts,
    scheme,
  };
}

// Read a scheme PDF with the PDF.js provider and return its debugger revision.
export async function previewSchemeRevision(file, documentId, progress = () => {}) {
  const pdf = await openPdfjsEvidence(new Uint8Array(await file.arrayBuffer()));
  try {
    const model = await semanticPreview(pdf, file.name, progress);
    if (!model.mark_scheme) throw new Error("This document was not read as a mark scheme.");
    return schemeRevision(model.mark_scheme, documentId);
  } finally {
    await pdf.close();
  }
}

// First page holding a marking group for a question label (or its parent).
export function schemePage(revision, label) {
  if (!label) return null;
  const part = revision.parts.find((p) => p.label === label) ??
    revision.parts.find((p) => p.label?.startsWith(label + "(")) ??
    revision.parts.find((p) => label.startsWith((p.label ?? "\u0000") + "("));
  const page = part?.regions[0]?.page;
  return page == null ? null : page + 1;
}
