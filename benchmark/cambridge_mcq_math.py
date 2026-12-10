"""Recover MCQ notation from source glyphs, baselines and fraction rules."""
from collections import Counter
import re

import pymupdf

from importers.cambridge.mcq_layout import Block, centre, normalize, union
from importers.cambridge.unicode_map import UNICODE_REPLACEMENTS
from store_paper12_math import (
    CHEMICAL_OPTION, OPERATORS, QUANTITY, RESISTANCE, SUBSCRIPTS, SUPERSCRIPTS,
    chemical_latex, glyph_box, glyphs_for_fragment, isotope_latex, quantity_latex, stacked_fraction,
)

SCRIPT = {
    -1: str.maketrans({digit: script for script, digit in SUBSCRIPTS.items()}),
    1: str.maketrans({digit: script for script, digit in SUPERSCRIPTS.items()}),
}


def script_text(line):
    normal = max(line["spans"], key=lambda span: span["size"])
    fragments = []
    for span in line["spans"]:
        text = normalize({"spans": [span]})
        shift = normal["origin"][1] - span["origin"][1]
        if span["size"] < normal["size"] * .85 and abs(shift) >= 1.1 and re.fullmatch(r"[\d+-]+", text):
            text = text.translate(SCRIPT[1 if shift > 0 else -1])
            raw = span["text"]
            text = raw.replace(raw.strip(), text)
        else:
            mapping = UNICODE_REPLACEMENTS.get(span["font"], {})
            text = "".join(mapping.get(char, char) for char in span["text"])
        fragments.append(text)
    return re.sub(r"\s+(?=[₀₁₂₃₄₅₆₇₈₉⁰¹²³⁴⁵⁶⁷⁸⁹])", "", "".join(fragments)).strip()


def block_glyphs(block, lines, glyphs):
    output = []
    for number in block.lines:
        line = lines[number]
        for char, box, origin, font, size in glyphs.get(tuple(line["bbox"]), ()):
            if line.get("content_box", line["bbox"])[0] - .1 <= origin[0] and not char.isspace():
                output.append((UNICODE_REPLACEMENTS.get(font, {}).get(char, char), box, origin, font, size))
    return output


def merge_stacked(layout, lines, glyphs, page):
    synthetic = {}
    consumed = set()
    blocks = []
    for block in layout:
        if block.kind != "text" or len(block.lines) != 1 or block.owner is not None:
            continue
        value = script_text(lines[block.lines[0]])
        anchors = block_glyphs(block, lines, glyphs)
        if not anchors:
            continue
        baseline = max(anchors, key=lambda glyph: glyph[4])[2][1]
        neighbours = [other for other in layout if other is not block and other.kind == "text"
                      and len(other.lines) == 1 and other.choice == block.choice and other.owner is None
                      and abs(centre(other.box)[1] - baseline) < 17]
        if block.choice and re.fullmatch(r"[A-Z]\s*=", value):
            close = [other for other in neighbours if block.box[2] - 1 <= other.box[0] < block.box[2] + 18
                     and re.fullmatch("[A-Z]", normalize(lines[other.lines[0]]))]
            if len(close) != 2:
                continue
            top, bottom = sorted(close, key=lambda other: other.box[1])
            combined = block_glyphs(block, lines, glyphs) + block_glyphs(top, lines, glyphs) + block_glyphs(bottom, lines, glyphs)
            box = glyph_box(combined)
            bar = stacked_fraction(page, combined, box)
            if bar is None:
                continue
            a, b = (normalize(lines[other.lines[0]]) for other in (top, bottom))
            text = value + f" {a}/{b}"
            latex = value + rf" \frac{{{a}}}{{{b}}}"
            close = [top, bottom]
            box = union([tuple(box), (bar.x0, bar.y0, bar.x1, bar.y1)])
        elif block.choice is None and re.fullmatch(r"[A-Z][a-z]?\.?", value):
            close = [other for other in neighbours if block.box[0] - 14 <= other.box[0] < block.box[0]
                     and abs(other.box[2] - block.box[0]) < 4
                     and re.fullmatch(r"\d{1,3}", normalize(lines[other.lines[0]]))]
            if len(close) != 2:
                continue
            top, bottom = sorted(close, key=lambda other: other.box[1])
            scripts = [block_glyphs(other, lines, glyphs) for other in (top, bottom)]
            if not all(scripts) or not scripts[0][0][2][1] < baseline - 1 < baseline + 1 < scripts[1][0][2][1]:
                continue
            if max(glyph[4] for group in scripts for glyph in group) >= max(glyph[4] for glyph in anchors) * .85:
                continue
            a, b = (normalize(lines[other.lines[0]]) for other in (top, bottom))
            text = a.translate(SCRIPT[1]) + b.translate(SCRIPT[-1]) + value
            latex = isotope_latex(text.rstrip("."))
            close = [top, bottom]
            box = tuple(glyph_box([*anchors, *scripts[0], *scripts[1]]))
        else:
            continue
        ids = block.lines + tuple(number for other in close for number in other.lines)
        merged = Block("equation", tuple(box), ids, block.choice)
        end = len(text.rstrip(".")) if block.choice is None else len(text)
        synthetic[id(merged)] = (text, [(0, end, latex, tuple(box),
                                         anchors[0][3].split(",")[0], max(glyph[4] for glyph in anchors))])
        blocks.append(merged)
        consumed.update(id(other) for other in [block, *close])
    return [block for block in layout if id(block) not in consumed] + blocks, synthetic


def expressions(layout, lines, glyphs, page):
    layout, reconstructed = merge_stacked(layout, lines, glyphs, page)
    option_candidates = {
        block.choice: script_text(lines[block.lines[0]]) for block in layout
        if block.choice and not block.owner and block.kind == "text" and len(block.lines) == 1
        and re.fullmatch(CHEMICAL_OPTION, script_text(lines[block.lines[0]]))
        and script_text(lines[block.lines[0]]) != block.choice
    }
    chemical_options = len(option_candidates) == 4 and any(
        any(char in SUBSCRIPTS for char in value) for value in option_candidates.values())
    quantity_context = any("cm³" in script_text(line) for line in lines.values())
    rendered = dict(reconstructed)
    for block in layout:
        if id(block) in rendered or block.kind != "text" or len(block.lines) != 1:
            continue
        text = script_text(lines[block.lines[0]])
        if block.owner is not None:
            rendered[id(block)] = text, []
            continue
        anchors = block_glyphs(block, lines, glyphs)
        matches = []
        algebra = RESISTANCE.fullmatch(text) if block.choice else None
        if algebra:
            a, b, operation, c = algebra.groups()
            matches.append((0, len(text), f"{a} = {b} {operation.translate(OPERATORS)} {c}"))
        elif "→" in text and any(char in SUBSCRIPTS for char in text):
            matches.append((0, len(text), chemical_latex(text)))
        elif chemical_options and block.choice and option_candidates.get(block.choice) == text:
            matches.append((0, len(text), chemical_latex(text)))
        elif quantity_context:
            matches.extend((match.start(), match.end(), quantity_latex(match)) for match in QUANTITY.finditer(text))
        geometry = []
        for start, end, latex in matches:
            if not anchors:
                continue
            if start == 0 and end == len(text):
                chosen = anchors
            else:
                try:
                    chosen = glyphs_for_fragment(anchors, text[start:end])
                except ValueError:
                    continue
            family = Counter(glyph[3].split(",")[0] for glyph in chosen).most_common(1)[0][0]
            geometry.append((start, end, latex, tuple(glyph_box(chosen)), family, max(g[4] for g in chosen)))
        if geometry and geometry[0][:2] == (0, len(text)):
            block.kind = "equation"
        rendered[id(block)] = text, geometry
    return sorted(layout, key=reading_position), rendered


def reading_position(block):
    group = block.owner or block
    if group.kind in {"figure", "graph"}:
        return (round(group.box[1] / 12) * 4, group.box[0], block.owner is not None,
                round(centre(block.box)[1] / 3), block.box[0])
    return round(centre(block.box)[1] / 3), block.box[0], False, 0, 0
