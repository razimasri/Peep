# L1 · Bounded library reads

Design for [L1](../roadmap/library.md#l1-library-size-and-opening) and
[C2](../roadmap/discovery.md#c2-question-bank-search), 22 December 2026.
The worker seek and opt-in C2 paper-order path are implemented. Full consumer
cutover and acceleration remain proposals; no schema or deployment change.

**Keep one portable SQLite bank and its repository. Change the unit of
browsing from a library to a result window.** Start with a primary-key seek
on the existing tables. Do not split by syllabus, move to SSD, switch to WAL
or add a server database. Cross-listing, global deduplication, revision
ownership and recovery all benefit from one transaction boundary. Reconsider
independent banks for independent access/backup domains, or a Hosted service
for measured sustained writer contention after shortening reads and commits.

## Evidence and cost

The [private census](../roadmap/library.md#l1-library-size-and-opening) counts
90,208 physical PDFs across two folders, **not** eligible documents. The
966 MiB bank had 3,424 documents, 15,776 questions, 3,446 runs and a
46,643,475-byte listing base before deltas. At 22 times that base, one value
would exceed 1,000,000,000 bytes. This is a stress scenario, not a forecast:
document mix, retained revisions, text and diagnostics vary independently.
The bundled SQLite 3.55 WASM binary contains MAX_LENGTH=1000000000,
MAX_PAGE_COUNT=0xfffffffe and ENABLE_FTS5. The [native build](../tools/hosted/build-writer.sh)
pins the same release with dbpage, not necessarily the same features. Check
actual runtime limits on both builds before migration. A row limit is not a
database limit.

Inspected main through 5959616. The live folder and Hosted checkout were not
mounted here; the local hosted ref (5b1a778) predates the native writer.
Hosted details below describe main's implementation, not verification of
the deployed revision. No live timing, heap, page-locality or lock data.

### Cold open

1. [prepareBank](../webui/peep-folders.js) checks sidecars, stages
   [worker open](../webui/library-worker.js), accepts it and rebases a
   separate detail reader. [PagedFile](../webui/sqlite.js) already reads
   slices, not the whole file: 64 KiB blocks, up to 4 MiB read-ahead,
   32 MiB block budget per open reader. Staged and previous readers can
   overlap. SQLite caches, in-memory temp sorts, dirty pages, JS and cloned
   results are additional; the block budget is not a process limit.
   Since January 2027 the listing lies in [pieces](../webui/listing-pieces.js);
   points 2 and 3 describe the single-row form these measurements are of.
2. On a [listing](../webui/library-listing.js) reader-version/header-counter
   hit, scan mode fetches aligned chunks for one overflow-heavy base, clears
   the block cache, then reads all deltas. SQLite text, JS strings and parsed
   objects can coexist. Each delta filters arrays, sorts questions and unions
   identity sets again. Actual bytes fetched can exceed logical value size.
3. On a miss, [readBank](../webui/browse-questions.js) builds all placements,
   documents, origins, run summaries and latest diagnostics/configuration,
   resolves every shown revision, serialises those IDs into JSON, aggregates
   block text, parts, flags, sections and paper marks. It skips many payloads,
   not the population. The worker can retain the full result for a later save
   while postMessage clones it. Non-viewer open requests a listing save on
   miss or over 30 deltas, potentially rewriting the large base.
4. [rebuildBank](../webui/app.js) sorts documents, creates snippets and
   lowercased search strings, links study aids and loads exam and explorer.
   [Hierarchy](../webui/question-hierarchy.js) builds postings for all
   placements; [explorer](../webui/question-explorer.js) filters and orders
   matches before virtual rendering. Neither virtual rows nor moving the
   same arrays to a worker bounds memory.

### One initial paper publication

[Publication](../webui/library-storage.js) verifies the save and calls reload
with the new document ID when available. Tracking a current listing can
already have computed a scoped delta. Worker open bypasses the listing for
scope, expands document → papers → related documents and labels, reads those
papers again, then the client merges into the full arrays. Even this path
can do global work: uncorrelated asset/chart membership sets, reverse-link
scans, full merge/sort and subsequent UI reindex. An unscoped notification
can instead trigger another cold-style read. A scope is not a change log
across missed commits; additive identity union cannot remove stale keys.

### Existing transports to keep

- Web: selected File slices and private changed pages. Exclusive
  keepExistingData staging, baseline checks, close and saved-page verification
  still permit whole-file copying per save. Paging fixes reads, not this
  write cost. Leave batching to L4.
- Hosted: [RemoteFile](../webui/server-files.js) carries a stat version;
  synchronous worker range GETs are validated before/after reading by the
  [server](../tools/hosted/server.mjs). Scattered seeks cost round trips and
  HDD seeks. Viewer ranges extend a 5 s lease (120 s wait bound); repeated
  long reads can delay imports and stale reads can restart open up to 11
  times after the initial attempt. Measure both sides, not just SQL time.
- Only the isolated importer uses sqlite-v1. The server buffers the patch
  (512 MiB request limit); [native SQLite](../tools/hosted/sqlite-writer.c)
  checks the baseline under BEGIN EXCLUSIVE, validates whole pages and the
  header, and commits via sqlite_dbpage with rollback journal, spill disabled
  and synchronous EXTRA. Another process's lock is waited for 3 s, then
  refused as LibraryBusy (see [the contract](library.md)). Other Hosted patch writes can copy the file.
  Large index builds or listing rewrites can exhaust memory or patch limits
  before SQLite's row limit. Do not send raw pages from viewers.

## 1 · First implementation: one additional reader operation

The [worker](../webui/library-worker.js) supports a staged open that checks compatibility and returns a
snapshot token and capabilities **without** calling readListing, readBank,
holding contents or scheduling publishListing. Existing consumers still use
full open. Use a LibraryClient directly, not prepareBank:

```js
const first = await client.ask("openPaged", { file, limit: 50 });
const { snapshot } = first;
await client.ask("accept", { snapshot, pin }); // optional pin: { key, revision }
if (first.next) {
  const second = await client.ask("page", { snapshot, after: first.next });
}
```

Both replies include snapshot, rows and next (null at end). Omit after to
restart. Treat next as opaque. The token identifies one reader instance;
reopening or rebasing invalidates previous pages. A superseded accept fails.
For reverse reads use before with prev; last requests the end. aroundId
seeks at or after a stable ID on open. Omit query, scope and sort.
Limit defaults to 50 (1–100). Rows carry id, key, paper, label, revision,
reviewState, document and runState. Labels over 256 code points are marked
labelTruncated.

**C2 viewer:** a large library opens paged (webui/README.md); `?paged=1` also
queries page by page. Use it on Web or Hosted, with All questions,
paper order and no collapsed sections. This passes
`explorer: true` to openPaged, returning a window with exact total and
zero-based start, not the document catalogue. Only displayed questions
receive snippets and original filenames; sibling parts and sections supply
paper-wide marks and counts. Selecting a question loads its related sources,
including series reports. The detail reader reuses the last paper's materials
until its file changes. Intake queries hashes and paper keys independently.

Previous/Next and keyboard navigation replace the window. A refresh re-seeks
by selected or first visible ID and checks the pinned revision on accept.
If a save invalidates a navigation request, reopen on the requested side of
the old boundary ID and calculate the rank on the new snapshot.

Search and the first set of filters run in [question-window.js](../webui/question-window.js).
The explorer sends `query: { search, filters, facets }` with a page request.
The worker scans 100 stored questions at a time, matching normalised wording,
filenames, labels, placements, sections and syllabus tag words. It reports early
matches separately from final totals, and retains one query's counts and option
labels. Cursors carry the snapshot, query token, edge ID and rank. A new query
supersedes an in-progress scan between batches. Results keep translations separate.

Without a usable index, exact counts still require a scan; this bounds
retained question data, not search latency. **More filters**, grouping, other sorts, section collapse,
Catalogue coverage and planning/assessment actions use the chosen working set.
Catalogue files and the Syllabuses directory open independently of it. Working-set
reloads use the listing's save history; paged reads do not depend on it.
The headless importer never opts in.

On read-only backups, native SQLite returned the first 50 rows in 44 ms
with 55,169 questions. That backup's stored base alone was 236 MiB. On a
162,890-question backup, the first 50 took 22 ms versus 8.3 s to unpack and
merge the stored listing. A search verified to match syllabus wording alone
showed a preview in 1.4 s and finished its exact count (158 matches) in 27.2 s.
These are backend timings with uncontrolled OS cache, not cold browser or
Hosted range-read measurements. The bounded tag query uses the existing
question-first partial index; the largest SQL cost in a 150-batch sample was
reading and assembling question wording. Do not add another tag index to
solve the full-scan cost.

An in-memory FTS5 trigram prototype on the first 15,000 rows of that backup
matched the existing substring results for six probes after exact rechecking.
Candidate lookup plus recheck took 2–77 ms; building took 6.6 s including
source reads, and the projection occupied 38 MiB. It did not test facet
counts or publication overhead. Keep the current reader for short terms,
missing or stale projections, and banks that cannot use the index. Compare
exact IDs and facet counts and measure the added write cost before wiring
projection maintenance into publication or changing the default.

For unfiltered paper order (currently ascending numeric question ID), bind
:take to limit + 1; omit the WHERE on first page. Keep null revisions and
authored questions. An explicit active revision wins; otherwise prefer the
latest approved, then latest draft, not the highest row ID.

```sql
SELECT q.id, q.paper_id, substr(q.printed_label, 1, 257), r.id AS revision_id,
       r.review_state, er.document_id, er.state AS run_state
FROM question q
LEFT JOIN question_revision r ON r.id = coalesce(
  q.active_revision_id,
  (SELECT id FROM question_revision WHERE question_id=q.id
     AND review_state='approved' ORDER BY revision_number DESC LIMIT 1),
  (SELECT id FROM question_revision WHERE question_id=q.id
     AND review_state='draft' ORDER BY revision_number DESC LIMIT 1)
)
LEFT JOIN extraction_run er ON er.id=r.extraction_run_id
WHERE q.id > :after
ORDER BY q.id LIMIT :take;
```

On an empty in-memory [canonical schema](question_bank.sql), SQLite 3.37.2
EXPLAIN QUERY PLAN showed a rowid seek, two question-local probes via
UNIQUE(question_id, revision_number), and revision/run PK lookups. The
existing boolean preference ORDER BY needed a temporary B-tree in the
fallback; the two probes did not. No new index for this page. Long histories
can still cost more per unresolved question. This is plan evidence, not a
WASM benchmark.

Return the first 50 keys/labels/states; the extra row signals more, not the
cursor. Batch enrichment only for displayed IDs. Fetch preview text in
block order via question_part and block_part, stopping at the existing
165-character normalised snippet plus lookahead; avoid aggregating the full
bank or even an unbounded single body into a result. Use indexed per-block
checks, not global IN sets. Defer labels where reverse lookup lacks an index.
Shared MCQ marks and RTL are **paper-wide**: resolve via complete paper facts
or stream siblings in bounded batches, never infer from one page. Mark
pending fields separately from known unknowns. The first operation proves
the read boundary; it is not yet a replacement for all explorer modes.

## 2 · C2 contract and consumer cutover

Proposed worker messages (typed operations, not client SQL):

```text
openPaged(file) -> {snapshot, capabilities}
page(snapshot, query, {after?|before?|aroundId?, limit}) ->
  {snapshot, rows:[{id,key,paper,label,revision,reviewState,runState,...}],
   prev?, next?, pendingFields}
query = {scope, grouping, search, filters, sort, locale}
counts(snapshot, query, {facet?, branch?, cursor?}) -> {total?, buckets, next?}
byIds(snapshot, ids) -> summaries or explicit missing IDs
detail(snapshot, id, revision) -> one existing readQuestion result
documents(snapshot, query, cursor) / document(snapshot, id, section, cursor)
lookupSources(snapshot, hashes, paperKeys) -> matching intake facts
```

- Start at 50, cap 100 and target ≤256 KiB per summary reply. Bound nested
  placements separately. Trim page at the last emitted ID if byte-limited;
  send a compact stub and detail reference for an oversized row. Cache only
  nearby windows (initial 4 MiB LRU per view). Coalesce duplicate requests;
  discard obsolete responses and yield between long query batches.
- Opaque cursor binds bank/open epoch, physical snapshot, reader version,
  canonical query and complete sort tuple including null rank and ID.
  Use strict lexicographic seeks, reverse order then reverse results for
  previous. Keep unknowns last and ID ascending for ties in either direction.
  Never OFFSET through millions. Preserve section breaks across boundaries.
  Store selection by saved:id, not ordinal; keyboard movement fetches the
  adjacent window. Resolve off-page exam/selection IDs in batches.
- On insert or any generation change reject old cursors as stale. Reopen,
  re-seek around the visible ID using its **new** tuple, or nearest surviving
  neighbour if removed/filtered; refresh totals and page together. Never
  append mixed snapshots. Keep the visible revision pinned independently;
  if unavailable, retain the prior rendered view and report the conflict.
  Retry stale snapshots with a bounded budget; surface persistent I/O errors.
- Apply predicates **before** LIMIT. Preserve tree scope membership, then
  require all identity filters to match one placement (EXISTS, not a
  multiplying join); count each question once per bucket, excluding the
  facet's own filter. Preserve unclassified and unknown values, deferred
  facts and current year/marks/review tie rules. Request exact totals and
  expanded branches separately, never treat window length as total.
- Preserve locale-lowercased substring matching across the same composed
  fields as today. SQLite NOCASE, token FTS and snippets alone differ.
  Initially scan ordered batches in the worker with the current predicate,
  continuing to enough matches or exhaustion; exact counts can be linear.
  For expensive sorts avoid unbounded WASM temp sorts: use indexed sort
  tuples or bounded top-k per seek. Report pending work, not partial totals.
  Evaluate trigram candidates with exact recheck and short-term fallback
  only after measuring size, update cost and both builds' compatibility.
- Keep the separate detail reader; resolve resource links/metadata on
  selection, asset bytes only on display, reuse media ranges. Load origins,
  diagnostics and history by document on request. Intake must query indexed
  hashes, identities, reuse and scheme eligibility independently of pages,
  then recheck against the publication baseline. Move maintenance to L2's
  candidate interface and ID lookups. Do not pass a partial bank to existing
  full-array consumers, including the headless importer.

## 3 · Targeted acceleration and invalidation

### First-page prototype (27 December)

On the 162,890-question backup, a fresh 32 MiB WASM reader needed 329
source ranges (20.7 MiB) for the count and first 50 summaries, including
open. Counting alone took 213 ranges; looking up paper entries took 60.
Reading snippets took only 12. These are range calls, not HDD seeks.

The prototype adds paper_entry(paper_id, edition_id) through normal schema
upkeep. The lookup changed from a scan to an index search; creating the
index changed 232 KiB of pages. A full listing save also records the exact
question count in its small state row. Private writers track insertions
and deletions with connection-local triggers. A conflict or identity change
drops the count; an old writer, stale stamp or missing count falls back to
COUNT(*). Opening a bank never creates the index or writes a count.

With the proposed pages served through the same range reader in a disposable
overlay, the index alone with no cached count took 277 ranges. With both
changes it took 64 (4 MiB); the first two pages matched the original, with
15 additional ranges for the second page in every case. This measures
ordinary first-page browsing, not filtered counts or deep rank seeks.

### Incremental search prototype (disposable banks only)

The [library worker](../webui/library-worker.js) operation
`prepareSearchBatch({file, batches})` returns `{search, changes}`. It requires
a current listing, not the decoded list. Group 1–10 slices per transaction
(default 1), publish nonempty changes through the usual checked writer against
that file, reopen the verified result, then repeat until `search.complete`.
There is no automatic build on open or import.

**Older importers:** their strict schema check refuses even a partial index.
Before handing a copy back, use `prepareSearchRemoval({file})` in the
index-aware worker. It returns null if absent, otherwise changed pages to
publish against that same file. It compares all search table definitions
with a fresh reference before dropping the derived index, preserves a
current listing and does not shrink the file. Reopen the published copy
before switching versions. On 569 questions the pre-index importer passed
its schema check after partial and complete removal with both Web and
native publication. A conflicting extra table prevented removal.

[Search](../webui/question-search.js) merges at most 100 IDs from the
question and existing index keys per step, including old IDs needing
deletion. Each step stamps its position, normalisation version and locale
with the database counter. A partial index never answers queries. During
a build, edits behind the saved position are updated immediately; later
IDs arrive in order. Ordinary saves compare composed text before writing.
Shared metadata changes, ambiguous replacements, more than 500 affected
IDs or missing tracking invalidate the projection. A fresh build rechecks
the old rows rather than dropping the whole table. Derived tables are
excluded from export and merge.

Paged searches use quoted FTS5 trigrams and literal substring rechecking.
Plain searches fetch paper details only for displayed matches. The first
facet request still scans all questions for the complete option list;
later searches on the same snapshot reuse it. Short terms (under three
code points), absent or stale indexes and unsupported queries use the
bounded scan. This is not a change to the default reader.

On a 569-question disposable bank, six batches sufficed. Indexed and
scan pages agreed on IDs, order, totals, navigation and facet counts.
Interrupting a batch and changing questions on both sides of the saved
position preserved the final results. A separate in-memory overlay on
a tagged backup reached 11,200 questions in 4.5 s (29 MiB of changed
pages); rejecting tags removed a tag-only match before the build resumed.

### Full backup measurements

On the 211,572-question backup (17,666,973,696 bytes), Peep's WASM reader
built a full index using a read-only source and RAM-only changed pages.
The single-connection run took 108.6 s across 2,116 slices, read 3,558 MiB
and grew the image by 413 MiB. The combined changed pages (538 MiB) would
exceed Hosted's 512 MiB request limit. Do not submit the whole build at once.

Grouping ten slices and reopening after each in-memory native-format patch
took 87.8 s, 212 patches (1,791 MiB cumulative, p95 15 MiB, largest 22.3 MiB)
and 7,744 MiB of source ranges. The final image grew by 416 MiB. Peak
process RSS was 980 MiB including the RAM copy of all changes. The two
runs had different cache lifetimes; neither includes HTTP, HDD publication
or fsync. Removal changed 0.33 MiB with this build's secure_delete off.

Fresh 32 MiB reader per search, local range adapter, OS cache uncontrolled:

| Search | Matches | Preview / exact total | Range reads to preview / total | Total MiB |
| --- | ---: | ---: | ---: | ---: |
| chloroplasts | 261 | 73 / 130 ms | 756 / 942 | 60 |
| energy | 9,582 | 37 / 257 ms | 309 / 2,437 | 174 |
| question 1 | 64,775 | 20 / 1,071 ms | 329 / 4,614 | 340 |

These are not browser timings. The number of synchronous ranges is a
rollout blocker for Hosted even when local execution is fast. Compare a
fixed, version-bound Hosted search operation returning bounded IDs with
range reads before enabling automatic indexing. Avoid a full-file Web
rewrite per slice; measure staging on a private copy separately.

Hosted exposes `POST /api/question-search?path=...` unless started with
`PEEP_HOSTED_SEARCH=0`. Send the bank's existing
`X-Peep-Version` and JSON `{term, locale, edge?, reverse?, count?}`. The
term is already normalised by the browser. A response returns at most 100
IDs, a seek boundary and optionally the exact total. A bank with no usable
index, a different locale or SQLite sidecars returns `available:false`;
a stale version returns `409 LibraryChanged`.

The prototype shares literal matching with Web. A short-lived read-only
process runs under the existing publication gate, with one request in
flight and a 1.5 s deadline. On an indexed Peep Proof copy, “energy” returned
the same 12 ordered IDs and count as the browser query in 106 ms over
localhost HTTPS. Reverse seek and stale-version rejection also passed.
Hosted viewers default to paged search unless a working set was chosen; `?paged=0` disables it.
When a current optional index is available, plain-text first/last pages and
same-snapshot cursors use Hosted IDs,
then enrich only the displayed rows through the existing range reader.
Facet queries and rank recovery around an old ID stay with the range
reader. Unavailable search falls back there too; a stale response goes
through the existing reload/reseek path. Large-bank network timings and
importer contention measurement remain open.

### Search write cost

On a disposable 15,000-row trigram projection, replaying five saved listing
deltas produced a 200 KiB native patch. Reindexing 60 unchanged questions
increased it to 384 KiB; comparing the composed text and skipping unchanged
rows kept it at 200 KiB. Adding 135 new questions from five other papers
to the same baseline produced 536 KiB. These are incremental patch costs,
not complete extraction or import timings. Keep search indexing separate
from the opening optimisation.

**Keeping the index.** A changed syllabus point refreshes the questions tagged
with it or below it, and a renamed or refiled document those of its papers, in the same save. Accepting proposed tags changes no words and so touches nothing. A change that reaches more than 500
questions, or renames a syllabus, still drops the index mark. The
background saves of papers then repair it: each checks up to 3,000 questions
(about a second at most) and the last one sets the mark again. A person's own
save never does this work, and a library without the index does not get one.
On the 31 December 2026 backup (415,206 questions) 1,000 questions took 0.2 to
0.35 s and 600 to 720 reads in memory, and added nothing measurable to an unchanged paper's
save. On Hosted's hard disk the same reads
take most of a minute, nearly all seeking, so the server reads the next questions'
pages ahead at the lowest priority, compares them itself just before a save and names
the ones to refresh (`tools/hosted/search-repair.mjs`). Until the mark is back, search reads the questions as before.

If repeated enrichment or global sorts still dominate, add a rebuildable
in-bank question_summary keyed by question ID with shown revision, bounded
snippet, marks, leaf count, flags, status and explicit sort keys. Keep
placements relational. Index only measured orders, e.g. (marks_unknown,
marks DESC, question_id ASC). Keep long searchable text separate from hot
rows. Avoid a second JSON catalogue. Only consider a fixed read-only Hosted
query endpoint if equivalent range queries remain RTT-bound; share query
semantics, snapshot guards and result limits, not an arbitrary SQL endpoint.

**Freshness rule:** key memory by bank, accepted file generation and reader
version, not size/mtime alone. Use Hosted's full version or a fresh local
open epoch plus change counter; invalidate on file replacement or uncertainty.
For persisted summaries require matching projection version, complete build
and header counter using the existing next-counter convention. In the same
private publication update affected rows or mark the projection invalid.
Capture old **and** new paper memberships, linked sources, shared labels,
scheme/review changes and standalone IDs; replace affected sets including
deletions. Broad or unknown changes invalidate rather than guess. Restamp
unchanged data only for proved no-op changes to the projection. After
verified publication discard old windows/counts and requery the visible
window; never reuse old file blocks. A missing, interrupted, corrupt or
outdated projection falls back to bounded authoritative queries, not the
base listing. Propagate underlying database errors.

## 4 · Rollout and decision gates

1. Baseline on a disposable representative copy; add the opt-in seek above.
   Compare IDs, fallback revisions and order against the old view. Require
   zero listing reads and no all-question arrays on that path.
2. Connect C2 and independent consumers. Compare search, filters, totals,
   ties, shared placements, sections, keyboard selection and pinned updates.
   Gate default cutover on parity, including an insert between pages.
3. Add only justified indexes/projections through the normal schema upgrade
   path. Keep older readable schemas feature-detected (including absent
   language/optional tables), read-only opens write-free. Back up first;
   estimate free space, journal and patch sizes. Build large indexes offline
   on a closed copy if a single atomic build exceeds publication budgets.
   Backfill optional summaries in bounded chunks with an incomplete marker;
   resume only on a verified baseline, otherwise restart. Validate before
   activation. Never change revision IDs, checks, links or provenance.
4. Once no consumer depends on the full listing, stop tracking/compacting
   it. Leave the legacy table initially, invalidate its stamp on changes;
   old readers may still rebuild it. Roll back via the bounded base-table
   reader, not an automatic giant parse. Reclaim space only as separately
   planned maintenance; no opening-time VACUUM.

Record cold and warm first useful page, next/deep page, detail, scoped save
and concurrent viewer/import separately on Web and Hosted. Track p50/p95,
SQL plans/counts, block misses, range requests/bytes, worker message bytes,
parse/clone/UI time, peak worker/viewer/importer memory, patch bytes, lease
and lock waits, stale retries and publication latency. Compare like document
mixes and distinguish physical files, unique sources, supported documents,
questions, revisions, figures and media. On HDD favour locality and one
background scan over parallel random readers. At increasing scale require
flat retained window memory and first-page work driven by page size and
index depth, not total records. Verify reserved locking page at 1 GiB,
2/4 GiB offsets, patch framing, interrupted builds and reopen on copies
before large-bank rollout. None of those boundary or performance checks
has been run here.
