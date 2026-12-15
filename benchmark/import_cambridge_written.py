"""Import the question paper of a Cambridge theory or written practical component."""
import argparse
from collections import Counter
from contextlib import closing
from pathlib import Path
import re
import sqlite3
import sys
from tempfile import TemporaryDirectory

import pdfplumber
import pymupdf

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from cambridge_store import CambridgeStore, SCHEMA
from importers.cambridge.evidence import page_evidence, extraction_document
from importers.pdf_structure import content_lines, visible_drawings
from importers.cambridge.cambridge import meta_data_check, set_exam_data
from importers.cambridge.layout_common import centre, union
from importers.cambridge.written_layout import WrittenLayout, examiner_margin, page_artwork, reference_page, response_kind
from pdf_vectors import vector_page
from store_paper12_math import glyphs_for
from written_notation import page_notation


class WrittenImporter(CambridgeStore):
    importer_name = "cambridge-heuristic-written"
    profile_key = "cambridge-numbered-written"
    version = "8"

    def paper(self, metadata, cover, edition):
        exam = set_exam_data(metadata)
        if len(exam.syllabus) != 1:
            raise ValueError("This layout requires a single-syllabus cover.")
        headings = (r"Theory\s*\((Core|Extended)\)|Alternative to Practical|Practical|"
                    r"(?:Non-calculator|Calculator|Investigation(?:\s+and\s+Modelling)?)\s*\((Core|Extended)\)|"
                    r"\((Core|Extended)\)")
        if exam.syllabus == ["0478"]:
            headings += r"|Computer Systems|Algorithms,\s*Programming and Logic"
        format_match = re.search(rf"\bPaper \d+\s+({headings})",
                                 cover, re.I)
        maximum = re.search(r"\btotal mark for this paper is\s+(\d+)", cover, re.I)
        if format_match is None:
            raise ValueError("The cover must identify a supported written component.")
        first, last = edition
        year = 2000 + int(exam.year)
        if not first <= year <= last:
            raise ValueError("Exam year must fall within the supplied syllabus edition.")
        existing = self.conn.execute("SELECT id FROM syllabus WHERE awarding_body=? AND code=?",
                                     (exam.exam_board, exam.syllabus[0])).fetchone()
        syllabus = existing[0] if existing else self.insert(
            "syllabus", awarding_body=exam.exam_board, code=exam.syllabus[0],
            qualification=exam.qualification[0], title=exam.subject[0])
        existing = self.conn.execute("""SELECT id FROM syllabus_edition WHERE syllabus_id=?
            AND first_exam_year=? AND last_exam_year=? AND publication_version IN ('1','unverified')
            ORDER BY publication_version='1' DESC LIMIT 1""", (syllabus, first, last)).fetchone()
        edition_id = existing[0] if existing else self.insert(
            "syllabus_edition", syllabus_id=syllabus, first_exam_year=first,
            last_exam_year=last, publication_version="1")
        existing = self.conn.execute("SELECT id FROM assessment_format WHERE format_key=? AND format_revision=?",
                                     ("cambridge-written", "1")).fetchone()
        form = existing[0] if existing else self.insert(
            "assessment_format", format_key="cambridge-written", format_revision="1", description=format_match[1])
        printed_maximum = int(maximum[1]) if maximum else None
        paper = self.insert("paper", exam_year=year, series_code=exam.session, maximum_marks=printed_maximum)
        self.insert("paper_entry", paper_id=paper, edition_id=edition_id, exam_year=year,
                    series_code=exam.session, component_code=exam.paper, variant_code=exam.timezone or "",
                    assessment_format_id=form, tier=next((g.lower() for g in format_match.groups()[1:] if g), "shared"))
        return paper, printed_maximum

    def layout(self, pdf, plumber, evidence, paper, document):
        model = WrittenLayout()
        for page, source in zip(pdf, evidence, strict=True):
            source = {**source, "lines": content_lines(source["lines"])}
            if page.number == 0:
                continue
            if reference := reference_page(source):
                kind, title = reference
                resource = self.insert("paper_resource", paper_id=paper, kind=kind, title=title,
                                       plain_text="\n".join(line["text"] for line in source["lines"].values()))
                region = self.region(document, page.number, (0, 0, source["width"], source["height"]))
                self.insert("resource_source", resource_id=resource, position=0, region_id=region)
                continue
            glyphs = glyphs_for(page, source["lines"])
            paths = visible_drawings(page)
            margin = examiner_margin(source, paths)
            boundaries, lines = model.page(page.number, source, glyphs, margin)
            if any(owner is not None for _, owner in boundaries):
                if margin is not None:
                    paths = [path for path in paths if path["rect"].x1 < margin]
                excluded = page_notation(page, lines, glyphs, boundaries, paths)
                page_artwork(page, plumber.pages[page.number], boundaries, lines, paths, excluded, margin)
        self.issues.extend(model.issues)
        return model.parts

    def write_questions(self, pdf, evidence, paper, document, run, parts):
        revisions = {}
        part_ids = {}
        siblings = Counter()
        native_pages = {}
        roots = {part.question: part for part in parts.values() if not part.path}
        for part in parts.values():
            question, path = part.question, part.path
            parent_key = question, path.rpartition("/")[0]
            parent = part_ids.get(parent_key) if path else None
            if not path:
                question_id = self.insert("question", origin="paper", paper_id=paper,
                                          source_key=question, printed_label=question)
                revisions[question] = self.insert("question_revision", question_id=question_id,
                                                  revision_number=1, extraction_run_id=run)
            children = [other for (label, key), other in parts.items() if label == question
                        and key != path and (not path or key.startswith(path + "/"))]
            part_id = self.insert("question_part", revision_id=revisions[question], parent_id=parent,
                                  part_path=path, printed_label=path.rsplit("/", 1)[-1] or question,
                                  position=siblings[question, parent], response_kind=response_kind(part, children),
                                  maximum_marks=part.marks)
            siblings[question, parent] += 1
            part_ids[question, path] = part_id
            for i, label in enumerate(part.choices):
                self.choices[(question, path), label] = self.insert(
                    "question_choice", part_id=part_id, label=label, position=i,
                )
            by_page = {}
            for owned in [part, *children] if not path else [part]:
                for number, box in owned.printed_at:
                    by_page.setdefault(number, []).append(box)
                for number, blocks in owned.blocks.items():
                    by_page.setdefault(number, []).extend(block.box for block in blocks)
            for position, (number, boxes) in enumerate(sorted(by_page.items())):
                if boxes:
                    self.insert("part_source", part_id=part_id, position=position,
                                region_id=self.region(document, number, union(boxes)))
            position = Counter()
            for number, blocks in sorted(part.blocks.items()):
                native = None
                if any(block.kind in {"table", "graph", "figure", "matching"} for block in blocks):
                    if number not in native_pages:
                        native_pages[number] = vector_page(pdf[number], include_rasters=True)
                    native = native_pages[number]
                blocks.sort(key=lambda block: (round(centre(block.box)[1] / 3), block.box[0]))
                overrides = {key: (value, part.formulas.get(key, [])) for key, value in part.text_overrides.items()}
                self.store_blocks(part_id, document, number, native, content_lines(evidence[number]["lines"]),
                                  blocks, overrides, question=(question, path), positions=position)
        return roots


def extract_written(conn, source, library, edition, *, profile_key=None, scheme_path=None):
    """Extract into the caller's transaction; shared by native and browser adapters."""
    with extraction_document(source) as (pdf, plumber, rotations):
        cover = pdf[0].get_text()
        matches, metadata = meta_data_check(source, cover)
        if not matches or metadata["type"] != "qp":
            raise ValueError("The question-paper filename and cover do not match.")
        store = WrittenImporter(conn, library, profile_key=profile_key)
        paper, maximum = store.paper(metadata, cover, edition)
        evidence = [{**page_evidence(page, plumber.pages[page.number]), 'rotation': rotations[page.number]} for page in pdf]
        document, run = store.register(source, "question_paper", paper, metadata, evidence)
        parts = store.layout(pdf, plumber, evidence, paper, document)
        roots = store.write_questions(pdf, evidence, paper, document, run, parts)
        if not roots:
            raise ValueError("No written questions found.")
        leaf_marks = sum(part.marks or 0 for (question, path), part in parts.items()
                         if not any(q == question and other != path and (not path or other.startswith(path + "/"))
                                    for q, other in parts))
        if maximum is not None and leaf_marks != maximum:
            store.issues.append({"reason": "part marks differ from cover total",
                                 "printed": maximum, "extracted": leaf_marks})
        store.finish(run)
        if scheme_path is not None:
            from importers.cambridge.mark_scheme import store_scheme
            with pymupdf.open(scheme_path) as ms:
                ms_ok, ms_meta = meta_data_check(scheme_path, ms[0].get_text())
                if not ms_ok or {**metadata, "type": "ms"} != ms_meta:
                    raise ValueError("Question and mark-scheme cover and filename identities do not match.")
                ms_evidence = [page_evidence(page) for page in ms]
                document, run = store.register(scheme_path, "mark_scheme", paper, ms_meta, ms_evidence,
                                               pipeline="written_mark_scheme")
                store_scheme(store, document, run, ms_evidence, paper=paper)
                store.finish(run)
        if conn.execute("PRAGMA integrity_check").fetchall() != [("ok",)] or conn.execute(
            "PRAGMA foreign_key_check",
        ).fetchone():
            raise ValueError("The written extraction failed SQLite integrity checks.")
        print(f"{source.stem}: {len(roots)} questions, {len(parts)} parts, {leaf_marks}/{maximum} marks")
        return len(roots), len(parts)


def import_written(source, database, library, edition, *, profile_key=None):
    from local_store import finish_sources
    database.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix="written-build-", dir=database.parent) as scratch:
        draft = Path(scratch) / database.name
        with closing(sqlite3.connect(draft)) as conn, conn:
            conn.executescript(SCHEMA.read_text(encoding="utf-8"))
            extract_written(conn, source, library, edition, profile_key=profile_key)
        draft.replace(database)
    finish_sources(database, library, [source])

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("question_paper", type=Path)
    parser.add_argument("--database", type=Path, required=True)
    parser.add_argument("--library", type=Path, required=True)
    parser.add_argument("--edition", type=int, nargs=2, required=True, metavar=("FIRST", "LAST"))
    args = parser.parse_args()
    if args.database.exists():
        parser.error("Choose a fresh database path.")
    import_written(args.question_paper, args.database, args.library, args.edition)


if __name__ == "__main__":
    main()
