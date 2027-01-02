# Extraction error register

> Cases recorded before the Python removal name Python modules, tests and
> component revisions; those refer to the `python-final` tag. Their
> expectations still apply to the JS engine in `webui/whiskers/`, but their
> revision numbers do not match `webui/whiskers/versions.js` and their passing
> checks say nothing about the JS engine. Treat each as unverified in JS until
> it is re-extracted and compared.

Use this record across exam boards, syllabuses, sessions and adapters. Group
reports by the behaviour that failed. A paper identifier locates evidence and
must never select a production rule. A passing check only covers its assertions.

## Before editing

1. Identify every affected category below. Follow the inputs and downstream
   consumers in [component versioning](../schema/extraction-versioning.md).
   For a glyph change include arithmetic, fractions, scripts, responses and
   labels. For layout include ownership, notation and rendering.
2. Read the linked reports and search `webui/whiskers/` for the previous
   solution. Trace it from source evidence through the kernel, the saved
   SQLite rows and the reader. If an existing rule is bypassed, fix the call
   path instead of creating a second mapping.
3. Reproduce the failure on the original in the debugger (or with
   `node tools/whiskers.mjs reconstruct`).
4. Find the first stage where the content goes wrong, and fix it there. Work
   forwards: source evidence, glyphs, page text, layout, notation, typography,
   artwork, stored rows, presentation. A later stage must not patch over an
   earlier mistake.
5. Apply the generalisation standard below before writing the rule.

## Generalisation standard

Peep is meant to read papers from many exam boards. A report shows one symptom;
the fix must address the kind of document structure that caused it.

- **State the rule without the paper.** Write one sentence naming the source
  evidence and the relationship, such as "a label inside a closed outline
  belongs to that figure". If it needs a paper, question number, syllabus,
  board or particular subject wording, it is not ready.
- **Use evidence that travels.** Prefer glyph outlines, baselines, measured
  advances, painted rules, containment, alignment and repetition. Express
  distances relative to font size, line spacing or page scale. Explain any
  fixed threshold and where its value came from.
- **Separate board conventions from shared rules.** Numbering styles, option
  letters, mark notation, cover layout and boilerplate differ between boards.
  Keep these in routing, profiles or named data that a shared rule reads, not
  in conditions scattered through geometry code.
- **Replace constructs, do not just cover them.** When marks form a known
  construct (a column sum, fraction, table or code line), store its meaning,
  record the source marks it owns, and render it natively in HTML. Removing a
  mark from artwork is only safe when the native form draws it. An overlapping
  box is not ownership. Subjects have their own constructs: a Computer Science
  binary sum is not laid out like Mathematics or Physics notation.
- **Give recurring constructs their own recogniser.** A tricky construct may
  appear in only one syllabus and still deserve dedicated code. Show that it
  recurs across papers, name the code after the construct, and trigger it on
  printed structure, never on a syllabus code or question wording. Search local
  papers for its usual wording to find variants before settling the rule.
- **Look for a counterexample.** Name at least one similar-looking layout that
  must not change and check it. Where the evidence is ambiguous, keep the source
  text and emit a diagnostic instead of guessing.
- **Look beyond the report.** Inspect a few papers that differ in subject,
  session and component, and in board when one is available. Keep the sample
  small; bulk extraction needs explicit permission.
- **Record the scope honestly.** Use the widest scope actually checked:
  `one paper`, `one syllabus`, `several syllabuses` or `several boards`.
  Every case so far comes from Cambridge IGCSE, and only Cambridge routes exist,
  so no rule here is proven across boards.

If no general rule is justified yet, record the case as `open` with the missing
evidence. An open case is better than a special-case fix.

## Recorded cases

### Dense artwork sent to pairwise ray searches

- **Status:** open, first guard in worktree
- **Category and first failing stage:** native figures, optics candidate processing
- **Source:** Cambridge 0460_s18_qp_23 p14, map; [incident](../roadmap/extraction.md#e8-every-paper-imports-heavy-pages-and-the-order-of-reading).
- **Symptom and cause:** after the separate memory fix, about 90 seconds
  recorded for the paper; the ray reader compared lines across dense artwork.
- **Expected and general rule:** budget repeated comparisons per figure, not
  printed lines; keep the picture if no reader accepts it. Missing labels
  alone exclude nothing.
- **Must not change:** recovery of split rays, mirror hatching and unlabelled
  diagrams within budget, including other figures on a dense page.
- **Change:** drawing-readers.js, drawing-geometry.js, optics.js, records.js;
  optics_reading 9 → 10.
- **Scope checked:** local CLI extraction succeeded on 0460_s18_qp_23
  (dash search stopped) and 0625_s23_qp_21 (complete optics readings,
  no skip). See E8 for timings. No before/after content comparison or
  visual check; owner confirmed the earlier Hosted map, not this change.

### Source region off the page or without area failed the document

- Evidence: 8689_s24_qp_22 p3 and four more Tamil papers (8689 w20 21/22, w23
  21/22): after the part label is removed, a block holds only glyphs with no
  advance, so its box has zero width. 8687_w14_qp_2 p3: a part's ink starts at
  x = -0.98.
- Failure: `source_region` CHECK (`x0 >= 0 AND y0 >= 0 AND x1 > x0 AND y1 > y0`)
  rejected one row and the whole extraction failed.
- Fix: `records.js` `region()` clamps to the page origin and keeps a hairline
  (0.001 pt) extent. Projection only; runs that succeeded are unchanged, so no
  component revision changed.
- Checked: CLI `extract` on 8689_s24_qp_22, 8689_w23_qp_21 and 8687_w14_qp_2
  now succeeds with no out-of-range region. The other three were not re-run.
- Open: the Tamil text itself was not reviewed; zero-advance glyphs suggest
  the decoded text of these papers needs a separate look.

### Figures stored their whole page

- **Status:** fixed, awaiting review
- **Category and first failing stage:** figure capture
- **Source:** every captured figure; measured in a 624-paper Cambridge library
- **Symptom:** figures averaged 194 KB and made up 1.51 GB of a 1.70 GB library.
  About 92% of glyphs in a sample lay outside the visible box.
- **Expected:** a figure stores only what can be seen in its crop.
- **Cause:** the SVG replay drew the complete page and only set the viewport.
- **General rule:** omit text, paths and images whose bounds cannot touch the crop.
- **Must not change:** the visible artwork. 177 crops from 8 papers were
  pixel-identical in Chrome before and after.
- **Scope checked:** 8 Cambridge papers; figure data fell from 20.2 MB to 2.9 MB
  with the same figure counts and extraction states.
- **Change:** `mupdf-evidence.js` `capturePage`; `figure_capture` 1 to 2
- **Not verified:** other boards. Pages with tiling patterns still replay whole.
  Existing figures shrink only when their paper is extracted again.

### Development debugger correction reports

In developer mode, the PDF inspector records what a person expected against
saved regions or raw PDF.js evidence: roles, groups, owners, exclusions,
combined or split objects, maths reassignments, and table or vector candidates
marked out. The [web UI guide](../webui/README.md) describes the controls.
Drafts last for the session, so copy or download them before closing.

Reports also arrive in the library's `database/agent-reports.json`, the one queue for debugger feedback. The debugger files an
entry whenever it saves corrections that changed or a whole-question note, one per source file, question revision and session.
`report` is the `peep-extraction-intent` report below (absent from a note-only entry). `notes` (`[{note, view, noted}]`) are a
person's words about the whole question, also open in `question_flag`: read them as a symptom to investigate, not a patch. Newer
entries carry no page evidence (`originalEvidence`, `pageCaptures`, run diagnostics): locate by `source.sha256`, page and geometry,
or read the full capture from `human_correction`. Mark each entry `addressed` (with a short `resolution`) or `deferred`; the
debugger shows that answer to the person, so write the resolution for them.

To act on a `peep-extraction-intent` report:

1. Match `source.sha256` to a local original. If it is missing, say so and stop
   short of claiming a reproduction.
2. Read the report as expectations. A copied report (v7) is a patch of the question outline:
   `@@` headers give page and part, `-` lines are what the extractor saved, `+` lines what the
   person expects, `=` lines structural operations (`combine`, whose `→` gives the pieces' text in
   page order; `tie` = words that stay together such as a number and its unit; `one-label`; `maths`;
   `nest A inside B` = A belongs within B's construct, both sides named in full: maths inside a
   sentence, or a prompt or unit that goes with an answer space such as `w =` or `cm`). Variables
   in an answer prompt are the question's own: capture them as maths linked to the question, so
   a renamed variable stays consistent. `!` lines are artwork faults such as leaked text,
   and `note:` the person's reason. `= format #N mhchem "…"` and `= quantity #N \pu{…}` give the notation format the person chose; `= points-at #N → #F@(x,y) [element=…]` is a label pointing at a spot on a figure; `= intent #N <intent> [basis=…] note: …` is a hint about the paper (deliberate error, distractor, faulty working, suspected misprint or misreading), not an extraction fault; `note: as printed` means an entry that failed validation was confirmed as printed: keep it. `= native #N <verdict> assigned=<format[/kind]> [should-be=<type>] [faults=a,b]` is the person's verdict on the native type assigned to a figure, table or graph: `right` (keep this reading), `not_native` (it is not that kind of object: keep the picture), `wrong_type` (it should be `should-be`) or `wrong_reading` (right type, the listed parts misread). `#N` is a library `content_block` id; `source@x0,y0,x1,y1` is a
   PDF.js object box. Look up originals in the PDF or library. Downloads (v5 JSON) carry the same
   intent with full evidence. Either way these are hints: nobody marking up a page can hold the
   whole schema in mind. Work out which construct the person is pointing at and what complete
   capture of it needs, including ownership, semantics and native rendering. Unlisted fields mean
   unchanged, not confirmed correct. Roles: `notation` is maths and science notation (formulas, units,
   symbols); whether it is inline or on its own line comes from layout, not the report. `caption` a "Fig. 1.2"/"Table 2.5" caption whose `→` names its figure or table.
   Diagram labels and answer-choice text are `text` with an owner or group; older reports may say
   `formula`, `latex`, `maths`, `equation`, `figure_label` or `mcq_answer`.
   `⚛` marks chemistry, which Peep writes in mhchem (`\ce{…}`, `webui/whiskers/chemistry.js`).
   A human's LaTeX is a hint: under `⚛`, plain maths such as `H_2O` is shorthand for `\ce{H2O}`.
   Read a terse or plain hint as lazy or incomplete, not as an unusual convention, unless the
   human's note says otherwise.
3. Locate objects by page and geometry. `page` is one-based, `pageIndex` zero-based, coordinates
   are unrotated PDF points, and PDF.js object IDs are not MuPDF extractor IDs.
4. Check the run in `savedRevision` (`runId` in a copy) against the current components. The fault may
   already be fixed in a newer revision.
5. Group corrections that share a cause. Ten moved labels may be one ownership
   failure, and one report may hold several unrelated causes.
6. Add or update a case for each cause, then follow **Before editing**.

A report never approves extraction or edits a bank. Preserve its intent. Do not
add reports, generated files or PDFs to Git. Interaction smoke data is not a
reported error.

### Column sum did not own or draw its rule

- **Status:** fixed, awaiting review
- **Category and first failing stage:** column arithmetic; written notation, with
  a separate presentation fault
- **Source:** Cambridge 0478_m25_qp_12 Q1(b), PDF page 2, SHA-256
  `6ea658aca60951f42dc9d14d49424664a6da9fb69c1ef57b4af1a22f2311a36e`;
  debugger report of 2026-12-17
- **Symptom:** the debugger showed the printed rule outside the equation, and the
  HTML sum had no rule although its LaTeX contained `\hline`.
- **Expected:** one LaTeX construct owns the digits, operator and rule, and its
  native HTML form replaces all of them.
- **Cause:** (1) the region stopped at the rule's centreline, which rounding then
  left just outside. (2) The rule was only added to a page-wide artwork exclusion
  list, so no record linked it to the formula. (3) KaTeX writes outer `\hline`s as
  `menclose` with the wrong edge names, and Chromium ignores `menclose`,
  `rowlines` and `columnlines`.
- **General rule:** a formula that replaces painted marks records them as its own
  and covers their ink; every line in a LaTeX array is drawn as a native border.
- **Must not change:** which rules are recognised, and unruled matrices. Formula
  text and LaTeX were unchanged in all eight papers.
- **Variants found:** a text search of 147 local 0478 question papers for binary
  addition wording gave 11 papers, six with a printed sum. The first rule caught
  two. It missed a sign printed as separate, smaller text (s23_qp_11 Q1(d),
  s25_qp_12 Q1(e), w25_qp_11 Q1(e)), a text box overhanging the rule (s23_qp_11),
  and a rule under the digits but not the sign (w24_qp_13 Q1(d)). The matcher now
  pairs a lone sign by baseline, measures the rule from the digit baseline, and
  accepts either rule width.
- **Scope checked:** `one syllabus`. All six printed sums (also m25_qp_12 Q1(b)
  and w25_qp_12 Q2(a)) keep every digit. Nothing else changed in 17 papers,
  including five 0478 papers that describe the sum only in prose and one paper
  each from 0580, 0607, 0625 and 0654.
- **Change:** `written-math.js` and `records.js` (`math_sources` in the block
  payload), written_notation revision 1 to 4; `math.js` and the debugger, which
  need no revision. Computed borders were checked in headless Chrome.
- **Not verified:** the re-extracted papers in the app and debugger, Firefox,
  printed subtraction, sums with carry rows, more than two operands or decimals,
  and sums whose question avoids the searched wording. MCQ notation does not
  record owned rules yet.

### Wrapped prose line taken as a figure label

- **Status:** fixed, awaiting review
- **Category and first failing stage:** figure ownership; written layout
- **Source:** Cambridge 0654_s19_qp_42 Q3(b), PDF page 6, SHA-256
  `8951bfaf43cd708b76849860f68d92e23f6a25b559775de69ced9fd4914b48b7`;
  debugger report of 2026-12-17
- **Symptom:** "spring in mm as shown in Fig. 3.1" became a label of the spring
  figure. The crop grew up into the paragraph and also showed the line above.
- **Expected:** both lines are one sentence of question text. The figure owns only
  its drawing and the labels `lo`, `le` and `extension = le – lo`.
- **Cause:** the area above a caption was bounded only by lines ending in `.` or
  `:` or longer than 75 characters. The short last line of the sentence was neither.
- **General rule:** a line at the same left edge and ordinary line spacing below an
  unfinished prose line continues that prose and cannot belong to the figure.
- **Must not change:** labels set apart from the paragraph. The three labels above
  stayed with the figure.
- **Scope checked:** `several syllabuses`, all Cambridge. No block changed in one
  paper each from 0478, 0580 and 0607 and two from 0625.
- **Change:** `written-tables.js` `figureWindows`; written_layout revision 3 to 4
- **Not verified:** the re-extracted paper in the app; a label printed directly
  under a long unfinished line at the same left edge. 0654_m22_qp_42 fails in MuPDF
  with and without this change, so it was not compared.

### Letter scripts flattened to plain text

- **Status:** fixed, awaiting review
- **Category and first failing stage:** inline variables; written notation
- **Source:** Cambridge 0654_s19_qp_42 Q3(b), PDF page 6; SHA-256 as in the case
  above. Also R_f and M_r in the same paper, V_out in 0625_m24_qp_42 Q7(b), n_R in
  0625_w19_qp_41 Q8, and 10^x in 0607_s23_qp_41 Q11(b)
- **Symptom:** variables were stored and shown as `lo`, `Rf`, `Vout` and `10x`.
- **Expected:** each variable is an inline LaTeX object within its sentence or label.
- **Cause:** `scriptFragments` handles only digits and signs, which have Unicode
  scripts. Letters need a formula.
- **General rule:** a smaller letter set directly against a single-letter base and
  off its baseline is that variable's script. A raised one must be a single italic
  letter, and its base may be a number. Source italics decide the LaTeX style.
- **Must not change:** `100°C`, whose smaller `°C` follows a number. Block text,
  boxes and ownership were unchanged; the formula only spans existing characters.
- **Scope checked:** `several syllabuses`, all Cambridge: ten written papers from
  0478, 0580, 0607, 0625 and 0654.
- **Change:** new `inline-math.js` (first named `variables.js`), called by `kernel.js` after tables and artwork;
  written_notation revision 4 to 5. `desk.css` no longer slants explicit `\mathrm`
  letters in sans-serif questions. Sample formulas were checked in headless Chrome.
- **Not verified:** the re-extracted papers in the app. Table cells and MCQ papers
  are not covered; MCQ choices are matched to table text, which inline maths would
  break. Formula bounds use logical glyph boxes.

### Negative exponents flattened by an en dash

- **Status:** fixed, awaiting review
- **Category and first failing stage:** scripts; notation
- **Source:** Cambridge 0625_m24_qp_42 Q11(b)(ii), 0625_w19_qp_41 Q3(b),
  0654_s19_qp_42 Q12(b) and 0654_s23_qp_21 Q33 choice A
- **Symptom:** `2.2 × 10–18`, which reads as a different value.
- **Expected:** `2.2 × 10⁻¹⁸`.
- **Cause:** the script rule accepted a hyphen but not a printed en dash.
- **General rule:** a hyphen, en dash or minus sign within a raised or lowered
  numeric script is a minus sign.
- **Must not change:** dashes at normal size on the baseline. No others changed.
- **Scope checked:** `several syllabuses`, all Cambridge: the ten papers above and
  three MCQ papers. Four exponents and one electron charge were corrected.
- **Change:** `scripts.js`; written_notation as above, mcq_notation revision 1 to 2
- **Not verified:** table cells, and the re-extracted papers in the app.

### Nuclides split across lines, cutting their sentence

- **Status:** fixed, awaiting review
- **Category and first failing stage:** inline notation; written notation
- **Source:** Cambridge 0625_w22_qp_41 Q9(b), PDF page 18. Also 0625_s16_qp_41
  Q11(b), 0625_s18_qp_41 Q11, 0625_s21_qp_41 Q9 and 0654_w21_qp_41 Q11(a)
- **Symptom:** `Gold-198 (¹⁹⁸` and `₇₉ Au) is an artificial isotope` were two blocks;
  elsewhere the mass, symbol and proton number were two or three.
- **Expected:** one sentence containing one nuclide, as inline LaTeX.
- **Cause:** the stacked numbers have their own baselines, so the source has separate
  lines. Only the MCQ pipeline called the nuclide recogniser.
- **General rule:** smaller numbers stacked above and below the left of an element
  symbol form one nuclide; the text pieces it joins are one line. Join only when at
  most one piece has text before it and at most one has text after it.
- **Must not change:** any other text. Only these fragments changed.
- **Scope checked:** `several syllabuses`, all Cambridge: 16 written papers from
  0478, 0580, 0607, 0625 and 0654. All six nuclides found were joined.
- **Change:** `inline-math.js` `joinNuclides`, before tables and artwork;
  written_notation revision 5 to 6. The same revision overlays inline LaTeX on
  standard form and on metre and second units with powers, leaving their text as it
  was. All 52 distinct formulas typeset; samples were checked in headless Chrome.
- **Not verified:** the re-extracted papers in the app, full decay equations and
  charged particles (none in the sample). Table cells and MCQ standard form and
  units are not covered. Units without a power stay text.

### Raised characters put a line in the wrong part or order

- **Status:** fixed, awaiting review
- **Category and first failing stage:** part ownership and reading order; written
  layout, with a separate presentation gap
- **Source:** Cambridge 0654_s24_qp_53 Q3(a), PDF page 8, SHA-256
  `281762f013983e69a0a19a15beb1dd08f2664cb37fa4ec7716692e744ed60f3a`;
  debugger report of 2026-12-17
- **Symptom:** the first line of step 4 was stored in (a)(i) while "step 4" was in
  (a)(ii). "step 2" was stored after its instruction. The wrapped end of a step was
  shown outside it.
- **Expected:** each step label leads its whole instruction, and "initial
  temperature = … °C" is one answer row.
- **Cause:** (1) a superscript makes a line's box taller, so the line sorted before
  the part marker on its own baseline. (2) Stored order rounded positions into fixed
  3-point bands, which split one printed row at a band edge. (3) The reader kept only
  the first line of a wrapped last column in its row.
- **General rule:** a part marker precedes text to its right on the same baseline;
  rows gather around their first block instead of fixed bands; a line starting at the
  last column's edge continues that column's unfinished sentence.
- **Must not change:** blocks themselves. Only their part and order changed.
- **Scope checked:** `several syllabuses`, all Cambridge: 20 written papers from
  0478, 0580, 0607, 0625 and 0654. Text moved part in four papers, each time to the
  marker on its baseline. Order changed in most papers, often an answer space stored
  before its own label. All 17 listed wrapped rows were genuine steps or bullets.
- **Change:** `written-layout.js` `markersFirst`, `geometry.js` `readingOrder` used by
  `records.js`; written_layout revision 4 to 5. `text-flow.js` needs no revision.
- **Not verified:** the re-extracted papers in the app. MCQ ordering in
  `mcq-math.js` still uses fixed bands. Grouping is shown by the reader; step and
  answer-row groups are not stored as records.

### Raised pieces and tall first rows filed under the previous part

- **Status:** fixed, awaiting review
- **Category and first failing stage:** part ownership; written layout
- **Source:** Cambridge 9709 s21 Paper 31 Q2–Q4, PDF pages 3–5; 9231 s20 Paper 13
  Q1(a)–(c), PDF page 2; 9231 w13 Paper 12 Q5, PDF page 2; 9702 s25 Paper 22 Q4(c),
  PDF page 11; 0580 s25 Paper 22 Q19, PDF page 15; night-run findings of
  2026-12-23 (Cambridge maths class 3, physics class 2)
- **Symptom:** a numerator, exponent, over-arrow, matrix top row, integral limit or
  big bracket on a question's or part's first row was stored in the previous part.
  When a tall glyph stretched the row's line boxes, the whole first row went there
  ("Find the real root of the equation (2eˣ + e⁻ˣ)/(2 + eˣ) = 3" under Q1; "It is
  given that y = (1 + x)² ln(1 + x). Find d³y/dx³. [3]" under Q4, mark included).
  Before question 1, such pieces were dropped (9231 s16 Paper 11 Q1, s24 Paper 23 Q1,
  9709 s09 Paper 1 Q1).
- **Cause:** lines are ordered by their box top, and `markersFirst` moved a marker
  only past lines on its own baseline that directly preceded it. The first raised
  piece stopped it.
- **General rule:** a line to the right of a marker that sorts before it belongs to
  the marker's row when its baseline is on or below the marker's (down to 1 em), or
  less than 0.9 em above it and nearer the marker's baseline than the nearest
  full-size row above. Prose leading is at least 1.08 em in the corpus, so the last
  line of the previous part is never within 0.9 em. A smaller piece (limits, case
  fractions, an exponent on a numerator) may stand up to 2 em above when its box
  touches a piece of the row and it passes the same test. The pieces follow the
  row's last marker ("3 (a)" set as two lines). Right-to-left pages are unchanged.
- **Must not change:** the previous part's last line, its subscripts (nearer their
  own row) and a matrix's lower rows above the next label (9231 s24 Paper 23 Q8(b)
  to (c)); stems at the part label's indent; figure labels above a row unless they
  touch it.
- **Scope checked:** `several syllabuses`, MuPDF CLI on the 77-paper night corpus
  (Cambridge 9231, 9709, 9702, 9701, 9700, 0580, 0606, 0607, 0625, 0653, 0654,
  8780, 8680, and IB Physics, Chemistry and Biology). 30 papers changed and about 285
  blocks moved. Every move was compared with the rendered page and went to the
  correct part. IB: one move (Physics May 2025 HL Paper 2 TZ1 Q2(a), a word fraction's
  numerator). Golden lines unchanged.
- **Change:** `hangingPieces` in `written-layout.js`, called from `markersFirst`;
  written_layout 40 → 41.
- **Dependent stages:** pieces that now share a part reach `written-math.js`
  `stackedNumericFractions`. Without its letters veto, fractions with letters lose
  them (0580 s25 Paper 22 Q19(a) gives \frac{5}{6}). With the veto, two cases remain
  wrong: 9709 s21 Paper 31 Q3(a), PDF page 4, where a √3 vinculum is taken as the bar
  (\frac{3}{3}), and 0606 s18 Paper 11 Q10(a), PDF page 13, where a drawn radical is
  lost (\frac{5+65}{6+5}). An unassembled fraction's bar that now shares a part with
  its row is kept as inline artwork, as elsewhere (E5 step 3).
- **Remaining:** NewMathExtn radicals and brackets whose origin is at the glyph top
  (the √ of 9709 s21 Paper 31 Q3(a) stays in Q2); full-size matrix and column-vector
  rows more than 0.9 em up (9709 s21 Paper 31 Q8, PDF page 12); and a small limit
  nearer an answer line than its row (the "1" of ½a√2 in 9231 s20 Paper 13 Q5(d)).

### Wrapped paragraphs stored one block per printed line

- **Status:** fixed, awaiting review
- **Category and first failing stage:** paragraphs; written layout
- **Source:** Cambridge 0654_s24_qp_53 Q3, PDF page 8; SHA-256 as in the case above;
  second debugger report of 2026-12-17
- **Symptom:** `When aqueous sodium hydroxide … temperature of the` and
  `mixture increases.` were two blocks. The reader hid this by joining lines.
- **Expected:** one block for the paragraph. The report also grouped the opening
  sentence with it. That is a separate printed paragraph, so it stays its own block;
  both belong to the question stem.
- **Cause:** the layout stored each source line and never joined them.
- **General rule:** a line continues the paragraph above when it has the same left
  edge, size and normal line spacing, and its first word would not have fitted on the
  line above.
- **Must not change:** list items, fixed-pitch code, figure labels, and lines that
  share a row with an answer space or other block.
- **Scope checked:** `several syllabuses`, all Cambridge: 20 written papers from 0478,
  0580, 0607, 0625 and 0654. 368 lines joined. Text, reading order, formulas and
  response kinds were identical in all 1,275 parts. The reader differed in 23 parts;
  the joins measured were at normal line spacing.
- **Change:** new `paragraphs.js`, run last by `kernel.js`; written_layout revision
  5 to 6. `source_text` keeps the printed line breaks.
- **Not verified:** the re-extracted papers in the app; paragraphs set beside a figure
  or across a page break, which stay as separate lines; MCQ papers.

### Page barcode stored as question text

- **Status:** fixed, awaiting review
- **Category and first failing stage:** page furniture; written layout
- **Source:** Cambridge 0478_m25_qp_12, PDF pages 3-12, top of page; SHA-256 as in
  the column-sum case above. Reported from the web UI on 2026-12-17.
- **Symptom:** a run of U+FFFD characters in the HTML of the question that
  continues across a page break.
- **Expected:** the barcode is not question content.
- **Cause:** the barcode font has no Unicode mapping. The body filter only dropped
  barcodes that decode to control codes.
- **General rule:** a line made only of five or more unmapped glyphs, centred in
  the top or bottom tenth of the page, is page furniture.
- **Must not change:** unmapped glyphs in the page body, which are missing evidence.
- **Scope checked:** `several syllabuses`. Removed 119 barcode lines from 11 of 17
  papers (0478, 0580, 0654) with no other change.
- **Change:** `written-layout.js`; written_layout revision 1 to 3
- **Not verified:** the re-extracted papers in the app; MCQ papers.

### Registration marks

- **Status:** fixed, awaiting review
- **Category and first failing stage:** page furniture; layout
- **Source:** the corner brackets on 0478_m25_qp_12 page 3 and most 2024-2025
  papers; user request of 2026-12-17
- **Symptom:** none stored in the 17 papers checked. They were skipped only because
  Cambridge prints them outside fixed margins.
- **General rule:** painted shapes wholly inside the outer tenth of both page
  dimensions, in at least three corners, are registration marks. They are excluded
  from figures, tables and captured artwork, and labelled boilerplate in the
  debugger.
- **Must not change:** a drawing near one or two corners.
- **Scope checked:** `several syllabuses`, all Cambridge.
- **Change:** `geometry.js`, `kernel.js` and the debugger. Stored output was
  unchanged, so no component revision.

### Unmapped dotted leader stored as text

- **Status:** fixed, awaiting review
- **Category and first failing stage:** responses; page text
- **Source:** Cambridge 0580_m25_qp_12 Q21(a) and (b), PDF page 15; found while
  checking the barcode case
- **Symptom:** `X =` followed by 55 U+FFFD characters, with no answer space.
- **Expected:** the label `X =` then one answer space.
- **Cause:** the leader dot is an unmapped glyph, so dot patterns never matched.
- **General rule:** ten or more copies of one unmapped glyph, at an even step of at
  most 0.35 of the font size, are a dotted leader. Raw text keeps U+FFFD; only the
  decoded text has dots.
- **Must not change:** barcodes, whose glyphs vary, and other unmapped text.
- **Scope checked:** `one paper`; no other change in the 17-paper comparison.
- **Change:** `mupdf-evidence.js` and `written-layout.js`; page_text revision 1 to 2,
  written_layout revision 1 to 3. This also invalidates MCQ papers.
- **Not verified:** the re-extracted paper in the app; MCQ papers.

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

All cases below are in review. The Check column names the evidence used when
the case was recorded; the Python tests it names exist only at the
`python-final` tag. The linked reports retain earlier findings.

| Category | Original and question | Failure and behaviour to preserve | Check |
| --- | --- | --- | --- |
| Unicode registry | All pipelines, synthetic font collisions | Apply confirmed font-specific mappings once. Preserve raw evidence and keep unconfirmed proposals out of builds. Check provenance after edits and removals. | test_unicode_registry.py |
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
| Inline fractions mid-sentence | Cambridge 0580_m24_qp_12 Q4(a)(b), PDF page 2 | Full-size 2 and 9 around a filled-rectangle bar merged into "Shade 9" and "2 of this shape."; the numerator line also fell into Q2. Treat thin filled rectangles as rules, accept raised/lowered full-size digits, keep prose after the numerator and join halves across parts. Written notation revision 7. | Focused MuPDF reconstruction: "Shade 2/9 of this shape.", "Write 2/9 as a percentage."; m25 Q23 1/10 unchanged. PDF.js adapter not checked. |
| Built-up decimal fractions | Cambridge 0580_m16_qp_12 Q3, PDF page 2 | (8.2² − 52.48)/(7.38 − 6.18) stayed as eleven text fragments: decimal points are separate glyphs over gaps in spaced numbers ("8 2" + "."), the power is a small raised block and the bar is a filled rectangle. Place each point in the nearest digit gap, read small raised digits as powers and accept decimal/power terms. Written notation revision 7. | Focused MuPDF reconstruction: one equation `\frac{8.2^{2}-52.48}{7.38-6.18}`; m24/m25 fractions unchanged. Sentence full stop after the fraction stays separate. PDF.js adapter not checked. |
| Quantities as inline maths | Cambridge 0580_m16_qp_12 Q5 (and Q2), PDF page 2 | Only the unit of "1331 cm³" was maths; the number stayed prose. Values a remix alters must be addressable: a number joins its following unit (with or without a power), and money and percentages are maths too. Word units ("kilograms"), bare numbers and times stay text. Written notation revision 7. | Focused MuPDF reconstruction: `1331\,\mathrm{cm}^{3}` without the full stop, `\$1.12`. PDF.js adapter not checked. |
| MCQ figure bounds from clipped paints | Cambridge 0654_s16_qp_11 Q5 diagram 1, PDF page 3 | Stipple hatches drawn over a wide area and clipped to small cells made the figure 75 pt wide instead of 40 pt. MCQ layout used unclipped path boxes and line endpoints. Use the provider's visible box, drop fully clipped paints and limit path bounds to it, as written artwork already does. The tighter box put the "1" label 36 pt above its drawing, past the 32 pt label reach: a short label centred over a figure within four line heights is now also its label. MCQ layout revision 3. | Focused MuPDF comparison with HEAD on 0654_s16_qp_11 (Q5 now 133,136,173,175; Q6 four empty figures removed; Q17/29/34/36 tightened, checked visually with no ink cut), 0654_m24_qp_12 and 0625_s23_qp_21 (≤ 34 pt bottom changes). PDF.js adapter not checked. |
| Flow diagram split by its labels | Cambridge 0654_s16_qp_11 Q7, PDF page 4 | glucose/oxygen → Y → "energy release" → three outcomes became two figures; "energy" and "release" were separate labels; the diagonal arrow to "synthesis of enzymes" did not own it. Merge side-by-side figures whose gap is spanned by labels they own; join word labels stacked within half a line and centred; arrowheads own labels at their apex in any direction (side rule kept). MCQ layout revision 3. | Focused MuPDF comparison of all blocks on 0654_s16_qp_11, 0654_m24_qp_12, 0625_s23_qp_21: two-line labels joined (soil pH, ray of light, final charge on the cloth…); stacked digits and charge signs stay separate. PDF.js adapter not checked. |
| One-value ruled boxes as tables | Cambridge 0654_s16_qp_11 page 4 (arrow lines boxing "Y") | A 14 pt grid holding one label was a table candidate. Tables need at least two non-empty cells. Also changes 0580_m24_qp_12: the Q4(a) shading grid is a figure, not an empty table, and the Q12 net becomes one figure owning its dimensions (checked visually). Shared by both layouts (MCQ 3, written 8). | Focused MuPDF comparison as above plus 0580_m16/m24_qp_12. |
| Inline symbol taken into a diagram | Cambridge 0654_s16_qp_11 Q15, PDF page 6 | The drawn ⊗ in "Which particle is represented by ⊗?" joined the atom figure, stretching it 27 pt and splitting the sentence. A small drawing between two text pieces on one baseline is its own figure; the pieces form one text block, joined with a space. MCQ layout revision 3. | Focused MuPDF comparison of all blocks on five papers: only Q15 changed. The bank has no inline-figure construct, so the symbol is a separate figure after the sentence. |
| Fraction opening a wrapped stem line | Cambridge 0654_s16_qp_11 Q28, PDF page 11 | "the remaining ½ hour of the journey.": the numerator fused into the next prose line, the denominator stood alone, and the line became a label of the diagram below. Stem-margin prose ending in a full stop is never a label, whatever its first character; MCQ inline fractions accept either half as the bare one, and a fraction opening a line joins the unfinished stem line above. MCQ layout 3, MCQ notation 3. | Focused MuPDF comparison of all blocks on five papers: only Q28 changed. The diagram's own "slow road ½ hour" label keeps 1 and 2 as separate labels (both halves bare; not handled). |
| Text shown twice: in artwork and as text | Cambridge 0654_s16_qp_11 Q26 (choice letter "D" and axis labels in graph images), Q15, MCQ answer diagrams | Capture removed only text owned by the figure, matched by label box; any other extracted text inside the crop (choice markers, unattached labels, stem lines) stayed in the image and was also rendered as text, and box mismatches left owned labels in too. Every glyph has one destination: capture now leaves out the origin of every glyph on the page that belongs to any text-bearing block, whatever its owner, and reports extracted glyphs in the crop it could not match ("may appear twice"). Figure capture revision 4. | Focused MuPDF capture of all figures on five papers: no text glyphs left in any artwork, no unmatched-glyph notes. Unowned text inside a figure now appears only in the text flow (0625_s23_qp_21 Q30: two stem lines inside an oversized figure box). SVGs not rendered visually. |
| Choice-table cells loose beside their table; keys split across choices | Cambridge 0654_s16_qp_12 Q4, PDF page 2 (also 0654_s16_qp_11 Q40, 0654_m24_qp_12 Q21) | The table held the A–D rows, but its cell blocks and choice letters had no owner, so they also appeared as loose choice text; "key", "✓ = yes", "✗ = no" were assigned to choices A–C by height. Choice tables own their row cells and the letters printed inside them; a "key" line with stacked "x = y" entries is one block owned by the adjacent table or figure. Stacked-label joining is limited to figure labels in one choice, so cells in adjacent rows stay apart. Capture keeps glyphs whose text is a control, private-use or replacement code in the artwork (stopgap until symbol fonts decode). MCQ layout 3, figure capture 4. | Focused MuPDF comparison of all blocks on five papers: only ownership and the two keys changed. Ticks/crosses still decode to U+0013/U+0017 or U+FFFD (glyph system). |
| Symbol glyphs in subset fonts (glyph identity) | Cambridge 0654_s16_qp_12 Q4, PDF page 2; 0654_s11_qp_11 Q6 (also Q24, Q34, Q37); 0654_m24_qp_12 Q21; also fixes 0654_s16_qp_11 Q40 | Name-keyed tables never matched opaque subset fonts (`TT4F1o00`, `TT4D0o00`, `MonotypeSorts`), so ticks/crosses became U+0013/U+0017 (MuPDF reads Zapf names `a19`/`a23` as numbers) or U+FFFD, and table cells and keys rendered empty. A glyph that confirmed annotations and named-font defaults leave as a control, private-use or replacement code is now identified from its embedded font program (`glyph-identity.js`): first its own glyph name (CFF charset or TrueType `post`; `uniXXXX`/`uXXXX`, and ITC Zapf Dingbats names only in fonts flagged Symbolic), then an exact TrueType outline fingerprint in the reviewed table `glyph-outlines.js`. Font dictionaries sharing a name must agree. Raw evidence stays in `source_text`; page-text glyphs record `decoded_by` (`glyph-name` or `glyph-outline`). Anything unidentified stays raw (kept in artwork by the capture filter) and is reported in `missing` with font, glyph, code, name and fingerprint. Not implemented: CFF/Type 1 outline fingerprints, composite TrueType glyphs, standard-string glyph names, and the PDF.js adapter (reports the gap). Glyphs 2, page text 3. Glyphs 3: confirmed readings from the debugger glyph assigner (`glyph_assignment`, keyed by outline or font glyph name) take precedence; runs record `glyph_inputs` so only affected papers are re-extracted; raw glyphs are a structured diagnostic instead of `missing` notes. A test assignment for MathematicalPi-One `H11021` (0580_m16_qp_12 page 3; rendered, it is a less-than sign, not yet assigned) reached the extracted parts and the run's `glyph_inputs`; an older bank gains the table with the canonical definition. Browser UI not exercised. | Focused MuPDF reconstruction before/after on the three papers: only ✓/✗ changed; keys read "key ✓= yes ✗= no", "key ✓ = reacts ✗ = does not react", "key ✓ = in field ✗ = not in field". m24 outlines rendered and confirmed (glyph 22 ✓, 26 ✗). No text changes in 0654_s16_qp_11 (apart from Q40's ✓/✗), 0654_s23_qp_41, 0580_m16_qp_12, 0607_m24_qp_12, 0625_s23_qp_21; new reports only: MathematicalPi-One `H11021` (U+E02C, 0580_m16_qp_12) and SymbolMT `g113` (U+FFFD, 0625_s23_qp_21). Artwork capture and the debugger were not checked. |
| Swatch key inside a chart; axis scales as loose numbers | Cambridge 8024_s17_qp_1 Q2, PDF page 2 (network archive) | The key's three shaded swatches joined graph B, stretching it 49 pt, so "key", "hills", "mountains" became B's labels and "Tarai (plains)" was left loose; each 100…0 scale was eleven labels. A "key" line with entries that each have a small drawing just left of them is its own figure owning its words, and its swatches are removed from the drawings charts are built from. Four or more right-aligned, evenly spaced numbers of one figure stepping by a constant value join into one scale label (columns only: a row cannot sit on ticks as one line). MCQ layout 3. | Focused MuPDF comparison of all blocks on five papers: only the 0625_s23_qp_21 Q29 y-axes joined (0654_s16_qp_11 Q8 data columns stay apart). Not handled: 8024 Q7 frames a quotation as a figure; the human's A/C/D boxes that take in the axis labels (owned labels are already composited). |
| Graph axis caption and two-line key entries loose | Cambridge 8024_s17_qp_1 Q3, PDF page 3 (network archive) | "temperature" / "°C" left of the y-scale and the second lines of "maximum / temperature", "minimum / temperature" were unattached. Any figure with a numeric scale looks for a left axis caption (not only figures already typed as graphs); the caption's unit may be bare ("°C", "(cm)") as well as "quantity / unit"; tick labels count when their centre is left of the axis. Two-line figure labels join when left-aligned as well as centred, and the second line may be unattached. Same-baseline pieces of one figure's label row ("Jan … Jun" + "Jul … Dec"), each of two or more words and under a line height apart, are one label. MCQ layout 3. | Focused MuPDF comparison of all blocks on five papers: only left-aligned two-line labels joined (measuring cylinder, electron movement ×4, p.d. between X and Y, uniform magnetic field). The "0" tick stays with the y-scale, the months form one row label. Written graphs: numeric axes (ticks, captions, grid) are read natively by `webui/whiskers/chart-axes.js`, and their plotted points, lines and curves by `webui/whiskers/chart-series.js`. `written_chart` 2 reads stacked and fraction captions, `%` and word units, runs of tick labels in one label and heavy gridlines off the ticks: 0625_s22_qp_43 Q10, 0654_s23_qp_42 Q3(b), 0654_s23_qp_43 Q4(a) and 0654_m24_qp_42 Q6(b)(ii) became complete; "speed m / s" (0654_w23_qp_42 Q9(c)) is ambiguous and stays uncaptioned. Number lines (`written_chart` 3, `chart_series` 2, `written_artwork` 7): one arrowed horizontal line with a tick at each of three or more progression labels is a one-axis chart; intervals and rays end in open or closed circles on printed ticks. Drawn: 0580_m22_qp_22 Q7 (n > −1, ray), 0580_m25_qp_12 Q19(b), 0580_m25_qp_22 Q7, 0580_s25_qp_12 Q19(b), 0580_s25_qp_41 Q7 (−1.5 on a minor tick), 0580_w25_qp_13 Q13; blank with a `number_line` response: 0580_w22_qp_43 Q6(b)(ii), 0580_w25_qp_22 Q7. Nothing for the two-tick lines 0580_s21_qp_43 Q7(a) and 0580_w22_qp_41 Q3(a), the 0–1 scale 0580_w25_qp_31 Q7, the box-plot grid 0580_s23_qp_41 Q5(a)(ii) (whose 0–80 labels are now owned) and the ruler 0625_s23_qp_32 Q1. Bar charts and histograms (`written_chart` 4, `chart_series` 3, `written_artwork` 8): category labels under the x axis or left of the y axis make a categorical axis; four-corner shapes standing on the axis are bars (stacked parts cut by rules, one series per paint), a key inside the figure names them. Read: 0580_w23_qp_31 Q3(a), 0580_w23_qp_32 Q1(a), 0580_w25_qp_11 Q10, 0580_s25_qp_33 Q12, 0580_w23_qp_33 Q4(d), 0580_m25_qp_22 Q11; histograms 0580_w24_qp_42 Q5(c), 0580_s25_qp_43 Q24, 0580_w23_qp_41 Q7(b), 0580_w25_qp_42 Q16. Nothing for 0580_s23_qp_41 Q6(b) (x axis past the 554 pt artwork margin) and 0580_m24_qp_32 Q4 (two category labels in one text block). Newly owned label rows and captions also complete the Paper composite of other graphs (0580_s23_qp_41 Q5(a), 0580_s25_qp_43 Q19(a), 0580_w24_qp_42 Q5(a), 0580_w23_qp_33 Q1(d), 0580_m24_qp_32 Q2(c)(i)), which now get partial charts. A single letter or lone symbol is never a caption: the point labels "C" (0580_m23_qp_32 Q5), "L" (0580_m24_qp_32 Q5(d)) and "A" (0580_w25_qp_42 Q8) are no longer units. Axis titles (`written_chart` 5): a quantity table (`webui/whiskers/quantity-names.js`: quantity words, usual symbols, units) splits "quantity [symbol] / unit": "speed m / s" (0654_w23_qp_42 Q9(c), under "toy boat's journey") is now \pu{m/s} and the chart complete; "time t / s" (0625_s25_qp_42 Q1) and "t / s" (0625_w19_qp_41 Q1) give symbol t instead of quantity "time t" / "t"; an undecided split keeps the printed `title`. Unitless titles centred on an axis are read on every chart ("Frequency density" and "Percentage", 0580_m24_qp_42 Q3(c); "Cumulative frequency", 0580_s23_qp_41 Q5(a), now complete, and 0580_s25_qp_43 Q19(a); "Litres"/"Gallons", 0580_m24_qp_32 Q2(c)(i)), and a letter past an axis end is its `symbol` (p, h, histogram d; x and y on 0580 coordinate grids). Unchanged: 0654_s23_qp_41 Q3(b), Q9(b)(ii), 0625_s22_qp_43 Q10, 0654_s23_qp_43 Q4(a), 0654_m24_qp_42 Q6(b)(ii), bars 0580_m25_qp_22 Q11; "C" and "L" stay labels. No local chart prints "mass m / kg"-style titles beyond "time t / s". D7 (`written_artwork` 10, `written_chart` 6, `chart_series` 4): an arrowed axis may run to 562 pt past the 554 pt artwork margin, so the histogram 0580_s23_qp_41 Q5(b) (called Q6(b) before) gets axes (symbol n; partial, its one drawn block is not a histogram); schematic number lines labelled only at the inequality's ends are read with `schematic: true` (0580_s21_qp_43 Q7(a) −2 < x ≤ 1, 0580_w22_qp_41 Q3(a) −2 < x ≤ 4, both complete) and their end values are owned in Paper; "X" on a leader is an annotation at (5.0, 12.0) (0654_m24_qp_42 Q3(a), now complete); the key printed as separate figures names 0580_s25_qp_33 Q12's series ("Week 1", "Week 2"); gridlines painted after filled bars record `layout.grid.over_bars` (0580_w23_qp_31 Q3(a), 0580_s25_qp_33 Q12, 0580_m25_qp_22 Q11). Unchanged: 0654_s23_qp_41 Q3(b), Q9(b)(ii), 0625_s22_qp_43 Q10, 0580_m25_qp_22 Q7, 0580_w25_qp_22 Q7, 0625_s25_qp_42 Q1. Chart fields (`written_chart` 8, `chart_series` 5, `mcq_chart` 3): dashed or dotted gridlines record `layout.grid.dashed` (0580_s21_qp_43 Q3(b), Q3(d); 0580_s23_qp_41 Q5, Q6(a), Q8(b); 0580_w23_qp_31 Q3(a); 0580_m25_qp_22 Q11) and printed 2D axis arrowheads `layout.axes[key].arrows` (same charts bar Q11); tick labels grouped by narrow spaces ("10 000") give charts on 0625_s24_qp_22 Q37 and 0625_m25_qp_22 Q40; dashed reading-off lines and their caps no longer block 0625_s24_qp_23 Q4 (`too_many_lines` → line read, partial); a curve drawn in pieces listed right to left is read on 0625_s22_qp_23 Q40; a dot at an axis end is no arrowhead (0625_s24_qp_22 Q37 point (0, 10 000)). All other charts in 17 papers unchanged apart from the new fields. |
| Sketch-graph choices split from their captions; working space in a choice | Cambridge 8780_w11_qp_1 Q2, PDF page 3 (network archive) | Choices A and C left "displacement" unattached beside their unscaled axes, each origin's corner-to-corner "0" / "0" were two labels, and "Space for working" below the last row was taken into choice C. A bare quantity name (one to four words) beside an unscaled axis is its caption, as a stacked or "quantity / unit" caption already was. The same number printed corner to corner on one figure is one label. Unattached text more than two line heights below everything else of its choice leaves the choice. The debugger groups a choice's marker, picture and labels together; unchosen labels take their picture's group. MCQ layout 4. | Focused MuPDF comparison of all blocks against HEAD on the five papers and 8024_s17_qp_1: no changes; 8780 changes only in Q2 and the Q24 origin label. Not handled: the A/C choices are typed graph and B/D figure (B/D's captions were already attached by overlap). |
| Sketch title lines split from their graph | Cambridge 0654_s22_qp_21 Q5 B, D; 0625_w23_qp_21 Q2 (network archive) | No sketch chart: "rate of" over B's and D's "photosynthesis" fell 2 pt left of the midway cut between option letters, so option A/C and A's/C's figure took it (their charts left it unplaced); "speed" centred over "m / s" was not one stacked caption (`unscaledAxisCaption` groups left-aligned lines only), so each line alone matched and neither was owned. The MCQ layout is unchanged; `claimSplitTitles` (`mcq-chart.js`) lets a sketch take back one-line text set line over line and aligned with a title line it owns (or, wholly loose, beside its left edge), loose in its option or unplaced by another figure's chart, only when the chart then links every taken line as an axis title; ambiguous candidates take nothing. `mcq_chart` 8 (with complete sketches and `outside_ink`). | `tools/whiskers.mjs extract` on 10 papers against the branch base: only the four new charts, A/C losing the unplaced label and fully read sketches becoming complete; guards identical apart from the version ([native formats](../schema/native-formats.md), MCQ sketch titles). Not handled: scaled charts, x titles left loose. |
| Error bars unread, filled dots read twice | IB Biology M25 Paper 1B TZ2 HL Q4, PDF page 9 (Peep Proof) | Each dot is a fill and an outline (two paths), each bar three strokes painted twice; dots became `circle` and `dot` series, bars of 10 pt or less unread and the two longer ones four `line` series. `chart_series` 6 (`mcq_chart` 9): a fill and outline of one paint over each other are one dot; a capped upright stroke through exactly one plotted marker (or a half bar from inside it) is that point's error bar, stored as `errors` `[low, high]` (§5); doubled strokes count once. | `tools/whiskers.mjs extract` on 11 papers against the branch base: Q4 (also in the SL paper) one dot series with nine bars, nothing unread (partial: x title unread); N23 P3 HL Q18 half bars; guards identical apart from versions ([native formats](../schema/native-formats.md), error bars). Not handled: bars on bar charts, horizontal bars, square markers. |
| MCQ graphs withheld for a label at the axis foot; scale partial without reason; values off a 0.4 grid | IB Biology P1 N22 HL Q6, Q8 (SL Q9, Q12, Q28); 0625_w25_qp_12 Q2, Q14 | The first x label ("4", "400") or y "0" sat 0.3–0.8 pt off the other axis with no mark, so `unsnapped` withheld the chart; the scale branch set partial with no `unrepresented`; a key's markers drawn as their own figure inside the graph were read as a point; a step of 4 snapped values to 0.4 (148 for 150). `mcq_chart` 10: the other axis confirms the label at its foot within 1 pt; scales record `unread_marks`; ink inside a nested figure is not the chart's. `chart_series` 7: resolution is a tenth of the step only when 1, 2 or 5 × 10ⁿ, else 10ⁿ. | `tools/whiskers.mjs extract` on 19 papers against the branch base: only these charts changed; page renders compared ([native formats](../schema/native-formats.md)). Not handled: error bar on a triangle marker read as a line (N22 Q6); x axis crossing mid-height (Physics P1 M22 TZ1 SL Q13). |
| Square and triangle markers and bar error bars unread | IB Biology M24 Paper 3 TZ2 SL Q15, N23 Paper 3 HL Q18, M23 Paper 3 TZ2 HL Q2, Q18 | Squares and triangles were no markers (unread marks); whiskers on bar tops unread; a key sample inside the plot read as a point. `chart_series` 7 (`mcq_chart` 10): closed square and upright triangle outlines are markers (fill and outline one, fill kept); error bars on them and centred on upright bar tops (`errors` parallel to `bars`); a marker with a word label just right of it and no marker of its kind as near is a key sample, unread. | `tools/whiskers.mjs extract` on 20 papers against main: only the IB charts listed in [native formats](../schema/native-formats.md) history changed. Not handled: horizontal and histogram bars, grey-filled circles (circle + dot series). |
| Grey-filled circles read as two series | IB Biology M24 Paper 3 TZ2 SL Q11 (both graphs), TZ2 HL Q9(b) | A grey fill under a black outline is two paths of different paints, so the same points became a `circle` and a `dot` series. `chart_series` 13 (`mcq_chart` 21): a round fill and outline of different paints with the same box (within 0.3 pt), paired one to one, are one `dot` keeping the fill (`layout.series[key].fill`); native charts draw it filled with an outline. Black dots and open circles at other points stay separate series. | `tools/whiskers.mjs extract` on 16 papers (6 IB, 10 Cambridge graph papers) against main: only M24 TZ2 SL Q11 ×2, TZ2 HL Q9(b), M23 P3 TZ2 HL Q4 and N23 P3 TZ1 HL Q23 changed (one filled dot series each); page renders compared ([native formats](../schema/native-formats.md)). |
| x axis crossing at mid-height unread | IB Physics P1 M22 TZ1 SL Q13 (HL Q13); 0625_s22_qp_11 Q20, 0625_s18_qp_23 Q12 | Every gridline had the axes' weight, so the lower-left corner rule found no axis pair and no chart was read; Cambridge wave graphs (lighter grids) were withheld because their x labels sit on gridlines with no tick mark. `written_chart` 15 (`mcq_chart` 21): with no lower-left pair, the axes are the upright line every level line starts from and the one level line through the y axis's "0", when every other candidate is a gridline of one span; the crossing axis fills the grid's missing line when reading spacing. On MCQ graphs a gridline of a full grid confirms a tick label. | `tools/whiskers.mjs extract` on 17 papers against the branch base: only M22 TZ1 SL/HL Q13 (complete) and five Cambridge wave/zigzag graphs (partial) gained charts; page and Native renders compared ([native formats](../schema/native-formats.md)). Not handled: a grid framed by a box (N22 SL Q12), "+2" labels (M18 TZ1 SL Q14). |
| Error bars on horizontal bars unread; Black-separation ink read as white | IB Biology M18 Paper 3 TZ1 SL Q5, PDF page 11 (also Q1, page 2) | No chart: the end tick labels "−20" and "40" centred on the axis ends 0.04 pt outside the figure, so the tick row was unowned; whiskers on horizontal bar ends were never read; caps printed as 1 pt filled rectangles in a `DeviceN` Black separation counted as white (tint 1 taken as paper) and were no strokes. `written_artwork` 14: tick-row centres may lie within 1 pt of the figure's edges. `chart_series` 13 (`mcq_chart` 21, `flow_graph` 5 for the shared `white`): a one-ink Black separation's tint is ink; a thin filled rectangle (≤ 1.5 pt thick, ≥ 3 pt long) can be a cap; a level capped stroke through the middle of a horizontal unstacked bar's end is its error bar (`errors` on x); native draws it level. Error-bar ends mark statistics, not grid values: they are read at a hundredth of the step (points and bars keep a tenth); an end that would move by over a quarter of the point resolution, or has no value, leaves its bar unread (and no line). | `tools/whiskers.mjs extract` on 19 papers (17 extracted) against the branch base: Q5 left chart IGF 24 (raw 24.03) [19, 29] (printed 18.93–29.09); Control's whisker unread; Q1 six point error bars and its line; M23 P3 TZ2 HL Q2 seven triangle bars and the "300" tick; finer error values on M24 P3 TZ2 SL Q15, N21 P2 HL p7 (846, 904, 1070, 1056; measured 845.6, 903.0, 1069.7, 1055.4), N23 P3 TZ1 HL p35, N22 P1 HL p7; four figures own their end tick labels; nothing else changed. Page and native renders compared ([native formats](../schema/native-formats.md)). Not handled: Q5 right (no category names of its own); histograms and stacked bars (no printed example in 233 IB papers' text or 2887 papers' drawings). |
| Sketch step lines and waves unread | Cambridge 0654_w18_qp_12 Q28 A, C (page 11) and Q36 (page 14) | Q28 A and C (speed–time step lines, one 1.5 pt path over the 1 pt axis, with vertical jumps) and Q36's five sine waves read their points but kept none: `sketchShape` refused an upright piece, and a wave has more than five pieces; the stem wave's zero-crossing ticks were drawn in its own path and joined it. `mcq_chart` 21: a straight upright piece is "rising/falling vertically" (a jump is two points at one x); three or more alternate one-crest humps from and back to the axis are "oscillating about zero …, N cycles" with amplitude words only when measured alike or steadily changing. `chart_series` 13: Béziers sampled at their turning points in y (crests were up to 1.2 % low); short pieces standing across an axis in a line's path are ticks. | `tools/whiskers.mjs reconstruct` on 18 papers against the branch head: Q28 A, C and Q36 (all five) read; 0654_m23_qp_12 Q35 (same figures) and 0625_w22_qp_22 Q31 A waves read; crest points moved to the true turning point on 0625_w22_qp_21 Q30, 0654_w23_qp_11 Q4, 0625_s18_qp_23 Q19, 0625_s22_qp_11 Q20, IB M22 P1 TZ1 SL Q8 (shapes unchanged); nothing else. Page overlays compared. Not handled: rectified humps touching the axis (0625_w22_qp_22 Q31 B), waves starting or ending off the axis. |
| x axis at mid-height inside a box frame unread | IB Physics P1 N22 SL Q12, PDF page 8 | The grid is framed by a closed box (rules on all four sides, at the axes' 0.5 pt weight); the frame's lower left was the one meeting pair, so its bottom (y = −3) was taken as the x axis, the x labels under the "0" line were unclaimed and no chart was read. `written_chart` 15 (`mcq_chart` 21): when the one lower-left pair is a closed frame, the mid-height rule (the level line through the y axis's "0", every other candidate a gridline of one span) chooses the x axis instead, only when numeric labels stand just under that line and none under the frame's bottom; otherwise the frame stays the axes. | `tools/whiskers.mjs extract` on 20 papers (IB N22 Physics P1 SL/HL, P2 SL, Chemistry P1 SL, P2 HL, Biology P1 HL, SEHS P1 SL; M22 TZ1 SL, N23 TZ2 SL, M18 TZ1 SL Physics P1; 0970_s23 21, 41; 0971_s23_41; 0625_m24 12, 42, 62; 0625_s22_11; 0625_w24_21; 0654_m24 22, 42) against the branch base: only Q12 changed (partial: x 0–4 mm, y −3–3 mm, one curve of 33 points, each within half a resolution of the drawn curve); 42 other figures whose candidates form a closed frame (boxed diagrams and graphs) found no inner "0" line and kept their output. Not handled: titles above the y axis and past the x axis end ("displacement / mm", "x / mm") stay unread. |
| Printed sections and EITHER/OR | Cambridge 9274_w17_qp_11 (original not on this machine) | Section headings and EITHER/OR between optional questions were dropped or added to the previous question's text. A centred "Section X" line (not "… starts on page n" or a continuation) closes the open question and starts a section; centred lines after it are its title, other lines its instruction. Stored as `paper_resource` kind `section`, linked from each question's root part. A margin EITHER, and OR once an EITHER has been seen, is dropped; lines after it go to the next question unless a part marker shows they belong to the open one. Re-extraction adds new section rows instead of holding. Written layout 10. | Not checked on the original: no 9274 PDF available. Code inspection only; no extraction, browser or regression checks. |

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

### Merged matrix weights and italic evidence (glyphs 47, page text 50)

The historical catalogue held weight only. Matched 35 additional CFF outlines
on 9231 s25 P24 p12 against named Times New Roman TrueType faces in the IB
2014 HL guide, and an italic A on 0654 s25 P42 p19 against Arial Italic
in 0654 s24 P41. Reference comparison used 1000 em, bounds and bidirectional
sampled contour distances within 2.5 units and area within 3%. Runtime uses
only exact fingerprints, not these tolerances. A verified upright reading
outranks estimated slant; weight alone never establishes slant.

In raw glyphs and projected typography A, P and D were bold upright, the A
of relative atomic mass italic regular, and the 0478 control below retained
bold variables and regular operators. Other estimated slants (including
the l in Cl), whole-paper layout, browser and export remain unverified.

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

**Whiskers (glyphs 46, page text 49).** The retired engine's catalogue was
not loaded by the JS engine. All 203 historical keys matched expanded CFF
glyphs in 0478 m25 P22; each mapped one-to-one to a current fingerprint.
[Outline weights](../webui/whiskers/outline-weights.js) reuses those verified
values with the existing fingerprint cache. Keep explicit false (regular)
distinct from unknown. Only aligned source spans get ranges. On p10 the
glyphs Z/A/B/B/C are bold and the projected operators regular, including
the other A inside NAND. No browser verification or generalisation to unseen
outlines. The following historical measurements describe the retired engine.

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

Decision continuations that are names or numbers joined by operators
("Limit?", "TRUE?", "Limit – 1?", "Numbers[Count + 1]?") and comparisons with
no lower-case word of three or more letters ("IS C = 5?") were also left as
question text (0478_s24_qp_21 Q6, 0478_s23_qp_22 Q9). Labels of at most 30
characters ending in "?" in either form are now owned; prose questions such as
"Is the value > 5?" are not. Written artwork revision 9. Paper view before and
after on 0478_s24_qp_21 Q6: the four loose labels are composited in their
diamonds. Known looseness: "Why?" or "x?" inside a figure would also be owned.
These flowcharts are now read as `flow_graph` objects (`webui/whiskers/flow-graph.js`,
`schema/native-formats.md` §5).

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

- **Status:** open at extraction (debugger report of 2026-12-18, run 950)
- **Symptom:** the saved blocks still split each wrapped option: `… in binary
  addition.` and `… binary addition.` are blocks of their own. The person combined
  each with the line above. The presentation fix only hides this.
- **Confirmed:** a current-engine extract on 2026-12-18 (working tree, which
  included uncommitted written-math changes) still stores both as separate
  blocks (Q1(c) blocks 5 and 9).
- **Likely cause:** the paragraph join in `paragraphs.js` deliberately skips
  lines that share a row with an answer space. A checkbox square centred beside
  wrapped option text shares a row with both lines.
- **Not done:** no rule change yet. A fix must still keep separate the lines
  beside dotted answer lines and table cells.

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

### Cover component not recognised

- **Status:** fixed, awaiting review (tier wording); open (covers naming no component)
- **Category and first failing stage:** identification; paper format, before layout
- **Source:** Cambridge 0654_s06_qp_2 and _3 (`Paper 2 Core`, `Paper 3 Extended`);
  0654_s05_qp_2 and _3 (`Paper 2 May/June 2005`, no component name)
- **Symptom:** import failed with "The cover must identify a supported written component."
- **Expected:** the tier is read when printed with or without brackets. A cover
  that names no component imports only with a reviewer's assignment.
- **Cause:** the format rule required a bracketed tier or a named component.
- **General rule:** a tier word directly after the paper number names the tier,
  bracketed or not; no tier is inferred when none is printed.
- **Must not change:** bracketed and named-component covers keep their stored description.
- **Scope checked:** the four 0654 covers above, plus 0654_s05_qp_1 and 0654_s06_qp_1.
- **Change:** `paperFormat` in `records.js`. No component revision: runs that
  already succeeded store the same result. Reviewer assignments are stored in the
  run configuration as `component` and copied as corrections from the import window.
- **Not verified:** other syllabuses and boards with unbracketed tiers.
- **Follow-up (9231_s25_qp_32, `Paper 3 Further Mechanics May/June 2025`):**
  the fixed list of component names rejected every syllabus that names its
  papers differently. The component is now whatever follows "Paper N" on the
  cover line, up to the session or date; the tier is read from Core/Extended
  in it, otherwise shared. Checked by inspection on the 9231, 0654 and 0478 cover
  forms; existing stored descriptions are unchanged.
- **Policy (cover labels never block):** a cover with nothing after the paper
  number imports as "Paper N" with no tier and a `review: "component"`
  diagnostic; an assignment still replaces it. A forced MCQ route no longer
  requires "Multiple Choice" on the cover. Specimens import under their first
  examination year; only a specimen with no year is refused. Safety checks
  (filename/cover disagreement, no questions, missing assets, a supplied
  edition that excludes the exam year) still block.

### Covers broken by the quick reading; reports and threshold sheets naming no publisher

- **Category and first failing stage:** identification, before routing
- **Examples:** IB Economics P1 HL TZ1 M11 ("H I g HE r l E v E l", "PAPE r 1" in PDF.js); 0653_s08_er,
  0580_s03_er (no cover); 0549_s07_gt (no publisher).
- **Change:** `inspectDocument` reads a cover that is not verified again through MuPDF, as extraction does,
  and keeps that reading only when it verifies. `coverlessReport` in `identification.js` takes the series
  from the page header, else from the filename (`series_evidence`). IB identification 20 has these checked again.
- **Checks (Dec 30):** of the files left in `import/`, 1,953 of 2,204 IB papers, 587 of 599 reports and 280 of
  285 threshold sheets verify; 55 IB papers sampled all extract. No component revision: papers already
  extracted are identified as before.
- **Same day, readings that stopped with a program error (59 files):** a scheme with two labels on one line
  takes the outline or column reading, whichever finds more answers; a margin number that repeats or jumps
  opens no question (92 multiple-choice papers compared, labels unchanged); "Fuentes:" ends a Spanish paper.
- **Left out:** picture-only files (moved to `rejected/`); reports of 2001 under 87xx codes; Punjabi and
  Modern Greek covers.

### Insert or resource booklet identified as a question paper

- **Status:** fixed, awaiting review
- **Category and first failing stage:** identification; document kind, before routing
- **Source:** Cambridge 9239 and 8987 resource booklets under non-standard names
  (`06_9239_13_INSERT_RP_AFP`, `11_9239_12_INSERT_FP_AFP`, `11_9239_13_INSERT_FP_AFP`,
  `06_8987_12_INS_4RP_AFP`), `8987_s15_qp_13` (a resource booklet named as a paper) and
  `8987_s12_qp_3`, `8987_w12_qp_3` (`INSTRUCTIONS (Pre-Release Material)`, code `8987/03/PRE`)
- **Symptom:** identified as verified question papers, routed to written extraction, failed with
  "No written questions found."
- **Cause:** "READ THESE INSTRUCTIONS FIRST" alone made a cover a question paper; inserts repeat it.
- **General rule:** a cover line that begins with the capitals `INSERT` or `RESOURCE BOOKLET`, or reads
  `INSTRUCTIONS (Resource Booklet)`, declares supporting material, so the instructions line no longer
  implies a question paper; `INSTRUCTIONS (Pre-Release Material)` is pre-release material.
- **Must not change:** question papers listing "Insert (enclosed)" among their materials (lower case).
- **Scope checked:** `inspect` on the seven files above (now unverified, no route), on
  `8680_s25_in_22` and `9239_s16_in_13` (unverified as before), and on `8680_s25_qp_22`,
  `9239_s16_qp_13`, `9239_w19_qp_12`, `8987_w14_qp_11`, `9274_w11_qp_11` (unchanged). Several syllabuses.
- **Change:** `parseFirstPage` in `identification.js`. No component revision: papers that
  already extracted are identified as before.
- **Not verified:** the browser cover reader (pdf.js) on these files; IGCSE inserts.
- **Open:** inserts have no document kind of their own (`other`, unverified) and are not linked
  to their paper as source texts.

### MCQ stems and choices split into printed lines

- **Status:** fixed, awaiting review
- **Category and first failing stage:** MCQ layout; paragraphs and rows
- **Source:** Cambridge 8780_w11_qp_1 (debugger intent, run 91) Q3, Q6, Q8, Q10, Q12
- **Symptom:** wrapped stems and choices saved one block per printed line; a row
  broken after a superscript ("3.0 × 10⁸" | "m s⁻¹ to", "7.2 × 10⁻⁸" | "C");
  "Space for working" in choice A; ion charges ("–", "+") as separate blocks;
  nuclide mass numbers above the choice row left in the stem; ¹⁶₈O cut out of
  its sentence.
- **Cause:** the MCQ route never ran `joinParagraphs`; MuPDF ends a line after a
  superscript; the margin line took the nearest choice column.
- **General rule:** a piece touching a line that ends in a superscript, on the
  same row and in the same choice (or the stem), continues it; rows with
  subscripts are left to the reaction rules. Wrapped lines join per choice
  through `joinParagraphs`. A line in the question-number margin below every
  figure and choice marker belongs to no choice. A small raised charge line
  touching the end of a formula is its superscript. A script-size line reaching
  into a choice row takes that row's choice. Stem nuclides use the written
  route's `joinNuclides`, then the pieces of their row join around them.
- **Must not change:** nuclide and reaction assemblies (Q10, Q13, Q25, Q29);
  axis labels beside choice graphs (Q2).
- **Scope checked:** whole of 8780_w11_qp_1 diffed against the previous run:
  only Q1, Q3, Q5, Q6, Q8, Q9, Q15, Q16, Q21, Q24, Q26, Q28 changed, all joins;
  then Q10, Q12, Q13 and Q25 (now "⁴⁰₁₈Ar and ⁴⁰₂₀Ca") as intended, nothing else.
- **Change:** `mcq-layout.js`, `mcq-math.js` (row pieces keep scripts),
  `kernel.js`; `mcq_layout` 4 → 5, `mcq_notation` 3 → 4.
- **Not done:** Quantities: see "Quantities as \pu notation". Q8 choices: see
  "Unit after a superscript keyed to the next choice".

### Unit after a superscript keyed to the next choice

- **Status:** fixed, awaiting review
- **Category and first failing stage:** MCQ layout; choice keying
- **Source:** Cambridge 8780_w11_qp_1 Q8 (debugger intent, run 868)
- **Symptom:** "7.2 × 10⁻⁸" in choice A, its unit "C" in choice B; B's "C" in
  choice C. Neither became a quantity.
- **Cause:** MuPDF ends the line after the superscript, and `choiceFor` keys each
  line to the nearest letter centre; the trailing unit is nearer the next
  letter, so the existing superscript row join (same choice only) refused it.
- **General rule:** text on the line of a row of choice letters reads after its
  letter: a piece lying wholly between one letter and the next belongs to the
  letter on its left (`textChoiceFor`). Text off the letter line (letters
  centred over pictures, Q2) keeps the nearest letter.
- **Not taken from the intent:** combining the letter into the choice text. The
  letter stays the choice marker; the debugger groups it with its choice.
- **Scope checked:** CLI on 8780_w11_qp_1: only Q8 changed, to
  `\pu{7.2E-8 C}` and `\pu{1.4E-7 C}`; 8024_s16_qp_1 and 8024_s17_qp_1 unchanged.
  PDF.js adapter not checked.
- **Change:** `mcq-boundaries.js`, `mcq-layout.js`; `mcq_layout` 8 → 9.

### Roman numerals that open a question nested under "(i)"

- **Status:** fixed, awaiting review
- **Category and first failing stage:** hierarchy; part labels
- **Source:** Cambridge 9274_w17_qp_11 (debugger intent, run 41) and 9274_w17_qp_12:
  question 1 has parts (i)–(vii) with no (a)
- **Symptom:** (ii) and (iii) saved as `i/ii` and `i/iii`.
- **Cause:** an unindented "(i)" on its own line was read as the letter after (h),
  so the following numerals nested under it.
- **General rule:** "(i)" is the letter only when it follows "(h)" at the part
  margin. Numerals that open a question are its parts and stay siblings until a
  letter part follows.
- **Must not change:** (a)(i)/(ii) nesting; indented or same-line numerals.
- **Scope checked:** 9274_w17_qp_12 extracts question 1 as i–vii.
- **Change:** `written-layout.js`; `written_layout` 8 → 9.
- **Not verified:** a question that has letter parts (a)–(h) then a letter (i).

### Bracketed unit taken as a part label

- **Status:** fixed, awaiting review
- **Category and first failing stage:** hierarchy; part detection in layout
- **Source:** Cambridge 0654_w20_qp_31 Q4, PDF page 10, SHA-256 898faeaf…d90d8
- **Symptom:** the axis label "(bpm)" at x 94 started a part "bpm"; Fig. 4.1's
  labels and parts (i)–(iv) were stored under it instead of (a) and (b).
- **Expected:** the graph and its labels belong to (a); (i)–(iv) nest under (b).
- **Cause:** the part-marker pattern accepted any one to four bracketed letters
  in the label column.
- **General rule:** a bracketed part marker is one letter, a Roman numeral or a
  number; other bracketed words are text.
- **Must not change:** (a)–(z), (i)–(x) including (viii), and numbered sub-parts.
- **Scope checked:** this paper's page 10 text, read from the original.
- **Change:** `partPattern` in `written-layout.js`; written_layout 6 → 7.
- **Not verified:** papers printing two-letter part labels such as (aa), if any
  exist. CLI extraction of this paper shows Q4 with parts (a), (b) and (c).

### Marks after unmapped answer-line dots dropped

- **Status:** fixed, awaiting review
- **Category and first failing stage:** marks and response spaces; line filtering in layout
- **Source:** Cambridge 0654_w20_qp_31 (all questions), SHA-256 898faeaf…d90d8
- **Symptom:** part marks summed to 57 of 120; answer lines such as
  "……… [1]" and "resistance = ……… Ω [2]" were missing entirely.
- **Expected:** each answer line gives its prompt, a dotted response space, any
  unit, and the part mark.
- **Cause:** the dots use an unmapped font and arrive as control characters, so
  the garbage-line filter discarded the whole line, mark included.
- **General rule:** a run of unreadable characters followed by an optional short
  unit and a bracketed mark is an answer line, not garbage.
- **Must not change:** barcode and other control-character lines without a
  trailing mark stay excluded.
- **Scope checked:** this paper by CLI: 119 of 120 marks; every question's
  parts match its printed total.
- **Change:** `unreadableLeader` in `written-layout.js`, within written_layout 6 → 7.
- **Not verified:** other papers using the same font; the one unmatched mark.

### Inline arrow split a sentence

- **Status:** fixed, awaiting review
- **Category and first failing stage:** inline artwork; figure grouping
- **Source:** Cambridge 0654_w20_qp_33 Q12(b)(ii), PDF page 29, SHA-256 2bddba38…897609;
  the same question in 0654_w20_qp_31
- **Symptom:** "draw a double‑headed arrow ( ) to show the focal length" was stored
  as text, a tiny figure and text.
- **Expected:** one sentence reading "… arrow (↔) to show the focal length of the lens."
- **Cause:** the arrow is a vector shaft with filled heads printed inside the text line.
- **General rule:** a short horizontal shaft with one or two arrowheads, with text
  touching both sides on the same line, is the character ←, → or ↔ in that sentence.
- **Must not change:** arrows beside a single label or inside a diagram stay artwork.
- **Scope checked:** both papers by CLI; only this sentence changed on each.
- **Change:** `inlineArrows` in `written-artwork.js`; written_artwork 2 → 3.
- **Not verified:** vertical or curved inline arrows; the merged block has no
  source spans, only its region.

### Word equation left as plain text

- **Status:** fixed, awaiting review
- **Category and first failing stage:** inline notation
- **Source:** Cambridge 0654_s24_qp_53 Q3(c), PDF page 9, SHA-256 281762f0…ed60f3a
- **Symptom:** "thermal energy released = 189 × ΔT" and "ΔT = temperature of
  mixture – …" were stored entirely as text.
- **Expected:** "= 189 × ΔT" and the leading "ΔT" are inline maths.
- **Cause:** inline notation recognised quantities and scripts, not the symbolic
  side of an equation written in words.
- **General rule:** numbers, operators and one-letter symbols around a line's
  final "=", or a symbol before its first "=", are maths when the rest of the
  line is words; a match starting inside a longer expression is skipped.
- **Must not change:** prose without "="; polynomial lines such as
  "x3 + 3x2 – 2 = 2" (0580_m15_qp_42) stay as they were.
- **Scope checked:** CLI on 0654_s24_qp_53, 0625_m19_qp_52 ("the equation R = V"),
  0580_m15_qp_42, 0654_w20_qp_31 and _33, and four other 0580/0654 papers.
- **Change:** `rightSide`/`leftSide` in `inline-math.js`; written_notation 7 → 8.
- **Not verified:** stacked fractions such as R = V/I keep only the top line;
  bare symbols in prose ("increase ΔT in Table 3.1") stay text.

### Stacked fraction split across parts

- **Status:** fixed, awaiting review
- **Category and first failing stage:** notation and part ownership; layout lines
- **Source:** Cambridge 0654_s24_qp_53 Q6(d)–(f), PDF page 15, SHA-256 281762f0…ed60f3a
- **Symptom:** in "(e) Calculate the ratio R₂/R₁", the numerator R₂ starts above
  the (e) line and was stored in (d); numerators, denominators and bars were
  separate text and tiny figures (also "R = V/I").
- **Expected:** one inline fraction \frac{R_2}{R_1} in the row it sits beside, in that row's part.
- **Cause:** lines are ordered and owned by their top edge; nothing joined stacked pieces.
- **General rule:** two full-size short lines centred over each other, with a drawn
  bar between them that they fill, beside a text row whose baseline runs between
  them, are one fraction on that row.
- **Must not change:** superscripts, column vectors, split denominators and
  existing maths equations (0580_m15_qp_42, 0580_s11_qp_33, 0580_s12_qp_42
  unchanged).
- **Scope checked:** CLI on those papers, 0654_s24_qp_53, 0625_m19_qp_52,
  0607_s20_qp_41 (x/4 recognised; 1/(25√5) loses its drawn root) and 0654_w20_qp_31.
- **Change:** `stackFractions` in `written-layout.js` with bars passed from
  `kernel.js`; bars excluded from artwork in `written-artwork.js`;
  written_layout 7 → 8, written_artwork 3 → 4.
- **Not verified:** fractions without a drawn bar, nested fractions, drawn roots.

### Displayed notation fragmented by line breaks

- **Status:** fixed for the examples below, awaiting review
- **Category and first failing stage:** glyph decoding, written layout and notation
- **Sources:** Cambridge 8780_w17_qp_3 Q1, Q6 and Q8 (PDF pp. 2, 7, 8, 11;
  SHA-256 d21cc165…d0f9); 9231_s18_qp_12 Q5 (p. 8; b5df7eb7…5c4f).
- **Symptom:** a numerator split across fonts and scripts left twelve text blocks
  and a figure. Reactions broke at paired harpoons or a separate stroked head.
  Unread parentheses and a sum sorted above the question number broke the next stem.
- **General rule:** assemble aligned glyphs and painted marks around an operator
  before assigning text to parts; order the resulting object by its baseline,
  not the top of its limits, and retain the source lines and owned paints.
- **Change:** MMVariableA printable slots in the font defaults, NewMath embedded
  glyph names and open arrowheads in `glyph-identity.js` (glyphs 9 → 10).
  `written-display.js` assembles ruled fractions, sums and reactions before
  line splitting (written_layout 10 → 11; written_notation 14 → 15).
- **Scope checked:** several Cambridge syllabuses, MuPDF CLI. Validated extraction
  stored one equation for each of the five 8780 displays, including the quantity
  beside the equilibrium, and both sums and the bracketed result in 9231 Q5.
  The neighbouring 8780 tables stayed tables. On 0654_s24_qp_53 p. 15, R = V/I
  joined; the inline ratios stayed in (e) and the answer-line equals stayed separate.
- **Not verified:** browser rendering, PDF.js, nested stacks or scanned notation.

### Filled-in example read as an answer space

- **Status:** fixed, awaiting review
- **Category and first failing stage:** response spaces; layout
- **Source:** Cambridge 0654_s24_qp_63 Q3(a) step 4, PDF page 8, SHA-256 6bff653e…5cc1c8
- **Symptom:** "initial temperature = ……… °C" with "21.5" printed on the line was
  stored as prompt, value, empty response space and unit.
- **Expected:** the sentence "initial temperature = 21.5 °C", with no response space.
- **Cause:** a value printed on the dotted line was treated as separate text.
- **General rule:** a short value printed as its own line on top of a dotted
  answer line makes that row a filled-in example: prompt, value and unit as one text.
- **Must not change:** prompts printed on the same line as the dots
  (0654_w20_qp_31 Q12(c) "resistance = ……… Ω").
- **Scope checked:** CLI on this paper, 0654_w20_qp_31, 0654_s24_qp_53,
  0625_m19_qp_52, 0580_s12_qp_42, 0607_s20_qp_41.
- **Change:** `filledAnswers` in `written-layout.js` (within written_layout 7 → 8).
- **Not verified:** handwritten-style fonts, values that overflow the line.

### Table reaching the footer was dropped

- **Status:** fixed, awaiting review
- **Category and first failing stage:** tables; table placement
- **Source:** Cambridge 0654_s24_qp_63 Table 3.1, PDF page 8 (bottom rule at y 792.6)
- **Symptom:** the table became a figure and its cell pairs became fake fractions.
- **Expected:** a table with three multi-line header cells and eight data rows,
  blank cells kept empty.
- **Cause:** table placement rejected tables ending below y 788.
- **General rule:** a table may run down to just above the footer (y 796).
- **Must not change:** footer text near y 797 stays excluded.
- **Scope checked:** this paper by CLI.
- **Change:** `placeTables` limit in `written-tables.js` (within written_artwork 3 → 4).
- **Not verified:** other pages with tables near the footer.

### Clipped artwork stretched figures over captions

- **Status:** fixed, awaiting review
- **Category and first failing stage:** figure grouping; artwork evidence
- **Source:** Cambridge 0654_s24_qp_63 Fig. 3.1 (page 8); 0625_m19_qp_52 Fig. 3.1 (page 8)
- **Symptom:** the figure crop reached past its caption, so "Fig. 3.1" showed
  three times; hidden hatching became extra tiny figures over the caption and the next part.
- **Expected:** one figure ending at its visible drawing, caption separate.
- **Cause:** liquid and hatch patterns are clipped to a container shape, but
  figure grouping used their unclipped path bounds.
- **General rule:** artwork is sized by the part its clips leave visible; fully
  hidden paint is ignored.
- **Must not change:** multiple-choice tables, which still use unclipped bounds.
  Multiple-choice graphics follow since "Hidden hatching widened choice figures".
- **Scope checked:** CLI on both papers, 0654_s24_qp_53, 0654_w20_qp_31,
  0580_s12_qp_42 and 0607_s20_qp_41 (only these figures changed; one 1 pt).
- **Change:** `visibleBox` in `mupdf-evidence.js`, used by `written-artwork.js`
  (within written_artwork 3 → 4).
- **Not verified:** text and image-mask clips (treated as the outer clip area).

### Dotted-particle choice figures cut, shared or dropped

- **Status:** fixed, awaiting review
- **Category and first failing stage:** MCQ layout; artwork slots
- **Source:** Cambridge 8780_w13_qp_1 Q5 (user report: "special images")
- **Symptom:** each choice is a row of tiny filled ellipses (air particles).
  Slots start 3 pt above each choice letter and artwork was clipped to its
  slot, so wave A's crests went to the stem graph and wave B's crests to A.
  Rows C and D (5 pt tall) fell under the 7 pt minimum and vanished.
- **General rule:** `graphicBlocks` (`mcq-graphics.js`) groups artwork pieces
  within 3 pt of each other. A group with at least 80% of its choice-slot
  pieces in one slot belongs whole, unclipped, to the slot holding its
  centre. A group spread over several choices (touching drawings) is still
  split at the slot edges as before. A figure under 7 pt tall is kept when it
  is three or more marks (a row of dots), not one rule.
- **Scope checked:** CLI on 8780_w11_qp_1, 8780_w12_qp_1, 8780_w13_qp_1
  against a fresh baseline: w11 and w12 unchanged; w13 Q5 graph, A–D correct;
  w13 Q20's arrows then became a figure; see the next entry. Diagnostics
  unchanged.
- **Change:** `mcq-graphics.js`; mcq_layout 12 → 13.

### Ionisation equations split into text and pieces of notation

- **Status:** fixed, awaiting review
- **Category and first failing stage:** MCQ notation; chemistry
- **Source:** Cambridge 8780_w13_qp_1 Q12 (user paste)
- **Symptom:** "Al⁺(g) → Al³⁺(g) + 2e⁻" became "Al ⁺(g) → $\ce{Al^{3+}(g)}$ +
  2e⁻". A whole choice line was notation only when it had subscripts, so these
  charge-only equations went to the piecewise matcher: electrons are not
  formulas, and the space page text puts after the italic l of Al (another
  font, 1.6 pt gap) split "Al ⁺(g)" and "Al (g)".
- **General rule:** the equation species pattern also takes electrons (2e⁻)
  and a space before a charge or state symbol. A choice line that is wholly
  such an equation goes to `reactionLatex`, like a line with subscripts.
- **Result:** `\ce{Al^{+}(g) -> Al^{3+}(g) + 2e^{-}}`, `\ce{Al(g) -> Al^{3+}(g) + 3e^{-}}`.
- **Scope checked:** CLI on 8780_w11_qp_1 and w13: only the four w13 Q12
  choices changed. Written papers not checked (written notation unchanged).
- **Change:** `mcq-math.js`; mcq_notation 19 → 20.

### Reaction with bold coefficients and a printed blank; "+" read as a charge

- **Status:** fixed, awaiting review
- **Category and first failing stage:** MCQ notation; chemistry
- **Source:** Cambridge 8780_w12_qp_1 Q17 (user paste and intent: the blank is
  a response space within the notation)
- **Symptom:** "**a**P₄O₁₀ + **b**CaO → **c**____" became
  `\ce{aP4O10+bCaO -> c____…}`: the bold unknown coefficients fused into the
  formulas, the blank's underscores went to mhchem as subscripts, and
  "P4O10+" rendered as the ion P₄O₁₀⁺. `reactionLatex` trimmed every fragment,
  so every "+" lost its spaces: "TiO2+ 2Cl2+" (w12 Q18), "N2+ O2" (w12 Q19),
  "HCl+ NH3" (w11 Q30) all rendered as ions.
- **General rule:** `reactionLatex` keeps a fragment's edge spaces where it or
  its neighbour is an operator (+ → ⇌ ⇋ ← =), and writes a bold lone letter as
  `$\mathbf{a}$`. `mhchemSource` writes a run of three or more underscores as
  a blank, `$\underline{\hspace{…em}}$` (0.3 em per underscore).
- **Result:** `\ce{$\mathbf{a}$P4O10 + $\mathbf{b}$CaO -> $\mathbf{c}$$\underline{\hspace{6em}}$}`
  (KaTeX: coefficients bold, P₄O₁₀ and CaO intact, blank underlined).
- **Scope checked:** CLI on 8780_w11_qp_1, w12, w13: only spacing at "+" in
  w11 Q30, w12 Q18, Q19, w13 Q27, and w12 Q17. Diagnostics unchanged.
- **Change:** `mcq-math.js`, `chemistry.js`; mcq_notation 17 → 18,
  written_notation 12 → 13.
- **Not done:** the prose "a, b and c" stay bold text (bold capitals such as
  "reagent **P**" are names, not variables, so bold letters are not taken as
  variables in prose); the blank is not linked as a response space.

### Script-less ΔH and signed quantities outside notation

- **Status:** fixed, awaiting review
- **Category and first failing stage:** MCQ notation; quantities
- **Source:** Cambridge 8780_w12_qp_1 Q16 (user intent: combine the reaction
  and "∆H = +96 kJ mol⁻¹")
- **Symptom:** "∆H = +96 kJ mol⁻¹" stayed text with only the quantity as `\pu`
  (whole-line notation needed scripts), so the reaction-plus-ΔH combine never
  saw it. A plus sign stayed outside `\pu` ("+$\pu{242 kJ mol-1}$",
  "= +\ \pu{2 kJ mol-1}"). In the stem, "∆$H_{\text{f}}$" left ∆ outside.
- **General rule:** `quantities.js` takes an attached + as a sign, like −.
  `mcq-math.js`: a script-less head "Δ? letter =" before a closing quantity is
  `\Delta H =`. `scripts.js` `scriptClusters`: a Δ/δ printed tight before the
  symbol, in its own span, is part of the cluster.
- **Result:** `\ce{Fe2O3(s) + 3H2(g) -> 2Fe(s) + 3H2O(g)} \qquad \Delta H =
  \pu{+96 kJ mol-1}`; "… of $\ce{Fe2O3}$, $\Delta H_{\text{f}}$, is …".
- **Scope checked:** CLI on 8780_w11_qp_1, w12, w13: w11 unchanged; w12 Q16,
  Q29; w13 Q19 (signs into `\pu`). Diagnostics unchanged. Written papers not
  rechecked (quantities are shared).
- **Change:** `quantities.js`, `scripts.js`, `mcq-math.js`; mcq_notation
  16 → 17, written_notation 11 → 12.

### Stacked fractions taken as artwork; upright coefficient letters

- **Status:** fixed, awaiting review
- **Category and first failing stage:** page text (glyph order); MCQ layout
  (fraction bars, labels); MCQ notation
- **Source:** Cambridge 8780_w12_qp_1 Q10 (user intent; "nR is upright n and
  italic R")
- **Symptom:** the circuit figure's box ran down over "Which expression gives
  the ratio of V_out/V_in ?", whose fraction bar it took as artwork, so the
  fraction's pieces and C's numerator became figure labels. C and D,
  1/(n − 1) and 1/(n + 1), were scattered pieces: the numerators sat above the
  choice row (stem), and ")" drawn before the "1" to its left read ")1".
  "nR" was plain text; only R was a variable.
- **General rule:**
  - `mupdf-evidence.js`: a span drawn out of reading order is put left to
    right (overprints, overlapping by more than half a glyph, keep theirs).
  - `mcq-layout.js`: a short rule with a text line just above and just below
    it is a fraction bar: not artwork, and neither side is a figure label. A
    line above a bar takes the choice of the line below it.
  - `mcq-math.js` `stackedFractions`: parts of several glyphs or blocks (with
    their touching scripts) over and under a bar are one `\frac`, alone in a
    choice or joined with the prose on the bar's row (never a choice letter).
    Part LaTeX comes from `scriptLineLatex` (V_{\text{out}}).
  - Variables (`variableMatches`): one upright lower-case letter printed tight
    before an italic variable is its coefficient, `\mathrm{n}R` (not before an
    italic l). Figure labels get variables too ("energy $E$", "$F$").
- **Result:** "…resistances of $\mathrm{n}R$ and $R$…", "Which expression
  gives the ratio of $\frac{V_{\text{out}}}{V_{\text{in}}}$?",
  C `\frac{1}{(n-1)}`, D `\frac{1}{(n+1)}`.
- **Scope checked:** CLI on 8780_w11_qp_1, w12, w13: w11 unchanged; w12 only
  Q10; w13 Q14 and Q23 labels become variables. Diagnostics unchanged.
- **Change:** `mupdf-evidence.js`, `mcq-layout.js`, `mcq-math.js`; page_text
  5 → 6, mcq_layout 14 → 15, mcq_notation 15 → 16.
- **Not done:** the n in the choices is printed upright in fonts with no
  italic evidence either way, so fraction letters stay plain (italic) LaTeX;
  only a letter in the body font is known to be upright.

### Drawn radical in a fraction choice; italic variables in prose

- **Status:** fixed, awaiting review
- **Category and first failing stage:** page evidence (glyphs, page text);
  MCQ notation
- **Source:** Cambridge 8780_w12_qp_1 Q4 (user export; "v and 2v and a in the
  question should be variables, at the very least italicised")
- **Symptom:** choice C, a/√2, became a figure with labels "a" and "2": the √
  is drawn as strokes, and its rising stroke and overbar share one path with
  the fraction bar. The stem's v, 2v and a, and choice D's a, were plain
  upright text: their subset font (TT2D2o00) has no italic flag, an
  ItalicAngle of 0, and Arial italic advances equal upright ones.
- **General rule:**
  - `readRadicals` (`radicals.js`): a stroked subpath rising steeply then
    running flat, with up to two hook strokes chained from its foot, over ink
    on one line, is "√" before that ink (marked `radical`). Its strokes leave
    the artwork; a path keeps strokes that were not read (the fraction bar),
    with its clip box narrowed to them. `standaloneFractions` accepts √ before
    a letter or number: `\frac{a}{\sqrt{2}}`.
  - `mathItalicFonts` (`mupdf-evidence.js`): a font, not bold, that prints only
    lone letters, at least once inside a sentence set in another font, is the
    paper's maths italic; its spans are flagged italic.
  - `mcq-math.js`: an italic, non-bold lone letter in prose, not touching
    another letter, is a variable (`$v$`), with a number printed tight before
    it as its coefficient (`$2v$`). In `reactionLatex`, an italic letter
    continuing a symbol (Cambridge's italic l in Cl, Al) is chemistry, not
    `\mathit`.
- **Scope checked:** CLI on 8780_w11_qp_1, w12, w13: w11 unchanged; w12 Q4
  fixed, Q10 R and Q21 v become variables; w13 Q23 F becomes a variable;
  diagnostics unchanged. Typography now marks italic l in Cl as italic, as
  printed. Written papers not rechecked (their variables use the same italic
  flag and will change).
- **Change:** `radicals.js` (new), `mupdf-evidence.js`, `mcq-math.js`; glyphs
  8 → 9, page_text 4 → 5, mcq_notation 14 → 15.
- **Not done:** "nR" (Q10) prints n upright in the body font, so only R is a
  variable; products of variables are not assembled. Radicands longer than
  one letter or number are not written as `\sqrt` in fractions.

### Drawn underlines read as a figure

- **Status:** fixed, awaiting review
- **Category and first failing stage:** page evidence (glyphs); MCQ notation
- **Source:** Cambridge 8780_w13_qp_1 Q27 (user report: figure EXCLUDE, rows
  combined at stacked charges)
- **Symptom:** "In which equations is the underlined substance acting as a
  Brønsted-Lowry acid?" Each equation's first species is underlined by one
  stroked path of four rules. The rules became a figure that claimed the four
  equations as labels: the numbers merged as "1 2 3 4" and rows 3 and 4 stayed
  split at their stacked charges. The underline, the question's key fact, was
  lost.
- **General rule:** `readUnderlines` (`underlines.js`, after the drawn-glyph
  reader) reads a path whose every subpath is a horizontal rule (or a thin
  filled bar) just below the baseline of a run of ink, starting and ending with
  it. Ink directly beneath the rule makes it a fraction bar instead (w12 Q4,
  Q10). Covered characters are marked `underline`; the path leaves the
  artwork. In `mcq-math.js` an underlined species of a `\ce` equation is
  written `{\underline{\ce{…}}}` (KaTeX mhchem keeps the chemistry only in
  this form; `\underline{C2H5OH}` inside `\ce` loses the subscripts).
- **Result:** `1 \ce{{\underline{\ce{C2H5OH}}} + O^{2-} -> C2H5O^{-}+ OH^{-}}`
  and likewise 2–4.
- **Scope checked:** CLI on 8780_w11_qp_1, w12, w13: only w13 Q27 changed;
  diagnostics unchanged. Written papers not rechecked.
- **Change:** `underlines.js` (new), `mupdf-evidence.js`, `mcq-math.js`;
  glyphs 7 → 8, mcq_notation 13 → 14.
- **Not done:** underlined prose (no typography flag yet; the rule is still
  removed from artwork); underlines in the written route's notation.
- **Fraction bars (D7, 2026-12-20, `page_text` 8):** a bar between stacked
  lines ("count rate" over "counts/min", 1 over 5) was read as an underline of
  the upper line: the denominator's font box stands about a third of an em
  above its capitals, so it reached above the bar and failed the 0.5 pt
  "ink beneath" test. A rule is now a fraction bar when a line under it has its
  letter bodies (baseline at least half an em) below the rule, its font box
  within an em, and nothing on its baseline running on within half an em past
  the rule's ends (the next line of prose under an underlined word does).
  Underline scan of 106 sampled 0580/0607/0625/0654 papers: 205 fraction
  numerators no longer underlined, one underline gained (the heading "Example",
  0607_s22_qp_52, lost before to the prose line beneath), and the real
  underlines kept ("Example", 0607_s24_qp_61, 0607_w24_qp_52, 0607_w24_qp_63;
  "Model 1–3", 0607_w22_qp_61). The bars now stay in the page paths: inline
  fractions read again (0580_s23_qp_41 Q1(a)(iv), Q7(d), Q8). `written_chart`
  7 leaves a caption's bar (a rule within a line of a label above and one
  below, no longer than the wider by more than a line) out of the axis search
  and no longer needs the underline mark, so 0625_s22_qp_43 Q10 (count rate /
  counts/min), 0654_s19_qp_43 Q3(b) and 0654_s23_qp_42 Q3(b) keep identical
  complete charts. 8780 MCQ papers (w12 Q4, Q10, w13 Q27) not available locally, not rechecked.


### Table border read as an underline

- **Status:** fixed, awaiting review
- **Category and first failing stage:** page evidence (underlines); tables
- **Source:** Cambridge 0654_w18_qp_13 Q34 (debugger report: combine 14
  blocks)
- **Symptom:** A ruled three-column choice table ("principal focus", "size of
  image") came out with two columns; "size of image" and its four cells stayed
  loose. The last cell's bottom border is its own thin filled bar under
  "smaller than object", which `readUnderlines` took as an underline and
  removed from the paths, so the table finder could not close the third body
  cell (`cell_boxes` row `[c0, c1, null]`) and `choiceTable` took two columns.
- **General rule:** a horizontal rule whose end meets another drawn rule (a
  cell border or a continuing rule) is ruling, not an underline: an underline
  ends in open space (`joined` in `underlines.js`).
- **Related:** narrows "Drawn underlines read as a figure" (not reversed).
- **Result:** Q34 is one 3 × 5 choice table with its header row; the false
  underline on "smaller than object" is gone.
- **Scope checked:** CLI before/after on 13 MCQ papers (0654_w18_qp_12/13,
  0654_m23_qp_22, 0625_s24_qp_22/23, 0653_m23_qp_12, 8780_w11/w12/w13_qp_1,
  0654_m25_qp_22, 0625_w18_qp_13, 0625_s19_qp_23, 0654_s19_qp_12): only
  w18_qp_13 Q34 changed. 19 written and IB papers (0580, 0625, 0654, 0478
  sets; IB BIOLO HP2 TZ3, COMSC SP2 TZ3): output identical. Logged blocks:
  only the IB cover "Candidate session number" box bottoms (BIOLO, CHEMI
  HP1B page 2), false underlines removed.
- **Not verified:** real underlines on written papers; the real-underline case
  was only exercised on 8780_w13 Q27.
- **Change:** `underlines.js`; page_text 9 → 10.

### Choice table also stored as a labelled figure

- **Status:** fixed, awaiting review (mcq_artwork 2 → 3)
- **Category and first failing stage:** native objects; `addNativeObjects` in
  `records.js`
- **Source:** Cambridge 0654_w18_qp_13 Q34, found with the entry above; every
  MCQ choice table.
- **Symptom:** a choice table carried a `labelled_figure` object beside its
  `table` object, listing the table's own cells and row letters as labels.
- **General rule:** a table's cells and row letters are read in its grid, so a
  table block makes no `labelled_figure`.
- **Scope checked:** 19 MCQ papers (0654 w18 12/13/21/22, s18 11/23, m25 12,
  s25 22; 0625 w18 11, s18 22, m23 22, s24 22, s15 11; 0970 s18 11, s24 22,
  w21 12; 0971 s19 11, s24 12; 0653 s18 11): all 151 choice tables lose the
  object; ownership (`figure_component`) and every block unchanged.
- **Not verified:** written papers (their tables own no label blocks in the
  sample); the web view; other boards.

### Reaction scheme with drawn arrows and conditions

- **Status:** fixed, awaiting review
- **Category and first failing stage:** drawn glyphs; MCQ layout and notation
- **Source:** Cambridge 8780_w13_qp_1 Q20 (user: "vectors entirely matching
  glyphs should be dropped after a glyph check")
- **Symptom:** "CH₃CHBrCH₃ —reagent P→ Q —Br₂(l)→ CH₃CHBrCH₂Br" had each arrow
  drawn as a stroked shaft plus a filled head. The arrows were dropped (or,
  after the dotted-figure change, became a figure) and the row split into five
  blocks.
- **General rule:** `filledArrows` (`glyph-identity.js`) pairs a straight
  stroked shaft with one small filled head at one end as → or ←. Such a pair
  is read only with text on both sides of it on its row, never as a figure's
  leader pointing at one label (w11 Q1 "→ D" without this). Drawn arrows and
  bonds take the line's main size, never script size, and get a space before
  them when printed apart. In `mcq-layout.js`, row pieces meeting at an arrow
  join across up to 0.8× the line height. In `mcq-math.js`, text stacked over
  a drawn arrow of a `\ce` equation, within its width, becomes the arrow's
  condition: words as one `{…}` group, formulas as chemistry.
- **Result:** `\ce{CH3CHBrCH3 ->[{reagent P}] Q ->[Br2(l)] CH3CHBrCH2Br}`.
- **Scope checked:** CLI on 8780_w11_qp_1, w12, w13: only w13 Q20 changed;
  diagnostics unchanged. Written papers (the reader runs there too) not
  rechecked.
- **Change:** `glyph-identity.js`, `mcq-layout.js`, `mcq-math.js`; glyphs 6 → 7,
  mcq_layout 13 → 14, mcq_notation 12 → 13.

### Numbered statements split from their numbers

- **Status:** fixed, awaiting review
- **Category and first failing stage:** MCQ layout; block assembly
- **Source:** Cambridge 8780_w11_qp_1 Q29 (user report)
- **Symptom:** statements 1–4 of multiple-completion questions were separate
  blocks: the number alone, then the statement (text or a `\ce` equation).
- **General rule:** `joinStatementNumbers` (`kernel.js`): a lone digit 1–9
  block, aligned in a column with another such digit, joins the free block
  that starts to its right on the same row (gap ≤ 3× its height, vertical
  overlap > half). Formulas shift with the text.
- **Scope checked:** CLI on 8780_w11_qp_1: only Q21–30 changed, each to four
  "n statement" blocks; diagnostics unchanged.
- **Change:** `kernel.js`; mcq_layout 11 → 12.

### MCQ sections and the multiple-completion response key dropped

- **Status:** fixed, awaiting review
- **Category and first failing stage:** MCQ layout; sections
- **Source:** Cambridge 8780_w11_qp_1 (user report); also checked 8780_w12_qp_1
- **Symptom:** "Section A"/"Section B" headings and instructions were dropped
  (lines above a page's first question fall outside every question box). Section
  B's response key ("A 1, 2 and 3 only are correct" … "D 4 only is correct") was
  lost, so Q21–30 had no choices ("incomplete choice markers").
- **General rule:** `sectionPreamble` (`mcq-sections.js`) reads the lines above
  a page's first question: a "Section X" heading opens a section; its
  instructions follow; a key grid (the letters A–D alone on one row, cells
  below by nearest column) is read as A–D texts. Questions belong to the latest
  section. A question with no printed choices in a keyed section takes choices
  A–D from the key. A key repeated at the top of later pages adds nothing.
  Sections are stored as for written papers: a `paper_resource` (kind section)
  linked to each question; the key sits in its text as one "A<tab>statement"
  line per response, which the viewer (`sectionInstruction` in `app.js`) draws
  as the printed table. A question whose choices are all empty and match the
  key's letters shows that table in place of the empty choice list (user
  decision for this construct, web UI only: stored choices stay empty, so an
  exam builder or export lays out the key its own way).
- **Scope checked:** CLI on 8780_w11_qp_1 and 8780_w12_qp_1 (Section A Q1–20,
  Section B Q21–30, all with four choices; question text unchanged).
- **Change:** `mcq-sections.js` (new), `kernel.js`, `records.js` (MCQ parts are
  registered for section links), `app.js`, `index.html`, `desk.css`; mcq_layout 9 → 11.
- **Not done:** the key is stored in the section's text, not as structured
  choice text on each question; viewer and native export display not checked.

### Structural formula split at drawn double bonds

- **Status:** fixed, awaiting review
- **Category and first failing stage:** glyphs (drawn bond); MCQ notation
- **Source:** Cambridge 8780_w11_qp_1 Q20 (debugger intent, run 890)
- **Symptom:** "CH₃CH" | "CHCH₂CH(CH₃)CH" | "C(CH₃)₂": the = bonds are
  stroked pairs of bars, so the formula split into three text blocks.
- **Expected:** `\ce{CH3CH=CHCH2CH(CH3)CH=C(CH3)2}`.
- **General rule:** two or three equal, aligned, stacked stroked bars in a line
  gap are a bond (= or ≡, `drawnArrow`). A row piece ending in a drawn bond joins
  the next with no space (the thin space after it is the equation object's
  padding; the same thin space before a unit is real, so width cannot decide).
  `chemicalSpans` allows bonds between formula units (≡ → mhchem #) and now
  also runs on MCQ text, so formulas in prose are `\ce` (SiO₂, NaBH₄, H₂SO₄, H⁺(aq)).
- **Scope checked:** CLI on 8780_w11_qp_1 (Q20 plus formulas in Q11, Q12, Q13,
  Q27, Q28, Q30, all correct) and 0625_s16_qp_41 (unchanged).
- **Change:** `glyph-identity.js`, `chemistry.js`, `mcq-math.js` (glyphs 5 → 6,
  mcq_notation 11 → 12, written_notation 10 → 11).
- **Not done:** HC≡CH-style formulas of one-letter elements without subscripts
  stay text (the detector favours precision); "AlCl₃" with an italic l is missed.

### Thermochemical equation: drawn arrow, raised o, split statement

- **Status:** fixed, awaiting review
- **Category and first failing stage:** glyphs (drawn arrow); MCQ layout; notation
- **Source:** Cambridge 8780_w11_qp_1 Q26 (debugger intent, run 587)
- **Symptom:** "2H₂(g) + CO(g) CH₃OH(g)" with the ⇌ saved as a figure;
  "∆H o = –92 kJ mol⁻¹" as text with a letter o; two separate blocks.
- **Expected:** one notation: `\ce{2H2(g) + CO(g) <=> CH3OH(g)} \qquad \Delta H^{\ominus} = \pu{-92 kJ mol-1}`.
- **General rule:** a stroked path whose subpaths are horizontal shafts with one
  barb back from the head is an arrow (`drawnArrow`): one shaft → or ←; two
  stacked, similar, opposite shafts ⇌ (upper right) or ⇋. It is read as text in
  a line gap (within one text size of the line; between two row pieces it goes
  to the nearer, then the left). A row piece ending in an operator (→ ⇌ + =)
  joins the touching piece after it. A raised o, ° or θ on ΔH/ΔG/ΔS is ⦵; ∆
  (U+2206) is Δ. A line with letter scripts and no words outside its quantities
  is whole-line notation (closing quantity as `\pu`). A `\ce` reaction followed
  on its row by a Δ statement is one notation (`\qquad` between).
- **Scope checked:** CLI on 8780_w11_qp_1 (only Q26 changed) and 0625_s16_qp_41 (unchanged).
- **Change:** `drawnArrow`, line fit in `readDrawnGlyphs` (`glyph-identity.js`);
  `joins` (`mcq-layout.js`); `scriptLineLatex` (`scripts.js`); `spansBefore`,
  whole-line notation and reaction combine (`mcq-math.js`). glyphs 4 → 5,
  mcq_layout 6 → 7, mcq_notation 9 → 10.
- **Follow-up:** see Displayed notation fragmented by line breaks for separate
  stroked heads and written reactions with a Δ statement.

### Quantities as \pu notation

- **Status:** fixed, awaiting review
- **Category and first failing stage:** notation; quantities (both routes)
- **Source:** Cambridge 8780_w11_qp_1 Q6, Q8, Q14 (debugger intents); user
  decision 2026-12-19: quantities are mhchem `\pu`, semantic data for AI.
- **Symptom:** MCQ quantities left as text ("30 µs", "7.2 × 10⁻⁸ C",
  "3.0 × 10⁸ m s⁻¹"); written units split (`m $\mathrm{s}^{-1}$`).
- **General rule:** `quantitySpans` in `quantities.js` reads a number (sign
  attached, digit groups joined, optional "× 10ⁿ") or a bare power of ten,
  then a unit: an SI or common unit with optional prefix (p n µ m c d k M G) and
  power; compounds by a slash (any unit) or a space (a powered unit or a word
  unit, so "3 m A" stays "3 m"). A powered unit alone ("/ m s⁻¹") counts too.
  Output `\pu{7.2E-8 C}` (capital E prints ×), `\pu{30 \mu s}`, `\pu{36000 m}`.
  Written route: `inlineQuantities` (italic glyphs stay variables). MCQ:
  single-line text, multi-line rows and labels (a closing unit of a label with
  letter scripts: `\Delta H^{\ominus}_{\text{c}}\ /\ \pu{kJ mol-1}`).
- **Known limits:** a bare integer before a capital unit ("Question 2 A") is
  read as a quantity; no italic flag in MCQ fonts, so "s²" can be a unit.
- **Scope checked:** CLI on 8780_w11_qp_1 (Q4, Q5, Q6, Q8, Q14, Q21, Q26, Q28
  quantities; nothing else) and 0625_s16_qp_41 (18 quantities, no `\mathrm` units left).
- **Change:** `quantities.js` (new); `inline-math.js`, `mcq-math.js`
  (written_notation 9 → 10, mcq_notation 8 → 9).

### Chemical equation split at stacked charges

- **Status:** fixed, awaiting review
- **Category and first failing stage:** MCQ layout; notation
- **Source:** Cambridge 8780_w11_qp_1 Q16 D, Q29, Q30 (debugger intent, run 587)
- **Symptom:** "The equation 2CrO₄" | "²⁻(aq) + 2H⁺(aq) → Cr₂O₇" | "²⁻(aq) + H₂O(l)
  represents…": three pieces; only the middle became notation, with ²⁻ left as
  characters. Q29/Q30 reactions split the same way.
- **Cause:** MuPDF ends a line where a charge stacks on a subscript (₄²⁻); the
  row join refused pieces with subscripts and only looked left, while y
  rounding put the left piece last.
- **General rule:** touching pieces of one row join in either direction when
  the left ends in a superscript (no subscripts on either side, protecting
  nuclide prescripts) or a charge opens right after the left's closing
  subscript. A piece opening with a superscript continues the symbol before it
  (no space). A chemical equation (species with optional coefficient, which can
  be followed by a hair space, subscripts, charge and state, joined by +, with an
  arrow) inside the row is inline notation; a row that is only the equation is
  notation. The LaTeX is mhchem via `chemicalLatex` (other session's chemistry.js).
- **Must not change:** Q6/Q8/Q21 spaces before units; Q10/Q25 nuclides.
- **Scope checked:** CLI on 8780_w11_qp_1 (only Q16, Q29, Q30 changed by this).
- **Change:** `joins` in `mcq-layout.js`; multi-line rows, `chemicalEquation`
  and `rowFragment` in `mcq-math.js` (mcq_layout 5 → 6, mcq_notation 7 → 8).
- **Not done:** Q30 "HCl + NH₃ → NH₄Cl." (single-line path) now gives
  `\ce{HCl+ NH3 -> NH4Cl.}`: lost space reads as HCl⁺, full stop inside.

### Text drawn as outlines left a gap

- **Status:** fixed, awaiting review
- **Category and first failing stage:** glyphs; page text
- **Source:** Cambridge 8780_w11_qp_1 Q14 (stem and table header)
- **Symptom:** "standard enthalpy change of combustion, , of the four
  compounds" and "/ kJ mol⁻¹": ΔH⦵c missing from both.
- **Expected:** "ΔH⦵c" in the sentence and the column heading, not also in the artwork.
- **Cause:** an equation object was converted to filled outlines (Δ, H, the
  plimsoll ring plus a separate bar, c); the text layer holds only padding
  spaces in a tiny font. No other PDF marker: the paths are CMYK like every
  pasted figure in the paper.
- **General rule:** a filled drawing becomes text only when its shape matches a
  reviewed `path:` entry in `glyph-outlines.js` and it sits in a line's blank
  part (or within one text size beyond its ends). Letter-height shapes take the
  line's baseline; smaller ones are scripts. Padding spaces between the drawing
  and the nearest printed text are dropped. An unread part overlapping a read
  glyph (the ⦵ bar) belongs to it. Read shapes leave the page's drawings (no
  figure, table or rule grouping uses them) and figure artwork by paint.
  Unknown shapes stay drawings. Before this, the stem's ΔH⦵c stretched the
  table figure up into the stem (196,314,431,458 instead of 196,351,401,458).
- **Must not change:** cover outlines; other questions in the paper.
- **Scope checked:** CLI on 8780_w11_qp_1 (only Q14 changed: its text, figure box
  and the stem now one paragraph; no new diagnostics).
- **Change:** `pathFingerprint` and `readDrawnGlyphs` in `glyph-identity.js`,
  called by `mupdf-evidence.js`; drawn paints excluded in `kernel.js`
  (glyphs 3 → 4).
- **Labels:** an MCQ figure or table label whose scripts are letters or symbols
  (no plain-text form) becomes notation via `scriptLineLatex` in `scripts.js`:
  `\Delta H^{\ominus}_{\text{c}}\ /\ \text{kJ mol}^{-1}`, `M_{\text{r}}`
  (mcq_notation 4 → 6). A single base letter is a quantity symbol (italic);
  words, units and script letters (descriptors: the r of Mr) are upright
  `\text{}`. The fonts carry no italic flag, so this follows the convention,
  which matches the print here.
- **Inline:** in MCQ prose a short token (with a letter) followed by letter or
  symbol scripts is inline notation (`scriptClusters` in `scripts.js`): the stem
  reads "combustion, $\Delta H^{\ominus}_{\text{c}}$, of" (mcq_notation 10 → 11).
  Ordinals ("1st") stay text.
- **Not done:** inline clusters in multi-line MCQ rows; written-route labels
  unchanged; the pdf.js provider does not read drawn glyphs; other papers not checked.

### Choice letters printed beneath what they name

- **Status:** fixed, awaiting review
- **Category and first failing stage:** MCQ layout; choice orientation and ownership
- **Source:** Cambridge 0654_y17_qp_2 Q1 (p2), Q14 (p7), Q28 (p12), SHA-256
  `5264fcf66706f656410be8ed8166a73101e528582ca81b8eaef768ef70900843`; debugger reports
- **Symptom:** Q1 (a letter row under one diagram, each letter at the end of a
  leader) and Q28 (a row under four blocks on one ground line) stored four bare
  letters with no owner. Q14 (a 2×2 grid, each letter beneath its drawing) gave
  the top drawings to the stem and the bottom ones to A and B; C and D were empty.
- **Expected:** Q1 and Q28: one whole stem figure owning the letters (Q1 with the
  leader's inner end as `leader_anchor`). Q14: each drawing in the choice beneath it.
- **Cause:** slots, text assignment and captions assume content lies beside or
  below its letter; only letters scattered round or stacked beside a drawing could
  belong to it; `leaderOwner` accepted leader ends only left or right of a label.
- **General rule:** R1: letters alone on their rows, with content between each row
  and the previous one (or the stem's last sentence) and nothing but margin lines
  below the last row, caption the content above them. R2: a single row whose
  letters all end leaders into that content, or under one connected drawing running
  over three or more of their columns, labels that drawing, kept whole. R3:
  otherwise each letter owns the content above it, read as if printed above it.
  A leader may end within half a label's height of any side of it.
- **Must not change:** letters above or beside their content (Q26, Q27; 8780_w13
  Q5 and Q20; all of 8780_w11); scattered letters owned by a figure (Q2, Q4, Q5).
  All unchanged.
- **Scope checked:** `several syllabuses`, all Cambridge: CLI on 0654_y17_qp_2,
  0654_m23_qp_22, 0654_w02_qp_1, 0625_m23_qp_22, 0653_m23_qp_12, 0970_s24_qp_11,
  0970_s24_qp_22, 8780_w11_qp_1, 8780_w13_qp_1 against a fresh baseline: only Q1,
  Q14 and Q28 changed. R1 fired nowhere else, so R3 for a single row is unexercised.
- **Change:** `lettersBeneath` in `mcq-graphics.js`; `questionLayout` and
  `detachTrailingText` in `mcq-layout.js`; `leaderOwner` in `mcq-labels.js`;
  mcq_layout 19 → 20.
- **Not verified:** other boards (the IB module shares this code); the web view.

### Dot-and-cross diagram split into pieces, marks dropped

- **Status:** fixed, awaiting review
- **Category and first failing stage:** MCQ layout; inline symbols and artwork grouping
- **Source:** Cambridge 0654_y17_qp_2 Q14 (p7), SHA-256 as above
- **Symptom:** the dots and crosses between "O", "C" and "O" became inline symbols,
  the symbols were joined into the sentence "O C O", the drawing was shattered into
  tiny figures, and lone pairs clustered apart (both sides of drawing B) were dropped
  by the minimum figure width.
- **Expected:** one figure per drawing holding every mark, with "O", "C", "O" as
  text blocks it owns (the shape of structural formulas such as Q26).
- **Cause:** `inlineSymbols` looked only at the gap between two pieces on one baseline.
- **General rule:** R4: painted marks in the gap between two text pieces are an
  inline symbol only when the drawing is confined to that gap. When small marks
  (no side over a third of the text height) also lie above, below or outside the
  pieces, within half their height, the pieces and all those marks are one figure
  that owns the pieces; no mark of it is dropped for size.
- **Must not change:** inline symbols and drawn arrows in sentences, structural
  formulas and reaction schemes (8780_w11, 8780_w13 Q20, 0654_y17 Q26): unchanged.
- **Scope checked:** the nine papers above; R4 fired only on Q14.
- **Change:** `markedDiagrams` in `mcq-layout.js`; mcq_layout 19 → 20 (same change).
- **Not verified:** ionic diagrams with drawn brackets or charges; dot-and-cross
  layouts in written papers (not routed through this code); the web view.

### Corrected span, original digit still supplied to the table detector

- **Stage:** page evidence → table inputs. Worktree glyphs 44, page text 48,
  metadata 13 and written layout 105. [Decision table](unicode-reports.md#shared-reading-decisions-glyphs-44).
- **Cause:** the drawn run still supplied its original code even where the
  span had a correction. The dominant font also bypassed outline lookup and
  lookup misses could disappear from maintenance inputs.
- **Measured:** 0654 s25 P42 p15 table detector now reads six ✓ and six ✘;
  the page still contains an ordinary 8. The 0654 s23 P41 p21 table heading
  reads ✓. Drawn readings include ✓ (0478 s24 P21 p2) and θ (0625 s17 P63
  p10). The 1,930 unresolved occurrences on 0654 s25 P42 are 167 distinct
  AllAndNone2 outlines, not 1,930 confirmed errors. [Glyphs 45](unicode-reports.md#classify-before-asking-for-readings-glyphs-45)
  separates all of them as likely barcode components by shape and placement.
  This does not remove content. [Follow-up](unicode-reports.md#multilingual-and-storage-follow-up):
  two language controls unchanged; both 0654 tables verified through
  in-memory SQLite and display-tree readback.
- **Open:** browser rendering, debugger controls and layout ownership,
  scheme publication and broader reliability.

### Zapf ticks and crosses read as digits

- **Status:** fixed in Whiskers (glyphs 43), awaiting owner review.
- **Source:** [0654 examples and fingerprints](unicode-reports.md#zapf-ticks-and-crosses-misread-as-digits-glyphs-43).
  On s23 P41 p21 “Tick (3)” and the table heading retained a digit.
  On s25 P42 p15 the reaction table printed as six 3s and six 8s.
- **Cause:** missing Zapf glyph names prevent the existing a19/a24 mapping
  from applying. A merged font can also contain real digits at other GIDs.
- **Rule:** only a single reader with an unambiguous slot, no higher-priority
  reading, and ordinary horizontal runs can use the Zapf reference. Require
  close ink and box agreement and poor overlap with ordinary digits. Never
  replace digits globally, by wording, or by font name alone.
- **Checked:** in-memory reconstruction of both tables and the reaction key
  (✓/✘); source codes retained in instruction and key text. Page evidence
  retains an ordinary 8 on s25 P42 p15. No visual, multilingual, bank or
  PDF.js verification. Other Dingbats encodings remain unverified.

### Wingdings tick and cross read as unknown glyphs

- **Status:** fixed, awaiting review
- **Category and first failing stage:** Symbol handling; glyph identity
- **Source:** Cambridge 0654_y17_qp_2 Q31 (p13), SHA-256
  `5264fcf66706f656410be8ed8166a73101e528582ca81b8eaef768ef70900843`
- **Symptom:** the ✓/✗ cells of the table were stored as U+FFFD and listed as unresolved glyphs.
- **Expected:** "✓" and "✗", matching the printed key "✓ = needed" / "✗ = not needed".
- **Cause:** Wingdings-Regular TrueType subset: Identity-H, no cmap, post or name
  table, ToUnicode maps only a space. Such anonymous subsets can only be matched
  by exact outline, one entry per font program, so the fault recurs with each new
  subset of the font.
- **General rule:** an anonymous glyph is read only from a reviewed outline entry.
- **Must not change:** the Monotype Sorts tick and cross entries; unknown outlines stay unresolved.
- **Scope checked:** this paper only.
- **Change:** two entries in `glyph-outlines.js`; no component bump (shipped
  entries are recorded in `glyph_inputs` and re-extract only the papers that looked them up).
- **Not verified:** other Wingdings subsets; the web view.

### Hidden hatching widened choice figures

- **Status:** fixed, awaiting review
- **Category and first failing stage:** MCQ layout; artwork slots
- **Source:** Cambridge 0654_w02_qp_1 Q4 (p3), debugger report: choice B's figure
  should start at x 240, not 209.
- **Symptom:** each shaded leaf is hatched with strokes clipped to its outline;
  the strokes' unclipped ends (A 135–219, B 207–291; visible 141–183, 252–285)
  overlapped, so the two drawings looked joined and were cut at x 209.
- **Cause:** `optionStrokeBoxes` (choice artwork pieces) ignored clips, unlike
  `pathBounds` (stem artwork) and the written route.
- **General rule:** a choice artwork piece is only what its clips leave visible,
  the clip widened by half the stroke width (a line centred on the clip edge
  still shows); a piece whose ink misses the clip is dropped.
- **Must not change:** lines lying on a clip edge (0653_m23_qp_12 Q37 number
  lines, 0654_m23_qp_22 Q35 axes broke when the clip was applied before the
  stroke width); swatch keys.
- **Scope checked:** nine Cambridge papers (0654 y17, w02, m23; 0625 m23; 0653
  m23; 0970 s24 ×2; 8780 w11, w13) against a fresh baseline: only w02 Q4
  changed (A 51–185, B 251–385, D tightened); its key figure unchanged.
- **Change:** `optionStrokeBoxes` in `mcq-graphics.js`; mcq_layout 21 → 22.
- **Not verified:** other boards; the web view.

### Curved strokes joined neighbouring choice figures

- **Status:** fixed, awaiting review
- **Category and first failing stage:** MCQ layout; artwork slots
- **Source:** Cambridge 0654_w18_qp_12 Q15 (p7), debugger report: choice C
  should be 231–378 and D 384–539, not cut at x 344.
- **Symptom:** one stroked path held B's stopcock legs (curves) and C's heat
  arrow; a curve made `optionStrokeBoxes` return the whole path box, which
  bridged B and C. The column clusters then failed, so C's condenser was cut
  at the letter midpoint and D took 60 pt of blank space. Separately, curve
  control points overshoot the ink (wave troughs to y 606 in 0654_m23_qp_22
  Q35), so many 2×2 choice grids fell back to whole slot cells.
- **Cause:** `optionStrokeBoxes` split only line-only paths into subpaths and
  sized curves by their control points.
- **General rule:** a stroked path's separate subpaths are separate artwork
  pieces whether drawn with lines or curves, and a curve is sized by its own
  extremes, not its control points.
- **Must not change:** the cases "Hidden hatching widened choice figures"
  (clip edges, swatch keys), "Dotted-particle choice figures cut, shared or
  dropped" (8780_w13 Q5), "Choice letters printed beneath what they name",
  "Keys beside choices taken by the choices" (owned "=" labels in 0625_m23_qp_22
  Q6), "Clipped artwork stretched figures over captions" (tables) and
  "Figures stored their whole page". All held. Owned labels stay separate
  blocks outside the figure box by convention (C's "heat" label lies 4 pt below).
- **Scope checked:** CLI against main on 0654_w18_qp_11/12/13, 0654_w02_qp_1,
  0654_m23_qp_22, 0654_y17_qp_2, 0625_s24_qp_22/23, 0625_m23_qp_22,
  0625_s19_qp_21, 0625_w21_qp_22, 0625_s22_qp_21, 0653_m23_qp_12,
  0653_s15_qp_13, 0653_s17_qp_13, 0653_s23_qp_11, 0653_w20_qp_12,
  0654_s19_qp_12, 0654_w22_qp_11, 0654_w24_qp_12, 0654_s25_qp_11,
  0970_s24_qp_11/22, 8780_w11/w12/w13_qp_1. Changed boxes moved from slot
  cells to the ink; rendered checks: w18 Q15 (C 239–376, D 403–539);
  0970_s24_qp_11 Q23 (the D drawing, previously swallowed by B, is restored);
  0654_w22_qp_11 Q40 (the key circles leave B as their own figure);
  0654_w02_qp_1 Q36 (cuts move from 193/308/423, which clipped about 2 pt off
  B–D, into the blank gaps at 182/298/413); 8780_w13 Q7 (B no longer reaches
  into D); 0625_m23_qp_22 Q6, 0625_w21_qp_22 Q30, 0654_s19_qp_12 Q32,
  0654_m23_qp_22 Q35, 0654_w18_qp_13 Q36 all fit the ink. 8780_w11 Q2 B and D
  become graphs like A and C. Unchanged: w12, y17, 0970_s24_qp_22, s22, s25.
- **Change:** `optionStrokeBoxes` and `curveExtremes` in `mcq-graphics.js`;
  mcq_layout 27 → 28.
- **Not verified:** other boards; the web view; row outer edges still clamp
  to the question bounds.

### Drawing with a labelled arrow read as a flow graph

- **Status:** fixed, awaiting review
- **Category and first failing stage:** native objects; flow-graph gate
- **Source:** Cambridge 0654_w18_qp_12 Q15 choice D (p7), SHA-256
  `19100f945f543bd75b2e0c27d3d37cf114123027d4491187795b28b40e325164`, debugger
  report; the same drawing in 0654_w18_qp_13 Q15; 0654_s18_qp_11 Q20 (p8) and
  0654_s18_qp_21 Q22 (p8), found while checking.
- **Symptom:** a fractionating column over a flask, heated from below, was a
  partial `flow_graph` of two text nodes and one edge ("heat" → "xxxxxxxxx",
  the gauze, which is printed with the letter x). A steam tube was a graph of
  "steam" → "iron filings" ← "heat".
- **Expected:** `labelled_figure`; the labels stay owned labels.
- **Cause:** the column and flask stand centred over the gauze text, and the
  tube under "iron filings", so each was taken for that name's picture, as an
  organism is drawn over its name in a food web. The arrow from "heat" then
  ran from one name to another, and both labels were linked.
- **General rule:** pictures illustrate a graph's names only where that is the
  rule: no graph when the names with a picture of their own are outnumbered by
  the names without one plus the pictures that belong to no node.
- **Must not change:** food webs and state changes whose every name has its
  drawing (0654_s23_qp_42 Q7(a) 12 edges, 0654_s19_qp_43 Q4(a), 0654_s20_qp_42
  Q2(a)(i) and Q7(a), 0654_s22_qp_42 Q4(a), 0654_s23_qp_41 Q2(a)(i)); graphs
  with no pictures (carbon cycle 0654_w18_qp_13 Q13, complete, 4 nodes and 8
  edges; 0478_m25_qp_22 Q7; 0654_s22_qp_21 Q13; food webs 0654_m24_qp_12 Q12,
  0970_s25_qp_21). All byte-identical.
- **Scope checked:** `several syllabuses`, all Cambridge: CLI against the
  branch head on 14 MCQ papers (0654 w18/12, w18/13, s18/11, s18/21, m25/22,
  m23/22, s16/11, m24/12, s23/23, s24/23, s22/21; 0625_m23_qp_22;
  0970_s25_qp_21; 0971_s25_qp_22) and 6 written (0654 s23/42, s20/42, s19/43,
  s22/42, s23/41; 0478_m25_qp_22): only the four figures above changed, each
  checked against its page.
- **Change:** the gate in `flowGraph` (`flow-graph.js`); flow_graph 5 → 6,
  mcq_chart 21 → 22.
- **Not verified:** other boards; the web view. A drawing whose arrow runs to
  a label inside a closed outline stays a one-edge graph (the fish of
  0654_m25_qp_22 Q2: "low water potential" → "high water potential"). Choice
  C of Q15 is the same drawing and is no graph only because its arrow's shaft
  is drawn in a path shared with B.

### Keys beside choices taken by the choices

- **Status:** fixed, awaiting review
- **Category and first failing stage:** MCQ layout; key recognition and ownership
- **Source:** Cambridge 0654_y17_qp_2 Q31 (p13), SHA-256 as above; 0654_w02_qp_1 Q4 (p3)
- **Symptom:** Q31: "key", "✓ = needed", "✗ = not needed" right of the choice
  table went to choices A and B (the first entry is 13.7 pt, 1.1 line heights,
  under "key", past the one-line reach). w02 Q4: the hatched and empty swatches
  and their two-line labels joined choice B's figure (209–509 instead of the leaf).
- **Expected:** one key owned by the adjacent table (Q31); a question-level
  swatch key figure owning "key" and both labels, B's figure the leaf alone (w02).
- **Cause:** both key rules started from the literal word "key" inline; the
  swatch rule took one path as one swatch, so two empty boxes drawn as one
  stroked path (52 pt tall) were too big, and labels had to be one line.
- **General rule:** a key is a column of two or more left-aligned entries, each a
  marker and a label. Heading words (`keyHeadings` in `mcq-layout.js`: key,
  legend) are an optional cue: the first entry may stand two line heights under
  one, later entries one line (swatch keys keep 2.5 under a heading, as before).
  Without a heading only lone-glyph "✓ = meaning" entries, or same-sized swatches
  at least half a line square, count; choice-marker lines never do. A compound
  stroked path is split into subpaths; paints clipped inside a swatch join it; a
  path leaves the artwork only when all its subpaths are the key's. A swatch
  label may be two stacked lines, matched on the pair's centre, unless the lower
  line has a swatch of its own; key entries are not joined as stacked labels. A
  symbol key is owned by an adjacent table or stem figure (rows overlap, within
  two line heights), never a choice's figure; a swatch key stays question-level.
- **Must not change:** choice rows and equations with "="; labels beside one
  choice's drawing. Nothing else changed in the nine papers below.
- **Scope checked:** `several syllabuses`, all Cambridge: CLI on 0654_y17_qp_2,
  0654_m23_qp_22, 0654_w02_qp_1, 0625_m23_qp_22, 0653_m23_qp_12, 0970_s24_qp_11,
  0970_s24_qp_22, 8780_w11_qp_1, 8780_w13_qp_1 against a fresh baseline: blocks
  changed only in Q31 and w02 Q4. The headless rules fired nowhere.
- **Change:** `keyLegends`, `swatchKeys`, `joinStackedLabels` in `mcq-layout.js`;
  `optionStrokeBoxes` exported from `mcq-graphics.js`; mcq_layout 20 → 21.
- **Not verified:** 0654_s16_qp_12 Q4, 0654_s16_qp_11 Q40, 0654_m24_qp_12 Q21
  and the 8024_s17_qp_1 Q2 chart key (originals not available locally); w02
  B's left edge stays at the 209 slot cut (owner: 240); the web view.

### Fraction choices left as loose letters

- **Status:** fixed, awaiting review
- **Category and first failing stage:** MCQ layout; fraction bars
- **Source:** Cambridge 0654_m25_qp_12 Q37 (p13)
- **Symptom:** in B "R = I/V" and C "R = V/I" the numerators were stem
  equations, the denominators choice equations, "R =" plain text; no \frac.
- **Expected:** B `R = \frac{I}{V}`, C `R = \frac{V}{I}`, each one equation in its choice.
- **Cause:** each numerator's line ends with a blank span on the row baseline,
  so its box reached below the bar and no bar was recognised.
- **General rule:** fraction detection and the boxes of fraction parts use a
  line's inked extent (`inked` in `mcq-layout.js`). Two lone halves are a
  stacked fraction, not an inline one; single letters, numbers and operators
  beside it ("R =") make the row one equation.
- **Must not change:** Q37 A and D; 8780_w11, 8780_w13 fractions.
- **Scope checked:** the eleven papers below: also 0654_m25_qp_22 Q40 A, C, D
  became whole equations (`v = \frac{2πT}{r}`), and 0653_m23_qp_12 Q30's "cm"
  box lost a leading blank (text unchanged).
- **Change:** `questionLayout` in `mcq-layout.js`; `inlineFractions`,
  `stackedFractions` in `mcq-math.js`; mcq_layout 22 → 23, mcq_notation 21 → 22.
- **Not verified:** the web view.

### Nuclide prescripts given to the choice above

- **Status:** fixed, awaiting review
- **Category and first failing stage:** MCQ layout; choice assignment
- **Source:** Cambridge 0654_m25_qp_22 Q15 (p6)
- **Symptom:** rows 27 pt apart: the raised mass numbers and charges of rows
  B–D went to the row above, leaving "₁Q and" pieces.
- **Expected:** each nuclide (²₁Q⁻, ³₁S⁺, ²₁R, ¹₁P) one equation in its own choice.
- **Cause:** raised parts were placed by their centre, ~3.5 pt above their row;
  the bottom-edge prescript rule ran only when no choice was found.
- **General rule:** a line whose ink is all under 0.85 of the choice-letter size,
  and not a fraction part, belongs to the row its bottom edge sits on, before the
  centre test.
- **Must not change:** the Q15 stem; dot-and-cross marks (0654_y17_qp_2 Q14);
  fraction parts with small spans.
- **Scope checked:** the eleven papers below; only Q15 changed.
- **Change:** `questionLayout` in `mcq-layout.js`; mcq_layout 22 → 23.
- **Not verified:** the web view.

### Nuclear equation with a drawn filled arrow

- **Status:** fixed, awaiting review
- **Category and first failing stage:** Symbol handling; drawn glyphs; MCQ notation
- **Source:** Cambridge 0654_m25_qp_22 Q39 (p14)
- **Symptom:** the arrow, one filled outline (shaft and curved head), was a
  figure owning "238", "₉₂U" and "x"; the rest was a jumbled text row.
- **Expected:** one stem equation
  `\ce{^{238}_{92}U -> ^{$x$}_{90}Th + ^{$y$}_{2}\alpha}` (corrected by the
  human report on revision 13024: the particle is a bare `\alpha` inside \ce,
  not `$\alpha$`; see "Greek letters in notation"). Do not revert.
- **Cause:** the shape is neither text nor a stroked arrow, so arrow rules miss it.
- **General rule:** the shape is a reviewed `path:` entry ("→"); a letter mass
  number is maths inside \ce (`nuclides.js`); a stem row of nuclides joined by
  "+" and one arrow, with no other glyph, is one \ce equation built from the
  nuclide groups in x order (`joinNuclideEquations`, MCQ stems only).
- **Must not change:** 8780_w11 nuclides and reactions (Q10, Q13, Q25, Q26);
  unknown drawn shapes stay drawings.
- **Scope checked:** the eleven papers below; only Q39 changed. Runs now record
  `path:` lookups in `glyph_inputs` (0–11 keys per paper).
- **Change:** `glyph-outlines.js` entry; `readDrawnGlyphs`, `shippedReading` in
  `glyph-identity.js`; `nuclides.js`; `joinNuclideEquations` in
  `inline-math.js`, called from `kernel.js`; mcq_notation 21 → 22,
  written_notation 15 → 16 (letter mass numbers); no glyphs bump.
- **Not verified:** written papers with letter mass numbers (0625_s16_qp_41 not
  available locally); the web view.

### Stacked fraction parts placed by the nearest letter

- **Status:** fixed, awaiting review
- **Category and first failing stage:** MCQ layout; choice assignment
- **Source:** Cambridge 0654_m25_qp_22 Q40 (p14), human report on revision
  13024 (combine "r B v = 2 π T"; one-label "r" + "π").
- **Symptom:** choice B, `v = r/(2πT)`, was "v =", "2", "π" in B, the
  numerator "r" a separate B equation and "T" a C equation; no \frac. A, C and
  D were already whole.
- **Expected:** B one equation `v = \frac{r}{2\pi T}`. (The report's hint
  read like `2πr/T`; the printed B is r over 2πT, which is C inverted.)
- **Cause:** only the numerator followed the bar ("a line above a bar takes the
  choice of the line below it"); each denominator piece took the letter nearest
  its own centre. B's denominator is wider than its letter gap allows, so "T"
  (centre 47 pt from C, 52 pt from B) went to C. A, C and D have narrow
  denominators, which is why only B failed.
- **General rule:** a stacked fraction is placed as a unit: every part over or
  under a bar takes the choice of the bar and all its parts together
  (`fractionChoice`, `textChoiceFor` on their union, so the "between this letter
  and the next" rule applies). A part never falls back to its own nearest letter;
  a stem fraction stays in the stem.
- **Must not change:** Q40 A, C, D; 0654_m25_qp_12 Q37; 8780_w11/w13 fractions;
  nuclide prescripts (0654_m25_qp_22 Q15).
- **Scope checked:** CLI before/after on 0654_m25_qp_22, 0654_m25_qp_12,
  8780_w11_qp_1, 8780_w13_qp_1, 0653_m23_qp_12, 0580_m25_qp_12, 9702_s23_qp_11,
  9702_s23_qp_12, 0580_s24_qp_41, 9702_s23_qp_21, 0625_s23_qp_41: only
  0654_m25_qp_22 Q40 changed by this rule. Several syllabuses, one board.
- **Change:** `questionLayout` in `mcq-layout.js` (replaces the numerator-only
  rule); mcq_layout 24 → 25.
- **Not verified:** IB multiple choice (letters lead their options; no IB paper
  run); the web view.

### Greek letters in notation

- **Status:** fixed, awaiting review
- **Category and first failing stage:** notation (both routes); mhchem
- **Source:** Cambridge 0654_m25_qp_22 Q39, Q40, human report on revision 13024;
  user decision 2026-12-21: "π stays as printed in prose".
- **Symptom:** maths kept raw Greek characters (`v = \frac{2πr}{T}`,
  `\frac{gxsinθ}{2}`); \ce wrapped particles in maths (`^{y}_{2}$\alpha$`).
- **Expected:** `\frac{2\pi r}{T}`, `\theta`; `\ce{… + ^{$y$}_{2}\alpha}`.
- **Cause:** Greek letters were converted piecemeal (Δ and δ in a few
  builders, charts through `symbolLatex`); every other builder copied the
  character. mhchem typesets `\alpha`, `\beta`, `\gamma` itself.
- **General rule:** `greek.js`: every formula's LaTeX passes `greekLatex` once,
  where formulas leave notation for typography (`kernel.js`): a Greek letter in
  maths is its command (a space before a following letter, `\pi r`); `\text{}`
  and `\pu{}` keep their characters (µ and Ω are upright units); inside `\ce{}`
  only `$…$` is maths, and the particles α, β, γ are bare commands
  (`ceParticles`, also used by `chemistry.js` and `nuclides.js`). Prose never
  passes through it, so π, ρ, θ, β in sentences stay as printed.
- **Must not change:** prose Greek ("emits a β-particle", "density ρ", "the
  π⁺ meson"); `\pu{20 Ω}`; "Preserve π" (0580_m25_qp_12 Q8, a value, not maths).
- **Scope checked:** the same eleven papers: 0654_m25_qp_22 Q39 and Q40,
  9702_s23_qp_12 Q17 A (`\theta`) changed; prose Greek in 8780_w11 Q10,
  9702_s23_qp_21, 0625_s23_qp_41, 9702_s23_qp_12 unchanged.
- **Change:** `greek.js` (new); `kernel.js`, `chemistry.js`, `nuclides.js`;
  mcq_notation 22 → 23, written_notation 16 → 17.
- **Not verified:** no written paper with Greek inside a formula was found, so
  the written route is checked only for unchanged prose; 0580_m25_qp_12 Q8's π
  currently decodes as "r" (font AllAndNone; pre-existing, not addressed); IB;
  the web view (KaTeX/MathJax mhchem render of bare `\alpha`).

### Figure label taken for margin text

- **Status:** fixed, awaiting review
- **Category and first failing stage:** MCQ layout; label ownership
- **Source:** Cambridge 0654_m25_qp_22 Q29 (p11)
- **Symptom:** choice C's label "6.0 N" [60,308,85,318], left of the stem and
  level with the lowest figure's bottom, was unowned.
- **Expected:** owned by C's figure, choice C.
- **Cause:** the margin rule ("Space for working") took it before label linking.
- **General rule:** a line under a figure's span (give or take a line height) and
  within two line heights of its bottom is not margin text.
- **Must not change:** "Space for working" lines (8780_w11 Q2, Q24).
- **Scope checked:** the eleven papers below; only Q29 changed. Papers: 0654
  y17, w02, m23, m25 ×2; 0625 m23; 0653 m23; 0970 s24 ×2; 8780 w11, w13.
- **Change:** `questionLayout` in `mcq-layout.js`; mcq_layout 22 → 23.
- **Not verified:** the web view.

### Choice-table cells raw, out of order and without a header

- **Status:** fixed, awaiting review
- **Category and first failing stage:** MCQ layout and notation; choice tables; reader
- **Source:** Cambridge 0654_y17_qp_2 Q15 (p8), SHA-256 as above
- **Symptom:** the table's `cells` held "H+", "H2" while its cell blocks read
  "H⁺", "H₂"; `header_rows` was null; a subscript's lower box put row B's cells
  as H, H⁺, H₂ (printed H, H₂, H⁺), and the table block sat among row B. The
  reader compared exact strings, so the rows were listed again under the table.
- **Expected:** cells as the cell blocks read, the header row recorded, cells in
  table order; the reader lists no choice whose row the table shows.
- **General rule:** a choice table's cells take the final text of the cell
  blocks it owns (raw text kept for a cell typeset with formulas); the rows above
  the choice rows are its header, even one plain row; the table and then its
  rows, each left to right, are read in order. The reader compares choice and
  cell text notation-neutrally (Unicode scripts, TeX source, whitespace).
- **Must not change:** the table group's place among other blocks; illustrated
  choice tables, stem data tables. Unchanged in the nine papers.
- **Scope checked:** the nine papers above: cell text changed only in Q15; every
  choice table (59 questions) gains `header_rows` and its cells' table order.
- **Change:** `choiceTable` in `mcq-tables.js` (transient `cellBlocks`), cell
  text in `kernel.js`, `readingPosition` in `mcq-math.js`; `choiceInTable` in
  `webui/question-layout.js`; mcq_layout 20 → 21, mcq_notation 20 → 21.
- **Not verified:** the web view (reader checked by code reading and a scratch
  call of `choiceInTable` with Q15's shapes).

### Hatching merged every table rule on the page

- **Status:** fixed, awaiting review
- **Category and first failing stage:** tables (rule merging in `tables.js`);
  fraction bars on both routes
- **Source:** IB Biology M25 Paper 1B TZ1 SL Q4 (p9, SHA-256 5d3ff858…),
  debugger report on revision 13154 (the report's nested labels are hints: it
  shows a table read as a figure, not a wish for labels in a figure)
- **Symptom:** the 6 × 4 ruled table became a figure with loose labels and four
  fake fractions (`\frac{16}{46}`, `\frac{215}{3080}`…): values of neighbouring
  rows over the row rule. "20 000" lost its narrow space in cells.
- **Expected:** one table, each multi-line header one cell, cells as printed.
- **Cause:** IB pages carry a hatched strip at the right edge (about 450 short
  horizontal strokes 1.9 pt apart, clipped to 2 pt at the page edge). The
  table finder snapped rules within 3 pt by position alone, so snapping chained
  down the strip and every horizontal rule on the page, however far away, was
  averaged to one y. The same chaining runs through any dense ticks or
  hatching: 0625_w23_qp_62 Q3(b)(ii) (thermometer ticks) lost its table and got
  three fake fractions the same way. Once rules no longer collapsed, two hidden
  inputs showed: edges used unclipped extents (clipped hatch in a chromosome
  drawing reached 25 pt past it and formed a false grid, BIOLO HP1B TZ3 p4).
- **General rule:** rules snap together only where they overlap (or nearly
  meet) along their length and the group spans at most the tolerance across;
  a rule covers only what its clips show; a horizontal rule whose ends both
  meet other rules, or that a perpendicular rule meets between its ends, is
  part of a ruled grid and never a fraction bar; a narrow space between glyphs
  stays in the cell; MCQ label lines with a drawn rule between them, longer
  than either line by more than a line height, stay apart.
- **Must not change:** genuine fractions (8780_w11_qp_1, 8780_w13_qp_1,
  0654_m25_qp_12 Q37, 0654_m25_qp_22 Q40: no change); fractions and choice
  tables; 0654_s24_qp_63 Table 3.1 (no change); stacked captions over a bar
  ("speed" / "m / s", 0625_s24_qp_23 Q4: kept).
- **Scope checked:** `several boards` (Cambridge, IB), CLI `reconstruct`
  before/after on 20 table and fraction papers, 9 IB papers, 24 chart papers
  and 7 mark schemes (structured schemes identical). Changed: IB tables now
  read in BIOLO SP1B TZ1 Q4, SP1B TZ2 Q1, HP1B TZ3 Q1 and Q4, CHEMI SP1B TZ1
  Q1(d) and Q2(b), HP2 TZ1 Q8(c)(v); IB MCQ choice tables (CHEMI HP1A TZ2 Q1,
  9, 10, 18, 23, 27, 30, 39) no longer shift every row by one choice;
  0625_w23_qp_62 Q3(b)(ii) table; cells split right where rules had been
  merged (0654_s23_qp_43 Q2(c), 0580_s23_qp_41 Q5(b)); narrow spaces kept in
  cells (0625_w23_qp_62 Q1(a)(iv)); a stem "2" no longer lost (0580_w23_qp_32
  Q4(a)); compared against main 0f90cd2;
  fake fractions on coordinate grids gone (0580 m22 22 Q8, Q16; w23 31 Q6,
  Q8, Q8(c)(ii); w23 32 Q4(b), Q9; w24 42 Q2(b); m24 42 Q10(b)), their tick
  labels now owned and five of those grids (0580 m22 22 Q8, Q16; w23 31 Q6, Q8, Q8(c)(ii)) now give partial charts; MCQ table cells
  owned consistently by their figure (0654_m23_qp_22 Q3, 0653_m23_qp_12 Q30,
  0625_s24_qp_22 Q28, 0625_s22_qp_23 Q34); "air" / "glass" either side of a
  boundary kept apart (0625_s24_qp_23 Q20); headers no longer joined across a
  table rule ("of" + "km", 0625_s24_qp_22 Q40; 0625_s24_qp_23 Q24).
- **Change:** `merge`, `textRows`, `pathEdges`, `tableInputs` (narrow spaces)
  in `tables.js` (glyphs without a box rely on written cell text from the
  decoded page lines, "Written table cells take their text…");
  `gridRuleTest` in `geometry.js`, used by `kernel.js`, `written-math.js`,
  `written-display.js`, `mcq-layout.js`, `mcq-math.js`; `joinStackedLabels`
  in `mcq-layout.js`; mcq_layout 25 → 26, written_layout 17 → 18,
  mcq_notation 23 → 24, written_notation 17 → 18, scheme_layout 2 → 3,
  ib_markscheme_layout 4 → 5.
- **Not verified:** the web view and stored rows; other boards' scheme tables.
  MCQ and scheme cells still read raw glyphs grouped by top (subscripts on
  their own row), as before.
  The SL Q4 report's own one-label groups were not checked against the debugger.

### Graph with gridlines as heavy as its axes unread

- **Status:** fixed, awaiting review
- **Category and first failing stage:** written chart axes (`chart-axes.js`)
- **Source:** IB Biology M25 Paper 1B TZ2 HL Q3 (p7, SHA-256 2e18ba03…),
  debugger report on revision 13157: figure #300077 should be `graph_full`,
  its tick values and the three-line y title each one label
- **Symptom:** no chart: the graph stayed a figure with loose tick labels and
  title lines.
- **Expected:** a chart with x 0–8 (min), y 0–100, y title "Isotope remaining
  outside of cells / % of total", both plotted series.
- **Cause:** the axes were sought as the only long strokes of the heaviest
  weight; the ten grey gridlines are drawn at the axes' 0.5 pt, so eleven
  horizontal candidates gave no axes at any weight. "% of total" was no unit.
- **General rule:** with further candidates of the axes' weight, the axes are
  the one pair meeting at the plot's lower left corner when every other
  candidate runs parallel to one of them, from the other axis across the plot,
  as long as that axis within a tenth (bars of other heights are not
  gridlines); those gridlines join the grid reading. A percentage of a named
  whole after "quantity /" is a unit, `\%\text{ of total}`.
- **Result:** HL Q3 chart (partial: the dashed curve stays unread): axes,
  ticks, both titles linked (the y title's three lines), circle and dot
  series. CHEMI M25 HP2 TZ1 Q5(a) (empty pH grid, complete) and SP1B TZ1 Q3(a)
  (partial) also gain charts.
- **Must not change:** 0580_s25_qp_33 Q12 bar chart (bars at the axes' weight:
  unchanged once gridlines must span the axis); every other chart in the 24
  chart papers below unchanged.
- **Scope checked:** `several boards`: CLI `reconstruct` before/after on the
  chart papers of earlier chart cases (0625 s22 43, s25 42, w19 41, s24 22,
  m25 22, s24 23, s22 23; 0654 s23 41/42/43, m24 42, w23 42; 0580 m22 22,
  w23 31/32, w25 11, s25 33/43, w24 42, s23 41, m24 42, s21 43; BIOLO SP1B
  TZ2) and the 9 IB papers above. The original 17-paper list of 05e821b is not
  recorded, so this set was rebuilt from the register.
- **Change:** `readChart`, `captionUnit` in `chart-axes.js`; written_chart
  8 → 9, mcq_chart 10 → 11.
- **Not verified:** the block keeps kind `figure` (the report asked for
  `graph_full`); gridlines in one direction only are not recorded as a grid;
  the web view.

### Sketch graph with letter-named axes stored as a picture

- **Status:** fixed, awaiting review
- **Category and first failing stage:** MCQ chart axes (`chart-axes.js` through
  `mcq_chart`); series (`chart-series.js`); debugger roles
- **Source:** Cambridge 0654_y17_qp_2 Q3 (p3, SHA-256 5264fcf6…), debugger
  report on revision 13698: figure #308935 should be `graph_sketch`
- **Symptom:** no chart. "Y" above the y arrow and "X" past the x arrow stayed
  plain figure labels; the debugger showed the block as a picture.
- **Expected:** a sketch: axes named by their symbols Y and X, arrowheads at
  both far ends, one curve rising from the origin and levelling off.
- **Cause:** (1) the open arrowheads are V strokes outlined as fills (12
  corners, rounded tip), but `arrowShape` took 3–5 corners and `arrowsOf`
  wanted the furthest-out point to be a sharp corner; (2) the sketch gate
  wanted a title on both axes, and a lone letter is never a title; (3) the
  curve starts 1.6 pt beyond the x axis (drawn from its outer edge), outside
  the plot's 1.5 pt margin, and read so it gave "crossing zero"; (4) the
  debugger took a saved region's role from the block kind alone.
- **General rule:** an open V outlined as a fill is an arrowhead when the V's
  inner sharp corner lies on the axis line within 2.5 pt behind the tip. A
  letter past an arrowed axis end names that axis of a sketch (its `symbol`,
  never a caption) when both axes end in heads, those are the only arrowheads
  in the figure, and a line or curve is read with a confirmed shape (two
  labelled force arrows at a corner are not a graph). A line starting or ending
  beyond an axis by more than half and at most two of its own widths is cut
  where it crosses the axis. In the debugger a figure or graph with a native
  chart shows as `graph_sketch` (kind sketch) or `graph_full` (any other chart,
  number lines included).
- **Result:** Q3 is a complete sketch (axes X, Y; curve "increasing, decreasing
  gradient, from the origin; then constant"). CHEMI M25 HP2 TZ1 Q5(a)'s empty pH
  grid now records its open arrowheads (`arrows: ["max"]` on both axes).
- **Must not change:** charts whose lines touch an axis within half their width
  (0625_s22_qp_23 Q40 kept its start value 330); histograms and bar charts
  (the letter rule applies only to unscaled sketches; BIOLO SP1B TZ1 unchanged);
  "a single letter is never a caption".
- **Scope checked:** CLI `reconstruct` against main on 50 papers: 18 MCQ
  (8780 w11 1; 0654 y17 2, s22 21, m23 22, s16 11, w02 1, s18 11/21/22, w18
  12/21/22; 0625 w23 21, s24 22/23, m25 22, s22 23, s23 21), the 24-paper chart
  set of the axis-weight case with BIOLO SP1B TZ1/TZ2, HP1B TZ2 and CHEMI HP2
  TZ1, SP1B TZ1, written 0654 s18 41, w18 42, and 0625 MCQ papers s23 22, w22 21,
  s21 21, w24 22, m23 22, s19 21, w18 22. Only y17 Q3 and the CHEMI arrows
  changed.
- **Change:** `arrowShape`, `arrowsOf` and the sketch gate in `chart-axes.js`;
  `readChart` in `mcq-chart.js`; line ends in `chartSeries`; `savedRegions` in
  `pdfjs-inspection.js`, `initial` in `debug-corrections.js`. written_chart
  9 → 10, chart_series 7 → 8, mcq_chart 11 → 12.
- **Not verified:** that the 0625 papers checked contain perpendicular
  labelled force arrows (none of their charts changed); stroked "MLL" open
  heads (not handled); the debugger in a browser; other boards' sketches.

### Answer space over its unit after unmapped leaders

- **Status:** fixed, awaiting review
- **Category and first failing stage:** written layout; line fragments
- **Source:** IB Biology P1B TZ1 SL M25 Q2(a)(i), (ii) (debugger: "µm" shown twice)
- **Symptom:** the space stored unit `\pu{µm}` and a loose "µm" text block; Native
  drew both.
- **Cause:** the leader glyphs have no Unicode mapping (the IB module rewrites
  them as dots), so `fragmentBox` could not find them and gave the space the
  whole line's box, covering the unit; `records.js` `beside` only links text
  right of the space.
- **General rule:** a line fragment whose glyphs cannot be found spans only the
  line between the fragments found beside it.
- **Must not change:** lines whose leaders are mapped (Cambridge written papers).
- **Scope checked:** CLI on 22 IB question papers and 8 Cambridge written
  papers: only boxes changed, in seven IB Biology papers (spaces stop at "µm"
  or "%"; one text fragment after a space stops covering the line); no text changed.
- **Change:** `lineBlocks` in `written-layout.js`; written_layout 18 → 19.
- **Follow-up:** a bare "%" after an answer space is its unit, stored as `\%`
  like a chart caption's (`answerUnit` in `quantities.js`, used by
  `written-layout.js` and drawn spaces in `written-artwork.js`); written_layout
  19 → 20, written_artwork 10 → 11. CLI on the same 30 papers: only units
  added, on 12 spaces (0580_s23_qp_41 Q5(a)(ii), 0625_s22_qp_43 Q2(b)(ii),
  0654_m24_qp_42 Q6(b)(iii), 0654_s18_qp_41 Q8(a)(i), 0654_w18_qp_42 Q2(a),
  seven IB Biology papers).
- **Not verified:** stored links in a library; the web view.

### Bar chart with slanted class-interval categories unread

- **Status:** fixed, awaiting review
- **Category and first failing stage:** written chart axes (`categories()` in
  `chart-axes.js`); Native chart rendering
- **Source:** IB Biology M25 Paper 1B TZ1 SL Q2 (p5, SHA-256 5d3ff858…),
  debugger report on revision 13152: figure #299856 marked `graph_sketch`
  with every axis label as part of it (a hint: it has a numeric y scale and
  readable bars, so it is `graph_full`; "Number of" / "individuals" one label)
- **Symptom:** no chart: the frequency bar chart stayed a figure with loose
  tick labels, category labels and titles.
- **Expected:** a bar chart: categories "20.0–20.9" … "26.0–26.9" (printed at
  45°), y 0–7 "Number of individuals", x title "Shell length ranges / μm",
  bars 3, 5, 6, 3, 2, 1, 1.
- **Cause:** the axes and y scale were found, but `categories()` returned null:
  it required a letter in every category label, and measured each label by
  its box, so a 45° label 45 pt tall failed the step test (steps of 40.7 pt
  must be at least a label height).
- **General rule:** a category label may be a class interval or bound
  (numbers joined by a dash, a comparison sign before a number, a plus after
  one; a single number never is); a slanted label is measured by its font
  size, not its box. Names at one slant record `label_angle` and
  `label_offset` in the axis layout, and Native draws them turned about their
  printed centres, the x title below them.
- **Result:** SL Q2 is a partial bar chart (the fitted normal curve over the
  bars stays unread, `unread_marks`): 7 categories, y 0–7 with 8 ticks, both
  titles linked (the y title's two lines), one bar series as printed.
- **Must not change:** histograms with a numeric x scale (categories are only
  sought when an axis has no numbers); runs of tick labels set as one label
  ("10 12 14", whitespace never joins an interval); MCQ charts with rotated
  labels (still refused by `mcq-chart.js`, 0654_s23_qp_11 Q13); 0580_m24_qp_32
  Q4 (two categories in one block, still unread).
- **Scope checked:** `several boards`: CLI `reconstruct` against main 2335e36
  on 54 papers: the 24-paper chart set of the axis-weight case, 0580 w23 33,
  w23 41, w25 42, m24 32, 0654 s23 11/12, and all 22 local IB question
  papers except BIOLO HP1B TZ1 (not local). Only SL TZ1 Q2 changed. No other
  paper checked prints slanted or interval categories, so the counterexamples
  are negative evidence only.
- **Change:** `INTERVAL`, `categories()`, the slanted layout fields and label
  `direction`/`size` in `chartOfBlock` (`chart-axes.js`); slanted category
  labels in `renderChart` (`webui/native/chart.js`); written_chart 10 → 11,
  mcq_chart 12 → 13.
- **Not verified:** the Native view in a browser (none available here; the SVG
  was built in Node with a stub DOM: labels at the printed centres, turned
  −45°, title below); the stored rows; the block kind shown by the debugger.

### Title over a figure left loose

- **Status:** fixed, awaiting review
- **Category and first failing stage:** written artwork; label ownership
- **Source:** IB Biology P1B TZ1 SL M25 Q2 ("P. balticus" over the micrograph,
  found with the debugger report on rev 13152)
- **Symptom:** the title, 7 pt above the micrograph and centred on it, had no owner.
- **Cause:** `storeGroup` gave a figure only labels inside it, on leaders,
  chart labels and dimensions.
- **General rule:** the only loose one-line label (not a sentence or question)
  ending within one line height above a figure, narrower than it and centred on
  it (within a tenth of its width), is the figure's label.
- **Must not change:** stems and questions above figures; labels already owned.
- **Scope checked:** CLI on 67 papers (IB, Cambridge written and MCQ, chart set):
  17 blocks gained an owner. Panel titles ("Choice"/"No choice", "Blue mussel…",
  "OUTSIDE" ×2), vertex letters ("A", "Q"), a curve label "20/x", column headers
  over boxes ("nutrient", "good source", "effect on the body") and IB Computer
  Science "Figure N: …" captions (their charts gain a `label` link). No other change.
- **Change:** `storeGroup` in `written-artwork.js`; written_artwork 11 → 12.
- **Follow-up (written_artwork 13):** a titled caption ("Figure 3: …",
  "Table 2 – …"; a colon or dash after the number, so "Table 2 shows…" stays
  prose) is no figure label, like a bare "Fig. 1.1", and `records.js` `CAPTION`
  links it as the figure's caption. CLI on the same 67 papers: only the three
  IB Computer Science SP2 TZ3 captions (Q4, Q5, Q8(a)) moved from label to
  caption of the same figures; their charts lose the `label` link.
- **Not verified:** stored rows (caption links checked by replaying
  `captionTargets` on CLI output); the web view.

### Curve over bars on a categorical axis unread

- **Status:** fixed, awaiting review
- **Category and first failing stage:** chart series (`chartSeries` in
  `chart-series.js`); Native chart rendering
- **Source:** IB Biology M25 Paper 1B TZ1 SL Q2 (p5), follow-up to "Bar chart
  with slanted class-interval categories unread"
- **Symptom:** the fitted normal curve drawn over the seven bars stayed
  `unread_marks`; the chart was partial.
- **Expected:** the curve as a series, rising to a peak near the third
  category (22.0–22.9) and falling.
- **Cause:** on a chart with a categorical axis every stroke but the bars was
  left unread: there was no coordinate for a point between categories.
- **General rule:** a line or curve over a categorical axis (an open, undashed
  stroke inside the plot that is no leader, bar outline or gridline, read by
  the ordinary line rules) is a series when it reaches across two or more
  category centres and is not level (moves more than 1 pt along the value
  axis). Its points store a category position on that axis (0 = the first
  category's printed centre, 1 the next, straight between centres and
  extrapolated by the end step) and the value on the other; the series names
  the axis in `category_axis`. Native maps positions back to the printed
  centres.
- **Result:** SL Q2 is a complete bar chart: bars 3, 5, 6, 3, 2, 1, 1 as before
  and curve `s2` from (−0.75, 0.8) up to 5.2 at 2.35 and down to (7.24, 0).
- **Must not change:** bar reading (bars are read first, as before);
  gridlines painted over bars (`layout.grid.over_bars`: 0580_w23_qp_31 Q3(a),
  0580_s25_qp_33 Q12, 0580_m25_qp_22 Q11; recorded by the axes, never line
  candidates), stacked-bar rules (0580_m25_qp_22 Q11; read with their bars,
  and one bar wide), hatched divided bars (0460_s25_qp_11
  p2: hatch strokes span no two centres, chart unchanged, still partial);
  markers on a categorical chart stay unread.
- **Scope checked:** `several boards`: CLI `reconstruct` against main 8765c90
  on 57 papers: the 25-paper chart set (0580 m22 22, m24 42, s21 43, s23 41,
  s25 33, s25 43, w23 31/32/33/41, w24 42, w25 11, w25 42, m24 32, m25 22;
  0625 s22 43, s25 42, w19 41; 0654 s23 41/42/43, m24 42, w23 42, s18 41,
  w18 42), all 25 local IB 2025 question papers, and 7 Cambridge geography
  papers with climate-graph wording (0460 m23 22, s22 13, s23 21, s25 11,
  s25 42, w22 21, w24 11; 0460_w25_qp_21 fails on main and was skipped). Only
  SL TZ1 Q2 changed. No climate graph in them gave a chart with a
  categorical axis (why was not traced), so word categories under a line are
  untested.
- **Change:** `categoryScale`, category positions in `toData`, the chain guard
  and `category_axis` in `chartSeries` (`chart-series.js`); `categoryPlacer`
  in `renderChart` (`webui/native/chart.js`); chart_series 8 → 9, mcq_chart
  13 → 14.
- **Not verified:** the Native view in a browser (the SVG was built in Node
  with a stub DOM: the polyline spans x 177.6–502.7 pt, y top 358.3 pt, against
  the printed curve's box 177.6–502.7, 359.0; peak between the third and fourth
  centres); stored rows; horizontal bar charts with a line; a second value axis.

### Sketch graph with a scale on one axis unread

- **Status:** fixed, awaiting review
- **Category and first failing stage:** MCQ chart axes (`readChart` in
  `chart-axes.js` through `mcq_chart`); Native chart rendering
- **Source:** Cambridge 0654_m25_qp_12 Q6 (p3), reported with no description
- **Symptom:** the four option graphs (x "temperature / °C" with 0, 30, 60
  over seven tick marks; y "enzyme activity" with an arrowhead and no numbers)
  stayed pictures (`labelled_figure`), their tick labels and titles loose labels.
- **Expected:** a sketch per option: x scaled 0–60 in \pu{°C}, y titled only.
- **Cause:** neither path took one scaled and one unscaled axis. The scaled
  path read the number-free y as categories and `categories()` found none; the
  sketch path allows at most an origin "0" on each axis.
- **General rule:** on a sketch, one axis may print a scale (three or more
  numbers beside it, fitted and confirmed by tick marks as on any chart) when
  the other prints at most its origin "0" and no run of numbers set as one
  label; that axis keeps scale, min, max, major and ticks, and the series stay
  axis fractions. Native draws that axis's tick marks and puts the x title
  below its tick labels (other sketches and charts unchanged).
- **Result:** Q6 A–D are sketches, `partial`: the skewed humps are inflected,
  so `sketchShape` gives no shape and they stay `unread_marks` (unchanged
  policy). Also 0654_m23_qp_12 and 0654_m23_qp_22 Q4 (y mass of starch 0–10 g,
  x "time") and 0654_m24_qp_12 Q4 (x pH 0–12, y "enzyme activity"), all
  `partial`; axes checked against page renders.
- **Must not change:** charts read on the scaled path (tried first); two
  numbers on an axis (still refused); 0625_s24_qp_22 Q13 (x printed as one run
  "0 1 2 … 10": refused by the run guard, unchanged); written charts (only
  `mcq-chart.js` asks for sketches).
- **Scope checked:** `one syllabus` for changes (0654), with CLI `extract`
  before/after against main a4c0ddb on 68 papers: 48 MCQ (0654 m23 12/22, m24
  12, m25 12/22, s22 21, every 0654 and 0653 paper 11/12/13 from s23 to w25,
  0653 m23–m25 12, 0625 s24 22/23, 8780 w11 1) and 20 of the chart set (0625
  s22 43, s25 42, w19 41, m25 22, s22 23; 0654 s23 41/42/43, m24 42, w23 42;
  0580 m22 22, w23 31/32, w25 11, s25 33/43, w24 42, s23 41, m24 42, s21 43).
  Only the four questions above changed. An earlier trial also left IB CHEMI
  M25 SP1A and HP1A TZ2 unchanged (not re-run on this base).
- **Change:** `readChart` in `chart-axes.js` (`scaledSide`, run guard); sketch
  tick marks and x title in `renderChart` (`webui/native/chart.js`);
  native-formats §5; written_chart 11 → 12, mcq_chart 14 → 15.
- **Related:** "Sketch graph with letter-named axes stored as a picture",
  "Graph with gridlines as heavy as its axes unread", "Bar chart with slanted
  class-interval categories unread", "Curve over bars on a categorical axis
  unread" (categories are still sought only off the sketch path).
- **Not handled:** 0654_s22_qp_21 Q26 (x 9–13, y "mass lost"): its two-line x
  title lies below the figure box and is not owned, so the sketch has no x
  title (MCQ ownership). Unlabelled tick marks between labels (now read: see
  "Unlabelled tick marks on a sketch's scaled axis dropped"). Inflected curves.
- **Not verified:** a browser; the Native drawing was checked by calculation in
  Node with a stub DOM (Q6: marks at 0/30/60, x title at 252 pt below tick
  labels at 248 pt, where main put it at 242 pt over them; 0654_w23_qp_11 Q4
  sketches drawn identically to main). Stored rows.

### Inflected sketch curves unread; peak not stored

- **Status:** fixed, awaiting review
- **Category and first failing stage:** sketch series shape (`sketchShape` in
  `chart-series.js`); MCQ sketch series (`sketchSeries` in `mcq-chart.js`)
- **Source:** Cambridge 0654_m25_qp_12 Q6 (p3), user request to read the
  curves after "Sketch graph with a scale on one axis unread"
- **Symptom:** the four skewed humps (peaks near 35, 20, 30 and 50 °C) were
  dropped as `unread_marks`: each rise bends one way and then the other, and
  a piece bending both ways gave no shape. The peak, which tells the options
  apart, was stored nowhere.
- **Expected:** each curve read with its shape and its peak in °C.
- **General rule:** on a curve with no corner, a curved piece bending both ways
  is split where it is steepest when each side then bends one way, both by at
  least a fiftieth of the y axis (2 pt on a 100 pt plot, four times a sketch
  stroke; sampled Béziers stand off their chords by under 0.3 pt where they do
  not bend); the pieces are said in the existing words. A confirmed curve's
  one turning point (its highest point at least a twentieth of the y axis
  above both ends, or its lowest as far below, not both, and not a level
  stretch) is stored as `extrema` [{kind, at}] in axis fractions, with `x`/`y`
  in data units along an axis that prints a scale. Points stay axis fractions.
- **Result:** Q6 A–D complete: "increasing, increasing gradient; then
  increasing, decreasing gradient; then decreasing, increasing gradient[; then
  decreasing, decreasing gradient], to zero", maxima at 34, 20, 30 and 49 °C
  (printed peaks 33.7, 20.0, 30.0, 49.3 °C from the PDF paths).
- **Must not change:** every existing sketch shape (none changed wording);
  curves with a corner (8780_w11_qp_1 Q2 A, whose last long sample would have
  been said as a straight tail, stays unread); plateaus (0625_m25_qp_22 Q3's
  level stretch at zero gets no minimum); waves and multi-peaked strokes.
- **Scope checked:** `several syllabuses` (0654, 0653, 0625, 0580, 8780): CLI
  `extract` before/after against main 1d4a589 on the 68 papers of the
  scale-on-one-axis case (48 MCQ, 20 written chart papers). Changed:
  0654_m25_qp_12 Q6 A–D (read, complete); 0654_w23_qp_11 Q4 B and D (read,
  complete), A and C (`extrema` added); 0654_w23_qp_13 Q4 B and C (read,
  complete, maxima at 0.667 of the axis); 0654_m24_qp_12 Q4 (enzyme Y read,
  maximum at pH 7.6; chart still partial, enzyme X unread); 8780_w11_qp_1 Q2
  stem and D (`extrema` added, shape unchanged). No written paper changed.
- **Change:** inflection split in `sketchShape`; `extremum` in `mcq-chart.js`
  (`scale`, `snap` exported from `chart-series.js`); native-formats §5;
  chart_series 9 → 10, mcq_chart 15 → 16.
- **Related:** "Sketch graph with letter-named axes stored as a picture" (y17
  Q3 wording), "Sketch graph with a scale on one axis unread"; the MCQ sketch
  notes in native-formats §8 (0654_w23_qp_11 Q4: its two inflected curves are
  now read).
- **Not handled:** inflected curves with a corner; several inflections in one
  piece; waves; a stroke's turning point when the curve has two.
- **Not verified:** a browser. Native was checked by calculation in Node with a
  stub DOM: Q6's four polylines peak at (221.20, 140.30), (402.05, 140.30),
  (214.75, 337.92), (452.90, 337.92) pt against the printed (221.21, 140.31),
  (402.08, 140.31), (214.75, 337.94), (452.92, 337.94). Stored rows.

### Dashed curve in a sketch unread

- **Status:** fixed, awaiting review
- **Category and first failing stage:** chart series (`chartSeries` and
  `sketchShape` in `chart-series.js`, through `mcq_chart`); Native series style
- **Source:** Cambridge 0654_m24_qp_12 Q4 (p3), user request after "Inflected
  sketch curves unread; peak not stored"
- **Symptom:** of the two pH curves, the dashed "enzyme X" stayed unread
  (`unread_marks`), so the chart stayed partial; neither label named its curve.
- **Cause:** (1) every stroke with a dash pattern was set aside as a
  construction line; (2) its solid caps at the ends were drawn apart (one
  taken for axis furniture at the origin, one as a subpath of the solid
  curve's path); (3) its rise inflects gently (0.41 pt off its chord), under
  the fiftieth of the y axis chart_series 10 asked, though the control points
  show the inflection; (4) "enzyme X"/"enzyme Y" sit over the peaks, and only
  labels at a line's ends named lines.
- **General rule:** a curve stroked with a regular dash pattern (one subpath
  with Béziers that bends over 1 pt off its chord; period at most 12 line
  widths, past which it is a sparse dash-dot, not a plotting style) is a
  series, `layout.series[key].dashed`; solid caps no longer than one period,
  starting within one period beyond its end and running on, complete it.
  Straight dashed strokes stay unread. An inflection splits a piece at its
  steepest point when each side bends one way (over 0.3 pt off its chord on
  one side, no more on the other) on one of two tiers: (a) clear, the piece
  and each side bending by a fiftieth of the y axis (unchanged from
  chart_series 10); (b) gentler, confirmed by the curve's own Bézier control
  polygon over the piece: its turns of 1° or more (at vertices with both arms
  2 pt or more) change sign once, from the
  sampled bend before the split to the one after it, each side turning by at
  least 5° in all (a cubic bends no more often than its control polygon
  turns; 5° is several times the turn that control points kept to 0.1 pt make
  on arms of 2 pt or more). Samples alone never split below a fiftieth; a
  piece without Béziers has only tier (a).
  With two or more lines, a label in words just over a line's highest point
  names it (a lone letter there names the point).
- **Result:** Q4 complete: X "increasing, increasing gradient, from the
  origin; then increasing, decreasing gradient; then decreasing, increasing
  gradient; then decreasing, decreasing gradient, to zero", maximum at pH 3
  (printed peak 3.05: (255.9 − 193.0)/247.1 × 12); Y as before, maximum pH 7.6;
  labels linked as `series_label`. Native draws X dashed. Tiers: X's rise
  (lesser bend 0.41 pt, under the fiftieth, 2.31 pt) splits on tier (b), its
  control polygon turning +18° then −65°; its fall and both of Y's on (a).
- **Must not change:** dashed reading-off lines (0625_s24_qp_23 Q4, straight:
  unchanged); dashed gridlines (`layout.grid.dashed`: 0580_s21_qp_43, s23_41,
  w23_31, m25_22 unchanged); point letters over a crest (0625_m25_qp_22 Q33
  "P" stays an annotation); existing sketch shape wording.
- **Scope checked:** CLI `extract` before/after against main 0646d3d on 69
  papers (the 68 of the previous case and 0580_m25_qp_22). Changed:
  0654_m24_qp_12 Q4 (above); 0654_m23_qp_12 and 0654_m23_qp_22 Q4 (the dashed
  "40 °C" curve read, "decreasing, constant gradient; then decreasing,
  decreasing gradient", labelled; the dashed and dotted straight lines stay
  unread, chart partial; no inflection split needed); 0654_s22_qp_21 Q5 B
  (solid hump: rise on tier (b), lesser bend 0.98 pt under the fiftieth
  1.27 pt, control polygon +40° then −86°; fall on (a); "…from the origin…
  then decreasing, decreasing gradient", maximum at 0.451; checked on the
  render). No written paper changed; existing sketch wording unchanged. The
  same 69 papers were re-run for the two-tier rule with the same result; the
  last guard (arms of 2 pt) was re-run on the four changed papers only (it
  can only withhold tier (b) splits, which no unchanged paper used).
- **Change:** `dashedCurve`, `dashPeriod`, caps and peak labels in
  `chartSeries`, `confirmed` and `bezierSegments` for `sketchShape`
  (`chart-series.js`; `mcq-chart.js` passes each curve's Béziers);
  series class `dashed` in `webui/native/chart.js`; native-formats §5;
  chart_series 10 → 11, mcq_chart 16 → 17.
- **Related:** "Inflected sketch curves unread; peak not stored" (its
  fiftieth-of-the-axis threshold kept as tier (a)), "Sketch graph with a scale on one axis unread",
  dashed construction lines (chart_series 5) and dashed gridlines.
- **Not handled:** dashed curves drawn as separate dash pieces (no dash
  pattern); straight dashed or dotted series (0654_m23_qp_12 Q4 10 °C and
  25 °C); keys of line styles.
- **Not verified:** a browser. Native checked by calculation in Node with a
  stub DOM: the X polyline runs (193.0, 211.1) → peak (256.0, 128.4) →
  (311.6, 211.1) against the printed (193.0, 211.1), (255.9, 128.4), (311.6,
  211.1), in a group of class `dashed` (paper.css `--paper-dash`). Stored rows.

### Unlabelled tick marks on a sketch's scaled axis dropped

- **Status:** fixed, awaiting review
- **Category and first failing stage:** MCQ chart axes (`readChart` in
  `chart-axes.js` through `mcq_chart`); Native chart rendering
- **Source:** Cambridge 0654_m25_qp_12 Q6 (p3), user request to draw the
  unlabelled tick marks after "Sketch graph with a scale on one axis unread"
- **Symptom:** the x axis "temperature / °C" prints seven tick marks with
  labels at 0, 30 and 60 only; the four unlabelled marks were not recorded, so
  Native drew marks at 0, 30 and 60 alone.
- **Expected:** the four marks at 10, 20, 40 and 50 °C kept and drawn.
- **General rule:** on a sketch's scaled axis, the unlabelled tick marks are
  minor ticks, stored as on a number line (axis `minor` step,
  `layout.axes[key].minor_ticks` page positions): short strokes across the
  axis within its extent whose ends each lie within half a point (about a
  stroke's width) of a labelled mark's and whose weight matches (within
  0.05 pt), all on one lattice of 2 to 10 steps per labelled step (within a
  tenth of a step or 0.5 pt). If any such stroke is off that lattice none is
  recorded; strokes of another length or weight stay plotted ink. Native
  draws them (`minor-tick`) as long as the labelled marks.
- **Result:** Q6 A–D: `minor` 10, `minor_ticks` at 180.083, 197.417, 232.084,
  249.417 pt (A, C) and 384.751, 402.084, 436.751, 454.084 pt (B, D), matching
  the page render (marks every 17.33 pt between 0 at 162.75 and 60 at
  266.75 pt); shapes, extrema and completeness unchanged.
- **Must not change:** scaled sketch axes with every tick labelled
  (0654_m23_qp_12 and 0654_m23_qp_22 Q4 y 0–10 g, 0654_m24_qp_12 Q4 x pH
  0–12: checked unchanged, renders show no unlabelled marks); unscaled sketch
  axes (origin "0" only); written charts (the rule runs only on the sketch
  path).
- **Scope checked:** `one syllabus` for changes (0654), with CLI `extract`
  before/after against main 0646d3d on 54 papers: every 0654 and 0653 paper
  11/12/13 from s23 to w25 (m sessions print only 12), 0654 m23 12/22, m24 12,
  m25 12/22, s22 21, y17 2, 0625 s24 22/23, m25 22, 8780 w11 1, and written
  0580 w23 31, s25 33, s21 43, 0625 s22 43, 0654 s23 42. Only 0654_m25_qp_12
  Q6 changed.
- **Change:** minor ticks in `readChart` (`chart-axes.js`); sketch minor tick
  drawing in `renderChart` (`webui/native/chart.js`); native-formats §5;
  written_chart 12 → 13, mcq_chart 17 → 18.
- **Related:** "Sketch graph with a scale on one axis unread", "Inflected
  sketch curves unread; peak not stored"; number-line minor ticks (§5).
- **Not handled:** minor ticks of another length than the labelled ones
  (number lines record `minor_tick_pt`; a sketch draws them at the labelled
  length); minor ticks on scaled charts without a grid (not in scope).
- **Not verified:** a browser. Native was checked by calculation in Node with
  a stub DOM: each Q6 option draws three `tick` and four `tick minor-tick`
  lines, 3 pt down from the axis at the stored positions. Stored rows.

### Unlabelled tick marks on scaled charts without a grid dropped

- **Status:** fixed, awaiting review
- **Category and first failing stage:** chart axes (`readChart` in
  `chart-axes.js`, written and MCQ); Native chart rendering
- **Source:** user request after "Unlabelled tick marks on a sketch's scaled
  axis dropped"; found in IB Biology 2025 graphs.
- **Symptom:** on a chart with no gridlines, minor tick marks between the
  labelled ones were left as unread ink and not drawn; `minor` was absent, so
  read values snapped to a tenth of the labelled step only.
- **Expected:** the marks kept as minor ticks and drawn.
- **General rule:** the sketch rule extends to every scaled linear axis of a
  chart with no printed gridline (none read as a grid and no light line
  spanning the plot): strokes across the axis within its extent, of the
  labelled marks' weight (0.05 pt), either each with both ends within 0.5 pt
  of a labelled mark's or, all shorter, of one length (within 0.5 pt) and
  sharing one end with the labelled marks; all on one lattice of 2 to 10 steps
  per labelled step (a tenth of a step or 0.5 pt), else none. With a shorter
  set, unlabelled marks of the labelled length are left as before. Stored as
  `minor` and `layout.axes[key].minor_ticks`; a shorter set adds `tick_pt` and
  `minor_tick_pt` (number-line fields). Native draws them, shorter in the
  printed proportion.
- **Shorter minor ticks:** accepted. In the papers checked, every unlabelled
  set on a chart without gridlines is shorter (IB Biology 2025: 3.4 of 4.3 pt,
  2.6 of 4.3 pt, 3.1 of 4.3 pt), sharing the axis end with the labelled
  marks; strict matching would have read none of them. The guards (one
  length, shared end, same weight, one lattice) keep other ink out.
- **Result:** BIOLO_may25_qp_HP1B_TZ2 Q4 (x 0.5, y 10), BIOLO_may25_qp_HP1B_TZ3
  Q2 (x 0.5, y 0.05), BIOLO_may25_qp_SP1B_TZ2 Q3 and BIOLO_may25_qp_SP1B_TZ3
  Q2 (the same two graphs). Read values move to the finer resolution (a tenth
  of `minor`, existing `scale` policy): e.g. HP1B_TZ3 Q2 points 0.1 → 0.15,
  2.7 → 2.75, 1.22 → 1.225 on x/y, checked against the render (first square at
  about 0.15, last at about 2.75); axis ends snap (5.498 → 5.5, −0.002 → 0).
  Minor positions checked against page renders of HP1B_TZ2 p9 and HP1B_TZ3 p7.
- **Must not change (checked):** charts with a read grid; charts with
  gridlines Peep does not read as a grid (COMSC_may25_qp_SP2_TZ3 Q4/Q5,
  BIOLO_may25_qp_HP1B_TZ2 Q3: their real minor ticks were taken by a first
  trial and are now left as they were); CHEMI_may25_qp_HP1B_TZ2 graph-paper
  half ticks (grid); plotted marks and error-bar caps near an axis
  (BIOLO_may25_qp_HP1B_TZ2 p9: caps are parallel to the axis, not across it);
  BIOLO_may25_qp_SP2_TZ1 p3 strokes crossing the axis that share no end with
  the labelled marks; the sketch case 0654_m25_qp_12 Q6 (unchanged). By
  construction only, no case seen: bar outlines (must share a tick end and
  fall on the lattice), key samples (off the axis line), a second scale's
  ticks (on another axis line).
- **Scope checked:** `several syllabuses`, two boards' papers (Cambridge,
  IB): CLI `extract` before/after against main 7986f04 on 99 papers: the
  written chart set (0580 m22 22, m24 32/42, m25 22, s21 43, s23 41, s25
  33/43, w23 31/32/33/41, w24 42, w25 11/42; 0625 s22 43, s25 42, w19 41; 0654
  s18 41, w18 42, s23 41/42/43, m24 42, w23 42), the 49 MCQ papers of the
  sketch case and all 25 local IB 2025 question papers (BIOLO, CHEMI, COMSC,
  DESTE). Only the four questions above changed.
- **Change:** `readChart` (`chart-axes.js`); minor tick length in
  `renderChart` (`webui/native/chart.js`); native-formats §5; written_chart
  13 → 14, mcq_chart 18 → 19.
- **Related:** "Unlabelled tick marks on a sketch's scaled axis dropped";
  number-line minor ticks (§5).
- **Not handled:** charts with gridlines (minor marks on such charts stay
  unread, by request); mixed full and shorter unlabelled sets (the full ones
  stay unread ink: HP1B_TZ2 Q4's unlabelled end mark at x 5); log axes.
- **Not verified:** a browser. Native checked by calculation in Node with a
  stub DOM: HP1B_TZ3 Q2 draws 10 `minor-tick` lines at the stored positions,
  2.40 pt (x) and 2.41 pt (y) long against 3 pt labelled ticks; Q6 sketches
  drawn as before. The read-value shifts were checked on one graph only.
  Stored rows.

### Straight dashed and dotted series in a sketch unread

- **Status:** fixed, awaiting review
- **Category and first failing stage:** chart series (`chartSeries` in
  `chart-series.js`; `sketchSeries` in `mcq-chart.js`); Native series style
- **Source:** Cambridge 0654_m23_qp_12 Q4 and 0654_m23_qp_22 Q4 (p3), user
  request after "Dashed curve in a sketch unread"
- **Symptom:** of four starch curves (10, 25, 40 and 70 °C) only the dashed
  40 °C curve was read; the long-dashed 10 °C and dotted 25 °C straight lines
  stayed unread, the solid 70 °C curve was dropped, and the chart stayed
  partial with three labels unlinked.
- **Cause:** (1) every straight stroke with a dash pattern was set aside as a
  construction line; (2) the 10 °C pattern (11.7/2.9 at 1 pt) has a period of
  14.7 widths, over the 12 allowed; (3) caps drawn apart: the 10 °C start cap
  is a subpath of the 70 °C curve's path (chained into it, so the curve
  doubled back), the 25 °C end dot was taken as a dash cap and its start dot as
  axis furniture; (4) all four lines start at one point, and sketchSeries took
  lines meeting at any ends for pieces of one drawing; (5) the 25 °C and 70 °C
  ends lie 1.2 pt apart, so both labels reached both ends.
- **General rule:** a straight line stroked with a regular dash or dot pattern
  (period at most 20 widths; one subpath, collinear within 0.3 pt, at least
  20 pt, sloping 5°–85°) is a series only on two cues together: one end meets
  another line's end (within a period and 2 pt), and, carried on past its
  other end by that gap, it reaches a label standing in a column (left edges
  within 1 pt) with a label at another line's end. Every dash no longer than
  the width is a dotted line (the PDF draws it as zero-length round dashes in
  one dash pattern, not separate marks): `layout.series[key].dashed:
  "dotted"`. Caps (small strokes, other chains, or a doubled-back first or last
  step of another chain, on the line's extension) pair with lines nearest
  first, by width. Sketch lines sharing a start or an end are separate series;
  only an end meeting a start joins. Labels stacked beside as many line ends,
  each reaching more than one, name them in vertical order.
- **Result:** both Q4 charts complete: 70 °C "decreasing, decreasing gradient;
  then constant" (level at 0.344), 40 °C dashed as before, 25 °C dotted line
  to 0.355, 10 °C dashed line to 0.593, all four labels `series_label`.
  Checked on the page render (levels ≈3.45, ≈3.55 and ≈5.9 of 10).
- **Must not change:** reading-off lines (0625_s24_qp_23 Q4) and dashed
  gridlines (0580_s21_qp_43, s23_41, w23_31, m25_22: unchanged); construction
  lines in the MCQ papers, all upright or level and unread: 0625_s24_qp_22 Q2
  (dashed drop closing the area under the graph), 0654_s24_qp_12 Q28 and its
  qp_13 copy (reading-off lines to v and t), 0654_w24_qp_12 Q34 and its qp_13
  copy (markers at X and Y). No asymptote was found.
- **Scope checked:** CLI `extract` before/after against main 7986f04 on the
  69 papers of the previous case. Changed: the two Q4s (above);
  0653_s25_qp_12 Q21 (X solid, Y dashed curves from the origin, now read and
  labelled, complete; checked on the render); 0654_m23_qp_22 Q19 (the solid
  experiment 2 curve now read, levelling at 0.65, checked on the render; the
  dashed curve still unread, partial; the two leaders read as labelled lines
  are as on main); 8780_w11_qp_1 Q24 (sample X read, maximum at (0.27, 0.64),
  checked on the render; sample Y unread, partial). No written paper changed.
- **Change:** `straightDashed`, `DASH_PERIOD`, the two-cue acceptance, global
  cap pairing and stacked-label matching (`chart-series.js`); `joined` in
  `sketchSeries` (`mcq-chart.js`); series class `dotted` in
  `webui/native/chart.js` and `--paper-dot` in `paper.css`; native-formats §5;
  chart_series 11 → 12, mcq_chart 19 → 20.
- **Related:** "Dashed curve in a sketch unread" (its period limit raised),
  dashed construction lines (chart_series 5) and dashed gridlines.
- **Not handled:** dashed lines drawn as separate dash pieces; a straight
  dashed series with no sibling line or labelled column; leaders read as lines
  (0654_m23_qp_22 Q19).
- **Not verified:** a browser. Native checked in Node with a stub DOM: the
  four groups carry classes `series-curve`, `series-curve dashed`,
  `series-line dotted`, `series-line dashed`. Stored rows.

### Probability tree cut into a figure for each fork

- **Status:** fixed, awaiting review
- **Category and first failing stage:** figure capture; `written_artwork` grouping.
- **Source:** Cambridge 0580_s16_qp_21 Q19, PDF page 8, SHA-256
  127f8a7bdf0fb407b6b4e2ea479af7b64fe2228a7a5162422db766036b38ebce; also 0607_w23_qp_41 p14, 0580_w25_qp_21 p12 and fourteen others.
- **Symptom:** three figures per tree, with outcomes, stage headings and the
  fractions on the branches loose around them. In 0607_w23_qp_41 the branch behind
  "4/5" was missing from its figure.
- **Expected:** one figure owning its outcomes, headings and probabilities.
- **Cause:** the forks stand 24 to 90 pt apart, with outcomes between them, past the
  20 pt that joins artwork; figures took no equation blocks; a stroke whose centre
  fell in a fraction's box was taken for the fraction's bar.
- **General rule:** forks that start level with, and a short way past, another
  fork's ends are one drawing; a fraction's bar is no longer than the fraction.
- **Must not change:** every other figure of 160 mathematics papers (143 papers
  unchanged, 17 changed only at their tree).
- **Scope checked:** 0580 and 0607, 2015 to 2025: 17 trees, all one figure.
- **Change:** `webui/whiskers/tree.js` (`probabilityTrees`, `treeArea`),
  `placeArtwork`; written_artwork 18 → 19, tree_reading 1.
- **Not verified:** a browser; the PDF.js adapter; other boards' trees.

### Outer letters of a displayed formula loose beside it

- **Status:** fixed, awaiting review
- **Category and first failing stage:** label ownership; `written_artwork`.
- **Source:** Cambridge 0971_w20_qp_42, PDF page 9, SHA-256
  93b0a425256ba144e1f24bb6ce640ef319e4d03eec5db57b2432edadfa6e3c12; also 0971_s20_qp_31 p14, 0971_w22_qp_32 p13 and 0971_s21_qp_31 p6.
- **Symptom:** "H" and "O" at the ends of the outer bonds stayed question text.
- **Expected:** the figure owns every letter of its structure.
- **Cause:** a figure's box holds its strokes only, and it takes text up to 4 pt past
  them; a letter's box centre lies about 8 pt past its bond's end.
- **General rule:** an element symbol or group at the end of a stroke belongs to the
  figure that already owns two of its atoms.
- **Must not change:** 40 papers of 2024 and 2025 (no figure changed) and 40 0580 papers
  (one, a triangle's vertex "S" that joined its triangle).
- **Scope checked:** 69 papers of 0971 and 0654 from 2018: 40 figures gain letters, none
  loses one, no box moves.
- **Change:** `bondedAtoms` in `webui/whiskers/written-artwork.js`; written_artwork 19 → 20.
- **Not verified:** a browser; the PDF.js adapter.

### Words just past a figure's edge missing from its drawing

- **Source:** human reports, 25 December 2026: Cambridge 0654_m25_qp_22 Q12 (the words of
  a pedigree's key) and 0580_s25_qp_31 Q26 (ℰ at the corner of a Venn diagram).
- **Cause:** the words were read, but stood outside the figure's box, so the reader did not
  link them and Native left them out. The key's symbols were also saved as a second figure
  inside the first.
- **Fix:** `venn_reading` 2 and `pedigree_reading` 2 link them; `mcq_layout` 40 joins a
  drawing wholly inside another figure's area to it, labels included.
- **Scope checked:** 13 Venn diagrams in nine papers (all had lost ℰ or U, all have it);
  six pedigrees in four papers; 25 multiple-choice papers for the joining rule, four of them changed,
  0971_s24_qp_12 compared in full: repeated drawings gone, no text lost.

### Dot-and-cross options cut into two overlapping figures

- **Status:** fixed, awaiting review
- **Category and first failing stage:** figure capture; `mcq_layout`.
- **Source:** Cambridge 0654_w25_qp_21, PDF page 6, SHA-256
  58b664042d49a3653851f05ae7e363afcf1fbb31ba606adebcd75d13d624f027.
- **Symptom:** each option ("O C O" with its electrons) was two figures sharing the C.
- **Expected:** one figure for each option, with three letters.
- **Cause:** crosses of several atoms are one path, so its box is no small mark, and the
  crosses are slightly over a third of the letters' height; `markedDiagrams` saw only
  half of the drawing.
- **General rule:** a path made only of short strokes that cross in pairs is looked at
  cross by cross, and a mark may be two fifths of the text height.
- **Must not change:** a displayed formula whose bonds share one path (0971_y18_qp_2 p17):
  its strokes do not cross.
- **Scope checked:** 76 multiple-choice papers; no figure of the other 75 changed.
- **Change:** `markedDiagrams` in `webui/whiskers/mcq-layout.js`; mcq_layout 37 → 38.
- **Not verified:** a browser; the PDF.js adapter.

## Checking a change

There is no automated regression suite for the JS engine. For each change,
re-extract the reported original and the earlier cases in the same category,
and compare them in the debugger against the original PDF. Originals stay under
the ignored local `import/` folder; a missing original means the case is
unverified, never passed. Run the [review cycle](DEVELOPMENT.md) for visual
changes.

## Symbol handling

- `webui/whiskers/unicode.js` applies the Unicode registry precedence: a
  verified embedded outline beats a confirmed font-specific mapping, which
  beats a shipped default in `unicode-defaults.js`.
- AllAndNone fonts can encode letters and symbols as the same character in one
  font; require outline evidence. Preserve unknowns and check genuine letters,
  digits, private-use collisions and renumbered glyphs.
- A reviewed outline entry in `glyph-outlines.js` needs no `glyphs` bump:
  runs record the outline keys they looked up, and maintenance re-extracts the
  papers whose recorded reading differs from the shipped one. Drawn-shape
  (`path:`) entries are tracked the same way: runs record every path key
  `readDrawnGlyphs` looked up, read or not. Promote other
  verified rules (such as `unicode-defaults.js`) with a `glyphs` revision
  bump. Never promote an AI suggestion to a global character substitution.

## Adding or reopening a case

Search this file first. If the cause matches an existing case, add the new source
to it; another paper with the same fault is evidence of scope, not a new case.
Otherwise add a section under **Recorded cases** using this form. The older table
stays as it is, and the separate Unicode and figure-label reports take no new
entries.

```markdown
### Short name of the behaviour that failed

- **Status:** open | fixed, awaiting review | approved | reopened
- **Category and first failing stage:**
- **Source:** board, paper, question and part, PDF page, SHA-256
- **Symptom:** what was stored or shown
- **Expected:** exact text, relationships and ownership
- **Cause:** source evidence that explains the failure
- **General rule:** one sentence with no paper, question or subject in it
- **Must not change:** the similar layout checked, and the result
- **Scope checked:** papers inspected and the widest scope they support
- **Change:** module, and component revision from and to
- **Not verified:** remaining gaps
```

An `open` case may leave the rule and change blank. Keep PDFs, generated data and
review output local. The local register holds each paper's review and approval
history; this file holds the failure and the rule.

If an older case regresses, reopen it and preserve the previous expectation
and evidence. Investigate competing requirements together. Document the source
evidence and review decision for any intentional change to an expectation.
Only explicit human review approves a snapshot.

### Displayed equations split into fragments

- **Status:** open (stopgap displayedEquations reverted; root-cause fix pending: row formation before blocks, arrows/bars as row tokens, symbol-font decoding)
- **Category and first failing stage:** notation; written layout (row grouping)
- **Source:** Cambridge 8780_w17_qp_3 Q1 (p2), Q6 (p7, p8), Q8(a)(b) (p11), SHA-256 d21cc165…29efd0f9
- **Symptom:** F = m(v₂ − v₁)/t = 20 800 N became twelve text fragments and a bar
  figure; chemical equations split at their arrows (text ⇌ halves, or a drawn
  arrow) into two or three blocks.
- **General rule:** single-line fragments on one row of their own, indented at least
  40 pt from the part's prose, with a relation sign (= + → ← ⇌), gaps under eight
  line heights and no table-like neighbours, are one block. With a drawn bar that
  has glyphs above and below it, the row is one equation: glyphs over the bar are
  the numerator, under it the denominator; glyphs taller than 2.2× their size are
  brackets (unmapped MM symbol fonts), smaller glyphs are scripts. Fragment
  notation is kept with shifted offsets.
- **Change (reverted):** `displayedEquations` in `written-math.js`, run after scripts and
  nuclides in `kernel.js`; written_notation 14 → 15.
- **Scope checked:** CLI block diff on 8780_w17_qp_3 only: just these five rows changed.
- **Not verified:** other papers, PDF.js adapter; drawn reaction arrows are not
  written into the text; Q6's row stays text (no notation role for chemistry rows).

### Questions headed by a label word

- **Status:** fixed (written_layout 13 → 14)
- **Category and first failing stage:** segmentation; written layout (question roots)
- **Source:** Cambridge 8281_w23_qp_02 (Japanese, SHA-256 f38933f4…54b7d7) and
  8281_w22_qp_02; 8001_w14_qp_21 and _23 (General Paper). Attention register
  snapshot 69146f1fe649: "No written questions found."
- **Symptom:** no question opened. The paper heads each question with a word and
  a number alone on its line at the 48–53 pt margin ("Question 1", "もんだい　1"),
  never a bare number, so every page was read as front matter. Japanese totals
  "[合計点: 5]" were not read as totals; the instruction "(a)～(e)のことばは…" opened
  part (a); in 8281_w22 an unmapped glyph (U+0007) after "(a)\t" dropped each part
  line as unreadable.
- **General rule:** at the question margin, a line that is only "Question N" or
  "もんだい N" opens question N under the same next-number rule as a bare number.
  "合計点" is a total like "Total". A part marker followed by a range dash and
  another bracket is a reference to a range, not a part. A line is unreadable only
  when control characters are at least a quarter of its visible characters; stray
  ones are stripped as before.
- **Change:** `labelledQuestionPattern`, `markPattern`, `partPattern` and
  `bodyLine` in `written-layout.js`.
- **Scope checked:** CLI on 8281 w23/w22/w21/w18/w15 Paper 2 (5 questions, totals
  5/5/20/20/20; w23 and w22 23 parts, matching the reference interpretation of w23)
  and 8001_w14_qp_21/_23 (3 questions). Question/part trees (labels, marks, first
  50 characters) unchanged against the previous code for 9701_m24_qp_22,
  9702_m24_qp_22, 9709_s24_qp_11, 9093_w19_qp_43, 9274_w17_qp_11 and four MCQ papers.
- **Not verified:** PDF.js adapter; full text of unchanged papers; other papers
  with stray control glyphs. Still open: furigana interleave with their base text
  (page_text), numbered options 1–3 are text rather than choices, the reading
  passages before a question are dropped, 8281 Paper 3 (essay choice) and 2010–2012
  papers without a Japanese text layer.

### Question margin offset from the page edge

- **Status:** fixed (written_layout 14 → 15)
- **Category and first failing stage:** segmentation; written layout (question roots)
- **Source:** Cambridge 8685_w20_qp_21 (Spanish, 612×859 pt) and 9274_w11_qp_11,
  _12, _13, _21 (Classical Studies, A4). Attention register snapshot
  69146f1fe649: "No written questions found."
- **Symptom:** no question opened. The text block starts at 57–58 pt (8685) or
  63.8 pt (9274 2011) instead of 49.6 pt, so question numbers and EITHER/OR missed
  the fixed 48–53 pt root and ≤ 60 pt connector margins. "SECTION TWO: SOCRATES"
  was appended to the previous question: section labels were letters only.
- **General rule:** horizontal margins are measured from the text block's left
  edge, which the "© UCLES" imprint marks on each page (49.6 pt on standard
  papers); a page without an imprint keeps the previous page's offset, and an
  offset outside −8…24 pt is ignored. Section headings may be numbered in words
  (ONE–SIX).
- **Change:** `textEdge`, `indent` and `sectionPattern` in `written-layout.js`.
- **Scope checked:** CLI: 8685_w20_qp_21 (5 questions with parts and marks),
  9274_w11_qp_11 (10 questions), _12, _13, _21 (12 each). Imprint and question
  numbers share one x on 35 sampled papers (23 from 2015–2025, 12 from 2002–2010;
  two old ones have no imprint). Question/part trees unchanged against the
  previous code for 12 papers, including 8281_w23_qp_02 and 8001_w14_qp_21.
- **Not verified:** PDF.js adapter; papers whose imprint is not aligned with
  their numbers would be shifted wrongly (none found).

### Right-to-left papers: reading order and mirrored layout

- **Status:** fixed for structure and Arabic text (page_text 6 → 7, written_layout 15 → 16); Urdu text open
- **Category and first failing stage:** segmentation and text order; page text (line
  order), written layout (question roots, parts, marks)
- **Source:** Cambridge 8680_s25_qp_22 (Arabic, SHA-256 6ddf7f47…a38b7; reference
  interpretation in the library's database/ai-interpretations), 8680_s24_qp_22,
  _w24_qp_22, _w23_qp_21, 8686_s25_qp_02 and _w23_qp_02 (Urdu). Attention register
  snapshot 69146f1fe649: "No written questions found."
- **Symptom:** no question opened. Question numbers stand at the right margin
  (≈ 538 pt), part labels right of the text, marks at the left before the answer
  line ("[1] ……", "[المجموع: 5]"). Line text was scrambled: the producer draws some
  runs in visual order and others in logical order on one line ("ةقرو يف" for
  "في ورقة"), and the existing left-to-right span repair reversed more of it.
- **General rule:** a line containing right-to-left letters is ordered from glyph
  positions by the Unicode Bidirectional Algorithm (one paragraph level from the
  majority script; digits and Latin as left-to-right runs; neutrals by their
  neighbours, numbers counting as right-to-left). Combining marks stay on the
  letter they are drawn over. A bracket in a right-to-left run opens before a word
  and closes after one, whichever character the producer named. A page whose
  right-to-left letters outnumber Latin ones is read as a mirror image: margins
  from the right edge, rows right to left, a marker shares a row when it lies
  within the line's height, marks and totals at the left; ")a(" is part (a) and
  "[5 :word]" a total.
- **Change:** new `bidi.js`; right-to-left lines in `mupdf-evidence.js` `endLine`;
  `inset`, `rightToLeftRowOrder`, `leadingMarkPattern`, `drawnTotalPattern`,
  `mirroredLabel` and the mirror test in `written-layout.js`.
- **Scope checked:** CLI: 8680 s25/s24/w24/w23 Paper 2 (5 questions, 22–25 parts;
  s25 matches the reference interpretation's 5 questions and 25 parts, totals
  5/5/20/20/20); 8686_s25_qp_02 (5 questions, 22 parts). Question/part trees
  unchanged against the previous code for 11 left-to-right papers. Lines without
  right-to-left letters take the previous code path unchanged.
- **Not verified:** PDF.js adapter (its line assembly is not reordered); Hebrew.
  Still open: unmapped glyphs (2% of Arabic text, lam-alef and alef-hamza forms in a
  CID CFF font without glyph names; 58% of Urdu Nastaliq), which need CFF outline
  identity or OCR; 8680_w23 prints no mark brackets; 8680 Paper 3 essays carry no
  totals; 2009–2013 Arabic and 2018 Urdu Paper 3 have no usable text layer.

### CFF glyphs without names had no identity

- **Status:** fixed for identity (glyphs 10 → 11); readings await review
- **Category and first failing stage:** glyph identity; glyphs
- **Source:** Cambridge 8680_s25_qp_22 and 8680_w24_qp_22 (Arabic, CID-keyed CFF
  font `AllAndNone2`, no ToUnicode for its glyphs, no glyph names); 8686_s25_qp_02
  (Urdu Nastaliq). Follows "Right-to-left papers: reading order and mirrored layout".
- **Symptom:** lam-alef ligatures, alef-hamza and some positional letter forms read
  as U+FFFD with "no outline fingerprint for CFF glyphs": no key, so the debugger
  glyph assigner could not record a reading and no reviewed table entry could apply.
- **General rule:** a CFF glyph (bare CFF, OpenType CFF or CID-keyed with FDSelect)
  is identified by the exact geometry of its Type 2 charstring, subroutines
  resolved, hints and width dropped, fingerprinted as `["cff", ends, on, points]`
  so it never matches a TrueType fingerprint. Like TrueType outlines, it is then
  decoded only by a reviewed `glyph-outlines.js` entry or a confirmed assignment;
  runs record its key in `glyph_inputs`, so a later assignment re-extracts the
  papers that use it.
- **Change:** `cffOutlines`, `charstring` and `outlineFingerprint` in
  `glyph-identity.js`.
- **Scope checked:** 8680_s25_qp_22: all 301 unresolved glyphs (100 shapes) now
  fingerprinted; the 12 body-text shapes drawn from our outlines read ظ ص ث لإ لا لا
  ص لأ أ لأ لآ لا, legible and consistent with the text; 7 of the 12 recur with the
  same fingerprint in 8680_w24_qp_22. 8686_s25_qp_02: all 745 fingerprinted, 137
  body shapes, none shared with 8686_s24_qp_02. Full part text unchanged against the
  previous code for 8680_s25_qp_22 and four left-to-right papers.
- **Not verified:** PDF.js adapter (has no font programs); seac accented glyphs
  (the accent is not followed); arithmetic charstring operators (reported as
  unreadable). Still open: reviewed readings for the Arabic shapes; Urdu needs OCR
  or the AI route, since its shapes are many and not shared across papers.

### A mark mapped to the letter of its cluster

- **Status:** fixed (glyphs 11 → 12); reading for gid 234 confirmed by the owner
- **Category and first failing stage:** glyph identity; glyphs, page_text
- **Source:** Cambridge 8680_s25_qp_22 Q3 and Q4 stems ("جُملًا" read "جُمالا") and
  Q4(d) ("دليلًا" read "دليالا"); found by `tools/reference-compare.mjs` against the
  AI reference interpretation. Follows "CFF glyphs without names had no identity".
- **Symptom:** the fathatan over a lam-alef ligature is its own glyph (gid 234 in
  `AllAndNone`) whose ToUnicode entry is "ا", the letter of its cluster. Drawn over
  the ligature, it sorted before it as a letter, giving an extra alef.
- **General rule:** a right-to-left letter drawn off the baseline its drawn
  neighbours share is placed like a mark, so its glyph is looked up like an
  undecodable one. Only a reviewed outline or a confirmed assignment replaces its
  mapping; bidi attachment uses that reading, so a mark mapped to a letter attaches
  to the letter it is drawn over.
- **Change:** `placedAsMarks` and the identity lookup in `mupdf-evidence.js`;
  `logicalOrder` in `bidi.js` reads `decoded` before `c`.
- **Scope checked:** 8680_s25_qp_22: 11 glyph shapes flagged, all but gid 234 have
  no reading and keep their text. With a trial reading for gid 234 (U+064B), both
  words read correctly and word precision against the reference rose from 98.7% to
  99.5%; the trial entry was not kept.
- **Not verified:** other Arabic papers; Hebrew.

### Ligatures in right-to-left text read backwards

- **Status:** fixed, awaiting review (branch `attention-text`, page_text 16 → 18, 17 is
  another branch's; ib_written_layout 29 → 30)
- **Category and first failing stage:** text order; page text
- **Source:** every Arabic paper checked, IB A, B and ab initio 2013–2025 and Cambridge
  8680 (status succeeded, wrong words); Kurdish, Persian, Pashto, Urdu (IB and 8686).
  Follows "Right-to-left papers: reading order and mirrored layout".
- **Symptoms:**
  - "األقل" for "الأقل", "ال" for "لا", "الهل" for "الله"; Kurdish "واڵمەكەت" for
    "وڵامەكەت"; Urdu "وسال ےک وجاب" for "سوال کے جواب".
  - In densely vocalised texts the vowel sign ending a line stood on the first
    letter of another line ("أًدركنا"; 14 of some 1,160 signs in four A1/A2 papers).
- **Cause:** a ligature glyph maps to several letters. MuPDF gives the first the
  glyph's width and puts the others, without width, at its right edge, and turns a
  run drawn left to right around. Ordered by position, they came before the first.
- **General rule:** on a line with right-to-left letters, characters without width
  that no glyph of their own drew stay with the letter whose right edge they stand
  on, in the order of the font's character map (always reading order in the 50 papers
  whose maps were listed). A letter whose own glyph has no width (Nastaliq) is still
  placed by position. A vowel sign listed first on a line where it is not drawn goes
  to the last letter of the line it is drawn on.
- **Must not change:** lines without right-to-left letters (the code is not reached).
- **Change:** `ligatureTails` in `bidi.js`; `expanded` and `carrySigns` in
  `mupdf-evidence.js`. In `boards/ib/written.js`, Arabic script is checked for A1 and
  A2 papers, and `easternNumber` reads "١. ناقشوا …" and "٨ ." as question numbers.
- **Scope checked:** CLI before and after. 34 Arabic papers (27 IB 2013–2025, 7 of 8680):
  32 change, all with the same letters, questions, parts and marks, in 3 to 52
  words each; 1 has no such ligature, 1 fails both ways. 22 Kurdish, Persian, Pashto, Urdu,
  Hebrew and Dhivehi: 8 change, again only in order. No vowel sign is lost in these
  or the A1/A2 papers. 41 papers without right-to-left text are identical (29 IB, 12
  Cambridge; 3 of them fail both ways). The 16 A1/A2 papers of 2011–2012 with an
  Arabic-script text layer (12 Arabic, 2 Kurdish, 2 Pashto), held before, now succeed: P1 2
  questions, P2 5, 10 or 12. A page of each of the 16 and of six others (Arabic A, B and
  ab initio 2012–2025, 8680, Urdu) were compared with the rendered page.
- **Not verified:** the PDF.js adapter (its lines are not reordered); browser intake;
  the other pages; mark schemes (they share page_text; a few were run, not compared).
- **Open:**
  - A tanwin over lam-alef is kept on the lam ("بدلًا"); the page does not tell it
    from "بدلاً".
  - Urdu keeps unmapped glyphs, and letters whose glyphs overlap can still swap
    ("یم" for "میں").
  - "[…]" alone on a line of a right-to-left page reads "]...[".
  - Arabic A Literature P2 HL M18 gives 3 of its 15 questions, before and after
    (status succeeded): "7." stands on its question's line, other numbers apart.

### A full-size glyph set below its line joined the line

- **Status:** fixed (page_text 8 → 9)
- **Category and first failing stage:** figure labels; page_text
- **Source:** Cambridge 0654_m25_qp_22 Q26, rows A and B: the repeat-unit "n" below
  the bracket's "H" read as one label "H n", drawn at the H with the n over the
  bracket. Rows C and D, where MuPDF already split the lines, were right.
- **Cause:** MuPDF gave the H and the n, which sits 0.46 em lower at the same size,
  one span on one line, with a trailing space span in another font.
  `splitOffsetDigits` split such a step only for two adjacent digits stepping
  0.55 em or more.
- **General rule:** one inked span (whitespace-only spans aside) whose glyphs step
  0.4 em or more off their baseline, left to right without overlap, is separate
  printed lines. Superscript rise (about a third of an em) stays on its line.
- **Change:** `splitOffsetDigits` in `typography.js`.
- **Scope checked:** 0654_m25_qp_22: only "H n" ×2 became "H" + "n".
  0654_m25_qp_42: a graph origin "0 0" printed corner to corner became two "0"
  labels at their own positions; nothing else changed.
- **Not verified:** other syllabi, and same-size scripts raised or lowered by 0.4 em
  or more.

### Table cell glyphs without a box dropped from the detector text

- **Status:** fixed (mcq_layout 26 → 27, written_layout 23 → 24)
- **Category and first failing stage:** tables; `tableInputs` in `tables.js`
- **Source:** 0654_m24_qp_42 Q2(a) p6 ("obse va i s" for "observations",
  "vi enty" for "violently"); 0625_s25_qp_42 Q10(a) p19 ("am t" for
  "diameter", "K" for "/ K"); 0625_s23_qp_52 Q2(b)(ii), 0654_s23_qp_43 Q11(c),
  0580_w23_qp_32 Q4(a) (empty or cut cells); periodic tables of 0654 papers.
- **Cause:** a drawn glyph gets a box only when the page text matches it to one
  drawing. One in another font record, or drawn twice over itself, kept none
  and its text dropped out of the detector's cell text.
- **General rule:** a glyph without a box takes the box of the page-text
  character of the same text at the same origin (rounded to 0.01 pt); each
  page-text character gives its box once, so an overprint is not doubled.
- **Change:** `tableInputs` in `tables.js` (ported from the unmerged draft
  7257a72).
- **Scope checked:** 15 papers (0625_s23_qp_52, 0654_s23_qp_43,
  0654_m24_qp_42, 0580_w23_qp_32, 0580_s23_qp_41, 0625_s25_qp_42, and MCQ
  0625_s23_qp_21/22, 0654_s23_qp_21/22/23, 0625_s25_qp_21/22,
  0654_m24_qp_22), CLI `extract` before/after against 263b278: detector cell
  text recovered as above (pages rendered and checked), but every extracted
  question, table cell and completeness reason is identical, because written
  cells already read the decoded page lines (`decodedCellText`) and the
  periodic tables are not question tables. The German IB Biology HL P1B TZ3
  paper showed no detector change; the English HP1B TZ3 paper was not found.
- **Not verified:** a mixed-size or straddling written cell, or an MCQ table
  cell, that loses a glyph this way (none in the sample); the PDF.js provider.

### Printed tick boxes stored as figures

- **Status:** fixed, awaiting review (written_artwork 14 → 15)
- **Category and first failing stage:** response spaces; artwork
- **Source:** a sampled classification of figures in a full Cambridge bank:
  0262 (Swahili listening, ~350 unread figures) and 0410 (Music, ~338), e.g.
  0262_s22_qp_1 Q13 p5, 0262_s23_qp_2 Q12 p5 and Q18 p7, 0410_w18_qp_11 Q8 p5.
- **Symptom:** a small empty square printed beside each option (0262: one per
  option letter, or a column at the right of the options; 0410: a column of four
  boxes beside options A–D) was stored as a figure, one per box or one for the
  column, so the question had artwork and no answer space.
- **Cause:** the written layout had no recogniser for box answer spaces. The
  retired Python engine recognised them only under a "Tick" instruction
  (`tick_options`, `python-final`), and that was not ported.
- **General rule:** a path drawn as one closed, axis-aligned stroked square
  8–30 pt across, with no ink, image or text inside it and no other drawing
  touching it (only enclosing it), whose nearest block on its row, to the left
  or right, is a line of text no taller than twice the box, and which shares a
  row or column with another such box of the same size in the same part, is a
  `response_space` with `response_shape: "box"` (response form `box`), not
  artwork. Boxes inside a placed table stay with the table.
- **Must not change:** ticked worked examples (0262 "Mfano": the box with ✓
  inside keeps its figure); diagrams containing squares (0654_m25_qp_32 p9,
  0654_s18_qp_31 p12, 0654_s18_qp_41, 8291_w23_qp_21 p12, 8291_w24_qp_13 p4).
- **Change:** `ruledRectangle` and `answerBoxes` in `written-artwork.js`, called
  at the start of `placeArtwork`.
- **Scope checked:** several syllabuses. CLI `extract` against main on
  0262_s22_qp_1, 0262_s23_qp_2, 0262_s24_qp_1, 0262_s25_qp_2, 0410_w18_qp_11,
  0410_w20_qp_12, 0410_w22_qp_12, 0410_s22_qp_11 (figures 179 → 31, 213 box
  responses, no other block changed) and 0654_m25_qp_42 (Q1(d) and Q5(c)(ii)
  "Tick (✓) the box" columns: 2 figures → 7 box responses). Unchanged apart
  from timestamps: 0654_m25_qp_32/62, 0654_s18_qp_31/41/61, 8291_s23_qp_22,
  8291_s24_qp_11, 8291_w23_qp_21, 8291_w24_qp_13, 8291_w24_qp_21,
  9231_s24_qp_11, 0409_s18_qp_1, 0400_w19_qp_1.
- **Not verified:** boxes drawn as four separate rules, filled frames or
  rectangle pairs; a single box on its own; MCQ papers (mcq_artwork untouched);
  the PDF.js provider. Boxes are not linked to their option text (no
  `prompt`/choice link); a ticked example box stays a figure rather than a
  filled-in example.

### Table ruled with painted images stored as a figure

- **Status:** fixed (mcq_layout 28 → 29, written_layout
  35 → 36, written_artwork 15 → 16, scheme_layout 4 → 5,
  ib_markscheme_layout 5 → 6)
- **Category and first failing stage:** tables; table inputs (`tableInputs` in
  `tables.js`)
- **Source:** a sampled classification of figures in a full Cambridge bank:
  9231_s18_qp_21 Q11(ii) p20 (x/y data table with an unknown p).
- **Symptom:** every ruled table of 9231 Paper 2, 2018–19, was a figure with
  its cell text as loose labels.
- **Cause:** the typesetter paints each rule as a one-pixel image mask
  (`fillImageMask`) stretched to a 0.6 pt strip, and each join as a 0.6 pt
  square. The table finder read edges from paths only, so it saw no table.
- **General rule:** an image at most 2 pt thick and at least five times as long
  is a rule along its middle; inside a ruled table, a thin image (strip or
  join) along a cell edge is ruling, not a picture (`tableInk`), and belongs to
  the table rather than a figure (`placeArtwork`; MCQ `questionLayout`).
- **Must not change:** fraction bars and cover boxes painted the same way in
  9231 Paper 1 (s18_qp_11, w18_qp_12, s19_qp_13, w19_qp_11: identical);
  dotted answer-line tiles (under 5 pt long).
- **Scope checked:** one syllabus (9231). CLI `extract` against main 4f80409
  on 33 papers: changed only 9231 s18_qp_21, s18_qp_22, s19_qp_23, w18_qp_21,
  w18_qp_22, s19_qp_21, w19_qp_21 (17 figures → 19 tables, 15 complete, the
  two contingency tables partial for merged cells). Identical: 0654 s18
  11/12/13/31/41/42/43/61, w18 12/22, m25 12/22/32/42/62, y17 2; 0410_w18_qp_11;
  8291 s23_qp_22, w23_qp_21, w24_qp_13; 9231 s20_qp_21, s24_qp_11 and the
  Paper 1s above.
- **Not verified:** mark schemes and MCQ papers with image rules (none in the
  sample); the PDF.js provider. Cell maths stays flat ("147 ≤x < 148", italic
  x not kept).

### Unnumbered stem data table in a multiple-choice question stored as a figure

- **Status:** fixed, awaiting review (mcq_layout 29 → 30)
- **Category and first failing stage:** MCQ layout; tables (`stemTable`,
  formerly `numberedTable`, `mcq-tables.js`)
- **Source:** 0654_s18_qp_11 Q3 p2 (test / colour obtained; also s18_qp_12 Q5,
  s18_qp_13 Q3), 0654_s18_qp_12 Q19 p7 (test-tube 1–4 / size of calcium
  carbonate; also s18_qp_22 Q21). Found with the fix: 0654_s18_qp_22 Q23
  (Group VII melting/boiling points, one colour), 8780_w11_qp_1 Q14
  (compound / Mr / ΔH⦵c); both were a `graph` block with loose labels.
- **Cause:** the MCQ layout kept a ruled table only as a choice table
  (`choiceTable`) or a numbered statement table, which needed "1", "2", … in
  the first column; any other stem table was left to the artwork. The numbering
  test came with the first port (Python 2cbbc1e) without a recorded
  counterexample; the other guards already exclude choice tables (letters
  inside), option grids (a choice not below the table), illustrated grids and
  answer spaces (an empty ruled cell). Its unruled body also had to have the
  same number of lines in every column.
- **General rule:** a ruled table above every choice, rectangular, with text in
  every ruled cell and no drawing inside a cell, is a table whatever its first
  column holds. A ruled body row splits at its first column's lines when every
  other line in it is level with exactly one of them (centres within 0.35 of
  the smaller line height; a cell with no level line is blank); otherwise the
  ruled row is one table row whose cells keep their lines, as written tables
  do.
- **Must not change:** A–D choice tables (143 in the sample), numbered
  statement tables (6), illustrated choice tables, figures.
- **Scope checked:** CLI `extract` against main a7bfce8 on every 0654 paper
  1/2 in the repository (s18 11–13, 21–23; w18 12, 13, 21–23; m25 12, 22;
  w02 1, 2 (written profile); y17 2) and 8780_w11–w17_qp_1: changed only the
  seven tables above (figure or graph → `table`), all complete except 8780
  Q14 (partial, `scripts`: the ΔH⦵c heading, previously an equation, keeps
  flat "mol–1"). Diagnostics and all other blocks identical. 0610, 0620, 0625
  and 9700 are not in the repository.
- **Not verified:** the PDF.js provider; transposed tables (0654 Q19/Q21) store
  the first row as the header, not the first column.
- **Remaining (other causes):** 0654_s18_qp_13 Q23 (merged header with an
  arrow) and 0654_m25_qp_22 Q21 ("boiling point / °C") are A–D choice tables
  that `illustratedChoiceTable` keeps as figures: the arrow is a drawing in
  the merged header cell; in m25 Q21 two 6 × 12 pt paths inside the
  boiling-point cells (x ≈ 133, probably drawn minus signs) count as
  illustrations.

### Ruled grid captioned "Fig." stored as a figure

- **Status:** open
- **Source:** electromagnetic-spectrum rows with blank boxes to fill:
  0654_s18_qp_43 Q3(b)(iii) p7, 0654_s18_qp_31 Q12(c)(ii) p24,
  0654_s18_qp_41 Q12(c)(i) p27, 0654_m25_qp_32 Q10(b)(ii) p20.
- **Cause:** `placeTables` (`written-tables.js`) skips every detected table
  whose centre lies in a figure window (`figureWindows`: between the prose
  above and a "Fig. N.N" caption), so a one-row ruled grid of text and blank
  cells becomes a figure.
- **Missing evidence:** when a captioned grid is a table: its only ink is its
  ruling (`tableInk`), its cells hold text or nothing, and nothing else in the
  window is drawn; counterexamples among captioned diagrams with grid parts.

### IB Physics paper 1 maths: Symbol glyphs, option letters, fraction parts, units, radicals

- **Status:** fixed, awaiting review (branch `ib-physics-maths`); parts open, see Remaining
- **Category and first failing stage:** glyph identity (page text), MCQ layout
  labels and MCQ notation
- **Source:** IB Physics HL paper 1A TZ1 May 2025 (SHA-256 a5346dbd…9348fc2) and
  Physics HL paper 1 November 2024 (00d74b99…54b7595), reported by a physics teacher.
- **Symptoms and causes:**
  - Greek read as Latin or lost ("10 mF" for 10 µF, "10 W" for 10 Ω, l for λ, q
    for θ, w for ω). Word's SymbolMT/SymbolEP subsets map glyphs to Symbol codes
    (Latin letters, or private-use U+F0xx). MathType's Type1C subsets name glyphs
    gNN, where NN is the SymbolMT glyph id. Several font dictionaries share one
    subset name ("NBBDIC+SymbolMT", Type0 and Type1), so a glyph was read
    through the wrong program.
  - The option letter "A." joined the fraction on its row (A. \frac{…}): the raw
    glyphs keep the stop, so the bare-letter test missed it.
  - Fraction parts were flat text: λ1n/λ2, \text{Fx}^{2}, mcos, no subscripts.
  - Italic "units" were quantities (\pu{2 g}, \pu{4 A}), while thin-spaced compound
    units split ("2.0 N" + "s").
  - A numerator merged into the prose line beside it (MuPDF line), so the
    fraction never formed and the sentence was scrambled.
  - Prose beside a bar, or a subscript under it (the ₀ of λ₀), was taken as a
    figure label.
  - Filled MathType radical outlines were not signs; a radicand on several
    MuPDF lines lost its order.
  - Big brackets drawn in Symbol pieces (N24 Q1, (ΔR/R)³ and 4π(ΔR/R)³) were
    "�"; the top pieces, the exponent and the factor 4π went to the choice
    above (they rise above the letter line); "ΔR" over "R" was read as a
    digit fused into prose (Δ\frac{R}{R}).
  - M25 Q7 A/C (2I√(2πα), 2I√(2α)): MuPDF gave "2", "I", "√2" and "πα"
    separate lines, so the radicand lost πα and the choice was four blocks.
    The single-line radical rule refused any two letters (v_esc√2, √(2gx sin
    θ)); a space glyph overlapping the end of "sin" kept it out of the radicand.
  - Roots over fractions (M25 p20, v = √(2(E − Φ)/mₑ) and three more;
    9702_s23_qp_12 p8 A, √(gx sin θ / 2)) lost the root: the radicand test
    required one baseline, so the sign stayed artwork (a figure in the choice)
    and only the fraction was read.
  - Greek variables in prose and choices stayed plain text (λ, θ, 2θ, ΔR,
    λ₁, ω x₀ cos ω t) while italic letters were maths: variable detection read
    only italic Latin letters and skipped every line with a script.
  - IB Chemistry reaction rows with a stacked ½ ("H₂(g) + ½O₂(g) → H₂O(l)")
    were prose with one \frac: the fraction joined its row as words. With
    arrows now decoded, a sentence holding a reaction (IB Chemistry HL paper 1
    TZ1 November 2023 p9) became one \ce of the whole line; thin and no-break
    spaces before a state ("2N₂O₅ (g)") stopped the equation pattern.
  - ΔH⦵ in IB Chemistry read "ΔHÀ" or "ΔH^{Ö}": the sign is the only glyph of
    an embedded ChemTimes subset that strays from the page's Arial, at code
    0xC0 (full size, gid 131) or 0xD6 (small, gid 142), whose ToUnicode says
    À or Ö. Readable text was never checked against reviewed outlines.
- **General rules:** a Symbol face reads through the Adobe Symbol encoding,
  and of same-named dictionaries glyph identity uses the one whose advances
  match the drawn glyphs; an option letter is the layout line's text; fraction
  parts are read glyph by glyph with digit scripts, italic letters as
  variables, upright words as \text and upright sin/cos/tan/ln/log/exp as
  operators; a unit is upright; a thin space joins a compound unit; a
  full-size glyph stepping ≥ 0.4 em down starts a new line; a wider bar is a
  word ratio only when both parts are centred on it and span most of it;
  bracket pieces stacked at one x beside a bar are one bracket, placed with
  the fraction with the script on its closing piece and a factor ending at
  its opening piece, and wrap it as \left( … \right)^{n}; lines on a
  radical's baseline that hold its radicand or touch its expression (gap
  under 0.3 em) are one line; a glyph belongs to the last span of its font
  starting at or before it; characters under a radical on both sides of a
  bar inside it are a fraction radicand, the sign a line of its own that
  opens like a bracket and wraps the fraction in \sqrt{}; a Greek letter
  from a symbol font or italic, with an attached sign, coefficient, Δ or
  script, is a variable (a text-font upright Greek letter is Greek prose, a
  bare Ω the ohm, a bare Δ the change of what follows); a choice whose
  letters are all italic, symbol Greek or function names is one expression;
  a numeric stacked fraction on a row with an arrow and subscripts makes the
  row one mhchem equation with the fraction as coefficient; a line with
  three or more prose words outside its equation keeps the equation inline;
  glyphs in fonts other than the page's bulk font are checked against
  reviewed outlines (glyph-outlines.js), which replace their text on a match;
  a full-size ⦵ after ΔH, ΔG or E is the standard-state superscript.
- **Must not change:** Cambridge MCQ and written notation; IB Chemistry
  equations; figure labels inside figures (M25 Q20 n₂ = 4/3).
- **Scope checked (CLI, before/after diff of every block, visual checks of
  rendered pages):** both papers above; IB Physics SL 1A TZ2 May 2025
  (2a45b842…f54dbe0); IB Chemistry HL paper 1 TZ2 May 2024 (7c64c0a1…6882fc1);
  9702_s23_qp_12, 8780_w12_qp_1, 0654_m25_qp_22; written route: IB Physics 1B
  TZ1 May 2025 and 9702_s23_qp_21. Side effects seen: 9702_s23_qp_12 gains 60°,
  45°, θ, "area 4A" as a variable and \frac{I}{2\sqrt{2}}; IB Chemistry
  "ln k = ln A − …" gains − and =, "V / m³" keeps V italic; 8780, 0654 and
  9702 P2 unchanged. Also IB Chemistry HL paper 1 TZ1 November 2023 against
  main: arrows, minus signs, ΔH and ΔS, "I−II" choices and the ½ row gained;
  no regressions seen. Brackets: IB Physics HL paper 1 November 2012 has no
  pieces left over; the May 2019 HL papers fail the filename/cover check on
  main too, so they were not checked.
- **Change:** `glyph-names.js` (symbolEncoding, symbolMtGlyphText,
  symbolLatin, symbolPrivate), `glyph-identity.js` (symbolFonts),
  `unicode-defaults.js`, `mupdf-evidence.js` (advance matching),
  `typography.js` (splitSteppedSpans), `radicals.js` (filled outlines,
  radicandOf, placeSign), `mcq-layout.js`, `mcq-math.js`, `scripts.js`,
  `quantities.js`; glyphs 14, page_text 13, mcq_layout 31, mcq_notation 25,
  written_notation 19.
- **Remaining:** the two ChemTimes ⦵ outline entries await the owner's
  confirmation (glyph-outlines.js). A fraction coefficient and its variable are two formulas
  ("$\frac{2}{3}$ $\lambda$"); a lone italic letter beside a fraction ("⅙ b")
  stays text. "What are λ/d and λ/b?" stays two
  blocks.
- **Not verified:** the PDF.js provider; other boards' Symbol subsets;
  brackets around anything but a stacked fraction (the older
  `fencedFractions` still handles numeric fractions in the "Symbol" font).

### 9231 MathMagic maths glyphs: named fonts and the merged AllAndNone font

- **Status:** fixed, awaiting review (branch `maths-identity`); glyph readings
  await the owner's confirmation
- **Category and first failing stage:** glyph identity (page text); written
  displays
- **Source:** Cambridge 9231 question papers. Census of 30 papers: 19 of the
  named-font era s19–s24 (9231_s20_qp_13, s22_qp_13, s24_qp_23, w21_qp_11,
  w23_qp_12, …) and 11 of the merged-font era (9231_w24_qp_11/12/13/21/22,
  s25_qp_11/12/13/21/22/24).
- **Symptoms and causes:**
  - MathMagic fonts print their symbols as Latin codes, and nothing looked them
    up because the text was printable: "has roots a, b, c" for α, β, γ;
    "0 G i G r" for 0 ⩽ θ ⩽ π; "k ! 1" for k ≠ 1; "/" for ∑; "y" for ∫; "`"
    and "j" for big brackets; "f" for "…"; "3" for ∞.
  - In w24 and s25 papers the distributor merged every font into one Type0
    "AllAndNone" font: no font names, and the maths shares the bulk font, so
    the "stray from the bulk font" check never saw it.
  - Once θ and the brackets decoded, the display reader rejected 9231_s22_qp_13
    Q6(a) r² = 2a/(2 + sin 2θ) (its character class held only Δ and δ), and
    accepted 9231_w24_qp_13 Q2 as `x)=P()x(1+x)`: "( )" and the "x" of Pₙ(x)
    are separate lines, read one by one and joined in box order. Main already
    published `y=f()x.` for "y = f(x)." in 9231_s25_qp_24 the same way.
- **Rules:**
  - unicode-defaults.js maps the MathMagic (font, code) pairs confirmed on
    rendered sheets: MMGreekItalic a b c d i m n P z, MMGreek r, MMRelation
    G H . /, MMNegate !, MMBinary #, MMArrow ", MMExtra 1 2, MMVariable / y,
    MMEtc 3 f, MMVariableA bracket sizes and *. unicode.js looks a font up
    without its subset prefix or ",Italic" suffix.
  - mupdf-evidence.js: a font that draws one character with several glyphs is
    merged; every glyph of it is checked against reviewed outlines.
  - glyph-outlines.js: 53 shapes: 51 found under one (font, code) only in the
    named era (no shape had two readings), plus δ and ⩾ confirmed in the merged
    era. Font versions differ (s20 and s24 shapes), so a symbol may have two.
  - written-display.js: a display may hold Greek (converted by greekLatex); a
    row whose pieces overlap is refused.
- **Checked:** before/after CLI extraction against main. Changed only in 9231:
  s20_qp_13, s22_qp_13, s24_qp_23, s25_qp_24, w24_qp_13 (Greek, relations, ∑,
  ∫, …, brackets; Q6(a) `r=\frac{2a}{2+sin2\theta}.`; `y=f()x.` now fragments).
  Unchanged: 9231_s18_qp_12, 8780_w17_qp_3, 8680_s25_qp_22 (Arabic, merged
  AllAndNone fonts), 9702_s23_qp_12, 8780_w12_qp_1, 0654_m25_qp_22, IB Physics
  1A TZ1/TZ2 May 2025, Physics 1 November 2024 and November 2012, IB Chemistry
  1 TZ2 May 2024 and TZ1 November 2023. Extraction time +3–4% on w24/s25.
- **Remaining:** scripts on their own lines, prose around a formula and pieces
  set around others (roadmap E5 step 2); radicals, |x| and limits (step 3).

### 9231 maths rows: scripts, prose and labels around formulas

- **Status:** fixed, awaiting review (branch `maths-rows`)
- **Category and first failing stage:** written displays (written-display.js)
- **Source:** Cambridge 9231_s20_qp_13, s22_qp_13, s24_qp_23, s25_qp_24,
  w24_qp_13; 9231_s18_qp_12 Q5 for sums in prose.
- **Symptoms and causes:**
  - A display row was taken only when all of a line was maths, so a formula
    inside a sentence ("Sketch the curve with equation y = (x + 1)/(x − 1).",
    s22_qp_13 Q1(a)) fell apart into "y", "=", a figure and loose digits.
  - Scripts that MuPDF sets as their own lines (the outer ² of
    (x² + y²)², w24_qp_13) never joined their host.
  - One MuPDF line can hold glyphs of two rows (a numerator's "+" and the
    sentence's full stop, a ∑ and its lower limit).
  - Lines that start with a label ("(a) Show that …") never reached the
    display reader.
  - Rows missing a piece still read: on main, matrices `A=0` and `B=-1`,
    `S=\pi` without its ∫, `+by+cz=d`, `M=(`, and a ∑ row as `=\frac{1}{3}`.
  - sin, tanh, ln were read as italic letter products.
- **Rules:** written-display.js splits a line into runs at a baseline step
  (0.4 em, similar sizes) or at a 1.8× size change; joins small raised or
  lowered pieces to the piece on their left; splits a row's prose words from
  its formula (short English words, words of three letters or more that are
  not function names nor all italic) and keeps the formula as a span; reads
  several formulas in one row; strips a line's question or part label and
  puts it back in front of the text (written-layout.js `labelOf`); writes
  function names upright (scripts.js `mathFunctions`). A row is refused when
  unread ink lies beside it (a full-size line a line-space above excepted), or
  when its formula starts or ends on an operator.
- **Checked:** before/after CLI extraction against main 645c753. Changed only
  in 9231: s20_qp_13, s22_qp_13, s24_qp_23, s25_qp_24, w24_qp_13 and one line
  of s18_qp_12 Q5(a) ("Use the standard result for ∑ r² …", one block where
  there were two). Pages compared for λ² − 5λ + 4 = 0 (s22_qp_13 Q7), the two
  lines of s20_qp_13 (r = −5j + λ(5i + 2k) and r = 4i + 2j − 2k + μ(j + k))
  and the ∑ row of w24_qp_13. Unchanged: 8780_w17_qp_3, 8680_s25_qp_22,
  9702_s23_qp_12, 8780_w12_qp_1, 0654_m25_qp_22, IB Physics 1A TZ1/TZ2 May
  2025, Physics 1 November 2024 and November 2012, IB Chemistry 1 TZ2 May 2024
  and TZ1 November 2023.
- **Remaining:** pieces set around others are still refused (`y = f(x).`,
  s25_qp_24; Pₙ(x), w24_qp_13); `y = te^t.` (s25_qp_24) is blocked by its
  mixed neighbour line; modulus fractions drawn with bars (s22_qp_13 Q1(b))
  wait for step 3.

### IB right-to-left question number set as one run

- **Status:** fixed (ib_written_layout 21 → 22)
- **Category and first failing stage:** segmentation; IB pre-pass (question roots)
- **Source:** IB May 2015 Hebrew, Persian, Urdu A Literature P1 and P2 (HL, SL),
  Kurdish A Literature P1 and P2 SL, Arabic ab initio P1 question booklet and
  P2 SL; Arabic A Language and literature P2 HL and SL (same cause, not yet in
  the register). Attention register snapshot 7dc6d5f28da7: "No written questions
  found."
- **Symptom:** no question opened. The number is one run with its full stop first,
  ".1", alone at the right text edge (544–553 pt; Kurdish P2 540–549 pt). The
  right-to-left pre-pass of Session 21 (benchmark/ib-development.md) joins only a
  "." and separate digit runs. The covers' choice instructions ("Answer one essay
  question only.", "Write a literary commentary on one passage only.") and their
  maximum, set after a symbol-font bullet (U+F09F) and a tab, were not read, so the
  questions had no marks.
- **General rule:** ".N" alone within 12 pt of the right text edge is question N,
  placed at the mirrored margin. A cover instruction is read without its bullet.
  "Answer one essay question (only)" and "Write a(n) (guided) (literary)
  analysis/commentary on one passage/text only" offer a choice, so each question
  takes the paper's maximum.
- **Change:** `pageLines` (mirrored numbers), `instruction`, `paperMaximum` and
  `offersChoice` in `boards/ib/written.js`.
- **Scope checked:** CLI on all 16 register papers: Literature P1 2 questions of
  20, P2 12–15 questions of 25, Arabic ab initio P1 40 questions of 1, P2 5 tasks.
  Control set of 40 papers (IB May 2015 and May 2025, Cambridge right-to-left and
  essay papers) against attention-night 6f47180: question/part labels unchanged;
  5 May 2015 Language A papers gained their marks (20 per text, 25 per essay).
- **Not verified:** PDF.js adapter; browser intake. Part labels in Hebrew or
  Arabic letters ("(א)", "(ب)", "(۱)") stay text; Urdu text is still unmapped
  Nastaliq (see Right-to-left papers above); Arabic ab initio P2's section marks
  (7 and 18) are not given to its tasks.

### IB text headings that number the questions

- **Status:** fixed (ib_written_layout 21 → 22)
- **Category and first failing stage:** segmentation; IB pre-pass and written
  layout (question roots)
- **Source:** IB May 2015 Language A: language and literature P1 SL in Indonesian,
  Russian, Norwegian, Japanese and Arabic; Japanese A Literature P1 HL. Also,
  not yet in the register: Italian and Chinese SL, Latin P1 HL and SL (with
  Spanish). Attention register snapshot 7dc6d5f28da7: "No written questions
  found."
- **Symptom:** no question opened. Each text is headed by a word and its number,
  bold and alone at the text edge ("Teks 1", "Текст 1", "Tekst 1", "テキスト 1",
  "Testo 1", "第1 篇", Latin "Text 1"; Arabic "النص األول", "the first text", at the
  right edge), where Literature P1 prints "1.". Japanese A Literature P1 HL
  prints "1." and "2." 1.5–3.4 pt left of the text edge, outside the question
  margin, and its kana came one per line.
- **General rule:** a bold word and a number (or 第N篇; النص with an ordinal at the
  right edge) alone on its row at the text edge numbers a question. The shared
  layout opens it as question N while every question so far opened by such a
  heading; the heading stays the question's text, so "Figure 1" after numbered
  questions is unchanged. "Each text is worth [N marks]" ("Cada texto vale") is a
  mark statement. A "1." up to 4 pt left of the edge is placed at the margin.
  Kana touching on one row join like Han.
- **Change:** `textNumber`, `hanEnd`/`hanStart` and number placement in
  `boards/ib/written.js`; `textNumber`/`headed` in `written-layout.js`.
- **Scope checked:** CLI: the 6 register papers give 2 questions of 20 each;
  Latin P1 2 texts of 175 (HL) and 105 (SL). A scan of IB 2010, 2015 and 2025
  question papers (2,484 files) for such headings found them only in Language A
  (and A2 2010) Paper 1 and Latin P1, none in 2025; otherwise "Figure 1" and
  "Figura 1" in Economics P2/P3 2010, after numbered questions, and "Part 2" in
  the English ab initio P1 text booklet 2015.
  Control set as above: Japanese B 2015 and 2025 booklets keep their questions
  and marks, their kana now joined into lines.
- **Not verified:** PDF.js adapter; browser intake; A2 2010 papers (they fail
  identification). Text set vertically (Japanese L&L P1 SL text 2) is still read
  row by row, one character a line.

### IB paper that is one unnumbered task

- **Status:** fixed (ib_written_layout 21 → 22)
- **Category and first failing stage:** segmentation; written layout (no question
  root anywhere)
- **Source:** IB Philosophy P3 HL 2010–2015 (English, Spanish, French: 10 papers),
  Classical Greek P1 HL and SL May 2015. Attention register snapshot
  7dc6d5f28da7: "No written questions found."
- **Symptom:** no question opened. Philosophy P3 before 2016 is an unseen text and
  one response ("Your response is worth [30 marks]."); Classical Greek P1 is one
  translation in a box ([140 marks] HL, [70] SL). Neither prints a question
  number or part label. The cover is not a front page (no licence page; imprint
  at the foot).
- **General rule:** an IB paper in which no question opened, no part label stood
  at the part margin, the cover offers no choice, no source is withheld ("Content
  removed for copyright reasons") and the pages after the cover hold at least 200
  letters is read again as one question, opened at the first line after the
  cover (the page with "Instructions to candidates"). It takes the paper's
  maximum, else "Your response is worth [N marks]" (and translations); the run
  records "The paper prints no question number; its body was read as one
  question". Passage line numbers at the question margin (5, 10, 15) open nothing
  and do not count.
- **Change:** `unnumbered`/`numbered` in `written-layout.js`; second reading,
  `taskMark`, `bodyLetters`, `removedContent` and `choice` in `kernel.js`;
  `taskMarks`, `coverPage`, `removedContent` in `boards/ib/written.js`.
- **Scope checked:** CLI: all 12 register papers give one question (30; 140 and
  70). Pashto A1 2010 (text as images) and Psychology P3 M12 (questions removed
  for copyright) still find no questions; Philosophy P3 TZ3 HL M25 ("(a)", "(b)")
  unchanged. Control set as above.
- **Not verified:** PDF.js adapter; browser intake. A paper whose numbers the
  layout misses entirely and that meets every condition would also be read as
  one question. Of the 37 register papers, the 33 May 2015 Group 1–2 papers that
  found no questions (Latin, Italian, Chinese and Arabic included) and the 40
  control papers, only the 12 above are read so.

### IB Language A1 and A2 question papers (2010–2012)

- **Status:** fixed, awaiting review (branch `attention-a1`, ib_metadata 16,
  ib_written_layout 28; 26 and 27 are other branches'); the families under Open fail
  with their reason
- **Category and first failing stage:** identification; IB pre-pass and written
  layout (question roots, headings); text fidelity
- **Source:** all 1,063 `*_A1_*` and `*_A2_*` question papers of May 2010 to
  November 2012 in the old archive; 264 markschemes waited for them.
- **Symptoms and causes:**
  - A1 and A2 question papers were held unverified. Without the hold, 166 papers
    of 23 languages still failed: their reference has the language's library code
    ("M12/1/A1CRO/HP1/SCR", "A2PIL/HP1/TGL", "A1MGR/HP1/GRE").
  - A2 Paper 1 has one task per section, "Analyse and compare the following two
    texts.", but "Text 1" to "Text 4" opened four questions and the task was lost.
  - Paper 2 genre headings of several words ("Prose: The Novel and Short Story")
    closed the question before them.
  - A notes list set full size, "3\t Hugo Claus: auteur", opened a question.
  - "10. 请通过…" (a space, no tab) and "一、 怎样…" opened none; "Chinese A1 –
    Traditional version" was read on into the last question.
  - Many papers print other scripts as images, or in fonts that map their glyphs to
    Latin letters (Hindi "kivata maoM p`yau@t"): status succeeded, wrong text.
- **General rules (A1 and A2 papers only, by the printed subject name):**
  - The reference is the subject's own when its group is the printed one and the
    filename's subject is the printed subject. A disagreeing filename fails.
  - A2 P1: the centred section headings number the two questions (1 and 2); the
    texts and the task are their content. "Choose either Section A or Section B.
    Write one comparative commentary." is a choice, so each takes the maximum.
  - A heading bold throughout, alone at the text edge over a question number introduces that
    question (in Korean papers also when not bold).
  - A question number carries a full stop, so a bare number at the edge is text.
    There are no parts: "(1)" at the edge is text.
  - Outlines drawn over a heading's own text are not a figure.
  - `languageFault` fails a paper, with the reason, whose text is images, is under
    90% in the language's script, has over 0.5% unmapped characters, is in a script
    not checked (Arabic, Devanagari, Thai, Lao, Tamil, Thaana…) or is vertical; that
    has a withheld passage; that gives other than two questions (P1) or fewer than
    five (P2), or leaves the next number unread; or that places under 95% of the text
    from question 1 on.
- **Must not change:** every other IB paper and Cambridge.
- **Change:** `identifyIbDocument`; `ibRoute` (subject and paper on the route);
  `versionPage`, `languagePaper`, `readLanguageText`, `tracedText`,
  `languageFault`, `comparedSection`, `genreHeading`, `offersChoice` and `pageLines`
  in `boards/ib/written.js`; `kernel.js`; `line.bare` and `textNumber` before the
  centred section in `written-layout.js`.
- **Scope checked:** CLI extraction of all 1,063 papers: 798 succeed. A1 P1 gives 2
  questions, A2 P1 2, A1 P2 5, 12, 14 or 16 and A2 P2 10, without gaps, each with the
  cover's maximum where it prints one (2012: 25 or 30; 2010–2011 covers print none).
  In every success the words of the PDF's own text layer from question 1 on were
  looked up in the extraction (Chinese and Japanese: the ends of each line): 310 of
  302,808 are absent, mostly furigana, page counts and small "© …" credit lines. Some
  30 papers were compared with the rendered page; that found the last line of the
  instruction in question 1 of 29 five-question papers (one bold word), now fixed.
  Paper 2 was extracted again after that fix, Paper 1 was not (the rule is not used
  there). All 264 markschemes have a question paper with the same subject, session,
  paper and zone; 236 of those papers are read. 60 controls are identical before and
  after: 43 IB (Language A 2013–2025, Latin P1, Classical Greek, Chinese B, French B,
  Economics) and 17 Cambridge files, of which 10 question papers extract (written and
  multiple choice) and 7 (markschemes, a report, 0544 P2) fail alike both ways.
- **Not verified:** PDF.js adapter; browser intake; publication; linking in a bank.
- **Open:**
  - 265 papers fail with a reason: text as images 123; fonts without a character map 65
    (Hindi, Nepali, Punjabi, Georgian, Khmer, Burmese, Sinhalese, most Macedonian, some
    Mongolian and Amharic); unmapped characters 21 (Thai, Lao, Japanese P1 M10);
    unchecked scripts 22; vertical Japanese P1 8; withheld passages 8; Dzongkha
    (Tibetan digits) 6; Japanese at another margin or layout 4; Chinese A2 P1 SL M11
    (passage around two tables lost) 1; covers that contradict their file 7 (Arabic HL
    M11: the paper and markscheme files are swapped in the archive).
  - Small "© …" credit lines are sometimes absent (shared layout).
  - Arabic script was held for its reversed ligatures; since ib_written_layout 30 its 16
    papers are read (see "Ligatures in right-to-left text read backwards").
  - Genre headings of Literature P2: see "IB Literature P2: genre headings".
  - Furigana is not kept. Passages with line numbers are two-column tables, as in
    Language A.

### IB glossary notes read as questions

- **Status:** fixed, awaiting review (branch `attention-latin`, ib_written_layout
  23 → 24)
- **Category and first failing stage:** segmentation; IB pre-pass (footnote
  markers)
- **Source:** IB Latin P1 HL and SL, November 2012 to November 2014, English and
  Spanish (14 papers; attention register snapshot 7dc6d5f28da7).
- **Symptom:** status succeeded, wrong tree. "Text 1" and "Text 2" head the
  texts and open questions 1 and 2 (ib_written_layout 22), but in 9 of the 14
  papers glossary notes under a passage ("2 Martius, a, um: Martial, …") opened
  questions, up to 6 in all; when one came before "Text 2", that heading no
  longer opened its question (N12 HL and SL, N14 HL).
- **Cause:** a footnote figure was recognized only when its note was on the same
  evidence line and the figure was at most 0.7 of the note's height. Here the
  figure is a line of its own, tabbed to its note, and from 2013 is 0.78 of its
  height. May 2015 sets figure and note on one line at 0.58, so it read right.
- **General rule:** a one- or two-digit figure at the text edge is a footnote
  marker when it is at most 0.85 of the size of the text beside it (on its line,
  or the nearest line on its row) and its baseline is raised by at least 0.2 of
  that size. A question number is full size and on the baseline.
- **Must not change:** small raised numbers away from the text edge (nuclides,
  exponents); the 0.7 height rule for figures on their note's line.
- **Change:** `footnoteMarker` in `boards/ib/written.js`.
- **Scope checked:** CLI: all 14 papers give questions 1 and 2, each [175] (HL)
  or [105] (SL), with the passage, glossary and printed translation in the
  question. 56 controls have the same status, question tree, marks and block text
  before and after (Latin P1 2015, 2016 and 2025, Classical Greek P1, Language A
  P1, Global politics P1, sciences, 4 Cambridge); 7 of them fail identification
  both ways and so test nothing.
- **Not verified:** the PDF.js adapter and the browser intake; publication into a
  library.
- **Open:**
  - The box "Please do not write on this page" on blank closing pages is kept as
    a figure of the last question (3 in each of these papers; also Latin P1
    2015–2016, Classical Greek P1 2015, Physics P3 HL 2012 and 2015).

### IB passages above their questions (Latin and Classical Greek P2)

- **Status:** fixed, awaiting review (branch `attention-latin2`, ib_written_layout
  24 → 25, ib_metadata 12 → 13); M25 layout and 2019–2020 covers open
- **Category and first failing stage:** segmentation and content ownership; IB
  pre-pass and written layout. Identification for Classical Greek.
- **Source:** IB Latin P2 HL and SL N15–N18 (English, Spanish), SL French M11;
  Classical Greek P1 and P2 M10–M14 and M16–M18; Latin P1 2016–2018. Found as
  controls, not in the register snapshot.
- **Symptoms:**
  - To 2015 every question is headed "Question 1.\tHorace Odes 3.24.25–54". None
    opened, so the first "(a)" opened one question holding all ten extracts
    (status succeeded, wrong tree).
  - From 2016 the passage stands above "1.", under "Option A: Vergil" and "Extract
    1". Each passage was read as the last part of the question before it, and
    the first was lost (status succeeded, wrong content).
  - Marks printed "[3 marks]" or "[3 points]" (to 2014) stayed in the text.
  - Latin P1 from 2016 ("Translate one text in the box provided.") had no marks.
  - Classical Greek covers to 2018 failed "The filename and cover do not match.":
    the reference says GREEK (M12/2/GREEK/HP1), the name gives CLASSICALGREEK.
- **General rules:**
  - A bold "Question N." ("Pregunta", "Frage") at the text edge, with or without
    a title, numbers question N under the rule for text headings.
  - A bold "Extract N", "Option X: …" or "Genre: …" at the text edge introduces the
    next question when that opens below it on the same page with no part label
    or mark between; heading and passage become that question's.
  - "[N marks]" alone, ending at the mark edge, is a mark of N.
  - "Translate one text" and "Traduzca un texto" offer a choice, so each text takes
    the paper's maximum.
  - A subject's reference code may differ from the code its name gives
    (`referenceCodes`).
- **Must not change:** Cambridge papers; option headings that open a section
  (science P3); a heading whose passage is followed by a part label or mark.
- **Change:** `textNumber`, `introduces`, `offersChoice`, unit marks in
  `boards/ib/written.js`; `introduces` in `written-layout.js`; `referenceCodes`,
  the check in `identifyIbDocument` and French "latin" in `ib-identification.js`.
- **Scope checked:** CLI: 14 Latin P2 (2011, N15, 2016–2018) and 16 Classical
  Greek P2 papers give 10 questions (15 for HL from 2016), each with its passage; part
  marks add up to 10 or 12 (HL) and 15 (SL) in every one. 18 Latin P1 2016–2018 give two
  texts of 180 or 90. 62 controls: 50 unchanged, 9 are the Latin papers above, 3
  older papers (Economics P3 M10, Geography P2 M11, English B P1 M13) only gain marks
  printed "[N marks]".
- **Not verified:** the PDF.js adapter and the browser intake; publication.
- **Open:**
  - Latin P2 from 2024 prints the passage on the page before its question; fixed in
    "IB Latin P2: the passage on the page before its question".
  - Section B of HL P2 from 2016 (questions 11–15): the cover's "[12 marks]" is not
    given to them.
  - Classical Greek M10 sets its Greek as images: kept as figures, not text.
  - Classical Greek P1 M10 and M11 print no maximum, so have no mark.

### IB Latin P2: the passage on the page before its question

- **Status:** fixed, awaiting review (branch `attention-text`, ib_written_layout 30 → 31)
- **Category and first failing stage:** content ownership; IB pre-pass and written layout
- **Source:** IB Latin P2 of 2024 and 2025, HL and SL, English and Spanish: all 10 papers.
  The papers of 2019–2023 print passage and question on one page and read right.
- **Symptom:** each passage was the end of the question before it (status succeeded,
  wrong content); the first was "Source material" of all eight questions. "Answer either part
  (a) or part (b)." and its two lines ended the question before the essay question.
- **General rule:** a bold centred "Option X" ("Opción X") on a page that has no
  question number, part label or mark below it, and that says the option continues on
  the following page, holds that page for the question that opens next. "Answer
  either part (a) or part (b)." introduces the question below it.
- **Must not change:** option headings above questions (science P3); Cambridge.
- **Change:** `holdsPage`, `introduction` in `boards/ib/written.js`; `heldPage` in
  `written-layout.js`.
- **Scope checked:** CLI: in all 10 papers the four passages are in questions 1, 3, 5 and
  7, with 8 questions and the same parts and marks. The 26 Latin P2 of 2019–2023 are
  identical, as are the controls named under the next entry.
- **Not verified:** the PDF.js adapter, the browser view of a question whose text starts
  a page earlier, publication.
- **Open:**
  - "Or" and the repeated number ("2") end part (a) of an essay question.
  - Latin P2 SL Spanish M21 gives 5 of 10 questions, before and after (status succeeded).

### IB Literature P2: genre headings

- **Status:** fixed to 2015 (branch `attention-text`, ib_written_layout 31 → 32) and for
  2016–2020 (branch `attention-busy`, 32 → 33), awaiting review
- **Category and first failing stage:** content ownership; IB pre-pass
- **Source:** IB Language A Literature P2, 2013–2015. Reported as "the last instruction line
  sits inside question 1" (as in A1 and A2, see above): **not confirmed**. In the 307 papers
  that are read (of 381) no instruction line is in question 1.
- **Symptom:** in 81 of the 307 a genre heading was the last line of the question before it:
  "Prose: novel and short story" (English), "Sachliteratur: …", "Нефикционална проза:
  …", and every heading in Arabic, Hebrew, Persian, Kurdish, Hindi, Marathi and Thai, where
  the first heading was lost as well. Persian 2013–2014 gave 9 of 12 questions.
- **General rule:** the genre-heading rule of A1 and A2 Paper 2 applies: bold throughout,
  alone at the text edge, directly over a question number; also over two lines. In a
  right-to-left paper "10. \t…" on one line at the right edge opens question 10.
- **Change:** `genrePaper`, `genreHeading`, `easternNumber` in `boards/ib/written.js`;
  the argument in `kernel.js`.
- **Scope checked:** CLI, all 381 papers before and after: 91 change, and a listing of what
  moved shows headings only (with their outline figures in Korean and Sinhalese);
  4 Persian papers also gain questions 10–12. Controls identical
  with both entries applied: 155 Literature P2 of 2016–2025, 29 other IB papers (3 Japanese
  fail both ways), 10 Cambridge papers (9084, 9231).
- **2016–2020:** the owner extended the heading rule on 23 December 2026. CLI, all 659
  papers before and after: 528 are read and 131 fail, the same ones. 147 change: 302
  headings move from the end of a question to the next one, and 68 papers gain the heading
  over question 1, which was lost. No text is lost; questions, parts and marks are the
  same. Seven agree with the rendered page (English, German, Arabic, Ukrainian and
  Somali, Korean, Persian). Identical: 36 papers of 2021–2025, 43 of 2013–2015 and 6
  Cambridge papers. The "10. \t…" numbering of later years: see the next entry.
- **Not verified:** the PDF.js adapter, browser intake, publication; rendered pages for
  2013–2015 (the check compared stored text with line positions).
- **Open:**
  - Tamil M14: a heading set in several fragments ("…கற்பனை" + "யில்லாத கதை").
  - Sinhalese M15: the end of a question over the next number is not separated.
  - Korean: outlines drawn over a heading are kept as a figure of its question.

### IB Language A right to left: question numbers in the right margin

- **Status:** fixed, awaiting review (branch `attention-hebrew`, ib_written_layout 33 → 35;
  34 is a parallel change)
- **Category and first failing stage:** segmentation; IB pre-pass
- **Source:** IB Language A Literature, and Language and literature, P2 in Hebrew, Arabic and
  Kurdish, May 2016 to May 2019; Urdu Literature P2 May 2024.
- **Symptom:** nine papers succeeded with one to three questions holding the whole paper:
  Hebrew Literature M16 and M17, Arabic Literature M18, Arabic Language and literature M17
  and M18 SL. Hebrew M18 and M19 and Kurdish SL M18 found no questions.
- **Cause:** the number and its text are one line, in either order: "3\t.הירהורים …",
  "4.قارن …", "1.\t کۆمێدی …". Only a number on a line of its own opened a question.
- **General rule:** in these papers a line at the right edge opens a question when its
  number and full stop are pieces of their own, 5 pt or more to the right of the text
  (`rightNumber`). A Paper 2 with fewer than four questions, or with a printed number that
  opened none, fails: "The paper's questions were not all found (N read)."
  (`rightToLeftFault`).
- **Change:** `rightToLeftPaper`, `rightNumber`, `rightToLeftFault` in
  `boards/ib/written.js`; the calls in `kernel.js`. The year limit on "10. \t…" is gone.
- **Scope checked:** CLI, all 168 P1 and P2 papers of both subjects in Arabic, Hebrew, Persian,
  Kurdish, Urdu, Pashto and Dhivehi, 2013–2025, before and after: 16 change. 14 now give all
  their questions (Hebrew and Arabic Literature 15, Kurdish 12, Arabic Language and
  literature 6); the pages of eight of them were looked at, five in full. Urdu M24
  (2 copies) succeeded with one of four questions and now fails. 15 controls identical.
- **Not verified:** the PDF.js adapter, browser intake, publication.
- **Open:**
  - Urdu Literature P2 M25 succeeds with its four questions, but the text is garbled (Nastaliq
    font, 51 of 479 characters without a character map), as before.
  - Kurdish M18: the genre headings are not bold in the file, so they stay on the question
    before, or as a figure of it; the first is lost.

### IB covers of 2019 and 2020 behind a new licence page

- **Status:** fixed, awaiting review (branch `attention-2019`, ib_metadata 14 → 15,
  ib_written_layout 25 → 26, ib_mcq_layout 3 → 4)
- **Category and first failing stage:** identification; then segmentation and
  content ownership in the papers it opens
- **Source:** IB May 2019, November 2019 and November 2020: 1,281 papers in the old
  archive that are not markschemes.
- **Symptoms and causes:**
  - The licence page names no copyright holder ("No part of this product may be
    reproduced … without written permission from the IB."), so the cover on page 2
    was not read. As the page was not a front page either, its text would have
    entered papers read as one question (Philosophy P3, Classical Greek P1).
  - 25 papers of N20 centre the A4 page on a 642 × 889 pt page. The multiple-choice
    reader kept the A4 margins: Physics P1 Spanish gave 3 of 40 questions with
    status succeeded (HL) or none (SL). In written papers the header line
    ("– 3 –", "8820 – 2839") entered the questions.
  - "Chinese A: language and literature – Traditional version" was not seen as the
    title page of the second script; the whole second version joined the last
    question (Chinese A and B, Mandarin ab initio, to 2021).
  - "10. 吃牛排……" (number bold, a space, no tab) opened no question: Mandarin ab
    initio P2 N20 gave 9 of 36.
  - Pages of text before question 1 were dropped without a sign: Psychology P3,
    Global politics P1, Anthropology P1 (every year; Anthropology P1 N20 lost only
    the page after its Section A heading).
  - "[Maximum mark:  6]" with two spaces gave no mark (Mathematics P1 N20 Q5).
  - "Año" over a table's 1, 2, 3 was read as a title over the next question, and
    the rest of the question, with its "[20]", lost its mark (Business P1 HL N19).
  - "Choose either question 1 or question 2." (Language A HL P1) gave no marks.
  - "(Option A continued)", "End of Option A" and translations stayed in the text.
- **General rules:**
  - The new licence wording is a licence page, and a front page of the paper.
  - On a page wider than A4 the multiple-choice margins, and the written header
    and footer bands, move with the centred text block.
  - A multiple-choice paper with under half the questions its cover counts fails:
    "Only 3 of 40 multiple-choice questions were found."
  - A script title page may name the subject before a dash.
  - A page or more of text (200 letters) before question 1 becomes the section
    "Source material" of its questions; a section's text may run on to the next page.
    A diagnostic says that its layout and figures are not stored.
  - A title introduces a question only if that question's number is still to come.
- **Must not change:** Cambridge papers: the shared hooks (`sourceText`, the page
  offset) act only for a board that asks. So does the under-half guard.
- **Change:** `isIbLicencePage` in `ib-identification.js`; `frontPage`,
  `versionPage`, `optionNote`, `questionMaximum`, `offersChoice`, `pageLines` in
  `boards/ib/written.js`; `questionMarkers` in `boards/ib/mcq.js`; `openSources`
  and `page` in `written-layout.js`; `kernel.js`; the guard in `records.js`.
- **Scope checked:** covers of all 1,281 files: 999 verify as question papers, 65 as
  resources, 5 as pre-release material. CLI extract of 141 of them, every subject
  group but The arts (138 succeed, 2 fail identification, 1 finds no questions):
  question numbers, part labels and marks counted independently from the raw
  PDF text; text coverage compared line by line for the first 69; a few pages
  rendered. All differences but those under Open were explained (printed once for
  the paper, right to left, gap labels). 32 controls (28 IB 2010–2018 and
  2021–2025, 4 Cambridge): 23 unchanged. Changed as intended: 5 gain Source
  material; Mandarin M21 loses its second script; Computer science P2 and Sports
  science P3 M15 lose option notes, and the latter gains questions 13–16 of Option
  D, missing before. One control fails identification both ways.
- **Not verified:** the PDF.js adapter and the browser intake; publication; how the
  section Source material looks in the browser; the other papers of these sessions.
- **Open:**
  - Text and figures shared by several multiple-choice questions ("Questions 13 and
    14 are about …", Chemistry P1 SL N19; the case study of questions 27–30, Design
    technology P1 SL M19) are not stored with any of them. Multiple-choice papers
    of other years go through the same reader.
  - ITGS P2 question booklet N20: "Criterion D — … [8]" prints the mark above its
    question; each mark goes to the question before (status succeeded, wrong marks).
  - French A language and literature P1 HL N20: question 1 is withheld, number
    included, so question 2 does not open; the paper fails.
  - Spanish B P1 SL N19: marks add to 41 of 45; French ab initio P1 N19: 39 of 40.
  - Multiple-choice options that are nested fractions read as loose digits.
  - 122 question papers still fail on their subject code or name (Mathematics,
    Mathematical studies, ITGS, Japanese, Malay and others).
  - The regional History P3 booklets of one session share one identity (24 files).

### IB History by route (2010–2016): booklets that share one identity

- **Status:** open; needs an owner decision on identity
- **Category and first failing stage:** identification
- **Source:** History route 1 and route 2 P1 May 2013; 305 files in the old
  archive are named by route (P1–P3).
- **Cause:** the cover prints "ROUTE 1" between "HISTORY" and the level, so the name
  read is "ROUTE 1". Route 1's code is HISTI and route 2's HISTX. Route 2 P1 is three
  booklets of one session, level and paper, told apart only by title and by S1, S2, S3
  in the reference; P3 has AF, AO, EM and AM.
- **Why not fixed:** a paper's identity has no field for the booklet, so the three
  would share one entry.

### IB scans with a poor OCR text layer (Biology Spanish M15)

- **Status:** open
- **Category and first failing stage:** identification (source text)
- **Source:** Biology P1–P3, HL and SL, Spanish, May 2015 (6 files).
- **Cause:** checked on P2 HL: the text is an OCR layer ("Nivel super¡or",
  "M 1 5 I 4 I BIOLO/H P 2/S PA"), wrong in the figures too ("c¡E", "6q"). The other five
  fail with the same message; their text was not read.
- **Next:** OCR or a clean source; loosening the cover rules would publish
  misread text.

### IB papers to 2015: covers with answer boxes, lettered questions

- **Status:** fixed, awaiting review (branch `attention-ident`); French B N13
  open; Latin P1: see "IB glossary notes read as questions"
- **Category and first failing stage:** identification (`ib_metadata`); IB written
  layout (question roots)
- **Source:** IB question papers May 2010–May 2015 from the old archive
  (`import/IB PAST PAPERS - YEAR/<year>/…`): 163 entries of attention register
  snapshot 7dc6d5f28da7, "The filename and cover do not match." Biology,
  Chemistry, Physics, Design technology, ESS and SEHS P1–P3, Latin P1, Economics
  P3, Geography P1, World religions P1, Psychology P1 SL (French, Spanish),
  Estonian and Macedonian A literature P1, French B P1; English, Spanish, French
  and German.
- **Symptoms and causes:**
  - Covers with answer boxes print the box label between the subject and the
    level, and the boxes' digits between the level and the paper: "CHEMISTRY /
    Candidate session number / HIGHER LEVEL / 0 / 0 / PAPER 2" (also "Número de
    convocatoria del alumno", "Numéro de session du candidat", "Prüfungsnummer des
    Kandidaten"). The subject was read only from directly above the level and the
    paper from directly below it, so neither was found (157 files).
  - Language A and B covers print a reference whose code is the group and the
    language and whose language field repeats it (`M13/1/AXEST/HP1/EST`,
    `N13/2/ABFRE/HP1/FRE`): it was compared with the subject's name code and read
    as a non-English document (4 files).
  - A translation printing `TZ0` while the archive names a zone (Psychology P1 SL
    French and Spanish M10) failed the time-zone check. Its questions are the
    English TZ2 paper's (TZ2, not TZ1, markscheme; likewise Chemistry P1 SL Spanish
    M14 against the English TZ1/TZ2 papers) (2 files).
  - Once identified, Paper 3 option booklets and Physics P2 to May 2013 label
    questions by option or section: "A1." under "Option A — Modern analytical
    chemistry", "B1." under "SECTION B". Only numbered questions opened, so the
    first "(a)" opened one question 1 holding every option (status succeeded,
    wrong tree). From November 2013 the questions are numbered 1, 2, 3… across
    options and read as before.
- **General rules:**
  - Answer-box labels and single-digit lines are not cover heading lines.
  - A reference whose subject code ends in its language code, when the printed
    subject name begins with those three letters, belongs to that language subject:
    its language is the subject's own and its code is not compared with the name code.
  - A translation printing `TZ0` takes the filename's zone (variant evidence
    `filename`); an English cover keeps the check.
  - A subject name printed in capitals is stored as later covers print it
    ("Latin", "Estonian A: literature"); codes are unchanged.
  - For a board that asks for it (IB), a question labelled with its section's
    letter and a higher number opens within that section (a question withheld
    from the archive copy, "Content removed for copyright reasons" for Biology HL
    P3 M12 F1, is passed over, not merged); an option heading of
    any letter may open the first section; "SECCIÓN A" and "Sección a" read as
    Section A; a titled heading's word may have up to 18 letters
    ("Wahlpflichtbereich D — Evolution").
- **Must not change:** Cambridge papers (lettered labels are read only for the IB
  board); IB 2021–2025 papers and markschemes; legacy papers numbered 1, 2, 3.
- **Scope checked:** CLI `inspect` and `extract` on all 163 register files: all
  identify as verified question papers with the filename's subject, level, paper,
  zone and language; 159 extract (option booklets give per-option totals, e.g.
  Chemistry HL P3 M11 A1–G5 = 175, Biology HL P3 D1–H3 = 100, Physics HL P3 E1–J5
  = 180), 4 fail (below). Controls, before/after: identification of 40 files
  (IB 2011–2015 papers and markschemes, IB 2021–2025, 4 Cambridge) changed only
  for legacy language papers (Dutch B, Italian B, French ab initio, Bemba A,
  German B text booklet now verified: same cause) and Chemistry P1 SL Spanish M14
  (TZ0 translation); question trees of 23 control papers unchanged (see the
  attention ledger record for the list). Several subjects, one board.
- **Change:** `parseIbCover` and `identifyIbDocument` in `ib-identification.js`
  (`ib_metadata` 11 → 12); `letteredQuestions` in `boards/ib/written.js`, read by
  `WrittenLayout` (`written-layout.js`, passed by `kernel.js`); translated section
  and titled-heading patterns in `boards/ib/written.js` (`ib_written_layout`
  21 → 23; 22 is taken by branch `attention-noq`, which edits the same
  question-opening lines of `written-layout.js` and `kernel.js`). `written_layout` is not bumped: Cambridge output is unchanged.
- **Not verified:** the PDF.js adapter and the browser intake; publication into a
  library; legacy markschemes (they print "MARKSCHEME" in capitals and are read as
  question papers, unverified; none was in this set).
- **Open:**
  - French B N13 P1 question booklets: inner pages are full-page images (OCR).
  - Physics P2 Section B questions "in two parts": see "IB Physics P2 questions in
    two parts".

### IB markschemes to 2015: read as question papers, running-text science schemes

- **Status:** fixed, awaiting review (branch `attention-schemes`); Physics P2 two-part
  questions, right-to-left P1 schemes and the subjects below open
- **Category and first failing stage:** identification (`ib_metadata`); IB scheme
  layouts (`ib_markscheme_layout`, `ib_text_markscheme_layout`); saving and linking labels
- **Source:** `*_markscheme*.pdf`, May 2010–November 2015, in the old archive (2,294
  files; not in the attention register yet)
- **Symptoms and causes:**
  - Covers to 2014 print "MARKSCHEME" or "MARKING NOTES" in capitals; only the
    mixed-case heading was known, so the file was a question paper and its filename
    disagreed ("The filename and cover do not match.").
  - Language covers print the name over one to four lines in three languages ("CHINESE
    / CHINOIS / CHINO A: | LITERATURE / LITTÉRATURE / | LITERATURA"). Only the first
    line was read: 2015–16 English and Icelandic A literature were verified as "ENGLISH"
    and "ICELANDIC", keys no question paper has.
  - Science schemes printed no table before Sports science M14 and up to N15 in the other
    sciences: numbered text, each mark at the right margin. The table reader found nothing.
  - Economics, Geography, Computer science and others print "[6 marks]"; no mark was read.
  - Language P1 schemes print a mark only where it is not one.
  - Questions lettered by section ("A1(a)") were dropped when saving, and could not link.
- **General rules:**
  - The heading is read in any case. A trilingual name is the first language's, with its
    A1/A2/A/B/ab initio and English subtitle. An unlisted name over two lines, between
    the date and the level, is joined. Japanese, Mandarin and Malay go by two codes
    (JAP/JPN, MAN/MND, MAL/MAY); a misprinted subject ("PORTUGESE") does not verify.
  - A markscheme whose reference names an option or region instead of XX
    (`M22/3/HISTX/HP3/ENG/TZ0/AM/M`) stays unverified: the paper key holds only "HP3".
  - A science scheme without tables is read as labelled text, with lettered questions.
    The last margin mark of a part is the part's ("[3 max]" … "[9]").
  - "One mark is allocated per question unless otherwise indicated" gives one mark to
    each unmarked question. Each text's printed total checks the sum; where they
    differ the assumed marks are withdrawn.
  - "B1. Part 1 … Part 2" restarts its labels: the question's answers were not given
    (superseded by the next entry).
  - A question total alone on its row, after parts with no margin mark (Latin P2), is
    not the last part's mark. A table row that reprints its label after a page break
    ("continued …") continues the part.
- **Must not change:** IB 2016–2025 markschemes; question papers; Cambridge.
- **Scope checked:** 275 files identified (247 verified); 155 of them reconstructed: 128
  give entries, 8 none, 19 stay unverified.
  Against the extracted question papers, 1,551 part marks agree in 50 schemes (sciences,
  Computer science, ESS, Economics, Geography, World religions, Global politics) and
  one differs (Sports science P3 SL N15 7(a), where the scheme prints 2). Of 26 language
  P1 schemes, 16 add up to every printed text total, 7 have a text whose marks are partly
  withdrawn (misprinted totals, or a writing task marked by bands) and 3 (Arabic, Hebrew)
  read nothing. 23 schemes were saved in an in-memory bank with their papers through
  `saveSchemeEntries` (all entries linked but 11, whose parts the paper lacks): answer keys `succeeded`, all others `needs_review`.
  Controls before/after: 110 markschemes of 2021–2025, unchanged (92 read, 18
  not verified before or after); identification of 212 files (IB 2010–2025, 12
  Cambridge) changed only for Icelandic A literature P1 M16.
- **Change:** `ib-identification.js` (`ib_metadata` 14; 13 is
  taken by branch `attention-night`); `boards/ib/markscheme.js`
  (`ib_markscheme_layout` 7); `boards/ib/maths-markscheme.js`
  (`ib_text_markscheme_layout` 8; Mathematics output unchanged, so not bumped);
  `kernel.js`; `labelPath` in `scheme-links.js`, used by `library-storage.js`.
- **Not verified:** the PDF.js adapter, browser intake, publication into a library file,
  and wording: the marks and labels were compared, the answer text only sampled.
  Formulas over several rows are kept as loose rows, as in the other IB schemes.
- **Open:**
  - Subjects whose cover name and reference code differ: Mathematics, Mathematical
    studies, Further mathematics, History (routes 1 and 2), Business and management,
    ITGS, Classical Greek (accepted on `attention-night`), Literature and performance, Music and small subjects. Their
    question papers do not verify either (about 460 schemes).
  - A1 and A2 question papers do not verify; A1 P1 would read glossary notes as
    questions (Italian A1 P1 SL M12), so only the schemes are identified.
  - Physics P2 two-part questions: read since `ib_text_markscheme_layout` 9 (next entry).
  - Right-to-left P1 schemes (".1" at the right edge), Philosophy P3, Latin P1 and
    A1/A2 P1 commentary notes: no numbered answers; kept as sources.
  - Essay and language P2 notes, Philosophy, Psychology P2 and Latin P2 have text but
    no mark per question.
  - History P3 regions already share one paper key in 2018 and 2025 papers.
  - Translated markschemes (Spanish) are identified and stay unverified.

### IB Physics P2 questions in two parts (2010–2015)

- **Status:** fixed, awaiting review (branch `attention-physics`; ib_written_layout
  25 → 27, ib_text_markscheme_layout 8 → 9); how to label the parts is an open owner question
- **Category and first failing stage:** segmentation; IB written layout and IB text
  markscheme layout
- **Source:** Physics P2 HL and SL, May 2010–November 2015, English, French and Spanish;
  example SL TZ1 M13 B1
- **Symptom:** Section B questions are "in two parts" (once three, HL TZ1 M12 B4), each
  under a bold heading, "Part 1", "Partie 2", "Parte 1". To May 2013 each part starts
  again at (a), so B1 a(i) held two questions and 4 marks for two answers of 2, and the
  run still `succeeded`. From November 2013 the labels run on (Part 2 opens at (d)), and
  the title and introduction of Part 2 went to the last part of Part 1. The
  markscheme reader withheld all answers to such questions.
- **Second cause, same papers:** "(f)" and "(j)" are printed with a hair or thin space
  inside the brackets ("(f\u200a)"); the label was not read and its text and marks went
  to the part before.
- **General rule:** a bold "Part N" at the part margin, alone or before a title,
  opens part N of the question when it follows part N−1 (Part 1: before
  any label). It is stored as an ordinary part, `part-N`, with its printed label
  ("Part 1", "Partie 1") and the labels below it: `part-2/a/i`. The opening sentence
  "Part 2 is about …" is text. A markscheme entry is "B1 Part 2(a)(i)", which `labelPath`
  maps to the same path. "(Question B1, part 2 continued)" is furniture. A
  question that announces two or three parts of which fewer were found adds a diagnostic to the run.
- **Must not change:** papers without such headings; Cambridge; the schema (unchanged).
- **Scope checked:** 29 Physics P2 papers (27 of the import archive, N10 HP2 and SP2); 28
  are read, one is a scan. In all 28 every Section B question adds up to 25 and every
  announced part was found (before, no paper had parts). Their 26 English markschemes
  give 1,595 answers for these papers and the two translations; 1,593 have their part
  in the paper. All marks agree but for the five papers under Open. The answers of 24
  schemes were saved in an in-memory bank through `saveSchemeEntries`: 1,383 of 1,385 linked.
  The heading was in none of 9 other papers scanned (Physics P2 M16 and P3 M13, Chemistry
  P2 M10 and M13, Biology, Design technology and Sports science P2 M13, Computer
  science P2 M14, Geography P1 M13).
  Controls before/after: 25 of 26 papers identical but for versions and times (Physics
  2016–2024, other IB sciences, language and humanities papers, 5 Cambridge). Physics
  P3 M13 changed: only "(Question E2 continued)" lines left its text. 24 other
  markschemes to 2015 (sciences, Economics, ESS, Geography, Computer science): unchanged.
- **Change:** `division` and `spacedLabel` in `boards/ib/written.js`; the `division` hook in
  `written-layout.js` (silent without a board); `divide` in
  `boards/ib/maths-markscheme.js`; `labelPath` in `scheme-links.js`; the part's label in
  `records.js`; its display in `webui/app.js`, `exam-parts.js` and `desk.css`.
- **Not verified:** the PDF.js adapter, a browser (display of the "Part 1" headings, part
  picker and exam maker), publication into a library file, and wording beyond the
  comparison of marks and labels.
- **Open:**
  - Papers already in a library (Physics P2 N10) keep their merged reading: automatic
    maintenance holds a changed part hierarchy for review, so they need an explicit Re-extract.
  - HL TZ1 M11 B4 Part 2 (a)(ii): its "[2]" stands 2 pt above its label's row and is added
    to (a)(i).
  - N13 HL 7 and SL 4, Part 1: the line that opens (e)(ii) or (f)(ii) is absent from the page
    text MuPDF gives, so the part joins the one before and its answer stays unlinked.
  - SL TZ2 M13 B3: the scheme prints no mark for Part 1 (b)(iii), 3 in the paper.
  - SL N10 B2: the scheme misprints Part 1 (c)(iv) as a second "(iii)", so (c)(iii)
    holds both answers with the 4 marks of (iv).
  - SL TZ2 M13 in Spanish is a scan without text; it is not identified.

### IB multiple choice: text and figures shared by several questions

- **Status:** fixed, awaiting review (branch `attention-stems`)
- **Category and first failing stage:** IB multiple-choice layout (`ib_mcq_layout`)
- **Source:** Chemistry P1 SL N19 (Q13–14), Design technology P1 SL M19 (Q27–30)
- **Symptom:** "Questions 13 and 14 are about an experiment …" and its figure stood
  in no question at the top of a page, and in the question before in the middle of one
  (Chemistry P1 SL French M17: Q15 held the reaction of Q16–17). Status succeeded.
- **General rule:** a line at the number's edge naming a range of questions ("Questions
  27–30", "Las preguntas de la 36 a la 40", "Les questions 16 et 17", "Die Fragen 2 und
  3") opens shared material when the next number is the first one named. It runs to that
  question, over further pages if need be. Its prose is a section (`paper_resource`,
  kind `section`, one region per page) linked to every question named, as Cambridge
  sections are. A section holds no figure, so figures, captions, tables and centred
  equations (all that starts right of the number's edge) also head each named question.
- **How common:** 17 of 50 papers sampled (2010–2024, five sciences, 17 translations):
  all 14 Design technology papers, 2 of 14 Chemistry, 1 of 8 Biology (two groups), none
  of 7 Physics or 7 Sports science.
- **Must not change:** papers without such a line; Cambridge (the stage is IB's only).
- **Scope checked:** CLI on the 50 papers before/after: 33 without a group are
  identical; in the 17, all 18 groups are linked to exactly the questions named, and
  no question's own text changed but Q15 above. The 18 groups' text and figures were
  read in the output; 5 of the papers were compared with page images. A re-extraction of
  Design technology P1 SL TZ1 M24 over its old reading was prepared in memory: three
  regions, four links.
- **Change:** `sharedStems`, `sharedProse` (`boards/ib/mcq.js`); the multiple-choice loop
  of `reconstructDocument` (`kernel.js`); `projectRecords` (`records.js`: shared
  blocks, several regions per section). `ib_mcq_layout` 4 → 5.
- **Not verified:** the PDF.js adapter, the browser view, publication into a library, and
  German wording (no German paper in the sample has a group).
- **Open:** two figures printed close together stay one figure, with their captions
  (existing figure grouping). A group that names no question numbers is not found.

### IB ITGS P2: each mark given to the question before

- **Status:** fixed, awaiting review (branch `attention-stems`)
- **Category and first failing stage:** IB written layout (`ib_written_layout`); marks
- **Source:** ITGS P2 question booklet HLSL N20
- **Symptom:** the mark stands on the criterion's heading above its question ("Criterion D
  — A solution to a problem … [8]"); 1(b), 2(b) and 3 took the marks of 2, 3 and 4, and
  4 had none (22 of 26). Status succeeded.
- **General rule:** a bold "Criterion X —" or "Criterio X:" at the text edge introduces the
  question opening below it, as "Extract 1" does in Latin P2. A mark on the row of any
  introducing heading is that question's. The paper prints one mark for (a) and (b)
  together, so it is stored on the question and its parts keep none.
- **How common:** all 33 booklets of the archive (M12–N23, English and Spanish).
- **Scope checked:** the four that identify (N20, M23 TZ1 and TZ2, N23) had the fault and
  now give 4, 6, 8, 8 = 26. The other 29 are still refused by identification; read with
  that check bypassed in a scratch copy, all give 4, 6, 8, 8. Controls, before/after:
  10 IB multiple-choice, 15 other IB papers (5 Latin and Classical Greek P2; Economics P2
  HL M18 fails identification before and after) and 4 Cambridge (2 multiple choice):
  full `extract` results identical.
- **Change:** `introduces`, `pageLines` (`boards/ib/written.js`); `WrittenLayout.page`
  (`written-layout.js`, reached only through the board's `introduces`).
  `ib_written_layout` 26 → 29 (27 and 28 are taken by `attention-physics` and
  `attention-a1`).
  `written_layout` is not bumped: Cambridge output is unchanged.
- **Not verified:** the PDF.js adapter, the browser view, publication into a library.
- **Open:** the diagnostic "part marks differ from cover total" adds only the lowest parts,
  so it still reports 16 of 26 here although the questions' marks add up to 26.

### IB subjects to 2021: Mathematics, Mathematical studies, Further mathematics, ITGS, Literature and performance, History by route, Business and management

- **Status:** fixed, awaiting review (branch `attention-codes`)
- **Category and first failing stage:** identity (`ib-identification.js`), then
  written layout and markscheme readers (`boards/ib/written.js`,
  `boards/ib/maths-markscheme.js`)
- **Source:** the archive's 2,645 files of these subjects, 2010–2025; owner's
  decisions of 23 December 2026 on codes and variants.
- **Identity:** a subject keeps the code of its printed name and accepts the
  code of its reference (MATHL, MATSD, FURMA, ITGSX, TEXTP); Business and
  management is BUSMT, History route 1 HISTI and route 2 HISTX. HL and SL are
  levels of one subject. A booklet is the paper's variant: Mathematics P3 DM, SE,
  SG, SP; History P1 S1–S3; History P3 AF, AM, AO (OC since 2017), EM, EU. With a
  time zone the variant reads "EU TZ1"; `timezone` stays the zone alone. A
  region or option is read from the reference and must agree with the cover;
  without one in the reference the printed name gives it.
- **Reading faults found and fixed (`ib_written_layout` 34):**
  - A numbered list in a History P1 source opened questions (S2 M13: six). There
    only bold numbers do.
  - "SOURCE E" over a cartoon was a section, and the sources on the pages before
    it were lost (S3 M10, N13; route 1 M12).
  - "Part A" and "Part B" of one question (Further mathematics P2, Mathematical
    studies P2, Mathematics HL M11 and M12) mixed their (a), (b): now `part-a/a`.
  - A French or Spanish Section B page with the notice not to write on it was
    dropped with its questions (Mathematics SL TZ2 M10, questions 8 to 10).
  - "… months of operation. [6 marks]" on the text's own line lost the mark.
- **Refused with a message (`numberFault`), eight question papers of the 1,051:**
  History route 1 P1 M10 (English, Spanish), N10 and M11 (Section B numbers from
  1 again); ITGS P2 SL N11 and Mathematical studies P1 TZ2 M11 (questions on image
  pages); Mathematical studies P2 TZ2 M11 (a question's marks fall short of its
  printed total); Mathematical studies P1 TZ2 M12 in Spanish (number 12 is
  printed twice).
- **Markschemes:** Mathematics, Mathematical studies and Further mathematics use
  the maths reader (`ib_maths_markscheme_layout` 7): "QUESTION 1", "(C2)" and
  "[3 marks]" at a row's end, "Part A". ITGS P2's criterion mark goes to the
  question below it, not the part before (`ib_text_markscheme_layout` 10).
- **Checked:** all 1,051 released question papers extracted: every Mathematics,
  Mathematical studies, Further mathematics, Business and ITGS paper adds up to
  its paper's marks, except where the paper itself withholds content; the 29 ITGS
  P2 booklets give 4, 6, 8, 8. Six pages compared with their render. All 622
  released markschemes reconstructed and compared with the paper of the same key:
  560 agree in every label and mark, 60 differ in some and 2 have no readable
  paper. 73 papers of these subjects that verified before and 51 other controls (28 IB
  papers, 17 IB schemes, 6 Cambridge) are identical, keys included.
- **Remaining:** matrices, column vectors and limits stay in pieces, as in
  Analysis and approaches. Mathematics HL to 2014 and SL of 2010 print one total
  for a Section A question; the scheme gives it to the last part, marked shared.
  Literature and performance schemes to 2014 are criteria only and give no
  entries. Mathematics P1 HL N16 scheme stops at question 9 and P3 Statistics N14
  finds none. ITGS P1 HL N17 question 4 and N13 question 7, and Business P2 SL M12
  question 1, differ between paper and scheme as printed. Translated markschemes,
  scanned covers, text booklets and Music stay held.
- **History P3, 2018 to 2025:** its four regions shared one key, so a library
  could hold one region per session and language. Each region is now a variant
  ("EU", "EU TZ1"); 192 files change key and 40 markschemes that were held verify,
  all with their paper. A copy saved under the shared key would keep it and lose
  its markscheme: none existed on 23 December 2026. November 2017 is
  told apart too since `ib_metadata` 18 (seven papers, four English markschemes;
  its Spanish markscheme stays held). Its German Europe paper is held in
  browsers only: PDF.js reads the cover's date letter by letter
  ("1 3 . n o v ember 2 0 1 7"), so session and year are missing.
- **Not verified:** publication, the PDF.js provider, the text of every page.

### Compound, signed and Ohm-sign units; orbitals and species read as quantities

- **Status:** fixed, awaiting review (branch `night-physics`)
- **Category and first failing stage:** notation; quantities (`quantities.js`,
  both routes; `mcq-math.js` for the MCQ checks)
- **Source:** night run 2026-12-23 findings (Cambridge physics and chemistry,
  IB). Cambridge 9702 s25 Paper 12 Q15 A–D, PDF page 7; 9702 w21 Paper 22
  Q1(c), PDF page 5; 9702 s19 Paper 42 Q5(b)(i), PDF page 14, and Q11(b)(ii),
  PDF page 25; 9702 s15 Paper 12 Q2, Q5 and Q36, PDF pages 4, 6, 19; 9702 s25
  Paper 22 Q4(b)(i); 9702 w24 Paper 42 Q8(b), PDF page 18; 0625 s25 Paper 42
  Q3(c), PDF page 7; 0625 s19 Paper 42 Q5(b)(i), PDF page 7; 8780 w12 Paper 1
  Q9, PDF page 5; 8780 w17 Paper 3 Q10(b)(i), PDF page 15; 9701 s22 Paper 12 Q13 and
  Q16, PDF pages 5–6; 9701 w20 Paper 22 Q1(b), PDF page 3; IB Chemistry May
  2025 HL Paper 1A TZ1 Q4 and Q7, PDF pages 4–5; IB Physics Nov 2024 HL
  Paper 1 Q16, PDF page 10; IB Chemistry HL Paper 1 TZ1 Nov 2023 Q24, PDF
  page 12; IB Physics HL Paper 1 Nov 2012 Q19 D, PDF page 10.
- **Symptoms and causes:**
  - Compounds stopped at a bare one-letter factor: `\pu{2.6 N} m`,
    `\pu{4.1E-7 Ω} m`, `\pu{6.3E-22 N} s`, `kg \pu{m s-1}`,
    `\pu{kg-1 m-1 s2} K`, `\pu{0.26 kg} m / s`, `\pu{900 J} / (kg °C)`,
    `dB \pu{km-1}`. Later tokens had to carry a power or be words.
  - The ohm sign U+2126 (SymbolMT ToUnicode in 2011–15 papers, Arial in IB
    2024) was not a unit: "100 Ω", "680 Ω", "0.34 Ω" stayed text.
  - "ΔH = – 49 kJ mol⁻¹" (a hair space after the sign) left the sign outside.
  - Orbitals as seconds (`\pu{4 s}`, `[Ar] \pu{4 s2}`, `Cu = \pu{1 s2}`), a
    species as amperes (`\pu{2 A}(g)`), a fraction's numerator beside a
    variable as kilotesla (`\pu{3 kT}` for (3/2)kT, numerator 7 pt beside an
    11 pt kT) and GeV as germanium and vanadium (`3.0 \ce{GeV}`).
- **Rules:**
  - A bare one-letter unit after a space is a factor of the compound when
    another unit follows it, or (m, s and K only) when the text or clause
    ends after it. "3 m A …" and "2.6 N m about" stay as before.
  - A bracketed unit group after a slash joins: `\pu{900 J/(kg °C)}`.
  - U+2126 is Ω (the text keeps the printed character); dB is a unit.
  - A sign set apart from its number directly after a relation (=, ≈, <, >,
    ≤, ≥) is the number's sign: a binary minus needs a left operand.
  - One digit (1–7) printed tight against s, with an optional electron count,
    is an orbital; a unit directly followed by "(" is not a unit.
  - MCQ (`mcq-math.js` `uprightQuantities`, `unitFormulas`): a number set
    smaller than the first letter after it is not that unit's value; a
    formula lying inside a numbered quantity's unit is the unit.
- **Checked:** full corpus (77 papers) before and after, every changed line
  classified against the page (night report `physics.md`). Unchanged
  elsewhere, including all maths papers and the golden lines.
- **Remaining:** double spaces that page text emits for one printed gap
  (overlapping space glyphs: "2.5  A", 0625 s19 Paper 42 Q3(c); "30  000 kg",
  0625 s14 Paper 31 Q3(a); two half-size spaces: 8780 w12 Paper 1 Q5 B–D)
  and the hair space after a word ("is + 33.2 kJ mol⁻¹", 9701 s22 Paper 12
  Q9) need page text to measure the gap; a tight "3C" without italic evidence
  (9702 w24 Paper 42 Q7(c), merged AllAndNone font) needs glyph italics;
  atomic-number prescripts read as quantities (`\pu{9 F}` for ₉F, 9701 w20
  Paper 22 Q1(b)(iii)) and the written route's "1.105 GeV" (plain text, IB
  Physics Nov 2024 HL Paper 2 Q6) are in `inline-math.js`.
- **Change:** `quantities.js`, `mcq-math.js`; mcq_notation 26,
  written_notation 20, with written_layout, written_artwork, mcq_artwork,
  mcq_chart and written_chart for the units they read.

### Particle nuclides, signed scripts and nuclear-equation choices

- **Status:** fixed, awaiting review (branch `night-physics`)
- **Category and first failing stage:** notation; nuclides (`nuclides.js`,
  both routes; MCQ choice rows in `mcq-math.js`)
- **Source:** night run 2026-12-23 findings. Cambridge 0654 s25 Paper 22 Q39,
  PDF page 13; 9702 s23 Paper 12 Q39, PDF page 18; 9702 s19 Paper 42 Q12(b),
  PDF page 26; 9702 w11 Paper 21 Q7(b)(ii), PDF page 15; 8780 w12 Paper 1
  Q25, PDF page 12; 9701 s13 Paper 11 Q5 C, PDF page 3; 9709 s09 Paper 1
  Q6, PDF page 3; IB Chemistry May 2025 HL Paper 1A TZ1 Q2, PDF page 3; IB
  Physics Nov 2024 HL Paper 2 Q6, PDF pages 15–17; IB Physics May 2025 HL
  Paper 2 TZ1 Q8(d), PDF page 19; IB Physics HL Paper 1 Nov 2012 Q25, PDF
  page 13.
- **Symptoms and causes:**
  - The base had to be a capital or α, so ¹₁p, ¹₀n, ⁰₋₁e and ᵃ_b n fell apart
    ("A neutron n" | "1" | "0 is fired …"); atomic numbers were digits only.
  - A script's sign was a separate glyph never attached: 0654 s25 Q39 A
    ⁰₋₁α and B ⁻¹₀α stored as ⁰₁α and ¹₀α, changing printed distractors;
    ᴬ⁺¹_{Z−1}X (8780 w12 Q25) became "A + ¹₁X".
  - A staggered mass number (²⁴₁₂W: "24" ends where "12" begins) and a
    charge with a magnitude (W²⁺) were refused; a kerned second letter (the
    "e" of Xe overlapping X by 0.4 pt) was cut off: `\ce{^{131}_{54}X}e`.
  - Stacked ½ before an italic T, and ⅖ before an italic A, were nuclides.
  - MCQ nuclear-equation choices were five or six blocks out of order.
- **Rules:**
  - The base is a capital, α, or an upright particle letter (p, n, e, β, γ).
  - A script runs left through touching glyphs of its size and baseline:
    digits, letters and signs. The mass number may end at the atomic
    number's left edge instead of the base's.
  - A charge after the symbol is raised digits ending in a sign.
  - A second letter may overlap the capital by up to 0.15 em.
  - A smaller number over a larger one before an italic letter is that
    variable's fraction coefficient, `\frac{1}{2}T`. Swapped upright
    distractors (²₄α, 0654 s25 Q39 C) stay nuclides.
  - MCQ: a choice whose glyphs are only nuclides, "+" and one "→",
    alternating in printed order, is one `\ce` equation.
- **Checked:** full corpus before and after; 0654 s25 Q39, 8780 w12 Q25 and
  9701 s13 Q5 compared with rendered crops. Unchanged elsewhere.
- **Remaining:** IB Physics May 2025 HL Paper 2 TZ1 Q8(d) is in printed order
  with p and e nuclides, but the neutrino (italic "v" for ν, glyph identity)
  and coefficients keep the row from being one equation, and its written
  rows are not joined (`inline-math.js` `joinNuclideEquations` takes only
  nuclides and operators). A species already typeset before the MCQ nuclide
  pass keeps its prescripts apart (9701 s13 Paper 11 Q5 A and D). The space
  before a joined nuclide is lost ("nuclide$\ce{^{131}_{54}Xe}$", IB Physics
  Nov 2024 HL Paper 2 Q6; `inline-math.js` `joinNuclides`).
- **Change:** `nuclides.js`, `mcq-math.js` `nuclideEquation`; mcq_notation
  26, written_notation 20.

### Symbol, MathType and in-house maths glyphs left as private-use or "�"

- **Status:** fixed, awaiting review (branch `night-glyphs`, glyphs 15 → 16);
  new outline and drawn-shape readings await the owner's confirmation
- **Category and first failing stage:** glyph identity (page text)
- **Source:** IB Chemistry HL Paper 1A TZ1 May 2025, Paper 2 TZ1 May 2025,
  HL Papers 1 and 2 Nov 2024, HL Paper 1 May 2024, HL Paper 1 TZ1 Nov 2023;
  IB Physics HL Paper 1 TZ2 May 2012, HL Paper 1 Nov 2012, HL Paper 2 TZ1
  May 2025, SL Paper 1A May 2025; Cambridge 9231 (s16, s18, s19, w13), 9709
  (s09, s14, s17, s21, s23, w11, w19, w22), 9702 s25 Paper 12, 9701 s22
  Paper 12, 9701 w24 Paper 42, 9702 s25 Paper 22, 0654 w24 Paper 42, 0625 s25
  Paper 42. Night diagnoses `ib.md` classes 1, 6, 9; `cammaths.md` class 2;
  `camphys.md` classes 3 and 11.
- **Symptoms and causes:**
  - Private-use codes in text: SymbolEP "+" (U+F02B) in "Br⁺" and Born–Haber
    labels, because `symbolPrivate` held only codes whose Symbol character
    differs from ASCII; ρ, ε, σ and big-bracket pieces of a font named plain
    "Symbol" (9702 s25 Paper 12 Q4, Q14), which had only a partial table; the
    Adobe corporate-use bracket pieces (U+F8EB parenlefttp …) of the 2012
    Symbol font; MathType's MT Extra ⇌ (U+F083) in every equilibrium of the
    2023–2025 IB Chemistry papers, its raised degree ring (U+F06F) and ⊙
    (U+F065); MathC → and spin half-arrows.
  - "�" for Cambridge's in-house maths fonts (NewMathSymb/NewMathExtn, older
    MathSymb/MathExtn): their programs name every glyph (thetaslant, pislant,
    lparB, vert, surd, degrees, equivalent …) but only five names were known;
    9231 w13 fonts carry two subset prefixes ("CMOLCA+LVOAAA+NewMathSymb"),
    so even those five missed; SymbolMT "c112"/"c113" names (9709 s09) carry
    the Symbol code in decimal.
  - "���" labels in IB structural formulae (Nov 2024 Paper 1 Q12, Q32, Q36;
    Nov 2023): Word embeds a second, renumbered ArialMT subset without
    ToUnicode beside the one with it.
  - Operators of IB Chemistry 2024–2025 Word equations (×, −) and reaction or
    decay arrows of Cambridge 2024–2025 written papers are filled outlines
    with no reviewed fingerprint; filled shapes wider than 1.5 em were never
    looked up, and a drawn + − × was set as a script (it is under 0.55 em).
- **Rules:**
  - A Symbol face's private-use text reads through the Adobe Symbol encoding
    for every code (ASCII-valued ones included), in fonts named SymbolMT,
    SymbolEP or plain Symbol; the corporate-use bracket pieces read as ⎛⎜⎝⎞⎟⎠.
  - MT Extra (MT-Extra, MTExtraTiger) maps U+F083 ⇌, U+F06F °, U+F065 ⊙ by
    name; outline entries carry the same readings and MathC's →, ↿, ⇂.
  - In (New)MathSymb/(New)MathExtn the glyph name decides: `<greek>slant` is
    the Greek letter (capitalised name → capital), bracket names with a size
    suffix are the bracket, fixed names for ∑ ° ≡ ∫ ℝ √ • z. `mapsto` (a
    zero-width bar before a separate →) and `vecarrow` stay unread.
  - Every leading `XXXXXX+` subset prefix is removed from a font name.
  - A glyph whose own text is unreadable reads as the drawn glyph of a
    same-named font on the page whose outline is identical, taking that
    glyph's identified or normalised reading (a SymbolMT sibling's "q" is θ);
    an outline that reads two ways is left alone.
  - Drawn shapes up to 3 em wide are looked up against reviewed `path:`
    entries; a drawn + − × centred on the line's maths axis (0.25 em above
    the baseline, ±0.15 em; 0.21–0.26 em measured) sits on the line, one
    raised to 0.6 em (the minus of "10⁻³") is a script.
- **Change:** `glyph-names.js` (`symbolPrivate`, `symbolMtGlyphText`),
  `unicode-defaults.js` (Symbol, MT-Extra, MTExtraTiger), `unicode.js` and
  `mupdf-evidence.js` (subset prefixes; `identifyGlyphs` sibling outlines),
  `glyph-identity.js` (`mathName`, `readDrawnGlyphs`), `glyph-outlines.js`
  (7 font outlines, 6 drawn shapes).
- **Checked:** the 77-paper night corpus before/after (main 0515ae4 vs the
  branch); every changed line classified against renders, none worse. 9231
  and 9709: about 200 "�" lines now read (θ π α β γ λ μ σ Π ° ≡ ∫ ℝ √ | ( ) [
  ] { }), ∑ rows of 9231 w13 assembled, its "[n]" marks read (mark total
  85 → 114, EITHER/OR included); IB Chemistry equilibria read ⇌ and several
  become one `\ce{… <=> …}`; 9702 s25 Paper 12 `T = 2\pi \left(\frac{L}{g}\right)^{n}`
  and ρgV; IB Physics HL Paper 1 TZ2 May 2012 Q39 B and D `\left(\frac{…}{…}\right)^{2}`; spin
  arrows in IB Chemistry May 2024 Q9; structural labels "(1)", "OH", "CH₃",
  "Br", "NaOH" in Nov 2024 Paper 1 and Nov 2023; arrows in 0654 w24 Paper 42
  (`\ce{CaCO3 + 2HCl -> CaCl2 + H2O + CO2}`), 9701 w24 Paper 42, 9702 s25
  Paper 22, 0625 s25 Paper 42. Figures that drew a now-read glyph no longer
  duplicate it.
- **Remaining:** the drawn "=" and "+" of IB Chemistry ("ln k = −Eₐ/RT + ln A",
  "% atom economy = …") are identified (fingerprints c44f4004…, 4b68b44a…)
  but not shipped: read into the row, the MCQ reader loses the fraction in
  Nov 2024 Paper 1 Q20. Some structural-formula glyphs have no drawn sibling
  on their page and stay "�" ("NaOH(a�)"). A degree ring read in an MCQ
  equation becomes `60^{°}` (should be `^{\circ}`). Greek inside a written
  formula span stays raw (`$θ= 1$`, 9231 s16). Not verified: the PDF.js
  provider; MathematicalPi, Helvetica-Fraction and CASymbol radical extenders.

### MCQ stacked fractions with decimals, signs, words and scripts; standard form split after a superscript

- **Status:** fixed, awaiting review (branch `night-mcq`)
- **Category and first failing stage:** MCQ layout (inked extents, row joins,
  script placement, label ownership); MCQ notation (`stackedFractions`,
  `inlineFractions`, `fractionChoices`, `blockGlyphs`)
- **Source:** night run diagnosis (findings camphys classes 2, 7, 8, 9):
  Cambridge 0625 s25 Paper 22 Q7 and Q8, PDF page 4; 9702 s25 Paper 12 Q4 B
  (PDF page 3), Q17 A (PDF page 8), Q20 (PDF page 9), Q24 (PDF page 11),
  Q29 C (PDF page 13); 9702 s23 Paper 12 Q18 B and Q24 B/C; 0625 w23 Paper 12
  Q33 D.
- **Symptoms and causes:**
  - Choices of 0625 s25 P22 Q8 (h = 9.8 / (2 × 5.0²) and three more) were 5–8
    blocks each: the part test refused the decimal point, and the row join
    glued a numerator ("5.0² ×") to "h =" on the bar's row because "h ="
    ends in "=".
  - 9702 s25 P12 Q4 B (−½) and Q17 A (½ × …): the numerator "1 " carries a
    blank on the row baseline, so its span box reached below the bar and it
    was no fraction part. In Q17 the raw glyphs of "1 " also listed the "×"
    that opens the next line, so the × was emitted twice
    (`× perpendicular … × …` and `\frac{1}{2} ×`).
  - 9702 s25 P12 Q29 C (3.3 × 10⁻⁶ / G): "–" and "6" are lines of their own;
    as small raised print they went to the stem, leaving the fraction refused.
  - 9702 s25 P12 Q20 B: a wide bar with a narrower centred denominator was
    refused; A, C, D lost the first word space (`\text{total}\text{energy}`).
  - Stem standard form: "… is 3.0 × 10⁸" | "m s⁻¹." (9702 s25 P12 Q24) and
    "… for 1.0 × 10⁻³" | "s." (0625 s25 P22 Q7): the unit piece sat within
    32 pt of a figure and became its label before the superscript row join
    was tried, then was detached out of order.
  - Letters beside a fraction lost their scripts (`V1 =`, `= Np × Ns`,
    `Mr =`): the row's sides were read as plain glyph text.
  - "½ × force × extension" became one maths product (`force` in italic):
    the old `fractionChoices` rule took any letters.
  - "¼I₀" (a 7 pt fraction fused into the I₀ line) left I0 as text.
- **Rules:**
  - `mcq-layout.js`: a line's inked extent is the union of its inked glyphs
    (raw glyphs past the line's right edge excluded), unless a filled shape
    lies over the line (an operator drawn, not typed; IB Chemistry M25 1A TZ1
    Q31 A), which keeps the span box. A fraction part and a line of another
    row never join as row pieces. A smaller line starting within half its
    height of a part's right edge (or of a script so placed), on the part's
    row, takes the fraction's choice. A piece touching the end of a row piece
    that ends in a superscript joins it before the figure-label test.
  - `math-glyphs.js` `blockGlyphs`: a raw glyph starting at or past its line's
    right edge and reaching beyond it is the next line's.
  - `mcq-math.js` `stackedFractions`: a decimal point between digits is part
    of a number; two numbers with only a space between them (other than digit
    groups such as "10 044") refuse the fraction, so a drawn operator that
    page text lacks never joins 6400 and 1000. Separate pieces of a part on one
    baseline and size are words apart across a gap of 0.15 em or more and one
    run (same font, size, flags) without it, so ⁻ and ⁶ read `^{-6}`. A wide
    bar needs both parts centred and the wider one spanning 60 % of it. Sides
    with scripts are read like parts (`V_{1} =`, `M_{\text{r}} =`,
    `= N_{\text{p}} \times N_{\text{s}}`); the nearest left piece is taken,
    and symbol pieces of their own ("g" | "=") join it while all are symbolic;
    bracket pieces are passed over.
  - `fractionChoices`: two adjacent letters not both italic are a word; the
    choice is left to `stackedFractions`, which keeps the words as prose
    around the fraction (`$\frac{1}{2}$ × force × extension`), as in 9702 s25
    P12 Q17 A.
  - `inlineFractions`: in a choice, a fused fraction with nothing before it
    and only an italic (or symbol-font Greek) letter with smaller scripts
    after it is one formula (`\frac{1}{4} I_{0}`).
  - A raised degree in an MCQ formula is `^{\circ}` (`60^{\circ}`,
    `T\ /^{\circ}\mathrm{C}`), not `^{°}`; seen once MT Extra ° decodes
    (branch `night-glyphs`, IB Physics HL P1 TZ2 May 2012 Q20 and IB
    Chemistry HL P1 May 2024).
- **Checked:** whole night corpus (77 papers) before/after against main
  0515ae4; 12 papers changed, every changed line compared with a render:
  0625 s25 P22 Q7, Q8, Q29; 0625 w23 P12 Q27 A, Q33 D; 9701 s13 P11 Q10
  (`M_{\text{r}} =`); 9701 s25 P12 Q11 C/D (`\frac{23.9(R-S)}{18(S-Q)}`);
  9702 s23 P12 Q18 B, Q24 B/C; 9702 s25 P12 Q4 B, Q17 A, Q20, Q24, Q29 C;
  IB Chemistry HL P1 Nov 2024 Q4 A (`\frac{2\times 8.31\times 25}{3.0}`);
  IB Physics HL P1 TZ2 May 2012 Q14 (`\frac{1}{2} E`), Q39 C/D (word
  ratios); IB Physics HL P1 Nov 2012 Q2 (g = 4π²l/t², the 4 was lost), Q9,
  Q21 D; IB Chemistry HL P1 May 2024 Q22 (ln A − Eₐ/RT in order, no false
  A·Eₐ/RT); IB Chemistry HL P1 TZ2 May 2011 Q40 (numerator no longer glued
  before "Density (g cm⁻³) ="); IB Chemistry 1A TZ1 May 2025 Q31 ("1000" now
  in D). All 628 vision-confirmed golden lines unchanged. Several boards
  (Cambridge, IB), several syllabuses.
- **Remaining:** two fractions on one row stay two formulas
  (0625 w23 P12 Q33 B/C, `\frac{V_p}{V_s} =` | `\frac{N_p}{N_s}`); "3 × 10⁵ G"
  choices stay text (9702 s25 P12 Q29 A/B); "g =" before a fraction followed
  by prose stays plain text (IB Physics HL P1 Nov 2012 Q2); italic products
  read upright inside parts (`\text{mpV}`, 9701 s13 P11 Q10; 9702 s15 P12
  Q30) are not addressed; IGCSE choice-table headers "quantity over a rule
  over unit" (0625 s25 P22 Q7, Q17) and the exponent of a bracketed fraction
  without readable brackets (IB Physics May 2012 Q39 B/D) stay open; IB
  Chemistry 1A TZ1 May 2025 Q31 A/D keep their pieces until drawn operators
  are read (branch `night-glyphs`). Not verified: the PDF.js provider.

### MCQ numbers set as two text objects, reactions with their ΔH, fractions on one row

- **Status:** fixed, awaiting review (branch `night-mcq2`). Rendered and
  compared by Claude on 2026-12-23; awaiting the owner's confirmation.
- **Category and first failing stage:** MCQ notation (`stackedFractions`
  part reading, the reaction/ΔH combine, the row join of multi-line text
  blocks)
- **Source:** night run second wave: IB Chemistry HL P1 Nov 2024 Q4 B–D
  (PDF page 4) and Q18 (PDF page 10); 9701 s25 Paper 12 Q4 (PDF page 3) and
  Q13 (PDF page 6); 9701 s22 Paper 12 Q1, Q13, Q16 (PDF pages 2, 5, 6);
  0625 w23 Paper 12 Q33 B/C (PDF page 14); 9702 s25 Paper 12 Q29 A/B (PDF
  page 13).
- **Symptoms and causes:**
  - "2 × 8.31 × 298" over "3.0 × 10⁻³" came out as pieces ("8 31×", ".",
    "×10 3⁻"): MathType sets "8.31" as "8 31" plus a "." printed into the
    blank, so the part test saw two numbers; the raised " 3" after a drawn
    "−" carried a glyph-less leading blank, so it sorted before the minus.
  - "ΔH = −197 kJ mol⁻¹" beside its reaction stayed a separate block (often
    printed before the equation): the combine took only one-formula equation
    blocks, while the ΔH line is prose with formula spans, or "ΔH = W".
  - "V_p/V_s =" and "N_p/N_s" stayed two formulas: each fraction took its own
    row pieces and nothing joined two fractions.
  - "3 × 10⁵ G": the italic G is a line of its own after the superscript;
    the multi-line row join gave text without the variable.
- **Rules (mcq-math.js):**
  - In a fraction part a blank is dropped when a full-size "." (or "," "·")
    of another line covers half of it on its baseline; a script-size span
    opening with a glyph-less blank is placed by its first inked glyph;
    adjacent scripts of one kind merge (`10^{-3}`). A stacked fraction is
    refused while a glyph-sized filled shape (unread drawn operator) lies on
    a part, so no fraction is formed without its operator.
  - Non-symbolic prose beside a fraction keeps its scripts and gets its
    quantities and formulas (`Density ($\pu{g cm-3}$) = $\frac{10.044}{3.70}$`,
    `Δ [$\ce{N2O5}$]`, `$\pu{kJ mol-1}$` after a fraction). A Δ-prefixed
    symbol or Greek beside a fraction is read with its scripts (`\Delta H =`).
  - An equation ending in "=" and a whole-formula equation starting within
    half a height after it on its row, same choice, are one formula.
  - A `\ce` reaction and a ΔH line to its right on its row combine when the
    ΔH line is formula spans joined by "=" (`\Delta H = \pu{-49 kJ mol-1}`,
    `\Delta H^{\ominus} = \pu{84.3 kJ}`) or ends "= W" with an upright
    capital (`\Delta H = \text{W}`).
  - In a multi-line row, a piece that is one italic letter is a variable
    formula (`3 × 10⁵ $G$`, `→ $n$`).
- **Checked:** whole night corpus (77 papers) against main 9d6071d (`out/int-5`):
  10 papers changed, each changed line compared with a render: IB Chemistry HL
  P1 Nov 2024 Q4 B/C, Q18 A/C/D; 9701 s25 P12 Q4, Q13; 9701 s22 P12 Q1, Q13,
  Q16; 0625 w23 P12 Q33 B/C; 9702 s25 P12 Q29 A/B; IB Chemistry HL P1 TZ2 May
  2011 Q5 (second n of each transition is `$n$`), Q40 (density fraction);
  IB Chemistry 1A TZ1 May 2025 Q26 ("× 100"), Q31 B–D (`$\pu{kJ mol-1}$`);
  x-Chemistry paper 1 TZ1 HL Q20 (`[$\ce{N2O5}$]`), Q23 (reaction with
  ΔH⦵). Neutral: IB Physics HL P1 TZ2 May 2012 Q25 B/D lose a wrong
  `\frac{0}{2}` (printed ε₀ over √2; the radical is an unread fill) and
  become pieces. Golden lines kept apart from five replaced by the merged,
  verified lines (9701 s22 P12 Q1 four reactions; 0625 w23 P12 Q33 B).
- **Remaining:** IB Chemistry HL P1 Nov 2024 Q4 D and Q18 B keep pieces until
  their thin filled minus and combined −/× are read as glyphs; IB Chemistry 1A
  TZ1 May 2025 Q31 C still reads `\frac{6400R}{1000}` for "−6400 × R" (combined
  drawn path, already wrong on main). Italic products inside fraction parts in
  fonts with no italic flag or angle (`\text{mpV}`, 9701 s13 P11 Q10;
  `\text{mgd}`, 9702 s15 P12 Q30) need slant evidence from glyph outlines.
  The drawn "=" and "+" of IB Chemistry HL P1 Nov 2024 Q20 are still unread.
  Not verified: the PDF.js provider.

### MCQ prose around a stacked fraction lost its variables; oxidation states read as variables

- **Status:** fixed, awaiting review (branch `night-mcq3`). Rendered and
  compared by Claude on 2026-12-23; awaiting the owner's confirmation.
- **Category and first failing stage:** MCQ notation (`stackedFractions`
  sides, `variableMatches`)
- **Source:** night run held-out validation of the first MCQ wave (42abf7d):
  IB Physics SL Paper 1A TZ3 May 2025 Q1 (PDF page 3); IB Physics SL Paper 1
  TZ1 May 2012 Q6 B/C (PDF page 6). chem2 note: 9701 s13 Paper 11 Q1 (PDF
  page 2) "chlorate($I$)".
- **Symptoms and causes:**
  - "velocity v to a velocity v/2, it covers a distance d": joining the prose
    around the fraction rebuilt it as plain text, so the italic v and d lost
    the formula spans they had as separate lines.
  - "mgh + ½mv²": "mgh" and "mv" are italic products, not single letters, so
    the row was prose (`$mgh$`, `+ $\frac{1}{2}$ mv`) and the ² stayed loose.
  - "chlorate(I)", "vanadium(V)": the bracketed numeral is set in a font
    flagged italic, so it was read as a variable.
- **Rules (mcq-math.js):**
  - Beside a stacked fraction, a piece of italic letters (with digits and
    operators) is symbolic like a single letter, so `mgh + \frac{1}{2} mv^{2}`
    is one formula; a script-size piece raised against the end of the piece
    after the fraction is its power.
  - Prose either side keeps the variables and Greek of its lines
    (`variableMatches`, `greekMatches` per line), except a letter set within
    0.2 em of another line's letter on its baseline (the "l" of "l|n" in
    ln A, set in another font).
  - A lone I, V or X in brackets directly after a word is an oxidation state.
- **Checked:** whole night corpus (77 papers) against main d79b628
  (`out/int-10`): 5 papers changed, all improvements (9701 s13 P11 Q1
  chlorate(I); IB Physics HL P1 TZ2 May 2012 Q13 "5 $V$"; IB Physics HL P1
  Nov 2024 Q27 "$\frac{1}{6}$ $b$"; x-ichem Q22 "ln $k$"; x-Physics paper 1 HL
  Q2 "$g$ ="), golden 627/627. Held-out set (48 papers) against the same main
  code: 4 papers changed, all improvements (the two validator cases; IB
  Physics SL P1 Nov 2011 Q13 A/D `$t$`, Q27 `$P$`, `$2v$`, `$r$`; 0654 s21
  P21 "vanadium(V) oxide").
- **Remaining:** the serif upright I of iodine in "from Cl to I" (9701 s25
  P12 Q33 B) is still `$I$`: the font is flagged italic and only the glyph
  shape says otherwise. "l n A" beside Eₐ/RT (x-ichem Q22) stays plain, A
  included, as on main.

### Italic script l of Cl and Al broke written formulas

- **Status:** fixed, awaiting review (branch `night-chem`)
- **Category and first failing stage:** written notation (scripts, chemistry);
  MCQ notation for the padding space
- **Source:** Cambridge 9701 w20 Paper 22 Q2–Q4, PDF pages 5–10; 9701 s18
  Paper 42 Q1, Q2, Q5, PDF pages 2–9; 9701 w24 Paper 42 Q2(b), Q6, PDF pages
  4–13; 9701 s22 Paper 12 Q17, Q35; 9701 s25 Paper 12 Q34, Q35 (diagnosis
  `diag-camchem`, 2026-12-22).
- **Symptoms and causes:**
  - Cambridge chemistry prints the l of Cl and Al as an italic script l
    (BookmanOldStyle-Italic 2013–2025, TrebuchetMS in IB) followed by a space
    glyph that is set small (half or 0.71 of the text) or that the next glyph
    overlaps (0.55 of its width). In the written route `scriptText` dropped
    that space before a script, the line's length changed, and
    `applyWrittenScripts` then abandoned every script on the line: "PCl 5,
    PCl 3 and NCl 3", "800 cm3", "J K–1 mol–1", "ΔHlatt MgCl 2(s)" (the w24
    merged AllAndNone font, where the l is not italic by name).
  - `inline-math.js` rejected any formula with an italic glyph, so Al₂O₃, HCl,
    HOCl, ICl and SiCl₄ were never `\ce` in written papers.
  - Before a capital or a state the padding stayed a word gap: "LiAl H₄",
    "CH₂Cl CH₂Cl", "NaCl (aq)".
  - The same alignment loss hid prescripts and dropped their word gap:
    "atom of 9F" became `\pu{9 F}`, "of₁₄Si", "with³²P".
- **Rules:** scripts are placed character for character (padding removed
  before a script is marked, not cut, so positions stay aligned). A space
  directly after an italic l that completes an element symbol with the
  upright capital before it, set below 0.85 of the l's size or overlapped by
  the next glyph by more than 0.4 of its width, is padding. A full-size space
  that ends before the script starts is a word gap when the script opens a
  symbol (a prescript, or a mass number ending its line). In a formula an
  italic l after an upright capital that forms an element is part of the
  symbol, not a variable.
- **Must not change:** a variable l before a word ("length l of a wire",
  0625_s14_qp_31, full-size space, no overlap); nuclide spacing in physics.
- **Checked:** full corpus before/after (77 papers, `$N/out/base` against the
  branch); every changed line compared against the page; golden lines kept.
- **Change:** `scripts.js` (markedScriptText, scriptLPadding,
  applyWrittenScripts), `inline-math.js`; written_notation 20, mcq_notation 26.
- **Remaining:** a padding space merged into the next span ("2ICl (g)",
  9701 s18 Paper 42 Q2, PDF page 4) stays; "Cl –N–Cl" keeps its gap; the
  stray space in "[Ni(NH₃)₆ ]²⁺" (9701 w24 Paper 42 Q5(b)(i)) still splits
  the complex ion.

### Repeated formula dropped; cell-cycle phases read as chemistry (MCQ)

- **Status:** fixed, awaiting review (branch `night-chem`)
- **Category and first failing stage:** MCQ notation
- **Source:** Cambridge 9701 s25 Paper 12 Q4 and Q37, PDF pages 3 and 14;
  9701 s13 Paper 11 Q11, PDF page 5; 9700 s25 Paper 12 Q22, PDF page 11.
- **Symptoms and causes:** `rowFragment` threw when a formula's text occurred
  twice in the row's glyphs ("O₂" also inside "SO₂", "Sn²⁺ … Sn²⁺", "10 N 10
  N"), and the span was silently dropped. Four options G₁, G₂, M, S matched
  the "chemical options" pattern (symbols and digits, one subscript) and all
  became `\ce`.
- **Rules:** a repeated fragment is the occurrence of the same rank in the
  glyphs as in the row text (counts must agree). Options are formulas only
  when every symbol names an element.
- **Checked:** full corpus; side effects are repeated quantities and formulas
  now marked (0625_w23_qp_12, 0654_s25_qp_22, 8780_w12_qp_1, IB Chemistry).
- **Change:** `mcq-math.js`; mcq_notation 26.

### Complex ions and charges stacked over subscripts split from their formula

- **Status:** fixed, awaiting review (branch `night-chem`)
- **Category and first failing stage:** chemistry (both routes); written
  notation; MCQ layout (illustrated choice tables)
- **Source:** Cambridge 9701 w24 Paper 42 Q1(c), Q4, Q5, PDF pages 3, 10–13;
  9701 s18 Paper 42 Q5, PDF page 9; 9701 s22 Paper 12 Q12, PDF page 5; IB
  Chemistry HL paper 2 TZ1 May 2025 and paper 1 November 2024.
- **Symptoms and causes:** the formula pattern allowed only parenthesised
  groups, so `[$\ce{Co(H2O)6}$]²⁺` and `[Ni(en)₃]²⁺` lost their brackets and
  charge. MuPDF ends a line where a charge stacks over a subscript; the MCQ
  layout joins such pieces but the written route did not ("One $\ce{MnO4}$" |
  "⁻ ion reacts …"), and a choice table read as a figure with labels kept
  "VO₄" and "³⁻" as separate labels, out of order.
- **Rules:** a formula in square brackets followed by a signed charge is one
  complex ion; inside, a bracketed lowercase ligand abbreviation (en, edta,
  ox, py, bpy, bipy, phen) is a group; a bracket without a signed charge is a
  concentration and stays. In the written route two touching pieces of one
  row, the left ending lowered and the right opening with a raised charge,
  join without a space (`rowScripts`, shared with `mcq-layout.js` joins). In
  an illustrated choice table a charge line beside a formula (`ionCharges`,
  shared with the stem) joins that label, which keeps the formula line's top.
- **Must not change:** rate expressions k[NO₂]²[CO]; [H₃O⁺]; a stacked
  fraction ⅓ beside prose (9709_s24_qp_52: a raised digit is no charge).
- **Checked:** full corpus.
- **Change:** `chemistry.js`, `scripts.js` (joinStackedCharges, rowScripts,
  ionCharges), `mcq-tables.js`, `mcq-layout.js`; mcq_layout 32,
  mcq_notation 26, written_notation 20.
- **Remaining:** neutral complexes ([Co(NH₃)₃(NO₂)₃]) keep their brackets
  outside; a charge alone on its own line in written prose; "VO²⁺" in 9701
  s22 Paper 12 Q12 C/D still reads before its row neighbours (pre-existing).

### Standard-state sign as an overstruck o– or a raised o in written prose

- **Status:** fixed, awaiting review (branch `night-chem`)
- **Category and first failing stage:** written notation; scripts
- **Source:** Cambridge 9701 w24 Paper 42 Q1(c), PDF page 3 ("E o– =
  +0.17 V", AllAndNone: o and – overprinted at script size); 9701 s18 Paper
  42 Q1(c), PDF page 3 ("ΔS o =", "S o Cl₂(g)": a raised ArialMT o after an
  italic S, the bar drawn).
- **Symptom:** "E o– value", "ΔS o =" stayed text; the earlier rule (raised
  o, ° or θ on ΔH, ΔG, ΔS; the ChemTimes ⦵ outlines) covered MCQ lines only.
- **Rules:** `standardState` (scripts.js) extends that rule: the sign may be
  an o overstruck by a dash no wider than one glyph, and may stand on a bare
  E, H, G or S. In written prose (`standardStates`, inline-math.js) the sign
  sits against the symbol or inside the space after it (padding it
  overlaps) and reads `E^{\ominus}`, `\Delta S^{\ominus}`.
- **Checked:** full corpus; only 9701 w24 Paper 42 and s18 Paper 42 changed.
- **Change:** `scripts.js`, `inline-math.js`; written_notation 20,
  mcq_notation 26.
- **Remaining:** "E o–" | "cell" split across MuPDF lines keeps "cell" apart
  (E⦵cell); the drawn bar is not checked.

### Maths rows around brackets, bars, sums and arrows (E5 step 3)

- **Status:** fixed, awaiting review (branch `night-structure`). Rendered and
  compared by Claude on 2026-12-23; awaiting the owner's confirmation.
- **Category and first failing stage:** written displays (written-display.js)
- **Source:** Cambridge 9231_s25_qp_24 Q4 and Q6 (PDF pages 6 and 10),
  9231_w24_qp_13 Q2 and Q4(a) (PDF pages 4 and 9), 9231_s22_qp_13 Q1(b) (PDF
  page 3), 9231_w21_qp_11 Q2(a) (PDF page 3), 9702_w21_qp_22 Q1(c) (PDF page
  4), 9702_s23_qp_33 Q2(d) (PDF page 11), 0606_s25_qp_12 Q11 (PDF page 14),
  9709_w24_qp_32 Q9(a) (PDF page 12), 0580_s21_qp_41 (PDF page 4), IB Physics
  HL Paper 2 November 2024 Q7 (PDF page 18).
- **Symptoms and causes:**
  - A row whose glyphs MuPDF gives as several lines set inside one another
    ("( )" and the "x" of `y = f(x)`, s25_qp_24 Q6; Pₙ(x), w24_qp_13 Q2) was
    refused, leaving a dozen loose blocks.
  - A fraction in running text (½π) or with a part that runs on into the row
    beside it ("1 π" in one line) was not read; physics displays such as
    V = 4ρLI/πd² (9702_w21_qp_22 Q1(c)) and cA = hx²/2 + kx³
    (9702_s23_qp_33 Q2(d)) fell apart into fragments.
  - Modulus signs drawn as upright rules (|x| + 1 over |x| − 1,
    s22_qp_13 Q1(b)) and vector arrows drawn over letters (OA, DC) were
    not part of the row; the arrows were dropped or the row refused.
  - ∑ took only single-piece limits; "r = 1" set as three pieces or ∞ in a
    limit (w24_qp_13 Q4(a)) left the sum unread.
  - Terms were joined without a space, so a Greek command ran into the next
    letter (`\rhoAv`, `\pirl`).
  - A trailing full stop or comma stayed inside the formula ("x = 1. Give").
- **Rules:** pieces on one baseline that overlap are merged in glyph order
  (a space under the other line's ink is dropped, a glyph both lines list at
  one position is read once); a row grows from its anchor to pieces within
  0.8 em of its furthest edge, scripts and bars bridging gaps; a fraction may
  be set small (both parts 0.6–1.25 em, within 20% of each other) and a piece
  straddling a bar's end is split there; a thin solid upright 0.8–1.6 em tall
  crossing a row's baseline is a "|" when paired around ink; a drawn shape with
  an arrowhead 0.55–1.1 em above letters is `\overrightarrow{…}` over them; ∑
  limits are the small pieces centred on the sign, read as expressions; terms
  are glued with a space after a command name; commas, semicolons and a
  word-final full stop split off as prose; a word with a script, or a function
  name set against a number or italic argument ("2sinx"), is maths; a row is
  refused if an unread small drawn shape sits beside a formula, if a piece is
  stacked between brackets (column vectors), or if its middle terms sit between
  ratio colons.
- **Checked:** whole night corpus (77 papers) against main 0515ae4: 24
  papers changed (0580, 0606, 0607, 9231, 9702, 9709, IB Physics HL P2 Nov
  2024), no failures. Every new block was rendered against the page: about
  120 rows improved, six neutral (a full stop moved outside a formula in
  9231_s18_qp_12 Q5, PDF page 8; a row split in two in 0606_s25_qp_12; a ratio
  and a drawn-radical row left as fragments as before), none worse. Golden
  lists kept apart from two lines replaced by verified better ones.
- **Remaining:** ∫ with limits (s25_qp_24 Q2 and Q8(c)), drawn radicals in
  displays (0606_s18_qp_11 "x + √2 = 4/x"), relations ⩽ ⩾ < > and fractions
  in rows without "=" (inline ratios 9702_s25_qp_22 Q3(d), Q4(c)) wait for
  step 4; matrices are refused; bold vectors are not marked. Glyph identity
  outside this step: a prime read as "l" (0606_s25_qp_12, PDF page 7), λ as
  "m" (0606_s25_qp_12 Q11), a ratio colon as "|" (0580_s25_qp_22, PDF page 7),
  Π as P (9231_w24_qp_13). "Displayed equations split into fragments" stays
  open for 8780.

### Letters dropped from numeric fractions; case fractions and pieced scripts in prose

- **Status:** fixed, awaiting review (branch `night-writtenmath`)
- **Category and first failing stage:** written notation (written-math.js,
  scripts.js); for case fractions the row is already split by page text
- **Source:** Cambridge 9231 s25 Paper 24 Q3, PDF page 4 and 9231 s24 Paper 23
  Q5(a), PDF page 10 (d²y/dx²); 0606 s18 Paper 11 Q11, PDF pages 14–15
  (27/x²); 9231 s19 Paper 21 Q1(i), PDF page 3 (t = ⅙π); 9231 s16 Paper 11
  Q3 and Q11, PDF pages 2 and 4 (4ⁿ⁺², e^{2t}); 0606 s18 Paper 11 Q5, PDF page
  7 (800e^{kt}); 9709 w19 Paper 33 Q3 and Q5(iii), PDF pages 5 and 9.
- **Symptoms and causes:**
  - `stackedNumericFractions` built a fraction from the digit blocks over and
    under a bar and skipped the letter blocks beside them: d²y/dx² became
    `\frac{2}{2}`, 27/x² `\frac{27}{2}`, 1/r³ `\frac{1}{3}`, 4r/3
    `\frac{4}{3}`, (x + 8)/(x − 1) `\frac{+8}{-1}`; silent wrong values.
  - Case fractions of the in-house maths fonts (a small numerator over a
    one-pixel image-mask bar over a small denominator; a drawn path in Word
    papers) end one MuPDF line at the numerator and start the next at the
    denominator. The halves became a digit of the prose and a subscript
    starting the next block, and inline notation closed a formula on the
    numerator: "when $t = 1$" / "₆π is" for t = ⅙π. In a script place the
    halves read as an exponent and a stray digit (y = x⁻² / ³ ln x).
  - Scripts printed in several pieces (a digit span then an italic letter, a
    sign then a letter, "n", "+", "2") were read piece by piece: digits and
    signs as Unicode scripts, a lone letter as a variable's script, anything
    longer as plain text: "e²t", `$4^{n}$⁺²`, "3⁻x", `$x_{n}$₊₁`, "800ekt".
- **Rules:**
  - A bar with a text block centred over its span in the numerator or
    denominator band that is not numeric (and no wider than the bar plus
    1 em) is no numeric fraction; nor is a rule starting at a radical sign's
    top (the vinculum of √3 in (2 − √3)/(1 − 2√3), Cambridge 9709 s21 Paper 31
    Q3(a), PDF page 4), nor a bar with drawn ink among its parts (a radical
    drawn as strokes: (5 + 6√5)/(6 + √5) read `\frac{5+65}{6+5}`, 0606 s18
    Paper 11 Q10(a), PDF page 13). The bar is left to the other readers.
  - A thin rule (path or image, at most 1.5 pt tall, 2–30 pt wide) with only
    small digits (under 0.85 of their line's size) centred over it, standing
    on it, and only small digits under it, is a case fraction `\frac{a}{b}`
    when one half ends a block and the other starts the next block of the same
    part. The blocks join with "a/b" between them. A full-size letter set
    against the fraction and not starting a word is what it multiplies
    (`\frac{4}{3}u`); a formula that ended on the numerator continues through
    the fraction (`t = \frac{1}{6}\pi`). A fraction wholly above the row's
    baseline is the exponent of the letter before it, past a raised sign
    (`x^{-\frac{2}{3}}`). Stacked digits without a bar (the nuclide ¹₁p) are
    not touched.
  - Smaller glyphs on one raised or lowered baseline, each set against the
    last, are one script after a full-size letter that does not end a word, or
    a number (scripts.js `scriptRuns`). Only runs mixing letters with digits
    or signs, or raised italic letters, are added; digit-only runs keep their
    Unicode form and lone letters stay with inline notation. Raised upright
    letters (ordinals) are left alone. The run's span replaces the formulas
    inside it and gives way to one that covers or crosses it.
  - Greek letters in these spans are LaTeX commands (greek.js).
- **Checked:** full-corpus CLI extraction (77 papers) against main 9d6071d
  (17 papers changed, all Cambridge maths and 9700); every changed line
  compared with a cropped render or a rendered line of the same pattern on the
  same paper. All 627 golden lines kept. The two radical
  cases appear only once raised numerators keep their part (branch
  `night-ownership`); checked on a scratch merge of the two branches. Counterexamples
  checked: ¹₁p and ¹₀n in 9702 s19 Paper 42 (no bar, unchanged); x^{2/3} in
  0580 s16 Paper 22 Q6 keeps its `\frac{2}{3}`; IB Chemistry nuclides with
  stacked numbers unchanged.
- **Remaining:** a vetoed bar is left in pieces (27 / bar figure / x²) until
  fraction parts with letters are read (roadmap E5 step 3). Case fractions
  whose halves land in different parts, inside one MuPDF line or inside a
  display are not read. Scripts after a word-final letter (cos^{n−1} x) and
  scripts in fraction parts and displays (written-display.js reads
  `scriptText`, which still gives "3²x") are not covered. Bold vectors and
  column vectors are not addressed.

### Stacked "quantity / unit" table headings read as words or a picture

- **Status:** fixed, awaiting review (branch `night-physics2`)
- **Category and first failing stage:** tables; MCQ choice and stem tables
  (`mcq-tables.js`, `mcq-layout.js`), written ruled tables
  (`written-tables.js`), stacked fractions (`written-layout.js`
  `stackFractions`)
- **Source:** night run 2026-12-23 findings (camphys). Cambridge 0625 s25
  Paper 22 Q7, PDF page 4, and Q17, PDF page 9; 0625 w23 Paper 12 Q13, PDF
  page 6, and Q36, PDF page 15; 0625 s25 Paper 42 Q10, PDF page 19; 0625 s19
  Paper 42 Q1, PDF page 2.
- **Symptoms and causes:**
  - IGCSE prints a column heading as the quantity, a short rule, then the
    unit ("change of momentum" over a bar over "kg m/s"). In a choice or
    stem table, the bar inside the cell counted as a drawing, so the whole
    table became a figure with its words as loose text ("change" | "of" |
    "momentum" | "kg" | "m" | "/" | "s"), or a graph.
  - In a written table the bar was left over as unread ink, and the unit
    read "N / kg" without the heading's slash.
  - An axis label "speed" over a bar over "km/h" was `\frac{speed}{km/h}`.
- **Rules:**
  - A thin rule (at most 1.2 pt high, at least 3 pt wide) inside a cell, with
    a line whose baseline sits within 0.8 em above it and a line whose
    baseline sits within 1.6 em below it, is a heading's bar, not a picture.
  - The heading reads "quantity\n/ unit": the quantity row by row, the unit
    in printed order, a raised smaller digit as a superscript, spaces only
    for gaps over 0.13 em. It is accepted only when the quantity has a word
    and the unit is a unit (`unitOnly`) or a count per unit ("counts/s").
  - The bar and the heading's lines are left out of the cell's script and
    unread-ink checks.
  - Two short stacked lines whose top is words and bottom a unit (not "%")
    are that heading ("speed / km/h"), not a fraction.
- **Checked:** whole night corpus (78 papers) against int-5: six tables and
  one label changed, each compared with a rendered crop; all better.
  Golden lines 627/627 kept.
- **Remaining:** a heading whose quantity is a symbol only ("x" over "cm")
  is left to the existing reading. The table JSON keeps the printed lines in
  page order in its `printed` text.
- **Change:** `mcq-tables.js` `cellBar`, `barHeading`, `stackedHeading`,
  `tableBars`; `mcq-layout.js`; `written-tables.js`; `written-layout.js`
  `stackFractions`; mcq_layout 34, written_layout 41.

### Uncertainties and a narrow no-break space kept numbers outside \pu

- **Status:** fixed, awaiting review (branch `night-physics2`)
- **Category and first failing stage:** notation; quantities
  (`quantities.js`, both routes)
- **Source:** night run 2026-12-23 findings. IB Chemistry May 2011 HL Paper 1
  TZ2 Q2 and Q3, PDF page 3; Q28 A–D, PDF page 12; Q29, PDF page 13; Q36,
  PDF page 15. Cambridge 9702 s23 Paper 12 Q3, PDF page 3; 9702 s15 Paper 12
  Q6, PDF page 7; 9709 s09 Paper 1 Q10(v), PDF page 4.
- **Symptoms and causes:**
  - IB 2011 sets number and unit apart with U+202F (narrow no-break space),
    which the pattern did not accept: "10.0 $\pu{cm3}$ of 0.200
    $\pu{mol dm-3}$".
  - A value with its uncertainty, "(32.5 ± 0.1) g" or "(−0.20 ± 0.02) mm",
    was left as text.
  - The inverse function g⁻¹(x) was the bare unit `\pu{g-1}`.
- **Rules:**
  - A space, thin space, hair space or narrow no-break space may separate
    number and unit; U+202F may also group digits.
  - A value ± its uncertainty, bracketed (with an optional sign inside) or
    not, before a unit is one quantity: `\pu{(0.80 \pm 0.02) mm}`. Not when
    a power of ten follows (\pu cannot write it).
  - A bare unit directly followed by "(" is a function, not a unit.
- **Checked:** whole night corpus against int-5; the ± papers (8780 w17
  Paper 3, 9702 s15/s23/s25 Paper 12, 9702 w21 Paper 22, IB Biology May
  2025 HL Paper 1B TZ2) and 9709 s09 Paper 1 rerun after the last change;
  golden lines kept.
- **Remaining:** "650 ± 10" without a unit and "± 3.0%" stay text. A value ±
  uncertainty × 10ⁿ keeps only the power of ten as `\pu`. "975 g ± 10 g"
  stays two quantities. An italic variable with a power alone ("s²", a
  variance, 9700 w24 Paper 42 Q5(b)(ii), PDF page 12) still reads as a unit
  wherever its font gives no italic evidence; the merged-font italic flag
  (`glyph.italic`) must be honoured by the callers' upright tests
  (`inline-math.js` `inlineQuantities`, `written-display.js` `mathPiece`,
  `mcq-math.js` `uprightQuantities`).
- **Change:** `quantities.js`; mcq_notation 29, written_notation 22.

### Radicals, integrals and drawn reaction arrows in written displays (E5 step 3, continued)

- **Status:** fixed, awaiting review (branch `night-structure2`). Rendered and
  compared by Claude on 2026-12-23; awaiting the owner's confirmation.
- **Category and first failing stage:** page text (radicals.js) and written
  displays (written-display.js)
- **Source:** Cambridge 9231_s25_qp_24 Q2 and Q8(c) (PDF pages 3, 15 and 16),
  9231_s24_qp_23 Q1, Q2(a), Q7 (PDF pages 3, 4 and 14), 9231_s20_qp_13
  Q5(c)(d) (PDF page 9), 9231_s22_qp_13 Q6(c) (PDF page 13), 0580_s25_qp_22
  Q18(b) (PDF page 15), 0606_w23_qp_22 Q4(a) and Q6 (PDF pages 6 and 8),
  9709_w19_qp_33 Q8(i) (PDF page 14), 9701_s18_qp_42 Q1(c) and Q2 (PDF pages
  3 and 4).
- **Symptoms and causes:**
  - A radical radicals.js had read was still refused by the display reader,
    which did not accept "√": (5 − √2)(1 + 3√2) = c + k√2 stayed one garbled
    line ("(5-√2 1)(+3 √2)").
  - radicals.js took a radicand set over several MuPDF lines for a fraction
    under the sign whenever its characters stood on different baselines, so
    the script line of √(x² − 2x + 5) or √(a² − x²) left the radical unread.
  - Integrals were never read: the sign, its limits (small fractions such as
    ⁵⁄₄ drawn with their own short bar, √2, ½a√2) and the integrand stayed a
    dozen loose blocks and a figure.
  - A reaction arrow drawn as one filled shape (Si(s) + 2Cl₂(g) → SiCl₄(l))
    is no glyph, so the equation split at it into two blocks.
- **Rules:** radicals.js compares only full-size characters when deciding
  whether a radicand on several lines is a fraction. expression() writes
  `\sqrt{…}` from the "√" glyph over the glyphs marked `radical`, with a
  script on the last of them. An integral sign is a run of its own; its row
  is the piece beside it on its baseline; limits are runs of small items set
  against its top and its foot (small fractions read from bars of at least
  2 pt); an integral with one limit, or with small ink beside it that no limit
  took, is refused; it anchors a formula like ∑, and the formula must end
  with its differential. A filled shape 0.6–3 em long and under 0.6 em tall on
  the maths axis between two pieces of one row is its arrow, pointing to the
  end with the taller ink; the reaction must still be a whole `\ce` span.
- **Checked:** whole night corpus (77 papers) against main 753bf65 (`out/int-6`):
  8 papers changed, 17 new blocks, every one rendered and compared with its
  page; all improved, none neutral or worse; every removed line is part of a
  new block. Chemistry papers rechecked after the last change. MCQ papers
  with radicals (9702_s23_qp_12, IB Physics) unchanged. Golden lists 627/627.
- **Remaining:** older NewMath papers (9231_s16_qp_11, s18_qp_12, w13_qp_12)
  print limit fractions without a bar in the page evidence, so those
  integrals stay unread; a stand-alone fraction or relation without "=" (9/√3
  and y ∝ 1/√x, 0580_s25_qp_22 PDF pages 15–16) waits for step 4; x = a ± √b
  (0606_w23_qp_22 PDF page 7) reads ± as "!" (glyph identity). Chemistry left
  for chemistry.js or written-layout.js: half-equations with e⁻ are not one
  `\ce` span (9701_w24_qp_42 Q1(c), PDF page 3: the harpoon pair → ← would
  also need reading as ⇌), "X → 2Y" has no element symbols (Q1(a), PDF page
  2), a reaction inside a sentence is not read (9701_s18_qp_42 Q2(f), PDF page
  5), and the catalase arrow is a long stroked shaft with its condition above
  (9700_s19_qp_22 Q6, PDF page 14).

  inside a display are not read. Scripts in fraction parts and displays
  (written-display.js reads `scriptText`, which still gives "3²x") are not
  covered. Bold vectors and column vectors are not addressed. Split
  numerators, subscript fractions, function powers and allele scripts: see
  the next entry.

### Case fractions set as exponents or subscripts; scripts after a word

- **Status:** fixed, awaiting review (branch `night-writtenmath2`)
- **Category and first failing stage:** written notation (written-math.js
  `caseFractions`, scripts.js `scriptRuns`, `writtenScriptRuns`)
- **Source:** Cambridge 9231 s18 Paper 12 Q1, PDF page 2 (y = 4e^{½t});
  9709 w22 Paper 12 Q8 and Q11, PDF pages 12, 18 and 19 (x^{½}, x^{5/2});
  9701 w24 Paper 42 Q1, PDF page 2 (t½); 9231 s16 Paper 11 Q5, PDF page 2
  and 9231 s18 Paper 12 Q9, PDF page 16 (cosⁿx, cosⁿ⁻¹x, secⁿx); 9700 s19 Paper
  22 Q3(d), PDF page 8 (the alleles Hb^A, Hb^S); 9231 s18 Paper 12 Q5(ii),
  PDF page 9 and 9709 s17 Paper 31 Q3(i), PDF page 4 (S_{2n}, e^{−x} once
  the fraction bar's group owns them, branch `night-ownership`).
- **Symptoms and causes:**
  - A small exponent fraction whose numerator MuPDF sets as a line of its own
    lost the numerator: it was a full-size line by its own measure, so the
    bar was refused. The numerator became a stray "1" at the top of the
    question (or in the question before) and the denominator a square:
    "y = 4e²t", "y = 18 − ⅜x" / "² in such a way", "= 3x" / "² − 3x^{−½}";
    silent wrong values.
  - t½ in prose: the comma set against the denominator fell within the bar's
    tolerance and refused it ("t1" / "₂ ,").
  - A script after the last letter of a word was refused, so the raised
    letter joined the word: "cosnx", "cosn⁻¹x", "secnx", "HbA", "HbS".
  - `writtenScriptRuns` skipped blocks a figure owns. Once the fraction
    bar's inline-artwork group claims its numerator and denominator as
    labels, they fell back to Unicode ("S₂n", "e⁻x").
- **Rules:**
  - Digits are small against the row's size (the largest line crossing the
    bar's height within two em of it), so a numerator alone on its line is
    found. Such a numerator joins the line that ends in a full-size letter
    just before the bar, 0.4–1 em below it. The denominator must start the
    next block or the next line of that line's block. The fraction is then
    the letter's exponent, and raised small glyphs set against the
    denominator continue it (`\mathrm{e}^{\frac{1}{2}t}`). The numerator may
    sit in the part before. Without such a line it is left as before.
  - A case fraction whose bar is not above the row's baseline (more than 0.1
    em), set against a letter that starts a word, is that letter's subscript
    (`t_{\frac{1}{2}}`, italic).
  - Ink beside the bar's span (a comma) no longer refuses it; only non-digit
    or full-size ink centred over the bar does.
  - A script after a word takes the whole word as its base when the word is
    an upright function name (`\cos^{n-1}`, `\sec^{n}`; scripts.js
    `mathFunctions`) or an italic symbol starting with a capital (`Hb^{A}`).
    A single raised italic letter counts as a script there. Digit-only scripts
    keep their Unicode form (sin²x).
  - Script runs are read in owned label blocks too: a run stays inside its
    block, so no label leaves its figure. The block-joining passes (case
    fractions, inline notation) still skip owned blocks.
- **Checked:** full-corpus CLI extraction (77 papers) on branch
  `night-ownership` (90e903b, on main 753bf65) against its own output: 8
  papers changed (9231 s16, s18; 9700 s19; 9701 w24; 9709 s14, s17, w11,
  w22), every change compared with a cropped render; golden lines kept as on
  the base (622 of 627; the five lost MCQ equations of 0625 w23 and 9701 s22
  are lost on main too). Also gained: 9709 s14 Paper 11 Q12, PDF page 4
  (x² → x^{½}) and a space dropped before ")" (9709 w11 Paper 32, ln(25/2)).
  Counterexamples unchanged: integral limits ∫₀^{½π} (a lone numerator with
  no letter before the bar), sin²x, tan⁻¹x, ordinals.
- **Remaining:** a numerator with a sign set alone (x^{−½} in 9709 s14 Paper
  11 Q12, PDF page 4) and a denominator set alone (the point (4, ⅔) there)
  are not read. Integral limits stay in pieces. Allele symbols with a
  one-letter base (I^A, X^h) are inline notation's (`lineScripts`); none was
  found in the corpus.

### Nuclear equations with coefficients, the neutrino and a bare photon left in pieces

- **Status:** fixed, awaiting review (branch `night-physics3`)
- **Category and first failing stage:** notation; nuclides (`nuclides.js`
  `nuclides`, `nuclearEquation`; joined by `inline-math.js`
  `joinNuclideEquations`, now also on the written route in `kernel.js`, and
  by `mcq-math.js` for MCQ choices)
- **Source:** night run 2026-12-23 findings. IB Physics May 2025 HL Paper 2
  TZ1 Q8(d), PDF page 19; Cambridge 9702 w11 Paper 21 Q7(b)(ii), PDF page
  15. Follows "Particle nuclides, signed scripts and nuclear-equation
  choices" (its Remaining).
- **Symptoms and causes:**
  - "4 ¹₁p + 2 ⁰₋₁e → ⁴₂He + 2 ⁰₀νₑ + 4γ" was thirteen blocks: the neutrino
    is set as a Times italic v with scripts 0 and 0 and a small low "e",
    and only upright p, n, e, β, γ were particles; the coefficients and the
    bare γ were not terms, so the row could not be an equation.
  - Rows of written nuclear equations were never joined: the equation join
    ran only for MCQ stems and choices. "²³⁵₉₂U + ᵃ_b n → ¹⁴¹ₓBa + ʸ₃₆Kr +
    3 ᵃ_b n" stayed three blocks with its coefficient as text.
- **Rules:**
  - The neutrino base is ν, or an italic v whose mass and atomic numbers
    are both 0. A smaller letter e, μ or τ set 0.1–0.5 em low within 0.2 em
    of its right edge is its flavour: `\ce{^{0}_{0}\nu_{e}}`.
  - A term of a nuclear equation is a nuclide, or a bare γ or ν at full
    size. A whole number at full size on the term's baseline, ending within
    0.5 em before it (its digits touching), is its coefficient.
  - The row is one `\ce` equation only when every glyph is a term's or a
    "+" and there is exactly one "→", alternating in printed order, with at
    least two nuclides. One builder serves the written and MCQ routes.
- **Checked:** full night corpus against int-10 (main d79b628); the
  held-out IB and 9702 dumps (held-int8) hold no other nuclear-equation
  rows. Both equations compared with rendered crops.
- **Remaining:** no antineutrino with an overbar occurs in the corpus or the
  held-out papers, so a bar over ν is not read. The text keeps the italic
  v's meaning as ν only inside a nuclide. Fill-in equations whose scripts
  are answer boxes (9702 s25 Paper 22 Q7(b)(ii), PDF page 17) stay pieces.
- **Change:** `nuclides.js`, `inline-math.js`, `mcq-math.js` (shared
  builder), `kernel.js` (written route); mcq_notation 31, written_notation
  25.

### Relations and lone fractions in sentences left as plain text (E5 step 4)

- **Status:** fixed, awaiting review (branch `night-structure3`). Rendered and
  compared by Claude on 2026-12-23; awaiting the owner's confirmation.
- **Category and first failing stage:** written displays (written-display.js;
  written-layout.js takes the display's box without its label)
- **Source:** Cambridge 9709_s25_qp_12 Q5 and Q11 (PDF pages 6 and 16),
  9231_w21_qp_11 Q3 (PDF page 5), 9709_w24_qp_32 Q2(a) and Q8 (PDF pages 3 and
  10), 0580_s21_qp_41, 0606_w23_qp_22, 9709_s17_qp_31, 9231_s19_qp_21, 9702_s25_qp_22
  Q3(d) and Q4(c) (PDF pages 9 and 11), 9231_s20_qp_13 Q6(d) (PDF page 13).
- **Symptoms and causes:**
  - Only "=" anchored a formula, so "for 0 ⩽ x ⩽ 2π", "x > 0", "a ≠ 0"
    stayed plain text beside the formulas of their sentence, and rows holding
    only a relation ("Show that ln aₙ₊₁ − ln aₙ > 3ⁿ⁻¹ ln 4 for n ⩾ 2.")
    fell apart into a dozen blocks; aₙ beside ">" read as the word "an".
  - A fraction alone in a sentence ("Use Fig. 3.1 to determine the ratio
    I_X/I_Y.") had no anchor: its numerator was filed under the previous part.
  - Modulus bars taller than 1.6 em around a fraction (y = |(10 + x − 2x²)/(2x
    − 3)|, 9231_s20_qp_13 Q6(d), 9231_w21_qp_11 Q7(d), 9231_w24_qp_13 Q6(d),
    PDF page 13 each) were neither read nor counted as unread ink, so the
    formula lost them (on main since E5 step 3).
  - A display block's box included its question label, so the next line of a
    wrapped paragraph (9709_w11_qp_32 Q1) no longer joined it.
- **Rules:** ⩽ ⩾ ≤ ≥ < > ≠ ≈ ≡ are relations like "="; a formula on one of
  them inside a prose line is split from it only on maths evidence (a decoded
  relation symbol, or < > beside an italic or Greek letter); ° is ^{\circ}; a
  two-letter piece beside a relation is an operand. A bar on the maths axis of
  a prose row whose parts carry an italic or Greek letter or a script is a
  fraction anchoring a formula of its own; numeric fractions stay with the
  text route. Upright drawn rules up to 3 em tall pair as modulus signs around
  a fraction whose bar lies between them, on the row found along the pairing
  reach (the sign may open its line); a formula with a tall unread drawn
  upright against it is refused. A display block's box is its row without
  the label.
- **Checked:** whole night corpus (77 papers) against main d79b628
  (`out/int-10`): 30 papers changed, none failed; every new block rendered
  and compared with its page; golden lines keep their content (six now carry
  formula spans or a joined paragraph).
- **Remaining:** x-font papers set ° as a ring operator ("0◦ < α < 90◦",
  9709_w11_qp_32), rows with unread script or Greek pieces (tan³2θ,
  9709_w24_qp_32 Q7(b), PDF page 9; 3ⁿ⁻¹ with a drawn minus, 9231_w21_qp_11
  Q3(a)), π read as "r" in 0606 MMaGreek (0606_s18_qp_11, 0606_s25_qp_12),
  matrices, column vectors and bold vectors.
- **Regression (held-out validator, fixed in `written_layout` 45):** a row
  holding a case fraction became a display and wrote its digits as scripts:
  Cambridge 9231_s11_qp_11 Q11 (OR), PDF page 4, "λ ≠ −3/2" read `λ ≠ −³₂`;
  9231_w13_qp_23 Q2, PDF page 2, "is ½" read `is ₂¹`. The bar is an image
  mask the display does not see, and the text route's case-fraction join
  needs the two MuPDF lines in separate blocks. Rule: small digits over
  small digits at one x (centres within 0.3 em), not set against a letter,
  digit or bracket, are a case fraction: `\frac` inside a formula
  (`$\lambda\neq -\frac{3}{2}$`; held-out 9231_w12_qp_12 Q4, PDF page 2,
  now reads `$\sum_{r=1}^{n}r^{2}=\frac{1}{6}n(n+1)(2n+1)$`, which had ¹₆
  since E5 step 3); outside the formulas ("is ½") the row stays with the
  text route, which joins it as `\frac`.

### Italic variables upright in fonts that keep no italic style

- **Status:** fixed, awaiting review (branch `night-glyphs2`, glyphs 16 → 17,
  page_text 14 → 15); the new λ outline reading awaits the owner's
  confirmation
- **Category and first failing stage:** glyph identity (page text)
- **Source:** Cambridge 9702 s25 Paper 22 Q1(b)(i), PDF page 4 (`E_K`) and
  Q3(d), PDF page 9 (`I_X`); 9702 w24 Paper 42 Q3(b)(iii), PDF page 8 (`L_V`)
  and Q7(c), PDF page 17 (`\pu{3 C}` for 3*C*); 9701 w24 Paper 42 (`K_sp`,
  `K_a`, `K_stab`, `M_r`); 0654 w24 Paper 42 Q8(b), PDF page 15 (`A_r`); 9701
  s13 Paper 11 Q10, PDF page 4 (`\text{mpV}`); 9702 s15 Paper 12 Q30, PDF page
  16 (`\text{mgd}`); 0606 s25 Paper 12 Q11, PDF pages 14–15 (λ read as "m");
  9231 w24 Paper 13 Q7(a), PDF page 14 (Π read as P). Night diagnoses
  `camphys.md` class 1, `mcq2.md` (open items).
- **Symptoms and causes:**
  - The distributor's merged "AllAndNone" font of 2024–2025 Cambridge papers
    and Word's converted TrueType subsets ("TTFB7o00", one per equation) carry
    no italic flag, angle or style name, so every letter was upright:
    `\mathrm{E}_{\mathrm{K}}`, `\text{mpV}`, a capacitance read as a unit.
  - MuPDF's structured-text origin and the device trace of one glyph can
    round apart by a thousandth, so the glyph lost its identity and outline
    (9231 w24 Paper 13 "P₁" for Π₁).
  - A merged-font λ in a third outline version had no reviewed fingerprint.
- **Rules:**
  - In a merged or unstyled font a letter is italic when its outline leans:
    the steep edges (15% of the height or more, leaning under 0.7) lean 0.12
    or more on height-weighted average, or none is vertical and they lean
    0.05 or more, or most of their length leans 0.15–0.35 (k, K, N, R). C, c,
    O, o, e, S, s, ε use the lean of the whole contour (0.08 or more). Z and
    z, and the Greek of a converted Symbol font, lean by design and are left
    undecided. The glyph record gets `italic: true` and the letter a span of
    its own flagged italic.
  - Every engine test of italic glyphs and spans reads `text-styles.js`
    `isItalic` (`italic`, then the italic flag, then the font name).
  - A traced glyph is also found one thousandth away from the text origin.
  - A stepped line's cut drops edge blanks from its text and width.
- **Checked:** whole night corpus (77 papers) against main d79b628
  (out/int-10): 14 papers changed, no failures, golden lines all kept.
  About 70 lines improved (italic variables, a variance s² no longer read as
  a unit in 9700 w24 Paper 42 Q5(b)(ii), `\ce{Cl^{-}}` with the italic l,
  MCQ fractions `\frac{mpV}{RT}`, λ, Π, π/2, two assembled maths rows in 9709
  s25 Paper 12 and 9231 s24 Paper 23, an Arabic letter in 8680 s25 Paper 22).
  Neutral: 9702 s15 Paper 12 Q1, PDF page 4, "E = 3/2 kT" garbled
  differently; 9701 s13 Paper 11 Q5 A, PDF page 3, the italic l of ²⁷₁₃Al
  becomes `$l$` (fragmented before and after). Worse: 9701 w24 Paper 42 Q5,
  PDF pages 12–13, `[Ni(en)₃]²⁺` loses its `\ce{}` markup in five lines,
  because the ligand "en" is printed italic and written chemistry treats
  italic letters as variables.
- **Remaining:** italic ligand abbreviations in written chemistry; a merged
  prime read as "l" (0606 s25 Paper 12, PDF page 7, outline
  `15426e90…a393`) and ratio colon read as "|" (0580 s25 Paper 22, PDF page
  7, `2ed1dcf7…f81d`) are identified correctly but withheld: written maths
  splits `p′(−1) = 21` and `AP : PB = 1 : 3` into fragments with them. Italic
  x, X, y, Y, Q with an asymmetric tail, and fonts named with a style other
  than italic, are not judged.

### Italic variables in written prose left as plain text

- **Status:** fixed, awaiting review (branch `night-chem2`)
- **Category and first failing stage:** written notation (`inline-math.js`)
- **Source:** night run 2026-12-23 findings (camphys class 1, IB class 8).
  Cambridge 9702 w21 Paper 22 Q6(c), PDF page 15 ("the number density n");
  9702 s23 Paper 33, PDF pages 2–11; 9702 s19 Paper 42, PDF pages 16–17; IB
  Physics May 2025 HL Paper 2 TZ1, PDF pages 10 ("10E") and 15 ("(Δs)²");
  9709 s09 Paper 1, PDF page 2; 0580 s21 Paper 41, PDF page 9.
- **Symptoms and causes:** the MCQ route read a lone italic letter as a
  variable; the written route had no such rule, so `time t = 0`, `the period
  T`, `R / kΩ` and diagram labels stayed plain text.
- **Rules:** a lone italic Latin letter in prose (its glyph's italic reading,
  else its font), not bold, full size, not touching other letters and not
  beside an italic word, is a variable formula. Its digit scripts (raised or
  lowered spans, or Unicode scripts already in the text), a coefficient
  printed tight before it on its baseline (`10E`) and a tight Δ or δ (`Δs`)
  are part of it, and so is a standard-state sign printed after it
  (`\Delta S^{\ominus}`). Punctuation inside its italic run ("R,") stays
  text. A lone a or I needs maths beside it (a script, coefficient,
  operator, bracket or following punctuation). A letter joined by a maths
  sign, across numbers, degrees, spaces and function names, to another
  symbol (an italic letter run or a Greek letter) is part of an expression
  and stays for the maths rows: `y = kx − 4`, `f(x)` with italic f, `D − R`,
  `x + iy`, `θ = 1 − cos 2t`. Variables are read last on the page, after
  script runs and case fractions (`writtenScriptRuns`, `caseFractions`),
  which claim their letters first (`x^{\frac{1}{2}}`, `e^{2t}`).
- **Must not change:** upright point labels (A, B, P in physics), units,
  italic emphasis, products (`kx`, `ct`), Greek letters.
- **Checked:** full corpus against int-5; each paper's changes listed and
  sampled against renders across eras (TeX fonts 2009, x-fonts 2017–23,
  MathMagic 2016–24, Arial/Helvetica-Oblique 2011–21, IB 2024–25). Merged
  AllAndNone papers (2024–25 Cambridge) take variables from the glyphs'
  outline italic reading (`glyph.italic`).
- **Change:** `inline-math.js` `italicVariables`; written_notation 26.
- **Remaining:** expressions in maths prose (whole inline formulas), italic
  products, italic Greek letters, an italic a followed by a word ("the
  constant a for which"), a prime after the letter (S ′).

### Greek letters raw in stored written formula spans

- **Status:** fixed, awaiting review (branch `night-chem2`)
- **Category and first failing stage:** kernel (written route publication)
- **Source:** Cambridge 9231 s16 Paper 11 Q4, PDF page 2 (`$θ= 1$`); 9231
  w13 Paper 12; 9709 w11 Paper 32; 9702 w24 Paper 42; 0606 w23 Paper 22.
- **Symptom:** the kernel applied `greekLatex` to each block's formulas for
  its runs, but the written snapshot read the part's own formula map, so
  stored spans kept θ, λ and π as characters.
- **Rule:** the converted formulas are written back to the part's map before
  the snapshot (`greekLatex` is idempotent, so spans already converted by
  the display rows do not change).
- **Change:** `kernel.js`; written_notation 26.

### Padding before a state symbol or a complex ion's bracket; a unit read as a formula

- **Status:** fixed, awaiting review (branch `night-chem2`)
- **Category and first failing stage:** chemistry (`chemistry.js`); written
  notation
- **Source:** Cambridge 9701 s18 Paper 42 Q2, PDF pages 4–5 (`$\ce{2ICl}$
  (g)`); 9701 w24 Paper 42 Q5(b)(i), PDF page 12 (`[$\ce{Ni(NH3)6}$ ]²⁺`); IB
  Physics Nov 2024 HL Paper 2 Q6, PDF page 15 ("1.105 GeV", "in GeV c⁻²").
- **Symptoms and causes:** the thin padding space (U+2009) before a state
  symbol and the hair space (U+200A) before "]" broke the formula pattern.
  "GeV" matched as germanium and vanadium.
- **Rules:** a thin or narrow space before a state symbol is padding; a full
  space is not ("mass of Mg (g)" names grams). Any thin space before a
  complex ion's closing bracket is padding. In written prose a chemistry
  match that is a whole unit (`unitOnly`) or lies inside a numbered quantity's
  unit is not chemistry. A ligand abbreviation in brackets may be printed
  italic and stays part of the formula (`\ce{[Ni(en)3]^{2+}}`, 9701 w24
  Paper 42 Q5, PDF pages 12–13, once glyphs read the italic).
- **Checked:** full corpus; MCQ choices change too (IB Chemistry paper 1:
  `\ce{CO2(g)}`, `\ce{S(s)}`).
- **Change:** `chemistry.js`, `inline-math.js`; written_notation 26,
  mcq_notation 33.

### Spaces around a joined nuclide; quantities beside it

- **Status:** fixed, awaiting review (branch `night-chem2`)
- **Category and first failing stage:** written notation (`inline-math.js`)
- **Source:** IB Physics Nov 2024 HL Paper 2 Q6, PDF pages 15–17
  (`nuclide$\ce{^{131}_{54}Xe}$`, "is 1.105 GeV" left plain).
- **Symptoms and causes:** `joinNuclides` joined the sentence pieces without
  the word space; after a join the block's text no longer matched its glyphs
  in order, so its quantities were not read.
- **Rules:** a joined nuclide keeps a space on each side unless the text is
  set tight against it on its row. Quantities and chemistry are placed with
  the block's existing formula spans and their glyphs left out.
- **Change:** `inline-math.js`; written_notation 26.

### Formula-editor runs interleaved on one baseline; spaces set twice

- **Status:** fixed, awaiting review (branch `night-pagetext`). Rendered and
  compared by Claude on 2026-12-23; awaiting the owner's confirmation.
- **Category and first failing stage:** page text (page-text.js, MuPDF
  evidence)
- **Source:** IB Chemistry May 2011 HL Paper 1 TZ2 Q1, Q2, Q17, Q20–Q22,
  Q27, Q31, Q32 and Q40 (PDF pages 3, 8–10, 12, 14, 17); IB Chemistry November 2024 HL
  Paper 1 (PDF pages 4 and 10); IB Physics May 2012 HL Paper 1 TZ2 Q13, Q20
  and Q25 (PDF pages 8, 12, 15); Cambridge 9231 w23 Paper 12 (1/f(x) > f(x),
  PDF page 15), 9231 s24 Paper 23 (Π₁, (1,6,0), PDF page 16), 9231 w24
  Paper 13 ((5r + k)(5r + 5 + k), PDF page 8), 0580 s25 Paper 22 (nπ cm,
  (5 − √2)(1 + 3√2), PDF pages 8 and 15), 0580 w24 Paper 42 ((3a²c³)⁴,
  PDF page 6), 9709 s25 Paper 12 (sin θ cos θ + 7 cos²θ, PDF page 9),
  9709 w24 Paper 32 (tan³x, `y = \cos 2t`, PDF pages 8–10); spaces: 0625 s19
  Paper 42 Q3(c) (PDF page 5), 0625 s14 Paper 31 Q3(a) (PDF page 4), 8780
  w12 Paper 1 Q5 (PDF page 3).
- **Symptoms and causes:**
  - MathType papers (2010–2014 IB, and Cambridge maths to 2025) draw each
    font run as its own text object. MuPDF returns several lines on one
    baseline whose glyphs interleave in x: "6.0 10" with "×" and "23" as
    other lines, "( )" with the x inside it, "0 12" with its decimal point,
    scripts before their base ("xP" for Pₓ). The layouts then read the pieces
    out of order, lose scripts, or place a bracket pair before its letter.
  - A space glyph drawn twice over itself, or as two half-width glyphs,
    gave a double space ("2.5  A", "30  000 kg", "+87  cm³") that broke
    quantities.
- **Rules:**
  - Two horizontal lines of one size (within 0.85) on one baseline (within
    0.15 em) join when their extents overlap, no full-size glyphs collide, and
    a glyph of one fills at least half of a gap in the other (room taken by
    small glyphs in the gap discounted). Proximity alone never joins.
  - A line on the row's baseline within half an em of a joined row continues
    it, unless either holds prose (a word of three or more lower-case letters
    other than a function name). A line that begins with the script of the
    row's last glyph (within 0.15 em after it) continues the row even in
    prose: MuPDF ends "from 8 ms" before the "⁻¹ to" of 8 m s⁻¹ (9709 s24
    Paper 42 Q1 and Q6(b), PDF pages 2 and 8), and without it the quantity
    reader wrote `\pu{8 ms}`. A row that would reach an equals sign keeps
    only its interleaved lines and their scripts: the written layout reads an
    equation from its pieces (E5 step 3), and a merged formula beside prose is
    not split from it.
  - A smaller line (at most 0.8 of the row's size) raised or lowered 0.12–0.65
    em, each cluster starting in the right part of a base glyph or within
    0.15 em after it (or continuing a script the row holds), is that glyph's
    script and joins the nearest joined row.
  - A joined line reads left to right by glyph position; pieces stacked over
    each other keep their drawn order, and a smaller piece starting in the
    right part of the glyph it overlaps follows it. A run of one span is cut
    where it steps back or another glyph sits in its gap. A line alone is
    reordered only when its full-size glyphs keep MuPDF's order (a script drawn
    before its base moves; "( )x" alone is left to the layouts). Covered spaces
    are dropped and spaces are added only where 0.125 em (0.2 em after a
    script) stays open between glyphs of different lines.
  - Lines printed twice over themselves, vertical lines and lines with Hebrew
    or Arabic text are never joined.
  - A joined line that would begin like a part label with no words after it
    ("(x)" from the "( )" and "x" of f(x)) is left as MuPDF gave it, unless
    one of its lines began so: the written layout took it as part (x)
    (Cambridge 0607 w23 Paper 41 Q2, PDF page 4; page_text 17). "(t) of X"
    (9231 w21 Paper 43, PDF page 10) still joins.
  - Consecutive space glyphs that overlap, or together are no wider than 0.3
    em of the text beside them, are one space. Spaces set apart keep their
    count ("stage 2  A", 9701 s25 Paper 22, PDF page 12; "power =  ...").
- **Checked:** full-corpus CLI extraction (77 papers) against 5bdc3f1
  (glyphs2 on main d79b628, `out/glyphs2-6b`; earlier against 753bf65 and
  d79b628): 30 papers changed, every changed line compared with the render
  or the line dump. Radicals, integrals and fractions on the base are all
  kept (√ 41, ∫ 9; fractions 462 → 465). All golden lines kept except four whose new form is
  equivalent: 0607 s24 Paper 42 Q1(b)(i) (PDF page 3) now reads
  `\pu{1 cm3}` and `\pu{7.86 g}` as the other quantities on the paper do;
  0625 s25 Paper 22 Q14 D, PDF page 7 (`m\Delta` for `m \Delta`) and IB Physics May 2025
  HL Paper 1A TZ1 options A and D (`2(E - \Phi)` for `2 (E-\Phi)`) differ only
  in spaces inside maths. Counterexamples checked: answer-line dots, MCQ
  option columns, two-column text and "( )x" in prose (0606 s25 Paper 12,
  PDF page 7) unchanged or improved; the 9231 w24 Paper 13 Q2 display
  (PDF page 4) and `y = f(x)`, `\sin \alpha = 0.12`, `j(x) = \log(2x)` rows
  keep their formulas. A blank that a stepped line's cut leaves out of the
  text (splitSteppedSpans) is set aside when matching characters to text.
- **Remaining:** "8 m s⁻¹" reads `\pu{8 ms-1}` (and "a m s⁻²" in 0606 w23
  Paper 22, PDF page 9, `\pu{ms-2}`): MuPDF gives no space between m and s
  (a 0.11 em kern), so the quantity reader keeps "ms". The "v" of "v m s⁻¹" there (Q6(b)) fills
  under half of its gap and stays a line of its own, as before. Charges set in two fonts give `Ni^{2}^{+}` in chemistry.js (already on
  main in IB Chemistry May 2025 HL Paper 1A TZ1, PDF page 19); IB Chemistry
  May 2011 Q32 B and D now show it. Column vectors, moduli drawn as rules and
  "Var(X)" with a kerned V (gap below −0.03 em) stay in pieces. The PDF.js
  provider is unchanged.

### Unit symbols set together before a negative power ("ms⁻¹", "kmh⁻¹")

- **Status:** fixed, awaiting review (branch `night-physics4`)
- **Category and first failing stage:** notation; quantities
  (`quantities.js`, both routes, and every `unitOnly` reader)
- **Source:** night run 2026-12-23. Cambridge 9709 s24 Paper 42 Q1, PDF
  page 2, and Q6(b), PDF page 8; 0606 w23 Paper 22 Q7, PDF page 9; 0606 s18
  Paper 11 Q8, PDF page 10. Held out: 9709 s22 Paper 43; 0606 w17 Paper 23.
- **Symptoms and causes:**
  - "8 m s⁻¹" became `\pu{8 ms-1}` (per millisecond). The typesetter puts
    a 1.3 pt kern (0.11 em) between m and s and no space glyph, so page
    text reads "ms⁻¹", a valid prefixed unit.
  - "1.25 kmh⁻¹" (0606 s18 Paper 11 Q8) is printed with m and h touching (no
    gap at all) and was left as text: "kmh" is not one unit.
- **Rules:** chosen from the printed convention, not glyph gaps, because the
  gap is absent in some papers (kmh⁻¹, 0 pt) and a page-wide space at
  0.11 em would split kerned words.
  - A unit set directly against the one before it under a negative power
    joins the compound ("kmh⁻¹" → `\pu{km h-1}`, "kgm⁻³" → `\pu{kg m-3}`).
  - A run of letters before a negative power that is one unit stays one
    (`\pu{mm-1}`, `\pu{mol-1}`), except "ms": a rate per millisecond is not
    written ms⁻¹ in these syllabuses, so "ms⁻ⁿ" is m s⁻ⁿ. Every "ms" with a
    negative power in the corpus and held-out output is a speed or
    acceleration; every "ms" without one is a time ("45 ms", "5 ms cm⁻¹"),
    and those stay milliseconds.
- **Checked:** full night corpus against int-16p (main c225448); the
  held-out 9709 s22 Paper 43, 0606 w17 Paper 23 and 9702 w16 Paper 13 rerun
  for their ms lines.
- **Remaining:** 9709 s24 Paper 42 Q6(b), PDF page 8: the italic v before
  "m s⁻¹" is lost in page text (an undecodable glyph), so the output reads
  "a speed of $\pu{m s-1}$".
- **Change:** `quantities.js` (`gluedToken`, `separated`); mcq_notation 34,
  written_notation 27.

### Italic labels, possessives and amounts read as variables

- **Status:** fixed, awaiting review (branch `night-chem3`)
- **Category and first failing stage:** written notation (`inline-math.js`
  `italicVariables`), from written_notation 26
- **Source:** night run held-out validation (reports/validator2.md).
  Cambridge 0580 s10 Paper 41 (file `0580_s10_qp_41 (1).pdf`), PDF pages
  2–19: the italic answer labels "Answer(a)" became `Answer($a$)` (49
  labels; Q9(a)(i), PDF page 14). 0580 w13 Paper 41, PDF pages 2–19: the
  italic margin text "For Examiner′s Use" became `Examiner′$s$`; Q8(c), PDF
  page 15: "spends $x" became `$$x$`.
- **Symptoms and causes:** the emphasis test looked for an italic word
  beside the letter across spaces only, not across the upright brackets of
  "Answer(a)", and the bracket then counted as maths beside a lone a. The
  apostrophe, read as ′, left the s of "Examiner′s" alone. A variable after
  a text currency sign put a formula delimiter against the sign.
- **Rules:** a lone italic letter whose brackets touch an italic word is a
  label or emphasis; a letter joined to a word by an apostrophe or prime is
  part of the word; a letter (with its coefficient) printed after a currency
  sign stays text.
- **Checked:** night corpus against int-17 and the held-out set against
  held-int16.
- **Change:** `inline-math.js`; written_notation 28.

### Primes, ratio colons and combined drawn operators unread or splitting rows

- **Status:** fixed, awaiting review (branch `night-glyphs3`, glyphs 17 → 18,
  written_layout 44 → 45); the new outline and drawn-shape readings await
  the owner's confirmation
- **Category and first failing stage:** glyph identity (page text); display
  rows (written layout)
- **Source:** Cambridge 0606 s25 Paper 12, PDF page 7 (`pl(-1)=21` for
  p′(−1) = 21); 0580 s25 Paper 22, PDF page 7 (`AP|PB=1|3`); 9709 w24 Paper 32
  Q11(a), PDF page 16 (f′(x)); IB Chemistry HL Paper 1 Nov 2024 Q4 D, PDF
  page 4 (the exponent minus of 10⁻³) and Q18 B, PDF page 10 (−50.0 × …);
  IB Chemistry HL Paper 1A TZ1 May 2025 Q31 A and C, PDF page 17. Night
  reports `glyphs2.md` (withheld entries) and `mcq2.md` (open items).
- **Symptoms and causes:**
  - The merged font's prime and ratio colon print as "l" and "|". Read
    correctly, they split their rows into fragments: written display rows
    accepted neither ′ nor a colon.
  - A thinner exponent minus had no reviewed shape; the MCQ fraction guard
    refused Q4 D.
  - A "−" and a "×" painted as one filled path (Q18 B, Q31) were wider than
    a glyph and matched no shape, so they stayed a drawing (a figure in Q31
    A). Drawn glyphs read on one line were set as one run at its first gap,
    and a span was not split when a character box reached under the drawing
    or a blank followed the span.
- **Rules:**
  - Outline entries read the merged font's prime (′) and ratio colon (:),
    and a path entry the thinner minus.
  - A filled path whose subpaths stand apart (gap at least a fifth of their
    height), each group a reviewed shape, is those glyphs; otherwise it stays
    one path.
  - Drawn glyphs with printed text between them fill separate gaps; only the
    line's last drawing takes a space after it. A span splits around a
    drawing by its characters' middles, and a blank starting where it ends is
    not its own.
  - A display row reads a prime after a letter or ")" (LaTeX `'`), and a
    colon set alone between two maths terms as a ratio.
- **Checked:** whole night corpus (78 dumps) against main 5ce481d
  (out/int-19, run glyphs3-7b): five papers change, every line an
  improvement; golden 627/627. Held-out set against out/held-int19 (run
  held-glyphs3-7b): only 9702 w16 Paper 13, PDF page 20, changes; it reads
  the decay chain's drawn arrows in their gaps ("→Q →", was "→→ Q"). See
  `reports/glyphs3.md`.
- **Remaining:** a ratio inside one prose line (0580 s16 Paper 22 "AP : PB =
  2 : 1") stays prose. ν printed as Times italic "v" (IB Physics) is the v
  glyph itself, so outline evidence cannot settle it; nuclide context reads it
  (physics3).

### Italic variables wrapped one at a time inside unformatted maths rows

- **Status:** fixed, awaiting review (branch `night-chem3`)
- **Category and first failing stage:** written notation (`inline-math.js`
  `italicVariables`)
- **Source:** night run 2026-12-23. Cambridge 9709 s17 Paper 31, PDF page 13
  ("2 sin($x$ −30°), … 2 sin(x −30°)−cos x … R sin(x −α)"); 0580 w24 Paper
  42, PDF page 5 ("($3a$ + 2)cm" beside the label "a cm"); 9231 s18 Paper
  12, PDF pages 2, 15, 20–21; 9709 s09 Paper 1, PDF page 1.
- **Symptoms and causes:** a letter was left whole for the maths rows only
  when an operator joined it to another italic letter. A letter whose
  siblings were numbers or function names ("x − 30°", "3a + 2", "sin x")
  was wrapped alone, so one line mixed one variable formula with plain
  siblings.
- **Rules:** within one side of a relation, a letter joined by a sign
  (+ − × ÷ · ±) to a number, or a function name applied to it or beside it,
  is a term of an expression and stays plain like its siblings. A relation,
  comma, semicolon, full stop or slash ends the side (`$t$ = 0`, `$x$ ≥ 0`,
  `$t$ / s`, `$x$ / 10⁻² m` stay variables; the raised −2 reads as a sign and
  a number in the text). A quantity set over its unit keeps its variable
  inside a function (`lg ($L$ / 10³⁰ W)`). A lone italic a or I followed by
  "and" or "or" is a variable, not the article (`the constants $a$ and $b$`).
- **Rejected:** treating a letter set tight against a bracket (the f of
  f(x)) as a function made E(X) plain beside Var($X$) and B(n, $p$) in
  9709 s23 Paper 62, so argument letters of upright function letters keep
  their wrap.
- **Must not change:** relations, axis labels with units, a sign before a
  lone variable (`+$Q$`), hyphenated words (`$x$-axis`).
- **Change:** `inline-math.js`; written_notation 29.
- **Remaining:** the whole expression is not built as one formula; that
  waits for the maths rows. "$I$-V" stays partial where the V is not read
  as italic; "f($k$)+ f(k + 1)" (9231 s18 Paper 12, PDF page 2) keeps one
  argument plain where a sign and number join it.

### A standard-state sign's subscript set on a line of its own (E⦵cell, ΔH⦵f)

- **Status:** fixed, awaiting review (branch `night-chem3`)
- **Category and first failing stage:** page text (`page-text.js`
  `joinInterleavedLines`); written and MCQ notation
- **Source:** Cambridge 9701 w24 Paper 42 Q1, PDF page 2 ("give the E⦵ /
  cell value"); IB Chemistry May 2025 HL Paper 1A TZ1, PDF page 12 ("ΔH⦵ /
  f, of a compound", "ΔH ⦵ / c , of its elements").
- **Symptoms and causes:** MuPDF starts a new line at the lowered "cell" or
  "f" under or after the raised ⦵, and the rest of the sentence on the
  original baseline goes with it, so the label and the sentence's end
  became a separate block. The continuation rule for script-led lines
  applied only to formula-editor rows and only after a full-size glyph. In
  the MCQ route, a padding space between ΔH and ⦵ kept `scriptClusters`
  from reading "ΔH ⦵c".
- **Rules:** a line that begins with the script of another line's last
  full-size glyph, or with a script following or set under that glyph's own
  script, continues it on its baseline, prose lines included. A raised and
  a lowered script with no base glyph before them are a case fraction and
  do not join (`\frac{1}{3}\pi`). A lowered label of up to four letters or
  digits after or under the sign is its subscript, upright
  (`E^{\ominus}_{\text{cell}}`, `\Delta H^{\ominus}_{\text{c}}`), also across a
  padding space before the sign.
- **Checked:** full night corpus against int-19 (main 5ce481d) and the
  held-out set against held-int19. The join also turns many prose lines
  whose formula row began with a script into one line that the written
  layout then reads ("Solve $c^{2}-c-56=0$.", "solve $5x^{2}-4x-3=0$"), and it
  completes chemistry lines whose charge started a line of its own
  ("HCO₃" / "⁻ (aq)", "C₆H₅NH₃" / "⁺"); a reaction line read whole in the MCQ
  route now joins a charge's number and sign drawn in two fonts
  (`Mn^{2+}`, not `Mn^{2}^{+}`).
  A script with a third line's small glyph over or under it, or digits
  stacked over digits, are a case fraction and do not join (`x^{\frac{5}{2}}`,
  "−³₂π"). Lines read whole exposed three habits, now fixed: a span in a
  Monotype font (SymbolMonotype) counted as fixed pitch, so its line never
  joined a paragraph; an element symbol set in italic (iodine's serif I) and
  the l of (l) became `$\mathit{…}$` inside `\ce`; a label before an
  equation ("Step II:", "vanadium:") went inside `\ce`.
- **Change:** `page-text.js`, `inline-math.js` (`standardStates`),
  `scripts.js` (`scriptClusters`), `mcq-math.js` (`reactionLatex` and the
  reaction-line rule), `paragraphs.js`; page_text 18, mcq_layout 35,
  written_layout 46, written_notation 29, mcq_notation 35.
- **Remaining:** "∆Hr" with ⦵ as a separate script-only line (IB May 2025
  HL Paper 1A, PDF page 16); the IB print "E⦵ cell" with "cell" on the
  baseline is left as printed. A label stays inside `\ce` when the equation
  after it does not read as one (x-ichem "Step I:", whose "(ag)" is a
  misprint of "(aq)").

### Neutral complexes and spaced complexes left in pieces

- **Status:** fixed, awaiting review (branch `night-chem3`)
- **Category and first failing stage:** chemistry (`chemistry.js`)
- **Source:** IB Chemistry specimen (night corpus `x-ichem`) Q10, PDF page
  6: "[Cr (H₂O)₄ Cl₂ ]⁺", "[Cr (H₂O)₃ (OH)₃ ]", "[Cr (NH₃)₆ ]³⁺" became
  `[Cr $\ce{(H2O)4}$ $\ce{Cl2}$ ]⁺`.
- **Symptoms and causes:** the complex pattern needed a charge after the
  bracket and no space between the parts inside it, so a neutral complex
  and a complex typeset with gaps were read part by part.
- **Rules:** a square bracket holding a metal with a bracketed ligand is a
  neutral complex even without a charge (`\ce{[Pt(NH3)2Cl2]}`,
  `\ce{[Cr(H2O)3(OH)3]}`); a bracket without a charge whose first element is
  a non-metal stays a concentration (`[NO₂]²`, `k[CO]`, `[CH₃COOH]`). Spaces
  between the parts of a complex, or before its closing bracket, are
  padding.
- **Change:** `chemistry.js`; written_notation 29, mcq_notation 35.

### Half-equations with e⁻ left in pieces

- **Status:** fixed, awaiting review (branch `night-structure4`). Rendered and
  compared by Claude on 2026-12-23; awaiting the owner's confirmation.
- **Category and first failing stage:** chemistry notation (chemistry.js,
  both routes) and written displays (written-display.js)
- **Source:** Cambridge 9701_w24_qp_42 Q1(c), PDF page 3: five electrode
  half-equations, e.g. SO₄²⁻ + 4H⁺ + 2e⁻ ⇌ H₂SO₃ + H₂O.
- **Symptoms and causes:** each half-equation was two text lines,
  `$\ce{SO4^{2-}}$ + $\ce{4H^{+}}$ + 2e⁻ →` and `← $\ce{H2SO3}$ + $\ce{H2O}$`.
  `chemicalSpans` had no token for the electron, so the chain broke at e⁻
  and the display was refused; the ²⁻ of SO₄²⁻, set as a run of its own, was
  joined to its formula with a space.
- **Rules:** an electron (e⁻, 2e⁻) is a weak token: it joins an equation's
  chain and is never chemistry alone. In a reaction display a charge set as
  a run of its own touches its formula. The stacked harpoon pair is already
  read as ⇌.
- **Checked:** night corpus against main 28ed724 (`out/int-20`) and the
  held-out set against `out/held-int20`: 9701_w24_qp_42 (five half-equations)
  and 0654_w24_qp_42 PDF page 21 (`\ce{2Cl^{-} -> Cl2 + 2e^{-}}`) changed,
  rendered and compared with their pages; no other chemistry or MCQ paper
  changed; golden lines kept.
- **Remaining:** "X → 2Y" without element symbols (Q1(a)), a reaction inside
  a sentence (9701_s18_qp_42 Q2(f)), the catalase arrow (9700_s19_qp_22 Q6).

### Bold vectors and matrices written as plain letters; a matrix power read as a unit

- **Status:** partly fixed, awaiting review (branch `night-structure4`).
  Rendered and compared by Claude on 2026-12-23; awaiting the owner's
  confirmation.
- **Category and first failing stage:** written displays (written-display.js)
  and written notation (inline-math.js)
- **Source:** Cambridge 9231_s20_qp_13 Q7, PDF page 14 (r = −5j + λ(5i + 2k));
  9231_w13_qp_12 Q7, PDF page 3 (A², B⁴ + 2B² + 3I).
- **Symptoms and causes:** formula spans wrote bold letters as plain
  variables (`$r=-5j+\lambda(5i+2k)$`); "A²" with a bold A was read as
  ampere squared (`$\pu{A2}$`), and B⁴ stayed plain text.
- **Rules:** a bold Latin letter in a display formula is `\mathbf{}`; a
  raised number on a bold letter is a matrix power (`\mathbf{A}^{2}`); a
  bold letter in text that is not bold is never a unit.
- **Checked:** night corpus against `out/int-20` and the held-out set against
  `out/held-int20`: bold r, i, j, k, a, b in 9231_s20, s22, w21, w23 and
  held-out 9231_w12_qp_12, 9231_w21_qp_13, 0606_w17_qp_23; matrix powers in
  9231_w13_qp_12, 0580_s16_qp_22 and held-out 9231_s11_qp_11 (A⁵); each
  rendered and compared with its page. A bold unit after its number stays
  one (0580_s21_qp_41 "1944 km/h²"); golden lines kept.
- **Remaining:** a lone bold letter in prose (the matrix B, 3I) stays plain:
  Cambridge chemistry prints compound labels bold too, so boldness alone is
  not maths evidence. P and D in "A^n = PDP⁻¹" (9231_s18_qp_12 Q11). Matrices
  and column vectors in tall brackets are not read.

### Degree sign printed as a ring operator

- **Status:** fixed, awaiting review (branch `night-structure4`). Rendered and
  compared by Claude on 2026-12-23; awaiting the owner's confirmation.
- **Category and first failing stage:** written displays (written-display.js)
- **Source:** Cambridge 9709_w11_qp_32 Q6(i), PDF page 2: "0◦ < α < 90◦".
- **Symptoms and causes:** the older MathSymb font prints the degree sign as
  "◦" (ring operator code), small and raised; the formula reader did not
  know the character, so the relation stayed plain text.
- **Rules:** a small raised ring (◦, ∘ or °) directly after a number is a
  degree sign, `^{\circ}`.
- **Checked:** night corpus against `out/int-20` and the held-out set against
  `out/held-int20`: only 9709_w11_qp_32 Q6(i) changed (rendered and compared
  with its page).
- **Remaining:** "360◦about" in prose (9709_s09_qp_1) keeps the ring in the
  text route; Q6(ii) "cos 2θ + 3 sin 2θ = 2, for 0◦ < θ < 90◦" is not read
  (a prose row whose formula starts with a function name).

### Merged-font x, y and z read upright beside italic variables

- **Status:** fixed, awaiting review (branch `night-glyphs3`, second commit;
  glyphs 18 with the entry above, page_text 17 → 18)
- **Category and first failing stage:** glyph identity (italic from
  outlines); page text (span order)
- **Source:** Cambridge 0580 w24 Paper 42 Q4(a), PDF page 8 ("$w$°, x°, y°
  and z°"); 0580 s25 Paper 22, PDF pages 4, 5, 13 and 15–17; 9709 s25 Paper
  12 and w24 Paper 32; 0606 s25 Paper 12; 9702 w24 Paper 42, PDF pages 6
  and 12–14 ("a distance x"). Night report `chem2.md`.
- **Symptoms and causes:**
  - The merged AllAndNone fonts keep no italic style, so each letter's
    outline decides (outlineItalic). An italic x's diagonals cancel, an
    upright Z or z leans by its diagonal (Z and z were left undecided), and
    an italic y's tail pulls its edges back: x, y and z read upright while
    P, h and w beside them read italic.
  - An italic letter takes a span of its own. A line drawn out of reading
    order (9709 w24 Paper 32, PDF page 2, the x of "(9 − 3x)²" painted after
    ")") then read ")x", since spans keep their drawing order.
- **Rules:**
  - x, X, z, Z and y are italic when the top tenth of the outline lies 0.1
    of its height or more right of its bottom tenth, at both extremes (x, X,
    z, Z) or at the left one (y). x, X and y keep the edge rule too; Z and z
    take only this one. Over the corpus, crossed letters measure at least
    0.163 and 0.115 italic, at most 0.110 and 0.035 upright; y measures at
    least 0.125 italic, at most −0.029 upright.
  - Spans of one font and size, split only by a leaning letter and drawn
    out of reading order side by side, are read left to right.
- **Checked:** whole night corpus against out/int-19 (run glyphs3-8b, and
  glyphs3-7b for the first commit alone): ten papers change, every changed
  line a lone x, y or z now set as a variable (and 9709 w24 Paper 32, PDF
  page 8, "for tan x ≠ 0." joined into one formula). Golden 623/627: the four
  lines lost record x or y upright in prose ("Find the value of x when
  $y=e^{25}$."), which the papers print italic. Held-out set against
  out/held-int19 (run held-glyphs3-8b): 0580 s10 Paper 41, 0580 w24 Paper 32
  and 9709 s13 Paper 33 change in the same way.
- **Remaining:** Q is not decided this way: an italic sans Q (9702 w24 Paper
  42 formulae page) measures like an upright one. A letter joined to a word
  ("zis deﬁned by z=", 9709 s13 Paper 33) stays text.

### MathMagic Greek letters, primes and tall parentheses read as Latin letters (MMaGreek, MMEtc, MMVariableA)

- **Status:** fixed, awaiting review (branch `night-glyphs4`, glyphs 19 → 20,
  written_layout 48 → 49); the new outline readings await the owner's
  confirmation
- **Category and first failing stage:** glyph identity (page text); display
  rows (written layout)
- **Source:** night vision audit (`cv/AUDIT.md`, "Greek letters and primes
  decoded as Latin letters"). Cambridge 0606 w17 Paper 23 Q5(i)–(ii), PDF
  page 6 (λ as "m", μ as "n"), Q7(ii), PDF page 9 (t = π/4 as `\frac{r}{4}`),
  Q9(i), PDF page 12 (tall parentheses as "c … m"); 0606 s18 Paper 11 Q4(i),
  PDF page 6 (π/3 as `\frac{r}{3}`); 0606 s22 Paper 11 Q3(c), PDF page 5
  (f′ as "fl").
- **Symptoms and causes:**
  - MathMagic's later fonts (MMaGreek-Italic, MMaGreek-Regular, MMEtc,
    MMVariableA, 2016–2023) print Greek letters, the prime and tall
    parentheses as Latin codes. Their font names are not those of the 9231
    MathMagic maps, and no reviewed outline matched them.
  - Read correctly, π alone over a digit was refused as a stacked fraction's
    term (terms needed a Latin letter or digit), so "t = π/4" fell into
    pieces; and the prime, set in a font of its own, was refused as a display
    piece by itself (it needed a letter before it within its own piece).
- **Rules:**
  - Outline entries read MMaGreek α θ λ μ π (italic and regular), the MMEtc
    prime, and MMVariableA "c" and "m" as ( and ).
  - A stacked fraction's term may be a Greek letter alone. A prime that
    opens a display piece is accepted; one after a non-letter within a piece
    is still refused.
- **Checked:** whole night corpus against out/int-24 (run g4-1b): 4 papers
  change, all improvements (0606 s18 Paper 11 π and θ; 0606 s25 Paper 12 and
  0606 w23 Paper 22 rows with π/2 and π/4 now whole; 0580 s21 Paper 41 the
  set complement (B ∪ S ∪ C)′); golden 627/627. Held-out set against
  out/held-int24 (run held-g4-1b): 0606 w17 Paper 23, 0606 s22 Paper 11 and
  0625 s17 Paper 63 change, all improvements.
- **Remaining:** where a line now holds a whole display built from several
  source lines (0606 s22 Paper 11, PDF pages 7, 12 and 14), lone variables in
  its prose ("values of k", "point P") are no longer set as $k$, $P$: their
  offsets are counted over the source lines (fixed in the next case, "Prose
  variables lost beside a rewritten display"). Decoded Greek in prose (λ, θ)
  stays plain text. The MathMagic bracket pieces (MMVariable J K L N O P) are
  the next class.

### Prose variables lost beside a rewritten display or stacked fraction

- **Status:** fixed, awaiting review (branch `night-vars`)
- **Category and first failing stage:** written notation (`inline-math.js`
  `placeLineItems`)
- **Source:** night run 2026-12-23. Cambridge 0606 s22 Paper 11, PDF pages 7,
  12 and 14 ("values of k", "where a and", "the point P with coordinates
  (p, −1)"); 9231 s22 Paper 13, PDF page 11 ("the polar equation of C",
  C set in italic); 0580 s21 Paper 41, PDF page 4 ("The volume, V, of a cone
  with radius r and height h").
- **Symptoms and causes:** a lone italic letter is found on its source line
  and placed into its block's text by matching the whole text, without
  spaces, to the source lines exactly once. Where structure has rewritten
  part of the block (a stacked fraction stored as π/4 where the source reads
  π then 4, a display row drawn from several source lines in another order),
  that match fails and every variable of the block was dropped, so its prose
  lost $k$, $P$, $C$ while the same paper's other sentences kept them. Each
  structure fix that joins a row more widely removed more of them.
- **Rule:** when the exact match fails, each item is found by its unchanged
  source neighbours: the shortest stretch around it (from two characters on
  each side up to eight) that occurs exactly once in the stored text, or
  failing that the stretch before or after it alone (from three characters).
  Its own characters must be unchanged; a letter inside a rewritten stretch,
  or inside a formula already placed there, stays as it was. A stored text
  that matches its source more than once is still not placed. Scripts found
  the same way count as unplaced only when they cannot be found.
- **Checked:** whole night corpus against out/int-25 (run vars-r1): 22 papers,
  68 lines change, every one a lone variable newly wrapped in prose beside a
  display or stacked fraction; no line loses a wrap or changes otherwise.
  Golden 623/627: the 4 changes are "The curve C has equation …" and "the
  polar equation of C" (9231 s20 and s22 Paper 13, w24 Paper 13), now $C$
  as in every other sentence of those papers; C is italic in the source.
  Held-out set against out/held-int25 (run held-vars-r1): 16 papers, 26
  lines, all newly wrapped variables, including the three 0606 s22 Paper 11
  lines above.
- **Remaining:** the detector still reads each source line alone, so a letter
  whose sign and number are on the next line is wrapped ("that $x$ - 2 is a
  factor", 0606 s25 Paper 12, PDF page 6), and "arg" is not a function name
  ("arg $v$ = arg u + ⅓π", 9709 w19 Paper 33). These lines were never placed
  before, so these detector limits were hidden there. Both fixed in "Terms
  of one expression wrapped one at a time across source lines".

### Matrices and column vectors in tall brackets left in pieces

- **Status:** partly fixed, awaiting review (branch `night-matrices`,
  written_layout 49 → 50, then 50 → 51 for the follow-ups below). Rendered
  and compared by Claude on 2026-12-23; awaiting the owner's confirmation.
- **Category and first failing stage:** written displays (written-display.js)
- **Source:** night vision audit (`cv/AUDIT.md`, "Matrix or column vector
  fragmented"). Cambridge 9231 s24 Paper 23 Q8(b), PDF page 17 (A with
  entries ½ and 1/12 read as `\frac{11}{2}`, `\frac{21}{12}`); 9231 w13
  Paper 12 Q6–Q8, PDF page 3 (M, Mx, x, B, the plane Π₁); 9231 s16 Paper 11
  Q10–Q11, PDF pages 3–4; 0580 s16 Paper 22 Q22, PDF page 9; 0580 w24 Paper
  42 Q6(b), PDF page 12 (MN→).
- **Symptoms and causes:** the entries of a matrix or column vector are
  separate lines between a pair of tall brackets. No display construct read
  them, so each entry, and each bracket, became a line of its own; stacked
  entries of different rows were paired as fractions ("11/2" from 1 over ½).
- **Rules:**
  - A "(" and the nearest ")" on its baseline enclose a grid when two or
    more rows of entries, at one pitch (at most 1.9 em), lie between them
    and the brackets reach the rows. Entries may be fractions (a bar wholly
    inside the brackets); smaller pieces must be scripts of an entry.
  - Cells are a row's glyphs closer than half an em, so one line may hold
    several entries ("k k"); columns are cells that overlap across rows.
    A row with two cells in one column, a cell that does not read as an
    expression, or other text between the brackets over the rows rejects
    the grid.
  - A thin bar (drawn rule up to 2pt, one-pixel image mask) between the
    rows that no entry uses marks a bracketed fraction: tan⁻¹(2a/(1 + a²)),
    (dy/dx), ln(3x² + 16) over x + 2 stay as they were. A bracket on a row
    of the grid must be that grid's middle row (a bracket of a numerator is
    not a grid's).
  - The grid is `\begin{pmatrix} … \end{pmatrix}` on the row beside the
    brackets (its centre when nothing stands beside them).
  - Follow-ups (written_layout 51): brackets are found again after each
    grid, so a line holding ")(" serves two matrices side by side; a bracket
    may be set in pieces (⎛ ⎜ ⎝, or the Symbol corporate codes U+F8EB–F8F8)
    stacked from a top to a bottom piece; a line running into the brackets
    on a row's baseline gives the glyphs inside to that row (the "−" of −1
    set in the line "B = −"); a script joins the nearest row. A matrix alone
    anchors a sentence without a relation ("Translate triangle T by the
    vector (0; −2)."), and a page of such sentences is read. A row reaches
    every piece of a line it already holds, across the wide spaces an editor
    sets ("OA = (…),     OB = (…)     and     OC = (…)."). Bold capitals just
    before a relation are matrices, however many (CAB = …).
- **Checked (follow-ups):** night corpus against `out/int-28` (run mx-f3):
  11 papers change, all matrices or vectors now whole, each rendered and
  compared with its page (0580 s25 Paper 22 Q5(a), w24 Paper 42; 0607 s24
  Paper 42 Q8(b); 9231 s16 Paper 11 Q11; s20 Paper 13 Q4 B, C and CAB; s22
  Paper 13 Q2 and Q5(b); w13 Paper 12 Q6; w21 Paper 11 Q4; w23 Paper 12 Q3;
  9709 w22 Paper 12; w24 Paper 32 Q9); golden 627/627. Held-out set against
  `out/held-int28` (run mx-h3): 0580 w24 Paper 32, 0606 s22 Paper 11, 9231
  s11 Paper 11 (pieced brackets, M 4×4 and A), 9231 w12 Paper 12 (A, M and a
  vector) and 9231 w21 Paper 13 Q4, all whole.
- **Checked:** night corpus against `out/int-25` (run mx-f2): 11 papers
  change, every change a matrix or vector now read whole (0580 s16 Paper 22,
  s25 Paper 22, w24 Paper 42; 9231 s16 Paper 11, s18 Paper 12, s20 Paper 13,
  s22 Paper 13, s24 Paper 23, s25 Paper 24, w13 Paper 12, w24 Paper 13); each
  rendered and compared with its page; golden 627/627. Held-out set against
  `out/held-int25` (run mx-h2): 0606 s22 Paper 11 (three column vectors in a
  sentence), 0607 w23 Paper 41 (p, q) and 9231 w12 Paper 12 (Mx) read whole.
- **Remaining:** grids inside a sentence whose words follow or precede
  several vectors (9709 s14 Paper 11 Q8, s21 Paper 31 Q8, w24 Paper 32 Q9),
  two matrices side by side (9231 w21 Papers 11 and 13 Q4), an entry with a
  raised −1 (9231 s22 Paper 13 Q5(b)), and brackets set from MathMagic
  pieces (J K L N O P) stay in pieces. In 0606 s22 Paper 11, PDF page 8, the
  sentence holding the vectors no longer sets a and b as variables.

### Tall bracket and brace pieces read as letters J K L N O P, Z [ \ ] (MathMagic MMVariable)

- **Status:** fixed, awaiting review (branch `night-glyphs4`, glyphs 20 → 21,
  page_text 20 → 21); the new outline readings await the owner's confirmation
- **Category and first failing stage:** glyph identity; page text (piece
  stacks)
- **Source:** night vision audit (`cv/AUDIT.md`, "Tall bracket pieces read as
  letters"). Cambridge 0606 s18 Paper 11 Q4(i), PDF page 6 ("(π/12, 2)" as
  `J | N | KK | OO | L | P`), Q7(i), PDF page 9 (a matrix), Q9(ii) and Q12,
  PDF pages 12 and 16; 0606 w17 Paper 23 Q9(ii)–(iii), PDF page 13; 9231 w21
  Paper 43, PDF page 4 (the brace of a piecewise F(x)).
- **Symptoms and causes:** MathMagic's MMVariable font draws a tall bracket
  or brace as pieces stacked at one x, each a run of its own, with letter
  codes (J K L for ⎛ ⎜ ⎝, N O P for ⎞ ⎟ ⎠, Z [ \ ] for ⎧ ⎨ ⎩ ⎪). The letters
  were read as text, one line per piece.
- **Rules:**
  - Outline entries read the ten pieces.
  - A whole stack of pieces read from reviewed outlines (top, extensions,
    middle for a brace, bottom; touching, at one x, in runs holding nothing
    else) is one bracket glyph "(", ")", "[", "]", "{" or "}": the stack's
    box, its baseline a quarter em below the middle, as a formula editor's
    single tall glyph. Symbol-font pieces stay pieces: the multiple-choice
    layout assembles those itself (mcq-math.js), and joining them broke IB
    Physics Nov 2024 HL Paper 1 Q1 B and D in a trial.
  - These brackets arrive at the written layout as ordinary "(" ")" "{"
    glyphs, like MMVariableA's single tall glyphs, for matrices() in
    written-display.js.
- **Checked:** whole night corpus against out/int-28 (run g4-4b): only 0606
  s18 Paper 11 changes. Its bracket letters are gone, and the first matrix
  row now falls in its own question (Q7). Golden 627/627. Held-out set
  against out/held-int28 (run held-g4-4b): 0606 w17 Paper 23 Q9(iii) reads
  `\int(\frac{\ln x}{x^{4}})dx.`, and 9231 w21 Paper 43 reads the brace as
  "{".
- **Remaining:** what the brackets hold is still in pieces.
  - The 0606 s18 Paper 11 Q7(i) matrix (PDF page 9; bracket baseline 83.8,
    rows 76.3 and 91.2) never reaches matrices(), because no display is
    found there.
  - matrices() refuses "(π/12, 2)" on purpose (a bracket of its row).
  - The 9231 w21 piecewise rows wait for a brace layout.

- **Remaining:** vectors under arrows set as glyph lines ("−−→" above OA in
  the x-font papers: 9709 s14 Paper 11 Q8, s21 Paper 31 Q8, w11 Paper 32 Q7)
  stay in pieces: the arrow line is unread ink beside the row. Brackets set
  from MathMagic pieces (J K L N O P) wait for those pieces to read as
  brackets.

### More MathMagic symbols read as Latin codes: ± ∪ ∈ ℝ Δ ⩾ ∑ and the recurring-decimal dot

- **Status:** fixed, awaiting review (branch `night-glyphs4`, glyphs 21 → 22);
  the new outline readings await the owner's confirmation
- **Category and first failing stage:** glyph identity (page text)
- **Source:** night vision audit (`cv/AUDIT.md`, MathMagic census of the
  corpus and held-out set). Cambridge 0580 s16 Paper 22 Q12(b), PDF page 4
  ("0.36o" for 0.36̇); 0580 s21 Paper 41 Q6(a) and (b)(iii), PDF pages 8–9
  ("," for ∪); 0606 w23 Paper 22 Q5(b), PDF page 7 ("a!√b" for a ± √b);
  0606 s22 Paper 11 Q3(a), PDF page 5 ("x ! R" for x ∈ ℝ); 9231 w21 Paper 43
  Q3(d), PDF page 6 ("H6" for ⩾ 6); 9700 m22 Paper 42 Q4(ii), PDF page 14
  (χ² = "!" (O – E)²/E for ∑).
- **Symptoms and causes:** MathMagic's symbol fonts (MMBinary, MMRelation,
  MMaRelation-Regular, MMaFermat-Regular, MMExtra, MMaVariable-Regular,
  MMEtc) print these symbols with Latin or punctuation codes, and no reviewed
  outline matched them.
- **Rules:** outline entries read MMBinary "!" as ± (two outlines) and "," as
  ∪, MMRelation "!" as ∈, MMaFermat-Regular "R" as ℝ, MMExtra "T" as Δ,
  MMaRelation-Regular "H" as ⩾, MMaVariable-Regular "!" as ∑, and the MMEtc
  dot over a recurring digit as U+0307 (combining dot above). Only the
  reviewed outlines change; the same codes with other outlines are left as
  they were.
- **Checked:** whole night corpus against out/g4-4b and out/int-28 (run
  g4-5b): only the three corpus papers above change, all improvements;
  golden 626/627, the one loss (0606 s18 Paper 11, PDF page 11, "coefficient
  of x⁴") also lost in out/int-28. Held-out set against out/held-g4-4b and
  out/held-int28 (run held-g4-5b): only 0606 s22 Paper 11, 9231 w21 Paper 43
  and 9700 m22 Paper 42 change, each the symbol above.
- **Remaining:** ± and Δ also occur on formula pages (0606 s18 Paper 11, 0606
  s22 Paper 11, PDF page 2) that the extraction does not emit. In 0580 s21
  Paper 41 Q6(b)(iii) the "n(" is still split across two lines.

### Stacked fractions with no relation sign left in pieces

- **Status:** fixed, awaiting review (branch `night-fractions`, written_layout
  50 → 51)
- **Category and first failing stage:** written displays (written-display.js
  `displayRows`)
- **Source:** night vision audit (`cv/AUDIT.md`, "Stacked fraction in a
  formula fragmented"). Cambridge 0580 s21 Paper 41 Q7(a)–(b), PDF page 10
  ("Simplify. (x² − 25)/(x² − x − 20)", "x + 5 over x + x + 8 over x − 1");
  0580 w24 Paper 42 Q3(iii), PDF page 6 (4x/5 − 3x/10 + 2x/15); 0580 s25
  Paper 22 Q19(b)–(c), PDF page 15 (p/2 + 3t/4, 2/(x − 2) − 3/(x + 1));
  0607 s24 Paper 42 Q11(a), PDF page 19 ((9x² − 4y²)/(9x² − 6xy)); 9709 s25
  Paper 12 Q3, Q7(a), Q9(a) and Q10(b), PDF pages 4, 8, 12 and 15; 0606 s25
  Paper 12 Q10(d), PDF page 12 (radius 4r/3).
- **Symptoms and causes:**
  - `displayRows` returned at once on a page with no relation sign (=, <,
    ≤ …) and no drawn arrow, so a page whose formulas are expressions to
    simplify never had its fractions read: each part stayed a line of its
    own ("x²", "-", "25", "x²", "- x - 20").
  - A stacked fraction without a relation needed a piece beside its bar on
    the row's baseline. A fraction alone on its row ("Simplify." then the
    fraction) had none.
  - The maths evidence for such a fraction took an italic letter from its
    font's name only. The merged x-fonts of later Cambridge papers
    (AllAndNone) mark italic on the glyph, so "4x over 5" had no evidence.
- **Rules:**
  - A page with a level rule 4–80 pt wide and under 1 pt thick is read for
    display rows too.
  - With nothing beside the bar, the fraction is taken when the largest
    piece over the bar sits within 1.4 em above it, no glyph stands on the
    row's baseline within 2 em on either side, each part holds at least two
    glyphs (five in all), and neither part holds a word of four letters (a
    ratio in prose stays text).
  - A letter italic by its glyph (`isItalic`) counts as maths evidence, like
    a Greek letter or a smaller glyph.
  - A row is refused when a bar it did not read (a drawn rule or an image
    mask) lies just under or over its ink and ink the row does not hold is
    centred on the bar's other side: the row is one part of a larger
    fraction ((−½ − ⅜)/(−½ + ⅜) in an older IGCSE paper of the coordinator's
    unseen set, where the numerator row alone replaced the denominator and
    the figure). The region then stays as on main, fragments and figure.
- **Checked:** whole night corpus against out/int-28 (run fr-5, on main
  bd3faf0, with the next entry): 0580 s21 Paper 41, 0580 s25 Paper 22, 0580
  w24 Paper 42, 0606 s25 Paper 12, 0607 s24 Paper 42 and 9709 s25 Paper 12
  change by this entry, all improvements compared with rendered crops;
  golden 627/627. Held-out set against out/held-int28 (run hfr-5): 0606 w17
  Paper 23 Q5(iv)–(v), PDF page 7 ("Find the ratio AX/XB." one line again)
  and 0607 w23 Paper 41 Q10, PDF pages 16–17 (k/(2p) × t/3, u/7 + 2u/21,
  (g − 1)/(g + 1) − 2g/5 + 4) improve. The word ratio of 9702 s19 Paper 42
  Q4, PDF page 13, stays text, as on main. Prose joined to its fraction keeps
  its variables ("Prose variables lost beside a rewritten display or stacked
  fraction"). Audit flags of the two classes (corpus and held-out): 48
  present on main, 35 after both entries. The compound-fraction guard
  (runs fr-6, hfr-6) changes nothing in the corpus or held-out set; no
  compound fraction of that shape occurs there, so it was checked only on
  the coordinator's unseen set.
- **Remaining:** fraction bars drawn as image masks (9709 s22 Paper 43 Q7,
  PDF page 12, "v = 9/4 + b/(t + 1)² − ct²") are not rules here; the bars
  become a figure. A script on a bracket raised to the height of a fraction
  inside it ("(px² + 4/(p x))⁵", 9709 s25 Paper 12 Q3) keeps its exponent
  apart. A fraction with a case fraction in its denominator (6/x^{⅓}, 0606
  s25 Paper 12 Q2, PDF page 4) and radicals drawn as paths (0606 w17 Paper
  23 Q3, PDF page 4) stay in pieces. Rows whose glyphs MuPDF sets one per
  line (MathMagic, AllAndNone: 9709 s25 Paper 12 Q4, 9231 w23 Paper 12 Q6)
  are "Inline formula split into glyph blocks".

### Signed and subscripted case-fraction exponents; fraction bars drawn as one stroke

- **Status:** fixed, awaiting review (branch `night-fractions`,
  written_notation 31 → 32)
- **Category and first failing stage:** written notation (written-math.js
  `caseFractions`, `rules`)
- **Source:** night vision audit (`cv/AUDIT.md`, "Letter dropped from a
  stacked fraction", "Stacked fraction in a formula fragmented"). Cambridge
  9709 w11 Paper 23 Q7, PDF page 2 (x = 2 + 6e^{−½x}, x_{n+1} = 2 +
  6e^{−½x_n} printed "2xn"); 9709 s14 Paper 11 Q12, PDF page 4 (x^{−½});
  0580 s10 Paper 41 Q9(i) and (iii), PDF page 14 (5/w = 3/(w + 1),
  (x + 1)/3 − (x − 2)/5 = 2).
- **Symptoms and causes:**
  - A case-fraction exponent whose numerator MuPDF sets alone was read only
    when the numerator was digits alone; with a minus sign before it
    ("−1" over "2") the bar was refused, and the "1" and "2" fell apart.
  - The glyphs after such an exponent continued it only when raised; the
    subscript n of e^{−½x_n} was set lower than x and was dropped from the
    exponent, so the row read "2xn".
  - A stroked rule counted only as a path of exactly one M and one L. Some
    papers draw the bars of a row as one path of several M–L pairs, so no
    bar was found and the fractions stayed in pieces.
- **Rules:**
  - A one-line block that ends in a numerator whose first glyph is a small
    sign is a lone numerator like an unsigned one; its sign and digits join
    the exponent (`\mathrm{e}^{-\frac{1}{2}x}`).
  - In the exponent's continuation, a glyph smaller than 0.85 of the one
    before it and lower by at least 0.15 of its size is that glyph's
    subscript (`x_{n}`).
  - Each segment of a stroke drawn as up to six M–L pairs, all level within
    0.5 pt, is a rule. The readers of `rules` (column sums, numeric and case
    fractions, display rows) all see them.
- **Checked:** run fr-5 against out/int-28 and hfr-5 against
  out/held-int28 (with the previous entry): 9709 s14 Paper 11 (x^{−½}),
  9702 w24 Paper 42 Q9(d)(i), PDF page 21 ("sketch the variation of p with
  1/λ." one line; λ and "." no longer drawn into Fig. 9.1), and held-out
  9709 w11 Paper 23 Q7 and 0580 s10 Paper 41 Q9 change, all improvements
  compared with rendered crops; golden 627/627.
- **Remaining:** integral limits stay in pieces. Fraction bars drawn as
  image masks are read only between a matrix's rows.

### Functions defined by cases left in pieces

- **Status:** partly fixed, awaiting review (branch `night-matrices`,
  written_layout 51 → 52). Rendered and compared by Claude on 2026-12-23;
  awaiting the owner's confirmation.
- **Category and first failing stage:** written displays (written-display.js)
- **Source:** night vision audit (`cv/AUDIT.md`, "Piecewise function
  fragmented"). Cambridge 9231 s19 Paper 21 Q7, PDF page 14 (f(x) = 3/(4x²)
  + 1/4 for 1 ⩽ x ⩽ 3, 0 otherwise); 9231 w13 Paper 23 Q11(ii), PDF page 5;
  9231 w21 Paper 43 Q2, PDF page 4 (F(x) in four cases, where the cases 0
  and ½ were read as `\frac{01}{2}`).
- **Symptoms and causes:** the rows of a function defined by cases are
  separate lines to the right of one tall brace. No display construct read
  them, so each expression, condition and the brace became lines of their
  own, and fractions were paired across rows.
- **Rules:**
  - A tall "{" (one glyph, or pieces ⎧ ⎨ ⎩ stacked at one x) set after a
    relation ("f(x) ="), with no "}" closing it on its baseline, heads two
    or more rows to its right at one pitch (at most 2.4 em), centred about
    the relation's row. Fractions are read from their bars (drawn rules or
    one-pixel image masks); smaller pieces must be scripts of an entry on
    the nearest row.
  - Each row is an expression, a gap of 1.5 em or more, and its condition;
    the conditions are flush left or flush right. A second wide gap, a cell
    that does not read, or other ink beside the rows rejects the cases.
  - A condition's prose words are text (`\text{otherwise}.`); its maths
    reads as an expression, with its punctuation kept.
  - The result is `\begin{cases} … \end{cases}` on the relation's baseline.
  - A line that runs from a fraction's part into the entry beside it (the
    16 of 3/16 and the (4 − x) after it) is split at the bar, as on a
    relation's row (`straddling`); written_layout 60 → 61.
  - Small digits raised one over the other against a letter, digit or
    bracket are that glyph's exponent fraction, `(4-x)^{\frac{1}{2}}`
    (the bar, narrower than 4 pt, is not needed); digits not both raised
    stay scripts as before.
- **Checked:** night corpus (run pw-f1, against the matrix follow-ups'
  run mx-f3 on `out/int-28`): only 9231 s19 Paper 21 Q7 and 9709 s14 Paper
  11, PDF page 4 (f(x) = 3x − 2 for −1 ⩽ x ⩽ 1, 4/(5 − x) for 1 < x ⩽ 4)
  change, both rendered and compared; golden unchanged (626/627 on this
  base and on `out/int-28`: the line lost needs the MathMagic brackets of
  glyphs4). Held-out set (run pw-h1, against mx-h3): only 9231 w13 Paper 23
  Q11(ii). 9231 w21 Paper 43 Q2 reads whole, all four cases, with the
  MathMagic brace pieces stacked into one "{" (glyphs4 f266f93 applied for
  the test only).
  Fraction parts and exponent fractions (runs pw-f2 and pw-h2 against
  `out/int-45` and `out/held-int45`, with the lone-vector change of
  written_layout 60): 9231 s19 Paper 21 Q9, PDF page 18, now reads
  `f(x)=\begin{cases}\frac{3}{16}(4-x)^{\frac{1}{2}} & 0\le x<4, \\ 0 &
  \text{otherwise}.\end{cases}`, rendered and compared; the only other
  change is 9709 s14 Paper 11 Q8(ii) (written_layout 60). Held-out
  unchanged; golden 627/627.

### AllAndNone's merged MathMagic symbols read as "#", "'", "/", "\" and "%"

- **Status:** fixed, awaiting review (branch `night-glyphs4`, glyphs 22 → 23);
  the new outline readings await the owner's confirmation
- **Category and first failing stage:** glyph identity (page text)
- **Source:** night vision audit (`cv/AUDIT.md`, "Glyphs undecoded or
  mis-mapped"; census of AllAndNone glyphs in the 2024–2025 papers).
  Cambridge 0580 s25 Paper 22 Q11(b), PDF page 8, and Q19(a), PDF page 15
  ("#" for ×), Q20(c), PDF page 16 ("\" for ∝); 0580 w24 Paper 32 Q2(e)–(ii),
  PDF page 5 ("#" for ×, "'" for ÷), Q7(a), PDF page 14 ("%" for ℰ); 9709
  s25 Paper 12 Q7(a), PDF page 8 ("/" for ≡).
- **Symptoms and causes:** the distributor's merged AllAndNone font holds
  MathMagic's symbols with their own codes, and its ToUnicode gives those
  codes. No reviewed outline matched these five shapes. Every other
  punctuation outline in the census was compared too and is what its code
  says.
- **Rules:** outline entries read the five AllAndNone shapes as × ÷ ≡ ∝ ℰ.
- **Checked:** whole night corpus against out/g4-5b and out/int-28 (run
  g4-6b): 0580 s25 Paper 22 reads × and ∝; 9709 s25 Paper 12 Q7(a), 25
  pieces before, is now one line, "Prove the identity
  $\frac{\tan \theta+7}{\tan ^{2}\theta-3}\equiv \frac{\sin \theta\cos \theta+7\cos ^{2}\theta}{1-4\cos ^{2}\theta}$."
  Golden 626/627, the same loss as out/int-28. Held-out set against
  out/held-g4-5b and out/held-int28 (run held-g4-6b): 0580 w24 Paper 32 Q2(e)
  is now `\frac{67.8 \times 2.38}{4.803+29.87}`, with × and ÷ in Q2(i)–(ii)
  and ℰ in Q7(a).
- **Remaining:** none known in the census.

### Italic θ drawn as an outline, missing from the text

- **Status:** fixed, awaiting review (branch `night-glyphs4`, glyphs 22 → 23);
  the new outline reading awaits the owner's confirmation
- **Category and first failing stage:** glyph identity (drawn glyphs)
- **Source:** night vision audit (fractions review). Cambridge 9702 w10
  Paper 36 Q1(d)–(h), PDF pages 3, 4 and 6 ("The quantities  and d …",
  `\frac{1}{tan}`).
- **Symptoms and causes:** the paper draws its italic θ as a filled outline
  in Arial prose, with no character. The drawing was an unknown shape, so
  the text kept a gap and some θ became figures. In a drawn glyph's line, the
  spaces in the gap are taken as a placeholder for the drawing and dropped.
  Only a drawn arrow got its space back from the word before it.
- **Rules:**
  - A "path:" entry reads the shape as θ.
  - A drawn letter, like a drawn arrow, is spaced from the text before it
    when they stand at least 0.2 em apart.
  - "tan θ", set tight, stays "tanθ".
- **Checked:** held-out set against out/held-g4-5b and out/held-int28 (run
  held-g4-6b): only 9702 w10 Paper 36 changes. All nine θ read. The two θ
  figures are gone, and Q1(h) is one display, `\frac{1}{\tan \theta}=ad+b`.
  No corpus paper changes from this rule.
- **Remaining:** "sinθ =" and "tanθ" in prose lines are not written as
  functions.

### Structural-formula labels in Word's ToUnicode-less ArialMT subset left as "�"

- **Status:** fixed, awaiting review (branch `night-glyphs4`, glyphs 22 → 23);
  the new shape readings await the owner's confirmation
- **Category and first failing stage:** glyph identity (page text)
- **Source:** night vision audit (`cv/AUDIT.md`, "�" for CH₃/H₃C). IB
  Chemistry HL Paper 1 Nov 2024 Q32, PDF page 17 ("OCH₃", "NH₂", "OH"), Q36,
  PDF page 19 ("CH₃", "+ NaBr", "(aq)"), Q39 A–D, PDF page 21 ("CH₃",
  "H₃C"), and PDF page 8; the IB Chemistry HL Paper 1 TZ1 specimen Q32, PDF
  page 15 ("NH₂"), and PDF pages 7 and 16.
- **Symptoms and causes:**
  - Word embeds a second, renumbered ArialMT subset without ToUnicode for
    formula labels.
  - The "sibling-outline" rule reads such a glyph from a mapped ArialMT
    glyph of the same outline, but only from one on the same page. Pages
    whose prose has no capital O, N or B, or no subscript 3, kept those
    labels as "�". Page 21 has no mapped label letters at all.
- **Rules:**
  - A second table, `blankOutlines` in glyph-outlines.js, lists 15 Arial
    shapes: C H O N S B r a q 1 2 3 ( ) +. Each was compared with the mapped
    ArialMT glyph of the same outline in the same papers.
  - It applies only to glyphs without text, after the sibling rule (rule
    "blank-outline").
  - It never applies to mapped glyphs. A small-caps ArialMT ("ArialMT-SC750",
    PDF page 19) draws "n" with N's outline, so adding these shapes to the
    general table would recase small capitals.
- **Checked:** whole night corpus against out/g4-5b and out/int-28 (run
  g4-6b): the "�" in IB Chemistry HL Paper 1 Nov 2024 go from 32 to 2.
  Q32, Q36 and Q39 A–D read their labels, and their figure assets change
  with them. The specimen reads NH₂. Golden 626/627, the same loss as
  out/int-28. Held-out set: no change from this rule.
- **Remaining:**
  - Two "�" stay in Q36 ("NaOH�(aq)", "+�NaBr"). They are blank glyphs
    without an outline, likely spaces.
  - Only shapes seen in these papers are listed. Other letters of the same
    subsets will need entries when they occur.

### Inline formulas left one text block per equation-editor run

- **Status:** fixed, awaiting review (branch `night-fractions`,
  written_notation 32 → 33)
- **Category and first failing stage:** written notation, text route
  (written-math.js `inlineRows`, `inlineRowOrder`; kernel.js)
- **Source:** night vision audit (`cv/AUDIT.md`, "Inline formula split into
  glyph blocks"). Cambridge 9709 w24 Paper 32 Q7(a)–(b), PDF pages 8–9
  (tan³x + 2 tan 2x − tan x = 0, tan³2θ + 2 tan 4θ − tan 2θ = 0) and
  Q11(b), PDF page 17 (∫ f(x) dx); 9709 s25 Paper 12 Q11(b)(i)–(ii), PDF
  pages 16–17 (f⁻¹(x), (gf)⁻¹(x)); 0580 w24 Paper 42 Q9, PDF page 17
  (f(x) = 2x − 5, g(x) = x² − 2x), Q3(a)(i), PDF page 6 (3m − 5n − 4m + 8n) and
  Q10(a), PDF page 18 (x³ − 9x² − 48x); 9231 s20 Paper 13 Q1, PDF page 2
  (α⁻¹, β⁻², α⁻³).
- **Symptoms and causes:**
  - MathType papers set each run of an inline formula as a text object of
    its own. Where page text does not join them (no interleaving, or a run
    that holds prose), and the row has no relation for a display row, or
    its display row is refused, every run stayed a text block of its own:
    "Hence solve the equation tan³2θ" / "+" / "2" / "tan" / "4" / "θ" / …
  - "( )x": the bracket pair of f(x) is one span with the x drawn inside it
    by another; page text leaves it alone so that "(x)" is not taken as a
    part label.
  - The script of f⁻¹ is a separate smaller run between "f" and "(".
- **Rules:**
  - After case fractions, blocks of one part on one baseline (within 0.15
    em) and of one size (within 0.85), each a single row (every run within
    0.9 em above and 0.5 em below the largest run's baseline), join left to
    right when they are under 0.5 em apart. At least one must be maths alone
    (at most six characters and no word of three letters but a function
    name), and the row must hold an operator, a bracket or prose, so labels
    side by side (C, B) stay apart. Owned blocks (figure labels) and other
    kinds are never joined.
  - A word space is written where the gap is at least 0.1 em, except inside
    brackets, before ")" "," "." "′", and before the "(" of a function's
    argument (f(x), f⁻¹(x)). Formula spans move with their text.
  - A smaller run (0.55–0.85 of the size) raised or lowered 0.12–0.9 em in
    the gap, of digits and signs only and with no other small run stacked
    over it (a case fraction's digits, x^{3/2}), is a Unicode script: f⁻¹(x).
  - Blocks of one row whose spans overlap are one group read in glyph order;
    so is a run whose glyphs step back ("( )x"). The text keeps source order
    until inline variables are placed (they are matched to the source), then
    `inlineRowOrder` sets the group in glyph order and moves the spans inside
    it: f($x$) d$x$.
- **Checked:** whole night corpus against out/int-33 (run fr-8, on main
  4280a21): 26 papers change; held-out set against out/held-int33 (run
  hfr-8): 15 papers change. In every changed paper the letters and digits of
  the text are the same before and after (only their blocks and order
  change); joins never cross parts. Every new line was read against the old
  fragments, and the doubtful rows against rendered crops (0580 w24 Paper 42
  Q3(a)(i) and Q9, 9709 w24 Paper 32 Q11(b), 9231 s20 Paper 13 Q1(a), 9709 s25
  Paper 12 Q11(b)(i)): all are improvements or neutral; chemistry (9701 w20
  Paper 22 hydron ions), fractions and quantities already read keep their
  spans. Golden 627/627. Audit flags of the class (corpus and held-out): 19
  present, 32 gone on main; 5 present, 66 gone after. Those of "Stacked
  fraction…" and "Modulus…": 35 present on main, 20 after.
- **Remaining:** a letter exponent set as its own run (e^{rx}, e^{−θ}) cannot
  be written in Unicode and stops the row there (9231 s22 Paper 13 Q4, PDF
  page 8; 9231 w23 Paper 12 Q6, PDF page 10; fixed since, see "Letter
  exponent set as its own run left apart"). Joined rows are text with
  italic variables, not one LaTeX formula: a row with a relation that display
  rows refuse (a script run starting a piece, "³x +") is joined as text. A script run
  inside another run's span ("γ⁻ ." with its "1" apart) is not merged.
  Quantities are not read again in a joined row ("54 kW" in 9709 s24 Paper
  42 Q4(b), PDF page 5, stays text): reading them again took "5 g(x)" for five
  grams and set partial relations ("tan $\theta = 0$").

### Bracket exponent read onto the letter before ")": "(1 + 2)$x^{20}$"

- **Status:** fixed, awaiting review (branch `night-fractions`,
  written_notation 33 → 34; the joined-row shape 35 → 36)
- **Category and first failing stage:** written notation, text route
  (written-math.js `glyphOrder`, `inlineRows`, `inlineRowOrder`)
- **Source:** the coordinator's unseen paper, which prints (1 + 2x)²⁰: the
  runs come as "Expand ", "(1", "+", "2)", the italic x drawn between the 2
  and the ")" of "2)", the 20 raised on ")". No line of this shape is in the
  night corpus or the held-out set: a scan of every page for a letter of one
  line drawn before the ")" of another on its baseline finds only the
  "( )" and x of f(x). The fix is general.
- **Symptoms and causes:** a run whose glyphs step back was set in glyph
  order only when joined with other runs and when it held no formula span,
  so a single run ")x²⁰", whose x^{20} span was read in source order, kept
  "(1 + 2)$x^{20}$". Glyph order also compared Unicode script digits with
  their glyphs literally and failed on them, and it read only a block of one
  source line, while the "2)" of the unseen row comes with its x and 20 as
  one block of three lines whose text "2)x²⁰" holds the span x^{20}.
- **Rules:**
  - A run alone whose glyphs step back round a bracket is set in glyph order
    too, with its spans. A script digit written in Unicode matches its glyph.
    Only Latin, Greek, digit, punctuation and symbol glyphs are reordered.
  - A block of several source lines on one row is read the same way when the
    ink of its lines, in turn, is its text. Only full-size glyphs side by
    side change places; small scripts stacked over each other (a nuclide's)
    and glyphs drawn over each other keep their order.
  - A span the glyph order splits (x^{20}, whose script belongs to the
    bracket) is dropped; a lone italic letter in it stays a variable:
    (1 + 2$x$)²⁰.
- **Checked:** whole night corpus against out/int-37 (run br-2, on main
  253ee09): one paper changes, 9709 w24 Paper 32 Q11(a), PDF page 16, where
  "f ($x$)" and a separate "′" now read f′($x$), as printed. Held-out set
  against out/held-int37 (run hbr-2): no change. Letters and digits are the
  same before and after. Golden 627/627. The joined-row shape (35 → 36):
  corpus against out/int-39 (run br-3) and held-out against out/held-int39
  (run hbr-3), on main d536500: no change; golden 627/627. A scratch model
  of the unseen row ("Expand   (1", "+", and "2)x²⁰" of three lines) reads
  "Expand   (1 + 2)$x^{20}$" before and "Expand   (1 + 2$x$)²⁰" after.

### Modulus signs drawn as rules in a line of text lost: "y =" / "2x + 1"

- **Status:** fixed, awaiting review (branch `night-fractions`,
  written_notation 36 → 37)
- **Category and first failing stage:** written notation, text route
  (written-math.js `drawnBars`, `inlineRows`, `inlineRowOrder`; kernel.js)
- **Source:** night vision audit (`cv/AUDIT.md`, "Modulus expression
  fragmented"). Cambridge 0606 s22 Paper 11 Q4(a) and Q4(b)(i), PDF page 6
  (y = |f(x)|; y = |2x + 1| and y = |4(x − 1)|); 9231 w21 Paper 11 and
  Paper 13 Q7(d), PDF page 13 (4|4x + 5| > 5|4 − 4x²|).
- **Symptoms and causes:** the formula editor draws each modulus sign as a
  thin filled rule, not as text. Display rows read such rules, but on the
  text route they were lost, and the gap each left (about half an em) broke
  the row into pieces: "y =" / "2x + 1"; "which 4 4x + 5" / "> 5 4 − 4x² .",
  where a space glyph stood under three of the signs.
- **Rules:**
  - A sign is a solid drawn rule at most 0.12 em wide and 0.8–1.6 em tall,
    crossing a text row's baseline with its middle 0.3 em above it (within
    0.25 em), clear of the row's ink and of blocks of other kinds, and with
    no other path's outline within 0.15 em of either end (a table's or a
    frame's rule; a frame or a shading round it does not count, a copy
    painted over it is the same sign).
  - The signs of a row pair off left to right, each pair under 8 em apart
    with ink between; an odd count or a pair without ink leaves the row
    unsigned.
  - A sign in a gap between runs is a run of its own and joins them; one
    under a space of a run takes that space. A word space is written
    outside a sign where its gap is at least 0.2 em, none inside: y = |2x +
    1|, 4|4x + 5|.
  - A run takes its signs only when each sign's partner is in it and none
    of its blocks is set in glyph order; otherwise it is joined as before,
    without them. The "|" are written after the inline variables are placed
    (the text they are matched against stays as it was). A row with a sign
    left out, or with a sign inside a formula span, gets none.
- **Checked:** whole night corpus against out/int-42 (run md-2, on main
  a9ece96): one paper changes, 9231 w21 Paper 11 Q7(d), now "which 4|4x + 5|
  > 5|4 − 4x²|." in one line. Held-out set against out/held-int42 (run
  hmd-2): 9231 w21 Paper 13 Q7(d) the same, and 0606 s22 Paper 11 Q4(a) "y =
  |f($x$)|, where f($x$) is a cubic…" and Q4(b)(i) "y = |2x + 1|", "y = |4(x −
  1)|," (each checked against its rendered page). Letters and digits are the
  same before and after; golden 627/627. In Q4(b)(i) the y of a row joined
  with 2x is now plain, as inline variables leave such rows.
- **Remaining:** blocks of more than one row are not read for signs; the
  joined rows are text with italic variables, and the variables of a row
  with a term such as 2x stay plain (inline variables, written_notation 35).

### Letter exponent set as its own run left apart: "rx" / "Let u = e (e²"

- **Status:** fixed, awaiting review (branch `night-fractions`,
  written_notation 37 → 38)
- **Category and first failing stage:** written notation, text route
  (written-math.js `inlineRows`)
- **Source:** the Remaining of "Inline formulas left one text block per
  equation-editor run". Cambridge 9231 s22 Paper 13 Q4, PDF page 8 (Let u_r =
  e^{rx}(e^{2x} − 2e^{x} + 1)); 9231 w23 Paper 12 Q6, PDF page 10 (r = e^{−θ}
  − e^{−½π}).
- **Symptoms and causes:** joining the runs of a row took only scripts of
  digits and signs, which have Unicode forms, so a letter exponent stopped
  the row and stayed a block of its own: "rx" / "$x$" / "$x$" / "Let $u$" /
  "= e (e²" / "- 2e" / "+ 1)." / "$r$". The 2 of e^{2x} had already been
  written "²" after its e, and the rx is drawn on the space between the e
  and "(" of the run "e (e".
- **Rules:**
  - A smaller run (0.55–0.85 of the size) raised or lowered 0.12–0.9 em in
    the gap after a run, holding Latin or Greek letters with digits or
    signs, is a script when the run before it ends in a full-size base
    outside its spans. Raised letters must be italic, so ordinals ("1st")
    stay text. Scripts one after another on one side are one script.
  - The base is a number with its digits and point (10^{n}), an upright
    function name (log_{a}), an upright letter alone (e) or an italic letter
    (the q of pq); an upright letter ending another word has none.
  - It is written as text under a span base^{script} (an upright base is
    \mathrm); Unicode script digits on the same side at the base's end are
    part of the script: e² and x give $\mathrm{e}^{2x}$.
  - A letter script drawn inside a run, on the spaces after its bases,
    takes those spaces, each piece a span on its base:
    $\mathrm{e}^{rx}$($\mathrm{e}^{2x}$; "b c" over "p q r" gives
    $p^{a}$$q^{b}$$r^{c}$.
- **Checked:** whole night corpus against out/int-44 (run le-2, on main
  2e19d2b): six papers change. 9231 s22 Paper 13 Q4 reads "Let $u_{r}$ =
  $\mathrm{e}^{rx}$($\mathrm{e}^{2x}$ − 2$\mathrm{e}^{x}$ + 1)."; 9231 w23
  Paper 12 Q6 "$r$ = $\mathrm{e}^{-\theta}$ − e"; 0606 s18 Paper 11
  Q6(b), PDF page 8, "4 $\log_{a}$5"; 9231 s20 Paper 13 Q2, PDF page 3,
  "2$u_{n}$ +1"; 9231 s24 Paper 23 Q6(a), PDF page 12, $z^{4r}$; 9231 w21
  Paper 11 Q3, PDF page 5, "$a_{n+1}$ = ($a_{n}$ +". Held-out set against
  out/held-int44 (run hle-2): 0606 s22 Paper 11 Q1, PDF page 3, "=
  $p^{a}$$q^{b}$$r^{c}$."; 0607 w23 Paper 41 Q6(c)(ii), PDF page 10,
  $10^{n}$ and $10^{n-2}$; 9231 w21 Paper 13 Q3 as Paper 11; 9231 w21
  Paper 43 Q5(a)–(b), PDF page 10, $\mathrm{G}_{X}$(t) and
  $\mathrm{G}_{Y}$(t). Every changed row was checked against its rendered
  page; letters and digits are the same before and after (θ is now
  \theta in a span). Golden 627/627. In G_X(t) the t is now plain: inline
  variables take the script X beside "(" as a sibling symbol.
- **Remaining:** a script holding a stacked fraction is the next entry.

### Stacked fraction in a letter script left in pieces: "1" / "-" / "π" / "2"

- **Status:** fixed, awaiting review (branch `night-fractions`,
  written_notation 39 → 40)
- **Category and first failing stage:** written notation, text route
  (written-math.js `inlineRows`)
- **Source:** the Remaining of "Letter exponent set as its own run left
  apart". Cambridge 9231 w23 Paper 12 Q6, PDF page 10: r = e^{−θ} − e^{−½π}
  and, in Q6(c), 1 − e^{θ−½π} − tan θ = 0.
- **Symptoms and causes:** the ½ is two digits of 5.75 pt, one over the
  other, with a drawn bar about 4 pt wide, inside a script of 8.05 pt
  ("-" and "π"). Each digit is a run of its own; joining
  a row's runs took one group at a time beside the script, so the digits
  stopped it and the exponent stayed in pieces before the row: "1" / "-" /
  "π" / "The curve … $r$ = $\mathrm{e}^{-\theta}$ - e" / "2" / ", where
  0 ⩽ θ ⩽". π was also refused as a raised letter because it is upright.
- **Rules:**
  - Small digit runs overlapping one another in x at the edge of a script
    (or of the base) are read by the display's case-fraction rule
    (written-display.js `caseFractions`) against the script glyph before
    them: digits over digits at one x, smaller than that glyph, are one
    fraction. All the digits must belong to it, and it must not be the
    raised kind (an exponent of that glyph). The whole stack is raised, its
    lower digits too, so an integral's limits (the 2 of ½π over the 0) are
    no fraction.
  - The fraction joins the script run: its text is ¹⁄₂ and its LaTeX
    \frac{1}{2} inside the script, $\mathrm{e}^{-\frac{1}{2}\pi}$.
  - Raised Greek letters need not be italic (only raised Latin letters
    must, so ordinals stay text).
- **Checked:** whole night corpus against out/int-49 (run sf-2, on main
  7b9a220): only 9231 w23 Paper 12 changes, Q6 "$r$ =
  $\mathrm{e}^{-\theta}$ - $\mathrm{e}^{-\frac{1}{2}\pi}$, where 0 ⩽ θ ⩽"
  (PDF page 10) and Q6(c) "1 - $\mathrm{e}^{\theta-\frac{1}{2}\pi}$ - tan θ
  = 0" (PDF page 11), each checked against its rendered page. Held-out set
  against out/held-int49 (run hsf-2): no change; before the raised-whole
  test, 9231 s11 Paper 11, PDF page 3, read the limits of ∫ from 0 to ½π as
  ²⁄₀. Letters and digits are the same before and after (π and θ are now
  \pi and \theta in a span). Golden 627/627.
- **Remaining:** where the script has no base the fraction is written in
  Unicode, ¹⁄₂. The limits of that integral stay apart from it.

### Script split across source lines: "is such that $u$" / "$1$ = 1 and $u_{n}$" / "1 ="

- **Status:** fixed, awaiting review (branch `night-fractions`,
  written_notation 40 → 41)
- **Category and first failing stage:** written notation, text route
  (written-math.js `rowOf`, `inlineRows`)
- **Source:** Cambridge 9231 s20 Paper 13 Q2, PDF page 3: "The sequence u₁,
  u₂, u₃, … is such that u₁ = 1 and u_{n+1} = 2uₙ + 1 for n ⩾ 1."
- **Symptoms and causes:** the row came out as "… is such that $u$" /
  "$1$ = 1 and $u_{n}$" / "1 =" / "2$u_{n}$ +1 for $n$ ⩾ 1." / "+". The
  source lines start with the script of the base at the end of the line
  before (the 1 of u₁; the 1 of n + 1), and the n, + and 1 of n + 1 are
  three runs in three fonts. A row's baseline was the origin of its first
  full-size span, here " = ", whose leading space sits on the script's
  baseline, so those lines were not on the row and its runs were not
  joined.
- **Rules:**
  - A row's baseline is that of a full-size span that begins with ink; when
    every one begins with a space, that of the first full-size glyph.
  - A script run (0.12–0.9 em off the baseline) right after a formula that
    ends in a script on the same side continues that script: u_{n} with +
    and 1 is u_{n+1}.
  - The script glyphs that begin a block on the row, against the run
    before it, continue such a script; letters among them are a span on the
    base before (u_{1}); digits and signs alone are written in Unicode.
- **Checked:** whole night corpus against out/sf-2 (written_notation 40,
  on main 7b9a220; run un-1): 9231 s20 Paper 13 Q2 reads "The sequence
  $u_{1}$, $u_{2}$, $u_{3}$, … is such that $u_{1}$ = 1 and $u_{n+1}$ =
  2$u_{n}$ +1 for $n$ ⩾ 1."; 9709 s25 Paper 12 Q8(a), PDF page 16,
  "Express x² + 4x + 2 in the form (x + a)² + b" (was "Express $x$" / "2 +"
  / "4x + 2 …"); 9231 s22 Paper 13, PDF page 10, "$\mathrm{A}^{n}$ = (" (was
  "A" / "n = ("). Rows still wrong but now joined in order: 0606 s18 Paper
  11 Q6(b), PDF page 8, "5)2 - 4 $\log_{a}$5 + 3 = 0"; 9231 s20 Paper 13
  Q1, PDF page 2, "β⁻¹, γ- ." (the 1 of γ⁻¹ is drawn before its sign) and
  Q9(c), PDF page 15, "position vector 55 i - 5j +" (its fractions 55/27
  and 22/27 are not read). Each changed row was checked against its
  rendered page. Held-out set against out/hsf-2 (run hun-1): no change.
  Letters and digits are the same before and after; golden 627/627.
- **Remaining:** u_{2n} in Q2(b), PDF page 3: the 2 is drawn after the n, in
  another source line, and a group of several source lines holding a
  formula is not put in glyph order, so it stays "Deduce that $u$ n" / "₂ is
  divisible by …". The + 1 after 2u_{n} has no space before the 1 (the
  sign's box reaches the digit).

### Text left after a label takes the label's glyph box: "(" / "2 × $10^{n}$) + (2"

- **Status:** fixed, awaiting review (branch `night-fractions`,
  written_layout 63 → 64)
- **Category and first failing stage:** written layout (written-layout.js
  `glyphFragment`)
- **Source:** Cambridge 0607 w23 Paper 41 Q6(c)(ii), PDF page 10 (held
  out): "(ii) (2 × 10ⁿ) + (2 × 10ⁿ⁻²)".
- **Symptoms and causes:** the label and the first bracket are one source
  line, "(ii) (". Once the label is cut, the "(" left is found in the
  line's glyphs by its first occurrence, the label's own "(", so its block
  lay 26 pt left of the "2" after it and the row was not joined there.
- **Rules:** text that ends its line takes the glyphs at the line's end;
  otherwise the first occurrence, as before.
- **Checked:** whole night corpus against out/un-1 (written_notation 41,
  ed1e3c5; run gf-1): no change. Held-out set against out/hun-1 (run
  hgf-1): 0607 w23 Paper 41 Q6(c)(ii) "(2" joins; in 9709 s13 Paper 33
  Q4(ii), PDF page 2, a "(" of an integrand's denominator, a display not
  read, moves to the glyph after the large bracket and so to another place
  in that display's pieces (neutral, rendered). Golden 627/627.
- **Remaining:** the × of that row is set at 9.5 pt and keeps it apart (next
  entry's work).

### Operator sign set smaller left out of its row: "(4.5" / "×" / "$10^{85}$)"

- **Status:** fixed, awaiting review (branch `night-fractions`,
  written_notation 42 → 43)
- **Category and first failing stage:** written notation, text route
  (written-math.js `inlineRows`)
- **Source:** the Remaining of "Decimal point drawn before its digit read
  ".9 78"". Cambridge 0607 w23 Paper 41 Q6(c), PDF page 10, and 0580 w24
  Paper 32 Q2(f), PDF page 5 (held out); 0580 s25 Paper 22 Q11(b), PDF page
  8; 0580 s16 Paper 22 Q14, PDF page 4.
- **Symptoms and causes:** the × of standard form is a 9.5 pt glyph in
  11.5 pt text (0.83 of the size), on the row's baseline. Joining a row's
  runs takes runs of 0.85 of the size or more, or scripts off the baseline,
  so the × was neither and each piece stayed a block: "(4.5" / "×" /
  "$10^{85}$)" / "×" / "(3" / ….
- **Rules:** an operator sign (× ÷ · ± ∓ + − = < > ≤ ≥) alone in its run,
  at 0.55–0.85 of the size of a run beside it (within 1 em) and on that
  run's baseline (within 0.05 em), counts as a run of that size.
- **Checked:** whole night corpus against out/gf-1 (written_layout 64; run
  xs-1): 0580 s25 Paper 22 "(3.8 × $10^{22}$) + (3.8 × $10^{23}$)." and
  0580 s16 Paper 22 "work out 2 $\frac{5}{8}$ × $\frac{3}{7}$.". Held-out
  set against out/hgf-1 (run hxs-1): 0607 w23 Paper 41 "(4.5 × $10^{85}$)
  × (3 × $10^{36}$)" and "(2 × $10^{n}$) + (2 × $10^{n-2}$)"; 0580 w24
  Paper 32 "9.78 × $10^{8}$", "2.04 × $10^{9}$" and "Calculate    1.732 ×
  $10^{3}$ ÷ 5.73 × $10^{-}$ .". Each was checked against its rendered page;
  letters and digits are the same before and after; golden 627/627.
- **Remaining:** the 1 of 10⁻¹ there is drawn before its sign and stays
  apart (next entry).

### Digit of a script drawn before its sign left apart: "ms⁻" / "1", "f⁻" / "1"

- **Status:** fixed, awaiting review (branch `night-fractions`,
  written_notation 43 → 44)
- **Category and first failing stage:** written notation, text route
  (written-math.js `inkPlaces`, `inlineRows`)
- **Source:** the Remaining of "Degree sign in a line of its own beside
  "C"" and of "Operator sign set smaller left out of its row". Cambridge
  9709 s24 Paper 42, PDF pages 2, 3, 5 and 8 (v m s⁻¹, 16 m s⁻¹, 24 m s⁻¹);
  0606 s25 Paper 12 Q9, PDF page 11, "f⁻¹ exists"; 0580 w24 Paper 42 Q9,
  PDF page 17, f⁻¹(x).
- **Symptoms and causes:** the equation editor draws the 1 of ⁻¹ before its
  sign. MuPDF keeps the sign in the line of the text after it, written
  "⁻", and gives the 1 a line of its own inside that line's box, on the
  space after the sign. Joining a row's runs takes scripts only in the gaps
  between runs, and letters only (not digits) on a run's spaces, so the 1
  stayed apart: "16 ms⁻ while" / "1"; "and that f⁻ exists." / "1". Where the
  sign's line also held a part label ("(iii) f⁻ (x)."), the line's glyphs
  did not match the block's text at all.
- **Rules:**
  - A smaller run of digits and signs, 0.12–0.9 em off the baseline, lying
    on the place right after a Unicode script character of a run on its
    side and baseline, continues that script there in Unicode (ms⁻¹, f⁻¹);
    a formula ending in that script takes it into its script ($10^{-1}$).
  - The space it lies on stays when a word gap remains after it (0.15 em or
    more), and goes when it only held the digit ("f⁻¹(x)", "$10^{-1}$.").
  - A block's glyphs are matched to its text from the end when its line
    holds more glyphs than the text (a label cut from the line's start).
- **Checked:** whole night corpus against out/xs-1 (the operator rule;
  run ct-1): 9709 s24 Paper 42 "16 ms⁻¹", "24 ms⁻¹", "ms⁻¹." and "…has
  velocity $v$ ms⁻¹, where v = 44t - 6t² - 36." (one paragraph again, so
  the golden line ending "has velocity" changes with it); 0606 s25 Paper
  12 "f⁻¹ exists"; 9231 s25 Paper 24 Q7(a), PDF page 12, "A⁶ = PDP⁻¹."; 0580 w24
  Paper 42 "f⁻¹(x)." and "f⁻¹(x) =" (the x is now plain: inline variables
  take ¹( as a sibling term); 9231 s24 Paper 23, PDF page 11, "z² ≠ z⁻²."
  in an unread display. Through the label match: 0580 s21 Paper 41 Q6,
  PDF page 9, "Find n(B ∪ S ∪ C)′."; 0580 s25 Paper 22 Q21(b)(i), PDF page 17,
  "Differentiate 3x - x³."; 0606 s18 Paper 11 Q6(a), PDF page 8, "Write
  (log₂p)(log₃2) + log₃q"; 9231 s24 Paper 23 Q8(d), PDF page 18, "Find a
  matrix P … such that $\mathrm{A}^{n}$ = PDP⁻ , where …" joined (its ¹ is
  missing before and after); 0606 s18 Paper 11 Q6(b) "(log5)2 - 4 …" in
  order but still without its a and ². Held-out set against out/hxs-1 (run
  hct-1): 0580 w24 Paper 32 "5.73 × $10^{-1}$."; 0606 w17 Paper 23, PDF page
  8, "g⁻¹($x$) = g($x$).". Every changed row was checked against its
  rendered page; letters and digits are the same before and after.
- **Remaining:** 9709 s24 Paper 42 Q4, PDF page 5: the italic v of "v m
  s⁻¹" is drawn inside the line's span and makes it a group of two source
  lines with a formula, which is not put in glyph order, so that row keeps
  "is ms⁻" / "$v$" / "1" (fixed: "Interleaved source lines holding a
  formula left out of glyph order"). A number before such a unit is not
  joined into its \pu quantity (16 ms⁻¹ stays text; fixed: "Quantity
  completed by joining a row left as text").

### Interleaved source lines holding a formula left out of glyph order: "Deduce that $u$ n" / "₂ is divisible by $u_{n}$"

- **Status:** fixed, awaiting review (branch `night-fractions`,
  written_notation 45 → 46)
- **Category and first failing stage:** written notation, text route
  (written-math.js `glyphOrder`, `inlineRows`, `inlineRowOrder`)
- **Source:** the Remaining of "Digit of a script drawn before its sign
  left apart". Cambridge 9231 s20 Paper 13 Q2(b), PDF page 3, "Deduce that
  u₂ₙ is divisible by uₙ for n ⩾ 1."; 9709 s24 Paper 42 Q4, PDF page 5, "When
  the speed of the car is v m s⁻¹".
- **Symptoms and causes:** the equation editor draws a glyph inside the
  span of the text after it: the 2 of u₂ₙ after its n, the italic v before
  "ms" but after it in the stream. MuPDF gives the moved glyphs a line of
  their own, or puts them at the start of the next line, so two source
  lines overlap on one row. Such a group was put in glyph order only when
  neither line held a formula and no script glyph changed places, so the
  rows stayed apart: "Deduce that $u$ n" / "₂ is divisible by $u_{n}$ for
  $n$" / "⩾ 1."; "1" / "$v$" / "A car has mass $\pu{1400 kg}$. When the
  speed of the car is ms⁻ the …". Where a script's span began with a space,
  its origin was the space's on the baseline, so the script digits were
  written plain (0606 w17 Paper 23, "$v$ ms 1" / "- , $t$ s after").
- **Rules:**
  - Interleaved source lines of a row are set in glyph order with the
    spans of each line; a row of only such lines is joined.
  - Across interleaved lines a script glyph also changes places, unless it
    changes places with a script on another level (stacked scripts keep
    their order).
  - Script glyphs that the order brings right after an italic letter, from
    another line or out of their order, are that letter's script (u_{2n},
    S_{-1}); spans inside it give way.
  - A script digit or sign written plain in such a row is written in
    Unicode on its side, unless another small glyph is drawn over or under
    it within 1.2 em (55 over 27 of a case fraction).
  - Digits continuing a script (the 1 of ⁻¹ drawn before its sign) go into
    their place in such a row too.
- **Checked:** whole night corpus against out/int-56 (main 767dd2f; run
  go-3): 9231 s20 Paper 13 Q2(b) "Deduce that $u_{2n}$ is divisible by
  $u_{n}$ for $n\geqslant 1$."; 9231 w23 Paper 12 Q4(c), PDF page 7, "Find
  the values of $S_{-1}$ and $S_{-2}$." (was "$S$ 1" / "₋ and $S$ 2" / "₋
  ."); 9709 s24 Paper 42 Q4, PDF page 5, "When the speed of the car is $v$ m
  s⁻¹ the magnitude …" and Q6, PDF page 8, "with a speed of $v$ $\pu{m
  s-1}$." (its v was a block of its own, which split the paragraph);
  0606 w23 Paper 22 Q7(a), PDF page 9, "Find expressions for the velocity, $v$
  $\pu{m s-1}$, and …". Held-out set against out/held-int56 (run hgo-3):
  0606 w17 Paper 23 Q7, PDF page 9, "Its velocity, $v$ ms⁻¹, $t$ s after
  passing through $O$, …". Every changed row was checked against its
  rendered page; letters and digits are the same before and after, and
  golden is 627/627.
- **Remaining:** the a of the first log_a and the ² of (log_a 5)² in 0606
  s18 Paper 11 Q6(b), PDF page 8, are still lost (fixed: "Script after
  interleaved lines, and script digits written plain, lost").

### Script after interleaved lines, and script digits written plain, lost: "(log5)2 - 4 $\log_{a}$5", "γ- ."

- **Status:** fixed, awaiting review (branch `night-fractions`,
  written_notation 47 → 48)
- **Category and first failing stage:** written notation, text route
  (written-math.js `inlineRows`, `glyphOrder`)
- **Source:** the Remaining of "Interleaved source lines holding a formula
  left out of glyph order". Cambridge 0606 s18 Paper 11 Q6(b), PDF page 8,
  "Given that (log_a 5)² − 4 log_a 5 + 3 = 0"; 9231 s20 Paper 13 Q1(a)–(c),
  PDF page 2, "α⁻¹, β⁻¹, γ⁻¹".
- **Symptoms and causes:** the "(" of (log_a 5)² is a line of its own in
  the gap before "log", so "Given that log" and "(" are interleaved lines.
  A letter script needs a base before it, and such lines gave none, so the
  a stayed a block of its own: "Given that (log5)2 - 4 $\log_{a}$5 + 3 =
  0," / "a". The ² is in the line ")2 -", whose last span begins with a
  space set at the script's height: the scripts stage measures a script
  from its span's origin, so the 2 and the "-" of γ⁻¹ had no shift and
  stayed plain, and the 1 drawn before that sign was not taken in ("γ- ."
  / "1"). In 0607 s24 Paper 42 Q9(b)(ii), PDF page 17, the sign of j⁻¹
  is a line of its own over the space before the 1 ("Find j 1(x)." / "-").
- **Rules:**
  - The base of a letter script after interleaved lines is the last glyph
    of their glyph order: an italic letter, or an upright function name
    (log, sin). The script is set in that order, as that base's script.
  - A digit or sign set as a script (smaller, 0.12–0.9 em off the row's
    baseline, measured on its glyph) right after a full-size glyph of a
    run, but written plain, is written in Unicode on its side. This does not
    apply when another small glyph is drawn over or under it within 1.2 em
    (a case fraction's digits).
  - A sign alone on the space right before a Unicode script on its side,
    touching it, leads that script (j⁻¹).
  - No word space goes between a Unicode script and the bracket after it
    in a short run (f²(−3), j⁻¹(x)), as after a digit.
- **Checked:** whole night corpus against out/int-59 (main 84c68b0 with
  the interleaved-lines fix; run gs-2): 0606 s18 Paper 11 Q6(b) "Given
  that ($\log_{a}$ 5)² - 4 $\log_{a}$5 + 3 = 0,"; 9231 s20 Paper 13 Q1
  "whose roots are α⁻¹, β⁻¹, γ⁻¹." and "Find the value of
  $\alpha^{-2}+\beta^{-2}+\gamma^{-2}$." (and ⁻³); 0607 s24 Paper 42 Q9(b)(ii)
  "Find j⁻¹($x$)." and "j⁻¹($x$) ="; 9709 s14 Paper 11 Q10(ii), (iii), PDF page 4,
  "f −¹" now "f ⁻¹". Held-out set against out/held-int59 (run hgs-2):
  0606 w17 Paper 23 Q6(i), PDF page 8, "f ²(-3)."; 9231 w12 Paper 12 Q11(ii),
  PDF page 4, the display "α²(β³ + γ³ + δ³) + …" is now one formula (its γ³
  and δ³ were "γ 3"); 9231 w21 Paper 43 Q2(c), (d), PDF page 5, "E($X$
  ²)", "Var($X$ ²)". Every changed row was checked against its rendered
  page; letters and digits are the same before and after (Greek letters
  now written in LaTeX inside formulas), and golden is 627/627.
- **Remaining:** a space stays between a base and a script that had its
  span's space ("f ⁻¹", "$X$ ²"; fixed: "Space of a script's span left
  before it"). The 1.15 pt gap after the first log_a is just over the 0.1
  em word gap ("$\log_{a}$ 5").

### Space of a script's span left before it: "f ⁻¹", "E($X$ ²)"

- **Status:** fixed, awaiting review (branch `night-fractions`,
  written_notation 52 → 53)
- **Category and first failing stage:** written notation, text route
  (written-math.js `inlineRows`)
- **Source:** the Remaining of "Script after interleaved lines, and script
  digits written plain, lost". Cambridge 9709 s14 Paper 11 Q10(ii), (iii),
  PDF page 4, "y = f⁻¹(x)", "the function f⁻¹"; 9231 w21 Paper 43 Q2(c),
  (d), PDF page 5, "E(X²)", "Var(X²)".
- **Symptoms and causes:** the span of such a script begins with a space,
  set at the script's size or as a kern of under 0.15 em, which the script
  digits written plain kept as a word gap once they were written in
  Unicode: "f ⁻¹($x$)", "E($X$ ²)", "f ²(-3)".
- **Rules:**
  - Spaces between a full-size glyph and a script digit or sign written in
    Unicode there are removed when every one is set at the script's size
    (smaller than 0.85 of the row's), or when the script starts within
    0.15 em of that glyph. Spans after them move with the text.
- **Checked:** whole night corpus against out/qu-2 (run sp-1): 9709 s14
  Paper 11 "the graph of $y$ = f⁻¹($x$)." and "the function f⁻¹,".
  Held-out set against out/hqu-2 (run hsp-1): 0606 w17 Paper 23 Q6(i)
  "f²(-3)."; 9231 w21 Paper 43 "Find E($X^{2}$)." and "Var($X^{2}$)." (the
  variable now takes its script). Every changed row was checked against
  its rendered page; letters and digits are the same before and after, and
  golden is as for qu-2.

### Quantity completed by joining a row left as text: "speed of 24 ms⁻¹"

- **Status:** fixed, awaiting review (branch `night-fractions`,
  written_notation 51 → 52)
- **Category and first failing stage:** written notation, text route
  (written-math.js `inlineRows`, `inlineRowOrder`)
- **Source:** the Remaining of "Digit of a script drawn before its sign
  left apart". Cambridge 9709 s24 Paper 42 Q1, PDF page 2, "from 8 m s⁻¹ to
  16 m s⁻¹"; Q4(a), PDF page 5, "a constant speed of 24 m s⁻¹".
- **Symptoms and causes:** quantities are read (quantities.js, through
  inline-math.js `inlineQuantities`) on each block before the runs of a
  row are joined. Where the number and its unit are runs of their own
  ("24" / "ms⁻ up a hill"), or the unit is completed only by a script
  drawn apart (the 1 of ⁻¹), the quantity is not there to read, so it
  stayed text after the join: "speed of 24 ms⁻¹", "to 16 ms⁻¹ while",
  "velocity $v$ ms⁻¹,", "working at 54 kW".
- **Rules:**
  - A row joined from several runs is read for quantities again once its
    text is in order, with the rules of quantities.js and outside its spans:
    a number with its unit is one \pu quantity, and so is a unit alone with
    a power.
  - They are placed on the row's glyphs in x order, and only when its
    characters outside spans are those glyphs one for one (past a label cut
    from its start); otherwise the row gets none.
  - A unit is upright: a quantity whose letters are italic is not one (the
    m of "3m - 5n - 4m + 8n").
  - A unit with no number is a compound of two symbols or more (m s⁻¹,
    cm s⁻¹, kg m⁻³). One symbol alone, with or without a power, is a name
    ("Find A⁻¹.", "the matrix A⁻¹ = (", "Find g⁻¹, stating its domain."
    were read as \pu{A-1} and \pu{g-1} on an unseen set before this).
- **Checked:** whole night corpus against out/int-61 (main 02eb5ea with the
  script fix; run qu-2): 9709 s24 Paper 42 "from $\pu{8 m s-1}$ to $\pu{16
  m s-1}$", "velocity $v$ $\pu{m s-1}$,", "speed of the car is $v$ $\pu{m
  s-1}$", "a constant speed of $\pu{24 m s-1}$", "working at $\pu{54 kW}$",
  "$\pu{m s-1}$." Held-out set against out/held-int61 (run hqu-2): 0606
  w17 Paper 23 Q7 "Its velocity, $v$ $\pu{m s-1}$,". No physics paper of
  either set changes (Cambridge 9702 and 0625, IB Physics). Every changed
  row was checked against its rendered page; letters and digits are the
  same before and after. Golden keeps all but the 9709 s24 Paper 42
  "velocity $v$ ms⁻¹," line, which gains its \pu unit (and the two lines
  main itself loses).

### Decimal point drawn before its digit read ".9 78"

- **Status:** fixed, awaiting review (branch `night-glyphs4`, page_text
  21 → 22)
- **Category and first failing stage:** page text (glyph order within a
  line)
- **Source:** night vision audit (`cv/AUDIT.md`, "Standard form a × 10ⁿ
  split" and "Decimal point split"). Cambridge 0580 w24 Paper 32 Q2(f)(i),
  PDF page 5 (".9 78" for 9.78); 0580 s25 Paper 22 Q14, PDF page 12
  (".0 25" for 0.25); 0606 s18 Paper 11, PDF page 13 (".0 5" for 0.5).
- **Symptoms and causes:** the formula editor draws a decimal point first,
  then steps back to draw the digit left of it. MuPDF keeps the drawing
  order, and inserts a space where the point already sits. A line alone is
  not reordered except for a script drawn before its base.
- **Rules:** in a line alone, a point or comma followed in drawing order by
  a digit lying wholly to its left, on its baseline and at its size, is put
  after that digit when the next glyph starts after the point. The space
  under the moved point is dropped.
- **Checked:** whole night corpus against out/int-34 (run g4-9b) and the
  held-out set against out/held-int34 (run held-g4-9b): only the three
  numbers above change; golden 627/627.
- **Remaining:** the standard-form expressions themselves stay in pieces.
  In 0580 w24 Paper 32 Q2(f) and 0607 w23 Paper 41 Q6(c), "×", "10ⁿ" and
  the brackets are MuPDF lines of their own on a prose row. Rows join only
  with interleaving evidence, so the pieces wait for the layout.

### Degree sign in a line of its own beside "C"

- **Status:** fixed, awaiting review (branch `night-glyphs4`, page_text
  21 → 22)
- **Category and first failing stage:** page text (lines of one row)
- **Source:** night vision audit (`cv/AUDIT.md`, "Quantity with compound
  unit or °C split"). IB Physics SL Paper 1 Nov 2011 Q11 A–D, PDF page 6
  ("– 77 C" with a "°" line after it).
- **Symptoms and causes:** the degree sign is a raised 9 pt Symbol glyph
  set into the space before "C", and MuPDF gives it a line of its own. It
  is neither the same size as the row nor a script of a row with
  interleaving evidence, so the row never takes it.
- **Rules:** a degree sign alone in its line, raised 0.1–0.65 em above the
  baseline of exactly one line on its row and centred in the box of one of
  that line's spaces, joins that line. The space it fills is dropped.
- **Checked:** held-out set against out/held-int34 (run held-g4-9b): IB
  Physics SL Paper 1 Nov 2011 Q11 A–D read `$-\ 77^{\circ}\mathrm{C}$` and
  the like. No corpus paper changes from this rule.
- **Remaining:** the other flags of the class are rows, not glyphs. In
  9709 s24 Paper 42 ("speed of", "24", "ms⁻", "1") and 0607 w23 Paper 41
  Q7 ("(", "x", "-", "5", ")km/h"), MuPDF lines of one prose row are not
  joined without interleaving evidence.

### AllAndNone's recurring-decimal dot read as "o"

- **Status:** fixed, awaiting review (branch `night-glyphs4`, glyphs
  23 → 24); the new outline reading awaits the owner's confirmation
- **Category and first failing stage:** glyph identity (page text)
- **Source:** found while checking the decimal-point rule. Cambridge 0580
  s25 Paper 22 Q14, PDF page 12 ("0.25o" for 0.25̇).
- **Symptoms and causes:** the merged AllAndNone font holds MathMagic's
  recurring-decimal dot with its code "o". This is the AllAndNone outline of
  the MMEtc dot read in "More MathMagic symbols read as Latin codes".
- **Rules:** an outline entry reads the shape as U+0307 (combining dot
  above).
- **Checked:** with the decimal-point rule (run g4-9b against out/int-34):
  Q14 reads "Write 0.25̇ as a fraction."
- **Remaining:** none known.

### Fraction bars painted as images left derivatives and fractions in pieces

- **Status:** fixed, awaiting review (branch `night-matrices`, written_layout
  53 → 54, written_artwork 17 → 18). Rendered and compared by Claude on
  2026-12-23; awaiting the owner's confirmation.
- **Category and first failing stage:** written displays (written-display.js)
  and stacked fractions (written-layout.js `stackFractions`); bar candidates
  (kernel.js); artwork (written-artwork.js).
- **Source:** night vision audit (`cv/AUDIT.md`). Cambridge 9231 s18 Paper 12 Q7, PDF page 12 (49 d²y/dx² +
  14 dy/dx + y = 49x + 735); 9231 w13 Paper 12 Q11, PDF page 4 (y² d²y/dx² −
  6y² dy/dx + 2y(dy/dx)² + 3y³ = 25e^−2x); 9709 s21 Paper 31 Q7(a), PDF
  page 10 (a = tan(2a/(1 + a²))); 9709 s22 Paper 43 Q7, PDF page 12 (v = 9/4
  + b/(t + 1)² − ct², from the fractions agent's list).
- **Symptoms and causes:**
  - The typesetter of the x-font papers (9231 and 9709, 2009–2022 here)
    paints each fraction bar
    as a one-pixel image mask (`fillImageMask`) about 0.6 pt high. Display
    rows and `stackFractions` took bars from drawn paths only, so every such
    fraction (derivatives, rational functions, identities) fell apart into
    numerator, denominator and a one-line figure for the bar.
  - Tall brackets from an extension font (NewMathExtn `lparB`/`rparB`) have
    their origin at the top and a box only an em high there, so they stood
    as lines of their own, "(" and ")²", above the row they enclose.
  - A bar on a relation's row that read no fraction (the ¼ of "0 ⩽ x ⩽ ¼π")
    still split the pieces it straddled, so the row no longer read.
- **Rules:**
  - An image (not a clip mask) at most 1.5 pt high, at least 4 pt wide and
    six times its height is a rule along its middle (`imageRules`, shaped as
    a filled rule), for display rows and for the kernel's bar list; a bar
    read with its fraction, by a display or by `stackFractions`, is neither
    drawn nor a figure.
  - A bar that reads no fraction leaves the row's pieces as they were.
  - A "(" alone on its line (with any script of its own), set against a
    fraction with its origin above the bar, and the ")" at the same height
    on the other side, sit on the fraction's baseline and span its height;
    without its partner neither moves. A script on a tall bracket may sit up
    to half the bracket's height above the baseline.
  - A script set in several spans is one group (S₂ₙ₊₁ is `S_{2n+1}`); a
    minus in a stacked fraction's part is "-".
  - Display rows look for maths on a page by its relations, sums,
    integrals, arrows and bars; an image bar counts as a drawn one does
    (written_layout 57 → 58), so a page whose only maths is a fraction
    with an image bar is still read.
- **Checked:** night corpus (run dx-f3 against main's `out/int-33`): 10
  papers changed (9231 s16 P11, s18 P12, w13 P12; 9709 s09 P1, s14 P11,
  s17 P31, s21 P31, w11 P32, w19 P33, w22 P12), about 54 new lines, 25
  bar figures gone; every changed block rendered and compared: all better
  or neutral. Held-out set (run dx-h3 against `out/held-int33`): 7 papers
  (9231 s11 P11, w12 P12, w13 P23; 9709 s18 P52, s22 P43, w11 P23, w18
  P53), 16 new lines, 9 bar figures gone, all better. Golden 627/627.
  Image bars in that page check: runs img-f1 and img-h1 against
  `out/int-43` and `out/held-int43` change nothing (no page there depends
  on it); golden 627/627.
- **Remaining:** 9709 s14 Paper 11 Q9(ii), PDF page 3: "4 tan θfor" has no
  space after θ in the text layer, so the formula stops at `4\tan` and θ
  stays with the prose. A bracket that shares its line with other ink (the
  radical of 16π√(a/11g), 9231 w13 Paper 23, PDF page 5) is not moved.
  `lim` with its limit below (9231 s18 Paper 12 Q5(ii)) and integrals with
  limits in these papers (9709 s17 Paper 31 Q3(ii), PDF page 5,
  ∫₀¹ y dx = ln(2e/(e + 1))) are still unread.

### Terms of one expression wrapped one at a time across source lines

- **Status:** fixed, awaiting review (branch `night-vars2`)
- **Category and first failing stage:** written notation (`inline-math.js`
  `italicVariables`, `placeLineItems`)
- **Source:** night run 2026-12-23. Cambridge 0606 s25 Paper 12, PDF page 6
  ("and that $x$ - 2 is a factor": the row is printed as several source
  lines on one baseline, with the display p′(−1) = 21 between them); 0580
  w24 Paper 42 ("3$m$ - 5$n$ - 4$m$ + 8$n$", "f($x$) = 2$x$ - 5",
  "Differentiate $x^{3}$ - 9$x^{2}$ - 48$x$", every glyph run a line of its
  own); 9709 w19 Paper 33, PDF page 9 ("arg $v$ = arg u + ⅓π").
- **Symptoms and causes:** the detector reads each source line alone. Where
  one row is printed as several source lines (a display between its words,
  a polynomial set run by run), a letter whose sign and number or whose
  sibling letters sit on another line saw nothing beside it and was wrapped,
  while the same expression on one line stays plain. "arg" was not a
  function name.
- **Rules:** after placement each variable is read again against its
  block's stored text, by the same test as on its line (a sign joining it to
  a number, a function name applied to it or beside it, an operator joining
  it to another symbol; a relation, comma or full stop ends the side). The
  symbols there are the italic letter runs and Greek letters of the block's
  source lines, placed like the variables. This check only takes wraps away,
  so a term stays plain like its siblings across a line break. arg is a
  function name, and a ratio's colon is an operator (w : (x + y + z)).
- **Checked:** whole night corpus against out/int-37 (run v2-r1): 16 papers,
  42 lines change, every one a variable now left plain inside an expression
  whose other terms were already plain or are now plain too ("x - 2 is a
  factor", "3m - 5n - 4m + 8n", "x³ - 9x² - 48x", "3r² + 3r + 1", "v = 44t -
  6t² - 36", "arg v = arg u + ⅓π", "for 0 ≤ x ≤ ¼π"); no line gains a wrap
  or changes otherwise. Golden 627/627. Held-out set against
  out/held-int37 (run held-v2-r1): 11 papers, 18 lines, the same kind
  ("(n - 8)(n - 7)", "(x - 5)km/h", "cot²y + cosec y - 5 = 0").
- **Remaining:** where a row's runs are still out of order when variables are
  placed ("(x) f = 2 ln(3x − 4)" before it reads f(x), 0606 s25 Paper 12,
  PDF page 10), the upright f stops the reading and f($x$) keeps its wrap.
  Expressions are left plain rather than built whole; that waits for the
  maths rows (built in one source run since "Expressions in prose left as
  plain text").

### Function names in stacked fraction parts written as letters

- **Status:** fixed, awaiting review (branch `night-matrices`, written_layout
  54 → 55). Checked by Claude on 2026-12-23; awaiting the owner's
  confirmation.
- **Category and first failing stage:** stacked fractions (written-layout.js
  `fractionPiece`, used by `stackFractions`)
- **Source:** the coordinator's unseen check: parts such as
  `\frac{sin^{6}x}{cosx}` and `\frac{1}{cos\theta}`.
- **Symptom and cause:** `fractionPiece` joined a part's spans as printed, so
  an upright "cos" span and an italic "x" span became the letters "cosx".
- **Rule:** in a part's full-size spans that are not italic, a function name
  from `mathFunctions` standing as a word is written with `functionLatex`,
  as display rows write it: `\frac{\sin ^{6}x}{\cos x}`. Italic letters stay
  letters.
- **Checked:** night corpus (run fn-f1 against `out/int-37`) and held-out
  set (run fn-h1 against `out/held-int37`): no change, since none of these
  papers has such a part on the text route, nor do 38 further 9231 and
  9709 archive papers outside both held-out sets (main's output). A scratch
  call of `stackFractions` on a hand-made sin⁶x over cos x gave
  `\frac{\sin ^{6}x}{\cos x}`; no real page in the available papers shows
  the fix.
- **Remaining:** none known; confirm on the unseen papers that showed it.

### Integrals with a limit on the integrand's line, lim with its limit under it

- **Status:** fixed, awaiting review (branch `night-matrices`, written_layout
  55 → 56). Rendered and compared by Claude on 2026-12-23; awaiting the
  owner's confirmation.
- **Category and first failing stage:** written displays (written-display.js)
- **Source:** Cambridge 9709 s17 Paper 31 Q3(ii), PDF page 5 (∫₀¹ y dx =
  ln(2e/(e + 1))); 9231 s18 Paper 12 Q5(ii), PDF page 9 (lim_{n→∞}
  S₂ₙ/n² and lim_{n→∞} S₂ₙ₊₁/n²).
- **Symptoms and causes:**
  - MuPDF reads the lower limit of ∫ and the integrand as one line ("0 y dx
    = ln"), so the integral found its upper limit only and was refused; the
    line's base was the limit's, so the fraction on the row was not read
    either.
  - "lim" ended a prose line with "n→∞" a line of its own under it; no
    display construct read it.
  - A word with a ligature ("ﬁnd") counted only its plain letters ("nd"),
    so it was taken for maths and the formula after it was refused.
- **Rules:**
  - Small ink below the baseline at the start of the piece set against the
    sign's foot is a piece of its own (the lower limit); the rest of the
    line stands on the baseline of its own full-size ink.
  - "lim" (upright, a word) with small pieces centred under it, 0.3–1.3 em
    below its baseline, reading letters/digits → limit, is
    `\lim_{n\to \infty}`, split from the words of its line; it is a term,
    never an anchor.
  - A prose word's letters are counted after NFKC normalisation.
  - The differential that ends an integrand (dx, du, dθ: the first d and
    letter after the sign that ends the formula or stands before a relation
    or an operator) is set off by a thin space, `\int_{0}^{1}y\,dx`
    (written_layout 58 → 59). A d elsewhere (dy/dx, inside a command) is
    left alone.
- **Checked:** night corpus (run lim-f2 against `out/int-40`): 3 papers
  changed, each block rendered and compared, all better: 9231 s18 Paper 12
  Q5(ii) (both limits), 9709 s17 Paper 31 Q3(ii) and 9709 s21 Paper 31,
  PDF page 15 (∫₁⁸ y dx = 18 ln 2 − 9). Held-out set (run lim-h2 against
  `out/held-int40`): only 9231 w13 Paper 23, PDF page 3, "and ﬁnd
  P(T > 10)" now reads `P(T>10)` (the ligature rule). Golden 627/627.
  Thin space (runs dx-f5 and dx-h5 against `out/int-43` and
  `out/held-int43`): 9 corpus papers (0606 w23 P22; 9231 s20 P13, s22 P13,
  s24 P23, s25 P24; 9709 s17 P31, s21 P31, w11 P32, w19 P33) and 0606 w17
  P23 in the held-out set change, each line only by `\,` before its
  integrand's dx, du, dt or dθ. Golden 627/627.

### Vector arrows set as glyph lines over capital letters left apart

- **Status:** fixed, awaiting review (branch `night-matrices`, written_layout
  56 → 57). Rendered and compared by Claude on 2026-12-23; awaiting the
  owner's confirmation.
- **Category and first failing stage:** written displays (written-display.js)
- **Source:** Cambridge 9709 w11 Paper 32 Q7, PDF page 3 (OA = i + 2j + 2k,
  AP = λAB); 9709 s14 Paper 11 Q8, PDF page 3 (OA and OB as column
  vectors); 9709 s21 Paper 31 Q8, PDF page 12; 9709 s09 Paper 1, PDF page 3
  (OA.OB).
- **Symptoms and causes:** the arrow over a vector is a line of glyphs of its
  own ("−−→": minus pieces and a head, the head undecoded in some fonts) a
  little above the letters. It stayed as a text line "−−→", the letters as
  plain capitals, and the arrow's ink beside the row kept the column-vector
  rows from reading.
- **Rules:**
  - A piece whose ink is two or more glyphs, all "−" pieces of one font
    ending in "→" (or an undecoded glyph of that font), over a word of
    capitals 0.4–1.1 em below it that spans it (within 0.5 em at each end),
    makes that word a term `\overrightarrow{OA}` split from its line; the
    arrow is part of the term. Such a term anchors a row as a matrix does.
  - A point set between two such vectors (OA.OB) is `\cdot`.
  - A part split from a piece starts at its ink (also for the "lim" split of
    written_layout 56: a leading space crashed `straddling`).
  - When the formula at a row's relation is refused, the row's first vector
    term is tried as a formula by itself (written_layout 59 → 60): a prose
    "p = 3" earlier in the line stays text.
- **Checked:** night corpus (run vec-f2 against the integral/lim run lim-f2
  and main's `out/int-40`): only 9709 s09 P1, s14 P11, s21 P31 and w11 P32
  change, every block rendered and compared, all better: OA, OB and AP =
  λAB as `\overrightarrow{…}`, the column-vector rows now read whole, and
  `\overrightarrow{OA}\cdot \overrightarrow{OB}`. Held-out set (run vec-h2
  against lim-h2): unchanged. Golden 627/627. The first run (vec-f1) failed
  on 9709 s09 P1 on the leading-space crash, fixed before vec-f2.
- **Remaining:** a vector in a prose line that also holds an equation which
  stays prose ("For the case where p = 3, ﬁnd the unit vector in the
  direction of BA", 9709 s14 Paper 11 Q8(ii)) is not read: the row's first
  formula is refused and the vector is not tried alone. Arrows drawn as
  paths over prose letters, and bars (overlines), are not handled here.

### Decades, figure letters and codes read as quantities

- **Status:** Fixed on `subjects-quantities`
- **Category and first failing stage:** notation (`mcq_notation`, `written_notation`)
- **Source:** Cambridge 9708 June 2023 Paper 22 Q1, PDF page 2; 0460 November 2015
  Paper 13 Q2 to Q4, PDF pages 9, 13 and 16; 0478 June 2016 Paper 11 Q7, PDF page 8.
- **Symptom:** "since the 1970s" was 1970 seconds, "Fig. 4A" and "Figs 6A, 6B and
  6C" amperes and coulombs, "seat 035C" 35 coulombs.
- **Expected:** plain text.
- **Cause:** a number set tight against a unit letter is a quantity in a science
  paper, and nothing told these from one.
- **General rule:** set tight, a year ending in 0 before "s" is a decade; a whole
  number opening with 0 is a code; a capital after the number a reference word
  names (Fig., Table, Source, Question …, also in a list of them) is its letter.
- **Must not change:** "13A fuse", "0.35 C", "1200 s", "heated for 180s".
- **Checked:** old and new rule over the 25,139 text blocks of 77 maths and science
  papers and 54 papers in other subjects: of 1,719 quantities only the 20 of these
  kinds changed.
- **Change:** `webui/whiskers/quantities.js`; `mcq_notation` 36 to 37,
  `written_notation` 38.

### Plural abbreviations read as chemical formulas

- **Status:** Fixed on `subjects-abbreviations`
- **Category and first failing stage:** notation (`mcq_notation`, `written_notation`)
- **Source:** Cambridge 0420 November 2009 Paper 1 ("its music CDs"); 9608 June 2021 Paper 41.
- **Symptom:** "CDs" was carbon and darmstadtium, `\ce{CDs}`; "PCs" and "CFCs" would end
  in caesium.
- **Expected:** plain text.
- **Cause:** C, D-s and C-s are all element symbols.
- **General rule:** two or more capitals and a final "s", with nothing else, is a plural
  abbreviation.
- **Must not change:** GaAs, CsCl, "2COs" (an amount before it).
- **Checked:** old and new rule over the 17,135 text blocks of 113 papers: 4 change, all
  such words.
- **Change:** `webui/whiskers/chemistry.js`; `mcq_notation` 36 to 37, `written_notation` 38.

### A page set further in hides its question, and "[Total: 25 marks]" stays as text

- **Status:** Fixed on `subjects-numbering`
- **Category and first failing stage:** merged questions, furniture (`written_layout`)
- **Source:** Cambridge 0420 November 2009 Paper 1 Q9, PDF page 8; 0460 November 2015
  Paper 13, PDF pages 6, 11, 15, 19, 23 and 27.
- **Symptom:** 0420: Q9 to Q17 all inside Q8. 0460: "[Total: 25 marks]", "END OF QUESTION
  1" and "QUESTION 2" at the end of question 1, and so on for each question.
- **Expected:** 17 questions; no closing lines in the question.
- **Cause:** the page was set in by 18 pt and a moved edge was followed only up to 14 pt;
  one missed number holds back all later ones. The total was read only without "marks".
- **General rule:** a bold next number opening a page, with nothing left of it, may sit
  up to 24 pt in. A total may end in "marks".
- **Must not change:** numbers inside a question's body; nested "(a)", "(b)" under a
  roman part (0580 November 2024 Paper 42, 0607 June 2024 Paper 42).
- **Checked:** 93 Cambridge papers, 12 of them held out: only these two change.
- **Remaining:** an Act quoted with its own "(a)", "(b)" (9084 June 2010 Paper 23 Q2, PDF
  page 3) still goes to the question's parts. Telling it by its margin moved real nested
  parts in the two maths papers above, so that rule was dropped.
- **Change:** `webui/whiskers/written-layout.js`; `written_layout` 60.

### Text before a group of questions lost, or left in the question before

- **Status:** Fixed on `subjects-groups` (Cambridge written papers)
- **Category and first failing stage:** lost source text, wrong ownership (`written_layout`)
- **Source:** Cambridge 9713 June 2010 Paper 11 and November 2011 Paper 33 (scenarios);
  0547 June 2015 Paper 13 Q16, PDF page 8; 0511 June 2016 Paper 42 PDF page 9; 0510
  November 2010 Paper 42; 9719 June 2018 Paper 23; 9389 November 2019 Paper 41 PDF page 2;
  9489 November 2023 Paper 41 PDF page 2; 0470 November 2014 Paper 11.
- **Symptom:** the first scenario or instruction of a paper was dropped and each later one
  closed the question before it. "Depth Study 2: ..." ended Q4 and "Answer any two
  questions." opened Q5. 0547 stopped at Q15 of 25: Q16 has a heading and no number. In
  0511 a "Part B" after a printed total was dropped with its 5 marks.
- **Expected:** the text is a section linked to the questions it introduces.
- **Cause:** only centred "Section A" headings without a digit in their title opened a
  section; other text between questions had no owner.
- **General rule:** a heading at the number edge naming the next questions opens their
  section, with the titles above it and the text below; the text directly above a question
  that follows a closed one is its section too. A group inside a section keeps the
  section's name and instruction, because the app shows one section for a question.
  Centred "Section 1", dated titles after a colon, and "Depth Study/Option/Topic/Theme N:
  title" are sections. Marked text after a total, and a heading naming one question whose
  number is not printed, are known only at the end, so the document is read once more.
- **Must not change:** IB papers; the paper's own "Answer two questions from one section
  only."; lists of formulae between questions; running heads.
- **Checked:** 93 Cambridge papers, 12 of them held out, and 15 more history, law and
  classics papers. No question, mark or part changes outside the papers above. Seven
  papers gain only their introduction (9702 June 2023 Paper 33, 8680 June 2025 Paper 22).
- **Remaining:** EITHER and OR stay unread (recorded decision).
- **Change:** `webui/whiskers/written-layout.js`, `kernel.js`; `written_layout` 61.

### Multiple-choice papers whose numbers are off the standard edge

- **Status:** Fixed on `subjects-mcq2003`
- **Category and first failing stage:** missing questions (`mcq_layout`)
- **Source:** Cambridge 9706 November 2003 Paper 3 (all 30 questions, from PDF page 2);
  9706 June 2003 Papers 1 and 3 (1 question of 30 read); 9706 November 2004 Paper 3
  Q15 and Q16, PDF pages 6 and 7; 9706 June 2024 Paper 12 Q12 and Q14, PDF pages 5 and 6.
- **Symptom:** "No multiple-choice questions found.", or a paper saved with questions
  missing and no warning; 9706 June 2024 Paper 12 failed on two questions both numbered 1.
- **Expected:** every printed question.
- **Cause:** a question number was read only between 48 and 51 pt. Originals of 2002 to
  2004 print it at 57 pt, some at 43, and may mark bold only through the font on
  alternate pages. In the 2024 paper "12" and "14" are typed in two pieces.
- **General rule:** a number left of the stem's indent is a question when it carries on
  from the last question read, one by one; this reading is used for a page only when it
  finds more questions than the standard edge. Two touching digits at the edge are one number.
- **Must not change:** papers at the standard edge; numbered statements 1 to 3 at the
  stem's indent (Chemistry Section B).
- **Checked:** 93 Cambridge multiple-choice papers and Paper 3s, 2002 to 2025, and 40
  more of 2024 and 2025: 21 papers gained questions, all now complete; every other paper
  is identical.
- **Remaining:** none known.
- **Change:** `webui/whiskers/mcq-boundaries.js`, `kernel.js`; `mcq_layout` 35 to 36.

### A space after a ligature, and Wingdings bullets read as "y"

- **Status:** Fixed on `subjects-ib-glyphs`
- **Category and first failing stage:** bad characters (`page_text`)
- **Source:** IB Business and management May 2015 Paper 1 SL, PDF pages 2 and 3; ITGS
  November 2012 Paper 1 SL, PDF pages 4 and 5; Business management May 2024 Paper 2 TZ2
  HL Q4, PDF pages 10 and 11.
- **Symptom:** "Deﬁ ne", "key fi eld", "read offl ine"; bullets read "y" or a
  private-use code.
- **Expected:** "Deﬁne", "key field"; "•".
- **Cause:** the typesetter left a space glyph over the second half of each ligature.
  The bullet is one Wingdings glyph, coded U+F09F in one file and "y" in the other.
- **General rule:** a space that starts inside the ligature before it is not a gap.
  Wingdings U+F09F is a bullet and U+F0A7 a small square; "y" is the bullet only in
  Adobe's "Wingdings-Regular".
- **Must not change:** a normal space after a word ending in a ligature.
- **Checked:** text lines of 115 papers and 48 more IB papers chosen at random, against
  the reader before: only such lines differ. The spaces show in 3 of the 163.
- **Remaining:** none known.
- **Change:** `webui/whiskers/mupdf-evidence.js`, `unicode-defaults.js`; `page_text` 22 to 23.

### Formulas in two typefaces beside each other: one letter from another font

- **Status:** fixed, awaiting review (problem report, 0654 s03 P1 Q21)
- **Category and first failing stage:** presentation (`math.js`); the stored
  formulas and font evidence are right
- **Source:** Cambridge IGCSE 0654 June 2003 Paper 1 Q21, PDF page 9; SHA-256
  36b18e6c35a61fdfa3445c2f8809ba880f07bb79423781acdb3a5784dd998335
- **Symptom:** Al₂O₃ and AgCl were drawn in the serif maths font, PbS and SiO₂
  in the sans-serif one.
- **Expected:** all four in the sans-serif font of the paper.
- **Cause:** the paper sets the l of Al and Cl in Bookman Light Italic. A
  formula took a printed family only when every span agreed, and otherwise fell
  back to the syllabus font, or to serif where none is recorded.
- **General rule:** a formula is drawn in the family that most of its printed
  letters and digits are set in; with no majority the earlier fallback stays.
- **Must not change:** formulas whose spans agree; formulas with no recognised
  font. No formula moved from one family to the other.
- **Scope checked:** `several boards`: the font decision for every formula of
  0654 s03 P1 and of 77 Cambridge and IB maths and science papers.
- **Change:** `webui/math.js`; rendering only, so no component revision.
- **Not verified:** the drawn page in a browser.

### Threshold sheets: rows without their own marks dropped, options given another option's total

- **Status:** fixed, awaiting review
- **Category and first failing stage:** `threshold_layout` (grade threshold sheets)
- **Source:** 4,096 distinct Cambridge `*_gt.pdf` sheets, 2006 to 2025. Examples:
  9691 June 2011, PDF page 1 (AX, AY); 9609 March 2021 (BYJ); 0580 June 2019
  (AY); 0607 March 2021 (BY); 9679 November 2016 (Component 1); 9084 June 2017
- **Symptom, most without an issue being reported:**
  - 618 option rows and 70 component rows missing;
  - 516 options with the wrong total: Core options given the Extended total,
    options of A2 papers alone given the whole A Level's, the Core total of
    0607 given to Extended (whose rows were then dropped as impossible).
- **Cause:** marks printed once for two or three options sit between their rows,
  so no row held both a label and marks. Rows were read only when they began
  with "Component", and "." (for a dash), "2*", "31`" and dis, mer, pas were not
  recognised. Only an "A Level … AS" pair of totals was understood.
- **General rules:**
  - marks printed once for several rows are centred on them: rows without marks
    pair off above and below;
  - a row printed without marks sets no grade, and is kept with none;
  - a table headed "Component" may print bare numbers;
  - each stated total keeps what it is stated for; an option that cannot reach
    the highest grade is on the lower tier or route, and an A* at or below half
    the A Level total is out of the smaller total (lowest full A Level A* on any
    sheet: 52%). Where the sheet does not settle it, no total is stored;
  - marks above a stated total contradict the statement, not the row: the marks
    stay and the total is left out.
- **Must not change:** every other row of all sheets: the comparison before and
  after shows no other difference.
- **Checked:** all 4,096 sheets against a second PDF library (pdfium): 48,806 of
  48,920 rows with marks confirmed, label and marks in order; the other 114, in 17
  sheets, are cells pdfium reads down the column. Six sheets compared by eye with
  the page, four of them from those 17.
- **0445 November 2013** prints 11 components, not 12 (no Component 42): complete.
- **Remaining:** contradictions printed on the sheets themselves: 9709 November
  2013 JZ (D 197 above C 138), 0510 November 2013 EW ("1321"); 0450 of 2011 to
  2013, "200 (without coursework) or 250 (with coursework)", has no total on
  options with coursework; 0510 November 2015 heads Components 51 to 53 "A/1, B/2"
  and is stored under A, B. 8686 November 2015 is a damaged file.
- **Change:** `webui/whiskers/threshold-layout.js`; `threshold_layout` 1 to 2.

### Examiner reports: joint papers, missed headings, stray footers, symbols

- **Status:** Fixed on `readers-layouts`; not browser-tested
- **Category and first failing stage:** `report_layout` (examiner reports)
- **Source:** all 3,922 readable Cambridge examiner reports in the library.
- **Symptom:**
  - "Papers 0486/01 and 0486/04" was not a heading, so the report went under the
    paper before it or was dropped (73 reports);
  - question headings without bold, "Question A1", "Task 2", "Assignment 1",
    "Depth Study C" and "Comments on specific tasks" were left inside the text;
  - "3 © 2011" was kept as a paragraph; "Key Media Concepts" (9607) was refused as
    a paper title; ticks, "×" and bullets were unread codes;
  - a question heading with nothing printed under it was dropped, and in 0411,
    0519 and 0525 that heading is the answer or the play;
  - paragraphs set in a second font became headings at every "Section 3 is the
    most challenging part…".
- **General rules:**
  - two paper numbers in one heading, or two headings with nothing between, head
    one report, labelled "1+4";
  - a question number, or number and title, is a heading without bold when space
    of 6 points or more stands above and below;
  - a line over 60 characters is prose, not a heading, when its paragraph closes
    with a full stop;
  - an unreadable glyph alone before text is a bullet; private-use codes of
    Symbol and Wingdings read as those fonts print them.
- **Must not change:** wording. The words of every report were compared before and
  after: only copyright lines and page numbers, words now in a paper heading and
  repaired codes differ. No threshold sheet holds a private-use code.
- **Remaining:** glyphs with no Unicode mapping (all Arabic in 0508; Urdu, Arabic
  and Tamil passages in 8680, 8686, 9676, 9680, 9686, 9687, 9689) stay "�". A few
  one-line headings over 60 characters that end in a full stop (9389 November
  2016 Paper 12, Section C) now stay in the text. Formulas read as jumbled text.
- **Change:** `webui/whiskers/report-layout.js`, `webui/whiskers/mupdf-lines.js`,
  `webui/report-view.js`, `webui/report-trends.js`; `report_layout` 2 to 3.

  on 9709 s09 P1 on the leading-space crash, fixed before vec-f2. Vector
  alone (runs vv-f1 and vv-h1 against dx-f5 and dx-h5, main's
  written_layout 59): only 9709 s14 Paper 11 Q8(ii), PDF page 3, changes,
  rendered and compared: "… in the direction of $\overrightarrow{BA}$.",
  the stray "−−→" line gone; held-out unchanged; golden 627/627.
- **Remaining:** arrows drawn as paths over prose letters, and bars
  (overlines), are not handled here.

### Expressions in prose left as plain text

- **Status:** fixed, awaiting review (branch `night-vars2`)
- **Category and first failing stage:** written notation (`inline-math.js`
  `inlineExpressions`, after `inlineRowOrder` in `kernel.js`)
- **Source:** night run 2026-12-23. Cambridge 9709 w22 Paper 12, PDF page 7
  ("Hence solve the equation 4x² + 20x + 6 = 45."); 9709 s09 Paper 1, PDF
  page 1 ("the line y = kx −4 intersects the curve y = x² −2x"); 0606 s18
  Paper 11 ("8x - 4y - 5 = 0"); 9231 s16 Paper 11 ("x⁶ −21x⁴ + 35x² −7 =
  0"); 0580 w24 Paper 42 ("3m - 5n - 4m + 8n").
- **Symptoms and causes:** a lone italic letter is a variable, and since
  "Terms of one expression wrapped one at a time" every term of an
  expression is left plain. Nothing set the expression itself, so an
  equation in a sentence was plain text while MathType rows beside it were
  formulas.
- **Rules:** on the stored text in its final order, a run is the longest
  stretch of the block's symbols (italic letter runs and Greek letters of
  its source lines, placed like the variables, and variables already set),
  numbers, signs and relations, balanced brackets, Unicode scripts,
  degrees, a letter before its bracket (f(x)), function names (sin, cot x
  set tight as cotx) and a root over a number alone (√3). A word, a comma, a
  full stop or a bracket left open ends it. It becomes one formula when it
  holds a symbol and an operator after its first term, starts with a term,
  a bracket, a function or (after punctuation) a sign, and ends with a term,
  bracket or script. The join is not certain, and the run is left as it
  was, when something it cannot read touches it: a built-up formula, a root
  over more, a slash, a prime, a ratio's colon, a comma before a number, a
  single upright letter (i, j, k), a word set tight against it (θfor,
  gf(x)) except after its closing bracket, or a number set small as plain
  text (the 9 of a stacked fraction; not the script digit of a span taken
  in, the 1 of u_{n+1}). A span built up from a fraction or a root
  (\frac, \sqrt, with only signs, relations, function names and Greek
  letters besides) is a term of the run, kept as set, when a sign or
  relation beside it or inside it joins it to the run ("$y=\frac{1}{3}x+1$",
  "$5\frac{dx}{dt}=(20-x)(40-x)$", "$y = \frac{9}{4}x^{2}-12x+18$", 9709 w22
  Paper 12); a √ over the digits after it inside the span becomes
  \sqrt{…}, and one over more leaves the span unread. A minus or ± set tight
  before a run leads it after a word too when an operator follows the
  run's first term ("the vector $-a\mathbf{i}+2\mathbf{j}+4\mathbf{k}$",
  9231 s18 Paper 12; "for $-\frac{1}{4}\pi<\theta<\frac{3}{4}\pi$", 9231
  w12 Paper 12); a lone signed number after a word ("is −1.", "between -3
  and 3") stays plain, and so does a sign after a word holding symbols
  ("z² −2piz −q = 0", 9709 s21 Paper 31, whose run starts in z²). When
  neither the stored text nor the carried text gives a symbol's place (a
  row set in glyph order from interleaved source lines, whose letters have
  no source neighbours left), a symbol whose letters stand alone as a symbol
  at every such place on the block's source lines, and stand alone in the
  stored text exactly as often, is a symbol at each of those places; a
  letter also standing alone upright, or a symbol with differing LaTeX at
  its places, is not placed this way. A symbol (or a span
  of one symbol and its scripts) applied to a bracket set tight after it,
  closing the run, is a function's value and needs no operator:
  "$\mathrm{G}_{X}(t)$" (9231 w21 Paper 43 Q5), "$P_{n}(x)$" (9231 w24
  Paper 13); a single letter before a bracket, with scripts between, may
  head one when a symbol is inside ("$f^{-1}(x)$", 0580 w24 Paper 42 Q9),
  and so may upright Var: "$\operatorname{Var}(W)$" (9709 s23 Paper 62),
  "$\operatorname{Var}(X^{2})$" (9231 w21 Paper 43 Q2(d)); E(X) is a letter
  before its bracket already ("$E(W)$").
  Where the row order (written-math.js inlineRowOrder) moved characters
  after inline variables ("x 3 - x³" stored as "3x - x³"), the block's
  symbols are located on the text as the variables read it and carried to
  the same occurrence of their letters ("Differentiate $3x-x^{3}$", 0580
  s25 Paper 22 Q21(b)(i)); a letter whose count changed, or a symbol run
  no longer side by side, is dropped. An item may also be found by the two
  characters on one side of it (the x of "f⁻¹(x)", whose ¹ is a source line
  of its own). A letter under a mean's bar (written-math.js meanBars)
  keeps its LaTeX as a symbol of the run ("Σ(t − t̄)² = 876" is
  $\Sigma(t-\bar{t})^{2}=876$), and a span of one symbol set as \bar{x} or
  \mathbf{x} is taken in like any other ("$\bar{x}=6.246$"). Between two relations, terms side by
  side across a space are two statements (y ⩽ 2x     3x + 4y ⩾ 12); two
  numbers side by side across a space, or a number after a letter across
  one (5y Y 60), end the run, except groups of three digits, which each keep
  a thin space (1\,560\,000). A dash tight between
  letters, a hyphen tight after a letter (I-123) or two letters joined by a
  dash alone (the x – y plane) are not a formula. Scripts become ^{…}/_{…},
  ° ^{\circ}, ≤ ≥ \le \ge, ⩽ ⩾ \leqslant \geqslant, function names
  \sin and \operatorname{cosec}; spans of one symbol and its scripts
  inside the run (variables, u_{r}, \mathrm{e}^{rx}) are taken into it
  ("Let $u_{r}=\mathrm{e}^{rx}(\mathrm{e}^{2x}-2\mathrm{e}^{x}+1)$", 9231
  s22 Paper 13 Q4). A Unicode script after such a span that already has
  a script of its kind (printed e^{x²}, stored as $\mathrm{e}^{x}$²) is
  not read, since whether it nests is not certain, so the run is left as it
  was; a formula with two superscripts or two subscripts on one symbol, or
  unbalanced braces, is never set. A drawn root whose overbar covers more
  than letters and digits (radicals.js marks the characters under it) is
  one term when what it covers reads as an expression (numbers, symbols,
  signs between terms, balanced brackets, scripts on a term), and such a
  root is maths by itself: "$\sqrt{1+x^{2}}$" (9231 s24 Paper 21 and 22
  Q7(a), the denominator of a displayed integral, was "√1+x²"); an
  upright word or a leading sign under it, or ink of another line under its
  bar (the ² of √(x² + 16) set as a line of its own, 9231 w24 Paper 21 Q7),
  leaves the root unread. In the variables' block-text check ("Terms of one expression
  wrapped one at a time"), a letter inside a formula already set is that
  formula's, so the t of $\mathrm{G}_{X}$(t) (9231 w21 Paper 43 Q5) is not
  joined to its script X through the bracket.
- **Checked:** whole night corpus against out/int-49 (run v3-r9, main
  7b9a220): 39 papers, 206 lines change, 168 formulas added; every changed
  line keeps its letters and digits (census with $, braces, ^, _, \,
  spaces, operator commands and Greek spelling stripped, scripts
  normalised), and no word of the old line is glued to another (words
  compared with $ removed and \, read as a space). Golden 594/627: the 33
  changes are the new formulas (listed for review). Held-out set against
  out/held-int49 (run held-v3-r9): 24 papers, 142 lines, census and words
  clean; the same three French papers fail in both runs. Built-up spans
  taken in (run v4-r3 against out/int-56, main 767dd2f): 9 papers and 23
  lines in the corpus, 5 papers and 10 lines held out, census and words
  clean, golden 627/627. Functions applied to brackets, symbols carried
  through the row order, mean bars and bold vectors (run v6-r1 against
  out/int-59, main 3b06972): 21 papers and 56 lines in the corpus, 12
  papers and 38 lines held out, census and words clean; golden 625/627, the
  two changes "f($x$)" → "$f(x)$" (9709 s09 Paper 1) and "p($x$)" →
  "$p(x)$" (9709 w11 Paper 32). No mean bar sits inside an expression in
  these sets; the \bar rule was checked on the expression reader alone.
  Leading signs after a word, lone symbols, drawn roots and upright Var
  (run v9-r1 against out/int-69, main cad83ff): 3 papers and 6 lines in
  the corpus, 2 papers and 2 lines held out, census and words clean;
  golden 627/627. No row whose symbols lost
  their source neighbours occurs in these sets (the lone-symbol rule
  changes nothing there); an extra scan of 9231 Papers 21 and 41,
  2022–2024, adds three drawn roots and three Var lines, rendered.
- **Remaining:** rows whose runs are reordered after placement (f(x) = 2x −
  5 g(x) = x² − 2x, 0580 w24 Paper 42, PDF page 17) have no located symbols
  and stay plain; a root over more than a number is left as it was unless
  it is drawn; a run before a comma and a number ("1 +
  $\frac{1}{\alpha}$, 1 + …") is not certain; a misread
  relation glyph read as a letter ("x + 5y Y 60", 0580 s10 Paper 41)
  stays plain; "angle ABC = 58°" becomes $ABC=58^{\circ}$ without \angle.

### Mean bars over letters lost (x̄ read as x)

- **Status:** fixed, awaiting review (branch `night-matrices`, written_layout
  63 → 64, written_notation 39 → 40). Rendered and compared by Claude on
  2026-12-23; awaiting the owner's confirmation.
- **Category and first failing stage:** written displays (written-display.js),
  inline variables (inline-math.js `italicVariables`); the bar test is
  written-math.js `meanBars`.
- **Source:** the coordinator's unseen check ("Σ(t − t)² = 876" for
  Σ(t − t̄)²). Cambridge 9231 w21 Paper 43 Q1, PDF page 3 (x̄ = 25.6, "where
  x̄ is the sample mean"); extra archive papers, not in the night sets:
  9231 s11 P22, s12 P21 (Σ(x − x̄)²), w08 P2, w14 P21, w15 P23, w16 P21,
  s07 P2; 9709 m19 P72 PDF page 7 (P(X̄ > 5)), w11 P72, w23 P62 PDF page 7
  (h̄, H̄), w24 P62 PDF page 5 (P(X̄ > 36), P(X̄ < a)).
- **Symptoms and causes:** the bar of a sample mean is a short drawn rule or
  a one-pixel image painted over the letter. No reader looked for it, so x̄
  was read as x, both as a lone variable (`$x$`) and in displays
  (`\Sigma(x-x)^{2}`); where the bar was a drawn path the display left the
  row to the text route as unread ink.
- **Rules:**
  - A level rule or image bar 0.3–1.1 em wide over exactly one italic letter,
    within a quarter em of its sides, its middle 0.45–1.05 em above the
    letter's baseline, is that letter's bar, unless ink is set just over it
    (a numerator: the bar is a fraction's, 1/n or the 1/x before d²y/dx²).
    Only a line of text passing over the bar, which runs on letter by
    letter beyond both of its ends, does not count; that run does not grow
    through ink set just over another bar (the next fraction's numerator).
  - A display reads the letter as `\bar{x}` (its text x̄) and counts the bar
    as read; a lone italic variable is `\bar{x}` and is maths whatever the
    words beside it.
- **Checked:** night corpus (run bar-f1 against `out/int-49`): only 9700 w24
  Paper 42, PDF page 12, changes: the two x̄ of the t-test formula's
  numerator, still fragmented as before, now read `\bar{x}`. Held-out set
  (run bar-h1 against `out/held-int49`): only 9231 w21 Paper 43 Q1, now
  `\bar{x}=25.6` and "where $\bar{x}$ is the sample mean". Extra archive
  scan (30 + 30 papers of 9709 P5/P6/P7 and 9231 P2/P4, runs barx-base and
  barx-new1): 13 papers change, all to `\bar{…}` at bars rendered and
  compared. The first rule (a numerator had to fit within the bar's span)
  read the 1/x of a 9231 display row (1/x · d²y/dx² + …, the coordinator's
  unseen check) as `\frac{1}{\bar{x}}`: its "1" ran on into the "d²y" of
  the next numerator. With the both-ends rule, runs fx-f1, fx-h1 and fx-x1
  match rt-f1, rt-h1 and barx-new1 exactly, and a bar scan of all 178
  papers finds the same bars. A scan of the night sets also finds bars over v̄ₑ (antineutrino)
  in IB Physics nov24 HP1 figure labels, which no text route reads. Golden
  627/627 for bar-f1; after the golden set was re-golded against a newer
  main, fx-f1 scores 594/627, losing exactly the lines `out/int-49` loses.
- **Remaining:** "∑(x − x̄)² = 78.5" in 9231 w21 Paper 43 Q1 stayed text
  (see the next-but-one entry, a sum sign with no limits). Σ(x − x̄)² with tall brackets set as lines of their own (9231 w16 P21,
  PDF page 4) stays in pieces, and a table cell's x̄ (9231 s07 P2, PDF
  page 4) is read as x. Bars over an upright letter (the anti-quark s̄)
  and over several letters are not read.

### A radical over an expression in a line of prose lost its extent

- **Status:** fixed, awaiting review (branch `night-matrices`, written_layout
  64 → 65). Rendered and compared by Claude on 2026-12-23; awaiting the
  owner's confirmation.
- **Category and first failing stage:** written displays (written-display.js)
- **Source:** the coordinator's unseen check ("√1+tany" for √(1 + tan y)).
  Cambridge 9231 s24 Paper 23, PDF page 5 ("the Maclaurin's series for
  √(cosh 2t) up to and including the term in t²", read "√cosh t2"); extra
  archive paper, not in the night sets: 9231 s21 P42, PDF page 6 ("Find
  Var (√X)").
- **Symptoms and causes:** radicals.js marks the radicand of a drawn radical
  exactly (the glyphs under its overbar), and displays read it as
  `\sqrt{…}`; but a radical in a line of prose has no relation to anchor a
  display, so the line stayed text: "√" then the radicand's characters in
  the source order, so its extent (and here the order of 2t) was lost.
- **Rules:**
  - In a piece that holds a prose word, a drawn "√" followed by marked
    glyphs (with a script set on the last) over more than a number is split
    out as a term of its own, `\sqrt{\cosh 2t}`, read from exactly those
    glyphs. It anchors a row as a vector does, so the line becomes prose
    around the formula.
  - A radicand with marked glyphs in another piece (a script line under the
    bar) leaves the radical to its row; a radical in a formula row is read
    with that row as before.
- **Checked:** night corpus (run rt-f1 against the mean-bar run bar-f1): only
  9231 s24 Paper 23, PDF page 5, changes: "By finding the Maclaurin's
  series for $\sqrt{\cosh 2t}$ up to and including the term in $t^{2}$,
  deduce an approximation to $s$.", one paragraph again; rendered and
  compared. Held-out set (run rt-h1 against bar-h1): unchanged. Extra
  archive scan (barx-new1 against barx-base): 9231 s21 P42 "Find Var
  $(\sqrt{X})$.", rendered. Golden 627/627.
- **Remaining:** "y = x² + 2√5x − 20" (0606 s22 Paper 11 Q8(a), held-out,
  PDF page 12) is right in extent (the radicand is 5) but its row is not
  read as a formula. "Find E(√X)." on the same page as Var (√X) stays
  text. A radical sign printed as a glyph with a separate drawn vinculum
  was not found in the night sets or the extra scan.

### A sum sign with no limits in a line of text stays text

- **Status:** fixed, awaiting review (branch `night-matrices`, written_layout
  65 → 66). Rendered and compared by Claude on 2026-12-23; awaiting the
  owner's confirmation.
- **Category and first failing stage:** written displays (written-display.js
  `expression`)
- **Source:** Cambridge 9231 w21 Paper 43 Q1, PDF page 3 (held-out:
  "∑(x − x̄)² = 78.5"); extra archive papers, not in the night sets: the
  summary statistics "∑x = …, ∑x² = …" of 9231 s20 P41 (PDF page 6), s21
  P42, s24 P43, w22 P43, w24 P42, w24 P43 and 9709 w24 P62.
- **Symptoms and causes:** the n-ary sum sign "∑" set at the text's size with
  no limits is not a character the display reader accepts, so the row
  stayed text ("∑x = 375.2").
- **Rules:**
  - The display reader accepts "∑" at most a quarter larger than the row's
    text and not as a script, and writes it `\sum`. A large sum with limits
    is left to its own readers as before.
- **Checked:** night corpus (run sm-f1 against rt-f1): unchanged. Held-out
  set (run sm-h1 against rt-h1): only 9231 w21 Paper 43 Q1, now
  `\sum (x-\bar{x})^{2}=78.5`. Extra archive scan (sm-x1 against
  barx-new1): the summary statistics of the seven papers above become
  formulas `\sum x=…`; 9231 s20 P41 PDF page 6 rendered and compared.
  Golden 627/627 at the time (before the golden set was re-golded). These
  runs predate the mean-bar both-ends fix, which changes nothing on any of
  these sets (runs fx-f1, fx-h1, fx-x1).
- **Remaining:** none found in these sets.

### A built-up fraction with a root over fractions left in pieces

- **Status:** fixed, awaiting review (branch `night-matrices`, page_text
  23 → 24, written_layout 66 → 68). Rendered and compared by Claude on
  2026-12-23; awaiting the owner's confirmation.
- **Category and first failing stage:** radical detection (radicals.js
  `radicandOf`), then written displays (written-display.js).
- **Source:** the coordinator's request after the mean-bar fix. Cambridge
  9700 w24 Paper 42 Q5(b)(ii), PDF page 12: the t-test formula
  t = |x̄₁ − x̄₂| / √(s₁²/n₁ + s₂²/n₂), its modulus signs drawn as rules,
  its radical drawn as strokes, tall brackets around the two fractions.
- **Symptoms and causes:** the formula came out as some 25 one-glyph text
  blocks and a figure cropped from its drawn ink.
  - radicals.js read a radical over a fraction only when every character
    under the overbar was over or under one bar. The "+" between the two
    fractions and the brackets around them sit across the bars' level, so
    the radical was not found and its strokes stayed as unread artwork.
  - Nothing read a radical over fractions as one part of a larger fraction:
    the main bar's reader looks for parts by their baselines, within
    1.4 em of the bar.
  - The display reader refused a script stacked on another of the other
    kind at its x (s₁², the ₁ set under the ²), as glyphs out of order.
- **Rules:**
  - Under a drawn radical, fraction bars on one level, with every character
    over or under one of them or set across that level beside them, make a
    radical over fractions: a sign of its own, as over one fraction. Such a
    sign keeps the box its overbar covers.
  - In a display, such a sign is `\sqrt{…}` over the fractions on the bars
    under it and the ink between them, read in order:
    `\sqrt{(\frac{s^{2}_{1}}{n_{1}}+\frac{s^{2}_{2}}{n_{2}})}`. Any other ink
    under the bar leaves it unread.
  - A fraction takes such a root as one part when the root's box starts
    within 0.6 em under (or ends within 0.6 em over) its bar.
  - A script stacked on the other kind at its x is read (s^{2}_{1}), except
    after a function's name: digits stacked there are a case fraction
    (9231 s18 P12 PDF page 21, "= i tan ½θ").
  - A fraction's drawn ink (a modulus, a mean's bar, the inner bars) is
    claimed with the formula, so it is not cropped as a figure.
- **Checked:**
  - Night corpus, run tt-f2 against `out/m66-f1` (main 4655c38): only
    9700 w24 Paper 42, PDF page 12, changes. It now reads
    `t=\frac{|\bar{x}_{1}-\bar{x}_{2}|}{\sqrt{(\frac{s^{2}_{1}}{n_{1}}+\frac{s^{2}_{2}}{n_{2}})}}`,
    one equation, and the figure cropped from the formula is gone.
    Rendered and compared.
  - The first run (tt-f1), without the function-name exception, read
    9231 s18 P12 "tan ½θ" as `\tan ^{1}_{2}\theta`; tt-f2 matches the base
    there.
  - Held-out set (tt-h1 against `out/m66-h1`) and the 58 extra papers
    (tt-x1 against `out/m66-x1`): unchanged.
  - Golden: 626/627, losing the same line as the base run m66-f1.
- **Remaining:** the key beside the formula, "x̄ = mean", is printed as a
  spacing macron "¯" before the x and still reads "¯$x$ = mean".

### A fraction in prose whose numerator's line runs into the row left unread

- **Status:** fixed, awaiting review (branch `night-matrices`, written_layout
  68 → 69). Rendered and compared by Claude on 2026-12-23; awaiting the
  owner's confirmation.
- **Category and first failing stage:** written displays (written-display.js,
  the stage for fractions in a sentence without a relation)
- **Source:** the coordinator's request. Cambridge 9231 s20 Paper 13
  Q7(c), PDF page 15 ("Show that P has position vector ⁵⁵⁄₂₇i − 5j + ²²⁄₂₇k
  and state a vector equation for PQ."). Also found in the night corpus,
  9231 s24 Paper 23 Q3(b), PDF page 7 ("Find the value of d²y/dx² at the
  point (−2, −1)."), and an extra archive paper, 9231 w23 P23 Q5, PDF
  page 9 ("for which d²y/dx² > 0").
- **Symptoms and causes:**
  - MuPDF gave the numerator "55" and the "−" after the fraction one
    line ("55 −"), and the denominator's "²" and the prose after it one
    line ("₂ at the point (").
  - Fractions in a relation's row are split at the bar's ends first (see
    `straddling`). Fractions in a sentence without a relation were not, so
    the piece ran past the bar and the fraction was refused. The line was
    left in pieces: "55 i - 5j +", then `\frac{22}{27}` alone, then
    "k and …", then a stray "27".
- **Rules:**
  - Before reading a fraction in a sentence, a line run from one of its
    parts into the row beside it is split at the bar's ends, as for a
    fraction in a relation's row.
- **Checked:**
  - Night corpus, run vf-f1 against tt-f2 (both on main 766986a): only
    9231 s20 P13 and 9231 s24 P23 change. They now read "Show that $P$ has
    position vector $\frac{55}{27}\mathbf{i}-5\mathbf{j}+\frac{22}{27}\mathbf{k}$
    and state a vector equation for PQ." and "Find the value of
    $\frac{d^{2}y}{dx^{2}}$ at the point ( - 2 , - 1 ) ." Both rendered and
    compared.
  - Held-out set (vf-h1 against tt-h1): unchanged.
  - The 58 extra papers (vf-x1 against tt-x1): only 9231 w23 P23, now
    "Find the set of values of $t$ for which $\frac{d^{2}y}{dx^{2}}>0$."
  - Golden: vf-f1 626/627, losing the same line as its base tt-f2 (the
    9709 s24 P42 line, regolded for a later main).
- **Remaining:** prose around a display formula is joined with a space
  between every piece, so "(−2, −1)", printed as one-glyph lines, reads
  "( - 2 , - 1 ) .".
  - A join that left the space out wherever pieces touch was tried and
    dropped: where the PDF's space is narrow it also ran words together
    ("LetΠ₂", "planeΠ₁", "rate of40π").
  - Addressed by the entry "Prose beside a formula spaced inside a point".

### A formula row followed closely by the next line, and √5x, left as text

- **Status:** fixed, awaiting review (branch `night-matrices`, written_layout
  69 → 70, written_notation 47 → 48). Rendered and compared by Claude on
  2026-12-23; awaiting the owner's confirmation.
- **Category and first failing stage:** written displays (written-display.js,
  the unread-ink check of a row), inline expressions (inline-math.js
  `expressionSpans`).
- **Source:** the coordinator's request; noted under Remaining of "A radical
  over an expression in a line of prose lost its extent". Cambridge 0606
  s22 Paper 11 Q8(a), held-out, PDF page 12: "Find the exact coordinates of
  the points of intersection of the curve y = x² + 2√5x − 20 and the line
  y = 3√5x + 10.", read as three text blocks with both formulas plain.
- **Symptoms and causes:**
  - The display reader leaves a row alone when unread ink touches it, so
    that it does not read part of a formula. A full-size line a line-space
    above was already excepted as the sentence before. The paragraph's next
    line, set 1.13 em below, touches the row's band from beneath and
    counted as such ink.
  - The inline expression reader takes a "√" only over a number with
    nothing after it ("any other extent is not certain"), so "√5x" was
    unread. A drawn radical's extent is certain: radicals.js marks the
    characters under its overbar.
- **Rules:**
  - A full-size piece whose baseline is at least an em below a row's, with
    no bar over it between the row and its top (a denominator's), is the
    sentence after the row, not unread ink of its formula.
  - In an inline expression, a drawn "√" covers exactly the characters it
    marks, and what follows it is the next term: `2\sqrt{5}x`.
- **Checked:** runs t3-f1 / t3-h1 / t3-x1 against the coordinator's int-60
  and held-int60 and my n02-x1, all on main 02eb5ea.
  - Held-out:
    - 0606 s22 P11, PDF page 12 (Q8(a)): now one paragraph, "… of the
      curve $y=x^{2}+2\sqrt{5}x-20$ and the line $y=3\sqrt{5}x+10$.".
    - The same paper, PDF page 6: "$y=|f(x)|$", and "sketch the graph of
      $y=|2x+1|$ and the graph of $y=|4(x-1)|$, stating …", one paragraph
      (was four blocks).
    - 9231 w21 P43 Q1: "the null hypothesis $\mu=k$".
    - All rendered and compared.
  - Corpus:
    - 0606 w23 P22: a tangent question is joined into one paragraph, and
      "in the form $x=a\pm \sqrt{b}$".
    - 0606 s18 P11, PDF page 13: "Show that 3⁰.⁵ ×( 2 )⁷ can be written in
      the form a b, … $a>b$." is one block, where it was six fragments. Its
      two radicals are missing in both runs: they are not read at all.
    - The same paper, PDF page 6: the formula "$y=a+b\sin cx$", set apart
      from its sentence in both runs, becomes an equation block.
  - Extras:
    - 9231 w23 P23: "$(z+5i)^{3}=4+4\sqrt{3}i$".
    - 9231 s21 P42: "$\mu=8.22$" and "$\mu_{A}=\mu_{B}$".
    - 9231 s20 P41, PDF page 4: the first case of a cases formula reads
      `\frac{3}{16}(2-\sqrt{x})`, where it was two pieces. The cases stay
      in pieces.
    - 9231 s24 P21 and P22, PDF page 12: the denominator of
      ∫ x/√(1 + x²) dx no longer reads as the wrong `\sqrt{1}+x^{2}`. The
      radical covers "1+x", more than a symbol, so it is left as text
      "√1+x²". Rendered.
  - Golden: 627/627.
- **Remaining:** a drawn radical over more than letters and digits (√(1 + x²))
  stays unread in an inline expression. "μ < 8.22" in 9231 s21 P42 stays
  plain. The radicals of 0606 s18 P11, PDF page 13, are not read.

### Bold vector letters in prose left plain

- **Status:** fixed, awaiting review (branch `night-vars4`)
- **Category and first failing stage:** written notation (`inline-math.js`
  `italicVariables`, then `inlineExpressions`)
- **Source:** night run 2026-12-23. Cambridge 0606 s18 Paper 11, PDF page 9
  ("Given that p = 2i - 5j and q = i - 3j"); 0580 s16 Paper 22, PDF page 10
  ("in terms of a, b and c"); 9231 s18 Paper 12, PDF page 17 ("ai −j + k").
- **Symptoms and causes:** a bold letter was never a variable, so vectors
  printed bold upright stayed plain text and stopped the expressions around
  them.
- **Rules:** a lone bold upright lowercase letter at full size is a vector,
  \mathbf{p}: a variable on its own ("in terms of $\mathbf{a}$,
  $\mathbf{b}$ and $\mathbf{c}$", "$\mathbf{e}$ is an eigenvector"), and a
  symbol of an expression ("$\mathbf{p}=2\mathbf{i}-5\mathbf{j}$",
  "$a\mathbf{i}-\mathbf{j}+\mathbf{k}$"). Not a vector: an upright regular
  or italic letter, a bold uppercase letter (in these papers mostly labels:
  beakers, compounds, options A–D), a bracketed label ("(a)"), a letter
  beside a bold word (a heading).
- **Remaining:** bold matrices (M, A, I) stay plain; a bold
  allele letter in biology (0654 s20 Paper 41, "recessive, b") is set as
  $\mathbf{b}$, which matches its print.

### Vectors under arrows drawn as paths left plain in prose

- **Status:** fixed, awaiting review (branch `night-matrices`, written_layout
  70 → 71). Rendered and compared by Claude on 2026-12-23; awaiting the
  owner's confirmation.
- **Category and first failing stage:** written displays (written-display.js)
- **Source:** the coordinator's request, following the rule for arrows set as
  a line of glyphs (−−→ over OA). Cambridge 0606 w17 Paper 23 Q5(i)–(iii),
  held-out, PDF page 6 ("express OX in terms of λ, a and b", "Use your two
  expressions for OX to find …"); night corpus: 0580 w24 Paper 42, PDF
  page 12 ("Find |MN|."), 0606 s25 Paper 12, PDF page 14 ("Find OR in
  terms of a, b and μ."), 0580 s16 Paper 22, PDF page 11 ("OA = a, OC = c
  and AB = b").
- **Symptoms and causes:**
  - A vector arrow drawn as a filled path over capitals is found
    (`overArrow`) and read as `\overrightarrow{…}` inside a formula row.
  - In a line of prose nothing anchors a row, so the capitals stayed plain
    ("OX") and the arrow was unread artwork. In 0580 w24 P42 it was
    cropped as a figure.
- **Rules:**
  - In a piece holding a prose word, the capitals under one drawn arrow
    become a vector term of their own, `\overrightarrow{OX}`, split from the
    line. They must be exactly the arrow's glyphs, all in that piece, with
    no letter either side.
  - The term anchors a row as a vector stack does, so the line becomes prose
    around the formula.
- **Checked:** runs t4-f1 / t4-h1 / t4-x1 against t3-f1 / t3-h1 / t3-x1 (main
  02eb5ea with the previous entry's change).
  - Corpus: three papers change, each rendered and compared:
    - 0580 s16 P22: "$\overrightarrow{OA}=\mathbf{a}$, $\overrightarrow{OC}=\mathbf{c}$
      and $\overrightarrow{AB}=\mathbf{b}$". This needs the previous entry's
      rule: the paragraph's next line had blocked the row.
    - 0580 w24 P42: "Find $|\overrightarrow{MN}|$.", and its figure is gone.
    - 0606 s25 P12: "Find $\overrightarrow{OR}$ in terms of a, b and μ."
  - Held-out: 0606 w17 P23 only, three lines now reading
    $\overrightarrow{OX}$; rendered.
  - Extras: unchanged.
  - Golden: 627/627.
  - An earlier draft took the first piece holding any of an arrow's glyphs.
    It read the OP of "$\overrightarrow{OP}=\frac{3}{4}\overrightarrow{OA}$"
    (0606 s25 P12, whose O and P are separate lines) as
    `\overrightarrow{O}\overrightarrow{P}`. Hence the rule that all the
    arrow's glyphs lie in one piece.
- **Remaining:** vectors under drawn arrows on lines without prose stay plain:
  answer lines ("CB =", "PQ =" in 0580 s16 P22) and part lines holding only
  the vector ("(a) AB", "(c) OP", "(d) QP" in 0580 w24 P42, PDF page 13).
  Addressed by the next entry.

### Vectors under drawn arrows on answer and part lines left plain

- **Status:** fixed, awaiting review (branch `night-matrices`,
  written_notation 50 → 51). Rendered and compared by Claude on 2026-12-23;
  awaiting the owner's confirmation.
- **Category and first failing stage:** inline notation (inline-math.js
  `italicVariables`)
- **Source:** the coordinator's request, after the previous entry. Night
  corpus: Cambridge 0580 s16 Paper 22 Q24(a) and (c), PDF page 11 ("CB,",
  "CB = ……", "PQ.", "PQ = ……"); 0580 w24 Paper 42 Q6(i)(a), (c)
  and (d), PDF page 13 ("(a) AB", "(c) OP", "(d) QP").
- **Symptoms and causes:**
  - These lines hold no prose word, so the display rule of the previous
    entry does not split the vector from them. A display there would also be
    wrong: it pulled the label into the formula ("$(a)\overrightarrow{AB}$"),
    and an answer line's dot leader stops the row's algebra.
  - The Q of "(d) QP" has no italic evidence (its outline was not read, and
    its span is upright), so the italic-letter route cannot see it either.
- **Rules:**
  - The drawn-arrow test moves from written-display.js into written-math.js
    (`vectorArrows`); displays use it unchanged. The page's arrows, less the
    paths displays took, go to the inline passes.
  - On a text line, capitals that are exactly the letters under one drawn
    arrow, side by side, with no letter touching them, are a lone term
    `\overrightarrow{…}`. The line's glyphs must spell its text.
  - It is a variable item: joined to another symbol by an operator, it is
    left to the expression pass, as a lone letter is.
- **Checked:** runs v1-f1 / v1-h1 / v1-x1 against int-64 / held-int64 / n89-x1
  (main 894a3b0).
  - Corpus: only the two papers change, each rendered and compared.
    - 0580 s16 P22: "$\overrightarrow{CB}$,", "$\overrightarrow{CB}$ =",
      "$\overrightarrow{PQ}$.", "$\overrightarrow{PQ}$ =".
    - 0580 w24 P42: "(a) $\overrightarrow{AB}$", "(c) $\overrightarrow{OP}$",
      "(d) $\overrightarrow{QP}$". The Q is italic in the rendering.
  - Held-out: unchanged. Extras: unchanged. Golden: 627/627.
- **Remaining:** 0580 w24 P42 Q6(i)(b), PDF page 13, sets C and B of "CB" as two
  source lines, which read as "$C$" and "$B$" on lines of their own. The
  arrow's glyphs span two lines, so neither rule takes them.

### Prose beside a formula spaced inside a point

- **Status:** fixed, awaiting review (branch `night-matrices`, written_layout
  71 → 72). Rendered and compared by Claude on 2026-12-23; awaiting the
  owner's confirmation.
- **Category and first failing stage:** written displays (written-display.js
  `algebra`)
- **Source:** the Remaining note of "A fraction in prose whose numerator's
  line runs into the row left unread", and the coordinator's request for a
  narrow rule. Night corpus: Cambridge 9231 s24 Paper 23 Q3(b), PDF page 7
  ("at the point (−2, −1).", each glyph a line of its own).
- **Symptoms and causes:** a line holding a display formula is rebuilt from
  its pieces, and the prose before and after the formula joined every piece
  with a space: "at the point ( - 2 , - 1 ) .".
- **Rules:**
  - Pieces are still joined with a space, except among pieces made only of
    brackets, digits, signs, commas and full stops:
    - no space before , . ) or ] after such a piece, also when the prose
      that follows starts with one ("2), find");
    - no space after ( or [ before such a piece;
    - no space between a sign and its digit when the sign follows a bracket
      or a comma.
  - Words are never joined: the earlier gap-based join stays dropped.
- **Checked:** runs v2-f1 / v2-h1 / v2-x1 against v1-f1 / v1-h1 / v1-x1
  (main e79cbb8).
  - Corpus: two papers change, rendered and compared.
    - 9231 s24 P23: "at the point (-2, -1)."
    - 0606 s18 P11, PDF page 6: "through the point $(\frac{\pi}{12}$, 2),
      find …". PDF page 13: "3⁰.⁵ ×(2)⁷" (its √ is unread; a later entry).
  - Held-out: unchanged. Extras: unchanged. Golden: 627/627.
- **Remaining:** in 0606 s18 P11, PDF page 6, the formula still takes the
  point's opening bracket, "$(\frac{\pi}{12}$".

### A spacing macron over a letter left as "¯x"

- **Status:** fixed, awaiting review (branch `night-matrices`,
  written_notation 51 → 52). Rendered and compared by Claude on 2026-12-23;
  awaiting the owner's confirmation.
- **Category and first failing stage:** inline notation (inline-math.js
  `italicVariables`)
- **Source:** the coordinator's request. Night corpus: Cambridge 9700 w24
  Paper 42 Q5(b)(ii), PDF page 12, the key under the t-test formula ("x̄ =
  mean").
- **Symptoms and causes:** the bar is the text character ¯ (U+00AF), set in
  glyph order before the x and drawn over it: ¯ at x 250.7–256.2, x at
  251.8–256.6. The x read as a lone variable and the macron stayed as text
  before it: "¯$x$ = mean". The mean's-bar rule (written-math.js `meanBars`)
  only knows bars drawn as rules or images.
- **Rules:**
  - A spacing macron printed just before a letter, whose box covers at least
    half the letter's width, makes it `\bar{x}` as a drawn bar does.
  - The item takes the macron's place in the text. A letter or digit
    touching the macron still makes the letter part of a word.
  - A combining macron (U+0304) appears in no baseline output, so there is
    no rule for it.
- **Checked:** runs v3-f1 / v3-h1 / v3-x1 against v2-f1 / v2-h1 / v2-x1 (main
  e79cbb8 with the previous entry's change).
  - Corpus: only 9700 w24 P42 changes, "$\bar{x}$ = mean"; rendered.
  - Held-out: unchanged. Extras: unchanged.
  - Golden: 626/627. The lost line is 9709 s24 P42's "$\pu{m s-1}$",
    added to the golden file during the run for another change. v2-f1
    loses it too, and the line is the same in both runs.

### Radicals drawn just over tall font boxes left as figures

- **Status:** fixed, awaiting review (branch `night-matrices`, page_text
  24 → 25). Rendered and compared by Claude on 2026-12-23; awaiting the
  owner's confirmation.
- **Category and first failing stage:** page text (radicals.js `radicandOf`)
- **Source:** the coordinator's request. Night corpus: Cambridge 0606 s18
  Paper 11 Q10(b), PDF page 13 ("3⁰.⁵ × (√2)⁷ … in the form a√b").
- **Symptoms and causes:**
  - Each radical is two stroked paths, a hook and a rise with its overbar,
    which the stroke reader accepts. But the sign is only 9.4 pt tall over
    11.5 pt Times digits, and each glyph's box runs from ascender to
    descender (284.1–299.2 against a bar at 286.5 and a foot at 295.9).
    `radicandOf` found no glyph under the bar, so the strokes stayed as
    artwork and were cropped as figures. The text read "×(2)⁷" and "a b".
  - The same happened on the rest of the page: Q(a) "(5 + 6√5)/(6 + √5)"
    and Q(c) "x + √2 = 4/x" fell apart into pieces and figures.
- **Rules:**
  - A glyph is also under the sign when its baseline is within 0.1 em of the
    foot and its size is at most 1.5 times the sign's height.
  - A sign placed in a line now has a box to the top of its rise, where its
    overbar starts, as a font's √ does. Its box used to end at the foot,
    which left a gap that read as "√ 2". Signs set on lines of their own
    (over fractions) are unchanged.
- **Checked:** runs v4-f1 / v4-h1 / v4-x1 against int-69 / held-int69 /
  n69-x1 (main cad83ff).
  - Corpus: only 0606 s18 P11, PDF page 13, changes. Each line was rendered
    and compared:
    - Q(a): "$\frac{5+6√5}{6+√5}$.", which keeps √ raw inside the fraction
      (written-layout.js `fractionPiece`, left to the surds work);
    - Q(b): "3⁰.⁵ ×(√2)⁷ can be written in the form a √b". The space is the
      PDF's own space glyph under the sign;
    - Q(c): "Solve the equation $x+\sqrt{2}=\frac{4}{x}$";
    - the three radicals' figures are gone.
  - Held-out: only 0606 w17 P23 changes, rendered and compared:
    - Q3, PDF page 4: "Find integers $p$ and $q$ such that
      $\frac{p}{\sqrt{3}-1}+\frac{1}{\sqrt{3}+1}=q+3\sqrt{3}$." Before,
      it was 15 pieces and two figures.
    - Q10(b)(ii), PDF page 15: "$\cos (2z+\frac{\pi}{4})=-\frac{\sqrt{3}}{2}$ for
      $0\leqslant z\leqslant \pi$ radians". Before, it was pieces and a
      figure.
  - Extras: unchanged. Golden: 627/627.
- **Remaining:** "3⁰.⁵ ×(√2)⁷" and "a √b" stay as text: they hold no
  operator after a symbol, so the inline expression pass does not take them.

### Set signs, degree, ÷, ellipsis and full stops read as other characters (glyphs 25, written_layout 74, written_notation 57)

- **Category and first failing stage:** glyph decoding; then display rows and
  inline expressions for the ellipsis.
- **Examples (PDF pages 1-based):**
  - Cambridge 0607 w19 Paper 32 Q9(b), (d), p12: "n(B+C)" and "C′+ B" for
    n(B ∩ C) and C′ ∩ B (MMBinary prints ∩ as "+").
  - Cambridge 0606 s19 Paper 13 Q7, p8: "angle ABC = 90c" (MMEtc "c" is °);
    Q8, p10: "f | x 7 e^3x for x d ℝ" for f : x ↦ e^3x, x ∈ ℝ.
  - Cambridge 9231 s25 Paper 13 Q4, pp8-9: "(r+1)(r+2)f(r+9)" and
    "v₁ + v₂ + v₃ + f" (AllAndNone's ellipsis keeps the code "f").
  - Cambridge 0607 m24 Paper 62 Q1, p3: "'" for ÷.
  - Cambridge 0580 m23 Paper 22, every sentence (Q12 p5, Q19 p8): "�" for the
    full stop; Q3, p2: "A k B" for A ∩ B and "�" for ℰ.
- **Cause:** custom-font codes. The Times New Roman subset's ToUnicode maps
  code 2E to U+FFFD; on pages where a second subset of the same name leaves
  that glyph empty, the two dictionaries agreed on "no reading" and the empty
  one's record, without an outline, was kept.
- **General rule:** reviewed outlines in `glyph-outlines.js` (each awaiting the
  owner's confirmation): ∩ (two shapes), °, ÷, the mapping colon, ↦, ∈, the
  merged font's ellipsis and MathematicalPi-Two's ℰ; the full stop in
  `blankOutlines`, applied only to glyphs that carry no text. Of same-named
  dictionaries that agree, the record with an outline is kept
  (`mupdf-evidence.js`). An ellipsis is a term of an inline expression and a
  character of a display row (`\ldots`), so a line holding one still reads as
  maths.
- **Must not change:** mapped glyphs of ordinary fonts; a letter f in the
  merged font (a different outline; "find" stays).
- **Checked:** each example rendered and compared. Runs sym-c2 / sym-h2
  against int-72 / held-int72 (main 430da0f):
  - Corpus: 0580 s21 Paper 41, PDF pp8-9: three "�" beside Venn diagrams read
    ℰ (rendered p8) and leave the figures' artwork; 9231 s20 Paper 13 Q3,
    PDF p4: 18 pieces become "Let $S_{n}=2^{2}+6^{2}+10^{2}+\ldots
    +(4n-2)^{2}$." (rendered); 9231 s22 Paper 13, PDF p8: "u₁ + u₂ + u₃ + …"
    becomes "$u_{1}+u_{2}+u_{3}+\ldots$" (not rendered).
  - Held-out: 0606 w17 Paper 23, PDF p3: three "�" read ℰ (not rendered; the
    same outline).
  - Golden: 627/627.
- **Remaining:** "n(B ∩ C)" and "C′∩ B" are text, not formulas: inline
  expressions do not take ∩. 0606 s19 Paper 13 Q7(iii), p9: the ² of
  "sec² ACB" is read as "2" but set as a line of its own (layout, not glyphs).
  The mapping "f : x ↦ e^3x" of 0606 s19 Q8 still falls into pieces, now with
  the right signs.

### Small fractions inside a sentence, a unit or a table heading left in pieces (written_layout 75)

- **Status:** fixed, awaiting review (branch `night-prosefrac`). Rendered and
  compared by Claude on 2026-12-23; awaiting the owner's confirmation.
- **Category and first failing stage:** written displays (written-display.js
  `straddling`, the stage for fractions in a sentence, the unread-ink check
  of a row), full-size line-pair fractions (written-layout.js
  `stackFractions`), table headings (written-tables.js).
- **Examples (PDF pages 1-based):**
  - Cambridge 9709 w24 Paper 22 Q5(c), p9: "p(₂¹ cosec θ) = 0".
  - Cambridge 9231 s23 Paper 31 Q5, p8: "speed¹ v in a horizontal / 2 /
    circle … radius ³x. / 4"; Q4, p7: "sin θ =", `\frac{1}{6}` and "." as
    three blocks; Q2, p3 likewise; Q1, p2: "a distance ³a below O. / 4".
  - Cambridge 0625 s22 Paper 62 Q3(a)(iii), p9: "uv / f = / . / D".
  - Cambridge 9702 w24 Paper 53 Q2(b), p6: "1 / Include the absolute
    uncertainties in / . / I"; Table 2.1 heading "1 / A–1 I".
  - Cambridge 0625 w17 Paper 61 Q4(b), p11: "against (x-axis)" with 1, 1, Q,
    N apart; Table 4.1 heading "1 1 / Q N", p10.
- **Causes:**
  - One MuPDF line held both parts of a small fraction and the ink before
    them ("p(21"); a line was split at a bar only when its glyphs over the
    bar were all above or all below it.
  - The row's line ran on past the bar (the "v" of "speed ½v" after a gap in
    its line; the 3 of "radius ¾x." inside the line), so no piece stood
    beside the bar and the fraction had no host.
  - With lines 13 pt apart, the next sentence line lay under the fraction's
    bar and was taken for an unread denominator, so the row was refused.
  - `stackFractions` refused a full-size pair when another short line
    overlapped the bar's span; a row's own line ending exactly at the bar
    ("f =", the full stop) compared as overlapping by rounding.
  - "1 1" over two bars was one line, 1/N has no italic, Greek or small
    glyph, and the solidus between the fractions is a drawn stroke.
  - A table cell with a bar and a unit beside it kept the detector's text.
- **Rules:**
  - A line is split at a bar's ends when its glyphs over the bar are each
    above or below it; the two parts become pieces of their own. Glyphs
    beside the bar may stand over or under another bar at the same level.
  - A piece spanning the bar, with baseline ink beside the bar and none
    under it, hosts the fraction and is split there once the fraction reads.
  - Only bars the row did not read make the line below a denominator.
  - A slanted stroke 0.8–2.5 em tall between two fractions read in a
    sentence is their "/". A part that is one letter is maths evidence.
  - In `stackFractions`, a line whose baseline runs between the parts and
    which only touches the bar's end (within 1 pt) does not refuse the pair,
    unless it holds a radical sign (the bar is then its vinculum:
    9709 s21 Paper 31 Q3(a), p4, must stay unread rather than "3/3").
  - A heading cell whose bars each take the full-size glyphs centred just
    over and under them (or a fraction `stackFractions` already joined),
    with every other glyph on one baseline between the parts or a drawn
    solidus between two fractions, reads along its row: "1/I / A⁻¹",
    "1/Q / 1/N". A fraction alone in a cell is left as it was.
  - A space glyph set inside the glyph before it parts no word (9702 w10
    Paper 36, "Include").
- **Checked:** runs pf-3 / pf-h3 against int-73 / held-int73 (main 3765dcb).
  - The five example papers (not in the corpus), rendered and compared:
    "Solve the equation $p(\frac{1}{2}\operatorname{cosec}\theta)=0$ for …";
    "speed $\frac{1}{2}v$ in a horizontal circle with centre $O$ and radius
    $\frac{3}{4}x$."; "where $\sin \theta=\frac{1}{6}$."; "where
    $\tan \theta=\frac{1}{2}$ (see diagram)."; "a distance $\frac{3}{4}a$
    below $O$."; "$f=\frac{uv}{D}$."; "Include the absolute uncertainties in
    $\frac{1}{I}$."; heading "1/I / A⁻¹"; "against
    $\frac{1}{Q}/\frac{1}{N}$ ($x$-axis)."; heading "1/Q / 1/N".
  - Corpus: three papers change. 0606 s18 Paper 11 Q12, PDF p16: "at the
    point ($\frac{9}{2}$, $\frac{2}{3}$)," is one line (rendered). 0606 s25
    Paper 12, PDF p16: `\frac{32}{5}` joins its ")." (not rendered; still
    apart from "(2,"). 9231 s16 Paper 11, PDF p2: "$1+\frac{1}{\alpha}$,
    $1+\frac{1}{\beta}$" (not rendered; the third root already read so).
  - Held-out: 9702 s10 Paper 51, PDF p6: "$X_{\mathrm{c}}$ =
    $\frac{1}{2�fC}$" (not rendered; its π is unread as before). 9702 w10
    Paper 36, PDF p4: "values for θ and $\frac{1}{\tan \theta}$." and "Plot
    a graph of $\frac{1}{\tan \theta}$ on the $y$-axis" (not rendered).
  - Fourteen further papers of 2019–2024 (9709, 0580, 0625, 9702), main
    against the branch: unchanged.
  - Golden: 627/627.
- **Remaining:**
  - The unit N of 1/N is written inside the formula, `\frac{1}{N}`, so it
    renders italic.
  - 9231 s23 Paper 31 Q3, PDF p4, a root over ⅘ag: the fraction reads but
    the root does not, so the line stays "√⁴ag. / 5", as on main.
  - 0606 s25 Paper 12, PDF p16: "(2," and "32/5)." are still two blocks.
  - A fraction alone in a table cell is not joined.
  - "work out 1 5/6 ÷ 2/5" (a 0580 paper of 2016, not seen in these runs):
    numeric fractions without maths evidence stay with the text route;
    not examined.

### Limits, nested scripts and enlarged brackets of a formula in a sentence left in pieces (written_layout 76)

- **Status:** fixed, awaiting review (branch `night-limits`). Rendered and
  compared by Claude on 2026-12-23; awaiting the owner's confirmation.
- **Category and first failing stage:** written displays (written-display.js
  `mathPiece`/`proseWord`, `integral`/`fraction`, `expression`, the row of an
  anchor in `displayRows`); written-math.js `imageRules`.
- **Examples (PDF pages 1-based):**
  - Cambridge 9709 w24 Paper 31 Q2, p4: "3 / Find the exact value of / ∫ /
    x² ln 3xdx. Give your answer … / 1".
  - Cambridge 9231 w19 Paper 12 Q3, p4: "1 / I_n = ∫ / x⁻ⁿ sin πx dx. / 1 /
    2" (lower limit ½).
  - Cambridge 9231 s25 Paper 13 Q3(c), p7: the sum of four squared brackets
    in twenty-five blocks; Q4(c), p9: "w / − x^w, find … / Given that v_r = x
    / r+1 / r".
  - Cambridge 0606 s19 Paper 13 Q2, p3: a fraction of surds and powers equal
    to 1/(p^a q^b r^c), in eleven blocks.
- **Causes and rules (one per shape, none per paper):**
  - "3xdx" was a prose word: three letters not all italic (the d of a
    differential is upright), so the integrand lost its dx and the integral
    was refused. An upright d before an italic letter, where the font tells
    them apart, is not counted among a word's letters (`differentialD`), in
    `proseWord` and in `mathPiece`'s three-letter test.
  - The bar of a limit's ½ is an image mask 3.5 pt wide and its numerator's
    baseline 0.12 of its size over the bar. `imageRules` takes a least width
    (2 pt for the display's thin rules; 4 pt elsewhere, as before) and
    `fraction` a clearance, 0.1 for a limit's fraction, 0.2 for a row's.
  - Brackets enlarged to enclose scripts stand 0.14–0.24 em off the row's
    baseline, and a line holding only brackets took its baseline from the
    outermost: it was unread ink beside the row. A piece of brackets alone, at
    the row's size, within 0.3 em of its baseline and not over 1.5 em tall, is
    in the row (`delimiters`). A tall bracket (a matrix's, one glyph three
    lines high) is not: 9231 w21 Paper 22 Q6, p10, must stay unread rather
    than "P = (0".
  - A script's own script (the r+1 of x^{w_{r+1}}) was read as more of the
    script, and its letters made a three-letter word. `expression` nests a
    glyph under 0.85 of the script's first glyph and 0.12 of its size off
    its baseline; `subscriptLetters` counts a letter lowered against the
    largest script letter.
  - A formula set in a sentence as one object stood 0.182 em under the
    sentence's baseline (sameRow allows 0.18), so the sentence's lines were
    unread ink beside it. A line with a prose word of three letters or more,
    at the row's size and within 0.25 em of its baseline, is in the row
    (`sentence`). The bar of a case fraction read from its digits (q^⅓: small
    digits the formula owns over and under a level rule under 1 em wide) no
    longer counts as unread drawn ink.
- **Checked:** runs lim-2 / held-lim2 against int-74 / held-int74 (main
  7b05be3).
  - The examples, rendered and compared: "Find the exact value of
    $\int_{1}^{3}x^{2}\ln 3x\,dx$. Give your answer in the form
    $a\ln b+c$, where …"; `I_{n}=\int_{\frac{1}{2}}^{1}x^{-n}\sin \pi x\,dx.`;
    `\sum_{r=1}^{10}((\alpha^{2}+r)^{2}+(\beta^{2}+r)^{2}+(\gamma^{2}+r)^{2}+(\delta ^{2}+r)^{2}).`;
    "Given that $v_{r}=x^{w_{r+1}}-x^{w_{r}}$, find the set of values …";
    "Given that
    $\frac{\sqrt{p}(qr)^{-2}}{p^{2}q^{\frac{1}{3}}r}=\frac{1}{p^{a}q^{b}r^{c}}$,
    find the value of each of the constants $a$, $b$ and $c$."
  - Corpus: two papers change, both rendered. 0606 w23 Paper 22, PDF p11:
    `\int_{0}^{\frac{\pi}{6}}2x\cos 2x\,dx.` (was "π / ∫⁶ / 2x cos 2xdx. /
    0"). 9709 s25 Paper 12 Q9, PDF p7: "The diagram shows the curve with
    equation $y=\frac{9}{(5x+4)^{\frac{1}{2}}}$ and the line $y=6-3x$."
    (was seven blocks).
  - Held-out: 9231 s11 Paper 11, PDF p3, rendered:
    `I_{n}=\int_{0}^{\frac{1}{2}\pi}\cos ^{n}x\,dx`, and
    `m=3a\int_{0}^{\frac{1}{2}\pi}(\cos ^{4}t-\cos ^{6}t)\,dt.`
  - Twenty-six further papers of 2019–2025 (9709, 9231, 0606), main against
    the branch: one changes, 9709 w19 Paper 21, PDF p6: "It is given that
    $\int_{0}^{a}(3x^{2}+4\cos 2x-\sin x)\,dx=2$, where a is a constant."
    (not rendered). 9231 w21 Paper 22 showed the tall-bracket false positive
    above before `delimiters` was limited to 1.5 em.
  - Golden: 627/627.
- **Remaining (not fixed here; the text route's inline rows, written-math.js
  `inlineRows`, not the display reader):**
  - 0606 s19 Paper 13 Q7(iii), PDF p9: "sec² ACB" keeps its ² on a line of
    its own.
  - 9709 s25 Paper 13 Q2, PDF p3: "4 / sin² θ, 8 sin³ θ," (the 4 standing
    before the line's first run is a block of its own; the row has no
    relation, so no display reads it).
  - 9709 w13 Paper 11 Q4(ii): "4 sin² / (½θ / ) / …" not examined.
  - 9231 s25 Paper 13 Q4(c), PDF p9: the displayed "v₁ + v₂ + v₃ + …" stays
    plain text (no relation to anchor a row).

### Recurring-decimal dots read with the text after them: "Write 0.27" / "̇ ̇ as a fraction." (page_text 26)

- **Status:** fixed, awaiting review (branch `night-scripts`). Rendered and
  compared by Claude on 2026-12-23; awaiting the owner's confirmation.
- **Category and first failing stage:** page text (mupdf-evidence.js line
  assembly; new page-text.js `marksOverGlyphs`).
- **Example (PDF pages 1-based):** Cambridge 0580 s22 Paper 42 Q1(d), p2.
- **Cause:** the dots are combining marks (U+0307, MMEtc, read by outline)
  drawn over the 2 and the 7. MuPDF ends the line at "0.27" and starts the
  next with the two marks, followed by " as a fraction.".
- **Rule:** combining marks (U+0300–U+036F) before a line's first glyph,
  each with its origin inside the box of exactly one letter or digit of
  another line, of its size and within half an em of its baseline, go into
  that line after that glyph (all of the line's leading marks or none). What
  is left of their line, when it starts within half an em after the end of
  the line the marks went to, on its baseline and at its size, joins that
  line. Left-to-right lines only; right-to-left marks keep their own rule.
- **Checked:** "Write 0.2̇7̇ as a fraction." A further paper, 0580 s23 Paper
  22, PDF p9: "Write 0.62̇1̇ as a fraction in its simplest form." (not
  rendered). Corpus (77), held-out (46 of 49; the three French IB papers
  fail as before) and golden 627/627: no other paper changes by this rule.

### A fraction as an exponent read as a whole-number power, or left in pieces; enlarged brackets with a power left apart (written_layout 77)

- **Status:** fixed, awaiting review (branch `night-scripts`). Rendered and
  compared by Claude on 2026-12-23; awaiting the owner's confirmation.
- **Category and first failing stage:** written displays (written-display.js
  `withScripts`, `caseFractions`, `expression`, the row of an anchor in
  `displayRows`).
- **Examples (PDF pages 1-based):**
  - Cambridge 9709 w19 Paper 11 Q9, p14: a stray "1", then
    `\frac{dy}{dx}=(5x-1)^{2}-2`. Printed (5x − 1)^½ − 2: a wrong power,
    silently.
  - Cambridge 0606 s21 Paper 12 Q4, p6: "d² / y / −⅓ / A curve is such that
    / = (3x + 2) / . The curve has gradient … / d / x²".
  - Cambridge 9709 w19 Paper 13 Q1(ii), p2: "( / )₆ / In the expansion of /
    $1+(px-2x^{2})$".
- **Causes:**
  - The denominator of the ½ starts the next MuPDF line ("2 − 2 passes
    through …") only 0.22 em over the baseline, and the numerator is a line
    of its own. The display joined the 1 to the bracket's line as a script
    but left the two lines apart, refused the row (a case fraction outside
    its formula), and the text route wrote the 2 as the power.
  - The 1 of −⅓ stands 0.97 em over the baseline, past a script's reach
    (0.9 em), so it was unread ink beside the row; a second script piece
    stacked on the first had no host; the font boxes of the two digits
    overlap by a quarter of their size, so they were not read as over and
    under; a raised sign before the fraction was not part of it.
  - Extension-font brackets (NewMathExtn) have their origin at their top,
    0.75 em over the row; they were re-based only around a fraction, and a
    row without a relation has no anchor.
- **Rules:**
  - `withScripts`: small digits up to 1.5 em over the baseline, standing on
    a rule under an em wide, are a script piece (a numerator), whatever
    glyph they follow; a script set over or under the last one joined has
    the same host. The row is interleaved again after its scripts join.
  - `caseFractions`: the digits of a numerator are on one baseline; a part
    is under another when its baseline is 0.8 of its size lower, whatever
    the font boxes; a raised sign right before a raised fraction leads it
    (`sign`), and the glyph the fraction is set against is the one before
    the sign. `expression` writes `^{-\frac{1}{3}}` and leaves the script
    open for glyphs that continue it (e^{−½π}).
  - A "(" and a ")" alone on their lines at one height, the ")" carrying a
    script, 0.5–1 em over the baseline of the pieces between them and
    touching them, stand on that baseline; the pair anchors its row
    (`enclosure`), as a fraction or a vector does.
  - Prose pieces of digits and a solidus beside brackets and commas are
    joined without spaces ("($\frac{9}{2}$, $\frac{2}{3}$),").
- **Checked:** runs sc-4 / held-sc4 against int-75 / held-int75 (main
  d2e0fdb), with the other rules of this branch.
  - The examples, rendered and compared: "A curve for which
    $\frac{dy}{dx}=(5x-1)^{\frac{1}{2}}-2$ passes through the point (2, 3).";
    "A curve is such that $\frac{d^{2}y}{dx^{2}}=(3x+2)^{-\frac{1}{3}}$. The
    curve has gradient 4 at the point (2, 6.2). Find the equation of the
    curve."; "In the expansion of $(1+(px-2x^{2}))^{6}$ the coefficient of
    $x^{2}$ is 48. Find the value of the positive constant $p$."
  - Corpus: 0606 s18 Paper 11, PDF p16:
    "$\frac{d^{2}y}{dx^{2}}=(2x-5)^{-\frac{1}{2}}$. Given that the curve has
    a gradient of 6 at the point ($\frac{9}{2}$, $\frac{2}{3}$)," (was nine
    blocks; not rendered). 0606 s25 Paper 12 Q2, PDF p4, rendered: "Solve
    the equation $x^{\frac{1}{3}}+1=\frac{6}{x^{\frac{1}{3}}}$." 9709 s25
    Paper 12 Q4, PDF p5, rendered: "… the curve with equation
    $y=ax^{\frac{3}{2}}-12x$ in such a way …". 9231 w23 Paper 12, PDF p10:
    "… polar equation $r=e^{-\theta}-e^{-\frac{1}{2}\pi}$, where
    $0\leqslant \theta\leqslant \frac{1}{2}\pi$." (one block; the display
    writes the upright e plain, where the text route wrote `\mathrm{e}`).
  - Held-out: 0606 s22 Paper 11, PDF p4: "$t$ seconds, $t\geqslant 0$, is
    given by $s=(1+3t)^{-\frac{1}{2}}$." (not rendered). 9709 w11 Paper 23,
    PDF p2: `x=2+6e^{-\frac{1}{2}x}.` is now a displayed equation with its
    full stop (was text with `\mathrm{e}`).
  - Twenty further papers of 2019–2024: 9709 w20 Paper 11, PDF p18:
    `y=4x^{\frac{1}{2}}-2x` (was `y=4x^{1}` / "² −2x"); 9709 s22 Paper 31,
    PDF p4: "Expand $(2-x^{2})^{-2}$ in ascending powers of $x$, …"; 9709
    w24 Paper 12: "$x<\frac{1}{2}$." lost a space before its full stop.
    None rendered.
  - Golden: 627/627.
- **Remaining:** the text route still reads a lone raised digit as a power
  when the display refuses a row for another reason; no case seen in these
  runs.

### Part filed under the previous question when its line carries a raised script beside the question number (written_layout 77)

- **Status:** fixed, awaiting review (branch `night-scripts`). Compared by
  Claude on 2026-12-23; awaiting the owner's confirmation.
- **Category and first failing stage:** written structure (written-layout.js
  `markersFirst`).
- **Examples (PDF pages 1-based):** Cambridge 0606 w22 Paper 13 Q2(a), p4:
  "(a) Show that x² + x −" was the last block of Q1(a), and Q2 began with
  "2 / 15 / can be written …". Cambridge 0580 w13 Paper 41 Q8(a), p14
  (held-out): "Solve the equation 8x² − 11x − 11 = 0." was under Q6(a).
- **Cause:** a raised glyph makes a line's box start higher, so "(a) Show
  that 2x² …" sorts before the question number on its own baseline.
  `markersFirst` moves the number back over lines of its baseline, but
  stopped at the first line of another baseline: here a small exponent, a
  line of its own, sorted between the two.
- **Rule:** the search goes on past a smaller line (under 0.85 of the
  marker's size) raised up to 0.9 em over the marker's baseline; the marker
  moves before the furthest line of its own baseline found. Left-to-right
  pages only.
- **Checked:** corpus and held-out as in the entry above: only 0580 w13
  Paper 41 changes by this rule (the part now opens Q8; not rendered).
  Golden 627/627.

### Scripts set as lines of their own inside a run left apart: "n" / "2⁴ + 31ⁿ − 2", "Π contains … / 1", "ti / + and is parallel … / j" (written_notation 58)

- **Status:** fixed, awaiting review (branch `night-scripts`). Rendered and
  compared by Claude on 2026-12-23; awaiting the owner's confirmation.
- **Category and first failing stage:** written notation, text route
  (written-math.js `inlineRows`: the `tucked` scripts, `script`, `build`,
  the chain's test; `glyphOrder`).
- **Examples (PDF pages 1-based):**
  - Cambridge 9231 s21 Paper 12 Q1, p3: "n" / "… that 2⁴ + $31^{n}$ − 2 is
    divisible …" (printed 2^{4n} + 31^n − 2). Q6, p12–13: "The plane / Π
    contains $l_{1}$ … / 1"; "… position vector ti / + and is parallel to
    the vector / j / −2i − j. The".
  - Cambridge 0606 w22 Paper 13 Q2(a), p4: "2 / 15 / can be written in the
    form / 2 / ( / x / + / a / )² / + b, where …".
- **Causes:**
  - A letter drawn on a run's space was a script only after a full-size
    base; after a script digit written in Unicode ("2⁴ +") it had none.
  - Digits on a run's space were taken only to continue a Unicode script,
    so the 1 of Π₁, drawn on the space after Π, stayed apart.
  - A row was joined only when one of its runs was short maths by itself;
    "+ and is parallel to the vector" with "j" inside it, or "Π contains …"
    with its 1, did not count, and a row of words stayed in blocks.
  - Runs whose boxes overlap by a hair ("a" and ")²") make a group, which
    `glyphOrder` returned unread when its glyphs were already in order, and
    an unread group stops its row.
- **Rules:**
  - Letters on the space after a Unicode script on their side and baseline
    continue it as a span on that script's base: `2^{4n}`. The word gap
    after them stays when 0.15 em or more remains.
  - Digits on the space right after an italic or Greek letter standing
    alone (within 0.25 em, no other small glyph stacked on them) are its
    index or power, written in Unicode: Π₁, α³. Letters right after such
    digits on the same base make one script with them: `x^{2n}`.
  - Digits tucked after a script that opens a run continue it where the run
    joins the base before it ("Find f" / "⁻ and state …" / "1" is f⁻¹);
    other tucked scripts of such a run keep their places.
  - A group of runs already in glyph order is read as it stands.
  - A row joins when a run is short maths, holds a tucked script, or is a
    group with a short maths run in it.
  - A sign alone between two runs is no script unless the next run opens
    with its digits; a script's right edge is its ink's, not a space set
    after it; a small run over or under a script blocks it only within
    1.2 em of the row's baseline (not the scripts of the row above).
- **Checked:** runs sc-4 / held-sc4 against int-75 / held-int75.
  - The examples: "Prove by mathematical induction that $2^{4n}$ +
    $31^{n}$ - 2 is divisible by 15 for all positive integers $n$."; "The
    line $l_{1}$ passes through the point with position vector
    $t\mathbf{i}+\mathbf{j}$ and is parallel to the vector
    $-2\mathbf{i}-\mathbf{j}$. The line $l_{2}$ …"; "The plane Π₁ contains
    $l_{1}$ and is parallel to $l_{2}$."; "Find the acute angle between Π₁
    and Π₂."; also "roots are α³, β³, γ³, δ³" (p6) and "√x²+y²" (p11, was
    "√x+y²" with a stray 2; the root is still flat). "Show that
    $2x^{2}+x-15$ can be written in the form $2(x+a)^{2}+b$, where $a$ and
    $b$ are exact constants to be found."
  - Corpus: Π₁ and Π₂ in 9231 s22 Paper 13 (PDF p15, p16), 9231 s24 Paper
    23 (p16, with "perpendicular to $\mathbf{i}+2\mathbf{j}+3\mathbf{k}$"
    in one block), 9231 w23 Paper 12 (p8, p9), 9231 w24 Paper 13 (p14; "δ⁴"
    p6); 9709 s24 Paper 52, PDF p9: "Find the value of
    $\operatorname{Var}(X)$." None rendered.
  - Held-out: 0606 s22 Paper 11, PDF p10: "… are lg 3, 3 lg 3, 5 lg 3."
    (checked against the glyph positions: the 3 and the 5 stand before
    their "lg"); p3: "(pq⁻¹)²r" (was "(pq⁻)²r" with a stray 1). 0607 w23
    Paper 41, PDF p8: "Find h(2) - j(2)."
  - Twenty further papers of 2019–2024, main against the branch, every
    changed line read. Rendered: 9231 w20 Paper 12 Q3, PDF p5, x^{2n} (was
    x^{n} with a stray 2); 0606 w20 Paper 11 Q3, PDF p4, "(q³p)⁻¹r³".
    Not rendered: Π₁, Π₂ in 9231 s23 Papers 11 and 12; "α³, β³, γ³" in 9231
    w20 Paper 11; "f′($x$)" in 0606 s23 Paper 22; "$p(x)-5$" in 0606 s24
    Paper 11; "3 sin 2x, 5 sin 2x, 7 sin 2x" in 0606 s24 Paper 12; "Find
    f⁻¹ and state its domain." in 0606 w20 Paper 11; "g(x) = √8x³+3" in 0606
    s23 Paper 21 (the 3 stands after the x, by its glyphs); "($81x^{12}$)⁴."
    in 0580 s23 Paper 21.
  - Golden: 627/627.
- **Remaining:**
  - A row joined from a group of runs in order keeps its letters plain:
    "ℰ = {x: 1 ⩽ x ⩽ 20}" (0580 s23 Paper 22, PDF p3) and "- (x cos x +
    (2n - 1) sin x)." (9231 w20 Paper 11, PDF p10) were pieces with `$x$`
    marked; they are one line now, without the italic spans.
  - 9231 w20 Paper 12 Q3, PDF p5: the "+2" of x^{2n+2} is still a block of
    its own beside "√$x^{2n}$+1"; the roots there are flat.
  - "(pqr)⁻² r³" with its scripts in one line "−2 3" (0606 s21 Paper 12,
    PDF p3) and an integral's limits beside a sentence (9709 s22 Paper 32,
    PDF p13) stay in pieces, as on main.
  - Nested roots, √(6+√(6+…)) (0607 s19 Paper 52, PDF p2 and p6), come out
    flat, "√6+√6+√6": radicals.js marks the glyphs under a bar but keeps no
    extent per sign, so no reader can nest them. Not attempted.

### ∪ read as a comma where two same-named font subsets number their glyphs differently: "A" / "′" / "," / "B" / "′" (glyphs 26, written_notation 59)

- **Status:** fixed, awaiting review (branch `night-tail`). Rendered and
  compared by Claude on 2026-12-23; awaiting the owner's confirmation.
- **Category and first failing stage:** glyph decoding (`mupdf-evidence.js`
  `identifyGlyphs`); then written notation, text route (written-math.js
  `inlineRows`).
- **Example (PDF pages 1-based):** Cambridge 0580 w21 Paper 22 Q19, p10:
  five lines "$A$" / "′" / "," / "$B$" / "′" for the printed A′ ∪ B′, while
  "(C ∪ D) ∩ E′" beside it read correctly.
- **Causes:**
  - The page has two MMBinary subsets of one name without ToUnicode: one
    holds only ∪ (code ","), the other ∩ ("+") and ∪ (","). Glyph id 1 is ∪
    in the first and ∩ in the second, with the same advance, so the two
    dictionaries disagreed and the glyph kept its code's comma. No new
    outline was needed: ∪ is the reviewed outline of 0580 s21 Paper 41.
  - Runs side by side joined only when they held an operator of a short
    list, a bracket or prose; a set sign was none, so the five glyph lines
    stayed apart.
- **Rules:**
  - When same-named dictionaries disagree on a glyph id, those whose font
    program names that glyph for the one character it is printed as settle
    it, if they agree among themselves.
  - ∪ and ∩ count as operators of a row, and have a word space before them
    however close they are set.
- **Must not change:** dictionaries that agree; a glyph printed as several
  characters (no single code to go by).
- **Checked:** runs tail-1 / held-tail1 against int-76 / held-int76 (main
  da0a4a4), and thirteen further papers of 2020–2023 main against the
  branch, every changed line read.
  - The example: "$A$′ ∪ B′" (rendered).
  - Corpus: 0580 s21 Paper 41, PDF p8: "shade the region $P$′∪" becomes
    "$P$′ ∪" (the space; not rendered). Held-out: no change.
  - Golden: 627/627.
- **Remaining:** only the A carries its italic span; "∪ B′" is plain text,
  as "(C ∪ D) ∩ E′" already was.

### A built fraction alone in a table cell stored as two lines: "3\n2" (written_layout 78)

- **Status:** fixed, awaiting review (branch `night-tail`). Rendered and
  compared by Claude on 2026-12-23; awaiting the owner's confirmation.
- **Category and first failing stage:** written tables (written-tables.js
  `placeTables`).
- **Example (PDF pages 1-based):** Cambridge 0580 w21 Paper 22 Q12, p6: the
  sequence table's cells "3\n2", "4\n3", "5\n4", "6\n5", "1\n2", without
  `cell_runs`, for the printed 3/2, 4/3, 5/4, 6/5, 1/2.
- **Cause:** `stackedNumericFractions` had read each fraction (an equation
  block "3/2" with `\frac{3}{2}`, its bar taken), but the table rebuilt its
  cells from the page lines and the reading was dropped.
- **Rule:** a cell whose lines are exactly those of one such equation block,
  with one `\frac` formula over its whole text, takes the block's text and
  its formula as the cell's runs. It is not reported as unread text.
- **Must not change:** cells with scripts (`tableScripts`), fraction
  headings (`fractionHeading`, `stackedHeading`), cells holding a fraction
  beside other text.
- **Checked:** the example: cells "3/2", "4/3", "5/4", "6/5", "1/2", each
  with `[{"latex":"\\frac{3}{2}"}]` and so on; the table stays complete.
  Runs tail-1 / held-tail1 against int-76 / held-int76 and thirteen further
  papers: no other table changed. Golden: 627/627.
- **Remaining:** a fraction with letters (n/2) is not read by
  `stackedNumericFractions` and stays two lines; MCQ option tables
  (mcq-tables.js) are untouched.

### Reaction with an alkyl group R split at its drawn arrow, the arrow lost: "RCOOH(aq) + NaOH(aq)" / "RCOONa(aq) + H₂O(l)" (mcq_notation 38, written_notation 59)

- **Status:** fixed, awaiting review (branch `night-tail`). Rendered and
  compared by Claude on 2026-12-23; awaiting the owner's confirmation.
- **Category and first failing stage:** notation, chemistry (chemistry.js
  `chemicalSpans`), both routes.
- **Example (PDF pages 1-based):** Cambridge 9701 s20 Paper 33 Q2, p5:
  "RCOOH(aq) + $\ce{NaOH(aq)}$" / "RCOONa(aq) + $\ce{H2O(l)}$" for the
  printed RCOOH(aq) + NaOH(aq) → RCOONa(aq) + H₂O(l).
- **Cause:** the arrow is one filled shape between two page lines.
  written-display.js reads such a shape as the row's "→" only when the whole
  row is then one `\ce` span; R is no element, so the formulas with R were
  no chemistry, the reaction was refused and the arrow stayed a drawing.
- **Rule:** an R opening a formula before a capital letter (after an optional
  coefficient) is its alkyl group: the rest of the formula decides whether it
  names real elements and whether it is clearly chemistry. No outline entry
  was needed.
- **Must not change:** R formulas alone in prose without a state symbol or
  charge ("RCOOH", "RCl", "RBr", "RCHO" stay plain: R is not counted as a
  symbol); "RNA", "RC", "RT" (not all elements, or not clearly chemistry);
  R before a subscript or a lower-case letter.
- **Checked:** the example: `$\ce{RCOOH(aq) + NaOH(aq) -> RCOONa(aq) +
  H2O(l)}$`, one equation block (rendered). Runs tail-1 / held-tail1 against
  int-76 / held-int76 and thirteen further papers (three 9701): no other
  line changed by this rule. Golden: 627/627.
- **Remaining:** same paper Q1, p3: "$\ce{C2H4Cl}$ COOH" for C₂H₄ClCOOH. The
  PDF sets a space glyph there with the C drawn 1.3 pt after it (a 2 pt gap
  after "Cl", 0.18 em); telling that from a word gap needs a spacing rule of
  its own. Not attempted. An R inside a formula (CH₃COOR) is not covered.

### A bracketed expression cut from its opening bracket: "in the form (" / "$2x-1$)q($x$)" (written_notation 59)

- **Status:** fixed for the shape found, awaiting review (branch
  `night-tail`). Rendered and compared by Claude on 2026-12-23; awaiting the
  owner's confirmation.
- **Category and first failing stage:** written notation, text route
  (written-math.js `inlineRows`, the row's test).
- **Reported (file not available to this work):** a 0606 paper of 2021:
  "$10x-1$)⁶" for (10x − 1)⁶; "c(2" / "$x^{3}+5$)²" for c(2x³ + 5)²; "f⁻¹"
  twice in a sentence, the second left "f⁻ .".
- **Example found (PDF pages 1-based):** Cambridge 0606 m21 Paper 12 Q9(a),
  p14: "Find $p(x)$" / "in the form (" / "$2x-1$)q($x$)" / ", where $q(x)$"
  / "is a quadratic factor.", five page lines on one baseline.
- **Cause:** a row of runs joins only when one of them is short maths (six
  characters at most), holds a tucked script or is an interleaved group.
  "2x − 1)q(x)" is longer and the runs beside it are prose, so the row
  stayed in blocks, the bracket apart from what it encloses.
- **Rule:** a run that leaves a round bracket open, followed by a run that
  closes one it did not open, joins the row like a short maths run.
- **Checked:** the example: "Find $p(x)$ in the form $(2x-1)q(x)$, where
  $q(x)$ is a quadratic factor." (rendered). Runs tail-1 / held-tail1
  against int-76 / held-int76 and thirteen further papers, every changed
  line read; none rendered beyond the example:
  - Corpus: 9231 s24 Paper 23, PDF p16: "… The line $l$ intersects Π₁ at the
    point (1,6,0) and intersects Π₂ at the point (3, - 6,0)." (four blocks
    before); 9231 w24 Paper 13, PDF p14: "The plane Π₂ contains $l_{2}$ and
    the point with coordinates (2, - 1, 7)." (three blocks).
  - Held-out: no change.
  - Further papers: 0580 s22 Paper 21, PDF p9: "Simplify fully
    ($216y^{216}$)³."; 0580 w21 Paper 42, PDF p8: "… centre (-5, - 2)."; 0606
    s21 Paper 22, PDF p7: "The points $A$(5, -4) and $C$(11, 6) are …".
  - Golden: 627/627.
- **Remaining:** the three reported shapes were not reproduced: no paper of
  the corpus, the held-out set or the thirteen further papers shows
  "…$)⁶", "c(2" or "f⁻ .". "$10x-1$)⁶" has the shape fixed here if its "("
  ends the run before it; "c(2" / "$x^{3}+5$)²" and the second "f⁻¹" are
  unexplained and unverified.

### A function name set in two pieces read as a shorter name: "= \cos ecx" for cosec x; a digit 1 set with the letter l's glyph (written_layout 79)

- **Status:** fixed, awaiting review (branch `night-round4`). Rendered and
  compared by Claude on 2026-12-24; awaiting the owner's confirmation.
- **Category and first failing stage:** written displays (written-display.js,
  the terms of a row's formula; `expression`). Both read as plausible but
  different maths.
- **Examples (PDF pages 1-based):**
  - Cambridge 0606 w19 Paper 23 Q2(i), p3: "(cosec x − cot x)/(1 − cos x) =
    \cos ecx." for "= cosec x". The name is set as two lines, "cos" and "ec";
    each term of a row is read alone, so "cos" was the cosine and "ec" two
    letters. (The numerator read right: a fraction's part is read from all
    its glyphs.)
  - Cambridge 0606 m19 Paper 22 Q2(i), p3: "dy/dx = (l − x ln x)/(xe^x)" for
    1 − x ln x. The PDF sets the digit with the upright letter l's glyph
    (TimesNewRomanPSMT "l", 3.0 pt wide; a "1" is 5.5 pt), so no glyph
    mapping or outline can tell: the outline is the letter's.
- **Rules:**
  - Two adjacent terms whose upright letters touch on one baseline (gap at
    most 0.12 em) and together begin a longer function name than the first
    term's own letters are one term, read by the longest name
    (`mathFunctions` is ordered longest first: cosech, cosec, sinh … before
    sin, cos).
  - In `expression`, an upright, non-bold "l" on the baseline standing alone
    between operators, brackets or the expression's ends, in an expression
    with an italic letter, reads "1". A variable would be italic; a litre
    follows its number, not an operator.
- **Must not change:** "ln", "log", "lim" (their l touches letters); an
  italic l; "5 l".
- **Checked:** both examples rendered and compared; see the round's corpus
  and held-out runs under the last entry of this round.

### Stem-and-leaf frame read as a fraction: "1 | 7" over "2 |" became "7" and 1/2 (written_layout 79, written_notation 60)

- **Status:** fixed, awaiting review (branch `night-round4`). Rendered and
  compared by Claude on 2026-12-24; awaiting the owner's confirmation.
- **Category and first failing stage:** numeric fractions (written-math.js
  `stackedNumericFractions` bars; the same test feeds written-display.js and the
  kernel's bars for `stackFractions`).
- **Example:** Cambridge 0580 s22 Paper 41 Q1(a)(i), PDF p2: the stems 1 and
  2 of a stem-and-leaf frame, one above the other with the frame's row rule
  between them, read as the equation `\frac{1}{2}`; the leaf "7" as text.
- **Cause:** the frame is open at the left. Its row rule is drawn in segments;
  the segment between the stems ends at the frame's upright rule on the
  right and at nothing on the left, so `gridRuleTest`, which asked for both
  ends to meet a rule, let it stand as a bar.
- **General rule:** for the written readers (`junctions`), a horizontal rule
  one of whose ends lies on an upright rule and is continued there by another
  horizontal segment is a frame rule, whatever its other end meets. The MCQ
  readers call the test as before.
- **Now:** "1", "7", the frame as a figure, "2" (no fraction). The frame is
  not read as a table.
- **Must not change:** fraction bars, which end in the open.

### ⩽ read as "G" in the merged font of a 2025 paper: "0 ° G x G 360 °" (glyphs 27)

- **Status:** fixed, awaiting review (branch `night-round4`). Rendered and
  compared by Claude on 2026-12-24; awaiting the owner's confirmation.
- **Category and first failing stage:** glyph decoding.
- **Example:** Cambridge 0580 w25 Paper 23 Q17(a), PDF p11: "y = cos x for
  0 ° G x G 360 °." for 0° ⩽ x ⩽ 360°. AllAndNone gid 282 keeps MMRelation's
  code "G"; its outline differs from the two ⩽ shapes already reviewed.
- **General rule:** one more reviewed outline in `glyph-outlines.js`
  (awaiting the owner's confirmation).
- **Now:** "$y=\cos x$ for $0^{\circ}\leqslant x\leqslant 360^{\circ}$."
- **Remaining:** this font version's other relation signs (⩾ and the rest)
  were not on the pages seen and may need entries of their own.

### Fractions in a sentence still in pieces: at a line's start, or after a sign with the row's line running on past them (written_layout 79)

- **Status:** fixed, awaiting review (branch `night-round4`). Rendered and
  compared by Claude on 2026-12-24; awaiting the owner's confirmation.
- **Category and first failing stage:** written displays (written-display.js,
  the stage for fractions in a sentence; extends "Small fractions inside a
  sentence …", written_layout 75).
- **Examples (PDF pages 1-based):**
  - Cambridge 9231 w24 Paper 43 Q5, p10: "… a head is / ¹ and the third coin
    … / 3" for ⅓ (the ⅕ later in the sentence read right). The line begins
    with the numerator, so its box starts inside the bar's span, and a row
    "running on past the bar" had to start left of it.
  - Cambridge 0606 w22 Paper 21 Q9, p12: "for x >- by" and a separate
    `\frac{1}{3}` for x > −⅓. The row's line "> − by" has a gap for the
    full-size fraction and is centred on the bar, so `fraction` refused it
    as a part reaching past the bar; the digits carry no italic, Greek or
    small glyph, so the fraction had no maths evidence either.
  - The same paper Q3(a), p5: "8 / is - . / 3" for "is −8/3."
- **Rules:**
  - A row's line with baseline ink beside the bar and none under it hosts
    the fraction whether or not it reaches past both ends of the bar.
  - When the fraction does not read and such a line is among the pieces, the
    line is parted at the bar and the fraction read again.
  - A relation or operator sign on the row's baseline within half an em
    before the bar is maths evidence for the fraction.
  - In `algebra`, a two-letter piece beside an operator is a product only
    if it is not an upright short word ("is", "by", "of" …).
- **Now:** "… obtaining a head is $\frac{1}{3}$ and the third coin …
  $\frac{1}{5}$."; "for $x>-\frac{1}{3}$ by"; "is $-\frac{8}{3}$."
- **Remaining:** "is −8/3." is a block of its own, not joined to the
  sentence line before it.

### An integral after an equation in the same sentence, and a sum of a fraction at a sentence's end, left in pieces (written_layout 79)

- **Status:** fixed, awaiting review (branch `night-round4`). Rendered and
  compared by Claude on 2026-12-24; awaiting the owner's confirmation.
- **Category and first failing stage:** written displays (written-display.js
  `algebra`; the host of a fraction in a sentence). Extends "Limits, nested
  scripts and enlarged brackets of a formula in a sentence" (written_layout
  76).
- **Examples (PDF pages 1-based):**
  - Cambridge 9709 s22 Paper 22 Q4(b), p5: "4 / Use a graph of y = ln x to
    show that ln 12 is an under-estimate of the true value of ∫ / ln x dx. /
    1". Part (a) on the same page read right: its sentence holds no other
    equation. In (b) the formula at the row's first relation, "y = ln x", was
    tested for the integral's differential, which is not in it; it was
    refused and the row with it.
  - Cambridge 9231 w21 Paper 21 Q4(b), p7: "a lower bound for" with N, ln,
    r, "=∑", a figure, ".", r², r, 1 apart, for Σ_{r=1}^{N} (ln r)/r². The
    24 pt sum sign stood beside the fraction's bar and was taken as the
    fraction's row, so the 11.5 pt parts were too small for it.
- **Rules:**
  - The differential test applies only when the integral is among the
    formula's own terms.
  - A piece that is a sum or an integral sign never hosts a fraction in a
    sentence.
- **Now:** "… the true value of $\int_{1}^{4}\ln x\,dx$."; "… a lower bound
  for $\sum_{r=1}^{N}\frac{\ln r}{r^{2}}$."

### A root's index left as a line of its own ("3" / "√343 − √40.96"); a bracketed sum to a power in pieces ("1.25" / "(" / 192 + 4 × 16 / ")") (written_layout 79)

- **Status:** fixed, awaiting review (branch `night-round4`). Rendered and
  compared by Claude on 2026-12-24; awaiting the owner's confirmation.
- **Category and first failing stage:** drawn radicals (radicals.js
  `placeSign`); written displays (written-display.js, the anchor and the
  pieces of a row).
- **Example:** Cambridge 0580 s24 Paper 11 Q19, PDF p8. (a) printed
  ∛343 − √40.96: the index 3 is an 8 pt digit on a line of its own in the
  crook of the drawn sign, and nothing read an index, so the cube root read
  as a square root with a stray "3" before it. (b) printed
  (192 + 4 × 16)^1.25: no relation, so no anchor; and the × is set at
  9.5 pt in 12 pt text, more than the fifth of the size a row allows.
- **Rules:**
  - A digit 3 or 4 alone on its line, smaller than 0.85 of the radicand,
    centred over the drawn sign and 0.2–0.8 em above the baseline, is the
    root's index: the sign's glyph and span read "∛" or "∜" and the digit's
    line is removed. `expression` writes `\sqrt[3]{…}`, `\sqrt[4]{…}`.
  - A ")" alone in its piece followed by a small raised number, with a
    piece ending "(" on the same baseline and at least three pieces of
    digits and operators (one an operator) between, marks its "(" as an
    `enclosure`, which anchors a row.
  - A piece that is "×" or "÷" alone, on the row's baseline at 0.7–1 of
    its size, is in the row.
- **Now:** "∛343-√40.96" (text: the row has no relation and stays with the
  text route); "$(192+4\times 16)^{1.25}$".
- **Remaining:** other indices (5, n) are not read; no example was seen.
  The `\sqrt[3]` path of `expression` has no example in the papers run.

### Upright Im and Re read as products of letters: "Imz ⩾ 1" (written_layout 79)

- **Status:** fixed, awaiting review (branch `night-round4`).
- **Category and first failing stage:** written displays (written-display.js
  `expression`).
- **Example:** Cambridge 9709 w22 Paper 33 Q5(a), PDF p6: "$Imz\ge 1$" for
  Im z ⩾ 1.
- **Rule:** upright "Im" or "Re", its two letters touching, not the end of a
  longer word, before a bracket or (after a gap) an italic letter, is an
  operator name: `\operatorname{Im}`, `\operatorname{Re}`.
- **Now:** "$\operatorname{Im}z\ge 1$".
- **Remaining:** the text route (inline-math.js) does not know the names; no
  example was seen there.

### A drawn root over a bracket holding one fraction taken as a figure: "y / = / [figure] / (x² + d²/4)."; a dimension line read as a mean's bar (written_layout 79)

- **Status:** fixed, awaiting review (branch `night-round4`). Rendered and
  compared by Claude on 2026-12-24; awaiting the owner's confirmation.
- **Category and first failing stage:** drawn radicals (radicals.js
  `radicandOf`), the root over fractions in a row (written-display.js);
  mean bars (written-math.js `meanBars`).
- **Examples (PDF pages 1-based):**
  - Cambridge 9702 w25 Paper 36 Q2(c)(iii), p9: y = √(x² + d²/4). The
    radicand is set on two rows with one fraction bar; a radical over
    fractions "in a row" needed two bars, so the sign's strokes stayed
    artwork and became a figure between "=" and the bracket.
  - The same question, p8: the label x of Fig. 2.2 under a short dimension
    line with an arrowhead at each end read `\bar{x}`.
- **Rules:**
  - One bar under the overbar with the other characters across its level
    is such a row too; with one bar, a smaller character (a script) need
    not cross the level.
  - In the display stage a script of a term beside the fraction may stand
    off the level; a piece running on past the overbar's end is parted there
    so a sentence's full stop is not under the root.
  - A mean's bar does not end in a painted shape taller than itself (an
    arrowhead up to an em in size across either end).
- **Now:** "$y=\sqrt{(x^{2}+\frac{d^{2}}{4})}.$"; the label reads "$x$".

### A function defined by cases left as brace pieces "Z / ] / [ / \" in a 2025 paper (glyphs 27, written_layout 79)

- **Status:** fixed, awaiting review (branch `night-round4`). Rendered and
  compared by Claude on 2026-12-24; awaiting the owner's confirmation.
- **Category and first failing stage:** glyph decoding, then written displays
  (written-display.js `cases`).
- **Example:** Cambridge 9231 w25 Paper 43 Q5, PDF p6: f(x) = { (1/16)√x,
  0 ⩽ x < 4; 1/(k√x), 4 ⩽ x ⩽ 9; 0, otherwise } came out as fourteen blocks
  with "Z", "]", "[", "\" among them.
- **Causes:**
  - The merged AllAndNone font keeps MMVariable's codes for the brace pieces;
    this paper's outlines (gids 227–230) differ from those reviewed.
  - With the brace read, the second row's fraction 1/(k√x) did not read: the
    denominator 16 of the row above lies within the 1.4 em a bar reaches for
    its numerator, so the numerator was "16" and "1" on two baselines.
- **Rules:** four more reviewed outlines (awaiting the owner's confirmation).
  In `cases`, bars are read from the top down and the parts of a fraction
  already read are not offered to the next bar.
- **Now:** "$f(x)=\begin{cases}\frac{1}{16}\sqrt{x} & 0\leqslant x<4, \\
  \frac{1}{k\sqrt{x}} & 4\leqslant x\leqslant 9, \\ 0 &
  \text{otherwise},\end{cases}$".

### Round of 2026-12-24 (branch `night-round4`): runs for the eight entries above

- **Checked:** every example rendered and compared. Runs r4b / held-r4b
  against int-77 / held-int77 (main d84eb4e; main was 18654dc, no engine
  change between). Golden: 627/627.
  - Corpus, ten papers change, all read as corrections: 9231 s16 Paper 11,
    s20 Paper 13, s24 Paper 23, w21 Paper 11, w23 Paper 12, w24 Paper 13: a
    sum of a fraction in a sentence, from pieces and a figure to one
    formula ("Deduce the value of $\sum_{r=1}^{\infty }\frac{4}{r(r+1)(r+2)}$.");
    9231 s18 Paper 12 p16: "∫sec²x tan²x dx" is `\int\sec ^{2}x\tan ^{2}x\,dx`;
    9709 w24 Paper 32 p17: `\int_{\ln 3}^{\ln 5}f(x)\,dx` (its "u = eˣ"
    is now `u=e^{x}`, no longer `\mathrm{e}`); 9709 s17 Paper 31 p18: an
    axis label "1 / ₄π" is the equation `\frac{1}{4}\pi`; IB Chemistry HL
    Paper 2 Nov 2024 p14: "SO2(g) + ½" and "O2(g) ⇌ SO3(g)" are one line.
    None rendered except the examples.
  - Held-out, five papers: 0580 w13 Paper 41 "$10\frac{1}{2}$ hours";
    0580 w24 Paper 32 "∛157 464" (was "3" / "√157 464"); 9231 s11 Paper 11
    and w21 Paper 13 sums as above; 9702 w10 Paper 36
    "$\sin \theta=\frac{h_{1}-h_{2}}{l}.$". Not rendered.
  - Fifteen further papers of 2019–2025 (0580, 0606, 9709, 9231, 9702),
    main against the branch: four change, all the same corrections (0580
    s24 Paper 21, 9231 w25 Paper 12, 9709 s23 Paper 12 axis labels
    `\frac{3}{2}\pi`; 9231 s24 Paper 43 p8, a cases brace now read "{"
    with one row's fraction, the cases still not built).
- **Remaining:** 9231 s24 Paper 43 Q-cases (p8) is still in pieces.

### A number before a label letter typed as a quantity, a numbered label as a molecule: "$\pu{5 A}$" for 5**A**, "$\pu{1 T}$" for one letter T, "$\ce{P4}$" for pin P₄ (written_notation 61, mcq_notation 39)

- **Status:** fixed, awaiting review (branch `night-round5`).
- **Category and first failing stage:** inline notation (inline-math.js
  `inlineQuantities`, quantities.js `quantitySpans`, chemistry.js
  `chemicalSpans`).
- **Examples:** Cambridge 0580 s19 Paper 23 Q21(a), PDF p12: "5**A**," (5
  times the bold matrix A) read "$\pu{5 A}$,"; 9709 w19 Paper 62 Q7(iv),
  p13: "at least 2 Os and at least 1 T" read "$\pu{1 T}$"; 0625 w25 Paper 61
  Q3, p8–9: pins "P₃ and P₄" read "P₃ and $\ce{P4}$".
- **Rule:** a lone bold letter after a full-size number that is not bold is
  no unit (the existing matrix rule looked only at the text around, where a
  bold part label hid it). A whole number of one or two digits before a
  lone capital is a count of letters where the same text counts another
  capital in the plural ("2 Os"). A lone molecule symbol (P₄, O₂) whose
  element the same text also numbers as something that is no molecule (P₃)
  is one of a series of labels.
- **Now:** "5A,"; "at least 2 Os and at least 1 T."; "P₃ and P₄".
- **Remaining:** 0625 w25 Paper 61 p8: the pin label "P₄" alone on its
  figure is still "$\ce{P4}$" (nothing in its own text tells); the bold of
  5**A** is not kept.

### Enlarged brackets made a sentence's formula all scripts, its words run together: "Includevaluesoftan(β⁻α₂)inyourtable."; a fraction of words run together (written_layout 80, mcq_layout 37)

- **Status:** fixed, awaiting review (branch `night-round5`).
- **Category and first failing stage:** line scripts (scripts.js, the line's
  full-size span; written-math.js `rowOf`, `proseFraction`); written
  displays (written-display.js `fraction`).
- **Examples:** Cambridge 9702 s19 Paper 34 Q1(c), (d)(i), (e), PDF p4 and
  p6: "Include values of tan(β − α/2) in your table." (brackets of 14.8 pt
  around runs of 11 pt, α over 2 at full size with a drawn bar) read
  "Includevaluesoftan(β⁻α₂)inyourtable."; Q2(f), p11:
  "$k=\frac{densityoftherock}{densityofwater}.$".
- **Rule:** a line's full-size span is its largest, spans of brackets alone
  not counted when it has others (`largest`). A sentence's line that ends
  with a number or one letter over a bar, where the next line begins with a
  number under it, is one line with that fraction. A fraction's part that
  is all prose words is `\text{…}` with its word spaces.
- **Now:** "Include values of $\tan (\beta-\frac{\alpha}{2})$ in your
  table."; "Plot a graph of $\tan (\beta-\frac{\alpha}{2})$ on the y-axis
  against x on the x-axis."; "tan(β − $\frac{\alpha}{2}$) = Px + Q";
  "$k=\frac{\text{density of the rock}}{\text{density of water}}.$".
- **Remaining:** p6 "tan(β − α/2) = Px + Q" is text around its fraction,
  not one formula.

### A full-size fraction in a sentence filed after the sentence: "Calculate and record values of" / "/ A⁻¹ in Fig. 2.3." / 1/I (written_layout 80)

- **Status:** fixed, awaiting review (branch `night-round5`).
- **Category and first failing stage:** written displays (written-display.js
  `fraction`, `displayRows`, `mathPiece`).
- **Example:** Cambridge 9702 s19 Paper 53 Q2(b), (c)(i), PDF p6: "Calculate
  and record values of 1/I / A⁻¹ in Fig. 2.3." four times, each with its
  fraction after the rest of the sentence. The 2024 shape (entry "Small
  fractions inside a sentence") differs in two ways: the 1 stands 1.7 pt
  (0.15 em) over the bar, under the 0.2 em a numerator had to clear, and
  the denominator's line ends with a space set 3.5 pt lower, which widened
  the fraction's box past the bar and over the "/" after it.
- **Rule:** with a host row beside the bar the numerator clears 0.1 em; a
  fraction part's extent, and the fraction's box, are those of its ink. A
  piece that is a solidus then an upright unit is "/" and the unit.
- **Now:** "Calculate and record values of $\frac{1}{I}/\pu{A-1}$ in Fig.
  2.3."; "Include the absolute uncertainties in $\frac{1}{I}$."; "Plot a
  graph of $\frac{1}{I}/\pu{A-1}$ against θ / °."; "Include error bars for
  $\frac{1}{I}/\pu{A-1}$."; p7 axis label "$\frac{1}{I}/\pu{A-1}$".
- **Remaining:** the table heading of Fig. 2.3 on p6 is still "$\frac{1}{I}$"
  and "/ $\pu{A-1}$" as two lines, and the table itself is text and a figure.

### A fraction after "≠ −" in a relation's row moved to the sentence's end: "where $k$ ≠- ,  has distinct, real roots. $\frac{1}{2}$" (written_layout 80)

- **Status:** fixed, awaiting review (branch `night-round5`).
- **Category and first failing stage:** written displays (written-display.js
  `displayRows`, fractions of a relation's row).
- **Example:** Cambridge 0606 s22 Paper 23 Q4(b), PDF p4: "…= 0, where
  k ≠ −½, has distinct, real roots."; one line holds "≠ −" and, after a gap
  for the fraction, ", has distinct, real roots.".
- **Rule:** the parting of a line that runs on past the bar (entry
  "Fractions in a sentence still in pieces") was made only for a fraction
  without a relation; a fraction read from a relation's row parts such a
  line at its bar too.
- **Now:** "Show that the equation $(2k+1)x^{2}-4kx+2k-1=0$, where
  $k\neq -\frac{1}{2}$, has distinct, real roots."

### A case fraction with a part set as a line of its own beside the row: "The speed of $P$ is √⁴ga." / "3"; "4" / "5" / "sin⁻¹( ) above the horizontal" (written_notation 61)

- **Status:** fixed, awaiting review (branch `night-round5`).
- **Category and first failing stage:** inline notation (written-math.js
  `caseFractions`).
- **Examples:** Cambridge 9231 w21 Paper 33 Q1, PDF p3: √((4/3)ga) under a
  drawn radical, the 4 inside the row's line and the 3 a line of its own
  (the 4 was read as a raised script: silent); Q5, p8: sin⁻¹(4/5), both
  digits lines of their own over the gap of "( )".
- **Rule:** `caseFractions` joined a fraction only where one part ended a
  block and the other began the next, or the numerator stood alone as an
  exponent. A denominator alone, with the numerator inside a line, puts the
  fraction at the numerator's place; both alone, between two full-size
  glyphs of one line that stand right before and after the fraction on the
  row's baseline. Under a drawn radical the formula is the root with the
  glyphs under it.
- **Now:** "… The speed of $P$ is $\sqrt{\frac{4}{3}ga}$."; "… its angle of
  projection is sin⁻¹($\frac{4}{5}$) above the horizontal."
- **Remaining:** "sin⁻¹(" and ")" stay text around the fraction.

### A Greek exponent dropped to the baseline: "$\mathrm{e}^{2\alpha}$−2eα−1 = 0" (written_notation 61)

- **Status:** fixed, awaiting review (branch `night-round5`); two displays
  of the same paper are not fixed.
- **Category and first failing stage:** inline notation (inline-math.js
  `lineScripts`).
- **Example:** Cambridge 9231 w19 Paper 11 Q11 OR (i), PDF p20: "Show that
  e^{2α} − 2e^{α} − 1 = 0"; the second exponent is one Greek letter of a
  symbol font, and a raised letter was an exponent only when italic.
- **Rule:** one raised small Greek letter against a letter is its exponent.
- **Now:** "Show that $\mathrm{e}^{2\alpha}-2\mathrm{e}^{\alpha}-1=0$. …";
  the line above reads "C₁ : r = 2 $\mathrm{e}^{\theta}$+ $\mathrm{e}^{-\theta}$,".
- **Remaining (not fixed):** p20 "C₁ : r = 2(e^θ + e^{−θ})": the enlarged
  brackets are glyphs of the TeX extension font, drawn twice and with
  boxes that do not cover their ink (the glyph hangs from its origin), and
  stay "(" / ")" on lines above. p18 Q11 EITHER "tan y d²y/dx² + (dy/dx)²
  + 2 tan y dy/dx = 1 + e^{−2x} sec y" is still in pieces for the same
  reason: the brackets around dy/dx are not found on the row, so its bar
  is not reached. p20 "value of αand": the word space after α is lost.

### A function defined by cases in pieces with "�" for its brace, in the in-house fonts of 2020 (glyphs 28, written_layout 80)

- **Status:** fixed, awaiting review (branch `night-round5`).
- **Category and first failing stage:** glyph identity (glyph-identity.js
  `mathName`); written displays (written-display.js `cases`).
- **Example:** Cambridge 9709 m20 Paper 62 Q5, PDF p6: f(x) = { (3/4000)(100
  − x²), −10 ≤ x ≤ 10; 0 otherwise } read "3" / "$-10\le x\le 10$," / "�" /
  "₄₀₀₀(100 −x²)" / "f($x$)=" / "0" / "otherwise.".
- **Rule:** the brace is one glyph of NewMathExtn named "lbraBB"; the size
  suffix "BB" was not among those read from the font's glyph names (no
  outline entry was needed). In `cases` a fraction's numerator clears its
  bar by 0.1 em (the 3 stands 1.2 pt over the bar at 9.1 pt).
- **Now:** "$f(x)=\begin{cases}\frac{3}{4000}(100-x^{2}) & -10\le x\le 10, \\ 0 & \text{otherwise}.\end{cases}$"

### Column vectors of an equation in a sentence left as loose brackets and entries, some under the previous part; invalid "$b^{-}^{1}$" (written_layout 80, written_notation 61)

- **Status:** fixed, awaiting review (branch `night-round5`); the word
  between two such equations is misplaced.
- **Category and first failing stage:** part structure (written-layout.js
  `hangingPieces`); written displays (written-display.js `algebra`,
  `proseWord`); inline notation (inline-math.js `inlineVariables`).
- **Examples:** Cambridge 9231 w19 Paper 11 Q10(iv), PDF p17: "(iv) Show
  that if θ = −1 and φ ≠ −1 then Ax = (−1; 0; φ) has no solution." read
  "(" / ")" / "−1" under part (iii), then "… then Ax =" / "0" / "has no
  solution." / "φ". 9231 s19 Paper 13 Q11 EITHER (iii), p21: "Aⁿ(1;1;0) =
  (4;4;0) and Aⁿ(−1;0;b) = (−1;0;b⁻¹)." read as sixteen pieces and
  "$b^{-}^{1}$".
- **Rule:** the brackets are glyphs of the in-house extension font with
  their origin at the top, so they and the top entry sort before the
  part's label: a pair of lone brackets up to 2.2 em above the label's row
  with a piece of the row between them moves after the label with the
  entries between them. A row whose relation reads no formula (prose is
  split only from a formula of two pieces) is tried again from its matrix,
  as it was from a vector. "Aⁿ" was the prose word "An": a word with a
  raised smaller letter is maths. The invalid script came from
  `inlineVariables`, which appended each small run after a letter as a
  script of its own (the "−" and the "1" are in two fonts): runs on one
  side are one script.
- **Now:** "Show that if $\theta=-1$ and $\varphi\neq -1$ then
  $\mathbf{A}\mathbf{x}=\begin{pmatrix}-1 \\ 0 \\ \varphi\end{pmatrix}$ has
  no solution."; "$\mathbf{A}^{n}\begin{pmatrix}1 \\ 1 \\ 0\end{pmatrix}=\begin{pmatrix}4 \\ 4 \\ 0\end{pmatrix}$"
  and "$\mathbf{A}^{n}\begin{pmatrix}-1 \\ 0 \\ b\end{pmatrix}=\begin{pmatrix}-1 \\ 0 \\ b^{-1}\end{pmatrix}.$".
- **Remaining:** on p21 the two equations are two blocks and the "and"
  between them (1.2 em from each, past the row's reach of 0.8 em) is a
  block after both.

### A numerator alone over a bar in a sentence dropped from its formula: "$\theta$ = sin⁻¹(w)." for sin⁻¹(z/w) (written_layout 80)

- **Status:** fixed, awaiting review (branch `night-round5`).
- **Category and first failing stage:** inline notation (written-math.js
  `proseFraction`, `inlineRows`).
- **Example:** Cambridge 9702 w22 Paper 34 Q1, PDF p3 (found in the
  held-out run): "θ = sin⁻¹(z/w).", z a line of its own over the bar, w
  beginning the next line inside enlarged brackets; read "$z$" and
  "$\theta$ = sin⁻¹(w)." (silent).
- **Rule:** see written_layout 80: the numerator alone, the line that
  leads up to the bar and the line beginning with the denominator are one
  line. A row's test for runs off its baseline leaves out the parts of a
  fraction already read; the text's "/" has no glyph and is passed over
  when ink is matched to text.
- **Now:** "$\theta$ = sin⁻¹($\frac{z}{w}$)."

### A base and its exponent inside brackets read as a two-row matrix; an Argand diagram's grid read as a table (written_layout 80)

- **Status:** fixed, awaiting review (branch `night-round5`).
- **Category and first failing stage:** written displays (written-display.js
  `matrices`); tables (written-tables.js `coordinateGrid`).
- **Examples:** Cambridge 9709 w25 Paper 31 Q9(c), PDF p15: x_{n+1} = ½
  cos⁻¹(−e^{−xₙ}) read "$x_{n+1}$ =" / "$\frac{1}{2}$" /
  "$\cos ^{-1}(-\mathrm{e}^{-x})$" / "$n$": "−e" and the smaller "−x" 0.45
  em above it, between the brackets, passed as the two rows of a matrix,
  which then stopped the row. Q5, p9: the dashed grid of an Argand diagram
  became a table holding its tick labels.
- **Rule:** a matrix's rows stand at least 0.8 em (of its largest entry)
  apart. A sparse grid is a graph when its axes are labelled x and y or Re
  and Im; the horizontal axis's label may stand right of the grid at the
  axis's own height.
- **Now:** "$x_{n+1}=\frac{1}{2}\cos ^{-1}(-e^{-x_{n}})$"; the diagram is a
  graph with its labels as text ("−1", "1", "2", "3", "− i", "− 2i", …).
  The same paper's Q4 (p6) now reads "the graph of $y=e^{\sin 2x}\cos 4x$
  for $0\leqslant x\leqslant \frac{1}{4}\pi$" and Q7 (p12) "$y=-\frac{1}{2}$
  when $x=1$" (was "$y$ =- when $x\frac{1}{2}=1$").
- **Remaining:** the display's e is not `\mathrm{e}` (the merged font keeps
  no style); the labels "− i" keep the space of their line.

### A sum whose upper limit carries a power left in pieces: "$N^{2}$" / "$N$" / "Find the limit, as $N$ →∞, of" / "∑" (written_layout 80)

- **Status:** fixed, awaiting review (branch `night-round5`).
- **Category and first failing stage:** written displays (written-display.js
  `summation`, `integral`).
- **Example:** Cambridge 9231 s19 Paper 13 Q4(ii), PDF p7: "Find the limit,
  as N → ∞, of Σ_{r=N+1}^{N²} N/((3r+1)(3r−2))."
- **Rule:** a limit's text was checked after replacing its script digits by
  the range ⁰–⁹, which leaves out ¹ ² ³ (they sit in Latin-1): "N²" failed
  the check. The three are named.
- **Now:** "Find the limit, as $N$ → ∞, of
  $\sum_{r=N+1}^{N^{2}}\frac{N}{(3r+1)(3r-2)}$."

### A mixed number's whole part left outside its fraction: "÷ 1 $\frac{1}{3}$"; a space before a degree sign: "cos 20 ° cos 50 °" (written_notation 61, written_layout 80)

- **Status:** fixed, awaiting review (branch `night-round5`).
- **Category and first failing stage:** inline notation (written-math.js
  `mixedNumbers`, new); written displays (written-display.js `proseJoin`).
- **Examples:** Cambridge 0580 w20 Paper 12 Q17, PDF p8: "5/6 ÷ 1⅓." read
  "$\frac{5}{6}$ ÷ 1 $\frac{1}{3}$."; 9709 w24 Paper 23 Q7(c), p13: "cos 20°
  cos 50° + cos 40° cos 70°" with a space before each °.
- **Rule:** a whole number of up to three digits right before a numeric
  fraction, one space at most between, not after a digit, a point, a
  solidus or a letter, is the fraction's whole part. A degree sign set as
  a piece of its own joins the number before it without a space.
- **Now:** "$\frac{5}{6}$ ÷ $1\frac{1}{3}$."; "… cos 20° cos 50° + cos 40°
  cos 70° is $\frac{1}{2}\sqrt{3}$."
- **Remaining:** 9709 s23 Paper 41 Q1 (p3) "of masses mkg" and Q5 (p8) "the
  forces are FN,": an italic symbol and its upright unit a thin space
  (0.17 em) apart, which page text reads as no space. Not fixed.

### Round of 2026-12-24 (branch `night-round5`): runs for the twelve entries above

- **Checked:** the examples rendered and compared (the P₃/P₄, "5A," and
  "2 Os" sentences, the 1/I labels, the e^{2α} line, the mixed number and
  the degree signs against the printed text only). Runs r5d / held-r5d
  against int-78 / held-int78 (main 30db669; main is now 424fde8, no
  engine change between). Golden: 627/627.
  - Corpus, ten papers change: 0580 s16 Paper 22 "$2\frac{5}{8}$ ×
    $\frac{3}{7}$"; 9231 s16 Paper 11 "are cot($\frac{1}{14}$kπ" on one
    line; 9231 s18 Paper 12 p21 "$\frac{z-1}{z+1}$ = i tan
    $\frac{1}{2}\theta$." on one line; 9231 s24 Paper 23 p16
    "$\frac{1}{2}x+\frac{1}{12}y=1$ and $z=0$." (rendered); 9231 w13
    Paper 12 "$r=2\mathrm{e}^{\theta}$"; 9231 w24 Paper 13 p9 "Hence find
    $\sum_{r=n}^{n^{2}}\frac{5k}{(5r+k)(5r+5+k)}$ in terms of $n$." (was
    ten pieces and a figure); 9709 s14 Paper 11 "4, $\frac{2}{3}$" (its
    tall brackets are still lines of their own); 9709 s25 Paper 12 p13
    "where $\frac{dy}{dx}=-\frac{9}{4}$ and $x$ is positive"; 9709 w22
    Paper 12 p7: a grid whose x label stands right of the axis is a graph
    with its tick labels as text, no longer a table of ticks; 0580 w24
    Paper 42 p4: a graph's crop only.
  - Held-out, twelve papers: 0580 w13 Paper 41 "$\frac{n}{2}(n+1).$";
    0606 s22 Paper 11 "for $x>-\frac{1}{2}$."; 0625 s17 Paper 63 and s21
    Paper 52 "P₃ and P₄" (in s21 the later sentences of the paragraph
    still read `\ce{P4}`); 9231 w13 Paper 23 a brace piece reads "{" (its
    cases are still not built); 9701 w10 Paper 22 "(x +
    $\frac{y}{4}$)O2→"; 9701 w21 Paper 51 "$t\frac{1}{2}=\frac{0.693}{k}$"
    (t½: no better, no worse); 9702 s10 Paper 51
    "$\frac{1}{f}/\pu{10^{-3} s}$"; 9702 w10 Paper 34 fractions in
    sentences ("$A=\frac{\pi d^{2}}{4}.$", "$R=\frac{V}{t}$"); 9702 w22
    Paper 34 "$\theta$ = sin⁻¹($\frac{z}{w}$)."; 0580 s10 Paper 41 and
    w24 Paper 32: graph crops only. Not rendered. The three French IB
    papers fail as before.
  - Fifteen further papers of 2019–2025 (0580, 0606, 9231, 9702, 9709),
    main against branch: eight unchanged; 0580 m22 Paper 12 and w24
    Paper 11 mixed numbers; 0606 w22 Paper 12 p3 a trigonometric grid is a
    graph with tick labels as text (rendered; "−π/2" is still in pieces);
    9231 s22 Paper 23 "Find $\int\sin \theta\cos ^{n}\theta \,d\theta$,
    where $n\neq -1$."; 9702 w22 Paper 51 "$\frac{1}{R}/\pu{10^{-3} Ω-1}$";
    9709 s22 Paper 62 a cases formula built; 0580 s24 Paper 43 a graph's
    crop only.

### A mean's bar read as an underline of the line above: "the sample mean, $X$ , is found" for X̄ (page_text 27)

- **Status:** fixed, awaiting review (branch `night-round6b`).
- **Category and first failing stage:** page text (underlines.js
  `readUnderlines`).
- **Example:** Cambridge 9709 s25 Paper 61 Q2, PDF p3 (silent): the bar of
  X̄ lies just under "le" of "variable" in the line above, so it was read
  as an underline of those two letters and left the page's paths before
  `meanBars` looked for it. Part (a) of the question, with nothing above
  its bar, read `\bar{X}`.
- **Rule:** a rule that would underline only part of a word, with one
  italic letter of another line under it placed as a mean's bar is (0.45–
  1.05 em above its baseline, 0.3–1.1 em wide, within a quarter em of its
  sides), is not an underline.
- **Now:** "… and the sample mean, $\bar{X}$ , is found."

### A lowered capital after a symbol left on the line: "$T_{\mathrm{Q}}$ = A + BTP", "$F$ D = $v^{2}$Ak", "θR", "ΔθS" (written_notation 62)

- **Status:** fixed, awaiting review (branch `night-round6b`).
- **Category and first failing stage:** inline notation (inline-math.js
  `lineScripts`).
- **Examples (PDF pages 1-based):** Cambridge 9702 w25 Paper 37 Q1(d)(i),
  p6 (silent): T_Q = A + BT_P; 9702 s20 Paper 22 Q1(b), p5: F_D = v²Ak;
  0625 w23 Paper 62 Q3, p6–7: θ_R, Δθ_S, Δθ_T; 0625 w24 Paper 63 Q1(a)(i),
  p2: θ_R.
- **Causes:** the symbol had to follow no letter (the T of BT, the θ of
  Δθ); a space character set under the script stood between it and its
  base (F, space, D); the Symbol-font θ has a font box wider than its ink,
  so the script overlapped it by more than 0.15 em.
- **Rule:** a lowered small capital is the subscript of the letter before
  it: across a space it overlaps; up to 0.3 em inside its base's box;
  after a Δ, which is written with the symbol; and on the last of two or
  three italic letters of one run (a product of symbols). A Greek base is
  written bare (`\theta_{\mathrm{R}}`).
- **Now:** "$T_{\mathrm{Q}}=A+BT_{\mathrm{P}}$"; "$F_{\mathrm{D}}=v^{2}Ak$";
  "room temperature $\theta_{\mathrm{R}}$"; "$\Delta \theta_{\mathrm{S}}$ =".

### A product of symbols after a number read as a unit by a reader: "modulus of elasticity 5 mg" (written_notation 62)

- **Status:** fixed, awaiting review (branch `night-round6b`).
- **Category and first failing stage:** inline notation (inline-math.js
  `expressionSpans`).
- **Examples:** Cambridge 9231 w23 Papers 31 and 33 Q4, PDF p8: "5mg" with
  italic m and g (5 × m × g) was left as the plain text "5 mg", which reads
  as five milligrams.
- **Rule:** a number followed by two or three italic letters, with nothing
  else in the run, is a formula.
- **Now:** "… and modulus of elasticity $5mg$."

### MathMagic's ω read "~": "angular velocity ~" (glyphs 29)

- **Status:** fixed, awaiting review (branch `night-round6b`). Outline
  rendered and compared by Claude on 2026-12-24; awaiting the owner's
  confirmation.
- **Category and first failing stage:** glyph identity (glyph-outlines.js,
  unicode-defaults.js).
- **Example:** Cambridge 9231 s22 Paper 32 Q5, PDF p8: "angular velocity
  ω" and "kω"; MMGreekItalic prints ω under the code "~".
- **Now:** "angular velocity ω."; "angular velocity kω." The 2024 version
  of the font, whose shapes differ, was not seen with an ω.

### An inverse function's ¹ a line of its own after a script that opens its run: "find an expression for f⁻ ." / "1" (written_notation 62)

- **Status:** fixed, awaiting review (branch `night-round6b`).
- **Category and first failing stage:** inline notation (written-math.js
  `inlineRows`, tucked scripts).
- **Example:** Cambridge 0606 m25 Paper 12 Q5(d), PDF p6: page lines "…
  an expression for f", "- ." (the raised sign, a space and the full stop)
  and "1" drawn on that space. The digit continued only a script already
  written in Unicode; a script that opens its run is still as printed
  when tucked scripts are sought. (The same shape was reported from a 0606
  paper of 2021.)
- **Rule:** a raised or lowered sign that opens a run counts as its script
  for the digits drawn on the space after it.
- **Now:** "Using this value of $p$, find an expression for f⁻¹ ." (the
  space before the full stop is the printed space the digit stands on).

### Chemistry set as text: ⇌ as two half arrows, the standard-state sign, a ½ coefficient read as isotope scripts (glyphs 29, page_text 27, written_notation 62)

- **Status:** fixed except the Nernst equation's display, awaiting review
  (branch `night-round6b`).
- **Category and first failing stage:** drawn glyphs (glyph-identity.js
  `readDrawnGlyphs`), inline notation (inline-math.js `standardStates`,
  nuclides.js), page text (page-text.js `scriptLed`), quantities.js.
- **Example:** Cambridge 9701 m24 Paper 42 Q2, PDF p8, p10 and p11.
  - "– →" / "$\ce{H2O}$ + $\ce{NO2}$" / "← $\ce{HNO2}$ + $\ce{OH^{-}}$":
    each harpoon of ⇌ is a path of its own, read → and ←, the upper one
    placed in the line of the charge of NO₂⁻.
  - "$\ce{^{1}_{2}O}$₂ + …": the stacked ½ before O₂ read as a mass number
    1 over an atomic number 2 (silent).
  - "$S$ o", "$E$ o" and "cell" on its own line: the sign's span opens
    with a space at the script's size and takes the space's origin on the
    baseline, so the sign did not look raised; "cell" starts 0.1 em left of
    the sign, which stands 0.17 em from E.
  - "/ $\pu{10^{-14} mol2}$ dm⁻⁶": unit powers stopped at ⁻⁴.
  - "(⁰.059": the 0 after an enlarged bracket read as its script.
- **Rules:** → over ←, stacked and aligned within 0.15 of their length, are
  one ⇌; an arrow joins a full-size line where one fits, not a script's.
  A smaller number over a larger before an upright element symbol is the
  formula's fraction coefficient, written `\ce{1/2 O2}` with the formula's
  subscript. The standard-state sign's rise is its own glyph's; a lowered
  label may start 0.15 em left of the sign and the sign stand 0.2 em from
  its base, also in a row with an equals sign. Negative unit powers run to
  ⁻¹². A digit followed by its decimal point at its own size is no script.
- **Now:** "$\ce{H2O + NO2^{-} <=> HNO2 + OH^{-}}$" (an equation block);
  "$\ce{1/2 O2}$ + $\ce{H2O}$ + 2e⁻ ⇌ $\ce{2OH^{-}}$"; "$S^{\ominus}$";
  "$E^{\ominus}$ = $\pu{-1.22 V}$"; "the standard cell potential,
  $E^{\ominus}_{\text{cell}}$, of the zinc–air battery.";
  "$E^{\ominus}_{\text{cell}}$ ="; "/ $\pu{10^{-14} mol2 dm-6}$".
- **Remaining:** the Nernst equation is still two lines, "E = 0.40 –
  (0.059" and "z ) log([$\ce{OH^{-}}$]²)": a fraction inside enlarged
  brackets in a row with a concentration, a built display. The half
  equation with ½O₂ is correct but in pieces, not one `\ce`.

### A money amount cut at its thousands space: "$\$56$ 000"; a table cell's number with a space inside: "30 < t ⩽ 3 5" (written_notation 62, written_layout 81)

- **Status:** fixed, awaiting review (branch `night-round6b`).
- **Category and first failing stage:** inline notation (inline-math.js
  `inlineQuantities`); written tables (written-tables.js
  `decodedCellText`).
- **Examples:** Cambridge 0580 s22 Paper 33 Q9, PDF p18–19: "$56 000",
  "$320 600", "$8 000"; 0607 s25 Paper 43 Q18(b), PDF p12: "$20 000".
  0580 s19 Paper 43 Q6, PDF p10, and 0607 s22 Paper 41 Q2(b), PDF p5: each
  digit of a class boundary is a page line of its own and a cell's lines
  were joined with spaces.
- **Rule:** one to three digits after the currency sign take the groups of
  three digits that follow across a space (`\$56\,000`). In a cell, a line
  beginning with a digit set within 0.1 em of a line ending in one joins
  it without a space.
- **Now:** "Each year he earns $\$56\,000$ plus $3\%$ of the year’s
  profit."; "30 < t ⩽ 35"; "20 < m ⩽ 30".

### lg not a function name; a word run on after a Greek letter; a lone label of a numbered series read as a molecule (written_notation 62, page_text 27)

- **Status:** fixed, awaiting review (branch `night-round6b`).
- **Category and first failing stage:** inline notation (scripts.js
  `mathFunctions`; chemistry.js `chemicalSpans`); page text (page-text.js
  `greekWordGaps`).
- **Examples:** Cambridge 0606 s23 Paper 13 Q3(a), PDF p5:
  "$3+2lga-\frac{1}{2}$ lg(4b² )". 9709 w22 Paper 21 Q8, PDF p12: "θcos",
  "αcorrect", "θsatisfying", "$f(\theta)$is"; 9709 s21 Paper 62 Q5, PDF
  p7: "μhas": the word is set 0.18–0.28 em after a glyph of a maths font
  and MuPDF gives no space there. 0625 s21 Paper 62 Q2, PDF p4–5, and
  0625 w24 Paper 63, PDF p10: "$\ce{P4}$" where the block names only P₄.
- **Rule:** lg is a function name like ln. A lowercase word of another
  font beginning 0.15–0.8 em after a Greek letter or a closing bracket, on
  its baseline at its size, with no space character between, is spaced
  from it. A symbol numbered otherwise anywhere in its question's text is
  a series label there too.
- **Now:** "$3+2\lg a-\frac{1}{2}\lg (4b^{2})$, where …"; "The expression
  $f(\theta)$ is deﬁned by $f(\theta)=12\sin \theta\cos
  \theta+16\cos ^{2}\theta$."; "the value of α correct to"; "the value of
  μ has been 42.4"; "Measure and record the distance $b$ from Y to P₄."

### Round of 2026-12-24 (branch `night-round6b`): runs for the eight entries above

- **Checked:** each example against a rendered crop or the printed text
  named in its report (rendered: the X̄ line, the ω line, the 9701 m24
  half equations and E⦵cell, the 0625 w23 Δθ_S line). Runs r6b-2 /
  held-r6b2 against int-79 / held-int79 (main 409b9d1), every changed line
  read, none beyond the examples rendered. Golden: 626/627; the line lost
  is 9709 w19 Paper 33 p10 "… can be expressed as 2uw. …", now "… as
  $2uw$. …" (italic u and w after a number: the product rule).
  - Corpus, fifteen papers change: thousands groups inside money amounts
    (0580 w24 Paper 42, 0607 s24 Paper 42, 9709 s24 Paper 52); a word
    spaced from a Greek letter or a closing bracket of a maths font (9231
    s16 Paper 11, s18 Paper 12, s19 Paper 21, w13 Paper 12; 9709 s14 Paper
    11, s17 Paper 31, s23 Paper 62, w19 Paper 33, w22 Paper 12), which
    also lets "$r^{2}=8\operatorname{cosec}2\theta$" and
    "$…=4\tan \theta$" close; 9701 w24 Paper 42 "$E^{\ominus}_{\text{cell}}$
    =" and "$\Delta H_{\mathrm{latt}}$", "$\Delta H_{\mathrm{sol}}$" (were
    "ΔHlatt", "ΔHsol"); IB Chemistry HL Paper 2 TZ1 May 2025 p21
    "$\Delta H^{\ominus}_{\text{f}}$ of" (was "$\Delta H^{\ominus}$" / "f
    of"); IB Chemistry HL Paper 2 Nov 2024 "$\Delta H_{\mathrm{f}}$ of".
  - Held-out, five papers: 0625 s17 Paper 63 and s21 Paper 52 "P₄" where
    `\ce{P4}` stood; 9231 w12 Paper 12 "$\alpha^{n}$ + $\beta^{n}$" (were
    `\mathrm{\alpha}^{n}`; "γ n + δ n" beside them is still unread); 9231
    w13 Paper 23 "angle θ with"; 9709 s13 Paper 33 "$p(x)$ is". The three
    French IB papers fail as before.
  - Sixteen further papers of 2019–2025 (0580, 0606, 0607, 0625, 9231,
    9701, 9702, 9709), main against branch: eleven unchanged; 0580 s21
    Paper 32 money amounts; 9231 w22 Paper 31 "$4mg$"; 9701 w25 Paper 41
    "$\Delta H_{\mathrm{hyd}}$", "$\Delta G^{\ominus}$", "$E^{\ominus}$"
    and ⇌ in two table cells (were "→" / "←"); 9709 m19 Paper 42 "angle α
    to"; 9709 w21 Paper 22 "$p(x)$ is".

### Covers refused though they name their paper

- **Status:** Fixed on `cover-identity`; not browser-tested
- **Category and first failing stage:** identification; "The filename and cover do not match"
- **Source:** 9691_w05_qp_1, 0502_s03_qp_5, 0547_s08_qp_3 (Cambridge); Japanese,
  Mandarin and Malay B papers, "Siswati A: literature", Classical Greek and Roman
  studies, Art history (IB).
- **Symptom:** the paper is not imported, although its cover is readable.
- **Cause and general rules:**
  - some Cambridge covers of the 2000s print the code only in the printer's job
    reference ("IB04 11_9691_01/2RP"); it is read when no "NNNN/N" is printed;
  - tests held over a window print "1 March – 30 April 2004" or "March/April":
    the June series;
  - Japanese, Mandarin and Malay go by two language codes, for question papers as
    for markschemes;
  - "A: literature" (AX) and "A: language and literature" (AY) papers carry the
    language's library code, as A1 and A2 papers do; the filename's subject must
    then be the printed one;
  - "School based syllabus" is cover furniture; "Resource booklet" and its French
    and Spanish names head a resource.
- **Must not change:** papers already accepted; a filename that names another
  subject than the cover stays refused.
- **Checked:** the covers of 5013 papers before and after: 174 newly accepted, 4721
  accepted as before, none of the accepted changed. Of 39 newly accepted papers
  extracted (earlier build of this change), 37 gave questions.
- **Remaining:** scans without text; 2002 covers that print no code; covers of two
  syllabuses with different components (0680/04 with 5014/02); "8700/2" misprinted
  for 9700; one-page security notices. Later Punjabi papers stay refused: their
  font stores Latin letters ("natk"). Punjabi A1 papers are accepted, with that fault.
- **Change:** `webui/whiskers/identification.js`, `webui/whiskers/ib-identification.js`;
  `metadata` 9 to 10, `IB_IDENTIFICATION_REVISION` 18 to 19.

### Letters of an exponent after its digits left on the line: "$y$ = 4e⁻²" + "x" for 4e⁻²ˣ (written_notation 63)

- **Status:** fixed, awaiting review (branch `night-round6a`).
- **Category and first failing stage:** written notation (written-math.js
  `inlineRows`, the tucked scripts). Silent: the text read as a different
  formula.
- **Example:** Cambridge 9709 s25 Paper 22 Q4, PDF p5: "y = 4e⁻²ˣ".
- **Rule:** letters set right after digits that continue a written script
  (not only index digits) are one exponent with them on the script's base.
- **Now:** "… equations $y=4e^{-2x}$ and".

### A fraction of words on three lines, stacked without a bar in a table header; an upright word in a formula read as a product (written_layout 82)

- **Status:** fixed, awaiting review (branch `night-round6a`).
- **Category and first failing stage:** written displays and tables
  (written-display.js `expression`, `displayRows`, `cellFraction`;
  written-tables.js).
- **Example:** Cambridge 0607 m23 Paper 52 Q2(b), PDF p3:
  "(stem² − units²)/(stem + units) = ……"; Q1(d), Q2(a) table headers.
- **Rule:** four or more adjacent upright lowercase letters at the row's
  size that hold no function's name are a word, `\text{…}`. A fraction and
  a lone "=" before a dotted answer line are a formula with "=" after it; a
  leader is no unread ink. A built fraction with letters alone in a table
  cell is the cell's text with its LaTeX in `cell_runs`.
- **Now:** "$\frac{\text{stem}^{2}-\text{units}^{2}}{\text{stem}+\text{units}}$ =";
  the header cells carry
  `\frac{\text{stem}^{2}-\text{units}^{2}}{\text{stem}-\text{units}}`.
- **Remaining:** the same table's header "T²" reads `\pu{T2}` and its "×"
  reads "#" (readers and glyphs, not this entry).

### A root in a fraction's part lost, a root over a fraction cropped as a figure: "T/d" for T/√d (page_text 28, written_layout 82)

- **Status:** fixed, awaiting review (branch `night-round6a`).
- **Category and first failing stage:** page text (radicals.js
  `filledRadical`, `radicandOf`, `readRadicals`) and written layout
  (written-layout.js `fractionPiece`, written-display.js `displayRows`).
  Silent for T/√d.
- **Examples:** Cambridge 9702 s21 Paper 35 Q1(c), (d)(i), (e), PDF p3, p5;
  0580 s25 Paper 22 p15 "1/√x"; 0606 s18 Paper 11 p12 "(5 + 6√5)/(6 + √5)".
- **Rule:** a filled radical may carry its overbar traced apart, as thin
  rectangles continuing the bar; a stroked copy of a filled sign is dropped;
  a radicand is told by its baseline as well as its box. A stacked
  fraction's part under a drawn sign is written `\sqrt{…}` over the glyphs
  the sign marks. A root over fractions with nothing else on its row stands
  0.3 em over the bars' level.
- **Now:** "Include values of $\frac{T}{\sqrt{d}}$ and
  $\sqrt{\frac{(d-L)}{d}}$ in your table."; "[equation]
  $\frac{T}{\sqrt{d}}=P\sqrt{\frac{(d-L)}{d}}+Q$";
  "$\frac{1}{\sqrt{x}}$"; "$\frac{5+6\sqrt{5}}{6+\sqrt{5}}$".

### A small fraction label beside a graph read as two numbers: "1" / "2" for ½, "1 π / 4" for ¼π (written_notation 63, written_layout 82)

- **Status:** fixed, awaiting review (branch `night-round6a`).
- **Category and first failing stage:** written notation (written-math.js
  page-level `caseFractions`) and written displays (`inkBase`). Silent.
- **Examples:** Cambridge 9709 m23 Paper 32 Q8, PDF p11; 9709 m25 Paper 32
  Q7, PDF p9; 9709 s13 Paper 33 p2.
- **Rule:** digits smaller than 0.85 of the page's body size, each a line
  of its own centred over and under a short bar, of one part and owner, are
  one block `\frac{1}{2}`. A piece stands on its ink's baseline, not on a
  leading space's.
- **Now:** "$\frac{1}{2}$"; "[equation] $\frac{1}{4}\pi$".

### A function defined by cases with a brace read "*", a row's expression and condition under 1.5 em apart (glyphs 30, written_layout 82)

- **Status:** fixed, awaiting review (branch `night-round6a`); the outline
  entry awaits the owner's confirmation.
- **Category and first failing stage:** glyphs (glyph-outlines.js) and
  written displays (written-display.js `cases`).
- **Examples:** Cambridge 9709 w24 Paper 63 Q4, PDF p6 (AllAndNone gid 234
  printed "*", a whole left brace by outline); 9231 s20 Paper 41 Q3, PDF p3.
- **Rule:** the brace by its outline. A row without a 1.5 em gap is split
  where the other rows' conditions start, flush left, with 0.6 em clear.
- **Now:** "$f(x)=\begin{cases}\frac{a}{x^{2}}-\frac{18}{x^{3}} & 2\leqslant x\leqslant 3, \\ 0 & \text{otherwise},\end{cases}$";
  "$f(x)=\begin{cases}\frac{3}{16}(2-\sqrt{x}) & 0\leqslant x<1, \\ \frac{3}{16\sqrt{x}} & 1\leqslant x\leqslant 9, \\ 0 & \text{otherwise}.\end{cases}$".

### Fractions in a sentence still in pieces: the sentence above the bar, a line opening with a subscript, a script in a numerator's line, tan⁻¹ (written_layout 82)

- **Status:** fixed, awaiting review (branch `night-round6a`).
- **Category and first failing stage:** written displays (written-display.js
  `fraction`, `runs`, `straddling`, `withScripts`, `displayRows`,
  `proseJoin`).
- **Examples:** Cambridge 9709 m25 Paper 32 Q7(a); 9231 w20 Paper 33 Q7;
  9231 w21 Paper 12 Q3(a); 9702 s21 Paper 32 Q2(d)(iv); 9231 w21 Paper 42
  Q5; 0606 s20 Paper 23 Q10(b).
- **Rule:** a line of the sentence a line-space over a bar and wider than
  it is none of the fraction. A line that opens with a letter or digit
  script of the line before is parted after the script (not a charge with
  its sign, a reaction's line staying whole; not one with only punctuation
  set against it, a case fraction's denominator "24."; a spaced "2 ." is
  parted). A small script clear of the bar in a part's
  line is the row's. A script continuing a script inside a piece (tan⁻¹)
  joins it. A label may stand left of another line's piece. No space
  before a comma or full stop after a letter, number, script or bracket.
- **Now:** "$p=\frac{1}{2}\tan ^{-1}(\frac{3}{2p})$.";
  "… is given by $\frac{200}{x^{2}}-\frac{100}{x^{3}}$ for $x>0$.";
  "$S_{n}=\ln \frac{n+2}{2(n+1)}$.";
  "[equation] $g=\frac{4\pi^{2}(x_{1}+x_{2})}{T_{S}^{2}-T_{V}^{2}}.$";
  "$G_{Y}(t)=\frac{1}{4}+\frac{1}{2}t+\frac{1}{4}t^{2}$.";
  "$5\sin (4B-\frac{\pi}{8})+2=0$ for $-\frac{\pi}{4}\leqslant B\leqslant \frac{\pi}{4}$ radians."
- **Remaining:** 9231 w20 Paper 33 Q7 "ms⁻²" before the fraction is plain
  text where `\pu{m s-2}` stood.

### A sum's limit starting with "=": "\sum_{=n+1}^{2n}"; an integral's small-fraction limits and cot ½x in pieces (written_layout 82)

- **Status:** fixed, awaiting review (branch `night-round6a`).
- **Category and first failing stage:** written displays (written-display.js
  `summation`, `caseFractions`, `withScripts`). Silent for the sum.
- **Examples:** Cambridge 9231 s20 Paper 12 Q4(c); 9709 s20 Paper 22 Q8(c),
  PDF p12.
- **Rule:** a limit takes the small pieces on its baseline that touch it (a
  limit wider than its sign), and one that begins or ends with "=" is
  refused. Digits stacked right after an upright function name are its
  argument's fraction. In a row that holds a built part or no prose, a script
  under a small raised glyph that ends its host's line has that host (a
  sentence's "t = ⅙π" stays the text route's).
- **Now:** "… of $\sum_{r=n+1}^{2n}\frac{n}{r^{2}-1}$."; "Find the exact
  value of $\int_{\frac{1}{4}\pi}^{\frac{1}{2}\pi}3\sin x\cot \frac{1}{2}x\,dx$."

### A tall bracket on a line of its own; a calculation as eleven one-token lines; a mapping on six lines; "an² +" / "bn − 5." (written_notation 63, written_layout 82)

- **Status:** fixed, awaiting review (branch `night-round6a`).
- **Category and first failing stage:** written notation (written-math.js
  `inlineRows`) and written displays (written-display.js `reach`,
  `algebra`, `displayRows`).
- **Examples:** Cambridge 9709 s20 Paper 22 Q3, PDF p4; 0580 s24 Paper 23
  Q2; 0606 s20 Paper 12 Q5; 0607 s22 Paper 41 Q10(c).
- **Rule:** a lone bracket 1.5 times its size tall, its origin 0.3 to 1 em
  over a row's baseline and its box crossing it, takes that row. A run
  ending in an operator after a letter, digit, bracket or power goes on in
  a run that starts with one. Single numbers and signs are reached across
  gaps under 1.2 em. "↦" anchors a formula as a relation does, and may be
  set larger than its row.
- **Now:** "… at the point ($\frac{1}{9}\pi$, $\frac{1}{6}\pi$).";
  "[equation] $5-4\times 3-9-2=0$"; "$f:x\mapsto (2x+3)^{2}$ for $x>0$";
  "The nth term of a sequence is $an^{2}+bn-5$."
- **Remaining:** 0606 s18 Paper 11 Q9(i), PDF p12, (2x − 1/(16x))⁸ with
  brackets of a symbol font 3.4 em tall is still in pieces ("(2$x$ -" /
  "16$x$)"; the numerator 1 and the power 8 apart).

### A fraction inside enlarged brackets left on two lines: "E = 0.40 – (0.059" / "z ) log([OH⁻]²)" (written_layout 82)

- **Status:** fixed, awaiting review (branch `night-round6a`).
- **Category and first failing stage:** written displays (written-display.js
  `runs`, `enlarged`, `expression`, `proseWord`).
- **Example:** Cambridge 9701 m24 Paper 42 Q2(c)(ii), PDF p11, the Nernst
  equation.
- **Rule:** an enlarged bracket that leads a part of a line is a piece of
  its own when it is over 1.25 times the line's commonest glyph size (a
  bracket of the text's size before its power is not); one bracket 1.25 to
  1.8 times the row's size whose box crosses
  the row's baseline is in the row, and is read up to 0.8 em off it. Square
  brackets around upright letters with a capital are a concentration's:
  read, the letters `\mathrm`. A function's name against its opening
  bracket is maths.
- **Now:** "[equation] $E=0.40-(\frac{0.059}{z})\log ([\mathrm{OH}^{-}]^{2})$".

### Round of 2026-12-24 (branch `night-round6a`): runs for the nine entries above

- **Checked:** each example against its printed text (rendered: 9702 s21
  Paper 35 (c), the two graph labels, both case functions, 9231 w21 Paper
  12 Q3(a), the Nernst equation). Runs r6a-9 / held-r6a-9 against int-80 /
  held-int80 (main 8596c2c), every changed line read. Golden: 627/627.
  - Corpus, twelve papers change: roots in fraction parts (0580 s25 Paper
    22, 0606 s18 Paper 11); "in the form $ax^{2}+bx+c$" on one line (0580
    w24 Paper 42, 0607 s24 Paper 42); "$(\log _{a}5)^{2}-4\log _{a}5+3=0$"
    (0606 s18 Paper 11); no space before a full stop after a formula (0606
    s25 Paper 12); 9231 s18 Paper 12
    "$I_{n}=\int_{0}^{\frac{1}{4}\pi}\sec ^{n}x\tan ^{2}x\,dx.$" and
    "$\frac{z-1}{z+1}=i\tan \frac{1}{2}\theta.$"; 9231 s22 Paper 13
    "$\mathbf{A}^{n}=\begin{pmatrix}1 & na \\ 0 & 1\end{pmatrix}.$"; 9231
    s24 Paper 23 "$\sum_{r=1}^{n}z^{4r}=\frac{z^{4n+2}-z^{2}}{z^{2}-z^{-2}}$"
    and "$\mathbf{A}^{n}=\mathbf{P}\mathbf{D}\mathbf{P}^{-1}$"; 9231 w21
    Paper 11 "… is such that $a_{1}=1$ and"; 9709 s24 Paper 42
    "$\frac{15-v}{4}\pu{m s-1}$"; 9709 w22 Paper 12 p17 the two curve
    labels "$y=18-\frac{3}{8}x^{\frac{5}{2}}$", "$y=\frac{9}{4}x^{2}-12x+18$";
    9231 w13 Paper 12 "$I_{3}=\frac{2}{35}(\sqrt{3}+1)$." is now a text
    block (was an equation block, same formula). 0606 s18 Paper 11 p11 is
    still in pieces, differently (see the tall-bracket entry).
  - Held-out, seven papers: 0625 s16 Paper 53 "$m_{1}=\frac{b}{a}$." and
    "$m_{2}=\frac{y}{x}$." on their sentences' lines; 9709 s13 Paper 33 a
    "$\frac{1}{2}$" graph label and tighter "$a=\frac{1}{2}(3-\ln a)$";
    9231 w21 Paper 13 "$a_{1}=1$ and"; 0606 w17 Paper 23 "$\cot ^{2}y+…=0$
    for $0^{\circ}\leqslant y\leqslant 360^{\circ}$" on one line and
    "$g^{-1}(x)=g(x).$" an equation block; 9709 w11 Paper 23
    "$x=2+6\mathrm{e}^{-\frac{1}{2}x}$." a text block (was an equation
    with an italic e); spaces before punctuation closed (0606 s22 Paper 11,
    9231 s11 Paper 11). The three French IB papers fail as before.
  - Sixteen further papers of 2019–2025 (0580, 0606, 0607, 9231, 9701,
    9702, 9709), main against branch: eight unchanged; 0606 s19 Paper 21
    "$\int_{0}^{a}e^{2x}\,dx=50$" and "Find $\int y\,dx$ and hence
    evaluate $\int_{\frac{\pi}{2}}^{\pi}y\,dx$."; 0606 w24 Paper 12 a
    sentence with two formulas on one line; 9231 s22 Paper 21
    "$r=e^{\frac{3}{4}\theta}$", "$U_{N}-L_{N}<10^{-4}$",
    "$\mathbf{A}^{2}=\mathbf{P}\mathbf{D}\mathbf{P}^{-1}$"; 9702 s22
    Paper 32 "$(n-\frac{1}{n})$" twice; 9709 s23 Paper 33
    "$a=\frac{1}{3}\tan ^{-1}(\frac{2}{3a})$."; spaces before punctuation
    closed (0580 w24 Paper 41, 0606 w20 Paper 23); 0580 m21 Paper 42 a
    column vector with an unread entry is still in pieces, differently
    ("(-10" / ")." for "(" / ")." / "-10").

### A root's extent lost; roots under roots; a coefficient left outside (page_text 29, written_layout 83, written_notation 64)

- **Status:** fixed, awaiting review (branch `night-r7b`).
- **Category and first failing stage:** radicals (radicals.js `placeSign`,
  `nestSigns`, `glyphOrder`), inline maths (inline-math.js `expressionSpans`,
  `alignGlyphs`, `rootEnd`), displays (written-display.js `expression`).
- **Examples:** 9231 s23 Paper 32 Q6 (PDF p10) "6v √v+ 9" and "vms 1⁻";
  0606 s21 Paper 23 Q10 (PDF p10) "sloping edge √x²+y²"; 0607 s19 Paper 62
  Q4 (PDF p8–9) "x = \sqrt{a+}\sqrt{b+x}" for nested roots; 0580 s25 Paper
  22, 0606 s18 Paper 11 "k√5", "a√b".
- **Shared cause:** inline maths placed a block's text on its glyphs only
  when the two matched exactly in one piece; a script stored as its own line
  or spans in another order made the whole block decline. The sign kept no
  record of where its overbar ends, and a sign under another bar was not
  marked as under it.
- **Rule:** the sign records its overbar's end; signs under a bar are marked
  and nested; a root's text is aligned with its glyphs when exact placement
  fails; the radicand runs to the bar's end; a root with terms tight against
  it is maths without another operator. A sign over six times its line's
  size is a drawn line (0580 w22 Paper 23 PDF p7, "0√15" on a graph).
- **Now:** "$6v\sqrt{v+9}$", "$\sqrt{x^{2}+y^{2}}$", nested
  `\sqrt{a+\sqrt{b+x}}`, "$k\sqrt{5}$", "$a\sqrt{b}$".
- **Open:** 0580 w24 Paper 23 Q19 as far as its fraction (round 7A); 0606
  s21 Paper 23 Q10 diagram label "√x+y²" with its "2" in another block;
  Q9 (PDF p9) "g⁻¹(x)=-1 +√px+q" is one line now but not notation.

### Maths above the first question dropped (written_layout 83)

- **Status:** fixed, awaiting review (branch `night-r7b`).
- **Example:** 0607 s19 Paper 62 (PDF p2) and 0607 s24 Paper 53: the
  investigation's worked preamble before Question 1.
- **Cause and rule:** section text keeps plain text only, so sentences with
  "=" or displays were discarded. written-layout.js `claimOrphans` hands
  such sentences (two or more, on the first question's page) to that question.

### Merged-font glyphs read by code: a full stop as U+FFFD, σ as "v", ∩ as "+" (glyphs 31)

- **Status:** fixed, awaiting review; outlines await the owner's confirmation.
- **Examples:** 0580 w24 Paper 23 throughout (full stop of "AllAndNone2";
  the unread stop also blocked the maths before it: "$\sqrt{x+2}$",
  "$y=3$", "$AK:KB=2:1.$" are read now); 9709 m25 Paper 52 Q5 (PDF p11)
  "standard deviation σ kg"; 0580 w24 Paper 23 Q21(b) (PDF p10) and 0580
  w24 Paper 21 (PDF p9) "P ∩ Q ∩ R".
- **Rule:** glyph-outlines.js entries by outline, never by code.
- **Open:** an italic v of the merged font is not told from an upright one
  by its outline (glyph-identity.js `outlineItalic`), so "vms⁻¹" in 9231
  w25 Paper 33 Q3 (PDF p4) stays text.

### Drawn bars on a line of text became a figure; a lone bar dropped (written_notation 64)

- **Status:** fixed, awaiting review (branch `night-r7b`).
- **Examples:** 0580 s20 Paper 42 Q2(a)(ii) (PDF p4) "Find |p|." (was
  "Find p ." and a figure); 0607 m22 Paper 12 Q11 (PDF p5)
  "{x | x is a positive integer …}".
- **Cause and rule:** artwork took the bars before the text reader ran, and
  bars were read only in pairs. written-math.js `textBarPaths` keeps bars
  on a text line out of artwork (kernel.js); `drawnBars` reads an unpaired
  bar with ink on both sides.

### Filled arrow missed by its exact path hash (glyphs 31)

- **Status:** fixed, awaiting review; shapes await the owner's confirmation.
- **Examples:** 9702 s25 Paper 21 Q7(a) (PDF p16) "$\ce{^{12}_{7}N}$ →";
  9701 s25 Paper 22 (PDF p10) "[H] →"; 9701 s18 Paper 42 (PDF p5) "first
  step … → …"; 9701 m21 Paper 12 (PDF p11) "$\ce{CH3CHO ->[{NaBH4}] C2H6O}$".
- **Cause and rule:** the fingerprint quantises to fiftieths of the height,
  so rounding and the shaft's length changed the hash. glyph-identity.js
  `reviewedArrow` matches two reviewed shapes within one step, any shaft
  length, upright or mirrored.

### Units set against a variable or an expression (written_layout 83, written_notation 64)

- **Status:** fixed in part, awaiting review (branch `night-r7b`).
- **Examples:** 9231 s21 Paper 33 (PDF p13) "$u=\sqrt{40}ms^{-1}$"; 0606
  s19 Paper 11 Q5 (PDF p7) "…\end{pmatrix}ms^{-1}"; 9231 w25 Paper 33 Q3
  (PDF p4) "(v^{2}+4)ms^{-2}"; 9231 s23 Paper 32 Q6 (PDF p10) and 9709
  s22 Paper 43 (PDF p12) "velocity vms⁻¹".
- **Cause:** unit readers wanted a number or a non-letter before the unit,
  and a display wrote upright unit letters as italic products.
- **Rule:** upright letters under a small raised negative power closing an
  expression are `\pu` when they are two unit symbols or more (h⁻¹(x) and
  g⁻¹ are functions); an italic letter tight before such a unit is a
  variable: "$v\,\pu{m s-1}$".
- **Now:** "$u=\sqrt{40}\,\pu{m s-1}$", "\end{pmatrix}\pu{m s-1}",
  "$\frac{1}{2}(v^{2}+4)\pu{m s-2}$", "$v\,\pu{m s-1}$".
- **Open:** 9231 w25 Paper 33 "vms⁻¹" (merged-font italic, above); "mkg",
  "FN" (9709 s23 Paper 41) not examined; pre-existing "$\pu{g-1}$" for the
  function g⁻¹ in 0606 w19 Paper 12 (PDF p7).

### A sign script parted from its symbol by padding; a lowered ∞ (page_text 29, written_notation 64, mcq_notation 41)

- **Status:** fixed, awaiting review (branch `night-r7b`).
- **Examples:** 9702 s21 Paper 43 Q8 (PDF p19) "$V$ ⁺"; 9701 s25 Paper 53
  Q1 (PDF p2) "… + Br}$ ⁻"; 0654 s20 Paper 41 (PDF p12) "2Cl ⁻"; 0606 w19
  Paper 12 (PDF p7) "f ⁻¹"; 9701 s25 Paper 53 Q2 (PDF p8–10) "$V$∞".
- **Cause and rule:** scripts.js `markedScriptText` closed padding before
  digit scripts only. A space before a sign script is padding where the
  sign starts inside it, or it is a hair space the sign touches. A lowered
  ∞ is a subscript as a letter is (inline-math.js `lineScripts`).
- **Now:** "$V^{+}$", "… + Br^{-}}$" (one equation), "$\ce{2Cl^{-}}$",
  "f⁻¹", "$V_{\infty}$".
- **Open (9701 s25 Paper 53):** "$\ce{H^{+}}$" over an arrow stays a block
  of its own (PDF p6–7); "– $\pu{0.0312 min-1}$" keeps its spaced sign;
  the table heading "(V∞ – Vt) / cm3" is plain.

### Spare-page and next-page notices stored on the last question (written_layout 83)

- **Status:** fixed, awaiting review (branch `night-r7b`).
- **Examples:** "Additional Page" / "If you use the following lined page
  to complete the answer(s) to any question(s), …" and its ruled lines on
  9709 w21 Paper 63 Q7, 9231 s24 Paper 33 Q7, 9231 s20 Paper 11 Q7, 9709
  w22 Paper 22 Q7, 9709 m23 Paper 62 Q6, 9231 w20 Paper 42 Q6, 9709 w20
  Paper 41 Q7; "Question 12 is printed on the next page." on 0606 w24
  Paper 21 Q11.
- **Rule:** a page whose first body line is "Additional Page(s)" over the
  "If you use the following" instruction gives no text to any question;
  "Question(s) N … is/are printed on the next page." is page furniture.
- **Open:** page number "5" in 0625 s24 Paper 32 Q3(c)(ii); the first two
  stem lines swapped in 9709 m23 Paper 62 Q4 (PDF p9). Neither examined.

### Round of 2026-12-24 (branch `night-r7b`): runs for the entries above

- **Checked:** each fixed example against its rendered page. Runs r7b-4 /
  held-r7b-4 / ms-r7b-4 against r7b-base / held-r7b-base / ms6 (main
  c6a0b7e), every changed line read. Golden: 626/627 lines kept; the one
  changed line is 9702 s23 Paper 12 "$\sqrt{2gx\sin  \theta}$", now with one
  space ("\sin \theta"), the same formula.
- Not an improvement, left: 0607 m22 Paper 12 Q20 (PDF p7) two sentences
  printed on two lines of one paragraph are now one block; 0580 w24 Paper
  23 the first "x =" of "x = … or x =" is plain text.

### A formula in a sentence dropped whole for a neighbouring line: "d²y/dx² = (2 − 3x)^(−1/3)", "∫₀³ … dx", a column vector, a cases function (written_layout 84)

- **Status:** fixed, awaiting review (branch `night-r7a`).
- **Category and first failing stage:** written displays (written-display.js
  `displayRows`, `matrices`, `cases`, `withScripts`). The row's stacks were
  built, then the whole row was abandoned and the text route saw loose lines.
- **Examples:** Cambridge 0606 m22 Paper 12 Q7, PDF p9 (the digits of the
  exponent −⅓ on lines of their own; the fraction bar of the line below
  taken as an unread main bar); 9709 s19 Paper 22 Q5(ii), PDF p7 (the word
  "ln(keᵃ)" with a letter script stopped the row); 0580 w22 Paper 31
  Q2(b)(ii), PDF p3 (the comma of the line above taken as a third matrix
  row); 9231 s22 Paper 43 Q4, PDF p6 (the "[3]" of the next part taken as
  a cases row).
- **Rule:** bars of stacks already built are not "unread main bars"; rows
  outside a bracket's or brace's box are kept only where they continue the
  pitch (within 15%) of two or more rows inside it; the digits of a
  sign-led stacked case fraction join the piece holding the raised sign; a
  word of prose with a letter script that reads as an expression is a
  formula span of the sentence.
- **Now:** "… is such that $\frac{d^{2}y}{dx^{2}}=(2-3x)^{-\frac{1}{3}}$.
  The curve passes …"; "Hence ﬁnd the exact value of
  $\int_{0}^{3}\frac{2x^{3}+x^{2}-8x}{2x+1}\,dx$, giving the answer in the
  form $\ln (k\mathrm{e}^{a})$ where"; "translate triangle $A$ by the vector
  $\begin{pmatrix}-7 \\ 1\end{pmatrix}$."; "[equation]
  $f(x)=\begin{cases}\frac{3}{8}(1+\frac{1}{x^{2}}) & 1\leqslant x\leqslant 3, \\ 0 & \text{otherwise}.\end{cases}$".
- **Remaining:** 0606 m22 Paper 12 Q7 writes "( -2, 10.2)" with a space;
  the f of 9231 s22 Paper 43 is printed upright and written italic.

### A numeric fraction beside a root, a vector or a product of letters left apart: "½√3", "3/2 a", "½V", "⅓πr²h", "k√(a/g)" (written_layout 84, page_text 30)

- **Status:** fixed, awaiting review (branch `night-r7a`).
- **Category and first failing stage:** written displays (written-display.js
  `displayRows` bare-fraction loop and stack-in-prose loop, `runs`,
  `expression`); radicals (radicals.js `radicandOf`, `rootIndex`).
- **Examples:** Cambridge 9709 w20 Paper 41 Q7(a), PDF p10 ("μ = ½√3":
  the numeric fraction was left to the text route, the printed √ has its
  origin at its top); 9231 s24 Paper 33 Q4, PDF p6 ("OB = 3/2 a", "½V",
  "OC = ¾a"); 9231 s24 Paper 31 Q7(c), PDF p15 ("k√(a/g)") and p10
  ("⅖√(g/a)"); 0606 s21 Paper 23 Q10, PDF p10 ("⅓πr²h"); 9702 s21 Paper 31
  Q2(e), PDF p10 ("Δθ = k/√(hC)": the root's own vinculum counted as an
  unread rule); 0580 w24 Paper 23 Q12, PDF p6 (the cube root of x/y read
  as a square root: the index was read for one-line radicands only).
- **Rule:** a numeric fraction right against a root, a vector stack or a
  piece that begins with an italic or Greek letter is its coefficient, its
  small numerator cleared at 0.1 em; the first word after a fraction is its
  factor when it is a product of italic or Greek letters with their scripts
  (closing punctuation left outside); a printed √ whose origin is up to an
  em above the baseline stays with its radicand; a rule running on from a
  printed √ is read; a fraction's part under a root is also told where its
  glyph starts within half an em of the bar with its baseline 0.45 em
  below; a root's index is read for a fraction radicand.
- **Now:** "Given that $\mu=\frac{1}{2}\sqrt{3}$, ﬁnd the speed of the
  particle at $C$."; "… where $OB=\frac{3}{2}a$. The speed of the particle
  is $\frac{1}{2}V$ when … where $OC=\frac{3}{4}a$."; "form
  $k\sqrt{\frac{a}{g}}$, stating"; "… are $\frac{1}{3}\pi r^{2}h$ and πrl
  respectively."; "[equation] $\Delta \theta=\frac{k}{\sqrt{(hC)}}$";
  "[equation] $V=\sqrt[3]{\frac{x}{y}}$".
- **Remaining:** the diagram labels "3/2 a" and "3/4 a" of 9231 s24 Paper
  33 are still a fraction and a letter apart; "πrl" beside the formula is
  plain text; 9231 s24 Paper 31 Q6, PDF p12 "$\frac{1}{10}$ (2 v - 1)²
  $\mathrm{e}^{-t}$ N" is on one line but not one formula.

### Narrow guards on a sentence's formula: "G_Y(t) = atᵐ(b + ct)ⁿ", "R_S = V₂/I₂.", a full stop ending the sentence begun above (written_layout 84)

- **Status:** fixed, awaiting review (branch `night-r7a`).
- **Category and first failing stage:** written displays (written-display.js
  `mathPiece`, `algebra`, `expression`, `glyphPiece`, `displayRows`).
- **Examples:** Cambridge 9231 w25 Paper 44 Q4(b), PDF p8 ("atᵐ" was three
  letters, so a word; term boxes that include trailing spaces overlapped);
  0625 s21 Paper 51 Q2(b), (c), PDF p4–5 ("R_S = V₂/I₂." with an upright S).
- **Rule:** a raised letter makes no word; term overlap is tested on ink;
  an upright letter among italic ones is `\mathrm` when it is a script,
  sits under a subscript, or is "e" under an exponent, as the text route
  writes it; a script's minus is the script hyphen, so "s⁻²" reads as a
  unit; a formula that fills its line and ends with the full stop of the
  sentence begun on the line above (same left edge, no sentence end there)
  is a text block with the full stop outside.
- **Now:** "$G_{Y}(t)=at^{m}(b+ct)^{n}$, where $a$, $b$, $c$, $m$ and $n$
  are constants to be determined."; "… using the equation
  $R_{\mathrm{S}}=\frac{V_{2}}{I_{2}}$.".
- **Remaining:** the G of G_Y is printed upright and written italic.

### "45 m s⁻¹, find …" in four pieces where the mark was cut from the line's end (written_notation 65)

- **Status:** fixed, awaiting review (branch `night-r7a`).
- **Category and first failing stage:** inline rows (written-math.js
  `inkPlaces`): the line's text was matched to its glyphs from the end only
  (a cut label leads the ink); with the mark "[3]" cut from the end no
  glyph matched and the row could not be put in glyph order.
- **Example:** Cambridge 9709 w24 Paper 41 Q7(a)(ii), PDF p10.
- **Rule:** where the match from the end fails and the unmatched glyphs
  all lie at least 0.3 em to the right of the rest, the text is matched
  from the line's start.
- **Now:** "At an instant when its speed is 45 m s⁻¹, find the greatest
  possible acceleration of the car." (was "At an instant when its speed
  is" / "45" / "m" / "s¹" / "- , find …").
- **Remaining, same family, open:** 9231 s23 Paper 32 Q6, PDF p10 "vms 1⁻"
  and "ms 2⁻": MuPDF ends one line at "… v m s 1" and begins the next with
  the "−" drawn after the 1 in the space set before it; `scriptLed`
  (page-text.js) wants a line's leading script at or after the row's last
  script, so the lines are not joined in glyph order. Letting such a script
  stand between the base and the last script fixed the order here but
  broke the unit reading of 9709 w24 Paper 41 ("8 m $\pu{s-1}$"), so it was
  not kept. The same draw order inside one line ("g 1( )x" for g⁻¹(x), 0606
  s21 Paper 23 PDF p9; ".ȳ" for "ȳ.", 9231 s23 Paper 32 PDF p6) is open too.

### Round of 2026-12-24 (branch `night-r7a`): runs for the four entries above

- **Checked:** each example against its rendered page. Runs r7a-7 /
  held-r7a-7 against r7a-base / held-r7a-base (main c6a0b7e), every changed
  line read. Golden: 623/627 of the lines as they stood at the end of the
  round. Three changed for the better: 8780 w17 Paper 3 p6
  "\Delta H_{\mathrm{f}}" (f printed upright), 9231 s25 Paper 24 p5
  "(t+1)\mathrm{e}^{t}" (e printed upright), 9231 s22 Paper 13 p13
  "[text] $\lambda^{2}-5\lambda+4=0$." (the wrapped end of "… show that",
  was an equation block with the full stop inside). The fourth (9702 s23
  Paper 12 p8 "\sin \theta" with one space) was regolded by another round
  during this one; the baseline lacks it too.
  - Corpus, 18 of 77 papers change, among them 9231 s18 Paper 12
    "Let $I_{n}=\int_{0}^{\frac{1}{2}\pi}\cos ^{n}x\sin ^{2}x\,dx$", 9231
    w23 Paper 12
    "$\sum_{n=1}^{\infty }k^{n}(\mathbf{A}^{n}-k\mathbf{A}^{n+1})=k\mathbf{A}.$",
    upright e and subscripts as `\mathrm` (9709 s17 Paper 31, 9709 w11
    Paper 32, 9702 s25 Paper 22). 9709 s14 Paper 11 writes "(4,
    $\frac{2}{3})$." with the closing bracket inside the formula; 9701 s18
    Paper 42 writes "\Delta S^{\mathrm{o}}" for "^{o}".
  - Held-out, 11 of 48 papers change, all for the better (9709 w18 Paper 53
    "$\frac{1}{3}\pi r^{2}h$" and "$\frac{2}{3}\pi r^{3}$"). The three
    French IB papers fail as before.
- **Not fixed (open):** 0580 s23 Paper 32 Q1(d), PDF p2 ("5⁰ − 5⁻¹" and
  "(5 sin 30 − 8)/11") and 0580 w21 Paper 23 Q21, PDF p9 ("(243y¹⁰)^(3/5)"):
  `displayRows` leaves a row without a relation or a bar early, so a row
  that holds only scripts or a numeric fraction goes to the text route in
  pieces. 9709 s19 Paper 13 Q3, PDF p4 (the label "⅕π rad"); 9702 s20
  Paper 34 Q1(d)(i), PDF p4 ("$t$ ²"); 9231 w21 Paper 32 Q6, PDF p10
  ("(8 x - $\frac{128}{x^{3}}$ ) N"); 9231 s20 Paper 22 Q8(a), PDF p14
  (three displayed equations, the first two run together).

### Symbols of untrusted fonts read as the wrong character: an audit of every outline (glyph-outlines.js; no component bump)

- **Status:** fixed, awaiting review (branch `night-r8b`). The 46 readings
  await the owner's confirmation.
- **Category and first failing stage:** glyph identity (mupdf-evidence.js
  `identifyGlyphs`): a glyph of a merged or custom maths font whose outline
  has no reviewed entry passes on its code, which is a Latin letter or a
  private-use code for many symbols.
- **Method:** every glyph read from an untrusted font in 317 papers (the
  77-paper corpus and 240 development papers) was keyed by outline: 2704
  distinct outlines, 2,399,908 uses. 137 had a reviewed entry, 107 were read
  by glyph name, 628 matched the outline and reading of a trusted font, 279
  were margin furniture and 21 had benign code variants. The other 1532
  (94,953 uses) had nothing behind their reading; the 1417 outside Arabic
  script were rendered and read by shape. 45 were wrong (516 uses), all in
  MathMagic, AllAndNone and Pi/Extension maths fonts.
- **Examples:** λ printed "m" (0606 m22 Paper 22, PDF p12); ≈ printed "c"
  and "á" (9231 w25 Paper 24 p9; 9702 w24 Paper 42 p3; 9702 s23 Paper 42
  p3); π printed "r" (0580 w25 Paper 42 p2; 9709 s25 Paper 12 p6); Δ
  printed "D" and "T" (9702 s23 Paper 42 p3; 0606 m25 Paper 12 p2); ε
  printed "f" (9702 s23 Paper 42 p2); ω printed "~" (9231 w25 Papers 32 and
  33, p3); ∫ printed "y" (9231 w25 Paper 21 p6); ∑ and ℝ printed "R" (9709
  s25 Paper 62 p4; 0606 s25 Paper 23 p4); ∈ printed "!" (0606 s25 Paper 23
  p4); ∪ printed "j" and "," (0580 s19 Paper 22 p9; 0580 w24 Paper 21 p9);
  ⊂ printed "1" and ∅ printed "Q" (0606 s19 Paper 11 p3); ℰ printed "%"
  (0580 w25 Paper 21 p6); set braces printed "#" and "-" (0606 s20 Paper 12
  p2); bracket pieces printed "J K L N O P" (0606 s25 Paper 12 p2); ″
  printed "m" (0606 s22 Paper 13 p8); a recurring dot printed "o" (0580 w22
  Paper 23 p6); ° printed "◦" (9709 s09 Paper 1 p3); √ without text (9709
  s22 Paper 13 p7; 9709 w22 Paper 21 p6); ⩽ printed "Ğ" (0580 w13 Paper 41
  p10, found in the held-out audit).
- **Now:** "Find n(M ∪ S)." (0580 w24 Paper 32); "$0^{\circ}<\theta<90^{\circ}$"
  (9709 w11 Paper 32); "–3 ⩽ x ⩽ 3" (0580 w13 Paper 41).
- **Not given entries:** Helvetica-Fraction digits (9702 w11 Paper 21);
  NewMathSymb's vector arrow and maps-to bar; CASymbol's radical extension.
  MathematicalPi-One's ⩽ where the font has no outline to key ("0 < t Y 10",
  0580 w13 Paper 41 p12) is open. 9709 s20 Paper 22 p9 now shows the root
  ("Show that a = √2.$5-0.5\ln (2a+1)$.") but its extent is not read.
- **Conclusion on unreviewed outlines:** passing them on is right for 99.5%
  of uses (99.1% in the maths fonts: 516 wrong of 58,521), so a marker on
  every unreviewed outline would break far more than it mends. In 48
  held-out papers 41 of the 370 unreviewed maths-font outlines (169 of
  14,415 uses, 1.2%) were not seen in the 317; a marker limited to outlines
  that are neither reviewed nor on a list of outlines already seen to read
  right would touch about that share. Not built: it needs the owner's
  decision and a shipped list of about a thousand outlines.

### A double prime; a unit set apart from its number; padding inside scripts (written_notation 66, mcq_notation 42)

- **Status:** fixed, awaiting review (branch `night-r8b`).
- **Category and first failing stage:** sentence formulas
  (written-display.js `mathPiece`, `algebra`; written-math.js) and scripts
  (scripts.js `scriptFragments`; inline-math.js `lineScripts`,
  `locateLineItems`).
- **Examples and now:** 9231 w22 Paper 12 Q7, PDF p7 "$f''(x)=f(x)$" (was
  "f ″($x$) = f($x$)") and 0606 m23 Paper 12, PDF p9
  "$f''(x)=(5x+2)^{-\frac{2}{5}}$"; 0606 s24 Paper 23, PDF p8
  "$OA=5\,\pu{cm}$ and $AB=4\,\pu{cm}$" (was "$OA=5cm$"; also 0580 w24
  Paper 33 p11, 0607 s23 Paper 43 p7 and p15, 0607 w23 Paper 41 p17); 9702
  w23 Paper 52, PDF p6 table headings "C_A / 10⁻⁴ F" (was "10– 4 F": a
  hair space between the sign and the digit of the power); 9702 w23 Paper
  36, PDF p8–10 "$l_{\mathrm{max}}$" and
  "$(l_{\mathrm{max}}-l_{0})^{2}=Ch(d_{0}-d)$" (was "$l$ max": the
  subscript starts inside the l's trailing space); 0625 w21 Paper 62, PDF
  p5 "$V_{\mathrm{L}}=1.7$" (was "VL= 1.7"; also 0625 w21 Paper 61 p5,
  0625 s22 Paper 61 p2, 0625 s19 Paper 63 p9, 0625 s21 Papers 52 and 62 p8
  "$l_{\mathrm{R}}$").
- **Rule:** ″ is accepted wherever ′ is; a piece of upright letters that
  spells a unit, straight after a formula piece ending in a number, joins
  it as `\,\pu{…}`; a thin or hair space between a script's sign and its
  digits is dropped; a script that starts inside its base's trailing space
  is measured from the last inked glyph; a script found at a line's start
  is placed there when the stored text begins with it.

### Empty glyphs printed as "�"; padding after an element's script l; a letter drawn ahead of its place (page_text 31)

- **Status:** fixed, awaiting review (branch `night-r8b`).
- **Category and first failing stage:** page text (mupdf-evidence.js
  `onChar`, `endLine`).
- **Examples and now:** 9701 s21 Paper 33, PDF p1–8: ArialMT glyphs with no
  outline and an unreadable code printed "�" on 40 lines, before instructions and
  inside formulae; now "sodium chlorate(I), $\ce{NaClO}$." and
  "$\ce{Cl2(aq) + 2NaOH(aq) -> NaClO(aq) + NaCl(aq) + H2O(l)}$" (was
  "$\ce{NaCl}$ O"). 9701 m24 Paper 42, PDF p22–23 "$\ce{LiAlH4}$" and
  "$\ce{ClCH2COOH}$"; 9701 w20 Paper 22 p7 "Cl–N–Cl"; 9701 w23 Paper 53
  p5–8 "$\ce{C6H5N2Cl(aq)}$"; 9701 s18 Paper 42 "[ICl] / mol dm⁻³". 9709
  s25 Paper 35 Q7, PDF p7 "A cosec 3t" (was "cosec t3": the italic t is
  drawn before the line, which keeps a space where it stands).
- **Rule:** a glyph with an empty outline and an undecodable code is
  dropped where its box has no width or another glyph is drawn at its
  origin; a space after an italic l that follows an upright C, A or T is
  dropped where the next glyph starts inside it or under 0.16 em is left;
  a single leaning letter drawn before a later line of its font and size
  that has a space at the letter's origin takes that space's place.
- **Regression and correction (page_text 32, branch `night-r8b2`):** the
  padding rule compared x positions only; on a turned page (a landscape
  mark scheme) the text advances down the page's own y axis, every glyph of
  a line shares its x, and the genuine word gap after Cl was dropped:
  Cambridge 9701 s23 Paper 42 mark scheme, 5(d)(ii) and 8(a), "C–Clbond
  strengthened", "on Clwill overlap", "C–Cl/ C–Br". The space's room and
  overlap are now measured along the line's direction; the three read
  "C–Cl bond strengthened", "on Cl will overlap", "C–Cl / C–Br" again.

### Round of 2026-12-24 (branch `night-r8b`): runs for the three entries above

- **Checked:** each example against its rendered page. Runs r8b-2 /
  held-r8b-3 / dev-r8b-2 against r8b-base / held-r8b-base / dev-r8b-base
  (main 36ba42b), every changed line read, table cells compared apart.
  Golden 627/627. Corpus: 7 of 77 papers change; held-out: 7 of 48 (the
  three French IB papers fail as before); development: 46 of 240, one in
  table cells only. All for
  the better, bar 9709 s20 Paper 22 p9 above.
- **Not fixed (open):** 9231 w25 Paper 33 Q3, PDF p3 "vms⁻¹": the italic v
  of this AllAndNone font is not judged leaning by its outline
  (glyph-identity.js `outlineItalic`: a v's diagonals cancel), so
  `variablesBeforeUnits` does not take it. 9702 w24 Paper 31 Q1, PDF p2:
  the diagram label θ₀ stays "θ" / "0" (`scriptRuns` wants two script
  characters or a word base). 9702 s21 Paper 51, PDF p6 axis label
  "/scm–¹"; 9702 w22 Paper 23 antineutrino (a drawn bar over ν in a
  four-line fill-in equation); 9701 s25 Paper 53, PDF p9 "– $\pu{0.0312
  min-1}$" and H⁺ over an arrow; 0625 s24 Paper 32 page number; 0607 m22
  Paper 12 Q20: not examined. 9702 w23 Paper 52, PDF p6 axis label
  "In (V / V)" is as the PDF prints it (a capital I in ArialMT).

### A power on a tall bracket, a leading script, a second relation in the sentence: formulas left as fragments (written_layout 85)

- **Status:** fixed, awaiting review (branch `night-r8a`).
- **Category and first failing stage:** written displays (written-display.js
  `withScripts`, `expression`, `algebra`, `matrices`, `reach`,
  `relationEvidence`, `displayRows`). Found by counting fragment signatures
  over 240 papers (a short block inside another line's band): the row's
  formula was refused for one unread piece and every piece went to the
  text route alone.
- **Examples:** Cambridge 0606 s18 Paper 11 Q9, PDF p12 ("(2x −" / "16x)" /
  "8" / "1"); 0580 s24 Paper 41 Q3, PDF p7 ("(y⁸/16x¹⁶)^{−}" / "¾");
  0606 s25 Paper 23 Q11, PDF p13 ("n+1" / "P" / "5" / "=" / "P₃, use …" /
  "437"); 9709 w23 Paper 12 Q10, PDF p16 (the second relation of "… the
  equation y = f(x), where f(x) = (4x − 3)^{5/3} − (20/3)x"); 9231 w25
  Paper 21 Q6, PDF p13 (three column vectors, the middle one's "2a" with
  its 2 in the bracket's line); 0580 s19 Paper 31 Q7(c), PDF p13 (a
  one-digit column vector); 0580 w20 Paper 11 Q4, PDF p2 (√(1/0.01 − 8²));
  9709 w21 Paper 21 Q1, PDF p3 (∫ with limits, the integrand in raised
  brackets, on four lines); 9231 s22 Paper 22 Q8(a), PDF p14 (a system of
  three equations, "=" in one column); 9709 s20 Paper 33 Q8, PDF p12
  ("and" after the last of three vectors); 9709 s25 Paper 63 Q2, PDF p4
  (100 < n < 120 in 2025's merged font); 0606 s25 Paper 22 Q10, PDF p16
  ("(3x² − a)ⁿ(1 + 1/x²)²", the outer 2 a line of its own stored at the
  end of Q9) and 0606 s25 Paper 11 Q6, PDF p8 (((x² − 1)/(x² + 1))⁴ was
  written without its 4): the brackets are glyphs with a letter's box.
- **Rule:** a power on a closing bracket 1.5 em tall or more (by its glyph
  or by the built fraction it closes) may stand up to half that height
  plus 0.3 em over the baseline, and the digits of a fraction after its
  sign there belong to it; a raised script right before a letter, clear
  of the piece before itself, leads that letter (`{}^{n}\mathrm{C}_{5}`);
  each relation word of a sentence line is tried as the formula's
  relation, not only the first; raised brackets around a row need no
  script on the closing one; a bracket may stand 0.3 em off a column, and
  full-size ink in a bracket's own line inside the grid is in its row; a
  root over fractions takes the base of the row's largest piece; a
  relation in one column with the relation of the row above or below may
  stand three em off its sides; a word of two to five letters between two
  formulas of a row, up to 1.5 em off each, is in the row; italic is told
  by the glyph (`isItalic`), since the merged fonts of 2024–25 carry no
  style in their names. Against wrong joins: small ink beside a row,
  higher than a script and below the row's top, counts as unread; a
  script under or over a full-size glyph of a line is not set in that
  line (the ² of the next line's σ² under the "l" of "interval").
- **Now:** "… in the expansion of $(2x-\frac{1}{16x})^{8}$ in descending
  powers of $x$."; "$(\frac{y^{8}}{16x^{16}})^{-\frac{3}{4}}$";
  "$\frac{{}^{n+1}\mathrm{P}_{5}}{437}={}^{n}\mathrm{P}_{3}$, use an
  algebraic method …"; "… where
  $f(x)=(4x-3)^{\frac{5}{3}}-\frac{20}{3}x$."; "$\begin{pmatrix}a \\ 0 \\
  0\end{pmatrix}$, $\begin{pmatrix}1 \\ 2a \\ 0\end{pmatrix}$,
  $\begin{pmatrix}1 \\ -1 \\ -3a\end{pmatrix}$,"; "… by the vector
  $\begin{pmatrix}3 \\ 1\end{pmatrix}$."; "$\sqrt{\frac{1}{0.01}-8^{2}}$";
  "Find the exact value of
  $\int_{-1}^{2}(4\mathrm{e}^{2x}-2\mathrm{e}^{-x})\,dx$."; "$3x+ay=0$,
  $5x-y=0$," / "$x+3y+2z=0$,"; "$\overrightarrow{OB}=2\mathbf{i}+5\mathbf{j}+3\mathbf{k}$
  and $\overrightarrow{OD}=3\mathbf{i}+2\mathbf{k}$.";
  "$(3x^{2}-a)^{n}(1+\frac{1}{x^{2}})^{2}$ can be"; "A curve has equation
  $y=(\frac{x^{2}-1}{x^{2}+1})^{4}$.".
- **Remaining, open:** 9231 w24 Paper 22 Q6, PDF p12 and p14
  (U_n = (e − 1)/(n(1 − e^{−1/n})) and lim_{n→∞}: a letter fraction in an
  exponent inside a denominator); 9702 w23 Paper 52 Q2, PDF p5
  (V = I₀R e^{−t/CR}, the same); 0606 w24 Paper 21 Q3(a), PDF p5
  (8^{1/x} − 2 × 8^{−1/x}); 0580 s23 Paper 32 Q1(d)(iii), PDF p2
  ((5 sin 30 − 8)/11) and 0580 w21 Paper 23 Q21, PDF p9 ((243y¹⁰)^{3/5}),
  rows with no relation; 9231 s22 Paper 22 Q8(a) writes the first two
  equations of the system in one paragraph.

### A printed root sign with a drawn rule: "the form b/" / "√" / "c − 1" (page_text 32, written_notation 67)

- **Status:** fixed, awaiting review (branch `night-r8a`).
- **Category and first failing stage:** evidence (radicals.js; mupdf-evidence.js
  and page-text.js `splitOffsetDigits`). A "√" printed as a glyph with its
  vinculum drawn as a thin rule had no radicand marked, stood on its own
  line with its origin at its top, and the glyph after it was in two
  pieces of the split line.
- **Examples:** Cambridge 9709 w23 Paper 12 Q5(b), PDF p7; 9709 s21 Paper 31
  Q3(a), PDF p4 and Q7, PDF p10; 9709 s22 Paper 13 Q5, PDF p8.
- **Rule:** `printedSigns`: a printed "√" with a thin rule starting within
  0.2 em of its right edge, at its top or its origin, marks the full-size
  glyphs of one baseline under the rule (with their scripts) as its
  radicand and records the rule's end as its extent; a sign alone on its
  line stands on the radicand's baseline, and joins the line that opens
  with the radicand unless a line of that baseline ends within half an em
  before it (the row's own joining orders "−1 +" / "√" / "5i is a root").
  A glyph of a line split at offset digits goes to the piece its middle
  is in. A radicand's rule is no mean bar (`meanBars`).
- **Now:** "… the form $\frac{b}{\sqrt{c}-1}$, where $b$ and $c$ are
  integers to be found."; "… show that
  $\tan x=\frac{2-\sqrt{3}}{1-2\sqrt{3}}$."; "… the curve
  $y=\frac{\tan ^{-1}x}{\sqrt{x}}$ and its maximum point $M$ where
  $x=a$."; "$6\sqrt{\tan x}+\frac{2}{\sqrt{\tan x}}-7=0$".

### A short piece left inside its row's band: a last-resort placement by geometry (written_notation 67)

- **Status:** fixed, awaiting review (branch `night-r8a`).
- **Category and first failing stage:** inline rows (written-math.js
  `looseFragments`, new, after `inlineRows`; `inlineRows`). Where no rule
  read a row, a script or a one-token run of it stayed a block of its own
  ("5⁰ − 5" / "−1"; "The 3" / "×3 matrix A has …").
- **Examples:** Cambridge 0580 s23 Paper 32 Q1(d)(ii), PDF p2; 9231 w25
  Paper 21 Q6, PDF p13 and Q7(b), PDF p14 ("when x =" / "½" / ". Give
  …"); 9231 w24 Paper 22 Q6, PDF p12 ("y = e¹⁻" / "x"); 0606 s25 Paper 11
  Q12, PDF p16 ("n" / "n−1" / "n−1" / "… C₅ −" / "C" / "can be written
  as" / "C" / "." / "5" / "4"); 0606 s21 Paper 23 Q1, PDF p4 ("× y" /
  "c"); 9231 w22 Paper 12 Q7, PDF p13 ("Π" / "1").
- **Rule:** a text block of at most six glyphs on one baseline, with no
  word of three letters and no formula but single variables, is set
  against the rows it overlaps in height, by its glyph boxes: at the
  row's size and baseline within half an em of a neighbour it is a run of
  the row (a row of words or of maths, not labels side by side); smaller
  and raised or lowered 0.12–0.9 em right after a full-size glyph it is
  that glyph's script (digits and signs in Unicode, letters as a formula
  on the base); after a Unicode script on its own level it continues that
  script; raised right before a lone letter of the page's text size it
  leads the letter. A row that took a piece goes on with the run after it
  on its baseline (within 1.2 em). It stays as it was when other small
  ink of the page stands over or under it (half of a stacked fraction:
  the 2 of (9 − 3x)^{1/2}, whose 1 was cut with the page's head, 9709 w24
  Paper 32 Q1, PDF p2; 8^{1/x}, 0606 w24 Paper 21 PDF p5), when a row
  glyph stands over or under it, or when the row's order or modulus signs
  are still to be written. A run led by × or ÷ after a number joins its
  row in `inlineRows`.
- **Now:** "5⁰ - 5⁻¹"; "The 3 ×3 matrix A has eigenvalues 1, 2, 3 with
  corresponding eigenvectors"; "for $0<x<1$, given that $y=0$ when
  $x=\frac{1}{2}$. Give your answer in an exact form."; "… with equation
  $y=\mathrm{e}^{1-x}$ for $0\leqslant x\leqslant 1$, …"; "Use an
  algebraic method to show that ${}^{n}\mathrm{C}_{5}$ -
  ${}^{n-1}\mathrm{C}_{5}$ can be written as ${}^{n-1}\mathrm{C}_{4}$.";
  "… × $y^{c}$ where $a$, $b$ and $c$ are constants."; "Π₁ contains PQ
  and $l_{1}$.".
- **Decision (the invariant asked for):** the pass does not build stacked
  maths. A fraction, limits or a matrix left in pieces stays in pieces
  (visibly broken, in page order) rather than being guessed; only a run
  on the row's level and a script on one glyph are placed. A blanket rule
  "never emit a fragment inside another line's band" was not adopted:
  with half a fraction missing it writes a wrong power.
- **Remaining, open:** a case fraction whose numerator is cut with the
  page's head (9709 w24 Paper 32 Q1, PDF p2; 0606 s25 Paper 12 Q12, PDF
  p16 "(5x − 2)" / "3" / "." for (5x − 2)^{1/3}); 0606 m23 Paper 12 Q5,
  PDF p8 ("$Ab^{x}$²" for Ab^{x²}: a script on a script); 9709 s19 Paper
  13 Q11, PDF p16 (the diagram label "$y=(3x+4)^{1}$" / "2", from before
  this round); 0580 s24 Paper 22 Q19(a), PDF p8 ("(x − 1)²" keeps its 2
  apart: the row's order is pending when the pass runs).

### Round of 2026-12-24 (branch `night-r8a`): runs for the three entries above

- **Method:** a scratch detector over the dumps of 240 papers counted
  fragment signatures (a short block inside another line's band, a line
  ending in an operator, a lone script, an empty bracket pair); the causes
  were fixed by frequency. Hits fell from 931 to 762, fragments inside
  another line's band from 311 to 207 (0606: 223 to 132 hits). Many of
  the rest are answer spaces ("AB = ( )"), table cells and diagram labels.
- **Checked:** a sample of each cause against its rendered page, before
  and after. Runs r8a-6 / held-r8a-6 / dev-r8a-6 against r8a-base /
  held-r8a-base / dev-r8a-base (main 36ba42b); every changed line read on
  the corpus and the held-out set, the dev set read run by run.
  - Corpus, 9 of 77 papers change, all for the better. Golden: 626/627;
    the one line changed for the better: 0606 s18 Paper 11 p12 "Hence find
    the coefficient of $x^{4}$ in the expansion of
    $(2x-\frac{1}{16x})^{8}(\frac{1}{x^{2}}+1)^{2}$." (was without both
    powers).
  - Held-out, 7 of 48 papers change: six for the better (0580 s10 Paper
    41 p5 two matrices and their product; 0607 w23 Paper 41 p4
    "$\frac{1}{\sin x^{\circ}}=5\sin (\frac{x}{2})^{\circ}$"; 9231 w21
    Paper 13 p5 "$a_{n+1}=(a_{n}+\frac{1}{a_{n}})^{3}.$"). 9709 s13 Paper
    33 Q4(ii), PDF p2, a fraction under an integral that was and is in
    pieces, now has its denominator as plain "((√3) cos x + sin x" where
    it had "(" and "$(\sqrt{3})\cos x+\sin x$". The three French IB
    papers fail as before.
  - Dev, 61 of 240 papers change.

### Round of 2026-12-24 (branch `night-r8d`): the outline audit on 80 unseen papers; units, subscripts and a coefficient (glyphs 32, page_text 34, written_notation 68, mcq_notation 43)

- **Status:** fixed, awaiting review (branch `night-r8d`). The seven
  readings await the owner's confirmation.
- **Audit on unseen papers:** 80 papers ($N/measure8/sample.tsv), 1094
  distinct untrusted outlines. 628 have no reviewed entry behind their
  reading; 606 of them (645,086 uses) were in the earlier review of 317
  papers and 22 (39 uses, in 13 papers) were new. Four of the 22 read wrong
  and have entries: a tall ")" printed "k" (9709 w24 Paper 21, PDF p4), "|"
  printed "q" (0580 m25 Paper 22 p13), ∫ printed ";" (9709 s25 Paper 32
  p16), ⋮ printed "h" (0607 s20 Paper 52 p6). A fifth, NewMathExtn's tall
  root without text (9709 w20 Paper 22 p12), is identified but has no
  entry: with it the root takes only the numerator of the fraction under
  it and the fraction is lost.
- **Missed by the earlier review, now entered:** MMVariableA's tall "(" and
  ")" printed "a" and "k" (9231 w20 Papers 21 and 23, PDF p15
  "\ln \coth a\frac{1}{2}xk"; seen once in 0606 w19 Paper 12 p8 and read as
  letters there). The review can miss an outline whose one example sits
  among letters; the bracket font's other sizes had entries.
- **A hole in the audit:** fonts with trusted names were not audited, so a
  glyph of theirs without text was not seen: Helvetica's ≈ (9702 m21 Paper
  33, PDF p9 "≈ 1 cm" read "� 1 cm"). It has an entry; it was not applied
  because a second Helvetica subset leaves the glyph empty and the two
  disagreed. An empty subset no longer disputes a drawn glyph. Over all 397
  papers the trusted-name fonts hold one more unread outline, a Times
  italic dot leader that is dropped already.
- **Examples and now:** 9231 w20 Paper 23 Q8, PDF p15
  "$y=\ln \coth (\frac{1}{2}x)$"; 9709 w24 Paper 21 p4
  "$f(x)=\tan ^{2}(\frac{1}{2}x)$", "$f'(\frac{2}{3}\pi)$"; 9709 w22 Paper
  61 Q6, PDF p8 "$\operatorname{Var}(T)=\frac{1}{4}\operatorname{Var}(X)$"
  (was "Var($T$)= $\ce{1/4 Va}$r($X$)"); 9709 s25 Paper 43 Q7, PDF p10
  "$\pu{14.2 m s-1}$." (was "$\pu{14.2 ms}$ ⁻¹."); 9702 w20 Paper 33
  Q1(c), PDF p4 "$5.0\,\pu{cm}\le p\le 45.0\,\pu{cm}$"; 0606 w20 Paper 23
  Q9, PDF p12 "$BC=x\,\pu{m}$" (also 0607 m22 Paper 12 p8
  "$AB=AC=x\,\pu{cm}$", 0607 s23 Paper 43 p18 "$AC=\sqrt{200}\,\pu{cm}$");
  0625 s21 Paper 63 Q1(b), PDF p3 "$l_{0}=2.3$ cm" (was "$l0=2.3$ cm");
  9701 m21 Paper 42 Q2, PDF p4 "$\Delta H_{\mathrm{latt}}$" (was
  "$\Delta H$ latt").
- **Checked:** runs r8d-1 / held-r8d-1 / dev-r8d-1 against r8d-base /
  held-r8d-base / dev-r8d-base (main e7a29bb; dev is 320 papers). Golden
  627/627. Corpus 0 of 77 and held-out 0 of 48 papers change (the three
  French IB papers fail as before); development 16 of 320, every line read,
  all for the better; no table cell changes.
- **Not fixed (open):** 9709 w24 Paper 43 Q1, PDF p3 "$\pu{5 m}$ s⁻¹" and
  Q5, PDF p7 "$\pu{0.2 m}$ s⁻²": MuPDF ends the line after "5 m" and the
  "s" with its power starts another on the same baseline a thin space on;
  rows of prose are not joined (page-text.js `continueRows`), and joining
  every such pair broke "m s⁻¹" elsewhere in the paper ("m s⁻₁"). 0580 m22
  Paper 32 Q1(a), PDF p2, tally cells: the strike of a five-bar gate is a
  drawn stroke, so the cells read four bars a gate; the native table is
  already marked partial with reason "picture". Cells hold text (and text
  or LaTeX runs) only, so keeping the count needs a decision on the cell's
  form. 0606 w19 Paper 12 Q6(a), PDF p8: the brackets now read but the
  formula stays in pieces. From before: "vms⁻¹" (the italic v of a merged
  font is not judged leaning), the θ₀ and "/scm–¹" labels, the antineutrino
  bar, H⁺ over the arrow, the page number in 0625 s24 Paper 32 Q3(c)(ii).
  0607 m22 Paper 12 Q20 reads as three sentences on main.

### A script attached without the rest of its level; small fractions in exponents (written_notation 68)

- **Status:** fixed, awaiting review (branch `night-r8c`).
- **Category and first failing stage:** inline rows (written-math.js
  `looseFragments`, `scriptLevels` (new), `baseRange`; scripts.js
  `scriptRuns`, `runLatex`). The last-resort placement of written_notation
  67 could attach part of a raised level and leave the rest on the
  baseline, which reads as plausible maths ("- 2 × 8⁻ = 1."; "e² x" for
  e^{2x}); a script's own script was written flat ("e^{-x2}"); a small
  fraction as an exponent stayed in pieces ("1" / "Expand (9 − 3x)" / "2").
- **Examples:** Cambridge 9709 m23 Paper 32 Q5, PDF p6 (x = te^{2t});
  9709 w21 Paper 21 Q4, PDF p6; 9709 s20 Paper 32, PDF p3 (y² = Ae^{kx});
  9231 w20 Paper 23 Q1, PDF p2 (e^{−x²}); 0606 m23 Paper 12, PDF p8
  (y = Ab^{x²}); 0580 w21 Paper 23, PDF p9 ((243y¹⁰)^{3/5}); 9709 w24
  Paper 32 Q1, PDF p2 and 0606 s25 Paper 12, PDF p16 (the numerator over a
  page's first line); 0606 w24 Paper 21, PDF p5 (8^{−1/x}); 0606 s22
  Paper 21, PDF p12 (y = e^{x/2}); 0580 s24 Paper 22 Q19(a), PDF p8.
- **Rule:** a loose piece is a script only with all of its level: not
  while other small ink on its baseline beside it is not already a script
  of the row, and never a sign alone. Small glyphs side by side on one
  level, some written as scripts and some plain, are one script on the
  glyph before them; an upright letter after an italic one is a symbol of
  its own. A glyph smaller than its script and raised or lowered in it is
  the script's own script. A lone small numerator over a bar over a raised
  denominator that ends a run, or both parts loose over and under a short
  bar after a full-size glyph (with a raised sign), is the exponent of the
  glyph or bracket before; not when other raised ink stands beside the
  stack, or when the bar reaches over the glyph before the script (1/r²).
  The pass runs after `inlineRows` and again after `inlineRowOrder`.
- **Now:** "$x=t\mathrm{e}^{2t}$,"; "By differentiating
  $\mathrm{e}^{-x^{2}}$, …"; "$(243y^{10})^{\frac{3}{5}}$"; "Expand
  $(9-3x)^{\frac{1}{2}}$ in ascending powers of $x$, …"; "$y$ is directly
  proportional to $(x-1)^{2}$."
- **Open:** 0606 w24 Paper 21, PDF p5: the first term 8^{1/x} stays "1" /
  "$x$" / "8" (its base is itself a loose piece). 9231 s25 Paper 12
  Q5(b), PDF p10 (e^{½π}) and 0606 m24 Paper 22 Q10(a), PDF p14
  (a^{n/2 − 4}) stay in pieces: the exponent holds more than the stack.
  0606 w19 Paper 11 Q3, PDF p4: "5⁵" / "$x$" for 5^{5x}, the x in another
  block. 0606 s22 Paper 13, PDF p6 ("e⁴y"); 9709 w19 Paper 33, PDF p18
  (e^{cos x}).

### Sentence fractions with roots, a limit's power, tall modulus bars, a raised sign before an exponent fraction (written_layout 86)

- **Status:** fixed, awaiting review (branch `night-r8c`).
- **Category and first failing stage:** display reconstruction
  (written-display.js `displayRows`, `integral`, `algebraAt`;
  written-layout.js question opening).
- **Examples:** Cambridge 0606 s23 Paper 11 Q5(b), PDF p9 (the numerator
  alone as "$2+5\sqrt{5}$", its 4 a stray line); 0606 s20 Paper 23, PDF
  p6; 0580 s23 Paper 32 Q1, PDF p2; 9709 w24 Paper 21 Q5, PDF p8
  ("\int_{a}^{a3}"); 9709 w23 Paper 21 Q4(c), PDF p5 and 9709 s19 Paper
  22, PDF p3 (modulus bars as loose lines); 9709 w24 Paper 42 Q6, PDF p10
  ("-3t-\frac{1}{2}"); 9702 w24 Paper 35 Q1(d)(i), PDF p6; 9231 w23 Paper
  31, PDF p12.
- **Rule:** a fraction in or after a sentence with no relation is read
  when a part holds a root sign or is worked (three glyphs with an inner
  operator). A digit raised on the limit before it is that limit's power.
  A tall "|" whose origin is above its row stands on the baseline of the
  piece beside it. A term that opens with a raised small sign right after
  the term before is that term's exponent. A span of spaces sets a line's
  baseline only for smaller ink beside it. A short level rule over a
  full-size letter that nothing read is unread ink (no example in the
  development sets; not verified on a page). Small ink ending just above
  a question's first line, right of its number, opens the question.
- **Now:** "$\frac{2+5\sqrt{5}}{4}$,   find QR, …";
  "$\int_{a}^{a^{3}}\frac{10}{2x+1}\,dx=7$"; "Hence solve the equation
  $|3^{y+1}-5|=2\times 3^{y}+7$, giving …";
  "$a=1.5t^{\frac{1}{2}}-3t^{-\frac{1}{2}}$";
  "$\frac{s}{a}=\frac{P}{a}+Q$".
- **Open:** a fraction whose root sign is an image (0607 s25 Paper 62
  Q8(b), PDF p11: the numerator reads, the sign's image is a figure, "2" /
  "a" loose; 9231 w25 Paper 23 Q8, PDF p15); 9709 w19 Paper 23 Q5(i), PDF
  p6 (a cube root with a printed index over a bracket); 9231 s19 Paper 22
  Q11, PDF p22; 0606 w20 Paper 21 Q11(b), PDF p13; 0606 w20 Paper 23 Q5,
  PDF p6; 0606 s23 Paper 11 Q6(b), PDF p11 and Q7(b), PDF p12; 9231 s21
  Paper 42 Q3, PDF p6; 9702 s21 Paper 41 Q3(b), PDF p8; 9709 w24 Paper 21
  Q3(b), PDF p5; 9231 w24 Paper 22, PDF p12 and p14; 9702 w23 Paper 52,
  PDF p5; 9702 s22 Paper 33 Q1; 0625 s20 Paper 61 Q1(b), PDF p3; 0607 s20
  Paper 52 Q4(a), PDF p6; 0606 s22 Paper 21 Q5(a), PDF p5; 9231 w25 Paper
  23 Q3, PDF p6; 9701 s22 Paper 53 Q2(e)(v), PDF p12.

### Round of 2026-12-24 (branch `night-r8c`): runs for the two entries above

- **Method:** the scratch detector of the round before, over 320 papers
  (the 240 and 80 unseen ones). On main the unseen papers had 82
  fragments inside another line's band (1.03 a paper) against 194 in the
  240 (0.81): nearer the rate before any tuning (1.30). Of the rows no
  display rule read there, the unread-ink veto (59 rows) and an unreadable
  term (38) lead.
- **Checked:** a sample of each cause against its rendered page. Runs
  r8c-5 / held-r8c-5 / dev-r8c-5 against r8c-base / held-r8c-base /
  dev-r8c-base (main 77024ae); every changed line read.
  - Corpus, 3 of 77 papers change, for the better (0606 s18 Paper 11 p12
    only changes kind, text to equation, with its full stop inside).
    Golden: 627/627.
  - Held-out, 1 of 48 papers changes, for the better (9709 s18 Paper 52
    p12 "k$\mathrm{e}^{-t}$ N"). The three French IB papers fail as before.
  - Dev, 35 of 320 papers change (12 of the 80 unseen). Fragments inside
    another line's band: 194 to 174 in the 240, 82 to 72 in the 80.

### Mark scheme cells stored without their powers and subscripts: "4.7 × 107 J", "EK = ½mv2", "15a2" (scheme_notation 1)

- **Status:** first step, awaiting review (branch `night-scheme1`). Rendered
  and compared by Claude on 2026-12-24.
- **Category and first failing stage:** mark schemes; the cell text was built
  from decoded characters only (scheme-layout.js `fragmentText`), so a raised
  or lowered glyph landed on the line as an ordinary character.
- **Reported:** scheme maths must be stored faithfully and typeset so that a
  later reader can use it without the PDF.
- **Example found (PDF pages 1-based):** Cambridge 0625 s23 Paper 42 scheme
  1(a)(ii), p7: "4.7 × 107 J or 47 MJ"; 2(a): "EK = ½mv2"; 9709 s23 Paper 12
  scheme 2: "15a2"; 9702 s23 Paper 42 scheme 1(c).
- **Cause:** no notation stage on the scheme route; the page is turned
  (`/Rotate 90`) and its evidence is in unrotated points, so no question-paper
  reader could be pointed at it.
- **Rule:** `readingEvidence` turns lines, spans, raw glyphs and paths into
  the reading frame. Each point gains `answer_runs` and `guidance_runs`: the
  whole cell in reading order, text and latex runs. Each printed row is read
  with `cellScripts` against its own main size (lowered scripts from 0.07 of
  the size, as scheme word subscripts sit about 0.09 down). A row keeps its
  plain text when the reading does not spell the plain row, a small glyph
  stands on or under a short rule, or a raised glyph follows a sign or comma.
  A quantity needs a number, a unit with a script or after a printed space,
  upright letters and no letters running on. Plain `answer` and `guidance`
  are unchanged.
- **Checked:** six June 2023 schemes (0580/42, 0606/22, 0625/42, 9231/12,
  9702/42, 9709/12): old fields byte-identical to main; cells compared with
  the rendered pages, correct/wrong: 0625 16/0, 9702 26/0, 0580 18/0, 0606
  15/0, 9231 12/0 (14 cells have a read row), 9709 17/0. Twelve further
  schemes (2019–2024, two per syllabus): no errors, old fields identical, 3
  to 13 cells each rendered, one wrong: 0625 s20 Paper 42 scheme 2(a), p5,
  "(impulse =) $\pu{3.2E7 N}$ s or m kg / s" for 3.2 × 10⁷ N s (the unit cut
  after N). Question papers: run sch-c1 against int-77, no paper changed;
  golden 627/627.
- **Remaining:** built fractions, roots, integrals, brackets and matrices
  stay in print order as in the plain text (the next step); about a third of
  rows with smaller glyphs stay plain in the maths schemes for that reason. A
  fraction exponent whose bar is not a drawn path could still read as a
  power (none seen). Letter scripts are set upright whatever the print.
  Saving into a bank and the web view were not exercised. (The unit product
  "N s" cut after its first unit was fixed in the following commit.)

### Mark scheme cells with built fractions left as stacked rows: "dy" / "= 64x − …" / "dx" (scheme_notation 2)

- **Status:** second step, awaiting review (branch `night-scheme1`). Rendered
  and compared by Claude on 2026-12-24.
- **Category and first failing stage:** mark schemes; notation. Step 1 read
  each printed row by itself, so a fraction's numerator, bar row and
  denominator stayed three rows of text.
- **Example found (PDF pages 1-based):** Cambridge 0606 s23 Paper 22 scheme
  2(a), p5: "dy 2x−3" / "= 64x − oe, isw" / "dx 8"; 0580 s23 Paper 42 scheme
  1, p4: "37 000 × (1 + 3.2/100)" stacked; 9709 s23 Paper 12 scheme 10(a),
  p18.
- **Cause:** no display stage on the scheme route.
- **Rule:** per cell, `displayRows` (written-display.js) on the cell's own
  lines, glyphs and paths; a display stands for the rows whose every item it
  read. Scheme words inside a formula are returned to text by their upright
  style ("oe", "isw", italic "their"); an unknown upright word, two statements
  on one line or an upright unit after a number reject the display. Rows left
  over are composed: a stacked fraction on a drawn bar into the row whose axis
  it stands on, tall brackets in pieces into one pair, a small digit row over
  a tall bracket as its power; any doubt (one-sided bar, part across a bar
  end, stray script by a bar, row order not recoverable) drops the
  composition for the whole cell, which keeps the step 1 reading. A one-line
  display over a row with a quantity or a letter subscript keeps the step 1
  reading. Every latex run is checked for balanced groups.
- **Checked:** the six June 2023 schemes and the twelve further schemes: no
  errors, old fields byte-identical to main in all 18; digits of every cell's
  runs equal the plain cell's (1,981 cells). Cells changed from step 1: 0580
  28, 0606 36, 0625 1, 9231 40, 9702 5, 9709 54; the twelve 275 in all.
  Changed cells compared with rendered pages, correct/wrong: 9709/12 18/0,
  0580/42 15/0, 0606/22 19/1, 9231/12 18/1; of the twelve 61/3 on eight
  schemes. Wrong: 9231 s23 Paper 12 scheme 3(c), p9 (the sums' limits left
  on rows above and below the built fractions); 0606 s23 Paper 22 scheme
  2(b), p6 (the derivative lines built, the two tall-bracket lines still
  stacked, and "x = 0.25" run into the derivative's formula); 0580 s20
  Paper 41 scheme 9(c)(ii), p8 (the root's extent not read: "√8² – their
  radius²"); 9231 w24 Paper 12 scheme 6(b), p11 and 9709 m19 Paper 52 scheme
  1, p6 (glyphs missing from the text layer: ⩾ and ⩽, a radical sign; the
  plain text lacks them too). Question papers: run sch-c2 against int-78,
  no paper changed; golden 627/627.
- **Remaining:** sums, integrals and roots the display reader does not build
  keep their limits and extents on separate rows; many cells are still partly
  stacked (tall brackets with fractions inside, cases, formulas wrapped over
  lines). A formula can begin mid-expression ("2sinθcos $\theta+…$").
  Symbols inside a display formula that are units but not after a digit ("u"
  for the atomic mass unit) are set as variables. The fraction and bracket
  composition is scheme code: the question-paper stages in written-math.js
  need part and block structures.

### Mark scheme points split across their ruled rows, wrapped and bracketed allocations unread: "DB" / "2,1,0", "(M1)", "11B(i)" (scheme_layout 6)

- **Status:** third step, awaiting review (branch `night-scheme1`). Rendered
  and compared by Claude on 2026-12-24.
- **Category and first failing stage:** mark schemes; layout
  (scheme-layout.js `markingPoints`, `parseAllocation`, `splitMerged`,
  `labelPattern`).
- **Examples found (PDF pages 1-based):** Cambridge 9709 s23 Paper 12 scheme
  3(a), p7 (one guidance note beside two B1 rows was cut in the middle of its
  tall bracket); 7(a)(i), p10 ("DB" over "2,1,0" read as two points); 8(d),
  p15 ("B2, 1," over "0"); 9(b), p17 ("B1 OE SOI": the guidance words in the
  Marks cell); 0580 s23 Paper 42 scheme 4(d)(i), p7 ("2dep B1dep", the
  second being the guidance column's first word); 0606 s23 Paper 22 scheme
  7(b), p10 ("(M1) FT", "(A1) dep": FT and dep are guidance words); 9702 s23
  Paper 42 scheme 1(b), p6 (a bold "or" row between two routes, then "(M1)",
  "(A1)"); 9231 w19 Paper 22 scheme 11A and 11B, p14 and p15 (seven entries
  folded into 10(iii)).
- **Cause:** text joined the last mark at or above it whatever the rules
  said; each Marks line was its own point; a code in brackets, a trailing
  star, run-on codes and "FT"/"dep" as a word were not tokens; a span's box
  includes its leading space, which reached back over the Marks rule; a
  label with a capital was not a label.
- **Rule:** see `scheme_layout` 6 in versions.js. Words after an unparsed
  word in a Marks line stay text.
- **Checked:** every changed entry on the six June 2023 schemes against the
  rendered page, 17 entries, all agree with the print: 0580/42 1(d), 4(d)(i),
  4(d)(ii); 0606/22 5(c), 7(b); 0625/42 none; 9231/12 1(a), 5(a), 7(b);
  9702/42 1(b), 2(b)(iii), 5(b)(ii); 9709/12 3(a), 7(a)(i), 8(c), 8(d), 9(b),
  11(a). The twelve further schemes: 25 entries changed or new on four
  schemes (9231 w19 11, 9231 w24 4, 9702 w21 3, 9709 w21 7), read as text
  only, not rendered. No unparsed allocation is left in the 18. Question
  papers: run sch-c3 against int-79, no paper changed; golden 627/627.
- **Remaining:** a heading row across the columns ("{ } indicates different
  elements throughout", 9709 s23 8(d)) joins the first point's answer. A
  diagram cell beside two marks gives its labels to the first.


### Mark scheme cells with built maths still stacked: tall brackets with fractions inside, nested fractions, roots, integrals with limits (scheme_notation 3)

- **Status:** fourth step, awaiting review (branch `night-scheme1`). Rendered
  and compared by Claude on 2026-12-24.
- **Category and first failing stage:** mark schemes; notation. Steps 1 and 2
  read a cell row by row and through the question-paper display reader; a
  formula whose pieces stand on several rows (a fraction inside tall brackets,
  a root over a fraction, an integral with limits, a power set as a small
  bracketed fraction) stayed as stacked plain rows wherever those readers
  declined.
- **Example found (PDF pages 1-based):** Cambridge 0580 s23 Paper 42 scheme
  9(a)(ii), p10: "⎛ x y16 8 ⎞⎣2⎦" rows for (x¹⁶y⁸/16)^[3/2]; 0606 s23 Paper 22
  scheme 7(a), p10; 9231 s23 Paper 12 scheme 3(c), p8; 9709 s23 Paper 12
  scheme 9(b), p17.
- **Fix:** `scheme-blocks.js` (new, part of `scheme_notation`): a cell is cut
  into bands of print; a band with a fraction bar, drawn root, bracket pieces
  or a sum or integral sign is read whole from glyphs, drawn rules and drawn
  radicals, and counted glyph for glyph, else it keeps its earlier reading.
  Words printed upright, the scheme's words and mark codes stay text; two
  relations set apart are two runs; a fraction with a subscript is an
  evaluation (`\left.…\right|_{x=…}`). `scheme_notation` 3.
- **Checked:** 18 schemes (six June 2023 and twelve further) run, exit 0;
  every run's LaTeX is brace-balanced and the digits of each cell agree with
  its plain text (1,972 cells, 0 differ); the old fields of every entry are
  unchanged. Bands of built maths read: 0580/42 62 of 63, 0606/22 75 of 80,
  9231/12 45 of 50, 9709/12 70 of 71; twelve further schemes 334 of 354.
  Rendered and compared: 0580/42 15 cells, 0606/22 16, 9231/12 14, 9709/12
  18; all agree with the print after the fixes made on the way (a raised
  bracketed power, a root of a fraction set as a subscript, "M1 for" inside a
  formula, italic "sin"). Question papers: run sch-c4 against int-80, no paper
  changed; golden 627/627.
- **Remaining:** bands not read stay stacked: determinants between drawn
  strokes ("|i j k| …"), a bracket with limits ("[tan⁻¹θ]₀^π"), a sum with
  long limits beside tall brackets, two printed lines in one band, a letter
  with a hat, vectors with a drawn arrow, a font that maps two glyphs to one
  character (0580/42 3(b)(ii)). Plain rows outside a band can still lose a
  power ("A = 106" for 10⁶, 0606/22 5(b); "2x2 = 282 – 202", 0580/42 10(a)).
  "When t = k s = …" (0606/22 9) is read as one relation where the gap is
  narrow.

### Mark scheme rows stored with a power or subscript run into the line: "A = 106", "v2Y = 3.82 – …", "6S −12S" / "4 3" (scheme_notation 4)

- **Status:** fifth step, awaiting review (branch `night-scheme1`). Rendered
  and compared by Claude on 2026-12-24.
- **Category and first failing stage:** mark schemes; notation. Where the row
  reader declined a row, its small raised and lowered figures were stored in
  line with the rest or on a stray row, which misstates the maths.
- **Example found (PDF pages 1-based):** Cambridge 0606 s23 Paper 22 scheme
  5(b), p8: "B2 for A = 106 oe isw" (10⁶); 0580 s23 Paper 42 scheme 10(a),
  p11: "2x2 = 282 – 202"; 9702 w21 Paper 42 scheme 1(c), p7: "v2Y = 3.82 – 2
  × 9.81 × 0.62"; 9231 w24 Paper 12 scheme 3(c)(i), p7: "6S −12S +3S …" over
  "4 3 2 1 4".
- **Fix:** `scheme-notation.js` `banded`: a band without built structure is
  read by `scheme-blocks.js` when it prints figures or letters under 0.8 of
  the cell's size and its row reading holds no script and no formula. In
  `scheme-blocks.js`: a small glyph on or just under the line is a subscript;
  a raised "o" after a figure is a degree sign; a raised dot close between two
  figures is a decimal point; a script after a scheme word stands before what
  follows ("or ¹²C₄"); one upright letter against a function name is its
  factor ("Tsin60"); a word with a power is set upright (`\mathrm{ms}^{-1}`).
  `scheme_notation` 4.
- **Checked:** 18 schemes run, exit 0; brace balance and digit agreement
  1,972 cells, 0 differ; old fields unchanged in every entry. 65 cells
  changed on 13 schemes, all read as text against the plain cell; 11 of them
  rendered and compared (0580 s23 6(b)(ii), 9(c), 10(a); 0625 s23 2(a); 9709
  s23 10(c); 9231 w19 8 three cells; 9709 m19 3(i) two cells, 3(ii)), all
  agree with the print. Question papers: run sch-c5 against int-80, no
  paper changed; golden 627/627.
- **Remaining:** units inside such a row are set as letters ("1.74ms^{-1}");
  the unread bands of the entry above.

### Mark scheme bands unread or misread: determinants, brackets with limits, a hat over a letter; a limit taken into a fraction (scheme_notation 5)

- **Status:** sixth step, awaiting review (branch `night-scheme1`). Rendered
  and compared by Claude on 2026-12-24.
- **Category and first failing stage:** mark schemes; notation
  (`scheme-blocks.js`). Unread: a determinant between drawn strokes, a tall
  bracket with limits beside a small fraction, a circumflex over a letter, a
  figure dash or em dash as minus. Misread in `scheme_notation` 3 and 4: a
  lower limit standing under an upper limit "¾π" was taken into that
  fraction's denominator; a root over a sum of a fraction and a bracket was
  set as a superscript. The earlier row reading of the hat rows was also
  wrong (roots dropped from "3/√10").
- **Example found (PDF pages 1-based):** Cambridge 9231 s23 Paper 12 scheme
  7(a), p15: "|i j k; 1 −1 1; 1 1 −1| = (0 2 2) ~ (0 1 1)"; 5(b), p10:
  "½[tan⁻¹θ]" 0 to π; 9231 w24 Paper 12 scheme 7(d), p15–16: stored
  `\int ^{\frac{3}{\varphi^{4}}\pi}` and `\int _{-\frac{\varphi_{1}}{4}\pi}`
  for limits φ to ¾π and −¼π to φ; 9709 w21 Paper 12 scheme 7(a), p11: "sin
  AB̂C = 3/√10"; 0580 m23 Paper 42 scheme 8(b), p12: "−13/4 ± √(85/2 +
  (13/4)²)" with the root raised.
- **Fix:** `scheme-notation.js` passes pairs of like upright strokes inside a
  cell as stems; `scheme-blocks.js` reads rows between a pair as `vmatrix`,
  one row as `\left| … \right|`; a circumflex joins the letter under it
  (`\hat{B}`); a line beside a tall bracket takes the size of what the
  bracket holds; a fraction takes what reaches its bar without a white gap
  (a bar of a fraction inside counts as reach); a root's baseline is its
  radicand's line. `scheme_notation` 5.
- **Checked:** 18 schemes run, exit 0; brace balance and digit agreement
  1,972 cells, 0 differ; old fields unchanged. 15 cells changed on four
  schemes; rendered and compared: 9231 s23 7(a), 7(b); 9231 w24 7(d) seven
  cells (p15–16); 9709 w21 7(a) three cells; 0580 m23 8(b) three cells: all
  agree with the print. Question papers: run sch-c6 against int-80, no paper
  changed; golden 627/627.
- **Remaining unread bands in the 18:** two printed lines in one band (0606
  s23 9, 7(c)(ii); 9709 s23 9(a)), vectors with a drawn arrow and "⎡AB =⎤"
  (0606 s23 3(b)), a sum with long limits beside tall brackets (9231 s23
  3(a)), 9231 s23 7(d) p16 (a fraction bar missing from the evidence), 0580
  s20 4 p5 (two of three bars missing from the evidence), glyphs with no
  Unicode (9709 m19 7), 9231 w19 11B (a table in a cell), 9702 w21 bullet
  lists, a graph in a cell (0580 m23 p15), 0580 s23 3(b)(ii) (two glyphs
  mapped to one character).

### Mark scheme cell that is mostly scripts stored flat: "e−3x+ ≠2 0" (scheme_notation 6)

- **Status:** seventh step, awaiting review (branch `night-scheme1`).
  Rendered and compared by Claude on 2026-12-24.
- **Category and first failing stage:** mark schemes; notation. The cell's
  size was taken from its most frequent glyph size; in a short cell with more
  script glyphs than full-size ones that is the script size, so nothing in it
  counted as small and the row kept its flat reading.
- **Example found (PDF pages 1-based):** Cambridge 0606 w24 Paper 11 scheme
  9(b), p6: "e−3x+ ≠2 0" for e^(−3x+2) ≠ 0; 9231 w24 Paper 12 scheme 5(a), p9:
  "x f (1) −x f (2) + …" for x^f(1) − x^f(2) + …; 9709 s23 Paper 12 scheme
  9(b), p17: "=4−1×4n−1 = 4n−2".
- **Fix:** `scheme-notation.js` `banded`: a band is measured by its largest
  letters where the cell's size is under 0.8 of them. `scheme_notation` 6.
- **Checked:** 18 schemes run, exit 0; brace balance and digit agreement
  1,972 cells, 0 differ; old fields unchanged; 4 cells changed on three
  schemes, each read against its plain text; 0606 w24 9(b) rendered, agrees.
  A render pass over the further schemes with this version: 9709 w21 p8 and
  p19, 0606 w24 p6, 0606 s19 p6, 9231 w24 p10: 61 cells with built maths, all
  agree with the print. Question papers: run sch-c8 against int-80, no paper
  changed; golden 627/627.

### Mark scheme maths misread on schemes not seen before: cube roots, an integral in a power, vectors' arrows (scheme_notation 7)

- **Status:** eighth step, awaiting review (branch `night-scheme1`). Rendered
  and compared by Claude on 2026-12-24.
- **Category and first failing stage:** mark schemes; notation
  (`scheme-blocks.js`, `scheme-notation.js` `banded`). Found by reading 14
  schemes the work had not used (0580 s18/42, w22/41; 0606 s22/23; 0607
  s23/41; 0625 w23/41; 9231 s19/12, s21/12, w22/21; 9701 s23/42; 9702
  w23/21; 9709 s20/42, s22/32, w22/51, w23/13).
- **Examples found (PDF pages 1-based), each wrong before this version:**
  9709 s22 Paper 32 scheme 7(b), p13: "(0, −∛3)" stored as
  `(0,-\sqrt{3}^{3})`; 9231 w22 Paper 21 scheme 8(b), p12: "e^(−∫θ⁻¹dθ)"
  stored as `e^{-}\int ^{\theta^{-1}d\theta}`; 9231 s21 Paper 12 scheme
  5(c), p10: "cos" stored as `\text{ co }s`; 9231 w22 8(a), p12: "du/dθ =
  −2(θ−1) leading to …" stored as garbled plain rows (the line's text was
  not what its glyphs spell, so the cell was not read); 0606 s22 Paper 23
  scheme 2, p4: a fraction of bracketed surds left stacked (the brackets'
  baseline was taken for the line's); 9231 s19 Paper 12 scheme 3, p7 and
  0606 s23 Paper 22 scheme 3(b), p7: vectors with an arrow over "OP" left
  stacked.
- **Fix:** a small figure in the crook of a root sign is its index
  (`\sqrt[3]{…}`), with further figures close to its left; pieces of the
  equation editor's font set over letters are `\overrightarrow{…}`; an
  integral sign standing raised on the line is a script; letters set a
  little apart that spell a function's name are its name; a line's baseline
  is its letters' and figures'; where a line of one span does not spell its
  text the band reader takes its glyphs. `scheme_notation` 7.
- **Checked:** the 18 schemes and the 14 new ones run, exit 0; brace balance
  and digit agreement 3,392 cells, 0 differ; old fields of the 18 unchanged.
  Rendered and compared on the new schemes with this version: 9709 s22/32
  p13, 9231 s21/12 p10, 0607 s23/41 p8, 9231 w22/21 p12, 0606 s22/23 p4,
  9231 s19/12 p7: 77 cells with built maths, all agree with the print after
  the fixes above (5 were wrong before them, 3 unread). Question papers: run
  sch-c9 against int-80, no paper changed; golden 627/627.
- **Remaining:** 34 bands of built maths unread across the 14 new schemes
  (9231 s19/12 has 12: determinants without paired strokes, a stray dot
  over a bracket), each left as its earlier reading. Upright letters read by
  the row reader come as `\text{xe}^{4\text{x}}` (0606 s22 8(a)).

### Mark scheme matrices of fractions set as scripts; scripts given to the sign before them (scheme_notation 8)

- **Status:** ninth step, awaiting review (branch `night-scheme1`). Rendered
  and compared by Claude on 2026-12-24.
- **Category and first failing stage:** mark schemes; notation
  (`scheme-blocks.js`). Found by comparing the 14 schemes first read for
  scheme_notation 7 with their pages.
- **Examples found (PDF pages 1-based), each wrong before this version:**
  9231 s21 Paper 12 scheme 4(c) and 4(d), p9: the matrix with rows "1 1" and
  "½ ½" stored as `\left(1_{\frac{1}{2}}1_{\frac{1}{2}}\right)`, the matrix
  with rows "½ √3" and "−√3⁄2 1" as scripts of a minus sign, and the matrix
  with rows "1+√3 1+√3" and "1−√3 1−√3" in four columns (`1+ & \sqrt{3} &
  …`); 9709 w22 Paper 51 scheme 2(a) and 6(a), p7 and p14: "+ ⁸C₁" stored
  as `+^{8}C_{1}` (the 8 a power of the plus sign); 9701 s23 Paper 42 scheme
  1(c)(i), p6: "5SO₃²⁻" stored as `5` + the word "SO" + a lone script, and
  3(e)(ii), p11: "x = ³√…" as `x=^{3}\surd`; 0625 w23 Paper 41 scheme
  9(b)(i), p16: the decay equation of ²⁴¹Am left as two plain rows and the
  nuclides apart from their numbers.
- **Fix:** rows inside tall brackets that each hold full-size print or a
  fraction are read as a matrix before the one-line reading is tried; a drawn
  radical or a bar fills the space it covers when a row is cut into columns,
  and a column takes only its own radicals. A script never attaches to a
  sign: it starts an empty node and so reads as a prescript of what follows.
  A run of capitals is a word only when it is one of the scheme's (OR, FT,
  ISW, …); one or two letters straight after a prescript stay in the maths
  and are set upright.
- **Verification:** the 14 schemes rc 0, 1,420 cells with LaTeX, digits and
  braces sound in all; 20 cells changed on five schemes, the 9231 p9 and
  0625 p16 cells compared with the rendered page and agree. The 18 schemes
  used earlier: no cell changed, old fields unchanged.

### Mark scheme root over a fraction stored without its root (scheme_notation 9)

- **Status:** tenth step, awaiting review (branch `night-scheme1`). Rendered
  and compared by Claude on 2026-12-24.
- **Category and first failing stage:** mark schemes; notation
  (`scheme-notation.js` `banded`, `scheme-blocks.js`). The radical is a
  filled outline with its overbar traced apart; `drawnRadical` did not know
  the shape and the band was read without it. Since `radicals.js` reads that
  outline (glyphs 28) the sign arrives as a "√" glyph and its path is gone.
- **Example found (PDF pages 1-based):** 0580 s20 Paper 41 scheme 9(b)
  guidance, p7: "M3 for √( (165⁄360 [×π] × 8²) ⁄ 4[×π] )" stored since
  scheme_notation 3 as the fraction alone, without the root: wrong maths.
- **Fix:** a "√" glyph of the drawn outline is a radical: over a fraction by
  the box it carries (`radicand`), before a plain radicand by the glyphs
  marked under it, unless a drawn radical already stands there. Bars inside a
  root are the root's. A band that holds slanted or curved ink which is no
  recognised radical, and which lies within the band, is not read (it stays
  plain rows); ink reaching well beyond the band is a sketch beside labels.
- **Verification:** the cell compared with the rendered page and agrees;
  with the earlier `radicals.js` put back the cell stays plain rows (the
  guard), not a fraction without its root. 18 + 14 schemes rc 0, digits and
  braces sound in all cells with LaTeX; one other cell changed, from main's
  spacing (9709 m19 Paper 52 7(ii): "Put v = 0 and t = 4" now plain text).
- **Known limit:** rows left plain never show a drawn radical; that is the
  older reading and is unchanged.

### Mark scheme determinants and moduli drawn as one path; integrals with limits set over and under the sign (scheme_notation 10)

- **Status:** eleventh step, awaiting review (branch `night-scheme1`).
  Rendered and compared by Claude on 2026-12-24.
- **Category and first failing stage:** mark schemes; notation
  (`scheme-notation.js` `banded`, `scheme-blocks.js`).
- **Examples found (PDF pages 1-based):** 9231 s19 Paper 12 scheme 9(ii),
  p14: "e₂ = |i j k; −n 1 3; 0 0 n| = …" stored as
  `\mathbf{e}_{2}=-{}_{0}^{\mathbf{i}}n` … (wrong maths, since
  scheme_notation 7), its neighbours and 3, p7 left stacked; 8(ii), p13:
  "|z| < 1" stored as `z<1` (the strokes are drawn, and were not seen);
  11E(iv), p19: three cells of integrals and square brackets with the limits
  π⁄4 and 0 left stacked.
- **Fix:** a stroked path of several separate straight strokes is taken
  stroke by stroke when looking for paired upright strokes. A fraction does
  not take a sign much larger than its bar is wide, nor a second row of like
  print beyond its first with no bar between.
- **Verification:** 9231 s19: nine cells changed, all compared with the
  rendered pages (p7, p13, p14, p19) and agree. The other 31 schemes: no
  cell changed; digits and braces sound in all cells with LaTeX.

### Mark scheme readings found wrong by an independent check: loose fractions, scripts that are not scripts, arrows, interleaved rows (scheme_notation 11)

- **Status:** twelfth step, awaiting review (branch `night-scheme1`).
  Compared with rendered pages by Claude on 2026-12-24 where stated.
- **Category and first failing stage:** mark schemes; notation
  (`scheme-blocks.js`, `scheme-notation.js` `banded`). The examples come
  from the coordinator's blind check of 30 schemes at scheme_notation 9.
- **Examples (PDF pages 1-based), wrong before this version:**
  0580 w25 Paper 32 scheme 22(b), p8: "10 × 16 − ½ × their (a)" stored
  `10\times 16-{}_{2}^{1}\times …`; 9709 w22 Paper 31 7(a), p12: the second
  "dy/dx =" stored `{}_{dx}^{dy}=`; 9709 w24 Paper 62 2(b), 4(a), 5(c), p6–9:
  a fraction of the line's size stored raised (`\sigma={}^{\frac{…}{…}}`);
  0580 w21 Paper 42 7(a)(i), p6: "5⅓π" stored
  `5\left.\frac{1}{3}\right|_{\pi}`; same paper 9(b)(ii)(a), p9: lines of
  vector equations beside text interleaved into scripts; 9231 w22 Paper 13
  6(c), p13: the limits ±π⁄4 of a bracket stacked; 0606 w25 Paper 11 12,
  p12 and 0606 s22 Paper 23 9(b)(ii), p7 and 9231 w20 Paper 11 4(a), p9:
  vectors stored without their arrows; 9231 w22 Paper 13 1(b), p6: "α, γ in
  terms of b" stored "αγ, in terms of b"; 9709 s23 Paper 13 10(a), p14:
  "= 0 M0A0" with the codes in the maths; 9709 w25 Paper 21 7(c), p14:
  "Example 2:" with "2:" in the maths.
- **Fix:** the print nearest a fraction's bar, and its row, may stand off the
  bar by up to 0.8 of its size; a bar with print close over and under it
  that it did not take leaves the band unread. A fraction of at least 0.85
  of the line's size is on the line. A fraction takes a subscript only as an
  evaluation (with "="); a small letter after a fraction is on the line.
  Numbers set before a symbol must stand before a letter, figure, root, sum
  or bracket and hold no relation sign; no script opens with a relation
  sign; words off the line at 0.75 of its size or more, and a vector's arrow
  in a script, leave the band unread. Signs set larger than the line are on
  it. An arrow spelt U+F075… (the equation editor's shafts, in a font that
  is not embedded) over letters set alike is `\overrightarrow`; its pieces
  stand close over the letters, and an arrow much longer than its letters is
  not read. A second row of print under a fraction's first row, no smaller
  and with no bar between, is not the fraction's. A row with a piece set
  inside another piece of it, or with the text's space between two formulas,
  is read from its glyphs. Codes of marks set together in plain type and a
  number with a colon after a word are text. "‘" is kept.
- **Verification:** 47 schemes (18 + 14 + 15 from the check) rc 0; 3,431
  cells with LaTeX on 33 of them, digits and braces sound in all; old
  `answer` and `guidance` fields unchanged on those 33. Rendered and agree:
  9709 w24/62 p8 and p10, 9709 w22/31 p17, 0580 w21/42 p9 (answer cell),
  0606 w25/11 p12. The other changed cells were read from the diff against
  their plain rows, not rendered.
- **Not fixed (reported):** arrows drawn as image masks (9709 w22/31 11(a),
  9231 w22/13 4(c)): the evidence holds no shape for them; two formulas run
  together where the row reader, not the band reader, reads the line
  (9231 w20/11 3(b)); a formula enlarged against its text with limits
  (9709 w24/62 6(b), 6(d)) now stays plain rows.

### Mark scheme subscripts parted from their symbol; two statements read as one chain (scheme_notation 12)

- **Status:** thirteenth step, awaiting review (branch `night-scheme1`).
- **Category and first failing stage:** mark schemes; notation
  (`scheme-notation.js` `banded`: which rows the band reader takes).
- **Examples (PDF pages 1-based), wrong before this version:** 9702 w23
  Paper 52 scheme 2(d)(i), p10: "I₀: A or …" stored "I : A or …" with "0"
  on the row below; 0606 s23 Paper 22 6(b), p9: "⁸C₄" with the 4 below;
  9231 w19 Paper 22 1, 5(i), 9(i), p5–12: "a_T", "I_C", "S_xx" parted;
  9231 w20 Paper 11 3(b), p8: "α³+β³+γ³ = −3" and "α³β³+… = 3+c³" stored
  as one chain "= −3α³β³ + …".
- **Fix:** the band reader takes a row whose row reading leaves one or two
  letters or figures on a row of their own, and a row with two operands set
  more than 0.33 of the size apart with an "=" on each side (also where the
  display reader had built it); statements are parted at 0.33 of the size.
  Taking every scripted row was tried on 47 schemes and not kept: 423 cells
  changed, and quantities with units lost their reading (`\pu{…}`).
- **Verification:** 47 schemes rc 0; digits and braces sound; 34 cells
  changed, read from the diff against their plain rows (not rendered).

### Mark scheme signs drawn as pictures lost without a trace: vector arrows, dots, ⩽ ⩾, tilde (scheme_notation 13)

- **Category:** scheme notation; evidence (image masks).
- **Seen:** 9709_w22_ms_31 11(a)–(c), 9231_w22_ms_13 4(c), 0606_w25_ms_11 12
  (arrows over AB as image masks: stored "AB" bare); 9231_s25_ms_21 4(a)
  ("+ … +" stored "++"); 9231_w22_ms_21 3 (ẋ, ẏ stored x, y) and 6(a)
  (vector ~ vector stored with nothing between); 9231_w24_ms_12 6(b) and
  9709_w23_ms_13 8(a) (⩾, ⩽ stored as nothing: "n0").
- **Cause:** Equation-editor output paints these signs as one-bit image masks;
  page text holds nothing for them, and the image evidence gave only a box.
- **Fix:** `mupdf-evidence.js` `maskInk` reads a small mask's ink (parts and a
  column profile) into `ink`; `kernel.js` passes images to the scheme reader;
  `scheme-notation.js` names an arrow, dots, ⩽/⩾ and ∼ by shape and place
  (awaiting the owner's confirmation) and gives them to the band reader as
  elements; `noted` ends a cell's runs with " [not read here: …]" when drawn
  roots, arrows or other pictures outnumber what the runs show.
- **Verification:** 47 schemes rc 0; digits and braces sound; rendered and
  agreeing: 9231_w22_ms_21 p6, p7, p10; 9231_w24_ms_12 p11. Arrow cells
  compared with the pages rendered for scheme_notation 11. Cells still
  carrying the note hold roots on plain rows.

### Mark scheme figures in answer cells: loose labels read as the answer, or an empty cell (scheme_notation 14, scheme_layout 7)

- **Category:** scheme layout; scheme notation.
- **Seen:** 0606_w25_ms_11 1(b) ("Correct curve y 5 0 90 180 270 360 x -5");
  0607_s23_ms_11 12 (a number line: "x –3 –2 … 5") and 22 (a Venn diagram);
  9709_w22_ms_31 2 (an Argand diagram in the guidance cell); 0607_w23_ms_52
  1(d), 3(b) (a completed table pasted as a picture: the cell was empty).
- **Cause:** Nothing told a cell with a figure from a cell of text; the
  figure's labels were the cell's rows, and a figure without print left no
  trace.
- **Fix:** `scheme-layout.js` gives each point its ruled cell per column;
  `scheme-notation.js` `figureIn` finds a picture, a sketch or an axis with
  ticks there (not a small mask's paint, not a table rule drawn in pieces),
  the reader drops the label rows and ends the runs with
  "[figure: not read here]", and the point carries `answer_figure` /
  `guidance_figure`; `library-storage.js` keeps the flags.
- **Verification:** 47 schemes rc 0, plain fields unchanged in all 47; 43
  cells flagged, each read from its diff; the five named cells flagged. Not
  rendered beyond 0607_w23_ms_52 p4 and 0607_s23_ms_11 p4. Labels that carry
  a value (an intercept, an asymptote) are left out with the rest.

### Mark scheme fraction parted between two marks; a table's note row joined to the question above (scheme_layout 8)

- **Category:** scheme layout.
- **Seen:** 9231_s21_ms_12 3(b) ("M1" over "A1 FT" beside one fraction: the
  numerators went to the first mark, the rest to the second); 9709_w23_ms_13
  3(b) (2π/3, 4π/3); 9709_s23_ms_13 10(b) (−x/3); 9231_w19_ms_22 10(ii)
  (dx/dy); 9701_w20_ms_33 1(f)(ii) ("FA 5 is …; FA 6 is …; FA 7 is …",
  printed across the next table under its heading, ended the answer above).
- **Cause:** `markingPoints` gave each printed row to the last mark at or
  above it, row by row; rows before a table's first label always continued
  the previous question.
- **Fix:** rules keep their x-range; a bar with print clear above (baseline
  off the bar, no wider than it) and below is a fraction's, and the rows over,
  under and on it take the bar's level, only where one ruled row holds
  several marks. A first band row with no upright rule between the columns,
  in a table whose other rows have them, becomes a `table_note` diagnostic of
  the next entry.
- **Verification:** 50 schemes rc 0; plain fields changed in five entries,
  the five above, each read from its diff; runs of 9231_s21_ms_12 3(b) agree
  with the page rendered. An underline (9231_w19_ms_22 11B(iii)) and a root's
  bar were tried and are not taken. Not done: an answer cell merged across
  two mark rows still stands on the first point only; a route heading
  ("Alternative 3") is in `alternatives`, not in the runs.

### Mark scheme hyphenated word read as a subtraction; script R absent from the text (scheme_notation 15)

- **Category:** scheme notation; glyph reading (unicode-defaults.js).
- **Seen:** 9702_w23_ms_52 1, 2(d)(i), 2(e) ("y-intercept" stored
  `y-\text{ intercept }`, six formulas); 9709_s23_ms_13 7(b) ("x ∈ ℛ, x = k,
  x ≠ k" stored "x∈,x = k x, ≠ k .").
- **Cause:** The band reader set the hyphen as a minus between a letter and a
  word. Euclid Math One prints its script capitals at private-use codes with
  no reading, so the letter vanished and the row's order with it.
- **Fix:** `scheme-blocks.js` `render`: a hyphen with no white on either side
  between a single letter and a lower-case word of three letters or more is
  the word's (`y\text{-intercept }`). `unicode-defaults.js`: Euclid Math One
  U+F052 is ℛ and U+F0A0 a blank (the two codes seen; awaiting the owner's
  confirmation); the band reader sets ℛ as `\mathcal{R}`.
- **Verification:** 47 schemes rc 0; five cells changed, the ones above;
  9709_s23_ms_13 p11 rendered and agrees (the print is a script R, not a
  double-struck one). The plain guidance of that one entry gains the letter.

### Mark scheme readings found wrong by a second independent check (scheme_notation 16, scheme_layout 9, page_text 35)

- **Category:** scheme notation; scheme layout.
- **Seen:** 9709_w19_ms_61 2(ii) ("1 – P(0) > 0.995" and "0.58ⁿ < 0.005"
  chained as `0.9950.58^{n}`); 9709_w24_ms_32 1 (a formula in a smaller face
  read as scripts of "E.g."; `\mathrm{form}^{n}C_{r}`) and 2(a) (a graph in
  the guidance cell not flagged); 9231_w25_ms_41 1(a) (`'71314'` as primes);
  9701_w25_ms_41 3(c)(ii) ("In2"); 9231_w24_ms_33 6(a) (an answer cell
  across two marks, the second point empty); 0606_s19_ms_13 6(ii) (`30^{o}`
  after written-display.js stopped building the row, main 0b3e1d0);
  9701_w20_ms_33 1(d)(i) (a small figure dash as an exponent's minus).
- **Cause:** The two-statements test asked for "=" on each side; a glyph of
  0.87 of the line's size a fifth of an em off its baseline was a script;
  a word of up to four letters took the script after it as a unit's power;
  quote marks were primes; a curve drawn as many short pieces had no piece
  large enough to be a sketch.
- **Fix:** see versions.js scheme_notation 16 and scheme_layout 9
  (`scheme-blocks.js` level rule, `render`; `scheme-notation.js` `flat`,
  `figureIn`, `rowScripts`, `logs`; `scheme-layout.js` `sharedAnswers`).
- **Verification:** 47 schemes rc 0, digits and braces sound outside figure
  and shared cells; 16 cells changed in the 47, read from the diff; the
  named cells reread; 9709_w24_ms_32 p6, p7 and 9709_w19_ms_61 p6 rendered.
  Not done from that check: 9231_s24_ms_43 6(a), 9231_w25_ms_41 6(a) and
  5(c) (piecewise), 9231_w19_ms_23 8, 9702_m24_ms_52 1, 9701_w25_ms_41 1(d),
  units as italic variables, half-typeset chemistry, a row printed as the
  next table row.

### Mark scheme readings still wrong after the second check: piecewise, drawn signs, units, half-read lines (scheme_notation 17, page_text 35)

- **Category:** scheme notation; page text (font table).
- **Seen:** 9231_w25_ms_41 5(c) (piecewise G(y) as stacked rows) and 6(a)
  (a value over a root); 9702_m24_ms_52 1 D4 and 9709_w24_ms_62 6(b), 6(d)
  (fractions and limits left in loose lines); 9231_s24_ms_43 6(a) ("⩽" of
  Euclid Math Two lost); 9231_w19_ms_23 8 (overbars lost) and 11B(ii)
  (`1⋅6⁵ ⟦e^{-1⋅6}⟧ /5!`); 9701_w25_ms_41 1(d) (flat subscripts, "mol–1");
  0625_s20_ms_43 2(b)(i) (`39m`), 9702_w25_ms_42 9(b) (`(u)`, `0.025601u`);
  0606_m19_ms_22 6(i) (`\text{Ab}^{\text{x}}`); 9231_s25_ms_21 3 (word tails
  in maths).
- **Cause:** the band reader had no reading for one unpaired brace; a
  radical's overbar took the bar of the fraction over it; smaller print after
  an enlarged formula was a script; table rules beside print were a
  determinant's stems; the font's private codes and the Symbol overline piece
  had no reading; subscripts printed on the baseline at a smaller size were
  level; the shared row readers know no unit after a tight number and set
  half a line, leaving the rest as text.
- **Fix:** see versions.js scheme_notation 17 and page_text 35
  (`scheme-blocks.js` cases, `topped`, `lower`, `limit`, unit letters;
  `scheme-notation.js` `rowScripts` pre-pass, `flat`, `unitTail`,
  `displayPieces`; `unicode-defaults.js` Euclid Math Two, awaiting the
  owner's confirmation).
- **Verification:** 47 schemes and 11 of the second check's rc 0, digits and
  braces sound outside figure and shared cells, old fields unchanged; changed
  cells read from the diffs, not rendered, except the pages rendered while
  finding each cause. Not done: 9709_w24_ms_62 p10 "[−1/x]" line and p11 two
  bands; 9231_w25_ms_41 5(c) cases with roots; a nested table in an answer
  cell (9231_w20_ms_31 4(a)); 9231_s25_ms_33 6(b) "sinθtanθ" tail;
  bold matrices read as `\pu{5 A2}` by the shared cell-scripts reader
  (9231_w22_ms_21 6(b), 9231_s25_ms_21 8(d)); 9709_w22_ms_31 8(a) and
  9709_w22_ms_51 2(a) (shared written-display.js, untouched); a row printed
  as the next table row stays in the point above's guidance on its own line.

### Mark scheme readings found wrong by a third independent check: signs noted away from their ink, cells the band reader declined (scheme_notation 18, scheme_layout 10)

- **Category:** scheme notation; scheme layout.
- **Seen:** 0606_w25_ms_23 10(b)(i) ("s = 150 or 5 6" with the root note at
  the end) and 8(a); 0580_w24_ms_22 18(a) and 3 (three answers of a list as
  `2_{\sqrt{3}}4`); 9231_w25_ms_14 4(a), 4(b) (arrows, column vectors in
  pieces) and 1 (a drawn ⩾ lost); 9709_w22_ms_52 7(c) (`\ce{^{5}C}` with its
  subscript on the next line); 9709_w23_ms_42 1 (`v^{2}=u^{2}+2` "as with");
  9231_s22_ms_21 4(a) (ellipsis lost, wholly untypeset); 9231_w19_ms_13 1
  (bars of a mean and two fractions in one path) and 8 (a matrix parted
  between two marks).
- **Cause:** the note for an unread drawn sign stood at the end of the cell;
  a private font's blank codes printed with a drawn arrow or sign were unknown
  glyphs and the band was declined; MT Extra's dots and tilde had no reading
  in the band reader; a path drawing rules on several levels was no rule; the
  cell-scripts reader takes a raised number before C as an isotope; points
  were parted by height through a bracket set in pieces.
- **Fix:** see versions.js scheme_notation 18 and scheme_layout 10
  (`scheme-notation.js` `noted`, `flat`, `banded`, `displayPieces`;
  `scheme-blocks.js` symbols, `line`, `drawnRules`, `letterRuns`;
  `scheme-layout.js` `markingPoints`).
- **Verification:** 107 schemes (the 47, the second check's and the 60 of
  `msm2` and `msm3`) rc 0, digits and braces sound outside figure and shared
  cells. Cells still holding raw bracket pieces 49 → 29, the end note 28 →
  11, of 9856 cells; changed cells read from the diffs; 9231_s22_ms_21 p8,
  p12 and 9231_s21_ms_12 p11 rendered for the MT Extra codes. Not done:
  9702_w23_ms_53 2(e); 9231_w19_ms_13 2 (a k-th derivative); nested tables;
  words inside maths (9709_w22_ms_52 4(a)); mixed notations in one cell;
  the figure flag of 0607_s25_ms_11 6; the remaining declined bands, each
  with its own cause (a full-size glyph off the line, unknown glyphs).

### Mark scheme expressions printed side by side joined into one formula, and six smaller misreadings (scheme_notation 19, scheme_layout 11)

- **Status:** fixed, awaiting review (branch `night-scheme2`).
- **Component:** scheme_notation (scheme-blocks.js, scheme-notation.js),
  scheme_layout.
- **Examples (0-based pages):** 0580 s21 Paper 11 Q16 p4
  "$\frac{11}{8}[-\frac{5}{6}]\frac{3}{8}+\frac{1}{6}$"; 0606 s19 Paper 23
  6(i) p4 "$k(3x-5)^{2}k\neq 9$"; 9231 w20 Paper 43 Q4 p8 (H₀ and H₁ in one);
  9702 s25 Paper 51 Q1 p7 "ff" and "K = …" in pieces; 9231 s25 Paper 42 Q1 p8
  "${\frac{s_{x}}{120}}^{2}$"; 9231 s19 Paper 21 Q8 p12 (x̄ as x); 9702 s24
  Paper 21 6(a) p12 (underlined words as a fraction); 9231 w21 Paper 42 2(a)
  p6 "${}_{P}$"; 0580 w24 Paper 41 10(b)(ii) p10 (root unread); 9709 m24
  Paper 52 6(c) p15 (heading on the cell above); 0606 w22 Paper 11 1(a) p3
  (graph not flagged).
- **Cause:** two formulas were parted only where each had a relation. The
  rest are single tests that were too loose or too strict: any row over the
  bar was a numerator, size alone made a subscript, any level rule was a
  bar, a root's overbar needed the room of a fraction, and a picture had to
  stay inside the column's print.
- **Rule:** see the versions.js comments. The white was measured first, in
  units of the print's size over 152 schemes: factors of one formula reach
  0.66, separate expressions start at 0.69. The split is stored as two
  `latex` runs with a text space between.
- **Checked:** before and after over the 152 schemes (four blind samples
  and the development list); every changed cell read, doubtful ones against
  the page. None found worse. Flagged figures 116 to 119, all three right.
- **Open:** expressions set closer than 0.68 with no other sign of a
  division stay joined (9231 s19 Paper 12 11O(i), "$v_{1}'v_{2}'v_{3}'$").
  9231 s25 Paper 33 Q4, first row "Areas", is still plain text with its
  fractions unread. 9709 s24 Paper 12 8(a)(i): a small drawn triangle is not
  flagged and its corner letters stand loose in the runs.

### Unread ink that refused a row: tall brackets, bracket halves, drawn modulus signs, limits, a fraction part's script (written_layout 87)

- **Status:** fixed, awaiting review (branch `night-r9a`).
- **Category and first failing stage:** display reconstruction
  (written-display.js `fraction`, `straddling`, `withScripts`, `integral`,
  `displayRows`). The unread-ink veto, or a part no rule could place, left
  formulas in pieces ("Find the value of p" / "( )." / "½"); one reading
  was silently wrong ("$(x^{2}-4)(x-2)=k$" for |(x² − 4)(x − 2)| = k).
- **Examples:** Cambridge 0606 w20 Paper 21 Q7(a), PDF p7 (p(½)); 0606 s23
  Paper 11 Q2(a), PDF p4 (p″(½) = 32); 0580 m25 Paper 22 Q23, PDF p20
  ((x²/4)^{3/2}; 16^x × (½)^x = 4^{x+3}); 9702 s22 Paper 33 Q1, PDF p4
  and p6 ((V₂/V₁)d); 9702 s21 Paper 41 Q3(b), PDF p8 (a = −(2k/m)x, the
  brackets in halves); 0606 s21 Paper 13 Q9(b), (c), PDF p11 (modulus
  bars); 9709 s25 Paper 32 Q10(b), PDF p16 (∫ from 0 to 0.5, a sign of
  the text's size); 9231 w25 Paper 23 Q3, PDF p6 ((1 + x²)ⁿ under an
  integral); 0607 s25 Paper 62 Q8(b), PDF p11 (the quadratic formula);
  9709 s20 Paper 22, PDF p5 (a coordinate pair).
- **Rule:** see the versions.js comment for written_layout 87: brackets
  around a fraction's bar are the row's, however they are set; a prime
  opening a line belongs to the letter before it; the heights allowed for
  a power or a fraction exponent on a tall or enlarged closing bracket; a
  drawn modulus sign merged into a line is in the row by its glyph; an
  integral sign takes its height from its limits when its box is a
  letter's; glyphs of a fraction's part are ordered by position when a
  script line stands inside another line's run; ± is an operator; a
  formula hands an unpaired leading or closing bracket back to the
  sentence.
- **Now:** "Find the value of $p(\frac{1}{2})$."; "Given that
  $p''(\frac{1}{2})=32$, show that $a=6$."; "Simplify
  $(\frac{x^{2}}{4})^{\frac{3}{2}}$."; "$a=-(\frac{2k}{m})x$"; "… for
  which $|(x^{2}-4)(x-2)|=k$ has exactly 4 different solutions."; "Find
  the exact value of $\int_{0}^{0.5}x\tan ^{-1}(2x)\,dx$."; "… is
  $x=\frac{-b\pm \sqrt{b^{2}-4ac}}{2a}$."
- **Open:** 9231 w20 Paper 21 and 23 Q1(b), PDF p2 (∫ from 0 to ⅕ of
  e^{−x²}: the display route does not nest a script's script); 9709 w24
  Paper 21 Q3(b), PDF p5 (the integrand's dx is not told from a word);
  0606 s23 Paper 11 Q6(b), PDF p11; 9231 w25 Paper 23 Q8, PDF p16; 9231
  s21 Paper 42 Q3, PDF p6 (piecewise cases); 0606 w20 Paper 21 Q11(b),
  PDF p13; 0606 w20 Paper 23 Q5, PDF p6; 9231 s19 Paper 22 Q11, PDF p22;
  0606 m24 Paper 22 Q10(a), PDF p14; 9231 s25 Paper 12 Q5(b), PDF p10.
  In 9702 s22 Paper 33 the prose after the formula now reads "d ²" where
  it had "d²".

### A printed root sign with its index in its line; a tall sign that maps to no character (page_text 36)

- **Status:** fixed, awaiting review (branch `night-r9a`).
- **Category and first failing stage:** evidence (radicals.js
  `printedSigns`). "Show that q =" / "₃√" / "$2+18\ln 3-q$" lost the
  root; "$a$ = −" / "�" / "$\frac{5}{2-a}.$" read a fraction without
  its root.
- **Examples:** Cambridge 9709 w23 Paper 21 and 23 Q7(b), PDF p11; 9709
  w20 Paper 22 Q7(b), PDF p12.
- **Rule:** a small 3 or 4 in the sign's line, over its crook, makes the
  sign ∛ or ∜ and leaves the line. A glyph that maps to no character,
  alone on its line, with a thin rule running right from its top, is a
  root sign over what stands under the rule (`radicandOf`, with one-pixel
  images as fraction bars).
- **Now:** "Show that $q=\sqrt[3]{2+18\ln 3-q}$.";
  "$a=-\sqrt{\frac{5}{2-a}}.$"
- **Open:** 9709 w19 Paper 23 Q5(i), PDF p6 (a cube root over a bracket
  with no rule) and Q4(iii), PDF p5 (p(e^{√y})).

### A lone raised sign before a loose exponent fraction; a case's number in a fraction; bars over letters (written_notation 70)

- **Status:** fixed, awaiting review (branch `night-r9a`); the mean-bar
  part is not verified on a page.
- **Category and first failing stage:** inline rows (written-math.js
  `looseFragments`, `stackedNumericFractions`, `meanBars`).
- **Examples:** Cambridge 9709 s25 Paper 32 Q2(a), PDF p4
  ("$(6-x)(1-2x)^{-}$" with "3" and "2" loose); 9231 s21 Paper 42 Q3, PDF
  p6 ("$\frac{01}{81}$": the 0 of the case above read into ¹⁄₈₁).
- **Rule:** a loose small fraction right after a "⁻" or "⁺" written
  alone as the row's script is that sign's exponent, and the sign leaves
  the row. A number 1.2 times the size of a small numerator and half its
  own size or more above it is not in the fraction. A mean's bar may be a
  path of any kind (by its box); a short level rule or image over a
  letter of a display row that no reading took stops the row.
- **Now:** "Expand $(6-x)(1-2x)^{-\frac{3}{2}}$ in ascending powers of
  $x$, …"; "$\frac{1}{81}$".
- **Open:** Σ(x − x̄)² with a drawn bar in a 2016 paper, reported from a
  private check, has no example in the corpus, held-out or development
  sets; the two changes above are untested against it.

### Round of 2026-12-25 (branch `night-r9a`): runs for the three entries above

- **Method:** the second-opinion check's flags on 80 unseen papers (main
  7be97eb) were rendered and marked real or noise; the real ones were
  clustered by why the row was declined and the clusters fixed by
  frequency, reading the unread ink rather than refusing the row.
- **Checked:** a sample of each cause against its rendered page. Runs
  r9a-6 / held-r9a-6 / dev-r9a-6 against r9a-base / held-r9a-base /
  dev-r9a-base (main 7be97eb); every changed line read.
  - Corpus, 5 of 77 papers change, all for the better (0580 s25 Paper 22
    p14 "$4^{-\frac{5}{2}}$ ."; 9231 w21 Paper 11 p13
    "$4|4x+5|>5|4-4x^{2}|$"). Golden: 627/627.
  - Held-out, 2 of 48 papers change, for the better. The three French IB
    papers fail as before.
  - Dev, 40 of 320 papers change (17 of the 80 unseen). Fragments inside
    another line's band: 245 to 214.

### A script's own script, an integrand in a font that names no italic, cases after "= {", brackets with their font's box, factorials (written_layout 88)

- **Status:** fixed, awaiting review (branch `night-r9b`).
- **Component:** written_layout (written-display.js withScripts,
  expression, algebraAt, cases, glyphPiece, displayRows).
- **Examples:** 9231 w20 Paper 21 p2 (and Paper 23) "∫" / "$\mathrm{e}^{-x^{2}}$ d$x$"
  in pieces with its limits loose; 9709 w24 Paper 21 p5 "∫" /
  "$(f(x)+\sin x)$dx." (also 9709 s19 Paper 22 p5, s22 Paper 13 p16, m23
  Paper 32 p19, w22 Paper 32 p17, w23 Papers 21/23 p9, 0606 w24 Paper 21
  p4); 9231 s21 Paper 42 p6, 9709 s25 Paper 62 p10 and Paper 63 p7, a
  function by cases in pieces; 0606 w19 Paper 12 p9, silently
  "$1+\mathrm{e}^{x^{2}}(x+5)$" with "(" and ")" as blocks of their own;
  0606 s22 Paper 21 p7 "${}^{n}C_{3}$ +" / "$C_{2}=…$" with an "n" loose;
  9231 w13 Paper 12 p2 (corpus), a figure cut from the formula at "(n − 3)!";
  9702 s22 Paper 33 p4 "d ²".
- **Cause:** a script smaller again than the script it follows stood more
  than 0.7 em over the row and was refused; a raised letter after "+" was
  taken as the sign's script; a merged font flags no italic, so "x)dx" was
  a word and the integral had no differential; the brace of "= {" shared
  its line with the relation, which was looked for only in other lines; a
  bracket whose glyph box is its font's (2.7 em) was taken for a stack's;
  "!" was no character of an expression; a small space before a script
  was written as a word space.
- **Rule:** see the versions.js comment for written_layout 88. A round
  pair around two rows stays a one-column matrix unless it stands right
  before the italic letter it multiplies or in a row of factorials: a
  column vector is laid out the same way.
- **Now:** "$\int_{0}^{\frac{1}{5}}\mathrm{e}^{-x^{2}}\,dx$";
  "$\int_{0}^{\frac{1}{2}\pi}(f(x)+\sin x)\,dx$";
  "$F(x)=\begin{cases}0 & x<0, \\ \frac{1}{81}x^{2} & 0\leqslant x\leqslant 9, \\ 1 & x>9.\end{cases}$";
  "$y=(1+\mathrm{e}^{x^{2}})(x+5)$"; "${}^{n}C_{3}+{}^{n}C_{2}=\frac{1}{6}(n^{3}-n)$";
  "$\frac{d^{n}y}{dx^{n}}=(-1)^{n-1}\frac{2(n-3)!}{(1+x)^{n-2}}.$".
- **Open:** a case fraction with a letter inside an exponent
  ($a^{\frac{n}{2}-4}$, 0606 m24 Paper 22 p14); a fraction over a fraction
  in tall brackets (0606 s23 Paper 11 p11); tall brackets of an extension
  font whose box is not their ink (9709 m23 Paper 32 p7, "(0, 3 − 1/e⁴)");
  a script set at 88% of the text's size (0580 w21 Paper 12 p7, $7^{y}$);
  ")ⁿ(" read by the written-script pass as a span of its own (0606 s22
  Paper 21 p5 (ii)); an exponent that is a whole bracketed expression,
  reported from a private check, has no example in the three sets.

### A loose letter power on a closing bracket; a stacked exponent on a short run (written_notation 71)

- **Status:** fixed, awaiting review (branch `night-r9b`).
- **Component:** written_notation (written-math.js looseFragments).
- **Examples:** 0606 s22 Paper 21 p5 "$n$" / "… the expansion of $(1+4x)$ .";
  9231 w23 Paper 12 p7 (corpus) and 9231 w25 Papers 11/13 p9, "The sum
  $(3\alpha+1)$" / "+ (3β + 1)" with each "n" a block; 0606 s21 Paper 21
  p7 "$y$ = e" / "2" / "+ x cos 2x, where …"; 0606 m22 Paper 12 p13.
- **Cause:** a letter script was placed only on a letter or number, not
  on a closing bracket; a stacked exponent was offered only to long rows,
  and a row that took a piece went on only with a run within 0.1 em of
  its baseline.
- **Rule:** see the versions.js comment for written_notation 71. No words,
  commas or colons inside the bracket.
- **Now:** "$(1+4x)^{n}$"; "The sum $(3\alpha+1)^{n}$ + $(3\beta+1)^{n}$ +
  $(3\gamma+1)^{n}$ is denoted by $S_{n}$."; "$y=\mathrm{e}^{\frac{x}{2}}+x\cos 2x$,
  where $x$ is in radians."; "$x^{\frac{1}{2}}$".

### Round of 2026-12-25 (branch `night-r9b`): runs for the two entries above

- **Checked:** a sample of each cause against its rendered page. Runs
  r9b-3 / held-r9b-3 / dev-r9b-3 against int-9a / held-int9a / dev-r9a-7
  (main 53cded6); every changed line read.
  - Corpus, 2 of 77 papers change, for the better. Golden: 627/627.
  - Held-out, 1 of 48 papers changes, for the better (9231 w12 Paper 12
    p2, "$I_{n}=\frac{n!}{2^{n+1}}$"). The three French IB papers fail as
    before.
  - Dev, 27 of 320 papers change (8 of the 80 unseen), none for the
    worse. Fragments inside another line's band: 214 to 177.
  - Second opinion on the 8 changed unseen papers: 21 flags to 14, none new.

### Fractions refused by a neighbour, a gap or one digit; exponents that hold a fraction; tables' fractions and signs (written_layout 89)

- **Status:** fixed, awaiting review (branch `night-r9c`).
- **Component:** written_layout (written-display.js fraction, displayRows,
  reach, expression, cases, runs; written-tables.js placeTables, mixedSizes).
- **Examples:** 0580 w25 Paper 43 p8, silently "$5x-2$" / "$10-x$" / "$y+11$" / "3";
  0606 w24 Paper 12 p2 and s25 Paper 23 p8, the second number of a point in
  pieces; 9701 s23 Paper 53 p1, K_pc as three lines; 9702 m20 Paper 52 p1
  "$E=\alpha BNx$" / "√" and p4 "$e$" / "–" / "($\frac{t}{RC}$)"; 9702 s25 Paper 38
  p5 "$g$ = _πai²."; 9702 m19 Paper 42 p7 "Aρg" / "a = –  M x"; 9709 s19 Paper 71
  p6 and s23 Paper 61 p4, 9231 s25 Paper 44 p5, functions by cases in
  pieces; 9231 s20 Paper 33 p11 and w20 Paper 32 p1 "√⁴ga" / "3" (labels);
  0606 w25 Paper 13 p3 cells "π\n6"; 0607 s25 Paper 51 p2, s24 Papers 53/61
  and m23 Paper 52, cells "2 # 3".
- **Cause:** a fraction's part was measured with the spaces after it, and
  one alone on its row needed two glyphs in both parts; a numeric fraction
  counted as maths only beside a sign or an italic letter; the bracket a
  formula gave back to the prose was written only after the last formula;
  a row was reached over 0.8 em at most, and "K_pc =" stands 1.2 em off its
  ratio; a concentration's brackets took no state in round brackets; three
  letters were a word whatever their case; tall brackets carried no text;
  a table cell counted as Latin only with an ASCII letter, and a × set a
  sixth smaller made the cell one of mixed sizes, which kept the
  detector's undecoded "#".
- **Rule:** see the versions.js comments for written_layout 89 and glyphs 33
  (four bracket outlines, awaiting the owner's confirmation). An exponent
  that holds a fraction is read only when every glyph of it is script-sized,
  its base is in no other term and its brackets balance; a root's label is
  left alone when the ink under its bar runs on into another piece.
- **Now:** "$\frac{5x-2}{3}$"; "($\frac{\pi}{9}$, $\frac{1}{2}$). The curve has a period of
  $\frac{2\pi}{3}$."; "$E=\alpha BNx\sqrt{\frac{k}{m}}$"; "$I=\frac{E}{R}e^{-(\frac{t}{RC})}$";
  "$a=-(\frac{A\rho g}{M})x$"; cells "$\frac{\pi}{6}$" and "2 × 3".
- **Open:** 9231 s20 Paper 33 p11: with its label read, the velocity arrow
  under it is 3 pt of ink alone and falls under the 8 pt least height of a
  figure (written-artwork.js), so it is no longer shown.

### Exponents in blocks beside their base; scripts lost to a glyph or control character that prints nothing (written_notation 72, page_text 37)

- **Status:** fixed, awaiting review (branch `night-r9c`).
- **Component:** written_notation (written-math.js caseFractions, inkPlaces,
  inlineRows, looseFragments, rowQuantities; scripts.js); page_text
  (page-text.js singleSpaces).
- **Examples:** 0580 w21 Paper 31 p2 "-$\frac{1}{2}$" / "16"; 0580 w19 Paper 22 p8;
  9231 s19 Paper 12 p9 "$x = y$" / "1" / "3 to show"; 9709 s22 Paper 13 p11;
  9231 w25 Paper 14 p10 "M⁻1"; 9231 s21 Paper 23 p7 "kxe⁻x"; 0606 s24 Paper 13
  p5 "e²y"; 9231 w22 Paper 32 p5 and 9709 w25 Paper 42 p4 "$\pu{m s1}$" with a
  loose "⁻"; 9709 w20 Paper 32 p10, tan⁻¹ and its brackets in five lines;
  9701 w20 Paper 51 p2 "20 cm3", "Fe2+" on the lines "step 2" and "step 3";
  9702 s23 Paper 52 p7 "10 ⁻²³".
- **Cause:** a fraction already read was offered as no exponent when it was
  a block of its own or its base ended a formula; an unmapped glyph over a
  digit made the digit half of a stack; a row joined from interleaved lines
  no longer matched its glyphs in order; a sign alone was no piece; tall
  brackets were told by their box, which an extension font leaves at one em;
  InDesign's "indent to here" (U+0007, no width) is in the line but not in
  the text, so no script of the line was placed; only digits, not signs,
  took back the thin space before a power.
- **Rule:** see the versions.js comments for written_notation 72 and
  page_text 37. A bracket with a letter or digit beside it on its own
  baseline is an ordinary one and stays in that row.
- **Now:** "$16^{-\frac{1}{2}}$"; "$x = y^{\frac{1}{3}}$"; "M⁻¹"; "$y=kx\mathrm{e}^{-x}$";
  "$v$ m s⁻¹"; "tan⁻¹($\frac{4}{3}$) = tan⁻¹($\frac{1}{7}$) + $\frac{1}{4}\pi$."; "$\pu{20 cm3}$", "$\ce{Fe^{2+}}$".

### Round of 2026-12-25 (branch `night-r9c`): runs for the two entries above

- **Checked:** the changed lines against the baseline, the doubtful ones
  against their rendered page. Runs r9c-4 / held-r9c-4 / dev-r9c-4 against
  int-9b / held-int9b / dev-r9c-base (main 0a4e7a1).
  - Corpus, 6 of 77 papers change. Golden: 627/627. 9231 w13 Paper 12 p3 and
    s19 Paper 21 p21 stay in pieces, in another order.
  - Held-out, 3 of 48 papers change, for the better. The three French IB
    papers fail as before.
  - Dev, 64 of 400 papers change (21 of the 80 of the last blind sample,
    which this round was fitted to), and cells in five papers. Fragments
    inside another line's band: 227 to 193.
  - Mark schemes: 30 (the third check's sample), none changes.
  - Second opinion on 19 of the 20 faulty papers of the blind sample
    (the twentieth's output is unchanged): 74 flags to 62; the five new
    ones are the reader's or its crop's.
  - Still open from the sample: 9702 m20 Paper 52 p6, the axis title prints a
    capital I in "In (I / μA)"; 9231 s19 Paper 12 p22, a sentence of the OR
    alternative under EITHER, and p2 a fraction with case fractions in its
    numerator ("4 sin(n −¹) sin 1"); 0580 s19 Paper 33 p1, two list values on
    one line; 9709 m22 Paper 12 p6, "for x ∈ ℝ" before its function.

### Listening papers headed "Question 3" with picture options: no questions found (mcq_layout 39)

- **Status:** fixed, awaiting review (branch `listening-mcq`).
- **Component:** mcq_layout (mcq-labelled.js, mcq-boundaries.js, mcq-layout.js,
  mcq-sections.js, kernel.js); records.js stores the printed marks and the
  shared option lists.
- **Scope:** English listening, Paper 2 from 2024 (0510, 0511, 0991, 0993): 36
  papers that failed with "No multiple-choice questions found.", and any MCQ
  paper whose questions are headed "Question N".
- **Examples:** 0510 w25 Paper 21 (SHA-256
  `fd0772d00d8e9c9c27bdc6f26c4f75f6ba1c15191c822edc5694431df7c470ed`), 0510 w25
  Paper 22 (`40116ba92931ece377d42a779ae467a2344c9b150776527aafe54fa1ac0baed6`),
  0510 w24 Paper 21, 0510 m24 Paper 22.
- **Cause:** a question began only at a bare number at the margin, and every
  question had to have four options, A to D. These papers print "Question 3",
  three options with tick boxes from Q9, options that are framed pictures
  (Q1–8), and one list A to H for Q27–32.
- **Rule:** headings "Question N" at the margin, in sequence, are the markers
  when they outnumber the bare numbers; a question's labels are the ones
  printed; tick boxes, "[1]" and totals are answer furniture ("[1]" gives the
  mark); a framed picture beside a label is that option's, with all that is
  drawn in or over its frame; bold prose above a question, a section's
  picture and a list of options belong to every question they head.
- **Now:** all 36 papers import on an empty in-memory library with 40
  questions each (26 of three options, 8 of four, 6 of eight), 40 marks,
  every picture stored, and five "Exercise" sections.
- **Unchanged:** output identical to main on eight MCQ papers (0653 w24 11,
  0625 w15 13 and w03 1, 9702 s23 12, 9701 w23 13, 0455 m24 12, 8780 w11 1,
  IB Physics Nov 2010 SP1).
- **Open:** the tick in some instructions reads "(3)" for "(✓)" (ITC Zapf
  Dingbats mapped to "3"; needs a `glyphs` change, best taken with the next
  one). Words printed inside an option's picture ("3:00pm") are not text.
  The pictures were checked by their boxes against the page, not by viewing
  the stored SVG, and the PDF.js provider was not checked.
- **Mark schemes:** checked after the fix for all 36 papers (14 exams, the
  0511, 0991 and 0993 papers being copies of 0510 ones), on an empty
  in-memory library: 40 of 40 answers link to their question in each, every
  letter is one of that question's options, the marks agree, and each key
  is the one read straight from the scheme's printed rows. That a letter
  carries the right picture (Q1–8) is known from the boxes only.

### Right-to-left papers of lettered choices without question numbers: no questions found (written_layout 90)

- **Status:** fixed, awaiting review (branch `listening-mcq`).
- **Component:** written_layout (written-layout.js, kernel.js).
- **Scope:** Arabic writing, 0508 Paper 2, 2020–2025: 12 papers that failed
  with "No written questions found."; labels with a space inside the bracket
  on any right-to-left page.
- **Examples:** 0508 s23 Paper 2 (SHA-256
  `b84368026ff68ddeba1dd5641998330264d4bd0bdcfec741cae0030ddd4fccf7`), 0508 w25
  Paper 2 (`b013bc7fb84a0a7cfeef9de523e1f5877391983ec594599059e21720f962c730`),
  0508 w20 Paper 2; 8680 w16 Paper 21 Q5 and 9680 w24 Paper 42 Q3–6 (labels).
- **Cause:** nothing on the page is a question number: "القسم 1" heads four
  choices (a) to (d) with "أو:" between them. The labels' brackets are runs
  of their own, so a label reads "(a (" or "(a )" and matched no part.
- **Rule:** a section heading over an "(a)", or an "أو:" between two choices,
  says the page holds lettered choices; each section is then one question,
  opened at its (a). Parts of one question have neither (0508 Paper 1). A
  line at the labels' edge set clear of the last choice is the question's. A
  picture or table across two or more choices is left out, with a diagnostic.
- **Now:** all 12 papers import on an empty in-memory library with two
  questions, choices (a) to (d) with their text, and 25 marks each. 8680 w16
  Paper 21 Q5(a) and 9680 w24 Paper 42 Q3–6 have the parts they had lost.
- **Unchanged:** of 47 papers compared with main (32 Cambridge right-to-left,
  4 IB Arabic, the rest left to right or MCQ), only those two
  change.
- **Open:** where headings are printed as a picture over the page (most of
  2020–2022, w23, s24, w24, w25) their words are not read: w25 has no "القسم 1", its
  page instructions stand in question 1 and one picture remains there. w24
  and both 2025 papers keep some unread glyphs ("الذ�"); "وإايجابيات" has a
  doubled alef. Dots inside a quotation are read as an answer space (w23 and
  w25 Q2(c)).

### A maths font's symbol shown as its code's letter; now unread, with its shape (glyphs 34, written_notation 73, maths_second_opinion 3)

- **Status:** fixed, awaiting review (branch `night-symbol`).
- **Component:** glyphs (unread-symbols.js, mupdf-evidence.js identifyGlyphs);
  written_notation (inline-math.js, written-display.js take it as a term);
  table cells (tables.js); the second opinion.
- **Examples:** 9231 w25 Paper 41 Q7 (PDF p11) "X₁ + X₂ + X₃ + ⋯ + X₁₀" read
  "+g+", and p3 "χ²-test" read "|"; 9231 w24 Paper 33 Q6 (PDF pp10-11) ω read
  "~"; 0607 m21 Paper 32 p12 "5 ∉" read "5 g", a quantity; 9702 s19 Paper 41 p8
  density ρ read "t"; 0580 s25 Paper 43 p17 "0 < d" read "0 1 d"; 9709 s24 Paper 62 p3 "Σx = 610" read "Rx = 610"; 9693
  w25 Paper 23 p15, a table heading's tall brackets read "`" and "j".
- **Cause:** a glyph whose outline is not in `glyph-outlines.js` kept its
  code's character, though MathMagic's codes are private.
- **Rule:** see "Unread symbols" in `schema/extraction-versioning.md`. A glyph
  is unread only when its drawing is unlike its code's character in all nine
  built-in faces, and in the merged `AllAndNone` font only beside a reviewed
  maths symbol: without that, handwriting (0697 s25 Paper 23), slab and small
  capitals (0525 w24/w25 Paper 22), Arabic figures (0508), clock figures (0973
  w24 Paper 61) and mirrored brackets were taken for symbols.
- **Now:** U+FFFD with the outline, drawn in its place wherever the text or
  formula is shown.
- **Checked:** every flagged shape against its drawing, 65 shapes and 207
  characters in 61 of 1,725 papers and schemes (2019-2025 maths and science
  papers with these fonts, and 702 of all subjects from w24 to w25): all are
  symbols, none the letter of its code.
  Every changed line of those 61 papers was read against main (f482a98).
  Corpus and held-out: no paper changes; golden 627/627. Dev: 4 of 400, the
  80 of measure10: 5, all for the better. Mark schemes: none of 59 changes.
- **Worse:** 0607 w25 Paper 32 p11 "5000 × [1 + 8/100]", one wrong line
  before, is now in pieces; 0607 m24 Paper 42 p12's tall brackets stand on
  lines of their own; 0607 w23 Papers 12/13 p5 lose the space in "= {x".
  Reviewed outlines for those brackets would mend the first two.
- **Open:** a symbol that resembles its code's letter keeps the letter ("a"
  for α, "R" for ℝ, "%" for ℰ, "Q" for ∅), as does one `AllAndNone` also
  prints on the page inside a word or a longer number, fonts of other families and fonts whose outlines
  cannot be read. MathMagic's under-bracket (0607 w19 Papers 51-53 and 61 p4)
  and the pieces of its integral signs are shown piece by piece.

### Shapes of fonts whose codes do not say what is drawn (glyphs 35)

- **Status:** fixed, awaiting the owner's confirmation of the shapes (branch
  `night-r9d`).
- **Component:** glyphs (glyph-outlines.js, unicode-defaults.js); radicals.js,
  written-display.js, inline-math.js for two of the new characters.
- **Examples:** 0580 m25 Paper 42 p10 "1.2 < h # 1.5" (≤); 9709 m24 Paper 62
  p6 "X + N(…)" (~) and "standard deviation v" (σ); 9709 s24 Paper 62 p3
  "Rx = 610" (Σ); 9702 s19 Paper 41 p8 "density t" (ρ); 9231 w24 Paper 33 p10
  "~" (ω); 9231 w25 Paper 43 p3 "|²-test" (χ); 0607 m21 Paper 32 p12 "5 g"
  (∉); 0607 s24 Paper 51 p3 "1 + 2 + 3 + g + 28" (⋯); 9702 s24 Paper 35 p4
  "10 cm < x < 40 cm" (⩽); 9709 w25 Paper 51 p3 "X ! 2" (≠). Schemes: raw
  private-use codes for …, ⋯, ⋮, ⋅, ∼, ∓, ℝ, ⩾ (MathType's MT Extra, Euclid),
  "æçè" for bracket pieces (9231 w21 Paper 42), "�" for Cambria Math letters.
- **Cause:** each merged or custom font numbers its glyphs as it likes, and a
  shape without an entry passes its code on.
- **Rule:** a sweep of the 3,807 papers and schemes since 2019 of 0580, 0606,
  0607, 0625, 9231, 9701, 9702 and 9709 listed every outline of such fonts:
  2,802, of which 894 needed a look and 273 are added, each read on a rendered
  page (163 of them letters and signs drawn without any text, blankOutlines).
  An extension font's √ now maps, and is still read by its rule where its
  radicand has two rows; ⋯ stands in a formula as … does.
- **Now:** "1.2 < h ≤ 1.5"; "X ~ N(…)"; "$\Sigma x=610$"; "$z^{4}=8-8i\sqrt{3}$";
  "$\int_{\frac{1}{2}}^{\frac{\sqrt{3}}{2}}x\tan ^{-1}(2x)\,dx$" (9709 s24 Paper 31 p16).
- **Open:** 18 shapes are not identified or are only part of a sign: MT
  Extra's arrow head and shaft over vectors (85 schemes; the scheme reader
  joins them by their codes), the bar of a mean, a printed under-bracket (four
  0607 papers), raised answer dots in an exponent (0607 s22 Paper 61 p11), the
  foot of ↦. A dot over a letter reads after it ("x˙"). √(2a/g) without a bar
  over its radicand (9231 w19 Paper 23 p11) stays in pieces.

### Fractions, roots and scripts refused by size, overhang or order; table cells and small ink (written_layout 91, page_text 38)

- **Status:** fixed, awaiting review (branch `night-r9d`).
- **Component:** written_layout (written-display.js, written-math.js meanBars,
  geometry.js gridRuleTest, written-tables.js, inline-math.js cellScripts,
  written-artwork.js); page_text (radicals.js, page-text.js singleSpaces).
- **Examples:** 0580 w21 Paper 21 p2 "-0.2 +³ √0.729"; 9702 s23 Paper 53 p2
  "AH sinθ" / "2d/t² = –" / "KA/(A+B)" and p5 "ln (V₀) = – T" / "CR"; 9702 w22
  Paper 31 p8 "R = √(¹ – pl₂²)"; 9701 m20 Paper 22 p3 "p_C l₂"; 9701 w21 Paper
  22 p3 "p_H I(g)"; 9231 s20 Papers 21/22 "z³₁ᵏ"; 0625 s25 Paper 62 p14, rate
  of cooling in words; 9231 s19 Paper 12 p3 "4 sin(n −¹) sin 1"; 0607 w24 Paper
  31 p4, stem-and-leaf rows read as fractions "2/3", "4/5"; 0580 s25 Paper 42
  p4, label A with a mean bar; 9702 s22 Paper 41, cells "1n\n0"; 0580 m23
  Paper 32, cell "71\n2" (7½) and an empty heading; 9231 s20 Paper 33 p12, an
  arrow missing from its figure; 0606 s20 Paper 22 "$\frac{\pi}{4}$ +,h where".
  An integral sign in three pieces: 0606 s24 Paper 11 p8, 0606 w24 Paper 12
  p8, 9709 w24 Paper 33 p15.
- **Cause:** one gate each: a root's index was looked for alone on its line;
  a part might overhang its bar by 0.2 em, and an italic letter's box does by
  more; brackets of 1.9 times the row were over the 1.8 allowed, and set the
  size and baseline of a root over them; a statement to complete held one
  fraction only; scripts printed low and high in turn were one kind too many;
  a word equation was no formula; an extension font's bracket has a box of
  one em whatever it draws; a frame's row rules had to touch its upright; a
  dash of a larger shape was a mean's bar; nuclides with both numbers were an
  unsure run of scripts; ink under 8 pt high is no figure of its own.
- **Rule:** see the versions.js comments for written_layout 91 and
  page_text 38. A figure's flat arrow needs a filled head and stands within
  30 pt over or under the figure.
- **Now:** "$\frac{4.87-2.7}{-0.2+\sqrt[3]{0.729}}$"; "$\frac{2d}{t^{2}}=-\frac{AH\sin \theta}{(A+B)}-\frac{KA}{(A+B)}$";
  "$\ln (\frac{V}{V_{0}})=-\frac{T}{CR}$"; "$R=\sqrt{(1-\frac{p^{2}}{l^{2}})}$";
  "$K_{\mathrm{p}}=\frac{p_{\mathrm{O}_{2}}}{p_{\mathrm{Cl}_{2}}^{2}}$"; "$z_{1}^{3k}$";
  "$\frac{\text{decrease in temperature}}{\text{time taken}}$"; cells "$\ce{^{1}_{0}n}$",
  "$7\frac{1}{2}$".
  "Find $\int_{2}^{4}(\frac{2}{2x-3}-\frac{3}{(3x-5)^{2}})\,dx$, giving your answer in exact form."
- **Open:** a unit in a fraction's part is written as letters
  ("$\frac{V}{8.0V}$", 9702 w23 Paper 42 p15).

### A script's sign spaced from its digit; a number under a root taken with the unit (written_notation 74, mcq_notation 45)

- **Status:** fixed, awaiting review (branch `night-r9d`).
- **Component:** written_notation, mcq_notation (scripts.js markedScriptText;
  quantities.js quantitySpans).
- **Examples:** 9702 s23 Paper 53 p5 "10⁻ $\pu{4 F}$"; 9231 w23 Paper 32 p12
  "40√$\pu{2 m s-1}$"; 9231 s21 Paper 33 p3; 0607 s23 Paper 43 p18.
- **Cause:** a hair space inside "⁻⁴" made the line's characters outnumber the
  text read, so none of its scripts was placed; a unit took the number before
  it, whatever stood before that.
- **Now:** "$C$ / $\pu{10^{-4} F}$"; "40√2$\pu{m s-1}$".

### Round of 2026-12-25 (branch `night-r9d`): runs for the three entries above

- **Checked:** the changed lines against main 87d2de5 or its base, the
  doubtful ones against their rendered page. Runs with suffix r9d-6.
  - Corpus (78): no paper changes. Golden: 627/627.
  - Held-out (49): two change, 9231 w13 Paper 23 p5 (a root sign) and a
    nuclide cell of 0654 s20 Paper 41.
  - Dev (400): 17 change, and cells in two more, none for the worse.
  - The blind sample of round 10 (80), which this round was fitted to: 17
    change.
  - The 67 question papers found with the new shapes: 46 change. Of the 61
    papers `night-symbol` flagged, 53 change; lines with an unread symbol fall
    from 172 to 20. The three papers its entry lists as worse are mended.
  - Mark schemes: 23 of 149 change (…, ⋯, ℝ, ⩾, →, pieces of brackets), and
    32 of the 49 found with the new shapes.
  - Second opinion on the 12 faulty papers of the sample: 34 flags to 15; the
    three new ones are the reader's.
- **Still open:** 0580 w23 Paper 31 Q1(c) and (e), lines in pieces;
  9231 w19 Paper 23 p11, √(2a/g) without a bar; the dot of ẋ after its letter
  in schemes; shapes without a sure reading: a full stop in 0580 s23 Paper 22
  pp8-9, a power in 0607 s22 Paper 61 p11, MathMagic's under-bracket (0607
  w19 Papers 51-53 and 61 p4), tall brackets in 9693 w25 Paper 23, a tick in
  9702 w25 Paper 22 p4 and modulus bars in 9709 s25 Paper 35 p7.

### Equation of displayed formulae cut off after its first structure (mcq_layout 41)

- **Status:** fixed, awaiting review (branch `arrowheads`).
- **Component:** mcq_layout (mcq-graphics.js displayedEquations).
- **Example:** 0971 w25 Paper 22 Q14 (PDF page 6), N₂H₄ + O=O → N≡N + 2H–O–H:
  the figure held N₂H₄ only; the other letters were loose text and their bonds
  were lost.
- **Cause:** artwork is grouped by its strokes. The bonds after the first "+"
  are flat, too short to be a figure and too far from the first structure.
- **Now:** a stem drawing grows along its row over element letters, signs, bonds
  and other drawings next to each other, when they hold a "+" or an arrow. All
  of them are labels and strokes of the one figure.
- **Checked:** 50 multiple-choice papers of 2024 and 2025 (0971, 0973, 0654,
  0653, 0625, 0970, 0972), old engine against new: only this question changes.
- **Still open:** an equation whose bonds are all flat makes no figure yet.
- **Written papers (written_artwork 21, mcq_layout 42):** 0971 w22 Paper 42 Q5
  (PDF page 11), C₂H₆ + Cl₂ → C₂H₅Cl + HCl, was a figure each side of its typed
  arrow, 67 pt apart where strokes join within 20 pt. Both engines now grow a
  drawing along its row by the same rule (molecule.js equationRow); a written
  figure only across an arrow. **Checked:** 50 written papers of 2022 to 2026
  (0971, 0973, 0654, 0653, 9701) unchanged; the 50 multiple-choice papers above
  unchanged; of 157 diagrams in 47 papers, only this one.

### Integrals, sums, tall fractions, roots without a bar and a matrix of roots left in pieces (written_layout 92)

- **Status:** fixed, awaiting review (branch `night-r10a`). The owner
  confirmed each formula against its page.
- **Component:** written_layout (written-display.js).
- **Examples:** 0606 s20 Paper 22 Q7, PDF p7 (two integrals); 9231 s20 Papers
  21 and 22 Q6, PDF p10; 9709 s19 Papers 22 and 23 Q4, PDF p5; 9709 s25 Paper
  21 Q7, PDF p13; 9709 w25 Paper 35 Q7, PDF p8; 9231 s21 Paper 11 Q2, PDF p5
  (two sums); 9709 s19 Paper 11 Q11, PDF p20 (twice); 9702 s23 Paper 22 Q1,
  PDF p3; 0580 s22 Paper 11 Q22, PDF p10; 0625 m20 Paper 52 Q3, PDF p9; 0580
  w21 Paper 21 Q22, PDF p12; 9231 s23 Paper 23 Q7, PDF p12; 9231 w22 Paper 11
  Q5, PDF p8; 0606 s21 Paper 23 Q3, PDF p4.
- **Cause:** one gate each. An integral sign took its row from loose text
  beside it, never from a built fraction; "dx." drawn as "d", ".", "x" was
  read in that order; the "=" of a sum's r = 1 shared a line with the bracket
  of its term, and an answer line's dots, centred under the sum, were taken
  for a limit; the n of an exponent −½n on a tall bracket stood too high and
  too far from it; a root sign without a bar had no radicand but digits; a
  root over a row was read only when its sign was alone on its line and the
  row had no scripts; a bar 0.9 em longer than its parts was no fraction's; a
  denominator x^{8/3} stood 1.43 em under its bar (1.4 allowed), and the 3 of
  its exponent stood too near the baseline to count as raised; the printed "/"
  between 1/I and 1/A shared a line with the I; square brackets around an
  equation in words stopped its row; the tall ")" closing d/dx(…) opened the
  line ", or otherwise"; a matrix of ½√2 took its size from the digits of ½.
- **Rule:** see the versions.js comment for written_layout 92. A root sign
  without a bar covers the brackets set against it and nothing more. A line
  of words keeps the order its glyphs are drawn in.
- **Now:** "$\int_{0}^{4}\frac{10}{5x+2}\,dx$,"; "$I_{n}=\int_{0}^{\frac{1}{2}}(1-x^{2})^{-\frac{1}{2}n}\,dx$";
  "$\int_{2}^{8}\sqrt{(\ln (1+x))}\,dx$"; "$\int_{-\frac{1}{3}\pi}^{\frac{1}{3}\pi}\sqrt{\sin ^{2}t+4\cos ^{2}(\frac{1}{2}t)\cos t}\,dt$";
  "$\sum_{r=1}^{n}\frac{1-r-r^{2}}{(r^{2}+2r+2)(r^{2}+1)}$"; "$y=\frac{3}{\sqrt{(1+4x)}}$";
  "[Population density = $\frac{\text{population}}{\text{area}\,(\pu{km2})}$]"; "$\frac{1}{I}/\frac{1}{A}$";
  "$\frac{x^{\frac{2}{3}}}{x^{\frac{8}{3}}}$"; "$\frac{d}{dx}(x(1+x^{2})^{\frac{1}{2}n})$";
  "$\mathbf{M}=\begin{pmatrix}\frac{1}{2}\sqrt{2} & -\frac{1}{2}\sqrt{2} \\ \frac{1}{2}\sqrt{2} & \frac{1}{2}\sqrt{2}\end{pmatrix}\begin{pmatrix}1 & k \\ 0 & 1\end{pmatrix}$".
- **Checked:** each of the 17 formulas against its rendered crop and the
  owner's key; every changed line of the runs with suffix `2` (r10a-int2,
  -held2, -ms2, -dev2) against main 848618b.
  - Corpus (77): no paper changes. Golden: 627/627.
  - Held-out (48): none changes. The three French IB papers fail as before.
  - The blind sample of round 10 (80), which holds the cases: 13 change, all
    of them case papers.
  - Dev (400): three change, for the better (9231 s20 Paper 22, 9709 s19
    Paper 22 and 0606 s21 Paper 23, the examples above). No table changes.
  - Mark schemes: 89 read, one changed for the worse (9702 w22 Paper 43
    3(b)(ii), "x₀" under a root without a bar written "x0") and is mended; a
    root without a bar is not read over a script that hardly leaves the
    baseline. After that last change only the case papers, 9709 s19 Paper 22
    and this scheme were run again.
- **Open:** 0606 s21 Paper 23 Q3(a) keeps "Write" as a line of its own: it
  stands just over 0.8 em from the formula, the most a row is reached across.

### Inline formulas whose small parts came loose (page_text 39, written_layout 92, written_notation 75, mcq_notation 46)

- **Status:** fixed, awaiting review (branch `night-r10b`).
- **Component:** page_text (page-text.js partedScripts, radicals.js
  otherIndex); written_layout (written-display.js algebraAt, withScripts, the
  exponent rule); written_notation (written-math.js caseFractions,
  looseFragments, scriptLevels; inline-math.js joinNuclides, expressionSpans).
- **Examples:** a fraction as a power: 0580 s22 Paper 12 Q13, Q16; 0580 s25
  Paper 42 Q21(b); 9709 s23 Paper 43 Q5; 9709 s19 Paper 23 Q6(ii); 9231 s25
  Paper 23 Q1, whose x was lost ("1/+2"). A power loose or on the wrong
  letter: 0580 w21 Paper 21 Q22(c); 0580 s20 Paper 22 Q16; 0607 s24 Paper 23
  Q7; 0607 m25 Paper 42 Q5 (7⁰ then ".3"). A root's index lost: 0580 s20 Paper
  22 Q26 (⁶√x read √x). ⅓**a** − **b**: 0607 m25 Paper 42 Q4(a). Subscripts of
  a line's name: 9709 w25 Paper 35 Q9. Axis labels: 9709 s21 Paper 11 Q4.
- **Cause:** MuPDF gives two scripts of a row as one line ("4 3" over
  a²b⁴c³), or leaves the first letter of a raised denominator on the
  sentence's line; the case-fraction reader took only a letter as the base,
  and refused a numerator that had gone to the part before; the bar of ½e was
  not looked at, so ½ before e was an electron's two numbers; a decimal point
  is no script digit; only the indices 3 and 4 have a sign of their own; an
  axis label had to be digits alone; a subscript right over another line's
  subscript was that line's ink.
- **Rule:** see the versions.js comments for the four revisions. An index
  stands before its sign as a raised character of its own, marked
  `rootIndex`; where ink touches the sign it would read as that ink's power,
  and the index stays loose.
- **Now:** "$6789^{\frac{1}{3}}$"; "$(64u^{36})^{\frac{5}{6}}$";
  "$a=kt^{\frac{1}{2}}$"; "$t_{n+1}= \frac{1}{2}\mathrm{e}^{\frac{1}{2}t_{n}}$";
  "$\mathrm{e}^{(\frac{1}{x+2})}$"; "$3^{3x}\times (\frac{1}{9})^{4-3x}=3$";
  "$(3\times 10^{-3})^{3}$"; "$V=a^{2}b^{4}c^{3}$"; "$\sqrt{25-7^{0.3}\times 1.5}$";
  "$\sqrt[3]{y^{2}}=\sqrt[6]{x}$ and $y=\sqrt[n]{x}$"; "$\frac{1}{3}a-b$";
  "$l_{1}$: r = …"; "$-\frac{1}{4}\pi$".
- **Mended before merging:** in mark schemes the split also took the row's own
  "+ −" for scripts beside an enlarged bracket ("(cot²θ + 1)⁻5", 0606 w24
  Paper 11 12(a), PDF p8; 5**A**³ as amperes, 9231 w22 Paper 21 6(b), PDF
  p10). Against a bracket a full-size letter or digit of the row is now asked
  for. A prime alone as a script is written ' (9709 w22 Paper 13, f′(x)).
- **Open:** the vectors of 0607 m25 Paper 42 Q4 are not bold: their merged
  font names no weight. An index over a root that covers a fraction, other
  than 3 or 4, stays loose.

### Round of 2026-12-25 (branch `night-r10b`): runs for the entry above

- **Checked:** the changed lines against main 848618b, the doubtful ones
  against their rendered page. The last two edits only refuse more than the
  code the large sets ran on, so after them the corpus, the case papers and
  the papers that had changed were run again, not the whole of the sets.
  - Corpus (77): seven papers change: 125^{⅔} (0580 s25 Paper 22), 3^{0.5}
    (0606 s18 Paper 11), labels ½π, −³⁄₂π, ⅔π, ⁵⁄₂a (9709 s14 Paper 11, w19
    Paper 33, w22 Paper 12; 9231 s19 Paper 21), and a loose "3 2" in two lines
    (Chemistry HL Paper 1 M11 TZ2 Q31, in pieces before too). Golden: 627/627.
  - Held-out (48): one changes, a cube root.
  - The blind sample of round 10 (80): 13 change, 11 of them the cases.
  - Dev (400): 31 change, none for the worse; 0606 w21 Paper 11 Q4 read
    "3 = p^a q^b r^c" for a fraction with a cube root and (pq)⁻³.
  - Mark schemes (53 of mathematics): the formulas of one change (P(X ≤ 4),
    9231 w25 Paper 42); in the plain text of others a bracket now opens before
    what it holds ("4(10 + 2√5)" for "4 10( + 2√5)").
- **Still open:** 0607 w24 Paper 21 Q2 and 0580 s19 Paper 43 Q4 have the right
  powers but no single formula; 9231 s25 Paper 14 Q2, dⁿ/dxⁿ, stays in pieces.

### Literature papers with "Either" and "Or" beside the number (written_layout 94)

- **Status:** fixed, awaiting review (branch `attention-written`).
- **Component:** written_layout (choice-layout.js, written-layout.js,
  cover-marks.js, kernel.js).
- **Examples:** 0475 s24 Paper 11 p4 "Either 1"; 0475 s24 Paper 21 p2 "Either
  1(a)", p3 "Or 1(b)"; 0475 m24 Paper 22 "Either 1 (a) Read this…"; 0475 2028
  specimen Paper 1 p10 (the number under the word), p7 (a box over withheld
  lines); 0427, 0992. 62 papers failed with "No written questions found."
- **Cause:** the number stands at 95 pt, not in the question margin, and only
  capital EITHER and OR led to it.
- **Rule:** a bold "Either" or "Or" in the margin with a number on its row or
  the next opens that question, or part (b) of the open one. Once a paper
  prints them, no other number at the margin opens a question. The last
  centred row over "Either" that is no sentence and no section name is the set
  text, a section of its questions with the printed choice in its text.
- **Now:** "Section A: POETRY – SONGS OF OURSELVES VOLUME 1: from Part 4",
  "Either 1 Or 2", questions 1 to 22 at [25]; drama 1(a) and 1(b) at [25] each.
- **Open:** the line numbers of a passage (5, 10, …) stay blocks of their own
  between its lines. The marks are the cover's equal share, not printed beside
  the questions.

### Literature papers with starred question numbers (written_layout 106)

- **Status:** fixed, awaiting review.
- **Component:** written_layout (choice-layout.js, written-layout.js); records.js
  for the diagnostic.
- **Examples:** 0486 w13 Paper 13 "Either *1"; 0486 s08 Paper 1 "EITHER *1";
  0486 w17 Paper 21 "Or † 2"; 0488 s16 Paper 11 "Alternativamente:", "1*", "o",
  "2"; 0486 w11 Paper 53 (words at 72 pt); 0476 w11 Paper 1 p5 (page set 20 pt to
  the left); 0486 w04 Paper 3 ("Answer the question.", no number). 187 papers of
  0408, 0476, 0477, 0486, 0488 and 0992 failed with "No written questions found."
- **Cause:** the star that marks a passage-based question hid its number.
- **Rule:** a star or dagger before or after the number beside the word is the
  number's. Capital EITHER and OR count so only in a paper with these words or
  stars. Numbers beside the words may jump by up to 12, as archive copies lack
  whole pages (0486 s09 Paper 4 has no 7); the diagnostic "question numbers
  missing from the paper" lists them.
- **Scope checked:** 186 of 187 read, by CLI. 207 stored Cambridge papers give the
  same questions, parts and text as before. The covers print no marks, so none
  are stored.
- **Open:** 0408 2022 specimen Paper 3 ("Question 1 Read this…"); 0486 s12 Paper
  12 Q34, w04 Paper 4 Q6 and s17 Paper 31 Q4 stay inside the question before
  them. PDF.js adapter not checked.

### Question numbers named in words or another language (written_layout 95)

- **Status:** fixed, awaiting review (branch `attention-written`).
- **Component:** written_layout (choice-layout.js namedLines, written-layout.js,
  kernel.js); page_text 42 for the doubled letters.
- **Examples:** 0502 s24 Paper 22 p5 "Pregunta 1", "Ó" over 3; 0509 s25 Paper 21
  p7 "選擇 5", "或者 6"; 0500
  2027 specimen Paper 2 "Question 1(a)"; 9626 w23 Paper 4 "Task 1".
- **Cause:** only a bare number, "Question 1" or a heading a board marks opened
  a question.
- **Rule:** when a Cambridge written paper opens no question, it is read a second
  time with these forms. Papers that open one are never read so.
  - Chinese: text struck twice for weight reads once; answer grids and the
    repeat in the other script are skipped.
  - Marks come from the cover's equal share where the questions print none.
- **Also:** a lam-alef read whole from its outline, whose alef the text layer
  lists too, reads once ("العلاقات", was "العلااقات").

### Papers of one task without a number (written_layout 95)

- **Status:** fixed, awaiting review (branch `attention-written`).
- **Component:** written_layout (choice-layout.js oneTask, kernel.js).
- **Examples:** 9676, 9687, 9689 Paper 5 ("Translate the passage overleaf");
  0400, 0989 2028 specimen Paper 2 (one theme).
- **Rule:** when the cover sets one task and no number opens a question, the
  paper is question 1 with the cover's total.

### Files that hold no readable question (written_layout 95)

- **Status:** reported, not readable.
- **Examples:** 0445 Paper 5, 0979 Paper 5 (the file is only the cover of
  separate pre-printed sheets); 9676, 9686 Paper 4 (the Urdu is pictures).
- **Rule:** they fail with that reason instead of "No written questions found."

### A cover's barcode read as "=" and "≡" (syllabus names)

- **Status:** fixed (branch `cover-barcode`).
- **Component:** glyphs (glyph-identity.js barcodes); records.js for the names.
- **Examples:** 0516 s21 Paper 1 p1 "≡== FIRST LANGUAGE RUSSIAN"; 0515, 0521,
  0540, 0543 and 0545 s21; 9701 s25 Paper 41 p1 "≡≡ CHEMISTRY".
- **Cause:** the stripes of the barcode in the margin are two or three equal
  stacked bars, as a drawn bond is. A syllabus missing from
  `cambridge_syllabi.json` took its name from that line.
- **Rule:** ten or more separately painted stacks of bars with the same two
  ends, each close under the last, are a barcode and never read as signs.
- **Names:** the six syllabuses are in the reference list; the next paper saved
  to a library corrects the six stored names (records.js repairBarcodeNames).
- **No revision bump:** only cover lines change. The stored output of three
  papers compared before and after differed in the syllabus name alone.

### IB science markschemes: a table whose first column is not headed "Question" (ib_markscheme_layout 9)

- **Status:** fixed, awaiting review.
- **Component:** ib_markscheme_layout (boards/ib/markscheme.js headerFrame).
- **Examples:** Biology P3 HL N20 p8, headed "Q": 7(a) to 9 were lost;
  Biology P2 HL TZ1 M21 p5, that column without a heading: 1(a)(i) to 1(c) were lost;
  Physics P1B M25 TZ2 (HL and SL), headed "Q" over three cells (1 | b | i): every answer was lost.
- **Cause:** the heading row was known by the word "Question", so such a table was
  read with the columns of the page before, or not at all.
- **Rule:** a row with "Answers" (or "Question") and "Total" is a heading row; the
  cells before "Answers" are one label column.
- **Checked:** 39 markschemes before and after: these four gained their answers, 35 are identical.
- **Open:** Physics P1B HL TZ1 M25 has the usual heading and still reads no entries (cause not looked for).

> The entries from here to the end of this file were written on the branch
> night-r11-all (extraction round 11) and merged on 2026-12-27. Main had by then
> used some of the branch's revision numbers for other changes, so they name the
> numbers the merge gave: page_text 43 (40 and 41 on the branch), mcq_layout 45
> (43), written_layout 98 (93 and 94), ib_markscheme_layout 10 (8) and
> ib_written_layout 38 (an unnumbered change).

### Mark schemes with an unusual heading row were not read at all (scheme_layout 12)

- **Reference:** 9231 s23 Paper 23, all pages (19 parts); 9702 s21 Paper 23,
  all pages (32 parts).
- **Before:** "No supported mark-scheme layout": no part, answer or mark.
- **Cause:** the table is found by "Question", "Answer" and "Marks" on one
  line. The first prints "Partial" over "Marks", so "Marks" is half a line
  low; the second's left-aligned "Question Answer" is one string.
- **Rule:** "Partial", "Max" or "Total" just over "Marks" makes one heading,
  level with "Question" by either line or their middle, and the first of its
  lines closes the table above it; a string of just those two words is two
  headings, each with its own letters' place.
- **Now:** both are read as ruled tables, with their typeset maths.
- **Not a fault:** the archive's 0580 s21 Paper 33 scheme is refused because
  the file holds Paper 31's (its cover says 0580/31).
### Displayed formulas of the written maths papers still in pieces (written_layout 98)

- **Status:** fixed, awaiting review (branch `night-r11c`).
- **Component:** written_layout (written-display.js summation, algebraAt,
  proseWord, the check for brackets around a stack).
- **Examples:** a sum: 9231 s24 Paper 23 Q5(a) and Q7(a), PDF pp. 8 and 12;
  9231 s24 Paper 13 Q4(a), p8; 9231 s25 Paper 24 Q8, p14. A power that goes on
  after a sign: 9231 s25 Paper 14 Q2, p4 (dⁿ/dxⁿ); 0606 m25 Paper 12, p16; 0606
  w19 Paper 12 Q2, p4; 9709 w24 Paper 21 Q1, p2. The next line's brackets: 0606
  w19 Paper 11 Q4, p6.
- **Cause:** every small piece over the sign within 1.2 of its size was asked
  to be its limit, the sentence above or the θ of the numerator beside it too;
  an equation editor starts a line at the raised "+" or "−" of an exponent,
  which was only read after a term on the baseline; "g(x) = …" right under
  "f(x) = …" held a bracket either side of a fraction and so refused the row;
  "ln(cosh" counted as a word of prose.
- **Rule:** see the versions.js comment for written_layout 98.
- **Now:** "$\sum_{r=1}^{N}\frac{1}{r^{2}}>\frac{3}{2}-\frac{1}{N}+\frac{1}{N^{2}}.$";
  "$\sum_{r=1}^{n}\sin (4r\theta)=\frac{\cos 2\theta-\cos (4n+2)\theta}{2\sin 2\theta}.$";
  "$\sum_{r=1}^{n}r^{2}=\frac{1}{6}n(n+1)(2n+1).$"; "$\sum_{r=1}^{N}\tanh r>\ln (\cosh N).$";
  "$\frac{d^{n}}{dx^{n}}(x\ln x)=(-1)^{n}(n-2)!x^{1-n}.$"; "$y=x\mathrm{e}^{3x+2}$";
  "$y=10^{ax+b}$"; "$a^{2y}=\mathrm{e}^{3x+k}$"; "$f(x)=3\mathrm{e}^{2x}+1$".
### Fractions alone on a line, or beside a small ×, left as two lines (written_layout 98)

- **Status:** fixed, awaiting review (branch `night-r11d`).
- **Component:** written_layout (written-display.js, the fraction in a
  sentence without a relation).
- **Examples:** 0580 s25 Paper 22 Q18(a); 0580 w25 Paper 21 Q21(b); 0580 w20
  Paper 23 Q2; 0580 w25 Paper 43 Q6(a), and the pairs of its PDF p7; 0580 w24
  Paper 43 Q6(a), PDF p11; 0607 s20 Paper 32 Q8(b)(i).
- **Cause:** a fraction alone on its line needs five glyphs, or four with a
  sum in a part, so that no axis tick passes: 9/√3 and y⁵/y² have three and
  four. A × is set at 9.5 pt in these papers' rows of 11.5 pt: as the
  fraction's only neighbour it gave the row its size, and the parts were then
  too large for that row.
- **Rule:** see the versions.js comment for written_layout 98. A root or a
  script in a part stands for the missing glyphs, but not where anything else
  is drawn within 0.8 em: p₀/2 under a graph's axis stays its label (9702 s21
  Papers 41 and 43).
- **Now:** "$\frac{9}{\sqrt{3}}$"; "$\frac{6}{\sqrt{2}}$";
  "$\frac{4}{\sqrt{0.0025}}$"; "$\frac{y^{5}}{y^{2}}$";
  "$\frac{24u}{5y}\times \frac{10}{3u}.$"; "$\frac{2x}{7}\times \frac{3}{4}$";
  "$\frac{1}{n}\times \frac{13}{5}$".
### Mathematics schemes: labels with a "Q", statements run together, lost bars, scripts and drawn signs (scheme_layout 12, scheme_notation 20, page_text 43)

- **Status:** fixed, awaiting review (branch `night-r11e`). The shapes of ∓, ±
  and ℝ drawn as pictures await the owner's confirmation.
- **Component:** scheme_layout (scheme-layout.js readTablePage);
  scheme_notation (scheme-notation.js, scheme-blocks.js); page_text
  (underlines.js).
- **Examples:** 9709 w19 Paper 43 p9: the rows of "Q6(i)" and "Q6(ii)" stood
  under 5(iii), and question 6 had no entry. 0606 m23 Paper 12 4(b), p6: two
  equations read as "$2\lg x=\lg 3\lg x=2\lg 3$". 9231 s20 Paper 43 5(b), 6(b):
  "H₀: μ =μ" / "A B", "$H0:m_{x}=m_{y}H1:m_{x}>m_{y}$". 9709 s19 Paper 72 Q4:
  "Var(1.5X –X )" / "1 2". 0606 s24 Paper 23 Q8, s21 Paper 21 Q9, m22 Paper 22
  Q4: a sum of fractions in bracket pieces. 9709 w22 Paper 32 8(b): the ∓ of
  "∓ku cos u ± …" lost; 9709 w25 Paper 12 9(d): ⩾ unread; 0606 w24 Paper 12
  4(a)(iii): "x ∈"; 9709 m24 Paper 52 1(a): 0.045 with dots over its last 4 and 5.
- **Cause:** a label had to begin with a figure; a row without small print was
  never looked at for two statements; a row that had one script right was
  taken for whole; the foot of a tall bracket stands on a denominator's
  baseline, which made the fraction's bar an underline of its numerator, and
  an underline leaves the page's rules; the drawn signs known were ⩾, ⩽ and ∼.
- **Now:** entries 6(i) and 6(ii) with 6 and 3 marks; "$2\lg x=\lg 3$ $\lg
  x=2\lg 3$"; "$H_{0}:\mu_{A}=\mu_{B}$ $H_{1}:\mu_{A}\neq \mu_{B}$"; "Var
  $(1.5X_{1}-X_{2})=1.5^{2}\times 1050+1050$"; "$\mp ku\cos u\pm \int k\cos udu$";
  "$a\geqslant \frac{5}{4}$"; "$x\in \mathbb{R}$"; "$0.045\dot{4}\dot{5}$".
### Lettered parts of a numeral filed beside it; page numbers and "continues" notes stored as text (written_layout 98)

- **Status:** fixed, awaiting review (branch `night-r11h`).
- **Component:** written_layout (written-layout.js).
- **Examples:** 9231 w19 Paper 13 Q10, PDF pp16-17: (i) empty with (a) and (b)
  beside it, and (ii), (iii), (iv) under (b); the same in 9231 s18 Paper 12
  Q10, 9709 s19 Papers 13 Q9, 41 Q6 and 62 Q6, 9231 s19 Paper 12 Q11. Page
  numbers in the text of a question that runs over a page: 9702 s24 Paper 22
  (seven), 9701 s24 Paper 22 (seven), 0653 s24 Paper 42, 0625 s24 Papers 32
  and 52. "Question 2 continues on the next page.": 9701 w21 Paper 52 Q2(f),
  PDF p7; 9709 s19 Paper 41 Q6. "For Examiner′s Use" on every page of 0580 w13
  Paper 41.
- **Cause:** a letter always opened a part of the first level. Page numbers
  were kept out by their height alone (above 48 pt), and the papers of June 2024
  print them at 48.4. The heading was known with a straight or curly
  apostrophe, not a prime.
- **Rule:** where numerals open the question, a letter on the numeral's line
  or more than 10 pt further in is a part of the numeral. A line that is only
  the page's number, over the middle of the page and above 52 pt, is no text.
- **Now:** Q10 (i)(a), (i)(b), (ii), (iii), (iv) with their marks.

### The two alternatives of a question, EITHER and OR, mixed part by part (written_layout 98)

- **Status:** fixed, awaiting review (branch `night-r11h`).
- **Component:** written_layout (written-layout.js).
- **Examples:** 0606 w04 Paper 2 Q12, PDF p5; 9231 w19 Paper 13 Q11, s19 Papers
  12, 21 and 22 Q11, s18 Paper 12 Q11, w13 Papers 12 and 23, w12 Paper 12, s11
  and s16 Paper 11.
- **Cause:** "EITHER" and "OR" on lines of their own were text, and the labels
  that start again under OR filled the parts opened under EITHER, whose marks
  they doubled.
- **Rule:** the two words, each alone on its line in an open question with no
  part yet (OR only after EITHER), are divisions of the question, as "Part 1"
  and "Part 2" are on IB papers: paths `part-e` and `part-o`, headed by the
  printed word. Between whole questions they stay unread.
- **Now:** EITHER, its stem, (i) [4], (ii) [6]; OR, its stem, (i) [4], (ii) [6].
  The notice on the back page ("Every reasonable effort has been made to trace
  all copyright holders…", 0606 w04) no longer ends the last part.
- **Open:** the mark schemes label these entries 11E(i) and 11O(i);
  scheme-links.js labelPath knows neither, so they are still not linked.

### Round of 2026-12-25 (branch `night-r11`): runs of the joined engine

The six entries above joined on one branch (31ead22 with the finished commits
of r11c, r11d, r11e, r11h; their unfinished last commits left out).

- **77 papers** against the starting engine: 8 changed, each a correction (the
  sums of 9231 s24 P23 and s25 P24 whole, 9/√3 of 0580 s25 P22, EITHER/OR with
  their own parts in 9231 s16 P11, s18 P12, s19 P21, w13 P12, page numbers gone
  from 0653 s24 P42). Golden lines 627 of 627 kept.
- **391 modern schemes** against round 10: 306 the same, 85 changed. 9231 s23
  P23 (19 entries, 75 marks) and 9702 s21 P23 (32 entries, 59 points, codes but
  no maxima) are read for the first time. Nearly every other changed line is a
  plain statement now typeset (`W = mg`, `x = 16 or y = 64`), a script restored
  (H₀, T₁, μ_A, **A**², s⁴) or working built whole (0606 m22 P22 4, 0606 s21
  P21 9).
- **Worse, open:** a row with two "=" and a word space between two operands now
  goes to the band reader, which also takes rows of words: a list numeral joins
  the formula ("1. a = gradient" reads `1.a=`, 9702 s19 P22 2(b)(ii)); a unit
  and the note after it join it ("0.0116 min 2sf" reads `\operatorname{min}2`
  then "sf", 9701 w25 P41 3(c)(ii)); a line of SQL has its "= 0" typeset (0478
  w24 P23 11(b)(i)); "x = 0(x − 0)" (9709 s23 P13 9(b)) and "XZ" parted from
  "/1.2 = …" (9702 s23 P22 7(b)(i)).
- **Held-out 48** against round 10: 6 changed, each a correction ("For
  Examiner′s Use" gone from every page of 0580 w13 P41, whose sentences it had
  split; EITHER/OR in 9231 s11 P11, w12 P12, w13 P23; "Question 2 continues on
  the next page." gone from 9701 w21 P51 and 9702 s10 P51, where a figure's
  crop changed with it, not looked at). The three French IB papers fail as
  before.
- **90 older papers** (2004–2018) against the starting engine: 24 changed,
  each a correction: EITHER and OR with their own parts (0606 s12 P21, w08 P1,
  w09 P2, w10 P21, 9231 s04 P1, s14 P11, w16 P21, w18 P23 and seven more),
  the copyright notices of 2004–2005 gone from the last question, "For
  Examiner′s Use" gone from 0580 w13 P43, v = (e^{t²/8} − 4)³ whole in 0606
  w16 P11. In 9701 w04 P3 the notice on the blank last page is still a table,
  now with "BLANK PAGE" in it. Two papers fail as before.
- **Not run:** dev 400; no page was rendered for these runs
  (lines read against the earlier reading only).

### Sentences cut in two where the printed line ends (written_layout 98, mcq_layout 45)

- **Status:** fixed in part, awaiting review (branch `night-r11n`).
- **Component:** written_layout, mcq_layout (paragraphs.js).
- **Examples:** 9709 w16 Paper 13 Q10, PDF p4; 9709 s11 Paper 71 Q1, p2; 9231
  w10 Paper 1 Q1, p2 and Q7, p3; 0625 w10 Paper 62 Q3(a), p6; 9701 s12 Paper 42
  Q6(d), p13; 9701 w18 Paper 33 Q2, p6–7 and Q3(d)(i), p11; 0607 w17 Paper 63
  Q1(b)(ii), p3; 0580 s06 Paper 3 Q3(c)(i), p4; 9702 w13 Paper 42 Q4(b)(ii), p9.
- **Cause:** the join asked for one size, one pitch, a line that reaches the
  page's widest line and nothing on either line's row. One larger span ("(II)"
  at 12 pt in an 11 pt line) changed the size; a fraction pushed the next line
  further down; a figure whose box lay across the whole page counted as beside
  every line; a paragraph beside a figure or tick box, or set narrower than the
  page, never reached the edge; a wide space after a sentence cut a justified
  line into two blocks; the second line of a bulleted item hangs under the
  words, not under the bullet.
- **Rule:** lines are alike in size when the size most of each is set in
  agrees; a line more than 1.6 sizes tall may stand up to 2.5 sizes from its
  neighbour when their boxes touch (both only where the sentence is unfinished).
  A figure or graph whose box covers more than a quarter of both lines is not
  beside them, nor is a text line from the same left edge (tall boxes overlap).
  One figure, graph, table or answer space to the right of both lines,
  sharing both rows, narrows the column: the lines join where the first has
  three words or more, ends in a letter, digit or bracket and the next begins
  in lower case. With nothing beside, the same test joins a line of six words
  or more that fills four fifths of the way to the page's edge. A block on the
  same baseline within 1.2 sizes after a finished sentence, beginning with a
  capital and reaching the edge, is the rest of that line. The line after a
  bulleted line may begin under its words. A bullet alone in a block joins the
  words on its line; a full stop or comma alone in a block joins the block it
  stands against (within half its height, on the same line). Text or another
  answer line beside a line, a comma at the line's end, a list numeral and an
  equation on its own keep the lines apart, as before.
- **Now:** "A curve is such that dy/dx = …, where a is a positive constant. The
  point A (a², 3) lies on the curve. Find, in terms of a,"; "On average, 2
  people in every 10 000 in the UK have a particular gene. A random sample of
  6000 people in the UK is chosen. …"; "Write down an expression in terms of j
  and k for the perimeter of the kite."; "● Weigh a clean, dry plastic cup and
  record the mass."; "The temperature rise would be approximately half that for
  the first experiment."
- **Open:** 0580 s06 Paper 3 Q2(a) ("Calculate, correct to the nearest cubic
  centimetre," ends in a comma beside a figure, as the lines of a list do);
  9231 w18 Paper 21 Q3, p5 (a loose "√(" beside the line, and the data of (ii)
  stored in (i)); 9702 w13 Paper 42 Q4(b)(ii), third line (owned by the graph
  below it); a sentence that runs into a displayed formula and goes on after
  it; a stop after an unbuilt fraction in words.

### The rule that closes a question stored as a line of underscores (written_layout 98)

- **Status:** fixed, awaiting review (branch `night-r11n`).
- **Component:** written_layout (paragraphs.js).
- **Examples:** 0580 s13 Paper 31, the end of every question (PDF p3, p5, …);
  0580 w13 Papers 41 and 43, s14 Paper 43, w15 Paper 41.
- **Cause:** the rule is set as 85 to 90 underscore characters, which read as
  the last text of the question.
- **Rule:** a line of 60 or more underscores and nothing else, starting left of
  60 pt and more than 400 pt wide, is no text. It is dropped where paragraphs
  are joined, after it has marked the column's right edge: dropped earlier, the
  widest sentence of the page became the edge and the line after it joined it
  (0580 w13 Paper 43 Q1, a list of three lines).
- **Now:** the questions end with their last answer line.

### Round of 2026-12-25 (branch `night-r11n`): runs of the paragraph join

Against the joined round 11 engine (b31e931), every changed text line read; two
crops rendered (9709 s11 Paper 71 Q1, 9701 w18 Paper 33 Q2(c)), the rest not.

- **77 papers:** 46 changed, 376 text lines now 182; each change a sentence made
  whole or a bullet joined to its words. Golden lines 616 of 627: the 11 lost
  are lines now inside their sentence or carrying their bullet (0580 w24 P42,
  0625 s25 P42, 9231 s16 P11, 9700 w24 P42 twice, 9702 w11 P21 twice, 9709 s17
  P31, 9709 s24 P52, IB Biology May 25 HP1B TZ2, IB Physics May 25 HP1A TZ1);
  the golden files are not edited.
- **Held-out 48:** 26 changed, 374 text lines now 179 (10 of them the closing
  rule of 0580 w13 P41). The three French IB papers fail as before.
- **90 older papers:** 35 changed, 241 text lines now 101 (28 of them closing
  rules of 0580 s14 P43, w13 P43, w15 P41). 0580 w07 P1 and w08 P01 fail as
  before.
- **Left:** text blocks that begin in lower case after a text or equation block
  of the same page without closing punctuation: 293, 134 and 282 before; 200,
  101 and 234 now. Most of those left are table cells, labels and words after a
  displayed formula. A full stop or comma alone in a block: 4, 3 and 42 before;
  4, 3 and 38 now.
- **Not run:** dev 400; mark schemes; no browser.
### Older papers: relation signs read as letters, pi-font signs unread (glyphs 36)

- **Status:** fixed, awaiting review (branch `night-r11m`); every new outline
  awaits the owner's confirmation.
- **Component:** glyphs (glyph-outlines.js, glyph-identity.js, mupdf-evidence.js).
- **Examples:** 0580 w10 Paper 43 Q10(b), PDF p16 ("50 < m Y 80" in a table) and
  Q7, PDF p10 ("–4 Y x Y=3"); 0606 s10 Paper 22 Q2, PDF p3 (C′ stored U+FFFD);
  0606 w04 Paper 1 throughout ("sin² x # 3 cos² x ! 4 sin x", "3 0 41x");
  9709 s10 Paper 11 Q9, PDF p4 ("f : x �→ 2x² − 12x + 7"); 9231 w12 Paper 21
  Q7, PDF p3 (a brace stored U+FFFD, the function by cases left in six lines).
- **Cause:** nobody had looked at papers before 2019. Their signs sit in fonts
  the outline table did not know: Word's unnamed subsets, where ⩽, ⩾ and < are
  filed under "Y", "[" and "I" and so read as those letters; the typesetter's pi
  fonts (MathematicalPi-One to -Six, MathPiLogic, MathPiOpen, MathBest), without
  Unicode or with ASCII codes ("!" for +, "0" for −, "#" for =); and the names of
  the older in-house maths fonts ("mapsto", "braceleftbigg", "radicalBig").
- **Rule:** 37 outlines, each rendered once at the place its entry names; the
  glyph names; ↦ printed as a widthless bar under an arrow is one ↦, "=" with
  a widthless stroke through it is ≠; a blank glyph filed under a sign in such
  a subset is a space, a blank glyph without text under a tenth of an em is
  nothing.
- **Now:** "50 < m ⩽ 80"; `$-4\leqslant x\leqslant 3$`; "A ∪ (B ∩ C′)";
  `$\sin ^{2}x=3\cos ^{2}x+4\sin x$`; "f : x ↦2x² −12x + 7";
  `$f(x)=\begin{cases}\frac{2}{15}x & 1\le x\le 4, \\ 0 & \text{otherwise}.\end{cases}$`.
  Of 90 older papers 26 changed with this entry alone, each line a correction;
  the functions by cases are whole for the first time, because their brace is
  read. The totals of the round are in "Runs of the older-papers round" below.
- **Open:** the lunate ϵ of MathematicalPi-One is stored as printed (ϵ), also
  where the paper means ∈ ("x ϵ ℝ", 0606 w08 Paper 1); Helvetica-Fraction's
  numerator and denominator digits (the ½ of the 9702 formula pages) and the
  pi-font signs of 0606 w09 Paper 2, whose font program gives no outline, are
  still unread; 0580 w13 Paper 43 keeps "Y" for ⩽ for the same reason.

### Older papers: tall brackets and braces printed in pieces left as private-use characters (glyphs 36, page_text 43, written_layout 98)

- **Status:** fixed, awaiting review (branch `night-r11m`).
- **Component:** glyphs (glyph-identity.js glyphNameText), page_text
  (page-text.js stackedBrackets), written_layout (written-display.js cases).
- **Examples:** 9231 s05 Paper 2 Q10, PDF p4 (f(x) and F(x) by cases, one piece
  per line, the brace as U+F8F1 to U+F8F4); 9231 w07 Paper 1 Q10, PDF p4 (column
  vectors b₁ to b₄, their entries one per line beside "⎛⎜⎜⎝"); 9231 s04 Paper 1
  Q10, PDF p4 (a 4 by 4 matrix); 0580 s06 Paper 2 Q23, PDF p11 (|a – b| without
  its bars).
- **Cause:** the older in-house extension font (MathExtn) and Word's subsets
  print a tall bracket as Adobe's pieces, whose codes are private use; only
  SymbolMT's were mapped. Pieces that were read stayed pieces unless an outline
  had named them. In cases(), the brace took the rightmost "f(x) =" on the page
  whatever its height, and the "[3]" after the last row refused the rows.
- **Rule:** the pieces are read by their glyph names; pieces so read, or
  printed by the extension font, stack as outline-read pieces do; a lone
  extension piece of a round bracket is "|"; the brace takes the relation level
  with it; a marks bracket is not part of a row.
- **Now:** `$f(x)=\begin{cases}1+x & -1\le x\le 0, \\ 1-x & 0<x\le 1, \\ 0 & \text{otherwise}.\end{cases}$`
  and `$F(x)=\begin{cases}0 & x<-1, \\ \frac{1}{2}(1+x)^{2} & -1\le x\le 0, \\ 1-\frac{1}{2}(1-x)^{2} & 0<x\le 1, \\ 1 & x>1.\end{cases}$`
  (rendered and compared); `$\mathbf{b}_{1}=\begin{pmatrix}1 \\ 0 \\ 0 \\ 0\end{pmatrix}$`;
  "Write down the value of |a – b|."
- **Open:** the function by cases of 9231 s05 Paper 2 Q8 (an exponent that is
  a fraction, e^(−x/θ)) stays in pieces; brackets around a column of letters
  (T : (x y z t) ↦ A(x y z t), 9231 s04 Paper 1) and B = (2 7) as a column in
  0580 w10 Paper 43 Q4 are a "(" and a ")" beside loose entries (that paper:
  fixed since, see "Matrices of Word's converted papers"); in the
  multiple-choice paper 9702 s17 Paper 12 Q16 the brackets of m(g − v²/2h),
  lost before, are read but the row is in three pieces. Not from this change
  and still wrong: the row vector C = (1 2) of 0580 w10 Paper 43 Q4 reads
  `$C=(12)$`.

### Older papers: a root before tall brackets lost its radicand; a case fraction that opens a row left as two lines (page_text 43, written_notation 76)

- **Status:** fixed, awaiting review (branch `night-r11m`).
- **Component:** page_text (radicals.js printedSigns), written_notation
  (written-math.js caseFractions).
- **Examples:** 9231 w18 Paper 21 Q3, PDF p5 and Paper 23 (√(2g/5a) stored "√("
  / ")" / `\frac{2g}{5a}.`); 9231 s11 Paper 23 Q10, PDF p5 ("is `2\pi(\frac{d}{g})`"
  with the √ on a line of its own, so the stored formula was wrong); 9231 w12
  Paper 21 Q3; 9709 s18 Paper 31 Q5; 9231 w11 Paper 12 Q2, PDF p2 ("1" / "₃ ×
  area of base × perpendicular height."); 9231 s14 Paper 11, 9709 w09 Paper 31,
  9709 w16 Paper 22 (¼π, ⅓π, ⅙π, ½π).
- **Cause:** the papers of 2004–2018 print √ without an overbar, as a tall sign
  before tall brackets; the sign was looked for only with a drawn rule at its
  top, and not at all on a page without drawn paths (the fraction bars there
  are one-pixel images). A numerator alone over a denominator that starts a
  line was taken for an exponent, which needs a letter before it.
- **Rule:** a tall √ alone (or with its "(") before brackets of its own font,
  set at the sign's height or up to 1.5 em lower, with a fraction between them,
  is the root of that fraction; sign and brackets leave the text. A case
  fraction with no ink left of it on its row is read on the row.
- **Now:** `$\sqrt{\frac{2g}{5a}}.$`; "is `$2\pi\sqrt{\frac{d}{g}}$`.";
  `$\pi\sqrt{\frac{a}{2g}}$`; `$I=\int_{\frac{1}{4}}^{\frac{3}{4}}\sqrt{\frac{x}{1-x}}\,dx$`;
  `$\frac{1}{3}$ × area of base × perpendicular height.`
  Around one row the brackets stay under the sign, which joins their line:
  `$\int_{0}^{12}\sqrt{(4+x^{2})}\,dx$,` (9709 s14 Paper 22 Q3(b), PDF p2, which
  was four lines: "12", "∫", "√(4 + x²)dx,", "0"); `$\frac{dx}{dt}=t\sqrt{(t^{2}+4)}$`
  (9231 s10 Paper 11); `$W\sqrt{(65)}$` (9231 w16 Paper 21).
- **Open:** in 9231 s11 Paper 23 Q10 the second root, after "(√3 + ⅔π)", is
  read (√, then d/g) but as lines of their own before their sentence, not
  joined to it. What the brackets hold ends at the first gap of more than 1.5
  em between rows: a taller radicand (a fraction over a fraction) is not
  tried. Only 9231 w18 Paper 21, 9231 w11 Paper 12 and 9709 s14 Paper 22 were
  compared with the print.

### A ratio of two quantities named in words left as three lines (written_layout 98)

- **Status:** fixed, awaiting review (branch `night-r11m`).
- **Component:** written_layout (written-display.js, fractions in a sentence
  without a relation).
- **Examples:** 9702 w13 Paper 42 Q10(c)(i), PDF p19 ("intensity of transmitted
  beam" / "." / "intensity of incident beam") and PDF p15 (de Broglie wavelength
  of the proton over that of the electron); 9702 s14 Paper 22 Q5(b)(i), (ii),
  PDF p11 (stress in P over stress in Q, strain in P over strain in Q); 9702
  s14 Paper 41, PDF p27; 9702 w15 Paper 22, PDF p16.
- **Cause:** a fraction in a sentence needs maths evidence in its parts (an
  italic or Greek letter, a script, a sign), and words have none; written_layout
  52 had left words over words as prose.
- **Rule:** a bar whose row holds only a full stop, comma or semicolon beside
  it, with two or more upright words and nothing else in each part, is a
  fraction of two `\text` parts. Without that punctuation the pair stays prose,
  as before.
- **Now:** `$\frac{\text{intensity of transmitted beam}}{\text{intensity of incident beam}}.$`;
  `$\frac{\text{stress in P}}{\text{stress in Q}}$,`;
  `$\frac{\text{strain in P}}{\text{strain in Q}}.$`
- **Open:** not rendered: the outputs were compared with the three text lines
  they replace. A part with an italic letter or a digit (a ratio of "mass of
  1 mol") is not taken.

### Runs of the older-papers round (night-r11m)

- **Sets:** 90 older papers (2004–2018): 37 changed, every changed line read as
  a correction; two (0580 w07 Paper 1, 0580 w08 Paper 01) fail before and
  after. The 77: five changed, all corrections; the 627 kept lines are kept.
  The held-out 48: five changed; three French IB papers fail before and after.
- **A fault found and removed:** in 0580 s10 Paper 41 (held out) the top piece
  of a matrix bracket lies in the run of the first entry, so only some of the
  named pieces were joined and the matrices fell apart. A page with such a
  mixed run now keeps all its named pieces as pieces, which the matrix reader
  takes as before; the matrices are whole again. The empty answer bracket of
  that page is still eight loose pieces, now the Unicode pieces instead of
  private-use codes.
- **Not ideal:** 9231 s11 Paper 23 Q10: the second root is three loose lines
  ahead of its sentence. 9702 s17 Paper 12 Q16: the brackets are read but the
  row is in three pieces. The lone Ω is now U+03A9 instead of U+2126
  (0625 s21 Paper 32, 0654 s20 Paper 41).
- **Open:** the typed bar of en-dashes (0606 s10 Paper 22 Q1, 0606 w07
  Paper 1): "V = 4–3 πr³" still reads `$V=4-3\pi r^{3}$`, wrong and silent.
  Blank thin-space glyphs still give U+FFFD in eight of the 90 papers.
- **Not run:** the 400 development papers; mark schemes; a browser. Most
  changed lines were compared with the old text, not rendered.
### IB mathematics markschemes had no marking points and no typeset maths (ib_maths_markscheme_layout 8)

- **Seen:** every part of an IB mathematics markscheme was one plain
  `answer_text` with its formulas in pieces: "A = ×5×12×sin100 (M1) / 2"
  (Mathematics HL Paper 2 M15 TZ2 1(a), PDF p7), brackets as loose Symbol
  pieces, codes and notes run into the working.
- **Cause:** the running-text reader (`boards/ib/maths-markscheme.js`) only
  told labels and totals; nothing cut the working at its mark codes or gave
  it to the notation reader.
- **Fix:** each entry now has `points[]` as the ruled-table schemes do: the
  print from one right-edge code to the next, the code as `allocation_text`,
  "Note:" rows (inside their drawn box, or at line spacing) as the `guidance`
  of the point above, "METHOD 1 / EITHER / OR / THEN" as `alternatives`, and
  runs from `schemeCellRuns` over the point's own spans (no second maths
  reader). Rows printed over a label's row (a numerator, a power, the top of
  a bracket), which the plain text leaves under the part before or drops
  after a question total, go to the part they are printed in. A row under a
  coded row stays with it when it is the foot of its formula: close under it,
  under a drawn fraction bar, or inside a tall bracket still open. A reading
  that set an arrow as a script (a vector's arrow over two letters, "x → 0"
  under "lim") or kept a private-use code is refused: the point keeps its
  plain text as one run. Labels, `maximum_marks`, `answer_text` and `rules`
  are untouched; lines in no point, heading, label or total are listed in
  `unassigned`.
- **Now:** 1(a) above reads "$A=\frac{1}{2}\times 5\times 12\times \sin
  100^{\circ}$" (M1); 2(a) "$\begin{pmatrix}11 \\ 4\end{pmatrix}=\frac{11\times
  10\times 9\times 8}{4\times 3\times 2\times 1}=330$" (M1)A1.
- **Also refused or said:** a point where the notation reader names unread
  drawn signs (May 2010 schemes draw every "=", "+" and "−" as a picture)
  stays plain with that note; so does one whose reading put an integral's
  upper limit before its sign, a script after a script, or sentence words in
  a script. A row left plain although it holds small print ends its runs with
  "[not read here: raised or lowered print]". "e.g." and "eg" before a
  formula are text, an italic word of five letters or more inside one is
  `\text{…}`. An example under a coded row ("evidence of choosing sine rule
  (M1)", then "e.g. …": Mathematics SL) stays with that point.
- **Checked:** 80 schemes, 2010–2025 (2,630 entries): labels, maxima, plain
  texts and rules identical to the reading before; 2,609 entries have points,
  7,645 points, 4,141 of them with typeset maths (6,742 formulas), 506 with a
  "not read here" note (323 of them in the five schemes of 2010). One page
  each of thirteen schemes (2010–2025) was compared with its print. 20
  Cambridge schemes read the same as before.
- **Open:** vectors with an arrow over two letters, limits ("lim" over
  "x → 0"), angles with a hat (BÂC), binomial coefficients beside powers
  (Mathematics SL Paper 2 N11 5(b)) and a subscript set on its own row
  ("V max", Applications and interpretation HL Paper 2 M21 TZ2 3(f)) stay
  plain. A code printed without a gap after its text is not told ("… has an
  inverse in S A1", Further mathematics HL Paper 2 N20 2(b)(i)). Words set in
  inline formula objects can come out of order in a plain row (Mathematics HL
  Paper 1 M17 TZ1 8, last R1). A figure in a point is not flagged. The plain
  `answer_text` keeps its old faults.

### Round of 2026-12-25 (branch `night-r11p`): IB science markschemes had no marking points

- **Was:** the ruled IB tables (Physics, Chemistry, Biology Papers 2 and 3,
  2016 on) gave each row one plain `answer_text`, so a built formula came out
  as stacked pieces ("sin71° / =×8× / v2.010") and the ticks that end the
  marking points were lost in the text.
- **Cause:** `boards/ib/markscheme.js` joined the spans of a column by rows
  and never used the notation reader the Cambridge schemes have.
- **Now (`ib_markscheme_layout` 8):** each row also carries `points[]` in the
  Cambridge shape. A point is the print up to its tick (U+2713/2714, or a
  Wingdings sign decoded to one), `allocation_text` "1"; the cell is cut into
  bands first (rows of full-size print closer than a text line, small print to
  the nearest row), so a fraction stays with the tick on its main line. In a
  cell without ticks a ";" at a line's end closes a point, unless "OR" follows
  (Biology from N20: "a. …; b. …;"). Print after the last tick or ";", and a
  cell with neither, is one point with no mark of its own. Notes go to the first point, or to the point
  a paragraph names ("MP2 …", "For MP2 …") where the cell has no ALTERNATIVE
  headings; `alternative` counts those headings. Runs come from
  `schemeCellRuns`; a cell it cannot read keeps its plain text as one run.
  `unassigned` lists the lines no row took. Labels, `maximum_marks`,
  `answer_text`, `guidance_text` and `rules` are untouched.
- **Also:** a page whose own header is not read left answers in the question
  column, and the label pattern did not finish on such a sentence (Biology
  P3 N20 HL, page 8: the reading never returned). A label longer than 30
  characters is now refused before the pattern.
- **Notes read as maths:** the notes are italic, and the notation reader took
  their words for letters of a formula ("$AcceptNO_{2}^{+}$", "$useof$",
  Chemistry P2 M17 TZ1 HL 7(c); 40 note cells and 6 answer cells of the 96
  samples). A cell with a formula that spells a word of four letters or more
  outside `\text`, `\ce`, `\pu` and a subscript keeps its plain text. So does
  one that took a bold word for bold letters ("0.15 OR 0.065", Physics P2 M21
  TZ1 HL 1(c)) or holds misdecoded Cambria Math letters.
- **Also, rotated pages:** schemes whose landscape pages are set through
  /Rotate 90 (Chemistry M17 and M18, Biology N16 and N18) report the table
  across the print: each reported row is a printed column. They gave no
  entries (Chemistry P2 M18 TZ1 HL: 0, now 59) or a handful through the
  running-text reader (Biology P2 N16 HL: 8, now 31). The table is now turned
  into reading coordinates before the rows are read; upright pages are
  untouched.
- **Open:** Word equations set in Cambria Math (Physics N24, M25; Chemistry
  M22, N22) arrive from `page_text` with each letter doubled as a Hangul
  syllable ("푇푇 = 150 ≪푠푠≫", Physics P2 N24 HL 1(b)) and runs of letters
  collapsed to the first; plain text and runs both show it. A fraction with
  guillemets inside ("I «= 8.5×10³/240» = 35 «A»", Physics P2 M17 TZ1 HL
  4(a)(i)) stays in rows. A table inside the answers cell is read row by row
  (Chemistry P2 M22 TZ1 HL 1(g)). Print of a row continued above a page's
  table is not in any row (Physics P2 N24 HL page 7, 3(c)): it is listed in
  `unassigned`. The running-text schemes to 2015 have no points yet. The
  covers of the rotated schemes are not identified (`ib_metadata`: "Missing
  printed syllabus", Chemistry P2 M18 TZ1 HL), so the importer still refuses
  them before the table is read. Ticks set on a drawing give points without
  print and without a figure note (Chemistry P2 M18 TZ1 HL 1(e)(ii)). Loose
  subscripts stay loose where the row is not read ("«K =» 2 × 10⁻⁹ / c").
### Round of 2026-12-25 (branch `night-r11l`): older mark schemes printed as outlines

- **Fault:** the unruled mark schemes of 2002–2016 (sciences: 9702, 0625,
  0653, 0654, 9700) fell to the plain fallback: one lump of text a part, no
  marking points, formulas flattened ("5n2", a fraction in three lines).
- **Now (`scheme_layout` 12, `scheme-outline.js`):** read into the modern
  shape, variant `outline_points`: a point for each printed mark (B1, M1,
  "[1]"), labels carried down ("3(b)(ii)"), totals, cell runs from the scheme
  notation reader. Each printed line is read by itself; a fraction built on a
  drawn bar is one formula with its line; statements set side by side stay
  apart (four blanks); a word raised as a power is kept as text in the power.
  A document it cannot follow goes to the fallback as before.
- **Checked:** 60 sample schemes: 40 are taken, 15 are answer keys, 2 stay
  indented outlines and 3 (9701 practical papers of 2007–2014) stay
  unresolved. Pages compared with their reading: 9702 w07 Paper 4 Q7, 9702
  w08 Paper 2 Q7–8, 0654 s14 Paper 23 Q1–2. The 391 modern schemes of
  round 10 read the same, entry for entry.
- **Mended (`glyphs` 36):** an equation font whose code "R" draws "=" and
  whose code "=" draws nothing read "resistance R voltage/current" and
  "==R12/80R0.15" (0654 s14 Paper 23 1(d)(iii), PDF p2; 5(c), PDF p4). The
  shape is a reviewed outline (awaiting the owner's confirmation); in a font
  a reviewed outline shows to print other than its codes, a glyph that draws
  nothing is a blank. Now "resistance $=\frac{\text{voltage}}{\text{current}}$ ;
  $=\frac{12}{80}=0.15$". In the 77 papers and the 60 older schemes only that
  scheme uses either; golden 627/627.
- **Open:** "±2°" set as
  an underlined + reads "+2°"; "(a) – (e)" loses "(a)"; 9702 s12 Paper 31
  2(f) is one lump. Two columns of working beside each other can run
  together where one holds a fraction (9702 w08 Paper 2 7(b)(ii)). 9701
  ruled practical schemes are not read.
### Round of 2026-12-25 (branch `night-r11k`): the older ruled mark schemes

- **Fault:** mark schemes of about 2002 to 2016 print no Question | Answer |
  Marks heading, so the grid reader found nothing and the legacy readers kept
  one plain text per part: maths flattened, no marking points, parts merged
  or missing.
- **Now:** `scheme-ruled.js` (scheme_layout 12) reads the ruled tables of
  9709, 9231, 0580, 0606 and 0607 into the entries of the modern reader
  (variant `ruled_points`, method `ruled_columns`). Columns come from the
  ruled uprights and their print (labels, mark codes, totals, text; marks set
  at the right of the answers with no rule get a column of their own).
  Labels come from their column or from the head of an answer's line
  ("(ii) …", "5 (i) …", a number at the margin), with "11 EITHER"/"OR",
  "12E", "11 (e)" as 11E and 11O; "4" then "(ii)" makes the first 4(i);
  "2 (i) (ii)" is entered under 2(i) with `joint_label`. Each mark takes the
  lines it stands beside; "[4]", "(4)", a Part Marks column, "Total: 7" and
  a total at the end of the notes are printed totals, never summed marks.
- **Left to the plainer readers (null):** no ruled table with marks beside
  print; question numbers that do not run on from 1 (two papers or two
  sections in one file: 0580 w08 Paper 2, 0607 s14 Paper 61, 0607 w13
  Paper 6); a page after the first table without one; too few entries with
  marks.
- **Checked:** 80 schemes of 2002 to 2016: 48 read here, 13 by the modern
  grid as before, 19 by the legacy readers. One page each of eleven schemes
  against its rendering (9709 s05 P6, w07 P5, w13 P41; 9231 s09 P2, w11 P13,
  w16 P22; 0580 s11 P13, w13 P42; 0606 w07 P1, s15 P11; 0607 s11 P31), entry
  by entry. Three schemes the reader does not take are unchanged apart from
  the version. The sets of modern schemes were not run here.
- **Still open:** matrices and tall brackets set in Symbol pieces, and dotted
  letters, stay plain rows (9231 w11 Paper 13 Q3, Q4; 0606 w07 Paper 1 Q1;
  0606 s15 Paper 11 3(ii)); a root closed before its bracket reads
  "\sqrt{(12^{2}-9}^{2}" (0580 s11 Paper 13 Q11). Where marks and working
  do not stand line by line the working goes to the first mark (0606 w07
  Paper 1 6(i)). A notes box under the last question joins it (0606 w07
  Paper 1). Older schemes with a modern heading stay with the grid reader,
  some badly (0580 w15 Paper 42: two entries).

### Round of 2026-12-25 (branch `night-r11-all`): runs of everything joined

`night-r11` (c, d, e, h) with i, k, l, m, n, o and p merged. Two conflicts by
hand: a glyph that draws nothing (l's rule and m's rule both kept, m's first);
`readScheme` tries the modern grid, then the ruled tables (`scheme-ruled.js`),
then the outlines (`scheme-outline.js`), then the legacy fallback.

- **The 77, held-out 48, older 90:** every line stands in the output of
  `night-r11`, of m or of n, but for six lines where m's sign and n's join meet
  in one line. Failures as before (three French IB papers; 0580 w07 P1, w08
  P01). Golden 616 of 627: the eleven lines of n's entry, each now inside its
  whole sentence or with its bullet; to be confirmed again before a merge.
- **391 modern schemes:** identical to `night-r11`.
- **Older schemes:** l's 60 samples: 40 outlines as before, and 9701 w14 P42
  (unread before) goes to the ruled reader with 49 entries, not looked at; 12
  entries differ from l alone: ⩽ where "Y" stood (0625 s14 P32 6(a), from m)
  and plain statements typeset by e's band rule, which also parts "v = 0 + at"
  into `v=0+` and "at" (9702 s16 P22 1(b)(i)) and sets a unit as letters
  (`(9.8\pm 0.4)ms^{-2}`, 9702 w09 P22 1(c)(ii)): the open fault of the entry
  "runs of the joined engine". k's 80 samples: 48 ruled as before, 13 modern,
  9 of those k left to the fallback are taken as outlines (not looked at), 4
  are refused by the cover check of the command line, as in k's baseline.
- **Not run:** dev 400, the IB scheme samples of o and p on the joined engine
  (their code is untouched by the others, but `glyphs`, `page_text` and
  `scheme_notation` beneath them changed), a browser.
- **Confirmed lines, 2026-12-26:** the owner looked at the eleven lines beside
  the print. Ten are right as now read and are the confirmed lines from here
  on. One is wrong, **open:** 9709 s17 P31, p12: "in the form x + iy" should be
  a formula with an upright i (`$x + \pu{i}y$`, the owner's text); it is read
  as plain text. The confirmed line holds the owner's text, so the check reads
  626 of 627 until this is mended.

### "x + iy" left as plain text beside its typeset x and y (written_notation 76, mcq_notation 47)

- **Status:** fixed, awaiting review (branch `night-r11-all`). Found by the
  owner on the line check page, 2026-12-26.
- **Component:** written_notation, mcq_notation (inline-math.js
  italicVariables).
- **Example:** 9709 s17 Paper 31, p12: "find in the form x + iy, where $x$ and
  $y$ are real". The i is printed upright, so the expression broke at it and
  only the lone letters after it were set.
- **Now:** an upright i, not bold, of the line's size, set tight before a
  single italic letter and after a sign (= + − or an opening bracket) is the
  imaginary unit: "in the form $x+\mathrm{i}y$". The 77 papers: four lines
  changed, all this construct (9709 s17 P31; w11 P32 p3; w19 P33 p10 and
  p11 "$a+\mathrm{i}b$"); confirmed lines 627 of 627 after the four were
  rewritten (three of them not looked at again by the owner).
- **Open:** an i after its factor stays plain ("1 − (2√6)i", 9709 w11 P32;
  "3 + 2i"). The four IB papers whose copies lay in the cleared scratch folder
  were not read in this run; held-out, older and dev sets not run.

### Round of 2026-12-26: the owner's answers on the check page (localhost:4190)

- **Upright i:** the three other lines with "x + iy" / "a + ib" (9709 w11 P32,
  w19 P33) are right as now read; they are confirmed lines.
- **Joined sentences:** 0580 s05 P1 Q18 and 9709 s11 P61 Q4(iii) are right as
  one paragraph.
- **Sign shapes:** 35 of the 38 outlines added in this round are confirmed
  (comments in glyph-outlines.js). Not shown rightly, still awaiting: the tall
  "(" and ")" of MathematicalPi-Three (the card outlined the bracket of a part
  label on that page) and the "≠" struck through "=" (no card).
- **Open, from the same answers:**
  - 0625 s05 Paper 5, p4 (c): "R = V/I." is stored "$--I$." (the formula is
    misread; the stop joined to it is right).
  - 0606 w09 Paper 2, p3 2(ii): should read "Find the coefficient of $x^3$ in
    the expansion of $(1 + x)^2(2-\frac{x}{2})^6$."; stored "x3 … (l + x)2 ²
    – $\frac{x}{2}$." with two unread bracket pieces.
  - A Greek letter that stands for a quantity should be set as maths, in
    italic, with the expression it belongs to: θ (0606 w11 P22 p9, 0625 s05 P5
    p2, 0606 s13 P13 p10, 0606 w16 P11 p10), $\mu_0$ and $\epsilon_0$ (9702
    w05 P4 p2). The owner's note on most signs: the sign is right but is part
    of a longer expression, which the cards did not show whole; those
    expressions have not been checked.

### Round of 2026-12-26: the owner's answers on the whole expressions (check page)

28 stored blocks around the signs known by their shape, each shown whole beside
the print: 11 right, 16 wrong, 1 not answered (0606 w04 P2 p4, "f: x ↦ |x² − 8x
+ 7|"). The shapes of the tall "(" ")" and of "≠" are confirmed by these cards.
The owner's texts are in `/home/node/peep-line-check/answers.json`.

- **Open: a Greek letter for a quantity left as plain text.** θ should be
  `$\theta$`: 0625 s05 P5 p2 ("the temperature θ"), 9709 s08 P3 p3 ("where θ
  takes all values"), and the labels 0606 w11 P22 p9, 0606 s13 P13 p10, 0606
  w16 P11 p10 ("θ rad").
- **Fixed since (see "A function's name printed upright written italic" and
  the mapping entry):** "$y=f(x)$" (0580 w10 P43 p10) and "f : x ↦ 2x² – 20x +
  37" (0606 s12 P21 p14).
- **Fixed since (see "An integral in a sentence left as plain text"):**
  "∫x² ln xdx." (0606 w04 P1 p4) and "find ∫xlnx dx." (0606 s12 P21 p6).
  Their d is still italic, as in every integral Peep writes.
- **Fixed since (see "Figures between tall modulus bars read as scripts"): a
  modulus with scripts gone astray.** "Solve the equation |²x ⁺¹⁰| =
  7." for `$|2x+10| = 7$` (0606 w10 P21 p3): figures between tall bars are
  taken for scripts.
- **Fixed since (see "A fraction bar printed as dashes left as text"): tall
  brackets around a fraction in pieces.** "logp (X²" / "Y )," for
  `$\log_p(\frac{X^2}{Y})$` (0606 s10 P22 p5).
- **Fixed since (see "Formulas of a list parted by a comma before a
  number"): vectors in upright bold left plain beside a typeset one.** "i + 9j,
  5i − 3j and $k(\mathbf{i}+3\mathbf{j})$" (0606 w04 P1 p3): the first two
  should be bold vectors too.
- **Open: a modulus of a vector inside a figure.** `$|\overrightarrow{AB}|$`
  is in no text (0580 s14 P43 p8).
- **Wish:** bold words of a sentence are stored (typography), the R in "label
  the region R" as bold text; the owner wrote it as a bold maths letter (0580
  s11 P23 p6). "$\pu{1.0 kΩ}$": the owner wrote `k\Omega`; it draws the same.

### A Greek letter for a quantity left as plain text (written_notation 76, mcq_notation 47)

- **Status:** fixed, awaiting review (branch `night-r11-all`). Ruled by the
  owner on the check page, 2026-12-26.
- **Component:** written_notation, mcq_notation (inline-math.js
  italicVariables).
- **Examples:** 0625 s05 Paper 5, p2: "the temperature θ of the hot water";
  9709 s08 Paper 3, p3: "where θ takes all values in the interval
  $-\pi<\theta\le \pi$"; 0606 s13 Paper 13, p10: "θ rad" beside a diagram.
- **Cause:** a lone variable had to be a Latin letter whose glyph is italic.
  Greek letters come in Symbol and pi fonts that show no slant.
- **Now:** a lower-case Greek letter set as a run of its own, of the line's
  size and not bold, is a variable like an italic Latin one, under the same
  tests (no letter touching it, scripts taken with it): "$\theta$", "roots
  $\alpha$, $\beta$, $\gamma$", "in terms of $\pi$", "mean $\mu$". Kept
  plain: a letter before a hyphen and a word or before particle, ray, decay,
  bond and like words ("α-particles"), and one named in words before its
  bracket ("alpha (α) particles", "sigma (σ) and pi (π) bonds").
- **Runs:** the 73 readable papers of the 77: 89 lines changed in 29 papers,
  each read; all are these letters. Seven were confirmed lines (roots α, β, γ
  in four 9231 papers, "in terms of π", two with θ): rewritten, and all seven
  confirmed right by the owner on the check page, 2026-12-26. Confirmed lines 627 of 627.
- **Open, seen in those lines:** a letter with a raised script in its own run
  stays plain beside a set one ("$\alpha^{-1}$, β⁻¹, γ⁻¹", 9231 s20 P13 p2);
  pieces of unbuilt formulas and axis labels now hold a set π ("1 $\pi$" for
  ⅓π, 9709 s25 P12 p6; "$\pi$)⁴", 9709 w24 P32 p6): as loose as before; a lone
  "α" block in a decay question is set as a variable (0625 s25 P42 p18). Table
  cells are not reached (the θ in the instruction table of 0625 s05 P5 p2 was
  stored as a table). Held-out, older and dev sets not run.

### A mapping in a sentence left as plain text (written_notation 76, mcq_notation 47)

- **Status:** fixed, awaiting review (branch `night-r11-all`). Ruled by the
  owner, 2026-12-26: "f: x ↦ |x² – 8x + 7| should be in latex".
- **Component:** written_notation, mcq_notation (inline-math.js
  expressionSpans).
- **Examples:** 0606 w04 Paper 2, p3: "f: x ↦|x² – 8x + 7 |"; 0606 s12 Paper
  21, p13: "f : x ↦ 2x² – 20x + 37", "g : x ↦ 5(x – 4)² + q", "h : x ↦ ln x";
  9709 s09 Paper 1, p3: "f : x ↦2x² −12x + 13".
- **Cause:** the arrow was no sign the sentence reader knew, the upright name
  and its colon were unread, and so was a modulus bar. (Displayed mappings
  were already read, written-display.js.)
- **Now:** ↦ is a relation (\mapsto); a single letter before a colon, a
  variable and the arrow is the mapping's name (upright: \mathrm{f}; italic
  if printed so) and the colon joins it; a bar after a sign or at a run's
  start, with a closing bar after a letter, digit or bracket before any stop,
  opens and closes as a bracket: "$\mathrm{f}:x\mapsto |x^{2}-8x+7|$",
  "$\mathrm{h}:x\mapsto \ln x$".
- **Runs:** the three papers above, each mapping line read. The 73 readable
  papers of the 77: two lines changed (9709 s09 P1), both right; no confirmed
  line changed.
- **Open:** 0606 w04 P2 prints no space character after the closing bar, so
  the formula touches the next word ("…+7|$for the domain"). Function names
  elsewhere stay as they were ("$y=f(x)$" italic, "gh($x$) = 12" plain).
  Held-out, older and dev sets not run.

### An integral in a sentence left as plain text (written_layout 98)

- **Status:** fixed, awaiting review (branch `night-r11-all`). Ruled by the
  owner on the check page, 2026-12-26.
- **Component:** written_layout (written-display.js integral, algebraAt,
  expression, displayRows).
- **Examples:** 0606 s12 Paper 21, p6: "Hence, or otherwise, find ∫xlnx dx.";
  0606 w04 Paper 1, p4: "∫x² ln xdx."
- **Cause:** three gates. (1) An integrand word had to begin or end with a
  function's name: "xlnx" does neither. (2) The sign had to be 1.5 lines
  high: the 2004 paper's is 16 pt beside 11 pt text. (3) On 0606 w04 P1 the
  table finder makes a one-column frame of each page's background bands, and
  lines inside a table are not read for formulas, so no formula on those
  pages was read.
- **Now:** a name set tight between two letters is an integrand word, and an
  upright name after italic letters is written as the function (x\ln x); the
  sign may be 1.4 lines high; a table with no row of two cells is a frame and
  hides nothing. "$\int x\ln x\,dx$", "$\int x^{2}\ln x\,dx.$".
- **Runs:** the two papers, every changed line read: 0606 w04 P1 also gains
  "$3^{4x}\times (\frac{1}{9})^{y-1}=81.$" (was three pieces with the power
  astray) and three rows now set as equations with the same reading. The 73
  readable papers of the 77: no line changed.
- **Open:** the d of dx is printed upright in these papers and written
  italic (\,dx), as in every integral Peep writes; changing it changes
  confirmed lines and needs the owner's ruling. The corpus holds no other
  paper with background-band frames, so the frame rule is seen on one paper.
  Held-out, older and dev sets not run.

### A function's name printed upright written italic (written_notation 76)

- **Status:** fixed, awaiting review (branch `night-r11-all`). Ruled by the
  owner on the check page, 2026-12-26 (0580 w10 Paper 43: "y = f(x)" wants an
  upright f).
- **Component:** written_notation (inline-math.js uprightFunctionNames, called
  from kernel.js after the formula readers).
- **Examples:** 0580 w10 Paper 43, p10: "$y=f(x)$"; 9709 s09 Paper 1, p4:
  "Express $f(x)$ in the form"; 0580 s21 Paper 41, p18: "$f(x)=3-2x$",
  "Find $f^{-1}(x)$".
- **Cause:** every reader wrote the name as a bare letter, which LaTeX sets
  italic. Cambridge prints f, g, h, p, E and P upright before their bracket.
- **Now:** one pass over a page's formulas: a single letter before "(" (with
  ⁻¹ or primes between) is \mathrm{…} when every glyph of that letter inside
  the formula's box is upright and not bold; where the box holds only part
  of the formula (the x of f⁻¹(x)), the letter is looked for on its row just
  before the box. Chemistry (\pu, \ce) is left alone.
- **Runs:** 0580 w10 P43 read. The 73 readable papers of the 77: 75 lines
  changed in 18 papers; with the new \mathrm removed they equal the old lines,
  so nothing else moved. Letters made upright: f, g, h, j, p, E, P. Ten were
  confirmed lines: rewritten, and put on the check page ("Upright function
  names"): the owner confirmed nine, 2026-12-26; "$\mathrm{P}(Y>2)$" (9709 s23
  Paper 62, p3) is unanswered. Confirmed lines 627 of 627 after rewriting.
- **Open:** names left as plain text are untouched ("Find f(-5).", "hf($x$) +
  g($x$)."). Multiple-choice papers and mark schemes do not run this pass.
  Held-out, older and dev sets not run.

### Figures between tall modulus bars read as scripts (written_notation 76)

- **Status:** fixed, awaiting review (branch `night-r11-all`). Ruled by the
  owner on the check page, 2026-12-26.
- **Component:** written_notation (scripts.js largest; inline-math.js
  italicVariables, expressionSpans).
- **Example:** 0606 w10 Paper 21, p3: "Solve the equation |²x ⁺¹⁰| = 7." for
  |2x + 10| = 7.
- **Cause:** the bars are 16 pt beside 11.5 pt text on a lower baseline. The
  line's full size was taken from the bars, so the figures were small and
  raised: scripts. The same size kept x from being a variable and the run
  from being a formula.
- **Now:** a span of bars alone, like one of enlarged brackets alone, sets no
  size in a line of words, in all three places; the bars then open and close
  the formula (mapping entry): "Solve the equation $|2x+10|=7$."
- **Runs:** the paper's line read; 0606 w04 P2 (mappings with a modulus)
  unchanged apart from upright names. The 73 readable papers of the 77: no
  line changed.
- **Open:** held-out, older and dev sets not run.

### A fraction bar printed as dashes left as text (written_layout 98)

- **Status:** fixed, awaiting review (branch `night-r11-all`). Ruled by the
  owner on the check page, 2026-12-26 (0606 s10 Paper 22: log_p(X²/Y)).
- **Component:** written_layout (written-math.js dashRules, called from
  kernel.js before the page is laid out).
- **Examples:** 0606 s10 Paper 22, p5: "logp (X²" / "–––" / "Y )," and "dy" /
  "–– =" / "dx"; 0606 s10 Paper 21, p4: "= ––––– – –––––." with "1", "sin² x",
  "1", "cos² x" as lines of their own; 0606 s10 Paper 12, p6: "$--=8\cos
  2x$".
- **Cause:** the 2010 0606 papers print each fraction bar as en dashes in
  the text font. No reader takes text for a rule, so numerator, bar and
  denominator stayed three lines, and the brackets round them were never
  joined.
- **Now:** a line, or a line's first span, of two or more dashes alone, no
  wider than 80 pt, with ink over it and under it within 1.6 em, is taken out
  of the page's text and added to its paths as a filled bar at the dashes'
  level; the fraction readers then treat it as a drawn bar. It is never
  artwork. "$\log _{p}(\frac{X^{2}}{Y})$", "$\frac{dy}{dx}$ =", "Prove that
  $(\cot x+\tan x)(\cot x-\tan x)=\frac{1}{\sin ^{2}x}-\frac{1}{\cos
  ^{2}x}$", "$\frac{d^{2}y}{dx^{2}}=0.$", "A curve is such that
  $\frac{dy}{dx}=6\mathrm{e}^{3x}-12$."
- **Runs:** 0606 s10 Papers 22, 21 and 12 with and without the rule, every
  changed line read. Eight other older papers (0606 w10 P21 and P22, w09 P2,
  s09 P2, w11 P22, s13 P13; 0580 s11 P23; 9709 s08 P3) and the 73 readable
  papers of the 77: no line changed.
- **Open, 0606 s10 P22:** its drawn root signs are not read, on this branch
  or before, so "a√6 / b" is now "$\frac{a6}{b}$" (was "a  6", "––––", "b")
  and "16/√2" stays "$\frac{16}{2}$": wrong formulas. Q9's fractions over
  (4x + 12) to the power 3/2 and Q1's integral are still in pieces, now
  without their dash lines. "logp $X$ = 6" and "logY $X$" keep a plain
  subscript. Held-out, older and dev sets not run.

### A filled root sign with its overbar traced in pieces not read (page_text 43, written_notation 76)

- **Status:** fixed, awaiting review (branch `night-r11-all`). Asked by the
  owner, 2026-12-26, after the dash-bar entry above.
- **Component:** page_text (radicals.js filledRadical); written_notation
  (inline-math.js expressionSpans, a root's coefficient).
- **Examples:** 0606 s10 Paper 22, p4: "$\frac{16}{2}$" for 16/√2, "7  3" for
  7√3, "$\frac{a6}{b}$" for a√6/b, "$c$  $d$" for c√d; 0606 s10 Paper 21,
  p4: "$y=x^{2}+64x$" for y = x² + 64√x.
- **Cause:** the sign is one filled path: hook and rise, the overbar as a
  thin rectangle, then one or two short rectangles traced again inside that
  bar. Each rectangle had to reach past everything before it, so the short
  ones refused the whole sign, and its radicand was read without a root.
- **Now:** a rectangle lying inside the bar already drawn, at its height and
  not left of the rise, is passed over. A root set after its coefficient
  across the two spaces left for a drawn sign is one term. "$\frac{16}{\sqrt{2}}$",
  "$7\sqrt{3}$", "$\frac{a\sqrt{6}}{b}$", "$c\sqrt{d}$", "$y=x^{2}+64\sqrt{x}$".
- **Runs:** 0606 s10 P22 and P21, every changed line read; 0606 s10 P12, w10
  P21, w09 P2, s13 P13 and 9709 s08 P3: no line changed. The 73 readable
  papers of the 77: no line changed.
- **Open, 0606 s10 P22:** Q9's fractions over (4x + 12) to the power 3/2 and
  Q1's integral are still in pieces; "logp $X$ = 6" and "logY $X$" keep a
  plain subscript. Held-out, older and dev sets not run.

### A logarithm's letter base left as plain text (written_notation 76)

- **Status:** fixed, awaiting review (branch `night-r11-all`). Asked by the
  owner, 2026-12-26.
- **Component:** written_notation (inline-math.js lineScripts,
  expressionSpans).
- **Examples:** 0606 s10 Paper 22, p5: "Given that logp $X$ = 6 and logp $Y$
  = 4", "logY $X$."
- **Cause:** a lowered letter was a subscript only on a symbol (one letter
  that ends no word) or a number; "log" is neither. (A digit base, log₂3,
  was already read.)
- **Now:** one italic letter lowered on an upright "log" is its base
  (\log _{p}); that span is a function's name in the expression pass, and
  with one term after it is a formula by itself: "Given that $\log _{p}
  X=6$ and $\log _{p} Y=4$", "$\log _{Y} X$."
- **Runs:** the paper's two lines read. 0606 s10 P21 and P12, w10 P21, w09
  P2, s13 P13, 9709 s08 P3 and the 73 readable papers of the 77: no line
  changed.
- **Open:** the corpus holds no other letter-base logarithm, so the rule is
  seen on one paper. Held-out, older and dev sets not run.

### Fractions and integrals of 0606 s10 Paper 22 left in pieces (written_layout 98)

- **Status:** fixed, awaiting review (branch `night-r11-all`). Asked by the
  owner, 2026-12-26.
- **Component:** written_layout (written-display.js expression, integral).
- **Examples:** 0606 s10 Paper 22, Q9 (p5): "Given that y = (x + 2)/(4x +
  12)^½, show that dy/dx = k(x + 4)/(4x + 12)^{3/2}" and "Hence evaluate
  ∫₁¹³ (x + 4)/(4x + 12)^{3/2} dx" were fifteen lines; Q1 (p3): "Find ∫(2 +
  5x − 1/(x − 2)²) dx" was "1" and "(² + 5x ⁻ (x – 2)2) dx." with "Find"
  lost.
- **Cause:** after the dash bars became rules (entry above), three gates
  were left. (1) "½" as one glyph was no character of an expression, so a
  denominator ending in it was refused. (2) The paper's integral sign comes
  from a pi font whose box is 2.5 times its size and stands 4 pt under the
  row: too tall and too low for the sign test. (3) The sign took the tall
  "(" after it for its row, and everything else was then small ink.
- **Now:** ½ ⅓ ⅔ ¼ ¾ are read as fractions; a sign whose box is over 2.9
  rows tall is accepted by its size (1.4 to 2.2 of the row's, at most 0.4 em
  under it); a lone bracket is no row. "Given that
  $y=\frac{x+2}{(4x+12)^{\frac{1}{2}}}$, show that
  $\frac{dy}{dx}=\frac{k(x+4)}{(4x+12)^{3/2}}$, where $k$ is a constant to be
  found.", "Hence evaluate $\int_{1}^{13}\frac{x+4}{(4x+12)^{3/2}}\,dx$.",
  "Find $\int(2+5x-\frac{1}{(x-2)^{2}})\,dx$."
- **Runs:** the paper with every changed line read against a render of Q1
  and Q9. 0606 s10 P21 and P12, w10 P21, w09 P2, s13 P13, w04 P1, s12 P21,
  9709 s08 P3 and the 73 readable papers of the 77: no line changed.
- **Open:** the two powers are written as printed, one as a built fraction
  and one with a solidus. Q8(b) of the paper still looks wrong ("⁹." and
  "$(x^{2}+-2-x)$"; the page was not looked at). Held-out, older and
  dev sets not run.

### A dash bar read into one line with its fraction (written_layout 98)

- **Status:** fixed, awaiting review (branch `night-r11-all`). Asked by the
  owner, 2026-12-26.
- **Component:** written_layout (written-math.js dashRules).
- **Examples:** 0606 s10 Paper 22, Q8(b) (p5): "⁹." and "in the expansion
  of $(x^{2}+-2-x)$" for (x² + 2/x)⁹; 0606 s10 Paper 21, p3: "when $y$––"
  / "$x^{2}$" for y/x².
- **Cause:** MuPDF put the bar's two dashes, the numerator over them and the
  denominator under them into one line ("–2–x"), so the dashes were no line
  or span of their own and the first dash rule passed them by.
- **Now:** inside any line, two or more dashes touching on one baseline,
  with a baseline no more than 0.6 em over the bar and one no more than 1.2
  em under it (prose lines above and below stand further off), are taken
  out of the line's glyphs and spans and added as a bar. "Find the term
  which is independent of $x$ in the expansion of
  $(x^{2}+\frac{2}{x})^{9}$.", "when $\frac{y}{x^{2}}$ is plotted against
  $x^{3}$".
- **Runs:** 0606 s10 P22, P21 and P12, every changed line read, Q8(b)
  against a render. 0606 w10 P21, w09 P2, s13 P13, w04 P1, s12 P21, 9709
  s08 P3 and the 73 readable papers of the 77: no line changed.
- **Fixed since (see "Figure labels that lost their dashes and gained no
  fraction"):** labels inside a figure were not read for fractions, so two lost
  their dashes and gained nothing: "$B$   π––4 , 7" is now "$B$   π4 , 7"
  (0606 s10 P12 p6, for B(π/4, 7)) and "–y–" is "$y$" (0606 s10 P21 p3). A
  bar of one dash is not taken ("π–4, 7)." for (π/4, 7), 0606 s10 P12 p6).
  Held-out, older and dev sets not run.

### A fraction bar of one dash read as a minus sign (written_layout 98)

- **Status:** fixed, awaiting review (branch `night-r11-all`). Asked by the
  owner, 2026-12-26.
- **Component:** written_layout (written-math.js dashRules; written-display.js
  algebra, algebraAt).
- **Examples:** 0606 s10 Paper 12, p6: "point $B$ (" / "π–4, 7). The line
  $y=5$ meets" for B(π/4, 7); p4: "$y=6-3-x$" for y = 6 − 3/x. 0606 s10
  Paper 22, p3: "$V=4-3\pi r^{3}$" for V = 4/3 πr³ and "1–π" for 1/π. The
  two "=" lines were wrong maths, not only loose text.
- **Cause:** a short fraction's bar is one en dash, with numerator and
  denominator set on its middle in the same line. The dash rules wanted two
  dashes; and a fraction standing before a relation that the display reader
  does not read was never placed in its sentence.
- **Now:** one dash is a bar when a glyph stands on its middle (within 0.25
  em) with its baseline no more than 0.6 em over the bar, and another no
  more than 1.2 em under it. Where no relation of a row reads, a fraction
  before the first of them is read alone, taking nothing beside it.
  "$V=\frac{4}{3}\pi r^{3}$", "a constant rate of
  $\frac{1}{\pi}\pu{cm s-1}$", "$y=6-\frac{3}{x}$", "the point B
  ($\frac{\pi}{4}$, 7). The line $y=5$ meets".
- **Runs:** 0606 s10 P12, P22 and P21, every changed line read. Ten other
  older papers (0606 w10 P21 and P22, w09 P2, s09 P2, w11 P22, s13 P13, w04
  P1, s12 P21; 9709 s08 P3; 0580 s11 P23) and the 73 readable papers of the
  77: no line changed by this.
- **Fixed since:** in "the point B ($\frac{\pi}{4}$, 7)" the B had lost its
  variable marking: a variable before a bracket and a Greek letter was held
  back as a term of an expression that then did not read. A capital before
  the bracket of coordinates whose first is a formula already set is now
  marked alone ("the point $B$ ($\frac{\pi}{4}$, 7)"; inline-math.js
  placeLineItems; the 73 corpus papers and five older papers unchanged).
- **Fixed since:** the figure label "$B$   π4 , 7" (0606 s10 P12).
- **Fixed since (see the next entry):** the logarithm-base rule on 0606 s09
  P2 read "$\log _{p} X=9$" but left "$\log _{p}$Y = 6" and "$\log _{p}$
  (XY )," in two pieces; they now read "$\log _{p} Y=6$" and "$\log _{p}
  (XY)$,". Held-out, older and dev sets not run.

### Logarithms with a letter base in pieces, 0606 s09 Paper 2 (written_notation 76, written_layout 98, page_text 43)

- **Status:** fixed, awaiting review (branch `night-r11-all`). Asked by the
  owner, 2026-12-26.
- **Component:** written_notation (inline-math.js expressionSpans);
  written_layout (written-display.js algebra, algebraAt, displayRows);
  page_text (radicals.js filledRadical).
- **Examples:** 0606 s09 Paper 2, Q7 (p4): "$\log _{p}$Y = 6"; "$\log _{p}
  X$ ," with a stray figure for log_p √X (wrong maths: the root was the
  figure); "1" / "$\log _{p}$ (" / "X) ," for log_p(1/X); "$\log _{p}$ (XY
  ),".
- **Cause:** four. (1) An italic letter in a span with its "=" ("Y = ") is
  no marked variable, so nothing followed the base. (2) The radical's
  overbar ends in a sliver of five points, which refused the filled sign.
  (3) The fraction in tall brackets did not read with "logp (" beside it,
  and the row was then dropped whole; read alone it was still refused
  because the row's "logp" carries a letter script that the display reader
  read on the tall bracket's size. (4) "(XY)" after the base was no formula
  without an operator.
- **Now:** one or two italic letters after a base, or in its bracket, are
  its argument, and the base with its bracket is a formula; a bar piece of
  four to six points is taken by its box; a fraction in a row that did not
  read is read alone, taking nothing beside it; a word in a piece whose
  largest glyph is a bracket is read on its own largest glyph. "Given that
  $\log _{p} X=9$ and $\log _{p} Y=6$, find", "$\log _{p} \sqrt{X}$ ,",
  "$\log _{p}$ ($\frac{1}{X}$),", "$\log _{p} (XY)$,".
- **Runs:** the paper's Q7 read against a render. The 73 readable papers
  of the 77: one line changed, 0580 s25 P22 p16 "$y$ ∝ $\frac{1}{\sqrt{x}}$"
  (was three lines; a gain, no confirmed line). A first, broader form of
  the word rule made 9709 w19 P33 p18 "$y=e^{\cos }x\sin ^{3}x$" (wrong);
  narrowed to bracket pieces, that line is as before ("$y$ = ecos x sin³x",
  still plain and wrong). Twelve older papers: 0606 s10 P22 "$\frac{1}{\pi}$
  $\pu{cm s-1}$" now two formulas (was one); the rest unchanged.
- **Fixed since:** log_p(1/X) was two formulas with the brackets as text
  between (see "A logarithm parted from its bracketed fraction").
  Held-out, older and dev sets not run.

### A function raised on e left as plain text (written_notation 76)

- **Status:** fixed, awaiting review (branch `night-r11-all`). Asked by the
  owner, 2026-12-26.
- **Component:** written_notation (inline-math.js lineScripts).
- **Example:** 9709 w19 Paper 33, p18: "the graph of $y$ = ecos x sin³x for
  $0\le x\le \pi$" for y = e^{cos x} sin³ x.
- **Cause:** a raised script of letters had to be italic and one letter
  long; "cos" is upright, three letters, and its x is another span.
- **Now:** an upright function name raised on an upright e that ends no
  word, set against it, with one italic letter after it at the same size and
  level, is the exponent: "the graph of $y=\mathrm{e}^{\cos x}\sin ^{3}x$
  for $0\le x\le \pi$".
- **Runs:** the 73 readable papers of the 77: this line alone changed.
  Confirmed lines 627 of 627.
- **Open:** an exponent of more than a name and one letter (e^{sin 2x}) is
  not taken by this sentence rule. Looked for a failing case, 2026-12-26:
  none in the 73 corpus papers, 116 dev papers (9709 P1 to P3, 9231, 0606)
  or 78 more 9709 Paper 3 papers of 2012 to 2024; the longer exponents met
  there are already read by the display reader ("$\mathrm{e}^{2\cos x}$",
  9709 s23 P33 p10; "$\frac{\mathrm{e}^{\sin x}}{\cos ^{2}x}$", 9709 s24 P31
  p6). No rule was added without a printed example. Held-out and older sets
  not run.

### Formulas of a list parted by a comma before a number left plain (written_notation 76)

- **Status:** fixed, awaiting review (branch `night-r11-all`). Ruled by the
  owner on the check page, 2026-12-26 (bold vectors of 0606 w04 Paper 1).
- **Component:** written_notation (inline-math.js expressionSpans).
- **Examples:** 0606 w04 Paper 1, p3: "are i + 9j, 5i − 3j and
  $k(\mathbf{i}+3\mathbf{j})$"; 9231 w23 Paper 12, p6: "α+ 1, 3β+ 1, 3γ+ 1
  is".
- **Cause:** not the bold letters, which were already vectors. A comma
  before a number is not read (it may part thousands or the values of one
  symbol), and an unread mark touching a run makes the run uncertain: so
  "i + 9j" and "5i − 3j", on either side of ", 5", both stayed plain.
- **Now:** a comma followed by a space and a number that is the coefficient
  of a symbol is a stop between two formulas: "are $\mathbf{i}+9\mathbf{j}$,
  $5\mathbf{i}-3\mathbf{j}$ and $k(\mathbf{i}+3\mathbf{j})$", "$\alpha+1$,
  $3\beta+1$, $3\gamma+1$ is".
- **Runs:** 0606 w04 P1 read. The 73 readable papers of the 77: the 9231 w23
  P12 line alone changed. Confirmed lines 627 of 627.
- **Fixed since:** the first root's 3 of 9231 w23 P12, which ended the line
  before (see "A coefficient parted from its formula by a line break of the
  file").
- **Open:** 0606 w04 P1 stores its question numbers and marks as text
  lines ("�1", "[4]", "�2"), on this branch and before. Held-out, older and
  dev sets not run.


### A coefficient parted from its formula by a line break of the file (written_layout 98)

- **Status:** fixed, awaiting review (branch `night-r11-all`).
- **Component:** written_layout (paragraphs.js joinParagraphs).
- **Example:** 9231 w23 Paper 12, p6, 3(a): "Show that a cubic equation with
  roots 3" and "$\alpha+1$, $3\beta+1$, $3\gamma+1$ is" were two blocks; the
  first root is 3α + 1.
- **Cause:** the file ends one line of text at the "3" and begins another
  with "α" at the same point of the same baseline. Lines of one row were
  joined only across a gap, so these stayed apart and the 3 was text.
- **Now:** a one-line block ending in a digit and a line of the same size
  that begins on its baseline where it ends (within 0.15 em) are one line,
  joined without a space; where a formula begins at the join with a letter
  and no other formula holds the digits, the digits lead it: "with roots
  $3\alpha+1$, $3\beta+1$, $3\gamma+1$ is".
- **Runs:** the 73 readable papers of the 77: two changed. 9231 w23 P12,
  this line. IB Chemistry May 2011 HP1 TZ2, p9 and p13: pieces of equations
  the file breaks at a coefficient now join as printed ("+ 3" / "H (g ⇋" is
  "+ 3H (g ⇋"; "2" / "NH (g" is "2NH (g"); the equations are still in
  pieces, as before. Confirmed lines 627 of 627. Held-out, older and dev
  sets not run.

### Figure labels that lost their dashes and gained no fraction (written_layout 98, glyphs 36)

- **Status:** fixed, awaiting review (branch `night-r11-all`). The two
  bracket shapes were confirmed by the owner on the check page, 2026-12-26.
- **Component:** written_layout (written-display.js displayRows and its
  row reader; written-math.js dashRules); glyphs (glyph-outlines.js).
- **Examples:** 0606 s10 Paper 21, p2, Q1: the axis label y/x² was "$y$" and
  "$x^{2}$"; 0606 s10 Paper 12, p6, Q12 EITHER: the label B (π/4, 7) was
  "$B$   π4 , 7". Both since the bars printed as dashes became rules (see
  "single-dash bar" and "dash bars" above): the dashes left the text and no
  fraction was read.
- **Cause:** (1) a fraction alone on its row needs two glyphs in each part,
  so that a letter over a letter beside an axis or a tick is not read as
  one; a bar printed as dashes was held to the same test. (2) The brackets
  of "B (π/4, 7)" are filled shapes, not text; a formula with unread drawn
  ink in it is left to the text route. (3) With the brackets read into the
  line, its spans stood in another order than its glyphs and the dashes
  were taken from the wrong places ("–" kept, "4" lost). (4) The formula
  read was "B(π/4", an open bracket, with B its factor.
- **Now:** (1) on a bar printed as dashes any fraction that reads alone is
  taken: "$\frac{y}{x^{2}}$" (stored as an equation block of the figure).
  (2) The two shapes are entered as "(" and ")" in glyph-outlines.js.
  (3) Where spans and glyphs differ in order each dash is found in the span
  that holds it, or the line is left as it is. (4) A capital before a
  bracket that opens on a fraction and closes after a comma in the text
  that follows is a point's name: the name (a variable where italic) and
  the bracket are the sentence's: "$B$ ($\frac{\pi}{4}$, 7)".
- **Runs:** 0606 s10 P12 and P21 read: these two labels alone changed (and
  the picture of P12's figure, which no longer holds the two brackets). The
  73 readable papers of the 77: no line changed. Confirmed lines 627 of
  627. Held-out, older and dev sets not run.

### A logarithm parted from its bracketed fraction (written_layout 98)

- **Status:** fixed, awaiting review (branch `night-r11-all`).
- **Component:** written_layout (written-display.js, where a display's
  formulas are gathered).
- **Example:** 0606 s09 Paper 2, p3, Q5(ii): "$\log _{p}$ ($\frac{1}{X}$),"
  for log_p(1/X).
- **Cause:** the fraction is read alone (no relation in its row) and the
  "log_p" before it as a word with a letter script; the brackets between
  stayed the sentence's.
- **Now:** a formula ending in a logarithm with its base, then "(" one
  formula ")" in the text, is one formula: "$\log _{p}(\frac{1}{X})$,".
- **Runs:** 0606 s09 P2 read: this line alone changed. The 73 readable
  papers of the 77: no line changed. Confirmed lines 627 of 627. Held-out,
  older and dev sets not run.

### A space kept between a formula and its comma (written_notation 76)

- **Status:** fixed, awaiting review (branch `night-r11-all`).
- **Component:** written_notation (inline-math.js tightStops, called from
  kernel.js after the formulas of a page are set).
- **Example:** 0606 s09 Paper 2, p3, Q5(i): "$\log _{p} \sqrt{X}$ ,".
- **Cause:** the file sets a hair's space (1.7 pt at 11.5 pt) between the X
  under the root and the comma; it stayed in the text after the formula.
- **Now:** where a formula in a text block is followed by one space and a
  comma, stop, semicolon or colon that ends its word, and the mark is
  printed less than 0.24 em from the formula's box (0.2 em at first; the
  comma after "64√x" of 0606 s10 P21 stands 0.21 em off) with no ink between, the
  space is taken into the formula's stretch of text: "$\log _{p}
  \sqrt{X}$,".
- **Runs:** 0606 s09 P2 read: this line alone changed. The 73 readable
  papers of the 77: one line changed, 0580 s25 P22 p13, "$4^{-\frac{5}{2}}$
  ." to "$4^{-\frac{5}{2}}$.". Confirmed lines 627 of 627. Held-out, older
  and dev sets not run.

### 0606 s10 Paper 22: inverse functions read as units, ⏐ modulus bars, a fraction parted from its unit (written_notation 76, written_layout 98)

- **Status:** fixed, awaiting review (branch `night-r11-all`).
- **Component:** written_notation (inline-math.js inlineQuantities,
  expressionSpans); written_layout (written-display.js).
- **Examples:** p5, Q11 OR: "fg($x$) = $\pu{g-1}$ (15)." and "which graph
  represents $\pu{h-1}$." (g⁻¹ and h⁻¹ are inverse functions, written as
  per gram and per hour); p4, Q7: "$y$ = ⏐3x + 9⏐" and "⏐3x + 9⏐= x + 6.";
  p2, Q4: "a constant rate of $\frac{1}{\pi}$ $\pu{cm s-1}$".
- **Cause:** a unit symbol with a power is notation wherever it stands
  alone, unless a bracket follows it directly; a space stood before "(15)"
  and nothing after "h⁻¹". The bars are the extension piece U+23D0, which
  the modulus rule did not know. The fraction is read by the display
  reader and the unit by the quantity reader, each a formula.
- **Now:** one letter to the power −1 is no unit before a bracket, across
  spaces, or where the question's text applies that letter to a bracket
  ("h(x)", "g⁻¹(x)"): "g⁻¹ (15)", "h⁻¹" stay as printed. ⏐ opens and closes
  a modulus as "|" does: "$y=|3x+9|$", "$|3x+9|=x+6$". A simple fraction,
  one space and a unit without a number are one formula:
  "$\frac{1}{\pi}\,\pu{cm s-1}$".
- **Runs:** 0606 s10 P22 read: these five lines alone changed. The 73
  readable papers of the 77: no line changed. Confirmed lines 627 of 627.
  Held-out, older and dev sets not run.
- **Fixed since (see "Functions composed" and "A function of one letter"),
  0606 s10 P22:** "fg($x$) = g⁻¹ (15)" was right but not one
  formula; "Find tan θ in the form". **Fixed since (see "Set
  notation left plain"):** "n(P ∪ Q)′ = 2", "A ∪ (B ∩ C′)", "$x$ ∈ ℝ".
  **Open:** "Q (x, $y$)" stays partly plain.

### A letter exponent on a product of two letters lost (written_notation 76)

- **Status:** fixed, awaiting review (branch `night-r11-all`).
- **Component:** written_notation (inline-math.js lineScripts).
- **Example:** 0606 s10 Paper 12, p4, Q7: "related by the equation  p = kvn,"
  for p = kvⁿ.
- **Cause:** a lone raised letter is a script only of a letter that ends
  no word; the v of "kv" follows another letter, so the n stayed on the
  line and the relation read no formula.
- **Now:** one raised italic lowercase letter set against the last of
  exactly two italic letters is that letter's exponent: "$p=kv^{n}$,".
- **Runs:** 0606 s10 P12 read: this line alone changed. The 73 readable
  papers of the 77: no line changed. Confirmed lines 627 of 627. Held-out,
  older and dev sets not run.
- **Fixed since (see "Vector arrows printed as one glyph"), Q3:**
  p3, "Given that OA = (−17, 25) and OB = (4,
  5), find": the vector arrows are glyphs of Wingdings3 and the tall
  brackets glyphs of another font, none with a usable code ("�"); the line
  is stored in pieces ("25) and  �", "5), find") and the arrows over AB, OC
  and AC are lost. It needs the glyphs' shapes identified (owner's
  confirmation) and an arrow printed as a glyph read as drawn ones are.
  Also "sec x", "cos x", "lg p" and "3A – 2B" stay plain, and "$x$ = 12{1n
  (2t + 3)}" (printed with a digit 1 for l) is as printed.

### A unit after a column vector read as letters (written_layout 98)

- **Status:** fixed, awaiting review (branch `night-r11-all`).
- **Component:** written_layout (written-display.js, the row's terms).
- **Example:** 0606 s10 Paper 21, p5, Q9: "position vector
  $\begin{pmatrix}27 \\ 48\end{pmatrix}km$" and "$\begin{pmatrix}4+8t \\
  12+6t\end{pmatrix}km$".
- **Cause:** a piece of upright letters that spells a unit is a unit only
  after a number; after a built vector it was read as the letters k and m.
- **Now:** it is a unit after a column vector too:
  "$\begin{pmatrix}27 \\ 48\end{pmatrix}\,\pu{km}$".
- **Runs:** 0606 s10 P21 read: these lines and "$y=x^{2}+64\sqrt{x}$," (the
  comma's space) alone changed. The 73 readable papers of the 77: one line
  changed, 9709 s24 P52 p7, "for $X$ ." to "for $X$." (the same space
  rule). Confirmed lines 627 of 627. Held-out, older and dev sets not run.
- **Fixed since (see "A column vector of single digits" and "Bold matrices
  left plain"; "cosec x" is open), 0606 s10 P21:** Q9, "In this question, (1 0) is a unit vector due
  east and (0 1) is a unit vector due north." is stored in pieces ("In this
  question, (", "0) is a unit vector due east and (", "1) is …"): column
  vectors in a sentence with no relation. The bold matrices of Q7 stay
  plain ("find C⁻¹", "XC = D"), as do "3A – 2B" and "XB⁻¹ = A" of 0606 s10
  P12, and "cosec x".

### Bold matrices left plain (written_notation 76)

- **Status:** fixed, awaiting review (branch `night-r11-all`). Asked for by
  the owner, 2026-12-26.
- **Component:** written_notation (inline-math.js italicVariables).
- **Examples:** 0606 s10 Paper 21, p4, Q7: "find C⁻¹.", "find the matrix X
  such that XC = D."; 0606 s10 Paper 12, p5, Q8: "3A – 2B,", "the matrix X
  such that XB⁻¹ = A."; beside "$\mathbf{A}=\begin{pmatrix}…$" and
  "$\mathbf{B}^{2}$" on the same pages.
- **Cause:** a bold capital was a symbol only under a raised number (A²) or
  before a display's "="; elsewhere it was a letter of the text, so its
  relation read no formula.
- **Now:** in a line that is not all bold, a run of one or two bold upright
  capitals, not a label in brackets nor beside a bold word, is a matrix
  when one such run of the line stands under a raised number or −1, right
  after a coefficient that is not bold, after an "=", or before an "=" that
  has more than an answer line after it; then every such run of the line
  is one. "$3\mathbf{A}-2\mathbf{B}$,", "find $\mathbf{C}^{-1}$.", "the
  matrix $\mathbf{X}$ such that $\mathbf{X}\mathbf{B}^{-1}=\mathbf{A}$."
- **Must not change:** a bold letter naming a compound or a specimen
  ("molecular formula of L = ………… [1]", 9701 w20 P22 p13: caught by a first
  version that took any sign, then excluded).
- **Runs:** 0606 s10 P12 and P21 read: the lines above and "$2\mathbf{A}$,"
  changed. The 73 readable papers of the 77: three changed, all matrices
  (0580 s16 P22 p8 "Work out $4\mathbf{M}$.", "Find $\mathbf{M}^{-1}$, the
  inverse of $\mathbf{M}$."; 9231 s16 P11 p2 "$\mathbf{P}^{-1}\mathbf{A}
  \mathbf{P}=\mathbf{D}$"; 9231 w13 P12 p2 "$\mathbf{B}^{4}+2\mathbf{B}^{2}
  +3\mathbf{I}$"). One confirmed line was rewritten with them (0580 s16 P22,
  "Find M⁻¹, the inverse of M."; confirmed by the owner on the check
  page, 2026-12-26):
  confirmed lines 627 of 627 with it. Held-out, older and dev sets not run.
- **Open:** a bold capital alone on a line with no such evidence stays
  plain ("where I is the 3 × 3 identity matrix", 9231 w13 P12).

### Vector arrows printed as one glyph, with no code and no outline (glyphs 36, written_layout 98)

- **Status:** fixed, awaiting review (branch `night-r11-all`). The arrow's
  shape awaits the owner's confirmation (check page, "Sign shapes").
- **Component:** glyphs (glyph-identity.js trueTypeOutline, compositeOutline;
  one shape in glyph-outlines.js); written_layout (written-math.js
  arrowGlyphs, called from kernel.js).
- **Example:** 0606 s10 Paper 12, PDF p3, Q3: "Given that OA = (−17, 25) and
  OB = (4, 5), find (i) the unit vector parallel to AB, (ii) the vector OC,
  such that AC = 3AB." with an arrow over each pair of letters, stored in
  eight pieces with six "�".
- **Cause:** the arrow is Wingdings 3's, a composite glyph (its ← mirrored),
  whose outline was not resolved: no fingerprint, so no reviewed shape could
  name it. Read, it was still a "→" beside its letters, one of them at the
  end of another line ("25) and →"): arrows of several glyphs (−−→) and
  drawn arrows were known, not one glyph. The tall brackets were read
  already; the row lacked only its vectors.
- **Now:** a TrueType glyph made of others has the outline of its parts,
  scaled and moved (null where parts are matched by points). A "→" 0.65 to
  1.2 em above the baseline of capitals it spans within half an em at each
  end, alone in its line or a span of its own, leaves the text and joins the
  page's paths as a drawn arrow over exactly those capitals: "Given that
  $\overrightarrow{OA}=\begin{pmatrix}-17 \\ 25\end{pmatrix}$ and
  $\overrightarrow{OB}=\begin{pmatrix}4 \\ 5\end{pmatrix}$, find", "the unit
  vector parallel to $\overrightarrow{AB}$,", "the vector
  $\overrightarrow{OC}$, such that
  $\overrightarrow{AC}=3\overrightarrow{AB}$."
- **Runs:** 0606 s10 P12 read: Q3 alone changed; compared with the print by
  Claude. The 73 readable papers of the 77: no line changed. Confirmed lines
  627 of 627. Held-out, older and dev sets not run.

### A column vector of single digits in brackets twice their size left in pieces (written_layout 98)

- **Status:** fixed, awaiting review (branch `night-r11-all`).
- **Component:** written_layout (written-display.js matrices).
- **Example:** 0606 s10 Paper 21, PDF p5, Q10: "In this question, (1 0) is a
  unit vector due east and (0 1) is a unit vector due north." stored as "1",
  "0", "In this question, (", "0) is a unit vector due east and (" and "1) is
  a unit vector due north." (noted before as Q9 and as a sentence with no
  relation; the relation was not the cause).
- **Cause:** a "(" took its ")" from 0.3 of the bracket's size on. These
  brackets are 24 pt around digits of 11.5 pt, 5.8 pt wide: the ")" 0.25 of
  the size off was passed over for the next vector's.
- **Now:** from 0.15 of the size on: "In this question,
  $\begin{pmatrix}1 \\ 0\end{pmatrix}$ is a unit vector due east and
  $\begin{pmatrix}0 \\ 1\end{pmatrix}$ is a unit vector due north."
- **Runs:** 0606 s10 P21 read: this sentence alone changed; compared with the
  print by Claude. The 73 readable papers of the 77: no line changed.
  Confirmed lines 627 of 627. Held-out, older and dev sets not run.

### A function of one letter left plain: sec x, tan θ, lg p (written_notation 76)

- **Status:** fixed, awaiting review (branch `night-r11-all`). Asked for by
  the owner, 2026-12-26.
- **Component:** written_notation (inline-math.js expressionSpans).
- **Examples:** 0606 s10 Paper 12: "in terms of sec x.", "the exact value of
  cos x", "plot lg p against lg v"; P21 "cosec x"; P22 "Find tan θ in the
  form".
- **Cause:** a run without a sign or relation was a formula only where it was
  a function's value, a product, a root or a logarithm with its base.
- **Now:** so is a function's name before its one argument, a symbol with its
  coefficient ("$\sec x$", "$\lg p$", "$\cot 7\theta$", "$\cos AOP$"), such
  functions side by side ("$\sec ^{4}x\tan ^{2}x$") and one before its
  bracket ("$\cot (\frac{1}{14}k\pi)$"). A built-up fraction may be a
  function's argument. An upright i after a sign and before a function's name
  is the imaginary unit: "$\cos \theta+\mathrm{i}\sin \theta$".
- **Runs:** 0606 s10 P12, P21 and P22 read: the lines above alone changed.
  The 73 readable papers of the 77: 11 changed, 22 lines, each read, all of
  these kinds (0606 s25 P12 and w23 P22; 9231 s16 P11, s18 P12, s19 P21, s22
  P13, s25 P24, w13 P12; 9709 s17 P31, w11 P32, w24 P32). Confirmed lines 627
  of 627. Held-out, older and dev sets not run.
- **Open:** a function of a number, "tan 60°" (0580 s25 P22), stays plain: a
  confirmed line holds it so; asked on the check page. The multiple-choice
  reader is another one: "against sin $\theta$" and the axis label "sinθ"
  (9702 s25 P12 p12) and "ln $k$" (IB Chemistry Nov 2024 HL P1) are as before.
  "x − [cos ⅖π − i sin ⅖π])" (9231 w13 P12 p3) is a formula now, but still in
  a piece without the bracket that opens it.

### Functions composed, and an inverse a space off its bracket, left in pieces (written_notation 76)

- **Status:** fixed, awaiting review (branch `night-r11-all`). Asked for by
  the owner, 2026-12-26.
- **Component:** written_notation (inline-math.js expressionSpans).
- **Example:** 0606 s10 Paper 22, PDF p6, Q11 OR (iii): "Solve the equation
  fg($x$) = g⁻¹ (15)."
- **Cause:** a word before a bracket is not read, "fg" as any other; a single
  letter was a function's name only with its bracket right after its scripts.
- **Now:** two or three of the letters f, g, h, upright, right before a
  bracket are functions composed, and a letter to the power −1 may stand a
  space off its bracket: "$\mathrm{fg}(x)=\mathrm{g}^{-1}(15)$".
- **Runs:** 0606 s10 P22 read: this line alone changed. The 73 readable
  papers of the 77: three changed ("$\mathrm{ff}(x)$",
  "$\mathrm{hf}(x)+\mathrm{g}(x)$", "$\mathrm{gf}(x)-3\mathrm{g}(x)$",
  "$\mathrm{gf}(x)$": 0580 s21 P41, w24 P42, 9709 w22 P12). Confirmed lines
  627 of 627. Held-out, older and dev sets not run.
- **Open:** a value with no letter, "gf(3)" or "gf(2) = 11", stays plain, as
  "f(3)" does.

### ℤ, ℕ and ℝ stored as the letters w, k and o (glyphs 36)

- **Status:** fixed, awaiting review (branch `night-r11-all`). The three shapes
  await the owner's confirmation (check page, "Sign shapes"). Was silent.
- **Component:** glyphs (glyph-outlines.js, three shapes).
- **Examples:** Cambridge 0607 s10 Paper 4, PDF p5: "U = { x | 0 < x ⩽ 12, x ∈
  w}" for x ∈ ℤ; s11 Paper 22, p4: "x ∈ k" for ℕ; s11 Paper 42, p9: "the range
  of f(x) for x ∈ o" for ℝ, and P22 p8 "when the domain is o."
- **Cause:** Word's converted subsets (TT26B7o00 and the like) set the number
  sets under letter codes; their outlines were not among the reviewed ones.
- **Now:** the three outlines are named. Every letter printed after ∈ in the
  0607 papers not held for checks was gathered: these three shapes, in six
  papers of 2009 to 2011 (s09 P2, P4; s10 P4; s11 P22, P32, P42), and one real
  P ("2 ∈ P", s13 P21).
- **Runs:** five of those papers read: their nine lines with a number set
  alone changed. The 73 readable papers of the 77: no line changed. Confirmed
  lines 627 of 627. Held-out, older and dev sets not run.

### Set notation left plain: A ∪ (B ∩ C′), n(P ∪ Q)′ = 2, x ∈ ℝ, {x | …} (written_notation 76)

- **Status:** fixed, awaiting review (branch `night-r11-all`). Asked for by
  the owner, 2026-12-26.
- **Component:** written_notation (inline-math.js expressionSpans).
- **Examples:** 0606 s10 Paper 22: "shade the region which represents the set
  A ∪ (B ∩ C′)." (PDF p3, Q2), "Given that n(P ∪ Q)′ = 2, find n(P ∩ Q)." (p3), "defined, for
  $x$ ∈ ℝ, by" (p6); 0607 s09 Paper 2, p4: "A = {x | x∈ℤ, – 4 < $x$ ⩽1}".
- **Cause:** the set signs were no operators, a prime was no script, the
  number sets no terms, and a set's letter in a line of its own notation is
  no single italic letter of a sentence.
- **Now:** ∪ ∩ ∈ ∉ ⊂ ⊆ ⊄ are signs of an expression and ℝ ℤ ℕ ℚ ∅ its terms.
  In a line with such a sign a letter beside it (past brackets and primes)
  is a set or an element, upright where printed so, and ′ or ' after a
  capital or a bracket is its complement's prime: "$A\cup (B\cap
  C^{\prime})$", "$\mathrm{n}(P\cup Q)^{\prime}=2$", "$x\in \mathbb{R}$". A
  set given by its rule is one formula: "$A=\{x\mid x\in \mathbb{Z},\
  -4<x\leqslant 1\}$". The "=" before an answer line or the "{" of a list
  stays the text's: "$A\cap B$ = {". A mapping between number sets:
  "$\mathrm{T}:\mathbb{R}^{4}\to \mathbb{R}^{3}$".
- **Runs:** 17 papers with set notation (0580, 0606, 0607, 2006 to 2024) read
  before and after, 40 lines changed, each read; 14 more read after it alone.
  The 73 readable papers of the 77: five lines changed (0580 s21 P41 p8; 9231
  s16 P11, s18 P12, w13 P12; 9709 w22 P12), all of these kinds. Confirmed
  lines 627 of 627. Held-out, older and dev sets not run.
- **Open:** ℰ stays the text's ("n(ℰ) = 30"): a formula would draw another
  letter than the printed one. A list ("{2, 3, 5}") stays plain. ϵ printed
  for ∈ stays ϵ. The sans U of 0607 s10 P4 is set italic.

### Matrices of Word's converted papers: A⁻¹ read as "per ampere", (1 2) as 12, a "_" for a minus (written_notation 76, written_layout 98, page_text 43)

- **Status:** fixed, awaiting review (branch `night-r11-all`). Two of the
  three were silent.
- **Component:** page_text (mupdf-evidence.js; text-styles.js isBold),
  written_notation (inline-math.js), written_layout (written-display.js
  matrices; written-math.js raisedMinus; geometry.js readingOrder).
- **Example:** 0580 w10 Paper 43, PDF p6, Q4: "$C=(12)$" for C = (1 2);
  "$\pu{A-1}$, the inverse of $\mathbf{A}$"; "2", "B =", "(7)"; "represented
  by the matrix", "(0", "_", "1)." for (1 0; 0 −1); C stored before A and B.
- **Cause:** fonts named "TT1869o00" tell no weight. The page's widths told
  the bold ones, but only on the spans; most rules on bold letters ask the
  glyph's font name. A matrix needed two rows. The space after the 2 of B
  reached past its bracket. The minus is a raised underscore, a line of its
  own. Blocks share a row where their middles are 3 pt apart; those of a
  tall and a flat formula were 3.2 pt apart.
- **Now:** a glyph of a font known as bold says so, and the rules ask it:
  "$\mathbf{A}^{-1}$". One row of numbers or letters set 0.6 em or more
  apart, alone in brackets on their level, is a row vector:
  "$\mathbf{C}=\begin{pmatrix}1 & 2\end{pmatrix}$". An entry lies between its
  brackets by its ink. A lone "_" right before a number, 0.25 to 0.7 em over
  its baseline, is its minus sign:
  "$\begin{pmatrix}1 & 0 \\ 0 & -1\end{pmatrix}$". Displayed formulas side by
  side, one's height within the other's, are one row, left to right.
- **Runs:** 0580 w10 P43 read: these lines alone changed; compared with the
  print by Claude. Ten more 0580, 0606 and 0607 papers of 2009 to 2012, drawn
  at random, before and after: one line changed (0580 w09 P3 p11, "translate Х
  by the vector $\begin{pmatrix}-7 \\ 2\end{pmatrix}$,"). The 73 readable
  papers of the 77: no line changed. Confirmed lines 627 of 627. Held-out,
  older and dev sets not run.

### Signs dropped without a warning: drawn as shapes, or in fonts keyed by character ids (glyphs 36, page_text 43, written_notation 76)

- **Status:** fixed, awaiting review (branch `night-r11-all`). Silent: the
  lines read on as if nothing were missing.
- **Component:** glyphs (glyph-identity.js cffOutlines, splitAround,
  readDrawnGlyphs; glyph-outlines.js), page_text (mupdf-evidence.js),
  written_notation (inline-math.js).
- **Example:** 0580 m15 Paper 42, PDF p4: "Shade X (Z Y)′" for X ∩ (Z ∪ Y)′;
  0606 w09 Paper 1, PDF p4: "3x² – 10x – 8  0"; 0606 w09 Paper 2, PDF p3:
  "the position vectors of points A and B are ₂₄ and ₂₀".
- **Cause:** two. In about 40 papers of 0580, 0606 and 0607 the sign is a
  filled shape over blanks, and no reviewed outline named the shape. Where one
  did, a span that began with blanks was not split, so the sign went to the
  wrong side of a bracket. Separately, a CFF font keyed by character ids was
  read as if ids were positions in its table; in a subset they are not, so no
  outline was found. Three papers not held for checks have such maths fonts
  (0606 w09 Papers 1 and 2, w10 Paper 13).
- **Now:** ids go through the font's charset. A span is split around a drawing
  whatever stands before it, each part at its own height. 18 drawn shapes and
  4 font outlines added, rendered and compared by Claude; none confirmed by
  the owner yet.
- **Runs:** the 41 papers with drawn signs and the 3 font papers, before and
  after. The 73 readable papers of the 77: no line changed. Confirmed lines
  627 of 627. Held-out,
  older and dev sets not run.
- **Open:** a set given by a rule in words stays plain ("{x | x is a factor of
  30 and x ⩽ 10}"). An integral whose limits stand apart is in pieces
  ("∫₋₂", 0606 w09 Paper 2). The arrow over FG and PQ is not read when both are
  drawn (0580 w09 Paper 11, 0607 w11 Paper 2). A sample of
  9709 and 9231 (about 160 papers) has no drawn sign dropped; one of 51 in
  0625 and 9702 has one, a root sign on the formula page (9702 w09 Paper 22),
  which is not question text. Chemistry and biology have not been searched.

### The owner's rulings: ± printed as an underlined +, the upright d of dx, tan 60° (page_text 43, written_layout 98, written_notation 76)

- **Status:** built as ruled on the check page, 2026-12-27 (branch
  `night-r11-all`).
- **±:** old mark schemes type ± as a "+" with a rule under it; it read "+"
  without a warning (9702 s03 mark scheme, PDF p8: "to +1° + 2°"). An
  underlined "+" within 0.6 em before a number is now "±" (underlines.js).
- **d:** a d printed upright before an italic letter is "\mathrm{d}", in an
  integral and in a derivative: "$\int_{\ln 3}^{\ln 5}\mathrm{f}(x)\,\mathrm{d}x$"
  (9709 w24 Paper 32, PDF p17), "$\frac{\mathrm{d}^{2}y}{\mathrm{d}x^{2}}$",
  "$\frac{\mathrm{d}}{\mathrm{d}x}$" (written-display.js). A d printed slanted
  stays slanted. The owner's correction also set the integral at full size:
  the page and the LaTeX file now draw every integral so (webui/math.js,
  webui/exam-latex.js); the stored formula does not say it.
- **Functions of a number:** "$\tan 60^{\circ}$", "$\ln 2$" are formulas with
  no variable near them (inline-math.js).
- **Open:** the mark schemes' own reader (scheme-blocks.js) was not changed
  for the d.
- **Runs:** the 73 readable papers of the 77: 22 changed, 59 lines, each by an
  upright d but one ("tan 60°"). Confirmed lines 624 of 627 before the
  rulings were applied to them: "tan 60°" is the ruling's own; "dy/dx" and
  "dr/dt" with a slanted d (9231 s25 Paper 24, 9709 w24 Paper 32) are asked
  on the check page and were ruled upright too (2026-12-27); with the rulings
  applied, 627 of 627.
- **Sets:** compared with the engine of 25 December (8641258), so with all of
  the maths fixes since. Held-out 48 and older 90: printed characters changed
  in 15 papers, by a sign gained or a run of dashes read as a bar. No line
  lost print, but for one already in pieces: 0606 w07 Paper 1 Q11 OR (ii),
  PDF p5, "is 1/(2e)", read "is –1–" and now "is 1". Unread before and after:
  the ∪ of "n((Q ∪ R) ∩ P)" (0606 w17 Paper 23, PDF p3), a silent gap. Three
  French IB papers and two of 0580 (w07 Paper 1, w08 Paper 1) give no output
  with either engine.

- 2026-12-27, IB Further Mathematics HL Paper 1 November 2020 (reported by the
  owner, Q1 "read badly"). Its limit, square-bracket matrices, the function by
  cases and the integral of Q5, and the sum ½ + ¾ ln 2 of Q11 were left in
  pieces; A⁻¹ = (1/β)(αI − A) read as 1/(βα); ℕ was dropped. Causes, all
  general: "lim" with its limit at full size stood off the fraction's row; a
  full stop in a line of its own refused the formula it ends; matrices were
  looked for in round brackets only; case conditions had to stand 1.5 em off;
  an upper limit set over its sign was not taken; "\b" at a line's end counted
  as ink; a − under the code "3" was taken for a footnote marker; the MT Extra
  set letters were unknown shapes. Also large brackets round a denominator
  (1/(1 + x²)³, Mathematics HL Paper 1 November 2020). Paper 2 of the same
  session and May 2021 Paper 1 gain the same. Still in pieces: the set of four
  column vectors in Q10(a), and "αA + βI" of Q4(b)(i) without its bold.
  73 papers: none changed, golden 627 of 627.
- 2026-12-27, the 400 development papers, engine of 25 December against
  3761db3, compared word by word: one fault new since then, a fraction under
  a printed root with letters after it (√(½ga), √(⁷⁄₅ag)) read as "√ ½ ga" in
  six 9231 mechanics papers; the lone-fraction reading of 7a94fa7 took it.
  Fixed (a fraction after a printed √ is left to the root's reader) and the
  six re-read right; 45 other maths papers of the set are unchanged. Every
  other difference is a formula gained or one written as maths. A space is
  still missing, before and after, where a formula ending in a modulus sign or
  ℝ meets a word ("|2x − 3|and", 9709 s20 Paper 22).

- 2026-12-27, small maths faults left from the comparisons of round 11, all
  general causes. A power that is a fraction inside a function by cases
  (9231 s05 Paper 2 Q8); letters of a column vector whose scripts stand in the
  next row's line (9231 s04 Paper 1 Q10); a √ in a line of its own (9231 s04
  Paper 1 Q7); a fraction beside a tall bracket, and 1/(2e) (0606 w07 Paper 1
  Q11); an integral sign a little larger than allowed, with an en dash in its
  lower limit (0606 w09 Paper 2 Q6); a vector's arrow drawn as a shaft and a
  separate head (0580 w09 Paper 11, 0607 w11 Paper 2); (2√6)i (9709 w11 Paper
  32); no space after a closing modulus sign, ℝ or z, and z not read as a
  variable (many 9709 and 9231 papers). Still open: the mapping of a column
  vector and the sum z₁^{3k} + … (9231 s04 Paper 1), a set of four column
  vectors and the bold αA + βI (IB Further Mathematics HL Paper 1 November
  2020), PQ whose Q is drawn as a shape (0607 w11 Paper 2 (a)), sin θ on a
  graph's axis in multiple choice (9702 s25 Paper 12), and the ∪ of 0606 w17
  Paper 23.

- 2026-12-27, fractions in multiple-choice option tables read as plain text
  (IB Physics HL Paper 1 May 2012 TZ2, Q14 "1 2E" for ½E, Q25 1/T in two
  pieces, Q39 the ratios of words; HL Paper 1A May 2025 TZ1, Q21 and Q35, λ/d
  and λ/λ₀ as two lines in a heading). Since mcq_layout 43 the option letters
  beside a table make it a choice table (or a figure with labels where a cell
  holds a drawing); its cells are blocks owned by the table, a fraction's
  lines joined in one block, and the fraction rules (mcq-math.js) read only
  loose blocks of one line. Before 43 these tables were not choice tables and
  their cells were loose. Fixed in the layout and the notation step
  (mcq_layout 46, mcq_notation 48): a cell with a fraction bar is marked by
  the layout and read from its lines as loose text is; the formula stays in
  its cell (never text from another cell or from outside the table), a
  heading's formula goes into cell_runs, and a cell that makes no formula is
  left whole as before. Checked: the two papers read as at 589fd51 (headings
  now inside the table); 13 other multiple-choice papers (IB Physics,
  Chemistry and Biology, 0625, 9701, 9702, 9708) change only in such cells
  (2V/d, Gm/d², kQ/x², hc/λ, Np/Ns, F/2, 1/5). The 73 corpus papers: only the 2012 paper changes,
  confirmed lines 627 of 627 (the owner confirmed the 2025 headings inside
  the table; the corpus dump now prints a table's cell formulas). Still wrong, as before 43: ε₀/√2 with a drawn root in
  Q25 of the 2012 paper reads "ε", "2", "0" apart.

### A wave figure that never finished, and wavefronts cut to a shape drawn whole (wave_reading 4)

- **Seen in:** 9702_s19_qp_11, Q28 option A and others (page 15): extraction
  never returned; the paper could stop the importer.
- **Cause:** arcs are grouped by the way they face. Whole circles, of which a
  painted cut shows a quarter, close on themselves, face no way and were never
  taken off the list.
- **Fix:** such curves are no arcs, and a curve that runs out of its visible box
  is cut to the shapes the file clips it to, so the quarter circles are read and drawn.
- **Checked:** the paper finishes in 8 s with 40 questions, its five wave figures
  beside the print; the 22 other papers with wave figures unchanged.

- 2026-12-27, a root sign drawn by an equation editor was a picture (IB
  Physics HL Paper 1 May 2012 TZ2: ε₀√2 and ε₀/√2 in the option table of Q25
  read "ε", "2", "0" apart; the roots over mₚ/mₑ in Q29 were lost). The sign
  is an outline filled by the even-odd rule, with its four strokes drawn
  again one by one; radicals.js knew only outlines filled the other way.
  Fixed (page_text 44): such an outline is a root sign and its strokes leave
  the artwork. Then two faults it uncovered: a table cell's row whose
  subscript is a line of its own was not one expression (mcq_notation 49),
  and the last option's subscript under its fraction bar was taken for a
  margin note once no picture reached that low (mcq_layout 47). 73 corpus
  papers and 13 other multiple-choice papers: three papers change, every
  changed line a root gained (also R√2, IB Physics HL Paper 1 May 2023 TZ1
  Q4; √(F₁s₁/2m), November 2021 Q5); confirmed lines 627 of 627.

### A digit of a multiple-choice cover's imprint read as question 1 (mcq_layout 48)

- **Status:** fixed, awaiting review.
- **Category and first failing stage:** multiple-choice question boundaries (kernel.js).
- **Source:** Cambridge 0985 w25 Paper 12, PDF page 1, "11_0985_12_2025_FP".
- **Symptom:** the paper was not read: "UNIQUE constraint failed:
  question.paper_id, question.source_key", two questions 1.
- **Cause:** the imprint's first digit is a run of its own at the question
  numbers' edge, and the cover was read as a page of questions.
- **Rule:** page 1 of a Cambridge multiple-choice paper is its cover, as for
  written papers. (First written on the parked branch `attention-mcq`.)

### A paper whose fonts keep no codes refused: no spaces, cover unread (glyphs 37)

- **Status:** fixed, awaiting review.
- **Category and first failing stage:** text evidence (mupdf-evidence.js) and
  source identification (kernel.js, pdfjs-source.js).
- **Source:** Cambridge 9701 w23 Paper 11, the whole file; its twin, Paper 13,
  prints the same questions with ordinary fonts.
- **Symptom:** "The filename and cover do not match." The importer called the
  file "other" and never offered it for reading.
- **Cause:** the letters were read by their outlines, but a space has none and
  stayed U+FFFD; the cover was identified by the stored text, not the decoded.
  In the browser, pdf.js gives such a cover as glyph codes ("&DPEULGJH").
- **Rule:** a glyph without Unicode that draws nothing is a space. A cover is
  read by its decoded text (cover-text.js), and one that pdf.js gives as codes
  is read again from MuPDF's evidence.
- **Check:** 40 questions, each line as in Paper 13. 73 corpus papers: one
  changes, IB Chemistry HL Paper 1 November 2024, where two "�" are now the
  spaces printed ("NaOH (aq)"); confirmed lines 627 of 627.
- Δ, σ and π drawn as curves (Q12, Q27) were still missing: see "Δ, σ, π and ⦵ drawn as curves" (glyphs 38).

### A root drawn as a filled outline and again as strokes read twice: "√√11² − 4×2" (page_text 45)

- **Status:** fixed, awaiting review.
- **Category and first failing stage:** drawn radicals (radicals.js).
- **Source:** Cambridge 0580 s22 mark scheme 43, 0606 s23 mark scheme 23, 0607
  s21 mark scheme 31: every drawn root.
- **Cause:** a regression of page_text 44, which reads outlines filled by the
  even-odd rule. Their strokes were taken out of the artwork, but the list of
  strokes to read had been made before, so the same root was found again.
- **Rule:** strokes that leave the artwork with a filled radical are not read.
  In schemes (scheme_notation 21) the root covers what its bar covers: the 12 of
  √(98x¹²) had fallen outside it.
- **Also:** in IB Analysis HL Paper 3 November 2022 the minus of ∫ from −r to r,
  left of the sign, was attached to the π before it (scheme-blocks.js).
- **Note:** the 73 corpus papers are question papers and held no such root; the
  sample mark schemes showed it. A change to page_text needs both.

### Δ, σ, π and ⦵ drawn as curves missing from the text (glyphs 38)

- **Status:** fixed, awaiting review; the owner has yet to confirm the shapes.
- **Category and first failing stage:** glyph identity (glyph-identity.js).
- **Source:** Cambridge 9701, many papers of 2013 to 2023, such as s18 Paper 42
  (E⦵cell) and w23 Paper 11 ("How many σ and π bonds").
- **Cause:** the equation objects were converted to curves, so the letters are
  drawings and the line has a gap.
- **Rule:** about 47 reviewed shapes (drawnShapes), matched to within two
  fiftieths. Letters standing together are one word, placed in the gap or at the
  end of its line. A word is read only with Δ, σ, π or ⦵ in it, and stays a
  drawing when a shape nobody has named touches it.
- **Since (glyphs 39, mcq_notation 50):** a line cut after an operator joins its
  next piece (9701 s21 Paper 11 Q4, options B and D); that question's reaction
  arrow, over 3 em long, is read, with ΔH⦵c over it.

### A formula in smaller print read as a subscript of the word before it (scheme_notation 21)

- **Status:** fixed, awaiting review.
- **Category and first failing stage:** mark scheme notation (scheme-blocks.js).
- **Source:** Cambridge 9709 s23 mark scheme 23, Question 4(b), PDF page 8:
  "Consider sign of 3 − e^(−½x) + 5x − 4 or of 3 − e^(−½x) − |5x − 4|".
- **Cause:** three print sizes on one line; the first formula, 0.78 of the
  largest, became the subscript of "of", and the line was given up.
- **Rule:** a small character on the line is a subscript only straight after a
  larger one, not after a space and not after one as small as itself.

### Guidance kept the line breaks of its printed column (scheme_notation 21)

- **Status:** fixed, awaiting review.
- **Category and first failing stage:** mark scheme notation (scheme-notation.js).
- **Rule:** a printed line's end is a space where the next word had no room left
  in the column, the line does not end in ".", ";" or ":", and the next begins
  with a small letter, a figure or "(".
- **Since (scheme_notation 22):** also into a line that holds a fraction; never
  before "or M1 …", which is another way to the mark; function names stand apart
  ("k ln(2x + 3)").
- **Still open:** the May 2010 IB mathematics scheme prints its equations as
  pictures: "[not read here]" is right there.

### Signs printed as picture masks lost: "9 k 10" for "9 ⩽ k ⩽ 10" (page_text 46)

- **Status:** fixed, awaiting review.
- **Category and first failing stage:** text evidence (mupdf-evidence.js maskInk).
- **Source:** Cambridge 0580 m25 mark scheme 32; IB Mathematics HL Paper 1 TZ2 May
  2010 and Mathematical studies Paper 1 TZ2 May 2014 mark schemes ("961.617…").
- **Cause:** a regression of chart_series 40: every mask of 100 pixels or more
  went to the hatching reader and, when it was no hatching, was dropped.
- **Rule:** a mask that is no hatching goes on to the sign reader.

### Spaces left as "�" in a font named for its encoding (glyphs 39)

- **Status:** fixed, awaiting review.
- **Category and first failing stage:** glyph identity (mupdf-evidence.js).
- **Source:** Cambridge 9701 s23 Paper 11, Questions 28, 37 and 40.
- **Cause:** the composite font is "MinionPro-Regular-Identity-H", its program
  "MinionPro-Regular", so its dictionary was not found.
- **Rule:** when no font has the name, one whose descendant has it is taken.

### IB mark schemes refused: the level stored before the subject

- **Status:** fixed, awaiting review.
- **Category and first failing stage:** source identification (ib-identification.js).
- **Source:** IB Biology Paper 2 mark schemes, SL November 2016 and HL November
  2018: "The filename and cover do not match."
- **Rule:** "Standard level / Biology / Paper 2" is read as the subject, then the
  level. The metadata version is unchanged, as a bump rechecks a whole import
  folder: a file already recorded as refused must be added again.

### A root under another root's bar read as part of it (scheme_notation 22)

- **Status:** fixed, awaiting review.
- **Category and first failing stage:** mark scheme notation (scheme-blocks.js).
- **Source:** Cambridge 0606 s23 mark scheme 23, "√(98x¹²)(3 − √2) / (3 + √2)(3 − √2)".
- **Rule:** an inner root starts above the outer root's foot.

### ΔH⦵f and Mᵣ left as plain text where printed twice, numbered, in cells or over two rows (mcq_notation 51, written_notation 77, mcq_layout 49, written_layout 99)

- **Status:** fixed; the owner's corrections of the check cards, "Chemistry signs".
- **Category and first failing stage:** inline notation (mcq-math.js, inline-math.js, scripts.js).
- **Source:** Cambridge 9701 s21 Paper 11 Q4, w22 Paper 11 Q9 (options), s18 Paper
  41 and w22 Paper 41 (tables), w23 Paper 11 ("an Mr of 84 … an Mr of 164.9").
- **Cause:** a symbol found twice in a line was left alone; a label of digits did
  not match the text; a cell with a raised and a lowered script together was
  given up; options over two rows were not read for scripts.
- **Rule:** each printing is a formula when the text has it as often; ⦵ and the
  label under it are one symbol's scripts; text over rows is read as a cell is.

- 2026-12-27, the small gaps left open above (branch `maths-gaps`; glyphs 40,
  written_layout 100, written_notation 78, mcq_notation 52 once merged with main). Each compared with
  the print by Claude; awaiting the owner's review.
  After the merge with main a sample was read with main and with the merged
  code: 27 corpus papers, the four target papers and 10 mark schemes. Only the
  lines of these fixes differ; the mark schemes are the same.
  - **9231 s04 Paper 1 Q10, PDF p4:** "T : (x; y; z; t) ↦ A(x; y; z; t)" is one
    formula. The arrow stood in one piece with its A, and "T :" counted as
    prose, so its colon made the row a ratio.
  - **9231 s04 Paper 1 Q7, PDF p3:** "$z_{1}^{3k}+z_{2}^{3k}+z_{3}^{3k}=3(2^{3k}\mathrm{e}^{\frac{5}{6}k\pi\mathrm{i}}).$"
    The subscripts lead the next source line under the 3 of 3k (only a script
    under the last raised glyph was taken); the bar of ⅚ is an image 3.2 pt by
    0.6, too thick for its width; its 6, kπi and the bracket were one piece.
  - **IB Further Mathematics HL Paper 1 November 2020 Q10, PDF p7:** a set of
    vectors in braces built from pieces, $S=\left\{…\right\}$. The vectors were
    read, the braces were not, so the row was refused.
  - **The same paper, Q4(b)(i), PDF p4:** "$\mathbf{A}^{2}-\alpha\mathbf{A}+\beta\mathbf{I}=\mathbf{0}$".
    Slanted bold capitals were never matrices. The font's name must say bold:
    9702 s19 Paper 42 flags a plain Helvetica-Oblique as bold (ΔU = q + w).
  - **0607 w11 Paper 2 Q8, PDF p6:** OP, OQ, PQ and OR under their arrows. Six
    outlines added (O, P, Q, Q, O, R: another placement rounds an outline
    differently;
    all six confirmed by the owner 2026-12-27). O and R went to two blank lines; touching drawn letters now
    share one. "=" after "Answer(b) OR" is still a line of its own, and a rule
    of the page is still kept as a figure there, as before.
  - **9702 s25 Paper 12 Q29, PDF p13:** the axis label is "$\sin \theta$". In
    a sentence of a multiple-choice paper "sin" is still text before $\theta$.
  - **Three French IB papers:** Physics SL Paper 2 May 2025 TZ2, Chemistry HL
    Papers 1 and 2 May 2015. No fault in the engine. The held-out list names
    the library's stored copies ("…_fr.pdf"), and identification wants a
    filename naming the language ("…_French.pdf"); Peep keeps and passes the
    original filename. The same bytes under their original names give output.
  - **Not fixed:** the ∪ of 0606 w17 Paper 23. That paper is held out, so the
    fault was looked for elsewhere: 279 papers of 0580, 0606 and 0607 not held
    for checks were searched for an unnamed drawing between two set letters,
    and for a sign under another character; the 149 of 0606 and 0607 also for
    a blank there. None has it, so nothing shows its cause.
  - **Runs:** the 73 readable corpus papers, after each fix and once at the
    end. Three lines changed, each compared with the print: "$\sin \theta$"
    above; "$\ln k$", an axis label of IB Chemistry HL Paper 1 November 2024
    (PDF p12); and 9231 s18 Paper 12 Q1 (PDF p2), whose
    "$y=4\mathrm{e}^{\frac{1}{2}t}.$" is now an equation with its stop inside.
    Confirmed lines 627 of 627. The three French papers give 40, 10 and 5
    questions (Chemistry Papers 1 and 2, Physics Paper 2).

- 2026-12-27 (night), open small faults of the inline reader (branch
  `maths-small`; glyphs 41, written_layout 101, written_notation 79). Compared
  with the print by Claude where a page was drawn; awaiting the owner's review.
  Found fixed already on main: tan³2θ (9709 w24 P32), (2√6)i (9709 w11 P32),
  R = V/I (0625 s05 P5) and the binomial of 0606 w09 P2.
  - **i after a number:** "$u=-1+7\mathrm{i}$ and $w=3+4\mathrm{i}$" (9709 s17
    P31 p12), "$1+2\mathrm{i}$" (9709 w19 P33 p10). An upright i tight after a
    number that + or − leads, no letter or figure after it. Left: "6 - 8i"
    whose 8i is a source line of its own (9709 w24 P32 p4).
  - **A function of a number:** "$\mathrm{gf}(3)$" (0606 s10 P22),
    "$\mathrm{gf}(2)=11$" (9709 w22 P12), "$\mathrm{f}(7)$",
    "$\mathrm{h}(\mathrm{f}(9))$" (0580 w24 P42, 0607 s24 P42): f, g, h or
    two or three of them before a bracket that opens with a number.
  - **An answer's line ending in "=":** "$\mathrm{f}^{-1}(x)$ =" (0580 s21
    P41, w24 P42, 0607 s24 P42): the "=" was the run's last sign and refused it.
  - **Greek quantities:** "at an angle $\theta$ to the vertical" (9702 s25 P22
    p6; the font sets the line as one run, so the letter had no run of its
    own); "a graph of $\theta$(y-axis) against $V$ (x-axis)" (0625 s05 P5 p2;
    the y of "y-axis" counted as a symbol the bracket joined θ to);
    "$T=9.3 \times 10^{-10}\times \beta$" (9702 s19 P42 p5; the number in
    standard form was a span the run could not read). "β⁺ decay" stays text.
  - **Modulus of a vector:** "Find $|\overrightarrow{AB}|$ , the magnitude of
    $\overrightarrow{AB}$." (0580 s14 P43 p8). A and B are drawn shapes (two
    outlines added, awaiting the owner); the arrow starts at the middle of the
    A, so A was not counted under it.
  - **Runs:** the 73 readable corpus papers: 8 papers, 15 lines changed, each
    read, all of the kinds above. Two were confirmed lines holding the plain
    form ("Find the value of h(f(9)).", 0607 s24 P42; "$u$ = −1 + 7i and $w$ =
    3 + 4i.", 9709 s17 P31): not rewritten, for the owner to rule; confirmed
    lines 625 of 627 until then. Ten sample mark schemes: no change.
  - **A symbol with its scripts alone (written_notation 80):**
    "$\alpha^{-1}$, $\beta^{-1}$, $\gamma^{-1}$" (9231 s20 P13 p2),
    "$ar^{-1}$" (9231 s18 P12 p6), and the planes "$\Pi_{1}$ and $\Pi_{2}$" of
    seven 9231 papers. A run of one symbol and its scripts had no operator, so
    it was left; it is a formula where the scripts hold a figure or a letter.
    The inverse of f, g or h named alone: "the function $\mathrm{f}^{-1}$"
    (9709 s14 P11 p4). The 73 papers: 9 papers, 26 lines, each read, all of
    these kinds. One more confirmed line holds the plain form ("ar and ar⁻¹",
    9231 s18 P12): 624 of 627 until the owner rules.
  - **A set symbol before "= number" (written_notation 81):**
    "when $\lambda=1$" (9231 s22 P13 p15), "When $\alpha=0$" (9231 s18 P12
    p15), "$\mathrm{e}^{x}=1+6\mathrm{e}^{-x}$" (9709 w11 P32 p2). A Greek
    letter set as a variable was a span the expression pass could not read,
    and a block with set symbols but no unset one never reached that pass.
    The 73 papers: these three lines alone. "$t$ = 0" in multiple-choice
    papers (IB Physics) is the other reader's and is as before.
  - **A product of three bold matrices (written_notation 82):** "a matrix
    $\mathbf{P}$ and a diagonal matrix $\mathbf{D}$ such that
    $\mathbf{A}^{n}=\mathbf{P}\mathbf{D}\mathbf{P}^{-1}$" (9231 s18 P12 p24).
    A matrix run held two capitals at most. The 73 papers: this line alone.
    9231 s25 P24 p12 prints the same in a font that sets the line as one run,
    with no bold to see: as before.
  - **Products and composed inverses (written_notation 83):** "$0.40A_{0}$"
    (9702 s19 P42 p26, p27), "$(3a^{2}c^{3})^{4}$" (0580 w24 P42 p6), "$n\pi$
    cm" (0580 s25 P22 p8), "$a$, $ar$ and $ar^{-1}$" (9231 s18 P12 p6),
    "$\mathrm{g}^{-1}\mathrm{f}(x)$" (9709 w22 P12 p15),
    "$(\mathrm{gf})^{-1}(x)$" (9709 s25 P12 p17), "$\Sigma x^{2}= 5663.5$"
    (9709 s23 P62 p4). A run with no sign was no formula; these forms are.
    The 73 papers: 7 papers, 9 lines, each read, all of these kinds; ten
    sample mark schemes unchanged; confirmed lines as before (624 of 627).
  - **Still open:** "f⁻¹ exists" (0606 s25 P12, its −1 in pieces no glyph is
    placed for); "kv² N" (9709 s24 P42, no run reaches the expression pass);
    "(2+√3) m" (0606 w23 P22, the unit letter after it counts as unread);
    "0.5³ and 0.5⁵" (a number to a power: tried, read one of the two, taken
    out); "6 - 8i" (9709 w24 P32); "$t$ = 0" in multiple choice; the bold
    matrices of 9231 s25 P24 (one run for the line); the ∪ of 0606 w17 P23;
    plain "ΔH⦵" duplicates of chemistry tables (in no corpus paper).

### "= number" after a symbol in multiple choice; pieces of a row as source lines (mcq_notation 53, written_notation 84)

- **Date:** 2026-12-27 (night), from the open list of the entry above.
- **Multiple choice (mcq-math.js):** "At $t$ = 0 the object is at rest" (IB
  Physics May 2025 HP1A TZ1 p3), "If $\Delta G^{\ominus}$= 0, then" (IB
  Chemistry Nov 2024 HP1 p13). The variable was set alone and its "= 0" left
  as text. A symbol, with its scripts, followed by "=", "<" or ">" and a
  plain number, before a word or a stop, is one formula: "$t=0$",
  "$\Delta G^{\ominus}<0$, then $K>1$", "$M_{\text{r}}=310.18$",
  "$E^{\ominus}=-1.66$". A number with a unit after it ("$t$ = 5 s") and a
  symbol after the sign ("$t$ = $2T$") are as before.
- **Written (inline-math.js):** "6 - 8i" and "x + iy" (9709 w24 P32 p4): the
  file sets each sign and term as a source line of its own, so the upright i
  had no sign before it on its line. The sign may now be the source line
  before it on the same row. "(2+√3) m" (0606 w23 P22 p5) and "kv² N" (9709
  s24 P42 p5): the lone unit letter after the space counted as unread ink
  touching the run; a lone letter with a space before it and a space or stop
  after it is a word.
- **Check:** the 73 corpus papers and 13 others, before and after: 10 papers,
  22 lines changed, each read, all of these kinds. One confirmed line holds
  the plain form ("A cylinder has base radius (2+√3) m and volume", 0606 w23
  P22): 626 of 627 until the owner rules; not rewritten.
- **Still open:** "f⁻¹ exists" (0606 s25 P12; the 1 of its −1 is a source
  line of its own after the sentence); "0.5³ and 0.5⁵"; "π(16 + 9√3)m³" (0606
  w23 P22, a unit set tight after the bracket); "$t$ = $2T$" in multiple
  choice; the bold matrices of 9231 s25 P24; the ∪ of 0606 w17 P23; plain
  "ΔH⦵" duplicates of chemistry tables.

### The rest of the open list; the standard-state sign set apart from its symbol (page_text 47, glyphs 42, written_notation 85, mcq_notation 54)

- **Date:** 2026-12-28 (night). Each compared with the print by Claude.
- **A unit after an expression (owner's ruling on the check page, 2026-12-28):**
  the unit is part of the formula: "radius $(2+\sqrt{3}) \ \pu{m}$ and volume",
  "$\pi(16+9\sqrt{3}) \ \pu{m3}$" (0606 w23 P22 p5), "$kv^{2} \ \pu{N}$ where"
  (9709 s24 P42 p5). A unit already set tight after a closing bracket ended
  the run as unread ink; it now ends it and joins. The confirmed line of 0606
  w23 P22 is rewritten to the ruling.
- **"f⁻¹ exists" (0606 s25 P12 p11):** the 1 of the −1 is a source line after
  the sentence ("f- exists.1"), so the run found no glyphs. The letter and
  sign are found where they occur once, the figure raised beside the sign.
- **"$t$ = $2T$" in multiple choice (9702 w22 P11 p11):** two symbols with only
  "=", "<" or ">" between them are one formula, unless a sign stands before or
  after them ("$u_{\text{X}}$ + $u_{\text{Y}}$ = $v_{\text{X}}$ + $v_{\text{Y}}$"
  stays as confirmed).
- **The ∪ of 0606 w17 P23 p3:** four shapes of MathematicalPi-Three and -Four
  in a subset with no text: "(", ")", "∪", "∩" of "(A ∪ B) ∩ C′" and
  "n((Q ∪ R) ∩ P)". Added to glyph-outlines.js, awaiting the owner.
- **The standard-state sign apart from its symbol (9701 Paper 4, 2023-2025):**
  found by reading eight recent chemistry papers. Three ways the file sets
  ΔH⦵f, E⦵cell, S⦵, ΔG⦵:
  - a small "o" under a drawn bar as a source line of its own, 0.67 em above
    the baseline (9701 s23 P42, s24 P42): it stayed a loose "o", and the
    sentence broke into pieces at it. It now joins the line of the H, G, S, E
    or U before it and the row runs on through its label;
  - the label first and the sign over it ("E", "cell", "o": 9701 w24 P41 p9);
  - the whole sign drawn as a shape with no glyph (9701 s25 P42 p7): it was
    lost without a warning ("$\Delta G$ = −36.2 kJ mol⁻¹"). The ring's outline
    is added (awaiting the owner) and a ⦵ drawn alone joins the printed
    symbol before it, before a label printed under it.
  **Rule (owner, 2026-12-28):** the sign is always its symbol's superscript;
  how high or how far it is set does not decide. Table headings read the
  same ("$\Delta H^{\ominus}_{\text{f}}$ / kJ mol⁻¹").
- **Not changed:** "0.5³ and 0.5⁵" (9709 s09 P1): the plain form is a
  confirmed line; a rule for it was tried and taken out. The bold matrices
  of 9231 s25 P24 are a font-check matter (roadmap E5), by the owner's word.
  IB Chemistry May 2013 HP1 TZ1 p9 prints Δ in a font read as "ë"
  ("$ëH^{\ominus}$"): as before, now inside the formula.- **Check:** the 73 corpus papers, 13 others and eight 9701 papers of
  2022-2025, before and after: 12 papers changed, every changed line read,
  all of the kinds above (IB Chemistry May 2013 HP1 TZ1 also gains "$H^{\ominus}$
  = −14 kJ" and three "$E^{\ominus}$ = …" lines from loose signs). Ten sample
  mark schemes: output identical. Confirmed lines 627 of 627.

### Raised and lowered figures left in text as Unicode characters (mcq_notation 55, written_notation 86)

- **Ruling (owner, check page, 2026-12-28):** on "0.5, 0.5³ and 0.5⁵"
  (9709 s09 P1): "we basically NEVER want unicode super script ⁵. alway use
  real maths expressions"; the line is "$0.5$, $0.5^{3}$ and $0.5^{5}$".
  Lowered figures the same.
- **Rule** (inline-math.js `plainScripts`, applied last in kernel.js to every
  text block): what no earlier rule set as a formula is set where it is a
  number to a power with the number it multiplies ("4.0 × 10⁻³") and the
  plain numbers listed before it; a whole chemical formula, ion, electron or
  nuclide (chemistry.js `chemicalFormula`; one capital that is no element
  stands for one: X(NO₃)₂, CDCl₃); a unit with its power; one to three
  letters with a raised script or up to four with a lowered one, upright,
  bold or italic as printed (x², sp², S₁, β⁻). One element with an index
  (F₂, S₁) is chemistry only beside other chemistry.
- **Footnotes (owner):** a mark is not a power. Left as text: a raised figure
  that also opens a block on the page, one after a year, one after an upright
  word of two or three letters ("sap⁴"; only units and sp orbitals pass).
  Not guarded: a mark on an italic word of one to three letters.
- **Check:** the 73 corpus papers, 13 others and eight 9701 papers, before
  and after: 43 papers, 396 lines changed; no formula lost; the new formulas
  listed by kind and read. Unicode figures outside formulas: 587 before, 152
  after. One IGCSE Literature paper with glossary marks (0475 s23 P12):
  "beacon¹", "eddy²", "throng³", "sap⁴" unchanged. Confirmed lines 627 of
  627, three of them rewritten to the ruling (9709 s09 P1, 9702 w21 P22
  "$\beta^{-}$ particle", 9709 s21 P31 "$z^{2}$").
- **Left (152 in these papers):** electron configurations ("1s²2s²2p⁶",
  "[Ar] 4s²"), concentrations in brackets ("k[CH₃CH₂CBr(CH₃)₂]", "]²"),
  scripts that broke off their base ("Br ⁻", "²⁻ (aq)", "m⁻)"), table cells
  ("v₁": the rule runs on text blocks only), "PDP⁻¹" and "sin³x".
- **Shapes:** "(", ")", "∪", "∩" (MathematicalPi, 0606 w17 P23) and the drawn
  ⦵ ring (9701 s25 P42) confirmed by the owner 2026-12-28. The √ recorded
  for 9709 w22 P31 p10 is not on that page nor in the session's other
  papers; unconfirmed.

### Mark schemes: answers under the wrong part, or none (scheme_layout 13)

- **Date:** 2026-12-31. Found while tagging 0654 and 0625 (207 papers).
- **Categories and first failing stage:** mark scheme layout (scheme-layout.js,
  scheme-outline.js) and links to parts (scheme-links.js).
- **Labels (scheme-layout.js `readLabel`):** a label the grid reader did not know
  started no entry, so its rows went to the entry above: "7(b(iii)" (0654 w16
  P33), "9b(i)", "3d(ii)", "5(b)(ii)1", "5(c)(i),(ii)". "3(a)(i)(b)" (0580 s22
  P43) is a third level, not two parts.
- **Question totals:** "Total: 13" in the last row was added to the last part's
  marks (0654 w16 P51-P63).
- **"max 2"** in the Marks column gave no mark (0654 s17-s20).
- **Text in tiles** (0654 w15 P21): each printed line is cut and the letter at
  the seam repeated. **Sideways pages** with no page rotation (0625 specimen
  2023): both gave no table.
- **Outlines (scheme-outline.js):** a "(i)" column far in, a question number
  outside the header box, "Question 2" headings, "(i)&(ii)"; a box round
  changed lines taken for a table, with its labels in it (0654 s15 P23 3(b));
  specimen schemes with no header box (0625 specimen 2020).
- **Misprinted labels (`alignEntries`):** a scheme that prints 9(b)(ii) twice, or
  1(f)(ii) for 1(g)(ii). Left-over entries take the left-over parts at the same
  place only where both are equally many and no marks disagree.
- **Check:** the listed papers' 181 schemes before and after, each new link set
  beside its question's wording; 58 schemes of 25 other subjects and IB: 5
  changed, each read, all better.
- **Still open:** practicals of 2004-2006 whose labels are printed apart or left
  out (0654 w05 P5, P6; s06 P5; w04 P3, P5); a part left out by Cambridge
  (0625 m18 P62 3(e), s23 P52 2(c), w23 P63 3(d)); "6.0 ÷ 0." (0625 s19 P33) is
  printed so.

### Practical papers with questions run together; marks on the wrong part (written_layout 107)

- **Date:** 2026-12-31. First failing stage: written layout (written-layout.js).
- **Questions run together** (0654 practicals, 2017-2019, 13 papers): the page
  opens "2  Notes for use in Qualitative Analysis for this question are printed on
  page 12." and was taken for the notes page itself, so the question number went.
- **Marks on the wrong part** (0654 s16 P52 3(c), P63 2(b); 0625 s18 P52 3(c), s20
  P53 3(b), w20 P62 3(b)): a wrapped line opened "(a).", "(a)(i) to (a)(ii). Record",
  "(a) and (b). Give" and reopened part (a).
- **Mark lost** (0654 s14 P31 4(b), s19 P51 6(c)): "[2]" below the answer lines "1 …"
  and "2 …", which were taken for the next question's number.
- **Check:** 207 papers of 0654 and 0625 and 42 of 16 other subjects and IB, before
  and after: outside these kinds nothing changed (0478 m24 P12 6(d) gains its [3]).
- **Printed so by Cambridge:** marks of the paper and the scheme differ: 0654 s15 P33
  5(c), s14 P31 2(f)(ii); 0625 s20 P52, w24 P62 and w19 P53 question 4, s19 P62 2(b)(iii).

### Choices mixed with the question; an answer's first line on the part before (mcq_layout 52, scheme_layout 14)

- **Date:** 2026-12-31. First failing stages: MCQ boundaries (mcq-boundaries.js),
  scheme layout (scheme-layout.js).
- **Question text inside the choices** (0625 m18 P22 Q38): the raised 3 of ³₂He came
  first and gave the question a wrong left edge.
- **No choices** (0654 w15 P13 Q17): the choices are formulae opening "C", like the
  letter C.
- **First line on the part before** (0625 w19 P33 11(b), w21 P32 7(b)(ii)): the
  answer is printed a little higher than its label.
- **Check:** 47 multiple-choice papers of 11 subjects and IB, before and after: only
  the two questions above changed. Schemes: 181 of 0625 and 0654 and 58 others.
- **Printed so by Cambridge:** 0625 w21 P32 12(a) "gamma OR", m20 P42 7(b)(i).

### Choice pictures cut, shared or missing (mcq_layout 53)

- **Date:** 2026-12-31. First failing stage: MCQ graphics (mcq-graphics.js).
- **Stacked pictures cut at their letters** (0625 s05 P1 Q34, w03 P1 Q23, s21 P12
  Q26; 9702 w22 P13 Q28): each letter stands halfway down its picture. The cuts now
  fall in the empty bands between the pictures.
- **One drawing cut into four** (0625 w20 P11 Q22, s18 P12 Q14, w24 P22 Q21; 0654 s15
  P11 Q15): the letters stand in a row inside it.
- **Upright arrow missing** (0625 w24 P23 Q25, w09 P11 Q20, m16 P12 Q25): narrower
  than 13 pt, taken for a stray rule.
- **Pictures on the wrong choice** (0625 y20 P2 Q11): letters beneath the pictures,
  all drawn as one path.
- **Check:** 165 papers of 0625, 0654, 10 other subjects and IB before and after: 36
  questions changed, each compared with its page.
- **Open:** 0625 w04 P1 Q27 (= 0654 w04 P1 Q37) choice A still shares a box with the
  circuit.

### A whole page stored as the figure; sub-questions lost under it (written_layout 108)

- **Date:** 2026-12-31. First failing stage: written artwork and tables (kernel.js).
- **Page-wide figure** (every subject, about 2004 to 2013; 0625 s13 P31 Q7, 0606 w12
  P22 Q2, 9702 s10 P42 Q1): the vertical rule of the "For Examiner's Use" column was
  taken as artwork and joined to the drawing, or to a line between questions.
- **Sub-questions lost** (0625 w03 P3 1(a)(ii), 3(b), 4(a), 5(b)(i), 9(a)(ii), 10(a);
  s05 P5 1(a)(i), 2(a)): a white rectangle behind the page was read as a table.
- **Check:** 69 written papers of 11 subjects, 2002 to 2021, before and after; most
  of the changed questions compared with the page, all of them repairs.
- **Open:** fractions at the end of a sentence whose bar stays a small figure (0625
  w19 P53 2(b)(iii), w21 P53 3(c), w21 P63 3(d)); the university's logo (0625 s05 P5
  4(m)); the answer booklet's cover (0625 w02 P5 4(l)).

### A range of parts kept only its first part (scheme_layout 15)

- **Date:** 2026-12-31. First failing stage: scheme labels (scheme-outline.js, scheme-layout.js).
- **Range printed as one label** (0625 s15 P51 1(b)(ii)–(iv) and (v)–(vii), s15 P52
  4(a)–(h), w15 P52 4(a)–(g), w10 P52 4(c)–(e), w12 P51 2(b) to (d)): the entry stood on
  the first part and its answer began "–(iv)". Every part in the range is named now.
- **Check:** the 10 papers of 0625 found with such ranges, and 345 schemes across
  Cambridge and IB before and after: only the ranges and the label after one changed.
- **Then open, mended in scheme_layout 16:** "4 MP1" and "(b" with its bracket apart.

### Choice letters of a drawing set as one string (mcq_layout 55)

- **Date:** 2027-01-01. First failing stage: choice letters (mcq-boundaries.js).
- **Symptom:** a question about points on one drawing had one or two choices (0625 m16 P12
  Q12: A only); "B C D" stayed in the stem. 14 questions in the library: 9708 Paper 3
  (w18 to s25), 0654 m23 P12 and w19 P11 Q9, 0610 m25 P22 Q31.
- **Rule** (`separateLetters`): a line of nothing but choice letters is a line for each,
  when they are exactly the letters no other line of the question gives. One printed
  again over the string (9708 w18 P32 Q10) is the same letter. Letters close together in
  one string label one drawing, which stays whole in the stem.
- **Check:** 12 of the 14 questions have four choices and a whole figure (the other two
  are reprints of them); 20 other papers of multiple choice are unchanged.
- **Open:** ten questions lose a letter that stands 3 pt after the choice before it, read
  as one line with it (0652 w19 P11, P12, P21, P22 Q18 and P21, P22 Q4; 0625 s03 P1
  Q25, Q35, Q40; 5962 2023 specimen Q12 not looked at).

### An introduction between two parts stayed on the part before (written_layout 110)

- **Date:** 2027-01-01. First failing stage: segmentation (written-layout.js).
- **Symptom** (0654 w13 P61 5(d), P62 6(a)(iii); 0452 and 9706, where most questions give
  figures between parts): what introduces a part, with its figures and tables, ended the
  part before it, after that part's mark.
- **General rule:** after a part's mark, a line of four words or more that opens with a
  capital and stands no further in than the part's own label opens an introduction (a
  part's own text is indented past its label). It is held (`lead`, `introduce`), with
  whatever is printed below it, also over a page, and goes to the part that opens next. A
  second mark, a total or a new question leaves it where it was.
- **Must not change:** the table or graph an answer goes in, printed under its mark (0460
  w12 P42 2(b)(ii), w19 P43 2(d)(i)): a line inside a table opens none. IB, whose marks
  stand above the answer lines, is left as it was.
- **Check:** 311 Cambridge papers before and after: 44 changed, no mark, part or block lost.
- **Open:** a centred title over the introduction ("Additional Information", 0452) stays
  on the part before.

### Labels, parts lettered otherwise, and a margin line (scheme_layout 16, written_layout 109)

- **Date:** 2027-01-01. First failing stages: scheme layout (scheme-layout.js), links
  (`alignEntries` in scheme-links.js), reference pages (written-layout.js).
- **"4 MP1" as one string** (0625 s17 P53 and P63): question 4 had no scheme and its 15
  marks stood on question 3. The number and the first point are two items now, and
  "MP2" under the question numbers belongs to the answer (it was lost).
- **"(b" and ") correct plots" as two strings** (0654 s13 P63): 1(b) stood inside 1(a).
- **A scheme that letters its parts otherwise** (same paper, 6(a)-(e) for 6(a),
  6(b)(i)-(iii), 6(c)): placed by order, only when as many entries as parts carry the
  same marks in the same order.
- **"Page 2 of 3" in the last answer of a page** (0970 s26 P11, P12, P21, P22): a hosting
  site's line in the page's margin was taken for the table's last rule.
- **"Chemistry practical notes"** (0652, 0653, 0654 Paper 5, 2002-2013): the page of notes
  stood at the end of the last part. It is a reference page now, as the later heading.
- **Check:** 250 schemes before and after, 18 of the 86 papers with the notes: only the
  cases above changed.
- **Open:** schemes printed as one table on a whole question (0654 s13 P62 Q3, w13 P52 and
  P53 Q3) stay on the question; 0625 w17 P33 Q9 letters its parts otherwise but its marks
   are codes.

### Cambridge papers with text but no question found (written_layout 111)

- **Date:** 2027-01-02. First failing stage: written layout, "No written questions found."
- **Cause:** the number is not a figure at the standard margin. It is a word and a
  figure in the paper's language ("問1", "Bölüm 1", "ИЛИ 1 (b)"), stands in a margin
  further left or right, or is a speaking card's letter behind a cover of its own.
- **Change:** the second reading, which runs only when no question opened, knows these
  forms (`otherNumbers`, `cardCover` in `choice-layout.js`). A number opens a question
  only when it is the next one expected.
- **Checked:** 53 of 59 such papers now read; their questions were compared with the
  print. The 29 stored papers that need the second reading are unchanged.
- **Open:** three design answer sheets; multiple choice papers printed at 1.41 times the
  size (0625 s17 P23, 9701 w15 P12, 9706 w16 P11 and P12, 9708 w15 P11, 9708 s17 P32);
  0518 Thai (font without readable codes); 39 IB papers in 14 languages. Another 147
  have readable text only on the cover, and 19 a broken font: they need text recognition.

### Heavy drawings took minutes a page (geometry_reading 11)

- **Date:** 2027-01-01. No single stage: many searches compared every shape of a page
  with every other (0460 w13 P11 p24, 64,329 shapes; an IB Physics HL P3 in Spanish).
- **Change:** readers ask what stands near a place (`near.js`) instead: arrows, flow
  graphs, box plots, chart checks, table cells, fraction bars, square grids, axes, mean
  bars. Long outlines are traced once (`halvesOf` in geometry-solids.js).
- **Same result, by design:** no reading may change. 98 papers before and after (the two
  stalled ones, 19 other heavy ones, 45 ordinary, 24 mark schemes, 8 once failed):
  output identical byte for byte. The version is raised only so that failed papers are
  tried again.
- **Time in a browser:** 0460 w13 P11 21 min to 17 s, the Spanish paper 8 min to 32 s;
  slowest page met 13 s (0460 m21 P42 p3, 111,749 shapes).
- **Open:** ray diagrams still compare every pair of lines, up to the reader limit;
  hidden ink and dotted lines are still read piece by piece; the limits remain.

### Limits that silently stopped a reader (drawing readers, written_chart 52, mcq_chart 74)

- **Date:** 2027-01-01. Stage: drawing readers, joined dashes, bar patterns.
- **Cause:** a reader stopped after 1,000,000 comparisons, dashes were not joined beyond
  1,500 pieces, and a bar's pattern was not read beyond 1,500 marks. The limits covered
  searches that compared every shape with every other.
- **Change:** the three limits are gone. The searches ask by place (`near.js`, now with
  `placesOf` for lists that grow): ray diagrams, circuits, logic gates, pedigrees,
  molecules, particles, pies, dashes, bar patterns, and the grouping of artwork in
  multiple choice (`nearbyGroups`). `payload_json.skipped_readers` is no longer written.
- **Checked:** 69 question papers against the same engine with its limits taken off, and
  24 mark schemes: output identical. In the 14 heaviest papers every reader was also run
  with its key words supplied, so that none declined early: the slowest took 1.2 s.
- **Open:** rules by which a reader says "this is not my kind of figure" by a count
  remain (waves over 140 lines, geometry and forces over 60, fields over 90, particles
  over 150 circles). They are part of recognising a figure and were not changed.

### Pieces of a watermark taken for figures (figure_capture 6)

- **Date:** 2027-01-01. Stage: page evidence. Caused by figure_capture 5 (next entry).
- **Cause:** a watermark drawn as outlines is told by faint ink that runs across nearly the
  whole page. The copies cut off at the page's edge were set aside before it was looked
  for, so the rest no longer reached far enough and its letters became figures and tables.
- **Change:** `withoutWatermark` (geometry.js) judges all that was drawn (`drawnPaths`) and
  takes the watermark from both lists.
- **Checked:** 38 watermarked question papers, all of June 2026 and all misread by version
  5, against the reading before it: 34 identical, 3 differ in notes only, 1 in hidden ink
  left out of its pictures. 40 watermarked mark schemes identical. Found by the safety
  sample of the importer (0452_s26_qp_12); the 85 papers checked for version 5 held none.

### Hidden ink and dotted graph paper read piece by piece (figure_capture 5, written_chart 51, mcq_chart 73)

- **Date:** 2027-01-01. Stage: page evidence, before any reader.
- **Cause:** patterns painted far beyond the clip that cuts them off, and dotted grids
  drawn as solid lines under white marks or as hundreds of short strokes. Readers met
  tens of thousands of shapes that print as a few hundred lines, or as nothing.
- **Change:** `printed-ink.js` works out once per page what prints. Clipped-away ink is
  set aside and left out of saved pictures; a dotted line of graph paper is one line with
  its pieces listed (`pieces`) and its dashes noted (`printed_dash`). Hatchings still ask
  for every stroke (`drawnPaths`). Lone dashed lines stay in pieces: hidden edges and
  rays are told by them.
- **Axes on graph paper:** six or more grey lines as heavy as the single black upright and
  the single black level line are grid; the black ones are the axes (`chart-axes.js`). A
  grid line under an axis is not seen and no longer decides whether the grid is dashed.
- **Checked:** 85 papers before and after; 77 identical, 4 differ only in notes of readers
  stopped by the limit. Changed figures drawn beside the print: IB Physics nov17 HP1 p5,
  p18, may19 SP3 TZ2 p4, p7, p13, HL P3 in Spanish p6, p10, p36, Economics nov14 HP3 p4,
  p6, p10. None is worse: the
  five of nov17 p18 were not read as graphs before, the Spanish p6 had wrong axes, its p10
  and p36 had no grid, and may19 p4 and p7 had their dotted grids drawn solid.
- **Open:** error-bar caps and some tick numbers of these
  graphs are missing as before.

### One drawing stopped the whole paper (glyphs 48, field_reading 4)

- **Date:** 2026-12-31. First failing stages: drawn glyphs (glyph-identity.js), field
  diagrams (fields.js).
- **"Maximum call stack size exceeded"** (0654 and 0973 w23 P31, 0654 m22 P42, IB
  Finnish B May 2024 SL listening): a drawing has more points than a browser worker
  accepts as arguments of one call. Node's larger stack hides it; run with
  `--stack-size=500` to see it.
- **"Cannot read properties of undefined (reading '0')"** (0625 and 0972 s23 P32, 0445
  s22 P41 and P43): a speck, all its points within 0.3 pt, was taken for a line.
- **Scope:** only papers whose reading failed.

### Copyright notice at the end of the last question (mcq_layout 56, written_layout 112)

- **Date:** 2027-01-02. First failing stage: page text that is no question (mcq-layout.js
  `questionLines`, written-layout.js `copyright`).
- **Symptom:** "To avoid the issue of disclosure of answer-related information …" stood in the
  last question of 44 papers (17 multiple choice, 2016 to 2023; 27 written: 9489, 9608, 9702
  Paper 5, 9707). Both readers knew only the paragraph "Permission to reproduce items …"
  before it, which is set apart from it or printed elsewhere.
- **Rule:** the second paragraph opens the notice as well.
- **Checked:** 8 of 142 multiple-choice papers and all 12 written papers read changed by that
  one block; 21 papers from the word index read again, none keeps it.
- **Left:** 0625 w18 P13 Q2: the section letters A to D along a time axis. The dashed lines
  between them are taken for a table, so the drawing loses them and "B C D" becomes one label.

### Ticks, arrows, circled numbers and gap dots without a code (glyphs 49, ib_written_layout 39)

- **Symptom:** ticks and crosses in tables, arrows in word equations, the dots round a gap's number
  ("……1……") and ➊ to ➑ were unread (U+FFFD, or a private code that prints blank).
- **Cause:** PDF software redraws the glyphs of Wingdings and Arial, so the exact outline no longer
  matches. The font still names them (checkbld, xmarkbld, elipsis, barb2right, onesansinv …), but
  those names are not in the Adobe list.
- **Rule:** the verified names are read (`windowsNames`); copies of the fonts without names are read
  by 15 reviewed outlines. Only names compared with a printed page are listed.
- **Also:** an IB question's first line, rewritten without the stop of its number, fell back on the
  file's codes. It now keeps its signs as read.
- **Checked:** all 29 shapes against print. 54 papers and schemes: unread signs 1387 to 444, no part or
  mark changed. 63 IB papers, 24 of them maths, science and economics at random: no part or mark changed.
- **Left:** ECONO May 2014 HL P2 4(a)(i) now reads "infal tion". `glyphOrder` (written-math.js) sorts a
  line with a bracket by position, and the "l" of a ligature stands a hair after the next letter. It
  passed over lines with a private code. The fault is older ("confil ct", "difef rence") and waits for
  the maths session. So do Ω and other Greek letters without a code.

### A scheme's table with a part to each row (scheme_layout 17)

- **Symptom:** 0654 s13 P62 Q3, w13 P52 and P53 Q3: the scheme of every part stood as one table on the
  question, and the parts had none.
- **Cause:** the outline reader (scheme-outline.js) gave a table to the part it stands in, whole. Labels
  were read only outside tables, or in a table's first cell.
- **Rule (`partRows`):** rows that start with part labels running on from the last part are those parts'
  own, each under the table's headings. Marks: the row's last cell ("[max 2]"); or the mark printed
  under the table ("[6]"), shared out by the points (";") only where these add up to it
  (`maximum_origin=points_of_group_total`), else left open. "Total [5]" in the last row is the question's.
  A table whose headings hold a label is left whole.
- **Also:** marking tables of 9702 Paper 5 whose label or mark column has no heading are read as such.
- **Checked:** the 62 stored schemes with such rows, all read again, and 40 others. Changed for the better:
  5 of 0653 and 0654, 8 of 9702, 24 of 9716, 2 of 9717, 2 of 9719; the other schemes read as before.
  One of each kind compared with print.
- **Left:** 9719 w16 P22 and P23 print "[1]" under the answer inside its cell: the parts have no maximum.

### Fractions, underlines and nuclides in multiple choice; ligatures in word order (page_text 51, mcq_layout 57, mcq_notation 57, written_notation 88)

- **Date:** 2027-01-02. The faults of the maths handover of 2 January
  (`/home/node/peep-maths-handover/HANDOVER.md`), each compared with the printed page
  by Claude before and after. The trial patch `fractions-untested.patch` was judged
  part by part: each of its four parts and the 3 pt allowance in `mcq-layout.js`
  is needed by at least one mended fraction and changes nothing else; all are kept.
- **Stacked fractions (mcq-math.js `stackedFractions`, `partReading`):** abbreviations
  (p.d., e.m.f.) are words of a part, `\text{p.d.}`; bars up to 400 pt; a line whose
  trailing blank Word set on another row is placed by its ink, also when a part
  takes its row's neighbours (`grow`: "A" over "2" of 0653 w24 P22 Q39); a raised
  figure after a blank keeps its height (V²/R); a part may be 3 pt wider than its
  bar (a Symbol λ). Mended: 0653 s25 P23 Q38, s24 P13 Q39, s24 P21 Q30 (mg/h, which
  is what the page prints) and Q38, s24 P22 Q14, s21 P22 Q34, m24 P22 Q40 A, w24 P22
  Q39 A; also 0625 m23 P22 Q40 (1/d), 9702 w25 P11 Q31 D, 0653 s25 P13 Q37 (V/I).
- **Inline fractions (`inlineFractions`; mcq-layout.js `joins`):** both halves fused,
  one ending its line and the other opening the next ("density of X = 2" | "1 ×
  density of Y"); the charge-on-subscript join no longer takes halves with a short
  drawn bar between them. The term after a fraction (italic letters, brackets,
  smaller scripts) is one formula with it, after nothing in a choice or after
  algebra (italic letters, Greek, upright sin/cos/tan set as operators, operators)
  anywhere: ½mv², ½(mv)², mgh − ½mv², Vt sin θ + ½gt², E = ³⁄₂kT. Mended: 0653 s24
  P21 Q30 KE, 0625 s16 P22 Q9, 0653 w08 P1 Q30; also 9702 m22 P12 Q10, s16 P13 Q7,
  s15 P12 Q2.
- **Underlines (underlines.js; mcq-math.js `underlineSpecies`):** Word underlines a
  run with scripts in pieces, lower under a subscript, raised under a superscript;
  each piece met the next and was taken for ruling. A chain of single rules, end to
  end within 8 pt of height, is one underline at its longest piece's height, its
  outer ends in open space. A rule is a fraction bar over a line only when that
  line's baseline is within 1.5 em (the "C" of the next choice under an underlined
  "C"). A coefficient stays outside the underline: `{2\underline{\ce{HCl}}}` (the
  same braced form as `{\underline{\ce{ZnO}}}`; neither seen in a browser). Mended:
  0971 s21 P21 Q21 (the pieces were also cut out as figures), 0653 s22 P21 Q18, y25 P1 Q17.
- **Nuclides (mcq-layout.js `joins`; mcq-math.js; nuclides.js `leftScript`):** a lone
  script-size number after an arrow or sign is the next symbol's prescript; blocks
  the layout joined are searched for nuclides (only `\ce` ones); a kerned digit pair
  may overlap by a tenth of its size (Arial "11"). Mended: 0625 s16 P21 Q38, 0972
  s25 P21 Q36, 0653 s21 P12 Q16 B; also ³⁹₁₉K⁺ (9701 s13 P11 Q5), ⁴¹₁₉K⁺ (IB Chemistry
  Nov 2024 HL P2), ¹¹¹₄₇Ag (0652 w16 P21), 0972 s19 P21, ¹³₆C in 9702 s16 P13 Q38 A, B, D.
- **Word order (written-math.js `glyphOrder`, reported by the session on ERRORS-FOUND
  section 9):** origins under 0.05 pt apart keep their printed order; the widthless
  second letter of a ligature stood 0.01 pt past the next letter ("infal tion",
  "text(paragraph ➋)", IB Economics May 2014 HL P2 4(a)(i)).
- **Left (in the handover with reasons):** 0653 w07 P1 Q19 (a 6.5 em drawn arrow; the
  drawn-arrow reader is written-only and stops at 3 em), 0653 s19 P21 Q27 C (bonds
  drawn through a repeat unit's brackets: notation is the owner's choice), "V²R",
  "P = V²I" left as Unicode (plainScripts reads one letter with its script only),
  9702 m21 P12 Q20 A "1 2 Fx" (halves fused in a block joined by another rule),
  0653 s21 P12 Q16 A and B (the nuclide stands after its sentence), 9702 s16 P13 Q38 C
  and the antineutrino's bar.
- **Check:** on main b2f8ccd before and after: the 73 readable corpus papers (confirmed
  lines 627 of 627 on both), 80 others (the 27 papers of the handover, 52 sampled
  multiple-choice papers of 0610, 0625, 0652, 0653, 0654, 0971, 0972, 9700, 9701, 9702,
  and IB Economics May 2014 HL P2) and 30 sample mark schemes (identical but for the
  version numbers). 3 corpus papers and 23 others changed; every changed line was read
  against the page. One change that made "½Fx" worse (9702 m21 P12 Q20 A) was found
  and taken back before this check. Not seen in a browser.

### The last line of a long cell goes to the next choice (mcq_layout 58)

- **Symptom:** 0970 2018 specimen P2 Q28, 0971 s25 P21 Q30, 0654 w22 P21 Q7: in a table of choices the last
  line of a cell stood in the row of the next letter.
- **Cause:** `choiceTable` gave each line to the nearest letter. The letter stands on a cell's first line, so
  a third or fourth line can be nearer to the letter below.
- **Rule (`rowsFromTop`):** where every cell of every row starts level with its letter and clear of the line
  above, a line belongs to the letter above it. Any other table is read by the nearest letter, as before.
- **Checked:** 120 papers old against new: Q30 and Q7 changed, both as printed, nothing else did. Q28 as printed.

### Question numbers left of an imprint set in (written_layout 113)

- **Date:** 2027-01-02. From section 2 of the maths handover
  (`/home/node/peep-maths-handover/HANDOVER.md`): 9231 June 2021 P21 and P22 ("3 y"
  hides question 3 and those after it). Compared with the page by Claude.
- **Cause:** the "© UCLES" imprint sets the page's text edge (written-layout.js
  `page`). On the even pages of these papers it stands at 70 pt, while the numbers
  stay at 49.6 pt, so the edge moved 20.4 pt in and the numbers fell outside the
  number column. The fallback for text left of the imprint took only a number joined
  to its text on one line (8281 essays). Question 1's number stands apart from its
  "(a)"; question 3's stands beside a graph, with the axis label "y" on its row; and
  question 7's has the ink of a formula over it. Questions open only in order, so
  every one after question 2 was lost.
- **Mend:** left of the imprint, as already for a page set 5 to 14 pt in, a bold
  number opens its question when its text begins on its row. It also opens it when
  it opens the page with nothing left of it or above it, the test already used for
  pages set 14 to 24 pt in. It must still be the next number expected.
- **Check:** on main 597b1fe before and after: the 73 readable corpus papers
  (confirmed lines 627 of 627 on both) and 125 papers the rule might reach (9231
  2020 to 2023, 8281 essays 2013 to 2019, 8685 2020, 9274 2011, 0420 2009). Only
  9231 s21 P21 and P22 changed: 8 questions where there were 2, with their number lines
  now the questions' numbers and no text lost. Not seen in a browser.
