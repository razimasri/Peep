# Deterministic mark-scheme capture

The existing MCQ importer continues to use `scheme_rows` and its established
question/choice links. Written question-paper imports can now accept a matching
scheme through `importers/kernel.py`, on native and browser platforms. Identity
validation still uses the shared filename and cover checks. Standalone written
scheme interpretation and automatic browser import-review pairing are not added.

`importers/cambridge/mark_scheme.py` recognizes observable Question / Answer /
Mark(s) table headers, with optional Guidance or Partial Marks. Subject codes and
years do not select the layout. Quarter-turn page rotation is normalized for
analysis without changing the canonical PDF evidence or original file. A page
without a recognized table remains unresolved source material. This is one table
variant with optional columns and rotation handling, not subject-specific variants.

## Storage contract, version 1

The additive `mark_scheme.structure_json` field defaults to `{}` for old rows,
meaning unknown. `ensure_scheme_schema` migrates in the caller's transaction,
does not commit, and never labels legacy content with current provenance.
The canonical SQL and served SQL copies have the same column.

A captured scheme structure contains:

- `schema_version`: 1, independent of extraction behavior revisions.
- `variant`: `answer_table` or `unresolved_source`.
- `pages`: complete canonical text-layer evidence with lines, spans, fonts,
  coordinates, directions, dimensions and rotation. Coordinates here retain
  PyMuPDF's native unrotated text convention.
- `unassigned`: page indices and line IDs not assigned to marking rows. These
  can include notices, general instructions, rubrics, continuation material,
  headers and footers. They must not be assumed to be disposable boilerplate.
- `issues`: explicit unresolved extraction/interpretation diagnostics.

Each relational `mark_entry` represents one printed row fragment. It is a
**marking group**, not an assertion that its candidate responses score
independently. `maximum_marks` is set only for a single explicit scalar allocation.
Method, accuracy and other non-scalar allocations remain text with a null maximum;
they are never added up. A scalar and notation suffix merged into a single PDF
span can be separated conservatively when an explicit marking code is present.

`rules_json` contains `schema_version`, `kind`, `allocation_text`, `unresolved`
and `source`. `source` identifies a zero-based page and line IDs; associated
`mark_entry_source` regions use `displayed_page` coordinates, within the recorded
page dimensions, even for rotated PDFs. Full native evidence remains available
for reanalysis. `kind=choice` also records `correct_choice` for unambiguous
single-mark A–D rows; other rows use `kind=marking_group`.

Answers and separate examiner guidance are retained together through their
entry. A planning question's section requirements and cap stay in the same group
as its candidate answers. No semicolon splitting, inferred AND/OR grammar,
dependencies, independent point allocations or level-band arithmetic is generated.
`marking_logic_not_interpreted` explicitly records this limitation. Repeated
labels across pages are separate source fragments; continuation reconciliation
and question-part links remain unresolved rather than guessed.

General guidance remains readable text in `general_guidance`; it currently
includes all unassigned lines, including boilerplate. `structure_json` provides
their exact evidence. Purely graphical meaning remains in the original source
PDF, not in this text-layer capture. Equation reconstruction, diagrams and rubric
relationships require further development. Source coverage is not semantic
interpretation or approval.

## Provenance and execution

Written schemes use pipeline `written_mark_scheme` and component
`written_scheme` (revision 2), depending on `page_text` and `metadata`. Existing
MCQ provenance remains unchanged. Snapshot closure and input versions are
persisted on each scheme run. Unresolved written groups produce `needs_review`.
No production AI, OCR, new dependencies or maintenance jobs are introduced.

See the [development log](../benchmark/mark-scheme-development.md) for tested
documents, limits, verification scope and the next research steps.
