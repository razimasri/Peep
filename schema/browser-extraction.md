# Canonical Python extraction in the browser

## Architecture and supported path

Native imports use PyMuPDF page evidence and glyphs, pdfplumber tables, Cambridge
metadata/layout rules, notation reconstruction and retained SVG/raster capture.
`CambridgeStore` writes SQLite revisions, sources, assets and component snapshots.
`presentation.read_question_revision` already supplies ordered UI-facing content.

The Question bank opens in `index.html` after a bank folder has been opened or
initialized. **Import folder** sends files from the open bank's `import/`
directory through `ExtractionClient` → dedicated Web Worker → Pyodide → the
versioned Python adapter. The review calls `inspect_document` for source identity.
The import calls `extract_document`, which invokes the same kernel and MCQ/written
stages used natively. The adapter hands the canonical question structures and
relational snapshot back to the browser. Local PDFs stay on the device. Runtime
dependencies are served as static assets from the same origin.

`tools/build_browser.py` builds a deterministic source ZIP from an explicit
allowlist of canonical repository files. No manually maintained Python copy,
source PDFs, banks or generated reviews enter the distribution. Page evidence
was moved unchanged into `importers/cambridge/evidence.py` to avoid importing
historical vision benchmark orchestration into the worker. The legacy benchmark
module re-exports it for existing native callers. No extraction revision bump
was needed for these platform/import changes.

Desktop and web mode now share `importers/kernel.py`: `resolve_route` and
`extract_into` select and execute the existing Python stages. Desktop
`benchmark/import_paper.py` publishes the bank through a native adapter; the
browser adapter uses temporary Wasm filesystem/SQLite storage and serializes
results. There is no independent browser kernel.

The import handles multiple papers through this shared kernel. `router_path`
defaults to `auto`. Settings exposes `cambridge/mcq` and `cambridge/written`
overrides for investigation. For papers outside the fixed registry the kernel
uses the cover and the existing native stage validation.
Known registry entries still supply their syllabus edition; otherwise only the
exam year is recorded, with publication version `unverified`, until an edition is
identified/supplied. This does not invent a syllabus edition from a filename.
Metadata revision 2 and classification revision 4 cover shared identification and
historical written covers. Configuration and resolved route are preserved on new runs.
Matching written schemes submitted through the API or native adapter use
conservative table and source capture with explicit unresolved scoring logic.
Import review offers matching MCQ and written schemes. Standalone written schemes
retain pending captures in SQLite; later QPs or schemes reuse database records.
Publication checks prior rows against the live SQLite library, preserves existing
question IDs and provenance, and remaps alignment references into library IDs.
[Mark schemes](mark-schemes.md)

The worker merges relational rows into a candidate copy of the selected library.
The folder adapter verifies assets and publishes the SQLite file. The shell reads
questions from that file after opening or moving the library.
[Publication and recovery](library.md)

## Interface version 1

`importers.browser_api.extract_document(data, filename, scheme_data=None,
scheme_filename=None, progress=None, prior_result=None)` accepts PDF bytes and
basenames. `prior_result` optionally restores a transient projection of the bank's
SQLite records for incremental capture/alignment; it preserves prior extraction provenance. It returns
a JSON-safe envelope with `api_version`, overall `status`, `features`, `errors`,
`profile`, `questions`, `records`, `assets`, `runs`, `source_sha256` and `provenance`.
On failure, success-only fields can be absent. Consumers must check `status`.

- Overall states: `succeeded`, `needs_review`, `failed`. Importer diagnostics
  remain in `runs`; extraction success does not imply human approval.
- Each feature has `present`, `absent`, `not_extracted` or `failed`. Unsupported
  reports/thresholds/syllabus interpretation and an unsubmitted scheme explicitly
  remain `not_extracted`. Supported but undetected math/tables/diagrams are absent.
- `questions` uses the canonical presentation reader: recursive parts, ordered
  blocks/choices, text/LaTeX runs, table cells and retained asset references.
  The question preview displays LaTeX as text.
- `records` carries canonical relational rows, including source regions and
  metadata. Volatile timestamps are excluded from these rows. The optional `record_times` field preserves original run and revision times for publication. Earlier envelopes retain unknown times. The library writer remaps these rows into the destination transaction.
- `assets` carries non-PDF bytes as base64 with media types and repository paths;
  source PDFs are deliberately excluded. SVG previews use image elements rather
  than injecting document content into the UI as HTML.
- `runs.components` preserves exact component/input versions. `provenance`
  also reports API, component and dependency versions for the actual environment.
  Component revisions remain independent from this UI API version.

Add compatible optional fields without changing version 1. Breaking envelope,
state or canonical question-shape changes require an interface revision. New
document types should extend explicit feature states and share native algorithms.

The internal `prepare_library` request accepts a SQLite image and publication records, and returns a validated candidate and required repository paths. Its caller owns durable publication.

The worker accepts `{api_version:1,id,type}` requests for `initialize`, `versions`,
`inspect` and `extract`. `inspect` accepts PDF bytes, a basename, and optional
`options.router_path`. It returns the content digest, document kind and, when
verified by the canonical metadata rules, paper or series identity and routing.
An unverified but readable source carries an issue and can be reviewed for
catalogue-only import. `extract` accepts PDF ArrayBuffers, filenames, optional
scheme and optional `options.router_path` / `options.edition`. The worker emits correlated
`progress`, `result` or `error` messages. Requests are serialized and the runtime
is reused. Progress phases are runtime loading, dependency loading, ready,
classification, extraction and serialization. Progress within a single page is
not yet reported. `ExtractionClient.cancel()` terminates the worker and rejects
all queued requests; the next request starts a fresh VM. No shared-memory
interrupt or cross-origin-isolation headers are required. Runtime/dependency
failures are visible; there is no fallback extractor. This worker does not
monitor user activity or schedule background maintenance.

## Warm maintenance and native extraction

Whiskers schedules a check on writable bank open and keeps its Python worker
alive across empty queues. The two intake checkers and other short-lived
clients keep their idle timeout. Manual requests wait on the same browser
document lock as intake and run at a document boundary. Automatic work yields
to foreground imports. Earlier requests retain FIFO order unless reordered.
When evaluating explicit requests or validating an existing candidate, the
planner selects those documents and any required question papers. Automatic
maintenance still scans the bank in year, access and revision order.

Each worker has one private LibrarySession. It can reuse its SQLite connection
only for the same SHA-256. The client reads the current bank and hashes it
before omitting an unchanged transfer. An absent or different worker digest
requires a fresh image. Failed transactions discard the connection. An
unpublished candidate can only be reused if the selected file matches it.
The folder remains authoritative. The exclusive writer still checks for
sidecars and verifies hashes before close and after publication. Same-sized
checkpoints can update changed 64 KiB ranges of a staged copy. The browser
may internally copy the entire file. Imports and extraction replacements
still publish full images. Serialization, integrity checks and reading and
hashing the file still scale with bank size.

The optional loopback service in tools/serve_browser.py uses the same
browser_api.extract_document call as the worker. Both server opt-in and
the local engine query parameter are required. POST /_peep/extract accepts
an API v1 same-origin binary request up to 512 MiB. A four-byte big-endian
length precedes UTF-8 JSON metadata, PDF bytes and optional scheme bytes.
The header names the sources, paper length, engine hash and extraction options.
The server serializes extraction, rejects other origins and never opens the
bank. There is no automatic network fallback. The hosted site uses Pyodide.

Run tools/test_whiskers_browser.py with --database and --repository for a
disposable copy of an outdated paper bank. Add --manual to verify two warm
requests and --native to test the local adapter. Click-to-dispatch times
exclude PDF processing and publication. They depend on the chosen bank.

## Runtime pins and compatibility

The committed `tools/browser-dependencies.json` locks URLs and SHA-256 hashes,
including transitive dependencies. Current key versions:

| Package | Browser version |
| --- | --- |
| Pyodide / CPython | 0.29.3 / 3.13.2 (2025_0 Wasm ABI) |
| PyMuPDF | 1.26.3, upstream Pyodide wheel |
| pdfplumber / pdfminer.six | 0.11.7 / 20250506 |
| matplotlib / Pillow | 3.8.4 / 11.3.0 |
| fontTools / svgelements | 4.56.0 / 1.9.6 |

Native requirements remain unchanged (including PyMuPDF 1.28.2, pdfplumber
0.11.10 and matplotlib 3.11.2). Parity compares actual output across these pinned
environments and reports dependency versions separately. This is tested coverage,
not a claim that every document or newer native dependency behaves identically.

The real extraction tests exercise dictionary/raw character extraction through glyphs,
text traces, font metadata, bounding boxes, path extraction, pdfplumber table
detection, images, SVG reconstruction, geometry, semantic math and an original
embedded TrueType font with check/cross Unicode outlines. Rendering is
not used for the demo: native PyMuPDF raster rendering, embedded subset-symbol
fingerprints, encrypted PDFs and more complex font/path constructions need a
wider browser corpus before claiming full coverage.

pdfplumber's optional `Page.to_image()` uses native PDFium, unavailable in this
distribution. The pure wheels are installed with dependency resolution disabled
after their required extraction dependencies are explicitly loaded; table
extraction remains the original pdfplumber implementation. Diagnostic tonal SVG
rendering uses `resvg_py`, which has no wheel in this lock, so its import is now
lazy and that diagnostic operation is not offered in the browser. Retained SVG
capture is tested and supported. matplotlib's older FreeType flag spelling is
adapted without changing the numerical flag or extraction rule. Worker MEMFS
lacks hard links, so `LocalStore` publishes exclusively into the job's temporary
workspace using exclusive creation; native atomic publication remains unchanged.

No custom Wasm binary is needed for this supported path. If a later operation
requires a custom PyMuPDF build, use the upstream release-tagged cibuildwheel
Pyodide procedure, pin the PyMuPDF/MuPDF revisions, Pyodide ABI, build tooling
and build image, then record wheel hashes and pass parity before updating the
lock. Do not quietly substitute an untested locally compiled binary.

## Build, deploy and verify

```powershell
.\.venv\Scripts\python.exe -B tools/build_browser.py --dependencies
.\.venv\Scripts\python.exe -B tools/serve_browser.py
```

Open `http://127.0.0.1:8000/`. The server sets JavaScript
and Wasm MIME types explicitly (Windows MIME registry settings can be incorrect).
Runtime assets are ignored locally and regenerated for deployment. The default
build without `--dependencies` refreshes only the Python source bundle offline.

The Pages workflow builds the same assets before publishing `webui/`. All URLs
resolve relative to module/worker locations, including a `/Peep/` subpath. Wheel
filenames are versioned; deployments and CI cache downloads by dependency-lock
hash. Every cached file is checked against its committed digest on rebuild.
The source manifest is revalidated on initialization and its digest identifies
and verifies the source ZIP, avoiding stale cached source after a code update.

For browser testing, install `playwright==1.58.0` and its Chromium, then run:

```powershell
.\.venv\Scripts\python.exe -B -m unittest discover -s tests
.\.venv\Scripts\python.exe -B tools/test_browser_parity.py --chrome "C:\Program Files\Google\Chrome\Application\chrome.exe"
```

Omit `--chrome` for Playwright-managed Chromium. CI installs it explicitly.
### What the browser checks protect

Chromium running Pyodide is the production target. The pull request workflow
runs the fast Python tests and the browser suite. Both use synthetic fixtures.
The historical script name remains stable for CI and focused tools.

- **Extraction fidelity.** Python unit tests isolate shared kernel behavior.
  Chromium checks known answers, table content, assets, routing, question
  boundaries, mark caps, superscripts, alignment and idempotent reuse against
  the fixture content. A shared bug can make two runtimes agree.
- **Browser regressions.** Exercise worker transfers and recovery, offline
  dependencies, responsiveness, import and cancellation, navigation and reload.
  Run `python tools/test_intake_queue.py --chrome PATH` for focused queue tests.
  The simulated worker in that test does not validate extraction fidelity.
- **Database portability.** Check integrity, foreign keys, repository hashes,
  provenance, interrupted writes and older schemas. Keep native append and
  reopen coverage to test interoperability of actual database files.
- **Runtime equivalence.** For a runtime, wheel or rendering dependency change,
  add `--compare-runtime` to compare one artwork-rich browser result with
  CPython, including assets and component versions. The comparison excludes
  environment metadata and record times and allows numeric differences of
  0.002. Optional `--corpus PATH` is a separate identification and ZIP
  comparison for local investigation. Neither flag is required for routine PRs.

Browser evidence goes to `generated/browser-parity/` and is uploaded by CI.
Never commit private corpus files or generated results.

## Redistribution and remaining work

Pyodide's runtime license ships as `runtime/LICENSE.pyodide.txt`; wheel archives
retain upstream metadata and license notices. The lock records exact download
origins and versions. PyMuPDF/MuPDF are AGPL-3.0 or commercially licensed;
redistribution must follow the selected license, including corresponding-source
availability. The served Python ZIP makes Peep's shipped extraction source
available. PyMuPDF 1.26.3 and its bundled MuPDF corresponding sources are linked
from the upstream [release](https://github.com/pymupdf/PyMuPDF/tree/1.26.3) and
[source distributions](https://pypi.org/project/PyMuPDF/1.26.3/#files).
Other package notices include MIT (pdfplumber/pdfminer.six/svgelements/fontTools),
Pillow's HPND and matplotlib's license; consult their distributed wheel notices
and transitive dependency notices for the complete terms. Existing UI vendor
licenses are retained. Runtime dependencies are static downloads, not a remote
document-processing service.

Future work includes expanding embedded font and rendering parity, aligning
native and browser dependencies, improving per-page progress, and managing
memory for large PDFs. Whole-image folder publication needs memory and latency measurements on large libraries. The future maintenance worker is still subject to the atomic
validation and activation, stable ID, annotation preservation, retry,
deduplication and viewer-pinning contract.
