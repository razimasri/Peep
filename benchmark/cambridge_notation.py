"""Source glyphs and mathematical notation shared by Cambridge extractors."""
from functools import lru_cache
from io import BytesIO
import re

from matplotlib.ft2font import FT2Font
try:
    from matplotlib.ft2font import LoadFlags
    NO_HINTING = LoadFlags.NO_HINTING
except ImportError:  # Pyodide's pinned matplotlib exposes FreeType flags as constants.
    from matplotlib.ft2font import LOAD_NO_HINTING as NO_HINTING
import pymupdf

from importers.cambridge.layout_common import centre, normalize, union
from importers.cambridge.unicode_map import UNICODE_REPLACEMENTS
from store_paper12_math import OPERATORS, SUBSCRIPTS, SUPERSCRIPTS, chemical_latex

SCRIPT = {
    -1: str.maketrans({digit: script for script, digit in SUBSCRIPTS.items()}),
    1: str.maketrans({digit: script for script, digit in SUPERSCRIPTS.items()}),
}


def script_fragments(line):
    normal = max(line["spans"], key=lambda span: span["size"])
    for span in line["spans"]:
        source = span.get("decoded_text", span["text"])
        text = normalize({"spans": [span]})
        shift = normal["origin"][1] - span["origin"][1]
        if span["size"] < normal["size"] * .85 and abs(shift) >= 1.1 and re.fullmatch(r"[\d+-]+", text):
            text = text.translate(SCRIPT[1 if shift > 0 else -1])
            text = source.replace(source.strip(), text)
        else:
            mapping = UNICODE_REPLACEMENTS.get(span["font"], {})
            text = "".join(mapping.get(char, char) for char in source)
        yield text, span["flags"]


def script_text(line):
    value = "".join(text for text, _ in script_fragments(line))
    return re.sub(r"\s+(?=[₀₁₂₃₄₅₆₇₈₉⁰¹²³⁴⁵⁶⁷⁸⁹])", "", value).strip()


def reaction_latex(line):
    return "".join(
        re.sub(r"[A-Za-z]+", lambda match: r"\mathit{" + match[0] + "}", text).translate(OPERATORS)
        if flags & 2 and text.strip().isalpha() else chemical_latex(text)
        for text, flags in script_fragments(line)
    ).strip()


def block_glyphs(block, lines, glyphs, *, spaces=False):
    output = []
    for number in block.lines:
        line = lines[number]
        for char, box, origin, font, size in glyphs.get(tuple(line["bbox"]), ()):
            if line.get("content_box", line["bbox"])[0] - .1 <= origin[0] and (spaces or not char.isspace()):
                output.append((UNICODE_REPLACEMENTS.get(font, {}).get(char, char), box, origin, font, size))
    return output


def glyph_key(char, origin):
    return char, round(origin[0], 2), round(origin[1], 2)


@lru_cache(maxsize=4)
def source_ink(page):
    """Read native glyph outline bounds using the PDF glyph IDs and baselines."""
    fonts = {}
    for xref, _, _, name, *_ in page.get_fonts(full=True):
        family = name.split("+", 1)[-1]
        if family in fonts:
            continue
        data = page.parent.extract_font(xref)[3]
        if data:
            try:
                fonts[family] = FT2Font(BytesIO(data))
            except RuntimeError:
                continue
    boxes = {}
    for span in page.get_texttrace():
        if span["dir"] != (1.0, 0.0):
            continue
        family = span["font"].split("+", 1)[-1]
        font = fonts.get(family)
        if font is None or not span["size"]:
            continue
        font.set_size(span["size"], 72)
        mapping = UNICODE_REPLACEMENTS.get(family, {})
        for codepoint, glyph_id, (x, y), _ in span["chars"]:
            original = chr(codepoint)
            if original.isspace() or not 0 <= glyph_id < font.num_glyphs:
                continue
            glyph = font.load_glyph(glyph_id, flags=NO_HINTING)
            left, bottom, right, top = (coordinate / 64 for coordinate in glyph.bbox)
            if left < right and bottom < top:
                boxes[glyph_key(mapping.get(original, original), (x, y))] = (x + left, y - top, x + right, y - bottom)
    return boxes


def math_bounds(page, anchors, extra_boxes=()):
    ink = source_ink(page)
    return union([*(ink.get(glyph_key(char, origin), box) for char, box, origin, *_ in anchors), *extra_boxes])


def left_script(glyphs, base, above):
    _, _, (x, baseline), _, size = base
    aligned = [
        glyph for glyph in glyphs if (glyph[0].isdigit() or (above and re.fullmatch("[a-z]", glyph[0])))
        and glyph[4] < .85 * size
        and -.5 <= x - glyph[1][2] <= .35 * size
        and 1.1 <= (baseline - glyph[2][1]) * (1 if above else -1) <= .75 * size
    ]
    aligned.sort(key=lambda glyph: abs(x - glyph[1][2]))
    if not aligned or (len(aligned) > 1 and abs(aligned[0][1][2] - aligned[1][1][2]) < .25):
        return []
    group = aligned[:1]
    if not group[0][0].isdigit():
        return group
    while True:
        left = group[0]
        preceding = [glyph for glyph in glyphs if glyph[0].isdigit() and glyph[4] == left[4]
                     and abs(glyph[2][1] - left[2][1]) < .4
                     and -.1 <= left[2][0] - glyph[1][2] <= .2 * glyph[4]]
        if len(preceding) != 1:
            return group
        group = [preceding[0], *group]


def nuclides(glyphs):
    for base in glyphs:
        char, box, (_, baseline), _, size = base
        if not re.fullmatch("[A-Zα]", char):
            continue
        mass, number = left_script(glyphs, base, True), left_script(glyphs, base, False)
        if not mass or not number:
            continue
        suffix = [g for g in glyphs if re.fullmatch("[a-z]", g[0]) and abs(g[2][1] - baseline) < .4
                  and -.2 <= g[2][0] - box[2] <= .15 * size]
        symbol = [base, *suffix] if len(suffix) == 1 else [base]
        charges = [g for g in glyphs if g[0] in "+-−–" and g[4] < .85 * size
                   and -.2 <= g[2][0] - symbol[-1][1][2] <= .35 * size
                   and 1.1 <= baseline - g[2][1] <= .75 * size]
        name = "".join(g[0] for g in symbol)
        upper = "".join(g[0] for g in mass)
        lower = "".join(g[0] for g in number)
        symbol_latex = r"\alpha" if name == "α" else r"\mathrm{" + name + "}"
        superscript = upper.translate(SCRIPT[1]) if upper.isdigit() else "^{" + upper + "}"
        text = superscript + lower.translate(SCRIPT[-1]) + name
        latex = "{}^{" + upper + "}_{" + lower + "}" + symbol_latex
        charge = charges[0] if len(charges) == 1 else None
        group = {*mass, *number, *symbol}
        if charge:
            sign = "+" if charge[0] == "+" else "-"
            text += sign.translate(SCRIPT[1])
            latex += "^{" + sign + "}"
            group.add(charge)
        yield group, text, latex


def is_outline_arrow(path):
    """Recognise a filled right-pointing arrow by its two shaft edges and tip."""
    box = path["rect"]
    if path["type"] != "f" or not 1.4 * box.height <= box.width <= 4 * box.height:
        return False
    shafts = []
    tips = []
    for item in path["items"]:
        if item[0] == "l":
            a, b = item[1:]
            if abs(a.y - b.y) < .05 and min(a.x, b.x) - box.x0 < .2 and abs(a.x - b.x) >= .65 * box.width:
                shafts.append(a.y)
        tips.extend(point for point in item[1:] if isinstance(point, pymupdf.Point)
                    and box.x1 - point.x < .2 and abs(point.y - centre(box)[1]) <= .2 * box.height)
    return len(shafts) == 2 and 0 < abs(shafts[0] - shafts[1]) <= .25 * box.height and bool(tips)
