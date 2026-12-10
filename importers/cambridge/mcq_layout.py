"""Deterministic Cambridge MCQ question, layout and answer-key rules."""
from collections import defaultdict
from dataclasses import dataclass
import re

from .unicode_map import UNICODE_REPLACEMENTS


def union(boxes):
    boxes = list(boxes)
    return (min(b[0] for b in boxes), min(b[1] for b in boxes),
            max(b[2] for b in boxes), max(b[3] for b in boxes))


def centre(box):
    return (box[0] + box[2]) / 2, (box[1] + box[3]) / 2


def within(outer, inner, padding=0):
    x, y = centre(inner)
    return outer[0] - padding <= x <= outer[2] + padding and outer[1] - padding <= y <= outer[3] + padding


def normalize(line):
    return "".join(
        "".join(UNICODE_REPLACEMENTS.get(span["font"], {}).get(char, char) for char in span["text"])
        for span in line["spans"]
    ).strip()


@dataclass
class Block:
    kind: str
    box: tuple
    lines: tuple = ()
    choice: str | None = None
    owner: object = None
    cells: list | None = None
    rasters: tuple = ()


def choice_markers(lines):
    options = defaultdict(list)
    for number, line in lines.items():
        lead = next(span for span in line["spans"] if span["text"].strip())
        value = lead["text"].strip()
        if len(value) == 1 and value in "ABCD" and lead["flags"] & 16:
            options[value].append((number, tuple(lead["bbox"])))
    return {key: items[0] for key, items in options.items() if len(items) == 1}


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


def question_lines(all_lines, bounds, marker):
    """Keep the source line ID while removing an inline printed question number."""
    result = {}
    for number, line in all_lines.items():
        if not within(bounds, line["bbox"]) or boilerplate(line["text"]):
            continue
        lead, *body = line["spans"]
        if (lead["text"].strip() == marker["text"].strip()
                and within(marker["bbox"], lead["bbox"], .5) and lead["flags"] & 16):
            if any(span["text"].strip() for span in body):
                result[number] = {**line, "spans": body, "content_box": union(s["bbox"] for s in body)}
        else:
            result[number] = line
    return result


def boilerplate(text):
    return bool(re.match(r"(?:©|\*\d|\[Turn over|BLANK PAGE|\d{4}/\d{2}/[A-Z]/)", text.strip(), re.I))


def choice_table(table, markers, lines):
    box = table["bbox"]
    if len(markers) != 4 or not all(within(box, anchor) for _, anchor in markers.values()):
        return None
    anchors = [(key, centre(anchor)[1]) for key, (_, anchor) in sorted(markers.items())]
    if any(y >= yy for (_, y), (_, yy) in zip(anchors, anchors[1:])):
        return None
    columns = sorted({(cell[0], cell[2]) for row in table["cell_boxes"] for cell in row if cell})
    if not columns or any(a[1] > b[0] + 1 for a, b in zip(columns, columns[1:])):
        return None
    first_anchor = anchors[0][1]
    second_anchor = anchors[1][1]
    header_limit = first_anchor - (second_anchor - first_anchor) / 2
    markers_only = {number for number, _ in markers.values()}
    cells = defaultdict(list)
    for number, line in lines.items():
        if number in markers_only or not within(box, line["bbox"]):
            continue
        x, y = centre(line["bbox"])
        column = next((index for index, (left, right) in enumerate(columns) if left <= x <= right), None)
        if column is None:
            continue
        row = "" if y < header_limit else min(anchors, key=lambda anchor: abs(anchor[1] - y))[0]
        cells[row, column].append(number)
    if not all(any((key, index) in cells for index in range(1, len(columns))) for key in markers):
        return None
    headers = tuple(number for index in range(len(columns)) for number in cells["", index])
    matrix = [["\n".join(normalize(lines[n]) for n in cells["", index]) for index in range(len(columns))]]
    owned = []
    for key, _ in anchors:
        matrix.append([key] + ["\n".join(normalize(lines[n]) for n in cells[key, index])
                               for index in range(1, len(columns))])
        for index in range(1, len(columns)):
            ids = tuple(cells[key, index])
            if ids:
                owned.append(Block("text", union(lines[n]["bbox"] for n in ids), ids, key))
    return Block("table", tuple(box), headers, cells=matrix), owned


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


def graphic_blocks(bounds, paths, images, markers, regular):
    slots = artwork_slots(bounds, markers) if regular else []
    top = min((slot[1] for _, slot in slots), default=bounds[3])
    slots = [(None, (bounds[0], bounds[1], bounds[2], top)), *slots]
    figures = []
    for choice, slot in slots:
        local_images = tuple(image for image in images if within(slot, image["bbox"]))
        boxes = [path["bbox"] for path in paths if intersection(slot, path["bbox"]) and
                 max(path["bbox"][2] - path["bbox"][0], path["bbox"][3] - path["bbox"][1]) > 3]
        if choice is None:
            boxes = [box for box in boxes if centre(box)[1] <= slot[3]]
        boxes.extend(tuple(image["bbox"]) for image in local_images)
        if not boxes:
            continue
        clusters = [union(boxes)] if choice is not None else horizontal_clusters(boxes, gap=24)
        for cluster in clusters:
            # A cluster entering the question from above may belong to the preceding item.
            if choice is None and cluster[1] < bounds[1] - 3:
                continue
            box = intersection(slot, cluster)
            if box[2] - box[0] < 13 or box[3] - box[1] < 7:
                continue
            matched_images = tuple(image for image in local_images if within(box, image["bbox"]))
            figures.append(Block("figure", box, choice=choice, rasters=matched_images))
    return figures


def question_layout(bounds, lines, drawings, images, tables):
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
            continue
        header, cells = table_layout
        layout.append(header)
        layout.extend(cells)
        assigned.update(header.lines)
        assigned.update(number for cell in cells for number in cell.lines)
        available = [drawing for drawing in available if not within(box, drawing["bbox"], 1)]
    figures = graphic_blocks(bounds, available, images, markers, regular)
    layout.extend(figures)

    for number, line in lines.items():
        if number in assigned:
            continue
        box = tuple(line.get("content_box", line["bbox"]))
        key = marker_lines.get(number)
        if key is None and regular:
            key = choice_for(box, markers)
        label_candidates = [figure for figure in figures
                            if (figure.choice == key or (not regular and number in marker_lines))
                            and within(figure.box, box, 32)
                            and len(normalize(line)) <= 45 and not normalize(line).endswith("?")]
        owner = min(label_candidates, key=lambda figure: abs(centre(figure.box)[0] - centre(box)[0]), default=None)
        if owner is not None and number in marker_lines and regular:
            owner = None
        layout.append(Block("text", box, (number,), key, owner))
    for figure in figures:
        labels = [block for block in layout if block.owner is figure]
        # Axis labels frequently use a combined unit and slash or a rotated baseline.
        axis_labels = [n for block in labels for n in block.lines
                       if "/" in normalize(lines[n]) or abs(lines[n]["direction"][1]) > .8]
        tick_labels = [n for block in labels for n in block.lines if normalize(lines[n]).isdigit()]
        if axis_labels and len(tick_labels) >= 2:
            figure.kind = "graph"

    return sorted(layout, key=lambda block: (round(block.box[1] / 2), block.box[0])), markers


def scheme_rows(page_data):
    """Locate the printed columns, then group source lines into their answer rows."""
    lines = page_data["lines"]
    headers = {line["text"].casefold(): line["bbox"] for line in lines.values()
               if line["text"].casefold() in {"question", "answer", "marks"}}
    if len(headers) != 3:
        return
    lower = max(box[3] for box in headers.values())
    for number, line in lines.items():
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
