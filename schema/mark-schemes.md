# Deterministic mark-scheme capture

## Status

Mark schemes are **not yet extracted or published** by Whiskers. Intake and
maintenance hold them. Capture rules ported from the Python engine
(`python-final`) exist in `webui/whiskers/mark-scheme.js`,
`scheme-fallbacks.js`, `scheme-semantics.js` and `scheme-structure.js`, but no
scheme pipeline or component is registered in `versions.js`, and there is no
JS alignment. Existing banks may hold Python-captured schemes and alignments;
they stay readable, with unknown provenance, and their papers are withheld
from automatic re-extraction.

This document is the target contract for the JS scheme pipeline. The storage
contract below is part of the canonical schema and stays in force.

## Recognition

Recognize observable Question / Answer / Mark(s) table headers, with optional
Guidance or Partial Marks; subject codes and years never select the layout.
Normalize quarter-turn rotation for analysis without changing the evidence or
original. A page without a recognized table can use the QP-constrained
`indented_outline` variant or `scoped_answer_columns` for historical
answer/allocation/guidance columns. Printed syllabus/paper headers preserve
combined-document scopes. Unsupported content stays unresolved.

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
