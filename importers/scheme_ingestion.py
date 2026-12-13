"""Incremental scheme ingestion shared by native and browser database adapters."""
import hashlib

from .scheme_alignment import align_available, paper_for_metadata


def existing_question_paper(conn, source, metadata):
    paper = paper_for_metadata(conn, metadata)
    if paper is None:
        return None
    digest = hashlib.sha256(source.read_bytes()).hexdigest()
    matches = conn.execute("""SELECT 1 FROM document d JOIN local_file f ON f.id=d.file_id
        JOIN paper_document pd ON pd.document_id=d.id JOIN extraction_run er ON er.document_id=d.id
        WHERE pd.paper_id=? AND d.kind='question_paper' AND f.sha256=?
        AND er.state IN ('succeeded','needs_review') LIMIT 1""", (paper, digest)).fetchone()
    if not matches:
        raise ValueError("A different question-paper source already owns this identity; explicit revision import is required.")
    return paper


def import_scheme(conn, source, library):
    import pymupdf
    from .cambridge.cambridge import meta_data_check
    from .cambridge.evidence import page_evidence
    from .cambridge.mark_scheme import store_scheme
    from import_cambridge_written import WrittenImporter
    with pymupdf.open(source) as pdf:
        valid, metadata = meta_data_check(source, pdf[0].get_text())
        if not valid or metadata['type'] != 'ms':
            raise ValueError("Scheme identity is uncertain; retain as a catalogue source without automatic alignment.")
        digest = hashlib.sha256(source.read_bytes()).hexdigest()
        existing = conn.execute("SELECT er.id FROM extraction_run er JOIN document d ON d.id=er.document_id JOIN local_file f ON f.id=d.file_id WHERE d.kind='mark_scheme' AND f.sha256=? AND er.state IN ('succeeded','needs_review')", (digest,)).fetchone()
        if existing:
            align_available(conn)
            return existing[0]
        paper = paper_for_metadata(conn, metadata)
        store = WrittenImporter(conn, library, profile_key="cambridge-mark-scheme")
        evidence = [page_evidence(p) for p in pdf]
        document, run = store.register(source, 'mark_scheme', paper, metadata, evidence, pipeline='written_mark_scheme')
        store_scheme(store, document, run, evidence, paper=paper)
        store.finish(run)
        return run
