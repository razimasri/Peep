"""Verified embedded-outline weight evidence, independent of subset font names."""
from functools import lru_cache
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path

from fontTools.cffLib import CFFFontSet
from fontTools.pens.recordingPen import RecordingPen


def outline_signature(charstring):
    """Hash expanded drawing commands, not subset CIDs or subroutine numbers."""
    pen = RecordingPen()
    charstring.draw(pen)
    drawing = [(operator, tuple(tuple(round(float(v), 4) for v in point)
                               for point in points)) for operator, points in pen.value]
    return sha256(repr(drawing).encode('ascii')).hexdigest()


@lru_cache(maxsize=1)
def verified_weights():
    path = Path(__file__).with_name('font_outline_weights.json')
    return json.loads(path.read_text(encoding='utf-8'))['outlines']


@lru_cache(maxsize=16)
def cff_weights(data):
    """Return only exact, previously verified outline matches."""
    try:
        fonts = CFFFontSet()
        fonts.decompile(BytesIO(data), None)
        font = fonts[fonts.fontNames[0]]
        known = verified_weights()
        return {index: known[digest]['bold']
                for index, name in enumerate(font.charset)
                if (digest := outline_signature(font.CharStrings[name])) in known}
    except (ValueError, IndexError, KeyError, EOFError, TypeError):
        return {}


def glyph_weights(page):
    """Map source glyph origins to independently verified weight evidence."""
    references = {}
    for xref, _, _, name, *_ in page.get_fonts(full=True):
        references.setdefault(name.split('+', 1)[-1], set()).add(xref)
    weights = {}
    for name, refs in references.items():
        if len(refs) != 1:
            continue
        _, extension, _, data = page.parent.extract_font(next(iter(refs)))
        if extension in {'cff', 'cid'} and data:
            weights[name] = cff_weights(data)
    if not any(weights.values()):
        return {}
    return {(span['font'], origin): weights[span['font']][gid]
            for span in page.get_texttrace() if span['font'] in weights
            for _, gid, origin, _ in span['chars'] if gid in weights[span['font']]}
