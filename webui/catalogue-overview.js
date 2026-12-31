// What the Catalogue's coverage shows of every document in the library, in a
// small form: where each document belongs, its state, and whether its reading
// is out of date. The documents come from the library's stored list, one record
// (library-listing.js); read from their tables they lie scattered through the
// whole file, minutes of seeking on a disk. The host keeps the overview and
// hands it back, so later saves cost only the documents they changed.
// Everything else about a document is read when its details are opened.
import { changedDocuments, listedDocuments, listingMark, readSince } from "./library-listing.js";
import { rows } from "./question-rows.js";
import { paperKey } from "./ui.js";
import { assess, glyphAssignments, hasTable, provider, scan } from "./whiskers/maintenance.js";
import { versions } from "./whiskers/versions.js";

// Increment when a kept overview would no longer read the same.
const OVERVIEW_VERSION = 1;

const brief = ({ id, kind, name, sha256, size, path, media_type, state, origins, placements, formats, runs }) => {
  const latest = runs?.at(-1);
  return [id, kind, name, sha256, size, path, media_type, state ?? null, origins?.length ?? 0, placements ?? [], [...new Set(formats)],
    latest ? `${latest.importer} ${latest.version}` : null];
};

// Which documents maintenance finds out of date, failed or safely older, by ID.
function standings(db, assessments) {
  const found = {};
  for (const { document_id: id, unknown, distance, failure, components } of scan(db, { sampling: false }, assessments))
    found[id] = [unknown ? 1 : 0, distance, failure, components.join(",")];
  for (const { document_id: id, unaffected, components } of assessments.values())
    if (unaffected) found[id] ??= [2, 0, "", components.join(",")];
  return found;
}

// kept: what this gave before for the library, or nothing. inflate: the host's
// way to unpack the stored list (listedDocuments).
export async function readOverview(db, kept, inflate) {
  const { engine, engine_revision, components } = versions();
  const key = JSON.stringify([OVERVIEW_VERSION, engine, engine_revision, components, provider(), glyphAssignments(db)]);
  const mark = listingMark(db);
  const changed = kept?.key === key ? changedDocuments(db, kept.mark) : null;
  // A recorded failure is no change of the document, so those are looked at each time.
  const troubled = hasTable(db, "whiskers_job")
    ? rows(db, "SELECT document_id FROM whiskers_job WHERE state IN ('failed','running')").map(([id]) => id) : [];
  if (!changed) {
    const listed = await listedDocuments(db, inflate);
    if (!listed) throw new Error("The library's stored list is being renewed. Try again after the next import.");
    return { key, mark, documents: listed.map(brief), standings: standings(db, assess(db, { listed })) };
  }
  const documents = new Map(kept.documents.map(each => [each[0], each]));
  if (changed.length) {
    for (const id of changed) documents.delete(id);
    for (const source of readSince(db, kept.mark).documents) documents.set(source.id, brief(source));
  }
  const again = [...new Set([...changed, ...troubled, ...Object.keys(kept.standings).filter(id => kept.standings[id][2]).map(Number)])];
  const found = { ...kept.standings };
  for (const id of again) delete found[id];
  if (again.length) Object.assign(found, standings(db, assess(db, { documents: again })));
  return { key, mark, documents: [...documents.values()], standings: found };
}

// Papers the library records without a question paper of their own.
export function papersWithoutOriginal(db, documents) {
  const held = new Set(documents.filter(([, kind]) => kind === "question_paper")
    .flatMap(each => each[9].map(place => JSON.stringify(place.slice(0, 6).map(value => value ?? "")))));
  return rows(db, `SELECT DISTINCT s.awarding_body, s.code, pe.exam_year, pe.series_code, pe.component_code, pe.variant_code
    FROM paper_entry pe JOIN syllabus_edition e ON e.id=pe.edition_id JOIN syllabus s ON s.id=e.syllabus_id`)
    .filter(paper => !held.has(JSON.stringify(paper.map(value => value ?? ""))));
}

// The overview as the Catalogue takes its sources (catalogue.js loadSources).
export function sourcesOf({ documents, standings, missing }) {
  return {
    documents: documents.map(([id, kind, name, sha256, size, path, media_type, state, origins, placements, formats, extractor]) => ({
      id, kind, name, sha256, size, path, media_type, state: state ?? undefined, origins: new Array(origins), placements, formats, extractor, saved: true, brief: true,
      papers: placements.filter(place => place[4]).map(place => paperKey(place.slice(0, 6).map(value => value ?? ""))) })),
    identities: new Set(missing.map(paper => JSON.stringify(paper))),
    assessments: Object.entries(standings).map(([id, [standing, distance, failure, components]]) => ({ document_id: Number(id),
      unknown: standing === 1, unaffected: standing === 2, distance, failure, components: components ? components.split(",") : [] })),
  };
}
