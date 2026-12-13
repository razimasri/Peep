"""Canonical PDF page text, glyph decoding and source geometry."""
import pymupdf
from pdf_symbols import DOT_FONT, SYMBOL_FONT, decoded_spans
from importers.pdf_structure import annotate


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
    traced = {}
    if any(span["text"] == "\ufffd" for block in blocks for line in block.get("lines", ()) for span in line["spans"]):
        traced = {(trace["font"], origin): chr(code) for trace in page.get_texttrace()
                  for code, glyph, origin, _ in trace["chars"]
                  if glyph > 0 and 0 <= code <= 0x10FFFF and code != 0xFFFD and chr(code).isprintable()}
    lines = []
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
                key = span["font"], span["origin"]
                if span["text"] == "\ufffd" and key in traced:
                    span.setdefault("decoded_text", traced[key])
            if not any(span["text"].strip() for span in spans):
                continue
            lines.append({
                "text": "".join(span["text"] for span in line["spans"]).strip(),
                "bbox": tuple(round(value, 2) for value in line["bbox"]),
                "direction": line["dir"],
                "spans": spans,
            })
    lines.sort(key=lambda line: (round(line["bbox"][1] / 3), line["bbox"][0]))
    result = {
        "width": page.rect.width, "height": page.rect.height, "rotation": page.rotation,
        "printed_label": page.get_label() or None,
        "lines": {str(index): line for index, line in enumerate(lines, 1)},
    }
    structure = annotate(page, result["lines"])
    if structure is not None:
        result["pdf_structure"] = structure
    return result
