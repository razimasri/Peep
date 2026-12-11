"""Render the existing debugger from a local question-bank SQLite snapshot."""
import argparse
from contextlib import closing
import hashlib
from html import escape
import json
from pathlib import Path

import pymupdf

from local_store import read_database
from extract_0654_m25 import page_evidence
from render_0654_m25_overlay import (
    OverlayFonts, mcq_numbers, part_labels, render_document, rows_for_document, stored_label_owners,
)
from review_details import question_details
from store_figure_replays import load_replays


def render(database, library, review, source_name=None):
    review.mkdir(parents=True, exist_ok=True)
    outputs = []
    with closing(read_database(database)) as conn:
        documents = conn.execute(
            """SELECT d.id,d.kind,d.original_filename,lf.relative_path,lf.sha256,pd.paper_id
               FROM document d JOIN local_file lf ON lf.id=d.file_id JOIN paper_document pd ON pd.document_id=d.id
               WHERE d.kind IN ('question_paper','mark_scheme') AND pd.paper_id=(
                   SELECT pd2.paper_id FROM paper_document pd2 JOIN document d2 ON d2.id=pd2.document_id
                   WHERE d2.kind='question_paper' AND (? IS NULL OR d2.original_filename=?))
               ORDER BY d.kind DESC""", (source_name, source_name),
        ).fetchall()
        qp_docs = [doc for doc in documents if doc["kind"] == "question_paper"]
        if len(qp_docs) != 1 or len(documents) > 2:
            raise ValueError("Select a paper with one question PDF and at most one associated mark scheme.")
        if source_name is None and conn.execute("SELECT count(*) FROM document WHERE kind='question_paper'").fetchone()[0] > 1:
            raise ValueError("Specify --paper when the database contains more than one question paper.")
        fonts = OverlayFonts()
        for row in documents:
            source = library / row["relative_path"]
            if hashlib.sha256(source.read_bytes()).hexdigest() != row["sha256"]:
                raise ValueError(f"The local PDF differs from the stored source for {row['original_filename']}.")
            with pymupdf.open(source) as doc:
                evidence = {str(page.number + 1): page_evidence(page) for page in doc}
            document = row["id"]
            destination = review / f"{Path(row['original_filename']).stem}-review.pdf"
            stats = render_document(
                source, destination, evidence, rows_for_document(conn, document), part_labels(conn, document),
                mcq_numbers(conn, document, include_written=len(documents) == 1), [], fonts, library=library,
                stored_replays=load_replays(conn, document, library, review),
                label_owners=stored_label_owners(conn, document),
            )
            outputs.append((row["kind"], destination.name, stats))
        paper = qp_docs[0]["paper_id"]
        component = conn.execute(
            "SELECT component_code || variant_code FROM paper_entry WHERE paper_id=?", (paper,),
        ).fetchone()[0]
        importer = conn.execute(
            """SELECT importer_name FROM extraction_run WHERE document_id=? ORDER BY id DESC LIMIT 1""",
            (qp_docs[0]["id"],),
        ).fetchone()[0]
        method = "Heuristic" if "heuristic" in importer else "Reference"
        names = {kind: filename for kind, filename, _ in outputs}
        question_details(conn, paper, component, library, review, qp_pdf=names["question_paper"],
                         ms_pdf=names.get("mark_scheme"), method=method, question_only="mark_scheme" not in names)
    links = {names["question_paper"]: "Question paper overlay", f"paper-{component}.html": "Stored questions",
             "retained-svg/": "Stored figure SVGs"}
    if "mark_scheme" in names:
        links[names["mark_scheme"]] = "Mark scheme overlay"
    for stage in ("initial", "final"):
        filename = f"{stage}-comparison.json"
        if (review / filename).is_file():
            links[filename] = f"{stage.capitalize()} structural comparison"
    listing = "".join(f'<li><a href="{escape(path, quote=True)}">{escape(title)}</a></li>'
                      for path, title in links.items())
    title = escape(f"{Path(qp_docs[0]['original_filename']).stem} {method.lower()} review")
    (review / "index.html").write_text(
        f'<!doctype html><html lang="en"><meta charset="utf-8"><title>{title}</title>'
        f'<h1>{title}</h1><ul>{listing}</ul></html>', encoding="utf-8",
    )
    return {kind: stats for kind, _, stats in outputs}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("--library", type=Path, required=True)
    parser.add_argument("--review", type=Path, required=True)
    parser.add_argument("--paper", help="Original question-paper filename")
    args = parser.parse_args()
    print(json.dumps(render(args.database, args.library, args.review, args.paper), sort_keys=True))


if __name__ == "__main__":
    main()
