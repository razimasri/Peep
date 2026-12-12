# Peep Exam Extractor and Preparer

## Desk mock workflow

The homepage opens an interactive desk with original sample material. Browse a sample paper, select a question on the page, and try **Extract sample questions** to see the simulated progress and results in **Questions**. Add questions to a set or save a note from a sample paper. Mock changes last for the current page session. Choosing a folder only sets the displayed name.

Use **Existing folder tools** to open the separate working folder and SQLite interface. Both pages use Peep Exam Sans, derived from Lisnoti 2.011 with dotless zeros. Regular, Bold, Italic and Bold Italic webfonts and their SIL Open Font License are distributed in `vendor/peep-exam-sans/`. See the [font build instructions](../fonts/peep-exam-sans/README.md).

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

Opening a Peep folder shows the question browser mockup with sample content. **Open folder’s saved questions** opens its actual SQLite data with choices and available answers. The source filename appears with each question when available. Draft revisions are labelled. Choose **Extract papers** on the same screen to add material from your import folder. Expand **Source PDFs** to check or locate originals.

## Extract exam papers

The **Extract papers** action opens `python-extraction.html`. It runs the
canonical Python MCQ pipeline in a Pyodide Web Worker, using local PDFs without
uploading them. Choose a supported question paper and optional MCQ mark scheme;
inspect questions, math, tables, diagrams and provenance. This initial demo
returns results without changing an existing bank. Written extraction remains
native. There are no independent JavaScript extraction heuristics.

Before local use, run `python tools/build_browser.py --dependencies`, then
`python tools/serve_browser.py` from the repository root. Open
`http://127.0.0.1:8000/python-extraction.html`. The Pages deployment generates and
publishes the same runtime assets. See the [browser architecture and parity
guide](../schema/browser-extraction.md) for exact dependency pins, unsupported
operations, licensing and tests. The native loopback folder tool remains an
optional way to import MCQ pairs into a bank.

## GitHub Pages

In **Settings → Pages**, set the source to **GitHub Actions**. On the **Actions** tab, open **Deploy Peep Web UI**, choose **Run workflow** from `main`, and wait for the deployment to succeed. The workflow publishes `webui/`. The default Pages address is https://razimasri.github.io/Peep/. Use the standalone Pages address to test reopening a saved folder.
