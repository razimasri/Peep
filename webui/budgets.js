// What one operation on a library may read and hand over, whatever the library's
// size (roadmap/growth.md, "The plan", Part F). An operation that goes over says
// so as a [Peep budget] line: in the browser's console, and for Hosted's importer
// and server in the server's log. A line names the operation and its figures,
// never a paper, a path or search text.
//
// reads, mb: requests to the library file and what they brought. entries: rows in
// the answer. An operation not named here has the budget of an ACTION. A number
// is raised only for a reason that holds at ten times the library.
const ACTION = { reads: 1500, mb: 120, entries: 5000 };
// Costs what was chosen: a syllabus, an exam, a scheme of work.
const CHOSEN = { reads: 15000, mb: 1200, entries: 100000 };
// Still goes through the whole library. Each names the step of the plan that
// ends it, and is then an ACTION or is gone.
const until = step => ({ until: step });

// Operations of library-worker.js, and of js-extraction-worker.js that prepare a save.
const LIBRARY = {
  question: { reads: 400, mb: 40, entries: 5000 },
  // Exam checks are limited to the selected revisions. Task classification
  // and research presets add zero database reads: reuse Statistics aggregates
  // and, only by request, the existing bounded instruction batches.
  checkedRevisions: ACTION,
  // A few seconds of what follows a new version, in slices.
  advanceWork: CHOSEN,
  // Totals, a row for each syllabus year, and the papers of the syllabuses opened.
  paperTree: { reads: 3000, mb: 240, entries: 30000 },
  // Totals, and the points and tags of the editions opened. The whole of both trees
  // is read only while their counts are being filled (tree-counts.js).
  pointTree: CHOSEN, syllabusTagTree: CHOSEN, statistics: until(6),
  open: until(6), saveListing: until(6), syllabusTagWords: until(6),
  // Asked for by a person, and the whole library is the point.
  prepareSearchRemoval: until("never: a repair started by hand"),
  contentFacts: CHOSEN, paperQuestions: CHOSEN, topicTags: CHOSEN, suggestionFacts: CHOSEN, schemeQuestions: CHOSEN,
  syllabusEdition: CHOSEN, seriesSubjects: CHOSEN, seriesDocuments: CHOSEN, examTopics: CHOSEN, exportSummary: CHOSEN,
  importSyllabus: CHOSEN, importSyllabusTags: CHOSEN, reviewSyllabusTags: CHOSEN, refile: CHOSEN, prepareSearchBatch: CHOSEN,
};
// Operations of Hosted's server (tools/hosted/catalogue-worker.mjs). SQLite itself
// reads there, a page of 8 KB at a time, so the same work is more and smaller reads.
const SERVER_ACTION = { reads: 2000, mb: 20 };
const SERVER = {
  // What it is asked for: a syllabus, some syllabus years, a name.
  coverage: { reads: 15000, mb: 150 },
  // Only while the documents' places are being filled.
  overview: until(4),
  papers: { reads: 6000, mb: 60 }, points: { reads: 60000, mb: 500 }, statistics: until(6),
  matches: { reads: 60000, mb: 500 }, scheme: { reads: 120000, mb: 1000 }, facts: { reads: 120000, mb: 1000 },
};

const number = value => Math.round(value).toLocaleString("en");
// used: { reads, bytes, entries }. The line to log, or null within the budget.
function line(operation, used, limits) {
  if (limits.until != null) return null;
  const found = { reads: used.reads, mb: used.bytes / 1e6, entries: used.entries ?? 0 };
  const over = Object.keys(limits).filter(name => found[name] > limits[name]);
  return over.length ? `[Peep budget] ${operation} went over: ` + over.map(name => `${name} ${number(found[name])} of ${number(limits[name])}`).join(", ") +
    ` | reads=${Math.round(found.reads)} mb=${Math.round(found.mb)} entries=${found.entries}` : null;
}
export const libraryBudget = (operation, used) => line(operation, used, LIBRARY[operation] ?? ACTION);
export const serverBudget = (operation, used) => line("server " + operation, used, SERVER[operation] ?? SERVER_ACTION);

// The rows an answer hands over: its lists, sets and maps, not what lies inside a row.
export function entriesOf(answer) {
  if (!answer || typeof answer !== "object") return 0;
  const count = value => Array.isArray(value) ? value.length : value instanceof Map || value instanceof Set ? value.size : 0;
  return count(answer) || Object.values(answer).reduce((sum, value) => sum + count(value), 0);
}

// Whether to log a line: the first of its operation, and then each that reads
// twice as much as any before, so that a fault at every save is not a flood.
const worst = new Map();
export function newlyOver(text) {
  const operation = text.slice(0, text.indexOf(" went over")), reads = Number(/ reads=(\d+)/.exec(text)?.[1] ?? 0) + 1;
  if (reads < 2 * (worst.get(operation) ?? 0)) return false;
  worst.set(operation, reads);
  return true;
}
