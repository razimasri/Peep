// IB Diploma written markschemes (Paper 2, Paper 3 and Paper 1B of Biology,
// Chemistry and Physics): the ruled "Question | Answers | Notes | Total" table,
// one row per smallest sub-part. Registered as the ib_markscheme_layout
// component in versions.js; entries have the shared scheme-entry shape of
// mark-scheme.js. Evidence: benchmark/ib-development.md.
import { componentSnapshot } from "../../versions.js";
import { readTextMarkscheme } from "./maths-markscheme.js";
import { readingFrame, fragments, fragmentText, parseAllocation } from "../../scheme-layout.js";
import { schemeCellRuns } from "../../scheme-notation.js";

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
  // (A label is short: answers that stand in the question column, where a page's own header was not read, are none.
  // Biology P3 N20 HL page 8.)
  if (text.length > 30) return null;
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

// Marking points of one row (ib_markscheme_layout 10). In the answers cell each
// point ends with a tick; the print up to it is the point, worth one mark. A
// built formula stands on several baselines with its tick on the main one, so
// the cell is first cut into bands: rows of full-size print whose baselines
// are closer than a line of text is to the next, with small print (scripts,
// the parts of a small fraction) going to the nearest row. Print after the
// last tick, or a cell without ticks, is a point without a mark of its own.
const tick = /[\u2713\u2714]/, tickOnly = /^[\u2713\u2714\s]+$/;
const baseline = (item) => item.box[3] - (item.drop ?? 0.22 * item.size);
function answerPoints(items) {
  if (!items.length) return [];
  const sizes = new Map();
  for (const item of items) sizes.set(item.size, (sizes.get(item.size) ?? 0) + item.text.length);
  const main = [...sizes].sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  for (const item of [...items].filter((item) => item.size >= 0.85 * main || tick.test(item.text)).sort((a, b) => baseline(a) - baseline(b))) {
    const row = rows.find((value) => Math.abs(value.y - baseline(item)) < 2.5);
    if (row) row.items.push(item);
    else rows.push({ y: baseline(item), size: item.size, items: [item] });
  }
  if (!rows.length) rows.push({ y: baseline(items[0]), size: main, items: [] });
  for (const item of items) {
    if (rows.some((row) => row.items.includes(item))) continue;
    rows.reduce((best, row) => (Math.abs(row.y - baseline(item)) < Math.abs(best.y - baseline(item)) ? row : best)).items.push(item);
  }
  for (const row of rows) row.size = Math.max(main, ...row.items.filter((item) => !tick.test(item.text)).map((item) => item.size));
  const bands = [];
  rows.forEach((row, at) => {
    const before = rows[at - 1];
    if (before && row.y - before.y < 0.95 * Math.max(row.size, before.size)) bands.at(-1).push(row);
    else bands.push([row]);
  });
  const points = [];
  let open = [];
  // A cell without ticks whose lines end with ";" (Biology from N20): each ";" at a line's end closes a point,
  // but an "OR" below it carries the same point on.
  const texts = bands.map((band) => fragmentText(band.flatMap((row) => row.items)));
  if (!items.some((item) => tick.test(item.text)) && texts.some((text) => /;$/.test(text))) {
    bands.forEach((band, at) => {
      open.push(...band.flatMap((row) => row.items));
      const closed = /;$/.test(texts[at]) && !/^OR\b/.test(texts[at + 1] ?? "");
      if (!closed && at < bands.length - 1) return;
      points.push({ items: open, marked: closed });
      open = [];
    });
    return points;
  }
  for (const band of bands) {
    const ends = band.flatMap((row) => row.items.filter((item) => tick.test(item.text) && (tickOnly.test(item.text) || /[\u2713\u2714]\s*$/.test(item.text))).map((item) => ({ row, item })))
      .sort((a, b) => a.row.y - b.row.y || a.item.box[0] - b.item.box[0]);
    if (!ends.length) { open.push(...band.flatMap((row) => row.items)); continue; }
    const parts = ends.map(() => []), after = [];
    for (const row of band) {
      // (The ticks of the nearest baseline; on it, the first tick at or after the print.)
      const y = ends.reduce((best, end) => (Math.abs(end.row.y - row.y) < Math.abs(best - row.y) ? end.row.y : best), ends[0].row.y);
      const level = ends.map((end, index) => ({ end, index })).filter(({ end }) => end.row.y === y);
      for (const item of row.items) {
        // (Beside the tick's own line the band's other rows are whole: a numerator may reach past the tick.)
        const at = level.find(({ end }) => item === end.item || item.box[0] < end.item.box[0]) ?? (row.y === y ? null : level.at(-1));
        if (at) parts[at.index].push(item);
        else after.push(item);
      }
    }
    parts.forEach((part, index) => {
      points.push({ items: [...(index ? [] : open), ...part], marked: true });
      if (!index) open = [];
    });
    open = after;
  }
  // Print after the last tick: closing marks belong to the point before; anything else is a point of its own.
  if (open.length && points.length && /^[\s»«>)\].,;]*$/.test(open.map((item) => item.text).join(""))) points.at(-1).items.push(...open);
  else if (open.length) points.push({ items: open, marked: false });
  return points;
}

// Notes of one row in paragraphs (a gap of more than a line between rows).
function noteParagraphs(items) {
  const sorted = [...items].sort((a, b) => baseline(a) - baseline(b)), groups = [];
  let last = null;
  for (const item of sorted) {
    if (last == null || baseline(item) - last > 1.6 * item.size) groups.push([]);
    groups.at(-1).push(item);
    last = baseline(item);
  }
  return groups;
}

const union = (boxes) => [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];
const regionsOf = (items) => [...new Set(items.map((item) => item.page))].map((page) => ({ page, box: union(items.filter((item) => item.page === page).map((item) => item.raw)) }));

// The row's points with their runs (scheme-notation.js, as the ruled Cambridge
// schemes have them). The ticks themselves are not print of the answer: each
// is its point's one mark. The notes stand on the first point, but a paragraph
// that begins with one point's number ("MP2 …", "For MP2 …") stands on that
// point where the cell has no alternative routes. A cell the notation reader
// cannot read keeps its plain text as its one run.
function entryPoints(cells, cellRuns) {
  const runs = (items) => {
    if (!items.length) return null;
    let read = null;
    try { read = cellRuns(items, null); } catch { read = null; }
    // (The notes are italic print, which the notation reader takes for letters of a formula: a formula that
    // spells a word, "AcceptNO_{2}^{+}", "useof", is prose read as maths, and the cell keeps its plain text.)
    const prose = (latex) => /(?<![\\A-Za-z])[A-Za-z]?[a-z]{4,}/.test(latex
      .replace(/\\(?:text|mathrm|ce|pu|operatorname|mathbf|textbf|mathit)\{[^{}]*\}/g, "").replace(/_\{[A-Za-z ]+\}/g, ""));
    // (So does one that took a bold word, "0.15 OR 0.065", for bold letters.)
    if (read?.some((run) => run.latex != null && (prose(run.latex) || /(?:\\mathbf\{[A-Za-z]\}){2}/.test(run.latex) ||
      // (Nor is a formula of misdecoded Cambria Math letters, which arrive as Hangul syllables, set as maths.)
      /[\uac00-\ud7af]/.test(run.latex)))) read = null;
    return read ?? [{ text: fragmentText(items) }];
  };
  const headings = (items) => fragmentText(items).split("\n").filter((row) => /^ALTERNATIVE\b/i.test(row.trim())).length;
  let routes = 0;
  const points = answerPoints(cells.answers).map(({ items, marked }) => {
    const print = items.filter((item) => !tickOnly.test(item.text));
    routes += headings(print);
    return { print, marked, alternative: routes, notes: [] };
  });
  if (cells.notes.length && !points.length) points.push({ print: [], marked: false, alternative: 0, notes: [] });
  for (const paragraph of noteParagraphs(cells.notes)) {
    const text = fragmentText(paragraph), named = /^(?:For\s+)?MP\s?(\d)\b/.exec(text), others = [...text.matchAll(/\bMP\s?(\d)\b/g)].map((m) => m[1]);
    const at = named && !routes && others.every((n) => n === named[1]) && points[Number(named[1]) - 1] ? Number(named[1]) - 1 : 0;
    points[at].notes.push(...paragraph);
  }
  return points.map(({ print, marked, alternative, notes }) => ({
    allocation_text: marked ? "1" : "",
    allocation: marked ? parseAllocation("1") : [],
    answer: fragmentText(print),
    guidance: fragmentText(notes) || null,
    alternative,
    answer_runs: runs(print),
    guidance_runs: runs(notes),
    regions: { marks: [], answer: regionsOf(print), guidance: regionsOf(notes) },
  }));
}

// A landscape page set through /Rotate (Chemistry M17, M18; Biology N16, N18)
// reports its table across the print: each reported row is a column of the
// printed table, and its cells are that column's rows. The table as printed,
// in reading coordinates: the columns that cross the whole table, cut at the
// cells of the one with most.
function printedTable(table, frame) {
  if (frame.rotation !== 90 && frame.rotation !== 270) return table;
  const whole = table.rows.filter((row) => Math.abs(row.bbox[0] - table.bbox[0]) < 2 && Math.abs(row.bbox[2] - table.bbox[2]) < 2);
  const finest = whole.map((row) => row.cells.filter(Boolean)).sort((a, b) => b.length - a.length)[0] ?? [];
  const rows = finest.map((cell) => ({
    bbox: frame.box([cell[0], table.bbox[1], cell[2], table.bbox[3]]),
    cells: whole.map((row) => frame.box([cell[0], row.bbox[1], cell[2], row.bbox[3]])).sort((a, b) => a[0] - b[0]),
  })).sort((a, b) => a.bbox[1] - b.bbox[1]);
  return { ...table, bbox: frame.box(table.bbox), rows };
}

// pages: [{ pageText, tables, paths, images }]. Each table row is one entry; a row whose
// question cell is empty continues the previous entry (across a page break).
export function readMarkscheme(pages) {
  const entries = [], issues = [];
  const cellRuns = schemeCellRuns(pages), cellsOf = new Map();
  let current = null, frame = null;
  pages.forEach(({ pageText, tables }, page_index) => {
    // (Each span's fragment for the notation reader, in reading coordinates.)
    const turn = readingFrame(pageText);
    const items = new Map(fragments(pageText, turn).map((item) => [item.line + ":" + item.span, { ...item, page: page_index }]));
    const spans = Object.entries(pageText.lines).flatMap(([line, value]) => value.spans.map((span, index) => ({ span, key: line + ":" + index })))
      .filter(({ span }) => clean(span.text).trim())
      .map(({ span, key }) => ({ text: clean(span.text), box: turn.box(span.bbox), key, item: items.get(key) }))
      .map((span) => ({ ...span, y: (span.box[1] + span.box[3]) / 2 }));
    const used = new Set();
    for (const reported of tables?.tables ?? []) {
      const table = printedTable(reported, turn);
      if (!table.rows.length) continue;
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
        // (A later page's print stands below the first page's, as in scheme-layout.js.)
        const keep = (entry) => {
          const cells = cellsOf.get(entry) ?? cellsOf.set(entry, { answers: [], notes: [], keys: [] }).get(entry), down = 10000 * (page_index - entry.page_index);
          for (const name of ["answers", "notes"])
            cells[name].push(...column[name].filter((span) => span.item).map(({ item }) => ({ ...item, box: [item.box[0], item.box[1] + down, item.box[2], item.box[3] + down] })));
          cells.keys.push(...inside.map((span) => page_index + ":" + span.key));
        };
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
          keep(current);
        } else if (current && (continued || !column.question.length) && (answer || guidance || printed)) {
          if (answer) current.answer_text = [current.answer_text, answer].filter(Boolean).join("\n");
          if (guidance) current.guidance_text = [current.guidance_text, guidance].filter(Boolean).join("\n");
          if (current.maximum_marks == null && marks) {
            current.maximum_marks = Number(marks);
            current.printed_total = printed;
          }
          if (!current.pages.includes(page_index)) current.pages.push(page_index);
          keep(current);
        } else if (column.question.length)
          issues.push({ reason: "Unreadable question label", page_index, text: columnText(column.question) });
      }
    }
  });
  // A guidance page may show a sample row ("4. (b)(ii)", Design technology and
  // Sports science); the answers begin with question 1.
  const first = entries.findIndex((entry) => /^1(?:\(|$)/.test(entry.printed_label));
  if (first > 0) entries.splice(0, first);
  const owned = new Set();
  for (const entry of entries) {
    const cells = cellsOf.get(entry);
    entry.points = entryPoints(cells, cellRuns);
    for (const key of cells.keys) owned.add(key);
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
  // Every printed line with print no row took (covers, headings, running heads).
  const unassigned = pages.map(({ pageText }, page_index) => ({
    page_index,
    line_ids: Object.entries(pageText.lines)
      .filter(([id, line]) => line.spans.some((span, index) => (span.decoded_text ?? span.text ?? "").trim() && !owned.has(page_index + ":" + id + ":" + index)))
      .map(([id]) => id),
  }));
  return { schema_version: 2, variant: "ib_markscheme_table", route: "ib/scheme",
    components: componentSnapshot("ib_markscheme"), entries, levels: [], page_kinds: [], unassigned, issues };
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
