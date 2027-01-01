# Name

Peep is a recursive acronym: **PEEP** = Pedantic Exam Examining PEEP. Use this exact expansion wherever the name is explained, and write "Peep" in running text.

# Development philosophy

Peep is under active development. Development velocity, maintainability and economical use of AI quota are priorities. Verification must be proportionate to the scope and risk of the requested change.

# Quota conservation and interruption protocol

User instructions concerning remaining quota, stopping or wrapping up take precedence over normal development and verification workflows.

When the user indicates that quota is low, or asks to wrap up:

- Immediately stop expanding the task.
- Do not start new investigations, edits, tests or verification cycles.
- Complete only the minimum necessary to leave the current changes in a coherent state.
- Do not attempt to finish the entire original task.
- Leave unfinished work unfinished rather than exhausting the remaining quota.
- Preserve all useful work already completed.
- Briefly report outstanding work so another agent or future session can resume it.

When the user indicates critically low quota (5% or less):

- Stop all nonessential tool calls immediately.
- Do not run or create tests.
- Do not perform a final repository review.
- Do not undertake additional cleanup or documentation.
- Return a concise handover based on information already available.

A partially completed, recoverable implementation is preferable to exhausting the user's quota midway through an uncontrolled operation. Treat requests to wrap up as interruption commands, not requests to accelerate completion of the original task.

# Testing

- Do not create new tests, regression tests, fixtures, test harnesses or verification scripts unless explicitly requested.
- E7 exception: agents may build and maintain the regression runner and start only its bounded smoke set (at most 200 papers, two workers, short counts only) on owner-designated local originals. The owner runs larger sets and decides whether changes are acceptable. No new fixtures, synthetic papers, AI review of bulk outputs or disclosure of blind differences.
- Do not modify existing tests unless requested or necessary to reflect an intentional change in behaviour.
- Prefer code inspection and existing narrowly targeted tests.
- Simple, reversible changes do not necessarily require automated testing.
- Do not run full test suites, archive-wide extraction, bulk regression testing or AI-based visual verification without explicit permission.
- Do not repeatedly run tests after sufficient evidence of correctness has been established.
- Do not investigate or fix unrelated or pre-existing test failures.
- Never weaken or bypass existing tests merely to make a change pass.
- Comprehensive testing is a separate development activity, not an automatic part of every task.
- Exceptions apply when essential verification is necessary to protect database integrity, prevent data loss, maintain security or ensure safe migrations. Explain any such exception briefly.

# Scope and quota efficiency

- Implement the requested change without expanding its scope.
- Avoid opportunistic refactoring, unrelated improvements and unnecessary abstractions.
- Prefer the smallest maintainable change that addresses the underlying problem. Do not introduce brittle, question-specific workarounds.
- Reuse existing functionality and architectural knowledge rather than repeatedly rediscovering the codebase.
- Avoid unnecessary repository-wide searches, repeated file reads and large diagnostic outputs.
- Do not create extensive documentation, temporary scripts or intermediate artefacts unless they provide a clear benefit.
- Preserve existing architectural decisions unless explicitly asked to reconsider them.
- Stop once the requested outcome has been achieved.
- Keep completion reports concise: changes made, verification performed and outstanding limitations.
- Repository policy is available to Codex through this AGENTS.md and to GitHub Copilot through `.github/copilot-instructions.md`.
- Nested or future AI instruction files must preserve this policy; they must not override it with broader testing or scope requirements.

# Scaling

- Cost follows the work, not the library ([the plan](roadmap/growth.md#the-plan-cost-follows-the-work-by-design)). Opening, saving, planning,
  counting and refreshing read, send, keep and write only what the action concerns.
- Answers about the whole library are stored and changed by the save that changes them. Waiting work is an indexed queue
  in the library. What must visit everything goes in slices of a fixed size that survive a restart.
- No message, stored value or memory holds an entry for every document or question. No exception for the importer, a viewer
  or a fallback: not knowing what changed starts slices, never a read of everything.
- Design for ten times the present library. Before merging a change to such a path, run it on the newest backup and on a small library: the
  reads must be the same. State its budget in `webui/budgets.js`.

# Web application conventions

Read [the Peep Web UI guide](webui/README.md) before changing the browser interface.

- Extend the persistent shell in `webui/index.html`. The Question bank is the
  default workspace. Use workspace links for primary navigation, contextual
  panels for question materials, dialogs for short tasks, and Activity for jobs.
  A new backend capability alone does not warrant a page or route.
- Reuse the typography, colours, layout and control styles in `webui/desk.css`
  and `webui/fonts.css`. Use links for navigation and buttons for actions. Keep
  search, filters, question selection and jobs intact across workspace navigation.
- Open or initialize a bank folder before showing the workspace. Route document
  intake through that bank's `import/` directory and the shared import review.
  A single-file picker can stage a copy in `import/`. Show progress and errors
  from real operations, and report a saved result only after publication succeeds.
  Keep unfinished features out of action menus until they can do useful work.
- Exercise affected workflows in a browser only when this policy's proportionate
  testing standard calls for browser validation.
- SQLite is the single source of truth for extraction content, metadata,
  diagnostics, status, versions and revision history. Keep originals and assets
  in the repository. JSON communication is transient; do not persist extraction
  envelopes or manifests beside the database. Preserve legacy data compatibility.
- Intake uses bounded pools for checking and private PDF extraction.
  Imports stream automatically from checked batches (pausable, no confirmation step); keep publication serialized and
  recheck duplicates against the current library. Papers already extracted may share one save: each is prepared
  on the pages of those before it and reported only after that save is verified. Mark schemes already read, and
  source material (reports, inserts, transcripts, thresholds), share a save the same way; so do Hosted's library
  updates. A save takes as many as the last save's cost justifies (`saveRoom`). Intake accepts verified
  standalone question papers and mark schemes; a scheme publishes after its
  question paper is in the library and otherwise waits in `import/` without a
  recorded failure. Archives are held until archive review exists.

# Extraction development conventions

Read [the extraction architecture and maintenance contract](schema/extraction-versioning.md)
and [the review workflow](benchmark/DEVELOPMENT.md) before changing extraction.
Read the [extraction error register](benchmark/extraction-errors.md) first for
the affected categories and their dependencies. Trace existing fixes before
adding rules. Add or record examples only when the existing workflow requires it;
use existing focused checks rather than expanding verification automatically.
Report missing evidence explicitly. Never claim a skipped case passed.

For font, glyph or symbol work, consult the [Unicode and font findings](benchmark/unicode-reports.md).
Keep source encoding, semantic Unicode and rendering fonts separate: a subset
that prints correctly in the PDF need not work as a Unicode rendering font.

- Whiskers is Peep's only extraction engine: browser-native ES modules in
  `webui/whiskers/`, shared by the browser workers and the Node CLI
  (`tools/whiskers.mjs`). There is no Python engine, Pyodide runtime, parity
  target or fallback. The last Python implementation is tagged `python-final`;
  consult it as a reference only, never port it wholesale or keep it in step.
- Semantic code in `webui/whiskers/` must not import the DOM, workers, SQL
  drivers or a PDF library directly; evidence arrives through the provider
  adapters (`mupdf-evidence.js`, `webui/pdfjs-evidence.js`). Host concerns
  (folders, locks, publication) stay in `webui/`.
- `webui/whiskers/versions.js` is the one component registry. Each component has
  an independent positive integer behaviour revision; increment the affected
  components for meaningful output changes and follow dependency invalidation.
  Pure refactoring needs no bump. Every bump also declares in
  `webui/whiskers/scopes.js` which papers it can affect, or `"all"` with the
  reason it affects every paper ([rules](schema/extraction-versioning.md#update-scopes)).
  When in doubt, declare `"all"`. Register new components, dependencies and
  pipelines there. Keep detection/reconstruction together where they cannot be
  separated.
- Persist the engine identity, component and input versions on every new run.
  Preserve provenance during copying, exports, migration and reconciliation.
  Runs from another engine (including Python runs in existing banks) have
  unknown provenance; never stamp them with current versions.
- `schema/question_bank.sql` is the canonical SQLite schema. Change it
  deliberately, keep existing banks readable and preserve legacy data.
- Evaluate new dependencies for licence and static browser delivery. Use an
  existing narrowly targeted check for engine changes when risk warrants it; do
  not create fixtures or synthetic regressions without explicit permission.
  Rendering changes do not invalidate semantic extraction.
- Whiskers maintenance (`webui/whiskers/maintenance.js`, scheduled by
  `webui/whiskers.js`) starts when a writable library opens, with one document
  job at a time, and re-extracts question papers whose latest run is not from
  the current engine, components and evidence provider through the guarded
  revision activation in `webui/revision-preflight.js`. Prioritise newer years,
  then access. Scheme maintenance waits for the JS scheme pipeline.
- Keep the active revision, one version back, versions checked right
  (`question_check`) and stable question IDs; older
  machine drafts are pruned when a replacement is saved. A reverted update stops
  automatic updates. Validate before atomic publication;
  withhold splits/merges (except unused papers whose new marks make the printed
  total), approved/manual content and annotated questions for
  explicit review. Pin the visible question revision during background updates.
- Persist results and failures in the library. Keep started and interrupted
  notes in browser storage: a transient note is not worth a library save.
  Deduplicate across tabs and do
  not automatically repeat a failed input/version signature. A version bump alone must never rewrite stored provenance.
- Keep local PDFs, banks, generated reviews and user work out of commits.
- AI-assisted document interpretation is an optional route for any document,
  including external-AI responses. Follow `schema/ai-document/README.md` and its
  versioned contract; preserve source evidence, coverage and unknown provenance.
  Validate and review drafts before projection into the bank. Do not invent a
  deterministic syllabus component or copy current heuristic versions onto AI work.
