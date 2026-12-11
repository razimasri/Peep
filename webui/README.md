# Peep Exam Extractor and Preparer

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

Pages serves every file in this directory publicly. Keep source PDFs, extraction outputs, local databases, and credentials outside this directory.

## Cloud development

From `/workspace/Peep`, run `python3 -m http.server 3000 --bind 0.0.0.0 --directory webui`. Use a supported Cloud preview when available. No frontend package install or build is required.

## Local extraction

Install the Python dependencies using the repository's root README. Then start the local extractor from the repository root. For example, on Windows with a 2025–2027 syllabus edition:

```powershell
.\.venv\Scripts\python.exe benchmark/import_peep_folder.py "C:\Users\you\Documents\Cambridge 0654" --edition 2025 2027
```

Use the start and end years of the syllabus edition for the papers you want to import. From Peep's **Source PDFs → Extract exam papers**, choose **Open local extractor**. Review the Cambridge multiple-choice paper and mark-scheme pairs found in `import/`, then click **Run extractor**. The local tool creates `database/bank.sqlite` if needed and adds new pairs to an existing Peep database. It keeps existing records when it finds a duplicate or conflicting paper. Unsupported papers and unmatched PDFs appear in the report. Open the folder again in Peep to refresh the source list after extraction.

## GitHub Pages

In **Settings → Pages**, set the source to **GitHub Actions**. On the **Actions** tab, open **Deploy Peep Web UI**, choose **Run workflow** from `main`, and wait for the deployment to succeed. The workflow publishes `webui/`. The default Pages address is https://razimasri.github.io/Peep/. Use the standalone Pages address to test reopening a saved folder.
