# JavaScript alpha deployment

Alpha 0.2 deploys from `main` after promotion of the migration pull request, or a
manual dispatch from `main`. It uses Node 22 and `node tools/build_alpha.mjs`;
no Python setup, dependencies, Pyodide or source bundle is required. Upload only
`generated/pages`, not the development tree. Repository Pages must use Actions;
the owner will adjust environment branch restrictions manually if needed.

## Build and paths

Run `node tools/build_alpha.mjs`. It packages tracked browser assets (including
the JS worker/bootstrap, MuPDF WASM, PDF.js worker, sql.js WASM, fonts, references
and notices), copies the canonical schema to both browser schema locations,
checks required assets and downloads/checks the pinned MuPDF corresponding source.
For an offline build, pass `--mupdf-source /absolute/path/mupdf-1.28.6-source.tar.gz`.
The optional archive must have the same pinned SHA-256.

Each release lives under `releases/<commit>-<asset-hash>/`. The root launcher
redirects there while preserving query parameters and hash navigation. All module,
worker, data and WASM paths remain relative to that release; no site-root URLs,
external runtime CDN or cross-origin isolation headers are needed. Immutable
release paths avoid mixed cached assets. After a new deployment, reopen the Pages
root URL (refresh if cached); an existing release tab intentionally stays on its
old build. No service worker is installed. GitHub Pages controls HTTP cache headers.

Local smoke can serve `generated` and open `/pages/` to exercise a repository-like
prefix. Developer mode, including the debugger, is enabled by default for this
testing alpha. The Settings checkbox reloads the page; `?developer=0` disables it
and `?developer=1` enables it. Correction drafts, verbose exports and routing
overrides are hidden when disabled. Engine selection does not depend on host or query.

## Libraries and limits

Local folder writes need secure-context directory access and exclusive writable
streams/Web Locks (desktop Chromium/Edge). Other browsers can browse a read-only
folder copy; there is no Python or remote-bank fallback. Libraries remain local;
Pages hosts static app/source assets only. Folder permissions may need granting
again for the deployed origin. Do not switch origins or close a working library
mid-import. Always back up closed banks before moving alpha data.

Only verified standalone initial QPs are imported. **Re-extract for review** in
Sources or the Catalogue prepares a private revision image, presents its questions
and offers a debugger in developer mode. **Replace saved extraction** commits the
exact reviewed result after fresh baseline, original and protected-link checks.
Old revisions are retained. Closing without replacement discards the preview.
Protected history/identity holds remain effective. Schemes and unsupported imports are held explicitly. Extraction
remains needs_review, not approved, even after explicit manual replacement.
Automatic activation still requires succeeded. The existing serialized exclusive initial
writer, original verification, baseline checks and close-outcome recovery remain
unchanged. Background maintenance stays disabled. No defaults bypass those guards. The source's **Enable
debugger** control explicitly enables developer mode; Settings can disable it.

## Redistribution

The owner authorized AGPL-3.0-or-later for Peep application code. The launcher links
to the shipped licence/source page. `source/peep.tar.gz` is the exact Git commit
with build scripts and font sources; deploy from a clean checkout. Local dirty
builds are for smoke checks only and are not release source snapshots.

MuPDF.js 1.28.6 is the unmodified Artifex npm runtime. The build checks its WASM
hash and hosts the complete official 1.28.6 corresponding source archive, including
third-party sources and Wasm build scripts, alongside it. Source SHA-256:
`dc85000640a45d90ca9b77b061f6ca67cce0c4d4fbecf8819647baf573eef101`.
Source and package references are in the retained vendor source notice. MuPDF's
[official licensing FAQ](https://mupdfjs.readthedocs.io/en/latest/faq/index.html)
explains the AGPL/commercial alternatives; Peep uses the AGPL route.

PDF.js retains Apache-2.0 notices; sql.js, fflate and KaTeX retain MIT notices.
STIX and Peep Exam Sans retain OFL notices. Nimbus retains AGPL/font-exception
notices and its upstream source link. Unicode-derived data retains the PSF notice.
The original vendor files/notices are copied, not minified or stripped by the build.
No new runtime dependencies are installed. `alpha-build.json` records release,
schema, source and asset checksums. No tests, PDFs, bank files or local correction
reports belong in the deployment tree.
