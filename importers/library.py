"""Append a single API v1 extraction snapshot to a private SQLite library.

Snapshot row IDs belong to the isolated extraction. Resolve references through
the canonical schema and allocate new library IDs inside the caller's transaction.
"""
from contextlib import closing
import json
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory

from importers.extraction_versions import ensure_provenance_schema

# Dependency order for the deterministic kernel's output. Reject unfamiliar
# populated tables so an older publisher cannot silently discard new content.
TABLES = (
    "local_file", "document", "document_page", "source_region", "document_cover_code",
    "syllabus", "syllabus_edition", "assessment_format", "paper", "paper_entry",
    "paper_document", "series_document", "extraction_run", "question", "question_revision",
    "question_part", "question_choice", "content_block", "content_math", "figure_component",
    "figure_replay", "part_source", "block_source", "paper_resource", "resource_source",
    "part_resource", "mark_scheme", "mark_entry", "mark_entry_source", "part_mark_entry",
)
LOOKUPS = {
    "syllabus": ("awarding_body", "code"),
    "syllabus_edition": ("syllabus_id", "first_exam_year", "last_exam_year", "publication_version"),
    "assessment_format": ("format_key", "format_revision"),
}


def insert(conn, table, row):
    if any(not key.isidentifier() for key in row):
        raise ValueError("Invalid record column")
    columns = ", ".join(f'"{key}"' for key in row)
    slots = ", ".join("?" for _ in row)
    return conn.execute(f'INSERT INTO "{table}" ({columns}) VALUES ({slots})', tuple(row.values())).lastrowid


def register_file(conn, row):
    old = conn.execute("SELECT id, relative_path, byte_count FROM local_file WHERE sha256=?", (row["sha256"],)).fetchone()
    if old:
        if old[2] != row["byte_count"]:
            raise ValueError("Inconsistent file size for the same checksum")
        return old[:2]
    path = Path(row["relative_path"])
    number = 1
    while conn.execute("SELECT 1 FROM local_file WHERE relative_path=?", (row["relative_path"],)).fetchone():
        number += 1
        row["relative_path"] = path.with_name(f"{path.stem}-{number}{path.suffix}").as_posix()
    return insert(conn, "local_file", row), row["relative_path"]


def register_document(conn, row):
    old = conn.execute("SELECT id, metadata_json, kind FROM document WHERE file_id=?", (row["file_id"],)).fetchone()
    if old is None:
        return insert(conn, "document", row)
    doc, metadata, kind = old
    if kind not in ("other", row["kind"]):
        raise ValueError("The library identifies this original as another document kind.")
    if conn.execute("SELECT 1 FROM extraction_run WHERE document_id=?", (doc,)).fetchone():
        raise ValueError("This source already has an extraction. Existing revisions were kept.")
    merged = json.loads(metadata)
    merged.update(json.loads(row["metadata_json"]))
    conn.execute("UPDATE document SET metadata_json=?, kind=? WHERE id=?", (json.dumps(merged), row["kind"], doc))
    return doc


def link_intake(conn, document, intake):
    # A scheme or report may arrive before its paper. Retain its proposed
    # placements in metadata and resolve them when a matching entry exists.
    placement = """ FROM paper_entry pe JOIN syllabus_edition e ON e.id=pe.edition_id
        JOIN syllabus s ON s.id=e.syllabus_id WHERE s.awarding_body=? AND s.code=?
        AND pe.exam_year=? AND pe.series_code=?"""
    for key in intake.get("papers", []):
        conn.execute("INSERT OR IGNORE INTO paper_document SELECT pe.paper_id, ?" + placement +
                     " AND pe.component_code=? AND pe.variant_code=?", (document, *json.loads(key)))
    for key in intake.get("series", []):
        conn.execute("INSERT OR IGNORE INTO series_document SELECT e.id, pe.exam_year, pe.series_code, ?" +
                     placement, (document, *json.loads(key)))


def append_import(conn, records, sources, snapshot=None, record_times=None):
    """Return the repository paths to verify before publishing the SQLite image."""
    ensure_provenance_schema(conn)
    files = {}
    sources_by_hash = {s["sha256"]: s for s in sources}
    snapshot_id = None
    if snapshot:
        snapshot_id, files[snapshot["sha256"]] = register_file(conn, snapshot)
    if not records:
        for source in sources:
            row = {k: source[k] for k in ("sha256", "relative_path", "media_type", "byte_count")}
            file_id, files[row["sha256"]] = register_file(conn, row)
            doc = register_document(conn, dict(file_id=file_id, original_filename=source["name"], kind=source["kind"],
                                               metadata_json=json.dumps({"intake": source["intake"]})))
            link_intake(conn, doc, source["intake"])
        return files

    if any(rows and table not in TABLES for table, rows in records.items()):
        raise ValueError("This extraction contains records requiring a newer library publisher.")
    if {row["sha256"] for row in records["local_file"] if row["media_type"] == "application/pdf"} != set(sources_by_hash):
        raise ValueError("The original PDFs do not match the extraction.")
    ids = {}
    active = []
    for table in TABLES:
        rows = records.get(table, [])
        if not rows:
            continue
        references = {r[3]: r[2] for r in conn.execute(f'PRAGMA foreign_key_list("{table}")') if r[4] == "id"}
        # source_region points to a composite document_page key. Its document
        # column ultimately refers to document.id; page indexes stay local.
        if table == "source_region":
            references["document_id"] = "document"
        ids[table] = {}
        for original in rows:
            row = dict(original)
            old_id = row.pop("id", None)
            if table in ("question_revision", "extraction_run"):
                column = "started_at" if table == "extraction_run" else "created_at"
                row.setdefault(column, (record_times or {}).get(table, {}).get(str(old_id), "unknown"))
            if table == "question" and row.get("active_revision_id") is not None:
                active.append((old_id, row.pop("active_revision_id")))
            for column, target in references.items():
                if row.get(column) is not None:
                    row[column] = ids[target][row[column]]
            if table == "local_file":
                new_id, files[row["sha256"]] = register_file(conn, row)
            elif table == "document":
                new_id = register_document(conn, row)
            else:
                if table == "extraction_run" and snapshot_id and row.get("raw_snapshot_file_id") is None:
                    row["raw_snapshot_file_id"] = snapshot_id
                prior = None
                if table in LOOKUPS:
                    keys = LOOKUPS[table]
                    where = " AND ".join(f"{key}=?" for key in keys)
                    prior = conn.execute(f"SELECT id FROM {table} WHERE {where}", [row[k] for k in keys]).fetchone()
                if table == "paper_entry":
                    prior_identity = conn.execute("""
                        SELECT 1 FROM paper_entry pe JOIN syllabus_edition se ON se.id=pe.edition_id
                        WHERE se.syllabus_id=(SELECT syllabus_id FROM syllabus_edition WHERE id=?)
                          AND pe.exam_year=? AND pe.series_code=? AND pe.component_code=? AND pe.variant_code=?
                    """, [row[k] for k in ("edition_id", "exam_year", "series_code", "component_code", "variant_code")]).fetchone()
                    if prior_identity:
                        raise ValueError("This paper identity is already in the library.")
                new_id = prior[0] if prior else insert(conn, table, row)
            if old_id is not None:
                ids[table][old_id] = new_id
    for doc, intake in conn.execute("""SELECT id, json_extract(metadata_json, '$.intake') FROM document
            WHERE json_type(metadata_json, '$.intake')='object'"""):
        link_intake(conn, doc, json.loads(intake))
    for question, revision in active:
        conn.execute("UPDATE question SET active_revision_id=? WHERE id=?",
                     (ids["question_revision"][revision], ids["question"][question]))
    return files


def configure_image_connection(conn):
    # The pinned Pyodide SQLite predates the innocuous flag on json_valid.
    # Its trusted_schema=OFF rejects even our own schema's JSON checks.
    safe_json = any(row[0] == "json_valid" and row[5] & 0x200000 for row in conn.execute("PRAGMA function_list"))
    if safe_json:
        conn.execute("PRAGMA trusted_schema=OFF")
        return

    def definitions(database):
        return {row[0].replace("\r\n", "\n") for row in database.execute(
            "SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL")}

    schema = (Path(__file__).resolve().parents[1] / "schema/question_bank.sql").read_text(encoding="utf-8")
    legacy = "".join(line for line in schema.splitlines(keepends=True) if "components_json" not in line)
    actual = definitions(conn)
    for ddl in (schema, legacy):
        with closing(sqlite3.connect(":memory:")) as reference:
            reference.executescript(ddl)
            if actual == definitions(reference):
                return
            ensure_provenance_schema(reference)
            if actual == definitions(reference):
                return
    raise ValueError("This library schema needs a newer SQLite runtime. Its files have been kept.")


def prepare_image(image, publication):
    """Worker adapter. Only the filesystem adapter can publish these candidate bytes."""
    with TemporaryDirectory(prefix="peep-library-") as folder:
        path = Path(folder) / "working.sqlite"
        path.write_bytes(image)
        with closing(sqlite3.connect(path)) as conn, conn:
            conn.execute("PRAGMA foreign_keys=ON")
            configure_image_connection(conn)
            conn.execute("BEGIN IMMEDIATE")
            files = append_import(conn, **publication)
            if conn.execute("PRAGMA foreign_key_check").fetchone() or conn.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                raise ValueError("Library integrity validation failed")
        return path.read_bytes(), files
