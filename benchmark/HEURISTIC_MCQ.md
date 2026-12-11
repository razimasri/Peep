# Cambridge MCQ heuristic development record

This cycle used Cambridge 0654 March 2025 Paper 12 and its mark scheme. The latest AI rerun was the read-only reference. The draft heuristic database and extracted assets are local. Question revisions are drafts and mark links are proposed.

## Architecture

- The active Cambridge importer already parsed cover and filename metadata, found printed question numbers, decoded legacy symbol fonts, and assigned PDF elements to questions. The original objects keep text, diagrams and tables in separate lists. The SQLite adapter writes ordered blocks, choice ownership, source regions, figure components, math spans and marking links using the established schema.
- The SQLite adapter calls the active importer directly with two PDFs. It uses the same content-addressed asset writer as the AI assembler. The comparison is a separate read-only command that checks source hashes before matching by question and part path, choice label, text and geometry.
- The existing debugger reads stored blocks, label relationships and figure replays from either extraction. Source PDFs supply the faded reference and typography anchors. Stored replays supply the coloured figure overlay.
- The active Cambridge flow uses `cambridge.py` and the profiles in `importers/routing.py`. The superseded standalone prototype can be recovered from Git history.

## Changes made during the cycle

1. Established the baseline from the active importer with a schema adapter, choice markers, coarse figure groups, table detection and printed answer-key rows.
2. Split figures by option bands and by horizontal gaps in stem artwork. Assigned figure labels to those groups, retained the original graphical drawing state, and matched inline rasters by their PDF image-block coordinates.
3. Used table boundaries and printed option markers to reconstruct rows and cells even when the PDF table detector returned a single merged body row. Removed leading question numbers from the text while retaining their source anchors.
4. Used glyph baselines, font sizes, private-use mappings and thin rules to store scripted notation, isotope notation, chemical formulas, quantities and stacked fractions as LaTeX. Reused the existing debugger to render the resulting draft.

## Comparison

The table scores the original and final databases with the same comparison rules. The initial report from before tuning is also retained locally.

| Measure | Initial | Final |
| --- | ---: | ---: |
| Questions detected | 40 | 40 |
| Choices detected | 160 | 160 |
| Mark-scheme rows aligned | 40 | 40 |
| Matching text groups | 124 of 200 | 198 of 200 |
| Matching visual regions by location and owner | 18 of 42 | 42 of 42 |
| Matching table contents and structure | 0 of 10 | 10 of 10 |
| Matching LaTeX expressions | 0 of 16 | 16 of 16 |
| Retained raster operations | 0 | 1 |

Two groups have the same text in a different order, in Questions 16B and 28. Nine label-assignment findings involve Questions 9, 14, 25C, 28 and 38. Seven visual regions differ in their recorded vector operation counts, in Questions 2B, 2C, 2D, 28, 34A, 34B and 35. The reports include block IDs, page regions and tolerance-based coordinate findings. Visual-region matches indicate alignment and ownership. Native operation counts and coordinate tolerances leave graphical completeness for manual review.

## Limits and next cycle

- Deterministic rules handled the printed answer key, regular option layouts, table cells, common script baselines and supported formula layouts. The importer validates the PDF pair against both covers and filenames. The syllabus edition range is supplied at import. Cover instructions, blank pages and shared reference pages stay in the source PDFs for this cycle. Nested questions, cross-page question assembly and rotated layouts are outside this MCQ profile.
- The current vector selection can retain whole native draws or eligible stroke subpaths. Investigate remaining differences after manual review, especially compound paths and graphics whose drawing bounds cross figure boundaries. Different native path groupings can describe equivalent artwork.
- Target AI assistance at cases where glyph placement does not settle which annotation belongs to which diagram or how symbols form an expression. Use the source and manual review to adjudicate questionable benchmark labels before adjusting general rules.
- The next cycle should select a new paper explicitly and preserve the independent initial snapshot before further tuning.

## Local commands

Run from the repository root with the project virtual environment. Use a fresh database path for any new import.

```powershell
$source = 'repository/benchmark/0654-m25-paper12-rerun/sources'
$library = 'repository/heuristic/0654-m25-paper12'
$db = 'database/0654-m25-paper12-heuristic.sqlite'
$review = 'generated/0654-m25-paper12-heuristic'

.\.venv\Scripts\python.exe -B benchmark/import_cambridge_mcq.py "$source/0654_m25_qp_12.pdf" "$source/0654_m25_ms_12.pdf" --edition 2025 2027 --database $db --library $library
.\.venv\Scripts\python.exe -B benchmark/compare_extractions.py database/0654-m25-paper12-rerun.sqlite $db --output "$review/final-comparison.json"
.\.venv\Scripts\python.exe -B benchmark/render_sqlite_review.py $db --library $library --review $review
```

The preserved baseline database ends in `-heuristic-initial.sqlite`. In the review directory, `initial-comparison.json` is the first saved result and `initial-comparison-comparable.json` scores the same snapshot with the final comparator. The final figures are available as linked SVG assets in the review directory and the content-addressed library.
