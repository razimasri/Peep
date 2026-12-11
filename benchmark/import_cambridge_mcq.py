"""Import a Cambridge MCQ PDF pair into a fresh local SQLite library."""
from collections import Counter
from contextlib import closing
import argparse
import hashlib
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
from importers.cambridge.mcq_layout import boilerplate, normalize, question_layout, question_lines, scheme_rows, union
from cambridge_mcq_math import expressions
from extract_0654_m25 import ROOT, page_evidence
from local_store import LocalStore
from pdf_vectors import vector_page
from retained_svg import Raster, capture_region
from store_paper12_math import glyphs_for

SCHEMA = ROOT / "schema" / "question_bank.sql"
VERSION = "2"


class Importer(LocalStore):
    def __init__(self, conn, library):
        super().__init__(conn, library)
        self.parts = {}
        self.choices = {}
        self.issues = []

    def region(self, document, page, box):
        rounded = [round(value, 3) for value in box]
        return self.insert("source_region", document_id=document, page_index=page,
                           **dict(zip(("x0", "y0", "x1", "y1"), rounded)))

    def asset(self, prefix, blob, extension, media_type):
        digest = hashlib.sha256(blob).hexdigest()
        return self.file_bytes(f"assets/{prefix}/{digest}.{extension}", blob, media_type)

    def register(self, path, kind, paper, metadata, evidence):
        file_id = self.file_bytes(f"sources/{path.name}", path.read_bytes(), "application/pdf")
        document = self.insert("document", file_id=file_id, kind=kind, original_filename=path.name,
                               metadata_json=json.dumps(metadata))
        self.insert("paper_document", paper_id=paper, document_id=document)
        for page, data in enumerate(evidence):
            self.insert("document_page", document_id=document, page_index=page, printed_label=data["printed_label"],
                        width_pt=data["width"], height_pt=data["height"], rotation=data["rotation"])
        cover = evidence[0]["lines"]
        for code in {match for line in cover.values() for match in re.findall(r"\b\d{4}/\d{2}\b", line["text"])}:
            box = next(line["bbox"] for line in cover.values() if code in line["text"])
            self.insert("document_cover_code", document_id=document, printed_code=code,
                        source_region_id=self.region(document, 0, box))
        return document, self.insert(
            "extraction_run", document_id=document, importer_name="cambridge-heuristic-mcq", importer_version=VERSION,
            profile_key="cambridge-bold-numbered-mcq", profile_version=VERSION, state="started",
        )

    def finish(self, run):
        self.conn.execute("UPDATE extraction_run SET state=?, diagnostics_json=? WHERE id=?",
                          ("needs_review" if self.issues else "succeeded", json.dumps(self.issues), run))
        self.issues.clear()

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
        tier = next((tier for tier in ("core", "extended") if
                     re.search(rf"Multiple Choice\s+{tier}\b", cover, re.I)), None)
        format_id = self.lookup_or_insert(
            "assessment_format", {"format_key": "cambridge-mcq", "format_revision": "1"},
            description="Cambridge multiple choice",
        )
        maximum = re.search(r"Maximum Mark:\s*(\d+)", cover, re.I)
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
        positions = Counter()
        stored = {}
        for block in layout:
            ids = block.lines
            text, formulas = math.get(id(block), ("\n".join(normalize(lines[n]) for n in ids), []))
            payload = {"source_text": "\n".join(lines[n]["text"] for n in ids), "line_ids": ids,
                       "source_page": page + 1}
            if block.choice and ids and markers[block.choice][0] == ids[0]:
                payload["choice_marker"] = True
            if block.cells is not None:
                payload["cells"] = block.cells
            region = self.region(document, page, block.box)
            choice = self.choices.get((label, block.choice))
            block_id = self.insert("content_block", part_id=part, choice_id=choice, position=positions[choice],
                                   kind=block.kind, plain_text=text or None,
                                   payload_json=json.dumps(payload, ensure_ascii=False))
            positions[choice] += 1
            self.insert("block_source", block_id=block_id, position=0, region_id=region)
            for start, end, latex, box, family, size in formulas:
                self.insert("content_math", block_id=block_id, char_start=start, char_end=end, latex=latex,
                            source_region_id=self.region(document, page, box), font_family=family, font_size=size)
            stored[id(block)] = block_id, region
        for block in layout:
            block_id, region = stored[id(block)]
            if block.kind in {"table", "figure", "graph"}:
                self.artwork(block_id, region, block, native, document, page)
        for block in layout:
            if block.owner is not None:
                owner = stored[id(block.owner)][0]
                block_id, region = stored[id(block)]
                position = self.conn.execute("SELECT count(*) FROM figure_component WHERE figure_block_id=?",
                                             (owner,)).fetchone()[0]
                self.insert("figure_component", figure_block_id=owner, position=position, kind="label",
                            source_region_id=region, label_block_id=block_id)

    def artwork(self, block_id, region, block, native, document, page):
        if native is None:
            return
        rasters = []
        for image in block.rasters:
            extension = image["ext"]
            blob = image["image"]
            media = {"jpg": "image/jpeg", "jpeg": "image/jpeg", "jpx": "image/jp2"}.get(extension, f"image/{extension}")
            rasters.append(Raster(tuple(image["bbox"]), blob, media))
        svg, paints = capture_region(native, block.box, rasters)
        if svg is None:
            return
        asset = self.asset("figures", svg, "svg", "image/svg+xml")
        self.insert("figure_replay", figure_block_id=block_id, source_region_id=region,
                    asset_file_id=asset, paint_manifest_json=json.dumps(paints))
        self.conn.execute("UPDATE content_block SET asset_file_id=? WHERE id=?", (asset, block_id))
        artwork_position = 0
        if any(paint["kind"] == "vector" for paint in paints):
            if any(paint["kind"] == "raster" for paint in paints):
                vectors, _ = capture_region(native, block.box, ())
                vector_asset = self.asset("vectors", vectors, "svg", "image/svg+xml")
            else:
                vector_asset = asset
            vector_bounds = [paint.get("bounds", block.box) for paint in paints if paint["kind"] == "vector"]
            self.insert("figure_component", figure_block_id=block_id, position=artwork_position, kind="vector",
                        source_region_id=self.region(document, page, union(vector_bounds)), asset_file_id=vector_asset)
            artwork_position += 1
        for image, raster in zip(block.rasters, rasters, strict=True):
            if not any(paint["kind"] == "raster" and
                       max(abs(a - b) for a, b in zip(raster.box, paint["bounds"])) < 2 for paint in paints):
                self.issues.append({"page": page + 1, "block": block_id, "reason": "unreplayed raster"})
                continue
            raster_asset = self.asset("rasters", raster.data, image["ext"], raster.media_type)
            self.insert("figure_component", figure_block_id=block_id, position=artwork_position, kind="raster",
                        source_region_id=self.region(document, page, raster.box), asset_file_id=raster_asset)
            artwork_position += 1

    def scheme(self, document, run, evidence, maximum):
        cover_lines = list(evidence[0]["lines"].values())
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


def extract_pair(conn, question_path, scheme_path, library, edition):
    """Extract one pair using the caller's database transaction."""
    with (
        pymupdf.open(question_path) as qp, pymupdf.open(scheme_path) as ms,
        pdfplumber.open(question_path) as plumber,
    ):
        qp_ok, qp_meta = meta_data_check(question_path, qp[0].get_text())
        ms_ok, ms_meta = meta_data_check(scheme_path, ms[0].get_text())
        if not (qp_ok and ms_ok and qp_meta["type"] == "qp" and ms_meta["type"] == "ms" and
                {**qp_meta, "type": "ms"} == ms_meta):
            raise ValueError("Question and mark-scheme cover and filename identities do not match.")
        if any(page.rotation for doc in (qp, ms) for page in doc):
            raise ValueError("Rotated pages are outside the current Cambridge MCQ profile.")
        store = Importer(conn, library)
        paper, maximum = store.paper(qp_meta, qp[0].get_text() + "\n" + ms[0].get_text(), edition)
        qp_evidence, ms_evidence = ([page_evidence(page) for page in doc] for doc in (qp, ms))
        document, run = store.register(question_path, "question_paper", paper, qp_meta, qp_evidence)
        for page in qp:
            if page.number == 0:
                continue
            boxes, drawings, images, tables, spans = get_elements(page, plumber.pages[page.number])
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
        document, run = store.register(scheme_path, "mark_scheme", paper, ms_meta, ms_evidence)
        store.scheme(document, run, ms_evidence, maximum)
        store.finish(run)
        return len(store.parts), len(store.choices)


def import_pair(question_path, scheme_path, database, library, edition):
    database.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix="mcq-build-", dir=database.parent) as scratch:
        draft = Path(scratch) / database.name
        with closing(sqlite3.connect(draft)) as conn, conn:
            conn.executescript(SCHEMA.read_text(encoding="utf-8"))
            questions, choices = extract_pair(conn, question_path, scheme_path, library, edition)
            if conn.execute("PRAGMA integrity_check").fetchall() != [("ok",)] or conn.execute(
                "PRAGMA foreign_key_check",
            ).fetchone():
                raise ValueError("The heuristic database failed integrity checks.")
            print(f"{questions} questions, {choices} choices")
        draft.replace(database)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("question_paper", type=Path)
    parser.add_argument("mark_scheme", type=Path)
    parser.add_argument("--database", type=Path, required=True)
    parser.add_argument("--library", type=Path, required=True)
    parser.add_argument("--edition", type=int, nargs=2, metavar=("FIRST", "LAST"), required=True)
    args = parser.parse_args()
    if args.database.exists():
        parser.error("Choose a new database path to preserve previous extractions and reviews.")
    import_pair(args.question_paper, args.mark_scheme, args.database, args.library, args.edition)


if __name__ == "__main__":
    main()
