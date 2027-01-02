# Whiskers extraction provenance and maintenance

Whiskers is Peep's only extraction engine: browser-native ES modules in
`webui/whiskers/`, run by the browser extraction worker and the Node CLI
(`tools/whiskers.mjs`). This document is the contract for component revisions,
stored provenance and automatic maintenance.

## Component registry

`webui/whiskers/versions.js` is the single registry. Each component has an
independent positive integer behaviour revision and named dependencies.
Revisions describe executable JS behaviour only; they are unrelated to the
application, schema or API version, and to the revisions of the retired Python
engine (tag `python-final`).

| Component | Main modules |
| --- | --- |
| metadata | `identification.js`, `catalogue.js`: filename/cover checks and exam metadata |
| classification | `identification.js`: profiles, routing, paper identity and format |
| glyphs | `unicode.js`, `unicode-defaults.js`, `glyph-identity.js`, `glyph-names.js`, `glyph-outlines.js`, `unread-symbols.js`, `typography.js`: Unicode and glyph interpretation, including glyph identity from embedded font programs |
| page_text | `mupdf-evidence.js`, `page-text.js`, `text-evidence.js`, `underlines.js`: lines, geometry, measured advances, drawn underlines |
| mcq_layout | `mcq-boundaries.js`, `mcq-layout.js`, `mcq-labelled.js` (questions headed "Question N"), `mcq-sections.js`, `mcq-tables.js`, `mcq-graphics.js`, `mcq-labels.js` |
| written_layout | `written-layout.js`, `written-display.js` (row grouping), `written-tables.js`, `paragraphs.js` |
| mcq_notation | `mcq-math.js`, `math-glyphs.js`, `nuclides.js`, `scripts.js`, `chemistry.js` (mhchem `\ce{}` for all chemistry) |
| written_notation | `written-display.js`, `written-math.js`, `case-fractions.js`, `math-glyphs.js`, `scripts.js`, `inline-math.js`, `nuclides.js`, `chemistry.js` |
| mcq_typography / written_typography | `text-styles.js`: source font spans and typed runs |
| figure_capture | `assets.js`, `layout-drawings.js`: retained vector/raster capture |
| mcq_artwork / written_artwork | `mcq-graphics.js`, `written-artwork.js`: figure grouping and label ownership |
| mcq_chart | `mcq-chart.js`: MCQ chart axes and series; `chart-axes.js` and `chart-series.js` (shared with `written_chart` and `chart_series`) also feed it |
| circuit_reading | `circuit.js`: electrical circuits as `netlist.electric`, written and MCQ; shares path, paint and box helpers in `drawing-geometry.js` with the other figure readers |
| scheme_layout | `scheme-layout.js`, `scheme-ruled.js` (the older ruled tables of 2002–2016), `scheme-outline.js` (the unruled outlines of 2002–2016), `mark-scheme.js` (with the ported fallbacks `scheme-fallbacks.js`, `scheme-structure.js`, `scheme-semantics.js`): ruled-grid and outline mark-scheme reading, marking points, level descriptors |
| scheme_notation | `scheme-notation.js`, `scheme-blocks.js` (bands of built maths read from glyphs): mark-scheme cells as runs; turns page evidence into the reading frame and runs the `written_notation` cell readers on it |

`fractions.js` shares bar geometry and notation across the written, MCQ and
scheme readers. Their thresholds and decisions about which ink belongs to a
fraction stay local. Check all callers of a changed helper, including written
layout and table placement, before deciding which components to increment.

`roots.js` shares outline measurements between page evidence and scheme
notation, but each reader applies its own shape tests. Its sign and index
conventions also connect page text to written and MCQ notation.

`brackets.js` lists Unicode and Symbol pieces in opening/closing pairs for
page text, written, MCQ and scheme readers. Each reader chooses which
encodings and incomplete or mixed runs it can accept.

The registry covers Cambridge and IB question papers and scheme readers.
`verifiedPipeline` checks paper routes; the maintenance planner checks scheme
readings against their own components. [Scheme capture and proposed links](mark-schemes.md)
do not imply full scoring semantics. Register a component, its dependencies
and its pipeline membership before its output is stored.

Increment a component when its output changes meaningfully; pure refactoring
needs no bump. Shared helpers (for example `math-glyphs.js`) can require bumps
to every component that uses them. Dependency changes invalidate dependants:
bumping `mcq_layout` invalidates MCQ notation, typography and artwork;
bumping `figure_capture` invalidates artwork but not text or notation. Cycles
and unknown names are errors. Rendering and debugger changes are outside the
semantic graph.

## Stored provenance

Every run stores, in `extraction_run`:

- `configuration_json`: `engine` (`whiskers-js`), `engine_revision`,
  `evidence_provider` (for example `mupdf-1.28.6`), `resolved_path`, edition
  and edition status.
- `components_json`: the complete dependency closure for the pipeline, e.g.
  `{"mcq_notation":{"version":1,"inputs":{"mcq_layout":2,"glyphs":1}}}`,
  even when a stage found nothing.
- `configuration_json.glyph_inputs`: every glyph assignment key the run looked
  up, with the effective value at lookup (a library assignment or a shipped
  `glyph-outlines.js` entry) or `null` when none applied. Keys come from
  the debugger glyph assigner (`glyph_assignment`): `outline:<sha256>` for an
  exact embedded outline, `name:<font>/<glyph>` otherwise. Shapes drawn as
  page paths and looked up by `readDrawnGlyphs` record `path:<sha256>`; these
  are shipped-only (the assigner accepts no path keys). Glyphs left raw are
  listed in the run diagnostics under "Undecoded symbol glyphs".
  From glyphs 44, question and scheme runs also retain negative lookups on
  readable slots and competing keys, before page assembly joins characters.
  "Conflicting glyph readings" records differences with their source
  positions and decision basis. A reference correction is not a confirmed
  assignment. Prior runs do not acquire keys retroactively.
  From glyphs 45 the diagnostic "Likely barcode components" keeps machine
  marks separate from "Undecoded symbol glyphs". Both retain source positions.
  From glyphs 50 a barcode's shapes are kept once each, the first occurrence with
  its `count` over the document, and at most 32 of them; `occurrences` and
  `shapes` give the totals. Earlier runs list every page's shapes (about 300 KB
  for a paper with a barcode on each page).
  Usage and nearby text are review evidence, never assignment keys.
- `importer_name` `whiskers-js-<pipeline>` and `state`
  (`succeeded`, `needs_review`, `failed`).

Question revisions resolve to their exact run through
`question_revision.extraction_run_id`; never assume the newest run. Document,
page and source records resolve through their document.

A run is in one of four states:

| State | Meaning | Read again automatically |
| --- | --- | --- |
| **current** | `verifiedPipeline` (`versions.js`) matches the engine, engine revision, evidence provider, importer name and exact component snapshot | no |
| **unaffected** | an older snapshot, and every version step from it to the current one has a [declared scope](#update-scopes) that rules this paper out | no, except as a [sample](#samples-outside-the-scope) |
| **outdated** | any other older snapshot | yes |
| **unknown** | another engine, including Python runs in existing banks | yes |

An unaffected run keeps its stored versions, and the interface shows it as an
older version unaffected by later changes, never as current. Never stamp current
versions onto existing runs, and keep `components_json` intact through copying,
export and reconciliation. A version bump alone never rewrites stored provenance.

## Update scopes

`webui/whiskers/scopes.js` holds, for a component and a version, which papers
that version can affect. It is data; `webui/whiskers/run-state.js` applies it.
**Every version bump adds an entry there**: a scope, or `affects: "all"` with the
reason it reaches every paper. A version without an entry affects every paper.

`affects` lists alternatives; a paper is affected when any of them may hold. One
alternative is a set of conditions that must all hold:

| Condition | Holds for |
| --- | --- |
| `role`, `route`, `board`, `syllabus`, `component`, `series` | a paper with one of the listed values (`component` is the paper number without its variant) |
| `year: [first, last]` | a paper of those exam years |
| `format` | a stored native object of one of the formats |
| `figures`, `tables` (`true`) | any stored figure (figure, graph or matching block) or table |
| `diagnostic` | a run diagnostic with one of the reasons |
| `glyph` | a run that looked up one of the glyph keys (glyphs 44 onwards) |
| `tried` | a figure that one of the readers was given, whether it read it or not |
| `font` | a font whose name begins with one of the texts |
| `variant` | a mark scheme whose layout its reader named as one of these (`structure.variant`) |

Rules:

- A paper is ruled out only when every alternative has a condition **known** not
  to hold. A missing fact, an unknown condition or a paper with no identity
  counts as affected.
- A run skips several steps only when each one rules the paper out. A component
  the run does not have counts from version 0; one the pipeline no longer has,
  or changed dependencies, make the run outdated.
- A scope covers everything the change does to the output, including through
  dependants, shared helpers and diagnostics. Trace every caller first.
- **A fix often helps papers where the reader found nothing.** A chart fix must
  cover figures not recognised as charts, so `format: ["chart"]` alone is wrong:
  use `figures`, or `tried` where the change is inside one reader. Something
  never captured as a figure at all has no fact: then the scope is every paper of
  the route.
- A scope never excuses a run that is not `succeeded` (question papers), was
  reverted, or whose glyph readings changed, nor a new engine revision or
  evidence provider.
- Only a declared scope can skip a paper. A measured rate never does.

### Facts a run records

A run stores in `configuration_json.facts` what later scopes can use:

`{ "figures": 12, "tables": 3, "formats": { "chart": 2 }, "maths": 31, "tried": { "pie": 9 }, "fonts": ["AllAndNone2"] }`

`maths` counts the formulas: a paper with none is not queued for the maths second reading. `tried` counts the figures given to each drawing reader, so one that declined is
known. `fonts` are the names without subset prefix, left out when there are more
than 40. For older runs `figures`, `tables` and `format` are read from the stored
questions, and `tried` and `font` are unknown. Old runs gain facts only when they
are next read for another reason. Facts are not output: E7 leaves them out.

Still to consider, each unrecorded now: figures dropped before storing, the number
of glyph readings changed by outline evidence, and per-reader reasons for declining.

### What a re-read changed

A re-read stores in `configuration_json.change` how it differs from the revision
it replaces, for question papers and mark schemes:

`{ "run": 812, "from": { "written_layout": 105 }, "parts": ["text", "chart"], "outside": true }`

- `from`: each component whose version differs, with the replaced version (0 when
  it was absent); the new versions are the run's own. `null` when the replaced run
  is another engine's. All are recorded: a change is never credited to one of them.
- `parts`: `structure` (questions, parts, choices, marks), `text`, `notation`,
  `typography`, `tables`, `pictures`, `positions`, and each native format by
  name. Empty means the same output. Row IDs, timings and provenance are left out.
- `outside`: the replaced run was unaffected, so any part listed shows that a
  declared scope is wrong.
- A comparison that fails is left out and never stops the save.

`webui/whiskers/change-metrics.js` summarises the last re-read of each paper by
role, board, syllabus, component, route and five-year band. Rates come with the
number of papers behind them; fewer than 20 is unknown. They order updates and
feed estimates, nothing else.

### The same output

An automatic re-read that gives the stored run's output is not saved again. The
stored run, its questions and its versions stay untouched; `reading_same` notes
beside the run the versions, provider, looked-up symbols, facts and `change`
(with no parts) of that newest reading, and whoever judges whether a document is
due reads the run through the note (`webui/whiskers/reading-same.js`). So a
version bump alone still rewrites no stored provenance, and a paper is only
saved in full when its reading differs.

- **Question papers** are told apart by a fingerprint of the whole output as E7
  defines it (`same-output.js`: the snapshot without times, versions and facts),
  kept with every run saved from now on. A run saved before has none: once, the
  new reading is stored beside it in the private image, compared (the parts
  above, the run's state, profile and diagnostics, the document's metadata and
  the paper's shared resources) and undone when nothing differs.
- **Mark schemes** are written as before inside a savepoint and undone when the
  reading, the run's state and diagnostics and every link to a question part
  are as stored.
- On Hosted the workers that read ahead also compare, without saving: the
  notes of papers found the same wait for one save of them all
  (`recordSame`), which looks at each again (still the document's latest run,
  the same fingerprint or none, the same symbols read by hand). Papers that
  differ go through the save of one paper after another as before.
- Never for a re-read a person asked for or approved, a run that did not
  succeed, a reverted run, or another engine's run: those are saved as before.
- The note goes with its run when the run is deleted. Peep can work it all out
  again; a library without the table behaves as before.

### Samples outside the scope

After each update up to **30** unaffected documents are re-read, chosen by a hash
of the original and the current versions, in turn from each set of steps, so the
choice is the same on every plan. If none of 30 changes, fewer than about one in
ten of the skipped papers would (95% confidence): a bounded check, not proof. Any
change is listed in Activity under Needs attention.

### Before a change ships

- `node tools/update-preview.mjs BACKUP.sqlite` counts the papers a change would
  re-read, why, and how many the metrics expect to change. It refuses a library in use.
- `node tools/regression.mjs LIST.jsonl --scope` checks papers inside and outside
  the declared scope. Any changed hash outside means the scope is wrong.

## Unread symbols

Cambridge's maths fonts (MathMagic's `MM…`, and the distributor's `AllAndNone`
that merges them with a paper's other fonts) print symbols under private codes:
"g" prints ⋯. A glyph of such a font is an **unread symbol** when no font
default, reviewed outline or library assignment names it and its drawing is
unlike its code's character in all nine built-in faces
(`webui/whiskers/unread-symbols.js`). `AllAndNone` also merges handwriting,
small capitals, music and Arabic figures, which are unlike those faces and
still correctly coded, so there it must also: have a reviewed maths symbol in
its program, not stand inside a word or a longer number, and not be the small
capital or mirrored bracket of its code. Anything else keeps its code's
character, as before.

An unread symbol is stored as U+FFFD, so text-only readers see "unread" and not
a wrong letter, with its drawn shape in the run's JSON (no schema column):

`{ "path": "M12 -430L…Z", "box": [x0, top, x1, bottom], "advance": 512 }`

in thousandths of an em from the glyph's origin on the baseline, y down; `path`
uses only absolute `M`, `L`, `Q`, `C` and `Z` with whole numbers. Shapes are
listed in the order of the U+FFFD characters they belong to, `null` for one
that has none:

- `content_block.payload_json.symbols`: the characters of the block's runs in
  reading order (`readQuestion` hands each run its own as `run.symbols`);
- `symbols` on a run of `payload_json.cell_runs` and of a mark-scheme point's
  `answer_runs` and `guidance_runs`; a cell whose plain text holds one has runs;
- `mark_entry.rules_json.symbols`: `{ answer, guidance }`, those of
  `answer_text` and `guidance_text`.

A list whose length does not match its text is ignored, and content without
the field reads as it always has. The field is untrusted input to a reader:
`webui/unread-symbol.js` checks the path against a strict pattern and builds
the picture through the DOM. A document keeps 32 different shapes; further ones
are U+FFFD with original page boxes in the diagnostic's `source_regions`,
not a substitute drawing. Unread symbols are listed with the undecoded glyphs in the
run diagnostics, so a reading can be assigned in the debugger or added to
`glyph-outlines.js`. The PDF.js provider identifies no glyphs and finds none.

## Automatic maintenance

Opening a writable library starts `webui/whiskers.js`. It processes one
document at a time for publication, yields to foreground imports, and holds the Web Lock
`peep-whiskers:<bank>` so only one tab maintains a library. The sidebar shows
activity, updates this session, failures and pause/resume; Activity lists
failure reasons and the explicit request queue. Read-only libraries never run
maintenance.

`webui/whiskers/maintenance.js` plans from the live SQLite snapshot:

- Every question paper whose latest run is outdated or unknown is a candidate;
  explicit requests are included even when current or unaffected. A run is also out of date
  when the effective reading of one of its `glyph_inputs` keys differs from
  the recorded text (library assignment, else shipped outline entry, else
  none, as `identify` applies them); only those papers are re-extracted, and
  the changed keys join the job signature. A new reviewed outline entry
  therefore needs no `glyphs` bump.
- Order: papers in use, prioritised folders, the sample outside the scope, papers
  whose group usually changed in this same update, then newer exam years and
  document order. The queue is kept in the library (`document_work`, [Web UI guide](../webui/README.md#what-waits-to-be-read-again)). Groups that rarely changed come last.
- Each candidate has a signature over the activation revision, source hash,
  latest run, engine identity, component versions, evidence provider and
  routing options.
- `whiskers_job` (one row per document) records `failed` for a signature, which
  is then not retried automatically. Attempts in progress are noted in browser
  storage, because a transient note is not worth a library save. Finishing, failing
  or stopping an attempt on purpose clears its note; two left behind by a closed
  or crashed tab stop automatic retries. Clearing browser data forgets them.
  `running` rows in older libraries are still honoured. A changed
  signature or an explicit request permits a new attempt. Bumping
  `ACTIVATION_REVISION` permits one new attempt after a publisher fix.

Each question-paper job re-extracts the original through `publishJsRevision`
(`webui/revision-preflight.js`). It extracts into a private image, checks it
with `webui/whiskers/reconciliation.js`, and publishes under the library lock
with an exclusive writer, sidecar checks, a check that the library is still the
file the changes were prepared from, and a read-back of the changed pages. The
worker checks the replacement against facts read before the change. If another
program touches the library meanwhile, the job is retried, not marked failed. A failed or held job keeps the previous content.

## Revision safety

Activation is withheld, and the job recorded as failed with the reason, when:

- the set of questions changed (split/merge), except as below, or the paper has competing originals;
- a question's parts or choices changed (an explicit **Re-extract** or an approved held update may replace these);
- any revision is approved, manual, derived, pinned or not a draft;
- questions carry annotations, exemplars or approved scheme mappings (syllabus tags
  are on the question itself, so they stay and hold nothing back);
- the paper has protected scheme work (other importers, reviewed mappings or
  alignments); proposed Whiskers links can be rebuilt;
- the run is not `succeeded`.

A changed set of questions is replaced without review only when nothing but
Peep's own reading would be lost and the marks bear it out
(`replaceableQuestions`). No question of the paper may be tagged, flagged,
checked, edited or a base of LLM work, nor the paper be in the exam being made.
The new marks must add up to the printed total; or, where a candidate chooses,
every question carries the same marks and a whole number of them makes the total.
Questions with the same source key keep their ID, new ones are added, and those
the new reading lacks are removed with their revisions, so Revert is not offered.
Exams saved to a file and papers planned in a scheme of work are not known here.

Shared pages (such as the notes for qualitative analysis) are matched by kind,
title, place and text; a difference in spacing alone takes the new text.

Question IDs stay stable by source key. Saving a replacement keeps the revision
it replaces, revisions anchored by standing checks (`question_check`),
and any revision that saved debugger corrections
(`human_correction.question_revision_id`) were made against, and prunes older
ones, with the regions and captured figures only they used. Corrections never
block re-extraction ([native formats](native-formats.md), D1). Run records are kept. Papers with protected work are held before this
point, so it is never pruned. The
new revision becomes active by compare-and-set. The question currently on
screen stays pinned to its revision until another question is selected.

### Replace and revert

An explicit **Re-extract** replaces the saved result in one step
(`replaceJsRevision`). **Revert** (`revertJsRevision`) moves the listed questions
back to their previous revisions by compare-and-set, keeps both revisions, and
sets `manual_revert` on the rejected run. Reconciliation then treats the active
revision as the baseline; any other older active revision is still a pin and is
held. The interface offers Revert for the current page session only.

Revert takes a list of question revisions, so a future AI-assisted fix to one
question should publish a new revision and reuse it. That work must keep its own
run and provenance, and decide whether its Revert outlasts the session and
whether routine maintenance may replace an accepted fix.

A reverted run stops automatic updates for the whole library, because the current
extractor got something wrong. Imports and explicit requests continue. Updates
resume when that paper's pipeline changes version, or when the paper is
explicitly re-extracted. How the interface presents this is undecided.

## Maths second opinion

`maths_second_opinion` is a check, not an extraction component: it is registered
in `checks` in `webui/whiskers/versions.js`, outside `components`, so it is in no
extraction pipeline, no component depends on it, and a change to it never makes
a paper due for re-extraction. It reads the printed picture of each risky
formula with a formula model (`webui/whiskers/formula-reader.js`) and compares
that reading with what Whiskers extracted (`webui/whiskers/second-opinion.js`,
`latex-compare.js`). It never changes extracted content; where Whiskers left a
formula in pieces, the question shows the second reading over them ([below](#second-readings-shown-in-the-question)).

One check is one printed formula, whatever Whiskers made of it
(`webui/whiskers/formula-regions.js`). The page's characters and its patches of
ink are laid out as words, fraction bars, radicals and brackets; a formula runs
along its row through numbers, single letters, signs, function names, units and
scripts, takes in what stands above and below a bar, under a radical, between
tall brackets or in a definition by cases, and ends at a word of the sentence,
a wide gap, an answer line, a drawing's line or another part's text. Checks
that fall in the same formula are merged, and Whiskers' side is everything it
wrote there, in reading order. A formula that ends at an operator with a word
beyond it (speed = distance ÷ time) cannot be told from its sentence: it is read
alone, and when that reading differs, again with the rest of its printed line,
which is what is listed. A formula Whiskers read across the rows of a ruled
drawing is listed as the whole drawing.

The result is one entry in the checked run's `extraction_run.diagnostics_json`:
`{ reason, second_opinion: { component, version, model, components, signature,
state, counts, questions: [{ question, label, revision, flags }] } }`. The
signature is the check's name and version, the model, the document hash and the
run; a paper is read again only when one of those changes, and a failed reading
is stored under the same signature so it is not repeated. Each flag carries the
block (the first, when the formula lies in several), page, box, Whiskers' text,
the model's reading, their similarity, where Whiskers wrote more than one formula
there its text as `runs` (`{ text }` or `{ latex }`; absent before version 4), with the shapes of unread symbols as `symbols`, for a
formula left in pieces what it covers as `pieces` (from version 5), and a
status: `disagree`; `lead` for loose fragments the model reads as one formula;
`minor` for a small difference where Whiskers' text is visibly unfinished or the
picture has something inside the formula that the text lacks (a lost exponent,
sign or bracket); `slight` for any other small difference. Slight differences
are nearly always the reader's own slips: they are stored, counted apart
(`slight`), and left out of `flagged` and of the marker on a question. Agreeing
formulas are only counted.

A flag's `kind` says what Whiskers wrote there: `span` (one formula), `lead`
(pieces in several blocks) or `text` (formulas and plain text in one block). A
formula is read when it holds a risky formula of Whiskers', maths left as plain
text (a word with an equals sign, a root, a raised or lowered character, or a unit
or ion whose index sits on the line, or an unread symbol) or a tiny block that may
be a piece of it. One holding an unread symbol (U+FFFD) is always read, however
short, and any other reading of it is `minor` at least. Table
cells are not read: they have no boxes of their own to crop.

`pieces` lists `{ block, start, end }` in code points of the block's stored
text (`content_block.plain_text`), in reading order: every stretch that belongs to
the formula, its stop included, and the whole block where the block says
nothing else. Signs whose glyphs the page calls by other names (∫, ×, a tall
bracket) count too: a block of them inside the formula, or the one a line of the
sentence begins or ends with where the formula has a glyph no block accounts for.

Some things are not put to the reader because it reads them wrongly too often
to tell anything: money amounts, percentages and nuclides with stacked
numbers. The picture the reader sees is the formula's own ink: other lines'
characters, lines of a drawing and the dots of an answer line are left out. The
comparison ignores the reader's known spellings of the same print (limits set
under a sum, a column vector as a binomial or aligned rows, one row as an array,
a vector arrow read as a bar, Σ for a sum sign), and font, spacing and layout
commands. Those are also taken out of the reading that is stored, with any
sentence word at its ends, so that it can be typeset.

### Second readings shown in the question

`webui/second-reading.js` lays the stored readings over the parts a question is
read into, for display only: `readReading` in `webui/app.js` is the one place
that calls it, so the question, the exam preview, print and the exported files
agree. The pieces go and the reading stands once: in the sentence when a piece
is part of one, otherwise as a displayed formula where its longest piece was.
Only flags of kind `lead` are laid over, and only when

- they carry `pieces`, each is found in the shown revision, and together they
  spell the text the check compared (`whiskers`);
- nothing else of the question stands inside the formula's box (a fraction bar
  that was extracted as a picture goes with the pieces);
- the reading typesets;
- its symbols are those of the pieces, each as often, and so are its decimal
  points. What pieces lose (an integral, a sum, a root, a bracket, a bar, ×, ∞)
  may be extra, and an unread symbol is one of those; but none that the pieces
  have may be missing, brackets of each kind, nor one half of a pair of brackets
  whose other half they have. Anything else extra (a stroke, a prime, an arrow,
  rows that no bracket holds together) is the reader's slip;
- the fractions, roots and matrices the pieces have stand in it, longer only by
  what other pieces hold. A root sign left as a plain character with more after
  it than one number, letter or bracket settles nothing: only the bar in the
  print says how far it reaches;
- the pieces are no figure's labels, or all are labels of one figure that no
  other native reading uses, and the reading makes a formula of them (a
  fraction, a script or a root they lack). A reading that only sets them in a
  row, apart from each other, is not shown, in a figure or out of one;
- no person has corrected or noted one of the pieces.

The reader sees bold too often. Where the fonts of the pieces have names and
none is bold, the reading is shown without it.

Otherwise the pieces and the marker stay as they were. A person can choose
between the two in the "Maths to check" list: the flag then has `choice`
(`second` or `pieces`). `webui/whiskers/opinion-decisions.js` keeps what a person
decided through background writes: a new check of the run keeps the choice for
the same formula (the same place on the page); a question checked right goes on
showing what it showed; and a new extraction that reads the same takes the
decided flags with it (`state: "carried"`, until the new run is checked). One that
reads differently starts afresh, as its check does.

The model (about 120 MB) is not in the repository. The browser looks for it in
`webui/vendor/models/pix2text-mfr-1.5/` (or the address in
`localStorage["peep-formula-model"]`); without it the check is inactive and
says so once. Nothing is fetched from another site. The scheduler in
`webui/whiskers.js` runs it only when no extraction or update is waiting, one
paper at a time, newest papers first, and saves in batches.
`node tools/whiskers.mjs second-opinion FILE.pdf [--json]` runs the same code.

## Limits

Maintenance re-extracts whole documents; there is no per-stage rerun.
Eligible mark schemes follow question papers. Web folder replacement and
Hosted native commits have different costs; see [library operations](../roadmap/library.md).
Browser locks coordinate one browser profile, not other browsers or external writers.
