# Grade thresholds (M6)

Status, 23 December 2026: sheets are read and shown (Grade thresholds
workspace). The tables proposed below still await a decision and do not exist.

**As built.** `whiskers/threshold-layout.js` (component `threshold_layout`) reads a
sheet's tables when intake keeps it. The reading is stored with the sheet, in
`document.metadata_json.thresholds`:
`{ reader, version, printed, tables: [{ kind, grades, rows: [{ label, max, values, components? }] }], issues }`.
A `null` value is a grade the sheet prints as unavailable or leaves empty. A row that
does not fit its columns or its own order is dropped and named in `issues`. `max` is `null`
when the sheet does not say which of its totals an option is out of. A sheet with one
result and no option codes has one row, `Overall`. Sheets kept
without a reading, or read by an older version, are read from their original when
viewed, and that reading is not written back. Library listings leave `thresholds` out.
A later move to tables can be filled from these readings.

**IB subject reports.** IB prints its boundaries in each subject's report, so they are
kept with that `examiner_report`, under the same key (component `ib_report_layout`).
Rows also carry `paper` (`HP1`, `BIA`, `overallS`; B is both levels), `name`, `detail` and
`variant` (`AM TZ1`, as papers are kept). Of a session's translations one is used,
English first (`webui/series-papers.js`). Two different tables printed under one name, and
ranges that do not follow on, are left out and named in `issues`.

Thresholds describe one examination series: the raw mark needed for each grade
on each component, and the weighted total needed for each grade on each option
(combination of components). They are not a predicted grade for an assembled
exam. Preserve what is printed: blanks, partial scales and stated rules are kept
as such and never filled in.

## Evidence

The archive holds 4,115 Cambridge threshold sheets (`*_gt.pdf`), all in
`import/`, none in the library. They cover 2006–2025: 2,373 IGCSE/O Level and
1,742 AS & A Level. A survey of every 12th sheet (342):

- **Every sheet has a text layer** and prints `Grade thresholds taken for
  Syllabus NNNN (Subject) in the <series> examination.` One printed
  `0580/0581`, the shared-cover pairing (see Identity).
- **Pages:** 275 one page, 63 two, 4 three.
- **Option table:** 293 of 342 print one. 274 label it with a weighting
  column ("Maximum mark after weighting").
- **Grade scales (header rows):**

  | Scale | Sheets | Notes |
  | --- | --- | --- |
  | `A* A B C D E F G` | 133 | IGCSE option table |
  | `A B C D E` | 111 | AS & A Level component table |
  | `A B C D E F G` | 110 | IGCSE component table (A* never exists per component) |
  | `A* A B C D E` | 92 | A Level option table |
  | `A C E F` | 52 | 2006–09: partial scale with a stated rule |
  | `A B E` | 38 | early AS & A Level: partial scale |
  | `9 8 7 6 5 4 3 2 1` | 28 | IGCSE 9–1 syllabuses |
  | `1 2 3 4 5` | 15 | to be identified (Pre-U or a numbered scale) |
  | `8 6 4`, `9 7 5`, `1 3 5` | 13 | partial numbered scales |
  | `a b c d e` | 5 | AS grades inside an A Level sheet |
  | none found | 6 | to inspect |

- **Identification:** `gt` files already identify as `grade_threshold`
  (`identification.js`). In a 60-sheet sample 54 verify with a series key
  `[board, code, year, series]`. The 6 unverified are early sheets with no
  Cambridge publisher or qualification text on the page (`0580_s08_gt`).

## Anatomy (0580 June 2024, one page)

1. **Identity.** Title "Grade thresholds – June 2024", the qualification and
   syllabus line "Cambridge IGCSE™ Mathematics (without Coursework) (0580)", and
   the statement line above.
2. **Component table.** Header "Minimum raw mark required for grade:", columns
   `Maximum raw mark available`, then one column per grade (here A–G). One row
   per component: `Component 11 | 56 | – | – | 27 | 22 | 18 | 13 | 8`. A dash
   (`–`, or `n/a` before 2010) means the grade is not available on that
   component, the tier's limit; it is not a zero.
3. **Notes.** "Grade A* does not exist at the level of an individual component."
   Before 2010 also the rule for unprinted grades: "B is set halfway between
   A and C … G is set as many marks below F as E is above it."
4. **Option table.** "The overall thresholds for the different grades were set
   as follows." Columns: `Option`, `Maximum mark after weighting`, `Combination
   of components`, then A*…G. Row: `AX | 160 | 11, 31 | – | – | – | 77 | 63 | 50
   | 36 | 22`. AS & A Level sheets print separate A Level and AS options on the
   same table or the next page.

Component `42` is component 4, variant 2, matching `paper_entry`
(`component_code = '4'`, `variant_code = '2'`). Pre-2010 `Component 3` has no
variant (`variant_code = ''`). A row therefore links to a paper key without
guessing.

## Proposed storage

Three tables, all new, created empty by `addMissingTables` (no migration of
existing data). The sheet itself is a `document` of kind `grade_threshold`,
already allowed, kept as a source at `series` scope (materials P3).

```sql
-- One per threshold sheet read. Re-reading adds a new set; the latest is used.
CREATE TABLE grade_threshold_set (
    id INTEGER PRIMARY KEY,
    document_id INTEGER NOT NULL REFERENCES document(id),
    extraction_run_id INTEGER REFERENCES extraction_run(id),
    awarding_body TEXT NOT NULL,
    syllabus_code TEXT NOT NULL,            -- one row per code for 0580/0581
    exam_year INTEGER NOT NULL,
    series_code TEXT NOT NULL,
    notes_json TEXT NOT NULL DEFAULT '[]'   -- printed rules, verbatim, with page
);
-- One per printed row of either table.
CREATE TABLE grade_threshold_row (
    id INTEGER PRIMARY KEY,
    set_id INTEGER NOT NULL REFERENCES grade_threshold_set(id),
    kind TEXT NOT NULL CHECK (kind IN ('component', 'option')),
    label TEXT NOT NULL,                    -- '42' or 'AX'
    component_code TEXT,                    -- component rows: '4'
    variant_code TEXT,                      -- component rows: '2' or ''
    components_json TEXT,                   -- option rows: ["11","31"]
    qualification_level TEXT,               -- option rows: 'A', 'AS' or NULL
    maximum_mark INTEGER,                   -- raw (component) or weighted (option)
    page INTEGER NOT NULL,
    bbox_json TEXT NOT NULL,                -- source region of the row
    position INTEGER NOT NULL
);
-- One per printed cell. A printed dash is kept as available = 0.
CREATE TABLE grade_threshold_value (
    row_id INTEGER NOT NULL REFERENCES grade_threshold_row(id),
    grade TEXT NOT NULL,                    -- 'A*', 'C', '7', 'a'
    minimum_mark INTEGER,                   -- NULL when not available
    printed TEXT NOT NULL,                  -- '27', '–', 'n/a'
    PRIMARY KEY (row_id, grade)
);
```

Grades not printed (the 2006–09 partial scales) get no value row; the
printed rule stays in `notes_json`. Nothing derives them.

## Reader

A new Whiskers component, `threshold_layout`, registered in `versions.js`,
reading page-text lines only (no layout engine):

1. Find each table's grade header: a row of grade tokens at one baseline.
   Their x-centres define the grade columns. The maximum-mark and
   combination columns come from their header words.
2. Rows start at `Component NN` or an option code at the option column's left
   edge. Each cell is assigned to the column whose centre it overlaps.
3. Validate before publishing: every grade cell is a number, `–` or `n/a`;
   numbers do not increase down the scale; none exceeds the row's maximum;
   option combinations name components present in the component table.
   A sheet failing any check is kept as a source and not read.

## Ambiguities to resolve on real sheets

- The `1 2 3 4 5` scale (15 sheets) and the 6 sheets with no header found.
- AS options printed inside A Level tables: how each sheet labels the AS rows
  (separate heading, lowercase grades, or an `AS` column).
- Carry-forward and "candidates who…" notes (1 sheet mentions carrying forward).
- Two-page sheets: whether the option table header repeats.
- Shared sheets (`0580/0581` before 2010): one set per printed code, as for
  shared covers.
- Amended or reissued sheets (`_gt (1).pdf`, `_gt-2.pdf` duplicates in the
  archive): duplicates by hash are occurrences; differing bytes need review.

## First reviewable change

1. Keep verified threshold sheets as sources at `series` scope in intake (the
   materials P3 step, coordinated with that thread).
   **Done (22 December 2026).** Intake keeps a verified Cambridge `gt` sheet as
   a `grade_threshold` document, not read, at
   `repository/Cambridge/<qualification>/<code>/<year>/<name>_gt.pdf`. It has
   one `document_identity` per printed syllabus `[board, code, year, series]`,
   with blank component and variant, so the sheet may arrive before or after
   the series' papers. Identical bytes are duplicates. A sheet with different
   bytes for a series that already holds one fails with "Compare the two
   before keeping this one" and stays in `import/`. Unverified sheets
   (`0580_s08_gt`) stay unsupported. Checked on a scratch Hosted library:
   `0580_s24`, `0580_s10` (plus its same-bytes copy `_gt (1)`), `9702_w19`
   and `0580_s08`. The different-bytes refusal was not exercised; no
   real reissue with different bytes was found.
2. Add the three tables and `threshold_layout`; read the component and option
   tables on a 300-sheet A/B, recording every sheet that fails validation.
3. Show a series' thresholds in the Grade thresholds workspace (22 December
   2026: examiner reports and thresholds have their own workspaces and stay
   out of the question's study aids). No grade is ever computed for a student
   from these tables.

## Later: boundaries for an assembled test (roadmap idea, 22 December 2026)

Once examiner reports and threshold tables are read, a teacher could get
suggested grade boundaries for a test assembled in Assessments from questions
of several source papers. Each question's marks would carry its source
component's printed thresholds, for example as a fraction of that component's
maximum, combined in proportion to the marks drawn from each source.
Examiner-report comments on the same questions could show which ones were
found hard.

This is not designed yet. Constraints to keep:

- The result is an estimate derived by Peep, labelled as such, and never
  shown as a Cambridge threshold.
- It uses only printed thresholds. A grade a sheet does not print, or a
  component marked "n/a", contributes nothing; it is never interpolated.
- Each suggested boundary names its sources (component, series, printed
  value), so a teacher can check it.
- It needs a decision on how to combine sources (by marks, by question, or
  only within one syllabus and scale) before any code is written.
