# Whiskers extraction

[Thread index and model choices](../ROADMAP.md#3-whiskers-extraction) ·
[Review workflow](../benchmark/DEVELOPMENT.md) · [Error register](../benchmark/extraction-errors.md) ·
[Versioning and revision safety](../schema/extraction-versioning.md)

Work from real evidence for one failure category. Separate identification,
source evidence, reconstruction, storage and rendering. Prefer current MCQ,
theory and alternative-to-practical coverage, then practical and earlier
layouts. Compare both sides of a suspected layout change, including around
2016 where relevant. A date or paper code is not a production rule. Keep
the [component registry](../webui/whiskers/versions.js) authoritative.

## E1: Cambridge papers

> Read AGENTS.md and E1 in roadmap/extraction.md. Pick one evidenced Cambridge
> boundary or mark-allocation failure, trace the first incorrect stage and
> implement a general correction if supported. Account for optional questions,
> section totals and alternative branches. Report affected components, directly
> checked cases and missing evidence. Leave OCR and native drawing to other threads.

Start with the [review log](../benchmark/ib-development.md), which also
records Cambridge findings, and [written layout](../webui/whiskers/written-layout.js).
Examples to check for continued relevance: EITHER/OR inside a question,
nested labels, and a total below the usual page boundary. Never force the
sum to match the cover. For an absent text layer, hand off to E4.

## E2: IB papers

> Read AGENTS.md and E2 in roadmap/extraction.md. Compare the latest IB
> development log with the current board adapter. Choose one unresolved
> reference, language or booklet layout. Fix only the evidenced board-specific
> gap, or explain why it belongs in the shared layer. State whether any
> Cambridge output would change. Do not start another board or subject rollout.

[IB stages](../schema/ib-groundwork.md#stages) are history as well as plans;
consult [later sessions](../benchmark/ib-development.md) and the
[board implementation](../webui/whiskers/boards/ib/). Preserve printed versus
filename-only variant evidence. MCQ, written papers, several scheme readers and
some material intake exist. Hand audio to M2 and subject-guide mapping to C4.
Keep genuinely shared semantic reconstruction in Whiskers.

Open: footnotes are read as markers but not linked to their references.
A parked design (Dec 2026, unmerged) stored each as a `content_note` row
(note block, marker, referenced block and character range, NULL when not
found) so readers ignoring the table still show the note text. Redesign it
against the current marker reading in `boards/ib/written.js` before any
schema change.

## E3: Mark schemes

> Read AGENTS.md and E3 in roadmap/extraction.md. Select one real mismatch
> between a captured answer group and a question part. Trace capture, variant
> scope, proposed link and review state separately. Correct the earliest
> supported cause. Demonstrate why a neighbouring part cannot inherit the
> wrong marks; retain unresolved associations rather than guessing.

[Scheme reader and limits](../schema/mark-schemes.md#known-limits-and-next-steps) ·
[linking](../webui/whiskers/scheme-links.js). Separate answer keys, written
points and level descriptors. A linked row is not an executable scoring rule.
Handle grouped allocations, alternatives, caps and dependencies only on
independent evidence. Preserve reviewed links and holds across re-extraction;
a scheme awaiting its paper stays in intake without failure. Older benchmark
sessions are examples, not commands for the retired engine.

## E4: Scans and independent readings

> Read AGENTS.md and E4 in roadmap/extraction.md. Triage one known missing-text
> case: scanned page, outlined text, unmapped glyph or ordinary layout error?
> Specify the evidence and smallest opt-in recovery step. Define how reviewers
> can compare the draft with the original. Do not send files to an external
> service or silently substitute a reading.

Possible starting evidence: older 8281 papers flagged in the development log.
Preserve page coordinates, crop, source hash, method and version. Treat
low-confidence or missing evidence as unresolved. For independent maths or
chemistry readings follow [double entry](../benchmark/DEVELOPMENT.md#double-entry-maths-and-chemistry);
agreement is not approval. C3 owns draft validation, not this diagnosis.
Open: mupdf-wasm logs a "JPX numcomps" warning on some JPEG 2000 images;
cause and effect on captured figures are unknown.

## E5: Formula fidelity

> Read AGENTS.md and E5 in roadmap/extraction.md. For the owner's formula
> work, isolate one silent misreading where an embedded glyph became a
> plausible but wrong character. Identify the glyph evidence and competing
> contexts; propose a general correction before changing structure. Do not
> solve or normalise the printed question. Stop after glyph identity.

Use [native step 9](../schema/native-formats.md#11-staged-plan) and
[glyph identity](../webui/whiskers/glyph-identity.js). Separate barcodes from
mathematical symbols and respect library assignments. The later sequence is
formula rows, structural fractions/radicals/absolute values/limits, then
displays without an equals sign. Preserve LaTeX and chemistry semantics;
rendered output is not the source of truth.

Open: 9231 formulas as structured maths (plan of 22 Dec 2026, awaiting owner
decisions). On main 9231 maths mostly reads as tiny loose blocks (e.g.
s22_qp_13: 5 formulas, 148 blocks of ≤3 characters) because MathType glyphs are
unidentified and display rows are split or rejected. Steps, each mergeable:
1. MathType glyph identity; 2. maths rows from glyph runs before blocks;
3. structure tokens (fraction, radical, |x|, ∑/∫ with limits); 4. displays
without "=". Owner questions: how to confirm the 53 MathType glyph readings
(rendering sheet or debugger assigner); maths in a sentence as one block with
formula spans; upright function names (`\sin`, `\operatorname{sech}`); 9709
evidence read-only from the archive or added first; gate steps 2–4 on maths
evidence or apply to all written papers.

Held branch `whiskers-maths-out-of-figures` (d1bf81a): fraction bars and drawn
radicals of running maths are no longer figures (9231 figures 4/9/6/3 → 0/1/0/0)
but are left unread, and s24_qp_23 loses `-y=x`. Never merge it alone: fold its
`radicals.js` change into step 3, and merge `fractionBars` after step 4, rebased
(`page_text` 13, `written_artwork` 17), as the fallback for bars no display
consumed.

## E6: Distributor watermarks

> Read AGENTS.md and E6 in roadmap/extraction.md. Take the next unfinished
> step below. Remove distributor watermarks from the PDF itself for the two
> constructions recorded here, and prove each cleaned page differs from the
> original only where the watermark painted. Report checked cases, any
> identity or provenance change and any watermark built another way.

**Owner decisions, 22 Dec 2026:** remove distributor watermarks from the PDF,
not just hide them; Cambridge adds none of its own. Clean each file in
`import/` before it is checked or extracted, then publish the cleaned file to
the repository in place of the download. Maintenance also cleans files already
in the repository, then re-extracts them.

1. **Cleaner:** detect both constructions and write a cleaned PDF; check on
   copies only, rendering each page before and after.
2. **Intake:** clean in `import/` before checking and extraction, in the
   browser and in Hosted's importer.
3. **Maintenance:** clean repository files, update their hash and provenance,
   then re-extract.

- **Acrobat watermark** (XtremePapers, 0625_s10_ms_11, page 1): every piece is
  wrapped in `/Artifact <</Subtype /Watermark>>` marked content: edge strips,
  corner pieces, a banner image in the top-right corner and a rotated
  "www.XtremePapers.com". Remove the marked sequences.
- **PapaCambridge overlay** (0654_m26_qp_12, every page, unmarked): one form
  object painted about 20 times at 30° and 5.5% opacity across the page, a
  footer band below Cambridge's footer, and invisible text with a download
  notice and trace ID. Remove all three. Extracted as-is, the overlay is in 104
  of 105 figures; question text is clean.

The vendored MuPDF can rewrite page streams and save (`writeStream`,
`saveToBuffer`) but has no content filter, so removal needs a small
content-stream tokenizer. Files are keyed by SHA-256 (`local_file`): record
the cleaning method, version and downloaded hash through a deliberate schema
change. With the download gone a wrong removal cannot be undone, so leave a
file uncleaned whenever the before/after check fails. Must not change:
Cambridge's headers, footers, copyright lines, logos and barcodes, or
invisible OCR text over scanned pages.
