"""Portable references for source-backed content; SQLite row IDs stay library-local."""
from dataclasses import dataclass


@dataclass(frozen=True)
class PartReference:
    source_sha256: str
    question_key: str
    part_path: str


def part_references(conn, revision_id):
    """Resolve a specific extraction revision to portable references, including the root part."""
    return {part: PartReference(digest, key, path) for part, digest, key, path in conn.execute("""
        SELECT pp.id, f.sha256, q.source_key, pp.part_path
        FROM question_revision qr JOIN question q ON q.id=qr.question_id
        JOIN question_part pp ON pp.revision_id=qr.id
        JOIN extraction_run er ON er.id=qr.extraction_run_id
        JOIN document d ON d.id=er.document_id JOIN local_file f ON f.id=d.file_id
        WHERE qr.id=? AND q.origin='paper' AND d.kind='question_paper'
    """, (revision_id,))}
