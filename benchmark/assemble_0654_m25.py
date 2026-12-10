"""Build the local March 2025 reference database and annotated review PDFs."""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
import csv
from contextlib import closing
from dataclasses import dataclass
import hashlib
import html
import json
from pathlib import Path
import re
import sqlite3

import pymupdf

from extract_0654_m25 import DATABASE, LIBRARY, PROFILE, PROMPT, REVIEW, ROOT, WORK, job_list, job_path, source_paths
from local_store import LocalStore
from review_details import question_details


SCHEMA = ROOT / "schema" / "question_bank.sql"
ROLES = {"qp": "question_paper", "ms": "mark_scheme", "er": "examiner_report", "gt": "grade_threshold"}
FORMATS = ("MCQ Core", "MCQ Extended", "Theory Core", "Theory Extended", "Practical", "Alternative to Practical")
MAX_MARKS = (40, 40, 120, 120, 60, 60)
QUESTION_COUNTS = (40, 40, 12, 12, 6, 6)
VISUAL_KINDS = {"figure", "graph", "table", "matching"}
CONTENT_KINDS = VISUAL_KINDS | {"text", "equation", "response_space"}
COLORS = {
    "question": (.05, .24, .83), "part": (.03, .48, .29), "choice": (.8, .39, .02),
    "visual": (.55, .17, .69), "mark": (.03, .48, .29), "context": (.22, .36, .50),
    "check": (.80, .06, .10), "text": (.18, .40, .62),
}
SUPPORT_SCHEMA = """
CREATE TABLE benchmark_document_record (
    id INTEGER PRIMARY KEY,
    run_id INTEGER NOT NULL REFERENCES extraction_run(id),
    kind TEXT NOT NULL,
    question_label TEXT,
    text TEXT,
    detail TEXT,
    source_region_id INTEGER REFERENCES source_region(id)
) STRICT;

CREATE TABLE benchmark_finding (
    id INTEGER PRIMARY KEY,
    document_id INTEGER NOT NULL REFERENCES document(id),
    page_number INTEGER,
    question_label TEXT,
    detail TEXT NOT NULL
) STRICT;

CREATE TABLE benchmark_review (
    revision_id INTEGER PRIMARY KEY REFERENCES question_revision(id),
    verdict TEXT CHECK (verdict IN ('approved', 'needs_revision', 'excluded')),
    marking_verdict TEXT CHECK (marking_verdict IN ('approved', 'needs_revision', 'excluded')),
    notes TEXT NOT NULL,
    reviewed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;
"""


def dumps(value):
    return json.dumps(value, ensure_ascii=False)


def union_boxes(boxes):
    boxes = list(boxes)
    if not boxes:
        return None
    return (
        min(box[0] for box in boxes), min(box[1] for box in boxes),
        max(box[2] for box in boxes), max(box[3] for box in boxes),
    )


def question_path(record):
    number = (record["question"] or "").strip()
    part = record["part_path"].strip().lower()
    found = re.fullmatch(r"(\d{1,3})\s*((?:\([a-z]+\)\s*)*)", number)
    if not found:
        return None
    question, embedded = found.groups()
    if not part and embedded:
        part = "/".join(re.findall(r"\(([a-z]+)\)", embedded))
    if "(" in part:
        part = "/".join(re.findall(r"\(([a-z]+)\)", part))
    part = part.strip("/")
    if part and not re.fullmatch(r"[a-z][a-z0-9]*(?:/[a-z][a-z0-9]*)*", part):
        return None
    return str(int(question)), part


def printed_path(path):
    return "".join(f"({label})" for label in path.split("/") if label)


def annotation_detail(record):
    sections = [record["display"], record["detail"]]
    if record["raw"] and record["raw"] != record["display"]:
        sections.append("PDF text layer:\n" + record["raw"])
    return "\n\n".join(section for section in sections if section)


@dataclass(frozen=True)
class Overlay:
    page: int
    box: tuple
    category: str
    title: str
    detail: str
    label: bool = True


class Benchmark(LocalStore):
    def __init__(self, conn, library, review, work=WORK):
        super().__init__(conn, library)
        self.review = review
        self.work = work
        self.overlays = defaultdict(list)
        self.queue = []
        self.paper_summaries = []
        self.document_ids = {}
        self.findings = []
        self.parts = {}
        self.choice_keys = defaultdict(set)
        self.part_marks = {}
        self.official_marks = defaultdict(list)
        self.question_roots = {}
        self.records = defaultdict(Counter)
        self.input_sources = {}

    def find(self, stem, detail, page=None, question=None, box=None):
        self.findings.append((stem, page, question, detail))
        self.insert("benchmark_finding", document_id=self.document_ids[stem], page_number=page,
                    question_label=question, detail=detail)
        if page and box:
            self.overlays[stem].append(Overlay(page, box, "check", f"Check {question or ''}".rstrip(), detail))

    def register(self, docs):
        syllabus = self.insert("syllabus", awarding_body="Cambridge", code="0654", qualification="IGCSE",
                               title="Co-ordinated Sciences (Double Award)")
        edition = self.insert("syllabus_edition", syllabus_id=syllabus, first_exam_year=2025, last_exam_year=2027,
                              publication_version="1", source_url="https://www.cambridgeinternational.org/Images/664572-2025-2027-syllabus.pdf")
        self.paper_ids = {}
        components = {int(spec["component"][0]) for spec in docs.values() if spec["component"]}
        for component, (name, maximum) in enumerate(zip(FORMATS, MAX_MARKS), 1):
            if component not in components:
                continue
            format_id = self.insert("assessment_format", format_key=f"cambridge-0654-{component}",
                                    format_revision="2025", description=name)
            paper_id = self.insert("paper", exam_year=2025, series_code="m", maximum_marks=maximum)
            self.paper_ids[f"{component}2"] = paper_id
            self.insert("paper_entry", paper_id=paper_id, edition_id=edition, exam_year=2025, series_code="m",
                        component_code=str(component), variant_code="2", assessment_format_id=format_id,
                        tier=name.split()[-1].lower() if component <= 4 else "shared")

        for stem, spec in docs.items():
            source = Path(spec["source_path"])
            payload = source.read_bytes()
            if hashlib.sha256(payload).hexdigest() != spec["sha256"]:
                raise RuntimeError(f"Source changed after inference for {stem}.")
            self.input_sources[stem] = source
            file_id = self.file_bytes(f"sources/{source.name}", payload, "application/pdf")
            document = self.insert("document", file_id=file_id, kind=ROLES[spec["role"]], original_filename=source.name,
                                   metadata_json=dumps({"session": "m25", "component": spec["component"]}))
            self.document_ids[stem] = document
            for number, page in spec["pages"].items():
                self.insert("document_page", document_id=document, page_index=int(number) - 1,
                            printed_label=page["printed_label"], width_pt=page["width"], height_pt=page["height"],
                            rotation=page["rotation"])
            cover = spec["pages"]["1"]
            for line in cover["lines"].values():
                if spec["component"]:
                    for code in set(re.findall(r"\b0654/\d{2}\b", line["text"])):
                        self.conn.execute(
                            "INSERT OR IGNORE INTO document_cover_code VALUES (?,?,?)",
                            (document, code, self.region(stem, 1, line["bbox"])),
                        )
            if spec["component"]:
                self.insert("paper_document", paper_id=self.paper_ids[spec["component"]], document_id=document)
            else:
                self.insert("series_document", edition_id=edition, exam_year=2025, series_code="m", document_id=document)

    def region(self, stem, page, box):
        if box is None:
            return None
        return self.insert("source_region", document_id=self.document_ids[stem], page_index=page - 1,
                           x0=box[0], y0=box[1], x1=box[2], y1=box[3])

    @staticmethod
    def evidence(record, spec):
        page = spec["pages"][str(record["page"])]
        lines = [page["lines"][str(line)] for line in dict.fromkeys(record["lines"])]
        line_box = union_boxes(line["bbox"] for line in lines)
        visual_box = None
        if record["bbox"]:
            x0, y0, x1, y1 = record["bbox"]
            visual_box = (x0 * page["width"] / 1000, y0 * page["height"] / 1000,
                          x1 * page["width"] / 1000, y1 * page["height"] / 1000)
        if record["kind"] in VISUAL_KINDS | {"response_space"}:
            box = visual_box or line_box
        else:
            box = line_box or visual_box
        if box:
            box = (
                max(0, box[0]), max(0, box[1]), min(page["width"], box[2]), min(page["height"], box[3]),
            )
            if box[0] >= box[2] or box[1] >= box[3]:
                box = None
        return box, "\n".join(line["text"] for line in lines), lines

    def prepare_records(self, stem, spec, results, missing):
        models = sorted({result["model"] for result in results})
        profile = json.loads((self.work / "output-schema.json").read_text(encoding="utf-8"))
        snapshot = dumps({"evidence": {key: value for key, value in spec.items() if key != "source_path"},
                          "batches": results, "schema": profile, "prompt": PROMPT}).encode("utf-8")
        snapshot_name = f"snapshots/{stem}-{hashlib.sha256(snapshot).hexdigest()[:12]}.json"
        raw_snapshot = self.file_bytes(snapshot_name, snapshot, "application/json")
        run = self.insert("extraction_run", document_id=self.document_ids[stem], importer_name="Codex vision",
                          importer_version="/".join(models) or "not run", profile_key=spec["profile"], profile_version="1",
                          raw_snapshot_file_id=raw_snapshot, state="needs_review",
                          configuration_json=dumps({"reasoning": sorted({r["reasoning"] for r in results}),
                                                    "covered_pages": sorted(p for result in results for p in result["target_pages"]),
                                                    "missing_page_batches": missing}),
                          diagnostics_json=dumps({"missing_page_batches": missing}))
        for pages in missing:
            self.find(stem, f"Missing extraction batch for pages {pages[0]}–{pages[-1]}.", pages[0])
        seen = set()
        for record in (record for result in results for record in result["records"]):
            key = (record["page"], record["question"], record["part_path"], record["kind"], record["choice"],
                   tuple(record["lines"]), tuple(record["bbox"] or []), record["text"], record["marks"])
            if key in seen:
                continue
            seen.add(key)
            box, raw, lines = self.evidence(record, spec)
            record = {**record, "box": box, "raw": raw, "source_lines": lines}
            text = (record["text"] or "").strip()
            record["display"] = text or raw
            self.records[stem][record["kind"]] += 1
            if record.get("validation_note"):
                self.find(stem, record["validation_note"], record["page"], record["question"], box)
            if record["kind"] == "review_issue":
                self.find(stem, record["detail"] or record["display"] or "Model requested source review.",
                          record["page"], record["question"], box)
            elif box is None:
                self.find(stem, f"{record['kind']} record has no source region.", record["page"], record["question"])
            yield run, record

    def context_record(self, stem, run, record, paper=None):
        box = record["box"]
        page = record["page"]
        kind = record["kind"]
        region = self.region(stem, page, box)
        self.insert("benchmark_document_record", run_id=run, kind=kind, question_label=record["question"],
                    text=record["display"], detail=record["detail"], source_region_id=region)
        if kind == "paper_resource" and paper:
            # Attach common resources to the paper and leave exact question dependencies for review.
            description = record["detail"] or "Paper reference"
            resource = self.insert("paper_resource", paper_id=paper, kind="document_reference",
                                   title=description.splitlines()[0][:110], plain_text=record["display"])
            if region:
                self.insert("resource_source", resource_id=resource, position=0, region_id=region)
        if box:
            title = {"report_note": "Report", "threshold": "Threshold", "paper_resource": "Reference",
                     "scheme_guidance": "Guidance"}[kind]
            self.overlays[stem].append(Overlay(page, box, "context", title, record["display"] + "\n" + (record["detail"] or ""), False))

    def paper(self, stem, spec, results, missing):
        paper = self.paper_ids[spec["component"]]
        grouped = defaultdict(lambda: defaultdict(list))
        run = None
        for run, record in self.prepare_records(stem, spec, results, missing):
            kind = record["kind"]
            if kind == "review_issue":
                continue
            if kind == "mark" and record["marks"] is not None:
                record = {**record, "kind": "part", "response": None, "choice": None}
                kind = "part"
            if kind == "paper_resource":
                self.context_record(stem, run, record, paper)
                continue
            identifier = question_path(record)
            if identifier is None or kind not in CONTENT_KINDS | {"part", "choice"}:
                self.find(stem, f"Unresolved {kind} record.", record["page"], record["question"], record["box"])
                continue
            question, part_path = identifier
            grouped[question][part_path].append(record)

        with pymupdf.open(self.input_sources[stem]) as source_pdf:
            for question, parts in sorted(grouped.items(), key=lambda kv: int(kv[0])):
                self.question(stem, paper, question, parts, run, source_pdf)
        return grouped

    def question(self, stem, paper, question, parts, run, source_pdf):
        q_id = self.insert("question", origin="paper", paper_id=paper, source_key=question, printed_label=question)
        revision = self.insert("question_revision", question_id=q_id, revision_number=1, extraction_run_id=run)
        paths = {""}
        for path in parts:
            while path:
                paths.add(path)
                path = path.rpartition("/")[0]
        parts_by_id = {}
        siblings = Counter()
        first_pages = []
        def path_order(path):
            positions = [
                (record["page"], record["box"][1], record["box"][0])
                for child_path, child_records in parts.items()
                if child_path == path or (path and child_path.startswith(path + "/"))
                for record in child_records if record["box"]
            ]
            return path.count("/") + bool(path), min(positions, default=(10**6, 0, 0)), path

        for path in sorted(paths, key=path_order):
            parent_path = path.rpartition("/")[0]
            records = parts.get(path, [])
            part_records = [record for record in records if record["kind"] == "part"]
            evidence = part_records or records
            source_marks = {record["marks"] for record in part_records if record["marks"] is not None}
            mark = next(iter(source_marks)) if len(source_marks) == 1 else None
            if len(source_marks) > 1:
                self.find(stem, f"Conflicting marks for {question}{printed_path(path)}: {sorted(source_marks)}.", question=question)
            responses = {record["response"] for record in part_records if record["response"]}
            response = next(iter(responses)) if len(responses) == 1 else None
            if len(responses) > 1:
                self.find(stem, f"Conflicting response kinds for {question}{printed_path(path)}.", question=question)
            if any(record["choice"] for record in records) and response is None:
                response = "single_choice"
            parent = parts_by_id.get(parent_path) if path else None
            position = siblings[parent]
            siblings[parent] += 1
            part = self.insert("question_part", revision_id=revision, parent_id=parent, part_path=path,
                               printed_label=printed_path(path).split(")(")[-1].strip("()") or question, position=position,
                               response_kind=response, maximum_marks=mark)
            parts_by_id[path] = part
            self.parts[paper, question, path] = part
            self.part_marks[part] = mark
            if not path:
                self.question_roots[paper, question] = part

            evidence_by_page = defaultdict(list)
            for record in evidence:
                if record["box"]:
                    evidence_by_page[record["page"]].append(record["box"])
            if not path:
                for child_records in parts.values():
                    for record in child_records:
                        if record["box"]:
                            evidence_by_page[record["page"]].append(record["box"])
            for order, (page, boxes) in enumerate(sorted(evidence_by_page.items())):
                box = union_boxes(boxes)
                region = self.region(stem, page, box)
                self.insert("part_source", part_id=part, position=order, region_id=region)
                category = "part" if path else "question"
                title = f"Q{question}{printed_path(path)}" + (f" [{mark}]" if mark is not None else "")
                detail = "\n".join(record["display"] for record in evidence if record["page"] == page)
                self.overlays[stem].append(Overlay(page, box, category, title, detail))
                first_pages.append(page)
            self.blocks(stem, part, question, path, records, source_pdf)

        self.queue.append((stem, question, revision, min(first_pages, default=1), "", "", ""))

    def blocks(self, stem, part, question, path, records, source_pdf):
        choices = {}
        positions = Counter()
        semantic = [record for record in records if record["kind"] in CONTENT_KINDS | {"choice"}]
        if not semantic:
            semantic = [record for record in records if record["kind"] == "part" and record["display"]]
        for record in semantic:
            label = (record["choice"] or "").strip().upper()
            choice = None
            if label:
                if label not in "ABCD" or len(label) != 1:
                    self.find(stem, "Invalid choice label.", record["page"], question, record["box"])
                    continue
                if label not in choices:
                    choices[label] = self.insert("question_choice", part_id=part, label=label, position=ord(label) - ord("A"))
                choice = choices[label]
                self.choice_keys[part].add(label)
            kind = record["kind"] if record["kind"] in CONTENT_KINDS else "text"
            region = self.region(stem, record["page"], record["box"])
            asset = None
            if kind in VISUAL_KINDS and record["box"]:
                source = source_pdf[record["page"] - 1]
                clip = pymupdf.Rect(record["box"])
                blob = source.get_pixmap(matrix=pymupdf.Matrix(1.75, 1.75), clip=clip, alpha=False).tobytes("png")
                asset = self.file_bytes(f"assets/{hashlib.sha256(blob).hexdigest()}.png", blob, "image/png")
            if not record["display"] and kind == "text" and choice is not None:
                if record["box"]:
                    self.overlays[stem].append(Overlay(record["page"], record["box"], "choice",
                                                        f"Q{question}{printed_path(path)} {label}", record["detail"] or ""))
                continue
            content_id = self.insert(
                "content_block", part_id=part, choice_id=choice, position=positions[choice], kind=kind,
                plain_text=record["display"] or None, asset_file_id=asset,
                payload_json=dumps({"source_text": record["raw"], "line_ids": record["lines"],
                                    "model_detail": record["detail"], "source_page": record["page"]}),
            )
            positions[choice] += 1
            if region:
                self.insert("block_source", block_id=content_id, position=0, region_id=region)
                if label or kind in VISUAL_KINDS | {"response_space"}:
                    category = "choice" if label else "visual"
                    title = f"Q{question}{printed_path(path)} {label or kind.replace('_', ' ')}"
                    self.overlays[stem].append(Overlay(record["page"], record["box"], category, title,
                                                        annotation_detail(record)))
                else:
                    self.overlays[stem].append(Overlay(record["page"], record["box"], "text",
                                                        f"Q{question}{printed_path(path)} {kind}",
                                                        annotation_detail(record), False))

    def scheme(self, stem, spec, results, missing):
        paper = self.paper_ids[spec["component"]]
        expected = printed_scoring_rows(spec, [int(page) for page in spec["pages"]])
        for page, totals in scheme_score(results, expected).items():
            if totals != expected[page]:
                self.find(stem, f"Scoring column shows {expected[page][0]} rows and {expected[page][1]} marks. "
                                f"AI captured {totals[0]} rows and {totals[1]} marks.", page)
        records = list(self.prepare_records(stem, spec, results, missing))
        if not records:
            return
        run = records[0][0]
        guidance = [record["display"] for _, record in records if record["kind"] == "scheme_guidance"]
        scheme = self.insert("mark_scheme", extraction_run_id=run, general_guidance="\n".join(guidance))
        position = 0
        for run, record in records:
            if record["kind"] == "review_issue":
                continue
            if record["kind"] == "scheme_guidance":
                self.context_record(stem, run, record)
                continue
            if record["kind"] != "mark":
                self.find(stem, f"Unexpected {record['kind']} record in mark scheme.", record["page"], record["question"], record["box"])
                continue
            identifier = question_path(record)
            question, path = identifier or (record["question"], "")
            label = f"{question}{printed_path(path)}" if question else None
            raw_key = (record["choice"] or "").strip().upper()
            key = raw_key if len(raw_key) == 1 and raw_key in "ABCD" else None
            if raw_key and key is None:
                self.find(stem, "Unrecognized answer key.", record["page"], question, record["box"])
            entry = self.insert("mark_entry", scheme_id=scheme, position=position, printed_label=label,
                                maximum_marks=record["marks"], answer_text=record["display"] or None,
                                guidance_text=record["detail"], rules_json=dumps({"correct_choice": key, "source_text": record["raw"]}))
            position += 1
            region = self.region(stem, record["page"], record["box"])
            if region:
                self.insert("mark_entry_source", entry_id=entry, position=0, region_id=region)
                self.overlays[stem].append(Overlay(
                    record["page"], record["box"], "mark", f"Q{label or '?'} {key or ''}".rstrip(),
                    record["display"] + "\n" + (record["detail"] or ""),
                ))
            part = self.parts.get((paper, question, path)) if identifier else None
            if part:
                self.insert("part_mark_entry", part_id=part, entry_id=entry, review_state="proposed")
                self.official_marks[part].append((record["marks"], key))
            else:
                self.find(stem, f"Mark entry {label or '(unlabeled)'} has no matching extracted part.",
                          record["page"], question, record["box"])

    def supplement(self, stem, spec, results, missing):
        for run, record in self.prepare_records(stem, spec, results, missing):
            if record["kind"] in {"report_note", "threshold"}:
                self.context_record(stem, run, record)

    def verify_paper(self, stem, spec, grouped):
        component = int(spec["component"][0])
        paper = self.paper_ids[spec["component"]]
        expected = set(map(str, range(1, QUESTION_COUNTS[component - 1] + 1)))
        questions = set(grouped)
        if expected - questions:
            self.find(stem, "Missing expected questions: " + ", ".join(sorted(expected - questions, key=int)) + ".")
        if questions - expected:
            self.find(stem, "Unexpected question labels: " + ", ".join(sorted(questions - expected, key=int)) + ".")
        root_marks = 0
        missing_totals = 0
        linked_roots = 0
        for question, paths in grouped.items():
            root = self.question_roots[paper, question]
            if component <= 2:
                if self.choice_keys[root] != set("ABCD"):
                    self.find(stem, f"Q{question} choices differ from A–D: {sorted(self.choice_keys[root])}.", question=question)
                keys = {key for _, key in self.official_marks[root] if key}
                if len(keys) != 1 or len(self.official_marks[root]) != 1:
                    self.find(stem, f"Q{question} needs a single aligned official key.", question=question)
            keys = set(paths) | {""}
            subtree = [path for path in keys if not any(other.startswith(path + "/") if path else bool(other)
                                                        for other in keys if other != path)]
            leaf_parts = [self.parts[paper, question, path] for path in subtree]
            observed = [self.part_marks[part] for part in leaf_parts]
            source_total = self.part_marks[root]
            if source_total is None and observed and all(mark is not None for mark in observed):
                source_total = sum(observed)
            if source_total is None:
                missing_totals += 1
            else:
                root_marks += source_total
            if any(self.official_marks[self.parts[paper, question, path]] for path in keys):
                linked_roots += 1
            for path, part in zip(subtree, leaf_parts):
                marks = self.part_marks[part]
                from_scheme = [value for value, _ in self.official_marks[part] if value is not None]
                label = f"Q{question}{printed_path(path)}"
                if marks is not None and not self.official_marks[part] and component > 2:
                    self.find(stem, f"{label} has {marks} printed marks and no aligned mark entry.", question=question)
                elif marks is not None and from_scheme and marks != sum(from_scheme):
                    self.find(stem, f"{label}: question marks {marks}, aligned scheme marks {sum(from_scheme)}.", question=question)
        maximum = MAX_MARKS[component - 1]
        if root_marks != maximum or missing_totals:
            self.find(stem, f"Captured question maxima sum to {root_marks} of {maximum}; {missing_totals} totals are unknown.")
        raw_scheme_total = self.conn.execute(
            """SELECT sum(me.maximum_marks) FROM mark_entry me
               JOIN mark_scheme ms ON ms.id=me.scheme_id
               JOIN extraction_run er ON er.id=ms.extraction_run_id
               WHERE er.document_id=?""", (self.document_ids[stem.replace("_qp_", "_ms_")],),
        ).fetchone()[0]
        if raw_scheme_total != maximum:
            self.find(stem, f"All extracted mark-scheme rows sum to {raw_scheme_total} of {maximum}.")
        self.paper_summaries.append({
            "component": spec["component"], "questions": len(questions), "expected": len(expected),
            "linked": linked_roots, "question_marks": root_marks, "scheme_marks": raw_scheme_total, "maximum": maximum,
        })


def render_pdf(source, destination, overlays, status):
    by_page = defaultdict(list)
    for item in overlays:
        by_page[item.page].append(item)
    with pymupdf.open(source) as doc:
        for page in doc:
            items = sorted(by_page[page.number + 1], key=lambda item: (item.box[1], item.box[0], item.category))
            locations = defaultdict(list)
            for item in items:
                color = COLORS[item.category]
                bbox = pymupdf.Rect(item.box)
                annotation = page.add_rect_annot(bbox)
                annotation.set_colors(stroke=color)
                annotation.set_border(width=1 if item.category in {"question", "check"} else .65)
                annotation.set_opacity(.77)
                annotation.set_info(title=f"Peep · {item.title}", subject=item.category,
                                    content=(item.detail or item.title)[:18000])
                annotation.update()
                if item.label:
                    lane = 1 if item.category in {"part", "visual", "choice"} else 0
                    x = 4 if lane == 0 else 27
                    y = max(15, min(page.rect.height - 12, bbox.y0 + 6))
                    while any(abs(y - previous) < 7 for previous in locations[lane]) and y < page.rect.height - 12:
                        y += 7
                    locations[lane].append(y)
                    short = item.title.split(" [")[0]
                    if item.category == "mark":
                        short = short.replace("Q", "", 1)
                    if item.category in {"visual", "choice"}:
                        short = short.split(" ", 1)[-1]
                    page.insert_text((x, y), short[:16], fontsize=5.8, color=color, overlay=True)
            page.insert_text((12, 12), f"PEEP · {status.upper()} · {len(items)} source regions",
                             fontsize=6, color=(.33, .33, .36), overlay=True)
        doc.save(destination, garbage=3, deflate=True)


def write_csv(path, headers, rows):
    with path.open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.writer(file)
        writer.writerow(headers)
        writer.writerows(rows)


def write_review_index(benchmark, docs, report, stage):
    findings = Counter(stem for stem, *_ in benchmark.findings)
    rows = []
    for stem, spec in docs.items():
        rows.append(f'<tr><td><a href="{stem}-review.pdf">{html.escape(stem)}</a></td>'
                    f'<td>{len(spec["pages"])}</td><td>{sum(benchmark.records[stem].values())}</td>'
                    f'<td>{findings[stem]}</td></tr>')
    summaries = "".join(
        f'<tr><td><a href="paper-{paper["component"]}.html">{paper["component"]}</a></td>'
        + "".join(f"<td>{html.escape(str(paper[key]))}</td>" for key in
                  ("questions", "expected", "linked", "question_marks", "scheme_marks", "maximum"))
        + "</tr>" for paper in report["papers"]
    )
    status = "Partial extraction preview" if stage == "preview" else "Pending human review"
    index = f"""<!doctype html><html lang="en"><meta charset="utf-8">
<title>Peep · 0654 March 2025 review</title>
<style>body{{font:16px/1.5 system-ui,sans-serif;margin:2.5rem auto;padding:0 1rem;max-width:68rem}}
table{{border-collapse:collapse;width:100%;margin-bottom:2rem}}th,td{{border-bottom:1px solid #bcc9d2;text-align:left;padding:.4rem .7rem}}
th{{background:#e8eef2}}h1{{font-size:2rem}}a{{color:#134b94}}code{{background:#eef1f4;padding:.1em .25em}}</style>
<h1>0654 February/March 2025 · Review packet</h1><p><strong>{status}</strong></p>
<p>Open a marked-up PDF and select a rectangle to inspect its annotation and transcription.
Blue outlines show questions, green shows parts or marking rows, amber shows choices, purple shows visual
and response regions, and red marks specific review issues. Original pages are preserved beneath the overlays.</p>
<p><a href="review_queue.csv">Question review worksheet</a> · <a href="findings.csv">Automatic findings</a> ·
<a href="coverage.json">Coverage details</a></p>
<p>In the review worksheet, use <code>approved</code>, <code>needs_revision</code> or <code>excluded</code>.
Use <code>verdict</code> for question content and <code>marking_verdict</code> for the mark scheme and
its alignment. Add notes and keep the revision ID. Apply the finished worksheet with
<code>python benchmark/assemble_0654_m25.py --apply-reviews generated/0654-m25-review/review_queue.csv</code>.</p>
<h2>Question and marking coverage</h2>
<table><thead><tr><th>Component</th><th>Questions</th><th>Expected</th><th>With linked mark entry</th>
<th>Question marks</th><th>Scheme marks</th><th>Paper maximum</th></tr></thead><tbody>{summaries}</tbody></table>
<h2>Review PDFs</h2>
<table><thead><tr><th>Document</th><th>Pages</th><th>Model records</th><th>Automatic findings</th></tr></thead>
<tbody>{"".join(rows)}</tbody></table></html>"""
    (benchmark.review / "index.html").write_text(index, encoding="utf-8")


def printed_scoring_rows(spec, pages):
    """Audit scores using physically aligned numeric cells in these landscape schemes."""
    printed = {}
    for number in pages:
        page = spec["pages"][str(number)]
        lines = page["lines"].values()
        heading = next((line for line in lines if line["text"].strip().casefold() == "marks"), None)
        if heading is None or page["width"] <= page["height"]:
            continue
        x0, _, _, y1 = heading["bbox"]
        values = [
            int(line["text"].strip()) for line in lines
            if re.fullmatch(r"\d{1,2}", line["text"].strip())
            and line["bbox"][0] > x0 - 10 and line["bbox"][1] > y1
            and line["bbox"][3] < page["height"] - 35
        ]
        if values:
            printed[number] = (len(values), sum(values))
    return printed


def scheme_score(batches, expected):
    by_page = defaultdict(list)
    for result in batches:
        for row in result["records"]:
            if row["kind"] == "mark" and row["marks"] is not None:
                by_page[row["page"]].append(row["marks"])
    return {
        page: (len(by_page[page]), sum(by_page[page]))
        for page in expected
    }


def prefer_rubric_candidate(initial, revised, spec, pages):
    expected = printed_scoring_rows(spec, pages)
    if not expected:
        return initial
    first = scheme_score([initial], expected)
    second = scheme_score([revised], expected)
    first_error = sum(sum(abs(a - b) for a, b in zip(first[page], goal)) for page, goal in expected.items())
    second_error = sum(sum(abs(a - b) for a, b in zip(second[page], goal)) for page, goal in expected.items())
    return {**revised, "superseded_initial_response": initial} if second_error < first_error else initial


def load_batches():
    docs = {
        path.stem: json.loads((WORK / path.stem / "evidence.json").read_text(encoding="utf-8"))
        for path in source_paths()
    }
    completed = defaultdict(list)
    missing = defaultdict(list)
    for stem, pages in job_list(docs):
        path = job_path(stem, pages)
        if path.exists():
            result = json.loads(path.read_text(encoding="utf-8"))
            if result["profile"] == PROFILE and result["source_sha256"] == docs[stem]["sha256"]:
                rubric_path = path.with_suffix(".rubric.json")
                if docs[stem]["role"] == "ms" and rubric_path.exists():
                    rubric = json.loads(rubric_path.read_text(encoding="utf-8"))
                    if rubric["source_sha256"] == result["source_sha256"] and rubric["target_pages"] == result["target_pages"]:
                        result = prefer_rubric_candidate(result, rubric, docs[stem], pages)
                completed[stem].append(result)
                continue
        missing[stem].append(pages)
    return docs, completed, missing


def assemble(preview):
    docs, completed, missing = load_batches()
    pending = sum(map(len, missing.values()))
    if pending and not preview:
        raise RuntimeError(f"{pending} inference batches are missing. Complete inference or request --preview.")
    stage = "preview" if preview else "benchmark"
    database = DATABASE.with_name("0654-m25-preview.sqlite") if preview else DATABASE
    review = REVIEW.with_name("0654-m25-preview") if preview else REVIEW
    library = LIBRARY / "preview" if preview else LIBRARY
    if database.exists():
        raise RuntimeError(f"{database.name} already exists. Review decisions are preserved.")
    database.parent.mkdir(parents=True, exist_ok=True)
    review.mkdir(parents=True, exist_ok=True)
    library.mkdir(parents=True, exist_ok=True)
    building = database.with_name(database.stem + ".build.sqlite")
    if building.exists():
        raise RuntimeError(f"Previous build file exists at {building}.")
    conn = sqlite3.connect(building)
    try:
        conn.executescript(SCHEMA.read_text(encoding="utf-8") + SUPPORT_SCHEMA)
        benchmark = Benchmark(conn, library, review)
        benchmark.register(docs)
        papers = {}
        for stem, spec in docs.items():
            if spec["role"] == "qp":
                papers[stem] = benchmark.paper(stem, spec, completed[stem], missing[stem])
        for stem, spec in docs.items():
            if spec["role"] == "ms":
                benchmark.scheme(stem, spec, completed[stem], missing[stem])
            elif spec["role"] in {"er", "gt"}:
                benchmark.supplement(stem, spec, completed[stem], missing[stem])
        for stem, grouped in papers.items():
            benchmark.verify_paper(stem, docs[stem], grouped)
        if conn.execute("PRAGMA foreign_key_check").fetchall():
            raise RuntimeError("The draft database failed its foreign-key check.")
        if conn.execute("PRAGMA integrity_check").fetchone() != ("ok",):
            raise RuntimeError("The draft database failed its integrity check.")
        for component, paper_id in benchmark.paper_ids.items():
            question_details(conn, paper_id, component, library, review)
        conn.commit()
    finally:
        conn.close()

    report = {
        "rubric_rechecks_used": sum("superseded_initial_response" in result
                                   for batches in completed.values() for result in batches),
        "documents": len(docs), "pages": sum(len(spec["pages"]) for spec in docs.values()),
        "completed_batches": sum(map(len, completed.values())), "missing_batches": pending,
        "findings": len(benchmark.findings), "papers": benchmark.paper_summaries,
    }
    status = "partial preview" if preview else "AI draft, pending review"
    for stem in docs:
        render_pdf(benchmark.input_sources[stem], review / f"{stem}-review.pdf", benchmark.overlays[stem], status)
    write_csv(review / "review_queue.csv", ("paper", "question", "revision_id", "first_pdf_page", "verdict", "marking_verdict", "notes"), benchmark.queue)
    write_csv(review / "findings.csv", ("document", "pdf_page", "question", "finding"), benchmark.findings)
    (review / "coverage.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    write_review_index(benchmark, docs, report, stage)
    building.replace(database)
    print(json.dumps(report, indent=2))
    print(f"Database: {database}\nReview index: {review / 'index.html'}")


def apply_reviews(path):
    if not DATABASE.exists():
        raise FileNotFoundError(DATABASE)
    with path.open(encoding="utf-8-sig", newline="") as file:
        rows = [{key: value.strip() for key, value in row.items()} for row in csv.DictReader(file)]
    changes = 0
    with closing(sqlite3.connect(DATABASE)) as conn, conn:
        conn.execute("PRAGMA foreign_keys = ON")
        for row in rows:
            decision = row["verdict"]
            marking = row["marking_verdict"]
            if not decision and not marking:
                continue
            if any(value not in {"", "approved", "needs_revision", "excluded"} for value in (decision, marking)):
                raise ValueError(f"Invalid review verdict for revision {row['revision_id']}.")
            revision = int(row["revision_id"])
            match = conn.execute(
                """SELECT q.id, q.printed_label, d.original_filename FROM question_revision r
                   JOIN question q ON q.id=r.question_id JOIN extraction_run e ON e.id=r.extraction_run_id
                   JOIN document d ON d.id=e.document_id WHERE r.id=?""", (revision,),
            ).fetchone()
            if not match or match[1] != row["question"] or Path(match[2]).stem != row["paper"]:
                raise ValueError(f"Question or paper mismatch at revision {revision}.")
            conn.execute(
                """INSERT INTO benchmark_review(revision_id,verdict,marking_verdict,notes) VALUES (?,?,?,?)
                   ON CONFLICT(revision_id) DO UPDATE SET
                   verdict=coalesce(excluded.verdict,benchmark_review.verdict),
                   marking_verdict=coalesce(excluded.marking_verdict,benchmark_review.marking_verdict),
                   notes=excluded.notes, reviewed_at=CURRENT_TIMESTAMP""",
                (revision, decision or None, marking or None, row["notes"]),
            )
            if decision:
                state = {"approved": "approved", "needs_revision": "draft", "excluded": "rejected"}[decision]
                conn.execute("UPDATE question_revision SET review_state=? WHERE id=?", (state, revision))
                if decision == "approved":
                    conn.execute("UPDATE question SET active_revision_id=? WHERE id=?", (revision, match[0]))
                else:
                    conn.execute("UPDATE question SET active_revision_id=NULL WHERE id=? AND active_revision_id=?", (match[0], revision))
            if marking:
                state = {"approved": "approved", "needs_revision": "proposed", "excluded": "rejected"}[marking]
                conn.execute(
                    """UPDATE part_mark_entry SET review_state=?
                       WHERE part_id IN (SELECT id FROM question_part WHERE revision_id=?)""", (state, revision),
                )
            changes += 1
    print(f"Saved {changes} review decisions.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--preview", action="store_true")
    parser.add_argument("--apply-reviews", type=Path)
    args = parser.parse_args()
    if args.apply_reviews:
        apply_reviews(args.apply_reviews)
        return
    assemble(args.preview)


if __name__ == "__main__":
    main()
