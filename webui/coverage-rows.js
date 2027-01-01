// What the Catalogue (catalogue.js) makes of coverage as the library keeps it
// (document-places.js): rows that each stand for many alike scopes, until the
// documents of their syllabus year are read and take their place.
import { documentTypes, paperKey } from './ui.js';

const STATES = { x: 'extracted', g: 'pending', f: 'failed', r: 'review', d: 'duplicated', p: 'provenance', u: 'unaffected', o: 'outdated' };
const statesOf = letters => ['available', ...new Set([...letters].map(letter => STATES[letter]).filter(Boolean))];
const noted = value => value === '' || value === '0' || value === 0 ? null : value;
export const groupKey = ([board, code, year]) => JSON.stringify([board ?? '', code ?? '', Number(year ?? 0)]);

// A row that stands for `weight` scopes, its documents each for as many. Its
// component says only that there is one. total marks both.
export function totalRows(coverage) {
  return coverage.map(([place, weight]) => {
    const [board, code, year, series, component, edition, first, last, look] = place.split('\n');
    const placement = [noted(board), noted(code), Number(year) || null, noted(series), component === '1' ? '*' : null, null, noted(edition), Number(first) || null, Number(last) || null];
    const row = { key: JSON.stringify([placement, look]), placement, cells: new Map(), expected: new Set(look.startsWith('+') ? ['question_paper'] : []), states: new Map(),
      weight, total: true, group: groupKey(placement) };
    for (const cell of look.replace(/^\+/, '').split('|').filter(Boolean)) {
      const [kind, words] = cell.split(':'), several = words.endsWith('!');
      const documents = words.replace('!', '').split(',').map(letters => ({ kind, total: true, group: row.group, count: weight, repeated: letters.includes('~'), states: statesOf(letters) }));
      row.cells.set(kind, documents);
      row.states.set(kind, [...new Set([...documents.flatMap(({ states }) => states), ...(several ? ['duplicated'] : [])])]);
    }
    for (const kind of Object.keys(documentTypes)) if (!row.states.has(kind)) row.states.set(kind, [row.expected.has(kind) ? 'missing' : 'unknown']);
    return row;
  });
}
// How many documents these are. whole: of everything, so that one with several places counts once.
export const amount = (documents, whole = false) => [...documents].reduce((sum, { count = 1, repeated }) => sum + (whole && repeated ? 0 : count), 0);

// The documents of some syllabus years (readPlaces) as the Catalogue's sources, added
// to those it has: into = { documents: by ID, identities, assessments }.
export function addPlaced({ documents, missing }, into) {
  for (const [board, code, year, series, component, variant, edition, first, last, id, kind, name, sha256, run, standing, facts] of documents) {
    const placement = [board, code, year, series, component, variant, edition, first, last].map(noted), key = JSON.stringify(placement);
    let source = into.documents.get(id);
    if (!source) {
      const [size, path, media_type, origins, formats, extractor] = JSON.parse(facts);
      source = { id, kind, name, sha256, size, path, media_type, origins: new Array(origins), placements: [], papers: [], formats, extractor, saved: true, brief: true,
        state: { x: 'succeeded', g: 'started', f: 'failed', r: 'needs_review' }[run[0]] };
      into.documents.set(id, source);
      if (standing) into.assessments.set(id, { document_id: id, unknown: standing.includes('p'), unaffected: standing === 'u', distance: standing.includes('o') ? 1 : 0,
        failure: standing.includes('f') ? 'The last attempt failed.' : '', components: [], brief: true });
    }
    if (!source.placements.some(other => JSON.stringify(other) === key)) {
      source.placements.push(placement);
      if (component) source.papers.push(paperKey([board, code, year, series, component, variant]));
    }
  }
  for (const paper of missing) into.identities.add(JSON.stringify(paper));
  return into;
}
export const nothingPlaced = () => ({ documents: new Map(), identities: new Set(), assessments: new Map() });
