# The Peep library

Peep distributes tools for constructing a private, reproducible corpus of
examination content. Local evidence, semantic structure, coverage and review
history are the product of an import. Assessment builders, revision tools,
curriculum analysis and tutors can all consume that representation.
Deterministic extraction is the routine path at corpus scale.

## What to keep

| Location | Responsibility and lifetime |
| --- | --- |
| The teacher's examination archive | Input. Copy selected material into the library. |
| `import/` | Managed intake. A failed import can be retried from these copies. Verified intake copies are removed after the library commit. |
| `database/bank.sqlite` | Catalogue, extracted content, figures, diagnostics, maintenance failures and revision history. Figure bytes are keyed by `local_file` and stored in `file_content`, so the database alone carries every question; originals can be located again. |
| `repository/` | Original source documents. Libraries saved between 17 and 18 December 2026 may also hold figures in `assets/figures/`; these stay readable and move into the database when a paper is extracted again. |
| Worker memory | Whiskers prepares private changes. Closing Web abandons unfinished work; closing a Hosted viewer leaves the Ubuntu importer running. |
| Browser profile | Reconnect handles, view preferences and the disposable intake check cache. |
| Static website cache | Application code, fonts and vendored runtimes. Local documents stay on the device. |

The schema is [question_bank.sql](question_bank.sql).

## Publication contract

All writes go through one of three guarded paths in `webui/`:

| Operation | Path |
| --- | --- |
| Import a new question paper | `publishInitialJsAppend` (`library-storage.js`) with `preparePrivateAppend` (`whiskers/private-append.js`) |
| Replace a paper's extraction (one-click, revert or maintenance) | `publishJsRevision` / `replaceJsRevision` / `revertJsRevision` (`revision-preflight.js`) with `whiskers/reconciliation.js` |
| Maintenance failure (`whiskers_job`) | `publishMaintenanceFailure` (`library-storage.js`) with `whiskers/maintenance.js` |

Each follows the same steps:

1. Hash the original and note the saved database file as the baseline.
2. In a worker, open the baseline and read it in pieces. Changes stay in memory
   as private pages. Check its
   schema against the canonical schema, project the new records, and validate
   foreign keys and integrity. An unknown schema, conflicting identity or
   protected content stops here; the library is unchanged.
3. Under the Web Lock `peep-library:<bank>`, open an exclusive writable stream,
   check for SQLite sidecars, confirm the file is still the baseline (same size and modification time),
   and re-verify the original in `repository/`.
4. Write only the changed pages and close the stream (the commit point), then
   read those pages back and confirm they match. Only then remove the intake copy
   and reload the view. Figure files in `repository/` that only a removed
   revision used are then deleted.
5. A failure before close leaves the previous database. If the outcome of
   close is uncertain, Peep reports it and requires reopening the library
   before further writes.

Peep uses a user-selected folder as the durable location. `library-worker.js`
answers questions from the page; `sqlite.js` reads pieces of the saved file
on demand. The page cache is bounded, but the decoded catalogue and question
list still grow with the library. See [L1](../roadmap/library.md#l1-library-size-and-opening).
During intake each extraction worker
can hold one private paper snapshot, not a set of library changes. Only the
current paper opens the latest baseline under the document lock. Its worker
reuses the snapshot only if the PDF hash, filename, options and confirmed
glyph assignments still match; otherwise it extracts from the verified copy.
Browsing never sees an unpublished candidate.
Web's File System Access API stages replacement writes until close.
[Writable file handles](https://developer.mozilla.org/en-US/docs/Web/API/FileSystemFileHandle/createWritable)

### Operating limits

- Use one application at a time to write a library. Browser locks serialize
  tabs on the same origin and profile only. Sidecar and checksum checks detect
  many conflicts but cannot exclude a sync client replacing the file during the
  final close. Let sync finish before switching devices.
- Writing requires a secure browser with directory-picker and write access. A
  read-only selection can browse a copy. Remembered permission may expire;
  reopen the library to grant it again.
- Web's selected-folder writer can copy the database on each save. The
  [Hosted importer](../tools/hosted/server.mjs) can instead commit changed
  pages through [native SQLite](../tools/hosted/sqlite-writer.c); its readers
  request ranges of a specific version. Keep those paths distinct in
  [performance work](../roadmap/library.md).
- A Hosted save tells a busy library from a changed one. Another process's lock
  on `bank.sqlite`, even a read, is waited for (3 s; 1 s for journal recovery),
  then refused with 409 `LibraryBusy`: nothing was written, and the importer
  sends the same patch again (three attempts, pausing between them so other
  requests run). After that the import stops without marking the document and
  the folder check retries it; maintenance waits 30 s. 409 `LibraryChanged`
  means the prepared pages no longer fit and must be prepared again.
  Saves check only what they change: rows are written with
  foreign-key enforcement on, and removing old revisions checks that nothing
  still refers to what it deleted. A whole-library integrity check is not run on
  each save.

### Partial exports

[`library-export.js`](../webui/library-export.js) builds a new bank from the
canonical schema and copies in only the rows the chosen syllabuses need. It
never copies a bank and deletes from it. Every table must be named in
[`library-rows.js`](../webui/library-rows.js) as copied or left out; an
undecided table stops an export or a merge, so decide each new table when
adding it to the schema.

- Row IDs, hashes, `source_key`, component versions and provenance are
  unchanged. Each question keeps its shown revision, plus the readings that
  revision's views need; older revisions stay behind.
- A cross-listed paper is copied once, with entries only for chosen syllabuses.
  Its original names the other syllabuses too, so maintenance holds a
  re-extraction of that paper for review.
- Left out: Debugger corrections, flags, “looks right” checks, Suko, syllabus
  reading files, update failures, reviewer names, folder paths, AI endpoints
  and restricted or unidentified documents. Printed-symbol readings are limited
  to those the exported papers use.
- `foreign_key_check` and `integrity_check` must pass before the ZIP is finished.

### Merging libraries

[`library-merge.js`](../webui/library-merge.js) adds another library's rows to
the open one. It never updates or deletes a row that is already there.

- Rows are matched by identity, never by row ID: files by SHA-256, papers by a
  shared question-paper original, questions by `source_key`, syllabuses and
  editions by their printed keys, a syllabus's points by their address where the
  label (or, without one, the wording) agrees. Copied rows get new IDs, and every
  declared foreign key is rewritten. A reference to a row that was not copied
  fails that paper's transaction; the other papers continue. **A new column
  that holds a row ID needs a declared foreign key**, or a merge copies it
  unchanged.
- A paper already here keeps its questions. It can gain entries under other
  syllabuses, documents it lacks and, if it has no questions, the other
  library's. Differences in reading are counted, not resolved.
- Held back and listed: the same paper, series or stored path with a different
  file. For a symbol read differently, the open library's reading stays.
- Provenance and versions are copied as they are. The tables an export leaves
  out, and `mark_scheme_alignment`, are not merged, except on request a
  library folder's open flags and standing checks (`mergeNotes`). A check comes
  only where both libraries show the same reading; one resolved or withdrawn
  here stays so.
- Each save adds whole papers through the usual guarded save. Nothing is
  remembered between saves, so a stopped merge is simply run again.
- Originals are checked by hash and copied before the rows that name them. A
  merge also restores originals the open library has lost.

## Identity, fidelity and maintenance

A document's portable identity is its byte SHA-256. A paper placement uses
awarding body, syllabus code, exam year, series, component and variant; a
cross-listed paper can have several. A source-backed question is addressed by
its original document hash and stored `source_key`; adding `part_path`
addresses a part. These references survive copies and different insertion
orders. Local row IDs serve foreign keys and revision-pinned assessments.

Rendered output reads revisions and ordered content: text, LaTeX, table cells,
part structure and retained artwork. Source regions, feature states and
diagnostics travel with the extraction. Unsupported material remains available
through the original document; a presentation fallback never marks a feature
as reconstructed.

Whiskers maintenance re-extracts outdated question papers and activates new
revisions only when identities and protected user content are preserved; see
the [maintenance contract](extraction-versioning.md).

## Module boundaries

| Responsibility | Where |
| --- | --- |
| Identify and route | `whiskers/identification.js`, `whiskers/catalogue.js`: document kind, paper placement, route. Unknown syllabus editions stay unverified. |
| Extract and reconstruct | `whiskers/kernel.js` and its stages: source-linked records with versioned components. |
| Persist | `whiskers/records.js` projects records; `private-append.js` and `reconciliation.js` validate; `library-storage.js` and `revision-preflight.js` publish. |
| Render and consume | The shell in `webui/index.html` and its readers. Other applications can read SQLite, resolve the repository and pin revisions. |
| Syllabuses | Readings are reviewed and saved ([AI document contract](ai-document/README.md)); classifying questions by them is future work. |

Public software includes the engine, schemas and independently authored rules.
Local documents, reconstructed questions, answers, reports, syllabus content and
assets belong in the private library. Publication rights for a rule do not grant
rights to its input documents. A shared catalogue of stable identifiers is planned
(see [Catalogue map](#roadmap-catalogue-map)); reviewed annotations remain deferred.

## Roadmap: catalogue map

Use [C1](../roadmap/discovery.md#c1-catalogue-and-discovery) for the current
assignment. This is the target design: distinguish library observations
from expectations by shipping a complete catalogue map with the
repository as reviewed, versioned data (for example `catalogue/cambridge.json`,
later `catalogue/ib.json`).

- **Contents: facts only.** Board, syllabus code, subject name and level;
  syllabus editions with the examination years they apply to; components
  (paper numbers, variants, kind: MCQ, written, practical, alternative to
  practical, coursework); the series each component sits in (`m`, `s`, `w`)
  and the year ranges; the document kinds expected per series (`qp`, `ms`,
  `er`, `gt`, `in`, `ci`, `sf`…). No syllabus text, question content,
  mark-scheme content or publisher assets.
- **Use.** Identification checks filename and cover claims against the map;
  the catalogue view shows expected but missing documents and coverage per
  syllabus; unknown editions stay unverified, as today. The library's own
  observations still win for what a library actually holds.
- **Sources.** Compiled independently from our own observations (filenames,
  printed covers) and public factual listings, reviewed by a person. Never
  bulk-copy a publisher's database or pages. Each entry keeps a source note
  and a review date.
- **Versioning.** The map has its own revision. A change re-evaluates
  identification and coverage only; it never re-extracts content or rewrites
  stored provenance.
- **Copyright.** Codes, component numbers, series and year ranges are facts.
  A selection we compile ourselves is ours to distribute. Database rights
  (UK/EU) concern substantial extraction from someone else's database, which
  the sourcing rule avoids. Board and qualification names are used
  descriptively. Check this with someone qualified before a public release.
- **Order.** Cambridge IGCSE syllabuses already in the corpus first, then the
  rest of Cambridge, then IB once [IB groundwork](ib-groundwork.md) allows.
