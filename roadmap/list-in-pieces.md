# Design: the list in pieces, quick filters, shorter old records

[What grows with the library](growth.md) · findings 3, 7 and 9 · [Schema](../schema/question_bank.sql)

**Status: A approved on 1 January 2027. Steps 1 (filters and Statistics) and 2 (the list) are
built and on main, not yet on Hosted. B, which is step 3, is not decided.**

What step 1 does differently from the text below:

- Only `listing_piece` was added. `listing_save` comes with step 2, which needs it.
- The facts are made from the library itself, not from a backup. All 154 pieces took 15 seconds on
  the SSD, so the server makes up to eight for each save of the importer: about 20 saves.
- The filters read the facts in the browser's reader, not on the server. Statistics reads
  them on the server.
- A mass tag change is worked in up to 20,000 questions, not 500. Beyond that all facts are made again.
- With tags, all facts take 5.5 MB, not 4. Over the whole library the filter panel takes
  347 reads and 4.4 s on the SSD, and Statistics 3.3 s, as measured.

What step 2 does differently:

- The pieces are made from the library itself too, by the same way as the facts: 326 pieces,
  137 MB, in 27 s with six processes on the SSD. In the library they come after the
  facts: about 20 saves for those, then 40 to 60 for the list.
- The old list is added to until its pieces are complete. The save that stores the last piece
  removes the 201 MB row; the additions go 100 a save.
- After a write by a program that keeps no list, nothing is checked piece by piece: the list
  is begun again and all pieces are made anew. Until the documents are there, Catalogue coverage
  cannot be refreshed, and the importer's first plan reads the tables.
- The reader number did not change, so that the present list stays in use meanwhile.
- A piece is packed again at 25 additions in the importer's saves, at 100 in a person's.
- The list no longer names 63 papers that were removed from the library: their
  identities had stayed in the old one.

## To decide

| | Decision | Recommended | Can it be undone? |
| --- | --- | --- | --- |
| **A** | Add two tables, `listing_piece` and `listing_save` | Yes | Yes. They hold only what Peep can work out again |
| **B** | Shorten the details of extraction runs that nothing uses any more | Yes, as the last step | **No**, except from a backup |

A covers findings 3 and 7. B is finding 9, and works with or without A.

## What changes for you

| | Now | After | Library 10 times larger |
| --- | --- | --- | --- |
| Hard limit on the list | about 1.1 million questions | none from its size | – |
| Largest single row | 201 MB | 2.3 MB | about the same |
| The list on disk | 372 MB | about 140 MB | about 1.4 GB |
| Filter panel, whole library | 48,000 reads, about 8 min | about 300 reads, a few seconds | 3,000 reads, half a minute |
| Statistics, whole library | 16,200 reads, about 2½ min | the same 300 reads | the same 3,000 |
| Old run details | 1.4 GB, growing with each re-read | a few MB | does not build up |

*Now* is measured on the backup of 31 December, except the minutes, which are
estimates for Hosted's disk. The sizes under *After* are measured by cutting up that
backup's list; its reads and times, and the last column, are estimates.

## A. The list in pieces

### Two tables

```sql
-- The list a library opens with, in pieces (webui/library-listing.js). Derived
-- from the other tables and never authoritative. A slot is a range of IDs. Its
-- newest row with whole = 1 is the piece; later rows are what saves changed.
CREATE TABLE listing_piece (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('documents', 'questions', 'facts')),
    slot INTEGER NOT NULL CHECK (slot >= 0),
    whole INTEGER NOT NULL CHECK (whole IN (0, 1)),
    value BLOB NOT NULL
) STRICT;
CREATE INDEX listing_piece_slot ON listing_piece(kind, slot, id);

-- What each recent save changed: the IDs only. The token tells this library
-- from a copy put in its place.
CREATE TABLE listing_save (
    id INTEGER PRIMARY KEY,
    token TEXT NOT NULL UNIQUE,
    changed_json TEXT NOT NULL CHECK (json_valid(changed_json))
) STRICT;
```

`library_listing` stays, holding only its `state` row, with a new reader number.
Its one large row and its additions go once the pieces are complete.

| Kind | One slot | Pieces now | Packed, in all | Who reads it |
| --- | --- | --- | --- | --- |
| `documents` | 500 document IDs | 172 | 50 MB | Catalogue coverage, the importer's planning |
| `questions` | 250 paper IDs | 154 | 86 MB | a library opened whole |
| `facts` | 250 paper IDs | 154 | about 4 MB | filters and Statistics |

Each reader takes only its own kind. Coverage no longer passes through the questions.

### A save

1. It writes its usual rows, then one small packed addition for each kind and slot it
   touched: for one paper, normally three.
2. It writes one `listing_save` row. The newest 10,000 are kept, about 2 MB.
3. If a slot it touched has 25 additions or more, it packs **one** such slot again and removes the
   old rows. That is about 0.5 MB written, 2.3 MB at most, in the same save.

There is no tidying of the whole list any more, so the unexplained missing tidy
in finding 3 no longer matters. The cost of a save does not grow with the library.

### Open tabs

A tab asks what changed since the last save it knows, and `listing_save` answers
with IDs, without reading the additions themselves. Two limits of today go: a
tab may miss 10,000 saves instead of 60, and packing no longer makes it start over.

### Documents name only their newest run

Every reader of the list uses only the newest run. The Catalogue's page for one document
reads the others from the tables, as now. This saves only 55 MB of 912 today;
its worth is that re-reading stops making the list longer.

## Quick filters and Statistics

The `facts` pieces hold one short row for each question: its ID, paper, type, marks,
parts, section, extraction state, difficulty levels, and its tags as point IDs.
It holds no wording. A sample of 9,396 questions came to about 7 bytes each, packed.

- **Same rules, same answers.** The present counting code stays and is given these rows
  instead of reading the tables. Names of syllabuses and topics are looked up when shown,
  so renaming one changes no piece.
- **Filter panel.** All choices and counts come from the facts, then the 50 questions on view
  are read as now. A search of three letters or more gives its question IDs from the search
  index, and the facts do the rest.
- **On Hosted** the server reads them, as it does Statistics, so no tab holds saves back.
- **Tags on other papers.** A tag review or a tagging run rewrites the facts of the questions it touched,
  up to 500. Beyond that, the slots concerned are marked as doubtful (below).

**Not made faster:** the *Styles & difficulty* and *Blueprint* tabs of Statistics, which read the
questions' wording; searches of one or two letters; and the first time difficulty rules change,
when every question's facts must be worked out again.

## When a piece cannot be trusted

Today one write by a program that does not keep the list makes the whole list
useless, and it is read again in full from the tables. In pieces:

- Each save still records the file's change counter. If it does not match, every
  slot is doubtful until it has been checked.
- Checking takes 50 papers at a time, in the background, and continues after a restart.
- Meanwhile a doubtful slot is read from the tables: slower, never wrong.
- A program that writes tags can say which papers it touched, and then nothing is
  doubtful. I found no such program in the repository. If you run tagging scripts from
  elsewhere, they should use this, because checking everything reads most of the library.

## Moving the present library over

Reading it all from the live library would take hours on its disk: one slot of 250
papers took 1,100 to 5,800 reads. So, as schemes of work already do:

1. The server builds all pieces from the newest backup, on the SSD, one slot at a time. About
   10 minutes (estimated from three slots), and never more than one slot in memory.
2. The importer writes them to the library with its ordinary saves, about 10 MB each: some 15 saves.
3. It adds what was saved since that backup, which the present list records.
4. The old list stays in use until every piece is there. One last save then switches over and removes it.

A restart continues where it stopped. Imports, updates and reading go on throughout.
A library on your own computer is converted when its list is next stored, as now.

**Going back:** the previous Peep finds no list it knows and reads the tables. That is slow
but loses nothing.

**The file will not shrink.** The space freed, about 230 MB here and 1.4 GB in B, is used again for
new papers.

## B. Shorter records of old runs

Every re-read keeps the record of the run before it, with full details. Once a later reading
has replaced both the questions and the version kept behind them, nothing uses those details.

| Runs | How many | Details | What happens |
| --- | --- | --- | --- |
| The newest of each document | 64,106 | 449 MB | untouched |
| Older, still used by a kept version, mark scheme or correction | 20,769 | 411 MB | untouched |
| **Older and used by nothing** | **20,067** | **1,407 MB** | **details shortened** |

**Kept for every run, for ever:** which engine, versions and inputs made it, its settings, state
and time. The details are replaced by a count for each reason, such as "12 of this kind, 3 of that".

**Never shortened:** a run that failed, and a run holding a person's choice between two readings.
There are none of either among the 20,067 today.

**What you lose:** the exact place and wording of each remark from a reading that has since been
replaced twice. The Catalogue's page for a document would show the counts there. Backups
keep the full details for 7 days.

**How:** each re-read shortens what it puts out of use. The 20,067 follow at 20 a save, about 1,000
saves. `schema/extraction-versioning.md` says "Run records are kept" and would be changed to say this.

## Order of work

Each step is useful alone, and is pushed and checked before the next.

1. **Facts.** Add both tables, build the `facts` pieces, and move filters and Statistics to them.
   First, because you feel it most and its pieces are the smallest.
2. **Documents and questions.** Move the list over, then remove the large row. Needed before
   about one million questions.
3. **Old runs** (B), once 1 and 2 have run on Hosted for a few days with good backups.

## How it would be checked

On private copies of the newest backup, never on the live library:

- The list put together from pieces equals the list read from the tables, for every document and question.
- Every filter count and every Statistics figure equals today's code, over the whole library and over single syllabuses.
- Simulated saves: new papers, re-reads, removed questions, moved papers, tag reviews, mass tagging,
  a write by a program that keeps no list, and a stop at each stage of the move.
- After shortening: every shown question, correction and mark scheme reads as before, and the
  next update plan is the same.

No tests would be added to the repository unless you ask.

## Other ways considered

- **One row per paper, no additions.** Simpler, but a whole read becomes 38,000 scattered
  rows, minutes on Hosted's disk.
- **One row per syllabus.** Sizes differ too much, and the largest would grow without end.
- **A separate table of counts per paper.** It cannot answer filters used together, such as "4 marks and hard".
  Rows per question can, and are small enough.
- **Triggers stored in the library, to notice every write.** They would also catch outside programs,
  but would run for every program for good. The present way, where each save notes its own changes, already works.

## For whoever builds it

- Start from `trackListing`, `trackTrees`, `treeChanges` and `listingMark` in
  [library-listing.js](../webui/library-listing.js). `listing_save` replaces `cacheTrail` and the
  state's `trees`; callers keep `listingMark`, `changedDocuments` and `readSince`.
- `listedDocuments` reads the `documents` kind, so its `inflate` argument goes.
  [planning-list.js](../webui/planning-list.js) and [scheme-from-backup.mjs](../tools/hosted/scheme-from-backup.mjs)
  read `library_listing` directly and must change too.
- Facts keep each tag's part, relation, confidence and state, which `aboutOf`, `allocateMarks` and
  `createHistory` need, and a version number that changes with the difficulty rules. The size
  sample left out relation and confidence, so measure again before building.
- Name both tables in `ADDED_TABLES` ([private-append.js](../webui/whiskers/private-append.js)) and
  `LEFT_OUT` ([library-rows.js](../webui/library-rows.js)).
- For B, `personalWork` in [reconciliation.js](../webui/whiskers/reconciliation.js)
  reads every run of a document, so keep the exception for a person's choice. Shorten in the same
  save as `pruneRevisions`.
