# Extraction review and roadmap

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
```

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
- Port the mark-scheme pipeline and scheme alignment (capture rules already
  exist in `mark-scheme.js` and `scheme-*.js`), then extend review to schemes,
  syllabuses, examiner reports and thresholds, each with its own checks.
- Keep LaTeX canonical; PDF, HTML, MathML, SVG and OMML are output formats.
  Build substantial presentation features after extraction fidelity is approved.
- Where marks near text cannot be reconstructed from glyphs and vectors,
  evaluate a targeted math OCR fallback on a crop with context. Prefer non-AI
  approaches, keep the source region and recognition provenance, and send
  ambiguous results to review. Check accuracy, licence and static browser
  delivery before adopting an engine.

## AI-assisted documents

The proposed [AI document contract](../schema/ai-document/README.md) covers
external-AI interpretation now and a future API provider through the same
format. The JSON schema, prompt, example and staging SQL exist; validation
tooling, review UI and projection into the bank are future work.
