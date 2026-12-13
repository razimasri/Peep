# Extraction provenance and future maintenance

## Current architecture

`importers/extraction_versions.py` declares independent sequential behaviour
revisions; all start at **1**, the first tracked baseline, regardless of existing
importer release numbers. No extraction heuristics were changed to create this
baseline. Dependencies use component names, not file hashes or application versions.

| Component | Implementation and outputs |
| --- | --- |
| metadata | `cambridge.py`: filename/cover checks and exam metadata |
| classification | `routing.py` and importer `paper()`: profiles, paper identity, tier and assessment format |
| glyphs | `pdf_symbols.py`, `glyphs_for`: Unicode and embedded glyph interpretation |
| pdf_structure | `pdf_structure.py`: explicit marked-content roles, structure ancestry, table cells and pagination markers |
| page_text | `page_evidence`: decoded lines, geometry and printed page labels |
| mcq_layout | `cambridge.py` boundaries and `mcq_layout.py`: question/choice boundaries, blocks, text, tables, diagram regions |
| written_layout | `written_layout.py`: question/part boundaries, response shapes, text, resources |
| mcq_notation | `cambridge_mcq_math.py`, shared notation helpers: math detection and reconstruction |
| written_notation | `written_notation.py`, shared notation helpers: math detection and reconstruction |
| figure_capture | `pdf_vectors.py`, `retained_svg.py`: retained vector/raster capture |
| mcq_artwork | MCQ layout ownership plus `CambridgeStore.artwork`: retained figures and components |
| written_artwork | `page_artwork`, `CambridgeStore.artwork`: tables/diagrams and retained components |
| mcq_scheme | `scheme_rows`, `Importer.scheme`: MCQ answers, guidance and proposed question links |
| written_scheme | `cambridge/mark_scheme.py`: table row groups, source evidence and unresolved marking structure |
| scheme_alignment | `scheme_alignment.py`: proposed QP part/subtree associations, exact revision inputs and validation history |

Shared notation changes can require bumps to both notation components. Shared
layout normalization changes can require bumps to both layouts. There are no
implemented deterministic syllabus, mapping, report or threshold extractors to
version yet. Written schemes have conservative table/source capture, not a
complete scoring interpreter; see [the contract](mark-schemes.md).
Historical vision benchmark assemblers are
reference tooling, not the deterministic import pipeline; their runs remain
unknown unless they explicitly supply truthful provenance. PDF diagnostic and
presentation rendering are outside the semantic dependency graph.

## Explicit PDF structure

Page evidence retains fully matched marked-content tags and structure ancestry.
RoleMap aliases resolve to standard roles; table/row/cell identities remain
distinct. Explicit Artifact Pagination Header/Footer spans are excluded only
from semantic views. Generic artifacts, untagged content and unmatched spans are
retained. Original tagged lines, coordinates and roles persist in document
metadata; mark-scheme page evidence also retains excluded and unassigned lines.
Supported tagged answer tables precede geometric extraction, which remains the
fallback for unsupported rows and untagged documents. A group or Form alone
never establishes semantic ownership or permission to discard its contents.

Structure reading is shared Python using the existing pdfminer dependency.
Malformed marked content retains the layout fallback and an unresolved status.
Form-local MCIDs are not assigned page-level tree ancestry. Syllabus and report
roles can be inspected through page evidence; this does not implement a new
syllabus or report ingestion pipeline.

## Storage and invalidation

`extraction_run.components_json` stores a snapshot such as
`{"mcq_notation":{"version":1,"inputs":{"mcq_layout":1,"glyphs":1}}}`.
The snapshot includes the complete applicable dependency closure, even when a
stage finds no math or artwork. Question revisions and their parts, blocks, math,
and figures resolve through `question_revision.extraction_run_id`; mark entries
resolve through `mark_scheme.extraction_run_id`. Document/page/source records
resolve to their document's run. Paper identity and resource provenance is
document scoped through `paper_document` and source regions. For multiple runs,
use the question revision's exact run, never simply the newest run. Reused
syllabus/format lookup rows are not asserted to have been recreated by a new run.

The additive `ensure_provenance_schema(conn)` migration adds only this column,
with `{}` as the default. It neither commits nor recreates the bank, and runs in
the caller's transaction when registering a new extraction. Old rows remain
unknown. `run_provenance` also reads unmigrated databases without modifying them.
Exports/backups must retain this column. Existing importer/profile versions
remain for diagnostics; they cannot establish component provenance.

`snapshot(pipeline)` records own and immediate upstream revisions. `assess`
reports own revision distance, unknown and future/incompatible revisions,
changed input edges/versions, and transitively invalidated upstream components.
`required_components` returns the stale closure in dependency order. Unknown
revision distances are `None`, never invented. Distances are per component;
do not sum them blindly, since upstream causes can be shared.

For example, bumping `mcq_layout` invalidates MCQ notation and artwork. Bumping
only `mcq_notation` leaves MCQ artwork current. Written artwork depends on
notation because notation paths are excluded from diagram detection. Bumping
`figure_capture` invalidates artwork but leaves text and math current.
Adding a dependency invalidates old snapshots even if a developer neglected an
own-version bump. Registry dependency cycles and missing names are errors.

## Execution limitations

Version boundaries describe provenance and invalidation, not independent job
implementations. Layout currently combines boundaries, semantic text and tables;
notation combines detection and reconstruction. Written artwork consumes notation
path exclusions. The current importers execute an entire document into fresh
snapshots; the MCQ folder tool can append new papers transactionally but skips
existing ones. Explicit scheme alignment and revalidation now record exact QP
revision inputs, source runs and their saved component versions; they do not
replace extracted questions or approved content. No selective extraction-stage
rerun or content-replacement reconciliation is implemented. Plans
must eventually translate stale components into available document-level jobs.
Scheme links and maximum marks also touch question parts across document runs;
future reconciliation must account for both QP and scheme inputs when updating
these associations. Configuration, edition inputs, source hashes and dependency
library changes also need job identity/compatibility policies before maintenance.

The browser runs the canonical Python MCQ and written importers in a dedicated
Pyodide worker, through the versioned `importers/browser_api.py` interface. Its
generated source bundle comes from this repository. The browser and native library writers retain exact component snapshots in
the authoritative SQLite file. Recovery preserves the original API envelope and leaves
untracked components unknown. See the [library contract](library.md).
The execution worker is separate from the unimplemented
maintenance scheduler; future maintenance may submit jobs through the same
request interface. See [browser extraction](browser-extraction.md).

## Worker placeholder and future safety contract

`importers/maintenance.py` provides `AccessEvent`, `MaintenanceCandidate`, the
`MaintenanceWorker` protocol (`observe_access`, `scan_outdated`, `run_next`), and
read-only `inspect_run`. Nothing instantiates a worker, observes browsing,
schedules jobs, or runs extraction automatically.

An eventual implementation must prioritise accessed questions, anticipate other
questions in the same paper, consider relevant revision distances, and sweep the
entire bank during spare capacity, including content never accessed. It must
yield resources to foreground operations and never block normal browsing.

Before enabling it, implement and test all of these requirements:

- Keep existing successful content available while generating replacements.
- Validate replacements before atomic transactional activation; failed extraction
  must leave the previous content intact.
- Preserve stable question identifiers wherever possible, reconcile splits/merges,
  and protect annotations, manual corrections and all user-generated information.
- Pin a viewer's revision so content does not change beneath the user.
- Deduplicate jobs, bound retries with backoff and terminal failure states, and
  recover safely after interrupted or partially completed maintenance.
- Persist job state/checkpoints, coordinate concurrent writers and cancellation,
  implement resource budgets, and verify sources/configuration before activation.

These are requirements, not implemented safety guarantees for a background worker.
