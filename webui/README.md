# Peep Exam Extractor and Preparer

## Alpha test workflow

The newer desk layout is retained without fictional content. **Desk** shows actual
session totals and selected files, **Papers** selects PDFs and runs extraction,
and **Questions** shows the real results. **Add papers** opens the paper picker;
search filters extracted output. Unimplemented sets/notes actions are omitted.
Select local question PDFs, optionally select matching
MCQ mark schemes, and choose **Extract papers**. Real results, source links,
diagnostics and downloadable JSON appear separately for each paper. There are
no sample questions, papers, sets, notes or simulated extraction progress.
The optional router-path override is under a collapsed details control.

Desktop and web mode use `importers/kernel.py`. The browser executes that Python
kernel inside a reusable Web Worker; the native CLI uses the same dispatch and
extraction stages with native filesystem publication. Results are held in the
tab and can be downloaded; they are not automatically saved into an existing bank.

The interface uses Peep Exam Sans. Its licensed vendor files and build instructions
remain in the repository.

## Existing folder tools

**Create folder** asks for a name and a parent folder, then creates this layout:

```text
My Bank/
  database/
    bank.sqlite
  import/
  repository/
```

The database starts empty and uses Peep's question bank schema. Creation requires writable folder access on the standalone page, available in supported browsers such as desktop Chrome and Edge. The served `question_bank.sql` is a copy of `schema/question_bank.sql` so GitHub Pages can initialise the database. Update the served copy when the canonical schema changes.

**Open folder** selects an existing bank folder. Peep looks for its populated SQLite database and PDFs, including in subfolders. With multiple database files, Peep selects a unique `bank.sqlite`. The Source PDFs screen counts PDFs in `import/` and matches files by the SHA-256 recorded in the database. **Load PDFs from import** checks `import/` again. On browsers that use a folder snapshot, select the same folder again to refresh it. **Choose PDFs** lets you locate missing sources elsewhere.

On browsers that support directory handles, Peep remembers the last folder in browser storage and offers **Reopen last folder**. Other browsers can select the folder again. Peep reads the database and hashes PDFs locally. The database reader is sql.js 1.14.1, served from `vendor/sql.js/` with its upstream licence.

Pages serves every file in this directory publicly. Keep source PDFs, extraction outputs, local databases, and credentials outside this directory. The deployment checks that the served schema matches the canonical schema.

The selected bank folder is the root for local access. The database may be at
`database/bank.sqlite` or elsewhere within that folder. Every
`local_file.relative_path` resolves under the bank's `repository/` directory,
including PDFs and figure assets. Moving the whole bank folder preserves these
links. The website reads files through the granted directory handle or a selected
folder snapshot. Stored paths are resolved locally from that selection.

**Open database** loads a selected SQLite file directly. Use **Connect bank folder**
to grant access to the folder containing that database and `repository/`. Peep
checks the database contents before connecting the folder, including when several
databases are present. Selecting a database file grants access to that file only,
so the browser requires the additional folder selection to read its other files.

## Cloud development

From `/workspace/Peep`, run `python3 -m http.server 3000 --bind 0.0.0.0 --directory webui`. Use a supported Cloud preview when available. No frontend package install or build is required.

## Browse saved questions

Opening a Peep folder shows its actual saved questions, or an empty state when
the bank has no questions. Source files are matched by their recorded hashes.

## Extract exam papers

The **Extract papers** action opens `python-extraction.html`. It runs the
canonical Python kernel for MCQ and written papers in a Pyodide Web Worker, using local PDFs without
uploading them. Choose question papers and optional matching MCQ mark schemes;
inspect questions, math, tables, diagrams and provenance. This initial demo
returns results without changing an existing bank. Written mark schemes are not implemented. There are no independent JavaScript extraction heuristics.

Before local use, run `python tools/build_browser.py --dependencies`, then
`python tools/serve_browser.py` from the repository root. Open
`http://127.0.0.1:8000/`. The Pages deployment generates and
publishes the same runtime assets. See the [browser architecture and parity
guide](../schema/browser-extraction.md) for exact dependency pins, unsupported
operations, licensing and tests. The native loopback folder tool remains an
optional way to import MCQ pairs into a bank.

## GitHub Pages

In **Settings → Pages**, set the source to **GitHub Actions**. On the **Actions** tab, open **Deploy Peep Web UI**, choose **Run workflow** from `main`, and wait for the deployment to succeed. The workflow publishes `webui/`. The default Pages address is https://razimasri.github.io/Peep/. Use the standalone Pages address to test reopening a saved folder.
