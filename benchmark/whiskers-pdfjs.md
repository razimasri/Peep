# Whiskers: PDF.js evidence experiment

**Recommendation: retain the production architecture.** Keep this branch as a debugger and a prototype for replacing redundant table parsing. The table rules port well; the input edges, glyph mapping, marked-content metadata, and retained artwork are the migration risks. If eliminating Python becomes a priority, compare MuPDF.js against the same pages before committing to PDF.js. MuPDF.js is closer to the current MuPDF structured-text and vector device model, but its browser APIs, packaging, licensing (AGPL/commercial), and fidelity have not been verified here.

## Use the debugger

Open a saved question's existing debugger and switch to **Inspect original with PDF.js**. Pick the original, one-based PDF page. Toggle glyphs, vector paths, operation bounds, images, or table candidates. **Show Python overlay** returns to the existing debugger in the same dialog. The PDF.js view is unrotated and can export the displayed page evidence as JSON. Table candidates are raw; a candidate may be a graph, an illustrated grid, or a cover-page box. No classification, database writing, or extraction routing uses the experiment.

## Measurements

Four local originals, 60 physical pages: registered difficult cases in 0654 June 2011 and 0478 March/June 2025, plus 0654 November 2025. **No 0653 Combined Science PDF was found in the available import collection**; the recent 0654 Coordinated Sciences paper is a proxy, not a 0653 result. Local files and extracted text are not committed.

Windows, Headless Edge 159, PDF.js 6.5.438; native CPython 3.14 with PyMuPDF 1.28.2 and pdfplumber 0.11.10. Three warm-process runs, reopening each document; page medians include all successful browser pages and all Python timings, including partial timings where marked. Cold browser module import was **57 ms**, followed by **132 ms** for first worker/document open; native Python evidence imports took **642 ms** once, excluding interpreter startup and separately timed PDF open. Browser startup and local input reads are excluded. This does not measure Pyodide startup. Worker/Wasm/font/canvas memory was not isolated reliably; no memory ranking is reported.

All units are ms. Each pair is **native Python / browser PDF.js**.

| Paper | Pages | Warm open | Evidence per document | Evidence per page | Table detection + text per page | Table detection + text per document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 0654_s11_qp_11 | 16 | 10 / 105 | 2539* / 1091 | 80* / 46 | 11.42 / 1.55 | 1009 / 52 |
| 0654_w25_qp_21 | 16 | 4 / 100 | 5230 / 1084 | 210 / 51 | 3.57 / 1.15 | 182 / 26 |
| 0478_m25_qp_12 | 12 | 2 / 73 | 1756 / 803 | 129 / 58 | 0.30 / 0.90 | 19 / 14 |
| 0478_s25_qp_21 | 16 | 3 / 67 | 3732 / 952 | 182 / 54 | 0.46 / 1.05 | 96 / 27 |

\* Native page-text extraction hit a pre-existing fontTools CFF 'charset' error on pages 1, 8, 9, 11 and 16 in the local environment. The independent path/image, table and origin probes still ran. The starred figures are incomplete and do not establish a speedup.

Evidence scope: Python runs canonical page text, including applicable font helpers, pdfplumber matrix reading and structure annotation, plus visible drawings and image metadata. PDF.js runs full page display-list rendering with glyph/outline/path/image observation and recorded bounds, then text content and the public structure tree. Native PDF.js font outlines are painted to the comparison canvas, but vectors are retained separately, not derived from pixels. Neither side runs notation, layout/ownership, artwork asset export, SQLite, validation or publication. The native adapter supplies normalized evidence that the browser does not yet produce; these are **evidence-stage costs, not parity or end-to-end speedups**. The table timer uses default upstream tolerances on both sides, separately from evidence acquisition, and includes edge adaptation/filtering and cell text. Python page characters may already be cached. These are adapter-plus-detector measurements, not a microbenchmark on identical edge arrays. Whiskers' MCQ override is available as 'snap_x_tolerance: 1' but was not timed separately.

### What matched

- On selected pages 0654_s11 pp. 4, 6, 9 and 11, 0654_w25 p. 3, 0478_m25 p. 2 and 0478_s25 p. 3, all **5,834** non-space MuPDF trace origins had a PDF.js position within **0.5 pt**. This is nearest-origin coverage, not unique pairing, Unicode accuracy, bounding-box parity or a corpus result.
- **45 candidates per implementation; 40/45** matched bounding box within 0.5 pt and cell count on the same page. **29/45** also matched exact cell text including missing-cell markers. These checks do not establish correspondence of every cell boundary or classify candidates. Both detectors include non-table linework. The modern 0654 back-page grids had coincident outer bounds but differing cell counts (86/30 and 30/15, Python/JS). Differences can come from optimized PDF.js paths, curve-to-edge adaptation, or the text boxes; the experiment does not silently correct them.
- PDF.js observed 0 of 11 native image placements in 0654_s11; its tracker ran inside offscreen groups for these paints, and group-local transforms were deliberately not reported as page coordinates. The one image counted by native MuPDF in 0654_w25 was observed. Path totals also differ because renderer draws, clip/end operations, visible native paths and grouped paints are different units.

## Prior work and dependency boundaries

Peep's earlier browser importer, commit bbbb60ac, converted getTextContent items to rows by y-coordinate. That was useful for basic MCQ text, not a glyph, table or paint evidence layer. This branch does not reuse its row heuristic.

| Current evidence contributor | PDF.js experiment and gap |
| --- | --- |
| **PyMuPDF:** unrotated page dimensions/labels, text/raw glyph spans and traces, font/xref access, image info, drawing sequence and clips, isolated vector/SVG asset capture, debugger output | Public viewport, labels, and text content are available. Observed renderer matrices, paths and images are useful inputs, but font/span normalization, clipped visibility, XObjects/groups, masks/shadings/patterns, and retained asset/export need separate work. PDF.js does not provide equivalent SVG capture through a public API. |
| **pdfplumber:** table candidate geometry and cell text, plus independent character matrices used by page evidence to identify shear | The JS port covers line, strict line, text and explicit edges; tolerance-based snapping/joining; intersections; smallest cells; corner-connected groups; row/column holes; and midpoint character assignment. It returns Whiskers' bbox/cells/cell_boxes shape alongside the raw detector results. Text assembly currently covers horizontal LTR spacing, not the entire pdfplumber WordExtractor/layout feature set (rotated/RTL text, ligature expansion, layout reconstruction), and PDF.js adapters do not preserve every pdfminer edge primitive. Effective rendered matrices retain shear and avoid reparsing just for matrices, but matching those records to canonical spans still needs work. |
| **pdfminer.six:** underneath pdfplumber, and directly in Whiskers' structure interpreter (Form nesting, marked-content dictionaries, MCID/RoleMap ancestry, Pagination Header/Footer properties) | Public getStructTree and marked-content text items are distinct. Recent 0654 returned no structure tree; an inspected page had neither StructTreeRoot nor StructParents, yet Python associated two spans with marked-content tags. A null public tree does not mean no structural evidence. The prototype exports the public results without claiming raw property-dictionary, Form ownership or pagination parity. |
| **fontTools:** CFF glyph identity/outline decoding and weight checks; **svgelements** and native/browser presentation helpers downstream | PDF.js can provide translated outlines and font properties, not the verified source glyph-to-registry mapping. Compare normalized outlines before replacing fontTools. The table port does not replace retained asset parsing, rendering, debugging or export. |

## Evidence and difficult cases

**Public API:** viewport (including user unit, rotation and crop), getTextContent (run extents, transform, font/style identifiers; optional marked-content items), getOperatorList (processed rendering instructions, not source objects), getStructTree, and document page labels. Run extents are not per-glyph boxes.

**Pinned internals:** this branch instruments a single CanvasGraphics instance before replay via RenderTask's internal task. It observes paintChar, the character bbox tracker, packed DrawOPS, current stroke/fill state, and image tracking without rebuilding PDF.js text positioning or raster-to-vector tracing. Source character codes, renderer font characters, widths, TJ numeric adjustments, per-paint matrices and next observed origin deltas are separate evidence; a delta can include spacing or an accent, not necessarily an intrinsic advance. Glyph boxes are Canvas ink metrics or conservative control-point hulls of available transformed outlines, not exact outline extrema or MuPDF layout boxes. Paths retain local Bézier commands, transforms, paint/order, stroke settings, clip hints and Form metadata. The recorded operation boxes are quantized, conservative bounds indexed into the matching render list; resource dependency operators are exported. PDF.js's viewer stepper can additionally record per-operation dependencies, but its debug metadata is not a stable page API and the experiment does not export that full graph. The renderer hooks, resource IDs, packed format, optimization, bbox encoding and renderer worker boundary can change on any PDF.js upgrade.

**Not reliably recoverable from this adapter:** original GIDs/names through all font sanitization/subsetting; intended Unicode without suitable maps or verified outline signatures; exact ink, clips or bounds for every operation; Type 3 or invalid-font glyph positions; consistent positions inside offscreen transparency/mask groups; source PDF operator order after optimization; and exact semantics or artwork ownership. The evidence viewer aligns with source geometry, but is not a vector exporter.

- **CFF ticks/crosses, 0654_s11 Q6:** eight candidate cells match; raw Python entries include '(cid:1)'/'(cid:2)' and PDF.js returns control codes. Geometry does not replace registered outline fingerprints. Q14 axis captions, Q22 table-divider exclusion and Q30 tight artwork remain layout/retention problems; Q30 also shows candidate drift and offscreen evidence loss.
- **0478_m25 Q1(b):** origins align and the painted rule is observable, so the inputs for binary column arithmetic are promising. The experiment does not run the existing notation algorithm, consume the rule, or prove fraction/script ownership.
- **0478_s25 Q3:** renderer outlines and origins are useful for fixed-pitch or artificial italic evidence, but PDF.js font flags cannot unmerge anonymous fonts on their own. Verified inline glyph advances, weight fingerprints and canonical run boundaries still need porting.
- Existing Whiskers graph/illustrated-grid distinctions are unchanged. To use the JS candidates, feed the same geometry and cell text shape into those rules, rather than accepting every raw grid. No production semantic results or manual visual passes were claimed.

## Migration decision and repeatability

Port source: [pdfplumber v0.11.10 table.py](https://github.com/jsvine/pdfplumber/blob/v0.11.10/pdfplumber/table.py) and relevant clustering, geometry and text utilities from that same installed release. The [MIT licence](../webui/pdfplumber-LICENSE.txt) is retained. The algorithm follows pdfplumber's implementation of the Nurminen/Tabula approach; the PDF.js adapter and the limited text assembly are the experiment's responsibility.

A **small-to-medium project** could eliminate pdfplumber from candidate detection once edges and cell text are close enough and a replacement matrix adapter is proven. That would not alone eliminate pdfminer, which has direct structure consumers. A **large project** would replace PyMuPDF: normalize page/span evidence, preserve difficult glyphs and marked-content ownership, implement/test full vector replay or keep a MuPDF backend, and integrate existing algorithms without splitting their behavior. Retiring Pyodide is **larger still**: the canonical kernel and semantic reconstruction, library integration and provenance are Python, regardless of the PDF evidence source. Keep Python as the reference while comparing MuPDF.js and the smallest viable PDF.js edge/glyph adapter. Do not trade vector fidelity for raster cropping.

Reproduce with the included probes (run from the repository root; pass the same four PDFs in the same order). Use a fresh Chromium/Edge profile, avoid concurrent heavy jobs, and redirect results outside the checkout:

~~~text
python -B experiments/whiskers-pdfjs/pdfjs-baseline.py . PAPER1 PAPER2 PAPER3 PAPER4 > python.json
node experiments/whiskers-pdfjs/run-pdfjs-probe.mjs . EDGE_OR_CHROMIUM python.json PAPER1 PAPER2 PAPER3 PAPER4 > pdfjs.json
~~~

The browser probe serves only on loopback and records warm runs and selected origin comparisons. The PDF.js visual comparison remains for manual review.
