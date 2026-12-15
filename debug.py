import os
import re
from functools import lru_cache
from io import BytesIO
from math import atan2, degrees
import pymupdf
from pathlib import Path


QUESTION_COLOUR = (0, 0, 1)       # Blue
TABLE_COLOUR = (1, 0, 0)         # Red
DIAGRAM_COLOUR = (0, 0.6, 0)      # Green
DRAWING_COLOUR = (1, 0.5, 0)      # Orange
IMAGE_COLOUR = (0.6, 0, 0.8)      # Purple


QUESTION_TEXT_X = 70.92


def get_fonts(doc):

    fonts = {}

    for page in doc:

        for font in page.get_fonts(full=True):

            xref = font[0]
            name = font[3]

            base_name = name.split("+", 1)[-1]

            if base_name in ["Arial", "Arial,Bold", "Symbol"]:

                if base_name not in fonts:

                    font_data = doc.extract_font(xref)

                    fonts[base_name] = font_data[3]

    return fonts


def draw_bbox(shape, bbox, colour, width=1, *, layer=0, stroke_opacity=1):

    if bbox:

        shape.draw_rect(pymupdf.Rect(bbox))

        shape.finish(
            color=colour,
            width=width,
            oc=layer,
            stroke_opacity=stroke_opacity,
        )


def draw_text_item(page, item, colour, font_paths, x=None, y=None, strip=False, *,
                   overlay_font=None, layer=0, horizontal_scale=1, vertical_scale=1):

    text = item.text

    if strip:
        text = text.lstrip()

    if x is None or y is None:
        x, y = item.origin

    if overlay_font is not None:
        # The benchmark has exact glyph origins and supplies a full local font.
        page.insert_font(fontname=item.font, fontbuffer=overlay_font.buffer)
        position = pymupdf.Point(x, y)
        angle = -degrees(atan2(item.direction[1], item.direction[0]))
        transform = pymupdf.Matrix(horizontal_scale, vertical_scale).prerotate(angle)
        page.insert_text(position, text, fontname=item.font, fontsize=item.size, color=colour,
                         morph=(position, transform), overlay=True, oc=layer)
        return

    fontfile = font_paths.get(item.font)
    use_maths = any(ord(c) > 127 for c in text)
    # ---------------------------------------------------------
    # Normal text
    # ---------------------------------------------------------

    if item.direction == (1, 0):

        kwargs = {
            "fontsize": item.size,
            "color": colour,
        }
        if use_maths:
            kwargs["fontname"] = "PeepMath"
        elif fontfile:
            kwargs["fontfile"] = fontfile

        if fontfile:
            kwargs["fontfile"] = fontfile

        page.insert_text(
            (x, y),
            text,
            **kwargs
        )

        return

    # ---------------------------------------------------------
    # Reversed horizontal text
    # ---------------------------------------------------------

    if item.direction == (-1, 0):

        # PyMuPDF inserts normal text left -> right.
        #
        # The PDF item starts at the right-hand end, so:
        #
        #     original:  ABC  <- 
        #
        # We render:
        #
        #              CBA  ->
        #
        # starting at the left-hand end.
        #
        # This keeps the glyphs themselves unmirrored.

        text = text[::-1]

        if fontfile:

            font = pymupdf.Font(fontfile=fontfile)

            width = font.text_length(
                text,
                fontsize=item.size
            )

        else:

            font = pymupdf.Font("helv")

            width = font.text_length(
                text,
                fontsize=item.size
            )

        x = x - width

        kwargs = {
            "fontsize": item.size,
            "color": colour,
        }
        if use_maths:
            kwargs["fontname"] = "PeepMath"
        elif fontfile:
            kwargs["fontfile"] = fontfile

        if fontfile:
            kwargs["fontfile"] = fontfile

        page.insert_text(
            (x, y),
            text,
            **kwargs
        )

        return

    # ---------------------------------------------------------
    # Other directions
    # ---------------------------------------------------------

    # Leave these alone for now.
    # We only know that the new case we are debugging is
    # horizontal reversal.

    kwargs = {
        "fontsize": item.size,
        "color": colour,
    }
    if use_maths:
        kwargs["fontname"] = "PeepMath"
    elif fontfile:
            kwargs["fontfile"] = fontfile

    if fontfile:
        kwargs["fontfile"] = fontfile

    page.insert_text(
        (x, y),
        text,
        **kwargs
    )


@lru_cache(maxsize=128)
def _latex_pdf(latex, colour, font_family, size):
    from matplotlib import rc_context
    from matplotlib.font_manager import FontProperties, findfont
    from matplotlib.mathtext import math_to_image
    from PIL import Image

    try:
        findfont(FontProperties(family=[font_family]), fallback_to_default=False)
    except ValueError:
        # Embedded textbook subsets often have no installed family with the same name.
        font_family = "DejaVu Sans"
    output = BytesIO()
    with rc_context({
        "pdf.fonttype": 42,
        "savefig.transparent": True,
        "mathtext.fontset": "custom",
        "mathtext.rm": font_family,
        "mathtext.it": f"{font_family}:style=italic",
        "mathtext.bf": f"{font_family}:weight=bold",
        "mathtext.sf": font_family,
        "mathtext.cal": font_family,
        "mathtext.fallback": "stixsans",
    }):
        math_to_image(
            f"${latex}$", output, format="pdf", color=colour,
            prop=FontProperties(size=size, math_fontfamily="custom"),
        )
    data = output.getvalue()
    scale = 5
    with pymupdf.open(stream=data, filetype="pdf") as pdf:
        page = pdf[0]
        image = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), alpha=True)
        mask = Image.frombytes("RGBA", (image.width, image.height), image.samples).getchannel("A")
        mask = mask.point([255 if level >= 90 else 0 for level in range(256)])
        box = mask.getbbox()
        if box is None:
            raise ValueError("LaTeX rendered without visible ink.")
        ink = pymupdf.Rect(*(value / scale for value in box))
        clip = (ink + (-.16, -.16, .16, .16)) & page.rect
    return data, tuple(ink), tuple(clip)


def draw_latex(page, latex, bbox, colour, *, font_family="Arial", size=11, layer=0):
    """Place vector typesetting on the printed source ink bounds."""
    if _draw_numeric_array(page, latex, bbox, colour, font_family, size, layer):
        return
    data, native_ink, crop = _latex_pdf(latex, tuple(colour), font_family, size)
    clip, ink, target = pymupdf.Rect(crop), pymupdf.Rect(native_ink), pymupdf.Rect(bbox)
    sx, sy = target.width / ink.width, target.height / ink.height
    placement = pymupdf.Rect(
        target.x0 - (ink.x0 - clip.x0) * sx, target.y0 - (ink.y0 - clip.y0) * sy,
        target.x1 + (clip.x1 - ink.x1) * sx, target.y1 + (clip.y1 - ink.y1) * sy,
    )
    with pymupdf.open(stream=data, filetype="pdf") as equation:
        page.show_pdf_page(placement, equation, 0, clip=clip, keep_proportion=False, overlay=True, oc=layer)


def _draw_numeric_array(page, latex, bbox, colour, font_family, size, layer):
    """Draw column arithmetic without sending an array to MathText.

    Accept the older @{...} column spacing as well as plain column specs, so
    previously saved arithmetic revisions remain debuggable.
    """
    prefix, suffix = r"\begin{array}{", r"\end{array}"
    if not latex.startswith(prefix) or not latex.endswith(suffix):
        return False
    depth, end = 1, len(prefix)
    while end < len(latex) and depth:
        depth += (latex[end] == '{') - (latex[end] == '}')
        end += 1
    if depth:
        return False
    spec = re.sub(r"@\{[^{}]*\}", "", latex[len(prefix):end-1])
    if not re.fullmatch(r"[lcr]+", spec):
        return False
    body = latex[end:-len(suffix)]
    ruled = body.endswith(r"\\\hline")
    if ruled:
        body = body[:-len(r"\\\hline")]
    rows = [[cell.strip() for cell in row.split('&')] for row in body.split(r"\\")]
    if not rows or any(len(row) != len(spec) or
                       any(not re.fullmatch(r"[+\-]?\d*", cell) for cell in row) for row in rows):
        return False
    target = pymupdf.Rect(bbox)
    step_x, step_y = target.width / len(spec), target.height / len(rows)
    for row_index, row in enumerate(rows):
        for column, cell in enumerate(row):
            if not cell:
                continue
            left = target.x0 + column * step_x
            top = target.y0 + row_index * step_y
            draw_latex(page, cell, (left + step_x * .15, top, left + step_x * .85,
                                   top + step_y * .72), colour,
                       font_family=font_family, size=size, layer=layer)
    if ruled:
        page.draw_line((target.x0, target.y1), (target.x1, target.y1),
                       color=colour, width=.5, overlay=True, oc=layer)
    return True


def draw_svg_region(page, svg, bbox, *, layer=0):
    """Place an already clipped native vector region on the debugger layer."""
    with pymupdf.open(stream=svg, filetype="svg") as drawing:
        data = drawing.convert_to_pdf()
    with pymupdf.open(stream=data, filetype="pdf") as vector:
        page.show_pdf_page(pymupdf.Rect(bbox), vector, 0, keep_proportion=False,
                           overlay=True, oc=layer)


def draw_tonal_figure(page, artwork, bbox, *, layer=0):
    """Place one transparent render of the stored figure, with a supplemental bounds marker."""
    rect = pymupdf.Rect(bbox)
    page.insert_image(rect, stream=artwork, keep_proportion=False, overlay=True, oc=layer)
    shape = page.new_shape()
    draw_bbox(shape, rect, DRAWING_COLOUR, width=.55, layer=layer)
    shape.commit(overlay=True)


def debug_text(page, text_items, colour, font_paths):

    for item in text_items:

        draw_text_item(
            page,
            item,
            colour,
            font_paths,
            strip=True
        )


def debug_question_text(page, question, colour, font_paths):

    for i, item in enumerate(question.text):

        x, y = item.origin

        if i == 1:

            x = QUESTION_TEXT_X

            draw_text_item(
                page,
                item,
                colour,
                font_paths,
                x=x,
                y=y,
                strip=True
            )

        else:

            draw_text_item(
                page,
                item,
                colour,
                font_paths
            )


def draw_drawing(shape, drawing, colour, *, native=False, layer=0):

    for path in drawing.paths:

        for item in path["items"]:

            if item[0] == "l":

                shape.draw_line(
                    item[1],
                    item[2]
                )

            elif item[0] == "re":

                shape.draw_rect(
                    item[1]
                )

            elif item[0] == "qu":

                shape.draw_quad(
                    item[1]
                )

            elif item[0] == "c":

                shape.draw_bezier(
                    item[1],
                    item[2],
                    item[3],
                    item[4]
                )

        stroke, fill = colour, None
        if native:
            stroke = (colour or path.get("color")) if "s" in path["type"] else None
            fill = (colour or path.get("fill")) if "f" in path["type"] else None
        caps = path.get("lineCap") or (0,)
        shape.finish(
            color=stroke,
            fill=fill,
            dashes=path.get("dashes"),
            even_odd=path.get("even_odd", True),
            closePath=path.get("closePath", False),
            lineJoin=path.get("lineJoin") or 0,
            lineCap=max(caps),
            width=path.get("width") or 1,
            stroke_opacity=path.get("stroke_opacity") if native and path.get("stroke_opacity") is not None else 1,
            fill_opacity=path.get("fill_opacity") if native and path.get("fill_opacity") is not None else 1,
            oc=layer,
        )


def debug_pdf(doc, questions):

    os.makedirs("debug", exist_ok=True)

    print("DEBUG PDF RUNNING")

    debug_doc = pymupdf.open()

    fonts = get_fonts(doc)

    font_paths = {}

    for name, font_buffer in fonts.items():

        path = Path("debug") / f"{name.replace(',', '_')}.ttf"

        if not path.exists():

            path.write_bytes(font_buffer)

            print("EXTRACTED:", name, path)

        font_paths[name] = str(path)

    font_objects = {}

    for name, fontfile in font_paths.items():

        font_objects[name] = pymupdf.Font(
            fontfile=fontfile
        )

    for name, font in fonts.items():

        print(name, len(font))




    for page_number, page in enumerate(doc, start=1):

        new_page = debug_doc.new_page(
            width=page.rect.width,
            height=page.rect.height
        )

        math_font = pymupdf.Font("cjk")

        new_page.insert_font(
            fontname="PeepMath",
            fontbuffer=math_font.buffer,
        )

        new_page.show_pdf_page(
            new_page.rect,
            doc,
            page.number
        )

        shape = new_page.new_shape()

        for question in questions:

            if question.page != page_number:
                continue

            # Question

            draw_bbox(
                shape,
                question.bbox,
                QUESTION_COLOUR,
                width=2
            )

            debug_question_text(
                new_page,
                question,
                QUESTION_COLOUR,
                font_paths
            )

            # Tables

            for table in question.tables:

                draw_bbox(
                    shape,
                    table.bbox,
                    TABLE_COLOUR,
                    width=2
                )

                debug_text(
                    new_page,
                    table.text,
                    TABLE_COLOUR,
                    font_paths
                )

                if hasattr(table, "drawings") and table.drawings:

                    draw_drawing(
                        shape,
                        table.drawings,
                        TABLE_COLOUR
                    )

                for image in table.images:

                    draw_bbox(
                        shape,
                        image.bbox,
                        IMAGE_COLOUR
                    )

            # Diagrams

            for diagram in question.diagrams:

                draw_bbox(
                    shape,
                    diagram.bbox,
                    DIAGRAM_COLOUR,
                    width=2
                )

                debug_text(
                    new_page,
                    diagram.text,
                    DIAGRAM_COLOUR,
                    font_paths
                )

                if diagram.drawings:

                    draw_drawing(
                        shape,
                        diagram.drawings,
                        DRAWING_COLOUR
                    )

                for image in diagram.images:

                    draw_bbox(
                        shape,
                        image.bbox,
                        IMAGE_COLOUR
                    )

        shape.commit()

    debug_doc.save("debug/debug.pdf")

    debug_doc.close()
