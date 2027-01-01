// What Hosted's importer plans re-reading from, in a small form: each paper's
// and scheme's original, the paths it is known by and its latest run. The
// importer's browser is new at every start, and read from the tables these lie
// scattered through the whole file. The server keeps the list between starts,
// so that a start costs only the documents saved since (tools/hosted/
// catalogue-worker.mjs); library-worker.js planFrom takes it.
import { changedDocuments, listedDocuments, listingMark, readSince } from "./library-listing.js";
import { rows } from "./question-rows.js";

// Increment when a kept list would no longer read the same.
const PLANNING_VERSION = 1;

// Runs of one version repeat their components and configuration, and most runs
// look up the same symbols (glyph_inputs): each text is held once.
function packer(texts = []) {
  const places = new Map(texts.map((text, place) => [text, place]));
  const place = value => {
    const text = JSON.stringify(value);
    if (!places.has(text)) places.set(text, places.size);
    return places.get(text);
  };
  return { texts: () => [...places.keys()], pack({ id, kind, name, sha256, path, size, origins, runs }) {
    const run = runs?.at(-1), { glyph_inputs: glyphs, ...configuration } = run?.configuration ?? {};
    return [id, kind, name, sha256, path, size, [...new Set(origins.map(origin => origin.source_path))].filter(each => each !== path),
      run ? [run.id, run.importer, run.state, place(run.components), place(configuration),
        glyphs && Object.entries(glyphs).map(place)] : null];
  } };
}
const planned = ({ kind, media_type }) => ["question_paper", "mark_scheme"].includes(kind) && media_type === "application/pdf";

// The last save a mark knows, to tell this library from a copy put in its
// place, which can use the same counters and rows again. Null without one.
async function lastSave(db, mark) {
  if (!mark || !(mark.top > mark.base)) return null;
  const value = rows(db, "SELECT value FROM library_listing WHERE id=? AND part='delta'", [mark.top])[0]?.[0];
  if (value == null) return null;
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)))].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

// kept: what this gave before, or nothing. inflate: as for listedDocuments.
// Null when no stored list describes the library as it is now.
export async function readPlanning(db, kept, inflate) {
  const mark = listingMark(db);
  if (!mark) return null;
  const last = await lastSave(db, mark);
  const known = kept?.version === PLANNING_VERSION && kept.last && kept.last === await lastSave(db, kept.mark);
  const changed = known ? changedDocuments(db, kept.mark) : null;
  const { pack, texts } = packer(changed ? kept.texts : undefined);
  const documents = new Map(changed ? kept.documents.map(each => [each[0], each]) : []);
  if (changed) for (const id of changed) documents.delete(id);
  const read = !changed ? await listedDocuments(db, inflate) : changed.length ? readSince(db, kept.mark).documents : [];
  if (!read) return null;
  for (const source of read) if (planned(source)) documents.set(source.id, pack(source));
  return { version: PLANNING_VERSION, mark, last, texts: texts(), documents: [...documents.values()] };
}

// As the library's stored list gives its sources to assess and documentPaths (whiskers/maintenance.js).
export function plannedSources({ texts, documents }) {
  const values = texts.map(text => JSON.parse(text));
  return documents.map(([id, kind, name, sha256, path, size, sources, run]) => ({ id, kind, name, sha256, path, size, media_type: "application/pdf",
    origins: sources.map(source_path => ({ source_path })),
    runs: run ? [{ id: run[0], importer: run[1], state: run[2], components: values[run[3]],
      configuration: run[5] ? { ...values[run[4]], glyph_inputs: Object.fromEntries(run[5].map(place => values[place])) } : values[run[4]] }] : undefined }));
}
