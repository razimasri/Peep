"""Text normalisation and page geometry shared by Cambridge layouts."""
from dataclasses import dataclass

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
