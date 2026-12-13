"""List validated question-paper profiles and dispatch an import."""
import argparse
import json
from pathlib import Path
import sys

import pymupdf

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from importers.routing import identify


def import_native(source, database, library, *, router_path="auto", edition=None, scheme=None, append=False):
    """Native filesystem adapter over the same kernel as the browser adapter."""
    from contextlib import closing
    import sqlite3
    from tempfile import TemporaryDirectory
    from importers.kernel import resolve_route, extract_into
    from cambridge_store import SCHEMA
    from local_store import finish_sources
    if database.exists() and not append:
        raise ValueError("Choose a fresh database path.")
    with pymupdf.open(source) as pdf:
        route = resolve_route(source, pdf[0].get_text(), router_path=router_path, edition=edition)
    if database.exists():
        # Serialize incremental writers and let SQLite publish the migration,
        # new capture and alignment together. Never replace a live WAL database
        # with a filesystem snapshot that could discard a concurrent commit.
        with closing(sqlite3.connect(database)) as conn, conn:
            conn.execute("PRAGMA foreign_keys=ON")
            conn.execute("BEGIN IMMEDIATE")
            extract_into(conn, source, library, route, scheme=scheme, router_path=router_path)
            if conn.execute("PRAGMA integrity_check").fetchall() != [("ok",)] or conn.execute("PRAGMA foreign_key_check").fetchone():
                raise ValueError("Extraction failed database validation.")
        finish_sources(database, library, [source] + ([scheme] if scheme is not None else []))
        return
    database.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix="paper-build-", dir=database.parent) as scratch:
        draft = Path(scratch) / database.name
        with closing(sqlite3.connect(draft)) as conn, conn:
            conn.executescript(SCHEMA.read_text(encoding="utf-8"))
            extract_into(conn, source, library, route, scheme=scheme, router_path=router_path)
            if conn.execute("PRAGMA integrity_check").fetchall() != [("ok",)] or conn.execute("PRAGMA foreign_key_check").fetchone():
                raise ValueError("Extraction failed database validation.")
        draft.replace(database)
    finish_sources(database, library, [source] + ([scheme] if scheme is not None else []))


def profile_for(path):
    if not path.is_file():
        raise FileNotFoundError(f"PDF is missing or unreadable: {path}")
    with pymupdf.open(path) as pdf:
        if not pdf.page_count or pdf.needs_pass:
            raise ValueError("The PDF has no readable cover.")
        return identify(path, pdf[0].get_text())


def classify(paths):
    candidates = set()
    for path in paths:
        if path.is_dir():
            candidates.update(pdf for pdf in path.rglob("*") if pdf.is_file() and pdf.suffix.lower() == ".pdf")
        else:
            candidates.add(path)
    results = []
    for path in sorted(candidates):
        try:
            profile = profile_for(path)
        except (OSError, ValueError, pymupdf.FileDataError, pymupdf.FileNotFoundError) as error:
            results.append({"path": str(path), "profile": None, "reason": str(error)})
        else:
            results.append({"path": str(path), "profile": profile.key, "extractor": profile.extractor})
    return sorted(results, key=lambda record: (record["profile"] is None, record["profile"] or "", record["path"]))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    listing = commands.add_parser("classify", help="List matching profiles without importing any PDFs")
    listing.add_argument("paths", nargs="+", type=Path, metavar="PDF_OR_DIRECTORY")
    extract = commands.add_parser("extract", help="Import a question paper using its registered profile")
    extract.add_argument("question_paper", type=Path)
    extract.add_argument("--database", type=Path, required=True)
    extract.add_argument("--library", type=Path, required=True)
    extract.add_argument("--router-path", default="auto", choices=["auto", "cambridge/mcq", "cambridge/written"])
    extract.add_argument("--edition", type=int, nargs=2)
    extract.add_argument("--mark-scheme", type=Path)
    extract.add_argument("--append", action="store_true", help="Reuse an existing bank and align newly available schemes")
    add = commands.add_parser("add", help="Append a paper to an existing Peep library")
    add.add_argument("question_paper", type=Path)
    add.add_argument("--workspace", type=Path, required=True)
    add.add_argument("--mark-scheme", type=Path)
    add.add_argument("--router-path", default="auto", choices=["auto", "cambridge/mcq", "cambridge/written"])
    add.add_argument("--edition", type=int, nargs=2)
    args = parser.parse_args()
    if args.command == "add":
        from importers.library_folder import add_paper
        import sqlite3
        try:
            count = add_paper(args.workspace, args.question_paper, args.mark_scheme,
                              router_path=args.router_path, edition=args.edition)
        except (OSError, ValueError, sqlite3.Error, RuntimeError) as error:
            parser.error(str(error))
        print(f"{count} questions saved to {args.workspace}")
        return
    if args.command == "classify":
        print(json.dumps(classify(args.paths), indent=2))
        return
    if args.database.exists() and not args.append:
        parser.error("Choose a fresh database path.")
    try:
        import_native(args.question_paper, args.database, args.library, router_path=args.router_path,
                      edition=args.edition, scheme=args.mark_scheme, append=args.append)
    except (OSError, ValueError, pymupdf.FileDataError, pymupdf.FileNotFoundError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
