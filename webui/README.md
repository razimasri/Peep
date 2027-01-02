# Peep Web UI

Peep is a recursive acronym: **PEEP** = Pedantic Exam Examining PEEP.

Open an existing Peep library or create one in an empty folder. Peep opens the
Questions workspace for that folder. Browse questions in the Explorer, search within a
branch or across the library, and select a result to see its preview, mark scheme
and original PDF. Catalogue opens on Files & assets across the library. Coverage & processing
shows the whole library by exam series, syllabus and paper, with details for inspection. Use Assessments to
assemble and preview an exam from library questions.

## Exam maker

**Undo** and **Redo** keep up to 50 draft changes during this editing session.
Rebuild is one change. Close the preview to undo layout changes. Opening another
paper starts a new history. **Collections** in Questions holds Favourites and
named lists independently of exams. **Save to collection** keeps the whole
question by source and label; adding it to an exam uses its current reading.

Assessments shares the Questions search, filters and selection but keeps its own
box layout. Drag a whole result to a gap in the bottom timeline or use **Add
selected**. In Preview, focus a part or turn on **Multi-select parts** and
choose several. Drag a selected part or **Add to exam** to the timeline, or
click **Add to exam** to append. The question title restores the whole question.
Shared prompts remain, but only selected branches contribute marks and answers.
Dropping the same selection again moves it. Select a
card to inspect the question without clearing your search. Move cards by dragging,
with the arrow buttons or with Alt+Left/Right; remove with × or Delete.

**Balance**, above the timeline (`exam-balance.js`), shows what the exam is made of: source
syllabus, Core or Extended, how often each letter is the correct answer and the key in order,
questions used twice or with the same wording, and each question's unknowns. Answers come from
linked mark schemes and are not checked. Command terms are read by rule from the wording. Difficulty comes from
examiner reports where a question is tagged (see Examiner reports), and is otherwise an estimate from the wording
and marks of each part (`question-demands.js`, `question-difficulty.js`); subjects, topics and
assessment objectives come from syllabus tags, approved or proposed (`syllabus-tags.js` `examTopics`). Nothing is saved.

**Preview exam** shows the paper or linked mark-scheme entries in timeline order.
When the paper contains equations or diagrams, **Check equations and diagrams**
opens automatically. Compare each item with its original PDF region and choose
**Looks right**, **Needs attention** or **Skip**. Reopen the checklist from the
paper toolbar. A writable authoring library remembers decisions for unchanged
items. Without a stable fingerprint or writable authoring storage they apply
only to this preview. They do not block printing or approve whole questions.
**Quality** shows the number of applicable checks without warnings. The print
button opens the same checklist for numbering, page breaks, assets, marks,
linked answers, repeats, balance and outstanding reviews. Warnings are not a
ban on printing or a guarantee of correctness.
**Combined** is a teacher copy for printing or saving as PDF. Each question is followed
by its linked answers, including multiple-choice answers, with missing links flagged.
**Student guide** adds commentary after selected questions. Choose a question and
**Review guidance…** to write a note or explicitly send the selected parts, figures
and linked answers to the default AI endpoint. Check the draft against the source,
edit it and approve it for printing. AI-assisted notes are labelled; no mark scheme
is printed in this view. Notes last only until preview closes; print or save as PDF
before closing. They are not saved in the exam file or the bank.
**Download → Exam package (.zip)** includes the chosen linked versions,
separate student papers and teacher keys, statistics and exam files. Approved
guidance from this preview goes in its own folder. Inserts and covers are
separate images. Keep the Teacher folder private.
**Covers & inserts** takes physical pages from imported candidate PDFs, for example
a periodic table or chemical-test notes from an original paper. **Suggested references**
checks the pages Whiskers identified in the selected papers against their original PDFs,
five papers at a time. Identical printed pages share a checkbox; other versions stay
separate. Choosing a page is optional, and a missing suggestion does not rule out
manually adding a page. Pick a front cover,
reference pages in reading order, or a back cover. These are unnumbered and excluded
from the separate mark scheme. Drafts and saved exam files keep source hashes and page
numbers, not the PDF bytes. Missing or changed originals must be restored or removed
before printing.

**Booklet** previews the front and back of each folded sheet. Padding to a multiple
of four goes before the back cover. Print landscape, duplex, short-edge flip, at
100%, one side per page; do not apply the printer's own booklet option. Use Print
or save as PDF for booklets and inserts. Editable downloads remain available for
the separate, ordinary paper and mark scheme without inserts.

The paper is laid out on real pages (`exam-pages.js`): breaks are chosen from measured
heights so that a part keeps its marks and answer space, a figure its caption and a choice
its stem; long paragraphs, tables and answer spaces split between lines, and spare room goes
to the answer spaces of the page. The toolbar says how many pages there are and which are
mostly empty. When a later question may fit, the preview suggests a move within
the same printed section, without crossing forced page breaks. Only the **Move**
button changes the draft. **Keep order** dismisses suggestions until you reopen
the preview, for example to preserve Biology, Chemistry and Physics order. **Style** (`exam-style.js`) sets every question as Cambridge or IB papers do,
or each as its own board does: number, part labels, option letters, where marks stand, and
dotted lines, open working or a ruled answer box. It is visual only; wording, marks and order
never change. The one exception is numbering (`exam-figures.js`): figures and tables, and every mention
of them in the question and its mark scheme, take the exam's question number ("Fig. 5.1" becomes "Fig. 3.1");
a mention of a figure the question does not hold keeps its number, and the toolbar says so. **Answer space** is sized *As the original*: `exam-space.js` measures the lines
and open working from the stored positions of the source's answer rows and text. Where the
source shows none (a separate booklet) or the room is unclear, and with *From the marks*, it is
estimated from the marks and wording. A calculation gets at least a line for each mark and two more,
above its answer, and spare room on a page goes first to the answers with least for their marks.
**Amount** scales either. **Reading** can
set the paper with wider spacing for dyslexic readers, and text goes up to 24 pt for large
print. **Paper heading** adds a school, lines for name, class, date and mark, the time allowed
and instructions; the school is remembered in this browser. These, margins, paper
and a new page for each question apply to the exam; the buttons in a question's margin set its own page break and answer space. These
choices are saved with the draft. **Print or save as PDF** prints the same pages.
**Download** makes an editable file of the document shown, question paper or mark scheme: Word
(`exam-docx.js`; Google Docs has no file format of its own and opens this one from Google Drive),
OpenDocument (`exam-odt.js`) or LaTeX with its figures (`exam-latex.js`). `exam-document.js` reads
the styled questions before their page breaks, so wording, numbers, marks and answer space agree
with the preview; the program that opens the file chooses its own page breaks. Simple formulas
become text, others Word or Writer equations (`exam-math.js`); LaTeX keeps the stored source.
Word uses editable cells for complete, non-rejected native tables even when the preview
shows the printed page. Other printed tables and figures are pictures at 300 dpi.
A symbol Whiskers could not read is drawn
from its stored shape (`unread-symbol.js`) wherever its text or formula appears, and is a small picture on the
baseline in these files. `exam-flow.js` holds the
paragraphs and tab stops Word and OpenDocument share.
In the mark scheme, two or more questions whose linked answer is one letter share a single answer key.
Above it, on the front, `exam-boundaries.js` suggests grade thresholds for the exam: for the marks taken from
each paper, the estimate of the Grade thresholds workspace, with the margin chosen there for that syllabus. It
uses saved sheets and IB subject reports only, says it is an estimate, and can be turned off; without thresholds or marks it says why.
Expand fills the window; Restore returns to the popup. Unknown marks are reported
separately. Minutes are estimated per selection from its share of the source
paper's marks and duration, then summed. Missing timings are flagged.
A directly opened local library has one exam draft in its authoring file (see
[Authoring storage](#authoring-storage)). Hosted keeps using its browser draft;
a read-only folder copy keeps its draft only in this tab.

**Save to file** and **Open file** (`exam-save.js`) keep an exam outside the browser or move it
to another. The file holds the title, layout and which questions, not their text. Each question
is found by its original PDF's hash and its number, so the file also works in another library
that has the paper; one that is not there stays in the timeline as unavailable.
If a saved revision is gone or could not be verified in this library, Peep says
it is showing the current version. The
timeline and Balance use that version's marks, counting only the selected parts.
If those parts cannot be found, their marks are unknown. The saved reference
still pairs the original revision with its own marks.

## Scheme of work

**Scheme of work** (`plan-view.js`, with its rules in `teaching-plan.js`) lists units in teaching
order. A unit holds topics, or single points of them, from any saved syllabuses, and a topic can
return in a later unit. A unit has class material, revision, and tests or exam series; a series can
start with the papers of a syllabus route. Each covers its unit, everything taught up to there, or
chosen points, as for a test in the middle of a unit.

A **test on several units**, such as an end-of-year test, sits between units and holds papers and
revision of its own. It covers whole units, all those before it at first. Topics can be left out or
added; only these differences are kept, so a later change to a unit reaches the test. Its questions
must be wholly on its topics.

Each paper has a time, which starts its **Time allowed**, and one section or several. A section has a
name, so many marks, topics of its own among those covered, and one type of question: any, multiple choice, written, or that of a paper of the syllabus, such as 20 marks from
Paper 4 on P2 and then 20 from Paper 6 on P1 and P2. The sections are printed with headings while the
questions follow their order. "From Paper 2" means the same component, with the format
and tier that component has in its newest year, as papers are renumbered (`likeness`).

Opening one of its papers shows it in Assessments in place of the browser's exam draft, which
returns with **Leave this paper**. The list is then filtered to questions on the topics taught by
then, not used elsewhere in the scheme and of the paper's type; these are ordinary filters, set
aside outside Assessments. **Suggest questions** adds unused whole questions from the list,
as near the marks set as they can come, spread over the topics, from the
newest papers for exams and the oldest for other material. A question counts as used if another
paper of the scheme has it or the same wording. Repeats and topics not taught yet are pointed out,
never refused.

What it chooses (`question-choice.js`) is weighed by marks: toward the paper's make-up, spread over
syllabus points, and above all no skill asked for twice: the same command term on the same point, in two questions. Skills that do repeat are named on the
paper, and **Exchange** puts a question of the same marks in place of the later one.

**Make-up** (`exam-mix.js`), on each paper and above the open one, sets the share of marks aimed for of
each assessment objective, topic, command term and difficulty, beside what the paper now has. It starts
from the usual values: objectives from the syllabus's weightings for the paper type, or where it has none
from recent papers, as for the rest: papers of the same type in the newest three years held. A paper of several types blends
them by marks. Only the teacher's changes are stored, with the paper; the other shares are scaled to fit.
Each part can be ignored, followed or followed closely. It is an aim: the unused questions may not allow it.

Few Paper 4 questions are wholly on one topic, so a question also counts by its parts (`partsThatFit`):
the list keeps those with "Only some parts fit", and where whole questions do not reach the marks,
repeat a skill or stray from the make-up, suggestions add just the largest parts whose tags all fit. If nothing fits, the message names the
search and filters that narrow the list.

A part on content its syllabus no longer has is marked in the list, on the paper and under the
question in the Preview ("Not in the syllabus now"). Suggestions take such a question only where the
others cannot make up the marks, or takes its other parts. The marks come with tag files
([`outside`](../schema/ai-document/README.md)); a part without one is not known to be in the syllabus.

Topics come from syllabus tags, proposals included, read by the worker's `topicTags`. A tag on
another edition counts where the topic or point has the same address and title. Untagged questions are
"not known". Schemes use the same authoring file as the exam draft. They can still be
saved to a separate file and change neither the syllabus nor the questions.

### Guided and Classic

A **Guided | Classic** switch on Assessments and the Scheme of work is kept for the browser
(`peep:mode`). In Guided, Assessments opens on a first page with two choices: a test from the scheme
of work, or a **one-off exam**. A one-off exam is a scheme marked `single` with one unit and one
paper, so it has topics, sections, a make-up and suggestions like any other paper; the scheme list
leaves it out. Its page, **Exam structure**, asks what it is on and how it is made up before its
questions are chosen. The exam planner without a structure stays behind a button on the first page,
and Classic shows the pages as before.

**Generate exam** on a new one-off structure opens the paper and selects
questions from the filtered list for the marks in each section. Known component
timings favour a pace close to the requested minutes per mark; timing is an
estimate, not a limit. In **Make-up**, moving a topic slider redistributes the
remaining marks proportionally. **Save template** keeps the topics, sections,
time, weights and layout without questions, inserts or recordings. Use or edit
the template from the first page of Guided Assessments.

**Avoid other saved exams** checks other series, one-off exams and the planner
draft in this library, not whether a class actually sat them. Swap ranks options
by marks, shared content and difficulty. Peep also checks whole questions for
similar wording using overlapping word pairs, not semantic equivalence.
**Versions** proposes B or B and C alongside the current paper, matching marks,
type and section and favouring similar topics and difficulty. Review the matches
before adding them as separate one-off exams. No version is added if a slot
cannot be filled. Reattach any audio and inserts each new exam needs.
**Compare versions** puts the linked papers side by side by marks, difficulty,
tasks, topics and question position. **Coverage** (also available from Balance)
shows tagged syllabus points and objectives by question and part, distinguishing
proposals from approvals.

Use the **Task** selector in a section independently of paper type. For example,
choose Paper 6, **Plan an investigation** and 7 marks on the task. The section
total is separate: a three-mark plot may be part of a 13-mark question. The
filter **Task type** finds questions containing a matching instruction. Expand
**Task types** in Preview to check the wording and marks. These are English
wording clues, not manually verified labels.

In Guided, an open paper is shown as **cards by section** (`drawPaper` in `plan-view.js`), each
section with its marks and a gap to fill. A card has **Swap** (up to three other questions of the
same or nearly the same marks, chosen like suggestions), **Keep** (the paper's `kept` keys, which
**Rebuild** leaves alone), move and remove. Beside the cards a **Check** list says in sentences what
is right and what is not, each fault with its fix where there is one. Classic keeps the one-line
banner and the planner track.

The **Year view** (`plan-year.js`) on a scheme lays units and tests over weeks. The scheme's
`calendar` holds the user's own periods (terms, semesters, any names and lengths) and markers (data
drops, reports); a unit keeps optional `start` and `weeks`, a test its `start`. Units need not fit
the periods, and a test can stand outside every unit. A unit without a week is shown after the one
before it, dashed.

## Authoring storage

Opening a local library with direct folder access also opens **authoring.sqlite**
at the root of that folder. Back up this file separately from the source bank:
it holds the draft and schemes and is not included in source-bank exports.
Hosted keeps the same file at the library root. Database backups include a
separate `.authoring.sqlite` sidecar when present; restoring a source bank
does not overwrite current authoring. Read-only folder copies are tab-only.
No source-bank schema or publication is involved.

The [v1 schema](authoring.sql) has its own SQLite application ID and version.
It stores a draft, ordered scheme records (including their papers), and
current/open selection. The JSON records inside SQLite use the editor's existing
shapes; they do not contain question text or extraction records. Future authored
or remixed questions belong here, but v1 does not store them. AI readings of
originals still belong to the source bank.

**Listening clips** in the exam planner lets an author select time ranges
from recordings in the open library, reorder them, adjust their start and end, and preview them individually or in
order. **Download WAV** joins the saved ranges in order without extra pauses
or an announcement. The draft or scheme paper saves the edit list; the exam
file carries that list, not the audio. Preview and WAV export check the
recording’s hash before using it and never change the source file.

For new recordings that Hosted matches to a printed transcript during intake,
the local listener also runs timestamped speech recognition. Peep proposes a
span only when adjacent, unambiguous question cues agree in both the printed
transcript and the timed output. A range of questions can share one clip.
The planner shows proposed ranges beside their source question labels and lists
questions without a unique range. Preview or add a range individually, or
use **Add proposed clips** to add all in exam order. A shared range appears
once, and adjusting its times does not cause the proposal to be added again.
Unmatched questions can still use manual clips. A timing failure does not reject an otherwise verified
recording. Existing recordings are not processed in bulk.

**Assets** lists recordings and source PDFs for a selected syllabus and type,
50 at a time. It shows alignment status without opening the audio. The planner
looks up recordings for the papers in the exam rather than loading the catalogue.

In **Assets**, **Recut pages** on a source PDF downloads selected physical pages
in the entered order, without changing the original. The PDF export is a
derivative; saving a reusable page-cut recipe with the authored paper is still
future work.

For a listening paper, Peep could draft an opening announcement from the exam's
title, time allowed and teacher-approved listening instructions. The teacher
can edit the script, then generate and preview its spoken audio before placing
it ahead of the clips. Keep the script and generated audio with the authored
paper, separate from the source recording. If the paper changes, flag the
announcement for review rather than silently replacing approved audio.

On first open Peep copies the old browser draft and schemes for this folder,
using the source bank to recover original PDF hashes and printed question labels
from legacy IDs. It does not edit or remove either browser key. A published
authoring file always takes precedence, even if its draft or scheme list has
since been cleared. A failed transfer can be retried by reopening. Saves
serialize across tabs and check the file's publication ID before replacing it;
if another tab saved first, export unsaved work and reopen rather than
overwriting that save.

A reference stores the original PDF hash and printed question label; no match
or multiple matches leave it unavailable. Part paths, layout and saved marks
travel with the reference. Revision IDs are local pins scoped to the source
folder's browser identity and question key, not portable IDs. Moving the file to
a different source-bank opening may resolve the question without resolving its
pin; Peep reports the fallback and keeps the original pin and its marks.

## Application architecture

`index.html` hosts the shared navigation, toolbar and workspace regions. Hash links
switch between Questions, Catalogue, Assessments, Scheme of work, Examiner reports, Grade
thresholds and Settings. Examiner reports and Grade thresholds show one syllabus at a time
(`series-workspace.js`: the chooser and the teacher's own list, kept in the browser).
Grade thresholds (`threshold-view.js`, `threshold-stats.js`, `threshold-chart.js`)
shows published thresholds over time, their averages, and estimated boundaries for a
teacher's own test: the average plus a chosen number of standard deviations, capped at
the highest on record. Examiner reports (`report-view.js`) reads each report's text from
its original when opened, and saves only difficulty tags; papers and questions are collapsible, and a
search opens what it finds. Its **Trends across years** panel (`report-trends.js`) asks the
default AI endpoint what recurs and what has changed over the past years, for the paper and
sections chosen. It shows the size before anything is sent, reads long selections in parts
(small ones for Ollama, whose context silently drops the rest), links each cited source to
its passage, crosses out sources that were not sent, and keeps the result in the browser.
**Tag questions by difficulty** (`report-tagging.js`) saves how candidates did on each question,
with the examiner's sentence, in `question_performance`: published percentages, how many chose
each option, and ratings from stock phrases (`report-difficulty.js`; 75% right or more is easy,
below 50% hard). An option asks the default AI endpoint about the comments no phrase settles; a
rating is kept only with words the examiner wrote. Running it again replaces its own phrase
ratings, never a person's. The question shows “Examiners: hard, 12% right” and any
reported option percentages, grouped by report and part. Missing percentages
are not inferred. Balance and
the exam make-up use it. Neither workspace needs the full question index, and
both are kept out of the question's study aids. `app.js`
keeps the shell, searches, filters, selected question and related-material panel in
the same tab. Workspace navigation keeps those settings and any current jobs.
Links from a source or a completed import intentionally focus the relevant paper or
document.

`intake.js` owns the import dialog and jobs. Its phase distinguishes review,
streaming and publication within a stream, so read-ahead does not make the
library idle between batches. Changing libraries stops discovery and waits
for old checks to finish before closing their library. `intake-review.js`
handles eligibility and duplicates, `intake-viewer.js` follows Hosted jobs,
and `activity.js` owns Activity. Through `extraction-client.js`,
a module worker (`js-extraction-worker.js`) runs Whiskers (`whiskers/`) for
identification, extraction and private candidate preparation.
`library-storage.js` and `revision-preflight.js` verify the repository and commit
the selected folder's SQLite file. `whiskers.js` schedules background
maintenance. `library-worker.js` owns the open database, through `library-client.js` on
the page and `sqlite.js` for reading it in pieces. `browse-questions.js` supplies
the list and materials. The worker and Whiskers read revision details through
`question-rows.js`; intake and maintenance share `series-rank.js`. Neither
shared module needs the page or browser storage. See the
[library publication contract](../schema/library.md).

## Development extraction corrections

Alpha 0.9 uses JavaScript on all hosts. Sources and Catalogue expose
**Re-extract**, which replaces the saved extraction in one step and then offers
**Revert**. Identity and protected-revision holds remain explicit. Saved questions
also expose **Enable debugger** when developer mode is off.

The debugger is enabled by default in this testing alpha. Open a question's source
debugger directly. Turn it off in **Settings → Developer mode** (`?developer=0`);
turn it back on there or with `?developer=1`.
The question overlay colours PDF.js glyphs and lines by their position in saved
regions. This is a spatial comparison, not proof of extractor ownership. Missing
glyph outlines use ink underlines when bounds exist. Toggle **Bounding boxes**
for region boundaries; answer spaces always retain numbered outlines.

Hover or focus to see a group. Click or press Enter to edit one object, choosing
among overlapping targets if needed. Check multiple roles (e.g. MCQ answer and
Diagram), choose or type a group, clear it to ungroup, and optionally record an
owner, reason or discard intent. **Apply draft** records the change; Escape
dismisses the popup. **Undo** reverses the last recorded change across pages.

**Raw evidence** exposes individual PDF.js text runs, paths and images.
Use **Select characters** for an individual glyph, or open a text object's
**Reassign characters to maths…** editor. Its separate source snippet locks
page selection while you choose exactly which characters to move. Select the
receiving object, optionally enter the complete LaTeX expression, then confirm.
This records the character's former source objects, its new owner, and a shared
group; the target is marked **LaTeX maths object**. Undo reverses the whole move.
The source PDF and bank content are unchanged.

**Trace to recover** searches discarded regions and raw evidence even when hidden.
Drag in either direction; partial intersections and edge contacts count. Review
matches before including them: bounds can overmatch, and raw marks may already
be represented in the saved question. Tracing never crops or deletes originals.

In the islands view (**Fix this part**), a figure, table or graph shows the
native type Peep assigned it after its group's name, such as
`Chart · sketch · line · partial`. Right-click it for **Native reading**:
**Right ✓**, **Not a chart — keep the picture** (worded by the type),
**Should be…** (another type) or **Wrong reading…** (tick what is wrong), and
**Clear verdict**. The note stays the place for free text. The verdict is
recorded with the object's correction and reported as a `= native` line.

Expand **Extraction corrections · development only** for filtered bulk edits
and diagnostics. Bulk classification replaces all roles with the chosen role.
Selection spans object filters on one page;
**Clear selection** deselects without deleting intent. Changing pages clears
selection but retains recorded corrections across pages. Blank fields mean
unchanged; remove selected corrections to reset them.

The version 2 diagnostics include original evidence, PDF identity, geometry,
recovery traces, role arrays (plus the legacy single classification when applicable),
revision provenance and expected relationships. Download them before closing
and share them with the development agent to drive generalisable engine fixes
and the [difficult-case register](../benchmark/extraction-errors.md). These are
session-only development drafts, not bank edits or approval. No SVG geometry or
general document editing is provided.

## Question explorer

The extraction map in Preview highlights parts with missing content or uncertain
readings. Open a part or **Compare with original** to see the source and current
reading together. Highlighted words or numbers occur on only one side of the
matched plain text. Inspect artwork, formulas and reading order separately.

**Statistics** in the Questions header counts all matches for the current scope,
search and filters, not just the visible page. Compare the share of questions with
the share of distinct papers containing at least one match. Each topic also shows
its share within multiple-choice and within written questions. Type follows the
Type filter. Topics use the same main proposed or approved tags as Balance,
grouped by syllabus code. A question counts once per main topic, so topic shares
can total more than 100%. Untagged questions stay in the totals. No statistics
are saved. **Balance** shows type and topic percentages for the draft itself and
the share of marks for each recognised command term.

**Statistics → Research suite** runs a selected analysis or all eleven on the
current matches. For example, select 0654 Paper 6 across complete sessions, leave
the task filter off, then choose **Run all analyses**. Expand the results for
counts, methods and limitations. The task, difficulty and wrong-option analyses
use the same detailed read as Styles & difficulty (up to 20,000 matches);
other analyses can still run on larger selections. **Download report** saves
the scope and calculated results as text.

No model is needed. **Optional AI interpretation** offers editable prompts for
explaining results, planning revision, designing assessments and challenging
findings. Review the aggregate tables and instructions before sending them to
the default endpoint. The app does not send your search, PDFs, question text or
answer keys with this request. AI commentary stays separate from the calculations.

**Overview** ranks topics by questions, marks or papers. **History & gaps**
shows trends, topic pairs, recurrence, syllabus coverage and variation between
papers. **Read styles and difficulty** in **Styles & difficulty** or **Blueprint**
reads question content on demand for style clues, topic difficulty and reported
wrong options. **Blueprint** compares the current draft with the filtered sample
and suggests counts for a chosen length. These targets are not syllabus rules.

- **By exam paper** groups by exam board, syllabus, year, session, paper and variant.
- **By year** puts year before exam board and syllabus.
- Choosing a branch lists its questions and opens it; choosing it again closes it. Its arrow
  opens or closes it without changing the list.
- A paper is called by its number and, where a saved syllabus names it for that exam year, its
  name: "Paper 2 · Multiple Choice (Extended)" (`question-hierarchy.js` `paperTitle`; the names
  are read after the list, `syllabus-tags.js` `paperNames`). An IB paper code gives its level:
  "Paper 1 (HL)". The Paper filter lists papers by number.
- **By syllabus** lists each syllabus with tagged questions, then what its points are about
  (Content, Assessment objectives, Command words, Skills…), then the points as the syllabus nests
  them (`question-points.js`, from `syllabus-tags.js` `tagTree`, read after the list). A branch
  counts the questions tagged with it or anything below it; proposed and approved tags both
  count. Each point has a tick box: the list holds the questions of any ticked point of one
  group and of every group ticked (B1 or B4, and AO2). The ticks are the scope, so they are kept
  with it and cleared from "All questions". "Confident tags only" leaves out proposals below 0.6.
  A link between two points (`syllabus-links.js`) carries the questions of one to the other, one
  step only, both ways and whatever the link's relation: the list is every question a teacher can
  use for the point, and how closely the points agree stays on the link. So an edition, or a
  related syllabus, linked to a tagged one is listed with the questions that reach it.
  **Possible stretch for…** lists questions tagged directly with content in a linked
  syllabus but without a matching content tag or link in the target edition in this view.
  Expand it to choose a source edition. Missing links do not prove a question is outside
  the syllabus. This list stays separate from the edition's counts and ticked points.
  With points ticked, **Accept confident tags…** accepts together every proposal of 0.6 and above on
  those points and the points below them, after saying how many (`syllabus-tags.js` `acceptBelow`,
  recorded as reviewed by "person, together"); weaker proposals stay to be read one by one.
  **Weak tags to review** turns the tree into that work list: only proposals below 0.6 that nobody has
  accepted or rejected, on the point they were proposed for, with no questions carried over links.
- Under the question in the Preview, **Syllabus** lists the question's tags by part: the point,
  what it sits under, its relation, who proposed it and why (`question-tag-review.js`, from
  `syllabus-tags.js` `questionTags`). **Accept**, **Reject** and **Undo** save a person's verdict
  (`review_state`, `reviewed_by`) through the personal save; "Accept all" takes every proposal of
  the question at once. A rejected tag leaves search and By syllabus; a proposal counts until then.
  **Add a tag…** opens a dialog for a tag of the person's own: the part, the edition where several
  are saved (the one already tagged with first), a point found by its words or by what it sits under, and the relation.
  It is saved accepted, with origin `manual`; a tag already there for that part and point is
  accepted instead. It is offered where the library holds points of the question's own syllabus.

Versions of one paper (`paper-versions.js`, projected from stored identities with the index):

- **Translations** hold the same questions, so the list shows each question once and
  search covers every language. The list and preview use the language last chosen, else
  the system's, else English. A language list beside the question title switches the
  library's language. A question joins its translation only by a printed number unique in
  both papers, with the same answer type and no disagreement in marks; others stay listed.
  A translation printing no time zone joins the English paper whose questions print the
  same numbers; without enough numbers (essay papers) it stays a paper of its own.
- **IB regions, time zones, options and booklets** hold different questions and all stay
  listed. A second list opens the same question number in another version. The version last
  chosen for a subject's paper comes first in the tree; before that, the History region of
  the system's time zone. IB time zones are not guessed.
- A translation without linked answers shows the English mark scheme, and says so.
- A local library of more than 20,000 questions opens with the syllabuses chosen for it
  (`syllabus-chooser.js`; kept in this browser). The worker reuses the saved working set and
  later changes, or reads the selected papers and documents directly (`library-worker.js`
  `readSubjects`) without unpacking the full listing, so
  the Explorer, search, filters, Catalogue coverage, Assessments and Scheme of work hold just those.
  **Syllabuses…** in the sidebar changes them; **Open everything** holds the whole library.
  The first time, the starred syllabuses are opened; with none, one page of all questions
  is shown until some are chosen. Syllabuses that an exam or scheme kept in this browser
  uses are added, and so is one a link leads to. Duplicate checks, imports and updates ask
  the library itself (`bank.partial`). `?paged=0` always loads everything. The paged list
  does not join versions.
- Hosted opens on the whole library with the Explorer's tree, and nothing to choose first.
  The tree opens with counts kept by each save (`tree-counts.js`) and reads the papers of a
  syllabus when one of its years is opened (`question-catalogue.js` `readPapers`; `question-hierarchy.js`
  `openSyllabuses` tells which the tree shows), and a branch at any level is read a page at a
  time (`browse-questions.js` `placeWhere`), both by the server from the current SQLite
  version. **By exam paper** and **By year** work this way. **By syllabus** opens with
  a count for each edition, reads the points and tags of an edition when it is opened
  (`readPoints`), and asks for a page by its questions' IDs. Until the counts are filled, every paper and tag is read at once.
  A search of three letters or more within a branch or points is done by the server (`readMatches`).
  Other sort orders need every question, so Sort waits for the full index.
  An exam reads only its own papers' questions (`examQuestions` in `app.js`): adding to it, opening
  an exam file and the preview keep the paged list. A scheme of work reads the questions it can say
  anything of (`schemeQuestions` in `app.js`, read by the server through `scheme-questions.js`,
  from the newest backup where the library has not changed since: `tools/hosted/scheme-from-backup.mjs`): those of
  its syllabuses' papers, those tagged in them, and those its papers hold. While the scheme's filters
  rule out every other question, the list is drawn from these as from the full index. Otherwise
  it is paged over the whole library, leaving out by ID (`except`) those of the scheme's own that do not
  fit; there "Not used yet" still lists another syllabus's copy of a used question, and marks it as used.
  A count with a plus sign leaves out questions the library was not asked about. The set is read again
  when a scheme is opened more than five minutes after the last reading and the library has changed.
  The branch, search and question last open are kept. Catalogue Files uses the same server path for file pages and
  syllabus options. The browser reader remains available if a native read cannot finish,
  and for filtered queries and features that need the complete question index.
  `?paged=1` forces a paged start. Exact counts without an index and the first
  collection of filter options can still visit every question. In All questions,
  paper order, search and **+ Filter** work across pages. Paper identity, language,
  type, difficulty, marks, parts, section and extraction state are available here. **More filters**
  opens the full explorer. Early search matches can appear before counting finishes.

Select a branch label to browse all its questions. Preview shows the paper cover,
linked syllabus or a branch summary until you select a question. The chevron opens or closes its
children independently. In the tree, arrow keys move focus and expand or collapse
branches. Enter or Space selects the focused scope. Breadcrumbs beside the
Questions title move up that scope; in a narrow window the crumbs shorten and the row
scrolls sideways.
Search uses the current branch unless **Search entire library** is checked. It also finds a
question by what it is tagged with (`syllabus-tags.js` `tagWords`): the address and words of each
syllabus point or objective and of the points above it, proposals included, rejected tags not.
The results
show the source, question number, available marks, and an excerpt of stored text.
The lines button in the Questions header switches to compact one-line rows, where the
excerpt and then the paper reference shorten to fit. **Sort** orders the matches after
scope, search and filters: paper order (the default), year newest or oldest first (the
latest or earliest placement year), marks highest or lowest first, or needs review first
(the Extraction filter's *Needs review* state). Unknown years and marks sort last; equal
keys keep paper order. Printed-section breakers, and collapsing sections, apply only in
paper order. Opening a paper from elsewhere returns to paper order.
The Questions workspace is a docking layout (`dock.js`) of six boxes: Explorer,
Questions, Preview and the study aids Mark scheme, Source and Suko,
which start stacked as tabs on the right. Drag a
box by its header or tab onto another box: an edge zone splits that box, the centre stacks the two as tabs and the
outer edge of the workbench docks along that whole side; a translucent preview shows
where it will land. Drag the dividers between boxes, or focus them and use the arrow
keys, to resize. Each header's options menu moves a box left, right, up or down,
stacks it with another group or minimises it. A box's minimise button (or its menu, or
unticking it under Boxes) moves it to a tab in the tray at the bottom right of the
window (`tray.js`); the tab restores it to its usual place. The tray is remembered
with the layout, and applying a layout that includes a minimised box restores it.
**Boxes** beside the question count lists the layouts, then the boxes, where boxes
left out of the layout reopen. The built-in layouts are
Browse (the default: Explorer, Questions, Preview, then the study aids as tabs), Read
(Preview beside Mark scheme) and Review (Questions, Preview, then Source above Mark
scheme). **Save current layout as…** names the current arrangement (up to 12; saving
under an existing name replaces it after confirmation); each saved layout has a delete
button. The menu marks the layout that matches the current arrangement, ignoring sizes
and which stacked tab is in front. **Reset layout** returns to Browse. The layout and
the saved layouts are browser preferences (`peep:layout`, `peep:layouts`), not part of
the library. Below about 41rem the boxes stack in
layout order and docking is off. A study aid renders only while its box is shown.

Filters narrow the list further, after the scope (or the whole library) and the search.
**+ Filter** lists the filters with more than one value in the library. Each filter's options
show how many questions in the scope and search would match, given the other filters.
Active filters show as chips. Select a chip to change it, or × to remove it. **Clear all** removes them all.
Filters combine with AND. Options within a filter combine with OR. Paper filters (board,
syllabus, year range, session, paper, variant) must all hold for one placement.
**Available in** names every language a question is held in, not only the one listed.
**Right-to-left script** marks every question of a paper whose stored question text has
Arabic, Hebrew, Syriac or Thaana letters (the test Whiskers uses in `bidi.js`).
Question filters are type (multiple choice when lettered options are recorded), marks
range or unknown, number of parts without subparts, printed section and **Difficulty**.
**More question tools → Rate difficulty** saves a teacher's easy, medium or hard
rating for the whole question, with an optional reason, in a writable library.
Choose **Automatic** and clear the rating to return to examiner evidence and
estimates. Teacher ratings apply to every part and take priority in the filter,
Balance, suggestions and statistics. The examiner-only heatmap still uses the
original reports. Like report statistics, ratings stay out of subset exports.
A written question matches each level found among its marked parts; **Unknown**
includes unrated parts and questions without enough evidence. On a paged list,
difficulty counts appear only after selecting a level, to avoid reading question
content for unrelated filters. Content filters
are a captured figure (block asset), a chart (native chart object), maths or chemistry
(`content_math` spans by their `\ce{` marker), a table (a `table` block whose cells are
rows, as the preview draws it) and an answer space (a `response_space` block). Status filters are extraction state,
extraction version (the Catalogue's Current, Outdated or Unknown version for the question
paper the shown revision was extracted from; Not assessed otherwise), an LLM reading (a current
AI-derived revision), a Human reading (as the Peep / LLM / Human switch offers it), and a mark scheme or examiner report linked as in the materials panel.
`readBank` gathers most of these facts during its block walk without reading block rows.
Table, answer space, extraction version and Human reading are read only when one of those
filters is first opened or restored: the panel shows *Counting…* and the Questions box its busy line until then, and the
result is kept for the session. A publish reads them again only for the changed papers;
a saved debugger correction reads Human readings again.
Opening a paper from elsewhere clears the search and filters.

The question preview starts with the syllabus catalogue font when available; otherwise
extracted font styles remain in use with Peep Exam Sans as the fallback. The Aa
switch under **Font** in the preview's More (⋯) menu selects serif, automatic or sans serif. The choice stays in effect while browsing in the tab, and leaves the
rest of the interface unchanged. Serif text uses STIX Two Text and programming and
pseudocode use Nimbus Mono PS. Mathematics is typeset by MathJax 4 as SVG, with its
STIX2 maths font beside serif text and its Fira maths font beside sans-serif text. Automatic
maths styling follows source font evidence when available; the font button also
switches maths between serif and sans serif.

When a question has a table or a figure, **Paper | Native** chooses how they
look. Paper (the default) is the printed look: figure pictures, and each table as
its printed region drawn from the original's page by PDF.js (`page-picture.js`;
the rebuilt table stands in if the page cannot be drawn), drawn again at a higher
resolution when zoom or a denser screen outgrows it, so it stays sharp. Native rebuilds tables
and draws complete charts, flow graphs, electrical circuits, logic circuits, Venn diagrams, probability trees, displayed formulae, electron diagrams, pedigrees and ray diagrams from their native objects; any other
figure, including a partial chart, keeps its picture with a muted "Not read yet"
note and never has read marks drawn over it. In Native, a
sheet select beside them chooses Paper style, Large print or High contrast
(`native/sheets.css`); rebuilt tables take the sheet's ink, font, text size and
rule weight too (`native/paper.css`). Sheets change presentation only, never values, scale or
positions. Both choices are remembered in this browser. A question with a chart also offers
**Live**: Native with each chart built as a working chart (`native/live-chart.js`, Observable
Plot from `vendor/`, loaded on first use) with hover and arrow-key read-outs in the printed
units, a legend that shows or hides series, and **Show data**; sketches show their shape only.
**Live** is also offered for a complete flow graph (flowcharts, food webs, cycles;
`native/live-flow-graph.js`): select a box or name to mark its arrows, solid out and dashed in,
and read what they join; **Show links** lists every arrow. The printed arrangement stays.
A complete circuit is worked the same way (`native/live-circuit.js`): select a component to
mark the wires on each side and read what it joins and what is in series or parallel with it;
**Show connections** lists every joined point.
In a complete logic circuit (`native/live-logic.js`) each input is a switch between 0 and 1:
wires carrying 1 are thick, every value is printed, a selected gate says what it does, and
**Show truth table** lists every row with the expression.
In a complete Venn diagram (`native/live-venn.js`) a selected region or set name is marked and
read in set notation, in words and with what is printed there.
In a complete probability tree (`native/live-tree.js`) a selected outcome marks its path from the
start and reads the probabilities on it, multiplied only when all are printed.
In a complete displayed formula (`native/live-molecule.js`) a selected atom marks its bonds and
says what they join; **Show formula** counts the atoms drawn.
In a complete electron diagram (`native/live-electrons.js`) a selected atom marks its electrons and
counts those drawn on each shell and shared, right or wrong.
In a complete pedigree (`native/live-pedigree.js`) a selected person marks their parents, partner and
children, and is described in the words of the printed key.
Ray diagrams have no Live view of their own: Live shows the Native drawing.

When a question has more than one reading, the **Peep / LLM / Human** switch
chooses between them. It opens the LLM reading first, then Peep's. Human is a
person's debugger corrections shown over the revision they were made against.
A figure, table or graph whose native reading a person marked as not that kind
of object, another type or read wrongly is shown as its picture in Native too,
in the Human reading and in Peep's reading of the revision corrected (not a
later extraction, nor an LLM's reading); developer mode's type tag says so.
Each alternative is tinted more strongly the newer it is than the reading
shown. The Paper | Native switch, shown for a question with a table or figure, sits beside it. The More (⋯) menu after them holds
**Copy for LLM**, **Copy HTML**, **Re-extract this paper** and **Flag a problem…**
(writable libraries) and the font choice. **Flag a problem…** records, in the library's
`question_flag` table, that the question looks wrong (mostly a Native graph, table or
figure that is wrong or missing), with an optional note and the Paper | Native view
shown. A flagged question says **Flagged** after its details and offers **Clear flag**;
a developer lists open flags with `node tools/whiskers.mjs flags LIBRARY/database/bank.sqlite`.
In developer mode the menu has neither **Flag a problem…** nor **Clear flag**: the
debugger holds the whole-question note and its **Clear** (below), writing the same
`question_flag` rows. **Flagged** still shows, and flags made either way read the same.
Its positive counterpart, **Looks right in Native ✓** (writable libraries, questions with
the Paper | Native switch), records at once in `question_check` that the question's graphs,
tables and figures look right in Native beside Paper, against the revision shown. A checked
question says **Checked** after its details and the item reads **Checked right · undo**,
which withdraws the check. The checked revision is kept as an anchor: a re-extraction that
shows the same moves the check to the new revision, and one that differs leaves it on the
kept revision, where the item reads **Changed since checked · check again** (**Checked on an
older reading · check again** when that revision is no longer kept). These checks build a proof bank of fully read figures:
`node tools/whiskers.mjs coverage LIBRARY/database/bank.sqlite [--json]` counts each figure
kind as Native draws it (fully read, partial, not drawn) and its questions as checked on
the active revision, changed since checked, checked on an older one no longer kept, flagged or unchecked. **Re-extract this paper** says so when the paper's latest run is
already current; otherwise it queues the paper as an explicit request in Activity
(below), under maintenance's holds. **Copy for LLM** copies the shown reading as structured data:
- printed text;
- notation in its native format;
- tables and answer spaces;
- figures with their labels;
- source evidence;
- a list of figures that exist only as pictures.

**Copy HTML** copies the question's HTML markup as plain text: styles inlined,
figures and formula SVGs embedded. It opens with the question title, paper,
syllabus, source file and page, question ID, revision and review state. It does not put rendered rich text or an
`innerText` fallback on the clipboard.

See [native formats](../schema/native-formats.md).

The open library's grouping, expanded branches, scope, search, filters, sort, row density,
selected question and collapsed sections are kept during workspace navigation. With a directly opened library,
the browser also remembers them on reload. A scope carries across grouping changes.
When the new grouping expresses it as a single branch, Peep reveals that branch.
Otherwise the breadcrumbs retain the scope while the new tree stays available.
**Unclassified** contains questions with no known paper placement.

Point at a syllabus for **☆**, which pins it to the top of its list. **Hide**, on a
syllabus or a board, moves it into a closed **More** branch at the end of its list, and
**Show** moves it back. Hiding only tidies the tree: hidden questions still count and are
still found by search. Pins and hidden branches are kept in this browser, for every library.

### Navigation model

The question preview defaults to the whole question. Nested square part controls
in its header mirror the recorded part hierarchy; subparts show their path
(**a/i**). Select a part or subpart to isolate it and its children, retaining
ancestor wording for context; the question title restores the whole question. Focus is retained when the same question is rendered
again and resets when selecting a different question. Original filenames remain
available in the results and Source panel.

The SQLite reader and browser result adapter both give the explorer a question ID,
list summary and metadata placements from the existing paper identities. The result
ID uses the stored question ID and its bank origin. Changing a grouping or reaching
the same question through another placement reuses that ID. Full SQLite question
content and related material are queried when the preview needs them.

`question-hierarchy.js` defines dimension selectors, display labels and ordered
presets. It builds a compact placement index and groups only expanded or explicitly
visited branches. Each branch counts unique question IDs across its placements.
`question-explorer.js` owns scope and selection. `virtual-list.js` limits the tree and
results to the visible scroll window plus overscan and the keyboard focus row.

Future adapters can supply additional placement fields from recorded syllabus
editions or approved syllabus-node links. Register their selectors alongside the
current dimensions and add an ordering preset. Supply a placement per valid path
when a question belongs to multiple topics or objectives. Filters apply to a single
placement at a time so separate classification paths cannot accidentally combine.
Keep the original question ID and retain an unclassified placement where the library
has no classification evidence.

## Design conventions

- Use the Peep Exam Sans styles from `fonts.css` and the palette, spacing, borders
  and focus styles from `desk.css`. Keep controls compact and question content
  readable in the central preview.
- Use the shared toolbar for global actions, filters adjacent to the list they
  affect (a search box plus filter chips from `question-filter-bar.js`), and the question split view for related materials. Use the Catalogue coverage matrix for corpus status and its contextual inspector
  for document-level information.
- The left sidebar collapses to an icon rail (`sidebar.js`, `peep:sidebar` in local storage); labels stay in the accessibility tree and become tooltips, so give any new sidebar control a `.nav-label` span.
- Icons come from one registry, `icons.js`: callers use semantic names
  (`icon("close")`, a document kind such as `icon("mark_scheme")`, an assessment
  type), never glyph names. Each entry maps a name to a glyph, a tooltip label
  and a group (interface, status, document, assessment). Glyphs are Lucide,
  vendored with its licence in `vendor/lucide-<version>/glyphs.js`, which holds
  only the glyphs the registry uses. To add an icon, add a registry entry and,
  if its glyph is new, copy that glyph's inner SVG markup from the same Lucide
  release into `glyphs.js`. Static markup writes `<svg class="icon"
  data-icon="name" aria-hidden="true"></svg>`, which `icons.js` fills as the
  page's first module. Icons are monochrome and take the text colour: colour
  stays reserved for status. An assessment type icon appears only where the
  library records the type (a paper's `assessment_format.format_key`, or recorded
  multiple-choice options), never inferred from a component number, syllabus or
  title; otherwise its fixed-width slot stays empty. The Catalogue key lists the
  whole vocabulary and marks types the library cannot record yet.
- Use links to navigate, buttons to make changes, and labelled inputs for filters
  and review. Use a dialog for choosing files or opening a library. Show background
  work and its outcomes in Activity.
- Use plain status text and keep durable success tied to publication. Give empty,
  unavailable, and failed states distinct labels. Hide an action when the current
  item or environment cannot use it, or explain the condition in its workspace.
- Show waiting in the box that waits, through `busy.js`: `busy(box, { label, value, max })`
  returns `update()` and `done()` (call `done()` on every exit, including superseded
  requests). It draws a 2px `<progress>` line along the box header's lower edge,
  determinate only when the operation reports a real count, sets `aria-busy` and
  announces the phrase once in a polite live region. Nothing shows for work under
  about 180 ms; a shown line stays at least about 320 ms; overlapping work keeps the
  box busy until all of it ends. A stacked tab shows a dot while its box works.
  For a first load pass `skeleton: { into, kind }` (grey shapes from `skeleton()`:
  question rows, preview, page or text lines; no shimmer); a refresh keeps its
  content, dimmed with `dim: true`. Activity keeps owning import and update reporting.
- Motion is short and functional, on the tokens `--motion-fast`, `--motion` and
  `--ease` in `desk.css`: boxes glide to their new place after a re-layout
  (`dock.js`), filter chips and menus ease in, confirmed copies and a published
  import get a brief tick (`tick()`), and the Activity icon pulses while work runs.
  No overshoot, sweeps or decorative motion. Under `prefers-reduced-motion: reduce`
  every transition and animation stops; an indeterminate line becomes a static
  dashed line beside its status text.

## Open a library and import sources

1. Use **Open existing library** for a folder that already contains a Peep SQLite
   database. **Create a library** initializes an empty folder. Select it or make a
   new folder in the system picker. Peep adds `database/bank.sqlite`, `repository/` and `import/`
   and opens the Questions workspace.
2. Choose **Import**, then **Add a PDF…** or **Add a folder…** to copy files into
   `import/` (folder hierarchy is preserved), or copy files there yourself.
   Peep preserves the original file and any different file already at that path.
3. Import is automatic. While the library is open, Peep scans `import/` (every ten
   seconds when idle, every ten minutes for 1,000 or more files, or on **Scan folder
   now**) and imports supported question papers as soon as each batch is checked.
   There is no confirmation step. **Pause activity** stops scanning and
   importing after the current document. Peep checks files in batches of 16
   and extracts up to four papers in parallel, depending on the device.
   While importing, up to two workers check the next batch. Papers are saved
   one at a time, newest exam first across the whole folder (year, then series,
   read from file and folder names; undated files come last). Pause discards any work
   prepared ahead; those files stay in the import folder for Resume.
   A disposable IndexedDB queue remembers checks and failures by path, size and
   modification time, so unchanged files are not re-identified. Hosted's importer
   starts in a new browser each time, so its server keeps that queue too
   (`import-checked.jsonl` in its configuration folder). SQLite and
   verified originals determine what was published.
   The server also keeps the files the importer was reading when its page died
   or stopped reporting (`import-in-flight.json`). A file in flight at two such
   stops in a row is set aside and listed under **Needs attention** with
   **Try again**; it is read again when the engine's versions change.
   If the extraction worker itself cannot start (Peep is no longer being served,
   or a module fails to load), the scan stops without marking any file and
   retries on the folder-check backoff; such a fault is never a file's verdict.
4. The import dialog summarises the folder rather than listing it:
   **Imported**, **Importing**, **Needs attention** (failed or unreadable files,
   several copies of one paper), **Already in library** and **Not importable yet**
   (they stay in `import/` and are never counted as remaining work). **Why files
   wait**, there and in Activity, groups every file left behind by its reason, with
   what would let it import (`waiting-reasons.js`); a reason opens onto its files. Each attention row has **Try again** or **Import this copy**.
   When a cover names no component, **Assign component** asks for the printed
   name and tier, copies a correction for extraction review to the clipboard and
   imports the paper. The run stores the assignment as the reviewer's, and later
   updates reuse it;
   identical copies of imported files can be removed. Activity shows the current
   document, what is next, failures and the latest 40 results.
5. Imported questions appear in Questions after Peep verifies the saved
   result and original PDFs. Papers with extraction diagnostics remain drafts and show
   **Partial · Review required**. Originals kept for reference appear in the catalogue.

Exact source duplicates are recognised by SHA-256. A second original for an
existing paper identity is held. Verified standalone papers and schemes can
import; a scheme without its paper waits in `import/` without a failure.
An IB scheme printed for HL and SL together (`BP2`) waits for both papers and is attached to
each, its answers linked by question label (`whiskers/served-papers.js`).
Verified material of a paper is kept as a source, linked to that paper whether or not
it is imported: inserts, booklets, transcripts, case studies, pre-release material,
errata, candidates' cards, and staff material (confidential instructions, teachers'
notes), which is never shown beside a question or exported. A translated IB mark
scheme joins its translated paper with its answers unread.
Recognising another kind does not automatically enable publication. See
[supporting materials](../roadmap/materials.md) and
[identification and ingestion](../schema/cambridge-identification.md).
Associated PDFs appear next to the question when the library has a matching
paper or series link.

A file named `….peep-reading.json` anywhere under `import/` is a syllabus reading
(see **Add a syllabus…** below) and is saved without the dialog
(`syllabus-intake.js`). Put the PDFs it was made from in `import/` too: they are found
by name and checked by SHA-256. Once the reading is saved, the next look at
the folder files its PDFs beside the syllabus's papers, as
`repository/<board>/<qualification>/<code>/Syllabus/<first examined>/<name>`, records
each as a document of kind `syllabus` and takes it out of `import/`. A later reading of
the same PDF finds it there, and the Syllabus page opens it. It is saved under the suggested edition, and its record
says that no person checked it. Papers come first: readings are saved one after another
once the folder has no paper left, or one a minute during a long import. Update notices
follow the syllabuses, and one whose syllabus is not saved yet waits without a failure.
The files stay where they are; Peep knows a saved one by its digest. A reading that
cannot be saved is under **Needs attention** with the reason, and is tried again only
when it, its PDFs or Peep's code change, or with **Try again**.

A file named `….peep-tags.json` under `import/` holds syllabus tags
([format](../schema/ai-document/README.md#syllabus-projection), `syllabus-tags.js`) and
takes the same turns, after the readings. It waits for the syllabus editions it names.
Each tag that can be placed is saved as a proposal, in one save for the file; a tag
already in the library is left alone. Tags that cannot be placed are listed with their
reasons under **Needs attention**, and the others are saved all the same.

## Save, reconnect and move

After **Saved to library**, the complete folder can be reopened by Peep.
Finish jobs and close other writers before backing up, moving or switching apps.
Copy `database/bank.sqlite` and `repository/` together to back up the library:
figures are files in `repository/assets/figures/`. Libraries that hold figures in the database still open. Use **Open existing
library** to reconnect. If direct access is blocked, a folder snapshot supports
read-only browsing. Use **Locate PDF** or **Find missing originals** to match files
by checksum. To import again, reopen the folder and grant write permission.

Web is for libraries up to about 5 GB. The browser copies the whole database file
at each save, so a larger library takes too long to save; keep it on Hosted.

On Hosted, a foreground question-bank edit that needs a turn from the importer
waits up to ten seconds for it. If there is no safe turn, retry the original
action or watch progress in Activity. No edit is queued, and an active save
is not interrupted. Exam and scheme saves do not use this wait.

To diagnose slow Hosted browsing, filter the browser console for
`[Peep timing]`. Open the library, move to the next or previous page of
questions, or switch workspace. Library opening separates database reads,
authoring and the first question-list build. Paging separates the page request
from rendering; workspace shell time does not include background loads. The
messages contain timings and counts, not search text or library paths.
Per-document import and re-extraction timings are hidden by default; add
`importTimings=1` to Hosted's URL query to show them again. Hosted's server also
writes each of these to its own log.

### Peep Shared (guests)

`bash tools/hosted/launch-shared.sh [start|stop]` runs Peep Shared, a read-only
entrance to the Hosted library on port 9339, in yellow instead of Hosted's teal.
The user is `guest`; the password is in `~/.config/peep-hosted/shared-password`.
It is a separate process (`tools/hosted/shared.mjs`) with no operation that
writes, and the service mounts the disks read only. Guests see `repository/` and
the newest daily database backup, so it needs [backups](#backups-hosted) on; any
number can browse at once without holding up imports. An open page stays on the
copy it opened. Exams are kept in the guest's own browser. Making one
never reads the whole library. Ten different wrong passwords from one address lock it out for 15
minutes; restarting Peep Shared clears that. `http://` on the port redirects to
`https://`.

A read operation added to `server.mjs` for the viewer must be added to
`shared.mjs` too. In the interface, `sharedViewer` (`server-files.js`) hides what
guests cannot do. To publish it, put a reverse proxy with a trusted certificate
in front of port 9339 only, passing the original `Host` header; never port 8000.

### Backups (Hosted)

**Backups…** in the Catalogue copies the library's database, now or every 6
hours, day or week, and keeps the last few; and its original papers, now or
every week, keeping four. The server does it
(`tools/hosted/backup.mjs`) with no browser open and without stopping imports,
and skips it when nothing was saved since. `backup-dialog.js` owns the dialog.

- The folder is set on the server: the path of an existing folder, best on
  another drive, in `~/.config/peep-hosted/backup-root`. Each library gets its
  own folder in it, with a `bank <UTC date>.sqlite` and a small `.json` record per
  backup. The schedule is in `backups.json` beside that setting.
- A copy (`snapshot.mjs`, shared with exports) equals one saved version. It counts
  only after SQLite's full integrity check; older ones are removed after that.
  A damaged library therefore never pushes out a good backup. A failed backup is
  shown when the library opens, and a scheduled one is tried again after an hour.
- **Restore…** checks the backup's checksum, keeps the present database beside it
  as `bank before restore ….sqlite` and swaps the backup in. Papers imported since
  then keep their files in `repository/` but are no longer listed.
- By hand: close Peep, stop Hosted and copy the backup over `database/bank.sqlite`.
- Originals (`originals-worker.mjs`): each `originals <UTC date>/` is a complete copy
  of `repository/`. Files unchanged since the last one are hard links to it. New
  copies are checked against the checksums in a fresh database backup. When a paper is
  damaged in or missing from the library, the good copy is carried forward and the
  dialog names it. **Put back missing papers** returns the missing ones and
  overwrites nothing; replace a damaged paper by hand.
- Not copied: `import/`, Suko conversations and exam drafts. Web has no backup of
  its own yet; copy the closed folder.

### Export part of a library

**Export part of this library…** in the Catalogue saves chosen syllabuses, and
optionally a range of exam years, as a ZIP of an ordinary library folder, with
or without the originals. `export-dialog.js` owns the dialog, `library-export.js`
copies the rows chosen by `library-rows.js`, and `zip-writer.js` streams the ZIP. In Web,
`library-export-worker.js` works in browser-private storage and needs Chrome or
Edge. In Hosted, `tools/hosted/exporter.mjs` reads the newest [backup](#backups-hosted),
says when that was made, and offers a download. Where there is no backup, or the box for
what was saved since is ticked, it copies the whole database first (`snapshot.mjs`). Space on
the server is checked against what was chosen. What is copied and left out is in the
[export contract](../schema/library.md#partial-exports).

### Merge another library

**Merge another library into this one…** in the Catalogue takes an exported ZIP
or a library folder (in Hosted, a folder on the server), shows what it would
add, then adds it. `merge-dialog.js` owns the dialog, the files and the saves;
`library-merge-worker.js` runs `library-merge.js`, which compares the libraries
and prepares each save; `zip-reader.js` reads the ZIP in place. Hosted imports
pause meanwhile. By default a copy of the database is kept beside it first
(`bank before merge ….sqlite`): to undo a merge, close Peep and put that copy
back as `bank.sqlite`. The rules are in the
[merge contract](../schema/library.md#merging-libraries).

### Budgets

`budgets.js` states what each library operation may read and hand over. One that
goes over writes a `[Peep budget]` line: in the browser's console, and for Hosted's
importer and server in the server's log. Give a new operation that costs more than
an ordinary action its own entry, with the reason it holds for a larger library.

### The stored list

The list a library opens with (`readBank` in `browse-questions.js`) is stored in
the library in pieces, in `listing_piece` (`listing-pieces.js`): documents by 500
IDs, questions by the IDs of 250 papers. The tables they are derived from lie scattered
through the whole file, so reading those costs thousands of small file reads. It is
derived data, and `library-listing.js` says whether it is current: it is used only while its recorded reader version equals `LIST_VERSION`
and its recorded change counter equals the file's (SQLite advances that counter
on every committed change, whoever makes it). Otherwise the library is read in
full, with progress, and the list is stored again in the background.

Hosted's importer does not read it: its page holds no questions or sources
(`lookup` in `peep-folders.js`) and asks the library about each batch of files. Code that runs in the
importer must therefore not expect `bank.questions` or `bank.documents`.

- A save path ends by telling the list what it changed: `append({ documents })`,
  or `keep()` when it changed nothing the list shows (`trackListing`). A path
  that does neither is safe; it only makes the next open a full read.
- Increment `LIST_VERSION` when `readBank` returns something different for the
  same library. Every library then rebuilds its list once, on its next open.
- Each save adds one small row for each piece it touches, and works at most one piece's
  additions into it, past 25 of them (100 in a save a person waits for). No save
  reads or writes the whole list, so none may: a new kind of row goes the same way.
- `listing_save` keeps what each of the last 10,000 saves changed, IDs only, under a
  token that a copy of the library put in its place cannot know. A place in it
  (`listingMark`) is how a tab, a plan or a kept answer asks what changed since.
- A document in the list has only its latest run, without diagnostics. Its details read
  the rest with `bank.source(id)`. The identities are read from `paper_entry`.
- A library held whole stores all pieces when it opens without them (`saveListing`).
  Hosted's importer never holds the list: it only begins one (`beginListing`), and its server makes the
  next pieces for each of its saves (`tools/hosted/search-repair.mjs`), over some hundreds of saves
  for 400,000 questions. It has 4.5 seconds for that, and what is finished by then is kept.
  Until the last piece the list cannot be read, and Catalogue coverage says so.
- Before the pieces the list was one packed row with a tail of additions. Such a list is read
  and added to until its pieces are made; the last one's save removes the row, and later ones
  the tail. An older Peep then finds no list and reads the tables.
- Opening reports its steps (`readListing`'s `report`), and logs their times.
- A reload without a scope (a Hosted viewer catching up with the importer)
  takes what the saves since the view on show changed
  (`readSince`) and merges it, reading none of the library's tables; it reads
  the list whole when that cannot be known or more than 60 saves were made.
  The page still rebuilds its indexes in full.
- The Explorer's two trees follow the same record (`treeChanges`): an open tab
  asks for the papers saved since its `mark`. What a save changes in a tree
  beyond its own papers (a syllabus, a point, a tag on another paper's question)
  is noted with the save by temporary triggers (`trackTrees`), and the tree
  is then read whole. A new table or column shown in a tree belongs in `TREES`,
  `TREE_COLUMNS` or a `touch` there.

### What waits to be read again

`document_work` has a row for each question paper and mark scheme, kept by
`whiskers/work.js`: whether it is to be read again, its place in the queue, and what
deciding that took. A plan (`planWork`) reads the first rows, never the library.

- The save that changes a document rewrites its row (`trackListing` calls `updateWork`). A save
  that changes what waits without changing the document names it: `keep({ work: [id] })`.
- `assess` in `whiskers/maintenance.js` stays the only judge. A row holds what it asks of a run, in
  `facts_json`, and what runs of one set of versions share lies in `reading_group`.
- New versions, scopes or glyph readings change the key in the list's state. Every row is then judged
  again in slices of 500, in saves of their own (`publishWork`, 4 seconds each on Hosted) before automatic
  updates go on. Requests and approved updates do not wait for that.
- When a rate of change moves, the queue is put in order again, one slice with each background save.
  Which papers were read a second time is looked up the same way, 25 at a time.
- `library_count` has the totals: waiting, due, expected to change, by folder, and what earlier
  re-reads changed. They always follow the rows, in the same transaction.
- Bump `WORK_VERSION` when the same versions would give a row another content. If the state is lost (a
  save that did not keep the list), the rows are made again from the runs, also in slices.

### Question facts

On Hosted, the filters and Statistics count from `question-facts.js`: one short row
for each question (type, marks, parts, section, extraction state, difficulty, tags),
also in `listing_piece`, a piece for each 250 papers. They are derived, and used only while
the stored list's state says that they are complete and hold every save (`currentFacts`).
Otherwise both read the library's tables, as they also do for a search of one or two
letters and for *Styles & difficulty*.

- Bump `FACTS_VERSION` when a change gives the same library other marks, sections, parts or
  difficulty levels. Every piece is then made again.
- Each save adds what it changed for its papers and tags (`trackFacts`), and works 25
  additions into their piece. A table or column that facts come from belongs in `WATCHED`.
- A save that cannot account for its changes (by more than 1,000 papers or 20,000 questions' tags, or
  by a program that does not keep the list) drops them. Hosted's server makes them again, up
  to eight pieces for each save of the importer (`tools/hosted/search-repair.mjs`). Nothing
  makes them for a library on your own computer, which holds its questions in the page.

## AI endpoints

**Settings → AI endpoints** stores connections to an OpenAI-compatible server, such
as a local Ollama (`http://localhost:11434/v1`), OpenAI or OpenRouter. Each endpoint
has a name, API root address, optional API key and model; **Fetch models** and
**Test connection** call `GET /models`. Endpoints are kept in this browser's
`localStorage` (`peep.llm.endpoints`), never in a library folder, and the key is not
encrypted. `llm-endpoints.js` holds the stored records, `llm-client.js` the
`listModels`, `testConnection` and streaming `chat` calls, and `llm-settings.js` the
Settings row and dialog. Each endpoint also has a **Thinking** setting for reasoning models
(Off, Low, Medium, High, or the model's default), sent as `reasoning_effort`; an Ollama
endpoint with nothing chosen is treated as Off, because a long hidden chain of thought is very
slow on modest hardware. Suko also caps reply length and says so if a reply is cut off. Nothing is sent to an endpoint until an AI-assisted task is
started. A page served over HTTPS can reach a local Ollama only if Ollama's
`OLLAMA_ORIGINS` includes the page's origin. Trends across years and difficulty tagging in Examiner reports use the default endpoint too. Document
interpretation uses it only for syllabus readings (below); see [AI-assisted document interpretation](../schema/ai-document/README.md).

**Suko**, the AI tutor, is a study-aid box beside a question (by default the fourth tab of the study aids).
It reads only the shown question and its linked mark-scheme answers (examiner reports
and the syllabus are not read yet), sends them to the default endpoint when you press
**Explain this question**, **Give me a hint** or ask a follow-up, and never writes to
the question bank. Replies are typeset: Suko writes maths in LaTeX (`$x^2$`, `$$...$$`) and
chemistry in mhchem (`$\ce{H2O}$`), and `suko-text.js` renders them as MathML with the same KaTeX
renderer as questions, plus paragraphs, lists and bold, never as HTML. While it works, a meter
shows the phase and speed in tokens per second, measured from the first generated token (about
one token per streamed chunk, exact counts once the server reports them); the final speed is
kept in the saved JSON. Each question's conversation is saved as JSON in the library's
`suko/` folder (`suko-store.js`), which requires write access to the library folder;
otherwise Suko offers to save into a folder you choose or to download the JSON.

## Run and verify

```powershell
node tools/serve.mjs   # http://localhost:4173/, uncached; reload to see edits
```

Keep local PDFs, bank files and credentials out of the served directory. See
[alpha deployment](../schema/alpha-deployment.md) for the Pages build.

In repository **Settings → Pages**, set the source to **GitHub Actions**. Each
push to `main` runs **Deploy Peep Web UI** automatically. To redeploy manually,
run the workflow from `main` in **Actions**. The default standalone site is
[Peep on GitHub Pages](https://razimasri.github.io/Peep/).


## Processed originals

Successful imports verify hashes and store original PDFs in `repository/`, and extracted
graphics and records in SQLite. Only then are matching originals removed from
`import/`. Failed imports remain in `import/`. Files outside it are never deleted.
What Peep can never use (`unusable-files.js`) moves to the same subfolder of
`rejected/`: a PDF whose every page is a picture without text, an empty or damaged PDF
older than a day, a one-page notice that the document is not available, and saved web sites with
their parts. Recordings, exam source files (web pages among them) and on-screen exams stay.
Each has a line in `rejected/moved-<date>.tsv` (`set-aside.js`). A taken name
keeps both files. Where the browser or server cannot move files, it stays and says why.

Archives are opened (`open-archives.js`): PDFs whose cover says what they are, and recordings named
for their paper, are copied into `<archive> contents` beside the archive and import from there. Nothing in
an archive is run. One archive inside another is opened too. The archive moves to `rejected/` once nothing
is left in it; with source files, unrecognised documents or a program inside, it stays whole.

A PDF holding several papers, each behind its own cover, is opened the same way
(`whiskers/bundled-papers.js`): both variants of a 2008–09 paper, or a session's mark schemes to 2004.
Its covers must name two or more different papers of one syllabus, session and kind; where two
covers print one code (the variants of 2007), the file stays whole. The whole file moves to `rejected/`.

A cover that leaves something out is completed from the document itself (`completeCover`, used by the
import and by extraction alike): one drawn in outlines, or without its code, takes the code and series at the
foot of its next pages; a notice or an introduction in front of a document gives way to the cover behind it.
A multiple-choice paper without cover text waits, as does a design paper whose first sheet is already questions.

Peep organises identified documents, for example:

```text
database/bank.sqlite
repository/
import/
```

Filenames retain series, document role, component and variant. Different bytes at
an occupied PDF path receive numeric suffixes. Unidentified files use the hash
fallback rather than an invented identity. SQLite preserves source paths,
hashes, extraction results, graphics, diagnostics and provenance. The repository keeps original source bytes.

The library SQLite file records document identity and occurrences, including ZIP
container relationships and source paths. Earlier repository JSON files remain
untouched for compatibility; Peep no longer depends on them. Catalogue
diagnostics read run history directly from SQLite.

### Originals stored under the wrong identity

After a writable library opens, `library-storage.js` files such originals where they
belong, with `misfiled.js` deciding what may change. `refileOriginals` handles the wrong
qualification folder and IB reading comprehension, with its text booklets, kept as the listening paper. Where a
Paper 2 joins one skill's question paper to the other's scheme, the scheme leaves the
paper, with its answer links, and joins its own paper: in the same save where the library
has it (`joinStoredSchemes`, which also takes schemes left waiting before), else when it is
imported (`joinWaitingSchemes`); until then maintenance leaves it alone. `refileMaterial`
reads again, once per `metadata` version, the covers of question papers whose filenames do
not call them one, and files teachers' notes, cards and inserts as material. It also reads again IB papers kept under a language
without its course ("Russian") and moves each to the course its cover prints (Russian A1), never by filename.
A few covers misprint which paper they are. `whiskers/known-flaws.js` lists them by what they print, with the evidence;
a listed document is filed where it belongs, and a threshold sheet stored before that is moved. Notices kept as the pre-release
material they are about are filed as notices, and the material then imports. That frees
the paper's place for the real question paper and removes the false questions. A record
with tags, flags, checks, corrections, approved, human or LLM work, or in the exam being
made, is left as it is and named in the console. While another program holds the
library, both wait and try again until it is saved or the library is closed.
Both note how far they have looked (`coversRead`; in browser storage, or on Hosted's
server for its importer), so that a later start looks only at originals added since. The
covers are noted every 50, so one that is stopped goes on from there. A cover that could not be read, or whose paper is in the
exam, is tried again at the next start.

## Whiskers background maintenance

Whiskers is Peep's only extraction engine. Opening a writable library starts
one background maintenance job at a time, re-extracting question papers whose
latest run is not from the current engine and component versions (including
runs from the retired Python engine). The active document has a processing phase
but no reliable percentage yet. Requesting another document leaves the active one
running and joins the document lock at the next opportunity. Removed and skipped
files are excluded from automatic updates until the library is reopened;
requesting one again makes it eligible immediately. Eligible scheme readings
follow question papers; reviewed links are protected. Papers in use come before
all others: the last 20 viewed, then those of the exam being made, then the mark
schemes of both.

`activity.js` owns the Activity panel. `intake.js` and `whiskers.js` report plain
state to it and never write to the panel themselves. It shows one status line,
then **Now**, **Next** (requests can be reordered or removed), **Needs attention**
(every failure, with **Try again**, **Open PDF** and the full error under
**Details**) and **Done**. One **Pause** covers scans, imports and updates: the
current document finishes, then everything waits for **Resume**. **Skip** stops the
current document before it is saved. The badge counts imports and requests, not
automatic updates, and shows **!** when only failures remain.
Saving finishes before the requested document starts. Closing the tab
stops browser work. Explicit requests can run between import documents.
Foreground imports take priority over automatic maintenance, which still takes
one turn between import documents after every five imported documents.
Replacements rejected by an older publisher can retry once after a publisher
activation fix; other unchanged failures remain stopped.

**Approve held updates…** in Activity (`held-updates.js`) takes a pasted list of file
names and approves those updates together. It also lists papers
held by an earlier version and not read again yet; approving one reads it at once. An
approval covers the versions now installed, so a later version needs a new one. `whiskers.js` saves the approved papers one at a time,
before automatic updates, and marks their runs `approve_held_update`. The marks need
not make the printed total then, but a paper stays as it is, with the reason in
Activity, if a person tagged, flagged, checked or edited its questions, if it is in the
exam being made and its questions change, or if any other check fails. Tags that Peep's
taggers proposed and nobody reviewed do not count, and stay on the question. Hosted's
server passes approvals to the importer and keeps them across restarts.

Browsing a question prioritises its outdated paper. Idle
work progressively handles the rest of the library, including unknown component
provenance. Old revisions remain readable until successful replacement is saved;
the visible question stays on its selected revision until another is selected.
Completed updates and failed jobs survive reopening. Unchanged failed
jobs do not retry automatically. Approved/manual work, annotated questions,
changed question identities, papers with linked mark schemes and replacements
needing review are kept for review.
Read-only libraries and reference-only catalogue sources are not re-extracted.

An unexpected error outside one document's own failure makes updates wait, not stop:
they try again after 1, 5 and 15 minutes, then every 30, until an update completes.
Activity shows the reason, the time of the next try and **Try again now**. A document
that causes this twice is passed over until the library is reopened. A save whose
outcome is unknown is never repeated before the library is reopened. Hosted's importer
asks its server to reopen the library then, and after three failed tries in a row; the
server logs the reason, and `tools/hosted/progress.mjs` shows it.
See [the Whiskers maintenance contract](../schema/extraction-versioning.md).

### Maths read a second time

While updates and imports go on, the risky maths of question papers is read again
from the page picture, one paper at a time in a worker of its own
(`readMaths` in `whiskers.js`; `second-opinion-worker.js`, started through
`maths-check.js`), and where that reading differs from Peep's is stored; see
[Maths second opinion](../schema/extraction-versioning.md#maths-second-opinion).
It uses one processor thread and holds no document lock, so nothing waits for it. A
paper waiting for an update is left until it has been updated. Results are saved
together, 12 papers or ten minutes' worth, between two updates or as an update's
turn between imports. Activity shows the paper under **Now**, with **Skip**. Pausing
or changing library ends the paper being read; it is read again later. A lock of its
own (`peep-maths:`) keeps two tabs from reading the same papers.
A question with differences shows a quiet "Maths to check" marker; its list puts
the printed crop, Peep's reading and the second reading side by side. The stored
extraction is never replaced. Where Peep left a formula in pieces, the question
shows the second reading over them when the two hold the same symbols and the
fractions and roots Peep has are kept (`second-reading.js`, called from
`readReading` in `app.js`, so exams, print and files show the same). A dotted
line under the formula says that nobody has checked it, on screen only, and the
exam preview counts them. The list offers the choice between the reading and the
pieces for each. "Checked right" clears the marker and the dotted line through
the ordinary question check, and the question stays as shown. The formula model
is optional and placed by the owner (`vendor/models/README.md`); without it
Activity says once that the second reading is off.

## Review (developer mode)

In developer mode the navigation has **Review**: the questions waiting for a
person to compare Paper and Native (proof bank, `roadmap/native.md` N1).
**Charts to judge** lists complete chart readings on each question's shown
revision with no standing check or open flag, Cambridge IGCSE and IB DP first,
newest first, translations left out; **Diagrams to judge** lists complete
circuit, logic gate, Venn diagram, probability tree, displayed formula, electron diagram, pedigree and ray diagram readings the same way; then **Flagged** and **Checked**.
Selecting one opens it in the Questions preview; check or flag it in the
debugger. The list is read from the library (`reviewQueue` in
`library-worker.js`) each time the workspace opens.

## Debugger and re-extraction

In developer mode (`?developer=1`, the alpha default), a question's **Source**
panel has a bug icon that opens the debugger in the **Debugger** popup, a large
window over the workspace. Its minimise button sends it to a tab in the tray, keeping
its session, so the question list and Preview are usable meanwhile; the tab restores it.
The popup holds one session, pinned to the question and revision (or mark scheme) it
was opened for; selecting another question leaves it alone. Its close button,
opening the debugger for something else or changing library ends the session, saving
its corrections as a Human revision. It loads the original PDF
(checked against its saved hash) in the PDF.js inspector with the saved
regions, run diagnostics and rendered question content, and offers the
**Extraction corrections** tools described above. In its **Table candidates** and
**Vector paths** layers, click a candidate to mark it out or back in; copied
corrections list the ones marked out.

The debugger also holds the question-level controls, in a row under its toolbar
(writable libraries, question papers):

- **Everything right ✓** toggles the same `question_check` as the question page's
  **Looks right in Native ✓**, against the revision the debugger was opened on, and
  reads the same way: **Checked right · undo**, **Changed since checked · check again**
  or **Checked on an older reading · check again**. The page's quick button stays.
- **Something else is wrong with this question…** is one text field for what the
  tools cannot express. **Save note** records it as a `question_flag` with the
  Paper | Native view the question was showing when the debugger opened. Open flags
  are listed beside it with **Clear**, which closes them all, as **Clear flag** does.

Every problem reaches the developer through one queue, the library's
`database/agent-reports.json` (`agent-reports.js`). It is a transient hand-off;
corrections stay in `human_correction` and notes in `question_flag`.

- Filing is automatic: whenever the debugger saves corrections that changed (on
  **Copy for the developer** and when it closes) and whenever a note is saved.
  There is no **Report to agent** button. A native verdict alone, or a note
  alone, files too.
- There is one entry per source file, question revision and debugger session,
  replaced in place: `{key, source: {filename, sha256}, revision, question,
  report, corrections, notes, reported, status}`. `report` and `corrections` are
  present when the session has corrections; `notes` (`[{note, view, noted}]`)
  when it saved whole-question notes. A session left with neither withdraws its
  entry while it is still open. The store of corrections is shared by a paper's
  questions in one session, so an entry's report can cover other questions too.
- An entry carries no page evidence: `corrections` leaves out `originalEvidence`,
  `pageCaptures` and the run's `diagnostics_json`, which made each entry megabytes.
  Each correction keeps its own object, and `human_correction` keeps the full
  capture. Entries written before this are left as they are.
- A developer agent sets an entry's `status` to `addressed` (with a short
  `resolution`) or `deferred`. The debugger shows the question's entries under the
  controls as **Developer queue:** open, addressed with the resolution, or deferred.
  It is read when the debugger opens and after each filing. A later save from the
  same session files the entry as open again; clearing flags never reopens an
  answered entry.

**Unidentified symbols** lists glyphs Whiskers left as raw codes in the paper
(for example ticks from a subset font without names). Each exact assignment key
shows up to three examples, favouring different pages. Where available, the
question, use and nearby text (□ for the unknown) help locate the symbol.
**Show** points at that example in the original; **Save reading** records the
last example shown for that key (otherwise the first) as the source of the
reading. Likely barcodes are listed separately, collapsed and read-only.
The reading is stored in the library's
`glyph_assignment` table. A reading is keyed by the glyph's exact outline or its
font glyph name, so it decodes that glyph in every paper: this paper is
re-extracted at once and maintenance updates the other papers that use it.
**Remove reading** undoes it the same way. Glyphs with neither key cannot be
assigned yet.

**Re-extract** in the source material and Catalogue extracts the saved original
again and replaces the saved result under the same safety checks as maintenance.
It waits for any current import or update. **Revert** restores the previous
extraction of that paper until the page is refreshed, the library changes or
another paper is re-extracted. The library keeps one version back of each paper.
A revert also stops automatic updates until the extractor changes or that paper
is re-extracted.

## Syllabuses

**Syllabuses** (`syllabus-view.js`) starts from the subject rather than the question. Its
first page has a card for each syllabus pinned with **☆** and lists the others by board,
with **More** for hidden ones. **Arrange by** can add each programme's subject groups
under its board: the IB Diploma's six, Cambridge ICE's five for IGCSE and Cambridge AICE's
for AS & A Level. A syllabus that counts in two groups is listed in both. The groups, their
source and the codes Peep placed itself are in `subject-groups.js`. Pins and hides are the explorer tree's own
(`syllabus-marks.js`). Every page has an address (`#syllabus/<board>/<code>/…`), so the
browser's Back works.

A syllabus has three sections. **Topics** lists the topic tree; a topic shows what students
must know, teaching hours, levels, and what the syllabus attaches to it (guidance, guiding
and linking questions, changes), with links to the other topics an item concerns. **Level**,
where a syllabus has levels (IB SL and HL), leaves out other levels' content and is
remembered in the browser. **Papers** lists the library's papers by session and component;
select a variant to open it in Questions, where **Browse its questions** opens the whole
syllabus. **Exam make-up** shows papers (time, marks, questions, content, grades, share and
objective weightings, and how many library papers fall under the edition), entry routes and
assessment objectives. **Edition** appears when more than one is saved; each edition is
named by where it stands this year: Incoming (not yet examined), Current, Outgoing (examined
now, with a later edition saved) or Past.
**Changes** appears where the edition follows another: those the library records for it
(`syllabus_lineage`, a renamed, split or merged subject), or else the same syllabus's
previous edition. It counts the points that are the same, reworded, at another level, new
and dropped, and lists those that changed (`syllabus-changes.js`, read from the links
between the two editions; nothing about a change is stored).
**Related syllabuses** appears where points of the syllabus are linked to points of another
edition or syllabus (`syllabus-links.js` `linkSummary`, read with the list of editions): a row
for each with the number of links, the share of each side's content points that have one, counted
within the sections that have any, and how the points stand to each other. A row opens the pair
(`…/related/<this edition>-<other>`, `linksBetween`): its links in this syllabus's order, each with
**Accept**, **Reject** or **Undo** and "Accept all" (saved through the personal save), and the
points of this syllabus that have no link to the other. A rejected link carries no questions.

Topics and exam make-up come from saved syllabus readings; papers and counts come from the
explorer's index. Questions are not matched to topics yet, and the topic page says so.

## Catalogue coverage

Files & assets shows the newest originals first, 50 at a time, without loading
the question index. Search by filename, syllabus or type. Recordings show
listening alignment and source PDFs offer **Recut pages**. The old Assets
address also opens this view.

**Coverage & processing** opens on the whole library on Hosted and Peep Shared, with nothing to
choose first. The server sends totals: for each syllabus and year, how many papers look alike, with the same
kinds of document in the same states (`library_count`, kind `coverage`). The documents of a syllabus, a page of the
list or a search come when they are shown (operation `coverage`). Both are kept by every save
(`document-places.js`): `document_place` has a row for each document at each place it belongs to. A library without
the table gets it from its own background saves; until it is full, the server sends one summary of every
document instead (`catalogue-overview.js`), made from the stored library list and kept in Hosted's config folder.
Returning to the page reads it again only if the library changed and five minutes have passed;
**Refresh catalogue** reads it now. A document's full identity and origins are read when
opened. In a library opened directly in the browser, the page uses the open syllabuses.
It drills down by breadcrumb: exam series
(awarding body and qualification from the syllabus reference, shown once the
library has ten or more syllabuses), then syllabuses, then one syllabus. References come from the Cambridge syllabus
index (including Cambridge Primary and Lower Secondary Checkpoint subjects,
current and legacy codes) and, for IB, the Middle Years Programme for its
on-screen examination codes (`mypSubjects` in `whiskers/ib-identification.js`,
Peep's own codes; MYP papers are not identified yet) or else the Diploma
Programme, with subject names from IB identification. `whiskers/board_syllabi.json`
holds the rest as data: `qualifications` (every qualification code's label and
stage, any board), `aliases` (other spellings of a board, such as CAIE or
Edexcel) and `boards` (Pearson International GCSE, International A Level and
GCSE; AQA, OCR and Eduqas GCSE; WJEC GCSE, legacy and Made for Wales; SQA National 5, Higher and Advanced Higher
by course code; College Board AP by exam code), keyed by board then code,
each recording whether its code was checked (`identity_source`). A new board or
qualification needs only an entry there (`catalogueReference` in `whiskers/catalogue.js`; inspection keeps
the Cambridge-only reference that chooses repository paths). Known qualification
codes have a label and stage, so series list Primary, Lower Secondary, GCSE level,
then A level; other codes read as words and sort after them. A syllabus without a
reference is shown as unclassified under its board; levels are never inferred
from codes. Rows sit under board headings when more than one board shows. The
**View** select offers per level kind, remembered in browser storage
(`peep-catalogue-view:overview` and `:syllabus`): for the archive and series levels
**Calendar strips** (a row per entry, a block per year and session: a syllabus
shows its worst cell, a series the share complete; sorted by name, needs
attention, least extracted or most documents, remembered as `peep-catalogue-sort`), **Progress** (originals and
extraction bars with Collected, Extracted and Complete set tiers and the next
step) and **Table** (status counts; each opens that scope with the status filter);
for one syllabus **Completion map** (the matrix below) and **Year boxes** (a box
per year of question papers, marking those without a recorded mark scheme); and
**Document list** at every level. Percentages are of recorded papers. Search,
filters and the inspector apply at every level, and counts follow the level shown.

The completion map shows compact matrices grouped by document role.
Paper components and variants run down; years run across with narrow session
subcolumns derived from recorded metadata. Symbols and tooltips show processing
status; the inspector holds the full detail. A search box and the **View** select
sit above filter chips like the question list's:
**+ Filter** adds Syllabus or Type (several options each) or Year or Status (one
option each), with document counts beside each option. Type covers question
papers, mark schemes, reports, thresholds, syllabuses and other supported resources.
Syllabus editions, year-wide and session-wide resources occupy their own shared rows.
Redundant session membership of a component original does not create another copy.
Components come from recorded identities. Unrecorded year/session intersections
remain unknown; neighbouring years and sessions never define expected coverage.

An absent question-paper original is **Missing** only when a canonical paper entry
establishes that paper. Other absent resources have **Coverage unknown**. Shared
resources show **Not applicable** for component. Unknown coverage is not counted as
incomplete. Incomplete counts cover recorded missing originals, unfinished runs,
failures, review requirements, outdated content and unknown extraction versions.
These counts describe recorded coverage, not a percentage of the entire examination
corpus. Available originals and successful extraction are separate indicators.
Repeated source occurrences and competing originals are flagged for inspection;
different bytes at the same scope are not asserted to be byte-identical duplicates.

**Add a syllabus…** (writable libraries) takes a syllabus PDF, a `syllabus` reading of
it in Peep's document format (`.json`), or both, from one file chooser in any order.
With only the PDF it offers ways to get a reading: **Copy instructions for a chat AI**
copies the contract prompt, the PDF's source manifest and the JSON schema (served from
`schema/ai-document` as `/ai-document/prompt.txt` and `/ai-document/response.schema.json`);
**Read with AI endpoint** sends the chosen pages (all by default) to the default endpoint
three at a time, as text and, if ticked, pictures. Each request is told the identity,
content sets and nodes already read; a reply cut off by the output limit is read again in
halves, and a page that still fails is recorded in the coverage. The combined reading is
offered as a download. Peep records the endpoint's host, model and prompt hash as
provenance, not the model's own claims. There is no paste box.

With a reading, Peep finds its PDF in `import/` or asks for it, and checks it by SHA-256.
**Confirm the edition** then shows how the library will file it. Guides may not print a
code, version or last examination year (IB guides print none of them), so
`syllabus-identity.js` suggests each missing value, with a note saying where it came
from: the library's own syllabuses, Peep's IB subject codes, or the latest publication
date for the version. The last examination year may stay empty while the syllabus is
current. The confirmed values are recorded with the reading's provenance;
the reading itself is never changed. See
[Syllabus projection](../schema/ai-document/README.md#syllabus-projection).
Saved readings are shown on the [Syllabuses](#syllabuses) page. The review before
saving shows the same paper table and lists the other content; anything a
reading holds that has no table of its own is saved under Other for later
reconciliation, never dropped.

Select a cell to inspect originals, associated resources at their actual scopes,
extractor versions, diagnostics and run history. The Whiskers maintenance planner
(`whiskers/maintenance.js`) assesses component age, including unknown
provenance; the catalogue does not maintain its own extraction-version rules.
If that assessment fails, the error is shown and stored extraction states remain
available. The document list is a secondary view using the same filters.

## Roadmap

Choose a thread in [library operations](../roadmap/library.md),
[supporting materials](../roadmap/materials.md), [discovery](../roadmap/discovery.md)
or [teaching](../roadmap/teaching.md). The notes here describe the UI those
threads extend. Web and the Hosted viewer have different Activity controls.

### Public source discovery

Open a missing Catalogue cell and choose **Find missing sources**. The local
server searches Cambridge International's public syllabus and past-paper pages.
**Check candidates** downloads and checks up to twelve candidates in order
(filename hints only prioritise them); each must pass Whiskers' printed-identity
checks for the selected document kind and placement. Other candidates can be
checked individually. **Add verified matches** stages only verified matches in
the library's import folder; normal import checks still govern publication.
Existing library hashes and import-folder collisions are respected.

This first provider supports Cambridge public resources, not restricted school
portals or arbitrary websites. Missing public coverage is reported, not invented.
It requires the local server started with `node tools/serve.mjs`; static hosting
cannot perform these cross-origin searches. Read-only libraries offer a verified
PDF download instead of writing to the library. Discovery results are transient.

### Activity and import as a tree

Prioritising exists in a minimal form: Activity lists the folders of files still
waiting, each with a Prioritise button, with a Find a folder box (all waiting folders, 20 matches) and a Choose folder… picker started in `import/`, and shows prioritised folders with Clear.
Priority is a list of `import/` path prefixes in browser storage
(`peep-import-priority:<library id>`, helpers in `intake-order.js`). Prioritised
files are discovered first (`importEntries`), checked first, and ordered first in
each import batch, including batches already waiting; the next document picked
honours a change. It never cancels the current document, never changes
identification or what is published, and publication stays one at a time.
Maintenance takes turns at document boundaries. The Web tree has a first
implementation; Hosted receives status from the importer and separates Live,
Queue, Issues and History. Track responsiveness and recovery under
[L3](../roadmap/library.md#l3-unattended-hosted-imports).

- Show `import/` as a collapsible folder tree mirroring the copied hierarchy.
  Each folder carries rolled-up counts (imported, importing, queued, needs
  attention, already in library, not importable yet) and expands to its files
  with their state, failure and result links. Build it from the existing
  IndexedDB intake queue and SQLite results, paged or lazily expanded so large
  folders never load whole.
- Started: Activity shows an Import folder tree (`import-tree.js`) built from
  the discovered list and intake state, with rolled-up counts, lazily expanded
  folders (200 files shown per folder) and Prioritise on folders with queued files.
  Files have Open PDF, and Try again when they need attention, and Browse questions
  once imported or already in the library. The current document is shown in
  the tree (its folders open, with Skip), replacing the Now row for imports;
  queued files in the running batch show their place in line.
- Activity uses the same tree for current and upcoming work, so the user can
  see which folder is being processed and what comes next.

## Direct server storage

The HTTPS launcher in `tools/hosted/launch.sh` serves the existing UI directly,
not a streamed desktop. `server-files.js` adapts the existing folder-handle
operations to the authenticated, root-confined API in `tools/hosted/server.mjs`.
The server supplies folder browsing and atomic, version-checked file publication;
Hosted intake runs in a private Ubuntu renderer managed by `tools/hosted/import-worker.mjs`. Server handle
preferences are serialized separately from native browser handles. Only one
interactive session owns the tree at once. Closing the viewer leaves the importer running.

`node tools/hosted/progress.mjs` shows the importer's progress in a terminal (`--once` prints it
once). It reads the server's last report from memory, never the library, so it can stay open.
It counts the import files not looked at yet and the papers to read again; each finish time comes from
that count's own change, additions included, over up to six hours, measured while a monitor is open.

A file whose reading gives no sign for five minutes is stopped and marked failed, and the
queue goes on (`TimeLimit` in `extraction-client.js`, for every import and library update).

`tools/hosted/listener.mjs` settles recordings waiting for confirmation. With no browser open
it hears the opening minutes of each recording whose paper has a printed transcript in the
library (`listen-worker.mjs`: lowest priority, one at a time, stopped by Pause) and compares
them with every transcript of that syllabus. It listens for the language in the exam's
name, unless the announcement names another, which also counts against the filename. Hindi is compared by its consonants, because the
recogniser mostly writes it in Urdu letters. An IB recording has no printed transcript but says which paper it is for: it matches when
its announcement gives the same course, level, paper, language and session as its name. A Cambridge
recording without a transcript matches when it says the exam's language and session (or that it is a
specimen) and nothing against its name; the variant then rests on the filename. A Cambridge
recording that is still unclear is compared with its question paper and mark scheme: four stretches from
the rest of it are heard, and the words in them must fit its own paper clearly better than any other of the
syllabus. Core and extended papers that share most of a recording are told apart by the words only one has;
where there are too few of those, the filename decides. One recording can serve
several papers: it is kept once and linked to each paper that a file of it names. A clear match is
imported as if a person had pressed **Confirm**, with what was heard saved as its evidence. It joins an
import already under way within a few batches, ahead of papers still queued, as does a person's **Confirm**
for a recording the importer has reached. The others wait, with
the reason and the words heard beside them. **Check recordings** (`recording-check.js`) plays each one
beside its transcript and question paper. Audio never leaves the server. On first start
`build-listener.sh` builds whisper.cpp and fetches its model (about 150 MB, pinned by checksum);
without cmake, a compiler or a connection, recordings simply wait for a person. Findings are kept
in `~/.config/peep-hosted/listening.json`; deleting it only makes Peep listen again. Web does not listen.
