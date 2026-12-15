# Extraction error register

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

All cases below are in review. The test names in
[check_reported_questions.py](check_reported_questions.py) identify the
originals by filename and SHA-256. The linked reports retain earlier findings.

| Category | Original and question | Failure and behaviour to preserve | Check |
| --- | --- | --- | --- |
| Unicode registry | All pipelines, synthetic font collisions | Apply confirmed font-specific mappings once. Preserve raw evidence and keep unconfirmed proposals out of builds. Check provenance after edits and removals. | [test_unicode_registry.py](../tests/test_unicode_registry.py) |
| Glyphs | Cambridge 0607_m24_qp_12 Q6 | MMBinary printed multiplication was read as a hash. Keep the printed equation intact. [Report](unicode-reports.md) | test_q6_glyphs |
| Figure labels | Cambridge 0607_m24_qp_12 Q4 | Four dimensions and the two scale-note fragments belong to the trapezium. Check placement visually too. [Report](figure-label-reports.md) | test_q4_figure_labels |
| Grids and tables | Cambridge 0580_m25_qp_12 Q5(b) | Empty table cells erased the drawing. Preserve 13 shaded tiles and 12 rules. Inspect the tile arrangement in the overlay. | test_q5b_grids |
| Glyphs and arithmetic | Same paper Q7 | Interleaved spans and hash characters broke the signed products. The browser grouped two operators into one span. Check glyph order, both multiplication signs and LaTeX in both adapters. | test_q7_glyphs_arithmetic |
| Glyphs, fractions and responses | Same paper Q8 | Preserve π, both fractions, the standalone integer and five blanks separated by four less-than signs. | test_q8_glyphs_fractions_response |
| Grids and powers | Same paper Q10 | Preserve the drawn shape, the quantity before cm² and the answer unit. Check the diagonal in the overlay. | test_q10_grids_powers |
| Powers | Same paper Q12(a) | Attach detached exponents to letters and numbers in both differences of squares. | test_q12_powers |
| Table and figure ownership | Same paper Q18(a) | A discarded table cell supplied a stray minus one to a later figure. Retain the value only in the table. | test_q18_table_label_ownership |
| Inline fractions | Same paper Q23 | The denominator was attached to prose and the numerator to punctuation. Require a centred pair around a painted rule. Preserve 1/10 and the final full stop in both adapters. | test_q23_inline_fraction |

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
