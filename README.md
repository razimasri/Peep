# Peep

Peep constructs private, source-linked libraries of examination content.
Teachers create, update and browse a library in the browser; the library is a
folder holding one SQLite database plus the original PDFs and extracted assets.
Assessments and revision tools are downstream consumers.
[Library architecture and responsibilities](schema/library.md) ·
[Roadmap: modules](ROADMAP.md)

Peep **alpha 0.5** is deployed from `main` to
[GitHub Pages](https://razimasri.github.io/Peep/).

Peep application code is **AGPL-3.0-or-later**; see [LICENSE](LICENSE).
Third-party code, data and fonts retain their own copyright and licence notices.

Peep is an independent project. It is not affiliated with, endorsed by or sponsored by the International Baccalaureate Organization or Cambridge University Press & Assessment. International Baccalaureate, IB, IB Diploma Programme and Cambridge are trademarks of their respective owners and are used only to identify the source of examination papers. Exam boards are shown as plain text badges; Peep does not use
their logos.

## Architecture

| Path | Responsibility |
| --- | --- |
| `webui/` | Static application shell, intake, library publication and debugger |
| `webui/whiskers/` | Whiskers, the extraction engine (browser-native ES modules) |
| `webui/whiskers/versions.js` | Component registry and behaviour revisions |
| `schema/question_bank.sql` | Canonical SQLite schema |
| `tools/whiskers.mjs` | Node CLI over the same engine |
| `tools/build_alpha.mjs` | Static Pages build |
| `benchmark/` | Review workflow and the extraction error register |

PDFs stay on the device. There is no server-side or Python extraction. The last
Python implementation is preserved at the git tag `python-final` for reference.

## Run locally

Requires Node 22.

```powershell
node tools/serve.mjs   # http://localhost:4173/, uncached; reload to see edits
```

Open the served address, create a library in an empty folder or open an existing
one, and use **Import folder**. **Activity** shows processing, publication and
Whiskers maintenance, which re-extracts outdated question papers in the
background. Copy the entire closed library folder to move it or make a backup.

See [alpha deployment](schema/alpha-deployment.md) for the Pages build, developer
mode and dependency redistribution, and
[extraction versioning](schema/extraction-versioning.md) for provenance and maintenance.

## Repository hygiene

Keep local PDFs, banks, generated reviews and user work out of commits
(`import/`, `repository/`, `database/`, `generated/`).
