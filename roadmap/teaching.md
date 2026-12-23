# Teaching and assessment

[Thread index and model choices](../ROADMAP.md#6-teaching-and-assessment) ·
[Presentation contract](../schema/presentation.md) · [Web UI guide](../webui/README.md)

The bank contains source-backed exam material. Draft exams, explanations,
remixes, learner responses and teacher judgements must remain distinct from
that evidence. Agree storage, access and privacy before retaining student work.

## T1: Exam maker

> Read AGENTS.md and T1 in roadmap/teaching.md. Trace one assembled paper
> with two questions sharing a source. Identify the smallest change that
> includes the source once, retains both references and flags missing material
> before use. Preserve order, marks, timing, saved selections and links back
> to the original. If M1 links are missing, specify the required interface.

[Existing Exam maker](../webui/README.md#exam-maker) · [assembly](../webui/exam-maker.js).
Build on the existing draft and preview. Keep worksheets, papers and teacher
mark schemes separate. Respect audience restrictions, including transcripts,
confidential instructions and answers. Later include M2 track order without
duplicating shared media.

## T2: Explainer and remixer

> Read AGENTS.md and T2 in roadmap/teaching.md. Trace one existing Suko hint
> from the selected revision to its source evidence. Identify what happens
> when a native object is partial. Improve one grounding or disclosure gap,
> keeping the original unchanged. Do not send private content to an endpoint
> during development or generate a whole assessment.

[Suko and endpoints](../webui/README.md#ai-endpoints) ·
[native consumption](../schema/native-formats.md#10-how-an-explainer-or-remixer-consumes-it).
Hints and explanations already exist. Later remix only explicitly understood
objects with reviewable edits, recalculated dependencies and a separately
checked answer. Label generated variants as authored work. Defer any format
without adequate N1 evidence.

## T3: Answering questions

> Read AGENTS.md and T3 in roadmap/teaching.md. Design one matching task
> with equivalent keyboard, pointer and paper-style responses. Describe how
> an attempt references the exact question revision, how it can be restored,
> and what must remain private. Stop at the design; do not store learner data
> or add automatic marking.

This is long-term work. Use the [task forms and owner decisions](../schema/native-formats.md#11-staged-plan)
and [recurring structures](../schema/format-catalogue.md). An accommodation
changes the input method, never the skill assessed. Later extend to diagram
labels, filling gaps, ordering, sorting, choosing in place, completing a
structure, entering a table cell and plotting a point. Do not mistake a
printed response space for an answer key.

## T4: Marking and feedback

> Read AGENTS.md and T4 in roadmap/teaching.md. Design the teacher review
> path for one keyed response and one free-text response. Trace each decision
> to a specific scheme entry and question revision. Show how an unresolved
> alignment, teacher override and amended scheme affect the result. Use no
> real student data and stop at the workflow design.

Depends on T3 and [reviewed scheme alignment](../schema/mark-schemes.md#alignment-target).
No automatic score without a verified applicable key and an understood rule.
Choices, values with units, pairings and orderings may become checkable.
Offer self-review or teacher judgement for free text. Later support scanned
scripts, annotations, feedback and progress over time, with separate access,
retention and correction policies for attempts and marks.

## T5: Page-aware exam layout

> Read AGENTS.md and T5 in roadmap/teaching.md. Assemble one exam with a
> multi-part question, a full-width figure, a table, displayed maths and
> answer lines, and show where its A4 pages would break. Propose rules for
> what stays together, what may split and how spare space is used, and compare
> browser print CSS with measured pagination. Build the smallest version that
> shows real pages in the preview and prints the same ones. Never change
> printed wording, marks or question order to make a page fit.

The preview is one continuous scroll with no pages or print rules
([preview](../webui/exam-preview.js), [assembly](../webui/exam-maker.js)).
The aim is a paper that prints cleanly without hand adjustment.

- **Page breaks.** Keep a part with its marks and the start of its answer
  space, a figure or table with its label and the text that introduces it, and
  multiple-choice options with their stem. Split long questions between
  parts, never inside a formula, figure or table row. Repeat table headings
  after a split. Allow a source to sit opposite the questions that use it.
- **Line breaks.** Keep a number with its unit, a formula with its punctuation
  and a part label with its first words. Break long formulas at relations or
  operators. Avoid single words or lines stranded at a page edge. Keep breaks
  that carry meaning, as in poetry, code and numbered source lines
  ([M4](materials.md)); treat the rest as reflowable.
- **White space.** Size answer space from the printed response space, or from
  the marks when there is none, with a teacher override. Spread spare space
  among answer areas instead of leaving large gaps. Report pages that are
  mostly empty, and offer a different order as a suggestion only.
- **Controls.** Paper size, margins, text size, compact or spacious, start each
  question on a new page, and a manual break or keep-together per question.
  Show the page count as the exam changes. Save these settings with the draft.

Layout is presentation: keep it out of extraction and stored revisions. The
mark scheme and enlarged-text versions need their own pagination. Independent of
T1: when shared sources are included once, they are laid out like any block.
