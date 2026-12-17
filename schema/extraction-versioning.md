# Whiskers extraction provenance and maintenance

> **Python-era document.** Peep's only engine is now Whiskers in `webui/whiskers/` (registry: `webui/whiskers/versions.js`). Python file names and workflows below refer to the `python-final` tag. Where this conflicts with [AGENTS.md](../AGENTS.md) or the JS code, those win.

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
| page_text | `page_evidence`: decoded lines, geometry, measured fixed glyph advances and printed page labels |
| mcq_layout | `cambridge.py` boundaries and `mcq_layout.py`: question/choice boundaries, blocks, text, tables, diagram regions |
| written_layout | `written_layout.py`: question/part boundaries, response shapes, text, resources |
| mcq_notation | `cambridge_mcq_math.py`, shared notation helpers: math detection and reconstruction |
| written_notation | `written_notation.py`, shared notation helpers: math detection and reconstruction |
| mcq_typography / written_typography | `text_styles.py`, `CambridgeStore.store_blocks`: source font spans and typed text runs, including code-line grouping; depend on the corresponding notation component |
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

Page-text revision 3 handles PDF page rotation using a disposable unrotated
document view shared by PyMuPDF and pdfplumber. Stored dimensions and source
regions use unrotated PDF coordinates; `document_page.rotation` retains the
original viewing instruction. Original source bytes and hashes are unchanged.
MCQ and written capture no longer reject a whole document for page rotation.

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

Glyph revision 3 resolves shipped mappings, confirmed Unicode registry entries
and embedded outline evidence for native and browser extraction. A nonempty
confirmed mapping set adds annotations_sha256 to the glyphs snapshot. The
digest covers the sorted effective annotation CSV used by the browser build,
excluding notes and observations. Adding, editing or removing a mapping
invalidates glyphs and its dependants through assessment and the maintenance
target signature. Empty sets omit the field. Keep original snapshots intact.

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
replace extracted questions or approved content. There is no selective extraction-stage rerun. Whiskers maintenance translates
stale components into the available document-level jobs and activates new revisions
only when question identities and protected user content can be preserved.
Scheme links and maximum marks also touch question parts across document runs;
future reconciliation must account for both QP and scheme inputs when updating
these associations. Configuration, edition inputs, source hashes and dependency
library changes also need job identity/compatibility policies before maintenance.

The browser runs the canonical Python MCQ and written importers in a dedicated
Pyodide worker, through the versioned `importers/browser_api.py` interface. Its
generated source bundle comes from this repository. The browser and native library writers retain exact component snapshots in
the authoritative SQLite file. Recovery preserves the original API envelope and leaves
untracked components unknown. See the [library contract](library.md).
The scheduler submits work to this existing execution boundary. See
[browser extraction](browser-extraction.md).

## Automatic Whiskers maintenance

Opening a writable library starts `webui/whiskers.js`. It performs one
JavaScript maintenance job at a time through `publishJsRevision`, yielding between documents
when imports or recovery are active. The sidebar indicator shows activity,
outdated documents, updates this session, failures and pause/resume; Activity
shows failure reasons. Pause finishes the current document. A closed tab does
no work. Read-only snapshots never run maintenance.

`webui/whiskers/maintenance.js` scans question papers; a run is current only
when `verifiedPipeline` matches the current JS engine, components and evidence
provider. Python-engine runs are therefore re-extracted. Mark schemes are not
maintained until the JS scheme pipeline exists. Python `importers/maintenance.py`
was removed; the sections below describe its former behaviour where they differ. Only each document's latest run is scheduled;
historical revisions are retained, not recursively re-extracted. Unknown component
provenance is stale. Future revisions are withheld from automatic downgrades.
Newer examination years precede older years. Within a year, access to a question
prioritises its whole paper and dependent scheme; maximum component revision
distance breaks access ties without double-counting shared upstream causes.
Unknown years follow dated papers. Remaining runnable documents are swept at idle priority.
Reference-only sources without extraction runs are not automatically imported.

Question papers precede dependent schemes. A failed QP leaves dependent schemes
waiting. MCQ scheme updates project transient QP inputs from SQLite and reuse the
existing canonical MCQ scheme extractor. Written schemes use their canonical
capture followed by QP-led alignment at activation. Alignment-only changes
revalidate saved captures without re-extracting the PDF. The old schemes, entries and
source evidence remain stored; only their unreviewed associations are retired
after a replacement is validated. QP activation revalidates available latest
schemes against the new active parts.

`whiskers_job` is an additive SQLite checkpoint table with one record per source.
Job signatures include source hash, current run, stored configuration, target
component snapshots, dependent QP runs and the publisher activation revision.
The activation revision permits one new attempt after a reconciliation fix,
without inventing new extraction component provenance. Failures are terminal for that
signature across reopening. A changed target or input permits a new attempt.
An interrupted running job may resume once; after two interruptions it requires
review. Browser Web Locks deduplicate maintenance across tabs; publication uses
the existing library lock, exclusive replacement stream, sidecar checks, baseline
hash comparison and post-publication verification. Other applications must still
close writers before opening a browser library, as with ordinary imports.

If a browser rejects closing a maintenance checkpoint with InvalidStateError,
the adapter verifies the saved image and retries at most twice only when the
database still matches its baseline. Each retry reacquires the exclusive stream
and revalidates the candidate against the current database. An unexpected image
or sidecar stops the attempt. An unpublishable checkpoint pauses maintenance;
it must not be recorded as an extraction failure or bypassed.

Extraction occurs in an isolated snapshot. The Python library writer validates
successful run states, source hashes, current provenance, question identities,
foreign keys and integrity before activating new question revisions transactionally
inside a private database image. Original documents and associated repository assets
are verified before the authoritative SQLite image is published. Failed work
keeps the old extracted content. Interrupted publication may leave unreferenced
repository files, never an intentionally half-activated database.

Question IDs stay stable by paper/source key and old revisions are retained.
The selected viewer stays pinned to its previous revision until another question
is selected. Splits/merges, changed identities/geometry, approved/manual revisions,
approved scheme mappings and questions with annotations are conservatively
withheld for explicit review. They remain outdated with a failure reason; this
first worker does not implement a reconciliation UI. Scheme maintenance reads the
stored QP records directly, including banks without legacy JSON files. Failed
intake captures retain their source and diagnostics as database extraction runs;
a successful later attempt can add their first questions without reimporting.
Failure checkpoints still prevent automatic repeats of unchanged inputs/targets.
Native command-line library opening does not launch a resident worker.

Scans and publication currently copy the SQLite image; very large libraries may
need incremental planning or a different persistence adapter later. Browser
locks coordinate this origin/profile, not other browsers or native writers.
The 40-question 0654 March 2026 MCQ paper exceeded the four-minute browser
verification budget; large/artwork-heavy documents can take several minutes.
Pause takes effect between documents, and library switching waits for active
maintenance publication/extraction to finish.

No heuristic component revision is bumped for maintenance orchestration alone.

Re-extraction keeps the existing syllabus-edition lookup when its year bounds and
syllabus match and only the local `1`/`unverified` placeholder differs. This does
not upgrade unknown edition provenance or add duplicate paper placements. A
missing QP mark total preserves a total previously obtained with its scheme;
conflicting known totals still require review. Background intake watching yields
between checks to maintenance; only foreground imports/review/copying block it.
Paper identity matching ignores retained `pdf_structure` evidence, just as it
ignores document role. Tagged QP snapshots therefore reuse the same paper when a
scheme is added. The structure evidence itself remains stored and is not removed
or replaced to establish identity. Scheme alignment revision 2 tracks this fix.
