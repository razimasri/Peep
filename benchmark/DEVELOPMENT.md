# Extraction review and roadmap

> **Python-era document.** Peep's only engine is now Whiskers in `webui/whiskers/` (registry: `webui/whiskers/versions.js`). Python file names and workflows below refer to the `python-final` tag. Where this conflicts with [AGENTS.md](../AGENTS.md) or the JS code, those win.

Peep's current priority is faithful, deterministic capture of examination
content. Source PDFs provide the evidence. The question bank stores the
extracted semantics and links them to source geometry. The debugger shows
what the importer captured at the printed positions. Presentation consumers
lay out the stored content independently. [Presentation architecture](../schema/presentation.md)

## Paper review cycle

Before changing a rule, follow the [extraction error register](extraction-errors.md).
It connects error categories to prior questions and executable checks.
Keep those checks even when the original paper is still in review. They
supplement the approved corpus and the local paper register below.

1. Start with contemporary papers. Choose a target component and use the local
   register to exclude papers already tested. Randomly select from the
   remaining candidates in that component and record the eligible set and
   selection. Within a selected paper, stay with it until the reviewer approves.
2. Route the paper into a fresh local snapshot. Generate the debugger overlay
   and the stored-question review. Give the reviewer the local links.
3. Record each reported issue as an extraction, classification, semantic
   reconstruction, or diagnostic rendering failure. Check the original PDF,
   the stored records, and the overlay to locate the failure. A correct-looking
   overlay alone can conceal missing or duplicated stored content.
4. Search local examples of the same pattern when the failure suggests a wider
   rule. Inspect glyph origins, font metrics, baselines, bounding boxes, paths,
   PDF structure, and relationships between items. Record the evidence that
   justifies the change.
5. Improve the shared rule and add a synthetic regression test. Prefer
   relationships relative to font size, spacing, or document scale where
   practical. Keep printed values and wording, including deliberately
   incorrect distractors. Use AI to investigate and test the rules. Routine
   import uses deterministic algorithms. OCR and machine vision are future work.
6. Reprocess the current paper and the approved regression corpus. Check
   stored content, section and choice counts, marks, labels, and math spans
   where relevant. Compare diagnostic geometry and output for rendering
   changes. Record expected differences and investigate unexpected ones.
7. Return the latest overlay for inspection. Only explicit human approval
   changes the status to approved and opens the next selection. Record the
   reviewed revision and output, reviewer, and approval date. Approved papers
   remain in the regression corpus. Approval applies to the reviewed snapshot.
   Human inspection can miss issues, and shared algorithm changes can affect
   earlier papers. Return any earlier paper with a newly found issue or
   regression to review, retain its approval history, and rerun it after the fix.

## Local register

Keep the live register at `generated/extraction-review/register.md`. Record each
paper's local identifier and source SHA-256, component, session, import profile,
code revision, review links, reported issues, fix and regression references,
and approval status. Use the states `in review` and `approved` for tested papers.
A paper can be rerun as a regression candidate while its review status is
still pending. Source files, snapshots, extracted content, and diagnostic
artifacts stay in ignored local paths. Commit reusable code, synthetic fixtures,
and technical documentation.

## Progression

- Exercise contemporary MCQ, theory, and alternative-to-practical components
  first. Include practical papers and other contemporary components as
  separate coverage targets. Treat profile recognition and extraction
  fidelity as independent checks.
- Progress backwards through sessions when contemporary coverage is accepted.
  Compare filename and printed cover designations, question numbering,
  document structure, typography, layout, mathematical notation, tables,
  diagrams, and PDF construction. Examine sessions around 2016 on both sides
  of each observed change. Record the actual transition for each component
  before introducing a separate format handler.
- Extend the same human review cycle to mark schemes, syllabuses, examiner
  reports, grade thresholds, and other documents after question-paper
  extraction reaches satisfactory fidelity. Give each document type its own
  semantic checks and diagnostic views.
- Keep LaTeX canonical. PDF, HTML, MathML, SVG, and OMML serve output or
  derivation roles. Develop substantial presentation features after the
  extraction review reaches human-approved fidelity.
- When mathematical marks near text remain difficult to reconstruct from PDF
  glyphs and vector geometry, investigate a targeted math OCR fallback. Rasterize
  a crop large enough to include the complete expression and its surrounding
  context, and compare the result against the original positioned evidence.
  Evaluate non-AI approaches first; distinguish them from model-based math OCR.
  Preserve the source region and recognition provenance, and send ambiguous or
  conflicting results to review rather than silently replacing source evidence.
  Assess accuracy, dependencies and browser/Wasm compatibility before adopting
  an engine, and exercise difficult cases with focused regressions.

## Reprocessing

From the repository root with the project virtual environment:

```powershell
.\.venv\Scripts\python.exe -B -m unittest discover -s tests
.\.venv\Scripts\python.exe -B benchmark/import_paper.py extract $source --database $db --library $library
.\.venv\Scripts\python.exe -B benchmark/render_sqlite_review.py $db --library $library --review $review
```

Select local paths for the source, database, library, and review folders.
Use a fresh database path for each run so review snapshots remain comparable.

## Versioning and maintenance status

Independent extraction component versioning is operational for deterministic
MCQ, written and MCQ mark-scheme imports, including the loopback folder tool.
All components begin at revision 1. Meaningful behaviour changes require bumps
in `importers/extraction_versions.py`; refactoring alone does not. New stages
must register dependencies and persist provenance. Preserve snapshots during
all database operations; existing unversioned records remain unknown.
See [architecture, dependencies and limitations](../schema/extraction-versioning.md).
The browser runs the canonical Python code in a Pyodide worker and contains no separate extraction heuristics.

Whiskers automatic maintenance is operational in the Web UI for writable
libraries. It runs document jobs through the canonical kernel and library writer,
retains old revisions, preserves stable question IDs and pins the current viewer.
Failed or protected replacements remain available for review; failures do not
repeat for unchanged inputs/component targets. See the architecture contract for
limits and the durable checkpoint format.

## Browser integration status

The browser Question bank runs the canonical Python importers in a reusable Web
Worker, publishes API v1 results and provenance into the library folder, and supports
cancellation by worker termination. Native/browser synthetic parity covers text/Unicode, math, table
cells, source geometry, vectors, raster assets, MCQ answers and component versions.
The build generates Python sources and pins runtime assets; Pages deploys them.
See [the browser architecture](../schema/browser-extraction.md).

Future work includes expanding embedded-font and rendering coverage, aligning
dependency versions where practical, and measuring large-library publication cost.
Maintenance runs while the library tab is open; native command-line tools do not
launch a resident maintenance worker.

## AI-assisted documents and syllabus storage

The proposed [AI document contract](../schema/ai-document/README.md) supports
external-AI interpretation now and a future API provider through the same format.
Schema design prioritises local 0654 2028–2029, with historical editions and
0500/0478/0580 comparisons. JSON schema, prompt, synthetic example and draft
validation tooling exist. Database staging SQL is a tested proposal, not a live
migration or importer. Source-manifest export, review UI, normalized rich syllabus
storage and transactional projection remain future work. Any document can use
the generic profile; a dedicated syllabus PDF parser is not a prerequisite.

## Alpha test workspace

The Questions workspace opens a SQLite library. Import review identifies local PDFs and queues the selected papers.
Activity shows per-paper states, diagnostics and downloadable JSON. Desktop and web adapters
share `importers/kernel.py`; routing is automatic with an optional path override.
MCQ and written pathways run in both modes. Fixed-registry coverage is informative,
not an alpha gate. Unknown syllabus editions retain unverified provenance.
Classification revision 2 records this broader routing behaviour. Native/browser
parity now includes written papers outside the registry and multi-paper UI runs.
