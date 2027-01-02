// The edition a syllabus reading is saved under. A guide may not print what the
// library files it by (IB guides give no subject code, version or last year), so
// each value the reading lacks is suggested from the library or Peep's subject
// list and confirmed by a person. The reading itself is never changed: what was
// supplied is recorded beside it (projectSyllabus). Pure: no DOM, no files.
import { subjectCode, subjects } from "./whiskers/ib-identification.js";

// Subjects of IB guides outside that list. Their papers are filed under the code
// of their name, so their guides are too. Named one by one: a misread title must
// still ask for its code. Theory of Knowledge has no examination papers.
// Language guides are left out: one guide serves many subjects.
const guideSubjects = {
  ...subjects,
  "theory of knowledge": "TOK",
  ...Object.fromEntries(["information technology in a global society", "music", "film", "theatre", "visual arts", "dance",
    "literature and performance", "classical greek and roman studies", "political thought", "art history", "astronomy",
    "food science and technology", "brazilian social studies"].map((name) => [name, subjectCode(name)])),
};

const same = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
const months = "January February March April May June July August September October November December".split(" ");

// The dates a text names, latest first.
const dates = (text) => [...String(text ?? "").matchAll(new RegExp(`\\b(${months.join("|")}) (\\d{4})\\b`, "g"))]
  .map(([label, month, year]) => ({ label, at: Number(year) * 12 + months.indexOf(month) })).sort((a, b) => b.at - a.at);
// "Published February 2023; Updated May 2023, September 2026" → "September 2026".
export const latestDate = (text) => dates(text)[0]?.label ?? null;
// Whether one version is later than another: two numbers, or two of the dates
// that stand in for a number. Versions of different sorts cannot be compared.
export function isLater(version, than) {
  const [a, b] = [version, than].map((text) => /^\d+(\.\d+)?$/.test(text ?? "") ? { number: Number(text) } : { date: dates(text)[0]?.at });
  return a.number > b.number || a.date > b.date;
}

// known: the library's syllabuses, { board, code, qualification, title }.
// Returns { values, notes }: a note says where a value the reading lacks came from,
// or what to enter.
export function suggestIdentity(identity, known) {
  const values = {}, notes = {};
  const printed = identity ?? {};
  values.board = /^(IB|IBO|International Baccalaureate.*)$/i.test(printed.awarding_body ?? "") ? "IB" : printed.awarding_body ?? "";
  if (!values.board) notes.board = "Not in the reading.";
  const onBoard = known.filter((entry) => same(entry.board, values.board));
  const filed = onBoard.find((entry) => printed.code ? same(entry.code, printed.code) : same(entry.title, printed.title));
  const listed = values.board === "IB" && !printed.code ? guideSubjects[String(printed.title ?? "").trim().toLowerCase()] : null;
  values.code = printed.code ?? filed?.code ?? listed ?? "";
  if (!printed.code) notes.code = filed ? "Not in the reading. This is how the library files the subject."
    : listed ? "Not in the reading. This is Peep's code for the subject." : "Not in the reading. Enter the code the library should file it under.";
  values.title = filed?.title && filed.title !== filed.code ? filed.title : printed.title ?? "";
  if (!values.title) notes.title = "Not in the reading.";
  values.qualification = filed?.qualification ?? (values.board === "IB" && same(printed.qualification, "Diploma Programme") ? "IBDP" : printed.qualification ?? "");
  if (!values.qualification) notes.qualification = "Not in the reading.";
  else if (!same(values.qualification, printed.qualification)) notes.qualification = `The library's name for ${printed.qualification ?? "this qualification"}.`;
  const years = [...new Set(printed.exam_years ?? [])].filter(Number.isInteger).sort((a, b) => a - b);
  values.first = years[0] ?? null;
  values.last = years.length > 1 ? years.at(-1) : null;
  if (!years.length) notes.first = "Not in the reading.";
  else if (years.length === 1) notes.last = `Only ${years[0]} is in the reading. Leave this empty while the syllabus is current, or enter its last examination year.`;
  else if (years.at(-1) - years[0] + 1 !== years.length) notes.last = `The reading lists ${years.join(", ")}, which leaves gaps. An edition covers every year from first to last.`;
  const dated = latestDate(printed.published_date_text);
  values.version = printed.publication_version ?? dated ?? "";
  if (!printed.publication_version) notes.version = dated ? "No version is printed, so this is the latest publication or update date."
    : "Not in the reading. Enter something that tells this edition from a later one, such as its date.";
  return { values, notes };
}

// What still has to be entered before an edition can be saved.
export function identityProblems(identity) {
  const problems = [];
  for (const [name, label] of [["board", "exam board"], ["code", "subject code"], ["title", "title"], ["qualification", "qualification"], ["version", "version"]])
    if (!String(identity?.[name] ?? "").trim()) problems.push(`Enter the ${label}.`);
  const year = (value) => Number.isInteger(value) && value >= 1900 && value <= 2200;
  if (!year(identity?.first)) problems.push("Enter the first examination year.");
  else if (identity.last != null && !year(identity.last)) problems.push("The last examination year is not a year.");
  else if (identity.last != null && identity.last < identity.first) problems.push("The last examination year is before the first.");
  return problems;
}
