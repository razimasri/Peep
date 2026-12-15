"""Source-anchored choices and mathematical notation for written papers."""
from collections import defaultdict
import re
import pymupdf

from cambridge_notation import (
    block_glyphs, is_outline_arrow, math_bounds, nuclides, reaction_latex, script_fragments, script_text,
)
from importers.cambridge.layout_common import Block, centre, normalize, union
from importers.cambridge.written_layout import DOTS, owned_at
from store_paper12_math import OPERATORS, SUBSCRIPTS, SUPERSCRIPTS, glyph_box, scripts


def record_math(part, page, box, ids, text, latex, font="Arial", size=11, choice=None, layout=()):
    block = Block("equation", tuple(box), tuple(dict.fromkeys(ids)), choice, math_layout=layout)
    part.blocks[page].append(block)
    part.text_overrides[id(block)] = text
    part.formulas[id(block)] = [(0, len(text), latex, tuple(box), font, size)]
    return block


def checkbox_rows(paths, boundaries, page):
    groups = defaultdict(list)
    for path in paths:
        box = path["rect"]
        if (path["type"] == "s" and len(path["items"]) == 1 and path["items"][0][0] == "re"
                and 8 < box.width < 30 and abs(box.width - box.height) < 1):
            owner = owned_at(boundaries, centre(box)[1])
            if owner is not None:
                groups[id(owner)].append(path)
    for part in {id(part): part for _, part in boundaries if part is not None}.values():
        blocks = part.blocks[page]
        prompt = " ".join(part.text_overrides.get(id(block), "") for block in blocks)
        if not re.search(r"\bTick\b", prompt, re.I):
            continue
        squares = sorted(groups[id(part)], key=lambda path: path["rect"].y0)
        if len(squares) < 2 or max(s["rect"].x0 for s in squares) - min(s["rect"].x0 for s in squares) > 3:
            continue
        yield part, squares


def tick_options(page, boundaries, paths, arrows):
    excluded = set()
    for part, squares in checkbox_rows(paths, boundaries, page):
        rows = []
        for square in squares:
            box = square["rect"]
            _, y = centre(box)
            labels = [block for block in part.blocks[page] if block.kind == "text"
                      and abs(centre(block.box)[1] - y) < box.height / 2 and block.box[2] < box.x0]
            row_arrows = [path for path in arrows if abs(centre(path["rect"])[1] - y) < box.height / 2
                          and path["rect"].x1 < box.x0]
            rows.append((square, labels, row_arrows))
        if not all(labels for _, labels, _ in rows):
            continue
        # Printed arrow chains are distinct structured alternatives, with no
        # printed labels. Ordinary ticks keep their response box on the stem.
        is_chain = all(len(links) == len(labels) - 1 > 0 for _, labels, links in rows)
        if is_chain:
            part.choices = tuple(chr(ord("A") + index) for index in range(len(rows)))
        for i, (square, labels, links) in enumerate(rows):
            choice = part.choices[i] if is_chain else None
            if choice:
                for label in labels:
                    label.choice = choice
                for path in links:
                    record_math(part, page, path["rect"], (), "→", r"\rightarrow", choice=choice)
                    excluded.add(path["seqno"])
            part.blocks[page].append(Block("response_space", tuple(square["rect"]), choice=choice, response_shape="box"))
            excluded.add(square["seqno"])
    return excluded


def chemical_piece(text):
    return bool(re.search(r"[A-Z]", text)) and not re.search(r"[a-z]{3,}", text) and not re.search(
        r"[^A-Za-z\d\u2080-\u2089()+\s−\-]", text,
    )


def arrow_equations(page, lines, glyphs, boundaries, arrows, excluded):
    for arrow in arrows:
        if arrow["seqno"] in excluded:
            continue
        box = arrow["rect"]
        part = owned_at(boundaries, centre(box)[1])
        if part is None:
            continue
        blocks = part.blocks[page.number]
        near = [block for block in blocks if block.kind in {"text", "response_space"} and block.lines
                and abs(centre(block.box)[1] - centre(box)[1]) <= 7]
        left = [block for block in near if block.box[2] <= box.x0 + .35]
        right = [block for block in near if block.box[0] >= box.x1 - .35]
        if not left or not right:
            continue

        def group_text(group):
            ids = sorted({n for block in group for n in block.lines}, key=lambda n: lines[n]["bbox"][0])
            return ids, " ".join(script_text(lines[n]) for n in ids)

        a_ids, a = group_text(left)
        b_ids, b = group_text(right)
        if chemical_piece(a) and chemical_piece(b):
            anchors = [glyph for block in left + right for glyph in block_glyphs(block, lines, glyphs)]
            if not anchors:
                continue
            latex = "".join(reaction_latex(lines[n]) for n in a_ids) + r" \rightarrow " + "".join(
                reaction_latex(lines[n]) for n in b_ids
            )
            record_math(part, page.number, math_bounds(page, anchors, (tuple(box),)), a_ids + b_ids,
                        a + " → " + b, latex, size=max(g[4] for g in anchors))
            blocks[:] = [block for block in blocks if block not in left and block not in right]
        elif DOTS.search(a) or DOTS.search(b):
            # Keep both the blank regions and the printed operation that joins them.
            record_math(part, page.number, box, (), "→", r"\rightarrow")
        else:
            continue
        excluded.add(arrow["seqno"])


def symbolic_latex(line):
    output = []
    for text, flags in script_fragments(line):
        fragment = scripts(scripts(text, SUBSCRIPTS, "_"), SUPERSCRIPTS, "^").translate(OPERATORS)
        fragment = fragment.replace("ρ", r"\rho ")
        if not flags & 2:
            fragment = re.sub(r"(?<!\\)\b(?:cm|kg|mm)\b", lambda word: r"\mathrm{" + word[0] + "}", fragment)
        output.append(fragment)
    return "".join(output).strip()


def is_assignment_arrow(path):
    box = path["rect"]
    reflected = {**path, "rect": pymupdf.Rect(-box.x1, box.y0, -box.x0, box.y1),
                 "items": [(item[0], *(pymupdf.Point(-point.x, point.y)
                                        if isinstance(point, pymupdf.Point) else point
                                        for point in item[1:])) for item in path["items"]]}
    return is_outline_arrow(reflected)


def assignment_arrows(page, boundaries, paths):
    """Recover left-pointing assignment operators between numbered code fragments."""
    excluded = set()
    for path in paths:
        box = path["rect"]
        if not is_assignment_arrow(path):
            continue
        part = owned_at(boundaries, centre(box)[1])
        if part is None:
            continue
        blocks = part.blocks[page.number]
        nearby = [block for block in blocks if block.kind == "text" and block.lines
                  and block.box[1] <= centre(box)[1] <= block.box[3]]
        left = [block for block in nearby if 0 <= box.x0 - block.box[2] <= box.width
                and re.fullmatch(r"\d{1,3}\s+(?:FOR\s+)?[A-Za-z]\w*",
                                 part.text_overrides.get(id(block), ""))]
        right = [block for block in nearby if 0 <= block.box[0] - box.x1 <= box.width]
        if len(left) != 1 or len(right) != 1:
            continue
        prefix, suffix = left[0], right[0]
        before = part.text_overrides[id(prefix)]
        after = part.text_overrides[id(suffix)]
        text = before + " ← " + after
        statement = Block("text", union((prefix.box, tuple(box), suffix.box)),
                          tuple(dict.fromkeys((*prefix.lines, *suffix.lines))))
        blocks.remove(prefix)
        blocks.remove(suffix)
        blocks.append(statement)
        part.text_overrides[id(statement)] = text
        start = len(before) + 1
        part.formulas[id(statement)] = [(start, start + 1, r"\leftarrow", tuple(box), "Courier New", 11)]
        excluded.add(path["seqno"])
    return excluded


def embedded_assignment_arrows(page, lines, glyphs, parts, paths):
    """Restore assignment arrows drawn in the blank within a text label."""
    arrows = [path for path in paths if is_assignment_arrow(path)]
    for part in parts.values():
        for block in part.blocks[page.number]:
            if block.kind != "text" or len(block.lines) != 1 or id(block) in part.formulas:
                continue
            for arrow in arrows:
                box = arrow["rect"]
                if not (block.box[0] < box.x0 < box.x1 < block.box[2]
                        and block.box[1] <= centre(box)[1] <= block.box[3]):
                    continue
                anchors = block_glyphs(block, lines, glyphs, spaces=True)
                before = "".join(g[0] for g in anchors if g[1][2] <= box.x0 + .2).rstrip()
                after = "".join(g[0] for g in anchors if g[1][0] >= box.x1 - .2).lstrip()
                if not re.fullmatch(r"[A-Za-z]\w*", before) or not after:
                    continue
                part.text_overrides[id(block)] = before + " ← " + after
                start = len(before) + 1
                part.formulas[id(block)] = [(start, start + 1, r"\leftarrow", tuple(box), "Courier New", 11)]
                break


def displayed_notation(page, lines, glyphs, parts, paths):
    for part in parts.values():
        blocks = part.blocks[page.number]
        found = []
        for block in blocks:
            if block.kind != "text" or block.owner is not None or len(block.lines) != 1:
                continue
            line = lines[block.lines[0]]
            text = script_text(line)
            # A displayed symbolic equation has a variable to the left of = and
            # a short expression to the right, with no prose or answer dots.
            if not re.fullmatch(r"[A-Za-zρ][₀-₉a-z]?\s*=\s*[A-Za-zρ₀-₉\d\s×*/+−–\-]+", text):
                continue
            anchors = block_glyphs(block, lines, glyphs)
            if not anchors:
                continue
            latex = symbolic_latex(line)
            numerator = next((g for g in reversed(anchors) if g[0].isalpha()), None)
            denominator = next((other for other in blocks if other is not block and other.kind == "text"
                                and len(other.lines) == 1 and 0 < centre(other.box)[1] - centre(block.box)[1] < 18
                                and abs(other.box[0] - numerator[2][0]) < 8
                                and re.fullmatch(r"[A-Za-zρ][₀-₉]?", script_text(lines[other.lines[0]]))), None) if numerator else None
            consumed = [block]
            extra_boxes = ()
            ids = list(block.lines)
            if denominator is not None:
                rule = next((path["rect"] for path in paths if path["type"] == "s"
                             and path["rect"].height < .2 and 5 <= path["rect"].width <= 22
                             and path["rect"].x0 <= numerator[2][0] <= path["rect"].x1
                             and numerator[2][1] < path["rect"].y0 < centre(denominator.box)[1]), None)
                if rule is not None:
                    tail = lines[denominator.lines[0]]
                    latex = latex.rsplit("=", 1)[0] + rf"= \frac{{{numerator[0]}}}{{{symbolic_latex(tail)}}}"
                    text += " / " + script_text(tail)
                    anchors += block_glyphs(denominator, lines, glyphs)
                    ids.extend(denominator.lines)
                    extra_boxes = (tuple(rule),)
                    consumed.append(denominator)
            found.append((consumed, math_bounds(page, anchors, extra_boxes), ids, text, latex, max(g[4] for g in anchors)))
        for consumed, box, ids, text, latex, size in found:
            blocks[:] = [block for block in blocks if block not in consumed]
            record_math(part, page.number, box, ids, text, latex, size=size)


def embedded_nuclides(page, lines, glyphs, parts):
    """Reattach raised and lowered indices to their symbol across source lines and parts."""
    by_question = defaultdict(list)
    for part in parts.values():
        for block in part.blocks[page.number]:
            if block.kind != "text" or block.choice or len(block.lines) != 1:
                continue
            anchors = [glyph for glyph in block_glyphs(block, lines, glyphs, spaces=True)
                       if block.box[0] - .12 <= glyph[2][0] < block.box[2] - .05]
            if anchors:
                by_question[part.question].append((part, block, anchors))
    owned_lines = {number for entries in by_question.values() for _, block, _ in entries for number in block.lines}
    # A leading mass number can sit above the question marker and have no
    # text block. Let the nuclide geometry check pair that isolated digit run.
    detached = {
        glyph: number
        for number, line in lines.items()
        if number not in owned_lines and re.fullmatch(r"\d+", line["text"].strip())
        for glyph in glyphs.get(tuple(line["bbox"]), ())
        if glyph[0].isdigit()
    }
    for entries in by_question.values():
        anchors = {glyph: part for part, _, group in entries for glyph in group if not glyph[0].isspace()}
        used = set()
        for group, text, latex in nuclides((*anchors, *detached)):
            if group & used:
                continue
            base = max(group, key=lambda glyph: (glyph[4], glyph[0].isascii() and glyph[0].isalpha()))
            ids = [number for _, block, glyphs_in_block in entries if group.intersection(glyphs_in_block)
                   for number in block.lines]
            ids.extend(number for glyph, number in detached.items() if glyph in group)
            family = base[3].split(",")[0].removesuffix("MT")
            part = anchors[base]
            record_math(part, page.number, math_bounds(page, group), ids, text, latex, family, base[4])
            used.update(group)
        for part, block, original in entries:
            if not used.intersection(original):
                continue
            part.blocks[page.number].remove(block)
            fragment = []
            for glyph in [*original, None]:
                if glyph is not None and glyph not in used:
                    fragment.append(glyph)
                    continue
                text = "".join(item[0] for item in fragment).strip()
                if text:
                    box = tuple(glyph_box([item for item in fragment if not item[0].isspace()]))
                    free = Block("text", box, block.lines)
                    part.blocks[page.number].append(free)
                    part.text_overrides[id(free)] = text
                fragment.clear()


def embedded_radicals(page, lines, glyphs, parts, paths):
    """Associate a drawn radical and its overbar with the glyphs underneath it."""
    excluded = set()
    segments = []
    for path in paths:
        if path["type"] != "s" or not path["items"] or any(item[0] != "l" for item in path["items"]):
            continue
        segments.extend((path, item[1], item[2]) for item in path["items"])
    for bar_path, a, b in segments:
        if abs(a.y - b.y) > .3 or abs(a.x - b.x) < 4:
            continue
        left, right = sorted((a.x, b.x))
        for stem_path, c, d in segments:
            top, bottom = (c, d) if c.y < d.y else (d, c)
            if (abs(top.x - left) > 1 or abs(top.y - a.y) > 1
                    or not (3 <= bottom.y - top.y <= 20) or bottom.x >= top.x - 1):
                continue
            hooks = [(path, e, f) for path, e, f in segments
                     if path is not stem_path and min(abs(e.x-bottom.x)+abs(e.y-bottom.y),
                                                      abs(f.x-bottom.x)+abs(f.y-bottom.y)) < 1.2
                     and min(e.x, f.x) < bottom.x - .5]
            if not hooks:
                continue
            for part in parts.values():
                for block in part.blocks[page.number]:
                    if block.kind != "text" or len(block.lines) != 1 or id(block) in part.formulas:
                        continue
                    anchors = block_glyphs(block, lines, glyphs, spaces=True)
                    operand = [g for g in anchors if left - .5 <= g[2][0] < right + .5
                               and a.y <= g[2][1] <= bottom.y + 3 and not g[0].isspace()]
                    value = "".join(g[0] for g in operand)
                    text = part.text_overrides.get(id(block), "")
                    if not re.fullmatch(r"[0-9]+(?:\.[0-9]+)?", value) or text.count(value) != 1:
                        continue
                    start = text.index(value)
                    part.text_overrides[id(block)] = text[:start] + "\u221a" + text[start:]
                    box = (min(hooks[0][1].x, hooks[0][2].x), a.y, right, bottom.y)
                    part.formulas[id(block)] = [(start, start + len(value) + 1, r"\sqrt{" + value + "}", box,
                                                  operand[0][3], operand[0][4])]
                    excluded.update((bar_path["seqno"], stem_path["seqno"], hooks[0][0]["seqno"]))
                    break
    return excluded


def prose_fraction(part, blocks, lines, bar):
    """Recover a fraction whose two halves are embedded in separate prose runs."""
    above, below = [], []
    for block in blocks:
        if (block.kind != "text" or block.owner or len(block.lines) != 1
                or id(block) in part.formulas or not block.box[1] <= bar.y0 <= block.box[3]):
            continue
        spans = lines[block.lines[0]]["spans"]
        if len(spans) != 2:
            continue
        value = part.text_overrides.get(id(block), "").strip()
        for number, neighbour in (spans, spans[::-1]):
            digits = number["text"].strip()
            if not digits.isdecimal() or number["size"] >= .85 * neighbour["size"]:
                continue
            box = number["bbox"]
            if not (bar.x0 - 1 <= box[0] < box[2] <= bar.x1 + 1
                    and abs(centre(box)[0] - centre(bar)[0]) < number["size"] * .25):
                continue
            y = number["origin"][1]
            if (bar.y0 - number["size"] < y < bar.y0 and number is spans[0]
                    and re.fullmatch(r"\d+\s*[.,;:!?]", value)):
                above.append((block, number, digits, value[-1]))
            if (bar.y1 < y < bar.y1 + number["size"] * 1.5 and number is spans[1]
                    and value.endswith(digits) and re.search(r"[^\W\d_]\s+$", value[:-len(digits)])):
                below.append((block, number, digits, value[:-len(digits)]))
    if len(above) != 1 or len(below) != 1:
        return False
    tail, top, numerator, punctuation = above[0]
    base, bottom, denominator, prefix = below[0]
    fraction = numerator + "/" + denominator
    area = union([top["bbox"], bottom["bbox"], tuple(bar)])
    base.box = union([base.box, tail.box])
    base.lines += tail.lines
    blocks.remove(tail)
    part.text_overrides.pop(id(tail))
    part.text_overrides[id(base)] = prefix + fraction + punctuation
    part.formulas[id(base)] = [(len(prefix), len(prefix) + len(fraction),
                               rf"\frac{{{numerator}}}{{{denominator}}}", area, top["font"], top["size"])]
    return True


def stacked_numeric_fractions(page, lines, parts, paths):
    """Reconstruct numeric expressions separated by a painted fraction bar."""
    excluded = set()
    for path in paths:
        box = path["rect"]
        if not (box.width >= 4 and box.height <= 1.5 and box.width >= 6 * max(box.height, .1)):
            continue
        for part in parts.values():
            blocks = part.blocks[page.number]
            if prose_fraction(part, blocks, lines, box):
                excluded.add(path["seqno"])
                break
            rows = [[], []]
            for block in blocks:
                if block.kind != "text" or block.owner is not None or len(block.lines) != 1:
                    continue
                line = lines[block.lines[0]]
                value = part.text_overrides.get(id(block), "").strip()
                if not re.fullmatch(r"[\d+\-\u2212\u00d7\u00f7().]+", value):
                    continue
                if not box.x0 - 1 <= centre(block.box)[0] <= box.x1 + 1:
                    continue
                baseline = line["spans"][0]["origin"][1]
                size = line["spans"][0]["size"]
                if box.y0 - size * 1.5 <= baseline < box.y0:
                    rows[0].append(block)
                elif box.y1 < baseline <= box.y1 + size * 1.5:
                    rows[1].append(block)
            rows = [sorted(row, key=lambda item: item.box[0]) for row in rows]
            values = ["".join(part.text_overrides[id(block)].strip() for block in row) for row in rows]
            if not all(re.search(r"\d", value) for value in values):
                continue
            if not all(re.fullmatch(r"[+\-\u2212]?\d+(?:[+\-\u2212\u00d7\u00f7]\d+)*", value)
                       for value in values):
                continue
            consumed = rows[0] + rows[1]
            latex_values = [value.replace("\u2212", "-").replace("\u00d7", r" \times ")
                            .replace("\u00f7", r" \div ") for value in values]
            text = values[0] + "/" + values[1]
            bounds = union([tuple(box), *(block.box for block in consumed)])
            ids = [line for block in consumed for line in block.lines]
            size = max(lines[line]["spans"][0]["size"] for line in ids)
            blocks[:] = [block for block in blocks if block not in consumed]
            record_math(part, page.number, bounds, ids, text,
                        r"\frac{" + latex_values[0] + "}{" + latex_values[1] + "}", size=size)
            excluded.add(path["seqno"])
            break
    return excluded


def column_arithmetic(page, lines, parts, paths, glyphs):
    """Recognise aligned numeric operands above a printed arithmetic rule."""
    excluded = set()
    for part in parts.values():
        blocks = part.blocks[page.number]
        candidates = [b for b in blocks if b.kind == "text" and b.owner is None
                      and len(b.lines) == 1 and
                      re.fullmatch(r"[+−-]?\s*\d(?:\s*\d)*",
                                   part.text_overrides.get(id(b), "").strip())]
        for lower in candidates:
            if lower not in blocks:
                continue
            value = part.text_overrides[id(lower)].strip()
            if value[:1] not in "+−-":
                continue
            line = lines[lower.lines[0]]
            size = max(s["size"] for s in line["spans"])
            lower_digits = [g for g in glyphs.get(tuple(line["bbox"]), ()) if g[0].isdigit()]
            if not lower_digits:
                continue
            uppers = []
            for upper in candidates:
                if upper is lower or upper not in blocks:
                    continue
                top = part.text_overrides[id(upper)].strip()
                if not re.fullmatch(r"\d(?:\s*\d)*", top):
                    continue
                if not 0 <= lower.box[1] - upper.box[3] <= size:
                    continue
                digits = [g for g in glyphs.get(tuple(lines[upper.lines[0]]["bbox"]), ()) if g[0].isdigit()]
                if not digits:
                    continue
                count = min(len(digits), len(lower_digits))
                if all(abs(a[2][0] - b[2][0]) <= size * .2
                       for a, b in zip(digits[-count:], lower_digits[-count:])):
                    uppers.append(upper)
            if len(uppers) != 1:
                continue
            upper = uppers[0]
            box = union((upper.box, lower.box))
            rules = [path for path in paths if path["type"] == "s"
                     and len(path["items"]) == 1 and path["items"][0][0] == "l"
                     and abs(path["rect"].height) <= 1
                     and 0 <= path["rect"].y0 - lower.box[3] <= size
                     and abs(path["rect"].x0 - box[0]) <= size
                     and abs(path["rect"].x1 - box[2]) <= size]
            if len(rules) != 1:
                continue
            if any(b not in (upper, lower) and b.kind in ("text", "equation")
                   and box[0] < centre(b.box)[0] < box[2]
                   and box[1] < centre(b.box)[1] < box[3] for b in blocks):
                continue
            top = re.sub(r"\s+", "", part.text_overrides[id(upper)])
            bottom = re.sub(r"\s+", "", value).replace("−", "-")
            # Place-value arithmetic needs individual digit columns, not two
            # right-aligned strings: leading zeros and the operator must remain
            # visibly separate, with the rule spanning every column.
            columns = max(len(top), len(bottom) - 1)
            # KaTeX's array parser accepts l/c/r columns, not LaTeX's @{...}
            # inter-column material. Keep the canonical form within that subset.
            spec = "r" + "c" * columns
            top_row = " & ".join([""] + [""] * (columns - len(top)) + list(top))
            bottom_row = " & ".join([bottom[0]] + [""] * (columns - len(bottom) + 1) + list(bottom[1:]))
            latex = (r"\begin{array}{" + spec + "}" + top_row + r"\\" + bottom_row
                     + r"\\\hline\end{array}")
            blocks.remove(upper)
            blocks.remove(lower)
            record_math(part, page.number, union((box, tuple(rules[0]["rect"]))),
                        upper.lines + lower.lines, top + "\n" + bottom,
                        latex,
                        font=line["spans"][0]["font"], size=size)
            excluded.add(rules[0]["seqno"])
    return excluded


def split_arithmetic(page, lines, parts, glyphs=None):
    """Read interleaved number and operator spans in printed order."""
    for part in parts.values():
        blocks = part.blocks[page.number]
        rows = defaultdict(list)
        for block in blocks:
            if block.kind != "text" or block.owner is not None or len(block.lines) != 1:
                continue
            line = lines[block.lines[0]]
            value = part.text_overrides.get(id(block), "").strip()
            if value != normalize(line) or not re.fullmatch(r"[\d+\-\u2212\u00d7\u00f7\s]+", value):
                continue
            spans = line["spans"]
            baseline = round(spans[0]["origin"][1], 1)
            if all(round(span["origin"][1], 1) == baseline for span in spans):
                rows[baseline].append(block)
        for row in rows.values():
            if len(row) < 3:
                continue
            bounds = union([b.box for b in row])
            # Never join across skipped parentheses, variables or other notation.
            if any(b.kind in ("text", "equation") and b not in row
                   and bounds[0] < centre(b.box)[0] < bounds[2]
                   and bounds[1] < centre(b.box)[1] < bounds[3] for b in blocks):
                continue
            # One span may contain both operators around a separately painted
            # operand. MuPDF versions differ in how they group these spans.
            spans = []
            for block in row:
                line = lines[block.lines[0]]
                anchors = glyphs.get(tuple(line["bbox"])) if glyphs else None
                if anchors:
                    spans.extend(dict(text=char, decoded_text=char, bbox=box, origin=origin, font=font, size=size)
                                 for char, box, origin, font, size in anchors if char.strip())
                else:
                    spans.extend(s for s in line["spans"] if s["text"].strip())
            spans.sort(key=lambda s: s["origin"][0])
            size = max(s["size"] for s in spans)
            if any(b["bbox"][0] - a["bbox"][2] > size * .6 for a, b in zip(spans, spans[1:])):
                continue
            text = "".join(normalize({"spans": [s]}) for s in spans).replace("-", "\u2212")
            if not re.fullmatch(r"[+\u2212]?\d+(?:[+\u2212\u00d7\u00f7][+\u2212]?\d+)+", text):
                continue
            if not re.search(r"[\u00d7\u00f7]", text):
                continue
            latex = text.replace("\u2212", "-").replace("\u00d7", r" \times ").replace("\u00f7", r" \div ")
            blocks[:] = [block for block in blocks if block not in row]
            record_math(part, page.number, bounds, [b.lines[0] for b in row],
                        text, latex, font=spans[0]["font"], size=size)


def join_raised_powers(blocks, lines, glyphs, text):
    """Attach separately painted exponents after fractions and scripts are resolved."""
    candidates = [b for b in blocks if b.kind == "text" and b.owner is None
                  and len(b.lines) == 1 and text.get(id(b))]
    consumed = set()
    powers = str.maketrans({v: k for k, v in SUPERSCRIPTS.items()})
    for raised in sorted(candidates, key=lambda b: b.box[0]):
        if id(raised) in consumed or len(raised.lines) != 1:
            continue
        spans = lines[raised.lines[0]]["spans"]
        first = spans[0]
        exponent = first["text"].strip()
        if not re.fullmatch(r"[+-]?[0-9]+", exponent):
            continue
        styled = exponent.translate(powers)
        tail = text[id(raised)]
        if tail == exponent:
            tail = styled
        elif not tail.startswith(styled):
            continue
        for base in candidates:
            if base is raised or id(base) in consumed or len(base.lines) != 1 or base.choice != raised.choice:
                continue
            value = text[id(base)]
            if not re.search(r"[\w)]$", value):
                continue
            line = lines[base.lines[0]]
            normal = line["spans"][-1]
            size = normal["size"]
            baseline = normal["origin"][1]
            if not (-.1 * size <= first["origin"][0] - base.box[2] <= .23 * size
                    and .45 * size <= first["size"] < .85 * size
                    and .22 * size <= baseline - first["origin"][1] <= .72 * size):
                continue
            # A quantity may be painted separately in the gap before its unit.
            # Only insert it when the original glyph boxes leave a real gap.
            unit = re.search(r"\b(?:[cmkµ]?m)$", value)
            if unit:
                if re.match(r"[A-Za-z]{2}", tail[len(styled):]):
                    tail = styled + " " + tail[len(styled):]
                ink = [g for g in glyphs.get(tuple(line["bbox"]), ()) if not g[0].isspace()]
                n = len(unit[0])
                if len(ink) > n and "".join(g[0] for g in ink[-n:]) == unit[0]:
                    left, right = ink[-n-1][1][2], ink[-n][1][0]
                    amounts = [b for b in candidates if id(b) not in consumed and b.choice == base.choice
                               and left <= b.box[0] < b.box[2] <= right
                               and re.fullmatch(r"\d+(?:\.\d+)?", text[id(b)])
                               and abs(lines[b.lines[0]]["spans"][0]["origin"][1] - baseline) < .1 * size]
                    if len(amounts) == 1:
                        amount = amounts[0]
                        value = value[:unit.start()] + text[id(amount)] + " " + unit[0]
                        base.lines += amount.lines
                        consumed.add(id(amount))
            text[id(base)] = value + tail
            base.lines += raised.lines
            base.box = union([base.box, raised.box])
            consumed.add(id(raised))
            break
    blocks[:] = [b for b in blocks if id(b) not in consumed]
    # Later artwork blocks may reuse the object IDs of removed fragments.
    for key in consumed:
        text.pop(key, None)


def page_notation(page, lines, glyphs, boundaries, paths):
    arrows = [path for path in paths if is_outline_arrow(path)]
    excluded = tick_options(page.number, boundaries, paths, arrows)
    excluded.update(assignment_arrows(page, boundaries, paths))
    arrow_equations(page, lines, glyphs, boundaries, arrows, excluded)
    parts = {id(part): part for _, part in boundaries if part is not None}
    excluded.update(column_arithmetic(page, lines, parts, paths, glyphs))
    excluded.update(stacked_numeric_fractions(page, lines, parts, paths))
    excluded.update(embedded_radicals(page, lines, glyphs, parts, paths))
    split_arithmetic(page, lines, parts, glyphs)
    displayed_notation(page, lines, glyphs, parts, paths)
    embedded_nuclides(page, lines, glyphs, parts)
    embedded_assignment_arrows(page, lines, glyphs, parts, paths)
    for part in parts.values():
        for block in part.blocks[page.number]:
            if block.kind == "text" and len(block.lines) == 1:
                line = lines[block.lines[0]]
                original = normalize(line)
                value = part.text_overrides[id(block)]
                # A printed question/part marker or mark may already have been removed.
                if value and original.count(value) == 1:
                    start = original.index(value)
                    styled = script_text(line)
                    if len(styled) == len(original):
                        part.text_overrides[id(block)] = styled[start:start + len(value)]
                    elif value == original:
                        part.text_overrides[id(block)] = styled
        join_raised_powers(part.blocks[page.number], lines, glyphs, part.text_overrides)
        part.discard_removed_content()
    return excluded
