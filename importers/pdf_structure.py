"""Read PDF semantic evidence without changing the source or inferring roles.

Graphics-state groups are not semantic groups. Only explicit marked content and
the structure tree are interpreted here; untagged content stays unknown.
"""
from collections import defaultdict
from io import BytesIO

import pymupdf
from pdfminer.converter import PDFPageAggregator
from pdfminer.pdfdocument import PDFDocument
from pdfminer.pdfinterp import PDFPageInterpreter, PDFResourceManager
from pdfminer.pdfpage import PDFPage
from pdfminer.pdfparser import PDFParser
from pdfminer.pdftypes import PDFObjRef, resolve1
from pdfminer.psparser import PSLiteral, PSException, literal_name


def visible_drawings(page):
    """Exclude paths whose PDF clipping bounds prove they cannot paint the page."""
    invisible = set()
    clips = {}
    for path in page.get_drawings(extended=True):
        level = path.get("level", 0)
        clips = {depth: rect for depth, rect in clips.items() if depth < level}
        if path["type"] == "clip":
            clips[level] = pymupdf.Rect(path["scissor"])
            continue
        if "seqno" not in path or "rect" not in path or not clips:
            continue
        rect = pymupdf.Rect(path["rect"])
        # Straight strokes can have zero area even though their paint is visible.
        pad = max((path.get("width") or 0) / 2, .01)
        rect += (-pad, -pad, pad, pad)
        if any(clip.is_empty or not rect.intersects(clip) for clip in clips.values()):
            invisible.add(path["seqno"])
    return [path for path in page.get_drawings() if path.get("seqno") not in invisible]


def name(value):
    value = resolve1(value)
    return literal_name(value) if isinstance(value, PSLiteral) else None


class MarkedInterpreter(PDFPageInterpreter):
    def do_BDC(self, tag, props):
        if isinstance(props, PSLiteral):
            props = resolve1(self.resources.get("Properties", {})).get(literal_name(props), {})
        super().do_BDC(tag, resolve1(props))


class MarkedCharacters(PDFPageAggregator):
    def __init__(self, manager, page, memberships):
        super().__init__(manager)
        self.page = page
        self.memberships = memberships
        self.tags = []
        self.figures = []
        self.characters = defaultdict(list)
        self.valid = True
        self.transform = page.transformation_matrix
        if page.rotation:
            # MuPDF's matrix for rotated, cropped pages omits the crop offset.
            # Text extraction still returns unrotated crop-relative positions.
            crop, media = page.cropbox, page.mediabox
            scale = (page.rect.height if page.rotation in (90, 270) else page.rect.width) / crop.width
            self.transform = pymupdf.Matrix(scale, 0, 0, -scale,
                                             -crop.x0 * scale, (media.y1 - crop.y0) * scale)

    def begin_tag(self, tag, props=None):
        props = resolve1(props)
        props = props if isinstance(props, dict) else {}
        info = {"tag": name(tag)}
        if type(props.get("MCID")) is int:
            info["mcid"] = props["MCID"]
            # MCIDs inside Forms have their own namespace. Do not confuse them
            # with page MCIDs until Form StructParents is supported.
            if not self.figures:
                info["ancestors"] = self.memberships.get(props["MCID"], [])
        if name(tag) == "Artifact" and name(props.get("Type")) == "Pagination":
            subtype = name(props.get("Subtype"))
            if subtype in {"Header", "Footer"}:
                info["pagination"] = subtype.lower()
        self.tags.append(info)

    def end_tag(self):
        if self.tags:
            self.tags.pop()
        else:
            self.valid = False

    def begin_figure(self, *args):
        self.figures.append(list(self.tags))
        super().begin_figure(*args)

    def end_figure(self, *args):
        inherited = self.figures.pop()
        if self.tags != inherited:
            self.valid = False
        self.tags = inherited
        super().end_figure(*args)

    def render_char(self, *args, **kwargs):
        advance = super().render_char(*args, **kwargs)
        char = self.cur_item._objs[-1]
        # pdfminer page CTM removes the MediaBox offset. MuPDF exposes native,
        # unrotated coordinates relative to the CropBox.
        x, y = char.matrix[4:]
        box = self.page.mediabox
        point = pymupdf.Point(x + box.x0, y + box.y0) * self.transform
        key = round(point.x, 1), round(point.y, 1)
        self.characters[key].append((char.get_text(), [dict(tag) for tag in self.tags]))
        return advance


class DocumentStructure:
    def __init__(self, pdf):
        self.stream = BytesIO(pdf.tobytes())
        self.document = PDFDocument(PDFParser(self.stream))
        self.pages = list(PDFPage.create_pages(self.document))
        self.manager = PDFResourceManager()
        self.nodes = {}
        self.memberships = defaultdict(dict)
        root = resolve1(self.document.catalog.get("StructTreeRoot", {}))
        self.roles = resolve1(root.get("RoleMap", {})) if isinstance(root, dict) else {}
        if isinstance(root, dict):
            self._walk(root.get("K", []), [], None, set())

    def _walk(self, value, ancestors, page_id, active):
        reference = value.objid if isinstance(value, PDFObjRef) else None
        if reference is not None and reference in active:
            return
        active = active | {reference} if reference is not None else active
        value = resolve1(value)
        if isinstance(value, list):
            for child in value:
                self._walk(child, ancestors, page_id, active)
        elif type(value) is int:
            if page_id is not None:
                # Duplicate MCIDs are ambiguous, not permission to drop content.
                mapping = self.memberships[page_id]
                mapping[value] = ancestors if value not in mapping else []
        elif isinstance(value, dict):
            pg = value.get("Pg")
            page_id = pg.objid if isinstance(pg, PDFObjRef) else page_id
            role = name(value.get("S"))
            if role:
                original, seen = role, set()
                while role in self.roles and role not in seen:
                    seen.add(role)
                    role = name(self.roles[role]) or role
                node_id = str(reference) if reference is not None else "inline-" + str(len(self.nodes))
                self.nodes[node_id] = {"id": node_id, "role": role, "source_role": original,
                                       "parent": ancestors[-1] if ancestors else None,
                                       "order": len(self.nodes)}
                ancestors = [*ancestors, node_id]
            if name(value.get("Type")) == "MCR":
                if "Stm" not in value:
                    self._walk(value.get("MCID"), ancestors, page_id, active)
            else:
                self._walk(value.get("K", []), ancestors, page_id, active)

    def page(self, page):
        native = self.pages[page.number]
        rotation = native.rotate
        native.rotate = 0
        device = MarkedCharacters(self.manager, page, self.memberships.get(native.pageid, {}))
        try:
            MarkedInterpreter(self.manager, device).process_page(native)
        finally:
            native.rotate = rotation
        if device.tags or not device.valid:
            return {}, {}, "unbalanced_marked_content"
        used = {node for items in device.characters.values() for _, tags in items
                for tag in tags for node in tag.get("ancestors", [])}
        return device.characters, {node: self.nodes[node] for node in sorted(used)}, None


def annotate(page, lines):
    """Attach source tags to fully matched spans; never guess unmatched roles."""
    # Avoid parsing untagged PDFs. Form-only tags are uncommon but supported.
    streams = [page.read_contents(), *(page.parent.xref_stream(x[0]) or b"" for x in page.get_xobjects())]
    if not any(b"BDC" in stream or b"BMC" in stream for stream in streams):
        return None
    try:
        pdf = page.parent
        if not hasattr(pdf, "_peep_structure"):
            pdf._peep_structure = DocumentStructure(pdf)
        characters, nodes, issue = pdf._peep_structure.page(page)
        if issue:
            return {"status": "unresolved", "issue": issue}
        raw = page.get_text("rawdict", flags=pymupdf.TEXTFLAGS_RAWDICT & ~pymupdf.TEXT_PRESERVE_IMAGES)
        raw_spans = {(tuple(span["origin"]), span["font"], "".join(c["c"] for c in span["chars"])): span for block in raw["blocks"]
                     for line in block.get("lines", []) for span in line["spans"]}
        for line in lines.values():
            for span in line["spans"]:
                original = raw_spans.get((tuple(span["origin"]), span["font"], span["text"]))
                if original is None:
                    continue
                contexts = []
                for char in original["chars"]:
                    if not char["c"].strip():
                        continue
                    key = tuple(round(v, 1) for v in char["origin"])
                    matches = [tags for text, tags in characters.get(key, []) if text == char["c"]]
                    contexts.append(matches[0] if matches and all(m == matches[0] for m in matches) else [])
                if contexts and all(context == contexts[0] for context in contexts) and contexts[0]:
                    span["pdf_tags"] = contexts[0]
                    pagination = {t["pagination"] for t in contexts[0] if "pagination" in t}
                    if len(pagination) == 1:
                        span["pagination"] = pagination.pop()
        return {"status": "available", "nodes": nodes}
    except (PSException, ValueError, TypeError, KeyError, IndexError, RecursionError, OSError) as exc:
        # Structural hints are optional. A malformed tree must not erase text.
        return {"status": "unresolved", "issue": type(exc).__name__}


def content_lines(lines):
    """Semantic view excluding only explicitly tagged pagination; IDs stay stable."""
    result = {}
    for key, line in lines.items():
        spans = [s for s in line["spans"] if not s.get("pagination")]
        if not any(s["text"].strip() for s in spans):
            continue
        if len(spans) == len(line["spans"]):
            result[key] = line
        else:
            result[key] = {**line, "spans": spans, "text": "".join(s["text"] for s in spans).strip(),
                           "bbox": (min(s["bbox"][0] for s in spans), min(s["bbox"][1] for s in spans),
                                    max(s["bbox"][2] for s in spans), max(s["bbox"][3] for s in spans))}
    return result


def tagged_rows(data):
    """Table/row/cell ownership for completely tagged lines, in tree order.

    No geometric nearest-cell assignment: incomplete or mixed-cell lines leave
    the existing layout fallback in charge.
    """
    nodes = data.get("pdf_structure", {}).get("nodes", {})
    rows = {}
    for key, line in content_lines(data["lines"]).items():
        owners = []
        for span in line["spans"]:
            if not span["text"].strip():
                continue
            path = next((tag["ancestors"] for tag in reversed(span.get("pdf_tags", []))
                         if tag.get("ancestors")), [])
            by_role = {nodes[n]["role"]: n for n in path if n in nodes}
            owners.append((by_role.get("Table"), by_role.get("TR"), by_role.get("TD") or by_role.get("TH")))
        if not owners or not all(o == owners[0] and all(o) for o in owners):
            continue
        table, row, cell = owners[0]
        rows.setdefault((table, row), {}).setdefault(cell, []).append(key)
    return [{"table": table, "row": row,
             "cells": [cells[cell] for cell in sorted(cells, key=lambda n: nodes[n]["order"])]}
            for (table, row), cells in sorted(rows.items(), key=lambda item: nodes[item[0][1]]["order"])]


def answer_table_rows(data):
    """Recognize explicit Question/Answer/Marks cells; otherwise yield nothing."""
    lines = content_lines(data["lines"])
    headers = {}
    for row in tagged_rows(data):
        values = ["\n".join(lines[k]["text"] for k in cell).strip() for cell in row["cells"]]
        names = [v.casefold() for v in values]
        names = ["marks" if n == "mark" else "guidance" if n in {"partial marks", "additional guidance"} else n for n in names]
        if len(names) == len(set(names)) and {"question", "answer", "marks"} <= set(names):
            headers[row["table"]] = names
            continue
        columns = headers.get(row["table"])
        if columns is None or len(values) != len(columns):
            continue
        yield {"values": dict(zip(columns, values)), "line_ids": [k for cell in row["cells"] for k in cell],
               "cells": dict(zip(columns, row["cells"])), "row": row["row"], "table": row["table"]}
