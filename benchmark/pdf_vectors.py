"""Keep the native PDF paths in a debugger region independently of its text and images."""
from copy import deepcopy
from pathlib import Path
import re
from xml.etree import ElementTree

import pymupdf

from debug import draw_drawing
from peep_objects import Drawing


def contained_paths(drawings, bbox, tolerance=1.25):
    bounds = pymupdf.Rect(bbox) + (-tolerance, -tolerance, tolerance, tolerance)
    return [
        (index, path) for index, path in enumerate(drawings)
        if bounds.contains(path["rect"].tl) and bounds.contains(path["rect"].br)
    ]


def place_paths(page, paths, colour=None, layer=0):
    if not paths:
        return
    shape = page.new_shape()
    drawing = Drawing([{**path, "bbox": tuple(path["rect"])} for path in paths])
    draw_drawing(shape, drawing, colour, native=True, layer=layer)
    shape.commit(overlay=True)


def write_svg(destination, page_size, bbox, paths):
    """Export geometry using source coordinates and the region as the SVG viewport."""
    with pymupdf.open() as doc:
        isolated = doc.new_page(width=page_size.width, height=page_size.height)
        place_paths(isolated, paths)
        svg = ElementTree.fromstring(isolated.get_svg_image(text_as_path=False))
    ElementTree.register_namespace("", "http://www.w3.org/2000/svg")
    bounds = pymupdf.Rect(bbox)
    svg.set("width", f"{bounds.width:.4f}pt")
    svg.set("height", f"{bounds.height:.4f}pt")
    svg.set("viewBox", f"{bounds.x0:.4f} {bounds.y0:.4f} {bounds.width:.4f} {bounds.height:.4f}")
    destination = Path(destination)
    destination.parent.mkdir(parents=True, exist_ok=True)
    ElementTree.ElementTree(svg).write(destination, encoding="utf-8", xml_declaration=True)



def vector_page(page, *, include_rasters=False):
    """Preserve PDF clip paths and patterns while leaving labels to their own layer."""
    svg = page.get_svg_image(text_as_path=False)
    # MuPDF can emit XML-forbidden control references for legacy font text.
    # Text is stored separately and never belongs to the artwork layer; remove
    # that layer before XML parsing rather than changing source glyph evidence.
    svg = re.sub(r'<text\b[^>]*>.*?</text\s*>', '', svg, flags=re.S)
    root = ElementTree.fromstring(svg)
    exclude = {"text", "foreignObject"} if include_rasters else {"text", "image", "foreignObject"}
    for node in root.iter():
        for child in list(node):
            if child.tag.rsplit("}", 1)[-1] in exclude:
                node.remove(child)
    return root


def clipped_svg(root, bbox, *, orange=False):
    """Clip the source graphics to an assigned region without dropping crossing paths."""
    svg = deepcopy(root)
    bounds = pymupdf.Rect(bbox)
    svg.set("width", f"{bounds.width:.4f}pt")
    svg.set("height", f"{bounds.height:.4f}pt")
    svg.set("viewBox", f"{bounds.x0:.4f} {bounds.y0:.4f} {bounds.width:.4f} {bounds.height:.4f}")
    if orange:
        recolor(svg)
        svg.set("fill", "#ff8000")
    ElementTree.register_namespace("", "http://www.w3.org/2000/svg")
    return ElementTree.tostring(svg, encoding="utf-8", xml_declaration=True)


def recolor(node):
    if node.tag.rsplit("}", 1)[-1] in {"clipPath", "mask"}:
        return
    for attribute in ("stroke", "fill"):
        value = node.get(attribute, "").lower()
        if value.startswith("#") and value not in {"#fff", "#ffffff"}:
            node.set(attribute, "#ff8000")
    for child in node:
        recolor(child)
