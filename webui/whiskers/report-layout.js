// Cambridge principal examiner reports (*_er.pdf): the text of each paper under
// its printed headings. Prose is kept as printed; formulas set as separate
// pieces stay in reading order and may need the original beside them.
import { components as registry } from "./versions.js";

const paperHeading = /^Paper\s+(\d{4})\s*\/\s*0?(\d{1,2})\b/i;
const sectionHeading = /^(Key\s+messages?|General(?:\s+comments?)?|Comments\s+on\s+(?:specific|individual)\s+questions?|(?:Section|Part|Exercise)\s+[A-Z0-9]\b.*)\s*:?$/i;
const questionHeading = /^Questions?\s+\d{1,2}\b.{0,60}$/i;
// A printed bullet or part label starts its own paragraph however tight the lines are.
const itemStart = /^(?:[•●▪◦]|\([a-z]\)|\([ivx]+\))(?:\s|$)/;

// The font most of the text is set in. Subset fonts often hide their weight, so
// a heading is a line set wholly in bold or wholly in another font.
function bodyFont(pages) {
  const counts = new Map();
  for (const { lines } of pages) for (const { font, text } of lines) if (font) counts.set(font, (counts.get(font) ?? 0) + text.length);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
}

// Pieces of one printed line in order.
function printedLines({ lines }, body) {
  const rows = [];
  for (const line of [...lines].sort((a, b) => a.bbox[3] - b.bbox[3] || a.bbox[0] - b.bbox[0])) {
    const row = rows.at(-1);
    if (row && Math.abs(line.bbox[3] - row.bottom) < 3) { row.pieces.push(line); continue; }
    rows.push({ bottom: line.bbox[3], pieces: [line] });
  }
  return rows.map(({ pieces }) => {
    pieces.sort((a, b) => a.bbox[0] - b.bbox[0]);
    return { text: pieces.map(piece => piece.text.trim()).join(" ").replace(/\s+/g, " ").trim(), bold: pieces.every(piece => piece.bold || (piece.font && piece.font !== body)),
      top: Math.min(...pieces.map(piece => piece.bbox[1])), bottom: Math.max(...pieces.map(piece => piece.bbox[3])) };
  }).filter(row => row.text);
}

export function readReport(pages) {
  const papers = [];
  let paper = null, section = null, last = null;
  // The running head repeats above every page, the copyright line below it.
  const heads = new Map();
  const body = bodyFont(pages);
  const read = pages.map(page => ({ page: page.page, rows: printedLines(page, body) }));
  for (const { rows } of read) for (const { text, top } of rows) if (top < 52 || top > 790) heads.set(text, (heads.get(text) ?? 0) + 1);
  const running = (row) => (row.top < 52 || row.top > 790) && (read.length < 3 || heads.get(row.text) > 1 || /^©|Examiner Report|^\d+$/.test(row.text));
  const open = (title, kind, page) => { section = { title, kind, page, paragraphs: [] }; paper.sections.push(section); last = null; };
  for (const { page, rows } of read) {
    for (const row of rows) {
      if (running(row)) continue;
      const found = row.text.match(paperHeading);
      if (found && (row.bold || row.text.length < 20)) {
        // The heading may repeat at the top of a continued page.
        if (paper?.label !== found[2] || paper.code !== found[1]) {
          // The subject's name in capitals stands above each paper's heading.
          if (section?.paragraphs.length && !/[a-z]/.test(section.paragraphs.at(-1))) section.paragraphs.pop();
          paper = { code: found[1], label: found[2], title: "", page, sections: [] };
          papers.push(paper);
          section = last = null;
        }
        continue;
      }
      if (!paper) continue;
      if (row.bold && sectionHeading.test(row.text)) {
        open(row.text.replace(/:$/, ""), /^key/i.test(row.text) ? "key" : /^general/i.test(row.text) ? "general" : "comments", page);
        continue;
      }
      if (row.bold && questionHeading.test(row.text)) { open(row.text, "question", page); continue; }
      if (!section) {
        if (row.bold && !paper.title && !/^(?:Question|Number|Key)\b/i.test(row.text)) {
          // Some titles repeat the paper number: "11 The Family", "Written Examination 13".
          paper.title = row.text.split(" ").filter((word, at, words) => word !== paper.label || (at && at < words.length - 1)).join(" ");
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
  for (const entry of papers) entry.sections = entry.sections.filter(({ paragraphs, kind }) => paragraphs.length || kind === "comments");
  return { reader: "report_layout", version: registry.report_layout.version, papers };
}
