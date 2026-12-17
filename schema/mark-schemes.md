# Deterministic mark-scheme capture

> **Python-era document.** Peep's only engine is now Whiskers in `webui/whiskers/` (registry: `webui/whiskers/versions.js`). Python file names and workflows below refer to the `python-final` tag. Where this conflicts with [AGENTS.md](../AGENTS.md) or the JS code, those win.

The existing MCQ importer continues to use `scheme_rows` and its established
question/choice links. Written question-paper imports can now accept a matching
scheme through `importers/kernel.py`, on native and browser platforms. Identity
validation still uses the shared filename and cover checks. Verified standalone
schemes can be captured pending QP alignment. Browser review offers matching
written schemes and can add a later scheme to a browser-owned paper.

`importers/cambridge/mark_scheme.py` recognizes observable Question / Answer /
Mark(s) table headers, with optional Guidance or Partial Marks. Subject codes and
years do not select the layout. Quarter-turn page rotation is normalized for
analysis without changing the canonical PDF evidence or original file. A page
without a recognized table can use the QP-constrained `indented_outline` variant
or `scoped_answer_columns` for historical answer/allocation/guidance columns.
Printed syllabus/paper headers preserve combined-document scopes. Unsupported
content stays unresolved. Routing uses observable structure, not subject/year.

## Storage contract, version 1

The additive `mark_scheme.structure_json` field defaults to `{}` for old rows,
meaning unknown. `ensure_scheme_schema` migrates in the caller's transaction,
does not commit, and never labels legacy content with current provenance.
The canonical SQL and served SQL copies have the same column.

A captured scheme structure contains:

- `schema_version`: 1, independent of extraction behavior revisions.
- `variant`: `answer_table`, `indented_outline`, `scoped_answer_columns` or
  `unresolved_source`.
- `pages`: complete canonical text-layer evidence with lines, spans, fonts,
  coordinates, directions, dimensions and rotation. Coordinates here retain
  PyMuPDF's native unrotated text convention.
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

## Provenance and execution

Written schemes use pipeline `written_mark_scheme` and component
`written_scheme` (revision 3), depending on `page_text`, `metadata` and
`written_layout`. Classification revision 4 supports known historical written
covers without inventing a missing paper maximum. Snapshot closure and input versions are
persisted on each scheme run. Unresolved written groups produce `needs_review`.
No production AI, OCR, new dependencies or maintenance jobs are introduced.

## Alignment and ingestion lifecycle

Pairs extract the QP first. Identical stored QPs reuse their exact revisions;
different bytes claiming the same identity require an explicit revision import.
Native scheme-led ingestion prioritizes a matching local sibling QP. Without a
QP, a verified scheme is retained with pending alignment. Later ingestion calls
`align_available` to propose associations without duplicating the hierarchy.

The additive `mark_scheme_alignment` table records input signatures, exact QP
parts/revisions and source component snapshots, component/input versions, state
and result JSON. `scheme_alignment` revision 1 depends on `written_scheme` and
`written_layout`. Reused input versions remain their actual saved versions;
missing versions are unknown. Changed structure creates another audit row and
marks old rows stale. Only unreviewed links owned by the aligner can be removed;
approved relationships are retained and flagged for revalidation. Future revision
activation adapters must call the explicit hook; there is no background worker.

Missing parts, uncovered scored parts, incompatible allocations, suspicious
printed allocation sums and uncertain group scope are explicit diagnostics.
QP extraction diagnostics travel with its structure and prevent treating a
reviewable extraction as infallible. Neither source is rewritten to force agreement.

`extract_document(..., prior_result=...)` restores a canonical API envelope for
incremental browser requests. Native `import_paper.py extract --append` uses a
SQLite writer transaction. Browser-owned banks atomically publish an updated
paper result with a compare-before-update guard. Browser SQLite banks remain
read-only. Original source bytes, source-only envelopes and prior repository
manifests remain available.

See the [development log](../benchmark/mark-scheme-development.md) for tested
documents, limits, verification scope and the next research steps. The
[continued session log](../benchmark/mark-scheme-session2.md) records complete
independent references and distinguishes capture, alignment and semantic results.
