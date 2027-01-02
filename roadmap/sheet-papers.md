# Papers whose questions are on A3 sheets

Status (2 January 2027): design agreed with the owner; not built. Branch `sheet-papers`.

## The papers

Design & Technology Graphic Products papers. The question-paper PDF is only a cover. The
questions are printed on A3 answer sheets, published as the insert (`_in_`).

- 0445 Paper 5 and 0979, 2020–2025 (41 files). They fail as "This file holds only the cover…"
  (`unreadableReason`, `webui/whiskers/choice-layout.js`).
- 0445 Paper 2, 2008–2019, and 0979 s19 Paper 2 (34 files). The older cover says "an A3 cover
  booklet and 2 inserted A3 sheets", and these fail as "No written questions found."
- Most inserts are already in the library as `resource` documents. 0979_s19_in_22 is missing.
- Their mark schemes wait in `import/` for good, because the paper never saves
  (`runSchemeJob`, `webui/intake.js`).

The importer's failures are listed in `~/.config/peep-hosted/import-checked.jsonl`.

## What the sheets hold

Landscape A3 pages (1191 × 842 pt) with two or three columns, and drawing space between the
parts. "Section A" and "Section B" headings. The questions are A1–A3 (answer all) and B4 or
B5 (answer one), with the label at x ≈ 43 and its text on the same line. Parts are (a), (i),
with a mark `[n]` after each. The total is 50, as the cover states. The sheets also print
the paper code and session at the top.

A scratchpad test joined the cover and the insert into one PDF and ran `reconstruct`. The
engine read one question "1" with parts (a)–(c) and no marks on any part. The insert alone
fails with "no cover". The written reader does not yet open questions labelled A1/B4 on the
Cambridge route: `letteredQuestions` is IB-only and expects the A4 margin (48–53 pt).

## Decisions (owner, 2 January)

- **A3 stays A3:** the exam builder prints sheet pages at their own size (a named `@page`)
  instead of the exam's page size.
- **Marks:** read the marks printed on each part. The paper must total the cover's 50 with
  Section B read as a choice. Otherwise hold it for review, never invent marks.
- **All such papers:** the rule is triggered by the cover saying the questions or answers are
  on inserted or pre-printed sheets, never by a syllabus code.

## Who builds what

- **Engine session** (branch `sheet-papers`, this worktree): steps 1–4 and **step 6
  (re-reads)**. Step 6 follows once the reading of step 2 works.
- **Host session** (its own branch from main, e.g. `sheet-papers-host`): step 5 (the
  importer's wait state) and step 7 (A3 printing). It shares one cover predicate with the
  engine's cover rule and says where the engine branch should use it.

## Design

The cover file stays the paper's original (`question_paper`), and the insert stays a
`resource`. The paper is read from the cover's pages followed by the sheets' pages (a joined
evidence document in `whiskers/document.js`). Regions on sheet pages point at the insert's own
document (`source_region.document_id`). The viewers already accept that: blocks carry
`{document, page, box}` and `question-renderer.js` looks the document up. The insert needs a
`paper_document` row, so that `readBank` returns it with the paper's documents.

Places to change:

1. `whiskers/document.js`: join two evidence documents, with the page origin of each page.
2. `whiskers/kernel.js` and `written-layout.js`: sheet papers (a cover rule, in
   `choice-layout.js`). Lettered questions under "Section A/B" at the sheet margin, reading
   order across landscape columns, Section B as a choice, and the marks as printed. Bump
   `written_layout` and give it a narrow scope in `scopes.js` (the cover rule, or
   `syllabus` 0445/0979 as data, not code). Add an entry to the error register.
3. `whiskers/records.js`: stage the insert's `document`, `document_page` rows and
   `paper_document` link, and map sheet pages to it.
4. `whiskers/private-append.js`: reuse the existing insert document and file by hash; add its
   pages if missing. `reconciliation.js`: allow the second `paper_document` row on re-reads
   (line ~466 expects one).
5. `intake.js`: a sheet paper whose insert is not saved yet waits ("Waiting for its question
   sheets"), like a mark scheme. It is not a failure, and it is tried again after material
   saves.
6. `whiskers/maintenance.js` and the extraction worker: re-reads load the insert too. The
   insert's hash is part of the input signature.
7. `exam-booklet.js` and `exam-preview.js`: A3 leaves for sheet pages.

Alternative considered: make the insert the paper's original and keep the cover as a second
original. It puts every region on one document, but it turns existing `resource` rows into
question papers, and `revisionTarget` refuses competing originals. Rejected.

## Checks

Use the CLI on scratch copies first, then the E7 smoke set limited to these papers. The owner
then checks two or three in the browser: the question view, and an A3 sheet in the exam
builder.
