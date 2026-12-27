// SQL identifiers come only from the calling query. The paged list and export
// use separate indexed lookups rather than sorting all candidate revisions.
export function shownRevision(schema = "", q = "q", separate = false) {
  const table = schema ? `${schema}.question_revision` : "question_revision";
  const states = ["'approved'", "'draft'"];
  const fallback = separate
    ? states.map(state => `(SELECT id FROM ${table} WHERE question_id = ${q}.id AND review_state = ${state} ORDER BY revision_number DESC LIMIT 1)`).join(", ")
    : `(SELECT c.id FROM ${table} c WHERE c.question_id = ${q}.id AND c.review_state IN (${states.join(", ")})
        ORDER BY c.review_state = ${states[0]} DESC, c.revision_number DESC LIMIT 1)`;
  return `coalesce(${q}.active_revision_id, ${fallback})`;
}

export const SHOWN_REVISION = shownRevision();
