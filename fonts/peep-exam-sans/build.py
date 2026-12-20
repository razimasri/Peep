"""Build and verify Peep Exam Sans from the four Lisnoti 2.012 TTFs."""

import argparse
from io import BytesIO
from itertools import pairwise
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.ttLib.sfnt import SFNTWriter, calcChecksum
from fontTools.ttLib.tables._g_l_y_f import GlyphCoordinates
from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[2]
LICENCE = ROOT / "webui/vendor/peep-exam-sans/Licence.txt"
FAMILY = "Peep Exam Sans"
UPSTREAM = "2.012"
VERSION = f"Version {UPSTREAM}"
DOT_CONTOURS = {"zero": 0, "zero.ssty1": 2, "zero.ssty2": 2, "uni2070": 2, "u1D7F6": 2}
# Original contour endpoints, in the order of DOT_CONTOURS above.
STYLES = {
    "Regular": ((10, 24, 36), (19, 35, 46), (18, 34, 45), (19, 35, 46), (13, 25, 35)),
    "Bold": ((10, 24, 35), (19, 34, 45), (18, 33, 44), (19, 34, 45), (19, 35, 49)),
    "Italic": ((10, 28, 46), (27, 54, 65), (27, 54, 65), (27, 54, 65), (13, 25, 35)),
    "Bold Italic": ((10, 26, 43), (22, 50, 61), (23, 51, 62), (23, 51, 62), (19, 35, 49)),
}
SUPERSCRIPT_COMPOSITES = ("uni2080", "zero.numr", "zero.dnom", "uni2152", "uni2189")
REBUILT_TABLES = {"glyf", "loca", "name"}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def contour_points(glyph):
    return [
        list(zip(glyph.coordinates[start + 1 : end + 1], glyph.flags[start + 1 : end + 1]))
        for start, end in pairwise([-1, *glyph.endPtsOfContours])
    ]


def bounds(glyph):
    return glyph.xMin, glyph.yMin, glyph.xMax, glyph.yMax


def remove_dot(glyph, contour, expected_ends, label):
    require(glyph.numberOfContours == 3, f"{label}: expected three simple contours")
    ends = glyph.endPtsOfContours
    require(tuple(ends) == expected_ends, f"{label}: unexpected contour endpoints")
    require(not glyph.program.getBytecode(), f"{label}: unexpected glyph instructions")
    require(
        ends[-1] + 1 == len(glyph.coordinates) == len(glyph.flags),
        f"{label}: inconsistent contour data",
    )

    outline = contour_points(glyph)
    start = ends[contour - 1] + 1 if contour else 0
    stop = ends[contour] + 1
    removed_points = stop - start
    glyph.coordinates = GlyphCoordinates(glyph.coordinates[:start] + glyph.coordinates[stop:])
    del glyph.flags[start:stop]
    glyph.endPtsOfContours = ends[:contour] + [end - removed_points for end in ends[contour + 1 :]]
    glyph.numberOfContours -= 1
    return bounds(glyph), outline[:contour] + outline[contour + 1 :]


def font_names(font):
    return {
        (record.nameID, record.platformID, record.platEncID, record.langID): record.toBytes()
        for record in font["name"].names
    }


def rename(font, style, filename_stem, notice):
    names = font["name"]
    require(
        tuple(names.getDebugName(n) for n in (1, 2, 5)) == ("Lisnoti", style, VERSION),
        f"Expected Lisnoti {UPSTREAM} {style}",
    )
    copyright_records = [record.toUnicode().strip() for record in names.names if record.nameID == 0]
    require(
        set(copyright_records) == {notice} and names.getDebugName(13) and names.getDebugName(14),
        f"Lisnoti {style}: missing or unexpected copyright or licensing records",
    )

    replacements = {
        1: FAMILY,
        3: f"{UPSTREAM};TIMG;{filename_stem}",
        4: f"{FAMILY} {style}",
        6: filename_stem,
        10: (
            f"{FAMILY} is derived from Lisnoti {UPSTREAM} for text and mathematics. "
            "The standard zero and selected zero variants have their central dots removed."
        ),
    }
    require(
        replacements.keys() <= {record.nameID for record in names.names},
        f"Lisnoti {style}: missing naming records",
    )
    for record in names.names:
        if record.nameID in replacements:
            record.string = replacements[record.nameID]
    return set(replacements)


def build_font(source, style, filename_stem, notice):
    with TTFont(source, lazy=True, recalcBBoxes=False) as original:
        renamed_ids = rename(original, style, filename_stem, notice)
        expected_names = font_names(original)
        glyf = original["glyf"]
        expected_outlines = {}
        for (name, contour), expected_ends in zip(DOT_CONTOURS.items(), STYLES[style], strict=True):
            expected_outlines[name] = remove_dot(glyf[name], contour, expected_ends, f"{source.name} / {name}")

        # Only the five expanded glyphs are re-encoded. Keep the original bytes
        # of all other glyphs, and let fontTools rebuild their loca offsets.
        glyf.padding = 0
        tables = {
            "glyf": glyf.compile(original),
            "loca": original["loca"].compile(original),
            "name": original["name"].compile(original),
        }
        output = BytesIO()
        writer = SFNTWriter(output, len(original.reader.tables), original.sfntVersion)
        for tag in original.reader.keys():
            writer[tag] = tables[tag] if tag in tables else original.reader[tag]
        writer.close()
        binary = output.getvalue()
    with TTFont(source, lazy=True) as original, TTFont(BytesIO(binary), lazy=True, checkChecksums=2) as derived:
        verify(original, derived, expected_outlines, expected_names, renamed_ids)
    require(calcChecksum(binary) == 0xB1B0AFBA, f"{filename_stem}: invalid font checksum")
    return binary


def verify(original, derived, expected_outlines, expected_names, renamed_ids):
    source = original.reader
    output = derived.reader
    require(source.keys() == output.keys(), "The set of TrueType tables changed")
    for tag in source.keys():
        before, after = source[tag], output[tag]
        if tag == "head":
            require(before[:8] == after[:8] and before[12:] == after[12:], "head changed outside checkSumAdjustment")
        elif tag not in REBUILT_TABLES:
            require(before == after, f"Unexpected binary change in {tag}")

    actual_names = font_names(derived)
    unchanged_names = {key: value for key, value in font_names(original).items() if key[0] not in renamed_ids}
    require(actual_names == expected_names, "Unexpected change in name records")
    require(all(actual_names[key] == value for key, value in unchanged_names.items()), "Original name records changed")

    source_offsets, output_offsets = original["loca"].locations, derived["loca"].locations
    source_glyf, output_glyf = source["glyf"], output["glyf"]
    glyph_order = original.getGlyphOrder()
    require(glyph_order == derived.getGlyphOrder(), "Glyph order changed")
    require(
        len(source_offsets) == len(output_offsets) == len(glyph_order) + 1
        and source_offsets[-1] == len(source_glyf)
        and output_offsets[-1] == len(output_glyf),
        "Invalid glyph offsets",
    )
    for name, (a, b), (c, d) in zip(glyph_order, pairwise(source_offsets), pairwise(output_offsets), strict=True):
        if name not in expected_outlines:
            require(source_glyf[a:b] == output_glyf[c:d], f"{name}: unexpected glyph data change")
            continue
        glyph = derived["glyf"][name]
        require(
            glyph.numberOfContours == 2 and not glyph.program.getBytecode()
            and (bounds(glyph), contour_points(glyph)) == expected_outlines[name],
            f"{name}: retained contours, flags, bounds or instructions changed",
        )

    glyf = derived["glyf"]
    for name in SUPERSCRIPT_COMPOSITES:
        components = glyf.glyphs[name].getComponentNames(glyf)
        require("uni2070" in components, f"{name}: expected a uni2070 component")


def make_specimen(fonts):
    image = Image.new("RGB", (1152, 1040), "white")
    draw = ImageDraw.Draw(image)
    ink = "#172333"
    title = ImageFont.load_default(size=30)
    label = ImageFont.load_default(size=20)
    draw.text((40, 28), "Peep Exam Sans · Zero comparison", font=title, fill=ink)
    draw.text((40, 84), f"Lisnoti {UPSTREAM}", font=label, fill=ink)
    draw.text((600, 84), FAMILY, font=label, fill=ink)
    for row, (style, source, binary) in enumerate(fonts):
        top = 120 + 222 * row
        draw.line((40, top, 1112, top), fill="#ccd5e0", width=1)
        draw.text((40, top + 13), style, font=label, fill=ink)
        for x, font_input in ((40, source), (600, BytesIO(binary))):
            font = ImageFont.truetype(font_input, size=48)
            for line, example in enumerate(("0  O  100  𝟶", "x⁰  a₀  ↉  ⅒", "∫₀¹ x⁰ dx = 1")):
                draw.text((x, top + 79 + 55 * line), example, font=font, fill=ink, anchor="ls")
    return image


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-dir", type=Path, default=ROOT / "Lisnoti-ttf")
    parser.add_argument("--output-dir", type=Path, default=ROOT / "generated/peep-exam-sans")
    args = parser.parse_args()
    licence = LICENCE.read_bytes()
    notice = licence.decode("utf-8").replace("\r\n", "\n").split("\n\n", 1)[0]
    fonts = []
    for style in STYLES:
        suffix = style.replace(" ", "")
        source = args.source_dir / f"Lisnoti-{suffix}.ttf"
        binary = build_font(source, style, f"PeepExamSans-{suffix}", notice)
        fonts.append((style, source, binary))

    specimen = make_specimen(fonts)
    args.output_dir.mkdir(parents=True, exist_ok=True)
    for style, _, binary in fonts:
        destination = args.output_dir / f"PeepExamSans-{style.replace(' ', '')}.ttf"
        destination.write_bytes(binary)
        # The web UI serves WOFF; the font data is unchanged by the wrapper.
        with TTFont(BytesIO(binary)) as font:
            font.flavor = "woff"
            font.save(destination.with_suffix(".woff"), reorderTables=False)
        print(f"Verified and wrote {destination} and its WOFF")
    (args.output_dir / "Licence.txt").write_bytes(licence)
    specimen.save(args.output_dir / "specimen.png")


if __name__ == "__main__":
    main()
