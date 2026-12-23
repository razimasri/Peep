// Cambridge grade threshold sheets (*_gt.pdf): the component and option tables
// as printed (schema/grade-thresholds.md). Input is page text with boxes from
// either evidence provider; nothing here derives a grade the sheet leaves out.
import { components as registry } from "./versions.js";

const monthSeries = { february: "m", march: "m", may: "s", june: "s", october: "w", november: "w" };
const grade = /^(?:[A-G]\*?|(?:[A-G]\*?){2}|[a-e]|[1-9](?:[-–][1-9])?|M|P|Distinction|Merit|Pass|dis|mer|pas)$/;
const blank = /^(?:[-–—−.]{1,2}|n\/a)$/i;
// A mark may carry a footnote sign or a stray accent: "2*", "31`".
const noted = (text) => text.replace(/(?<=\d)[*`´'†‡]+$/, "");
const codes = /^(?=.*\d)[\d,/]+$/;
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
    if (row && y - row.y <= 3.5) row.words.push(word);
    else rows.push({ y, words: [word] });
  }
  for (const row of rows) row.words.sort((a, b) => a.bbox[0] - b.bbox[0]);
  return rows;
}

// Which scale a grade belongs to: capitals, lower case (AS), numbers, or a
// speaking endorsement's Distinction, Merit and Pass (also printed D, M, P or
// dis, mer, pas).
const scaleOf = (name) => /^\d/.test(name) ? "number" : /^[a-e]$/.test(name) ? "lower" : "upper";
const order = (name) => /^\d/.test(name) ? Number(name[0])
  : [...name.matchAll(/([A-Ga-g])(\*?)/g)].reduce((sum, [, letter, star]) => sum + letter.toLowerCase().charCodeAt(0) * 2 - (star ? 1 : 0), 0);
const award = /^(?:D,M,P|Distinction,Merit,Pass|dis,mer,pas)$/;
// Letters run down from A; numbers from 9, or up from 1 for an endorsement.
function inOrder(names) {
  if (award.test(names.join())) return true;
  if (names.some(name => /^(?:M|P|Distinction|Merit|Pass|dis|mer|pas)$/.test(name))) return false;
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

// The stated totals, each with what it is for: "200 for the 'Extended' options
// and 160 for the 'Core' options" is [200, "extended…"], [160, "core…"].
function statedTotals(text) {
  return [...text.matchAll(/maximum total (?:mark(?: for this syllabus)?|under this (route))[^.]*?\bis (\d{2,4}\b[^.]*)/gi)].flatMap(([, route, list]) =>
    [...list.matchAll(/(?:^|,\s*|\b(?:and|or)\s+)(\d{2,4})\b(.*?)(?=,\s*(?:and\s+)?\d{2,4}\b|\s(?:and|or)\s+\d{2,4}\b|$)/gi)]
      .map(([, total, use]) => ({ total: Number(total), use: (route ?? use).toLowerCase() })));
}

// Which stated total an option's marks are out of, or null when the sheet does
// not settle it. top is its mark for the table's highest grade.
function totalFor(stated, top, components, maxima) {
  const only = (name) => stated.find(({ use }) => name.test(use))?.total;
  if (stated.length < 2) return stated[0]?.total ?? null;
  const core = only(/\bcore\b/), extended = only(/\bextended\b/);
  // Core options cannot reach the highest grade.
  if (core && extended) return top == null ? core : extended;
  // Nor can the route that disregards an optional paper.
  const route = only(/^route$/);
  if (route && stated.length === 2) return top == null ? route : stated.find(({ total }) => total !== route)?.total ?? null;
  const full = only(/^ for (?:the )?a(?:dvanced)? level/), half = only(/\bas\b|advanced subsidiary/);
  // Papers taken in one half of a staged A Level are out of half its marks. Full
  // A Levels are not set that low: the lowest A* on 4,096 sheets is 52%.
  if (full && half) return top == null || top <= Math.min(half, full / 2) ? half : full;
  const sum = components.reduce((total, code) => total + (maxima.get(code) ?? NaN), 0);
  return stated.find(({ total }) => total === sum)?.total ?? null;
}

export function readThresholds(pages) {
  const text = pages.map(({ lines }) => lines.map(line => line.text).join(" ")).join(" ").replace(/\s+/g, " ");
  const statement = text.match(/thresholds\s+taken\s+for\s+Syllabus\s+(\d{4}(?:\s*(?:\/|and|&|,)\s*\d{4})*)\s*(.{2,120}?)\s+in\s+the\s+([A-Za-z]+)(?:\s*\/\s*[A-Za-z]+)?\s+(20\d\d)/i);
  const issues = [], tables = [];
  let current = null, weighted = false, coded = false, before = "", stated = [];
  const table = (kind) => {
    const grades = current.columns.map(column => column.grade);
    const prior = tables.findLast(entry => entry.kind === kind);
    if (prior && prior.grades.join() === grades.join()) return prior;
    tables.push({ kind, grades, rows: [] });
    return tables.at(-1);
  };
  for (const { lines } of pages) {
    const rows = rowsOf(lines), options = [], loose = [], unmarked = [], marked = [];
    // A page's option table prints its own header; never carry one across pages.
    current = null;
    weighted = false;
    for (const [index, row] of rows.entries()) {
      const found = header(row);
      before += " " + row.words.map(({ text }) => text).join(" ");
      if (found) {
        current = found;
        const near = rows.slice(Math.max(0, index - 4), index + 4).filter(other => Math.abs(other.y - row.y) < 32).flatMap(other => other.words);
        weighted = near.some(({ text }) => /^weighting/i.test(text));
        // A table headed "Component" may print the bare number in each row.
        coded = near.some(({ text }) => /^component$/i.test(text)) && !near.some(({ text }) => /^options?$/i.test(text));
        // A table follows the totals stated since the table before it; a
        // continued table keeps the ones it began with.
        const since = statedTotals(before);
        if (since.length) stated = since;
        else if (!stated.length) stated = statedTotals(text);
        before = "";
        continue;
      }
      if (!current) continue;
      const cells = row.words.filter(({ bbox }) => middle(bbox, 0) >= current.left).map(({ text, bbox }) => ({ text: noted(text), bbox }));
      const lead = row.words.filter(({ bbox }) => middle(bbox, 0) < current.left).map(({ text }) => text);
      const joined = lead.join(" ");
      const component = joined.match(/^(?:Component|Paper)\s*0?(\d{1,2})[*†‡]?\s+(\d{1,3})$/i) ?? (coded ? joined.match(/^0?(\d{1,2})\s+(\d{1,3})$/) : null);
      const option = !component && lead.length && /^(?=.*[A-Z])[A-Z0-9]{1,5}$/.test(lead[0]);
      // "A (A1)" is one option code; the rest of the lead is its total and components.
      const label = component ? component[1] : option ? joined.match(/^\S+(?: \([A-Z0-9, ]+\))?/)[0] : "";
      const rest = component ? [] : joined.slice(label.length).split(" ").filter(part => codes.test(part));
      if (!cells.length) {
        // A code alone counts only where it pairs off around marks (below).
        const alone = option && lead.length === 1;
        if (component || alone || (option && (codes.test(lead[1]) || /^\S+ AS Level$/i.test(joined)))) unmarked.push({ y: row.y, alone, label, component, rest, weighted, stated, target: table(component ? "component" : "option") });
        else if (lead.length && lead.every(part => codes.test(part))) loose.push({ y: row.y, parts: lead });
        continue;
      }
      // Only a row of marks and blanks; prose is passed over.
      const unread = cells.filter(({ text }) => !/^\d{1,3}$/.test(text) && !blank.test(text)).map(({ text }) => text);
      if (unread.length) {
        if (component || (option && rest.length && unread.length < cells.length / 2)) issues.push(`${label}: "${unread.join(" ")}" is not a mark`);
        continue;
      }
      if (!lead.length && cells.every(({ text }) => blank.test(text))) continue;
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
      if (!component && !option && lead.length) {
        if (/^(?:Component|Paper)\b/i.test(joined)) issues.push(`Unread row "${joined}"`);
        continue;
      }
      // Some sheets leave a grade the row does not set empty instead of printing
      // a dash. Only at either end: a gap between marks was not read.
      const set = values.map((value, i) => value === undefined ? -1 : i).filter(i => i >= 0);
      for (let i = 0; i < values.length; i++) if (i < set[0] || i > set.at(-1)) values[i] = null;
      if (!fits || values.includes(undefined)) { issues.push(`${label || "Unlabelled row"}: marks do not match the grade columns`); continue; }
      const at = { y: row.y, label, component, rest, values, weighted, stated };
      at.target = table(component || (!label && coded) ? "component" : "option");
      marked.push(at);
    }
    // One set of marks may span several rows and is then centred on them: rows
    // without marks pair off above and below it.
    const spans = marked.flatMap(row => {
      const above = unmarked.filter(({ y }) => y < row.y).reverse(), below = unmarked.filter(({ y }) => y > row.y);
      const shared = row.label ? [row] : [];
      for (let k = 0; above[k] && below[k]; k++) {
        const up = row.y - above[k].y, down = below[k].y - row.y;
        if (Math.abs(up - down) > 3 || up > 14 * (k + 1) || marked.some(other => other !== row && other.y > above[k].y && other.y < below[k].y)) break;
        shared.push({ ...row, ...above[k] }, { ...row, ...below[k] });
      }
      // A sheet with one overall result may print it without an option.
      if (!shared.length && row.target.kind === "option" && !row.target.rows.length && !marked.some(other => other !== row && other.target === row.target)) shared.push({ ...row, label: "Overall" });
      if (!shared.length) issues.push(`Marks ${row.values.filter(value => value != null).join(", ")} have no row label`);
      return shared.sort((a, b) => a.y - b.y);
    });
    const owned = new Set(spans.map(({ y }) => y));
    // A row printed without marks sets no grade.
    for (const row of unmarked) if (!owned.has(row.y) && !row.alone) spans.push({ ...row, values: row.target.grades.map(() => null) });
    for (const row of spans.sort((a, b) => a.y - b.y)) {
      if (row.component) row.target.rows.push({ label: row.label, max: Number(row.component[2]), values: row.values });
      else options.push(row);
    }
    // A long combination wraps above and below its row's centre.
    for (const { y, parts } of loose) {
      const near = options.reduce((best, option) => !best || Math.abs(option.y - y) < Math.abs(best.y - y) ? option : best, null);
      if (near && Math.abs(near.y - y) < 12) (y < near.y ? near.above ??= [] : near.below ??= []).push(...parts);
    }
    const maxima = new Map(tables.filter(({ kind }) => kind === "component").flatMap(entry => entry.rows.map(row => [row.label, row.max])));
    for (const { label, rest, above = [], below = [], values, target, weighted: hasMax, stated: totals } of options) {
      let max = hasMax && /^\d{2,4}$/.test(rest[0] ?? "") ? Number(rest.shift()) : null;
      // "82/92" is one place filled by either component.
      const components = ([...above, ...rest, ...below].join(" ").match(/\d{1,2}(?:\s*\/\s*\d{1,2})*/g) ?? []).map(code => code.replace(/\s/g, "").replace(/^0/, ""));
      if (max == null && totals.length) {
        max = totalFor(totals, values[target.grades.indexOf("A*") < 0 && totals.some(({ use }) => /level/.test(use)) ? -1 : 0], components, maxima);
        const over = values.find(value => max != null && value > max);
        if (over != null) { issues.push(`${label}: ${over} is above the stated total of ${max}`); max = null; }
        else if (max == null) issues.push(`${label}: the sheet states ${totals.map(({ total }) => total).join(" or ")} marks and does not say which applies`);
      }
      target.rows.push({ label, max, components, values });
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
    ...(statement && { printed: { syllabus: statement[1].match(/\d{4}/g), subject: statement[2].trim().replace(/^\((.*)\)$/, "$1"), year: Number(statement[4]), series: monthSeries[statement[3].toLowerCase()] ?? null } }),
    tables: kept, issues,
  };
}
