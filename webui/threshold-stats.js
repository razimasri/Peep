// Averages and suggested boundaries from the thresholds read from Cambridge
// sheets (whiskers/threshold-layout.js) and IB subject reports
// (whiskers/boards/ib/subject-report.js). Only printed values are used: a grade
// a paper does not set has no value here.

import { placesOf } from "./series-papers.js";

const order = { m: 0.2, s: 0.45, may: 0.45, w: 0.85, nov: 0.85 };
export const seriesTime = (year, series) => Number(year) + (order[series] ?? 0.99);

// One point per printed row: a component ("42" is Paper 4, variant 2) or an
// overall option, grouped by the papers it combines and its total.
export function thresholdPoints(documents) {
  const points = [];
  for (const document of documents) {
    const tables = document.thresholds?.tables ?? [];
    const set = new Set(tables.filter(table => table.kind === "component").flatMap(table => table.rows.map(row => row.label[0])));
    for (const { kind, grades, rows } of tables) for (const row of rows) {
      const { label, max, values, components } = row;
      if (!max) continue;
      const marks = {};
      grades.forEach((grade, index) => { if (values[index] != null) marks[grade] = values[index]; });
      const point = { document, kind, year: document.year, series: document.series, time: seriesTime(document.year, document.series), label, components, max, marks, grades };
      // An IB row names its paper, or the level whose overall grade it sets.
      if (row.paper != null) {
        for (const { key, name } of placesOf(row, document)) points.push({ ...point, group: (kind === "option" ? "overall:" : "paper:") + key, name, papers: [], carried: false,
          label: [name, row.detail].filter(Boolean).join(" · "), variant: row.variant ?? "" });
        continue;
      }
      const papers = kind === "option" ? [...new Set((components ?? []).map(each => each[0]))].sort() : [label[0]];
      // An option may combine codes with no component of their own on the sheet:
      // results carried forward from an earlier series.
      const carried = kind === "option" && set.size > 0 && papers.some(paper => !set.has(paper));
      if (carried) papers.splice(0, papers.length, ...papers.filter(paper => set.has(paper)));
      if (kind === "option" && !papers.length) continue;
      points.push({ ...point,
        group: kind === "option" ? `overall:${papers.join("")}${carried ? "+" : ""}:${max}` : "paper:" + label[0], name: kind === "option" ? null : placesOf(row)[0].name, papers, carried });
    }
  }
  return points.sort((a, b) => b.time - a.time || a.label.localeCompare(b.label));
}

// What can be chosen: each paper, then the overall combinations, most used first.
export function thresholdGroups(points) {
  const groups = new Map();
  for (const point of points) {
    if (!groups.has(point.group)) groups.set(point.group, { key: point.group, kind: point.kind, name: point.name, papers: point.papers, carried: point.carried, latest: point.time, max: point.max, grades: point.grades, series: new Set() });
    groups.get(point.group).series.add(point.time);
  }
  return [...groups.values()].sort((a, b) => (a.kind === "option") - (b.kind === "option") ||
    (a.kind === "option" ? b.series.size - a.series.size || b.latest - a.latest : a.key.localeCompare(b.key)));
}

// When the group's present total began: its newest series back to the last
// one marked out of something else.
export function formatStart(points) {
  const max = points[0]?.max;
  let start = points[0]?.time;
  for (const point of points) { if (point.max !== max) break; start = point.time; }
  return start;
}

// scope: { years: "format" | "all" | a number of years, series: "" or a series code }
export function inScope(points, { years, series }) {
  const start = years === "format" ? formatStart(points) : years === "all" ? -Infinity : Math.floor(points[0]?.time ?? 0) - Number(years) + 1;
  return points.filter(point => point.time >= start && (!series || point.series === series));
}

export const gradesOf = (points) => {
  const grades = [...points[0]?.grades ?? []];
  for (const point of points) for (const grade of point.grades) if (!grades.includes(grade)) grades.push(grade);
  return grades.filter(grade => points.some(point => point.marks[grade] != null));
};

// Percentages of each row's own total, so papers of different totals compare.
export function summarise(points, grade) {
  const with_ = points.filter(point => point.marks[grade] != null);
  if (!with_.length) return null;
  const values = with_.map(point => point.marks[grade] / point.max * 100);
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const sd = values.length > 1 ? Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1)) : null;
  const newest = with_.filter(point => point.time === with_[0].time).map(point => point.marks[grade] / point.max * 100);
  return { values, count: values.length, mean, sd, low: Math.min(...values), high: Math.max(...values),
    latest: newest.reduce((sum, value) => sum + value, 0) / newest.length };
}

// One value per series: the average over its variants.
export function seriesMeans(points, grade) {
  const bySeries = new Map();
  for (const point of points) if (point.marks[grade] != null) {
    if (!bySeries.has(point.time)) bySeries.set(point.time, { time: point.time, year: point.year, series: point.series, max: point.max, values: [] });
    bySeries.get(point.time).values.push(point.marks[grade] / point.max * 100);
  }
  return [...bySeries.values()].map(entry => ({ ...entry, value: entry.values.reduce((sum, value) => sum + value, 0) / entry.values.length })).sort((a, b) => a.time - b.time);
}

// The boundary for a test of `total` marks: the average plus a number of
// standard deviations, never above the highest on record.
export function suggest(points, grade, total, deviations) {
  const summary = summarise(points, grade);
  if (!summary) return null;
  const percent = Math.max(0, Math.min(summary.high, summary.mean + deviations * (summary.sd ?? 0)));
  const mark = Math.min(total, Math.round(percent / 100 * total));
  return { percent, mark, count: summary.count, met: summary.values.filter(value => value <= percent + 1e-9).length };
}
