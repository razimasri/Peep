"""Read one stored revision as ordered, backend-independent question content."""
from collections import defaultdict
from contextlib import closing
import json
import re
import sqlite3

from question_content import QUESTION_BLOCKS


def _table(payload):
    if not isinstance(payload, dict):
        return None
    cells = payload.get("cells")
    if isinstance(cells, list) and all(isinstance(row, list) for row in cells):
        return {"cells": cells, "header_rows": payload.get("header_rows")}
    # Early reference imports stored their row matrix inside model_detail.
    detail = payload.get("model_detail")
    if not isinstance(detail, str):
        return None
    if detail.startswith("Columns:") and "|" in detail:
        header, *rows = [line.split("|") for line in detail.removeprefix("Columns:").splitlines()]
        detail = {"headers": header, "rows": rows}
    else:
        try:
            detail = json.loads(detail)
        except ValueError:
            return None
    rows = detail.get("rows") if isinstance(detail, dict) else detail
    if not isinstance(rows, list) or not all(isinstance(row, list) for row in rows):
        return None
    table = {"cells": rows, "header_rows": None}
    if isinstance(detail, dict):
        header = detail.get("headers", detail.get("columns"))
        if isinstance(header, list):
            table["cells"] = [header, *rows]
            table["header_rows"] = [[
                {"column": index, "colspan": 1, "rowspan": 1, "text": text}
                for index, text in enumerate(header)
            ]]
        for key in ("blank_cells", "response_cells"):
            if key in detail:
                table[key] = detail[key]
    return table


def _runs(block_id, text, formulas, *, prose):
    """Slice canonical offsets before treating source line endings as soft breaks."""
    runs = []

    def append_text(value):
        if value:
            if prose:
                paragraphs = re.split(r"\n[ \t]*\n", value.replace("\r\n", "\n"))
                value = "\n\n".join(paragraph.replace("\n", " ") for paragraph in paragraphs)
            runs.append({"text": value})

    position = 0
    for start, end, latex in formulas:
        if not position <= start < end <= len(text):
            raise ValueError(f"Invalid or overlapping math span {start}:{end} in block {block_id}")
        append_text(text[position:start])
        runs.append({"latex": latex})
        position = end
    append_text(text[position:])
    return runs


def _read_revision(cur, revision_id):
    revision = cur.execute(
        """SELECT q.id, q.printed_label, r.review_state FROM question_revision r
           JOIN question q ON q.id=r.question_id WHERE r.id=?""", (revision_id,),
    ).fetchone()
    if revision is None:
        raise KeyError(f"Unknown question revision {revision_id}")
    question_id, label, state = revision
    question = {"id": question_id, "revision_id": revision_id, "label": label, "review_state": state, "parts": []}

    parts = {}
    parents = {}
    choices = {}
    for part_id, parent_id, path, label, marks, response in cur.execute(
        """SELECT id, parent_id, part_path, printed_label, maximum_marks, response_kind
           FROM question_part WHERE revision_id=? ORDER BY parent_id, position, id""", (revision_id,),
    ):
        parts[part_id] = {"id": part_id, "path": path, "label": label, "marks": marks,
                          "response_kind": response, "blocks": [], "choices": [], "parts": []}
        parents[part_id] = parent_id
    for part_id, parent_id in parents.items():
        parent = question if parent_id is None else parts[parent_id]
        parent["parts"].append(parts[part_id])

    for choice_id, part_id, label in cur.execute(
        """SELECT c.id, c.part_id, c.label FROM question_choice c JOIN question_part p ON p.id=c.part_id
           WHERE p.revision_id=? ORDER BY c.part_id, c.position""", (revision_id,),
    ):
        choice = {"id": choice_id, "label": label, "blocks": []}
        choices[choice_id] = choice
        parts[part_id]["choices"].append(choice)

    tables = {row[0] for row in cur.execute(
        "SELECT name FROM sqlite_schema WHERE type='table' AND name IN ('content_math','figure_component')"
    )}
    formulas = defaultdict(list)
    if "content_math" in tables:
        for block_id, start, end, latex in cur.execute(
            """SELECT m.block_id, m.char_start, m.char_end, m.latex FROM content_math m
               JOIN content_block b ON b.id=m.block_id JOIN question_part p ON p.id=b.part_id
               WHERE p.revision_id=? ORDER BY m.block_id, m.char_start""", (revision_id,),
        ):
            formulas[block_id].append((start, end, latex))

    components = defaultdict(list)
    if "figure_component" in tables:
        for owner, kind, label_id, path, media, document, page, x0, y0, x1, y1 in cur.execute(
            """SELECT fc.figure_block_id, fc.kind, fc.label_block_id, f.relative_path, f.media_type, sr.document_id, sr.page_index, sr.x0, sr.y0, sr.x1, sr.y1
               FROM figure_component fc JOIN source_region sr ON sr.id=fc.source_region_id JOIN content_block b ON b.id=fc.figure_block_id
               JOIN question_part p ON p.id=b.part_id LEFT JOIN local_file f ON f.id=fc.asset_file_id
               WHERE p.revision_id=? ORDER BY fc.figure_block_id, fc.position""", (revision_id,),
        ):
            component = {"kind": kind, "region": {"document": document, "page": page, "box": [x0, y0, x1, y1]}}
            if label_id is not None:
                component["block_id"] = label_id
            if path is not None:
                component["asset"] = {"path": path, "media_type": media}
            components[owner].append(component)

    label_ids = {c["block_id"] for group in components.values() for c in group if "block_id" in c}
    regions = defaultdict(list)
    for bid, document, page, x0, y0, x1, y1 in cur.execute(
        """SELECT bs.block_id,sr.document_id,sr.page_index,sr.x0,sr.y0,sr.x1,sr.y1
           FROM block_source bs JOIN source_region sr ON sr.id=bs.region_id
           JOIN content_block b ON b.id=bs.block_id JOIN question_part p ON p.id=b.part_id
           WHERE p.revision_id=? ORDER BY bs.position""", (revision_id,),
    ):
        regions[bid].append({"document": document, "page": page, "box": [x0,y0,x1,y1]})

    for row in cur.execute(
        f"WITH blocks AS ({QUESTION_BLOCKS}) SELECT * FROM blocks WHERE revision_id=? ORDER BY part_id, choice_id, position",
        (revision_id,),
    ):
        block_id, kind = row["block_id"], row["kind"]
        block = {"id": block_id, "kind": kind,
                 "runs": _runs(block_id, row["plain_text"] or "", formulas[block_id], prose=kind == "text")}
        if isinstance(typography := json.loads(row["payload_json"]).get("typography"), list):
            block["typography"] = typography
        if block_id in label_ids and isinstance(spans := json.loads(row["payload_json"]).get("source_spans"), list):
            block["source_spans"] = spans
        if kind == "response_space":
            block["response_shape"] = json.loads(row["payload_json"]).get("response_shape")
        if kind == "table" and (table := _table(json.loads(row["payload_json"]))) is not None:
            block["table"] = table
        if row["relative_path"] is not None:
            block["asset"] = {"path": row["relative_path"], "media_type": row["media_type"]}
        if block_id in label_ids:
            block["spatial_runs"] = _runs(block_id, row["plain_text"] or "", formulas[block_id], prose=False)
        if regions[block_id]:
            block["regions"] = regions[block_id]
        if block_id in components:
            block["components"] = components[block_id]
        owner = parts[row["part_id"]] if row["choice_id"] is None else choices[row["choice_id"]]
        owner["blocks"].append(block)
    return question


def read_question_revision(connection: sqlite3.Connection, revision_id: int) -> dict:
    """Read a consistent revision, including drafts selected explicitly by the caller."""
    with closing(connection.cursor()) as cur:
        cur.row_factory = sqlite3.Row
        cur.execute("SAVEPOINT presentation_read")
        try:
            return _read_revision(cur, revision_id)
        finally:
            cur.execute("RELEASE presentation_read")
