# Teaching and assessment

[Thread index and model choices](../ROADMAP.md#6-teaching-and-assessment) ·
[Presentation contract](../schema/presentation.md) · [Web UI guide](../webui/README.md)

The bank contains source-backed exam material. Draft exams, explanations,
remixes, learner responses and teacher judgements must remain distinct from
that evidence. Agree storage, access and privacy before retaining student work.

## T0: Exam builder MVP

> Read AGENTS.md and T0 in roadmap/teaching.md. Do the first unfinished step
> below, and nothing beyond it. Fix a fault only if it blocks the exam builder
> or affects a question chosen in a trial exam. Do not change the live library
> without the owner's approval.

Owner priority, 25 December 2026: take the exam builder to a minimum viable product. This
replaces the earlier aim of printing one January exam; no exam date drives it. Syllabus reading, mapping and topic indexing now exist; the next work closes their
review and builder-integration gaps, not a second implementation.

The first case is IGCSE science multiple choice: Co-ordinated Sciences (0654), drawing
also on Physics (0625), Chemistry (0620), Biology (0610) and Combined Science (0653),
because the owner's students take 0654 and should also meet unfamiliar questions. Other
languages and unrelated syllabuses wait.

**What exists** (read-only look at the main library, 23 December 2026):

| Syllabus | In the library | On disk |
| --- | --- | --- |
| 0654 | 1,556 questions with answer options, 1,158 with a linked scheme answer (not checked) | More papers in `import/` |
| 0625 | 720 Paper 1 questions, 2002–2010; 719 have answer options (rechecked 24 December 2026) | More papers in `import/` |
| 0653 | No multiple-choice papers | Papers in `import/` |
| 0610, 0620 | Nothing | **None found.** The 9–1 versions, 0970 and 0971, are in `import/` |

The 0610 and 0620 downloads of 13 December 2026 found an empty source folder, which the
download script recorded as a success. The files are not filed under 0970 or 0971:
those folders hold only their own papers. The saved source links now
give "not found", while 0970, 0971 and 0625 still open, so another source is needed.
The owner confirms that 0970 and 0971 are the 9–1 versions of 0610 and 0620 with
identical papers (23 December 2026), so they stand in for them from 2018. Only the
older 0610 and 0620 papers are missing, and the MVP does not need them. For the same
reason, do not also import 0972 (0625) or 0973 (0654) for the MVP: their questions
would appear twice. Treat each pair's syllabus topics as the same when linking.
Checked on one pair, 0620/11 and 0971/11 June 2026: all 40 questions are the same, and
only the cover, code, barcode and footer differ. The files therefore have different
checksums, so Peep's exact-duplicate check cannot spot such twins. After the MVP,
store twins as one paper listed under both codes, as already decided for papers whose
cover prints two codes, once their questions are confirmed to match.

Update, 25 December 2026: the library folder now holds Paper 1 and 2 files of 0654 (95),
0653 (36), 0625 (170), 0970 (52) and 0971 (46), counted by file name; their questions
were not checked. More of 0654, 0653 and 0625 wait in `import/`.

Historical position, before the 26 December handover: no science syllabus content
had been imported and no question was tagged. A
syllabus PDF can already be read with AI and reviewed under **Add a syllabus
reading** in the [Catalogue](../webui/README.md#catalogue-coverage). The schema has
tables for question tags and links between syllabuses, but Peep has no way to make,
review or search them yet.

**Hand-over from the syllabus thread, 26 December 2026.** The paragraph above is out of
date: steps 1 to 3 below now exist in the main library and on Hosted. What the exam
builder can use, without rebuilding any of it:

- **Points.** 0654 (2025–2027 and 2028–2029), 0625, 0970, 0971 (2026–2028) and 0653
  (2025–2027) are saved, each point with a stable address (`P4.2.4.1`, `B7.1.2.d`),
  its kind and its level (Core or Supplement): `syllabus_node`.
- **Tags.** `part_syllabus_tag` links a question part to a point, with a relation
  (primary, supporting, alternative, combination), a confidence, a reason and who
  proposed it. All are **proposed**, not yet approved by a person. Content tags: every
  0654 paper of 2021–2025 and every 0625 paper of 2025; a standing session adds older
  0654 papers, then 0625, 0970, 0971 and 0653, a paper at a time. Command-word tags by
  rule are being saved for every paper of every saved syllabus. Past papers of any year
  are tagged with the syllabus taught now, on the owner's word: never treat that as a
  mismatch. Count through the shown revision, as elsewhere.
- **Links.** `syllabus_crosswalk` joins points of 0654 to 0625, 0970, 0971, 0653 and to
  its own next edition (4,022 links, all proposed). A question tagged in one syllabus
  can be used for the linked point of another; how closely the points agree is on the link.
- **Reading them.** `tagTree(db)` in `webui/syllabus-tags.js` gives editions, points,
  tags and links in one read; `createPointIndex` in `webui/question-points.js` turns
  that into the questions of each point, links included, and is what the Explorer's
  **By syllabus** view uses. Ticked points there are an ordinary scope
  (`dimension: "ticks"`), so a builder that takes a scope already takes "B1 or B4,
  and AO2". "Confident tags only" leaves out proposals below 0.6.
- **Not done.** No bulk approval of tags; no browser run of the accept, reject and
  own-tag saves by the syllabus thread; questions on points 0654 does not teach (momentum,
  specific heat capacity) are tagged in 0625 but reach no 0654 point, which is the
  "deliberate stretch" list of step 3; 0972 and 0973 are being read, and their papers
  are twins of 0625 and 0654, so a builder must not pick both copies of a question.

Owner direction, 23 December 2026: the point is to make Peep viable for at least one
real test, so the syllabus, difficulty and balance are built, not worked around.
Changing the import order was declined for now. Build only what the MVP uses.

1. **Syllabus (implemented; review evidence incomplete).** Get the current 0654 edition, read it with
   AI under **Add a syllabus reading**, review it and save it. Then the sister syllabuses
   0625, 0970, 0971 and 0653. The import exists
   but has not been tried on a real library: use a scratch library first.
   Findings from the syllabus session, 23 December 2026: saving a small hand-made 0654
   reading worked in an in-memory library, but the dialog is untried in a browser and
   no full reading exists. Cambridge publishes the 2025–2027 and 2028–2029 editions;
   the thread proposes which to read. Read page **pictures** with a vision
   model: text only loses which column, Core or Supplement, a point is in.
2. **Mapping.** Link the sister syllabuses' topics to the 0654 topics as equivalent,
   broader, narrower or overlapping. AI may propose; the teacher approves. A teacher's own
   teaching units, as groups of topics, come later with [T9](#t9-scheme-of-work).
3. **Tag and find.** Propose topics for multiple-choice questions, review them, and
   filter questions by 0654 topic, linked syllabuses included. Show which
   syllabus each question came from and whether its content is taught in 0654 or is a
   deliberate stretch. First slice of [C4](discovery.md#c4-syllabus-explorer).
4. **Difficulty.** Give each candidate easy, medium or hard with its reasons, never a
   bare score. Evidence: Core or Extended paper, examiner-report comments on that
   question, number of steps, calculation, data or diagram reading, negative or
   multi-statement wording, and unfamiliar context. A paper's grade thresholds
   describe the paper, not one question. Unknown is allowed, and the teacher can
   change any rating. AI follows [T7](#t7-ai-second-opinion).
5. **Exam make-up.** Describe what a real paper is made of, so that the balancer has
   something to compare with. Two sources, kept apart: what the syllabus **states**
   (questions, marks, time, assessment objective weights, Core or Extended content) and
   what past papers **show** (questions per science and topic, order, difficulty from
   start to end, share with calculations, diagrams or tables, answer spread). Show
   how many papers each observed figure comes from and how much they vary; untagged
   questions count as unknown. For the MVP: 0654 multiple-choice papers only, with the
   target cut down to the topics chosen.
   A reading can hold papers, routes and weights, but they reach no table. Using them
   needs new tables for components, routes and objective weights: **schema change,
   owner approval needed**. Component details per edition already exist in
   `webui/whiskers/cambridge_syllabi.json`, without weights.
6. **Balance.** Show the exam's spread against that make-up, or targets the teacher sets: science,
   topic (area of knowledge), assessment objective (knowledge, or handling
   information and problem solving), difficulty, source syllabus, and the spread of
   correct answers over A to D. Name gaps and repeats, including the same question
   used in both Core and Extended papers. Suggest swaps; the teacher accepts them.
   The single-exam version of [T6](#t6-exam-series).
7. **Papers.** Bring in more papers only where the balance shows a gap.
8. **Check every chosen question** against its original PDF: wording, options,
   figure and answer. Swap a faulty question unless there is no substitute.
9. **Assemble and print.** Paper and answer key as PDFs, with a trial print. The
   paper can include candidate reference inserts: first the periodic table and
   chemical-test notes supplied with 0654 papers. See [M9](materials.md#m9-exam-reference-inserts)
   for manual attachment first, then automatic identification and suggestions.
   The draft lives only in one browser, so use **Save to file** and keep the PDFs too. If
   students need an answer sheet, make a simple one outside Peep.

### Additional exam-builder outputs (owner request, 27 December 2026)

Planned, not implemented or verified by this roadmap update. Keep the ordinary
question paper and separate mark scheme; add these as optional output versions:

1. **Combined paper and mark scheme.** A copy containing each selected question
   followed by its linked answer or marking guidance, in exam order. Reuse the
   same selected revisions and source-backed answers as the separate outputs.
   Show missing answers explicitly; do not generate a replacement mark scheme.
2. **Student guide — commentary first.** Use Peep's built-in AI endpoint to draft
   explanations, approach, hints and guidance beside or after each question.
   Clearly distinguish generated commentary from the original question and
   official mark scheme. Let the teacher review it before student export.
   Begin with ordinary text commentary; positioned annotations on the question,
   diagrams or page are a later, harder slice, not a prerequisite.
3. **Reusable saved guidance.** Consider long-term storage so unchanged guidance
   is reused rather than generated anew for every exam. Design this before
   implementing persistence: keep generated content distinct from source evidence,
   record the question and answer revisions, model/prompt provenance and teacher
   edits, and identify stale guidance when its inputs change. Preserve reviewed
   versions; regeneration must be explicit. Follow [T7](#t7-ai-second-opinion) and
   existing AI contracts, with SQLite as the persistent source of truth. Any new
   schema needs a deliberate compatibility decision, not an incidental file cache.

**Small slices:** combined copy first; then one question's reviewed text guide
through the existing endpoint; settle reusable storage before extending generation
across an exam. These additions do not change the original MVP acceptance gate or
the existing maths/figures and architecture-review ordering.

**Historical Hosted report** (25 December 2026; not rechecked here). The one-page answer key, the
Word download and saving an exam to a file are on main, but not in the copy Hosted runs
(5c331fc). Updating Hosted also brings new extraction versions, so stored papers are
read again. Update before a trial exam is chosen, not while one is being made. Owner
approval needed.

**Historical baseline** (25 December 2026): enough to make an exam by hand, finding topics with
search words. The 26 December handover above supersedes its topic-selection status.

1. **Find:** search and filters for multiple-choice questions by syllabus. Built.
2. **Choose:** the timeline, difficulty with reasons, and Balance. Built.
3. **Check:** each question beside its original PDF, and its answer. Built; the answers
   come from linked mark schemes and must be checked.
4. **Correct and print:** a paper that can be edited when an extraction fault gets
   through. Built with **Download** ([T5](#t5-page-aware-exam-layout)) and print.
5. **Answer key on one page:** the mark scheme view gathers single-letter answers in one
   table with their sources. Built.

The planner also saves the exam to a file and opens it again, in any browser. Topic selection is now implemented in the point index and Explorer; completing and
checking its reviewed-question path into the builder remains the task. Faults met
while making a trial exam set what is built after that.

### Implementation reconciliation, 27 December 2026

Focused code inspection only; no browser, live-library or Hosted verification.
The library counts and deployment claims above remain dated handover evidence.

- **Implemented:** syllabus tag/crosswalk reads (`syllabus-tags.js`), linked-point
  indexing and tick scopes (`question-points.js`), timeline/preview and Balance
  (`exam-maker.js`, `exam-balance.js`), and exam file handling (`exam-files.js`).
  These are existing building blocks, not proof of a completed teacher workflow.
- **Partial — steps 1–3:** the handover records saved syllabus points, proposed tags
  and proposed crosswalks. It explicitly leaves bulk approval and browser checks
  of accept/reject/own-tag saves unfinished. Confident proposals are not approvals.
- **Partial — step 4:** `question-difficulty.js` provides reasoned MCQ estimates
  and Unknown. Examiner reports now outrank them: ratings from the examiners' words,
  published percentages and per-option breakdowns are stored in `question_performance`
  with their quotes (Examiner reports → Tag questions by difficulty). Still to do: a
  difficulty filter, the teacher's own ratings, showing the per-option breakdown, step
  count and unfamiliar context. Do not describe this as the full evidence-based rating specification.
- **Partial — steps 5–6:** Balance shows source syllabus, tier, answers, repeated
  wording, command terms and difficulty. Topics are supplied for scheme-of-work
  exams; general topic/AO targets, observed paper make-up and suggested swaps are
  not established by this inspection. The component/route/weight schema decision
  in step 5 remains outstanding and requires the owner approval recorded there.
- **Outstanding — steps 7–9:** gap-led intake, checking every chosen question and a
  real trial print remain acceptance activities, not completion claims from code.

**Topic selection on Hosted, 31 December 2026** (checked in a browser on the backup of that
day, through Peep Shared). By syllabus points opens over all 415,206 questions in about a
second, a topic can be ticked and searched, and a question chosen there joins the exam.
Found on the way:
- 2 of 105,324 AI content tags are approved, so an approved-only selection would be empty.
  All 9,884 links between syllabuses are proposals too.
- Tagged multiple choice comes from 0654 (6,152 questions) and 0625 (5,118) only: none from
  0653, 0970 or 0971, so Biology and Chemistry topics have no sister-syllabus questions yet.
- Not tried: accepting tags on Hosted from this view, which writes to the library.

**Smallest remaining slices, in dependency order (after the existing merge/review gate):**

1. Exercise existing tag and crosswalk review with a small science selection; record
   whether approved-only selection works before considering bulk-approval tooling.
2. Trace that selection from Explorer tick scopes into an exam, including linked
   syllabuses, deliberate stretch and twin/repeated-question warnings. Fix only an
   observed gap; do not rebuild the point index or syllabus importer.
3. Resolve step 5's make-up storage decision, then add only the missing target/gap
   comparisons needed by the selected topics. Retain Unknown and evidence limits.
4. Assemble one balanced trial, import only for demonstrated gaps, check its chosen
   questions and answers against originals, and perform the trial print.

**Done when** a teacher can pick a 0654 topic in the exam builder, get reviewed questions
from it and its linked syllabuses, balance them, and print a checked paper and answer key.
Grade boundaries, timing advice, series planning and other subjects are not needed.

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

### Remix levels

The first Remix button and the later Remix workspace are planned in [T11](#remixing).

Owner idea, 23 December 2026. A teacher picks the scope, then one or more
changes. "Added" marks suggestions the owner has not reviewed.

**Scope:** one subpart; a subpart and everything that depends on it (full
cascade); or the whole question. When a subpart feeds later parts, show which
ones and offer the cascade. Never leave a later part using an old value.

| Level | Change | Example or check |
| --- | --- | --- |
| **1. Same question, new surface** | | |
| Tweak | Slightly different numbers | Answers stay sensible: whole-number counts, similar rounding, realistic values |
| New context (added) | Same physics or maths, new story | Trolley becomes cyclist; realistic values |
| **2. Same knowledge, new task** | | |
| Refocus | Solve for a different variable | Give the resistance, ask for the current |
| New representation (added) | Table, graph, words, equation or diagram | Read a gradient from a table instead of a graph |
| New question type (added) | Multiple choice, structured, explain, find the mistake | Wrong options come from real errors |
| More or less support (added) | Split into steps, or merge steps into one | Marks reallocated, total shown |
| **3. New knowledge** | | |
| Same syllabus point | A different question testing the same point | Cites the point and edition |
| Similar syllabus points | A neighbouring or linked point | Uses reviewed links ([C4](discovery.md#c4-syllabus-explorer)) |
| Combined points (added) | Two points in one question | Both points named |
| **4. New audience** | | |
| Difficulty | Easier or harder | Says what makes it so: steps, numbers, support or unfamiliar context |
| Exam board | AQA question in IB style | Command words, marks, layout and content that board teaches; more than [T5](#t5-page-aware-exam-layout) styling |
| Key stage | Move up or down a stage | Content, vocabulary, maths and marks suit the new stage |

Every level keeps the original unchanged, says what changed, and produces a new
answer and mark scheme, checked separately. Keep deliberate errors deliberate. The
AI follows [T7](#t7-ai-second-opinion). Board and key-stage changes need the target
syllabus in the library; without it, say the fit is unchecked.

**Graphs.** Changed numbers can redraw a graph when Peep has read it completely as
data: axes, scales, points and lines, as in the [native chart](../schema/native-formats.md).
Change the data once, then recalculate the graph, table, text and answers from it.
A graph held only as a picture, or partly read, blocks any change that would make
it wrong; offer changes that leave it true. Recheck that the axes still fit.

Order: tweak one calculation with no figure, then its cascade, then refocus, then
a tweak that redraws one completely read graph. Levels 3 and 4 follow.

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

- **Answer space from the original.** Built 24 December 2026.
- **More styles.** Built 24 December 2026: a paper heading with school, time,
  instructions and student lines; large print; dyslexia-friendly spacing. Left:
  subject differences within a board (IB mathematics puts one box under all parts;
  long Cambridge essays use separate lined pages).
- **Long formulas.** Break them at relations or operators when they are wider
  than the text. Keep line breaks that carry meaning in poetry, code and
  numbered source lines ([M4](materials.md)).
- **Order.** When a page is mostly empty, offer an order that fills it, as a
  suggestion only. Allow a source to face the questions that use it.
- **Files.** Built 25 December 2026: **Download** gives Word (also for Google Docs),
  OpenDocument and LaTeX, for the paper or the mark scheme. Checked in LibreOffice and
  with pdfLaTeX and XeLaTeX, not yet in Word or Google Docs. Left: tables as editable
  tables instead of pictures; sending straight to Google Drive, which needs a Google
  sign-in and the owner's approval; a PDF without the print window.
- **Wording between styles, later.** Instructions still say what the original
  board said ("in the answer boxes provided"). Then compare the boards'
  command words and keywords (state, outline, determine, suggest) and propose
  changes. Changed wording is authored work: show both versions, ask for
  approval, recheck the mark scheme and never overwrite the original.

## T6: Exam series

> Read AGENTS.md and T6 in roadmap/teaching.md. Design one mock series: all
> the papers a candidate sits for one syllabus and option, built and balanced
> together. Specify the series draft, how the current single draft moves into
> it, and one series view showing marks, time, repeated questions and syllabus
> coverage across the papers, with unknowns visible. Stop at the design and
> name the smallest first slice.

Owner idea, 23 December 2026: a teacher making mocks should not get only
grade boundaries or syllabus coverage paper by paper. The series is the unit
to design and balance; each paper is a part of it.

Today a library has [one exam draft](../webui/README.md#exam-maker), so a series
first needs several named papers kept together. In order:

- **Plan.** Start from a syllabus and option, with its components, marks,
  durations and weightings, or from a blank series. Unknown values stay blank
  for the teacher to fill in.
- **Series make-up.** Peep should know how a real series is built: which papers each
  option takes, their marks, time and weightings, what each paper tests (such as
  multiple choice, theory or practical skills), and how topics and assessment
  objectives are shared among them. Take the rules from the syllabus and the patterns
  from complete past series, using the paper make-up in [T0](#t0-exam-builder-mvp).
  Compare papers one candidate would sit together; variants are alternatives, not
  extra papers. Say when a past series is incomplete in the library.
- **Balance across papers.** Show which topics, question types, assessment
  objectives and demand each paper covers, what the series misses and what it
  repeats. Warn when a question or its source is used twice. A gap in one paper
  is not a fault if another covers it, unless the syllabus requires it there.
- **Adjust.** Suggest questions that fill a gap, and moves or swaps between
  papers. The teacher accepts each change; nothing is rearranged silently.
  An AI version follows [T7](#t7-ai-second-opinion).
- **Series boundaries.** Estimate boundaries for each paper and for the
  weighted total, following the [assembled-test constraints](../schema/grade-thresholds.md#later-boundaries-for-an-assembled-test-roadmap-idea-22-december-2026).
  A total is not the sum of paper boundaries unless the evidence supports it.
  Label every figure as Peep's estimate.
- **Echo exam** (owner, 25 December 2026). From one finished exam, make another that
  mirrors it: the same topics, marks, question types, difficulty and order, with
  different questions. Peep proposes a match for each question, says where the match is
  weak or none is left, and the teacher swaps or accepts. Useful for resits. It needs
  only the exam itself, not a series or a year plan. Later, echo a whole series.
- **Later.** Printing the whole series with its mark schemes.

The plan, repeat warnings and mark and time totals need only the Exam maker.
Coverage depends on [C4](discovery.md#c4-syllabus-explorer) and
[C5](discovery.md#c5-statistics-and-analysis); boundaries depend on
[M6](materials.md#m6-grade-thresholds). Report untagged questions as unknown,
never as uncovered topics.

## T7: AI second opinion

> Read AGENTS.md and T7 in roadmap/teaching.md. Take one calculation Peep
> already makes, the estimated boundaries in Grade thresholds. Design the
> compact summary of its result and reasoning that would go to the AI endpoint,
> the shared instruction, and the reply shown beside Peep's own answer. Give a
> size limit and show what is sent. Stop at the design, with one worked example.

Owner idea, 23 December 2026: wherever Peep calls an [AI endpoint](../webui/README.md#ai-endpoints),
the AI is not asked to decide from zero. It is told "here is what we did and
why; decide whether there is a better way".

- **Peep's answer first.** The deterministic result works without an endpoint
  and remains the default. The AI version is optional, for people who connect one.
- **One shared summary format.** Each feature supplies its result, method, inputs
  with sources, constraints, and known gaps or unknowns, already compressed.
  Build it from the values the calculation used, so it cannot drift from the code.
- **One shared instruction.** The AI may agree, adjust or propose another way.
  It says what it changed, why, and which supplied evidence supports it. Agreeing
  is a valid answer. Rules marked fixed, such as printed marks, are not negotiable.
- **Side by side.** Show both versions and their differences, with the AI's
  labelled. The teacher chooses; neither overwrites the other. Check whatever
  Peep can check, such as totals and question IDs, before offering the AI version.

Where it applies, in suggested order within each group:

| Feature | Peep passes | The AI may improve |
| --- | --- | --- |
| **Works today** | | |
| Boundary calculator (Grade thresholds) | Averages, spread, chosen deviation, cap, sheets used | Unusual years, choice of deviation |
| Exam timing (Exam maker) | Minutes per question from its share of marks and duration | Slow reading, drawing or practical work |
| Answer space and page order ([T5](#t5-page-aware-exam-layout)) | Estimated space, page breaks, mostly empty pages | Space per task, an order that fills pages |
| **Planned teacher tools** | | |
| Question suggestions ([T1](#t1-exam-maker), [T6](#t6-exam-series)) | The gap, candidates, ranking and exclusions | Better fit, variety, order |
| Exam make-up and series balance (T6) | Coverage, repeats, totals, unknowns | Swaps between papers, what matters most |
| Boundaries for assembled tests and series (T6) | Sources, how they were combined, weightings | Allowance for unusually hard questions |
| Wording between boards (T5) | Matched command words, proposed changes | Meaning lost or changed |
| Statistics ([C5](discovery.md#c5-statistics-and-analysis)) | Counts, denominators, unknowns | What the figures do and do not show |
| Syllabus links between editions ([C4](discovery.md#c4-syllabus-explorer)) | Text matches, reused numbers, reviewed links | Equivalent, broader or narrower meaning |
| Examiner comments to questions ([M5](materials.md#m5-examiner-reports)) | Printed references and matches | Comments with no clear reference |
| Remixed questions ([T2](#t2-explainer-and-remixer)) | Understood objects, recalculated values, checked answer | Clearer or fairer variants |
| Marking ([T4](#t4-marking-and-feedback)) | Verified key or scheme entry, rule result | Free text, as a suggestion for the teacher |
| **AI calls that exist now** | | |
| Suko | Linked scheme answers, what is partial or missing | The explanation |
| Report trends | Nothing yet; could count recurring questions and topics | The themes and changes |
| **Reading the source: order set by the decision below** | | |
| Syllabus readings, scans ([C3](discovery.md#c3-ai-document-review), [E4](extraction.md#e4-scans-and-independent-readings)) | Peep's reading, where there is one, and its diagnostics | Missed or misread content |
| Mark scheme links ([E3](extraction.md#e3-mark-schemes)) | Proposed links and unresolved entries | Unresolved entries |
| Partial figures and tables ([N2](native.md#n2-figures-and-diagrams), [N3](native.md#n3-tables)) | Native reading and why it is partial | Structure Peep could not settle |
| Document identity ([M1](materials.md#m1-supporting-document-identity)) | Proposed role, evidence, conflicts | Unidentified or conflicting files |

Not needed where there is one right answer or a safety rule: adding up marks,
finding exact duplicates, search filters, saving, merging and publishing.

Seeing Peep's answer pulls the AI towards it. Owner decision, 23 December 2026:
for syllabus readings and scans, where the AI is an independent check, it reads
the source first and sees Peep's result only afterwards. For mark scheme links,
partial figures and tables, and document identity, it gets Peep's reasoning from
the start, because its job is to settle what Peep could not.

## T8: Question simulations

> Read AGENTS.md and T8 in roadmap/teaching.md. Choose one motion or circuit
> question whose values and figure are completely read. Design a simulation of
> that question's own events: what is shown, which values come from the question,
> which are calculated or assumed, the controls, and how answers stay hidden
> until asked for. Say what is missing for a second question. Stop at the design.

Owner idea, 23 December 2026: most simulations online explain a topic in general.
A student should see the events of the particular question in front of them:
this trolley, with this mass, on this slope, and what happens next.

- **From the question.** Use its objects, values, labels and figure, with each
  step linked to the part it belongs to. Mark calculated and assumed values, such
  as "no friction". Never invent missing content or correct a deliberate error.
- **Two kinds.** A visualisation plays the events step by step. A simulation also
  lets the student change a value and see the result. Start with step by step.
- **Controls.** Play, pause, step, scrub and replay, with matching graphs and
  readings moving in time. Give a still-frame and text version for reduced motion,
  keyboard and screen-reader use.
- **Answers.** Do not give the answer away: hide values the question asks for until
  the student chooses to reveal them or has answered.
- **Reusable models, not one-off code.** Peep holds checked models, such as motion,
  circuits, waves or particles; the question supplies the settings. The AI may
  propose the model and settings ([T7](#t7-ai-second-opinion)), but Peep validates
  them and does the calculation. Do not run code written by the AI.
- **When not to.** Offer none if the question has no events to show, a needed value
  or figure is only partly read, or no model fits. Say why.

Good first subjects: motion and forces, circuits, waves, then rates of reaction,
titration, transformations and moving points in maths. A [remixed](#remix-levels)
question reuses the model with its new values. Suko could open the simulation at
the step a student is stuck on.

**Noted for later, not to be built now (owner, 24 December 2026):** the open source
[Ray Optics Simulation](https://github.com/ricktu288/ray-optics) for a future revision
package, where a student explores lenses, mirrors and refraction. It works out
where rays go, so it must not redraw exam figures: many are not to scale, show wrong
rays on purpose or leave the ray for the student. Copies of the project state Apache
2.0; check the original licence file, size and browser delivery before adopting it.

Depends on complete native values and figures ([N1](native.md#n1-proof-bank),
[N2](native.md#n2-figures-and-diagrams)). This is the interactive, in-Peep side of the
[animation direction](../schema/native-formats.md) already recorded there, where
Manim makes rendered videos; both should share one description of the events.

## T9: Scheme of work

> Read AGENTS.md and T9 in roadmap/teaching.md. Design a year plan for
> one syllabus: its units, when they are taught and the exams set along the way.
> Show how the plan gives each exam its make-up, and one year view of overlaps,
> repeats and gaps, with unknowns visible. Stop at the design and name the
> smallest first slice.

Owner idea, 25 December 2026, for near the end of the roadmap: teachers define their own
curriculum, and that decides what their exams contain through the year. The whole year
can then be checked for overlap and repetition.

**First slice built** (26 December 2026; [guide](../webui/README.md#scheme-of-work)): units in
order with topics from any saved syllabuses, class material, revision and exam series after a unit,
questions filtered to what has been taught and not yet used, suggestions, and repeats and early
topics pointed out. Kept in the browser and in files, so no schema change. Tried in a browser on
4,109 questions of 0654. Topics are known only for tagged questions: so far the 2025 papers of 0654.
Added the same day: tests on whole units with topics left out or added, and lists and suggestions
matched to the type of paper; then marks from each type of question, a time for each paper, and tests
and material on chosen syllabus points. Then warnings on parts of older questions whose content the
2025 syllabus of 0654 no longer has, for the 2022 to 2024 papers.
Not built: dates and teaching time beyond a free text, a share for new and earlier topics, balance
across a series, echo exams, marking a repeat as meant, and storing schemes in the library (schema
change, owner approval needed).

- **Plan.** The teacher groups syllabus topics into units, in teaching order, with dates
  or terms and teaching time. A plan covers one year, may draw on several
  syllabuses, and can be copied and changed for the next. It never changes the
  syllabus itself.
- **Exams from the plan.** Place tests, end-of-term exams and mocks in the year. Each
  one's proposed make-up comes from what has been taught by then, with a share the
  teacher sets for new and earlier topics. The teacher can change any of it.
- **Year check.** Across all the year's exams, show questions and sources used twice,
  near-identical questions, topics tested too often, too little or never, topics tested
  before they are taught, and the balance of assessment objectives and difficulty.
- **Repetition on purpose.** Returning to a topic is good teaching; reusing a question
  is usually a mistake. Keep the two apart, and let the teacher mark a repeat as meant.
- **Echo exams.** Any exam in the year can have an [echo](#t6-exam-series), for a resit
  for example. The year check expects its topics to repeat.
- **Changes.** When a unit moves, show which exams it affects. Never change an exam that
  has been made or sat.

### Opening a scheme's paper without loading the library

Design, 31 December 2026; not built. On Hosted a scheme's paper still loads every question
(`fullIndex`), which takes most of a minute. The list must keep offering every question.

**Why it can be small.** What a scheme says of a question (`question.plan`) comes from tags in the
scheme's syllabuses, from those syllabuses' papers, or from use in the scheme. For any other question
the answer is always the same: topics not known, nothing outside the syllabus, not used. So Peep reads
the scheme's own questions in full and leaves the rest in the paged list.

**The scheme's own questions** are those tagged in the syllabuses of the scheme or of the types its
papers take, those in these syllabuses' papers, and those its papers hold. On the backup of 31 December
(warm disk, local reads):

| Syllabus | Questions | Tags | Facts and wording | Sent, compressed |
|---|---|---|---|---|
| 0625 | 11,727 | 42,151 in 0.5 s | 2.0 s | 1.7 MB and the tags |
| 0654 | 10,846 | 79,147 in 0.8 s | 2.0 s | 1.9 MB and the tags |

That is about 5,000 disk reads, so on Hosted the server does them in one request, as it does for
the syllabus points (`catalogue-worker.mjs`). Expect a few seconds, more on a cold disk; not measured there.

1. **Read.** One operation, `scheme`, returns `topicTags` and these questions' facts and wording. It is read
   when a paper or the scheme page opens and kept until the library's next save *and* the next opening:
   imports save several times a minute and must not reload it.
2. **Mark.** `plan-view.js` keeps its code. Its `questions` become this set. `likeness`, `usualMix`,
   `usage` and `partsThatFit` then give the results they give now, as none looks beyond it, except the
   general type "multiple choice or written" (step 3).
3. **List.** The four scheme filters become a set of question IDs that the page's query takes. "Now",
   "earlier", "later" or "parts" list only IDs in the set (`place.questions` does this already). "Not
   known" and "not used yet" list everything except some IDs: a new `except`. Both must combine with a
   branch, a search and the ordinary filters. A general paper type uses the list's own type filter.
   Counts: the set is counted in the browser; "not known" is the page's total less the set's.
4. **Suggest.** Candidates always have a known topic, so they come from the set, never from a page. The
   ordinary filters run on it as they do in the full list; a search asks the index which of its IDs match.
   Filters the paged list does not offer stay unavailable, as elsewhere on Hosted.
5. **Exam.** Its questions are read by paper, as for an exam outside a scheme (`examQuestions`), and take
   their marks from the set. `pagedExam` then holds for schemes too.

**One difference.** A question from another syllabus with the same wording as one already used is hidden
now by "Not used yet". It would be listed, and marked as used when its page is shown. Suggestions are
not affected.

**Order.** (a) the read, and the scheme page and an open paper's warnings on it; (b) list filters and
counts; (c) suggestions and exchanges, then `fullIndex` goes from this path. Release them together: until
(c), a paper needs the whole library. Local folders keep their working set. No schema change, no version bump.
**Done when** a 0654 paper on the full backup gives the same filter counts, make-up and suggestions as the full
load, apart from the difference above, and Hosted opens it in under 5 s with imports running.

Depends on the topics, mapping and question tags of [T0](#t0-exam-builder-mvp) and on
several exams kept together ([T6](#t6-exam-series)): T6 balances the papers of one
series, T9 the whole year. Untagged questions count as unknown, never as gaps. Storing
plans needs a schema change, with owner approval. This plans exams; it is not a learning
management system: no classes, students, attendance or results. Not to be confused with a mark scheme.

## T10: Questions for thin syllabus points

> Read AGENTS.md and T10 in roadmap/teaching.md. For one current syllabus, list the
> points with too few questions to set a test from, then design how suitable questions
> are made for one such point from very few examples. Stop at the design and name the
> smallest first slice.

Owner idea, 26 December 2026. A question bank is the history of a syllabus: the syllabus
keeps changing, and tests are made from every past paper, so past papers are tagged with
the points of the syllabus taught now, whatever edition they were set on. Where the
current syllabus has a point with few or no past questions, Peep should be able to offer
suitable ones. Routes the owner named: translating questions from other exam boards,
adapting questions from other syllabuses, and a model that understands the style of the
exam. Depends on question tags ([T0](#t0-exam-builder-mvp)), on links between related
syllabuses ([C4](discovery.md#c4-syllabus-explorer)) and on the remixer
([T2](#t2-explainer-and-remixer)). A made question is marked as made, with its source,
and never mixed unmarked with printed exam questions.

## T11: AI across Peep

> Read AGENTS.md and T11 in roadmap/teaching.md. Do the first unfinished step of
> the order of work, and nothing beyond it. Reuse the endpoint settings and
> `llm-client.js`. Peep's rule-based result must keep working without an endpoint.
> Ask the owner before any schema change.

Owner request, 29 December 2026: list the places where Peep can use the connected AI,
give them a tab of their own that explains and opens each one, and warn when the chosen
AI is not up to a task. [T7](#t7-ai-second-opinion) says how a request is put together
and holds the full list of features it may improve; this thread owns the shared parts
and the order.

### Places

| Where | What the AI does | What it needs |
| --- | --- | --- |
| **Built** | | |
| Suko, beside a question | Explains, gives hints | Sound subject knowledge |
| Examiner reports: trends | Finds what recurs over the years | Long reading |
| Examiner reports: difficulty | Rates comments the phrases leave open | Judgement, exact quotes |
| Syllabuses: read a PDF | Turns it into topics and points | Long, exact output |
| **Next** | | |
| Assessments: exam building | Chooses among Peep's suggestions (below) | Judgement, exact IDs |
| Questions: Remix button | Writes a variant with its answer (below) | Strong subject knowledge, exact working |
| Syllabuses: tag questions | Proposes syllabus points for review | Judgement, exact IDs |
| Syllabuses: compare | Same, broader or narrower meaning ([C4](discovery.md#c4-syllabus-explorer)) | Judgement |
| Assessments: Balance | Explains gaps, proposes swaps | Judgement |
| Grade thresholds | Second opinion on boundaries | Careful reasoning |
| **Later** | | |
| Assessments: student guide | Drafts for the teacher to edit | Strong writing and subject knowledge |
| Scheme of work ([T9](#t9-scheme-of-work)) | Proposes order and timing | Judgement |
| Mark schemes | Links answers Peep could not place | Exact IDs |
| Catalogue | Identifies unknown files | Short reading |
| Partial tables, figures and scans | Proposes a repaired reading | Reads images |
| Marking ([T4](#t4-marking-and-feedback)) | Suggests marks for written answers | Very strong model |

No AI for adding up marks, finding exact duplicates, search, saving or publishing.

### The AI tab

- In the sidebar under Grade thresholds.
- **Top:** the current AI, whether it runs on this computer or online, **Check this AI**,
  and a link to Settings.
- **Below:** a card for each place that works: what the AI does, what is sent, where the
  result goes, roughly how long it takes, whether the current AI suits it, and **Open**.
- A planned place gets no card until it works.
- One shared list describes each place and its needs. The tab and the warnings both read
  it, so they cannot disagree.

### Is this AI good enough?

A model's name or size does not show how good it is. **Check this AI** runs a few short
exercises with known answers: keeping to a format, copying a quote exactly, judging
comments, reading a long text and reading an image. Results are kept in the browser for
that endpoint and model. Each place then says one of:

- **Suitable:** no warning.
- **May struggle:** what went wrong, such as "copied quotes wrongly in 2 of 5 tries", and
  what to check in the result.
- **Not up to this:** why, such as "cannot read images, so it cannot read scans".
- **Not checked:** Peep has not checked this AI yet.

**Use anyway** stays available unless the task is impossible for that AI. Passing does not
prove an answer right: results stay labelled as AI, and the teacher approves them.

### AI exam building

Owner request, 29 December 2026: a layer of non-deterministic decisions on top of the
rules, which still go first.

1. **Rules.** The current suggestions list the questions that fit the syllabus, marks and
   make-up, without those already used.
2. **AI.** It gets that list with Peep's reasons and the teacher's request in words. It
   picks, swaps and orders, with a reason for each choice.
3. **Check.** Peep confirms that every question exists, the marks add up and nothing
   repeats. A failure goes back to the AI, up to three rounds.
4. **Teacher.** The rules' version and the AI's are shown side by side. The exam changes
   only when one is accepted.

**Try another** gives a different selection, and a version can be kept. If the AI fails,
the rules' version is still there.

### Remixing

The levels and safeguards are in [T2](#remix-levels).

- **First: one Remix button** on a question, with fixed defaults: new numbers and a new
  story, testing the same knowledge with the same marks and parts. It writes the question,
  answer and mark scheme; the AI then solves the new question separately, and Peep warns
  when the two answers disagree. It is shown beside the original, labelled as a remix with
  "Check the answer before using it", and added only when accepted. At first only
  text-only questions that Peep has read completely. Remixes stay in the exam draft;
  keeping them in the library needs a schema change, with owner approval.
- **Later: a Remix workspace** with a framework of its own. The teacher chooses the type
  of remix, or **Surprise me** picks one at random from the types allowed that suit the
  question. It can remix a whole exam, carrying changed values through to later parts.
  Diagrams, graphs and tables follow [N1](native.md#n1-proof-bank) evidence.

### Order of work

1. The shared list of places, the AI tab, **Check this AI** and the warnings.
2. AI exam building.
3. The Remix button.
4. Syllabus tagging, then comparison.
5. Balance, then grade thresholds.
6. The Remix workspace, then the other later places, one at a time.

## T12: Peep in the terminal

> Read AGENTS.md and T12 in roadmap/teaching.md. Design the commands and the
> first slice below. Use the browser's own exam and scheme of work code; do not
> write a second version of it. Ask the owner before any schema change.

Owner request, 30 December 2026: a full command-line interface, where a teacher can set
the scheme of work and the rest, and have exams made, without leaving the terminal.

What it could look like (names not decided):

```
peep sow show 0654
peep sow edit 0654
peep exam make --sow 0654 --after "Unit 3" --paper 4 --marks 40 --avoid-used
peep exam show mock-1
peep exam swap mock-1 5
peep exam export mock-1 --format docx --mark-scheme
```

- **Scheme of work.** Show, edit, import and export units, tests and exam series
  ([T9](#t9-scheme-of-work)). Editing opens a readable text file, checked when it is saved.
- **Exams.** Make one from a scheme of work or from chosen topics, marks, time and
  make-up. Show it with the reason for each question, swap or reorder questions, see its
  balance and warnings, and export it with its mark scheme.
- **Finding things.** Search questions, list syllabuses and topics, and see import progress.
- **Two ways to use it.** Commands with options, for scripts and repeated exams, with
  `--json` output; and a guided mode that asks one question at a time. AI exam building
  ([T11](#t11-ai-across-peep)) becomes an option once it works in the browser.
- **Same rules as the browser.** The same choices give the same suggestions and warnings.
  An exam or scheme started in one opens in the other.

What stands in the way:

- **Drafts live in the browser.** Exam drafts and schemes of work are kept in browser
  storage, which a terminal cannot reach. Start with files that both can open; keeping
  them in the library needs a schema change, with owner approval.
- **Some exam code expects a browser page.** Layout, preview and the document files need
  separating from the page, or a hidden browser to run in, as the Hosted importer has.
- **The library may be in use.** Go through the Hosted server where there is one, so a
  command never competes with an open tab or an import. Reading must not stop either.

Order of work:

1. Read only: list syllabuses, search questions, show a scheme of work from its file.
2. `exam make` from a scheme of work file to an exam file the browser opens.
3. Show, swap and balance.
4. Export to Word, OpenDocument and LaTeX, with the mark scheme; then PDF.
5. Guided mode, then AI exam building.

Depends on the exam builder MVP ([T0](#t0-exam-builder-mvp)) and T9. `peep-progress` and
`tools/whiskers.mjs` are separate operator tools and stay as they are.
