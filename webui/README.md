# Peep Web UI

> **Python-era document.** Peep's only engine is now Whiskers in `webui/whiskers/` (registry: `webui/whiskers/versions.js`). Python file names and workflows below refer to the `python-final` tag. Where this conflicts with [AGENTS.md](../AGENTS.md) or the JS code, those win.

Open an existing Peep library or create one in an empty folder. Peep opens the
Questions workspace for that folder. Browse questions in the Explorer, search within a
branch or across the library, and select a result to see its preview, mark scheme,
examiner report and original PDF. The Catalogue shows corpus coverage and document
processing, with a secondary document list for inspection. The Assessments workspace
reserves a place for worksheet and exam construction.

## Application architecture

`index.html` hosts the shared navigation, toolbar and workspace regions. Hash links
switch between Questions, Catalogue, Assessments and Settings. `app.js`
keeps the shell, searches, filters, selected question and related-material panel in
the same tab. Workspace navigation keeps those settings and any current jobs.
Links from a source or a completed import intentionally focus the relevant paper or
document.

`python-extraction.js` owns the import dialog and Activity. Through
`extraction-client.js`, the worker runs the versioned Python browser API for
identification and extraction. The worker passes canonical rows to the Python
library writer. `library-storage.js` verifies the repository and commits the selected
folder's SQLite file. `browse-questions.js` supplies the list, revision details and
materials. `browser-bank.js` reads earlier IndexedDB imports for explicit recovery
in Settings. See the [library publication contract](../schema/library.md).

## Development extraction corrections

Alpha 0.2 uses JavaScript on all hosts. Sources and Catalogue expose **Re-extract
for review**: a private revision preview. **Replace saved extraction** explicitly
commits that result while retaining prior revisions and its needs_review status.
Closing without replacement discards it. Choose a question and, in developer mode, **Debug re-extracted
question**. Identity/protected-revision holds remain explicit. Saved questions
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

- **By syllabus** groups by exam board, syllabus, year, session, component and variant.
- **By year** puts year before exam board and syllabus.
- **By component** groups first by component, then board, syllabus, year, session and variant.

Select a branch label to browse all its questions. The chevron opens or closes its
children independently. In the tree, arrow keys move focus and expand or collapse
branches. Enter or Space selects the focused scope. Breadcrumbs move up that scope.
Search uses the current branch unless **Search entire library** is checked. The results
show the source, question number, available marks, and an excerpt of stored text.
The preview and materials stay beside the results. Drag the dividers or focus them
and use the left and right arrows. Explorer and materials can be collapsed.

The question preview starts with the syllabus catalogue font when available; otherwise
extracted font styles remain in use with Peep Exam Sans as the fallback. The Aa
switch in the top-right corner selects serif, automatic or sans serif. The choice stays in effect while browsing in the tab, and leaves the
rest of the interface unchanged. Serif text uses STIX Two Text, mathematics uses
STIX Two Math, and programming and pseudocode use Nimbus Mono PS. Automatic
maths styling follows source font evidence when available; the font button also
switches maths between serif and sans serif.

The open library's grouping, expanded branches, scope, search, selected question and
panel preferences are kept during workspace navigation. With a directly opened library,
the browser also remembers them on reload. A scope carries across grouping changes.
When the new grouping expresses it as a single branch, Peep reveals that branch.
Otherwise the breadcrumbs retain the scope while the new tree stays available.
**Unclassified** contains questions with no known paper placement.

### Navigation model

The question preview defaults to the whole question. Nested square part controls
in its header mirror the recorded part hierarchy. Select a part or subpart to
isolate it and its children, retaining ancestor wording for context; **All**
restores the whole question. Focus is retained when the same question is rendered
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
  affect, and the question split view for related materials. Use the Catalogue coverage matrix for corpus status and its contextual inspector
  for document-level information.
- Use links to navigate, buttons to make changes, and labelled inputs for filters
  and review. Use a dialog for choosing files or opening a library. Show background
  work and its outcomes in Activity.
- Use plain status text and keep durable success tied to publication. Give empty,
  unavailable, and failed states distinct labels. Hide an action when the current
  item or environment cannot use it, or explain the condition in its workspace.

## Open a library and import sources

1. Use **Open existing library** for a folder that already contains a Peep SQLite
   database. **Create a library** initializes an empty folder. Select it or make a
   new folder in the system picker. Peep adds `database/bank.sqlite`, `repository/` and `import/`
   and opens the Questions workspace.
2. Choose **Import folder**, then **Copy an archive folder** to stage source files while
   preserving their folder hierarchy. You can also copy files into `import/` yourself.
   In the same view, **Add a PDF to the folder** copies one file into `import/`.
   Peep preserves the original file and any different file already at that path.
   **Process first** moves a reviewed document to the front of the next batch.
   Use **Refresh inventory** after changing files. Automatic checks normally run
   every ten seconds when idle, or every ten minutes for 1,000 or more files.
   Folder access requires enumeration to detect changes. The browser keeps a
   disposable IndexedDB queue for this library, keyed by path, size, modification
   time, router and Python bundle. It remembers checks, exclusions, scheme choices
   and failures. Reopen the library and approve the remaining review to resume.
   SQLite and verified originals determine what was published. Clearing site
   data loses the queue and requires fresh identification.
   Activity shows one overall progress bar and a completed/total count for checks,
   imports and library updates. Checks show the number checked out of the files
   found, queued jobs and the current import. The import dialog also shows check progress and can be closed
   while checking continues. **Pause watching** stops automatic checks; cancelling
   a check also pauses watching until **Resume watching** is selected. Failed
   folder/database checks retry with backoff.
   Failed document checks wait for a changed file or **Try check again**, so an
   unreadable file does not repeatedly consume the worker.
   Use the import button pinned in the dialog header to ingest the folder. It can
   start the import while checks continue; watching alone does not start an import.
   Two Python workers check files concurrently in batches of 16. Once you approve
   import, a separate extraction worker processes checked files while the next
   batch is checked. Saving remains serialized. Schemes wait for matching question
   papers or the end of checking, then reuse saved paper captures. Later competing
   originals remain in import for review if their paper was already published.
   Cancel stops checking and unfinished imports; completed publications remain.
   External database changes refresh the question and source views.
3. All eligible files are selected automatically, including readable unidentified
   files kept as reference sources. Exact duplicates, unreadable files and competing
   originals are skipped. The short summary shows the import and skipped counts.
   **Files and options** opens the optional file list, selections, identification
   evidence and scheme choices. Peep still checks the printed cover against the
   filename using the canonical Python rules. A uniquely matching scheme is
   attached automatically; ambiguous choices can be resolved in Files and options.
4. Choose the import button in the header. Activity shows the next document,
   job totals, progress by syllabus and type, and the latest 40 jobs. A paired
   paper and scheme count as one job. Pause finishes the current document.
   Cancel stops remaining work. After refreshing, review failed files under
   **Files and options** and select them to retry. Review pages show 50 files.
   Streaming uses discovery order with newer files first within ready batches.
   Wait for checking to finish for library-wide selection and ordering.
5. Imported questions appear in Questions after Peep verifies the saved
   result and original PDFs. Papers with extraction diagnostics remain drafts and show
   **Partial · Review required**. Originals kept for reference appear in the catalogue.

Exact source duplicates are recognised by SHA-256, including ZIP members later
imported as loose files. Safe ZIPs are expanded for individual review; the original
container, member paths and filenames remain in source provenance. Nested archives
are retained without recursive expansion. Non-PDF resources can be catalogued
without extraction. Pre-release material, notices and specimens are recognised
as sources. See [identification and ingestion](../schema/cambridge-identification.md).
A second original for an
existing paper identity is skipped. If selected files present two new originals
for one identity, select one in Files and options. Valid PDFs with unverified identity
are included as reference sources without extraction. If Peep later identifies
a catalogue-only PDF as a supported paper, it can add the questions to that same
source. Unreadable PDFs and non-PDF files are reported in the review. Uncertain
combined schemes, reports, thresholds and syllabuses can be kept as sources.
Only supported scheme content is extracted. Associated PDFs appear next to the
question when the library has a matching paper or series link.

## Save, reconnect and move

After **Saved to library**, the complete folder can be reopened by Peep or Python.
Finish jobs and close other writers before backing up, moving or switching apps.
Copy `database/bank.sqlite` and `repository/` to back up the library. This storage format requires a
new library; re-import source documents from older libraries. Use **Open existing
library** to reconnect. If direct access is blocked, a folder snapshot supports
read-only browsing. Use **Locate PDF** or **Find missing originals** to match files
by checksum. To import again, reopen the folder and grant write permission.

Older browser-only imports are available under **Settings** in their original
profile and site. Open the original library folder, then use **Copy earlier imports
to this library**. The existing IndexedDB entries survive recovery. The result
reports conflicts or missing files and can be retried after interruption.
Settings shows a count and sample filenames of those browser records. They are
separate from the selected folder: deleting or recreating a library does not erase
them. Opening a new library does not show a recovery warning or copy old work.

## Run and verify

```powershell
.\.venv\Scripts\python.exe -B tools/build_browser.py --dependencies
.\.venv\Scripts\python.exe -B tools/serve_browser.py
```

Open `http://127.0.0.1:8000/`. See the [browser architecture and parity
guide](../schema/browser-extraction.md) for the execution path, dependency pins,
known limitations and tests. Pages deployment generates the same runtime assets
and publishes `webui/`. Keep local PDFs, bank files and credentials out of the
served directory.

In repository **Settings → Pages**, set the source to **GitHub Actions**. Each
push to `main` runs **Deploy Peep Web UI** automatically. To redeploy manually,
run the workflow from `main` in **Actions**. The default standalone site is
[Peep on GitHub Pages](https://razimasri.github.io/Peep/).


## Processed originals

Successful imports verify hashes and store original PDFs in `repository/`, and extracted
graphics and records in SQLite. Only then are matching originals removed from
`import/`. Failed imports remain in `import/`. Files outside it are never deleted.

Canonical Python paths organise identified documents, for example:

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
diagnostics read run history directly from SQLite. Recover older browser imports through Settings.

## Whiskers background maintenance

Whiskers is Peep's canonical extraction engine. Opening a writable library starts
one background maintenance job at a time. Activity brings imports, library checks
and library updates together. Library updates shows plain-language progress,
documents remaining, documents updated this session, items needing attention and
Pause/Resume. Filenames, processing phases and full error messages are available
under **Technical details**. The active document has an indeterminate progress
bar and processing phase. A reliable percentage is not yet available. Requesting
another document leaves the active document running and joins the document
lock at the next opportunity. The queue shows preparation and saving stages.
Use Move up and Move down to reorder requested documents, or Remove to take one
out of the queue. Skip current file stops an active extraction. Removed and
skipped files are excluded from automatic updates until the library is reopened;
requesting one again makes it eligible immediately. A scheme still waits for its
question paper, even if it is higher in the queue.
Saving finishes before the requested document starts. Pause finishes the current document; closing the tab
stops browser work. Explicit requests can run between import documents.
Foreground imports take priority over automatic maintenance.
Automatic intake checks yield between checks to maintenance. Replacements
rejected by an older publisher can retry once after a publisher activation fix;
other unchanged failures remain stopped.

Browsing a question prioritises its outdated paper and dependent scheme. Idle
work progressively handles the rest of the library, including unknown component
provenance. Old revisions remain readable until successful replacement is saved;
the visible question stays on its selected revision until another is selected.
Completed updates and failed-job checkpoints survive reopening. Unchanged failed
jobs do not retry automatically. Approved/manual work, annotated questions,
changed question identities and replacements needing review are kept for review.
Read-only libraries and reference-only catalogue sources are not re-extracted.
See [the Whiskers maintenance contract](../schema/extraction-versioning.md).

## Choosing a local extraction engine

In a question's **Source** panel, use the bug icon beside **Open PDF** to open
the printed-overlay debugger. It replays the selected revision over a faded
original, including blue question text and marks, purple choices, typeset
maths, response spaces, saved artwork, and continuation pages. Turn off
**Show extracted overlay** to compare with the original, or download the
layered PDF.

The debugger reads the selected revision and its required artwork from the same
read-only sql.js snapshot as the HTML preview. Only that disposable SQLite subset
and the original PDF are sent to the Python painter, not the whole library. The
subset is rendering input only and is never saved or published as a bank.

In **Catalogue**, select **Review duplicates**, open a document in a competing
source group, choose which original to keep, and select **Delete selected
duplicates**. Identical loose files staged for import can be removed with
**Remove identical copy** under **Import folder → Files and options**.

The hosted site and the default local server use browser Python. Whiskers
keeps its worker warm while a writable bank is open. Opening a different
bank, skipping an active browser extraction or updating the engine may
require another startup. Browsing uses a read-only sql.js snapshot so that
question selection does not wait for worker jobs. The library worker handles
publication and diagnostics and closes its SQLite connection after each job.
Those jobs can still load a second whole database image temporarily.

For native PDF extraction, install the project's Python dependencies and
build the browser runtime as described above. Start the local server with

```powershell
.\.venv\Scripts\python.exe -B tools/serve_browser.py --native
```

Open `http://127.0.0.1:8000/?engine=native`. Use the same bank and close
other writers first. To switch back, reopen `http://127.0.0.1:8000/`.
The local server receives each requested PDF, optional scheme and any
required previous extraction records. The browser still handles checks,
maintenance planning and publication through the selected folder. Python in
the browser is still required. Cancelling discards the result, although a
native job may finish computing before the server accepts another extraction.
Restart the server after engine changes.

## Catalogue coverage

Catalogue defaults to compact matrices grouped by syllabus and document role.
Paper components and variants run down; years run across with narrow session
subcolumns derived from recorded metadata. Symbols and tooltips show processing
status; the inspector holds the full detail. Document-role filters include question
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

Select a cell to inspect originals, associated resources at their actual scopes,
extractor versions, diagnostics and run history. Whiskers' canonical read-only
maintenance planner assesses component and alignment age, including unknown
provenance; the catalogue does not maintain its own extraction-version rules.
If that assessment fails, the error is shown and stored extraction states remain
available. The document list is a secondary view using the same filters.

Focused verification (optional local library paths stay private):

```powershell
.\.venv\Scripts\python.exe -B tools/test_catalogue.py --library database/bank.sqlite
```
