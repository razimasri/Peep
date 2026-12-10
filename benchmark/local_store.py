"""Write schema records and deduplicated assets to a local library."""
import hashlib
import sqlite3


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

    def file_bytes(self, relative, data, media_type):
        digest = hashlib.sha256(data).hexdigest()
        row = self.conn.execute("SELECT id FROM local_file WHERE sha256 = ?", (digest,)).fetchone()
        if row:
            return row[0]
        path = self.library / relative
        if not path.exists():
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
        elif hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            raise RuntimeError(f"Local asset collision at {relative}.")
        return self.insert("local_file", sha256=digest, relative_path=relative,
                           media_type=media_type, byte_count=len(data))
