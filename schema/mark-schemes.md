# Deterministic mark-scheme capture

## Status

**v0.1 capture (18 December 2026); stored from 19 December.** Whiskers reads mark
schemes with the geometry-first `scheme_layout` component
(`webui/whiskers/scheme-layout.js`, entry point `readScheme` in
`mark-scheme.js`). See [E3](../roadmap/extraction.md#e3-mark-schemes) for
current work. Intake accepts verified standalone schemes after their paper.
The explicit actions are the Mark scheme tab's **find and import**
(magnifier) and **Extract answers** (re-extract). Both run the capture,
save the original in the repository and one `whiskers-js-scheme` extraction run
with a `mark_scheme` and one `mark_entry` per printed group (answer keys and
written groups, points in `rules_json`), and propose `part_mark_entry` links by
label (`1(b)(i)` → question 1, part `b/i`) in `whiskers/scheme-links.js`.
Re-extracting a scheme replaces only that importer's earlier reading, and is
refused once a person has approved or rejected one of its links. Question-paper
re-extraction prunes those proposed links with the old reading and relinks by
label after activation; other engines' scheme runs, alignment records and
reviewed links still hold re-extraction. Answer-key runs succeed when every key
links; written runs are `needs_review` (scoring logic not interpreted). There is
no full alignment yet. Existing banks may hold Python-captured schemes and
alignments; they stay readable, with unknown provenance, and their papers are
withheld from automatic re-extraction.

## One reader, three marking models (not one schema per qualification)

Recent (2022–2025) Cambridge IGCSE and AS & A Level schemes share one template:
cover, generic marking principles, subject principles, an annotation legend,
optional level-descriptor tables, then a ruled `Question | Answer | Marks`
grid with an optional fourth column (`Guidance`, `Notes`, `Partial Marks`…),
often on rotated landscape pages. What varies is the **marking model**, by
subject and question type, on both qualifications:

| Model | Seen in | Shape |
| --- | --- | --- |
| `point` | maths (9709, 9231), sciences (9700–9702), CS (9618, 0478), accounting, geography | One anchor per Marks-column line: codes (`M1`, `A1`, `B1`, `*M1`, `DM1`, `B1FT`, `B1 FT`, `B1dep`, `B1*`, `SC1`, run-on `M1A1`) or scalars (`2`, `2dep`). A code in round brackets, `(M1)`, is a mark of an alternative route (`bracketed`). A wrapped allocation is one anchor: `B2, 1,` over `0` and `DB` over `2,1,0` give one token with `partial: [1, 0]`. Points follow the ruled rows: a ruled cell with one anchor beside it belongs to that point whole; a cell merged across several marked rows stays whole on the first; in a row with several anchors, or without rules, text joins the anchor at or above it. Bold "Alternative method…" headings, and a bold "or" row between two marked routes, start numbered alternatives. A trailing bare scalar with no text is the printed total. Labels may carry a capital for a lettered alternative question (`11B(i)`). |
| `levels` | history (9489, 0470), business (9609, 0450), English (9093) | One cap (e.g. 30) with indicative content, marked against level bands: document-wide AO tables, per-question tables, or AO grids nested inside the answer cell (9609). |
| `choice` | MCQ keys (9708 P1, 0455 P1) | One-mark A–D rows. |

So IGCSE and A Level do **not** need separate schemas; one schema records the
model per group. Older and historical layouts (outline, headerless columns,
2009 combined variants) remain on the ported fallbacks below.

## Reading v0.1 (schema 2)

Column boundaries are the vertical rules crossing the header row (the shared
pdfplumber-style `findTables` edges, rotated into reading orientation and
classified there); header-word midpoints are a recorded fallback. A second
header on a page bounds the grid above it. Merged Marks/Notes spans
(`2 Only award…`) are split. Group starts are question-column labels
(wrapped labels rejoin); unlabelled rows and a label reprinted on the next page
continue the previous group. Every non-blank span is owned by one cell or left
`unassigned`; page kinds (`cover`, `principles`, `annotations`,
`level_descriptors`, `marking_table`, `guidance`) are recorded.

Each schema 2 entry keeps the schema 1 fields (`printed_label`,
`maximum_marks`, `answer_text`, `guidance_text`, `rules`) and adds `model`,
`points[]` (`allocation_text`, parsed `allocation` tokens, `answer`,
`guidance`, `alternative`, per-cell `regions`), `alternatives[]`,
`printed_total`, `maximum_origin` and `diagnostics`. Regions are unrotated PDF
points with zero-based pages, as for question regions. `maximum_marks` comes
only from a printed total, a single allocation, or (sciences) the sum of uncoded
per-point scalars, flagged `maximum_origin=sum_of_scalar_points`, or the part's share
of a mark printed under a table of several parts, where their points add up to it
(`maximum_origin=points_of_group_total`). Coded M/A/B
allocations are never summed. Document `levels[]` hold `heading`, `scope`
(question labels parsed from "Question 1(a)", "Questions 2, 3 and 4"), and
bands (`level`, `min`, `max`, `descriptor`, `regions`); tables continued onto
the next page are joined. Levels-only documents use variant `level_descriptors`.

Since `scheme_layout` 8 a row printed across the whole table before its first
label ("FA 5 is …; FA 6 is …") is kept as `{"kind": "table_note", "text": …}`
in the diagnostics of the entry that follows, and where one ruled row holds
several marks a built fraction's rows all go to the point its bar falls to.

Since `scheme_layout` 9, where one ruled answer cell stands beside several
marks, the points without print carry the same `answer_runs` as the point
that holds it, with `answer_shared: true`; their plain `answer` stays empty.

Since `ib_markscheme_layout` 8 the IB science tables ("Question | Answers |
Notes | Total", variant `ib_markscheme_table`) carry the same `points[]`: one
point for the print up to each tick (in a cell without ticks, up to each ";"
that ends a line), `allocation_text` "1" (empty for print without either), the notes as `guidance` of the first point or of the point a
paragraph names ("MP2 …"), `alternative` counting the ALTERNATIVE headings
above, `answer_runs` / `guidance_runs` as below, and `unassigned` lines. The
IB running-text readers (mathematics, and sciences to 2015) have no points.

### Cell runs (`scheme_notation` 19)

Each point also carries `answer_runs` and `guidance_runs`: the whole cell in
reading order as runs, `{"text": …}` and `{"latex": …}` pieces in the shape of
question-paper blocks and table `cell_runs`, so the runs alone reproduce the
cell. `null` only for an empty cell. The plain `answer` and `guidance` (and
`answer_text`, `guidance_text`) are unchanged beside them. Saved points keep
the runs in `mark_entry.rules_json` when a cell has them; older readings have
none, which means not read, not plain. A run holding a symbol Whiskers could
not read (U+FFFD) carries its shape in `symbols`, see
[unread symbols](extraction-versioning.md#unread-symbols).

Since `scheme_notation` 3 a cell is first cut into bands of print
(`scheme-blocks.js`). A band holding built maths (a fraction bar with print
above and below, a drawn root, brackets in pieces, a sum or integral sign) is
read whole from its glyphs and drawn rules: nested fractions, roots, tall
brackets, matrices, limits and scripts become one LaTeX run; upright words and
the scheme's own words ("their", "oe", "isw", "M1 for", bracketed optional
working at a formula's ends) stay text. A band that cannot be read with every
glyph accounted for keeps its earlier reading (stacked plain rows at worst),
and the other bands of the cell are unaffected.
Since `scheme_notation` 4 a band of plain rows is read the same way when it
prints small raised or lowered figures and the row reading returns none of
them (it would store "A = 106" for 10⁶).

Since `scheme_notation` 13 signs drawn as small pictures are read. The MuPDF
adapter gives the ink of each small image mask as `ink` on the image evidence
(page-space boxes of its parts, each with twelve columns' top and bottom as
fractions); the PDF.js adapter gives none. By shape (awaiting the owner's
confirmation): a thin shaft with a head at its right end over letters is
`\overrightarrow{…}`; a round dot over a letter is `\dot{…}`, at mid-height
`\cdot`, on the line a stop, three in a row `\cdots` or `\ldots`; a wedge
closing to a third of its height is `\geqslant` or `\leqslant`; a thin wave is
`\sim`. A cell whose runs would still hide drawn ink ends with a text run
` [not read here: a root sign, two arrows over letters, a small drawn mark]`
(counts in words), so a plain row never passes for the whole cell.

Since `scheme_notation` 17 a piecewise definition (rows after one unpaired
brace) is a `cases` environment, a unit letter after a number inside maths is
upright (`\,\mathrm{m}`), and a line of working that the row readers would
set half as maths and half as text, with no word, unit or chemical formula in
it, is read whole as one formula.

Since `scheme_notation` 18 a drawn root or vector arrow that the runs do not
show is set where its ink is: what it covers becomes `\sqrt{…}` or
`\overrightarrow{…}` in place, so a plain row does not read as other maths
("s = 150" for s = √150). Only a sign whose covered print cannot be placed is
left to the note at the end of the runs. Since `scheme_layout` 10 a column
vector or matrix set in bracket pieces goes whole to one point.

Since `scheme_notation` 19 expressions printed side by side are separate
`latex` runs with the text run `" "` between them (H₀ and H₁, two ways of
working, the cells of a small table), and a row of plain numbers is text with
a space between each. Since `scheme_layout` 11 a heading row across the table
("Method 2 – …") opens the `answer` of the mark below it.

Since `scheme_notation` 14 and `scheme_layout` 7 a point carries
`answer_figure: true` or `guidance_figure: true` when its ruled cell holds a
figure: a picture, a sketch (slanted or curved ink that is no root, larger
than a formula's signs) or an axis with ticks. The cell's runs then leave out
the figure's loose labels (whole printed rows of short pieces in or just
beside it) and end with the text `[figure: not read here]`; a cell with a
figure and no print has that run alone. The plain `answer` and `guidance`
keep the labels as before. One cell shared by several points is flagged on
the first. Schemes without ruled columns are not looked at. The flags are
kept beside the runs in `mark_entry.rules_json`.

`scheme-notation.js` `readingEvidence` turns one page's lines, spans, raw
glyphs and paths into the reading frame (most scheme pages are landscape
through `/Rotate 90`, with evidence in unrotated points), so the
question-paper readers run unchanged. Step 1 reads raised and lowered scripts,
one printed row at a time against that row's main size, with `cellScripts`:
digit and sign scripts become Unicode scripts in the text (`15a²`, `V₂`),
and powers of ten, quantities with units and letter scripts become formulas
(`4.7 \times 10^{7}`, `\pu{4.7E7 J}`, `E_{\text{K}}`). Words such as "oe",
"isw" and bracketed working stay text. A row keeps its plain text, never a
guess, when its scripts cannot all be placed, when the reading would not spell
what the plain text spells, when a smaller glyph stands on or under a short rule
(a small built fraction, as the half of a square root written as a power) or
follows a sign or comma, or when the row was cut out of a span shared with the
next column. A quantity or chemical formula read over an italic letter is
dropped (`4C` is four capacitances); a quantity needs a number, then a unit
with a script or after a printed space, and no letters running on; a unit
product stays whole (`\pu{3.2E7 N s}`). Letter scripts are set upright
(`y^{\text{k}}`) whatever the print.

Step 2 (version 2) reads built maths per cell. `displayRows`
(`written-display.js`) is called on the cell's own lines, glyphs and paths; a
display it builds (fraction, root, sum, integral, matrix) replaces the printed
rows whose every item it read. Words of the scheme vocabulary ("oe", "isw",
"cao", "their", "awrt", "FT", "or" …) are recognised inside a formula by their
upright style (italic for "their") and returned to text, or to `\text{}`
inside a group; an unknown upright word, two statements on one line, or an
upright unit after a number reject the display. Rows no display took are
composed: a stacked fraction on a drawn bar (its parts centred over and under
the bar, one row each) is set into the row whose axis it stands on, tall
brackets printed in pieces become one pair around what lies between them, and
a small digit row above a tall bracket becomes its power. The composition is
dropped for the whole cell (back to step 1) when a bar is one-sided, a part
spans a bar end, a stray script stands by a bar, or a host row cannot be put
in left-to-right order. Every latex run is checked for balanced groups and
environments. Not read: roots, limits and integrals the display reader does
not build, cases braces, and formulas wrapped over several lines; those rows
stay as step 1 left them.

### IB mathematics markschemes (`ib_maths_markscheme_layout` 8)

The running-text reader (`boards/ib/maths-markscheme.js`) gives each entry
`points[]`, `alternatives[]` and `label_regions` in the shape above, and the
scheme `unassigned` lines. A point is the print from one mark code to the
next; the code at the right of the row ("M1", "(A1)(ft)", "A1 N2", "AG") is
its `allocation_text`. A "Note:" with the rows under it is the `guidance` of
the point above it (of the point it stands in, before a part's first code).
"METHOD 1", "EITHER", "OR", "THEN" are `alternatives`, counted on each point.
`answer_runs` and `guidance_runs` come from the scheme notation reader over
the point's own spans; a point it cannot read, or whose reading set an arrow
as a script, carries its plain text as one text run. The entry's
`printed_label`, `maximum_marks` and `answer_text` are as before points
existed: there the raised half of a part's first formula can stand under the
part before it, and mark codes and notes are in the text. The points put
those rows in the part they are printed in, so the points, not `answer_text`,
are the reading to show. "continued…" notices are in no point. The other IB
readers (science tables, running-text subjects) have no points yet.

### Baseline (16 schemes, 2022–2025, A Level and IGCSE, 15 syllabuses)

Group maxima summed to the cover's maximum mark, or to the question paper's
printed allocations, for 9709/45, 9231/12, 9618/43, 9700/52, 9701/33, 9702/52,
0452/23, 0460/42, 0478/11 and both MCQ keys. Explained differences: 9489/41 and
0470/21 sum all optional questions; 0450/12 has one Marks value missing from the
text layer (diagnosed `no_allocation`); 9609/32's cover says 100 while its QP
and scheme both total 60. 9093/22 yields its three level schemes with correct
scopes. No QP or scheme was changed to force agreement.

### Known limits and next steps

1. **Notation** (`scheme_notation`): scripts and built maths are read per
   cell (see Cell runs). Next: sum and integral limits, roots and cases the
   display reader leaves, units inside display formulas, and formula
   boundaries that start mid-expression.
2. Nested tables and level grids inside answer cells (9702 data tables, 9609 AO
   grids) are kept as answer text; read them with the QP table stage.
3. Associate document level schemes with groups by scope and model; link
   bracketed guidance codes ("max 4", "Dep on both M marks") via
   `scheme-semantics.js`.
4. Store and publish: done for explicit actions (see Status). Remaining: JS
   alignment (below) and debugger corrections saved as human revisions.
5. Sample older years (2015–2021) and O Level before retiring any fallback.
   Older unruled "Question Number | Key" answer keys are read by the
   `key_grid` fallback (scheme_layout 2; checked on 8780 w11/w12/w14).
6. **Schemes through intake and maintenance.** Intake: done (20 December
   2026). A verified standalone scheme is its own import job, run after the
   batch's question papers; once its paper is in the library it publishes
   through `publishSchemeIntake` (the magnifier's `publishSchemeSource`, then
   removal of the `import/` copy). Without its paper it waits in `import/`,
   held but not recorded as a failure, and is tried again on the next scan.
   Maintenance: `maintenance.js` lists schemes whose latest
   `whiskers-js-scheme` run predates the current `scheme` snapshot (which,
   through `scheme_notation`, includes `written_notation` and its inputs), evidence
   provider or glyph assignments, after every question paper, and skips
   schemes with reviewed links or alignments; `whiskers.js` re-reads them with
   `publishSchemeExtraction`. Remaining: keep a scheme
   whose paper never arrives as a source (needs `paper_document` to be
   optional) and link it when the paper is appended (the initial append does
   not call `linkSchemeEntries`).
7. Written answers begin with the restated (bold) question text; strip it.

### Revision holds (review, 20 December 2026)

Most holds in `reconciliation.js` stop a changed *shape* rather than lost human
work, and a held background job is not retried until versions change. Explicit
Re-extract already accepts part and choice changes. A live-library count (1,408
runs, 0 holds, about 100 papers updated since the last bumps) did not justify
changing background behaviour yet; recheck `whiskers_job` failures after the
next maintenance pass. If holds appear, in order: accept part/choice changes in
maintenance and record them on the run; accept `needs_review` when no worse
than the previous run; update cover codes, maximum marks and page geometry
instead of holding; version shared resources per run like sections; design
question split/merge (new and retired question rows, stable IDs; changes the
`AGENTS.md` rule); protect approved questions individually, not per paper.

The debugger opens a scheme from a question's **Mark scheme** tab (developer
mode) at that question's group, with the mark-scheme role set (question label,
answer, mark allocation, guidance, question total, alternative heading, level
band, general guidance, notation, table, figure, page furniture). It reads the
scheme live with the PDF.js provider; corrections are downloaded, not saved.

## Recognition (schema 1 fallbacks)

When no ruled grid is recognised, `readScheme` falls back to the ported capture.
It recognizes observable Question / Answer / Mark(s) table headers, with optional
Guidance or Partial Marks; subject codes and years never select the layout.
Quarter-turn rotation is normalized for analysis without changing the evidence
or original. A page without a recognized table can use the QP-constrained
`indented_outline` variant or `scoped_answer_columns` for historical
answer/allocation/guidance columns. Printed syllabus/paper headers preserve
combined-document scopes. Unsupported content stays unresolved.

The storage contract below is part of the canonical schema and stays in force;
schema 2 captures will be projected onto it when publication is implemented.

## Storage contract, version 1

The `mark_scheme.structure_json` field defaults to `{}` for old rows, meaning
unknown. Never label legacy content with current provenance.

A captured scheme structure contains:

- `schema_version`: 1, independent of extraction behavior revisions.
- `variant`: `answer_table`, `indented_outline`, `scoped_answer_columns` or
  `unresolved_source`.
- `pages`: complete text-layer evidence with lines, spans, fonts,
  coordinates, directions, dimensions and rotation, in unrotated page
  coordinates.
- `unassigned`: page indices and line IDs not assigned to marking rows. These
  can include notices, general instructions, rubrics, continuation material,
  headers and footers. They must not be assumed to be disposable boilerplate.
- `issues`: explicit unresolved extraction/interpretation diagnostics.

Each relational `mark_entry` represents one printed row fragment. It is a
**marking group**, not an assertion that its candidate responses score
independently. `maximum_marks` is set for a single explicit scalar allocation or
cap, or constrained by a known QP allocation with `maximum_origin=question_paper`.
The original printed allocations remain independently available for validation.
Method, accuracy and other non-scalar allocations remain text with a null maximum;
they are never added up. A scalar and notation suffix merged into a single PDF
span can be separated conservatively when an explicit marking code is present.

`rules_json` contains `schema_version`, `kind`, `allocation_text`, `unresolved`
and `source`, with optional `printed_allocations`, `associations`, `paper_scope`
and `semantics`. `source` identifies a zero-based page and line IDs; associated
`mark_entry_source` regions use `displayed_page` coordinates, within the recorded
page dimensions, even for rotated PDFs. Full native evidence remains available
for reanalysis. `kind=choice` also records `correct_choice` for unambiguous
single-mark A–D rows; other rows use `kind=marking_group`.

Answers and separate examiner guidance are retained together through their
entry. A planning question's section requirements and cap stay in the same group
as its candidate answers. The small explicit semantic grammar recognizes caps,
selection counts, stated scoring bands, dependency references, ECF/no-ECF,
required numeric combinations, tolerances and standalone OR method branches.
Each rule retains source wording or line evidence. A scheme's own printed legend
can establish A/B/C/M code roles; code values, parentheses and legend line
references are preserved without summing compensatory or dependent allocations.
Incomplete PDF table tags fall back to visual row capture when they omit
continuation text. Missing scoring bands and
dependency conditions remain unknown. No semicolon-to-independent-point
conversion or inferred level-band arithmetic is generated.
`marking_logic_not_interpreted` explicitly records this limitation. Repeated
labels across pages are separate source fragments; continuation reconciliation
remains unresolved. Exact QP identifier matches create proposed part/subtree
associations rather than verified relationships. Scope must match for combined
documents; uncertain identities remain catalogued without automatic bank alignment.

General guidance remains readable text in `general_guidance`; it currently
includes all unassigned lines, including boilerplate. `structure_json` provides
their exact evidence. Purely graphical meaning remains in the original source
PDF, not in this text-layer capture. Equation reconstruction, diagrams and rubric
relationships require further development. Source coverage is not semantic
interpretation or approval.

## Provenance and execution (target)

Register a scheme pipeline and component (for example `written_scheme`
depending on `page_text`, `metadata` and `written_layout`, and `mcq_scheme`)
in `versions.js` before storing scheme runs. Persist the snapshot closure on
each run. Unresolved written groups produce `needs_review`. No production AI
or OCR.

## Alignment (target)

Extract the QP first. Identical stored QPs reuse their exact revisions;
different bytes claiming the same identity need explicit review. A verified
scheme without its QP is retained with pending alignment and aligned when the
QP arrives, without duplicating the hierarchy.

`mark_scheme_alignment` records input signatures, exact QP parts/revisions,
source component snapshots, state and result JSON. A `scheme_alignment`
component depends on the scheme and layout components. Changed structure
creates another audit row and marks old rows stale. Only unreviewed links owned
by the aligner can be removed; approved relationships are retained and flagged
for revalidation. QP revision activation must revalidate alignments; until it
does, `reconciliation.js` withholds papers with linked schemes.

Missing parts, uncovered scored parts, incompatible allocations, suspicious
printed sums and uncertain scope are explicit diagnostics. Neither source is
rewritten to force agreement.

See the [development log](../benchmark/mark-scheme-development.md) and the
[continued session log](../benchmark/mark-scheme-session2.md) for documents
tested with the Python engine and the research that informs the port.
