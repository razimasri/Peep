# Peep Exam Extractor and Preparer

## Desk mock workflow

The homepage opens an interactive desk with original sample material. Browse a sample paper, select a question on the page, and try **Extract sample questions** to see the simulated progress and results in **Questions**. Add questions to a set or save a note from a sample paper. Mock changes last for the current page session. Choosing a folder only sets the displayed name.

Use **Existing folder tools** to open the separate working folder and SQLite interface. The desk uses unmodified Lisnoti 2.011 webfonts from the [official release](https://github.com/Lisnoti/Lisnoti/releases/tag/lisnoti-v2.011), distributed with the SIL Open Font License in `vendor/lisnoti/`.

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

Open **Existing folder tools** and select your folder. Put Cambridge multiple-choice papers and their mark schemes in `import/`, then choose **Extract papers**. Peep reads the PDFs in the browser, creates draft questions with linked answers, and reports skipped files and duplicates. If your browser grants folder write access, Peep saves the updated SQLite database and source copies directly. Otherwise, download the updated database and keep the original PDFs in `import/` so Peep can match them the next time you open the folder. Review extracted text against the original PDFs, especially where there are diagrams. The first version supports text-based Cambridge papers with standard filenames and a compatible four-choice layout.

PDF.js 6.5.438 is served from `vendor/pdfjs-6.5.438/` with its upstream licence. No extraction service or API key is required.

With writable folder access, successful imports organise PDFs beneath
`repository/Cambridge/IGCSE/<syllabus>/<year>/` using standard paper filenames.
Different source versions receive numeric suffixes. The database records each
repository path and source hash. After verifying the saved database and repository
copies, Peep deletes matching PDFs from `import/`. A cleanup failure is reported
and can be retried by extracting again. Download-only sessions retain the intake
files for the next folder opening.

## GitHub Pages

In **Settings → Pages**, set the source to **GitHub Actions**. On the **Actions** tab, open **Deploy Peep Web UI**, choose **Run workflow** from `main`, and wait for the deployment to succeed. The workflow publishes `webui/`. The default Pages address is https://razimasri.github.io/Peep/. Use the standalone Pages address to test reopening a saved folder.
