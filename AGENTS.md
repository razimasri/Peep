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
- Do not modify existing tests unless requested or necessary to reflect an intentional change in behaviour.
- Prefer code inspection and existing narrowly targeted tests.
- Simple, reversible changes do not necessarily require automated testing.
- Do not run full test suites, browser/Python parity checks, archive-wide extraction, bulk regression testing or AI-based visual verification without explicit permission.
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
  testing standard calls for browser validation. Do not run broad parity checks
  without explicit permission.
- SQLite is the single source of truth for extraction content, metadata,
  diagnostics, status, versions and revision history. Keep originals and assets
  in the repository. JSON communication is transient; do not persist extraction
  envelopes or manifests beside the database. Preserve legacy data compatibility.
- Intake uses two bounded checking workers and one extraction/publishing worker.
  Approved imports stream from checked batches; keep publication serialized and
  recheck duplicates against the current library. Hold schemes for their papers.
  Browser-only recovery data belongs in Settings, not a fresh-library warning.

# Extraction development conventions

Read [the extraction architecture and maintenance contract](schema/extraction-versioning.md)
and [the review workflow](benchmark/DEVELOPMENT.md) before changing extraction.
Read the [extraction error register](benchmark/extraction-errors.md) first for
the affected categories and their dependencies. Trace existing fixes before
adding rules. Add or record examples only when the existing workflow requires it;
use existing focused checks rather than expanding verification automatically.
Report missing evidence explicitly. Never claim a skipped case passed.

- Components in `importers/extraction_versions.py` have independent positive integer
  behaviour revisions. Increment affected components for meaningful output changes;
  pure refactoring does not require a bump. Follow dependency invalidation.
- Register new executable components, dependencies and applicable pipelines. Keep
  detection/reconstruction together where the implementation cannot separate them.
- Persist component versions and input versions on every new deterministic extraction
  run. Preserve provenance during copying, exports, migration and reconciliation.
  Missing provenance is unknown; never stamp legacy content with current versions.
- Whiskers is the canonical Peep extraction engine. Python is canonical for both native and browser use.
  Both platform adapters call `importers/kernel.py`; do not add platform-specific
  extraction rules. Router paths may be overridden for alpha testing.
  `importers/browser_api.py` is the versioned UI boundary; platform operations
  belong in adapters, never independent JavaScript extraction heuristics.
  Generate browser Python from canonical sources with `tools/build_browser.py`;
  never edit generated distribution copies. Evaluate new dependencies for Wasm
  compatibility. Use an existing narrowly targeted check for engine changes when
  risk warrants it; do not create fixtures or synthetic regressions without
  explicit permission.
  Follow [the browser architecture](schema/browser-extraction.md). Rendering
  changes do not invalidate semantic extraction.
- Whiskers maintenance starts when a writable library opens, with one document
  job at a time. Reuse the component registry, canonical kernel and library
  publisher; never add browser extraction heuristics. Prioritise newer years,
  then access and revision distance. Sweep outdated and unknown-provenance runs.
- Keep old revisions and stable question IDs. Validate before atomic publication;
  withhold splits/merges, approved/manual content and annotated questions for
  explicit review. Pin the visible question revision during background updates.
- Persist checkpoints/failures in the library. Deduplicate across tabs, run QPs
  before dependent schemes, and do not automatically repeat a failed input/version
  signature. A version bump alone must never rewrite stored provenance.
- Keep local PDFs, banks, generated reviews and user work out of commits.
- AI-assisted document interpretation is an optional route for any document,
  including external-AI responses. Follow `schema/ai-document/README.md` and its
  versioned contract; preserve source evidence, coverage and unknown provenance.
  Validate and review drafts before projection into the bank. Do not invent a
  deterministic syllabus component or copy current heuristic versions onto AI work.
