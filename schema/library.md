# The Peep library

Peep distributes tools for constructing a private, reproducible corpus of examination content. Local evidence, semantic structure, coverage and review history are the product of an import. Assessment builders, revision tools, curriculum analysis and tutors can all consume that representation. Deterministic extraction is the routine path at corpus scale.

## What to keep

| Location | Responsibility and lifetime |
| --- | --- |
| The teacher's examination archive | Input. Copy selected material into the library. Direct native extraction also preserves the supplied files. |
| `import/` | Managed intake. A failed import can be retried from these copies. Folder importers clean verified intake copies after the library commit. |
| `database/bank.sqlite` | The single source of truth for the catalogue, metadata, document links, extracted content, diagnostics, extraction status, versions and revision history. Both adapters also recognize the same unambiguous older folder layout. |
| `repository/` | Original documents, ZIP containers and associated assets referenced by SQLite. Paths are relative to this directory. Back up or move the complete closed library folder. Existing legacy extraction JSON files are retained but are no longer read or written by ingestion or maintenance. |
| Worker memory and temporary files | The kernel builds a document independently. Publication prepares and validates a working image. Closing a tab abandons unfinished work. |
| Browser profile | Reconnect handles and view preferences. Old IndexedDB papers and originals are recovery inputs. An explicit recovery in Settings copies them to the selected library and keeps the originals. |
| Static website cache | Application code, fonts and pinned runtime packages. Local documents stay on the device. |

## Publication contract

1. Inspect a staged original and record its SHA-256. The shared Python kernel produces a relational snapshot, components and diagnostics. A successful kernel return is ready for publication.
2. `importers/library.py:append_import` runs inside a transaction. It resolves snapshot-local references through SQLite foreign keys, reuses files by checksum and shared syllabus/format rows by their declared keys, and allocates new IDs for imported records. An unknown populated table, incompatible source or conflicting paper stops the transaction. Existing questions, revisions, annotations and authored material retain their IDs.
3. The browser takes a Web Lock and an exclusive writable stream for the selected database, reads the current file, and prepares the candidate inside the Python worker. The native folder adapter uses a SQLite write transaction. Original and asset bytes must match the recorded checksums before publication. SQLite stores extraction status, diagnostics, component/input versions and revision history. Incremental extraction and maintenance project transient inputs from those rows and read associated assets from the repository. They require no saved API envelope or extraction manifest. The legacy `raw_snapshot_file_id` column and references remain compatible with existing banks.
4. The browser checks foreign keys and database integrity, writes and verifies the repository files, writes the candidate to the replacement stream, checks the on-disk database against the baseline and checks for SQLite sidecars. Closing the stream publishes the replacement. Only after verifying the resulting file does Activity report a saved or partial result. Browser jobs commit one paper and its attached scheme together. Reference-only documents have no extraction run.
5. A failure before replacement leaves the previous database available. An interruption can leave unreferenced repository files. A retry reuses matching bytes. If an unreferenced file already occupies a required path with different bytes, the save reports the collision. Preserve a backup and inspect that file before retrying. Peep never deletes an unknown repository file during recovery. If verification fails after close, reopen to determine the committed state before retrying.

SQLite WASM offers efficient paged storage in OPFS. OPFS belongs to the site's origin and browser profile and is subject to site-data deletion. Keeping an OPFS library as well as a folder library would require explicit synchronization and conflict resolution. Peep uses a selected folder as the durable location, Pyodide SQLite for candidate writes and the existing sql.js reader for browsing. The File System Access API stages replacement writes until close. [SQLite WASM persistence](https://sqlite.org/wasm/doc/trunk/persistence.md) · [Origin-private file system](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system) · [Writable file handles](https://developer.mozilla.org/en-US/docs/Web/API/FileSystemFileHandle/createWritable)

### Operating limits

- Use one application at a time to write a library. Browser locks serialize cooperating tabs on the same origin. A user-selected file stream cannot participate in SQLite's native OS locking protocol. Sidecar and checksum checks detect many conflicts but cannot exclude a native or sync-client replacement racing the final close. Close native clients and allow sync to finish before switching writers. Recover a hot journal with native SQLite.
- Creating or updating a folder requires a secure standalone browser with directory-picker and write access. A read-only folder selection can browse a copy. Remembered permission may expire. Reopen the library to grant it again.
- Candidate preparation, export, verification and the sql.js reader currently require memory proportional to the database size. Measure realistic large libraries before making capacity promises. Paged working storage and generation-aware publication are possible next steps.
- The pinned Pyodide SQLite predates the innocuous flag on JSON checks. With that runtime, the publisher admits the shipped schema and the known pre-component and migrated variants. An unrecognized schema stays available for inspection where supported. New schema releases must extend compatibility tests.
- Legacy recovery needs the original origin, profile and, for folder-bound records, permission to the original folder. Recover there before moving the library. Conflicting source revisions stay in the browser store for reconciliation. Unknown provenance stays unknown. Closing the tab and reopening Settings resumes at the next unpublished record.

## Verification

`tools/test_browser_parity.py` runs Chromium and the deployed Pyodide worker against
synthetic papers. For writable-directory tests it substitutes a deterministic picker
with real Chromium filesystem handles backed by OPFS. It exercises archive selection,
paper and scheme extraction, cancellation, denial of write permission, and reload
after writing the replacement stream but before close. The interruption and denial
checks compare the complete database bytes with the previous publication.

ZIP tests verify container membership, non-PDF resources, and a second source occurrence when a member is subsequently imported loose.

The test copies the committed SQLite file and repository to disk, opens the library
using Python, verifies file hashes and source ownership, and appends another paper.
A fresh browser page opens that physical folder with the read-only directory input.
A separate Python-created library receives a legacy browser extraction. A second
recovery verifies idempotence and the original unknown component and timestamp values.
The explorer fixture exercises a cross-listed paper, associated materials, 20,003
questions, and selectable scopes across all three hierarchy presets.

These tests cover browser API failures and tab termination. Physical power loss,
vendor-specific cloud synchronization and school-managed permission policies need
testing on the target devices.

## Identity, fidelity and maintenance

A document's portable evidence identity is its byte SHA-256. A paper placement uses awarding body, syllabus code, exam year, series, component and variant. A cross-listed paper can have multiple placements. A source-backed question is addressed by its original document hash and the stored `source_key`. Adding `part_path` addresses a part, including the empty root path. `importers/identities.py:part_references` resolves these tuples for a specific revision. These references survive copies and different local insertion orders. A revised source document or a changed segmentation needs explicit mapping. Local row IDs remain appropriate for foreign keys and revision-pinned assessments.

Rendered output reads revisions and ordered content, including text, LaTeX, table cells, part structure and retained artwork. Source regions, incomplete structures, feature states and diagnostics travel with the extraction. Partial captures are reviewable drafts. Unsupported material remains available through the original document. A presentation fallback cannot mark a feature reconstructed or alter an extraction version.

Future maintenance can plan jobs from component/input revisions and observed access. It must validate a candidate revision, reconcile part and question identities, preserve verified annotations and user assessments, and atomically activate a replacement while open viewers retain their pinned revision. Changed or ambiguous boundaries require review. Scheduling, re-extraction and automated deletion are deferred. [Maintenance contract](extraction-versioning.md)

## Module boundaries and distribution

| Responsibility | Interface or extension point |
| --- | --- |
| Identify and route | Source inspection produces document kind, paper placement and evidence. Kernel routing selects a supported document extractor. A paper can be extracted with unknown syllabus edition and without topic classification. |
| Extract and reconstruct | Canonical Python stages produce source-linked semantic records and report independently versioned behaviour. Native and browser adapters call the same kernel. |
| Ingest syllabuses | Future board/subject/edition adapters consume user-supplied official documents locally. An independently authored pack may declare applicability dates, component conventions, parsing rules, fixtures and validation logic. A local ingestion run should bind its rule version, edition and source hash to reconstructed nodes. Uncertain historical matches remain reviewable. |
| Classify | A separate future consumer proposes links from parts to versioned syllabus nodes, concepts and objectives. Edition-scoped component definitions may inform route selection or validation when available. |
| Persist | Python owns relational merge and provenance. The platform adapter owns committing SQLite and verifying repository bytes. Browser recovery consumes the original envelope without a fresh extraction. |
| Render and consume | The persistent shell and native presentation readers project stored semantics. Other applications can read SQLite, resolve the repository and pin revisions independently. |

Public software includes engines, schemas, validation tools, synthetic fixtures and independently authored rules. A potential separate catalogue could exchange stable paper identifiers, independently generated classifications, factual metadata and original corrections after copyright and database-rights review. Local documents, reconstructed questions and answers, reports, syllabus content and associated assets belong in the private library. Publication rights for a rule pack do not grant rights to its input documents.

A future contribution interface can prepare a reviewed, versioned annotation referring to stable identifiers for submission to a separately governed catalogue. It should support incremental releases and a teacher-facing workflow. AI-assisted discoveries can improve reusable heuristics or supply reviewable annotations. Public catalogue hosting, upload, AI classification, syllabus parsing, coverage matrices and an idle maintenance worker are deferred.
