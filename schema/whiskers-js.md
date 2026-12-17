# Whiskers JS migration — implementation ledger

**Branch:** migration/whiskers-js · **Reference:** origin/main at 1ba451e · **Not ready to merge or publish.**
The Python kernel remains authoritative. Do not merge without owner approval. This is the handoff from the architecture stage; update this ledger in each stage commit rather than creating parallel plans.

## Implemented boundary

The historical importer (bbbb60a) used PDF.js text runs and y clustering. The [prototype report](../benchmark/whiskers-pdfjs.md) explains why that cannot replace Whiskers. Commit e2e8cb6 added real PDF.js observation, the table port, debugger and probes. The migration now has one shared [document owner](../webui/whiskers/document.js), a typed [evidence contract](../webui/whiskers/evidence.d.ts), and a [table consumer](../webui/whiskers/tables.js) with no PDF library or DOM imports. Browser-native ESM plus TypeScript declarations preserves Peep's static delivery; no second compiled application or runtime transpiler.

- The [PDF.js adapter](../webui/pdfjs-evidence.js) takes ownership of disposable bytes. Open once; await document.page(n) for a 1-based physical page. Concurrent readers share the pending read, failed reads are evicted. The page handle provides evidence and tables(settings); edge/character adaptation is lazy and shared, detector settings are independent. Call release(n) **after** all consumers finish, close in finally. Reopening released pages is allowed for interactive inspection, not the extraction plan. The debugger and existing browser probe both use this path.
- Dimensions and glyph origins are unrotated, crop-relative points, positive y down; keep viewer rotation separately. Paths are local M/L/C/Q/Z plus an affine transform; never replace curves with box edges. A glyph's text is nullable. A font character is not a GID; a delta is not intrinsic advance. The typed contract is the portable subset. Raw renderer fields, including source/TJ records, packed glyph outlines, operation bounds and the public structure tree, are diagnostic extensions, **not** a cross-provider schema. Extend the typed subset as evidence is verified; use explicit missing/ambiguous evidence rather than inferred equivalence.
- Current browser provider is display-renderer dependent. Injecting a canvas factory alone does **not** make PDF.js worker/Node-safe. Keep renderer hooks private to the adapter. No new production engine selector, hosted runtime, semantic pipeline, writer or maintenance logic is enabled yet.

## Execution order and ownership

| Stage | Deliverable and exit condition | Status |
| --- | --- | --- |
| A | Same typed document/page boundary used by debugger and probe. Preserve Python and inspection mode. | Implemented; partial evidence |
| B | Port filename + cover checks, profile lookup, routing, edition overrides, archive handling and API v1 inspection from [kernel](../importers/kernel.py), [browser API](../importers/browser_api.py) and routing dependencies. Reuse cover evidence for extraction. Add opt-in JS inspection in the existing client, no Python initialization for JS requests. | Implemented; ZIP64/legacy filename exceptions below |
| C | Complete normalized lines, spans, origins, raw advances, shear, fonts, glyph fingerprints, structure, clips, images and paths. Port registry normalization, fixed-pitch/weight ranges and offset digits from [page evidence](../importers/cambridge/evidence.py). Finish table input and text parity. | Observer + candidate port only |
| D | Port MCQ, then written layout, notation, typography, response structures and figure ownership in separate working slices. Preserve grids/graphs, consumed-rule exclusion, clipping, vector capture, original image bytes and asset hashes. Port MCQ/written schemes, legends and exact revision alignment. | Python only |
| E | Produce API v1 records, questions, assets, diagnostics and provenance through the shared kernel. Implement JS library validation, maintenance, debugger projection, publication and hosted adapter. Select JS explicitly; no silent fallback or successful empty output. | Python only |
| F | Compare equivalent full jobs, inspect difficult cases manually with both engines and original, record regressions and readiness. Owner decides default and merge. | Pending |

**Shared core:** keep portable route, evidence consumers, semantic stages, registry and record projection under [webui/whiskers/](../webui/whiskers/). No filesystem, SQL driver, Worker, DOM, or PDF.js imports in semantic code. Port from the Python sources, not generated distributions. At each slice record the upstream source revision and check subsequent main changes for those modules and their register entries. Do not change the Python reference to make comparison pass.

**Host boundary:** preserve [client](../webui/extraction-client.js) request IDs, API version, progress/error states, cancellation and native opt-in. Select the transport before worker initialization, separately for PDF jobs and library jobs. Preserve two bounded checking workers and a serialized writer, foreground priority, and document-boundary locking. A persistent JS worker or hosted worker thread owns each job; transfer bytes once, hash before PDF.js detaches them. Validate hosted PDF.js display support early; if necessary use a browser rendering adapter or evaluate MuPDF.js behind the same contract. Keep one semantic implementation. Reference comparison is explicit, never a production fallback.

**Data flow:** one page read → normalize → derive shared text, path and table views → retain compact cross-page state and only referenced resources → release. Cache fonts by document/resource identity plus verified data digest, not display name. Keep vector commands, clip stack, paint order, embedded image references and ownership until asset emission. Do not JSON-round-trip internal objects or publish a partially extracted document. Do not send a bank image to PDF workers.

**Persistence:** preserve [API v1](browser-extraction.md), [library semantics](library.md) and [component dependency graph](extraction-versioning.md). Retain failed/not_extracted/absent distinctions and compatible relational IDs, source hashes, scheme prior results and revision links. Keep engine/provider/build identity separate from behavior revisions; never claim unported Python versions. Maintain one reviewed registry source, dependency closure and unknown provenance. Validate foreign keys, stable IDs, manual/annotated revision holds, duplicate checks, assets and candidate hashes before serialized atomic publication. Reuse checkpoint deltas where safe; retain full-image validation where required. Writable-bank startup, checking, maintenance, publication, debugger and ordinary imports must all avoid Pyodide in final JS mode.

## Replacement decisions

- Bundled PDF.js 6.5.438 (Apache-2.0) preferred. The [pdfplumber v0.11.10 port](../webui/whiskers/tables.js) retains the [MIT notice](../webui/pdfplumber-LICENSE.txt). Keep the upstream [detector](https://github.com/jsvine/pdfplumber/blob/v0.11.10/pdfplumber/table.py) semantics; candidate cells are not final tables. Preserve MCQ snap_x_tolerance=1 and written defaults. Remaining: object/curve conversion, word assembly, rotated/RTL text, ambiguous mappings. **pdfminer is separate:** preserve Form-scoped MCIDs, RoleMap, artifact dictionaries and matched pagination even without a structure tree.
- Candidates, not installed: [fontkit](https://github.com/foliojs/fontkit) (MIT) for embedded CFF/TrueType versus verified FontTools outline signatures; [svg-pathdata](https://github.com/nfroidure/svg-pathdata) (MIT) for path transforms plus existing SVG traversal semantics; [resvg-js](https://github.com/thx/resvg-js) (MPL-2.0) for explicit SVG raster tasks only. Canvas/ImageData plus shared typed-array math for Pillow pixel operations; verify decoding and alpha across hosts. [KaTeX](https://github.com/KaTeX/KaTeX) (MIT) is a display candidate, not a Matplotlib PDF replacement or notation recognizer. Verify exact versions, redistributed font/Wasm notices and rendering before adding any package.
- Browser: existing [sql.js](https://github.com/sql-js/sql.js) (MIT; SQLite public domain); hosted: evaluate the same driver first versus native SQLite transactions. MuPDF.js (AGPL/commercial) remains a fidelity contingency, not an automatic second parse. Resolve packaging and licensing before adopting it.

## Measurements and open cases

Prototype medians for 0478_m25, 0478_s25 and 0654_w25: native Python / browser PDF.js document evidence 1756/803, 3732/952 and 5230/1084 ms, respectively. Not full extraction. In the four-paper sample, 40/45 table candidates matched outer bounds and count, 29/45 also matched exact text. 0654_s11 had five native CFF errors and missed offscreen image placements in JS. Architecture smoke using the existing probe: 0654_w25_qp_21, 16 pages, 13 candidates, p3 720/720 nearest origins within 0.5 pt. No manual or full semantic verification. 0654 is not 0653 Combined Science; obtain an available 0653 before claiming that coverage.

Use the [error register](../benchmark/extraction-errors.md): 0654_s11 Q6 tick/cross mappings, Q14 captions, Q22 rule leakage, Q30 clip; 0478_m25 Q1(b) addition, Q9 mixed weight on paper 22; 0478_s25 Q3 inline code; 0580_m25 Q5(b) tiles, fractions and scripts. Record discrepancies once. Compare cold initialization, warm open, page observation/normalization, tables, reconstruction, asset generation, validation and durable publication separately. Report memory only if worker, native and Wasm allocations can be measured consistently. No new tests, archive checks or automated visual approval.

## Stage B — identification and archive ingestion

Ported from reference 1ba451e: Cambridge filename/printed-cover checks, recognition versus verification, registered profile routing, edition overrides, catalogue identity/path/reference projection and bounded ZIP ingestion. ExtractionClient with engine: javascript explicitly selects a persistent module worker; default Python callers and library publication are unchanged. No Pyodide is initialized by JS inspection/expansion. Until later stages, JS extraction/library requests reject visibly.

Added fflate 0.8.2 (MIT), pinned browser ESM and licence, for DEFLATE only. SHA-256 of vendored browser.js: 8cc1f687e0159e977addb6b85e274dbd11e622cf151f4fcb7b85d49622ea43e7. The unchanged canonical syllabus JSON lives once at webui/whiskers/cambridge_syllabi.json; the Python reference loader and browser bundle consume that same file.

Existing synthetic-paper utilities were reused for two manual browser entry-point probes: a verified 0478 paper returned its expected identity, route and syllabus reference; the existing four-member resource archive returned two verified Cambridge resources, CSV and an unexpanded nested ZIP. These are not semantic extraction or performance results. Syntax checks passed; no new tests or full suites.

Known differences: ZIP64, split archives and legacy high-byte non-UTF-8 member names reject explicitly. Case-collision checking covers lowercase plus sharp-s/final-sigma, not all Unicode casefold expansions. MIME fallback for non-PDF resources remains application/octet-stream until the shared MIME catalogue is ported. Metadata/classification revisions are JS-local 1 with explicit engine identity; they do not assert Python revision parity. Extraction, normalized semantic page evidence and publication remain pending.
## Stage C checkpoint — shared text evidence

Connected the shipped Unicode defaults, exact-font confirmed annotation precedence and portable annotation fingerprint, fixed-pitch/inline-pitch/offset-digit rules, and shared geometry to the PDF.js evidence path. Added page labels and unrotated text-content matrices, font-metric line bounds, source text-state measurements, and a page-text view preserving the public provider's line breaks. Source/TJ widths remain distinct from painted origin deltas. No local Unicode observations or annotations were shipped.

Repeated the existing one-paper probe after integration: 16 pages, 13 table candidates, 720/720 sampled page-3 origins within 0.5 pt. No semantic equivalence or new performance gain claimed. Inline pitch ranges require logical glyph boxes and are withheld for ink-hull-only evidence. Exact observed glyph association can be unavailable, and the page reports that explicitly. FontTools fingerprints, raw tagged-property/Form evidence, offscreen images/clips and hosted rendering remain unresolved; Stage C is not complete.
## Reference ownership correction

The migration relocates the unchanged syllabus reference list to the shared JS engine directory rather than maintaining a duplicate. Python reference tooling reads the same canonical file; its source bundle retains the corresponding path. No syllabus entries or assessment claims changed. The target remains replacement of Python/Pyodide on eventual integration, not a permanent dual implementation.
## Stage D checkpoint — question structure in the debugger

Ported written question/part hierarchy, printed marks, dotted response blocks, reference-page recognition and response-kind rules from written_layout.py; MCQ number/choice marker selection and aligned choice geometry from cambridge.py/mcq_layout.py; and the matched-pagination semantic text view. The existing PDF.js debugger now offers a Partial JS question structure overlay and includes the diagnostic structure in its downloaded evidence. This is not a publishable API v1 extraction result.

Focused browser execution on 0478_m25_qp_12 found questions 1–7 and 44 part records; no native semantic parity or visual approval claimed. Glyph association remains incomplete on some logical text lines. The structure stage consumes the same document-owned evidence and releases scanned pages. Mathematics, table/artwork ownership, figure capture, typography projection, schemes and database publication remain unported.
## Stage D checkpoint — numeric notation

Connected the canonical column-arithmetic, prose/numeric-fraction and interleaved-arithmetic rules to the shared written structure stage. Equations retain source line anchors, canonical LaTeX, and excluded paint IDs for later artwork ownership. Straight stroked rule evidence is currently supported; the complete page_notation sequence is not yet ported.

The focused 0478_m25_qp_12 Q1(b) probe reconstructs 10011011 above +00010011, preserves the leading zeros and separate operator/digit array columns, and consumes PDF.js paint 25. No answer is invented. During this probe, fixed page-text normalization to separate disjoint text bands/orientations when hasEOL is absent and to compare non-space glyph text when PDF.js inserts synthetic spacing. The source glyph records remain unchanged. Other glyph associations may still be unresolved. Full notation, graphics ownership and publication remain pending.
## Stage D checkpoint — table/grid ownership

Ported written semantic table placement, coordinate-grid detection, illustrated-grid recognition, axis-label ownership and figure-caption exclusion windows. The existing table detector remains the evidence source; no second PDF parse or paper-specific rule was added. Consumed notation paints are excluded. General figure grouping, vector asset capture and MCQ artwork ownership are still pending.

One focused browser run on 0580_m25_qp_12 produced questions 1–26; classified Q5(b) and Q10 illustrated grids as figures; retained Q14(c)/Q18(b) grids as graphs and Q17/Q18(a) as tables; and recovered Q23's 1/10 fraction. JSON serialization completed. This is partial reconstruction, not visual approval, full parity or a production-capable extraction result. Curve-bound and clipping equivalence still need the complete drawing adapter.

## Handover — quota wrap-up

Owner requested a clean stop at 88% of the five-hour quota. Do not treat the current branch as finished or ready to merge.

- Branch: migration/whiskers-js; draft PR #53. Keep it draft; no merge approval.
- Canonical reference list was relocated unchanged, not expanded: aggregate diff against main shows a rename with zero changed lines. Python reference loader and its source bundle read that same file.
- Working JS: explicit client/worker identification and ZIP expansion; shared normalized evidence, Unicode/pitch helpers; debugger structure preview; written hierarchy/response spaces; numeric notation subset; written table/grid ownership.
- Production extraction and all database publication still use Python by default. JS extract requests intentionally reject; no silent fallback. No JS-produced semantic result has been published to a bank.
- Next implementation: complete the canonical notation/typography and artwork stages; fill the evidence gaps (verified font fingerprints, Form-scoped marked content, clipping/offscreen images); port MCQ reconstruction and schemes/alignment; implement the shared JS record/provenance/library writer and hosted adapter; then wire the selectable full engine into intake, maintenance and debugger.
- The recent table checkpoint is deliberately partial. Preserve the existing source heuristics and canonical schema. Retire Python on eventual owner-approved integration; do not build a permanent parallel production pipeline.
- Continue from this ledger and the source modules rather than repeating feasibility work. No new tests, full suites, archive-wide parity or automatic visual approval. Existing manual debugger verification remains with the owner.

## Resumed — shared kernel and typography

Owner resumed after the quota reset. The independent debugger-snapshot change at d8cc477 is retained. Reconstruction now lives in kernel.js; semantic-preview.js is only a compatibility export for the debugger, not a separate rule pipeline.

Ported source script fragments, raised-power attachment, unit-gap quantities and typography capture from the Python reference. Canonical text/math run slicing and code-point style offsets preserve inline overrides, measured monospace, emphasis and soft-break variants. The required matching-block subset of CPython v3.14.0 difflib is ported with isjunk=None/autojunk=False; its upstream Python licence is retained. The existing mixed-emphasis fixture was inspected through the JS port and retained bold only on 'three'. Syntax checks passed; no new tests or full suites were added. Font outline identity/weight evidence and the rest of the notation pipeline remain unresolved.

## Explicit MuPDF.js fidelity fallback and hosted entry point

Added the unmodified official MuPDF.js 1.28.6 runtime (AGPL-3.0-or-later), licence and source/build link. It is dynamically loaded only when selected; PDF.js remains the default debugger provider. The current native Python version has no identically numbered published JS package, so version equality/parity is not claimed.

The alternate provider builds one display list per retained page and reuses it for structured logical glyph quads, raw GIDs/advances, device path/clip/group/mask/image evidence and native SVG region replay. Paint exclusions and source text-label exclusions are supported; selective replay of tiling patterns rejects explicitly. Native callback resources are released deterministically before display-list disposal. A cleanup fault found in a focused run was fixed and the same document completed without that fault. Arbitrary-clip semantic visibility, verified font-outline mappings and raw tagged-content associations remain explicit limitations, not inferred equivalents.

The browser JS worker now supports an explicit reconstruct request with provider: mupdf; ExtractionClient.reconstruct forwards to the same shared kernel without Pyodide. This returns a partial model, not a publishable extract result. The hosted/CLI adapter uses that same kernel: node tools/whiskers.mjs inspect|reconstruct SOURCE.pdf. It emits transient JSON to stdout and never opens a bank. API v1 extraction publication remains unavailable.

Focused execution on 0580_m25_qp_12 completed all pages in Node, produced three retained SVG assets, and recovered Q23's 1/10 expression. This is a functional adapter/capture check, not a full fidelity comparison or benchmark. Hosted inspection of 0478_m25_qp_12 returned the expected verified written-paper route. No new tests, broad parity or visual approval were performed.

## Written general artwork grouping

Ported the remaining written visual grouping/ownership pass: ordinary drawing/image regions, matching exercises, caption windows, completion diagrams, raster-tile answer leaders, leader-linked/multiline labels, number-line ticks, measured dimensions and scale notes. It runs after semantic tables using the pre-table caption windows, as in the reference. The same shared vector capture generates assets for those regions when requested; no raster crop substitutes for vector paths.

A focused hosted run on 0478_m25_qp_12 produced eight SVG assets and retained Q1(b)'s binary addition across 44 part records. Native/helper versions and evidence differ, so this is not manual approval or end-to-end parity. Provider-supplied path bounds are used; exact curve-bound/clip behavior and unported notation remain outstanding. Production publication is still disabled.

## MCQ layout, tables and artwork

Ported the existing question-line/boilerplate handling, answer-table and numbered-table interpretation, illustrated choice tables, option artwork slots, disconnected strokes, captions/connectors, stem-versus-label ownership, leader/arrow-tip association, graph axes, multiline captions and keys/legends. The geometric drawing adapter preserves Béziers and renderer IDs; MCQ tables retain snap_x_tolerance=1. Thin table-rule paint IDs are carried into vector replay. Written and MCQ layouts share typography/asset finalization rather than debugger-specific logic.

One focused hosted run on 0654_w25_qp_21 produced 40 question records with A–D markers in all 40, seven semantic tables and 28 captured SVG assets. The result remains partial: MCQ notation, verified glyph outlines, raw tagged associations, semantic clip visibility, schemes and relational publication are not certified by those counts. No new tests, archive parity or visual approval were performed.

## Mark-scheme capture and explicit scoring grammar

Ported conservative answer tables, fully matched tagged table/row/cell consumption, displayed-coordinate analysis of rotated pages, scoped headerless columns, QP-constrained indented outlines, printed marking-code legends and the existing explicit scoring grammar. Every source page and unassigned line is retained. Unknown marking logic remains unresolved; printed method/accuracy codes are not summed into invented maxima. Exact label associations remain proposed, not approved. Raw tagged-content production and persistent alignment/history still need implementation.

The shared hosted/browser reconstruction route now accepts mark schemes. Focused runs captured 40 choice entries from 0654_w25_ms_21 and 30 groups from 0478_m25_ms_12; the latter correctly retains unresolved marking-logic diagnostics. These counts do not establish scoring correctness or complete coverage. No new tests, broad checks or visual approval were performed; production database publication remains disabled.

## Owner priority clarification

Matching the immature Python mark-scheme implementation is not a migration priority or an integration-readiness gate. Retain the capture already ported, but defer deeper scheme parity, persistent alignment and scheme-specific redesign. Prioritize question-paper notation/glyph fidelity and the JavaScript-native extraction/publication path. Mark-scheme redesign is separate future work; unsupported capabilities must remain explicit.

## MCQ source-anchored notation checkpoint

Ported numeric/operator fractions, standalone/inline/fenced fraction choices, geometric nuclides, directly printed algebra/chemistry and quantity expressions. Raw anchors now retain font/size and apply canonical Unicode normalization without losing source geometry. The MuPDF structured-text options now match the reference's preservation of ligatures/whitespace without forcing every font span onto a separate line. This allows inline style/script analysis to see the source spans together.

The selected 0654_w25_qp_21 run still yields 40 questions and complete A–D markers; the port recovers the isotope stem and quantity expressions. Composite option isotope assembly remains unresolved, alongside annotated reactions and the remaining stacked/radical/nuclide assemblies. Formula bounds explicitly say glyph_boxes where exact glyph ink is unavailable; no equivalent ink data was invented. This checkpoint is partial, not a full-notation parity claim. Further investigation of that individual paper is deferred in favor of the extraction/API path.


## Quota checkpoint — second clean break

Owner requested a clean stop near 90% of the five-hour quota. Latest completed implementation commit before this handover: ba04f6e. Branch remains migration/whiskers-js; do not merge.

Completed/pushed since the earlier handover: shared kernel with script/typography capture; explicit MuPDF.js fidelity fallback and native SVG capture; Node/browser reconstruction entry points; general written artwork grouping; MCQ tables/artwork/labels; conservative scheme capture (now deprioritized by owner); and a partial source-anchored MCQ notation port. Exact glyph fingerprints, raw tagged content, arbitrary-clip semantic visibility and the remaining notation assemblies are still unresolved.

The last unfinished work was the API-v1 relational projection layer. It has NOT been verified and is NOT enabled in the working checkpoint. Its changes to the worker/bootstrap, client, CLI, schema packaging and kernel are preserved together in a named local Git stash, including new extract.js, records.js and versions.js modules. This stash is local only, not part of the pushed branch.

Resume by inspecting and applying the exact stash recorded below, not blindly applying the newest stash. Do not pop/delete it until its work is safely committed. The WIP intends to construct a private canonical-schema SQLite snapshot and run foreign-key/integrity validation; it does not implement durable bank merge/publication, legacy prior-result restoration or automatic maintenance. It still needs code review, formatting and narrowly scoped entry-point verification. No tests or verification were run during this wrap-up.

Next priority is the JS-native question-paper extraction/API/publication path while preserving mature question-paper logic. Matching the old mark-scheme behavior is explicitly NOT a priority or integration gate.
Exact WIP stash commit: f3ad35fd30f964d353b5a6d1ed22acd536115f38

## Current handover — private API v1 snapshots (supersedes both quota notes)

The stash above was applied and its work is now on the branch. **Do not reapply it.** The JS worker and hosted CLI support extract for standalone question papers using MuPDF.js and bundled sql.js. Run `node tools/build_whiskers.mjs` for static browser schema packaging. The ordinary Python browser build also packages the same canonical schema. No live bank was touched.

The shared projector writes an isolated database, checks integrity and foreign keys, and emits API v1 records, revision times, question views, diagnostics, assets and JS-specific component provenance. These are **needs_review** snapshots, not approved results. Publication eligibility is explicitly false and checked by the existing publisher. Normal imports, maintenance and saved-revision debugging still need production JS integration. Prior-result and paired-scheme requests are unsupported. Do not switch defaults or merge.

Focused Node runs (single observations, ms: evidence / semantics / SVG assets / private DB projection including validation): 0478_m25_qp_12, 7 questions, 8 assets, 395 / 129 / 174 / 371; 0654_w25_qp_21, 40 questions, 28 assets, 204 / 193 / 1211 / 936. Browser worker smoke before final API view cleanup: 0478 returned needs_review, 7 questions and 8 assets. Not a full parity comparison or publication benchmark. Known evidence/notation gaps above remain; SVG paint manifests are incomplete.

**Next bounded Sol 6.1 medium task:** port missing question-paper cover-code/source regions and MCQ tight part-source bounds from CambridgeStore.register and Importer.question. Preserve the existing page evidence and retain only cover-code geometry and each MCQ marker box in the model. Avoid reopening PDFs. Check those fields on the two papers above. Keep the nonpublication guard. Commit, push and stop. **Return to Astra for bank merge, validation, maintenance, retry and revision protection**, not a mechanical port. Mark-scheme parity remains deferred.

## Completed bounded source-region port

Cover codes and their first containing cover-line boxes are retained from the already cached first-page evidence, using the canonical CambridgeStore.register matching rule. Projection now writes document_cover_code and associated page-index-0 source regions. MCQ records retain the marker box and project part_source as the union of that marker and the final layout blocks, matching Importer.question. The broad question analysis window is unchanged and is no longer substituted for the part's source bounds. No PDF reopen was added.

JS metadata and mcq_layout behavior revisions are now 2; dependency snapshots carry those actual JS input versions. Python behavior revisions and the SQLite schema are unchanged. Focused extract invocations returned needs_review with no errors on both representative papers and kept publication.eligible=false. Cover codes 0478/12 and 0654/21 have cover-page regions. The first MCQ source region was [49.560,62.488,470.748,315.720], rather than the [40,...,555,...] analysis window. Runtime integrity/foreign-key checks passed. No new automated tests or broad parity/visual checks were performed.

**Next handover: Astra 6.3 Medium.** Establish the bounded database integration design and implement its first coherent step: JS-only validated append into a private existing-bank image, ID remapping, duplicate/source checks, provenance preservation and explicit rejection/holding of revision replacements and protected content until that path is ported. Port the existing library/publisher behavior; do not merely remove the publication guard. Maintain unchanged authoritative schema, no live user-bank writes during development, no default-engine switch, no merge or ready-for-review action. Mark-scheme parity remains out of scope. Stop after six minutes or at an earlier model-switch breakpoint, commit/push coherent work, and provide the next bounded prompt.

## Current handover — private standalone append

The hosted prepareBankCandidate(image, data, filename, options) function in [tools/whiskers.mjs](../tools/whiskers.mjs) calls [preparePrivateAppend](../webui/whiskers/private-append.js). Only bank bytes, one original PDF, basename and optional router_path/edition enter the hosted boundary. The shared operation owns its private connection, extracts once internally, remaps IDs using SQLite foreign keys (including composite document-page references), reuses lookup keys, checks source/asset hashes and bytes, records identity and a basename occurrence, and preserves run provenance and timestamps. It returns candidate bytes and resolved paths, never filesystem writes. Existing runs, linked originals, duplicate paper identities across editions, non-draft revisions and unsupported operations are held. A failed transaction is discarded. No schema or publication guard changes.

Scope: current canonical schema only, with optional reference whiskers_job definition. Other layouts are held, not migrated. Standalone occurrence has no intake path. No archive, scheme, protected replacement, activation, concurrency or durable publication path is enabled. Caller must not treat candidate creation as saving. The original PDF remains external.

Focused temporary in-memory check: appended 0478_m25_qp_12 then 0654_w25_qp_21 to the resulting image. Reopened output retained 7 and 40 questions under distinct documents, one occurrence each, metadata revision 2 and both needs_review states. Integrity ok, zero foreign-key errors. Retrying the first source yielded AppendHeld. No live bank or new tests; different-byte identity collisions and protected bank variants were not exercised.

**Next: Sol 6.1 Medium, browser transport only.** Expose this operation through a separate explicit JS client/worker request. Reuse existing JS adapter initialization; transfer disposable buffers without detaching caller bank bytes. Preserve AppendHeld and return the candidate buffer via transfer. Do not route normal imports, enable publication or change defaults. Use a disposable in-memory image for one focused browser check. Commit/push, then hand back to Astra for publication and revision safety.

## Browser private-append transport complete

ExtractionClient.preparePrivateAppend(image, file, options) now sends an explicit prepare_private_append request only on the JS engine. It copies bank bytes before transfer, transfers the file buffer once, checks cancellation generation, and receives candidate image bytes by transfer. The worker reuses the existing SQL/schema/reference/provider initialization and preserves AppendHeld through the existing error-name transport. No normal import or publication route was changed.

One focused browser check used a disposable canonical-schema in-memory bank and 0478_m25_qp_12: candidate reopened with 7 questions; the caller's original 385,024-byte bank buffer remained attached; retrying returned AppendHeld; publication eligibility stayed false. No new tests or broad parity were added.

Next: Astra 6.3 Medium for the publication boundary and revision safety. Review candidate validation, source repository verification, baseline/concurrency checks and failure behavior before considering any opt-in durable writes. Keep defaults and guards intact until that bounded design is implemented; do not expand into schemes or merge the branch.

## Current handover — read-only append preflight

The private builder checks the remapped run's engine, provider, route, profile, state and exact JS component/input snapshot, plus new draft-only question ownership. It returns SHA-256 values for the baseline, PDF and candidate alongside the resolved original path. Existing extraction/identity holds remain in force: no replacement or activation of existing revisions, approved work or annotations. These checks are for fresh internally generated candidates, not authentication of externally supplied bytes.

Browser preflightPrivateAppend in [library-storage.js](../webui/library-storage.js) prepares internally, checks candidate bytes, and rechecks the selected source, repository path, sidecars and database baseline under the existing per-bank Web Lock. Missing registered originals and collisions fail closed; missing new originals return requires_copy. Cancellation discards the result (it does not terminate a shared worker). No writable stream, repository creation, intake cleanup or publication eligibility. Normal imports and schema unchanged.

Focused disposable browser-storage run: 0478_m25_qp_12, seven questions, requires_copy, checked_not_saved, eligible false, unchanged database hash. Final selection and sidecar recheck added after this run. No live bank, new tests or broad verification. Stale baseline, collisions, cancellation and protected-bank variants were not exercised.

**Next bounded step — Sol 6.1 Medium:** align the original verification helper with the existing staged-intake reader: reacquire the staged file when an intake path is available, compare digest to the selected original, preserve the standalone File path, and reject changed/missing intake. Keep preflight read-only; no UI/default changes. Use a disposable folder only. Then return to Astra for the exclusive writer.

**Future writer contract:** a preflight result is not a save permit. Never accept arbitrary candidate bytes from callers. Recheck baseline, sidecars, selected bank and source under the per-bank lock and exclusive writer; verify the original in the repository before DB replacement; abort on cancellation/failure before close. Rehash after close (including ambiguous close failures), reload, and only then consider intake cleanup. Discard stale candidates and rebuild against fresh bytes. Keep replacements blocked until stable-ID reconciliation, manual/approved/annotated revision holds and pinned-view behavior are independently implemented.

### Staged-original verification — read-only handover

Private append now snapshots import/ via bank.files.read before extraction and reopens it under the bank lock after baseline verification. Both reads must match the selected SHA-256; no cached fallback. Selection includes intake path and reader identity. Standalone File handling remains in place.

One disposable browser folder (0478_m25_qp_12): checked_not_saved; changing intake during preparation (reusing the same candidate) and removing it before preparation were both rejected. Database hash unchanged. Standalone path not rerun. No publication, schema, dependency or default changes.

**Next — Astra 6.3 Medium:** implement the exclusive writer under the contract above, isolated from normal imports. Keep replacements held and exercise only disposable storage.

### Exclusive initial JS append — isolated writer

publishInitialJsAppend(bank, source, options, signal) owns its JS client and prepares a fresh private candidate. Diagnostic preflight remains read-only. The per-bank lock and exclusive DB stream cover baseline, sidecar, selection and source checks, verified repository copy and final rechecks. Pre-close failure aborts the stream; a verified original may remain for reuse. After close (even on rejection), disk hash determines the outcome. Unknown outcomes require reopening, not blind retry. Verified saves report reload/cleanup problems as warnings; reload checks the expected digest and must complete before cleanup. No normal import wiring, schema/default changes or revision replacements.

One disposable browser OPFS run, 0478_m25_qp_12: saved, seven questions reopened via SQL.js/readBank in a disposable reload adapter, repository digest matched, intake present at reload and removed afterward. No live bank. Real folder reload wiring, cancellation, stale baseline and ambiguous close not exercised. No new dependencies or comparative timings.

**Next — Astra 6.3 Medium:** harden the isolated writer's recovery path with one focused disposable cancellation or stale-baseline check. Review post-close reload/cleanup and selection changes; keep normal imports disconnected, revision holds and draft status intact. No live banks.

### Initial append recovery — development integration handover

Guarded cleanup checks the selected bank/source and cancellation immediately before removal, after verifying the resolved intake entry and hash. Reload checks bank identity on both sides. Verified commits remain saved with warnings on refresh/cleanup failure. PublicationUnknown means stop and reopen, never auto-retry; rejected close with unchanged baseline still propagates the close error. Stale baselines and cancellation before close abort the private stream. Revision holds and normal imports unchanged.

Disposable 0478 selection change during cleanup: first attempt loaded an older cached cleanup module and removed the disposable intake. Added a distinct guarded export to fail closed on version mismatch. Same scenario after refresh: saved hash verified, reload succeeded, warning returned and intake digest retained. Cancellation, stale baseline and ambiguous close reviewed only. No live banks. External filesystem changes cannot be made atomic with browser deletion.

**Next — Astra 6.3 Medium:** explicit development-only opt-in for standalone initial QPs in the existing serialized import workflow. Handle holds, saved warnings and unknown outcomes distinctly, no Python fallback, no changes to defaults or protected revisions. Disposable storage only.

### Local development import opt-in

On loopback only, load /?devImport=javascript (hard refresh if cached). The existing review and import button identify JS development mode. Two JS checkers use a separate disposable queue namespace keyed by JS metadata/classification revisions, not the Python manifest. Only verified standalone initial QPs reach the exclusive writer, under the existing document lock. No scheme pairing, archive expansion, provenance-only publication or Python fallback. Cancellation aborts the active append; Activity distinguishes holds, saved warnings and unconfirmed saves. Unknown outcomes and failed reloads stop imports until the bank is reopened. Default imports unchanged; unrelated maintenance and diagnostics still use Python.

Focused disposable OPFS workflow: stale browser modules and missing Python manifest surfaced during setup. With fresh modules, 0478_m25_qp_12 passed review and import, seven saved questions reopened, Activity reported partial/review required and intake cleared. Used the existing import controller and DOM with disposable bank/reload and Activity callbacks, not a real folder picker or live bank. No new dependencies, schema changes or timings. Streaming, cancellation and holds not exercised here.

**Next — Astra 6.3 Medium:** review development-mode interaction with background Python maintenance and bank refresh. Isolate automatic maintenance from JS development imports without altering defaults; verify one disposable browser workflow and record remaining Python startup paths. Keep replacements and mark schemes deferred.

### JS development runtime isolation

Loopback /?devImport=javascript now selects one page-wide engine. Bank open/reload uses SQL.js; the JS intake queue and exclusive writer remain unchanged. Maintenance stops before scheduler/client creation. Catalogue and preview reuse JS syllabus/timetable references, diagnostics report JS versions, and the debugger opens PDF.js inspection without the Python overlay. No Python version comparisons, re-extraction, duplicate removal or legacy recovery in this mode. Default Python paths unchanged. Other tabs are independent; use a disposable bank.

One fresh-origin browser workflow with a disposable OPFS picker: real bank creation, intake review, publication/reload (0478_m25_qp_12, seven questions, needs review), catalogue and diagnostics. Server log showed JS bootstrap/worker and syllabus JSON, no Python worker, Pyodide or runtime manifest. Debugger and default mode not exercised. No schema, dependency or benchmark changes.

**Next — Astra 6.3 Medium:** inspect JS debugger against the saved question/revision. Reuse the existing original-page inspection and stored SQLite records to expose saved JS semantic output without Python or a second semantic extraction. One disposable workflow; no publication changes or replacements.

### Saved revision debugger — JS development mode

Source → bug icon now opens Saved question revision in the existing PDF.js layer picker. The read-only SQLite question reader checks the selected revision's run/document and loads part and formula regions alongside existing block, choice and figure evidence. The original must match its digest. Numbered source boxes and a page key accompany the existing question renderer (Saved question content), saved diagnostics and evidence download. Missing bounds are reported, not inferred. No semantic preview rerun. This is a region overlay plus HTML content, not a typeset PDF replay. Default Python overlay unchanged.

One disposable OPFS workflow: imported 0478_m25_qp_12, opened Q1 revision ID 1 (pages 2–4), 55 saved regions on page 2, saved text present, Original only cleared the key and switching back restored it. Server logged JS worker and PDF.js inspector, no Python worker or Pyodide. No visual parity claim; continuation pages, MCQ choices and artwork need manual review. No schema, publication, version or dependency changes.

**Next — Astra 6.3 Medium:** check one disposable 0654 MCQ import through the saved debugger. Trace choice, table and artwork evidence from the selected revision to the overlay and HTML. Fix concrete display/association gaps only, document missing stored evidence, and leave extraction heuristics, publication and defaults alone.

### MCQ saved debugger — Sol handover

One disposable 0654_w25_qp_21 import (40 questions), Q1 revision 1, page 2: SQLite figure #2 retained SVG, label #3 shared source_region 5 with the component, table #9 held the matrix and the choices stored separate markers and text. The debugger now numbers that shared label once, identifies its owner and exposes block IDs, media types, saved marker flags and choice/table text matches. Reopened the same disposable bank: 22 regions, five HTML table rows, no duplicate choice list, SVG image and “light” label present. HTML needed no change. No extraction, publication or schema changes.

Limits: matrix cells have no stored cell rectangles or direct choice-to-cell foreign keys; matches use the existing HTML content matcher, not inferred geometry. Q1 has no separate header span metadata or per-paint replay manifest. No visual parity claim.

**Next — Sol 6.1 Medium:** make the existing saved debugger key easier to use on dense pages: selecting a numbered key item should highlight its exact saved box, and switching page/layer should clear selection. Reuse existing canvas and controls, keyboard accessible, no new extraction or DB work. One disposable check only.

### Selectable saved evidence key

Numbered saved regions are native toggle buttons with aria-pressed. Activation highlights the exact saved box on the existing canvas, preserves keyboard focus and announces selection in the existing status. Page and layer changes clear selection. No extraction, schema or publication changes.

One disposable 0654 browser workflow: imported 40 questions and opened Q1. Enter selected; Space cleared; focus remained; selected canvas output differed; Original only/back and page 3 cleared selection. Disposable bank removed. No new tests or visual parity claim.

**Next substantive milestone — Astra 6.3 Medium:** port safe re-extraction/revision reconciliation from the canonical library behavior. Start with a private existing-bank candidate for the same source and unambiguous question/part identities; preserve stable IDs/history/provenance and hold split/merge, manual/approved/annotated/pinned content. Do not enable replacement publication until its validation boundary is implemented. Interactive forensic correction is a separate planned feature, not a reason for further minor debugger polishing.

### Private JS re-extraction — review only

Shared preparePrivateRevision and Node prepareRevisionCandidate accept bank bytes and a same-name original PDF, never external records. Ported maintenance.py identity/reuse and protection rules: match hash, single paper, placement/edition, page geometry, cover codes, exact shared resources, source keys, part hierarchy and choice identities. Hold competing/pinned, non-draft, derived, annotated and approved mapping cases. Reuse the append remapper, asset checks and provenance validation. New drafts use stable question IDs and increment revision numbers. Pin implicit prior selections inside the private image so newest-draft fallback cannot activate the candidate. No historical revision/run edits, schema changes or writer connection.

Canonical activation requires succeeded; JS needs_review remains review-only. revision_candidate is ineligible for publication. In-memory 0478 written: 7 IDs / 14 revisions / 2 runs, all 7 previous revisions active. 0654 MCQ initially held shared resources; after exact resource reuse: 40 IDs / 80 revisions / 2 runs, 40 previous active; approved original held. No live banks. Legacy Python banks, annotation variants, splits and merges not exercised.

**Next — Sol 6.1 Medium:** expose this existing private operation through explicit JS-only browser client/worker transport, preserving errors, verification mapping and caller bytes. One disposable in-memory check. No UI, activation, writer or maintenance changes. Return to Astra for activation policy and revision safety before durable publication.

### Browser private revision transport

ExtractionClient.preparePrivateRevision shares the private-append buffer-copy and cancellation path. Explicit prepare_private_revision worker dispatch reuses the same SQL.js/MuPDF.js adapters and transfers the returned image. Error names, provenance and revision mappings pass through unchanged. No UI, activation, writer, maintenance or default changes.

One disposable in-memory browser run (0478_m25_qp_12): 7 stable questions / 14 revisions / 2 runs, all 7 previous active; seven mappings, source hash and provider intact, original Uint8Array length/hash unchanged. Approved bank supplied as ArrayBuffer returned RevisionHeld. Python client rejected before worker initialization. No live storage or new tests.

**Next — Astra 6.3 Medium:** define and implement the first coherent revision activation/publication safety step. Preserve the canonical succeeded-only automatic activation rule; needs_review is not permission to replace. Revalidate original, baseline, protected links and prior active revision mapping under the existing writer boundary. Do not remove guards or enable UI/defaults merely to demonstrate publication. Use one disposable check and hand off routine implementation to Sol when the policy boundary is concrete.

### Revision activation policy — exclusive dry run

Only a new succeeded run with current component/provider/profile provenance and complete one-to-one mappings may qualify for automatic activation. needs_review stays private; it cannot replace content. No implicit manual override. preflightJsRevision owns the JS client, takes a saved source (not candidate bytes), verifies repository bytes and candidate digest, then holds the per-bank lock and exclusive DB stream. It rechecks selection, sidecars, baseline and repository digest, reruns revisionTarget against fresh SQLite bytes (including protected links), and compares every effective previous ID, stable question key/label and new draft/run with the worker mapping. The stream is always aborted; even checked_not_saved is not a publication permit. No UI, schema, default or activation changes.

One disposable OPFS 0478_m25_qp_12 browser check returned RevisionHeld at the needs_review gate; DB and repository hashes unchanged. No successful activation exercised: JS currently always emits needs_review. Stale and annotation variants not exercised.

**Next — Sol 6.1 Medium:** implement private transactional activation for a qualifying succeeded run only, following maintenance.py finish_replacement. Reuse the fresh internal mapping validation; compare-and-set every prior pointer, verify all new pointers and integrity, preserve historical records, and hold linked scheme work pending alignment support. No public arbitrary-byte activation API, durable writer or UI. Keep needs_review held; do not fake success. Hand back to Astra for publication integration.

### Private transactional revision activation

Shared preparePrivateRevisionActivation accepts only baseline/PDF bytes and extraction adapters, prepares its own candidate, and reuses checkRevisionActivation against the copied baseline. Only succeeded with exact current provenance and one-to-one mappings proceeds. A private transaction compare-and-sets every previous pointer, checks every final pointer plus integrity/foreign keys, and commits before export. Failure discards the private connection. Historical revisions/runs and stable question IDs are untouched. Result remains publication.eligible=false with a new digest; there is no worker/client dispatch, durable writer or UI wiring.

Activation validation now holds linked scheme documents, paper alignment history and all historical part-mark links until alignment support exists. Current JS needs_review output remains held; no status promotion or success override was added. Existing private review candidates remain available.

Verification: Node syntax checks and git diff --check passed. Activation SQL prepared against an empty disposable canonical-schema SQL.js image. No actual succeeded activation, compare-and-set rollback, PDF extraction or protected-bank workflow exercised; no live banks, new tests or broad parity checks.

**Next — Astra 6.3 Medium:** review the private activation boundary and design publication integration under the existing exclusive writer. Decide the bounded approach to post-activation candidate validation/recovery and pinned-view handling before durable revision writes. Current extraction still always needs_review; never fabricate succeeded to demonstrate activation. Keep schemes, UI/defaults and maintenance disconnected. Resume from this ledger; do not reapply stashes.

### Activated-image validation and publication design — Astra handover

The pre-activation check expects **old** pointers; it cannot validate an exported activated image. Added a separate read-only checkActivatedRevision phase and call it after private commit/export. Both phases check the entire new run (not just rows on the expected paper), paper/origin, mapping, provider against the bundled version, importer/profile versions and current component provenance. The exported image must select every mapped new draft, pass revisionTarget again and retain the paper's prior revision rows and document's run rows unchanged. This is scoped validation of internally generated output, not authentication of arbitrary bytes. Transaction integrity/FK checks remain before commit. JS still emits needs_review; no success override.

**Publication decision (not enabled):**

1. Keep review preflight separate. Prepare one activated image in the owned JS worker from copied baseline and verified saved original outside the lock. Accept no external candidate, prior preflight token or status override. Hold before writer creation on needs_review. Verify phase, ineligibility, document/path/size, source and image hashes. Under the per-bank Web Lock and exclusive stream, reacquire the selected bank, sidecars, repository original and baseline as in revision-preflight.js. Require matching baseline hash and run checkActivatedRevision against those fresh bytes and the selected source. Stage only those checked bytes. Recheck selection, cancellation, sidecars, baseline and original before close. Abort on pre-close failure; stale means discard and rebuild, never rebase. No repository copy or intake cleanup for replacements.
2. Share the initial append close/disk-hash logic when wiring the writer. Once close starts, resolve even rejection or cancellation against disk and sidecars: activated digest means saved; rejected close plus unchanged baseline means failed; otherwise PublicationUnknown, stop and reopen without automatic retry. Reload by activated digest only on the same open bank. Failed/superseded reload is saved with warning; stop further work until reopened. Never repeat a verified commit to repair a view.
3. Keep display pins out of SQLite. At refresh time retain the currently visible bank instance, saved question key and revision, not the selection at extraction start. Same-bank refresh uses explorer.load, never openBank. app.js preview already reuses the visible question by key and reads its historical revision. Guard against filter/search changes dropping that key and renderResults auto-selecting another question: preserve the displayed detail until explicit navigation, without substituting the new revision or overriding intervening user selection. Clear on bank switch. Verify the old revision remains readable for the same question; on failure report refresh trouble rather than silently switching. Keep the active index current for subsequent selections.

Node syntax and diff whitespace checks passed. No successful activation or browser workflow exercised; no live banks, schema, UI, writer, default or maintenance changes.

**Next — Sol 6.1 Medium:** add only an explicit JS-only private activation client/worker request alongside prepare_private_revision. Reuse buffer copying, cancellation, adapter setup, error names and transfer; call preparePrivateRevisionActivation directly, never accept candidates. Keep review transport unchanged. One disposable in-memory 0478 check: natural needs_review returns RevisionHeld and caller bytes remain attached/unchanged. No fake success, durable writer, UI, schemes, maintenance, new tests, broad checks or stash application. Update ledger, commit/push and hand back for locked publication integration.

### Private activation browser transport complete

ExtractionClient.preparePrivateRevisionActivation sends explicit prepare_private_revision_activation through the existing JS-only private-candidate copy/cancellation path. Worker dispatch calls the shared activation builder with existing SQL.js/MuPDF.js adapters and transfers any returned image via the existing result path. Error names remain intact. Review transport unchanged; no candidate-record input, writer, UI, scheme, maintenance or default wiring. Worker transport cache key refreshed.

One disposable in-memory browser 0478_m25_qp_12 run: initial append naturally needs_review; activation returned RevisionHeld (Replacement requires extraction review; previous content kept). Caller Uint8Array stayed attached at 2,564,096 bytes with identical SHA-256. Initial attempt encountered a stale cached worker and returned not implemented; cleared browser cache and repeated the same workflow successfully. Restarted local server and fetched the public original to temporary storage; no live bank opened or written. Syntax/whitespace checks passed. No new tests, success override or broad checks.

**Next — Astra 6.3 Medium:** implement locked publication integration following the preceding publication decision, using the owned private activation request and fresh checkActivatedRevision under the exclusive writer. Preserve original/baseline/sidecar checks, close/disk-hash recovery and same-bank pinned-view behavior. Natural needs_review must hold before writer creation; no fabricated succeeded, UI/default/maintenance wiring, scheme support, live banks or stash application. Keep review preflight distinct; bound verification to disposable storage. Update ledger, commit and push.

### Isolated locked JS revision publication

publishJsRevision in revision-preflight.js owns activation from a saved source. Only succeeded can reach the writer. It checks source, phase and digests, then under the bank lock and exclusive stream checks the repository original, sidecars and fresh baseline, runs checkActivatedRevision, stages the image and repeats external checks before close. Pre-close failure aborts. Review preflight remains a separate abort-only operation. No original copy, intake cleanup, UI/default, scheme or maintenance wiring.

Initial append and revision publication share confirmJsPublication: rehash after close even on rejection, treat a rejected close with unchanged baseline as failed, otherwise require the expected digest and clean sidecars or report PublicationUnknown. Unknown outcomes and verified saves with failed reload block further revision publication on that bank instance until reopen. A verified save stays saved even when reload warns.

Optional fifth argument visibleQuestion is a synchronous getter returning null or { bank, key, revision }. Digest-checked reload samples it immediately before swapping snapshots, verifies the stable saved key owns that historical revision and reads its detail; failure retains the old snapshot. No selection or SQLite display-pin changes. Future UI integration must supply the getter and preserve the preview if the refreshed index filters out the visible key (see publication decision above).

Disposable browser OPFS 0478_m25_qp_12: natural needs_review returned RevisionHeld, zero DB writer calls, DB and original SHA-256 unchanged. Disposable folder removed. Node syntax and whitespace checks passed. Successful revision save, close ambiguity, pinned reload and stale/cancellation branches not exercised. No fabricated success, live banks or new tests.

**Next — Sol 6.1 Medium:** verify the shared close helper through the existing initial JS append on one disposable OPFS bank. Use a real 0478 initial append (needs_review allowed for initial drafts only), verify saved digest, reload and historical question readability with the optional pin getter. No revision promotion, UI, defaults, schemes, maintenance, live banks, new tests or stash application. Fix concrete recovery regressions only, update ledger and return to Astra for the next extraction-readiness decision.

### Shared close and pinned reload — disposable verification

Real 0478_m25_qp_12 initial append through publishInitialJsAppend on one disposable OPFS bank returned saved, needs_review, reloaded=true, no warning and seven questions. On-disk SHA-256 matched verification.candidateSha256. A second digest-checked reload sampled the optional pin getter once for saved:1/revision 1; historical detail remained readable and byte-for-byte identical when JSON serialized. The disposable folder was removed and bank closed. No recovery regression found; no implementation change needed. This verifies initial draft publication and same-revision readability, not successful revision replacement, a superseded historical revision, ambiguous close or filter-driven preview behavior.

Browser helper attempts initially lost deferred result handles; retried with a retained page result. To exercise the actual non-exported prepareBank/reload implementation without changing repository exports or invoking the picker, loaded its source through a temporary in-browser module with only export and URL resolution adjustments. An initial blob-relative Wasm URL failed; corrected the helper URL and reloaded before the completed workflow. No live banks or production UI were used; no new tests, status promotion or broad checks.

**Next — Astra 6.3 Medium:** decide the next bounded extraction-readiness milestone from the outstanding question-paper evidence/notation gaps. JS intentionally always returns needs_review; initial append/close and activation hold paths are verified, but successful replacement remains unexercised. Do not relax succeeded-only activation to make the writer reachable. Prioritize shared engine fidelity progress over more debugger polish or repeated storage checks. Keep UI/defaults, schemes, maintenance and live banks disconnected; no stash application or merge. Record a concrete bounded implementation handoff, update ledger, commit and push.

### Owner pivot — extraction fidelity and manual correction diagnostics

Supersedes the publication/maintenance roadmap above: pause further revision publication and maintenance development. Owner will manually inspect difficult questions. Develop the colour-coded debugger and shared extractor together from those reports; fixes must generalise, not dispatch on paper/question identity. No SVG or general-purpose WYSIWYG editor. Avoid automated visual approval, broad parity and repeated architectural investigations.

Loopback JS debugger now has a development-only Extraction corrections panel for saved regions and raw PDF.js text runs, paths and images. Select multiple objects with source highlights, set classification, shared group names (different names express splitting), explicit owner and inclusion/exclusion, plus rationale. Reports retain source SHA-256, captured geometry/evidence, saved object/part IDs, revision/run provenance, capture limitations and action history. Corrections survive page navigation within the inspector, but drafts are session-only; verbose JSON can be copied or downloaded. No bank edits, automatic application, extraction status changes, geometry editing or publication wiring. Raw PDF.js IDs are capture-local and distinct from MuPDF engine evidence.

One in-memory 0478 saved-revision inspection (Q1/page 2): 55 saved regions, 242 raw text runs, 11 paths. Interaction smoke recorded two saved objects' classification/group/owner intent and a raw path exclusion; JSON retained hash, block IDs and raw bounds. These generated smoke intentions are not human error reports or algorithm expectations. Added explicit accessible control names after the interaction surfaced label lookup ambiguity. Browser download event was not observable through the integrated tool, so file delivery is not claimed verified; report contents were inspected directly. Initial helper attempts lost browser result handles; final workflow used retained page state. No live storage or visual parity checks. Syntax and whitespace checks passed.

Updated web UI usage and difficult-case register workflow. No new extraction error case or heuristic change is invented before owner supplies evidence. Next: manually review through the existing source debugger, record/export intended relationships, then trace each actual report into the shared engine and existing error category. Make the smallest generalisable correction with truthful component revisions; develop diagnostic controls further only as difficult cases require. Preserve stable IDs, history, protected content and succeeded-only activation. Publication and maintenance stay paused.

### JavaScript alpha Pages deployment preparation

Owner authorized making JavaScript the branch default and publishing Peep application code under AGPL-3.0-or-later. JS workflow is no longer loopback-gated. Settings developer mode (?developer=1) gates source debugger, correction controls, verbose exports and routing. Unsupported Python, maintenance, schemes and revision replacement remain explicit; no fallback or revision safeguard changes. Publication and maintenance development stay paused.

Pages workflow now triggers on migration/whiskers-js and uses Node 22/build_alpha.mjs, with no Python runtime packaging. Tracked JS/WASM/reference/font/licence assets and canonical schemas are copied into commit/content-addressed release directories; root redirect preserves query/hash. Exact Peep source and the checksum-pinned complete MuPDF 1.28.6 source archive accompany the alpha with prominent licence/source links. Root AGPL licence added with owner approval; third-party notices retained. Build/source checksums and deployment notes are recorded in alpha-build.json and schema/alpha-deployment.md. Owner handles any GitHub repository/environment settings; no GitHub CLI installation.

Local static build succeeded with the verified official MuPDF archive. Partial single disposable deployment smoke under /pages/releases/... without devImport: page/JS default loaded, developer checkbox enabled, real app created an OPFS bank, identified 0478_m25_qp_12 and review reported one ready file. Import/save/debugger acceptance on the packaged build was NOT completed. Owner explicitly stopped all further verification and requested immediate commit/push; no further smoke, parity or readiness checks. No live bank touched. Existing earlier writer checks are not a substitute for deployment acceptance.

Next: GitHub Actions deploys the branch alpha; owner performs manual acceptance/fidelity review. Investigate actual deployment failures only. Keep PR #53 draft, do not merge, and do not resume revision activation/maintenance/scheme work. Use reported correction diagnostics to drive generalisable extraction fixes and maintain the difficult-case register.

### Owner-authorized alpha 0.2 promotion and interactive re-extraction

Owner superseded the draft/no-merge deployment constraint: promote the JavaScript branch to main and launch **alpha 0.2**, not a stable release. Pages now targets main. JavaScript remains the sole active browser runtime; retired the Python browser-parity Actions workflow. Historical Python/reference implementation is retained, not loaded or deployed as a runtime.

Saved source controls expose Enable debugger (explicit developer-mode opt-in). Re-extract for review in the source material and Catalogue owns a JS client and builds a private revision candidate from verified original/bank snapshots. Identity and protected-history holds remain. It renders per-question private content and supports the same developer inspector/correction reports, including private embedded assets. Closing cancels extraction and releases private DB/asset URLs. No activation request, bank writer, automatic maintenance, scheme development or needs_review promotion is connected. Current needs_review results are useful for manual review without replacing saved content.

Owner's stop-verification instruction remains in effect: no additional smoke/parity/acceptance checks. Launch is for owner manual acceptance on Pages. Previous malformed-bank report remains unresolved; no bank repair or rewrite is attempted by these controls.

### Explicit manual replacement restored

Owner requested overwrite from the re-extraction preview, correcting the preview-only behavior. Re-extract now offers Replace saved extraction. Its owned preparation returns a one-use commit closure bound to the exact reviewed bytes, not caller-provided records and not a fresh extraction. Under the existing bank lock/exclusive stream it rechecks baseline, repository original and protections, validates needs_review or succeeded only for this explicit manual path, transactionally compare-and-sets pointers, records the reviewed candidate digest on the new run, checks integrity/history/pointers and uses existing close/disk-hash recovery and pinned reload. Automatic activation remains succeeded-only; no extraction or revision approval promotion occurs. Stable question IDs and prior revisions remain. Approved/manual/annotated/ambiguous/linked-scheme holds remain in force. Closing without replacement discards the draft. No extra automated checks per owner's instruction; manual alpha acceptance pending.
