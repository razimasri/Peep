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
- During active development, use focused tests and exercise affected workflows
  in a browser. Do not run the broad `tools/test_browser_parity.py` suite as a
  routine development gate. Run it only when the user explicitly asks to create
  a pull request.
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
adding rules. Record new examples and run the earlier question checks for
every affected category across boards, including cases awaiting review.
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
  compatibility and use focused synthetic regressions for engine changes.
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
