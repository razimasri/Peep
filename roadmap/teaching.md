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

> Read AGENTS.md and T5 in roadmap/teaching.md. Trace one IB question set in
> Cambridge style from its extracted parts to the printed page. Choose one
> remaining item below and complete it, showing the page before and after.
> Never change printed wording, marks or question order to make a page fit.

First version built: [pages](../webui/exam-pages.js), [Cambridge and IB
styles](../webui/exam-style.js) and the controls in the
[preview](../webui/exam-preview.js); see the [guide](../webui/README.md#exam-maker).
Layout is presentation: keep it out of extraction and stored revisions. T5 does
not depend on the other threads.

Remaining, in order of use to a teacher:

- **Answer space from the original.** Space is estimated from the marks and
  words such as "draw" or "complete". Use the printed response space where
  the extraction records its size.
- **More styles.** Subject differences within a board (IB mathematics puts one
  box under all parts; long Cambridge essays use separate lined pages), a
  school's own header and name fields, enlarged and dyslexia-friendly text.
- **Long formulas.** Break them at relations or operators when they are wider
  than the text. Keep line breaks that carry meaning in poetry, code and
  numbered source lines ([M4](materials.md)).
- **Order.** When a page is mostly empty, offer an order that fills it, as a
  suggestion only. Allow a source to face the questions that use it.
- **Files.** A direct PDF or Word download. The PDF now comes from the
  browser's print window.
- **Wording between styles, later.** Instructions still say what the original
  board said ("in the answer boxes provided"). Then compare the boards'
  command words and keywords (state, outline, determine, suggest) and propose
  changes. Changed wording is authored work: show both versions, ask for
  approval, recheck the mark scheme and never overwrite the original.
