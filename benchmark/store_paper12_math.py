"""Store source-anchored LaTeX for the existing March 2025 Paper 12 extraction."""
from __future__ import annotations

import argparse
from collections import Counter
from contextlib import closing
from dataclasses import dataclass
import hashlib
import json
import re
import sqlite3
import unicodedata

import pymupdf
from PIL import Image

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATABASE = ROOT / "database" / "0654-m25-benchmark.sqlite"
LIBRARY = ROOT / "repository" / "benchmark" / "0654-m25"
WORK = ROOT / "generated" / "0654-m25-work"


STEM = "0654_m25_qp_12"
SUPERSCRIPTS = dict(zip("\u2070\u00b9\u00b2\u00b3\u2074\u2075\u2076\u2077\u2078\u2079\u207a\u207b", "0123456789+-"))
SUBSCRIPTS = dict(zip("\u2080\u2081\u2082\u2083\u2084\u2085\u2086\u2087\u2088\u2089\u208a\u208b", "0123456789+-"))
OPERATORS = str.maketrans({"\u00d7": r"\times ", "\u00f7": r"\div ", "\u2212": "-",
                          "\u2013": "-", "\u2192": r"\rightarrow "})
RESISTANCE = re.compile(r"([A-Z])\s*=\s*([A-Z])\s*([\u00d7\u00f7\u2212\u2013*/+-])\s*([A-Z])")
QUANTITY = re.compile(r"(?<!\w)(\d+(?:\.\d+)?)\s*(g\s*/\s*cm\u00b3|cm\u00b3|g)(?!\w)")
CHEMICAL_OPTION = re.compile(r"(?:[A-Z][a-z]?|[()0-9\u2080-\u2089])+")


@dataclass(frozen=True)
class Expression:
    start: int
    end: int
    latex: str
    box: tuple
    font_family: str
    font_size: float


def scripts(text, symbols, operator):
    pattern = "[" + re.escape("".join(symbols)) + "]+"
    return re.sub(pattern, lambda found: operator + "{" + "".join(symbols[c] for c in found[0]) + "}", text)


def chemical_latex(text):
    digits = str.maketrans({digit: script for script, digit in SUBSCRIPTS.items() if digit.isdigit()})
    text = re.sub(r"(?<=[A-Za-z)])\d+", lambda match: match[0].translate(digits), text)
    return scripts(
        re.sub(r"[A-Za-z]+", lambda word: r"\mathrm{" + word[0] + "}", text),
        SUBSCRIPTS, "_",
    ).translate(OPERATORS)


def isotope_latex(text):
    upper = "[" + re.escape("".join(SUPERSCRIPTS)) + "]+"
    lower = "[" + re.escape("".join(SUBSCRIPTS)) + "]+"
    match = re.fullmatch(rf"({upper})({lower})([A-Z][a-z]?)(\.?)", text)
    if match:
        mass, number, element, punctuation = match.groups()
        return "{}" + scripts(mass, SUPERSCRIPTS, "^") + scripts(number, SUBSCRIPTS, "_") + r"\mathrm{" + element + "}" + punctuation
    return None


def quantity_latex(match):
    number, unit = match.groups()
    unit = unit.replace(" ", "")
    notation = {
        "g": r"\mathrm{g}",
        "cm\u00b3": r"\mathrm{cm}^{3}",
        "g/cm\u00b3": r"\mathrm{g}/\mathrm{cm}^{3}",
    }
    return number + r"\," + notation[unit]


def math_candidates(row, chemical_questions):
    text = row["plain_text"]
    full = text.strip()
    if row["choice"] and full.rstrip(".)") == row["choice"]:
        return []
    equation = RESISTANCE.fullmatch(full) if row["choice"] else None
    if equation:
        left, first, operator, second = equation.groups()
        latex = f"{left} = {first} {operator.translate(OPERATORS)} {second}"
        fraction = (left, first, second) if operator == "/" else None
        return [(0, len(text), latex, fraction)]
    if row["choice"] and row["question"] in chemical_questions and CHEMICAL_OPTION.fullmatch(full):
        return [(0, len(text), chemical_latex(full), None)]
    if row["kind"] == "equation" and "cm\u00b3" not in text:
        latex = isotope_latex(full) or (chemical_latex(full) if "\u2192" in full else None)
        if latex:
            return [(0, len(text), latex, None)]
    if "cm\u00b3" in text:
        return [(match.start(), match.end(), quantity_latex(match), None) for match in QUANTITY.finditer(text)]
    return []


def glyphs_for(page, lines=None):
    """Keep one anchor per PDF character, including decoded outline symbols."""
    from unicode_registry import unicode_registry
    decoded = {(span["font"], tuple(span["origin"])): span["decoded_text"]
               for line in (lines or {}).values() for span in line["spans"]
               if "decoded_text" in span}

    def positioned(span):
        font = span["font"]
        value = decoded.get((font, tuple(span["origin"])))
        chars = span["chars"]
        for i, char in enumerate(chars):
            if value is not None and len(value) == len(chars):
                symbol = value[i]
            elif value is not None and len(chars) == 1:
                symbol = value
            else:
                symbol = unicode_registry.normalise(char["c"], font)
            yield symbol, char["bbox"], char["origin"], font, span["size"]

    flags = pymupdf.TEXTFLAGS_RAWDICT & ~pymupdf.TEXT_PRESERVE_IMAGES
    return {
        tuple(round(value, 2) for value in line["bbox"]): [
            glyph for span in line["spans"] for glyph in positioned(span)
        ]
        for block in page.get_text("rawdict", flags=flags)["blocks"] for line in block.get("lines", [])
    }


def anchored_glyphs(row, page_spec, glyphs):
    payload = json.loads(row["payload_json"])
    result = []
    for line_id in payload["line_ids"]:
        line = page_spec["lines"][str(line_id)]
        source = glyphs.get(tuple(line["bbox"]), [])
        if row["choice"]:
            prefix = re.match(rf"^\s*{row['choice']}[.)]?(?:\s+|$)", "".join(char[0] for char in source))
            if prefix:
                source = source[prefix.end():]
        result.extend(source)
    if not result:
        bounds = pymupdf.Rect(row["x0"], row["y0"], row["x1"], row["y1"])
        result = [
            glyph for line in glyphs.values() for glyph in line
            if bounds.contains((pymupdf.Rect(glyph[1]).tl + pymupdf.Rect(glyph[1]).br) / 2)
        ]
    return [glyph for glyph in result if not glyph[0].isspace()]


def compact(text):
    return "".join(char for char in unicodedata.normalize("NFKC", text) if not char.isspace())


def glyphs_for_fragment(glyphs, selected):
    expanded = [(char, glyph) for glyph in glyphs for char in compact(glyph[0])]
    needle = compact(selected)
    haystack = "".join(char for char, _ in expanded)
    start = haystack.find(needle)
    if start < 0 or haystack.find(needle, start + 1) >= 0:
        raise ValueError(f"Could not uniquely anchor {selected!r} in the stored source lines.")
    return [glyph for _, glyph in expanded[start:start + len(needle)]]


def glyph_box(glyphs):
    return pymupdf.Rect(
        min(rect[0] for _, rect, *_ in glyphs), min(rect[1] for _, rect, *_ in glyphs),
        max(rect[2] for _, rect, *_ in glyphs), max(rect[3] for _, rect, *_ in glyphs),
    )


def ink_bbox(page, box):
    """Find dark ink inside a small known source region in PDF points."""
    scale = 5
    pix = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), clip=box,
                          colorspace=pymupdf.csGRAY, alpha=False)
    mask = Image.frombytes("L", (pix.width, pix.height), pix.samples).point(
        [255 if level < 150 else 0 for level in range(256)]
    )
    bounds = mask.getbbox()
    if bounds is None:
        raise ValueError("No formula ink found in the source region.")
    x0, y0, x1, y1 = bounds
    return (
        (pix.x + x0) / scale, (pix.y + y0) / scale,
        (pix.x + x1) / scale, (pix.y + y1) / scale,
    )


def stacked_fraction(page, glyphs, box):
    equals = next((glyph for glyph in glyphs if glyph[0] == "="), None)
    if not equals or any(glyph[0] == "/" for glyph in glyphs):
        return None
    right_hand_side = [glyph for glyph in glyphs if glyph[2][0] > equals[2][0] and glyph[0].isalpha()]
    if len(right_hand_side) != 2:
        return None
    above, below = sorted(glyph[2][1] for glyph in right_hand_side)
    left = min(glyph[1][0] for glyph in right_hand_side)
    right = max(glyph[1][2] for glyph in right_hand_side)
    center = (left + right) / 2
    for path in page.get_drawings():
        rect = path["rect"]
        if (rect.x0 >= equals[1][2] - .5 and left - 4 <= rect.x0 <= center <= rect.x1 <= right + 4
                and 2 < rect.width < box.width * .7 and rect.height < 1
                and above < (rect.y0 + rect.y1) / 2 < below):
            return rect
    return None


def layout_math(row, candidates, source, evidence, geometry):
    page = source[row["page_index"]]
    glyphs = anchored_glyphs(row, evidence[str(page.number + 1)], geometry[page.number])
    if not glyphs:
        raise ValueError(f"No glyph anchors for Paper 12 Q{row['question']} block {row['id']}: {row['plain_text']!r}.")
    for start, end, latex, fraction in candidates:
        full = start == 0 and end == len(row["plain_text"])
        anchors = glyphs if full else glyphs_for_fragment(glyphs, row["plain_text"][start:end])
        box = glyph_box(anchors)
        # Match the bounds of the printed glyphs and rules, not their line-height boxes.
        box = box + (-.2, -.2, .2, .2)
        rule = stacked_fraction(page, anchors, box) if fraction else None
        if rule is not None:
            left, numerator, denominator = fraction
            latex = left + r" = \frac{" + numerator + "}{" + denominator + "}"
            box.x0 = min(box.x0, rule.x0 - .2)
            box.x1 = max(box.x1, rule.x1 + .2)
        families = Counter(glyph[3].split(",")[0] for glyph in anchors if glyph[3] != "Symbol")
        family = families.most_common(1)[0][0] if families else "Arial"
        size = Counter(round(glyph[4], 2) for glyph in anchors).most_common(1)[0][0]
        yield Expression(start, end, latex, ink_bbox(page, box), family, size)


def ensure_math_table(conn):
    schema = (ROOT / "schema" / "question_bank.sql").read_text(encoding="utf-8")
    start = schema.index("CREATE TABLE content_math (")
    end = schema.index(") STRICT;", start) + len(") STRICT;")
    conn.execute(schema[start:end].replace("CREATE TABLE ", "CREATE TABLE IF NOT EXISTS ", 1))


def store(dry_run=False, *, database=DATABASE, library=LIBRARY, work=WORK):
    with closing(sqlite3.connect(database)) as conn:
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys=ON")
        doc = conn.execute(
            """SELECT d.id,lf.relative_path,lf.sha256 FROM document d
               JOIN local_file lf ON lf.id=d.file_id WHERE d.original_filename=?""", (STEM + ".pdf",),
        ).fetchone()
        if doc is None:
            raise ValueError("Paper 12 is absent from the benchmark.")
        spec = json.loads((work / STEM / "evidence.json").read_text(encoding="utf-8"))
        source = library / doc["relative_path"]
        if spec["sha256"] != doc["sha256"] or hashlib.sha256(source.read_bytes()).hexdigest() != doc["sha256"]:
            raise ValueError("Paper 12 source and cached glyph evidence do not match.")
        rows = conn.execute(
            """SELECT cb.id,cb.kind,cb.plain_text,cb.payload_json,sr.page_index,sr.x0,sr.y0,sr.x1,sr.y1,
                      q.printed_label AS question,c.label AS choice
               FROM extraction_run er JOIN question_revision qr ON qr.extraction_run_id=er.id
               JOIN question q ON q.id=qr.question_id JOIN question_part qp ON qp.revision_id=qr.id
               JOIN content_block cb ON cb.part_id=qp.id LEFT JOIN question_choice c ON c.id=cb.choice_id
               JOIN block_source bs ON bs.block_id=cb.id JOIN source_region sr ON sr.id=bs.region_id
               WHERE er.document_id=? AND cb.plain_text IS NOT NULL""", (doc["id"],),
        ).fetchall()
        chemical_questions = {
            row["question"] for row in rows if row["choice"] is None
            and re.search(r"\bformula of\b", row["plain_text"], re.I)
        }
        with pymupdf.open(source) as pdf:
            geometry = {}
            records = []
            for row in rows:
                candidates = math_candidates(row, chemical_questions)
                if not candidates:
                    continue
                index = row["page_index"]
                if index not in geometry:
                    geometry[index] = glyphs_for(pdf[index])
                for expression in layout_math(row, candidates, pdf, spec["pages"], geometry):
                    records.append((row, expression))
        for row, expression in records:
            print(f"Q{row['question']} {row['choice'] or '-'} block {row['id']}: {expression.latex}")
        if dry_run:
            return
        with conn:
            ensure_math_table(conn)
            for row, expression in records:
                if conn.execute(
                    "SELECT 1 FROM content_math WHERE block_id=? AND char_start=? AND char_end=?",
                    (row["id"], expression.start, expression.end),
                ).fetchone():
                    continue
                region = conn.execute(
                    """INSERT INTO source_region(document_id,page_index,x0,y0,x1,y1)
                       VALUES (?,?,?,?,?,?)""", (doc["id"], row["page_index"], *expression.box),
                ).lastrowid
                conn.execute(
                    """INSERT INTO content_math
                       (block_id,char_start,char_end,source_region_id,latex,font_family,font_size)
                       VALUES (?,?,?,?,?,?,?)""",
                    (row["id"], expression.start, expression.end, region, expression.latex,
                     expression.font_family, expression.font_size),
                )
            if conn.execute("PRAGMA foreign_key_check").fetchone():
                raise ValueError("The local math schema failed its foreign-key check.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true")
    store(parser.parse_args().dry_run)
