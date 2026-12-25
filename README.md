# Peep

**PEEP** stands for **P**edantic **E**xam **E**xamining **P**EEP. The acronym is recursive:
its last letter is PEEP itself. In running text the name is written Peep.

Peep constructs private, source-linked libraries of examination content.
Teachers create, update and browse a library in the browser; the library is a
folder holding one SQLite database plus the original PDFs and extracted assets.
Assessments and revision tools are downstream consumers.
[Library architecture and responsibilities](schema/library.md) ·
[Roadmap: choose a Claude or GPT thread](ROADMAP.md)

Peep **alpha 0.7** is deployed from `main` to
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

Libraries stay on your device in Web and on Ubuntu in Hosted. Hosted imports run on Ubuntu. Both use the same JavaScript workers, not Python. The last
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
