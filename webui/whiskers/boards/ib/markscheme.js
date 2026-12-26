// IB Diploma written markschemes (Paper 2, Paper 3 and Paper 1B of Biology,
// Chemistry and Physics): the ruled "Question | Answers | Notes | Total" table,
// one row per smallest sub-part. Registered as the ib_markscheme_layout
// component in versions.js; entries have the shared scheme-entry shape of
// mark-scheme.js. Evidence: benchmark/ib-development.md.
import { componentSnapshot } from "../../versions.js";
import { readTextMarkscheme } from "./maths-markscheme.js";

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
  const heads = spans.filter((span) => span.y > row.bbox[1] && span.y < row.bbox[3]).map((span) => ({ ...span, text: span.text.trim() }));
  // The label's heading varies: "Question", "Q" (Biology P3 N20 HL page 8), a "ti" ligature read
  // as another letter, or none; its number, letter and numeral may each have a cell (Physics P1B
  // M25 TZ2). So the columns are known from the cell headed "Answers" where there is one.
  const answers = heads.find((span) => /^Answers?$/.test(span.text));
  const at = answers ? cells.findIndex((cell) => answers.box[0] >= cell[0] - 1 && answers.box[0] < cell[2]) : -1;
  if (at > 1) cells.splice(1, at - 1);
  if (!(at > 0 || heads.some((span) => span.text === "Question")) || !heads.some((span) => span.text === "Total") ||
    cells.length < 3 || cells.length > 4) return null;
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
// sometimes one span "6. (b) (i)": the printed label 1(b)(ii). Older schemes
// print the number on a question's first row only; later rows read "b",
// "aii", "bi" or "(b)" and continue the previous row's question.
const roman = "(i{1,3}|iv|vi{0,3}|ix|x)";
const romans = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"];
function rowLabel(spans, previous) {
  // A stray guillemet from the answer column: "1.(d)(vii) «" (Chemistry N22).
  const text = [...spans].sort((a, b) => a.box[0] - b.box[0]).map((span) => span.text).join(" ").replace(/[«»]/g, "").trim();
  // Each run of letters is taken whole: free to split it, the pattern tries
  // every way on a long phrase and never ends (Biology HL P3 N20).
  const match = /^([1-9]\d?)\.?((?:\s*\(?[a-z]+(?![a-z])\)?\.?)*)$/.exec(text);
  if (match) return match[1] + [...match[2].matchAll(/\(?([a-z]{1,4})\)?\.?/g)].map((part) => "(" + part[1] + ")").join("");
  const last = /^(\d+)(?:\(([a-z])\))?(?:\(([ivx]+)\))?$/.exec(previous ?? "");
  if (!last) return null;
  const [, question, letter, numeral] = last;
  const bare = text.replace(/\.$/, "").replace(/\s+/g, "");
  // A numeral alone continues the letter: after (a)(i), "ii" is (a)(ii); "i"
  // after (h) without numerals is the letter (i).
  const alone = new RegExp("^\\(?" + roman + "\\)?$").exec(bare);
  const next = numeral ? romans[romans.indexOf(numeral) + 1] : "i";
  if (alone && alone[1] === next && !(alone[1] === "i" && letter === "h" && !numeral))
    return question + (letter ? "(" + letter + ")" : "") + "(" + alone[1] + ")";
  if (alone && alone[1].length > 1) return null;
  const part = new RegExp("^\\(?([a-z])\\)?(?:\\(?" + roman + "\\)?)?$").exec(bare);
  if (part) return question + "(" + part[1] + ")" + (part[2] ? "(" + part[2] + ")" : "");
  return null;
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
    const used = new Set();
    for (const table of tables?.tables ?? []) {
      const header = headerFrame(table, spans);
      frame = header ?? frame;
      if (!frame) continue;
      for (const row of header ? table.rows.slice(1) : table.rows) {
        // A page may report overlapping tables (Design technology P3 M24); a
        // span belongs to the first row that takes it.
        const inside = spans.filter((span) => !used.has(span) && span.y > row.bbox[1] && span.y < row.bbox[3] &&
          span.box[0] >= table.bbox[0] - 2 && span.box[2] <= table.bbox[2] + 2);
        if (!inside.length) continue;
        for (const span of inside) used.add(span);
        const column = { question: [], answers: [], notes: [], total: [] };
        for (const span of inside)
          column[span.box[0] >= frame.total - 1 ? "total" : span.box[0] >= frame.notes - 1 ? "notes"
            : span.box[0] >= frame.answers - 1 ? "answers" : "question"].push(span);
        const label = rowLabel(column.question, current?.printed_label);
        const answer = columnText(column.answers), guidance = columnText(column.notes);
        const printed = columnText(column.total);
        // "2", "[2]", "2 max", "2 Max.", "Max 2".
        const total = /^(?:\[?(\d{1,2})\]?(?:\s*max\.?)?|max\.?\s*(\d{1,2}))$/i.exec(printed.trim());
        const marks = total?.[1] ?? total?.[2];
        // A part split by a page break ("continued …") reprints its label with no
        // mark of its own (Sports science P2 M14 4(c)).
        const continued = label && !marks && label === current?.printed_label && !current.pages.includes(page_index);
        if (label && !continued) {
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
        } else if (current && (continued || !column.question.length) && (answer || guidance || printed)) {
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

// Science markschemes to 2015 print no table (it starts with Sports science
// M14): numbered running text with each part's mark at the right margin, read
// as the text markschemes are. A scheme whose tables are ruled but unread stays
// unread; an answer may hold a small table of its own (Chemistry).
export function readWrittenMarkscheme(pages) {
  const table = readMarkscheme(pages);
  const ruled = pages.filter(({ tables }) => (tables?.tables ?? []).some((item) => item.rows.length > 1 && item.rows[0].cells.length > 2)).length;
  return table.entries.length || ruled > pages.length / 2 ? table : readTextMarkscheme(pages, null, null, true);
}
