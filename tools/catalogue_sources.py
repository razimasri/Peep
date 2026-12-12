"""Catalogue files or folders locally, expanding safe ZIPs without extraction."""
import argparse
from pathlib import Path
import sqlite3
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from importers.catalogue import ingest_sources
from importers.catalogue_schema import migrate_catalogue_schema


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('sources', nargs='+', type=Path)
    parser.add_argument('--database', required=True, type=Path)
    parser.add_argument('--library', required=True, type=Path)
    args = parser.parse_args()
    paths = sorted({file for source in args.sources for file in (source.rglob('*') if source.is_dir() else [source]) if file.is_file()})
    args.database.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(args.database) as conn:
        conn.execute('PRAGMA foreign_keys=ON')
        if not conn.execute('SELECT 1 FROM sqlite_schema LIMIT 1').fetchone():
            conn.executescript((ROOT / 'schema/question_bank.sql').read_text(encoding='utf-8'))
        migrate_catalogue_schema(conn)
        documents = ingest_sources(conn, args.library, paths)
        print(f'Catalogued {len(documents)} distinct sources; no extraction attempted.')


if __name__ == '__main__':
    main()
