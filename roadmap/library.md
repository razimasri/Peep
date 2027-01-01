# Library and operations

[Thread index and model choices](../ROADMAP.md#1-library-and-operations) ·
[Publication contract](../schema/library.md) · [Schema](../schema/question_bank.sql)

**Decision: retain one authoritative SQLite bank per library.** Keep the HDD
and the existing folder layout. The number of files is not a table limit.
Splitting by year or subject would make cross-listed papers, shared assets,
duplicate checks, syllabus links, global search and consistent backup harder.

## L1: Library size and opening

[L1 investigation and proposed C2 query contract](../schema/library-query.md)
· C2 uses question-ID seek: a large library opens at one page by default
(29 December 2026), then holds only the syllabuses chosen for it. Whole-library search
still needs the full list; `?paged=1` scans the library in batches instead.

Measured on the 28 December backup (267,397 questions; reads are of 64 KiB or
more, each a disk seek on Hosted):

| Action | Reads |
| --- | --- |
| First page of questions | 68 |
| One question, with its tags and source | about 160 |
| All question IDs of one large syllabus (0654, 9,279) | 133 |
| Syllabus tag tree, after each full load | 2,418 |
| Tag words for search, after each full load | 701 |
| One filter over the library, page by page | 27,559 |
| One search over the library, page by page | about 62,500 |
| Review queue | over 55 s of computing alone |

Owner, 29 December 2026: the interface was built for 100 papers and 3 syllabuses.
Built the same day: the chosen syllabuses are the working set, taken from the stored
list by the worker (0654: 237 reads, about 6 s, 9,279 questions held instead of
267,397). Reading the same rows from the tables takes about 11,000 reads. Still open:
search across the whole library through the search index; the tag tree read for the
chosen syllabuses only; the review queue; keeping a chosen list in the browser, so
that a later opening reads only what was saved since.

> Read AGENTS.md and L1 in roadmap/library.md. Trace one cold open and one
> scoped refresh from SQLite to the Question bank. Identify which steps still
> materialise every question. Design the smallest backwards-compatible change
> that can return the first page without reading the whole listing. Give the
> query, invalidation rule, failure fallback, measurements needed and the
> interface for C2. Stop at the design; don't migrate a library.

**What we know (22 December 2026, one private library).** The folder census
found 90,208 physical PDFs, not 90,208 unique eligible papers. The SQLite
snapshot had 3,424 documents, 15,776 questions and 3,446 extraction runs.
The file occupied 966 MiB; the derived listing's **base row alone** was
46,643,475 bytes (44.5 MiB), plus deltas. These counts are observations,
not capacity targets. If that base grew 25-fold it would exceed a billion
bytes in **one value**, even if the database file itself still fit easily.
Check the actual native and WASM builds against [SQLite's limits](https://www.sqlite.org/limits.html).
Parsing and copying the listing can strain a browser well before that.

**Work in this order:**

1. Separate file counts, distinct sources, supported documents, questions,
   revisions, figures and media. Measure cold open, first useful results,
   peak worker and viewer memory, bytes transferred and query counts. Compare
   like workloads; distinguish imports, maintenance, idle time and held items.
2. Inspect [the listing](../webui/library-listing.js), [worker open](../webui/library-worker.js),
   [scoped reads](../webui/browse-questions.js) and [UI indexing](../webui/app.js).
   Prefer indexed projections of the current revision and small stable result
   pages. If a cache is useful, bound it by bytes, key it by reader version
   and bank generation, and refresh affected papers only. Splitting JSON and
   immediately concatenating all chunks would leave the memory problem.
3. Move search, counts, facets and ordering to the worker with C2. Keep
   lightweight identity/duplicate lookups available to intake independently of
   the visible page. Load full questions, figures and resources on demand.
   Check query plans before adding indexes. No second authoritative store.
4. Preserve older banks, stable IDs, pinned/checked revisions and reviewed
   links. An interrupted cache rebuild must fall back to authoritative rows.
   Compare result IDs, ordering, totals and filters against the existing view.
   Record cold and warm timings separately. A small first page should not
   require decoding the last page.

**First implementation after design:** add one ordered summary-page query
beside the existing reader, keyed by stable IDs, with a version-bound cursor.
Connect C2 to it before retiring the full-list path. Only replace the old
cache once search, intake, selection and maintenance no longer depend on it.
The authoritative question and revision tables do not need splitting for this.

Hosted already has [native importer commits](../tools/hosted/sqlite-writer.c)
and [versioned range reads](../webui/server-files.js). Neither solves a query
that asks for every row. Check actual transfer sizes, stale-snapshot retries
and lock waits. Include the reserved page at 1 GiB and offsets beyond 2/4 GiB
in future boundary verification; those are implementation boundaries, not
SQLite file limits. Do not benchmark by rewriting a live bank.

**Revisit the architecture only with evidence.** If independent collections
need separate backup or access policies, consider separate portable banks and
a rebuildable search index keyed by bank and stable question identity. If
measured contention from independent writers outgrows a short single-writer
queue, assess a Hosted database service separately. Preserve Web portability.
See [SQLite's concurrency guidance](https://www.sqlite.org/whentouse.html).

## L2: Maintenance planning

> Read AGENTS.md and L2 in roadmap/library.md. Trace the cost of selecting one
> update after a save. Compare the current per-document latest-run lookups
> with one indexed set query. Implement the smallest supported improvement
> without changing eligibility or order. Report query count and evidence of
> equivalent selection; say what couldn't be measured.

Start at [the queue](../webui/whiskers/work.js), [what judges it](../webui/whiskers/maintenance.js) and
[scheduler](../webui/whiskers.js). The run-by-document index already exists.
Keep manual priority, recently viewed papers (relayed from the Hosted viewer),
then priority folders (from `import/` or the repository), then newer-year
ordering, question-before-scheme
dependencies, version and glyph inputs, reverts, failed signatures and
protected revisions. Revalidate the selected job against the live bank before
activation. Never queue patches against an old baseline. Coordinate with L1
if changing the worker query API.

**Hosted's importer holds none of the library (1 January 2027).** It loaded every
question at each start and threw them away, until the list outgrew one browser
message and it could not start. It now opens a reader only and looks up each batch of
files. Until 2 January 2027, what it planned re-reading from was kept by the server (`webui/planning-list.js`,
`planning-*.json.gz` in the configuration folder), brought up to date at each start
and every hour. On the 31 December backup (419,178 questions, SSD): open 53 s to 0.4 s,
open and first plan 64 s to 26 s, with the same queue. That list still grows with the
number of papers (39 MB for 68,965). Since then the queue is a table in the library
([growth.md, Part A](growth.md#part-a-a-work-table-instead-of-planning)). Storing the library's list again still reads
and writes all of it: at a start, after 5,000 saves.

The first plan after opening takes the latest runs from the stored list (24
December 2026). The same scan serves the Catalogue:
see [C1](discovery.md#catalogue-is-slow-to-open).

**Narrower invalidation (built 31 December 2026).** A version declares in
[scopes.js](../webui/whiskers/scopes.js) which papers it can affect, and a run
stays good when every later version rules its paper out. The rules, the facts runs
record, the comparison of each re-read and the sample of 30 are in
[the contract](../schema/extraction-versioning.md#update-scopes). Before a change
ships, count what it would re-read on a backup:
`node tools/update-preview.mjs BACKUP.sqlite --base origin/main`.

On the backup of 30 December, 3,351 of 66,073 waiting documents left the queue;
the versions of 31 December (written_layout 107, scheme_layout 13 and 14) reach them again.
The rest cross glyphs 43 to 47 and page text 48 to 50, which older runs cannot
rule out: they store neither their fonts nor every glyph looked up. Runs made from
now on store both, so a later font change can be narrower.

Open: a failed paper is tried again after any version bump, also one that
cannot affect it.

**Re-extracting one paper is slow** (owner, 24 December 2026). The unit of work is
a whole paper, even when one question needs the change.

1. Timed on Hosted with a 4.6 GB copy on a solid-state disk: extracting 4 to 9
   seconds, saving 18, of which 16.5 went on copying the whole database. The wait
   for the importer's current document comes on top. Since 25
   December 2026 the viewer that has the library open saves changed pages alone,
   as the importer does: saving takes 1.3 seconds. Not timed on the hard disk.
2. Then assess re-extracting only the chosen question. Reading its pages alone
   may be unsafe: numbering, shared stems, question boundaries and font
   evidence can depend on the rest of the paper. A safer first step may be to
   read the paper once, then replace only the questions whose result changed.
   Stable IDs, checked versions, revert and per-run provenance must still hold;
   a run covering part of a paper needs a contract decision first.

## L3: Unattended Hosted imports

> Read AGENTS.md and L3 in roadmap/library.md. Follow a closed-viewer import
> from the last successful publication through the next worker report. Trace
> silent hangs, clean exits, crashes and a reporting worker with no progress.
> Identify one uncovered failure and implement bounded recovery or an explicit
> actionable stop. Preserve pause, priority, the chosen bank and one writer.
> Do not restart the live service. Report what is proved versus inferred.

Built 24 December 2026: an importer that crashed or could not open the library is
started again after 1, 5, 15, 30 and 60 minutes, then stops and says so. Any save
resets the count.

[Importer lifecycle](../tools/hosted/import-worker.mjs) already has a
five-minute silence watchdog. Trace its error exclusions and
[server ownership](../tools/hosted/server.mjs) before adding another timer.
Separate “waiting for a paper”, a long save, review holds and normal idle
from failure. Retire the old worker before replacement; reconcile uncertain
publication first. No infinite crash loop or replay of a failed signature.
Expose the last successful save, reason and retry state through existing
[Activity](../webui/activity.js). A gap in recorded runs is not a crash diagnosis.

**Hosted SQLite contention (27 December 2026).** In the 24 hours ending
19:55 UTC+7, the journal showed 266 lock warnings. The evening backup held
a successful or needs-review run starting within five minutes after 262 of
them, and 138 runs starting after the final warning. This proves continued
progress, not that a particular blocked save succeeded. The journal names
neither its holder nor the patch. Four unknown-outcome reopens were outside
the lock bursts. Do not assume that paging fixes the locks: Hosted serves
raw byte ranges, not native SQLite read transactions.

On an isolated copy, a native reader holding a transaction blocked the
writer. After three refusals the browser reported LibraryBusy (~12 s) and
the old data remained. Releasing the reader after one refusal let the retry
commit the same patch (~4 s) with the paged viewer still open. The importer
leaves busy papers for another scan; unknown outcomes require a reopen.

The diagnostic prototype records the requesting role, a short patch
fingerprint and any conflicting lock observed after SQLite closes. It
distinguishes a retry commit from a different subsequent save. A holder
can disappear before inspection. After deployment correlate repeat holders
and unmatched refusals with importer activity, comparing like workloads.

**One paper stopped the importer for 13 hours (27 December 2026).** A paper
that ran the importer out of memory was met again on every round, because a
crash leaves no record of the file being read: the importer starts in a fresh
container, and any save in between resets the retry count. The reading fault
is fixed (953f15c). Remembering the file and setting it aside is step 3 of
[E8](extraction.md#e8-every-paper-imports-heavy-pages-and-the-order-of-reading).

**Built 27 December 2026 (6989b54): a file that stops the importer twice in a
row is set aside.** The importer's page reports the files it is reading. When
the container exits or the page is silent for five minutes, the server keeps
that list (`import-in-flight.json` in its configuration folder, by library). A
file in flight at two such stops in a row is left unread from then on, and
the viewer lists it first under Needs attention with **Try again**. It is read
again when the engine's versions change, when a person retries it, or when a
file in `import/` is replaced. Active reads now wait for server
acknowledgement before dispatch. Two interruptions, restart persistence,
progress on the next paper and manual retry were verified in a disposable
local Hosted bank, not live Hosted. On Hosted, look for
“setting the file aside” in the `peep-web` journal.

Open limits:

- *Neighbours are set aside too.* Files being read beside the killing file at
  both stops go with it; they cannot be told apart without a third stop.
  **Try again** brings them back.
- *A stop with nothing in flight is still unlimited.* The restart after five
  silent minutes is not counted, so a page that dies with no file being read
  is started again every five minutes, as before.
- *Maths second reading.* Tracked separately from import and extraction;
  deliberate stops were checked on question-paper extraction, not maths.

## L4: Web publication

> Read AGENTS.md and L4 in roadmap/library.md. For standard Web, trace a
> two-document import in the current folder writer. Design a bounded batch
> that reduces whole-file replacements while retaining the existing folder
> format. Specify what happens on pause, duplicate, failed second document,
> external modification and uncertain close. Give a go/no-go decision before
> implementing any write-path change.

[Web publication](../webui/library-storage.js) and [revision preflight](../webui/revision-preflight.js)
must still validate one change at a time against the evolving private state.
Never combine independent page patches. Confirm the original baseline before
close, verify saved pages, then report success and clean up originals. Bound
pending work by bytes and time as well as count. Keep single-document saves
where appropriate. Browser-private storage would change portability and backup
semantics; it is not a transparent replacement for a selected folder.

## L5: Merge libraries

Built: see the [merge contract](../schema/library.md#merging-libraries). A
merge adds what is missing and lists what it held back.

> Read AGENTS.md, L5 in roadmap/library.md and the merge contract. Design a way
> to settle a paper whose file differs between the two libraries. Show both
> originals and both readings. Propose any schema change before making it. Use
> scratch libraries.

Open, and only worth doing once real merges need them:

- Settling held items inside Peep. Papers that only read differently need no
  chooser while both readings are Peep's own: maintenance reads the older again.
  An approved or AI reading in the other library is not offered yet.
- Merging debugger corrections between a person's own libraries. They name rows
  inside their JSON, and their base revision would have to come along as
  history, which reconciliation takes for a pinned question. Flags and checks
  are merged on request.
- Undoing one merge without restoring the database copy. This needs a record of
  what the merge added: a schema change to approve.

## L6: Backup

> Read AGENTS.md and L6 in roadmap/library.md. Design manual and periodic
> backup for one Web and one Hosted library: what is copied, where it goes, how
> a consistent copy is taken while an import runs, how it is checked, how many
> are kept, and how it is restored. Use scratch libraries. Stop at the design
> and name the smallest first slice.

**Built for Hosted**, 24 December 2026: the database daily or on request, and the
originals weekly without `import/`, each checked, with restore, under **Backups…**
in the Catalogue. Web has none yet. The rest is the original idea.

Owner idea, 23 December 2026: a backup function, both periodic and manual.
Today the user [copies the closed folder by hand](../webui/README.md#save-reconnect-and-move);
only a merge keeps a copy of the database first.

- **Manual.** **Back up now** saves the whole library to a chosen place, shows
  real progress and says when it last succeeded.
- **Periodic.** The user sets how often and how many to keep. Skip when nothing
  changed. Hosted can run it on the server with no browser open. Web can only run
  while Peep is open, so it backs up when next opened and says when one is overdue.
- **Complete.** The database, originals and figures, and the saved Suko
  conversations. Exam drafts, layouts and some settings live in the browser, not
  the folder: include them or list them as left out. Never include AI endpoint keys.
- **Consistent.** Take the database copy between saves, never from a file being
  written, and only then the files it refers to.
- **Small.** Copy the database each time, but only new or changed originals and
  figures, matched by checksum.
- **Checked.** Open the copy, run SQLite's integrity check and confirm the files it
  names are present before reporting success. Remove an older backup only
  after the new one passes. A failed backup stays visible.
- **Restore.** Show what a backup holds and its date, restore into a new folder by
  default, and never overwrite the open library without keeping it first.

A copy on the same disk does not survive losing that disk: recommend another
drive or machine and say so when the destination is the same one. Reuse the ZIP
writer and the [Hosted export](../webui/README.md#export-part-of-a-library) copy
between saves where they fit; a partial export is not a backup. Coordinate with
[L3](#l3-unattended-hosted-imports), whose importer also writes to the library.
Suggested first slice: **Back up now** in Hosted, with checking and restore, then
the schedule.

## L7: Syllabus PDFs filed with their syllabus

> Read AGENTS.md and L7 in roadmap/library.md. Settle what remains below with
> the owner before removing any file.

**Built**, 31 December 2026, without a schema change: a saved reading's PDF becomes
a document of kind `syllabus`, filed at
`repository/<board>/<qualification>/<code>/Syllabus/<first examined>/<name>`
(`syllabus-intake.js` `fileSources`). PDFs kept in the flat `repository/syllabuses/`
since 27 December move there at the importer's next look at the folder, in one save,
and the Syllabus page opens them.

What remains:

- **Readings, tags and links.** These files still stay in `import/` after they are
  saved. The library holds each reading's full text, but only the outcome of tag
  and link files. Decide whether they are removed or kept elsewhere.
- **A PDF picked by hand** in **Add a syllabus…** from outside the library is not
  copied in. Such a PDF is filed once a copy is put in `import/`.
