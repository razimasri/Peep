"""Deterministic Cambridge MCQ question, layout and answer-key rules."""
from collections import defaultdict
from itertools import product
from math import prod
import re

from .layout_common import Block, centre, link_scale_notes, normalize, union, within
from importers.pdf_structure import content_lines, answer_table_rows


def unique_choice_lines(lines):
    """Discard duplicate overprinted bold choice labels at the same position."""
    seen = []
    unique = {}
    for number, line in lines.items():
        lead = next((span for span in line["spans"] if span["text"].strip()), None)
        value = lead["text"].strip() if lead else ""
        if (lead and lead["flags"] & 16 and value in ("A", "B", "C", "D")
                and line["text"].strip() == value):
            box = tuple(lead["bbox"])
            if any(value == old_value and all(abs(a - b) < .1 for a, b in zip(box, old_box))
                   for old_value, old_box in seen):
                continue
            seen.append((value, box))
        unique[number] = line
    return unique


def choice_markers(lines):
    lines = unique_choice_lines(lines)
    options = defaultdict(list)
    bold = defaultdict(list)
    for number, line in lines.items():
        lead = next((span for span in line["spans"] if span["text"].strip()), None)
        if lead is None:
            continue
        value = lead["text"].strip()
        if len(value) == 1 and value in "ABCD":
            options[value].append((number, tuple(lead["bbox"])))
            if lead["flags"] & 16:
                bold[value].append((number, tuple(lead["bbox"])))
    markers = {key: items[0] for key, items in bold.items() if len(items) == 1}
    if len(markers) == 4:
        return markers
    # Embedded fonts may omit weight. Require a unique aligned A-D set,
    # allowing repeated letters in chemical diagrams and electrical units.
    if all(options[key] for key in "ABCD") and prod(len(options[key]) for key in "ABCD") <= 4096:
        aligned = []
        for entries in product(*(options[key] for key in "ABCD")):
            candidate = dict(zip("ABCD", entries))
            if regular_choices(candidate):
                aligned.append(candidate)
                if len(aligned) > 1:
                    break
        if len(aligned) == 1:
            return aligned[0]
    return markers


def regular_choices(markers):
    """Recognise aligned rows or columns and leave diagram callouts irregular."""
    if sorted(markers) != list("ABCD"):
        return False
    a, b, c, d = (centre(markers[key][1]) for key in "ABCD")

    def row(left, right):
        return abs(left[1] - right[1]) < 4 and left[0] < right[0]

    def column(top, bottom):
        return abs(top[0] - bottom[0]) < 5 and top[1] < bottom[1]

    return (all(row(left, right) for left, right in zip((a, b, c), (b, c, d))) or
            all(column(top, bottom) for top, bottom in zip((a, b, c), (b, c, d))) or
            (row(a, b) and row(c, d) and column(a, c) and column(b, d)))


def choice_for(box, markers):
    x, y = centre(box)
    eligible = [(key, centre(anchor)) for key, (_, anchor) in markers.items()
                if y >= anchor[1] - 3]
    if not eligible:
        return None
    band = max(point[1] for _, point in eligible)
    return min(((key, point) for key, point in eligible if band - point[1] < 4),
               key=lambda entry: abs(entry[1][0] - x))[0]


def question_lines(all_lines, bounds, marker, glyphs=None):
    """Keep the source line ID while removing an inline printed question number."""
    result = {}
    legal_footer = None
    for number, line in content_lines(all_lines).items():
        if not within(bounds, line["bbox"]) or boilerplate(line["text"]):
            continue
        lead, *body = line["spans"]
        if line["text"].lower().startswith("permission to reproduce items") and lead["size"] < .85 * marker["size"]:
            legal_footer = lead["size"], line["bbox"][3]
            continue
        if legal_footer:
            size, previous_bottom = legal_footer
            if abs(lead["size"] - size) <= .1 * size and line["bbox"][1] <= previous_bottom + 2 * size:
                legal_footer = size, line["bbox"][3]
                continue
            legal_footer = None
        if (lead["text"].strip() == marker["text"].strip()
                and within(marker["bbox"], lead["bbox"], .5)):
            if any(span["text"].strip() for span in body):
                content_box = union(s["bbox"] for s in body)
                # Leading PDF whitespace after the number can have a much
                # wider box than its ink. Use actual text glyphs for alignment.
                actual = [glyph[1] for glyph in (glyphs or {}).get(tuple(line["bbox"]), ())
                          if not glyph[0].isspace() and glyph[2][0] >= marker["bbox"][2] - .1]
                if actual:
                    content_box = union(actual)
                result[number] = {**line, "spans": body, "content_box": content_box}
        else:
            result[number] = line
    return result


def boilerplate(text):
    return bool(re.match(r"(?:©|\*\d|\[Turn over|BLANK PAGE|\d{4}/\d{2}/[A-Z]/)", text.strip(), re.I))


def table_headers(cell_boxes, columns, body_top, lines):
    """Read each physical header cell against the finer grid of body columns."""
    boxes = sorted({tuple(cell) for row in cell_boxes for cell in row if cell and cell[1] < body_top - .5},
                   key=lambda cell: (cell[1], cell[0]))
    row_tops = sorted({cell[1] for cell in boxes})
    rows = {y: [] for y in row_tops}
    leaf = [""] * len(columns)
    anchors = []
    for cell in boxes:
        covered = [i for i, (x0, x1) in enumerate(columns) if cell[0] - .5 <= (x0 + x1) / 2 <= cell[2] + .5]
        if not covered:
            continue
        ids = [number for number, line in lines.items() if within(cell, line["bbox"])]
        text = "\n".join(normalize(lines[number]) for number in ids)
        column = covered[0]
        rowspan = sum(cell[1] <= top < min(cell[3] - .5, body_top) for top in row_tops)
        rows[cell[1]].append({"column": column, "colspan": len(covered), "rowspan": rowspan, "text": text})
        anchors.extend(ids)
        if text:
            leaf[column] = text
    headers = list(rows.values())
    has_spans = any(cell["colspan"] > 1 or cell["rowspan"] > 1 for row in headers for cell in row)
    return tuple(dict.fromkeys(anchors)), leaf, headers if len(headers) > 1 or has_spans else None


def choice_table(table, markers, lines):
    box = table["bbox"]
    if len(markers) != 4 or not all(within(box, anchor) for _, anchor in markers.values()):
        return None
    anchors = [(key, centre(anchor)[1]) for key, (_, anchor) in sorted(markers.items())]
    if any(y >= yy for (_, y), (_, yy) in zip(anchors, anchors[1:])):
        return None
    marker_y = [y for _, y in anchors]
    body_rows = [[cell for cell in row if cell and any(cell[1] <= y <= cell[3] for y in marker_y)]
                 for row in table["cell_boxes"]]
    widest_row = max(body_rows, key=len, default=[])
    columns = sorted({(cell[0], cell[2]) for cell in widest_row})
    if len(columns) < 2 or any(a[1] > b[0] + 1 for a, b in zip(columns, columns[1:])):
        return None
    first_anchor = anchors[0][1]
    body_top = min((cell[1] for row in body_rows for cell in row if cell[1] <= first_anchor <= cell[3]), default=None)
    if body_top is None:
        return None
    markers_only = {number for number, _ in markers.values()}
    cells = defaultdict(list)
    for number, line in lines.items():
        if number in markers_only or not within(box, line["bbox"]):
            continue
        x, y = centre(line["bbox"])
        if y < body_top:
            continue
        column = next((index for index, (left, right) in enumerate(columns) if left <= x <= right), None)
        if column is None:
            continue
        row = min(anchors, key=lambda anchor: abs(anchor[1] - y))[0]
        cells[row, column].append(number)
    if not all(any((key, index) in cells for index in range(1, len(columns))) for key in markers):
        return None
    headers, leaf, header_rows = table_headers(table["cell_boxes"], columns, body_top, lines)
    matrix = [leaf]
    owned = []
    for key, _ in anchors:
        matrix.append([key] + ["\n".join(normalize(lines[n]) for n in cells[key, index])
                               for index in range(1, len(columns))])
        for index in range(1, len(columns)):
            ids = tuple(cells[key, index])
            if ids:
                owned.append(Block("text", union(lines[n]["bbox"] for n in ids), ids, key))
    return Block("table", tuple(box), headers, cells=matrix, header_rows=header_rows), owned


def numbered_table(table, markers, lines):
    """Recognise a numbered data grid followed by separate answer choices."""
    box = tuple(table["bbox"])
    if len(markers) != 4 or any(anchor[1] < box[3] for _, anchor in markers.values()):
        return None
    rows = table["cell_boxes"]
    if len(rows) < 2 or len(rows[0]) < 2 or any(
        len(row) != len(rows[0]) or any(cell is None for cell in row) for row in rows
    ):
        return None
    matrix, ids = [], []
    for index, row in enumerate(rows):
        columns = [sorted((n for n, line in lines.items() if within(cell, line["bbox"])),
                          key=lambda n: lines[n]["bbox"][1]) for cell in row]
        ids.extend(n for column in columns for n in column)
        if index == 0:
            matrix.append(["\n".join(normalize(lines[n]) for n in column) for column in columns])
            continue
        if not columns[0] or any(len(column) != len(columns[0]) for column in columns):
            return None
        # Some grids only draw a rule below the heading. Require matching
        # baselines across columns before splitting a physical row.
        for entries in zip(*columns):
            boxes = [lines[n]["bbox"] for n in entries]
            centres = [centre(b)[1] for b in boxes]
            if max(centres) - min(centres) > .35 * min(b[3] - b[1] for b in boxes):
                return None
            values = [normalize(lines[n]) for n in entries]
            if values[0] != str(len(matrix)) or not all(values):
                return None
            matrix.append(values)
    if len(set(ids)) != len(ids):
        return None
    headers = [[{"column": i, "colspan": 1, "rowspan": 1, "text": value}
                for i, value in enumerate(matrix[0])]]
    return Block("table", box, tuple(ids), cells=matrix, header_rows=headers)


def illustrated_choice_table(table, markers, lines, drawings, images):
    """Keep a grid as artwork when a cell contains more than the grid itself."""
    cells = [tuple(cell) for row in table["cell_boxes"] for cell in row if cell]

    def inside_cell(box, cell):
        # Grid rules lie on a cell edge; artwork lies strictly inside it.
        return (cell[0] + 1 < box[0] and cell[1] + 1 < box[1]
                and box[2] < cell[2] - 1 and box[3] < cell[3] - 1)

    artwork = any(inside_cell(path["bbox"], cell)
                  and max(path["bbox"][2] - path["bbox"][0],
                          path["bbox"][3] - path["bbox"][1]) > 3
                  for path in drawings for cell in cells)
    artwork |= any(inside_cell(image["bbox"], cell) for image in images for cell in cells)
    if not artwork:
        return None
    box = tuple(table["bbox"])
    # Include strokes centred on the outside grid boundary in the replay.
    figure = Block("figure", (box[0] - 2, box[1] - 2, box[2] + 2, box[3] + 2),
                   rasters=tuple(image for image in images if within(box, image["bbox"])))
    marker_ids = {number: key for key, (number, _) in markers.items()}
    labels = []
    for number, line in lines.items():
        if within(box, line["bbox"]):
            key = marker_ids.get(number) or choice_for(line["bbox"], markers)
            labels.append(Block("text", tuple(line["bbox"]), (number,), key, figure))
    return figure, labels


def choice_captions(figures, lines, markers, assigned):
    """Group closely spaced centred lines below an option illustration."""
    result = []
    for figure in figures:
        if not figure.choice:
            continue
        candidates = sorted(((number, line) for number, line in lines.items()
                             if number not in assigned and choice_for(line["bbox"], markers) == figure.choice
                             and line["bbox"][1] >= figure.box[3]),
                            key=lambda item: item[1]["bbox"][1])
        for (a, first), (b, second) in zip(candidates, candidates[1:]):
            x0, y0, x1, y1 = first["bbox"]
            xx0, yy0, xx1, yy1 = second["bbox"]
            height = min(y1 - y0, yy1 - yy0)
            if (height <= 0 or y0 - figure.box[3] > 4 * height
                    or not 0 <= yy0 - y1 <= .6 * height
                    or abs((x0 + x1) - (xx0 + xx1)) > height
                    or not figure.box[0] <= (x0 + x1) / 2 <= figure.box[2]):
                continue
            result.append(Block("text", union((first["bbox"], second["bbox"])), (a, b), figure.choice))
            assigned.update((a, b))
            break
    return result


def table_drawing(box, drawing):
    """Exclude table rules just outside an imperfectly detected grid boundary."""
    bounds = drawing["bbox"]
    if within(box, bounds, 1):
        return True
    width, height = bounds[2] - bounds[0], bounds[3] - bounds[1]
    thin_rule = (width <= 1 and height > 3) or (height <= 1 and width > 3)
    return thin_rule and within(box, bounds, 3)


def artwork_slots(bounds, markers):
    """Use marker columns and bands as ownership boundaries for option artwork."""
    bands = []
    for key, (_, box) in sorted(markers.items(), key=lambda pair: (centre(pair[1][1])[1], pair[1][1][0])):
        x, y = centre(box)
        if not bands or abs(y - bands[-1][0][2]) >= 4:
            bands.append([])
        bands[-1].append((key, x, y, box[1]))
    result = []
    for index, band in enumerate(bands):
        band.sort(key=lambda anchor: anchor[1])
        y0 = min(anchor[3] for anchor in band) - 3
        y1 = min(anchor[3] for anchor in bands[index + 1]) - 3 if index + 1 < len(bands) else bounds[3]
        cuts = [bounds[0], *((a[1] + b[1]) / 2 for a, b in zip(band, band[1:])), bounds[2]]
        result.extend((key, (left, y0, right, y1)) for (key, *_), left, right in zip(band, cuts, cuts[1:]))
    return result


def intersection(a, b):
    result = max(a[0], b[0]), max(a[1], b[1]), min(a[2], b[2]), min(a[3], b[3])
    return result if result[0] <= result[2] and result[1] <= result[3] else None


def horizontal_clusters(boxes, gap):
    groups = []
    for box in sorted(boxes):
        if groups and box[0] <= groups[-1][2] + gap:
            groups[-1] = union((groups[-1], box))
        else:
            groups.append(box)
    return groups


def path_bounds(path):
    """Include omitted line endpoints and the full extent of stroked paths."""
    boxes = [path["bbox"]]
    for item in path["items"]:
        if item[0] == "l":
            for point in item[1:]:
                boxes.append((point.x, point.y, point.x, point.y))
    x0, y0, x1, y1 = union(boxes)
    pad = (path.get("width") or 0) / 2 if path["type"] in {"s", "fs"} else 0
    return x0 - pad, y0 - pad, x1 + pad, y1 + pad


def option_stroke_boxes(path):
    """Measure disconnected straight strokes before assigning a compound path to choices."""
    items = path["items"]
    if path["type"] != "s" or not items or any(item[0] != "l" for item in items):
        return [path_bounds(path)]
    subpaths = []
    for _, start, end in items:
        if not subpaths or start != subpaths[-1][-1]:
            subpaths.append([start])
        subpaths[-1].append(end)
    pad = (path.get("width") or 0) / 2
    return [(min(p.x for p in points) - pad, min(p.y for p in points) - pad,
             max(p.x for p in points) + pad, max(p.y for p in points) + pad)
            for points in subpaths]


def graphic_blocks(bounds, paths, images, markers, regular):
    slots = artwork_slots(bounds, markers) if regular else []
    # Prefer whitespace between complete drawings to midpoints between labels.
    # A long option can extend well beyond its label's nominal column.
    if regular and len(slots) == 4:
        anchors = sorted((centre(box)[0], key, box) for key, (_, box) in markers.items())
        if max(centre(a[2])[1] for a in anchors) - min(centre(a[2])[1] for a in anchors) < 4:
            top = max(a[2][3] for a in anchors)
            artwork = [box for path in paths for box in option_stroke_boxes(path)
                       if box[1] >= top and within(bounds, box)]
            artwork.extend(tuple(image["bbox"]) for image in images
                           if image["bbox"][1] >= top and within(bounds, image["bbox"]))
            # Small gaps join disconnected details, while wide blank gutters
            # separate options. Scale this tolerance with the printed labels.
            gap = max(a[2][3] - a[2][1] for a in anchors) * .5
            clusters = horizontal_clusters(artwork, gap)
            if len(clusters) == len(anchors) and all(
                    box[0] - gap <= x <= box[2] + gap
                    for (x, _, _), box in zip(anchors, clusters)):
                cuts = [bounds[0], *((a[2] + b[0]) / 2 for a, b in zip(clusters, clusters[1:])), bounds[2]]
                slots = [(key, (left, slot[1], right, slot[3]))
                         for (_, key, _), (_, slot), left, right
                         in zip(anchors, sorted(slots, key=lambda item: item[1][0]), cuts, cuts[1:])]
    top = min((slot[1] for _, slot in slots), default=bounds[3])
    slots = [(None, (bounds[0], bounds[1], bounds[2], top)), *slots]
    figures = []
    for choice, slot in slots:
        local_images = tuple(image for image in images if within(slot, image["bbox"]))
        boxes = [box for path in paths for box in (option_stroke_boxes(path) if choice else [path_bounds(path)])
                 if intersection(slot, box) and max(box[2] - box[0], box[3] - box[1]) > 3]
        if choice is None:
            boxes = [box for box in boxes if centre(box)[1] <= slot[3]]
        boxes.extend(tuple(image["bbox"]) for image in local_images)
        if not boxes:
            continue
        clusters = [union(boxes)] if choice is not None else horizontal_clusters(boxes, gap=24)
        for cluster in clusters:
            # Bezier control-point bounds can extend above the visible drawing.
            # Reject artwork centred in the preceding item, not an overshooting
            # control point on a drawing owned by this question.
            if choice is None and centre(cluster)[1] < bounds[1] - 3:
                continue
            box = intersection(slot, cluster)
            if box[2] - box[0] < 13 or box[3] - box[1] < 7:
                continue
            # A viewport on the exact painted edge can cut stroke joins and
            # antialiasing at fractional SVG/CSS scales. Leave a small gutter,
            # without extending into another question or option's slot.
            box = intersection(slot, (box[0] - 1.25, box[1] - 1.25,
                                      box[2] + 1.25, box[3] + 1.25))
            matched_images = tuple(image for image in local_images if within(box, image["bbox"]))
            figures.append(Block("figure", box, choice=choice, rasters=matched_images))
    return figures


def choice_connectors(layout, paths, markers):
    """Retain an inline diagram when arrow shafts connect adjacent option labels."""
    if len(markers) < 3:
        return None
    marker_y = [centre(box)[1] for _, box in markers.values()]
    labels = [block for block in layout if block.kind == "text" and block.choice
              and block.lines != (markers[block.choice][0],)]
    if len(labels) != len(markers) or len({block.choice for block in labels}) != len(markers):
        return None
    boxes = sorted(block.box for block in labels)
    height = min(box[3] - box[1] for box in boxes)
    if max(marker_y) - min(marker_y) > height / 3 or max(b[1] for b in boxes) - min(b[1] for b in boxes) > height / 3:
        return None
    connectors = []
    for first, second in zip(boxes, boxes[1:]):
        gap = (first[2] - .15 * height, first[1], second[0] + .15 * height, first[3])
        local = [path for path in paths if within(gap, path["bbox"])
                 and path["bbox"][0] >= gap[0] and path["bbox"][2] <= gap[2]]
        shafts = [p["bbox"] for p in local if p["type"] == "s" and len(p["items"]) == 1
                  and p["items"][0][0] == "l" and p["bbox"][2] - p["bbox"][0] > height
                  and p["bbox"][3] - p["bbox"][1] < height / 5]
        heads = [p["bbox"] for p in local if p["type"] == "f" and len(p["items"]) == 3
                 and p["bbox"][3] > p["bbox"][1]]
        linked = [union((shaft, head)) for shaft in shafts for head in heads
                  if head[0] <= shaft[2] <= head[2] and head[1] <= centre(shaft)[1] <= head[3]]
        if len(linked) != 1:
            return None
        connectors.extend(p["bbox"] for p in local if intersection(linked[0], p["bbox"]))
    return Block("figure", union([*boxes, *connectors]))


def leader_owner(box, figures, paths):
    """Find a figure whose leader line ends immediately beside this label."""
    height = box[3] - box[1]
    matching = []
    for path in paths:
        if path["type"] not in {"s", "fs"}:
            continue
        for segment in path["items"]:
            if segment[0] != "l":
                continue
            _, a, b = segment
            if a.distance_to(b) < .5 * height:
                continue
            for outside, inside in ((a, b), (b, a)):
                if not (box[1] <= outside.y <= box[3]
                        and min(abs(outside.x - box[0]), abs(outside.x - box[2])) <= height / 2):
                    continue
                for figure in figures:
                    if (figure.box[0] <= inside.x <= figure.box[2] and figure.box[1] <= inside.y <= figure.box[3]
                            and not within(figure.box, box)):
                        matching.append(figure)
    owners = {id(figure): figure for figure in matching}
    return next(iter(owners.values())) if len(owners) == 1 else None


def arrowhead_owner(box, figures, paths):
    """Associate a label immediately beyond a figure's filled arrow tip."""
    height = box[3] - box[1]
    owners = {}
    for path in paths:
        items = path["items"]
        if path["type"] != "f" or len(items) != 3 or any(item[0] != "l" for item in items):
            continue
        points = [item[1] for item in items]
        for figure in figures:
            if box[0] >= figure.box[2]:
                tip = max(points, key=lambda point: point.x)
                gap = box[0] - tip.x
            elif box[2] <= figure.box[0]:
                tip = min(points, key=lambda point: point.x)
                gap = tip.x - box[2]
            else:
                continue
            if (0 <= gap <= height and box[1] <= tip.y <= box[3]
                    and figure.box[0] <= tip.x <= figure.box[2]
                    and figure.box[1] <= tip.y <= figure.box[3]):
                owners[id(figure)] = figure
    return next(iter(owners.values())) if len(owners) == 1 else None


def link_left_axis_caption(graph, layout, lines, labels):
    """Associate a detached axis title and its units with the graph's left ticks."""
    left_ticks = [block for block in labels if block.box[2] <= graph.box[0]
                  and normalize(lines[block.lines[0]]).isdigit()]
    if not left_ticks:
        return
    tick_left = min(tick.box[0] for tick in left_ticks)
    candidates = [
        block for block in layout
        if block.kind == "text" and block.owner is None and block.choice == graph.choice
        and len(block.lines) == 1 and block.box[2] <= tick_left
        and graph.box[1] <= centre(block.box)[1] <= graph.box[3]
        and graph.box[0] - centre(block.box)[0] <= 5 * (block.box[3] - block.box[1])
    ]
    for units in candidates:
        if not re.fullmatch(r"[\w°%]+\s*/\s*[\w°%]+", normalize(lines[units.lines[0]])):
            continue
        x, y = centre(units.box)
        height = units.box[3] - units.box[1]
        titles = [
            block for block in candidates
            if block.owner is None and 0 < y - centre(block.box)[1] <= 1.6 * height
            and abs(x - centre(block.box)[0]) <= .5 * height
            and re.fullmatch(r"[^\W\d_]+(?:\s+[^\W\d_]+){0,3}", normalize(lines[block.lines[0]]))
        ]
        if len(titles) == 1:
            titles[0].owner = units.owner = graph


def link_unscaled_axis_caption(figure, layout, lines, paths):
    """Attach a title beside an explicitly drawn pair of graph axes."""
    axes = []
    # Axes may be painted independently and extend slightly past their crossing.
    segments = [item[1:] for path in paths if path["type"] in {"s", "fs"}
                for item in path["items"] if item[0] == "l"
                and within(figure.box, (*item[1], *item[2]), 2)]
    for a, b in segments:
        if abs(a.x - b.x) > 1 or abs(a.y - b.y) < 30:
            continue
        top, bottom = sorted((a.y, b.y))
        if any(abs(c.y - d.y) <= 1 and abs(c.x - d.x) >= 30
               and min(c.x, d.x) - 2 <= a.x <= max(c.x, d.x) + 2
               and top - 2 <= c.y <= bottom + 2
               and abs(bottom - c.y) <= max(2, (bottom - top) * .1)
               and abs(min(c.x, d.x) - a.x) <= max(2, abs(c.x - d.x) * .1)
               for c, d in segments):
            axes.append((a.x, top, bottom))
    if len(axes) != 1:
        return
    x, top, bottom = axes[0]
    candidates = sorted((block for block in layout
        if block.kind == "text" and block.owner is None and block.choice == figure.choice
        and len(block.lines) == 1 and block.box[2] <= x
        and top <= centre(block.box)[1] <= bottom
        and not normalize(lines[block.lines[0]]).endswith((".", "?", ":"))),
        key=lambda block: block.box[1])
    groups = []
    for block in candidates:
        height = block.box[3] - block.box[1]
        if (groups and abs(groups[-1][-1].box[0] - block.box[0]) <= height * .3
                and 0 <= block.box[1] - groups[-1][-1].box[3] <= height * .5):
            groups[-1].append(block)
        else:
            groups.append([block])
    eligible = [group for group in groups if (len(group) >= 2 or
                re.fullmatch(r"[^\W\d_]+(?:\s+[^\W\d_]+){0,3}\s*/\s*[\w°%]+",
                             normalize(lines[group[0].lines[0]])))
                and 0 <= x - max(block.box[2] for block in group)
                <= 2 * max(block.box[3] - block.box[1] for block in group)]
    if len(eligible) == 1:
        for block in eligible[0]:
            block.owner = figure
        figure.kind = "graph"


def link_multiline_labels(figure, layout, lines):
    """Attach aligned continuation lines to an already anchored diagram label."""
    labels = [block for block in layout if block.kind == "text" and block.owner is figure]
    while labels:
        label = labels.pop(0)
        group = [label]
        while True:
            last = group[-1]
            height = last.box[3] - last.box[1]
            if height <= 0:
                break
            candidates = [block for block in layout if block.kind == "text" and block.owner is None
                          and block.choice == label.choice and len(block.lines) == 1
                          and 0 <= block.box[1] - last.box[3] <= height * .5
                          and (abs(centre(block.box)[0] - centre(last.box)[0]) <= height * .3
                               or (label.box[2] <= figure.box[0] and block.box[2] <= figure.box[0]
                                   and figure.box[1] <= centre(block.box)[1] <= figure.box[3]
                                   and abs(block.box[0] - label.box[0]) <= height * .3))
                          and not normalize(lines[block.lines[0]]).endswith((".", "?", ":"))]
            if len(candidates) != 1:
                break
            candidates[0].owner = figure
            group.append(candidates[0])
        if len(group) > 1:
            merged = Block("text", union(block.box for block in group),
                           tuple(n for block in group for n in block.lines), label.choice, figure)
            layout[:] = [block for block in layout if all(block is not old for old in group)] + [merged]


def link_figure_key(figure, layout, lines, labels):
    """Attach aligned legend entries beside the symbols beneath a key heading."""
    for heading in labels:
        if normalize(lines[heading.lines[0]]).casefold().rstrip(":") not in {"key", "legend"}:
            continue
        height = heading.box[3] - heading.box[1]
        edge = figure.box[2]
        if abs(centre(heading.box)[0] - edge) > 2 * height:
            continue
        entries = sorted((block for block in layout
                          if block.kind == "text" and block.owner is None and block.choice == figure.choice
                          and len(block.lines) == 1 and edge <= block.box[0] <= edge + height
                          and heading.box[3] <= block.box[1] <= figure.box[3]
                          and len(normalize(lines[block.lines[0]])) <= 45
                          and not normalize(lines[block.lines[0]]).endswith(("?", "."))),
                         key=lambda block: block.box[1])
        aligned = []
        for entry in entries:
            previous = aligned[-1] if aligned else heading
            if entry.box[1] - previous.box[3] > 2 * height:
                break
            if aligned and abs(entry.box[0] - aligned[0].box[0]) > 2:
                break
            aligned.append(entry)
        if len(aligned) >= 2:
            for entry in aligned:
                entry.owner = figure


def question_layout(bounds, lines, drawings, images, tables):
    lines = unique_choice_lines(lines)
    markers = choice_markers(lines)
    regular = regular_choices(markers)
    marker_lines = {number: key for key, (number, _) in markers.items()}
    layout = []
    assigned = set()
    available = list(drawings)

    for table in tables:
        box = tuple(table["bbox"])
        if len(table["cells"]) < 2:
            continue
        table_layout = choice_table(table, markers, lines)
        if table_layout is None:
            data = numbered_table(table, markers, lines)
            if data is not None and not illustrated_choice_table(table, markers, lines, available, images):
                layout.append(data)
                assigned.update(data.lines)
                available = [drawing for drawing in available if not table_drawing(box, drawing)]
            continue
        illustrated = illustrated_choice_table(table, markers, lines, available, images)
        if illustrated:
            figure, labels = illustrated
            layout.append(figure)
            layout.extend(labels)
            assigned.update(number for label in labels for number in label.lines)
            available = [drawing for drawing in available if not table_drawing(box, drawing)]
            images = [image for image in images if not within(box, image["bbox"], 1)]
            continue
        header, cells = table_layout
        layout.append(header)
        layout.extend(cells)
        assigned.update(header.lines)
        assigned.update(number for cell in cells for number in cell.lines)
        available = [drawing for drawing in available if not table_drawing(box, drawing)]
    figures = graphic_blocks(bounds, available, images, markers, regular)
    # Capture replays the original page, not `available`. Preserve exclusions
    # for thin table rules that can overlap a neighbouring figure's viewport.
    table_rules = tuple(tuple(drawing["bbox"]) for drawing in drawings
                        if drawing not in available
                        and min(drawing["bbox"][2] - drawing["bbox"][0],
                                drawing["bbox"][3] - drawing["bbox"][1]) <= 1)
    for figure in figures:
        figure.excluded_paints = table_rules
    layout.extend(figures)
    if regular:
        layout.extend(choice_captions(figures, lines, markers, assigned))

    previous_stem = None
    first_line = next(iter(lines.values()), None)
    stem_left = (first_line.get("content_box", first_line["bbox"])[0] if first_line else None)
    for number, line in lines.items():
        if number in assigned:
            continue
        box = tuple(line.get("content_box", line["bbox"]))
        key = marker_lines.get(number)
        if key is None and regular:
            key = choice_for(box, markers)
        text = normalize(line)
        height = box[3] - box[1]
        # Complete sentences aligned with the question's opening line are
        # body text, even when a diagram's bounds reach into that line.
        stem_sentence = (key is None and stem_left is not None
                         and abs(box[0] - stem_left) <= height * .5
                         and text[:1].isupper() and text.endswith(".")
                         and len(re.findall(r"[^\W\d_]+", text)) >= 3)
        wrapped_stem = (
            key is None and previous_stem is not None and text[:1].islower()
            and previous_stem.box[0] - 2 <= box[0] <= previous_stem.box[0] + height
            and previous_stem.box[1] < box[1] <= previous_stem.box[3] + height * .5
            and not normalize(lines[previous_stem.lines[0]]).endswith((".", "?", "!", ":"))
        )
        label_candidates = [figure for figure in figures
                            if not wrapped_stem and not stem_sentence
                            and (figure.choice == key or (not regular and number in marker_lines))
                            and within(figure.box, box, 32)
                            and len(text) <= 45 and not text.endswith("?")]
        owner = min(label_candidates, key=lambda figure: abs(centre(figure.box)[0] - centre(box)[0]), default=None)
        # A leader can point to the second line of a left-aligned label.
        # Require a real leader and an indent from the question stem before
        # treating these two apparently wrapped lines as a diagram label.
        if (wrapped_stem and stem_left is not None and box[0] - stem_left > height
                and abs(box[0] - previous_stem.box[0]) <= height * .3
                and 0 < len(text) <= 45 and not text.endswith(("?", ".", ":"))
                and len(normalize(lines[previous_stem.lines[0]])) <= 45):
            target = leader_owner(box, [figure for figure in figures if figure.choice is None], available)
            if target is not None and (max(previous_stem.box[2], box[2]) <= target.box[0]
                                       or min(previous_stem.box[0], box[0]) >= target.box[2]):
                previous_stem.box = union((previous_stem.box, box))
                previous_stem.lines += (number,)
                previous_stem.owner = target
                previous_stem = None
                continue
        if owner is None and not wrapped_stem and not stem_sentence and number not in marker_lines and 0 < len(text) <= 45 and not text.endswith(("?", ".", ":")):
            owner = leader_owner(box, [figure for figure in figures if figure.choice == key], available)
            if owner is None:
                owner = arrowhead_owner(box, [figure for figure in figures if figure.choice == key], available)
        if owner is not None and number in marker_lines and regular:
            owner = None
        # PDF producers sometimes append a space-only span in a different
        # font. Its metrics are not part of the visible label.
        if owner is not None and any(not span["text"].strip() for span in line["spans"]):
            ink = [span["bbox"] for span in line["spans"] if span["text"].strip()]
            if ink and "content_box" not in line:
                box = union(ink)
        block = Block("text", box, (number,), key, owner)
        layout.append(block)
        if key is None and owner is None:
            previous_stem = block
    link_scale_notes(layout, {id(block): ' '.join(normalize(lines[n]) for n in block.lines)
                              for block in layout if block.kind == 'text'})
    for figure in figures:
        link_unscaled_axis_caption(figure, layout, lines, available)
        link_multiline_labels(figure, layout, lines)
        labels = [block for block in layout if block.owner is figure]
        link_figure_key(figure, layout, lines, labels)
        # Axis labels frequently use a combined unit and slash or a rotated baseline.
        axis_labels = [n for block in labels for n in block.lines
                       if "/" in normalize(lines[n]) or abs(lines[n]["direction"][1]) > .8]
        tick_labels = [n for block in labels for n in block.lines if normalize(lines[n]).isdigit()]
        if axis_labels and len(tick_labels) >= 2:
            figure.kind = "graph"
            link_left_axis_caption(figure, layout, lines, labels)

    if regular and not figures and (connectors := choice_connectors(layout, available, markers)):
        layout.append(connectors)
    return sorted(layout, key=lambda block: (round(block.box[1] / 2), block.box[0])), markers


def scheme_rows(page_data):
    """Locate the printed columns, then group source lines into their answer rows."""
    lines = content_lines(page_data["lines"])
    tagged_ids = set()
    for row in answer_table_rows(page_data):
        values, cells = row["values"], row["cells"]
        label, answer, marks = (values[k] for k in ("question", "answer", "marks"))
        if (re.fullmatch(r"[1-9]\d*", label) and re.fullmatch("[ABCD]", answer)
                and marks.isdigit() and all(len(cells[k]) == 1 for k in ("question", "answer", "marks"))):
            ids = tuple(cells[k][0] for k in ("question", "answer", "marks"))
            tagged_ids.update(ids)
            yield label, answer, int(marks), ids
    headers = {line["text"].casefold(): line["bbox"] for line in lines.values()
               if line["text"].casefold() in {"question", "answer", "marks"}}
    if len(headers) != 3:
        return
    lower = max(box[3] for box in headers.values())
    for number, line in lines.items():
        if number in tagged_ids:
            continue
        if line["bbox"][1] <= lower or not re.fullmatch(r"[1-9]\d*", line["text"]):
            continue
        x, y = centre(line["bbox"])
        if x >= headers["answer"][0] or abs(x - centre(headers["question"])[0]) > 45:
            continue
        row = {key: other for key, other in lines.items() if abs(centre(other["bbox"])[1] - y) < 3}
        answers = [key for key, other in row.items() if re.fullmatch("[A-D]", other["text"])
                   and x < other["bbox"][0] < headers["marks"][0]]
        marks = [key for key, other in row.items() if key != number and other["text"].isdigit()
                 and other["bbox"][0] >= headers["marks"][0] - 8]
        if len(answers) == len(marks) == 1:
            ids = (number, answers[0], marks[0])
            yield line["text"], row[answers[0]]["text"], int(row[marks[0]]["text"]), ids
