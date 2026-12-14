"""Persist the selected Figure artwork before the Paper 12 debugger replays it."""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
import hashlib
import json

import pymupdf

from assemble_0654_m25 import Benchmark, SCHEMA
from pdf_vectors import vector_page
from retained_svg import Raster, capture_region


@dataclass(frozen=True)
class Replay:
    asset: str
    paints: list
    data: bytes | None = None


def update_replays(conn, document_id, original_source, painted, kinds, library, review):
    source = SCHEMA.read_text(encoding="utf-8")
    start = source.index("CREATE TABLE figure_replay (")
    end = source.index(") STRICT;", start) + len(") STRICT;")
    conn.execute(source[start:end].replace("CREATE TABLE ", "CREATE TABLE IF NOT EXISTS ", 1))
    rasters = defaultdict(list)
    for row in conn.execute(
        """SELECT fc.figure_block_id,sr.x0,sr.y0,sr.x1,sr.y1,lf.relative_path,lf.media_type,content.content
           FROM figure_component fc JOIN source_region sr ON sr.id=fc.source_region_id
           JOIN local_file lf ON lf.id=fc.asset_file_id
           LEFT JOIN file_content content ON content.file_id=lf.id
           WHERE sr.document_id=? AND fc.kind='raster' ORDER BY fc.position""", (document_id,),
    ):
        rasters[row["figure_block_id"]].append(Raster(
            tuple(row[key] for key in ("x0", "y0", "x1", "y1")),
            row["content"] if row["content"] is not None else (library / row["relative_path"]).read_bytes(), row["media_type"],
        ))

    benchmark = Benchmark(conn, library, review)
    with pymupdf.open(original_source) as pdf, conn:
        conn.execute("DELETE FROM figure_replay WHERE source_region_id IN (SELECT id FROM source_region WHERE document_id=?)",
                     (document_id,))
        for number, items in sorted(painted.items()):
            visuals = [item for item in items if item.kind in kinds and item.block_id]
            if not visuals:
                continue
            native = vector_page(pdf[number], include_rasters=True)
            for item in visuals:
                svg, paints = capture_region(native, item.box, rasters[item.block_id])
                if svg is None:
                    continue
                source_region = conn.execute(
                    """SELECT sr.id FROM block_source bs JOIN source_region sr ON sr.id=bs.region_id
                       WHERE bs.block_id=? AND sr.document_id=? AND sr.page_index=? AND
                             sr.x0=? AND sr.y0=? AND sr.x1=? AND sr.y1=?""",
                    (item.block_id, document_id, number, *item.box),
                ).fetchone()
                if source_region is None:
                    raise ValueError(f"Unanchored Figure replay for block {item.block_id}.")
                digest = hashlib.sha256(svg).hexdigest()
                asset = benchmark.file_bytes(f"assets/figure-replays/{digest}.svg", svg, "image/svg+xml")
                conn.execute(
                    """INSERT INTO figure_replay
                       (figure_block_id,source_region_id,asset_file_id,paint_manifest_json) VALUES (?,?,?,?)""",
                    (item.block_id, source_region[0], asset, json.dumps(paints, separators=(",", ":"))),
                )
        if conn.execute("PRAGMA foreign_key_check").fetchall():
            raise ValueError("Stored figure replay failed its foreign-key check.")

    return load_replays(conn, document_id, library, review)


def load_replays(conn, document_id, library, review=None):
    replays = {}
    for row in conn.execute(
        """SELECT fr.figure_block_id,fr.paint_manifest_json,lf.relative_path,content.content,sr.page_index,
                  sr.x0,sr.y0,sr.x1,sr.y1,q.printed_label,cb.kind
           FROM figure_replay fr JOIN source_region sr ON sr.id=fr.source_region_id
           JOIN local_file lf ON lf.id=fr.asset_file_id
           LEFT JOIN file_content content ON content.file_id=lf.id
           JOIN content_block cb ON cb.id=fr.figure_block_id JOIN question_part qp ON qp.id=cb.part_id
           JOIN question_revision qr ON qr.id=qp.revision_id JOIN question q ON q.id=qr.question_id
           WHERE sr.document_id=?""", (document_id,),
    ):
        box = tuple(row[key] for key in ("x0", "y0", "x1", "y1"))
        replay = Replay(row["relative_path"], json.loads(row["paint_manifest_json"]), row["content"])
        key = row["figure_block_id"], row["page_index"], box
        replays[key] = replay
        if review is None:
            continue
        # Export the exact selected SVG for manual review, before the display tint.
        folder = review / "retained-svg"
        folder.mkdir(parents=True, exist_ok=True)
        filename = f"q{row['printed_label'] or 'na'}-{row['kind']}-{row['figure_block_id']}-p{row['page_index']+1}.svg"
        (folder / filename).write_bytes(replay.data if replay.data is not None else (library / replay.asset).read_bytes())
    return replays
