# OpenType math rendering with Peep Exam Sans

**Recommendation.** Use Ziamath for a future local, vector-SVG presentation prototype. Defer production adoption until the translation and SVG compatibility checks below are part of that presentation layer. Keep the original LaTeX in SQLite as the source for each output. The PDF debugger uses MathText and the source font family to match printed source geometry. The experiment calls its existing PDF function for comparison.

## Two translation routes on the local question bank

The read-only scan covered 35 workspace SQLite snapshots, including historical passes and generated import checks. Twenty-seven contained expressions. The scan took the union of text in LaTeX columns and nested `latex` properties in JSON columns. It deduplicated exact strings across snapshots, preserving whitespace. This measures coverage of the available inventory, including fragments from earlier extraction passes.

| Outcome | latex2mathml → Ziamath | Ziamath LaTeX helper → Ziamath |
| --- | ---: | ---: |
| Distinct stored inputs tested | 47 | 47 |
| Conversions to parseable MathML | 47 | 47 |
| Conversion exceptions | 0 | 0 |
| SVG renderings | 47 | 47 |
| Rendering exceptions | 0 | 0 |
| Expressions emitting glyph 0 (.notdef) | 0 | 0 |
| Expressions emitting a literal control word | 0 | 0 |

I inspected both rendered columns across all 47 expressions. **22 pairs differed**. Each contained at least one single ASCII letter in an upright LaTeX group. With standalone conversion, a single-letter group such as `\mathrm{K}` becomes an unqualified MathML `mi`. Its default italic form changes the typography of chemical symbols, unit symbols and isotope labels. Multi-letter groups generally retained their upright form. Ziamath's LaTeX helper handles this case during conversion and the SVG shows the upright letters. Handing both routes to the same font and layout engine isolates the problem to the derived MathML. Both routes faithfully drew some incomplete source fragments, including a one-sided parenthesis and an unfinished equality. Successful layout cannot establish the correctness of the extracted source.

**Failure attribution.** The observed loss of upright styling belongs to latex2mathml 3.81.1. The synthetic control `\ce{NaCl}` also passes through as a literal macro and still yields SVG. Explicit chemistry built with ordinary upright symbols, scripts and arrows worked. Ziamath's nested-script selection and its default SVG encoding have separate limitations described below. The corpus exposed no missing Peep glyphs. A synthetic unavailable code point produced glyph 0, confirming that the missing-glyph detector can distinguish this case. The benchmark detects emitted .notdef symbols and visibly inspects output. It cannot prove coverage for every mathematical alphabet or macro.

## What the font contributes

At size 24, the fraction rectangle's measured thickness and vertical center matched the Peep font's `FractionRuleThickness` and `AxisHeight` from fontTools independently, scaled by 24 / units-per-em. This held in both Regular and Bold. The emitted glyph IDs for tall parentheses, the integral and the radical belonged to the corresponding vertical variant lists in the OpenType MATH table. This establishes that the font drives layout as well as outlines.

Ordinary zero used the two-contour Peep glyph. Mathematical sans-serif zero selected `u1D7F6`. Scripts used the dotless script zero. Nested scripts stepped down in size and remained legible, but both levels of a nested zero selected `zero.ssty1`. The font also supplies `zero.ssty2`. Ziamath's node sizing uses powers of the first-level script percentage and a minimum size. Peep supplies distinct first- and second-level percentages (70 and 57). Do not assume complete OpenType MATH or script-style fidelity.

The side-by-side specimen uses original expressions, the debugger's actual Arial/MathText PDF output at 18 pt, and Peep at 24 SVG units. The debugger uses its normal inline math setting. Ziamath uses block layout here. Display-style fractions and large operators visibly occupy more space. The matrix rendered with aligned cells and stretched parentheses in Ziamath. MathText rejected the matrix environment. Greek, italic variables, scientific notation, radical bars, isotope pre-scripts, charges and reaction arrows were legible. The bold alphabet example selects a bold variable within Regular. The final row selects the Bold math font for the whole Ziamath equation. [Comparison specimen](comparison.png)

| Example | Ziamath width × height | Signed bottom offset | Debugger ink width × height |
| --- | ---: | ---: | ---: |
| Left isotope scripts | 64.42 × 32.08 | −7.44 | 61.33 × 30.40 |
| Nested scripts | 31.01 × 37.19 | −12.77 | 29.33 × 35.47 |
| Brackets, radical and fraction | 107.93 × 79.13 | −32.76 | 77.87 × 44.80 |

All dimensions above use CSS-pixel equivalents. Ziamath reports a layout box. The debugger measures thresholded PDF ink and subsequently fits it to a source rectangle. These measurements combine engine, style and typeface differences. Reusing source ink rectangles as fixed CSS boxes would distort the presentation.

## SVG compatibility and inline placement

The default SVG2 output stores glyph paths in `symbol` elements and paints them using `use href`. A fraction bar is a separate rectangle. resvg rendered the whole expression. Peep's retained-region selector accepted only the rectangle, and its PyMuPDF SVG-to-PDF path painted only the bar. At native size the PDF alpha bounds spanned 3 pixels vertically, compared with 50 pixels in the resvg reference. Set `zm.config.svg2 = False` in an isolated rendering process for Peep-compatible SVG. The same fraction then emitted direct paths, the selector retained all three paints, and PDF ink spanned 51 pixels. The setting is process-global. Standalone image embedding also isolates SVG IDs between equations.

With zero margin, `getsize()` gives layout width and height, and `getyofst()` gives the signed bottom of the box relative to the baseline. At intrinsic size, set an inline image's CSS `vertical-align` to that offset in pixels. For a nonzero SVG margin subtract the margin from the offset, and scale the result if the image is resized. For an existing SVG canvas the API also exposes `drawon(svg, x, y, valign="base")`. Chrome displayed the subscript, inline fraction and nested power aligned with surrounding text and baseline guides. The native MathML column uses the browser's default math face. [Browser alignment specimen](inline.png)

## APIs and reusable translation

Tested with Python 3.14.7, Ziamath 0.13, Ziafont 0.11 and latex2mathml 3.81.1. Pin those versions for reproducing the experiment. The Ziamath wheel declares the latter two packages as dependencies. Neither of those wheels declares further runtime dependencies. Ziafont reads glyph outlines and font tables. No TeX installation or remote rendering service was involved. Matplotlib 3.11.2, PyMuPDF 1.28.2, Pillow, fontTools and resvg_py 0.5.0 served the comparison and verification. The linked documentation identifies itself as 0.11, so the probes use the installed 0.13 APIs. [Ziamath documentation](https://ziamath.readthedocs.io/en/latest/) · [Upstream repository and move notice](https://github.com/cdelker/ziamath)

```python
from latex2mathml.converter import convert
import ziamath as zm

# A separate translation step can supply native browser MathML or an OMML transform.
mathml = convert(latex, display="inline")
eq = zm.Math(mathml, size=24, font=str(font_path), margin=0)
width, height = eq.getsize()
offset = eq.getyofst()
svg = eq.svg()

# The tested convenience route applies Ziamath's LaTeX-specific conversions.
eq = zm.Math.fromlatex(latex, inline=True, size=24, font=str(font_path), margin=0)
```

Use the original LaTeX for every conversion. Validate the derived MathML structure and intended styles before sharing it across outputs. Ziamath's helper performs additional preprocessing, including adjustments for upright groups and some operators. Passing the MathML as a string also avoids sharing a mutable XML element with a renderer.

Chrome displayed standalone-converter MathML directly. In a separate local test, Microsoft's Office 16 MML2OMML stylesheet transformed the converter's fraction, matrix and paired scripts into native OMML fraction, matrix and sub/sup structures. The single-letter upright example gave an ordinary math run with no explicit upright style. An OMML transform cannot recover style information already lost in translation. This establishes a route to editable DOCX equations. Packaging a DOCX and reviewing it in Word remain outside this test. [latex2mathml API](https://pypi.org/project/latex2mathml/) · [Ziafont](https://pypi.org/project/ziafont/)

## Cost and reproduction

On this Windows PC the first equation took about 5.1 s with Regular and 5.9 s with Bold, including initial font loading. With both faces warm, the median across nine shared synthetic expressions was 8.3 ms for translation, layout and SVG serialization, and 243 ms for the debugger's uncached PDF generation and ink measurement. These are single-run end-to-end figures for different output formats. They exclude specimen rasterization and do not predict UI latency or cached debugger performance.

From the repository root, use a project-compatible Python environment with the comparison dependencies and the four local Peep fonts built as described in the [font instructions](../../fonts/peep-exam-sans/README.md).

```powershell
python -m pip install -r experiments/ziamath/requirements.txt --target generated/math-probe-libs
$env:PYTHONPATH = (Resolve-Path generated/math-probe-libs).Path
python experiments/ziamath/inventory.py
python experiments/ziamath/evaluate.py
python experiments/ziamath/test_presentation.py
```

The inventory opens SQLite with `mode=ro`. Full LaTeX strings, per-expression SVGs, contact sheets, measurements and the inline HTML are written to ignored `generated/ziamath-study/`. The evaluator can build the synthetic specimen without a corpus inventory. Only the synthetic specimens and aggregate findings accompany this experiment.
