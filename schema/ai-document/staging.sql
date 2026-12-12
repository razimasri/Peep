-- Proposed additive staging schema. NOT applied to existing banks automatically.
-- Load after question_bank.sql. No AI response writes directly to approved content.
CREATE TABLE document_import_batch (
    id INTEGER PRIMARY KEY,
    contract_version INTEGER NOT NULL CHECK (contract_version > 0),
    profile_name TEXT NOT NULL,
    profile_version INTEGER NOT NULL CHECK (profile_version > 0),
    -- Preserve the entire response, including unknown fields in extension attributes.
    payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
    payload_sha256 TEXT NOT NULL CHECK (length(payload_sha256)=64 AND payload_sha256 NOT GLOB '*[^0-9a-f]*'),
    review_state TEXT NOT NULL DEFAULT 'draft' CHECK (review_state IN ('draft','approved','rejected')),
    reviewed_by TEXT,
    reviewed_at TEXT,
    received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (review_state <> 'approved' OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL))
) STRICT;

CREATE TABLE document_import_source (
    batch_id INTEGER NOT NULL REFERENCES document_import_batch(id),
    source_key TEXT NOT NULL,
    document_id INTEGER NOT NULL REFERENCES document(id),
    PRIMARY KEY (batch_id, source_key)
) STRICT;

CREATE TRIGGER document_import_payload_immutable
BEFORE UPDATE OF payload_json, payload_sha256, contract_version, profile_name, profile_version ON document_import_batch
BEGIN SELECT RAISE(ABORT, 'Create another draft batch; preserve the original AI response'); END;
