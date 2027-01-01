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

**Larger exams first (owner, 27 December 2026).** At this stage of development,
choose what to work on by how many candidates sit the exam: see
[the roadmap](../ROADMAP.md#larger-exams-first).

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

**Chinese First Language papers count every question twice** (29 December 2026). 0509
Paper 1 (seen in s25 11–13 and s24 12–13) prints the whole paper in Traditional
characters, then again in Simplified under "QUESTIONS IN SIMPLIFIED CHARACTERS". The
three questions are found, but the parts of both copies are joined: s25 Paper 11 reads
23, 25 and 72 marks, 120 for a printed total of 60. Read one copy as the question and
keep the other as its second script, or leave it out and say so; do not add their marks.
The five papers stay held, with their older reading of one question, until this is
fixed. 0262 Paper 1 (s21, s24, s25) also reads 74 marks for a printed 60: cause not
looked at, perhaps another one.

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
person. Try it on a copy of the library. The first cases, IB Paper 2 schemes on the other
skill's paper, are detached by Peep itself (`webui/misfiled.js`).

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

**Equations printed as pictures go to the maths picture reader** (the owner, 27 December
2026). The IB Mathematics HL Paper 1 TZ2 mark scheme of May 2010 prints its words as text
and the signs of its equations as small pictures: 111 places read "[not read here: … drawn
marks]". The reader of the maths second opinion (Pix2Text MFR 1.5) read eight of eight
trial equations right from the page picture, in 3 to 22 seconds each; given a sentence it
spells the words letter by letter, so it must get the equation alone. Its model files are
on Hosted since 27 December. Not yet counted: how many other schemes of those years do this.

**See the picture reader work on Hosted first.** The model files were copied by hand into
`webui/vendor/models/pix2text-mfr-1.5/` of the Hosted checkout (git-ignored; delete the folder
to turn the reader off). The reader was tried from the terminal only: it has never been seen
giving a second reading inside Hosted, and the Hosted log of 27 December has no line from it.
Since 2 January 2027 it reads beside updates and imports. Check, once that is on Hosted: that it loads
the model, that a question paper gets a second reading, and that a failure to load is
reported and not silent. Until then the copied files prove nothing.

**Mark schemes to the picture reader** (the owner, 27 December 2026; after the question-paper
maths is done, that is after the threads "Maths extraction round 11 gaps" and "Fractions
lost in MCQ tables"). Connect mark schemes to the maths second opinion, which reads
question papers only: where the scheme reader says "not read here", read that equation from
the page picture and show it in its place, marked as unchecked, as a question does. The
stored reading is never replaced. Give the reader the equation alone, never its sentence.
First case: the May 2010 scheme above.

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

**Shared glyph recognition moved to [E8](#e8-glyph-identity-and-the-order-of-reading).**
The 27 December proposal to check every font in a separate pass was an option,
not a decision. E5 consumes the resolved reading. **Drawn Δ, σ, π and ⦵
already have a reader** (glyphs 38–39). At glyphs 47, 9701 w23 P11 and P13
both yielded the same 24 drawn signs in decoded lines on pp4, 5 and 10.
P13 is not an independent font-based control for those signs. See the
[error register](../benchmark/extraction-errors.md) under “Δ, σ, π and ⦵ drawn as curves”
and [shape catalogue](../webui/whiskers/glyph-outlines.js). Owner confirmation
of the shapes remains open. Trace matching and placement before adding rules.

Bold is a separate style question for E8 (owner, 28 December 2026: not a maths fault).
Merged fonts can lose per-letter weight and slant. **Worktree, glyphs 47:** restored the
[203 verified weights](../benchmark/extraction-errors.md#lost-bold-in-merged-font-html-typography--0478_m25_qp_22-q9)
by exact drawing, including the two different As in 0478 m25 P22 Q9.
Verified in glyphs and projected typography: bold upright **A**, **P**, **D**
in 9231 s25 P24 p12 and the italic *A* of relative atomic mass in 0654 s25
P42 p19. Ink area alone did not separate bold P from regular. Keep unknown
weights unknown and verify whole-paper layout before wider rollout: weight
also guides the reading of question numbers and part labels.

**Raised and lowered figures still left as Unicode characters** (owner, 28 December
2026: these should not be; use them as test cases in the maths consolidation). The
owner's rule is that a raised or lowered figure is never a Unicode character in text,
always a formula. The last-resort rule (`plainScripts`, mcq_notation 55,
written_notation 86) took 94 sample papers from 587 such figures to 152. What is left,
by kind, with an example each:

- Electron configurations: "1s²2s²2p⁶", "[Ar] 4s²", "s²p³".
- Concentrations in brackets: "rate = k[CH₃CH₂CBr(CH₃)₂]", "k[NO₂]²", "[F₂]".
- Scripts that broke off their base: "Br ⁻", "²⁻ (aq)", "m⁻)".
- Table cells: "v₁", "v₂" (the rule runs on text blocks only).
- "PDP⁻¹" (9231 s25 P24, bold matrices) and "sin³x".

A fix is done when none of these kinds is left in the sample papers and footnote marks
("beacon¹", 0475 s23 P12) still stay text.

**Left over from the graph reader (27 December 2026).**

- *Text in the PDF that never prints.* 9708 w22 Paper 11, page 10, option C holds
  an extra "AD₂" at (193, 502) that no rendering shows; why it is hidden is not
  known. The graph is otherwise read, but stays partial because of that label.
  Ignoring unprinted text would change how every paper's text is read, so it
  needs its own check.
- *Uneven scales.* 0580 w25 Paper 33, page 5: a bar chart numbered 0 to 100 in
  tens, then 125, 150, 175 and 200, all evenly spaced. The chart format holds
  only even and logarithmic scales, so the printed picture is kept. Redrawing it
  needs a scale that keeps the unevenness, which may be the point of the question.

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

## E7: Regression checking and maintainability

> Read AGENTS.md and E7 in roadmap/extraction.md. Take the next unfinished
> step below and nothing after it. Commit no PDFs, outputs, baselines or
> fixtures, and keep every report short enough to be read whole. Report what
> ran, on how many papers, what changed and what was not checked.

**28 Dec 2026:** [Local runner](../tools/regression.mjs) implemented.
At d12d1cf, two fresh reads of the same 200-paper sample from the approved
24 December backup (5,623 question papers) produced identical hashes:
185 read, 15 consistently unread, none incomplete or timed out. This checks
repeatability, not correctness. Each engine move still needs a comparison.

**Why.** Whiskers is a deterministic reader of badly made PDFs. A static scan
of main on 27 December 2026 (about 290 JavaScript files and 92,000 lines
without vendored code) found the architecture sound and the largest readers
hard to change safely. About 60 functions are longer than 200 lines, and as
many have a cyclomatic complexity above 60: `displayRows` (1,139 lines),
`chartSeries` (1,157), `readChart` (1,094), the kernel's `reconstruct` (892),
the written layout's `page` (565). Each is an ordered cascade of rules in one
scope, so a fix for one paper can silently change another. The register has
[no automated check](../benchmark/extraction-errors.md#checking-a-change), and
regression checks run by an agent used up a session's quota after about two
changes.

**The testing rule.** [AGENTS.md](../AGENTS.md) and the Copilot instructions
allow agents to maintain this runner and start only bounded smoke checks.
Only the owner runs larger sets, inspects differences or accepts changes.

**Local use (Node 22.7+).** Keep the list outside Git, one JSON object per line
with `path` relative to the list or absolute. Use trusted, deduplicated local
originals, not a bank or import queue. Set `blind: true` for held-out papers.
Supply `board`, `subject`, `type`, `year` and `fitted` where filenames or the
register don't say. No PDF is opened to choose the sample. The deterministic
selection spreads up to 200 papers across board/type, subject and five-year
bands, reserving room for fitted cases and 0460_s18_qp_23 when present.
Night-round lists, complete fitted coverage and affected-set selection remain
to be established. Use the same list across comparisons.

- First: `node tools/regression.mjs LIST.jsonl --repeat`. Two fresh processes
  per paper at HEAD, without cached results. Then compare committed HEAD to
  its merge base with origin/main by omitting `--repeat`, or use `--base COMMIT`.
  Uncommitted edits are **not** compared. Use only trusted commits.
- Smoke: two workers by default (one with `--workers 1`), 64 MiB per PDF,
  90 seconds per worker request, ten minutes of processing overall. Oversize,
  missing, crashed, timed-out and unstarted papers are incomplete, not passes.
  Exit 2 means incomplete or none readable, 1 changed, 0 unchanged. Check
  unread counts too: unchanged failures are not successful extractions.
- Scopes: `--scope` also judges each paper by the
  [declared scopes](../schema/extraction-versioning.md#update-scopes) of the versions
  between base and HEAD, on facts from the base's output. Exit 3: a paper outside
  them changed, so a scope is wrong. `node tools/update-preview.mjs BACKUP.sqlite
  --base COMMIT --list OUT.jsonl --originals DIR` writes a list marked inside or
  outside; half of the sample is then taken from outside. Component versions and
  run facts are not output, so a bump alone changes no hash.
- Looks: `--looks` reports how often each function looks at something for each
  point and character a paper prints, at base and HEAD. Run it for a new or
  changed reader, on a list with heavy drawings in it. V8 does the counting, so
  a reader needs no counter of its own. Over 10 million looks on one paper, with
  200 or more for each printed piece or twice the base, is marked `STANDS OUT`:
  usually a search that compares everything with everything (ask `near.js`). A
  reading still going after 45 seconds (90 with `--full`) is counted up to there
  and listed as stopped. It is a report: a mark changes no exit code and nothing
  in the reading. Blind papers are left out.
- Owner: `--full` processes the supplied list without smoke sampling, size or
  batch-time caps (up to eight workers). `--merge` compares HEAD with both
  parents. `--diff PATH` reruns one non-blind entry and prints up to 30 differences.
  These are local checks, not a Hosted scheduler or evidence cache.
- Temporary detached checkouts supply engine code. Each paper and revision
  runs in a fresh process to isolate MuPDF callbacks and font identifiers. Only hashes and status are
  cached under `~/.cache/peep/e7-v3/` by Node version, regression worker, commit, filename and
  content hash, together with any performance measurements. The report
  directory includes `measurements.jsonl`: elapsed extraction time and
  process peak RSS per non-blind paper and revision. Cached runs are marked;
  old cache entries have no measurement.
  The CLI extract route does not yet publish schemes; they count as unread.

1. **Runner.** A plain Node script on the modules of the CLI
   (`tools/whiskers.mjs`), one process per worker, over local PDFs. No AI in
   the loop.
   - **What is hashed:** the validated snapshot that `extract` gives, with
     keys sorted, coordinates rounded to a hundredth of a point and timings
     left out, so that a refactoring that only reorders work shows no change.
     Apart from those timings the engine reads no clock and no random source.
   - **Hashes per paper:** one for the whole output and one for each part of
     it: the page text as the evidence layer gives it, question structure and
     marks, text, notation, typography, tables, each native format, figure
     regions, pictures, and the reason when a paper is not read. A hash per
     component is not available, because the output is one model: the parts
     name the components that own them, and a layout change moves several.
   - **Baselines:** hashes only, kept outside the repository in one place that
     every worktree shares, one per commit. A branch is compared with the
     baseline of the main commit it left, which the runner makes for the set
     if it is missing. One shared "current" baseline would show each session
     the changes of the others as its own. Approving a change is then the owner
     approving its merge: there is no separate baseline to accept.
   - **Report:** counts only, such as "32,000 checked, 41 changed: 39 only in
     charts, 2 in structure; 1 no longer read; none over the time limit". The
     list of changed papers goes to a file, and the register entry of the
     change can quote the report.
   - **Looking at a change:** a hash says that a paper changed, not what
     changed. For a named paper the runner reads it with both commits and
     prints the lines that differ, up to a limit. Judge a few papers of each
     kind of change, not every paper.
   - **At a merge:** a paper whose hashes match neither side is an interaction
     between the two.
   - **First check:** run the smoke set twice on one commit. A paper that
     differs shows a field to leave out or an unstable rule to mend.
   - **What it does not show:** a baseline records what the engine did, not
     what is right. The golden lines, the blind held-out sets and the owner's
     check pages stay the measure of that. Blind sets are run and counted;
     their differences are never shown to an agent that fixes rules.
2. **Sets.**
   - **Fitted papers:** every paper a rule was fitted to, with its register
     category. The register names about 690 and `glyph-outlines.js` about 190.
     The comments in `versions.js` name two, so they are no source.
   - **Smoke set, at every change:** a few hundred papers across boards,
     subjects, paper types and year bands, with a share of the fitted papers.
     Start from the paper lists of the night rounds, whose runs the register
     records.
   - **Affected set, before a commit:** all fitted papers of the changed
     component and of the components that depend on it in `versions.js`, the
     papers whose baseline has output from it, and a sample of the other
     papers on its pipelines. The sample is needed for figure readers: the
     first reader to know a drawing keeps it (`readDrawing` in `kernel.js`),
     so a loosened reader takes figures in papers where it read nothing before.
   - **Full run, overnight or weekly:** every paper, in parallel. It makes the
     baseline of main.
   - **PDF producer, when choosing the smoke set** (idea, 27 Dec 2026): count
     once, read-only, the producer recorded in each PDF by board and year, to
     see whether known faults cluster by producer. If they do, spread the smoke
     set across producers too. If not, board, subject and year are enough and
     nothing is stored. The field can be missing, or name only the last tool
     that saved the file, so no extraction rule may depend on it.
3. **Full run on Hosted, and an evidence cache.**
   - Hosted holds the 32,000 files and is in use. The run reads originals
     only, never the bank or `import/`; it works from its own checkout of the
     commit under test, not the deployed code; it runs at low priority, one
     run at a time, and gives way to the importer and to anyone using Hosted.
   - Measure before caching evidence. Every run already reports its time for
     evidence, pictures and reconstruction (`timings` in `kernel.js`); if
     evidence is a small share, build no cache. The provider also identifies
     glyphs and renders pictures when asked, so a cache holds those answers
     too or leaves them live. Its key is the PDF's hash, the provider, the
     versions of `glyphs` and `page_text`, which belong to that layer, and
     the reviewed outline entries, which change without a bump. Maths rounds
     change these often, and then every paper is parsed again. The size is
     unknown: begin with the smoke set and the fitted papers.
4. **Follow-ups from the code review.** After step 1 works, and in a file only
   while no unmerged branch touches it. Each is pure refactoring: no version
   bump, a commit of its own, and a run without a changed hash as its proof.
   - **Cascades:** split the largest into named stages with explicit inputs
     and outputs, in the same order. What the rules share, such as claimed
     glyphs and used paths, is passed in, not reached from the enclosing
     scope. Largest first; `schemeCellRuns` (1,066 lines) belongs with them.
   - **Tolerances:** name those that state one fact in several files, such as
     a hair space or the thickness of a bar. The same number in two readers is
     not the same tolerance: values fitted apart stay apart, and commented
     one-off thresholds are left alone.
   - **Helpers:** share those that are the same. `normalize` is identical in
     10 of its 11 files. The box helpers (`union`, `inside`, `area`, `boxOf`,
     `segDist`) are defined 56 times, mostly differently: no two of the 22
     `inside` are written alike. Identical groups are few (five of `area`, a
     pair of `union`, both `segDist`). Compare the others one at a time, as
     some differ on purpose; `whiskers/geometry.js` is where shared ones live.
   - **Empty `catch` blocks** in the engine: `glyph-identity.js` (5),
     `mcq-math.js` (3), `mupdf-evidence.js` (1). Each gets a comment saying
     why nothing is lost, or counts its failure in the run's diagnostics. At
     least one in `mcq-math.js` drops a formula that failed to build, with no
     note.
   - **Schema copy:** remove `webui/question_bank.sql`; do not reconcile it.
     It is 259 lines behind [the schema](../schema/question_bank.sql) and was
     last changed on 24 December. The alpha build writes the canonical file
     over it, and the local and Hosted servers answer its address with the
     canonical file, so the copy reaches only a server that is neither. Check
     that no such reader exists, then delete it.

**Cohesion of the figure and maths readers** (27 Dec 2026, from the structure
of main alone: nothing was run and no output judged). Both are still being
worked on. Change nothing here until their branches are merged, then check
these findings again; they belong to step 4 and wait for the runner.

- **Figure readers: one pattern, kept.** About 18 readers, most of 70 to 680
  lines, each with its own component. Those sampled return the same result: the
  reading, its links to printed labels and its completeness. The kernel tries
  them in a fixed order (`readDrawing`) and the first to know a drawing keeps it.
  - *Shared primitives sit in two readers.* Sixteen readers import distances,
    boxes and points from `circuit.js` and stroke handling from
    `chart-series.js`; some take more from `fields.js`. Move them to a neutral
    module, so that a change to the circuit reader cannot reach every format.
  - *A format is registered by hand.* It is named in the kernel, in `records.js`
    (27 places), in `tools/whiskers.mjs` (21 places), in the renderers and in
    the guides, and `tree` stands twice in `webui/native/formats.js`. Aim for
    one registration per format.
  - *Charts differ.* `chart-axes.js`, `chart-series.js` and `mcq-chart.js` are
    long cascades of 1,100 to 2,600 lines: see Cascades above.
- **Maths: four readers on a thin shared base.** Multiple choice
  (`mcq-math.js`), written papers (`written-math.js`, `written-display.js`,
  `inline-math.js`) and mark schemes (`scheme-notation.js`) each build formulas
  themselves, in 1,300 to 3,000 lines apiece. All use `scripts.js` for raised
  and lowered text and function names; above that, fractions, roots and
  brackets are built in each, fractions in at least six files. A fix to one
  context does not reach the others.
  - *Dependencies cross.* `written-math.js` and `written-display.js` import
    each other; `scheme-notation.js` calls `displayRows` of the written reader;
    only `mcq-math.js` uses `math-glyphs.js`.
  - *Grow the shared base upward*, one construct at a time: fractions, then
    roots, then brackets, each called by every context, each step proved by a
    run without a changed hash.
  - The unmerged maths branch adds two scheme readers (`scheme-ruled.js`,
    `scheme-outline.js`) and several hundred lines in the same files.
- **Order: the two do not depend on each other in code.** No figure reader
  imports a maths module and no maths module imports a figure reader; the
  registry shows no figure component depending on a notation component. They
  share only small neutral helpers (`geometry.js`, `text-styles.js`,
  `quantities.js`). Either can be rebuilt before the other is finished.
  - *They meet in three files.* The kernel runs both in a fixed order,
    `written-layout.js` decides which ink is a figure and which is text, and
    every change from either side edits `versions.js`. Over five days both
    lines of work changed all three; expect the merge conflicts there.
  - *One dependency in behaviour, one way.* Maths claims its fraction bars and
    root signs first and the figure readers get what is left. A bar that maths
    stops claiming can turn up as a stray line in a figure.
  - *Figures can go first*, once their branch is merged, while maths is still
    moving: the neutral module and the single registration stay in the figure
    files, with small edits to the kernel and registry.
  - *Maths waits for its branch to be merged*, because the rebuild touches the
    files that branch is changing.
  - *After the maths rebuild, run the figures too*, although their code did not
    change.

The runner covers the engine only. The large functions of the browser
application, such as `installImport` in `intake.js` (1,974 lines), wait for the
code audit. Once step 1 works, rewrite
[Checking a change](../benchmark/extraction-errors.md#checking-a-change) in
the register.

## E8: Every paper imports: heavy pages and the order of reading

> Read AGENTS.md and E8 in roadmap/extraction.md. Start only after the
> consolidation. Take the next unfinished step below and nothing after it.
> Steps 1 and 2 produce a decision for the owner, not code. Keep the live
> importer and the private library out of development. Report what was
> measured, on which papers, and what was not checked.

**Owner, 27 December 2026: this is a big deal.** Every paper the owner puts in
the import folder must be imported, however heavy its pages, and one paper
must never stop the importer. Do this straight after the consolidation.

**What happened.** On 27 December 2026 the Hosted importer stopped again and
again from 10:07 to 23:06, about every 17 minutes. The cause was one paper,
0460_s18_qp_23 (IGCSE Geography, June 2018). One of its pages holds a map
drawn as 17,661 separate lines.

- *The fault.* The reader of displayed formulae traced every line on the page,
  and by mistake cut each curve into as many pieces as the line's place in the
  list. Memory passed 3 GB within a minute and the whole importer died. Fixed
  the same day (953f15c): 0.6 GB recorded after the fix.
- *Why it lasted 13 hours.* A crash leaves no record. The importer starts in a
  fresh container each time, so the page's note of what it was reading is
  lost, and it met the same paper again on every round.
- *Recorded before the E8 guard.* The paper took about 90 seconds, because the
  ray-diagram reader (`straightLines` and `sideOf` in `optics.js`) compares
  every line with every other. A page with ten times as many lines would not
  finish.

**First release: fixed order (owner, 30 December 2026).** Written and MCQ
share [16 ordered readers](../webui/whiskers/drawing-readers.js) after charts
and flow graphs. Keep first match and the existing later fallbacks. Check
each figure independently. Registered readers share a bounded sample cache.

**Deferred, not release requirements.** Evidence-based ordering could put
the most likely reader first for each figure, but fragmented drawings can
mislead it. Prevalence-based ordering could reduce average work by trying
common types first, but the mix varies by subject and year. Revisit either
or a hybrid when cheaper to evaluate. Measure cost and changes to ambiguous
matches first; prevalence is not evidence that a reading is correct.

**Steps.**

1. **Confirmed by owner, 30 December.** 0460_s18_qp_23 imported on Hosted,
   the map on page 14 looks correct and no other paper was affected on
   27 December. This predates the reader limit below.
2. **Reading policy.**
   - *Text before interpretation.* Decide [where glyph identity is resolved](#e8-glyph-identity-and-the-order-of-reading)
     before words, formulae, tables and figure labels depend on it.
   - *Cheap questions first.* Reject only on decisive evidence. Missing
     labels, fragmented strokes and shapes assembled from multiple paths
     must still have a chance to be recovered.
   - *Trace once, in bounded memory.* Keep dense drawings eligible. Share
     the original paths and trace only what a figure needs. For large traces
     use batches or a bounded cache, not a second full page of sampled points.
     Allow a path to be revisited rather than requiring it all to fit in RAM.
   - *Keep the printed curves.* The owner wants Béziers used wherever they are
     the better way (27 December 2026). Today tracing turns each Bézier into
     points and drops it. The shared trace should carry both: the Béziers for
     drawing and for telling shapes apart, the points for crossings and
     nearness. Graphs already draw their curves from the printed Béziers
     (`chart_series` 57); waves, rays, circuits and the rest do not. On graphs
     the gain in looks was small (typically 0.01 pt, at most about 1 pt), so
     weigh each reader by what it gains.
   - *A limit for each reader.* Bound costly searches, not the number of
     printed lines. Record why a reader stopped, try the remaining readers
     in order and keep the picture if none succeeds.
   - *Where this sits after the consolidation.* The consolidation gives the
     figure readers one registration (see E7); the order, the needs and the
     limits belong in that same place.
3. **One paper never stops the rest.** The files being read when the importer
   dies are remembered across its restart. A file that was being read at two
   deaths in a row is set aside and listed under attention with a plain
   reason, until the engine changes or a person retries it. This is the
   importer's side, shared with
   [L3](library.md#l3-unattended-hosted-imports).
   *Verified on a disposable local Hosted instance, 30 December.* Two
   stops during Geography extraction put it aside. A server restart
   preserved the hold; Physics published while Geography stayed in intake.
   Try again cleared the hold and Geography published. Production Hosted
   was not touched. Remaining limits are listed in L3.
   *Direction changed by the owner, 1 January 2027:* no native drawing may be
   given up for a limit. In order: faster searches with the same result
   (`webui/whiskers/near.js`, geometry_reading 11, done); reading only what a
   page prints (`printed-ink.js`, figure_capture 5, done); removing the
   limits of step 4 (done: optics_reading 12 and the other drawing readers).
   A report of looks for each printed piece is in the regression runner
   (`--looks`, done; see E7). New readers ask `near.js`
   what stands near a place and do not compare every shape with every other.
4. **Build the limits one reader at a time.** *Replaced on 1 January 2027 (see
   step 3): no reader has a limit. Kept as a record.* First stage in worktree:
   optics checks existing text exclusions first, traces one subpath at a
   time and budgets repeated searches per figure (one million candidate
   comparisons, provisional; some scans reserve their full length). The
   figure records the operation and limit in `payload_json.skipped_readers`.
   This is not a memory bound: individual contours and candidate geometry
   still live in memory. The registered reader chain reuses sampled subpaths
   on demand, up to 8,192 point/entry units per figure, keyed by path and
   resolution. Original Bézier commands remain available. Larger traces
   still work uncached; optics streams subpaths. End-to-end streaming and
   other readers' limits remain open.

   **Local CLI, 30 December 2026** (Node 24.24.0, one `extract` each,
   wall time and peak RSS). 0460_s18_qp_23 succeeded in 8.47 s, 635,180 KiB;
   optics recorded a `dash_search` budget stop. 0625_s23_qp_21 succeeded
   in 2.78 s, 361,640 KiB; all returned optics readings marked complete,
   no skip recorded. No matched baseline, visual check or Hosted rerun.
   With the cache, both succeeded again: Geography 7.50 s, 656,616 KiB
   (same skip on page 14); Physics 2.47 s, 364,456 KiB (six complete
   optics records, no skip). Single runs do not establish a speedup.
   Owner reviewed the page 14 source crop against the fallback asset:
   mostly good. The white outline around “18” remains in the image;
   a missing or differently typeset label could leave a minor mismatch.
   A focused in-memory extraction subsequently found two owned “18” labels
   at effectively the same position (0.005 pt vertical offset). The
   compositor now draws coincident plain-text copies once, preserving both
   source records and labels at distinct positions. Syntax checked; the
   owner confirmed the label is legible. No independent browser check.
   This closes the initial fixed-order stage. Defer full streaming until
   a real paper demonstrates a remaining memory bottleneck.
   Each registered reader now has a comparison allowance without a hard
   line count. Geography succeeded in 7.70 s and 628,044 KiB (pie, electron
   and optics budget skips on page 14); Physics succeeded in 2.72 s and
   364,184 KiB with six complete optics readings and no skips.
5. **Keep it checked.** The E7 runner reports time and peak memory for each
   non-blind paper; its smoke set includes 0460_s18_qp_23 when supplied.

**Done when.** 0460_s18_qp_23 imports in seconds, a page ten times as heavy
still imports with its figure as a picture, and a paper that kills the
importer stops it at most twice before it is set aside and reported.
**Rollout complete.** E8 was deployed to Hosted at `879d996`. No suitable
ten-times-heavier original was found, so that case remains unverified. The
owner accepted this as a non-blocker for rollout.

### E8: Glyph identity and the order of reading

**Owner, 29 December 2026: prevent plausible but wrong text.** A tick read
as 3 can change a whole table while producing perfectly valid text. Speed is
secondary. This is the text part of step 2, not a new maths reader or an
instruction to put a mandatory font scan in front of import.

**Starting point.** Read the [mapping inventory, measurements and Zapf cases](../benchmark/unicode-reports.md).
All 70 historical shipped replacements are present. That says nothing about
whether the right key reaches them. The worktree has document-local fingerprint
reuse, an experimental Arial report and a narrow Zapf reference comparison
(`glyphs` 43). These are not a general solution or evidence of multilingual
safety. The optional shortcut showed no reliable gain. Do not promote it on
coverage counts.

1. **Audit (29 December).** The [0654 traces](../benchmark/unicode-reports.md#zapf-ticks-and-crosses-misread-as-digits-glyphs-43)
   reached reconstructed instructions and tables. Stored rows and display were
   traced in code only; mixed-script evidence came from the register. Confirm
   those gaps on designated material before rollout. Distinguish missing
   knowledge from unavailable keys, skipped rules, conflicting readings and
   a correct reading lost downstream. Add no mapping for a downstream failure.
2. **Recognition boundary (first implementation in the worktree).** [Resolve within the page
   read](#one-reading-before-the-page-is-returned), not in a second traversal
   or a final text repair. The print is authoritative. Performance is secondary.
3. **One decision path, reuse the maps.** Providers supply evidence;
   Whiskers decides. Make current precedence and exceptions explicit before
   changing them. Respect confirmed assignments in their scope. Keep the
   source reading, semantic Unicode, reason and rendering choice distinct.
   Use encoding profiles to direct checks, never as proof. Neither a dominant
   font, a familiar name, nor a low GID exempts contradictory evidence.
   Distinguish an ordinary unverified reading from a known mismatch: lack
   of an outline alone does not condemn text. When a mismatch is established
   but its meaning is not, preserve the drawing and report it rather than
   guessing. Keep lookalikes (−/–, ×/x, O/0) contextual. Preserve script
   shaping, direction, marks, ligatures and existing recovery. Treat weight
   and slant separately from identity. Cache evidence, not the first
   interpretation; page order, import order and cache warmth must not decide.
4. **Compare in report-only mode before widening coverage.** Show current
   versus proposed decisions, grouped by cause, with page examples. Count
   missed substitutions, false corrections, false alarms and unresolved
   readings separately, with denominators for distinct slots and occurrences.
   Include genuine digits beside symbols, merged and ordinary fonts, maths,
   handwriting, small capitals, decorative faces and non-Latin/mixed runs.
   The maths threshold 0.21 is not a general script test. Compare time and
   peak memory second. Start small; the earlier 73-paper proposal is not
   permission for a bulk run. Use E7 and owner review for wider comparisons.
5. **Owner decision and rollout.** Choose the smallest change that fixes the
   first failing stage. Require the known substitutions corrected in the
   final content, genuine controls preserved, no unexplained regressions in
   reviewed cases, and explicit limits for unexamined scripts. Keep source
   and assignment provenance through storage and export. Version meaningful
   changes once in the affected components and use guarded maintenance, not
   a blanket rewrite. Report what remains uncertain before expanding scope.

#### One reading before the page is returned

**Why here.** [MuPDF](../webui/whiskers/mupdf-evidence.js) already identifies
selected slots before joining drawn glyphs to structured text. It passes unread
markers, but not all corrections, back to drawn glyphs. [Table detection](../webui/whiskers/tables.js)
can therefore see a digit while the written table reader sees a tick.
[Cover routing](../webui/whiskers/cover-text.js) normally takes the source
line unless it contains U+FFFD. Neither can be fixed reliably by replacing a
string after reconstruction. No measured case required a second PDF traversal.

1. **Collect once.** As a font is used, retain its dictionary and programme
   evidence separately from its per-use mapping. Reuse the reader and exact
   fingerprints within the document. Keep PDF code/CID where actually exposed,
   GID, provider text, origin and writing mode distinct. Never reconstruct a
   missing code from Unicode. Do not enumerate unused slots as a new prerequisite.
2. **Resolve uses, not just slots.** During page assembly associate the drawn
   evidence with structured characters and runs. Use the existing maps and
   assignments; spend extra work on contradictory or uncertain evidence.
   A profile can route a check, not certify a reading. No requirement to hash
   every glyph. An ordinary reading can pass through without being called
   verified. Never learn an override from the first paper or page encountered.
3. **Respect clusters.** Preserve the links when several glyphs produce one
   character or one glyph produces a sequence. Keep visual positions separate
   from logical order. Retain existing bidi, mark placement, ligature and
   script recovery. Exclude uncertain clusters from Latin shortcuts, not from
   recognition. Join separately drawn signs without counting the same ink twice.
4. **Publish one semantic view.** Before [the page promise resolves](../webui/whiskers/document.js),
   expose a common reading for each occurrence or cluster, linked to its source,
   basis and any conflict. Use that reading for cover, prose, maths, tables,
   labels and schemes, including text in the drawn-glyph view. Keep source text
   and geometry for evidence, capture and replay. Consumers may interpret the
   role of a character but must not independently change its identity. Rendering
   picks a suitable face; it does not decode the PDF again.
5. **Handle disagreement centrally.** Compare competing evidence during
   recognition; consumers need not detect conflicts. If one does, report the
   location, competing readings, reason and affected use. Group repeated
   reports without losing locations. If a code is demonstrably wrong and no
   reading is justified, preserve the printed shape and mark text unread.
   Where shape retention fails (including the current [32-shape limit](../schema/extraction-versioning.md#unread-symbols)),
   retain a source-region reference and report the gap. Missing evidence
   alone is not proof of a wrong character.
6. **Close the page.** Do not hold pages open for speculative later evidence.
   A late contradiction is a correction case, not permission to mutate an
   earlier page. Record why it escaped; revisit through guarded reconstruction
   from the original, including routing, boundaries, tables and maths affected.
   Track actionable negative lookups as well as hits (a future assignment or
   shipped entry could change the answer), not every failed comparison.
   Bound work by evidence size, not elapsed time. A limit must not turn an
   unexamined reading into a verified one or prevent the paper importing.

**Worktree status (glyphs 47, page text 50).** [Decision table](../benchmark/unicode-reports.md#shared-reading-decisions-glyphs-44)
and [first seven-paper comparison](../benchmark/unicode-reports.md#controlled-comparison-glyphs-42-to-45).
Only the 17 expected tick and cross readings changed in paired page text
through glyphs 45. The later weight and slant work had focused typography
checks only; see [E5](#e5-formula-fidelity).
The [language and storage follow-up](../benchmark/unicode-reports.md#multilingual-and-storage-follow-up)
found no changed Arabic or Urdu readings in two papers and confirmed both
0654 tables through SQLite and display-tree readback. Close the focused pass
here. Wider E7 comparison, browser rendering and assignment controls, scheme
publication and owner rollout review remain open. The numerical shortcut
stays experimental. The 32-shape fallback records regions, not a rendered crop.
