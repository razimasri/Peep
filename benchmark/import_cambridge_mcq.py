"""Import a Cambridge MCQ question paper and optional answer key into SQLite."""
from collections import Counter
from contextlib import closing, nullcontext
import argparse
import json
from pathlib import Path
import re
import sqlite3
import sys
from tempfile import TemporaryDirectory

import pdfplumber
import pymupdf

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from importers.cambridge.cambridge import get_elements, meta_data_check, question_markers, set_exam_data
from importers.cambridge.mcq_layout import boilerplate, question_layout, question_lines, scheme_rows, union
from cambridge_mcq_math import expressions
from cambridge_store import CambridgeStore, SCHEMA
from importers.cambridge.evidence import page_evidence
from importers.pdf_structure import content_lines
from pdf_vectors import vector_page
from store_paper12_math import glyphs_for

VERSION = "10"


class Importer(CambridgeStore):
    importer_name = "cambridge-heuristic-mcq"
    profile_key = "cambridge-bold-numbered-mcq"
    version = VERSION

    def lookup_or_insert(self, table, key, **details):
        predicate = " AND ".join(f"{column} = ?" for column in key)
        existing = self.conn.execute(
            f"SELECT id FROM {table} WHERE {predicate}", tuple(key.values()),
        ).fetchone()
        return existing[0] if existing else self.insert(table, **key, **details)

    def paper(self, metadata, cover, edition):
        exam = set_exam_data(metadata)
        if len(exam.syllabus) != 1 or "MULTIPLE CHOICE" not in cover.upper():
            raise ValueError("This importer requires a single-syllabus Cambridge multiple-choice cover.")
        syllabus = self.lookup_or_insert(
            "syllabus", {"awarding_body": exam.exam_board, "code": exam.syllabus[0]},
            qualification=exam.qualification[0], title=exam.subject[0],
        )
        first, last = edition
        year = 2000 + int(exam.year)
        if not first <= year <= last:
            raise ValueError("Exam year must fall within the supplied syllabus edition.")
        edition_id = self.lookup_or_insert("syllabus_edition", {
            "syllabus_id": syllabus, "first_exam_year": first, "last_exam_year": last,
            "publication_version": "1",
        })
        tier_match = re.search(r"Multiple Choice\s*\(?(Core|Extended)\b", cover, re.I)
        tier = tier_match[1].lower() if tier_match else None
        format_id = self.lookup_or_insert(
            "assessment_format", {"format_key": "cambridge-mcq", "format_revision": "1"},
            description="Cambridge multiple choice",
        )
        maximum = re.search(r"(?:Maximum Mark:\s*|total mark for this paper is\s+)(\d+)", cover, re.I)
        paper = self.insert("paper", exam_year=year, series_code=exam.session,
                            maximum_marks=int(maximum[1]) if maximum else None)
        self.insert("paper_entry", paper_id=paper, edition_id=edition_id, exam_year=year, series_code=exam.session,
                    component_code=exam.paper, variant_code=exam.timezone or "",
                    assessment_format_id=format_id, tier=tier)
        return paper, int(maximum[1]) if maximum else None

    def question(self, paper, document, run, page, native, marker, lines, layout, markers, math):
        label = marker["text"].strip()
        question = self.insert("question", origin="paper", paper_id=paper, source_key=label, printed_label=label)
        revision = self.insert("question_revision", question_id=question, revision_number=1, extraction_run_id=run)
        part = self.insert("question_part", revision_id=revision, part_path="", printed_label=label,
                           position=0, response_kind="single_choice")
        self.parts[label] = part
        for key in sorted(markers):
            self.choices[label, key] = self.insert("question_choice", part_id=part, label=key,
                                                   position=ord(key) - ord("A"))
        if set(markers) != set("ABCD"):
            self.issues.append({"question": label, "reason": "incomplete choice markers", "found": sorted(markers)})
        box = union([marker["bbox"], *(block.box for block in layout)])
        self.insert("part_source", part_id=part, position=0, region_id=self.region(document, page, box))
        self.store_blocks(part, document, page, native, lines, layout, math, question=label, markers=markers)

    def scheme(self, document, run, evidence, maximum):
        cover_lines = list(content_lines(evidence[0]["lines"]).values())
        notice = next((line["bbox"][1] for line in cover_lines if line["text"].startswith("This mark scheme")), None)
        guidance = "\n".join(line["text"] for line in cover_lines
                             if notice is not None and notice <= line["bbox"][1] < evidence[0]["height"] * .85
                             and not boilerplate(line["text"]))
        scheme = self.insert("mark_scheme", extraction_run_id=run, general_guidance=guidance or None)
        labels = Counter()
        scored = 0
        for page, data in enumerate(evidence):
            lines = data["lines"]
            for label, key, marks, ids in scheme_rows(data):
                box = union(lines[n]["bbox"] for n in ids)
                entry = self.insert("mark_entry", scheme_id=scheme, position=sum(labels.values()), printed_label=label,
                                    maximum_marks=marks, answer_text=key, rules_json=json.dumps({
                                        "correct_choice": key, "source_text": "\n".join(lines[n]["text"] for n in ids),
                                        "line_ids": [ids[1]],
                                    }))
                labels[label] += 1
                scored += marks
                self.insert("mark_entry_source", entry_id=entry, position=0, region_id=self.region(document, page, box))
                if label in self.parts and (label, key) in self.choices and labels[label] == 1:
                    self.insert("part_mark_entry", part_id=self.parts[label], entry_id=entry, review_state="proposed")
                    self.conn.execute("UPDATE question_part SET maximum_marks=? WHERE id=?", (marks, self.parts[label]))
                else:
                    self.issues.append({"page": page + 1, "question": label, "reason": "unresolved or duplicate key"})
        for label in sorted(set(self.parts) - labels.keys(), key=int):
            self.issues.append({"question": label, "reason": "missing answer key"})
        if maximum is not None and scored != maximum:
            self.issues.append({"reason": "mark total differs from cover", "printed": maximum, "extracted": scored})


def extract_mcq(conn, question_path, library, edition, *, scheme_path=None, profile_key=None):
    """Extract into the caller's database transaction."""
    with (
        pymupdf.open(question_path) as qp,
        (pymupdf.open(scheme_path) if scheme_path is not None else nullcontext()) as ms,
        pdfplumber.open(question_path) as plumber,
    ):
        cover = qp[0].get_text()
        qp_ok, qp_meta = meta_data_check(question_path, cover)
        if not qp_ok or qp_meta["type"] != "qp":
            raise ValueError("The question-paper filename and cover do not match.")
        if ms is not None:
            scheme_cover = ms[0].get_text()
            ms_ok, ms_meta = meta_data_check(scheme_path, scheme_cover)
            if not ms_ok or {**qp_meta, "type": "ms"} != ms_meta:
                raise ValueError("Question and mark-scheme cover and filename identities do not match.")
            cover += "\n" + scheme_cover
        if any(page.rotation for doc in (qp, ms) if doc is not None for page in doc):
            raise ValueError("Rotated pages are outside the current Cambridge MCQ profile.")
        store = Importer(conn, library, profile_key=profile_key)
        paper, maximum = store.paper(qp_meta, cover, edition)
        qp_evidence = [page_evidence(page) for page in qp]
        document, run = store.register(question_path, "question_paper", paper, qp_meta, qp_evidence)
        for page in qp:
            if page.number == 0:
                continue
            boxes, drawings, images, tables, spans = get_elements(page, plumber.pages[page.number], qp_evidence[page.number])
            printed = question_markers(spans)
            if not printed:
                continue
            native = vector_page(page, include_rasters=True) if any(drawings) or any(images) else None
            glyphs = glyphs_for(page)
            for box, marker, paths, rasters, grids in zip(boxes, printed, drawings, images, tables, strict=True):
                number_box = marker["bbox"]
                bounds = (box[0], number_box[1] - 2, box[2], box[3])
                lines = question_lines(qp_evidence[page.number]["lines"], bounds, marker)
                layout, markers = question_layout(bounds, lines, paths, rasters, grids)
                layout, math = expressions(layout, lines, glyphs, page)
                store.question(paper, document, run, page.number, native, marker, lines, layout, markers, math)
        if maximum is not None and len(store.parts) != maximum:
            store.issues.append({"reason": "question count differs from one-mark cover total",
                                 "printed_marks": maximum, "questions": len(store.parts)})
        if not store.parts:
            raise ValueError("No Cambridge multiple-choice questions were detected.")
        store.finish(run)
        if ms is not None:
            ms_evidence = [page_evidence(page) for page in ms]
            document, run = store.register(scheme_path, "mark_scheme", paper, ms_meta, ms_evidence)
            store.scheme(document, run, ms_evidence, maximum)
            store.finish(run)
        return len(store.parts), len(store.choices)


def extract_pair(conn, question_path, scheme_path, library, edition):
    return extract_mcq(conn, question_path, library, edition, scheme_path=scheme_path)


def import_mcq(question_path, database, library, edition, *, scheme_path=None, profile_key=None):
    from local_store import finish_sources
    database.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix="mcq-build-", dir=database.parent) as scratch:
        draft = Path(scratch) / database.name
        with closing(sqlite3.connect(draft)) as conn, conn:
            conn.executescript(SCHEMA.read_text(encoding="utf-8"))
            questions, choices = extract_mcq(conn, question_path, library, edition,
                                             scheme_path=scheme_path, profile_key=profile_key)
            if conn.execute("PRAGMA integrity_check").fetchall() != [("ok",)] or conn.execute(
                "PRAGMA foreign_key_check",
            ).fetchone():
                raise ValueError("The heuristic database failed integrity checks.")
            print(f"{questions} questions, {choices} choices")
        draft.replace(database)
    finish_sources(database, library, [question_path] + ([scheme_path] if scheme_path is not None else []))


def import_pair(question_path, scheme_path, database, library, edition):
    import_mcq(question_path, database, library, edition, scheme_path=scheme_path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("question_paper", type=Path)
    parser.add_argument("mark_scheme", type=Path, nargs="?")
    parser.add_argument("--database", type=Path, required=True)
    parser.add_argument("--library", type=Path, required=True)
    parser.add_argument("--edition", type=int, nargs=2, metavar=("FIRST", "LAST"), required=True)
    args = parser.parse_args()
    if args.database.exists():
        parser.error("Choose a new database path to preserve previous extractions and reviews.")
    import_mcq(args.question_paper, args.database, args.library, args.edition, scheme_path=args.mark_scheme)


if __name__ == "__main__":
    main()
