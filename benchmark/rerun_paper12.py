"""Rerun only the March 2025 Paper 12 question paper as an AI reference draft."""
from concurrent.futures import ThreadPoolExecutor, as_completed
import hashlib
import json
from pathlib import Path
import re

import pymupdf

import extract_0654_m25 as backend


STEM = "0654_m25_qp_12"
WORK = backend.ROOT / "generated" / "0654-m25-paper12-rerun-work"
PROFILE = "codex-paper12-reference-v2"
EXCLUDED = {1: "cover", 15: "blank and publication notes", 16: "periodic table"}
PAPER_KINDS = ("part", "text", "equation", "table", "graph", "figure", "matching", "choice", "review_issue")
PROMPT = """Extract a ground-truth candidate for evaluating a future PDF parser. This is a
Cambridge 0654 multiple-choice question paper. Use the target page images and indexed PDF
lines as independent evidence. Do not call tools or consult an existing extraction.
Return JSON with one record per extracted item. Keep the printed question number, use an
empty part_path, and cite real line IDs on the physical page. Only return records for TARGET
pages. Image order is target-page order. Ignore all running headers, page numbers, copyright,
paper codes, page-turn labels, candidate boxes, barcodes, generic instructions, and the periodic
table. If an actual question mentions any of those words, preserve its question text. Never
merge a footer into an option. A bbox is [x0,y0,x1,y1] in the target image on a 0..1000 grid.

For each question emit its root part (single_choice, one mark), prompt blocks, and all A, B,
C and D choice records. Keep each choice marker in its line IDs but omit the letter from the
choice's text. Use choice on its additional picture or formula blocks. Do not infer answers.
For tables, give the complete table a separate tight region and record its header text alone.
Store a choice row's cell texts separated by ' | ' in its choice record, with all cell IDs
and the choice letter ID. Preserve row and column order. Do not duplicate row values in the
table header. Distinguish option tables from other figures.

For every diagram, structure, graph, and picture, include the full visible object's bounding
box, including every intended bond, electron, hatching, curve or axis even when the same
source drawing also contains parts of other options. Assign visual assets to the correct choice
or question. Keep a narrow source region that contains the complete visual evidence. Store
the diagram's visible labels as separate text records with their own line IDs and boxes
rather than folding several far-apart labels into one hyphenated description. If a caption
belongs to the diagram, anchor it separately. A figure's own text can be null.

For each equation or mathematical choice, transcribe the actual printed expression, including
ordering of fraction numerator and denominator, subscripts and superscripts. Use natural Unicode
or plain symbols without TeX markup so the source-syntax pass can record LaTeX using the physical
evidence. In equation options, give the choice record its letter ID and the equation record
the expression glyph IDs. Never flatten a diagram's graphical line into a text bar. If source
evidence is hard to read, add a review_issue with precise evidence rather than inventing text.
"""


def boilerplate(line):
    text = line["text"].strip()
    if re.fullmatch(r"\d{1,2}", text) and line["bbox"][1] < 49:
        return True
    return bool(re.match(
        r"(?i)^(?:\*?\s*0{4,}\d+\s*\*?$|0654/\d{2}/[A-Z]/[A-Z]/\d{2}(?:\b|$)|"
        r"(?:\u00a9|copyright\b)|\[?turn over\b|do not write in this margin\b|blank page\b)",
        text,
    ))


def paper_manifest():
    path = next(path for path in backend.source_paths() if path.stem == STEM)
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    folder = WORK / STEM
    folder.mkdir(parents=True, exist_ok=True)
    manifest = folder / "evidence.json"
    if manifest.exists():
        cached = json.loads(manifest.read_text(encoding="utf-8"))
        if cached["sha256"] == digest and cached["profile"] == PROFILE:
            return cached
    pages = {}
    with pymupdf.open(path) as document:
        for page in document:
            number = page.number + 1
            item = backend.page_evidence(page)
            if number in EXCLUDED:
                item["lines"] = {}
            else:
                item["lines"] = {key: value for key, value in item["lines"].items() if not boilerplate(value)}
                page.get_pixmap(matrix=pymupdf.Matrix(1.55, 1.55), alpha=False).save(folder / f"page-{number:03}.png")
            pages[str(number)] = item
    spec = {"profile": PROFILE, "source_path": str(path), "sha256": digest, "role": "qp",
            "component": "12", "pages": pages, "excluded_pages": EXCLUDED}
    backend.write_json(manifest, spec)
    return spec


def target_batches(spec):
    included = [int(page) for page in spec["pages"] if int(page) not in EXCLUDED]
    return [tuple(included[offset:offset+3]) for offset in range(0, len(included), 3)]


def fresh_batch(spec, pages, schema):
    destination = WORK / STEM / f"codex-{pages[0]:03}-{pages[-1]:03}.json"
    return backend.codex_job(STEM, spec, pages, "medium", prompt=PROMPT,
                             target_path=destination, schema_path=schema)


def main():
    # The backend's paths and cache identity are scoped to this process.
    backend.WORK = WORK
    backend.PROFILE = PROFILE
    spec = paper_manifest()
    schema = WORK / "output-schema.json"
    backend.write_json(schema, backend.result_schema(PAPER_KINDS))
    batches = target_batches(spec)
    print(f"Paper 12: {sum(map(len, batches))} question pages, {len(batches)} fresh batches.", flush=True)
    failures = 0
    with ThreadPoolExecutor(max_workers=5) as executor:
        tasks = [executor.submit(fresh_batch, spec, pages, schema) for pages in batches]
        for task in as_completed(tasks):
            _, pages, count, status = task.result()
            failures += status == "failure"
            print(f"Pages {pages[0]}-{pages[-1]}: {count} records, {status}", flush=True)
    return int(bool(failures))


if __name__ == "__main__":
    raise SystemExit(main())
