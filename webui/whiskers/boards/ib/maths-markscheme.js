// IB Diploma Mathematics markschemes (Analysis and approaches, Applications and
// interpretation; 2021 syllabus; and Mathematics, Mathematical studies and
// Further mathematics to 2021): running text, not a table. A question opens
// with "N.", parts with "(a)" and "(i)"; mark codes sit at the right edge; a
// part ends with "[N marks]" and a question with "Total [N marks]". Label
// positions differ between schemes, so labels are told by their sequence, not
// their column. Registered as ib_maths_markscheme_layout in versions.js;
// entries have the shared scheme-entry shape. Evidence:
// benchmark/ib-development.md.
import { componentSnapshot } from "../../versions.js";
import { parseAllocation, fragmentRows, rowText } from "../../scheme-layout.js";
import { schemeCellRuns } from "../../scheme-notation.js";
import { symbolPrivate } from "../../glyph-names.js";

export const isMathsMarkscheme = (metadata) =>
  metadata.type === "ms" && ["MATHX", "MATHY", "MATHEMATICS", "MATHEMATICALSTUDIES", "FURTHERMATHEMATICS"].includes(metadata.syllabus?.[0]);
// Computer science and Environmental systems and societies lay out their
// markschemes the same way but print each part's mark differently (see
// readTextMarkscheme); registered as ib_text_markscheme_layout. Any other
// subject's markscheme (Digital society, the language subjects, subjects
// identified by their printed name) is read with margin marks.
const textMarks = { COMSC: "award", ENVSO: "margin", BUSMT: "margin", ECONO: "margin", GEOGR: "margin", GLPOL: "margin", HISTX: "margin", PHILO: "margin", PSYCH: "margin", SOCAN: "margin", WLDRE: "margin" };
export const isTextMarkscheme = (metadata) => metadata.type === "ms" && !isMathsMarkscheme(metadata);

const controls = /[\x00-\x08\x0b\x0c\x0e-\x1f]/g;
const romans = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"];
const nextLetter = (letter) => letter ? String.fromCharCode(letter.charCodeAt(0) + 1) : "a";
const nextRoman = (roman) => romans[roman ? romans.indexOf(roman) + 1 : 0];
const furniture = /^(?:– \d+ –|\d{4} ?[–-] ?\d{4}M|Section [AB])$/;
// Headings between the lettered or numbered questions of a science scheme.
const sectionHeading = /^(?:SECTION [A-K]|Section [A-K]|Option [A-K]\s*[–—-].*)$/;
// "[4 marks]", "[1 mark]", "[3marks]"; question totals "Total [5 marks]",
// "[Total: 28 marks]".
const partTotal = /^\[\s*(\d{1,3})\s*marks?\s*\]$/i;
const questionTotal = /^(?:Total\s*\[\s*(\d{1,3})\s*marks?\s*\]|\[\s*Total:?\s*(\d{1,3})\s*marks?\s*\])$/i;

// One page's spans as rows in reading order: spans whose centres lie within
// 3pt share a row. Built-up formulas therefore span several rows.
function readRows(pageText) {
  const rows = [];
  // (Each span remembers its line and place in it: the marking points are read from them.)
  const spans = Object.entries(pageText.lines).flatMap(([line, value]) => value.spans.map((span, index) =>
    ({ text: span.text.replace(controls, ""), box: span.bbox, y: (span.bbox[1] + span.bbox[3]) / 2,
      font: span.font?.replace(/^[A-Z]{6}\+/, "") ?? null, line, index, size: span.size ?? 10, origin: span.origin ?? null })))
    .filter((span) => span.text.trim() && span.y > 60);
  for (const span of spans.sort((a, b) => a.y - b.y || a.box[0] - b.box[0])) {
    const row = rows.find((item) => Math.abs(item.y - span.y) < 3);
    if (row) row.spans.push(span);
    else rows.push({ y: span.y, spans: [span] });
  }
  // A question number set a little off the row of its first part, "1." 3.1pt
  // below "(a) autumn 2008 …" (Biology P2 SL N15), belongs to that row.
  for (const row of rows.filter((item) => item.spans.length <= 2 && /^[A-K]?\d{1,2}\.$/.test(item.spans.map((span) => span.text).join("").trim()))) {
    const part = rows.find((item) => item !== row && Math.abs(item.y - row.y) < 4 && item.spans.some((span) => /^\s*\([a-z]\)/.test(span.text)));
    if (part) part.spans.push(...rows.splice(rows.indexOf(row), 1)[0].spans);
  }
  for (const row of rows) {
    row.spans.sort((a, b) => a.box[0] - b.box[0]);
    // A label printed without its opening bracket, alone in its span: "c)".
    const lone = /^\s*([a-z]{1,4})\)\s*$/.exec(row.spans[0].text);
    if (lone) row.spans[0] = { ...row.spans[0], text: "(" + lone[1] + ")" };
    row.width = pageText.width;
    row.text = row.spans.reduce((text, span, index) => {
      const gap = index && span.box[0] - row.spans[index - 1].box[2] > 1.5 && !/\s$/.test(text) && !/^\s/.test(span.text);
      return text + (gap ? " " : "") + span.text;
    }, "").replace(/\s+/g, " ").trim();
  }
  return rows;
}

// Leading label tokens of a row: "7." ("7)", History P3 Europe M25) "(a)"
// "(ii)", possibly in one span with
// the text that follows; "(c)." with a full stop, "(c)Award" without a space.
// Sub-parts answered together are joined: "(a) (i)&(ii)" (AI HL P1 M24 15).
// Papers to May 2013 letter their questions by section or option: "A1." "B2."
// (Physics P2, science P3), read only where asked for.
function leadingLabels(text, lettered) {
  const match = /^(?:([A-K]?\d{1,2})[.)](?=\s|\(|$))?((?:\s*(?:(?:&|and)\s*)?\([a-z]{1,4}\)\.?(?=\s|\(|$|[A-Z]|&))*)\s*/.exec(!lettered && /^[A-K]/.test(text) ? "" : text);
  const found = [...match[2].matchAll(/(&|and)?\s*\(([a-z]{1,4})\)/g)];
  return { number: match[1] ?? null, tokens: found.map((m) => m[2]), joined: found.map((m) => !!m[1]),
    rest: text.slice(match[0].length) };
}

// A part's mark as Environmental systems prints it: "[4]" ("[2 max]" in 2021)
// at the right margin of the reprinted question; as Computer science prints it: the first
// "Award [2 max]", "Award max [4].", "Award [5] max" or "Award up to [2 max]"
// after the label.
// The mark is the row's last span, at the right margin or, after a restated
// question set in a narrower column, clear of its text (Economics P2 N24 2(c):
// "[4]" at 411 pt, 41 pt after the text). A point credited inside an answer,
// "… water [1]", follows its text directly.
const marginSpan = (row) => {
  const last = row.spans.at(-1), previous = row.spans.at(-2);
  return last.box[0] > row.width * 0.8 ||
    (last.box[0] > row.width * 0.5 && previous && last.box[0] - previous.box[2] >= 12);
};
// Language acquisition markschemes are ruled tables whose last column holds
// each answer's mark as a bare number (English B P2 M25: "1" under "Marks").
// The header is printed in the scheme's language ("Points", "Punkte", "分数"),
// so it is told by its shape: four or more cells 30 pt apart, no digits, the
// last a single word at the right edge. That cell's edges give the column.
function markColumnOf(row) {
  const cells = [];
  for (const span of row.spans) {
    const cell = cells.at(-1);
    if (cell && span.box[0] - cell.box[2] < 8) cell.box = [cell.box[0], cell.box[1], span.box[2], cell.box[3]], cell.text += span.text;
    else cells.push({ box: [...span.box], text: span.text });
  }
  const last = cells.at(-1);
  if (cells.length < 4 || /\d/.test(row.text) || !/^\S+$/.test(last.text.trim()) || last.box[0] < row.width * 0.85 ||
    cells.some((cell, index) => index && cell.box[0] - cells[index - 1].box[2] < 30)) return null;
  return [last.box[0] - 12, last.box[2] + 12];
}
const inColumn = (span, column) => /^\d{1,2}$/.test(span.text.trim()) && (span.box[0] + span.box[2]) / 2 > column[0] && (span.box[0] + span.box[2]) / 2 < column[1];
// Geography prints a two-point part as "[2+2]" (P2 M25): the mark is the sum.
// To 2015 most subjects print "[6 marks]", and "[3×2 marks]" for three points of
// two (Geography P1).
const marginMark = /\s*\[(\d{1,2}(?:\s*[+×]\s*\d{1,2})*)(?:\s*marks?)?(?:\s*max)?\]$/i;
// Computer science to 2015 ends a part with "[3 marks]" or "[3]" at the margin.
const endMark = /\s*\[(\d{1,2})(?:\s*marks?)?\]$/i;
// Language P1 schemes to 2015 say "One mark is allocated per question unless
// otherwise indicated." and print the others in the paper's language: "[3
// puntos]", "[2 poin]". Each text ends with its total, "TEXTO B: [11 puntos]".
const oneMarkEach = /^\W*One mark is allocated per question unless otherwise indicated/i;
const languageMark = /\s*\[\s*(\d{1,2})\s*[\p{L}\p{M}.]*\s*\]$/u;
const textTotal = /^.{0,60}?[:：]\s*\[\s*(\d{1,2})\s*[\p{L}\p{M}.]*\s*\]$/u;
const sum = (value) => value.split("+").reduce((total, item) => total + item.split("×").reduce((product, factor) => product * Number(factor), 1), 0);
const awardMark = /\bAward\s+(?:up\s*to\s+)?(?:\[(\d{1,2})\s*max\.?\]|max\s*\[(\d{1,2})\]|\[(\d{1,2})\]\s*max\b)/i;
// The question number after this one: "3" after "2", "A3" after "A2", and "B1"
// after any question of an earlier letter.
const follows = (number, question) => {
  const [, letter, value] = /^([A-K]?)(\d+)$/.exec(number), [, last, previous] = /^([A-K]?)(\d+)$/.exec(question ?? "0");
  return letter === last || !question ? Number(value) === Number(previous) + 1 : !!last && letter > last && value === "1";
};

// pages: [{ pageText }]. Returns scheme entries for the smallest labelled
// parts. marks: "totals" (Mathematics) — a part ends with "[N marks]", and a
// total shared by sub-parts ("(a) (i) … (ii) … [5 marks]") is given to the
// last of them, as the question paper does, and recorded on all. A total
// closes only parts of its own letter: a letter printed without one (AA HL P2
// N22 7(a)) takes what the question total leaves. "margin" or
// "award" — each part prints its own mark.
// lettered: questions may be numbered "A1" (legacy science schemes).
function readLabelled(pages, marks, zone = null, lettered = false, pageRows = readRows) {
  let entries = [], issues = [], closed = false, markColumn = null, skipping = false, styles = [];
  let question = null, letter = null, roman = null, current = null, group = [], pending = [], groupStart = 0, letterX = null, first = null, question_rows = null;
  // Rows that are a part's or a question's printed total: read, and in no answer.
  // `strays`: rows read after a question's total and before the next label.
  let totals = [], strays = [];
  const single = marks === "margin" && pages.some(({ pageText }) => Object.values(pageText.lines).some((line) => oneMarkEach.test(line.text.trim())));
  let textStart = 0, division = 0, carried = null;
  const divisions = [];
  const label = () => question + (division ? " Part " + division : "") + (letter ? "(" + letter + ")" : "") + (roman ? "(" + roman + ")" : "");
  const open = (page_index) => {
    current = { printed_label: label(), maximum_marks: null, answer_text: "", guidance_text: null,
      printed_total: null, page_index, pages: [page_index], lines: [], rows: [], letter };
    if (group.some((entry) => entry.letter && entry.letter !== letter)) {
      pending.push(...group.filter((entry) => entry.letter));
      group = group.filter((entry) => !entry.letter);
    }
    entries.push(current);
    group.push(current);
  };
  // "B1. Part 1 Impulse and momentum", then "Part 2 Nuclear fusion" (Physics P2
  // to 2015): to May 2013 each part of the question starts its labels again at
  // (a), later they run on ("7. Part 2 (d)"). They are given within the part,
  // "B1 Part 2(a)", as the question paper's. Its title is no answer.
  const divide = (value) => {
    division = value;
    carried = letter; letter = null; roman = null; group = []; pending = []; letterX = null;
    current = null;
    divisions.push(label());
  };
  const openPart = (page_index) => {
    // A question's own entry is replaced by its first part when it holds
    // no text yet (the number and "(a)" usually share a row).
    if (current && current.question === question && !current.lines.length && current.printed_label === question + (typeof division === "string" ? " Part " + division : "")) {
      entries.splice(entries.indexOf(current), 1);
      group.splice(group.indexOf(current), 1);
    }
    open(page_index);
    current.question = question;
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
  // ITGS P2 booklets head each question with its criterion and mark, "Criterion D —
  // One possible solution … [8]": the mark is that question's, not the last part's.
  let criterionMark = null;
  const criterionMarks = new Map();
  pages.forEach(({ pageText }, page_index) => {
    for (const row of pageRows(pageText)) {
      const criterion = marks === "margin" && /^Criterion [A-Z] [—–-].*\[(\d{1,2})(?: marks)?\]$/.exec(row.text);
      if (criterion) { criterionMark = [Number(criterion[1]), "[" + criterion[1] + "]"]; current = null; group = []; continue; }
      if (furniture.test(row.text) || (lettered && sectionHeading.test(row.text))) continue;
      const column = marks === "margin" && markColumnOf(row);
      if (column) { markColumn = column; continue; }
      const totalMatch = marks === "totals" && questionTotal.exec(row.text);
      if (totalMatch && question) {
        const total = Number(totalMatch[1] ?? totalMatch[2]);
        const own = entries.filter((entry) => entry.question === question);
        const marks = () => own.reduce((value, entry) => value + (entry.maximum_marks ?? 0), 0);
        // Parts still open (a question without parts, or a last part with no
        // total of its own) take what the question total leaves.
        if (group.length && total > marks()) closeGroup(total - marks(), row.text);
        else if (pending.length === 1 && total > marks()) {
          pending[0].maximum_marks = total - marks();
          pending[0].printed_total = row.text;
        }
        group = []; pending = [];
        // A lone "(a)" is the question itself (AA HL P1 M21 TZ2 2).
        if (own.length === 1 && own[0].printed_label === question + "(a)") own[0].printed_label = question;
        const sum = marks();
        if (sum !== total) issues.push({ reason: "Part marks do not add up to the question total", label: question, total, sum });
        closed = true;
        current = null;
        totals.push({ page_index, row });
        continue;
      }
      // Latin P2 to 2015 marks its parts in the text and ends each question with
      // its total alone on a row, "[10 marks]" or "Total [10 marks]": with other
      // parts before it and none marked, that is not the last part's mark.
      if (marks === "margin" && !single && current?.letter && (partTotal.test(row.text) || questionTotal.test(row.text))) {
        const others = entries.filter((entry) => entry.question === question && entry !== current && entry.letter && entry.letter !== current.letter);
        if (others.length && others.every((entry) => entry.maximum_marks == null) && current.maximum_marks == null) {
          closed = true;
          current = null;
          continue;
        }
      }
      const partMatch = marks === "totals" && partTotal.exec(row.text);
      if (partMatch && current) {
        closeGroup(Number(partMatch[1]), row.text);
        current.closed_at = current.rows.length;
        totals.push({ page_index, row });
        continue;
      }
      // History P3 M25 prints one scheme for all three zones; a question set in
      // some zones only is tagged after its number: "11 TZ1.", "11 TZ2 & 3.",
      // "27 TZ1 & 2.", "33 TZ1 & TZ2.", "19. TZ2 & 3.". Another zone's question is
      // passed over up to the next question; this zone's reads as "11.".
      const tag = /^(\d{1,2})\.?\s*TZ\s*(\d(?:\s*&\s*(?:TZ\s*)?\d)*)\.\s*/.exec(row.text);
      if (tag && zone && !tag[2].match(/\d/g).includes(zone)) { skipping = true; continue; }
      // A text's total is checked against its questions; when they differ, the
      // assumed single marks are not kept.
      const total = single && question && textTotal.exec(row.text);
      if (total) {
        const own = entries.slice(textStart);
        const sum = own.reduce((value, entry) => value + (entry.maximum_marks ?? 1), 0);
        // With no questions since the last total, it is a section's or the paper's.
        if (own.length && sum !== Number(total[1])) {
          issues.push({ reason: "Question marks do not add up to the text total", label: own.map((entry) => entry.printed_label).join(", "), total: Number(total[1]), sum });
          for (const entry of own) entry.disputed = entry.maximum_marks == null;
        }
        textStart = entries.length;
        current = null;
        continue;
      }
      const { number, tokens: found, joined, rest } = leadingLabels(tag ? tag[1] + ". " + row.text.slice(tag[0].length) : row.text, lettered);
      // Where every question has one mark, "(a)" lists the answer's points.
      const tokens = single ? [] : found;
      // The question's number may be printed again: "B1. Part 2" (SL TZ1 M10).
      const heading = lettered && question && (!number || number === question) && /bold/i.test(row.spans[0].font ?? "") &&
        /^Part ([1-9])\b/.exec(number ? rest : row.text);
      // Mathematics to 2013: "2. Part A", then "Part B", each lettered from (a).
      const task = marks === "totals" && question && !number && /bold/i.test(row.spans[0].font ?? "") && /^Part ([A-D])$/.exec(row.text.trim());
      if (task && (division ? task[1].charCodeAt(0) === division.charCodeAt(0) + 1 : task[1] === "A" && !letter)) {
        divide(task[1]);
        openPart(page_index);
        continue;
      }
      if (heading && Number(heading[1]) === division + 1 && (division || !letter)) {
        divide(Number(heading[1]));
        continue;
      }
      let labelled = false;
      // A question number in sequence; "1." restarts the reading until the
      // first question total, which passes over the numbered instructions.
      // Question numbers share question 1's font or left edge: a numbered list
      // in the answer ("2. Zero Hunger", Economics P2 N24) has neither. Either
      // alone varies (History P1 M24 edges; AI SL P2 TZ2 4 not bold).
      const { font, box } = row.spans[0];
      // An instruction may end in a mark ("Section B [20 marks]"); "1. (a)" still
      // opens the questions when no part has been read (Biology P2 N15).
      const restart = /^[A-K]?1$/.test(number ?? "") && (!closed || (tokens[0] === "a" && !entries.some((entry) => entry.letter)));
      // A zone-tagged number is a question wherever it stands; it is set in
      // the body font at the margin (History P3 M25 from 11), which then also
      // marks the untagged numbers among them ("13.").
      const aligned = !first || !!tag || [first, ...styles].some((style) => font === style.font || Math.abs(box[0] - style.x) < 2);
      // A tagged number may follow a gap: History P3 the Americas M25 has no
      // question 32 for TZ3 ("32 TZ1.", "32 TZ2.", then "33 TZ3.").
      const ahead = tag && question && Number(number) > Number(question) + 1;
      if (number && (restart || ahead || (follows(number, question) && aligned))) {
        if (restart) { strays.push(...entries.flatMap((entry) => entry.rows.map((value) => ({ ...value, labelled: false })))); entries = []; issues = []; totals = []; divisions.length = 0; first = { font, x: box[0] }; styles = []; }
        if (ahead) for (let missing = Number(question) + 1; missing < Number(number); missing++)
          issues.push({ reason: "Question missing from the scheme", label: String(missing) });
        if (tag) styles.push({ font, x: box[0] });
        question = number; letter = null; roman = null; group = []; pending = []; division = 0; carried = null; labelled = true;
        if (criterionMark) criterionMarks.set(question, criterionMark);
        criterionMark = null;
        if (lettered && /^Part 1\b/.test(rest)) {
          divide(1);
          continue;
        }
        if (marks === "totals" && /^Part A$/.test(rest.trim())) {
          divide("A");
          openPart(page_index);
          continue;
        }
      }
      if (labelled) skipping = false;
      else if (skipping) continue;
      for (const [index, token] of (question ? tokens : []).entries()) {
        // The letter restated before its next sub-part: "(b) (ii)".
        if (token === letter && roman && tokens[index + 1] === nextRoman(roman)) continue;
        const asLetter = token === nextLetter(letter) || (!letter && carried && token === nextLetter(carried));
        const asRoman = letter && token === nextRoman(roman);
        if (!asLetter && !asRoman) break;
        // The first of joined sub-parts gets its own entry; the printed total
        // is then shared.
        if (joined[index] && labelled) openPart(page_index);
        // "(i)" after "(h)": the letter when printed in the letters' column
        // (AI SL P2 N22), a sub-part when indented; otherwise a sub-part
        // unless the letters already have one.
        const x = row.spans.find((span) => span.text.includes("(" + token + ")"))?.box[0];
        const column = asLetter && asRoman && !roman && x != null && letterX != null ? Math.abs(x - letterX) < 6 : null;
        if (column ?? (asLetter && (!asRoman || roman))) { letter = token; roman = null; letterX = x ?? letterX; }
        else roman = token;
        labelled = true;
      }
      if (!question) { strays.push({ page_index, row, text: row.text, labelled: false }); continue; }
      if (labelled) openPart(page_index);
      else if (!current) { strays.push({ page_index, row, text: row.text, labelled: false }); continue; }
      let text = labelled ? (single && found.length ? row.text.slice(row.text.indexOf("(")) : rest) : row.text;
      // The restated question is the paragraph the label opens; a mark ending
      // one of its rows is the part's (Business management P1 M25 6: "…
      // (line 21). [6]"). The answer starts after a paragraph gap.
      if (labelled) question_rows = { y: row.y, open: true };
      else if (question_rows) question_rows = { y: row.y, open: question_rows.open && row.y - question_rows.y < 18 };
      // Not after a heading: "(b) Keystone species: [1 max]" starts an answer
      // that awards its points (ESS P1 M22).
      const margin = marks === "margin" && (marginMark.exec(text) ?? (single ? languageMark.exec(text) : null));
      const cell = marks === "margin" && markColumn && inColumn(row.spans.at(-1), markColumn) && /\s*(\d{1,2})\s*$/.exec(text);
      const own = marks === "margin" ? (margin && (marginSpan(row) || (question_rows?.open && !/:$/.test(text.slice(0, margin.index).trim()))) && margin) || cell
        : marks === "award" ? (marginSpan(row) ? endMark.exec(text) : null) ?? awardMark.exec(text) : null;
      // A part marked in stages prints each stage's mark, then its own: "[2 max]"
      // … "[2 max] [6 max]" (Biology P3 M14 12), "[3 max]" … "[9]" (Design
      // technology). In a science scheme, and where Computer science ends a part
      // after "Award up to [2 max]", the last one is the part's.
      const ending = marks === "award" ? own && endMark.test(own[0]) : lettered;
      if (own && (current.maximum_marks == null || ending)) {
        if (current.staged) current.lines[current.staged.line] += current.staged.text;
        current.maximum_marks = sum(own[1] ?? own[2] ?? own[3]);
        current.printed_total = own[0].trim();
        closed = true;
        if (marks === "margin" || ending) {
          text = text.slice(0, own.index);
          current.staged = text ? { line: current.lines.length, text: own[0] } : null;
        }
      }
      if (text) current.lines.push(text), current.rows.push({ page_index, row, text, labelled });
      if (!current.pages.includes(page_index)) current.pages.push(page_index);
    }
  });
  for (const [question, [value, printed]] of criterionMarks) {
    const own = entries.filter((entry) => entry.question === question);
    if (own.some((entry) => entry.maximum_marks != null)) continue;
    group = own;
    closeGroup(value, printed);
  }
  for (const name of divisions) if (!entries.some((entry) => entry.printed_label === name || entry.printed_label.startsWith(name + "(")))
    issues.push({ reason: "No labelled answers under the question's part", label: name });
  // In a table, a lone "(a)" opens the answer: an optional article, "2. (a)
  // unique perspective" (English B P2 TZ1 HL M25), not a part.
  if (markColumn) for (const entry of entries) {
    const question = entry.printed_label.replace(/\(.*$/, "");
    if (entry.printed_label === question + "(a)" && !entries.some((other) => other !== entry && other.printed_label.startsWith(question) && /^(?:\(|$)/.test(other.printed_label.slice(question.length)))) {
      entry.printed_label = question;
      entry.lines[0] = "(a) " + (entry.lines[0] ?? "");
    }
  }
  for (const entry of single ? entries : []) {
    if (entry.maximum_marks == null && !entry.disputed) {
      entry.maximum_marks = 1;
      entry.printed_total = "One mark per question";
    }
    delete entry.disputed;
  }
  return { entries, issues, totals, strays };
}

// Mathematical studies (MATSD) to 2015: "QUESTION 1" heads a question to 2013, as in
// Mathematics SL of 2010;
// "[3 marks]" ends the part's last row instead of standing alone. Paper 1 then
// prints "(C2)", the part's marks, after each part and the question's total as
// "[6 marks]" without "Total". Its rows are given as the later schemes print them.
function studiesRows(pages, subject) {
  const ending = /\s*\[\s*(\d{1,2})\s*marks?\s*\]$/i, code = /\(C\s*(\d{1,2})\s*\)?$/;
  const rows = pages.flatMap(({ pageText }) => readRows(pageText));
  if (subject !== "MATHEMATICALSTUDIES" && !rows.some((row) => /^QUESTION\s+1$/.test(row.text))) return undefined;
  const coded = rows.some((row) => code.test(row.text)) && !rows.some((row) => questionTotal.test(row.text));
  return (pageText) => readRows(pageText).flatMap((row) => {
    // Part of a formula or "Units are required in parts (a), (c) and (g)." may share the row.
    const heading = /^QUESTION\s+(\d{1,2})(?=\D|$)\.?\s*(.*)$/.exec(row.text);
    if (heading) return [{ ...row, text: heading[1] + "." }, ...(heading[2] ? [{ ...row, text: heading[2] }] : [])];
    if (questionTotal.test(row.text)) return [row];
    const own = ending.exec(row.text), body = own ? row.text.slice(0, own.index) : row.text;
    const part = coded && code.exec(body);
    return [
      ...(body ? [{ ...row, text: body }] : []),
      ...(part ? [{ ...row, text: "[" + part[1] + " marks]" }] : []),
      ...(own ? [{ ...row, text: (coded ? "Total " : "") + "[" + own[1] + " marks]" }] : []),
    ];
  });
}

// Mathematics (MATHX, MATHY, and MATHEMATICS to 2021).
export function readMathsMarkscheme(pages, subject = null) {
  const { entries, issues, totals, strays } = readLabelled(pages, "totals", null, false, studiesRows(pages, subject));
  const unassigned = markingPoints(pages, entries, totals, strays);
  return { ...finish(entries, issues, "ib_maths", "ib_maths_markscheme", "IB mathematics markscheme questions"), unassigned };
}

// Marking points of the mathematics schemes, in the shape of the ruled-table
// schemes' (scheme-layout.js readSchemeLayout): a point is the print from one
// mark code to the next, the code ("M1", "(A1)(ft)", "A1 N2", "AG") being its
// `allocation_text`. The codes stand at the right of the row that earns them,
// clear of its text. A row set just under a coded row is the lower half of
// its built formula and stays with it. A "Note:" and the rows printed on under
// it (inside its drawn box, or at line spacing where it has none) are the
// `guidance` of the point above; before a part's first code, of the point it
// stands in. "METHOD 1", "EITHER", "OR", "THEN" are `alternatives`, counted on
// each point as in the table schemes. The runs come from the scheme notation
// reader (scheme-notation.js) over the point's own spans; a point whose spans
// cannot be told from its label or code keeps its plain text as its runs. The
// entry's label, mark and plain text are not touched: there the raised half of
// a part's first formula (a numerator, a power, the top of a bracket) stands
// under the part before, being printed above the label's row, or is left out
// after a question's total; the points give it to the part it is printed in.
// "continued…" and "Question 2 continued" are in no point. Returns the lines
// of each page that no point, heading, label or total holds.
// Pieces of a tall bracket (Symbol's private-use codes and their Unicode forms): its top and its foot.
const bracketTops = /[\uf0e6\uf0f6\uf0e9\uf0f9\uf0ec\uf0fc\u239b\u239e\u23a1\u23a4\u23a7\u23ab]/g, bracketFeet = /[\uf0e8\uf0f8\uf0eb\uf0fb\uf0ee\uf0fe\u239d\u23a0\u23a3\u23a6\u23a9\u23ad]/g;
const carriedOver = /^(?:continued\s*(?:…|\.{2,})?|Question\s+\d{1,2}\s+continued\.?|SECTION [AB])$/i;
const markCode = /^(?:\(?(?:[MARNGC]\d|AG|ft|AP|UP|FP)\)?\s*)+$/;
const labelSpan = /^(?:[A-K]?\d{1,2}[.)]|(?:\(?[a-z]{1,4}\)\.?|&|and|\s)+)$/;
const methodHeading = /^(?:(?:METHOD|Method)\s*\d+(?:\s*\(.*\))?|EITHER|OR|THEN|AND)\s*:?$/;
const noteStart = /^Notes?\s*:/;
const spanText = (spans) => spans.reduce((text, span, index) => {
  const gap = index && span.box[0] - spans[index - 1].box[2] > 1.5 && !/\s$/.test(text) && !/^\s/.test(span.text);
  return text + (gap ? " " : "") + span.text;
}, "").replace(/\s+/g, " ").trim();
const tight = (text) => text.replace(/\s+/g, "");
function rowPieces({ row, text, labelled }) {
  let spans = row.spans.slice(), total = [], marks = [], labels = [];
  // "[3 marks]" ending a part's last row (Mathematical studies to 2015).
  for (let k = 1; k <= Math.min(4, spans.length - 1); k++) if (/^(?:Total\s*)?\[\s*\d{1,3}\s*marks?\s*\]$/i.test(spanText(spans.slice(-k)))) {
    total = spans.splice(-k);
    break;
  }
  let code = "";
  for (let k = Math.min(8, spans.length); k >= 1; k--) {
    const tail = spans.slice(-k), before = spans.at(-k - 1), printed = spanText(tail);
    if (!markCode.test(printed) || tail[0].box[0] < 0.45 * row.width || (before && tail[0].box[0] - before.box[2] < 6)) continue;
    if (!tight(text).endsWith(tight(printed))) break;
    code = printed;
    marks = spans.splice(-k);
    break;
  }
  if (labelled) while (spans.length && labelSpan.test(spans[0].text.trim())) labels.push(spans.shift());
  // The row's own text without its code, as the entry's plain text has it.
  let answer = text;
  if (code) {
    let at = text.length;
    for (let left = tight(code).length; left > 0 && at > 0; at--) if (text[at - 1].trim()) left--;
    answer = text.slice(0, at).trimEnd();
  }
  return { spans, total, marks, labels, code, answer, sure: tight(spanText(spans)) === tight(answer) };
}
function markingPoints(pages, entries, totals, strays) {
  const upright = pages.every(({ pageText }) => !(pageText.rotation % 360));
  const cellRuns = upright ? schemeCellRuns(pages) : null;
  const owned = new Set(), own = (page, spans) => { for (const span of spans) owned.add(page + ":" + span.line + ":" + span.index); };
  for (const { page_index, row } of totals) own(page_index, row.spans);
  // Drawn boxes of a page: a note's frame is a stroked rectangle or four thin rules.
  const frames = new Map();
  const framesOf = (index) => {
    if (frames.has(index)) return frames.get(index);
    const boxes = (pages[index].paths ?? []).map((path) => path.visibleBox ?? path.bbox).filter(Boolean);
    // (A filled box is a line's background, no frame.)
    const whole = (pages[index].paths ?? []).filter((path) => path.paint === "stroke").map((path) => path.visibleBox ?? path.bbox)
      .filter((box) => box && box[2] - box[0] > 100 && box[3] - box[1] > 10 && box[3] - box[1] < 400);
    const rules = boxes.filter((box) => box[2] - box[0] > 100 && box[3] - box[1] <= 1.5).sort((a, b) => a[1] - b[1]);
    return frames.set(index, { whole, rules }).get(index);
  };
  const frameAt = (index, span) => {
    const { whole, rules } = framesOf(index), x = span.box[0], y = (span.box[1] + span.box[3]) / 2;
    const across = rules.filter((box) => box[0] - 2 < x && x < box[2]);
    const top = across.filter((box) => box[1] < y && y - box[1] < 20).at(-1), bottom = top && across.find((box) => box[1] > y && Math.abs(box[0] - top[0]) < 2 && Math.abs(box[2] - top[2]) < 2);
    if (top && bottom) return [top[1], bottom[3]];
    const inside = whole.filter((box) => box[0] < x && x < box[2] && box[1] < y && y < box[3]).sort((a, b) => (a[3] - a[1]) - (b[3] - b[1]))[0];
    return inside ? [inside[1], inside[3]] : null;
  };
  // A fraction's drawn bar between two heights of a page, over or under this row's print.
  const barsOf = new Map();
  const bars = (index) => {
    if (barsOf.has(index)) return barsOf.get(index);
    const boxes = (pages[index].paths ?? []).map((path) => path.visibleBox ?? path.bbox).filter(Boolean);
    const uprights = boxes.filter((box) => box[2] - box[0] <= 1.5 && box[3] - box[1] >= 3);
    // (A rule with an upright at its end is an edge of a note's frame, no fraction bar.)
    return barsOf.set(index, boxes.filter((box) => box[3] - box[1] <= 1.5 && box[2] - box[0] > 2 && box[2] - box[0] < 250 &&
      !uprights.some((side) => (Math.abs(side[0] - box[0]) < 2 || Math.abs(side[2] - box[2]) < 2) && side[1] < box[3] + 2 && side[3] > box[1] - 2))).get(index);
  };
  const barred = (index, top, bottom, row) => {
    const left = Math.min(...row.spans.map((span) => span.box[0])), right = Math.max(...row.spans.map((span) => span.box[2]));
    return bars(index).some((box) => (box[1] + box[3]) / 2 > top && (box[1] + box[3]) / 2 < bottom &&
      (((box[0] + box[2]) / 2 > left - 3 && (box[0] + box[2]) / 2 < right + 3) || ((left + right) / 2 > box[0] && (left + right) / 2 < box[2])));
  };
  const item = (page, first) => (span) => {
    const shift = 10000 * (page - first), raw = span.box;
    return { line: span.line, span: span.index, page, text: (pages[page].pageText.lines[span.line].spans[span.index].decoded_text ?? span.text).replace(/\s+/g, " "),
      raw, box: [raw[0], raw[1] + shift, raw[2], raw[3] + shift], size: span.size, bold: /bold|black|heavy/i.test(span.font ?? ""),
      ...(span.origin ? { drop: raw[3] - span.origin[1] } : {}) };
  };
  const union = (boxes) => boxes.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
  const regions = (items) => [...new Set(items.map((value) => value.page))].map((page) => ({ page, box: union(items.filter((value) => value.page === page).map((value) => value.raw)) }));
  // The rows of each part: its own, less those printed over the next label's row, plus those over its own.
  const height = (row) => Math.max(...row.spans.map((span) => span.size));
  const rowsOf = entries.map((entry) => entry.rows.filter((line) => !carriedOver.test(line.text)));
  entries.forEach((entry, at) => {
    const head = entry.rows[0];
    if (!head?.labelled) return;
    const reach = 2.5 * height(head.row), over = (line) => line.page_index === head.page_index && line.row.y < head.row.y && head.row.y - line.row.y < reach;
    // (Each such row stands within a line's height of the one under it; a note is no part of a formula.)
    const before = at ? rowsOf[at - 1] : [], closed = at ? entries[at - 1].closed_at : null, moved = [];
    const part = (line) => over(line) && (moved[0] ?? head).row.y - line.row.y < height(head.row) && !noteStart.test(line.text) && !carriedOver.test(line.text);
    while (before.length && before.at(-1) !== head && part(before.at(-1)) && !rowPieces(before.at(-1)).code &&
      (closed == null || entries[at - 1].rows.indexOf(before.at(-1)) >= closed)) moved.unshift(before.pop());
    if (!moved.length) for (const line of strays.filter(over).reverse()) if (part(line)) moved.unshift(line);
    rowsOf[at] = [...moved, ...rowsOf[at]];
  });
  entries.forEach((entry, at) => {
    const first = Math.min(entry.page_index, ...rowsOf[at].map((line) => line.page_index)), points = [], alternatives = [], labelItems = [];
    let open = null, last = null, note = null;
    const start = () => {
      open = { answer: [], guidance: [], marks: [], lines: [], notes: [], code: "", sure: true, alternative: alternatives.length, tall: 0, under: 0 };
      points.push(open);
      return open;
    };
    // Small print set just over the next row (powers, upper limits), and signs of another font set
    // a little higher than their row's letters, go where that row goes.
    let held = { items: [], lines: [], sure: true };
    for (const [index, line] of rowsOf[at].entries()) {
      const pieces = rowPieces(line), page = line.page_index, toItems = item(page, first), y = line.row.y + 10000 * (page - first),
        size = height(line.row), items = [...held.items, ...pieces.spans.map(toItems)], next = rowsOf[at][index + 1];
      own(page, line.row.spans);
      labelItems.push(...pieces.labels.map(toItems));
      // (A numerator of the next row: the bar is drawn between the two.)
      const numerator = !pieces.code && next && next.page_index === page && next.row.y > line.row.y && next.row.y - line.row.y < 1.6 * size && barred(page, line.row.y + 0.35 * size, next.row.y + 2, line.row) && !noteStart.test(pieces.answer);
      if (!pieces.code && !pieces.labels.length && next && next.page_index === page &&
          next.row.y > line.row.y && (numerator || next.row.y - line.row.y < (size < 0.8 * height(next.row) ? 0.75 : 0.5) * height(next.row)) &&
          !(last && !open && y - last.tail < next.row.y - line.row.y)) {
        held = { items, lines: [...held.lines, pieces.answer], sure: held.sure && pieces.sure };
        continue;
      }
      const lines = [...held.lines, pieces.answer].filter(Boolean), sure = held.sure && pieces.sure;
      held = { items: [], lines: [], sure: true };
      if (!pieces.code && lines.length === 1 && methodHeading.test(pieces.answer)) {
        alternatives.push({ text: pieces.answer, regions: regions(items) });
        open = null; note = null;
        continue;
      }
      if (!pieces.code && lines.some((text) => noteStart.test(text)) && pieces.spans.length) {
        const target = open?.answer.length ? open : last ?? open ?? start(), frame = frameAt(page, pieces.spans[0]);
        note = { target, y, size, page, frame };
      }
      if (note && !pieces.code && note.page === page && (note.frame ? line.row.y > note.frame[0] && line.row.y < note.frame[1] : y >= note.y && y - note.y < 1.5 * Math.max(size, note.size))) {
        note.target.guidance.push(...items);
        note.target.notes.push(...lines);
        note.target.sure &&= sure;
        note.y = y;
        continue;
      }
      note = null;
      // The lower half of the built formula of the coded row above.
      // So are the rows of a tall bracket set in pieces, down to its foot.
      // An example printed under a coded row ("evidence of choosing sine rule (M1)", then "e.g. …" or "eg …": Mathematics SL) is that point's.
      const example = lines.some((text) => /^e\.?\s?g\.?(?:\s|$)/.test(text)) && last?.page === page && y - last.tail < 3.5 * last.size;
      // (A denominator: the bar is drawn between the row above and it.)
      const under = !pieces.code && !open && last && y > last.tail && (example || y - last.tail < (size < 0.8 * last.size ? 1.1 : 0.85) * last.size ||
        (last.page === page && y - last.tail < 1.6 * last.size && barred(page, last.tail - 10000 * (page - first) - 2, line.row.y - 0.35 * size, line.row)) || (last.tall > 0 && last.under < 8 && y - last.tail < 5 * last.size));
      const point = under ? last : open ?? start();
      if (under) point.under++, point.tail = y;
      point.tall += (lines.join("").match(bracketTops) ?? []).length - (lines.join("").match(bracketFeet) ?? []).length;
      point.answer.push(...items);
      point.lines.push(...lines);
      point.sure &&= sure;
      if (pieces.code) {
        point.code = pieces.code; point.marks = pieces.marks.map(toItems); point.y = y; point.tail = y; point.size = size; point.page = page;
        last = point; open = null;
      }
    }
    // A point's plain text as its runs: Symbol's private-use codes as the characters they print.
    const plain = (text) => [{ text: text.replace(/[\uf000-\uf8ff]/g, (char) => symbolPrivate[char] ?? char) }];
    // A reading that set an arrow as a script (a vector's arrow over its two letters, the "x → 0" under "lim")
    // or kept a private-use code is not the printed formula: the point stays plain.
    // So is one that set words of the sentence as a script ("N" with "ote: Award …" under it), an integral's
    // upper limit before its sign, or a script after a script.
    const misread = (run) => run.latex != null && /[\^_]\{\\rightarrow\}|[\uf000-\uf8ff]|[\^_]\{\\text\{ |\{\}\^\{.*?\}\\int|\}\s+\^\{/.test(run.latex);
    // A printed row left as plain text although it holds small print (a power, an index) reads "4k" for 4 to the k:
    // the runs say so after it, as the notation reader does for what it leaves out.
    const flattened = { text: " [not read here: raised or lowered print]" };
    // (Against the size most of the row is set in: an enlarged bracket makes no letter small.)
    const small = (row) => {
      const sizes = new Map();
      for (const value of row) sizes.set(Math.round(value.size), (sizes.get(Math.round(value.size)) ?? 0) + value.text.trim().length);
      const main = [...sizes].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
      return row.some((value) => value.size < 0.8 * main && /[\p{L}\p{N}]/u.test(value.text));
    };
    const flat = (items, read) => {
      const rows = fragmentRows(items).filter(small);
      if (!rows.length) return false;
      if (!read) return true;
      const lines = new Set(read.map((run) => (run.latex != null ? "\u0000" : run.text)).join("").split("\n").map(tight));
      return rows.some((row) => lines.has(tight(rowText(row))));
    };
    const runs = (items, text) => {
      if (!items.length) return null;
      let read = null;
      try { read = cellRuns?.(items) ?? null; } catch { read = null; }
      if (!read || read.some(misread)) return [...plain(text), ...(flat(items, null) ? [flattened] : [])];
      if (flat(items, read)) read = [...read, flattened];
      // Signs drawn as small pictures that the reader could not name (May 2010: every "=", "+" and "−"): a formula
      // set without them would read as another one, so the point stays in pieces, with the reader's note.
      const unread = read.map((run) => run.latex == null && /\[not read here: [^\]]*\]/.exec(run.text)?.[0]).find(Boolean);
      if (unread) return [...plain(text), { text: " " + unread }];
      // (A degree sign raised twice, by its size and by its place, is one degree sign.)
      // An italic word is no product of letters: "eg" and "e.g." before a formula are text, a longer word inside one is set as a word.
      return read.flatMap((run) => {
        if (run.latex == null) return [run];
        let latex = run.latex.replaceAll("^{^{\\circ}}", "^{\\circ}");
        const lead = /^(?:(?:e\.g\.|i\.e\.)|(?:eg|ie)(?![A-Za-z]))\s*/.exec(latex);
        if (lead) latex = latex.slice(lead[0].length);
        latex = latex.split(/(\\text\{[^{}]*\})/).map((piece, index) => (index % 2 ? piece
          : piece.replace(/(?<![\\A-Za-z{])[a-z]{5,}(?![A-Za-z}])/g, (word) => (/[aeiou]/.test(word) ? "\\text{" + word + "}" : word)))).join("");
        return [...(lead ? [{ ...run, latex: undefined, text: lead[0].trim() + " " }] : []), ...(latex ? [{ ...run, latex }] : [])].map((value) => (value.latex === undefined ? { text: value.text } : value));
      });
    };
    entry.points = points.map((point) => {
      const answer = point.lines.join("\n"), guidance = point.notes.join("\n") || null;
      return {
        allocation_text: point.code, allocation: point.code ? parseAllocation(point.code) : [], answer, guidance, alternative: point.alternative,
        answer_runs: point.sure ? runs(point.answer, answer) : point.answer.length ? [...plain(answer), ...(flat(point.answer, null) ? [flattened] : [])] : null,
        guidance_runs: point.sure ? runs(point.guidance, guidance) : point.guidance.length ? [...plain(guidance), ...(flat(point.guidance, null) ? [flattened] : [])] : null,
        regions: { marks: regions(point.marks), answer: regions(point.answer), guidance: regions(point.guidance) },
      };
    });
    entry.alternatives = alternatives;
    entry.label_regions = regions(labelItems);
  });
  return pages.map(({ pageText }, page_index) => ({
    page_index,
    line_ids: Object.entries(pageText.lines)
      .filter(([id, line]) => line.spans.some((span, index) => (span.text ?? "").trim() && !owned.has(page_index + ":" + id + ":" + index)))
      .map(([id]) => id),
  }));
}

// Pure-essay schemes print no mark per question, only markbands: a "Marks |
// Level descriptor" table whose bands run down from "13–15" (History P2 and P3
// M25) or "21–25" (Global politics P2, both Philosophy P1 tables). Each question
// is marked out of the top band, when every table tops out alike. Criteria
// schemes (Language B P1: "Criterion A: Language", a table per criterion) add
// their tables up, so they are left alone. Returns the top band or null.
function markbandTop(pages) {
  const tops = [];
  for (const { pageText } of pages) {
    const lines = Object.values(pageText.lines).map((line) => ({ text: line.text.replace(controls, "").trim(), box: line.bbox }));
    if (lines.some((line) => /^Criterion [A-Z]\b/.test(line.text))) return null;
    const header = lines.find((line) => /^Level descriptor$/i.test(line.text));
    const bands = header ? lines.filter((line) => line.box[0] < header.box[0] && line.box[1] > header.box[1])
      .map((line) => /^(\d{1,2})\s*[–-]\s*(\d{1,2})$/.exec(line.text)).filter(Boolean) : [];
    if (bands.length) tops.push(bands.reduce((top, band) => Number(band[2]) > Number(top[2]) ? band : top));
  }
  return tops.length && tops.every((top) => top[2] === tops[0][2]) ? tops[0] : null;
}

// Computer science, Environmental systems and societies and every other
// subject without its own reader.
export function readTextMarkscheme(pages, subject, timezone = null, lettered = false) {
  const { entries, issues } = readLabelled(pages, textMarks[subject] ?? "margin", timezone?.match(/\d/)?.[0] ?? null, lettered);
  const top = entries.length && entries.every((entry) => entry.maximum_marks == null && !entry.printed_label.includes("(")) && markbandTop(pages);
  if (top) for (const entry of entries) {
    entry.maximum_marks = Number(top[2]);
    entry.printed_total = "Markbands " + top[0];
  }
  return finish(entries, issues, "ib_text", "ib_text_markscheme", "IB markscheme questions");
}

function finish(entries, issues, model, pipeline, noun) {
  for (const entry of entries) {
    entry.answer_text = entry.lines.join("\n");
    // Where each part prints its own mark, a part's stem before its sub-parts
    // ("(a) With reference to Figures 1(a) and 1(b): (i) …") has none.
    const stem = model === "ib_text" && entries.some((other) => other.printed_label.startsWith(entry.printed_label + "("));
    const unresolved = entry.maximum_marks == null && !entry.shared_total && !stem ? ["non_scalar_or_missing_mark_allocation"] : [];
    entry.rules = {
      schema_version: 2,
      kind: "marking_group",
      model,
      allocation_text: entry.printed_total ?? "",
      ...(entry.shared_total ? { shared_total: entry.shared_total } : {}),
      unresolved,
      source: { page_index: entry.page_index, pages: entry.pages, region_coordinates: "unrotated_page", method: pipeline + "_text" },
    };
    delete entry.lines;
    delete entry.rows;
    delete entry.closed_at;
    delete entry.question;
    delete entry.letter;
    delete entry.shared_total;
    delete entry.staged;
  }
  if (!entries.length) issues.push({ reason: "No " + noun + " found" });
  if (entries.some((entry) => entry.rules.unresolved.length)) issues.push({ reason: "Some parts have no readable mark total" });
  return { schema_version: 2, variant: pipeline, route: "ib/scheme",
    components: componentSnapshot(pipeline), entries, levels: [], page_kinds: [], issues };
}
