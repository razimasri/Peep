# Examiner reports

Current assignment: [M5 · Examiner reports](../roadmap/materials.md#m5-examiner-reports).

## Status

**IB subject reports (2 January 2027).** Identified from the printed heading, subject and
session (`whiskers/boards/ib/report-cover.js`), never from the filename, which gives only
the time zone where the report says it has several. One document per subject, session, level
or essay subject (`document_identity.component`), time zone (`variant`) and language. Their
comments are read when opened (`boards/ib/subject-report.js`), by paper and question.

**Reading only (20 December 2026, branch `examiner-reports`).** Cambridge Principal
Examiner Reports for Teachers (`_er`) are identified as `examiner_report`, one per
syllabus and series. They are read through the `cambridge/report` route
(`node tools/whiskers.mjs reconstruct 9701_s23_er.pdf`) by the Cambridge board module
`webui/whiskers/boards/cambridge/examiner-report.js`, registered as the capture-only
component `examiner_report_layout` (pipeline `report`). Nothing is stored and intake
still holds reports.

The reading, per component ("Paper 9701/23"): its title, key messages, general
comments, and comments on specific questions down to parts (`1` → `a/i`, `a/ii` …),
each with the pages it came from. Part labels are bold at the left margin, roman
sub-parts indented; text on the same row belongs to that label.

Checked on 9701 June 2023 (16 components) and 0625 June 2024 (18 components): every
component, its sections and question headings were found; multiple-choice components
list the questions commented on. Known limits: combined labels ("(b) and (c)",
"(iii)–(v)") are read as one of the parts; a roman sub-part printed without its
letter becomes a part of its own; inline equations keep source glyph order (the
written-notation stages are not applied); the multiple-choice key grid in reports is
skipped (the scheme is the source of keys).

## Proposed storage (for review)

- `examiner_comment`: one row per reading of a component section or question part:
  report document, extraction run, the component identity (syllabus, year, series,
  component), `section` (`key_messages`, `general_comments`, `question`), printed
  question label and part path, text and source pages.
- `part_examiner_comment`: proposed links from question parts to comments by label,
  like `part_mark_entry`; a person's approvals and rejections are never replaced.
- Intake: a report is one source for many papers. Publish it when its series is
  identified, store every component's comments, and link a component's comments when
  its question paper is in the library (and again when one is appended), as schemes
  should once a scheme can be stored without its paper.

## Open decisions

1. Store comments in tables (above) or only keep the report as a source until review?
2. Show comments in the question view beside the mark scheme, or only in a report view?
3. Should general comments and key messages attach to the paper (all its questions)?
