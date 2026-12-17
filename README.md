# Peep

## JavaScript alpha branch

Peep **alpha 0.2** deploys the JavaScript-native application from `main` to
GitHub Pages. See [alpha deployment](schema/alpha-deployment.md) for building,
developer mode, dependency redistribution and limitations. No browser Python
runtime is packaged or loaded. The Python browser runtime and its parity workflow
are retired. Historical Python instructions/source below describe reference/native
tooling, not an active alpha browser workflow.

Peep application code is **AGPL-3.0-or-later**; see [LICENSE](LICENSE).
Third-party code, data and fonts retain their own copyright and licence notices.

Peep constructs private, source-linked libraries of examination content. Teachers can create,
update and browse a library on the static website. Python tools open and update the same
SQLite file and repository. Assessments and revision tools are downstream consumers.
[Library architecture and responsibilities](schema/library.md)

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
retains the intake name. After commit the native folder importer may clean its verified managed intake copies.
Direct imports preserve the supplied archive files. Reprocessing a source already in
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
pairs into the chosen local bank. The browser runs the same canonical Python extraction code through Pyodide.

Keep generated reviews that are referenced by benchmark reports or manual
reviews. The original Git history contains early debug PDFs and font files.
Removing those historical objects is a separate repository history operation.

## Extract from the browser

The static Web UI runs the canonical Python extraction kernel inside a Pyodide Web
Worker. PDFs stay on the device; no local Python service or remote extraction
server is required. Build the generated assets and start the local static server:

```powershell
.\.venv\Scripts\python.exe -B tools/build_browser.py --dependencies
.\.venv\Scripts\python.exe -B tools/serve_browser.py
```

Open the [hosted website](https://razimasri.github.io/Peep/) or the local development
site at `http://127.0.0.1:8000/`. Create a library in an empty folder or open an existing
one. **Import folder** provides **Copy an archive folder** and **Add a PDF to the folder**,
followed by shared review. **Activity** shows processing and publication. Copy the
entire closed library folder to move it or make a backup. In Settings, recover
earlier browser imports on the device and profile where they were made.

To append a paper with Python, close the browser library and run
`python benchmark/import_paper.py add SOURCE.pdf --workspace LIBRARY_FOLDER`.
Add `--mark-scheme SCHEME.pdf` for a matching MCQ scheme. The existing
`extract` command still creates fresh standalone review snapshots.

See [browser architecture, pinned dependencies and parity tests](schema/browser-extraction.md)
and [extraction versioning and the future maintenance contract](schema/extraction-versioning.md).
Automatic background maintenance is not enabled.
