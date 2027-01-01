// Documents whose own cover misprints which paper they are: another session,
// year or variant than the one their content belongs to. No rule can tell, so
// each is listed here once its content has shown where it belongs.
//
// An entry describes the document by what is printed on it, never by filename
// or hash, so that every copy of it is known:
//   prints  its identity as the cover has it (all of it must agree)
//   cover   what else its cover says that the document rightly of that identity
//           does not
//   is      what the cover should say
//   why     the evidence: content compared with the question papers, or with the
//           sheet rightly of the printed identity. A filename alone is none.
// Add one only on such evidence, and raise `metadata` (versions.js) with it.
export const knownFlaws = Object.freeze([
  { prints: { syllabus: "0445", session: "s", year: "20", type: "ms", paper: "1", timezone: "3" }, cover: /\b13 printed pages/,
    is: { year: "22" }, why: "Answers the June 2022 paper 13; the June 2020 scheme has 7 pages." },
  { prints: { syllabus: "0460", session: "s", year: "20", type: "ms", paper: "2", timezone: "2" }, cover: /\b8 printed pages/,
    is: { year: "19" }, why: "Answers the June 2019 paper 22; the June 2020 scheme has 6 pages." },
  { prints: { syllabus: "0976", session: "s", year: "20", type: "ms", paper: "2", timezone: "2" }, cover: /\b8 printed pages/,
    is: { year: "19" }, why: "The same text as the June 2019 scheme of 0460/22; the June 2020 scheme has 6 pages." },
  { prints: { syllabus: "9489", session: "s", year: "22", type: "ms", paper: "1", timezone: "2" }, cover: /\b12 printed pages/,
    is: { session: "m" }, why: "Answers the March 2022 paper 12; the June 2022 scheme has 11 pages." },
  { prints: { syllabus: "0580", session: "s", year: "21", type: "ms", paper: "3", timezone: "1" }, cover: /\b7 printed pages/,
    is: { timezone: "3" }, why: "Answers the June 2021 paper 33 (bar chart, transformations); the scheme of paper 31 has 8 pages." },
  { prints: { syllabus: "0449", session: "s", year: "12", type: "gt" }, cover: /Component 1 75 44 31 22 13 Component 2 75 47 33 23 21\b/,
    is: { year: "13" }, why: "Its copyright line is of 2013, when no other sheet is known." },
  { prints: { syllabus: "0540", session: "s", year: "10", type: "gt" }, cover: /Component 2 65 49 32 22 17\b/,
    is: { year: "11" }, why: "Other thresholds than the June 2010 sheet (50 for A), and a copyright line of 2011, when no other is known." },
  { prints: { syllabus: "GERMANB", session: "may", year: "23", type: "ms", paper: "SP1", timezone: "TZ1" }, cover: /\b1 ?0 pages/,
    is: { timezone: "TZ2" }, why: "Answers the TZ2 paper; the TZ1 scheme has 11 pages." },
]);

const identity = ({ syllabus, session, year, type, paper, timezone }) =>
  JSON.stringify([[syllabus].flat(), session, year, type, paper ?? null, timezone ?? null]);

// Put right, in place, what a listed document misprints. Returns its entry, or null.
export function correctFlaw(printed, text) {
  const found = knownFlaws.find((flaw) => identity(flaw.prints) === identity(printed) && flaw.cover.test(text.replace(/\s+/g, " ")));
  if (found) Object.assign(printed, found.is);
  return found ?? null;
}

// Whether a stored identity is one that a listed document misprints.
export const maybeFlawed = (metadata) => knownFlaws.some((flaw) => identity(flaw.prints) === identity(metadata));
