# Peep practice UI

**New bank** asks for a name and a parent folder, then creates this layout:

```text
My Bank/
  database/
    bank.sqlite
  import/
  repository/
```

The database starts empty and uses Peep's question bank schema. Creation requires writable folder access on the standalone page, available in supported browsers such as desktop Chrome and Edge. The served `question_bank.sql` is a copy of `schema/question_bank.sql` so GitHub Pages can initialise the database. Update the served copy when the canonical schema changes.

**Load bank** selects an existing bank folder. Peep looks for its populated SQLite database and PDFs, including in subfolders. With multiple database files, Peep selects a unique `bank.sqlite`. The Source PDFs screen matches them by the SHA-256 recorded in the database and lets users add missing PDFs. **Try sample questions** opens the original demo set.

On browsers that support directory handles, Peep remembers the last folder in browser storage and offers **Load last question bank**. Other browsers can select the folder again. Peep reads the database and hashes PDFs locally. The database reader is sql.js 1.14.1, served from `vendor/sql.js/` with its upstream licence.

Pages serves every file in this directory publicly. Keep source PDFs, extraction outputs, local databases, and credentials outside this directory.

## Cloud development

From `/workspace/Peep`, run `python3 -m http.server 3000 --bind 0.0.0.0 --directory webui`. Use a supported Cloud preview when available. No frontend package install or build is required.

## GitHub Pages

In **Settings → Pages**, set the source to **GitHub Actions**. On the **Actions** tab, open **Deploy Peep Web UI**, choose **Run workflow** from `main`, and wait for the deployment to succeed. The workflow publishes `webui/`. The default Pages address is https://razimasri.github.io/Peep/. Use the standalone Pages address to test reopening a saved folder.
