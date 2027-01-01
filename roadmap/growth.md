# What grows with the library

[Thread index](../ROADMAP.md#1-library-and-operations) · [Library and operations](library.md)

A register of the places whose cost grows with the whole library instead of with
the work being done, most urgent first. Written 1 January 2027 from the code at
105da35. Nothing here is fixed by this file: change a finding's **Status** when it is.

**How to read the figures**

- *Measured*: run on the backup of 31 December, 16:21 (39 GB, 419,178 questions,
  85,792 documents), on the SSD. *Calculated*: worked out from a measured size and a
  known limit. *Estimated*: a judgement, mostly disk time on Hosted.
- A *read* is one separate request to the file. On Hosted's 5,400 rpm disk most cost
  a seek, taken here as 10 ms. **SSD times are not Hosted times**: 10,000 scattered reads are
  about 100 seconds there, unless the server already holds those pages in memory.
- *10×* is about 4 million questions and 400 GB.
- Library size: 14 GB on 26 December, 39 GB on 31 December, 41 GB on 1 January. In
  the last days it grew by about 1 to 2 GB a day.

| | Finding | Hard limit | Reached at |
| --- | --- | --- | --- |
| [1](#1-the-importer-loads-the-whole-list-at-every-start) | Importer loads the whole list at every start | 4 GB of page memory | reached on 1 January; fixed, on Hosted |
| [2](#2-hosted-export-copies-the-whole-database) | Hosted export copies the whole database | free space on the system SSD | fixed, on Hosted |
| [3](#3-the-stored-list-is-one-value) | The stored list is one value | 537 million characters | fixed on main |
| [4](#4-every-save-plans-and-sends-the-whole-waiting-list) | Every save sends the whole waiting list | one message of about 1 GB | fixed on main |
| [5](#5-the-importer-collects-questions-again-after-dropping-them) | Importer collects questions again after dropping them | 4 GB of page memory | fixed, on Hosted |
| [6](#6-an-open-tab-rereads-both-trees-after-saves) | An open tab rereads both trees after saves | 15 s, 32 MB | fixed on main; a first read stays whole |
| [7](#7-filters-statistics-and-the-review-queue-read-every-question) | Filters, Statistics and the review queue read every question | 55 s on the server, 120 s read lease | probably now, on Hosted; fixed on main |
| [8](#8-three-clicks-still-load-the-whole-library-into-a-tab) | Three clicks load the whole library into a tab | 4 GB of page memory | fixed, on Hosted |
| [9](#9-old-runs-are-never-trimmed-and-the-list-carries-them) | Old runs are never trimmed | none of its own; feeds 1 and 3 | – |
| [10](#10-work-repeated-at-every-importer-start) | Work repeated at every importer start | none; time | fixed on main |
| [11](#11-the-daily-backup-copies-and-checks-everything) to [18](#18-smaller-and-later) | Backup, merge and smaller ones | see each | 3× and later |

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
  - its planning list still holds every paper: 39 MB for 68,965, so about 390 MB at 10×;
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
- **Status.** Fixed on main on 1 January 2027, not yet on Hosted ([design](list-in-pieces.md), step 2). The list
  lies in 326 pieces of 2.3 MB at most. A save writes only to the pieces it touches, and nothing
  tidies the whole. On the backup, a full open took 22 s instead of 36. Hosted changes over during its first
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
- **Status.** Fixed on main, 1 January 2027; needs a Hosted update. The worker sends the next 200 documents, the counts,
  and what Activity shows (`planUpdates`): 0.6 MB instead of 97 MB. Planning after a save takes 0.4 s instead of about 1.3 s
  (measured), with the same order, counts, held updates and failures as before on the backup. What remains: the 0.4 s still goes
  through every waiting document, so about 4 s at 10×; the folder list for priorities (0.2 MB) is sent each time.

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
- **Depends on.** Nothing. **Status.** Fixed on main, 1 January 2027; not yet on Hosted. An open tab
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
- **Status.** Fixed on main, 1 January 2027; not yet on Hosted. The review queue comes some 50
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
  run records are provenance. **Status.** Open; [design](list-in-pieces.md) proposed, awaiting your approval.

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
- **Depends on.** Nothing. **Status.** Fixed on main on 1 January 2027, not yet on Hosted.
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
  integrity check, each day. Seven copies are kept, eight while one is made.
- **Where.** [backup.mjs:90](../tools/hosted/backup.mjs#L90) and [:120](../tools/hosted/backup.mjs#L120).
- **Cost now.** 11.3 minutes to copy and 5.8 to check (measured). Eight copies at today's
  size are about 330 GB. **At 10×:** about 2 hours plus 1 hour, and 3.3 TB.
- **Limit.** The 1.8 TB backup drive has 1.2 TB free. It fills at a library of about 150 GB, 3 to 4 times today (calculated).
  A restart during the copy loses all of it.
- **You would notice.** Slower saves during the copy; later, "no room" and no new backups.
- **Smallest proper fix.** Keep two or three full copies and fewer older ones. Later, store only
  the pages that changed since the last copy.
- **Depends on.** Your choice of how far back you want to go. **Status.** Open; sound for now.
  [Plan](daily-backup.md): keep three copies now, and store only what changed from 100 GB on.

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
  for the batches. **Depends on.** 11. **Status.** Open.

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
  **Status.** Open.

## 15. The second reading of maths searches every diagnosis

- **What it does.** To find papers for a second reading, it searches the full diagnostics text of every latest run.
- **Where.** `opinionScan` at [maintenance.js:393](../webui/whiskers/maintenance.js#L393).
- **When.** At plans made while no update is waiting. With 62,708 waiting, it rarely runs now;
  it will start once the queue is empty.
- **Cost now.** 4.6 s, 36,083 reads, 2.8 GB (measured), about 6 minutes on Hosted (estimated). **At 10×:** an hour.
- **You would notice.** A disk that is busiest exactly when all work is done.
- **Smallest proper fix.** Record at saving whether a run has maths to reread, with an index on it.
- **Depends on.** A schema change, or a mark in the stored list. **Status.** Open.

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
- **Depends on.** A schema change, and one long save to build them. **Status.** Open.

## 17. Web copies the whole file at each save

- **What it does.** In Web (not Hosted) the browser rewrites the database file for each save.
- **Where.** `writeLibrary` at [library-storage.js:282](../webui/library-storage.js#L282).
- **Cost now.** 16.5 s for a 4.6 GB library on an SSD (recorded 24 December under L2). A 41 GB library
  would take minutes per save. **At 10×:** unusable.
- **You would notice.** Only if a library this size is opened in Web.
- **Smallest proper fix.** Group saves, as [L4](library.md#l4-web-publication) plans.
- **Depends on.** The browser's file access. **Status.** Recorded in L4; open.

## 18. Smaller and later

Each grows with the library but is cheap today or rarely run.

| What | Where | Now → 10× | Smallest fix |
| --- | --- | --- | --- |
| Files list: **Recording** and **Source PDF** walk documents until they find a page | [question-catalogue.js:59](../webui/question-catalogue.js#L59) | 3,255 and 1,734 reads (measured), against a 2.5 s limit: may already time out on Hosted | index on the kind of file |
| Weekly backup of originals looks at every file, and starts over if stopped | [originals-worker.mjs:50](../tools/hosted/originals-worker.mjs#L50) | 52 minutes for 71,005 new files (recorded) → about 9 hours | continue from the last file |
| Scheme of work reads every addition since the last backup | [scheme-from-backup.mjs](../tools/hosted/scheme-from-backup.mjs) | now only the IDs each save changed, at most 10,000 saves | done with 3 |
| Searches of one or two letters read all stored wording | `searchClause`, [question-search.js:162](../webui/question-search.js#L162) | not timed | ask for three letters |
| "Outside the syllabus" marks: every tag file is searched at each opened question | `outsideMarks`, [syllabus-tags.js:159](../webui/syllabus-tags.js#L159) | 123 reads the first time, then none (measured); grows with tag files | index, or marks stored by question |
| Export dialog counts all questions | [library-export.js:55](../webui/library-export.js#L55) | 767 reads (measured) → 7,700 | use the tree's counts |
| `tools/whiskers.mjs coverage` holds every figure question's run in memory | [whiskers.mjs](../tools/whiskers.mjs) | by hand only; not timed | handle one document at a time |
| Hosted restarts an importer silent for 5 minutes, whatever it is doing | [import-worker.mjs:166](../tools/hosted/import-worker.mjs#L166) | a slow start (1, 10) could be stopped and repeated for ever | report progress while opening |

## What I checked and found sound

- **First page, one question, one syllabus.** The first page is 62 reads; the total comes from a stored count.
- **One save.** Reading back one saved paper takes 97 to 127 reads. Keeping the list current takes 112 to 175 reads and
  under 0.1 MB. Changes since the last 60 saves take 0.09 s. None of it grows with the library.
- **Saving on Hosted.** Only changed pages are sent and written
  ([sqlite-writer.c](../tools/hosted/sqlite-writer.c)).
- **Word search of three letters or more**, with its exact total: 10 to 281 reads, even for "the" with
  263,750 matches. It has room before its 1.5 s limit.
- **Choosing what changed after a save** (`assess`): 16 reads. Only sending the result is wrong (4).
- **Exams and the scheme of work on Hosted** read only their own papers and syllabuses.
- **Reports, thresholds and difficulty** read what is new, or one syllabus.
- **Syllabus directory** (68 reads) and **file subjects** (214 reads).
- **Activity and the importer's report**: every list in it has a fixed length.
- **Walking `import/`** grows with the files waiting, and slows itself down above 1,000.
- **Whole-file check** (`soundDatabase` in reconciliation.js) has no caller. The whole-table copies in
  `private-append.js` run only for old schemas.
- **Peep Shared's server, launch and update scripts, regression runner, listening files, set-aside
  files**: bounded, or sized by their own work. The import log (6.6 MB) is shortened only at start; harmless.

## What I did not check

- **Hosted's real times.** I did not open the live library. Every Hosted time here is estimated.
- Whether the importer opened after the 10:33 update of 1 January, and why the list is not tidied (3).
- The cause of the three silence restarts.
- Real timings of an export, a merge, `coverage` and searches of one or two letters. How much the server
  keeps in memory between reads.
- The debugger's internals, `report-trends.js`, `threshold-stats.js` and `statistics-demand.js` line by line.
- The exam-builder changes not yet committed in the main checkout.
- `build-listener.sh`, `build-writer.sh`, `desktop-launch.sh` and `tools/serve.mjs`.

## Order I would fix them in

1. **12, 8 and 2**: done on 1 January.
2. **1, 5 and 4**: done on 1 January.
3. **6**, and the review queue and slow reads of **7**: done on 1 January.
4. **3**: done on 1 January. **9** is not decided ([design](list-in-pieces.md), part B).
5. **10**: done on 1 January.
6. **11 and 13** before the library reaches 100 GB. The rest when touched.

## Proposed rule for AGENTS.md (not added)

> - Cost follows the work, not the library. Opening, saving, planning and refreshing may
>   read, send, keep or write only what the action concerns. Anything that covers the whole library is counted
>   in SQL, paged, or kept and updated by what changed. Store no value, and send no message, that grows
>   with the library. No exception for the importer, a viewer or a fallback after a timeout.
>   Before merging such a path, count its reads on the newest backup and state the
>   cost at ten times the size. Record what is left in roadmap/growth.md.
