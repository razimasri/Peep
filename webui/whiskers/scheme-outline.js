// Older unruled mark schemes (component scheme_layout): the outlines of about
// 2002 to 2016, mostly science. A ruled header box (Page | Mark Scheme |
// Syllabus | Paper) stands over a page without a grid: the question number at
// the left margin, "(a)" and "(i)" at two hanging indents, the answer, and the
// marks at the right margin ("[1]", or "B1", "M1", "C1", "A1" with the part's
// "[2]" beside them). "[Total: 10]" closes a question.
//
// The reader gives the entries of the modern reader (scheme-layout.js): one
// for each printed label, its marking points in printed order, their runs read
// by scheme-notation.js. Every printed piece of an entry's region goes to one
// point; what belongs to no entry stays unassigned. Null when the document is
// not such an outline: a multiple-choice key, a scheme ruled as one grid, or
// pages whose labels or marks are not found.
import { union } from "./geometry.js";
import { readingFrame, fragments, fragmentText, parseAllocation, partRange, regionsOf, spreadRange } from "./scheme-layout.js";
import { schemeCellRuns } from "./scheme-notation.js";

const partToken = "\\((?:[a-z]|[ivx]{2,5})\\)";
// "(b)(i)", and parts answered together: "(i)&(ii)", "(iii) and (iv)", "(i), (ii)",
// "(ii)–(iv)", "(b) to (d)".
const labelSteps = `${partToken}(?:\\s*(?:&|,|and|${partRange})?\\s*${partToken})*`;
const labelRun = new RegExp(`^${labelSteps}$`);
const rangeWord = new RegExp(`^${partRange}$`);
const questionHeading = /^Question\s+(\d{1,2})$/;
const code = "\\(?\\*?D?(?:SC|[MABCS])\\s?\\d(?:\\s?(?:ft|FT|f\\.t\\.|dep))?\\*?\\)?";
const bracket = "\\[\\s*(?:max(?:imum)?\\.?\\s*|any\\s*)?\\d{1,2}\\s*(?:max(?:imum)?\\.?|marks?)?\\s*\\]|\\(\\s*(?:max\\.?\\s*)?\\d{1,2}\\s*(?:max\\.?)?\\s*\\)";
const codes = `${code}(?:\\s*(?:[,;/&+]|or|and)?\\s*${code})*`;
const markPattern = new RegExp(`^(?:(${codes})\\s*(${bracket})?|(${bracket}))$`);
const totalPattern = /^[[(]?\s*(?:question\s*)?total\s*(?:for question\s*\d+)?\s*(?:marks?)?\s*[:=\u2013-]?\s*[[(]?\s*(\d{1,3})\s*(?:marks?)?\s*[\])]*$/i;
const leader = /(?:\.\s?){5,}|(?:\u2026\s?){2,}/;
// A word in italics set before a formula: no product of its letters.
const wordPattern = /^\s*(?:either|or|and|so|hence|thus|then|where|giving|allow|not|with|also)[:,]?$/i;
// A line about the point above it, not the start of the next one.
const notePattern = /^\s*[[(]?\s*(?:allow|accept|do not|don.t|not\b|ignore|reject|no (?:credit|mark|e\.?c\.?f)|award|penali[sz]e|credit|max(?:imum)?\b|if\b|e\.?c\.?f|n\.?b\.?\b|note\b|treat|condone|\u2013\s?1|-\s?1)/i;

// The page's header box, margins and body, in reading coordinates. Null when
// the page carries no such header.
function sheetOf({ pageText, tables }) {
  const frame = readingFrame(pageText), items = fragments(pageText, frame), height = frame.height,
    middle = (item) => (item.box[1] + item.box[3]) / 2,
    word = items.find((item) => /^\s*Syllabus\b/i.test(item.text) && item.box[1] < 0.14 * height);
  if (!word) return specimenSheet(frame, items, middle);
  const beside = items.filter((item) => Math.abs(middle(item) - middle(word)) < 5);
  if (!beside.some((item) => /mark\s*scheme/i.test(item.text))) return null;
  const edges = (tables?.edges ?? []).map((edge) => frame.box([edge.x0, edge.top, edge.x1, edge.bottom])),
    level = edges.filter((box) => box[3] - box[1] <= box[2] - box[0] && box[1] > word.box[1] - 12 && box[3] < word.box[3] + 26),
    second = items.filter((item) => middle(item) > middle(word) + 5 && middle(item) < middle(word) + 22),
    top = Math.max(...[...beside, ...second].map((item) => item.box[3]), ...level.map((box) => box[3])),
    left = level.length ? Math.min(...level.map((box) => box[0])) : Math.min(...beside.map((item) => item.box[0])) - 20,
    right = level.length ? Math.max(...level.map((box) => box[2])) : Math.max(...beside.map((item) => item.box[2])) + 14,
    heading = beside.find((item) => /^\s*Paper\b/i.test(item.text)),
    paper = heading ? fragmentText(second.filter((item) => item.box[2] > heading.box[0] - 12)) : "";
  const sheet = { frame, top: top + 1, left, right, paper };
  return { ...sheet, reach: labelReach(items.filter((item) => middle(item) > sheet.top), sheet) };
}

// Specimen schemes (2020) have no header box: the page number alone at the head
// and the paper's own number at the foot ("0625/03/SM/20").
const specimenFoot = /^\d{4}\/(\d{2})\/SM\/\d{2}$/;
function specimenSheet(frame, items, middle) {
  const foot = items.find((item) => specimenFoot.test(item.text.trim()) && item.box[1] > 0.88 * frame.height),
    head = items.find((item) => /^\d{1,2}$/.test(item.text.trim()) && item.box[3] < 0.08 * frame.height && Math.abs((item.box[0] + item.box[2]) / 2 - frame.width / 2) < 12);
  if (!foot || !head) return null;
  const body = items.filter((item) => middle(item) > head.box[3] + 1 && item.box[3] < foot.box[1]);
  if (!body.length) return null;
  const sheet = { frame, top: head.box[3] + 1, left: Math.min(...items.map((item) => item.box[0])), right: frame.width - Math.min(...items.map((item) => item.box[0])), paper: foot.text.trim().match(specimenFoot)[1] };
  return { ...sheet, reach: labelReach(body, sheet) };
}

// How far the label columns reach from the margin. "(i)" can stand in a column
// of its own a good way in: at one place, on several rows, before the answer.
function labelReach(items, sheet) {
  const main = middleSize(items), usual = 5.5 * main;
  const far = items.filter((item) => /^\(i{1,3}\)$/.test(item.text.trim().split(/\s/)[0]) && item.box[0] >= sheet.left + usual && item.box[0] < sheet.left + 9 * main &&
    items.every((other) => other === item || other.box[0] >= item.box[0] || Math.abs(other.box[3] - item.box[3]) > 3 || /^\s*(?:\d{1,2}|\([a-z]\))\s*$/.test(other.text)));
  const column = far.filter((item) => far.filter((other) => Math.abs(other.box[0] - item.box[0]) < 0.6 * main).length >= 3);
  return column.length ? Math.max(...column.map((item) => item.box[0])) + 0.6 * main - sheet.left : usual;
}

const furniture = (item, frame) => {
  const text = item.text.trim();
  return (item.box[1] > 0.88 * frame.height && /^\u00a9|UCLES|International Examinations|University of Cambridge|^\[Turn over/.test(text)) || specimenFoot.test(text) ||
    /\bwww\.\S|\bhttps?:|papers?\.(?:com|net|org)|\bxtremepap|papacambridge/i.test(text) || item.box[3] > 0.965 * frame.height;
};

// The page's lines with their spans cut where a label, a dotted leader or a
// mark is set in one span with the answer, so that each piece is a fragment
// of its own and the notation reader sees the answer alone.
function cutPage(page, sheet) {
  const { pageText } = page;
  if (pageText.rotation) return page;
  const zone = sheet.left + 0.72 * (sheet.right - sheet.left), lines = {};
  for (const [id, line] of Object.entries(pageText.lines)) {
    const glyphs = pageText.raw?.[id] ?? [], text = line.spans.map((span) => span.text ?? "").join(""), chars = [...text];
    lines[id] = line;
    if (chars.length !== glyphs.length || chars.length !== text.length || line.spans.some((span) => span.decoded_text != null && [...span.decoded_text].length !== [...(span.text ?? "")].length)) continue;
    const at = new Set(), first = glyphs.find((glyph) => glyph.c.trim());
    if (!first) continue;
    const size = first.size || 11, lead = text.match(new RegExp(`^\\s*(?:\\d{1,2}(?=[\\s(]))?\\s*(?:${labelSteps}\\s*)?`))?.[0] ?? "";
    if (lead.trim() && first.bbox[0] < sheet.left + Math.max(sheet.reach, 5.5 * size) && (/^\s*\(/.test(lead) || Math.abs(first.bbox[0] - sheet.left) < 0.8 * size)) {
      at.add(lead.length);
      const number = lead.match(/^\s*\d{1,2}\s*/)?.[0].length;
      if (number) at.add(number);
    }
    for (const found of text.matchAll(new RegExp(leader, "g"))) { at.add(found.index); at.add(found.index + found[0].length); }
    let begun = 0;
    for (const span of line.spans) {
      const word = (span.flags & 2 || /ital|obli/i.test(span.font ?? "")) && (span.text ?? "").match(/^\s*[A-Za-z]+[:,]?\s+(?=\S)/)?.[0];
      if (word && wordPattern.test(word.trimEnd())) at.add(begun + word.length);
      begun += (span.text ?? "").length;
    }
    const close = text.match(new RegExp(`(?:^|\\s{2,}|[.\\u2026])\\s*((?:${codes})?\\s*(?:${bracket})?)\\s*$`));
    if (close?.[1]?.trim()) {
      const from = text.lastIndexOf(close[1]), glyph = glyphs[from + (close[1].length - close[1].trimStart().length)];
      if (glyph && glyph.bbox[0] > zone && !(from && /\S/.test(text[from - 1]) && !/[.\u2026]/.test(text[from - 1]))) {
        at.add(from);
        at.add(from - (text.slice(0, from).match(/[.\u2026]{2,}\s*$/)?.[0].length ?? 0));
      }
    }
    const marks = [...at].filter((index) => index > 0 && index < chars.length).sort((a, b) => a - b);
    if (!marks.length) continue;
    let offset = 0;
    const spans = line.spans.flatMap((span) => {
      const length = (span.text ?? "").length, own = marks.filter((index) => index > offset && index < offset + length).map((index) => index - offset), start = offset;
      offset += length;
      if (!own.length) return [span];
      return [0, ...own].map((from, index) => {
        const to = own[index] ?? length, inked = glyphs.slice(start + from, start + to).filter((glyph) => glyph.c.trim()), whole = glyphs.slice(start + from, start + to),
          box = (inked.length ? inked : whole).map((glyph) => glyph.bbox);
        return { ...span, text: span.text.slice(from, to), ...(span.decoded_text != null ? { decoded_text: span.decoded_text.slice(from, to) } : {}),
          bbox: [Math.min(...box.map((value) => value[0])), span.bbox[1], Math.max(...box.map((value) => value[2])), span.bbox[3]],
          ...(span.origin ? { origin: (inked[0] ?? whole[0]).origin } : {}) };
      });
    });
    lines[id] = { ...line, spans };
  }
  return { ...page, pageText: { ...pageText, lines } };
}

const middleSize = (items) => {
  const count = new Map();
  for (const item of items) count.set(Math.round(item.size), (count.get(Math.round(item.size)) ?? 0) + item.text.trim().length);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 11;
};

// The printed rows of a page's items: full-size print by its baseline, small
// print (scripts) with the row it hangs on.
// The parts of a built fraction (print over and under a drawn bar, and no wider)
// go with the row at the bar's own height.
function printedRows(items, main, bars = []) {
  const base = (item) => item.box[3] - (item.drop ?? 0.21 * item.size), rows = [];
  const large = items.filter((item) => item.size >= 0.8 * main).sort((a, b) => base(a) - base(b));
  for (const item of large) {
    const row = rows.find((value) => Math.abs(value.base - base(item)) < 0.32 * main);
    if (row) row.items.push(item); else rows.push({ base: base(item), items: [item] });
  }
  for (const item of items.filter((value) => value.size < 0.8 * main)) {
    const near = (row) => Math.min(...row.items.map((other) => (other.line === item.line ? 0 : 1) + Math.max(0, item.box[0] - other.box[2], other.box[0] - item.box[2]) / main)),
      held = rows.filter((row) => base(item) - row.base > -0.8 * main && base(item) - row.base < 0.5 * main).sort((a, b) => near(a) - near(b) || Math.abs(base(item) - a.base) - Math.abs(base(item) - b.base))[0];
    if (held) held.items.push(item); else rows.push({ base: base(item), items: [item] });
  }
  const parts = new Set();
  for (const bar of bars) {
    const beside = bars.filter((other) => Math.abs(other.y - bar.y) < 1.5), free = rows.filter((row) => !parts.has(row)),
      inside = (row) => row.items.every((item) => !item.text.trim() || beside.some((other) => item.box[0] >= other.x0 - 0.4 * main && item.box[2] <= other.x1 + 0.7 * main)),
      over = free.filter((row) => bar.y - row.base > 0.12 * main && bar.y - row.base < main && inside(row)).at(-1),
      under = free.find((row) => row.base - bar.y > 0.55 * main && row.base - bar.y < 1.4 * main && inside(row));
    if (!over || !under || over === under) continue;
    // (A line that opens a part is no half of a fraction: the bar is an underline.)
    if ([over, under].some((row) => labelRun.test(row.items.find((item) => item.text.trim())?.text.trim() ?? ""))) continue;
    const axis = free.find((row) => row !== over && row !== under && row.base - bar.y > 0.08 * main && row.base - bar.y < 0.55 * main) ?? over;
    for (const row of [over, under]) if (row !== axis) { (axis.wings ??= []).push(...row.items, ...(row.wings ?? [])); parts.add(row); }
  }
  for (const row of rows) {
    row.items.sort((a, b) => a.box[0] - b.box[0]);
    const all = [...row.items, ...(row.wings ?? [])];
    row.top = Math.min(...all.map((item) => item.box[1]));
    row.bottom = Math.max(...all.map((item) => item.box[3]));
  }
  return rows.filter((row) => !parts.has(row)).sort((a, b) => a.base - b.base);
}

// The marks at a row's right end, taken off the row.
function rowMarks(row, sheet, main) {
  const zone = sheet.left + 0.72 * (sheet.right - sheet.left), list = row.items;
  let found = null;
  for (let at = list.length - 1; at >= 0 && list[at].box[0] > zone; at--) {
    const own = list.slice(at), text = fragmentText(own).replace(/\n/g, " "), before = list[at - 1];
    if (!markPattern.test(text) && !totalPattern.test(text)) continue;
    if (before && !before.leader && list[at].box[0] - before.box[2] < 0.7 * main && !/^\[/.test(text) && !/[.\u2026]{2}\s*$/.test(before.text)) continue;
    found = { at, text, items: own };
  }
  if (!found) return null;
  row.items = list.slice(0, found.at);
  const total = found.text.match(totalPattern);
  if (total) return { total: Number(total[1]), text: found.text, items: found.items };
  const [, coded, beside, alone] = found.text.match(markPattern), printed = beside ?? alone;
  return { code: coded?.trim() ?? null, printed: printed ? { text: printed, value: Number(printed.match(/\d+/)[0]), cap: /max|any/i.test(printed) } : null, text: found.text, items: found.items };
}

// Ruled tables of the page body, outermost only, with their cells in rows.
function bodyTables(page, sheet, items) {
  const { frame } = sheet, list = (page.tables?.tables ?? []).map((table) => ({ box: frame.box(table.bbox), cells: table.cells.map((cell) => frame.box(cell)) }))
    .filter(({ box }) => box[1] > sheet.top - 4 && box[2] - box[0] > 60 && box[3] - box[1] > 20);
  const outer = list.filter(({ box }) => !list.some((other) => other.box !== box && other.box[0] <= box[0] + 1 && other.box[1] <= box[1] + 1 && other.box[2] >= box[2] - 1 && other.box[3] >= box[3] - 1));
  return outer.map((table) => {
    const inside = items.filter((item) => { const x = (item.box[0] + item.box[2]) / 2, y = (item.box[1] + item.box[3]) / 2; return x > table.box[0] && x < table.box[2] && y > table.box[1] && y < table.box[3]; });
    // (A shaded cell drawn in strips gives cells inside the cell: the outer one counts.)
    const area = (cell) => (cell[2] - cell[0]) * (cell[3] - cell[1]), cells = table.cells.filter((cell) => !table.cells.some((other) => other !== cell && area(other) > area(cell) &&
      other[0] <= cell[0] + 1.5 && other[1] <= cell[1] + 1.5 && other[2] >= cell[2] - 1.5 && other[3] >= cell[3] - 1.5));
    const rows = [];
    for (const cell of cells.sort((a, b) => a[1] - b[1] || a[0] - b[0])) {
      const row = rows.find((other) => Math.abs(other[0][1] - cell[1]) < 2);
      if (row) row.push(cell); else rows.push([cell]);
    }
    return { ...table, items: inside, rows: rows.map((row) => row.sort((a, b) => a[0] - b[0])) };
    // (Boxes one above another, drawn round changed lines, are no table.)
  }).filter((table) => table.items.length && table.rows.some((row) => row.length > 1));
}
const within = (items, box) => items.filter((item) => { const x = (item.box[0] + Math.min(item.box[2], item.box[0] + 8)) / 2, y = (item.box[1] + item.box[3]) / 2; return x >= box[0] - 1 && x < box[2] && y >= box[1] && y < box[3]; });

// The columns of a ruled marking table inside an outline (Physics Paper 5:
// "Part | Mark | Expected Answer | Additional Guidance"), or null.
function gridColumns(table) {
  const names = [["part", /^(?:Part|Question)$/i], ["marks", /^Marks?$/i], ["answer", /^(?:Expected )?Answers?$|^Marking points?$|^Indicative material$/i], ["guidance", /^(?:Additional |Extra )?(?:Guidance|Information|Comments?|Notes?)$/i]];
  const columns = table.rows[0].map((cell) => { const text = fragmentText(within(table.items, cell)).trim(); return { box: cell, text, name: names.find(([, pattern]) => pattern.test(text))?.[0] }; });
  // (The columns of labels and marks may have no heading.)
  if (columns.slice(2).every((column) => column.name) && columns[2]?.name === "answer")
    for (const [at, name] of ["part", "marks"].entries()) if (!columns[at].text) columns[at].name = name;
  return columns.every((column) => column.name) && ["part", "marks", "answer"].every((name) => columns.some((column) => column.name === name)) ? columns.map(({ name, box }) => ({ name, left: box[0], right: box[2] })) : null;
}

// The question numbers can stand in a column well left or right of the header
// box: where most of the document's "1 (a)" do, its margin is there.
function margins(source) {
  const sheets = source.map(sheetOf), shifts = [];
  for (const [index, sheet] of sheets.entries()) {
    if (!sheet) continue;
    const items = fragments(source[index].pageText, sheet.frame).filter((item) => item.box[1] > sheet.top && item.box[0] < sheet.left + 60);
    for (const item of items) {
      const beside = items.filter((other) => other !== item && Math.abs(other.box[3] - item.box[3]) < 3);
      if (beside.some((other) => other.box[0] < item.box[0])) continue;
      if (/^\d{1,2}\s*\((?:a|i)\)/.test(item.text.trim()) || (/^\d{1,2}$/.test(item.text.trim()) && beside.some((other) => /^\((?:a|i)\)/.test(other.text.trim())))) shifts.push(item.box[0] - sheet.left);
    }
  }
  const middle = shifts.sort((a, b) => a - b)[shifts.length >> 1], size = 11;
  if (shifts.length < 2 || Math.abs(middle) < 0.8 * size || shifts.filter((shift) => Math.abs(shift - middle) < 0.8 * size).length < 0.75 * shifts.length) return sheets;
  return sheets.map((sheet, index) => {
    if (!sheet) return sheet;
    const moved = { ...sheet, left: sheet.left + middle };
    return { ...moved, reach: labelReach(fragments(source[index].pageText, sheet.frame).filter((item) => (item.box[1] + item.box[3]) / 2 > sheet.top), moved) };
  });
}

export function readSchemeOutline(source, layout) {
  const sheets = margins(source), bodies = sheets.filter(Boolean);
  if (!bodies.length || bodies.some(({ frame }) => frame.width > frame.height)) return null;
  // One file with several papers' schemes is left to the scoped reader.
  if (new Set(bodies.map(({ paper }) => paper.match(/\d+/)?.[0] ?? "")).size > 1) return null;
  const pages = source.map((page, index) => (sheets[index] ? cutPage(page, sheets[index]) : page));
  const entries = [], owned = new Set(), key = (item) => JSON.stringify([item.page, item.line, item.span]);
  const body = [];
  let labels = 0, bold = 0;
  const columns = [];
  for (const [index, sheet] of sheets.entries()) {
    if (!sheet) continue;
    const { frame } = sheet, items = fragments(pages[index].pageText, frame).map((item) => ({ ...item, page: index, leader: /^\s*(?:[.\u2026]\s?){2,}\s*$/.test(item.text) }))
      .filter((item) => (item.box[1] + item.box[3]) / 2 > sheet.top && !furniture(item, frame));
    if (items.some((item) => /^(?:Key|Question Number)$/i.test(item.text.trim()))) return null;
    const main = middleSize(items), tables = bodyTables(pages[index], sheet, items), held = new Set(tables.flatMap((table) => table.items));
    const bars = (pages[index].tables?.edges ?? []).map((edge) => frame.box([edge.x0, edge.top, edge.x1, edge.bottom]))
      .filter((box) => box[3] - box[1] < 2 && box[2] - box[0] > 3 && box[2] - box[0] < 0.6 * (sheet.right - sheet.left) && box[1] > sheet.top)
      .map((box) => ({ x0: box[0], x1: box[2], y: (box[1] + box[3]) / 2 }));
    const rows = printedRows(items.filter((item) => !held.has(item)), main, bars);
    for (const row of rows) for (const item of row.items)
      if (labelRun.test(item.text.trim()) && item.box[0] < sheet.left + sheet.reach && row.items[0].box[0] >= item.box[0] - 60) { labels += 1; if (item.bold) { bold += 1; columns.push(item.box[0] - sheet.left); } }
    body.push({ index, sheet, main, rows, tables });
  }
  const boldLabels = labels > 0 && bold >= 0.75 * labels;

  // Among bold labels, one not in bold counts where it stands in their columns
  // and is the next in order.
  const letters = [..."abcdefghijklmnopqrstuvwxyz"], numerals = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"];
  const expected = (text, x, parts) => {
    const token = text.match(/[a-z]+/)[0], after = parts.at(-1)?.token;
    if (!columns.some((column) => Math.abs(column - x) < 3)) return false;
    if (after) return token === "i";
    return token === (letter ? String.fromCharCode(letter.charCodeAt(0) + 1) : "a") || (roman ? token === numerals[numerals.indexOf(roman) + 1] : token === "i" && letter !== null);
  };

  // The label at a row's start: question number and parts, taken off the row.
  let root = null, letter = null, roman = null;
  const labelOf = (row, sheet, main) => {
    const taken = [], parts = [];
    let number = null;
    for (const [at, item] of row.items.entries()) {
      if (taken.includes(item)) continue;
      const text = item.text.trim(), x = item.box[0], after = row.items[at + 1];
      // (A range's dash or "to" can be a piece of its own.)
      if (parts.length && rangeWord.test(text) && after && labelRun.test(after.text.trim()) && after.box[0] - row.items[at - 1].box[2] < 2.5 * main) {
        const steps = [...spreadRange(`(${parts.at(-1).token})${text}${after.text.trim()}`).matchAll(/\(([a-z]+)\)/g)];
        parts.push(...steps.slice(1).map((match) => ({ token: match[1], x: after.box[0] })));
        taken.push(item, after);
        continue;
      }
      const headed = !taken.length && row.items.length === 1 && text.match(questionHeading)?.[1];
      // (A number a little further out counts where it is the next one and "(a)" follows.)
      const outer = Number(text) === Number(root) + 1 && x < sheet.left && x > sheet.left - 1.6 * main && /^\((?:a|i)\)/.test(row.items[1]?.text.trim() ?? "");
      if (headed || (!taken.length && /^\d{1,2}\.?$/.test(text) && (Math.abs(x - sheet.left) < 0.8 * main || outer))) {
        const value = Number.parseInt(headed || text, 10);
        if (value && value <= 40 && (root === null ? value <= 3 : value >= Number(root) && value <= Number(root) + 3)) { number = String(value); taken.push(item); continue; }
      }
      if (labelRun.test(text) && x < sheet.left + (sheet.reach ?? 5.5 * main) && (!boldLabels || item.bold || expected(text, x - sheet.left, parts))) { parts.push(...[...spreadRange(text).matchAll(/\(([a-z]+)\)/g)].map((match) => ({ token: match[1], x }))); taken.push(item); continue; }
      break;
    }
    if (!taken.length || (!number && root === null)) return null;
    if (number && number !== root) { root = number; letter = roman = null; }
    else if (number && !parts.length) return { label: null, taken };
    const together = [], letters = [];
    for (const { token, x } of parts) {
      const before = roman;
      const numeral = /^[ivx]+$/.test(token), next = letter ? String.fromCharCode(letter.charCodeAt(0) + 1) : "a";
      // (i), (v) and (x) are letters only where the letters have come that far.
      if (numeral && (token.length > 1 || token !== next || (roman !== null && x > sheet.left + 2.8 * main))) {
        roman = token;
        if (together.length && before !== null) together.push(token); else together.splice(0, together.length, token);
      }
      else { if (letters.length && roman === null) letters.push(token); else letters.splice(0, letters.length, token); letter = token; roman = null; together.length = 0; }
    }
    if (letters.length > 1 && roman === null) return { label: letters.map((step) => root + "(" + step + ")").join(","), taken };
    if (together.length > 1) return { label: together.map((numeral) => root + (letter ? "(" + letter + ")" : "") + "(" + numeral + ")").join(","), taken };
    return { label: root + (letter ? "(" + letter + ")" : "") + (roman ? "(" + roman + ")" : ""), taken };
  };

  // The body as a run of blocks under their labels.
  let current = null, grid = null, closed = false, split = null;
  const open = (label, page) => {
    const same = entries.find((entry) => entry.label === label);
    current = { label, page, rows: [], labelItems: [], totals: [], again: Boolean(same) };
    entries.push(current);
    closed = false;
    return current;
  };
  for (const { index, sheet, main, rows, tables } of body) {
    // (A table set beside its label starts a little above the label's line.)
    const starts = (table) => rows.find((row) => row.base > table.box[1] && row.base < Math.min(table.box[3], table.box[1] + 3.5 * main) && row.items[0]?.box[0] < sheet.left + sheet.reach && row.items[0].box[2] < table.box[0] + 2)?.base;
    const blocks = [...rows.map((row) => ({ row, y: row.base })), ...tables.map((table) => ({ table, y: (starts(table) ?? table.box[1] - 0.2) + 0.1 }))].sort((a, b) => a.y - b.y);
    for (const { row, table } of blocks) {
      if (table) {
        const between = split;
        split = null;
        const columns = gridColumns(table) ?? (grid && table.rows.some((cells) => cells.length === grid.length && cells.every((cell, at) => Math.abs(cell[0] - grid[at].left) < 8)) ? grid : null);
        if (columns) {
          if (root === null) return null;
          const header = gridColumns(table);
          grid = columns;
          readGrid(table, columns, Boolean(header), index);
          continue;
        }
        // The whole scheme is a ruled grid: not this reader's.
        if (table.rows.filter((cells) => /^\d{1,2}\s*(?:\([a-z]+\)\s*)*$/.test(fragmentText(within(table.items, cells[0])).replace(/\n/g, " ")) && cells.length > 1).length &&
            table.rows.some((cells) => cells.length > 1 && markPattern.test(fragmentText(within(table.items, cells.at(-1))).replace(/\n/g, " ")))) return null;
        if (root !== null && (split = partRows(table, index, sheet, main, between))) continue;
        const first = table.rows[0][0], own = within(table.items, first), text = fragmentText(own).replace(/\n/g, " ").trim();
        // (A table whose first cell is the part's own label.)
        if (labelRun.test(text) && own.every((item) => !boldLabels || item.bold)) {
          const found = labelOf({ items: own }, { ...sheet, left: Math.min(sheet.left, first[0]) }, main);
          if (found?.label) { open(found.label, index).labelItems.push(...own); table.items = table.items.filter((item) => !own.includes(item)); }
        }
        if (current) current.rows.push({ page: index, table, items: table.items, top: table.box[1], bottom: table.box[3], main });
        continue;
      }
      const marks = rowMarks(row, sheet, main), text = fragmentText(row.items).replace(/\n/g, " ");
      // The mark under a table of several parts is theirs together.
      if (split && !split.marks && marks?.printed && !marks.code && !row.items.length) { shareMarks(split, marks); continue; }
      if (!marks && totalPattern.test(text) && /total/i.test(text)) {
        const last = current ?? entries.at(-1);
        if (last) { last.question_total = { value: Number(text.match(totalPattern)[1]), text }; last.totalItems = row.items; closed = true; }
        continue;
      }
      // A heading over the questions that follow ("Section B").
      if (/^\s*(?:section|part)\s+[A-Z0-9]\b/i.test(text) && text.length < 60 && !marks) { current = null; continue; }
      const found = labelOf(row, sheet, main);
      if (found) {
        row.items = row.items.filter((item) => !found.taken.includes(item));
        if (found.label) open(found.label, index);
        else if (!current || closed) open(root + (letter ? "(" + letter + ")" : "") + (roman ? "(" + roman + ")" : ""), index);
        current.labelItems.push(...found.taken.map((item) => ({ ...item, page: index })));
      }
      if (marks?.total != null) {
        const last = current ?? entries.at(-1);
        if (last) { last.question_total = { value: marks.total, text: marks.text }; last.totalItems = marks.items; }
        if (row.items.length && current) current.rows.push({ page: index, items: [...row.items, ...(row.wings ?? [])], built: Boolean(row.wings), marks: null, top: row.top, bottom: row.bottom, base: row.base, main });
        closed = true;
        continue;
      }
      // Print after a question's total and before the next label is no part's.
      if (!current || (closed && !found)) { if (!marks) continue; if (!current) continue; }
      current.rows.push({ page: index, items: [...row.items, ...(row.wings ?? [])], built: Boolean(row.wings), marks, top: row.top, bottom: row.bottom, base: row.base, main });
    }
  }

  // A table with a part to each row ("(a) 3 drops of universal indicator are
  // added | purple | red/pink | [max 2]"): each part takes its own rows under
  // the column headings. Null where the labels do not run on from the last part.
  function partRows(table, index, sheet, main, before) {
    const [header] = table.rows, was = { root, letter, roman };
    if (header.length < 2) return null;
    const columnOf = (cell) => header.findLastIndex((other) => other[0] <= cell[0] + 3);
    const starts = [];
    for (const [at, cells] of table.rows.entries()) {
      if (columnOf(cells[0]) !== 0) continue;
      const own = within(table.items, cells[0]).sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0]), top = own.filter((item) => item.box[3] - own[0].box[3] < 0.4 * main).sort((a, b) => a.box[0] - b.box[0]);
      if (!own.length || !labelRun.test(top[0].text.trim())) continue;
      const last = { letter, roman }, found = labelOf({ items: top }, sheet, main), next = (token, from, list) => token === (from === null ? list[0] : list[list.indexOf(from) + 1]);
      // (The first may be any part after the last one read.)
      const follows = found?.label && !found.label.includes(",") && (letter !== last.letter ? next(letter, last.letter, letters) && (roman === null || roman === "i") : next(roman, last.roman, numerals));
      if (!follows) { ({ root, letter, roman } = was); return null; }
      starts.push({ at, label: found.label, taken: found.taken });
    }
    if (starts.length < 2 || !starts[0].at) { ({ root, letter, roman } = was); return null; }
    const heading = table.rows.slice(0, starts[0].at), headed = table.items.filter((item) => heading.some((cells) => cells.some((cell) => within([item], cell).length)));
    if (headed.some((item) => labelRun.test(item.text.trim()))) { ({ root, letter, roman } = was); return null; }
    // A last column that holds the parts' marks.
    const markColumn = header.length - 1, marksOf = (cells) => {
      const items = cells.filter((cell) => columnOf(cell) === markColumn).flatMap((cell) => within(table.items, cell)), text = fragmentText(items).replace(/\n/g, " ").trim(), printed = text.match(markPattern)?.[3];
      return printed ? { code: null, printed: { text: printed, value: Number(printed.match(/\d+/)[0]), cap: /max|any/i.test(printed) }, text, items } : null;
    };
    const marked = starts.every(({ at }) => marksOf(table.rows[at])), made = [];
    const width = marked && /^(?:M(?:ar)?ks?|Mrks?|)$/i.test(fragmentText(within(table.items, header[markColumn])).trim()) ? markColumn : header.length;
    // The line over the table ("Table 3.1") goes with its first part.
    const caption = current?.rows.length && !current.rows.at(-1).marks && !current.rows.at(-1).table && current.rows.at(-1).page === index && /^\s*Table\s+\d/.test(fragmentText(current.rows.at(-1).items)) &&
      table.box[1] - current.rows.at(-1).bottom < 2 * main ? current.rows.pop() : null;
    // "Total: [5]" in the table's last row is the question's.
    const close = table.rows.findIndex((cells, at) => at > starts.at(-1).at && cells.some((cell) => /^Total\s*:?$/i.test(fragmentText(within(table.items, cell)).trim()))), end = close < 0 ? table.rows.length : close;
    for (const [at, start] of starts.entries()) {
      const rows = table.rows.slice(start.at, starts[at + 1]?.at ?? end), marks = marked ? marksOf(rows[0]) : null;
      const left = new Set([...start.taken, ...(marks?.items ?? [])]), items = table.items.filter((item) => !left.has(item) && !headed.includes(item) && rows.some((cells) => cells.some((cell) => within([item], cell).length)));
      const entry = open(start.label, index);
      entry.labelItems.push(...start.taken);
      if (!at && caption) entry.rows.push(caption);
      entry.rows.push({ page: index, table: { ...table, items: [...headed, ...items], rows: [...heading.map((cells) => cells.filter((cell) => columnOf(cell) < width)), ...levelRows(rows, items, header, width, columnOf)] },
        items: at ? items : [...headed, ...items], marks, top: Math.min(...rows.flat().map((cell) => cell[1])), bottom: Math.max(...rows.flat().map((cell) => cell[3])), main });
      made.push(entry);
    }
    if (close >= 0) {
      const items = table.rows.slice(close).flatMap((cells) => cells.flatMap((cell) => within(table.items, cell))), text = fragmentText(items).replace(/\n/g, " "), value = text.match(/[[(]\s*(\d{1,3})\s*[\])]/)?.[1];
      made.at(-1).totalItems = items;
      if (value) made.at(-1).question_total = { value: Number(value), text };
    }
    return { entries: made, marks: marked };
  }
  // Cells of one printed row that start at different heights (a shaded cell has
  // a box of its own) stand side by side again, one for each column.
  function levelRows(rows, items, header, width, columnOf) {
    const levels = [];
    for (const cell of rows.flat().filter((cell) => within(items, cell).length)) {
      const column = columnOf(cell), level = levels.at(-1);
      if (level && !level[column]) level[column] = cell; else levels.push(Object.assign([], { [column]: cell }));
    }
    return levels.map((level) => {
      const top = Math.min(...level.filter(Boolean).map((cell) => cell[1]));
      return header.slice(0, width).map((cell, at) => level[at] ?? [cell[0], top, cell[2], top]);
    });
  }
  // "[6]" under three parts: a point ends in ";", and where the points add up
  // to the mark each part has its own.
  function shareMarks({ entries: made }, marks) {
    const counts = made.map((entry) => entry.rows.reduce((sum, row) => sum + (fragmentText(row.items).match(/;/g)?.length ?? 0), 0)), whole = counts.reduce((sum, count) => sum + count, 0) === marks.printed.value && counts.every(Boolean);
    for (const [at, entry] of made.entries()) entry.shared = { ...marks.printed, own: whole ? counts[at] : null };
    made.at(-1).totalItems = [...(made.at(-1).totalItems ?? []), ...marks.items];
  }

  // A ruled marking table's rows, as entries whose points stand one to a row.
  function readGrid(table, columns, headed, index) {
    for (const cells of table.rows.slice(headed ? 1 : 0)) {
      const top = Math.min(...cells.map((cell) => cell[1])), bottom = Math.min(...cells.map((cell) => cell[3])), cell = (name) => {
        const column = columns.find((value) => value.name === name);
        return column ? { box: [column.left, top, column.right, bottom], items: within(table.items, [column.left, top, column.right, bottom]) } : { items: [] };
      };
      const part = cell("part"), text = fragmentText(part.items).replace(/\s+/g, " ").trim();
      if (cells[0][0] > columns[0].left + 8) continue;
      if (labelRun.test(text)) {
        const found = labelOf({ items: part.items.map((item) => ({ ...item, bold: true })) }, { left: columns[0].left, reach: 220 }, 40);
        if (found?.label) open(found.label, index).labelItems.push(...part.items);
      }
      if (!current) continue;
      current.grid = true;
      const mark = cell("marks"), answer = cell("answer"), guidance = cell("guidance");
      current.points ??= [];
      current.points.push({ page: index, allocation_text: fragmentText(mark.items).replace(/\n/g, " "), marks: mark.items, answer, guidance });
    }
  }

  const kept = entries.filter((entry) => entry.rows.some((row) => row.items.length || row.marks) || entry.points);
  if (!kept.length) return null;
  const marked = kept.filter((entry) => entry.points || entry.rows.some((row) => row.marks || row.table));
  if (marked.length < 0.5 * kept.length || (labels < 2 && kept.length < 2)) return null;

  const cellRuns = schemeCellRuns(pages);
  // Where the marks stand in their paragraph: on its last line, or (Physics
  // Paper 3) on its first with the conditions under it.
  let firsts = 0, lasts = 0;
  const parts = kept.map((entry) => ({ entry, paragraphs: paragraphs(entry.rows) }));
  for (const { paragraphs: list } of parts) for (const paragraph of list) {
    const at = paragraph.map((row, index) => (row.marks ? index : -1)).filter((index) => index >= 0);
    if (at.length !== 1 || paragraph.length < 2) continue;
    if (at[0] === 0) firsts += 1; else if (at[0] === paragraph.length - 1) lasts += 1;
  }
  const leading = firsts >= 3 && firsts > 2 * lasts;
  const questionSum = new Map();
  const result = parts.map(({ entry, paragraphs: list }) => finish(entry, list));
  for (const entry of entries) {
    for (const row of entry.rows) for (const item of [...row.items, ...(row.marks?.items ?? [])]) owned.add(key(item));
    for (const item of [...entry.labelItems, ...(entry.totalItems ?? [])]) owned.add(key(item));
    for (const point of entry.points ?? []) for (const item of [...point.marks, ...point.answer.items, ...point.guidance.items]) owned.add(key(item));
  }
  const unassigned = pages.map(({ pageText }, index) => ({
    page_index: index,
    line_ids: Object.entries(pageText.lines).filter(([id, line]) => line.spans.some((span, at) => (span.decoded_text ?? span.text ?? "").trim() && !owned.has(JSON.stringify([index, id, at])))).map(([id]) => id),
  }));
  const kinds = layout.pages.map((page) => (result.some((entry) => entry.pages.includes(page.page_index)) ? { ...page, kind: "marking_outline" } : page));
  return { entries: result, levels: layout.levels, pages: kinds, unassigned, issues: layout.issues };

  // Rows parted by white wider than a line's own.
  function paragraphs(rows) {
    const result = [];
    for (const row of rows) {
      const before = result.at(-1)?.at(-1), apart = !before || before.page !== row.page || row.table || before.table || row.top - before.bottom > 0.62 * row.main;
      // A mark alone on its line closes the lines above it.
      const lone = before && row.marks && !row.items.length && !row.table && !result.at(-1).some((other) => other.marks) && before.page === row.page;
      if (apart && !lone) result.push([row]); else result.at(-1).push(row);
    }
    return result;
  }

  // An entry's rows as marking points, each with the marks it stands beside.
  function pointsOf(entry, list) {
    const points = [], coded = entry.rows.some((row) => row.marks?.code);
    let waiting = [];
    const scoring = (row) => row.marks && (row.marks.code || !coded);
    const add = (row, rows) => points.push({ rows: [...rows, row], marks: [row] });
    for (const paragraph of list) {
      const at = paragraph.filter(scoring);
      if (!at.length) {
        const text = fragmentText(paragraph[0].items);
        if (points.length && (leading || (notePattern.test(text) && !waiting.length))) points.at(-1).rows.push(...paragraph);
        else waiting.push(...paragraph);
        continue;
      }
      if (at.length === 1) { points.push({ rows: [...waiting, ...paragraph], marks: at }); waiting = []; continue; }
      let held = waiting, opened = false;
      waiting = [];
      for (const row of paragraph) {
        if (scoring(row)) { add(row, held); held = []; opened = true; }
        else if (opened && !held.length && (leading || notePattern.test(fragmentText(row.items)))) points.at(-1).rows.push(row);
        else held.push(row);
      }
      if (held.length) points.at(-1).rows.push(...held);
    }
    if (waiting.length) { if (points.length) points.at(-1).rows.push(...waiting); else points.push({ rows: waiting, marks: [] }); }
    return { points, coded };
  }

  function finish(entry, list) {
    const { points, coded } = entry.points ? { points: [], coded: true } : pointsOf(entry, list), question = entry.label.match(/^\d+/)[0];
    const printed = entry.rows.filter((row) => row.marks?.printed).map((row) => row.marks);
    const sheetFor = (index) => sheets[index];
    // The white under a point's last row, up to the next print of the page, is its too: a figure may stand there.
    const tops = body.map(({ index, rows, tables }) => [index, [...rows.map((row) => row.top), ...tables.map((table) => table.box[1])]]);
    const built = points.map((point) => {
      const allocation_text = point.marks.map((row) => row.marks.code ?? row.marks.printed.text).join(" "), allocation = allocation_text ? point.marks.flatMap((row) => allocationOf(row.marks)) : [];
      const answer = [], runs = [];
      let figure = false;
      const add = (more, text) => {
        if (more?.length) { if (runs.length) runs.push({ text: "\n" }); runs.push(...more); }
        if (text) answer.push(text);
      };
      for (const group of grouped(point.rows)) {
        if (group.table) { add(tableRuns(group), tableText(group)); continue; }
        const items = group.rows.flatMap((row) => row.items).filter((item) => !item.leader), sheet = sheetFor(group.page), last = group.rows.at(-1),
          next = Math.min(sheet.frame.height * 0.92, ...(tops.find(([index]) => index === group.page)?.[1] ?? []).filter((top) => top > last.top + 2)),
          cell = { page: group.page, box: [sheet.left + 1.5 * last.main, group.rows[0].top - 2, sheet.right + 4, Math.max(last.bottom, next - 1)] };
        const drawn = cellRuns.figure(cell);
        if (drawn) figure = true;
        add(drawn ? cellRuns(items, cell) : bandRuns(group.rows), fragmentText(items));
      }
      return { point, allocation_text, allocation, answer: answer.join("\n"), answer_runs: merge(runs), figure };
    });
    for (const row of entry.points ?? []) {
      const cell = ({ box }) => (box ? { page: row.page, box } : null);
      built.push({ allocation_text: row.allocation_text, allocation: row.allocation_text ? parseAllocation(row.allocation_text) : [], answer: fragmentText(row.answer.items), guidance: fragmentText(row.guidance.items),
        answer_runs: cellRuns(row.answer.items, cell(row.answer)), guidance_runs: cellRuns(row.guidance.items, cell(row.guidance)),
        figure: cellRuns.figure(cell(row.answer)), items: { marks: row.marks, answer: row.answer.items, guidance: row.guidance.items } });
    }
    const values = built.flatMap((point) => point.allocation), sum = values.reduce((total, token) => total + (token.value ?? 0), 0), diagnostics = [];
    let maximum = null, origin = null, total = null;
    const before = questionSum.get(question) ?? 0;
    questionSum.set(question, before + sum);
    if (entry.points) { /* The table prints one mark to a row and no total. */ }
    else if (coded) {
      if (printed.length === 1 && printed[0].printed.value <= sum) { total = maximum = printed[0].printed.value; origin = "printed_total"; }
      // A total over several parts, or over the whole question, stands beside its last mark.
      else if (printed.length === 1) { diagnostics.push({ kind: "group_total", value: printed[0].printed.value, text: printed[0].printed.text }); if (printed[0].printed.value === before + sum) entry.question_total ??= { value: printed[0].printed.value, text: printed[0].printed.text }; }
      else if (printed.length > 1) { maximum = printed.reduce((n, mark) => n + mark.printed.value, 0); origin = "sum_of_printed_totals"; }
    // Points "(1)" and the part's own "[2]": the square one is the total.
    } else if (printed.some((mark) => /^\(/.test(mark.printed.text)) && printed.some((mark) => /^\[/.test(mark.printed.text))) {
      const totals = printed.filter((mark) => /^\[/.test(mark.printed.text));
      maximum = totals.reduce((n, mark) => n + mark.printed.value, 0); origin = totals.length === 1 ? "printed_total" : "sum_of_printed_totals";
      if (totals.length === 1) total = maximum;
    } else if (values.length === 1 && values[0].value != null) { maximum = values[0].value; origin = "single_allocation"; }
    else if (values.length > 1) { maximum = sum; origin = "sum_of_scalar_points"; diagnostics.push({ kind: "scalar_points_sum", value: sum }); }
    if (entry.shared && maximum === null) {
      diagnostics.push({ kind: "group_total", value: entry.shared.value, text: entry.shared.text });
      if (entry.shared.own) { maximum = entry.shared.own; origin = "points_of_group_total"; }
    }
    if (kept.filter((other) => other.label === entry.label).length > 1) diagnostics.push({ kind: "repeated_label" });
    if (!built.some((point) => point.allocation.length)) diagnostics.push({ kind: "no_allocation" });
    const regions = (items) => [...new Set(items.map((item) => item.page))].flatMap((index) => regionsOf(items.filter((item) => item.page === index), index));
    const only = built.length === 1 ? built[0] : null,
      model = only && /^[A-D]$/.test(only.answer) && maximum === 1 && !coded ? "choice" : "point";
    const itemsOf = (point) => point.items ?? { marks: point.point.marks.flatMap((row) => row.marks.items), answer: point.point.rows.flatMap((row) => row.items), guidance: [] };
    const all = [...entry.labelItems, ...built.flatMap((point) => Object.values(itemsOf(point)).flat())];
    const pagesOf = [...new Set([entry.page, ...all.map((item) => item.page)])].sort((a, b) => a - b);
    return {
      printed_label: entry.label, page_index: entry.page, pages: pagesOf, model,
      maximum_marks: maximum, maximum_origin: origin, printed_total: total,
      answer_text: built.map((point) => point.answer).filter(Boolean).join("\n"),
      guidance_text: built.map((point) => point.guidance).filter(Boolean).join("\n") || null,
      points: built.map((point) => {
        const items = itemsOf(point);
        return { allocation_text: point.allocation_text, allocation: point.allocation, answer: point.answer, guidance: point.guidance || null, alternative: 0,
          answer_runs: point.answer_runs?.length ? point.answer_runs : null, guidance_runs: point.guidance_runs ?? null, ...(point.figure ? { answer_figure: true } : {}),
          regions: { marks: regions(items.marks), answer: regions(items.answer), guidance: regions(items.guidance) } };
      }),
      alternatives: [],
      label_regions: regions(entry.labelItems),
      total_regions: total != null ? regions(printed.flatMap((mark) => mark.items.filter((item) => /[[(]/.test(item.text)))) : [],
      regions: regions(all),
      diagnostics,
      ...(entry.question_total ? { question_total_text: entry.question_total.text } : {}),
    };
  }
  // Each printed line read by itself (lines that built maths ties together as
  // one), its pieces set far apart kept apart: two statements side by side are
  // no one formula.
  function bandRuns(rows) {
    const bands = [];
    for (const row of rows) {
      const items = row.items.filter((item) => !item.leader), before = bands.at(-1);
      if (!items.length) continue;
      const tied = before && row.base - before.base < 0.92 * row.main;
      if (tied) { before.items.push(...items); before.base = row.base; before.tied = true; }
      else bands.push({ items: [...items], base: row.base, main: row.main, tied: row.built });
    }
    const runs = [];
    for (const band of bands) {
      if (runs.length) runs.push({ text: "\n" });
      if (band.tied) { runs.push(...(cellRuns(band.items) ?? [])); continue; }
      // (Raised and lowered print is put on its line's own row, wherever its box stands.)
      const large = band.items.filter((item) => item.size >= 0.8 * band.main), box = large.length ? union(large.map((item) => item.box)) : null, segments = [];
      const items = band.items.map((item) => (box && item.size < 0.8 * band.main ? { ...item, box: [item.box[0], box[1] + 0.5, item.box[2], box[3] - 0.5] } : item)).sort((a, b) => a.box[0] - b.box[0]);
      let reach = null;
      for (const item of items) {
        if (reach === null || inkLeft(item) - reach > 2 * band.main) segments.push([]);
        segments.at(-1).push(item);
        reach = Math.max(reach ?? -Infinity, inkRight(item));
      }
      segments.forEach((segment, at) => {
        // (A lone "or" at the margin is a word before its statement, no second statement.)
        if (at) runs.push({ text: wordPattern.test(segments[at - 1].map((item) => item.text).join("")) ? " " : "    " });
        while (segment.length > 1 && wordPattern.test(segment[0].text)) runs.push({ text: segment.shift().text.trim() + " " });
        runs.push(...raisedWords(segment, band));
      });
    }
    return runs;
  }
  // (A span's box holds the blanks at its ends.)
  function inkLeft(item) { return item.left ?? item.box[0]; }
  function inkRight(item) {
    const blank = item.text.match(/\s*$/)[0].length, length = [...item.text].length;
    return blank && length > blank ? item.box[2] - (blank * Math.min(0.28 * item.size, (item.box[2] - item.box[0]) / length)) : item.box[2];
  }
  // A power in words ("10" with "y-intercept" raised), which no reader of
  // scripts takes: set as one; the print before and after is read as usual.
  function raisedWords(segment, band) {
    const at = segment.findIndex((item) => item.size < 0.8 * band.main && band.base - (item.raw[3] - (item.drop ?? 0)) > 0.2 * band.main && /\p{L}{4,}/u.test(item.text));
    if (at < 1) return cellRuns(segment) ?? [];
    let end = at;
    while (segment[end + 1] && segment[end + 1].size < 0.8 * band.main && band.base - (segment[end + 1].raw[3] - (segment[end + 1].drop ?? 0)) > 0.2 * band.main) end += 1;
    let from = at;
    while (from > 1 && segment[from - 1].size < 0.8 * band.main) from -= 1;
    const before = cellRuns(segment.slice(0, from)) ?? [], last = before.at(-1), base = last?.latex == null ? last?.text.match(/(?:\d+|\p{L})\s*$/u)?.[0] : null;
    if (!base) return cellRuns(segment) ?? [];
    last.text = last.text.slice(0, -base.length);
    const word = segment.slice(from, end + 1).map((item) => item.text).join("").replace(/\s+/g, " ").trim();
    if (/[\\{}$%#&_^~]/.test(word)) return cellRuns(segment) ?? [];
    return [...before, { latex: base.trim() + "^{\\text{" + word + "}}" }, ...(segment.length > end + 1 ? [{ text: " " }, ...raisedWords(segment.slice(end + 1), band)] : [])];
  }
  function allocationOf(marks) {
    if (marks.code) return parseAllocation(marks.code.replace(/([MABCS])\s(?=\d)/g, "$1").replace(/[;/&+]|\bor\b|\band\b/g, " "));
    return [{ text: marks.printed.text, kind: "scalar", value: marks.printed.value, ...(marks.printed.cap ? { cap: true } : {}) }];
  }
  // A point's rows page by page, its tables apart.
  function grouped(rows) {
    const result = [];
    for (const row of rows) {
      const last = result.at(-1);
      if (row.table) result.push({ page: row.page, table: row.table });
      else if (last && !last.table && last.page === row.page) last.rows.push(row);
      else result.push({ page: row.page, rows: [row] });
    }
    return result;
  }
  function tableText({ table }) {
    return table.rows.map((cells) => cells.map((cell) => fragmentText(within(table.items, cell)).replace(/\n/g, " ")).join(" | ")).filter((line) => /[^\s|]/.test(line)).join("\n");
  }
  function tableRuns({ table, page }) {
    const runs = [];
    for (const cells of table.rows) {
      if (!cells.some((cell) => within(table.items, cell).length)) continue;
      if (runs.length) runs.push({ text: "\n" });
      for (const [at, cell] of cells.entries()) {
        if (at) runs.push({ text: " | " });
        runs.push(...(cellRuns(within(table.items, cell), { page, box: cell }) ?? []).map((run) => (run.latex == null ? { text: run.text.replace(/\n/g, " ") } : run)));
      }
    }
    return runs;
  }
  function merge(runs) {
    const result = [];
    for (const run of runs) {
      if (run.latex == null && result.at(-1) && result.at(-1).latex == null) result.at(-1).text += run.text;
      else if (run.latex != null || run.text) result.push(run.latex != null ? { latex: run.latex } : { text: run.text });
    }
    return result;
  }
}
