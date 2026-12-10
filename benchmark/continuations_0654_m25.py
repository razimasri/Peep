"""Resolve the known March 2025 carry-over flags without changing review verdicts."""
from collections import defaultdict
from dataclasses import dataclass


@dataclass(frozen=True)
class Continuation:
    component: str
    page: int
    question: str
    path: str
    previous_path: str
    finding_paths: tuple[str, ...]
    basis: str = "page_evidence"

    @property
    def label(self):
        return self.question + "".join(f"({part})" for part in self.path.split("/"))

    @property
    def stem(self):
        return f"0654_m25_qp_{self.component}"


CONTINUATIONS = (
    Continuation("42", 3, "1", "b/i", "b/i", ("", "b")),
    Continuation("42", 7, "2", "b/ii", "b", ("b",), "user_correction"),
    Continuation("52", 3, "1", "b/i", "b/i", ("b",)),
    Continuation("52", 6, "3", "d", "", ("",)),
    Continuation("52", 11, "5", "a/ii", "a", ("a",)),
    Continuation("62", 4, "1", "b/ii", "b", ("b",)),
)


def find_part(conn, continuation, path):
    return conn.execute(
        """SELECT qp.id FROM question_part qp
           JOIN question_revision qr ON qr.id=qp.revision_id
           JOIN question q ON q.id=qr.question_id
           JOIN paper_document pd ON pd.paper_id=q.paper_id
           JOIN document d ON d.id=pd.document_id
           JOIN extraction_run er ON er.id=qr.extraction_run_id AND er.document_id=d.id
           WHERE d.original_filename=? AND q.source_key=? AND qp.part_path=?
           ORDER BY qr.revision_number DESC LIMIT 1""",
        (continuation.stem + ".pdf", continuation.question, path),
    ).fetchone()


def anchored_region(conn, part_id, page, include_blocks=False):
    if include_blocks:
        region = conn.execute(
            """SELECT sr.id FROM source_region sr
               JOIN block_source bs ON bs.region_id=sr.id
               JOIN content_block cb ON cb.id=bs.block_id
               WHERE cb.part_id=? AND sr.page_index=? ORDER BY sr.y0 LIMIT 1""",
            (part_id, page - 1),
        ).fetchone()
        if region:
            return region
    return conn.execute(
        """SELECT sr.id FROM part_source ps JOIN source_region sr ON sr.id=ps.region_id
           WHERE ps.part_id=? AND sr.page_index=? ORDER BY ps.position LIMIT 1""",
        (part_id, page - 1),
    ).fetchone()


def record_continuations(conn):
    conn.execute("""
        CREATE TABLE IF NOT EXISTS benchmark_continuation (
            finding_id INTEGER PRIMARY KEY REFERENCES benchmark_finding(id),
            part_id INTEGER NOT NULL REFERENCES question_part(id),
            previous_region_id INTEGER NOT NULL REFERENCES source_region(id),
            current_region_id INTEGER NOT NULL REFERENCES source_region(id),
            basis TEXT NOT NULL CHECK (basis IN ('user_correction','page_evidence'))
        ) STRICT
    """)
    by_document = defaultdict(list)
    for item in CONTINUATIONS:
        current_part = find_part(conn, item, item.path)
        previous_part = find_part(conn, item, item.previous_path)
        if not current_part or not previous_part:
            raise ValueError(f"Missing part for {item.stem} p. {item.page} Q{item.label}.")
        current_region = anchored_region(conn, current_part[0], item.page, include_blocks=True)
        previous_region = anchored_region(conn, previous_part[0], item.page - 1)
        if not current_region or not previous_region:
            raise ValueError(f"Missing page evidence for {item.stem} p. {item.page} Q{item.label}.")
        findings = conn.execute(
            """SELECT bf.id FROM benchmark_finding bf JOIN document d ON d.id=bf.document_id
               WHERE d.original_filename=? AND bf.page_number=? AND bf.question_label=?
                 AND bf.detail='part record has no source region.' ORDER BY bf.id""",
            (item.stem + ".pdf", item.page, item.question),
        ).fetchall()
        if len(findings) != len(item.finding_paths):
            raise ValueError(f"Unexpected finding count for {item.stem} p. {item.page}.")
        for finding, in findings:
            conn.execute(
                """INSERT OR IGNORE INTO benchmark_continuation
                   (finding_id,part_id,previous_region_id,current_region_id,basis) VALUES (?,?,?,?,?)""",
                (finding, current_part[0], previous_region[0], current_region[0], item.basis),
            )
        by_document[item.stem].append(item)
    return by_document
