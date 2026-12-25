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
import { readingFrame, fragments, fragmentText, parseAllocation, regionsOf } from "./scheme-layout.js";
import { schemeCellRuns } from "./scheme-notation.js";

const partToken = "\\((?:[a-z]|[ivx]{2,5})\\)";
const labelRun = new RegExp(`^(?:${partToken}\\s*)+$`);
const code = "\\(?\\*?D?(?:SC|[MABCS])\\s?\\d(?:\\s?(?:ft|FT|f\\.t\\.|dep))?\\*?\\)?";
const bracket = "\\[\\s*(?:max(?:imum)?\\.?\\s*|any\\s*)?\\d{1,2}\\s*(?:max(?:imum)?\\.?|marks?)?\\s*\\]|\\(\\s*(?:max\\.?\\s*)?\\d{1,2}\\s*(?:max\\.?)?\\s*\\)";
const codes = `${code}(?:\\s*(?:[,;/&+]|or|and)?\\s*${code})*`;
const markPattern = new RegExp(`^(?:(${codes})\\s*(${bracket})?|(${bracket}))$`);
const totalPattern = /^[[(]?\s*(?:question\s*)?total\s*(?:for question\s*\d+)?\s*(?:marks?)?\s*[:=\u2013-]?\s*[[(]?\s*(\d{1,3})\s*(?:marks?)?\s*[\])]*$/i;
const leader = /(?:\.\s?){5,}|(?:\u2026\s?){2,}/;
// A line about the point above it, not the start of the next one.
const notePattern = /^\s*[[(]?\s*(?:allow|accept|do not|don.t|not\b|ignore|reject|no (?:credit|mark|e\.?c\.?f)|award|penali[sz]e|credit|max(?:imum)?\b|if\b|e\.?c\.?f|n\.?b\.?\b|note\b|treat|condone|\u2013\s?1|-\s?1)/i;

// The page's header box, margins and body, in reading coordinates. Null when
// the page carries no such header.
function sheetOf({ pageText, tables }) {
  const frame = readingFrame(pageText), items = fragments(pageText, frame), height = frame.height,
    middle = (item) => (item.box[1] + item.box[3]) / 2,
    word = items.find((item) => /^\s*Syllabus\b/i.test(item.text) && item.box[1] < 0.14 * height);
  if (!word) return null;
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
  return { frame, top: top + 1, left, right, paper };
}

const furniture = (item, frame) => {
  const text = item.text.trim();
  return (item.box[1] > 0.88 * frame.height && /^\u00a9|UCLES|International Examinations|University of Cambridge/.test(text)) ||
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
    const size = first.size || 11, lead = text.match(new RegExp(`^\\s*(?:\\d{1,2}(?=[\\s(]))?\\s*(?:${partToken}\\s*)*`))?.[0] ?? "";
    if (lead.trim() && first.bbox[0] < sheet.left + 5.5 * size && (/^\s*\(/.test(lead) || Math.abs(first.bbox[0] - sheet.left) < 0.8 * size)) {
      at.add(lead.length);
      const number = lead.match(/^\s*\d{1,2}\s*/)?.[0].length;
      if (number) at.add(number);
    }
    for (const found of text.matchAll(new RegExp(leader, "g"))) { at.add(found.index); at.add(found.index + found[0].length); }
    const close = text.match(new RegExp(`(?:^|\\s{2,}|\\.)\\s*((?:${codes})?\\s*(?:${bracket})?)\\s*$`));
    if (close?.[1]?.trim()) {
      const from = text.lastIndexOf(close[1]), glyph = glyphs[from + (close[1].length - close[1].trimStart().length)];
      if (glyph && glyph.bbox[0] > zone && !(from && /\S/.test(text[from - 1]) && text[from - 1] !== ".")) at.add(from);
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
function printedRows(items, main) {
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
  for (const row of rows) {
    row.items.sort((a, b) => a.box[0] - b.box[0]);
    row.top = Math.min(...row.items.map((item) => item.box[1]));
    row.bottom = Math.max(...row.items.map((item) => item.box[3]));
  }
  return rows.sort((a, b) => a.base - b.base);
}

// The marks at a row's right end, taken off the row.
function rowMarks(row, sheet, main) {
  const zone = sheet.left + 0.72 * (sheet.right - sheet.left), list = row.items;
  let found = null;
  for (let at = list.length - 1; at >= 0 && list[at].box[0] > zone; at--) {
    const own = list.slice(at), text = fragmentText(own).replace(/\n/g, " "), before = list[at - 1];
    if (!markPattern.test(text) && !totalPattern.test(text)) continue;
    if (before && !before.leader && list[at].box[0] - before.box[2] < 0.7 * main && !/^\[/.test(text)) continue;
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
    const rows = [];
    for (const cell of [...table.cells].sort((a, b) => a[1] - b[1] || a[0] - b[0])) {
      const row = rows.find((other) => Math.abs(other[0][1] - cell[1]) < 2);
      if (row) row.push(cell); else rows.push([cell]);
    }
    return { ...table, items: inside, rows: rows.map((row) => row.sort((a, b) => a[0] - b[0])) };
  }).filter((table) => table.items.length && table.cells.length >= 2);
}
const within = (items, box) => items.filter((item) => { const x = (item.box[0] + Math.min(item.box[2], item.box[0] + 8)) / 2, y = (item.box[1] + item.box[3]) / 2; return x >= box[0] - 1 && x < box[2] && y >= box[1] && y < box[3]; });

// The columns of a ruled marking table inside an outline (Physics Paper 5:
// "Part | Mark | Expected Answer | Additional Guidance"), or null.
function gridColumns(table) {
  const names = [["part", /^(?:Part|Question)$/i], ["marks", /^Marks?$/i], ["answer", /^(?:Expected )?Answers?$|^Marking points?$|^Indicative material$/i], ["guidance", /^(?:Additional |Extra )?(?:Guidance|Information|Comments?|Notes?)$/i]];
  const columns = table.rows[0].map((cell) => ({ box: cell, name: names.find(([, pattern]) => pattern.test(fragmentText(within(table.items, cell))))?.[0] }));
  return columns.every((column) => column.name) && ["part", "marks", "answer"].every((name) => columns.some((column) => column.name === name)) ? columns.map(({ name, box }) => ({ name, left: box[0], right: box[2] })) : null;
}

export function readSchemeOutline(source, layout) {
  const sheets = source.map(sheetOf), bodies = sheets.filter(Boolean);
  if (!bodies.length || bodies.some(({ frame }) => frame.width > frame.height)) return null;
  // One file with several papers' schemes is left to the scoped reader.
  if (new Set(bodies.map(({ paper }) => paper.match(/\d+/)?.[0] ?? "")).size > 1) return null;
  const pages = source.map((page, index) => (sheets[index] ? cutPage(page, sheets[index]) : page));
  const entries = [], owned = new Set(), key = (item) => JSON.stringify([item.page, item.line, item.span]);
  const body = [];
  let labels = 0, bold = 0;
  for (const [index, sheet] of sheets.entries()) {
    if (!sheet) continue;
    const { frame } = sheet, items = fragments(pages[index].pageText, frame).map((item) => ({ ...item, page: index, leader: new RegExp(`^\\s*(?:${leader.source})\\s*$`).test(item.text) }))
      .filter((item) => (item.box[1] + item.box[3]) / 2 > sheet.top && !furniture(item, frame));
    if (items.some((item) => /^(?:Key|Question Number)$/i.test(item.text.trim()))) return null;
    const main = middleSize(items), tables = bodyTables(pages[index], sheet, items), held = new Set(tables.flatMap((table) => table.items));
    const rows = printedRows(items.filter((item) => !held.has(item)), main);
    for (const row of rows) for (const item of row.items)
      if (labelRun.test(item.text.trim()) && item.box[0] < sheet.left + 5.5 * main && row.items[0].box[0] >= item.box[0] - 60) { labels += 1; if (item.bold) bold += 1; }
    body.push({ index, sheet, main, rows, tables });
  }
  const boldLabels = labels > 0 && bold >= 0.75 * labels;

  // The label at a row's start: question number and parts, taken off the row.
  let root = null, letter = null, roman = null;
  const labelOf = (row, sheet, main) => {
    const taken = [], parts = [];
    let number = null;
    for (const item of row.items) {
      const text = item.text.trim(), x = item.box[0];
      if (!taken.length && /^\d{1,2}\.?$/.test(text) && Math.abs(x - sheet.left) < 0.8 * main) {
        const value = Number.parseInt(text, 10);
        if (value && value <= 40 && (root === null ? value <= 3 : value >= Number(root) && value <= Number(root) + 3)) { number = String(value); taken.push(item); continue; }
      }
      if (labelRun.test(text) && x < sheet.left + 5.5 * main && (!boldLabels || item.bold)) { parts.push(...[...text.matchAll(/\(([a-z]+)\)/g)].map((match) => ({ token: match[1], x }))); taken.push(item); continue; }
      break;
    }
    if (!taken.length || (!number && root === null)) return null;
    if (number && number !== root) { root = number; letter = roman = null; }
    else if (number && !parts.length) return { label: null, taken };
    for (const { token, x } of parts) {
      const numeral = /^[ivx]+$/.test(token), next = letter ? String.fromCharCode(letter.charCodeAt(0) + 1) : "a";
      // (i), (v) and (x) are letters only where the letters have come that far.
      if (numeral && (token.length > 1 || token !== next || (roman !== null && x > sheet.left + 2.8 * main))) roman = token;
      else { letter = token; roman = null; }
    }
    return { label: root + (letter ? "(" + letter + ")" : "") + (roman ? "(" + roman + ")" : ""), taken };
  };

  // The body as a run of blocks under their labels.
  let current = null, grid = null, closed = false;
  const open = (label, page) => {
    const same = entries.find((entry) => entry.label === label);
    current = { label, page, rows: [], labelItems: [], totals: [], again: Boolean(same) };
    entries.push(current);
    closed = false;
    return current;
  };
  for (const { index, sheet, main, rows, tables } of body) {
    const blocks = [...rows.map((row) => ({ row, y: row.base })), ...tables.map((table) => ({ table, y: table.box[1] }))].sort((a, b) => a.y - b.y);
    for (const { row, table } of blocks) {
      if (table) {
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
        if (row.items.length && current) current.rows.push({ page: index, items: row.items, marks: null, top: row.top, bottom: row.bottom, base: row.base, main });
        closed = true;
        continue;
      }
      // Print after a question's total and before the next label is no part's.
      if (!current || (closed && !found)) { if (!marks) continue; if (!current) continue; }
      current.rows.push({ page: index, items: row.items, marks, top: row.top, bottom: row.bottom, base: row.base, main });
    }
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
        const found = labelOf({ items: part.items.map((item) => ({ ...item, bold: true })) }, { left: columns[0].left }, 40);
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
      const before = result.at(-1)?.at(-1), apart = !before || before.page !== row.page || row.table || before.table || row.base - before.base > 1.55 * 1.15 * row.main;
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
        if (cellRuns.figure(cell)) figure = true;
        add(cellRuns(items, cell), fragmentText(items));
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
    } else if (values.length === 1 && values[0].value != null) { maximum = values[0].value; origin = "single_allocation"; }
    else if (values.length > 1) { maximum = sum; origin = "sum_of_scalar_points"; diagnostics.push({ kind: "scalar_points_sum", value: sum }); }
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
