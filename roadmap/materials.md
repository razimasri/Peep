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
What the reader sees is the corrected question ([M10](#m10-post-errata-view-only)).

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

**Built since (P2):** recordings are matched, confirmed by a person, kept and played
beside their paper's questions; see [P2 audio](../schema/materials.md#p2-audio-first-listening-set-0510-march-2024-paper-22).
Transcripts with times and clips for exams are [M7](#m7-listening-exams).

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

**Built since (31 December 2026):** the importer takes recognised PDFs and named
recordings out of archives, and reads a PDF saved as `.zip`. Still held: practical
source files (kept with their paper as a pack), on-screen tests, and archives over 128 MB.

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

## M7: Listening exams

> Read AGENTS.md, M2 and M7 in roadmap/materials.md and the P2 audio section of
> schema/materials.md. Take one confirmed recording with its printed transcript,
> such as 0510 March 2024 Paper 22. Design how each question gets the span of the
> recording it needs, how a teacher checks and corrects that span, and how the
> spans chosen for an exam become one recording. List the storage it needs for
> approval. Stop at the design; no transcription service, bulk run or schema change.

Owner request, 26 December 2026: transcribe the audio of listening papers and clip it, so
that a teacher can build a listening exam from separate questions. Waits for the
[exam builder MVP](teaching.md#t0-exam-builder-mvp).

1. **Transcript with times.** Where a printed transcript exists, keep its wording and
   find when each line is spoken. Otherwise make a machine draft, marked as
   unchecked. Keep the printed script, machine draft and reviewed text distinct (M2).
   Prefer a speech model that runs on the owner's machine: recordings are private
   and are not sent out without approval. Check its licence, size, speed and
   accuracy in each language first. Name uncertain words and speakers.
2. **Spans.** Suggest the start and end of each question's extract from the transcript,
   the spoken "Question 3" and the pauses. A question often shares its extract with
   others, and the instructions, reading pause and repeat are separate spans. The
   teacher listens and adjusts the ends. Never invent a time: a question
   without a confirmed span says so.
3. **Clips.** A clip is a start and end in the original, identified by its hash; the
   original is never cut or changed. Questions play their own clip in the preview.
4. **Exam recording.** Choosing a question in the exam maker brings its extract, and Peep offers the
   other questions on that extract. Peep then joins the clips in exam order with
   the teacher's choice of reading pause, repeats and gap for checking, evens out the
   loudness and exports one file. Spoken numbers that no longer match the paper
   ("Question 7" now printed as 3) are left out or flagged; a synthetic voice for new
   announcements is a later choice and must be labelled as such.
5. **With the paper.** Print the running order with times for the teacher, and the
   transcript with the mark scheme only, never in the student paper. Time allowed
   follows the finished recording. Allow longer pauses for access arrangements.

### Confirm a recording by its opening

**Built for Hosted, 26 December 2026** (`tools/hosted/listener.mjs`; how it works is in the
[Web UI guide](../webui/README.md#direct-server-storage)). It runs whisper.cpp, not
the trial's Python tool. Tested with 52 recordings of 15 syllabuses, with the library's own
transcripts:

- All 46 correctly named recordings matched, scoring 0.78 to 0.98 against at most 0.57 for
  the best wrong transcript.
- All six deliberately misnamed ones were refused, each naming the paper it really is.
- About 13 seconds a recording. In a scratch Hosted, matches were imported with their
  evidence, and Pause stopped the listening at once.

**Still to do:** listen to the first 30 automatic imports by ear; settle recordings that have
no transcript (their question paper is not enough for English and Chinese), IB
recordings and free-text names; Web does not listen.

Owner request, 26 December 2026. Recordings wait in intake because only the filename
says which paper they belong to. This can be built before the rest of M7: it needs only
the opening minutes, and proves the speech model for the full transcripts.

**What the opening says.** Printed transcripts of eight Cambridge IGCSE papers (2021 to
2025) were read on 26 December 2026; the recordings themselves were not yet listened to:

| Printed opening | Papers |
| --- | --- |
| Subject, paper number and session ("June 2023 examination in French. Paper 1, Listening") | 0510 s21, 0511 s23, 0520 s23, 0525 s24, 0530 w25, 0544 s25 |
| Subject and paper number, no session | 0510 s24 |
| No announcement; begins with Exercise 1 | 0549 m23 |

**None names the variant** (12 or 13) or the syllabus code. The announcement alone
therefore cannot confirm the exact paper, only support or contradict the filename.

**Two checks, both compared with the filename:**

1. **Announcement:** board, qualification, subject, paper number, month and year.
2. **First questions:** what is said is compared with the printed transcript of every variant of
   that paper and session in the library or the import folder; without a transcript,
   with the question papers. The right variant should match clearly better than the
   others. This settles the variant, a missing session and a missing announcement.

| Result | What intake does |
| --- | --- |
| Announcement agrees or is absent, and one variant's transcript (or a group with the same words) clearly matches | Imported without asking, with the evidence |
| Announcement agrees, variant not settled | Waits to be confirmed, showing the words heard and a button to play the opening |
| Variants share the same recording or text | Waits; offers to link it to each of them |
| Anything contradicts the filename | Held with both readings shown; never renamed or linked by guess |
| Nothing usable heard, or language not supported | Waits as now, by filename |

Save the words heard, model and version, matched transcript's hash and scores with the
file's check, as a machine reading that can be wrong. It must not replace a person's
confirmation. The speech model runs after papers, one file at a time, and yields to anything a
person does. Without a model installed, confirming by hand works as today.

**Owner decision (26 December 2026):** a clear match is imported without a person.

**Trial (26 December 2026).** The first six minutes of ten Cambridge IGCSE recordings, in
English (2), French (2), German, Spanish, Italian, Arabic, Malay and Chinese, heard by
Whisper `base` (142 MB, about 700 MB of memory) on the processor alone, then compared with
all 361 printed transcripts in the library by the letter sequences they share:

- **Transcript: 10 of 10 right.** The correct one scored 0.79 to 0.94; the best wrong one,
  0.26 to 0.57. Closest call: Chinese, 0.88 against 0.57. Three minutes were enough for the
  eight recordings tried at that length; two minutes were not.
- **Time:** 12 to 30 seconds a recording with four threads on the Hosted machine while it was
  busy. The larger models were barely tried: `small` finished one recording, in 50 seconds
  against 17. `large-v3-turbo` (1.6 GB, 2.4 GB of memory) heard two minutes of the Arabic
  one in 55 seconds, with clearly better text (0.91 against 0.79). `base` is enough to
  identify a recording; try the larger one for full transcripts.
- **Announcement:** heard correctly in nine; the Arabic one came out as nonsense, though
  its questions still matched. In the transcripts, 264 of 361 announce a session,
  and every one agrees with its filename.
- **Same words, several papers.** 0510, 0511, 0991 and 0993 often share a
  recording's words, as do 0520 and 7156, 0525 and 7159, or Papers 31 and 41. Treat such
  transcripts as one group: the match must reach the group, and the filename chooses
  within it unless the announced paper number disagrees.
- **Question paper instead of a transcript: not enough yet.** Right and clear in six of
  nine; both English papers and the Chinese one were not. These still wait for a person.

Ten files do not prove that errors never happen. Start strict: a score of at least 0.7,
at least 1.5 times the best paper outside the group, and no contradiction in the
announcement. Then check the first 30 automatic imports by ear.

**What it would clear:** of 1,324 waiting recordings, 805 have a strict filename. 308
of those have their transcript in the library and 165 have it waiting in the import
folder, so about 470 can be tried. The other 332 have no transcript, and 519 have other
names (IB and specimen files among them); both groups wait as now.

### Order of work

[Confirming recordings by their opening](#confirm-a-recording-by-its-opening) is built.
Next, one paper by hand, with times typed in, to prove
spans, playback and the joined file. Then the full transcripts with times.

**Done when** a teacher picks questions from two listening papers and gets a printed
paper, one recording that matches its numbering, and a transcript for marking.

Depends on complete listening questions ([E1](extraction.md#e1-cambridge-papers),
[E2](extraction.md#e2-ib-papers)) and M2. Video can follow the same design.

## M8: Candidate numbers

> Read AGENTS.md, M8 in roadmap/materials.md and "Larger exams first" in
> ROADMAP.md. For one IB statistical bulletin, trace the session, subject,
> level and candidate count of each row to the subjects the library already
> holds. Produce a source-linked mapping and list the rows that match no
> subject or more than one. Propose where the numbers are kept; do not change
> the schema without the owner's approval.

Later, after the exam builder MVP (owner, 27 December 2026). The aim is that
the library knows how many candidates sat each exam, so that work and the
import order can follow [larger exams first](../ROADMAP.md#larger-exams-first).

- **A document like any other.** A bulletin or results sheet comes in through
  `import/`, is identified as a document of its series and kept with the
  originals, as threshold sheets are ([M6](#m6-grade-thresholds)). Its numbers
  are read from it and stay linked to the page they came from.
- **Grain.** One number per board, session, subject and level, with the
  language where the source gives it. Store what is printed: a count, a
  percentage or a rank. Never turn a rank or a percentage into a count.
- **IB.** The statistical bulletins give candidates per subject. Confirm the
  split by level in the recent layout first; the older bulletins have another.
- **Cambridge has no counts.** Keep two things apart:
  - *Published:* total entries and the five most popular subjects of a series,
    from the results news, stored as ranks with their source.
  - *Derived:* an order worked out from the library itself (variants per
    paper, a March series, a 9–1 twin). Compute it when asked and label it an
    estimate; do not store it as a candidate number.
- **Missing is not zero.** A subject without a number is unknown and sorts
  after those with one, not last by rule.
- **Use.** First a column and a sort in the catalogue
  ([C1](discovery.md#c1-catalogue-and-discovery)). The import and re-reading
  order ([L2](library.md#l2-maintenance-planning)) follows in its own brief.
  Weighting statistics by candidates ([C5](discovery.md#c5-statistics-and-analysis))
  comes last.

Open, for the owner: a new table or columns on an existing one; whether the
derived Cambridge order is good enough to drive the importer.

## M9: Exam reference inserts

> Read AGENTS.md, M9 here, T0 in roadmap/teaching.md, and the existing supporting
> material contract in schema/materials.md. Implement only the first unfinished
> slice below. Reuse existing source and exam-file handling; do not introduce a
> separate intake path. Read webui/README.md before changing the interface.

**Owner request, 27 December 2026:** support documents in exam building, including
automatic intake of reference appendices embedded in question papers. First cases:
the periodic table and chemical-test notes supplied with 0654 papers. Planned,
not implemented or verified on source papers by this roadmap update. This is a
T0 supporting slice; unrelated supporting-material work remains deferred.

1. **Manual attachment (small first slice).** Choose appendix pages from an already
   imported source PDF and attach them as candidate reference inserts to a draft
   exam. Preserve the original pages, source identity and page numbers. Retain the
   selection when saving and reopening the exam; include the pages at the end of
   the exported/printed paper, not the answer key. Reuse existing attachments
   where possible; inspect the storage contract before proposing any schema change.
2. **Automatic identification and intake.** Identify reference appendix page ranges
   during ordinary paper intake, keeping the original PDF and source evidence.
   Trace existing identification rules and follow extraction versioning conventions
   before adding detection. Check real 0654 examples; do not assume every edition
   has the same pages or wording. Standalone inserts follow M1's shared contract.
3. **Automatic suggestions in the builder.** When a selected question's source
   paper has a reference insert, suggest including it with a teacher-controlled
   checkbox. Presence in the source paper is not proof that the question needs it.
   Deduplicate identical inserts; keep differing editions visibly distinct and let
   the teacher choose. Do not silently substitute one table or set of notes for another.

**Done when:** an exam with selected 0654 questions can retain and print the chosen
original reference pages once, with traceable sources; automatic suggestions use
verified source links and remain optional. Missing or ambiguous references are
shown as unresolved, never invented. Broader booklet reconstruction and automatic
question-level dependency inference are outside this first task.

## M10: Post-errata view only

> Read AGENTS.md, M1 and M10 in roadmap/materials.md, and schema/materials.md.
> Take one real erratum and the paper it amends. Propose how the correction is
> stored, applied to the shown question and flagged when it cannot be applied.
> Ask the owner before any schema change. No bulk import in this thread.

**Owner request, 31 December 2026.** Where a paper has a clear erratum and Peep
can import it, show only the question with the correction applied. People cannot
keep track of the changes themselves, so do not show the old wording beside the
new one or leave the reader to combine them. Planned, not built.

- **Applied:** the correction is blended into the question, and that is the only
  version shown wherever the question appears, including exams and their printed
  copies.
- **Not applied:** the question is flagged as having an erratum that is not yet
  in its text. Never show it as if it were correct. Blending may need AI; an AI
  correction follows the [AI document contract](../schema/ai-document/README.md),
  so it is checked before it is shown as applied.
- **Underneath:** the original PDF and the extracted text stay unchanged, and the
  correction keeps its link to the erratum. Reading the paper again must not lose
  the correction.
- **Unclear:** an erratum whose paper or question is uncertain waits for review;
  it changes nothing until then.

**Depends on** M1's identity and `amends` links (phase P3 in
[schema/materials.md](../schema/materials.md)).

**Done when:** one real erratum shows as a corrected question in the Question bank
and in a printed exam, one that cannot be blended shows its flag, and both survive
a fresh extraction.
