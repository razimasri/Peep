"""Append a single API v1 extraction snapshot to a private SQLite library.

Snapshot row IDs belong to the isolated extraction. Resolve references through
the canonical schema and allocate new library IDs inside the caller's transaction.
"""
from contextlib import closing
import json
import hashlib
from pathlib import Path
import sqlite3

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


def append_import(conn, records, sources, snapshot=None, record_times=None, prior_records=None, maintenance=None, failure=None):
    """Return the repository paths to verify before publishing the SQLite image."""
    ensure_provenance_schema(conn)
    if "structure_json" not in {row[1] for row in conn.execute("PRAGMA table_info(mark_scheme)")}:
        conn.execute("ALTER TABLE mark_scheme ADD COLUMN structure_json TEXT "
                     "NOT NULL DEFAULT '{}' CHECK (json_valid(structure_json))")
    from importers.scheme_alignment import ensure_alignment_schema
    ensure_alignment_schema(conn)
    prior_ids = match_prior_records(conn, prior_records, maintenance=bool(maintenance)) if prior_records else {}
    if maintenance:
        from importers.maintenance import is_initial_capture, validate_replacement
        validate_replacement(conn, maintenance, records, prior_records)
        initial_capture = is_initial_capture(conn, maintenance)
    files = {}
    sources_by_hash = {s["sha256"]: s for s in sources}
    # Keep the old optional argument source-compatible. API envelopes are
    # transient; new publications do not register a parallel JSON snapshot.
    if not records:
        record_sources(conn, sources, files)
        if failure:
            document = conn.execute('SELECT d.id FROM document d JOIN local_file f ON f.id=d.file_id WHERE f.sha256=?', (sources[0]['sha256'],)).fetchone()[0]
            insert(conn, 'extraction_run', dict(document_id=document,
                importer_name=failure['importer_name'], importer_version='unknown',
                profile_key=failure.get('profile_key', 'failed-intake'), profile_version='unknown',
                configuration_json=json.dumps(failure.get('configuration', {})), state='failed',
                diagnostics_json=json.dumps(failure['diagnostics'])))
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
                if table == "local_file":
                    files[row["sha256"]] = conn.execute("SELECT relative_path FROM local_file WHERE id=?", (new_id,)).fetchone()[0]
            elif old_id is None and prior_records and original in prior_records.get(table, []):
                continue
            elif table == "local_file":
                preferred = sources_by_hash.get(row["sha256"], {}).get("relative_path")
                if preferred:
                    row["relative_path"] = preferred
                new_id, files[row["sha256"]] = register_file(conn, row)
            elif maintenance and table in ({'document', 'document_page', 'document_cover_code'} if initial_capture else {"document", "syllabus_edition", "paper", "question", "question_revision", "document_page", "document_cover_code", "paper_entry", "paper_document", "series_document"}):
                from importers.maintenance import reuse_record
                new_id = reuse_record(conn, table, row, maintenance)
            elif table == "document":
                new_id = register_document(conn, row)
            else:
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
            # Database projections retain library IDs. Prefer that exact row
            # when identical historical geometry has several valid matches.
            if old_id is not None and (old_id,) in found:
                found = [(old_id,)]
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


def document_result(image, document_id):
    """Transient API input projected from SQLite, never a repository snapshot.

    Select the document's latest run, its owned content and required foreign-key
    closure. Assets are references for the host to read from the repository.
    No stored content, provenance or legacy snapshot references are modified.
    """
    with closing(sqlite3.connect(':memory:')) as conn:
        conn.deserialize(image)
        conn.row_factory = sqlite3.Row
        run = conn.execute('SELECT id,state FROM extraction_run WHERE document_id=? ORDER BY id DESC LIMIT 1', (document_id,)).fetchone()
        if not run or run['state'] not in {'succeeded', 'needs_review'}:
            return None
        available = {r[0] for r in conn.execute("SELECT name FROM sqlite_schema WHERE type='table'")}
        data = {table: [dict(r) for r in conn.execute(f'SELECT * FROM "{table}"')]
                for table in TABLES if table in available}
        for row in data.get('extraction_run', []):
            row['raw_snapshot_file_id'] = None
        selected = {table: set() for table in data}
        selected['extraction_run'] = {run['id']}
        owned = {
            'question_revision': ('extraction_run_id', 'extraction_run'),
            'question_part': ('revision_id', 'question_revision'),
            'question_choice': ('part_id', 'question_part'),
            'content_block': ('part_id', 'question_part'),
            'content_math': ('block_id', 'content_block'),
            'figure_component': ('figure_block_id', 'content_block'),
            'figure_replay': ('figure_block_id', 'content_block'),
            'part_source': ('part_id', 'question_part'),
            'block_source': ('block_id', 'content_block'),
            'part_resource': ('part_id', 'question_part'),
            'paper_resource': ('paper_id', 'paper'),
            'resource_source': ('resource_id', 'paper_resource'),
            'mark_scheme': ('extraction_run_id', 'extraction_run'),
            'mark_entry': ('scheme_id', 'mark_scheme'),
            'mark_entry_source': ('entry_id', 'mark_entry'),
            'paper_entry': ('paper_id', 'paper'),
            'document_page': ('document_id', 'document'),
            'document_cover_code': ('document_id', 'document'),
        }
        keys = {table: [r['id'] if 'id' in r else i for i, r in enumerate(rows)] for table, rows in data.items()}
        references = {table: [(r[3], r[2]) for r in conn.execute(f'PRAGMA foreign_key_list("{table}")') if r[4] == 'id'] for table in data}
        # Relations without an integer primary key are selected by row position.
        changed = True
        while changed:
            before = sum(map(len, selected.values()))
            documents = selected.get('document', set())
            for table in ('paper_document', 'series_document'):
                for key, row in zip(keys.get(table, []), data.get(table, [])):
                    if row['document_id'] in documents:
                        selected[table].add(key)
            for table, (column, parent) in owned.items():
                for key, row in zip(keys.get(table, []), data.get(table, [])):
                    if row[column] in selected.get(parent, set()):
                        selected[table].add(key)
            for table, rows in data.items():
                for key, row in zip(keys[table], rows):
                    if key not in selected[table]:
                        continue
                    for column, target in references[table]:
                        if row.get(column) is not None and target in selected:
                            selected[target].add(row[column])
                    if table == 'source_region':
                        selected['document'].add(row['document_id'])
            changed = sum(map(len, selected.values())) != before
        records = {table: [{k: v for k, v in row.items() if k not in {'created_at', 'started_at'}}
                           for key, row in zip(keys[table], rows) if key in selected[table]] for table, rows in data.items()}
        times = {table: {str(row['id']): row[column] for row in data[table] if row['id'] in selected[table]}
                 for table, column in (('extraction_run', 'started_at'), ('question_revision', 'created_at'))}
        assets = [{"path": row['relative_path'], "sha256": row['sha256'], "media_type": row['media_type']}
                  for row in records['local_file'] if row['media_type'] != 'application/pdf']
        sha = conn.execute('SELECT f.sha256 FROM document d JOIN local_file f ON f.id=d.file_id WHERE d.id=?', (document_id,)).fetchone()[0]
        return dict(api_version=1, status='needs_review' if any(r['state'] == 'needs_review' for r in records['extraction_run']) else 'succeeded',
                    records=records, record_times=times, assets=assets, source_sha256=sha)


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


def remove_documents(conn, keep_id, remove_ids, hashes=None):
    """Remove selected documents and database rows owned by those documents."""
    keep_id = int(keep_id)
    remove_ids = {int(document_id) for document_id in remove_ids}
    if keep_id in remove_ids:
        raise ValueError("A source cannot both be kept and removed.")
    if hashes is not None:
        for document_id in remove_ids | {keep_id}:
            source = conn.execute(
                "SELECT f.sha256 FROM document d JOIN local_file f ON f.id=d.file_id WHERE d.id=?",
                (document_id,),
            ).fetchone()
            if source is None or source[0] != hashes.get(str(document_id)):
                raise ValueError("A selected source changed. Refresh the catalogue and try again.")
    tables = [row[0] for row in conn.execute("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'")]
    document_ids = set()
    for document_id in remove_ids:
        if conn.execute("SELECT 1 FROM document WHERE id=?", (document_id,)).fetchone():
            document_ids.add(document_id)
    if not document_ids:
        raise ValueError("The selected source is no longer in the library.")
    keep_exists = conn.execute("SELECT 1 FROM document WHERE id=?", (keep_id,)).fetchone()
    if not keep_exists:
        raise ValueError("The source selected to keep is no longer in the library.")

    selected = {'document': {(document_id,) for document_id in document_ids}}
    discovery = ['document']
    changed = True
    while changed:
        changed = False
        for table in tables:
            if table not in selected:
                continue
            selected_keys = selected[table]
            if not selected_keys:
                continue
            pk_rows = list(conn.execute(f'PRAGMA table_info("{table}")'))
            pk_cols = [row[1] for row in sorted(pk_rows, key=lambda row: row[5]) if row[5]]
            for child in tables:
                for fk in conn.execute(f'PRAGMA foreign_key_list("{child}")'):
                    parent_table, to_col, from_col = fk[2], fk[4], fk[3]
                    if parent_table != table or to_col not in pk_cols:
                        continue
                    pk_index = pk_cols.index(to_col)
                    where_values = []
                    for key in selected_keys:
                        if pk_index < len(key):
                            where_values.append(key[pk_index])
                    if not where_values:
                        continue
                    placeholders = ','.join('?' for _ in where_values)
                    rows = conn.execute(f'SELECT * FROM "{child}" WHERE "{from_col}" IN ({placeholders})', where_values).fetchall()
                    if not rows:
                        continue
                    child_pk_rows = list(conn.execute(f'PRAGMA table_info("{child}")'))
                    child_pk_cols = [row[1] for row in sorted(child_pk_rows, key=lambda row: row[5]) if row[5]]
                    if not child_pk_cols:
                        continue
                    child_columns = [row[1] for row in conn.execute(f'PRAGMA table_info("{child}")')]
                    child_keys = set()
                    for row in rows:
                        key = tuple(row[child_columns.index(column)] for column in child_pk_cols)
                        child_keys.add(key)
                    if child_keys - selected.get(child, set()):
                        selected.setdefault(child, set()).update(child_keys)
                        if child not in discovery:
                            discovery.append(child)
                        changed = True

    removed = {}
    removed_file_ids = set()
    for document_id in document_ids:
        row = conn.execute("SELECT f.id, f.sha256, f.relative_path FROM document d JOIN local_file f ON f.id=d.file_id WHERE d.id=?", (document_id,)).fetchone()
        if row:
            removed_file_ids.add(row[0])
            removed[row[1]] = row[2]
    for table in reversed(discovery):
        if table == 'sqlite_sequence' or table not in selected:
            continue
        pk_rows = list(conn.execute(f'PRAGMA table_info("{table}")'))
        pk_cols = [row[1] for row in sorted(pk_rows, key=lambda row: row[5]) if row[5]]
        if not pk_cols:
            continue
        for key in selected[table]:
            placeholders = ' AND '.join(f'"{column}"=?' for column in pk_cols)
            conn.execute(f'DELETE FROM "{table}" WHERE {placeholders}', key)
    for file_id in removed_file_ids:
        conn.execute("DELETE FROM file_content WHERE file_id=?", (file_id,))
        conn.execute("DELETE FROM local_file WHERE id=?", (file_id,))
    return removed


class LibrarySession:
    """One private working copy per worker. Only the folder writer can publish."""

    def __init__(self):
        self.conn = None
        self.digest = None

    def close(self):
        if self.conn is not None:
            self.conn.close()
        self.conn = self.digest = None

    def load(self, image, baseline=None):
        if image is None:
            if not baseline or baseline != self.digest:
                raise ValueError("Library snapshot expired. Refresh the library.")
            return
        digest = hashlib.sha256(image).hexdigest()
        if baseline and baseline != digest:
            raise ValueError("Library snapshot hash mismatch.")
        if self.digest == digest:
            return
        self.close()
        conn = sqlite3.connect(":memory:")
        try:
            conn.deserialize(image)
            conn.execute("PRAGMA foreign_keys=ON")
        except Exception:
            conn.close()
            raise
        self.conn, self.digest = conn, digest

    def plan(self, accessed, requested):
        from importers.maintenance import scan
        return scan(self.conn, accessed, requested, only=requested or None)

    def prepare(self, publication):
        conn = self.conn
        # A failed migration or validation must also invalidate the cached copy.
        self.digest = None
        try:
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
            elif "remove_documents" in publication:
                removal = publication["remove_documents"]
                files = remove_documents(conn, removal["keepId"], removal["removeIds"], removal.get("hashes"))
            else:
                publication = dict(publication)
                blobs = publication.pop("file_blobs", {})
                files = append_import(conn, **publication)
                store_file_content(conn, blobs)
            if conn.execute("PRAGMA foreign_key_check").fetchone() or conn.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                raise ValueError("Library integrity validation failed")
            conn.commit()
            image = conn.serialize()
            self.digest = hashlib.sha256(image).hexdigest()
            return image, files
        except Exception:
            self.close()
            raise


def prepare_image(image, publication):
    """One-shot adapter for callers without a long-lived worker."""
    with closing(LibrarySession()) as session:
        session.load(image)
        return session.prepare(publication)


def store_file_content(conn, blobs):
    """Store verified bytes for registered files inside the same transaction."""
    import base64
    for digest, encoded in blobs.items():
        data = base64.b64decode(encoded, validate=True)
        row = conn.execute("SELECT id,byte_count FROM local_file WHERE sha256=?", (digest,)).fetchone()
        if row is None or len(data) != row[1] or hashlib.sha256(data).hexdigest() != digest:
            raise ValueError("Missing or invalid file content: " + digest)
        conn.execute("INSERT OR IGNORE INTO file_content(file_id,content) VALUES (?,?)", (row[0], data))
        if conn.execute("SELECT content FROM file_content WHERE file_id=?", (row[0],)).fetchone()[0] != data:
            raise ValueError("Conflicting file content: " + digest)
