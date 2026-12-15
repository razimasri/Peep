"""SQLite and asset persistence shared by the Cambridge layout extractors."""
from collections import Counter
import hashlib
import json
from pathlib import Path
import re
import pymupdf

from importers.cambridge.layout_common import normalize, union
from local_store import LocalStore
from retained_svg import Raster, capture_region
from importers.extraction_versions import ensure_provenance_schema, snapshot
from importers.text_styles import capture_typography

SCHEMA = Path(__file__).resolve().parents[1] / "schema" / "question_bank.sql"
PIPELINE_BY_IMPORTER = {
    "cambridge-heuristic-mcq": "mcq",
    "cambridge-heuristic-written": "written",
}


class CambridgeStore(LocalStore):
    def __init__(self, conn, library, *, profile_key=None):
        super().__init__(conn, library)
        self.parts = {}
        self.choices = {}
        self.issues = []
        if profile_key is not None:
            self.profile_key = profile_key


    def region(self, document, page, box):
        rounded = [round(value, 3) for value in box]
        return self.insert("source_region", document_id=document, page_index=page,
                           **dict(zip(("x0", "y0", "x1", "y1"), rounded)))

    def asset(self, prefix, blob, extension, media_type):
        digest = hashlib.sha256(blob).hexdigest()
        return self.file_bytes(f"assets/{prefix}/{digest}.{extension}", blob, media_type)

    def register(self, path, kind, paper, metadata, evidence, *, pipeline=None):
        pipeline = pipeline or ("mark_scheme" if kind == "mark_scheme" else PIPELINE_BY_IMPORTER[self.importer_name])
        ensure_provenance_schema(self.conn)
        blob = path.read_bytes()
        file_id = self.source_file(metadata, blob)
        structure = [{"page_index": index, **data["pdf_structure"],
                      "tagged_lines": {k: line for k, line in data["lines"].items()
                                       if any("pdf_tags" in s for s in line["spans"])}}
                     for index, data in enumerate(evidence) if "pdf_structure" in data]
        stored_metadata = {**metadata, "pdf_structure": structure} if structure else metadata
        document = self.insert("document", file_id=file_id, kind=kind, original_filename=path.name,
                               metadata_json=json.dumps(stored_metadata))
        if paper is not None:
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
            "extraction_run", document_id=document, importer_name=self.importer_name, importer_version=self.version,
            profile_key=self.profile_key, profile_version=self.version, state="started",
            components_json=json.dumps(snapshot(pipeline)),
        )

    def finish(self, run):
        self.conn.execute("UPDATE extraction_run SET state=?, diagnostics_json=? WHERE id=?",
                          ("needs_review" if self.issues else "succeeded", json.dumps(self.issues), run))
        self.issues.clear()

    def store_blocks(self, part, document, page, native, lines, layout, math, *,
                     question=None, markers=None, positions=None):
        if positions is None:
            positions = Counter()
        stored = {}
        for block in layout:
            ids = block.lines
            text, formulas = math.get(id(block), ("\n".join(normalize(lines[n]) for n in ids), []))
            payload = {"source_text": "\n".join(lines[n]["text"] for n in ids), "line_ids": ids,
                       "source_page": page + 1}
            payload['source_spans'], payload['typography'] = capture_typography(
                [(n, lines[n]) for n in ids], text, formulas, prose=block.kind == 'text')
            if markers and block.choice and ids and markers[block.choice][0] == ids[0]:
                payload["choice_marker"] = True
            if block.cells is not None:
                payload["cells"] = block.cells
            if block.header_rows is not None:
                payload["header_rows"] = block.header_rows
            if block.math_layout:
                payload["math_layout"] = block.math_layout
            if block.response_shape:
                payload["response_shape"] = block.response_shape
            region = self.region(document, page, block.box)
            choice = self.choices.get((question, block.choice))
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
            if block.kind in {"table", "figure", "graph", "matching"}:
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
            # Text-dict bounds can describe a clipped image, whereas SVG uses
            # the full transformed unit square. Keep both source geometries.
            transform = image.get("transform")
            paint_box = tuple(pymupdf.Rect(0, 0, 1, 1) * pymupdf.Matrix(transform)) if transform else None
            rasters.append(Raster(tuple(image["bbox"]), blob, media, paint_box))
        svg, paints = capture_region(native, block.box, rasters, block.excluded_paints)
        if svg is None:
            return
        asset = self.asset("figures", svg, "svg", "image/svg+xml")
        self.insert("figure_replay", figure_block_id=block_id, source_region_id=region,
                    asset_file_id=asset, paint_manifest_json=json.dumps(paints))
        self.conn.execute("UPDATE content_block SET asset_file_id=? WHERE id=?", (asset, block_id))
        artwork_position = 0
        if any(paint["kind"] == "vector" for paint in paints):
            if any(paint["kind"] == "raster" for paint in paints):
                vectors, _ = capture_region(native, block.box, (), block.excluded_paints)
                vector_asset = self.asset("vectors", vectors, "svg", "image/svg+xml")
            else:
                vector_asset = asset
            vector_bounds = [paint.get("bounds", block.box) for paint in paints if paint["kind"] == "vector"]
            self.insert("figure_component", figure_block_id=block_id, position=artwork_position, kind="vector",
                        source_region_id=self.region(document, page, union(vector_bounds)), asset_file_id=vector_asset)
            artwork_position += 1
        replayed_rasters = [paint.get("source_bounds", paint["bounds"]) for paint in paints if paint["kind"] == "raster"]
        unreplayed = 0
        for image, raster in zip(block.rasters, rasters, strict=True):
            if not any(max(abs(a - b) for a, b in zip(raster.box, bounds)) < 2 for bounds in replayed_rasters):
                unreplayed += 1
                continue
            raster_asset = self.asset("rasters", raster.data, image["ext"], raster.media_type)
            self.insert("figure_component", figure_block_id=block_id, position=artwork_position, kind="raster",
                        source_region_id=self.region(document, page, raster.box), asset_file_id=raster_asset)
            artwork_position += 1
        if unreplayed:
            self.issues.append({"page": page + 1, "block": block_id,
                                "reason": "raster placements absent from replay", "count": unreplayed})
