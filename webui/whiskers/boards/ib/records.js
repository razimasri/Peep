// IB Diploma details of the relational projection (records.js): the board's
// syllabus, assessment format and printed maximum mark.
import { subjects } from "../../ib-identification.js";

// "sports, exercise and health science" → "Sports, Exercise and Health Science".
const titles = Object.fromEntries(Object.entries(subjects).map(([name, code]) =>
  [code, name.replace(/\p{L}+/gu, (word) => word === "and" ? word : word[0].toUpperCase() + word.slice(1))]));

// A subject outside the list keeps the name its cover printed.
export const syllabus = (code, name = null) => ({
  awarding_body: "IB",
  code,
  qualification: "IBDP",
  title: titles[code] ?? name ?? code,
});

export const format = (pipeline) => pipeline === "written"
  ? { key: "ib-written", description: "IB written paper", tier: null }
  : { key: "ib-mcq", description: "IB multiple choice", tier: null };

// "The maximum mark for this examination paper is [40 marks]." From 2025:
// "The maximum mark for paper 1A is [40 marks]." (and a combined 1A and 1B total).
export function maximumMarks(cover) {
  const match = cover.replace(/\s+/g, " ")
    .match(/maximum mark for (?:this examination paper|paper \w+) is \[?(\d+)/i);
  return match ? Number(match[1]) : null;
}
