"""Recover symbols from embedded PDF subsets that omit Unicode mappings."""
from hashlib import sha256
from io import BytesIO

from fontTools.ttLib import TTFont, TTLibError
from fontTools.cffLib import CFFFontSet
import pymupdf


SYMBOL_FONT = "MonotypeSorts"
DOT_FONT = "Arial"
MATH_FONT = "MMBinary"
MATH_OUTLINES = {
    "7b0b1f4f49e2504876d890c24bfd1236d9e285256445e969e2860f639d7bd008": "\u00d7",
}
# Outline fingerprints of the Monotype Sorts check and ballot cross. PDF
# subsetting can renumber CIDs and glyph IDs, or remove the cmap entirely.
SYMBOL_OUTLINES = {
    "9de5500b805fff9982cd397d260c3e239205c1d3678c05cdc3c74aff48deb6bc": "\u2713",
    "347460f41d19bbce84d26b43aa12f2a3481cc6ccba550138c8280dc6d1408332": "\u2717",
}
DOT_OUTLINES = {
    "1394ff2a5f8e2dd0e71bfcb50c7917b39b30727108d78fbd3b0e78e4e8bba27e": "...",
}


def symbol_ids(data, fingerprints=None):
    fingerprints = SYMBOL_OUTLINES if fingerprints is None else fingerprints
    symbols = {}
    try:
        with TTFont(BytesIO(data)) as font:
            if "glyf" not in font:
                return symbols
            glyf = font["glyf"]
            for index, name in enumerate(font.getGlyphOrder()):
                glyph = glyf[name]
                if glyph.numberOfContours <= 0:
                    continue
                points, ends, flags = glyph.getCoordinates(glyf)
                outline = tuple(points), tuple(ends), tuple(flag & 1 for flag in flags)
                digest = sha256(repr(outline).encode("ascii")).hexdigest()
                if digest in fingerprints:
                    symbols[index] = fingerprints[digest]
    except TTLibError:
        return {}
    return symbols


def cff_symbol_ids(data):
    """Identify known CFF glyph programs without trusting their Unicode names."""
    symbols = {}
    try:
        fonts = CFFFontSet()
        fonts.decompile(BytesIO(data), None)
        font = fonts[fonts.fontNames[0]]
        for index, name in enumerate(font.charset):
            charstring = font.CharStrings[name]
            charstring.decompile()
            digest = sha256(repr(charstring.program).encode("ascii")).hexdigest()
            if digest in MATH_OUTLINES:
                symbols[index] = MATH_OUTLINES[digest]
    except (ValueError, IndexError, KeyError, EOFError, TypeError):
        return {}
    return symbols


def decoded_spans(page, font=SYMBOL_FONT):
    """Return decoded text keyed by source span origin, retaining raw evidence."""
    refs = {xref for xref, _, kind, name, *_ in page.get_fonts(full=True)
            if kind in ({"Type1"} if font == MATH_FONT else {"Type0"})
            and name.split("+", 1)[-1] == font}
    if len(refs) != 1:
        return {}
    outlines = DOT_OUTLINES if font == DOT_FONT else SYMBOL_OUTLINES
    data = page.parent.extract_font(next(iter(refs)))[3]
    symbols = cff_symbol_ids(data) if font == MATH_FONT else symbol_ids(data, outlines)
    if not symbols:
        return {}
    by_origin = {
        origin: symbols[gid]
        for span in page.get_texttrace() if span["font"] == font
        for code, gid, origin, _ in span["chars"]
        if gid in symbols and (font == MATH_FONT or code < 32 or code == 0xFFFD or 0xE000 <= code <= 0xF8FF)
    }
    flags = pymupdf.TEXTFLAGS_RAWDICT & ~pymupdf.TEXT_PRESERVE_IMAGES
    decoded = {}
    for block in page.get_text("rawdict", flags=flags)["blocks"]:
        for line in block.get("lines", ()):
            for span in line["spans"]:
                if span["font"] != font:
                    continue
                if any(char["origin"] in by_origin for char in span["chars"]):
                    decoded[span["origin"]] = "".join(
                        by_origin.get(char["origin"], char["c"]) for char in span["chars"]
                    )
    return decoded
