// Cambridge principal examiner reports (*_er.pdf): the text of each paper under
// its printed headings. Prose is kept as printed; formulas set as separate
// pieces stay in reading order and may need the original beside them.
import { components as registry } from "./versions.js";

// "Papers 0486/01 and 0486/04" head one report on both.
const paperHeading = /^Papers?\s+\d{4}\s*\/\s*\d{1,2}(?!.*\.{4})/i;
const sectionHeading = /^(Key\s+messages?(?:\s+for\s+candidates|\s+and\s+general\s+comments)?|General(?:\s+comments?)?|Comments\s+on\s+.{3,60}|(?:Section|Part|Exercise|Task|Assignment|Depth\s+Study)\s+[A-Z0-9]\b.*)\s*[:.]?$/i;
const questionHeading = /^Questions?\s+[A-Z]?\d{1,2}\b.{0,60}$/i;
// Standing alone, without bold type or with a long title: the number, or the
// number and a title.
const loneQuestion = /^[Qq]uestions?\s+[A-Z]?\d{1,2}(?:\s*\([a-z]+\))*(?:\s*[:–-]\s*[^\sa-z].{0,80}[^.\s])?$/;
// A printed bullet or part label starts its own paragraph however tight the lines are.
const itemStart = /^(?:[•●▪◦]|\([a-z]\)|\([ivx]+\))(?:\s|$)/;

// The font most of the text is set in. Subset fonts often hide their weight, so
// a heading is a line set wholly in bold or wholly in another font.
export function bodyFont(pages) {
  const counts = new Map();
  for (const { lines } of pages) for (const { font, text } of lines) if (font) counts.set(font, (counts.get(font) ?? 0) + text.length);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
}

// Pieces of one printed line in order.
export function printedLines({ lines }, body) {
  const rows = [];
  for (const line of [...lines].sort((a, b) => a.bbox[3] - b.bbox[3] || a.bbox[0] - b.bbox[0])) {
    const row = rows.at(-1);
    if (row && Math.abs(line.bbox[3] - row.bottom) < 3) { row.pieces.push(line); continue; }
    rows.push({ bottom: line.bbox[3], pieces: [line] });
  }
  return rows.map(({ pieces }) => {
    pieces.sort((a, b) => a.bbox[0] - b.bbox[0]);
    // A glyph that cannot be read, alone before its text, is a drawn bullet.
    if (pieces.length > 1 && pieces[0].text.trim() === "\ufffd") pieces[0] = { ...pieces[0], text: "•" };
    return { pieces, text: pieces.map(piece => piece.text.trim()).join(" ").replace(/\s+/g, " ").trim(), bold: pieces.every(piece => piece.bold || (piece.font && piece.font !== body)),
      top: Math.min(...pieces.map(piece => piece.bbox[1])), bottom: Math.max(...pieces.map(piece => piece.bbox[3])) };
  }).filter(row => row.text);
}

// A passage set in another font than the body reads as bold throughout: its long
// lines are prose where their paragraph closes with a full stop.
function sentence(rows, index) {
  if (rows[index].text.length <= 60) return false;
  let end = index;
  while (rows[end + 1]?.bold && rows[end + 1].top - rows[end].bottom < 6) end++;
  const next = rows[end + 1];
  return /[a-z)]{2}\.\s+[A-Z]|\.$/.test(rows[index].text) || /\.$/.test(rows[end].text) || (next?.top - rows[end].bottom < 6 && /^[a-z(]/.test(next.text));
}

export function readReport(pages) {
  const papers = [];
  let paper = null, section = null, last = null, joint = false;
  // The running head repeats above every page, the copyright line below it.
  const heads = new Map();
  const body = bodyFont(pages);
  const read = pages.map(page => ({ page: page.page, rows: printedLines(page, body) }));
  for (const { rows } of read) for (const { text, top } of rows) if (top < 52 || top > 790) heads.set(text, (heads.get(text) ?? 0) + 1);
  const running = (row) => (row.top < 52 || row.top > 790) && (read.length < 3 || heads.get(row.text) > 1 || /^(?:\d+\s+)?©|Examiner Report|^\d+$/.test(row.text));
  const open = (title, kind, page) => { section = { title, kind, page, paragraphs: [] }; paper.sections.push(section); last = null; };
  for (const { page, rows } of read) {
    for (const [index, row] of rows.entries()) {
      if (running(row)) continue;
      if (paperHeading.test(row.text) && (row.bold || row.text.length < 20)) {
        const named = [...row.text.matchAll(/(\d{4})\s*\/\s*0?(\d{1,2})/g)];
        const code = named[0][1], label = [...new Set(named.map(([, , number]) => number))].join("+");
        // Two headings, one under the other, head one report on both papers.
        if (paper && !paper.sections.length && paper.page === page && paper.code === code && !paper.label.split("+").includes(label)) {
          paper.label += "+" + label;
          joint = true;
          continue;
        }
        // The heading may repeat at the top of a continued page.
        if (paper?.label !== label || paper.code !== code) {
          // The subject's name in capitals stands above each paper's heading.
          if (section?.paragraphs.length && !/[a-z]/.test(section.paragraphs.at(-1))) section.paragraphs.pop();
          paper = { code, label, title: "", page, sections: [] };
          papers.push(paper);
          joint = false;
          section = last = null;
        }
        continue;
      }
      if (!paper) continue;
      if (row.bold && /^[A-Z]/.test(row.text) && sectionHeading.test(row.text) && !sentence(rows, index)) {
        open(row.text.replace(/[:.]$/, ""), /^key/i.test(row.text) ? "key" : /^general/i.test(row.text) ? "general" : "comments", page);
        continue;
      }
      const apart = (other) => !other || Math.max(row.top - other.bottom, other.top - row.bottom) >= 6;
      if ((row.bold && questionHeading.test(row.text)) || (loneQuestion.test(row.text) && apart(rows[index - 1]) && apart(rows[index + 1]))) {
        open(row.text, "question", page);
        continue;
      }
      if (!section) {
        if (row.bold && (!paper.title || joint) && !/^(?:(?:Question|Number|Key)\s*)+$/i.test(row.text)) {
          // Some titles repeat the paper number: "11 The Family", "Written Examination 13".
          const title = row.text.split(" ").filter((word, at, words) => word !== paper.label || (at && at < words.length - 1)).join(" ");
          paper.title = [paper.title, title].filter(Boolean).join(" and ");
          joint = false;
          continue;
        }
        // A multiple-choice key table stands between the title and the comments.
        if (/^(?:(?:Question|Number|Key)\s*)+$/i.test(row.text) || /^(?:\d{1,2}\s+[A-D]\b\s*)+$/.test(row.text)) continue;
        open("", "general", page);
      }
      const continues = last && !itemStart.test(row.text) && (last.page === page ? row.top - last.bottom < 6 : /^[a-z]/.test(row.text) && !/[.:?!]$/.test(section.paragraphs.at(-1)));
      if (continues) section.paragraphs[section.paragraphs.length - 1] += " " + row.text;
      else section.paragraphs.push(row.text);
      last = { bottom: row.bottom, page };
    }
  }
  for (const entry of papers) entry.sections = entry.sections.filter(({ paragraphs, kind }) => paragraphs.length || kind === "comments" || kind === "question");
  return { reader: "report_layout", version: registry.report_layout.version, papers };
}
