// IB Diploma Mathematics markschemes (Analysis and approaches, Applications and
// interpretation; 2021 syllabus): running text, not a table. A question opens
// with "N.", parts with "(a)" and "(i)"; mark codes sit at the right edge; a
// part ends with "[N marks]" and a question with "Total [N marks]". Label
// positions differ between schemes, so labels are told by their sequence, not
// their column. Registered as ib_maths_markscheme_layout in versions.js;
// entries have the shared scheme-entry shape. Evidence:
// benchmark/ib-development.md.
import { componentSnapshot } from "../../versions.js";

export const isMathsMarkscheme = (metadata) =>
  metadata.type === "ms" && ["MATHX", "MATHY"].includes(metadata.syllabus?.[0]);

const controls = /[\x00-\x08\x0b\x0c\x0e-\x1f]/g;
const romans = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"];
const nextLetter = (letter) => letter ? String.fromCharCode(letter.charCodeAt(0) + 1) : "a";
const nextRoman = (roman) => romans[roman ? romans.indexOf(roman) + 1 : 0];
const furniture = /^(?:– \d+ –|\d{4} ?[–-] ?\d{4}M|Section [AB])$/;
// "[4 marks]", "[1 mark]", "[3marks]"; question totals "Total [5 marks]",
// "[Total: 28 marks]".
const partTotal = /^\[\s*(\d{1,3})\s*marks?\s*\]$/i;
const questionTotal = /^(?:Total\s*\[\s*(\d{1,3})\s*marks?\s*\]|\[\s*Total:?\s*(\d{1,3})\s*marks?\s*\])$/i;

// One page's spans as rows in reading order: spans whose centres lie within
// 3pt share a row. Built-up formulas therefore span several rows.
function pageRows(pageText) {
  const rows = [];
  const spans = Object.values(pageText.lines).flatMap((line) => line.spans)
    .map((span) => ({ text: span.text.replace(controls, ""), box: span.bbox, y: (span.bbox[1] + span.bbox[3]) / 2 }))
    .filter((span) => span.text.trim() && span.y > 60);
  for (const span of spans.sort((a, b) => a.y - b.y || a.box[0] - b.box[0])) {
    const row = rows.find((item) => Math.abs(item.y - span.y) < 3);
    if (row) row.spans.push(span);
    else rows.push({ y: span.y, spans: [span] });
  }
  for (const row of rows) {
    row.spans.sort((a, b) => a.box[0] - b.box[0]);
    row.text = row.spans.reduce((text, span, index) => {
      const gap = index && span.box[0] - row.spans[index - 1].box[2] > 1.5 && !/\s$/.test(text) && !/^\s/.test(span.text);
      return text + (gap ? " " : "") + span.text;
    }, "").replace(/\s+/g, " ").trim();
  }
  return rows;
}

// Leading label tokens of a row: "7." "(a)" "(ii)", possibly in one span with
// the text that follows.
function leadingLabels(text) {
  const match = /^(?:(\d{1,2})\.(?=\s|\(|$))?((?:\s*\([a-z]{1,4}\)(?=\s|\(|$))*)\s*/.exec(text);
  return { number: match[1] ?? null, tokens: [...match[2].matchAll(/\(([a-z]{1,4})\)/g)].map((m) => m[1]),
    rest: text.slice(match[0].length) };
}

// pages: [{ pageText }]. Returns scheme entries for the smallest labelled
// parts. A part total shared by sub-parts ("(a) (i) … (ii) … [5 marks]") is
// given to the last of them, as the question paper does, and recorded on all.
export function readMathsMarkscheme(pages) {
  let entries = [], issues = [], closed = false;
  let question = null, letter = null, roman = null, current = null, group = [], groupStart = 0;
  const label = () => question + (letter ? "(" + letter + ")" : "") + (roman ? "(" + roman + ")" : "");
  const open = (page_index) => {
    current = { printed_label: label(), maximum_marks: null, answer_text: "", guidance_text: null,
      printed_total: null, page_index, pages: [page_index], lines: [] };
    entries.push(current);
    group.push(current);
  };
  const closeGroup = (marks, printed) => {
    if (!group.length) return;
    const last = group.at(-1);
    last.maximum_marks = marks;
    last.printed_total = printed;
    const labels = group.map((entry) => entry.printed_label);
    if (group.length > 1) for (const entry of group) entry.shared_total = { labels, printed };
    group = [];
  };
  pages.forEach(({ pageText }, page_index) => {
    for (const row of pageRows(pageText)) {
      if (furniture.test(row.text)) continue;
      const totalMatch = questionTotal.exec(row.text);
      if (totalMatch && question) {
        const total = Number(totalMatch[1] ?? totalMatch[2]);
        const own = entries.filter((entry) => entry.question === question);
        const marks = () => own.reduce((value, entry) => value + (entry.maximum_marks ?? 0), 0);
        // Parts still open (a question without parts, or a last part with no
        // total of its own) take what the question total leaves.
        if (group.length && total > marks()) closeGroup(total - marks(), row.text);
        group = [];
        const sum = marks();
        if (sum !== total) issues.push({ reason: "Part marks do not add up to the question total", label: question, total, sum });
        closed = true;
        current = null;
        continue;
      }
      const partMatch = partTotal.exec(row.text);
      if (partMatch && current) {
        closeGroup(Number(partMatch[1]), row.text);
        continue;
      }
      const { number, tokens, rest } = leadingLabels(row.text);
      let labelled = false;
      // A question number in sequence; "1." restarts the reading until the
      // first question total, which passes over the numbered instructions.
      if (number && (Number(number) === Number(question ?? 0) + 1 || (number === "1" && !closed))) {
        if (number === "1" && !closed) { entries = []; issues = []; }
        question = number; letter = null; roman = null; group = []; labelled = true;
      }
      for (const token of question ? tokens : []) {
        const asLetter = token === nextLetter(letter);
        const asRoman = letter && token === nextRoman(roman);
        if (!asLetter && !asRoman) break;
        // "(i)" after "(h)": a sub-part unless the letters already have one.
        if (asLetter && (!asRoman || roman)) { letter = token; roman = null; }
        else roman = token;
        labelled = true;
      }
      if (!question) continue;
      if (labelled) {
        // A question's own entry is replaced by its first part when it holds
        // no text yet (the number and "(a)" usually share a row).
        if (current && current.question === question && !current.lines.length && current.printed_label === question) {
          entries.splice(entries.indexOf(current), 1);
          group.splice(group.indexOf(current), 1);
        }
        open(page_index);
        current.question = question;
      } else if (!current) continue;
      const text = labelled ? rest : row.text;
      if (text) current.lines.push(text);
      if (!current.pages.includes(page_index)) current.pages.push(page_index);
    }
  });
  for (const entry of entries) {
    entry.answer_text = entry.lines.join("\n");
    const unresolved = entry.maximum_marks == null && !entry.shared_total ? ["non_scalar_or_missing_mark_allocation"] : [];
    entry.rules = {
      schema_version: 2,
      kind: "marking_group",
      model: "ib_maths",
      allocation_text: entry.printed_total ?? "",
      ...(entry.shared_total ? { shared_total: entry.shared_total } : {}),
      unresolved,
      source: { page_index: entry.page_index, pages: entry.pages, region_coordinates: "unrotated_page", method: "ib_maths_markscheme_text" },
    };
    delete entry.lines;
    delete entry.question;
    delete entry.shared_total;
  }
  if (!entries.length) issues.push({ reason: "No IB mathematics markscheme questions found" });
  if (entries.some((entry) => entry.rules.unresolved.length)) issues.push({ reason: "Some parts have no readable mark total" });
  return { schema_version: 2, variant: "ib_maths_markscheme", route: "ib/scheme",
    components: componentSnapshot("ib_maths_markscheme"), entries, levels: [], page_kinds: [], issues };
}
