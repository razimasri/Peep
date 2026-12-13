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
    if not matches or metadata["type"] != "qp" or metadata['session'] == 'y':
        raise ValueError("The question-paper filename and cover do not match.")
    try:
        profile = identify(source, cover)
    except ValueError:
        profile = None
    path = router_path
    if path == "auto":
        path = "cambridge/mcq" if "MULTIPLE CHOICE" in cover.upper() else "cambridge/written"
    if path not in {"cambridge/mcq", "cambridge/written"}:
        raise ValueError("Unknown router path. Use auto, cambridge/mcq or cambridge/written.")
    if edition is not None and (not isinstance(edition, (list, tuple)) or len(edition) != 2
                               or any(type(year) is not int for year in edition) or edition[0] > edition[1]):
        raise ValueError("Supply the first and last syllabus exam years.")
    years = tuple(edition) if edition is not None else profile.edition if profile else (2000 + int(metadata["year"]),) * 2
    key = profile.key if profile and path.endswith(profile.extractor) else f"cambridge-alpha-{path.rsplit('/', 1)[1]}"
    return ExtractionRoute(path, key, years, edition is None and profile is None)


def extract_into(conn, source, library, route, *, scheme=None, router_path="auto"):
    """Execute the same stages into the caller's transaction on either platform.

    The adapter creates the workspace and schema. No publication, UI or worker
    lifecycle belongs in this kernel. Older command-specific entry points remain
    compatibility wrappers over these same implementations, not separate engines.
    """
    import json
    first_new_run = conn.execute("SELECT coalesce(max(id),0) FROM extraction_run").fetchone()[0]
    if route.path == "cambridge/mcq":
        from import_cambridge_mcq import extract_mcq
        extract_mcq(conn, source, library, route.edition, scheme_path=scheme, profile_key=route.profile_key)
    else:
        if scheme is not None:
            raise ValueError("Written mark-scheme extraction is not implemented. Submit the question paper alone.")
        from import_cambridge_written import extract_written
        extract_written(conn, source, library, route.edition, profile_key=route.profile_key)
    configuration = {"router_path": router_path, "resolved_path": route.path, "edition": list(route.edition),
                     "edition_status": "exam_year_only" if route.provisional_edition else "identified_or_supplied"}
    conn.execute("UPDATE extraction_run SET configuration_json=? WHERE id>?",
                 (json.dumps(configuration), first_new_run))
    if route.provisional_edition:
        conn.execute("UPDATE syllabus_edition SET publication_version='unverified' WHERE id IN "
                     "(SELECT pe.edition_id FROM paper_entry pe JOIN paper_document pd ON pd.paper_id=pe.paper_id "
                     "JOIN extraction_run er ON er.document_id=pd.document_id WHERE er.id>?)", (first_new_run,))
    return configuration
