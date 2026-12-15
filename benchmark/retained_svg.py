"""Select native SVG paint operations and render a tonal view of those operations."""
from __future__ import annotations

from base64 import b64decode, b64encode
from copy import deepcopy
from dataclasses import dataclass
from io import BytesIO
import re
from xml.etree import ElementTree as ET

import pymupdf
from PIL import Image
from svgelements import Circle, Ellipse, Line, Matrix, Path, Polygon, Polyline, Rect

from pdf_vectors import clipped_svg


XLINK = "{http://www.w3.org/1999/xlink}href"
DEFINITIONS = {"defs", "clipPath", "mask", "pattern", "linearGradient", "radialGradient", "symbol"}
SHAPES = {"rect": Rect, "image": Rect, "line": Line, "circle": Circle, "ellipse": Ellipse,
          "polygon": Polygon, "polyline": Polyline}
PAINT = {*SHAPES, "path", "use"}
VECTOR_TONE = (0.48, 0.17, 0.015)
RASTER_TONE = (0.34, 0.10, 0.54)
LUMINANCE = (.2126, .7152, .0722)
STRENGTH = .75


@dataclass(frozen=True)
class Raster:
    box: tuple
    data: bytes
    media_type: str
    paint_box: tuple | None = None

    def uri(self):
        return "data:" + self.media_type + ";base64," + b64encode(self.data).decode("ascii")


def tag(node):
    return node.tag.rsplit("}", 1)[-1]


def transform_of(node, parent):
    return Matrix(node.get("transform", "")) * parent


def bounds(node, transform, path=None):
    if path is None:
        name = tag(node)
        if name == "path":
            path = Path(node.get("d", ""))
        elif name in SHAPES:
            path = SHAPES[name](node.attrib)
        else:
            return None
    path.transform = transform
    coords = path.bbox(transformed=True)
    return pymupdf.Rect(coords) + (-.01, -.01, .01, .01) if coords else None


def capture_region(root, region, rasters, excluded_paints=()):
    """Store the accepted paints and their unchanged ancestor drawing-state groups."""
    region = pymupdf.Rect(region)
    allowed = region + (-1.25, -1.25, 1.25, 1.25)
    manifest = []
    order = 0
    definitions = {node.get("id"): node for node in root.iter() if node.get("id")}

    def clip_bounds(node, transform):
        reference = re.fullmatch(r"url\(#([^)]*)\)", node.get("clip-path", ""))
        clip = definitions.get(reference[1]) if reference else None
        if clip is None or clip.get("clipPathUnits", "userSpaceOnUse") != "userSpaceOnUse":
            return None
        transform = transform_of(clip, transform)
        parts = [
            bounds(child, transform_of(child, transform))
            for child in clip if tag(child) in PAINT
        ]
        parts = [part for part in parts if part is not None]
        if not parts or len(parts) != len(clip):
            return None
        combined = pymupdf.Rect(parts[0])
        for part in parts[1:]:
            combined |= part
        return combined

    def walk(node, parent, active_clip, inherited_fill):
        nonlocal order
        name = tag(node)
        if name in DEFINITIONS:
            return deepcopy(node)
        if name in {"text", "foreignObject", "title", "desc", "metadata"}:
            return None
        transform = transform_of(node, parent)
        if name == "use":
            reference = node.get("href", node.get(XLINK, ""))
            target = definitions.get(reference[1:]) if reference.startswith("#") else None
            if target is not None and tag(target) == "image":
                # Reused images have no local geometry. Resolve their source
                # image under the placement transform before bounds matching.
                group = ET.Element("g", {k: v for k, v in node.attrib.items()
                                          if k not in {"href", XLINK, "x", "y", "width", "height"}})
                placement = ET.SubElement(group, "g", {"transform":
                    f"translate({node.get('x', '0')},{node.get('y', '0')})"})
                image = deepcopy(target)
                image.attrib.pop("id", None)
                placement.append(image)
                return walk(group, parent, active_clip, inherited_fill)
        fill = node.get("fill", inherited_fill)
        clip = clip_bounds(node, transform)
        if clip is not None:
            active_clip = clip if active_clip is None else active_clip & clip
        if name in PAINT:
            order += 1
            box = bounds(node, transform)
            if box is None:
                return None
            source_box = pymupdf.Rect(box)
            if name != "image" and any(
                    max(abs(a - b) for a, b in zip(source_box, excluded)) <= .75
                    for excluded in excluded_paints):
                return None
            if active_clip is not None:
                box &= active_clip
            if box.is_empty or box.is_infinite:
                return None
            result = deepcopy(node)
            if name == "image":
                # Match the source painting operation to a raster already assigned to this Figure.
                def nearest(target):
                    distances = [(max(abs(a - b) for a, b in zip(raster.paint_box or raster.box, target)), raster)
                                 for raster in rasters]
                    best = min((distance for distance, _ in distances), default=2)
                    # Nearby, distinct placements are common in raster diagrams.
                    # Prefer the actual source bounds; only equally close,
                    # conflicting evidence is ambiguous.
                    return [raster for distance, raster in distances
                            if distance < 2 and distance <= best + .025]

                matches = nearest(source_box)
                if not matches:
                    matches = nearest(box)
                if not matches or any(raster != matches[0] for raster in matches[1:]):
                    return None
                href = "href" if "href" in result.attrib else XLINK
                result.set(href, matches[0].uri())
                manifest.append({"order": order, "kind": "raster", "bounds": list(box),
                                 "source_bounds": list(matches[0].box)})
                return result
            if allowed.contains(box):
                manifest.append({"order": order, "kind": "vector", "bounds": list(box)})
                return result
            if name != "path" or fill != "none" or not box.intersects(allowed):
                return None
            selected, indexes = [], []
            for index, subpath in enumerate(Path(node.get("d", "")).as_subpaths()):
                local = Path(subpath)
                commands = local.d()
                piece = bounds(node, transform, local)
                if piece is not None and active_clip is not None:
                    piece &= active_clip
                if piece is not None and not piece.is_empty and allowed.contains(piece):
                    selected.append(commands)
                    indexes.append(index)
            if not selected:
                return None
            result.set("d", " ".join(selected))
            manifest.append({"order": order, "kind": "vector", "subpaths": indexes})
            return result

        group = ET.Element(node.tag, dict(node.attrib))
        for child in node:
            retained = walk(child, transform, active_clip, fill)
            if retained is not None:
                group.append(retained)
        return group if len(group) or name == "svg" else None

    retained = walk(root, Matrix(), None, "black")
    if not manifest:
        return None, []
    ET.register_namespace("xlink", "http://www.w3.org/1999/xlink")
    return clipped_svg(retained, region), manifest


def tinted_rgb(rgb, dark):
    """Blend a luminance-ordered color ramp with the source color."""
    luminance = sum(value * weight for value, weight in zip(rgb, LUMINANCE))
    return tuple(
        value * (1 - STRENGTH) + (start + (1 - start) * luminance) * STRENGTH
        for value, start in zip(rgb, dark)
    )


def tint_color(value):
    match = re.fullmatch(r"#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})", value)
    if match is None:
        value = {"black": "#000000", "white": "#ffffff"}.get(value.lower(), value)
        match = re.fullmatch(r"#([0-9a-fA-F]{6})", value)
        if match is None:
            return value
    hex_rgb = match[1]
    if len(hex_rgb) == 3:
        hex_rgb = "".join(char * 2 for char in hex_rgb)
    values = tuple(int(hex_rgb[i:i+2], 16) / 255 for i in (0, 2, 4))
    return "#" + "".join(f"{round(channel * 255):02x}" for channel in tinted_rgb(values, VECTOR_TONE)) + hex_rgb[6:]


def tint_image(node):
    href = "href" if "href" in node.attrib else XLINK
    uri = node.get(href, "")
    if not uri.startswith("data:image/") or ";base64," not in uri:
        return
    _, encoded = uri.split(";base64,", 1)
    with Image.open(BytesIO(b64decode(encoded))) as source:
        original = source.convert("RGBA")
    matrix = tuple(
        value
        for i, start in enumerate(RASTER_TONE)
        for value in (*[
            STRENGTH * (1 - start) * weight + ((1 - STRENGTH) if i == j else 0)
            for j, weight in enumerate(LUMINANCE)
        ], STRENGTH * start * 255)
    )
    toned = original.convert("RGB").convert("RGB", matrix=matrix)
    toned.putalpha(original.getchannel("A"))
    buffer = BytesIO()
    toned.save(buffer, format="PNG")
    node.set(href, "data:image/png;base64," + b64encode(buffer.getvalue()).decode("ascii"))


def control_dependencies(root):
    nodes_by_id = {node.get("id"): node for node in root.iter() if node.get("id")}
    excluded = {node for node in root.iter() if tag(node) in {"clipPath", "mask"}}
    pending = list(excluded)
    while pending:
        parent = pending.pop()
        for node in parent.iter():
            for value in node.attrib.values():
                for reference in re.findall(r"(?:url\(#([^)]*)\)|^#([\w.-]+)$)", value):
                    target = nodes_by_id.get(reference[0] or reference[1])
                    if target is not None and target not in excluded:
                        excluded.add(target)
                        pending.append(target)
    return excluded


def tonal_svg(native):
    root = ET.fromstring(native)
    protected = control_dependencies(root)
    def tint(node):
        if node in protected:
            return
        for attribute in ("fill", "stroke", "stop-color"):
            if attribute in node.attrib:
                node.set(attribute, tint_color(node.get(attribute)))
        if tag(node) == "image":
            tint_image(node)
        for child in node:
            tint(child)

    tint(root)
    return ET.tostring(root, encoding="utf-8")


def render_tonal_svg(svg, width):
    import resvg_py
    # Render the selected SVG as a transparent overlay. The stored original stays available as SVG.
    return resvg_py.svg_to_bytes(svg_string=tonal_svg(svg).decode("utf-8"), width=max(1, round(width * 4)),
                                dpi=72.0, skip_system_fonts=True)
