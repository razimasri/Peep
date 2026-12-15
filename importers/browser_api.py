"""Platform-neutral, versioned adapter around the canonical SQLite importer.

No browser imports or alternate extraction heuristics belong here. PDFs and
assets live only in a temporary workspace; callers decide how to persist results.
"""
import base64
from contextlib import closing
import hashlib
import importlib.metadata
import json
from pathlib import Path
import sqlite3
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "benchmark"))

from importers.library import LibrarySession, prepare_image as prepare_library

API_VERSION = 1


def _check_basename(filename):
    from importers.catalogue import check_basename

    try:
        check_basename(filename)
    except ValueError:
        raise ValueError("Submit a PDF basename, not a filesystem path.") from None


def _read_cover(data, *, require_pdf=False):
    import pymupdf

    with pymupdf.open(stream=bytes(data), filetype="pdf") as pdf:
        if require_pdf and not pdf.is_pdf:
            raise ValueError("The selected file is not a PDF.")
        if not pdf.page_count or pdf.needs_pass:
            raise ValueError("PDF is empty or requires a password.")
        return pdf[0].get_text()


# Both platform adapters use the same source inspection and ZIP expansion.
from importers.catalogue import inspect_document, expand_archive
from importers.cambridge.identification import syllabus_index, syllabus_reference


def catalogue_references(placements):
    codes = {p[1] for p in placements if p[0] == 'Cambridge' and p[1]}
    return {
        'references': [syllabus_reference(placement) for placement in placements],
        'timetables': {code: syllabus_index().get(code, {}).get('timetable_observations', [])
                       for code in sorted(codes)},
    }


def versions():
    def package_version(name):
        try:
            return importlib.metadata.version(name)
        except importlib.metadata.PackageNotFoundError:
            return "unavailable"

    from importers.extraction_versions import COMPONENTS
    dependencies = {}
    for name in ("PyMuPDF", "pdfplumber", "pdfminer.six", "Pillow", "matplotlib", "fonttools", "svgelements"):
        dependencies[name] = package_version(name)
    return {"api_version": API_VERSION, "components": {key: value.version for key, value in COMPONENTS.items()},
            "dependencies": dependencies}


def extract_document(data, filename, *, scheme_data=None, scheme_filename=None, progress=None,
                     router_path="auto", edition=None, prior_result=None, scheme_pipeline=None):
    """Run the canonical MCQ/written importer; explicit selection is never a fallback.

    JSON-safe result; absent means supported but not found, not_extracted means
    unsupported/not submitted. Failures have explicit error codes, never a fallback.
    """
    progress = progress or (lambda phase: None)
    result = {"api_version": API_VERSION, "status": "failed", "features": {}, "errors": []}
    for feature in ("paper", "questions", "math", "tables", "diagrams", "mark_scheme",
                    "examiner_report", "grade_threshold", "syllabus"):
        result["features"][feature] = {"state": "not_extracted"}
    try:
        _check_basename(filename)
        from importers.kernel import resolve_route, extract_into
        from cambridge_store import SCHEMA
        from presentation import read_question_revision
        progress("classifying")
        route = resolve_route(filename, _read_cover(data), router_path=router_path, edition=edition)
        with TemporaryDirectory(prefix="peep-extract-") as directory, closing(sqlite3.connect(":memory:")) as conn:
            root = Path(directory)
            source = root / filename
            source.write_bytes(bytes(data))
            scheme = None
            if scheme_data is not None:
                if not scheme_filename or Path(scheme_filename).name != scheme_filename or any(c in scheme_filename for c in "/\\"):
                    raise ValueError("The mark scheme requires a PDF basename.")
                if scheme_filename == filename:
                    raise ValueError("Question paper and mark scheme must have distinct filenames.")
                scheme = root / scheme_filename
                scheme.write_bytes(bytes(scheme_data))
            conn.executescript(SCHEMA.read_text(encoding="utf-8"))
            progress("extracting")
            with conn:
                if prior_result is not None:
                    _restore_result(conn, root / "repository", prior_result)
                configuration = extract_into(conn, source, root / "repository", route, scheme=scheme, router_path=router_path,
                                             scheme_pipeline=scheme_pipeline)
            if conn.execute("PRAGMA foreign_key_check").fetchone():
                raise ValueError("Extraction failed database validation.")
            progress("serializing")
            records = {}
            # Relational snapshot is useful for parity and future persistence adapters.
            # Volatile run/revision timestamps are deliberately omitted from API v1.
            for (table,) in conn.execute("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name"):
                if table == 'file_content':
                    continue
                cursor = conn.execute(f'SELECT * FROM "{table}" ORDER BY rowid' if table not in {"paper_entry"} else f'SELECT * FROM "{table}"')
                columns = [column[0] for column in cursor.description]
                records[table] = [{key: value for key, value in zip(columns, row) if key not in {"created_at", "started_at"}}
                                  for row in cursor]
            # API v1 records remain deterministic. Carry original clock values
            # separately for library publication and provenance-preserving copies.
            result["record_times"] = {
                table: {str(key): value for key, value in conn.execute(f"SELECT id, {column} FROM {table}")}
                for table, column in (("extraction_run", "started_at"), ("question_revision", "created_at"))
            }
            result["questions"] = [read_question_revision(conn, row[0]) for row in conn.execute("SELECT id FROM question_revision ORDER BY id")]
            result["profile"] = route.profile_key
            result["configuration"] = configuration
            result["records"] = records
            result["source_sha256"] = hashlib.sha256(bytes(data)).hexdigest()
            result["provenance"] = versions()
            result["runs"] = [{"id": row[0], "state": row[1], "components": json.loads(row[2]), "diagnostics": json.loads(row[3])}
                              for row in conn.execute("SELECT id,state,components_json,diagnostics_json FROM extraction_run ORDER BY id")]
            result["assets"] = [{"path": row[0], "media_type": row[1], "base64": base64.b64encode(row[2]).decode("ascii")}
                                for row in conn.execute("SELECT f.relative_path,f.media_type,c.content FROM local_file f JOIN file_content c ON c.file_id=f.id WHERE f.media_type <> 'application/pdf' ORDER BY f.id")]
            for feature, table in (("paper", "paper"), ("questions", "question"), ("math", "content_math"),
                                   ("mark_scheme", "mark_scheme")):
                if feature == "mark_scheme" and scheme is None and not records[table]:
                    continue
                result["features"][feature] = {"state": "present" if records[table] else "absent"}
            for feature, kinds in (("tables", {"table"}), ("diagrams", {"figure", "graph", "matching"})):
                result["features"][feature] = {"state": "present" if any(row["kind"] in kinds for row in records["content_block"]) else "absent"}
            alignment_review = any(r["state"] in {"pending", "needs_review"} for r in records.get("mark_scheme_alignment", []))
            result["status"] = "needs_review" if alignment_review or any(run["state"] == "needs_review" for run in result["runs"]) else "succeeded"
    except Exception as error:
        result["errors"].append({"code": "extraction_failed", "message": str(error), "type": type(error).__name__})
        for feature in ("paper", "questions", "math", "tables", "diagrams"):
            result["features"][feature] = {"state": "failed"}
        if scheme_data is not None:
            result["features"]["mark_scheme"] = {"state": "failed"}
    return result


def debug_pdf(conn, data, document_id, revision_id):
    """Render a saved revision with the same painter as the printed review."""
    from collections import defaultdict
    from types import SimpleNamespace

    import pymupdf
    from debug import draw_svg_region
    from importers.cambridge.evidence import page_evidence
    from render_0654_m25_overlay import OverlayFonts, render_document, rows_for_document
    from retained_svg import tonal_svg

    source = conn.execute(
        """SELECT f.sha256 FROM document d JOIN local_file f ON f.id=d.file_id
           WHERE d.id=? AND d.kind='question_paper'""", (document_id,),
    ).fetchone()
    if source is None or source[0] != hashlib.sha256(data).hexdigest():
        raise ValueError("The PDF does not match the recorded question paper.")

    row_factory = conn.row_factory
    try:
        conn.row_factory = sqlite3.Row
        painted = rows_for_document(conn, document_id, revision_id)
    finally:
        conn.row_factory = row_factory

    labels, numbers, visuals, owners = (defaultdict(list), defaultdict(list), defaultdict(list), defaultdict(dict))
    pages = set(painted)
    question = None
    for index, y, question, path, marks, position in conn.execute(
        """SELECT sr.page_index,sr.y0,q.printed_label,p.part_path,p.maximum_marks,ps.position
           FROM question_part p JOIN question_revision qr ON qr.id=p.revision_id
           JOIN question q ON q.id=qr.question_id JOIN part_source ps ON ps.part_id=p.id
           JOIN source_region sr ON sr.id=ps.region_id
           WHERE p.revision_id=? AND sr.document_id=? ORDER BY sr.page_index,sr.y0""",
        (revision_id, document_id),
    ):
        pages.add(index)
        if not path and position == 0:
            numbers[index].append((y, question))
        if marks is not None:
            suffix = "".join(f"({part})" for part in path.split("/") if part)
            labels[index].append((y, f"{question}{suffix}", str(marks)))

    if conn.execute("SELECT 1 FROM sqlite_schema WHERE name='figure_component'").fetchone():
        for index, *row in conn.execute(
            """SELECT sr.page_index,sr.x0,sr.y0,sr.x1,sr.y1,fc.kind,
                      fc.label_block_id,fc.figure_block_id,f.media_type,c.content
               FROM figure_component fc JOIN source_region sr ON sr.id=fc.source_region_id
               JOIN content_block b ON b.id=fc.figure_block_id JOIN question_part p ON p.id=b.part_id
               LEFT JOIN local_file f ON f.id=fc.asset_file_id LEFT JOIN file_content c ON c.file_id=f.id
               WHERE p.revision_id=? AND sr.document_id=? ORDER BY fc.position""",
            (revision_id, document_id),
        ):
            box, kind, label, block, media_type, asset = tuple(row[:4]), *row[4:]
            if kind == "label" and label is not None:
                owners[index][label] = block
            if asset is not None:
                pages.add(index)
                visuals[index].append((box, block, media_type, asset))

    # Older revisions can store a single composed figure asset instead of components.
    for index, x0, y0, x1, y1, block, media_type, asset in conn.execute(
        """SELECT sr.page_index,sr.x0,sr.y0,sr.x1,sr.y1,b.id,f.media_type,c.content
           FROM content_block b JOIN question_part p ON p.id=b.part_id
           JOIN block_source bs ON bs.block_id=b.id JOIN source_region sr ON sr.id=bs.region_id
           JOIN local_file f ON f.id=b.asset_file_id JOIN file_content c ON c.file_id=f.id
           WHERE p.revision_id=? AND sr.document_id=?
             AND (SELECT count(*) FROM block_source WHERE block_id=b.id)=1""",
        (revision_id, document_id),
    ):
        if not any(item[1] == block for item in visuals[index]):
            pages.add(index)
            visuals[index].append(((x0, y0, x1, y1), block, media_type, asset))

    if not pages:
        raise ValueError("This question has no saved source regions in this PDF.")

    def paint_saved_visuals(page, layer):
        for box, _, media_type, asset in visuals[page.number]:
            if media_type == "image/svg+xml":
                draw_svg_region(page, tonal_svg(asset), box, layer=layer)
            elif media_type in {"image/png", "image/jpeg", "image/webp", "image/gif"}:
                page.insert_image(pymupdf.Rect(box), stream=asset, keep_proportion=False, oc=layer)
        return {}

    with pymupdf.open(stream=data, filetype="pdf") as original:
        evidence = {str(index + 1): page_evidence(original[index]) for index in sorted(pages)}
    continuations = [
        SimpleNamespace(page=index + 1, label=question)
        for index in sorted(pages) if question is not None and index - 1 in pages
    ]
    return render_document(
        data, None, evidence, painted, labels, numbers, continuations, OverlayFonts(),
        paint_saved_visuals=paint_saved_visuals, label_owners=owners,
    )


def _restore_result(conn, library, prior):
    """Restore the bank's canonical envelope for incremental worker requests.

    No SQL from the envelope is executed. Schema/table/column allowlists come
    from this build. Existing extraction and alignment provenance is preserved.
    The host retains original PDFs; the envelope contains non-PDF assets only.
    """
    from local_store import LocalStore
    if prior.get("api_version") != API_VERSION or prior.get("status") not in {"succeeded", "needs_review"}:
        raise ValueError("Incremental extraction requires a successful canonical API result.")
    tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_schema WHERE type='table'")}
    if not conn.in_transaction:
        conn.execute("BEGIN")
    conn.execute("PRAGMA defer_foreign_keys=ON")
    for table, rows in prior["records"].items():
        if table not in tables:
            raise ValueError("Unknown table in previous extraction result.")
        columns = {r[1] for r in conn.execute(f'PRAGMA table_info("{table}")')}
        for row in rows:
            if not row or set(row) - columns:
                raise ValueError("Unknown columns in previous extraction result.")
            row = dict(row)
            if table in {'extraction_run', 'question_revision'}:
                column = 'started_at' if table == 'extraction_run' else 'created_at'
                row[column] = prior.get('record_times', {}).get(table, {}).get(str(row['id']), 'unknown')
            names = ",".join(f'"{c}"' for c in row)
            bindings = ",".join("?" for c in row)
            conn.execute(f'INSERT INTO "{table}"({names}) VALUES({bindings})', tuple(row.values()))
    store = LocalStore(conn, library)
    for asset in prior.get("assets", []):
        store.file_bytes(asset["path"], base64.b64decode(asset["base64"], validate=True), asset["media_type"])
    if conn.execute("PRAGMA foreign_key_check").fetchone():
        raise ValueError("Previous result has inconsistent references.")
