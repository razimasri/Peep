"""Regression probes for the pinned experimental stack; requires the local Peep TTFs."""
from io import BytesIO
import re
import sys
import unittest
from xml.etree import ElementTree as ET

from fontTools.ttLib import TTFont
from PIL import Image
import pymupdf
from importlib.util import find_spec

if any(find_spec(name) is None for name in ("ziamath", "ziafont", "latex2mathml")):
    raise unittest.SkipTest("The optional presentation experiment dependencies are required")

import ziamath as zm
from latex2mathml.converter import convert
from evaluate import BOLD, REGULAR, ROOT, layout, raster, tex2mml
from debug import draw_svg_region

sys.path.insert(0, str(ROOT / "benchmark"))
from retained_svg import capture_region, render_tonal_svg

SVG = "{http://www.w3.org/2000/svg}"


@unittest.skipUnless(all((ROOT / face).is_file() for face in (REGULAR, BOLD)), "Build the local Peep Exam Sans fonts")
class PresentationTests(unittest.TestCase):
    def test_math_table_and_zero(self):
        for face in (REGULAR, BOLD):
            with self.subTest(face=face), TTFont(face) as tt:
                eq = layout(tex2mml(r"\frac{0}{2}"), face)
                root = ET.fromstring(eq.svg())
                const = tt["MATH"].table.MathConstants
                scale = 24 / tt["head"].unitsPerEm
                rule = root.find(SVG + "rect")
                self.assertAlmostEqual(float(rule.get("height")), const.FractionRuleThickness.Value * scale, places=3)
                self.assertAlmostEqual(-float(rule.get("y")) - float(rule.get("height")) / 2,
                                       const.AxisHeight.Value * scale, places=3)
                zero = tt.getGlyphID("zero")
                symbol = next(s for s in root.findall(SVG + "symbol") if s.get("id").endswith(f"_{zero}"))
                self.assertEqual(symbol.find(SVG + "path").get("d").count("M"), 2)
                width, height = eq.getsize()
                x, y, w, h = map(float, root.get("viewBox").split())
                self.assertAlmostEqual(w, width, places=3)
                self.assertAlmostEqual(h, height, places=3)
                self.assertAlmostEqual(y + h, -eq.getyofst(), places=3)

    def test_semantic_and_missing_glyph_controls(self):
        direct = convert(r"\mathrm{K}")
        wrapped = tex2mml(r"\mathrm{K}", inline=True)
        self.assertNotIn('mathvariant="normal"', direct)
        self.assertIn('mathvariant="normal"', wrapped)
        self.assertNotEqual(layout(direct).svg(), layout(wrapped).svg())
        self.assertIn(r"\ce", "".join(ET.fromstring(convert(r"\ce{NaCl}")).itertext()))
        missing = layout("<math><mi>&#x10FFFD;</mi></math>")
        self.assertEqual(missing.font.glyphindex(chr(0x10FFFD)), 0)
        self.assertRegex(missing.svg(), r'id="PeepExamSansRegular_0"')

    def test_script_and_stretch_variants(self):
        with TTFont(REGULAR) as tt:
            def emitted(tex):
                svg = layout(tex2mml(tex)).svg()
                refs = re.findall(r'href="#PeepExamSansRegular_(\d+)"', svg)
                return [tt.getGlyphName(int(gid)) for gid in refs]

            self.assertEqual(emitted("0^{0^{0}}"), ["zero", "zero.ssty1", "zero.ssty1"])
            self.assertEqual(emitted("\U0001d7f6"), ["u1D7F6"])
            for tex, base in [(r"\left(\frac{3}{8}\right)", "parenleft"),
                              (r"\int_0^1", "integral"), (r"\sqrt{\frac{3}{8}}", "radical")]:
                variants = tt["MATH"].table.MathVariants
                index = variants.VertGlyphCoverage.glyphs.index(base)
                records = variants.VertGlyphConstruction[index].MathGlyphVariantRecord
                larger = {v.VariantGlyph for v in records if v.VariantGlyph != base}
                self.assertTrue(larger.intersection(emitted(tex)), tex)

    def test_svg_consumers(self):
        eq = layout(tex2mml(r"\frac{5}{9}"))
        previous = zm.config.svg2
        try:
            for mode in (True, False):
                zm.config.svg2 = mode
                svg = eq.svg()
                root = ET.fromstring(svg)
                x, y, w, h = map(float, root.get("viewBox").split())
                captured, paints = capture_region(root, (x, y, x+w, y+h), [])
                tags = {n.tag.split("}")[-1] for n in ET.fromstring(captured).iter()}
                # Definition paths alone cannot paint a reused SVG2 symbol.
                self.assertNotIn("use", tags)
                self.assertEqual(len(paints), 1 if mode else 3)
                tonal = Image.open(BytesIO(render_tonal_svg(svg.encode(), w))).convert("RGBA")
                self.assertIsNotNone(tonal.getchannel("A").getbbox())
                with pymupdf.open() as pdf:
                    page = pdf.new_page(width=w, height=h)
                    draw_svg_region(page, svg.encode(), (0, 0, w, h))
                    pix = page.get_pixmap(alpha=True)
                    mask = Image.frombytes("RGBA", (pix.width, pix.height), pix.samples).getchannel("A")
                    print("SVG2", mode, "PDF alpha bbox", mask.getbbox(),
                          "reference", raster(svg, 1).getchannel("A").getbbox(), "region paints", len(paints))
                    if mode:
                        self.assertLess(mask.getbbox()[3] - mask.getbbox()[1], h * .25)
                    else:
                        self.assertGreater(mask.getbbox()[3] - mask.getbbox()[1], h * .75)
        finally:
            zm.config.svg2 = previous


if __name__ == "__main__":
    unittest.main()
