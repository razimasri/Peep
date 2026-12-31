# Consolidation: handover

[Roadmap](../ROADMAP.md) · [Architecture review](architecture-review.md) ·
[E7: regression checking](extraction.md#e7-regression-checking-and-maintainability)

Written 28 December 2026 for the agent taking over the consolidation (Astra).
The owner keeps the exam builder in another thread; this work must not get in
its way.

## The task

Peep is at alpha 0.8 and new features have stopped. The
[architecture review](architecture-review.md) found what to change. Your task is
to carry out its **order of consolidation**, one step at a time, without
changing what Peep does. See [Progress](#progress) for work since this handover.

A consolidation step makes one thing out of several, or moves code to where it
belongs. It adds no feature and changes no extraction output. The two fixes in
step 1 that do change behaviour are named as such.

## Read first

1. [AGENTS.md](../AGENTS.md): the rules below come from it and it outranks this file.
2. [The architecture review](architecture-review.md): every finding, with file
   and line as of commit 65577f0. Lines will have moved; find the code by name.
3. For engine steps only: [E7](extraction.md#e7-regression-checking-and-maintainability)
   and [the versioning contract](../schema/extraction-versioning.md).

The review was read from the code; nothing was run. Check a finding against
the current code before acting on it, and say so if it no longer holds.

## Rules

- **Your own worktree and branch**, cut from `origin/main`. Other sessions
  share the main checkout at `/home/node/peep-development` and commit there
  with everything staged: do not edit, switch or reset it.
- **One step, one branch, one small commit series.** Merge to `main` and push
  when a step is finished; rebase on `origin/main` first, others push often.
- **No new tests, fixtures, harnesses or scripts**, and no full suites or bulk
  extraction, until the owner amends the testing rule (see step 3).
- **No schema change without the owner's approval.**
- **Do not touch** the live Hosted server, the private library, or local PDFs
  and banks. Keep them out of commits.
- **Moves are moved unchanged.** When code moves to a new module, do not
  rewrite it in the same commit.
- **A pure move needs no version bump.** If a step would change extraction
  output, stop: that is not consolidation.
- **Exam builder files** (`webui/exam-*.js`, `webui/plan-view.js`, and the
  renderer in `webui/app.js`) are being worked on by the owner's thread. Before
  step 2, ask the owner when that thread is at a pause.
- Report each step as: result, what was checked and what was not, what is left.
  Update the table at the end of this file.

## Steps

### 1. Small and safe: start here

No runner, no schema. Each is its own commit.

| | What | Where | Done when |
| --- | --- | --- | --- |
| 1a | **Fix (changes behaviour):** the figure listing picks the shown revision by its own rule, ignoring review state | `webui/library-worker.js`, the query with `max(r.id)` | It uses the same rule as `webui/browse-questions.js` (active, else approved, else newest draft) |
| 1b | One shared SQL fragment for the shown revision, used by all seven copies | Copies listed in the review, finding 2 | One definition; the copies import it; the SQL sent is the same as before |
| 1c | **Fix (changes behaviour):** a saved exam is drawn from its saved revision | `renderExamItem` in `webui/app.js`; `webui/exam-balance.js` | The saved revision is used while it exists; otherwise the exam says the question was updated since it was saved. Agree the wording with the owner. Exam builder file: see Rules |
| 1d | Three empty catches that hide real failures get a warning | `webui/peep-folders.js`, `webui/revision-preflight.js`, `webui/debug-corrections.js` | The failure is logged; behaviour otherwise the same |
| 1e | One page-wide handler for unhandled failures, shown in Activity | `webui/app.js` | An unhandled rejection appears in Activity once |
| 1f | Delete the old schema copy | `webui/question_bank.sql`, fetched from four places | First confirm every server and the build serve `schema/question_bank.sql` at that address; then delete. `whiskers_job` into the canonical schema is a schema change: ask first |

### 2. Before more exam builder work

- **Exam store.** One module that reads, changes and announces exam drafts and
  schemes of work, behind `webui/exam-maker.js` and `webui/plan-view.js`, still
  saving to browser storage. The owner approved moving them to a separate
  authoring database, not adding them to the question bank.
- **Renderer out of `app.js`.** Move the question renderer and its module
  state to its own module, unchanged, created with what it needs passed in.

### 3. The regression runner

The owner approved the bounded smoke exception in both instruction files.
See [E7](extraction.md#e7-regression-checking-and-maintainability) for the
local commands. Reuse the approved backup list
`~/.cache/peep/e7-originals-20261224.jsonl` for engine comparisons.

### 4. Engine, each step proved by unchanged hashes

In this order: the leaf module of shared path and box helpers, which ends both
import cycles; one ordered table of figure readers and one descriptor per
format; the kernel's reading order as named stages; `readQuestion` and the
series rank out of the interface code; then the shared maths base, one
construct at a time. Run the figures after any maths step.

**Extraction record display follow-up.** The badges wrap for now. A later UI
pass can group related extractors into one badge, showing the most significant
status in the group and keeping each component's version and status available
in the details. This does not change component versions or invalidation.

### 5. Import

One phase value in place of the flags, and a reset that stops a running check.
Do it with [E8](extraction.md#e8-every-paper-imports-heavy-pages-and-the-order-of-reading).
Split the function only after that.

### 6. Schema version

Give the new authoring database its own SQLite schema version from the start.
Version the existing question bank with its next approved schema change, not
as a side effect of adding the authoring database.

The first authoring migration covers exam drafts and schemes of work only.
Keep their browser copies through a successful transfer and do not overwrite
existing authoring work on retry. Keep official papers, extraction revisions
and source evidence in the question bank. Authoring references those records
without copying them or depending solely on database-local row IDs; preserve
revision pins and report missing references rather than silently relinking.
Teacher-written and AI-remixed questions belong in authoring when implemented,
with provenance retained for remixes. AI readings of original questions remain
in the question bank.

## Decisions that belong to the owner

Ask; do not assume.

- Decided: a separate authoring database; migrate exams and schemes of work
  first, with authored questions to follow.
- Decided: agents may start bounded smoke checks only; the owner runs larger sets.
- Where import failures are kept: the library, as the policy says, or the
  cache, as the code does.
- Decided: wait up to ten seconds for a safe turn from Hosted background work.
  The importer can finish its save; a timed-out edit is not queued.

## Progress

| Step | State | Commit | Note |
| --- | --- | --- | --- |
| 1a | Done | 8fb973a | Figure listing follows review state |
| 1b | Done | a7fafdc | Seven callers; retained separate lookups for paging and export |
| 1c | Done | 2efa695 | Saved revision for preview, answers and balance; agreed fallback notice |
| 1d | Done | 0653673 | Three warnings |
| 1e | Done | f848f4a | Page failures in Activity, deduplicated until dismissed |
| 1f | Done | 05b4f91 | Checked development, Hosted and Pages routes in source; no schema change |
| 2 | Done | aa3dce3, fd3ee6c | Shared browser store and renderer factory. Syntax and move checked; no browser run. Library tables await approval. |
| 3 | Done | b34543e, 7f7b843, d12d1cf | Two passes at d12d1cf: 200 checked, 0 changed, 185 read, 15 consistently unread, 0 incomplete |
| 4a | Done | 0ceb68b, e3ff591 | Drawing geometry and case fractions moved unchanged; both cycles removed. Isolated comparison against c5cd346: 200 checked, 0 changed, 185 read, 15 consistently unread. |
| 4b | Done | 8a081bb, 2ea5ae2 | Both paths already shared the 16-reader loop. Extracted its order and shared drawing descriptors. Against 7f5f2ab: 200 checked, 0 changed, 185 read, 15 consistently unread. |
| 4c | Done | e9271c2 | Named page, written, MCQ region and capture stages; kept repeated passes and claim order. Against 7d00e13: 200 checked, 0 changed, 185 read, 15 consistently unread, 0 incomplete. |
| 4d | Done | 368460c | CLI import trace no longer loads the UI, browser list or intake storage. Against d68559c: 200 checked, 0 changed, 185 read, 15 consistently unread, 0 incomplete. |
| 4e — fractions | Done | 776ccee | Shared bar tests and LaTeX construction, retaining reader-specific decisions. Against 01350fd: 200 question papers including figure checks, 0 changed, 185 read, 15 consistently unread, 0 incomplete. Scheme modules loaded; scheme output not compared. |
| 4e — roots | Done | 4550f04, 1b6e7ae | Shared radical measurements and root notation; kept separate shape tests. Against 8f2160c: 200 question papers including figures, 0 changed, 185 read, 15 consistently unread, 0 incomplete. Scheme modules loaded; scheme output not compared. |
| 4e — brackets | Done | 492b80a, e960dbe | Shared bracket pieces, column grouping and notation. Against eee0809: 200 question papers including figures, 0 changed, 185 read, 15 consistently unread, 0 incomplete. Scheme modules loaded; scheme output not compared. |
| 5 | Implemented | bc11b9a through cf36b09 | One phase, awaited reset, separate review and Hosted viewer. Syntax, move and local serving checked; browser switch and live Hosted not exercised. E8 heavy-page work remains separate. |
| Second pass (1c, 2, 5) | Implemented | b73c6e3, c677763, 52662c3 | Keep attention reports with their library; honour same-revision native verdicts in exams; use the displayed revision for marks and balance without overwriting the saved pin. Syntax, selected module imports and local serving checked. Browser connections refused; exam fallback, corrected tables and switching libraries not exercised end to end. |
| 6 | Authoring v1 integrated locally | 2739acc | Separate authoring schema and browser transfer. Disposable Chromium draft and scheme saves/reloads passed in the authoring session. Live listening import and browser audio/PDF recuts were not verified. Question-bank versioning remains separate. |
| 6 — question bank | On main | cdcd156 | Disposable SQLite checks: new and unversioned banks with and without `whiskers_job`, preserving job rows; rejected an incompatible table without altering the source image; exported and merged a disposable bank. No live bank upgrade. |
| Hosted authoring | On main | 4822e34 | Uses the existing authoring v1 schema and a separate publication queue. Disposable Hosted checks: first save, conflicting saves, reopen and backup sidecar. No live deployment. |
| Hosted watchdog | On main | 2fc4db6 | Restarts after an hour in the same active stage without progress; retains the in-flight record. Simulated clock and reports checked slow saves, progress resets, stalls and idle. No live recovery run. |
| Browser follow-up | Checked; no changes | — | Disposable Chromium created a v1 bank and migrated and reopened a Hosted browser draft. The exam renderer showed the missing-revision notice and corrected table with supplied data. Local switching was disabled during a held document check and succeeded after it finished. No real long-running Hosted import or end-to-end correction authoring. |
| Whiskers revision history | On main | 402d37e | Component comments moved verbatim to [one notes file](../webui/whiskers/versions-notes.md). Executable lines unchanged; no version bumps or extraction run. |
| Branch and worktree audit | Checked | — | E8 recovery and glyph work are on main as adapted commits cd83e25 and 879d996, not the original branch commits. Grouped extraction badges, per-component details and their styling remain in the saved extraction-record index, not on main. Nothing deleted. |

The first 4a comparison reported 189 changes but loaded two MuPDF builds
in one process with shared global callbacks. Disregard that run and its v1
cache. The result above uses fresh processes per paper and revision (v2).
