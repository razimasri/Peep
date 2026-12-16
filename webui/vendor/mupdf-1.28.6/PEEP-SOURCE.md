# MuPDF.js 1.28.6

Unmodified official npm package runtime, used as an explicit fidelity fallback.
The original package metadata, README and AGPL-3.0-or-later licence are retained.

- Package: https://registry.npmjs.org/mupdf/-/mupdf-1.28.6.tgz
- Corresponding source and Wasm build instructions: https://github.com/ArtifexSoftware/mupdf/tree/1.28.6/platform/wasm
- Wasm SHA-256: 931bc5fd7bda904582289e4f1428d0c89d95a90d2bba0be99a773cdbb446e027

PDF.js remains the default inspection/debugger provider. This module is loaded
only when explicitly selected; it is not a Python fallback or a second parser
automatically run over every document. Its version differs from the Python
reference, so equivalent output still requires targeted comparison.
