"""Build the isolated SQLite and PDF draft for the March 2025 Paper 12 rerun."""
from __future__ import annotations

import argparse
from collections import Counter
from contextlib import closing
import hashlib
import mimetypes
import json
from pathlib import Path
import re
import shutil
import sqlite3

import pymupdf
from tempfile import TemporaryDirectory

from assemble_0654_m25 import Benchmark, SCHEMA, SUPPORT_SCHEMA
from extract_0654_m25 import LIBRARY as BASE_LIBRARY, REVIEW as BASE_REVIEW, ROOT, WORK as BASE_WORK
from render_0654_m25_overlay import FIGURES, VISUALS, FigurePiece, OverlayFonts, figure_labels, mcq_numbers, part_labels, render_document, rows_for_document
from store_figure_replays import update_replays
from rerun_paper12 import EXCLUDED, PROFILE, STEM, WORK, target_batches
from review_details import question_details
from store_paper12_math import store as store_math


DATABASE = ROOT / "database" / "0654-m25-paper12-rerun.sqlite"
LIBRARY = BASE_LIBRARY.with_name("0654-m25-paper12-rerun")
REVIEW = BASE_REVIEW.with_name("0654-m25-paper12-rerun")
MARK_SCHEME = "0654_m25_ms_12"


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def only_marker(line_ids, lines, label):
    return [
        number for number in line_ids
        if re.fullmatch(rf"\s*{re.escape(label)}[.)]?\s*", lines[str(number)]["text"])
    ]


def fresh_results(spec):
    results = []
    for pages in target_batches(spec):
        result = load(WORK / STEM / f"codex-{pages[0]:03}-{pages[-1]:03}.json")
        if (result["profile"] != PROFILE or result["source_sha256"] != spec["sha256"]
                or tuple(result["target_pages"]) != pages):
            raise ValueError(f"Stale or unexpected Codex response for pages {pages}.")
        equation_choices = {
            (record["page"], record["question"], record["choice"])
            for record in result["records"] if record["kind"] == "equation" and record["choice"]
        }
        records = []
        for record in result["records"]:
            if record["page"] in EXCLUDED or record["kind"] == "paper_resource":
                raise ValueError("An excluded or reference-only page entered the question extraction.")
            key = record["page"], record["question"], record["choice"]
            if record["kind"] == "choice" and key in equation_choices:
                lines = spec["pages"][str(record["page"])]["lines"]
                marker_ids = only_marker(record["lines"], lines, record["choice"])
                if marker_ids:
                    record = {**record, "lines": marker_ids, "text": None, "bbox": None}
            records.append(record)
        results.append({**result, "records": records})
    return results


def build_database(spec, results):
    ms_spec = load(BASE_WORK / MARK_SCHEME / "evidence.json")
    ms_result = load(BASE_WORK / MARK_SCHEME / "codex-001-003.json")
    if ms_spec["sha256"] != ms_result["source_sha256"]:
        raise ValueError("The existing mark-scheme result does not match its source.")
    if DATABASE.exists():
        raise FileExistsError(f"{DATABASE.name} already exists. Use --render-only to preserve review decisions.")
    DATABASE.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix="paper12-build-", dir=DATABASE.parent) as tmp:
        draft = Path(tmp) / DATABASE.name
        with closing(sqlite3.connect(draft)) as conn, conn:
            conn.executescript(SCHEMA.read_text(encoding="utf-8") + SUPPORT_SCHEMA)
            bench = Benchmark(conn, LIBRARY, REVIEW, WORK)
            bench.register({STEM: spec, MARK_SCHEME: ms_spec})
            grouped = bench.paper(STEM, spec, results, [])
            bench.work = BASE_WORK
            bench.scheme(MARK_SCHEME, ms_spec, [ms_result], [])
            bench.verify_paper(STEM, spec, grouped)
            expected = set(map(str, range(1, 41)))
            found = set(grouped)
            if found != expected:
                raise ValueError(f"Question coverage differs from expected (missing={expected - found}, extra={found - expected}).")
            paper_id = bench.paper_ids["12"]
            for question in expected:
                part = bench.question_roots[paper_id, question]
                if bench.choice_keys[part] != set("ABCD"):
                    raise ValueError(f"Question {question} has incomplete choice coverage.")
            summary = bench.paper_summaries[0]
            if summary["linked"] != 40 or summary["scheme_marks"] != 40:
                raise ValueError("The existing mark scheme does not align with all 40 extracted questions.")
            faults = conn.execute("PRAGMA foreign_key_check").fetchall()
            if faults:
                raise ValueError(f"Database contains invalid source references: {faults}.")
        store_math(database=draft, library=LIBRARY, work=WORK)
        draft.replace(DATABASE)


def store_figure_components(conn, document_id, components):
    schema = SCHEMA.read_text(encoding="utf-8")
    start = schema.index("CREATE TABLE figure_component (")
    end = schema.index(") STRICT;", start) + len(") STRICT;")
    conn.execute(schema[start:end].replace("CREATE TABLE ", "CREATE TABLE IF NOT EXISTS ", 1))
    bench = Benchmark(conn, LIBRARY, REVIEW, WORK)
    with conn:
        conn.execute(
            """DELETE FROM figure_component WHERE figure_block_id IN (
                SELECT cb.id FROM content_block cb JOIN question_part qp ON qp.id=cb.part_id
                JOIN question_revision qr ON qr.id=qp.revision_id
                JOIN extraction_run er ON er.id=qr.extraction_run_id WHERE er.document_id=?
            )""", (document_id,),
        )
        positions = Counter()
        for piece in components:
            coords = (document_id, piece.page_index, *piece.bbox)
            region = conn.execute(
                """SELECT id FROM source_region
                   WHERE document_id=? AND page_index=? AND x0=? AND y0=? AND x1=? AND y1=?
                   ORDER BY id LIMIT 1""", coords,
            ).fetchone()
            region_id = region[0] if region else conn.execute(
                """INSERT INTO source_region(document_id,page_index,x0,y0,x1,y1)
                   VALUES (?,?,?,?,?,?)""", coords,
            ).lastrowid
            asset = None
            if piece.data is not None:
                digest = hashlib.sha256(piece.data).hexdigest()
                filename = f"{digest}.{piece.extension}"
                mime = mimetypes.guess_type(filename)[0] or "application/octet-stream"
                asset = bench.file_bytes("assets/figure-components/" + filename, piece.data, mime)
            conn.execute(
                """INSERT INTO figure_component
                   (figure_block_id,position,kind,source_region_id,asset_file_id,label_block_id)
                   VALUES (?,?,?,?,?,?)""",
                (piece.figure_block_id, positions[piece.figure_block_id], piece.kind,
                 region_id, asset, piece.label_block_id),
            )
            positions[piece.figure_block_id] += 1
        if conn.execute("PRAGMA foreign_key_check").fetchall():
            raise ValueError("Figure components failed the database integrity check.")


def write_index(conn, stats):
    count = conn.execute("SELECT count(*) FROM question").fetchone()[0]
    marks = conn.execute("SELECT sum(maximum_marks) FROM mark_entry").fetchone()[0]
    findings = conn.execute("SELECT count(*) FROM benchmark_finding").fetchone()[0]
    math = conn.execute("SELECT count(*) FROM content_math").fetchone()[0]
    path = REVIEW / "index.html"
    path.write_text(f"""<!doctype html><html lang="en"><meta charset="utf-8">
<title>Paper 12 reference rerun</title>
<style>body{{max-width:46rem;margin:3rem auto;padding:0 1rem;color:#172133;font:16px/1.55 system-ui}}
a{{color:#1240ac}}li{{margin-bottom:.45rem}}</style>
<h1>0654 Paper 12 · March 2025</h1>
<p>Fresh AI extraction for human review. The 13 question pages were processed.
Cover material, recurring page boilerplate, publication notes and the periodic table were left out of the stored question extraction.</p>
<ul>
<li><a href="{STEM}-review.pdf">Open the direct PDF overlay</a></li>
<li><a href="paper-12.html">Inspect the questions and linked marking</a></li>
<li><a href="{MARK_SCHEME}-review.pdf">Open the existing mark-scheme overlay</a></li>
</ul>
<p>{count} questions · {marks} marks in the existing answer key ·
{stats.get("replayed_figures", 0)} stored figure replays · {math} LaTeX expressions ·
{findings} automatic findings. Question and marking approval remain with the reviewer.</p>
<p>Orange-toned vectors and purple-toned rasters come from stored figure replays.
Grey artwork is the source reference. Figure labels are red, choices are purple, and question text is blue.
The orange outline marks the figure boundary.</p>
</html>""", encoding="utf-8")


def capture_figure_sources(source, painted):
    """Register raster and label components assigned to figures for a fresh database."""
    with pymupdf.open(source) as pdf:
        for number, items in painted.items():
            figures = [item for item in items if item.kind in FIGURES]
            if not figures:
                continue
            images = [block for block in pdf[number].get_text("dict")["blocks"] if block["type"] == 1]
            for figure in figures:
                for image in images:
                    if pymupdf.Rect(figure.box).contains(image["bbox"]):
                        data, ext = image["image"], image["ext"]
                        if image.get("mask"):
                            bitmap = pymupdf.Pixmap(data)
                            if bitmap.alpha:
                                bitmap = pymupdf.Pixmap(bitmap, 0)
                            data = pymupdf.Pixmap(bitmap, pymupdf.Pixmap(image["mask"])).tobytes("png")
                            ext = "png"
                        yield FigurePiece(figure.block_id, number, "raster", tuple(image["bbox"]), data, ext)
            labelled = figure_labels(items)
            for item in items:
                if item.block_id in labelled:
                    yield FigurePiece(labelled[item.block_id], number, "label", item.box, label_block_id=item.block_id)


def link_choice_callouts(conn, painted):
    """Persist one figure-label link for a glyph that also represents an option."""
    with conn:
        for items in painted.values():
            owners = figure_labels(items)
            for item in items:
                owner = owners.get(item.block_id)
                if owner is None or not item.choice or item.text.strip().rstrip(".)") != item.choice:
                    continue
                source = conn.execute(
                    """SELECT sr.id FROM block_source bs JOIN source_region sr ON sr.id=bs.region_id
                       WHERE bs.block_id=? AND sr.x0=? AND sr.y0=? AND sr.x1=? AND sr.y1=?""",
                    (item.block_id, *item.box),
                ).fetchone()
                if source is None:
                    continue
                recorded = conn.execute(
                    """SELECT 1 FROM figure_component fc
                       JOIN source_region prior ON prior.id=fc.source_region_id
                       JOIN source_region loc ON loc.id=?
                       WHERE fc.figure_block_id=? AND fc.kind='label'
                         AND prior.document_id=loc.document_id AND prior.page_index=loc.page_index
                         AND prior.x0=loc.x0 AND prior.y0=loc.y0 AND prior.x1=loc.x1 AND prior.y1=loc.y1""",
                    (source[0], owner),
                ).fetchone()
                if recorded is None:
                    conn.execute(
                        """INSERT INTO figure_component
                           (figure_block_id,position,kind,source_region_id,label_block_id)
                           SELECT ?,coalesce(max(position)+1,0),'label',?,?
                           FROM figure_component WHERE figure_block_id=?""",
                        (owner, source[0], item.block_id, owner),
                    )


def render_reference(spec):
    with closing(sqlite3.connect(DATABASE)) as conn:
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys=ON")
        question_paper = conn.execute(
            """SELECT d.id,lf.relative_path FROM document d
               JOIN local_file lf ON lf.id=d.file_id WHERE original_filename=?""", (STEM + ".pdf",),
        ).fetchone()
        destination = REVIEW / f"{STEM}-review.pdf"
        source = LIBRARY / question_paper["relative_path"]
        document_id = question_paper["id"]
        fonts = OverlayFonts()
        painted = rows_for_document(conn, document_id)
        recorded = conn.execute(
            """SELECT 1 FROM figure_component fc JOIN source_region sr ON sr.id=fc.source_region_id
               WHERE sr.document_id=? LIMIT 1""", (document_id,),
        ).fetchone()
        if recorded is None:
            store_figure_components(conn, document_id, capture_figure_sources(source, painted))
        link_choice_callouts(conn, painted)
        replays = update_replays(conn, document_id, source, painted, VISUALS, LIBRARY, REVIEW)
        stats = render_document(
            source, destination, spec["pages"], painted,
            part_labels(conn, document_id), mcq_numbers(conn, document_id), [], fonts,
            library=LIBRARY, stored_replays=replays,
        )
        shutil.copyfile(BASE_REVIEW / "overlaid" / f"{MARK_SCHEME}-overlay.pdf",
                        REVIEW / f"{MARK_SCHEME}-review.pdf")
        paper = conn.execute("SELECT paper_id FROM paper_document WHERE document_id=?", (document_id,)).fetchone()[0]
        question_details(conn, paper, "12", LIBRARY, REVIEW)
        write_index(conn, stats)
        print(json.dumps(stats, sort_keys=True))
        print("Review:", REVIEW / "index.html")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--render-only", action="store_true")
    args = parser.parse_args()
    REVIEW.mkdir(parents=True, exist_ok=True)
    spec = load(WORK / STEM / "evidence.json")
    if not args.render_only:
        build_database(spec, fresh_results(spec))
    render_reference(spec)


if __name__ == "__main__":
    main()
