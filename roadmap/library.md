# Library and operations

[Thread index and model choices](../ROADMAP.md#1-library-and-operations) ·
[Publication contract](../schema/library.md) · [Schema](../schema/question_bank.sql)

**Decision: retain one authoritative SQLite bank per library.** Keep the HDD
and the existing folder layout. The number of files is not a table limit.
Splitting by year or subject would make cross-listed papers, shared assets,
duplicate checks, syllabus links, global search and consistent backup harder.

## L1: Library size and opening

[L1 investigation and proposed C2 query contract](../schema/library-query.md)
· C2 now uses the question-ID seek for opt-in, unfiltered browsing (`?paged=1`).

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

Start at [the planner](../webui/whiskers/maintenance.js) and
[scheduler](../webui/whiskers.js). The run-by-document index already exists.
Keep manual priority, recently viewed papers (relayed from the Hosted viewer),
then priority folders (from `import/` or the repository), then newer-year/access
ordering, question-before-scheme
dependencies, version and glyph inputs, reverts, failed signatures and
protected revisions. Revalidate the selected job against the live bank before
activation. Never queue patches against an old baseline. Coordinate with L1
if changing the worker query API.

**Next: narrower invalidation.** At ~20,000 questions any component bump
queues the whole library (`metadata` 9, a transcript-only fix, re-extracts
every question paper). Ordering only softens this. Assess whether a change can
declare which documents it affects (for example by document role or a stored
input) so unaffected runs stay current, without stamping old runs with new
versions or weakening provenance. This changes the versioning contract in
[schema/extraction-versioning.md](../schema/extraction-versioning.md): decide
it there first. Also open: the viewed-papers list is lost when the Hosted
importer or server restarts (priority folders persist).

## L3: Unattended Hosted imports

> Read AGENTS.md and L3 in roadmap/library.md. Follow a closed-viewer import
> from the last successful publication through the next worker report. Trace
> silent hangs, clean exits, crashes and a reporting worker with no progress.
> Identify one uncovered failure and implement bounded recovery or an explicit
> actionable stop. Preserve pause, priority, the chosen bank and one writer.
> Do not restart the live service. Report what is proved versus inferred.

[Importer lifecycle](../tools/hosted/import-worker.mjs) already has a
five-minute silence watchdog. Trace its error exclusions and
[server ownership](../tools/hosted/server.mjs) before adding another timer.
Separate “waiting for a paper”, a long save, review holds and normal idle
from failure. Retire the old worker before replacement; reconcile uncertain
publication first. No infinite crash loop or replay of a failed signature.
Expose the last successful save, reason and retry state through existing
[Activity](../webui/activity.js). A gap in recorded runs is not a crash diagnosis.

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

> Read AGENTS.md, L5 in roadmap/library.md and the partial-export contract in
> schema/library.md. Design and build only the preview: open an exported
> library read-only beside the current one and report what a merge would add,
> skip and hold for a decision. Write nothing to either library. Use scratch
> libraries.

Goal: add an exported library, or another whole one, to the open library. The
[export](../schema/library.md#partial-exports) already keeps what a merge
needs: file hashes, source keys, versions and provenance.

**Match by identity, never by row ID.** Both libraries number rows from 1.

| Record | Same when |
| --- | --- |
| File, document | SHA-256 matches |
| Paper | It has the same question-paper document; otherwise board, code, year, series, component, variant and language match |
| Question | Same paper document and `source_key` |
| Syllabus, edition, topic | Board and code; years and publication version; `node_key` |
| Extraction run | Same document, engine, component versions and input versions |

Copy parents first, keep a map from old to new IDs, and rewrite every foreign
key through it. Also trace IDs held inside JSON. Reuse the export's table list,
so that an undecided table stops the merge too.

**Rules.**

- Add what is missing. Never replace the open library's shown question, or
  approved, corrected, flagged or annotated content.
- Same question, different reading: keep the open library's by default and list
  the difference. A newer version number alone does not decide it.
- Same paper, more entries: add them. This restores the cross-listing that an
  export of one syllabus drops.
- Same paper identity, different file hash: a reissue or a mistake. Hold it for
  a decision; the same goes for thresholds and reports.
- Same printed symbol, different reading: hold it. It affects other papers.
- Copy provenance as it is; never stamp current versions.
- Check each figure and original against its hash. A merge may supply originals
  the open library lacks. Refuse an archive path that leaves the folder.

**Publication.** Merge in batches of whole papers through the existing guarded
save, each valid on its own, so a merge can pause, resume and be repeated
without adding anything twice. Hosted limits the size of one save, and its
importer writes too. Write files before the rows that name them, and rebuild
the stored list once at the end. Offer a backup first; undoing a merge
otherwise needs a record of what it added, which would be a schema change to
approve.

**Order.** Preview; papers and documents the open library lacks; missing
originals and entries for papers it has; then the screen for held differences.
Decide first whether an exported library should record where it came from.
