# What grows with the library

[Thread index](../ROADMAP.md#1-library-and-operations) · [Library and operations](library.md)

First [the plan](#the-plan-cost-follows-the-work-by-design) that makes Peep's cost follow the work and not the size of
the library. Then the register it is based on: the places whose cost grows with the whole library, written 1 January 2027 from
the code at 105da35, with [a third hunt](#the-third-hunt-2-january-2027) on 2 January. Change a finding's **Status** when it is fixed.

## The plan: cost follows the work, by design

**Status: approved on 2 January 2027, with its decisions. Steps 1 to 4b are built and on Hosted, and their tables are
full. Steps 5 and 6 are not built. The plan replaces fixing the findings one by one.**

### Where it stands, 2 January 2027, 17:50

Read from Hosted's log and from the backup copied at 17:30. Hosted runs 0484af44; the live library was not opened.

| | 1 January, evening | 2 January, 17:30 |
| --- | --- | --- |
| Library file | 41.6 GB | 43.1 GB; no free space inside it |
| Documents, questions | 86,353 and 420,547 | 89,303 and 423,759 |
| Runs, of which old | – | 125,256, of which 60,085 with 2.0 GB of diagnostics |
| A changed paper, from plan to saved (median) | 18.3 s | 7.4 s until 16:27 |
| Planning before it (median) | 1.1 s | 0.7 s in quiet hours, 2 to 3 s in busy ones |

- **Done.** The stored list, the facts, the work table, the documents' places and the counts are complete in that backup, and the
  four indexes of 16 and the one on `document_occurrence` exist.
- **Waiting.** 59,299 documents to be read again. 1,298 were handled in the hour before; 3,000 an hour was measured earlier that day.
- **Not as planned: planning.** It was to take under 0.1 s. On Hosted's disk the median is 0.7 s at best, one in ten took 4 to 8 s in
  busy hours, and the longest 104 s. **The cause is known since the third hunt** ([23](#23-a-plan-reads-the-same-things-again-after-every-save)): every plan
  opens the library anew and reads 127 scattered places even when nothing changed, and 710 when a held or failed update changed. The about 5,800
  entries over the budget of 5,000 are not the failed and held updates (512) but the list of folders (5,159).
- **Over budget** ([budgets.js](../webui/budgets.js)), from the log since 01:00:

| Operation | Seen | Budget | Times logged |
| --- | --- | --- | --- |
| `plan` | about 5,800 entries | 5,000 | 19 |
| `prepare_private_revision_activation` (one changed paper) | 1,518 to 2,076 reads; cause in [26](#26-a-slice-of-a-new-versions-walk-rides-in-a-papers-save) and [27](#27-a-repair-meant-for-once-runs-at-every-paper-save) | 1,500 | 8 |
| `prepare_private_append` (one new paper) | 1,693 reads | 1,500 | 1 |
| `check_private_revision` | 3,624 reads, 351 MB | 1,500 and 120 MB | 2 |
| `misfiled`, `namedOtherwise`, `refile` | up to 139,389 reads | – | 6; mended since ([18](#18-smaller-and-later)) |

  A line is logged only the first time in each importer process and when the reads double, so the times are fewer than the cases: the eight lines
  are eight importer starts. The timing lines give the real share: of 2,098 changed papers saved on 2 January, 116 read more than 1,500 times
  (median 748, nine in ten under 977, the most 5,609).
- **Still open, in this order:** the findings of [the third hunt](#the-third-hunt-2-january-2027), of which 23 to 28 come before step 5; step 5; step 6; the old runs ([9](#9-old-runs-are-never-trimmed-and-the-list-carries-them)), which wait for
  the owner's word. Each re-read adds one.
- **Ready to be removed:** the old overview (`catalogue-overview.js`, `overview` on the server), now that the places are filled.
  `papersWithoutOriginal` and `sourcesOf` in it may still have other uses; check first.
- **Looked at in the third hunt:** what was added since the second: collections, coverage, comparing questions and held updates, the research
  part of Statistics, subject reports, the recordings check, and the new tables themselves (`library_count` has 106,288 rows,
  `reading_same` 8,671, `listing_save` its limit of 10,000). What it found is in [23 to 33](#the-third-hunt-2-january-2027).

### Why the findings keep coming

The 22 findings are one fault in different places. Peep treats the library as a **snapshot**: to answer
"what is waiting?", "how many are there?" or "what changed?", a program takes all of it, works out the answer and
throws it away or keeps a copy of its own. The importer, the Catalogue, each tab, the backup and the merge each do this.
The fixes of 1 January made the copies smaller and the looks rarer. The cost still grows; only the slope is lower.

### The six rules

1. **Answers are stored, not worked out.** A question about the whole library is answered from rows and counts that
   each save keeps right, in the same transaction as the change itself.
2. **Work that waits is a queue in the library**, in order and indexed. Taking the next 200 reads 200 rows.
3. **One record of changes.** `listing_save` says what each save changed. Every reader keeps its place in it and catches up.
4. **Nothing holds the library.** No message, stored value, text or memory has an entry for every document or question.
5. **What must visit everything goes in slices** of a fixed size, keeps its place, and survives a restart: a new version, a
   rebuild, a check, a backup. "I don't know what changed" starts slices. It never starts a read of everything.
6. **Every operation has a stated budget** of reads and bytes, and Peep logs when it is exceeded.

So there are three kinds of cost, and no fourth:

| Kind | Example | At 10× |
| --- | --- | --- |
| Fixed for each action | open, save, plan, turn a page | the same |
| What was chosen | a syllabus, an exam, a scheme of work | the same for the same choice |
| Slices | new version, backup, check | more slices, each the same |

### Part A. A work table instead of planning

**Built on 2 January 2027** in [work.js](../webui/whiskers/work.js). Compared with the planner before it on the backup of 1 January: all
68,079 documents judged the same, the queue, its details, the totals, failures and held updates the same, also with folders and papers in
use put first. Measured there, on the SSD:

| | Before | Now |
| --- | --- | --- |
| First plan after a start | 20 s and 1,046 reads, after 6,827 reads or the server's list | 0.2 s, 864 reads |
| Plan after a save | 0.4 s, 111 reads | 0.02 s, none beyond the save's own |
| Keeping the rows, at each save | – | 0.01 s |
| A new version | part of every first plan | 27 s of work and 3,900 reads in all, once, in about 7 saves |
| Making the table, once | – | 57 s of work and 9,500 reads, in about 15 saves |
| The four indexes of 16, once | – | 10,900 reads (730 MB), 6 MB written, in the first import or update |

Of the first plan's 864 reads, 427 are the failed and held updates, which are shown to a person. They grow with their number, not the library's.
What is built differs from the sketch below in five ways:

- One walk through the table in order of ID, not group by group: the rows lie together, so a slice costs a few reads, and the walk ends before updates go on.
- `reading_group` has no `checked_for`: how far the walk is stands once, in the list's state.
- The safety sample has a column of its own, and failed or held updates another.
- The rows name documents and runs without a foreign key, so that deleting one never waits for a derived table.
- Of `library_count` the part for waiting documents came with this step: their totals, by folder, and the rates of change.

**Seen on Hosted:** the table is full and the loop runs. Planning is slower there than on the SSD ([where it stands](#where-it-stands-2-january-2027-1750)).

The sketch it was built from, one row for each document, kept by the save that changes it:

```sql
-- What is known of each document's newest reading and what waits to be done to
-- it. Derived from the tables above and never authoritative.
CREATE TABLE reading_group (            -- one for each set of versions and route
    id INTEGER PRIMARY KEY,
    key_json TEXT NOT NULL UNIQUE,
    checked_for TEXT NOT NULL           -- the engine versions its documents were last judged by
) STRICT;
CREATE TABLE document_work (
    document_id INTEGER PRIMARY KEY REFERENCES document(id),
    run_id INTEGER REFERENCES extraction_run(id),
    group_id INTEGER REFERENCES reading_group(id),
    exam INTEGER NOT NULL,              -- year and series, newest highest
    rank INTEGER,                       -- place among those to read again; NULL: nothing to do
    second INTEGER,                     -- place among those to read a second time; NULL: done or not wanted
    facts_json TEXT NOT NULL DEFAULT '{}'  -- what a version's scope asks: figures, tables, formats
) STRICT;
CREATE INDEX document_work_next ON document_work(rank) WHERE rank IS NOT NULL;
CREATE INDEX document_work_second ON document_work(second) WHERE second IS NOT NULL;
CREATE INDEX document_work_group ON document_work(group_id, exam);
```

- **Planning** takes the first rows of `document_work_next`. Papers in use, requests and approved updates are few and looked up by name, as now.
- **A new version** looks at the groups, not the documents: the 64,524 documents that have been read fall into **141 groups**
  (measured). A group no version reaches is done with one row. The others are judged in slices of 500, newest exams
  first, and join the queue as they are judged.
- **A changed glyph reading, rates of change and folder priority** alter `rank`, in slices as well. Rates must lie on the document's
  row: as part of the group they would make 11,753 groups (measured).
- **Second readings** are the same queue with another column.
- **Goes away:** the planning list and its file on the server, the first plan of 31 seconds, the importer's memory of every
  document and its paths, and `opinionScan`. Ends 1, 4, 10, 15 and 21.

### Part B. Counts that are kept

```sql
CREATE TABLE library_count (
    kind TEXT NOT NULL,                 -- what is counted: documents, questions, waiting, failed
    place TEXT NOT NULL,                -- the whole library, a syllabus, a syllabus and year, a folder
    value INTEGER NOT NULL,
    PRIMARY KEY (kind, place)
) STRICT, WITHOUT ROWID;
```

- A save changes only the counts of its own papers. Catalogue coverage reads totals for everything, and a syllabus's documents
  when it is opened. It still shows everything, and there is no picker. Ends 14, and the folder list in 4.
- **Filters over the whole library** use the stored facts: 347 reads now, about 3,500 at 10×. This is the one cost left that
  grows, by design and very slowly. The facts are then stored by column, so that a filter reads only its own.
- Searches of one or two letters, and styles and difficulty with nothing chosen, ask for a choice first. Ends 7 and most of 18.

**Coverage built on 2 January 2027** in [document-places.js](../webui/document-places.js). Totals alone cannot be kept right: a save has to
know what its document counted as before. So B has one more table, `document_place` (approved 2 January): a row for each document at each place
it belongs to (board, syllabus, year, session, component, variant, kind), with its name and state, sorted by place. Compared with the
old overview on the backup of 1 January, all 18,316 kinds of total are the same. Real saves on a small copy left the rows and
totals exactly as making them from nothing does, and the Catalogue showed the same text in a browser through the old and the new way.

| | Before | Now |
| --- | --- | --- |
| Opening coverage | 87,805 documents, 5.7 MB packed | 18,598 totals, 71 KB packed, 3 reads |
| Opening one syllabus (9709, the largest: 1,741 documents) | all of the above | 8 reads, 98 KB packed |
| Keeping the rows, for a save of 60 documents | – | 3 reads, under 0.01 s |
| Filling the table, once | – | 35 s of work and 11,110 reads, in about 30 saves |
| In the library | – | 87,363 rows, about 27 MB (calculated) of 42 GB |

Until the table is full the old overview answers. It goes, with `catalogue-overview.js`, once Hosted has filled its table.

**The Explorer's trees built on 2 January 2027** in [tree-counts.js](../webui/tree-counts.js). `library_count` has four more kinds: what each paper
counts for in the syllabus years it belongs to and in the syllabus editions it is tagged in, and both added up. The trees open with the sums.
The papers of a syllabus are read when one of its years is opened, the points and tags of an edition when that is. The export dialog draws on
the coverage's totals. Two indexes on `syllabus_crosswalk` tell which points a tag counts for. Compared on the backup of 1 January, every count of both
trees and everything below the branches opened is the same as before, and so are the export dialog's 497 syllabuses. In a browser both ways showed the same.

| | Before | Now |
| --- | --- | --- |
| Opening By exam paper or By year | 38,557 papers, 1,300 KB | 4,895 syllabus years, 112 KB |
| Opening a syllabus there (0580) | all of the above | 20 reads, 17 KB more |
| Opening By syllabus | 180,980 tags, 6,303 KB, 4,211 reads | 28 editions, 1 KB, 9 reads |
| Opening an edition there (the largest: 86,371 tags) | all of the above | 2,318 reads, 3,319 KB; a small one 25 reads, 75 KB |
| Opening the export dialog | 776 reads | 7 reads |
| Keeping the counts, for a save of one tagged paper | – | 9 to 137 reads, usually about 30 |
| Filling them, once | – | 6 s of work and 5,255 reads |

They are filled last, once what waits to be read and the coverage are known. Only a link between points, or a point or edition filed elsewhere, has them gone
through again, and slices under way go on first. On Hosted on 2 January every syllabus file began them again, so that they never ended and added 5 s to each round.

An edition's possible stretch stands below the editions once that edition is opened, and its number once it is opened itself:
that is the one part that needs the tags of other syllabuses. Until the counts are filled the whole trees answer, as before.

**Left of B.** Statistics over everything needs the facts by column (step 6);
styles and difficulty now ask for a choice above 20,000 questions.

It also answers **Files** by kind (now 3,293 reads) and takes the place of the stored list's documents in step 6.

### Part C. The whole list is no longer kept

Once A and B are in use, nothing needs the `documents` and `questions` pieces of the list. Every library opens by the page, as Hosted does.
Then a save no longer writes them (0.5 s for 1 or 2 papers, 3.3 s for 10 or more, measured on Hosted). Ends 3, 8 and 19, and the code that reads everything when in doubt.

### Part D. Copies take only what changed

Half the library, **21 of 41.6 GB, is 233,470 figures that never change once saved** (measured). Every daily backup copies them all again.

- **Backup** as designed in [daily-backup.md](daily-backup.md): each save notes which places it wrote, and the
  backup copies those. Build it now, not at 100 GB.
- **The check** goes round in slices: what was just written each day, and the rest in turn over a month.
- **Merge** uses a fresh backup as its safety copy, and keeps its plan between batches. Ends 11 and 13.
- **Old runs** are shortened by the save that replaces them (9, approved, waiting for your word).
- The four missing indexes of 16 come with A's tables, so the library is changed once.
- *Considered and left out:* moving the figures out of the database. It would undo "the database alone carries
  every question", and with a backup of changes only it is no longer needed. Packing them would halve them
  (sample of 1,500), which lowers the size but not the growth.

### Part E. Reading again has a fixed speed

Re-reading is the largest work of all, and no index makes it smaller. Hosted managed about 1,000 papers an hour at its best
on 1 January and holds about 3,000 since 2 January (measured over 20 and 29 minutes: 3,020 and 2,900). All 66,700 waiting
documents take about a day now, and about **9 days at 10×** (calculated).

- Papers already wait for the newest version only, so several versions cost one reading. That stays.
- What grows is how long an unused paper waits, not the load. Papers in use still come first, and re-reading is never paused.
- **Second readings have a worker of their own** beside updates and imports (built 2 January). They waited for an empty
  queue, which at 10× would never come. One processor thread, no lock, and one save for every 12 papers or ten minutes.
  Papers waiting for an update are left until updated. Measured on the Hosted machine with the importer running: six
  extractions at once took 2% longer with a reader beside them (11.2 s against 11.0 s, twice each). One formula takes
  about 2 s of processor time, so reading every paper is the work of weeks; its save shows in the log as `second readings`.
- Versions that affect everything are collected and released together where possible. Narrow scopes matter more with every paper added.

**A fix costs what it changes (approved 2 January, in four parts).** Measured on the backup of 1 January: of 17,166 question papers
read again, 2,772 changed (16%; after the smaller fixes 4%), yet every one was saved in full: about 1 s to read, about 5 s and
1.2 MB to compare and save, one save at a time.

1. **Read first, save only differences** (built): a reading with the stored output is only noted beside its run (`reading_same`,
   [the rule](../schema/extraction-versioning.md#the-same-output)). On a small library an unchanged paper took about 1 s with its
   reading and wrote 0.1 to 0.4 MB. On Hosted the workers that read ahead also compare, older runs included, and the notes of
   all they found unchanged go into one save; only papers that differ are saved one after another.
   Since 2 January each reader compares its own paper and is given the next at once, a saver takes whatever notes wait, and
   there are as many readers as the machine has free cores (nine on Hosted). The readers now set the speed: full saves are
   about 6% of the time (about 7.5 s for a changed paper), and a save of notes has a fixed step of about 3.4 s for the list
   of waiting work. The log names every step of a save with what it read.
   **Held until after the exam builder** (your decision, 2 January): storing only the questions that changed (branch
   `carried-questions`). It measured about 20% less written for a changed paper and next to no time; it wants a wider check first.
2. **A new version never stops the work** (built): the check of new versions takes turns with re-reading what is already known to wait.
3. **Fixes do not start the work again**: a waiting paper is read once by the newest versions; likely changes and papers in use first. Mostly so already.
   The same for files left in `import/`: one that failed is tried again when a component that reads its kind has changed
   (a paper by the papers' readers, a scheme by the schemes'), no longer at every version. A fault of the program itself is no verdict and is always tried again.
4. **Fixes reach fewer papers**: every reading, saved or noted, records its facts, so scopes can rule more papers out. A scope can now name a mark scheme's layout (`variant`). What is left is to declare narrower scopes with each fix: 21 are still `"all"`.

### Part F. Keeping it so

- **Budgets in one file** (`webui/budgets.js`, built): for each operation the most reads, megabytes and rows in the answer. The SQLite
  reader counts its reads and a `[Peep budget]` line is written when one is exceeded: in the browser's console, and for the
  importer and the server in the server's log. What still covers the whole library is named there with the step that ends it, and says nothing until then.
- **The same work on two sizes.** Before a change to opening, saving, planning or counting is merged, it is run on the newest backup
  and on a small library exported from it. The reads must be the same. This shows growth directly, where one size cannot.
- **Reading everything has one door**: functions for slices, used by rebuild, check, export and backup. Anything else that
  reads a whole table is a fault, not a finding.
- **The rule** is in AGENTS.md, under Scaling.

**Measured at step 1**, in reads, on a library of 0.3 GB (2,587 questions) and on the backup of 1 January (41.6 GB, 420,547 questions):

| Same on both, or nearly | Small | Large | Still grows | Small | Large | Ends with step |
| --- | --- | --- | --- | --- | --- | --- |
| Importer opens | 8 | 10 | First plan | 4 | 1,046 | 2; not ended: 77 and 964 on 2 January ([23](#23-a-plan-reads-the-same-things-again-after-every-save)) |
| Reader after a save | 7 | 7 | Plan after a save | 2 | 111 | 2; not ended: 19 and 127 |
| Open at the first page | 53 | 69 | Plan from the stored list (Web) | 12 | 6,827 | 2 |
| Next page | 7 | 27 | Paper tree | 1 | 984 | 4 |
| One question | 15 | 33 | Names and export choices | 2 | 694 | 4; not ended: 339 and 579 ([31](#31-what-step-4-left-growing)) |
| Files, first page | 5 | 11 | Files, only recordings | 8 | 3,293 | 4; goes over its budget now |
| Reading points | 17 | 82 | Review queue | 41 | 567 | 4; not ended: 558 |

Preparing the save of one paper read again: 195 and 757 reads, because its rows lie further apart. A word search: 97 and 885, but the small
library's word index was not complete. A plan's answer also holds 5,859 entries, most of them failed updates.

### What you would notice

| | Now | After | At 10× |
| --- | --- | --- | --- |
| Importer start until its first plan is ready | 31 to 33 s (Hosted) | about 1 s | the same |
| Planning at each save | 1.1 s (Hosted) | under 0.1 s; measured 2 January: 0.7 s at best | the same |
| Second readings: search at each start | 4.3 GB | none | none |
| Opening Catalogue coverage | 5.7 MB | some 100 KB | grows with syllabuses only |
| Daily backup, read from the hard disk | 41 GB, 11 min | 2 to 10 GB, about 5 min | 5 to 15 min |
| Work held in the importer for every paper | 121 MB | none | none |

*Now* is measured on 1 January, before the plan. The other columns are estimates unless they say measured.

### Order of work

Each step works alone, is measured on two sizes, and removes the old way before the next begins. None is a patch on the way it replaces.

| Step | What | Ends |
| --- | --- | --- |
| 1 | Budgets and counting of reads (F), so that every later step is measured the same way. Built 2 January | 22 |
| 2 | Work table (A), with the four indexes of 16. Built 2 January | 1, 4, 10, 15, 16, 21 |
| 3 | A worker of their own for second readings (E). Built 2 January | – |
| 4 | Coverage from counts (B). Built 2 January | 14, most of 18 |
| 4b (built) | The Explorer's trees and the export dialog read a syllabus when it is opened (B) | rest of 18 |
| 5 | Backup of changes, merge from a backup (D) | 11, 13 |
| 6 | The whole list goes (C); facts by column | 3, 7, 8, 19 |
| – | Shortening old runs (D) | 9, when you say so |

**Filling the new tables** is the first use of rule 5: the importer's own saves do it, some hundred documents at a time, while the present way
stays in use. The last slice switches over. Going back loses nothing: all of it can be worked out again.

### Decided on 2 January 2027

| | Decision | Answer |
| --- | --- | --- |
| **1** | Three new tables and four indexes in the library | Yes. They hold only what Peep can work out again |
| **2** | The rule in AGENTS.md, so that every session keeps to it | Yes |
| **3** | Second readings run in a worker of their own beside updates, instead of waiting for an empty queue (first decided as one turn in ten) | Yes |
| **4** | Web (17): the browser copies the whole file at each save, and no design of ours can change that. Say openly that Web is for libraries up to about 5 GB, and larger ones need Hosted | Yes |
| **5** | Store only the questions a re-read changed (branch `carried-questions`) | Held until after the exam builder |

## The register

A **second hunt** the same evening, at 0dd9333, used other methods: the real library worker run on the
newest backup with its reads counted query by query, the query plan of 582 of the 842 statements found in the
code, and Hosted's disk watched from outside. It added [19 to 22](#19-opening-a-library-without-a-stored-list-grows-with-its-square),
raised [15](#15-the-second-reading-of-maths-searches-every-diagnosis) to the most urgent, and corrected some figures.

**How to read the figures**

- *Measured*: run on the backup of 31 December, 16:21 (39 GB, 419,178 questions,
  85,792 documents), on the SSD. *Calculated*: worked out from a measured size and a
  known limit. *Estimated*: a judgement, mostly disk time on Hosted.
- A *read* is one separate request to the file. On Hosted's 5,400 rpm disk most cost
  a seek, taken here as 10 ms. **SSD times are not Hosted times**: 10,000 scattered reads are
  about 100 seconds there, unless the server already holds those pages in memory.
- *10×* is about 4 million questions and 400 GB.
- Library size: 14 GB on 26 December, 39 GB on 31 December, 41 GB on 1 January. In
  the last days it grew by about 1 to 2 GB a day. On the evening of 1 January it grew by 0.9 GB in 3½ hours while
  papers were read again, once the free space inside the file was used up. On 2 January, 17:30: 43.1 GB, 1.5 GB more in a day.
- **Hosted's real times** come from `[Peep timing]` in its log since 1 January, 18:17; the newest are [above](#where-it-stands-2-january-2027-1750).

| | Finding | Hard limit | Reached at |
| --- | --- | --- | --- |
| [1](#1-the-importer-loads-the-whole-list-at-every-start) | Importer loads the whole list at every start | 4 GB of page memory | reached on 1 January; fixed, on Hosted |
| [2](#2-hosted-export-copies-the-whole-database) | Hosted export copies the whole database | free space on the system SSD | fixed, on Hosted |
| [3](#3-the-stored-list-is-one-value) | The stored list is one value | 537 million characters | fixed, on Hosted |
| [4](#4-every-save-plans-and-sends-the-whole-waiting-list) | Every save sends the whole waiting list | one message of about 1 GB | fixed, on Hosted |
| [5](#5-the-importer-collects-questions-again-after-dropping-them) | Importer collects questions again after dropping them | 4 GB of page memory | fixed, on Hosted |
| [6](#6-an-open-tab-rereads-both-trees-after-saves) | An open tab rereads both trees after saves | 15 s, 32 MB | fixed, on Hosted; a first read stays whole |
| [7](#7-filters-statistics-and-the-review-queue-read-every-question) | Filters, Statistics and the review queue read every question | 55 s on the server, 120 s read lease | fixed, on Hosted; short searches and styles are not |
| [8](#8-three-clicks-still-load-the-whole-library-into-a-tab) | Three clicks load the whole library into a tab | 4 GB of page memory | fixed, on Hosted |
| [9](#9-old-runs-are-never-trimmed-and-the-list-carries-them) | Old runs are never trimmed | none of its own; 2.0 GB on 2 January | waits for the owner's word |
| [10](#10-work-repeated-at-every-importer-start) | Work repeated at every importer start | none; time | fixed, on Hosted |
| [15](#15-the-second-reading-of-maths-searches-every-diagnosis) | **Second reading of maths searches every diagnosis, for every 12 papers** | none; disk time | fixed, on Hosted |
| [19](#19-opening-a-library-without-a-stored-list-grows-with-its-square) | Opening a library without a stored list grows with its square | time | fixed, on Hosted |
| [20](#20-a-large-syllabus-walks-every-sections-table) | A large syllabus walks the whole table of sections | none; disk time | fixed, on Hosted |
| [21](#21-the-importers-planning-list-is-one-text) | The importer's planning list is one text | 537 million characters, 4 GB | fixed, on Hosted |
| [22](#22-save-timings-are-not-kept) | Save timings are not kept | none | fixed, on Hosted |
| [11](#11-the-daily-backup-copies-and-checks-everything) to [18](#18-smaller-and-later) | Backup, merge and smaller ones | see each | 3× and later |
| [23](#23-a-plan-reads-the-same-things-again-after-every-save) | **A plan reads the same things again after every save** | none; disk time at every save | open; the cause of slow planning |
| [24](#24-the-importers-report-carries-every-held-and-failed-update) | **The importer's report carries every held and failed update** | 1 MB for one report, then the importer is restarted without end | open; some thousands of held updates (estimated), 512 now |
| [25](#25-an-exam-booklet-walks-every-question-paper-for-its-reference-pages) | **An exam booklet walks every question paper** | none; about 7 minutes of disk now (estimated) | open; in the exam builder |
| [26](#26-a-slice-of-a-new-versions-walk-rides-in-a-papers-save) | A slice of a new version's walk rides in a paper's save | none; disk time | open |
| [27](#27-a-repair-meant-for-once-runs-at-every-paper-save) | A repair meant for once runs at every paper save | none; disk time | open |
| [28](#28-the-record-of-saves-reaches-back-18-hours-and-the-backup-is-24-old) | The record of saves reaches back 18 hours, the backup is 24 old | 10,000 saves | reached every day |
| [29](#29-putting-waiting-papers-in-order-grows-with-the-square) to [33](#33-nobody-checks-the-statements) | Ordering, rate counts, what step 4 left, searches by name, unchecked statements | see each | 3× and later |

## 1. The importer loads the whole list at every start

- **What it does.** Hosted's importer opens the library by reading every document and
  question, then throws the questions away.
- **Where.** Paging is switched off for it at [app.js:2496](../webui/app.js#L2496); the
  questions are dropped at [app.js:279](../webui/app.js#L279); the reading is
  `readListing` in [library-listing.js:297](../webui/library-listing.js#L297).
- **When.** Every importer start: each Hosted update, crash or silence restart. 14 server
  starts and three silence restarts between noon on 31 December and 10:33 on 1 January.
- **Cost now.** 25 s of computing, 14,526 reads, 1.5 GB read and 3.4 GB of memory at its
  peak in Node (measured). About 2½ minutes of disk on Hosted (estimated).
  **At 10×:** cannot finish.
- **Limit.** A page and its workers share about 4 GB. It was reached on 1 January at 10:25 ("Data
  cannot be cloned, out of memory"). 105da35 sends the list in parts. That removes the
  one-message limit, but the whole list is still built in memory on both sides.
- **You would notice.** After an update, imports do not resume, or resume minutes late.
- **Smallest proper fix.** Let the importer open without the list. Look up what it needs
  (is this original held, which paper is this, what is due) in the indexed tables. Most of
  those lookups exist for one saved paper, at about 100 reads.
- **Depends on.** What else in intake and maintenance walks `bank.documents`. Do 4 and 5 with it.
- **Status.** Fixed by another session in 9b37fc7, on Hosted since 1 January, 10:52; the text above describes 105da35. I read that change but did not
  measure it. Its own figures: opening 53 s to 0.4 s, opening and first plan 64 s to 26 s.
  Seen by that session on Hosted's disk, one start: restarted about 10:52:23, planning list built for the first time by 10:53:58,
  first save at 10:54:39. What remains:
  - its planning list still holds every paper (21). On Hosted the first plan after a start took 31 and 33 s (log, two starts);
  - when the library has no current stored list, the importer reads the whole library to make one
    (`anew` in `saveListing`), and tidying still reads the whole list, now after 5,000 saves. Both belong to 3.

## 2. Hosted export copies the whole database

- **What it does.** Exporting one syllabus first copies the entire database, and asks for
  three times the library's size plus 1 GiB of free space before it starts.
- **Where.** [exporter.mjs:25](../tools/hosted/exporter.mjs#L25), copied by
  [snapshot.mjs](../tools/hosted/snapshot.mjs). The space is taken on the system SSD, not on the backup drive.
- **When.** Every export on Hosted, whatever is selected.
- **Cost now.** About 116 GiB asked for, with 143 GiB free (calculated from measured free
  space). The copy takes about 11 minutes, as the backup's does (measured there).
  **At 10×:** 1.2 TB.
- **Limit.** Every export is refused once the library passes about 47 GiB (51 GB). At 1 to 2 GB a day that
  is one to two weeks away (estimated), sooner if the SSD fills with anything else.
- **You would notice.** "The server needs … GiB of free temporary space for this export."
- **Smallest proper fix.** Export from the newest checked backup, which is already a
  complete unchanging copy, and ask for space by the size of the selection. Say which day the export is of,
  and keep the full copy only for someone who needs today's changes.
- **Depends on.** A backup exists; Peep Shared and the scheme of work already read from it.
- **Status.** Fixed, on Hosted since 1 January 2027, 10:56; not yet tried there. Export reads the newest backup and asks for
  space by what was chosen: one small syllabus (0448, 178 questions) took 3 seconds (measured). A box in the dialog includes what was saved since; that,
  or a library without a backup, still copies everything and needs the library's size plus 1 GiB.

## 3. The stored list is one value

- **What it does.** The list the library opens with is one packed row holding every
  document and question, plus one addition per save. Tidying the additions away reads the whole
  list, packs it again and writes a new row before removing the old one.
- **Where.** `pack` and `unpack` at [library-listing.js:90](../webui/library-listing.js#L90),
  `saveListing` at [:451](../webui/library-listing.js#L451); started at
  [peep-folders.js:673](../webui/peep-folders.js#L673) when more than 30 additions wait.
- **When.** Read at every full open. Tidied only when the importer, or a local library held
  whole, opens.
- **Cost now.** 201 MB packed, 912 MB unpacked, 3,938 additions of 171 MB (measured). Each
  tidy writes about 200 MB to the library. **At 10×:** 2 GB packed, 9 GB unpacked.
- **Limits**, in the order they arrive (calculated):
  1. Memory: see 1.
  2. One JavaScript text holds at most 537 million characters: about 2.6 times today,
     **1.1 million questions**. Reading and writing both fail there. Hosted also refuses a save of
     more than 512 MiB, which is the same point.
  3. One SQLite value holds 1 GB: about 5 times today.
- **Also seen.** The tidy does not seem to happen. In the backup of 31 December the row
  was written around 12:02, and the server started five times between then and the backup. Each importer start
  should have tidied it, yet 3,938 additions were waiting. The journal gives no reason. I did not find the cause.
- **You would notice.** Nothing until the limit; then the importer cannot open the library at all,
  and Catalogue coverage fails wherever its kept copy cannot be used.
- **Smallest proper fix.** Store the list in pieces, for example one row per syllabus or
  per 1,000 documents, and rewrite only the pieces a save touches. Tidying then has a
  fixed cost and no row grows without end.
- **Depends on.** 1 decides who still needs a whole list. A schema change: needs your approval, and older
  lists must stay readable.
- **Status.** Fixed on main on 1 January 2027, on Hosted since that day; its completed list was checked in a backup ([design](list-in-pieces.md), step 2). The list
  lies in 326 pieces of 2.3 MB at most. A save writes only to the pieces it touches, and nothing
  tidies the whole. On the backup, a full open took 22 s instead of 36. Hosted changed over during its first
  100 or so saves. What still grows: the full read itself (L1), now piece by piece.

## 4. Every save plans and sends the whole waiting list

- **What it does.** After each update the importer asks what to do next. The answer is every document
  that still waits, sorted, each with the full table of component versions.
- **Where.** `plan` at [whiskers.js:317](../webui/whiskers.js#L317) and
  [library-worker.js:638](../webui/library-worker.js#L638); `scan` and the signature in
  [maintenance.js:165](../webui/whiskers/maintenance.js#L165). 105da35 sends documents and questions in parts, not this.
- **When.** After every saved re-read, all day, for as long as papers wait.
- **Cost now.** 62,708 documents, 97 MB per answer; about 0.5 s to build, 0.4 s to
  copy, 0.3 s for the counts (measured). Choosing what changed costs 0.03 s, so nearly all of it is
  waste. **At 10×:** about 1 GB and 10 s or more after each save.
- **Limit.** One message of about 1 GB at 10×. Before that, memory: two copies of 97 MB
  come and go in the same 4 GB as the PDF readers.
- **You would notice.** Slower re-reading, and importer crashes that look random. Three
  silence restarts and several memory-trouble traces are in the journal since 31 December; I have not shown that this causes them.
- **Smallest proper fix.** Return the first 50 or so candidates and the counts. Write the
  component table once per answer, not once per document.
- **Depends on.** `setUpdateFolders`, approved updates and the set-aside list read the whole
  list in the page today; they must be applied in the worker or asked for separately.
- **Status.** Fixed on main, 1 January 2027, on Hosted since that day. The worker sends the next 200 documents, the counts,
  and what Activity shows (`planUpdates`): 0.6 MB instead of 97 MB. Planning after a save takes 0.4 s instead of about 1.3 s
  (measured), with the same order, counts, held updates and failures as before on the backup. What remains: the 0.4 s still goes
  through every waiting document, so about 4 s at 10×; the folder list for priorities (0.2 MB) is sent each time.
- **On Hosted** planning takes 1.1 s at each save, the same for 1 paper as for 20 (log, 540 saves): about 11 s at 10×. Most of its reads are
  the whole table of failed updates.
- **Refused saves**, found while checking this on 1 January: a save that added pages to the library and freed some of them again
  was refused with "Missing or reserved SQLite page", four tag files that evening. Fixed in dfa1ac5 and 7b5fff3, on Hosted since 23:28;
  all four were saved by 23:33. It did not come from the size of the library, but comes back whenever its free space runs out.

## 5. The importer collects questions again after dropping them

- **What it does.** Once open, the importer empties its question list. Each save then merges the
  saved papers' questions back into it, and it is never emptied again.
- **Where.** `mergeBank` and `Object.assign` at [peep-folders.js:272](../webui/peep-folders.js#L272);
  the early return at [app.js:2215](../webui/app.js#L2215) skips the code that empties it.
- **When.** Every save, until the importer restarts.
- **Cost now.** About 1.1 KB unpacked for each question saved (calculated), more in memory; and each merge filters and sorts what has collected. A
  full pass over the library puts all 419,178 back. **At 10×:** the memory of 1 again.
- **Limit.** The same 4 GB, reached only if the importer runs long enough. Today frequent restarts hide it.
- **You would notice.** An importer that slows down over days and then stops.
- **Smallest proper fix.** Do not merge questions in the importer: keep documents and
  identities only.
- **Depends on.** Nothing. **Status.** Fixed by 9b37fc7, on Hosted since 1 January, 10:52.

## 6. An open tab rereads both trees after saves

- **What it does.** When the library changes, each visible tab reads the whole tree of papers again,
  and the whole tree of syllabus points when By syllabus is on, even if one paper changed.
- **Where.** `paperTreeOf` and `pointTreeOf` in [app.js](../webui/app.js), kept
  only for one exact file; `readPagedTree` at
  [question-explorer.js:1151](../webui/question-explorer.js#L1151); `readPaperTree` in
  [question-catalogue.js](../webui/question-catalogue.js) and `tagTree` at
  [syllabus-tags.js:255](../webui/syllabus-tags.js#L255).
- **When.** While imports run, at most every 30 seconds per visible tab; at once after your own saves.
- **Cost now.** Papers: 1,309 reads, 1.1 s, 1.3 MB. Points: 4,011 reads, 2.5 s, 6 MB for
  215,083 tags (measured). About 13 and 40 seconds if none of it is in the server's memory (estimated).
  **At 10×:** 13,000 and 40,000 reads.
- **Limit.** The server stops each after 15 seconds or 32 MB. By the estimates above, the points
  may already pass 15 seconds when nothing is in memory. Their size limit comes at
  about 1.1 million tags, which tagging alone can reach without one more paper. After a
  timeout the browser repeats the read itself over the network.
- **You would notice.** The tree redraws late and **saves wait**: the server does one thing
  at a time, so a tree read holds back the importer's save and your own.
- **Smallest proper fix.** Keep the tree and fetch only the papers changed since, using the
  save marks the stored list already has. Points: send counts per point, and a point's questions when it opens.
- **Depends on.** Nothing. **Status.** Fixed on main, 1 January 2027, on Hosted since that day. An open tab
  now asks only for the papers saved since (`treeChanges` in [library-listing.js](../webui/library-listing.js)) and
  redraws only if they changed something shown. After a save of one paper: 2 reads, 0.1 s and a few
  KB for both trees (measured in the browser's reader, with the saved pages still in memory).
- **Still whole.** The first read in each tab; after a syllabus is renamed or added, or tags change outside the paper saved,
  such as a review or a tagging run (points only); after 60 saves unseen, or when the list is packed again.
  The points' size limit of about 1.1 million tags therefore remains, for a first read.

## 7. Filters, Statistics and the review queue read every question

- **What they do.** Opening **+ Filter** with no branch chosen visits every question to fill the choices.
  Statistics over everything does the same. The review queue (developer mode) lists every diagram not yet judged, with no end.
- **Where.** `queryWindow` with `facets` in [question-window.js:44](../webui/question-window.js#L44),
  asked for at [question-explorer.js:800](../webui/question-explorer.js#L800);
  [question-statistics.js:10](../webui/question-statistics.js#L10); `reviewQueue` in
  [review-queue.js](../webui/review-queue.js).
- **When.** On your click. An active filter is counted again from the start after each refresh.
- **Cost now.**

  | | SSD (measured) | Reads | Hosted (estimated) |
  | --- | --- | --- | --- |
  | Filter panel, half the library | 20 s | 23,178 | 4 min |
  | Filter panel, all | about 42 s (calculated) | 48,000 | 8 min |
  | Statistics, all questions | 23 s | 16,216 | 2½ min |
  | Review queue, before | stopped at 58 s | not known | many minutes |
  | Review queue, first 50 now | 0.8 s | 554 | 6 s |

  **At 10×:** ten times each.
- **Limit.** Statistics has 55 seconds on the server, then starts over in the browser. Any read in the browser
  holds saves back for at most 120 seconds; after that a save can land, and the read starts again, up to 12 times. During
  imports the longest ones may never finish.
- **You would notice.** A filter panel that counts for minutes; imports that pause while it does.
- **Smallest proper fix.** Keep the filter choices and counts per paper, updated with each save, and add them
  up. Page the review queue, 50 at a time. When a server read times out, say so and offer a narrower
  choice instead of repeating a whole-library read in the browser.
- **Depends on.** Quick facts for each question: a schema change to approve. The last two need none.
- **Status.** Fixed on main, 1 January 2027, on Hosted since that day. The review queue comes some 50
  questions at a time, in order of paper; all pages together give the same 27,338 questions as the old list. A server
  read that runs out of time (Statistics, schemes of work, both trees) now says so and offers **Try again**, where the
  browser used to start it over; the trees are first tried twice. **Third part** fixed on main the same day: the filter panel
  and Statistics count from [stored facts](list-in-pieces.md): 347 reads and 4.4 s for the panel over the whole library (measured, SSD).
  *Styles & difficulty* and searches of one or two letters still visit every question. L1 records the filter (27,559 reads at 267,397 questions).

## 8. Three clicks still load the whole library into a tab

- **What they do.** Each loads every question, then the tab stays unpaged until reloaded.
  1. **Browse questions** on a paper that has no questions, or was saved since the tab last refreshed.
  2. Choosing a review queue entry that is not on the page (developer mode).
  3. **Scheme of work** on Peep Shared.
- **Where.** `fullIndex` at [app.js:370](../webui/app.js#L370), reached from
  [:568](../webui/app.js#L568) and [:579](../webui/app.js#L579); callers `showPaper` at
  [:676](../webui/app.js#L676), `openReview` at [:137](../webui/app.js#L137), the workspace switch at [:161](../webui/app.js#L161).
  `?paged=0` does it on purpose.
- **When.** On the click. Every later refresh then also rereads the whole library's search words and names.
- **Cost now.** As 1: 14,526 reads and 3.4 GB. **At 10×:** the tab fails.
- **Limit.** The tab's 4 GB, which the importer has already met with the same list.
- **You would notice.** A frozen or crashed tab after one innocent click. For 1, it may
  end in "This paper has no questions".
- **Smallest proper fix.** On Hosted, open the paper's branch or the one question by its ID, as
  exams do. Hide the link on Shared. Then `fullIndex` has no caller on Hosted but `?paged=0`.
- **Status.** Fixed, on Hosted and Peep Shared since 1 January 2027, 10:58; not yet tried there. 1 rereads only the page and the tree, when the library
  has changed; 2 reads that question's paper; 3 reads like Hosted, and was kept because one-off exams use
  the same page. In a browser on the backup the tab stayed at 50 to 75 MB (measured).

## 9. Old runs are never trimmed, and the list carries them

- **What it does.** Each re-read adds a record of what ran. Old drafts are removed, their run
  records are kept for good with full diagnostics, and the stored list names every run of every document.
- **Where.** [reconciliation.js:117](../webui/whiskers/reconciliation.js#L117) (kept on purpose);
  [browse-questions.js:263](../webui/browse-questions.js#L263) (all runs in the list).
- **When.** Every re-read, so each version bump with a wide scope adds up to one per paper.
- **Cost now.** 40,836 of 104,942 runs are old (measured). A recent run is about 55 KB,
  so re-reading everything once adds about 3.7 GB (calculated). Documents and their runs
  are 431 of the list's 912 MB (measured). **At 10×:** 37 GB per full re-read.
- **Limit.** None of its own. It brings 1, 3 and 11 closer without one new paper.
- **You would notice.** The library grows while nothing is imported.
- **Smallest proper fix.** List only the newest run of each document. Then keep the identity and
  versions of an old run for ever, but drop its long diagnostics once nothing shown uses it.
- **Depends on.** The list change: the reader's version. The trimming: your decision, since
  run records are provenance. **Status.** The list now names only the newest run.
  On 2 January 60,085 of 125,256 runs were old, with 2.0 GB of diagnostics (measured).
  The shortening is approved and written, and waits until the new list has run well on Hosted for a few days ([design](list-in-pieces.md)).
  Found on 2 January: in a small library 98% of all diagnostics were the shapes of printed barcodes, about 350 KB in each
  run of a question paper of 2024–2025 (23 of 367 runs). From glyphs 50 a run only counts them (612 bytes for the same paper).
  Runs already stored keep their lists until the shortening.

## 10. Work repeated at every importer start

- **What it does.** The importer starts with an empty browser, so notes kept there are lost and
  their work is done again.
  - Papers whose filenames suggest another kind have their covers read again: 523 original PDFs,
    after a search of 8,065 reads (measured).
  - If the list cannot be used to plan, every document is judged from the tables: 46,519 reads,
    3 GB (measured), about 8 minutes (estimated).
  - The record of attempts and of papers you viewed is lost (L2 records the second).
- **Where.** `refileMaterial` at [library-storage.js:972](../webui/library-storage.js#L972), remembered in
  the browser only; `assess` in [maintenance.js:82](../webui/whiskers/maintenance.js#L82).
- **When.** Each importer start: about 17 between noon on 31 December and the next morning.
- **Cost now.** About 1½ minutes of searching plus 523 PDFs each time (estimated). **At 10×:** about 15
  minutes of searching plus 5,000 PDFs, longer than the time between restarts on a busy day.
- **Limit.** None; only time, and disk taken from imports. One PDF that cannot be read makes the whole pass repeat even in a browser that
  remembers.
- **You would notice.** A busy disk and slow imports after each update.
- **Smallest proper fix.** Keep "covers read at version N" in the library or the server's settings,
  by document, and look only at documents added since.
- **Depends on.** Nothing. **Status.** Fixed on main on 1 January 2027, on Hosted since that day.
  - Covers: bc7d2d7 has the server keep which were read. Now each start also looks only at originals
    added since, instead of searching the library: 24 reads instead of 8,686, and 3 instead of 2,572 for IB
    reading papers (measured when nothing was added). Progress is kept every 50 covers, so a
    restart goes on from there, and an unreadable PDF repeats only itself.
  - Planning: with the list the server keeps (9b37fc7), the first plan takes 924 reads (measured).
  - Papers you viewed and updates you approved are kept by the server. The record of attempts is
    still lost, but the server sets aside a file that stops the importer twice.
  - What remains: a new `metadata` version reads the covers again, once; 525 now, and more as the library grows.

## 11. The daily backup copies and checks everything

- **What it does.** Copies the whole database, computes its checksum and runs a full
  integrity check, each day. Three copies are kept since 1 January, four while one is made; before, seven.
- **Where.** [backup.mjs:90](../tools/hosted/backup.mjs#L90) and [:120](../tools/hosted/backup.mjs#L120).
- **Cost now.** 11.3 minutes to copy and 5.8 to check (measured). Four copies at today's
  size are about 165 GB. **At 10×:** about 2 hours plus 1 hour, and 1.6 TB. Half of what is copied each day is figures, which never change.
- **Limit.** The 1.8 TB backup drive has 1.3 TB free (2 January). With three copies it is enough to about 250 GB ([daily-backup.md](daily-backup.md)).
  A restart during the copy loses all of it.
- **You would notice.** Slower saves during the copy; later, "no room" and no new backups.
- **Smallest proper fix.** Keep two or three full copies and fewer older ones. Later, store only
  the pages that changed since the last copy.
- **Depends on.** Your choice of how far back you want to go. **Status.** Open. Three copies are kept.
  Copying only what changed is step 5 of the plan, no longer put off until 100 GB.

## 12. Tables and answer spaces read every block

- **What it does.** Filtering by tables or answer space looks up the questions listed. Above 500 of
  them it reads every block of content in the library instead.
- **Where.** `readContentFacts` at [browse-questions.js:549](../webui/browse-questions.js#L549).
- **When.** That filter on a list of more than 500, for example a scheme-of-work paper's suggestions.
- **Cost now.** 46 s and 146,933 reads for 600 questions (measured): the largest single read found, over 15 minutes on Hosted
  (estimated). **At 10×:** hours.
- **You would notice.** The filter never seems to answer, and imports stall behind it.
- **Smallest proper fix.** Ask in batches of 500 with the quick form that is already there. A few lines.
- **Status.** Fixed, on Hosted since 1 January 2027, 10:56. Always in batches of 500, in order: 600 questions
  0.06 s and 43 reads, 20,000 questions 0.8 s and 1,926 reads (measured).

## 13. Merging and its safety copy

- **What it does.** Merging copies the whole database beside the library first, while other server
  work waits. It then plans against the whole open library again for each batch of about 96 MB.
- **Where.** [server.mjs:525](../tools/hosted/server.mjs#L525); `planMerge` at
  [library-merge.js:54](../webui/library-merge.js#L54).
- **When.** Each merge; rare.
- **Cost now.** 20 to 40 minutes for the copy on the library's disk (estimated). The copy is never
  removed. **At 10×:** several hours, and a second 400 GB on that disk.
- **Limit.** Free space there: 597 GB now.
- **You would notice.** Nothing can be saved or opened while the copy is made; the disk fills with "bank before merge" files.
- **Smallest proper fix.** Use a fresh checked backup as the safety copy; plan once and keep the plan
  for the batches. **Depends on.** 11. **Status.** Open. Step 5 of the plan.

## 14. Catalogue coverage sends every document

- **What it does.** Opening coverage sends every document and its state to the tab. The server keeps the
  last answer and rereads only what changed, but parses and sends all of it.
- **Where.** [catalogue-overview.js:35](../webui/catalogue-overview.js#L35). Peep Shared starts
  from nothing after each new backup ([shared.mjs:107](../tools/hosted/shared.mjs#L107)).
- **When.** On opening, then at most every 5 minutes while in use.
- **Cost now.** 5.7 MB packed (measured). Without the kept answer, the whole stored list, as in 1. **At 10×:** about
  57 MB packed and several hundred MB in the tab.
- **Limit.** 128 MB packed, past 10×. Without the kept answer, the text limit in 3 comes first.
- **You would notice.** Coverage opens slowly; on Shared, mostly the first time each day.
- **Smallest proper fix.** Send counts per syllabus and year, and a syllabus's documents when it is opened.
- **Depends on.** You want coverage to show everything: totals for all, details on opening, hides nothing.
  **Status.** Built 2 January 2027 (step 4 of the plan), on Hosted, its table filled.

## 15. The second reading of maths searches every diagnosis

- **What it does.** To find papers for a second reading, it searches the full diagnostics text of every latest
  run. It takes the first 12 papers found, and searches everything again for the next 12.
- **Where.** `opinionScan` at [maintenance.js:461](../webui/whiskers/maintenance.js#L461), with its limit of 12;
  asked for in `plan` and repeated after each batch is saved in `opinionTurn`, [whiskers.js:358](../webui/whiskers.js#L358).
- **When.** Only while no update is waiting, so hardly ever today. Once the queue is empty: after every 12 papers
  or ten minutes of second readings, and after every other save. The reader it needs is installed on Hosted.
- **Cost now.** One search: 10.5 s, 52,606 reads, 4.3 GB (measured, SSD), about 7 minutes on Hosted (estimated).
  If all of the roughly 38,000 papers get a second reading, that is about 3,200 searches: some **two weeks of disk time** for the
  searching alone (calculated from that estimate). **At 10×:** each search over an hour, and ten times as many of them.
- **You would notice.** The disk is busiest exactly when all work is done, and imports are slow then.
- **Smallest proper fix.** Keep the list of papers still to read between plans and update it with the papers
  saved since, as `assess` already does. Then one search per importer start remains. To remove that too,
  record at saving whether a run has its second reading.
- **Depends on.** Nothing for the first; a mark on each run for the second.
- **Status.** Fixed on main, 1 January 2027, on Hosted since that day, 18:17. The worker keeps which papers have had their second
  reading, and looks again only at those saved since. A save of second readings now names its papers in the
  record of saves; without that, the same 12 would be offered again. Measured on the backup of 1 January with the real
  worker: the first search stays at about 52,600 reads and 4.3 GB; each later plan went from 52,717 reads to 111, and right after a
  save of 12 second readings (made in memory) to 142, with the same papers chosen. One whole search for each importer start remains.
  Seen on Hosted: 133 saves of second readings since, 2.5 s each (median).

## 16. Deleting a parent row searches whole tables

- **What it does.** Several links between tables have no index on the side that points. Deleting
  the row pointed at then searches the whole table.
- **Where.** [question_bank.sql](../schema/question_bank.sql): `derivation_run_id` in `question_revision`
  (646,825 rows) and `part_syllabus_tag` (215,083), `resource_id` in `part_resource` (up to 321,760),
  `authored_revision_id` in `mark_scheme` (up to 30,235). Deletions of a derivation run start at
  [library-worker.js:789](../webui/library-worker.js#L789).
- **When.** Saving a debugger correction again in the same session; some steps of a merge.
- **Cost now.** One search of each table per deletion; not timed. **At 10×:** ten times.
- **You would notice.** A second save of a correction that takes very long.
- **Smallest proper fix.** Partial indexes (`WHERE … IS NOT NULL`) on these four columns.
- **Depends on.** A schema change, and one long save to build them. **Status.** Fixed; the four indexes are in the schema since 2 January (step 2 of the plan) and were built on Hosted (seen in the backup of 2 January). A fifth, on `document_occurrence`, came with step 4.

## 17. Web copies the whole file at each save

- **What it does.** In Web (not Hosted) the browser rewrites the database file for each save.
- **Where.** `writeLibrary` at [library-storage.js:282](../webui/library-storage.js#L282).
- **Cost now.** 16.5 s for a 4.6 GB library on an SSD (recorded 24 December under L2). A 41 GB library
  would take minutes per save. **At 10×:** unusable.
- **You would notice.** Only if a library this size is opened in Web.
- **Smallest proper fix.** Group saves, as [L4](library.md#l4-web-publication) plans.
- **Depends on.** The browser's file access. **Status.** Decided: Web is for libraries up to about 5 GB, and larger ones need Hosted. README.md and the Web UI guide say so.

## 18. Smaller and later

Each grows with the library but is cheap today or rarely run.

| What | Where | Now → 10× | Smallest fix |
| --- | --- | --- | --- |
| Files list: **Recording** and **Source PDF** walk documents until they find a page | [question-catalogue.js:59](../webui/question-catalogue.js#L59) | 3,255 and 1,734 reads (measured), against a 2.5 s limit: may already time out on Hosted | done with 14: an index of their own in `document_place` |
| Weekly backup of originals looks at every file, and starts over if stopped | [originals-worker.mjs:50](../tools/hosted/originals-worker.mjs#L50) | 52 minutes for 71,005 new files (recorded) → about 9 hours | continue from the last file |
| Scheme of work reads every addition since the last backup | [scheme-from-backup.mjs](../tools/hosted/scheme-from-backup.mjs) | now only the IDs each save changed, at most 10,000 saves | done with 3 |
| Statistics for a search of one or two letters | `searchClause`, [question-search.js:162](../webui/question-search.js#L162) | "ab": 44 s, 73,726 reads, 5.2 GB (measured); stopped after 55 s on Hosted | a search now waits 1.2 s after one or two letters, so typing on no longer starts it; one left standing still costs this |
| **Read styles and difficulty** in Statistics, with nothing chosen | [question-statistics.js](../webui/question-statistics.js) | not finished after 75 s on the SSD (measured); cannot finish on Hosted | done 2 January: at most 20,000 questions at a time |
| Recordings waiting in `import/` are read whole when heard, and again when imported | [listen-worker.mjs](../tools/hosted/listen-worker.mjs) | 668 files, 17 GB waiting; 640 of 763 MB read from the library's disk in one minute (measured). Ends with the backlog | – |
| "Outside the syllabus" marks: every tag file is searched at each opened question | `outsideMarks`, [syllabus-tags.js:159](../webui/syllabus-tags.js#L159) | 123 reads the first time, then none (measured); grows with tag files | index, or marks stored by question |
| Export dialog counts all questions | [library-export.js:55](../webui/library-export.js#L55) | 767 reads (measured) → 7,700 | use the tree's counts |
| `tools/whiskers.mjs coverage` holds every figure question's run in memory | [whiskers.mjs](../tools/whiskers.mjs) | by hand only; not timed | handle one document at a time |
| Papers filed in the wrong place are looked for at each start, and moved | `misfiled`, `namedOtherwise`, `refile`, [misfiled.js](../webui/misfiled.js) | seen on Hosted 2 January by their budget lines: 4,525 and 13,066 reads for the search; one move read 139,389 times (9.2 GB) and held the importer for 8 minutes, so that an update of Hosted was refused | done 2 January. Each document taken out read all of `document_occurrence` (7,866 reads), which had no index on `container_document_id`: added. The search at a start reads 179 times instead of 1,728; only a new version of identification looks at all covers again (12,900 reads) |
| Hosted restarts an importer silent for 5 minutes, whatever it is doing | [import-worker.mjs:166](../tools/hosted/import-worker.mjs#L166) | a slow start (1, 10) could be stopped and repeated for ever | report progress while opening |

## 19. Opening a library without a stored list grows with its square

- **What it does.** When a library is read whole from its tables, one query compares every run with every document's
  latest run, without an index to help. Twice the library is four times the work.
- **Where.** `readSources` at [browse-questions.js:263](../webui/browse-questions.js#L263), the join named `latest`.
- **When.** A library opened whole with no current stored list: in Web, after a new reader version, or once after
  a save that could not keep the list. Hosted's importer and its tabs do not take this path. Reading one syllabus uses the same query on few documents; that is fast.
- **Cost now.** 4½ minutes of computing for the whole library, nearly all in this query; 3.7 s for the first 10,000
  documents and 23 s for 20,000, and in the browser's engine 11 and 48 s (measured). **At 10×:** many hours.
- **You would notice.** "Reading the library: extraction records" that does not move.
- **Smallest proper fix.** Ask for each document's latest run through the index that exists. One line: 3.2 s for the whole library, and
  the same rows for the first 10,000 documents (measured).
- **Depends on.** Nothing. **Status.** Fixed on 1 January 2027, on Hosted. The latest run is looked up by its index: for
  the first 10,000 documents 0.5 s instead of 4.0 s with the same rows, for all 118,389 runs 3.7 s, and the same runs marked as latest as
  by a separate count. Documents and questions of 0580, 9709, 0610 and 0450, and 60 documents read by themselves, are identical.

## 20. A large syllabus walks every section's table

- **What it does.** Reading the questions of a large syllabus looks up their printed sections by walking through
  the links of all papers in the library. For a small syllabus the database picks the right way by itself.
- **Where.** `sectionByRevision` in `readQuestions`, [browse-questions.js:464](../webui/browse-questions.js#L464).
- **When.** A scheme of work, or a library opened at chosen syllabuses, for a syllabus such as 0580 or 9709. Hosted
  mostly reads schemes of work from the backup on the SSD, so there it costs a second or two.
- **Cost now.** 13,639 reads and 0.9 GB for 0580, and the same for 9709; 0610 does not do it (measured). That is two thirds of all reads for
  such a syllabus. About 2 minutes where the library's own disk is read (estimated). **At 10×:** ten times.
- **Smallest proper fix.** Start from the papers asked for: 449 reads, same result (measured).
- **Depends on.** Nothing. **Status.** Fixed on main, 1 January 2027, on Hosted since that day, 18:17. Reading 0580 whole went from
  20,091 reads (1.4 GB) to 6,766 (0.5 GB), 9709 from 21,239 to 7,860; 0610 and 0450 stay as they were. Same questions
  and sections in all four. The whole library is still read in the order the database picks.

## 21. The importer's planning list is one text

**Fixed on 2 January, on Hosted:** the list and its file are gone ([Part A](#part-a-a-work-table-instead-of-planning)). What follows describes how it was.

- **What it does.** At its start the importer gets one text with every question paper and mark scheme, and unpacks it at once.
- **Where.** `planFrom` at [library-worker.js:264](../webui/library-worker.js#L264); made by `planning-list.js`.
  The server makes it again each hour and at each importer start.
- **Cost now.** 62 MB of text for 69,432 documents (finding 1 recorded 39 MB) and 484 MB of memory until the first
  plan, then 121 MB for as long as the importer runs (measured). **At 10×:** 620 MB and about 5 GB.
- **Grows faster than the library.** 73 MB on Hosted at 23:29 the same day, with 1% more documents. The added part is in the run records: each
  re-read paper now names every symbol it looked up (`glyph_inputs`, 329 MB unpacked for 27,274 papers).
- **Limit.** One text holds 537 million characters. If every paper comes to name its symbols, that is about 4 times today's library, not 8.6 (estimated).
- **You would notice.** Nothing until then; after that the importer falls back to the stored list, which needs more memory still.
- **Smallest proper fix.** Send it in parts and assess each part as it arrives, keeping only the result.
- **Depends on.** Nothing. **Status.** Fixed by step 2 of the plan, on Hosted.

## 22. Save timings are not kept

- **What it does.** The importer times every save by its stages, but only the last 12 are held, for a page that happens
  to be open. Nothing reaches the server's log, so every Hosted time in this register is an estimate.
- **Where.** `endJob` in [hosted-performance.js](../webui/hosted-performance.js).
- **Smallest proper fix.** Have the server write each finished line to its log (one short line a save).
- **Why here.** It costs nothing by itself. Without it, slow growth shows only once something stops. **Status.** Fixed on main, 1 January 2027, on Hosted since that day, 18:17. The server
  writes each finished line once, as `[Peep timing]`; it reads nothing from the library. Only the last 12 are in a report, so more than 12 between two reports would lose the oldest.
  First evening: 2,620 lines in 5 hours.

## The third hunt, 2 January 2027

At 14fababe, on the backup copied at 17:30 (43.1 GB, 89,303 documents, 423,759 questions) and on a small library exported from it the same evening
(0610 and 0448: 0.3 GB, 438 documents, 2,607 questions, its kept tables filled by real saves). Nothing was changed in the code. Methods: the real workers with
their reads counted statement by statement; the same work on both sizes; the plans of 416 statements as they really ran; Hosted's timing lines of 2 January
(11,300 lines); and a reading of the code added since 1 January.

*Measured* is as above. A read is 64 KB from one place, and nearly every one counted here was far from the one before it: on Hosted's disk a seek, about
10 ms when the server does not hold the page. *Estimated* Hosted times are reads × 10 ms. *From the code* means read, not run.

**The same work on two sizes** (reads; rule F). Everything not listed was the same on both or nearly.

| Operation | Small | Large | Finding |
| --- | --- | --- | --- |
| First plan | 77 | 964 | 23 |
| Plan after a save, nothing changed | 19 | 127 | 23 |
| Preparing the save of one changed paper (0610_s20_qp_41) | 140 | 2,180 | 26, 27 |
| Reference pages for an exam booklet | 8 | 42,592 | 25 |
| Reports and thresholds: which subjects have them | 0 | 1,877 | 31 |
| Export: what one syllabus holds (0610, 0580) | 2 | 816 and 1,265 | 31 |
| Export choices; paper names | 4; 0 | 579; 339 | 31 |
| Review queue | 21 | 558 | 31 |
| Word search ("photosynthesis") | 76 | 828 | known ([Part F](#part-f-keeping-it-so)) |
| A scheme's points and tags for one syllabus | 1 | 378 to 411 | 31 |
| One question's tags | 19 | 240 | 31 |
| Syllabus links, summary; file subjects; saved readings | 0 | 284; 225; 153 | 31 |
| Open at the first page, next page, one question, its source | 53, 9, 13, 4 | 70, 27, 33, 42 | sound |
| Files, first page; recordings only | 2; 0 | 10; 27 | sound; [18](#18-smaller-and-later) is ended |
| Opening the paper tree; the point tree | 1; 0 | 65; 10 | sound |

## 23. A plan reads the same things again after every save

- **What it does.** Each plan opens the library with a new reader, which remembers nothing of the plan before. It then works out again what did not change:
  the safety sample (a look into each of the 164 groups), six totals, the next second readings, and the newest runs of the papers it names. When a held or
  failed update changed, it reads the whole list of them again with each one's name, path and message from three other tables. Once a minute it reads the
  count of every folder. A folder put first is searched again, through the paths of all files.
- **Where.** `planWork`, `readHeld`, `sampleOf`, `under` and the folder totals in [work.js:407](../webui/whiskers/work.js#L407); the new reader at
  [library-worker.js:660](../webui/library-worker.js#L660).
- **When.** Before every save of the importer: about 7,000 times on 2 January.
- **Cost now** (measured on the backup). 127 reads after a save that changed nothing, all of them far apart; 19 on the small library. 710 when a held or failed
  update changed: 583 for the 512 of them. 964 for a first plan. 120 more each minute for the 5,159 folders, which are also the "5,800 entries" of the budget line.
  1,012 more for one folder put first, each time the list is read again. On Hosted that is the 0.7 s seen at best (127 seeks), and the 4 to 8 s of one plan in
  ten: about one job in ten is an update held or failed. Nine readers use the same disk in busy hours, which makes each seek slower.
- **At 10×.** The sample grows with the groups, slowly. The held and failed list and the folders grow with the library: about 6,000 and 1,200 reads, a minute
  of disk for one plan (estimated).
- **Design fix, within Part A.** A plan reads rows that a save already made, and nothing else:
  the totals stand in the list's state row, which every plan reads anyway; the held and failed updates have rows of their own that hold what a person is shown,
  lie together, and are read by the page when a person looks, not by every plan; the sample has an index of its own (five rows today); a folder's total is kept
  for each parent folder and asked for one level at a time; the folder of a waiting paper stands in a column, so that a folder put first is an index range.
  Budget: 20 reads for a plan after a save, on both sizes.
- **Depends on.** Nothing; it completes step 2. **Status.** Open. Cause of "planning takes 0.7 to 8 s".

## 24. The importer's report carries every held and failed update

- **What it does.** The importer reports to the server every second or two. The report holds the whole list of held updates (file, key, path, options) and
  of failures with their messages. The server refuses a report over 1 MB. The importer's page only logs that; the server then hears nothing, and restarts
  the importer after five minutes. The new importer reads the same list and is refused again.
- **Where.** The report in [whiskers.js:168](../webui/whiskers.js#L168); the limit at [server.mjs:494](../tools/hosted/server.mjs#L494); the restart at
  [import-worker.mjs:167](../tools/hosted/import-worker.mjs#L167). The same lists go to every open tab every 3 s.
- **Cost now.** 512 entries, about 0.1 to 0.2 MB a report (estimated from the plan's answer, 376 KB with the folders). *From the code*; the refusal was not provoked.
- **Limit.** 1 MB: some 3,000 to 5,000 entries (estimated). 434 updates came to be held in two days; at 10× the limit is certain.
- **Design fix.** The report carries the counts and nothing that grows. The lists are read by the page from the rows of 23, by the tab that shows them.
- **Depends on.** 23. **Status.** Open.

## 25. An exam booklet walks every question paper for its reference pages

- **What it does.** Making a booklet asks where the periodic table and the notes for qualitative analysis of its papers are printed. The statement names
  the papers first, but the database begins at the other end: every question paper of the library, then each one's regions.
- **Where.** `referencePages` at [library-worker.js:346](../webui/library-worker.js#L346), asked by [exam-booklet.js:126](../webui/exam-booklet.js#L126).
- **When.** Each booklet with a paper that has such a page.
- **Cost now.** 42,592 reads and 2.8 GB for 12 papers (measured; 8 reads on the small library): 2.4 s where all of it is in memory, about 7 minutes on Hosted's
  disk (estimated). The budget line says so; it is not in Hosted's log yet, so no booklet of this kind was made there today. **At 10×:** 426,000 reads, over an hour.
- **Design fix.** Begin at the papers asked for: the same 12 rows in 0.01 s (measured, with the order of the joins fixed). The rule behind it belongs to
  Part F: a statement that is given a list of chosen things must begin at that list, and 33 is what would have caught this one.
- **Depends on.** Nothing. **Status.** Open. The exam builder is the first priority, so this is the most urgent of the hunt.

## 26. A slice of a new version's walk rides in a paper's save

- **What it does.** After a new version, every save of a paper also judges the next 500 rows of the work table. The slice is stopped by the clock, looked
  at after each slice, so on a slow disk one slice is the least it does. Judging a paper whose newest run is from before facts were recorded reads that run's
  whole content: all its blocks, its drawn objects and its diagnostics. 45,423 of the 65,171 documents that have been read are such (measured). The result is not
  kept, so the next version with a scope reads them again.
- **Where.** `updateWork` and `rowSlice` in [work.js:278](../webui/whiskers/work.js#L278); `contentFacts` at [run-state.js:101](../webui/whiskers/run-state.js#L101);
  0.2 s given by [library-listing.js:536](../webui/library-listing.js#L536).
- **Cost now.** Preparing the save of one paper: 2,180 reads on the backup, 1,680 of them this slice, against 140 on the small library (measured). On Hosted
  (timing lines, 2,098 changed papers): median 748 reads a paper, nine in ten under 977, 116 over the budget of 1,500, the most 5,609; the work table's part is
  138 at the median and up to 600. A whole walk reads about 130,000 to 150,000 times while such runs last, 25 minutes of disk spread over the saves (calculated).
- **At 10×.** The old runs go as papers are read again, and a library of new runs does not pay this. The slice limited by the clock stays.
- **Design fix.** Slices are limited by reads, which the reader already counts: a slice ends at its budget, whatever the disk. What is worked out from a run's
  content is stored on its row the first time (rule 1), so no run's content is read twice.
- **Depends on.** Nothing. **Status.** Open. Cause of "some one-paper saves pass 1,500 reads", with 27.

## 27. A repair meant for once runs at every paper save

- **What it does.** Every save of a paper looks through all Cambridge identities for IB papers once filed as Cambridge, and corrects them. It does so whether or not any is left.
- **Where.** `repairIbIdentities` at [private-append.js:138](../webui/whiskers/private-append.js#L138).
- **Cost now.** 168 reads in each save, 2 on the small library (measured). **At 10×:** about 1,700 in each save.
- **Design fix.** Rule 5: a repair of old data goes through the library once, in slices, and the list's state says it is done. Other repairs in the same
  file that run at each save should be looked at with it.
- **Depends on.** Nothing. **Status.** Open.

## 28. The record of saves reaches back 18 hours, and the backup is 24 old

- **What it does.** `listing_save` keeps the last 10,000 saves. A reader further behind is told "not known" and takes the long way.
- **Cost now** (measured). The backup of 1 January ended at save 1,580. The backup of 2 January, 24 hours later, holds saves 4,742 to 14,741: 13,161 saves in
  a day, so the record reached back about 18 hours. For the last six hours before each backup the scheme of work is read from the library itself
  ([scheme-from-backup.mjs:37](../tools/hosted/scheme-from-backup.mjs#L37)): minutes of seeking where the backup takes seconds ([20](#20-a-large-syllabus-walks-every-sections-table)).
  A tab left open overnight asks for its Statistics facts and trees whole again. The table itself is small: 0.9 MB for 10,000 rows, 87 bytes a row.
- **At 10×.** More readers and workers mean more saves a day, and a shorter reach.
- **Design fix.** Rule 3 says every reader catches up, so the record must reach the slowest reader that is meant to: keep it back to the oldest backup that is kept
  (three days: about 40,000 rows, 4 MB), trimmed by the backup and not by a count. A reader further behind than that starts slices, as rule 5 says.
- **Depends on.** Nothing. **Status.** Open.

## 29. Putting waiting papers in order grows with the square

- **What it does.** When a rate of change crosses a step, the waiting papers are put in order again, 500 at a time. Each slice looks through the index of all
  waiting papers and sorts it to find its 500. A crossing meanwhile starts it again, and while it runs the search for second readings does not go on: in the
  backup the order stood at document 12,891 of 89,000, marked to start again, and that search at 0.
- **Where.** `orderSlice` at [work.js:243](../webui/whiskers/work.js#L243); the turns at [work.js:299](../webui/whiskers/work.js#L299).
- **Cost now.** 59,932 waiting papers: 120 slices of about 1 MB each; not noticeable (measured: under 0.01 s a slice on the SSD).
  **At 10×:** 1,200 slices of 12 MB, about 230,000 reads for one pass (calculated).
- **Design fix.** Walk the waiting rows in the order of the table itself, which needs no sorting, and let ordering and the search for second readings take turns.
- **Depends on.** Nothing. **Status.** Open; can wait.

## 30. The rates of change keep a count for every set of version steps

- **What it does.** `library_count` counts re-read and changed papers under a key that spells out every version step ("glyphs 42>48, page_text 47>50, …"), about
  400 characters. Each new version makes new keys, and none is ever removed.
- **Cost now.** 9,822 rows and 3.9 MB after two days; 3,122 of them count one paper (measured). They are looked up by key, so reading costs nothing.
  **Growth:** with versions, not with the library: at this pace about 0.7 GB a year (estimated).
- **Design fix.** A short name for a set of steps, kept once in `reading_group`, and the counts of a set removed when no document is judged by it any more.
- **The other new tables are sound** (measured): `document_work` 70,177 rows, 21 MB of facts; `document_place` 90,425; `reading_group` 164; `reading_same` 8,671, one
  for each unchanged reading, which the shortening of old runs (9) would also trim; the other kinds of `library_count` grow with papers and syllabus years
  and are read by their own syllabus, except those in 23 and 31.
- **Status.** Open; can wait.

## 31. What step 4 left growing

Step 4 and 4b were to end these. Each still reads more on the large library (measured, both sizes above). All stay inside their budget of 15,000 reads for
"what was chosen", so no line is logged, though most choose nothing.

| What | Where | Small → large | Why | Design fix (Part B) |
| --- | --- | --- | --- | --- |
| Opening Examiner reports or Grade thresholds | `seriesSubjects`, [library-worker.js:608](../webui/library-worker.js#L608) | 0 → 1,877 reads, about 19 s of disk | walks every document in steps of 4,000, weekly for each browser (from the code); keeps an entry for every report in the browser, against rule 4 | `document_place` has these by kind: read the totals, and a syllabus when it is opened |
| Export, one syllabus chosen | `exportSummary`, [library-export.js](../webui/library-export.js) | 2 → 816 and 1,265 | counts its questions by walking the index of all questions | the kept count of each paper (`library_count`, kind `paper`) |
| Export choices | `exportChoices` | 4 → 579 | reads all 19,686 coverage totals | totals by syllabus, kept |
| Paper names | `paperNames` | 0 → 339 | all components of all syllabuses | read for the syllabus shown |
| Review queue | `reviewQueue` | 21 → 558 | every paper entry, then the candidates | a kept count and rows by page |
| A scheme's points and tags; one question's tags | `topicTags`, `questionTags` | 1 → about 400; 19 → 240 | every edition and every "outside the syllabus" record is looked through; `derivation_run` has no index but its ID (3,397 rows) | index by purpose, or marks stored by question ([18](#18-smaller-and-later)) |
| Syllabus links, summary | `syllabusLinkSummary` | 0 → 284 | every link | counts kept by edition |

*From the code, not run:* a search by name in the Catalogue and in Files looks through every file name ([document-places.js:169](../webui/document-places.js#L169),
[question-catalogue.js:101](../webui/question-catalogue.js#L101)); with a kind chosen and a rare word it fetches every document of that kind, against a limit of 2.5 s.
One verdict on a link between syllabus points starts the points tree's counts again for every paper ([tree-counts.js:104](../webui/tree-counts.js#L104)); it goes in
slices and the old counts stay shown, so it is work and not a wait.

**Status.** Open; none is urgent today. They are the rest of step 4, to be done before step 6 builds on it.

## 32. Checked in the third hunt and found sound

- **New since 1 January:** collections, exam coverage and packages, comparing questions, comparing a held update, the research part of Statistics (no reads of
  its own; deep reading stops at 20,000 questions), subject reports (one report; one syllabus, 50 years at most), the recordings check (sized by the files
  waiting), the monitor, the plan view. *From the code.*
- **`same-output.js`, `reading-same.js`:** one run, by its ID. **Keeping the places and the trees' counts in a save:** 99 and 5 reads (measured).
- **The reader after a save** (8 reads), **the importer's opening** (11), **pages and questions**: the same on both sizes (measured).

## 33. Nobody checks the statements

- **What it does.** Of 966 statements found in the code, 298 are put together while running and cannot be read from the source (260 at the second hunt). 25 and 27
  were among them or looked harmless: both use an index for every step and still walk the library.
- **What the third hunt did instead.** It kept every statement the workers really ran (416 of them, through 70 operations and one save) and asked the database for
  the plan of each with the newest backup's sizes. That, with the reads counted, found 25, 27 and the export's count in 31. Statements of merging, exporting,
  importing a syllabus, reviewing tags, corrections and refiling did not run.
- **Design fix, Part F.** The check belongs where the statements run: in development and in the two-sizes run, the reader notes each new statement once with
  its plan, and one that walks a large table, or reads more on the large library than on the small, is reported like a budget line. Then a new statement is
  checked by being used, and nobody has to hunt.
- **Status.** Open. The scripts of this hunt (`ops3.mjs`, `plans3.mjs`, `plan3.mjs`, `save3.mjs` in `/home/node/peep-growth-check`) do it by hand until then.

## What I checked and found sound

- **First page, one question, one syllabus.** The first page is 62 reads; the total comes from a stored count.
- **One save.** Preparing a re-read paper takes about 430 to 580 reads, and a small source such as an insert 54 to 227 (measured in the second hunt, three papers). Reading back one saved paper takes 97 to 127 reads. Keeping the list current takes 112 to 175 reads and
  under 0.1 MB. Changes since the last 60 saves take 0.09 s. None of it grows with the library.
- **Saving on Hosted.** Only changed pages are sent and written
  ([sqlite-writer.c](../tools/hosted/sqlite-writer.c)).
- **Word search of three letters or more**, with its exact total: 10 to 281 reads, even for "the" with
  263,750 matches. It has room before its 1.5 s limit.
- **Planning after a save**: 111 reads and 0.2 s, nearly all to read the 744 failed updates. The importer's first plan: 1,039 reads.
- **The new exam code** (parallel papers, duplicates, checks before printing) compares only the questions offered for the exam.
- **Tag choices, names, export dialog, directories and the series list**: 20 to 960 reads each. They grow, slowly.
- **Exams and the scheme of work on Hosted** read only their own papers and syllabuses.
- **Reports, thresholds and difficulty** read what is new, or one syllabus.
- **Syllabus directory** (68 reads) and **file subjects** (214 reads).
- **Activity and the importer's report**: every list in it has a fixed length, *except* the held and failed updates, found in the third hunt ([24](#24-the-importers-report-carries-every-held-and-failed-update)).
- **Walking `import/`** grows with the files waiting, and slows itself down above 1,000.
- **Whole-file check** (`soundDatabase` in reconciliation.js) has no caller. The whole-table copies in
  `private-append.js` run only for old schemas.
- **Peep Shared's server, launch and update scripts, regression runner, listening files, set-aside
  files**: bounded, or sized by their own work. The import log (6.6 MB) is shortened only at start; harmless.

## What I did not check

- **Hosted's real times.** I did not open the live library. Hosted times in the findings are estimated unless marked measured; real ones are [above](#where-it-stands-2-january-2027-1750). Seen from
  outside during the second hunt: its disk was busy for 72 to 91 of every 100 seconds while recordings were heard and imported.
- Whether the importer opened after the 10:33 update of 1 January, and why the list is not tidied (3).
- The cause of the three silence restarts.
- Real timings of an export, a merge, `coverage` and searches of one or two letters. How much the server
  keeps in memory between reads.
- The debugger's internals, `report-trends.js`, `threshold-stats.js` and `statistics-demand.js` line by line.
- 298 statements (260 at the second hunt) put together while running, which the query-plan check cannot read. The third hunt planned 416 statements as they
  really ran instead ([33](#33-nobody-checks-the-statements)); those of merging, exporting, importing a syllabus, reviewing tags, corrections and refiling did not run and are still unchecked.
- Saves of unchanged papers on Hosted: their first step (`setup`) rose from 1.3 s at noon on 2 January to 8 s at 17:00. Up to 5 s of it is the wait for the readers
  to fall quiet; the log does not split the rest for these saves.
- From the third hunt: the longest plan (104 s); whether Hosted has a folder put first (it doubles a plan, [23](#23-a-plan-reads-the-same-things-again-after-every-save)); how many rows `document_place` rereads for documents
  without a placement; `joinWaitingSchemes` for each new question paper ([scheme-links.js:123](../webui/whiskers/scheme-links.js#L123)), a likely part of the 1,693 reads of one new paper.
- `build-listener.sh`, `build-writer.sh`, `desktop-launch.sh` and `tools/serve.mjs`.

## Order

The single fixes of 1 January are done: 1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 19, 20 and 22. What remains is not fixed one by one:
see [Order of work](#order-of-work) in the plan. **9** is approved and written, and waits for the owner's word.

From the third hunt, most urgent first: **25** (an exam booklet, in the exam builder), **23** with **24** (every plan; the hard limit), **26** and **27** (every changed
paper), **28** (every day). They are faults in steps already built, so they come before step 5. 29 to 33 can wait for their place in the plan.
