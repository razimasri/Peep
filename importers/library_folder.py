"""Native filesystem adapter for adding a paper to an openable library folder."""
import base64
from contextlib import closing
import hashlib
import sqlite3

from importers.browser_api import extract_document, inspect_document
from importers.library import append_import, ensure_catalogue, store_file_content
from local_store import LocalStore


def find_database(folder):
    canonical = folder / "database" / "bank.sqlite"
    if canonical.is_file():
        return canonical
    candidates = []
    for entry in folder.iterdir():
        if entry.name.lower() in {"import", "repository"}:
            continue
        paths = entry.rglob("*") if entry.is_dir() else [entry]
        candidates.extend(path for path in paths if path.is_file() and path.suffix.lower() in {".sqlite", ".sqlite3", ".db"})
    preferred = [p for p in candidates if p.name.lower() == "bank.sqlite"]
    if len(preferred) == 1:
        return preferred[0]
    if len(candidates) == 1:
        return candidates[0]
    if candidates:
        raise ValueError("Multiple databases found. Choose a folder with one library.")
    return canonical


def add_paper(folder, source, scheme=None, *, router_path="auto", edition=None):
    database = find_database(folder)
    if not database.is_file():
        raise ValueError("Open an existing library folder. Create a library first.")
    paths = [source] + ([scheme] if scheme else [])
    originals = [p.read_bytes() for p in paths]
    result = extract_document(originals[0], source.name, scheme_data=originals[1] if scheme else None,
                              scheme_filename=scheme.name if scheme else None, router_path=router_path, edition=edition)
    failed = result["status"] == "failed" or not result.get("questions")
    files = {hashlib.sha256(data).hexdigest(): data for data in originals}
    sources = []
    for path, data in zip(paths, originals):
        identification = inspect_document(data, path.name, router_path=router_path)
        sources.append({"sha256": identification["sha256"], "name": path.name, "media_type": identification["media_type"],
                        "kind": identification['kind'], "byte_count": len(data),
                        "relative_path": identification.get('repository_path') or f"unclassified/{identification['sha256']}/{path.name}",
                        "identification": identification, "intake": {"origins": [{
                            "original_filename": path.name, "source_path": path.as_posix(), "identification": identification,
                        }]}})
    for asset in result.get("assets", []) if not failed else []:
        data = base64.b64decode(asset["base64"], validate=True)
        files[hashlib.sha256(data).hexdigest()] = data
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=rw", uri=True)) as conn, conn:
        conn.execute("PRAGMA trusted_schema=OFF")
        conn.execute("PRAGMA foreign_keys=ON")
        ensure_catalogue(conn)
        conn.execute("BEGIN IMMEDIATE")
        failure = dict(importer_name='cambridge-heuristic-mcq' if 'mcq' in (sources[0]['identification'].get('route') or '') else 'cambridge-heuristic-written',
                       diagnostics=result['errors'] or [{'reason': 'No questions were extracted.'}],
                       configuration={'router_path': router_path, **({'edition': list(edition)} if edition else {})}) if failed else None
        stored_paths = append_import(conn, None if failed else result['records'], sources,
                                     record_times=result.get('record_times'), failure=failure)
        originals_by_hash = {item['sha256'] for item in sources}
        store = LocalStore(conn, folder / 'repository')
        for item in sources:
            store.file_bytes(stored_paths[item['sha256']], files[item['sha256']], item['media_type'], external=True)
        store_file_content(conn, {key: base64.b64encode(data).decode('ascii')
                                  for key, data in files.items() if key not in originals_by_hash})
        if conn.execute("PRAGMA foreign_key_check").fetchone() or conn.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
            raise ValueError("Library integrity validation failed")
    if failed:
        raise ValueError("; ".join(e["message"] for e in result["errors"]) or "No questions were extracted.")
    return len(result["questions"])
