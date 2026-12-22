# Supporting materials and intake

[Thread index and model choices](../ROADMAP.md#2-supporting-materials-and-intake) ·
[Identity and publication](../schema/library.md) · [Schema](../schema/question_bank.sql)

**Goal:** opening a question should reveal the exact resources a candidate
needed, distinct from teacher-only material and later commentary. A file
being present, its identity being verified, and its contents being understood
are three different facts. None implies the next.

The 22 December 2026 folder census included 1,324 MP3s, 274 ZIPs, 29 CSVs,
six MP4s, WAV and OGV media, office documents, images, web packages and
executable files. These are file counts, not inferred exam roles. Archive
members were not counted. The work below is planned unless noted.

## M1: Supporting document identity

> Read AGENTS.md and M1 in roadmap/materials.md. Trace the existing verified
> IB source-material path. Design one shared attachment contract using a
> Cambridge insert as the next example. Show evidence, role, audience, matching
> scope, duplicate and ambiguity decisions, and both arrival orders. Identify
> exactly which existing tables suffice and where an additive change is needed.
> Hand the contract to M2–M6. No schema migration or bulk import in this thread.

**Status (22 Dec 2026):** proposed contract in [schema/materials.md](../schema/materials.md):
data model, scope rules, intake states, playback, L1 interfaces and phases
P1 (inserts) → P2 (audio). No migration yet.

Start with [intake](../webui/intake.js), [IB identification](../webui/whiskers/ib-identification.js)
and [Cambridge identification](../webui/whiskers/identification.js).
Verified IB case studies and pre-released statements already have a source-only
path. Do not classify every insert bearing a paper cover as a question paper.

| Scope | Candidate or reference material | Staff or contextual material |
| --- | --- | --- |
| Edition or series | Syllabuses, subject guides, formula/data booklets, prescribed texts | Reports, thresholds, notices and corrections |
| Paper, component or variant | Inserts, source/resource booklets, maps, case studies, pre-release packs, answer booklets, recordings and practical files | Confidential instructions, teacher scripts, equipment lists, assessment rubrics and oral examiner packs |
| Question or part | Passage, numbered lines, track, time span, image, table or data file | Relevant commentary, erratum or approved marking reference |

A role can apply at several scopes. Distinguish original, specimen, amended,
translated and accessible versions. Never infer student visibility from a
filename. Keep restricted resources out of student views and exports by
default. An erratum should identify what it amends, not overwrite the source.

**Common contract for all six threads:**

- Use the bank's import review. Keep original bytes in the repository.
  Store the verified hash, occurrence paths, container membership, metadata,
  evidence, reviewed links, versions and unresolved status in SQLite.
  Reuse `local_file`, `document_occurrence`, `paper_document`, `series_document`
  and resource links where their actual constraints fit. One recording may
  serve several papers; a different recording may have the same filename.
- Match by printed or otherwise verified board, edition, session, component,
  variant/time zone, language and level. Treat folder/name hints as suggestions.
  A missing target waits; multiple plausible targets require review. Preserve
  approved and rejected links when a paper changes. Distinguish missing,
  unmatched, unsupported and unreadable from an actual failed import.
- Keep links to exact source versions. Show verified resources in contextual
  materials and unresolved work in Activity. Cleaning up intake follows verified
  publication, not detection. Do not change the mark-scheme waiting rule.

## M2: Listening and video

> Read AGENTS.md and M1–M2 in roadmap/materials.md. Scope the first slice to
> one listening paper, its MP3 tracks and an optional printed transcript.
> Use the M1 contract if available; otherwise describe the missing decisions.
> Specify how to confirm order, language and variant, play or seek locally in
> Web and Hosted, and expose a missing or ambiguous track. Deliver one end-to-end
> design with acceptance cases. No transcription service or corpus upload.

Keep media in the repository, not a giant JSON field or database BLOB. Record
detected type, duration where available, track order and optional start/end
times linked to a source hash. Support one long recording and separate tracks,
including repeated instructions and pauses. Never fabricate time codes.
Keep the printed script, reviewed transcript and machine draft distinct.
Later extend the same design to WAV, video, captions and accessible playback.
Plan bounded reads and authenticated seeking on Hosted; the database range
reader does not by itself provide media playback. Offer the original file
when a codec is unavailable. A mismatched recording must not silently attach.

## M3: Data files and archives

> Read AGENTS.md and M3 in roadmap/materials.md. Trace current file discovery
> and archive handling. Produce a decision table for a practical exam pack:
> what to catalogue, what needs review, what stays held and why. Cover a
> spreadsheet with linked images, a zipped website and a duplicate member.
> Keep archives held; do not unpack the corpus or execute supplied content.

Include CSV, spreadsheets, documents, templates, databases, source code,
images, HTML/CSS/JS and associated fonts. Preserve relative paths, asset
relationships and archive/member hashes. A ZIP is a container, not an exam
role. Plan explicit review, safe paths, expansion and nesting limits,
collision handling and incomplete downloads. Never run binaries, macros or
scripts, or serve untrusted HTML as part of Peep's origin. Distinguish a
supporting data file from install/runtime debris. See [archive reader](../webui/whiskers/archive.js)
and [folder discovery](../webui/peep-folders.js).

## M4: Source texts and lines

> Read AGENTS.md and M4 in roadmap/materials.md. Work through a passage
> spanning two pages with two overlapping question citations. Map original
> margin numbers to stable text ranges before reflow. Describe how a corrected
> transcription preserves old citations and how an unresolved reference opens
> the source. Stop at the first missing storage or reader contract.

Use [source texts and line references](../schema/README.md#source-texts-and-line-references).
Keep printed and inferred lines distinct; handle stanza breaks and restarts.
Link a transcript to M2 only where timing evidence exists.

## M5: Examiner reports

> Read AGENTS.md and M5 in roadmap/materials.md. Trace the existing Cambridge
> report reader for one combined question label. Propose how to retain its
> scope and source pages without assigning the comment to one guessed part.
> Give the first reviewable change and explicitly list unresolved links.

[Report design](../schema/examiner-reports.md) distinguishes series-wide key
messages, paper commentary and part-specific observations. A report may
precede several papers. Keep reviewed links stable and never use commentary
as an answer key. Reading a report does not establish publication support.

## M6: Grade thresholds

> Read AGENTS.md and M6 in roadmap/materials.md. For one available threshold
> sheet, trace series identity, component rows, combinations, maximum marks
> and grade columns. Produce a source-linked mapping and identify ambiguous
> options. If evidence is absent, report it. Do not infer missing grades.

Separate raw component marks from weighted qualification totals, tiers and
options. Preserve printed blanks, scales and amendments. Thresholds describe
a specific examination series, not a predicted grade for an assembled exam.
Start with [paper entries and series links](../schema/question_bank.sql).
