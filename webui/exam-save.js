import { readInserts } from "./exam-booklet.js";
import { readClips } from "./exam-audio.js";
// An exam as a file: which questions, in what order, and its layout. It holds
// references, not question text, so it needs a library that has the papers.
import { defaults, fields, papers, styles } from "./exam-style.js";

const FORMAT = "peep-exam", VERSION = 1;
const text = value => typeof value === "string" ? value : "";
const within = (value, low, high, otherwise) => Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : otherwise;

// Keys and revisions belong to one library. The original PDF's hash and the
// question number find the question in any other.
export function examFile(title, items, settings) {
  return new Blob([JSON.stringify({ format: FORMAT, version: VERSION, title, settings, questions: fileRefs(items) }, null, 2)], { type: "application/json" });
}
export const fileRefs = items => items.map(({ key, reading, paths, marks, savedMarks = marks, revision, pin, layout, question, source, origin }) => ({
  key, reading, paths, marks: savedMarks, revision, pin, layout,
  ...(origin ?? (question && { original: question.original, label: String(question.label), source })),
}));

export function readExamFile(content) {
  let file;
  try { file = JSON.parse(content); } catch { /* Reported below. */ }
  if (file?.format !== FORMAT || !Array.isArray(file.questions)) throw new Error("This is not an exam saved by Peep.");
  if (file.version !== VERSION) throw new Error("This exam was saved by a newer version of Peep.");
  return { title: text(file.title).slice(0, 160), settings: readSettings(file.settings), refs: readRefs(file.questions) };
}

export function readSettings(given) {
  const settings = { ...defaults };
  given ??= {};
  if (Object.hasOwn(styles, given.style)) settings.style = given.style;
  if (Object.hasOwn(papers, given.paper)) settings.paper = given.paper;
  if (given.basis === "marks") settings.basis = "marks";
  if (given.reading === "easy") settings.reading = "easy";
  settings.margin = within(given.margin, 12, 25, defaults.margin);
  settings.text = within(given.text, 9, 24, defaults.text);
  settings.space = within(given.space, 0, 1.5, defaults.space);
  settings.newPage = given.newPage === true;
  settings.booklet = given.booklet === true;
  if (given.inserts != null) settings.inserts = readInserts(given.inserts);
  settings.boundaries = given.boundaries !== false;
  if (Array.isArray(given.fields)) settings.fields = Object.keys(fields).filter(name => given.fields.includes(name));
  for (const name of ["time", "instructions", "school"]) if (typeof given[name] === "string") settings[name] = given[name];
  if (Array.isArray(given.audioClips)) settings.audioClips = readClips(given.audioClips);
  return settings;
}

export function readRefs(questions) {
  return questions.map(entry => {
    if (typeof entry?.key !== "string" || !(entry.paths == null || (Array.isArray(entry.paths) && entry.paths.every(path => typeof path === "string"))))
      throw new Error("This exam file is damaged.");
    return { key: entry.key, reading: text(entry.reading) || undefined, paths: entry.paths ?? [],
      marks: Number.isFinite(entry.marks) ? entry.marks : null, revision: Number.isSafeInteger(entry.revision) ? entry.revision : null,
      pin: typeof entry.pin?.bank === "string" && typeof entry.pin?.key === "string" ? entry.pin : undefined,
      layout: entry.layout ? { space: within(entry.layout.space, 0, 10, 1), page: entry.layout.page === true } : undefined,
      origin: { original: text(entry.original) || undefined, label: text(entry.label), source: text(entry.source) } };
  });
}

// Numeric row IDs are hints, never portable identity. A duplicate identity
// or a missing original stays unavailable, rather than picking an arbitrary row.
export function referenceMatcher(questions) {
  const byOrigin = new Map();
  const identity = ({ original, label }) => JSON.stringify([original, String(label)]);
  for (const question of questions.values()) {
    if (!question.original) continue;
    const id = identity(question);
    byOrigin.set(id, byOrigin.has(id) ? null : question.key);
  }
  return ref => {
    const { origin } = ref;
    const found = origin?.original && byOrigin.get(identity(origin));
    return { ...ref, key: found || (ref.key?.startsWith("file:") ? ref.key : `file:${ref.key ?? ref.id}`) };
  };
}

export const matchRefs = (refs, questions) => refs.map(referenceMatcher(questions));
