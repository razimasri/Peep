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

**Papers still failing in Hosted's import folder** (26 December 2026, from a sample of 74
failing papers from 2021 on, after `written_layout` 95):

- "No multiple-choice questions found.": 0544_s21_qp_11, 0544_s22_qp_13, 0544_s24_qp_11,
  0531_w25_qp_02, 0548_w25_qp_02. The cause is not known yet.
- A duplicate question number (UNIQUE constraint on `question`): 0985_w25_qp_12 and
  0546_s25_qp_12. Trace where the second question with that number comes from.
- "No written questions found.": 0516_s21_qp_02.
- 0445 and 0979 Paper 5 hold only their cover; the questions are on separate sheets. Nothing
  to fix.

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

**A scheme on the wrong paper** (25 December 2026, after the exam builder MVP). Peep does
not notice a scheme filed on another paper, and nobody can move or detach one. Wanted: a
specific warning when the cover's examination, total marks or question labels disagree
with the paper ("Reading" on a listening paper, 40 marks against 25), and **Move to the
right paper** and **Detach** beside the scheme, suggested by Peep and confirmed by a
person. Try it on a copy of the library. First cases, six IB Paper 2 schemes: Chinese B
HL and SL, Japanese B SL and Mandarin ab initio SL, May 2024; French B HL and SL,
November 2023.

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

**Decide per page, not per language** (25 December 2026, after the exam builder MVP). Of 288
Urdu files (Cambridge and IB), about 200 have the Urdu as pictures, mostly to 2021; about
17 have a font that does not name its letters, including most 2024–2025 reading papers;
about 4 are drawn as line shapes; 66 read normally once put in reading order. So no "Urdu
means OCR" rule: use stored text where it is good; where a page is mostly pictures or the
text has many gaps, keep the paper, show the page as printed, label it "text not readable
yet" and list it for OCR, never as a success with garbled text; reject only damaged files.
Try an OCR reader on a few Nastaliq pages before choosing one. Separate fault: in Urdu A
Literature Paper 2, May 2024, a ligature gives only its last letters; the earlier ones are
ActualText on a blank glyph mapped to U+FFFD, so that glyph must not be dropped. Word
spacing and overlapping letters are wrong too, and digits are mapped to tabs.

**Also waiting for text recognition** (26 December 2026):

- **Covers that are a picture.** About 49 question papers of November 2025 (0408, 0475, 0511,
  0680, 8291, 9093 and others) have no text on the cover, so intake cannot identify them;
  their other pages do have text. Reading the cover alone would be enough. The read identity
  must still agree with the file name before the paper is imported.
- **Papers that are pictures of text.** 19 of 74 sampled failing papers: 8686, 9676 and 9686
  Papers 2 to 4, and 0518 Paper 2. They now fail with that reason; the rule above applies.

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

Open: 9231 formulas as structured maths (plan of 22 Dec 2026, updated the
same day). On main 9231 maths mostly reads as tiny loose blocks because display
rows are split or rejected. Steps, each mergeable:

1. Maths glyph identity: done (`glyphs` 15). MathMagic fonts (MM*) read by
   font name (unicode-defaults.js); a font that draws one character with
   several glyphs (the merged "AllAndNone" font of w24/s25) has every glyph
   checked against reviewed outlines, which carry the same readings
   (glyph-outlines.js, 53 shapes). The rendered sheets were compared by
   Claude; the owner still confirms the entries (sheet or debugger assigner).
2. Maths rows from glyph runs before blocks: done (`written_layout` 38) for
   scripts on their own lines, prose and part labels around a formula, lines
   holding two rows and several formulas per row; rows with unread ink beside
   them are refused. Pieces set around others ("( )" around the "x" of
   y = f(x), Pₙ(x)) are still refused; they move to step 3.
3. Structure tokens: done for MathMagic and MathType papers (`written_layout`
   40 and 41, awaiting review): rows across pieces set inside one another
   (y = f(x), Pₙ(x)), small fractions and fraction parts from runs, drawn |x|,
   ∑ with limits, drawn vector arrows, drawn radicals (√ before the glyphs
   radicals.js marks, a radicand's scripts included), ∫ with limits (small
   fractions and radicals in limits, the integrand ending in its
   differential). Older NewMath papers (9231 2013–18) draw their small
   fractions without a bar the page evidence shows, so their limits stay
   unread.
4. Displays without "=": relations done (`written_layout` 44, awaiting
   review): ⩽ ⩾ ≤ ≥ < > ≠ ≈ ≡ anchor formulas, inside prose lines too on
   maths evidence; a fraction alone in a sentence (9702 s25 P22 ratios) is a
   formula when its parts carry maths evidence. A small raised ring after a
   number is ° (x-font "0◦ < α < 90◦", `written_layout` 46), and bold letters
   are `\mathbf` in formulas and matrix powers (\mathbf{A}^{2},
   `written_notation` 29), awaiting review. Open: rows whose scripts or
   Greek letters are separate unread pieces (tan³2θ, 9709 w24 P32 Q7(b), PDF
   page 9), prose rows whose formula starts with a function name (9709 w11
   P32 Q6(ii) "cos 2θ + 3 sin 2θ = 2"), a lone bold letter in prose (the
   matrix B; compound labels are bold too), matrices and column vectors.

Decisions taken (owner delegated, 22 Dec 2026): maths inside a sentence is one
text block with formula spans; function names are upright (`\sin`,
`\operatorname{sech}`), as the MCQ route writes them; steps 2–4 apply only next
to maths evidence (a maths-font glyph, a script or a decoded symbol); 9709 is
read only for verification, from the archive, without a library.

Held branch `whiskers-maths-out-of-figures` (d1bf81a, worktree removed): fraction
bars and drawn radicals of running maths stop being figures but are left unread
(9231 figures 3 → 0 on s25_qp_24), so do not merge it alone. Its `radicals.js`
change predates the radical rewrite on main (multi-line radicands,
joinExpression) and must be re-derived there in step 3; `fractionBars`
(written-artwork.js) follows step 4 as the fallback for bars no display read.
Number its versions when it is merged.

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
