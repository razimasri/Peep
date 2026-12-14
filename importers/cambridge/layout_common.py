"""Text normalisation and page geometry shared by Cambridge layouts."""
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


def link_scale_notes(blocks, text):
    """Attach complete, nearby scale disclaimers to an unambiguous figure."""
    notes = [b for b in blocks if b.kind == 'text' and
             re.fullmatch(r'NOT\s+TO(?:\s+SCALE)?|SCALE', text.get(id(b), '').strip(), re.I)]
    figures = [b for b in blocks if b.kind in ('figure', 'graph', 'matching')]
    for note in notes:
        value = ' '.join(text[id(note)].upper().split())
        if value == 'SCALE':
            continue
        group = [note]
        height = note.box[3] - note.box[1]
        if height <= 0:
            continue
        if value == 'NOT TO':
            matches = [b for b in notes if b.choice == note.choice
                       and ' '.join(text[id(b)].upper().split()) == 'SCALE'
                       and abs(b.box[0] - note.box[0]) <= height * .3
                       and 0 < centre(b.box)[1] - centre(note.box)[1] <= height * 1.5]
            if len(matches) != 1:
                continue
            group.append(matches[0])
        box = union(b.box for b in group)
        candidates = []
        for figure in figures:
            if figure.choice != note.choice:
                continue
            a, b = figure.box, box
            dx = max(a[0] - b[2], b[0] - a[2], 0)
            dy = max(a[1] - b[3], b[1] - a[3], 0)
            if dx <= 6 * height and dy <= height:
                candidates.append((dx * dx + dy * dy, figure))
        candidates.sort(key=lambda item: item[0])
        if not candidates or (len(candidates) > 1 and candidates[1][0] - candidates[0][0] <= height * height):
            continue
        figure = candidates[0][1]
        if all(b.owner is None or b.owner is figure for b in group):
            for b in group:
                b.owner = figure


def normalize(line):
    return "".join(
        "".join(UNICODE_REPLACEMENTS.get(span["font"], {}).get(char, char)
                for char in span.get("decoded_text", span["text"]))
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
    header_rows: list | None = None
    math_layout: tuple = ()
    response_shape: str | None = None
