"""Read printed question hierarchy and page content in Cambridge written papers."""
from collections import defaultdict
from dataclasses import dataclass, field
import re

import pymupdf
from svgelements import CubicBezier

from .layout_common import Block, centre, link_scale_notes, normalize, union, within
from importers.pdf_structure import content_lines

QUESTION = re.compile(r"^([1-9]\d?)(?=\s|\(|$)")
PART = re.compile(r"^\s*\(([a-z]{1,4}|\d{1,2})\)\s*")
ROMAN = {"i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"}
MARK = re.compile(r"\[\s*(?:(Total)\s*:\s*)?(\d{1,2})\s*\]\s*$", re.I)
DOTS = re.compile(r"(?:[.\u2026]\s*){5,}")
FIGURE_CAPTION = re.compile(r"^Fig(?:ure)?\.?\s+\d+(?:\.\d+)+$", re.I)
SUPPLY_LABEL = re.compile(r"\d+(?:\.\d+)?\s*[kmuµ]?V\s+(?:a\.c\.|d\.c\.)", re.I)
MATCH_REQUEST = re.compile(r"\b(?:draw (?:one )?lines? from each|match each)\b", re.I)
PAGE_LIMIT = 788
EXAMINER_HEADING = re.compile(r"\bFor\s+Examiner['’]s\s+Use\b\s*:?", re.I)
COPYRIGHT_FOOTER = re.compile(r"^(?:Copyright\s+Acknowledg(?:e)?ments\s*:?$|Permission to reproduce items\b)", re.I)


@dataclass
class Part:
    question: str
    path: str
    marks: int | None = None
    printed_at: list = field(default_factory=list)
    blocks: dict = field(default_factory=lambda: defaultdict(list))
    text_overrides: dict = field(default_factory=dict)
    formulas: dict = field(default_factory=dict)
    choices: tuple = ()

    def discard_removed_content(self):
        """Retire identity keys before artwork can reuse a consumed block's ID."""
        live = {id(block) for page in self.blocks.values() for block in page}
        for mapping in (self.text_overrides, self.formulas):
            for key in mapping.keys() - live:
                del mapping[key]


def reference_page(data):
    lines = [line["text"] for line in data["lines"].values()]
    for line in lines:
        title = line.strip()
        if re.search(r"^(?:the )?periodic table(?: of (?:the )?elements)?$", title, re.I) and len(lines) > 100:
            return "periodic_table", title
        if re.match(r"^notes for use in qualitative analysis\b", title, re.I):
            return "qualitative_analysis", title
    return None


def body_line(line):
    text = line["text"].strip()
    box = line["bbox"]
    return (bool(text) and not re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", text)
            and 48 <= box[1] < PAGE_LIMIT and box[2] > 44 and box[0] < 553
            and not EXAMINER_HEADING.fullmatch(text)
            and not re.match(r"^(?:BLANK PAGE$|©|UCLES|Permission to reproduce|\[Turn over|"
                             r"Please turn over for Question \d+\.?$|"
                             r"Question \d+ starts on page \d+\.?$|"
                             r"\d{4}/\d{2}/[A-Z]/|[#*]\s*\d{4,})", text, re.I))


def examiner_margin(data, paths):
    for path in paths:
        left, top, right, bottom = path["rect"]
        if left < data["width"] * .8 or right - left > 1 or bottom - top < data["height"] * .7:
            continue
        heading = " ".join(line["text"].strip() for line in data["lines"].values()
                           if line["bbox"][0] > right and top - 2 <= line["bbox"][1] <= top + 45)
        if EXAMINER_HEADING.search(heading):
            return left
    return None


def row_order(entry):
    _, line = entry
    return round(line["bbox"][1] / 3), line["bbox"][0]


def split_examiner_heading(data):
    corner = sorted(
        ((key, line) for key, line in data["lines"].items()
         if line["bbox"][0] >= data["width"] * .8 and line["bbox"][1] <= data["height"] * .2),
        key=row_order,
    )
    for start in range(len(corner)):
        for length in (2, 3):
            group = corner[start:start + length]
            if len(group) == length and group[-1][1]["bbox"][1] - group[0][1]["bbox"][1] <= 45:
                if EXAMINER_HEADING.fullmatch(" ".join(line["text"].strip() for _, line in group)):
                    return {key for key, _ in group}
    return set()


def positioned_text(line, candidates):
    """Keep glyph boxes when a decoded symbol replaces one source character."""
    source = "".join(glyph[0] for glyph in candidates)
    if any("decoded_text" in s for s in line.get("spans", ())):
        decoded = "".join(normalize(line).split())
        if len(decoded) == len(source) and source == "".join(line["text"].split()):
            return decoded
    return source


def glyph_fragment(line, raw, text):
    """Trim printed markers and marks without changing the physical text anchor."""
    characters = raw.get(tuple(line["bbox"]), ())
    token = "".join(text.split())
    if not characters or not token:
        return tuple(line["bbox"])
    candidates = [glyph for glyph in characters if not glyph[0].isspace()]
    value = positioned_text(line, candidates)
    # A rewritten or Unicode-normalised fragment may still use the original line extent.
    at = value.find(token)
    if at < 0:
        return tuple(line["bbox"])
    return union(glyph[1] for glyph in candidates[at:at + len(token)])


def line_blocks(number, line, text, raw, dots_source):
    if not dots_source:
        return [(Block("text", glyph_fragment(line, raw, text), (number,)), text)] if text else []
    candidates = [glyph for glyph in raw.get(tuple(line["bbox"]), ()) if not glyph[0].isspace()]
    glyph_text = positioned_text(line, candidates)
    glyph_cursor = 0

    def fragment_box(fragment):
        nonlocal glyph_cursor
        token = "".join(fragment.split())
        start = glyph_text.find(token, glyph_cursor)
        if start < 0:
            return tuple(line["bbox"])
        glyph_cursor = start + len(token)
        return union(glyph[1] for glyph in candidates[start:glyph_cursor])

    content = []
    cursor = 0
    for dots in DOTS.finditer(text):
        before = text[cursor:dots.start()].strip()
        if before:
            content.append((Block("text", fragment_box(before), (number,)), before))
        end = dots.end()
        matched = dots.group()
        # A final full stop can be printed after a continuous dotted leader.
        # It is sentence punctuation, not part of the answer space.
        detached = re.search(r'(?<=\.)\s+\.(?=\s|$)', matched)
        if detached and re.fullmatch(r'\.{5,}', matched[:detached.start()]):
            end = dots.start() + detached.start()
        span = text[dots.start():end].strip()
        box = fragment_box(span)
        content.append((Block("response_space", box, (number,)), ""))
        cursor = end
    remainder = text[cursor:].strip()
    if remainder:
        content.append((Block("text", fragment_box(remainder), (number,)), remainder))
    return content


class WrittenLayout:
    def __init__(self):
        self.parts = {}
        self.question = None
        self.path = ""
        self.last_question = 0
        self.issues = []

    def part(self, path):
        key = self.question, path
        if key not in self.parts:
            self.parts[key] = Part(*key)
        return self.parts[key]

    def current(self):
        return self.parts.get((self.question, self.path))

    def page(self, number, data, raw, margin=None):
        data = {**data, "lines": content_lines(data["lines"])}
        boundaries = [(48, self.current())]
        heading = split_examiner_heading(data) if margin is None else set()
        footer_top = min((line["bbox"][1] for line in data["lines"].values()
                          if line["bbox"][1] >= data["height"] * .65
                          and COPYRIGHT_FOOTER.match(line["text"].strip())), default=PAGE_LIMIT)
        lines = {key: line for key, line in data["lines"].items()
                 if key not in heading and line["bbox"][1] < footer_top
                 and (margin is None or line["bbox"][0] < margin) and body_line(line)}
        for key, line in sorted(lines.items(), key=row_order):
            raw_text = line["text"]
            text = normalize(line)
            box = tuple(line["bbox"])
            left, top = box[:2]
            root = QUESTION.match(text) if 48 <= left <= 53 else None
            if root and int(root[1]) == self.last_question + 1:
                self.last_question += 1
                self.question = root[1]
                self.path = ""
                text = text[root.end():].lstrip()
                self.part("").printed_at.append((number, glyph_fragment(line, raw, root[1])))
                boundaries.append((top, self.current()))
            elif root and self.question is None:
                continue
            if self.question is None:
                continue
            if left < 105:
                while (part_label := PART.match(text)):
                    label = part_label[1]
                    parent = self.path.split("/")[0]
                    # Roman numerals are indented beneath a lettered part. Inline markers
                    # inherit their parent from the preceding marker on the same line.
                    if label in ROMAN and (label != "i" or left >= 85 or parent == "a" or len(text) < len(normalize(line))):
                        self.path = f"{parent}/{label}" if parent else label
                    elif label.isdigit() and self.path:
                        self.path = self.path.rsplit("/", 1)[0] + "/" + label if self.path.count("/") >= 2 else self.path + "/" + label
                    else:
                        self.path = label
                    self.part(self.path).printed_at.append((number, glyph_fragment(line, raw, f"({label})")))
                    boundaries.append((top, self.current()))
                    text = text[part_label.end():].lstrip()
            mark = MARK.search(text)
            if mark and box[2] >= data["width"] * .86:
                if mark[1]:
                    self.part("").marks = int(mark[2])
                    self.part("").printed_at.append((number, glyph_fragment(line, raw, mark[0])))
                    boundaries.append((top, None))
                    self.question = None
                    self.path = ""
                    continue
                # A printed part can contain several separately scored prompts
                # without another label (for example describe, then explain).
                self.current().marks = (self.current().marks or 0) + int(mark[2])
                self.current().printed_at.append((number, glyph_fragment(line, raw, mark[0])))
                text = text[:mark.start()].rstrip()
            for block, value in line_blocks(key, line, text, raw, bool(DOTS.search(raw_text))):
                self.current().blocks[number].append(block)
                self.current().text_overrides[id(block)] = value
        return boundaries, lines


def gaps(a, b):
    return max(a[0] - b[2], b[0] - a[2], 0), max(a[1] - b[3], b[1] - a[3], 0)


def visual_groups(items):
    groups = []
    for box, payload in sorted(items, key=lambda item: item[0][1]):
        keep = []
        contents = [payload]
        for old, old_contents in groups:
            dx, dy = gaps(box, old)
            if dx <= 20 and dy <= 13:
                box = union((box, old))
                contents.extend(old_contents)
            else:
                keep.append((old, old_contents))
        groups = keep + [(box, contents)]
    return groups


def owned_at(boundaries, y):
    return next((owner for top, owner in reversed(boundaries) if top <= y + 1.5), None)


def figure_windows(part, page_index):
    """A caption below artwork binds multiple panels in the same illustrated area."""
    lower = 48
    preceding = ""
    windows = []
    for block in sorted(part.blocks[page_index], key=lambda item: item.box[1]):
        value = part.text_overrides.get(id(block), "")
        if FIGURE_CAPTION.fullmatch(value):
            kind = "graph" if re.search(r"\b(?:graph|reaction pathway diagram)\b", preceding, re.I) else "figure"
            windows.append((lower, block.box[1], kind))
            lower = block.box[3]
            preceding = ""
        elif (block.kind == "text" and (value.endswith((".", ":")) or len(value) > 75)
              and not SUPPLY_LABEL.fullmatch(value)):
            lower = max(lower, block.box[3])
            preceding = value
    return windows


def leader_labels(blocks, box, leaders):
    labels = []
    for block in blocks:
        left, top, right, bottom = block.box
        height = bottom - top
        for start, end in leaders:
            if not within(box, union(((start.x, start.y, start.x, start.y),
                                      (end.x, end.y, end.x, end.y))), 1):
                continue
            if any(top <= near.y <= bottom and min(abs(near.x - left), abs(near.x - right)) <= height / 2
                   and not left <= far.x <= right for near, far in ((start, end), (end, start))):
                labels.append(block)
                break
    return labels + [block for block in blocks if any(
        abs(block.box[0] - label.box[0]) <= 2
        and 0 <= block.box[1] - label.box[3] <= (label.box[3] - label.box[1]) / 2
        and block.box[2] <= label.box[2] + 2 for label in labels
    )]


def number_line_labels(box, blocks, text):
    """Link a row of regularly spaced numeric ticks directly below thin artwork."""
    left, top, right, bottom = box
    if right - left < 5 * max(bottom - top, 1):
        return []
    candidates = []
    for block in blocks:
        if block.kind != 'text' or block.owner is not None:
            continue
        value = text.get(id(block), '').strip()
        x, _ = centre(block.box)
        height = block.box[3] - block.box[1]
        if (height > 0 and left <= x <= right and 0 <= block.box[1] - bottom <= height
                and re.fullmatch(r'[−+\-]?(?:\d+(?:\.\d*)?|\.\d+)', value)):
            candidates.append(block)
    candidates.sort(key=lambda b: centre(b.box)[0])
    if len(candidates) < 3:
        return []
    height = min(b.box[3] - b.box[1] for b in candidates)
    if max(b.box[1] for b in candidates) - min(b.box[1] for b in candidates) > height * .3:
        return []
    gaps = [centre(b.box)[0] - centre(a.box)[0] for a, b in zip(candidates, candidates[1:])]
    if min(gaps) <= height * .5 or max(gaps) > min(gaps) * 1.3:
        return []
    return candidates


def store_group(part, page_index, box, members, kind, leaders=()):
    # Path extents describe stroke centrelines. Include the outer half of
    # the stroke and antialiasing in the retained viewport.
    x0, y0, x1, y1 = box
    viewport = (x0 - 1, y0 - 1, x1 + 1, y1 + 1)
    owner = Block(kind, viewport, rasters=tuple(image for image in members if image is not None))
    blocks = part.blocks[page_index]
    candidates = []
    for block in blocks:
        value = part.text_overrides.get(id(block), "")
        decision_value = bool(re.fullmatch(
            r'''(?:[\d\s.+*/<>=!()−–-]+|"[^"\r\n]{1,30}"|'[^'\r\n]{1,30}')\s*\?''', value))
        if (block.kind == "text" and len(value) <= 62
                and (not value.endswith(("?", ":")) or decision_value)
                and not FIGURE_CAPTION.fullmatch(value)):
            if within(box, block.box, 4):
                block.owner = owner
            elif block.owner is None and not value.endswith("."):
                candidates.append(block)
    for block in leader_labels(candidates, box, leaders):
        block.owner = owner
    for block in number_line_labels(box, blocks, part.text_overrides):
        block.owner = owner
    # Dimension labels often sit just outside a shape, without leader lines.
    # Require several measurements around the same sizeable figure before
    # treating nearby measurement text as part of it.
    dimensions = []
    for block in blocks:
        value = part.text_overrides.get(id(block), "").strip()
        height = block.box[3] - block.box[1]
        dx, dy = gaps(box, block.box)
        if (block.kind == "text" and (block.owner is None or block.owner is owner)
                and height > 0 and min(x1 - x0, y1 - y0) >= 2 * height
                and dx <= height * 1.5 and dy <= height * 1.5
                and re.fullmatch(r"\d+(?:\.\d+)?\s*(?:mm|cm|m|km|°)", value, re.I)):
            dimensions.append(block)
    if len(dimensions) >= 2:
        for block in dimensions:
            block.owner = owner
    blocks.append(owner)


def path_bounds(path):
    if not any(item[0] == "c" for item in path["items"]):
        return tuple(path["rect"])
    # PDF drawing rectangles include Bézier control points beyond the painted curve.
    boxes = []
    for operator, *points in path["items"]:
        if operator == "c":
            boxes.append(CubicBezier(*(tuple(point) for point in points)).bbox())
        elif operator == "l":
            boxes.append(union([(point.x, point.y, point.x, point.y) for point in points]))
        else:
            return tuple(path["rect"])
    return union(boxes)


def inline_artwork(box, blocks):
    left, _, right, _ = box
    y = centre(box)[1]
    row = [block for block in blocks if block.kind == "text" and block.box[1] <= y <= block.box[3]]
    return (any(0 <= left - block.box[2] <= 5 for block in row)
            and any(0 <= block.box[0] - right <= 5 for block in row))


def raster_answer_lines(images):
    """Join rows of small raster tiles used to print dotted response lines."""
    rows = defaultdict(list)
    for index, image in enumerate(images):
        left, top, right, bottom = image["bbox"]
        if 0 < right - left <= 4 and 0 < bottom - top <= 2.5:
            rows[round(top + bottom)].append((index, image["bbox"]))

    for row in rows.values():
        run = []
        for index, box in sorted(row, key=lambda item: item[1][0]):
            if run:
                previous = run[-1][1]
                width = previous[2] - previous[0]
                if not width * .5 <= box[0] - previous[0] <= width + 1:
                    if len(run) >= 8:
                        yield run
                    run = []
            run.append((index, box))
        if len(run) >= 8:
            yield run


def grid_labels(box, blocks, text):
    """Find scale ticks and adjacent axis titles around a detected graph grid."""
    left, top, right, bottom = box
    candidates = [b for b in blocks if b.kind == "text" and b.owner is None]
    ticks = []
    for block in candidates:
        value = text.get(id(block), "").strip()
        x0, y0, x1, y1 = block.box
        h = y1 - y0
        if not re.fullmatch(r"[−+\-]?(?:\d+(?:\.\d*)?|\.\d+)", value) or h <= 0:
            continue
        x, y = centre(block.box)
        if ((0 <= left - x1 <= h and top - h <= y <= bottom + h)
                or (left - h <= x <= right + h and 0 <= y0 - bottom <= h)):
            ticks.append(block)
    if len(ticks) < 2:
        return []
    labels = list(ticks)
    left_ticks = [b for b in ticks if b.box[2] <= left]
    for block in candidates:
        if block in labels:
            continue
        value = text.get(id(block), "").strip()
        x0, y0, x1, y1 = block.box
        h = y1 - y0
        x, y = centre(block.box)
        if not value or len(value) > 35 or value.endswith(("?", ".", ":")) or h <= 0:
            continue
        left_title = (left_ticks and x1 <= min(t.box[0] for t in left_ticks)
                      and min(t.box[0] for t in left_ticks) - x1 <= 2 * h
                      and abs(y - (top + bottom) / 2) <= 2 * h)
        bottom_title = (left <= x <= right and 0 <= y0 - bottom <= 2 * h)
        if left_title or bottom_title:
            labels.append(block)
    # Axis titles can wrap onto consecutive left-aligned lines.
    pending = list(labels)
    while pending:
        label = pending.pop()
        height = label.box[3] - label.box[1]
        if height <= 0 or label.box[2] > left:
            continue
        for block in candidates:
            value = text.get(id(block), '').strip()
            if (block not in labels and value and len(value) <= 35
                    and not value.endswith(('?', '.', ':'))
                    and abs(block.box[0] - label.box[0]) <= height * .3
                    and 0 < centre(block.box)[1] - centre(label.box)[1] <= height * 1.5
                    and block.box[2] <= left):
                labels.append(block)
                pending.append(block)
    return labels


def coordinate_grid(box, rows, blocks, text):
    """Distinguish a small coordinate grid from a sparse response table."""
    if len(rows) < 3 or max((len(row) for row in rows), default=0) < 3:
        return False
    cells = [cell for row in rows for cell in row]
    if sum(bool(str(cell or '').strip()) for cell in cells) > len(cells) / 2:
        return False
    nearby = []
    for block in blocks:
        if block.kind != 'text' or block.owner is not None:
            continue
        height = block.box[3] - block.box[1]
        dx, dy = gaps(box, block.box)
        if height > 0 and dx <= 2 * height and dy <= 2 * height:
            nearby.append((block, text.get(id(block), '').strip(), height))
    left, top, right, bottom = box
    x_axis = any(value == 'x' and block.box[0] >= right - height
                 and abs(centre(block.box)[1] - bottom) <= 2 * height
                 for block, value, height in nearby)
    y_axis = any(value == 'y' and block.box[3] <= top + height
                 and left <= centre(block.box)[0] <= right
                 for block, value, height in nearby)
    ticks = [value for _, value, _ in nearby if re.fullmatch(r'[−–+\-]?\s*\d+(?:\.\d+)?', value)]
    return x_axis and y_axis and len(ticks) >= 3


def illustrated_grid(table, rows, paths, excluded):
    """Look for painted tiles or geometry that cannot be table rules."""
    if any((value or "").strip() for row in rows for value in row):
        return False
    cells = getattr(table, "cells", ())
    if len(cells) < 2:
        return False
    left, top, right, bottom = table.bbox
    for path in paths:
        if path["seqno"] in excluded:
            continue
        bounds = path_bounds(path)
        if not (left - 1 <= bounds[0] <= bounds[2] <= right + 1
                and top - 1 <= bounds[1] <= bounds[3] <= bottom + 1):
            continue
        for item in path["items"]:
            if item[0] == "qu":
                quad = item[1]
                points = (quad.ul, quad.ur, quad.lr, quad.ll, quad.ul)
            elif item[0] == "l":
                points = item[1:]
            else:
                continue
            if any(min(abs(a.x - b.x), abs(a.y - b.y)) > 1
                   for a, b in zip(points, points[1:])):
                return True
        fill = path.get("fill")
        if not fill or min(fill) >= .99:
            continue
        for cell in cells:
            # Allow for snapped rules and small overlaps at tile edges.
            tolerance = .1 * min(cell[2] - cell[0], cell[3] - cell[1])
            if all(abs(a - b) <= tolerance for a, b in zip(bounds, cell)):
                return True
    return False


def page_artwork(page, plumber_page, boundaries, lines, paths, excluded=(), margin=None):
    parts = {id(part): part for _, part in boundaries if part is not None}
    windows = {key: figure_windows(part, page.number) for key, part in parts.items()}
    tables = []
    for table in plumber_page.find_tables():
        box = tuple(table.bbox)
        if box[1] < 48 or box[3] > PAGE_LIMIT or box[2] - box[0] < 30 or box[3] - box[1] < 16:
            continue
        if margin is not None and box[2] >= margin:
            continue
        part = owned_at(boundaries, centre(box)[1])
        if part is None:
            continue
        rows = table.extract()
        # pdfplumber reads raw characters independently of our span decoder.
        for i, row in enumerate(getattr(table, "rows", ())):
            for j, cell in enumerate(row.cells):
                value = rows[i][j]
                if cell and value and len(value) == 1 and not value.isascii():
                    matches = [normalize(line) for line in lines.values()
                               if line["text"].strip() == value and within(cell, line["bbox"])]
                    if len(matches) == 1:
                        rows[i][j] = matches[0]
        previous = part.blocks[page.number]
        small_graph = coordinate_grid(box, rows, previous, part.text_overrides)
        if any(top <= centre(box)[1] <= bottom for top, bottom, _ in windows[id(part)]):
            continue
        if not small_graph and illustrated_grid(table, rows, paths, excluded):
            tables.append((part, box))
            part.blocks[page.number].append(Block("figure", box))
            continue
        graph = (len(rows) >= 12 and len(rows[0]) >= 12) or small_graph
        grid_box = box
        if graph:
            # The table detector often stops at the last cell while axes and
            # arrows extend beyond it. Include nearby drawing components in a
            # bounded neighbourhood before removing them from later grouping.
            heights = [b.box[3] - b.box[1] for b in previous if b.kind == 'text'
                       and b.box[3] > b.box[1] and max(gaps(box, b.box)) <= 25]
            padding = 2 * min(heights, default=12)
            area = (box[0]-padding, box[1]-padding, box[2]+padding, box[3]+padding)
            nearby_paths = []
            for path in paths:
                if path['seqno'] in excluded:
                    continue
                bounds = path_bounds(path)
                if (owned_at(boundaries, centre(bounds)[1]) is part
                        and area[0] <= bounds[0] <= bounds[2] <= area[2]
                        and area[1] <= bounds[1] <= bounds[3] <= area[3]):
                    nearby_paths.append(bounds)
            if nearby_paths:
                box = union([box, *nearby_paths])
                box = (box[0]-1, box[1]-1, box[2]+1, box[3]+1)
        tables.append((part, box))
        ids = tuple(n for n, line in lines.items() if within(box, line["bbox"]))
        block = Block("graph" if graph else "table", box, ids, cells=None if graph else rows)
        if graph:
            # A grid is artwork, not a semantic table: retain text as separate
            # blocks and link text inside the grid as well as its axis labels.
            block.lines = ()
            labels = [item for item in previous if item.kind == "text" and item.owner is None
                      and within(box, item.box, (item.box[3] - item.box[1]) * .5 if small_graph else 0)]
            labels += [item for item in grid_labels(grid_box, previous, part.text_overrides)
                       if item not in labels]
            for label in labels:
                label.owner = block
            if labels:
                block.box = union([box, *(label.box for label in labels)])
            part.blocks[page.number] = previous + [block]
            continue
        table_has_leaders = not graph and any(
            DOTS.search(cell or "") for row in rows for cell in row
        )
        part.blocks[page.number] = [
            item for item in previous
            if (item.kind == "response_space" and not (
                table_has_leaders and set(item.lines).intersection(ids) and within(box, item.box)
            )) or (item.kind != "response_space" and not set(item.lines).intersection(ids))
        ] + [block]
        part.discard_removed_content()
        part.text_overrides[id(block)] = "\n".join(normalize(lines[n]) for n in ids)

    graphics = defaultdict(list)
    leaders = defaultdict(list)
    for path in paths:
        if path["seqno"] in excluded:
            continue
        box = path_bounds(path)
        # Filter page furniture and isolated dots. A short stroke inside a diagram
        # is retained by the native replay once the diagram's larger region is found.
        if not (43 <= box[0] <= box[2] <= 554 and 48 <= box[1] <= box[3] <= PAGE_LIMIT):
            continue
        if max(box[2] - box[0], box[3] - box[1]) < 3:
            continue
        if any(within(table_box, box, 1) for _, table_box in tables):
            continue
        part = owned_at(boundaries, centre(box)[1])
        if part is not None:
            graphics[id(part)].append((box, None))
            if path["type"] == "s" and len(path["items"]) == 1 and path["items"][0][0] == "l":
                leaders[id(part)].append(path["items"][0][1:])
    if page.get_image_info():
        images = [block for block in page.get_text("dict")["blocks"] if block["type"] == 1]
        answer_tiles = set()
        for run in raster_answer_lines(images):
            box = union(box for _, box in run)
            part = owned_at(boundaries, centre(box)[1])
            if part is not None and box[1] >= 48 and box[3] <= PAGE_LIMIT and (margin is None or box[2] < margin):
                part.blocks[page.number].append(Block("response_space", box, response_shape="dotted"))
                answer_tiles.update(index for index, _ in run)
        for index, image in enumerate(images):
            if index in answer_tiles:
                continue
            box = tuple(image["bbox"])
            # Empty clipped placements paint nothing and cannot define a
            # source region (or a missing-raster diagnostic).
            if box[2] <= box[0] or box[3] <= box[1]:
                continue
            part = owned_at(boundaries, centre(box)[1])
            if (part is not None and box[1] >= 48 and box[3] <= PAGE_LIMIT
                    and (margin is None or box[2] < margin)):
                graphics[id(part)].append((box, image))
    for key, part in parts.items():
        items = graphics[key]
        text = " ".join(part.text_overrides.get(id(block), "") for block in part.blocks[page.number])
        if items and MATCH_REQUEST.search(text):
            box = union(box for box, _ in items)
            headings = [block for block in part.blocks[page.number]
                        if block.kind == "text" and block.owner is None
                        and block.box[3] <= box[1]
                        and box[1] - block.box[3] <= 3 * (block.box[3] - block.box[1])
                        and box[0] <= centre(block.box)[0] <= box[2]
                        and part.text_overrides.get(id(block), "")
                        and not part.text_overrides.get(id(block), "").endswith((".", "?", ":"))]
            if headings:
                box = union([box, *(block.box for block in headings)])
            store_group(part, page.number, box, [member for _, member in items], "matching")
            continue
        for top, bottom, kind in windows[key]:
            panels = [(box, member) for box, member in items if top <= centre(box)[1] <= bottom]
            items = [(box, member) for box, member in items if not top <= centre(box)[1] <= bottom]
            within_window = [block for block in part.blocks[page.number] if block.kind == "text"
                            and top <= centre(block.box)[1] < bottom
                            and len(part.text_overrides.get(id(block), "")) < 50]
            if panels or any(re.fullmatch(r"[A-Z][a-z]?(?:\s+[-–=]\s+[A-Z][a-z]?)+",
                                         part.text_overrides.get(id(block), "")) for block in within_window):
                boxes = [box for box, _ in panels] + [block.box for block in within_window]
                area = union(boxes)
                # Label lines can end just outside the artwork. Preserve dotted
                # blanks in the same caption window at their source positions.
                blanks = [b for b in part.blocks[page.number] if b.kind == "response_space" and b.response_shape != "box"
                          and top <= centre(b.box)[1] < bottom
                          and gaps(area, b.box)[0] <= 5 and gaps(area, b.box)[1] <= 5]
                if blanks:
                    area = union([area, *(b.box for b in blanks)])
                elif panels and len(within_window) == 1 and area[2] - area[0] < 15:
                    # A narrow starter stroke in a completion diagram needs
                    # the writing space between instruction and caption.
                    if (top > 48 and bottom - top > 2 * (area[3] - area[1])
                            and re.search(r"\bcomplete\b", text, re.I)):
                        area = (area[0], top, area[2], bottom)
                store_group(part, page.number, area, [member for _, member in panels], kind)
                for blank in blanks:
                    blank.owner = part.blocks[page.number][-1]
        # A completion exercise can consist of several separate boxes with
        # operators and writing spaces between them. Keep the whole layout.
        blocks = part.blocks[page.number]
        prompts = [b for b in blocks if b.kind == "text" and re.search(
            r"\bcomplete (?:the |this )(?:word equation|diagram)\b", part.text_overrides.get(id(b), ""), re.I)]
        if prompts and items and not any(p is part for p, _ in tables) and not windows[key]:
            start = prompts[-1].box[3]
            panels = [(box, member) for box, member in items if box[1] >= start]
            blanks = [b for b in blocks if b.kind == "response_space" and b.response_shape != "box"
                      and b.box[1] >= start]
            if len(blanks) >= 2 and len(panels) >= 2:
                area = union([box for box, _ in panels] + [b.box for b in blanks])
                labels = [b for b in blocks if b.kind == "text" and b.box[1] >= start
                          and len(part.text_overrides.get(id(b), "")) < 30
                          and area[1] - 40 <= centre(b.box)[1] <= area[3]]
                # Do not bridge a following prompt or a separate prose answer.
                prose = any(b.kind == "text" and area[1] <= centre(b.box)[1] <= area[3]
                            and (len(part.text_overrides.get(id(b), "")) >= 30
                                 or part.text_overrides.get(id(b), "").endswith((".", "?"))) for b in blocks)
                if not prose and any(part.text_overrides.get(id(b)) in {"+", "×", "="} for b in labels):
                    area = union([area, *(b.box for b in labels)])
                    store_group(part, page.number, area, [member for _, member in panels], "figure")
                    for component in blanks + labels:
                        component.owner = blocks[-1]
                    items = [(box, member) for box, member in items if box[1] < start]
        for box, members in visual_groups(items):
            if box[2] - box[0] < 12 or (box[3] - box[1] < 8 and not inline_artwork(box, part.blocks[page.number])):
                continue
            store_group(part, page.number, box, members, "figure", leaders[key])

    for part in parts.values():
        link_scale_notes(part.blocks[page.number], part.text_overrides)


def response_kind(part, descendants):
    if descendants:
        return None
    blocks = [block for group in part.blocks.values() for block in group]
    text = " ".join(part.text_overrides.get(id(block), "") for block in blocks)
    if MATCH_REQUEST.search(text):
        return "matching"
    if re.search(r"\b(?:circle|tick)\s+(?:two|three|all)\b", text, re.I):
        return "multiple_choice"
    if re.search(r"\b(?:circle|tick|choose your answer from)\b", text, re.I):
        return "single_choice"
    if re.search(r"\bshow your working on the graph\b", text, re.I):
        return "mixed"
    if re.search(r"\b(?:write|mark|draw|label)\b.{0,55}\bon (?:a part of )?the graph\b", text, re.I):
        return "graph"
    if any(block.kind == "graph" for block in blocks) and re.search(r"\b(?:plot|draw|complete|on the graph)\b", text, re.I):
        return "graph"
    if any(block.kind == "table" for block in blocks) and re.search(r"\b(?:complete|record in)\b", text, re.I):
        return "table"
    if re.search(r"\b(?:draw|sketch)\b|\bcomplete (?:the )?(?:(?:dot-and-cross|circuit) )?(?:diagrams?|fig)\b",
                 text, re.I):
        return "drawing"
    if (re.search(r"\b(?:calculate|estimate|read and record|record .*? to the nearest|measure .*? and record|"
                  r"state the (?:approximate )?(?:number|range)|state which student)\b",
                  text, re.I)
            or any(block.kind == "text" and part.text_overrides.get(id(block), "").endswith("=")
                   for block in blocks)):
        return "numeric"
    return "written" if part.marks is not None or any(block.kind == "response_space" for block in blocks) else None
