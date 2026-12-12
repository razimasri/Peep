# Peep

Peep imports Cambridge question papers from local PDFs. It has a Python importer
and a static browser interface for browsing and importing local exam banks.

## Windows setup

Run these commands in PowerShell from the repository root. The local importer
and pinned dependencies were verified with Python 3.14.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
git config --local core.hooksPath .githooks
```

Run the Git configuration command once in each checkout. Git stores the setting
locally. The hooks check commits and pushes for protected paths.

Put source PDFs in `import/`. Keep the database in `database/` and the local file
library in `repository/`. Git also ignores working data in `data/` and output in
`debug/` and `generated/`.

Successful imports organise source PDFs under paths such as
`repository/Cambridge/IGCSE/0654/2026/0654_m26_qp_12.pdf`. Different file
versions receive numeric suffixes such as `-2.pdf`. SHA-256 values stay in the
database for verification and deduplication. `local_file.relative_path` is the
canonical path relative to the repository, and `document.original_filename`
retains the intake name. After the database commits, the importer verifies the
repository copy and deletes the intake file. Reprocessing a source already in
the repository retains that source. Earlier banks continue to use their recorded
paths. These imports preserve the source PDF bytes.

Check the import and database exclusions before staging changes.

```powershell
git check-ignore -v -- import/example.pdf database/example.sqlite
```

## Route a question paper

Use the local router to list matching profiles by file or directory. It checks
the filename against the printed cover and groups the results by profile.

```powershell
.\.venv\Scripts\python.exe benchmark/import_paper.py classify .\import
.\.venv\Scripts\python.exe benchmark/import_paper.py extract .\import\0654_m25_qp_62.pdf --database .\database\paper62.sqlite --library .\repository\paper62
```

Automatic routing currently covers the March 2025 Cambridge IGCSE 0654
question papers for components 1, 2, 3, 4 and 6. Papers 1 and 2 share the MCQ
extractor. Papers 3 and 4 share the theory profile. Paper 6 has its own
alternative-to-practical profile and uses the same written extractor as theory.
Cambridge extractors share page geometry, notation and SQLite asset storage.

The registry in `importers/routing.py` keys profiles by awarding body,
qualification, syllabus, document role, year and series, then checks the printed
component format. Use separate mark-scheme profiles based on verified layout
periods, which may cover one year or several. The automatic import command
currently takes question papers. The direct Cambridge MCQ command continues to
accept a question paper and an optional associated mark scheme.

## Repository layout and checks

| Path | Purpose |
| --- | --- |
| `importers/`, `peep_objects.py` | Source metadata, routing and layout rules |
| `schema/` | Canonical SQLite schema |
| `benchmark/`, `debug.py` | Python import entry points, reference comparisons and review overlays |
| `webui/` | Static browser UI, published schema copy and licensed vendor assets |
| `tests/` | Baseline regression checks |
| `import/`, `database/`, `repository/`, `generated/` | Ignored PDFs, database snapshots, local assets and review outputs |

```powershell
.\.venv\Scripts\python.exe -B -m unittest discover -s tests
.\.venv\Scripts\python.exe -m pip check
python -m http.server 8000 --bind 127.0.0.1 --directory webui
```

The browser UI has no build step. The manually triggered GitHub Pages workflow
checks the public schema copy and publishes `webui/` from `main`.
See the [browser workflow and deployment guide](webui/README.md) and the
[heuristic benchmark record](benchmark/HEURISTIC_MCQ.md).
See the [extraction review cycle and roadmap](benchmark/DEVELOPMENT.md) for the
local review register, human approval, and regression process.

The optional loopback tool runs with
`python benchmark/import_peep_folder.py <bank-folder> --edition 2025 2027`.
It opens at `http://127.0.0.1:8765/` and imports matching Cambridge MCQ PDF
pairs into the chosen local bank. The browser opens this same Python tool for extraction.

Keep generated reviews that are referenced by benchmark reports or manual
reviews. The original Git history contains early debug PDFs and font files.
Removing those historical objects is a separate repository history operation.

## Extract from the browser

Extraction uses the shared Python pipeline. Start the local tool from this
checkout, pointing it at your bank folder:

```powershell
.\.venv\Scripts\python.exe -B benchmark/import_peep_folder.py "C:\path\to\My Bank" --edition 2025 2027
```

In **Existing folder tools**, choose **Extract papers**, then **Open local
extraction tool**. Verify the bank name and run the extractor there. The local
tool supports Cambridge MCQ question-paper/mark-scheme pairs in `import/`.
Reopen the bank in the browser to see the saved results. For written papers,
use the Python router above with a fresh database path. Static hosting requires
the local tool to be running; it cannot run Python itself.

New Python imports record independent extraction component versions. Legacy
records retain unknown provenance. See [extraction versioning and the future
maintenance contract](schema/extraction-versioning.md). Automatic background
maintenance is not enabled.
