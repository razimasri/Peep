"""Native filesystem adapter for adding a paper to an openable library folder."""
import base64
from contextlib import closing
import hashlib
import json
import sqlite3

from importers.browser_api import extract_document, inspect_document
from importers.library import append_import, ensure_catalogue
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
    if result["status"] == "failed" or not result.get("questions"):
        raise ValueError("; ".join(e["message"] for e in result["errors"]) or "No questions were extracted.")
    snapshot = json.dumps(result, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    digest = hashlib.sha256(snapshot).hexdigest()
    files = {hashlib.sha256(data).hexdigest(): data for data in originals}
    sources = []
    for path, data in zip(paths, originals):
        identification = inspect_document(data, path.name, router_path=router_path)
        sources.append({"sha256": identification["sha256"], "name": path.name, "media_type": identification["media_type"],
                        "identification": identification, "intake": {"origins": [{
                            "original_filename": path.name, "source_path": path.as_posix(), "identification": identification,
                        }]}})
    for asset in result["assets"]:
        data = base64.b64decode(asset["base64"], validate=True)
        files[hashlib.sha256(data).hexdigest()] = data
    files[digest] = snapshot
    raw = dict(sha256=digest, relative_path=f"extractions/{digest}.json",
               byte_count=len(snapshot), media_type="application/json")
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=rw", uri=True)) as conn, conn:
        conn.execute("PRAGMA trusted_schema=OFF")
        conn.execute("PRAGMA foreign_keys=ON")
        ensure_catalogue(conn)
        conn.execute("BEGIN IMMEDIATE")
        repository = LocalStore(conn, folder / "repository")
        for key, path in append_import(conn, result["records"], sources, raw, result["record_times"]).items():
            repository.file_bytes(path, files[key], raw["media_type"] if key == digest else "application/octet-stream")
        if conn.execute("PRAGMA foreign_key_check").fetchone() or conn.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
            raise ValueError("Library integrity validation failed")
    return len(result["questions"])
