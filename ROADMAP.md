# Peep roadmap

Peep is a set of modules over one library. The library, a faithful,
source-linked record of examination papers built by extraction, is the core;
every other module reads it and none replaces it. A module waits until the
extraction it depends on is trustworthy.

| Module | What it does | Status |
| --- | --- | --- |
| Library and extraction | Intake, Whiskers extraction, review, the SQLite library | in progress |
| Corpus explorer | Browse, search and filter questions across sessions (the Question bank) | in progress |
| Syllabus explorer | Browse a syllabus point by point, each with its linked questions, mark-scheme answers and examiner comments; compare syllabus editions (depends on syllabus mapping) | planned |
| Exam maker | Assemble papers and worksheets from library questions, with their mark schemes | [in progress](webui/README.md#exam-maker) |
| Explainer and remixer | Explain questions and remix their content from native objects (native formats §10) | planned |
| Answering | Students answer questions in Peep (below) | planned, far off |
| Marking and feedback | Teachers mark students' answers (given in Peep or scanned scripts) against the mark scheme, annotate them, give feedback and track marks over time | planned |
| Statistics and analysis | Trends and paper make-up by syllabus point, question type and other markers (below) | planned |

Detailed roadmaps for the core:

- [Extraction](benchmark/DEVELOPMENT.md#roadmap): paper coverage, mark
  schemes, double-entry notation.
- [Native formats](schema/native-formats.md#11-staged-plan): charts, graphs,
  task forms and other content stored as meaning rather than pictures.
- [Library and catalogue map](schema/library.md#roadmap-catalogue-map).
- [Web UI](webui/README.md#roadmap): the browser shell, intake and Activity.

## Proof bank, then native exports

Owner's order (2026-12-21): first prove that Peep understands figures, then
translate them.

1. **Proof bank (next).** A curated bank of real questions whose graphs,
   charts, tables and diagrams Peep has read completely. Each is checked by
   eye in Native beside Paper, covering every chart kind and the main
   boards and subjects. It shows what Peep understands, and it is the
   evaluation set for extraction and the native renderers. Questions are
   added only when their Native view is right; failures go to the flag list.
2. **Native exports (later).** Translate stored native objects into other
   formats: CSV or spreadsheet for scaled graphs and tables; Vega-Lite,
   Chart.js or Plotly for web charts; pgfplots/TikZ for worksheets (sketches
   included); Desmos or GeoGebra for exploration; matplotlib for data
   lessons. Partial objects carry their warning into every export; printed
   text and word units stay as printed. An export can only be as good as the
   reading, which is why the proof bank comes first.

## Answering questions

Planned, far from current work. A module in which students answer questions
in Peep instead of on paper.

- Native task forms (matching, labelling a diagram, gap filling, ordering,
  sorting, choosing in place, completing a structure; see native formats
  §11 item 7) and `response` objects become interactive: draw the matching
  line, drag the label, fill the gap, tick the cell, plot the point.
- Construct-irrelevant variance (D6 in native formats) is the guiding
  principle. An accommodation changes how a student gives an answer, never
  what the question assesses. Answering can look like the paper.
- Marking uses the aligned mark scheme where the answer can be checked
  (choices, keys, values with units, orderings, pairings). Free-text answers
  are shown beside the mark scheme for self-marking, or go to the marking and
  feedback module for a teacher.
  Nothing is marked automatically without a key.
- Attempts, answers and marks belong to the user, not the library's extracted
  content. Their storage and privacy are decided when this area is designed.

## Statistics and analysis

Planned. A module in which teachers and students analyse a syllabus's papers
across sessions.

- **Trends:** how often each syllabus point, topic, question type or task form
  appears, by year, session, component and variant; when a point was last
  assessed and which points have not appeared recently.
- **Make-up of papers:** the share of marks by question type (multiple choice,
  short answer, calculation, extended writing, practical), task form, command
  word, syllabus point, assessment objective, and maths or practical skill.
- **Other markers:** mark allocation, figures and data (charts, tables),
  grade thresholds, and examiner-report comments on how candidates performed.
- **Own markers:** users add their own tags for their syllabus (for example
  difficulty, a school's scheme of work, common mistakes) and analyse by them
  like any built-in marker.
- Filters match the question bank: board, syllabus, component, session and
  the user's own selection. Results link back to the questions they count.
- Figures are computed from the library's SQLite tables. Indexes and paged
  queries are planned before any whole-library scan. Derived counts are not
  stored as a second source of truth.
- Depends on syllabus mapping (questions linked to syllabus points), the
  catalogue map, mark-scheme alignment and `intent_cues` command words. Each
  marker shows only once its producer is reliable, with coverage reported
  (for example "syllabus points known for 82% of questions").
