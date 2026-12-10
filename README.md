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
