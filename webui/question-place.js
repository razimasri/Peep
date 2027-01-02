// Whether a request's place is one placePapers reads: a branch, a list of questions, or all but some.
export const MOST_QUESTIONS = 50000;
const PLACES = ["board", "syllabus", "year", "session", "component", "variant"];
const validIds = (list) => Array.isArray(list) && list.length <= MOST_QUESTIONS && list.every(Number.isSafeInteger);
export function validPlace(place) {
  if (typeof place !== "object" || Array.isArray(place)) return false;
  if ("questions" in place) return Object.keys(place).length === 1 && validIds(place.questions);
  return Object.entries(place).every(([name, value]) => name === "except" ? validIds(value) : PLACES.includes(name) &&
    (value === null || Number.isSafeInteger(value) || (typeof value === "string" && value.length <= 200)));
}
export const validMatches = ({ place, term, locale }) => Boolean(place) && validPlace(place) &&
  typeof term === "string" && term.length <= 256 && /^.{3}/us.test(term) && !term.includes("\0") && typeof locale === "string" && locale.length <= 64;
export const validStatistics = ({ query, locale }) => query && (query.place == null || validPlace(query.place)) &&
  typeof query.search === "string" && query.search.length <= 256 && typeof locale === "string" && locale.length <= 64 &&
  query.filters && typeof query.filters === "object" && !Array.isArray(query.filters);
// What a scheme of work asks for (scheme-questions.js).
const validSyllabuses = (list) => Array.isArray(list) && list.length <= 100 && list.every((pair) =>
  Array.isArray(pair) && pair.length === 2 && pair.every((value) => typeof value === "string" && value.length <= 200));
export const validScheme = ({ syllabuses, also, questions, originals }) => validSyllabuses(syllabuses) && validSyllabuses(also) && validIds(questions) &&
  Array.isArray(originals) && originals.length <= 5000 && originals.every((hash) => /^[0-9a-f]{64}$/.test(hash));
export const validFacts = ({ revisions }) => validIds(revisions) && revisions.length <= 5000;
// Room for the longest such list.
export const CATALOGUE_REQUEST = 1024 * 1024;

// What is open of the Explorer's trees (question-catalogue.js readPapers, readPoints).
const openIds = list => list == null || validIds(list) && list.length <= 5000;
export const validTree = ({ operation, open }) => open == null || (operation === "papers"
  ? Array.isArray(open) && open.length <= 500 && open.every(code => typeof code === "string" && code.length <= 200)
  : typeof open === "object" && !Array.isArray(open) && openIds(open.editions) && openIds(open.stretch) && openIds(open.points) && openIds(open.known));

// What a request for coverage may ask (document-places.js).
const name = value => typeof value === "string" && value.length <= 200;
export const validCoverage = ({ syllabus, groups, term }) => [syllabus, groups, term].filter(part => part != null).length <= 1 &&
  (syllabus == null || Array.isArray(syllabus) && syllabus.length === 2 && syllabus.every(name)) && (term == null || name(term) && term.length > 0) &&
  (groups == null || Array.isArray(groups) && groups.length <= 200 && groups.every(group => Array.isArray(group) && group.length === 3 && name(group[0]) && name(group[1]) && Number.isSafeInteger(group[2])));
