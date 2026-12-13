"""Original, redistributable PDF fixtures generated in memory, never exam papers."""
import io
import pymupdf
from PIL import Image


def text_pdf(text):
    """One-page original source for identification and catalogue tests."""
    with pymupdf.open() as pdf:
        pdf.new_page().insert_text((50, 60), text, fontsize=10)
        return pdf.tobytes()


def resource_archive():
    """Mixed, nested resources; filenames deliberately do not share a template."""
    import zipfile
    pre = text_pdf('Cambridge IGCSE\n1234/22\nPaper 2 Programming\nFebruary/March 2020\nPRE-RELEASE MATERIAL\nREAD THESE INSTRUCTIONS FIRST')
    notice = text_pdf('Cambridge IGCSE\nMarch 2020 - 1234/22 Pre-release material\nIMPORTANT NOTICE\nFor the attention of the Exams Officer.')
    nested = io.BytesIO()
    with zipfile.ZipFile(nested, 'w') as archive:
        archive.writestr('do-not-expand.txt', 'nested resource')
    output = io.BytesIO()
    with zipfile.ZipFile(output, 'w', zipfile.ZIP_DEFLATED) as archive:
        archive.writestr('materials/1234_M20_PM_22.PDF', pre)
        archive.writestr('1234_22_M20_PM_NOTICE.pdf', notice)
        archive.writestr('data/input.csv', 'name,value\na,1\n')
        archive.writestr('extras.zip', nested.getvalue())
    return output.getvalue(), pre, notice


def original_font():
    """Tiny font with original outlines for embedded Unicode/font parity."""
    from fontTools.fontBuilder import FontBuilder
    from fontTools.pens.ttGlyphPen import TTGlyphPen
    builder = FontBuilder(1000, isTTF=True)
    names = [".notdef", "space", "check", "cross"]
    builder.setupGlyphOrder(names)
    glyphs = {}
    for name in names:
        pen = TTGlyphPen(None)
        if name in {"check", "cross"}:
            points = [(60, 200), (220, 40), (540, 540), (460, 600), (210, 220)] if name == "check" else [(60, 80), (140, 20), (540, 580), (460, 640)]
            pen.moveTo(points[0])
            for point in points[1:]:
                pen.lineTo(point)
            pen.closePath()
        glyphs[name] = pen.glyph()
    builder.setupGlyf(glyphs)
    builder.setupHorizontalMetrics({name: (650, 0) for name in names})
    builder.setupHorizontalHeader(ascent=800, descent=-200)
    builder.setupCharacterMap({32: "space", 0x2713: "check", 0x2717: "cross"})
    builder.setupNameTable({"familyName": "Peep Fixture", "styleName": "Regular", "uniqueFontIdentifier": "PeepFixture1", "fullName": "Peep Fixture Regular", "psName": "PeepFixture"})
    builder.setupOS2(sTypoAscender=800, sTypoDescender=-200, usWinAscent=800, usWinDescent=200)
    builder.setupPost()
    output = io.BytesIO()
    builder.save(output)
    return output.getvalue()


def question_pdf(*, artwork=False):
    with pymupdf.open() as pdf:
        page = pdf.new_page()
        page.insert_text((50, 70), "Cambridge IGCSE\n0654/12\nPaper 1 Multiple Choice (Core)\nFebruary/March 2025\nQuestion Paper\nThe total mark for this paper is 1.")
        page = pdf.new_page()
        page.insert_text((49, 70), "1", fontname="hebo")
        page.insert_text((75, 70), "Which temperature is 20 degrees C? The mass is 3 g.")
        page.insert_font(fontname="PeepFixture", fontbuffer=original_font())
        page.insert_text((75, 240), "\u2713 \u2717", fontname="PeepFixture")
        for index, choice in enumerate("ABCD"):
            page.insert_text((75, 110 + index * 30), choice, fontname="hebo")
            page.insert_text((100, 110 + index * 30), f"{index + 1} cm\xb3 at 20\xb0C")
        if artwork:
            for x in (70, 95, 260):
                page.draw_line((x, 90), (x, 215))
            for y in (90, 125, 155, 185, 215):
                page.draw_line((70, y), (260, y))
            page.draw_rect((100, 260, 200, 310))
            page.draw_line((100, 285), (200, 285))
            page.draw_line((150, 260), (150, 310))
            page.insert_text((105, 277), "x")
            page.insert_text((155, 277), "y")
            page.insert_text((105, 302), "2")
            page.insert_text((155, 302), "3")
            page.draw_circle((300, 370), 30)
            blob = io.BytesIO()
            Image.new("RGB", (8, 8), (40, 100, 160)).save(blob, format="PNG")
            page.insert_image((350, 340, 390, 380), stream=blob.getvalue())
        return pdf.tobytes()


def scheme_pdf():
    with pymupdf.open() as pdf:
        page = pdf.new_page()
        page.insert_text((50, 70), "Cambridge IGCSE\n0654/12\nPaper 1 Multiple Choice (Core)\nFebruary/March 2025\nMark Scheme\nMaximum Mark: 1")
        for x, text in ((100, "Question"), (220, "Answer"), (340, "Marks")):
            page.insert_text((x, 200), text)
        for x, text in ((100, "1"), (220, "B"), (340, "1")):
            page.insert_text((x, 230), text)
        return pdf.tobytes()


def written_scheme_pdf(*, code="0654/32", table=True):
    """Original marking group: three candidates, two marks, conditional guidance."""
    with pymupdf.open() as pdf:
        page = pdf.new_page()
        page.insert_text((50, 70), f"Cambridge IGCSE\n{code}\nPaper 3 Theory (Core)\nMay/June 2025\nMark Scheme\nMaximum Mark: 2")
        page.insert_text((50, 190), "General rule: do not credit contradictory responses.")
        page = pdf.new_page()
        if table:
            for x, text in ((50, "Question"), (180, "Answer"), (350, "Marks"), (450, "Guidance")):
                page.insert_text((x, 70), text)
            for x, text in ((60, "1(a)"), (120, "Any two from:"), (360, "2"), (400, "Accept equivalents")):
                page.insert_text((x, 105), text)
            page.insert_text((120, 130), "first reason;\nsecond reason;\nthird reason;")
            page.insert_text((400, 130), "If first absent, max 1")
            page.insert_text((60, 220), "1(b)")
            page.insert_text((120, 220), "a valid method")
            page.insert_text((360, 220), "M1")
            page.insert_text((400, 220), "dependent on earlier mark")
        else:
            page.insert_text((50, 70), "Level 1: partial argument. Level 2: sustained argument.")
        return pdf.tobytes()


def written_pdf(*, variant='2'):
    with pymupdf.open() as pdf:
        page = pdf.new_page()
        page.insert_text((50, 70), f"Cambridge IGCSE\n0654/3{variant}\nPaper 3 Theory (Core)\nMay/June 2025\nQuestion Paper\nThe total mark for this paper is 1.")
        page = pdf.new_page()
        page.insert_text((50, 70), "1 State a reason. [1]")
        return pdf.tobytes()
