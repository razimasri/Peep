# Peep roadmap

Peep's first job is building a faithful, source-linked library from examination
papers. This roadmap covers what comes after: using that library as a revision
and analysis platform. Work on each area waits until the extraction it depends
on is trustworthy.

Detailed roadmaps for each area:

- [Extraction](benchmark/DEVELOPMENT.md#roadmap): paper coverage, mark
  schemes, double-entry notation.
- [Native formats](schema/native-formats.md#11-staged-plan): charts, graphs,
  task forms and other content stored as meaning rather than pictures.
- [Library and catalogue map](schema/library.md#roadmap-catalogue-map).
- [Web UI](webui/README.md#roadmap): the browser shell, intake and Activity.

## Answering questions

Planned, far from current work. Students answer questions in Peep instead of
on paper.

- Native task forms (matching, labelling a diagram, gap filling, ordering,
  sorting, choosing in place, completing a structure; see native formats
  §11 item 7) and `response` objects become interactive: draw the matching
  line, drag the label, fill the gap, tick the cell, plot the point.
- Construct-irrelevant variance (D6 in native formats) is the guiding
  principle. An accommodation changes how a student gives an answer, never
  what the question assesses. Answering can look like the paper.
- Marking uses the aligned mark scheme where the answer can be checked
  (choices, keys, values with units, orderings, pairings). Free-text answers
  are shown beside the mark scheme for self-marking or a teacher's marking.
  Nothing is marked automatically without a key.
- Attempts, answers and marks belong to the user, not the library's extracted
  content. Their storage and privacy are decided when this area is designed.

## Statistics and analysis

Planned. Teachers and students analyse a syllabus's papers across sessions.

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
