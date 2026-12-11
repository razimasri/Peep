"""Standalone presentation experiment. All corpus-derived artifacts stay in generated/."""
from collections import Counter
from base64 import b64encode
from io import BytesIO
import json
from pathlib import Path
import re
from statistics import median
import sys
from time import perf_counter
from xml.etree import ElementTree as ET

import pymupdf
import resvg_py
from PIL import Image, ImageDraw, ImageFont
from latex2mathml.converter import convert
import ziamath as zm
from ziamath.tex import tex2mml

from inventory import OUT, ROOT

sys.path.insert(0, str(ROOT))
from debug import _latex_pdf

FONT_DIR = ROOT / "generated/peep-exam-sans"
REGULAR = str(FONT_DIR / "PeepExamSans-Regular.ttf")
BOLD = str(FONT_DIR / "PeepExamSans-Bold.ttf")
CASES = [
    ("Greek and zero", r"\alpha+\Omega=0.020"),
    ("Upright units", r"7.2\times10^{-8}\,\mathrm{mol}\,\mathrm{s}^{-1}"),
    ("Chemical reaction", r"2\mathrm{Li}+\mathrm{F}_2\longrightarrow2\mathrm{LiF}"),
    ("Left isotope scripts", r"{}^{27}_{13}\mathrm{Al}^{3+}"),
    ("Nested scripts", r"q_{i_{0}}^{n^{2}}"),
    ("Delimiters and root", r"\left[\frac{\sqrt{u^2+9}}{t_0}\right]"),
    ("Large operators", r"\sum_{j=0}^{n}\int_0^1 t^j\,dt"),
    ("Matrix", r"\begin{pmatrix}0&a\\b&1\end{pmatrix}"),
    ("Bold alphabet", r"\mathbf{v}=0"),
    ("Bold math face", r"\beta_{0}+4"),
]


def layout(mathml, font=REGULAR):
    return zm.Math(mathml, size=24, font=font, margin=0)


def raster(svg, scale=2):
    data = resvg_py.svg_to_bytes(svg_string=svg, zoom=scale, skip_system_fonts=True)
    return Image.open(BytesIO(data)).convert("RGBA")


def mathtext(tex):
    pdf, _, _ = _latex_pdf(tex, (0, 0, 0), "Arial", 18)
    with pymupdf.open(stream=pdf, filetype="pdf") as doc:
        pix = doc[0].get_pixmap(matrix=pymupdf.Matrix(8/3, 8/3), alpha=True)
        return Image.frombytes("RGBA", (pix.width, pix.height), pix.samples)


def paste(canvas, image, x, y, maxwidth):
    if image.width > maxwidth:
        image.thumbnail((maxwidth, image.height))
    canvas.paste(image, (x, y), image)


def specimen():
    image = Image.new("RGB", (1120, 2400), "white")
    pen = ImageDraw.Draw(image)
    label = ImageFont.load_default(size=19)
    pen.text((22, 12), "MathText / debugger PDF", fill="black", font=label)
    pen.text((570, 12), "Ziamath / Peep Exam Sans", fill="black", font=label)
    timings = []
    y = 50
    for title, tex in CASES:
        pen.line((22, y, 1098, y), fill="#cad1d7")
        pen.text((22, y + 5), title, fill="#315875", font=label)
        font = BOLD if title == "Bold math face" else REGULAR
        start = perf_counter()
        equation = layout(tex2mml(tex), font)
        svg = equation.svg()
        ztime = perf_counter() - start
        right = raster(svg)
        paste(image, right, 570, y + 32, 525)
        try:
            start = perf_counter()
            _, ink, _ = _latex_pdf(tex, (0, 0, 0), "Arial", 18)
            mtime = perf_counter() - start
            left = mathtext(tex)
            paste(image, left, 22, y + 32, 520)
        except ValueError:
            pen.text((22, y + 45), "Unsupported by MathText", fill="#803b31", font=label)
            y += 50 + right.height
            continue
        timings.append((title, ztime, mtime, equation.getsize(), equation.getyofst(),
                        [(ink[2]-ink[0])*4/3, (ink[3]-ink[1])*4/3]))
        y += 50 + max(left.height, right.height)
    image.crop((0, 0, image.width, y)).save(OUT / "comparison.png")
    return timings


def inline_sample():
    parts = ['<!doctype html><meta charset="utf-8"><title>Inline math alignment</title>',
             '<style>body {font:24px Arial;margin:24px} p {margin:32px 0} '
             'i {display:inline-block;width:20px;border-top:1px solid teal}</style>']
    for tex in (r"q_0", r"\frac{3}{7}", r"y^{x_0}"):
        mml = convert(tex, display="inline")
        equation = layout(mml)
        payload = b64encode(equation.svg().encode()).decode("ascii")
        parts.append(f'<p>Native {mml} <i></i> text &emsp; SVG <i></i>'
                     f'<img alt="equation" style="vertical-align:{equation.getyofst()}px" '
                     f'src="data:image/svg+xml;base64,{payload}"><i></i> text</p>')
    (OUT / "inline.html").write_text("".join(parts), encoding="utf-8")


def corpus():
    inventory = json.loads((OUT / "inventory.json").read_text(encoding="utf-8"))
    results = []
    counts = Counter()
    for tex in inventory["expressions"]:
        row = {"latex": tex}
        for route, translate in (("direct", lambda value: convert(value, display="block")),
                                 ("wrapper", tex2mml)):
            try:
                mml = translate(tex)
                root = ET.fromstring(mml)
                counts[route + "_converted"] += 1
            except Exception as exc:
                row[route + "_conversion_error"] = repr(exc)
                continue
            row[route + "_literal_macro"] = any(re.search(r"\\[A-Za-z]+", n.text or "") for n in root.iter())
            try:
                eq = layout(mml)
                svg = eq.svg()
                tree = ET.fromstring(svg)
                gids = [n.get("id") for n in tree.iter() if n.tag.endswith("}symbol")]
                row[route + "_notdef"] = any(g.endswith("_0") for g in gids)
                row[route + "_svg"] = svg
                counts[route + "_rendered"] += 1
            except Exception as exc:
                row[route + "_render_error"] = repr(exc)
        results.append(row)
    (OUT / "corpus.json").write_text(json.dumps(results), encoding="utf-8")
    for start in range(0, len(results), 12):
        page = Image.new("RGB", (1050, 78 * min(12, len(results)-start)), "white")
        pen = ImageDraw.Draw(page)
        for i, row in enumerate(results[start:start+12]):
            pen.text((5, i*78+4), str(start+i), fill="black")
            for x, key in [(35, "direct_svg"), (550, "wrapper_svg")]:
                if key in row:
                    paste(page, raster(row[key], 1.35), x, i*78+6, 480)
        page.save(OUT / f"private-{start}.png")
    counts["different_svg"] = sum(r.get("direct_svg") != r.get("wrapper_svg") for r in results)
    counts["direct_notdef"] = sum(r.get("direct_notdef", False) for r in results)
    counts["wrapper_notdef"] = sum(r.get("wrapper_notdef", False) for r in results)
    print(dict(counts))


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    # Warm font loading. Timings include conversion and serialization on the Ziamath side.
    for face in (REGULAR, BOLD):
        start = perf_counter()
        layout(tex2mml("1"), face).svg()
        print(Path(face).name, "first render seconds", round(perf_counter() - start, 3))
    _latex_pdf("1", (0, 0, 0), "Arial", 18)
    timings = specimen()
    inline_sample()
    (OUT / "metrics.json").write_text(json.dumps(timings, indent=2), encoding="utf-8")
    print("Median ms (Ziamath, debugger PDF)", [round(1000*median(t[i] for t in timings), 2) for i in (1, 2)])
    if (OUT / "inventory.json").exists():
        corpus()
