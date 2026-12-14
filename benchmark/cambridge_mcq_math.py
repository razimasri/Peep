"""Recover MCQ notation from source glyphs, baselines and fraction rules."""
from collections import Counter, defaultdict
import re

from importers.cambridge.layout_common import Block, centre, normalize, union
from cambridge_notation import (SCRIPT, block_glyphs, is_outline_arrow, math_bounds, nuclides,
                                 reaction_latex, script_text)
from store_paper12_math import (
    CHEMICAL_OPTION, OPERATORS, QUANTITY, RESISTANCE, SUBSCRIPTS, SUPERSCRIPTS,
    chemical_latex, glyph_box, glyphs_for_fragment, isotope_latex, quantity_latex, scripts, stacked_fraction,
)


def formula_block(page, choice, ids, anchors, text, latex, extra_boxes=()):
    box = union([tuple(glyph_box(anchors)), *extra_boxes])
    # Symbol glyphs can be as large as the variables. Choose the Latin letter
    # face when the expression contains both so mathtext can style either script.
    font = max(anchors, key=lambda glyph: (glyph[0].isascii() and glyph[0].isalpha(), glyph[4]))
    block = Block("equation", box, tuple(dict.fromkeys(ids)), choice)
    ink = math_bounds(page, anchors, extra_boxes)
    family = font[3].split(",")[0].removesuffix("MT")
    return block, (text, [(0, len(text), latex, ink, family, font[4])])


def numeric_fraction(anchors, rule, baseline, font_size):
    digits = [g for g in anchors if g[0].isdigit() and g[4] < .85 * font_size
              and rule.x0 <= centre(g[1])[0] <= rule.x1 and abs(g[2][1] - baseline) <= .65 * font_size]
    upper = [g for g in digits if g[2][1] < rule.y0]
    lower = [g for g in digits if g[2][1] > rule.y0]
    if len(upper) == len(lower) == 1 and abs(upper[0][2][0] - lower[0][2][0]) <= 1:
        return upper[0], lower[0]
    return None


def fraction_choices(page, layout, sources, rules):
    by_choice = defaultdict(list)
    for block in layout:
        anchors = sources.get(id(block), ())
        if block.choice and anchors:
            by_choice[block.choice].append((block, anchors))
    for choice, items in by_choice.items():
        anchors = [g for _, glyphs in items for g in glyphs if not g[0].isspace()]
        operators = [g for g in anchors if g[0] == "×"]
        if not operators:
            continue
        _, _, (_, baseline), _, size = operators[0]
        if any(abs(g[2][1] - baseline) > .65 * size for g in anchors):
            continue
        bars = [(rule, pair) for rule in rules if 2 <= rule.width <= size and rule.height < .8
                and (pair := numeric_fraction(anchors, rule, baseline, size)) is not None]
        if len(bars) != 1:
            continue
        bar, (top, bottom) = bars[0]
        ordered = sorted((g for g in anchors if g != bottom), key=lambda g: g[2][0])
        fragments = []
        for g in ordered:
            char = g[0]
            if g == top:
                fragments.append(char + "⁄" + bottom[0])
            elif char.isdigit() and g[4] < .85 * size and g[2][1] < baseline - 1:
                fragments.append(char.translate(SCRIPT[1]))
            else:
                fragments.append(char)
        expression = "".join(fragments)
        if not re.fullmatch(r"[a-zA-Z\d⁄×()+\-²³]+", expression) or not re.search(r"[A-Za-z]", expression):
            continue
        # A fraction rule and vertically paired glyphs establish grouping even when
        # the PDF puts the opening parenthesis on the denominator's text line.
        text = expression.replace("×", " × ")
        latex = scripts(expression, SUPERSCRIPTS, "^").translate(OPERATORS)
        latex = re.sub(r"(\d)⁄(\d)", r"\\frac{\1}{\2}", latex)
        yield [block for block, _ in items], formula_block(
            page, choice, (n for block, _ in items for n in block.lines), anchors, text, latex, (tuple(bar),),
        )


def standalone_fraction_choices(page, layout, sources, rules):
    """Recover a choice consisting of two glyph groups separated by a rule."""
    choices = defaultdict(list)
    for block in layout:
        glyphs = [g for g in sources.get(id(block), ()) if not g[0].isspace()]
        if block.choice and glyphs:
            choices[block.choice].append((block, glyphs))
    for choice, items in choices.items():
        if len(items) != 2:
            continue
        (top, numerator), (bottom, denominator) = sorted(items, key=lambda item: centre(item[0].box)[1])
        a = "".join(g[0] for g in numerator)
        b = "".join(g[0] for g in denominator)
        if not re.fullmatch(r"(?:[A-Za-z]|\d+)", a) or not re.fullmatch(r"(?:[A-Za-z]|\d+)", b):
            continue
        size = max(g[4] for g in numerator + denominator)
        upper_y = max(g[2][1] for g in numerator)
        lower_y = min(g[2][1] for g in denominator)
        if not 0 < lower_y - upper_y <= 2 * size:
            continue
        bars = [rule for rule in rules if 0 < rule.width <= 3 * size and rule.height < .8
                and upper_y < rule.y0 < lower_y
                and all(rule.x0 - 1 <= centre(glyph_box(group))[0] <= rule.x1 + 1
                        for group in (numerator, denominator))]
        if len(bars) != 1:
            continue
        yield [top, bottom], formula_block(page, choice, (*top.lines, *bottom.lines),
            numerator + denominator, f"{a}/{b}", rf"\frac{{{a}}}{{{b}}}", (tuple(bars[0]),))


def inline_fractions(page, layout, sources, rules):
    """Recover a stacked fraction when PDF lines mix its glyphs with prose."""
    used = set()
    for rule in rules:
        if not 2 <= rule.width <= 30 or rule.height >= .8:
            continue
        hits = []
        for block in layout:
            if id(block) in used or block.kind != "text" or block.owner is not None:
                continue
            for glyph in sources.get(id(block), ()):
                char, box, (_, baseline), _, size = glyph
                if (re.fullmatch(r"[A-Za-z0-9]", char) and rule.x0 - 1 <= centre(box)[0] <= rule.x1 + 1
                        and abs(baseline - rule.y0) <= size * 1.5):
                    hits.append((block, glyph))
        upper = [(b, g) for b, g in hits if g[2][1] < rule.y0]
        lower = [(b, g) for b, g in hits if g[2][1] > rule.y0]
        if len(upper) != 1 or len(lower) != 1:
            continue
        top, a = upper[0]
        bottom, b = lower[0]
        if top is bottom or top.choice != bottom.choice or rule.width > 2 * max(a[4], b[4]):
            continue
        remainder = [g for g in sources[id(top)] if g != a and not g[0].isspace()]
        if any(g[0] not in ".,;:!?" or g[2][0] < a[2][0] for g in remainder):
            continue
        base = sources[id(bottom)]
        at = base.index(b)
        prefix = "".join(g[0] for g in base[:at]).lstrip()
        suffix = "".join(g[0] for g in base[at + 1:]).rstrip()
        punctuation = "".join(g[0] for g in remainder)
        text = prefix + a[0] + "/" + b[0] + suffix + punctuation
        start, end = len(prefix), len(prefix) + 3
        anchors = [g for g in [*base, *sources[id(top)]] if not g[0].isspace()]
        box = union([tuple(glyph_box(anchors)), tuple(rule)])
        merged = Block("text", box, tuple(dict.fromkeys((*bottom.lines, *top.lines))), bottom.choice)
        ink = math_bounds(page, [a, b], (tuple(rule),))
        record = (text, [(start, end, rf"\frac{{{a[0]}}}{{{b[0]}}}", ink,
                          a[3].split(",")[0].removesuffix("MT"), max(a[4], b[4]))])
        used.update((id(top), id(bottom)))
        yield [top, bottom], (merged, record)


def fenced_fraction_choices(page, layout, sources, rules):
    """Assemble a numeric fraction enclosed by a matching pair of Symbol delimiters."""
    pieces = ("\uf8eb\uf8ec\uf8ed", "\uf8f6\uf8f7\uf8f8")
    candidates = [
        (block, visible) for block in layout
        if (visible := [g for g in sources.get(id(block), ()) if not g[0].isspace()])
    ]
    used = set()
    for seed, anchors in candidates:
        if not seed.choice or len(anchors) != 1 or anchors[0][0] != pieces[0][0] or anchors[0][3] != "Symbol":
            continue
        height = anchors[0][4]
        top = seed.box[1]
        same_choice = [(block, glyphs) for block, glyphs in candidates if block.choice == seed.choice
                       and top - height / 4 <= block.box[1] <= top + 2 * height]
        fences = []
        for spec in pieces:
            fence = [(block, glyphs) for block, glyphs in same_choice
                     if len(glyphs) == 1 and glyphs[0][3] == "Symbol" and glyphs[0][0] in spec]
            fence.sort(key=lambda entry: entry[0].box[1])
            if ("".join(glyphs[0][0] for _, glyphs in fence) != spec
                    or max(block.box[0] for block, _ in fence) - min(block.box[0] for block, _ in fence) > height / 4):
                break
            fences.append(fence)
        if len(fences) != 2:
            continue
        left, right = fences
        x0, x1 = left[0][0].box[2], right[0][0].box[0]
        fractions = [(block, glyphs) for block, glyphs in same_choice
                     if x0 <= centre(block.box)[0] <= x1 and all(g[0].isdigit() for g in glyphs)]
        fractions.sort(key=lambda entry: entry[0].box[1])
        if len(fractions) != 2:
            continue
        (upper, numer), (lower, denom) = fractions
        bars = [rule for rule in rules if rule.height <= height / 10 and x0 - 1 <= rule.x0 < rule.x1 <= x1 + 1
                and numer[0][2][1] < rule.y0 < denom[0][2][1]
                and rule.x0 <= centre(upper.box)[0] <= rule.x1 and rule.x0 <= centre(lower.box)[0] <= rule.x1]
        if len(bars) != 1:
            continue
        unit = [(block, glyphs) for block, glyphs in candidates if id(block) not in used
                and right[0][0].box[2] <= block.box[0] <= right[0][0].box[2] + height / 2
                and abs(glyphs[0][2][1] - bars[0].y0) <= height / 2
                and re.fullmatch(r"[A-Za-z]{1,3}", "".join(g[0] for g in glyphs))]
        if len(unit) > 1:
            continue
        a, b = ("".join(g[0] for g in number) for number in (numer, denom))
        text = f"({a}/{b})"
        latex = rf"\left(\frac{{{a}}}{{{b}}}\right)"
        if unit:
            value = "".join(g[0] for g in unit[0][1])
            text += f" {value}"
            latex += rf"\,\mathrm{{{value}}}"
        items = [*left, *right, *fractions, *unit]
        if any(id(block) in used for block, _ in items):
            continue
        used.update(id(block) for block, _ in items)
        yield [block for block, _ in items], formula_block(
            page, seed.choice, (n for block, _ in items for n in block.lines),
            [g for _, glyphs in items for g in glyphs], text, latex, (tuple(bars[0]),),
        )


def decay_equations(page, layout, lines, glyphs, arrows):
    for arrow in layout:
        if arrow.kind != "figure" or arrow.rasters or not any(
            max(abs(a - b) for a, b in zip(arrow.box, path["rect"])) < .25 for path in arrows
        ):
            continue
        _, middle = centre(arrow.box)
        height = arrow.box[3] - arrow.box[1]
        items = []
        for block in layout:
            if (block.kind != "text" or block.choice != arrow.choice or len(block.lines) != 1
                    or block.owner not in (None, arrow) or abs(centre(block.box)[1] - middle) > 2 * height):
                continue
            anchors = block_glyphs(block, lines, glyphs)
            if anchors and all(abs(glyph[2][1] - middle) <= 2 * height for glyph in anchors):
                items.append((block, anchors))
        anchors = [glyph for _, group in items for glyph in group]
        used = set()
        atoms = []
        for group, text, latex in nuclides(anchors):
            if group & used:
                break
            used.update(group)
            atoms.append((min(g[1][0] for g in group), max(g[1][2] for g in group), text, latex))
        left = [atom for atom in atoms if atom[1] <= arrow.box[0]]
        right = sorted(atom for atom in atoms if atom[0] >= arrow.box[2])
        if len(left) != 1 or not right or len(left) + len(right) != len(atoms):
            continue
        separators = sorted((glyph for glyph in anchors if glyph not in used), key=lambda glyph: glyph[2][0])
        if len(separators) != len(right) - 1 or any(
            sign[0] != "+" or not first[1] <= sign[2][0] <= second[0]
            for sign, first, second in zip(separators, right, right[1:])
        ):
            continue
        text = left[0][2] + " → " + " + ".join(atom[2] for atom in right)
        latex = left[0][3] + r" \longrightarrow " + " + ".join(atom[3] for atom in right)
        yield [arrow, *(block for block, _ in items)], formula_block(
            page, arrow.choice, (n for block, _ in items for n in block.lines), anchors, text, latex, (arrow.box,),
        )


def annotated_reactions(page, layout, lines, sources, paths):
    """Recover a reaction with text above or below a drawn arrow."""
    available = [b for b in layout if b.kind == "text" and b.owner is None
                 and len(b.lines) == 1 and sources.get(id(b))]
    for path in paths:
        rect = path["rect"]
        if (path["type"] != "s" or len(path["items"]) != 1 or path["items"][0][0] != "l"
                or rect.width < 20 or rect.height > 1):
            continue
        heads = [head["rect"] for head in paths if head["type"] == "f"
                 and len(head["items"]) == 3 and all(item[0] == "l" for item in head["items"])
                 and head["rect"].x0 <= rect.x1 <= head["rect"].x1
                 and head["rect"].y0 <= rect.y0 <= head["rect"].y1]
        if len(heads) != 1:
            continue
        head = heads[0]
        mid = (rect.x0 + head.x1) / 2
        candidates = [b for b in available if b.choice is None]
        left = [b for b in candidates if 0 <= rect.x0 - b.box[2] <= 15
                and b.box[1] <= rect.y0 <= b.box[3]]
        right = [b for b in candidates if 0 <= b.box[0] - head.x1 <= 15
                 and b.box[1] <= rect.y0 <= b.box[3]]
        if len(left) != 1 or len(right) != 1:
            continue
        left, right = left[0], right[0]
        lhs, rhs = (script_text(lines[b.lines[0]]) for b in (left, right))
        if not all(re.fullmatch(r"[A-Za-z0-9₀-₉\s+()]+", value) for value in (lhs, rhs)):
            continue
        if not any(char in SUBSCRIPTS for char in lhs + rhs):
            continue
        labels = [b for b in candidates if b not in (left, right)
                  and abs(centre(b.box)[0] - mid) <= rect.width * .25
                  and re.fullmatch(r"[A-Za-z]+(?:\s+[A-Za-z]+){0,3}", script_text(lines[b.lines[0]]))]
        above = [b for b in labels if 0 <= rect.y0 - b.box[3] <= 15]
        below = [b for b in labels if 0 <= b.box[1] - rect.y0 <= 15]
        if len(above) > 1 or len(below) > 1 or not (above or below):
            continue
        top = script_text(lines[above[0].lines[0]]) if above else ""
        bottom = script_text(lines[below[0].lines[0]]) if below else ""
        arrow = r"\xrightarrow" + (rf"[\text{{{bottom}}}]" if bottom else "") + rf"{{\text{{{top}}}}}"
        text = f"{lhs} → {rhs} (" + "; ".join(value for value in (top, bottom) if value) + ")"
        latex = chemical_latex(lhs) + " " + arrow + " " + chemical_latex(rhs)
        items = [left, right, *above, *below]
        anchors = [glyph for block in items for glyph in sources[id(block)] if not glyph[0].isspace()]
        yield items, formula_block(page, None, (n for block in items for n in block.lines),
                                   anchors, text, latex, (tuple(rect), tuple(head)))


def merge_composite_math(layout, lines, glyphs, page):
    sources = {
        id(block): block_glyphs(block, lines, glyphs, spaces=True) for block in layout
        if block.kind == "text" and block.owner is None and len(block.lines) == 1
        and (not block.choice or normalize(lines[block.lines[0]]) != block.choice)
    }
    paths = page.get_drawings()
    rules = [path["rect"] for path in paths if path["type"] in {"s", "fs"}]
    consumed = set()
    replacements = []
    rendered = {}
    for inputs, (block, record) in annotated_reactions(page, layout, lines, sources, paths):
        if any(id(item) in consumed for item in inputs):
            continue
        consumed.update(map(id, inputs))
        replacements.append(block)
        rendered[id(block)] = record
    arrows = [path for path in paths if is_outline_arrow(path)]
    for inputs, (block, record) in decay_equations(page, [b for b in layout if id(b) not in consumed], lines, glyphs, arrows):
        consumed.update(map(id, inputs))
        replacements.append(block)
        rendered[id(block)] = record

    available = [block for block in layout if id(block) not in consumed]
    for inputs, (block, record) in fenced_fraction_choices(page, available, sources, rules):
        consumed.update(map(id, inputs))
        replacements.append(block)
        rendered[id(block)] = record

    available = [block for block in layout if id(block) not in consumed]
    for inputs, (block, record) in fraction_choices(page, available, sources, rules):
        consumed.update(map(id, inputs))
        replacements.append(block)
        rendered[id(block)] = record

    available = [block for block in layout if id(block) not in consumed]
    for inputs, (block, record) in standalone_fraction_choices(page, available, sources, rules):
        consumed.update(map(id, inputs))
        replacements.append(block)
        rendered[id(block)] = record

    available = [block for block in layout if id(block) not in consumed]
    for inputs, (block, record) in inline_fractions(page, available, sources, rules):
        consumed.update(map(id, inputs))
        replacements.append(block)
        rendered[id(block)] = record

    by_choice = defaultdict(list)
    for block in layout:
        if id(block) not in consumed and sources.get(id(block)):
            by_choice[block.choice].append(block)
    for choice, blocks in by_choice.items():
        anchors = [g for block in blocks for g in sources[id(block)] if not g[0].isspace()]
        used = set()
        for group, text, latex in nuclides(anchors):
            if group & used:
                continue
            used.update(group)
            ids = [n for block in blocks if group.intersection(sources[id(block)]) for n in block.lines]
            formula, record = formula_block(page, choice, ids, sorted(group, key=lambda g: g[2]), text, latex)
            replacements.append(formula)
            rendered[id(formula)] = record
        for block in blocks:
            original = sources[id(block)]
            if not used.intersection(original):
                continue
            consumed.add(id(block))
            fragment = []
            for glyph in [*original, None]:
                if glyph is not None and glyph not in used:
                    fragment.append(glyph)
                    continue
                text = "".join(g[0] for g in fragment).strip()
                if text:
                    box = tuple(glyph_box([g for g in fragment if not g[0].isspace()]))
                    rest = Block("text", box, block.lines, choice)
                    replacements.append(rest)
                    rendered[id(rest)] = text, []
                fragment.clear()
    return [block for block in layout if id(block) not in consumed] + replacements, rendered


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
        display = ()
        neighbours = [other for other in layout if other is not block and other.kind == "text"
                      and len(other.lines) == 1 and other.choice == block.choice and other.owner is None
                      and abs(centre(other.box)[1] - baseline) < 17]
        if block.choice and re.fullmatch(r"[A-Z]\s*=", value):
            close = [other for other in neighbours if block.box[2] - 1 <= other.box[0] < block.box[2] + 18
                     and re.fullmatch("[A-Z]", normalize(lines[other.lines[0]]))]
            if len(close) != 2:
                continue
            top, bottom = sorted(close, key=lambda other: other.box[1])
            fraction_glyphs = block_glyphs(top, lines, glyphs) + block_glyphs(bottom, lines, glyphs)
            combined = anchors + fraction_glyphs
            box = glyph_box(combined)
            bar = stacked_fraction(page, combined, box)
            if bar is None:
                continue
            a, b = (normalize(lines[other.lines[0]]) for other in (top, bottom))
            text = value + f" {a}/{b}"
            latex = value + rf" \frac{{{a}}}{{{b}}}"
            close = [top, bottom]
            box = union([tuple(box), (bar.x0, bar.y0, bar.x1, bar.y1)])
            ink = math_bounds(page, combined, (tuple(bar),))
            display = (
                {"latex": value, "bbox": math_bounds(page, anchors)},
                {"latex": rf"\dfrac{{{a}}}{{{b}}}", "bbox": math_bounds(page, fraction_glyphs, (tuple(bar),))},
            )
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
            combined = [*anchors, *scripts[0], *scripts[1]]
            box = tuple(glyph_box(combined))
            ink = math_bounds(page, combined)
        else:
            continue
        ids = block.lines + tuple(number for other in close for number in other.lines)
        merged = Block("equation", tuple(box), ids, block.choice, math_layout=display)
        end = len(text.rstrip(".")) if block.choice is None else len(text)
        synthetic[id(merged)] = (text, [(0, end, latex, ink,
                                         anchors[0][3].split(",")[0], max(glyph[4] for glyph in anchors))])
        blocks.append(merged)
        consumed.update(id(other) for other in [block, *close])
    return [block for block in layout if id(block) not in consumed] + blocks, synthetic


def split_offset_diagram_glyphs(layout, lines, glyphs, rendered):
    """Retain individual positions for offset glyphs joined in one PDF line."""
    result = []
    for block in layout:
        if block.kind != "text" or block.owner is None or len(block.lines) != 1:
            result.append(block)
            continue
        raw = block_glyphs(block, lines, glyphs, spaces=True)
        visible = [g for g in raw if not g[0].isspace()]
        if len(visible) != 2 or not all(re.fullmatch(r"[A-Za-z]", g[0]) for g in visible):
            result.append(block)
            continue
        first, second = visible
        size = max(first[4], second[4])
        if (not any(g[0].isspace() for g in raw[raw.index(first) + 1:raw.index(second)])
                or second[1][0] - first[1][2] < .3 * size
                or abs(first[2][1] - second[2][1]) < .3 * size):
            result.append(block)
            continue
        for glyph in visible:
            fragment = Block("text", tuple(glyph[1]), block.lines, block.choice, block.owner)
            rendered[id(fragment)] = (glyph[0], [])
            result.append(fragment)
    return result


def expressions(layout, lines, glyphs, page):
    layout, composite = merge_composite_math(layout, lines, glyphs, page)
    pending = [block for block in layout if id(block) not in composite]
    pending, reconstructed = merge_stacked(pending, lines, glyphs, page)
    layout = pending + [block for block in layout if id(block) in composite]
    option_candidates = {
        block.choice: script_text(lines[block.lines[0]]) for block in layout
        if block.choice and not block.owner and block.kind == "text" and len(block.lines) == 1
        and re.fullmatch(CHEMICAL_OPTION, script_text(lines[block.lines[0]]))
        and re.search("[A-Z]", script_text(lines[block.lines[0]]))
        and script_text(lines[block.lines[0]]) != block.choice
    }
    chemical_options = len(option_candidates) == 4 and any(
        any(char in SUBSCRIPTS for char in value) for value in option_candidates.values())
    quantity_context = any("cm³" in script_text(line) for line in lines.values())
    rendered = {**reconstructed, **composite}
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
            matches.append((0, len(text), reaction_latex(lines[block.lines[0]])))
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
            geometry.append((start, end, latex, math_bounds(page, chosen), family, max(g[4] for g in chosen)))
        if geometry and geometry[0][:2] == (0, len(text)):
            block.kind = "equation"
        rendered[id(block)] = text, geometry
    layout = split_offset_diagram_glyphs(layout, lines, glyphs, rendered)
    return sorted(layout, key=reading_position), rendered


def reading_position(block):
    group = block.owner or block
    if group.kind in {"figure", "graph"}:
        return (round(group.box[1] / 12) * 4, group.box[0], block.owner is not None,
                round(centre(block.box)[1] / 3), block.box[0])
    return round(centre(block.box)[1] / 3), block.box[0], False, 0, 0
