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

PDFs stay on the machine running Peep: your device in Web, the Ubuntu host in
Hosted. Both use the same JavaScript workers, not Python. The last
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

## Peep Hosted · headless Ubuntu

Use **Peep · Web** in VS Code for an ordinary browser session, or **Peep ·
Hosted (Ubuntu)** for overnight work. Hosted streams a persistent Chromium
window to your browser. There is no second frontend: both launches serve
`webui/`, including Activity, Whiskers, and SQLite publication. The teal
palette and **Hosted** wordmark identify the remote session.

1. On Ubuntu, install [Docker Engine with the Compose plugin](https://docs.docker.com/engine/install/ubuntu/)
   and OpenSSL. Run as a non-root user with Docker access. Open this checkout
   through VS Code Remote SSH, or use an SSH shell. No graphical login or
   separate host Node installation is needed.
2. Launch **Peep · Hosted (Ubuntu)** from Run and Debug, or run
   `bash tools/hosted/launch.sh`. On first start enter the absolute path of
   a dedicated writable directory containing your libraries. Only that host
   directory is mounted into the browser as `/libraries`. The browser can
   change or delete its contents. Do not mount your whole home directory.
3. Forward port **4174** in VS Code's Ports panel, or on your own computer run
   `ssh -N -L 4174:127.0.0.1:4174 user@ubuntu-host`. Visit
   **https://127.0.0.1:4174/** over the tunnel (the viewer uses a self-signed
   certificate). Sign in as **peep** with the password from
   `cat ~/.config/peep-hosted/password` on Ubuntu, or the path printed at launch.
   Keep this private: viewer access gives control of the session. Do not
   publish the port or use this container for general browsing.
4. Choose **Open existing library** or **Create a library**. Type
   `/libraries/` in the picker and choose a folder. Put PDFs in that
   library’s `import/` on Ubuntu. Do not open the same library for writing in
   Web: the two browser profiles do not share locks.

Close the **local tab** or disconnect SSH/VS Code and reconnect to the same
URL later. The detached session keeps working while Ubuntu is awake. This is
one shared session, not a durable queue: closing or reloading the inner
window, restarting containers or rebooting can interrupt work. Wait for
Activity to finish before stopping with `bash tools/hosted/launch.sh stop`.
The browser profile survives in a Docker volume. Restart after updating the
checkout to pick up changes; launching again while running does not replace
the session.

See [alpha deployment](schema/alpha-deployment.md) for the Pages build, developer
mode and dependency redistribution, and
[extraction versioning](schema/extraction-versioning.md) for provenance and maintenance.

## Repository hygiene

Keep local PDFs, banks, generated reviews and user work out of commits
(`import/`, `repository/`, `database/`, `generated/`).
