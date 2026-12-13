"""Write schema records and deduplicated assets to a local library."""
import hashlib
import sqlite3
import os
import sys
from contextlib import closing
from pathlib import Path
from tempfile import NamedTemporaryFile


class AssetCollisionError(RuntimeError):
    pass


def source_path(metadata):
    codes = sorted(set(metadata["syllabus"]))
    code = "+".join(codes)
    session, year, role = metadata["session"], metadata["year"], metadata["type"]
    component = metadata.get("paper") or ""
    variant = metadata.get("timezone") or ""
    name = f"{codes[0]}_{session}{year}_{role}"
    if component:
        name += f"_{component}{variant}"
    parts = ["Cambridge", "IGCSE", code, str(2000 + int(year)), name + ".pdf"]
    if any(not part or part in {".", ".."} or any(c in part for c in '/\\:') for part in parts):
        raise ValueError("Invalid source repository identity.")
    return "/".join(parts)


def finish_sources(database, library, sources, *, intake=None):
    """Verify publication. Only the folder importer owns its staged intake copies."""
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as conn:
        for source in sources:
            source = Path(source).resolve()
            if source.is_relative_to(library.resolve()) or not source.exists():
                continue
            original = source.read_bytes()
            digest = hashlib.sha256(original).hexdigest()
            row = conn.execute("SELECT relative_path FROM local_file WHERE sha256=?", (digest,)).fetchone()
            if row is None:
                raise RuntimeError(f"Import committed, but intake cleanup could not verify {source}.")
            stored = (library / row[0]).resolve()
            if not stored.is_relative_to(library.resolve()) or stored.read_bytes() != original:
                raise RuntimeError(f"Import committed, but repository verification failed for {source}.")
            if source.read_bytes() != original:
                raise RuntimeError(f"Import committed, but the intake file changed: {source}.")
            if intake is not None and source.is_relative_to(intake.resolve()):
                source.unlink()


def read_database(path):
    conn = sqlite3.connect(path.resolve().as_uri() + "?mode=ro&immutable=1", uri=True)
    conn.row_factory = sqlite3.Row
    return conn


class LocalStore:
    def __init__(self, conn, library):
        self.conn = conn
        self.library = library

    def insert(self, table, **values):
        columns = ",".join(values)
        bindings = ",".join("?" for _ in values)
        return self.conn.execute(
            f"INSERT INTO {table} ({columns}) VALUES ({bindings})", tuple(values.values()),
        ).lastrowid

    def source_file(self, metadata, data):
        relative = source_path(metadata)
        digest = hashlib.sha256(data).hexdigest()
        if self.conn.execute("SELECT 1 FROM local_file WHERE sha256=?", (digest,)).fetchone():
            return self.file_bytes(relative, data, "application/pdf")
        base = Path(relative)
        number = 1
        while True:
            candidate = relative if number == 1 else base.with_name(f"{base.stem}-{number}.pdf").as_posix()
            occupied = self.conn.execute("SELECT sha256 FROM local_file WHERE relative_path=?", (candidate,)).fetchone()
            if not occupied:
                try:
                    return self.file_bytes(candidate, data, "application/pdf")
                except AssetCollisionError:
                    pass
            number += 1

    def file_bytes(self, relative, data, media_type):
        digest = hashlib.sha256(data).hexdigest()
        row = self.conn.execute("SELECT id FROM local_file WHERE sha256 = ?", (digest,)).fetchone()
        if row:
            relative = self.conn.execute("SELECT relative_path FROM local_file WHERE id=?", row).fetchone()[0]
        path = (self.library / relative).resolve()
        if not path.is_relative_to(self.library.resolve()):
            raise ValueError("Asset path escapes the repository.")
        path.parent.mkdir(parents=True, exist_ok=True)
        if not path.exists():
            temporary_path = None
            try:
                with NamedTemporaryFile(dir=path.parent, delete=False) as temporary:
                    temporary_path = Path(temporary.name)
                    temporary.write(data)
                    temporary.flush()
                    os.fsync(temporary.fileno())
                try:
                    if sys.platform == "emscripten":
                        # Private worker MEMFS has no hard links. Publish only to
                        # this job's temporary workspace, never a live user bank.
                        with path.open("xb") as output:
                            output.write(data)
                    elif os.name == "nt":
                        os.rename(temporary_path, path)
                    else:
                        os.link(temporary_path, path)
                except FileExistsError:
                    pass
            finally:
                if temporary_path is not None:
                    temporary_path.unlink(missing_ok=True)
        if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            raise AssetCollisionError(f"Local asset collision at {relative}.")
        if row:
            return row[0]
        return self.insert("local_file", sha256=digest, relative_path=relative,
                           media_type=media_type, byte_count=len(data))
