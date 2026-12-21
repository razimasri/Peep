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
// "[4 marks]", "[1 mark]", "[3marks]"; question totals "Total [5 marks]",
// "[Total: 28 marks]".
const partTotal = /^\[\s*(\d{1,3})\s*marks?\s*\]$/i;
const questionTotal = /^(?:Total\s*\[\s*(\d{1,3})\s*marks?\s*\]|\[\s*Total:?\s*(\d{1,3})\s*marks?\s*\])$/i;

// One page's spans as rows in reading order: spans whose centres lie within
// 3pt share a row. Built-up formulas therefore span several rows.
function pageRows(pageText) {
  const rows = [];
  const spans = Object.values(pageText.lines).flatMap((line) => line.spans)
    .map((span) => ({ text: span.text.replace(controls, ""), box: span.bbox, y: (span.bbox[1] + span.bbox[3]) / 2,
      font: span.font?.replace(/^[A-Z]{6}\+/, "") ?? null }))
    .filter((span) => span.text.trim() && span.y > 60);
  for (const span of spans.sort((a, b) => a.y - b.y || a.box[0] - b.box[0])) {
    const row = rows.find((item) => Math.abs(item.y - span.y) < 3);
    if (row) row.spans.push(span);
    else rows.push({ y: span.y, spans: [span] });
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
function leadingLabels(text) {
  const match = /^(?:(\d{1,2})[.)](?=\s|\(|$))?((?:\s*(?:(?:&|and)\s*)?\([a-z]{1,4}\)\.?(?=\s|\(|$|[A-Z]|&))*)\s*/.exec(text);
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
const marginMark = /\s*\[(\d{1,2}(?:\s*\+\s*\d{1,2})*)(?:\s*max)?\]$/i;
const sum = (value) => value.split("+").reduce((total, item) => total + Number(item), 0);
const awardMark = /\bAward\s+(?:up\s*to\s+)?(?:\[(\d{1,2})\s*max\.?\]|max\s*\[(\d{1,2})\]|\[(\d{1,2})\]\s*max\b)/i;

// pages: [{ pageText }]. Returns scheme entries for the smallest labelled
// parts. marks: "totals" (Mathematics) — a part ends with "[N marks]", and a
// total shared by sub-parts ("(a) (i) … (ii) … [5 marks]") is given to the
// last of them, as the question paper does, and recorded on all. A total
// closes only parts of its own letter: a letter printed without one (AA HL P2
// N22 7(a)) takes what the question total leaves. "margin" or
// "award" — each part prints its own mark.
function readLabelled(pages, marks, zone = null) {
  let entries = [], issues = [], closed = false, markColumn = null, skipping = false, styles = [];
  let question = null, letter = null, roman = null, current = null, group = [], pending = [], groupStart = 0, letterX = null, first = null, question_rows = null;
  const label = () => question + (letter ? "(" + letter + ")" : "") + (roman ? "(" + roman + ")" : "");
  const open = (page_index) => {
    current = { printed_label: label(), maximum_marks: null, answer_text: "", guidance_text: null,
      printed_total: null, page_index, pages: [page_index], lines: [], letter };
    if (group.some((entry) => entry.letter && entry.letter !== letter)) {
      pending.push(...group.filter((entry) => entry.letter));
      group = group.filter((entry) => !entry.letter);
    }
    entries.push(current);
    group.push(current);
  };
  const openPart = (page_index) => {
    // A question's own entry is replaced by its first part when it holds
    // no text yet (the number and "(a)" usually share a row).
    if (current && current.question === question && !current.lines.length && current.printed_label === question) {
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
  pages.forEach(({ pageText }, page_index) => {
    for (const row of pageRows(pageText)) {
      if (furniture.test(row.text)) continue;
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
        continue;
      }
      const partMatch = marks === "totals" && partTotal.exec(row.text);
      if (partMatch && current) {
        closeGroup(Number(partMatch[1]), row.text);
        continue;
      }
      // History P3 M25 prints one scheme for all three zones; a question set in
      // some zones only is tagged after its number: "11 TZ1.", "11 TZ2 & 3.",
      // "27 TZ1 & 2.", "33 TZ1 & TZ2.", "19. TZ2 & 3.". Another zone's question is
      // passed over up to the next question; this zone's reads as "11.".
      const tag = /^(\d{1,2})\.?\s*TZ\s*(\d(?:\s*&\s*(?:TZ\s*)?\d)*)\.\s*/.exec(row.text);
      if (tag && zone && !tag[2].match(/\d/g).includes(zone)) { skipping = true; continue; }
      const { number, tokens, joined, rest } = leadingLabels(tag ? tag[1] + ". " + row.text.slice(tag[0].length) : row.text);
      let labelled = false;
      // A question number in sequence; "1." restarts the reading until the
      // first question total, which passes over the numbered instructions.
      // Question numbers share question 1's font or left edge: a numbered list
      // in the answer ("2. Zero Hunger", Economics P2 N24) has neither. Either
      // alone varies (History P1 M24 edges; AI SL P2 TZ2 4 not bold).
      const { font, box } = row.spans[0];
      const restart = number === "1" && !closed;
      // A zone-tagged number is a question wherever it stands; it is set in
      // the body font at the margin (History P3 M25 from 11), which then also
      // marks the untagged numbers among them ("13.").
      const aligned = !first || !!tag || [first, ...styles].some((style) => font === style.font || Math.abs(box[0] - style.x) < 2);
      // A tagged number may follow a gap: History P3 the Americas M25 has no
      // question 32 for TZ3 ("32 TZ1.", "32 TZ2.", then "33 TZ3.").
      const ahead = tag && question && Number(number) > Number(question) + 1;
      if (number && (restart || ahead || (Number(number) === Number(question ?? 0) + 1 && aligned))) {
        if (restart) { entries = []; issues = []; first = { font, x: box[0] }; styles = []; }
        if (ahead) for (let missing = Number(question) + 1; missing < Number(number); missing++)
          issues.push({ reason: "Question missing from the scheme", label: String(missing) });
        if (tag) styles.push({ font, x: box[0] });
        question = number; letter = null; roman = null; group = []; pending = []; labelled = true;
      }
      if (labelled) skipping = false;
      else if (skipping) continue;
      for (const [index, token] of (question ? tokens : []).entries()) {
        // The letter restated before its next sub-part: "(b) (ii)".
        if (token === letter && roman && tokens[index + 1] === nextRoman(roman)) continue;
        const asLetter = token === nextLetter(letter);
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
      if (!question) continue;
      if (labelled) openPart(page_index);
      else if (!current) continue;
      let text = labelled ? rest : row.text;
      // The restated question is the paragraph the label opens; a mark ending
      // one of its rows is the part's (Business management P1 M25 6: "…
      // (line 21). [6]"). The answer starts after a paragraph gap.
      if (labelled) question_rows = { y: row.y, open: true };
      else if (question_rows) question_rows = { y: row.y, open: question_rows.open && row.y - question_rows.y < 18 };
      // Not after a heading: "(b) Keystone species: [1 max]" starts an answer
      // that awards its points (ESS P1 M22).
      const margin = marks === "margin" && marginMark.exec(text);
      const cell = marks === "margin" && markColumn && inColumn(row.spans.at(-1), markColumn) && /\s*(\d{1,2})\s*$/.exec(text);
      const own = marks === "margin" ? (margin && (marginSpan(row) || (question_rows?.open && !/:$/.test(text.slice(0, margin.index).trim()))) && margin) || cell
        : marks === "award" ? awardMark.exec(text) : null;
      if (own && current.maximum_marks == null) {
        current.maximum_marks = sum(own[1] ?? own[2] ?? own[3]);
        current.printed_total = own[0].trim();
        closed = true;
        if (marks === "margin") text = text.slice(0, own.index);
      }
      if (text) current.lines.push(text);
      if (!current.pages.includes(page_index)) current.pages.push(page_index);
    }
  });
  // In a table, a lone "(a)" opens the answer: an optional article, "2. (a)
  // unique perspective" (English B P2 TZ1 HL M25), not a part.
  if (markColumn) for (const entry of entries) {
    const question = entry.printed_label.replace(/\(.*$/, "");
    if (entry.printed_label === question + "(a)" && !entries.some((other) => other !== entry && other.printed_label.startsWith(question) && /^(?:\(|$)/.test(other.printed_label.slice(question.length)))) {
      entry.printed_label = question;
      entry.lines[0] = "(a) " + (entry.lines[0] ?? "");
    }
  }
  return { entries, issues };
}

// Mathematics (MATHX, MATHY).
export function readMathsMarkscheme(pages) {
  const { entries, issues } = readLabelled(pages, "totals");
  return finish(entries, issues, "ib_maths", "ib_maths_markscheme", "IB mathematics markscheme questions");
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
export function readTextMarkscheme(pages, subject, timezone = null) {
  const { entries, issues } = readLabelled(pages, textMarks[subject] ?? "margin", timezone?.match(/\d/)?.[0] ?? null);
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
    delete entry.question;
    delete entry.letter;
    delete entry.shared_total;
  }
  if (!entries.length) issues.push({ reason: "No " + noun + " found" });
  if (entries.some((entry) => entry.rules.unresolved.length)) issues.push({ reason: "Some parts have no readable mark total" });
  return { schema_version: 2, variant: pipeline, route: "ib/scheme",
    components: componentSnapshot(pipeline), entries, levels: [], page_kinds: [], issues };
}
