"""Stored question blocks and their owners, before any diagnostic or layout joins."""

QUESTION_BLOCKS = """
    SELECT cb.id AS block_id, cb.part_id, cb.choice_id, cb.position, cb.kind,
           cb.plain_text, cb.payload_json, lf.relative_path, lf.media_type,
           ch.label, q.printed_label AS question, qr.id AS revision_id, qr.extraction_run_id
    FROM content_block cb JOIN question_part qp ON qp.id=cb.part_id
    JOIN question_revision qr ON qr.id=qp.revision_id JOIN question q ON q.id=qr.question_id
    LEFT JOIN local_file lf ON lf.id=cb.asset_file_id
    LEFT JOIN question_choice ch ON ch.id=cb.choice_id
"""
