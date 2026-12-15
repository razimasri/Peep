"""Canonical PDF page text, glyph decoding and source geometry."""
import pymupdf
import re
from contextlib import contextmanager
from io import BytesIO
from statistics import median
from pdf_symbols import DOT_FONT, MATH_FONT, SUBSET_FONT, SYMBOL_FONT, decoded_spans
from importers.pdf_structure import annotate
from importers.font_styles import glyph_weights
from unicode_registry import unicode_registry


def fixed_pitch_evidence(chars):
    """Identify a fixed advance from varied consecutive PDF glyph origins."""
    # Response leaders are repeated punctuation, not evidence of the label's
    # font. A long dotted tail can otherwise overwhelm proportional letters
    # (or hide a fixed-pitch SQL keyword) under the outlier allowance below.
    leader = re.search(r"(?:[.\u2026]\s*){5,}", ''.join(c['c'] for c in chars))
    if leader:
        chars = chars[:leader.start()]
    if (len(chars) < 8 or len({c['c'] for c in chars if not c['c'].isspace()}) < 5
            or sum(c['c'].isalpha() for c in chars) < 2):
        return None
    steps = [b['origin'][0] - a['origin'][0] for a, b in zip(chars, chars[1:])]
    pitch = median(steps)
    if pitch <= 0 or sum(abs(step - pitch) <= pitch * .03 for step in steps) < len(steps) * .95:
        return None
    return {'advance': round(pitch, 3), 'samples': len(steps)}


def inline_fixed_pitch(chars, advances):
    """Find word-bounded fixed-pitch fragments inside a merged PDF span.

    Require an independently measured page/font/size pitch and each glyph's
    own advance. Never infer code from spelling, a font name or a width shared
    by only a few proportional letters.
    """
    if len(advances) != 1:
        return []
    advance = next(iter(advances))
    text = ''.join(char['c'] for char in chars)
    runs, start = [], None
    for index in range(len(chars) + 1):
        char = chars[index] if index < len(chars) else None
        matches = (char is not None and (char['c'].isspace() or
                   abs(char['bbox'][2] - char['bbox'][0] - advance) <= advance * .03))
        if matches and index and start is not None:
            previous = chars[index - 1]
            matches = ((previous['c'].isspace() or
                        abs(char['origin'][0] - previous['origin'][0] - advance) <= advance * .03)
                       and abs(char['origin'][1] - previous['origin'][1]) <= advance * .03)
        if matches:
            if start is None:
                start = index
            continue
        if start is not None:
            value = text[start:index]
            if (len(value.strip()) >= 4 and len(set(value.strip())) >= 3
                    and (start == 0 or not text[start-1].isalnum())
                    and (index == len(text) or not text[index].isalnum())):
                runs.append({'start': start, 'end': index, 'monospace': True,
                             'font_family': 'monospace', 'advance': advance})
            start = None
    return runs


def split_offset_digits(line, chars):
    """Separate same-size digits that PDF text extraction joined across baselines."""
    spans = line["spans"]
    # A small fraction numerator can share a PDF line with the next list
    # item. Require a change of baseline and a wide gap between ink boxes.
    if (len(spans) == 2 and all(s["text"].strip().isdigit() for s in spans)
            and spans[0]["size"] < .85 * spans[1]["size"]
            and spans[1]["origin"][1] - spans[0]["origin"][1] > .4 * spans[0]["size"]
            and "".join(c["c"] for c in chars) == "".join(s["text"] for s in spans)):
        cut = len(spans[0]["text"])
        groups = [[c for c in group if not c["c"].isspace()] for group in (chars[:cut], chars[cut:])]
        if groups[1][0]["bbox"][0] - groups[0][-1]["bbox"][2] > spans[1]["size"]:
            result = []
            for span, group in zip(spans, groups):
                box = tuple(round(v, 2) for v in (*group[0]["bbox"][:2], *group[-1]["bbox"][2:]))
                value = span["text"].strip()
                trimmed = {**span, "text": value, "origin": group[0]["origin"], "bbox": box}
                result.append({**line, "text": value, "bbox": box, "spans": [trimmed]})
            return result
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


def page_evidence(page, plumber_page=None):
    flags = pymupdf.TEXTFLAGS_DICT & ~pymupdf.TEXT_PRESERVE_IMAGES
    blocks = page.get_text("dict", flags=flags, sort=False)["blocks"]
    # Opaque subset names cannot establish a character mapping. Decode only
    # known embedded CFF outlines in spans with unmapped control characters.
    cff_symbols = {}
    fonts = {span["font"] for block in blocks for line in block.get("lines", ())
             for span in line["spans"] if any(ord(c) < 32 for c in span["text"])}
    for font in fonts:
        cff_symbols.update({(font, origin): value
                            for origin, value in decoded_spans(page, font, cff=True).items()})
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
    subset_symbols = decoded_spans(page, SUBSET_FONT) if any(
        span["font"] == SUBSET_FONT
        for block in blocks for line in block.get("lines", ()) for span in line["spans"]
    ) else {}
    traced = {}
    if any(span["text"] == "\ufffd" for block in blocks for line in block.get("lines", ()) for span in line["spans"]):
        traced = {(trace["font"], origin): chr(code) for trace in page.get_texttrace()
                  for code, glyph, origin, _ in trace["chars"]
                  if glyph > 0 and 0 <= code <= 0x10FFFF and code != 0xFFFD and chr(code).isprintable()}
    lines = []
    raw = page.get_text("rawdict", flags=pymupdf.TEXTFLAGS_RAWDICT & ~pymupdf.TEXT_PRESERVE_IMAGES)
    raw_lines = {tuple(round(value, 2) for value in line["bbox"]):
                     [char for span in line["spans"] for char in span["chars"]]
                     for block in raw["blocks"] for line in block.get("lines", [])}
    raw_spans = {(tuple(span['origin']), span['font']): span['chars']
                 for block in raw['blocks'] for line in block.get('lines', []) for span in line['spans']}
    weights = glyph_weights(page)
    matrices = {}
    if plumber_page is not None:
        # PDF text matrices retain shear that line direction and bounding boxes
        # cannot express. Match by glyph origin and character, not font name:
        # readers may expose different names for the same embedded font.
        for char in plumber_page.chars:
            matrix = char.get('matrix')
            if matrix and len(matrix) == 6:
                key = (round(matrix[4], 1), round(plumber_page.height - matrix[5], 1), char.get('text'))
                matrices.setdefault(key, []).append(tuple(round(v, 5) for v in matrix[:4]))
    for block in blocks:
        for line in block.get("lines", []):
            spans = [
                {"text": span["text"], "font": span["font"], "flags": span["flags"],
                 "origin": span["origin"], "size": span["size"],
                 "bbox": tuple(round(value, 2) for value in span["bbox"])}
                for span in line["spans"]
            ]
            for span in spans:
                chars = raw_spans.get((tuple(span['origin']), span['font']), [])
                if ''.join(char['c'] for char in chars) == span['text']:
                    ranges = []
                    for index, char in enumerate(chars):
                        weight = weights.get((span['font'], char['origin']))
                        if weight is None:
                            continue
                        if ranges and ranges[-1]['end'] == index and ranges[-1]['bold'] == weight:
                            ranges[-1]['end'] = index + 1
                        else:
                            ranges.append({'start': index, 'end': index + 1, 'bold': weight,
                                           'evidence': 'verified_outline'})
                    if ranges:
                        span['style_ranges'] = ranges
                if (span["font"], span["origin"]) in cff_symbols:
                    span["decoded_text"] = cff_symbols[span["font"], span["origin"]]
                key = (round(span['origin'][0], 1), round(span['origin'][1], 1), span['text'][:1])
                matches = matrices.get(key, [])
                if matches and all(m == matches[0] for m in matches):
                    span['text_matrix'] = matches[0]
                pitch = fixed_pitch_evidence(raw_spans.get((tuple(span['origin']), span['font']), []))
                if pitch:
                    span['fixed_pitch'] = pitch
                if span["font"] == SYMBOL_FONT and span["origin"] in symbols:
                    span["decoded_text"] = symbols[span["origin"]]
                if span["font"] == DOT_FONT and "\xab" in span["text"] and span["origin"] in dots:
                    span["decoded_text"] = dots[span["origin"]]
                if span["font"] == MATH_FONT and span["origin"] in math_symbols:
                    span["decoded_text"] = math_symbols[span["origin"]]
                if span["font"] == SUBSET_FONT and span["origin"] in subset_symbols:
                    span["decoded_text"] = subset_symbols[span["origin"]]
                key = span["font"], span["origin"]
                if span["text"] == "\ufffd" and key in traced:
                    span.setdefault("decoded_text", unicode_registry.normalise(traced[key], span["font"]))
                decoded = unicode_registry.span_text(span)
                if decoded != span["text"]:
                    span["decoded_text"] = decoded
            if not any(span["text"].strip() for span in spans):
                continue
            item = {
                "text": "".join(span["text"] for span in line["spans"]).strip(),
                "bbox": tuple(round(value, 2) for value in line["bbox"]),
                "direction": line["dir"],
                "spans": spans,
            }
            lines.extend(split_offset_digits(item, raw_lines.get(item["bbox"], [])))
    # Anonymous merged fonts need measured evidence, not a page-wide family
    # substitution. Validate short labels against an already established pitch
    # at the same font/size, using each label's own horizontal glyph advances.
    pitches = {}
    for line in lines:
        for span in line['spans']:
            if pitch := span.get('fixed_pitch'):
                pitches.setdefault((span['font'], span['size']), set()).add(pitch['advance'])
    for line in lines:
        for span in line['spans']:
            if span.get('fixed_pitch'):
                continue
            known = pitches.get((span['font'], span['size']), ())
            chars = raw_spans.get((tuple(span['origin']), span['font']), [])
            # Preserve offsets against the unchanged source span. Decoded text
            # with different character counts requires its own explicit map.
            if ''.join(c['c'] for c in chars) == span['text'] and not span.get('decoded_text'):
                fragments = inline_fixed_pitch(chars, known)
                if fragments:
                    span.setdefault('style_ranges', []).extend(fragments)
            if len(chars) < 2 or len(known) != 1:
                continue
            advance = next(iter(known))
            if all(abs(b['origin'][0] - a['origin'][0] - advance) <= advance * .03
                   and abs(b['origin'][1] - a['origin'][1]) <= span['size'] * .03
                   for a, b in zip(chars, chars[1:])):
                span['fixed_pitch'] = {'advance': advance, 'samples': len(chars) - 1}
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
