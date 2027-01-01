// Suggested grade boundaries for an exam put together in Peep, for the front of
// its mark scheme: what the Grade thresholds workspace works out for a test of
// so many marks from each paper, from the marks its questions take from theirs.
import { formatStart, inScope, suggest, thresholdPoints } from "./threshold-stats.js";
import { thresholdSources } from "./series-papers.js";
import { remembered } from "./series-workspace.js";
import { element, syllabusLabel } from "./ui.js";

// An IB paper's booklet: the option or region in its variant ("DM", "AM TZ1"). Asia
// and Oceania is AO to 2016 and OC since.
const bookletOf = (variant) => /^(?!TZ|RE)[A-Z]{1,2}\d?\b/.exec(variant ?? "")?.[0].replace("OC", "AO") ?? "";
// Each question's paper, as { board, code, paper, booklet }. One set in several
// syllabuses counts for the one most of the exam is from.
function papersOf(items) {
  const placed = items.map(({ question }) => (question?.entries ?? []).map(({ paper: [board, code, , , component, variant] }) => board === "IB"
    ? { board, code, paper: component, booklet: bookletOf(variant) } : { board, code, paper: component?.[0] }).filter(({ board, code, paper }) => board && code && paper));
  const uses = new Map(), name = ({ board, code }) => `${board} ${code}`;
  for (const places of placed) for (const each of new Set(places.map(name))) uses.set(each, (uses.get(each) ?? 0) + 1);
  return placed.map(places => [...places].sort((a, b) => uses.get(name(b)) - uses.get(name(a)))[0]);
}

// read: async ({ board, code }) → the thresholds of its saved sheets, as
// threshold-stats.js thresholdPoints gives them. Resolves to { total, rows:
// [{ grade, mark, percent }], from }, or { reason } when there are none.
// The thresholds of one paper. A paper set for both IB levels at once (BP1) has its
// boundaries under either; a booklet has its own where reports print them apart.
function pointsOf(found, { board, paper, booklet }) {
  if (board !== "IB") return found.filter(({ group }) => group === "paper:" + paper);
  for (const key of paper[0] === "B" ? ["H" + paper.slice(1), "S" + paper.slice(1), paper.slice(1)] : [paper, paper.slice(1)]) {
    const own = found.filter(({ group }) => group === "paper:" + key), apart = booklet ? own.filter(({ variant }) => bookletOf(variant) === booklet) : [];
    if (own.length) return apart.length ? apart : own;
  }
  return [];
}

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
    const own = pointsOf(await read(part), part), syllabus = part.board === "IB" ? syllabusLabel(part.board, part.code) : part.code;
    const paper = part.board !== "IB" ? "Paper " + part.paper : !own.length ? [part.paper, part.booklet].filter(Boolean).join(" ")
      : part.booklet && own.every(({ variant }) => bookletOf(variant) === part.booklet) ? own[0].label : own[0].name;
    if (!own.length) return { reason: `no thresholds saved for ${syllabus} ${paper}` };
    part.points = inScope(own, { years: "format", series: "" });
    // The margin the teacher chose for this syllabus in Grade thresholds.
    part.deviations = Number(remembered(`peep:threshold-test:${part.board} ${part.code}`, {}).deviations ?? 1.5) || 0;
    const first = Math.floor(formatStart(own)), last = own[0].year;
    from.push(`${part.board} ${syllabus} ${paper} (${first === last ? last : `${first}–${last}`}${part.deviations ? `, average plus ${part.deviations} standard deviations` : ", average"})`);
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
      .then(found => thresholdPoints(thresholdSources(found.map(document => ({ ...document, board }))).filter(({ thresholds }) => thresholds))));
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
