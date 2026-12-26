// Suggested grade boundaries for an exam put together in Peep, for the front of
// its mark scheme: what the Grade thresholds workspace works out for a test of
// so many marks from each paper, from the marks its questions take from theirs.
import { formatStart, inScope, suggest, thresholdPoints } from "./threshold-stats.js";
import { remembered } from "./series-workspace.js";
import { element } from "./ui.js";

// Each question's paper, as { board, code, paper }. One set in several
// syllabuses counts for the one most of the exam is from.
function papersOf(items) {
  const placed = items.map(({ question }) => (question?.entries ?? []).map(({ paper: [board, code, , , component] }) => ({ board, code, paper: component?.[0] })).filter(({ board, code, paper }) => board && code && paper));
  const uses = new Map(), name = ({ board, code }) => `${board} ${code}`;
  for (const places of placed) for (const each of new Set(places.map(name))) uses.set(each, (uses.get(each) ?? 0) + 1);
  return placed.map(places => [...places].sort((a, b) => uses.get(name(b)) - uses.get(name(a)))[0]);
}

// read: async ({ board, code }) → the thresholds of its saved sheets, as
// threshold-stats.js thresholdPoints gives them. Resolves to { total, rows:
// [{ grade, mark, percent }], from }, or { reason } when there are none.
export async function examBoundaries(items, read) {
  const unknown = items.flatMap(({ marks }, index) => Number.isInteger(marks) && marks > 0 ? [] : [index + 1]);
  if (!items.length || unknown.length) return { unmarked: true, reason: `marks not known for question ${unknown.slice(0, 5).join(", ")}${unknown.length > 5 ? "…" : ""}` };
  const parts = new Map();
  for (const [index, place] of papersOf(items).entries()) {
    if (!place) return { reason: `the paper of question ${index + 1} is not known` };
    const key = JSON.stringify(place);
    if (!parts.has(key)) parts.set(key, { ...place, total: 0 });
    parts.get(key).total += items[index].marks;
  }
  const from = [];
  for (const part of parts.values()) {
    const own = (await read(part)).filter(({ group }) => group === "paper:" + part.paper);
    if (!own.length) return { reason: `no thresholds saved for ${part.code} Paper ${part.paper}` };
    part.points = inScope(own, { years: "format", series: "" });
    // The margin the teacher chose for this syllabus in Grade thresholds.
    part.deviations = Number(remembered(`peep:threshold-test:${part.board} ${part.code}`, {}).deviations ?? 1.5) || 0;
    const first = Math.floor(formatStart(own)), last = own[0].year;
    from.push(`${part.board} ${part.code} Paper ${part.paper} (${first === last ? last : `${first}–${last}`}${part.deviations ? `, average plus ${part.deviations} standard deviations` : ", average"})`);
  }
  const list = [...parts.values()], total = list.reduce((sum, part) => sum + part.total, 0);
  // The grades the newest sheets print: older ones may name them differently.
  const rows = list[0].points[0].grades.flatMap(grade => {
    const marks = list.map(part => suggest(part.points, grade, part.total, part.deviations)?.mark);
    if (marks.some(mark => mark == null)) return [];
    const mark = marks.reduce((sum, each) => sum + each, 0);
    return [{ grade, mark, percent: Math.round(mark / total * 100) }];
  });
  return rows.length ? { total, rows, from } : { reason: "its papers have no grades in common" };
}

// The saved sheets' thresholds, each syllabus read once.
export function thresholdReader(bank) {
  const read = new Map();
  return ({ board, code }) => {
    const key = JSON.stringify([board, code]);
    if (!read.has(key)) read.set(key, (bank?.seriesDocuments ? bank.seriesDocuments({ board, code }) : Promise.resolve([]))
      .then(found => thresholdPoints(found.filter(({ kind, thresholds }) => kind === "grade_threshold" && thresholds))));
    return read.get(key);
  };
}

export function boundaryTable({ total, rows, from }) {
  const box = element("div", "", "exam-boundaries"), table = element("table");
  for (const [label, value] of [["Grade", ({ grade }) => grade], [`Lowest mark out of ${total}`, ({ mark }) => mark], ["Percent", ({ percent }) => `${percent}%`]]) {
    const row = table.insertRow();
    row.append(element("th", label), ...rows.map(each => element(label === "Grade" ? "th" : "td", String(value(each)))));
  }
  box.append(element("h4", "Suggested grade thresholds"), table,
    element("p", `Estimated from published thresholds for ${from.join("; ")}. Not set by the exam board.`, "muted"));
  return box;
}
