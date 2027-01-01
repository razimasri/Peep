# Peep

**PEEP** stands for **P**edantic **E**xam **E**xamining **P**EEP. The acronym is recursive:
its last letter is PEEP itself. In running text the name is written Peep.

Peep constructs private, source-linked libraries of examination content.
Teachers turn past papers into a searchable question bank in the browser, then use
it to make exams and plan teaching. The library is a folder holding one SQLite
database and the original PDFs.
[Library architecture and responsibilities](schema/library.md) ·
[Roadmap](ROADMAP.md)

Peep **alpha 0.9** is deployed from `main` to
[GitHub Pages](https://razimasri.github.io/Peep/).

Peep application code is **AGPL-3.0-or-later**; see [LICENSE](LICENSE).
Third-party code, data and fonts retain their own copyright and licence notices.

Peep is an independent project. It is not affiliated with, endorsed by or sponsored by the International Baccalaureate Organization or Cambridge University Press & Assessment. International Baccalaureate, IB, IB Diploma Programme and Cambridge are trademarks of their respective owners and are used only to identify the source of examination papers. Exam boards are shown as plain text badges; Peep does not use
their logos.

## What Peep does

**Build a library from past papers.** Put PDFs in the library's `import/`
folder, or add a file or folder from the browser. Peep identifies each document
from what is printed on it, skips exact duplicates, extracts it on your own
machine and saves the result with its original.

- Cambridge and IB question papers and mark schemes, with answers linked to
  their questions. A mark scheme waits until its paper is in the library.
- Supporting documents: Cambridge inserts, transcripts, examiner reports and
  grade thresholds, and IB source material.
- When the extraction engine improves, papers read by an older version are
  read again in the background. The previous reading is kept and can be restored.

**Find questions.** Browse by exam paper, year or syllabus point, and search and
filter by board, session, type, marks, language and more. Beside a question are
its mark scheme and original PDF. Translations of a paper are shown as one
question with a language choice.

**See figures as data.** Many charts, circuits, logic gates, Venn diagrams,
trees, molecules, pedigrees, ray diagrams and geometry figures are also stored
as what they mean. **Paper** shows the printed figure, **Native** redraws it, and
some types can be explored interactively. Figures Peep cannot read stay pictures.

**Work from the syllabus.** Read a saved syllabus as topics, papers and exam
make-up, compare editions and follow links to related syllabuses. Questions can
carry syllabus tags, which a teacher accepts, rejects or adds. Syllabuses and
bulk tags come from reading files, usually prepared with an AI model.

**Make exams.** Assemble whole questions or single parts, check their balance,
and preview real pages in Cambridge or IB style with answer space, a heading and
larger or dyslexia-friendly text. Print or save as PDF, or download the paper or
its mark scheme as Word, OpenDocument or LaTeX.

**Plan teaching.** A scheme of work holds units in order, each with class
material, revision and tests. Peep suggests unused questions on the topics
taught so far, to fit the marks and make-up you set.

**Use the results.** Chart grade thresholds over time and estimate boundaries for
your own test, and read and search examiner reports.

**Look after the library.** The Catalogue shows what is collected, extracted and
missing. Export chosen syllabuses, or merge in another library. Hosted also makes
scheduled backups.

**Use AI only if you want it.** Connect an OpenAI-compatible server, such as a
local Ollama, for the Suko tutor, trends across examiner reports and syllabus
readings. Nothing is sent until you start one of these tasks. Extraction itself
does not use an AI service.

### Current limits

- This is an alpha. Extraction makes mistakes: check questions, answers and
  estimates against the original before using them with students.
- Papers from boards other than Cambridge and IB are not imported, and neither are ZIP archives.
  Many scanned papers cannot be read yet.
- Exam drafts and schemes of work are kept in the browser, not in the library.
  Save them to a file to keep or move them.
- Peep includes no examination papers. You supply your own.

The [Web UI guide](webui/README.md) describes every workspace in detail.

## Web and Hosted

| | Web | Hosted |
| --- | --- | --- |
| Runs on | The GitHub Pages site, or a local server | Your own Ubuntu server, opened from a browser on your network |
| Library is kept | In a folder on your device | In a folder on the server |
| Library size | Up to about 5 GB: the browser copies the whole database at each save | No such limit |
| Importing | While the page is open | Continues after you close the browser |
| Also has | | Scheduled backups; matching of listening recordings to their papers |

Web needs desktop Chrome or Edge to write to a library folder; other browsers can
browse a copy. Both use the same extraction engine, and your documents are not
uploaded to Peep.

## Architecture

| Path | Responsibility |
| --- | --- |
| `webui/` | Static application: workspaces, intake, library publication and debugger |
| `webui/whiskers/` | Whiskers, the extraction engine (browser-native ES modules) |
| `webui/native/` | Drawing and checking of figures stored as data |
| `webui/whiskers/versions.js` | Component registry and behaviour revisions |
| `schema/question_bank.sql` | Canonical SQLite schema |
| `tools/whiskers.mjs` | Node CLI over the same engine |
| `tools/hosted/` | Hosted server, importer, backups and updates |
| `tools/build_alpha.mjs` | Static Pages build |
| `benchmark/` | Review workflow and the extraction error register |

The engine is JavaScript throughout. The last Python implementation is preserved
at the git tag `python-final` for reference.

## Run locally

Requires Node 22.

```bash
node tools/serve.mjs   # http://localhost:4173/, uncached; reload to see edits
```

Open the served address, create a library in an empty folder or open an existing
one, and choose **Import** to add a PDF or a folder. **Activity** shows processing, publication and
Whiskers maintenance, which re-extracts outdated question papers in the
background. Copy the entire closed library folder to move it or make a backup.

## Peep Hosted · direct server web UI

Requires Node 22+, Docker and OpenSSL on Ubuntu. Run as your regular user:

```bash
bash tools/hosted/launch.sh
```

Open the printed **https://SERVER-IP:8000/** address directly in your browser;
no SSH forwarding or remote desktop is used. Accept the local self-signed
certificate. Sign in as **node**, using the generated password displayed by
`cat ~/.config/peep-hosted/password` (separate from Ubuntu and Samba).

**Open existing library** and **Create a library** use a browsable server-folder
dialog. The configured root in `~/.config/peep-hosted/root` is preserved; first
launch otherwise creates `~/peep-libraries`. Only this tree is accessible;
symlinks outside or inside it are not followed. Keep it dedicated to libraries.
Use `PEEP_PORT` and `PEEP_BIND` to override port 8000 and the LAN bind address.

The green Hosted UI starts a private headless Chromium importer on Ubuntu when
you open a library. It runs the shared Whiskers intake and maintenance code.
Wait until uploads finish and Activity connects, then close your browser freely.
Reopen the same library for progress and Pause/Resume. Pause and let the current
document finish before changing libraries. Stopping the service or rebooting
ends the worker; reopen the library to resume from saved results. One browser session can access the server library tree
at a time, with a two-minute expiry after losing its connection. Writes are
serialized and version-checked. The native Hosted importer commits changed
SQLite pages in a transaction; ordinary file publication uses atomic replacement.
Each upload or batch of changed SQLite pages is limited to 512 MiB.
Do not simultaneously open these libraries in another application or the legacy
remote desktop. The original desktop launcher remains available as
`bash tools/hosted/desktop-launch.sh` on forwarded port 4174.

To update, run the live checkout on a `hosted` branch and select **Settings →
Update and restart**, or run `bash tools/hosted/update.sh --restart`. It merges
`origin/main`, waits for the importer to pause, restarts the service and resumes
imports; the page reloads when the server is back. The log is in
`~/.config/peep-hosted/update.log`.

The launcher uses a detached systemd user service. Enable user lingering if it
should survive your last Ubuntu login session (`sudo loginctl enable-linger "$USER"`).
Stop with `bash tools/hosted/launch.sh stop`; stop and start after updating code.
The authenticated HTTPS server is intended for your private LAN, not a public
Internet deployment.

See [alpha deployment](schema/alpha-deployment.md) for the Pages build, developer
mode and dependency redistribution, and
[extraction versioning](schema/extraction-versioning.md) for provenance and maintenance.

## Repository hygiene

Keep local PDFs, banks, generated reviews and user work out of commits
(`import/`, `repository/`, `database/`, `generated/`).
