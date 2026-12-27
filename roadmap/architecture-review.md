# Architecture review, alpha 0.8

[Roadmap](../ROADMAP.md) · [E7: regression checking and maintainability](extraction.md#e7-regression-checking-and-maintainability)

28 December 2026, on main at 65577f0, after the native figures, the maths and
pagination were merged. Read from the code alone: nothing was run, no library
was opened and no output was judged. Four areas were read: the Whiskers engine,
storage and revisions, intake and Hosted, the application shell and exam
builder. The claims marked **checked** were confirmed a second time against the
code. Line numbers are those of 65577f0. Findings only; nothing was changed.

**Verdict.** The foundations are right and stay. What needs to change is of
four kinds: a teacher's work kept outside the library, one rule written in
several places, layers that reach into each other, and order held only in the
body of a long function. Length is not a finding.

## Sound, keep

- **One way to save.** Every save goes through one commit function that writes
  against a baseline, verifies, and reports an unclear result without repeating
  it (`webui/library-storage.js:248-302`). Changes are prepared on a copy and
  published whole.
- **One engine, one intake.** Hosted's importer is a headless browser running
  the same `webui/` code. There is no second importer.
- **Views send no SQL.** They ask the bank through `peep-folders.js` and
  `library-client.js`; SQL runs only in the library worker.
- **Lock order is kept.** The document lock is always taken before the save lock.
- **Provenance is written once**, at the insert of a run, and never updated.
- **The engine is deterministic.** Module caches are pure memos; only three
  adapter files import a PDF library; IB sits behind hook modules.
- **Figure readers share one signature**, and exam-builder modules are small
  factories with their dependencies passed in.
- **Hosted access.** Password on everything but the importer, which is
  loopback only with a one-time token; file paths reject `..` and symlinks.

## Findings, most important first

### 1. A teacher's work is outside the library

- **Exam drafts and schemes of work are kept only in the browser's storage**
  (checked: `webui/exam-maker.js:84`, `webui/plan-view.js:58`). Clearing site
  data loses them; backup, export and merge never see them; two tabs overwrite
  each other's exam draft. *Change:* one exam store behind both modules, then
  tables in the library. The tables need the owner's approval.
- **A saved exam is not held at the revision it was saved with** (checked:
  `webui/app.js:2281-2288`). The revision is stored but the exam is drawn from
  the question's current one, so a background re-read changes a saved exam
  without notice. *Change:* draw from the saved revision while it exists, and
  say "updated since saved" when it does not.

### 2. One rule, written several times

- **Which revision is shown: seven copies, one different** (checked). The
  figure listing in `webui/library-worker.js:837-838` falls back to the newest
  revision whatever its review state; the other six take approved or draft
  only. *Change:* one exported SQL fragment, used everywhere.
- **Order of work: three copies.** `webui/intake-order.js`, two comparators in
  `webui/whiskers/maintenance.js`, and a re-sort written twice in
  `webui/intake.js`. Recently viewed papers affect updates but not imports.
  *Change:* one rank function.
- **Which figure reader runs: two copies with different rules** (checked:
  `webui/whiskers/kernel.js:528` and `:780`). Written papers and multiple
  choice each list the readers by hand. *Change:* one ordered table of readers,
  which also drives `records.js` and the CLI.
- **A figure format is registered by hand** in the kernel, `records.js`, the
  CLI, `app.js` (a list and about 40 imports), the type tags, an SQL list in
  the library worker, the serialiser, guides, validators and CSS. `tree` stands
  twice in `webui/native/formats.js`. *Change:* one descriptor per format.
- **Maths is built four times** on a thin shared base: see
  [E7](extraction.md#e7-regression-checking-and-maintainability).

### 3. Layers reach into each other

- **The engine loads interface code** (checked). Four engine modules import
  `readQuestion` from `webui/browse-questions.js`, which imports `ui.js`; the
  Node CLI loads all of it. `maintenance.js` imports a module that uses browser
  storage. *Change:* move `readQuestion` and the series rank to modules without
  the page, imported by both sides.
- **`webui/whiskers/` holds three layers** where the contract describes one:
  readers, storage (`records.js`, `reconciliation.js`, `private-append.js`) and
  scheduling (`maintenance.js`). *Change:* a subfolder and an import rule for each.
- **The question renderer lives in `webui/app.js`** (`:1046-1520`,
  `:2282-2372`) with module state. The exam builder receives it only as a
  function passed in, so the answer key and reference inserts would mean
  editing `app.js`. *Change:* move it to its own module, unchanged.
- **Shared primitives live in feature files**, which causes both import cycles:
  eight files around `chart-series.js`, and `written-math.js` with
  `written-display.js`. *Change:* move about nine helpers to a leaf module.
- **Exports read the drawn page by class name** (`webui/exam-document.js`).
  *Change:* share the class names as constants with the renderer.

### 4. Order held only in a long function

- **The reading order has no written contract.** `reconstruct` in
  `kernel.js:155-1073` is about 40 ordered steps that change shared data in
  place, among them the set of ink already claimed. *Change:* keep the order,
  make it a named list of stages over one page context, and document what each
  may claim.
- **Importing is about 60 variables inside one function** (`installImport`,
  `webui/intake.js`). Its phase is a combination of flags; resetting on a
  change of library does not stop a check already running (checked:
  `:2026-2058`). Three roles share it: Web, the Hosted viewer and the Hosted
  importer, whose status is read from the page's wording. *Change:* one phase
  value, a reset that waits, then split at the seams already there.
- **Page state in module variables** in three maths files. Safe while one page
  is read at a time. *Change:* pass it in the page context.

### 5. Schema upkeep

- **No schema version.** Upkeep matches the exact text of table definitions,
  by hand, inside the engine folder (`webui/whiskers/private-append.js`). A
  table added to the schema and forgotten there stops every existing bank from
  saving: safe, but nothing warns while developing. *Change:* one ordered list
  of steps by `PRAGMA user_version`.
- **An old copy of the schema is in the repository** (`webui/question_bank.sql`,
  701 lines against 952) and fetched from four places; `whiskers_job` is
  defined only in JavaScript. *Change:* delete the copy, one loader, and the
  table into the canonical schema.

### 6. Hosted and failures

- **The Hosted watchdog measures a heartbeat, not progress** (checked:
  `tools/hosted/import-worker.mjs:129`). The page's timer keeps reporting while
  a save hangs, and requests to the library worker have no time limit. The page
  already sends its stage and seconds; the server ignores them. *Change:*
  restart on the same stage with no save for a long bound. This belongs with
  [E8](extraction.md#e8-every-paper-imports-heavy-pages-and-the-order-of-reading).
- **Import failures are kept in a cache described as disposable**, where the
  policy says failures persist in the library. *Decide and write down which.*
- **A person's action waits for the document in hand**, up to 180 seconds on
  Hosted. That matches the README but is weaker than "outranks all background
  work". *State the bound, or cancel background reads on a request.*
- Suspected, not confirmed: a stalled download of the database holds the
  server's write gate; the local-folder check for another writer compares size
  and time only; two Web tabs both read the same import folder.

### 7. Smaller

- **`versions.js` is a changelog**: 2,555 of 2,688 lines are comments (checked),
  and almost half of recent commits touch it. Its declared dependencies do not
  decide anything, because a run is compared against the whole pipeline.
  *Change:* move the history out; then make the dependencies honest or say that
  the grain is the pipeline.
- **The evidence type omits what the kernel relies on** (`pageText`, glyphs,
  symbols), and the two providers build page text by different functions.
- **Failures that vanish.** No page-wide handler for an unhandled failure;
  three empty catches hide real ones (`peep-folders.js:683`,
  `revision-preflight.js:127`, `debug-corrections.js:243`), besides those of
  the engine listed in E7.
- **Cambridge is written into the shared readers; IB is a set of hooks.** Give
  Cambridge the same hooks before a third board.

## Order of consolidation

1. **Now, small and safe, no runner needed:** the differing shown-revision rule
   (2), holding a saved exam at its revision (1), the three hidden failures and
   the page-wide handler (7), deleting the schema copy (5).
2. **Before more exam builder work:** the exam store and its tables (1), the
   renderer out of `app.js` (3). Both are where the builder grows next.
3. **The regression runner** ([E7](extraction.md#e7-regression-checking-and-maintainability)
   step 1). Everything below changes the engine and waits for it.
4. **Engine, each step proved by unchanged hashes:** the leaf module that ends
   the cycles, one reader table and one format descriptor, the named stages,
   `readQuestion` out of the interface, then the shared maths base.
5. **Import:** one phase value and the reset, with E8; the split after.
6. **Schema version**, with the next schema change.

**For the owner to decide:** tables for exams and schemes of work; the testing
rule for the runner (E7); where import failures are kept; the bound on how long
a person waits for background work.

## Not examined

The C helper that writes the database on Hosted and what a crash in mid-save
leaves; the SQLite file layer in the browser; pruning of revisions; whether
merge and export keep provenance row by row; the insides of the maths and chart
readers and of the scheme readers; the catalogue, the debugger and the syllabus
pages; CSS and `index.html`; listeners that are never removed; cost of
pagination on the main thread. Nothing was run.
