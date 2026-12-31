// Whether a request's place is one placePapers reads: a branch, or a list of questions.
export const MOST_QUESTIONS = 50000;
const PLACES = ["board", "syllabus", "year", "session", "component", "variant"];
export function validPlace(place) {
  if (typeof place !== "object" || Array.isArray(place)) return false;
  if ("questions" in place) return Object.keys(place).length === 1 && Array.isArray(place.questions) &&
    place.questions.length <= MOST_QUESTIONS && place.questions.every(Number.isSafeInteger);
  return Object.entries(place).every(([name, value]) => PLACES.includes(name) &&
    (value === null || Number.isSafeInteger(value) || (typeof value === "string" && value.length <= 200)));
}
export const validMatches = ({ place, term, locale }) => Boolean(place) && validPlace(place) &&
  typeof term === "string" && term.length <= 256 && /^.{3}/us.test(term) && !term.includes("\0") && typeof locale === "string" && locale.length <= 64;
// Room for the longest such list.
export const CATALOGUE_REQUEST = 1024 * 1024;
