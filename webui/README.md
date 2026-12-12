# Peep Web UI

Peep opens the Question bank. Browse questions with syllabus and paper filters, search
stored text and paper names, and select a question to see its preview, mark scheme,
examiner report and original PDF. The Source catalogue lists original documents and
their extraction state. The Assessments workspace reserves a place for worksheet and
exam construction.

## Import documents

1. Choose **Import documents** in the toolbar. Select PDFs or a folder. If you have a
   saved bank folder open, **Import from bank folder** in the catalogue selects files
   from its `import/` directory and opens the same review.
2. Review the identifications, duplicate checks and proposed actions. Peep checks the
   printed cover against the filename using the canonical Python rules. Cambridge MCQ
   and written question papers can be extracted. A uniquely matching MCQ scheme is
   offered with its paper. Change the scheme selection to extract the paper alone
   or resolve an ambiguous match.
3. Choose **Start import**. The Activity drawer shows each queued document and reports
   runtime startup, dependency loading, extraction, publication and the final
   state. Close the drawer to browse elsewhere while processing continues. Reopen it
   from the toolbar to retry or cancel unfinished work.
4. Imported questions appear in the Question bank after the browser bank commits the
   result and original PDFs. Papers with extraction diagnostics remain drafts and show
   **Partial · Review required**. Originals kept for reference appear in the catalogue.

Exact PDF duplicates are recognised by SHA-256. A second original for an
existing paper identity is skipped. If selected files present two new originals
for one identity, select one in the review. Valid PDFs with unverified identity
can be kept by explicitly selecting them during review. If Peep later identifies
a catalogue-only PDF as a supported paper, it can add the questions to that same
source. Unreadable PDFs and
non-PDF files are reported in the review. Written schemes, reports, thresholds
and syllabuses can be kept as sources. Only supported scheme content is
extracted. Associated PDFs appear next to the question when the bank has a matching
paper or series link.

## Browser and saved banks

Browser imports are saved in IndexedDB on this device for the current site origin
and browser profile. The bank keeps canonical API envelopes, original PDFs and
linked schemes. Clearing site data removes the browser bank. An import continues
while navigating inside Peep. Reloading or closing the tab ends unfinished work,
and previously committed documents remain in the bank.

**Open saved bank** opens a folder or SQLite file and brings its questions and
catalogue into the same workspace. Peep reads the selected SQLite snapshot with
sql.js. Imports from the web interface go to the browser bank. The native folder
tool can publish to a folder bank.

- **Open folder** selects the only database in a folder, or a uniquely named
  `bank.sqlite` if there are several. The wordmark and workspace links keep the same
  shell open. In browsers with directory handles, Peep remembers the selected
  folder and reopens it when access is already granted. **Reopen last folder**
  requests access again when required. A browser folder snapshot is also supported.
- **Open database** opens a single file. Use **Connect source folder** in the
  catalogue to grant access to the folder containing its matching database and
  repository. **Locate PDF** checks the recorded repository path and compares
  checksums. **Find missing originals** matches additional selected PDFs by checksum.
- **Create SQLite bank folder** uses writable folder access in a supported standalone
  browser to make `database/bank.sqlite`, `import/` and `repository/`. Stored paths
  are relative to `repository/`. Keep the served schema copy and canonical
  `schema/question_bank.sql` in sync.

The toolbar, split question view, table, dialogs and activity drawer use the
same [stylesheet](desk.css), Peep logo and licensed Peep Exam Sans font. Navigation
between workspaces keeps filters and question selection in the tab.

## Audit of the previous interface

| Surface | What it did | Current entry point |
| --- | --- | --- |
| `index.html` and `python-extraction.html` | Identical Desk, Papers and Questions layouts. The Desk showed session totals. Add papers opened a picker, and its Papers form submitted real PDFs to the worker. The extraction run switched views and displayed temporary results. Search matched entire paper panels. | Question bank opens directly. Import review leads to a background job, with filtering at the individual question level. |
| `folder-tools.html` | Separate saved-bank launcher, folder creation, SQLite question pagination and source matching. It had its own styles and reset browsing state on navigation. | The same folder tools are in the shell's saved-bank dialog and Source catalogue. The old URLs open the shell. |
| **Extract papers** in the saved bank | Installed a leave-page cancellation handler, then assigned `window.location.href` to the separate extraction page. Dismissing the prompt could leave the user on the same page. The handler passed neither the open bank nor its PDFs to extraction. | Import begins in a dialog. The catalogue can send files from the open bank's import folder to the dialog. |
| **Extract local papers** link | Opened the home copy of the same extraction screen. It was a second path into the worker, with another independent session. | The toolbar exposes **Import documents**. |
| Saved-bank extraction summary, result list and database download | Hidden remnants of previous browser persistence with no producer on the active path. | Activity shows live states and IndexedDB publication. |
| Router override, diagnostics, cancel and result export | The router override and worker cancellation were real. The original batch summary was temporary and the UI exported structured JSON. | Settings owns the override and live runtime diagnostics. Activity owns cancellation, retries and per-job diagnostics and export. |
| Native loopback service | Separate, optional developer tool. It imports matched Cambridge MCQ pairs into a local SQLite bank. | The native command remains available from the repository. |

The earlier desk mockup supplied Peep's warm palette and dense split layouts.
The shell keeps those conventions and uses actual data for the list, preview,
materials and activity.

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
