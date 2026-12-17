# Extraction error register

> **Python-era document.** Peep's only engine is now Whiskers in `webui/whiskers/` (registry: `webui/whiskers/versions.js`). Python file names and workflows below refer to the `python-final` tag. Where this conflicts with [AGENTS.md](../AGENTS.md) or the JS code, those win.

Use this record across exam boards, syllabuses, sessions and adapters. Group
reports by the behaviour that failed. A paper identifier locates evidence and
must never select a production rule. A passing check only covers its assertions.

## Before editing

1. Identify every affected category below. Follow the inputs and downstream
   consumers in [component versioning](../schema/extraction-versioning.md).
   For a glyph change include arithmetic, fractions, scripts, responses and
   labels. For layout include ownership, notation and rendering.
2. Read the linked reports, search code and tests for the previous solution,
   and trace it from source evidence through the kernel, saved SQLite rows
   and reader. Check what the browser build includes. If an existing rule is
   bypassed, fix the call path instead of creating a second mapping.
3. Run the prior checks to establish a baseline. Reproduce the new failure
   on the original and add a small synthetic test that fails before the fix.
   Include a similar case that must remain unchanged. Search beyond the
   reported paper for examples across fonts, years, syllabuses and boards.

## Recorded cases

### Development debugger correction reports

In explicit developer mode (`?developer=1`), the PDF inspector's **Extraction corrections**
panel records human expectations against saved regions or raw PDF.js text,
paths and images. Select objects, set classification, a shared group name,
intended question/part/choice/object owner and inclusion/exclusion, and explain
the intended result. Download the verbose correction diagnostics before closing;
drafts are session-only. Blank change fields retain prior intent; remove selected
corrections to start again. Use distinct group names to split a proposed group.

Reports retain PDF digest, page/geometry, source-object evidence, saved revision
and run provenance, intended output and action history. Raw PDF.js objects are
not MuPDF extractor IDs; use source geometry and evidence to trace the shared
engine. Missing evidence stays missing. A report never approves extraction or
edits a bank. Do not add generated files or PDFs to Git.

For each actual user-reported failure, add or update its existing category/case
below with the source reference, expected relationships, affected components and
implementation outcome. Trace the general rule and competing difficult cases
before changing it. Preserve the report's intent and approval history; never use
filename/question-number dispatch to satisfy it. Browser interaction smoke data
is not a human-reported extraction error or an approved case.

### Flowchart label fitting — 0478_s25_qp_21 Q10

Source PDF page 10, same source digest as Q3 below. `Grade ← "C"` was
stored with correct text, assignment-arrow math and figure ownership, but HTML
label fitting reduced its 11-point font to 1.95px. The inline MathML arrow
inflated the line box; shrinking only font-size left fixed line-height intact.
Render simple assignment arrows as inline glyphs within figure labels and fit
the complete line box with a transform, retaining source shear. Other maths
keeps its normal typesetting. Fixed-pitch labels use the source monospace family.

`>= 40 ?` contained fixed-pitch glyphs interrupted by a proportional-width
separator space. Permit whitespace inside an independently verified inline
fixed-pitch range; still require the nonspace glyph widths and advances.
Page-text revision 14 was already present in HEAD when this work resumed.
Focused original-page typography confirms the entire comparison is monospace.
Single-label Chromium DOM measurement now gives 11px with scale 0.916667,
instead of 1.95px. All ten existing typography tests passed. No screenshots or
broad browser suite. Manual review pending for all Grade assignments/arrows and
40/60/80 comparisons, including at narrower preview widths.

All cases below are in review. The test names in
[check_reported_questions.py](check_reported_questions.py) identify the
originals by filename and SHA-256. The linked reports retain earlier findings.

| Category | Original and question | Failure and behaviour to preserve | Check |
| --- | --- | --- | --- |
| Unicode registry | All pipelines, synthetic font collisions | Apply confirmed font-specific mappings once. Preserve raw evidence and keep unconfirmed proposals out of builds. Check provenance after edits and removals. | [test_unicode_registry.py](../tests/test_unicode_registry.py) |
| CFF symbols and adjacent table keys | Cambridge 0654_s11_qp_11 Q6, PDF page 4; SHA-256 `ce4d29bcb06e1372190fc4725b8a89888d366c650bcf43a37f8adf8b2f726306` | Opaque embedded CFF font `TT4D0o00` exposes ticks/crosses as control codes U+0013/U+0017. Recover verified a19/a23 outline fingerprints regardless of subset name; never globally map those codes. Expected rows: ✓✓✓, ✓✓✗, ✓✗✓, ✗✓✓. The preview groups a geometrically adjacent key/legend heading and aligned equality entries beside its table, preserving `✓ = yes`, `✗ = no`. Glyph revision 4; presentation-only placement needs no layout bump. | Focused original-page evidence/layout inspection recovered the exact matrix and both key entries. Existing symbol tests run; visual placement awaits manual review. No new tests or broad regressions. |
| Glyphs | Cambridge 0607_m24_qp_12 Q6 | MMBinary printed multiplication was read as a hash. Keep the printed equation intact. [Report](unicode-reports.md) | test_q6_glyphs |
| Figure labels | Cambridge 0607_m24_qp_12 Q4 | Four dimensions and the two scale-note fragments belong to the trapezium. Check placement visually too. [Report](figure-label-reports.md) | test_q4_figure_labels |
| Y-axis caption ownership | Cambridge 0654_s11_qp_11 Q14, PDF page 6; source digest as Q6 above | `temperature / °C` was decoded but left as body text. Existing axis-caption recovery required axes in one painted path and at least two caption lines. Use stroked segments across paths within the same figure, require a near-bottom/near-left axis crossing, and accept a single quantity/unit caption alongside existing multiline captions. Preserve the exact title, units, X/Y labels, time and both origin zeros. MCQ layout revision 21. | Focused original-page layout inspection; existing unscaled-axis and multiline-caption checks. Manual review pending; no broad regression or browser visual checks. |
| Tight artwork viewport | Cambridge 0654_s11_qp_11 Q30, PDF page 11; source digest as Q6 above | Bottom ground edge clipped in HTML. Original-page capture retains all nine paints, but its viewport ends at the bottom stroke extent with no rendering gutter. Add 1.25 PDF points around MCQ figure viewports, bounded by their question/choice slot. Preserve original PDF clips and table-rule exclusions rather than disabling clipping globally. MCQ layout revision 22. | Focused original bounds/paint inspection and existing MCQ layout checks. Manual confirmation of the bottom edge at normal and resized preview widths remains pending; no browser screenshots or visual checks performed. |
| Grids and tables | Cambridge 0580_m25_qp_12 Q5(b) | Empty table cells erased the drawing. Preserve 13 shaded tiles and 12 rules. Inspect the tile arrangement in the overlay. | test_q5b_grids |
| Glyphs and arithmetic | Same paper Q7 | Interleaved spans and hash characters broke the signed products. The browser grouped two operators into one span. Check glyph order, both multiplication signs and LaTeX in both adapters. | test_q7_glyphs_arithmetic |
| Column arithmetic | Cambridge 0478_m25_qp_12 Q1(b), PDF page 2; SHA-256 `6ea658aca60951f42dc9d14d49424664a6da9fb69c1ef57b4af1a22f2311a36e` | Binary addition remained separate text rows because notation supported inline arithmetic but not stacked operands. Recognise a numeric upper row, signed lower row, aligned digit origins and a matching horizontal rule in the same part, with no intervening text. Store one right-aligned LaTeX array with the rule; exclude the consumed rule from artwork. Preserve leading zeros (`10011011` above `+00010011`), the unanswered result and surrounding instructions. General numeric column addition/subtraction, not a paper/subject-specific exception. Written notation revision 9. | Original-page notation inspection produced one equation and consumed rule seqno 1; all nine existing written-notation tests passed. Manual maths layout review pending. No new tests, full-paper extraction or visual checks. |
| Glyphs, fractions and responses | Same paper Q8 | Preserve π, both fractions, the standalone integer and five blanks separated by four less-than signs. | test_q8_glyphs_fractions_response |
| Grids and powers | Same paper Q10 | Preserve the drawn shape, the quantity before cm² and the answer unit. Check the diagonal in the overlay. | test_q10_grids_powers |
| Powers | Same paper Q12(a) | Attach detached exponents to letters and numbers in both differences of squares. | test_q12_powers |
| Table and figure ownership | Same paper Q18(a) | A discarded table cell supplied a stray minus one to a later figure. Retain the value only in the table. | test_q18_table_label_ownership |
| Table rules leaking into retained artwork | Cambridge 0654_s11_qp_11 Q22, PDF page 9; source digest as Q6 above | Header divider between pH and temperature appears in the apparatus asset. Layout removes table rules, but capture replays the original page and recaptures rules inside the neighbouring illustration viewport. Carry thin-rule source bounds from recognised tables into artwork capture and exclude matching paints, rather than cropping overlapping apparatus. MCQ artwork revision 2. | Focused original-page retained-paint inspection; manual verification pending. Preserve the full apparatus and native table/header divider, with no duplicated rule in the image. |
| Inline fractions | Same paper Q23 | The denominator was attached to prose and the numerator to punctuation. Require a centred pair around a painted rule. Preserve 1/10 and the final full stop in both adapters. | test_q23_inline_fraction |

### Inline font lost inside a merged span — 0478_s25_qp_21 Q3

Source: PDF page 3, SHA-256
`d32afc1d844e0d9bdd32a8ede6015204b0cf8221cca0ec69cbb9a307d2903882`.
The prose ending `them in the array Names[]` arrived as one AllAndNone span,
flags 4, despite the last seven glyphs having a measured 6.6-point fixed advance.
Whole-span font detection therefore discarded the inline font distinction before
storage; HTML string matching was not the initiating failure for this example.

Preserve source-relative `style_ranges` within unchanged spans. Recognise
word-bounded inline fixed-pitch fragments only when their own glyph widths and
horizontal advances match an independently established page/font/size pitch.
Require varied multi-character evidence; never select variable names or infer a
whole anonymous font's family. Typography projects those ranges per character
through existing normalisation into styled runs, retaining source ranges for
inspection. The range representation accepts bold/italic as well as font family,
but does not invent missing weight evidence for the unresolved case below.
Canonical plain text plus style runs remains authoritative; Markdown/LaTeX are
not introduced as text-storage formats.

Page-text revision 12, MCQ/written typography revision 7. Focused original-page
capture yields proportional `them in the array ` plus monospace `Names[]`, with
unchanged text; all ten existing typography tests pass. Manual HTML verification
pending, including surrounding prose and previously reported Q7/Q8 font cases.

### Lost bold in merged-font HTML typography — 0478_m25_qp_22 Q9

Source: PDF page 10, same SHA-256 as Q7 below. Reported expression:
`Z = (A NAND B) XOR (NOT (NOT B NAND C))`. The user confirms that the PDF
debugger displays its weight correctly while HTML does not. Exact tracing finds
one AllAndNone span with flags 4 (serif only), so capture_typography stores
`bold: false` and HTML faithfully emits no strong element. This is not an
HTML CSS-weight failure: the anonymous merged font retains different glyph
outlines but has lost per-face weight metadata in the extracted span.

The expression uses two distinct A glyphs: variable A is glyph 90, operator A
is glyph 20. Embedded outline areas/bounds corroborate Arial Bold and Arial
Regular respectively against installed reference fonts (normalised to 1000 em):
glyph 90 area 228766, bounds (0,0,718,716); Arial Bold area 229424, bounds
(0,0,718.26,715.82). Glyph 20 area 154753, bounds (-2,0,669,716); Arial Regular
area 154028, bounds (-1.46,0,668.46,715.82). The native debugger can therefore
show the distinction through source outlines while span flags cannot recover it.

Implemented: expand embedded CFF outlines and match exact drawing fingerprints
against `importers/font_outline_weights.json`. Its 203 entries (70 bold) were
verified against installed Arial, Courier New and Times New Roman regular,
italic, bold and bold-italic reference outlines, normalised to 1000 em. Catalogue
verification required bidirectional contour distance and bounds within 2.5
units at 1000 units/em and area difference at most 3%; ambiguous weight matches were omitted.
Those comparison tolerances and installed fonts are not runtime dependencies.
Normal extraction uses exact hashes only, independent of subset names, glyph
IDs or source words. Unknown shapes retain existing flags; never infer a global
AllAndNone weight. Both verified regular and bold weights remain distinct inside
one source span via `style_ranges` with `verified_outline` evidence.

Page-text revision 13. The focused expression projects bold Z/A/B/B/C with
regular operators and punctuation. All 14 existing typography/symbol tests
passed. Native/browser source bundles include the same catalogue. Future
catalogue changes require a page-text behaviour revision. Full-paper bold
coverage and HTML visual approval remain pending; 20 inspected ASCII outlines
did not meet catalogue verification and were deliberately left unchanged.

### Dotted leaders obscuring label typography — 0478_m25_qp_22 Q8

Source: PDF pages 8–9, same SHA-256 as Q7 below. In (a), `Fields` and in (b),
`Reason` incorrectly became monospace; in (d), `SELECT` incorrectly stayed sans
serif. Each label and its long dotted answer leader share one anonymous source
span. Repeated dots dominated the fixed-pitch estimator's 95% agreement, hiding
the label's actual spacing. Measure only the text preceding the first dotted
response leader. Preserve source spans and the existing response-space handling;
do not assign families based on these words or a font-wide substitution.
Page-text revision 11 invalidates dependent typography in both pipelines.
Expected: Fields/Reason use proportional sans-serif; SELECT uses monospace.
Manual review remains pending, including Q7's previously corrected flowchart.

### Quoted flowchart decisions and short monospace labels — 0478_m25_qp_22 Q7

Source: PDF page 6, SHA-256
`b11e7365d885f0b67ab327dc723ef63dc8f352a6a6d50b5dd17c36a0d13c3bc5`.
The quoted decision continuations `'Y' ?`, `'A' ?`, `'S' ?`, `'M' ?` remained
question text because diagram-label ownership rejected question marks except
numeric decision values. Accept short quoted literals followed by a question
mark inside the figure, preserving normal prose-question exclusions.

The anonymous AllAndNone font is shared by proportional prose and fixed-pitch
diagram text. Longer labels established a 6.6-point advance at size 11, but short
labels lacked enough distinct characters for independent identification. Validate
their own consecutive horizontal glyph advances against a unique measured pitch
from the same page/font/size. Do not globally mark that font as monospace or
override spans whose measured advances disagree. Written layout revision 16;
page-text revision 10 (dependent typography/artwork invalidated).

Focused original-page inspection attached all four quoted labels to the figure
and found no non-monospace flowchart labels. All 31 existing typography and
written-layout tests passed. Manual review remains pending: quoted decisions
must stay in their diamonds; START/STOP, INPUT/OUTPUT, variables, decisions and
Yes/No branches must use consistent monospace without changing surrounding prose.

### Wrapped checkbox options — 0478_m25_qp_12 Q1(c)

The supplied HTML placed A/B's checkbox between the two lines of its option
text, while C/D formed proper rows. A square vertically centred beside wrapped
text overlaps both source lines; the response composer misread it as an embedded
blank. Exclude box-shaped responses from fill-in paragraph grouping, and merge
vertically adjacent, left-aligned text fragments into one cell beside the square.
Keep the option letter separate and retain existing inline dotted blanks.
Presentation-only fix: no extraction component bump or re-extraction required.
Manual review pending: all four options should have one square to the right of
their complete text, with A/B wrapping naturally and C/D unchanged.

### Column arithmetic follow-up — 0478_m25_qp_12 Q1(b)

Manual review rejected revision 9's tightly packed operands and attached plus
sign. Revision 10 uses one column per digit and a separate operator column,
with explicit inter-column spacing and a rule across the full array. This
preserves the place-value layout needed for binary addition without introducing
a paper-specific rule or supplying the answer. Verify digit alignment, leading
zeros, operator separation and full-width rule manually; the previous visual
expectation was not met and approval remains pending.

Renderer regression: revision 10 used `@{...}` array column spacing unsupported
by bundled KaTeX, causing literal LaTeX in HTML. Matplotlib MathText also rejects
all array environments, crashing debugger generation. Revision 11 emits plain
`r`/`c` columns, verified with bundled KaTeX's MathML renderer. The debugger
recognises numeric arrays, draws their cells and rule individually, and accepts
the older spacing spec for saved revisions. Both old and new numeric-array
formats rendered into an in-memory debugger PDF; all nine existing written
notation tests passed. Reload and re-extract for the corrected HTML expression;
saved numeric arrays must no longer crash the debugger. Visual spacing review
remains pending. No general MathText support for arbitrary LaTeX arrays is claimed.

## Running the checks

From the repository root with the project environment, run both commands
before and after related changes. The first uses synthetic fixtures. The
second runs all recorded originals through the native adapter and canonical
kernel in temporary libraries, then checks stored content and relationships.

```powershell
.\.venv\Scripts\python.exe -B -m unittest tests.test_unicode_registry tests.test_pdf_symbols tests.test_written_notation tests.test_written_layout tests.test_extraction_versions
.\.venv\Scripts\python.exe -B benchmark/check_reported_questions.py
```

Originals stay under the ignored local import folder. A missing or changed
original fails the local check. Record the affected cases as unverified and
run the remaining checks. Never replace an expected digest just to get a pass.
Run the [paper review cycle](DEVELOPMENT.md) for visual changes and the approved
corpus. Verify the affected browser workflow when an adapter or reader changes.

## Existing symbol work

- [UnicodeRegistry](../unicode_registry.py) resolves both adapters. Its
  catalogue reads legacy observations from import/unicode_symbol_catalogue.csv
  and current rows from data/unicode/unicode_catalogue.csv. Neither source
  authorizes a replacement. Local observations remain outside the browser build.
- Put reviewed rows in data/unicode/unicode_annotations.csv using UTF-8 and
  columns `font,code,replacement,classification,confirmed,notes`.
  Use an exact font name, U+ hexadecimal code and an explicit yes, true or 1.
  Use one row per font and code. A confirmed mapping overrides a shipped
  default. A verified outline takes priority over both. AllAndNone subsets
  require outline evidence even for confirmed entries.
- Restart native extraction and run `python tools/build_browser.py` after edits.
  The generated ZIP includes confirmed font/code/replacement triples and their
  confirmation flags. Keep private notes and examples out of these fields.
  A clean deployment cannot see ignored local annotations. Promote reusable
  verified rules into the tracked mapping or outline tables with regression
  tests and a glyph revision bump before deploying them to other users.
- [unicode_map.py](../importers/cambridge/unicode_map.py) supplies stable
  font and character mappings. [pdf_symbols.py](pdf_symbols.py) recognizes
  embedded outlines. [evidence.py](../importers/cambridge/evidence.py) retains
  raw spans and attaches decoded text. Check [notation](cambridge_notation.py)
  consumers that read positioned raw glyphs as well as normalized spans.
- AllAndNone can encode both ordinary letters and symbols as the same character
  within one font. Verify the embedded outline. Preserve unknowns and test
  genuine letters, digits, private-use collisions and renumbered glyphs.
  Never promote an AI suggestion to a global character substitution.

## Adding or reopening a case

Add a row with category, board, original, question and part, symptom, expected
behaviour and test name. Add the source digest and a focused assertion to the
runner, reusing the paper class or adding a new one. Extend the synthetic
suite for the general rule and add its command here. Keep PDFs, generated
data and review output local. Record baseline, affected component revisions,
results, visual review links and approval history in the local register.

If an older case regresses, reopen it and preserve the previous expectation
and evidence. Investigate competing requirements together. Document the source
evidence and review decision for any intentional change to an expectation.
Only explicit human review approves a snapshot.
