"""Canonical PDF page text, glyph decoding and source geometry."""
import pymupdf
from contextlib import contextmanager
from io import BytesIO
from pdf_symbols import DOT_FONT, MATH_FONT, SYMBOL_FONT, decoded_spans
from importers.pdf_structure import annotate


def split_offset_digits(line, chars):
    """Separate same-size digits that PDF text extraction joined across baselines."""
    spans = line["spans"]
    if (len(spans) != 1 or len(chars) != 2 or len(spans[0]["text"]) != 2
            or not spans[0]["text"].isdigit()
            or "".join(char["c"] for char in chars) != spans[0]["text"]):
        return [line]
    first, second = chars
    size = spans[0]["size"]
    if (abs(first["origin"][1] - second["origin"][1]) < .55 * size
            or second["bbox"][0] < first["bbox"][2] - .1):
        return [line]
    result = []
    for char in chars:
        box = tuple(round(value, 2) for value in char["bbox"])
        span = {**spans[0], "text": char["c"], "bbox": box, "origin": char["origin"]}
        result.append({**line, "text": char["c"], "bbox": box, "spans": [span]})
    return result


@contextmanager
def extraction_document(path):
    """Give both geometry readers the same unrotated PDF coordinate system.

    Rotation is a viewing instruction, not a reason to reject native text.
    Only the disposable document is changed; publication hashes the original.
    """
    import pdfplumber
    with pymupdf.open(path) as pdf:
        rotations = tuple(page.rotation for page in pdf)
        if any(rotations):
            for page in pdf:
                page.set_rotation(0)
            source = BytesIO(pdf.tobytes())
        else:
            source = path
        with pdfplumber.open(source) as plumber:
            yield pdf, plumber, rotations


def page_evidence(page):
    flags = pymupdf.TEXTFLAGS_DICT & ~pymupdf.TEXT_PRESERVE_IMAGES
    blocks = page.get_text("dict", flags=flags, sort=False)["blocks"]
    symbols = decoded_spans(page) if any(
        span["font"] == SYMBOL_FONT
        for block in blocks for line in block.get("lines", ()) for span in line["spans"]
    ) else {}
    dots = decoded_spans(page, DOT_FONT) if any(
        span["font"] == DOT_FONT and "\xab" in span["text"]
        for block in blocks for line in block.get("lines", ()) for span in line["spans"]
    ) else {}
    math_symbols = decoded_spans(page, MATH_FONT) if any(
        span["font"] == MATH_FONT
        for block in blocks for line in block.get("lines", ()) for span in line["spans"]
    ) else {}
    traced = {}
    if any(span["text"] == "\ufffd" for block in blocks for line in block.get("lines", ()) for span in line["spans"]):
        traced = {(trace["font"], origin): chr(code) for trace in page.get_texttrace()
                  for code, glyph, origin, _ in trace["chars"]
                  if glyph > 0 and 0 <= code <= 0x10FFFF and code != 0xFFFD and chr(code).isprintable()}
    lines = []
    raw_lines = {}
    if any(len(span["text"]) == 2 and span["text"].isdigit()
           and line["bbox"][3] - line["bbox"][1] > 1.5 * span["size"]
           for block in blocks for line in block.get("lines", []) for span in line["spans"]):
        raw = page.get_text("rawdict", flags=pymupdf.TEXTFLAGS_RAWDICT & ~pymupdf.TEXT_PRESERVE_IMAGES)
        raw_lines = {tuple(round(value, 2) for value in line["bbox"]):
                     [char for span in line["spans"] for char in span["chars"]]
                     for block in raw["blocks"] for line in block.get("lines", [])}
    for block in blocks:
        for line in block.get("lines", []):
            spans = [
                {"text": span["text"], "font": span["font"], "flags": span["flags"],
                 "origin": span["origin"], "size": span["size"],
                 "bbox": tuple(round(value, 2) for value in span["bbox"])}
                for span in line["spans"]
            ]
            for span in spans:
                if span["font"] == SYMBOL_FONT and span["origin"] in symbols:
                    span["decoded_text"] = symbols[span["origin"]]
                if span["font"] == DOT_FONT and "\xab" in span["text"] and span["origin"] in dots:
                    span["decoded_text"] = dots[span["origin"]]
                if span["font"] == MATH_FONT and span["origin"] in math_symbols:
                    span["decoded_text"] = math_symbols[span["origin"]]
                key = span["font"], span["origin"]
                if span["text"] == "\ufffd" and key in traced:
                    span.setdefault("decoded_text", traced[key])
            if not any(span["text"].strip() for span in spans):
                continue
            item = {
                "text": "".join(span["text"] for span in line["spans"]).strip(),
                "bbox": tuple(round(value, 2) for value in line["bbox"]),
                "direction": line["dir"],
                "spans": spans,
            }
            lines.extend(split_offset_digits(item, raw_lines.get(item["bbox"], [])))
    lines.sort(key=lambda line: (round(line["bbox"][1] / 3), line["bbox"][0]))
    # Text and drawing coordinates are unrotated even when the PDF viewer is
    # instructed to rotate the page. Store dimensions in that same space.
    source_rect = page.rect * page.derotation_matrix
    result = {
        "width": source_rect.width, "height": source_rect.height, "rotation": page.rotation,
        "printed_label": page.get_label() or None,
        "lines": {str(index): line for index, line in enumerate(lines, 1)},
    }
    structure = annotate(page, result["lines"])
    if structure is not None:
        result["pdf_structure"] = structure
    return result
