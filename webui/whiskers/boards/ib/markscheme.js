// IB Diploma written markschemes (Paper 2, Paper 3 and Paper 1B of Biology,
// Chemistry and Physics): the ruled "Question | Answers | Notes | Total" table,
// one row per smallest sub-part. Registered as the ib_markscheme_layout
// component in versions.js; entries have the shared scheme-entry shape of
// mark-scheme.js. Evidence: benchmark/ib-development.md.
import { componentSnapshot } from "../../versions.js";

// Subjects whose written markschemes use the table (Paper 1 of these is
// multiple choice, read by scheme.js).
const tabular = new Set(["BIOLO", "CHEMI", "PHYSI", "DESTE", "SPEXS"]);
export const isWrittenMarkscheme = (metadata) =>
  metadata.type === "ms" && tabular.has(metadata.syllabus?.[0]) && !/^[HSB]P1A?$/.test(metadata.paper ?? "");

const controls = /[\x00-\x08\x0b\x0c\x0e-\x1f]/g;
const clean = (text) => text.replace(controls, "");

// Column boundaries from the header row's cells: Question, Answers, Notes (not
// in every scheme) and Total. Headings may be centred, so the cell edges, not
// the words, give the columns.
function headerFrame(table, spans) {
  const row = table.rows[0];
  const cells = row.cells.filter(Boolean).sort((a, b) => a[0] - b[0]);
  const words = spans.filter((span) => span.y > row.bbox[1] && span.y < row.bbox[3]).map((span) => span.text.trim());
  if (!words.includes("Question") || !words.includes("Total") || cells.length < 3 || cells.length > 4) return null;
  return {
    answers: cells[1][0],
    notes: cells.length === 4 ? cells[2][0] : cells.at(-1)[0],
    total: cells.at(-1)[0],
  };
}

// Spans of one column, as lines in reading order.
function columnText(spans) {
  const rows = [];
  for (const span of [...spans].sort((a, b) => a.y - b.y || a.box[0] - b.box[0])) {
    const row = rows.find((item) => Math.abs(item.y - span.y) < 3);
    if (row) row.spans.push(span);
    else rows.push({ y: span.y, spans: [span] });
  }
  return rows.map((row) => row.spans.sort((a, b) => a.box[0] - b.box[0]).map((span) => span.text).join("")
    .replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
}

// "1." "(b)" "(ii)", in older schemes "1." "b" "ii" or "1." "c" "i.",
// sometimes one span "6. (b) (i)": the printed label 1(b)(ii).
function rowLabel(spans) {
  const text = [...spans].sort((a, b) => a.box[0] - b.box[0]).map((span) => span.text).join(" ").trim();
  const match = /^([1-9]\d?)\.?((?:\s*\(?[a-z]{1,4}\)?\.?)*)$/.exec(text);
  if (!match) return null;
  return match[1] + [...match[2].matchAll(/\(?([a-z]{1,4})\)?\.?/g)].map((part) => "(" + part[1] + ")").join("");
}

// pages: [{ pageText, tables }]. Each table row is one entry; a row whose
// question cell is empty continues the previous entry (across a page break).
export function readMarkscheme(pages) {
  const entries = [], issues = [];
  let current = null, frame = null;
  pages.forEach(({ pageText, tables }, page_index) => {
    const spans = Object.values(pageText.lines).flatMap((line) => line.spans)
      .filter((span) => clean(span.text).trim())
      .map((span) => ({ text: clean(span.text), box: span.bbox, y: (span.bbox[1] + span.bbox[3]) / 2 }));
    for (const table of tables?.tables ?? []) {
      const header = headerFrame(table, spans);
      frame = header ?? frame;
      if (!frame) continue;
      for (const row of header ? table.rows.slice(1) : table.rows) {
        const inside = spans.filter((span) => span.y > row.bbox[1] && span.y < row.bbox[3] &&
          span.box[0] >= table.bbox[0] - 2 && span.box[2] <= table.bbox[2] + 2);
        if (!inside.length) continue;
        const column = { question: [], answers: [], notes: [], total: [] };
        for (const span of inside)
          column[span.box[0] >= frame.total - 1 ? "total" : span.box[0] >= frame.notes - 1 ? "notes"
            : span.box[0] >= frame.answers - 1 ? "answers" : "question"].push(span);
        const label = rowLabel(column.question);
        const answer = columnText(column.answers), guidance = columnText(column.notes);
        const printed = columnText(column.total);
        const marks = /^\[?(\d{1,2})\]?(?:\s*max)?$/i.exec(printed.trim())?.[1];
        if (label) {
          current = {
            printed_label: label,
            maximum_marks: marks ? Number(marks) : null,
            answer_text: answer,
            guidance_text: guidance || null,
            printed_total: printed || null,
            page_index,
            pages: [page_index],
          };
          entries.push(current);
        } else if (current && !column.question.length && (answer || guidance || printed)) {
          if (answer) current.answer_text = [current.answer_text, answer].filter(Boolean).join("\n");
          if (guidance) current.guidance_text = [current.guidance_text, guidance].filter(Boolean).join("\n");
          if (current.maximum_marks == null && marks) {
            current.maximum_marks = Number(marks);
            current.printed_total = printed;
          }
          if (!current.pages.includes(page_index)) current.pages.push(page_index);
        } else if (column.question.length)
          issues.push({ reason: "Unreadable question label", page_index, text: columnText(column.question) });
      }
    }
  });
  // A guidance page may show a sample row ("4. (b)(ii)", Design technology and
  // Sports science); the answers begin with question 1.
  const first = entries.findIndex((entry) => /^1(?:\(|$)/.test(entry.printed_label));
  if (first > 0) entries.splice(0, first);
  for (const entry of entries) {
    const unresolved = entry.maximum_marks == null ? ["non_scalar_or_missing_mark_allocation"] : [];
    entry.rules = {
      schema_version: 2,
      kind: "marking_group",
      model: "ib_table",
      allocation_text: entry.printed_total ?? "",
      unresolved,
      source: { page_index: entry.page_index, pages: entry.pages, region_coordinates: "unrotated_page", method: "ib_markscheme_table" },
    };
  }
  const seen = new Set();
  for (const entry of entries) {
    if (seen.has(entry.printed_label)) issues.push({ reason: "Repeated question label", label: entry.printed_label });
    seen.add(entry.printed_label);
  }
  if (!entries.length) issues.push({ reason: "No IB markscheme table found" });
  if (entries.some((entry) => entry.rules.unresolved.length))
    issues.push({ reason: "Some rows have no readable total" });
  return { schema_version: 2, variant: "ib_markscheme_table", route: "ib/scheme",
    components: componentSnapshot("ib_markscheme"), entries, levels: [], page_kinds: [], issues };
}
