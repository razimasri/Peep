// Optional, derived tables on explicitly indexed banks only. Use the same
// declaration when validating a private append, including FTS5's shadow tables.
export const SEARCH_SCHEMA = "CREATE VIRTUAL TABLE question_search USING fts5(body, tokenize='trigram case_sensitive 1')";
