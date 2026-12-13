# Peep Web UI

Open an existing Peep bank folder or create a bank in an empty folder. Peep opens the
Question bank for that folder. Browse questions in the Explorer, search within a
branch or across the bank, and select a result to see its preview, mark scheme,
examiner report and original PDF. The Source catalogue lists original documents and
their extraction state. The Assessments workspace reserves a place for worksheet and
exam construction.

## Application architecture

`index.html` hosts the shared navigation, toolbar and workspace regions. Hash links
switch between Question bank, Source catalogue, Assessments and Settings. `app.js`
keeps the shell, searches, filters, selected question and related-material panel in
the same tab. Workspace navigation keeps those settings and any current jobs.
Links from a source or a completed import intentionally focus the relevant paper or
document.

`python-extraction.js` owns the import dialog and Activity. Through
`extraction-client.js`, the worker runs the versioned Python browser API for
classification and extraction. `browser-bank.js` commits each paper and its
originals together in IndexedDB for the open bank folder. The bank view refreshes
after publication.
`peep-folders.js` opens saved SQLite banks with read access and `browse-questions.js`
reads their stored questions for the same view. The application does not schedule
maintenance jobs. See the [browser extraction architecture](../schema/browser-extraction.md).

## Question bank explorer

- **By syllabus** groups by exam board, syllabus, year, session, component and variant.
- **By year** puts year before exam board and syllabus.
- **By component** puts component before year and session within each syllabus.

Select a branch label to browse all its questions. The chevron opens or closes its
children independently. In the tree, arrow keys move focus and expand or collapse
branches. Enter or Space selects the focused scope. Breadcrumbs move up that scope.
Search uses the current branch unless **Search entire bank** is checked. The results
show the source, question number, available marks, and an excerpt of stored text.
The preview and materials stay beside the results. Drag the dividers or focus them
and use the left and right arrows. Explorer and materials can be collapsed.

The open bank's grouping, expanded branches, scope, search, selected question and
panel preferences are kept during workspace navigation. With a directly opened bank,
the browser also remembers them on reload. A scope carries across grouping changes.
When the new grouping expresses it as a single branch, Peep reveals that branch.
Otherwise the breadcrumbs retain the scope while the new tree stays available.
**Unclassified** contains questions with no known paper placement.

### Navigation model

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
Keep the original question ID and retain an unclassified placement where the bank
has no classification evidence.

## Design conventions

- Use the Peep Exam Sans styles from `fonts.css` and the palette, spacing, borders
  and focus styles from `desk.css`. Keep controls compact and question content
  readable in the central preview.
- Use the shared toolbar for global actions, filters adjacent to the list they
  affect, and the question split view for related materials. Use the catalogue
  table for document-level information and status.
- Use links to navigate, buttons to make changes, and labelled inputs for filters
  and review. Use a dialog for choosing files or opening a bank. Show background
  work and its outcomes in Activity.
- Use plain status text and keep durable success tied to publication. Give empty,
  unavailable, and failed states distinct labels. Hide an action when the current
  item or environment cannot use it, or explain the condition in its workspace.

## Open a bank and import sources

1. Use **Open existing bank** for a folder that already contains a Peep SQLite
   database. **Create a bank** initializes an empty folder. Select it or make a
   new folder in the system picker. Peep adds `database/bank.sqlite`, `import/`, and
   `repository/` and opens the Question bank.
2. Move exam PDFs, ZIP archives or other resources into the bank's `import/` folder in
   your file manager. Choose **Import folder** to scan it, including subfolders.
   In the same view, **Add a PDF to the folder** copies one file into `import/`.
   Peep preserves the original file and any different file already at that path.
   **Process first** puts the added PDF at the front of the next batch.
3. Review the identifications, duplicate checks and proposed actions. Peep checks the
   printed cover against the filename using the canonical Python rules. Cambridge MCQ
   and written question papers can be extracted. A uniquely matching scheme is
   offered with its paper. Change the scheme selection to extract the paper alone
   or resolve an ambiguous match. An attached scheme is included with its selected
   paper. A verified unattached scheme can be captured pending its question paper.
   A later scheme reuses a browser-owned paper's stored question structure.
4. Choose **Start import**. The Activity drawer shows each queued document and reports
   runtime startup, dependency loading, extraction, publication and the final
   state. Close the drawer to browse elsewhere while processing continues. Reopen it
   from the toolbar to retry or cancel unfinished work.
5. Imported questions appear in the Question bank after the browser bank commits the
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
for one identity, select one in the review. Valid PDFs with unverified identity
can be kept by explicitly selecting them during review. If Peep later identifies
a catalogue-only PDF as a supported paper, it can add the questions to that same
source. Unreadable PDFs and non-PDF files are reported in the review. Uncertain
combined schemes, reports, thresholds and syllabuses can be kept as sources. Only supported scheme content is
extracted. Associated PDFs appear next to the question when the bank has a matching
paper or series link.

## Browser and saved banks

Browser imports are saved in IndexedDB on this device for the selected bank folder,
site origin, and browser profile. The bank keeps canonical API envelopes, original PDFs and
linked schemes. Clearing site data removes the browser bank. An import continues
while navigating inside Peep. Reloading or closing the tab ends unfinished work,
and previously committed documents remain in the bank.

Peep prefers `database/bank.sqlite` and can also open a folder with a single SQLite
database or a uniquely named `bank.sqlite`. It reads that database with sql.js.
With directory handles, Peep remembers the last bank and reopens it when permission
has already been granted. Without direct folder access, opening a folder snapshot
still supports SQLite browsing. Creating a bank and adding a PDF require write
access from a supported standalone browser. **Locate PDF** and **Find missing
originals** match related PDFs by checksum.

Web extraction results are stored for the open folder in the browser. The native
folder tool can publish into the bank's SQLite database. If this profile has imports
from before folder-specific storage, Settings offers to copy them into the open bank.
Keep the served schema copy and canonical `schema/question_bank.sql` in sync.

The toolbar, split question view, table, dialogs and activity drawer use the
same [stylesheet](desk.css), Peep logo and licensed Peep Exam Sans font. Navigation
between workspaces keeps filters and question selection in the tab.

## Audit of the previous interface

| Surface | What it did | Current entry point |
| --- | --- | --- |
| `index.html` and `python-extraction.html` | Identical Desk, Papers and Questions layouts. The Desk showed session totals. Add papers opened a picker, and its Papers form submitted real PDFs to the worker. The extraction run switched views and displayed temporary results. Search matched entire paper panels. | Question bank opens directly. Import review leads to a background job, with filtering at the individual question level. |
| `folder-tools.html` | Separate saved-bank launcher, folder creation, SQLite question pagination and source matching. It had its own styles and reset browsing state on navigation. | The same folder tools are in the shell's saved-bank dialog and Source catalogue. The old URLs open the shell. |
| **Extract papers** in the saved bank | Installed a leave-page cancellation handler, then assigned `window.location.href` to the separate extraction page. Dismissing the prompt could leave the user on the same page. The handler passed neither the open bank nor its PDFs to extraction. | Import begins in a dialog. The catalogue can send files from the open bank's import folder to the dialog. |
| **Extract local papers** link | Opened the home copy of the same extraction screen. It was a second path into the worker, with another independent session. | The toolbar exposes **Import folder**. |
| Saved-bank extraction summary, result list and database download | Hidden remnants of previous browser persistence with no producer on the active path. | Activity shows live states and IndexedDB publication. |
| Router override, diagnostics, cancel and result export | The router override and worker cancellation were real. The original batch summary was temporary and the UI exported structured JSON. | Settings owns the override and live runtime diagnostics. Activity owns cancellation, retries and per-job diagnostics and export. |
| Native loopback service | Separate, optional developer tool. It imports matched Cambridge MCQ pairs into a local SQLite bank. | The native command remains available from the repository. |

The earlier desk mockup supplied Peep's warm palette and dense split layouts.
The shell keeps those conventions and uses actual data for the list, preview,
materials and activity.

## Current control audit

| Surface | Control | Behaviour and feedback |
| --- | --- | --- |
| Shell | Skip to workspace, Peep wordmark, Question bank, Source catalogue, Assessments, Settings | Links focus the main area or switch workspaces in place. Workspace changes update the current link and focus the heading. Assessments explains its planned status and links back to the bank. |
| Startup and toolbar | Open existing bank, Create a bank, Change bank, Import folder, Activity | Open or initialize a bank through the folder picker. Change bank returns to startup. Import folder checks the open bank's intake directory and Activity counts unfinished documents. |
| Question bank | Explorer grouping, branch labels and chevrons, breadcrumbs | Rearrange the hierarchy, select a scope, or expand a branch. Counts include distinct questions beneath each branch. |
| Question bank | Search questions, Search entire bank, question results | Search within the branch or across the bank. Select a result to preview it. The result count and empty state reflect the search. |
| Question bank | Hide explorer, Hide materials, panel dividers | Collapse or expand the side panels, or resize them with a pointer or keyboard. |
| Related material | Mark scheme, Examiner report, Source | Switch the panel for the selected question. It displays linked content and originals, or describes what is missing, unextracted or failed. |
| Related material and catalogue | Open PDF, Locate PDF | Open a known original, at the source page when available. Locate PDF checks the saved bank's files by checksum and reports a match or how to find a missing original. |
| Related material and Activity | Extraction record, Extraction diagnostics, Download extraction JSON | Expand the relevant record or diagnostics. Download exports the corresponding canonical result to a JSON file. |
| Source catalogue | Search sources, Document type, Browse questions | Filter the source table by filename and type. Question-paper rows with available questions link to the bank with the paper selected. |
| Saved-bank sources | Find missing originals | Match additional originals by checksum for SQLite records with source links. |
| Import dialog | Check for new PDFs, Add a PDF to the folder | Scan the bank's intake directory again or copy one PDF there. Review lists supported actions, duplicates, identity issues, and invalid documents. |
| Import review | Document checkboxes, Mark scheme selector, Process first | Include a reviewed document, choose its matching scheme, or move the last PDF added through the picker to the front of the next batch. |
| Import review | Cancel check, Try check again, Start import | Stop a running check, retry a cancelled or failed check, or queue the reviewed selection. Start import becomes available when the selection can proceed. |
| Import dialog | Close or Escape | Dismiss the dialog and return to the application. An import review can be reopened from the toolbar. |
| Activity | Close or Escape, Cancel remaining | Close the drawer without interrupting jobs, or stop unfinished work explicitly. The drawer keeps completed outcomes visible when reopened. |
| Activity | Browse questions, View source, Review and retry | Open the completed paper or catalogue entry, or return a failed or cancelled item to import review. |
| Startup | Reopen, Choose another folder, Return to open bank | Reopen the remembered folder, choose a different folder, or return to the current workspace. When direct access fails, a read-only folder snapshot is available. |
| Settings | Check runtime, Router path | Check real runtime availability and versions, or set a route override for future reviews in the current tab. |

## Remaining work

The initial slice supports browsing saved banks and importing into the browser
bank. Publishing browser imports into a saved SQLite folder will need a safe
write and reconciliation path. Written mark schemes and examiner reports can
be catalogued as source PDFs. Their content extraction, assessment construction,
and automatic maintenance are future work.

The next priorities are portable browser-bank export and safe publication to
SQLite, followed by better question and source presentation and broader browser
parity coverage. Browser extraction depends on the built Pyodide assets and
available browser storage. Missing assets or an unavailable runtime produce a
visible error. Saved-bank browsing has its own SQLite reader.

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

In repository **Settings → Pages**, set the source to **GitHub Actions**. In
**Actions**, run **Deploy Peep Web UI** from `main`. The default standalone site
is [Peep on GitHub Pages](https://razimasri.github.io/Peep/).


## Processed originals

Successful imports copy PDFs into the connected bank's repository, verify hashes,
save assets and a portable extraction manifest, and commit browser-bank records.
Only then are matching originals removed from import/. Failed extraction or
publication keeps intake files. Failed cleanup is reported as pending. Files
outside import/ are never deleted.

Canonical Python paths organise identified documents, for example:

```text
repository/
  Cambridge/IGCSE/0654/2025/
    0654_m25_qp_12.pdf
    0654_m25_ms_12.pdf
  assets/...
  extractions/<source-sha256>/<manifest-sha256>.json
  unclassified/<source-sha256>/<original-filename>.pdf
```

Filenames retain series, document role, component and variant. Different bytes at
an occupied PDF path receive numeric suffixes. Unidentified files use the hash
fallback rather than an invented identity. Manifests preserve source paths,
hashes and complete extraction results/provenance. Browser records retain stable
PDF bytes after intake deletion.

The browser working catalogue remains in IndexedDB. Portable repository manifests
do not yet populate database/bank.sqlite; that SQLite persistence adapter remains
separate work.
