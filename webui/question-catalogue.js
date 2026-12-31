import { rows } from "./question-rows.js";

export function readSyllabusDirectory(db) {
  return rows(db, `SELECT s.awarding_body, s.code, s.title, s.qualification, count(DISTINCT pe.paper_id)
    FROM syllabus s CROSS JOIN syllabus_edition e ON e.syllabus_id=s.id
    CROSS JOIN paper_entry pe ON pe.edition_id=e.id GROUP BY s.id ORDER BY 1, 2`)
    .map(([board, code, title, qualification, papers]) => ({ board, code, title, qualification, papers }));
}

export async function hostedCatalogue(remote, operation) {
  if (!remote || !new URLSearchParams(globalThis.location?.search).has("hostedCatalogue")) return null;
  const suffix = /(?:^|\/)database\/bank\.sqlite$/;
  if (!suffix.test(remote.path)) return null;
  try {
    const response = await fetch("/api/question-catalogue?path=" + encodeURIComponent(remote.path.replace(suffix, "")), {
      method: "POST",
      headers: { "X-Peep-Client": remote.client, "X-Peep-Namespace": remote.namespace ?? "",
        "X-Peep-Version": remote.version, "Content-Type": "application/json" },
      body: JSON.stringify(operation),
      signal: AbortSignal.timeout(4000)
    });
    if (response.status === 409) {
      const error = await response.json();
      if (error.name === "LibraryChanged") throw Object.assign(new Error(error.message), { name: error.name });
      return null;
    }
    if (!response.ok) {
      await response.body?.cancel();
      return null;
    }
    const result = await response.json();
    return result?.version === remote.version ? result : null;
  } catch (error) {
    if (error.name === "LibraryChanged") throw error;
    return null;
  }
}
