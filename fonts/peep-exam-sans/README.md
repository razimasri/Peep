# Peep Exam Sans

Peep Exam Sans is derived from Lisnoti 2.012. The build removes the central dot
from five simple zero glyphs in each TrueType font. The existing composites for
subscript zero, numerator zero, denominator zero, ⅒ and ↉ inherit the dotless
zero from `uni2070`. The italic styles also inherit the change in their lining
zero via `zero`. The slashed-zero alternatives retain their original outlines.

## Build the fonts and specimen

Keep the four original Lisnoti 2.012 TTFs in `Lisnoti-ttf/` at the repository
root. Run these commands in PowerShell from the repository root using the
project's Python environment.

```powershell
.\.venv\Scripts\python.exe -m pip install -r fonts/peep-exam-sans/requirements.txt
.\.venv\Scripts\python.exe fonts/peep-exam-sans/build.py
```

The script writes `PeepExamSans-Regular.ttf`, `PeepExamSans-Bold.ttf`,
`PeepExamSans-Italic.ttf`, `PeepExamSans-BoldItalic.ttf`, a WOFF of each,
`Licence.txt` and `specimen.png` to the local `generated/peep-exam-sans/`
folder. Copy the WOFFs to `webui/vendor/peep-exam-sans/`, which the web UI serves. The specimen
compares each style side by side using ordinary zeros, superscripts, subscripts,
fractions and a mathematical expression. Use `--source-dir` and `--output-dir`
to select other local folders.

## Verification and license

The build checks the original contour structure and verifies the retained
coordinates, flags and bounds of each modified glyph. It compares the raw bytes
of all other glyph records and all tables except `glyf`, `loca`, `name` and the
checksum adjustment in `head`. This includes the character map, font metrics,
GSUB, GPOS, GDEF and OpenType MATH tables. The build also checks the new name
records and the full font checksum before writing the outputs.

Peep Exam Sans retains the original copyright notices and the
[SIL Open Font License 1.1](../../webui/vendor/peep-exam-sans/Licence.txt). Keep the
generated `Licence.txt` with the font files when distributing them.
