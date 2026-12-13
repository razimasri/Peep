"""Explicit, transactional catalogue schema migration; no content reprocessing."""
from pathlib import Path
import re


def migrate_catalogue_schema(conn):
    """Preserve document IDs, references and unknown historical provenance.

    Run outside a transaction. The native adapter calls this before ingesting a
    requested batch; it is never a background migration or catalogue sweep.
    Unknown/custom document columns are refused rather than silently discarded.
    """
    if conn.in_transaction:
        raise ValueError('Catalogue schema migration requires no active transaction.')
    canonical = (Path(__file__).resolve().parents[1] / 'schema/question_bank.sql').read_text(encoding='utf-8')
    document_sql = re.search(r'CREATE TABLE document \(.*?\) STRICT;', canonical, re.S)[0]
    tables = [re.search(rf'CREATE TABLE {name} \(.*?\) STRICT;', canonical, re.S)[0]
              for name in ('document_occurrence', 'document_identity')]
    index = re.search(r'CREATE UNIQUE INDEX document_occurrence_location .*?;', canonical, re.S)[0]
    foreign_keys = conn.execute('PRAGMA foreign_keys').fetchone()[0]
    conn.execute('PRAGMA foreign_keys=OFF')
    try:
        conn.execute('BEGIN IMMEDIATE')
        existing = conn.execute("SELECT sql FROM sqlite_schema WHERE type='table' AND name='document'").fetchone()
        if not existing:
            raise ValueError('The bank has no document table.')
        if conn.execute('PRAGMA foreign_key_check').fetchone():
            raise ValueError('Repair existing foreign-key errors before migrating the catalogue.')
        if "'archive'" not in existing[0]:
            columns = [row[1] for row in conn.execute('PRAGMA table_info(document)')]
            if columns != ['id', 'file_id', 'kind', 'original_filename', 'metadata_json']:
                raise ValueError('The document schema has custom columns; migrate it explicitly.')
            extensions = conn.execute("SELECT sql FROM sqlite_schema WHERE tbl_name='document' "
                                      "AND type IN ('index','trigger') AND sql IS NOT NULL").fetchall()
            conn.execute(document_sql.replace('CREATE TABLE document (', 'CREATE TABLE document_catalogue_migration (', 1))
            conn.execute('INSERT INTO document_catalogue_migration SELECT id,file_id,kind,original_filename,metadata_json FROM document')
            conn.execute('DROP TABLE document')
            conn.execute('ALTER TABLE document_catalogue_migration RENAME TO document')
            for (sql,) in extensions:
                conn.execute(sql)
        for sql in tables:
            conn.execute(sql.replace('CREATE TABLE ', 'CREATE TABLE IF NOT EXISTS ', 1))
        conn.execute(index.replace('CREATE UNIQUE INDEX ', 'CREATE UNIQUE INDEX IF NOT EXISTS ', 1))
        if conn.execute('PRAGMA foreign_key_check').fetchone():
            raise ValueError('Catalogue migration failed foreign-key validation.')
        conn.commit()
    except BaseException:
        conn.rollback()
        raise
    finally:
        conn.execute(f'PRAGMA foreign_keys={int(foreign_keys)}')
