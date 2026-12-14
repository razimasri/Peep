"""Write schema records and deduplicated assets to a local library."""
import errno
import hashlib
import sqlite3
from contextlib import closing
from pathlib import Path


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
    intake_root = intake.resolve() if intake is not None else None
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
            if intake_root is not None and source.is_relative_to(intake_root):
                source.unlink()
                parent = source.parent
                while parent != intake_root:
                    try:
                        parent.rmdir()
                    except OSError as error:
                        if error.errno in (errno.ENOTEMPTY, errno.EEXIST):
                            break
                        if error.errno != errno.ENOENT:
                            raise
                    parent = parent.parent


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
            return self.file_bytes(relative, data, "application/pdf", external=True)
        base = Path(relative)
        number = 1
        while True:
            candidate = relative if number == 1 else base.with_name(f"{base.stem}-{number}.pdf").as_posix()
            occupied = self.conn.execute("SELECT sha256 FROM local_file WHERE relative_path=?", (candidate,)).fetchone()
            if not occupied:
                try:
                    return self.file_bytes(candidate, data, "application/pdf", external=True)
                except AssetCollisionError:
                    pass
            number += 1

    def file_bytes(self, relative, data, media_type, *, external=False):
        digest = hashlib.sha256(data).hexdigest()
        row = self.conn.execute("SELECT id FROM local_file WHERE sha256 = ?", (digest,)).fetchone()
        if row is None:
            occupied = self.conn.execute("SELECT sha256 FROM local_file WHERE relative_path=?", (relative,)).fetchone()
            if occupied:
                raise AssetCollisionError(f"File path collision at {relative}.")
            if external:
                path = (self.library / relative).resolve()
                if not path.is_relative_to(self.library.resolve()):
                    raise ValueError("Source path escapes the repository.")
                if path.exists() and hashlib.sha256(path.read_bytes()).hexdigest() != digest:
                    raise AssetCollisionError(f"Source collision at {relative}.")
            file_id = self.insert("local_file", sha256=digest, relative_path=relative,
                                  media_type=media_type, byte_count=len(data))
        else:
            file_id = row[0]
        if external:
            actual = self.conn.execute("SELECT relative_path FROM local_file WHERE id=?", (file_id,)).fetchone()[0]
            path = (self.library / actual).resolve()
            if not path.is_relative_to(self.library.resolve()):
                raise ValueError("Source path escapes the repository.")
            path.parent.mkdir(parents=True, exist_ok=True)
            try:
                with path.open('xb') as output:
                    output.write(data)
            except FileExistsError:
                pass
            if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
                raise AssetCollisionError(f"Source collision at {actual}.")
            return file_id
        self.conn.execute("INSERT OR IGNORE INTO file_content(file_id,content) VALUES (?,?)", (file_id, data))
        if self.conn.execute("SELECT content FROM file_content WHERE file_id=?", (file_id,)).fetchone()[0] != data:
            raise AssetCollisionError("Stored content does not match its checksum.")
        return file_id
