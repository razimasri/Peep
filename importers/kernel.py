"""Canonical extraction dispatch shared by desktop and WebAssembly adapters."""
from dataclasses import dataclass
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "benchmark"))

from .cambridge.cambridge import meta_data_check
from .routing import identify


@dataclass(frozen=True)
class ExtractionRoute:
    path: str
    profile_key: str
    edition: tuple[int, int]
    provisional_edition: bool


def resolve_route(source, cover, *, router_path="auto", edition=None):
    matches, metadata = meta_data_check(source, cover)
    if not matches:
        raise ValueError("The filename and cover do not match.")
    if metadata["type"] not in {"qp", "ms"}:
        raise ValueError("Expected a question paper or mark scheme.")
    if metadata['session'] == 'y':
        raise ValueError("Specimen papers and mark schemes are unsupported.")
    try:
        profile = identify(source, cover)
    except ValueError:
        profile = None
    path = router_path
    if path == "auto":
        path = "cambridge/scheme" if metadata['type'] == 'ms' else "cambridge/mcq" if "MULTIPLE CHOICE" in cover.upper() else "cambridge/written"
    if path not in {"cambridge/mcq", "cambridge/written", "cambridge/scheme"}:
        raise ValueError("Unknown router path. Use auto, cambridge/mcq, cambridge/written or cambridge/scheme.")
    if edition is not None and (not isinstance(edition, (list, tuple)) or len(edition) != 2
                               or any(type(year) is not int for year in edition) or edition[0] > edition[1]):
        raise ValueError("Supply the first and last syllabus exam years.")
    years = tuple(edition) if edition is not None else profile.edition if profile else (2000 + int(metadata["year"]),) * 2
    key = profile.key if profile and path.endswith(profile.extractor) else f"cambridge-alpha-{path.rsplit('/', 1)[1]}"
    return ExtractionRoute(path, key, years, edition is None and profile is None)


def extract_into(conn, source, library, route, *, scheme=None, router_path="auto", scheme_pipeline=None):
    """Execute the same stages into the caller's transaction on either platform.

    The adapter creates the workspace and schema. No publication, UI or worker
    lifecycle belongs in this kernel. Older command-specific entry points remain
    compatibility wrappers over these same implementations, not separate engines.
    """
    import json
    import pymupdf
    from .scheme_ingestion import existing_question_paper, import_scheme
    from .scheme_alignment import align_available
    from .extraction_versions import ensure_provenance_schema
    ensure_provenance_schema(conn)
    first_new_run = conn.execute("SELECT coalesce(max(id),0) FROM extraction_run").fetchone()[0]
    first_new_edition = conn.execute("SELECT coalesce(max(id),0) FROM syllabus_edition").fetchone()[0]
    with pymupdf.open(source) as pdf:
        valid, metadata = meta_data_check(source, pdf[0].get_text())
    if not valid:
        raise ValueError("Source identity does not match its cover.")
    if route.path == "cambridge/scheme":
        if metadata['type'] != 'ms' or scheme is not None:
            raise ValueError("Submit one mark scheme to the scheme route.")
        sibling = source.with_name(source.name.replace('_ms_', '_qp_'))
        # Local discovery is only a candidate lookup; printed identity is checked
        # again by the same QP route before any extraction or association.
        if sibling != source and sibling.is_file():
            with pymupdf.open(sibling) as pdf:
                qp_route = resolve_route(sibling, pdf[0].get_text(), edition=None if route.provisional_edition else route.edition)
                qp_valid, qp_metadata = meta_data_check(sibling, pdf[0].get_text())
            if not qp_valid or {**qp_metadata, 'type':'ms'} != metadata:
                raise ValueError("The local question paper does not match the mark scheme.")
            return extract_into(conn, sibling, library, qp_route, scheme=source, router_path=router_path)
        import_scheme(conn, source, library)
    elif metadata['type'] != 'qp':
        raise ValueError("The selected question-paper route requires a question paper.")
    elif existing_question_paper(conn, source, metadata) is not None:
        if scheme is not None:
            with pymupdf.open(scheme) as pdf:
                ms_ok, ms_metadata = meta_data_check(scheme, pdf[0].get_text())
            if not ms_ok or {**metadata, 'type':'ms'} != ms_metadata:
                raise ValueError("Question and mark scheme identities do not match.")
            if scheme_pipeline == 'mark_scheme':
                # Reuse the saved QP and existing MCQ answer-key extractor.
                from import_cambridge_mcq import Importer
                from .cambridge.evidence import page_evidence
                paper = existing_question_paper(conn, source, metadata)
                store = Importer(conn, library)
                for part, label, choice in conn.execute("""SELECT p.id,q.printed_label,c.label FROM question q
                    JOIN question_revision r ON r.id=coalesce(q.active_revision_id,(SELECT id FROM question_revision WHERE question_id=q.id ORDER BY revision_number DESC LIMIT 1))
                    JOIN question_part p ON p.revision_id=r.id JOIN question_choice c ON c.part_id=p.id
                    WHERE q.paper_id=? AND p.parent_id IS NULL""", (paper,)):
                    store.parts[label] = part
                    store.choices[label, choice] = True
                with pymupdf.open(scheme) as pdf:
                    evidence = [page_evidence(p) for p in pdf]
                document, run = store.register(scheme, 'mark_scheme', paper, ms_metadata, evidence, pipeline='mark_scheme')
                store.scheme(document, run, evidence, None)
                store.finish(run)
            else:
                import_scheme(conn, scheme, library)
    elif route.path == "cambridge/mcq":
        from import_cambridge_mcq import extract_mcq
        extract_mcq(conn, source, library, route.edition, scheme_path=scheme, profile_key=route.profile_key)
    else:
        from import_cambridge_written import extract_written
        extract_written(conn, source, library, route.edition, profile_key=route.profile_key)
        if scheme is not None:
            with pymupdf.open(scheme) as pdf:
                ms_ok, ms_metadata = meta_data_check(scheme, pdf[0].get_text())
            if not ms_ok or {**metadata, 'type':'ms'} != ms_metadata:
                raise ValueError("Question and mark scheme identities do not match.")
            import_scheme(conn, scheme, library)
    align_available(conn)
    configuration = {"router_path": router_path, "resolved_path": route.path, "edition": list(route.edition),
                     "edition_status": "exam_year_only" if route.provisional_edition else "identified_or_supplied"}
    for run, raw in conn.execute("SELECT id,configuration_json FROM extraction_run WHERE id>?", (first_new_run,)).fetchall():
        conn.execute("UPDATE extraction_run SET configuration_json=? WHERE id=?", (json.dumps({**json.loads(raw), **configuration}), run))
    if route.provisional_edition:
        conn.execute("UPDATE syllabus_edition SET publication_version='unverified' WHERE id>? AND id IN "
                     "(SELECT pe.edition_id FROM paper_entry pe JOIN paper_document pd ON pd.paper_id=pe.paper_id "
                     "JOIN extraction_run er ON er.document_id=pd.document_id WHERE er.id>?)", (first_new_edition, first_new_run))
    return configuration
