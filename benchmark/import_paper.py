"""List validated question-paper profiles and dispatch an import."""
import argparse
import json
from pathlib import Path
import sys

import pymupdf

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from importers.routing import identify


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
    args = parser.parse_args()
    if args.command == "classify":
        print(json.dumps(classify(args.paths), indent=2))
        return
    if args.database.exists():
        parser.error("Choose a fresh database path.")
    try:
        profile = profile_for(args.question_paper)
    except (OSError, ValueError, pymupdf.FileDataError, pymupdf.FileNotFoundError) as error:
        parser.error(str(error))
    print(f"Profile: {profile.key}")
    if profile.extractor == "mcq":
        from import_cambridge_mcq import import_mcq
        importer = import_mcq
    elif profile.extractor == "written":
        from import_cambridge_written import import_written
        importer = import_written
    else:
        parser.error(f"No importer is available for profile {profile.key}.")
    importer(args.question_paper, args.database, args.library, profile.edition, profile_key=profile.key)


if __name__ == "__main__":
    main()
