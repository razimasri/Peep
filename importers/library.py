"""Append a single API v1 extraction snapshot to a private SQLite library.

Snapshot row IDs belong to the isolated extraction. Resolve references through
the canonical schema and allocate new library IDs inside the caller's transaction.
"""
from contextlib import closing
import json
import hashlib
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory

from importers.catalogue import record_occurrence
from importers.catalogue_schema import migrate_catalogue_schema
from importers.extraction_versions import ensure_provenance_schema

# Dependency order for the deterministic kernel's output. Reject unfamiliar
# populated tables so an older publisher cannot silently discard new content.
TABLES = (
    "local_file", "document", "document_page", "source_region", "document_cover_code",
    "syllabus", "syllabus_edition", "assessment_format", "paper", "paper_entry",
    "paper_document", "series_document", "extraction_run", "question", "question_revision",
    "question_part", "question_choice", "content_block", "content_math", "figure_component",
    "figure_replay", "part_source", "block_source", "paper_resource", "resource_source",
    "part_resource", "mark_scheme", "mark_entry", "mark_entry_source", "part_mark_entry", "mark_scheme_alignment",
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


def record_sources(conn, sources, files):
    documents = {}
    # Register containers and members before resolving any occurrence links.
    for source in sources:
        sha = source["sha256"]
        if sha in files:
            file_id = conn.execute("SELECT id FROM local_file WHERE sha256=?", (sha,)).fetchone()[0]
        else:
            row = {k: source[k] for k in ("sha256", "relative_path", "media_type", "byte_count")}
            file_id, files[sha] = register_file(conn, row)
        existing = conn.execute("SELECT id FROM document WHERE file_id=?", (file_id,)).fetchone()
        documents[sha] = existing[0] if existing else insert(conn, "document", {
            "file_id": file_id, "original_filename": source["name"], "kind": source["kind"],
            "metadata_json": json.dumps(source.get("identification") or {"intake": source["intake"]})})
    for source in sources:
        document = documents[source["sha256"]]
        intake = source.get("intake", {})
        link_intake(conn, document, intake)
        for key in intake.get("papers", []) or intake.get("series", []):
            identity = json.loads(key)
            if len(identity) == 4:
                identity.extend(["", ""])
            conn.execute("INSERT OR IGNORE INTO document_identity VALUES (?,?,?,?,?,?,?)", (document, *identity))
        for origin in intake.get("origins", []):
            container = None
            if origin.get("container_sha256"):
                row = conn.execute("SELECT d.id FROM document d JOIN local_file f ON f.id=d.file_id WHERE f.sha256=?",
                                   (origin["container_sha256"],)).fetchone()
                if not row:
                    raise ValueError("The original ZIP is required to recover this member.")
                container = row[0]
            record_occurrence(conn, document, origin.get("original_filename") or source["name"],
                              origin.get("identification") or source.get("identification") or {},
                              origin.get("source_path", ""), container, origin.get("member_path") or "")


def append_import(conn, records, sources, snapshot=None, record_times=None, prior_records=None, maintenance=None):
    """Return the repository paths to verify before publishing the SQLite image."""
    ensure_provenance_schema(conn)
    if "structure_json" not in {row[1] for row in conn.execute("PRAGMA table_info(mark_scheme)")}:
        conn.execute("ALTER TABLE mark_scheme ADD COLUMN structure_json TEXT "
                     "NOT NULL DEFAULT '{}' CHECK (json_valid(structure_json))")
    from importers.scheme_alignment import ensure_alignment_schema
    ensure_alignment_schema(conn)
    prior_ids = match_prior_records(conn, prior_records, maintenance=bool(maintenance)) if prior_records else {}
    if maintenance:
        from importers.maintenance import validate_replacement
        validate_replacement(conn, maintenance, records, prior_records)
    files = {}
    sources_by_hash = {s["sha256"]: s for s in sources}
    snapshot_id = None
    if snapshot:
        snapshot_id, files[snapshot["sha256"]] = register_file(conn, snapshot)
    if not records:
        record_sources(conn, sources, files)
        return files

    if any(rows and table not in TABLES for table, rows in records.items()):
        raise ValueError("This extraction contains records requiring a newer library publisher.")
    if {row["sha256"] for row in records["local_file"] if row["media_type"] == "application/pdf"} != {sha for sha, source in sources_by_hash.items() if source.get("media_type", "application/pdf") == "application/pdf"}:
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
            if table == "mark_scheme_alignment":
                row = remap_alignment(row, ids)
            prior_row = next((r for r in (prior_records or {}).get(table, []) if old_id is not None and r.get("id") == old_id), None)
            if prior_row is not None:
                new_id = prior_ids[table][old_id]
                changed = {k: v for k, v in original.items() if k != "id" and v != prior_row.get(k)}
                allowed = {"question_part": {"maximum_marks"}, "mark_scheme": {"structure_json"}, "mark_scheme_alignment": {"state"}}
                if set(changed) - allowed.get(table, set()):
                    raise ValueError("Incremental extraction changed protected source records.")
                if changed:
                    columns = ", ".join(f'"{k}"=?' for k in changed)
                    conn.execute(f'UPDATE "{table}" SET {columns} WHERE id=?', (*changed.values(), new_id))
                if table == "extraction_run" and snapshot_id and not maintenance:
                    conn.execute("UPDATE extraction_run SET raw_snapshot_file_id=? WHERE id=?", (snapshot_id, new_id))
                if table == "local_file":
                    files[row["sha256"]] = conn.execute("SELECT relative_path FROM local_file WHERE id=?", (new_id,)).fetchone()[0]
            elif old_id is None and prior_records and original in prior_records.get(table, []):
                continue
            elif table == "local_file":
                preferred = sources_by_hash.get(row["sha256"], {}).get("relative_path")
                if preferred:
                    row["relative_path"] = preferred
                new_id, files[row["sha256"]] = register_file(conn, row)
            elif maintenance and table in {"document", "syllabus_edition", "paper", "question", "question_revision", "document_page", "document_cover_code", "paper_entry", "paper_document", "series_document"}:
                from importers.maintenance import reuse_record
                new_id = reuse_record(conn, table, row, maintenance)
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
    record_sources(conn, sources, files)
    for question, revision in active:
        conn.execute("UPDATE question SET active_revision_id=? WHERE id=?",
                     (ids["question_revision"][revision], ids["question"][question]))
    if maintenance:
        from importers.maintenance import finish_replacement
        finish_replacement(conn, maintenance, ids)
    return files


def remap_alignment(row, ids):
    row = dict(row)
    inputs = json.loads(row["inputs_json"])
    if inputs["paper_id"] is not None:
        inputs["paper_id"] = ids["paper"][inputs["paper_id"]]
    inputs["scheme_run_id"] = ids["extraction_run"][inputs["scheme_run_id"]]
    for part in inputs["question_parts"]:
        for field, table in (("id", "question_part"), ("parent_id", "question_part"),
                             ("revision_id", "question_revision"), ("extraction_run_id", "extraction_run")):
            if part[field] is not None:
                part[field] = ids[table][part[field]]
    for entry in inputs["entries"]:
        entry[0] = ids["mark_entry"][entry[0]]
    result = json.loads(row["result_json"])
    for item in result["links"] + result["issues"]:
        for field, table in (("part_id", "question_part"), ("entry_id", "mark_entry"), ("extraction_run_id", "extraction_run")):
            if item.get(field) is not None:
                item[field] = ids[table][item[field]]
    row.update(inputs_json=json.dumps(inputs), result_json=json.dumps(result),
               input_signature=hashlib.sha256(json.dumps(inputs, sort_keys=True).encode()).hexdigest())
    return row


def match_prior_records(conn, records, maintenance=False):
    """Resolve a saved envelope against the live library; reject stale inputs.

    IDs in envelopes are local to extraction. Match every saved value after
    remapping references, so concurrent edits cannot be overwritten.
    """
    ids = {}
    for table in TABLES:
        ids[table] = {}
        references = {r[3]: r[2] for r in conn.execute(f'PRAGMA foreign_key_list("{table}")') if r[4] == "id"}
        if table == "source_region":
            references["document_id"] = "document"
        for original in records.get(table, []):
            row = dict(original)
            old_id = row.pop("id", None)
            if table == "question":
                row.pop("active_revision_id", None)
            for column, target in references.items():
                if row.get(column) is not None:
                    row[column] = ids[target][row[column]]
            if table == "local_file":
                row = {k: row[k] for k in ("sha256", "byte_count", "media_type")}
            if table == "extraction_run":
                row.pop("raw_snapshot_file_id", None)
            if maintenance and table == "paper":
                # Resolve the paper through its already matched QP original;
                # year/session/marks alone are shared by many library papers.
                linked = {ids['document'][link['document_id']] for link in records.get('paper_document', [])
                          if link['paper_id'] == old_id and any(d['id'] == link['document_id'] and d['kind'] == 'question_paper'
                                                               for d in records.get('document', []))}
                papers = {p for doc in linked for (p,) in conn.execute('SELECT paper_id FROM paper_document WHERE document_id=?', (doc,))}
                if len(papers) != 1:
                    raise ValueError('Saved extraction has an ambiguous question-paper identity.')
                row['id'] = next(iter(papers))
                if row.get('maximum_marks') is None:
                    row.pop('maximum_marks', None)
            local_publication = maintenance and table == 'syllabus_edition' and row.get('publication_version') in {'1', 'unverified'}
            if local_publication:
                row.pop('publication_version')
            if maintenance and table == "question_revision":
                row.pop("revision_number", None)
            if maintenance and table == "document_cover_code":
                row.pop("source_region_id", None)
            if table == "document":
                row.pop("metadata_json", None)
            if table == "mark_scheme_alignment":
                row = remap_alignment(row, ids)
            where = " AND ".join(f'"{k}" IS ?' for k in row)
            if local_publication:
                where += " AND publication_version IN ('1','unverified')"
            found = conn.execute(f'SELECT {"id" if old_id is not None else "1"} FROM "{table}" WHERE {where}' +
                                 (" ORDER BY id DESC LIMIT 1" if maintenance and old_id is not None else ""), tuple(row.values())).fetchall()
            if len(found) != 1:
                raise ValueError(f"Saved extraction {table} changed in the library. Reopen it and retry.")
            if old_id is not None:
                ids[table][old_id] = found[0][0]
    for original in records.get("question", []):
        expected = ids["question_revision"].get(original.get("active_revision_id"))
        if maintenance and expected is None:
            revisions = [r for r in records.get("question_revision", []) if r["question_id"] == original["id"]]
            if revisions:
                expected = ids["question_revision"][max(revisions, key=lambda r: r["revision_number"])["id"]]
        actual = conn.execute("SELECT active_revision_id FROM question WHERE id=?", (ids["question"][original["id"]],)).fetchone()[0]
        if actual != expected and not (maintenance and actual is None):
            raise ValueError("Saved extraction changed in the library. Reopen it and retry.")
    return ids


def configure_image_connection(conn):
    # The pinned Pyodide SQLite predates the innocuous flag on json_valid.
    # Its trusted_schema=OFF rejects even our own schema's JSON checks.
    safe_json = any(row[0] == "json_valid" and row[5] & 0x200000 for row in conn.execute("PRAGMA function_list"))
    if safe_json:
        conn.execute("PRAGMA trusted_schema=OFF")
        return

    def definitions(database):
        # SQLite's own ALTER TABLE and our additive migrations vary whitespace.
        # Compare SQL tokens, preserving quoted literals and every constraint.
        import re
        def tokens(sql):
            sql = sql.replace('CREATE TABLE "document" (', 'CREATE TABLE document (')
            return tuple(re.findall(r"'(?:''|[^'])*'|\"(?:\"\"|[^\"])*\"|\w+|[^\s]", sql))
        return {tokens(row[0]) for row in database.execute(
            "SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL")}

    schema = (Path(__file__).resolve().parents[1] / "schema/question_bank.sql").read_text(encoding="utf-8")
    # Earlier releases had the original document kind constraint and neither
    # catalogue table. Both generations can also lack component tracking.
    old_schema = schema[:schema.index("-- Byte identity")] + schema[schema.index("CREATE TABLE document_page"):]
    old_schema = old_schema.replace("'other',\n        'pre_release_material', 'administrative_notice', 'archive', 'resource'", "'other'")
    actual = definitions(conn)
    versions = [schema, old_schema]
    versions += ["".join(line for line in ddl.splitlines(keepends=True)
                         if "structure_json" not in line) for ddl in versions]
    versions += ["".join(line for line in ddl.splitlines(keepends=True) if "components_json" not in line) for ddl in versions]
    # Early populated libraries predate alignment history. Accept only the
    # exact additive table supplied by our migration, not arbitrary schema SQL.
    import re
    versions += [re.sub(r"CREATE TABLE mark_scheme_alignment \(.*?\) STRICT;", "", ddl, flags=re.S) for ddl in versions]
    for ddl in versions:
        with closing(sqlite3.connect(":memory:")) as reference:
            reference.executescript(ddl)
            if actual == definitions(reference):
                return
            from importers.scheme_alignment import ensure_alignment_schema
            ensure_alignment_schema(reference)
            if actual == definitions(reference):
                return
            ensure_provenance_schema(reference)
            if conn.execute("SELECT 1 FROM sqlite_schema WHERE name='whiskers_job'").fetchone():
                from importers.maintenance import ensure_job_schema
                ensure_job_schema(reference)
            if actual == definitions(reference):
                return
            if "structure_json" not in ddl:
                reference.execute("ALTER TABLE mark_scheme ADD COLUMN structure_json TEXT "
                                  "NOT NULL DEFAULT '{}' CHECK (json_valid(structure_json))")
                if actual == definitions(reference):
                    return
    raise ValueError("This library schema needs a newer SQLite runtime. Its files have been kept.")


def ensure_catalogue(conn):
    if not conn.execute("SELECT 1 FROM sqlite_schema WHERE name='document_occurrence'").fetchone():
        migrate_catalogue_schema(conn)


def prepare_image(image, publication):
    """Worker adapter. Only the filesystem adapter can publish these candidate bytes."""
    with TemporaryDirectory(prefix="peep-library-") as folder:
        path = Path(folder) / "working.sqlite"
        path.write_bytes(image)
        with closing(sqlite3.connect(path)) as conn, conn:
            conn.execute("PRAGMA foreign_keys=ON")
            configure_image_connection(conn)
            ensure_catalogue(conn)
            conn.execute("BEGIN IMMEDIATE")
            if "maintenance_failure" in publication:
                from importers.maintenance import record_failure
                record_failure(conn, **publication["maintenance_failure"])
                files = {}
            elif "maintenance_alignment" in publication:
                from importers.maintenance import realign
                realign(conn, publication["maintenance_alignment"])
                files = {}
            else:
                files = append_import(conn, **publication)
            if conn.execute("PRAGMA foreign_key_check").fetchone() or conn.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                raise ValueError("Library integrity validation failed")
        return path.read_bytes(), files
