# Peep

Peep imports Cambridge question papers from local PDFs.

## Windows setup

Run these commands in PowerShell from the repository root.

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
