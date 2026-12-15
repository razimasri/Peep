"""Print the March 2025 extraction over the original PDFs for visual review."""
from __future__ import annotations

import argparse
from collections import defaultdict
from contextlib import closing
from dataclasses import dataclass, replace
from difflib import SequenceMatcher
import hashlib
from html import escape
from io import BytesIO
import json
import os
from pathlib import Path
import re
import sqlite3
import sys
import textwrap
from xml.etree import ElementTree

import pymupdf

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from debug import DRAWING_COLOUR, IMAGE_COLOUR, TABLE_COLOUR, draw_bbox, draw_latex, draw_svg_region, draw_text_item, draw_tonal_figure
from peep_objects import TextItem
from question_content import QUESTION_BLOCKS
from importers.cambridge.written_layout import DOTS

from pdf_vectors import clipped_svg, contained_paths, place_paths, vector_page, write_svg


COLORS = {
    "question": (.03, .21, .79),
    "choice": IMAGE_COLOUR,
    "visual": TABLE_COLOUR,
    "figure_label": TABLE_COLOUR,
    "rubric": (.02, .36, .22),
    "reference": (.04, .32, .44),
    "continuation": (.65, .07, .17),
}
TOKEN_PATTERN = re.compile(r"\S+")
FIGURES = {"figure", "graph", "matching"}
VISUALS = FIGURES | {"table"}


@dataclass
class Paint:
    box: tuple
    text: str
    raw: str
    kind: str
    color: str
    line_ids: tuple = ()
    asset: str | None = None
    label: str = ""
    question: str | None = None
    choice: str | None = None
    block_id: int | None = None
    math: tuple = ()
    choice_marker: bool = False
    math_layout: tuple = ()
    response_shape: str | None = None


@dataclass(frozen=True)
class FigurePiece:
    figure_block_id: int
    page_index: int
    kind: str
    bbox: tuple
    data: bytes | None = None
    extension: str | None = None
    label_block_id: int | None = None


def figure_labels(items):
    figures = [item for item in items if item.kind in FIGURES and item.block_id is not None]
    owners = {}
    for item in items:
        if item.kind != "text" or not item.text or item.block_id is None:
            continue
        choice_marker = item.choice and item.text.strip().rstrip(".)") == item.choice
        if choice_marker:
            # On label-selection questions a callout is also an answer choice.
            matching = [
                figure for figure in figures if item.question == figure.question and figure.choice is None
                and item.line_ids and set(item.line_ids).issubset(figure.line_ids)
            ]
        else:
            matching = [
                figure for figure in figures if item.question == figure.question and item.choice == figure.choice
                and (pymupdf.Rect(figure.box) + (-2, -2, 2, 2)).contains(pymupdf.Rect(item.box))
            ]
        if matching:
            owners[item.block_id] = min(matching, key=lambda figure: pymupdf.Rect(figure.box).get_area()).block_id
    return owners


def region(row):
    return (row["x0"], row["y0"], row["x1"], row["y1"])


def rows_for_document(conn, document_id, revision_id=None):
    painted = defaultdict(list)
    expressions = defaultdict(list)
    if conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='content_math'").fetchone():
        for math in conn.execute(
            """SELECT m.block_id,m.char_start,m.char_end,m.latex,m.font_family,m.font_size,
                      sr.page_index,sr.x0,sr.y0,sr.x1,sr.y1
               FROM content_math m JOIN source_region sr ON sr.id=m.source_region_id
               JOIN content_block b ON b.id=m.block_id
               JOIN question_part p ON p.id=b.part_id
               WHERE sr.document_id=? AND (? IS NULL OR p.revision_id=?)
               ORDER BY m.char_start""", (document_id, revision_id, revision_id),
        ):
            expressions[math["block_id"], math["page_index"]].append(math)
    for row in conn.execute(
        f"""WITH blocks AS ({QUESTION_BLOCKS})
            SELECT sr.page_index, sr.x0, sr.y0, sr.x1, sr.y1, b.*
            FROM blocks b JOIN extraction_run er ON er.id=b.extraction_run_id
            JOIN block_source bs ON bs.block_id=b.block_id JOIN source_region sr ON sr.id=bs.region_id
            WHERE er.document_id=? AND sr.document_id=? AND (? IS NULL OR b.revision_id=?)
            ORDER BY sr.page_index, sr.y0, sr.x0, b.position""",
        (document_id, document_id, revision_id, revision_id),
    ):
        payload = json.loads(row["payload_json"])
        color = "choice" if row["label"] else "visual" if row["kind"] in VISUALS else "question"
        painted[row["page_index"]].append(Paint(
            region(row), row["plain_text"] or "", payload.get("source_text", ""), row["kind"], color,
            tuple(payload.get("line_ids", ())), row["relative_path"],
            question=row["question"], choice=row["label"], block_id=row["block_id"],
            math=tuple(expressions[row["block_id"], row["page_index"]]),
            choice_marker=payload.get("choice_marker", False),
            math_layout=tuple(payload.get("math_layout", ())),
            response_shape=payload.get("response_shape"),
        ))
    if revision_id is not None:
        return painted
    for row in conn.execute(
        """SELECT sr.page_index, sr.x0, sr.y0, sr.x1, sr.y1,
                  me.printed_label, me.maximum_marks, me.answer_text, me.rules_json
           FROM extraction_run er JOIN mark_scheme ms ON ms.extraction_run_id=er.id
           JOIN mark_entry me ON me.scheme_id=ms.id
           JOIN mark_entry_source mes ON mes.entry_id=me.id JOIN source_region sr ON sr.id=mes.region_id
           WHERE er.document_id=? ORDER BY sr.page_index, sr.y0, me.position""", (document_id,),
    ):
        rules = json.loads(row["rules_json"])
        mark = f" [{row['maximum_marks']}]" if row["maximum_marks"] is not None else ""
        key = rules.get("correct_choice")
        label = f"{row['printed_label'] or '?'}{mark}" + (f" {key}" if key else "")
        painted[row["page_index"]].append(Paint(
            region(row), row["answer_text"] or key or "", rules.get("source_text", ""), "mark", "rubric",
            tuple(rules.get("line_ids", ())), label=label,
        ))
    if not conn.execute("SELECT 1 FROM sqlite_master WHERE name='benchmark_document_record'").fetchone():
        return painted
    for row in conn.execute(
        """SELECT sr.page_index,sr.x0,sr.y0,sr.x1,sr.y1,br.kind,br.text
           FROM extraction_run er JOIN benchmark_document_record br ON br.run_id=er.id
           JOIN source_region sr ON sr.id=br.source_region_id WHERE er.document_id=?
           ORDER BY sr.page_index,sr.y0""", (document_id,),
    ):
        painted[row["page_index"]].append(Paint(
            region(row), row["text"] or "", row["text"] or "", row["kind"], "reference",
        ))
    return painted


def stored_label_owners(conn, document_id):
    owners = defaultdict(dict)
    for row in conn.execute(
        """SELECT sr.page_index,fc.label_block_id,fc.figure_block_id
           FROM figure_component fc JOIN source_region sr ON sr.id=fc.source_region_id
           WHERE sr.document_id=? AND fc.kind='label'""", (document_id,),
    ):
        owners[row["page_index"]][row["label_block_id"]] = row["figure_block_id"]
    return owners


def part_labels(conn, document_id):
    labels = defaultdict(list)
    for row in conn.execute(
        """SELECT sr.page_index,sr.y0,q.printed_label,qp.part_path,qp.maximum_marks
           FROM extraction_run er JOIN question_revision qr ON qr.extraction_run_id=er.id
           JOIN question q ON q.id=qr.question_id JOIN question_part qp ON qp.revision_id=qr.id
           JOIN part_source ps ON ps.part_id=qp.id JOIN source_region sr ON sr.id=ps.region_id
           WHERE er.document_id=? ORDER BY sr.page_index,sr.y0, length(qp.part_path)""", (document_id,),
    ):
        if not row["part_path"] or row["maximum_marks"] is None:
            continue
        suffix = "".join(f"({part})" for part in row["part_path"].split("/"))
        labels[row["page_index"]].append((row["y0"], f"{row['printed_label']}{suffix}", str(row["maximum_marks"])))
    return labels


def mcq_numbers(conn, document_id, *, include_written=False):
    labels = defaultdict(list)
    for row in conn.execute(
        """SELECT sr.page_index, sr.y0, q.printed_label
           FROM extraction_run er JOIN question_revision qr ON qr.extraction_run_id=er.id
           JOIN question q ON q.id=qr.question_id JOIN question_part qp ON qp.revision_id=qr.id
           JOIN part_source ps ON ps.part_id=qp.id JOIN source_region sr ON sr.id=ps.region_id
           WHERE er.document_id=? AND qp.part_path='' AND ps.position=0
             AND (? OR EXISTS (SELECT 1 FROM question_choice ch WHERE ch.part_id=qp.id))""",
        (document_id, include_written),
    ):
        labels[row["page_index"]].append((row["y0"], row["printed_label"]))
    return labels


def matching_source_lines(item, evidence):
    if item.line_ids:
        return [evidence[str(number)] for number in item.line_ids if str(number) in evidence]
    raw = {line.strip() for line in item.raw.splitlines() if line.strip()}
    if not raw:
        return []
    bbox = pymupdf.Rect(item.box)
    candidates = [
        line for line in evidence.values()
        if line["text"].strip() in raw and pymupdf.Rect(line["bbox"]).intersects(bbox)
    ]
    if item.kind == "mark" and item.text.strip() != item.raw.strip() and len(candidates) > 1:
        # The rubric text belongs in the answer column. The label and score are painted separately.
        body = [line for line in candidates if not re.fullmatch(
            r"\s*(?:\d{1,3}(?:\([a-z]+\))*|[A-D])\s*", line["text"]
        )]
        if body:
            candidates = body
        elif item.text.strip() in {"A", "B", "C", "D"}:
            candidates = [line for line in candidates if line["text"].strip() in {"A", "B", "C", "D"}]
    return candidates


def align_lines(text, source):
    """Assign the extracted words to physical source lines while retaining changed words."""
    destination = TOKEN_PATTERN.findall(text)
    if not destination:
        return []
    if not source:
        return [(None, text)]
    extracted_lines = [line.strip() for line in text.splitlines() if line.strip()]
    if len(extracted_lines) == len(source):
        return list(zip(source, extracted_lines))
    originals, owners = [], []
    for index, line in enumerate(source):
        words = TOKEN_PATTERN.findall(line["text"])
        originals.extend(words)
        owners.extend([index] * len(words))
    if not owners:
        return [(source[0], text)]
    assigned = defaultdict(list)
    matcher = SequenceMatcher(None, [word.casefold() for word in originals],
                              [word.casefold() for word in destination], autojunk=False)
    for action, a0, a1, b0, b1 in matcher.get_opcodes():
        if action == "delete":
            continue
        for offset, word in enumerate(destination[b0:b1]):
            source_offset = (offset * (a1 - a0) // (b1 - b0)) if a1 > a0 else 0
            owner = owners[min(a0 + source_offset, len(owners) - 1)]
            assigned[owner].append(word)
    return [(line, " ".join(assigned[index])) for index, line in enumerate(source) if assigned[index]]


@dataclass(frozen=True)
class TextAnchor:
    text: str
    position: tuple
    width: float
    size: float
    flags: int
    runs: tuple = ()
    native: tuple = ()


def text_anchor(characters, runs=(), native=()):
    first, first_span = characters[0]
    last, _ = characters[-1]
    return TextAnchor(
        "".join(char["c"] for char, _ in characters),
        tuple(first["origin"]),
        max(.1, last["bbox"][2] - first["bbox"][0]),
        first_span["size"],
        first_span["flags"],
        runs,
        native,
    )


def word_from_characters(characters, native):
    groups = []
    for char, span in characters:
        style = span["font"], span["size"], span["flags"], round(char["origin"][1], 2)
        if not groups or groups[-1][0] != style:
            groups.append((style, []))
        groups[-1][1].append((char, span))
    runs = []
    for _, group in groups:
        outlines = tuple(
            native.get((span["font"], char["c"], round(char["origin"][0], 2), round(char["origin"][1], 2)))
            for char, span in group
        )
        runs.append(text_anchor(group, native=outlines if all(outlines) else ()))
    return text_anchor(characters, tuple(runs))


def mixed_font_glyphs(page):
    """Find glyph outlines where a source font uses multiple designs for one letter."""
    from matplotlib.ft2font import FT2Font
    from matplotlib.path import Path as GlyphPath

    traces = [span for span in page.get_texttrace() if span["dir"] == (1, 0)]
    variants = defaultdict(set)
    for span in traces:
        for code, glyph, _, _ in span["chars"]:
            if glyph > 0 and 0 <= code <= 0x10FFFF and chr(code).isalpha():
                variants[span["font"], code].add(glyph)
    mixed = {font for (font, _), glyphs in variants.items() if len(glyphs) > 1}
    if not mixed:
        return {}
    resources = defaultdict(set)
    for xref, _, _, name, *_ in page.get_fonts(full=True):
        resources[name.split("+", 1)[-1]].add(xref)
    faces = {}
    for name in mixed:
        if len(resources[name]) == 1:
            data = page.parent.extract_font(next(iter(resources[name])))[3]
            if data:
                try:
                    faces[name] = FT2Font(BytesIO(data))
                except RuntimeError:
                    continue
    outlines = {}
    paths = {}
    for span in traces:
        name, size = span["font"], span["size"]
        if name not in faces or size <= 0:
            continue
        face = faces[name]
        face.set_size(size, 72)
        for code, glyph, origin, _ in span["chars"]:
            if not (0 < glyph < face.num_glyphs and 0 <= code <= 0x10FFFF) or chr(code).isspace():
                continue
            key = name, size, glyph
            if key not in paths:
                face.load_glyph(glyph)
                vertices, codes = face.get_path()
                paths[key] = tuple(GlyphPath(vertices, codes).iter_segments(curves=True)) if len(codes) else ()
            if paths[key]:
                x, y = origin
                outlines[name, chr(code), round(x, 2), round(y, 2)] = (origin, paths[key])
    return outlines


def paint_native_run(page, outlines, color, oc):
    from matplotlib.path import Path as GlyphPath

    shape = page.new_shape()
    for (x, y), outline in outlines:
        for coordinates, command in outline:
            points = [pymupdf.Point(x + dx, y - dy) for dx, dy in zip(coordinates[::2], coordinates[1::2])]
            if command == GlyphPath.MOVETO:
                start = previous = points[0]
            elif command == GlyphPath.CLOSEPOLY:
                shape.draw_line(previous, start)
            else:
                if command == GlyphPath.CURVE4:
                    shape.draw_bezier(previous, *points)
                elif command == GlyphPath.CURVE3:
                    control, end = points
                    shape.draw_bezier(previous, previous + (control - previous) * (2 / 3),
                                      end + (control - end) * (2 / 3), end)
                else:
                    shape.draw_line(previous, points[0])
                previous = points[-1]
    shape.finish(width=0, color=None, fill=color, closePath=False, oc=oc)
    shape.commit(overlay=True)


def reflected_text_origins(page):
    # A PDF text direction drops the handedness of its transform. The SVG
    # export retains it, including glyphs mirrored across just one axis.
    root = ElementTree.fromstring(page.get_svg_image(text_as_path=False))
    origins = set()
    for text in root.iter("{http://www.w3.org/2000/svg}text"):
        transform = re.fullmatch(r"matrix\(([^)]+)\)", text.get("transform", ""))
        if not transform:
            continue
        matrix = pymupdf.Matrix(*(float(value) for value in re.split(r"[\s,]+", transform[1].strip())))
        if matrix.a * matrix.d - matrix.b * matrix.c >= 0:
            continue
        for span in text:
            xs = span.get("x", "").split()
            ys = span.get("y", "").split()
            if not ys:
                continue
            for index, x in enumerate(xs):
                origin = pymupdf.Point(float(x), float(ys[min(index, len(ys) - 1)])) * matrix
                origins.add(tuple(round(value, 2) for value in origin))
    return origins


def original_typography(page):
    flags = pymupdf.TEXTFLAGS_RAWDICT & ~pymupdf.TEXT_PRESERVE_IMAGES
    native = mixed_font_glyphs(page)
    blocks = page.get_text("rawdict", flags=flags)["blocks"]
    reflected = reflected_text_origins(page) if any(
        line["dir"][0] < -.99 for block in blocks for line in block.get("lines", [])
    ) else set()
    typography = {}
    for block in blocks:
        for line in block.get("lines", []):
            if not line["spans"]:
                continue
            key = tuple(round(v, 2) for v in line["bbox"])
            words, characters = [], []
            for span in line["spans"]:
                for char in span["chars"]:
                    last = characters[-1][0] if characters else None
                    separated = last and char["bbox"][0] - last["bbox"][2] > span["size"] * .37
                    # An answer line can run straight into its printed unit.
                    after_dots = (char["c"].isalpha() and len(characters) >= 5
                                  and all(glyph["c"] in ".\u2026" for glyph, _ in characters[-5:]))
                    if (char["c"].isspace() or separated or after_dots) and characters:
                        words.append(word_from_characters(characters, native))
                        characters.clear()
                    if not char["c"].isspace():
                        characters.append((char, span))
            if characters:
                words.append(word_from_characters(characters, native))
            span = line["spans"][0]
            if tuple(round(value, 2) for value in span["origin"]) in reflected:
                span = {**span, "reflected": True}
            typography[key] = span, line["dir"], words
    return typography


class OverlayFonts:
    def __init__(self):
        windows_fonts = Path(os.environ.get("SystemRoot", r"C:\Windows")) / "Fonts"
        self.regular = self.load_font(windows_fonts / "arial.ttf", "helv")
        self.bold = self.load_font(windows_fonts / "arialbd.ttf", "hebo")
        self.italic = self.load_font(windows_fonts / "ariali.ttf", "heit")
        self.bold_italic = self.load_font(windows_fonts / "arialbi.ttf", "hebi")
        self.symbol = self.load_font(windows_fonts / "seguisym.ttf", "cjk")
        self.unavailable = 0

    @staticmethod
    def load_font(path, builtin):
        return pymupdf.Font(fontfile=str(path)) if path.exists() else pymupdf.Font(builtin)

    def paint(self, page, position, text, color, size, oc, *, source=None, source_width=None,
              bold=False, italic=False, direction=(1, 0), reflected=False):
        if not text:
            return
        if italic:
            font, name = (self.bold_italic, "PeepBoldItalic") if bold else (self.italic, "PeepItalic")
        else:
            font, name = (self.bold, "PeepBold") if bold else (self.regular, "PeepRegular")
        if not all(char.isspace() or font.has_glyph(ord(char)) for char in text):
            if all(char.isspace() or self.symbol.has_glyph(ord(char)) for char in text):
                font, name = self.symbol, "PeepSymbol"
            else:
                # Keep mixed scientific text readable using the wide Unicode font.
                font, name = self.symbol, "PeepSymbol"
                chars = []
                for char in text:
                    if char.isspace() or font.has_glyph(ord(char)):
                        chars.append(char)
                    else:
                        chars.append("□")
                        self.unavailable += 1
                text = "".join(chars)
        ratio = 1.0
        if source and source_width and direction[0] > .99 and abs(direction[1]) < .02:
            width = font.text_length(source, fontsize=size)
            if width > 0:
                ratio = max(.75, min(1.25, source_width / width))
        x, y = position
        item = TextItem({
            "text": text, "origin": position, "font": name, "size": size, "dir": direction,
            "flags": (16 if bold else 0) | (2 if italic else 0),
            "bbox": (x, y - size, x + font.text_length(text, fontsize=size), y),
        })
        draw_text_item(page, item, color, {}, overlay_font=font, layer=oc, horizontal_scale=ratio,
                       vertical_scale=-1 if reflected else 1)


def paint_words(page, text, source_words, fonts, color, oc):
    output = TOKEN_PATTERN.findall(text)
    original = [word.text for word in source_words]
    matcher = SequenceMatcher(None, [word.casefold() for word in original],
                              [word.casefold() for word in output], autojunk=False)
    for action, left, right, first, last in matcher.get_opcodes():
        if action == "delete":
            continue
        if action == "equal":
            for word, target in zip(source_words[left:right], output[first:last]):
                remaining = target
                for run in word.runs if len(target) == len(word.text) else (word,):
                    length = len(run.text) if len(target) == len(word.text) else len(target)
                    if run.native and remaining[:length] == run.text:
                        paint_native_run(page, run.native, color, oc)
                    else:
                        fonts.paint(page, run.position, remaining[:length], color, run.size, oc, source=run.text,
                                    source_width=run.width, bold=bool(run.flags & 16), italic=bool(run.flags & 2))
                    remaining = remaining[length:]
            continue
        anchor = source_words[min(left, len(source_words) - 1)]
        position, width, size = anchor.position, anchor.width, anchor.size
        if left >= len(source_words):
            position = position[0] + width + size * .25, position[1]
        elif action == "insert" and left > 0:
            previous = source_words[left - 1]
            position = previous.position[0] + previous.width + size * .25, position[1]
        original_text = " ".join(original[left:right])
        source_width = None
        if right > left:
            final = source_words[right - 1]
            source_width = final.position[0] + final.width - position[0]
        fonts.paint(page, position, " ".join(output[first:last]), color, size, oc,
                    source=original_text, source_width=source_width,
                    bold=bool(anchor.flags & 16), italic=bool(anchor.flags & 2))


def column_layout(text, sources):
    """Lay out delimited values using the PDF's column text anchors."""
    fields = re.split(r"\s+\|\s+", text.strip())
    if len(fields) == 1:
        return align_lines(text, sources)
    ordered = sorted(sources, key=lambda line: line["bbox"][0])
    if len(ordered) == len(fields) and all(
        left["bbox"][2] <= right["bbox"][0] for left, right in zip(ordered, ordered[1:])
    ):
        return list(zip(ordered, fields))
    return align_lines(" ".join(fields), sources)


def choice_layout(item, sources, table_choice):
    """An option marker and its cells have separate source anchors."""
    prefix = rf"^\s*{re.escape(item.choice)}[.)]?(?:\s|$)"

    def starts_marker(line):
        lead = next((span for span in line.get("spans", ()) if span["text"].strip()), None)
        # The same letter can occur in the option body, for instance a carbon atom.
        identified = item.choice_marker or (
            lead is not None and bool(lead["flags"] & 16) and re.match(prefix, lead["text"])
        )
        return identified and re.match(prefix, line["text"])

    label, body = None, []
    for line in sources:
        if (label is None and line["text"].strip().rstrip(".)") == item.choice
                and line["bbox"][0] <= item.box[0] + 4 and starts_marker(line)):
            label = line
        else:
            body.append(line)
    text = item.text
    if label is not None and not body and text.strip().rstrip(".)") == item.choice:
        text = ""
    if table_choice and re.search(r"\s+\|\s+", text):
        plan = column_layout(text, body)
    else:
        if label is None and body and starts_marker(body[0]) and not re.match(prefix, text):
            text = f"{item.choice} {text}".strip()
        plan = align_lines(text, body)
    if label is not None:
        plan.insert(0, (label, item.choice))
    return plan


def paint_mcq_number(page, label, y, evidence, typography, fonts, oc):
    candidates = [
        line for line in evidence.values()
        if line["bbox"][0] < 68 and abs(line["bbox"][1] - y) < 20
        and re.match(rf"^\s*{re.escape(label)}[.)]?(?:\s|$)", line["text"])
    ]
    if candidates:
        line = min(candidates, key=lambda entry: abs(entry["bbox"][1] - y))
        bbox = tuple(line["bbox"])
        _, _, words = typography.get(bbox, (None, None, []))
        if words and words[0].text.rstrip(".)") == label:
            word = words[0]
            fonts.paint(page, word.position, label, COLORS["question"], word.size, oc,
                        source=word.text, source_width=word.width, bold=bool(word.flags & 16),
                        italic=bool(word.flags & 2))
            return True
    return False


def paint_text(page, item, sources, typography, fonts, oc, drawn, *, masked=(), table_choice=False):
    color = COLORS[item.color]
    count = 0
    if item.choice:
        plan = choice_layout(item, sources, table_choice)
    elif item.kind == "table":
        plan = column_layout(item.text, sources)
    else:
        plan = align_lines(item.text, sources)
    for line, text in plan:
        if line is not None and tuple(line["bbox"]) in masked:
            continue
        if line is None:
            x0, y0, x1, y1 = item.box
            size = 7.5
            width = max(12, round((x1 - x0) / 4.2))
            for index, entry in enumerate(textwrap.wrap(text, width=width, break_long_words=False)):
                fonts.paint(page, (x0, y0 + size + index * (size + 1.3)), entry, color, size, oc)
                count += 1
            continue
        bbox = tuple(line["bbox"])
        key = bbox, text
        if key in drawn:
            continue
        drawn.add(key)
        span, direction, words = typography.get(bbox, (None, line.get("direction", (1, 0)), []))
        if words and direction[0] > .99 and abs(direction[1]) < .02:
            if item.kind == "text" and DOTS.search(line["text"]):
                # Several stored blocks can share this source line. Match this
                # fragment against the glyphs in its own stored source box.
                local_words = [
                    word for word in words
                    if item.box[0] <= word.position[0] + word.width / 2 <= item.box[2]
                ]
                if local_words:
                    words = local_words
            paint_words(page, text, words, fonts, color, oc)
            count += 1
            continue
        if span:
            position = tuple(span["origin"])
            size = span["size"]
            flags = span["flags"]
        else:
            size = min(16, max(5.5, (bbox[3] - bbox[1]) * .80))
            position = bbox[0], bbox[3] - size * .18
            flags = 0
        fonts.paint(page, position, text, color, size, oc, source=line["text"],
                    source_width=bbox[2] - bbox[0], bold=bool(flags & 16), italic=bool(flags & 2),
                    direction=direction, reflected=bool(span and span.get("reflected")))
        count += 1
    return count


def paint_visuals(page, items, layer, vector_dir, original, *, clip_vectors=False, library=None,
                  components=None):
    drawings = original.get_drawings()
    images = [block for block in original.get_text("dict")["blocks"] if block["type"] == 1]
    seen_paths, seen_images = set(), set()
    counts = defaultdict(int)
    page_vectors = vector_page(original) if clip_vectors else None
    for item in items:
        rectangle = pymupdf.Rect(item.box)
        svg_path = vector_dir / f"q{item.question or 'na'}-{item.kind}-{item.block_id}.svg"
        if clip_vectors:
            paths = [path for path in drawings if rectangle.intersects(path["rect"] + (-.02, -.02, .02, .02))]
            if paths:
                svg_path.parent.mkdir(parents=True, exist_ok=True)
                svg = clipped_svg(page_vectors, rectangle)
                svg_path.write_bytes(svg)
                if components is not None and item.kind in FIGURES:
                    components.append(FigurePiece(item.block_id, page.number, "vector", tuple(rectangle), svg, "svg"))
                draw_svg_region(page, clipped_svg(page_vectors, rectangle, orange=True), rectangle, layer=layer)
                counts["svg_regions"] += 1
        else:
            paths = contained_paths(drawings, rectangle)
            if paths:
                write_svg(svg_path, page.rect, rectangle, [path for _, path in paths])
                if components is not None and item.kind in FIGURES:
                    components.append(FigurePiece(item.block_id, page.number, "vector", tuple(rectangle),
                                                   svg_path.read_bytes(), "svg"))
                place_paths(page, [path for key, path in paths if key not in seen_paths], DRAWING_COLOUR, layer)
                seen_paths.update(key for key, _ in paths)
                counts["svg_regions"] += 1
        rasters = [image for image in images if rectangle.contains(image["bbox"])]
        for image in rasters:
            bounds = pymupdf.Rect(image["bbox"])
            if components is not None and item.kind in FIGURES:
                data, extension = image["image"], image["ext"]
                if image.get("mask"):
                    bitmap = pymupdf.Pixmap(data)
                    mask = pymupdf.Pixmap(image["mask"])
                    if bitmap.alpha:
                        bitmap = pymupdf.Pixmap(bitmap, 0)
                    data = pymupdf.Pixmap(bitmap, mask).tobytes("png")
                    extension = "png"
                components.append(FigurePiece(item.block_id, page.number, "raster", tuple(bounds), data, extension))
            key = image["number"]
            if key in seen_images:
                continue
            seen_images.add(key)
            page.insert_image(bounds, stream=image["image"], mask=image.get("mask"),
                              overlay=True, oc=layer, keep_proportion=False)
            shape = page.new_shape()
            draw_bbox(shape, bounds, IMAGE_COLOUR, width=.55, layer=layer)
            shape.commit(overlay=True)
            counts["raster_images"] += 1
        if not paths and not rasters and item.kind != "table" and item.asset:
            page.insert_image(rectangle, filename=str(library / item.asset), overlay=True, oc=layer,
                              keep_proportion=False)
            counts["fallback_crops"] += 1
    return counts


def paint_stored_figures(page, items, layer, library, replays):
    from retained_svg import render_tonal_svg

    counts = defaultdict(int)
    for item in items:
        replay = replays.get((item.block_id, page.number, item.box))
        if replay is None:
            continue
        rect = pymupdf.Rect(item.box)
        native = replay.data if replay.data is not None else (library / replay.asset).read_bytes()
        bitmap = render_tonal_svg(native, rect.width)
        draw_tonal_figure(page, bitmap, rect, layer=layer)
        if item.kind in FIGURES:
            page.draw_rect(rect, color=DRAWING_COLOUR, width=.45, overlay=True, oc=layer)
        counts["replayed_figures"] += 1
        for paint in replay.paints:
            counts["retained_" + paint["kind"]] += 1
    return counts


def render_document(source, destination, evidence, painted, labels, numbers, continuations, fonts,
                    *, clip_vectors=False, library=None, components=None, stored_replays=None,
                    label_owners=None, paint_saved_visuals=None):
    actual = defaultdict(int)
    focus = {item.page - 1: item for item in continuations}
    def open_source():
        return pymupdf.open(stream=source, filetype="pdf") if isinstance(source, bytes) else pymupdf.open(source)

    selected = []
    with open_source() as pdf, open_source() as original:
        layer = pdf.add_ocg("Peep extracted information", on=True)
        for page in pdf:
            page_index = page.number
            items = painted.get(page_index, [])
            parts = labels.get(page_index, [])
            label = focus.get(page_index)
            root_numbers = numbers.get(page_index, [])
            if destination is None:
                if str(page_index + 1) not in evidence:
                    continue
            elif not items and not parts and not root_numbers and label is None:
                continue
            selected.append(page_index)
            typography = original_typography(page)
            lines = evidence[str(page_index + 1)]["lines"]
            visual_items = [item for item in items if item.kind in VISUALS and item.block_id is not None]
            page.draw_rect(page.rect, color=None, fill=(1, 1, 1), fill_opacity=.53, width=0, overlay=True, oc=layer)
            fonts.paint(page, (13, 14), "PEEP EXTRACTED OVERLAY", COLORS["reference"], 6, layer, bold=True)
            if visual_items or paint_saved_visuals is not None:
                if paint_saved_visuals is not None:
                    visual_counts = paint_saved_visuals(page, layer)
                elif stored_replays is not None:
                    visual_counts = paint_stored_figures(page, visual_items, layer, library, stored_replays)
                else:
                    visual_counts = paint_visuals(
                        page, visual_items, layer, destination.parent / (source.stem + "-vectors"),
                        original[page_index], clip_vectors=clip_vectors, library=library, components=components,
                    )
                for key, count in visual_counts.items():
                    actual[key] += count
            table_questions = {item.question for item in visual_items if item.kind == "table"}
            masked_by_question = defaultdict(set)
            for item in items:
                if item.choice and item.question in table_questions:
                    masked_by_question[item.question].update(
                        tuple(line["bbox"]) for line in matching_source_lines(item, lines)
                    )
            for y, number in root_numbers:
                actual["question_numbers"] += paint_mcq_number(page, number, y, lines, typography, fonts, layer)
            owners = figure_labels(items) if label_owners is None else label_owners.get(page_index, {})
            owned_boxes = defaultdict(set)
            for item in items:
                if item.block_id in owners:
                    owner = owners[item.block_id]
                    owned_boxes[owner].update(tuple(line["bbox"]) for line in matching_source_lines(item, lines))
                    if components is not None:
                        components.append(FigurePiece(owner, page_index, "label", item.box, label_block_id=item.block_id))
            drawn = set()
            for item in items:
                if item.kind != "response_space":
                    source_lines = matching_source_lines(item, lines)
                    masked = masked_by_question[item.question] if item.kind == "table" and not item.choice else ()
                    text_item = item
                    if item.block_id in owners or item.kind in FIGURES:
                        text_item = replace(item, color="figure_label")
                    if item.kind in FIGURES:
                        masked = owned_boxes[item.block_id]
                    if item.math:
                        text = item.text
                        for math in reversed(item.math):
                            text = text[:math["char_start"]] + text[math["char_end"]:]
                        text_item = replace(text_item, text=text)
                    actual["text_lines"] += paint_text(
                        page, text_item, source_lines, typography, fonts, layer, drawn,
                        masked=masked, table_choice=item.question in table_questions,
                    )
                    for math in item.math:
                        pieces = item.math_layout if len(item.math) == 1 and item.math_layout else (
                            {"latex": math["latex"], "bbox": region(math)},
                        )
                        for piece in pieces:
                            draw_latex(page, piece["latex"], piece["bbox"], COLORS[text_item.color],
                                       font_family=math["font_family"], size=math["font_size"], layer=layer)
                        actual["latex_expressions"] += 1
                elif item.response_shape == "box":
                    page.draw_rect(item.box, color=COLORS["reference"], width=.45, overlay=True, oc=layer)
                else:
                    dotted = item.response_shape == "dotted"
                    page.draw_line(
                        (item.box[0], item.box[3]), (item.box[2], item.box[3]),
                        color=COLORS["reference"], width=.8 if dotted else .4,
                        stroke_opacity=.85 if dotted else .55, overlay=True, oc=layer,
                    )
                if item.label:
                    fonts.paint(page, (10, max(23, item.box[1] + 7)), item.label,
                                COLORS["rubric"], 5.3, layer, bold=True)
            marks_drawn = set()
            for y, part, maximum in parts:
                key = round(y), part, maximum
                if key in marks_drawn or (label and part == label.label):
                    continue
                marks_drawn.add(key)
                fonts.paint(page, (8, y + 6), f"{part} [{maximum}]", COLORS["question"], 6.2, layer, bold=True)
            if label:
                stamp = f"CONTINUED: {label.label} FROM PDF PAGE {label.page - 1}"
                fonts.paint(page, (page.rect.width - 179, 14), stamp, COLORS["continuation"], 7.1, layer, bold=True)
                actual["continuations"] += 1
        if destination is None:
            pdf.select(selected)
        if hasattr(pdf, "subset_fonts"):
            pdf.subset_fonts()
        if destination is None:
            return pdf.tobytes(garbage=3, deflate=True)
        temporary = destination.with_suffix(".build.pdf")
        pdf.save(temporary, garbage=3, deflate=True)
    temporary.replace(destination)
    return dict(actual)


def write_index(documents, statistics, continuation_map, REVIEW):
    links = []
    for name in documents:
        stem = Path(name).stem
        stats = statistics[stem]
        summary = f'{stats.get("text_lines", 0)} extracted lines'
        if stats.get("visual_regions"):
            summary += f' · {stats["visual_regions"]} placed visual regions'
        links.append(f'<li><a href="overlaid/{stem}-overlay.pdf">{escape(stem)}</a><span>{summary}</span></li>')
    continuation_links = [
        f'<li><a href="overlaid/{item.stem}-overlay.pdf#page={item.page}">'
        f'Paper {item.component}, page {item.page}</a><span>{item.label} from page {item.page - 1}</span></li>'
        for items in continuation_map.values() for item in items
    ]
    content = f"""<!doctype html><html lang="en"><meta charset="utf-8">
<title>Peep · 0654 March 2025 printed overlay review</title>
<style>
body{{color:#172133;background:#f7f8fa;font:16px/1.5 system-ui,sans-serif;margin:3rem auto;padding:0 1rem;max-width:45rem}}
li{{padding:.55rem .75rem;display:flex;gap:1rem;justify-content:space-between;border-bottom:1px solid #e0e4ea}}
ul{{padding:0;background:white;border:1px solid #e0e4ea;border-radius:.45rem}}
li:last-child{{border-bottom:0}}span{{text-align:right;color:#47566a}}a{{color:#143da1}}h1{{line-height:1.1}}
</style>
<h1>March 2025 printed overlay review</h1>
<p>The gray page is the original. Blue and purple text is the extraction printed in place. Visual crops
are placed back into their source regions, and green shows the extracted marking text and scores.
If your PDF viewer supports layers, toggle <strong>Peep extracted information</strong> to compare.</p>
<p>Review by exception. If you see a clash or a wrong assignment, note the paper, PDF page and
correction in chat or in a PDF comment.</p>
<h2>Page continuations</h2><p>The seven earlier flags resolve to these six page locations.</p>
<ul>{"".join(continuation_links)}</ul>
<h2>Open a review PDF</h2><ul>{"".join(links)}</ul></html>"""
    (REVIEW / "printed-overlay.html").write_text(content, encoding="utf-8")
    old = REVIEW / "index.html"
    if old.exists():
        text = old.read_text(encoding="utf-8")
        link = '<p><strong><a href="printed-overlay.html">Open the printed PDF overlays for visual review</a></strong></p>'
        if link not in text:
            text = text.replace("<h1>0654 February/March 2025 · Review packet</h1>",
                                "<h1>0654 February/March 2025 · Review packet</h1>" + link, 1)
            old.write_text(text, encoding="utf-8")


def main():
    from continuations_0654_m25 import record_continuations
    from extract_0654_m25 import DATABASE, LIBRARY, REVIEW, WORK

    OVERLAYS = REVIEW / "overlaid"
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--document", help="Render one document by its filename stem.")
    args = parser.parse_args()
    OVERLAYS.mkdir(parents=True, exist_ok=True)
    statistics = {}
    fonts = OverlayFonts()
    with closing(sqlite3.connect(DATABASE)) as conn, conn:
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys=ON")
        continuation_map = record_continuations(conn)
        documents = conn.execute(
            """SELECT d.id,d.original_filename,f.relative_path,f.sha256
               FROM document d JOIN local_file f ON f.id=d.file_id ORDER BY d.original_filename"""
        ).fetchall()
        for document in documents:
            name = document["original_filename"]
            stem = Path(name).stem
            if args.document and stem != args.document:
                continue
            source = LIBRARY / document["relative_path"]
            if hashlib.sha256(source.read_bytes()).hexdigest() != document["sha256"]:
                raise ValueError(f"Source copy changed for {stem}.")
            spec = json.loads((WORK / stem / "evidence.json").read_text(encoding="utf-8"))
            if spec["sha256"] != document["sha256"]:
                raise ValueError(f"Text evidence does not match {stem}.")
            painted = rows_for_document(conn, document["id"])
            labels = part_labels(conn, document["id"])
            statistics[stem] = render_document(
                source, OVERLAYS / f"{stem}-overlay.pdf", spec["pages"], painted,
                labels, mcq_numbers(conn, document["id"]), continuation_map.get(stem, []), fonts, library=LIBRARY,
            )
            print(stem, json.dumps(statistics[stem], ensure_ascii=True), flush=True)
        if conn.execute("PRAGMA foreign_key_check").fetchall():
            raise ValueError("Benchmark failed its foreign-key check.")
    if args.document and not statistics:
        parser.error("Document was not found.")
    if not args.document:
        write_index([doc["original_filename"] for doc in documents], statistics, continuation_map, REVIEW)
    print(f"Font placeholders for unsupported characters: {fonts.unavailable}", flush=True)
    print(f"Overlays: {OVERLAYS}", flush=True)


if __name__ == "__main__":
    main()
