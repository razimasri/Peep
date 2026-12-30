# Extraction review and roadmap

Choose one [Whiskers thread](../roadmap/extraction.md) or
[native review thread](../roadmap/native.md). This file owns the review
workflow and technical notes, not a separate work queue.

Peep's priority is faithful, deterministic capture of examination content.
Source PDFs are the evidence. The question bank stores extracted semantics
linked to source geometry. The debugger shows what Whiskers captured at the
printed positions. Presentation lays out stored content independently.
[Presentation architecture](../schema/presentation.md)

Whiskers lives in `webui/whiskers/`; its contract is
[extraction versioning](../schema/extraction-versioning.md).

## Debugging and improvement cycle

Before changing a rule, read the [extraction error register](extraction-errors.md)
for the affected categories and trace earlier fixes.

1. **Choose a paper.** Start with contemporary papers. Use the local register to
   skip papers already reviewed; pick from the remaining candidates of the
   target component and stay with that paper until the reviewer approves it.
2. **Import and inspect.** Import it into a disposable library in developer
   mode (`?developer=1`, the default in the alpha). Open a question's debugger
   to compare the original PDF, the saved regions, the run diagnostics and the
   rendered question. Use the correction controls to record intended
   relationships (classification, grouping, ownership, LaTeX) and export the
   correction report.
3. **Classify each issue** as identification, layout, notation, typography,
   artwork or presentation. Check the original PDF and the stored records, not
   only the overlay: a correct-looking overlay can hide missing or duplicated
   content.
4. **Gather evidence.** When the failure suggests a wider rule, look for the
   same pattern in other local papers. Inspect glyph origins, font metrics,
   baselines, boxes, paths, structure and relationships, and record the
   evidence that justifies the change.
5. **Fix the shared rule** in the owning module (see the component table in
   the versioning contract). Prefer relationships relative to font size,
   spacing or page scale over fixed coordinates. Keep printed values and
   wording, including deliberately wrong distractors. Do not add
   paper-specific rules; meet the register's
   [generalisation standard](extraction-errors.md#generalisation-standard). Bump the affected component in
   `webui/whiskers/versions.js` and record the case in the error register.
6. **Re-extract** the paper with **Re-extract** or let Whiskers
   maintenance pick up the bumped component, then recheck the paper and the
   earlier cases in the same category.
7. **Approve.** Only explicit human approval marks a paper approved. Record the
   reviewed component versions, reviewer and date. A paper with a newly found
   issue or regression returns to review, keeping its history.

Routine import is deterministic. AI may help investigate and design rules;
OCR and machine vision are future work.

## Command line

The Node CLI runs the same engine without the browser:

```powershell
node tools/whiskers.mjs inspect SOURCE.pdf       # identity and routing
node tools/whiskers.mjs reconstruct SOURCE.pdf   # partial semantic model (JSON)
node tools/whiskers.mjs extract SOURCE.pdf       # validated API v1 snapshot (JSON)
node tools/whiskers.mjs font-profiles SOURCE.pdf [--shortcut] # profile counts (JSON)
```

The [font report](unicode-reports.md#encoding-profiles-same-15-papers-report-only)
observes MuPDF evidence checks and separately surveys skipped dominant-font
slots. It releases each page after reading it. Use `--shortcut` to compare
repeat identification work. Neither mode opens a bank or changes imports.

## Local register

Keep the live register at `generated/extraction-review/register.md`. Record each
paper's identifier and source SHA-256, component, session, component versions,
reported issues, fixes and approval status (`in review` or `approved`). Source
files, libraries and debugger exports stay in ignored local paths; commit code
and technical documentation only.

## Roadmap

- Cover contemporary MCQ, theory and alternative-to-practical components first,
  then practical papers. Treat identification and extraction fidelity as
  separate checks.
- Then work backwards through sessions. Compare filename and cover
  designations, numbering, structure, typography, layout, notation, tables,
  diagrams and PDF construction; examine sessions around 2016 on both sides of
  each change before adding a separate format handler.
- Mark-scheme capture, storage and proposed links exist. Continue
  [alignment and scoring review](../roadmap/extraction.md#e3-mark-schemes);
  [supporting documents](../roadmap/materials.md) have separate evidence
  and review requirements.
- Keep LaTeX canonical; PDF, HTML, MathML, SVG and OMML are output formats.
  Build substantial presentation features after extraction fidelity is approved.
- [Double-entry maths and chemistry](#double-entry-maths-and-chemistry):
  compare independent PDF and image readings of the same region, including
  cases where the PDF reading looks complete.
- [Source texts and line references](../schema/README.md#source-texts-and-line-references):
  capture shared passages and inserts before joining paragraphs. Preserve
  printed line numbers (often 5, 10, 15, …) so a student can still locate
  “lines 12–16” after reflow.

### Double-entry maths and chemistry

Planned, not yet enabled. The second reader checks the printed notation, not
whether the equation is true. Preserve deliberately wrong distractors.

1. **Locate the object before deriving reading-order text.** Keep positioned
   glyphs, paths and images. Propose inline and display regions using layout
   evidence such as baseline shifts, stacked marks and operator spacing, not
   just successful formula matches. Include an image-based region search for
   scans and missed displays. Keep page coordinates, neighbouring context and
   the proposed question/part separate from the transcription.
2. **Read twice, independently.** Whiskers reads glyphs and vectors. A vision
   recogniser gets a rendered crop with padding, never Whiskers’ transcription.
   Request LaTeX, including mhchem for reactions and quantities. Start with
   local, opt-in comparison only; assess licence, browser delivery, memory and
   latency before selecting a model. No external upload by default.
3. **Compare structure, not spelling.** Match the same source extent first.
   Ignore harmless spacing and equivalent grouping such as `v_2` and `v_{2}`.
   Compare fraction boundaries, brackets, scripts, limits, signs, values,
   units, charges, states and arrow direction. Never simplify, solve or
   rebalance. A clipped crop, parse failure or missing reading is unverified,
   not agreement.
4. **Keep the evidence and review differences.** Stage both readings against
   the source hash, page, region and crop settings, with reader/model versions
   and comparison version. Show the crop and both renderings in the debugger;
   highlight differences and let the reviewer select or correct a reading.
   Agreement is a confidence signal, not approval. Keep alternatives separate
   from published content and use the existing revision and correction guards.
5. **Evaluate before activation.** Begin with the [fragmented displays](extraction-errors.md#displayed-notation-fragmented-by-line-breaks)
   and nearby tables and answer lines. On a reviewed sample, measure missed
   regions, incorrect agreements, errors caught, review volume and cost per
   page. Inspect some agreements as well as disagreements. Keep comparison
   advisory until those results justify a publication policy.

## AI-assisted documents

The proposed [AI document contract](../schema/ai-document/README.md) covers
external-AI interpretation now and a future API provider through the same
format. Validation and reviewed syllabus projection exist. See
[C3](../roadmap/discovery.md#c3-ai-document-review) for the next profile.
