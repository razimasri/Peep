import os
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


def draw_bbox(shape, bbox, colour, width=1):

    if bbox:

        shape.draw_rect(pymupdf.Rect(bbox))

        shape.finish(
            color=colour,
            width=width,
        )


def draw_text_item(page, item, colour, font_paths, x=None, y=None, strip=False):

    text = item.text

    if strip:
        text = text.lstrip()

    if x is None or y is None:
        x, y = item.origin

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


def draw_drawing(shape, drawing, colour):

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

        line_join = path["lineJoin"] or 0
        line_cap = max(path["lineCap"]) if path["lineCap"] else 0

        shape.finish(
            color=colour,
            dashes=path["dashes"],
            even_odd=path.get("even_odd", True),
            closePath=path["closePath"],
            lineJoin=line_join,
            lineCap=line_cap,
            width=path["width"] or 1,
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