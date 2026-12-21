// IB Diploma multiple-choice markschemes (Paper 1 of the sciences): the answer
// grid "1. C  16. D  31. C …", read as one choice entry per question. Registered
// as the ib_scheme_layout component in versions.js; the entry shape is the
// shared answer-key shape of mark-scheme.js. Evidence: benchmark/ib-development.md.
import { componentSnapshot } from "../../versions.js";

// Subjects whose Paper 1 (2025: Paper 1A) is multiple choice.
const multipleChoice = new Set(["BIOLO", "CHEMI", "PHYSI", "DESTE", "SPEXS"]);
export const isAnswerKey = (metadata) =>
  metadata.type === "ms" && multipleChoice.has(metadata.syllabus?.[0]) && /^[HSB]P1A?$/.test(metadata.paper ?? "");

const answer = /^[A-D](?:\s*(?:,|or|\/|and)\s*[A-D])*$/;

// pages: [{ pageText }]. A number "12." and the answer printed on its row to
// its right, before the next number; "–" marks a question that does not exist.
export function readAnswerKey(pages) {
  const entries = [], issues = [];
  pages.forEach(({ pageText }, page_index) => {
    const spans = Object.values(pageText.lines).flatMap((line) => line.spans)
      .filter((span) => span.text.trim())
      .map((span) => ({ text: span.text.trim(), box: span.bbox, y: (span.bbox[1] + span.bbox[3]) / 2 }))
      // A corrected answer is painted over the old one (Physics P1 N22 28:
      // "B" over "D"); the later span, in drawing order, is the one shown.
      .filter((span, index, all) => !all.slice(index + 1).some((later) =>
        Math.abs(later.box[0] - span.box[0]) < 2 && Math.abs(later.y - span.y) < 3));
    const numbers = spans.filter((span) => /^[1-9]\d*\.$/.test(span.text));
    for (const number of numbers) {
      const row = spans.filter((span) => Math.abs(span.y - number.y) < 3 && span.box[0] > number.box[2]);
      const next = Math.min(Infinity, ...row.filter((span) => numbers.includes(span)).map((span) => span.box[0]));
      const printed = row.filter((span) => span.box[0] < next && span.box[0] - number.box[2] < 90)
        .sort((a, b) => a.box[0] - b.box[0]).map((span) => span.text).join(" ").trim();
      if (!printed || /^[–-]$/.test(printed)) continue;
      const label = number.text.slice(0, -1);
      if (!answer.test(printed)) {
        issues.push({ reason: `Question ${label}: unreadable answer "${printed}"`, page_index });
        continue;
      }
      entries.push({
        printed_label: label,
        maximum_marks: 1,
        answer_text: printed,
        rules: {
          schema_version: 2, kind: "choice", model: "choice", correct_choice: printed, unresolved: [],
          source: { page_index, region_coordinates: "unrotated_page", method: "ib_answer_grid" },
        },
      });
    }
  });
  entries.sort((a, b) => Number(a.printed_label) - Number(b.printed_label));
  const labels = entries.map((entry) => entry.printed_label);
  if (new Set(labels).size !== labels.length) issues.push({ reason: "A question number appears more than once" });
  return { schema_version: 2, variant: "ib_answer_key", route: "ib/scheme", components: componentSnapshot("ib_scheme"),
    entries, levels: [], page_kinds: [], unassigned: [], issues };
}
