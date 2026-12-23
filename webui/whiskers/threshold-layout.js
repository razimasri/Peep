// Cambridge grade threshold sheets (*_gt.pdf): the component and option tables
// as printed (schema/grade-thresholds.md). Input is page text with boxes from
// either evidence provider; nothing here derives a grade the sheet leaves out.
import { components as registry } from "./versions.js";

const monthSeries = { february: "m", march: "m", may: "s", june: "s", october: "w", november: "w" };
const grade = /^(?:[A-G]\*?|(?:[A-G]\*?){2}|[a-e]|[1-9](?:[-–][1-9])?|M|P|Distinction|Merit|Pass)$/;
const blank = /^(?:[-–—−]|n\/a)$/i;
const middle = (box, axis) => (box[axis] + box[axis + 2]) / 2;

// Words with their own boxes; a provider may join several cells into one line.
function words(lines) {
  return lines.flatMap(({ text, bbox }) => {
    if (bbox[3] - bbox[1] > 40) return []; // watermarks
    const width = (bbox[2] - bbox[0]) / Math.max(1, text.length);
    return [...text.matchAll(/\S+/g)].map(({ 0: word, index }) => ({ text: word,
      bbox: [bbox[0] + index * width, bbox[1], bbox[0] + (index + word.length) * width, bbox[3]] }));
  });
}

function rowsOf(lines) {
  const rows = [];
  for (const word of words(lines).sort((a, b) => middle(a.bbox, 1) - middle(b.bbox, 1))) {
    const y = middle(word.bbox, 1), row = rows.at(-1);
    if (row && y - row.y <= 3) row.words.push(word);
    else rows.push({ y, words: [word] });
  }
  for (const row of rows) row.words.sort((a, b) => a.bbox[0] - b.bbox[0]);
  return rows;
}

// Which scale a grade belongs to: capitals, lower case (AS), numbers, or a
// speaking endorsement's Distinction, Merit and Pass (also printed D, M, P).
const scaleOf = (name) => /^\d/.test(name) ? "number" : /^[a-e]$/.test(name) ? "lower" : "upper";
const order = (name) => /^\d/.test(name) ? Number(name[0])
  : [...name.matchAll(/([A-Ga-g])(\*?)/g)].reduce((sum, [, letter, star]) => sum + letter.toLowerCase().charCodeAt(0) * 2 - (star ? 1 : 0), 0);
const award = /^(?:D,M,P|Distinction,Merit,Pass)$/;
// Letters run down from A; numbers from 9, or up from 1 for an endorsement.
function inOrder(names) {
  if (award.test(names.join())) return true;
  if (names.some(name => /^(?:M|P|Distinction|Merit|Pass)$/.test(name))) return false;
  for (const scale of ["upper", "lower", "number"]) {
    const values = names.filter(name => scaleOf(name) === scale).map(order);
    const up = values.every((value, i) => !i || value > values[i - 1]), down = values.every((value, i) => !i || value < values[i - 1]);
    if (!(up || (scale === "number" && down))) return false;
  }
  return true;
}

// A header row: three or more grades in order, and no other number in the row.
function header(row) {
  const cells = row.words.filter(({ text }) => grade.test(text));
  if (cells.length < 3 || row.words.some(({ text }) => /\d/.test(text) && !grade.test(text))) return null;
  if (!inOrder(cells.map(({ text }) => text))) return null;
  const columns = cells.map(({ text, bbox }) => ({ grade: text.replace("–", "-"), x: middle(bbox, 0) }));
  const gap = Math.min(...columns.slice(1).map((column, i) => column.x - columns[i].x));
  return gap > 8 ? { columns, gap, left: columns[0].x - Math.min(gap / 2, 24) } : null;
}

export function readThresholds(pages) {
  const text = pages.map(({ lines }) => lines.map(line => line.text).join(" ")).join(" ").replace(/\s+/g, " ");
  const statement = text.match(/thresholds\s+taken\s+for\s+Syllabus\s+(\d{4}(?:\s*(?:\/|and|&|,)\s*\d{4})*)\s*\((.+?)\)\s+in\s+the\s+([A-Za-z]+)(?:\s*\/\s*[A-Za-z]+)?\s+(20\d\d)/i);
  const totals = text.match(/maximum total mark for this syllabus[^.]*?\bis (\d{2,4})(?: for (?:the )?A(?:dvanced)? Level[^.]*? and (\d{2,4}) for (?:the )?AS)?/i);
  const issues = [], tables = [];
  let current = null, weighted = false;
  const table = (kind) => {
    const grades = current.columns.map(column => column.grade);
    const prior = tables.findLast(entry => entry.kind === kind);
    if (prior && prior.grades.join() === grades.join()) return prior;
    tables.push({ kind, grades, rows: [] });
    return tables.at(-1);
  };
  for (const { lines } of pages) {
    const rows = rowsOf(lines), options = [], loose = [];
    // A page's option table prints its own header; never carry one across pages.
    current = null;
    weighted = false;
    for (const [index, row] of rows.entries()) {
      const found = header(row);
      if (found) {
        current = found;
        weighted = rows.slice(Math.max(0, index - 4), index + 4).some(near => Math.abs(near.y - row.y) < 32 && near.words.some(({ text }) => /^weighting/i.test(text)));
        continue;
      }
      if (!current) continue;
      const cells = row.words.filter(({ bbox }) => middle(bbox, 0) >= current.left);
      const lead = row.words.filter(({ bbox }) => middle(bbox, 0) < current.left).map(({ text }) => text);
      // Only a row of marks and blanks; prose is passed over.
      const marks = cells.length && cells.every(({ text }) => /^\d{1,3}$/.test(text) || blank.test(text));
      if (!marks) {
        if (!cells.length && lead.length && lead.every(part => /^(?:\d{1,2},?)+$/.test(part))) loose.push({ y: row.y, parts: lead });
        continue;
      }
      const values = current.columns.map(() => undefined);
      let fits = true;
      for (const { text, bbox } of cells) {
        const x = middle(bbox, 0);
        // Endorsement tables may pad their unused columns with dashes.
        if (x > current.columns.at(-1).x + current.gap * 0.6 && blank.test(text)) continue;
        const at = current.columns.reduce((best, column, i) => Math.abs(column.x - x) < Math.abs(current.columns[best].x - x) ? i : best, 0);
        if (values[at] !== undefined || Math.abs(current.columns[at].x - x) > current.gap * 0.6) fits = false;
        values[at] = blank.test(text) ? null : Number(text);
      }
      const joined = lead.join(" ");
      const component = joined.match(/^(?:Component|Paper)\s*0?(\d{1,2})\s+(\d{1,3})$/i);
      const option = !component && lead.length && /^(?=.*[A-Z])[A-Z0-9]{1,5}$/.test(lead[0]);
      if (!component && !option) {
        if (/^(?:Component|Paper)\b/i.test(joined)) issues.push(`Unread row "${joined}"`);
        continue;
      }
      // "A (A1)" is one option code; the rest of the lead is its total and components.
      const label = component ? component[1] : lead.slice(0, /^\([A-Z0-9]+\)$/.test(lead[1] ?? "") ? 2 : 1).join(" ");
      // Some sheets leave a grade the row does not set empty instead of printing
      // a dash. Only at either end: a gap between marks was not read.
      const set = values.map((value, i) => value === undefined ? -1 : i).filter(i => i >= 0);
      for (let i = 0; i < values.length; i++) if (i < set[0] || i > set.at(-1)) values[i] = null;
      if (!fits || values.includes(undefined)) { issues.push(`${label}: marks do not match the grade columns`); continue; }
      if (component) table("component").rows.push({ label, max: Number(component[2]), values });
      else options.push({ y: row.y, label, rest: lead.slice(label.split(" ").length).filter(part => /^(?:\d+,?)+$/.test(part)), values, target: table("option"), weighted });
    }
    // A long combination wraps above and below its row's centre.
    for (const { y, parts } of loose) {
      const near = options.reduce((best, option) => !best || Math.abs(option.y - y) < Math.abs(best.y - y) ? option : best, null);
      if (near && Math.abs(near.y - y) < 12) (y < near.y ? near.above ??= [] : near.below ??= []).push(...parts);
    }
    for (const { label, rest, above = [], below = [], values, target, weighted: hasMax } of options) {
      let max = hasMax && /^\d{2,4}$/.test(rest[0] ?? "") ? Number(rest.shift()) : null;
      // Sheets without a weighting column state one total, or one each for A Level and AS.
      if (max == null && totals) max = Number(totals[2] == null ? totals[1] : values[target.grades.indexOf("A*")] == null ? totals[2] : totals[1]);
      const combination = [...above, ...rest, ...below].join(" ").match(/\d{1,2}/g) ?? [];
      target.rows.push({ label, max, components: combination.map(code => code.replace(/^0/, "")), values });
    }
  }
  // A row that breaks its own scale is dropped and named, never repaired.
  for (const entry of tables) {
    entry.rows = entry.rows.filter(({ label, max, values }) => {
      const last = {};
      for (const [i, value] of values.entries()) {
        if (value == null) continue;
        const scale = scaleOf(entry.grades[i]);
        if ((max != null && value > max) || (last[scale] != null && value > last[scale])) {
          issues.push(`${label}: ${entry.grades[i]} ${value} is out of order or above ${max}`);
          return false;
        }
        last[scale] = value;
      }
      return true;
    });
  }
  const kept = tables.filter(entry => entry.rows.length);
  if (!statement) issues.push("No printed syllabus and series statement");
  if (!kept.some(entry => entry.kind === "component")) issues.push("No component table was read");
  return {
    reader: "threshold_layout", version: registry.threshold_layout.version,
    ...(statement && { printed: { syllabus: statement[1].match(/\d{4}/g), subject: statement[2].trim(), year: Number(statement[4]), series: monthSeries[statement[3].toLowerCase()] ?? null } }),
    tables: kept, issues,
  };
}
