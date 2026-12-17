> **Python-era document.** Peep's only engine is now Whiskers in `webui/whiskers/` (registry: `webui/whiskers/versions.js`). Python file names and workflows below refer to the `python-final` tag. Where this conflicts with [AGENTS.md](../AGENTS.md) or the JS code, those win.

Cambridge source identification and catalogue ingestion
=====================================================

The December 2026 investigation used the actual local PDFs under
`import/Computer Science (0478)` and `import/0654`, including every available ZIP.
Source PDFs, private manifests, corpus evidence and generated banks remain in
ignored local directories. No new content extractor was added.

**Confirmed causes and corrections**

| Failure | Evidence in the actual sources | Correction |
| --- | --- | --- |
| Grade thresholds | `0478_s15_gt.pdf` prints `Syllabus 0478`; later covers also print `(0478)`. The old parser either missed the syllabus or returned a string instead of the list used by filename metadata. | Parse explicit syllabus labels consistently as lists. |
| Pre-release material | Old covers contain both `PRE-RELEASE MATERIAL` and the generic instruction heading used to recognise question papers. Later covers lack that generic heading. Filenames use both `pre` and `pm`. | Recognise resource headings before generic instructions; normalise filename aliases. |
| Specimens | `0478_y15_sm_1.pdf` prints copyright 2012 and examination applicability from 2015. Other specimens likewise have different copyright and examination years. | Support `y`, `sp`, `sm`, `spm` and descriptive publisher names. Read the explicit applicability year; retain a specimen flag and catalogue without extraction. |
| Alternative filenames | `0478_m18_1_2_qp.pdf`, `0478_m18_2_2_ms.pdf` and series-level `0_0_er` names have the role after the component. | Support both token orders; `0_0` means no component for series resources. |
| Misplaced report | The cover of `0470_m18_0_0_er.pdf` says History, 0470, March 2018. | Identify it as a 0470 examiner report. Folder names never supply or replace printed identity. |
| ZIP resources | All ten archives contain two PDFs, but member naming varies. November 2022 uses names such as `0478_21_PRE_2022.pdf` and `0478_21_W22_PM_NOTICE.pdf`. | Expand containers through shared bounded ingestion; inspect each member independently. |
| Notices | The notices mention pre-release material in their titles and prose; actual materials have a pre-release heading. Mark schemes can themselves contain a later important-notice heading. | Use the first specific resource heading, rather than any mention of a document type. Conflicting filename claims still fail validation. |
| Science cover variations | A scheme prints `0654 / 23`; specimens print `SPECIMEN CONFIDENTIAL INSTRUCTIONS`. | Permit whitespace around printed code separators and recognise the qualified resource heading. |

Recognition and metadata validation are separate results. A known category with
conflicting or incomplete metadata stays known, with explicit validation issues;
it receives no verified paper/series link or extraction route. Printed dates must
be examination dates, not arbitrary copyright years. All explicit recognised
filename claims must agree with printed evidence. Publisher download IDs are
never treated as syllabus codes. Unknown conventional filename tails require
review, including combined-component names. A fully printed identity can establish
a document whose filename makes no conflicting structured claims.

**Counts for the available Computer Science folder**

These counts include occurrences, before SHA-256 deduplication. Specimen papers
remain question papers or mark schemes, with a separate specimen flag.

| Classification | Before | After, standalone files | ZIP members added |
| --- | ---: | ---: | ---: |
| Question paper | 159 | 171 | 0 |
| Mark scheme | 161 | 173 | 0 |
| Examiner report | 24 | 29 | 0 |
| Grade threshold | 0 | 32 | 0 |
| Pre-release material | 0 | 46 | 10 |
| Administrative notice | 0 | 0 | 10 |
| Unidentified PDF | 107 | 0 | 0 |
| ZIP container | 10 unsupported | 10 expanded and retained | — |
| Total | 461 | 461 | 20 |

All 451 standalone PDFs and all 20 member PDFs have verified metadata after the
corrections. This is identification verification, not successful content
extraction. No previously verified source regressed.

There are 35 exact duplicate pairs: five specimen pairs under conventional and
descriptive names, and 30 copied 2025 files under `2017/2025/`. Byte hashes confirm
the duplicates; paper identity alone does not declare files duplicates. After
expansion and content deduplication, the native test bank contains 446 documents:
157 question papers, 157 schemes, 28 reports, 29 thresholds, 55 pre-release
materials, 10 notices and 10 archives. It records all 481 source occurrences and
20 archive memberships, with zero extraction runs and no foreign-key failures.

The reported 422/311 figures reconcile arithmetically: 147 papers + 141 schemes +
23 reports = 311 default selections; the excluded 101 unknown PDFs and 10 ZIPs
account for the other 111 rows. The five unknown duplicates are already inside
the 101, not five further exclusions. The old UI default selected only recognised
documents without issues. Unknown readable sources could be selected manually;
ZIPs were filtered out before inspection. There was no 311-file import limit.

The available folder is larger than that earlier report: 461 files, or 431 after
excluding the obvious nested 2025 copy. Its earlier classifier found 344 recognised
occurrences, or 317 distinct default-selected contents after deduplication. The
earlier 422-file selection manifest/browser bank state is unavailable, so the
remaining nine-file difference cannot be assigned to particular files. The
review now explicitly reports listed, selected, duplicate/blocked and review
counts; selected totals count distinct contents, including attached schemes.

**Science regression corpus**

`import/0654` contains 1,464 PDFs and 80 non-PDF files (desktop metadata).

| PDF classification | Before | After |
| --- | ---: | ---: |
| Question paper | 577 | 636 |
| Mark scheme | 554 | 613 |
| Examiner report | 30 | 34 |
| Confidential instructions | 41 | 101 |
| Grade threshold | 0 | 44 |
| Erratum | 1 | 1 |
| Administrative notice | 0 | 1 |
| Syllabus | 0 | 11 |
| Unidentified | 261 | 23 |

Verified PDFs increase from 1,203 to 1,396. All previously verified identities
remain verified. Of the remaining 68 PDFs, 45 have recognised categories with
unverified metadata and 23 have unidentified categories. Recognition alone does
not make these eligible for extraction.

Remaining cases include image-only 2002 schemes (only the distributor watermark
is extractable as text), reports without an explicit resource heading, shared
0653/0654 covers, combined component/variant documents, and syllabus front covers
without sufficient printed identity. In particular `0654_s09_qp_3.pdf` has a
distribution diagram first and two question-paper variants later; treating the
first visible code or resource label as a complete single-paper identity would
be incorrect. These remain available as sources for review. No OCR, combined-paper
splitting, syllabus extraction or validation bypass was introduced.

**Shared architecture and persistence**

`importers/cambridge/identification.py` owns all filename and printed-cover rules.
The historical Cambridge functions re-export it. `importers/catalogue.py` owns
source inspection and ZIP expansion. The browser API re-exports the same
inspection/expansion functions, and the native MCQ scanner uses that inspection
before applying its own extractor scope. There was already a shared metadata
parser; the native scanner's earlier filename prefilter and the browser's file
type/default-selection gates were adapter differences, not separate classifiers.
Neither adapter now maintains a competing classification algorithm.

The API exposes category, validation issues, raw printed metadata, filename
claims, verified identities, extraction capability and not-attempted extraction
state separately. A candidate route selects an engine; the engine must still
pass its existing stage checks and produce a published result. Metadata revision
is 2 and classification revision is 3. Dependency invalidation follows the
existing graph. Source-only catalogue entries create no extraction runs and do
not acquire fabricated extraction provenance.

SQLite adds resource categories, `document_occurrence` for names/paths/container
membership and `document_identity` for validated relationships independent of
extracted papers or guessed syllabus editions. The explicit native migration
preserves IDs, references, metadata, custom indexes/triggers and unknown historic
provenance transactionally; unknown custom document columns are refused.
Browser documents retain the equivalent occurrences and identification evidence.
Publication merges occurrences by digest, including a subsequent loose copy,
without replacing original names or old evidence. A selected member publishes
its original container as a dependency. Portable manifests retain the same
provenance. The SQLite reader includes non-PDF documents and their relationships.

ZIP limits are 64 MiB input, 256 entries, 32 MiB per member, 128 MiB expanded
total, 200:1 compression ratio and 16 path components. Expansion rejects absolute,
traversal, Windows special/device paths, control characters, links/special files,
encrypted members, unsupported compression, duplicate/case-colliding paths and
CRC/size failures. Stored and deflated ZIPs are supported. Validation completes
before results are exposed; paths are never used as extraction destinations.
Nested ZIPs are catalogued intact without recursive expansion. Rejected
containers remain available for reference with a visible rejection reason.
Non-PDF resources receive a MIME type from built-in mappings, independent of
Windows registry overrides, and no unsupported extraction is attempted.

**Reproduction and evidence**

Run the Python suite with `python -B -m unittest discover -s tests`. The original
synthetic fixtures exercise positive and conflicting metadata, both filename
orders, specimens, resource headings, ZIP safety, transaction rollback, schema
migration and both loose/archive duplicate orders.

`tools/test_browser_parity.py` compares actual Python/Pyodide results and browser
review/publication, persistence, duplicate occurrences, cancellation and failure
recovery. Optional `--corpus <folder>` arguments compare every private local file
and every ZIP member against the native result; PDFs stay on the local computer
and are not served or submitted over HTTP. `tools/build_browser.py` generates
the distribution from canonical sources.

The saved browser reports record a pass for 461 distinct Computer Science paths
and 1,544 distinct science paths, including the final 44 science comparisons
after the 1,500-file progress line. Every comparison agreed with native source
inspection. The 68 science PDFs listed above are identification exceptions shared
by both runtimes. The completed private-corpus audits were reused for final review.

The identification branch ran 66 Python tests with 3 skipped and exercised
browser publication and recovery with synthetic fixtures. The final native ZIP
fix retains a container with a malformed DEFLATE stream and records the error.
A focused regression covers that case. The library consolidation verifies
publication and migrations separately with synthetic fixtures. [Library verification](library.md)

`tools/audit_identification.py <corpus> --output <local-json>` records per-file
hashes, cover text, filename/printed metadata, classifications and duplicates.
`tools/catalogue_sources.py <sources> --database <bank> --library <repository>`
performs native catalogue ingestion and schema migration without content
extraction or intake deletion. Use local/generated destinations for corpus work.
The investigation's before/after JSON evidence is under
`generated/identification/`; browser evidence is under `generated/browser-parity/`.
